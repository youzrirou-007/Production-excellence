import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { collection, query, onSnapshot, doc, where } from 'firebase/firestore';
import { format } from 'date-fns';
import {
  Calendar,
  Clock,
  Download,
  HardHat,
  Bomb,
  Truck,
  Cpu,
  AlertTriangle,
  Gauge,
  Tractor,
  Train,
  Hammer,
  Wrench,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Lock,
  Loader2,
} from 'lucide-react';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { useSite } from '../contexts/SiteContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getDocId } from '../lib/siteHelpers';
import { getMonthPeriod, monthKeyForDate, type ClosuresMap } from '../lib/closurePeriods';
import { countPendingMinageGaps, isResolvedStatus } from '../lib/nonRealisation';
import { isSealedRegister } from '../lib/registerStatus';
import { buildAlignedDays } from '../lib/alignedDays';
import { buildDaySummaries, type DaySummary } from '../lib/daySummaries';
import { plannedMeterageOf } from '../lib/plannedMeterage';
import { rateOf, rateTone, type RateTone } from '../lib/sectorAggregates';
import { serverNow } from '../lib/serverClock';
import { classifyYield, barLabel, normalizeBarType, YIELD_LABELS } from '../lib/yieldClassification';
import { fmtNum, fmtKg, fmtTovexKg, toFixedFr } from '../lib/formatNumber';
import {
  buildPostBlocks,
  computeDayTotals,
  calendarDayStatus,
  indexByDate,
  missingRegisters,
  bySectorKey,
  rowReel,
  rowPlan,
  isFailedRound,
  explosiveOf,
  wagonsActualOf,
  wagonsTargetOfRow,
  totalsOfMinage,
  totalsOfDeblayage,
  totalsOfExtraction,
  totalsOfMaintenance,
  SECTOR_OTHER,
  type PostBlock,
  type SheetKey,
} from '../lib/consolidatedReport';
import { downloadConsolidatedPdf } from '../lib/consolidatedReportPdf';
import { YieldByBar } from '../components/YieldByBar';
import { MonthClosurePanel } from '../components/MonthClosurePanel';
import bannerExcellenceImg from '../assets/images/Banner excellence.jpg';

// ─── Utilitaires d'affichage ─────────────────────────────────────────────────────────────────────────

/** Date du jour selon l'horloge du serveur (jamais celle du poste de l'utilisateur). */
const todayIso = (): string => format(serverNow(), 'yyyy-MM-dd');

const MONTH_NAMES_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];
const monthLabel = (key: string): string => {
  const [y, m] = (key || '').split('-');
  return `${MONTH_NAMES_FR[Number(m) - 1] || 'Mois'} ${y || ''}`.trim();
};
const dateFr = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
};
const dateKeyOf = (d: any): string => String(d?.date || d?.id || '').substring(0, 10);

/** Couleurs d'un taux de réalisation (règle unique de l'ERP : ≥ 100 % vert, 80–99 % orange, < 80 % rouge). */
const TONE_BADGE: Record<RateTone, string> = {
  ok: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  warn: 'bg-amber-50 text-amber-800 border-amber-200',
  bad: 'bg-red-50 text-red-800 border-red-200',
  none: 'bg-slate-50 text-slate-500 border-slate-200',
};
const TONE_TEXT: Record<RateTone, string> = {
  ok: 'text-emerald-700',
  warn: 'text-amber-700',
  bad: 'text-red-700',
  none: 'text-slate-500',
};
const TONE_TEXT_DARK: Record<RateTone, string> = {
  ok: 'text-emerald-300',
  warn: 'text-amber-200',
  bad: 'text-rose-300',
  none: 'text-amber-100',
};
const YIELD_BADGE = {
  performant: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  acceptable: 'bg-amber-50 text-amber-800 border-amber-200',
  faible: 'bg-red-50 text-red-800 border-red-200',
} as const;

const pctText = (r: number | null): string => (r === null ? '—' : `${toFixedFr(r, 1)} %`);

const SECTOR_STYLE: Record<string, { border: string; bg: string; text: string; dot: string }> = {
  'Imiter 2': { border: 'border-red-700', bg: 'bg-red-50/40', text: 'text-red-950', dot: 'bg-red-700' },
  'Imiter 1': { border: 'border-sky-500', bg: 'bg-sky-50/40', text: 'text-sky-950', dot: 'bg-sky-500' },
  'Imiter Est': { border: 'border-teal-500', bg: 'bg-teal-50/40', text: 'text-teal-950', dot: 'bg-teal-500' },
  [SECTOR_OTHER]: { border: 'border-slate-400', bg: 'bg-slate-50', text: 'text-slate-800', dot: 'bg-slate-400' },
};

const TH = 'p-2.5 border-r border-slate-700/50 text-[9.5px] font-extrabold tracking-wider uppercase';
const HEAD_ROW = 'bg-[#0f172a] text-white border-b-2 border-[#b8860b]';
const TD = 'p-3 border-r border-slate-200';
const TOTAL_ROW = 'bg-slate-100 border-t-2 border-slate-300 font-black text-[10.5px] text-slate-800';

const EMPTY_SUMMARY: DaySummary = {
  id: '', date: '', status: 'scelle', sealed: true,
  totalMeteragePlanned: 0, totalMeterageRealised: 0,
  totalDeblayagePlanned: 0, totalDeblayageRealised: 0,
  totalWagonsPlanned: 0, totalWagonsRealised: 0,
  totalAnfo: 0, totalTovex: 0, totalAmorces: 0, totalRounds: 0,
};

type TabId = 'minage' | 'deblayage' | 'extraction' | 'maintenance';

const TABS: { id: TabId; label: string; icon: React.ElementType }[] = [
  { id: 'minage', label: 'Forage & Minage', icon: Hammer },
  { id: 'deblayage', label: 'LHD & Charge', icon: Tractor },
  { id: 'extraction', label: 'Extraction & Treuil', icon: Train },
  { id: 'maintenance', label: 'Brigade Technique', icon: Wrench },
];

const goToRegister = (date: string) => {
  window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: 'production', date } }));
};

// ─── Page ────────────────────────────────────────────────────────────────────────────────────────────

export const DailyReport: React.FC = () => {
  const { user, profile } = useAuth();
  const { activeSiteId } = useSite();
  const { wagonsTargetForRegister } = usePlatformSettings();

  const [reportType, setReportType] = useState<'day' | 'month'>('day');
  const [filterDate, setFilterDate] = useState<string>(() => todayIso());
  const [filterMonth, setFilterMonth] = useState<string>(() => todayIso().substring(0, 7));
  const monthTouched = useRef(false);
  const [activeCalendarMonth, setActiveCalendarMonth] = useState<string>(() => todayIso().substring(0, 7));
  const [isCalendarExpanded, setIsCalendarExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('minage');

  const [dayProduction, setDayProduction] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [dayLoadError, setDayLoadError] = useState(false);
  const [resolvedExplanationIds, setResolvedExplanationIds] = useState<ReadonlySet<string>>(() => new Set<string>());
  const [closures, setClosures] = useState<ClosuresMap>({});
  const [closuresLoaded, setClosuresLoaded] = useState(false);
  // Avancée par volée de chaque barre (1,8 m / 2,4 m) : réglée dans l'Administration, enregistrée dans platform_settings/config.
  const [opSettings, setOpSettings] = useState<any>({});
  const [chantiers, setChantiers] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [allPlanningSheets, setAllPlanningSheets] = useState<any[]>([]);
  const [allProductionDocs, setAllProductionDocs] = useState<any[]>([]);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState('');

  // Le calendrier suit la date choisie.
  useEffect(() => {
    if (filterDate) setActiveCalendarMonth(filterDate.substring(0, 7));
  }, [filterDate]);

  // Clôtures de mois (Règle B : un mois = période de clôture, pas le mois calendaire).
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'closures'), (snap) => {
      setClosures(snap.exists() ? (snap.data() as ClosuresMap) : {});
      setClosuresLoaded(true);
    }, () => {
      setClosures({});
      setClosuresLoaded(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'platform_settings', 'config'), (snap) => {
      setOpSettings(snap.exists() ? snap.data() : {});
    }, () => setOpSettings({}));
    return () => unsub();
  }, []);

  // Le mois affiché par défaut est le mois de CLÔTURE en cours — tant que l'utilisateur n'a pas choisi un mois.
  useEffect(() => {
    if (!closuresLoaded || monthTouched.current) return;
    setFilterMonth(monthKeyForDate(todayIso(), closures));
  }, [closuresLoaded, closures]);

  // Explications de non-réalisation du jour affiché.
  useEffect(() => {
    if (!user || !filterDate) return;
    const q = query(collection(db, 'non_realisation_explanations'), where('date', '==', filterDate));
    const unsub = onSnapshot(q, (snap) => {
      const ids = new Set<string>();
      snap.docs.forEach(d => {
        if (isResolvedStatus(d.data().status)) ids.add(d.id);
      });
      setResolvedExplanationIds(ids);
    }, (err) => {
      handleFirestoreError(err, OperationType.GET, 'non_realisation_explanations');
    });
    return () => unsub();
  }, [user, filterDate]);

  // Fiches de planning et registres de production (calendrier, registres manquants, vue mensuelle).
  useEffect(() => {
    const unsubPlannings = onSnapshot(query(collection(db, 'daily_planning_sheets')), (snapshot) => {
      setAllPlanningSheets(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (err) => {
      console.warn('Lecture impossible : daily_planning_sheets', err.message);
    });
    const unsubProduction = onSnapshot(query(collection(db, 'production')), (snapshot) => {
      setAllProductionDocs(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (err) => {
      console.warn('Lecture impossible : production', err.message);
    });
    return () => {
      unsubPlannings();
      unsubProduction();
    };
  }, []);

  // Chantiers et personnel.
  useEffect(() => {
    const unsubChan = onSnapshot(query(collection(db, 'chantiers')), (snap) => {
      setChantiers(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    const unsubRH = onSnapshot(query(collection(db, 'personnel')), (snap) => {
      setEmployees(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    return () => {
      unsubChan();
      unsubRH();
    };
  }, []);

  // Registre du jour affiché.
  useEffect(() => {
    if (!filterDate) return;
    setLoading(true);
    setDayLoadError(false);
    const unsub = onSnapshot(doc(db, 'production', getDocId(activeSiteId, filterDate)), (snap) => {
      setDayProduction(snap.exists() ? snap.data() : null);
      setLoading(false);
    }, (err) => {
      console.error('Lecture du registre impossible :', err);
      setDayProduction(null);
      setDayLoadError(true);
      setLoading(false);
    });
    return unsub;
  }, [filterDate, activeSiteId]);

  // ── Noms ──
  const chantiersMap = useMemo(() => {
    const m = new Map<string, any>();
    chantiers.forEach(c => m.set(c.id, c));
    return m;
  }, [chantiers]);

  const employeesMap = useMemo(() => {
    const m = new Map<string, any>();
    employees.forEach(e => {
      if (e.matricule) m.set(String(e.matricule).trim().toUpperCase(), e);
      if (e.id) m.set(String(e.id).trim().toUpperCase(), e);
    });
    return m;
  }, [employees]);

  const getChantierName = useCallback((id: string): string => {
    if (!id) return 'N/A';
    if (id.startsWith('stock_')) return id.replace('stock_', 'STOCK : ').toUpperCase();
    const match = chantiersMap.get(id);
    return match ? match.name : id;
  }, [chantiersMap]);

  const getPersonnelName = useCallback((matricule: string): string => {
    if (!matricule) return '';
    const match = employeesMap.get(String(matricule).trim().toUpperCase());
    return match ? `${match.nom} ${match.prenom}` : matricule;
  }, [employeesMap]);

  // ── Données du rapport (modèle partagé avec le PDF) ──
  const todayStr = todayIso();
  const advances = useMemo(
    () => ({ advance_18m: opSettings?.advance_18m, advance_24m: opSettings?.advance_24m }),
    [opSettings]
  );
  const fallbackWagons = wagonsTargetForRegister(filterDate);

  // Seul un registre RÉELLEMENT SCELLÉ alimente le rapport (ni brouillon, ni modèle d'export du planning).
  const daySealed = isSealedRegister(dayProduction);

  const blocks: PostBlock[] = useMemo(
    () => (daySealed ? buildPostBlocks(dayProduction, chantiers, getChantierName) : []),
    [daySealed, dayProduction, chantiers, getChantierName]
  );
  const totals = useMemo(
    () => computeDayTotals(blocks, advances, fallbackWagons),
    [blocks, advances, fallbackWagons]
  );

  // Prévu / réalisé du jour : fiche de planning de la veille + registre scellé (mêmes règles que l'Espace DT et la vue mensuelle).
  const daySummary: DaySummary | null = useMemo(() => {
    if (!daySealed) return null;
    const days = buildAlignedDays({
      reportType: 'day',
      filterDate,
      closures,
      productionDocs: [{ ...dayProduction, id: filterDate }],
      planningSheets: allPlanningSheets,
      todayStr,
    });
    return buildDaySummaries(days, { advances, wagonsTargetOf: wagonsTargetForRegister })[0] || null;
  }, [daySealed, dayProduction, filterDate, closures, allPlanningSheets, todayStr, advances, wagonsTargetForRegister]);
  const summary = daySummary ?? EMPTY_SUMMARY;

  const prodByDate = useMemo(() => indexByDate(allProductionDocs), [allProductionDocs]);
  const planningById = useMemo(() => {
    const m = new Map<string, any>();
    allPlanningSheets.forEach(p => m.set(p.id, p));
    return m;
  }, [allPlanningSheets]);

  // Vue mensuelle : registres scellés de la période de clôture + jours passés planifiés mais non réalisés.
  const monthSummaries: DaySummary[] = useMemo(() => {
    if (reportType !== 'month') return [];
    const sealedDocs = allProductionDocs.filter(isSealedRegister).map(d => ({ ...d, id: dateKeyOf(d) }));
    const days = buildAlignedDays({
      reportType: 'month',
      filterMonth,
      closures,
      productionDocs: sealedDocs,
      planningSheets: allPlanningSheets,
      todayStr,
    });
    return buildDaySummaries(days, { advances, wagonsTargetOf: wagonsTargetForRegister });
  }, [reportType, filterMonth, closures, allProductionDocs, allPlanningSheets, todayStr, advances, wagonsTargetForRegister]);

  const monthTotals = useMemo(() => monthSummaries.reduce((acc, d) => ({
    metPlan: acc.metPlan + d.totalMeteragePlanned,
    metReal: acc.metReal + d.totalMeterageRealised,
    dlbReal: acc.dlbReal + d.totalDeblayageRealised,
    wagPlan: acc.wagPlan + d.totalWagonsPlanned,
    wagReal: acc.wagReal + d.totalWagonsRealised,
    anfo: acc.anfo + d.totalAnfo,
    tovex: acc.tovex + d.totalTovex,
    amorces: acc.amorces + d.totalAmorces,
    sealed: acc.sealed + (d.status === 'scelle' ? 1 : 0),
    missing: acc.missing + (d.status === 'non_realise' ? 1 : 0),
  }), { metPlan: 0, metReal: 0, dlbReal: 0, wagPlan: 0, wagReal: 0, anfo: 0, tovex: 0, amorces: 0, sealed: 0, missing: 0 }), [monthSummaries]);

  // Registres attendus (planning enregistré, jour passé) mais pas scellés.
  const missing = useMemo(
    () => missingRegisters(allPlanningSheets, allProductionDocs, todayStr),
    [allPlanningSheets, allProductionDocs, todayStr]
  );

  // Écarts à justifier du jour = volées ratées (V.R) ou à rendement faible du registre scellé, pas encore expliquées.
  const unexplainedGapsForDate = useMemo(() => {
    if (!daySealed) return 0;
    return countPendingMinageGaps([{ ...dayProduction, date: dayProduction.date || filterDate }], resolvedExplanationIds);
  }, [daySealed, dayProduction, filterDate, resolvedExplanationIds]);

  // ── Calendrier de complétude ──
  const calendarYear = parseInt(activeCalendarMonth.split('-')[0], 10) || new Date(serverNow()).getFullYear();
  const calendarMonthNum = parseInt(activeCalendarMonth.split('-')[1], 10) || 1;
  const daysInMonth = new Date(calendarYear, calendarMonthNum, 0).getDate();
  const firstDayIndex = new Date(calendarYear, calendarMonthNum - 1, 1).getDay();
  const paddingDays = firstDayIndex === 0 ? 6 : firstDayIndex - 1; // lundi en premier

  const calendarCells = useMemo(() => Array.from({ length: daysInMonth }, (_, i) => {
    const n = i + 1;
    const str = `${calendarYear}-${String(calendarMonthNum).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
    return { n, str, status: calendarDayStatus(str, prodByDate, planningById, todayStr) };
  }), [daysInMonth, calendarYear, calendarMonthNum, prodByDate, planningById, todayStr]);

  const calendarCount = (s: string) => calendarCells.filter(c => c.status === s).length;

  // ── Export PDF du jour ──
  const handleDownloadPdf = async () => {
    if (!daySealed || !daySummary || pdfBusy) return;
    setPdfBusy(true);
    setPdfError('');
    try {
      await downloadConsolidatedPdf({
        date: filterDate,
        blocks,
        totals,
        summary: daySummary,
        advances,
        fallbackWagonsTarget: fallbackWagons,
        chantierName: getChantierName,
        personnelName: getPersonnelName,
        editedBy: profile?.name || user?.displayName || user?.email || undefined,
        now: new Date(serverNow()),
      });
    } catch (e) {
      console.error('Génération du PDF impossible :', e);
      setPdfError('Le PDF n\'a pas pu être généré. Réessayez.');
    } finally {
      setPdfBusy(false);
    }
  };

  // ─── Rendu des tableaux ───────────────────────────────────────────────────────────────────────────

  const emptyNote = (text: string) => (
    <div className="p-8 text-center bg-slate-50/40 border-dashed border-2 border-slate-100 m-4 rounded-xl">
      <p className="text-[10px] font-black uppercase text-slate-400 tracking-wide">{text}</p>
    </div>
  );

  const renderMinageTable = (rows: any[]) => {
    const t = totalsOfMinage(rows, advances);
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse border border-slate-200">
          <thead>
            <tr className={HEAD_ROW}>
              <th className={`${TH} text-center w-12 text-[#ffd700]`}>#</th>
              <th className={`${TH} text-sky-200`}>Chantier / Galerie</th>
              <th className={`${TH} text-[#ffd700]`}>Mineur / Aide</th>
              <th className={`${TH} text-center text-sky-200`}>Trous forés</th>
              <th className={`${TH} text-center text-rose-200`}>Volées</th>
              <th className={`${TH} text-center text-amber-200`}>Métrage (m)</th>
              <th className={`${TH} text-center text-slate-300`}>Objectif (m)</th>
              <th className={`${TH} text-center text-slate-300`}>Rendement (m/volée)</th>
              <th className={`${TH} text-center text-rose-200`}>ANFO (kg)</th>
              <th className={`${TH} text-center text-amber-200`}>Tovex (kg)</th>
              <th className={`${TH} text-center text-sky-200 border-r-0`}>Amorces (u.)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-[10.5px] font-bold text-slate-700 bg-white">
            {rows.map((r: any, idx: number) => {
              const reel = rowReel(r);
              const plan = rowPlan(r);
              const rounds = Number(reel.realRounds) || 0;
              const meters = Number(reel.realMeterage) || 0;
              const failed = isFailedRound(r);
              const planned = plannedMeterageOf(plan, advances);
              const bar = reel.barType || plan.barType;

              let yieldCell: React.ReactNode = <span className="text-slate-300">—</span>;
              if (failed) {
                yieldCell = (
                  <span className="inline-flex px-2 py-0.5 border text-[8.5px] font-black uppercase rounded bg-red-50 text-red-800 border-red-200">
                    Volée ratée
                  </span>
                );
              } else if (rounds > 0) {
                const ry = meters / rounds;
                const level = classifyYield(ry, bar);
                yieldCell = (
                  <span className={`inline-flex px-2 py-0.5 border text-[8.5px] font-black uppercase rounded ${YIELD_BADGE[level]}`}>
                    {toFixedFr(ry, 2)} m/volée — {YIELD_LABELS[level]}
                  </span>
                );
              }

              return (
                <tr key={idx} className={`transition-colors border-b border-slate-200 ${failed ? 'bg-red-50/40' : 'hover:bg-slate-50/50'}`}>
                  <td className="p-3 text-center text-slate-500 font-mono text-[10.5px] bg-slate-50/50 border-r border-slate-200 w-12">{idx + 1}</td>
                  <td className={TD}>
                    <div className="text-[11px] font-extrabold text-[#b8860b] uppercase">{getChantierName(reel.chantierId || plan.chantierId)}</div>
                    <div className="text-[8.5px] text-slate-400 font-normal">Section : {reel.gallerySize || 12} m² • Barre {barLabel(normalizeBarType(bar))}</div>
                  </td>
                  <td className={TD}>
                    <div className="text-slate-900 block truncate max-w-[160px] uppercase font-bold">{getPersonnelName(reel.minerMatricule) || '—'}</div>
                    <div className="text-slate-400 text-[8.5px] font-semibold uppercase truncate max-w-[160px]">Aide : {getPersonnelName(reel.assistantMatricule) || 'N/A'}</div>
                  </td>
                  <td className={`${TD} text-center font-mono text-[11px] text-slate-800`}>{fmtNum(reel.realHoles, 0)}</td>
                  <td className={`${TD} text-center font-mono text-[11px] text-slate-800`}>{fmtNum(rounds, 0)}</td>
                  <td className={`${TD} text-center font-mono text-[11px] font-extrabold text-slate-900 bg-amber-50/20`}>{toFixedFr(meters, 1)}</td>
                  <td className={`${TD} text-center font-mono text-[11px] text-slate-400`}>{planned > 0 ? toFixedFr(planned, 1) : '—'}</td>
                  <td className={`${TD} text-center`}>{yieldCell}</td>
                  <td className={`${TD} text-center font-mono text-[11px] text-red-700`}>{fmtKg(explosiveOf(r, 'anfo'))}</td>
                  <td className={`${TD} text-center font-mono text-[11px] text-amber-800`}>{toFixedFr(explosiveOf(r, 'tovex'), 2)}</td>
                  <td className="p-3 text-center font-mono text-[11px] text-blue-800">{fmtNum(explosiveOf(r, 'ammorces'), 0)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className={TOTAL_ROW}>
              <td className="p-3 border-r border-slate-300" colSpan={3}>Total secteur</td>
              <td className="p-3 text-center font-mono border-r border-slate-300">{fmtNum(t.holes, 0)}</td>
              <td className="p-3 text-center font-mono border-r border-slate-300">{fmtNum(t.rounds, 0)}</td>
              <td className="p-3 text-center font-mono border-r border-slate-300">{toFixedFr(t.meterage, 1)}</td>
              <td className="p-3 text-center font-mono border-r border-slate-300">{t.planMeterage > 0 ? toFixedFr(t.planMeterage, 1) : '—'}</td>
              <td className="p-3 text-center border-r border-slate-300 text-red-700">
                {t.failedRounds > 0 ? `${t.failedRounds} volée${t.failedRounds > 1 ? 's' : ''} ratée${t.failedRounds > 1 ? 's' : ''}` : ''}
              </td>
              <td className="p-3 text-center font-mono border-r border-slate-300">{fmtKg(t.anfo)}</td>
              <td className="p-3 text-center font-mono border-r border-slate-300">{toFixedFr(t.tovex, 2)}</td>
              <td className="p-3 text-center font-mono">{fmtNum(t.ammorces, 0)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  const renderDeblayageTable = (rows: any[]) => {
    const t = totalsOfDeblayage(rows);
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse border border-slate-200">
          <thead>
            <tr className={HEAD_ROW}>
              <th className={`${TH} text-center w-12 text-[#ffd700]`}>#</th>
              <th className={`${TH} text-sky-200`}>Chantier de charge</th>
              <th className={`${TH} text-[#ffd700]`}>Conducteur</th>
              <th className={`${TH} text-center text-sky-200`}>Engin LHD</th>
              <th className={`${TH} text-center text-slate-300`}>Godets</th>
              <th className={`${TH} text-center text-amber-200`}>Volume prévu (m³)</th>
              <th className={`${TH} text-center text-emerald-200`}>Volume réalisé (m³)</th>
              <th className={`${TH} text-center text-slate-300 border-r-0`}>Écart vs prévu</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-[10.5px] font-bold text-slate-700 bg-white">
            {rows.map((r: any, idx: number) => {
              const reel = rowReel(r);
              const plan = rowPlan(r);
              const target = Number(plan.volumeEstimated) || 0;
              const real = Number(reel.volumeEstimated) || 0;
              const diff = real - target;
              const diffPct = target > 0 ? (diff / target) * 100 : 0;

              let ecartCls = TONE_BADGE.none;
              let ecartText = 'Conforme';
              if (target > 0) {
                ecartCls = TONE_BADGE[rateTone(rateOf(real, target))];
                ecartText = `${diff >= 0 ? '+' : ''}${toFixedFr(diff, 1)} m³ (${diffPct >= 0 ? '+' : ''}${toFixedFr(diffPct, 1)} %)`;
              } else if (real > 0) {
                ecartCls = TONE_BADGE.ok;
                ecartText = `+${toFixedFr(real, 1)} m³ (hors plan)`;
              }
              const driver = getPersonnelName(reel.driverMatricule);

              return (
                <tr key={idx} className="hover:bg-slate-50/50 transition-colors border-b border-slate-200">
                  <td className="p-3 text-center text-slate-500 font-mono text-[10.5px] bg-slate-50/50 border-r border-slate-200 w-12">{idx + 1}</td>
                  <td className={`${TD} font-extrabold text-[#b8860b] uppercase`}>{getChantierName(reel.chantierId || plan.chantierId)}</td>
                  <td className={`${TD} text-slate-900 uppercase font-bold`}>
                    {driver ? `${driver}${driver !== reel.driverMatricule && reel.driverMatricule ? ` (${reel.driverMatricule})` : ''}` : '—'}
                  </td>
                  <td className={`${TD} text-center`}>
                    <span className="font-mono font-extrabold bg-amber-50 text-amber-800 border border-amber-200/50 px-2 py-0.5 rounded text-[9.5px]">
                      {reel.engineCode || reel.engineId || '—'}
                    </span>
                  </td>
                  <td className={`${TD} text-center font-mono text-[11px] text-slate-800`}>{fmtNum(reel.godets, 0)}</td>
                  <td className={`${TD} text-center font-mono text-[11px] text-slate-500 bg-slate-50/20`}>{target > 0 ? toFixedFr(target, 1) : '—'}</td>
                  <td className={`${TD} text-center font-mono text-[11px] font-extrabold text-slate-900 bg-emerald-50/20`}>{toFixedFr(real, 1)}</td>
                  <td className="p-3 text-center">
                    <span className={`inline-flex px-2 py-0.5 border text-[8.5px] font-black uppercase rounded ${ecartCls}`}>{ecartText}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className={TOTAL_ROW}>
              <td className="p-3 border-r border-slate-300" colSpan={4}>Total secteur</td>
              <td className="p-3 text-center font-mono border-r border-slate-300">{fmtNum(t.godets, 0)}</td>
              <td className="p-3 text-center font-mono border-r border-slate-300">{t.planVolume > 0 ? toFixedFr(t.planVolume, 1) : '—'}</td>
              <td className="p-3 text-center font-mono border-r border-slate-300">{toFixedFr(t.volume, 1)}</td>
              <td className="p-3" />
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  const renderExtractionTable = (rows: any[]) => {
    const t = totalsOfExtraction(rows, fallbackWagons);
    const totalRate = rateOf(t.actual, t.target);
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse border border-slate-200">
          <thead>
            <tr className={HEAD_ROW}>
              <th className={`${TH} text-center w-12 text-[#ffd700]`}>#</th>
              <th className={`${TH} text-sky-200`}>Installation treuil</th>
              <th className={`${TH} text-[#ffd700]`}>Équipe (treuilliste / équipiers)</th>
              <th className={`${TH} text-center text-slate-300`}>Objectif (wagons)</th>
              <th className={`${TH} text-center text-emerald-200`}>Réalisé (wagons)</th>
              <th className={`${TH} text-center text-rose-200 border-r-0`}>Écart vs objectif</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-[10.5px] font-bold text-slate-700 bg-white">
            {rows.map((r: any, idx: number) => {
              const reel = rowReel(r);
              const target = wagonsTargetOfRow(r, fallbackWagons);
              const actual = wagonsActualOf(r);
              const rate = rateOf(actual, target);
              const tone = rateTone(rate);

              let ecartText: string;
              let ecartCls = TONE_BADGE[tone];
              if (target === 0) {
                if (actual === 0) {
                  ecartText = "Pas d'extraction prévue";
                  ecartCls = TONE_BADGE.none;
                } else {
                  ecartText = `+${fmtNum(actual, 0)} wagons (non planifié)`;
                  ecartCls = TONE_BADGE.ok;
                }
              } else {
                const diffPct = ((actual - target) / target) * 100;
                ecartText = `${diffPct > 0 ? '+' : ''}${toFixedFr(diffPct, 1)} %`;
              }

              const treuilliste = reel.treuilliste || r.treuilliste;
              const equipiers = [reel.equipier1 || r.equipier1, reel.equipier2 || r.equipier2, reel.equipier3 || r.equipier3, reel.equipier4 || r.equipier4]
                .filter(Boolean).map((m: string) => getPersonnelName(m)).join(' / ') || 'N/A';
              const installation = reel.installationName || reel.chantierName || r.installationName || r.chantierName || 'Bure Imiter Est';

              return (
                <tr key={idx} className="hover:bg-slate-50/50 transition-colors border-b border-slate-200">
                  <td className="p-3 text-center text-slate-500 font-mono text-[10.5px] bg-slate-50/50 border-r border-slate-200 w-12">{idx + 1}</td>
                  <td className={`${TD} font-extrabold text-[#b8860b] uppercase`}>{installation}</td>
                  <td className={TD}>
                    <div className="text-slate-900 uppercase font-bold">Treuilliste : {getPersonnelName(treuilliste) || 'N/A'}</div>
                    <div className="text-[8.5px] text-slate-400 uppercase mt-0.5 leading-tight font-semibold">Équipiers : {equipiers}</div>
                  </td>
                  <td className={`${TD} text-center font-mono text-[11px] text-slate-400`}>{fmtNum(target, 0)}</td>
                  <td className={`${TD} text-center font-mono text-[11px] font-extrabold text-emerald-950 bg-emerald-50/30`}>{fmtNum(actual, 0)}</td>
                  <td className="p-3 text-center">
                    <span className={`inline-flex px-2 py-0.5 border text-[8.5px] font-black uppercase rounded ${ecartCls}`}>{ecartText}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className={TOTAL_ROW}>
              <td className="p-3 border-r border-slate-300" colSpan={3}>Total poste</td>
              <td className="p-3 text-center font-mono border-r border-slate-300">{fmtNum(t.target, 0)}</td>
              <td className="p-3 text-center font-mono border-r border-slate-300">{fmtNum(t.actual, 0)}</td>
              <td className={`p-3 text-center ${TONE_TEXT[rateTone(totalRate)]}`}>{t.target > 0 ? pctText(totalRate) : ''}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  const renderMaintenanceTable = (rows: any[]) => {
    const t = totalsOfMaintenance(rows);
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse border border-slate-200">
          <thead>
            <tr className={HEAD_ROW}>
              <th className={`${TH} text-center w-12 text-[#ffd700]`}>#</th>
              <th className={`${TH} text-sky-200`}>Rôle</th>
              <th className={`${TH} text-[#ffd700]`}>Agent</th>
              <th className={`${TH} text-center text-sky-200`}>Engin affecté</th>
              <th className={`${TH} text-center text-amber-200`}>Heures</th>
              <th className={`${TH} text-slate-300 border-r-0`}>Description de l'intervention</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-[10.5px] font-bold text-slate-700 bg-white">
            {rows.map((r: any, idx: number) => {
              const reel = rowReel(r);
              const mat = reel.agentMatricule || reel.mechanicMatricule || '';
              const agent = getPersonnelName(mat);
              return (
                <tr key={idx} className="hover:bg-slate-50/50 transition-colors border-b border-slate-200">
                  <td className="p-3 text-center text-slate-500 font-mono text-[10.5px] bg-slate-50/50 border-r border-slate-200 w-12">{idx + 1}</td>
                  <td className={`${TD} font-extrabold text-[#b8860b] uppercase`}>{reel.roleLabel || '—'}</td>
                  <td className={`${TD} text-slate-900 uppercase font-bold`}>
                    {agent ? `${agent}${agent !== mat ? ` (${mat})` : ''}` : '—'}
                  </td>
                  <td className={`${TD} text-center`}>
                    <span className="font-mono bg-amber-50 text-amber-800 border border-amber-200/50 px-2 py-0.5 rounded text-[9.5px]">
                      {reel.engineCode || reel.engineId || '—'}
                    </span>
                  </td>
                  <td className={`${TD} text-center font-mono text-[11px] text-amber-900 font-extrabold bg-amber-50/20`}>{toFixedFr(reel.hoursSpent, 1)} h</td>
                  <td className="p-3 text-[10.5px] text-slate-600 font-normal leading-relaxed">{reel.workDescription || '—'}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className={TOTAL_ROW}>
              <td className="p-3 border-r border-slate-300" colSpan={4}>Total poste</td>
              <td className="p-3 text-center font-mono border-r border-slate-300">{toFixedFr(t.hours, 1)} h</td>
              <td className="p-3 font-semibold text-slate-600">{t.count} intervention{t.count > 1 ? 's' : ''}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  /** Contenu d'un poste pour l'onglet actif. */
  const renderPostBody = (post: PostBlock) => {
    if (activeTab === 'maintenance') {
      return post.maintenance.length > 0 ? renderMaintenanceTable(post.maintenance) : emptyNote('Aucune intervention enregistrée pour ce poste');
    }

    if (activeTab === 'extraction') {
      const rows = post.sectors.flatMap(s => s.extraction);
      return rows.length > 0 ? <div className="px-4 pb-6">{renderExtractionTable(rows)}</div> : emptyNote('Aucune ligne d\'extraction pour ce poste');
    }

    const sheet: SheetKey = activeTab;
    const sectors = post.sectors.filter(s => s[sheet].length > 0);
    if (sectors.length === 0) {
      return emptyNote(sheet === 'minage' ? 'Aucune ligne de minage pour ce poste' : 'Aucune ligne de déblayage pour ce poste');
    }

    return (
      <div className="space-y-6 pb-6">
        {sectors.map(s => {
          const style = SECTOR_STYLE[s.sector] || SECTOR_STYLE[SECTOR_OTHER];
          const chef = bySectorKey<any>(post.sectorChefs, s.sector);
          const task = sheet === 'minage' ? bySectorKey<string>(post.boutefeuTasks, s.sector) : undefined;
          return (
            <div key={s.sector} className="space-y-3 px-4">
              <div className={`p-3 ${style.bg} border-l-4 ${style.border} rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2`}>
                <div className="flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full ${style.dot}`} />
                  <span className={`text-[11px] font-black uppercase tracking-wider ${style.text}`}>
                    Secteur : <strong>{s.sector}</strong>
                  </span>
                  {s.sector === SECTOR_OTHER && (
                    <span className="text-[9px] font-semibold normal-case text-slate-400">chantier sans secteur reconnu</span>
                  )}
                </div>
                {chef && (chef.chiefName || chef.secondChiefName) && (
                  <div className="text-[9px] font-bold text-slate-600 uppercase flex flex-wrap items-center gap-1.5">
                    <HardHat className="w-3.5 h-3.5 text-slate-500" />
                    <span>
                      Chef de secteur : <strong className="text-slate-900">{chef.chiefName || 'N/A'}{chef.chiefMatricule ? ` (${chef.chiefMatricule})` : ''}</strong>
                      {chef.secondChiefName && (
                        <>
                          <span className="mx-1 text-slate-300">|</span>
                          Adjoint : <strong className="text-slate-900">{chef.secondChiefName}{chef.secondChiefMatricule ? ` (${chef.secondChiefMatricule})` : ''}</strong>
                        </>
                      )}
                    </span>
                  </div>
                )}
                {task && (
                  <div className="text-[9px] font-bold text-amber-800 uppercase flex items-center gap-1.5">
                    <Bomb className="w-3.5 h-3.5" />
                    <span>Boutefeu : <strong className="font-black">{task}</strong></span>
                  </div>
                )}
              </div>
              <div className="border border-slate-200/80 rounded-xl overflow-hidden bg-white">
                {sheet === 'minage' ? renderMinageTable(s.minage) : renderDeblayageTable(s.deblayage)}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  // ─── Cartes chiffres clés ─────────────────────────────────────────────────────────────────────────

  const rateMet = rateOf(summary.totalMeterageRealised, summary.totalMeteragePlanned);
  const rateWag = rateOf(summary.totalWagonsRealised, summary.totalWagonsPlanned);

  const kpiShell = (id: TabId, children: React.ReactNode) => (
    <button
      type="button"
      onClick={() => setActiveTab(id)}
      aria-pressed={activeTab === id}
      className={`p-4 rounded-2xl shadow-lg border relative overflow-hidden transition-all text-left w-full ${
        activeTab === id ? 'border-[#ffd700] ring-2 ring-[#ffd700]' : 'border-amber-500/30'
      }`}
      style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0b1220 100%)' }}
    >
      {children}
    </button>
  );

  const kpiHead = (label: string, Icon: React.ElementType, Badge: React.ElementType) => (
    <div className="flex justify-between items-start">
      <p className="text-[9px] font-black uppercase tracking-wider text-amber-200 flex items-center gap-1.5">
        <Icon className="w-3.5 h-3.5 text-[#ffd700]" /> {label}
      </p>
      <div className="bg-slate-900/80 p-1.5 rounded-xl border border-amber-400/40 shadow-md">
        <Badge className="w-4 h-4 text-[#ffd700]" />
      </div>
    </div>
  );

  const monthPeriod = getMonthPeriod(filterMonth, closures);
  const monthClosed = !!closures[filterMonth]?.closureDate;

  // ─── Rendu ────────────────────────────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12 font-sans">

      {missing.length > 0 && (
        <div className="bg-amber-50/60 border border-amber-200/80 rounded-2xl p-3.5 flex flex-col md:flex-row gap-4 items-center justify-between">
          <div className="flex gap-2.5 items-center">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <span className="text-[11px] text-amber-950 font-black uppercase block">
                En attente de réalisé ({missing.length})
              </span>
              <span className="text-[10px] text-amber-800 font-bold">
                Des journées planifiées déjà passées n'ont pas de registre scellé.
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs font-black shrink-0">
            {missing.slice(0, 5).map(item => (
              <button
                key={item.prodDate}
                type="button"
                onClick={() => goToRegister(item.prodDate)}
                className="px-2.5 py-1.5 bg-white hover:bg-amber-100 text-amber-900 border border-amber-200 hover:border-amber-300 rounded-lg font-extrabold uppercase text-[9px] tracking-wider transition-all cursor-pointer"
                title={`Planning du ${dateFr(item.planDate)}`}
              >
                {item.draft ? 'Terminer le registre du' : 'Saisir le réalisé du'} {dateFr(item.prodDate)}
              </button>
            ))}
            {missing.length > 5 && (
              <span className="text-[9px] text-amber-600 font-extrabold uppercase self-center pl-1">
                +{missing.length - 5} de plus
              </span>
            )}
          </div>
        </div>
      )}

      {/* Bandeau titre */}
      <div
        id="daily-report-header-banner"
        className="p-6 md:p-8 rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden flex flex-col lg:flex-row items-center justify-between gap-6"
      >
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
          style={{ backgroundImage: `url(${bannerExcellenceImg})` }}
        />

        <div className="relative z-10 w-full flex flex-col lg:flex-row items-stretch justify-center gap-6">
          <div className="flex-1 flex flex-col justify-center items-center text-center space-y-3.5 max-w-2xl px-2">
            <div className="subtle-glow-line w-full opacity-80" />
            <h1 className="gold-title my-1 select-none text-[15px] sm:text-lg md:text-[20px] lg:text-[22px] tracking-[0.06em] whitespace-normal sm:whitespace-nowrap leading-none">
              {reportType === 'day' ? 'RAPPORT CONSOLIDÉ JOURNALIER' : 'RAPPORT CONSOLIDÉ MENSUEL'}
            </h1>
            <div className="subtle-glow-line w-full opacity-80" />
            <p className="uppercase tracking-[0.2em] my-1.5 block text-[9px] md:text-[10px] font-extrabold text-slate-700 text-center">
              {reportType === 'day'
                ? "HYDROMINES • Registre scellé du jour"
                : "HYDROMINES • Synthèse de la période de clôture"}
            </p>
          </div>

          <div className="flex flex-col items-center lg:items-end justify-between gap-4 w-full lg:w-auto self-center lg:self-stretch min-h-[140px]">
            <div className="inline-flex p-1 bg-slate-900/80 backdrop-blur-md rounded-xl border border-amber-400/40 w-full max-w-xs md:max-w-none justify-between shadow-md">
              {([['day', 'Quotidien'], ['month', 'Mensuel']] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setReportType(id)}
                  className={`flex-1 text-[10px] font-black uppercase py-1.5 px-3 rounded-lg transition-all cursor-pointer ${
                    reportType === id
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm'
                      : 'text-amber-200 hover:text-white font-bold'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-2 bg-slate-900/80 backdrop-blur-md border border-amber-400/40 px-3 py-1.5 rounded-xl shadow-md w-full max-w-xs md:max-w-none justify-center">
              <Calendar className="w-3.5 h-3.5 text-[#ffd700]" />
              <span className="text-[10px] font-black uppercase text-[#ffd700] tracking-wider">
                {reportType === 'day' ? 'Date :' : 'Mois :'}
              </span>
              {reportType === 'day' ? (
                <input
                  type="date"
                  value={filterDate}
                  onChange={e => { if (e.target.value) setFilterDate(e.target.value); }}
                  className="text-xs font-black uppercase text-white bg-slate-950 border border-amber-500/30 rounded-lg px-2.5 py-1 focus:ring-1 focus:ring-amber-400"
                />
              ) : (
                <input
                  type="month"
                  value={filterMonth}
                  onChange={e => {
                    if (e.target.value) {
                      monthTouched.current = true;
                      setFilterMonth(e.target.value);
                    }
                  }}
                  className="text-xs font-black uppercase text-white bg-slate-950 border border-amber-500/30 rounded-lg px-2.5 py-1 focus:ring-1 focus:ring-amber-400"
                />
              )}
            </div>

            {reportType === 'day' && (
              <div className="w-full max-w-xs md:max-w-none flex flex-col items-center lg:items-end gap-1 mt-auto">
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={!daySealed || pdfBusy}
                  title={daySealed ? 'PDF paysage du rapport du jour' : 'Disponible quand le registre du jour est scellé'}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 h-10 text-[10px] font-black uppercase rounded-xl border shadow-xs transition-all ${
                    daySealed
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 border-amber-300 hover:brightness-105 cursor-pointer'
                      : 'text-slate-400 bg-slate-50 border-slate-200 cursor-not-allowed'
                  }`}
                >
                  {pdfBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  {pdfBusy ? 'Génération du PDF…' : daySealed ? 'Télécharger le PDF du jour' : 'Pas de registre scellé'}
                </button>
                {pdfError && <span className="text-[10px] font-bold text-red-700">{pdfError}</span>}
              </div>
            )}
          </div>
        </div>
      </div>

      {reportType === 'day' && unexplainedGapsForDate > 0 && (
        <div className="bg-amber-50/60 border border-amber-200/80 rounded-2xl p-3.5 flex items-center gap-3">
          <AlertTriangle className="text-amber-600 w-5 h-5 shrink-0" />
          <div className="flex-1">
            <span className="text-[11px] text-amber-950 font-black uppercase block">
              {unexplainedGapsForDate} écart{unexplainedGapsForDate > 1 ? 's' : ''} non expliqué{unexplainedGapsForDate > 1 ? 's' : ''}
            </span>
            <span className="text-[10px] text-amber-800 font-bold">Volées ratées ou à rendement faible de cette journée.</span>
          </div>
          <button
            type="button"
            onClick={() => {
              window.sessionStorage.setItem('goto-explications-date', filterDate);
              window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: 'explications' } }));
            }}
            className="px-2.5 py-1.5 bg-white hover:bg-amber-100 text-amber-900 border border-amber-200 hover:border-amber-300 rounded-lg font-extrabold uppercase text-[9px] tracking-wider whitespace-nowrap transition-all cursor-pointer"
          >
            Aller aux explications
          </button>
        </div>
      )}

      {/* Calendrier de complétude */}
      {reportType === 'day' && (
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden transition-all duration-300 font-sans">
          <button
            type="button"
            onClick={() => setIsCalendarExpanded(!isCalendarExpanded)}
            className="w-full px-5 py-4 flex items-center justify-between hover:bg-slate-50/50 transition-colors text-left cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="p-2 bg-amber-50 rounded-xl border border-amber-100">
                <Calendar className="w-4 h-4 text-amber-600" />
              </div>
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">Calendrier de complétude mensuel</h3>
                <p className="text-[10px] text-slate-400 font-medium">
                  Registres scellés, brouillons et journées planifiées sans registre — un clic ouvre le jour
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-extrabold uppercase text-slate-400 bg-slate-100 px-2.5 py-1 rounded-md">
                {isCalendarExpanded ? 'Masquer' : 'Afficher'}
              </span>
              {isCalendarExpanded ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
            </div>
          </button>

          {isCalendarExpanded && (
            <div className="px-6 pb-6 border-t border-slate-100 pt-4 bg-slate-50/30">
              <div className="flex items-center justify-between mb-4">
                <button
                  type="button"
                  aria-label="Mois précédent"
                  onClick={() => setActiveCalendarMonth(format(new Date(calendarYear, calendarMonthNum - 2, 1), 'yyyy-MM'))}
                  className="p-1.5 hover:bg-slate-100 text-slate-500 hover:text-slate-800 rounded-lg border border-slate-200 transition-all cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-black uppercase tracking-widest text-slate-700 bg-slate-100 px-4 py-1.5 rounded-xl border border-slate-200/50">
                  {monthLabel(activeCalendarMonth).toUpperCase()}
                </span>
                <button
                  type="button"
                  aria-label="Mois suivant"
                  onClick={() => setActiveCalendarMonth(format(new Date(calendarYear, calendarMonthNum, 1), 'yyyy-MM'))}
                  className="p-1.5 hover:bg-slate-100 text-slate-500 hover:text-slate-800 rounded-lg border border-slate-200 transition-all cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1.5 mb-2 text-center font-sans">
                {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(dayName => (
                  <span key={dayName} className="text-[9px] font-black uppercase tracking-wider text-slate-400">{dayName}</span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: paddingDays }).map((_, idx) => (
                  <div key={`pad-${idx}`} className="aspect-square bg-slate-50/30 border border-slate-100/50 rounded-lg opacity-30" />
                ))}

                {calendarCells.map(cell => {
                  const isSelected = filterDate === cell.str;
                  const isToday = cell.str === todayStr;
                  let bgStyle = 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50';
                  let dotColor = 'bg-slate-300';
                  let statusText = 'Sans activité';

                  if (cell.status === 'scelle') {
                    bgStyle = 'bg-emerald-50 border-emerald-200/60 text-emerald-950 hover:bg-emerald-100/70';
                    dotColor = 'bg-emerald-500';
                    statusText = 'Registre scellé';
                  } else if (cell.status === 'brouillon') {
                    bgStyle = 'bg-amber-50 border-amber-200/60 text-amber-950 hover:bg-amber-100/70';
                    dotColor = 'bg-amber-500';
                    statusText = 'Brouillon en cours';
                  } else if (cell.status === 'planned-missing') {
                    bgStyle = 'bg-rose-50 border-dashed border-rose-300 text-rose-950 hover:bg-rose-100/70';
                    dotColor = 'bg-rose-500';
                    statusText = 'Planifié, registre manquant';
                  } else if (cell.status === 'planned') {
                    bgStyle = 'bg-sky-50 border-sky-200/70 text-sky-950 hover:bg-sky-100/70';
                    dotColor = 'bg-sky-500';
                    statusText = 'Planifié (registre pas encore dû)';
                  }

                  return (
                    <button
                      key={cell.str}
                      type="button"
                      onClick={() => setFilterDate(cell.str)}
                      className={`aspect-square flex flex-col items-center justify-between p-1.5 rounded-xl border text-center transition-all cursor-pointer relative ${bgStyle} ${
                        isSelected ? 'ring-2 ring-amber-600 border-transparent shadow-xs scale-105 z-10 font-extrabold' : ''
                      } ${isToday && !isSelected ? 'ring-1 ring-slate-400' : ''}`}
                      title={`${dateFr(cell.str)} — ${statusText}${isToday ? ' (aujourd\'hui)' : ''}`}
                    >
                      <span className="text-[11px] font-bold leading-none mt-1">{cell.n}</span>
                      <span className={`w-1.5 h-1.5 rounded-full mb-0.5 ${dotColor}`} />
                    </button>
                  );
                })}
              </div>

              <div className="mt-5 pt-4 border-t border-slate-200 flex flex-wrap gap-x-5 gap-y-2 justify-center text-[9px] font-extrabold uppercase tracking-wider text-slate-400">
                {([
                  ['bg-emerald-500', 'Scellé', calendarCount('scelle')],
                  ['bg-amber-500', 'Brouillon', calendarCount('brouillon')],
                  ['bg-rose-500', 'Planifié, registre manquant', calendarCount('planned-missing')],
                  ['bg-sky-500', 'Planifié à venir', calendarCount('planned')],
                ] as const).map(([dot, label, n]) => (
                  <div key={label} className="flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${dot}`} />
                    <span className="text-slate-500">{label} ({n})</span>
                  </div>
                ))}
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-slate-300" />
                  <span className="text-slate-500">Sans activité</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══ VUE QUOTIDIENNE ═══ */}
      {reportType === 'day' && (
        loading ? (
          <div className="py-24 text-center flex flex-col items-center justify-center space-y-3">
            <Loader2 className="w-10 h-10 text-slate-300 animate-spin" />
            <p className="text-xs uppercase font-black text-slate-400 tracking-wider">Chargement du registre…</p>
          </div>
        ) : dayLoadError ? (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-8 flex flex-col items-center text-center max-w-xl mx-auto">
            <AlertTriangle className="w-12 h-12 text-red-500 mb-3" />
            <h3 className="text-sm font-black uppercase tracking-wider text-red-950">Registre illisible</h3>
            <p className="text-xs mt-2 text-red-900 font-bold leading-relaxed">
              Le registre du {dateFr(filterDate)} n'a pas pu être lu (connexion ou droits d'accès). Vérifiez votre connexion puis changez de date pour réessayer.
            </p>
          </div>
        ) : !dayProduction ? (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-8 flex flex-col items-center text-center max-w-xl mx-auto">
            <AlertTriangle className="w-12 h-12 text-amber-500 mb-3" />
            <h3 className="text-sm font-black uppercase tracking-wider text-amber-950">Aucun registre de production</h3>
            <p className="text-xs mt-2 text-amber-900 font-bold leading-relaxed">
              Aucun registre n'existe pour le <span className="underline">{dateFr(filterDate)}</span>.
              Saisissez puis scellez le registre du jour dans <strong>Registre Journalier</strong>.
            </p>
            <button
              type="button"
              onClick={() => goToRegister(filterDate)}
              className="mt-4 px-4 py-2 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg font-extrabold uppercase text-[10px] tracking-wider transition-all cursor-pointer"
            >
              Ouvrir le Registre Journalier
            </button>
          </div>
        ) : !daySealed ? (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-8 flex flex-col items-center text-center max-w-xl mx-auto">
            <Lock className="w-12 h-12 text-amber-500 mb-3" />
            <h3 className="text-sm font-black uppercase tracking-wider text-amber-950">Registre non scellé</h3>
            <p className="text-xs mt-2 text-amber-900 font-bold leading-relaxed">
              {dayProduction.status === 'brouillon'
                ? `Le registre du ${dateFr(filterDate)} est encore en brouillon.`
                : `Le registre du ${dateFr(filterDate)} existe mais n'est pas scellé (poste planifié ou en brouillon).`}
              {' '}Le Rapport Consolidé ne reprend que les registres scellés : terminez la saisie et scellez-le dans <strong>Registre Journalier</strong>.
            </p>
            <button
              type="button"
              onClick={() => goToRegister(filterDate)}
              className="mt-4 px-4 py-2 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg font-extrabold uppercase text-[10px] tracking-wider transition-all cursor-pointer"
            >
              Ouvrir le Registre Journalier
            </button>
          </div>
        ) : (
          <div className="space-y-6">

            {/* Chiffres clés */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

              {kpiShell('minage', (
                <>
                  {kpiHead('Forage & Volées', Hammer, Bomb)}
                  <div className="mt-3">
                    <h4 className="text-2xl font-black text-white">{toFixedFr(summary.totalMeterageRealised, 1)} m</h4>
                    <div className="text-[10px] font-bold mt-1">
                      {summary.totalMeteragePlanned > 0 ? (
                        <span className={`${TONE_TEXT_DARK[rateTone(rateMet)]} font-extrabold`}>
                          Prévu {toFixedFr(summary.totalMeteragePlanned, 1)} m · {pctText(rateMet)}
                        </span>
                      ) : (
                        <span className="text-amber-100/70">Aucun prévu enregistré</span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[10px] text-amber-100 font-bold mt-1">
                      <span>{fmtNum(totals.minage.rounds, 0)} volées</span>
                      {totals.minage.failedRounds > 0 && (
                        <span className="text-rose-300 font-extrabold">
                          dont {totals.minage.failedRounds} ratée{totals.minage.failedRounds > 1 ? 's' : ''}
                        </span>
                      )}
                      <span className="text-amber-300">•</span>
                      <YieldByBar
                        meterage18={totals.minage.meterage18}
                        rounds18={totals.minage.rounds18}
                        meterage24={totals.minage.meterage24}
                        rounds24={totals.minage.rounds24}
                        size="sm"
                        layout="row"
                        showCount={false}
                      />
                    </div>
                    <div className="text-[10px] text-amber-100/80 font-semibold mt-1">
                      ANFO {fmtKg(totals.minage.anfo)} kg · Tovex {fmtTovexKg(totals.minage.tovex)} kg · Amorces {fmtNum(totals.minage.ammorces, 0)}
                    </div>
                  </div>
                </>
              ))}

              {kpiShell('deblayage', (
                <>
                  {kpiHead('Charge & LHD', Tractor, Truck)}
                  <div className="mt-3">
                    <h4 className="text-2xl font-black text-white">{toFixedFr(summary.totalDeblayageRealised, 1)} m³</h4>
                    <div className="text-[10px] text-amber-100 font-bold mt-1">
                      {fmtNum(totals.deblayage.godets, 0)} godets
                    </div>
                    <div className="text-[10px] text-amber-100/80 font-semibold mt-1">
                      {summary.totalDeblayagePlanned > 0 ? `Prévu ${toFixedFr(summary.totalDeblayagePlanned, 1)} m³` : 'Aucun volume prévu enregistré'}
                    </div>
                  </div>
                </>
              ))}

              {kpiShell('extraction', (
                <>
                  {kpiHead('Treuil & Wagons', Train, Gauge)}
                  <div className="mt-3">
                    <h4 className="text-2xl font-black text-white">{fmtNum(summary.totalWagonsRealised, 0)} wagons</h4>
                    <div className="text-[10px] font-bold mt-1">
                      {summary.totalWagonsPlanned > 0 ? (
                        <span className={`${TONE_TEXT_DARK[rateTone(rateWag)]} font-extrabold`}>
                          Objectif {fmtNum(summary.totalWagonsPlanned, 0)} · {pctText(rateWag)}
                        </span>
                      ) : (
                        <span className="text-amber-100/70">Aucun objectif enregistré</span>
                      )}
                    </div>
                  </div>
                </>
              ))}

              {kpiShell('maintenance', (
                <>
                  {kpiHead('Brigade Technique', Wrench, Cpu)}
                  <div className="mt-3">
                    <h4 className="text-2xl font-black text-white">{toFixedFr(totals.maintenance.hours, 1)} h</h4>
                    <div className="text-[10px] text-amber-100 font-bold mt-1">
                      {totals.maintenance.count} intervention{totals.maintenance.count > 1 ? 's' : ''}
                    </div>
                  </div>
                </>
              ))}

            </div>

            {/* Onglets */}
            <div className="flex border-b border-slate-200 bg-white p-1 rounded-2xl shadow-xs gap-1.5">
              {TABS.map(tab => {
                const TabIcon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex-1 py-3 text-[10px] md:text-[11px] font-extrabold uppercase tracking-wider transition-all duration-300 rounded-xl flex items-center justify-center gap-2 cursor-pointer ${
                      activeTab === tab.id
                        ? 'bg-[#b8860b] text-white shadow-xs font-black'
                        : 'text-slate-500 hover:text-[#b8860b] hover:bg-amber-50/40 font-semibold'
                    }`}
                  >
                    <TabIcon className={`w-3.5 h-3.5 ${activeTab === tab.id ? 'opacity-100' : 'opacity-60'}`} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tableaux par poste */}
            <div className="space-y-6">
              {blocks.map(post => (
                <div key={post.key} className="bg-white border border-slate-100 rounded-2xl shadow-xs overflow-hidden">
                  <div className="bg-white p-5 flex flex-col items-center justify-center select-none border-b border-slate-100">
                    <h4 className="text-[12px] font-black uppercase tracking-[0.2em] flex items-center gap-2">
                      <Clock className="w-4 h-4 text-[#b8860b]" />
                      <span className="bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                        {post.label}
                      </span>
                    </h4>
                    <div className="w-16 h-[1.5px] bg-gradient-to-r from-transparent via-[#b8860b]/35 to-transparent mt-1.5 mb-2.5" />
                    {post.chiefName && (
                      <div className="text-[9.5px] font-bold text-[#b8860b] uppercase bg-amber-50/50 px-3 py-1 border border-amber-200/40 rounded-lg flex items-center gap-1.5">
                        <HardHat className="w-3 h-3 text-[#b8860b]" />
                        <span>Chef de poste : <strong>{post.chiefName}{post.chiefMatricule ? ` (${post.chiefMatricule})` : ''}</strong></span>
                      </div>
                    )}
                  </div>
                  {renderPostBody(post)}
                </div>
              ))}
            </div>

          </div>
        )
      )}

      {/* ═══ VUE MENSUELLE ═══ */}
      {reportType === 'month' && (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100">
            <h3 className="text-[12px] font-black uppercase tracking-wider text-slate-700 flex flex-wrap items-center gap-2">
              Synthèse mensuelle — {monthLabel(filterMonth)}
              {monthClosed && (
                <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase text-red-700 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded">
                  <Lock className="w-3 h-3" /> Clôturé
                </span>
              )}
            </h3>
            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider mt-0.5">
              {monthClosed
                ? `Période clôturée : ${dateFr(monthPeriod.start)} → ${dateFr(monthPeriod.end)}`
                : `Période en cours : ${dateFr(monthPeriod.start)} → ${dateFr(monthPeriod.end)}`}
              {monthSummaries.length > 0 && ` · ${monthTotals.sealed} jour${monthTotals.sealed > 1 ? 's' : ''} scellé${monthTotals.sealed > 1 ? 's' : ''}`}
              {monthTotals.missing > 0 && ` · ${monthTotals.missing} non réalisé${monthTotals.missing > 1 ? 's' : ''}`}
            </p>
          </div>
          {monthSummaries.length === 0 ? (
            <div className="p-12 text-center text-[10px] font-black uppercase text-slate-400">
              Aucun registre scellé ni journée planifiée sur cette période.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-[#0f172a] text-white text-[9.5px] font-extrabold uppercase tracking-wider">
                    <th className="p-3 border-r border-slate-700/50 text-[#ffd700]">Date</th>
                    <th className="p-3 border-r border-slate-700/50 text-slate-300">Statut</th>
                    <th className="p-3 border-r border-slate-700/50 text-amber-200 text-center">Métrage prévu (m)</th>
                    <th className="p-3 border-r border-slate-700/50 text-emerald-200 text-center">Métrage réalisé (m)</th>
                    <th className="p-3 border-r border-slate-700/50 text-sky-200 text-center">Volume déblayé (m³)</th>
                    <th className="p-3 border-r border-slate-700/50 text-slate-300 text-center">Wagons prévus</th>
                    <th className="p-3 border-r border-slate-700/50 text-emerald-200 text-center">Wagons réalisés</th>
                    <th className="p-3 border-r border-slate-700/50 text-amber-200 text-center">ANFO (kg)</th>
                    <th className="p-3 border-r border-slate-700/50 text-amber-200 text-center">Tovex (kg)</th>
                    <th className="p-3 border-r border-slate-700/50 text-slate-300 text-center">Amorces (u.)</th>
                    <th className="p-3 text-slate-300">Saisi par</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthSummaries.map(day => {
                    const mRate = rateOf(day.totalMeterageRealised, day.totalMeteragePlanned);
                    const wRate = rateOf(day.totalWagonsRealised, day.totalWagonsPlanned);
                    const notDone = day.status === 'non_realise';
                    const operator = String(prodByDate.get(day.date)?.operator || '').split('@')[0];
                    return (
                      <tr key={day.id} className={`transition-colors ${notDone ? 'bg-red-50/30' : 'hover:bg-slate-50/40'}`}>
                        <td className="p-3 font-mono font-bold text-slate-800 border-r border-slate-100">
                          <button
                            type="button"
                            onClick={() => { setFilterDate(day.date); setReportType('day'); }}
                            className="underline decoration-dotted underline-offset-2 hover:text-[#b8860b] cursor-pointer"
                            title="Ouvrir le rapport de ce jour"
                          >
                            {dateFr(day.date)}
                          </button>
                        </td>
                        <td className="p-3 border-r border-slate-100">
                          <span className={`inline-flex px-2 py-0.5 border text-[8.5px] font-black uppercase rounded ${notDone ? TONE_BADGE.bad : TONE_BADGE.ok}`}>
                            {notDone ? 'Non réalisé' : 'Scellé'}
                          </span>
                        </td>
                        <td className="p-3 text-center font-mono text-slate-400 border-r border-slate-100">
                          {day.totalMeteragePlanned > 0 ? toFixedFr(day.totalMeteragePlanned, 1) : '—'}
                        </td>
                        <td className="p-3 text-center border-r border-slate-100">
                          <span className={`font-mono font-extrabold ${TONE_TEXT[rateTone(mRate)]}`}>
                            {toFixedFr(day.totalMeterageRealised, 1)}
                            {mRate !== null && ' '}
                            {mRate !== null && <span className="text-[9px] ml-1 font-bold">({pctText(mRate)})</span>}
                          </span>
                        </td>
                        <td className="p-3 text-center font-mono text-sky-700 font-bold border-r border-slate-100">
                          {toFixedFr(day.totalDeblayageRealised, 1)}
                        </td>
                        <td className="p-3 text-center font-mono text-slate-400 border-r border-slate-100">
                          {day.totalWagonsPlanned > 0 ? fmtNum(day.totalWagonsPlanned, 0) : '—'}
                        </td>
                        <td className="p-3 text-center border-r border-slate-100">
                          <span className={`font-mono font-extrabold ${TONE_TEXT[rateTone(wRate)]}`}>
                            {fmtNum(day.totalWagonsRealised, 0)}
                            {wRate !== null && ' '}
                            {wRate !== null && <span className="text-[9px] ml-1 font-bold">({pctText(wRate)})</span>}
                          </span>
                        </td>
                        <td className="p-3 text-center font-mono text-amber-700 font-bold border-r border-slate-100">{fmtKg(day.totalAnfo)}</td>
                        <td className="p-3 text-center font-mono text-amber-600 font-bold border-r border-slate-100">{toFixedFr(day.totalTovex, 2)}</td>
                        <td className="p-3 text-center font-mono text-slate-600 font-bold border-r border-slate-100">{fmtNum(day.totalAmorces, 0)}</td>
                        <td className="p-3 text-[10px] text-slate-500 font-bold uppercase">{notDone ? '—' : (operator || '—')}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t-2 border-slate-200 font-black text-[10.5px]">
                    <td className="p-3 text-slate-600 uppercase tracking-wider border-r border-slate-200" colSpan={2}>Total mois</td>
                    <td className="p-3 text-center font-mono text-slate-500 border-r border-slate-200">
                      {monthTotals.metPlan > 0 ? `${toFixedFr(monthTotals.metPlan, 1)} m` : '—'}
                    </td>
                    <td className="p-3 text-center border-r border-slate-200">
                      <span className={`font-mono ${TONE_TEXT[rateTone(rateOf(monthTotals.metReal, monthTotals.metPlan))]}`}>
                        {toFixedFr(monthTotals.metReal, 1)} m
                        {monthTotals.metPlan > 0 && ' '}
                        {monthTotals.metPlan > 0 && (
                          <span className="text-[9px] ml-1 font-bold">({pctText(rateOf(monthTotals.metReal, monthTotals.metPlan))})</span>
                        )}
                      </span>
                    </td>
                    <td className="p-3 text-center font-mono text-sky-700 border-r border-slate-200">{toFixedFr(monthTotals.dlbReal, 1)} m³</td>
                    <td className="p-3 text-center font-mono text-slate-500 border-r border-slate-200">
                      {monthTotals.wagPlan > 0 ? fmtNum(monthTotals.wagPlan, 0) : '—'}
                    </td>
                    <td className="p-3 text-center border-r border-slate-200">
                      <span className={`font-mono ${TONE_TEXT[rateTone(rateOf(monthTotals.wagReal, monthTotals.wagPlan))]}`}>
                        {fmtNum(monthTotals.wagReal, 0)}
                        {monthTotals.wagPlan > 0 && ' '}
                        {monthTotals.wagPlan > 0 && (
                          <span className="text-[9px] ml-1 font-bold">({pctText(rateOf(monthTotals.wagReal, monthTotals.wagPlan))})</span>
                        )}
                      </span>
                    </td>
                    <td className="p-3 text-center font-mono text-amber-700 border-r border-slate-200">{fmtKg(monthTotals.anfo)} kg</td>
                    <td className="p-3 text-center font-mono text-amber-700 border-r border-slate-200">{toFixedFr(monthTotals.tovex, 2)} kg</td>
                    <td className="p-3 text-center font-mono text-slate-600 border-r border-slate-200">{fmtNum(monthTotals.amorces, 0)}</td>
                    <td className="p-3" />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      <MonthClosurePanel />

    </div>
  );
};
