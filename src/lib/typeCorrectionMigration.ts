/**
 * CORRECTION AUTOMATIQUE (une seule fois) DES TYPES MAL SAISIS DANS LE SUIVI EXCEL SMI — ma décision (Yahya) :
 * « 1143 Recoupe Niche 1 et 2 » → Avancement partout ; « Niche 570 » → Creusement divers partout.
 *
 * À l'ouverture de la plateforme par le Superadmin (Layout), APRÈS le premier report des mètres des creusements divers,
 * cette fonction :
 *  1. lit le repère `settings/migrations` : si la correction est déjà faite, elle s'arrête ; si le premier report n'est
 *     pas encore fait, elle attend (rien n'est écrit) ;
 *  2. prépare la correction (`planTypeCorrections`), puis le report des mètres des lignes devenues « Creusement divers »
 *     (`planDfMeterTransfer`, même règle que le premier report) ;
 *  3. contrôle que chaque total par mois et par secteur reste identique ; sinon, elle n'écrit RIEN ;
 *  4. écrit tout dans UNE transaction : relecture des registres touchés (s'ils ont changé entre-temps, rien n'est écrit),
 *     une trace d'audit, les registres (avec `lastAuditId`), les chantiers (un seul type) et le repère « fait ».
 */
import { collection, doc, getDocFromServer, getDocsFromServer, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { buildAuditEntry, type AuditActor } from './auditTrail';
import { planDfMeterTransfer, docsAfterTransfer, minageTotals, DF_TRANSFER_POSTES } from './smiImport/dfMeterTransfer';
import { DF_MIGRATION_KEY } from './dfMeterMigration';
import { planTypeCorrections } from './typeCorrections';

export const TYPE_CORRECTION_KEY = 'typeCorrections2026';
const MARKER = () => doc(db, 'settings', 'migrations');

export type TypeCorrectionResult =
  | { status: 'already-done' }
  | { status: 'waiting' }
  | { status: 'nothing-to-fix' }
  | { status: 'done'; lines: number; meters: number; registres: number; chantiers: number }
  | { status: 'refused'; reason: string };

const r2 = (n: number) => (Math.round(n * 100) / 100).toLocaleString('fr-FR');
const dmy = (iso: string) => iso.split('-').reverse().join('/');

export async function runTypeCorrectionOnce(actor: AuditActor): Promise<TypeCorrectionResult> {
  const marker = await getDocFromServer(MARKER());
  const m0: any = marker.exists() ? marker.data() : {};
  if (m0?.[TYPE_CORRECTION_KEY]?.done === true) return { status: 'already-done' };
  if (m0?.[DF_MIGRATION_KEY]?.done !== true) return { status: 'waiting' };

  const [prodSnap, chSnap, clSnap] = await Promise.all([
    getDocsFromServer(collection(db, 'production')),
    getDocsFromServer(collection(db, 'chantiers')),
    getDocFromServer(doc(db, 'settings', 'closures')),
  ]);
  const docs: any[] = prodSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  const chantiers: any[] = chSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  const closures = clSnap.exists() ? clSnap.data() : null;

  const p = planTypeCorrections(docs, chantiers);
  const markerValue = (extra: Record<string, unknown>) => ({
    [TYPE_CORRECTION_KEY]: { done: true, at: serverTimestamp(), by: actor.email || actor.uid, ...extra },
  });

  if (p.lines.length === 0 && p.chantierUpdates.length === 0) {
    await runTransaction(db, async tx => {
      const m = await tx.get(MARKER());
      if ((m.data() as any)?.[TYPE_CORRECTION_KEY]?.done === true) return;
      tx.set(MARKER(), markerValue({ lines: 0 }), { merge: true });
    });
    return { status: 'nothing-to-fix' };
  }

  const transfer = planDfMeterTransfer(p.docsAfter, chantiers, closures);
  const blocked = transfer.groups.filter(g => g.blocked);
  if (blocked.length > 0) return { status: 'refused', reason: blocked.map(g => `${g.month} · ${g.sector} : ${g.blocked}`).join(' ; ') };

  const finalDocs = docsAfterTransfer(p.docsAfter, transfer);
  const before = minageTotals(docs, chantiers, closures, 'porte');
  const after = minageTotals(finalDocs, chantiers, closures, 'porte');
  const gaps = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).filter(k => Math.abs((before[k] || 0) - (after[k] || 0)) > 1e-6);
  if (gaps.length > 0) return { status: 'refused', reason: `les totaux ne tombent pas juste (${gaps.slice(0, 3).join(', ')})` };

  // Postes réellement modifiés, registre par registre
  const original = new Map(docs.map(d => [String(d.id), d]));
  const changes = new Map<string, Record<string, any[]>>();
  finalDocs.forEach((d: any) => {
    const was = original.get(String(d.id));
    DF_TRANSFER_POSTES.forEach(pk => {
      const now = d?.postes?.[pk]?.minage;
      if (!Array.isArray(now)) return;
      if (JSON.stringify(now) === JSON.stringify(was?.postes?.[pk]?.minage || [])) return;
      const c = changes.get(String(d.id)) || {};
      c[pk] = now;
      changes.set(String(d.id), c);
    });
  });

  const auditRef = doc(collection(db, 'audit_logs'));
  const detailLines = p.lines.map(l => `${l.chantier} le ${dmy(l.date)} (${l.from} → ${l.to})`).join(' ; ');
  const detailMeters = transfer.movableMeters > 0
    ? ` Mètres des lignes devenues « Creusement divers » reportés sur l'avancement du même secteur et du même mois : ${r2(transfer.movableMeters)} m.`
    : '';
  const detailCh = p.chantierUpdates.length > 0 ? ` Chantiers ramenés à un seul type : ${p.chantierUpdates.map(u => `${u.id} (${u.advanceTypes.join(', ')})`).join(', ')}.` : '';

  const committed = await runTransaction(db, async tx => {
    const m = await tx.get(MARKER());
    if ((m.data() as any)?.[TYPE_CORRECTION_KEY]?.done === true) return false;
    for (const [id, postes] of changes) {
      const snap = await tx.get(doc(db, 'production', id));
      const now: any = snap.data();
      const was = original.get(id);
      for (const pk of Object.keys(postes)) {
        if (JSON.stringify(now?.postes?.[pk]?.minage || []) !== JSON.stringify(was?.postes?.[pk]?.minage || [])) {
          throw new Error(`le registre du ${id} a changé pendant la correction`);
        }
      }
    }
    tx.set(auditRef, buildAuditEntry(actor, 'CORRECTION_TYPES_SAISIE_SMI',
      `Correction automatique des types mal saisis dans le suivi Excel SMI (décision de Yahya : 1143 Recoupe Niche 1 et 2 = Avancement, Niche 570 = Creusement divers) : ${p.lines.length} ligne(s) — ${detailLines}.${detailMeters}${detailCh} Totaux par mois et par secteur inchangés.`,
      { kind: 'type_correction', registres: Array.from(changes.keys()) }));
    changes.forEach((postes, id) => {
      const data: Record<string, any> = { lastAuditId: auditRef.id };
      Object.keys(postes).forEach(pk => { data[`postes.${pk}.minage`] = postes[pk]; });
      tx.update(doc(db, 'production', id), data);
    });
    p.chantierUpdates.forEach(u => tx.update(doc(db, 'chantiers', u.id), { advanceTypes: u.advanceTypes }));
    tx.set(MARKER(), markerValue({ lines: p.lines.length, meters: transfer.movableMeters, registres: changes.size, auditId: auditRef.id }), { merge: true });
    return true;
  });
  return committed
    ? { status: 'done', lines: p.lines.length, meters: transfer.movableMeters, registres: changes.size, chantiers: p.chantierUpdates.length }
    : { status: 'already-done' };
}
