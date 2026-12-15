/**
 * Import SMI (Superadmin seul) : reprise de juillet à novembre 2026 depuis les 4 classeurs équilibrés.
 * Quatre étapes dans l'ordre, chacune bloquée tant que la précédente n'a pas réussi :
 *  1. Sauvegarder : comptage d'abord (refus au-delà de 40 000 lectures), puis téléchargement JSON de toute la base lisible ;
 *  2. Aperçu : lecture des classeurs, construction des documents, contrôle des totaux avec les fonctions de la plateforme ;
 *  3. Vider : contrôles bloquants, confirmation tapée « VIDER », suppression des seules collections de données ;
 *  4. Importer : base vide exigée, lots de 400, sceaux créés seulement s'ils manquent, puis contrôle final en relisant la base.
 * Jamais touchés : users, sites, platform_settings, settings/platform, engines, production_history.
 * En bas de page, outil indépendant : report des anciens mètres des creusements divers (`DfMeterTransferCard`).
 */
import React, { useState } from 'react';
import { doc } from 'firebase/firestore';
import { AlertTriangle, CheckCircle2, Database, Download, FileSpreadsheet, Trash2, Upload } from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { actorFromAuth, writeAudit, commitWithAudit, writeAuditOrThrow } from '../lib/auditTrail';
import { serverIso } from '../lib/serverClock';
import { fmtNum } from '../lib/formatNumber';
import { parseSmi, SmiParseError, SMI_MONTHS, SMI_MONTH_LABELS, type ParsedSmi, type SmiMonth } from '../lib/smiImport/parseSmi';
import { buildSmiDocs, expectedGapCounts, type BuiltSmi } from '../lib/smiImport/buildDocs';
import { checkPlatformTotals, type CheckReport } from '../lib/smiImport/platformCheck';
import { BACKUP_READ_LIMIT, PURGE_CONFIRM_WORD, PURGE_DELETE_LIMIT, backupFileName, thresholdIssues } from '../lib/smiImport/importPlan';
import { checkPurge as runCheckPurge, countForBackup as runCount, readBackup, runImport, runPurge, type CollectionCount, type PurgeCheck } from '../lib/smiImport/runner';
import { firestorePort } from '../lib/smiImport/firestorePort';
import { setYieldThresholds, YIELD_THRESHOLDS } from '../lib/yieldClassification';
import { typeBreakdown } from '../lib/typeBreakdown';
import { TypeBreakdownTable } from '../components/reports/TypeBreakdownTable';
import { DfMeterTransferCard } from '../components/admin/DfMeterTransferCard';

type FileKey = 'data' | 'chantiers' | 'effectif' | 'ratees';
const FILES: { key: FileKey; label: string; expected: string }[] = [
  { key: 'data', label: 'Données équilibrées', expected: 'DATA_SMI_juillet-novembre_2026_equilibree.xlsx' },
  { key: 'chantiers', label: 'Chantiers par secteur', expected: 'Chantiers_SMI_par_secteur.xlsx' },
  { key: 'effectif', label: 'Effectif', expected: 'Effectif_SMI_38_personnes.xlsx' },
  { key: 'ratees', label: 'Volées ratées', expected: 'Volees_ratees_SMI_juillet-novembre_2026.xlsx' },
];
const CARD = 'bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3';
const BTN = 'inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-[12px] font-black cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed';

export const ImportSMI: React.FC = () => {
  const { user, profile } = useAuth();
  const isSuperAdmin = profile?.role === 'admin';
  const actor = actorFromAuth(user, profile);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 1. Sauvegarde
  const [backupCounts, setBackupCounts] = useState<CollectionCount[] | null>(null);
  const [backupDone, setBackupDone] = useState<{ file: string; docs: number } | null>(null);
  // 2. Aperçu
  const [files, setFiles] = useState<Partial<Record<FileKey, File>>>({});
  const [parsed, setParsed] = useState<ParsedSmi | null>(null);
  const [built, setBuilt] = useState<BuiltSmi | null>(null);
  const [report, setReport] = useState<CheckReport | null>(null);
  const [thIssues, setThIssues] = useState<string[]>(thresholdIssues());
  // 3. Purge
  const [purgeCheck, setPurgeCheck] = useState<PurgeCheck | null>(null);
  const [breakdownMonth, setBreakdownMonth] = useState<SmiMonth | 'all'>('all');
  const [confirmWord, setConfirmWord] = useState('');
  const [purgeDone, setPurgeDone] = useState<{ deleted: number; remaining: { name: string; count: number }[] } | null>(null);
  // 4. Import
  const [importLog, setImportLog] = useState<string[]>([]);
  const [finalReport, setFinalReport] = useState<{ ok: boolean; lines: string[] } | null>(null);

  if (!isSuperAdmin) {
    return <div className="p-10 text-center text-sm font-bold text-slate-500">Cette page est réservée au Superadministrateur.</div>;
  }

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setError(null);
    try { await fn(); } catch (e: any) {
      console.error(e);
      setError(e instanceof SmiParseError ? e.message : `${label} : ${e?.message || e}`);
    } finally { setBusy(null); }
  };

  // ───────── 1. Sauvegarder ─────────
  const countForBackup = () => run('Comptage', async () => { setBackupCounts(await runCount(firestorePort)); });
  const backupTotal = (backupCounts || []).reduce((t, c) => t + c.count, 0);

  const downloadBackup = () => run('Sauvegarde', async () => {
    if (!backupCounts) throw new Error('comptez d\'abord les documents.');
    const now = serverIso();
    const payload = await readBackup(firestorePort, backupCounts, actor.email, now);
    const docs = Object.values(payload.collections).reduce((t, l) => t + l.length, 0);
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const file = backupFileName(now);
    a.href = url; a.download = file; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setBackupDone({ file, docs });
    await writeAudit(actor, 'IMPORT_SMI_SAUVEGARDE', `Sauvegarde complète téléchargée avant l'import SMI : ${docs} documents (${file}).`);
  });

  // ───────── 2. Aperçu ─────────
  const preview = () => run('Aperçu', async () => {
    const missing = FILES.filter(f => !files[f.key]);
    if (missing.length) throw new Error(`fichier manquant : ${missing.map(f => f.label).join(', ')}.`);
    const ab = (k: FileKey) => files[k]!.arrayBuffer();
    const p = await parseSmi({ data: await ab('data'), chantiers: await ab('chantiers'), effectif: await ab('effectif'), ratees: await ab('ratees') });
    const b = buildSmiDocs(p, { email: actor.email, name: actor.name, uid: actor.uid }, serverIso());
    setParsed(p); setBuilt(b);
    setThIssues(thresholdIssues());
    setReport(checkPlatformTotals(p, b));
  });
  const gapCounts = parsed ? expectedGapCounts(parsed) : null;
  const builtGapCounts = built ? {
    ratees: built.explanations.filter(e => e.data.gapType === 'volee_ratee').length,
    lowYield: built.explanations.filter(e => e.data.gapType === 'rendement_faible').length,
    annex: built.explanations.filter(e => e.data.gapType === 'annexe_non_faite' || e.data.gapType === 'sondage_rate').length,
  } : null;
  const gapsOk = !!gapCounts && !!builtGapCounts && builtGapCounts.ratees === gapCounts.ratees - gapCounts.unexplained
    && builtGapCounts.lowYield === gapCounts.lowYield && builtGapCounts.annex === gapCounts.annex;
  const previewOk = !!report?.ok && !!built && built.problems.length === 0 && thIssues.length === 0 && gapsOk;

  const fixThresholds = () => run('Seuils', async () => {
    const payload = {
      '1.8m': { performant: YIELD_THRESHOLDS['1.8m'].performant, faible: 1.3 },
      '2.4m': { performant: YIELD_THRESHOLDS['2.4m'].performant, faible: 1.9 },
    };
    // Réglage et trace : un seul lot (tout ou rien).
    await commitWithAudit([{ type: 'set', ref: doc(db, 'settings', 'platform'), data: { yieldThresholds: payload }, options: { merge: true } }], actor, 'PARAMETRES_MODIFIES', 'Seuils « Faible » réglés à 1,3 m (barre 1,8 m) et 1,9 m (barre 2,4 m) pour l\'import SMI.');
    setYieldThresholds(payload);
    setThIssues(thresholdIssues());
    setReport(null);
  });

  // ───────── 3. Vider ─────────
  const checkPurge = () => run('Contrôle avant purge', async () => { setPurgeCheck(await runCheckPurge(firestorePort)); });
  const purgeTotal = purgeCheck?.total ?? 0;
  const purgeBlocked = !purgeCheck || purgeCheck.blockers.length > 0;

  const purge = () => run('Purge', async () => {
    if (confirmWord !== PURGE_CONFIRM_WORD) throw new Error(`tapez ${PURGE_CONFIRM_WORD} pour confirmer.`);
    if (purgeBlocked) throw new Error('contrôles avant purge non satisfaits.');
    // Trop de documents pour un seul lot : la trace est écrite AVANT ; si elle échoue, la purge ne démarre pas.
    await writeAuditOrThrow(actor, 'IMPORT_SMI_PURGE_DEBUT', `Purge des données lancée avant l'import SMI (${purgeTotal} documents prévus).`);
    const res = await runPurge(firestorePort);
    setPurgeDone(res);
    await writeAudit(actor, 'IMPORT_SMI_PURGE', `Données vidées avant l'import SMI (${res.deleted} documents supprimés). Restant : ${res.remaining.map(r => `${r.name} ${r.count}`).join(', ') || 'rien'}.`);
  });
  const purgeOk = !!purgeDone && purgeDone.remaining.every(r => r.name === 'attachements');

  // ───────── 4. Importer ─────────
  const doImport = () => run('Import', async () => {
    if (!built || !parsed || !previewOk) throw new Error('aperçu non validé.');
    setImportLog([]); setFinalReport(null);
    // Trop de documents pour un seul lot : la trace est écrite AVANT ; si elle échoue, l'import ne démarre pas.
    await writeAuditOrThrow(actor, 'IMPORT_SMI_DEBUT', `Import SMI juillet–novembre 2026 lancé : ${built.registers.length} registres, ${built.plannings.length} fiches, ${built.chantiers.length} chantiers, ${built.personnel.length} personnes, ${built.explanations.length} explications prévus.`);
    const res = await runImport(firestorePort, parsed, built, { email: actor.email, name: actor.name }, m => setImportLog(prev => [...prev, m]));
    setFinalReport({ ok: res.ok, lines: res.ok ? [`0 écart (${res.checks} contrôles, base relue).`] : res.problems });
    await writeAudit(actor, 'IMPORT_SMI', `Import SMI juillet–novembre 2026 : ${built.registers.length} registres, ${built.plannings.length} fiches, ${built.chantiers.length} chantiers, ${built.personnel.length} personnes, ${built.explanations.length} explications. Contrôle final : ${res.ok ? '0 écart' : `${res.problems.length} écart(s)`}.`);
  });

  const step = (n: number, title: string, done: boolean, children: React.ReactNode) => (
    <section className={CARD}>
      <h2 className="text-[14px] font-black text-slate-900 flex items-center gap-2">
        <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] ${done ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-600'}`}>{done ? '✓' : n}</span>
        {title}
      </h2>
      {children}
    </section>
  );

  return (
    <div className="max-w-5xl mx-auto space-y-5 px-1 pb-10">
      <div className={CARD}>
        <h1 className="text-xl font-black text-slate-900 flex items-center gap-2"><Database className="w-5 h-5 text-amber-600" /> Import SMI — juillet à novembre 2026</h1>
        <p className="text-[12px] font-semibold text-slate-600 leading-relaxed">
          Quatre étapes dans l'ordre. Jamais touchés : comptes, sites, réglages de la plateforme (settings/platform et platform_settings), engins, dates de clôture.
          Chaque étape est tracée dans le journal d'audit.
        </p>
        {busy && <p className="text-[12px] font-bold text-amber-700">{busy} en cours… ne fermez pas la page.</p>}
        {error && <p className="text-[12px] font-bold text-rose-700 flex items-start gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> {error}</p>}
      </div>

      {step(1, 'Sauvegarder toute la base', !!backupDone, <>
        <div className="flex flex-wrap gap-2">
          <button className={`${BTN} bg-slate-100 hover:bg-slate-200 text-slate-800`} disabled={!!busy} onClick={countForBackup}>Compter les documents</button>
          <button className={`${BTN} bg-amber-500 hover:bg-amber-600 text-white`} disabled={!!busy || !backupCounts || backupTotal > BACKUP_READ_LIMIT} onClick={downloadBackup}><Download className="w-4 h-4" /> Télécharger la sauvegarde</button>
        </div>
        {backupCounts && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-1 text-[11.5px]">
            {backupCounts.map(c => <div key={c.name} className="flex justify-between border-b border-slate-100 py-0.5"><span className="text-slate-600">{c.name} <span className="text-slate-400">({c.kind})</span></span><span className="font-mono font-bold">{fmtNum(c.count, 0)}</span></div>)}
            <div className={`col-span-full font-black ${backupTotal > BACKUP_READ_LIMIT ? 'text-rose-700' : 'text-slate-800'}`}>Total : {fmtNum(backupTotal, 0)} lectures (limite {fmtNum(BACKUP_READ_LIMIT, 0)})</div>
          </div>
        )}
        {backupDone && <p className="text-[12px] font-bold text-emerald-700">Sauvegarde téléchargée : {backupDone.file} ({fmtNum(backupDone.docs, 0)} documents). Gardez ce fichier avant de continuer.</p>}
      </>)}

      {step(2, 'Aperçu des classeurs et contrôle des totaux', previewOk, <>
        <div className="grid sm:grid-cols-2 gap-2">
          {FILES.map(f => (
            <label key={f.key} className="flex items-center gap-2 border border-slate-200 rounded-xl px-3 py-2 text-[11.5px] cursor-pointer hover:bg-slate-50">
              <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="min-w-0">
                <span className="block font-bold text-slate-800">{f.label}</span>
                <span className={`block truncate ${files[f.key] && files[f.key]!.name !== f.expected ? 'text-amber-700' : 'text-slate-400'}`}>{files[f.key]?.name || f.expected}</span>
              </span>
              <input type="file" accept=".xlsx" className="hidden" onChange={e => { const file = e.target.files?.[0]; if (file) { setFiles(p => ({ ...p, [f.key]: file })); setReport(null); setParsed(null); setBuilt(null); } }} />
            </label>
          ))}
        </div>
        <button className={`${BTN} bg-slate-900 hover:bg-slate-800 text-white`} disabled={!!busy || !backupDone} onClick={preview}><Upload className="w-4 h-4" /> Lire et contrôler</button>
        {!backupDone && <p className="text-[11px] text-slate-500">Disponible après la sauvegarde.</p>}
        {thIssues.length > 0 && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 space-y-1.5">
            {thIssues.map(t => <p key={t} className="text-[11.5px] font-bold text-rose-800">{t}</p>)}
            <button className={`${BTN} bg-white border border-rose-300 text-rose-800`} disabled={!!busy} onClick={fixThresholds}>Régler à 1,3 / 1,9</button>
          </div>
        )}
        {built && parsed && (
          <div className="text-[11.5px] space-y-1.5">
            <p className="font-semibold text-slate-700">{parsed.rows.length} lignes, {built.personnel.length} personnes, {built.chantiers.length} chantiers, {built.registers.length} registres, {built.plannings.length} fiches de planification, {built.explanations.length} explications (arriéré : {JSON.stringify(built.backlog)}).</p>
            {gapCounts && builtGapCounts && (
              <p className={gapsOk ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                Explications : {builtGapCounts.ratees} volées ratées (+ {gapCounts.unexplained} à justifier), {builtGapCounts.lowYield} rendements faibles, {builtGapCounts.annex} travaux annexes.
              </p>
            )}
            {built.problems.map(p => <p key={p} className="text-rose-700 font-bold">{p}</p>)}
            {built.twoChiefs.length > 0 && <p className="text-slate-600">Deuxième chef de secteur sur {built.twoChiefs.length} postes : {built.twoChiefs.join(' ; ')}.</p>}
          </div>
        )}
        {built && (
          <div className="space-y-2 border border-slate-200 rounded-xl p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-black text-slate-800">Détail par type d'avancement (ce qui sera dans la plateforme)</span>
              <select value={breakdownMonth} onChange={e => setBreakdownMonth(e.target.value as SmiMonth | 'all')} className="border border-slate-300 rounded-lg px-2 py-1 text-[11.5px] font-bold">
                <option value="all">Juillet à novembre</option>
                {SMI_MONTHS.map(m => <option key={m} value={m}>{SMI_MONTH_LABELS[m]}</option>)}
              </select>
            </div>
            <TypeBreakdownTable tb={typeBreakdown(built.registers.filter(r => breakdownMonth === 'all' || r.id.startsWith(breakdownMonth)).map(r => r.data))} totalLabel={breakdownMonth === 'all' ? 'Total juillet à novembre' : 'Total du mois'} />
          </div>
        )}
        {report && (
          <div className="space-y-1">
            <p className={`text-[12px] font-black ${report.ok ? 'text-emerald-700' : 'text-rose-700'}`}>
              {report.ok ? <><CheckCircle2 className="w-4 h-4 inline" /> {report.lines.length} contrôles, 0 écart.</> : `${report.lines.filter(l => !l.ok).length} écart(s) sur ${report.lines.length} contrôles : import impossible.`}
            </p>
            <div className="max-h-72 overflow-auto border border-slate-200 rounded-xl">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 sticky top-0"><tr><th className="p-1.5 text-left">Contrôle</th><th className="p-1.5 text-right">Fichier</th><th className="p-1.5 text-right">Plateforme</th></tr></thead>
                <tbody>
                  {[...report.lines].sort((a, b) => Number(a.ok) - Number(b.ok)).map((l, i) => (
                    <tr key={i} className={l.ok ? '' : 'bg-rose-50 text-rose-800 font-bold'}>
                      <td className="p-1.5">{l.group} — {l.label}</td>
                      <td className="p-1.5 text-right font-mono">{fmtNum(l.expected, 2)}</td>
                      <td className="p-1.5 text-right font-mono">{fmtNum(l.actual, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </>)}

      {step(3, 'Vider les données', purgeOk, <>
        <button className={`${BTN} bg-slate-100 hover:bg-slate-200 text-slate-800`} disabled={!!busy || !previewOk} onClick={checkPurge}>Contrôler avant de vider</button>
        {!previewOk && <p className="text-[11px] text-slate-500">Disponible quand l'aperçu est sans écart.</p>}
        {purgeCheck && (
          <div className="text-[11.5px] space-y-1.5">
            <p className="text-slate-700">Demandes d'approbation en attente : {purgeCheck.pendingApprovals} · attachements signés de juillet à novembre 2026 : {purgeCheck.signed.join(', ') || 'aucun'}</p>
            {purgeCheck.blockers.map(b => <p key={b} className="text-rose-700 font-bold">{b}</p>)}
            <p className="text-slate-700">Dates de clôture (non modifiées) : <span className="font-mono">{purgeCheck.closures}</span></p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-1">
              {purgeCheck.toDelete.map(c => <div key={c.name} className="flex justify-between border-b border-slate-100 py-0.5"><span className="text-slate-600">{c.name}</span><span className="font-mono font-bold">{fmtNum(c.count, 0)}</span></div>)}
            </div>
            <p className={`font-black ${purgeTotal > PURGE_DELETE_LIMIT ? 'text-rose-700' : 'text-slate-800'}`}>{fmtNum(purgeTotal, 0)} documents à supprimer (limite du jour {fmtNum(PURGE_DELETE_LIMIT, 0)}).</p>
            <div className="flex flex-wrap items-center gap-2">
              <input value={confirmWord} onChange={e => setConfirmWord(e.target.value)} placeholder={`Tapez ${PURGE_CONFIRM_WORD}`} className="border border-slate-300 rounded-lg px-3 py-2 text-[12px] font-bold w-40" />
              <button className={`${BTN} bg-rose-600 hover:bg-rose-700 text-white`} disabled={!!busy || purgeBlocked || confirmWord !== PURGE_CONFIRM_WORD} onClick={purge}><Trash2 className="w-4 h-4" /> Vider les données</button>
            </div>
          </div>
        )}
        {purgeDone && (
          <p className={`text-[12px] font-bold ${purgeOk ? 'text-emerald-700' : 'text-rose-700'}`}>
            {purgeDone.deleted} documents supprimés. {purgeDone.remaining.length === 0 ? 'Collections de données vides.' : `Restant : ${purgeDone.remaining.map(r => `${r.name} ${r.count}`).join(', ')}${purgeOk ? ' (attachements signés gardés).' : '.'}`}
          </p>
        )}
      </>)}

      {step(4, 'Importer et contrôler la base', !!finalReport?.ok, <>
        <button className={`${BTN} bg-emerald-700 hover:bg-emerald-800 text-white`} disabled={!!busy || !purgeOk || !previewOk} onClick={doImport}><Database className="w-4 h-4" /> Importer</button>
        {importLog.map((l, i) => <p key={i} className="text-[11.5px] text-slate-700">{l}</p>)}
        {finalReport && (
          <div className={`rounded-xl p-3 border ${finalReport.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>
            <p className="text-[12px] font-black">{finalReport.ok ? 'Contrôle final réussi' : 'Contrôle final : écarts'}</p>
            {finalReport.lines.map((l, i) => <p key={i} className="text-[11.5px] font-semibold">{l}</p>)}
          </div>
        )}
      </>)}

      {/* Outil indépendant des 4 étapes : report des anciens mètres des creusements divers (porte du métrage) */}
      <DfMeterTransferCard actor={actor} />
    </div>
  );
};

export default ImportSMI;
