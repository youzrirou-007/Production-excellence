import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../lib/firebase';
import { getMonthPeriod, monthKeyForDate } from '../lib/closurePeriods';
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  limit,
  doc
} from 'firebase/firestore';
import { format } from 'date-fns';
import { Ruler, Truck, Target, CalendarCheck, HardHat, Map as MapIcon, Bomb, Medal, Trophy, Rocket, Printer, FileText, TrendingUp, TrendingDown, ArrowDown, AlertTriangle, CheckCircle2, RefreshCw, Layers, ClipboardList, MapPin, Siren, Star } from 'lucide-react';
import bannerExcellenceImg from '../assets/images/Banner excellence.jpg';
import { classifyYield, normalizeBarType, YieldBarType, countsInYieldAverage, barLabel } from '../lib/yieldClassification';
import { getExplosifsData } from './TechniqueMiniere/explosifsCalc';
import { ResponsiveContainer, ComposedChart, BarChart, Bar, Line, Cell, XAxis, YAxis, Tooltip, Legend, RadialBarChart, RadialBar } from 'recharts';
import { chartTooltipFormatter, toFixedFr, fmtNum } from '../lib/formatNumber';
import { serverNow } from '../lib/serverClock';
import { buildAlignedDays, daysBetween } from '../lib/alignedDays';
import { buildDaySummaries, type DaySummary } from '../lib/daySummaries';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { isSealedRegister } from '../lib/registerStatus';
import { computeSectorAggregates, recordSectorOf, normalizeSectorName, rateOf } from '../lib/sectorAggregates';

// ─────────────────────────────────────────────────────────────────────────────
// Règles communes à toute la plateforme
// - Couleur d'un taux de réalisation : vert ≥ 100 %, orange 80–99 %, rouge < 80 % (gris : rien n'était prévu).
// - Seuls les registres SCELLÉS comptent (jamais un brouillon).
// - Un jour PASSÉ planifié sans registre scellé = « prévu non réalisé » (compté dans le prévu, réalisé = 0).
// - Séparateur décimal : la virgule.
// ─────────────────────────────────────────────────────────────────────────────
type Tone = 'ok' | 'warn' | 'bad' | 'none';
const toneOf = (rate: number | null): Tone => (rate === null ? 'none' : rate >= 100 ? 'ok' : rate >= 80 ? 'warn' : 'bad');
const TONE_TEXT: Record<Tone, string> = { ok: 'text-emerald-600', warn: 'text-amber-600', bad: 'text-rose-600', none: 'text-slate-500' };
const TONE_BADGE: Record<Tone, string> = {
  ok: 'bg-emerald-100 text-emerald-800',
  warn: 'bg-amber-100 text-amber-800',
  bad: 'bg-rose-100 text-rose-800',
  none: 'bg-slate-100 text-slate-600'
};
const TONE_BORDER: Record<Tone, string> = { ok: 'border-l-emerald-500', warn: 'border-l-amber-500', bad: 'border-l-rose-500', none: 'border-l-slate-300' };
const rateText = (rate: number | null, digits = 1): string => (rate === null ? 'sans prévu' : `${toFixedFr(rate, digits)}%`);
const frDate = (iso?: string): string => (iso && iso.length >= 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const frDayMonth = (iso?: string): string => (iso && iso.length >= 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const dateOfDoc = (d: any): string => String(d?.date || d?.id || '').substring(0, 10);
/** Ligne « réel » d'une ligne du registre (ancien format à plat : la ligne elle-même). */
const reelOf = (r: any): any => (r && r.reel) || r || {};
const POSTES = ['poste1', 'poste2', 'poste3'] as const;
const sumBy = (list: any[], key: string): number => list.reduce((s, d) => s + (Number(d?.[key]) || 0), 0);

/** Jours PASSÉS planifiés sans registre scellé, avec le métrage prévu (planning du jour, enregistré la veille). */
const missingFromSummaries = (days: DaySummary[]): { date: string; planMet: number }[] =>
  days
    .filter(d => d.status === 'non_realise' && d.totalMeteragePlanned > 0)
    .map(d => ({ date: d.date, planMet: d.totalMeteragePlanned }));

export const Analytics: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'direction' | 'personnel' | 'secteurs' | 'equipements' | 'explosifs'>('direction');
  const [printHtml, setPrintHtml] = useState<string | null>(null);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [allProductionDocs, setAllProductionDocs] = useState<any[]>([]);
  const [planningSheets, setPlanningSheets] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [chantiers, setChantiers] = useState<any[]>([]);
  const [platformSettings, setPlatformSettings] = useState<any>({});
  const [loadingData, setLoadingData] = useState(true);
  const [closures, setClosures] = useState<Record<string, any>>({});
  const [filterPeriod, setFilterPeriod] = useState<'7j' | '30j' | '90j'>('30j');
  const [personnelBar, setPersonnelBar] = useState<YieldBarType>('1.8m');

  useEffect(() => {
    let activeListeners = 5;
    const checkLoading = () => {
      activeListeners -= 1;
      if (activeListeners <= 0) {
        setLoadingData(false);
      }
    };

    // Registres de production (les plus récents) : seuls les SCELLÉS sont retenus plus bas — 100 jours couvrent la période « 90j » avec marge.
    const qProduction = query(collection(db, 'production'), orderBy('date', 'desc'), limit(100));
    const unsubProd = onSnapshot(qProduction, (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setAllProductionDocs(data);
      checkLoading();
    }, () => checkLoading());

    const unsubPlannings = onSnapshot(query(collection(db, 'daily_planning_sheets')), (snap) => {
      setPlanningSheets(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      checkLoading();
    }, () => checkLoading());

    const unsubPersonnel = onSnapshot(collection(db, 'personnel'), (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setEmployees(data);
      checkLoading();
    }, () => checkLoading());

    const unsubChantiers = onSnapshot(collection(db, 'chantiers'), (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setChantiers(data);
      checkLoading();
    }, () => checkLoading());

    const unsubSettings = onSnapshot(doc(db, 'platform_settings', 'config'), (snap) => {
      if (snap.exists()) {
        setPlatformSettings(snap.data());
      }
      checkLoading();
    }, () => checkLoading());

    return () => {
      unsubProd();
      unsubPlannings();
      unsubPersonnel();
      unsubChantiers();
      unsubSettings();
    };
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'closures'), (snap) => {
      setClosures(snap.exists() ? snap.data() : {});
    }, () => setClosures({}));
    return () => unsub();
  }, []);

  // Aujourd'hui = heure du SERVEUR (jamais l'horloge du PC), comme toutes les autres pages.
  const todayStr = format(new Date(serverNow()), 'yyyy-MM-dd');
  const periodDays = filterPeriod === '7j' ? 7 : filterPeriod === '30j' ? 30 : 90;
  const periodLabel = `${periodDays} derniers jours`;

  // Fenêtre de N jours, aujourd'hui compris.
  const cutoffDate = useMemo(() => {
    const d = new Date(serverNow());
    d.setDate(d.getDate() - (periodDays - 1));
    return format(d, 'yyyy-MM-dd');
  }, [periodDays, todayStr]);

  // Registres complets : SCELLÉS uniquement (un brouillon ou un registre descellé ne doit jamais entrer dans une analyse).
  const sealedProductionDocs = useMemo(() =>
    allProductionDocs.filter(isSealedRegister),
  [allProductionDocs]);

  const filteredProduction = useMemo(() =>
    sealedProductionDocs.filter(d => dateOfDoc(d) >= cutoffDate && dateOfDoc(d) <= todayStr),
  [sealedProductionDocs, cutoffDate, todayStr]);

  const { wagonsTargetForRegister } = usePlatformSettings();
  const advances = useMemo(
    () => ({ advance_18m: platformSettings?.advance_18m, advance_24m: platformSettings?.advance_24m }),
    [platformSettings]
  );

  // Jours de la fenêtre : registres scellés + jours PASSÉS planifiés sans registre scellé (prévu seul).
  const windowDays = useMemo(() => buildAlignedDays({
    reportType: 'range', rangeStart: cutoffDate, rangeEnd: todayStr,
    productionDocs: sealedProductionDocs, planningSheets, todayStr
  }), [cutoffDate, todayStr, sealedProductionDocs, planningSheets]);

  // Totaux journaliers CALCULÉS à partir des registres scellés et du planning (même source que l'Espace DT et le Rapport Consolidé) :
  // plus de lecture de l'ancien historique figé, qui gardait les chiffres d'un registre redevenu brouillon.
  const windowSummaries = useMemo(
    () => buildDaySummaries(windowDays, { advances, wagonsTargetOf: wagonsTargetForRegister }),
    [windowDays, advances, wagonsTargetForRegister]
  );

  // Registres scellés de la fenêtre.
  const filteredHistory = useMemo(() => windowSummaries.filter(d => d.status === 'scelle'), [windowSummaries]);

  // Jours « prévu non réalisé » de la fenêtre : planifiés, passés, sans registre scellé.
  const missingDays = useMemo(() => missingFromSummaries(windowSummaries), [windowSummaries]);

  const missingPlannedMeters = useMemo(() => sumBy(missingDays, 'planMet'), [missingDays]);

  const totalRealised = useMemo(() => sumBy(filteredHistory, 'totalMeterageRealised'), [filteredHistory]);

  // Prévu = prévu des registres scellés + prévu des jours passés jamais scellés.
  const totalPlanned = useMemo(
    () => sumBy(filteredHistory, 'totalMeteragePlanned') + missingPlannedMeters,
    [filteredHistory, missingPlannedMeters]
  );

  const totalWagonsRealisedPeriod = useMemo(() => sumBy(filteredHistory, 'totalWagonsRealised'), [filteredHistory]);

  const kpiCards = useMemo(() => {
    const rateVal = rateOf(totalRealised, totalPlanned);
    const tone = toneOf(rateVal);
    const rateClass: Record<Tone, string> = { ok: 'text-emerald-300', warn: 'text-amber-300', bad: 'text-rose-300', none: 'text-white' };
    return [
      { value: toFixedFr(totalRealised, 1), unit: 'm', label: 'Mètres forés', icon: <Ruler className="w-5 h-5 text-amber-300" />, valueClass: 'text-white', note: '' },
      // 1 wagon = 1 tonne
      { value: fmtNum(totalWagonsRealisedPeriod, 0), unit: '', label: 'Wagons extraits', icon: <Truck className="w-5 h-5 text-amber-300" />, valueClass: 'text-white', note: `soit ${fmtNum(totalWagonsRealisedPeriod, 0)} t (1 wagon = 1 t)` },
      {
        value: rateVal === null ? '—' : rateText(rateVal, 1),
        unit: '',
        label: 'Taux réalisation',
        icon: <Target className="w-5 h-5 text-amber-300" />,
        valueClass: rateClass[tone],
        note: missingDays.length > 0
          ? `dont ${missingDays.length} jour${missingDays.length > 1 ? 's' : ''} planifié${missingDays.length > 1 ? 's' : ''} sans registre scellé (${toFixedFr(missingPlannedMeters, 1)} m prévus)`
          : (rateVal === null ? 'aucun métrage prévu sur la période' : '')
      },
      { value: String(filteredHistory.length), unit: '', label: 'Registres scellés', icon: <CalendarCheck className="w-5 h-5 text-amber-300" />, valueClass: 'text-white', note: '' }
    ];
  }, [filteredHistory, totalRealised, totalPlanned, totalWagonsRealisedPeriod, missingDays, missingPlannedMeters]);

  // Courbe : registres scellés + jours « prévu non réalisé » (prévu seul, réalisé 0).
  const chartData = useMemo(() => {
    const sealed = filteredHistory.map(d => ({
      ...d,
      formattedDate: frDayMonth(d.date),
      sealed: true
    }));
    const missing = missingDays.map(m => ({
      date: m.date,
      formattedDate: frDayMonth(m.date),
      totalMeteragePlanned: m.planMet,
      totalMeterageRealised: 0,
      totalWagonsPlanned: null,
      totalWagonsRealised: null,
      sealed: false
    }));
    return [...sealed, ...missing].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }, [filteredHistory, missingDays]);

  const maxMeterage = useMemo(() => {
    const vals = chartData.flatMap(d => [Number(d.totalMeterageRealised) || 0, Number(d.totalMeteragePlanned) || 0]);
    return Math.max(...vals, 10);
  }, [chartData]);

  const maxWagons = useMemo(() => {
    const vals = chartData.flatMap(d => [Number(d.totalWagonsRealised) || 0, Number(d.totalWagonsPlanned) || 0]);
    return Math.max(...vals, 10);
  }, [chartData]);

  // ── Projection de fin de PÉRIODE (Règle B : la période de clôture, pas le mois calendaire) ──
  const currentMonthKey = useMemo(() => monthKeyForDate(todayStr, closures), [todayStr, closures]);
  const currentPeriod = useMemo(() => getMonthPeriod(currentMonthKey, closures), [currentMonthKey, closures]);

  const periodSummaries = useMemo(() => buildDaySummaries(
    buildAlignedDays({
      reportType: 'month', filterMonth: currentMonthKey, closures,
      productionDocs: sealedProductionDocs, planningSheets, todayStr
    }),
    { advances, wagonsTargetOf: wagonsTargetForRegister }
  ), [currentMonthKey, closures, sealedProductionDocs, planningSheets, todayStr, advances, wagonsTargetForRegister]);

  const thisMonthHistory = useMemo(() => periodSummaries.filter(d => d.status === 'scelle'), [periodSummaries]);
  const periodMissing = useMemo(() => missingFromSummaries(periodSummaries), [periodSummaries]);

  // Jours restants dans la période : à partir d'aujourd'hui (si le registre du jour n'est pas encore scellé) jusqu'à la fin de période.
  const daysRemaining = useMemo(() => {
    const todaySealed = thisMonthHistory.some(d => d.date === todayStr);
    const from = new Date(serverNow());
    if (todaySealed) from.setDate(from.getDate() + 1);
    return daysBetween(format(from, 'yyyy-MM-dd'), currentPeriod.end).length;
  }, [thisMonthHistory, todayStr, currentPeriod]);

  const sealedDaysInPeriod = thisMonthHistory.length;
  const avgDailyMeterage = sealedDaysInPeriod > 0 ? sumBy(thisMonthHistory, 'totalMeterageRealised') / sealedDaysInPeriod : 0;
  const avgDailyWagons = sealedDaysInPeriod > 0 ? sumBy(thisMonthHistory, 'totalWagonsRealised') / sealedDaysInPeriod : 0;
  const projectedMonthMeterage = sumBy(thisMonthHistory, 'totalMeterageRealised') + avgDailyMeterage * daysRemaining;
  const projectedMonthWagons = sumBy(thisMonthHistory, 'totalWagonsRealised') + avgDailyWagons * daysRemaining;

  // Objectifs de la période = prévu déjà planifié (valeur figée à l'enregistrement) + prévu moyen d'un jour pour les jours restants.
  // (Plus de « 450 m » codé en dur : l'objectif vient du planning.)
  const plannedMetSoFar = sumBy(thisMonthHistory, 'totalMeteragePlanned') + sumBy(periodMissing, 'planMet');
  const plannedMetDays = sealedDaysInPeriod + periodMissing.length;
  const projectedMetObjective = plannedMetDays > 0 ? plannedMetSoFar + (plannedMetSoFar / plannedMetDays) * daysRemaining : 0;
  const projectedMetRate = sealedDaysInPeriod > 0 ? rateOf(projectedMonthMeterage, projectedMetObjective) : null;

  const plannedWagonsSoFar = sumBy(thisMonthHistory, 'totalWagonsPlanned');
  const avgPlannedWagonsPerDay = sealedDaysInPeriod > 0 ? plannedWagonsSoFar / sealedDaysInPeriod : 0;
  const projectedWagonsObjective = plannedWagonsSoFar + avgPlannedWagonsPerDay * daysRemaining;
  const projectedWagonsRate = sealedDaysInPeriod > 0 ? rateOf(projectedMonthWagons, projectedWagonsObjective) : null;

  const alerts = useMemo(() => {
    const list: { type: 'ROUGE' | 'AMBER'; text: string; badge: string }[] = [];
    // Registres scellés, du plus récent au plus ancien
    const recent7 = [...filteredHistory].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 7);

    if (recent7.length >= 3) {
      const recent3 = recent7.slice(0, 3);

      const avg3m = sumBy(recent3, 'totalMeterageRealised') / recent3.length;
      const avg7m = sumBy(recent7, 'totalMeterageRealised') / recent7.length;
      if (avg7m > 0 && avg3m < avg7m * 0.85) {
        const dec = Math.round(((avg7m - avg3m) / avg7m) * 100);
        list.push({
          type: 'ROUGE',
          text: `Baisse du métrage journalier : -${dec}% sur les 3 derniers registres scellés (moyenne ${toFixedFr(avg3m, 1)} m/jour contre ${toFixedFr(avg7m, 1)} m/jour sur les 7 derniers)`,
          badge: 'Baisse Minage'
        });
      }

      const avg3w = sumBy(recent3, 'totalWagonsRealised') / recent3.length;
      const avg7w = sumBy(recent7, 'totalWagonsRealised') / recent7.length;
      if (avg7w > 0 && avg3w < avg7w * 0.85) {
        const dec = Math.round(((avg7w - avg3w) / avg7w) * 100);
        list.push({
          type: 'ROUGE',
          text: `Baisse des wagons extraits : -${dec}% sur les 3 derniers registres scellés (moyenne ${toFixedFr(avg3w, 1)} wagons/jour contre ${toFixedFr(avg7w, 1)} sur les 7 derniers)`,
          badge: 'Baisse Extraction'
        });
      }
    }

    if (recent7.length > 0) {
      const tRealised = sumBy(recent7, 'totalMeterageRealised');
      const tPlanned = sumBy(recent7, 'totalMeteragePlanned');
      if (tPlanned > 0 && (tRealised / tPlanned) < 0.80) {
        list.push({
          type: 'AMBER',
          text: `Taux de réalisation du métrage sous 80% sur les 7 derniers registres scellés (${toFixedFr((tRealised / tPlanned) * 100, 1)}%)`,
          badge: 'Taux Faible'
        });
      }
    }

    if (missingDays.length > 0) {
      const shown = missingDays.slice(-5).map(m => frDayMonth(m.date)).join(', ');
      list.push({
        type: 'AMBER',
        text: `${missingDays.length} jour${missingDays.length > 1 ? 's' : ''} passé${missingDays.length > 1 ? 's' : ''} planifié${missingDays.length > 1 ? 's' : ''} sans registre scellé (prévu non réalisé) : ${shown}${missingDays.length > 5 ? '…' : ''}`,
        badge: 'Registre manquant'
      });
    }

    const yesterday = new Date(serverNow());
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = format(yesterday, 'yyyy-MM-dd');
    const lastSealed = sealedProductionDocs.reduce((m, d) => (dateOfDoc(d) > m ? dateOfDoc(d) : m), '');
    if (!lastSealed || lastSealed < yesterdayStr) {
      list.push({
        type: 'AMBER',
        text: lastSealed ? `⏰ Aucun registre scellé depuis le ${frDate(lastSealed)}` : `⏰ Aucun registre scellé enregistré`,
        badge: 'Saisie'
      });
    }

    return list;
  }, [filteredHistory, missingDays, sealedProductionDocs, todayStr]);

  const sortedMiners = useMemo(() => {
    const minerStats: Record<string, {
      matricule: string;
      name: string;
      totalMeterage: number;
      totalRounds: number;
      totalAnfo: number;
      days: number;
      avgYield: number;
      last3DaysYield: number;
      trend: 'up' | 'down' | 'stable';
    }> = {};

    filteredProduction.forEach(doc => {
      const postes = doc.postes || {};
      POSTES.forEach(pKey => {
        const minage = postes[pKey]?.minage || [];
        minage.forEach((r: any) => {
          const row = reelOf(r);
          if (!row || !row.minerMatricule) return;
          // Une seule barre à la fois : 1.8m et 2.4m ne sont jamais mélangées dans une moyenne
          if (normalizeBarType(row.barType || r.plan?.barType) !== personnelBar) return;
          const key = row.minerMatricule;
          if (!minerStats[key]) {
            const cleanKey = key.trim().toUpperCase();
            minerStats[key] = {
              matricule: key,
              name: (() => { const e = employees.find(emp => (emp.matricule || '').trim().toUpperCase() === cleanKey || (emp.id || '').trim().toUpperCase() === cleanKey); return e ? `${e.nom} ${e.prenom}` : key; })(),
              totalMeterage: 0,
              totalRounds: 0,
              totalAnfo: 0,
              days: 0,
              avgYield: 0,
              last3DaysYield: 0,
              trend: 'stable'
            };
          }
          const vMet = Number(row.realMeterage || 0);
          const vRounds = Number(row.realRounds || 0);
          if (countsInYieldAverage(vMet, vRounds, row.volee_ratee)) {
            minerStats[key].totalMeterage += vMet;
            minerStats[key].totalRounds += vRounds;
          }
          // ANFO RÉEL uniquement : un réel à 0 (volée ratée) ne doit jamais retomber sur l'ANFO prévu.
          minerStats[key].totalAnfo += Number(row.anfo) || 0;
          minerStats[key].days++;
        });
      });
    });

    Object.values(minerStats).forEach(m => {
      m.avgYield = m.totalRounds > 0 ? m.totalMeterage / m.totalRounds : 0;
    });

    // Tendance : les 3 DERNIERS registres scellés de la période contre la moyenne de la période
    const last3Docs = [...filteredProduction].sort((a, b) => dateOfDoc(b).localeCompare(dateOfDoc(a))).slice(0, 3);
    const minerLast3Stats: Record<string, { meterage: number, rounds: number }> = {};
    last3Docs.forEach(doc => {
      const postes = doc.postes || {};
      POSTES.forEach(pKey => {
        const minage = postes[pKey]?.minage || [];
        minage.forEach((r: any) => {
          const row = reelOf(r);
          if (row && row.minerMatricule && normalizeBarType(row.barType || r.plan?.barType) === personnelBar) {
            const vMet = Number(row.realMeterage || 0);
            const vRounds = Number(row.realRounds || 0);
            if (countsInYieldAverage(vMet, vRounds, row.volee_ratee)) {
              const mId = row.minerMatricule;
              if (!minerLast3Stats[mId]) {
                minerLast3Stats[mId] = { meterage: 0, rounds: 0 };
              }
              minerLast3Stats[mId].meterage += vMet;
              minerLast3Stats[mId].rounds += vRounds;
            }
          }
        });
      });
    });

    Object.values(minerStats).forEach(m => {
      const last3 = minerLast3Stats[m.matricule];
      if (last3 && last3.rounds > 0) {
        m.last3DaysYield = last3.meterage / last3.rounds;
        if (m.last3DaysYield > m.avgYield * 1.05) {
          m.trend = 'up';
        } else if (m.last3DaysYield < m.avgYield * 0.90) {
          m.trend = 'down';
        } else {
          m.trend = 'stable';
        }
      } else {
        m.last3DaysYield = m.avgYield;
        m.trend = 'stable';
      }
    });

    return Object.values(minerStats).filter(m => m.totalRounds > 0).sort((a, b) => b.avgYield - a.avgYield);
  }, [filteredProduction, employees, personnelBar]);

  const downMiners = useMemo(() => {
    return sortedMiners.filter(m => m.trend === 'down');
  }, [sortedMiners]);

  // Classification des rendements : règle unique dans src/lib/yieldClassification.ts (seuils fixes, non modifiables depuis Admin).

  // ── Secteurs : MÊMES calculs que « Comparatif Secteurs » de la page Analyse (prévu = planning du jour, Bure inclus dans Imiter Est) ──
  const sectorCards = useMemo(() => {
    const { sectors, bure } = computeSectorAggregates(windowDays, chantiers, platformSettings);

    // Galeries actives = chantiers distincts ayant foré dans la période
    const galleries: Record<string, Set<string>> = { 'Imiter 1': new Set(), 'Imiter 2': new Set(), 'Imiter Est': new Set() };
    filteredProduction.forEach(doc => {
      POSTES.forEach(pKey => (doc.postes?.[pKey]?.minage || []).forEach((r: any) => {
        const row = reelOf(r);
        const cId = row.chantierId || r.plan?.chantierId;
        if (!cId || !(Number(row.realMeterage) > 0)) return;
        const norm = normalizeSectorName(recordSectorOf(r, chantiers));
        if (!norm) return;
        galleries[norm === 'Bure' ? 'Imiter Est' : norm].add(cId);
      }));
    });

    // Meilleur secteur : seulement s'il y a au moins 2 secteurs comparables (avec un prévu)
    const comparable = sectors.filter(s => s.metSuccessRate !== null);
    const best = comparable.length >= 2
      ? comparable.reduce((a, b) => ((b.metSuccessRate as number) > (a.metSuccessRate as number) ? b : a)).name
      : '';
    return {
      sectors: sectors.map(s => ({ ...s, galleries: galleries[s.name]?.size || 0 })),
      bure,
      best
    };
  }, [windowDays, chantiers, platformSettings, filteredProduction]);

  const postStatsCalculated = useMemo(() => {
    const stats = {
      'Poste 1': { totalMeterage: 0, totalWagons: 0, maxMeterage: 0, maxDate: '' },
      'Poste 2': { totalMeterage: 0, totalWagons: 0, maxMeterage: 0, maxDate: '' },
      'Poste 3': { totalMeterage: 0, totalWagons: 0, maxMeterage: 0, maxDate: '' },
    };

    filteredProduction.forEach(doc => {
      const dateStr = dateOfDoc(doc);
      const postes = doc.postes || {};
      POSTES.forEach(pKey => {
        const pName = pKey === 'poste1' ? 'Poste 1' : pKey === 'poste2' ? 'Poste 2' : 'Poste 3';
        const pData = postes[pKey] || {};

        let dayMeterage = 0;
        let dayWagons = 0;

        // Minage
        const minage = pData.minage || [];
        minage.forEach((r: any) => {
          const row = reelOf(r);
          const rMet = row.realMeterage !== undefined && row.realMeterage !== null
            ? row.realMeterage
            : (row.meterage !== undefined ? row.meterage : 0);
          dayMeterage += Number(rMet) || 0;
        });

        // Extraction
        const extraction = pData.extraction || [];
        extraction.forEach((r: any) => {
          dayWagons += Number(r.reel?.wagonsActual || r.wagonsActual || 0);
        });

        stats[pName].totalMeterage += dayMeterage;
        stats[pName].totalWagons += dayWagons;

        if (dayMeterage > stats[pName].maxMeterage) {
          stats[pName].maxMeterage = dayMeterage;
          stats[pName].maxDate = dateStr;
        }
      });
    });

    const den = filteredProduction.length || 1;
    return ['Poste 1', 'Poste 2', 'Poste 3'].map(pName => {
      const s = stats[pName as 'Poste 1' | 'Poste 2' | 'Poste 3'];
      return {
        name: pName,
        avgMeterage: s.totalMeterage / den,
        avgWagons: s.totalWagons / den,
        maxDate: s.maxDate,
        maxMeterage: s.maxMeterage,
      };
    });
  }, [filteredProduction]);

  const chantierStats = useMemo(() => {
    const stats: Record<string, {
      chantierId: string;
      name: string;
      sector: string;
      totalMeterage: number;
      totalRounds: number;
    }> = {};

    filteredProduction.forEach(doc => {
      const postes = doc.postes || {};
      POSTES.forEach(pKey => {
        const minage = postes[pKey]?.minage || [];
        minage.forEach((r: any) => {
          const row = reelOf(r);
          const cId = row.chantierId || r.plan?.chantierId;
          if (!cId) return;

          if (!stats[cId]) {
            const ch = chantiers.find(c => c.id === cId);
            const norm = normalizeSectorName(recordSectorOf(r, chantiers));
            stats[cId] = {
              chantierId: cId,
              name: ch?.name || cId,
              // Bure Imiter Est = dans Imiter Est (mais nommé)
              sector: norm === 'Bure' ? 'Imiter Est (Bure)' : (norm || 'Non renseigné'),
              totalMeterage: 0,
              totalRounds: 0,
            };
          }
          const rMet = row.realMeterage !== undefined && row.realMeterage !== null
            ? row.realMeterage
            : (row.meterage !== undefined ? row.meterage : 0);
          stats[cId].totalMeterage += Number(rMet || 0);
          stats[cId].totalRounds += Number(row.realRounds || 0);
        });
      });
    });

    const list = Object.values(stats).sort((a, b) => b.totalMeterage - a.totalMeterage);
    return list.slice(0, 10);
  }, [filteredProduction, chantiers]);

  const generateDirectionReport = () => {
    const now = new Date(serverNow());
    const today = now.toLocaleDateString('fr-FR', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
    const totalMeterage = toFixedFr(totalRealised, 1);
    const totalWagons = fmtNum(totalWagonsRealisedPeriod, 0);
    const totalAnfo = fmtNum(sumBy(filteredHistory, 'totalAnfo'), 0);
    const taux = rateOf(totalRealised, totalPlanned);
    const tauxText = taux === null ? '—' : rateText(taux, 1);
    const badgeOf = (rate: number | null) => {
      const t = toneOf(rate);
      return t === 'ok' ? 'badge-green' : t === 'warn' ? 'badge-amber' : t === 'bad' ? 'badge-red' : 'badge-grey';
    };

    // Un tableau : registres scellés + jours « prévu non réalisé », du plus récent au plus ancien
    const rows = [
      ...filteredHistory.map(d => ({ kind: 'sealed' as const, date: String(d.date || d.id), d })),
      ...missingDays.map(m => ({ kind: 'missing' as const, date: m.date, d: m }))
    ].sort((a, b) => b.date.localeCompare(a.date));

    const html = `<!DOCTYPE html><html lang="fr">
    <head>
      <meta charset="UTF-8">
      <title>Rapport Direction SMI — ${today}</title>
      <style>
        body { font-family: 'Arial', sans-serif; margin: 0; padding: 24px;
          color: #1e293b; font-size: 12px; }
        .header { background: #0f172a; color: white; padding: 24px 32px;
          border-radius: 8px; margin-bottom: 24px; }
        .header h1 { margin: 0; font-size: 20px; font-weight: 900;
          text-transform: uppercase; letter-spacing: 2px; }
        .header .subtitle { color: #ffd700; font-size: 10px;
          font-weight: 700; text-transform: uppercase; margin-top: 4px; }
        .header .date { color: #94a3b8; font-size: 10px; margin-top: 2px; }
        .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr);
          gap: 16px; margin-bottom: 24px; }
        .kpi-card { border: 2px solid #e2e8f0; border-radius: 8px;
          padding: 16px; text-align: center; }
        .kpi-value { font-size: 28px; font-weight: 900; color: #1a5276; }
        .kpi-label { font-size: 9px; text-transform: uppercase;
          color: #64748b; font-weight: 700; margin-top: 4px;
          letter-spacing: 1px; }
        .section-title { font-size: 11px; font-weight: 900;
          text-transform: uppercase; color: #0f172a; letter-spacing: 1px;
          border-left: 4px solid #ffd700; padding-left: 10px;
          margin: 20px 0 12px 0; }
        table { width: 100%; border-collapse: collapse; font-size: 10px; }
        th { background: #0f172a; color: white; padding: 8px;
          text-align: left; font-size: 9px; text-transform: uppercase; }
        td { padding: 7px 8px; border-bottom: 1px solid #e2e8f0; }
        tr:nth-child(even) td { background: #f8fafc; }
        .footer { margin-top: 32px; padding-top: 12px;
          border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 9px;
          text-align: center; }
        .badge { display: inline-block; padding: 2px 8px; border-radius: 99px;
          font-size: 8px; font-weight: 900; text-transform: uppercase; }
        .badge-green { background: #dcfce7; color: #166534; }
        .badge-amber { background: #fef3c7; color: #92400e; }
        .badge-red { background: #fee2e2; color: #991b1b; }
        .badge-grey { background: #f1f5f9; color: #475569; }
        .note { color: #64748b; font-size: 9px; margin-top: 8px; }
        @media print {
          body { padding: 0; }
          .no-print { display: none; }
        }
      </style>
    </head>
    <body>
      <div class="header">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <div>
            <h1>HYDROMINES — SMI</h1>
            <div class="subtitle">Rapport Analytique Direction — ${periodLabel}</div>
            <div class="date">Généré le ${today}</div>
          </div>
          <div style="text-align:right; color:#ffd700; font-size:11px;
            font-weight:900; text-transform:uppercase;">
            HYDROMINES — SMI
          </div>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-value">${totalMeterage} m</div>
          <div class="kpi-label">Mètres forés</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-value">${totalWagons}</div>
          <div class="kpi-label">Wagons extraits (= ${totalWagons} t)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-value">${tauxText}</div>
          <div class="kpi-label">Taux de réalisation</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-value">${totalAnfo} kg</div>
          <div class="kpi-label">ANFO consommé</div>
        </div>
      </div>

      <div class="section-title">Détail journalier</div>
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Métrage Prévu (m)</th>
            <th>Métrage Réalisé (m)</th>
            <th>Taux</th>
            <th>Wagons Prévus</th>
            <th>Wagons Réalisés</th>
            <th>ANFO (kg)</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(row => {
            if (row.kind === 'missing') {
              const m = row.d as { date: string; planMet: number };
              return `<tr>
              <td><strong>${frDate(m.date)}</strong></td>
              <td>${toFixedFr(m.planMet, 1)}</td>
              <td><strong>0,0</strong></td>
              <td><span class="badge badge-red">0%</span></td>
              <td colspan="3">Registre non scellé — prévu non réalisé</td>
            </tr>`;
            }
            const d = row.d;
            const rate = rateOf(Number(d.totalMeterageRealised) || 0, Number(d.totalMeteragePlanned) || 0);
            return `<tr>
              <td><strong>${frDate(String(d.date || d.id))}</strong></td>
              <td>${toFixedFr(d.totalMeteragePlanned || 0, 1)}</td>
              <td><strong>${toFixedFr(d.totalMeterageRealised || 0, 1)}</strong></td>
              <td><span class="badge ${badgeOf(rate)}">${rate === null ? '—' : rateText(rate, 0)}</span></td>
              <td>${fmtNum(d.totalWagonsPlanned || 0, 0)}</td>
              <td><strong>${fmtNum(d.totalWagonsRealised || 0, 0)}</strong></td>
              <td>${fmtNum(d.totalAnfo || 0, 0)}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
      <div class="note">Taux : vert ≥ 100 %, orange de 80 à 99 %, rouge sous 80 %. Seuls les registres scellés sont comptés ; un jour passé planifié sans registre scellé compte comme « prévu non réalisé ». 1 wagon = 1 tonne.</div>

      <div class="footer">
        Document confidentiel — HYDROMINES | SMI |
        Plateforme HYDROMINES Production |
        Généré automatiquement — ${format(now, 'dd/MM/yyyy HH:mm')}
      </div>
    </body></html>`;

    setPrintHtml(html);
    setShowPrintPreview(true);
  };

  if (loadingData) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin w-8 h-8 border-4 border-[#1a5276] border-t-transparent rounded-full" />
        <span className="ml-3 text-[11px] font-black uppercase text-slate-400 tracking-widest">Chargement des données analytiques...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Banner with Banner excellence image */}
      <div 
        id="analytics-header-banner" 
        className="p-6 md:p-8 rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden flex flex-col md:flex-row items-center justify-between gap-6"
      >
        {/* Banner Image Background (100% original, untouched) */}
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
          style={{ backgroundImage: `url(${bannerExcellenceImg})` }}
        />

        <div className="relative z-10 w-full flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-4 mx-auto text-center">
            <div className="space-y-1 text-center">
              <div className="flex flex-wrap items-center justify-center gap-3">
                <h1 className="gold-title text-xl md:text-2xl font-black uppercase tracking-tight">ANALYTIQUE</h1>
              </div>
              <p className="text-[10px] font-bold text-slate-700 uppercase tracking-widest text-center">Tableaux de bord opérationnels et réglementaires</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-900/80 backdrop-blur-md p-1.5 rounded-xl border border-amber-400/40 shadow-lg">
            {(['7j', '30j', '90j'] as const).map((period) => (
              <button
                key={period}
                type="button"
                onClick={() => setFilterPeriod(period)}
                className={`px-3.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                  filterPeriod === period
                    ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm'
                    : 'text-amber-200 hover:text-white'
                }`}
              >
                {period}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="border-b border-slate-200">
        <nav className="flex flex-wrap -mb-px gap-2">
          {([
            { id: 'direction', label: 'Vue Directeur', Icon: Target },
            { id: 'personnel', label: 'Personnel', Icon: HardHat },
            { id: 'secteurs', label: 'Secteurs', Icon: MapIcon },
            { id: 'equipements', label: 'Équipements', Icon: Truck },
            { id: 'explosifs', label: 'Explosifs', Icon: Bomb }
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 px-4 text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === tab.id
                  ? 'border-[#ffd700] text-slate-900 font-black'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <tab.Icon className="w-3.5 h-3.5" />{tab.label}
            </button>
          ))}
        </nav>
      </div>

      <div className="min-h-[300px]">
        {activeTab === 'direction' ? (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
              <div>
                <h2 className="text-xs font-black uppercase tracking-widest text-slate-400">Vue d'ensemble de la performance</h2>
              </div>
              <button
                onClick={generateDirectionReport}
                className="px-4 py-2 bg-[#ffd700] text-[#0f172a] text-[10px] font-black
                  uppercase rounded-xl hover:bg-yellow-400 transition-colors shadow-md
                  tracking-wider"
              >
                <FileText className="w-4 h-4 inline-block mr-1.5 align-[-3px]" />Exporter Rapport Direction
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {kpiCards.map((card, idx) => (
                <div key={idx} className="p-5 border border-amber-500/30 rounded-2xl shadow-lg relative overflow-hidden flex flex-col justify-between group">
                  <div 
                    className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none transition-transform duration-500 group-hover:scale-105"
                    style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0b1220 100%)' }}
                  />
                  <div className="relative z-10 flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-200 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">{card.label}</span>
                    <div className="bg-slate-900/80 backdrop-blur-md p-1.5 rounded-xl border border-amber-400/40 shadow-md text-xl">
                      {card.icon}
                    </div>
                  </div>
                  <div className="relative z-10 mt-3">
                    <p className={`text-3xl font-black font-mono drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] ${card.valueClass}`}>{card.value}{card.unit ? <span className="text-base font-bold text-amber-100 ml-1">{card.unit}</span> : null}</p>
                    {card.note && (
                      <p className="mt-1 text-[10px] font-bold text-amber-100/90 leading-snug drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">{card.note}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                  <TrendingUp className="w-4 h-4 inline-block mr-1.5 align-[-3px]" />Évolution Métrage & Wagons — {periodLabel}
                </h3>
                {missingDays.length > 0 && (
                  <span className="text-[10px] font-bold text-slate-400 normal-case">
                    Les jours planifiés sans registre scellé apparaissent avec 0 m réalisé (prévu non réalisé).
                  </span>
                )}
              </div>
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <XAxis 
                      dataKey="formattedDate" 
                      tick={{ fill: '#64748b', fontSize: 10, fontWeight: 'bold' }}
                      axisLine={{ stroke: '#cbd5e1' }}
                      tickLine={false}
                    />
                    <YAxis 
                      yAxisId="gauche" 
                      orientation="left" 
                      stroke="#1a5276"
                      tick={{ fill: '#1a5276', fontSize: 10, fontWeight: 'bold' }}
                      axisLine={{ stroke: '#1a5276' }}
                      tickLine={false}
                      domain={[0, Math.ceil(maxMeterage * 1.2)]}
                    />
                    <YAxis 
                      yAxisId="droite" 
                      orientation="right" 
                      stroke="#ffd700"
                      tick={{ fill: '#b59400', fontSize: 10, fontWeight: 'bold' }}
                      axisLine={{ stroke: '#ffd700' }}
                      tickLine={false}
                      domain={[0, Math.ceil(maxWagons * 1.2)]}
                    />
                    <Tooltip formatter={chartTooltipFormatter} 
                      contentStyle={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0', borderRadius: '12px' }}
                      labelStyle={{ fontWeight: 'black', color: '#1e293b', fontSize: '11px' }}
                      itemStyle={{ fontWeight: 'bold', fontSize: '11px' }}
                    />
                    <Legend 
                      verticalAlign="bottom" 
                      height={36} 
                      wrapperStyle={{ fontSize: '10px', fontWeight: 'bold', textTransform: 'uppercase' }}
                    />
                    <Bar 
                      yAxisId="gauche" 
                      dataKey="totalMeteragePlanned" 
                      name="Métrage Prévu (m)" 
                      fill="#e2e8f0" 
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar 
                      yAxisId="gauche" 
                      dataKey="totalMeterageRealised" 
                      name="Métrage Réalisé (m)" 
                      fill="#1a5276" 
                      radius={[4, 4, 0, 0]}
                    />
                    <Line 
                      yAxisId="droite" 
                      type="monotone" 
                      dataKey="totalWagonsRealised" 
                      name="Wagons Réalisés" 
                      stroke="#ffd700" 
                      strokeWidth={2}
                      dot={{ r: 2 }}
                    />
                    <Line 
                      yAxisId="droite" 
                      type="monotone" 
                      dataKey="totalWagonsPlanned" 
                      name="Wagons Prévus" 
                      stroke="#94a3b8" 
                      strokeDasharray="4 2"
                      dot={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                <Target className="w-4 h-4 inline-block mr-1.5 align-[-3px]" />Projection Fin de Période
              </h3>
              <p className="text-[10px] font-semibold text-slate-400 -mt-2">
                Période en cours : du {frDate(currentPeriod.start)} au {frDate(currentPeriod.end)} (clôture). Projection linéaire : total scellé + moyenne par jour scellé × jours restants. Objectif = prévu du planning.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className={`bg-white p-5 border-l-4 ${TONE_BORDER[toneOf(projectedMetRate)]} rounded-2xl shadow-sm space-y-2`}>
                  <div className="space-y-0.5">
                    <p className="text-3xl font-black tracking-tight text-slate-900">{sealedDaysInPeriod > 0 ? `${toFixedFr(projectedMonthMeterage, 0)} m` : '—'}</p>
                    <p className="text-[10px] font-bold text-slate-500 uppercase">Projection au {frDate(currentPeriod.end)}</p>
                  </div>
                  <div className="pt-2 border-t border-slate-100 space-y-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    <p>Moyenne journalière : {toFixedFr(avgDailyMeterage, 1)} m/jour</p>
                    <p>Objectif projeté de la période : {projectedMetObjective > 0 ? `${toFixedFr(projectedMetObjective, 0)} m (planning)` : 'aucun métrage prévu'}</p>
                    {projectedMetRate !== null && (
                      <p className={TONE_TEXT[toneOf(projectedMetRate)]}>{toFixedFr(projectedMetRate, 0)}% de l'objectif</p>
                    )}
                    <p>{daysRemaining} jour{daysRemaining > 1 ? 's' : ''} restant{daysRemaining > 1 ? 's' : ''} dans la période</p>
                  </div>
                </div>

                <div className={`bg-white p-5 border-l-4 ${TONE_BORDER[toneOf(projectedWagonsRate)]} rounded-2xl shadow-sm space-y-2`}>
                  <div className="space-y-0.5">
                    <p className="text-3xl font-black tracking-tight text-slate-900">{sealedDaysInPeriod > 0 ? `${toFixedFr(projectedMonthWagons, 0)} wagons` : '—'}</p>
                    <p className="text-[10px] font-bold text-slate-500 uppercase">Projection au {frDate(currentPeriod.end)}{sealedDaysInPeriod > 0 ? ` (≈ ${toFixedFr(projectedMonthWagons, 0)} t)` : ''}</p>
                  </div>
                  <div className="pt-2 border-t border-slate-100 space-y-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    <p>Moyenne journalière : {toFixedFr(avgDailyWagons, 1)} wagons/jour</p>
                    <p>Objectif projeté de la période : {projectedWagonsObjective > 0 ? `${toFixedFr(projectedWagonsObjective, 0)} wagons (postes planifiés)` : 'aucun wagon prévu'}</p>
                    {projectedWagonsRate !== null && (
                      <p className={TONE_TEXT[toneOf(projectedWagonsRate)]}>{toFixedFr(projectedWagonsRate, 0)}% de l'objectif</p>
                    )}
                    <p>{daysRemaining} jour{daysRemaining > 1 ? 's' : ''} restant{daysRemaining > 1 ? 's' : ''} dans la période</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-4">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                <Siren className="w-4 h-4 inline-block mr-1.5 align-[-3px]" />Alertes Opérationnelles
              </h3>
              {alerts.length === 0 ? (
                <div className="text-emerald-600 font-black text-[11px] uppercase py-2">
                  <CheckCircle2 className="w-4 h-4 inline-block mr-1.5 align-[-3px]" />Tous les indicateurs sont nominaux
                </div>
              ) : (
                <div className="space-y-2.5">
                  {alerts.map((alert, idx) => (
                    <div 
                      key={idx} 
                      className={`flex items-center justify-between p-3.5 rounded-xl border ${
                        alert.type === 'ROUGE' 
                          ? 'bg-rose-50 border-rose-500 text-rose-800' 
                          : 'bg-amber-50 border-amber-400 text-amber-800'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-bold leading-tight">{alert.text}</span>
                      </div>
                      <span 
                        className={`text-[9px] px-2 py-0.5 rounded font-black uppercase tracking-wider ${
                          alert.type === 'ROUGE' 
                            ? 'bg-rose-100 text-rose-800' 
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {alert.badge}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : activeTab === 'personnel' ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Classement par barre :</span>
              {(['1.8m', '2.4m'] as YieldBarType[]).map(bar => (
                <button
                  key={bar}
                  type="button"
                  onClick={() => setPersonnelBar(bar)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-all cursor-pointer ${
                    personnelBar === bar
                      ? 'bg-[#0f172a] text-white border-[#0f172a]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Barre {barLabel(bar)}
                </button>
              ))}
              <span className="text-[10px] font-semibold text-slate-400">Les deux barres ne sont jamais mélangées dans une moyenne.</span>
            </div>
            {sortedMiners.length === 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 text-center text-xs font-bold text-slate-500">
                Aucun mineur n'a de volée en barre {barLabel(personnelBar)} sur cette période.
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {sortedMiners.slice(0, 3).map((miner, idx) => {
                const isFirst = idx === 0;
                const isSecond = idx === 1;
                const borderClass = isFirst 
                  ? 'border-[#ffd700] shadow-lg md:scale-105 z-10' 
                  : isSecond 
                    ? 'border-slate-300 shadow-sm' 
                    : 'border-amber-600 shadow-sm';
                const medalColor = isFirst ? 'text-amber-300' : isSecond ? 'text-slate-300' : 'text-orange-400';
                const rankText = isFirst ? '1er' : isSecond ? '2e' : '3e';

                return (
                  <div key={miner.matricule} className={`bg-white border-2 ${borderClass} rounded-2xl p-6 flex flex-col items-center text-center space-y-3 relative`}>
                    <div className="absolute top-3 left-3 bg-slate-950 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                      <Medal className={`w-3 h-3 inline-block mr-1 align-[-2px] ${medalColor}`} />{rankText}
                    </div>
                    <div className="pt-4 space-y-1">
                      <h4 className="font-black uppercase text-sm text-slate-900 tracking-tight">{miner.name}</h4>
                      <p className="text-[10px] font-bold text-slate-400 font-mono">Matricule : {miner.matricule}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-3xl font-black text-slate-900">{toFixedFr(miner.avgYield, 2)} <span className="text-xs font-bold text-slate-500 uppercase">m/v</span></p>
                      <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">{toFixedFr(miner.totalMeterage, 0)} m forés ({miner.totalRounds} volées) • barre {barLabel(personnelBar)}</p>
                    </div>
                    <div className="pt-1">
                      {miner.trend === 'up' ? (
                        <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-[9px] font-black uppercase inline-flex items-center gap-1"><TrendingUp className="w-3 h-3" /> PROGRESSION</span>
                      ) : miner.trend === 'down' ? (
                        <span className="bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded text-[9px] font-black uppercase animate-pulse inline-flex items-center gap-1"><TrendingDown className="w-3 h-3" /> DÉCROCHAGE</span>
                      ) : (
                        <span className="bg-slate-50 text-slate-600 border border-slate-200 px-2 py-0.5 rounded text-[9px] font-black uppercase">→ STABLE</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-[#0f172a] text-white text-[10px] font-black uppercase tracking-wider">
                    <tr>
                      <th className="p-3 text-center border-r border-slate-700/50">#</th>
                      <th className="p-3 border-r border-slate-700/50">Mineur</th>
                      <th className="p-3 border-r border-slate-700/50 text-center">Matricule</th>
                      <th className="p-3 border-r border-slate-700/50 text-center">Moy. m/v ({barLabel(personnelBar)})</th>
                      <th className="p-3 border-r border-slate-700/50 text-center">Métrage Total</th>
                      <th className="p-3 border-r border-slate-700/50 text-center">Volées</th>
                      <th className="p-3 border-r border-slate-700/50 text-center">ANFO Total (kg)</th>
                      <th className="p-3 border-r border-slate-700/50 text-center">Tendance</th>
                      <th className="p-3 text-center">Niveau</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-xs">
                    {sortedMiners.map((miner, idx) => {
                      let kpiBadge = null;
                      const minerYieldLevel = classifyYield(miner.avgYield, personnelBar);
                      if (minerYieldLevel === 'performant') {
                        kpiBadge = <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-[9px] font-black uppercase">PERFORMANT</span>;
                      } else if (minerYieldLevel === 'faible') {
                        kpiBadge = <span className="bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded text-[9px] font-black uppercase">FAIBLE</span>;
                      } else {
                        kpiBadge = <span className="bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded text-[9px] font-black uppercase">ACCEPTABLE</span>;
                      }

                      let trendCell = <span className="text-slate-400 font-bold">→</span>;
                      if (miner.trend === 'up') {
                        const percent = miner.avgYield > 0 ? Math.abs(((miner.last3DaysYield - miner.avgYield) / miner.avgYield) * 100).toFixed(0) : '0';
                        trendCell = <span className="text-emerald-600 font-black inline-flex items-center gap-1"><TrendingUp className="w-3 h-3" />+{percent}%</span>;
                      } else if (miner.trend === 'down') {
                        const percent = miner.avgYield > 0 ? Math.abs(((miner.last3DaysYield - miner.avgYield) / miner.avgYield) * 100).toFixed(0) : '0';
                        trendCell = <span className="text-rose-600 font-black animate-pulse inline-flex items-center gap-1"><TrendingDown className="w-3 h-3" />-{percent}%</span>;
                      }

                      return (
                        <tr key={miner.matricule} className="hover:bg-slate-50 transition-colors">
                          <td className="p-3 text-center font-bold text-slate-400 border-r border-gray-100">{idx + 1}</td>
                          <td className="p-3 font-bold text-slate-800 border-r border-gray-100 uppercase">{miner.name}</td>
                          <td className="p-3 text-center font-mono text-slate-500 border-r border-gray-100">{miner.matricule}</td>
                          <td className="p-3 text-center font-black text-slate-900 border-r border-gray-100">{toFixedFr(miner.avgYield, 2)}</td>
                          <td className="p-3 text-center font-mono text-slate-600 font-bold border-r border-gray-100">{toFixedFr(miner.totalMeterage, 1)} m</td>
                          <td className="p-3 text-center font-mono text-slate-600 border-r border-gray-100">{miner.totalRounds}</td>
                          <td className="p-3 text-center font-mono text-slate-600 border-r border-gray-100">{toFixedFr(miner.totalAnfo, 0)}</td>
                          <td className="p-3 text-center font-bold border-r border-gray-100">{trendCell}</td>
                          <td className="p-3 text-center">{kpiBadge}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {downMiners.length > 0 && (
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 space-y-3">
                <h4 className="text-rose-800 text-xs font-black uppercase tracking-wider flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 inline-block mr-1.5 align-[-3px]" />Mineurs en décrochage (barre {barLabel(personnelBar)})
                </h4>
                <p className="text-[11px] font-semibold text-rose-700 -mt-1">
                  Rendement des 3 derniers registres scellés inférieur de plus de 10% à la moyenne de la période.
                </p>
                <div className="space-y-2">
                  {downMiners.map(miner => {
                    const diffPercent = miner.avgYield > 0 
                      ? Math.abs(((miner.last3DaysYield - miner.avgYield) / miner.avgYield) * 100).toFixed(0) 
                      : '0';
                    return (
                      <div key={miner.matricule} className="flex flex-col sm:flex-row sm:items-center justify-between p-3 bg-white border border-rose-100 rounded-xl text-rose-950 font-bold text-xs gap-2">
                        <div>
                          <span className="uppercase font-black text-rose-900">{miner.name}</span> (Matricule: <span className="font-mono">{miner.matricule}</span>)
                        </div>
                        <div className="text-right font-bold text-[11px]">
                          Rendement des 3 derniers registres : <span className="text-rose-600 font-black">{toFixedFr(miner.last3DaysYield, 2)} m/v</span> (baisse de <span className="text-rose-600 font-black animate-pulse">{diffPercent}%</span> par rapport à la moyenne de <span className="font-black text-slate-700">{toFixedFr(miner.avgYield, 2)} m/v</span>)
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : activeTab === 'secteurs' ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {sectorCards.sectors.map(sector => {
                const isBest = sector.name === sectorCards.best;
                const rate = sector.metSuccessRate;
                const tone = toneOf(rate);
                const cardBg = tone === 'ok'
                  ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
                  : tone === 'warn'
                    ? 'bg-amber-50 border-amber-400 text-amber-950'
                    : tone === 'bad'
                      ? 'bg-rose-50 border-rose-500 text-rose-950'
                      : 'bg-slate-50 border-slate-300 text-slate-800';

                let secColor = '#1a5276';
                if (sector.name === 'Imiter 2') secColor = '#16a34a';
                if (sector.name === 'Imiter Est') secColor = '#d97706';

                const bure = sectorCards.bure;
                const showBure = sector.name === 'Imiter Est' && (bure.realMet > 0 || bure.planMet > 0);

                return (
                  <div key={sector.name} className={`relative border-2 ${cardBg} rounded-2xl p-6 flex flex-col space-y-4 shadow-sm`}>
                    {isBest && (
                      <span className="absolute top-3 right-3 bg-[#ffd700] text-slate-950 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded shadow-xs">
                        <Star className="w-3 h-3 inline-block mr-1.5 align-[-3px]" />MEILLEUR SECTEUR
                      </span>
                    )}
                    <div className="space-y-1">
                      <h4 className="font-black uppercase text-xs tracking-wider text-slate-500">{sector.name}{sector.name === 'Imiter Est' ? ' (Bure inclus)' : ''}</h4>
                      <p className={`${rate === null ? 'text-xl' : 'text-3xl'} font-black`}>{rateText(rate, 1)}</p>
                    </div>
                    <div className="w-full bg-gray-200/50 h-2 rounded-full overflow-hidden">
                      <div className="h-full" style={{ width: `${Math.min(rate ?? 0, 100)}%`, backgroundColor: secColor }} />
                    </div>
                    <div className="space-y-1.5 text-xs font-bold text-slate-700">
                      <div className="flex items-center gap-2">
                        <Ruler className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>{toFixedFr(sector.realMet, 1)} m forés{sector.planMet > 0 ? ` sur ${toFixedFr(sector.planMet, 1)} m prévus` : ''}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <RefreshCw className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>{fmtNum(sector.realRounds, 0)} volée{sector.realRounds > 1 ? 's' : ''}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Bomb className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>{fmtNum(sector.anfo, 0)} kg ANFO</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Layers className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>{sector.galleries} galerie{sector.galleries > 1 ? 's' : ''} active{sector.galleries > 1 ? 's' : ''}</span>
                      </div>
                      {showBure && (
                        <div className="pt-1.5 mt-1 border-t border-black/10 text-[11px] font-semibold text-slate-600">
                          dont Bure Imiter Est : {toFixedFr(bure.realMet, 1)} m forés sur {toFixedFr(bure.planMet, 1)} m prévus ({rateText(bure.metSuccessRate, 0)})
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-4">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                <Layers className="w-4 h-4 inline-block mr-1.5 align-[-3px]" />Performance par Poste (moyenne par jour scellé)
              </h3>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={postStatsCalculated} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <XAxis 
                        dataKey="name" 
                        tick={{ fill: '#64748b', fontSize: 10, fontWeight: 'bold' }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={false}
                      />
                      <YAxis 
                        tick={{ fill: '#64748b', fontSize: 10, fontWeight: 'bold' }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={false}
                      />
                      <Tooltip formatter={chartTooltipFormatter} 
                        contentStyle={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0', borderRadius: '12px' }}
                        labelStyle={{ fontWeight: 'black', color: '#1e293b', fontSize: '11px' }}
                        itemStyle={{ fontWeight: 'bold', fontSize: '11px' }}
                      />
                      <Legend 
                        verticalAlign="bottom" 
                        height={36} 
                        wrapperStyle={{ fontSize: '10px', fontWeight: 'bold', textTransform: 'uppercase' }}
                      />
                      <Bar dataKey="avgMeterage" name="Métrage Moyen (m)">
                        {postStatsCalculated.map((entry, idx) => {
                          const colors = ['#1a5276', '#ffd700', '#16a34a'];
                          return <Cell key={`cell-m-${idx}`} fill={colors[idx]} />;
                        })}
                      </Bar>
                      <Bar dataKey="avgWagons" name="Wagons Moyens">
                        {postStatsCalculated.map((entry, idx) => {
                          const colors = ['#1a5276', '#ffd700', '#16a34a'];
                          return <Cell key={`cell-w-${idx}`} fill={colors[idx]} fillOpacity={0.6} />;
                        })}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex flex-col justify-center">
                  <div className="border border-gray-100 rounded-2xl overflow-hidden">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-[#0f172a] text-white text-[9px] font-black uppercase tracking-wider">
                        <tr>
                          <th className="p-2 border-r border-slate-700/50">Poste</th>
                          <th className="p-2 border-r border-slate-700/50 text-center">Moy. m</th>
                          <th className="p-2 border-r border-slate-700/50 text-center">Moy. wagons</th>
                          <th className="p-2 text-center">Meilleur jour</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 text-[11px]">
                        {postStatsCalculated.map((post) => (
                          <tr key={post.name} className="hover:bg-slate-50 transition-colors">
                            <td className="p-2 font-black text-slate-800 border-r border-gray-100 uppercase">{post.name}</td>
                            <td className="p-2 text-center font-bold text-slate-900 border-r border-gray-100">{toFixedFr(post.avgMeterage, 1)} m</td>
                            <td className="p-2 text-center font-bold text-slate-900 border-r border-gray-100">{toFixedFr(post.avgWagons, 1)} wagons</td>
                            <td className="p-2 text-center font-mono text-slate-500 font-bold">
                              {post.maxDate ? `${post.maxDate.slice(8, 10)}/${post.maxDate.slice(5, 7)}` : '--'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                <Rocket className="w-4 h-4 inline-block mr-1.5 align-[-3px]" />Avancement Cumulé par Galerie (Top 10)
              </h3>
              <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#0f172a] text-white text-[10px] font-black uppercase tracking-wider">
                      <tr>
                        <th className="p-3 text-center border-r border-slate-700/50">Rang</th>
                        <th className="p-3 border-r border-slate-700/50">Galerie</th>
                        <th className="p-3 border-r border-slate-700/50">Secteur</th>
                        <th className="p-3 border-r border-slate-700/50 text-center">Mètres Cumulés</th>
                        <th className="p-3 border-r border-slate-700/50 text-center">Volées</th>
                        <th className="p-3 text-center">Part du 1er</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-xs">
                      {chantierStats.map((item, idx) => {
                        const maxVal = Math.max(...chantierStats.map(c => c.totalMeterage), 1);
                        const pct = (item.totalMeterage / maxVal) * 100;
                        
                        let barColor = 'bg-[#1a5276]';
                        if (item.sector === 'Imiter 2') barColor = 'bg-[#16a34a]';
                        if (item.sector === 'Imiter Est') barColor = 'bg-[#d97706]';

                        return (
                          <tr key={item.chantierId} className="hover:bg-slate-50 transition-colors">
                            <td className="p-3 text-center font-bold text-slate-400 border-r border-gray-100">{idx + 1}</td>
                            <td className="p-3 font-bold text-slate-800 border-r border-gray-100 uppercase">{item.name}</td>
                            <td className="p-3 font-bold text-slate-600 border-r border-gray-100">{item.sector}</td>
                            <td className="p-3 text-center font-black text-slate-900 border-r border-gray-100">{toFixedFr(item.totalMeterage, 1)} m</td>
                            <td className="p-3 text-center font-mono text-slate-600 border-r border-gray-100">{item.totalRounds}</td>
                            <td className="p-3">
                              <div className="w-full bg-gray-200 h-2 rounded-full overflow-hidden max-w-xs mx-auto">
                                <div 
                                  className={`h-full ${barColor}`} 
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        ) : activeTab === 'equipements' ? (() => {
          const engineStats: Record<string, {
            code: string;
            totalVolumeReel: number;
            totalVolumePlanifie: number;
            activeDays: number;
            avgVolumePerDay: number;
            tauxRealisation: number | null;
            totalGodetsReel: number;
            totalGodetsPlan: number;
            maintenanceHours: number;
            bySector: Record<string, { reel: number; plan: number }>;
            byPoste: Record<string, { reel: number; plan: number }>;
          }> = {};

          const sectorTotals: Record<string, { reel: number; plan: number }> = {
            'Imiter 1': { reel: 0, plan: 0 },
            'Imiter 2': { reel: 0, plan: 0 },
            'Imiter Est': { reel: 0, plan: 0 },
          };

          const posteTotals: Record<string, { reel: number; plan: number }> = {
            'Poste 1': { reel: 0, plan: 0 },
            'Poste 2': { reel: 0, plan: 0 },
            'Poste 3': { reel: 0, plan: 0 },
          };

          filteredProduction.forEach(doc => {
            const postes = doc.postes || {};
            const enginesSeenToday = new Set<string>();

            const pMap: Record<string, string> = {
              poste1: 'Poste 1',
              poste2: 'Poste 2',
              poste3: 'Poste 3',
            };

            ['poste1', 'poste2', 'poste3'].forEach(pKey => {
              const pData = postes[pKey] || {};
              const deblayage = pData.deblayage || [];
              const maintenance = pData.maintenance || [];
              const posteLabel = pMap[pKey] || pKey;

              deblayage.forEach((r: any) => {
                const reel = r.reel || r;
                const plan = r.plan || {};
                if (!reel && !plan) return;
                const rawKey = reel?.engineCode || reel?.engineId || plan?.engineCode || plan?.engineId || '';
                const key = rawKey.trim();
                if (!key || key.toLowerCase() === 'inconnu') return;

                if (!engineStats[key]) {
                  engineStats[key] = {
                    code: key,
                    totalVolumeReel: 0,
                    totalVolumePlanifie: 0,
                    activeDays: 0,
                    avgVolumePerDay: 0,
                    tauxRealisation: 0,
                    totalGodetsReel: 0,
                    totalGodetsPlan: 0,
                    maintenanceHours: 0,
                    bySector: {},
                    byPoste: {},
                  };
                }

                const vReel = Number(reel?.volumeEstimated || 0);
                const vPlan = Number(plan?.volumeEstimated || 0);
                const gReel = Number(reel?.godets || 0);
                const gPlan = Number(plan?.godets || 0);

                engineStats[key].totalVolumeReel += vReel;
                engineStats[key].totalVolumePlanifie += vPlan;
                engineStats[key].totalGodetsReel += gReel;
                engineStats[key].totalGodetsPlan += gPlan;

                // Secteur du chantier (le Bure Imiter Est est dans Imiter Est) — jamais deviné à partir d'un identifiant
                const normSec = normalizeSectorName(recordSectorOf(r, chantiers));
                const sec = normSec === null ? 'Non renseigné' : normSec === 'Bure' ? 'Imiter Est' : normSec;

                if (!engineStats[key].bySector[sec]) {
                  engineStats[key].bySector[sec] = { reel: 0, plan: 0 };
                }
                engineStats[key].bySector[sec].reel += vReel;
                engineStats[key].bySector[sec].plan += vPlan;

                if (!sectorTotals[sec]) {
                  sectorTotals[sec] = { reel: 0, plan: 0 };
                }
                sectorTotals[sec].reel += vReel;
                sectorTotals[sec].plan += vPlan;

                // Poste breakdown
                if (!engineStats[key].byPoste[posteLabel]) {
                  engineStats[key].byPoste[posteLabel] = { reel: 0, plan: 0 };
                }
                engineStats[key].byPoste[posteLabel].reel += vReel;
                engineStats[key].byPoste[posteLabel].plan += vPlan;

                posteTotals[posteLabel].reel += vReel;
                posteTotals[posteLabel].plan += vPlan;

                if ((vReel > 0 || gReel > 0) && !enginesSeenToday.has(key)) {
                  enginesSeenToday.add(key);
                  engineStats[key].activeDays++;
                }
              });

              // Maintenance tracking (hoursSpent)
              maintenance.forEach((m: any) => {
                const row = m.reel || m;
                if (!row) return;
                const mKey = (row.engineCode || row.engineId || '').trim();
                if (!mKey || mKey.toLowerCase() === 'inconnu') return;
                if (!engineStats[mKey]) {
                  engineStats[mKey] = {
                    code: mKey,
                    totalVolumeReel: 0,
                    totalVolumePlanifie: 0,
                    activeDays: 0,
                    avgVolumePerDay: 0,
                    tauxRealisation: 0,
                    totalGodetsReel: 0,
                    totalGodetsPlan: 0,
                    maintenanceHours: 0,
                    bySector: {},
                    byPoste: {},
                  };
                }
                engineStats[mKey].maintenanceHours += Number(row.hoursSpent || 0);
              });
            });
          });

          Object.values(engineStats).forEach(e => {
            e.avgVolumePerDay = e.activeDays > 0 ? e.totalVolumeReel / e.activeDays : 0;
            // Rien de planifié : « sans prévu » (jamais un faux 100 %)
            e.tauxRealisation = rateOf(e.totalVolumeReel, e.totalVolumePlanifie);
          });

          const sortedEngines = Object.values(engineStats).sort((a, b) => b.totalVolumeReel - a.totalVolumeReel);
          const bestEngineCode = sortedEngines.length > 0 && sortedEngines[0].totalVolumeReel > 0 ? sortedEngines[0].code : '';

          const totalGlobalReel = sortedEngines.reduce((s, e) => s + e.totalVolumeReel, 0);
          const totalGlobalPlan = sortedEngines.reduce((s, e) => s + e.totalVolumePlanifie, 0);
          const globalEcart = totalGlobalReel - totalGlobalPlan;
          const globalTaux = rateOf(totalGlobalReel, totalGlobalPlan);

          const engineComparisonChartData = sortedEngines.map(e => ({
            name: e.code,
            reel: Math.round(e.totalVolumeReel * 10) / 10,
            plan: Math.round(e.totalVolumePlanifie * 10) / 10,
            ecart: Math.round((e.totalVolumeReel - e.totalVolumePlanifie) * 10) / 10,
          }));

          const sortedDates = [...filteredHistory].sort((a, b) => a.date.localeCompare(b.date));
          const dailyChartData = sortedDates.map(h => {
            const prodDoc = filteredProduction.find(d => dateOfDoc(d) === h.date);
            const dataPoint: Record<string, any> = {
              date: h.date,
              formattedDate: frDayMonth(h.date),
              totalJourReel: 0,
              totalJourPlan: 0,
            };

            sortedEngines.forEach(e => {
              dataPoint[e.code] = 0;
            });

            if (prodDoc) {
              const postes = prodDoc.postes || {};
              ['poste1', 'poste2', 'poste3'].forEach(pKey => {
                const deblayage = postes[pKey]?.deblayage || [];
                deblayage.forEach((r: any) => {
                  const reel = r.reel || r;
                  const plan = r.plan || {};
                  const rawK = (reel?.engineCode || reel?.engineId || plan?.engineCode || plan?.engineId || '').trim();
                  if (!rawK || rawK.toLowerCase() === 'inconnu') return;
                  const vReel = Number(reel?.volumeEstimated || 0);
                  const vPlan = Number(plan?.volumeEstimated || 0);
                  if (dataPoint[rawK] !== undefined) {
                    dataPoint[rawK] += vReel;
                  }
                  dataPoint.totalJourReel += vReel;
                  dataPoint.totalJourPlan += vPlan;
                });
              });
            }

            return dataPoint;
          });

          const engineColors = ['#0284c7', '#16a34a', '#d97706', '#9333ea', '#ec4899', '#06b6d4', '#f43f5e', '#14b8a6'];

          if (sortedEngines.length === 0) {
            return (
              <div className="bg-white p-12 text-center rounded-2xl border border-gray-200 shadow-sm space-y-3">
                <Truck className="w-10 h-10 mx-auto text-slate-300" />
                <h4 className="text-base font-black text-slate-800">Aucune donnée d'équipement sur la période</h4>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Les données de déblayage et marinage saisies dans le Registre Journalier (LHD, godets, volume estimé) s'afficheront automatiquement ici.
                </p>
              </div>
            );
          }

          return (
            <div className="space-y-6">
              {/* TOP KPI CARDS */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Vol. Réel Déblayé</span>
                  <div className="mt-1">
                    <p className="text-2xl font-black text-slate-900 font-mono">
                      {totalGlobalReel.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} <span className="text-xs font-bold text-slate-500">m³</span>
                    </p>
                    <p className="text-[10px] text-slate-400 font-semibold mt-0.5">Marinage effectif</p>
                  </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Vol. Planifié</span>
                  <div className="mt-1">
                    <p className="text-2xl font-black text-slate-700 font-mono">
                      {totalGlobalPlan.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} <span className="text-xs font-bold text-slate-500">m³</span>
                    </p>
                    <p className="text-[10px] text-slate-400 font-semibold mt-0.5">Objectif période</p>
                  </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Écart Cumulé</span>
                  <div className="mt-1">
                    <p className={`text-2xl font-black font-mono ${globalEcart >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {globalEcart >= 0 ? '+' : ''}{globalEcart.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} <span className="text-xs font-bold text-slate-500">m³</span>
                    </p>
                    <p className="text-[10px] text-slate-400 font-semibold mt-0.5">Réel vs planifié</p>
                  </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Taux de Réalisation</span>
                  <div className="mt-1">
                    <p className={`text-2xl font-black font-mono ${TONE_TEXT[toneOf(globalTaux)]}`}>
                      {rateText(globalTaux)}
                    </p>
                    <p className="text-[10px] text-slate-400 font-semibold mt-0.5">Performance globale</p>
                  </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs col-span-2 md:col-span-1 flex flex-col justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 inline-flex items-center gap-1"><Trophy className="w-3 h-3" /> Premier LHD</span>
                  <div className="mt-1">
                    <p className="text-2xl font-black text-[#1a5276] truncate">
                      {bestEngineCode || '—'}
                    </p>
                    <p className="text-[10px] text-slate-500 font-bold truncate">
                      {sortedEngines[0] ? `${toFixedFr(sortedEngines[0].totalVolumeReel, 1)} m³ déblayés` : 'Aucun volume'}
                    </p>
                  </div>
                </div>
              </div>

              {/* ENGINE PERFORMANCE CARDS */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-2">
                    <Truck className="w-4 h-4" /> Parc Équipements LHD — Volume Réel vs Planifié
                  </h3>
                  <span className="text-[10px] font-bold text-slate-500 uppercase">
                    {sortedEngines.filter(e => e.activeDays > 0 || e.totalVolumeReel > 0).length} engin(s) en service
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {sortedEngines.map((engine, idx) => {
                    const isLeader = idx === 0 && engine.totalVolumeReel > 0;
                    const ecart = engine.totalVolumeReel - engine.totalVolumePlanifie;
                    const tx = engine.tauxRealisation;

                    const tone = toneOf(tx);
                    const statusBorder = tone === 'ok' ? 'border-emerald-300' : tone === 'warn' ? 'border-amber-300' : tone === 'bad' ? 'border-rose-300' : 'border-slate-200';
                    const progressBg = tone === 'ok' ? 'bg-emerald-500' : tone === 'warn' ? 'bg-amber-500' : tone === 'bad' ? 'bg-rose-500' : 'bg-slate-400';
                    const badgeBg = TONE_BADGE[tone];

                    return (
                      <div
                        key={engine.code}
                        className={`relative bg-white border-2 ${statusBorder} rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-4 transition-all hover:shadow-md`}
                      >
                        <div className="flex items-start justify-between">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-black text-slate-400 font-mono">#{idx + 1}</span>
                              <h4 className="font-black text-base uppercase tracking-wider text-slate-900">{engine.code}</h4>
                            </div>
                            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mt-0.5">
                              {engine.activeDays} jour{engine.activeDays > 1 ? 's' : ''} actif{engine.activeDays > 1 ? 's' : ''}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            {isLeader && (
                              <span className="bg-[#ffd700] text-slate-950 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded shadow-xs">
                                <Trophy className="w-3 h-3 inline-block mr-1.5 align-[-3px]" />LEADER
                              </span>
                            )}
                            <span className={`text-[10px] font-black px-2 py-0.5 rounded ${badgeBg}`}>
                              {rateText(tx)}
                            </span>
                          </div>
                        </div>

                        {/* Large Real Volume */}
                        <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                          <div className="flex items-baseline justify-between">
                            <span className="text-[10px] font-bold text-slate-500 uppercase">Volume Réel</span>
                            <span className="text-2xl font-black text-slate-900 font-mono">
                              {toFixedFr(engine.totalVolumeReel, 1)} <span className="text-xs font-bold text-slate-500">m³</span>
                            </span>
                          </div>
                          {/* Progress bar */}
                          <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden mt-2">
                            <div
                              className={`h-full ${progressBg} transition-all duration-500`}
                              style={{ width: `${Math.min(tx ?? 0, 100)}%` }}
                            />
                          </div>
                          <div className="flex justify-between items-center text-[10px] font-bold text-slate-500 mt-1.5 font-mono">
                            <span>Plan : {toFixedFr(engine.totalVolumePlanifie, 1)} m³</span>
                            <span className={ecart >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                              Écart : {ecart >= 0 ? '+' : ''}{toFixedFr(ecart, 1)} m³
                            </span>
                          </div>
                        </div>

                        {/* Statistics Grid */}
                        <div className="grid grid-cols-2 gap-2 text-[11px] font-bold text-slate-600 border-t border-slate-100 pt-3">
                          <div className="flex flex-col">
                            <span className="text-[10px] text-slate-400 font-medium">Moyenne / j actif</span>
                            <span className="font-mono text-slate-800">{toFixedFr(engine.avgVolumePerDay, 1)} m³/j</span>
                          </div>
                          <div className="flex flex-col">
                            <span className="text-[10px] text-slate-400 font-medium">Godets réels</span>
                            <span className="font-mono text-slate-800">{engine.totalGodetsReel} u</span>
                          </div>
                          <div className="flex flex-col">
                            <span className="text-[10px] text-slate-400 font-medium">Maintenance saisie</span>
                            <span className="font-mono text-slate-800">{toFixedFr(engine.maintenanceHours, 1)} h</span>
                          </div>
                          <div className="flex flex-col">
                            <span className="text-[10px] text-slate-400 font-medium">Secteurs actifs</span>
                            <span className="truncate text-slate-800">
                              {Object.keys(engine.bySector).filter(s => engine.bySector[s].reel > 0).join(', ') || '—'}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* CHARTS SECTION */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Chart 1: Real vs Planned by Engine */}
                <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                      <Layers className="w-4 h-4 inline-block mr-1.5 align-[-3px]" />Volume Réel vs Planifié par Engin (m³)
                    </h3>
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Comparatif matériel</span>
                  </div>
                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={engineComparisonChartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                        <XAxis
                          dataKey="name"
                          tick={{ fill: '#64748b', fontSize: 10, fontWeight: 'bold' }}
                          axisLine={{ stroke: '#cbd5e1' }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: '#64748b', fontSize: 10, fontWeight: 'bold' }}
                          axisLine={{ stroke: '#cbd5e1' }}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0', borderRadius: '12px', fontSize: '11px', fontWeight: 'bold' }}
                          labelStyle={{ fontWeight: 'black', color: '#0f172a' }}
                          formatter={(value: any, name: string) => [
                            `${fmtNum(value, 1)} m³`,
                            name === 'reel' ? 'Volume Réel' : name === 'plan' ? 'Volume Planifié' : name
                          ]}
                        />
                        <Legend
                          verticalAlign="bottom"
                          height={30}
                          wrapperStyle={{ fontSize: '10px', fontWeight: 'bold', textTransform: 'uppercase' }}
                          formatter={(value) => value === 'reel' ? 'Volume Réel' : 'Volume Planifié'}
                        />
                        <Bar dataKey="plan" name="plan" fill="#94a3b8" radius={[4, 4, 0, 0]} maxBarSize={32} />
                        <Bar dataKey="reel" name="reel" fill="#0284c7" radius={[4, 4, 0, 0]} maxBarSize={32} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Chart 2: Daily Evolution */}
                <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                      <TrendingUp className="w-4 h-4 inline-block mr-1.5 align-[-3px]" />Évolution Journalière du Déblayage LHD (m³)
                    </h3>
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Chronologie</span>
                  </div>
                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={dailyChartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                        <XAxis
                          dataKey="formattedDate"
                          tick={{ fill: '#64748b', fontSize: 10, fontWeight: 'bold' }}
                          axisLine={{ stroke: '#cbd5e1' }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: '#64748b', fontSize: 10, fontWeight: 'bold' }}
                          axisLine={{ stroke: '#cbd5e1' }}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0', borderRadius: '12px' }}
                          labelStyle={{ fontWeight: 'black', color: '#1e293b', fontSize: '11px' }}
                          itemStyle={{ fontWeight: 'bold', fontSize: '11px' }}
                          formatter={(value: any, name: string) => [
                            `${fmtNum(value, 1)} m³`,
                            name === 'totalJourReel' ? 'Total Réel Jour' : name
                          ]}
                        />
                        <Legend
                          verticalAlign="bottom"
                          height={30}
                          wrapperStyle={{ fontSize: '10px', fontWeight: 'bold', textTransform: 'uppercase' }}
                          formatter={(value) => value === 'totalJourReel' ? 'Total Déblayé' : value}
                        />
                        <Bar dataKey="totalJourReel" name="totalJourReel" fill="#e2e8f0" radius={[4, 4, 0, 0]} maxBarSize={24} />
                        {sortedEngines.slice(0, 4).map((engine, idx) => {
                          const color = engineColors[idx % engineColors.length];
                          return (
                            <Line
                              key={engine.code}
                              type="monotone"
                              dataKey={engine.code}
                              name={engine.code}
                              stroke={color}
                              strokeWidth={2.5}
                              dot={{ r: 3, strokeWidth: 1 }}
                              activeDot={{ r: 5 }}
                            />
                          );
                        })}
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* DETAILED RANKING TABLE */}
              <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden space-y-0">
                <div className="p-4 bg-slate-50 border-b border-gray-200 flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-2">
                    <ClipboardList className="w-4 h-4" /> Synthèse Détaillée et Classement par Volume
                  </h3>
                  <span className="text-[10px] font-bold text-slate-500 uppercase">
                    Données issues du Registre Journalier
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#0f172a] text-white text-[10px] font-black uppercase tracking-wider">
                      <tr>
                        <th className="p-3 border-r border-slate-700/50 text-center w-12">Rang</th>
                        <th className="p-3 border-r border-slate-700/50">Équipement</th>
                        <th className="p-3 border-r border-slate-700/50 text-center">Jours Actifs</th>
                        <th className="p-3 border-r border-slate-700/50 text-right">Vol. Planifié</th>
                        <th className="p-3 border-r border-slate-700/50 text-right">Vol. Réel</th>
                        <th className="p-3 border-r border-slate-700/50 text-right">Écart</th>
                        <th className="p-3 border-r border-slate-700/50 text-center">Taux Réal.</th>
                        <th className="p-3 border-r border-slate-700/50 text-right">Rendement/j</th>
                        <th className="p-3 border-r border-slate-700/50 text-center">Maint. Réelle</th>
                        <th className="p-3 text-left">Répartition Secteur</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-xs">
                      {sortedEngines.map((engine, idx) => {
                        const ecart = engine.totalVolumeReel - engine.totalVolumePlanifie;
                        const tx = engine.tauxRealisation;
                        return (
                          <tr key={engine.code} className="hover:bg-slate-50 transition-colors">
                            <td className="p-3 font-mono font-bold text-center text-slate-500 border-r border-gray-100">
                              #{idx + 1}
                            </td>
                            <td className="p-3 font-black text-slate-900 border-r border-gray-100 uppercase">
                              <div className="flex items-center gap-1.5">
                                <span>{engine.code}</span>
                                {idx === 0 && engine.totalVolumeReel > 0 && (
                                  <span className="text-[9px] bg-[#ffd700] text-slate-950 font-black px-1.5 py-0.2 rounded">TOP</span>
                                )}
                              </div>
                            </td>
                            <td className="p-3 text-center font-mono font-bold text-slate-600 border-r border-gray-100">
                              {engine.activeDays}
                            </td>
                            <td className="p-3 text-right font-mono font-bold text-slate-600 border-r border-gray-100">
                              {toFixedFr(engine.totalVolumePlanifie, 1)} m³
                            </td>
                            <td className="p-3 text-right font-mono font-black text-slate-900 border-r border-gray-100">
                              {toFixedFr(engine.totalVolumeReel, 1)} m³
                            </td>
                            <td className="p-3 text-right font-mono font-black border-r border-gray-100">
                              <span className={ecart >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                                {ecart >= 0 ? '+' : ''}{toFixedFr(ecart, 1)} m³
                              </span>
                            </td>
                            <td className="p-3 text-center border-r border-gray-100">
                              <span className={`inline-block font-mono font-bold text-[11px] px-2 py-0.5 rounded ${TONE_BADGE[toneOf(tx)]}`}>
                                {rateText(tx)}
                              </span>
                            </td>
                            <td className="p-3 text-right font-mono font-bold text-slate-700 border-r border-gray-100">
                              {toFixedFr(engine.avgVolumePerDay, 1)} m³/j
                            </td>
                            <td className="p-3 text-center font-mono font-bold text-slate-600 border-r border-gray-100">
                              {engine.maintenanceHours > 0 ? `${toFixedFr(engine.maintenanceHours, 1)} h` : '—'}
                            </td>
                            <td className="p-3 text-slate-600 text-[11px]">
                              {Object.entries(engine.bySector)
                                .filter(([, s]) => s.reel > 0)
                                .map(([sName, s]) => `${sName} (${toFixedFr(s.reel, 0)}m³)`)
                                .join(', ') || '—'}
                            </td>
                          </tr>
                        );
                      })}
                      {/* Total row */}
                      <tr className="bg-slate-100 font-black text-slate-900 text-xs">
                        <td colSpan={3} className="p-3 text-right uppercase border-r border-gray-200">
                          Total Flotte LHD :
                        </td>
                        <td className="p-3 text-right font-mono border-r border-gray-200">
                          {toFixedFr(totalGlobalPlan, 1)} m³
                        </td>
                        <td className="p-3 text-right font-mono border-r border-gray-200 text-slate-950 font-black">
                          {toFixedFr(totalGlobalReel, 1)} m³
                        </td>
                        <td className={`p-3 text-right font-mono border-r border-gray-200 ${globalEcart >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {globalEcart >= 0 ? '+' : ''}{toFixedFr(globalEcart, 1)} m³
                        </td>
                        <td className="p-3 text-center font-mono border-r border-gray-200">
                          {rateText(globalTaux)}
                        </td>
                        <td colSpan={3} className="p-3 text-slate-500 font-semibold text-[11px]">
                          Écart global sur la période sélectionnée
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* BREAKDOWN SECTORS & POSTES */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Sector Breakdown */}
                <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
                  <div className="p-3.5 bg-slate-50 border-b border-gray-200 flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                      <MapPin className="w-4 h-4" /> Déblayage par Secteur
                    </h4>
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Volume m³</span>
                  </div>
                  <div className="p-4 space-y-3">
                    {Object.entries(sectorTotals).map(([secName, secVal]) => {
                      const secEcart = secVal.reel - secVal.plan;
                      const secTx = rateOf(secVal.reel, secVal.plan);
                      const pctOfTotal = totalGlobalReel > 0 ? (secVal.reel / totalGlobalReel) * 100 : 0;
                      return (
                        <div key={secName} className="space-y-1.5 p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                          <div className="flex justify-between items-center text-xs">
                            <span className="font-black text-slate-800">{secName}</span>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-black text-slate-900">{toFixedFr(secVal.reel, 1)} m³</span>
                              <span className="text-[10px] font-bold text-slate-500">({toFixedFr(pctOfTotal, 0)}%)</span>
                            </div>
                          </div>
                          <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                            <div className="bg-[#1a5276] h-full" style={{ width: `${Math.min(pctOfTotal, 100)}%` }} />
                          </div>
                          <div className="flex justify-between items-center text-[10px] font-bold text-slate-500 font-mono">
                            <span>Plan : {toFixedFr(secVal.plan, 1)} m³</span>
                            <span className={secEcart >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                              Écart : {secEcart >= 0 ? '+' : ''}{toFixedFr(secEcart, 1)} m³ ({rateText(secTx, 0)})
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Poste Breakdown */}
                <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
                  <div className="p-3.5 bg-slate-50 border-b border-gray-200 flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                      <span>⏰</span> Déblayage par Poste
                    </h4>
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Volume m³</span>
                  </div>
                  <div className="p-4 space-y-3">
                    {Object.entries(posteTotals).map(([pName, pVal]) => {
                      const pEcart = pVal.reel - pVal.plan;
                      const pTx = rateOf(pVal.reel, pVal.plan);
                      const pctOfTotal = totalGlobalReel > 0 ? (pVal.reel / totalGlobalReel) * 100 : 0;
                      return (
                        <div key={pName} className="space-y-1.5 p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                          <div className="flex justify-between items-center text-xs">
                            <span className="font-black text-slate-800">{pName}</span>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-black text-slate-900">{toFixedFr(pVal.reel, 1)} m³</span>
                              <span className="text-[10px] font-bold text-slate-500">({toFixedFr(pctOfTotal, 0)}%)</span>
                            </div>
                          </div>
                          <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                            <div className="bg-sky-600 h-full" style={{ width: `${Math.min(pctOfTotal, 100)}%` }} />
                          </div>
                          <div className="flex justify-between items-center text-[10px] font-bold text-slate-500 font-mono">
                            <span>Plan : {toFixedFr(pVal.plan, 1)} m³</span>
                            <span className={pEcart >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                              Écart : {pEcart >= 0 ? '+' : ''}{toFixedFr(pEcart, 1)} m³ ({rateText(pTx, 0)})
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })() : activeTab === 'explosifs' ? (() => {
          const advance18 = Number(platformSettings?.advance_18m) > 0 ? Number(platformSettings.advance_18m) : 1.7;
          const advance24 = Number(platformSettings?.advance_24m) > 0 ? Number(platformSettings.advance_24m) : 2.3;

          // Gabarit d'une ligne : celui de la ligne, sinon celui du chantier. Inconnu → la ligne n'entre PAS dans la comparaison au théorique
          // (avant : un gabarit inconnu était compté comme 9 m², ce qui faussait les écarts).
          const gabaritOfRow = (r: any, row: any): string | null => {
            const g = Number(row.gallerySize ?? r.plan?.gallerySize);
            if (g === 9) return '9m2';
            if (g === 12) return '12m2';
            const cId = row.chantierId || r.plan?.chantierId;
            const gt = String((cId && chantiers.find(c => c.id === cId)?.galleryType) || '');
            return gt.startsWith('9m2') || gt.startsWith('12m2') ? gt : null;
          };

          const explosifStats = {
            totalAnfo: 0,
            totalTovex: 0,
            totalAmorces: 0,
            totalMeterage: 0,
            totalRounds: 0,
            theoreticalMeterage: 0,
            byMiner: {} as Record<string, {
              code: string;
              name: string;
              anfo: number;
              tovex: number;
              amorces: number;
              meterage: number;
              rounds: number;
              ratioAnfoPerMeter: number;
              ratioAnfoPerRound: number;
              knownRounds: number;
              knownAnfo: number;
              theoAnfo: number;
            }>
          };

          filteredProduction.forEach(doc => {
            POSTES.forEach(pKey => {
              const minage = doc.postes?.[pKey]?.minage || [];

              minage.forEach((r: any) => {
                const row = reelOf(r);
                if (!row) return;

                // Consommation RÉELLE uniquement : jamais de repli sur le prévu.
                const itemAnfo = Number(row.anfo) || 0;
                const itemTovex = Number(row.tovex) || 0;
                const itemAmorces = Number(row.ammorces) || 0;
                const vMet = Number(row.realMeterage) || 0;
                const vRounds = Number(row.realRounds) || 0;

                explosifStats.totalAnfo += itemAnfo;
                explosifStats.totalTovex += itemTovex;
                explosifStats.totalAmorces += itemAmorces;
                explosifStats.totalMeterage += vMet;
                explosifStats.totalRounds += vRounds;

                const bar: '1.8' | '2.4' = normalizeBarType(row.barType || r.plan?.barType) === '2.4m' ? '2.4' : '1.8';
                explosifStats.theoreticalMeterage += vRounds * (bar === '2.4' ? advance24 : advance18);

                const key = (row.minerMatricule || '').trim().toUpperCase() || 'NON RENSEIGNÉ';
                if (!explosifStats.byMiner[key]) {
                  explosifStats.byMiner[key] = {
                    code: key,
                    name: (() => { const e = employees.find(emp => (emp.matricule || '').trim().toUpperCase() === key || (emp.id || '').trim().toUpperCase() === key); return e ? `${e.nom} ${e.prenom}` : (key === 'NON RENSEIGNÉ' ? 'Mineur non renseigné' : key); })(),
                    anfo: 0,
                    tovex: 0,
                    amorces: 0,
                    meterage: 0,
                    rounds: 0,
                    ratioAnfoPerMeter: 0,
                    ratioAnfoPerRound: 0,
                    knownRounds: 0,
                    knownAnfo: 0,
                    theoAnfo: 0
                  };
                }

                const miner = explosifStats.byMiner[key];
                miner.anfo += itemAnfo;
                miner.tovex += itemTovex;
                miner.amorces += itemAmorces;
                miner.meterage += vMet;
                miner.rounds += vRounds;

                const gab = gabaritOfRow(r, row);
                if (gab && vRounds > 0) {
                  miner.knownRounds += vRounds;
                  miner.knownAnfo += itemAnfo;
                  miner.theoAnfo += vRounds * getExplosifsData(gab as any, bar).anfoKgTotal;
                }
              });
            });
          });

          Object.values(explosifStats.byMiner).forEach(miner => {
            miner.ratioAnfoPerMeter = miner.meterage > 0 ? (miner.anfo / miner.meterage) : 0;
            miner.ratioAnfoPerRound = miner.rounds > 0 ? (miner.anfo / miner.rounds) : 0;
          });

          const globalRatioAnfoPerMeter = explosifStats.totalMeterage > 0
            ? explosifStats.totalAnfo / explosifStats.totalMeterage
            : 0;

          const prodByDate = new Map<string, any>(filteredProduction.map(d => [dateOfDoc(d), d]));
          const sortedDates = [...filteredHistory].sort((a, b) => a.date.localeCompare(b.date));
          const chartData = sortedDates.map(h => {
            const prodDoc = prodByDate.get(h.date);
            let dailyAnfo = 0;
            let dailyTovex = 0;
            let dailyMeterage = 0;

            if (prodDoc) {
              POSTES.forEach(pKey => {
                (prodDoc.postes?.[pKey]?.minage || []).forEach((r: any) => {
                  const row = reelOf(r);
                  if (!row) return;
                  dailyAnfo += Number(row.anfo || 0);
                  dailyTovex += Number(row.tovex || 0);
                  dailyMeterage += Number(row.realMeterage || 0);
                });
              });
            }

            return {
              date: h.date,
              formattedDate: frDayMonth(h.date),
              totalAnfo: dailyAnfo,
              totalTovex: dailyTovex,
              ratioAnfoPerMeter: dailyMeterage > 0 ? (dailyAnfo / dailyMeterage) : 0
            };
          });

          // Efficacité de tir = mètres réellement avancés / mètres théoriques des volées tirées (volées × avancement théorique de la barre).
          const globalEfficaciteTir = explosifStats.theoreticalMeterage > 0
            ? (explosifStats.totalMeterage / explosifStats.theoreticalMeterage) * 100
            : 0;

          const globalMeterageRealisationRate = rateOf(totalRealised, totalPlanned);
          const toneFill: Record<Tone, string> = { ok: '#10b981', warn: '#f59e0b', bad: '#ef4444', none: '#94a3b8' };

          const radialData = [
            ...(globalMeterageRealisationRate !== null ? [{
              name: 'Réalisation Métrage',
              value: Math.round(Math.min(100, Math.max(0, globalMeterageRealisationRate))),
              fill: toneFill[toneOf(globalMeterageRealisationRate)]
            }] : []),
            // Pas de seuil validé pour l'efficacité de tir : couleur neutre (aucun vert/rouge inventé)
            {
              name: 'Efficacité de tir',
              value: Math.round(Math.min(100, Math.max(0, globalEfficaciteTir))),
              fill: '#0284c7'
            }
          ];

          const sortedMinersList = Object.values(explosifStats.byMiner).sort((a, b) => b.ratioAnfoPerRound - a.ratioAnfoPerRound);

          return (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-gray-100 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
                  <div>
                    <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider">ANFO Consommé</span>
                    <p className="text-3xl font-black mt-1 text-slate-900">{toFixedFr(explosifStats.totalAnfo, 0)} kg</p>
                  </div>
                </div>
                <div className="bg-white border border-gray-100 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
                  <div>
                    <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Tovex Consommé</span>
                    <p className="text-3xl font-black mt-1 text-slate-900">{toFixedFr(explosifStats.totalTovex, 2)} kg</p>
                  </div>
                </div>
                <div className="bg-white border border-gray-100 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
                  <div>
                    <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Amorces utilisées</span>
                    <p className="text-3xl font-black mt-1 text-slate-900">{fmtNum(explosifStats.totalAmorces, 0)} u.</p>
                  </div>
                </div>
                <div className="bg-white border border-gray-100 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
                  <div>
                    <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Ratio ANFO / Mètre</span>
                    <p className="text-3xl font-black mt-1 text-slate-900">{toFixedFr(globalRatioAnfoPerMeter, 2)} kg/m</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-black uppercase text-slate-500 tracking-wider">Théorique galerie 9m²</span>
                    <p className="text-sm font-bold text-slate-800 mt-1">ANFO théorique par volée</p>
                  </div>
                  <span className="text-lg font-black text-slate-900 bg-white border border-slate-200 px-3 py-1 rounded-xl">
                    {fmtNum(getExplosifsData('9m2', '1.8').anfoKgTotal, 1)} kg (1,8 m) · {fmtNum(getExplosifsData('9m2', '2.4').anfoKgTotal, 1)} kg (2,4 m)
                  </span>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-black uppercase text-slate-500 tracking-wider">Théorique galerie 12m²</span>
                    <p className="text-sm font-bold text-slate-800 mt-1">ANFO théorique par volée</p>
                  </div>
                  <span className="text-lg font-black text-slate-900 bg-white border border-slate-200 px-3 py-1 rounded-xl">
                    {fmtNum(getExplosifsData('12m2', '1.8').anfoKgTotal, 1)} kg (1,8 m) · {fmtNum(getExplosifsData('12m2', '2.4').anfoKgTotal, 1)} kg (2,4 m)
                  </span>
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                  <TrendingUp className="w-4 h-4 inline-block mr-1.5 align-[-3px]" />Consommation d'Explosifs et Ratio Journalier
                </h3>
                <div className="h-[240px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <XAxis 
                        dataKey="formattedDate" 
                        tick={{ fill: '#64748b', fontSize: 10, fontWeight: 'bold' }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={false}
                      />
                      <YAxis 
                        yAxisId="left"
                        tick={{ fill: '#64748b', fontSize: 10, fontWeight: 'bold' }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={false}
                      />
                      <YAxis 
                        yAxisId="right"
                        orientation="right"
                        tick={{ fill: '#64748b', fontSize: 10, fontWeight: 'bold' }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={false}
                      />
                      <Tooltip formatter={chartTooltipFormatter} 
                        contentStyle={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0', borderRadius: '12px' }}
                        labelStyle={{ fontWeight: 'black', color: '#1e293b', fontSize: '11px' }}
                        itemStyle={{ fontWeight: 'bold', fontSize: '11px' }}
                      />
                      <Legend 
                        verticalAlign="bottom" 
                        height={36} 
                        wrapperStyle={{ fontSize: '10px', fontWeight: 'bold', textTransform: 'uppercase' }}
                      />
                      <Bar 
                        yAxisId="left" 
                        dataKey="totalAnfo" 
                        name="ANFO (kg)" 
                        fill="#dc2626" 
                        radius={[4, 4, 0, 0]} 
                      />
                      <Bar 
                        yAxisId="left" 
                        dataKey="totalTovex" 
                        name="Tovex (kg)" 
                        fill="#ea580c" 
                        radius={[4, 4, 0, 0]} 
                      />
                      <Line 
                        yAxisId="right" 
                        type="monotone" 
                        dataKey="ratioAnfoPerMeter" 
                        name="Ratio ANFO/m (kg/m)" 
                        stroke="#ffd700" 
                        strokeWidth={3} 
                        dot={{ r: 4 }} 
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                  <HardHat className="w-4 h-4 inline-block mr-1.5 align-[-3px]" />Ratios de Consommation par Mineur
                </h3>
                <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-[#0f172a] text-white text-[10px] font-black uppercase tracking-wider">
                        <tr>
                          <th className="p-3 border-r border-slate-700/50 text-center w-12">#</th>
                          <th className="p-3 border-r border-slate-700/50">Mineur</th>
                          <th className="p-3 border-r border-slate-700/50 text-center">ANFO total</th>
                          <th className="p-3 border-r border-slate-700/50 text-center">ANFO / volée</th>
                          <th className="p-3 border-r border-slate-700/50 text-center">ANFO / mètre</th>
                          <th className="p-3 border-r border-slate-700/50 text-center">Écart vs théorique</th>
                          <th className="p-3 text-center">Alerte</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 text-xs font-bold">
                        {sortedMinersList.map((miner, idx) => {
                          // Comparaison au théorique : uniquement sur les lignes dont le gabarit est connu
                          const theoreticalAnfo = miner.knownRounds > 0 ? miner.theoAnfo / miner.knownRounds : 0;
                          const realKnown = miner.knownRounds > 0 ? miner.knownAnfo / miner.knownRounds : 0;
                          const diffPct = theoreticalAnfo > 0 ? ((realKnown - theoreticalAnfo) / theoreticalAnfo) * 100 : null;
                          const diffColor = diffPct === null ? 'text-slate-400' : diffPct > 20 ? 'text-rose-600' : diffPct < -20 ? 'text-amber-600' : 'text-emerald-600';

                          let alertBadge = null;
                          if (diffPct === null) {
                            alertBadge = (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-600">
                                GABARIT INCONNU
                              </span>
                            );
                          } else if (diffPct > 20) {
                            alertBadge = (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-rose-100 text-rose-800 animate-pulse">
                                <AlertTriangle className="w-3 h-3 mr-1" />SURCONSOMMATION
                              </span>
                            );
                          } else if (diffPct < -20) {
                            alertBadge = (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-800">
                                <ArrowDown className="w-3 h-3 mr-1" />SOUS-CONSOMMATION
                              </span>
                            );
                          } else {
                            alertBadge = (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800">
                                <CheckCircle2 className="w-3 h-3 mr-1" />NORMAL
                              </span>
                            );
                          }

                          return (
                            <tr key={miner.code} className="hover:bg-slate-50 transition-colors">
                              <td className="p-3 text-center text-slate-400 border-r border-gray-100">{idx + 1}</td>
                              <td className="p-3 border-r border-gray-100 text-slate-800 font-extrabold uppercase">{miner.name}</td>
                              <td className="p-3 text-center border-r border-gray-100 text-slate-700">{fmtNum(miner.anfo, 0)} kg</td>
                              <td className="p-3 text-center border-r border-gray-100 text-slate-900 font-black">{toFixedFr(miner.ratioAnfoPerRound, 1)} kg/v</td>
                              <td className="p-3 text-center border-r border-gray-100 text-slate-700">{toFixedFr(miner.ratioAnfoPerMeter, 1)} kg/m</td>
                              <td className={`p-3 text-center border-r border-gray-100 font-mono font-black ${diffColor}`}>
                                {diffPct === null ? '—' : `${diffPct >= 0 ? '+' : ''}${toFixedFr(diffPct, 1)}%`}
                              </td>
                              <td className="p-3 text-center">{alertBadge}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                <div className="space-y-4">
                  <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Efficacité opérationnelle</span>
                  <h3 className="text-3xl font-black text-slate-900">Efficacité de tir : {toFixedFr(globalEfficaciteTir, 1)}%</h3>
                  <p className="text-xs font-semibold text-slate-500 leading-relaxed">
                    Mètres réellement avancés rapportés au maximum théorique des volées tirées (avancement théorique par volée : {toFixedFr(advance18, 1)} m en barre 1,8 m ; {toFixedFr(advance24, 1)} m en barre 2,4 m, réglage Administration). Les volées ratées sont comprises : plus le taux est proche de 100%, moins il y a de perte à chaque tir.
                  </p>
                  <div className="pt-2 text-xs font-bold text-slate-700 space-y-2">
                    <p>Sur <span className="font-extrabold text-slate-900">{fmtNum(explosifStats.totalRounds, 0)}</span> volées réalisées — <span className="font-extrabold text-slate-900">{toFixedFr(explosifStats.totalMeterage, 1)}</span> mètres</p>
                    <p>Consommation totale : ANFO <span className="font-extrabold text-slate-900">{toFixedFr(explosifStats.totalAnfo, 0)}</span> kg | Tovex <span className="font-extrabold text-slate-900">{toFixedFr(explosifStats.totalTovex, 2)}</span> kg | Amorces <span className="font-extrabold text-slate-900">{fmtNum(explosifStats.totalAmorces, 0)}</span> u.</p>
                  </div>
                </div>
                <div className="h-[240px] w-full flex items-center justify-center">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadialBarChart 
                      cx="50%" 
                      cy="50%" 
                      innerRadius="20%" 
                      outerRadius="90%" 
                      barSize={12} 
                      data={radialData}
                    >
                      <RadialBar
                        background
                        clockWise
                        dataKey="value"
                      />
                      <Legend 
                        iconSize={8} 
                        layout="vertical" 
                        verticalAlign="middle" 
                        align="right" 
                        wrapperStyle={{ fontSize: '10px', fontWeight: 'bold' }} 
                      />
                      <Tooltip formatter={chartTooltipFormatter} />
                    </RadialBarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          );
        })() : null}
      </div>

      {/* Print Preview & Hidden Iframe printing (Bug 1 Fix) */}
      {showPrintPreview && printHtml && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider">Aperçu avant impression du Rapport Direction</h3>
                <p className="text-[10px] text-slate-400 font-bold uppercase mt-0.5">SMI — HYDROMINES</p>
              </div>
              <button 
                onClick={() => {
                  setShowPrintPreview(false);
                  setPrintHtml(null);
                }}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-colors cursor-pointer text-xl font-bold"
              >
                ×
              </button>
            </div>
            
            {/* Aperçu isolé dans un iframe : les styles du rapport (body, table, th, td…) ne touchent pas le reste de l'application */}
            <div className="flex-1 overflow-y-auto p-6 bg-slate-100">
              <iframe
                id="print-iframe"
                title="Aperçu du Rapport Direction"
                srcDoc={printHtml}
                sandbox="allow-same-origin allow-modals"
                className="bg-white shadow-md rounded-2xl border border-slate-200 w-full max-w-3xl mx-auto block"
                style={{ height: '60vh' }}
              />
            </div>
            
            {/* Actions panel */}
            <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowPrintPreview(false);
                  setPrintHtml(null);
                }}
                className="px-4 py-2 bg-white border border-slate-200 text-slate-600 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-slate-50 transition-all cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  const iframe = document.getElementById('print-iframe') as HTMLIFrameElement;
                  if (iframe && iframe.contentWindow) {
                    iframe.contentWindow.focus();
                    iframe.contentWindow.print();
                  }
                }}
                className="px-5 py-2 bg-[#ffd700] text-slate-950 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-yellow-400 transition-all shadow-md cursor-pointer"
              >
                <Printer className="w-4 h-4 inline-block mr-1.5 align-[-3px]" />Imprimer
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
