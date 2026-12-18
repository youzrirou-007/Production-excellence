import React, { useMemo, useState } from 'react';
import { AlertOctagon, ArrowUpRight, Check, Lock, PenLine, Ruler, X } from 'lucide-react';
import { toFixedFr } from '../../lib/formatNumber';
import { isCertAlert, isConsoAlert } from '../../lib/certification';

/* ──────────────────────────────────────────────────────────────────────────
   Attachements & Fiabilité (Espace DT) : le rapprochement du mois entre les
   métrages déclarés sur la plateforme et les métrages signés par le géomètre.
   Aucun calcul métier ici : l'Espace DT donne les lignes et leur état.
   ────────────────────────────────────────────────────────────────────────── */

export type AttState = 'attente' | 'conforme' | 'surveiller' | 'gonflage' | 'sous';

/** Libellé de la section d'un chantier d'attachement (jamais « 12 m² » par défaut). */
const sectionText = (s: string | undefined | null): string =>
  s === '9' ? 'Traçage 9 m²' : s === '12' ? 'Galerie 12 m²' : s === '4' ? 'Section 4 m²' : s ? `Section ${String(s).replace('.', ',')} m²` : 'Sans section';

export interface AttRow {
  id: string;
  name: string;
  secteur: string;
  /** Section du chantier : '4', '9', '12' ou '' (sans section). */
  section: string;
  declare: number;
  /** Métrage signé par le géomètre ; null tant qu'il n'est pas saisi. */
  geo: number | null;
  ecartPct: number | null;
  state: AttState;
  /** Correction appliquée aux scores (géomètre ÷ déclaré) ; null si le chantier est provisoire. */
  k?: number | null;
  /** Mètres certifiés du mois (déclaré × correction). */
  certified?: number | null;
  /** Mention : mesure reportée, mesure cumulée avec le mois précédent… */
  note?: string | null;
}

export interface AttHistory { mois: string; label: string; ecartPct: number | null; state: AttState; sansRegistre: boolean }

export interface SaisieRow {
  chantierId: string; chantierName: string; secteur: string; galleryType: string; metrageGeometre: number | null;
  /** 0 tapé sur un chantier travaillé : « Mesure reportée au mois prochain » (true) ou « 0 m réellement mesuré » (false). */
  mesureReportee?: boolean;
  /** La mesure de ce mois inclut les mètres provisoires du mois précédent. */
  cumulPrecedent?: boolean;
}

export interface ConsoInput { anfoKg: number | null; tovexKg: number | null; amorces: number | null }

/** Résumé de la certification du mois (scores) affiché sous les tuiles. */
export interface CertSummary {
  declared: number; certified: number; provisional: number; unassigned: number; unattributedGeo: number;
  explosives: Array<{ label: string; unit: string; declared: number; real: number | null; k: number | null }>;
}

// Correction hors de la plage habituelle : avertissement (faute de frappe probable), jamais un blocage. Règle unique : lib/certification.
const isAlertK = isCertAlert;
const kTxt = (k: number | null) => (k === null ? '—' : `× ${toFixedFr(k, 2)}`);

const MONO = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' } as const;
const GOLD_BTN = 'inline-flex items-center gap-1.5 text-[10px] font-bold px-3 py-2 rounded-lg border border-[#E2C675] bg-white text-[#7C6A3E] hover:border-[#b8860b] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
const GOLD_SOLID = 'inline-flex items-center gap-1.5 text-[10px] font-black px-4 py-2.5 rounded-lg bg-gradient-to-r from-[#B8860B] to-[#D9B45A] text-white hover:brightness-105 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const STATE: Record<AttState, { label: string; chip: string; text: string }> = {
  attente: { label: 'En attente', chip: 'bg-slate-50 text-slate-500 border-slate-200', text: 'text-slate-400' },
  conforme: { label: 'Conforme', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200', text: 'text-emerald-700' },
  surveiller: { label: 'À surveiller', chip: 'bg-amber-50 text-amber-700 border-amber-200', text: 'text-amber-700' },
  gonflage: { label: 'Gonflage', chip: 'bg-rose-50 text-rose-700 border-rose-200', text: 'text-rose-700' },
  sous: { label: 'Sous-déclaré', chip: 'bg-sky-50 text-sky-700 border-sky-200', text: 'text-sky-700' },
};
const signed = (v: number, n = 1, unit = '') => `${v > 0 ? '+' : v < 0 ? '−' : ''}${toFixedFr(Math.abs(v), n)}${unit}`;

const Tile: React.FC<{ label: string; value: React.ReactNode; note?: React.ReactNode }> = ({ label, value, note }) => (
  <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
    <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-2">{label}</p>
    <div className="text-[24px] font-extrabold leading-none text-[#0E2A38]" style={MONO}>{value}</div>
    {note && <p className="text-[10px] font-semibold text-slate-400 mt-2">{note}</p>}
  </div>
);

export const AttachementsView: React.FC<{
  month: string;
  onMonth: (m: string) => void;
  monthLabel: string;
  loading: boolean;
  /** Attachement du mois ; null s'il n'est pas encore saisi. */
  att: {
    valide: boolean; validePar?: string | null; dateValidation?: string | null; dateSaisie?: string | null; saisiPar?: string | null;
    motifAnnulation?: string | null; annulePar?: string | null; dateAnnulation?: string | null;
  } | null;
  rows: AttRow[];
  totals: { geo: number; declare: number; ecart: number | null; ecartPct: number | null; state: AttState };
  seuilFiable: number;
  seuilSuspect: number;
  /** Mètres scellés du mois sur des chantiers absents de l'attachement (non comparés). */
  outsideMeters: number;
  /** Mètres déclarés sur les chantiers de l'attachement pas encore mesurés (exclus de l'écart). */
  pendingMeters: number;
  anomalies: Array<{ chantierName: string; consecutiveMonths: number }>;
  history: AttHistory[];
  onSign: () => Promise<void>;
  /** Annule la signature (déverrouille le mois) ; le motif est obligatoire. */
  onUnsign: (motif: string) => Promise<void>;
  // Saisie
  saisieOpen: boolean;
  saisieData: SaisieRow[];
  declaredById: Record<string, number>;
  onOpenSaisie: () => void;
  onCloseSaisie: () => void;
  onSaisieValue: (chantierId: string, value: number | null) => void;
  onSaveSaisie: () => void;
  saving: boolean;
  /** Chantiers provisoires du mois précédent (mètres non encore certifiés) : id → mètres. */
  prevProvisional: Record<string, number>;
  prevMonthLabel: string;
  /** Mètres provisoires des mois précédents repris dans des mesures cumulées de ce mois (inclus dans le déclaré comparé). */
  cumulMeters: number;
  /** Chantiers provisoires du mois précédent pas encore repris dans une mesure cumulée de ce mois (rappel). */
  prevPendingIds: string[];
  /** Nom de chaque chantier (pour les rappels, même avant toute saisie). */
  chantierNames: Record<string, string>;
  onSaisieFlag: (chantierId: string, patch: { mesureReportee?: boolean; cumulPrecedent?: boolean }) => void;
  conso: ConsoInput;
  onConso: (patch: Partial<ConsoInput>) => void;
  /** Explosifs déclarés du mois (registres scellés, toute la mine). */
  declaredExplosives: { anfo: number; tovex: number; amorces: number };
  certSummary: CertSummary | null;
}> = (p) => {
  const fromPrev = p.prevMonthLabel === 'mois antérieurs' ? 'des mois antérieurs' : `de ${p.prevMonthLabel}`;
  const [sector, setSector] = useState<string>('all');
  const [confirmUnsign, setConfirmUnsign] = useState(false);
  const [motif, setMotif] = useState('');
  const locked = !!p.att?.valide;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const prevIds = Object.keys(p.prevProvisional || {});
  const prevTotal = prevIds.reduce((t, id) => t + (p.prevProvisional[id] || 0), 0);
  const chantierNameOf = (id: string) => p.saisieData.find((c) => c.chantierId === id)?.chantierName || p.rows.find((r) => r.id === id)?.name || id;

  // Lecture d'une ligne de saisie : déclaré à comparer (avec le cumul), correction, alerte.
  const saisieLine = (c: SaisieRow) => {
    const dec = p.declaredById[c.chantierId] || 0;
    const prev = c.cumulPrecedent ? (p.prevProvisional[c.chantierId] || 0) : 0;
    const denom = dec + prev;
    const entered = c.metrageGeometre !== null && c.metrageGeometre !== undefined;
    const v = Number(c.metrageGeometre) || 0;
    const reportee = entered && v === 0 && denom > 0 && c.mesureReportee !== false;
    const measured = entered && !reportee;
    const k = measured && denom > 0 ? v / denom : null;
    const pct = !measured ? null : v > 0 ? ((denom - v) / v) * 100 : denom > 0 ? 100 : null;
    return { dec, prev, denom, entered, v, reportee, measured, k, pct, certified: measured && k !== null ? dec * k : dec, alert: isAlertK(k) };
  };
  const consoRows = ([
    ['ANFO', 'kg', 'anfoKg', p.declaredExplosives.anfo],
    ['Tovex', 'kg', 'tovexKg', p.declaredExplosives.tovex],
    ['Amorces', '', 'amorces', p.declaredExplosives.amorces],
  ] as const).map(([label, unit, key, declared]) => {
    const real = p.conso[key];
    const k = real !== null && declared > 0 ? real / declared : null;
    return { label, unit, key, declared, real, k, alert: isConsoAlert(k) };
  });
  const previewData = useMemo(() => {
    if (!preview) return null;
    const bySec = new Map<string, { declared: number; certified: number; provisional: number }>();
    let alerts = 0;
    p.saisieData.forEach((c) => {
      const l = saisieLine(c);
      if (l.dec <= 0 && !l.measured) return;
      const key = c.secteur || 'Secteur non renseigné';
      const e = bySec.get(key) || { declared: 0, certified: 0, provisional: 0 };
      e.declared += l.dec;
      e.certified += l.certified;
      if (!l.measured) e.provisional += l.dec;
      bySec.set(key, e);
      if (l.alert) alerts++;
    });
    consoRows.forEach((r) => { if (r.alert) alerts++; });
    return { sectors: Array.from(bySec.entries()).sort((a, b) => a[0].localeCompare(b[0])), alerts };
  }, [preview, p.saisieData, p.conso, p.declaredById, p.prevProvisional, p.declaredExplosives]); // eslint-disable-line react-hooks/exhaustive-deps

  const sectors = useMemo(() => Array.from(new Set(p.rows.map((r) => r.secteur).filter(Boolean))).sort(), [p.rows]);
  const shown = useMemo(() => {
    const list = sector === 'all' ? p.rows : p.rows.filter((r) => r.secteur === sector);
    // Les plus gros gonflages d'abord, puis les chantiers en attente.
    return [...list].sort((a, b) => (a.geo === null ? 1 : 0) - (b.geo === null ? 1 : 0) || (b.declare - (b.geo ?? 0)) - (a.declare - (a.geo ?? 0)));
  }, [p.rows, sector]);
  const maxM = Math.max(1, ...p.rows.map((r) => Math.max(r.declare, r.geo ?? 0)));
  const toVerify = p.rows.filter((r) => r.state === 'gonflage');
  const hasGeo = p.rows.some((r) => r.geo !== null);
  const maxHist = Math.max(p.seuilSuspect * 1.6, ...p.history.map((h) => Math.abs(h.ecartPct ?? 0)));

  const run = async (fn: () => Promise<void>, msg: string) => {
    setBusy(true); setError(null);
    try { await fn(); setConfirmUnsign(false); setMotif(''); } catch { setError(msg); } finally { setBusy(false); }
  };

  const statusPill = !p.att ? { label: 'Non saisi', chip: STATE.attente.chip }
    : p.att.valide ? { label: 'Signé', chip: STATE.conforme.chip }
    : { label: 'En attente de signature', chip: STATE.surveiller.chip };

  return (
    <div className="space-y-4">
      {/* En-tête du mois */}
      <div className="rounded-2xl border border-[#E2C675] bg-[#FFFCF1] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Rapprochement géomètre</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-2.5">
            <span className="text-[22px] sm:text-[26px] font-extrabold leading-tight text-[#0E2A38] capitalize">{p.monthLabel}</span>
            <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wide ${statusPill.chip}`}>{statusPill.label}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="month" value={p.month} onChange={(e) => e.target.value && p.onMonth(e.target.value)} aria-label="Mois de clôture"
            className="bg-white border border-[#E2C675] text-[#7C6A3E] text-[11px] font-bold rounded-lg px-3 py-1.5 outline-none" />
          {locked ? (
            <span className="inline-flex items-center gap-1.5 text-[10px] font-black px-4 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800"
              title="Pour modifier, annulez d'abord la signature (motif obligatoire).">
              <Lock className="w-3.5 h-3.5" />Mois signé · verrouillé
            </span>
          ) : (
            <button type="button" className={GOLD_SOLID} onClick={p.onOpenSaisie}>
              <Ruler className="w-3.5 h-3.5" />{p.att ? 'Modifier les métrages et la consommation' : 'Saisir les métrages et la consommation'}
            </button>
          )}
        </div>
      </div>

      {p.prevPendingIds.length > 0 && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50/60 px-4 py-3">
          <p className="text-[12px] font-extrabold text-sky-900">À ne pas oublier : {p.prevPendingIds.length} chantier{p.prevPendingIds.length > 1 ? 's' : ''} {fromPrev} n'{p.prevPendingIds.length > 1 ? 'ont' : 'a'} pas été mesuré{p.prevPendingIds.length > 1 ? 's' : ''} ({toFixedFr(p.prevPendingIds.reduce((t, id) => t + (p.prevProvisional[id] || 0), 0), 1)} m provisoires)</p>
          <p className="text-[11px] font-semibold text-sky-800 mt-0.5">{p.prevPendingIds.map((id) => `${(p.chantierNames[id] || chantierNameOf(id))} (${toFixedFr(p.prevProvisional[id] || 0, 1)} m)`).join(' · ')}</p>
          <p className="text-[10px] font-semibold text-sky-700 mt-1">Si le géomètre les mesure ce mois, cochez « mesure cumulée » dans la saisie : ces mètres seront certifiés avec ceux de {p.monthLabel}.</p>
        </div>
      )}

      {p.loading ? (
        <div className="rounded-2xl border border-[#E8E4DA] bg-white h-56 grid place-items-center text-[11px] font-bold text-[#7C6A3E]">Chargement…</div>
      ) : !p.att ? (
        <div className="rounded-2xl border border-[#E8E4DA] bg-white p-6 sm:p-8">
          <div className="flex items-start gap-3 max-w-2xl">
            <span className="w-11 h-11 rounded-2xl bg-[#FFF7DC] border border-[#E2C675] grid place-items-center shrink-0"><Ruler className="w-5 h-5 text-[#B8860B]" /></span>
            <div>
              <p className="text-[15px] font-extrabold text-[#0E2A38]">Aucun attachement saisi pour {p.monthLabel}</p>
              <p className="text-[11px] font-semibold text-slate-500 mt-1">Saisissez les métrages signés par le géomètre : la comparaison avec les registres scellés et le score de fiabilité se font aussitôt.</p>
            </div>
          </div>
          <ol className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2">
            {([['Registres scellés', `${toFixedFr(p.totals.declare, 1)} m déclarés`, true], ['Métrages du géomètre', 'À saisir chantier par chantier', false], ['Signature du DT', 'Après contrôle des écarts', false]] as const).map(([t, n, done], i) => (
              <li key={t} className={`rounded-xl border px-3 py-2.5 ${done ? 'border-[#D9B45A] bg-[#FFF9E3]' : 'border-dashed border-slate-200'}`}>
                <p className="flex items-center gap-2 text-[11px] font-bold text-slate-700">
                  <span className={`w-5 h-5 rounded-full grid place-items-center text-[10px] font-black ${done ? 'bg-[#8C6A1F] text-white' : 'bg-slate-100 text-slate-400'}`}>{done ? <Check className="w-3 h-3" /> : i + 1}</span>{t}
                </p>
                <p className="text-[10px] font-semibold text-slate-400 mt-1 pl-7">{n}</p>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <>
          {/* Quatre lectures */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <Tile label="Signé par le géomètre" value={<>{hasGeo ? toFixedFr(p.totals.geo, 1) : '—'}<span className="text-[12px] font-bold text-slate-400"> m</span></>} note={`${p.rows.filter((r) => r.geo !== null).length} chantier(s) mesuré(s) sur ${p.rows.length}`} />
            <Tile label="Déclaré sur la plateforme" value={<>{toFixedFr(p.totals.declare, 1)}<span className="text-[12px] font-bold text-slate-400"> m</span></>} note={(p.pendingMeters > 0.05 ? `Chantiers mesurés · ${toFixedFr(p.pendingMeters, 1)} m en attente du géomètre` : 'Registres scellés, mêmes chantiers') + (p.cumulMeters > 0.05 ? ` · dont ${toFixedFr(p.cumulMeters, 1)} m des mois précédents (mesure cumulée)` : '')} />
            <Tile label="Écart" value={<span className={STATE[p.totals.state].text}>{p.totals.ecart === null ? '—' : signed(p.totals.ecart, 1)}<span className="text-[12px] font-bold text-slate-400"> m</span></span>}
              note={p.totals.ecartPct === null ? 'En attente du géomètre' : `${signed(p.totals.ecartPct, 1, ' %')} du métrage géomètre`} />
            <Tile label="Fiabilité" value={<span className={`text-[18px] ${STATE[p.totals.state].text}`}>{STATE[p.totals.state].label}</span>}
              note={`Conforme ≤ ${p.seuilFiable} % · gonflage > ${p.seuilSuspect} %`} />
          </div>

          {p.certSummary && (
            <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-2">Certification du mois · base des scores RH</p>
              <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)] gap-3">
                <div className="rounded-xl border border-[#EEEAE0] px-3 py-2.5">
                  <p className="text-[11px] font-bold text-slate-500">Mètres forés</p>
                  <p className="text-[15px] font-extrabold text-[#0E2A38]" style={MONO}>{toFixedFr(p.certSummary.declared, 1)} m déclarés → {toFixedFr(p.certSummary.certified, 1)} m certifiés</p>
                  <p className="text-[10px] font-semibold text-slate-400 mt-0.5">
                    {p.certSummary.provisional > 0.05 ? `dont ${toFixedFr(p.certSummary.provisional, 1)} m provisoires (non mesurés, gardés au déclaré)` : 'Tous les chantiers forés sont mesurés'}
                    {p.certSummary.unassigned > 0.05 ? ` · ${toFixedFr(p.certSummary.unassigned, 1)} m sur des lignes sans chantier reconnu (gardés au déclaré)` : ''}
                    {p.certSummary.unattributedGeo > 0.05 ? ` · ${toFixedFr(p.certSummary.unattributedGeo, 1)} m mesurés sans déclaration (attribués à personne)` : ''}
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {p.certSummary.explosives.map((e) => (
                    <div key={e.label} className="rounded-xl border border-[#EEEAE0] px-3 py-2.5">
                      <p className="text-[11px] font-bold text-slate-500">{e.label}</p>
                      <p className={`text-[15px] font-extrabold ${isConsoAlert(e.k) ? 'text-amber-700' : 'text-[#0E2A38]'}`} style={MONO}>{e.real === null ? 'Non saisi' : e.k === null ? 'Non réparti' : kTxt(e.k)}</p>
                      <p className="text-[10px] font-semibold text-slate-400 mt-0.5" style={MONO}>{toFixedFr(e.declared, e.unit ? 1 : 0)}{e.unit ? ` ${e.unit}` : ''} déclarés{e.real !== null ? ` · ${toFixedFr(e.real, e.unit ? 1 : 0)} consommés` : ''}</p>
                    </div>
                  ))}
                </div>
              </div>
              <p className="text-[10px] font-semibold text-slate-400 mt-2">Les registres scellés ne sont jamais modifiés : chaque ligne de forage est multipliée par la correction de son chantier (mètres) et par celle de la mine (explosifs). Le nombre de volées ne change pas.</p>
            </div>
          )}

          {/* Signature */}
          <div className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${p.att.valide ? 'border-emerald-200 bg-emerald-50/40' : 'border-[#E2C675] bg-[#FFFCF1]'}`}>
            <div className="flex items-start gap-3 min-w-0">
              <span className={`w-10 h-10 rounded-xl grid place-items-center shrink-0 ${p.att.valide ? 'bg-emerald-100 text-emerald-700' : 'bg-[#FFF3C9] text-[#9C7A2B]'}`}><PenLine className="w-5 h-5" /></span>
              <div className="min-w-0">
                <p className="text-[13px] font-extrabold text-[#0E2A38]">{p.att.valide ? 'Rapprochement signé' : 'Signature du Directeur technique'}</p>
                <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                  {p.att.valide
                    ? `Signé par ${p.att.validePar || 'le Directeur technique'}${p.att.dateValidation ? ` le ${new Date(p.att.dateValidation).toLocaleDateString('fr-FR')}` : ''} : le mois est verrouillé (métrages et consommation). Pour corriger, annulez la signature avec un motif.`
                    : hasGeo ? 'Contrôlez les écarts ci-dessous, puis signez : la signature verrouille le mois (métrages et consommation).' : 'La signature est possible dès que le géomètre a saisi ses métrages.'}
                  {p.att.saisiPar && <span className="text-slate-400"> Métrages saisis par {p.att.saisiPar}{p.att.dateSaisie ? ` le ${new Date(p.att.dateSaisie).toLocaleDateString('fr-FR')}` : ''}.</span>}
                </p>
                {!p.att.valide && p.att.motifAnnulation && (
                  <p className="text-[10px] font-semibold text-slate-400 mt-1">Dernière signature annulée{p.att.annulePar ? ` par ${p.att.annulePar}` : ''}{p.att.dateAnnulation ? ` le ${new Date(p.att.dateAnnulation).toLocaleDateString('fr-FR')}` : ''} · motif : « {p.att.motifAnnulation} »</p>
                )}
                {error && <p className="text-[11px] font-bold text-rose-700 mt-1">{error}</p>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {p.att.valide ? (
                confirmUnsign ? (
                  <div className="w-full sm:w-[360px] space-y-2">
                    <label className="block">
                      <span className="block text-[10px] font-black text-rose-800 mb-1">Motif de l'annulation (obligatoire)</span>
                      <textarea value={motif} onChange={(e) => setMotif(e.target.value)} rows={2} maxLength={300}
                        placeholder="Ex. : erreur de saisie sur le chantier TR 990"
                        className="w-full bg-white border border-rose-200 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 outline-none focus:border-rose-400" />
                    </label>
                    <div className="flex flex-wrap justify-end gap-2">
                      <button type="button" className={GOLD_BTN} onClick={() => { setConfirmUnsign(false); setMotif(''); }} disabled={busy}>Garder la signature</button>
                      <button type="button" className="inline-flex items-center gap-1.5 text-[10px] font-black px-3 py-2 rounded-lg border border-rose-300 bg-white text-rose-700 hover:bg-rose-50 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed" disabled={busy || motif.trim().length < 5}
                        onClick={() => run(() => p.onUnsign(motif.trim()), "L'annulation n'a pas pu être enregistrée. Vérifiez la connexion et réessayez.")}>Annuler la signature</button>
                    </div>
                    {motif.trim().length > 0 && motif.trim().length < 5 && <p className="text-[10px] font-bold text-rose-700">Le motif doit faire au moins 5 caractères.</p>}
                  </div>
                ) : (
                  <button type="button" className={GOLD_BTN} onClick={() => setConfirmUnsign(true)}>Annuler la signature</button>
                )
              ) : (
                <button type="button" className={GOLD_SOLID} disabled={busy || !hasGeo}
                  onClick={() => run(p.onSign, "La signature n'a pas pu être enregistrée. Vérifiez la connexion et réessayez.")}>
                  <Check className="w-3.5 h-3.5" />{busy ? 'Enregistrement…' : 'Signer et valider le mois'}
                </button>
              )}
            </div>
          </div>

          {p.outsideMeters > 0.05 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[11px] font-semibold text-amber-800">
              {toFixedFr(p.outsideMeters, 1)} m des registres scellés de {p.monthLabel} concernent des chantiers absents de cet attachement : ils ne sont pas comparés.
            </p>
          )}

          {(toVerify.length > 0 || p.anomalies.length > 0) && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4">
              <p className="flex items-center gap-2 text-[12px] font-extrabold text-rose-800"><AlertOctagon className="w-4 h-4" />À vérifier sur le terrain</p>
              <ul className="mt-2 space-y-1 text-[11px] font-semibold text-rose-800">
                {toVerify.map((r) => (
                  <li key={r.id}>• <strong>{r.name}</strong> : {toFixedFr(r.declare, 1)} m déclarés pour {toFixedFr(r.geo ?? 0, 1)} m mesurés ({signed(r.ecartPct ?? 0, 0, ' %')}).</li>
                ))}
                {p.anomalies.map((a) => (
                  <li key={a.chantierName}>• <strong>{a.chantierName}</strong> : gonflage {a.consecutiveMonths} mois de suite — audit physique recommandé.</li>
                ))}
              </ul>
            </div>
          )}

          {/* Chantier par chantier */}
          <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Chantier par chantier</p>
              <div className="flex flex-wrap items-center gap-3">
                <p className="flex items-center gap-3 text-[10px] font-semibold text-slate-500">
                  <span className="inline-flex items-center gap-1"><i className="w-3 h-1.5 rounded-full bg-[#5C7785]" />Déclaré</span>
                  <span className="inline-flex items-center gap-1"><i className="w-3 h-1.5 rounded-full bg-[#B8860B]" />Géomètre</span>
                </p>
                {sectors.length > 1 && (
                  <div className="flex flex-wrap gap-1 rounded-xl bg-[#F4EFE1] p-1" role="group" aria-label="Secteur">
                    {['all', ...sectors].map((s) => (
                      <button key={s} type="button" onClick={() => setSector(s)} aria-pressed={sector === s}
                        className={`text-[10px] font-bold px-2.5 py-1 rounded-lg cursor-pointer ${sector === s ? 'bg-white text-[#0E2A38] shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{s === 'all' ? 'Tous' : s}</button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="space-y-2">
              {shown.map((r) => {
                const st = STATE[r.state];
                const diff = r.geo === null ? null : r.declare - r.geo;
                return (
                  <div key={r.id} className={`grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[200px_minmax(0,1fr)_230px_104px] items-center gap-x-3 gap-y-1.5 rounded-xl border px-3 py-2.5 ${r.state === 'gonflage' ? 'border-rose-200 bg-rose-50/40' : 'border-[#EEEAE0]'}`}>
                    <p className="min-w-0">
                      <span className="block truncate text-[12px] font-bold text-slate-800">{r.name}</span>
                      <span className="text-[10px] font-semibold text-slate-400">{r.secteur || 'Secteur ?'} · {sectionText(r.section)}</span>
                    </p>
                    <span className={`md:hidden justify-self-end px-2 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wide ${st.chip}`}>{st.label}</span>
                    <div className="col-span-2 md:col-span-1 space-y-1">
                      <div className="h-1.5 rounded-full bg-[#F3EFE4] overflow-hidden"><div className="h-full rounded-full bg-[#5C7785]" style={{ width: `${(r.declare / maxM) * 100}%` }} /></div>
                      <div className="h-1.5 rounded-full bg-[#F3EFE4] overflow-hidden"><div className="h-full rounded-full bg-[#B8860B]" style={{ width: `${((r.geo ?? 0) / maxM) * 100}%` }} /></div>
                    </div>
                    <p className="col-span-2 md:col-span-1 md:text-right" style={MONO}>
                      <span className={`text-[12px] font-black ${st.text}`}>{diff === null ? '—' : `${signed(diff, 1)} m`}</span>
                      <span className="text-[10px] font-semibold text-slate-400"> · {toFixedFr(r.declare, 1)} / {r.geo === null ? '—' : toFixedFr(r.geo, 1)} m{r.ecartPct !== null ? ` · ${signed(r.ecartPct, 0, ' %')}` : ''}</span>
                      {(r.k !== undefined && r.k !== null) && <span className={`block text-[10px] font-bold ${isAlertK(r.k) ? 'text-amber-700' : 'text-[#7C6A3E]'}`}>Correction {kTxt(r.k)} · {toFixedFr(r.certified ?? 0, 1)} m certifiés</span>}
                      {r.note && <span className="block font-sans text-[10px] font-bold text-sky-700">{r.note}</span>}
                    </p>
                    <span className={`hidden md:inline-flex justify-self-end px-2 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wide ${st.chip}`}>{st.label}</span>
                  </div>
                );
              })}
            </div>
            <p className="text-[10px] font-semibold text-slate-400 mt-3">Écart = déclaré − géomètre. Conforme jusqu'à ± {p.seuilFiable} % ; au-delà de + {p.seuilSuspect} %, le chantier est signalé comme gonflage.</p>
          </div>
        </>
      )}

      {/* Historique de fiabilité */}
      {p.history.length > 0 && (
        <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
          <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-3">Fiabilité des derniers mois · un clic ouvre le mois</p>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {p.history.map((h) => {
              const st = STATE[h.state];
              const pct = h.ecartPct ?? 0;
              const hgt = Math.min(1, Math.abs(pct) / maxHist) * 34;
              return (
                <button key={h.mois} type="button" onClick={() => p.onMonth(h.mois)} aria-pressed={h.mois === p.month}
                  className={`rounded-xl border px-2 py-2.5 text-center cursor-pointer transition-colors ${h.mois === p.month ? 'border-[#D9B45A] bg-[#FFF9E3]' : 'border-[#EEEAE0] hover:border-[#D9B45A]'}`}>
                  <span className="relative block h-[72px] mx-auto w-full" aria-hidden="true">
                    <span className="absolute inset-x-2 top-1/2 h-px bg-slate-200" />
                    {h.ecartPct !== null && (
                      <span className={`absolute left-1/2 -ml-2.5 w-5 rounded ${h.state === 'conforme' ? 'bg-emerald-500' : h.state === 'gonflage' ? 'bg-rose-500' : h.state === 'sous' ? 'bg-sky-500' : 'bg-amber-500'}`}
                        style={pct >= 0 ? { bottom: '50%', height: Math.max(2, hgt) } : { top: '50%', height: Math.max(2, hgt) }} />
                    )}
                  </span>
                  <span className={`block text-[12px] font-black ${st.text}`} style={MONO}>{h.ecartPct === null ? '—' : signed(h.ecartPct, 1, ' %')}</span>
                  <span className="block text-[10px] font-bold text-slate-500 capitalize">{h.label}</span>
                  <span className="block text-[9px] font-semibold text-slate-400">{h.sansRegistre ? 'Sans registre' : h.ecartPct === null ? 'En attente' : st.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Saisie des métrages géomètre et de la consommation réelle d'explosifs */}
      {p.saisieOpen && (
        <div className="fixed inset-0 z-[260] bg-[#0E2A38]/25 backdrop-blur-[2px] overflow-y-auto p-3 sm:p-6 flex items-start sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Saisie des métrages géomètre"
          onClick={(e) => { if (e.target === e.currentTarget) { setPreview(false); p.onCloseSaisie(); } }}>
          <div className="bg-[#FFFDF6] border border-[#E2C675] rounded-2xl w-full max-w-3xl shadow-2xl my-auto">
            <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-[#EEEAE0]">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">{preview ? 'Vérification avant enregistrement' : 'Métrages du géomètre et consommation réelle'}</p>
                <p className="text-[18px] font-extrabold text-[#0E2A38] capitalize">{p.monthLabel}</p>
              </div>
              <button type="button" onClick={() => { setPreview(false); p.onCloseSaisie(); }} aria-label="Fermer" className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            {!preview ? (
              <>
                <div className="max-h-[62vh] overflow-y-auto px-5 py-3 space-y-1.5">
                  {prevIds.length > 0 && (
                    <div className="rounded-xl border border-sky-200 bg-sky-50/60 px-3 py-2.5 mb-2">
                      <p className="text-[11px] font-extrabold text-sky-900">{prevIds.length} chantier{prevIds.length > 1 ? 's' : ''} {fromPrev} non mesuré{prevIds.length > 1 ? 's' : ''} : {toFixedFr(prevTotal, 1)} m provisoires</p>
                      <p className="text-[10px] font-semibold text-sky-800 mt-0.5">Sur ces chantiers, la case « mesure cumulée » est proposée : décochez-la si le géomètre n'a mesuré que {p.monthLabel}.</p>
                    </div>
                  )}
                  {p.saisieData.map((c) => {
                    const l = saisieLine(c);
                    const prevAvail = p.prevProvisional[c.chantierId] || 0;
                    const askZero = l.entered && l.v === 0 && l.denom > 0;
                    return (
                      <div key={c.chantierId} className={`rounded-xl border bg-white px-3 py-2 ${l.alert ? 'border-amber-300' : 'border-[#EEEAE0]'}`}>
                        <div className="grid grid-cols-[minmax(0,1fr)_120px] sm:grid-cols-[minmax(0,1fr)_170px_130px] items-center gap-x-3 gap-y-1">
                          <p className="min-w-0">
                            <span className="block truncate text-[12px] font-bold text-slate-800">{c.chantierName}</span>
                            <span className="text-[10px] font-semibold text-slate-400">{c.secteur || 'Secteur ?'} · {sectionText(c.galleryType)}</span>
                          </p>
                          <p className="hidden sm:block text-right text-[10px] font-semibold text-slate-500" style={MONO}>
                            Déclaré {toFixedFr(l.dec, 1)} m{l.prev > 0 ? ` + ${toFixedFr(l.prev, 1)} m` : ''}
                            {l.pct !== null && <span className={`block font-black ${l.pct > p.seuilSuspect ? 'text-rose-700' : Math.abs(l.pct) <= p.seuilFiable ? 'text-emerald-700' : 'text-amber-700'}`}>écart {signed(l.pct, 0, ' %')} · {kTxt(l.k)}</span>}
                          </p>
                          <label className="flex items-center gap-1.5">
                            <input type="number" inputMode="decimal" step="0.1" min="0" value={c.metrageGeometre ?? ''} placeholder="non mesuré"
                              onChange={(e) => p.onSaisieValue(c.chantierId, e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0))}
                              aria-label={`Métrage géomètre ${c.chantierName}`}
                              className="w-full bg-white border border-[#E2C675] rounded-lg px-2.5 py-1.5 text-right text-[12px] font-black text-[#0E2A38] outline-none focus:border-[#B8860B]" style={MONO} />
                            <span className="text-[10px] font-bold text-slate-400">m</span>
                          </label>
                        </div>
                        {prevAvail > 0 && (
                          <label className="mt-1.5 flex items-center gap-2 text-[10px] font-bold text-sky-800 cursor-pointer">
                            <input type="checkbox" checked={!!c.cumulPrecedent} onChange={(e) => p.onSaisieFlag(c.chantierId, { cumulPrecedent: e.target.checked })} className="accent-sky-600" />
                            Mesure cumulée : inclut les {toFixedFr(prevAvail, 1)} m provisoires {fromPrev}
                          </label>
                        )}
                        {askZero && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-bold text-slate-600">0 m sur un chantier travaillé :</span>
                            {([[true, 'Mesure reportée au mois prochain'], [false, '0 m réellement mesuré']] as const).map(([val, label]) => (
                              <button key={label} type="button" aria-pressed={(c.mesureReportee !== false) === val}
                                onClick={() => p.onSaisieFlag(c.chantierId, { mesureReportee: val })}
                                className={`text-[10px] font-bold px-2.5 py-1 rounded-lg border cursor-pointer ${(c.mesureReportee !== false) === val ? 'border-[#B8860B] bg-[#FFF7DC] text-[#7C6A3E]' : 'border-slate-200 bg-white text-slate-500'}`}>{label}</button>
                            ))}
                          </div>
                        )}
                        {l.alert && <p className="mt-1 text-[10px] font-bold text-amber-700">Vérifiez la saisie : le géomètre donne {kTxt(l.k)} le déclaré. L'enregistrement reste possible.</p>}
                      </div>
                    );
                  })}

                  {/* Consommation réelle d'explosifs du mois (toute la mine) */}
                  <div className="rounded-xl border border-[#E2C675] bg-[#FFFCF1] px-3 py-3 mt-3">
                    <p className="text-[11px] font-extrabold text-[#0E2A38]">Consommation réelle d'explosifs du mois (toute la mine)</p>
                    <p className="text-[10px] font-semibold text-slate-500 mt-0.5">Laissez vide tant que le chiffre n'est pas connu : rien n'est ajusté. ANFO, Tovex et amorces ont chacun leur correction.</p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-2">
                      {consoRows.map((r) => (
                        <label key={r.key} className={`rounded-lg border bg-white px-2.5 py-2 block ${r.alert ? 'border-amber-300' : 'border-[#EEEAE0]'}`}>
                          <span className="block text-[10px] font-black text-[#7C6A3E]">{r.label}{r.unit ? ` (${r.unit})` : ''}</span>
                          <input type="number" inputMode="decimal" step={r.unit ? '0.1' : '1'} min="0" value={r.real ?? ''} placeholder="non saisi"
                            onChange={(e) => p.onConso({ [r.key]: e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0) } as Partial<ConsoInput>)}
                            className="mt-1 w-full bg-white border border-[#E2C675] rounded-lg px-2.5 py-1.5 text-right text-[12px] font-black text-[#0E2A38] outline-none focus:border-[#B8860B]" style={MONO} />
                          <span className="block text-[10px] font-semibold text-slate-400 mt-1" style={MONO}>Déclaré {toFixedFr(r.declared, r.unit ? 1 : 0)}{r.unit ? ` ${r.unit}` : ''}{r.k !== null ? ` · ${kTxt(r.k)}` : ''}</span>
                          {r.alert && <span className="block text-[10px] font-bold text-amber-700 mt-0.5">{r.k === 0 ? 'Vérifiez : 0 consommé pour des explosifs déclarés' : `Vérifiez : ${kTxt(r.k)} le déclaré`}</span>}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-t border-[#EEEAE0]">
                  <p className="text-[13px] font-extrabold text-[#0E2A38]">Total géomètre : <span style={MONO}>{toFixedFr(p.saisieData.reduce((t, c) => t + (Number(c.metrageGeometre) || 0), 0), 1)} m</span></p>
                  <div className="flex gap-2">
                    <button type="button" className={GOLD_BTN} onClick={p.onCloseSaisie}>Annuler</button>
                    <button type="button" className={GOLD_SOLID} onClick={() => setPreview(true)}>Vérifier avant d'enregistrer<ArrowUpRight className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              </>
            ) : previewData && (
              <>
                <div className="max-h-[62vh] overflow-y-auto px-5 py-4 space-y-3">
                  <p className="text-[11px] font-semibold text-slate-600">Voici l'effet de votre saisie sur les scores. Les registres scellés ne changent pas.</p>
                  <div className="rounded-xl border border-[#EEEAE0] bg-white overflow-hidden">
                    <div className="grid grid-cols-[minmax(0,1fr)_110px_110px_110px] gap-2 px-3 py-2 bg-[#FBF7EC] text-[10px] font-black uppercase tracking-wide text-[#7C6A3E]">
                      <span>Secteur</span><span className="text-right">Déclaré</span><span className="text-right">Certifié</span><span className="text-right">Provisoire</span>
                    </div>
                    {previewData.sectors.map(([sec, v]) => (
                      <div key={sec} className="grid grid-cols-[minmax(0,1fr)_110px_110px_110px] gap-2 px-3 py-2 border-t border-[#F1EDE2] text-[12px]" style={MONO}>
                        <span className="font-sans font-bold text-slate-800">{sec}</span>
                        <span className="text-right text-slate-600">{toFixedFr(v.declared, 1)} m</span>
                        <span className={`text-right font-black ${v.certified < v.declared - 0.05 ? 'text-rose-700' : v.certified > v.declared + 0.05 ? 'text-emerald-700' : 'text-[#0E2A38]'}`}>{toFixedFr(v.certified, 1)} m</span>
                        <span className="text-right text-sky-700">{v.provisional > 0.05 ? `${toFixedFr(v.provisional, 1)} m` : '—'}</span>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {consoRows.map((r) => (
                      <div key={r.key} className={`rounded-xl border bg-white px-3 py-2.5 ${r.alert ? 'border-amber-300' : 'border-[#EEEAE0]'}`}>
                        <p className="text-[10px] font-black text-[#7C6A3E]">{r.label}</p>
                        <p className="text-[14px] font-extrabold text-[#0E2A38]" style={MONO}>{r.real === null ? 'Non ajusté' : r.k === null ? 'Non réparti (rien de déclaré)' : kTxt(r.k)}</p>
                        <p className="text-[10px] font-semibold text-slate-400" style={MONO}>{toFixedFr(r.declared, r.unit ? 1 : 0)} → {r.real === null ? '—' : toFixedFr(r.real, r.unit ? 1 : 0)}{r.unit ? ` ${r.unit}` : ''}</p>
                      </div>
                    ))}
                  </div>
                  {previewData.alerts > 0 && (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-800">{previewData.alerts} valeur{previewData.alerts > 1 ? 's' : ''} hors de la plage habituelle (moins de la moitié ou plus d'une fois et demie le déclaré) : vérifiez une faute de frappe avant de confirmer.</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-4 border-t border-[#EEEAE0]">
                  <button type="button" className={GOLD_BTN} onClick={() => setPreview(false)}>Corriger</button>
                  <button type="button" className={GOLD_SOLID} onClick={() => { setPreview(false); p.onSaveSaisie(); }} disabled={p.saving}>{p.saving ? 'Enregistrement…' : 'Confirmer et enregistrer'}<Check className="w-3.5 h-3.5" /></button>
                </div>
              </>
            )}
            <p className="px-5 pb-4 -mt-2 text-[10px] font-semibold text-slate-400">Enregistrer remet le mois « en attente de signature ». Chaque enregistrement est tracé dans le journal d'audit.</p>
          </div>
        </div>
      )}
    </div>
  );
};
