import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../lib/firebase';
import { getMonthPeriod, monthKeyForDate } from '../lib/closurePeriods';
import { onSnapshot, doc } from 'firebase/firestore';
import { format } from 'date-fns';
import { BarChart3, Target, HardHat, Bomb, Rocket, Printer, FileText, TrendingUp, ArrowDown, AlertTriangle, CheckCircle2, Layers } from 'lucide-react';
import { AnalyseBanner, GoldSegment } from '../components/analyse/AnalyseHeader';
import { CollapsibleSection, SummaryPill } from '../components/dt/VueEnsembleKit';
import { usePresentationMode, PresentationButton, PresentationBar, PRESENTATION_WRAPPER } from '../components/dt/PresentationMode';
import { advanceOf, barOfRow } from '../lib/operationTypes';
import { theoreticalAnfoOfRow, theoreticalRoundsOfRow } from '../lib/theoreticalAnfo';
import { minageChantierOf } from '../lib/minageDuplicates';
import { getExplosifsData } from './TechniqueMiniere/explosifsCalc';
import { ResponsiveContainer, ComposedChart, BarChart, Bar, Line, XAxis, YAxis, Tooltip, Legend, RadialBarChart, RadialBar } from 'recharts';
import { chartTooltipFormatter, toFixedFr, fmtNum } from '../lib/formatNumber';
import { serverNow } from '../lib/serverClock';
import { buildAlignedDays, daysBetween } from '../lib/alignedDays';
import { buildDaySummaries, type DaySummary } from '../lib/daySummaries';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { isSealedRegister } from '../lib/registerStatus';
import { recordSectorOf, normalizeSectorName, rateOf } from '../lib/sectorAggregates';
import { countedRealMeters, countsInMeterRatios, isCreusementDivers, liveRegisterMeters } from '../lib/meterageGate';
import { subscribeShared } from '../lib/sharedData';
import { shiftDay } from '../lib/dateWindows';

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
  const [openBlocks, setOpenBlocks] = useState<Record<string, boolean>>({});
  const presentation = usePresentationMode();

  useEffect(() => {
    let activeListeners = 5;
    const checkLoading = () => {
      activeListeners -= 1;
      if (activeListeners <= 0) {
        setLoadingData(false);
      }
    };

    // Fenêtre : 100 jours glissants (la période maximale est « 90j », avec marge). Abonnements partagés avec les autres pages.
    // Seuls les registres SCELLÉS sont retenus plus bas.
    const winFrom = shiftDay(format(new Date(serverNow()), 'yyyy-MM-dd'), -100);
    const unsubProd = subscribeShared('production', { from: winFrom }, (docs) => {
      setAllProductionDocs(docs);
      checkLoading();
    }, () => checkLoading());

    // Les fiches de planning sont enregistrées sous la veille du jour de production : marge de 3 jours.
    const unsubPlannings = subscribeShared('daily_planning_sheets', { from: shiftDay(winFrom, -3) }, (docs) => {
      setPlanningSheets(docs);
      checkLoading();
    }, () => checkLoading());

    const unsubPersonnel = subscribeShared('personnel', {}, (docs) => {
      setEmployees(docs);
      checkLoading();
    }, () => checkLoading());

    const unsubChantiers = subscribeShared('chantiers', {}, (docs) => {
      setChantiers(docs);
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
          dayMeterage += liveRegisterMeters(r); // porte du métrage : un creusement divers vaut 0 m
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
          // Règle n°13 (Yahya) : toujours le chantier des réalisations (une ligne vidée au registre n'appartient à aucun chantier)
          const cId = minageChantierOf(r);
          if (!cId) return;
          if (isCreusementDivers(r)) return; // porte du métrage : un creusement divers (payé au devis) n'est pas classé en mètres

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
          stats[cId].totalMeterage += liveRegisterMeters(r);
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
        .header { background: #FFF8E1; color: #0E2A38; border: 1px solid #E2C675; padding: 24px 32px;
          border-radius: 8px; margin-bottom: 24px; }
        .header h1 { margin: 0; font-size: 20px; font-weight: 900;
          text-transform: uppercase; letter-spacing: 2px; }
        .header .subtitle { color: #9C7A2B; font-size: 10px;
          font-weight: 700; text-transform: uppercase; margin-top: 4px; }
        .header .date { color: #6B7280; font-size: 10px; margin-top: 2px; }
        .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr);
          gap: 16px; margin-bottom: 24px; }
        .kpi-card { border: 1px solid #E9D49A; background: #FFFDF6; border-radius: 8px;
          padding: 16px; text-align: center; }
        .kpi-value { font-size: 28px; font-weight: 900; color: #0E2A38; }
        .kpi-label { font-size: 9px; text-transform: uppercase;
          color: #64748b; font-weight: 700; margin-top: 4px;
          letter-spacing: 1px; }
        .section-title { font-size: 11px; font-weight: 900;
          text-transform: uppercase; color: #0f172a; letter-spacing: 1px;
          border-left: 4px solid #b8860b; padding-left: 10px;
          margin: 20px 0 12px 0; }
        table { width: 100%; border-collapse: collapse; font-size: 10px; }
        th { background: #FFF8E1; color: #7C6A3E; border-bottom: 2px solid #E2C675; padding: 8px;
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
          <div style="text-align:right; color:#9C7A2B; font-size:11px;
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

  const projTone = (r: number | null) => (toneOf(r) === 'none' ? '' : `kpi-card--${toneOf(r)}`);
  const blockOpen = (id: string) => presentation.on || openBlocks[id] !== false;
  const setBlock = (id: string, o: boolean) => setOpenBlocks(b => ({ ...b, [id]: o }));

  return (
    <div className="an-theme space-y-6">
      {/* En-tête au langage de l'Espace DT */}
      <AnalyseBanner
        id="analytics-header-banner"
        title="Analytique"
        subtitle="Hydromines · Mine d'Imiter (SMI) · projection, explosifs, galeries et postes"
        icon={<BarChart3 />}
        controls={
          <GoldSegment
            ariaLabel="Période analysée"
            value={filterPeriod}
            options={[['7j', '7 jours'], ['30j', '30 jours'], ['90j', '90 jours']] as const}
            onChange={(v) => setFilterPeriod(v)}
          />
        }
      />

      <div className={presentation.on ? PRESENTATION_WRAPPER : 'space-y-6'}>
        {presentation.on && <PresentationBar title="Analytique" subtitle={periodLabel} onExit={presentation.exit} />}

        {/* Accroche + export + mode présentation */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <p className="text-[15px] font-medium text-slate-700 leading-relaxed">
            Projection au {frDate(currentPeriod.end)} :{' '}
            {sealedDaysInPeriod > 0 ? (
              <>
                <span className="font-black text-slate-900">{toFixedFr(projectedMonthMeterage, 0)} m</span>
                {projectedMetRate !== null && <> (<span className={`font-black ${TONE_TEXT[toneOf(projectedMetRate)]}`}>{toFixedFr(projectedMetRate, 0)} %</span> de l'objectif)</>}
                {' '}et <span className="font-black text-slate-900">{toFixedFr(projectedMonthWagons, 0)} wagons</span> (≈ {toFixedFr(projectedMonthWagons, 0)} t)
                {projectedWagonsRate !== null && <> (<span className={`font-black ${TONE_TEXT[toneOf(projectedWagonsRate)]}`}>{toFixedFr(projectedWagonsRate, 0)} %</span>)</>}.
              </>
            ) : <span className="text-slate-500">aucun registre scellé sur la période en cours.</span>}
          </p>
          {!presentation.on && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={generateDirectionReport}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E2C675] bg-white text-[#7C6A3E] text-[10px] font-black uppercase tracking-wider hover:bg-[#FFF8E1] cursor-pointer"
              >
                <FileText className="w-4 h-4" /> Exporter le rapport direction
              </button>
              <PresentationButton onClick={presentation.enter} />
            </div>
          )}
        </div>

        {/* 1 · Projection de fin de période */}
        <CollapsibleSection
          id="an_projection"
          title="Projection de fin de période"
          icon={<Target />}
          summary={<SummaryPill tone={toneOf(projectedMetRate)}>{projectedMetRate === null ? 'Sans projection' : `Forage : ${toFixedFr(projectedMetRate, 0)} % de l'objectif`}</SummaryPill>}
          open={blockOpen('an_projection')}
          onToggle={(o) => setBlock('an_projection', o)}
        >
          <p className="text-[11px] font-semibold text-slate-500 mb-4">
            Période en cours : du {frDate(currentPeriod.start)} au {frDate(currentPeriod.end)} (clôture). Projection linéaire : total scellé + moyenne par jour scellé × jours restants. Objectif = prévu du planning.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {([
              ['Forage', sealedDaysInPeriod > 0 ? toFixedFr(projectedMonthMeterage, 0) : '—', 'm', projectedMetRate,
                `Moyenne : ${toFixedFr(avgDailyMeterage, 1)} m par jour scellé`,
                projectedMetObjective > 0 ? `Objectif projeté : ${toFixedFr(projectedMetObjective, 0)} m (planning)` : 'Aucun métrage prévu'],
              ['Extraction', sealedDaysInPeriod > 0 ? toFixedFr(projectedMonthWagons, 0) : '—', 'wagons', projectedWagonsRate,
                `Moyenne : ${toFixedFr(avgDailyWagons, 1)} wagons par jour scellé · soit ≈ ${toFixedFr(projectedMonthWagons, 0)} t projetées (1 wagon = 1 t)`,
                projectedWagonsObjective > 0 ? `Objectif projeté : ${toFixedFr(projectedWagonsObjective, 0)} wagons (postes planifiés)` : 'Aucun wagon prévu'],
            ] as const).map(([label, value, unit, rate, l1, l2]) => (
              <div key={label} className={`kpi-card kpi-card--stack !p-5 ${projTone(rate)}`}>
                <span className="kpi-card__label">{label} · projection au {frDate(currentPeriod.end)}</span>
                <span className="kpi-card__value">{value}<span className="kpi-card__unit">{unit}</span></span>
                <div className="space-y-1 text-[11px] font-semibold text-slate-600">
                  <p>{l1}</p>
                  <p>{l2}</p>
                  {rate !== null && <p className={`font-black ${TONE_TEXT[toneOf(rate)]}`}>{toFixedFr(rate, 0)} % de l'objectif</p>}
                  <p>{daysRemaining} jour{daysRemaining > 1 ? 's' : ''} restant{daysRemaining > 1 ? 's' : ''} dans la période</p>
                </div>
              </div>
            ))}
          </div>
        </CollapsibleSection>

        {/* 2 · Explosifs */}
        <CollapsibleSection
          id="an_explosifs"
          title={`Explosifs · ${periodLabel}`}
          icon={<Bomb />}
          summary={<SummaryPill tone="none">ANFO, Tovex, théorique et efficacité de tir</SummaryPill>}
          open={blockOpen('an_explosifs')}
          onToggle={(o) => setBlock('an_explosifs', o)}
        >
          {(() => {
          const advance18 = Number(platformSettings?.advance_18m) > 0 ? Number(platformSettings.advance_18m) : 1.7;
          const advance24 = Number(platformSettings?.advance_24m) > 0 ? Number(platformSettings.advance_24m) : 2.3;

          const explosifStats = {
            totalAnfo: 0,
            totalTovex: 0,
            totalAmorces: 0,
            totalMeterage: 0,
            totalRounds: 0,
            failedRounds: 0,
            theoreticalMeterage: 0,
            // ANFO des seules lignes comptées au mètre (jamais un creusement divers) : base de l'ANFO au mètre
            ratioAnfo: 0,
            byMiner: {} as Record<string, {
              code: string;
              name: string;
              anfo: number;
              tovex: number;
              amorces: number;
              meterage: number;
              rounds: number;
              ratioAnfo: number;
              ratioAnfoPerMeter: number;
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
                const itemAmorces = Number(row.amorces ?? row.ammorces) || 0;
                // Porte du métrage : un creusement divers vaut 0 m et ses volées/explosifs restent hors des ratios « par mètre »
                const vMet = countedRealMeters(r);
                const vRounds = Number(row.realRounds) || 0;
                const inRatio = countsInMeterRatios(r);

                if (row.volee_ratee === true) explosifStats.failedRounds += 1;
                explosifStats.totalAnfo += itemAnfo;
                explosifStats.totalTovex += itemTovex;
                explosifStats.totalAmorces += itemAmorces;
                explosifStats.totalMeterage += vMet;
                explosifStats.totalRounds += vRounds;
                if (inRatio) explosifStats.ratioAnfo += itemAnfo;

                // Avancée théorique de la barre de la ligne (réglage de l'Administration) ; barre inconnue : rien de théorique
                const rb = barOfRow(r);
                const adv = rb === '2.4m' ? advance24 : rb === '1.8m' ? advance18 : rb ? advanceOf(rb) : 0;
                if (inRatio) explosifStats.theoreticalMeterage += vRounds * adv;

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
                    ratioAnfo: 0,
                    ratioAnfoPerMeter: 0,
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
                if (inRatio) miner.ratioAnfo += itemAnfo;

                // Théorique par type d'avancement, section et barre (réglages de l'Administration) ; null = ligne exclue.
                // Règle unique (lib/theoreticalAnfo) : une volée ratée avec ANFO compte 1 volée, sans ANFO 0.
                const theoRounds = theoreticalRoundsOfRow(r);
                const theo = theoRounds > 0 ? theoreticalAnfoOfRow(r, chantiers) : null;
                if (theo !== null) {
                  miner.knownRounds += theoRounds;
                  miner.knownAnfo += itemAnfo;
                  miner.theoAnfo += theo;
                }
              });
            });
          });

          Object.values(explosifStats.byMiner).forEach(miner => {
            miner.ratioAnfoPerMeter = miner.meterage > 0 ? (miner.ratioAnfo / miner.meterage) : 0;
          });

          const globalRatioAnfoPerMeter = explosifStats.totalMeterage > 0
            ? explosifStats.ratioAnfo / explosifStats.totalMeterage
            : 0;

          const prodByDate = new Map<string, any>(filteredProduction.map(d => [dateOfDoc(d), d]));
          const sortedDates = [...filteredHistory].sort((a, b) => a.date.localeCompare(b.date));
          const chartData = sortedDates.map(h => {
            const prodDoc = prodByDate.get(h.date);
            let dailyAnfo = 0;
            let dailyTovex = 0;
            let dailyMeterage = 0;
            let dailyRatioAnfo = 0;

            if (prodDoc) {
              POSTES.forEach(pKey => {
                (prodDoc.postes?.[pKey]?.minage || []).forEach((r: any) => {
                  const row = reelOf(r);
                  if (!row) return;
                  dailyAnfo += Number(row.anfo || 0);
                  dailyTovex += Number(row.tovex || 0);
                  dailyMeterage += countedRealMeters(r);
                  if (countsInMeterRatios(r)) dailyRatioAnfo += Number(row.anfo || 0);
                });
              });
            }

            return {
              date: h.date,
              formattedDate: frDayMonth(h.date),
              totalAnfo: dailyAnfo,
              totalTovex: dailyTovex,
              ratioAnfoPerMeter: dailyMeterage > 0 ? (dailyRatioAnfo / dailyMeterage) : 0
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

          // Classement par écart au théorique (même barre et même gabarit, ligne par ligne) ; gabarit inconnu en dernier
          const gapOf = (m: { knownRounds: number; knownAnfo: number; theoAnfo: number }) =>
            m.knownRounds > 0 && m.theoAnfo > 0 ? ((m.knownAnfo - m.theoAnfo) / m.theoAnfo) * 100 : null;
          const sortedMinersList = Object.values(explosifStats.byMiner).sort((a, b) => {
            const ga = gapOf(a), gb = gapOf(b);
            if (ga === null && gb === null) return b.anfo - a.anfo;
            if (ga === null) return 1;
            if (gb === null) return -1;
            return gb - ga;
          });

          return (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="kpi-card kpi-card--stack">
                  <div>
                    <span className="kpi-card__label">ANFO Consommé</span>
                    <p className="kpi-card__value">{toFixedFr(explosifStats.totalAnfo, 0)} kg</p>
                  </div>
                </div>
                <div className="kpi-card kpi-card--stack">
                  <div>
                    <span className="kpi-card__label">Tovex Consommé</span>
                    <p className="kpi-card__value">{toFixedFr(explosifStats.totalTovex, 2)} kg</p>
                  </div>
                </div>
                <div className="kpi-card kpi-card--stack">
                  <div>
                    <span className="kpi-card__label">Amorces utilisées</span>
                    <p className="kpi-card__value">{fmtNum(explosifStats.totalAmorces, 0)} u.</p>
                  </div>
                </div>
                <div className="kpi-card kpi-card--stack">
                  <div>
                    <span className="kpi-card__label">Ratio ANFO / Mètre</span>
                    <p className="kpi-card__value">{toFixedFr(globalRatioAnfoPerMeter, 2)} kg/m</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-[#FFFBF0] border border-[#EBDDB2] rounded-2xl p-4 flex items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-black uppercase text-slate-500 tracking-wider">Théorique galerie 9m²</span>
                    <p className="text-sm font-bold text-slate-800 mt-1">ANFO théorique par volée</p>
                  </div>
                  <span className="text-lg font-black text-slate-900 bg-white border border-[#E9D49A] px-3 py-1 rounded-xl">
                    {fmtNum(getExplosifsData('9m2', '1.8').anfoKgTotal, 1)} kg (1,8 m) · {fmtNum(getExplosifsData('9m2', '2.4').anfoKgTotal, 1)} kg (2,4 m)
                  </span>
                </div>
                <div className="bg-[#FFFBF0] border border-[#EBDDB2] rounded-2xl p-4 flex items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-black uppercase text-slate-500 tracking-wider">Théorique galerie 12m²</span>
                    <p className="text-sm font-bold text-slate-800 mt-1">ANFO théorique par volée</p>
                  </div>
                  <span className="text-lg font-black text-slate-900 bg-white border border-[#E9D49A] px-3 py-1 rounded-xl">
                    {fmtNum(getExplosifsData('12m2', '1.8').anfoKgTotal, 1)} kg (1,8 m) · {fmtNum(getExplosifsData('12m2', '2.4').anfoKgTotal, 1)} kg (2,4 m)
                  </span>
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-[#EBDDB2] space-y-4">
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
                <div className="bg-white border border-[#EBDDB2] rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-[#FFF8E1] text-[#7C6A3E] border-b-2 border-[#E2C675] text-[10px] font-black uppercase tracking-wider">
                        <tr>
                          <th className="p-3 border-r border-[#F1E6C6] text-center w-12">#</th>
                          <th className="p-3 border-r border-[#F1E6C6]">Mineur</th>
                          <th className="p-3 border-r border-[#F1E6C6] text-center">ANFO total</th>
                          <th className="p-3 border-r border-[#F1E6C6] text-center">ANFO par volée (réel · théorique)</th>
                          <th className="p-3 border-r border-[#F1E6C6] text-center">ANFO / mètre</th>
                          <th className="p-3 border-r border-[#F1E6C6] text-center">Écart vs théorique</th>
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
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-rose-100 text-rose-800">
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
                              <td className="p-3 text-center border-r border-gray-100 text-slate-900 font-black">{diffPct === null ? '—' : <>{toFixedFr(realKnown, 1)} <span className="text-slate-400 font-bold">· {toFixedFr(theoreticalAnfo, 1)}</span> kg/v</>}</td>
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

              <div className="bg-white p-5 rounded-2xl border border-[#EBDDB2] grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                <div className="space-y-4">
                  <span className="kpi-card__label">Efficacité opérationnelle</span>
                  <h3 className="text-3xl font-black text-slate-900">Efficacité de tir : {toFixedFr(globalEfficaciteTir, 1)} %</h3>
                  <p className="text-xs font-semibold text-slate-500 leading-relaxed">
                    Mètres réellement avancés rapportés au maximum théorique des volées tirées (avancement théorique par volée : {toFixedFr(advance18, 1)} m en barre 1,8 m ; {toFixedFr(advance24, 1)} m en barre 2,4 m, réglage Administration). Plus le taux est proche de 100 %, moins il y a de perte à chaque tir. Une volée ratée (V.R) est enregistrée à 0 volée et 0 m : elle n'entre pas dans ce taux et est comptée à part.
                  </p>
                  <div className="pt-2 text-xs font-bold text-slate-700 space-y-2">
                    <p>Sur <span className="font-extrabold text-slate-900">{fmtNum(explosifStats.totalRounds, 0)}</span> volées réalisées — <span className="font-extrabold text-slate-900">{toFixedFr(explosifStats.totalMeterage, 1)}</span> mètres{explosifStats.failedRounds > 0 && <> · <span className="font-extrabold text-rose-700">{fmtNum(explosifStats.failedRounds, 0)} volée{explosifStats.failedRounds > 1 ? 's' : ''} ratée{explosifStats.failedRounds > 1 ? 's' : ''}</span></>}</p>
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
          })()}
        </CollapsibleSection>

        {/* 3 · Galeries et postes */}
        <CollapsibleSection
          id="an_galeries"
          title={`Galeries et postes · ${periodLabel}`}
          icon={<Layers />}
          summary={<SummaryPill tone="none">{chantierStats.length} galerie{chantierStats.length > 1 ? 's' : ''} au classement</SummaryPill>}
          open={blockOpen('an_galeries')}
          onToggle={(o) => setBlock('an_galeries', o)}
        >
          <div className="space-y-6">
            <div className="bg-white p-5 rounded-2xl border border-[#EBDDB2] space-y-4">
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
                        yAxisId="m"
                        tick={{ fill: '#9C7A2B', fontSize: 10, fontWeight: 'bold' }}
                        axisLine={{ stroke: '#E2C675' }}
                        tickLine={false}
                        label={{ value: 'm', position: 'insideTopLeft', fill: '#9C7A2B', fontSize: 10 }}
                      />
                      <YAxis
                        yAxisId="w"
                        orientation="right"
                        tick={{ fill: '#0E7490', fontSize: 10, fontWeight: 'bold' }}
                        axisLine={{ stroke: '#A5D8E3' }}
                        tickLine={false}
                        label={{ value: 'wagons', position: 'insideTopRight', fill: '#0E7490', fontSize: 10 }}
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
                      <Bar yAxisId="m" dataKey="avgMeterage" name="Métrage moyen (m, axe de gauche)" fill="#b8860b" radius={[4, 4, 0, 0]} />
                      <Bar yAxisId="w" dataKey="avgWagons" name="Wagons moyens (axe de droite)" fill="#0E7490" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex flex-col justify-center">
                  <div className="border border-gray-100 rounded-2xl overflow-hidden">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-[#FFF8E1] text-[#7C6A3E] border-b-2 border-[#E2C675] text-[9px] font-black uppercase tracking-wider">
                        <tr>
                          <th className="p-2 border-r border-[#F1E6C6]">Poste</th>
                          <th className="p-2 border-r border-[#F1E6C6] text-center">Moy. m</th>
                          <th className="p-2 border-r border-[#F1E6C6] text-center">Moy. wagons</th>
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
              <div className="bg-white border border-[#EBDDB2] rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#FFF8E1] text-[#7C6A3E] border-b-2 border-[#E2C675] text-[10px] font-black uppercase tracking-wider">
                      <tr>
                        <th className="p-3 text-center border-r border-[#F1E6C6]">Rang</th>
                        <th className="p-3 border-r border-[#F1E6C6]">Galerie</th>
                        <th className="p-3 border-r border-[#F1E6C6]">Secteur</th>
                        <th className="p-3 border-r border-[#F1E6C6] text-center">Mètres Cumulés</th>
                        <th className="p-3 border-r border-[#F1E6C6] text-center">Volées</th>
                        <th className="p-3 text-center">Part du 1er</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-xs">
                      {chantierStats.map((item, idx) => {
                        const maxVal = Math.max(...chantierStats.map(c => c.totalMeterage), 1);
                        const pct = (item.totalMeterage / maxVal) * 100;
                        
                        const barColor = 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a]';

                        return (
                          <tr key={item.chantierId} className="hover:bg-slate-50 transition-colors">
                            <td className="p-3 text-center font-bold text-slate-400 border-r border-gray-100">{idx + 1}</td>
                            <td className="p-3 font-bold text-slate-800 border-r border-gray-100 uppercase">{item.name}</td>
                            <td className="p-3 font-bold text-slate-600 border-r border-gray-100">{item.sector}</td>
                            <td className="p-3 text-center font-black text-slate-900 border-r border-gray-100">{toFixedFr(item.totalMeterage, 1)} m</td>
                            <td className="p-3 text-center font-mono text-slate-600 border-r border-gray-100">{item.totalRounds}</td>
                            <td className="p-3">
                              <div className="w-full bg-[#F1E9D2] h-2 rounded-full overflow-hidden max-w-xs mx-auto">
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
        </CollapsibleSection>
      </div>

      {/* Print Preview & Hidden Iframe printing (Bug 1 Fix) */}
      {showPrintPreview && printHtml && (
        <div className="fixed inset-0 bg-[#FFFDF6]/80 backdrop-blur-md flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-[#FFF8E1] border-b border-[#E2C675] text-slate-900 px-6 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider">Aperçu avant impression du Rapport Direction</h3>
                <p className="text-[10px] text-[#9C7A2B] font-bold uppercase mt-0.5">SMI — HYDROMINES</p>
              </div>
              <button 
                onClick={() => {
                  setShowPrintPreview(false);
                  setPrintHtml(null);
                }}
                className="p-1.5 text-[#9C7A2B] hover:text-slate-900 rounded-lg transition-colors cursor-pointer text-xl font-bold"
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
