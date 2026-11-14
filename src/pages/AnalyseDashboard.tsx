import React, { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { recordSectorOf } from '../lib/sectorAggregates';
import { summarizeDay } from '../lib/daySummaries';
import { 
  Calendar,
  Layers,
  HardHat,
  Bomb,
  Truck,
  Cpu,
  AlertTriangle,
  CheckCircle,
  Gauge,
  Workflow,
  Tractor,
  Train,
  Wrench,
  TrendingUp,
  Filter,
  Award,
  Activity,
  ShieldAlert,
  Sparkles,
  FileText,
  ArrowRight
} from 'lucide-react';
import { collection, query, onSnapshot, where, doc } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { CausesChart } from '../components/CausesChart';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { format, parseISO, eachDayOfInterval } from 'date-fns';
import { fr } from 'date-fns/locale';
import { getMonthPeriod, monthKeyForDate, previousMonthKey } from '../lib/closurePeriods';
import { serverNow } from '../lib/serverClock';
import { plannedMeterageOf, planningIdForProductionDate, productionDateForPlanningId } from '../lib/plannedMeterage';
import { buildAlignedDays, type AlignedDay } from '../lib/alignedDays';
import { findChantierForRow, rowReal, chantierStartDate } from '../lib/chantierProgress';
import { generateOperationalAlerts, severityOrder, RED_BELOW_PCT, type AlertItem } from '../lib/operationalAlerts';
import { isSealedRegister } from '../lib/registerStatus';
import { isMaintenanceRowFilled, maintenanceReelOf, maintenanceHoursOf } from '../lib/maintenanceRows';
import { GAP_KIND_LABELS, MINAGE_ACTIVITY, type MinageGapKind } from '../lib/nonRealisation';
import { 
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  AreaChart,
  Area
} from 'recharts';
import bannerExcellenceImg from '../assets/images/Banner excellence.jpg';
import { classifyYield, normalizeBarType, countsInYieldAverage } from '../lib/yieldClassification';
import { YieldByBar } from '../components/YieldByBar';
import { RankBadge } from '../components/RankBadge';
import { explosifsEcartState, EXPLOSIFS_ECART_LABEL, gabaritOfMinageRow } from '../lib/explosifsDeviation';
import { getExplosifsData } from './TechniqueMiniere/explosifsCalc';
import { fmtNum, fmtKg, fmtTovexKg, chartTooltipFormatter, toFixedFr, axisTickFr } from '../lib/formatNumber';

const SectorsCompare = lazy(() => import('../components/SectorsCompare').then(m => ({ default: m.SectorsCompare })));
const GlobalRankings = lazy(() => import('../components/GlobalRankings').then(m => ({ default: m.GlobalRankings })));
const HistoryTrends = lazy(() => import('../components/HistoryTrends').then(m => ({ default: m.HistoryTrends })));
const ChantierAnalysisPremium = lazy(() => import('../components/ChantierAnalysisPremium').then(m => ({ default: m.ChantierAnalysisPremium })));
const BureImiterEstPremium = lazy(() => import('../components/BureImiterEstPremium').then(m => ({ default: m.BureImiterEstPremium })));
const SmartAlertsCenter = lazy(() => import('../components/SmartAlertsCenter').then(m => ({ default: m.SmartAlertsCenter })));
const PredictiveIntelligencePremium = lazy(() => import('../components/PredictiveIntelligencePremium').then(m => ({ default: m.PredictiveIntelligencePremium })));
const RHDossiersPremium = lazy(() => import('../components/RHDossiersPremium').then(m => ({ default: m.RHDossiersPremium })));
import { 
  calculateMinerStats, 
  calculateDriverStats, 
  calculateChiefStats, 
  calculateAssistantMinerStats 
} from '../lib/rhCalculations';
import { subscribeShared } from '../lib/sharedData';

// Onglets qui dépendent de la période choisie en haut de page (les autres lisent tout l'historique)
const PERIOD_TABS: string[] = ['cockpit', 'secteurs', 'rh', 'materiel', 'sectors_compare', 'rankings', 'bure'];

// Causes des explications de non-réalisation du FORAGE & MINAGE (règle actuelle + anciennes causes encore en base)
const CAUSE_COLORS: Record<string, string> = {
  'barre_conique_cassee': '#F59E0B',
  'taillant_casse': '#059669',
  'non_respect_alignement_trous': '#BE185D',
  'non_respect_methodes_forage': '#7C3AED',
  'roches_dures': '#9E1A1A',
  'panne_engin': '#B8860B',
  'manque_personnel': '#00BFFF',
  'chantier_danger': '#EF4444',
  'taillant_mauvais_etat': '#10B981',
  'autre': '#94A3B8'
};

interface CauseSlice { id: string; name: string; value: number; color: string; }

// Pastille de couleur des secteurs : classes écrites en entier (Tailwind ne génère pas `bg-${couleur}-500`)
const SECTOR_DOT_CLASS: Record<string, string> = {
  sky: 'bg-sky-500',
  red: 'bg-red-500',
  teal: 'bg-teal-500'
};

/** 'YYYY-MM' -> 'octobre 2026' */
const monthLabelFr = (key: string): string => {
  const [y, m] = (key || '').split('-').map(Number);
  if (!y || !m) return key;
  return format(new Date(y, m - 1, 1), 'MMMM yyyy', { locale: fr });
};

/** Même règle partout : un chantier ou un conducteur sans production depuis 4 jours d'exploitation ou plus est signalé. */
const INACTIVITY_DAYS = 4;

const dayNum = (s: string): number => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000 : NaN;
};

/** Taux de réalisation affiché : « sans prévu » quand rien n'était planifié (pas de faux 100 %). */
const pctText = (rate: number | null): string => (rate === null ? 'sans prévu' : `${rate.toFixed(0)}%`);

/** 'YYYY-MM-DD' -> 'jj/mm/aaaa' */
const dateFr = (iso: string): string => {
  try { return format(parseISO(iso), 'dd/MM/yyyy'); } catch { return iso; }
};

export interface AnalyseDashboardProps {
  pillar?: 'strategie' | 'terrain' | 'rh' | 'logistique';
}

export const AnalyseDashboard: React.FC<AnalyseDashboardProps> = ({ pillar }) => {
  const { user } = useAuth();
  const [reportType, setReportType] = useState<'day' | 'month'>('month');
  const [filterDate, setFilterDate] = useState(format(new Date(serverNow()), 'yyyy-MM-dd'));
  // Mois de départ provisoire (calendaire) : remplacé par le mois d'exploitation en cours dès que les clôtures sont lues
  const [filterMonth, setFilterMonth] = useState(format(new Date(serverNow()), 'yyyy-MM'));
  const [closures, setClosures] = useState<Record<string, any>>({});
  const [closuresLoaded, setClosuresLoaded] = useState(false);
  const monthInitRef = useRef(false);
  
  // Set default active tab based on pillar if provided, otherwise default to 'cockpit'
  const defaultTab = useMemo(() => {
    if (pillar === 'strategie') return 'cockpit';
    if (pillar === 'terrain') return 'chantiers_premium';
    if (pillar === 'rh') return 'rh_premium';
    if (pillar === 'logistique') return 'materiel';
    return 'cockpit';
  }, [pillar]);

  // Tabs State
  const [activeTab, setActiveTab] = useState<'cockpit' | 'alerts' | 'predictive' | 'chantiers_premium' | 'rh_premium' | 'sectors_compare' | 'rankings' | 'trends' | 'bure' | 'secteurs' | 'rh' | 'materiel' | 'causes'>(defaultTab);
  const [selectedBriefingActor, setSelectedBriefingActor] = useState<'dg' | 'dt' | 'smi' | 'expert'>('expert');
  const [showAlerts, setShowAlerts] = useState(false);
  // Périmètre des alertes : la période choisie en haut de page, ou tout l'historique
  const [alertScope, setAlertScope] = useState<'period' | 'all'>('period');

  // Sync activeTab when pillar or defaultTab changes
  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab]);
  const [hrSearchMatricule, setHrSearchMatricule] = useState('');
  
  // Drilldown sub-filters inside Secteurs tab
  const [selectedPosteFilter, setSelectedPosteFilter] = useState<'Tous' | 'Poste 1' | 'Poste 2' | 'Poste 3'>('Tous');

  // Database States
  const [chantiers, setChantiers] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [allPlanningSheets, setAllPlanningSheets] = useState<any[]>([]);
  const [allProductionDocs, setAllProductionDocs] = useState<any[]>([]);
  const [platformSettings, setPlatformSettings] = useState<any>({});
  const [loading, setLoading] = useState(true);

  // Causes States & Config
  const [selectedCauseMonth, setSelectedCauseMonth] = useState(format(new Date(serverNow()), 'yyyy-MM'));
  const [selectedCauseKind, setSelectedCauseKind] = useState<'all' | MinageGapKind>('all');

  const [globalCausesData, setGlobalCausesData] = useState<CauseSlice[]>([]);
  const [voleeRateeCausesData, setVoleeRateeCausesData] = useState<CauseSlice[]>([]);
  const [rendementFaibleCausesData, setRendementFaibleCausesData] = useState<CauseSlice[]>([]);
  const [unjustifiedCount, setUnjustifiedCount] = useState(0);

  useEffect(() => {
    if (!user || activeTab !== 'causes') return;

    // Période réelle du mois (Règle B : clôture à date variable), et non le mois calendaire
    const { start: startStr, end: endStr } = getMonthPeriod(selectedCauseMonth, closures);

    const q = query(
      collection(db, 'non_realisation_explanations'),
      where('date', '>=', startStr),
      where('date', '<=', endStr)
    );

    const unsub = onSnapshot(q, (snap) => {
      // Forage & Minage uniquement. Seules les explications avec une cause enregistrée entrent dans les camemberts ;
      // les « non justifiées » sont comptées à part.
      const all = snap.docs.map(d => d.data()).filter(e => !e.activity || e.activity === MINAGE_ACTIVITY);
      const explanations = all.filter(e => e.status === 'explained' && e.cause);
      setUnjustifiedCount(all.filter(e => e.status === 'unjustified').length);

      const groupByCause = (kind?: MinageGapKind): CauseSlice[] => {
        const filtered = kind ? explanations.filter(e => e.gapType === kind) : explanations;

        const grouped = filtered.reduce((acc, exp) => {
          const cause = exp.cause;
          if (!acc[cause]) {
            acc[cause] = {
              id: cause,
              name: exp.causeLabel || cause,
              value: 0,
              color: CAUSE_COLORS[cause] || '#94A3B8'
            };
          }
          acc[cause].value++;
          return acc;
        }, {} as Record<string, CauseSlice>);

        return Object.values(grouped).sort((a, b) => b.value - a.value);
      };

      setGlobalCausesData(groupByCause());
      setVoleeRateeCausesData(groupByCause('volee_ratee'));
      setRendementFaibleCausesData(groupByCause('rendement_faible'));
    }, (err) => {
      handleFirestoreError(err, OperationType.GET, 'non_realisation_explanations');
    });

    return () => unsub();
  }, [user, activeTab, selectedCauseMonth, closures]);

  const getTop3Causes = (kind: MinageGapKind) => {
    const data = kind === 'volee_ratee' ? voleeRateeCausesData : rendementFaibleCausesData;
    const total = data.reduce((sum, d) => sum + d.value, 0);

    return data.slice(0, 3).map(d => ({
      id: d.id,
      label: d.name,
      count: d.value,
      percentage: total > 0 ? Math.round((d.value / total) * 100) : 0
    }));
  };

  // 12 derniers mois d'exploitation, à partir du mois EN COURS selon la Règle B (clôture variable)
  const last12Months = useMemo(() => {
    const months: { value: string; label: string }[] = [];
    let key = monthKeyForDate(format(new Date(serverNow()), 'yyyy-MM-dd'), closures);
    for (let i = 0; i < 12; i++) {
      months.push({ value: key, label: monthLabelFr(key) });
      key = previousMonthKey(key);
    }
    return months;
  }, [closures]);

  const selectedCauseMonthLabel = useMemo(() => {
    const match = last12Months.find(m => m.value === selectedCauseMonth);
    return match ? match.label : selectedCauseMonth;
  }, [selectedCauseMonth, last12Months]);

  // Inject animations
  useEffect(() => {
    const styleEl = document.createElement('style');
    styleEl.innerHTML = `
      @keyframes shimmer {
        0% { background-position: -200% center; }
        100% { background-position: 200% center; }
      }
      @keyframes subtleGlow {
        0%, 100% { opacity: 0.4; }
        50% { opacity: 0.9; }
      }
      .gold-title {
        font-size: 24px;
        font-weight: 900;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        background: linear-gradient(90deg, #475569 0%, #b8860b 20%, #ffd700 35%, #e5c158 50%, #ffd700 65%, #b8860b 80%, #475569 100%);
        background-size: 200% auto;
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
        background-clip: text;
        animation: shimmer 4s linear infinite;
      }
      .subtle-glow-line {
        height: 1px;
        background: linear-gradient(90deg, transparent, #b8860b, #ffd700, #b8860b, transparent);
        animation: subtleGlow 3s ease-in-out infinite;
      }
    `;
    document.head.appendChild(styleEl);
    return () => {
      if (document.head.contains(styleEl)) {
        document.head.removeChild(styleEl);
      }
    };
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'platform_settings', 'config'), (snap) => {
      if (snap.exists()) setPlatformSettings(snap.data());
    }, () => {});
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'closures'), (snap) => {
      setClosures(snap.exists() ? snap.data() : {});
      setClosuresLoaded(true);
    }, () => { setClosures({}); setClosuresLoaded(true); });
    return () => unsub();
  }, []);

  // Une seule fois, dès que les clôtures sont connues : on ouvre sur le mois d'exploitation EN COURS (Règle B),
  // pas sur le mois calendaire (ex. clôture du 26 : le 28 appartient déjà au mois suivant).
  useEffect(() => {
    if (!closuresLoaded || monthInitRef.current) return;
    monthInitRef.current = true;
    const key = monthKeyForDate(format(new Date(serverNow()), 'yyyy-MM-dd'), closures);
    setFilterMonth(key);
    setSelectedCauseMonth(key);
  }, [closuresLoaded, closures]);

  // Firestore Subscriptions
  useEffect(() => {
    if (!user) return;
    setLoading(true);
    const unsubChantiers = subscribeShared('chantiers', {}, (docs) => {
      setChantiers(docs);
    }, (err) => {
      console.warn("AnalyseDashboard: Error loading chantiers", err);
    });
    // Abonnements partagés (lib/sharedData.ts). Les onglets Tendances, Prédictif et Classements lisent tout l'historique :
    // pas de fenêtre ici, mais un seul abonnement commun avec les autres pages.
    const unsubRH = subscribeShared('personnel', {}, (docs) => {
      setEmployees(docs);
    }, (err) => {
      console.warn("AnalyseDashboard: Error loading personnel", err);
    });
    const unsubPlannings = subscribeShared('daily_planning_sheets', {}, (docs) => {
      setAllPlanningSheets(docs);
    }, (err) => {
      console.warn("AnalyseDashboard: Error loading daily_planning_sheets", err);
    });
    const unsubProd = subscribeShared('production', {}, (docs) => {
      // Analyse = registres SCELLÉS uniquement : un brouillon ne doit jamais gonfler ni fausser les chiffres
      setAllProductionDocs(docs.filter(isSealedRegister));
      setLoading(false);
    }, (err) => {
      console.warn("AnalyseDashboard: Error loading production", err);
      setLoading(false);
    });

    return () => {
      unsubChantiers();
      unsubRH();
      unsubPlannings();
      unsubProd();
    };
  }, [user]);

  // MEMORY INDEX MAPS FOR INSTANT O(1) LOOKUPS
  const chantiersMap = useMemo(() => new Map(chantiers.map(c => [c.id, c])), [chantiers]);
  const employeesMap = useMemo(() => new Map(employees.map(e => [e.matricule?.toUpperCase() || '', e])), [employees]);
  const productionMap = useMemo(() => new Map(allProductionDocs.map(d => [d.id, d])), [allProductionDocs]);
  const planningMap = useMemo(() => new Map(allPlanningSheets.map(d => [d.id, d])), [allPlanningSheets]);

  // Resolvers using memory indexes
  const getChantierName = (id: string) => {
    if (!id) return 'N/A';
    if (id.startsWith('stock_')) return id.replace('stock_', 'STOCK : ').toUpperCase();
    const match = chantiersMap.get(id);
    return match ? match.name : id;
  };

  const getPersonnelName = (matricule: string) => {
    if (!matricule) return '';
    const match = employeesMap.get(matricule.toUpperCase().trim());
    return match ? `${match.nom} ${match.prenom}` : matricule;
  };

  const isTargetSector = (sector: string) => {
    const s = (sector || '').trim().toLowerCase();
    return s === 'imiter 2' || s === 'imiter 1' || s === 'imiter est' || s === 'bure imiter est' || s === 'imiter est bure';
  };

  // Secteur d'une ligne : le chantier porte la classification la plus fine (même règle que toutes les pages d'Analyse)
  const getRecordSectorGroup = (rec: any): string => recordSectorOf(rec, chantiers);

  const getDurationInHours = (start: string, end: string) => {
    try {
      if (!start || !end) return 8;
      const [h1, m1] = start.split(':').map(Number);
      const [h2, m2] = end.split(':').map(Number);
      let diffMin = (h2 * 60 + m2) - (h1 * 60 + m1);
      if (diffMin < 0) diffMin += 24 * 60;
      return diffMin / 60;
    } catch (e) {
      return 8;
    }
  };

  // Avancée théorique par barre (Administration) : sert uniquement quand une ligne de planning n'a pas de métrage
  const advances = useMemo(() => ({
    advance_18m: platformSettings?.advance_18m,
    advance_24m: platformSettings?.advance_24m
  }), [platformSettings?.advance_18m, platformSettings?.advance_24m]);

  // MEMOIZED Main Aggregator Engine
  const { wagonsTargetForRegister } = usePlatformSettings();

  const metrics = useMemo(() => {
    const todayStr = format(new Date(serverNow()), 'yyyy-MM-dd');
    // Même règle de jours que toutes les pages d'Analyse (lib/alignedDays.ts)
    const alignedDays: AlignedDay[] = buildAlignedDays({
      reportType, filterDate, filterMonth, closures,
      productionDocs: allProductionDocs, planningSheets: allPlanningSheets, todayStr
    });

    let totalRealMeterage = 0;
    let totalPlanMeterage = 0;
    let totalRealRounds = 0;
    let realMeterage18 = 0;
    let realRounds18 = 0;
    let realMeterage24 = 0;
    let realRounds24 = 0;
    let totalPlanRounds = 0;
    let totalRealAnfo = 0;
    let totalPlanAnfo = 0;
    let totalRealTovex = 0;
    let totalPlanTovex = 0;

    let totalRealVolume = 0;
    let totalPlanVolume = 0;

    let totalRealWagons = 0;
    let totalPlanWagons = 0;
    let totalRealSterile = 0;
    let totalExtractionHours = 0;

    const uniqueRealAgents = new Set<string>();
    const uniquePlanAgents = new Set<string>();

    // Maintenance : seulement les heures RÉELLES (le suivi de la maintenance est sur une autre plateforme).
    let totalRealMaintHours = 0;

    // Série journalière (graphiques du mois) : alimentée par la MÊME boucle que les totaux, donc toujours identique aux KPI
    const daily: Record<string, { realMet: number; planMet: number; realWag: number; planWag: number }> = {};

    const consolidatedMinageRows: any[] = [];
    // Prévu de forage par secteur : MÊME source que le prévu total (fiche de planning, sinon plan recopié dans le registre)
    const consolidatedPlanMinage: { sectorGroup: string; planMet: number }[] = [];
    const consolidatedPlanDeblayage: { sectorGroup: string; planVol: number }[] = [];
    const consolidatedDeblayageRows: any[] = [];
    const consolidatedExtractionRows: any[] = [];
    const consolidatedMaintenanceRows: any[] = [];

    const addAgent = (set: Set<string>, matricule: any) => {
      if (typeof matricule === 'string' && matricule.trim() !== '') {
        set.add(matricule.trim().toUpperCase());
      }
    };

    alignedDays.forEach((day) => {
      const { prodDate, prodDoc, planDoc } = day;
      const dayAgg = daily[prodDate] = { realMet: 0, planMet: 0, realWag: 0, planWag: 0 };
      // Minage
      if (prodDoc && prodDoc.postes) {
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const rows = prodDoc.postes[pKey]?.minage || [];
          rows.forEach((r: any) => {
            const sector = getRecordSectorGroup(r);
            if (!isTargetSector(sector)) return;
            const reel = r.reel || r || {};
            const plan = r.plan || {};
            totalRealMeterage += Number(reel.realMeterage || 0);
            dayAgg.realMet += Number(reel.realMeterage || 0);
            totalRealRounds += Number(reel.realRounds || 0);
            // Cumul par barre : 1.8m et 2.4m ne sont jamais mélangées dans une moyenne
            if (countsInYieldAverage(Number(reel.realMeterage || 0), Number(reel.realRounds || 0), reel.volee_ratee)) {
              if (normalizeBarType(reel.barType || plan.barType) === '2.4m') {
                realMeterage24 += Number(reel.realMeterage || 0);
                realRounds24 += Number(reel.realRounds || 0);
              } else {
                realMeterage18 += Number(reel.realMeterage || 0);
                realRounds18 += Number(reel.realRounds || 0);
              }
            }
            totalRealAnfo += Number(reel.anfo || 0);
            totalRealTovex += Number(reel.tovex || 0);
            addAgent(uniqueRealAgents, reel.minerMatricule);
            addAgent(uniqueRealAgents, reel.assistantMatricule);

            consolidatedMinageRows.push({
              ...r,
              date: prodDate,
              poste: pKey === 'poste1' ? 'Poste 1' : pKey === 'poste2' ? 'Poste 2' : 'Poste 3',
              sectorGroup: sector,
              reel,
              plan
            });
          });
        });
      }

      if (planDoc && planDoc.postes) {
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const rows = planDoc.postes[pKey]?.minage || [];
          rows.forEach((r: any) => {
            const sector = getRecordSectorGroup(r);
            if (!isTargetSector(sector)) return;
            consolidatedPlanMinage.push({ sectorGroup: sector, planMet: plannedMeterageOf(r, advances) });
            totalPlanMeterage += plannedMeterageOf(r, advances);
            dayAgg.planMet += plannedMeterageOf(r, advances);
            totalPlanRounds += Number(r.plannedRounds || 0);
            totalPlanAnfo += Number(r.anfo || 0);
            totalPlanTovex += Number(r.tovex || 0);
            addAgent(uniquePlanAgents, r.minerMatricule);
            addAgent(uniquePlanAgents, r.assistantMatricule);
          });
        });
      } else if (prodDoc && prodDoc.postes) {
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const rows = prodDoc.postes[pKey]?.minage || [];
          rows.forEach((r: any) => {
            const sector = getRecordSectorGroup(r);
            if (!isTargetSector(sector)) return;
            const plan = r.plan || {};
            consolidatedPlanMinage.push({ sectorGroup: sector, planMet: plannedMeterageOf(plan, advances) });
            totalPlanMeterage += plannedMeterageOf(plan, advances);
            dayAgg.planMet += plannedMeterageOf(plan, advances);
            totalPlanRounds += Number(plan.plannedRounds || 0);
            totalPlanAnfo += Number(plan.anfo || 0);
            totalPlanTovex += Number(plan.tovex || 0);
            addAgent(uniquePlanAgents, plan.minerMatricule);
            addAgent(uniquePlanAgents, plan.assistantMatricule);
          });
        });
      }

      // Deblayage
      if (prodDoc && prodDoc.postes) {
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const rows = prodDoc.postes[pKey]?.deblayage || [];
          rows.forEach((r: any) => {
            const sector = getRecordSectorGroup(r);
            if (!isTargetSector(sector)) return;
            const reel = r.reel || r || {};
            const plan = r.plan || {};
            totalRealVolume += Number(reel.volumeEstimated || 0);
            addAgent(uniqueRealAgents, reel.driverMatricule);

            consolidatedDeblayageRows.push({
              ...r,
              date: prodDate,
              poste: pKey === 'poste1' ? 'Poste 1' : pKey === 'poste2' ? 'Poste 2' : 'Poste 3',
              sectorGroup: sector,
              reel,
              plan
            });
          });
        });
      }

      if (planDoc && planDoc.postes) {
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const rows = planDoc.postes[pKey]?.deblayage || [];
          rows.forEach((r: any) => {
            const sector = getRecordSectorGroup(r);
            if (!isTargetSector(sector)) return;
            consolidatedPlanDeblayage.push({ sectorGroup: sector, planVol: Number(r.volumeEstimated || 0) });
            totalPlanVolume += Number(r.volumeEstimated || 0);
            addAgent(uniquePlanAgents, r.driverMatricule);
          });
        });
      } else if (prodDoc && prodDoc.postes) {
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const rows = prodDoc.postes[pKey]?.deblayage || [];
          rows.forEach((r: any) => {
            const sector = getRecordSectorGroup(r);
            if (!isTargetSector(sector)) return;
            const plan = r.plan || {};
            consolidatedPlanDeblayage.push({ sectorGroup: sector, planVol: Number(plan.volumeEstimated || 0) });
            totalPlanVolume += Number(plan.volumeEstimated || 0);
            addAgent(uniquePlanAgents, plan.driverMatricule);
          });
        });
      }

      // Extraction (Wagons)
      if (prodDoc && prodDoc.postes) {
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const rows = prodDoc.postes[pKey]?.extraction || [];
          rows.forEach((r: any) => {
            const reel = r.reel || r || {};
            const plan = r.plan || {};
            const actW = Number(reel.wagonsActual || r.wagonsActual || 0);
            totalRealWagons += actW;
            dayAgg.realWag += actW;
            totalRealSterile += actW; // stérile = nombre de wagons réalisés (valeur unique)

            const duration = getDurationInHours(reel.startTime || r.startTime || '06:00', reel.endTime || r.endTime || '14:00');
            totalExtractionHours += duration;

            addAgent(uniqueRealAgents, reel.treuilliste);
            addAgent(uniqueRealAgents, reel.equipier1);
            addAgent(uniqueRealAgents, reel.equipier2);
            addAgent(uniqueRealAgents, reel.equipier3);
            addAgent(uniqueRealAgents, reel.equipier4);

            consolidatedExtractionRows.push({
              ...r,
              date: prodDate,
              poste: pKey === 'poste1' ? 'Poste 1' : pKey === 'poste2' ? 'Poste 2' : 'Poste 3',
              reel,
              plan
            });
          });
        });
      }

      // Wagons prévus : même calcul que le Rapport consolidé et Analytics (vraie équipe d'extraction uniquement,
      // jours planifiés sans registre scellé compris, comme pour le métrage prévu)
      const dayWagonsPlan = summarizeDay(day, { advances, wagonsTargetOf: wagonsTargetForRegister }).totalWagonsPlanned;
      totalPlanWagons += dayWagonsPlan;
      dayAgg.planWag = dayWagonsPlan;

      if (planDoc && planDoc.postes) {
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const rows = planDoc.postes[pKey]?.extraction || [];
          rows.forEach((r: any) => {
            addAgent(uniquePlanAgents, r.treuilliste);
            addAgent(uniquePlanAgents, r.equipier1);
            addAgent(uniquePlanAgents, r.equipier2);
            addAgent(uniquePlanAgents, r.equipier3);
            addAgent(uniquePlanAgents, r.equipier4);
          });
        });
      } else if (prodDoc && prodDoc.postes) {
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const rows = prodDoc.postes[pKey]?.extraction || [];
          rows.forEach((r: any) => {
            const plan = r.plan || {};
            addAgent(uniquePlanAgents, plan.treuilliste);
            addAgent(uniquePlanAgents, plan.equipier1);
            addAgent(uniquePlanAgents, plan.equipier2);
            addAgent(uniquePlanAgents, plan.equipier3);
            addAgent(uniquePlanAgents, plan.equipier4);
          });
        });
      }

      // Maintenance
      if (prodDoc && prodDoc.postes) {
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const rows = prodDoc.postes[pKey]?.maintenance || [];
          rows.forEach((r: any) => {
            // Les lignes vides du tableau de saisie ne sont pas des interventions
            if (!isMaintenanceRowFilled(r)) return;
            const reel = maintenanceReelOf(r);
            const plan = r.plan || {};
            totalRealMaintHours += maintenanceHoursOf(r);
            addAgent(uniqueRealAgents, reel.agentMatricule || reel.mechanicMatricule);

            consolidatedMaintenanceRows.push({
              ...r,
              date: prodDate,
              poste: pKey === 'poste1' ? 'Poste 1' : pKey === 'poste2' ? 'Poste 2' : 'Poste 3',
              reel,
              plan
            });
          });
        });
      }

      if (planDoc && planDoc.postes) {
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const rows = planDoc.postes[pKey]?.maintenance || [];
          rows.forEach((r: any) => {
            addAgent(uniquePlanAgents, r.agentMatricule || r.mechanicMatricule);
          });
        });
      } else if (prodDoc && prodDoc.postes) {
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const rows = prodDoc.postes[pKey]?.maintenance || [];
          rows.forEach((r: any) => {
            const plan = r.plan || {};
            addAgent(uniquePlanAgents, plan.agentMatricule || plan.mechanicMatricule);
          });
        });
      }
    });

    // Le Bure Imiter Est est un bure situé DANS le secteur Imiter Est : ses lignes comptent donc dans Imiter Est,
    // et « Bure Imiter Est » n'en est qu'un focus (sous-ensemble), jamais à additionner avec Imiter Est.
    const isBureSector = (s: string) => s === 'bure imiter est' || s === 'imiter est bure';
    const getSectorTotals = (sector: string) => {
      const name = sector.toLowerCase().trim();
      const inSector = (r: any) => {
        const s = (r.sectorGroup || '').toLowerCase().trim();
        if (name === 'bure imiter est') return isBureSector(s);
        if (name === 'imiter est') return s === 'imiter est' || isBureSector(s);
        return s === name;
      };

      const minageRows = consolidatedMinageRows.filter(inSector);
      const deblayageRows = consolidatedDeblayageRows.filter(inSector);

      const realMet = minageRows.reduce((acc, r) => acc + Number(r.reel?.realMeterage || 0), 0);
      const planMet = consolidatedPlanMinage.filter(inSector).reduce((acc, r) => acc + r.planMet, 0);

      const realVol = deblayageRows.reduce((acc, r) => acc + Number(r.reel?.volumeEstimated || 0), 0);
      const planVol = consolidatedPlanDeblayage.filter(inSector).reduce((acc, r) => acc + r.planVol, 0);

      return { realMet, planMet, realVol, planVol, minageRows, deblayageRows };
    };

    const sectorBreakdown = {
      imiter2: getSectorTotals('Imiter 2'),
      imiter1: getSectorTotals('Imiter 1'),
      imiterEst: getSectorTotals('Imiter Est'),
      bureImiterEst: getSectorTotals('Bure Imiter Est')
    };

    return {
      alignedDays,
      totalRealMeterage,
      totalPlanMeterage,
      totalRealRounds,
      realMeterage18,
      realRounds18,
      realMeterage24,
      realRounds24,
      totalPlanRounds,
      totalRealAnfo,
      totalPlanAnfo,
      totalRealTovex,
      totalPlanTovex,
      totalRealVolume,
      totalPlanVolume,
      totalRealWagons,
      totalPlanWagons,
      totalRealSterile,
      totalExtractionHours,
      realPresence: uniqueRealAgents.size,
      planPresence: uniquePlanAgents.size,
      // Agents planifiés qui ont effectivement travaillé (un remplaçant non planifié ne compense pas une absence)
      plannedPresent: Array.from(uniquePlanAgents).filter(a => uniqueRealAgents.has(a)).length,
      totalRealMaintHours,
      sectorBreakdown,
      daily,
      consolidatedMinageRows,
      consolidatedDeblayageRows,
      consolidatedExtractionRows,
      consolidatedMaintenanceRows
    };
  }, [reportType, filterDate, filterMonth, allProductionDocs, allPlanningSheets, chantiers, wagonsTargetForRegister, closures, advances]);

  // Taux de réalisation par pilier (réel ÷ prévu). Il n'y a volontairement PAS de score global pondéré :
  // les poids étaient arbitraires et masquaient quel pilier est en retard. `null` = rien n'était planifié.
  const minageRate = metrics.totalPlanMeterage > 0 ? (metrics.totalRealMeterage / metrics.totalPlanMeterage) * 100 : null;
  const deblayageRate = metrics.totalPlanVolume > 0 ? (metrics.totalRealVolume / metrics.totalPlanVolume) * 100 : null;
  const extractionRate = metrics.totalPlanWagons > 0 ? (metrics.totalRealWagons / metrics.totalPlanWagons) * 100 : null;

  // Specific explosive calculations
  const realExpTotal = metrics.totalRealAnfo + metrics.totalRealTovex;
  const realSpecificExp = metrics.totalRealMeterage > 0 ? realExpTotal / metrics.totalRealMeterage : 0;

  // Théorique = calcul technique (getExplosifsData), ligne par ligne, sur les volées RÉELLEMENT tirées —
  // même méthode que l'Espace DT. Pas le prévu déclaré en planification (plan.anfo/plan.tovex), qui peut
  // diverger du calcul technique dès qu'il a été surchargé manuellement par le planificateur.
  // Les lignes de gabarit inconnu sont exclues du théorique ET du réel comparé, pour un ratio kg/m cohérent.
  let theorExpTotal = 0;
  let knownRealMeterage = 0;
  metrics.consolidatedMinageRows.forEach((r: any) => {
    const gab = gabaritOfMinageRow(r, chantiers);
    if (!gab) return;
    const reel = r.reel || r;
    const rounds = Number(reel.realRounds || 0);
    const bar = normalizeBarType(reel.barType || r.plan?.barType) === '2.4m' ? '2.4' : '1.8';
    theorExpTotal += rounds * getExplosifsData(gab as any, bar).totalExplosifKg;
    knownRealMeterage += Number(reel.realMeterage || 0);
  });
  const theorSpecificExp = knownRealMeterage > 0 ? theorExpTotal / knownRealMeterage : 0;
  // Écart au théorique : `null` quand le théorique n'est pas calculable (aucune ligne de gabarit connu)
  const expVariancePct: number | null = theorSpecificExp > 0 ? ((realSpecificExp - theorSpecificExp) / theorSpecificExp) * 100 : null;
  const expEcartState = explosifsEcartState(expVariancePct);

  // Seuils uniques : vert ≥ 100 %, orange de 80 à 99 %, rouge < 80 %
  const getPerformanceBarColor = (pct: number | null) => {
    if (pct === null) return 'bg-slate-300';
    if (pct >= 100) return 'bg-emerald-500';
    if (pct >= RED_BELOW_PCT) return 'bg-amber-500';
    return 'bg-red-500';
  };

  // Jours analysés par les alertes : la période choisie en haut de page, ou tout l'historique
  // (registres scellés + jours PASSÉS planifiés sans registre scellé = prévu non réalisé ; jamais un planning à venir).
  const alertDays = useMemo(() => {
    if (alertScope === 'period') return metrics.alignedDays;
    const todayStr = format(new Date(serverNow()), 'yyyy-MM-dd');
    const dates = new Set<string>();
    allProductionDocs.forEach(d => dates.add(d.id));
    allPlanningSheets.forEach(sh => {
      const pd = productionDateForPlanningId(sh.id);
      if (pd < todayStr) dates.add(pd);
    });
    return Array.from(dates).sort().map(prodDate => {
      const planDate = planningIdForProductionDate(prodDate);
      return { prodDate, planDate, prodDoc: productionMap.get(prodDate) || null, planDoc: planningMap.get(planDate) || null };
    });
  }, [alertScope, metrics.alignedDays, allProductionDocs, allPlanningSheets, productionMap, planningMap]);

  // CENTRE D'ALERTES — alertes partagées avec l'Espace DT (retard chantier, rendement, explosifs, présence)
  // + alertes propres à l'Analyse (arrêt d'activité, secteurs, chefs de poste, conducteurs, tendance, équilibre forage/déblayage/extraction).
  const smartExecutiveAlerts = useMemo(() => {
    const list: AlertItem[] = [];
    if (alertDays.length === 0) return list;

    const POSTES = ['poste1', 'poste2', 'poste3'];
    const todayStr = format(new Date(serverNow()), 'yyyy-MM-dd');
    const realDays = alertDays.filter(d => d.prodDoc).sort((a, b) => a.prodDate.localeCompare(b.prodDate));
    const sealedDocsInScope = realDays.map(d => d.prodDoc);

    // 1) Alertes partagées (même moteur que l'Espace DT)
    const shared = generateOperationalAlerts({
      sealedDocs: sealedDocsInScope,
      planningSheets: alertDays.map(d => d.planDoc).filter(Boolean),
      chantiers,
      advances,
      todayStr
    });

    // 2) Alertes propres à l'Analyse
    // Bure Imiter Est est un bure DANS le secteur Imiter Est : ses lignes sont comptées avec Imiter Est.
    const sectorScores: { [sec: string]: { realMet: number; planMet: number; realVol: number; planVol: number } } = {
      'imiter 1': { realMet: 0, planMet: 0, realVol: 0, planVol: 0 },
      'imiter 2': { realMet: 0, planMet: 0, realVol: 0, planVol: 0 },
      'imiter est': { realMet: 0, planMet: 0, realVol: 0, planVol: 0 }
    };
    const sectorKey = (rec: any): string => {
      const sec = (getRecordSectorGroup(rec) || '').toLowerCase().trim();
      return (sec === 'bure imiter est' || sec === 'imiter est bure') ? 'imiter est' : sec;
    };
    const dailyForage: { date: string; real: number; plan: number }[] = [];

    alertDays.forEach(({ prodDate, prodDoc, planDoc }) => {
      let dayReal = 0, dayPlan = 0;
      POSTES.forEach(pKey => {
        const postObj = prodDoc?.postes?.[pKey] || {};
        const planPostObj = planDoc?.postes?.[pKey] || {};

        (postObj.minage || []).forEach((row: any) => {
          const meters = rowReal(row).meters;
          const sec = sectorKey(row);
          if (sectorScores[sec]) { sectorScores[sec].realMet += meters; dayReal += meters; }
        });
        (planPostObj.minage || []).forEach((row: any) => {
          const meters = plannedMeterageOf(row, advances);
          const sec = sectorKey(row);
          if (sectorScores[sec]) { sectorScores[sec].planMet += meters; dayPlan += meters; }
        });
        (postObj.deblayage || []).forEach((row: any) => {
          const r = row.reel || row || {};
          const sec = sectorKey(row);
          if (sectorScores[sec]) sectorScores[sec].realVol += Number(r.volumeEstimated || 0);
        });
        (planPostObj.deblayage || []).forEach((row: any) => {
          const sec = sectorKey(row);
          if (sectorScores[sec]) sectorScores[sec].planVol += Number(row.volumeEstimated || 0);
        });
      });
      if (prodDoc) dailyForage.push({ date: prodDate, real: dayReal, plan: dayPlan });
    });

    // Dernière production connue, « à la date du dernier registre du périmètre »
    const asOf = realDays.length > 0 ? realDays[realDays.length - 1].prodDate : '';
    const lastChantierActive: { [cId: string]: string } = {};
    const lastDriverActive: { [mat: string]: string } = {};
    if (asOf) {
      allProductionDocs.forEach(pDoc => {
        const dateStr = pDoc.id;
        if (dateStr > asOf) return;
        POSTES.forEach(pKey => {
          (pDoc.postes?.[pKey]?.minage || []).forEach((row: any) => {
            const r = rowReal(row);
            if (r.meters <= 0) return;
            const c = findChantierForRow(chantiers, r.chantierId, r.chantierNames, dateStr);
            if (c && (!lastChantierActive[c.id] || dateStr > lastChantierActive[c.id])) lastChantierActive[c.id] = dateStr;
          });
          (pDoc.postes?.[pKey]?.deblayage || []).forEach((row: any) => {
            const r = row.reel || row || {};
            if (!(Number(r.volumeEstimated || 0) > 0)) return;
            const c = findChantierForRow(chantiers, r.chantierId, [r.chantierName], dateStr);
            if (c && (!lastChantierActive[c.id] || dateStr > lastChantierActive[c.id])) lastChantierActive[c.id] = dateStr;
            const driver = r.driverMatricule || r.operatorMatricule;
            if (driver) {
              const u = String(driver).toUpperCase().trim();
              if (!lastDriverActive[u] || dateStr > lastDriverActive[u]) lastDriverActive[u] = dateStr;
            }
          });
        });
      });
    }

    // A. Chantier sans production depuis plusieurs jours
    if (asOf) {
      chantiers.forEach(c => {
        if (String(c.id).startsWith('stock_')) return;
        if (c.status === 'fermé') return; // un chantier clôturé n'est pas « à l'arrêt »
        const start = chantierStartDate(c);
        if (start && start > asOf) return; // chantier pas encore ouvert à cette date
        const lastActive = lastChantierActive[c.id];
        if (!lastActive) {
          list.push({
            id: `no-act-never-${c.id}`,
            type: 'red',
            title: "CHANTIER SANS PRODUCTION",
            message: `Le chantier "${c.name}" ne présente aucune production enregistrée dans les registres scellés jusqu'au ${dateFr(asOf)}.`,
            category: 'GLOBAL',
            metric: 'Aucune production'
          });
        } else {
          const diffDays = Math.round(dayNum(asOf) - dayNum(lastActive));
          if (diffDays >= INACTIVITY_DAYS) {
            list.push({
              id: `no-act-recent-${c.id}`,
              type: 'red',
              title: "ARRÊT D'ACTIVITÉ SUR FRONT",
              message: `Le chantier "${c.name}" n'a enregistré aucune production depuis ${diffDays} jours. Dernière production le ${dateFr(lastActive)}.`,
              category: 'GLOBAL',
              metric: `Inactif depuis ${diffDays} j`,
              deviation: `Interruption prolongée`
            });
          }
        }
      });
    }

    // B. Secteur nettement sous la moyenne de la mine, pilier par pilier
    let totalRealMetSectors = 0, totalPlanMetSectors = 0;
    let totalRealVolSectors = 0, totalPlanVolSectors = 0;
    Object.values(sectorScores).forEach(sc => {
      totalRealMetSectors += sc.realMet;
      totalPlanMetSectors += sc.planMet;
      totalRealVolSectors += sc.realVol;
      totalPlanVolSectors += sc.planVol;
    });
    const globalForageRate = totalPlanMetSectors > 0 ? (totalRealMetSectors / totalPlanMetSectors) * 100 : 100;
    const globalDeblayageRate = totalPlanVolSectors > 0 ? (totalRealVolSectors / totalPlanVolSectors) * 100 : 100;

    Object.entries(sectorScores).forEach(([sec, sc]) => {
      ([
        { key: 'forage', label: 'son métrage de forage prévu', category: 'FORAGE' as const, real: sc.realMet, plan: sc.planMet, globalRate: globalForageRate },
        { key: 'deblayage', label: 'son volume de déblayage prévu', category: 'DÉBLAYAGE' as const, real: sc.realVol, plan: sc.planVol, globalRate: globalDeblayageRate }
      ]).forEach(p => {
        if (p.plan <= 0) return;
        const rate = (p.real / p.plan) * 100;
        if (rate < RED_BELOW_PCT && rate < p.globalRate * 0.85) {
          list.push({
            id: `sector-underperforming-${sec}-${p.key}`,
            type: 'red',
            title: `SECTEUR NETTEMENT EN RETARD (${p.key === 'forage' ? 'FORAGE' : 'DÉBLAYAGE'})`,
            message: `Le secteur "${sec.toUpperCase()}" réalise ${rate.toFixed(0)}% de ${p.label}, nettement sous la moyenne de la mine (${p.globalRate.toFixed(0)}%).`,
            category: p.category,
            metric: `${rate.toFixed(0)}% vs ${p.globalRate.toFixed(0)}% en moyenne`,
            deviation: `Sous-performance secteur`
          });
        }
      });
    });

    // C. Chef de poste en retrait sur le métrage prévu — même calcul que les Dossiers RH
    const chiefMatricules = new Set<string>();
    const addChief = (m: any) => { if (typeof m === 'string' && m.trim()) chiefMatricules.add(m.trim().toUpperCase()); };
    sealedDocsInScope.forEach(doc => {
      POSTES.forEach(pKey => {
        const post = doc.postes?.[pKey] || {};
        addChief(post.chiefMatricule);
        addChief(post.secondChiefMatricule);
        Object.values(post.sectorChefs || {}).forEach((sc: any) => { addChief(sc?.chiefMatricule); addChief(sc?.secondChiefMatricule); });
      });
    });
    const chiefRates: { matricule: string; rate: number }[] = [];
    chiefMatricules.forEach(mat => {
      const st = calculateChiefStats(mat, sealedDocsInScope, allPlanningSheets, advances);
      if (st.totalPlannedMetersUnderManagement > 5 && st.metersAchievementRate !== null) {
        chiefRates.push({ matricule: mat, rate: st.metersAchievementRate });
      }
    });
    if (chiefRates.length > 1) {
      const avgChiefRate = chiefRates.reduce((acc, c) => acc + c.rate, 0) / chiefRates.length;
      chiefRates.forEach(c => {
        if (c.rate < avgChiefRate * 0.80 && c.rate < RED_BELOW_PCT) {
          list.push({
            id: `chief-underperforming-${c.matricule}`,
            type: 'red',
            title: "CHEF DE POSTE EN RETRAIT SUR LE MÉTRAGE PRÉVU",
            message: `Les postes dirigés par le chef de poste "${getPersonnelName(c.matricule)}" réalisent ${c.rate.toFixed(0)}% du métrage prévu, en retrait de la moyenne des chefs de poste (${avgChiefRate.toFixed(0)}%).`,
            category: 'RH',
            metric: `${c.rate.toFixed(0)}% du prévu`,
            deviation: `Écart de ${(avgChiefRate - c.rate).toFixed(0)} pts`
          });
        }
      });
    }

    // D. Conducteur d'engin sans déblayage récent
    if (asOf) {
      const drivers = employees.filter(e => {
        if ((e.status || 'actif') !== 'actif') return false; // un agent inactif ne doit pas déclencher d'alerte
        return String(e.fonction || '').toUpperCase().trim() === 'CONDUCTEUR_ENGIN';
      });
      drivers.forEach(dr => {
        const mat = dr.matricule;
        if (!mat) return;
        const uMat = String(mat).toUpperCase().trim();
        const lastActive = lastDriverActive[uMat];
        if (!lastActive) {
          list.push({
            id: `driver-never-active-${uMat}`,
            type: 'amber',
            title: "CONDUCTEUR D'ENGIN SANS DÉBLAYAGE ENREGISTRÉ",
            message: `Le conducteur d'engin "${dr.nom} ${dr.prenom}" n'a aucun déblayage enregistré dans les registres scellés jusqu'au ${dateFr(asOf)}.`,
            category: 'RH',
            metric: 'Aucun déblayage'
          });
        } else {
          const diffDays = Math.round(dayNum(asOf) - dayNum(lastActive));
          if (diffDays >= INACTIVITY_DAYS) {
            list.push({
              id: `driver-inactive-recent-${uMat}`,
              type: 'red',
              title: "CONDUCTEUR D'ENGIN SANS DÉBLAYAGE RÉCENT",
              message: `Le conducteur d'engin "${dr.nom} ${dr.prenom}" n'a pas enregistré de volume sur chargeuse depuis ${diffDays} jours.`,
              category: 'RH',
              metric: `Inactif depuis ${diffDays} j`,
              deviation: `Inactivité prolongée`
            });
          }
        }
      });
    }

    // E. Baisse continue de la réalisation du forage sur 3 jours d'exploitation
    const lastThree = dailyForage.slice(-3);
    if (lastThree.length === 3 && lastThree.every(d => d.plan > 0)) {
      const r = lastThree.map(d => (d.real / d.plan) * 100);
      if (r[2] < r[1] && r[1] < r[0]) {
        list.push({
          id: `trend-baisse-continue`,
          type: 'red',
          title: "BAISSE CONTINUE DE LA RÉALISATION DU FORAGE",
          message: `Le taux de réalisation du métrage prévu baisse trois jours d'exploitation de suite : ${r[0].toFixed(0)}% le ${dateFr(lastThree[0].date)}, ${r[1].toFixed(0)}% le ${dateFr(lastThree[1].date)}, ${r[2].toFixed(0)}% le ${dateFr(lastThree[2].date)}.`,
          category: 'FORAGE',
          metric: `-${(r[0] - r[2]).toFixed(0)} pts sur 3 j`,
          deviation: `Régression continue`
        });
      }
    }

    // F. Écart important entre le métrage planifié et réalisé sur la mine
    if (totalPlanMetSectors > 10) {
      const pct = (totalRealMetSectors / totalPlanMetSectors) * 100;
      if (pct < RED_BELOW_PCT) {
        list.push({
          id: `global-planning-gap`,
          type: 'red',
          title: "ÉCART IMPORTANT ENTRE PLANIFICATION ET RÉALISATION",
          message: `La mine réalise ${toFixedFr(totalRealMetSectors, 1)} m sur les ${toFixedFr(totalPlanMetSectors, 1)} m prévus, soit ${pct.toFixed(0)}% du plan de forage.`,
          category: 'GLOBAL',
          metric: `${pct.toFixed(0)}% de réalisation`,
          deviation: `Déficit de ${toFixedFr((totalPlanMetSectors - totalRealMetSectors), 1)} m`
        });
      }
    }

    // (Ancienne alerte « saturation du Bure » supprimée : elle utilisait des coefficients inventés pour convertir
    //  wagons et m³ en tonnes. 1 wagon = 1 tonne ; il manque la densité du stérile chargé pour la remettre.)

    // G. Déblayage insuffisant par rapport au forage
    if (globalForageRate > 85 && globalDeblayageRate < 65) {
      list.push({
        id: `undermucking-forage-high`,
        type: 'amber',
        title: "DÉBLAYAGE INSUFFISANT PAR RAPPORT AU FORAGE",
        message: `Le forage avance à ${globalForageRate.toFixed(0)}% du plan, mais le déblayage LHD n'est qu'à ${globalDeblayageRate.toFixed(0)}%. Risque de blocage des fronts de tir.`,
        category: 'DÉBLAYAGE',
        metric: `${globalDeblayageRate.toFixed(0)}% déblayage vs ${globalForageRate.toFixed(0)}% forage`,
        deviation: `Engorgement des fronts`
      });
    }

    // H. Extraction insuffisante par rapport au déblayage
    let totalWagonsReal = 0, totalWagonsPlan = 0;
    realDays.forEach(d => {
      const sm = summarizeDay(d as AlignedDay, { advances, wagonsTargetOf: wagonsTargetForRegister });
      totalWagonsReal += sm.totalWagonsRealised;
      totalWagonsPlan += sm.totalWagonsPlanned;
    });
    const wagonsRateGlobal = totalWagonsPlan > 0 ? (totalWagonsReal / totalWagonsPlan) * 100 : 100;
    if (globalDeblayageRate > 85 && wagonsRateGlobal < 65) {
      list.push({
        id: `underextraction-mucking-high`,
        type: 'amber',
        title: "EXTRACTION INSUFFISANTE PAR RAPPORT AU DÉBLAYAGE",
        message: `Le déblayage LHD est bon (${globalDeblayageRate.toFixed(0)}%), mais le treuillage de wagons est à la traîne à ${wagonsRateGlobal.toFixed(0)}%.`,
        category: 'EXTRACTION',
        metric: `${wagonsRateGlobal.toFixed(0)}% wagons vs ${globalDeblayageRate.toFixed(0)}% déblayage`,
        deviation: `Treuillage insuffisant`
      });
    }

    return [...list, ...shared].sort((a, b) => severityOrder[a.type] - severityOrder[b.type]);
  }, [alertDays, allProductionDocs, allPlanningSheets, chantiers, employees, wagonsTargetForRegister, advances]);

  // Courbes du mois : lues dans `metrics.daily`, calculé par la même boucle que les KPI (le total des courbes = le total des cartes).
  // Un jour sans registre scellé ni planning passé reste à zéro ; jamais de prévu pour un jour à venir.
  const chartData = (() => {
    if (reportType !== 'month') return [];
    try {
      const period = getMonthPeriod(filterMonth, closures);
      return eachDayOfInterval({ start: parseISO(period.start), end: parseISO(period.end) }).map(day => {
        const dateStr = format(day, 'yyyy-MM-dd');
        const d = metrics.daily[dateStr];
        return {
          date: dateStr,
          day: format(day, 'dd'),
          realMeterage: Number((d?.realMet || 0).toFixed(1)),
          planMeterage: Number((d?.planMet || 0).toFixed(1)),
          realWagons: d?.realWag || 0,
          planWagons: d?.planWag || 0
        };
      });
    } catch (e) {
      return [];
    }
  })();

  // RH Individual Rankings logic
  const getRHLeaderboards = () => {
    const minerStats: { [matricule: string]: { name: string; meters: number; holes: number; rounds: number } } = {};
    // « Postes » d'un conducteur = nombre de postes DISTINCTS (jour + poste) où il a déblayé, pas le nombre de lignes de saisie
    const driverStats: { [matricule: string]: { name: string; volume: number; godets: number; slots: Set<string> } } = {};

    metrics.consolidatedMinageRows.forEach(row => {
      const r = row.reel || {};
      const mat = r.minerMatricule;
      if (mat) {
        const uMat = mat.toUpperCase().trim();
        if (!minerStats[uMat]) {
          minerStats[uMat] = { name: getPersonnelName(mat), meters: 0, holes: 0, rounds: 0 };
        }
        minerStats[uMat].meters += Number(r.realMeterage || 0);
        minerStats[uMat].holes += Number(r.realHoles || 0);
        minerStats[uMat].rounds += Number(r.realRounds || 0);
      }
    });

    metrics.consolidatedDeblayageRows.forEach(row => {
      const r = row.reel || {};
      const mat = r.driverMatricule;
      if (mat) {
        const uMat = mat.toUpperCase().trim();
        if (!driverStats[uMat]) {
          driverStats[uMat] = { name: getPersonnelName(mat), volume: 0, godets: 0, slots: new Set<string>() };
        }
        driverStats[uMat].volume += Number(r.volumeEstimated || 0);
        driverStats[uMat].godets += Number(r.godets || 0);
        driverStats[uMat].slots.add(`${row.date}|${row.poste}`);
      }
    });

    const rankedMiners = Object.entries(minerStats)
      .map(([matricule, data]) => ({ matricule, ...data }))
      .sort((a, b) => b.meters - a.meters);

    const rankedDrivers = Object.entries(driverStats)
      .map(([matricule, data]) => ({ matricule, name: data.name, volume: data.volume, godets: data.godets, count: data.slots.size }))
      .sort((a, b) => b.volume - a.volume);

    return { rankedMiners, rankedDrivers };
  };

  const leaderboards = useMemo(() => getRHLeaderboards(), [metrics.consolidatedMinageRows, metrics.consolidatedDeblayageRows, employeesMap]);

  // Parc d'engins (scooptrams) : volume déblayé et heures RÉELLES de la brigade technique, par engin.
  // Une ligne sans engin n'invente pas de machine : elle est regroupée sous « Engin non précisé ».
  const ENGIN_NON_PRECISE = 'NON PRÉCISÉ';
  const getLHDStats = () => {
    const stats: { [code: string]: { code: string; volume: number; hoursMaint: number; countDeblayage: number; countMaint: number } } = {};
    const ensure = (code: string) => {
      if (!stats[code]) stats[code] = { code, volume: 0, hoursMaint: 0, countDeblayage: 0, countMaint: 0 };
      return stats[code];
    };

    metrics.consolidatedDeblayageRows.forEach(row => {
      const r = row.reel || {};
      // Ligne vide du tableau de saisie : aucun godet ni volume → pas de travail, pas d'engin actif
      if (!(Number(r.godets) > 0 || Number(r.volumeEstimated) > 0)) return;
      const code = String(r.engineCode || r.engineId || '').toUpperCase().trim() || ENGIN_NON_PRECISE;
      const s = ensure(code);
      s.volume += Number(r.volumeEstimated || 0);
      s.countDeblayage += 1;
    });

    metrics.consolidatedMaintenanceRows.forEach(row => {
      const r = maintenanceReelOf(row);
      const code = String(r.engineCode || r.engineId || '').toUpperCase().trim() || ENGIN_NON_PRECISE;
      const s = ensure(code);
      s.hoursMaint += maintenanceHoursOf(row);
      s.countMaint += 1;
    });

    // Engins identifiés d'abord (par volume décroissant), « non précisé » en dernier
    return Object.values(stats).sort((a, b) => {
      if ((a.code === ENGIN_NON_PRECISE) !== (b.code === ENGIN_NON_PRECISE)) return a.code === ENGIN_NON_PRECISE ? 1 : -1;
      return b.volume - a.volume;
    });
  };

  const lhdStats = useMemo(() => getLHDStats(), [metrics.consolidatedDeblayageRows, metrics.consolidatedMaintenanceRows]);
  // « Engins actifs » = engins identifiés ayant réellement déblayé (la maintenance seule ne rend pas un engin actif)
  const activeEngines = lhdStats.filter(e => e.code !== ENGIN_NON_PRECISE && e.countDeblayage > 0);
  const avgVolumePerEngine = activeEngines.length > 0
    ? activeEngines.reduce((s, e) => s + e.volume, 0) / activeEngines.length
    : 0;

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-40 bg-white">
        <Workflow className="w-12 h-12 text-[#b8860b] animate-spin mb-4" />
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">Chargement de l'analyse...</p>
      </div>
    );
  }

  // Common Header component for Date/Month selector
  const renderPeriodLabel = () => {
    if (reportType === 'day') {
      return format(parseISO(filterDate), 'dd MMMM yyyy', { locale: fr });
    }
    const base = monthLabelFr(filterMonth);
    // Période réelle d'exploitation du mois (Règle B), en jj/mm/aaaa
    const p = getMonthPeriod(filterMonth, closures);
    const range = `du ${dateFr(p.start)} au ${dateFr(p.end)}`;
    if (closures[filterMonth]?.closureDate) {
      return `${base} (clôturé : ${range})`;
    }
    return `${base} (${range})`;
  };

  const periodShortLabel = reportType === 'day' ? dateFr(filterDate) : monthLabelFr(filterMonth);

  // Périmètre des alertes : période choisie en haut de page, ou tout l'historique
  const alertScopeLabel = alertScope === 'all' ? "Tout l'historique" : periodShortLabel;
  const alertScopeControl = (
    <div className="inline-flex rounded-lg bg-slate-800 p-0.5">
      {([['period', 'Période choisie'], ['all', "Tout l'historique"]] as const).map(([val, label]) => (
        <button
          key={val}
          type="button"
          onClick={() => setAlertScope(val)}
          className={`px-3 py-1.5 rounded-md text-[9.5px] font-black uppercase transition-all cursor-pointer ${
            alertScope === val ? 'bg-white text-slate-900' : 'text-slate-400 hover:text-white'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-16 font-sans bg-white p-2 sm:p-4 rounded-3xl">
      
      {/* BANNER HEADER with Banner excellence image */}
      <div 
        id="analyse-dashboard-header" 
        className="p-6 md:p-8 rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden flex flex-col lg:flex-row items-center justify-between gap-6"
      >
        {/* Banner Image Background (100% original, untouched) */}
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
          style={{ backgroundImage: `url(${bannerExcellenceImg})` }}
        />

        <div className="relative z-10 w-full flex flex-col lg:flex-row items-center justify-center gap-6">

          <div className="flex-1 flex flex-col items-center text-center space-y-2 w-full">
            <div className="subtle-glow-line w-2/3 opacity-60" />
            <h1 className="gold-title text-base sm:text-lg md:text-xl tracking-[0.08em] font-black leading-none py-1">
              PILOTAGE DE LA DIRECTION
            </h1>
            <div className="subtle-glow-line w-2/3 opacity-60" />
            <p className="uppercase tracking-[0.15em] text-[9px] font-extrabold text-slate-700">
              HYDROMINES • Analyse des données d'exploitation : {renderPeriodLabel()}
            </p>
          </div>

          <div className="shrink-0 flex flex-col items-center lg:items-end gap-3 w-full lg:w-auto">
            <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200/50">
              <button
                type="button"
                onClick={() => setReportType('day')}
                className={`text-[9.5px] font-black uppercase py-2 px-4 rounded-lg cursor-pointer ${
                  reportType === 'day' ? 'bg-[#b8860b] text-white' : 'text-gray-500'
                }`}
              >
                Quotidien
              </button>
              <button
                type="button"
                onClick={() => setReportType('month')}
                className={`text-[9.5px] font-black uppercase py-2 px-4 rounded-lg cursor-pointer ${
                  reportType === 'month' ? 'bg-[#b8860b] text-white' : 'text-gray-500'
                }`}
              >
                Mensuel
              </button>
            </div>

            <div className="inline-flex items-center gap-2 bg-amber-50/40 border border-amber-100 px-3 py-1.5 rounded-xl">
              <Calendar className="w-3.5 h-3.5 text-amber-600" />
              <span className="text-[10px] font-black uppercase text-[#b8860b]">
                Période :
              </span>
              {reportType === 'day' ? (
                <input 
                  type="date" 
                  value={filterDate}
                  onChange={e => setFilterDate(e.target.value)}
                  className="text-xs font-black uppercase text-slate-900 outline-none cursor-pointer bg-white border border-amber-200 rounded-lg px-2 py-0.5"
                />
              ) : (
                <input 
                  type="month" 
                  value={filterMonth}
                  onChange={e => setFilterMonth(e.target.value)}
                  className="text-xs font-black uppercase text-slate-900 outline-none cursor-pointer bg-white border border-amber-200 rounded-lg px-2 py-0.5"
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* SECTIONS CATÉGORIES (PILIERS DE DIRECTION) */}
      {!pillar && (
        <div className="space-y-3">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block px-1">
            Piliers d'Analyse Stratégique & Opérationnelle
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                id: 'strategie',
                label: 'Pilotage & Stratégie',
                description: 'Tableaux de bord consolidés, alertes et échéancier',
                icon: <Activity className="w-5 h-5" />,
                borderColor: 'border-l-[#0ea5e9]',
                colorName: '#0ea5e9',
                bgActive: 'bg-sky-50/45 border-sky-200/80 shadow-xs ring-1 ring-sky-100',
                textActive: 'text-sky-950',
                iconBgActive: 'bg-[#0ea5e9] text-white',
                iconBgInactive: 'bg-slate-50 text-slate-400 group-hover:bg-slate-100 group-hover:text-slate-600',
                tabs: [
                  { id: 'cockpit', label: 'Cockpit Direction' },
                  { id: 'alerts', label: "Centre d'Alertes" },
                  { id: 'predictive', label: 'Échéancier Chantiers' }
                ]
              },
              {
                id: 'terrain',
                label: 'Performance Terrain',
                description: 'Suivi des chantiers, secteurs et fronts',
                icon: <Layers className="w-5 h-5" />,
                borderColor: 'border-l-[#ef4444]',
                colorName: '#ef4444',
                bgActive: 'bg-rose-50/45 border-rose-200/80 shadow-xs ring-1 ring-rose-100',
                textActive: 'text-rose-950',
                iconBgActive: 'bg-[#ef4444] text-white',
                iconBgInactive: 'bg-slate-50 text-slate-400 group-hover:bg-slate-100 group-hover:text-slate-600',
                tabs: [
                  { id: 'chantiers_premium', label: 'Analyse Chantiers' },
                  { id: 'secteurs', label: 'Détail Secteurs' },
                  { id: 'sectors_compare', label: 'Comparatif Secteurs' },
                  { id: 'bure', label: 'Focus Bure Imiter Est' },
                ]
              },
              {
                id: 'rh',
                label: 'Ressources Humaines',
                description: 'Rendements individuels, dossiers & classements',
                icon: <HardHat className="w-5 h-5" />,
                borderColor: 'border-l-[#0ea5e9]',
                colorName: '#0ea5e9',
                bgActive: 'bg-sky-50/45 border-sky-200/80 shadow-xs ring-1 ring-sky-100',
                textActive: 'text-sky-950',
                iconBgActive: 'bg-[#0ea5e9] text-white',
                iconBgInactive: 'bg-slate-50 text-slate-400 group-hover:bg-slate-100 group-hover:text-slate-600',
                tabs: [
                  { id: 'rh_premium', label: 'Dossiers RH' },
                  { id: 'rh', label: 'Ressources Humaines' },
                  { id: 'rankings', label: 'Classements & Palmarès' },
                ]
              },
              {
                id: 'logistique',
                label: 'Matériel & Historiques',
                description: 'Maintenance des engins, tendances long-terme',
                icon: <Wrench className="w-5 h-5" />,
                borderColor: 'border-l-[#ef4444]',
                colorName: '#ef4444',
                bgActive: 'bg-rose-50/45 border-rose-200/80 shadow-xs ring-1 ring-rose-100',
                textActive: 'text-rose-950',
                iconBgActive: 'bg-[#ef4444] text-white',
                iconBgInactive: 'bg-slate-50 text-slate-400 group-hover:bg-slate-100 group-hover:text-slate-600',
                tabs: [
                  { id: 'materiel', label: 'Matériels & Maintenance' },
                  { id: 'trends', label: 'Historique & Tendances' },
                  { id: 'causes', label: 'Causes de Non-Réalisation' },
                ]
              }
            ].map(cat => {
              const isCategoryActive = cat.tabs.some(t => t.id === activeTab);
              return (
                <button
                  key={cat.id}
                  onClick={() => setActiveTab(cat.tabs[0].id as any)}
                  className={`group border-l-4 text-left p-4 rounded-2xl border transition-all duration-200 relative overflow-hidden cursor-pointer ${cat.borderColor} ${
                    isCategoryActive 
                      ? `${cat.bgActive} border-slate-300/60` 
                      : 'bg-white border-slate-200/80 hover:bg-slate-50/50 hover:shadow-2xs text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {/* Visual Accent glow inside active category */}
                  {isCategoryActive && (
                    <div 
                      className="absolute top-0 right-0 w-20 h-20 rounded-full blur-2xl opacity-10"
                      style={{ backgroundColor: cat.colorName }}
                    />
                  )}
                  
                  <div className="flex items-start gap-3 relative z-10">
                    <span className={`p-2 rounded-xl transition-colors duration-200 ${isCategoryActive ? cat.iconBgActive : cat.iconBgInactive}`}>
                      {cat.icon}
                    </span>
                    <div className="space-y-0.5">
                      <span className={`text-xs font-black uppercase tracking-wide block leading-tight ${isCategoryActive ? cat.textActive : 'text-slate-800'}`}>
                        {cat.label}
                      </span>
                      <span className="text-[9px] font-medium text-slate-400 block leading-tight">
                        {cat.description}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* SUB-TABS NAVIGATION (For the active pillar) */}
      {(() => {
        const categoriesData = [
          {
            id: 'strategie',
            tabs: [
              { id: 'cockpit', label: 'Cockpit Direction', icon: <Activity className="w-4 h-4" /> },
              { id: 'alerts', label: "Centre d'Alertes", icon: <ShieldAlert className="w-4 h-4 text-rose-500 animate-pulse" /> },
              { id: 'predictive', label: 'Échéancier Chantiers', icon: <Sparkles className="w-4 h-4 text-amber-500" /> }
            ]
          },
          {
            id: 'terrain',
            tabs: [
              { id: 'chantiers_premium', label: 'Analyse Chantiers', icon: <Gauge className="w-4 h-4" /> },
              { id: 'secteurs', label: 'Détail Secteurs', icon: <Layers className="w-4 h-4" /> },
              { id: 'sectors_compare', label: 'Comparatif Secteurs', icon: <Layers className="w-4 h-4" /> },
              { id: 'bure', label: 'Focus Bure Imiter Est', icon: <Train className="w-4 h-4" /> },
            ]
          },
          {
            id: 'rh',
            tabs: [
              { id: 'rh_premium', label: 'Dossiers RH', icon: <FileText className="w-4 h-4 text-amber-500" /> },
              { id: 'rh', label: 'Ressources Humaines', icon: <HardHat className="w-4 h-4" /> },
              { id: 'rankings', label: 'Classements & Palmarès', icon: <Award className="w-4 h-4" /> },
            ]
          },
          {
            id: 'logistique',
            tabs: [
              { id: 'materiel', label: 'Matériels & Maintenance', icon: <Wrench className="w-4 h-4" /> },
              { id: 'trends', label: 'Historique & Tendances', icon: <TrendingUp className="w-4 h-4" /> },
              { id: 'causes', label: 'Causes de Non-Réalisation', icon: <AlertTriangle className="w-4 h-4 text-amber-500 animate-pulse" /> },
            ]
          }
        ];

        const activeCategoryData = pillar 
          ? (categoriesData.find(cat => cat.id === pillar) || { tabs: [] })
          : (categoriesData.find(cat => cat.tabs.some(t => t.id === activeTab)) || { tabs: [] });

        return (
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-50 border border-slate-200/50 p-1.5 rounded-2xl w-full">
            <span className="text-[9px] font-black uppercase text-slate-400 tracking-wider pl-2 pr-2.5 border-r border-slate-200 shrink-0">
              Module Actif :
            </span>
            <div className="flex flex-wrap gap-1.5">
              {activeCategoryData.tabs.map(t => {
                const isSubTabActive = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setActiveTab(t.id as any)}
                    className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl font-bold text-[10.5px] uppercase tracking-wide transition-all cursor-pointer ${
                      isSubTabActive 
                        ? 'bg-white border border-slate-200/80 text-slate-800 shadow-3xs font-black' 
                        : 'border border-transparent text-slate-500 hover:text-slate-800 hover:bg-white/40'
                    }`}
                  >
                    {t.icon}
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* RENDER ACTIVE TAB */}
      <div key={activeTab} className="space-y-8">
          {/* EMPTY DATA WARNING STATE */}
          {PERIOD_TABS.includes(activeTab) && (metrics.alignedDays.length === 0 || (metrics.consolidatedMinageRows.length === 0 && metrics.consolidatedExtractionRows.length === 0)) ? (
            <div className="bg-amber-50/40 border border-amber-100 p-8 rounded-3xl text-center space-y-3">
              <ShieldAlert className="w-10 h-10 text-amber-500 mx-auto" />
              <h3 className="text-sm font-black uppercase text-slate-800">Aucune donnée disponible pour cette période</h3>
              <p className="text-[10px] text-slate-500 max-w-md mx-auto">
                Aucun registre de production scellé n'existe pour : {renderPeriodLabel()}. Veuillez sélectionner un autre jour ou mois de production.
              </p>
            </div>
          ) : (
            <Suspense fallback={
              <div className="flex flex-col items-center justify-center py-20 bg-white">
                <Workflow className="w-12 h-12 text-[#b8860b] animate-spin mb-4" />
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">Chargement de l'onglet...</p>
              </div>
            }>
              {/* TAB: ALERTS CENTER */}
              {activeTab === 'alerts' && (
                <div className="bg-white border border-[#d4af37]/35 rounded-3xl p-6 relative overflow-hidden shadow-xs text-slate-800">
                  <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                  <div className="mt-1">
                    <SmartAlertsCenter 
                      allProductionDocs={allProductionDocs}
                      allPlanningSheets={allPlanningSheets}
                      chantiers={chantiers}
                      smartExecutiveAlerts={smartExecutiveAlerts}
                      scopeLabel={alertScopeLabel}
                      scopeControl={alertScopeControl}
                    />
                  </div>
                </div>
              )}

              {/* TAB: CHANTIERS PREMIUM */}
              {activeTab === 'chantiers_premium' && (
                <ChantierAnalysisPremium 
                  allProductionDocs={allProductionDocs}
                  allPlanningSheets={allPlanningSheets}
                  chantiers={chantiers}
                  advances={advances}
                />
              )}

              {/* TAB: PREDICTIVE INTELLIGENCE */}
              {activeTab === 'predictive' && (
                <div className="bg-white border border-[#d4af37]/35 rounded-3xl p-6 relative overflow-hidden shadow-xs text-slate-800">
                  <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                  <div className="mt-1">
                    <PredictiveIntelligencePremium 
                      allProductionDocs={allProductionDocs}
                      allPlanningSheets={allPlanningSheets}
                      chantiers={chantiers}
                      advances={advances}
                    />
                  </div>
                </div>
              )}

              {/* TAB: COMPARATIF SECTEURS */}
              {activeTab === 'sectors_compare' && (
                <SectorsCompare 
                  allProductionDocs={allProductionDocs}
                  allPlanningSheets={allPlanningSheets}
                  chantiers={chantiers}
                  reportType={reportType}
                  filterDate={filterDate}
                  filterMonth={filterMonth}
                  alignedDays={metrics.alignedDays}
                  advances={advances}
                />
              )}

              {/* TAB: CLASSEMENTS GLOBALS */}
              {activeTab === 'rankings' && (
                <GlobalRankings 
                  allProductionDocs={allProductionDocs}
                  allPlanningSheets={allPlanningSheets}
                  chantiers={chantiers}
                  employees={employees}
                  reportType={reportType}
                  filterDate={filterDate}
                  filterMonth={filterMonth}
                  alignedDays={metrics.alignedDays}
                  advances={advances}
                />
              )}

              {/* TAB: TENDANCES HISTORIQUES */}
              {activeTab === 'trends' && (
                <HistoryTrends 
                  allProductionDocs={allProductionDocs}
                  allPlanningSheets={allPlanningSheets}
                  chantiers={chantiers}
                  advances={advances}
                />
              )}

              {/* TAB 1: COCKPIT DIRECTION GÉNÉRALE */}
              {activeTab === 'cockpit' && (
                <div className="space-y-6 animate-fade-in">
                  
                  {/* Executive Grid: Stakeholders Interactive Briefing & Actions Prioritaires */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    
                    {/* Interactive Stakeholder Briefing (Parole des Responsables) */}
                    <div id="executive-briefing-panel" className="lg:col-span-2 bg-white border border-[#d4af37]/35 rounded-3xl p-5 text-slate-800 relative overflow-hidden shadow-xs flex flex-col justify-between">
                      {/* Hydromines identity lines */}
                      <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                      
                      <div className="space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                          <div className="flex items-center gap-2">
                            <span className="p-1.5 bg-[#0ea5e9]/10 text-[#0ea5e9] rounded-lg">
                              <Sparkles className="w-4 h-4 text-[#0ea5e9]" />
                            </span>
                            <div>
                              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                                Synthèse Décisionnelle Consolidée
                              </h3>
                              <p className="text-[9px] text-slate-400 font-bold uppercase">Chiffres calculés sur les registres scellés</p>
                            </div>
                          </div>
                          <span className="text-[8.5px] font-black uppercase bg-slate-100 border border-slate-200 text-slate-700 px-2.5 py-1 rounded-lg">
                            {periodShortLabel}
                          </span>
                        </div>

                        {/* Interactive Tabs for Stakeholders */}
                        <div className="grid grid-cols-4 gap-1.5 bg-slate-50 p-1 rounded-xl border border-slate-200/50">
                          <button
                            id="btn-briefing-dg"
                            onClick={() => setSelectedBriefingActor('dg')}
                            className={`px-1 py-1.5 rounded-lg text-[8.5px] font-black uppercase transition-all cursor-pointer text-center ${
                              selectedBriefingActor === 'dg' 
                                ? 'bg-white text-slate-900 border border-slate-200 shadow-3xs font-extrabold' 
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            Global
                          </button>
                          <button
                            id="btn-briefing-dt"
                            onClick={() => setSelectedBriefingActor('dt')}
                            className={`px-1 py-1.5 rounded-lg text-[8.5px] font-black uppercase transition-all cursor-pointer text-center ${
                              selectedBriefingActor === 'dt' 
                                ? 'bg-white text-slate-900 border border-slate-200 shadow-3xs font-extrabold' 
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            Forage
                          </button>
                          <button
                            id="btn-briefing-smi"
                            onClick={() => setSelectedBriefingActor('smi')}
                            className={`px-1 py-1.5 rounded-lg text-[8.5px] font-black uppercase transition-all cursor-pointer text-center ${
                              selectedBriefingActor === 'smi' 
                                ? 'bg-white text-slate-900 border border-slate-200 shadow-3xs font-extrabold' 
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            Évacuation
                          </button>
                          <button
                            id="btn-briefing-expert"
                            onClick={() => setSelectedBriefingActor('expert')}
                            className={`px-1 py-1.5 rounded-lg text-[8.5px] font-black uppercase transition-all cursor-pointer text-center ${
                              selectedBriefingActor === 'expert' 
                                ? 'bg-white text-slate-900 border border-slate-200 shadow-3xs font-extrabold' 
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            Effectifs
                          </button>
                        </div>

                        {/* Briefing Text Content — uniquement des chiffres calculés sur les registres scellés */}
                        <div className="min-h-[105px] bg-slate-50/50 border border-slate-100 rounded-xl p-3 text-[10px] leading-relaxed font-medium text-slate-600 transition-all">
                          {selectedBriefingActor === 'dg' && (
                            <div className="space-y-2 animate-fade-in">
                              <div className="flex items-center gap-1.5 mb-1">
                                <span className="text-xs font-black uppercase text-slate-900">Vue d'ensemble</span>
                                <span className="text-[7.5px] font-bold bg-[#0ea5e9]/10 text-[#0ea5e9] px-1.5 py-0.2 rounded uppercase">Réalisation du plan</span>
                              </div>
                              <p>
                                Réalisation du plan sur {periodShortLabel} : forage <strong className="text-slate-950">{pctText(minageRate)}</strong>, déblayage <strong className="text-slate-950">{pctText(deblayageRate)}</strong>, extraction <strong className="text-slate-950">{pctText(extractionRate)}</strong> des objectifs planifiés.
                              </p>
                            </div>
                          )}

                          {selectedBriefingActor === 'dt' && (
                            <div className="space-y-2 animate-fade-in">
                              <div className="flex items-center gap-1.5 mb-1">
                                <span className="text-xs font-black uppercase text-slate-900">Forage & Minage</span>
                                <span className="text-[7.5px] font-bold bg-[#ef4444]/10 text-[#ef4444] px-1.5 py-0.2 rounded uppercase">Efficience & Rendement</span>
                              </div>
                              <p>
                                <strong className="text-slate-950 font-mono">{toFixedFr(metrics.totalRealMeterage, 1)} m</strong> forés sur <strong className="text-slate-950 font-mono">{toFixedFr(metrics.totalPlanMeterage, 1)} m</strong> prévus (<strong className="text-slate-950 font-black">{pctText(minageRate)}</strong>), pour <strong className="text-slate-950">{metrics.totalRealRounds}</strong> volées tirées.
                              </p>
                              <p className="flex flex-wrap items-center gap-2">
                                <span>Rendement par barre :</span>
                                <YieldByBar meterage18={metrics.realMeterage18} rounds18={metrics.realRounds18} meterage24={metrics.realMeterage24} rounds24={metrics.realRounds24} size="sm" layout="row" />
                              </p>
                            </div>
                          )}

                          {selectedBriefingActor === 'smi' && (
                            <div className="space-y-2 animate-fade-in">
                              <div className="flex items-center gap-1.5 mb-1">
                                <span className="text-xs font-black uppercase text-slate-900">Déblayage & Extraction</span>
                                <span className="text-[7.5px] font-bold bg-[#b8860b]/10 text-[#b8860b] px-1.5 py-0.2 rounded uppercase">Évacuation</span>
                              </div>
                              <p>
                                Déblayage : <strong className="text-slate-950 font-mono">{toFixedFr(metrics.totalRealVolume, 1)} m³</strong> sur <strong className="text-slate-950 font-mono">{toFixedFr(metrics.totalPlanVolume, 1)} m³</strong> prévus (<strong className="text-slate-950">{pctText(deblayageRate)}</strong>).
                              </p>
                              <p>
                                Extraction : <strong className="text-slate-950 font-black">{metrics.totalRealWagons} wagons</strong> sur une cible de <strong className="text-slate-950">{metrics.totalPlanWagons}</strong> (<strong className="text-slate-950">{pctText(extractionRate)}</strong>).
                              </p>
                            </div>
                          )}

                          {selectedBriefingActor === 'expert' && (
                            <div className="space-y-2 animate-fade-in text-slate-800">
                              <div className="flex items-center gap-1.5 mb-1">
                                <span className="text-xs font-black uppercase text-amber-700">Effectifs</span>
                                <span className="text-[7.5px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded uppercase">Présence & Explosifs</span>
                              </div>
                              <p className="leading-relaxed">
                                <strong className="text-slate-950">{metrics.realPresence}</strong> agents distincts ont travaillé sur la période, pour <strong className="text-slate-950">{metrics.planPresence}</strong> prévus au planning.
                              </p>
                              <p className="leading-relaxed">
                                Consommation spécifique d'explosifs : <strong className="text-slate-950 font-mono">{toFixedFr(realSpecificExp, 2)} kg/m</strong> réels{theorSpecificExp > 0 ? <> pour <strong className="text-slate-950 font-mono">{toFixedFr(theorSpecificExp, 2)} kg/m</strong> théoriques</> : null}.
                              </p>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Micro-briefing credit */}
                      <div className="text-[8px] text-slate-400 font-bold uppercase mt-3 pt-2 border-t border-slate-100 flex justify-between items-center">
                        <span>HYDROMINES • Production SMI</span>
                        <span>Période : {periodShortLabel}</span>
                      </div>
                    </div>

                    {/* Actions Prioritaires du Jour (Side-by-side to save scroll) */}
                    <div id="priority-actions-panel" className="bg-white border border-[#d4af37]/35 rounded-3xl p-5 text-slate-800 shadow-xs flex flex-col justify-between relative overflow-hidden">
                      <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                      <div className="space-y-3">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                          <div className="flex items-center gap-2">
                            <span className="p-1.5 bg-[#ef4444]/10 text-[#ef4444] rounded-lg">
                              <ShieldAlert className="w-4 h-4 text-[#ef4444]" />
                            </span>
                            <span className="text-xs font-black uppercase text-slate-800 tracking-wide">Priorités d'Action</span>
                          </div>
                          {smartExecutiveAlerts.some(a => a.type === 'red') ? (
                            <span className="text-[8px] font-black bg-rose-600 text-white px-2 py-0.5 rounded-full animate-pulse">
                              CRITIQUE
                            </span>
                          ) : smartExecutiveAlerts.some(a => a.type === 'amber') ? (
                            <span className="text-[8px] font-black bg-amber-500 text-white px-2 py-0.5 rounded-full">
                              À SURVEILLER
                            </span>
                          ) : null}
                        </div>

                        <div className="space-y-3 max-h-[175px] overflow-y-auto pr-0.5">
                          {(() => {
                            const priorities = smartExecutiveAlerts.filter(a => a.type === 'red' || a.type === 'amber').slice(0, 2);
                            if (priorities.length > 0) {
                              return priorities.map((alert, idx) => {
                                const borderStyle = alert.type === 'red' ? 'border-rose-100 bg-rose-50/10' : 'border-amber-100 bg-amber-50/10';
                                const colorText = alert.type === 'red' ? 'text-rose-900' : 'text-amber-950';
                                const dotColor = alert.type === 'red' ? 'bg-rose-500' : 'bg-amber-500';
                                return (
                                  <div key={idx} className={`border rounded-xl p-3 space-y-1 ${borderStyle} ${colorText}`}>
                                    <div className="flex items-center gap-1.5">
                                      <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                                      <span className="text-[9.5px] font-black uppercase tracking-wide truncate">{alert.title}</span>
                                    </div>
                                    <p className="text-[9px] text-slate-500 font-medium leading-relaxed">{alert.message}</p>
                                  </div>
                                );
                              });
                            } else {
                              return (
                                <div className="text-center py-6 border border-dashed border-slate-100 bg-slate-50/50 rounded-xl">
                                  <CheckCircle className="w-6 h-6 text-emerald-500 mx-auto animate-pulse mb-1.5" />
                                  <h4 className="text-[10px] font-black uppercase text-slate-700">Aucune alerte prioritaire</h4>
                                  <p className="text-[8px] text-slate-400 uppercase font-bold">Aucun écart détecté dans les registres scellés.</p>
                                </div>
                              );
                            }
                          })()}
                        </div>
                      </div>

                      {/* Actions count indicator */}
                      <div className="text-[8px] text-slate-400 font-black uppercase mt-3 pt-2 border-t border-slate-100 flex justify-between items-center">
                        <span>Alertes — {alertScopeLabel} : {smartExecutiveAlerts.length}</span>
                        <button type="button" onClick={() => setActiveTab('alerts')} className="text-[#0ea5e9] font-black uppercase cursor-pointer hover:underline">
                          Ouvrir le Centre d'Alertes <ArrowRight className="inline w-3 h-3 -mt-0.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* KPI Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
                    {/* Forage */}
                    <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-4 shadow-2xs relative overflow-hidden flex flex-col justify-between">
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                      <div className="flex justify-between items-start mt-1">
                        <span className="text-[9.5px] font-bold text-slate-400 uppercase">1. Forage & Minage</span>
                        <span className="text-[#b8860b]"><Bomb className="w-4 h-4" /></span>
                      </div>
                      <div className="my-2.5">
                        <span className="text-xl font-black text-slate-800">{toFixedFr(metrics.totalRealMeterage, 1)} m</span>
                        <span className="text-[9px] text-slate-500 block font-bold mt-0.5">
                          Prévu : {toFixedFr(metrics.totalPlanMeterage, 1)} m ({pctText(minageRate)})
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden mt-1.5">
                        <div className={`h-full ${getPerformanceBarColor(minageRate)}`} style={{ width: `${Math.min(100, minageRate ?? 0)}%` }} />
                      </div>
                    </div>

                    {/* Déblayage */}
                    <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-4 shadow-2xs relative overflow-hidden flex flex-col justify-between">
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                      <div className="flex justify-between items-start mt-1">
                        <span className="text-[9.5px] font-bold text-slate-400 uppercase">2. Déblayage & Charge</span>
                        <span className="text-sky-600"><Tractor className="w-4 h-4" /></span>
                      </div>
                      <div className="my-2.5">
                        <span className="text-xl font-black text-slate-800">{toFixedFr(metrics.totalRealVolume, 1)} m³</span>
                        <span className="text-[9px] text-slate-500 block font-bold mt-0.5">
                          Prévu : {toFixedFr(metrics.totalPlanVolume, 1)} m³ ({pctText(deblayageRate)})
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden mt-1.5">
                        <div className={`h-full ${getPerformanceBarColor(deblayageRate)}`} style={{ width: `${Math.min(100, deblayageRate ?? 0)}%` }} />
                      </div>
                    </div>

                    {/* Extraction */}
                    <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-4 shadow-2xs relative overflow-hidden flex flex-col justify-between">
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                      <div className="flex justify-between items-start mt-1">
                        <span className="text-[9.5px] font-bold text-slate-400 uppercase">3. Extraction Wagons</span>
                        <span className="text-indigo-600"><Train className="w-4 h-4" /></span>
                      </div>
                      <div className="my-2.5">
                        <span className="text-xl font-black text-slate-800">{metrics.totalRealWagons} wagons</span>
                        <span className="text-[9px] text-slate-500 block font-bold mt-0.5">
                          Cible : {metrics.totalPlanWagons} wagons ({pctText(extractionRate)})
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden mt-1.5">
                        <div className={`h-full ${getPerformanceBarColor(extractionRate)}`} style={{ width: `${Math.min(100, extractionRate ?? 0)}%` }} />
                      </div>
                    </div>
                  </div>

                  {/* Consommation spécifique d'explosifs */}
                  <div className="grid grid-cols-1 gap-6">
                    <div className="bg-white border border-[#d4af37]/35 p-6 rounded-2xl space-y-4 relative overflow-hidden shadow-2xs">
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                      <div className="flex justify-between items-center border-b border-slate-100 pb-2 mt-1">
                        <span className="text-slate-800 font-black text-xs uppercase tracking-wide">Ratio Spécifique Explosifs</span>
                        <span className={`text-[9.5px] font-bold px-2 py-0.5 rounded uppercase ${
                          expEcartState === 'sur' ? 'bg-rose-50 text-rose-700'
                          : expEcartState === 'sous' ? 'bg-amber-50 text-amber-700'
                          : expEcartState === 'normal' ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                        }`}>
                          {expVariancePct === null
                            ? 'Sans théorique'
                            : `${EXPLOSIFS_ECART_LABEL[expEcartState]} (${expVariancePct > 0 ? '+' : ''}${toFixedFr(expVariancePct, 1)} %)`}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="text-2xl font-black text-slate-800">{toFixedFr(realSpecificExp, 2)} <span className="text-xs text-slate-400">kg/m</span></span>
                          <span className="text-[9px] text-slate-400 block uppercase font-bold mt-1">Spécifique Réel</span>
                        </div>
                        <div className="text-right">
                          <span className="text-sm font-black text-slate-500 block">{theorSpecificExp > 0 ? `${toFixedFr(theorSpecificExp, 2)} kg/m` : '—'}</span>
                          <span className="text-[9.5px] text-slate-400 uppercase font-bold">Cible Théorique</span>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl">
                        <div>
                          <span className="text-slate-400 text-[9px] block uppercase font-black">Total ANFO</span>
                          <span className="text-sm font-black text-rose-700">{fmtKg(metrics.totalRealAnfo)} kg</span>
                        </div>
                        <div>
                          <span className="text-slate-400 text-[9px] block uppercase font-black">Total TOVEX</span>
                          <span className="text-sm font-black text-cyan-700">{fmtTovexKg(metrics.totalRealTovex)} kg</span>
                        </div>
                      </div>
                    </div>

                  </div>

                  {/* Monthly Charts */}
                  {reportType === 'month' && chartData.length > 0 && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 bg-white border border-[#d4af37]/35 rounded-2xl p-6 relative overflow-hidden shadow-2xs">
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                      <div className="space-y-2 mt-1">
                        <h4 className="text-xs font-black uppercase text-slate-800">Évolution Quotidienne Minage (m)</h4>
                        <div className="h-64 font-mono text-[9px]">
                          <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={chartData} margin={{ top: 10, right: 5, left: -25, bottom: 0 }}>
                              <defs>
                                <linearGradient id="colorMet" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.25}/>
                                  <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0}/>
                                </linearGradient>
                              </defs>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                              <XAxis dataKey="day" stroke="#94a3b8" />
                              <YAxis tickFormatter={axisTickFr} stroke="#94a3b8" unit="m" />
                              <Tooltip formatter={chartTooltipFormatter} labelFormatter={(_l, pl) => dateFr(String((pl as any)?.[0]?.payload?.date || ''))} contentStyle={{ background: '#1e293b', border: 'none', borderRadius: '8px', color: '#fff', fontSize: '10px' }} />
                              <Legend iconType="plainline" wrapperStyle={{ fontSize: '10px' }} />
                              <Area type="monotone" dataKey="realMeterage" name="Réel (m)" stroke="#0ea5e9" strokeWidth={2.5} fill="url(#colorMet)" />
                              <Area type="monotone" dataKey="planMeterage" name="Prévu (m)" stroke="#94a3b8" strokeWidth={2} strokeDasharray="4 4" fill="none" />
                            </AreaChart>
                          </ResponsiveContainer>
                        </div>
                      </div>

                      <div className="space-y-2 mt-1">
                        <h4 className="text-xs font-black uppercase text-slate-800">Évolution Quotidienne Extraction (wagons)</h4>
                        <div className="h-64 font-mono text-[9px]">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={chartData} margin={{ top: 10, right: 5, left: -25, bottom: 0 }}>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                              <XAxis dataKey="day" stroke="#94a3b8" />
                              <YAxis tickFormatter={axisTickFr} stroke="#94a3b8" />
                              <Tooltip formatter={chartTooltipFormatter} labelFormatter={(_l, pl) => dateFr(String((pl as any)?.[0]?.payload?.date || ''))} contentStyle={{ background: '#1e293b', border: 'none', borderRadius: '8px', color: '#fff', fontSize: '10px' }} />
                              <Legend iconType="square" wrapperStyle={{ fontSize: '10px' }} />
                              <Bar dataKey="realWagons" name="Réel (wagons)" fill="#0ea5e9" radius={[2, 2, 0, 0]} />
                              <Bar dataKey="planWagons" name="Prévu (wagons)" fill="#cbd5e1" radius={[2, 2, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* AUTOMATIC ALERTS SYSTEM */}
                  <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-6 relative overflow-hidden shadow-2xs">
                    <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-1">
                      <div className="flex items-center gap-3">
                        <span className="p-2.5 bg-rose-50 text-rose-600 rounded-xl border border-rose-100">
                          <ShieldAlert className="w-5 h-5 animate-pulse" />
                        </span>
                        <div>
                          <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider">Centre d'Alertes</h4>
                          <p className="text-[10px] text-slate-500 font-medium">Anomalies de production et écarts d'exploitation relevés dans les registres scellés</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAlerts(prev => !prev)}
                        className={`px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all duration-300 cursor-pointer flex items-center gap-2 ${
                          showAlerts 
                            ? 'bg-slate-900 text-white hover:bg-slate-800' 
                            : 'bg-gradient-to-r from-[#0ea5e9] to-[#ef4444] text-white hover:opacity-90 shadow-sm'
                        }`}
                      >
                        {showAlerts ? 'Masquer les alertes' : 'Afficher les alertes'}
                      </button>
                    </div>

                    {showAlerts && (
                      <div className="mt-6 border-t border-slate-100 pt-6 animate-fade-in text-slate-800">
                        <SmartAlertsCenter 
                          allProductionDocs={allProductionDocs}
                          allPlanningSheets={allPlanningSheets}
                          chantiers={chantiers}
                          smartExecutiveAlerts={smartExecutiveAlerts}
                          scopeLabel={alertScopeLabel}
                          scopeControl={alertScopeControl}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: FOCUS BURE IMITER EST (Extraction stratégique) */}
              {activeTab === 'bure' && (
                <BureImiterEstPremium 
                  allProductionDocs={allProductionDocs}
                  allPlanningSheets={allPlanningSheets}
                  chantiers={chantiers}
                  alignedDays={metrics.alignedDays}
                  advances={advances}
                />
              )}

              {/* TAB 3: SECTEURS & POSTES (Drilldown and Comparison) */}
              {activeTab === 'secteurs' && (
                <div className="space-y-8">
                  {/* Sectors Quick Cards Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {[
                      { id: 'imiter1', label: 'Secteur Imiter 1', totals: metrics.sectorBreakdown.imiter1, color: 'sky', bure: null as null | typeof metrics.sectorBreakdown.bureImiterEst },
                      { id: 'imiter2', label: 'Secteur Imiter 2', totals: metrics.sectorBreakdown.imiter2, color: 'red', bure: null as null | typeof metrics.sectorBreakdown.bureImiterEst },
                      { id: 'imiterEst', label: 'Secteur Imiter Est (Bure inclus)', totals: metrics.sectorBreakdown.imiterEst, color: 'teal', bure: metrics.sectorBreakdown.bureImiterEst }
                    ].map(s => {
                      const real = s.totals.realMet;
                      const plan = s.totals.planMet;
                      const pct = plan > 0 ? (real / plan) * 100 : 0;
                      return (
                        <div key={s.id} className="border border-[#d4af37]/35 p-4 rounded-xl flex flex-col justify-between hover:shadow-2xs transition-all bg-white relative overflow-hidden">
                          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                          <div className="flex justify-between items-center mb-2 mt-1">
                            <span className="text-[10px] font-black uppercase text-slate-500">{s.label}</span>
                            <span className={`w-2 h-2 rounded-full ${SECTOR_DOT_CLASS[s.color]}`} />
                          </div>
                          <div className="my-1.5">
                            <span className="text-xl font-black text-slate-800">{toFixedFr(real, 1)} m</span>
                            <span className="text-[9.5px] text-slate-400 font-bold block mt-0.5">Objectif : {toFixedFr(plan, 1)} m ({plan > 0 ? `${pct.toFixed(0)}%` : 'sans prévu'})</span>
                            {s.bure && (
                              <span className="text-[9px] text-slate-500 font-bold block mt-1">
                                dont Bure Imiter Est : {toFixedFr(s.bure.realMet, 1)} m / {toFixedFr(s.bure.planMet, 1)} m prévus
                              </span>
                            )}
                          </div>
                          <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden mt-2">
                            <div className={`h-full ${getPerformanceBarColor(plan > 0 ? pct : null)}`} style={{ width: `${Math.min(100, pct)}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Poste drilldown selector */}
                  <div className="bg-slate-50 border border-slate-100 p-4 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div className="flex items-center gap-2">
                      <Filter className="w-4 h-4 text-slate-500" />
                      <span className="text-xs font-black uppercase text-slate-800">Filtrer par poste de travail :</span>
                    </div>

                    <div className="inline-flex p-1 bg-white border border-slate-200 rounded-xl">
                      {['Tous', 'Poste 1', 'Poste 2', 'Poste 3'].map(p => (
                        <button
                          key={p}
                          onClick={() => setSelectedPosteFilter(p as any)}
                          className={`text-[9.5px] font-black uppercase py-1.5 px-3 rounded-lg cursor-pointer transition-all ${
                            selectedPosteFilter === p ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Drilling & Minage Master Table */}
                  <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-5 space-y-4 relative overflow-hidden shadow-2xs">
                    <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                    <h3 className="text-xs font-black uppercase text-slate-800 mt-1">Détail des Tirées (Forage & Minage)</h3>
                    <div className="overflow-x-auto border border-gray-100 rounded-xl">
                      <table className="w-full text-left border-collapse text-[10.5px]">
                        <thead>
                          <tr className="bg-slate-900 text-white uppercase text-[9px] font-bold">
                            <th className="p-2.5">Date</th>
                            <th className="p-2.5">Poste</th>
                            <th className="p-2.5">Secteur</th>
                            <th className="p-2.5">Chantier / Galerie</th>
                            <th className="p-2.5">Forateur / Aide</th>
                            <th className="p-2.5 text-center">Trous Réels</th>
                            <th className="p-2.5 text-center">Réalisé (m)</th>
                            <th className="p-2.5 text-center">Cible (m)</th>
                            <th className="p-2.5 text-center">Rendement m/v</th>
                            <th className="p-2.5">Explosifs</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {metrics.consolidatedMinageRows
                            .filter(row => selectedPosteFilter === 'Tous' || row.poste === selectedPosteFilter)
                            .map((row, idx) => {
                              const r = row.reel || {};
                              const plan = row.plan || {};
                              const yields = r.realRounds > 0 ? (r.realMeterage / r.realRounds) : 0;
                              let statusBadge = 'bg-slate-50 text-slate-500 border-slate-200';
                              if (yields > 0) {
                                const yieldLevel = classifyYield(yields, r.barType);
                                if (yieldLevel === 'performant') statusBadge = 'bg-emerald-50 text-emerald-800 border-emerald-200';
                                else if (yieldLevel === 'acceptable') statusBadge = 'bg-amber-50 text-amber-800 border-amber-200';
                                else statusBadge = 'bg-rose-50 text-rose-800 border-rose-200 animate-pulse';
                              }

                              return (
                                <tr key={idx} className="hover:bg-slate-50/50">
                                  <td className="p-2.5 font-mono text-slate-500">{dateFr(row.date)}</td>
                                  <td className="p-2.5 text-[#b8860b] font-black">{row.poste}</td>
                                  <td className="p-2.5 uppercase font-bold text-slate-400">{row.sectorGroup}</td>
                                  <td className="p-2.5 font-black uppercase text-[#b8860b]">{getChantierName(r.chantierId)}</td>
                                  <td className="p-2.5 leading-tight">
                                    <div className="font-bold uppercase">{getPersonnelName(r.minerMatricule)}</div>
                                    <div className="text-[8.5px] text-slate-400 uppercase">Aide: {getPersonnelName(r.assistantMatricule) || 'Aucun'}</div>
                                  </td>
                                  <td className="p-2.5 text-center font-mono">{r.realHoles || 0} trs / {plan.plannedHoles || 0}</td>
                                  <td className="p-2.5 text-center font-mono font-black">{fmtNum(r.realMeterage, 2)} m</td>
                                  <td className="p-2.5 text-center font-mono text-slate-400">{toFixedFr(plannedMeterageOf(plan, advances), 1)} m</td>
                                  <td className="p-2.5 text-center">
                                    <span className={`px-1.5 py-0.5 border text-[8px] font-black rounded uppercase ${statusBadge}`}>
                                      {yields > 0 ? `${toFixedFr(yields, 2)} m/v` : '—'}
                                    </span>
                                  </td>
                                  <td className="p-2.5 font-mono text-[8.5px]">
                                    ANFO {fmtKg(r.anfo)} kg | TOVEX {fmtTovexKg(r.tovex)} kg
                                  </td>
                                </tr>
                              );
                            })}
                          {metrics.consolidatedMinageRows.filter(row => selectedPosteFilter === 'Tous' || row.poste === selectedPosteFilter).length === 0 && (
                            <tr>
                              <td colSpan={10} className="p-6 text-center text-slate-400 uppercase font-black">Aucune tirée enregistrée pour ce poste</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Deblayage LHD table */}
                  <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-5 space-y-4 relative overflow-hidden shadow-2xs">
                    <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                    <h3 className="text-xs font-black uppercase text-slate-800 mt-1">Déblayage par Chargeuse LHD</h3>
                    <div className="overflow-x-auto border border-gray-100 rounded-xl">
                      <table className="w-full text-left border-collapse text-[10.5px]">
                        <thead>
                          <tr className="bg-slate-900 text-white uppercase text-[9px] font-bold">
                            <th className="p-2.5">Date</th>
                            <th className="p-2.5">Poste</th>
                            <th className="p-2.5">Code Engin</th>
                            <th className="p-2.5">Chantier / Galerie</th>
                            <th className="p-2.5">Conducteur de l'Engin</th>
                            <th className="p-2.5 text-center">Godets</th>
                            <th className="p-2.5 text-center">Volume Prévu</th>
                            <th className="p-2.5 text-center">Volume Réel</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {metrics.consolidatedDeblayageRows
                            .filter(row => selectedPosteFilter === 'Tous' || row.poste === selectedPosteFilter)
                            .map((row, idx) => {
                              const r = row.reel || {};
                              const plan = row.plan || {};
                              return (
                                <tr key={idx} className="hover:bg-slate-50/50">
                                  <td className="p-2.5 font-mono text-slate-500">{dateFr(row.date)}</td>
                                  <td className="p-2.5 text-sky-700 font-black">{row.poste}</td>
                                  <td className="p-2.5"><span className="font-mono bg-slate-100 border border-slate-200 px-2 py-0.5 rounded text-[9.5px] font-bold">{String(r.engineCode || r.engineId || '').toUpperCase().trim() || ENGIN_NON_PRECISE}</span></td>
                                  <td className="p-2.5 font-black uppercase text-[#b8860b]">{getChantierName(r.chantierId)}</td>
                                  <td className="p-2.5 uppercase font-bold">{getPersonnelName(r.driverMatricule)}</td>
                                  <td className="p-2.5 text-center font-mono">{r.godets || 0}</td>
                                  <td className="p-2.5 text-center font-mono text-slate-400">{toFixedFr((plan.volumeEstimated || 0), 1)} m³</td>
                                  <td className="p-2.5 text-center font-mono font-black text-slate-800 bg-sky-50/20">{toFixedFr((r.volumeEstimated || 0), 1)} m³</td>
                                </tr>
                              );
                            })}
                          {metrics.consolidatedDeblayageRows.filter(row => selectedPosteFilter === 'Tous' || row.poste === selectedPosteFilter).length === 0 && (
                            <tr>
                              <td colSpan={8} className="p-6 text-center text-slate-400 uppercase font-black">Aucun déblayage enregistré pour ce poste</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: PERFORMANCE RESSOURCES HUMAINES */}
              {activeTab === 'rh' && (
                <div className="space-y-8">
                  {/* Attendance info block */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="bg-white border border-[#d4af37]/35 p-5 rounded-2xl flex items-center justify-between relative overflow-hidden shadow-2xs">
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                      <div className="mt-1">
                        <span className="text-[10px] text-slate-400 font-black uppercase">Présence Réelle</span>
                        <h4 className="text-2xl font-black text-slate-800 my-1">{metrics.realPresence} agents</h4>
                        <span className="text-[9px] text-slate-500 font-bold uppercase">Agents distincts sur la période</span>
                      </div>
                      <HardHat className="w-8 h-8 text-[#b8860b]" />
                    </div>

                    <div className="bg-white border border-[#d4af37]/35 p-5 rounded-2xl flex items-center justify-between relative overflow-hidden shadow-2xs">
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                      <div className="mt-1">
                        <span className="text-[10px] text-slate-400 font-black uppercase">Agents planifiés présents</span>
                        <h4 className="text-2xl font-black text-slate-800 my-1">
                          {metrics.planPresence > 0 ? `${toFixedFr((metrics.plannedPresent / metrics.planPresence) * 100, 0)} %` : 'sans prévu'}
                        </h4>
                        <span className="text-[9px] text-slate-500 font-bold uppercase">
                          {metrics.planPresence > 0 ? `${metrics.plannedPresent} sur ${metrics.planPresence} agents planifiés` : 'Aucun agent planifié'}
                        </span>
                      </div>
                      <Activity className="w-8 h-8 text-sky-600" />
                    </div>

                    <div className="bg-white border border-[#d4af37]/35 p-5 rounded-2xl flex items-center justify-between relative overflow-hidden shadow-2xs">
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                      <div className="mt-1">
                        <span className="text-[10px] text-slate-400 font-black uppercase">Productivité Forage Moyenne</span>
                        <h4 className="text-2xl font-black text-slate-800 my-1">
                          <YieldByBar meterage18={metrics.realMeterage18} rounds18={metrics.realRounds18} meterage24={metrics.realMeterage24} rounds24={metrics.realRounds24} size="lg" layout="row" />
                        </h4>
                        <span className="text-[9px] text-slate-500 font-bold uppercase">Sur {metrics.totalRealRounds} volées tirées</span>
                      </div>
                      <Award className="w-8 h-8 text-emerald-600" />
                    </div>
                  </div>

                  {/* Miner Productivity Leaderboard */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-white border border-[#d4af37]/35 p-6 rounded-2xl space-y-4 relative overflow-hidden shadow-2xs">
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                      <h3 className="text-xs font-black uppercase text-slate-800 tracking-wide flex items-center gap-1.5 mt-1">
                        <Award className="w-4 h-4 text-amber-500" /> Classement Mineurs (Forage)
                      </h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-[10px]">
                          <thead>
                            <tr className="bg-slate-100 text-slate-700 font-black uppercase">
                              <th className="p-2 text-center w-10">Rang</th>
                              <th className="p-2">Mineur / Matricule</th>
                              <th className="p-2 text-center">Volées</th>
                              <th className="p-2 text-center">Trous</th>
                              <th className="p-2 text-right">Métrage (m)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100 font-bold">
                            {leaderboards.rankedMiners.slice(0, 5).map((m, idx) => (
                              <tr key={idx} className="hover:bg-slate-50">
                                <td className="p-2 text-center">
                                  <RankBadge rank={idx + 1} />
                                </td>
                                <td className="p-2">
                                  <div className="uppercase font-black text-slate-800">{m.name || m.matricule}</div>
                                  <div className="text-[8.5px] text-slate-400 font-bold">{m.matricule}</div>
                                </td>
                                <td className="p-2 text-center font-mono">{m.rounds}</td>
                                <td className="p-2 text-center font-mono text-slate-500">{m.holes}</td>
                                <td className="p-2 text-right font-mono font-black text-[#b8860b]">{toFixedFr(m.meters, 1)} m</td>
                              </tr>
                            ))}
                            {leaderboards.rankedMiners.length === 0 && (
                              <tr>
                                <td colSpan={5} className="p-4 text-center text-slate-400 uppercase font-black">Aucune performance individuelle détectée</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="bg-white border border-[#d4af37]/35 p-6 rounded-2xl space-y-4 relative overflow-hidden shadow-2xs">
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                      <h3 className="text-xs font-black uppercase text-slate-800 tracking-wide flex items-center gap-1.5 mt-1">
                        <Truck className="w-4 h-4 text-sky-500" /> Classement Conducteurs LHD (Volumes Déblayés)
                      </h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-[10px]">
                          <thead>
                            <tr className="bg-slate-100 text-slate-700 font-black uppercase">
                              <th className="p-2 text-center w-10">Rang</th>
                              <th className="p-2">Conducteur / Matricule</th>
                              <th className="p-2 text-center">Postes</th>
                              <th className="p-2 text-center">Godets</th>
                              <th className="p-2 text-right">Volume (m³)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100 font-bold">
                            {leaderboards.rankedDrivers.slice(0, 5).map((d, idx) => (
                              <tr key={idx} className="hover:bg-slate-50">
                                <td className="p-2 text-center">
                                  <RankBadge rank={idx + 1} />
                                </td>
                                <td className="p-2">
                                  <div className="uppercase font-black text-slate-800">{d.name || d.matricule}</div>
                                  <div className="text-[8.5px] text-slate-400 font-bold">{d.matricule}</div>
                                </td>
                                <td className="p-2 text-center font-mono">{d.count}</td>
                                <td className="p-2 text-center font-mono text-slate-500">{d.godets}</td>
                                <td className="p-2 text-right font-mono font-black text-sky-700">{toFixedFr(d.volume, 1)} m³</td>
                              </tr>
                            ))}
                            {leaderboards.rankedDrivers.length === 0 && (
                              <tr>
                                <td colSpan={5} className="p-4 text-center text-slate-400 uppercase font-black">Aucune performance individuelle détectée</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>

                  {/* Rendement individuel d'un agent */}
                  <div className="bg-slate-900 border border-[#d4af37]/45 text-white rounded-3xl p-6 space-y-4 relative overflow-hidden shadow-lg">
                    <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                    <div className="border-b border-slate-800 pb-3 mt-1">
                      <span className="text-[#ffd700] text-[8.5px] font-black uppercase tracking-widest block">Dossier individuel</span>
                      <h3 className="text-xs font-black uppercase tracking-wide text-white mt-1">Rendement individuel d'un agent</h3>
                      <p className="text-[9.5px] text-slate-400 font-medium leading-normal mt-1">
                        Calcule le rendement individuel d'un agent sur la période choisie, à partir des registres scellés de Forage et de Déblayage.
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3 items-end">
                      <div className="w-full sm:w-80">
                        <label className="text-[8.5px] text-slate-400 uppercase font-black block mb-1.5">Sélectionner ou Saisir le Matricule de l'Agent</label>
                        <select 
                          value={hrSearchMatricule}
                          onChange={(e) => setHrSearchMatricule(e.target.value)}
                          className="w-full bg-slate-800 border border-slate-700 text-xs font-black uppercase text-white rounded-xl px-3 py-2.5 outline-none cursor-pointer"
                        >
                          <option value="">-- Choisir un agent --</option>
                          {employees.map(emp => (
                            <option key={emp.id} value={emp.matricule || emp.id}>
                              {emp.nom && emp.prenom ? `${emp.nom} ${emp.prenom}` : emp.nom || emp.id} ({emp.matricule || 'Sans matricule'})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="w-full sm:w-auto">
                        <input 
                          type="text" 
                          placeholder="Saisir matricule direct (ex: M001)"
                          value={hrSearchMatricule}
                          onChange={(e) => setHrSearchMatricule(e.target.value)}
                          className="w-full bg-slate-800 border border-slate-700 text-xs font-black uppercase text-white rounded-xl px-3 py-2.5 outline-none placeholder:text-slate-500"
                        />
                      </div>
                    </div>

                    {hrSearchMatricule ? (() => {
                      const mat = hrSearchMatricule.trim().toUpperCase();
                      // Uniquement la période sélectionnée (registres scellés + planning de la veille)
                      const periodProdDocs = metrics.alignedDays.map(d => d.prodDoc).filter(Boolean);
                      const periodPlanDocs = metrics.alignedDays.map(d => d.planDoc).filter(Boolean);
                      const miner = calculateMinerStats(mat, periodProdDocs);
                      const driver = calculateDriverStats(mat, periodProdDocs);
                      const chief = calculateChiefStats(mat, periodProdDocs, periodPlanDocs, advances);
                      const assistant = calculateAssistantMinerStats(mat, periodProdDocs);

                      const hasMinerData = miner.totalRounds > 0;
                      const hasDriverData = driver.totalVolume > 0;
                      const hasChiefData = chief.shiftsLed > 0;
                      const hasAssistantData = assistant.roundsAssisted > 0;

                      if (!hasMinerData && !hasDriverData && !hasChiefData && !hasAssistantData) {
                        return (
                          <div className="bg-slate-800/40 border border-slate-700 p-4 rounded-xl text-center text-slate-400 text-[10px] uppercase font-black">
                            Aucune activité détectée pour le matricule {mat} sur la période sélectionnée.
                          </div>
                        );
                      }

                      return (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                          {/* Miner Card */}
                          {hasMinerData && (
                            <div className="bg-slate-800 border border-slate-700 rounded-xl p-4.5 space-y-3.5">
                              <span className="text-[9px] font-black text-[#ffd700] uppercase tracking-wide block border-b border-slate-700 pb-1.5">Profil : Mineur de Tir</span>
                              <div className="grid grid-cols-2 gap-3.5">
                                <div>
                                  <span className="text-[8px] text-slate-400 uppercase font-bold">Mètres Forés</span>
                                  <div className="text-sm font-mono font-black text-white">{toFixedFr(miner.totalMeters, 1)} m</div>
                                </div>
                                <div>
                                  <span className="text-[8px] text-slate-400 uppercase font-bold">Rendement de Tir</span>
                                  <div className="text-sm font-mono font-black"><YieldByBar meterage18={miner.meters18} rounds18={miner.rounds18} meterage24={miner.meters24} rounds24={miner.rounds24} size="sm" /></div>
                                </div>
                                <div>
                                  <span className="text-[8px] text-slate-400 uppercase font-bold">Explosifs Totaux</span>
                                  <div className="text-sm font-mono font-black text-white">{fmtKg(miner.totalExplosives)} kg</div>
                                </div>
                                <div>
                                  <span className="text-[8px] text-slate-400 uppercase font-bold">Consommation Spécifique</span>
                                  <div className="text-sm font-mono font-black text-rose-400">{toFixedFr(miner.specificExplosiveConsumption, 2)} kg/m</div>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Driver Card */}
                          {hasDriverData && (
                            <div className="bg-slate-800 border border-slate-700 rounded-xl p-4.5 space-y-3.5">
                              <span className="text-[9px] font-black text-sky-400 uppercase tracking-wide block border-b border-slate-700 pb-1.5">Profil : Conducteur LHD</span>
                              <div className="grid grid-cols-2 gap-3.5">
                                <div>
                                  <span className="text-[8px] text-slate-400 uppercase font-bold">Volume Déblayé</span>
                                  <div className="text-sm font-mono font-black text-white">{toFixedFr(driver.totalVolume, 1)} m³</div>
                                </div>
                                <div>
                                  <span className="text-[8px] text-slate-400 uppercase font-bold">Godets chargés</span>
                                  <div className="text-sm font-mono font-black text-sky-400">{driver.totalGodets}</div>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Chief Card */}
                          {hasChiefData && (
                            <div className="bg-slate-800 border border-slate-700 rounded-xl p-4.5 space-y-3.5">
                              <span className="text-[9px] font-black text-purple-400 uppercase tracking-wide block border-b border-slate-700 pb-1.5">Profil : Chef de Poste</span>
                              <div className="grid grid-cols-2 gap-3.5">
                                <div>
                                  <span className="text-[8px] text-slate-400 uppercase font-bold">Postes dirigés</span>
                                  <div className="text-sm font-mono font-black text-white">{chief.shiftsLed} postes</div>
                                </div>
                                <div>
                                  <span className="text-[8px] text-slate-400 uppercase font-bold">Réalisation du métrage prévu</span>
                                  <div className="text-sm font-mono font-black text-purple-400">{chief.metersAchievementRate === null ? '—' : `${toFixedFr(chief.metersAchievementRate, 1)}%`}</div>
                                </div>
                                <div className="col-span-2">
                                  <span className="text-[8px] text-slate-400 uppercase font-bold block mb-1">Métrage sous sa direction</span>
                                  <div className="text-xs font-mono font-black text-slate-200">{toFixedFr(chief.totalMetersUnderManagement, 1)} m forés{chief.totalPlannedMetersUnderManagement > 0 ? ` sur ${toFixedFr(chief.totalPlannedMetersUnderManagement, 1)} m prévus` : ''}</div>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Assistant Miner Card */}
                          {hasAssistantData && (
                            <div className="bg-slate-800 border border-slate-700 rounded-xl p-4.5 space-y-3.5">
                              <span className="text-[9px] font-black text-teal-400 uppercase tracking-wide block border-b border-slate-700 pb-1.5">Profil : Aide-Mineur</span>
                              <div className="grid grid-cols-2 gap-3.5">
                                <div>
                                  <span className="text-[8px] text-slate-400 uppercase font-bold">Volées assistées</span>
                                  <div className="text-sm font-mono font-black text-white">{assistant.roundsAssisted} volées</div>
                                </div>
                                <div>
                                  <span className="text-[8px] text-slate-400 uppercase font-bold">Métrage assisté</span>
                                  <div className="text-sm font-mono font-black text-teal-400">{toFixedFr(assistant.totalMetersAssisted, 1)} m</div>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })() : (
                      <div className="bg-slate-800/40 border border-slate-700 p-4 rounded-xl text-center text-slate-400 text-[10px] uppercase font-black">
                        Veuillez sélectionner un collaborateur pour compiler son dossier d'activité consolidé.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB: DOSSIERS RH PREMIUM */}
              {activeTab === 'rh_premium' && (
                <RHDossiersPremium 
                  employees={employees}
                  allProductionDocs={allProductionDocs}
                  allPlanningSheets={allPlanningSheets}
                />
              )}

              {/* TAB 5: MATÉRIEL & MAINTENANCE */}
              {activeTab === 'materiel' && (
                <div className="space-y-8">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="bg-white border border-[#d4af37]/35 p-5 rounded-2xl flex items-center justify-between relative overflow-hidden shadow-2xs">
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                      <div className="mt-1">
                        <span className="text-[10px] text-slate-400 font-black uppercase">Engins actifs (déblayage)</span>
                        <h4 className="text-2xl font-black text-slate-800 my-1">{activeEngines.length} {activeEngines.length > 1 ? 'Scooptrams' : 'Scooptram'}</h4>
                        <span className="text-[9px] text-slate-500 font-bold uppercase">Ayant déblayé sur la période</span>
                      </div>
                      <Cpu className="w-8 h-8 text-purple-600" />
                    </div>

                    <div className="bg-white border border-[#d4af37]/35 p-5 rounded-2xl flex items-center justify-between relative overflow-hidden shadow-2xs">
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                      <div className="mt-1">
                        <span className="text-[10px] text-slate-400 font-black uppercase">Volume Moyen par Engin</span>
                        <h4 className="text-2xl font-black text-slate-800 my-1">
                          {toFixedFr(avgVolumePerEngine, 1)} m³
                        </h4>
                        <span className="text-[9px] text-slate-500 font-bold uppercase">Déblayage, période consolidée</span>
                      </div>
                      <Layers className="w-8 h-8 text-emerald-600" />
                    </div>

                    <div className="bg-white border border-[#d4af37]/35 p-5 rounded-2xl flex items-center justify-between relative overflow-hidden shadow-2xs">
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                      <div className="mt-1">
                        <span className="text-[10px] text-slate-400 font-black uppercase">Cumul Heures Maintenance</span>
                        <h4 className="text-2xl font-black text-purple-700 my-1">{toFixedFr(metrics.totalRealMaintHours, 1)} Heures</h4>
                        <span className="text-[9px] text-slate-500 font-bold uppercase">Heures réelles — brigade technique</span>
                      </div>
                      <Wrench className="w-8 h-8 text-purple-500" />
                    </div>
                  </div>

                  {/* Loader Specific Fleet Performance */}
                  <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-5 space-y-4 relative overflow-hidden shadow-2xs">
                    <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                    <h3 className="text-xs font-black uppercase text-slate-800 mt-1">Déblayage & heures de la brigade technique par engin</h3>
                    <div className="overflow-x-auto border border-gray-100 rounded-xl">
                      <table className="w-full text-left border-collapse text-[10.5px]">
                        <thead>
                          <tr className="bg-slate-900 text-white uppercase text-[9px] font-bold">
                            <th className="p-2.5">Engin</th>
                            <th className="p-2.5 text-center">Lignes de déblayage</th>
                            <th className="p-2.5 text-center">Volume Cumulé</th>
                            <th className="p-2.5 text-center">Heures brigade technique</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {lhdStats.map((engine, idx) => {
                            return (
                              <tr key={idx} className="hover:bg-slate-50/50">
                                <td className="p-2.5 font-mono font-extrabold text-slate-800 text-base">{engine.code === ENGIN_NON_PRECISE ? 'Engin non précisé' : engine.code}</td>
                                <td className="p-2.5 text-center font-bold text-slate-600">{engine.countDeblayage}</td>
                                <td className="p-2.5 text-center font-mono font-extrabold text-slate-900 bg-sky-50/15">{toFixedFr(engine.volume, 1)} m³</td>
                                <td className="p-2.5 text-center font-mono text-purple-700 font-bold">{toFixedFr(engine.hoursMaint, 1)} h ({engine.countMaint} {engine.countMaint > 1 ? 'affectations' : 'affectation'})</td>
                              </tr>
                            );
                          })}
                          {lhdStats.length === 0 && (
                            <tr>
                              <td colSpan={4} className="p-4 text-center text-slate-400 uppercase font-black">Aucun engin n'a déblayé sur cette période</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Technical Maintenance Registry */}
                  <div className="bg-white border border-gray-100 rounded-2xl p-5 space-y-4 shadow-2xs">
                    <h3 className="text-xs font-black uppercase text-slate-800">Affectations de la brigade technique (heures réelles)</h3>
                    <div className="overflow-x-auto border border-gray-100 rounded-xl">
                      <table className="w-full text-left border-collapse text-[10.5px]">
                        <thead>
                          <tr className="bg-slate-900 text-white uppercase text-[9px] font-bold">
                            <th className="p-2.5">Date</th>
                            <th className="p-2.5">Poste</th>
                            <th className="p-2.5">Technicien / Brigade</th>
                            <th className="p-2.5">Machine / Code</th>
                            <th className="p-2.5 text-center">Durée Intervention</th>
                            <th className="p-2.5">Descriptif des Travaux Clés</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {metrics.consolidatedMaintenanceRows.map((row, idx) => {
                            const r = maintenanceReelOf(row);
                            const duration = maintenanceHoursOf(row);
                            return (
                              <tr key={idx} className="hover:bg-purple-50/5">
                                <td className="p-2.5 text-slate-600 font-bold whitespace-nowrap">{row.date ? dateFr(String(row.date)) : '—'}</td>
                                <td className="p-2.5 text-purple-700 font-black">{row.poste}</td>
                                <td className="p-2.5 uppercase font-black text-slate-800">{getPersonnelName(r.agentMatricule || r.mechanicMatricule) || r.agentName || '—'}</td>
                                <td className="p-2.5"><span className="font-mono bg-purple-50 text-purple-800 px-2 py-0.5 border border-purple-100 rounded text-[9.5px] font-bold">{r.engineCode || r.engineId || '-'}</span></td>
                                <td className="p-2.5 text-center font-mono font-extrabold text-purple-900">{toFixedFr(duration, 1)} h</td>
                                <td className="p-2.5 text-slate-600 font-medium leading-relaxed">{r.workDescription || '—'}</td>
                              </tr>
                            );
                          })}
                          {metrics.consolidatedMaintenanceRows.length === 0 && (
                            <tr>
                              <td colSpan={6} className="p-4 text-center text-slate-400 uppercase font-black">Aucune affectation de la brigade technique déclarée</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: CAUSES DE NON-RÉALISATION — Forage & Minage uniquement */}
              {activeTab === 'causes' && (
                <div className="space-y-6">
                  {/* Filtres */}
                  <div className="flex flex-wrap items-end gap-4 mb-6 bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                    <div className="flex flex-col gap-1 min-w-[200px]">
                      <label className="text-xs font-semibold text-slate-500 uppercase">Mois</label>
                      <select 
                        value={selectedCauseMonth}
                        onChange={(e) => setSelectedCauseMonth(e.target.value)}
                        className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-slate-800"
                      >
                        {last12Months.map(m => (
                          <option key={m.value} value={m.value}>{m.label}</option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1 min-w-[200px]">
                      <label className="text-xs font-semibold text-slate-500 uppercase">Type d'écart</label>
                      <select
                        value={selectedCauseKind}
                        onChange={(e) => setSelectedCauseKind(e.target.value as 'all' | MinageGapKind)}
                        className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-slate-800"
                      >
                        <option value="all">Tous les écarts</option>
                        <option value="volee_ratee">Volées ratées</option>
                        <option value="rendement_faible">{GAP_KIND_LABELS.rendement_faible}</option>
                      </select>
                    </div>

                    <div className="text-xs text-slate-500 pb-2">
                      Non justifiées : <strong className="text-slate-800">{unjustifiedCount}</strong>
                    </div>
                  </div>

                  <p className="text-xs text-slate-500">
                    Forage & Minage — causes saisies pour les volées ratées et les volées à rendement faible, sur la période d'exploitation de {selectedCauseMonthLabel}.
                  </p>

                  {/* Camemberts */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {selectedCauseKind === 'all' && (
                      <>
                        <div className="lg:col-span-2">
                          <CausesChart
                            data={globalCausesData}
                            title={`Toutes les causes — ${selectedCauseMonthLabel}`}
                          />
                        </div>
                        <CausesChart
                          data={voleeRateeCausesData}
                          title="Causes — Volées ratées"
                        />
                        <CausesChart
                          data={rendementFaibleCausesData}
                          title="Causes — Rendement faible"
                        />
                      </>
                    )}
                    {selectedCauseKind === 'volee_ratee' && (
                      <CausesChart
                        data={voleeRateeCausesData}
                        title={`Causes — Volées ratées — ${selectedCauseMonthLabel}`}
                      />
                    )}
                    {selectedCauseKind === 'rendement_faible' && (
                      <CausesChart
                        data={rendementFaibleCausesData}
                        title={`Causes — Rendement faible — ${selectedCauseMonthLabel}`}
                      />
                    )}
                  </div>

                  {/* Top 3 causes par type d'écart */}
                  <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
                    <h3 className="text-lg font-bold text-slate-800 mb-6 font-['Space_Grotesk']">
                      Top 3 des causes — {selectedCauseMonthLabel}
                    </h3>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      {(['volee_ratee', 'rendement_faible'] as MinageGapKind[]).map(kind => {
                        const top3 = getTop3Causes(kind);
                        return (
                          <div key={kind} className="space-y-4">
                            <h4 className="text-sm font-bold text-slate-600 uppercase tracking-wider border-b border-slate-100 pb-2">
                              {GAP_KIND_LABELS[kind]}
                            </h4>
                            {top3.length === 0 ? (
                              <p className="text-xs text-slate-400 italic">Aucune explication enregistrée sur cette période.</p>
                            ) : (
                              <div className="space-y-3">
                                {top3.map((cause, idx) => (
                                  <div key={cause.id} className="flex items-center gap-3">
                                    <span className="text-xs font-bold text-slate-400 w-6 text-center">
                                      #{idx + 1}
                                    </span>
                                    <div className="flex-1 h-3 bg-slate-100 rounded-full overflow-hidden">
                                      <div 
                                        className="h-full rounded-full transition-all duration-500"
                                        style={{ 
                                          width: `${cause.percentage}%`,
                                          backgroundColor: CAUSE_COLORS[cause.id] || '#94A3B8'
                                        }}
                                      />
                                    </div>
                                    <span className="text-sm text-slate-700 min-w-[140px] truncate">
                                      {cause.label}
                                    </span>
                                    <span className="text-sm font-bold text-slate-900 tabular-nums">
                                      {cause.count} <span className="text-slate-400 font-normal">({cause.percentage}%)</span>
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </Suspense>
          )}
        </div>
    </div>
  );
};
