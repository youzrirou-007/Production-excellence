/**
 * REPORT AUTOMATIQUE (une seule fois) DES ANCIENS MÈTRES DES CREUSEMENTS DIVERS — ma décision (Yahya) :
 * « sans aucun outil, sans sauvegarde ; l'essentiel : plus aucun mètre dans les creusements divers des 5 mois importés ».
 *
 * À l'ouverture de la plateforme par le Superadmin (Layout), cette fonction :
 *  1. lit le repère `settings/migrations` : si le report est déjà fait, elle s'arrête (aucune autre lecture) ;
 *  2. lit les registres, les chantiers et les clôtures, puis prépare le report (`planDfMeterTransfer`, même règle que
 *     dans `lib/smiImport/dfMeterTransfer.ts` : même secteur, même mois calendaire et de clôture, avancement réalisé hors
 *     V.R, jamais au-delà d'une barre) ;
 *  3. contrôle que chaque total par mois et par secteur reste identique ; sinon, elle n'écrit RIEN ;
 *  4. écrit tout dans UNE transaction : relecture des registres touchés (s'ils ont changé entre-temps, rien n'est
 *     écrit et l'essai suivant recommence), une trace d'audit, les registres (avec `lastAuditId`, exigé pour un
 *     registre scellé) et le repère « fait ». Deux onglets ouverts en même temps ne peuvent donc jamais reporter deux fois.
 */
import { collection, doc, getDocFromServer, getDocsFromServer, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { buildAuditEntry, type AuditActor } from './auditTrail';
import {
  planDfMeterTransfer, applyDfTransfer, docsAfterTransfer, minageTotals, type DfPosteKey,
} from './smiImport/dfMeterTransfer';

export const DF_MIGRATION_KEY = 'dfMetersToAvancement2026';
const MARKER = () => doc(db, 'settings', 'migrations');

export type DfMigrationResult =
  | { status: 'already-done' }
  | { status: 'nothing-to-move' }
  | { status: 'done'; meters: number; registres: number }
  | { status: 'refused'; reason: string };

const r2 = (n: number) => (Math.round(n * 100) / 100).toLocaleString('fr-FR');

export async function runDfMeterMigrationOnce(actor: AuditActor): Promise<DfMigrationResult> {
  const marker = await getDocFromServer(MARKER());
  if (marker.exists() && (marker.data() as any)?.[DF_MIGRATION_KEY]?.done === true) return { status: 'already-done' };

  const [prodSnap, chSnap, clSnap] = await Promise.all([
    getDocsFromServer(collection(db, 'production')),
    getDocsFromServer(collection(db, 'chantiers')),
    getDocFromServer(doc(db, 'settings', 'closures')),
  ]);
  const docs: any[] = prodSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  const chantiers: any[] = chSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  const closures = clSnap.exists() ? clSnap.data() : null;
  const plan = planDfMeterTransfer(docs, chantiers, closures);

  const markerValue = (extra: Record<string, unknown>) => ({
    [DF_MIGRATION_KEY]: { done: true, at: serverTimestamp(), by: actor.email || actor.uid, ...extra },
  });

  if (plan.totalMeters === 0) {
    await runTransaction(db, async tx => {
      const m = await tx.get(MARKER());
      if (m.exists() && (m.data() as any)?.[DF_MIGRATION_KEY]?.done === true) return;
      tx.set(MARKER(), markerValue({ meters: 0, registres: 0 }), { merge: true });
    });
    return { status: 'nothing-to-move' };
  }

  const blocked = plan.groups.filter(g => g.blocked);
  if (blocked.length > 0) {
    return { status: 'refused', reason: blocked.map(g => `${g.month} · ${g.sector} : ${g.blocked}`).join(' ; ') };
  }
  const before = minageTotals(docs, chantiers, closures, 'brut');
  const after = minageTotals(docsAfterTransfer(docs, plan), chantiers, closures, 'porte');
  const gaps = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).filter(k => Math.abs((before[k] || 0) - (after[k] || 0)) > 1e-6);
  if (gaps.length > 0) return { status: 'refused', reason: `les totaux ne tombent pas juste (${gaps.slice(0, 3).join(', ')})` };

  const changes = applyDfTransfer(docs, plan);
  const byId = new Map(docs.map(d => [d.id, d]));
  const auditRef = doc(collection(db, 'audit_logs'));
  const detail = plan.groups.map(g => `${g.month} · ${g.sector} : ${r2(g.meters)} m de ${g.sources.map(s => `${s.chantier} (${s.date})`).join(', ')} répartis sur ${g.receivers.length} ligne(s) d'avancement`).join(' ; ');

  const committed = await runTransaction(db, async tx => {
    const m = await tx.get(MARKER());
    if (m.exists() && (m.data() as any)?.[DF_MIGRATION_KEY]?.done === true) return false;
    // Les registres touchés n'ont pas changé depuis l'analyse ; sinon rien n'est écrit (nouvel essai plus tard)
    for (const id of plan.changedDocIds) {
      const snap = await tx.get(doc(db, 'production', id));
      const now: any = snap.data();
      const was = byId.get(id);
      for (const p of Object.keys(changes.get(id) || {}) as DfPosteKey[]) {
        if (JSON.stringify(now?.postes?.[p]?.minage || []) !== JSON.stringify(was?.postes?.[p]?.minage || [])) {
          throw new Error(`le registre du ${id} a changé pendant le report`);
        }
      }
    }
    tx.set(auditRef, buildAuditEntry(actor, 'REPORT_METRES_CREUSEMENTS_DIVERS',
      `Report automatique des anciens mètres des creusements divers (payés au devis, jamais comptés en mètres) : ${r2(plan.movableMeters)} m sur ${plan.changedDocIds.length} registre(s). ${detail}. Totaux par mois et par secteur inchangés.`,
      { kind: 'df_meter_transfer', registres: plan.changedDocIds }));
    changes.forEach((postes, id) => {
      const data: Record<string, any> = { lastAuditId: auditRef.id };
      (Object.keys(postes) as DfPosteKey[]).forEach(p => { data[`postes.${p}.minage`] = postes[p]; });
      tx.update(doc(db, 'production', id), data);
    });
    tx.set(MARKER(), markerValue({ meters: plan.movableMeters, registres: plan.changedDocIds.length, auditId: auditRef.id }), { merge: true });
    return true;
  });
  return committed ? { status: 'done', meters: plan.movableMeters, registres: plan.changedDocIds.length } : { status: 'already-done' };
}
