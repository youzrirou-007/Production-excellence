import React, { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';

const HistoryTrends = lazy(() => import('../components/HistoryTrends').then(m => ({ default: m.HistoryTrends })));
const SectorsCompare = lazy(() => import('../components/SectorsCompare').then(m => ({ default: m.SectorsCompare })));
const GlobalRankings = lazy(() => import('../components/GlobalRankings').then(m => ({ default: m.GlobalRankings })));
const SmartAlertsCenter = lazy(() => import('../components/SmartAlertsCenter').then(m => ({ default: m.SmartAlertsCenter })));
import bannerExcellenceImg from '../assets/images/Banner excellence.jpg';
import { calculateAssistantMinerStats } from '../lib/rhCalculations';
import { getExplosifsData } from './TechniqueMiniere/explosifsCalc';
import { isDateInMonthPeriod, monthKeyForDate, getMonthPeriod, ClosuresMap } from '../lib/closurePeriods';
import { motion } from 'motion/react';
import {
  Home, ClipboardList, Ruler, Bomb, FileText, BarChart3, Pickaxe, Zap, Truck, Target, PenLine,
  TrendingUp, TrendingDown, Minus, Timer, Settings, AlertTriangle, CheckCircle2, StickyNote, AlertOctagon
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  collection, doc, query, where, orderBy, limit,
  onSnapshot, setDoc
} from 'firebase/firestore';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, Legend, CartesianGrid } from 'recharts';
import { format } from 'date-fns';
import { chartTooltipFormatter, toFixedFr, fmtNum } from '../lib/formatNumber';
import { serverNow, serverIso } from '../lib/serverClock';
import { buildAlignedDays, type AlignedDay } from '../lib/alignedDays';
import { buildDaySummaries, summarizeDay } from '../lib/daySummaries';
import { computeSectorAggregates, recordSectorOf, normalizeSectorName, rateOf, rateTone } from '../lib/sectorAggregates';
import { normalizeBarType } from '../lib/yieldClassification';
import { planningIdForProductionDate } from '../lib/plannedMeterage';
import { isSealedRegister } from '../lib/registerStatus';
import { explosifsEcartState, EXPLOSIFS_ECART_LABEL, EXPLOSIFS_ECART_TOLERANCE_PCT, gabaritOfMinageRow } from '../lib/explosifsDeviation';
import { addDaysStr, formatDateFr } from '../lib/wagonsTarget';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { detectMinageGapsForDoc, isResolvedStatus } from '../lib/nonRealisation';
import { generateOperationalAlerts } from '../lib/operationalAlerts';

type DTTab = 'vue_ensemble' | 'journal' | 'attachements' | 'explosifs' | 'rapport' | 'comparaison';

interface AttachementChantier {
  chantierId: string;
  chantierName: string;
  secteur: string;
  galleryType: '9' | '12';
  metrageGeometre: number;
}

interface Attachement {
  id?: string;
  siteId: string;
  mois: string;
  dateSaisie?: any;
  saisiPar?: string;
  saisiParNom?: string;
  valide: boolean;
  secteurs: Record<string, { metrageGeometre: number; nbChantiers: number }>;
  chantiers: AttachementChantier[];
  totalMetrageGeometre: number;
  totalMetrage9m2: number;
  totalMetrage12m2: number;
}

// Palette de statut officielle HydroMines — utilisée pour tout indicateur de santé (secteurs, alertes, KPI)
const STATUS_COLORS = {
  nominal:  { text: 'text-[#00A0E3]', bg: 'bg-[#00A0E3]/10', border: 'border-[#00A0E3]/30', dot: 'bg-[#00A0E3]', hex: '#00A0E3' },
  attention:{ text: 'text-[#b8860b]', bg: 'bg-[#b8860b]/10', border: 'border-[#b8860b]/30', dot: 'bg-[#ffd700]', hex: '#b8860b' },
  critique: { text: 'text-[#8B0000]', bg: 'bg-[#8B0000]/10', border: 'border-[#8B0000]/30', dot: 'bg-[#8B0000]', hex: '#8B0000' },
  none:     { text: 'text-slate-500', bg: 'bg-slate-50', border: 'border-slate-200', dot: 'bg-slate-300', hex: '#94a3b8' },
};

type HealthStatus = 'nominal' | 'attention' | 'critique' | 'none';
// Taux de réalisation → statut de santé (règle unique : ≥ 100 % / 80–99 % / < 80 % ; pas de plan = pas de couleur).
const healthOfRate = (rate: number | null): HealthStatus => {
  const t = rateTone(rate);
  return t === 'ok' ? 'nominal' : t === 'warn' ? 'attention' : t === 'bad' ? 'critique' : 'none';
};
// Classes Tailwind d'un taux de réalisation (badge / texte / barre) — mêmes seuils partout dans la page.
const RATE_BADGE: Record<string, string> = {
  ok: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warn: 'bg-amber-50 text-amber-700 border-amber-200',
  bad: 'bg-rose-50 text-rose-700 border-rose-200',
  none: 'bg-slate-50 text-slate-500 border-slate-200',
};
const RATE_BAR: Record<string, string> = { ok: 'bg-emerald-500', warn: 'bg-amber-500', bad: 'bg-rose-500', none: 'bg-slate-300' };
const rateLabel = (rate: number | null): string => (rate === null ? '—' : `${toFixedFr(rate, 0)}%`);

const MONTH_NAMES_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** '2026-11' → 'novembre 2026' */
const monthLabelFr = (key: string): string => {
  const m = /^(\d{4})-(\d{2})$/.exec(key || '');
  return m ? `${MONTH_NAMES_FR[Number(m[2]) - 1]} ${m[1]}` : key;
};
/** Date du jour selon l'horloge du SERVEUR (jamais celle du PC, jamais en UTC). */
const todayIso = (): string => format(serverNow(), 'yyyy-MM-dd');
const POSTE_KEYS_DT = ['poste1', 'poste2', 'poste3'] as const;

// Palette "pierres précieuses" — couleur fixe par secteur, indépendante du statut de performance
const SECTOR_GEMS: Record<string, { gradient: string; stroke: string; text: string }> = {
  'Imiter 1':   { gradient: 'url(#gemRuby)',     stroke: '#5a1414', text: '#ffffff' },
  'Imiter 2':   { gradient: 'url(#gemSapphire)', stroke: '#0a4a75', text: '#ffffff' },
  'Imiter Est': { gradient: 'url(#gemSilver)',   stroke: '#5c6572', text: '#3d4652' },
};

export const EspaceDT: React.FC = () => {
  const { profile } = useAuth();
  const [activeTab, setActiveTab] = useState<DTTab>('vue_ensemble');
  const [bureFocusPeriod, setBureFocusPeriod] = useState<'jour' | 'semaine' | 'mois'>('jour');
  const [presentationMode, setPresentationMode] = useState(false);
  const [patternRole, setPatternRole] = useState<'mineurs' | 'chefs' | 'aides'>('mineurs');
  const [expandedPerson, setExpandedPerson] = useState<string | null>(null);
  const [expandedSector, setExpandedSector] = useState<string | null>(null);
  const [bannerMouse, setBannerMouse] = useState({ x: 0, y: 0 });
  const [crownKey, setCrownKey] = useState(0);

  const handleBannerMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left - rect.width / 2) / (rect.width / 2);
    const y = (e.clientY - rect.top - rect.height / 2) / (rect.height / 2);
    setBannerMouse({ x, y });
  };

  const handleBannerMouseLeave = () => {
    setBannerMouse({ x: 0, y: 0 });
  };

  const renderKPIIcon = (icon: string) => {
    if (icon === 'wagon') {
      return (
        <motion.div
          className="relative w-8 h-8 flex items-center justify-center shrink-0"
          animate={{
            y: [0, -1.5, 0, -1.5, 0],
            rotate: [0, -1, 1, -1, 0],
          }}
          transition={{
            duration: 2.0,
            repeat: Infinity,
            ease: "easeInOut"
          }}
        >
          <svg viewBox="0 0 100 100" className="w-8 h-8 drop-shadow-[0_1px_4px_rgba(184,134,11,0.4)]" fill="none">
            {/* Rails */}
            <path d="M 10 82 L 90 82" stroke="#94a3b8" strokeWidth="4" strokeLinecap="round" />
            <path d="M 25 82 L 25 90" stroke="#64748b" strokeWidth="3" strokeLinecap="round" />
            <path d="M 50 82 L 50 90" stroke="#64748b" strokeWidth="3" strokeLinecap="round" />
            <path d="M 75 82 L 75 90" stroke="#64748b" strokeWidth="3" strokeLinecap="round" />
            
            {/* Wagon Body (Classic Metallic Mine Cart) */}
            <path 
              d="M 15 32 L 85 32 L 75 68 L 25 68 Z" 
              fill="url(#wagonGoldGradient)" 
              stroke="#b8860b" 
              strokeWidth="3.5" 
              strokeLinejoin="round" 
            />
            
            {/* Metal band accent */}
            <path d="M 20 50 L 80 50" stroke="#ffd700" strokeWidth="2.5" opacity="0.8" />
            
            {/* Mineral loads (Silver ores blocks) stacked inside */}
            <path d="M 22 32 C 25 15, 38 18, 45 32" fill="#cbd5e1" stroke="#94a3b8" strokeWidth="2" />
            <path d="M 40 32 C 48 10, 62 14, 68 32" fill="#94a3b8" stroke="#64748b" strokeWidth="2" />
            <path d="M 60 32 C 65 18, 78 22, 78 32" fill="#cbd5e1" stroke="#94a3b8" strokeWidth="2" />
            
            {/* Little glistening stars on silver ore */}
            <motion.path 
              d="M 32 18 L 34 22 L 38 22 L 35 24 L 36 28 L 32 25 L 28 28 L 29 24 L 26 22 L 30 22 Z" 
              fill="#ffffff"
              animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1.2, 0.8] }}
              transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut" }}
            />
            <motion.path 
              d="M 55 12 L 57 15 L 60 15 L 58 17 L 59 20 L 55 18 L 51 20 L 52 17 L 50 15 L 53 15 Z" 
              fill="#ffd700"
              animate={{ opacity: [1, 0.4, 1], scale: [1.2, 0.8, 1.2] }}
              transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut", delay: 0.3 }}
            />

            {/* Wheels on tracks */}
            <motion.circle 
              cx="35" 
              cy="76" 
              r="7.5" 
              fill="#334155" 
              stroke="#ffd700" 
              strokeWidth="2.5" 
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 3, ease: "linear" }}
            />
            {/* Wheel Spokes */}
            <line x1="35" y1="68.5" x2="35" y2="83.5" stroke="#ffd700" strokeWidth="1.5" />
            <line x1="27.5" y1="76" x2="42.5" y2="76" stroke="#ffd700" strokeWidth="1.5" />

            <motion.circle 
              cx="65" 
              cy="76" 
              r="7.5" 
              fill="#334155" 
              stroke="#ffd700" 
              strokeWidth="2.5" 
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 3, ease: "linear" }}
            />
            {/* Wheel Spokes */}
            <line x1="65" y1="68.5" x2="65" y2="83.5" stroke="#ffd700" strokeWidth="1.5" />
            <line x1="57.5" y1="76" x2="72.5" y2="76" stroke="#ffd700" strokeWidth="1.5" />

            <defs>
              <linearGradient id="wagonGoldGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#475569" />
                <stop offset="50%" stopColor="#1e293b" />
                <stop offset="100%" stopColor="#0f172a" />
              </linearGradient>
            </defs>
          </svg>
        </motion.div>
      );
    }
    const Icon = icon === 'pickaxe' ? Pickaxe : icon === 'ruler' ? Ruler : icon === 'bomb' ? Bomb : null;
    return Icon ? <Icon className="w-5 h-5 shrink-0 text-[#b8860b]" /> : null;
  };

  const [selectedMois, setSelectedMois] = useState<string>(() => todayIso().substring(0, 7));
  const [currentAttachement, setCurrentAttachement] = useState<Attachement | null>(null);
  const [loadingAttachement, setLoadingAttachement] = useState(false);
  const [allChantiers, setAllChantiers] = useState<any[]>([]);
  const [saisieMode, setSaisieMode] = useState(false);
  const [saisieData, setSaisieData] = useState<AttachementChantier[]>([]);
  const [savingAttachement, setSavingAttachement] = useState(false);
  const [historiqueAttachements, setHistoriqueAttachements] = useState<Attachement[]>([]);
  const [rawProductionDocs, setRawProductionDocs] = useState<any[]>([]);
  const [allPlanningSheets, setAllPlanningSheets] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [engines, setEngines] = useState<any[]>([]);
  const [globalCausesData, setGlobalCausesData] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  // Monthly closure map (Règle B): lets every monthly aggregation use the geometer period (24→24)
  // instead of a strict calendar month, so platform-vs-geometer comparisons line up correctly.
  const [closures, setClosures] = useState<ClosuresMap>({});
  const [closuresLoaded, setClosuresLoaded] = useState(false);

  // Jour du Journal : par défaut le DERNIER registre scellé (le registre du jour en cours n'est scellé que plus tard) ;
  // dès que l'utilisateur choisit une date, on ne la change plus.
  const [journalDate, setJournalDate] = useState<string>(() => todayIso());
  const journalDateTouched = useRef(false);
  const pickJournalDate = (d: string) => { journalDateTouched.current = true; setJournalDate(d); };
  const [journalProduction, setJournalProduction] = useState<any>(null);
  const [journalPlanning, setJournalPlanning] = useState<any>(null);
  const [loadingJournal, setLoadingJournal] = useState(false);
  const [journalExplications, setJournalExplications] = useState<any[]>([]);

  const [explosifsMonth, setExplosifsMonth] = useState<string>(() => todayIso().substring(0, 7));
  const [platformSettings, setPlatformSettings] = useState<any>({});

  const [rapportMonth, setRapportMonth] = useState<string>(() => todayIso().substring(0, 7));
  const [rapportAttachement, setRapportAttachement] = useState<any>(null);
  const [generatingPDF, setGeneratingPDF] = useState(false);

  // ── DONNÉES D'ANALYSE (source unique) ────────────────────────────────────────────────────────────
  // Seuls les registres RÉELLEMENT SCELLÉS comptent (ni brouillon, ni registre descellé, ni modèle d'export du planning).
  const allProductionDocs = useMemo(() => rawProductionDocs.filter(isSealedRegister), [rawProductionDocs]);
  const todayStr = todayIso();
  const advances = useMemo(
    () => ({ advance_18m: platformSettings?.advance_18m, advance_24m: platformSettings?.advance_24m }),
    [platformSettings]
  );
  // Objectif de wagons par défaut : réglé dans « Objectif de wagons » (settings/platform, historique par date), PAS dans platform_settings/config.
  const { wagonsTargetForRegister: wagonsTargetOf } = usePlatformSettings();
  // Totaux journaliers d'un mois (période de clôture, Règle B) : registres scellés + jours passés « prévu non réalisé ».
  // Mêmes noms de champs que l'historique de production (totalMeteragePlanned, totalMeterageRealised, …).
  const summariesOfMonth = (monthKey: string) => buildDaySummaries(
    buildAlignedDays({ reportType: 'month', filterMonth: monthKey, closures, productionDocs: allProductionDocs, planningSheets: allPlanningSheets, todayStr }),
    { advances, wagonsTargetOf }
  );
  const rapportHistory = useMemo(
    () => summariesOfMonth(rapportMonth),
    [rapportMonth, closures, allProductionDocs, allPlanningSheets, todayStr, advances, wagonsTargetOf]
  );
  const explosifsHistory = useMemo(
    () => summariesOfMonth(explosifsMonth),
    [explosifsMonth, closures, allProductionDocs, allPlanningSheets, todayStr, advances, wagonsTargetOf]
  );

  // Le mois affiché par défaut est le mois de CLÔTURE en cours (Règle B), pas le mois calendaire — dès que les clôtures sont chargées.
  useEffect(() => {
    if (!closuresLoaded) return;
    const today = todayIso();
    const cal = today.substring(0, 7);
    const cur = monthKeyForDate(today, closures);
    if (cur !== cal) {
      setSelectedMois(m => (m === cal ? cur : m));
      setExplosifsMonth(m => (m === cal ? cur : m));
      setRapportMonth(m => (m === cal ? cur : m));
    }
  }, [closuresLoaded]); // eslint-disable-line react-hooks/exhaustive-deps

  // Défaut du Journal : dernier registre scellé jusqu'à aujourd'hui (si l'utilisateur n'a pas choisi de date).
  useEffect(() => {
    if (journalDateTouched.current || allProductionDocs.length === 0) return;
    const today = todayIso();
    const dates = allProductionDocs.map(d => String(d.date || d.id)).filter(d => d <= today).sort();
    const last = dates[dates.length - 1];
    if (last && !dates.includes(today) && last !== journalDate) setJournalDate(last);
  }, [allProductionDocs]); // eslint-disable-line react-hooks/exhaustive-deps

  // Poste en cours — mêmes horaires que Production et Planning : Poste 1 = 07h–14h, Poste 2 = 15h–22h, Poste 3 = 23h–06h.
  const [currentShiftInfo, setCurrentShiftInfo] = useState<{
    name: string;
    hours: string;
    progress: number;
    postKey: 'Poste 1' | 'Poste 2' | 'Poste 3';
  }>({ name: 'Poste 1', hours: '07h00 - 14h00', progress: 0, postKey: 'Poste 1' });

  useEffect(() => {
    const updateShift = () => {
      const now = new Date(serverNow());
      const minutes = now.getHours() * 60 + now.getMinutes();
      const SHIFT_MINUTES = 7 * 60;
      const progressOf = (startMin: number) => {
        const elapsed = (minutes - startMin + 24 * 60) % (24 * 60);
        return Math.min(100, Math.round((elapsed / SHIFT_MINUTES) * 100));
      };
      let shift: typeof currentShiftInfo;
      if (minutes >= 7 * 60 && minutes < 15 * 60) {
        shift = { name: 'Poste 1', hours: '07h00 - 14h00', progress: progressOf(7 * 60), postKey: 'Poste 1' };
      } else if (minutes >= 15 * 60 && minutes < 23 * 60) {
        shift = { name: 'Poste 2', hours: '15h00 - 22h00', progress: progressOf(15 * 60), postKey: 'Poste 2' };
      } else {
        shift = { name: 'Poste 3 (nuit)', hours: '23h00 - 06h00', progress: progressOf(23 * 60), postKey: 'Poste 3' };
      }
      setCurrentShiftInfo(shift);
    };
    updateShift();
    const interval = setInterval(updateShift, 60000);
    return () => clearInterval(interval);
  }, []);

  const getChefsForCurrentPost = () => {
    const normalizeEmpSector = (s: string) => {
      const low = (s || '').toLowerCase();
      if (low.includes('imiter 2')) return 'Imiter 2';
      if (low.includes('imiter 1')) return 'Imiter 1';
      if (low.includes('imiter est') || low.includes('bure')) return 'Imiter Est';
      return '';
    };
    const sectors = ['Imiter 1', 'Imiter 2', 'Imiter Est'];
    return sectors.map(sec => {
      const chef = employees.find((e: any) =>
        e.fonction === 'CHEF' &&
        e.status === 'actif' &&
        normalizeEmpSector(e.sector) === sec &&
        e.currentPost === currentShiftInfo.postKey
      );
      return { sector: sec, chefName: chef ? `${chef.prenom || ''} ${chef.nom || ''}`.trim() : 'Aucun' };
    });
  };

  // Comparison & Simulation Tab States
  const [comparisonMetric, setComparisonMetric] = useState<'meters' | 'explosives' | 'efficiency' | 'extraction'>('meters');
  // Portée des blocs « Comparaison des secteurs » et « Classements » de la vue d'ensemble : cumul du mois de clôture ou journée du Journal.
  const [compareScope, setCompareScope] = useState<'month' | 'day'>('month');
  const compareAlignedDays = useMemo(
    () => buildAlignedDays({
      reportType: compareScope, filterDate: journalDate, filterMonth: selectedMois, closures,
      productionDocs: allProductionDocs, planningSheets: allPlanningSheets, todayStr,
    }),
    [compareScope, journalDate, selectedMois, closures, allProductionDocs, allPlanningSheets, todayStr]
  );
  // Centre d'alertes : mois de clôture choisi (par défaut) ou tout l'historique — même moteur que l'Analyse.
  const [alertScope, setAlertScope] = useState<'month' | 'all'>('month');
  const monthAlignedDays = useMemo(
    () => buildAlignedDays({
      reportType: 'month', filterMonth: selectedMois, closures,
      productionDocs: allProductionDocs, planningSheets: allPlanningSheets, todayStr,
    }),
    [selectedMois, closures, allProductionDocs, allPlanningSheets, todayStr]
  );
  const dtAlerts = useMemo(() => {
    const inMonth = alertScope === 'month';
    return generateOperationalAlerts({
      sealedDocs: inMonth ? monthAlignedDays.filter(d => d.prodDoc).map(d => d.prodDoc) : allProductionDocs,
      planningSheets: inMonth ? monthAlignedDays.map(d => d.planDoc).filter(Boolean) : allPlanningSheets,
      chantiers: allChantiers,
      advances,
      todayStr,
    });
  }, [alertScope, monthAlignedDays, allProductionDocs, allPlanningSheets, allChantiers, advances, todayStr]);
  // Simulateur « et si » : null = valeur de référence réelle (voir simRef), sinon valeur choisie par l'utilisateur.
  const [simVoleesIn, setSimVoleesIn] = useState<number | null>(null);
  const [simLongueurIn, setSimLongueurIn] = useState<number | null>(null);
  const [simSuccesIn, setSimSuccesIn] = useState<number | null>(null);
  const [simChargeIn, setSimChargeIn] = useState<number | null>(null);

  const tabs: { id: DTTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'vue_ensemble', label: "Vue d'Ensemble", icon: Home },
    { id: 'journal', label: 'Journal de la Mine', icon: ClipboardList },
    { id: 'attachements', label: 'Attachements & Fiabilité', icon: Ruler },
    { id: 'explosifs', label: 'Suivi Explosifs', icon: Bomb },
    { id: 'rapport', label: 'Rapport Mensuel', icon: FileText },
    { id: 'comparaison', label: 'Comparaison Inter-Mois', icon: BarChart3 },
  ];

  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'chantiers'), where('siteId', '==', 'SMI')),
      (snap) => setAllChantiers(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      (err) => handleFirestoreError(err, OperationType.GET, 'chantiers')
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    setLoadingAttachement(true);
    const docId = `SMI_${selectedMois}`;
    const unsub = onSnapshot(
      doc(db, 'attachements', docId),
      (snap) => {
        if (snap.exists()) {
          setCurrentAttachement({ id: snap.id, ...snap.data() } as Attachement);
        } else {
          setCurrentAttachement(null);
        }
        setLoadingAttachement(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `attachements/${docId}`);
        setLoadingAttachement(false);
      }
    );
    return () => unsub();
  }, [selectedMois]);

  useEffect(() => {
    const q = query(collection(db, 'production'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setRawProductionDocs(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'production')
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'daily_planning_sheets'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setAllPlanningSheets(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'daily_planning_sheets')
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'personnel'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setEmployees(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'personnel')
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'engines'));
    const unsub = onSnapshot(
      q,
      (snap) => setEngines(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      (err) => handleFirestoreError(err, OperationType.GET, 'engines')
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'non_realisation_explanations'), where('status', '==', 'explained'));
    const unsub = onSnapshot(q, (snap) => {
      // Period-aware (Règle B): keep explanations that fall in the geometer month window.
      const explanations = snap.docs.map(d => d.data()).filter((e: any) => isDateInMonthPeriod(e.date, selectedMois, closures));
      const grouped = explanations.reduce((acc: any, exp: any) => {
        const cause = exp.cause;
        if (!acc[cause]) acc[cause] = { name: exp.causeLabel || cause, value: 0, lastDate: exp.date };
        acc[cause].value++;
        if (exp.date > acc[cause].lastDate) acc[cause].lastDate = exp.date;
        return acc;
      }, {});
      setGlobalCausesData(Object.values(grouped).sort((a: any, b: any) => b.value - a.value));
    }, (err) => handleFirestoreError(err, OperationType.GET, 'non_realisation_explanations'));
    return () => unsub();
  }, [selectedMois, closures]);

  useEffect(() => {
    const q = query(collection(db, 'audit_logs'), orderBy('timestamp', 'desc'), limit(500));
    const unsub = onSnapshot(
      q,
      (snap) => setAuditLogs(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      (err) => handleFirestoreError(err, OperationType.GET, 'audit_logs')
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(
      collection(db, 'attachements'),
      where('siteId', '==', 'SMI'),
      orderBy('mois', 'desc'),
      limit(6)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setHistoriqueAttachements(
          snap.docs.map(d => ({ id: d.id, ...d.data() } as Attachement))
        );
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'attachements')
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    setLoadingJournal(true);
    const prodUnsub = onSnapshot(
      doc(db, 'production', journalDate),
      (snap) => {
        setJournalProduction(snap.exists() ? snap.data() : null);
        setLoadingJournal(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `production/${journalDate}`);
        setLoadingJournal(false);
      }
    );
    const planUnsub = onSnapshot(
      // Le planning du jour de production D est enregistré sous la date D-1.
      doc(db, 'daily_planning_sheets', planningIdForProductionDate(journalDate)),
      (snap) => setJournalPlanning(snap.exists() ? snap.data() : null),
      (err) => handleFirestoreError(err, OperationType.GET, `daily_planning_sheets/${planningIdForProductionDate(journalDate)}`)
    );
    const explUnsub = onSnapshot(
      query(
        collection(db, 'non_realisation_explanations'),
        where('date', '==', journalDate)
      ),
      (snap) => setJournalExplications(
        snap.docs.map(d => ({ id: d.id, ...d.data() }))
      ),
      (err) => handleFirestoreError(err, OperationType.GET, 'non_realisation_explanations')
    );
    return () => { prodUnsub(); planUnsub(); explUnsub(); };
  }, [journalDate]);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'platform_settings', 'config'),
      (snap) => { if (snap.exists()) setPlatformSettings(snap.data()); },
      (err) => handleFirestoreError(err, OperationType.GET, 'platform_settings/config')
    );
    return () => unsub();
  }, []);

  // Monthly closure dates (Règle B) — same source as the Chantiers/Admin month-closure logic.
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'settings', 'closures'),
      (snap) => { setClosures(snap.exists() ? (snap.data() as ClosuresMap) : {}); setClosuresLoaded(true); },
      (err) => { handleFirestoreError(err, OperationType.GET, 'settings/closures'); setClosuresLoaded(true); }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'attachements', `SMI_${rapportMonth}`),
      (snap) => setRapportAttachement(snap.exists() ? snap.data() : null),
      (err) => handleFirestoreError(err, OperationType.GET, `attachements/SMI_${rapportMonth}`)
    );
    return () => unsub();
  }, [rapportMonth]);

  const getMonthlyProductionByChantier = (mois: string): Record<string, number> => {
    const byChantier: Record<string, number> = {};
    allProductionDocs.forEach(d => {
      const dateStr = d.date || d.id;
      // Use the geometer period (Règle B), not a calendar month, so this total matches the
      // geometer attachment window and the gonflage comparison is exact.
      if (dateStr && isDateInMonthPeriod(dateStr, mois, closures)) {
        if (d.postes) {
          ['poste1', 'poste2', 'poste3'].forEach(pKey => {
            const minageRows = d.postes?.[pKey]?.minage || [];
            minageRows.forEach((row: any) => {
              const r = row.reel || row;
              const plan = row.plan || {};
              const chantierId = r.chantierId || row.chantierId || plan.chantierId;
              if (chantierId) {
                const meters = Number(r.realMeterage || 0);
                byChantier[chantierId] = (byChantier[chantierId] || 0) + meters;
              }
            });
          });
        }
      }
    });
    return byChantier;
  };

  // Écart % entre métrage plateforme et métrage géomètre (référence). Formule standard.
  const computeEcartPctActual = (metrageGeometre: number, metragePlateforme: number): number => {
    if (!metrageGeometre) return 0;
    return ((metragePlateforme - metrageGeometre) / metrageGeometre) * 100;
  };

  // SEUILS UNIFIÉS de fiabilité (écart plateforme vs géomètre), alignés sur le seuil de fraude (15 %).
  // Un seul jeu de seuils pour TOUTE la page afin d'éviter qu'un même chantier soit "conforme" ici et
  // "suspect" ailleurs : ≤ FIABLE_MAX = fiable, ≤ SUSPECT_PCT = attention, au-delà = alerte (= suspect).
  const SEUIL_FIABLE_MAX = 10; // en %
  const SEUIL_SUSPECT = 15;    // en % — identique à isSuspectFraude

  const getFiabiliteLabel = (ecartPct: number): {
    label: string; color: string; bg: string
  } => {
    const abs = Math.abs(ecartPct);
    if (abs <= SEUIL_FIABLE_MAX) return {
      label: 'FIABLE', color: 'text-emerald-400',
      bg: 'bg-emerald-950/20 border-emerald-500/20'
    };
    if (abs <= SEUIL_SUSPECT) return {
      label: 'ATTENTION', color: 'text-amber-400',
      bg: 'bg-amber-950/20 border-amber-500/20'
    };
    return {
      label: 'ALERTE', color: 'text-rose-400',
      bg: 'bg-rose-950/20 border-rose-500/20'
    };
  };

  // Gonflage suspect : le métrage déclaré (plateforme) dépasse le métrage réel (géomètre) de plus
  // de 15 %. Un écart positif = sur-déclaration par le chef.
  const isSuspectFraude = (ecartPct: number): boolean => ecartPct > SEUIL_SUSPECT;

  // IMPORTANT : les métrages géomètres ne sont signés et saisis QU'À LA FIN DU MOIS. Tant qu'ils ne
  // sont pas saisis, metrageGeometre vaut 0 et AUCUNE comparaison de gonflage n'est possible. On ne
  // déclenche donc jamais d'alerte de fraude sur un chantier sans données géomètres : il est seulement
  // « en attente ». Le gonflage ne se détecte que lorsque le géomètre a réellement saisi (reel > 0).
  const hasGeometreData = (metrageGeometre: any): boolean => (Number(metrageGeometre) || 0) > 0;
  const isGonflageSuspect = (metrageGeometre: any, metragePlateforme: number): boolean => {
    if (!hasGeometreData(metrageGeometre)) return false; // pas de score géomètre → pas d'alerte
    return isSuspectFraude(computeEcartPctActual(Number(metrageGeometre), metragePlateforme));
  };

  const changeJournalDate = (days: number) => {
    pickJournalDate(addDaysStr(journalDate, days));
  };

  // ── JOURNAL : le jour affiché, son registre (scellé ou non) et le planning de la VEILLE ─────────────
  const journalSealed = !!journalProduction && isSealedRegister(journalProduction);
  const journalPlanId = planningIdForProductionDate(journalDate);
  const journalDay: AlignedDay = {
    prodDate: journalDate,
    planDate: journalPlanId,
    prodDoc: journalSealed ? { ...journalProduction, id: journalDate } : null,
    planDoc: journalPlanning ? { ...journalPlanning, id: journalPlanId } : null,
  };

  const getBilanJournal = () => {
    const s = summarizeDay(journalDay, { advances, wagonsTargetOf });
    // Écarts de minage du jour (volée ratée / rendement faible) et leur état d'explication
    const gaps = journalSealed ? detectMinageGapsForDoc({ ...journalProduction, id: journalDate, date: journalDate }) : [];
    const resolvedIds = new Set(journalExplications.filter(e => isResolvedStatus(e.status)).map(e => e.id));
    const ecartsExpliques = gaps.filter(g => resolvedIds.has(g.id)).length;
    return {
      sealed: journalSealed,
      totalPlan: s.totalMeteragePlanned,
      totalReel: s.totalMeterageRealised,
      totalWagonsPlan: s.totalWagonsPlanned,
      totalWagonsReel: s.totalWagonsRealised,
      totalAnfo: s.totalAnfo,
      ecartsTotal: gaps.length,
      ecartsExpliques,
      ecartsAExpliquer: gaps.length - ecartsExpliques,
    };
  };

  // Secteur d'une ligne (le chantier prime) — Bure Imiter Est est DANS Imiter Est (suivi à part dans le focus Bure).
  const sectorKeyOf = (row: any): 'Imiter 1' | 'Imiter 2' | 'Imiter Est' | null => {
    const n = normalizeSectorName(recordSectorOf(row, allChantiers));
    return n === 'Bure' ? 'Imiter Est' : n;
  };
  const isBureRow = (row: any): boolean => normalizeSectorName(recordSectorOf(row, allChantiers)) === 'Bure';

  // Les deux scooptrams du Bure Imiter Est (aucun autre engin ne peut y être affecté).
  // La comparaison ignore la casse, les espaces et les tirets (« ST2G 1 », « st2g1 », « ST2G-1 »).
  const BURE_ENGINES = ['ST2G 1', 'ST2G 3'];
  const bureEngineKey = (raw: any): string | null => {
    const norm = String(raw ?? '').toUpperCase().replace(/[\s\-_]+/g, '');
    return BURE_ENGINES.find(k => k.replace(/\s+/g, '') === norm) || null;
  };

  // Le jour affiché restreint à UN poste (même règle de prévu / réalisé que les pages d'Analyse).
  const journalDayForPoste = (pKey: string): AlignedDay => {
    const only = (doc: any) => (doc?.postes?.[pKey] ? { ...doc, postes: { [pKey]: doc.postes[pKey] } } : null);
    return { ...journalDay, prodDoc: only(journalDay.prodDoc), planDoc: only(journalDay.planDoc) };
  };
  const posteSectorStats = (pKey: string) => computeSectorAggregates([journalDayForPoste(pKey)], allChantiers, advances).sectors;
  const posteSummary = (pKey: string) => summarizeDay(journalDayForPoste(pKey), { advances, wagonsTargetOf });

  const getSectorHealth = () => {
    const { sectors } = computeSectorAggregates([journalDay], allChantiers, advances);
    // Mètres réalisés par chantier (registre scellé du jour)
    const byChantier: Record<string, Record<string, number>> = { 'Imiter 1': {}, 'Imiter 2': {}, 'Imiter Est': {} };
    if (journalSealed) {
      POSTE_KEYS_DT.forEach(pKey => {
        (journalProduction?.postes?.[pKey]?.minage || []).forEach((r: any) => {
          const sec = sectorKeyOf(r);
          if (!sec) return;
          const row = r.reel || r;
          const meterage = Number(row.realMeterage || 0);
          const chantier = allChantiers.find((c: any) => c.id === row.chantierId);
          const label = chantier?.name || row.chantierId || 'Chantier inconnu';
          byChantier[sec][label] = (byChantier[sec][label] || 0) + meterage;
        });
      });
    }
    const totalReel = sectors.reduce((sum, v) => sum + v.realMet, 0);
    return sectors.map(v => {
      // Rien de planifié (ou registre non scellé) → pas de taux, jamais un faux 100 %.
      const pct: number | null = journalSealed ? rateOf(v.realMet, v.planMet) : null;
      const status: HealthStatus = healthOfRate(pct);
      const contribution = totalReel > 0 ? (v.realMet / totalReel) * 100 : 0;
      const chantierBreakdown = Object.entries(byChantier[v.name] || {})
        .map(([chantier, meterage]) => ({ chantier, meterage }))
        .sort((a, b) => b.meterage - a.meterage);
      return { name: v.name, reel: v.realMet, plan: v.planMet, pct, status, contribution, chantierBreakdown };
    });
  };

  const getBureFocusData = (period: 'jour' | 'semaine' | 'mois') => {
    const today = todayStr;
    let start = today;
    let end = today;
    if (period === 'jour') {
      // « Dernier jour » = le dernier registre scellé jusqu'à aujourd'hui (le registre du jour en cours n'est scellé que plus tard).
      const dates = allProductionDocs.map(d => String(d.date || d.id)).filter(d => d <= today).sort();
      start = end = dates[dates.length - 1] || today;
    } else if (period === 'semaine') {
      start = addDaysStr(today, -6);
    } else {
      // « Mois en cours » = la période de clôture (Règle B) du mois courant, jusqu'à aujourd'hui.
      const per = getMonthPeriod(monthKeyForDate(today, closures), closures);
      start = per.start;
      end = per.end < today ? per.end : today;
    }

    const days = buildAlignedDays({
      reportType: 'range', rangeStart: start, rangeEnd: end, closures,
      productionDocs: allProductionDocs, planningSheets: allPlanningSheets, todayStr
    });
    const meterage = computeSectorAggregates(days, allChantiers, advances).bure.realMet;
    let wagonsActual = 0;
    let wagonsTarget = 0;
    const engineGodets: Record<string, number> = { 'ST2G 1': 0, 'ST2G 3': 0 };
    // Godets saisis au Bure sur un engin autre que les deux scooptrams du Bure (ne devrait jamais arriver) :
    // jamais ignorés en silence, ils déclenchent un avertissement de vérification de saisie.
    const otherEngineGodets: Record<string, number> = {};

    days.forEach(day => {
      const sm = summarizeDay(day, { advances, wagonsTargetOf });
      wagonsActual += sm.totalWagonsRealised;
      wagonsTarget += sm.totalWagonsPlanned;
      POSTE_KEYS_DT.forEach(pKey => {
        (day.prodDoc?.postes?.[pKey]?.deblayage || []).forEach((r: any) => {
          if (!isBureRow(r)) return;
          const row = r.reel || r;
          const eng = String(row.engineId || row.engineCode || '').trim();
          const godetsN = Number(row.godets || 0);
          const key = bureEngineKey(eng);
          if (key) engineGodets[key] += godetsN;
          else if (godetsN > 0) {
            const label = eng || 'engin non renseigné';
            otherEngineGodets[label] = (otherEngineGodets[label] || 0) + godetsN;
          }
        });
      });
    });

    return { meterage, wagonsActual, wagonsTarget, engineGodets, otherEngineGodets, start, end };
  };

  const getDeblayageVolumeDaily = () => {
    // Respecte la clôture (Règle B) : la courbe couvre la période du mois sélectionné, du jour exact de
    // clôture du mois précédent jusqu'à la veille de la prochaine clôture — pas une fenêtre calendaire.
    const byDate: Record<string, number> = {};

    allProductionDocs
      .filter(doc => doc.id && isDateInMonthPeriod(doc.id, selectedMois, closures))
      .forEach(doc => {
        let dayVolume = 0;
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const pData = doc.postes?.[pKey];
          (pData?.deblayage || []).forEach((r: any) => {
            const row = r.reel || r;
            if (isBureRow(r)) {
              dayVolume += Number(row.volumeEstimated || 0);
            }
          });
        });
        byDate[doc.id] = dayVolume;
      });

    return Object.entries(byDate)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, volume]) => ({ date: `${date.slice(8, 10)}/${date.slice(5, 7)}`, volume: Number(volume.toFixed(1)) }));
  };

  const getBureEngineDailyTrend = () => {
    // Période de clôture (Règle B) du mois sélectionné — pas une fenêtre de 30 jours calendaires.
    const byDate: Record<string, { st2g1: number; st2g3: number }> = {};

    allProductionDocs
      .filter(doc => doc.id && isDateInMonthPeriod(doc.id, selectedMois, closures))
      .forEach(doc => {
        const day = { st2g1: 0, st2g3: 0 };
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const pData = doc.postes?.[pKey];
          (pData?.deblayage || []).forEach((r: any) => {
            const row = r.reel || r;
            if (isBureRow(r)) {
              const key = bureEngineKey(row.engineId || row.engineCode);
              if (key === 'ST2G 1') day.st2g1 += Number(row.godets || 0);
              if (key === 'ST2G 3') day.st2g3 += Number(row.godets || 0);
            }
          });
        });
        byDate[doc.id] = day;
      });

    return Object.entries(byDate)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => ({ date: `${date.slice(8, 10)}/${date.slice(5, 7)}`, 'ST2G 1': v.st2g1, 'ST2G 3': v.st2g3 }));
  };

  const getExtractionDailyTrend = () => {
    // Période de clôture (Règle B) du mois sélectionné — pas une fenêtre de 30 jours calendaires.
    const byDate: Record<string, number> = {};

    allProductionDocs
      .filter(doc => doc.id && isDateInMonthPeriod(doc.id, selectedMois, closures))
      .forEach(doc => {
        let dayWagons = 0;
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const pData = doc.postes?.[pKey];
          (pData?.extraction || []).forEach((r: any) => {
            const row = r.reel || r;
            dayWagons += Number(row?.wagonsActual || 0);
          });
        });
        byDate[doc.id] = dayWagons;
      });

    return Object.entries(byDate)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, wagons]) => ({ date: `${date.slice(8, 10)}/${date.slice(5, 7)}`, wagons }));
  };

  // Détection de patterns de volées ratées. Pour chaque personne on mesure 3 choses sur le mois :
  //  - count    : nombre de volées ratées,
  //  - total    : nombre total de volées qui lui sont attribuées (pour calculer un TAUX d'échec),
  //  - jours    : nombre de jours DISTINCTS avec au moins un raté (récurrence vs mauvais jour).
  // Un mineur qui rate 3 fois sur 5 volées sur 3 jours ≠ un qui rate 3 fois sur 60 volées en 1 jour.
  // On en déduit un niveau : 'recurrent' (pattern réel), 'surveiller', 'ponctuel'.
  type PatternAgg = { name: string; count: number; total: number; days: Set<string>; details: any[] };
  const getVoleeRateePatterns = () => {
    const currentMonth = selectedMois; // format 'YYYY-MM'
    const byMineur: Record<string, PatternAgg> = {};
    const byChef: Record<string, PatternAgg> = {};
    const byAide: Record<string, PatternAgg> = {};

    const ensure = (map: Record<string, PatternAgg>, key: string, name: string) => {
      if (!map[key]) map[key] = { name, count: 0, total: 0, days: new Set<string>(), details: [] };
      return map[key];
    };

    allProductionDocs
      .filter(doc => doc.id && isDateInMonthPeriod(doc.id, currentMonth, closures))
      .forEach(doc => {
        ['poste1', 'poste2', 'poste3'].forEach((pKey, idx) => {
          const pData = doc.postes?.[pKey];
          (pData?.minage || []).forEach((r: any) => {
            const row = r.reel || r;
            const ratee = !!row.volee_ratee;

            // Dénominateur du taux : toute volée attribuée compte dans "total", ratée ou non.
            if (row.minerMatricule) ensure(byMineur, row.minerMatricule, row.minerName || row.minerMatricule).total++;
            if (row.chiefMatricule) ensure(byChef, row.chiefMatricule, row.chiefName || row.chiefMatricule).total++;
            if (row.assistantMatricule) ensure(byAide, row.assistantMatricule, row.assistantName || row.assistantMatricule).total++;

            if (!ratee) return;

            const chantier = allChantiers.find((c: any) => c.id === row.chantierId);
            const detail = {
              date: doc.id,
              chantier: chantier?.name || row.chantierId || 'Inconnu',
              poste: `Poste ${idx + 1}`,
              chef: row.chiefName || 'Inconnu',
            };

            if (row.minerMatricule) {
              const a = ensure(byMineur, row.minerMatricule, row.minerName || row.minerMatricule);
              a.count++; a.days.add(doc.id); a.details.push(detail);
            }
            if (row.chiefMatricule) {
              const a = ensure(byChef, row.chiefMatricule, row.chiefName || row.chiefMatricule);
              a.count++; a.days.add(doc.id); a.details.push(detail);
            }
            if (row.assistantMatricule) {
              const a = ensure(byAide, row.assistantMatricule, row.assistantName || row.assistantMatricule);
              a.count++; a.days.add(doc.id); a.details.push(detail);
            }
          });
        });
      });

    // Niveau de pattern : récurrent si ≥3 ratés OU (≥2 ratés sur ≥2 jours distincts) OU taux d'échec ≥ 30 %
    // avec au moins 3 volées. À surveiller si au moins 2 ratés ou taux ≥ 15 %. Sinon ponctuel.
    const classify = (a: PatternAgg) => {
      const tauxEchec = a.total > 0 ? (a.count / a.total) * 100 : 0;
      const recurrent = a.count >= 3 || (a.count >= 2 && a.days.size >= 2) || (a.total >= 3 && tauxEchec >= 30);
      const surveiller = a.count >= 2 || tauxEchec >= 15;
      const niveau: 'recurrent' | 'surveiller' | 'ponctuel' = recurrent ? 'recurrent' : surveiller ? 'surveiller' : 'ponctuel';
      return {
        name: a.name,
        count: a.count,
        total: a.total,
        joursDistincts: a.days.size,
        tauxEchec,
        niveau,
        details: a.details.sort((x, y) => y.date.localeCompare(x.date)),
      };
    };

    // Tri : d'abord par gravité du pattern, puis par nombre de ratés, puis par taux d'échec.
    const rank = { recurrent: 0, surveiller: 1, ponctuel: 2 };
    const toSorted = (obj: Record<string, PatternAgg>) =>
      Object.values(obj)
        .map(classify)
        .sort((a, b) => rank[a.niveau] - rank[b.niveau] || b.count - a.count || b.tauxEchec - a.tauxEchec);

    return { mineurs: toSorted(byMineur), chefs: toSorted(byChef), aides: toSorted(byAide) };
  };

  // Mois de clôture (Règle B) auquel appartient une date (une date proche d'une clôture peut appartenir au mois voisin).
  const resolveClosureMonth = (dateStr: string): string => monthKeyForDate(dateStr, closures);

  // ANFO théorique du calcul technique pour UNE ligne de minage : volées tirées × ANFO de son gabarit et de sa barre.
  // `null` quand le gabarit est inconnu : la ligne est alors exclue de la comparaison (on ne devine jamais un gabarit).
  const theoreticalAnfoOfRow = (r: any): number | null => {
    const gab = gabaritOfMinageRow(r, allChantiers);
    if (!gab) return null;
    const row = r.reel || r;
    const rounds = Number(row.realRounds || row.rounds || 0);
    const bar = normalizeBarType(row.barType || r.plan?.barType) === '2.4m' ? '2.4' : '1.8';
    return rounds * getExplosifsData(gab as any, bar).anfoKgTotal;
  };

  const getMonthlyConsolidatedStats = () => {
    const statsMap: Record<string, {
      month: string;
      totalReel: number;
      totalAnfo: number;
      totalWagonsReel: number;
      daysCount: number;
      knownAnfo: number;
      theorAnfo: number;
      unknownRounds: number;
      totalRounds: number;
    }> = {};

    allProductionDocs.forEach(doc => {
      const dateStr = doc.id; // ex. "2026-07-08"
      if (!dateStr || dateStr.length < 7) return;
      const month = resolveClosureMonth(dateStr); // mois de clôture (Règle B), pas mois calendaire

      if (!statsMap[month]) {
        statsMap[month] = { month, totalReel: 0, totalAnfo: 0, totalWagonsReel: 0, daysCount: 0, knownAnfo: 0, theorAnfo: 0, unknownRounds: 0, totalRounds: 0 };
      }

      const current = statsMap[month];
      current.daysCount += 1;

      POSTE_KEYS_DT.forEach(pKey => {
        const pData = doc.postes?.[pKey];

        (pData?.minage || []).forEach((r: any) => {
          const row = r.reel || r;
          if (!row) return;
          const anfo = Number(row.anfo || 0);
          current.totalReel += Number(row.realMeterage || 0);
          current.totalAnfo += anfo;
          current.totalRounds += Number(row.realRounds || row.rounds || 0);
          const theo = theoreticalAnfoOfRow(r);
          if (theo === null) current.unknownRounds += Number(row.realRounds || row.rounds || 0);
          else { current.theorAnfo += theo; current.knownAnfo += anfo; }
        });

        // Les wagons viennent de la section « extraction ».
        (pData?.extraction || []).forEach((r: any) => {
          const row = r.reel || r;
          current.totalWagonsReel += Number(row?.wagonsActual ?? 0);
        });
      });
    });

    return Object.values(statsMap).sort((a, b) => a.month.localeCompare(b.month));
  };

  const getComparisonData = () => {
    // Consolidation calculée UNE SEULE FOIS (au lieu d'un recalcul complet par mois d'historique).
    const consolidated = getMonthlyConsolidatedStats();
    const currentClosureMonth = resolveClosureMonth(todayIso());

    // Une ligne par mois de clôture. Règles d'honnêteté :
    //  - écart déclaré/géomètre calculé SEULEMENT si les deux existent (sinon null → affiché « — ») ;
    //    un mois sans registre scellé n'est jamais comparé (sinon -100 % trompeur) ;
    //  - ANFO/m = ANFO consommé ÷ métrage déclaré (même source : les registres scellés), jamais mélangé
    //    avec le métrage du géomètre selon les mois.
    const buildRow = (month: string, geoRaw: number) => {
      const stats = consolidated.find(s => s.month === month);
      const hasDeclared = !!stats && stats.totalReel > 0;
      const declaredMeters = stats ? stats.totalReel : 0;
      const geometreMeters = Number(geoRaw) || 0;
      const hasGeo = geometreMeters > 0;
      const comparable = hasDeclared && hasGeo;
      const gap: number | null = comparable ? declaredMeters - geometreMeters : null;
      const gapPct: number | null = comparable ? ((declaredMeters - geometreMeters) / geometreMeters) * 100 : null;
      const anfo = stats ? stats.totalAnfo : 0;
      return {
        month, // YYYY-MM
        declaredMeters,
        geometreMeters,
        hasDeclared,
        hasGeo,
        gap,
        gapPct,
        anfo,
        wagons: stats ? stats.totalWagonsReel : 0,
        specificCharge: declaredMeters > 0 ? anfo / declaredMeters : null,
        rounds: stats ? stats.totalRounds : 0,
        daysCount: stats ? stats.daysCount : 0,
        isCurrent: month === currentClosureMonth,
      };
    };

    const list = historiqueAttachements.map(att => buildRow(att.mois, att.totalMetrageGeometre || 0));

    // Le mois de clôture en cours est toujours présent s'il a des registres scellés (même sans attachement).
    if (!list.some(item => item.month === currentClosureMonth) && consolidated.some(s => s.month === currentClosureMonth)) {
      list.push(buildRow(currentClosureMonth, currentAttachement?.totalMetrageGeometre || 0));
    }

    return list.sort((a, b) => a.month.localeCompare(b.month));
  };

  const getExplosifsStats = () => {
    let monthlyAnfo = 0;
    let monthlyTovex = 0;
    let monthlyAmorces = 0;
    let monthlyMeterage = 0;
    let monthlyRounds = 0;
    let monthlyTheorAnfo = 0;
    let knownAnfo = 0;      // ANFO des lignes dont le gabarit est connu : seul comparable au théorique
    let unknownRounds = 0;  // volées sans gabarit connu : exclues de la comparaison

    // Théorique = calcul technique (getExplosifsData), ligne par ligne selon la galerie (9/12 m²) et la barre (1,8 m / 2,4 m).
    allProductionDocs
      .filter(d => {
        const dateStr = d.date || d.id;
        return dateStr && isDateInMonthPeriod(dateStr, explosifsMonth, closures);
      })
      .forEach(d => {
        POSTE_KEYS_DT.forEach(pKey => {
          (d.postes?.[pKey]?.minage || []).forEach((r: any) => {
            const row = r.reel || r;
            if (!row) return;
            const anfo = Number(row.anfo || 0);
            const rnd = Number(row.realRounds || row.rounds || 0);

            monthlyAnfo += anfo;
            monthlyTovex += Number(row.tovex || 0);
            monthlyAmorces += Number(row.ammorces || row.amorces || 0);
            monthlyMeterage += Number(row.realMeterage || 0);
            monthlyRounds += rnd;

            const theo = theoreticalAnfoOfRow(r);
            if (theo === null) { unknownRounds += rnd; return; }
            monthlyTheorAnfo += theo;
            knownAnfo += anfo;
          });
        });
      });

    const theorique = monthlyTheorAnfo;
    const ecart = knownAnfo - theorique;
    const ecartPct: number | null = theorique > 0 ? (ecart / theorique) * 100 : null;
    const avgAnfoPerMeter = monthlyMeterage > 0 ? (monthlyAnfo / monthlyMeterage) : 0;

    return {
      monthlyAnfo,
      monthlyTovex,
      monthlyAmorces,
      monthlyMeterage,
      monthlyRounds,
      theorique,
      monthlyTheorAnfo,
      knownAnfo,
      unknownRounds,
      ecart,
      ecartPct,
      ecartState: explosifsEcartState(ecartPct),
      avgAnfoPerMeter
    };
  };

  // Ouvre la saisie des métrages géomètres en reprenant les valeurs déjà enregistrées pour ce mois (jamais de remise à zéro).
  const openSaisie = () => {
    const saved = new Map<string, number>((currentAttachement?.chantiers || []).map(c => [c.chantierId, Number(c.metrageGeometre) || 0]));
    setSaisieMode(true);
    setSaisieData(allChantiers.map(c => ({
      chantierId: c.id,
      chantierName: c.name,
      secteur: c.sector || c.secteur || '',
      galleryType: String(c.galleryType || '').startsWith('9') ? '9' : '12',
      metrageGeometre: saved.get(c.id) ?? 0,
    })));
  };

  const saveAttachement = async () => {
    if (saisieData.length === 0) return;
    setSavingAttachement(true);
    try {
      const docId = `SMI_${selectedMois}`;
      // Guard every metrageGeometre: an empty field would turn the whole total into NaN
      // and write NaN to Firestore.
      const totalGeometre = saisieData.reduce((s, c) => s + (Number(c.metrageGeometre) || 0), 0);
      const total9m2 = saisieData
        .filter(c => c.galleryType === '9')
        .reduce((s, c) => s + (Number(c.metrageGeometre) || 0), 0);
      const total12m2 = saisieData
        .filter(c => c.galleryType === '12')
        .reduce((s, c) => s + (Number(c.metrageGeometre) || 0), 0);

      const secteurs: Record<string, any> = {};
      saisieData.forEach(c => {
        if (!secteurs[c.secteur]) secteurs[c.secteur] = {
          metrageGeometre: 0, nbChantiers: 0
        };
        secteurs[c.secteur].metrageGeometre += (Number(c.metrageGeometre) || 0);
        secteurs[c.secteur].nbChantiers++;
      });

      await setDoc(doc(db, 'attachements', docId), {
        siteId: 'SMI',
        mois: selectedMois,
        dateSaisie: serverIso(),
        saisiPar: profile?.name || 'DT',
        valide: false,
        chantiers: saisieData,
        secteurs,
        totalMetrageGeometre: totalGeometre,
        totalMetrage9m2: total9m2,
        totalMetrage12m2: total12m2,
      });
      setSaisieMode(false);
    } catch (err) {
      console.error(err);
    } finally {
      setSavingAttachement(false);
    }
  };

  const productionByChantier = getMonthlyProductionByChantier(selectedMois);
  const totalPlatef = currentAttachement ? (currentAttachement.chantiers || []).reduce((s, c) => s + (productionByChantier[c.chantierId] || 0), 0) : 0;
  const ecartGlobal = currentAttachement ? totalPlatef - (Number(currentAttachement.totalMetrageGeometre) || 0) : 0;
  const globalEcartPct = currentAttachement ? computeEcartPctActual(Number(currentAttachement.totalMetrageGeometre) || 0, totalPlatef) : 0;
  const globalFiab = getFiabiliteLabel(globalEcartPct);
  // Tant que le géomètre n'a rien signé (total = 0), il n'y a ni écart, ni fiabilité : « en attente », jamais 100 %.
  const globalHasGeo = !!currentAttachement && hasGeometreData(currentAttachement.totalMetrageGeometre);

  const suspectChantiers = currentAttachement ? (currentAttachement.chantiers || []).filter(c => {
    const platef = productionByChantier[c.chantierId] || 0;
    // Suspect UNIQUEMENT si le géomètre a signé ses métrages (fin de mois) et que l'écart dépasse 15 %.
    // Sans données géomètres, le chantier est « en attente », jamais suspect.
    return isGonflageSuspect(c.metrageGeometre, platef);
  }) : [];

  const sortedHistory = [...historiqueAttachements].sort((a, b) => a.mois.localeCompare(b.mois));
  const systematicAnomalies: { chantierName: string; consecutiveMonths: number }[] = [];

  // Production par chantier calculée UNE fois par mois d'historique (au lieu de chantier × mois).
  const prodMapByMonth: Record<string, Record<string, number>> = {};
  sortedHistory.forEach(att => {
    if (!prodMapByMonth[att.mois]) prodMapByMonth[att.mois] = getMonthlyProductionByChantier(att.mois);
  });

  allChantiers.forEach(chan => {
    let maxConsecutive = 0;
    let currentConsecutive = 0;
    sortedHistory.forEach(att => {
      const chRow = att.chantiers?.find((x: any) => x.chantierId === chan.id);
      // On ne compte un mois que s'il a réellement des données géomètres signées (reel > 0) ET
      // que la plateforme dépasse de plus de 15 %. Un mois sans géomètre ne casse pas la série : il
      // est simplement ignoré (neutre), il ne crée pas de fausse anomalie ni ne réinitialise à tort.
      if (chRow && hasGeometreData(chRow.metrageGeometre)) {
        const prodMap = prodMapByMonth[att.mois] || {};
        const platefProd = prodMap[chan.id] || 0;
        if (isGonflageSuspect(chRow.metrageGeometre, platefProd)) {
          currentConsecutive++;
          if (currentConsecutive > maxConsecutive) {
            maxConsecutive = currentConsecutive;
          }
        } else {
          currentConsecutive = 0;
        }
      }
    });
    if (maxConsecutive >= 3) {
      systematicAnomalies.push({ chantierName: chan.name, consecutiveMonths: maxConsecutive });
    }
  });

  const bilan = getBilanJournal();
  const journalMetRate = bilan.sealed ? rateOf(bilan.totalReel, bilan.totalPlan) : null;
  const journalWagRate = bilan.sealed ? rateOf(bilan.totalWagonsReel, bilan.totalWagonsPlan) : null;
  // Cumul du mois de clôture auquel appartient le jour affiché (registres scellés)
  const journalMonthKey = resolveClosureMonth(journalDate);
  const journalMonthStats = getMonthlyConsolidatedStats().find(s => s.month === journalMonthKey);
  const expStats = getExplosifsStats();

  const dailyRows = explosifsHistory.map(h => {
    // Ratio ANFO/m : seulement si des mètres ont été réalisés ce jour-là (sinon « — », jamais 0).
    const ratio = h.totalMeterageRealised > 0 ? h.totalAnfo / h.totalMeterageRealised : null;
    const sealed = h.status === 'scelle';
    return {
      date: formatDateFr(h.date),
      short: `${h.date.substring(8, 10)}/${h.date.substring(5, 7)}`,
      anfo: h.totalAnfo,
      tovex: h.totalTovex,
      tovexRaw: h.totalTovex,
      amorces: h.totalAmorces,
      ratio,
      statusLabel: sealed ? 'SCELLÉ' : 'NON RÉALISÉ',
      statusClass: sealed
        ? 'bg-emerald-950/20 text-emerald-400 border-emerald-500/20'
        : 'text-slate-400 bg-slate-900/40 border-slate-700/50'
    };
  });

  const generateMonthlyReport = () => {
    setGeneratingPDF(true);

    const totalMeteragePlatf = rapportHistory.reduce((s, d) => s + (d.totalMeterageRealised || 0), 0);
    const totalMeteragePlan = rapportHistory.reduce((s, d) => s + (d.totalMeteragePlanned || 0), 0);
    const totalMetrageGeo = rapportAttachement?.totalMetrageGeometre || null;
    const totalWagons = rapportHistory.reduce((s, d) => s + (d.totalWagonsRealised || 0), 0);
    const totalWagonsPlan = rapportHistory.reduce((s, d) => s + (d.totalWagonsPlanned || 0), 0);
    const totalAnfo = rapportHistory.reduce((s, d) => s + (d.totalAnfo || 0), 0);
    const nbNonRealises = rapportHistory.filter(d => d.status === 'non_realise').length;
    // Taux de réalisation (réalisé ÷ prévu) ; « — » quand rien n'était planifié. Couleur : ≥ 100 % vert, 80–99 % orange, < 80 % rouge.
    const tauxNum = rateOf(totalMeteragePlatf, totalMeteragePlan);
    const tauxRealisation = tauxNum === null ? '—' : `${toFixedFr(tauxNum, 1)}%`;
    const badgeOf = (rate: number | null) => {
      const t = rateTone(rate);
      return t === 'ok' ? 'badge-green' : t === 'warn' ? 'badge-amber' : t === 'bad' ? 'badge-red' : 'badge-grey';
    };

    const [year, month] = rapportMonth.split('-');
    const monthNames = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
    const monthLabel = `${monthNames[parseInt(month) - 1]} ${year}`;

    const html = `<!DOCTYPE html>
    <html lang="fr">
    <head>
      <meta charset="UTF-8">
      <title>Rapport Production — HYDROMINES - SMI — ${monthLabel}</title>
      <script src="https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js"></script>
      <script>
        function downloadPDF() {
          const btn = document.getElementById('download-btn');
          const originalText = btn ? btn.innerHTML : '';
          if (btn) {
            btn.disabled = true;
            btn.innerHTML = 'Téléchargement...';
          }
          
          const element = document.querySelector('.report-container');
          const opt = {
            margin:       [12, 12, 12, 12],
            filename:     'Rapport_Mensuel_Production_SMI_Imiter_${rapportMonth}.pdf',
            image:        { type: 'jpeg', quality: 0.98 },
            html2canvas:  { 
              scale: 2, 
              useCORS: true, 
              logging: false,
              letterRendering: true
            },
            jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' }
          };
          
          html2pdf().from(element).set(opt).save().then(() => {
            if (btn) {
              btn.disabled = false;
              btn.innerHTML = originalText;
            }
          }).catch(err => {
            console.error('Error generating PDF:', err);
            if (btn) {
              btn.disabled = false;
              btn.innerHTML = originalText;
            }
          });
        }

        window.onload = function() {
          setTimeout(downloadPDF, 1200);
        };
      </script>
      <style>
        @page { margin: 20mm; }
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: Arial, sans-serif; font-size: 11px; color: #1e293b; background: #f1f5f9; margin: 0; padding: 0; }
        .report-container {
          max-width: 210mm;
          margin: 20px auto;
          background: white;
          padding: 20mm;
          box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1);
          border-radius: 12px;
        }
        .header { background: #0f172a; padding: 20px 28px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
        .header-left h1 { color: #ffd700; font-size: 16px; font-weight: 900; text-transform: uppercase; letter-spacing: 2px; }
        .header-left p { color: #94a3b8; font-size: 9px; text-transform: uppercase; letter-spacing: 1px; margin-top: 3px; }
        .header-right { text-align: right; }
        .header-right .mois { color: #ffd700; font-size: 18px; font-weight: 900; text-transform: uppercase; }
        .header-right .site { color: #64748b; font-size: 9px; text-transform: uppercase; letter-spacing: 1px; margin-top: 2px; }
        .section-title { font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 1.5px; color: #0f172a; border-left: 4px solid #ffd700; padding-left: 10px; margin: 18px 0 10px; }
        .kpi-grid { display: grid; grid-template-columns: repeat(4,1fr); gap: 12px; margin-bottom: 18px; }
        .kpi { border: 1.5px solid #e2e8f0; border-radius: 8px; padding: 12px; text-align: center; }
        .kpi-value { font-size: 22px; font-weight: 900; color: #1a5276; }
        .kpi-label { font-size: 8px; text-transform: uppercase; color: #64748b; font-weight: 700; margin-top: 3px; letter-spacing: 0.8px; }
        .kpi-sub { font-size: 8px; color: #94a3b8; margin-top: 2px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
        th { background: #0f172a; color: white; padding: 7px 8px; font-size: 8.5px; letter-spacing: 0.3px; text-align: left; }
        td { padding: 6px 8px; border-bottom: 1px solid #f1f5f9; font-size: 10px; }
        tr:nth-child(even) td { background: #f8fafc; }
        .badge { display: inline-block; padding: 2px 7px; border-radius: 99px; font-size: 8px; font-weight: 900; text-transform: uppercase; }
        .badge-green { background: #dcfce7; color: #166534; }
        .badge-amber { background: #fef3c7; color: #92400e; }
        .badge-red { background: #fee2e2; color: #991b1b; }
        .badge-grey { background: #e2e8f0; color: #475569; }
        .note { font-size: 8.5px; color: #64748b; margin: 4px 0 10px; line-height: 1.5; }
        .attachement-box { background: #f0fdf4; border: 1.5px solid #86efac; border-radius: 8px; padding: 12px; margin-bottom: 16px; }
        .no-attachement { background: #fef9c3; border: 1.5px solid #fde047; border-radius: 8px; padding: 12px; margin-bottom: 16px; font-size: 9px; color: #854d0e; font-weight: 700; }
        .footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; color: #94a3b8; font-size: 8px; }
        .signature-box { border-top: 1px solid #1e293b; width: 180px; padding-top: 4px; font-size: 8px; color: #64748b; text-transform: uppercase; }
        
        @media print {
          .no-print { display: none !important; }
          body { background: white; }
          .report-container {
            max-width: 100%;
            margin: 0;
            padding: 0;
            box-shadow: none;
            border-radius: 0;
          }
        }
      </style>
    </head>
    <body>
      <div class="no-print" style="background:#1e293b; padding:12px 24px; display:flex; justify-content:space-between; align-items:center; border-bottom:3px solid #b8860b; font-family: system-ui, -apple-system, sans-serif; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);">
        <div style="display:flex; align-items:center; gap:8px;">
          <div>
            <div style="color:#ffffff; font-weight:800; font-size:13px; text-transform:uppercase; letter-spacing:0.5px;">Aperçu du Rapport Mensuel</div>
            <div style="color:#94a3b8; font-size:10px; font-weight:500;">HYDROMINES - SMI</div>
          </div>
        </div>
        <button id="download-btn" onclick="downloadPDF()" style="background:linear-gradient(135deg, #b8860b, #ffd700); color:#0f172a; border:none; padding:8px 18px; border-radius:8px; font-weight:900; font-size:11px; cursor:pointer; display:flex; align-items:center; gap:8px; box-shadow:0 2px 4px rgba(0,0,0,0.15); transition:all 0.2s; text-transform:uppercase; letter-spacing:0.5px;">
          Télécharger le PDF
        </button>
      </div>

      <div class="report-container">
        <div class="header">
          <div class="header-left">
            <h1>HYDROMINES - SMI</h1>
            <p>Rapport Mensuel de Production — Confidentiel</p>
            <p style="color:#475569; margin-top:4px;">
              Généré le ${format(serverNow(), 'dd/MM/yyyy')} par le Directeur Technique
            </p>
          </div>
          <div class="header-right">
            <div class="mois">${monthLabel}</div>
            <div class="site">Mine Souterraine d'Argent</div>
          </div>
        </div>

        <div class="section-title">Indicateurs Clés de Performance</div>
      <div class="kpi-grid">
        <div class="kpi">
          <div class="kpi-value">${toFixedFr(totalMeteragePlatf, 0)} m</div>
          <div class="kpi-label">Métrage Plateforme</div>
          <div class="kpi-sub">Prévu : ${toFixedFr(totalMeteragePlan, 0)} m</div>
        </div>
        ${totalMetrageGeo !== null ? `
        <div class="kpi">
          <div class="kpi-value" style="color:#16a34a">
            ${toFixedFr(totalMetrageGeo, 0)} m
          </div>
          <div class="kpi-label">Métrage Géomètre Officiel</div>
          <div class="kpi-sub">Source : Attachements géomètre SMI</div>
        </div>` : `
        <div class="kpi" style="background:#fef9c3">
          <div class="kpi-value" style="color:#d97706">—</div>
          <div class="kpi-label">Métrage Géomètre</div>
          <div class="kpi-sub">Attachements non saisis</div>
        </div>`}
        <div class="kpi">
          <div class="kpi-value">${totalWagons}</div>
          <div class="kpi-label">Wagons Extraits</div>
          <div class="kpi-sub">Prévu : ${totalWagonsPlan}</div>
        </div>
        <div class="kpi">
          <div class="kpi-value">${tauxRealisation}</div>
          <div class="kpi-label">Taux de Réalisation</div>
          <div class="kpi-sub">Réalisé vs prévu</div>
        </div>
      </div>

      ${rapportAttachement ? `
      <div class="attachement-box">
        Attachements géomètres disponibles — Métrage officiel :
        <strong>${toFixedFr(Number(rapportAttachement.totalMetrageGeometre) || 0, 1)} m</strong>
        (dont 9 m² : ${toFixedFr(Number(rapportAttachement.totalMetrage9m2) || 0, 1)} m |
        12 m² : ${toFixedFr(Number(rapportAttachement.totalMetrage12m2) || 0, 1)} m)
      </div>` : `
      <div class="no-attachement">
        Attachements géomètres non encore saisis pour ${monthLabel}.
        Le métrage affiché est celui de la plateforme (non validé géomètre).
      </div>`}

      <div class="section-title">Détail Journalier</div>
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Prévu (m)</th>
            <th>Réalisé (m)</th>
            <th>Taux</th>
            <th>Wagons prévus</th>
            <th>Wagons réalisés</th>
            <th>ANFO (kg)</th>
            <th>Statut</th>
          </tr>
        </thead>
        <tbody>
          ${rapportHistory.map(d => {
            const rate = rateOf(d.totalMeterageRealised || 0, d.totalMeteragePlanned || 0);
            return `
            <tr>
              <td><strong>${formatDateFr(d.date)}</strong></td>
              <td>${toFixedFr(d.totalMeteragePlanned || 0, 1)}</td>
              <td><strong>${toFixedFr(d.totalMeterageRealised || 0, 1)}</strong></td>
              <td><span class="badge ${badgeOf(rate)}">${rate === null ? '—' : `${toFixedFr(rate, 0)}%`}</span></td>
              <td>${d.totalWagonsPlanned || 0}</td>
              <td><strong>${d.totalWagonsRealised || 0}</strong></td>
              <td>${toFixedFr(d.totalAnfo || 0, 0)}</td>
              <td>${d.status === 'scelle' ? 'Scellé' : 'Non réalisé'}</td>
            </tr>`;
          }).join('')}
        </tbody>
        <tfoot>
          <tr style="background:#f1f5f9; font-weight:900;">
            <td>TOTAL MOIS</td>
            <td>${toFixedFr(totalMeteragePlan, 1)}</td>
            <td>${toFixedFr(totalMeteragePlatf, 1)}</td>
            <td><span class="badge ${badgeOf(tauxNum)}">${tauxRealisation}</span></td>
            <td>${totalWagonsPlan}</td>
            <td>${totalWagons}</td>
            <td>${toFixedFr(totalAnfo, 0)} kg</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
      <p class="note">
        Seuls les registres scellés sont comptés.${nbNonRealises > 0 ? ` ${nbNonRealises} jour${nbNonRealises > 1 ? 's' : ''} passé${nbNonRealises > 1 ? 's' : ''} avec un planning mais sans registre scellé : prévu compté, réalisé = 0.` : ''}
        Couleurs du taux : vert ≥ 100 %, orange 80–99 %, rouge &lt; 80 %.
      </p>

      <div class="footer">
        <div>HYDROMINES - SMI | Document Confidentiel</div>
        <div class="signature-box">
          Directeur Technique
        </div>
      </div>
      </div>
    </body></html>`;

    const win = window.open('', '_blank');
    if (win) {
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => { setGeneratingPDF(false); }, 600);
    } else {
      setGeneratingPDF(false);
    }
  };

  const overviewBilan = getBilanJournal();
  const overviewExplosifs = getExplosifsStats();
  const overviewSectorHealth = getSectorHealth();
  // Synthèse du mois (période de clôture) : mêmes jours que les pages d'Analyse — registres scellés + jours passés « prévu non réalisé ».
  const getHeroSynthesis = () => {
    const days = buildAlignedDays({
      reportType: 'month', filterMonth: selectedMois, closures,
      productionDocs: allProductionDocs, planningSheets: allPlanningSheets, todayStr
    });
    const sums = buildDaySummaries(days, { advances, wagonsTargetOf });
    const totalReel = sums.reduce((s, d) => s + d.totalMeterageRealised, 0);
    const totalPlan = sums.reduce((s, d) => s + d.totalMeteragePlanned, 0);
    const { sectors } = computeSectorAggregates(days, allChantiers, advances);
    const sectorReelTotal = sectors.reduce((s, v) => s + v.realMet, 0);
    const best = sectorReelTotal > 0 ? [...sectors].sort((a, b) => b.realMet - a.realMet)[0] : null;
    return {
      pct: rateOf(totalReel, totalPlan),
      totalReel,
      totalPlan,
      bestSector: best ? { name: best.name, contribution: (best.realMet / sectorReelTotal) * 100 } : null
    };
  };

  const heroSynthesis = getHeroSynthesis();
  const bureFocusData = getBureFocusData(bureFocusPeriod);
  const voleeRateePatterns = getVoleeRateePatterns();

  const getUserEngagement = () => {
    const currentMonth = selectedMois;
    const byUser: Record<string, { count: number; lastTimestamp: string; lastAction: string; actions: Record<string, number> }> = {};

    // Les logs n'ont pas tous la même forme : certains portent `date` + `user` + `timestamp`
    // (saisies journalières), d'autres `month` + `closedBy/reopenedBy` + `closedAt` (clôtures),
    // d'autres `date` + `approvedBy/rejectedBy` + `approvedAt` (modifications). On normalise les
    // trois champs (date, acteur, horodatage) pour n'oublier aucune action ni la classer "Inconnu".
    const logTimestamp = (log: any): string =>
      log.timestamp || log.closedAt || log.reopenedAt || log.approvedAt || log.rejectedAt || '';
    const logActor = (log: any): string =>
      log.user || log.closedBy || log.reopenedBy || log.approvedBy || log.rejectedBy || log.requestedBy || 'Inconnu';
    const logDate = (log: any): string =>
      log.date || (logTimestamp(log) ? logTimestamp(log).substring(0, 10) : '');

    const belongsToMonth = (log: any): boolean => {
      // Log de clôture/réouverture : rattaché par son champ `month` directement.
      if (log.month) return log.month === currentMonth;
      const d = logDate(log);
      return !!d && isDateInMonthPeriod(d, currentMonth, closures);
    };

    auditLogs
      .filter(belongsToMonth)
      .forEach((log: any) => {
        const user = logActor(log);
        const ts = logTimestamp(log);
        const action = log.action || 'ACTION';
        if (!byUser[user]) byUser[user] = { count: 0, lastTimestamp: '', lastAction: '', actions: {} };
        byUser[user].count++;
        byUser[user].actions[action] = (byUser[user].actions[action] || 0) + 1;
        if (!byUser[user].lastTimestamp || ts > byUser[user].lastTimestamp) {
          byUser[user].lastTimestamp = ts;
          byUser[user].lastAction = action;
        }
      });

    return Object.entries(byUser)
      .map(([user, v]) => ({ user, ...v }))
      .sort((a, b) => b.count - a.count);
  };

  const userEngagement = getUserEngagement();
  // Calculé une seule fois par rendu (utilisé par le graphe, le tableau et le diagnostic de dérive).
  const comparisonData = getComparisonData();
  // Données du graphe : un mois sans mesure géomètre / sans registre = trou dans la courbe (jamais un faux 0).
  const comparisonChartData = comparisonData.map(d => ({
    ...d,
    geometreMeters: d.hasGeo ? d.geometreMeters : null,
    declaredMeters: d.hasDeclared ? d.declaredMeters : null,
    anfo: d.hasDeclared ? d.anfo : null,
    wagons: d.hasDeclared ? d.wagons : null,
  }));
  // Référence réelle du simulateur : dernier mois de clôture COMPLET ayant des volées (à défaut, le mois en cours).
  const simRef = (() => {
    const withData = comparisonData.filter(d => d.rounds > 0 && d.declaredMeters > 0);
    const complete = withData.filter(d => !d.isCurrent);
    const ref = complete.length > 0 ? complete[complete.length - 1] : withData[withData.length - 1];
    if (!ref) return null;
    return {
      month: ref.month,
      partial: ref.isCurrent,
      rounds: ref.rounds,
      meters: ref.declaredMeters,
      anfo: ref.anfo,
      advancePerRound: ref.declaredMeters / ref.rounds,
      kgPerMeter: ref.anfo / ref.declaredMeters,
    };
  })();
  const simVolees = simVoleesIn ?? (simRef ? simRef.rounds : 100);
  const simLongueur = simLongueurIn ?? (simRef ? simRef.advancePerRound : 2.0);
  const simSucces = simSuccesIn ?? 100;
  const simChargeTarget = simChargeIn ?? (simRef ? simRef.kgPerMeter : 20);
  const simMetres = simVolees * simLongueur * (simSucces / 100);
  const simAnfoKg = simMetres * simChargeTarget;
  const chefsForCurrentPost = getChefsForCurrentPost();
  const aideMineurRanking = employees
    .filter((e: any) => e.fonction === 'AIDE_MINEUR' && e.status === 'actif')
    .map((e: any) => ({
      ...calculateAssistantMinerStats(e.matricule, allProductionDocs),
      name: `${e.prenom || ''} ${e.nom || ''}`.trim()
    }))
    .filter((s: any) => s.totalMetersAssisted > 0)
    .sort((a: any, b: any) => b.totalMetersAssisted - a.totalMetersAssisted)
    .slice(0, 5);
  const deblayageVolumeData = getDeblayageVolumeDaily();
  const bureEngineDailyTrend = getBureEngineDailyTrend();
  const extractionDailyTrend = getExtractionDailyTrend();

  const overviewAlerts: { type: 'critique' | 'attention'; text: string; source: DTTab }[] = [];

  if (overviewBilan.ecartsAExpliquer > 0) {
    overviewAlerts.push({
      type: 'attention',
      text: `${overviewBilan.ecartsAExpliquer} écart${overviewBilan.ecartsAExpliquer > 1 ? 's' : ''} de minage sans explication pour le ${formatDateFr(journalDate)}`,
      source: 'journal'
    });
  }

  if (suspectChantiers.length > 0) {
    suspectChantiers.forEach(c => {
      overviewAlerts.push({
        type: 'critique',
        text: `${c.chantierName} : déclaration suspecte détectée pour ${monthLabelFr(selectedMois)}`,
        source: 'attachements'
      });
    });
  }

  if (systematicAnomalies.length > 0) {
    systematicAnomalies.forEach(a => {
      overviewAlerts.push({
        type: 'critique',
        text: `${a.chantierName} : écart anormal sur ${a.consecutiveMonths} mois consécutifs — audit recommandé`,
        source: 'attachements'
      });
    });
  }

  // Jours passés planifiés mais sans registre scellé (comptés « prévu non réalisé » : 0 m réalisé).
  const missingRegisterDays = monthAlignedDays.filter(d => !d.prodDoc).map(d => d.prodDate);
  if (missingRegisterDays.length > 0) {
    const shown = missingRegisterDays.slice(0, 3).map(d => formatDateFr(d)).join(', ');
    overviewAlerts.push({
      type: 'attention',
      text: `${missingRegisterDays.length} jour${missingRegisterDays.length > 1 ? 's' : ''} planifié${missingRegisterDays.length > 1 ? 's' : ''} sans registre scellé : ${shown}${missingRegisterDays.length > 3 ? '…' : ''}`,
      source: 'journal'
    });
  }

  // Écart global plateforme / géomètre au-delà du seuil critique : sur-déclaration = critique, sous-déclaration = à vérifier.
  if (globalHasGeo && Math.abs(globalEcartPct) > SEUIL_SUSPECT && (globalEcartPct < 0 || suspectChantiers.length === 0)) {
    overviewAlerts.push({
      type: globalEcartPct > 0 ? 'critique' : 'attention',
      text: `Écart de ${globalEcartPct > 0 ? '+' : ''}${toFixedFr(globalEcartPct, 1)} % entre la plateforme et le géomètre pour ${monthLabelFr(selectedMois)} (${globalEcartPct > 0 ? 'sur' : 'sous'}-déclaration)`,
      source: 'attachements'
    });
  }

  if ((overviewExplosifs.ecartState === 'sur' || overviewExplosifs.ecartState === 'sous') && overviewExplosifs.ecartPct !== null) {
    overviewAlerts.push({
      type: 'attention',
      text: `ANFO ${monthLabelFr(explosifsMonth)} : ${overviewExplosifs.ecartState === 'sur' ? 'surconsommation' : 'sous-consommation'} de ${toFixedFr(Math.abs(overviewExplosifs.ecartPct), 1)} % par rapport au théorique (tolérance ± ${EXPLOSIFS_ECART_TOLERANCE_PCT} %)`,
      source: 'explosifs'
    });
  }

  const overviewStatusGlobal: 'nominal' | 'attention' | 'critique' =
    overviewAlerts.some(a => a.type === 'critique') ? 'critique'
    : overviewAlerts.length > 0 ? 'attention'
    : 'nominal';


  return (
    <div className="min-h-screen bg-white p-2.5 sm:p-4 md:p-6 max-w-full overflow-x-hidden">
      {/* Premium Hydromines Gold Banner with Banner excellence image */}
      <div 
        className="p-6 sm:p-8 rounded-3xl border border-amber-500/30 shadow-xl relative overflow-hidden flex flex-col md:flex-row items-center justify-between gap-6 mb-6 group"
        onMouseMove={handleBannerMouseMove}
        onMouseLeave={handleBannerMouseLeave}
      >
        {/* Banner Image Background (100% original, untouched) */}
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
          style={{ backgroundImage: `url(${bannerExcellenceImg})` }}
        />
        {/* Background Subtle Shimmer */}
        <div className="absolute inset-0 bg-gradient-to-r from-amber-500/5 via-transparent to-amber-500/5 animate-pulse pointer-events-none" />

        {/* High-End Vector Topographical Mine Grid Overlay */}
        <motion.div 
          className="absolute inset-0 z-0 opacity-[0.14] pointer-events-none select-none overflow-hidden"
          animate={{
            x: bannerMouse.x * -18,
            y: bannerMouse.y * -18,
          }}
          transition={{ type: 'spring', stiffness: 80, damping: 20 }}
        >
          <svg viewBox="0 0 1000 240" fill="none" className="w-full h-full object-cover">
            <defs>
              <linearGradient id="mineGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#b8860b" />
                <stop offset="50%" stopColor="#ffd700" />
                <stop offset="100%" stopColor="#b8860b" />
              </linearGradient>
            </defs>
            {/* Topographic mineral veins */}
            <motion.path 
              d="M-50,180 Q200,60 450,160 T950,100 T1100,190" 
              stroke="url(#mineGradient)" 
              strokeWidth="1.5"
              strokeDasharray="5, 8"
              animate={{ strokeDashoffset: [0, -50] }}
              transition={{ repeat: Infinity, ease: "linear", duration: 15 }}
            />
            <motion.path 
              d="M-50,130 Q250,200 500,80 T1050,140" 
              stroke="url(#mineGradient)" 
              strokeWidth="1"
              strokeDasharray="12, 12"
              animate={{ strokeDashoffset: [0, 60] }}
              transition={{ repeat: Infinity, ease: "linear", duration: 25 }}
            />
            <motion.path 
              d="M-50,70 Q300,-10 550,120 T1150,50" 
              stroke="url(#mineGradient)" 
              strokeWidth="0.75"
              opacity="0.6"
            />
            {/* Horizontal Grid Lines */}
            <line x1="0" y1="40" x2="1100" y2="40" stroke="#b8860b" strokeWidth="0.5" strokeDasharray="1, 15" opacity="0.3" />
            <line x1="0" y1="120" x2="1100" y2="120" stroke="#b8860b" strokeWidth="0.5" strokeDasharray="1, 15" opacity="0.3" />
            <line x1="0" y1="200" x2="1100" y2="200" stroke="#b8860b" strokeWidth="0.5" strokeDasharray="1, 15" opacity="0.3" />
            
            {/* Stylized Tunnel Junction markers */}
            <circle cx="200" cy="113" r="3" fill="#ffd700" className="animate-ping" style={{ animationDuration: '3s' }} />
            <circle cx="200" cy="113" r="2.5" fill="#b8860b" />
            
            <circle cx="725" cy="118" r="3" fill="#ffd700" className="animate-ping" style={{ animationDuration: '4s' }} />
            <circle cx="725" cy="118" r="2.5" fill="#b8860b" />

            <circle cx="482" cy="85" r="3" fill="#ffd700" className="animate-ping" style={{ animationDuration: '5s' }} />
            <circle cx="482" cy="85" r="2.5" fill="#b8860b" />
          </svg>
        </motion.div>
        
        <div className="flex items-center gap-5 z-10 text-center md:text-left flex-col md:flex-row">
          <motion.div 
            key={crownKey}
            title="Cliquez pour ré-assembler la couronne de la Haute Direction"
            onClick={() => setCrownKey(p => p + 1)}
            className="w-16 h-16 rounded-2xl bg-slate-950 flex items-center justify-center shadow-[0_4px_15px_rgba(184,134,11,0.2)] border border-[#b8860b]/40 cursor-pointer select-none shrink-0 relative overflow-hidden group/crown"
            animate={{
              rotate: [0, -2, 2, -2, 0],
              scale: [1, 1.02, 1],
            }}
            whileHover={{ scale: 1.05, borderColor: '#ffd700', boxShadow: '0 0 20px rgba(255,215,0,0.4)' }}
            whileTap={{ scale: 0.95 }}
            transition={{
              rotate: {
                repeat: Infinity,
                duration: 6,
                ease: "easeInOut"
              },
              scale: {
                repeat: Infinity,
                duration: 4,
                ease: "easeInOut"
              }
            }}
          >
            {/* White shadow/glow at the beginning, fades out completely at 4s */}
            <motion.div
              className="absolute inset-2 bg-white rounded-full filter blur-md pointer-events-none"
              initial={{ opacity: 0.95, scale: 1.1 }}
              animate={{
                opacity: 0,
                scale: 0.5,
              }}
              transition={{
                duration: 0.6,
                ease: [0.16, 1, 0.3, 1]
              }}
            />

            {/* Projection de lumière blanche sur le bord droit de sa carte (crown block card) */}
            <motion.div
              className="absolute top-0 right-0 h-full w-5 bg-gradient-to-l from-white/45 via-white/15 to-transparent pointer-events-none transform skew-x-[-15deg] origin-top-right z-20"
              animate={{
                opacity: [0.3, 0.85, 0.5, 0.85, 0.3],
              }}
              transition={{
                duration: 4.0,
                repeat: Infinity,
                ease: "easeInOut"
              }}
            />

            {/* Subtle rotating starfield or dust particles behind the crown */}
            <div className="absolute inset-0 bg-[radial-gradient(#ffd70012_1px,transparent_1px)] [background-size:8px_8px] opacity-60 pointer-events-none" />

            {/* Micro-sparkle light glint line */}
            <motion.div 
              className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full"
              style={{
                animation: 'shimmer-fast 3.5s infinite linear'
              }}
            />

            {/* High-End Vector Crown SVG with pure white luminous glow and no dark shadows */}
            <svg 
              viewBox="0 0 100 100" 
              fill="none" 
              className="w-12 h-12 z-10 drop-shadow-[0_0_12px_rgba(255,255,255,0.95)]"
            >
              <defs>
                <linearGradient id="crownGold" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ffd700" />
                  <stop offset="40%" stopColor="#ffb300" />
                  <stop offset="75%" stopColor="#b8860b" />
                  <stop offset="100%" stopColor="#ffd700" />
                </linearGradient>
                <linearGradient id="jewelAmber" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="35%" stopColor="#ffb300" />
                  <stop offset="100%" stopColor="#8b5a00" />
                </linearGradient>
              </defs>

              {/* 1. Base Band of the Crown - flies in from the bottom with rotation */}
              <motion.path
                d="M 22 66 C 22 64.5, 23.5 63, 25 63 h 50 C 76.5 63, 78 64.5, 78 66 v 4 C 78 71.5, 76.5 73, 75 73 H 25 C 23.5 73, 22 71.5, 22 70 Z"
                fill="url(#crownGold)"
                initial={{ opacity: 0, y: 55, x: -10, rotate: -25 }}
                animate={{ opacity: 1, y: 0, x: 0, rotate: 0 }}
                transition={{ duration: 0.45, delay: 0.03, ease: [0.16, 1, 0.3, 1] }}
              />

              {/* 2. Left Peak - flies in from left and rotates into place */}
              <motion.path
                d="M 24 63 L 33 34 L 42 52 L 35 63 Z"
                fill="url(#crownGold)"
                initial={{ opacity: 0, x: -35, y: -20, rotate: -45 }}
                animate={{ opacity: 1, x: 0, y: 0, rotate: 0 }}
                transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              />

              {/* 3. Right Peak - flies in from right and rotates into place */}
              <motion.path
                d="M 76 63 L 67 34 L 58 52 L 65 63 Z"
                fill="url(#crownGold)"
                initial={{ opacity: 0, x: 35, y: -20, rotate: 45 }}
                animate={{ opacity: 1, x: 0, y: 0, rotate: 0 }}
                transition={{ duration: 0.45, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
              />

              {/* 4. Middle Peak - scale up from center bottom of the crown */}
              <motion.path
                d="M 38 63 L 50 21 L 62 63 Z"
                fill="url(#crownGold)"
                initial={{ opacity: 0, y: -30, scaleY: 0.2 }}
                animate={{ opacity: 1, y: 0, scaleY: 1 }}
                transition={{ duration: 0.45, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
              />

              {/* 5. Left Peak Jewel - scales in after peaks land */}
              <motion.circle
                cx="33"
                cy="29"
                r="3.5"
                fill="url(#jewelAmber)"
                stroke="#ffd700"
                strokeWidth="0.5"
                initial={{ opacity: 0, scale: 0, y: -15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
              />

              {/* 6. Right Peak Jewel - scales in after peaks land */}
              <motion.circle
                cx="67"
                cy="29"
                r="3.5"
                fill="url(#jewelAmber)"
                stroke="#ffd700"
                strokeWidth="0.5"
                initial={{ opacity: 0, scale: 0, y: -15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.26, ease: [0.16, 1, 0.3, 1] }}
              />

              {/* 7. Middle Peak Jewel (Main Diamond) - drops majestically from above */}
              <motion.circle
                cx="50"
                cy="15"
                r="4.5"
                fill="url(#jewelAmber)"
                stroke="#ffd700"
                strokeWidth="0.5"
                initial={{ opacity: 0, y: -50, scale: 0 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.45, delay: 0.32, ease: [0.16, 1, 0.3, 1] }}
              />

              {/* 8. Base Embellishment Gems - appear with a sparkle shimmer */}
              <motion.circle
                cx="32"
                cy="68"
                r="1.8"
                fill="#ffffff"
                initial={{ opacity: 0, scale: 0 }}
                animate={{ opacity: [0, 0, 1], scale: [0, 0, 1] }}
                transition={{ duration: 0.4, delay: 0.38 }}
              />
              <motion.circle
                cx="50"
                cy="68"
                r="1.8"
                fill="#ffffff"
                initial={{ opacity: 0, scale: 0 }}
                animate={{ opacity: [0, 0, 1], scale: [0, 0, 1] }}
                transition={{ duration: 0.4, delay: 0.42 }}
              />
              <motion.circle
                cx="68"
                cy="68"
                r="1.8"
                fill="#ffffff"
                initial={{ opacity: 0, scale: 0 }}
                animate={{ opacity: [0, 0, 1], scale: [0, 0, 1] }}
                transition={{ duration: 0.4, delay: 0.46 }}
              />
            </svg>

            {/* Glowing gold border overlay after assembly completes */}
            <motion.div 
              className="absolute inset-0 border border-[#ffd700] rounded-2xl opacity-0 pointer-events-none"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0, 0.4, 0] }}
              transition={{ duration: 0.4, delay: 0.46 }}
            />
          </motion.div>
          <div className="text-center">
            <div className="subtle-glow-line w-24 mb-1.5 mx-auto opacity-80" />
            <h1 className="gold-title text-xl sm:text-2xl md:text-3xl font-black tracking-wider leading-none uppercase">
              ESPACE DIRECTEUR TECHNIQUE
            </h1>
            <div className="subtle-glow-line w-full mt-2 mb-2.5 mx-auto opacity-80" />
            <p className="text-[10px] sm:text-xs font-black uppercase text-slate-700 tracking-widest text-center">
              HYDROMINES • Direction technique
            </p>
          </div>
        </div>

        {/* Welcome Card & Bilan summary on the right side - representing the 25% Hydromines Touch */}
        <motion.div 
          className="bg-slate-50/95 backdrop-blur-xs border border-amber-500/25 rounded-2xl p-4 flex flex-col items-center justify-center text-center z-10 w-full md:w-56 shrink-0 shadow-sm"
          animate={{
            x: bannerMouse.x * 12,
            y: bannerMouse.y * 12,
          }}
          transition={{ type: 'spring', stiffness: 100, damping: 15 }}
        >
          <div className="text-[#b8860b] text-[9px] font-black uppercase tracking-widest">
            Session Haute Direction
          </div>
          <div className="text-slate-800 text-[12px] font-black uppercase flex items-center gap-1.5 mt-1.5">
            Directeur Technique
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          </div>
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-1">
            Directeur Technique
          </p>
        </motion.div>
      </div>

      {/* Tab Selector Buttons using Premium Gold & Amber accents with smooth sliding pill layout transitions */}
      <div className="flex justify-start sm:justify-center gap-2 mb-6 overflow-x-auto pb-2 scrollbar-thin px-1 w-full max-w-full">
        {tabs.map(tab => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`relative flex items-center gap-2 px-5 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest whitespace-nowrap transition-all duration-300 ease-out cursor-pointer select-none border ${
                isActive
                  ? 'border-transparent shadow-[0_2px_10px_rgba(184,134,11,0.15)]'
                  : 'bg-white border-[#b8860b]/15 shadow-[0_4px_12px_-2px_rgba(184,134,11,0.03),0_1px_2px_rgba(0,0,0,0.02)] hover:border-[#b8860b]/40 hover:shadow-[0_4px_15px_-1px_rgba(184,134,11,0.08)] hover:-translate-y-0.5'
              }`}
            >
              {isActive && (
                <motion.div
                  layoutId="activeDTTab"
                  className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#b8860b] to-[#ffd700] shadow-[0_2px_10px_rgba(184,134,11,0.2)]"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                />
              )}
              <tab.icon className={`w-3.5 h-3.5 shrink-0 z-10 transition-transform duration-300 ${isActive ? 'scale-110 text-slate-950' : 'text-slate-500'}`} />
              <span className={`z-10 transition-colors duration-300 ${isActive ? 'text-slate-950 font-black' : 'text-slate-600 hover:text-slate-900 font-semibold'}`}>
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>

      <div className="p-6">
        {activeTab === 'vue_ensemble' && (
          <div className={presentationMode ? 'fixed inset-0 z-[300] bg-white overflow-y-auto p-8 space-y-6' : 'space-y-6'}>

            {presentationMode && (
              <button
                onClick={() => setPresentationMode(false)}
                className="fixed top-4 right-4 z-[310] flex items-center gap-2 bg-[#141c2b] text-[#ffd700] px-4 py-2.5 rounded-xl text-[10px] font-bold uppercase tracking-wide hover:bg-[#1c2740] transition-colors shadow-lg"
              >
                Quitter le mode présentation
              </button>
            )}

            {/* PANNEAU DE BIENVENUE */}
            <div className="mb-8 flex flex-col sm:flex-row sm:items-start justify-between gap-4 animate-in fade-in slide-in-from-top-2 duration-500">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#b8860b] mb-1">
                  {new Date(serverNow()).getHours() < 12 ? 'Bonjour' : new Date(serverNow()).getHours() < 18 ? 'Bon après-midi' : 'Bonsoir'}
                </p>
                <h2 className="text-2xl font-black text-slate-900 tracking-tight">
                  {profile?.name || 'Directeur Technique'}
                </h2>
                <p className="text-[11px] font-semibold text-slate-400 mt-1 capitalize">
                  {new Date(serverNow()).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                </p>
              </div>
              {!presentationMode && (
                <button
                  onClick={() => setPresentationMode(true)}
                  className="flex-shrink-0 flex items-center gap-2 bg-[#141c2b] text-[#ffd700] px-4 py-2.5 rounded-xl text-[10px] font-bold uppercase tracking-wide hover:bg-[#1c2740] transition-colors"
                >
                  Mode Présentation
                </button>
              )}
            </div>

            {heroSynthesis.totalPlan > 0 && (
              <div className="mb-6 flex items-center gap-2">
                <span className="text-[15px] font-medium text-slate-700">
                  Production à <span className="font-black text-[#b8860b]">{rateLabel(heroSynthesis.pct)}</span> du prévu sur {monthLabelFr(selectedMois)}
                  {heroSynthesis.bestSector && heroSynthesis.bestSector.contribution > 0 && (
                    <> — <span className="font-black text-[#00A0E3]">{heroSynthesis.bestSector.name}</span> en tête avec <span className="font-black text-[#00A0E3]">{toFixedFr(heroSynthesis.bestSector.contribution, 0)}%</span> de la production</>
                  )}
                </span>
              </div>
            )}

            {/* STATUS GLOBAL — 3 niveaux : nominal (vert) / attention (ambre) / critique (rouge) */}
            {(() => {
              const sc = overviewStatusGlobal === 'nominal'
                ? STATUS_COLORS.nominal
                : overviewStatusGlobal === 'attention'
                ? STATUS_COLORS.attention
                : STATUS_COLORS.critique;
              const critCount = overviewAlerts.filter(a => a.type === 'critique').length;
              const label = overviewStatusGlobal === 'nominal'
                ? 'Tout est nominal'
                : overviewStatusGlobal === 'critique'
                ? `${critCount} alerte${critCount > 1 ? 's' : ''} critique${critCount > 1 ? 's' : ''}${overviewAlerts.length > critCount ? ` + ${overviewAlerts.length - critCount} à surveiller` : ''}`
                : `${overviewAlerts.length} point${overviewAlerts.length > 1 ? 's' : ''} d'attention`;
              return (
                <div className={`mb-8 rounded-2xl border p-5 flex items-center justify-between
                  animate-in fade-in slide-in-from-top-2 duration-500 delay-75
                  ${sc.bg} ${sc.border}`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`w-2.5 h-2.5 rounded-full ${sc.dot} ${overviewStatusGlobal === 'critique' ? 'animate-pulse' : ''}`} />
                    <span className={`text-[13px] font-black uppercase tracking-wider ${sc.text}`}>
                      {label}
                    </span>
                  </div>
                  <div className="h-1 w-16 rounded-full bg-gradient-to-r from-[#00A0E3] via-[#ffd700] to-[#8B0000] opacity-70" />
                </div>
              );
            })()}

            {/* CARTE VIVANTE DES 3 SECTEURS */}
            <div className="bg-white border border-[#b8860b]/20 rounded-2xl p-5 mb-8">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Santé des secteurs — atteinte du plan · {formatDateFr(journalDate)}</p>
              {!overviewBilan.sealed && (
                <p className="text-[10px] font-semibold text-slate-400 mb-3">
                  Registre de cette journée non scellé : aucun taux n'est calculé. Choisissez un autre jour dans le Journal de la Mine.
                </p>
              )}
              <svg viewBox="0 0 340 220" className="w-full max-w-sm mx-auto">
                <defs>
                  <radialGradient id="gemRuby" cx="35%" cy="30%" r="75%">
                    <stop offset="0%" stopColor="#e8626a" />
                    <stop offset="55%" stopColor="#a83232" />
                    <stop offset="100%" stopColor="#6e1a1a" />
                  </radialGradient>
                  <radialGradient id="gemSapphire" cx="35%" cy="30%" r="75%">
                    <stop offset="0%" stopColor="#7fd4f7" />
                    <stop offset="55%" stopColor="#1a8fd1" />
                    <stop offset="100%" stopColor="#0a5f96" />
                  </radialGradient>
                  <radialGradient id="gemSilver" cx="35%" cy="30%" r="75%">
                    <stop offset="0%" stopColor="#f1f4f7" />
                    <stop offset="55%" stopColor="#aab4c0" />
                    <stop offset="100%" stopColor="#727d8a" />
                  </radialGradient>
                  <radialGradient id="gemGold" cx="35%" cy="30%" r="75%">
                    <stop offset="0%" stopColor="#fff3c4" />
                    <stop offset="45%" stopColor="#f0c34a" />
                    <stop offset="100%" stopColor="#a8790f" />
                  </radialGradient>
                  <filter id="goldGlow" x="-80%" y="-80%" width="260%" height="260%">
                    <feGaussianBlur stdDeviation="9" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                {overviewSectorHealth.map((s, i) => {
                  const gem = SECTOR_GEMS[s.name] || SECTOR_GEMS['Imiter 1'];
                  const positions = [
                    { cx: 80, cy: 70, rx: 66, ry: 52, labelY: 66, valY: 84 },
                    { cx: 80, cy: 160, rx: 66, ry: 52, labelY: 156, valY: 174 },
                    { cx: 235, cy: 115, rx: 95, ry: 90, labelY: 45, valY: null },
                  ][i];
                  return (
                    <g key={s.name} onClick={() => setExpandedSector(expandedSector === s.name ? null : s.name)} className="cursor-pointer">
                      <ellipse cx={positions.cx} cy={positions.cy} rx={positions.rx} ry={positions.ry}
                        fill={gem.gradient} stroke={gem.stroke} strokeWidth="1" />
                      <text x={positions.cx} y={positions.labelY} textAnchor="middle"
                        style={{ fontSize: '13px', fontWeight: 500, fill: gem.text }}>
                        {s.name}
                      </text>
                      {positions.valY && (
                        <text x={positions.cx} y={positions.valY} textAnchor="middle"
                          style={{ fontSize: '11px', fill: gem.text }}>
                          {rateLabel(s.pct)}
                        </text>
                      )}
                    </g>
                  );
                })}

                {(() => {
                  const bure = overviewSectorHealth.find(s => s.name === 'Imiter Est');
                  if (!bure) return null;
                  return (
                    <g onClick={() => setExpandedSector(expandedSector === 'Imiter Est' ? null : 'Imiter Est')} className="cursor-pointer">
                      <g filter="url(#goldGlow)">
                        <circle cx="245" cy="140" r="42" fill="url(#gemGold)" stroke="#7a5809" strokeWidth="1" />
                      </g>
                      <text x="245" y="136" textAnchor="middle" style={{ fontSize: '11px', fontWeight: 500, fill: '#4a3406' }}>Bure</text>
                      <text x="245" y="150" textAnchor="middle" style={{ fontSize: '9px', fill: '#4a3406' }}>{rateLabel(bure.pct)}</text>
                    </g>
                  );
                })()}
              </svg>

              {/* LÉGENDE COMPACTE — lecture exacte des chiffres, un secteur par ligne */}
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2">
                {overviewSectorHealth.map((s) => {
                  const scl = STATUS_COLORS[s.status];
                  return (
                    <button
                      key={s.name}
                      onClick={() => setExpandedSector(expandedSector === s.name ? null : s.name)}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-all hover:-translate-y-0.5 ${expandedSector === s.name ? 'ring-1 ring-[#b8860b]/40' : ''} ${scl.bg} ${scl.border}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${scl.dot}`} />
                        <span className="text-[11px] font-black text-slate-700 truncate">{s.name === 'Imiter Est' ? 'Imiter Est (Bure)' : s.name}</span>
                      </div>
                      <div className="flex items-baseline gap-1 shrink-0">
                        <span className={`text-[13px] font-black ${scl.text}`}>{rateLabel(s.pct)}</span>
                        <span className="text-[9px] font-semibold text-slate-400">· {toFixedFr(s.contribution, 0)}% prod</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {expandedSector && (() => {
                const sector = overviewSectorHealth.find(s => s.name === expandedSector);
                if (!sector) return null;
                return (
                  <div className="mt-4 pt-4 border-t border-slate-100 animate-in fade-in slide-in-from-top-1 duration-300">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-[12px] font-black text-slate-800">{sector.name}</span>
                      <span className="text-[11px] font-bold text-[#b8860b]">{toFixedFr(sector.contribution, 0)}% de la production totale</span>
                    </div>
                    {sector.chantierBreakdown.length === 0 ? (
                      <p className="text-[11px] text-slate-400">Aucun mètre réalisé enregistré pour cette journée.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {sector.chantierBreakdown.map((c: any) => (
                          <div key={c.chantier} className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-600">{c.chantier}</span>
                            <span className="font-bold text-slate-800">{toFixedFr(c.meterage, 1)} m</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* CARTE GONFLAGE — détection des sur-déclarations (valeur n°1 du cockpit) */}
            {(() => {
              // Les métrages géomètres ne sont signés et saisis QU'À LA FIN DU MOIS. Le gonflage ne se
              // calcule donc QUE sur les chantiers dont le géomètre a réellement saisi (reel > 0).
              // Tant qu'aucun chantier n'a de score géomètre, on affiche « En attente » — AUCUNE alerte.
              const chantiers = currentAttachement?.chantiers || [];
              const chantiersGeometre = chantiers.filter((c: any) => hasGeometreData(c.metrageGeometre));
              let gonflageTotal = 0;
              let nbChefs = 0;
              let pireChantier: { nom: string; metres: number } | null = null;
              chantiersGeometre.forEach((c: any) => {
                const declare = productionByChantier[c.chantierId] || 0;
                const reel = Number(c.metrageGeometre) || 0;
                const g = declare - reel;
                if (g > 0 && isGonflageSuspect(c.metrageGeometre, declare)) {
                  gonflageTotal += g;
                  nbChefs++;
                  if (!pireChantier || g > pireChantier.metres) pireChantier = { nom: c.chantierName, metres: g };
                }
              });
              // 3 états : 'attente' (pas encore de scores géomètres), 'alerte' (gonflage détecté), 'conforme'.
              const etat: 'attente' | 'alerte' | 'conforme' =
                chantiersGeometre.length === 0 ? 'attente'
                : nbChefs > 0 ? 'alerte'
                : 'conforme';
              const styleCarte =
                etat === 'alerte' ? 'bg-[#8B0000]/5 border-[#8B0000]/30 hover:border-[#8B0000]/50'
                : etat === 'conforme' ? 'bg-emerald-50/40 border-emerald-200 hover:border-emerald-300'
                : 'bg-slate-50 border-slate-200 hover:border-slate-300';
              return (
                <button
                  onClick={() => setActiveTab('attachements')}
                  className={`w-full text-left mb-4 rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all cursor-pointer hover:-translate-y-0.5 ${styleCarte}`}
                >
                  <div className="flex items-center gap-4">
                    <div className={`w-11 h-11 rounded-2xl flex items-center justify-center text-xl ${
                      etat === 'alerte' ? 'bg-[#8B0000]/10' : etat === 'conforme' ? 'bg-emerald-100' : 'bg-slate-200'
                    }`}>
                      {etat === 'alerte' ? <AlertTriangle className="w-5 h-5 text-[#8B0000]" /> : etat === 'conforme' ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <Ruler className="w-5 h-5 text-slate-500" />}
                    </div>
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                        Détection de gonflage — {monthLabelFr(selectedMois)}
                      </p>
                      {etat === 'attente' ? (
                        <p className="text-sm font-bold text-slate-500 mt-0.5">
                          En attente des métrages géomètres (signés en fin de mois)
                        </p>
                      ) : etat === 'alerte' ? (
                        <p className="text-lg font-black text-[#8B0000] mt-0.5">
                          {toFixedFr(gonflageTotal, 1)} m sur-déclarés · {nbChefs} chantier{nbChefs > 1 ? 's' : ''} suspect{nbChefs > 1 ? 's' : ''}
                        </p>
                      ) : (
                        <p className="text-lg font-black text-emerald-700 mt-0.5">Aucun gonflage significatif détecté</p>
                      )}
                      {etat === 'alerte' && pireChantier && (
                        <p className="text-[10px] font-semibold text-slate-500 mt-0.5">
                          Pire écart : <span className="font-black text-[#8B0000]">{(pireChantier as { nom: string; metres: number }).nom}</span> (+{toFixedFr((pireChantier as { nom: string; metres: number }).metres, 1)} m)
                        </p>
                      )}
                    </div>
                  </div>
                  <span className={`text-[10px] font-black uppercase tracking-wider px-3 py-1.5 rounded-xl shrink-0 ${
                    etat === 'alerte' ? 'bg-[#8B0000] text-white' : etat === 'conforme' ? 'bg-emerald-600 text-white' : 'bg-slate-400 text-white'
                  }`}>
                    Voir le détail →
                  </span>
                </button>
              );
            })()}

            {/* GRILLE DES 4 KPI CARDS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-8">
              {(() => {
                // Taux du jour : seulement si le registre est scellé ET qu'un plan existe (jamais de faux 0 % / 100 %).
                const mRate = overviewBilan.sealed ? rateOf(overviewBilan.totalReel, overviewBilan.totalPlan) : null;
                const wRate = overviewBilan.sealed ? rateOf(overviewBilan.totalWagonsReel, overviewBilan.totalWagonsPlan) : null;
                // Fiabilité : 100 % − |écart plateforme / géomètre| ; couleur selon les seuils géomètre (≤ 10 % fiable, ≤ 15 % attention).
                const fiabPct = globalHasGeo ? Math.max(0, 100 - Math.abs(globalEcartPct)) : null;
                const fiabTone = !globalHasGeo ? 'none' : Math.abs(globalEcartPct) <= SEUIL_FIABLE_MAX ? 'ok' : Math.abs(globalEcartPct) <= SEUIL_SUSPECT ? 'warn' : 'bad';
                // ANFO : on compare au théorique du calcul technique ; trop OU pas assez n'est pas « bon ».
                const anfoPct = overviewExplosifs.theorique > 0 ? (overviewExplosifs.knownAnfo / overviewExplosifs.theorique) * 100 : null;
                const anfoTone = overviewExplosifs.ecartState === 'normal' ? 'ok' : overviewExplosifs.ecartState === 'sur' ? 'bad' : overviewExplosifs.ecartState === 'sous' ? 'warn' : 'none';
                const kpis: { label: string; value: string; unit: string; pct: number | null; tone: string; icon: string; targetTab: DTTab; note?: string }[] = [
                  {
                    label: `Métrage — ${formatDateFr(journalDate)}`,
                    value: toFixedFr(overviewBilan.totalReel, 1),
                    unit: `/ ${toFixedFr(overviewBilan.totalPlan, 1)} m`,
                    pct: mRate, tone: rateTone(mRate),
                    icon: 'pickaxe', targetTab: 'journal',
                    note: overviewBilan.sealed ? undefined : 'Registre non scellé'
                  },
                  {
                    label: `Wagons — ${formatDateFr(journalDate)}`,
                    value: `${overviewBilan.totalWagonsReel}`,
                    unit: `/ ${overviewBilan.totalWagonsPlan} wagons`,
                    pct: wRate, tone: rateTone(wRate),
                    icon: 'wagon', targetTab: 'journal',
                    note: overviewBilan.sealed ? undefined : 'Registre non scellé'
                  },
                  {
                    label: `Fiabilité — ${monthLabelFr(selectedMois)}`,
                    value: fiabPct === null ? '—' : `${toFixedFr(fiabPct, 0)}%`,
                    unit: !currentAttachement ? 'Non saisi' : globalHasGeo ? globalFiab.label : 'En attente du géomètre',
                    pct: fiabPct, tone: fiabTone,
                    icon: 'ruler', targetTab: 'attachements'
                  },
                  {
                    label: `ANFO — ${monthLabelFr(explosifsMonth)}`,
                    value: fmtNum(overviewExplosifs.knownAnfo, 0),
                    unit: overviewExplosifs.theorique > 0 ? `/ ${fmtNum(overviewExplosifs.theorique, 0)} kg théorique` : 'kg (théorique indisponible)',
                    pct: anfoPct, tone: anfoTone,
                    icon: 'bomb', targetTab: 'explosifs',
                    note: overviewExplosifs.unknownRounds > 0 ? `${overviewExplosifs.unknownRounds} volée${overviewExplosifs.unknownRounds > 1 ? 's' : ''} sans gabarit connu exclue${overviewExplosifs.unknownRounds > 1 ? 's' : ''}` : undefined
                  },
                ];
                const BADGE: Record<string, string> = { ok: 'bg-emerald-50 text-emerald-700', warn: 'bg-amber-50 text-amber-700', bad: 'bg-rose-50 text-rose-700', none: 'bg-slate-100 text-slate-500' };
                const BAR: Record<string, string> = { ok: 'from-[#b8860b] to-[#ffd700]', warn: 'from-amber-500 to-amber-300', bad: 'from-rose-500 to-rose-400', none: 'from-slate-300 to-slate-200' };
                return kpis.map((kpi, i) => (
                  <button
                    key={kpi.label}
                    onClick={() => setActiveTab(kpi.targetTab)}
                    style={{ animationDelay: `${150 + i * 60}ms` }}
                    className="text-left w-full cursor-pointer select-none animate-in fade-in slide-in-from-bottom-2 duration-500 fill-mode-both
                      bg-white border border-[#b8860b]/20 rounded-2xl p-5
                      shadow-[0_2px_8px_rgba(184,134,11,0.03),0_1px_2px_rgba(0,0,0,0.02)]
                      hover:shadow-[0_4px_24px_rgba(184,134,11,0.12),0_2px_6px_rgba(184,134,11,0.06)]
                      hover:border-[#ffd700] hover:-translate-y-0.5 transition-all duration-300 ease-out"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <div className="w-8 h-8 flex items-center justify-center rounded-xl bg-slate-50 border border-slate-100">
                        {renderKPIIcon(kpi.icon)}
                      </div>
                      {kpi.pct !== null && (
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full font-mono ${BADGE[kpi.tone]}`}>
                          {toFixedFr(kpi.pct, 0)}%
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">
                      {kpi.label}
                    </p>
                    <p className="text-2xl font-black text-slate-900 tracking-tight">
                      {kpi.value}
                      <span className="text-[11px] font-bold text-slate-400 ml-1.5">{kpi.unit}</span>
                    </p>
                    {kpi.note && <p className="text-[10px] font-semibold text-slate-400 mt-1">{kpi.note}</p>}

                    {/* Micro gold-accent progress bar */}
                    {kpi.pct !== null && (
                      <div className="w-full h-1 bg-slate-100 rounded-full mt-3 overflow-hidden relative">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.min(100, kpi.pct)}%` }}
                          transition={{ duration: 1.2, ease: "easeOut", delay: 0.2 }}
                          className={`h-full rounded-full bg-gradient-to-r ${BAR[kpi.tone]}`}
                        />
                      </div>
                    )}
                  </button>
                ));
              })()}
            </div>

            {/* FOCUS BURE IMITER EST */}
            <div className="bg-[#f4f5f7] border border-[#dcdfe4] rounded-2xl p-6 mb-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-black uppercase tracking-wide text-slate-800">Focus Bure Imiter Est</span>
                  <span className="text-[10px] text-slate-400 font-semibold">(2 engins — ST2G 1 / ST2G 3)</span>
                </div>
                <div className="flex gap-1 bg-slate-100 rounded-lg p-1">
                  {(['jour', 'semaine', 'mois'] as const).map(p => (
                    <button
                      key={p}
                      onClick={() => setBureFocusPeriod(p)}
                      className={`text-[10px] font-bold px-3 py-1.5 rounded-md transition-colors ${
                        bureFocusPeriod === p ? 'bg-[#141c2b] text-[#ffd700]' : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      {p === 'jour' ? 'Dernier jour scellé' : p === 'semaine' ? '7 derniers jours' : 'Mois en cours'}
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-[11px] text-slate-400 mb-4">
                Métrage arraché — chantiers du Bure Imiter Est ({formatDateFr(bureFocusData.start)}{bureFocusData.start !== bureFocusData.end ? ` → ${formatDateFr(bureFocusData.end)}` : ''}) — <span className="font-bold text-slate-700">{toFixedFr(bureFocusData.meterage, 1)} m</span>
              </p>

              <div className="overflow-x-auto scrollbar-thin overscroll-x-contain">
                <table className="w-full text-[12px] mb-4 min-w-[280px]">
                <thead>
                  <tr>
                    <td className="pb-2 text-[10px] uppercase tracking-wide text-slate-400 border-b border-[#b8860b]/20">Engin</td>
                    <td className="pb-2 text-[10px] uppercase tracking-wide text-slate-400 border-b border-[#b8860b]/20 text-right">Godets déblayés</td>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(bureFocusData.engineGodets).map(([eng, godets]) => (
                    <tr key={eng}>
                      <td className="py-1.5 text-slate-700">{eng}</td>
                      <td className="py-1.5 text-right text-slate-700 font-semibold">{godets}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>

              {Object.keys(bureFocusData.otherEngineGodets).length > 0 && (
                <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-4">
                  Godets saisis au Bure sur un autre engin que ST2G 1 / ST2G 3 :{' '}
                  {Object.entries(bureFocusData.otherEngineGodets).map(([e, g]) => `${e} (${g} godets)`).join(', ')}.
                  {' '}Vérifier la saisie des registres concernés.
                </p>
              )}

              <div className="flex items-center justify-between bg-slate-50 rounded-xl px-4 py-3 mb-6">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Extraction (équipe dédiée)</span>
                <span className="text-[13px] font-black text-slate-800">
                  {bureFocusData.wagonsActual} <span className="text-slate-400 font-normal">/ {bureFocusData.wagonsTarget} wagons</span>
                </span>
              </div>

              <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-400 mb-2">
                Déblayage journalier — ST2G 1 / ST2G 3 ({monthLabelFr(selectedMois)}, godets)
              </p>
              <ResponsiveContainer width="100%" height={180}>
                <LineChart data={bureEngineDailyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1eee5" />
                  <XAxis dataKey="date" tick={{ fontSize: 9 }} />
                  <YAxis tick={{ fontSize: 9 }} unit=" godets" />
                  <Tooltip formatter={chartTooltipFormatter} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Line type="monotone" dataKey="ST2G 1" stroke="#00A0E3" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="ST2G 3" stroke="#b8860b" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>

              <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-400 mb-2 mt-6">
                Volume déblayé (m³) — {monthLabelFr(selectedMois)}
              </p>
              <ResponsiveContainer width="100%" height={160}>
                <LineChart data={deblayageVolumeData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1eee5" />
                  <XAxis dataKey="date" tick={{ fontSize: 9 }} />
                  <YAxis tick={{ fontSize: 9 }} unit=" m³" />
                  <Tooltip formatter={(v: number) => [`${fmtNum(v, 1)} m³`, 'Volume']} />
                  <Line type="monotone" dataKey="volume" stroke="#8B0000" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>

              <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-400 mb-2 mt-6">
                Extraction journalière — wagons ({monthLabelFr(selectedMois)})
              </p>
              <ResponsiveContainer width="100%" height={160}>
                <LineChart data={extractionDailyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1eee5" />
                  <XAxis dataKey="date" tick={{ fontSize: 9 }} />
                  <YAxis tick={{ fontSize: 9 }} unit=" wagons" />
                  <Tooltip formatter={chartTooltipFormatter} />
                  <Line type="monotone" dataKey="wagons" stroke="#141c2b" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* COMPARATIF MENSUEL */}
            <div className="bg-[#fdfaf2] border border-[#e8dfc0] rounded-2xl p-6 mb-8">
              <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement du comparatif...</div>}>
                <HistoryTrends
                  allProductionDocs={allProductionDocs}
                  allPlanningSheets={allPlanningSheets}
                  chantiers={allChantiers}
                  advances={advances}
                />
              </Suspense>
            </div>

            {/* COGNITIVE LAYER — PATTERNS VOLÉES RATÉES */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
              <div className="lg:col-span-2 bg-[#eef7fc] border border-[#c9e4f2] rounded-2xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <p className="text-[11px] font-black uppercase tracking-[0.15em] text-slate-400">
                    Patterns volées ratées — {monthLabelFr(selectedMois)}
                  </p>
                  <div className="flex gap-1 bg-slate-100 rounded-lg p-1">
                    {(['mineurs', 'chefs', 'aides'] as const).map(r => (
                      <button
                        key={r}
                        onClick={() => { setPatternRole(r); setExpandedPerson(null); }}
                        className={`text-[10px] font-bold px-3 py-1.5 rounded-md transition-colors ${
                          patternRole === r ? 'bg-[#141c2b] text-[#ffd700]' : 'text-slate-500 hover:text-slate-700'
                        }`}
                      >
                        {r === 'mineurs' ? 'Mineurs' : r === 'chefs' ? 'Chefs de poste' : 'Aide-mineurs'}
                      </button>
                    ))}
                  </div>
                </div>

                {(() => {
                  // On n'affiche que les personnes ayant au moins une volée ratée ; le niveau de pattern
                  // (récurrent / à surveiller / ponctuel) est calculé par getVoleeRateePatterns.
                  const list = voleeRateePatterns[patternRole].filter((p: any) => p.count > 0);
                  if (list.length === 0) {
                    return <p className="text-[11px] text-slate-400">Aucune volée ratée ce mois pour cette catégorie.</p>;
                  }
                  const niveauMeta: Record<string, { label: string; cls: string; dot: string }> = {
                    recurrent:  { label: 'Pattern récurrent', cls: 'bg-[#8B0000]/10 text-[#8B0000] border-[#8B0000]/30', dot: 'bg-[#8B0000]' },
                    surveiller: { label: 'À surveiller',       cls: 'bg-[#b8860b]/10 text-[#b8860b] border-[#b8860b]/30', dot: 'bg-[#ffd700]' },
                    ponctuel:   { label: 'Ponctuel',           cls: 'bg-slate-100 text-slate-500 border-slate-200',       dot: 'bg-slate-400' },
                  };
                  return (
                    <div className="space-y-1.5">
                      {list.map((p: any) => {
                        const meta = niveauMeta[p.niveau] || niveauMeta.ponctuel;
                        return (
                          <div key={p.name} className={`border rounded-xl overflow-hidden ${p.niveau === 'recurrent' ? 'border-[#8B0000]/30' : 'border-slate-100'}`}>
                            <button
                              onClick={() => setExpandedPerson(expandedPerson === p.name ? null : p.name)}
                              className="w-full flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-slate-50 transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dot}`} />
                                <span className="text-[12px] font-bold text-slate-700 truncate">{p.name}</span>
                                <span className={`shrink-0 px-2 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wider ${meta.cls}`}>
                                  {meta.label}
                                </span>
                              </div>
                              <span className="text-[11px] font-black text-slate-600 shrink-0 text-right">
                                {p.count}/{p.total} ratée{p.count > 1 ? 's' : ''}
                                <span className="block text-[9px] font-semibold text-slate-400">
                                  {toFixedFr(p.tauxEchec, 0)}% d'échec · {p.joursDistincts} jour{p.joursDistincts > 1 ? 's' : ''}
                                </span>
                              </span>
                            </button>
                            {expandedPerson === p.name && (
                              <div className="bg-slate-50 px-3 py-2 space-y-1 border-t border-slate-100">
                                {p.details.map((d: any, i: number) => (
                                  <div key={i} className="text-[10px] text-slate-500 flex justify-between">
                                    <span>{d.date.slice(5).split('-').reverse().join('/')} · {d.chantier} · {d.poste}</span>
                                    <span className="text-slate-400">Chef : {d.chef}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
              <div className="bg-[#eef7fc] border border-[#c9e4f2] rounded-2xl p-5">
                <p className="text-[11px] font-black uppercase tracking-[0.15em] text-slate-400 mb-3">
                  Causes des écarts de minage — {monthLabelFr(selectedMois)}
                </p>
                {globalCausesData.length === 0 ? (
                  <p className="text-[11px] text-slate-400">Aucune explication saisie ce mois.</p>
                ) : (
                  <div className="space-y-2.5">
                    {globalCausesData.map((c: any) => (
                      <div key={c.name} className="flex items-center justify-between text-[12px]">
                        <span className="font-bold text-slate-700 truncate pr-2">{c.name}</span>
                        <span className="text-slate-500 whitespace-nowrap">{c.value} fois · {c.lastDate?.slice(5).split('-').reverse().join('/')}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* AUDIT D'ENGAGEMENT — BASÉ SUR LES ACTIONS RÉELLES */}
            <div className="bg-[#eef7fc] border border-[#c9e4f2] rounded-2xl p-6 mb-8">
              <p className="text-[11px] font-black uppercase tracking-[0.15em] text-slate-400 mb-1">
                Engagement réel — {monthLabelFr(selectedMois)}
              </p>
              <p className="text-[10px] text-slate-400 mb-4">
                Basé sur les actions enregistrées dans la plateforme (saisies, validations, clôtures, suppressions).
              </p>
              {userEngagement.length === 0 ? (
                <p className="text-[11px] text-slate-400">Aucune action enregistrée ce mois.</p>
              ) : (
                <div className="space-y-2">
                  {userEngagement.map((u: any) => (
                    <div key={u.user} className="flex items-center justify-between border border-slate-100 rounded-xl px-4 py-2.5">
                      <div>
                        <p className="text-[12px] font-bold text-slate-700">{u.user}</p>
                        <p className="text-[10px] text-slate-400">
                          Dernière action : {u.lastAction}
                          {u.lastTimestamp && !isNaN(new Date(u.lastTimestamp).getTime())
                            ? ` · ${new Date(u.lastTimestamp).toLocaleDateString('fr-FR')} à ${new Date(u.lastTimestamp).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
                            : ''}
                        </p>
                      </div>
                      <span className={`text-[13px] font-black ${u.count >= 10 ? 'text-[#00A0E3]' : u.count >= 3 ? 'text-[#b8860b]' : 'text-slate-400'}`}>
                        {u.count} action{u.count > 1 ? 's' : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* PÉRIODE DES COMPARAISONS (secteurs + classements) */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4 bg-white border border-slate-200 rounded-2xl px-5 py-3">
              <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-500">
                Comparaisons ci-dessous · {compareScope === 'month' ? `cumul de ${monthLabelFr(selectedMois)} (période de clôture)` : `journée du ${formatDateFr(journalDate)}`}
              </p>
              <div className="flex gap-1 bg-slate-100 rounded-lg p-1">
                {([['month', 'Mois de clôture'], ['day', 'Journée du Journal']] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCompareScope(key)}
                    className={`text-[10px] font-bold px-3 py-1.5 rounded-md transition-colors ${
                      compareScope === key ? 'bg-[#141c2b] text-[#ffd700]' : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* EXPLOSIFS — COMPARAISON SECTEURS */}
            <div className="bg-[#fdfaf2] border border-[#e8dfc0] rounded-2xl p-6 mb-8">
              <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement...</div>}>
                <SectorsCompare
                  allProductionDocs={allProductionDocs}
                  allPlanningSheets={allPlanningSheets}
                  chantiers={allChantiers}
                  employees={employees}
                  reportType={compareScope}
                  filterDate={journalDate}
                  filterMonth={selectedMois}
                  alignedDays={compareAlignedDays}
                  advances={advances}
                />
              </Suspense>
            </div>

            {/* RH — CLASSEMENTS */}
            <div className="bg-[#eef7fc] border border-[#c9e4f2] rounded-2xl p-6 mb-8">
              <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement...</div>}>
                <GlobalRankings
                  allProductionDocs={allProductionDocs}
                  allPlanningSheets={allPlanningSheets}
                  chantiers={allChantiers}
                  employees={employees}
                  engines={engines}
                  reportType={compareScope}
                  filterDate={journalDate}
                  filterMonth={selectedMois}
                  alignedDays={compareAlignedDays}
                  advances={advances}
                />
              </Suspense>

              <div className="mt-6 pt-6 border-t border-slate-100">
                <p className="text-[11px] font-black uppercase tracking-[0.15em] text-slate-400 mb-3">Top 5 — Aide Mineur</p>
                {aideMineurRanking.length === 0 ? (
                  <p className="text-[11px] text-slate-400">Aucune donnée pour le moment.</p>
                ) : (
                  <div className="space-y-2">
                    {aideMineurRanking.map((a: any, i: number) => (
                      <div key={a.matricule} className="flex items-center justify-between bg-slate-50 rounded-lg px-3 py-2">
                        <span className="text-[12px] font-bold text-slate-700">#{i + 1} {a.name}</span>
                        <span className="text-[11px] text-slate-500">{toFixedFr(a.totalMetersAssisted, 1)} m · {a.roundsAssisted} volées</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* CENTRE D'ALERTES SMART */}
            <div className="bg-white border border-slate-200/80 rounded-2xl p-6 mb-8">
              <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement...</div>}>
                <SmartAlertsCenter
                  allProductionDocs={allProductionDocs}
                  allPlanningSheets={allPlanningSheets}
                  chantiers={allChantiers}
                  employees={employees}
                  engines={engines}
                  smartExecutiveAlerts={dtAlerts}
                  scopeLabel={alertScope === 'all' ? "Tout l'historique" : `${monthLabelFr(selectedMois)} (période de clôture)`}
                  scopeControl={
                    <div className="inline-flex rounded-lg bg-slate-800 p-0.5">
                      {([['month', 'Mois de clôture'], ['all', "Tout l'historique"]] as const).map(([val, label]) => (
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
                  }
                />
              </Suspense>
            </div>

            {/* TWO-COLUMN GRID FOR PREMIUM INFORMATION & DIRECTEUR ENGAGEMENT */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              
              {/* LEFT COLUMN: Alerts, Quick Access */}
              <div className="lg:col-span-7 space-y-6">
                {/* ALERTES */}
                <div className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-300 fill-mode-both">
                  <p className="text-[11px] font-black uppercase tracking-[0.15em] text-slate-400 mb-3">
                    Ce qui mérite votre attention {overviewAlerts.length > 0 && `(${overviewAlerts.length})`}
                  </p>
                  {overviewAlerts.length === 0 ? (
                    <div className="bg-white border border-slate-200/80 rounded-2xl p-6 text-center
                      shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                      <p className="text-emerald-600 font-black text-[12px] uppercase tracking-wider">
                        Aucune alerte — tout est nominal
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {overviewAlerts.map((a, i) => (
                        <button
                          key={i}
                          onClick={() => setActiveTab(a.source)}
                          className={`w-full text-left bg-white border rounded-xl px-4 py-3 flex items-center
                            justify-between group transition-all duration-200
                            shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.06)]
                            ${a.type === 'critique' ? 'border-rose-200 hover:border-rose-300' : 'border-amber-200 hover:border-amber-300'}`}
                        >
                          <div className="flex items-center gap-3">
                            <span className={`w-1.5 h-1.5 rounded-full ${
                              a.type === 'critique' ? 'bg-rose-500' : 'bg-amber-500'
                            }`} />
                            <span className="text-[11px] font-semibold text-slate-700">{a.text}</span>
                          </div>
                          <span className="text-slate-300 group-hover:text-slate-500 transition-colors text-xs">→</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* BOUTONS ACCES RAPIDE */}
                <div className="flex flex-wrap gap-2 animate-in fade-in slide-in-from-bottom-2 duration-500 delay-[420ms] fill-mode-both">
                  {[
                    { id: 'journal' as DTTab, label: 'Journal de la Mine' },
                    { id: 'attachements' as DTTab, label: 'Attachements & Fiabilité' },
                    { id: 'rapport' as DTTab, label: 'Rapport Mensuel' },
                  ].map(link => (
                    <button
                      key={link.id}
                      onClick={() => setActiveTab(link.id)}
                      className="px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-[10px]
                        font-black uppercase tracking-wider text-slate-600 hover:text-slate-900
                        hover:border-slate-300 hover:bg-slate-50 transition-all duration-200 shadow-sm"
                    >
                      {link.label} →
                    </button>
                  ))}
                </div>
              </div>

              {/* RIGHT COLUMN: Director's Carnet and Mine Operational Status / Météo */}
              <div className="lg:col-span-5 space-y-6">
                
                {/* SITE STATUS WIDGET */}
                <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_rgba(0,0,0,0.04)] hover:shadow-[0_2px_4px_rgba(0,0,0,0.06)] transition-all duration-300 animate-in fade-in slide-in-from-bottom-2 duration-500 delay-[360ms]">
                  <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <Timer className="w-4 h-4 text-slate-400" />
                      <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                        Poste en cours
                      </h3>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-widest bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      Temps Réel
                    </span>
                  </div>

                  <div className="mb-4">
                    <div className="flex justify-between items-end mb-1.5">
                      <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Équipe en rotation</p>
                        <h4 className="text-[13px] font-black text-slate-800 uppercase tracking-wide">{currentShiftInfo.name}</h4>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Horaires du poste</p>
                        <span className="text-[11px] font-black text-[#b8860b] uppercase tracking-wide">{currentShiftInfo.hours}</span>
                      </div>
                    </div>

                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden relative">
                      <div 
                        className="h-full bg-gradient-to-r from-[#b8860b] to-[#ffd700] rounded-full transition-all duration-1000"
                        style={{ width: `${currentShiftInfo.progress}%` }}
                      />
                    </div>
                    <div className="flex justify-between items-center mt-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      <span>{currentShiftInfo.hours}</span>
                      <span>Progression : {currentShiftInfo.progress}%</span>
                    </div>

                    <div className="mt-3 pt-3 border-t border-slate-100 space-y-1.5">
                      {chefsForCurrentPost.map(c => (
                        <div key={c.sector} className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500 font-semibold">{c.sector}</span>
                          <span className={`font-bold ${c.chefName === 'Aucun' ? 'text-slate-300 italic' : 'text-slate-700'}`}>
                            {c.chefName}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

              </div>

            </div>

          </div>
        )}

        {activeTab === 'journal' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row xl:items-center justify-between gap-4 mb-6 pb-4 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="date"
                  value={journalDate}
                  onChange={(e) => { if (e.target.value) pickJournalDate(e.target.value); }}
                  className="bg-white border border-slate-200 text-[#b8860b] text-[11px] font-black rounded-xl px-4 py-2.5 outline-none shadow-sm"
                />
                <div className="flex gap-1.5">
                  <button
                    onClick={() => changeJournalDate(-1)}
                    className="px-3 py-2 bg-white text-slate-700 text-[10px] font-black uppercase rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors shadow-sm"
                  >
                    ← Hier
                  </button>
                  <button
                    onClick={() => pickJournalDate(todayIso())}
                    className="px-3 py-2 bg-white text-slate-700 text-[10px] font-black uppercase rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors shadow-sm"
                  >
                    Aujourd'hui
                  </button>
                  <button
                    onClick={() => changeJournalDate(1)}
                    className="px-3 py-2 bg-white text-slate-700 text-[10px] font-black uppercase rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors shadow-sm"
                  >
                    Demain →
                  </button>
                </div>
              </div>

              {/* Ruban de performance du jour */}
              <div className="flex flex-wrap gap-2.5">
                <div className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex items-center gap-2 shadow-sm">
                  <Pickaxe className="w-4 h-4 text-slate-500 shrink-0" />
                  <div>
                    <p className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Forage global</p>
                    <p className="text-[10px] text-slate-800 font-extrabold">
                      {toFixedFr(bilan.totalReel, 1)} / {toFixedFr(bilan.totalPlan, 1)} m
                    </p>
                  </div>
                  {journalMetRate !== null && (
                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-black border ${RATE_BADGE[rateTone(journalMetRate)]}`}>
                      {rateLabel(journalMetRate)}
                    </span>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex items-center gap-2 shadow-sm">
                  <div className="w-5 h-5 flex items-center justify-center shrink-0">
                    <svg viewBox="0 0 100 100" className="w-5 h-5 drop-shadow-[0_0.5px_2px_rgba(184,134,11,0.2)]" fill="none">
                      {/* Rails */}
                      <path d="M 10 82 L 90 82" stroke="#94a3b8" strokeWidth="5" strokeLinecap="round" />

                      {/* Wagon Body */}
                      <path
                        d="M 15 32 L 85 32 L 75 68 L 25 68 Z"
                        fill="#334155"
                        stroke="#b8860b"
                        strokeWidth="5"
                        strokeLinejoin="round"
                      />

                      {/* Mineral loads */}
                      <path d="M 22 32 C 25 15, 38 18, 45 32" fill="#cbd5e1" stroke="#cbd5e1" strokeWidth="2" />
                      <path d="M 40 32 C 48 10, 62 14, 68 32" fill="#94a3b8" stroke="#94a3b8" strokeWidth="2" />
                      <path d="M 60 32 C 65 18, 78 22, 78 32" fill="#cbd5e1" stroke="#cbd5e1" strokeWidth="2" />

                      {/* Wheels */}
                      <circle cx="35" cy="76" r="9" fill="#1e293b" stroke="#ffd700" strokeWidth="3" />
                      <circle cx="65" cy="76" r="9" fill="#1e293b" stroke="#ffd700" strokeWidth="3" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Wagons extraits</p>
                    <p className="text-[10px] text-slate-800 font-extrabold">
                      {bilan.totalWagonsReel} / {bilan.totalWagonsPlan} wagons
                    </p>
                  </div>
                  {journalWagRate !== null && (
                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-black border ${RATE_BADGE[rateTone(journalWagRate)]}`}>
                      {rateLabel(journalWagRate)}
                    </span>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex items-center gap-2 shadow-sm">
                  <Bomb className="w-4 h-4 text-rose-500 shrink-0" />
                  <div>
                    <p className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">ANFO consommé</p>
                    <p className="text-[10px] text-rose-600 font-extrabold">{fmtNum(bilan.totalAnfo, 0)} kg</p>
                  </div>
                </div>

                <div className={`border rounded-xl px-3 py-1.5 flex items-center gap-2 shadow-sm ${
                  bilan.ecartsAExpliquer > 0
                    ? 'bg-amber-50/50 border-amber-200 text-amber-800'
                    : bilan.ecartsTotal > 0
                    ? 'bg-emerald-50/50 border-emerald-200 text-emerald-800'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}>
                  {bilan.ecartsAExpliquer > 0 ? <AlertTriangle className="w-4 h-4 shrink-0" /> : bilan.ecartsTotal > 0 ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <Minus className="w-4 h-4 shrink-0" />}
                  <div>
                    <p className="text-[9px] font-bold uppercase tracking-wider">Écarts de minage</p>
                    <p className="text-[10px] font-extrabold">
                      {bilan.ecartsTotal === 0
                        ? 'Aucun écart'
                        : bilan.ecartsAExpliquer > 0
                        ? `${bilan.ecartsAExpliquer} à expliquer`
                        : 'Tous expliqués'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {!loadingJournal && !bilan.sealed && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[11px] font-bold text-amber-800">
                {journalProduction
                  ? `Le registre du ${formatDateFr(journalDate)} n'est pas scellé : le réalisé n'est pas compté.`
                  : `Aucun registre enregistré pour le ${formatDateFr(journalDate)}.`}
                {' '}
                {journalPlanning
                  ? `Prévu : planning du ${formatDateFr(journalPlanId)}.`
                  : `Aucun planning enregistré pour ce jour (${formatDateFr(journalPlanId)}).`}
              </div>
            )}

            {loadingJournal ? (
              <div className="flex items-center justify-center h-64 text-[#b8860b] font-black text-[11px] uppercase tracking-widest animate-pulse">
                Chargement du journal...
              </div>
            ) : (
              <div>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
                  {[
                    { n: 1, label: 'POSTE 1', hours: '07h-14h' },
                    { n: 2, label: 'POSTE 2', hours: '15h-22h' },
                    { n: 3, label: 'POSTE 3', hours: '23h-06h' }
                  ].map(({ n, label, hours }) => {
                    const pKey = `poste${n}`;
                    const posteData = journalProduction?.postes?.[pKey];
                    const exists = !!posteData;

                    let borderClass = 'border-slate-200';
                    let statusLabel = 'NON SAISI';
                    let statusClass = 'bg-slate-100 text-slate-500 border-slate-200';

                    if (journalSealed) {
                      borderClass = 'border-emerald-500';
                      statusLabel = 'SCELLÉ';
                      statusClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
                    } else if (posteData?.status === 'planifie') {
                      statusLabel = 'PLANIFIÉ';
                      statusClass = 'bg-sky-50 text-sky-700 border-sky-200';
                    } else if (exists) {
                      borderClass = 'border-amber-500';
                      statusLabel = 'NON SCELLÉ';
                      statusClass = 'bg-amber-50 text-amber-700 border-amber-200';
                    }

                    // Explosifs : seulement ceux d'un registre scellé
                    const shiftRows: any[] = journalSealed ? (posteData?.minage || []) : [];
                    const shiftAnfo = shiftRows.reduce((s: number, r: any) => s + Number((r.reel || r).anfo || 0), 0);
                    const shiftTovex = shiftRows.reduce((s: number, r: any) => s + Number((r.reel || r).tovex || 0), 0);
                    const shiftAmorces = shiftRows.reduce((s: number, r: any) => s + Number((r.reel || r).ammorces || (r.reel || r).amorces || 0), 0);

                    const shiftExplications = journalExplications.filter(e => e.poste === pKey);
                    // Écarts de minage de CE poste (volée ratée / rendement faible) : sert à dire s'il y a quelque chose à expliquer.
                    const shiftGaps = journalSealed
                      ? detectMinageGapsForDoc({ ...journalProduction, id: journalDate, date: journalDate }, { poste: pKey as any })
                      : [];
                    const secStats = posteSectorStats(pKey);

                    return (
                      <div key={n} className={`bg-white border-2 ${borderClass} rounded-2xl p-5 flex flex-col justify-between shadow-md`}>
                        <div>
                          <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
                            <div>
                              <h3 className="text-[#b8860b] font-black text-sm tracking-wider uppercase">{label}</h3>
                              <p className="text-slate-400 text-[10px] font-bold mt-0.5">{hours}</p>
                            </div>
                            <span className={`px-2 py-0.5 border text-[10px] font-black rounded uppercase ${statusClass}`}>
                              {statusLabel}
                            </span>
                          </div>

                          <div className="space-y-3">
                            <h4 className="text-slate-400 text-[10px] font-black uppercase tracking-wider mb-2">Avancement minage</h4>
                            {secStats.map(sec => {
                              const rate = journalSealed ? rateOf(sec.realMet, sec.planMet) : null;
                              return (
                                <div key={sec.name} className="flex items-center justify-between py-1 border-b border-slate-100 last:border-0 last:pb-0">
                                  <div className="text-slate-700 text-[10px] font-bold uppercase">{sec.name}</div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-slate-400 text-[10px]">
                                      Prévu : <span className="text-slate-500">{toFixedFr(sec.planMet, 1)} m</span>
                                    </span>
                                    <span className="text-slate-400 text-[10px]">
                                      Réalisé : <span className="text-[#00A0E3] font-black">{journalSealed ? `${toFixedFr(sec.realMet, 1)} m` : '—'}</span>
                                    </span>
                                    <span className={`px-1 rounded text-[10px] font-black border ${RATE_BADGE[rateTone(rate)]}`}>
                                      {rateLabel(rate)}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          <div className="mt-5 space-y-2 border-t border-slate-100 pt-3">
                            <h4 className="text-slate-400 text-[10px] font-black uppercase tracking-wider">Explosifs consommés</h4>
                            <div className="grid grid-cols-3 gap-2 text-center">
                              <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-200/60">
                                <span className="text-rose-600 text-[10px] font-black">{fmtNum(shiftAnfo, 0)} kg</span>
                                <p className="text-slate-400 text-[9px] uppercase font-bold tracking-wider mt-0.5">ANFO</p>
                              </div>
                              <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-200/60">
                                <span className="text-orange-600 text-[10px] font-black">{fmtNum(shiftTovex, 1)} kg</span>
                                <p className="text-slate-400 text-[9px] uppercase font-bold tracking-wider mt-0.5">TOVEX</p>
                              </div>
                              <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-200/60">
                                <span className="text-amber-600 text-[10px] font-black">{fmtNum(shiftAmorces, 0)} u</span>
                                <p className="text-slate-400 text-[9px] uppercase font-bold tracking-wider mt-0.5">Amorces</p>
                              </div>
                            </div>
                          </div>
                        </div>

                        {shiftExplications.length > 0 ? (
                          <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3">
                            <div className="text-slate-600 text-[10px] font-black uppercase tracking-wider flex items-center gap-1">
                              <StickyNote className="w-3 h-3" /> Explications saisies ({shiftExplications.length})
                            </div>
                            <div className="max-h-[140px] overflow-y-auto space-y-1.5 pr-1">
                              {shiftExplications.map((exp, idx) => (
                                <div key={exp.id || idx} className="bg-slate-50 border border-slate-200 rounded-lg p-2 text-[10px]">
                                  <div className="flex justify-between font-bold text-slate-700">
                                    <span className="text-slate-800 font-extrabold uppercase">{exp.chantierName || exp.chantierId || 'Chantier'}</span>
                                    <span className="text-slate-400 text-[9px]">Par {exp.reportedBy || 'auteur inconnu'}</span>
                                  </div>
                                  <p className="text-slate-600 mt-1 font-semibold">
                                    {exp.causeLabel || 'Cause non précisée'}
                                    {exp.remarks ? <span className="italic font-normal"> — « {exp.remarks} »</span> : null}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : journalSealed && exists ? (
                          <div className={`${shiftGaps.length > 0 ? 'text-amber-600' : 'text-slate-400'} text-[10px] uppercase font-bold tracking-wider mt-4 border-t border-slate-100 pt-3`}>
                            {shiftGaps.length > 0
                              ? `${shiftGaps.length} écart${shiftGaps.length > 1 ? 's' : ''} de minage sans explication`
                              : 'Aucun écart de minage'}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-md mt-6">
                  <h3 className="text-[#b8860b] text-xs font-black uppercase tracking-widest mb-4">
                    Bilan de la journée
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
                    <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl text-center">
                      <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Avancement forage</span>
                      <div className="text-sky-600 text-lg font-black mt-1">
                        {toFixedFr(bilan.totalReel, 1)} / {toFixedFr(bilan.totalPlan, 1)} m
                      </div>
                      <p className="text-[10px] text-slate-500 font-bold uppercase mt-1">
                        {journalMetRate !== null ? `${rateLabel(journalMetRate)} de réalisation` : bilan.sealed ? 'Aucun prévu' : 'Registre non scellé'}
                      </p>
                    </div>

                    <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl text-center">
                      <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Wagons extraits</span>
                      <div className="text-slate-800 text-lg font-black mt-1">
                        {bilan.totalWagonsReel} / {bilan.totalWagonsPlan} wagons
                      </div>
                      <p className="text-[10px] text-slate-500 font-bold uppercase mt-1">
                        {journalWagRate !== null ? `${rateLabel(journalWagRate)} de réalisation` : bilan.sealed ? 'Aucun prévu' : 'Registre non scellé'}
                      </p>
                    </div>

                    <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl text-center">
                      <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">ANFO consommé</span>
                      <div className="text-rose-600 text-lg font-black mt-1">
                        {fmtNum(bilan.totalAnfo, 0)} kg
                      </div>
                      <p className="text-[10px] text-slate-400 uppercase font-black tracking-widest mt-1">Total du jour</p>
                    </div>

                    <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl text-center">
                      <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Écarts expliqués</span>
                      <div className={`text-lg font-black mt-1 ${bilan.ecartsAExpliquer > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                        {bilan.ecartsExpliques} / {bilan.ecartsTotal}
                      </div>
                      <p className="text-[10px] text-slate-400 uppercase font-black tracking-widest mt-1">Volées ratées et rendements faibles</p>
                    </div>
                  </div>
                </div>

                {/* Rendement comparatif des postes (forage réalisé) */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm mt-6">
                  <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-2">
                    <div>
                      <h3 className="text-slate-800 text-xs font-black uppercase tracking-widest flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-[#00A0E3]" />
                        Rendement comparatif des postes (forage réalisé)
                      </h3>
                      <p className="text-slate-400 text-[9px] font-bold uppercase tracking-wider mt-0.5">
                        Performance par équipe de poste pour la journée du {formatDateFr(journalDate)}
                      </p>
                    </div>
                    <span className="text-slate-400 text-[10px] font-black uppercase tracking-widest bg-slate-100 px-2.5 py-0.5 rounded-full">
                      Données de poste
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
                    {[1, 2, 3].map(n => {
                      const sm = posteSummary(`poste${n}`);
                      const totalReel = sm.totalMeterageRealised;
                      const totalPlan = sm.totalMeteragePlanned;
                      const rate = journalSealed ? rateOf(totalReel, totalPlan) : null;
                      const tone = rateTone(rate);

                      return (
                        <div key={n} className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 flex flex-col justify-between">
                          <div>
                            <div className="flex items-center justify-between mb-3">
                              <span className="text-[10px] font-black text-slate-700 uppercase">POSTE {n}</span>
                              <span className={`px-2 py-0.5 rounded text-[9px] font-black border ${RATE_BADGE[tone]}`}>
                                {rate !== null ? `${rateLabel(rate)} du plan` : journalSealed ? 'Pas de plan' : 'Non scellé'}
                              </span>
                            </div>

                            <div className="space-y-2">
                              <div>
                                <div className="flex justify-between text-[10px] font-bold text-slate-500 mb-1">
                                  <span>Mètres forés :</span>
                                  <span className="text-slate-800 font-extrabold">{toFixedFr(totalReel, 1)} / {toFixedFr(totalPlan, 1)} m</span>
                                </div>
                                <div className="w-full bg-slate-200/80 h-1.5 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all duration-500 ${RATE_BAR[tone]}`}
                                    style={{ width: `${rate !== null ? Math.min(100, rate) : 0}%` }}
                                  />
                                </div>
                              </div>

                              <div className="flex justify-between items-center text-[10px] font-bold text-slate-500 pt-1">
                                <span>Wagons extraits :</span>
                                <span className="text-slate-800 font-extrabold">{sm.totalWagonsRealised} wagons</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

{/* 
                  ========================================================================
                  ANALYSES MENSUELLES & COCKPIT DE CONTRÔLE (Intégration Directe au Journal)
                  ========================================================================
                */}
                <div className="mt-8 border-t border-slate-200/80 pt-8">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                    <div className="flex items-center gap-3">
                      <div className="w-1.5 h-7 bg-gradient-to-b from-[#b8860b] to-[#ffd700] rounded-full shrink-0" />
                      <div>
                        <h2 className="text-[#b8860b] font-black text-sm tracking-wider uppercase">
                          Analyses & cockpit mensuel — {monthLabelFr(journalMonthKey)}
                        </h2>
                        <p className="text-slate-400 text-[10px] font-bold uppercase tracking-widest mt-0.5">
                          Suivi cumulatif et analyse de performance globale pour la Direction Technique
                        </p>
                      </div>
                    </div>
                    <span className="bg-amber-500/10 text-amber-700 text-[10px] font-black px-3 py-1 rounded-full border border-amber-500/20 uppercase tracking-wider self-start sm:self-center">
                      Données Consolidées
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                    {/* Cumul d'avancement du mois de clôture */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow">
                      <div>
                        <div className="flex justify-between items-start mb-2">
                          <span className="text-xs font-black text-slate-400 uppercase tracking-wider">Cumul avancement</span>
                          <Ruler className="w-5 h-5 text-slate-300" />
                        </div>
                        <p className="text-2xl font-black text-slate-800">
                          {journalMonthStats ? fmtNum(journalMonthStats.totalReel, 1) : '0'} m
                        </p>
                        <p className="text-[10px] text-slate-500 font-medium mt-1">
                          Mètres réalisés des registres scellés sur la période de clôture.
                        </p>
                      </div>
                    </div>

                    {/* Cumul explosifs */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow">
                      <div>
                        <div className="flex justify-between items-start mb-2">
                          <span className="text-xs font-black text-slate-400 uppercase tracking-wider">Explosifs consommés</span>
                          <Bomb className="w-5 h-5 text-slate-300" />
                        </div>
                        <p className="text-2xl font-black text-slate-800">
                          {journalMonthStats ? fmtNum(journalMonthStats.totalAnfo, 0) : '0'} kg
                        </p>
                        <p className="text-[10px] text-slate-500 font-medium mt-1">
                          ANFO total consommé sur la période de clôture.
                        </p>
                      </div>
                    </div>

                    {/* Charge spécifique */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow">
                      <div>
                        <div className="flex justify-between items-start mb-2">
                          <span className="text-xs font-black text-slate-400 uppercase tracking-wider">Facteur de charge</span>
                          <Zap className="w-5 h-5 text-slate-300" />
                        </div>
                        <p className="text-2xl font-black text-slate-800">
                          {journalMonthStats && journalMonthStats.totalReel > 0 ? toFixedFr(journalMonthStats.totalAnfo / journalMonthStats.totalReel, 1) : '—'} kg/m
                        </p>
                        <p className="text-[10px] text-slate-500 font-medium mt-1">
                          ANFO consommé par mètre foré.
                        </p>
                      </div>
                    </div>

                    {/* Wagons */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow">
                      <div>
                        <div className="flex justify-between items-start mb-2">
                          <span className="text-xs font-black text-slate-400 uppercase tracking-wider">Wagons extraits</span>
                          <Truck className="w-5 h-5 text-slate-300" />
                        </div>
                        <p className="text-2xl font-black text-slate-800">
                          {journalMonthStats ? fmtNum(journalMonthStats.totalWagonsReel, 0) : '0'} wagons
                        </p>
                        <p className="text-[10px] text-slate-500 font-medium mt-1">
                          Wagons extraits sur la période de clôture.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Diagnostic mensuel : l'ANFO consommé est comparé au théorique du calcul technique (aucun seuil inventé) */}
                  <div className="bg-[#f8fafc] border border-slate-200 rounded-2xl p-5">
                    <div className="flex items-center gap-2 mb-3">
                      <Target className="w-5 h-5 text-[#b8860b]" />
                      <h4 className="text-slate-800 font-black text-[11px] uppercase tracking-wider">
                        Diagnostic de performance mensuelle — Direction Technique
                      </h4>
                    </div>
                    <div className="text-slate-600 text-xs leading-relaxed space-y-2">
                      {!journalMonthStats || journalMonthStats.totalReel <= 0 ? (
                        <p>Aucun mètre réalisé dans un registre scellé pour {monthLabelFr(journalMonthKey)}.</p>
                      ) : (() => {
                        const st = journalMonthStats;
                        const ecartPctM = st.theorAnfo > 0 ? ((st.knownAnfo - st.theorAnfo) / st.theorAnfo) * 100 : null;
                        const stateM = explosifsEcartState(ecartPctM);
                        return (
                          <>
                            <p>
                              Pour <strong>{monthLabelFr(journalMonthKey)}</strong>, le cumul d'avancement des registres scellés est de{' '}
                              <strong>{fmtNum(st.totalReel, 1)} mètres</strong>, avec un facteur de charge moyen de{' '}
                              <span className="font-bold text-slate-800">{toFixedFr(st.totalAnfo / st.totalReel, 1)} kg/m</span>.
                            </p>
                            <p>
                              {stateM === 'inconnu' && "Le théorique du calcul technique n'est pas calculable (gabarit des chantiers inconnu) : aucune comparaison."}
                              {stateM === 'sur' && `L'ANFO consommé dépasse le théorique du calcul technique de ${toFixedFr(ecartPctM as number, 1)} % (tolérance ± ${EXPLOSIFS_ECART_TOLERANCE_PCT} %). Contrôler les plans de tir et le chargement.`}
                              {stateM === 'sous' && `L'ANFO consommé est inférieur au théorique du calcul technique de ${toFixedFr(Math.abs(ecartPctM as number), 1)} % (tolérance ± ${EXPLOSIFS_ECART_TOLERANCE_PCT} %). Vérifier les volées sous-chargées ou les saisies.`}
                              {stateM === 'normal' && `L'ANFO consommé est conforme au théorique du calcul technique (écart de ${toFixedFr(ecartPctM as number, 1)} %, tolérance ± ${EXPLOSIFS_ECART_TOLERANCE_PCT} %).`}
                              {st.unknownRounds > 0 && ` ${st.unknownRounds} volée${st.unknownRounds > 1 ? 's' : ''} sans gabarit connu ${st.unknownRounds > 1 ? 'sont exclues' : 'est exclue'} de cette comparaison.`}
                            </p>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'attachements' && (
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
              <div className="flex items-center gap-4">
                <input
                  type="month"
                  value={selectedMois}
                  onChange={(e) => setSelectedMois(e.target.value)}
                  className="bg-white border border-slate-200 text-[#b8860b] text-[11px] font-black rounded-xl px-4 py-2.5 outline-none shadow-sm"
                />
                <button
                  onClick={() => {
                    openSaisie();
                  }}
                  className="px-5 py-2.5 bg-[#ffd700] text-[#0f172a] text-[10px] font-black uppercase tracking-wider rounded-xl hover:bg-yellow-300 transition-colors shadow-sm"
                >
                  Saisir les données géomètres — {monthLabelFr(selectedMois)}
                </button>
              </div>
            </div>

            {saisieMode && (
              <div className="fixed inset-0 z-50 bg-[#0a0f1a]/80 backdrop-blur-md overflow-y-auto p-3 sm:p-6 flex items-center justify-center">
                <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl p-4 sm:p-6 shadow-2xl my-auto">
                  <div className="flex justify-between items-center border-b border-slate-100 pb-4 mb-4">
                    <div>
                      <h2 className="text-[#b8860b] font-black text-lg uppercase tracking-wider">
                        Saisie des attachements — {monthLabelFr(selectedMois)}
                      </h2>
                      <p className="text-slate-400 text-[10px] uppercase font-bold tracking-widest mt-0.5">
                        Données officielles des géomètres (SMI)
                      </p>
                    </div>
                    <button
                      onClick={() => setSaisieMode(false)}
                      className="text-slate-400 hover:text-slate-600 font-black uppercase text-xs"
                    >
                      Fermer
                    </button>
                  </div>

                  <div className="space-y-1 max-h-[60vh] overflow-y-auto pr-2">
                    {saisieData.map((c, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-[1fr_120px_80px_140px] gap-2 sm:gap-3 items-start sm:items-center py-3 border-b border-slate-100">
                        <div>
                          <div className="text-slate-800 text-[11px] font-black uppercase">
                            {c.chantierName}
                          </div>
                          <div className="text-slate-400 text-[10px]">
                            <span className="uppercase">{c.secteur}</span> — {c.galleryType} m²
                          </div>
                        </div>
                        <div className="text-slate-500 text-[10px] font-bold">
                          {c.galleryType === '9' ? 'Traçage 9m²' : 'Galerie 12m²'}
                        </div>
                        <div className="text-[#b8860b] text-[10px] font-black">
                          m foré
                        </div>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          value={c.metrageGeometre || ''}
                          onChange={(e) => setSaisieData(prev => prev.map(ch =>
                            ch.chantierId === c.chantierId
                              ? { ...ch, metrageGeometre: Number(e.target.value) || 0 }
                              : ch
                          ))}
                          placeholder="0,0"
                          className="bg-white border border-slate-200 text-slate-800 text-[11px] font-black rounded-lg px-3 py-2 outline-none focus:border-[#b8860b] text-right"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-t border-slate-100 pt-4 mt-4">
                    <div className="text-[#b8860b] text-xl font-black">
                      TOTAL GÉOMÈTRES : {toFixedFr(saisieData.reduce((s, c) => s + c.metrageGeometre, 0), 1)} m
                    </div>
                    <div className="flex gap-3">
                      <button
                        onClick={() => setSaisieMode(false)}
                        className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black uppercase tracking-wider rounded-xl transition-colors"
                      >
                        Annuler
                      </button>
                      <button
                        onClick={saveAttachement}
                        disabled={savingAttachement}
                        className="px-4 py-2 bg-[#ffd700] text-[#0f172a] hover:bg-yellow-300 text-[10px] font-black uppercase tracking-wider rounded-xl transition-colors disabled:opacity-50"
                      >
                        {savingAttachement ? 'Enregistrement...' : 'Enregistrer les attachements'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {loadingAttachement ? (
              <div className="flex items-center justify-center h-64 text-slate-500 font-black text-[11px] uppercase tracking-widest">
                Chargement...
              </div>
            ) : !currentAttachement ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-sm">
                <Ruler className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <div className="text-[#b8860b] text-[12px] font-black uppercase tracking-widest mb-2">
                  Aucun attachement saisi pour {monthLabelFr(selectedMois)}
                </div>
                <p className="text-slate-500 text-[10px] uppercase font-bold tracking-widest mb-6 max-w-md mx-auto">
                  Veuillez saisir les données mesurées par les géomètres pour activer le module de comparaison et de fiabilité.
                </p>
                <button
                  onClick={() => {
                    openSaisie();
                  }}
                  className="px-6 py-3 bg-[#ffd700] text-[#0f172a] text-[10px] font-black uppercase tracking-wider rounded-xl hover:bg-yellow-300 transition-colors shadow-sm"
                >
                  Saisir les données géomètres
                </button>
              </div>
            ) : (
              <div>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                  <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                    <div className="text-slate-400 text-[10px] font-black uppercase tracking-wider">
                      Métrage Géomètre Total
                    </div>
                    <div className="text-[#b8860b] text-2xl font-black mt-1">
                      {toFixedFr((Number(currentAttachement.totalMetrageGeometre) || 0), 1)} m
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                    <div className="text-slate-400 text-[10px] font-black uppercase tracking-wider">
                      Métrage Plateforme Total
                    </div>
                    <div className="text-slate-800 text-2xl font-black mt-1">
                      {toFixedFr(totalPlatef, 1)} m
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                    <div className="text-slate-400 text-[10px] font-black uppercase tracking-wider">
                      Écart Global
                    </div>
                    <div className={`text-2xl font-black mt-1 ${
                      !globalHasGeo ? 'text-slate-400' : Math.abs(globalEcartPct) > SEUIL_SUSPECT ? 'text-rose-600' : Math.abs(globalEcartPct) > SEUIL_FIABLE_MAX ? 'text-amber-600' : 'text-emerald-600'
                    }`}>
                      {!globalHasGeo ? '—' : `${ecartGlobal > 0 ? '+' : ''}${toFixedFr(ecartGlobal, 1)} m (${globalEcartPct > 0 ? '+' : ''}${toFixedFr(globalEcartPct, 1)}%)`}
                    </div>
                  </div>

                  <div className={`border rounded-xl p-4 shadow-sm ${
                    !globalHasGeo ? 'bg-slate-50 border-slate-200 text-slate-500'
                    : globalFiab.label === 'FIABLE' ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : globalFiab.label === 'ATTENTION' ? 'bg-amber-50 border-amber-200 text-amber-700'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}>
                    <div className="text-[10px] font-black uppercase tracking-wider">
                      Score de Fiabilité
                    </div>
                    <div className="text-2xl font-black mt-1 flex items-center gap-2">
                      {globalHasGeo ? globalFiab.label : 'EN ATTENTE'}
                    </div>
                  </div>
                </div>

                {/* Section Signature et Validation de l'Audit Mensuel */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <PenLine className="w-6 h-6 mt-0.5 text-slate-400 shrink-0" />
                    <div>
                      <h3 className="text-slate-800 text-xs font-black uppercase tracking-widest">
                        Validation de l'Audit de Rapprochement Mensuel
                      </h3>
                      <p className="text-slate-500 text-[10px] uppercase font-bold mt-1 tracking-wider leading-relaxed">
                        En tant que Directeur Technique, validez la conformité des métrages déclarés par rapport aux géomètres.
                      </p>
                      {currentAttachement.valide ? (
                        <div className="mt-2.5 flex items-center gap-2">
                          <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest">
                            AUDIT SIGNÉ ET VALIDÉ
                          </span>
                          <span className="text-slate-400 text-[10px] font-semibold">
                            Par {currentAttachement.validePar || 'Directeur Technique'} le {currentAttachement.dateValidation ? new Date(currentAttachement.dateValidation).toLocaleDateString('fr-FR') : ''}
                          </span>
                        </div>
                      ) : (
                        <div className="mt-2.5">
                          <span className="bg-amber-50 text-amber-700 border border-amber-200 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest">
                            EN ATTENTE DE SIGNATURE
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                  
                  <div className="flex gap-2">
                    {currentAttachement.valide ? (
                      <button
                        onClick={async () => {
                          try {
                            const docId = `SMI_${selectedMois}`;
                            const { id: _stripId, ...attachementData } = currentAttachement as any;
                            await setDoc(doc(db, 'attachements', docId), {
                              ...attachementData,
                              valide: false,
                              validePar: null,
                              dateValidation: null,
                            });
                          } catch (err) {
                            console.error(err);
                          }
                        }}
                        className="px-4 py-2.5 border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-[10px] font-black uppercase tracking-wider rounded-xl transition-all"
                      >
                        Annuler la signature
                      </button>
                    ) : (
                      <button
                        onClick={async () => {
                          try {
                            const docId = `SMI_${selectedMois}`;
                            const { id: _stripId, ...attachementData } = currentAttachement as any;
                            await setDoc(doc(db, 'attachements', docId), {
                              ...attachementData,
                              valide: true,
                              validePar: profile?.name || 'Directeur Technique',
                              dateValidation: serverIso(),
                            });
                          } catch (err) {
                            console.error(err);
                          }
                        }}
                        className="px-5 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all shadow-sm"
                      >
                        Signer et valider l'audit
                      </button>
                    )}
                  </div>
                </div>

                {(() => {
                  // Le rapprochement ne compare que les chantiers listés dans l'attachement : on signale ce qui reste dehors.
                  const monthDeclaredAll = comparisonData.find(d => d.month === selectedMois)?.declaredMeters;
                  const outside = monthDeclaredAll !== undefined ? monthDeclaredAll - totalPlatef : 0;
                  if (outside <= 0.05) return null;
                  return (
                    <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-4 mb-6 text-[11px] font-semibold">
                      {toFixedFr(outside, 1)} m des registres scellés de {monthLabelFr(selectedMois)} concernent des chantiers absents de cet attachement : ils ne sont pas comparés ci-dessous (total plateforme du mois : {toFixedFr(monthDeclaredAll as number, 1)} m).
                    </div>
                  );
                })()}

                {/* Distribution visuelle des écarts par chantier */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm mb-6">
                  <h3 className="text-slate-800 text-xs font-black uppercase tracking-widest mb-4 border-b border-slate-100 pb-2">
                    Analyse Visuelle de la Fidélité des Déclarations par Chantier
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {(currentAttachement.chantiers || []).map((c: any, idx: number) => {
                      const declare = productionByChantier[c.chantierId] || 0;          // plateforme (déclaré par les chefs)
                      const reel = Number(c.metrageGeometre) || 0;                      // géomètre (vérité officielle)
                      const gonflage = declare - reel;                                  // mètres sur-déclarés (> 0 = gonflage)
                      const ecartPct = computeEcartPctActual(reel, declare);
                      // Sans score géomètre signé (reel = 0), aucune comparaison possible : état « en attente ».
                      const attente = !hasGeometreData(c.metrageGeometre);
                      const isSuspect = isGonflageSuspect(c.metrageGeometre, declare);

                      return (
                        <div key={idx} className={`p-4 rounded-xl border ${
                          attente ? 'bg-slate-50/60 border-slate-200/80'
                          : isSuspect ? 'bg-rose-50/40 border-rose-200'
                          : 'bg-slate-50/60 border-slate-200/80'
                        }`}>
                          <div className="flex justify-between items-start mb-2">
                            <div>
                              <span className="text-slate-800 text-[11px] font-black uppercase block">{c.chantierName}</span>
                              <span className="text-slate-400 text-[10px] font-bold"><span className="uppercase">{c.secteur}</span> — {c.galleryType} m²</span>
                            </div>
                            <span className={`px-2 py-0.5 rounded text-[9px] font-black ${
                              attente ? 'bg-slate-200 text-slate-500'
                              : isSuspect ? 'bg-rose-100 text-rose-700'
                              : Math.abs(ecartPct) <= SEUIL_FIABLE_MAX ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                            }`}>
                              {attente ? 'En attente' : ecartPct > 0 ? `+${toFixedFr(ecartPct, 0)}%` : `${toFixedFr(ecartPct, 0)}%`}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 mt-2 mb-2">
                            <div className="bg-white/70 rounded-lg px-2 py-1.5 border border-slate-100">
                              <span className="block text-[9px] font-black uppercase text-slate-400 tracking-wider">Déclaré (chefs)</span>
                              <span className="text-slate-800 text-[13px] font-black">{toFixedFr(declare, 1)}<span className="text-[10px] font-bold text-slate-400"> m</span></span>
                            </div>
                            <div className="bg-white/70 rounded-lg px-2 py-1.5 border border-slate-100">
                              <span className="block text-[9px] font-black uppercase text-slate-400 tracking-wider">Réel (géomètre)</span>
                              <span className="text-slate-800 text-[13px] font-black">
                                {attente ? '—' : <>{toFixedFr(reel, 1)}<span className="text-[10px] font-bold text-slate-400"> m</span></>}
                              </span>
                            </div>
                          </div>

                          {/* Gonflage explicite en mètres : déclaré − réel — seulement si le géomètre a signé */}
                          {attente ? (
                            <div className="flex items-center justify-between rounded-lg px-2.5 py-1.5 bg-slate-100 text-slate-500">
                              <span className="text-[10px] font-black uppercase tracking-wider">Métrage géomètre attendu</span>
                              <span className="text-[13px] font-black">—</span>
                            </div>
                          ) : (
                            (() => {
                              // Même lecture que le badge en %, le tableau et l'historique : ≤ 10 % conforme, > 15 % sur-déclaration critique.
                              const ok = Math.abs(ecartPct) <= SEUIL_FIABLE_MAX;
                              const barLabel = ok ? 'Conforme'
                                : ecartPct < 0 ? 'Sous-déclaré'
                                : isSuspect ? 'Gonflage déclaré'
                                : 'Écart à surveiller';
                              const barClass = ok ? 'bg-emerald-100 text-emerald-800'
                                : ecartPct < 0 ? 'bg-amber-100 text-amber-800'
                                : isSuspect ? 'bg-rose-600 text-white'
                                : 'bg-amber-100 text-amber-800';
                              return (
                                <div className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 ${barClass}`}>
                                  <span className="text-[10px] font-black uppercase tracking-wider">{barLabel}</span>
                                  <span className="text-[13px] font-black">
                                    {gonflage > 0 ? `+${toFixedFr(gonflage, 1)} m` : `${toFixedFr(gonflage, 1)} m`}
                                  </span>
                                </div>
                              );
                            })()
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {suspectChantiers.length > 0 && (
                  <div className="bg-rose-50 border border-rose-200 text-rose-800 p-4 rounded-xl mb-6 flex items-start gap-3 shadow-sm">
                    <AlertTriangle className="w-5 h-5 shrink-0 text-rose-600" />
                    <div>
                      <h3 className="text-xs font-black uppercase tracking-wider text-rose-700">
                        DÉCLARATION SUSPECTE — Écart &gt; 15% — Audit recommandé
                      </h3>
                      <p className="text-[10px] mt-1 text-rose-600 uppercase tracking-wide">
                        Les chantiers suivants présentent un excédent de déclaration critique : {suspectChantiers.map(c => c.chantierName).join(', ')}
                      </p>
                    </div>
                  </div>
                )}

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden mb-6 shadow-sm">
                  <div className="overflow-x-auto scrollbar-thin overscroll-x-contain">
                    <table className="w-full text-left border-collapse min-w-[640px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black tracking-wider uppercase text-slate-500">
                          <th className="p-3">Chantier</th>
                          <th className="p-3">Section</th>
                          <th className="p-3">Secteur</th>
                          <th className="p-3 text-right">Géomètre <span className="normal-case">(m)</span></th>
                          <th className="p-3 text-right">Plateforme <span className="normal-case">(m)</span></th>
                          <th className="p-3 text-right">Écart <span className="normal-case">(m)</span></th>
                          <th className="p-3 text-right">Écart <span className="normal-case">(%)</span></th>
                          <th className="p-3 text-center">Fiabilité</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(currentAttachement.chantiers || []).map((c, idx) => {
                          const platef = productionByChantier[c.chantierId] || 0;
                          const ecart = platef - c.metrageGeometre;
                          const ecartPct = computeEcartPctActual(c.metrageGeometre, platef);
                          const fiab = getFiabiliteLabel(ecartPct);
                          // Sans score géomètre signé (reel = 0), la ligne est « en attente » : ni écart ni alerte.
                          const attente = !hasGeometreData(c.metrageGeometre);
                          const suspect = isGonflageSuspect(c.metrageGeometre, platef);

                          return (
                            <tr
                              key={idx}
                              className={`transition-colors ${
                                suspect ? 'bg-rose-50/50 hover:bg-rose-50' : 'hover:bg-slate-50/50'
                              }`}
                            >
                              <td className="p-3">
                                <div className="text-slate-800 text-[11px] font-black uppercase">
                                  {c.chantierName}
                                </div>
                              </td>
                              <td className="p-3">
                                <div className="text-slate-500 text-[10px] font-bold">
                                  {c.galleryType === '9' ? 'Traçage 9m²' : 'Galerie 12m²'}
                                </div>
                              </td>
                              <td className="p-3">
                                <div className="text-slate-400 text-[10px] font-bold uppercase">
                                  {c.secteur}
                                </div>
                              </td>
                              <td className="p-3 text-right font-mono text-[11px] text-slate-600">
                                {attente ? '—' : `${toFixedFr(c.metrageGeometre, 1)} m`}
                              </td>
                              <td className="p-3 text-right font-mono text-[11px] text-sky-600 font-bold">
                                {toFixedFr(platef, 1)} m
                              </td>
                              <td className={`p-3 text-right font-mono text-[11px] font-bold ${
                                attente ? 'text-slate-400'
                                : ecart > 0 ? 'text-rose-600' : ecart < 0 ? 'text-sky-600' : 'text-slate-500'
                              }`}>
                                {attente ? '—' : `${ecart > 0 ? `+${toFixedFr(ecart, 1)}` : toFixedFr(ecart, 1)} m`}
                              </td>
                              <td className={`p-3 text-right font-mono text-[11px] font-bold ${
                                attente ? 'text-slate-400'
                                : ecartPct > SEUIL_SUSPECT ? 'text-rose-600' : ecartPct > SEUIL_FIABLE_MAX ? 'text-amber-600' : 'text-emerald-600'
                              }`}>
                                {attente ? '—' : `${ecartPct > 0 ? `+${toFixedFr(ecartPct, 1)}` : toFixedFr(ecartPct, 1)}%`}
                              </td>
                              <td className="p-3 text-center">
                                <span className={`inline-flex px-2 py-0.5 border text-[10px] font-black uppercase rounded ${
                                  attente ? 'bg-slate-100 text-slate-500 border-slate-200'
                                  : suspect ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : fiab.label === 'FIABLE' ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                                }`}>
                                  {attente ? 'EN ATTENTE' : suspect ? 'ALERTE' : fiab.label === 'ALERTE' ? 'SOUS-DÉCLARÉ' : fiab.label}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {systematicAnomalies.length > 0 && (
                  <div className="space-y-3 mb-6">
                    {systematicAnomalies.map((anom, idx) => (
                      <div key={idx} className="bg-rose-50 border border-rose-300 text-rose-800 p-4 rounded-xl flex items-start gap-3 shadow-sm">
                        <AlertOctagon className="w-5 h-5 shrink-0 text-rose-600" />
                        <div>
                          <h3 className="text-xs font-black uppercase tracking-wider text-rose-700">
                            ANOMALIE SYSTÉMATIQUE — {anom.chantierName}
                          </h3>
                          <p className="text-[10px] mt-1 text-rose-600 uppercase tracking-wide font-bold">
                            Déclare systématiquement plus que le réalisé réel. {anom.consecutiveMonths} mois consécutifs d'excédent détecté. Audit physique requis.
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-8">
                  <h3 className="text-[#b8860b] text-[11px] font-black uppercase tracking-widest mb-4">
                    Historique de Fiabilité — 6 derniers mois
                  </h3>
                  <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
                    {sortedHistory.map((hist, idx) => {
                      // Un seul calcul de production par mois (sorti du reduce pour éviter N recalculs).
                      const hProdMap = getMonthlyProductionByChantier(hist.mois);
                      const histTotalPlatef = (hist.chantiers || []).reduce((s, c) => s + (hProdMap[c.chantierId] || 0), 0);
                      const histGeo = Number(hist.totalMetrageGeometre) || 0;
                      // Mois sans métrage géomètre signé OU sans aucun registre scellé sur ses chantiers → pas de score de fiabilité
                      // (comparer un relevé géomètre à 0 m de registres donnerait un faux « -100 % »).
                      const histAttente = histGeo <= 0 || histTotalPlatef <= 0;
                      const histSansRegistre = histGeo > 0 && histTotalPlatef <= 0;
                      const histEcartPct = computeEcartPctActual(histGeo, histTotalPlatef);
                      const histFiab = getFiabiliteLabel(histEcartPct);

                      return (
                        <div key={idx} className="bg-white border border-slate-200 rounded-xl p-3 text-center shadow-sm">
                          <div className="text-slate-400 text-[10px] font-black uppercase">
                            {monthLabelFr(hist.mois)}
                          </div>
                          <div className={`text-sm font-black mt-1 ${
                            histAttente ? 'text-slate-400'
                            : histEcartPct > SEUIL_SUSPECT ? 'text-rose-600' : histEcartPct > SEUIL_FIABLE_MAX ? 'text-amber-600' : 'text-emerald-600'
                          }`}>
                            {histAttente ? '—' : `${histEcartPct > 0 ? `+${toFixedFr(histEcartPct, 1)}` : toFixedFr(histEcartPct, 1)}%`}
                          </div>
                          <div className="mt-2">
                            <span className={`px-1.5 py-0.5 text-[9px] font-black uppercase rounded border ${
                              histAttente ? 'bg-slate-100 text-slate-500 border-slate-200'
                              : histEcartPct > SEUIL_SUSPECT ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : histFiab.label === 'FIABLE' ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}>
                              {histSansRegistre ? 'SANS REGISTRE' : histAttente ? 'EN ATTENTE' : histEcartPct > SEUIL_SUSPECT ? 'ALERTE' : histFiab.label === 'ALERTE' ? 'SOUS-DÉCLARÉ' : histFiab.label}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'explosifs' && (
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
              <input
                type="month"
                value={explosifsMonth}
                onChange={(e) => setExplosifsMonth(e.target.value)}
                className="bg-white border border-slate-200 text-[#b8860b] text-[11px] font-black rounded-xl px-4 py-2.5 outline-none shadow-sm"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                <span className="text-slate-400 text-[10px] font-black uppercase tracking-wider">ANFO Consommé</span>
                <div className="text-slate-800 text-2xl font-black mt-1">
                  {toFixedFr(expStats.monthlyAnfo, 0)} kg
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                <span className="text-slate-400 text-[10px] font-black uppercase tracking-wider">Tovex Consommé</span>
                <div className="text-slate-800 text-2xl font-black mt-1">
                  {toFixedFr(expStats.monthlyTovex, 1)} kg
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                <span className="text-slate-400 text-[10px] font-black uppercase tracking-wider">Amorces Utilisées</span>
                <div className="text-slate-800 text-2xl font-black mt-1">
                  {expStats.monthlyAmorces} u
                </div>
              </div>

              <div className="bg-white border border-amber-200 rounded-xl p-4 shadow-sm">
                <span className="text-amber-700 text-[10px] font-black uppercase tracking-wider">Ratio Moyen ANFO / Mètre</span>
                <div className="text-amber-800 text-2xl font-black mt-1">
                  {toFixedFr(expStats.avgAnfoPerMeter, 2)} kg/m
                </div>
              </div>
            </div>

            {/* Indicateurs de foration et de minage — uniquement des valeurs calculées à partir des registres scellés */}
            {(() => {
              const sumReal = explosifsHistory.reduce((s, d) => s + d.totalMeterageRealised, 0);
              const sumPlan = explosifsHistory.reduce((s, d) => s + d.totalMeteragePlanned, 0);
              const forageRate = rateOf(sumReal, sumPlan);
              const forageTone = rateTone(forageRate);
              const ES = expStats.ecartState;
              return (
                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm mb-6">
                  <h3 className="text-slate-800 text-xs font-black uppercase tracking-widest mb-4 border-b border-slate-100 pb-2 flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#8B0000]" />
                    Analyse de foration et de minage
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl">
                      <span className="text-slate-400 text-[10px] uppercase font-black tracking-wider block">Réalisation du forage (réalisé ÷ prévu)</span>
                      <div className={`text-lg font-black mt-1 ${forageTone === 'ok' ? 'text-emerald-600' : forageTone === 'warn' ? 'text-amber-600' : forageTone === 'bad' ? 'text-rose-600' : 'text-slate-500'}`}>
                        {rateLabel(forageRate)}
                      </div>
                      <p className="text-[9px] text-slate-400 font-bold tracking-wide mt-1">
                        {expStats.monthlyRounds} volées tirées · {toFixedFr(sumReal, 1)} m réalisés sur {toFixedFr(sumPlan, 1)} m prévus (planning de la veille de chaque jour)
                      </p>
                    </div>

                    <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl">
                      <span className="text-slate-400 text-[10px] uppercase font-black tracking-wider block">ANFO par volée tirée</span>
                      <div className="text-[#8B0000] text-lg font-black mt-1">
                        {expStats.monthlyRounds > 0 ? `${toFixedFr(expStats.monthlyAnfo / expStats.monthlyRounds, 1)} kg` : '—'}
                      </div>
                      <p className="text-[9px] text-slate-400 font-bold tracking-wide mt-1">
                        Moyenne du mois — les volées ratées ne comptent pas
                      </p>
                    </div>

                    <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl">
                      <span className="text-slate-400 text-[10px] uppercase font-black tracking-wider block">Chargement vs théorique</span>
                      <div className="mt-1.5 flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${ES === 'normal' ? 'bg-emerald-500' : ES === 'sur' ? 'bg-rose-500' : ES === 'sous' ? 'bg-amber-500' : 'bg-slate-300'}`} />
                        <span className={`text-xs font-black uppercase ${ES === 'normal' ? 'text-emerald-700' : ES === 'sur' ? 'text-rose-700' : ES === 'sous' ? 'text-amber-700' : 'text-slate-500'}`}>
                          {EXPLOSIFS_ECART_LABEL[ES]}
                        </span>
                      </div>
                      <p className="text-[9px] text-slate-400 font-bold tracking-wide mt-1">
                        {expStats.ecartPct === null
                          ? 'Gabarit des chantiers inconnu ou aucune volée tirée'
                          : `Écart de ${expStats.ecartPct > 0 ? '+' : ''}${toFixedFr(expStats.ecartPct, 1)} % · tolérance ± ${EXPLOSIFS_ECART_TOLERANCE_PCT} %`}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm mb-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-slate-800 text-xs font-black uppercase tracking-widest">
                  Comparaison réel vs théorique (ANFO)
                </h3>
                <span className={`px-2.5 py-1 text-[10px] font-black rounded uppercase border ${
                  expStats.ecartState === 'normal'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : expStats.ecartState === 'sur'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : expStats.ecartState === 'sous'
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-slate-50 text-slate-500 border-slate-200'
                }`}>
                  Écart : {EXPLOSIFS_ECART_LABEL[expStats.ecartState]}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
                <div className="space-y-1.5 text-xs font-bold text-slate-700">
                  <div className="flex justify-between pb-1 border-b border-slate-100">
                    <span className="text-slate-400">Consommation réelle :</span>
                    <span className="text-slate-800 font-extrabold">{fmtNum(expStats.knownAnfo, 0)} kg</span>
                  </div>
                  <div className="flex justify-between pb-1 border-b border-slate-100">
                    <span className="text-slate-400">Consommation théorique :</span>
                    <span className="text-slate-500">{fmtNum(expStats.theorique, 0)} kg</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Écart de consommation :</span>
                    {expStats.ecartPct === null ? (
                      <span className="font-black text-slate-400">—</span>
                    ) : (
                      <span className={`font-black ${expStats.ecartState === 'normal' ? 'text-emerald-600' : expStats.ecartState === 'sur' ? 'text-rose-600' : 'text-amber-600'}`}>
                        {expStats.ecart > 0 ? '+' : ''}{fmtNum(expStats.ecart, 0)} kg ({expStats.ecartPct > 0 ? '+' : ''}{toFixedFr(expStats.ecartPct, 1)}%)
                      </span>
                    )}
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl col-span-2">
                  <p className="text-slate-500 text-[10px] leading-relaxed font-semibold">
                    Le théorique additionne, pour chaque volée tirée, l'ANFO du calcul technique correspondant à sa galerie (9 m² / 12 m²) et à sa barre (1,8 m / 2,4 m). Tolérance : ± {EXPLOSIFS_ECART_TOLERANCE_PCT} %.
                    {expStats.unknownRounds > 0 && ` ${expStats.unknownRounds} volée${expStats.unknownRounds > 1 ? 's' : ''} dont le gabarit est inconnu ${expStats.unknownRounds > 1 ? 'sont exclues' : 'est exclue'} de la comparaison.`}
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-slate-800 text-xs font-black uppercase tracking-widest">
                  Évolution de la Consommation d'Explosifs
                </h3>
                <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">
                  ANFO à gauche · TOVEX et amorces à droite
                </span>
              </div>
              <div className="h-[200px] w-full">
                <ResponsiveContainer width="100%" height={200}>
                  <LineChart data={dailyRows}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="short" tick={{ fill: '#64748b', fontSize: 10 }} />
                    <YAxis yAxisId="anfo" tick={{ fill: '#64748b', fontSize: 10 }} />
                    <YAxis yAxisId="autres" orientation="right" tick={{ fill: '#64748b', fontSize: 10 }} />
                    <Tooltip formatter={chartTooltipFormatter} contentStyle={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }} labelStyle={{ color: '#0f172a' }} />
                    <Legend wrapperStyle={{ fontSize: '10px' }} />
                    <Line yAxisId="anfo" type="monotone" dataKey="anfo" name="ANFO (kg)" stroke="#f43f5e" strokeWidth={2} dot={{ r: 2 }} />
                    <Line yAxisId="autres" type="monotone" dataKey="tovex" name="TOVEX (kg)" stroke="#f97316" strokeWidth={2} dot={{ r: 2 }} />
                    <Line yAxisId="autres" type="monotone" dataKey="amorces" name="Amorces (u)" stroke="#06b6d4" strokeWidth={2} dot={{ r: 2 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden mt-6 shadow-sm">
              <div className="p-4 border-b border-slate-200 bg-slate-50">
                <h3 className="text-slate-800 text-xs font-black uppercase tracking-widest">
                  Détail de la Consommation Journalière
                </h3>
              </div>
              <div className="overflow-x-auto scrollbar-thin overscroll-x-contain">
                <table className="w-full text-left border-collapse min-w-[540px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black tracking-wider uppercase text-slate-500">
                      <th className="p-3">Date</th>
                      <th className="p-3 text-right">ANFO <span className="normal-case">(kg)</span></th>
                      <th className="p-3 text-right">TOVEX <span className="normal-case">(kg)</span></th>
                      <th className="p-3 text-right">Amorces</th>
                      <th className="p-3 text-right">ANFO par mètre <span className="normal-case">(kg/m)</span></th>
                      <th className="p-3 text-center">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dailyRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/50 transition-colors">
                        <td className="p-3 text-slate-800 text-[11px] font-black uppercase">
                          {row.date}
                        </td>
                        <td className="p-3 text-right font-mono text-[11px] text-slate-600">
                          {toFixedFr(row.anfo, 0)} kg
                        </td>
                        <td className="p-3 text-right font-mono text-[11px] text-slate-600">
                          {toFixedFr(row.tovex, 1)} kg
                        </td>
                        <td className="p-3 text-right font-mono text-[11px] text-slate-600">
                          {row.amorces} u
                        </td>
                        <td className="p-3 text-right font-mono text-[11px] text-[#b8860b] font-bold">
                          {row.ratio === null ? '—' : `${toFixedFr(row.ratio, 2)} kg/m`}
                        </td>
                        <td className="p-3 text-center">
                          <span className={`inline-flex px-2 py-0.5 text-[9px] font-black uppercase rounded ${
                            row.statusLabel === 'SCELLÉ'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}>
                            {row.statusLabel}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {dailyRows.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-slate-400 font-bold text-[10px] uppercase">
                          Aucune donnée pour {monthLabelFr(explosifsMonth)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'rapport' && (
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
              <input
                type="month"
                value={rapportMonth}
                onChange={(e) => setRapportMonth(e.target.value)}
                className="bg-white border border-slate-200 text-[#b8860b] text-[11px] font-black rounded-xl px-4 py-2.5 outline-none shadow-sm"
              />
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm max-w-2xl mx-auto text-center space-y-6">
              <FileText className="w-10 h-10 text-slate-300 mx-auto" />
              <div>
                <h3 className="text-[#b8860b] text-sm font-black uppercase tracking-wider">
                  Génération du Rapport Mensuel Officiel
                </h3>
                <p className="text-slate-500 text-[11px] font-semibold mt-1">
                  Générez un rapport de production consolidé au format PDF prêt à imprimer ou enregistrer.
                </p>
              </div>

              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 text-left space-y-2.5 max-w-md mx-auto text-[11px] font-bold">
                <div className="flex justify-between pb-1.5 border-b border-slate-200">
                  <span className="text-slate-400">Mois sélectionné :</span>
                  <span className="text-slate-800 uppercase font-black">{monthLabelFr(rapportMonth)}</span>
                </div>
                <div className="flex justify-between pb-1.5 border-b border-slate-200">
                  <span className="text-slate-400">Données de production :</span>
                  <span className="text-slate-700 font-extrabold">{rapportHistory.length} jours analysés ({rapportHistory.filter(d => d.status === 'scelle').length} scellés)</span>
                </div>
                <div className="flex justify-between pb-1.5 border-b border-slate-200">
                  <span className="text-slate-400">Attachements géomètre (SMI) :</span>
                  <span className={rapportAttachement ? 'text-emerald-700' : 'text-amber-700'}>
                    {rapportAttachement ? 'Saisis (officiel)' : 'Non saisis (métrage plateforme)'}
                  </span>
                </div>
                {rapportAttachement && (
                  <div className="flex justify-between text-emerald-700 text-[10px] uppercase font-black">
                    <span>Métrage officiel géomètre :</span>
                    <span className="normal-case">{toFixedFr((Number(rapportAttachement.totalMetrageGeometre) || 0), 1)} m</span>
                  </div>
                )}
              </div>

              <div>
                <button
                  onClick={generateMonthlyReport}
                  disabled={generatingPDF}
                  className="px-8 py-4 bg-[#ffd700] text-[#0f172a] text-[12px] font-black uppercase tracking-widest rounded-2xl hover:bg-yellow-300 transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {generatingPDF ? 'Génération...' : 'Générer le rapport mensuel (PDF)'}
                </button>
              </div>
            </div>

            {/* Interactive Preview Panel of the Monthly Report */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-md max-w-4xl mx-auto mt-6">
              <h3 className="text-slate-800 text-xs font-black uppercase tracking-widest mb-4 border-b border-slate-100 pb-2 flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#00A0E3]" />
                Aperçu des indicateurs — {monthLabelFr(rapportMonth)}
              </h3>
              
              {(() => {
                const totalMeters = rapportHistory.reduce((s, d) => s + d.totalMeterageRealised, 0);
                const totalMetersPlan = rapportHistory.reduce((s, d) => s + d.totalMeteragePlanned, 0);
                const totalWagons = rapportHistory.reduce((s, d) => s + d.totalWagonsRealised, 0);
                const rate = rateOf(totalMeters, totalMetersPlan);
                const tone = rateTone(rate);
                const nbSealed = rapportHistory.filter(d => d.status === 'scelle').length;
                return (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                      <div className="bg-slate-50 border border-slate-200/85 p-4 rounded-xl text-center">
                        <span className="text-slate-400 text-[10px] uppercase font-black tracking-wider block">Avancement réalisé</span>
                        <div className="text-[#00A0E3] text-xl font-black mt-1">{toFixedFr(totalMeters, 1)} m</div>
                        <p className="text-[9px] text-slate-400 font-bold uppercase tracking-wider mt-1">
                          Cumul sur {nbSealed} jour{nbSealed > 1 ? 's' : ''} scellé{nbSealed > 1 ? 's' : ''}
                        </p>
                      </div>

                      <div className="bg-slate-50 border border-slate-200/85 p-4 rounded-xl text-center">
                        <span className="text-slate-400 text-[10px] uppercase font-black tracking-wider block">Prévu</span>
                        <div className="text-slate-700 text-xl font-black mt-1">{toFixedFr(totalMetersPlan, 1)} m</div>
                        <p className="text-[9px] text-slate-400 font-bold uppercase tracking-wider mt-1">
                          Métrage prévu par les plannings des jours analysés
                        </p>
                      </div>

                      <div className="bg-slate-50 border border-slate-200/85 p-4 rounded-xl text-center">
                        <span className="text-slate-400 text-[10px] uppercase font-black tracking-wider block">Taux de réalisation</span>
                        <div className={`text-xl font-black mt-1 ${tone === 'ok' ? 'text-emerald-600' : tone === 'warn' ? 'text-amber-600' : tone === 'bad' ? 'text-rose-600' : 'text-slate-500'}`}>
                          {rate === null ? '—' : `${toFixedFr(rate, 1)}%`}
                        </div>
                        <p className="text-[9px] text-slate-400 font-bold uppercase tracking-wider mt-1">
                          Réalisé ÷ prévu (vert ≥ 100 %, orange 80–99 %, rouge &lt; 80 %)
                        </p>
                      </div>

                      <div className="bg-slate-50 border border-slate-200/85 p-4 rounded-xl text-center">
                        <span className="text-slate-400 text-[10px] uppercase font-black tracking-wider block">Wagons extraits</span>
                        <div className="text-amber-600 text-xl font-black mt-1">{totalWagons} wagons</div>
                        <p className="text-[9px] text-slate-400 font-bold uppercase tracking-wider mt-1">
                          Wagons des registres scellés
                        </p>
                      </div>
                    </div>

                    {/* Progression de l'objectif du mois */}
                    <div className="space-y-2 bg-slate-50 border border-slate-200/80 p-4 rounded-xl">
                      <div className="flex justify-between text-[10px] font-black text-slate-700 uppercase">
                        <span>Progression du prévu</span>
                        <span className="normal-case">{toFixedFr(totalMeters, 1)} m sur {toFixedFr(totalMetersPlan, 1)} m</span>
                      </div>
                      <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${RATE_BAR[tone]}`}
                          style={{ width: `${rate !== null ? Math.min(100, rate) : 0}%` }}
                        />
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        )}

        {activeTab === 'comparaison' && (
          <div className="space-y-6 animate-fadeIn">
            {/* Titre & Description du Cockpit de Comparaison */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-[#b8860b] font-black text-base uppercase tracking-wider flex items-center gap-2">
                  <BarChart3 className="w-4 h-4" /> Comparaison Inter-Mois & Cockpit Prédictif
                </h2>
                <p className="text-slate-400 text-[10px] font-bold uppercase tracking-widest mt-0.5">
                  Analyse d'évolution, détection de dérive et simulateur de rendement technique
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-sans">Métrique active :</span>
                <select
                  value={comparisonMetric}
                  onChange={(e) => setComparisonMetric(e.target.value as any)}
                  className="bg-white border border-slate-200 text-[#b8860b] text-[11px] font-black rounded-xl px-4 py-2 outline-none shadow-sm font-sans"
                >
                  <option value="meters">Métrages (Géomètre vs Déclaré)</option>
                  <option value="explosives">Consommation d'Explosifs (ANFO kg)</option>
                  <option value="efficiency">ANFO par mètre (kg/m)</option>
                  <option value="extraction">Volume d'Extraction (Wagons)</option>
                </select>
              </div>
            </div>

            {/* Section 1 : Graphique Recharts interactif d'évolution */}
            <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h3 className="text-slate-800 font-black text-[12px] uppercase tracking-wider">
                    {comparisonMetric === 'meters' && "Écart Métrage Déclaré vs Mesure Géomètre Officielle"}
                    {comparisonMetric === 'explosives' && "Consommation d'ANFO par mois de clôture"}
                    {comparisonMetric === 'efficiency' && "Évolution de l'ANFO consommé par mètre foré"}
                    {comparisonMetric === 'extraction' && "Wagons extraits par mois de clôture (1 wagon = 1 tonne)"}
                  </h3>
                  <p className="text-slate-400 text-[10px] font-semibold uppercase tracking-wider mt-0.5">
                    6 derniers attachements géomètre + mois en cours · registres scellés uniquement · un trou = donnée absente (pas zéro)
                  </p>
                </div>
                <div className="flex gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-slate-200 text-[10px] font-black text-slate-500 bg-slate-50 uppercase tracking-wider">
                    <span className="w-2 h-2 rounded-full bg-[#b8860b]"></span>
                    Tendance
                  </span>
                </div>
              </div>

              <div className="h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={comparisonChartData}
                    margin={{ top: 10, right: 30, left: 10, bottom: 10 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis 
                      dataKey="month" 
                      stroke="#94a3b8" 
                      fontSize={10} 
                      fontWeight="bold"
                      tickFormatter={(v) => {
                        const parts = v.split('-');
                        if (parts.length === 2) {
                          const mNames = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];
                          const idx = parseInt(parts[1], 10) - 1;
                          return `${mNames[idx]} ${parts[0]}`;
                        }
                        return v;
                      }}
                    />
                    <YAxis stroke="#94a3b8" fontSize={10} fontWeight="bold" tickFormatter={(v) => fmtNum(Number(v))} />
                    <Tooltip formatter={chartTooltipFormatter} 
                      contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '12px', color: '#fff', fontSize: '11px', fontFamily: 'monospace' }}
                      labelClassName="text-amber-400 font-bold"
                    />
                    <Legend wrapperStyle={{ fontSize: '10px', fontWeight: 'bold' }} />
                    
                    {comparisonMetric === 'meters' && (
                      <>
                        <Line name="Métrage Déclaré (m)" type="monotone" dataKey="declaredMeters" stroke="#3b82f6" strokeWidth={3} dot={{ r: 4 }} />
                        <Line name="Métrage Validé Géomètre (m)" type="monotone" dataKey="geometreMeters" stroke="#b8860b" strokeWidth={3} dot={{ r: 4 }} />
                      </>
                    )}

                    {comparisonMetric === 'explosives' && (
                      <Line name="ANFO Consommé (kg)" type="monotone" dataKey="anfo" stroke="#ef4444" strokeWidth={3} dot={{ r: 4 }} />
                    )}

                    {comparisonMetric === 'efficiency' && (
                      <Line name="ANFO par mètre (kg/m)" type="monotone" dataKey="specificCharge" stroke="#10b981" strokeWidth={3} dot={{ r: 4 }} />
                    )}

                    {comparisonMetric === 'extraction' && (
                      <Line name="Wagons Extraits (u)" type="monotone" dataKey="wagons" stroke="#f59e0b" strokeWidth={3} dot={{ r: 4 }} />
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Section 2 : Tableau Comparatif Analytique complet */}
            <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-sm">
              <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex justify-between items-center">
                <h3 className="text-slate-800 font-black text-xs uppercase tracking-wider flex items-center gap-1.5">
                  <ClipboardList className="w-4 h-4" /> Tableau de Bord Synthétique Comparatif
                </h3>
                <span className="text-[10px] font-bold uppercase text-slate-400 font-mono">Mois de clôture · registres scellés</span>
              </div>
              <div className="overflow-x-auto scrollbar-thin overscroll-x-contain">
                <table className="w-full text-left border-collapse min-w-[720px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/50 text-[10px] font-black uppercase tracking-widest text-slate-500">
                      <th className="px-6 py-3">Mois d'exploitation</th>
                      <th className="px-6 py-3 text-right">Métrage Déclaré</th>
                      <th className="px-6 py-3 text-right">Métrage Validé</th>
                      <th className="px-6 py-3 text-right">Écart Déclaration</th>
                      <th className="px-6 py-3 text-right">ANFO Consommé</th>
                      <th className="px-6 py-3 text-right">ANFO par mètre</th>
                      <th className="px-6 py-3 text-right">Wagons</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[10.5px] font-semibold text-slate-700">
                    {comparisonData.map((item, idx, arr) => {
                      const prevItem = idx > 0 ? arr[idx - 1] : null;
                      
                      // Calculate trend for declared meters
                      // Tendance : uniquement entre deux mois avec registres scellés, et jamais pour le mois en cours
                      // (partiel, il serait comparé à un mois complet). Variation relative de ±5 % pour parler de hausse/baisse.
                      let trend: 'up' | 'down' | 'flat' | '' = "";
                      let trendColor = "text-slate-400";
                      if (prevItem && prevItem.hasDeclared && item.hasDeclared && !item.isCurrent && prevItem.declaredMeters > 0) {
                        const relDiff = (item.declaredMeters - prevItem.declaredMeters) / prevItem.declaredMeters;
                        if (relDiff > 0.05) {
                          trend = "up";
                          trendColor = "text-emerald-500";
                        } else if (relDiff < -0.05) {
                          trend = "down";
                          trendColor = "text-rose-500";
                        } else {
                          trend = "flat";
                        }
                      }

                      return (
                        <tr key={item.month} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-6 py-3.5 font-bold uppercase">
                            {monthLabelFr(item.month)}
                            {item.isCurrent && <span className="ml-1.5 normal-case text-[9px] font-black text-amber-600 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">en cours</span>}
                            {item.hasDeclared && <span className="block normal-case text-[9px] font-semibold text-slate-400">{item.daysCount} registre{item.daysCount > 1 ? 's' : ''} scellé{item.daysCount > 1 ? 's' : ''}</span>}
                          </td>
                          <td className="px-6 py-3.5 text-right font-bold">
                            <span className={`inline-block mr-1 align-middle ${trendColor}`}>{trend === 'up' ? <TrendingUp className="w-3.5 h-3.5 inline" /> : trend === 'down' ? <TrendingDown className="w-3.5 h-3.5 inline" /> : trend === 'flat' ? <Minus className="w-3.5 h-3.5 inline" /> : null}</span>
                            {item.hasDeclared ? `${toFixedFr(item.declaredMeters, 1)} m` : <span className="text-slate-400 font-normal">Aucun registre scellé</span>}
                          </td>
                          <td className="px-6 py-3.5 text-right font-extrabold text-[#b8860b]">
                            {item.hasGeo ? `${toFixedFr(item.geometreMeters, 1)} m` : 'Non saisi'}
                          </td>
                          <td className="px-6 py-3.5 text-right">
                            {item.gap !== null && item.gapPct !== null ? (
                              <span className={`px-2 py-0.5 rounded text-[10px] font-black border ${
                                Math.abs(item.gapPct) <= SEUIL_FIABLE_MAX
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                                  : Math.abs(item.gapPct) <= SEUIL_SUSPECT
                                  ? 'bg-amber-50 text-amber-700 border-amber-100'
                                  : 'bg-rose-50 text-rose-700 border-rose-100'
                              }`}>
                                {item.gap > 0 ? '+' : ''}{toFixedFr(item.gap, 1)} m ({item.gapPct > 0 ? '+' : ''}{toFixedFr(item.gapPct, 1)}%)
                              </span>
                            ) : (
                              <span className="text-slate-400 font-normal">{item.hasGeo ? '—' : 'En attente du géomètre'}</span>
                            )}
                          </td>
                          <td className="px-6 py-3.5 text-right font-mono text-slate-600">
                            {item.hasDeclared ? `${fmtNum(item.anfo)} kg` : '—'}
                          </td>
                          <td className="px-6 py-3.5 text-right font-mono font-bold">
                            {item.specificCharge !== null ? `${toFixedFr(item.specificCharge, 2)} kg/m` : '—'}
                          </td>
                          <td className="px-6 py-3.5 text-right font-mono font-extrabold text-slate-800">
                            {item.hasDeclared ? fmtNum(item.wagons) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Section 3 : Le Cockpit Décisionnel / Diagnostic de Dérive */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Alerte Dérive & Plan d'Action */}
              <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-4">
                    <Target className="w-5 h-5 text-[#b8860b]" />
                    <h3 className="text-slate-800 font-black text-xs uppercase tracking-wider font-sans">
                      Analyse de Dérive de Déclaration (Audit de Cohérence)
                    </h3>
                  </div>
                  <div className="text-slate-600 text-xs leading-relaxed space-y-3 font-medium">
                    <p>
                      Le contrôle de cohérence compare le métrage déclaré dans les registres scellés au métrage validé par le géomètre. Seuil de vigilance : <strong>{SEUIL_FIABLE_MAX} %</strong> · seuil critique : <strong>{SEUIL_SUSPECT} %</strong> (écart positif = sur-déclaration, négatif = sous-déclaration).
                    </p>
                    {(() => {
                      // Seuls les mois réellement comparables (registres scellés ET mesure géomètre) entrent dans le diagnostic.
                      const comparison = comparisonData.filter(item => item.gapPct !== null && item.gap !== null);
                      if (comparison.length === 0) {
                        return (
                          <p className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-slate-500 font-semibold">
                            Aucun mois ne dispose à la fois de registres scellés et d'un attachement géomètre : le diagnostic de dérive est impossible pour l'instant.
                          </p>
                        );
                      }

                      const lastMonth = comparison[comparison.length - 1];
                      const gapPct = lastMonth.gapPct as number;
                      const gap = lastMonth.gap as number;
                      const absPct = Math.abs(gapPct);
                      const tone: 'ok' | 'warn' | 'bad' = absPct <= SEUIL_FIABLE_MAX ? 'ok' : absPct <= SEUIL_SUSPECT ? 'warn' : 'bad';
                      const over = gap > 0;

                      return (
                        <div className="space-y-3">
                          <div className={`p-4 rounded-2xl border ${
                            tone === 'bad'
                              ? 'bg-rose-50/50 border-rose-200 text-rose-950'
                              : tone === 'warn'
                              ? 'bg-amber-50/50 border-amber-200 text-amber-950'
                              : 'bg-emerald-50/50 border-emerald-200 text-emerald-950'
                          }`}>
                            <div className="font-black uppercase text-[10px] tracking-wider mb-1 flex items-center gap-1.5">
                              {tone === 'bad' ? 'ALERTE DE DÉRIVE DÉTECTÉE' : tone === 'warn' ? 'ÉCART À SURVEILLER' : 'COHÉRENCE CONFORME'}
                            </div>
                            <p className="text-[11px] leading-relaxed">
                              {monthLabelFr(lastMonth.month)} : écart de <strong>{gapPct > 0 ? '+' : ''}{toFixedFr(gapPct, 1)}%</strong> ({gap > 0 ? '+' : ''}{toFixedFr(gap, 1)} m, {over ? 'sur-déclaration' : 'sous-déclaration'}) sur {lastMonth.daysCount} registre{lastMonth.daysCount > 1 ? 's' : ''} scellé{lastMonth.daysCount > 1 ? 's' : ''}.
                              {tone === 'bad'
                                ? ` L'écart dépasse le seuil critique de ${SEUIL_SUSPECT} %.`
                                : tone === 'warn'
                                ? ` L'écart dépasse le seuil de vigilance de ${SEUIL_FIABLE_MAX} % sans atteindre le seuil critique.`
                                : ` L'écart reste sous ${SEUIL_FIABLE_MAX} % : les déclarations concordent avec le relevé du géomètre.`}
                              {lastMonth.isCurrent && ' Mois en cours : comparaison partielle tant que la période n\'est pas clôturée.'}
                            </p>
                          </div>

                          {tone !== 'ok' && (
                            <div className="space-y-1.5">
                              <h4 className="text-[10px] font-black uppercase text-slate-700 tracking-wider">Vérifications à mener :</h4>
                              <ul className="list-disc pl-5 space-y-1 text-slate-500 text-[11px]">
                                {over ? (
                                  <>
                                    <li>Comparer chantier par chantier le métrage déclaré et l'attachement du géomètre (onglet Attachements).</li>
                                    <li>Contrôler sur le terrain les chantiers où l'écart est le plus fort.</li>
                                  </>
                                ) : (
                                  <>
                                    <li>Vérifier d'abord qu'aucun registre du mois n'est resté non scellé ou absent (les métrages non scellés ne sont pas comptés).</li>
                                    <li>Puis comparer chantier par chantier avec l'attachement du géomètre (onglet Attachements).</li>
                                  </>
                                )}
                              </ul>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {/* Simulateur Technique de Rendement Mensuel */}
              <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-4">
                    <Settings className="w-5 h-5 text-slate-400" />
                    <h3 className="text-slate-800 font-black text-xs uppercase tracking-wider font-sans">
                      Simulateur Technique de Rendement Mensuel
                    </h3>
                  </div>
                  
                  <p className="text-slate-500 text-[10.5px] font-medium leading-relaxed mb-3">
                    Simulation « et si » : les curseurs partent des valeurs réelles du dernier mois de clôture complet (registres scellés). Ce sont des hypothèses ajustables, pas des données réelles.
                  </p>
                  {simRef ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-4 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-[10px] font-semibold text-slate-600">
                      <span>
                        Référence {monthLabelFr(simRef.month)}{simRef.partial ? ' (mois en cours, partiel)' : ''} : {fmtNum(simRef.rounds)} volées · {toFixedFr(simRef.advancePerRound, 2)} m/volée · {toFixedFr(simRef.kgPerMeter, 1)} kg/m
                      </span>
                      <button
                        type="button"
                        onClick={() => { setSimVoleesIn(null); setSimLongueurIn(null); setSimSuccesIn(null); setSimChargeIn(null); }}
                        className="text-[#b8860b] font-black uppercase tracking-wider hover:underline"
                      >
                        Revenir au réel
                      </button>
                    </div>
                  ) : (
                    <p className="mb-4 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[10px] font-semibold text-amber-800">
                      Aucun registre scellé avec des volées : valeurs d'exemple, à ajuster.
                    </p>
                  )}

                  <div className="space-y-4">
                    {/* Slider 1: Volées cibles */}
                    <div>
                      <div className="flex justify-between text-[10.5px] font-bold text-slate-700 mb-1.5">
                        <span>Nombre de volées par mois</span>
                        <span className="text-[#b8860b] font-black">{fmtNum(simVolees)} volées</span>
                      </div>
                      <input 
                        type="range" 
                        min="10" 
                        max={Math.max(300, Math.ceil(simVolees * 1.5))} 
                        value={simVolees} 
                        onChange={(e) => setSimVoleesIn(Number(e.target.value))}
                        className="w-full accent-[#b8860b] h-1.5 bg-slate-100 rounded-lg cursor-pointer"
                      />
                    </div>

                    {/* Slider 2: Longueur de volée */}
                    <div>
                      <div className="flex justify-between text-[10.5px] font-bold text-slate-700 mb-1.5">
                        <span>Avancement moyen par volée</span>
                        <span className="text-[#b8860b] font-black">{toFixedFr(simLongueur, 1)} m</span>
                      </div>
                      <input 
                        type="range" 
                        min="1.0" 
                        max="4.0" 
                        step="0.1"
                        value={simLongueur} 
                        onChange={(e) => setSimLongueurIn(Number(e.target.value))}
                        className="w-full accent-[#b8860b] h-1.5 bg-slate-100 rounded-lg cursor-pointer"
                      />
                    </div>

                    {/* Slider 3: Taux de réussite de volée */}
                    <div>
                      <div className="flex justify-between text-[10.5px] font-bold text-slate-700 mb-1.5">
                        <span>Part des volées qui atteignent cet avancement</span>
                        <span className="text-[#b8860b] font-black">{simSucces}%</span>
                      </div>
                      <input 
                        type="range" 
                        min="50" 
                        max="100" 
                        value={simSucces} 
                        onChange={(e) => setSimSuccesIn(Number(e.target.value))}
                        className="w-full accent-[#b8860b] h-1.5 bg-slate-100 rounded-lg cursor-pointer"
                      />
                    </div>

                    {/* Slider 4: Charge explosive */}
                    <div>
                      <div className="flex justify-between text-[10.5px] font-bold text-slate-700 mb-1.5">
                        <span>Charge d'ANFO par mètre avancé</span>
                        <span className="text-[#b8860b] font-black">{toFixedFr(simChargeTarget, 1)} kg/m</span>
                      </div>
                      <input 
                        type="range" 
                        min="5" 
                        max={Math.max(60, Math.ceil(simChargeTarget * 1.5))} 
                        step="0.5"
                        value={simChargeTarget} 
                        onChange={(e) => setSimChargeIn(Number(e.target.value))}
                        className="w-full accent-[#b8860b] h-1.5 bg-slate-100 rounded-lg cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Résultat des calculs prédictifs */}
                  <div className="mt-6 pt-5 border-t border-slate-100 grid grid-cols-2 gap-4 font-sans">
                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 text-center">
                      <p className="text-[10px] text-slate-400 font-black uppercase tracking-wider">Avancement simulé</p>
                      <p className="text-xl font-black text-[#b8860b] mt-1">
                        {toFixedFr(simMetres, 1)} m
                      </p>
                      <p className="text-[9px] text-slate-500 mt-0.5 font-medium">
                        {simRef ? `${simMetres - simRef.meters >= 0 ? '+' : '−'}${toFixedFr(Math.abs(simMetres - simRef.meters), 1)} m vs réel ${monthLabelFr(simRef.month)}` : 'Mètres avancés simulés'}
                      </p>
                    </div>

                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 text-center">
                      <p className="text-[10px] text-slate-400 font-black uppercase tracking-wider">ANFO simulé</p>
                      <p className="text-xl font-black text-rose-600 mt-1">
                        {toFixedFr(simAnfoKg, 0)} kg
                      </p>
                      <p className="text-[9px] text-slate-500 mt-0.5 font-medium">
                        {simRef ? `${simAnfoKg - simRef.anfo >= 0 ? '+' : '−'}${toFixedFr(Math.abs(simAnfoKg - simRef.anfo), 0)} kg vs réel ${monthLabelFr(simRef.month)}` : 'ANFO requis simulé'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
