import React, { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { recordSectorOf } from '../lib/sectorAggregates';
import { summarizeDay } from '../lib/daySummaries';
import { 
  Layers,
  HardHat,
  Bomb,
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
import { onSnapshot, doc, collection, query, where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../lib/firebase';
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
import { AnalyseBanner, LampTabs, GoldSegment, FrPeriodField } from '../components/analyse/AnalyseHeader';
import { Anchor, CollapsibleSection, NewsTicker, SectionNav, SummaryPill, useBlockState, prefersReducedMotion, type NavItem, type TickerItem, type TickerStatus } from '../components/dt/VueEnsembleKit';
import { MineShaft, type ShaftLevel } from '../components/dt/MineShaft';
import { usePresentationMode, PresentationButton, PresentationBar, PRESENTATION_WRAPPER } from '../components/dt/PresentationMode';
import { KpiCard } from '../components/KpiCard';
import { RhPodium } from '../components/dt/RhPodium';
import { classifyYield, countsInYieldAverage } from '../lib/yieldClassification';
import { addToBarTotals, barOfRow, type BarTotalsMap } from '../lib/operationTypes';
import { theoreticalAnfoOfRow } from '../lib/theoreticalAnfo';
import { YieldByBar } from '../components/YieldByBar';
import { explosifsEcartState, EXPLOSIFS_ECART_LABEL } from '../lib/explosifsDeviation';
import { fmtNum, fmtKg, fmtTovexKg, chartTooltipFormatter, toFixedFr, axisTickFr } from '../lib/formatNumber';

const SectorsCompare = lazy(() => import('../components/SectorsCompare').then(m => ({ default: m.SectorsCompare })));
const MonthlyCompare = lazy(() => import('../components/dt/MonthlyCompare').then(m => ({ default: m.MonthlyCompare })));
const ChantierAnalysisPremium = lazy(() => import('../components/ChantierAnalysisPremium').then(m => ({ default: m.ChantierAnalysisPremium })));
const BureImiterEstPremium = lazy(() => import('../components/BureImiterEstPremium').then(m => ({ default: m.BureImiterEstPremium })));
const SmartAlertsCenter = lazy(() => import('../components/SmartAlertsCenter').then(m => ({ default: m.SmartAlertsCenter })));
const PredictiveIntelligencePremium = lazy(() => import('../components/PredictiveIntelligencePremium').then(m => ({ default: m.PredictiveIntelligencePremium })));
const CausesPanel = lazy(() => import('../components/analyse/CausesPanel').then(m => ({ default: m.CausesPanel })));
const MaterielPanel = lazy(() => import('../components/analyse/MaterielPanel').then(m => ({ default: m.MaterielPanel })));
const RHDossiersPremium = lazy(() => import('../components/RHDossiersPremium').then(m => ({ default: m.RHDossiersPremium })));
import { 
  calculateChiefStats, 
  calculateAssistantMinerStats 
} from '../lib/rhCalculations';
import { subscribeShared } from '../lib/sharedData';
import { countedRealMeters, countsInMeterRatios, isCreusementDivers } from '../lib/meterageGate';

// Onglets qui dépendent de la période choisie en haut de page (les autres lisent tout l'historique)
const PERIOD_TABS: string[] = ['cockpit', 'secteurs', 'rh', 'materiel', 'sectors_compare', 'rankings', 'bure'];

// Causes des explications de non-réalisation du FORAGE & MINAGE (règle actuelle + anciennes causes encore en base)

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
/** Veille d'une date AAAA-MM-JJ (calcul UTC). */
const prevDayOf = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 1));
  return d.toISOString().slice(0, 10);
};

const dateFr = (iso: string): string => {
  try { return format(parseISO(iso), 'dd/MM/yyyy'); } catch { return iso; }
};

export interface AnalyseDashboardProps {
  pillar?: 'strategie' | 'terrain' | 'rh' | 'logistique';
}

// Blocs du Cockpit (ordre du puits de mine).
const COCKPIT_BLOCKS = ['ck_activites', 'ck_synthese', 'ck_priorites', 'ck_explosifs', 'ck_evolution'];
/** Couleur d'un taux de réalisation : règle unique de la plateforme (vert ≥ 100 %, ambre 80–99 %, rouge < 80 %). */
const rateTone = (pct: number | null): 'ok' | 'warn' | 'bad' | 'none' =>
  pct === null ? 'none' : pct >= 100 ? 'ok' : pct >= RED_BELOW_PCT ? 'warn' : 'bad';

// Titre et pictogramme de chaque page d'analyse (avant : « Pilotage de la direction » partout).
const PILLAR_TITLES: Record<string, { title: string; icon: React.ReactNode }> = {
  strategie: { title: 'Pilotage & stratégie', icon: <Activity /> },
  terrain: { title: 'Performance terrain', icon: <Layers /> },
  rh: { title: 'Ressources humaines', icon: <HardHat /> },
  logistique: { title: 'Matériel & historiques', icon: <Wrench /> },
  none: { title: 'Analyses de la direction', icon: <Activity /> },
};

// Nom de chaque module (capsule du mode présentation).
const TAB_LABELS: Record<string, string> = {
  cockpit: 'Cockpit direction', alerts: "Centre d'alertes", predictive: 'Échéancier chantiers',
  chantiers_premium: 'Analyse chantiers', secteurs: 'Détail secteurs', sectors_compare: 'Comparatif secteurs', bure: 'Focus Bure Imiter Est',
  rh_premium: 'Dossiers RH', rh: 'Classements & palmarès', rankings: 'Classements & palmarès',
  materiel: 'Matériels & maintenance', trends: 'Historique & tendances', causes: 'Causes de non-réalisation',
};

// Pictogramme de chaque module (onglets éclairés par le casque).
const TAB_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  cockpit: Activity, alerts: ShieldAlert, predictive: Sparkles,
  chantiers_premium: Gauge, secteurs: Layers, sectors_compare: Filter, bure: Train,
  rh_premium: FileText, rh: Award, rankings: Award,
  materiel: Wrench, trends: TrendingUp, causes: AlertTriangle,
};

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
  // Cockpit au langage de l'Espace DT : blocs repliables (mémorisés) et mode présentation.
  const cockpitBlocks = useBlockState(COCKPIT_BLOCKS);
  // Détail secteurs : tableaux repliables, affichés par tranches (les mois complets comptent des centaines de volées).
  const terrainBlocks = useBlockState(['tr_tirees', 'tr_deblayage']);
  const [tireesShown, setTireesShown] = useState(40);
  const [deblayageShown, setDeblayageShown] = useState(40);
  const presentation = usePresentationMode();
  // Périmètre des alertes : la période choisie en haut de page, ou tout l'historique
  const [alertScope, setAlertScope] = useState<'period' | 'all'>('period');

  // Sync activeTab when pillar or defaultTab changes
  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab]);
  
  // Drilldown sub-filters inside Secteurs tab
  const [selectedPosteFilter, setSelectedPosteFilter] = useState<'Tous' | 'Poste 1' | 'Poste 2' | 'Poste 3'>('Tous');

  // Database States
  const [chantiers, setChantiers] = useState<any[]>([]);
  const [attachements, setAttachements] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [allPlanningSheets, setAllPlanningSheets] = useState<any[]>([]);
  const [allProductionDocs, setAllProductionDocs] = useState<any[]>([]);
  const [platformSettings, setPlatformSettings] = useState<any>({});
  const [loading, setLoading] = useState(true);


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
    // Attachements (certification géomètre + consommation réelle) : lisibles seulement par Superadmin et Direction.
    // Les autres rôles reçoivent une erreur de permission : on garde la liste vide et le RH reste au déclaré.
    const unsubAtt = onSnapshot(query(collection(db, 'attachements'), where('siteId', '==', 'SMI')),
      (snap) => setAttachements(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      () => setAttachements([]));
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
      unsubAtt();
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
    const realByBar: BarTotalsMap = {};
    let realRounds18 = 0;
    let realMeterage24 = 0;
    let realRounds24 = 0;
    let totalPlanRounds = 0;
    let totalRealAnfo = 0;
    let totalPlanAnfo = 0;
    let totalRealTovex = 0;
    // ANFO et Tovex des seules lignes comptées au mètre (jamais un creusement divers) : base des ratios « kg/m »
    let ratioRealAnfo = 0;
    let ratioRealTovex = 0;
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
            // Porte du métrage : un creusement divers (payé au devis) vaut 0 m et reste hors des moyennes et des kg/m
            const met = countedRealMeters(r);
            totalRealMeterage += met;
            dayAgg.realMet += met;
            totalRealRounds += Number(reel.realRounds || 0);
            // Cumul par barre : 1.8m et 2.4m ne sont jamais mélangées dans une moyenne
            if (countsInYieldAverage(met, Number(reel.realRounds || 0), reel.volee_ratee)) {
              const bar = barOfRow(r);
              if (bar === '2.4m') {
                realMeterage24 += met;
                realRounds24 += Number(reel.realRounds || 0);
              } else if (bar === '1.8m') {
                realMeterage18 += met;
                realRounds18 += Number(reel.realRounds || 0);
              }
              addToBarTotals(realByBar, bar, met, Number(reel.realRounds || 0));
            }
            totalRealAnfo += Number(reel.anfo || 0);
            totalRealTovex += Number(reel.tovex || 0);
            if (countsInMeterRatios(r)) { ratioRealAnfo += Number(reel.anfo || 0); ratioRealTovex += Number(reel.tovex || 0); }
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

      const realMet = minageRows.reduce((acc, r) => acc + countedRealMeters(r), 0); // un creusement divers : 0 m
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
      realByBar,
      realRounds18,
      realMeterage24,
      realRounds24,
      totalPlanRounds,
      totalRealAnfo,
      totalPlanAnfo,
      totalRealTovex,
      ratioRealAnfo,
      ratioRealTovex,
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
  // Règle de secteur du Cockpit (trois secteurs d'exploitation), partagée avec l'onglet Matériels
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const inThreeSectors = useCallback((row: any) => isTargetSector(getRecordSectorGroup(row)), [chantiers]);
  // Registres de la période choisie (mêmes jours que toute l'Analyse) pour le Dossier RH
  const rhPeriodDocs = useMemo(() => metrics.alignedDays.map(d => d.prodDoc).filter(Boolean), [metrics.alignedDays]);
  // Classements : période précédente (mois de clôture précédent, ou veille) pour l'évolution des rangs du podium.
  const prevAlignedDays = useMemo(() => buildAlignedDays({
    reportType, filterDate: prevDayOf(filterDate), filterMonth: previousMonthKey(filterMonth), closures,
    productionDocs: allProductionDocs, planningSheets: allPlanningSheets, todayStr: format(new Date(serverNow()), 'yyyy-MM-dd')
  }), [reportType, filterDate, filterMonth, closures, allProductionDocs, allPlanningSheets]);
  const rankAssistants = (days: AlignedDay[]) => {
    const docs = days.map(d => d.prodDoc).filter(Boolean);
    return employees
      .filter((e: any) => e.fonction === 'AIDE_MINEUR' && e.status === 'actif')
      .map((e: any) => ({ ...calculateAssistantMinerStats(e.matricule, docs), name: `${e.nom || ''} ${e.prenom || ''}`.trim() }))
      .filter((st: any) => st.totalMetersAssisted > 0)
      .sort((a: any, b: any) => b.totalMetersAssisted - a.totalMetersAssisted || b.roundsAssisted - a.roundsAssisted);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const assistantsRank = useMemo(() => rankAssistants(metrics.alignedDays), [metrics.alignedDays, employees]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const assistantsPrevRank = useMemo(() => rankAssistants(prevAlignedDays), [prevAlignedDays, employees]);

  const minageRate = metrics.totalPlanMeterage > 0 ? (metrics.totalRealMeterage / metrics.totalPlanMeterage) * 100 : null;
  const deblayageRate = metrics.totalPlanVolume > 0 ? (metrics.totalRealVolume / metrics.totalPlanVolume) * 100 : null;
  const extractionRate = metrics.totalPlanWagons > 0 ? (metrics.totalRealWagons / metrics.totalPlanWagons) * 100 : null;

  // Specific explosive calculations
  // ANFO seul : Tovex et amorces ne sont jamais additionnés à l'ANFO
  // Sans les explosifs des creusements divers : ils n'ont aucun mètre en face (porte du métrage)
  const realSpecificExp = metrics.totalRealMeterage > 0 ? metrics.ratioRealAnfo / metrics.totalRealMeterage : 0;
  const realSpecificTovex = metrics.totalRealMeterage > 0 ? metrics.ratioRealTovex / metrics.totalRealMeterage : 0;

  // Théorique = calcul technique (getExplosifsData), ligne par ligne, sur les volées RÉELLEMENT tirées —
  // même méthode que l'Espace DT. Pas le prévu déclaré en planification (plan.anfo/plan.tovex), qui peut
  // diverger du calcul technique dès qu'il a été surchargé manuellement par le planificateur.
  // Les lignes de gabarit inconnu sont exclues du théorique ET du réel comparé, pour un ratio kg/m cohérent.
  let theorExpTotal = 0;
  let knownRealMeterage = 0;
  metrics.consolidatedMinageRows.forEach((r: any) => {
    // Théorique par type d'avancement, section et barre (réglages de l'Administration) ; null = ligne exclue
    if (isCreusementDivers(r)) return; // payé au devis : aucun mètre, hors du théorique au mètre
    const theo = theoreticalAnfoOfRow(r, chantiers);
    if (theo === null) return;
    theorExpTotal += theo;
    knownRealMeterage += countedRealMeters(r);
  });
  const theorSpecificExp = knownRealMeterage > 0 ? theorExpTotal / knownRealMeterage : 0;
  // Écart au théorique : `null` quand le théorique n'est pas calculable (aucune ligne de gabarit connu)
  const expVariancePct: number | null = theorSpecificExp > 0 ? ((realSpecificExp - theorSpecificExp) / theorSpecificExp) * 100 : null;
  const expEcartState = explosifsEcartState(expVariancePct);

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
            // Un creusement divers n'a jamais de mètres (payé au devis) : une volée tirée suffit pour dire qu'il a travaillé
            if (r.meters <= 0 && !(r.isDF && r.rounds > 0)) return;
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
      const st = calculateChiefStats(mat, sealedDocsInScope, allPlanningSheets, advances, chantiers);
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

  // Parc d'engins (scooptrams) : volume déblayé et heures RÉELLES de la brigade technique, par engin.
  // Une ligne sans engin n'invente pas de machine : elle est regroupée sous « Engin non précisé ».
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
    <div className="inline-flex rounded-lg bg-[#F6F1E3] border border-[#E8DDBE] p-0.5">
      {([['period', 'Période choisie'], ['all', "Tout l'historique"]] as const).map(([val, label]) => (
        <button
          key={val}
          type="button"
          onClick={() => setAlertScope(val)}
          className={`px-3 py-1.5 rounded-md text-[9.5px] font-black uppercase transition-all cursor-pointer ${
            alertScope === val ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white' : 'text-[#7C6A3E] hover:text-[#4A3A16]'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="an-theme space-y-8 max-w-7xl mx-auto pb-16 font-sans p-2 sm:p-4">
      
      {/* En-tête au langage de l'Espace DT : titre propre à chaque page, réglages de période dans l'écrin de droite */}
      <AnalyseBanner
        id="analyse-dashboard-header"
        title={PILLAR_TITLES[pillar || 'none'].title}
        subtitle={<>Hydromines · Mine d'Imiter (SMI) · {renderPeriodLabel()}</>}
        icon={PILLAR_TITLES[pillar || 'none'].icon}
        controls={
          <>
            <GoldSegment
              ariaLabel="Type de période"
              value={reportType}
              options={[['day', 'Quotidien'], ['month', 'Mensuel']] as const}
              onChange={(v) => setReportType(v)}
            />
            {reportType === 'day' ? (
              <FrPeriodField kind="date" label="Jour" value={filterDate} onChange={setFilterDate} />
            ) : (
              <FrPeriodField kind="month" label="Mois" value={filterMonth} onChange={setFilterMonth} />
            )}
          </>
        }
      />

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
                  { id: 'rh', label: 'Classements & palmarès' },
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
              { id: 'rh', label: 'Classements & palmarès', icon: <Award className="w-4 h-4" /> },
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
          <LampTabs
            ariaLabel="Modules de la page"
            layoutId="an-helmet"
            active={activeTab}
            onTab={(id) => setActiveTab(id as any)}
            tabs={activeCategoryData.tabs.map(t => ({ id: t.id, label: t.label, icon: TAB_ICONS[t.id] || Activity }))}
          />
        );
      })()}

      {/* RENDER ACTIVE TAB */}
      <div key={activeTab} className={presentation.on && activeTab !== 'cockpit' ? PRESENTATION_WRAPPER : 'space-y-8'}>
          {/* Performance terrain : accroche et mode présentation (le Cockpit a les siens) */}
          {pillar === 'terrain' && (() => {
            const sb = metrics.sectorBreakdown;
            const r = (x: { realMet: number; planMet: number }) => (x.planMet > 0 ? (x.realMet / x.planMet) * 100 : null);
            const toneCls = (p: number | null) => rateTone(p) === 'bad' ? 'text-rose-700' : rateTone(p) === 'warn' ? 'text-[#b8860b]' : rateTone(p) === 'ok' ? 'text-emerald-700' : 'text-slate-500';
            return (
              <>
                {presentation.on && <PresentationBar title="Performance terrain" subtitle={`${TAB_LABELS[activeTab] || ''} · ${periodShortLabel}`} onExit={presentation.exit} />}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <p className="text-[15px] font-medium text-slate-700 leading-relaxed">
                    Forage à <span className={`font-black ${toneCls(minageRate)}`}>{pctText(minageRate)}</span> du prévu sur {periodShortLabel}
                    {' '}— Imiter 1 <span className={`font-black ${toneCls(r(sb.imiter1))}`}>{pctText(r(sb.imiter1))}</span>,
                    {' '}Imiter 2 <span className={`font-black ${toneCls(r(sb.imiter2))}`}>{pctText(r(sb.imiter2))}</span>,
                    {' '}Imiter Est <span className={`font-black ${toneCls(r(sb.imiterEst))}`}>{pctText(r(sb.imiterEst))}</span>.
                  </p>
                  {!presentation.on && <PresentationButton onClick={presentation.enter} />}
                </div>
              </>
            );
          })()}
          {/* Matériel & historiques : accroche et mode présentation */}
          {pillar === 'logistique' && (() => {
            const t = rateTone(deblayageRate);
            const toneCls = t === 'bad' ? 'text-rose-700' : t === 'warn' ? 'text-[#b8860b]' : t === 'ok' ? 'text-emerald-700' : 'text-slate-500';
            return (
              <>
                {presentation.on && <PresentationBar title="Matériel & historiques" subtitle={`${TAB_LABELS[activeTab] || ''} · ${periodShortLabel}`} onExit={presentation.exit} />}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <p className="text-[15px] font-medium text-slate-700 leading-relaxed">
                    Déblayage : <span className="font-black text-slate-900">{fmtNum(metrics.totalRealVolume, 1)} m³</span> sur {periodShortLabel}
                    {deblayageRate !== null ? <> — <span className={`font-black ${toneCls}`}>{pctText(deblayageRate)}</span> du prévu</> : null}
                    {' '}· brigade technique : <span className="font-black text-slate-900">{toFixedFr(metrics.totalRealMaintHours, 1)} h</span>.
                  </p>
                  {!presentation.on && <PresentationButton onClick={presentation.enter} />}
                </div>
              </>
            );
          })()}

          {/* Ressources humaines : accroche et mode présentation */}
          {pillar === 'rh' && (() => {
            const pp = metrics.planPresence > 0 ? (metrics.plannedPresent / metrics.planPresence) * 100 : null;
            const toneCls = rateTone(pp) === 'bad' ? 'text-rose-700' : rateTone(pp) === 'warn' ? 'text-[#b8860b]' : rateTone(pp) === 'ok' ? 'text-emerald-700' : 'text-slate-500';
            return (
              <>
                {presentation.on && <PresentationBar title="Ressources humaines" subtitle={`${TAB_LABELS[activeTab] || ''} · ${periodShortLabel}`} onExit={presentation.exit} />}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <p className="text-[15px] font-medium text-slate-700 leading-relaxed">
                    <span className="font-black text-slate-900">{metrics.realPresence}</span> agents ont travaillé sur {periodShortLabel}
                    {pp !== null
                      ? <> — <span className={`font-black ${toneCls}`}>{pctText(pp)}</span> des agents planifiés étaient présents ({metrics.plannedPresent} sur {metrics.planPresence}).</>
                      : <> — aucun agent planifié sur la période.</>}
                  </p>
                  {!presentation.on && <PresentationButton onClick={presentation.enter} />}
                </div>
              </>
            );
          })()}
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

              {/* TAB: TENDANCES HISTORIQUES */}
              {activeTab === 'trends' && (
                <div className="kpi-card kpi-card--stack !p-5">
                  <MonthlyCompare
                    allProductionDocs={allProductionDocs}
                    allPlanningSheets={allPlanningSheets}
                    chantiers={chantiers}
                    advances={advances}
                    closures={closures}
                    month={reportType === 'month' ? filterMonth : monthKeyForDate(filterDate, closures)}
                    todayStr={format(new Date(serverNow()), 'yyyy-MM-dd')}
                    wagonsTargetOf={wagonsTargetForRegister}
                  />
                </div>
              )}

              {/* TAB 1: COCKPIT DIRECTION GÉNÉRALE */}
              {activeTab === 'cockpit' && (() => {
                const open = (id: string) => presentation.on || cockpitBlocks.isOpen(id);
                const crit = smartExecutiveAlerts.filter(a => a.type === 'red');
                const warn = smartExecutiveAlerts.filter(a => a.type === 'amber');
                const goToSection = (id: string) => {
                  cockpitBlocks.setOpen(id, true);
                  window.setTimeout(() => document.getElementById(`dt-${id}`)?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' }), 120);
                };
                const scrollToTop = () => document.getElementById('dt-ck_top')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
                const navItems: NavItem[] = [
                  { id: 'ck_activites', label: 'Activités' },
                  { id: 'ck_synthese', label: 'Rendement' },
                  { id: 'ck_priorites', label: 'Priorités', badge: crit.length > 0 ? { count: crit.length, tone: 'bad' } : warn.length > 0 ? { count: warn.length, tone: 'warn' } : undefined },
                  { id: 'ck_explosifs', label: 'Explosifs' },
                  ...(reportType === 'month' ? [{ id: 'ck_evolution', label: 'Évolution' }] : []),
                ];
                const shaftLevels: ShaftLevel[] = navItems.map(n => ({ id: n.id, label: n.label, tone: n.id === 'ck_priorites' ? n.badge?.tone : undefined }));
                const tickerItems: TickerItem[] = [
                  ...crit.map(a => ({ text: `${a.title} — ${a.message}`, tone: 'bad' as const, target: 'ck_priorites' })),
                  ...warn.map(a => ({ text: `${a.title} — ${a.message}`, tone: 'warn' as const, target: 'ck_priorites' })),
                  { text: `Forage ${periodShortLabel} : ${toFixedFr(metrics.totalRealMeterage, 1)} m sur ${toFixedFr(metrics.totalPlanMeterage, 1)} m prévus (${pctText(minageRate)})`, tone: 'info' as const, target: 'ck_activites' },
                  { text: `Déblayage : ${toFixedFr(metrics.totalRealVolume, 1)} m³ sur ${toFixedFr(metrics.totalPlanVolume, 1)} m³ prévus (${pctText(deblayageRate)})`, tone: 'info' as const, target: 'ck_activites' },
                  { text: `Extraction : ${metrics.totalRealWagons} wagons sur ${metrics.totalPlanWagons} prévus (${pctText(extractionRate)})`, tone: 'info' as const, target: 'ck_activites' },
                  { text: `ANFO : ${toFixedFr(realSpecificExp, 2)} kg/m réels${theorSpecificExp > 0 ? ` pour ${toFixedFr(theorSpecificExp, 2)} kg/m théoriques` : ''}`, tone: 'info' as const, target: 'ck_explosifs' },
                ];
                const tickerStatus: TickerStatus = crit.length > 0
                  ? { tone: 'bad', label: `${crit.length} critique${crit.length > 1 ? 's' : ''}`, extra: warn.length > 0 ? `+ ${warn.length} à surveiller` : undefined, onClick: () => goToSection('ck_priorites') }
                  : warn.length > 0
                  ? { tone: 'warn', label: `${warn.length} à surveiller`, onClick: () => goToSection('ck_priorites') }
                  : { tone: 'ok', label: 'Tout est nominal' };

                // Courbes du mois : rien n'est dessiné après le dernier registre scellé (pas de faux « 0 m »).
                const lastSealed = metrics.alignedDays.filter(d => d.prodDoc).map(d => d.prodDate).sort().pop() || '';
                const chartRows = chartData.map(r => r.date > lastSealed
                  ? { ...r, realMeterage: null, realWagons: null, planMeterage: r.planMeterage || null, planWagons: r.planWagons || null }
                  : r);

                const activityCard = (label: string, icon: React.ReactNode, real: string, unit: string, plan: string, rate: number | null) => {
                  const tone = rateTone(rate);
                  const bar = tone === 'ok' ? 'bg-emerald-500' : tone === 'warn' ? 'bg-amber-500' : tone === 'bad' ? 'bg-rose-500' : 'bg-slate-300';
                  return (
                    <KpiCard
                      layout="stack"
                      label={label}
                      icon={icon}
                      tone={tone === 'none' ? 'neutral' : tone}
                      value={real}
                      unit={unit}
                      note={plan}
                    >
                      <div className="flex items-center gap-2 pt-1">
                        <div className="flex-1 h-1.5 rounded-full bg-[#F1E9D2] overflow-hidden">
                          <div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.min(100, rate ?? 0)}%` }} />
                        </div>
                        <SummaryPill tone={tone}>{pctText(rate)}</SummaryPill>
                      </div>
                    </KpiCard>
                  );
                };

                return (
                <div className={presentation.on ? PRESENTATION_WRAPPER : 'space-y-6'}>
                  {presentation.on && <PresentationBar title="Pilotage & stratégie" subtitle={periodShortLabel} onExit={presentation.exit} />}
                  <div id="dt-ck_top" className="scroll-mt-16" />

                  {/* Accroche + mode présentation */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <p className="text-[15px] font-medium text-slate-700 leading-relaxed">
                      Forage à <span className={`font-black ${rateTone(minageRate) === 'bad' ? 'text-rose-700' : rateTone(minageRate) === 'warn' ? 'text-[#b8860b]' : 'text-emerald-700'}`}>{pctText(minageRate)}</span> du prévu sur {periodShortLabel}
                      {' '}— déblayage <span className="font-black text-[#00A0E3]">{pctText(deblayageRate)}</span>, extraction <span className="font-black text-[#00A0E3]">{pctText(extractionRate)}</span>.
                    </p>
                    {!presentation.on && <PresentationButton onClick={presentation.enter} />}
                  </div>

                  <NewsTicker items={tickerItems} status={tickerStatus} onItemClick={goToSection} />
                  {!presentation.on && (
                    <SectionNav
                      items={navItems}
                      onGo={goToSection}
                      onTop={scrollToTop}
                      allOpen={cockpitBlocks.allOpen}
                      onToggleAll={() => cockpitBlocks.setAll(!cockpitBlocks.allOpen)}
                    />
                  )}

                  <div className="dt-shaft-layout">
                    <MineShaft levels={shaftLevels} onGo={goToSection} scrollKey={presentation.on} />

                    {/* N1 · Les trois activités */}
                    <Anchor id="ck_activites">
                      <CollapsibleSection
                        id="ck_activites"
                        title="Les trois activités"
                        icon={<Gauge />}
                        summary={<SummaryPill tone={rateTone(minageRate)}>Forage : {pctText(minageRate)} du plan</SummaryPill>}
                        open={open('ck_activites')}
                        onToggle={(o) => cockpitBlocks.setOpen('ck_activites', o)}
                      >
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          {activityCard('Forage et minage', <Bomb />, toFixedFr(metrics.totalRealMeterage, 1), 'm', `sur ${toFixedFr(metrics.totalPlanMeterage, 1)} m prévus · ${metrics.totalRealRounds} volées`, minageRate)}
                          {activityCard('Déblayage', <Tractor />, toFixedFr(metrics.totalRealVolume, 1), 'm³', `sur ${toFixedFr(metrics.totalPlanVolume, 1)} m³ prévus`, deblayageRate)}
                          {activityCard('Extraction', <Train />, String(metrics.totalRealWagons), 'wagons', `sur ${metrics.totalPlanWagons} wagons prévus`, extractionRate)}
                        </div>
                      </CollapsibleSection>
                    </Anchor>

                    {/* N2 · Rendement et effectifs (le reste de l'ancienne « synthèse » répétait les blocs voisins) */}
                    <Anchor id="ck_synthese">
                      <CollapsibleSection
                        id="ck_synthese"
                        title="Rendement et effectifs"
                        icon={<HardHat />}
                        summary={<SummaryPill tone="none">{metrics.totalRealRounds} volées · {metrics.realPresence} agents</SummaryPill>}
                        open={open('ck_synthese')}
                        onToggle={(o) => cockpitBlocks.setOpen('ck_synthese', o)}
                      >
                        <div id="executive-briefing-panel" className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <KpiCard layout="stack" label="Rendement de tir" icon={<Gauge />} value={String(metrics.totalRealRounds)} unit="volées tirées" note="moyenne par barre, jamais mélangées">
                            <YieldByBar byBar={metrics.realByBar} meterage18={metrics.realMeterage18} rounds18={metrics.realRounds18} meterage24={metrics.realMeterage24} rounds24={metrics.realRounds24} size="sm" layout="row" />
                          </KpiCard>
                          <KpiCard layout="stack" label="Agents présents" icon={<HardHat />} value={String(metrics.realPresence)} unit="agents distincts" note={`pour ${metrics.planPresence} prévus au planning`} />
                        </div>
                      </CollapsibleSection>
                    </Anchor>

                    {/* N3 · Priorités d'action */}
                    <Anchor id="ck_priorites">
                      <CollapsibleSection
                        id="ck_priorites"
                        title="Priorités d'action"
                        icon={<ShieldAlert />}
                        summary={crit.length + warn.length === 0
                          ? <SummaryPill tone="ok">Aucune alerte prioritaire</SummaryPill>
                          : <>
                              {crit.length > 0 && <SummaryPill tone="bad">{crit.length} critique{crit.length > 1 ? 's' : ''}</SummaryPill>}
                              {warn.length > 0 && <SummaryPill tone="warn">{warn.length} à surveiller</SummaryPill>}
                            </>}
                        open={open('ck_priorites')}
                        onToggle={(o) => cockpitBlocks.setOpen('ck_priorites', o)}
                      >
                        <div id="priority-actions-panel" className="space-y-2.5">
                          {crit.length + warn.length === 0 ? (
                            <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[12px] font-bold text-emerald-800">
                              <CheckCircle className="w-4 h-4" /> Aucun écart prioritaire dans les registres scellés de {alertScopeLabel.toLowerCase() === "tout l'historique" ? "l'historique" : periodShortLabel}.
                            </div>
                          ) : (
                            [...crit, ...warn].slice(0, 8).map((a, i) => (
                              <div key={a.id || i} className={`flex items-start gap-3 rounded-2xl border px-4 py-3 bg-white ${a.type === 'red' ? 'border-rose-200' : 'border-amber-200'}`}>
                                <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${a.type === 'red' ? 'bg-rose-500' : 'bg-amber-500'}`} />
                                <div className="min-w-0">
                                  <p className={`text-[12px] font-black ${a.type === 'red' ? 'text-rose-800' : 'text-amber-800'}`}>{a.title}</p>
                                  <p className="text-[11.5px] font-medium text-slate-600 leading-relaxed">{a.message}</p>
                                </div>
                              </div>
                            ))
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10.5px] font-bold text-slate-500">
                            <span>Alertes — {alertScopeLabel} : {smartExecutiveAlerts.length}{crit.length + warn.length > 8 ? ` (8 premières affichées)` : ''}</span>
                            <button type="button" onClick={() => setActiveTab('alerts')} className="inline-flex items-center gap-1 text-[#9C7A2B] font-black hover:underline cursor-pointer">
                              Ouvrir le centre d'alertes <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </CollapsibleSection>
                    </Anchor>

                    {/* N4 · Explosifs */}
                    <Anchor id="ck_explosifs">
                      <CollapsibleSection
                        id="ck_explosifs"
                        title="Consommation d'explosifs"
                        icon={<Bomb />}
                        summary={<SummaryPill tone={expEcartState === 'sur' ? 'bad' : expEcartState === 'sous' ? 'warn' : expEcartState === 'normal' ? 'ok' : 'none'}>
                          {expVariancePct === null ? 'Sans théorique' : `${EXPLOSIFS_ECART_LABEL[expEcartState]} (${expVariancePct > 0 ? '+' : ''}${toFixedFr(expVariancePct, 1)} %)`}
                        </SummaryPill>}
                        open={open('ck_explosifs')}
                        onToggle={(o) => cockpitBlocks.setOpen('ck_explosifs', o)}
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                          <KpiCard label="Spécifique réel" icon={<Bomb />} value={toFixedFr(realSpecificExp, 2)} unit="kg/m" note={`ANFO par mètre foré · Tovex ${toFixedFr(realSpecificTovex, 2)} kg/m`} tone={expEcartState === 'sur' ? 'bad' : expEcartState === 'sous' ? 'warn' : expEcartState === 'normal' ? 'ok' : 'neutral'} />
                          <KpiCard label="Cible théorique" icon={<Gauge />} value={theorSpecificExp > 0 ? toFixedFr(theorSpecificExp, 2) : '—'} unit={theorSpecificExp > 0 ? 'kg/m' : ''} note="selon les gabarits et les barres" />
                          <KpiCard label="ANFO consommé" icon={<Bomb />} value={fmtKg(metrics.totalRealAnfo)} unit="kg" note={periodShortLabel} />
                          <KpiCard label="Tovex consommé" icon={<Bomb />} value={fmtTovexKg(metrics.totalRealTovex)} unit="kg" note={periodShortLabel} />
                        </div>
                      </CollapsibleSection>
                    </Anchor>

                    {/* N5 · Évolution quotidienne (mois) */}
                    {reportType === 'month' && (
                      <Anchor id="ck_evolution">
                        <CollapsibleSection
                          id="ck_evolution"
                          title="Évolution quotidienne"
                          icon={<TrendingUp />}
                          summary={<SummaryPill tone="none">{lastSealed ? `Jusqu'au ${dateFr(lastSealed)}` : 'Aucun registre scellé'}</SummaryPill>}
                          open={open('ck_evolution')}
                          onToggle={(o) => cockpitBlocks.setOpen('ck_evolution', o)}
                        >
                          {chartRows.length === 0 ? (
                            <p className="text-[12px] font-bold text-slate-500">Aucune donnée pour cette période.</p>
                          ) : (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                              <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
                                <h4 className="text-center text-[12px] font-black uppercase tracking-wider text-[#0E2A38]">Métrage foré</h4>
                                <p className="text-center text-[10.5px] font-semibold text-slate-500 mb-2">mètres par jour · réalisé et prévu</p>
                                <div className="h-60 font-mono text-[9px]">
                                  <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={chartRows} margin={{ top: 10, right: 8, left: -22, bottom: 0 }}>
                                      <defs>
                                        <linearGradient id="ckMet" x1="0" y1="0" x2="0" y2="1">
                                          <stop offset="5%" stopColor="#B8860B" stopOpacity={0.28} />
                                          <stop offset="95%" stopColor="#B8860B" stopOpacity={0} />
                                        </linearGradient>
                                      </defs>
                                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1E9D2" />
                                      <XAxis dataKey="day" stroke="#94a3b8" />
                                      <YAxis tickFormatter={axisTickFr} stroke="#94a3b8" unit=" m" />
                                      <Tooltip formatter={chartTooltipFormatter} labelFormatter={(_l, pl) => dateFr(String((pl as any)?.[0]?.payload?.date || ''))} contentStyle={{ background: '#FFFDF6', border: '1px solid #E2C675', borderRadius: '10px', color: '#0E2A38', fontSize: '11px' }} />
                                      <Legend iconType="plainline" wrapperStyle={{ fontSize: '10px' }} />
                                      <Area type="monotone" dataKey="realMeterage" name="Réalisé (m)" stroke="#B8860B" strokeWidth={2.5} fill="url(#ckMet)" connectNulls={false} />
                                      <Area type="monotone" dataKey="planMeterage" name="Prévu (m)" stroke="#94a3b8" strokeWidth={2} strokeDasharray="4 4" fill="none" connectNulls={false} />
                                    </AreaChart>
                                  </ResponsiveContainer>
                                </div>
                              </div>
                              <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
                                <h4 className="text-center text-[12px] font-black uppercase tracking-wider text-[#0E2A38]">Wagons extraits</h4>
                                <p className="text-center text-[10.5px] font-semibold text-slate-500 mb-2">wagons par jour · réalisé et prévu</p>
                                <div className="h-60 font-mono text-[9px]">
                                  <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={chartRows} margin={{ top: 10, right: 8, left: -22, bottom: 0 }}>
                                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1E9D2" />
                                      <XAxis dataKey="day" stroke="#94a3b8" />
                                      <YAxis tickFormatter={axisTickFr} stroke="#94a3b8" />
                                      <Tooltip formatter={chartTooltipFormatter} labelFormatter={(_l, pl) => dateFr(String((pl as any)?.[0]?.payload?.date || ''))} contentStyle={{ background: '#FFFDF6', border: '1px solid #E2C675', borderRadius: '10px', color: '#0E2A38', fontSize: '11px' }} />
                                      <Legend iconType="square" wrapperStyle={{ fontSize: '10px' }} />
                                      <Bar dataKey="realWagons" name="Réalisé (wagons)" fill="#0E2A38" radius={[3, 3, 0, 0]} />
                                      <Bar dataKey="planWagons" name="Prévu (wagons)" fill="#E6DCC0" radius={[3, 3, 0, 0]} />
                                    </BarChart>
                                  </ResponsiveContainer>
                                </div>
                              </div>
                            </div>
                          )}
                        </CollapsibleSection>
                      </Anchor>
                    )}

                  </div>
                </div>
                );
              })()}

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
              {activeTab === 'secteurs' && (() => {
                const tirees = metrics.consolidatedMinageRows.filter(row => selectedPosteFilter === 'Tous' || row.poste === selectedPosteFilter);
                const deblais = metrics.consolidatedDeblayageRows.filter(row => selectedPosteFilter === 'Tous' || row.poste === selectedPosteFilter);
                const TH = 'p-2.5 text-[9.5px] font-black uppercase tracking-wider text-[#7C6A3E]';
                const moreBtn = (shown: number, total: number, set: (n: number) => void) => total > shown ? (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-3">
                    <span className="text-[11px] font-bold text-slate-500">{shown} lignes affichées sur {total}</span>
                    <button type="button" onClick={() => set(shown + 40)} className="rounded-xl border border-[#E2C675] bg-white px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-[#7C6A3E] hover:border-[#B8860B] cursor-pointer">Afficher 40 de plus</button>
                    <button type="button" onClick={() => set(total)} className="rounded-xl border border-[#E8E4DA] bg-white px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-500 hover:border-[#D9B45A] cursor-pointer">Tout afficher</button>
                  </div>
                ) : null;
                return (
                <div className="space-y-6">
                  {/* Un secteur = une carte : réalisé, prévu, taux */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {[
                      { id: 'imiter1', label: 'Imiter 1', totals: metrics.sectorBreakdown.imiter1, color: 'sky', bure: null as null | typeof metrics.sectorBreakdown.bureImiterEst },
                      { id: 'imiter2', label: 'Imiter 2', totals: metrics.sectorBreakdown.imiter2, color: 'red', bure: null as null | typeof metrics.sectorBreakdown.bureImiterEst },
                      { id: 'imiterEst', label: 'Imiter Est (Bure inclus)', totals: metrics.sectorBreakdown.imiterEst, color: 'teal', bure: metrics.sectorBreakdown.bureImiterEst }
                    ].map(sc => {
                      const real = sc.totals.realMet;
                      const plan = sc.totals.planMet;
                      const rate = plan > 0 ? (real / plan) * 100 : null;
                      const tone = rateTone(rate);
                      const bar = tone === 'ok' ? 'bg-emerald-500' : tone === 'warn' ? 'bg-amber-500' : tone === 'bad' ? 'bg-rose-500' : 'bg-slate-300';
                      return (
                        <KpiCard
                          key={sc.id}
                          layout="stack"
                          label={<span className="inline-flex items-center gap-2"><span className={`w-2 h-2 rounded-full ${SECTOR_DOT_CLASS[sc.color]}`} />Secteur {sc.label}</span>}
                          icon={<Layers />}
                          tone={tone === 'none' ? 'neutral' : tone}
                          value={toFixedFr(real, 1)}
                          unit="m"
                          note={plan > 0 ? `sur ${toFixedFr(plan, 1)} m prévus` : 'sans prévu sur la période'}
                        >
                          <div className="flex items-center gap-2 pt-1">
                            <div className="flex-1 h-1.5 rounded-full bg-[#F1E9D2] overflow-hidden">
                              <div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.min(100, rate ?? 0)}%` }} />
                            </div>
                            <SummaryPill tone={tone}>{pctText(rate)}</SummaryPill>
                          </div>
                          {sc.bure && (
                            <span className="block text-[10.5px] font-bold text-slate-500">dont Bure Imiter Est : {toFixedFr(sc.bure.realMet, 1)} m / {toFixedFr(sc.bure.planMet, 1)} m prévus</span>
                          )}
                        </KpiCard>
                      );
                    })}
                  </div>

                  {/* Filtre par poste */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-[#7C6A3E]"><Filter className="w-4 h-4" /> Poste de travail</span>
                    <div className="w-full sm:w-[420px]">
                      <GoldSegment
                        ariaLabel="Poste de travail"
                        value={selectedPosteFilter}
                        options={[['Tous', 'Tous'], ['Poste 1', 'Poste 1'], ['Poste 2', 'Poste 2'], ['Poste 3', 'Poste 3']] as const}
                        onChange={(v) => { setSelectedPosteFilter(v as any); setTireesShown(40); setDeblayageShown(40); }}
                      />
                    </div>
                  </div>

                  {/* Détail des tirées */}
                  <Anchor id="tr_tirees">
                    <CollapsibleSection
                      id="tr_tirees"
                      title="Détail des tirées"
                      icon={<Bomb />}
                      summary={<SummaryPill tone="none">{tirees.length} volée{tirees.length > 1 ? 's' : ''} · {selectedPosteFilter === 'Tous' ? 'tous postes' : selectedPosteFilter}</SummaryPill>}
                      open={presentation.on || terrainBlocks.isOpen('tr_tirees')}
                      onToggle={(o) => terrainBlocks.setOpen('tr_tirees', o)}
                    >
                      <div className="overflow-x-auto rounded-xl border border-[#E8E4DA] bg-white">
                        <table className="w-full text-left border-collapse text-[10.5px]">
                          <thead>
                            <tr className="bg-[#FFF8E1] border-b border-[#E9D49A]">
                              <th className={TH}>Date</th>
                              <th className={TH}>Poste</th>
                              <th className={TH}>Secteur</th>
                              <th className={TH}>Chantier</th>
                              <th className={TH}>Mineur / aide-mineur</th>
                              <th className={`${TH} text-center`}>Trous réels</th>
                              <th className={`${TH} text-center`}>Réalisé</th>
                              <th className={`${TH} text-center`}>Prévu</th>
                              <th className={`${TH} text-center`}>Rendement</th>
                              <th className={TH}>Explosifs</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F1EADB]">
                            {tirees.slice(0, tireesShown).map((row, idx) => {
                              const r = row.reel || {};
                              const plan = row.plan || {};
                              // Porte du métrage : un creusement divers est payé au devis (ni mètres ni rendement)
                              const isDF = isCreusementDivers(row);
                              const met = countedRealMeters(row);
                              const yields = r.realRounds > 0 ? (met / r.realRounds) : 0;
                              let statusBadge = 'bg-slate-50 text-slate-500 border-slate-200';
                              if (yields > 0) {
                                const yieldLevel = classifyYield(yields, r.barType);
                                if (yieldLevel === 'performant') statusBadge = 'bg-emerald-50 text-emerald-800 border-emerald-200';
                                else if (yieldLevel === 'acceptable') statusBadge = 'bg-amber-50 text-amber-800 border-amber-200';
                                else statusBadge = 'bg-rose-50 text-rose-800 border-rose-200';
                              }
                              return (
                                <tr key={idx} className="hover:bg-[#FFFCF1]">
                                  <td className="p-2.5 font-mono text-slate-500">{dateFr(row.date)}</td>
                                  <td className="p-2.5 text-[#9C7A2B] font-black">{row.poste}</td>
                                  <td className="p-2.5 font-bold text-slate-500">{row.sectorGroup}</td>
                                  <td className="p-2.5 font-black uppercase text-[#0E2A38]">{getChantierName(r.chantierId)}</td>
                                  <td className="p-2.5 leading-tight">
                                    <div className="font-bold">{getPersonnelName(r.minerMatricule)}</div>
                                    <div className="text-[9.5px] text-slate-400">Aide : {getPersonnelName(r.assistantMatricule) || 'aucun'}</div>
                                  </td>
                                  <td className="p-2.5 text-center font-mono">{r.realHoles || 0} / {plan.plannedHoles || 0}</td>
                                  <td className="p-2.5 text-center font-mono font-black">{isDF ? 'Au devis' : `${fmtNum(met, 2)} m`}</td>
                                  <td className="p-2.5 text-center font-mono text-slate-400">{toFixedFr(plannedMeterageOf(plan, advances), 1)} m</td>
                                  <td className="p-2.5 text-center">
                                    <span className={`px-1.5 py-0.5 border text-[9px] font-black rounded ${statusBadge}`}>
                                      {yields > 0 ? `${toFixedFr(yields, 2)} m/volée` : '—'}
                                    </span>
                                  </td>
                                  <td className="p-2.5 font-mono text-[9.5px] text-slate-600">ANFO {fmtKg(r.anfo)} kg · Tovex {fmtTovexKg(r.tovex)} kg</td>
                                </tr>
                              );
                            })}
                            {tirees.length === 0 && (
                              <tr><td colSpan={10} className="p-6 text-center text-slate-400 font-bold">Aucune volée enregistrée pour ce poste.</td></tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                      {moreBtn(tireesShown, tirees.length, setTireesShown)}
                    </CollapsibleSection>
                  </Anchor>

                  {/* Déblayage par chargeuse */}
                  <Anchor id="tr_deblayage">
                    <CollapsibleSection
                      id="tr_deblayage"
                      title="Déblayage par chargeuse"
                      icon={<Tractor />}
                      summary={<SummaryPill tone="none">{deblais.length} ligne{deblais.length > 1 ? 's' : ''} · {fmtNum(deblais.reduce((t, row) => t + (Number((row.reel || {}).volumeEstimated) || 0), 0), 1)} m³</SummaryPill>}
                      open={presentation.on || terrainBlocks.isOpen('tr_deblayage')}
                      onToggle={(o) => terrainBlocks.setOpen('tr_deblayage', o)}
                    >
                      <div className="overflow-x-auto rounded-xl border border-[#E8E4DA] bg-white">
                        <table className="w-full text-left border-collapse text-[10.5px]">
                          <thead>
                            <tr className="bg-[#FFF8E1] border-b border-[#E9D49A]">
                              <th className={TH}>Date</th>
                              <th className={TH}>Poste</th>
                              <th className={TH}>Engin</th>
                              <th className={TH}>Chantier</th>
                              <th className={TH}>Conducteur</th>
                              <th className={`${TH} text-center`}>Godets</th>
                              <th className={`${TH} text-center`}>Volume prévu</th>
                              <th className={`${TH} text-center`}>Volume réel</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F1EADB]">
                            {deblais.slice(0, deblayageShown).map((row, idx) => {
                              const r = row.reel || {};
                              const plan = row.plan || {};
                              return (
                                <tr key={idx} className="hover:bg-[#FFFCF1]">
                                  <td className="p-2.5 font-mono text-slate-500">{dateFr(row.date)}</td>
                                  <td className="p-2.5 text-[#9C7A2B] font-black">{row.poste}</td>
                                  <td className="p-2.5"><span className="font-mono bg-[#FFFDF6] border border-[#E9D49A] px-2 py-0.5 rounded text-[9.5px] font-bold">{String(r.engineCode || r.engineId || '').toUpperCase().trim() || 'Non précisé'}</span></td>
                                  <td className="p-2.5 font-black uppercase text-[#0E2A38]">{getChantierName(r.chantierId)}</td>
                                  <td className="p-2.5 font-bold">{getPersonnelName(r.driverMatricule)}</td>
                                  <td className="p-2.5 text-center font-mono">{r.godets || 0}</td>
                                  <td className="p-2.5 text-center font-mono text-slate-400">{Number(plan.volumeEstimated) > 0 ? `${toFixedFr(plan.volumeEstimated, 1)} m³` : '—'}</td>
                                  <td className="p-2.5 text-center font-mono font-black text-[#0E2A38]">{toFixedFr((r.volumeEstimated || 0), 1)} m³</td>
                                </tr>
                              );
                            })}
                            {deblais.length === 0 && (
                              <tr><td colSpan={8} className="p-6 text-center text-slate-400 font-bold">Aucun déblayage enregistré pour ce poste.</td></tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                      {moreBtn(deblayageShown, deblais.length, setDeblayageShown)}
                    </CollapsibleSection>
                  </Anchor>
                </div>
                );
              })()}

              {/* TAB 4: PERFORMANCE RESSOURCES HUMAINES */}
              {activeTab === 'rh' && (
                <div className="space-y-6">
                  {/* Trois chiffres de la période */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <KpiCard layout="stack" label="Présence réelle" icon={<HardHat />} value={String(metrics.realPresence)} unit="agents" note="agents distincts sur la période" />
                    <KpiCard
                      layout="stack"
                      label="Agents planifiés présents"
                      icon={<Activity />}
                      tone={(() => { const t = rateTone(metrics.planPresence > 0 ? (metrics.plannedPresent / metrics.planPresence) * 100 : null); return t === 'none' ? 'neutral' : t; })()}
                      value={metrics.planPresence > 0 ? toFixedFr((metrics.plannedPresent / metrics.planPresence) * 100, 0) : '—'}
                      unit={metrics.planPresence > 0 ? '%' : ''}
                      note={metrics.planPresence > 0 ? `${metrics.plannedPresent} sur ${metrics.planPresence} agents planifiés` : 'aucun agent planifié'}
                    />
                    <KpiCard layout="stack" label="Volées tirées" icon={<Award />} value={String(metrics.totalRealRounds)} unit="volées" note="rendement moyen, barre par barre">
                      <YieldByBar byBar={metrics.realByBar} meterage18={metrics.realMeterage18} rounds18={metrics.realRounds18} meterage24={metrics.realMeterage24} rounds24={metrics.realRounds24} size="sm" layout="row" />
                    </KpiCard>
                  </div>

                  {/* Le podium de l'Espace DT : mineurs, aide-mineurs, conducteurs, chefs, équipes, chantiers (+ tableau complet) */}
                  <RhPodium
                    allProductionDocs={allProductionDocs}
                    allPlanningSheets={allPlanningSheets}
                    chantiers={chantiers}
                    employees={employees}
                    reportType={reportType}
                    filterDate={filterDate}
                    filterMonth={filterMonth}
                    alignedDays={metrics.alignedDays}
                    advances={advances}
                    assistants={assistantsRank}
                    previousAlignedDays={prevAlignedDays}
                    previousAssistants={assistantsPrevRank}
                    previousLabel={reportType === 'month' ? monthLabelFr(previousMonthKey(filterMonth)) : `la veille (${dateFr(prevDayOf(filterDate))})`}
                    onOpenDossier={(mat) => {
                      try { sessionStorage.setItem('goto-rh-matricule', mat); } catch { /* stockage indisponible */ }
                      (window as any).__gotoRhMatricule = mat;
                      setActiveTab('rh_premium');
                    }}
                  />
                </div>
              )}

              {activeTab === 'rh_premium' && (
                <RHDossiersPremium
                  employees={employees}
                  allProductionDocs={allProductionDocs}
                  allPlanningSheets={allPlanningSheets}
                  chantiers={chantiers}
                  advances={advances}
                  closures={closures}
                  attachements={attachements}
                  periodDocs={rhPeriodDocs}
                  periodLabel={periodShortLabel}
                />
              )}

              {/* Matériels & Maintenance : une carte par engin */}
              {activeTab === 'materiel' && (
                <MaterielPanel
                  periodDocs={rhPeriodDocs}
                  allProductionDocs={allProductionDocs}
                  employees={employees}
                  inSectors={inThreeSectors}
                  closures={closures}
                  periodLabel={periodShortLabel}
                />
              )}

              {/* Causes de non-réalisation : écarts détectés, causes saisies, absences du réalisé */}
              {activeTab === 'causes' && (
                <CausesPanel
                  allProductionDocs={allProductionDocs}
                  chantiers={chantiers}
                  closures={closures}
                  todayStr={format(new Date(serverNow()), 'yyyy-MM-dd')}
                  initialMonth={reportType === 'month' ? filterMonth : monthKeyForDate(filterDate, closures)}
                />
              )}
            </Suspense>
          )}
        </div>
    </div>
  );
};
