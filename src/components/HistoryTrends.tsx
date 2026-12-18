import React, { useState, useMemo } from 'react';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { plannedWagonsOfRow } from '../lib/daySummaries';
import { recordSectorOf, normalizeSectorName } from '../lib/sectorAggregates';
import { presentAgentsOfRegister } from '../lib/presence';
import { countsInYieldAverage } from '../lib/yieldClassification';
import { barOfRow } from '../lib/operationTypes';
import { 
  ResponsiveContainer, 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend, 
  LineChart,
  Line
} from 'recharts';
import { 
  TrendingUp, 
  TrendingDown, 
  Activity as ChartIcon, 
  Zap,
  Bomb,
  Activity,
  Tractor,
  Users
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { chartTooltipFormatter, toFixedFr, axisTickFr } from '../lib/formatNumber';
import { plannedLinesOfPoste, plannedMetersOfLine } from '../lib/plannedReassignment';
import { plannedMeterageOf, planningIdForProductionDate, productionDateForPlanningId, type AdvanceSettings } from '../lib/plannedMeterage';
import { countedRealMeters, countsInMeterRatios } from '../lib/meterageGate';
import { serverMiningDayStr } from '../lib/serverClock';

interface HistoryTrendsProps {
  allProductionDocs: any[];
  allPlanningSheets: any[];
  chantiers?: any[];
  /** Avancées 1,8 m / 2,4 m de l'Administration (pour recalculer un prévu absent). */
  advances?: AdvanceSettings | null;
}

type TimeframeOption = '30' | '90' | '180' | '365' | 'all';
type MetricOption = 'forage' | 'deblayage' | 'extraction' | 'rendement18' | 'rendement24' | 'explosifs' | 'presences';

export const HistoryTrends: React.FC<HistoryTrendsProps> = ({
  allProductionDocs,
  allPlanningSheets,
  chantiers = [],
  advances
}) => {
  const [timeframe, setTimeframe] = useState<TimeframeOption>('30');
  const [metricTab, setMetricTab] = useState<MetricOption>('forage');
  const [maWindow, setMaWindow] = useState<7 | 30>(7);

  // Secteur d'une ligne : chantier d'abord (règle commune à toutes les pages d'Analyse) ; seuls les trois secteurs d'exploitation comptent
  const getRecordSectorGroup = (rec: any): string => recordSectorOf(rec, chantiers);
  const isTargetSector = (sector: string) => normalizeSectorName(sector) !== null;

  // Compile full daily historical data
  const { wagonsTargetForRegister } = usePlatformSettings();

  const compiledHistory = useMemo(() => {
    // Jours de l'historique : tous les registres scellés + les jours PASSÉS planifiés sans registre scellé
    // (prévu non réalisé : ils comptent avec 0 m réalisé, jamais un jour à venir).
    const todayStr = serverMiningDayStr();
    const prodByDate = new Map<string, any>();
    allProductionDocs.forEach(d => prodByDate.set(d.id, d));
    const dateSet = new Set<string>(prodByDate.keys());
    allPlanningSheets.forEach(sh => {
      const d = productionDateForPlanningId(sh?.id);
      if (d && d < todayStr) dateSet.add(d);
    });
    const sortedDates = Array.from(dateSet).sort();

    let cumulativeRealMeters = 0;
    let cumulativePlanMeters = 0;
    let cumulativeRealVolume = 0;
    let cumulativePlanVolume = 0;
    let cumulativeRealWagons = 0;
    let cumulativePlanWagons = 0;

    const planningById = new Map<string, any>();
    allPlanningSheets.forEach(sh => { if (sh?.id) planningById.set(sh.id, sh); });

    const historyPoints = sortedDates.map(dateStr => {
      const pDoc = prodByDate.get(dateStr) || {};
      const prevDateStr = planningIdForProductionDate(dateStr);
      const sDoc = planningById.get(prevDateStr);

      let realMet = 0;
      let planMet = 0;
      let realVol = 0;
      let planVol = 0;
      let realWag = 0;
      let planWag = 0;

      let realRounds = 0;
      // Cumuls par barre : 1.8m et 2.4m ne sont jamais mélangées dans une moyenne
      let met18 = 0, rnd18 = 0, met24 = 0, rnd24 = 0;
      let realAnfo = 0;
      let realTovex = 0;
      let ratioAnfo = 0; // ANFO des seules lignes comptées au mètre (jamais un creusement divers)
      // Agents distincts du jour : règle unique partagée (lib/presence)
      const presentAgents = presentAgentsOfRegister(pDoc, chantiers);

      // Extract real minage & deblayage & extraction
      if (pDoc.postes) {
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const post = pDoc.postes[pKey] || {};
          
          (post.minage || []).forEach((row: any) => {
            if (isTargetSector(getRecordSectorGroup(row))) {
              const r = row.reel || row || {};
              // Porte du métrage : un creusement divers (payé au devis) vaut 0 m
              realMet += countedRealMeters(row);
              realRounds += Number(r.realRounds || 0);
              if (countsInMeterRatios(row)) ratioAnfo += Number(r.anfo || 0);
              {
                const vMet = countedRealMeters(row);
                const vRnd = Number(r.realRounds || 0);
                if (countsInYieldAverage(vMet, vRnd, r.volee_ratee)) {
                  const bar = barOfRow(row);
                  if (bar === '2.4m') {
                    met24 += vMet;
                    rnd24 += vRnd;
                  } else if (bar === '1.8m') {
                    met18 += vMet;
                    rnd18 += vRnd;
                  }
                }
              }
              realAnfo += Number(r.anfo || 0);
              realTovex += Number(r.tovex || 0);
            }
          });

          (post.deblayage || []).forEach((row: any) => {
            if (isTargetSector(getRecordSectorGroup(row))) {
              const r = row.reel || row || {};
              realVol += Number(r.volumeEstimated || 0);
            }
          });

          (post.extraction || []).forEach((row: any) => {
            const r = row.reel || row || {};
            realWag += Number(r.wagonsActual || 0);
          });
        });
      }

      // Extract planned targets
      if (sDoc && sDoc.postes) {
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const post = sDoc.postes[pKey] || {};
          
          // Règles n°14, n°16 et porte du métrage : registre scellé d'abord, ligne par ligne ; sinon la fiche
          plannedLinesOfPoste(pDoc && pDoc.postes ? pDoc : null, sDoc, pKey).forEach(line => {
            if (isTargetSector(getRecordSectorGroup(line.sectorRow))) planMet += plannedMetersOfLine(line, advances);
          });

          (post.deblayage || []).forEach((row: any) => {
            if (isTargetSector(getRecordSectorGroup(row))) {
              planVol += Number(row.volumeEstimated || 0);
            }
          });

          // Wagons prévus : seulement pour une vraie équipe d'extraction (règle commune)
          (post.extraction || []).forEach((row: any) => {
            planWag += plannedWagonsOfRow(row, wagonsTargetForRegister(dateStr));
          });
        });
      } else if (pDoc.postes) {
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const post = pDoc.postes[pKey] || {};
          
          plannedLinesOfPoste(pDoc, null, pKey).forEach(line => {
            if (isTargetSector(getRecordSectorGroup(line.sectorRow))) planMet += plannedMetersOfLine(line, advances);
          });

          (post.deblayage || []).forEach((row: any) => {
            if (isTargetSector(getRecordSectorGroup(row))) {
              const plan = row.plan || {};
              planVol += Number(plan.volumeEstimated || 0);
            }
          });

          (post.extraction || []).forEach((row: any) => {
            planWag += plannedWagonsOfRow(row.plan || {}, wagonsTargetForRegister(dateStr));
          });
        });
      }

      cumulativeRealMeters += realMet;
      cumulativePlanMeters += planMet;
      cumulativeRealVolume += realVol;
      cumulativePlanVolume += planVol;
      cumulativeRealWagons += realWag;
      cumulativePlanWagons += planWag;

      let formattedDate = dateStr;
      try {
        formattedDate = format(parseISO(dateStr), 'dd/MM');
      } catch(e){}

      const totalExplosives = realAnfo; // ANFO seul (Tovex et amorces à part)
      const specificExplosive = realMet > 0 ? ratioAnfo / realMet : null;
      // Un jour passé planifié sans registre scellé : son prévu compte dans le cumul, mais il n'a pas de « réalisé » à tracer
      const hasRegister = prodByDate.has(dateStr);

      return {
        date: dateStr,
        formattedDate,
        realMet: Number(realMet.toFixed(1)),
        planMet: Number(planMet.toFixed(1)),
        realVol: Number(realVol.toFixed(1)),
        planVol: Number(planVol.toFixed(1)),
        realWag,
        planWag,
        realPresence: presentAgents.size,
        realExplosives: totalExplosives,
        // ANFO des seules lignes comptées au mètre (jamais un creusement divers) : base de tous les « kg/m » de la page
        ratioExplosives: ratioAnfo,
        realTovex: Number(realTovex.toFixed(2)),
        specificExplosive: specificExplosive === null ? null : Number(specificExplosive.toFixed(2)),
        hasRegister,
        met18: Number(met18.toFixed(2)),
        rnd18,
        met24: Number(met24.toFixed(2)),
        rnd24,
        yieldPerVol18: rnd18 > 0 ? Number((met18 / rnd18).toFixed(2)) : null,
        yieldPerVol24: rnd24 > 0 ? Number((met24 / rnd24).toFixed(2)) : null,
        cumulativeRealMeters,
        cumulativePlanMeters,
        cumulativeRealVolume,
        cumulativePlanVolume,
        cumulativeRealWagons,
        cumulativePlanWagons
      };
    });

    // Compute Moving Averages (7-day or 30-day window)
    return historyPoints.map((p, idx, arr) => {
      let sumMet = 0, sumVol = 0, sumWag = 0, sumExpKg = 0, sumPres = 0;
      // Moyenne mobile du rendement : pondérée (total mètres ÷ total volées de la fenêtre), séparément pour chaque barre
      let sumM18 = 0, sumR18 = 0, sumM24 = 0, sumR24 = 0;
      let count = 0;

      // Fenêtre de N jours calendaires ; seuls les jours avec un registre scellé entrent dans la moyenne
      const windowSize = maWindow;
      for (let i = Math.max(0, idx - (windowSize - 1)); i <= idx; i++) {
        if (!arr[i].hasRegister) continue;
        sumMet += arr[i].realMet;
        sumVol += arr[i].realVol;
        sumWag += arr[i].realWag;
        sumM18 += arr[i].met18;
        sumR18 += arr[i].rnd18;
        sumM24 += arr[i].met24;
        sumR24 += arr[i].rnd24;
        sumExpKg += arr[i].ratioExplosives;
        sumPres += arr[i].realPresence;
        count++;
      }

      const avg = (v: number, d: number) => (count > 0 ? Number((v / count).toFixed(d)) : null);
      return {
        ...p,
        movingAvgMeters: avg(sumMet, 1),
        movingAvgVolume: avg(sumVol, 1),
        movingAvgWagons: avg(sumWag, 1),
        movingAvgYield18: sumR18 > 0 ? Number((sumM18 / sumR18).toFixed(2)) : null,
        movingAvgYield24: sumR24 > 0 ? Number((sumM24 / sumR24).toFixed(2)) : null,
        // Ratio explosifs de la fenêtre : total kg ÷ total mètres (et non la moyenne de ratios journaliers)
        movingAvgExplosive: sumMet > 0 ? Number((sumExpKg / sumMet).toFixed(2)) : null, // ANFO sans creusement divers (ratioExplosives) : métrage déjà filtré
        movingAvgPresence: avg(sumPres, 1)
      };
    });
  }, [allProductionDocs, allPlanningSheets, maWindow, chantiers, wagonsTargetForRegister, advances]);

  // Fenêtre choisie : N JOURS CALENDAIRES se terminant au dernier jour de l'historique
  const windowDays = timeframe === 'all' ? null : Number(timeframe);
  const lastDate = compiledHistory.length > 0 ? compiledHistory[compiledHistory.length - 1].date : '';
  const addDays = (dateStr: string, n: number): string => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!m) return dateStr;
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().substring(0, 10);
  };

  const filteredHistory = useMemo(() => {
    if (windowDays === null || !lastDate) return compiledHistory;
    const start = addDays(lastDate, -(windowDays - 1));
    const inWindow = compiledHistory.filter(p => p.date >= start);
    if (inWindow.length === 0) return inWindow;
    // Cumuls repartis à zéro au début de la fenêtre : l'écart affiché est celui de la période choisie
    const first = inWindow[0];
    const baseReal = first.cumulativeRealMeters - first.realMet;
    const basePlan = first.cumulativePlanMeters - first.planMet;
    return inWindow.map(p => ({
      ...p,
      cumulativeRealMeters: Number((p.cumulativeRealMeters - baseReal).toFixed(1)),
      cumulativePlanMeters: Number((p.cumulativePlanMeters - basePlan).toFixed(1))
    }));
  }, [compiledHistory, windowDays, lastDate]);

  // PERIOD COMPARISON (e.g. Current Timeframe vs immediately preceding timeframe of same duration)
  const periodComparison = useMemo(() => {
    if (windowDays === null || !lastDate || compiledHistory.length === 0) return null;
    const curStart = addDays(lastDate, -(windowDays - 1));
    const prevStart = addDays(curStart, -windowDays);
    // La période précédente doit être entièrement couverte par l'historique
    if (compiledHistory[0].date > prevStart) return null;
    // Moyennes par jour de registre scellé (un registre manquant n'est pas un jour à 0)
    const currentPeriod = compiledHistory.filter(p => p.date >= curStart && p.hasRegister);
    const precedingPeriod = compiledHistory.filter(p => p.date >= prevStart && p.date < curStart && p.hasRegister);
    if (currentPeriod.length === 0 || precedingPeriod.length === 0) return null;

    const calcAvg = (arr: any[], key: string) => {
      const sum = arr.reduce((acc, pt) => acc + (pt[key] || 0), 0);
      return sum / arr.length;
    };

    const keys: Record<string, string> = {
      forage: 'realMet',
      deblayage: 'realVol',
      extraction: 'realWag',
      presences: 'realPresence'
    };

    const calcWeightedYield = (arr: any[], mKey: string, rKey: string) => {
      const m = arr.reduce((acc, pt) => acc + (pt[mKey] || 0), 0);
      const r = arr.reduce((acc, pt) => acc + (pt[rKey] || 0), 0);
      return r > 0 ? m / r : 0;
    };

    let avgCurrent: number;
    let avgPreceding: number;
    if (metricTab === 'rendement18') {
      avgCurrent = calcWeightedYield(currentPeriod, 'met18', 'rnd18');
      avgPreceding = calcWeightedYield(precedingPeriod, 'met18', 'rnd18');
    } else if (metricTab === 'rendement24') {
      avgCurrent = calcWeightedYield(currentPeriod, 'met24', 'rnd24');
      avgPreceding = calcWeightedYield(precedingPeriod, 'met24', 'rnd24');
    } else if (metricTab === 'explosifs') {
      // Ratio pondéré : total kg ÷ total mètres de la période (pas la moyenne de ratios journaliers)
      const ratio = (arr: any[]) => {
        const kg = arr.reduce((acc, pt) => acc + (pt.ratioExplosives || 0), 0);
        const m = arr.reduce((acc, pt) => acc + (pt.realMet || 0), 0);
        return m > 0 ? kg / m : 0;
      };
      avgCurrent = ratio(currentPeriod);
      avgPreceding = ratio(precedingPeriod);
    } else {
      const targetKey = keys[metricTab];
      avgCurrent = calcAvg(currentPeriod, targetKey);
      avgPreceding = calcAvg(precedingPeriod, targetKey);
    }

    // Pas de variation si la période précédente est à zéro (division impossible)
    const pctChange: number | null = avgPreceding > 0 ? ((avgCurrent - avgPreceding) / avgPreceding) * 100 : null;

    return {
      current: avgCurrent,
      preceding: avgPreceding,
      change: pctChange
    };
  }, [compiledHistory, windowDays, lastDate, metricTab]);

  // Overall metric totals for display
  const metricStats = useMemo(() => {
    const reg = filteredHistory.filter(p => p.hasRegister);
    const sum = (f: (p: any) => number) => reg.reduce((acc, p) => acc + (f(p) || 0), 0);
    const met18 = sum(p => p.met18), rnd18 = sum(p => p.rnd18), met24 = sum(p => p.met24), rnd24 = sum(p => p.rnd24);
    const totalMet = sum(p => p.realMet);
    return {
      totalMet,
      totalVol: sum(p => p.realVol),
      totalWag: sum(p => p.realWag),
      yield18: rnd18 > 0 ? met18 / rnd18 : null,
      yield24: rnd24 > 0 ? met24 / rnd24 : null,
      explosive: totalMet > 0 ? sum(p => p.ratioExplosives) / totalMet : null,
      presence: reg.length > 0 ? sum(p => p.realPresence) / reg.length : null,
      registered: reg.length,
      missing: filteredHistory.filter(p => !p.hasRegister).map(p => p.date),
    };
  }, [filteredHistory]);

  // Courbes : rien n'est tracé pour un jour sans registre scellé (pas de faux « 0 »)
  const chartData = useMemo(() => filteredHistory.map(p => (p.hasRegister ? p : {
    ...p, realMet: null, realVol: null, realWag: null, realPresence: null, specificExplosive: null, yieldPerVol18: null, yieldPerVol24: null,
  })), [filteredHistory]);

  const activeMetricLabel = useMemo(() => {
    switch (metricTab) {
      case 'forage': return { name: 'Mètres forés', unit: 'm', maKey: 'movingAvgMeters', rawKey: 'realMet', targetKey: 'planMet', color: '#b8860b' };
      case 'deblayage': return { name: 'Volume déblayé', unit: 'm³', maKey: 'movingAvgVolume', rawKey: 'realVol', targetKey: 'planVol', color: '#14b8a6' };
      case 'extraction': return { name: 'Wagons extraits', unit: 'wagons', maKey: 'movingAvgWagons', rawKey: 'realWag', targetKey: 'planWag', color: '#6366f1' };
      case 'rendement18': return { name: 'Rendement de tir — barre 1,8 m', unit: 'm/volée', maKey: 'movingAvgYield18', rawKey: 'yieldPerVol18', color: '#10b981' };
      case 'rendement24': return { name: 'Rendement de tir — barre 2,4 m', unit: 'm/volée', maKey: 'movingAvgYield24', rawKey: 'yieldPerVol24', color: '#16a34a' };
      case 'explosifs': return { name: 'ANFO par mètre foré', unit: 'kg/m', maKey: 'movingAvgExplosive', rawKey: 'specificExplosive', color: '#f43f5e' };
      default: return { name: 'Agents présents', unit: 'agents', maKey: 'movingAvgPresence', rawKey: 'realPresence', color: '#8b5cf6' };
    }
  }, [metricTab]);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Top filter dashboard */}
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4 bg-white border border-[#d4af37]/35 p-4.5 rounded-2xl relative overflow-hidden shadow-2xs">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#b8860b] via-[#e0b83a] to-[#b8860b]" />
        <div className="flex items-center gap-2 mt-1">
          <ChartIcon className="w-5 h-5 text-[#b8860b]" />
          <div>
            <h2 className="text-xs font-black uppercase text-slate-800">Historique et tendances</h2>
            <p className="text-[9.5px] text-slate-400 uppercase font-black">Évolution jour par jour, moyenne mobile et comparaison avec la période précédente</p>
          </div>
        </div>

        {/* Filters Controls */}
        <div className="flex flex-wrap items-center gap-3 w-full xl:w-auto">
          {/* Timeframe selector */}
          <div className="inline-flex p-1 bg-white border border-slate-200 rounded-xl">
            {[
              { id: '30', label: '30 j' },
              { id: '90', label: '90 j' },
              { id: '180', label: '180 j' },
              { id: '365', label: '365 j' },
              { id: 'all', label: 'Tout' }
            ].map(tf => (
              <button
                key={tf.id}
                onClick={() => setTimeframe(tf.id as any)}
                className={`text-[9.5px] font-black uppercase py-1.5 px-3 rounded-lg cursor-pointer transition-all ${
                  timeframe === tf.id ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          {/* Moving Average Window */}
          <div className="inline-flex p-1 bg-white border border-slate-200 rounded-xl">
            <span className="text-[8px] font-black uppercase text-slate-400 px-2 flex items-center">Moyenne mobile sur :</span>
            <button
              onClick={() => setMaWindow(7)}
              className={`text-[9.5px] font-black uppercase py-1 px-2.5 rounded-lg cursor-pointer transition-all ${
                maWindow === 7 ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              7 jours
            </button>
            <button
              onClick={() => setMaWindow(30)}
              className={`text-[9.5px] font-black uppercase py-1 px-2.5 rounded-lg cursor-pointer transition-all ${
                maWindow === 30 ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              30 jours
            </button>
          </div>
        </div>
      </div>

      {/* METRIC SELECTION TABS */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {[
          { id: 'forage', label: 'Forage (m)', icon: <Activity className="w-3.5 h-3.5" />, val: `${toFixedFr(metricStats.totalMet, 0)} m` },
          { id: 'deblayage', label: 'Déblayage (m³)', icon: <Tractor className="w-3.5 h-3.5" />, val: `${toFixedFr(metricStats.totalVol, 0)} m³` },
          { id: 'extraction', label: 'Extraction (wagons)', icon: <Zap className="w-3.5 h-3.5" />, val: `${metricStats.totalWag} wagons` },
          { id: 'rendement18', label: 'Rendement 1,8 m', icon: <TrendingUp className="w-3.5 h-3.5" />, val: metricStats.yield18 === null ? '—' : `${toFixedFr(metricStats.yield18, 2)} m/volée` },
          { id: 'rendement24', label: 'Rendement 2,4 m', icon: <TrendingUp className="w-3.5 h-3.5" />, val: metricStats.yield24 === null ? '—' : `${toFixedFr(metricStats.yield24, 2)} m/volée` },
          { id: 'explosifs', label: 'ANFO', icon: <Bomb className="w-3.5 h-3.5" />, val: metricStats.explosive === null ? '—' : `${toFixedFr(metricStats.explosive, 2)} kg/m` },
          { id: 'presences', label: 'Présences', icon: <Users className="w-3.5 h-3.5" />, val: metricStats.presence === null ? '—' : `${toFixedFr(metricStats.presence, 1)} agents/jour` }
        ].map(m => (
          <button
            key={m.id}
            onClick={() => setMetricTab(m.id as any)}
            className={`p-3 border rounded-xl flex flex-col justify-between items-start text-left cursor-pointer transition-all shadow-3xs relative overflow-hidden ${
              metricTab === m.id 
                ? 'border-[#d4af37] bg-[#FFF8E1] text-[#9C7A2B] ring-1 ring-[#E9D49A]' 
                : 'border-[#d4af37]/35 bg-white text-slate-500 hover:border-[#d4af37]/75'
            }`}
          >
            <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-[#b8860b] via-[#e0b83a] to-[#b8860b]" />
            <div className="flex items-center gap-1.5 mt-1">
              {m.icon}
              <span className="text-[9.5px] font-black uppercase tracking-wide">{m.label}</span>
            </div>
            <span className="text-[10px] font-mono font-black text-slate-800 mt-2 block">{m.val}</span>
          </button>
        ))}
      </div>

      {metricStats.missing.length > 0 && (
        <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5">
          {metricStats.missing.length} jour{metricStats.missing.length > 1 ? 's' : ''} planifié{metricStats.missing.length > 1 ? 's' : ''} sans registre scellé sur la période :{' '}
          {metricStats.missing.slice(-10).map(d => d.split('-').reverse().join('/')).join(', ')}{metricStats.missing.length > 10 ? '…' : ''}.
          {' '}Ces jours ne sont pas tracés ; leur prévu reste dans le cumul.
        </p>
      )}

      {/* COMPARISON AND CHART GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Period-over-period comparison card */}
        <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-5 flex flex-col justify-between space-y-4 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#b8860b] via-[#e0b83a] to-[#b8860b]" />
          <div className="mt-1">
            <span className="text-[8.5px] font-extrabold text-slate-400 uppercase tracking-widest block">Comparaison de périodes</span>
            <h3 className="text-xs font-black uppercase text-slate-800 mt-1">Évolution de la performance</h3>
            <p className="text-[9.5px] text-slate-400 uppercase font-bold leading-normal mt-1.5">
              {windowDays === null ? 'Choisissez une durée (30, 90, 180 ou 365 jours) pour comparer à la période précédente.' : `Compare la moyenne par jour de registre scellé des ${windowDays} derniers jours avec celle des ${windowDays} jours précédents.`}
            </p>
          </div>

          {periodComparison ? (
            <div className="space-y-4">
              <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Période actuelle :</span>
                <span className="text-sm font-mono font-black text-slate-800">
                  {toFixedFr(periodComparison.current, 2)} <span className="text-[10px] font-normal text-slate-400">{activeMetricLabel.unit}</span>
                </span>
              </div>
              <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Période précédente :</span>
                <span className="text-sm font-mono font-black text-slate-500">
                  {toFixedFr(periodComparison.preceding, 2)} <span className="text-[10px] font-normal text-slate-400">{activeMetricLabel.unit}</span>
                </span>
              </div>

              {periodComparison.change === null ? (
                <div className="text-[9.5px] font-bold text-slate-400 uppercase pt-2">Variation non calculable (période précédente à zéro).</div>
              ) : (
              <div className="flex items-center gap-3 pt-2">
                <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                  periodComparison.change >= 0 
                    ? (metricTab === 'explosifs' ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600')
                    : (metricTab === 'explosifs' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600')
                }`}>
                  {periodComparison.change >= 0 ? <TrendingUp className="w-5 h-5" /> : <TrendingDown className="w-5 h-5" />}
                </span>
                <div>
                  <span className={`text-base font-black ${
                    periodComparison.change >= 0 
                      ? (metricTab === 'explosifs' ? 'text-rose-600' : 'text-emerald-600')
                      : (metricTab === 'explosifs' ? 'text-emerald-600' : 'text-rose-600')
                  }`}>
                    {periodComparison.change >= 0 ? '+' : ''}{toFixedFr(periodComparison.change, 1)}%
                  </span>
                  <span className="text-[8px] text-slate-400 uppercase font-bold block mt-0.5">Variation par rapport à la période précédente</span>
                </div>
              </div>
              )}
            </div>
          ) : (
            <div className="text-center py-6 text-[9.5px] text-slate-400 uppercase font-black bg-slate-50 border border-slate-100 rounded-xl">
              Historique insuffisant pour comparer : il faut des données sur {windowDays === null ? 'au moins deux périodes' : `${windowDays * 2} jours`}.
            </div>
          )}

          {/* Dynamic helper alert */}
          <div className="bg-slate-50 border border-slate-100 p-3 rounded-xl text-[9px] font-medium text-slate-500 leading-normal">
            <strong className="font-extrabold text-slate-800 uppercase">Lecture :</strong> la moyenne mobile porte sur les registres scellés des {maWindow} derniers jours ; elle lisse les variations d'un jour à l'autre. Un jour sans registre scellé n'est pas tracé (aucun faux « 0 ») ; son prévu reste dans le cumul.
          </div>
        </div>

        {/* Main Chart Card */}
        <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-5 col-span-1 lg:col-span-2 space-y-4 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#b8860b] via-[#e0b83a] to-[#b8860b]" />
          <div className="flex justify-between items-center border-b border-slate-100 pb-3 mt-1">
            <h3 className="text-xs font-black uppercase text-slate-800 tracking-wide flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-[#b8860b]" /> {activeMetricLabel.name} ({activeMetricLabel.unit})
            </h3>
            <span className="text-[8px] font-black uppercase bg-slate-100 px-2 py-0.5 rounded text-slate-500">Moyenne mobile : registres scellés des {maWindow} derniers jours</span>
          </div>

          <div className="h-72 w-full font-mono text-[9px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorMetricDynamic" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={activeMetricLabel.color} stopOpacity={0.2}/>
                    <stop offset="95%" stopColor={activeMetricLabel.color} stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="formattedDate" tick={{ fontSize: 9, fontWeight: 'bold' }} stroke="#94a3b8" />
                <YAxis tick={{ fontSize: 9, fontFamily: 'monospace' }} stroke="#94a3b8" tickFormatter={axisTickFr} />
                <Tooltip formatter={chartTooltipFormatter} />
                <Legend wrapperStyle={{ fontSize: 9, fontWeight: 'bold' }} />
                
                {/* Daily actual area */}
                <Area 
                  name={`Réel quotidien (${activeMetricLabel.unit})`} 
                  type="monotone" 
                  dataKey={activeMetricLabel.rawKey} 
                  stroke={activeMetricLabel.color} 
                  strokeWidth={1.5} 
                  fillOpacity={1} 
                  fill="url(#colorMetricDynamic)" 
                />

                {/* Moving average line */}
                <Line 
                  name={`Moyenne mobile (${activeMetricLabel.unit})`} 
                  type="monotone" 
                  dataKey={activeMetricLabel.maKey} 
                  stroke="#7C6A3E" 
                  strokeWidth={2.5} 
                  dot={false} 
                  strokeDasharray="4 4" 
                />

                {/* Target if available */}
                {activeMetricLabel.targetKey && (
                  <Area 
                    name={`Prévu (${activeMetricLabel.unit})`} 
                    type="monotone" 
                    dataKey={activeMetricLabel.targetKey} 
                    stroke="#94a3b8" 
                    strokeWidth={1} 
                    fill="none" 
                    strokeDasharray="3 3" 
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

      </div>

      {/* CUMULATIVE GAP ANALYSIS (DÉFICIT AVANCEMENT linéaire) */}
      <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-5 space-y-4 relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#b8860b] via-[#e0b83a] to-[#b8860b]" />
        <h3 className="text-xs font-black uppercase text-slate-800 mt-1">Forage cumulé : réalisé et prévu</h3>
        <p className="text-[10px] text-slate-500 uppercase leading-relaxed">
          Suit le forage cumulé (m) depuis le début de la période choisie par rapport au prévu. L'écart entre les deux courbes est le retard (ou l'avance) cumulé.
        </p>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={filteredHistory} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis dataKey="formattedDate" tick={{ fontSize: 9, fontWeight: 'bold' }} stroke="#94a3b8" />
              <YAxis tick={{ fontSize: 9, fontFamily: 'monospace' }} stroke="#94a3b8" tickFormatter={axisTickFr} />
              <Tooltip formatter={chartTooltipFormatter} />
              <Legend wrapperStyle={{ fontSize: 9, fontWeight: 'bold' }} />
              <Line name="Réalisé cumulé" type="monotone" dataKey="cumulativeRealMeters" stroke="#b8860b" strokeWidth={3} dot={false} unit=" m" />
              <Line name="Prévu cumulé" type="monotone" dataKey="cumulativePlanMeters" stroke="#475569" strokeWidth={2} dot={false} strokeDasharray="4 4" unit=" m" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
