import React, { useState, useMemo, useCallback } from 'react';
import {
  TrendingUp,
  Target,
  PlayCircle,
  AlertTriangle,
  Compass,
  Sparkles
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
import { chartTooltipFormatter, toFixedFr, axisTickFr } from '../lib/formatNumber';
import { findChantierForRow, chantierStartDate, chantierEndDate, rowReal, computeChantierPlanVsReal } from '../lib/chantierProgress';
import type { AdvanceSettings } from '../lib/plannedMeterage';
import { docDateOf } from '../lib/wagonsTarget';
import { serverNow } from '../lib/serverClock';

interface Chantier {
  id: string;
  name: string;
  sector: string;
  galleryType: '9m2' | '12m2';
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
  lastActiveDate: string;
  activityHistory: { date: string; meters: number; volume: number }[];
}

const emptyAgg = (): ChantierAgg => ({
  meters: 0, rounds: 0, anfo: 0, tovex: 0, volume: 0, godets: 0,
  m18: 0, r18: 0, m24: 0, r24: 0, lastActiveDate: '', activityHistory: []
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
            } else {
              s.m18 += r.meters;
              s.r18 += r.rounds;
            }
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
      const totalExplosives = s.anfo + s.tovex;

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
        totalExplosives,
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

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header section with summary */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-slate-50 border border-[#d4af37]/35 p-4.5 rounded-2xl relative overflow-hidden shadow-2xs">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
        <div className="flex items-center gap-2 mt-1">
          <Compass className="w-5 h-5 text-[#b8860b]" />
          <div>
            <h2 className="text-xs font-black uppercase text-slate-800">Avancement des chantiers</h2>
            <p className="text-[9px] text-slate-400 font-extrabold uppercase">Métrage, rendement, explosifs et déblayage cumulés depuis l'ouverture • registres scellés</p>
          </div>
        </div>

        {/* Mini stats count pill */}
        <div className="flex gap-2">
          <span className="text-[9px] font-black uppercase bg-slate-200 text-slate-700 px-2.5 py-1 rounded-lg">
            Ouverts : {compiledChantiers.filter(c => c.status === 'ouvert').length}
          </span>
          <span className="text-[9px] font-black uppercase bg-slate-900 text-slate-200 px-2.5 py-1 rounded-lg">
            Fermés : {compiledChantiers.filter(c => c.status === 'fermé').length}
          </span>
        </div>
      </div>

      {/* Sub tabs selectors */}
      <div className="flex flex-wrap gap-1.5 border-b border-gray-100 pb-px">
        {[
          { id: 'top', label: 'Classement', icon: <Sparkles className="w-4 h-4" /> },
          { id: 'retard', label: 'En retard', icon: <AlertTriangle className="w-4 h-4" /> },
          { id: 'cloture', label: 'Proches clôture', icon: <Target className="w-4 h-4" /> },
          { id: 'inactifs', label: 'Inactifs', icon: <PlayCircle className="w-4 h-4" /> },
          { id: 'evolution', label: 'Évolution', icon: <TrendingUp className="w-4 h-4" /> }
        ].map(tb => (
          <button
            key={tb.id}
            onClick={() => setActiveSubView(tb.id as any)}
            className={`flex items-center gap-1.5 px-3.5 py-2.5 border-b-2 font-black text-[10px] uppercase tracking-wider transition-all cursor-pointer ${
              activeSubView === tb.id
                ? 'border-[#b8860b] text-[#b8860b] bg-amber-50/10'
                : 'border-transparent text-slate-400 hover:text-slate-600'
            }`}
          >
            {tb.icon}
            {tb.label}
          </button>
        ))}
      </div>

      {/* Content pane */}
      <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-5 relative overflow-hidden shadow-2xs">
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />

        {/* VUES LISTE : classement, retard, proches clôture, inactifs */}
        {activeSubView !== 'evolution' && (
          <div className="space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h3 className="text-xs font-black uppercase text-slate-800">
                {activeSubView === 'top' && 'Chantiers ouverts classés par taux d\'avancement'}
                {activeSubView === 'retard' && 'Chantiers en retard sur le planning'}
                {activeSubView === 'cloture' && 'Chantiers à 80 % ou plus de leur objectif total (vigilance clôture)'}
                {activeSubView === 'inactifs' && `Chantiers sans production depuis ${INACTIVITY_DAYS} jours ou plus`}
              </h3>
              <span className="text-[8.5px] font-black uppercase bg-slate-100 px-2 py-0.5 rounded text-slate-500">
                {activeSubView === 'top' && 'Ordre décroissant d\'avancement'}
                {activeSubView === 'retard' && 'Prévu − réalisé, sur les jours planifiés • classés par déficit'}
                {activeSubView === 'cloture' && 'Seuil : ≥ 80 % du métrage total prévu'}
                {activeSubView === 'inactifs' && 'Référence : dernier registre scellé'}
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-100 rounded-xl">
              <table className="w-full text-left border-collapse text-[10.5px]">
                <thead>
                  <tr className="bg-slate-900 text-white uppercase text-[8.5px] font-bold">
                    <th className="p-3">Chantier</th>
                    <th className="p-3">Secteur</th>
                    <th className="p-3 text-center">Gabarit</th>
                    <th className="p-3 text-center">Objectif total</th>
                    <th className="p-3 text-center">Avancement cumulé</th>
                    <th className="p-3 text-center">Progression</th>
                    <th className="p-3 text-center">Rendement moyen</th>
                    <th className="p-3 text-center">Explosifs consommés</th>
                    <th className="p-3 text-center">Volume déblayé</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {activeList.map(c => {
                    // Progression vers l'objectif TOTAL (pas un écart au plan) : pas de jugement rouge/orange, vert une fois l'objectif atteint
                    const progressColor = c.percentageCompleted >= 100 ? 'bg-emerald-500' : 'bg-sky-500';
                    const period = periodText(c);
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/50">
                        <td className="p-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-black text-slate-800 uppercase block">{c.name}</span>
                            {c.isLagging && (
                              <span className="text-[7.5px] font-black bg-rose-50 text-rose-700 px-1 py-0.2 rounded border border-rose-100 uppercase">En retard (-{toFixedFr(c.periodDeficit, 1)} m)</span>
                            )}
                            {c.status === 'ouvert' && c.plannedTotalMeterage > 0 && c.percentageCompleted >= 100 && (
                              <span className="text-[7.5px] font-black bg-emerald-50 text-emerald-700 px-1 py-0.2 rounded border border-emerald-100 uppercase">Objectif atteint — à clôturer</span>
                            )}
                          </div>
                          {period && (
                            <span className="text-[8.5px] font-bold text-slate-400 block">{period}</span>
                          )}
                          {activeSubView === 'retard' && (
                            <span className="text-[8.5px] font-bold text-slate-500 block">
                              Prévu {toFixedFr(c.plannedPeriodMeters, 1)} m • réalisé {toFixedFr(c.realizedOnPlannedDays, 1)} m (jours planifiés)
                            </span>
                          )}
                          {activeSubView === 'inactifs' && (
                            <span className="text-[8.5px] font-bold text-slate-500 block">
                              {c.lastActiveDate
                                ? `Dernière production le ${dateFr(c.lastActiveDate)} (${c.daysSinceLast} j avant le dernier registre)`
                                : 'Aucune production enregistrée'}
                            </span>
                          )}
                        </td>
                        <td className="p-3 uppercase font-bold text-slate-500 text-[9px]">
                          {c.sector}
                        </td>
                        <td className="p-3 text-center font-mono font-bold text-slate-600">
                          {GALLERY_LABELS[c.galleryType] || '—'}
                        </td>
                        <td className="p-3 text-center font-mono font-bold text-slate-700">
                          {toFixedFr(c.plannedTotalMeterage, 1)} m
                        </td>
                        <td className="p-3 text-center font-mono font-black text-slate-900">
                          {toFixedFr(c.realizedMeterage, 1)} m
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-2 justify-center">
                            <div className="w-14 bg-slate-100 h-1.5 rounded-full overflow-hidden">
                              <div className={`h-full ${progressColor}`} style={{ width: `${Math.min(100, c.percentageCompleted)}%` }} />
                            </div>
                            <span className="font-mono font-bold text-slate-700 w-9 text-right text-[10px]">
                              {c.percentageCompleted.toFixed(0)}%
                            </span>
                          </div>
                        </td>
                        <td className="p-3 text-center">
                          <YieldByBar meterage18={c.m18} rounds18={c.r18} meterage24={c.m24} rounds24={c.r24} size="sm" showCount={false} />
                        </td>
                        <td className="p-3 text-center font-mono text-slate-500">
                          {c.totalExplosives > 0 ? `${c.totalExplosives.toFixed(0)} kg` : '-'}
                        </td>
                        <td className="p-3 text-center font-mono font-bold text-sky-600">
                          {c.deblayageVolume > 0 ? `${toFixedFr(c.deblayageVolume, 1)} m³` : '-'}
                        </td>
                      </tr>
                    );
                  })}
                  {activeList.length === 0 && (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-400 uppercase font-black text-[9.5px]">
                        Aucun chantier ne correspond aux critères de cette vue.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* VUE ÉVOLUTION CHRONOLOGIQUE D'UN CHANTIER */}
        {activeSubView === 'evolution' && (
          <div className="space-y-6">
            {/* Top selector row */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100">
              <div className="flex flex-col gap-1">
                <span className="text-[8px] font-black text-slate-400 uppercase">Chantier à analyser :</span>
                <select
                  value={activeEvoChantier?.id || ''}
                  onChange={e => setSelectedChantierId(e.target.value)}
                  className="bg-white border border-slate-200 text-xs font-black uppercase px-3 py-1.5 rounded-lg focus:border-[#b8860b] focus:outline-none"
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
              </div>

              {/* Status info block */}
              {activeEvoChantier && (
                <div className="flex gap-4 text-xs font-mono">
                  <div className="text-left">
                    <span className="text-[8px] text-slate-400 uppercase font-bold block">Statut</span>
                    <span className={`text-[10px] uppercase font-black px-2 py-0.5 rounded border ${
                      activeEvoChantier.status === 'ouvert' ? 'bg-emerald-50 text-emerald-800 border-emerald-100' : 'bg-red-50 text-red-800 border-red-100'
                    }`}>
                      {activeEvoChantier.status}
                    </span>
                  </div>
                  <div>
                    <span className="text-[8px] text-slate-400 uppercase font-bold block">Réalisé</span>
                    <span className="text-[10px] font-black text-slate-800">{toFixedFr(activeEvoChantier.realizedMeterage, 1)} m / {toFixedFr(activeEvoChantier.plannedTotalMeterage, 1)} m</span>
                  </div>
                </div>
              )}
            </div>

            {/* Active details graphs */}
            {activeEvoChantier && activeEvoChantier.chartData.length > 0 ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

                {/* Avancement cumulé */}
                <div className="border border-[#d4af37]/35 rounded-xl p-4.5 bg-white space-y-3 relative overflow-hidden">
                  <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                  <div className="flex justify-between items-center mt-1">
                    <h4 className="text-[11px] font-black uppercase text-slate-800">Avancement cumulé (m)</h4>
                    <span className="text-[9px] font-black text-[#b8860b]">{toFixedFr(activeEvoChantier.percentageCompleted, 1)}% de l'objectif</span>
                  </div>
                  <div className="h-64 font-mono text-[9px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={activeEvoChantier.chartData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                        <defs>
                          <linearGradient id="colorEvoMet" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#b8860b" stopOpacity={0.2}/>
                            <stop offset="95%" stopColor="#b8860b" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis dataKey="date" stroke="#94a3b8" />
                        <YAxis tickFormatter={axisTickFr} stroke="#94a3b8" unit="m" />
                        <Tooltip formatter={chartTooltipFormatter} />
                        <Area name="Avancement cumulé" type="monotone" dataKey="cumulativeMeters" stroke="#b8860b" strokeWidth={2.5} fill="url(#colorEvoMet)" />
                        <Area name="Avancement du jour" type="monotone" dataKey="meters" stroke="#cbd5e1" strokeWidth={1} fill="none" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Volumes déblayés par jour */}
                <div className="border border-[#d4af37]/35 rounded-xl p-4.5 bg-white space-y-3 relative overflow-hidden">
                  <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                  <div className="flex justify-between items-center mt-1">
                    <h4 className="text-[11px] font-black uppercase text-slate-800">Déblayage LHD par jour (m³)</h4>
                    <span className="text-[9px] font-black text-sky-600">{toFixedFr(activeEvoChantier.deblayageVolume, 1)} m³ cumulés</span>
                  </div>
                  <div className="h-64 font-mono text-[9px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={activeEvoChantier.chartData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis dataKey="date" stroke="#94a3b8" />
                        <YAxis tickFormatter={axisTickFr} stroke="#94a3b8" unit="m³" />
                        <Tooltip formatter={chartTooltipFormatter} />
                        <Bar name="Volume déblayé" dataKey="volume" fill="#0ea5e9" radius={[2, 2, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

              </div>
            ) : (
              <div className="text-center py-12 text-slate-400 bg-slate-50 border border-slate-100 rounded-xl uppercase font-black text-[9.5px]">
                Aucune production enregistrée pour ce chantier dans les registres scellés.
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
};
