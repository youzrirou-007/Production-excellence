import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, LabelList } from 'recharts';
import { ArrowUp, ArrowDown, Minus, CalendarRange, Activity, Undo2 } from 'lucide-react';
import { toFixedFr, fmtNum } from '../../lib/formatNumber';
import { buildAlignedDays } from '../../lib/alignedDays';
import { buildDaySummaries } from '../../lib/daySummaries';
import { computeSectorAggregates, rateOf, rateTone, type RateTone } from '../../lib/sectorAggregates';
import { getMonthPeriod, previousMonthKey, type ClosuresMap } from '../../lib/closurePeriods';
import type { AdvanceSettings } from '../../lib/plannedMeterage';
import { presentAgentsOfRegister } from '../../lib/presence';

const HistoryTrends = lazy(() => import('../HistoryTrends').then((m) => ({ default: m.HistoryTrends })));

/* ──────────────────────────────────────────────────────────────────────────
   Comparatif mensuel (Espace DT) : un mois de clôture face au précédent (ou au même
   mois de l'an dernier), puis les 12 derniers mois. Un clic sur une barre étudie ce mois. Chaque mois suit sa période de clôture (Règle B) et
   les mêmes calculs que le reste de la page (synthèse des jours + agrégats secteurs).
   Un mois en cours n'a pas fini : la comparaison se fait donc sur la CADENCE
   (total ÷ jours de registre scellé), jamais sur un total incomplet.
   La « tendance quotidienne » (courbes jour par jour) reste accessible d'un clic.
   ────────────────────────────────────────────────────────────────────────── */

type MetricId = 'forage' | 'deblayage' | 'extraction' | 'rendement18' | 'rendement24' | 'explosifs' | 'presences';

interface MonthFigures {
  key: string;
  label: string;
  shortLabel: string;
  ongoing: boolean;
  sealedDays: number;
  met: number; metPlan: number;
  vol: number; volPlan: number;
  wag: number; wagPlan: number;
  /** Rendement pondéré par barre (m ÷ volées) ; `null` = aucune volée comptée. */
  yield18: number | null; rounds18: number;
  yield24: number | null; rounds24: number;
  /** kg d'ANFO par mètre foré (Tovex et amorces ne sont jamais additionnés) ; `null` = aucun mètre foré. */
  explosives: number | null; explosivesKg: number; /** ANFO sans creusement divers (base du kg/m). */ explosivesRatioKg: number;
  /** Agents présents par jour de registre scellé (moyenne) ; `null` = aucun registre. Et agents distincts sur le mois. */
  presence: number | null; presenceDistinct: number;
}

const MONTHS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const SLATE = '#0E2A38';
const GOLD = '#B8860B';
const TONE_COLOR: Record<RateTone, string> = { ok: '#1E8E5A', warn: '#D97706', bad: '#B42318', none: '#94A3B8' };

const METRICS: Array<{
  id: MetricId; label: string; unit: string; decimals: number;
  /** total / plan : indicateur de production (cadence, taux) ; sinon ratio. */
  kind: 'volume' | 'ratio';
  /** Une hausse est-elle une bonne nouvelle ? (les explosifs par mètre restent neutres) */
  upIsGood: boolean | null;
}> = [
  { id: 'forage', label: 'Forage', unit: 'm', decimals: 1, kind: 'volume', upIsGood: true },
  { id: 'deblayage', label: 'Déblayage', unit: 'm³', decimals: 0, kind: 'volume', upIsGood: true },
  { id: 'extraction', label: 'Extraction', unit: 'wagons', decimals: 0, kind: 'volume', upIsGood: true },
  { id: 'rendement18', label: 'Rendement · barre 1,8 m', unit: 'm/volée', decimals: 2, kind: 'ratio', upIsGood: true },
  { id: 'rendement24', label: 'Rendement · barre 2,4 m', unit: 'm/volée', decimals: 2, kind: 'ratio', upIsGood: true },
  { id: 'explosifs', label: 'ANFO par mètre foré', unit: 'kg/m', decimals: 1, kind: 'ratio', upIsGood: null },
  { id: 'presences', label: 'Présences', unit: 'agents/jour', decimals: 1, kind: 'ratio', upIsGood: null },
];

const totalOf = (m: MonthFigures, id: MetricId): number => (id === 'forage' ? m.met : id === 'deblayage' ? m.vol : m.wag);
const planOf = (m: MonthFigures, id: MetricId): number => (id === 'forage' ? m.metPlan : id === 'deblayage' ? m.volPlan : m.wagPlan);
const ratioOf = (m: MonthFigures, id: MetricId): number | null =>
  id === 'rendement18' ? m.yield18 : id === 'rendement24' ? m.yield24 : id === 'presences' ? m.presence : m.explosives;
/** Valeur comparée d'un mois à l'autre : cadence par jour scellé (production) ou ratio (rendement, explosifs, présences). */
const comparedValue = (m: MonthFigures, id: MetricId, kind: 'volume' | 'ratio'): number | null =>
  kind === 'volume' ? (m.sealedDays > 0 ? totalOf(m, id) / m.sealedDays : null) : ratioOf(m, id);
const variation = (cur: number | null, prev: number | null): number | null =>
  cur === null || prev === null || prev <= 0 ? null : ((cur - prev) / prev) * 100;

const VariationBadge: React.FC<{ change: number | null; upIsGood: boolean | null }> = ({ change, upIsGood }) => {
  const base = 'inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-black whitespace-nowrap';
  if (change === null) return <span className={`${base} bg-slate-100 text-slate-400 border-slate-200`}>—</span>;
  const flat = Math.abs(change) < 0.05;
  const good = upIsGood === null || flat ? null : (change > 0) === upIsGood;
  const cls = good === null ? 'bg-slate-100 text-slate-600 border-slate-200' : good ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200';
  return (
    <span className={`${base} ${cls}`} style={{ fontFamily: MONO }}>
      {flat ? <Minus className="w-3 h-3" /> : change > 0 ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
      {flat ? '' : change > 0 ? '+' : '−'}{toFixedFr(Math.abs(change), 1)} %
    </span>
  );
};

export const MonthlyCompare: React.FC<{
  allProductionDocs: any[];
  allPlanningSheets: any[];
  chantiers: any[];
  advances?: AdvanceSettings | null;
  closures: ClosuresMap | null | undefined;
  /** Mois de clôture étudié (AAAA-MM) : celui choisi en haut de la page. */
  month: string;
  todayStr: string;
  wagonsTargetOf: (registerDate: string) => number;
  /** Chiffre clé remonté à la barre du bloc : variation de la cadence de forage. */
  onSummary?: (summary: { change: number | null; versus: string } | null) => void;
}> = ({ allProductionDocs, allPlanningSheets, chantiers, advances, closures, month, todayStr, wagonsTargetOf, onSummary }) => {
  const uid = React.useId().replace(/:/g, '');
  const [view, setView] = useState<'months' | 'daily'>('months');
  const [metric, setMetric] = useState<MetricId>('forage');
  // Mois étudié dans ce bloc : celui de la page par défaut, ou celui d'une barre cliquée.
  const [studied, setStudied] = useState<string | null>(null);
  useEffect(() => { setStudied(null); }, [month]);
  const [compareMode, setCompareMode] = useState<'previous' | 'lastYear'>('previous');

  // Chiffres d'un mois de clôture (Règle B) — `null` si le mois n'a ni jour planifié ni registre.
  const computeMonth = useCallback((key: string): MonthFigures | null => {
    const days = buildAlignedDays({
      reportType: 'month', filterMonth: key, closures,
      productionDocs: allProductionDocs, planningSheets: allPlanningSheets, todayStr,
    });
    if (days.length === 0) return null;
    const sums = buildDaySummaries(days, { advances, wagonsTargetOf });
    const { sectors } = computeSectorAggregates(days, chantiers, advances);
    const add = (f: (s: (typeof sums)[number]) => number) => sums.reduce((acc, s) => acc + f(s), 0);
    const met = add((s) => s.totalMeterageRealised);
    const kg = add((s) => s.totalAnfo);
    // ANFO au mètre : ANFO des seules lignes comptées au mètre (porte du métrage : jamais un creusement divers)
    const ratioKg = add((s) => s.ratioAnfo);
    const m18 = sectors.reduce((a, s) => a + s.m18, 0), r18 = sectors.reduce((a, s) => a + s.r18, 0);
    const m24 = sectors.reduce((a, s) => a + s.m24, 0), r24 = sectors.reduce((a, s) => a + s.r24, 0);
    const sealedDays = sums.filter((s) => s.sealed).length;
    // Présences : agents distincts de chaque registre scellé (règle partagée avec « Historique et tendances »)
    let presenceSum = 0;
    const distinct = new Set<string>();
    days.forEach((d) => {
      if (!d.prodDoc) return;
      const present = presentAgentsOfRegister(d.prodDoc, chantiers);
      presenceSum += present.size;
      present.forEach((a) => distinct.add(a));
    });
    const [y, mo] = key.split('-').map(Number);
    return {
      key,
      label: `${MONTHS_FR[mo - 1]} ${y}`,
      shortLabel: `${MONTHS_SHORT[mo - 1]} ${String(y).slice(2)}`,
      ongoing: getMonthPeriod(key, closures).end >= todayStr,
      sealedDays,
      met, metPlan: add((s) => s.totalMeteragePlanned),
      vol: add((s) => s.totalDeblayageRealised), volPlan: add((s) => s.totalDeblayagePlanned),
      wag: add((s) => s.totalWagonsRealised), wagPlan: add((s) => s.totalWagonsPlanned),
      yield18: r18 > 0 ? m18 / r18 : null, rounds18: r18,
      yield24: r24 > 0 ? m24 / r24 : null, rounds24: r24,
      explosives: met > 0 ? ratioKg / met : null, explosivesKg: kg, explosivesRatioKg: ratioKg,
      presence: sealedDays > 0 ? presenceSum / sealedDays : null, presenceDistinct: distinct.size,
    };
  }, [allProductionDocs, allPlanningSheets, chantiers, advances, closures, todayStr, wagonsTargetOf]);

  // Les 12 derniers mois de clôture jusqu'au mois de la page (les mois sans aucun jour sont écartés).
  const months: MonthFigures[] = useMemo(() => {
    const keys: string[] = [];
    let k = month;
    for (let i = 0; i < 12; i++) { keys.unshift(k); k = previousMonthKey(k); }
    return keys.map(computeMonth).filter((m): m is MonthFigures => m !== null);
  }, [month, computeMonth]);

  const studiedKey = studied && months.some((m) => m.key === studied) ? studied : month;
  const current = months.find((m) => m.key === studiedKey) || null;
  // Mois de comparaison : le précédent, ou le même mois un an plus tôt.
  const compareKey = useMemo(() => {
    if (compareMode === 'previous') return previousMonthKey(studiedKey);
    const [y, mo] = studiedKey.split('-').map(Number);
    return `${y - 1}-${String(mo).padStart(2, '0')}`;
  }, [compareMode, studiedKey]);
  const previous = useMemo(
    () => months.find((m) => m.key === compareKey) || computeMonth(compareKey),
    [months, compareKey, computeMonth]
  );
  const compareLabel = (() => {
    const [y, mo] = compareKey.split('-').map(Number);
    return `${MONTHS_FR[mo - 1]} ${y}`;
  })();

  // Pastille de la barre du bloc : toujours le mois de la page face au mois précédent (indépendant de l'exploration).
  const pageCurrent = months.find((m) => m.key === month) || null;
  const pagePrevious = months.find((m) => m.key === previousMonthKey(month)) || null;
  const forageChange = pageCurrent && pagePrevious ? variation(comparedValue(pageCurrent, 'forage', 'volume'), comparedValue(pagePrevious, 'forage', 'volume')) : null;
  const versus = pagePrevious ? pagePrevious.label : '';
  const hasPagePair = !!(pageCurrent && pagePrevious);
  useEffect(() => {
    if (!onSummary) return;
    onSummary(hasPagePair ? { change: forageChange, versus } : null);
  }, [onSummary, hasPagePair, forageChange, versus]);

  const active = METRICS.find((m) => m.id === metric)!;
  const chartData = months.map((m) => {
    const value = active.kind === 'volume' ? totalOf(m, metric) : ratioOf(m, metric);
    const plan = active.kind === 'volume' ? planOf(m, metric) : null;
    return { key: m.key, name: m.shortLabel, value: value as number | null, hasValue: value !== null, plan: plan ?? 0, rate: active.kind === 'volume' ? rateOf(totalOf(m, metric), planOf(m, metric)) : null, ongoing: m.ongoing, selected: m.key === studiedKey };
  });

  // Clic sur une barre : ce mois devient le mois étudié du bloc.
  const studyAt = (index: number) => {
    const key = chartData[index]?.key;
    if (key) setStudied(key === month ? null : key);
  };

  const toggle = (
    <div className="flex gap-1 bg-slate-100 rounded-lg p-1" role="group" aria-label="Vue du comparatif">
      {([['months', 'Mois par mois', <CalendarRange key="i" className="w-3.5 h-3.5" />], ['daily', 'Tendance quotidienne', <Activity key="i" className="w-3.5 h-3.5" />]] as const).map(([val, label, icon]) => (
        <button
          key={val}
          type="button"
          onClick={() => setView(val)}
          aria-pressed={view === val}
          className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-3 py-1.5 rounded-md transition-colors cursor-pointer ${view === val ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
        >
          {icon}{label}
        </button>
      ))}
    </div>
  );

  if (view === 'daily') {
    return (
      <div>
        <div className="flex justify-end mb-4">{toggle}</div>
        <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement...</div>}>
          <HistoryTrends allProductionDocs={allProductionDocs} allPlanningSheets={allPlanningSheets} chantiers={chantiers} advances={advances} />
        </Suspense>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 bg-slate-100 rounded-lg p-1" role="group" aria-label="Mois de comparaison">
            {([['previous', 'Mois précédent'], ['lastYear', 'Même mois, an dernier']] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setCompareMode(val)}
                aria-pressed={compareMode === val}
                className={`text-[10px] font-bold px-3 py-1.5 rounded-md transition-colors cursor-pointer ${compareMode === val ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                {label}
              </button>
            ))}
          </div>
          {studiedKey !== month && (
            <button
              type="button"
              onClick={() => setStudied(null)}
              className="inline-flex items-center gap-1.5 text-[10px] font-bold px-3 py-2 rounded-lg border border-[#E2C675] bg-white text-[#7C6A3E] hover:border-[#b8860b] transition-colors cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />Revenir à {pageCurrent ? pageCurrent.label : 'au mois de la page'}
            </button>
          )}
        </div>
        {toggle}
      </div>
      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-4">
        {current ? (
          <>
            <span className="text-[#7C6A3E]">{current.label}</span>
            {current.ongoing ? ' (en cours)' : ''} · {current.sealedDays} jour{current.sealedDays > 1 ? 's' : ''} scellé{current.sealedDays > 1 ? 's' : ''}
            {previous
              ? <> · comparé à <span className="text-[#7C6A3E]">{previous.label}</span> ({previous.sealedDays} jour{previous.sealedDays > 1 ? 's' : ''} scellé{previous.sealedDays > 1 ? 's' : ''})</>
              : <> · aucune donnée sur {compareLabel} : pas de comparaison</>}
          </>
        ) : 'Aucun registre sur ce mois'}
      </p>

      {!current ? (
        <div className="rounded-2xl border border-[#E8E4DA] bg-white py-12 text-center">
          <p className="text-[12px] font-bold text-slate-500">Aucun jour planifié ni registre scellé sur ce mois de clôture.</p>
          <p className="text-[11px] text-slate-400 mt-1">Choisissez un autre mois en haut de la page.</p>
        </div>
      ) : (
        <>
          {/* Sept lectures : le mois face au mois de comparaison. Un clic choisit l'indicateur du graphique. */}
          {(['volume', 'ratio'] as const).map((kind) => (
          <div key={kind} className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${kind === 'volume' ? 'lg:grid-cols-3' : 'lg:grid-cols-4 mt-4'}`}>
            {METRICS.filter((m) => m.kind === kind).map((mt) => {
              const cur = comparedValue(current, mt.id, mt.kind);
              const prev = previous ? comparedValue(previous, mt.id, mt.kind) : null;
              const change = variation(cur, prev);
              const isActive = metric === mt.id;
              const rate = mt.kind === 'volume' ? rateOf(totalOf(current, mt.id), planOf(current, mt.id)) : null;
              const tone = rateTone(rate);
              return (
                <button
                  key={mt.id}
                  type="button"
                  onClick={() => setMetric(mt.id)}
                  aria-pressed={isActive}
                  className={`dt-dial-card text-left ${isActive ? 'dt-dial-card--open' : ''}`}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">{mt.label}</span>
                    <VariationBadge change={change} upIsGood={mt.upIsGood} />
                  </span>

                  {mt.kind === 'volume' ? (
                    <>
                      <span className="block mt-2 text-[26px] font-extrabold leading-none text-[#0E2A38]" style={{ fontFamily: MONO }}>
                        {fmtNum(totalOf(current, mt.id), mt.decimals)}<span className="text-[12px] font-bold text-slate-400"> {mt.unit}</span>
                      </span>
                      <span className="block mt-3">
                        <span className="flex items-baseline justify-between mb-1">
                          <span className="text-[10px] font-bold text-slate-500">
                            {planOf(current, mt.id) > 0 ? `sur ${fmtNum(planOf(current, mt.id), mt.decimals)} ${mt.unit} prévus` : 'aucun prévu'}
                          </span>
                          <span className="text-[11px] font-black" style={{ fontFamily: MONO, color: TONE_COLOR[tone] }}>{rate === null ? '—' : `${toFixedFr(rate, 0)} %`}</span>
                        </span>
                        <span className="block h-1.5 rounded-full bg-[#EFE9D8] overflow-hidden">
                          <span className="block h-full rounded-full" style={{ width: `${rate === null ? 0 : Math.max(0, Math.min(rate, 100))}%`, background: TONE_COLOR[tone] }} />
                        </span>
                      </span>
                      <span className="flex items-baseline justify-between gap-3 mt-3 pt-2 border-t border-[#F3EDDB] text-[10px]">
                        <span className="font-bold uppercase tracking-wider text-slate-400">Cadence</span>
                        <span className="font-bold text-slate-700 text-right" style={{ fontFamily: MONO }}>
                          {cur === null ? '—' : `${toFixedFr(cur, 1)} ${mt.unit}/j`}
                          {previous && <span className="text-slate-400 font-semibold"> · {prev === null ? '—' : toFixedFr(prev, 1)} en {previous.shortLabel}</span>}
                        </span>
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="block mt-2 text-[26px] font-extrabold leading-none text-[#0E2A38]" style={{ fontFamily: MONO }}>
                        {cur === null ? '—' : toFixedFr(cur, mt.decimals)}<span className="text-[12px] font-bold text-slate-400"> {mt.unit}</span>
                      </span>
                      <span className="block mt-3 text-[10px] font-bold text-slate-500">
                        {mt.id === 'rendement18' ? `${current.rounds18} volée${current.rounds18 > 1 ? 's' : ''} comptée${current.rounds18 > 1 ? 's' : ''}`
                          : mt.id === 'rendement24' ? `${current.rounds24} volée${current.rounds24 > 1 ? 's' : ''} comptée${current.rounds24 > 1 ? 's' : ''}`
                          : mt.id === 'presences' ? `${current.presenceDistinct} agent${current.presenceDistinct > 1 ? 's' : ''} distinct${current.presenceDistinct > 1 ? 's' : ''} sur le mois`
                          : `${fmtNum(current.explosivesRatioKg, 0)} kg d'ANFO pour ${toFixedFr(current.met, 1)} m${current.explosivesKg > current.explosivesRatioKg + 0.5 ? ` (hors creusements divers)` : ''}`}
                      </span>
                      <span className="flex items-baseline justify-between mt-auto pt-2 border-t border-[#F3EDDB] text-[10px]">
                        <span className="font-bold uppercase tracking-wider text-slate-400">{previous ? previous.label : compareLabel}</span>
                        <span className="font-bold text-slate-700" style={{ fontFamily: MONO }}>{prev === null ? '—' : `${toFixedFr(prev, mt.decimals)} ${mt.unit}`}</span>
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
          ))}
          <p className="text-[10px] font-semibold text-slate-400 mt-3">
            Variation = cadence par jour de registre scellé (forage, déblayage, extraction) ou valeur du mois (rendement, explosifs, présences), face à {previous ? previous.label : compareLabel}. Un mois en cours se compare ainsi à un mois complet.
          </p>

          {/* Les 12 derniers mois pour l'indicateur choisi */}
          <div className="mt-5 rounded-2xl border border-[#E8E4DA] bg-white px-3 pt-4 pb-3">
            <h4 className="text-center text-[12px] font-black uppercase tracking-wider text-slate-800">{active.label} · {months.length} dernier{months.length > 1 ? 's' : ''} mois</h4>
            <p className="text-center text-[10px] font-semibold text-slate-400 mt-0.5">
              {active.kind === 'volume' ? `${active.unit} par mois de clôture · au-dessus de chaque barre : réalisé ÷ prévu` : `${active.unit}, valeur du mois`}
              {' · cliquez sur un mois pour l\'étudier'}
            </p>
            <div className="h-4 mt-1 flex items-center justify-center gap-4 text-[10px] font-bold text-slate-500">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: SLATE }} />Réalisé</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: GOLD }} />Mois étudié</span>
              {active.kind === 'volume' && <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#E6DCC0]" />Prévu</span>}
              {months.some((m) => m.ongoing) && <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: `repeating-linear-gradient(45deg, ${GOLD} 0 2px, #F3E2A9 2px 4px)` }} />En cours</span>}
            </div>
            <div className="h-[240px] mt-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 22, right: 8, bottom: 0, left: -10 }} barGap={2} style={{ cursor: 'pointer' }}>
                  <defs>
                    <pattern id={`${uid}-hatch`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                      <rect width="6" height="6" fill="#F3E2A9" /><rect width="3" height="6" fill={GOLD} />
                    </pattern>
                    <pattern id={`${uid}-hatch-slate`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                      <rect width="6" height="6" fill="#C9D3D9" /><rect width="3" height="6" fill={SLATE} />
                    </pattern>
                  </defs>
                  <CartesianGrid vertical={false} stroke="#F1EBDA" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B', fontWeight: 700 }} tickLine={false} axisLine={{ stroke: '#E8E4DA' }} interval={0} />
                  <YAxis tick={{ fontSize: 9, fill: '#94A3B8' }} tickLine={false} axisLine={false} />
                  <Tooltip
                    cursor={{ fill: 'rgba(184,134,11,.06)' }}
                    formatter={(v: number | null, name: string) => [v === null || v === undefined ? '—' : `${fmtNum(v, active.decimals)} ${active.unit}`, name === 'plan' ? 'Prévu' : 'Réalisé']}
                  />
                  {active.kind === 'volume' && <Bar dataKey="plan" fill="#E6DCC0" radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} onClick={(_d: any, index: number) => studyAt(index)} />}
                  <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} onClick={(_d: any, index: number) => studyAt(index)}>
                    {chartData.map((d) => (
                      <Cell key={d.key} fill={d.ongoing ? `url(#${uid}-${d.selected ? 'hatch' : 'hatch-slate'})` : d.selected ? GOLD : SLATE} />
                    ))}
                    <LabelList
                      dataKey="value"
                      position="top"
                      content={(p: any) => {
                        const d = chartData[p.index];
                        if (!d) return null;
                        const text = active.kind === 'volume' ? (d.rate === null ? '' : `${toFixedFr(d.rate, 0)} %`) : (d.hasValue ? toFixedFr(d.value, active.decimals) : '');
                        if (!text) return null;
                        const fill = active.kind === 'volume' ? TONE_COLOR[rateTone(d.rate)] : SLATE;
                        return <text x={Number(p.x) + Number(p.width) / 2} y={Number(p.y) - 6} textAnchor="middle" style={{ fontFamily: MONO, fontSize: 10, fontWeight: 800, fill }}>{text}</text>;
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
