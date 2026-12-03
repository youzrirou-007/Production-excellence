import React, { useState, useMemo, useCallback } from 'react';
import { chantierSection, sectionLabel, type SectionM2 } from '../lib/operationTypes';
import { addToBarTotals, type BarTotalsMap } from '../lib/operationTypes';
import {
  TrendingUp,
  Target,
  PlayCircle,
  AlertTriangle,
  Compass
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar
} from 'recharts';
import { format, parseISO } from 'date-fns';
import { countsInYieldAverage } from '../lib/yieldClassification';
import { YieldByBar } from './YieldByBar';
import { chartTooltipFormatter, toFixedFr, axisTickFr, fmtNum } from '../lib/formatNumber';
import { findChantierForRow, chantierStartDate, chantierEndDate, rowReal, computeChantierPlanVsReal } from '../lib/chantierProgress';
import type { AdvanceSettings } from '../lib/plannedMeterage';
import { docDateOf } from '../lib/wagonsTarget';
import { serverNow } from '../lib/serverClock';

interface Chantier {
  id: string;
  name: string;
  sector: string;
  galleryType?: '9m2' | '12m2';
  section?: SectionM2 | null;
  plannedTotalMeterage: number;
  status: 'ouvert' | 'fermé';
  createdAt?: string;
  startDate?: string;
  closedAt?: string | null;
}

interface ChantierAnalysisPremiumProps {
  chantiers: Chantier[];
  /** Registres de production SCELLÉS uniquement. */
  allProductionDocs: any[];
  allPlanningSheets: any[];
  /** Avancée théorique par barre (Administration) : sert seulement si une ligne de planning n'a pas de métrage. */
  advances?: AdvanceSettings | null;
}

/** Même seuil que l'alerte « Arrêt critique d'activité sur front » du tableau de bord : 4 jours ou plus sans production. */
const INACTIVITY_DAYS = 4;

const dayNumber = (s: string): number => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000 : NaN;
};

const dateFr = (s: string): string => {
  try {
    return format(parseISO(s), 'dd/MM/yyyy');
  } catch (e) {
    return s;
  }
};

const GALLERY_LABELS: Record<string, string> = { '9m2': '9 m²', '12m2': '12 m²' };

interface ChantierAgg {
  meters: number;
  rounds: number;
  anfo: number;
  tovex: number;
  volume: number;
  godets: number;
  m18: number;
  r18: number;
  m24: number;
  r24: number;
  byBar: BarTotalsMap;
  lastActiveDate: string;
  activityHistory: { date: string; meters: number; volume: number }[];
}

const emptyAgg = (): ChantierAgg => ({
  meters: 0, rounds: 0, anfo: 0, tovex: 0, volume: 0, godets: 0,
  m18: 0, r18: 0, m24: 0, r24: 0, byBar: {}, lastActiveDate: '', activityHistory: []
});

export const ChantierAnalysisPremium: React.FC<ChantierAnalysisPremiumProps> = ({
  chantiers,
  allProductionDocs,
  allPlanningSheets,
  advances
}) => {
  const [activeSubView, setActiveSubView] = useState<'top' | 'retard' | 'cloture' | 'inactifs' | 'evolution'>('top');
  const [selectedChantierId, setSelectedChantierId] = useState<string>(chantiers[0]?.id || '');

  // Rattachement d'une ligne à un chantier : même règle que la page Chantiers (identifiant, puis repli sur le nom pour les anciennes lignes)
  const findChantier = useCallback(
    (rowChantierId: string | undefined, names: Array<string | undefined>, date: string): Chantier | undefined =>
      findChantierForRow(chantiers, rowChantierId, names, date),
    [chantiers]
  );

  // Cumul par chantier sur tout l'historique des registres scellés
  const chantierStats = useMemo(() => {
    const stats: { [id: string]: ChantierAgg } = {};
    chantiers.forEach(c => { stats[c.id] = emptyAgg(); });

    const sortedDocs = [...allProductionDocs].sort((a, b) => String(a.id).localeCompare(String(b.id)));

    sortedDocs.forEach(pDoc => {
      const dateStr = docDateOf(pDoc) || String(pDoc.id);
      const postes = pDoc.postes || {};

      const dailyMeters: { [id: string]: number } = {};
      const dailyVolume: { [id: string]: number } = {};

      ['poste1', 'poste2', 'poste3'].forEach(pKey => {
        const postObj = postes[pKey] || {};

        // Minage — lecture partagée avec la page Chantiers (volée ratée = 0 m ; une volée réalisée compte au moins 1 volée)
        (postObj.minage || []).forEach((row: any) => {
          const r = rowReal(row);
          const c = findChantier(r.chantierId, r.chantierNames, dateStr);
          if (!c) return;
          const s = stats[c.id];

          s.meters += r.meters;
          s.rounds += r.rounds;
          // Cumul par barre : 1.8m et 2.4m ne sont jamais mélangées dans une moyenne ; seules les volées réalisées comptent
          if (countsInYieldAverage(r.meters, r.rounds, r.isRatee)) {
            if (r.bar === '2.4m') {
              s.m24 += r.meters;
              s.r24 += r.rounds;
            } else if (r.bar === '1.8m') {
              s.m18 += r.meters;
              s.r18 += r.rounds;
            }
            addToBarTotals(s.byBar, r.bar, r.meters, r.rounds);
          }
          s.anfo += r.anfo;
          s.tovex += r.tovex;
          if (r.meters > 0) dailyMeters[c.id] = (dailyMeters[c.id] || 0) + r.meters;
        });

        // Déblayage
        (postObj.deblayage || []).forEach((row: any) => {
          const r = row.reel || row || {};
          const c = findChantier(r.chantierId, [r.chantierName], dateStr);
          if (!c) return;
          const volume = Number(r.volumeEstimated || 0) || 0;
          stats[c.id].volume += volume;
          stats[c.id].godets += Number(r.godets || 0) || 0;
          if (volume > 0) dailyVolume[c.id] = (dailyVolume[c.id] || 0) + volume;
        });
      });

      // Historique journalier : seulement les jours réellement productifs
      chantiers.forEach(c => {
        if (dailyMeters[c.id] || dailyVolume[c.id]) {
          stats[c.id].lastActiveDate = dateStr;
          stats[c.id].activityHistory.push({
            date: dateStr,
            meters: dailyMeters[c.id] || 0,
            volume: dailyVolume[c.id] || 0
          });
        }
      });
    });

    return stats;
  }, [chantiers, allProductionDocs, findChantier]);

  // Prévu vs réalisé SUR LES MÊMES JOURS planifiés (planning de la veille). Ne comptent que les jours dont le registre
  // est scellé ou déjà passés : un planning à venir n'est pas un retard. Même fonction que le Centre d'Alertes.
  const planningByChantier = useMemo(
    () => computeChantierPlanVsReal(chantiers, allProductionDocs, allPlanningSheets, advances, format(new Date(serverNow()), 'yyyy-MM-dd')),
    [chantiers, allProductionDocs, allPlanningSheets, advances]
  );

  // Dernier jour d'exploitation connu (référence de l'inactivité)
  const latestRegisterDate = useMemo(() => {
    let latest = '';
    allProductionDocs.forEach(d => {
      const ds = docDateOf(d) || String(d.id);
      if (ds > latest) latest = ds;
    });
    return latest;
  }, [allProductionDocs]);

  // Chantiers de la base + cumuls calculés
  const compiledChantiers = useMemo(() => {
    return chantiers.map(c => {
      const s = chantierStats[c.id] || emptyAgg();

      const planned = Number(c.plannedTotalMeterage || 0);
      const realized = Number(s.meters || 0);
      const pctRealized = planned > 0 ? (realized / planned) * 100 : 0;
      const totalExplosives = s.anfo; // ANFO seul
      const totalTovex = s.tovex;

      // Retard : prévu vs réalisé sur LES MÊMES jours planifiés (pas de comparaison avec des jours sans planning)
      const plan = planningByChantier[c.id];
      const plannedPeriodMeters = plan?.planned || 0;
      const realizedOnPlannedDays = plan?.realOnPlannedDays || 0;
      const periodDeficit = Math.max(0, Math.round((plannedPeriodMeters - realizedOnPlannedDays) * 10) / 10);

      const daysSinceLast = s.lastActiveDate && latestRegisterDate
        ? Math.round(dayNumber(latestRegisterDate) - dayNumber(s.lastActiveDate))
        : null;

      return {
        ...c,
        realizedMeterage: realized,
        percentageCompleted: pctRealized,
        roundsCount: s.rounds,
        m18: s.m18,
        r18: s.r18,
        m24: s.m24,
        r24: s.r24,
        byBar: s.byBar,
        totalExplosives,
        totalTovex,
        deblayageVolume: s.volume,
        lastActiveDate: s.lastActiveDate,
        daysSinceLast,
        plannedPeriodMeters,
        realizedOnPlannedDays,
        isLagging: periodDeficit > 0,
        periodDeficit,
        activityHistory: s.activityHistory
      };
    });
  }, [chantiers, chantierStats, planningByChantier, latestRegisterDate]);

  const topChantiers = useMemo(() => {
    return [...compiledChantiers]
      .filter(c => c.status === 'ouvert')
      .sort((a, b) => b.percentageCompleted - a.percentageCompleted);
  }, [compiledChantiers]);

  const chantiersEnRetard = useMemo(() => {
    return compiledChantiers
      .filter(c => c.status === 'ouvert' && c.isLagging)
      .sort((a, b) => b.periodDeficit - a.periodDeficit);
  }, [compiledChantiers]);

  // Objectif total atteint à 80 % ou plus — y compris les chantiers qui ont dépassé 100 % et restent ouverts (à clôturer)
  const chantiersProchesCloture = useMemo(() => {
    return compiledChantiers
      .filter(c => c.status === 'ouvert' && c.plannedTotalMeterage > 0 && c.percentageCompleted >= 80)
      .sort((a, b) => b.percentageCompleted - a.percentageCompleted);
  }, [compiledChantiers]);

  // Aucune production, ou arrêt depuis INACTIVITY_DAYS jours ou plus
  const chantiersInactifs = useMemo(() => {
    return compiledChantiers
      .filter(c => c.status === 'ouvert' && (!c.lastActiveDate || (c.daysSinceLast !== null && c.daysSinceLast >= INACTIVITY_DAYS)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [compiledChantiers]);

  // Chantier affiché dans l'onglet Évolution
  const activeEvoChantier = useMemo(() => {
    const match = compiledChantiers.find(c => c.id === selectedChantierId) || compiledChantiers[0];
    if (!match) return undefined;

    let cumulative = 0;
    const chartData = match.activityHistory.map(pt => {
      cumulative += pt.meters;
      let formattedDate = pt.date;
      try {
        formattedDate = format(parseISO(pt.date), 'dd/MM');
      } catch (e) {}

      return {
        date: formattedDate,
        meters: Number(pt.meters.toFixed(1)),
        cumulativeMeters: Number(cumulative.toFixed(1)),
        volume: Number(pt.volume.toFixed(1))
      };
    });

    return {
      ...match,
      chartData
    };
  }, [compiledChantiers, selectedChantierId]);

  const periodText = (c: Chantier): string => {
    const st = chantierStartDate(c);
    if (!st) return '';
    return c.status === 'ouvert' || !c.closedAt
      ? `Depuis le ${dateFr(st)}`
      : `Du ${dateFr(st)} au ${dateFr(chantierEndDate(c))}`;
  };

  const activeList =
    activeSubView === 'top' ? topChantiers :
    activeSubView === 'retard' ? chantiersEnRetard :
    activeSubView === 'cloture' ? chantiersProchesCloture :
    chantiersInactifs;

  const openCount = compiledChantiers.filter(c => c.status === 'ouvert').length;
  const closedCount = compiledChantiers.filter(c => c.status === 'fermé').length;
  const VIEWS: { id: 'top' | 'retard' | 'cloture' | 'inactifs'; label: string; count: number; note: string; tone: 'neutral' | 'ok' | 'warn' | 'bad'; icon: React.ReactNode }[] = [
    { id: 'top', label: 'Chantiers ouverts', count: openCount, note: closedCount > 0 ? `${closedCount} fermé${closedCount > 1 ? 's' : ''}` : 'classés par avancement', tone: 'neutral', icon: <Compass /> },
    { id: 'retard', label: 'En retard sur le planifié', count: chantiersEnRetard.length, note: 'prévu − réalisé, jours planifiés', tone: chantiersEnRetard.length > 0 ? 'bad' : 'ok', icon: <AlertTriangle /> },
    { id: 'cloture', label: 'Proches de la clôture', count: chantiersProchesCloture.length, note: '≥ 80 % de l\'objectif total', tone: chantiersProchesCloture.length > 0 ? 'warn' : 'neutral', icon: <Target /> },
    { id: 'inactifs', label: 'Inactifs', count: chantiersInactifs.length, note: `sans forage depuis ${INACTIVITY_DAYS} jours ou plus`, tone: chantiersInactifs.length > 0 ? 'warn' : 'ok', icon: <PlayCircle /> },
  ];

  /** Cadran d'avancement vers l'objectif total (anneau d'or ; vert une fois l'objectif atteint). */
  const ring = (pct: number) => {
    const r = 30, c = 2 * Math.PI * r;
    const shown = Math.max(0, Math.min(100, pct));
    const color = pct >= 100 ? '#1E8E5A' : '#B8860B';
    return (
      <svg viewBox="0 0 80 80" className="w-[84px] h-[84px] shrink-0" aria-hidden="true">
        <circle cx="40" cy="40" r="36" fill="#FFFDF6" stroke="#E9D49A" strokeWidth="1.5" />
        <circle cx="40" cy="40" r={r} fill="none" stroke="#F1E9D2" strokeWidth="7" />
        <circle cx="40" cy="40" r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round"
          strokeDasharray={`${(shown / 100) * c} ${c}`} transform="rotate(-90 40 40)" />
        <text x="40" y="44" textAnchor="middle" fontSize="15" fontWeight="900" fill="#0E2A38" fontFamily="ui-monospace, Menlo, monospace">{Math.round(pct)}<tspan fontSize="9" fill="#7C6A3E"> %</tspan></text>
      </svg>
    );
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Quatre cartes = quatre vues : un clic filtre la liste */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {VIEWS.map(v => (
          <button
            key={v.id}
            type="button"
            onClick={() => setActiveSubView(v.id)}
            aria-pressed={activeSubView === v.id}
            className={`kpi-card ${v.tone !== 'neutral' ? `kpi-card--${v.tone}` : ''}`}
          >
            <div className="min-w-0">
              <span className="kpi-card__label">{v.label}</span>
              <span className="kpi-card__value">{v.count}</span>
              <span className="kpi-card__note">{v.note}</span>
            </div>
            <div className="kpi-card__icon" aria-hidden="true">{v.icon}</div>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12px] font-bold text-slate-600">
          {activeSubView === 'top' && 'Chantiers ouverts, du plus avancé au moins avancé (objectif total du chantier).'}
          {activeSubView === 'retard' && 'Chantiers en retard sur le planifié : prévu − réalisé sur les mêmes jours planifiés, classés par retard.'}
          {activeSubView === 'cloture' && 'Chantiers à 80 % ou plus de leur objectif total : à préparer pour la clôture.'}
          {activeSubView === 'inactifs' && `Chantiers sans production depuis ${INACTIVITY_DAYS} jours ou plus (référence : dernier registre scellé).`}
          {activeSubView === 'evolution' && 'Évolution jour par jour d\'un chantier : avancement cumulé et déblayage.'}
        </p>
        <button
          type="button"
          onClick={() => setActiveSubView(activeSubView === 'evolution' ? 'top' : 'evolution')}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-[10px] font-black uppercase tracking-wider cursor-pointer ${
            activeSubView === 'evolution' ? 'dt-tab--on border-[#D9B45A] text-[#6B4E00]' : 'bg-white border-[#E8E4DA] text-slate-600 hover:border-[#D9B45A]'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" /> {activeSubView === 'evolution' ? 'Retour aux chantiers' : 'Évolution d\'un chantier'}
        </button>
      </div>

      {/* VUES LISTE : une carte par chantier */}
      {activeSubView !== 'evolution' && (
        activeList.length === 0 ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-6 text-center text-[12px] font-bold text-emerald-800">
            Aucun chantier dans cette vue.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {activeList.map(c => {
              const period = periodText(c);
              const reached = c.status === 'ouvert' && c.plannedTotalMeterage > 0 && c.percentageCompleted >= 100;
              const idle = c.status === 'ouvert' && (!c.lastActiveDate || (c.daysSinceLast !== null && c.daysSinceLast >= INACTIVITY_DAYS));
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => { setSelectedChantierId(c.id); setActiveSubView('evolution'); }}
                  title="Voir l'évolution de ce chantier"
                  className="text-left rounded-2xl border border-[#E8E4DA] bg-[#FFFEFA] p-4 shadow-[-9px_11px_22px_-14px_rgba(74,58,22,.30)] hover:border-[#D9B45A] transition-colors cursor-pointer flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-black uppercase text-[#0E2A38] truncate">{c.name}</p>
                      <p className="text-[10.5px] font-bold text-slate-500">
                        {c.sector} · {sectionLabel(chantierSection(c))}{period ? ` · ${period.toLowerCase()}` : ''}
                      </p>
                    </div>
                    {ring(c.percentageCompleted)}
                  </div>
                  <div className="flex flex-wrap gap-1.5 min-h-[22px]">
                    {c.isLagging && (
                      <span className="inline-flex rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[10px] font-black text-rose-700">Retard sur le planifié : −{fmtNum(c.periodDeficit, 1)} m</span>
                    )}
                    {reached && (
                      <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-black text-emerald-700">Objectif total dépassé — à clôturer</span>
                    )}
                    {idle && (
                      <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-black text-amber-700">
                        {c.lastActiveDate ? `Sans forage depuis ${c.daysSinceLast} j` : 'Aucune production'}
                      </span>
                    )}
                    {!c.isLagging && !reached && !idle && (
                      <span className="inline-flex rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10px] font-black text-slate-500">
                        {c.plannedPeriodMeters > 0 ? 'Dans le rythme du planifié' : 'Aucun forage planifié'}
                      </span>
                    )}
                  </div>
                  <dl className="divide-y divide-[#EFE6CC] text-[11.5px]">
                    <div className="flex justify-between py-1.5"><dt className="font-bold text-slate-500">Foré</dt><dd className="font-mono font-black text-[#0E2A38]">{fmtNum(c.realizedMeterage, 1)} m <span className="text-slate-400 font-bold">/ {fmtNum(c.plannedTotalMeterage, 1)}</span></dd></div>
                    {activeSubView === 'retard' && (
                      <div className="flex justify-between py-1.5"><dt className="font-bold text-slate-500">Jours planifiés</dt><dd className="font-mono font-bold text-slate-700">{toFixedFr(c.realizedOnPlannedDays, 1)} m sur {toFixedFr(c.plannedPeriodMeters, 1)} m</dd></div>
                    )}
                    <div className="flex justify-between items-center py-1.5"><dt className="font-bold text-slate-500">Rendement</dt><dd><YieldByBar byBar={c.byBar} meterage18={c.m18} rounds18={c.r18} meterage24={c.m24} rounds24={c.r24} size="sm" showCount={false} layout="row" /></dd></div>
                    <div className="flex justify-between py-1.5"><dt className="font-bold text-slate-500">ANFO</dt><dd className="font-mono font-bold text-slate-700">{c.totalExplosives > 0 ? `${fmtNum(c.totalExplosives, 0)} kg` : '—'}</dd></div>
                    <div className="flex justify-between py-1.5"><dt className="font-bold text-slate-500">Tovex</dt><dd className="font-mono font-bold text-slate-700">{c.totalTovex > 0 ? `${fmtNum(c.totalTovex, 1)} kg` : '—'}</dd></div>
                    <div className="flex justify-between py-1.5"><dt className="font-bold text-slate-500">Déblayé</dt><dd className="font-mono font-bold text-slate-700">{c.deblayageVolume > 0 ? `${fmtNum(c.deblayageVolume, 1)} m³` : '—'}</dd></div>
                  </dl>
                </button>
              );
            })}
          </div>
        )
      )}

      {/* VUE ÉVOLUTION D'UN CHANTIER */}
      {activeSubView === 'evolution' && (
        <div className="space-y-4">
          <div className="kpi-card flex-col sm:flex-row !items-start sm:!items-center gap-4">
            <label className="flex flex-col gap-1 min-w-0">
              <span className="kpi-card__label">Chantier à analyser</span>
              <select
                value={activeEvoChantier?.id || ''}
                onChange={e => setSelectedChantierId(e.target.value)}
                className="bg-white border border-[#E2C675] text-[12px] font-black uppercase text-[#0E2A38] px-3 py-1.5 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D9B45A]/40 cursor-pointer"
              >
                {compiledChantiers.map(c => {
                  const st = chantierStartDate(c);
                  return (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.sector}{st ? ` • depuis le ${dateFr(st)}` : ''}{c.status === 'fermé' ? ' • fermé' : ''})
                    </option>
                  );
                })}
              </select>
            </label>
            {activeEvoChantier && (
              <div className="flex items-center gap-4">
                <div>
                  <span className="kpi-card__label">Statut</span>
                  <span className={`inline-flex mt-1 rounded-full border px-2.5 py-0.5 text-[10px] font-black ${activeEvoChantier.status === 'ouvert' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                    {activeEvoChantier.status === 'ouvert' ? 'Ouvert' : 'Fermé'}
                  </span>
                </div>
                <div>
                  <span className="kpi-card__label">Foré</span>
                  <span className="block mt-1 font-mono text-[12px] font-black text-[#0E2A38]">{toFixedFr(activeEvoChantier.realizedMeterage, 1)} m / {toFixedFr(activeEvoChantier.plannedTotalMeterage, 1)} m</span>
                </div>
              </div>
            )}
          </div>

          {activeEvoChantier && activeEvoChantier.chartData.length > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
                <h4 className="text-center text-[12px] font-black uppercase tracking-wider text-[#0E2A38]">Avancement cumulé</h4>
                <p className="text-center text-[10.5px] font-semibold text-slate-500 mb-2">{toFixedFr(activeEvoChantier.percentageCompleted, 1)} % de l'objectif total</p>
                <div className="h-60 font-mono text-[9px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={activeEvoChantier.chartData} margin={{ top: 10, right: 10, left: -22, bottom: 0 }}>
                      <defs>
                        <linearGradient id="colorEvoMet" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#B8860B" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#B8860B" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1E9D2" />
                      <XAxis dataKey="date" stroke="#94a3b8" />
                      <YAxis tickFormatter={axisTickFr} stroke="#94a3b8" unit=" m" />
                      <Tooltip formatter={chartTooltipFormatter} contentStyle={{ background: '#FFFDF6', border: '1px solid #E2C675', borderRadius: '10px', color: '#0E2A38', fontSize: '11px' }} />
                      <Area name="Avancement cumulé" type="monotone" dataKey="cumulativeMeters" stroke="#B8860B" strokeWidth={2.5} fill="url(#colorEvoMet)" />
                      <Area name="Avancement du jour" type="monotone" dataKey="meters" stroke="#94a3b8" strokeWidth={1} fill="none" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
                <h4 className="text-center text-[12px] font-black uppercase tracking-wider text-[#0E2A38]">Déblayage par jour</h4>
                <p className="text-center text-[10.5px] font-semibold text-slate-500 mb-2">{fmtNum(activeEvoChantier.deblayageVolume, 1)} m³ cumulés</p>
                <div className="h-60 font-mono text-[9px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={activeEvoChantier.chartData} margin={{ top: 10, right: 10, left: -22, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1E9D2" />
                      <XAxis dataKey="date" stroke="#94a3b8" />
                      <YAxis tickFormatter={axisTickFr} stroke="#94a3b8" unit=" m³" />
                      <Tooltip formatter={chartTooltipFormatter} contentStyle={{ background: '#FFFDF6', border: '1px solid #E2C675', borderRadius: '10px', color: '#0E2A38', fontSize: '11px' }} />
                      <Bar name="Volume déblayé" dataKey="volume" fill="#0E2A38" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#E8E4DA] bg-[#FFFEFA] py-10 text-center text-[12px] font-bold text-slate-500">
              Aucune production enregistrée pour ce chantier dans les registres scellés.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
