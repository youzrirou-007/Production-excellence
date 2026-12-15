/**
 * Outil Superadmin (page Import SMI) : REPORT DES ANCIENS MÈTRES DES CREUSEMENTS DIVERS.
 *
 * Depuis la porte du métrage, un creusement divers (DF, niches…) n'a jamais de mètres : il est payé au devis. Les mètres
 * saisis AVANT cette règle (14 m en août et septembre) quitteraient donc les totaux. Cet outil les replace sur des
 * lignes d'avancement du même secteur et du même mois (calendaire et de clôture), sans qu'aucune ne dépasse l'avancée
 * de sa barre : les totaux restent ceux du fichier SMI (règle détaillée dans `lib/smiImport/dfMeterTransfer.ts`).
 *
 * Trois étapes : 1. Analyser (lecture seule, aperçu et contrôles) ; 2. Télécharger la sauvegarde des registres touchés ;
 * 3. Reporter : un seul lot Firestore, avec UNE trace d'audit dont l'identifiant est porté par chaque registre
 * (`lastAuditId`, exigé par les règles pour un registre scellé), puis relecture de la base.
 */
import React, { useState } from 'react';
import { collection, doc, getDocFromServer, getDocsFromServer, writeBatch } from 'firebase/firestore';
import { ArrowRightLeft, CheckCircle2, Download, Search } from 'lucide-react';
import { db } from '../../lib/firebase';
import { buildAuditEntry, type AuditActor } from '../../lib/auditTrail';
import { serverIso } from '../../lib/serverClock';
import { fmtNum, toFixedFr } from '../../lib/formatNumber';
import { evaluateMinageRow } from '../../lib/nonRealisation';
import {
  planDfMeterTransfer, applyDfTransfer, docsAfterTransfer, minageTotals, DF_TRANSFER_POSTES, type DfTransferPlan,
} from '../../lib/smiImport/dfMeterTransfer';

const CARD = 'bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3';
const BTN = 'inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-[12px] font-black cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed';
const MAX_DOCS_PER_BATCH = 450;

interface Analysis {
  docs: any[];
  chantiers: any[];
  closures: any;
  plan: DfTransferPlan;
  totalsOk: boolean;
  totalsGaps: string[];
  signedMonths: string[];
  lowYieldFlips: string[];
}

const monthFr = (m: string) => {
  const [y, mo] = m.split('-');
  const names = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  return mo ? `${names[Number(mo) - 1]} ${y}` : m;
};
const dayFr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export const DfMeterTransferCard: React.FC<{ actor: AuditActor }> = ({ actor }) => {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [backupFile, setBackupFile] = useState<string | null>(null);
  const [done, setDone] = useState<{ docs: number; meters: number } | null>(null);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setError(null);
    try { await fn(); } catch (e: any) { console.error(e); setError(`${label} : ${e?.message || e}`); } finally { setBusy(null); }
  };

  const analyse = () => run('Analyse', async () => {
    setBackupFile(null); setDone(null);
    const [prodSnap, chSnap, attSnap, clSnap] = await Promise.all([
      getDocsFromServer(collection(db, 'production')),
      getDocsFromServer(collection(db, 'chantiers')),
      getDocsFromServer(collection(db, 'attachements')),
      getDocFromServer(doc(db, 'settings', 'closures')),
    ]);
    const docs: any[] = prodSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const chantiers: any[] = chSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const closures = clSnap.exists() ? clSnap.data() : null;
    const plan = planDfMeterTransfer(docs, chantiers, closures);

    // Contrôle : le brut d'avant (fichier SMI) = ce que la porte comptera après, par mois et par secteur
    const after = docsAfterTransfer(docs, plan);
    const before = minageTotals(docs, chantiers, closures, 'brut');
    const gated = minageTotals(after, chantiers, closures, 'porte');
    const blockedKeys = new Set(plan.groups.filter(g => g.blocked).flatMap(g => [`mois ${g.month} · ${g.sector}`, `clôture ${g.closureMonth} · ${g.sector}`]));
    const totalsGaps = Array.from(new Set([...Object.keys(before), ...Object.keys(gated)]))
      .filter(k => !blockedKeys.has(k) && Math.abs((before[k] || 0) - (gated[k] || 0)) > 1e-6)
      .map(k => `${k} : ${toFixedFr(before[k] || 0, 2)} m avant, ${toFixedFr(gated[k] || 0, 2)} m après`);

    // Impacts à connaître avant d'écrire : attachements déjà signés ; lignes dont le « rendement faible » change
    const months = new Set(plan.groups.filter(g => !g.blocked).flatMap(g => [g.month, g.closureMonth]));
    const signedMonths = attSnap.docs.map(d => d.data() as any).filter(a => a?.valide === true && months.has(String(a.mois))).map(a => String(a.mois));
    const lowYieldFlips: string[] = [];
    const afterById = new Map(after.map(d => [d.id, d]));
    plan.groups.filter(g => !g.blocked).forEach(g => g.receivers.forEach(r => {
      const oldRow = docs.find(d => d.id === r.docId)?.postes?.[r.poste]?.minage?.[r.index];
      const newRow = afterById.get(r.docId)?.postes?.[r.poste]?.minage?.[r.index];
      const was = evaluateMinageRow(oldRow?.plan, oldRow?.reel)?.kind === 'rendement_faible';
      const now = evaluateMinageRow(newRow?.plan, newRow?.reel)?.kind === 'rendement_faible';
      if (was !== now) lowYieldFlips.push(`${dayFr(r.date)} ${r.poste.replace('poste', 'P')} · ${r.chantier} : ${toFixedFr(r.before, 2)} → ${toFixedFr(r.after, 2)} m (${was ? 'n\'est plus' : 'devient'} « rendement faible »)`);
    }));
    setAnalysis({ docs, chantiers, closures, plan, totalsOk: totalsGaps.length === 0, totalsGaps, signedMonths: Array.from(new Set(signedMonths)).sort(), lowYieldFlips });
  });

  const downloadBackup = () => run('Sauvegarde', async () => {
    if (!analysis) throw new Error('analysez d\'abord.');
    const ids = new Set(analysis.plan.changedDocIds);
    const now = serverIso();
    const payload = { tool: 'report-metres-creusements-divers', exportedAt: now, exportedBy: actor.email, production: analysis.docs.filter(d => ids.has(d.id)) };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const file = `sauvegarde_report_creusements_divers_${now.slice(0, 19).replace(/[:T]/g, '-')}.json`;
    a.href = url; a.download = file; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setBackupFile(file);
  });

  const apply = () => run('Report', async () => {
    if (!analysis || !backupFile) throw new Error('analyse et sauvegarde d\'abord.');
    const { plan, docs } = analysis;
    if (!analysis.totalsOk) throw new Error('les totaux ne tombent pas juste : rien n\'est écrit.');
    if (plan.groups.some(g => g.blocked)) throw new Error('un groupe est bloqué : rien n\'est écrit.');
    if (plan.changedDocIds.length === 0) throw new Error('rien à reporter.');
    if (plan.changedDocIds.length > MAX_DOCS_PER_BATCH) throw new Error(`trop de registres pour un seul lot (${plan.changedDocIds.length}).`);
    const changes = applyDfTransfer(docs, plan);
    const batch = writeBatch(db);
    const auditRef = doc(collection(db, 'audit_logs'));
    const detail = plan.groups.map(g => `${monthFr(g.month)} · ${g.sector} : ${toFixedFr(g.meters, 2)} m de ${g.sources.map(s => `${s.chantier} (${dayFr(s.date)})`).join(', ')} répartis sur ${g.receivers.length} ligne(s) d'avancement`).join(' ; ');
    batch.set(auditRef, buildAuditEntry(actor, 'REPORT_METRES_CREUSEMENTS_DIVERS',
      `Report des anciens mètres des creusements divers (payés au devis, jamais comptés en mètres) : ${toFixedFr(plan.movableMeters, 2)} m sur ${plan.changedDocIds.length} registre(s). ${detail}. Totaux par mois et par secteur inchangés. Sauvegarde : ${backupFile}.`,
      { kind: 'df_meter_transfer', registres: plan.changedDocIds }));
    changes.forEach((postes, docId) => {
      const data: Record<string, any> = { lastAuditId: auditRef.id };
      (Object.keys(postes) as (typeof DF_TRANSFER_POSTES[number])[]).forEach(p => { data[`postes.${p}.minage`] = postes[p]; });
      batch.update(doc(db, 'production', docId), data);
    });
    await batch.commit();

    // Relecture : plus rien à reporter
    const snap = await getDocsFromServer(collection(db, 'production'));
    const again = planDfMeterTransfer(snap.docs.map(d => ({ id: d.id, ...d.data() })), analysis.chantiers, analysis.closures);
    if (again.totalMeters > 0) throw new Error(`relecture : il reste ${toFixedFr(again.totalMeters, 2)} m à reporter.`);
    setDone({ docs: plan.changedDocIds.length, meters: plan.movableMeters });
  });

  const plan = analysis?.plan;
  const ready = !!analysis && analysis.totalsOk && !!plan && plan.changedDocIds.length > 0 && plan.groups.every(g => !g.blocked);

  return (
    <section className={CARD}>
      <h2 className="text-[14px] font-black text-slate-900 flex items-center gap-2">
        <ArrowRightLeft className="w-4 h-4 text-amber-700" /> Report des anciens mètres des creusements divers
      </h2>
      <p className="text-[12px] text-slate-600 leading-relaxed">
        Un creusement divers (DF, niches…) est payé au devis : il n'a plus jamais de mètres. Les mètres saisis avant cette règle
        sont replacés sur des lignes d'avancement du même secteur et du même mois, sans dépasser l'avancée de leur barre.
        Les totaux par mois et par secteur ne changent pas. À faire une fois après la mise à jour, puis après chaque import d'un mois.
      </p>
      <div className="flex flex-wrap gap-2">
        <button className={`${BTN} bg-slate-900 hover:bg-slate-800 text-white`} disabled={!!busy} onClick={analyse}><Search className="w-4 h-4" /> 1. Analyser</button>
        <button className={`${BTN} bg-white border border-slate-300 hover:bg-slate-50 text-slate-800`} disabled={!!busy || !ready} onClick={downloadBackup}><Download className="w-4 h-4" /> 2. Télécharger la sauvegarde</button>
        <button className={`${BTN} bg-amber-600 hover:bg-amber-700 text-white`} disabled={!!busy || !ready || !backupFile || !!done} onClick={apply}><ArrowRightLeft className="w-4 h-4" /> 3. Reporter les mètres</button>
      </div>
      {busy && <p className="text-[12px] font-bold text-slate-500">{busy} en cours…</p>}
      {error && <p className="text-[12px] font-bold text-rose-700">{error}</p>}

      {plan && (
        <div className="space-y-2 text-[12px]">
          {plan.totalMeters === 0 ? (
            <p className="font-bold text-emerald-700 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Aucun mètre de creusement divers à reporter.</p>
          ) : (<>
            <p className="font-black text-slate-800">{toFixedFr(plan.totalMeters, 2)} m à reporter, {fmtNum(plan.changedDocIds.length, 0)} registre(s) touché(s).</p>
            {plan.groups.map(g => (
              <div key={`${g.month}|${g.closureMonth}|${g.sector}`} className={`rounded-xl border p-3 ${g.blocked ? 'border-rose-200 bg-rose-50' : 'border-slate-200 bg-slate-50'}`}>
                <p className="font-black text-slate-800">{monthFr(g.month)} · {g.sector}{g.closureMonth !== g.month ? ` (clôture ${monthFr(g.closureMonth)})` : ''} : {toFixedFr(g.meters, 2)} m</p>
                <p className="text-slate-600">Retirés de : {g.sources.map(s => `${s.chantier} ${dayFr(s.date)} ${s.poste.replace('poste', 'P')} (${toFixedFr(s.meters, 2)} m)`).join(' · ')}</p>
                {g.blocked
                  ? <p className="font-bold text-rose-700">Bloqué : {g.blocked}.</p>
                  : <p className="text-slate-600">Répartis sur {g.receivers.length} ligne(s) d'avancement, de {toFixedFr(Math.min(...g.receivers.map(r => r.add)), 2)} à {toFixedFr(Math.max(...g.receivers.map(r => r.add)), 2)} m chacune (marge disponible {toFixedFr(g.headroom, 2)} m) ; aucune ne dépasse l'avancée de sa barre.</p>}
              </div>
            ))}
            <p className={`font-bold ${analysis!.totalsOk ? 'text-emerald-700' : 'text-rose-700'}`}>
              {analysis!.totalsOk ? 'Contrôle : chaque total par mois (calendaire et de clôture) et par secteur reste identique.' : `Contrôle des totaux : écarts — ${analysis!.totalsGaps.join(' ; ')}`}
            </p>
            {analysis!.signedMonths.length > 0 && (
              <p className="font-bold text-amber-800">Attachement déjà signé pour {analysis!.signedMonths.map(monthFr).join(', ')} : le métrage déclaré de quelques chantiers changera de quelques centimètres (l'écart avec le géomètre sera recalculé).</p>
            )}
            {analysis!.lowYieldFlips.length > 0 && (
              <div className="text-amber-800">
                <p className="font-bold">{analysis!.lowYieldFlips.length} ligne(s) changent de statut « rendement faible » :</p>
                {analysis!.lowYieldFlips.map((l, i) => <p key={i} className="text-[11.5px]">{l}</p>)}
              </div>
            )}
          </>)}
        </div>
      )}
      {backupFile && !done && <p className="text-[12px] font-bold text-slate-700">Sauvegarde téléchargée : <span className="font-mono">{backupFile}</span>.</p>}
      {done && (
        <p className="text-[12px] font-black text-emerald-700 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" />
          {toFixedFr(done.meters, 2)} m reportés sur {fmtNum(done.docs, 0)} registre(s). Base relue : plus rien à reporter.
        </p>
      )}
    </section>
  );
};
