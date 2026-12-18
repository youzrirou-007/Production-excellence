import { usePresentationMode, PresentationButton, PresentationBar, PRESENTATION_WRAPPER } from '../components/dt/PresentationMode';
import React, { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react';

const MonthlyCompare = lazy(() => import('../components/dt/MonthlyCompare').then(m => ({ default: m.MonthlyCompare })));
const SectorsCompare = lazy(() => import('../components/SectorsCompare').then(m => ({ default: m.SectorsCompare })));
const ShiftGallery = lazy(() => import('../components/dt/ShiftGallery').then(m => ({ default: m.ShiftGallery })));
const BlastReview = lazy(() => import('../components/dt/BlastReview').then(m => ({ default: m.BlastReview })));
const GonflagePanel = lazy(() => import('../components/dt/WatchBlocks').then(m => ({ default: m.GonflagePanel })));
const AlertsBoard = lazy(() => import('../components/dt/WatchBlocks').then(m => ({ default: m.AlertsBoard })));
const EngagementAudit = lazy(() => import('../components/dt/WatchBlocks').then(m => ({ default: m.EngagementAudit })));
const AttachementsView = lazy(() => import('../components/dt/AttachementsView').then(m => ({ default: m.AttachementsView })));
const ExplosifsView = lazy(() => import('../components/dt/ExplosifsView').then(m => ({ default: m.ExplosifsView })));
const ExplosifsParPersonne = lazy(() => import('../components/dt/ExplosifsParPersonne').then(m => ({ default: m.ExplosifsParPersonne })));
const CompareView = lazy(() => import('../components/dt/CompareView').then(m => ({ default: m.CompareView })));
const JournalDay = lazy(() => import('../components/dt/JournalDay').then(m => ({ default: m.JournalDay })));
const RhPodium = lazy(() => import('../components/dt/RhPodium').then(m => ({ default: m.RhPodium })));
// Outil de génération PDF embarqué directement dans le rapport mensuel exporté (fichier HTML autonome)
// pour ne plus dépendre d'un chargement depuis Internet (cdnjs) au moment du clic « Télécharger ».
import { calculateAssistantMinerStats } from '../lib/rhCalculations';
import { isDateInMonthPeriod, monthKeyForDate, getMonthPeriod, previousMonthKey, ClosuresMap } from '../lib/closurePeriods';
import { motion } from 'motion/react';
import {
  Home, ClipboardList, Ruler, Bomb, FileText, BarChart3, Pickaxe, Target, Gauge, History,
  TrendingUp, Timer, AlertTriangle, X, Award
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  collection,
  doc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  arrayUnion,
  writeBatch
} from 'firebase/firestore';
import { format } from 'date-fns';
import { toFixedFr, fmtNum } from '../lib/formatNumber';
import { serverNow, serverIso } from '../lib/serverClock';
import { buildAlignedDays, type AlignedDay } from '../lib/alignedDays';
import { buildDaySummaries, summarizeDay } from '../lib/daySummaries';
import { computeSectorAggregates, recordSectorOf, normalizeSectorName, rateOf, rateTone } from '../lib/sectorAggregates';
import { annexTotals, sondageMonthTable } from '../lib/annexReport';
import { typeBreakdown, typeBreakdownHtml } from '../lib/typeBreakdown';
import { annexTypesOf, chantierSection, chantierDoesMetrage, parseSection, type SectionM2 } from '../lib/operationTypes';

/** Section enregistrée dans l'attachement : '4', '9', '12' ou '' (sans section, jamais forcée). */
// Section d'un chantier d'attachement : toute section réelle (4, 9, 12 ou ajoutée dans l'Administration) ; jamais NS
// (le métrage des attachements est celui des avancements, cheminées et T28 — décision de Yahya).
const sectionKeyOf = (sec: SectionM2 | null): string => (sec !== null && sec > 0 ? String(sec) : '');
import { planningIdForProductionDate } from '../lib/plannedMeterage';
import { isSealedRegister } from '../lib/registerStatus';
import { collectBlastRows, totalsOf as blastTotalsOf, BLAST_SECTORS } from '../lib/blastReview';
import type { JournalDayData, JournalPoste, PosteStatus } from '../components/dt/JournalDay';
import { explosifsEcartState, EXPLOSIFS_ECART_TOLERANCE_PCT } from '../lib/explosifsDeviation';
import { addDaysStr, formatDateFr } from '../lib/wagonsTarget';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { detectMinageGapsForDoc, isResolvedStatus } from '../lib/nonRealisation';
import { generateOperationalAlerts } from '../lib/operationalAlerts';
import { KpiCard } from '../components/KpiCard';
import { DTHeader } from '../components/dt/DTHeader';
import type { AttRow, AttState, AttHistory } from '../components/dt/AttachementsView';
import { subscribeShared } from '../lib/sharedData';
import { TraceEntry, TRACED_ACTIONS } from '../components/TraceChanges';
import { Anchor, LazyMount, CollapsibleSection, SummaryPill, NewsTicker, SectionNav, useBlockState, prefersReducedMotion, type TickerItem, type TickerStatus, type NavItem } from '../components/dt/VueEnsembleKit';
import { MineShaft, type ShaftLevel } from '../components/dt/MineShaft';
import { SectorDials } from '../components/dt/SectorDials';
import { BureFocus } from '../components/dt/BureFocus';
import { rowReal, findChantierForRow } from '../lib/chantierProgress';
import { countedRealMeters, countsInMeterRatios } from '../lib/meterageGate';
import { theoreticalAnfoOfRow as theoreticalAnfoOfRowLib } from '../lib/theoreticalAnfo';
import { buildCertifier } from '../lib/certification';
import { computeRh } from '../lib/rhDossier';
import { declaredMetersByChantier, comparableDeclaredByChantier, provisionalFromPreviousMonth, certifyMonth, CERT_VERSION, type ConsoReelle } from '../lib/certification';
import { planAuditOp } from '../components/AuditLogsDrawer';

// Blocs repliables de la Vue d'ensemble (leur état ouvert/replié est mémorisé).
const DT_COLLAPSIBLE = ['secteurs', 'kpi', 'bure', 'comparatif', 'rh', 'gonflage', 'alertes', 'volees', 'audit', 'modifs', 'poste'];

type DTTab = 'vue_ensemble' | 'journal' | 'attachements' | 'explosifs' | 'comparaison';

interface AttachementChantier {
  chantierId: string;
  chantierName: string;
  secteur: string;
  /** Section du chantier : '4', '9', '12', une section ajoutée (ex. '6') ou '' (sans section). Jamais forcée à 9 ou 12. */
  galleryType: string;
  /** `null` = pas encore mesuré par le géomètre ; `0` (nouveaux enregistrements) = mesuré à 0 m. */
  metrageGeometre: number | null;
  /** Calculé au chargement : le géomètre a-t-il réellement mesuré ce chantier ? */
  geoMesure?: boolean;
  /** 0 tapé sur un chantier travaillé puis « Mesure reportée au mois prochain » : chantier provisoire (enregistré sans métrage). */
  mesureReportee?: boolean;
  /** La mesure de ce mois inclut les mètres provisoires du mois précédent. */
  cumulPrecedent?: boolean;
}

interface Attachement {
  id?: string;
  siteId: string;
  mois: string;
  dateSaisie?: any;
  saisiPar?: string;
  saisiParNom?: string;
  valide: boolean;
  validePar?: string | null;
  dateValidation?: string | null;
  secteurs: Record<string, { metrageGeometre: number; nbChantiers: number }>;
  chantiers: AttachementChantier[];
  totalMetrageGeometre: number;
  totalMetrage9m2: number;
  totalMetrage12m2: number;
  /** Mètres du géomètre des chantiers de 4 m² et des chantiers sans section (nouveaux enregistrements). */
  totalMetrage4m2?: number;
  totalMetrageSansSection?: number;
  /** Enregistrements récents : une case vide = non mesuré, un 0 saisi = mesuré à 0 m. Les anciens : 0 = non mesuré. */
  zeroMeasured?: boolean;
  /** Consommation réelle d'explosifs du mois (toute la mine) : sert à certifier les explosifs déclarés. */
  consoReelle?: ConsoReelle | null;
  certVersion?: number;
  /** Dernière annulation de signature (motif obligatoire). */
  motifAnnulation?: string | null;
  annulePar?: string | null;
  dateAnnulation?: string | null;
}

/** Marque chaque chantier d'un attachement « mesuré » ou « en attente » (ancien format : 0 = en attente). */
const flagAtt = <T extends { chantiers?: any[]; zeroMeasured?: boolean }>(att: T): T => {
  const chantiers = (att.chantiers || []).map((c: any) => ({
    ...c,
    geoMesure: att.zeroMeasured
      ? c.metrageGeometre !== null && c.metrageGeometre !== undefined && c.metrageGeometre !== ''
      : (Number(c.metrageGeometre) || 0) > 0,
  }));
  return { ...att, chantiers };
};

// Classes Tailwind d'un taux de réalisation (barre) — mêmes seuils partout dans la page.
const RATE_BAR: Record<string, string> = { ok: 'bg-emerald-500', warn: 'bg-amber-500', bad: 'bg-rose-500', none: 'bg-slate-300' };
const rateLabel = (rate: number | null): string => (rate === null ? '—' : `${toFixedFr(rate, 0)}%`);

const MONTH_NAMES_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** '2026-11' → 'novembre 2026' */
const monthLabelFr = (key: string): string => {
  const m = /^(\d{4})-(\d{2})$/.exec(key || '');
  return m ? `${MONTH_NAMES_FR[Number(m[2]) - 1]} ${m[1]}` : key;
};

/** « de » ou « d' » devant un mois : « cumul d'août 2026 », « cumul de septembre 2026 ». */
const deMois = (key: string): string => {
  const label = monthLabelFr(key);
  return `${/^[aeiouyéèê]/i.test(label) ? "d'" : 'de '}${label}`;
};
/** Date du jour selon l'horloge du SERVEUR (jamais celle du PC, jamais en UTC). */
const todayIso = (): string => format(serverNow(), 'yyyy-MM-dd');
const POSTE_KEYS_DT = ['poste1', 'poste2', 'poste3'] as const;
/** Jour MINIER : la journée va de 07h00 à 07h00. Entre 00h et 07h, on est encore dans la journée commencée la veille. */
const miningDayIso = (): string => {
  const now = new Date(serverNow());
  return now.getHours() < 7 ? format(new Date(now.getTime() - 24 * 3600 * 1000), 'yyyy-MM-dd') : format(now, 'yyyy-MM-dd');
};

export const EspaceDT: React.FC = () => {
  const { profile } = useAuth();
  const { settings: platformRaw } = usePlatformSettings();
  const [activeTab, setActiveTab] = useState<DTTab>('vue_ensemble');
  const [bureFocusPeriod, setBureFocusPeriod] = useState<'jour' | 'semaine' | 'mois'>('jour');
  // Mode présentation : plein écran, tous les blocs ouverts, Échap pour sortir.
  const presentation = usePresentationMode();
  const presentationMode = presentation.on;
  const [expandedSector, setExpandedSector] = useState<string | null>(null);
  // Santé des secteurs : journée du Journal ou cumul du mois de clôture.
  const [sectorScope, setSectorScope] = useState<'day' | 'month'>('day');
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

  const [selectedMois, setSelectedMois] = useState<string>(() => miningDayIso().substring(0, 7));
  const [currentAttachement, setCurrentAttachement] = useState<Attachement | null>(null);
  // Message d'erreur/avis visible à l'écran (échec d'enregistrement, fenêtre PDF bloquée…), effacé tout seul.
  const [dtNotice, setDtNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!dtNotice) return;
    const t = setTimeout(() => setDtNotice(null), 7000);
    return () => clearTimeout(t);
  }, [dtNotice]);
  const [loadingAttachement, setLoadingAttachement] = useState(false);
  const [allChantiers, setAllChantiers] = useState<any[]>([]);
  const [saisieMode, setSaisieMode] = useState(false);
  const [saisieData, setSaisieData] = useState<AttachementChantier[]>([]);
  const [saisieConso, setSaisieConso] = useState<{ anfoKg: number | null; tovexKg: number | null; amorces: number | null }>({ anfoKg: null, tovexKg: null, amorces: null });
  const [savingAttachement, setSavingAttachement] = useState(false);
  const [historiqueAttachements, setHistoriqueAttachements] = useState<Attachement[]>([]);
  const [rawProductionDocs, setRawProductionDocs] = useState<any[]>([]);
  const [allPlanningSheets, setAllPlanningSheets] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [globalCausesData, setGlobalCausesData] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  // Monthly closure map (Règle B): lets every monthly aggregation use the geometer period (24→24)
  // instead of a strict calendar month, so platform-vs-geometer comparisons line up correctly.
  const [closures, setClosures] = useState<ClosuresMap>({});
  const [closuresLoaded, setClosuresLoaded] = useState(false);

  // Jour du Journal : par défaut le DERNIER registre scellé (le registre du jour en cours n'est scellé que plus tard) ;
  // dès que l'utilisateur choisit une date, on ne la change plus.
  const [journalDate, setJournalDate] = useState<string>(() => miningDayIso());
  const journalDateTouched = useRef(false);
  const pickJournalDate = (d: string) => { journalDateTouched.current = true; setJournalDate(d); };
  const [journalProduction, setJournalProduction] = useState<any>(null);
  const [journalPlanning, setJournalPlanning] = useState<any>(null);
  const [loadingJournal, setLoadingJournal] = useState(false);
  const [journalExplications, setJournalExplications] = useState<any[]>([]);

  // Un seul mois pour toute la page : Explosifs suit le mois choisi partout ailleurs.
  const explosifsMonth = selectedMois;
  const [explosifsCertified, setExplosifsCertified] = useState(false);
  const setExplosifsMonth = setSelectedMois;
  const [platformSettings, setPlatformSettings] = useState<any>({});

  const [rapportMonth, setRapportMonth] = useState<string>(() => miningDayIso().substring(0, 7));
  const [rapportAttachement, setRapportAttachement] = useState<any>(null);
  const [generatingPDF, setGeneratingPDF] = useState(false);
  // Rapport mensuel : fenêtre ouverte par le bouton « Rapport mensuel » de la barre d'onglets (n'est plus un onglet).
  const [showRapport, setShowRapport] = useState(false);
  // Vue d'ensemble : état des blocs repliables + montage forcé de tous les blocs (utilisé par le mini-menu).
  const blocks = useBlockState(DT_COLLAPSIBLE);
  const [forceMount, setForceMount] = useState(false);
  // Chiffres clés des barres « Comparatif » et « Classements RH » : fournis par ces blocs eux-mêmes une fois chargés,
  // pour que la pastille et le tableau affichent toujours le même calcul.
  const [trendSummary, setTrendSummary] = useState<{ change: number | null; versus: string } | null>(null);
  const [rhSummary, setRhSummary] = useState<{ name: string; meters: number } | null>(null);
  const onTrendSummary = useCallback((next: { change: number | null; versus: string } | null) => {
    setTrendSummary(prev => (prev && next && prev.change === next.change && prev.versus === next.versus) || (!prev && !next) ? prev : next);
  }, []);
  // Podium RH : ouvre le Dossier RH d'une personne (page Analyse › RH, qui lit le matricule déposé dans la session).
  const openDossierRh = useCallback((matricule: string) => {
    // Déposé à deux endroits : la session, et la fenêtre en secours si le stockage du navigateur est indisponible.
    (window as any).__gotoRhMatricule = matricule;
    try { sessionStorage.setItem('goto-rh-matricule', matricule); } catch { /* stockage indisponible */ }
    window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: 'analyse_rh' } }));
  }, []);
  const onRhSummary = useCallback((next: { name: string; meters: number } | null) => {
    setRhSummary(prev => (prev && next && prev.name === next.name && prev.meters === next.meters) || (!prev && !next) ? prev : next);
  }, []);
  useEffect(() => {
    if (!showRapport) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowRapport(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showRapport]);

  // ── DONNÉES D'ANALYSE (source unique) ────────────────────────────────────────────────────────────
  // Seuls les registres RÉELLEMENT SCELLÉS comptent (ni brouillon, ni registre descellé, ni modèle d'export du planning).
  const allProductionDocs = useMemo(() => rawProductionDocs.filter(isSealedRegister), [rawProductionDocs]);
  // « Aujourd'hui » = le jour minier en cours : avant 07h00 la veille n'est pas terminée (poste 3), elle n'est donc pas « non réalisée ».
  const todayStr = miningDayIso();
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
    const today = miningDayIso();
    const cal = today.substring(0, 7);
    const cur = monthKeyForDate(today, closures);
    if (cur !== cal) {
      setSelectedMois(m => (m === cal ? cur : m));
      setRapportMonth(m => (m === cal ? cur : m));
    }
  }, [closuresLoaded]); // eslint-disable-line react-hooks/exhaustive-deps

  // Défaut du Journal : dernier registre scellé jusqu'à aujourd'hui (si l'utilisateur n'a pas choisi de date).
  useEffect(() => {
    if (journalDateTouched.current || allProductionDocs.length === 0) return;
    const today = miningDayIso();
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
    releve?: boolean;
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
      // Heure de relève : 14h–15h, 22h–23h, 06h–07h (le poste a duré 7 h, la relève dure 1 h).
      const startOf = shift.postKey === 'Poste 1' ? 7 * 60 : shift.postKey === 'Poste 2' ? 15 * 60 : 23 * 60;
      if ((minutes - startOf + 24 * 60) % (24 * 60) >= SHIFT_MINUTES) shift = { ...shift, releve: true, progress: 100 };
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
  // Période précédente des classements (mois de clôture précédent, ou veille de la journée du Journal) :
  // sert uniquement à l'évolution des rangs du podium RH.
  const comparePrevMonth = previousMonthKey(selectedMois);
  const comparePrevDay = addDaysStr(journalDate, -1);
  const comparePrevAlignedDays = useMemo(
    () => buildAlignedDays({
      reportType: compareScope, filterDate: comparePrevDay, filterMonth: comparePrevMonth, closures,
      productionDocs: allProductionDocs, planningSheets: allPlanningSheets, todayStr,
    }),
    [compareScope, comparePrevDay, comparePrevMonth, closures, allProductionDocs, allPlanningSheets, todayStr]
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
  const prevMonthAlignedDays = useMemo(
    () => buildAlignedDays({
      reportType: 'month', filterMonth: previousMonthKey(selectedMois), closures,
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
    { id: 'comparaison', label: 'Comparaison Inter-Mois', icon: BarChart3 },
  ];

  useEffect(() => {
    const unsub = subscribeShared('chantiers', { siteId: 'SMI' },
      (docs) => setAllChantiers(docs),
      (err) => handleFirestoreError(err, OperationType.GET, 'chantiers')
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    setLoadingAttachement(true);
    setCurrentAttachement(null);
    const docId = `SMI_${selectedMois}`;
    const unsub = onSnapshot(
      doc(db, 'attachements', docId),
      (snap) => {
        if (snap.exists()) {
          setCurrentAttachement(flagAtt({ id: snap.id, ...snap.data() } as Attachement));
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
    // Comparaison inter-mois et rapports : tout l'historique, mais via l'abonnement partagé (lib/sharedData.ts).
    const unsub = subscribeShared('production', {},
      (docs) => {
        setRawProductionDocs(docs);
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'production')
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = subscribeShared('daily_planning_sheets', {},
      (docs) => {
        setAllPlanningSheets(docs);
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'daily_planning_sheets')
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = subscribeShared('personnel', {},
      (docs) => {
        setEmployees(docs);
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'personnel')
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'non_realisation_explanations'), where('status', '==', 'explained'));
    const unsub = onSnapshot(q, (snap) => {
      // Period-aware (Règle B): keep explanations that fall in the geometer month window.
      // Causes des volées (minage) seulement : les causes d'absence du personnel ont leur propre suivi.
      const explanations = snap.docs.map(d => d.data()).filter((e: any) => (!e.activity || e.activity === 'minage') && isDateInMonthPeriod(e.date, selectedMois, closures));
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
    const q = query(collection(db, 'audit_logs'), orderBy('timestamp', 'desc'), limit(2000));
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
      limit(60)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setHistoriqueAttachements(
          snap.docs.map(d => flagAtt({ id: d.id, ...d.data() } as Attachement))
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
        snap.docs.map(d => ({ id: d.id, ...d.data() } as any)).filter((e: any) => !e.activity || e.activity === 'minage')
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
    setRapportAttachement(null);
    const unsub = onSnapshot(
      doc(db, 'attachements', `SMI_${rapportMonth}`),
      (snap) => setRapportAttachement(snap.exists() ? flagAtt(snap.data() as any) : null),
      (err) => handleFirestoreError(err, OperationType.GET, `attachements/SMI_${rapportMonth}`)
    );
    return () => unsub();
  }, [rapportMonth]);

  // Attachement d'un mois (celui affiché, celui du PDF, sinon l'historique).
  const attachementFor = (mois: string): any => {
    if (mois === selectedMois && currentAttachement && (!currentAttachement.mois || currentAttachement.mois === mois)) return currentAttachement;
    if (mois === rapportMonth && rapportAttachement && (!rapportAttachement.mois || rapportAttachement.mois === mois)) return { ...rapportAttachement, mois };
    return historiqueAttachements.find(a => a.mois === mois) || null;
  };
  // Mètres déclarés par chantier (registres scellés, période de clôture Règle B) : calcul unique, lib/certification.
  const getRawDeclaredByChantier = (mois: string): Record<string, number> =>
    declaredMetersByChantier(allProductionDocs, mois, closures, allChantiers);
  // Déclaré À COMPARER au géomètre : + les mètres provisoires du mois précédent pour un chantier mesuré en cumul.
  const getMonthlyProductionByChantier = (mois: string): Record<string, number> =>
    comparableDeclaredByChantier(allProductionDocs, mois, closures, allChantiers, attachementFor);

  // Écart % entre métrage plateforme et métrage géomètre (référence). Formule standard.
  const computeEcartPctActual = (metrageGeometre: number, metragePlateforme: number): number => {
    // Géomètre à 0 m : tout le déclaré est du gonflage (100 %) ; rien déclaré non plus = aucun écart.
    if (!metrageGeometre) return metragePlateforme > 0 ? 100 : 0;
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
  // Chantier réellement mesuré par le géomètre : une case vide = en attente, un 0 saisi = mesuré à 0 m (gonflage total si du déclaré existe).
  const hasGeoRow = (c: any): boolean => !!c && (typeof c.geoMesure === 'boolean' ? c.geoMesure : hasGeometreData(c.metrageGeometre));
  const attHasGeo = (att: any): boolean => !!att && ((att.chantiers || []).length > 0 ? (att.chantiers || []).some(hasGeoRow) : hasGeometreData(att.totalMetrageGeometre));
  const isGonflageSuspect = (metrageGeometre: any, metragePlateforme: number, measured: boolean = hasGeometreData(metrageGeometre)): boolean => {
    if (!measured) return false; // pas de score géomètre → pas d'alerte
    return isSuspectFraude(computeEcartPctActual(Number(metrageGeometre) || 0, metragePlateforme));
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
      ratioAnfo: s.ratioAnfo,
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

  // Santé des secteurs, sur la journée du Journal ou sur le cumul du mois de clôture (mêmes règles de calcul dans les deux cas).
  const getSectorHealth = (
    scope: 'day' | 'month',
    monthDays: AlignedDay[],
    monthAgg: ReturnType<typeof computeSectorAggregates>
  ) => {
    const isMonth = scope === 'month';
    const { sectors, bure } = isMonth ? monthAgg : computeSectorAggregates([journalDay], allChantiers, advances);
    // Registres pris en compte (scellés uniquement) : ceux du mois, ou celui de la journée.
    const docs: any[] = isMonth ? monthDays.map(d => d.prodDoc).filter(Boolean) : (journalSealed ? [journalProduction] : []);
    const hasRegister = isMonth ? true : journalSealed;
    // Mètres réalisés par chantier
    // Clé = identifiant du chantier (deux chantiers de même nom ne fusionnent pas) ; libellé = son nom.
    const byChantier: Record<string, Record<string, { label: string; meters: number }>> = { 'Imiter 1': {}, 'Imiter 2': {}, 'Imiter Est': {} };
    docs.forEach(doc => {
      const docDate = String(doc?.date || doc?.id || '').substring(0, 10);
      POSTE_KEYS_DT.forEach(pKey => {
        (doc?.postes?.[pKey]?.minage || []).forEach((r: any) => {
          const sec = sectorKeyOf(r);
          if (!sec) return;
          // Porte du métrage : un creusement divers (payé au devis) vaut 0 m
          const meterage = countedRealMeters(r);
          // Même recherche que Chantiers et Alertes : identifiant, plan, puis nom.
          const rr = rowReal(r);
          const chantier = findChantierForRow(allChantiers, rr.chantierId, rr.chantierNames, docDate);
          const label = chantier?.name || rr.chantierId || 'Chantier inconnu';
          const key = chantier?.id || rr.chantierId || label;
          const cur = byChantier[sec][key] || { label, meters: 0 };
          cur.meters += meterage;
          byChantier[sec][key] = cur;
        });
      });
    });
    // Travaux annexes par secteur (sondage T28, boulons, grillage, ancrage…) : le Bure est compté dans Imiter Est.
    const annexOfSectors = (names: string[]) => {
      const inSector = (row: any) => names.includes(String(normalizeSectorName(recordSectorOf(row, allChantiers)) || ''));
      const t = annexTotals(docs, { annexTypes: annexTypesOf(platformRaw), rowFilter: inSector });
      // Lignes de sondage réalisées (ratés exclus, lignes à 0 m comprises) : le sondage ne se compte pas en volées
      let sondageLines = 0;
      docs.forEach(doc => POSTE_KEYS_DT.forEach(pKey => (doc?.postes?.[pKey]?.boulonnage || []).forEach((row: any) => {
        const r = row.reel || row;
        if (inSector(row) && (r.type || row.type) === 'Sondage T28' && !r.volee_ratee) sondageLines += 1;
      })));
      return { ...t, sondageLines };
    };
    const annexBySector: Record<string, ReturnType<typeof annexOfSectors>> = {
      'Imiter 1': annexOfSectors(['Imiter 1']),
      'Imiter 2': annexOfSectors(['Imiter 2']),
      'Imiter Est': annexOfSectors(['Imiter Est', 'Bure']),
    };
    const TYPE_ORDER = ['Avancement', 'Cheminée', 'Creusement divers'];
    const BAR_ORDER = ['0.8m', '1.2m', '1.6m', '1.8m', '2.4m'];
    // Activité par type et par barre : tout est affiché, volées à 0 m comprises ; moyenne = mètres ÷ volées réalisées.
    const activityRows = (activity: Record<string, any>) => Object.values(activity || {})
      .filter((c: any) => c.rounds > 0 || c.ratees > 0 || c.meters > 0 || c.planRounds > 0)
      .sort((a: any, b: any) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || BAR_ORDER.indexOf(a.bar) - BAR_ORDER.indexOf(b.bar))
      .map((c: any) => ({
        type: c.type as string, bar: c.bar as string | null,
        rounds: c.rounds, ratees: c.ratees, meters: c.meters, planRounds: c.planRounds, planMeters: c.planMeters,
        // Creusement divers : payé au devis, jamais de moyenne en mètres
        avg: c.rounds > 0 && c.type !== 'Creusement divers' ? c.meters / c.rounds : null,
      }));
    // Le taux du cadran porte sur les opérations d'avancement seules (décision de Yahya, 4 déc. 2026).
    const avancementOf = (activity: Record<string, any>) => Object.values(activity || {})
      .filter((c: any) => c.type === 'Avancement')
      .reduce((acc: { real: number; plan: number }, c: any) => ({ real: acc.real + c.meters, plan: acc.plan + c.planMeters }), { real: 0, plan: 0 });

    const totalReel = sectors.reduce((sum, v) => sum + v.realMet + (annexBySector[v.name]?.sondageMeters || 0), 0);
    const list = sectors.map(v => {
      const annex = annexBySector[v.name];
      const sondage = annex?.sondageMeters || 0;
      const av = avancementOf(v.activity);
      // Rien de planifié en avancement (ou registre non scellé) → pas de taux, jamais un faux 100 %.
      const pct: number | null = hasRegister ? rateOf(av.real, av.plan) : null;
      const volPct: number | null = hasRegister ? rateOf(v.realVol, v.planVol) : null;
      const contribution = totalReel > 0 ? ((v.realMet + sondage) / totalReel) * 100 : 0;
      const chantierBreakdown = Object.entries(byChantier[v.name] || {})
        .map(([, v]) => ({ chantier: v.label, meterage: v.meters }))
        .sort((a, b) => b.meterage - a.meterage); // métrage déjà filtré (somme de countedRealMeters par chantier)
      return {
        name: v.name,
        reel: av.real, plan: av.plan, pct,
        minage: v.realMet,
        totalMet: v.realMet + sondage,
        activity: activityRows(v.activity),
        sondage: { meters: sondage, lines: annex?.sondageLines || 0, ratees: annex?.sondageRatees || 0 },
        annex: {
          bolts: annex?.bolts || 0, grillage: annex?.grillageM2 || 0, anchorHoles: annex?.anchorHoles || 0,
          petards: annex?.petards || 0, madHours: annex?.madHours || 0,
        },
        contribution,
        rounds: v.realRounds, ratioRounds: v.ratioRounds, vol: v.realVol, planVol: v.planVol, volPct,
        anfoPerMeter: v.realMet > 0 ? v.specificAnfo : null,
        anfo: v.anfo, tovex: v.tovex,
        chantierBreakdown,
      };
    });
    // Total du mois affiché au-dessus des cadrans : minage de tous les secteurs + sondage T28.
    const totals = {
      minage: sectors.reduce((sum, v) => sum + v.realMet, 0),
      sondage: Object.values(annexBySector).reduce((sum, v) => sum + (v.sondageMeters || 0), 0),
    };
    // Le Bure Imiter Est : compté dans Imiter Est et suivi à part, au même taux d'avancement.
    const bureAv = avancementOf(bure.activity);
    return {
      hasRegister,
      totals,
      sectors: list,
      bure: { reel: bureAv.real, plan: bureAv.plan, pct: hasRegister ? rateOf(bureAv.real, bureAv.plan) : null },
    };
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
    const bureAgg = computeSectorAggregates(days, allChantiers, advances).bure;
    const meterage = bureAgg.realMet;
    const meteragePlan = bureAgg.planMet;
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

    return { meterage, meteragePlan, wagonsActual, wagonsTarget, engineGodets, otherEngineGodets, start, end };
  };

  const getDeblayageVolumeDaily = (start: string, end: string) => {
    // Courbe quotidienne sur la plage [start, end] (registres scellés uniquement) ; la plage vient du sélecteur de période du Focus Bure.
    const byDate: Record<string, number> = {};

    allProductionDocs
      .filter(doc => doc.id && doc.id >= start && doc.id <= end)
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
      .map(([date, volume]) => ({ iso: date, date: `${date.slice(8, 10)}/${date.slice(5, 7)}`, volume: Number(volume.toFixed(1)) }));
  };

  const getBureEngineDailyTrend = (start: string, end: string) => {
    const byDate: Record<string, { st2g1: number; st2g3: number }> = {};

    allProductionDocs
      .filter(doc => doc.id && doc.id >= start && doc.id <= end)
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
      .map(([date, v]) => ({ iso: date, date: `${date.slice(8, 10)}/${date.slice(5, 7)}`, 'ST2G 1': v.st2g1, 'ST2G 3': v.st2g3 }));
  };

  const getExtractionDailyTrend = (start: string, end: string) => {
    const byDate: Record<string, number> = {};

    allProductionDocs
      .filter(doc => doc.id && doc.id >= start && doc.id <= end)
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
      .map(([date, wagons]) => ({ iso: date, date: `${date.slice(8, 10)}/${date.slice(5, 7)}`, wagons }));
  };

  // Mois de clôture (Règle B) auquel appartient une date (une date proche d'une clôture peut appartenir au mois voisin).
  const resolveClosureMonth = (dateStr: string): string => monthKeyForDate(dateStr, closures);

  // ANFO théorique du calcul technique pour UNE ligne de minage : volées tirées × ANFO de son gabarit et de sa barre.
  // `null` quand le gabarit est inconnu : la ligne est alors exclue de la comparaison (on ne devine jamais un gabarit).
  const theoreticalAnfoOfRow = (r: any): number | null => theoreticalAnfoOfRowLib(r, allChantiers);

  const getMonthlyConsolidatedStats = () => {
    const statsMap: Record<string, {
      month: string;
      totalReel: number;
      totalAnfo: number;
      /** ANFO et volées des seules lignes comptées au mètre (jamais un creusement divers) : pour kg/m et m/volée. */
      ratioAnfo: number;
      ratioRounds: number;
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
        statsMap[month] = { month, totalReel: 0, totalAnfo: 0, ratioAnfo: 0, ratioRounds: 0, totalWagonsReel: 0, daysCount: 0, knownAnfo: 0, theorAnfo: 0, unknownRounds: 0, totalRounds: 0 };
      }

      const current = statsMap[month];
      current.daysCount += 1;

      POSTE_KEYS_DT.forEach(pKey => {
        const pData = doc.postes?.[pKey];

        (pData?.minage || []).forEach((r: any) => {
          const row = r.reel || r;
          if (!row) return;
          const anfo = Number(row.anfo || 0);
          // Porte du métrage : un creusement divers vaut 0 m et son ANFO reste hors de l'ANFO au mètre
          current.totalReel += countedRealMeters(r);
          current.totalAnfo += anfo;
          current.totalRounds += Number(row.realRounds || row.rounds || 0);
          if (countsInMeterRatios(r)) { current.ratioAnfo += anfo; current.ratioRounds += Number(row.realRounds || row.rounds || 0); }
          const theo = theoreticalAnfoOfRow(r);
          if (theo === null) current.unknownRounds += Number(row.realRounds || row.rounds || 0) || (row.volee_ratee === true ? 1 : 0);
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
    const currentClosureMonth = resolveClosureMonth(miningDayIso());

    // Une ligne par mois de clôture. Règles d'honnêteté :
    //  - écart déclaré/géomètre calculé SEULEMENT si les deux existent (sinon null → affiché « — ») ;
    //    un mois sans registre scellé n'est jamais comparé (sinon -100 % trompeur) ;
    //  - ANFO/m = ANFO consommé ÷ métrage déclaré (même source : les registres scellés), jamais mélangé
    //    avec le métrage du géomètre selon les mois.
    const buildRow = (month: string, geoRaw: number, attChantiers?: AttachementChantier[]) => {
      const stats = consolidated.find(s => s.month === month);
      const hasDeclared = !!stats && stats.daysCount > 0; // des registres scellés existent (même si 0 m foré : boulonnage, extraction…)
      const declaredMeters = stats ? stats.totalReel : 0;
      const geometreMeters = Number(geoRaw) || 0;
      const hasGeo = attChantiers && attChantiers.length > 0 ? attChantiers.some(hasGeoRow) : geometreMeters > 0;
      // L'écart compare les MÊMES chantiers des deux côtés (ceux de l'attachement), comme l'onglet Attachements.
      const prodMap = attChantiers ? getMonthlyProductionByChantier(month) : null;
      const declaredOnAtt = attChantiers && prodMap ? attChantiers.filter(hasGeoRow).reduce((t, c) => t + (prodMap[c.chantierId] || 0), 0) : declaredMeters;
      const comparable = hasDeclared && hasGeo; // registres scellés du mois + chantiers mesurés ; 0 m déclaré sur un chantier mesuré = sous-déclaration réelle
      const gap: number | null = comparable ? declaredOnAtt - geometreMeters : null;
      const gapPct: number | null = comparable ? computeEcartPctActual(geometreMeters, declaredOnAtt) : null;
      const anfo = stats ? stats.totalAnfo : 0;
      const ratioAnfo = stats ? stats.ratioAnfo : 0;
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
        specificCharge: declaredMeters > 0 ? ratioAnfo / declaredMeters : null,
        rounds: stats ? stats.totalRounds : 0,
        // Base du simulateur : volées et ANFO des seules lignes comptées au mètre (jamais un creusement divers)
        ratioRounds: stats ? stats.ratioRounds : 0,
        ratioAnfo,
        daysCount: stats ? stats.daysCount : 0,
        isCurrent: month === currentClosureMonth,
      };
    };

    const list = historiqueAttachements.map(att => buildRow(att.mois, att.totalMetrageGeometre || 0, att.chantiers || []));

    // Les six derniers mois de clôture avec registres scellés sont toujours présents, même sans attachement
    // (mois en cours compris) : pas d'attachement = aucune mesure géomètre, jamais celle d'un autre mois.
    consolidated
      .map(st => st.month)
      .filter(m => m <= currentClosureMonth)
      .sort()
      .slice(-6)
      .forEach(m => { if (!list.some(item => item.month === m)) list.push(buildRow(m, 0)); });

    return list.sort((a, b) => a.month.localeCompare(b.month));
  };

  const getExplosifsStats = () => {
    let monthlyAnfo = 0;
    let monthlyTovex = 0;
    let monthlyAmorces = 0;
    let monthlyMeterage = 0;
    let monthlyRounds = 0;
    // Explosifs des seules lignes comptées au mètre (porte du métrage) : pour les ratios « par mètre »
    let ratioAnfo = 0, ratioTovex = 0, ratioAmorces = 0;
    let monthlyTheorAnfo = 0;
    let knownAnfo = 0;      // ANFO des lignes dont le gabarit est connu : seul comparable au théorique
    let unknownRounds = 0;  // volées sans gabarit connu : exclues de la comparaison
    // Mêmes sommes, jour par jour et secteur par secteur (Bure compté dans Imiter Est).
    const byDay: Record<string, { theo: number; known: number }> = {};
    const bySector: Record<string, { anfo: number; tovex: number; meters: number; theo: number; known: number; ratioAnfo: number }> = {};

    // Théorique = calcul technique (getExplosifsData), ligne par ligne selon la galerie (9/12 m²) et la barre (1,8 m / 2,4 m).
    allProductionDocs
      .filter(d => {
        const dateStr = d.date || d.id;
        return dateStr && isDateInMonthPeriod(dateStr, explosifsMonth, closures);
      })
      .forEach(d => {
        const dateStr: string = d.date || d.id;
        const day = (byDay[dateStr] = byDay[dateStr] || { theo: 0, known: 0 });
        POSTE_KEYS_DT.forEach(pKey => {
          (d.postes?.[pKey]?.minage || []).forEach((r: any) => {
            const row = r.reel || r;
            if (!row) return;
            const anfo = Number(row.anfo || 0);
            const rnd = Number(row.realRounds || row.rounds || 0);
            const sk = sectorKeyOf(r) || 'Non renseigné';
            const sec = (bySector[sk] = bySector[sk] || { anfo: 0, tovex: 0, meters: 0, theo: 0, known: 0, ratioAnfo: 0 });
            // Porte du métrage : un creusement divers vaut 0 m et ses explosifs restent hors des ratios « par mètre »
            const meters = countedRealMeters(r);
            const inRatio = countsInMeterRatios(r);

            monthlyAnfo += anfo;
            monthlyTovex += Number(row.tovex || 0);
            monthlyAmorces += Number(row.amorces || row.ammorces || 0);
            monthlyMeterage += meters;
            monthlyRounds += rnd;
            if (inRatio) { ratioAnfo += anfo; ratioTovex += Number(row.tovex || 0); ratioAmorces += Number(row.amorces || row.ammorces || 0); sec.ratioAnfo += anfo; }
            sec.anfo += anfo;
            sec.tovex += Number(row.tovex || 0);
            sec.meters += meters;

            const theo = theoreticalAnfoOfRow(r);
            if (theo === null) { unknownRounds += rnd || (row.volee_ratee === true ? 1 : 0); return; }
            monthlyTheorAnfo += theo;
            knownAnfo += anfo;
            day.theo += theo; day.known += anfo;
            sec.theo += theo; sec.known += anfo;
          });
        });
      });

    const theorique = monthlyTheorAnfo;
    const ecart = knownAnfo - theorique;
    const ecartPct: number | null = theorique > 0 ? (ecart / theorique) * 100 : null;
    const avgAnfoPerMeter = monthlyMeterage > 0 ? (ratioAnfo / monthlyMeterage) : 0;

    return {
      monthlyAnfo,
      ratioAnfo,
      ratioTovex,
      ratioAmorces,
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
      avgAnfoPerMeter,
      byDay,
      bySector,
    };
  };

  // Ouvre la saisie des métrages géomètres en reprenant les valeurs déjà enregistrées pour ce mois (jamais de remise à zéro).
  const openSaisie = () => {
    // Mois signé : verrouillé. Pour corriger, il faut d'abord annuler la signature (avec un motif).
    if (currentAttachement?.valide) return;
    // Un chantier déjà mesuré reprend sa valeur ; sinon la case reste VIDE (= pas encore mesuré, jamais 0 par défaut).
    // Mesure reportée : la case affiche 0 avec le choix « reportée » déjà fait.
    const saved = new Map<string, number | null>((currentAttachement?.chantiers || []).map(c => [c.chantierId, c.mesureReportee ? 0 : hasGeoRow(c) ? Number(c.metrageGeometre) || 0 : null]));
    const savedRow = new Map<string, AttachementChantier>((currentAttachement?.chantiers || []).map(c => [c.chantierId, c]));
    // Chantiers provisoires du mois précédent : la mesure cumulée est proposée (cochée) tant que rien n'a été enregistré pour eux.
    const flagsOf = (id: string) => {
      const r = savedRow.get(id);
      return {
        // Un 0 n'est « réellement mesuré » que s'il a été confirmé avec ce système (certVersion) ; sinon le choix reste à faire.
        mesureReportee: r?.mesureReportee ? true : (r && saved.get(id) === 0 && currentAttachement?.certVersion ? false : undefined),
        cumulPrecedent: (prevProvisionalSelected[id] || 0) > 0 ? (r && typeof r.cumulPrecedent === 'boolean' ? r.cumulPrecedent : true) : false,
      };
    };
    const cr = currentAttachement?.consoReelle;
    setSaisieConso({ anfoKg: cr?.anfoKg ?? null, tovexKg: cr?.tovexKg ?? null, amorces: cr?.amorces ?? null });
    setSaisieMode(true);
    // Attachements : seulement les chantiers mesurés (avancement, cheminée). Jamais les creusements divers ni les annexes (décision de Yahya).
    const attChantiers = allChantiers.filter(c => chantierDoesMetrage(c));
    const liveIds = new Set(attChantiers.map(c => c.id));
    setSaisieData([
      ...attChantiers.map(c => ({
        chantierId: c.id,
        chantierName: c.name,
        secteur: c.sector || c.secteur || '',
        galleryType: sectionKeyOf(chantierSection(c)),
        metrageGeometre: saved.get(c.id) ?? null,
        ...flagsOf(c.id),
      })),
      // Un chantier supprimé depuis, mais déjà présent dans l'attachement du mois : sa ligne est conservée (jamais effacée en silence).
      ...((currentAttachement?.chantiers || []) as any[])
        .filter((c) => c.chantierId && !liveIds.has(c.chantierId))
        .map((c) => ({
          chantierId: c.chantierId,
          chantierName: c.chantierName,
          secteur: c.secteur || '',
          galleryType: c.galleryType === '' ? '' : sectionKeyOf(parseSection(c.galleryType)),
          metrageGeometre: saved.get(c.chantierId) ?? null,
          ...flagsOf(c.chantierId),
        })),
    ]);
  };

  const saveAttachement = async () => {
    if (saisieData.length === 0) return;
    if (currentAttachement?.valide) { setDtNotice('Ce mois est signé : annulez d\'abord la signature (avec un motif) pour modifier les métrages.'); return; }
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
      const total4m2 = saisieData
        .filter(c => c.galleryType === '4')
        .reduce((s, c) => s + (Number(c.metrageGeometre) || 0), 0);
      const totalSansSection = saisieData
        .filter(c => !c.galleryType)
        .reduce((s, c) => s + (Number(c.metrageGeometre) || 0), 0);
      // Une section ajoutée dans l'Administration (ex. 6 m²) a son propre total, jamais rangée dans « Sans section »
      const totalParSection: Record<string, number> = {};
      saisieData.forEach(c => { if (c.galleryType) totalParSection[c.galleryType] = (totalParSection[c.galleryType] || 0) + (Number(c.metrageGeometre) || 0); });

      const secteurs: Record<string, any> = {};
      saisieData.forEach(c => {
        if (!secteurs[c.secteur]) secteurs[c.secteur] = {
          metrageGeometre: 0, nbChantiers: 0
        };
        secteurs[c.secteur].metrageGeometre += (Number(c.metrageGeometre) || 0);
        secteurs[c.secteur].nbChantiers++;
      });

      // Mesure reportée : enregistrée SANS métrage (le chantier reste provisoire, rien n'est mis à 0).
      const chantiersPayload = saisieData.map(c => {
        const dec = (rawDeclaredSelected[c.chantierId] || 0) + (c.cumulPrecedent ? (prevProvisionalSelected[c.chantierId] || 0) : 0);
        const reportee = c.metrageGeometre === 0 && dec > 0 && c.mesureReportee !== false;
        const { geoMesure, ...rest } = c as any;
        return { ...rest, metrageGeometre: reportee ? null : c.metrageGeometre, mesureReportee: reportee, cumulPrecedent: !!c.cumulPrecedent && (prevProvisionalSelected[c.chantierId] || 0) > 0 };
      });
      const hasConso = saisieConso.anfoKg !== null || saisieConso.tovexKg !== null || saisieConso.amorces !== null;
      const consoReelle = hasConso ? { ...saisieConso, saisiPar: profile?.name || 'DT', saisiLe: serverIso() } : null;
      const nbReportees = chantiersPayload.filter(c => c.mesureReportee).length;
      const nbCumul = chantiersPayload.filter(c => c.cumulPrecedent && c.metrageGeometre !== null).length;
      const attPayload = {
        siteId: 'SMI',
        mois: selectedMois,
        dateSaisie: serverIso(),
        saisiPar: profile?.name || 'DT',
        valide: false,
        chantiers: chantiersPayload,
        consoReelle,
        secteurs,
        totalMetrageGeometre: totalGeometre,
        totalMetrage9m2: total9m2,
        totalMetrage12m2: total12m2,
        totalMetrage4m2: total4m2,
        totalMetrageSansSection: totalSansSection,
        totalMetrageParSection: totalParSection,
        zeroMeasured: true,
        // Saisie « certification » : ses cases vides sont des chantiers provisoires (repris en mesure cumulée le mois suivant).
        certVersion: CERT_VERSION,
        // Rien ne se perd : l'historique des signatures et la dernière annulation (motif) sont conservés.
        historiqueSignatures: (currentAttachement as any)?.historiqueSignatures || [],
        motifAnnulation: currentAttachement?.motifAnnulation ?? null,
        annulePar: currentAttachement?.annulePar ?? null,
        dateAnnulation: currentAttachement?.dateAnnulation ?? null,
      };
      // Saisie et trace : un seul lot (tout ou rien)
      const nbMesures = saisieData.filter(c => c.metrageGeometre !== null && c.metrageGeometre !== undefined).length;
      const geoAudit = planAuditOp(profile?.email || profile?.name || 'DT', 'SAISIE MÉTRAGES GÉOMÈTRE', 'TOUS LES SECTEURS', todayIso(),
          `${nbMesures - nbReportees} chantier(s) mesuré(s), total géomètre ${totalGeometre.toFixed(1)} m`
          + (nbReportees ? `, ${nbReportees} mesure(s) reportée(s)` : '') + (nbCumul ? `, ${nbCumul} mesure(s) cumulée(s) avec le mois précédent` : '')
          + (consoReelle ? ` ; consommation réelle : ANFO ${consoReelle.anfoKg ?? '—'} kg, Tovex ${consoReelle.tovexKg ?? '—'} kg, amorces ${consoReelle.amorces ?? '—'}` : '')
          + (currentAttachement?.consoReelle ? ` (avant : ANFO ${currentAttachement.consoReelle.anfoKg ?? '—'}, Tovex ${currentAttachement.consoReelle.tovexKg ?? '—'}, amorces ${currentAttachement.consoReelle.amorces ?? '—'})` : '')
          + ` (par ${profile?.name || 'DT'}).`);
      const geoBatch = writeBatch(db);
      geoBatch.set(doc(db, 'attachements', docId), attPayload);
      geoBatch.set(geoAudit.ref, geoAudit.data);
      await geoBatch.commit();
      setSaisieMode(false);
    } catch (err) {
      console.error(err);
      setDtNotice("L'enregistrement des métrages du géomètre a échoué. Vérifiez la connexion et réessayez.");
    } finally {
      setSavingAttachement(false);
    }
  };

  const productionByChantier = getMonthlyProductionByChantier(selectedMois);
  // Certification du mois (base des scores RH) : registres intacts, correction par chantier + correction explosifs mine.
  const rawDeclaredSelected = getRawDeclaredByChantier(selectedMois);
  const prevProvisionalSelected = provisionalFromPreviousMonth(selectedMois, allProductionDocs, closures, allChantiers, attachementFor);
  const monthCert = certifyMonth({
    mois: selectedMois, docs: allProductionDocs, closures, chantiers: allChantiers,
    attOf: attachementFor,
  });
  // Rappel « chantiers non mesurés » : on retire ceux déjà repris dans la mesure cumulée ou déjà mesurés ce mois-ci.
  const prevPendingIds = Object.keys(prevProvisionalSelected).filter(id => {
    const c: any = monthCert.chantiers[id];
    return !(c?.prevDeclared > 0) && c?.status !== 'certifie' && c?.status !== 'zero' && c?.status !== 'sans_declaration';
  });
  // Libellé : le mois précédent si tous ces chantiers y ont des mètres ; sinon la chaîne remonte plus loin.
  const prevMonthDecl = declaredMetersByChantier(allProductionDocs, previousMonthKey(selectedMois), closures, allChantiers);
  // Mois précédent seulement si TOUS les mètres provisoires y ont été déclarés (sinon la chaîne remonte plus loin).
  const prevPendingLabel = Object.keys(prevProvisionalSelected).every(id => Math.abs((prevMonthDecl[id] || 0) - (prevProvisionalSelected[id] || 0)) < 0.0001) ? monthLabelFr(previousMonthKey(selectedMois)) : 'mois antérieurs';
  // Le rapprochement ne compare que les chantiers MESURÉS par le géomètre : un chantier encore « en attente »
  // (aucun métrage signé) ne doit pas gonfler l'écart global.
  const totalPlatef = currentAttachement ? (currentAttachement.chantiers || []).filter(hasGeoRow).reduce((s, c) => s + (productionByChantier[c.chantierId] || 0), 0) : 0;
  const totalPlatefAllAtt = currentAttachement ? (currentAttachement.chantiers || []).reduce((s, c) => s + (productionByChantier[c.chantierId] || 0), 0) : 0;
  const ecartGlobal = currentAttachement ? totalPlatef - (Number(currentAttachement.totalMetrageGeometre) || 0) : 0;
  const globalEcartPct = currentAttachement ? computeEcartPctActual(Number(currentAttachement.totalMetrageGeometre) || 0, totalPlatef) : 0;
  const globalFiab = getFiabiliteLabel(globalEcartPct);
  // Tant que le géomètre n'a rien signé (total = 0), il n'y a ni écart, ni fiabilité : « en attente », jamais 100 %.
  const globalHasGeo = !!currentAttachement && attHasGeo(currentAttachement);

  const suspectChantiers = currentAttachement ? (currentAttachement.chantiers || []).filter(c => {
    const platef = productionByChantier[c.chantierId] || 0;
    // Suspect UNIQUEMENT si le géomètre a signé ses métrages (fin de mois) et que l'écart dépasse 15 %.
    // Sans données géomètres, le chantier est « en attente », jamais suspect.
    return isGonflageSuspect(c.metrageGeometre, platef, hasGeoRow(c));
  }) : [];

  const sortedHistory = [...historiqueAttachements].sort((a, b) => a.mois.localeCompare(b.mois));
  const systematicAnomalies: { chantierName: string; consecutiveMonths: number }[] = [];

  // Nombre de registres scellés par mois de clôture (un mois à 0 m foré mais avec des registres n'est pas « sans registre »).
  const consolidatedByMonth = new Map<string, { daysCount: number }>();
  allProductionDocs.forEach(d => {
    const ds = d.id;
    if (!ds || ds.length < 7) return;
    const m = resolveClosureMonth(ds);
    consolidatedByMonth.set(m, { daysCount: (consolidatedByMonth.get(m)?.daysCount || 0) + 1 });
  });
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
      // Les chantiers fermés ne déclenchent plus d'alerte « mois consécutifs ».
      if (chRow && hasGeoRow(chRow) && String(chan.status || '').toLowerCase() !== 'fermé' && String(chan.status || '').toLowerCase() !== 'ferme') {
        const prodMap = prodMapByMonth[att.mois] || {};
        const platefProd = prodMap[chan.id] || 0;
        if (isGonflageSuspect(chRow.metrageGeometre, platefProd, true)) {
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

  // ── ATTACHEMENTS : une ligne par chantier, son état, et l'historique (mêmes seuils partout) ──────
  const attStateOf = (geoRaw: unknown, declare: number, measured: boolean = hasGeometreData(geoRaw as any)): AttState => {
    if (!measured) return 'attente';
    const pct = computeEcartPctActual(Number(geoRaw) || 0, declare);
    if (Math.abs(pct) <= SEUIL_FIABLE_MAX) return 'conforme';
    if (isGonflageSuspect(geoRaw as any, declare, true)) return 'gonflage';
    return pct < 0 ? 'sous' : 'surveiller';
  };
  const certRowInfo = (id: string): { k: number | null; certified: number | null; note: string | null } => {
    const cc = monthCert.chantiers[id];
    if (!cc) return { k: null, certified: null, note: null };
    const notes: string[] = [];
    if (cc.status === 'reportee') notes.push(`Mesure reportée au mois prochain : ${toFixedFr(cc.declared, 1)} m provisoires (gardés au déclaré)`);
    if (cc.status === 'absent' && cc.declared > 0) notes.push(`Absent de l'attachement : ${toFixedFr(cc.declared, 1)} m provisoires`);
    if (cc.status === 'zero') notes.push('Mesuré à 0 m par le géomètre : 0 m certifié');
    if (cc.status === 'a_confirmer') notes.push(`0 m saisi sans confirmation : ${toFixedFr(cc.declared, 1)} m gardés au déclaré (rouvrez la saisie pour choisir « reportée » ou « réellement mesuré »)`);
    if (cc.prevDeclared > 0) notes.push(`Mesure cumulée : inclut ${toFixedFr(cc.prevDeclared, 1)} m provisoires des mois précédents non mesurés`);
    if (cc.regularisation) notes.push(`Régularisé en ${monthLabelFr(cc.regularisation.mois)} : ${toFixedFr(cc.regularisation.certified, 1)} m certifiés (${cc.regularisation.certified - cc.declared >= 0 ? '+' : '−'}${toFixedFr(Math.abs(cc.regularisation.certified - cc.declared), 1)} m)`);
    return { k: cc.k, certified: cc.k === null ? null : cc.certified, note: notes.join(' · ') || null };
  };
  const attRows: AttRow[] = (currentAttachement?.chantiers || []).map((c) => {
    const declare = productionByChantier[c.chantierId] || 0;
    const has = hasGeoRow(c);
    return {
      id: c.chantierId,
      name: c.chantierName,
      secteur: c.secteur || '',
      section: (['4', '9', '12', ''] as const).includes(c.galleryType as any) ? c.galleryType : sectionKeyOf(parseSection(c.galleryType)),
      declare,
      geo: has ? Number(c.metrageGeometre) : null,
      ecartPct: has ? computeEcartPctActual(Number(c.metrageGeometre), declare) : null,
      state: attStateOf(c.metrageGeometre, declare, has),
      ...certRowInfo(c.chantierId),
    };
  });
  const attMonthDeclaredAll = Object.values(productionByChantier).reduce((t, v) => t + v, 0);
  const attHistory: AttHistory[] = sortedHistory.map((hist) => {
    const hProdMap = prodMapByMonth[hist.mois] || {};
    const histTotalPlatef = (hist.chantiers || []).filter(hasGeoRow).reduce((t, c) => t + (hProdMap[c.chantierId] || 0), 0);
    const histGeo = Number(hist.totalMetrageGeometre) || 0;
    // Sans métrage géomètre ou sans registre scellé : pas de score (jamais un faux −100 %).
    const histMeasured = attHasGeo(hist);
    const histHasRegister = (consolidatedByMonth.get(hist.mois)?.daysCount || 0) > 0;
    const comparable = histMeasured && histHasRegister;
    return {
      mois: hist.mois,
      label: monthLabelFr(hist.mois),
      ecartPct: comparable ? computeEcartPctActual(histGeo, histTotalPlatef) : null,
      state: comparable ? attStateOf(histGeo, histTotalPlatef, true) : 'attente',
      sansRegistre: histMeasured && !histHasRegister,
    };
  });
  // Signature = VERROUILLAGE du mois (règles Firestore comprises). Annuler la signature exige un motif, tracé.
  // On n'écrit QUE les champs de la signature (updateDoc) : les métrages et la consommation ne sont jamais réécrits ici.
  const writeAttachementSignature = async (valide: boolean, motif?: string) => {
    if (!currentAttachement) return;
    const who = profile?.name || (valide ? 'Directeur technique' : 'Direction');
    const now = serverIso();
    const motifClean = (motif || '').trim();
    if (!valide && motifClean.length < 5) throw new Error('motif');
    // Signature (ou annulation) et sa trace : un seul lot (tout ou rien)
    const sigAudit = planAuditOp(profile?.email || profile?.name || 'DT', valide ? 'SIGNATURE ATTACHEMENTS' : 'ANNULATION SIGNATURE ATTACHEMENTS', 'TOUS LES SECTEURS', todayIso(),
        valide
          ? `Signature des attachements de ${monthLabelFr(selectedMois)} par ${who} : mois verrouillé.`
          : `Annulation de la signature des attachements de ${monthLabelFr(selectedMois)} par ${who}. Motif : ${motifClean}`);
    const sigBatch = writeBatch(db);
    sigBatch.update(doc(db, 'attachements', `SMI_${selectedMois}`), valide
      ? {
          valide: true, validePar: who, dateValidation: now,
          historiqueSignatures: arrayUnion({ action: 'signature', par: who, le: now }),
        }
      : {
          valide: false, validePar: null, dateValidation: null,
          motifAnnulation: motifClean, annulePar: who, dateAnnulation: now,
          historiqueSignatures: arrayUnion({ action: 'annulation', par: who, le: now, motif: motifClean }),
        });
    sigBatch.set(sigAudit.ref, sigAudit.data);
    await sigBatch.commit();
  };

  const bilan = getBilanJournal();
  const journalMetRate = bilan.sealed ? rateOf(bilan.totalReel, bilan.totalPlan) : null;
  const journalWagRate = bilan.sealed ? rateOf(bilan.totalWagonsReel, bilan.totalWagonsPlan) : null;
  // Cumul du mois de clôture auquel appartient le jour affiché (registres scellés)
  const journalMonthKey = resolveClosureMonth(journalDate);
  // Cumul de la période de clôture du jour affiché, jusqu'à ce jour inclus (registres scellés, mêmes règles que l'Analyse).
  const journalMonthCumul = useMemo(() => {
    const days = summariesOfMonth(journalMonthKey).filter(x => x.sealed && x.date <= journalDate);
    if (days.length === 0) return null;
    return {
      label: monthLabelFr(journalMonthKey),
      meters: days.reduce((t, x) => t + x.totalMeterageRealised, 0),
      wagons: days.reduce((t, x) => t + x.totalWagonsRealised, 0),
      anfo: days.reduce((t, x) => t + x.totalAnfo, 0),
      ratioAnfo: days.reduce((t, x) => t + x.ratioAnfo, 0),
      days: days.length,
    };
  }, [journalMonthKey, journalDate, closures, allProductionDocs, allPlanningSheets, todayStr, advances, wagonsTargetOf]); // eslint-disable-line react-hooks/exhaustive-deps
  // Jours dont le registre est SCELLÉ : « Précédent » et « Suivant » sautent les brouillons et les jours sans registre.
  const registerDates = useMemo(
    () => allProductionDocs.map((d: any) => String(d.id || '')).filter(id => /^\d{4}-\d{2}-\d{2}$/.test(id)).sort(),
    [allProductionDocs]
  );
  const journalPrevDate = (() => {
    let best: string | null = null;
    for (const d of registerDates) { if (d < journalDate) best = d; else break; }
    return best;
  })();
  const journalNextDate = (() => {
    return registerDates.find(d => d > journalDate && d <= todayStr) || null;
  })();
  const [generatingDayPdf, setGeneratingDayPdf] = useState(false);
  const expStats = getExplosifsStats();

  // ── Consommation par personne (onglet Explosifs) : réutilise computeRh et la certification, les mêmes calculs que le Dossier RH ──
  const allAttachements = useMemo(() => {
    const byMois = new Map<string, any>();
    historiqueAttachements.forEach((a: any) => { if (a?.mois) byMois.set(a.mois, a); });
    if (currentAttachement?.mois) byMois.set(currentAttachement.mois, currentAttachement);
    else if (currentAttachement) byMois.set(selectedMois, { ...currentAttachement, mois: selectedMois });
    return Array.from(byMois.values());
  }, [historiqueAttachements, currentAttachement, selectedMois]);
  const hasAnyCert = useMemo(() => allAttachements.some((a: any) => a?.certVersion), [allAttachements]);
  const explosifsCert = explosifsCertified && hasAnyCert;
  const certChantiersDT = useMemo(() => allChantiers.map((c: any) => ({ id: c.id, name: c.name, sector: c.sector, secteur: c.secteur, createdAt: c.createdAt, startDate: c.startDate, closedAt: c.closedAt })), [allChantiers]);
  const explosifsPeople = useMemo(() => {
    const monthDocs = allProductionDocs.filter(d => { const ds = d.date || d.id; return ds && isDateInMonthPeriod(ds, explosifsMonth, closures); });
    if (monthDocs.length === 0) return null;
    const certifier = explosifsCert ? buildCertifier({ docs: allProductionDocs, closures, chantiers: certChantiersDT, attachements: allAttachements }) : null;
    const opts: any = { chantiers: certChantiersDT, planningSheets: allPlanningSheets, advances, wagonsTargetFor: wagonsTargetOf, certifier, theoOf: (row: any) => theoreticalAnfoOfRowLib(row, allChantiers) };
    return computeRh(monthDocs, opts).people;
  }, [allProductionDocs, closures, explosifsMonth, certChantiersDT, allAttachements, explosifsCert, allPlanningSheets, advances, wagonsTargetOf, allChantiers]);
  const explosifsNameOf = (mat: string) => {
    const e = employees.find((x: any) => String(x.matricule || '').toUpperCase().trim() === mat.toUpperCase().trim());
    return e ? `${e.nom || ''} ${e.prenom || ''}`.trim() || mat : mat;
  };
  const explosifsPersons = useMemo(() => {
    const miners: any[] = [], aides: any[] = [];
    if (explosifsPeople) {
      explosifsPeople.forEach((s: any, mat: string) => {
        const mi = s.mineur, ai = s.aide;
        if (mi.postes > 0) miners.push({ matricule: mat, name: explosifsNameOf(mat), postes: mi.postes, rounds: mi.rounds, vr: mi.vr,
          metersDecl: mi.meters, metersCert: mi.metersCert, anfoDecl: mi.anfo, anfoCert: mi.anfoCert, tovex: mi.tovexCert, amorces: mi.amorcesCert,
          m18: mi.m18, r18: mi.r18, m24: mi.m24, r24: mi.r24, m18Cert: mi.m18Cert, m24Cert: mi.m24Cert, theo: mi.theo, knownAnfoDecl: mi.knownAnfo, knownAnfoCert: mi.knownAnfoCert,
          ratioAnfoDecl: mi.ratioAnfo, ratioAnfoCert: mi.ratioAnfoCert, ratioTovex: mi.ratioTovexCert });
        if (ai.postes > 0) aides.push({ matricule: mat, name: explosifsNameOf(mat), postes: ai.postes, rounds: ai.rounds, vr: ai.vr,
          metersDecl: ai.meters, metersCert: ai.metersCert, anfoDecl: ai.anfo, anfoCert: ai.anfoCert, tovex: ai.tovexCert, amorces: ai.amorcesCert,
          m18: ai.m18, r18: ai.r18, m24: ai.m24, r24: ai.r24, m18Cert: ai.m18Cert, m24Cert: ai.m24Cert, theo: ai.theo, knownAnfoDecl: ai.knownAnfo, knownAnfoCert: ai.knownAnfoCert,
          ratioAnfoDecl: ai.ratioAnfo, ratioAnfoCert: ai.ratioAnfoCert, ratioTovex: ai.ratioTovexCert });
      });
    }
    return { miners, aides };
  }, [explosifsPeople, employees]); // eslint-disable-line react-hooks/exhaustive-deps
  // Secteurs : mêmes sommes que l'onglet (déclaré) + version certifiée ligne par ligne (certifier).
  const explosifsSectors = useMemo(() => {
    const certifier = explosifsCert ? buildCertifier({ docs: allProductionDocs, closures, chantiers: certChantiersDT, attachements: allAttachements }) : null;
    const base: Record<string, any> = {};
    (['Imiter 1', 'Imiter 2', 'Imiter Est'] as const).forEach(n => { base[n] = { name: n, metersDecl: 0, metersCert: 0, anfoDecl: 0, anfoCert: 0, tovex: 0, amorces: 0, rounds: 0, vr: 0, theo: 0, knownAnfoDecl: 0, knownAnfoCert: 0, ratioAnfoDecl: 0, ratioAnfoCert: 0, ratioTovex: 0 }; });
    allProductionDocs.forEach(d => {
      const ds = d.date || d.id; if (!ds || !isDateInMonthPeriod(ds, explosifsMonth, closures)) return;
      POSTE_KEYS_DT.forEach(pKey => (d.postes?.[pKey]?.minage || []).forEach((row: any) => {
        const sec = sectorKeyOf(row); if (!sec) return;
        // Porte du métrage : un creusement divers vaut 0 m et ses explosifs restent hors des ratios « par mètre »
        const r = row.reel || row; const m = countedRealMeters(row); const anfo = Number(r.anfo || 0) || 0;
        const L = certifier ? certifier.lineOf(row, String(ds).substring(0, 10)) : null;
        const theo = theoreticalAnfoOfRowLib(row, allChantiers);
        const b = base[sec];
        b.metersDecl += m; b.metersCert += m * (L ? L.meterFactor : 1);
        b.anfoDecl += anfo; b.anfoCert += anfo * (L ? L.anfoFactor : 1);
        b.tovex += (Number(r.tovex || 0) || 0) * (L ? L.tovexFactor : 1); b.amorces += (Number(r.amorces || r.ammorces || 0) || 0) * (L ? L.amorcesFactor : 1);
        if (countsInMeterRatios(row)) { b.ratioAnfoDecl += anfo; b.ratioAnfoCert += anfo * (L ? L.anfoFactor : 1); b.ratioTovex += (Number(r.tovex || 0) || 0) * (L ? L.tovexFactor : 1); }
        b.rounds += Number(r.realRounds || r.rounds || 0) || 0;   // volées réussies (comme le haut de l'onglet)
        if (r.volee_ratee === true) b.vr += 1;                    // volées ratées comptées à part
        if (theo !== null) { b.theo += theo; b.knownAnfoDecl += anfo; b.knownAnfoCert += anfo * (L ? L.anfoFactor : 1); }
      }));
    });
    return (['Imiter 1', 'Imiter 2', 'Imiter Est'] as const).map(n => base[n]);
  }, [allProductionDocs, closures, explosifsMonth, certChantiersDT, allAttachements, explosifsCert, allChantiers]);

  const generateMonthlyReport = async () => {
    setGeneratingPDF(true);
    // La fenêtre est ouverte tout de suite (clic de l'utilisateur) ; la bibliothèque PDF (~900 Ko) n'est chargée qu'ici,
    // au lieu d'alourdir le chargement de toute la page Espace DT.
    const win = window.open('', '_blank');
    if (!win) { setGeneratingPDF(false); setDtNotice("Le navigateur a bloqué l'ouverture du rapport. Autorisez les fenêtres pop-up pour ce site, puis réessayez."); return; }
    let html2pdfLibSrc = '';
    try {
      html2pdfLibSrc = (await import('html2pdf.js/dist/html2pdf.bundle.min.js?raw')).default;
    } catch {
      win.close();
      setGeneratingPDF(false);
      setDtNotice("Le rapport mensuel n'a pas pu être préparé (chargement du module PDF). Réessayez dans un instant.");
      return;
    }

    const totalMeteragePlatf = rapportHistory.reduce((s, d) => s + (d.totalMeterageRealised || 0), 0);
    const totalMeteragePlan = rapportHistory.reduce((s, d) => s + (d.totalMeteragePlanned || 0), 0);
    const totalMetrageGeo = rapportAttachement && attHasGeo(rapportAttachement) ? (Number(rapportAttachement.totalMetrageGeometre) || 0) : null;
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

    // ── Données enrichies du rapport : secteurs, explosifs séparés, volées ratées, déclaré vs géomètre ──
    const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const rapportDays = buildAlignedDays({ reportType: 'month', filterMonth: rapportMonth, closures, productionDocs: allProductionDocs, planningSheets: allPlanningSheets, todayStr });
    const rapportSectors = computeSectorAggregates(rapportDays, allChantiers, advances).sectors;
    const rapportRegs = rapportDays.filter(d => d.prodDoc).map(d => d.prodDoc);
    const rapportSondages = sondageMonthTable(rapportRegs, (id) => allChantiers.find((c: any) => c.id === id)?.name || '');
    const sondageOfSector = (name: string) => annexTotals(rapportRegs, { annexTypes: annexTypesOf(platformRaw), rowFilter: (row) => normalizeSectorName(recordSectorOf(row, allChantiers)) === name }).sondageMeters;
    const rapportBlastRows = collectBlastRows(rapportDays.filter(d => d.prodDoc).map(d => ({ date: d.prodDate, doc: d.prodDoc })), blastOpts);
    const bt = blastTotalsOf(rapportBlastRows);
    const blastOfSector = (name: string) => blastTotalsOf(rapportBlastRows.filter(r => r.sector === name));
    const otherBlast = blastTotalsOf(rapportBlastRows.filter(r => !BLAST_SECTORS.includes(r.sector as any)));
    const totalDeblayage = rapportHistory.reduce((s, d) => s + (d.totalDeblayageRealised || 0), 0);
    const totalDeblayagePlan = rapportHistory.reduce((s, d) => s + (d.totalDeblayagePlanned || 0), 0);
    const totalTovex = rapportHistory.reduce((s, d) => s + (d.totalTovex || 0), 0);
    const totalAmorces = rapportHistory.reduce((s, d) => s + (d.totalAmorces || 0), 0);
    const ratedRows = rapportBlastRows.filter(r => r.ratee);
    const declaredByChantier = getMonthlyProductionByChantier(rapportMonth);
    const attRowsPdf = (rapportAttachement?.chantiers || []).map((c: any) => {
      const declare = declaredByChantier[c.chantierId] || 0;
      const has = hasGeoRow(c);
      const geo = has ? Number(c.metrageGeometre) || 0 : null;
      const ecart = has ? computeEcartPctActual(geo as number, declare) : null;
      return { name: c.chantierName || c.chantierId, secteur: c.secteur || '—', declare, geo, ecart, state: attStateOf(c.metrageGeometre, declare, has) };
    });
    const attIds = new Set((rapportAttachement?.chantiers || []).map((c: any) => c.chantierId));
    const outsideAttM = Object.entries(declaredByChantier).reduce((t, [id, v]) => (attIds.has(id) ? t : t + (v as number)), 0);
    const rapportPeriod = getMonthPeriod(rapportMonth, closures);
    const geoMeasuredRows = attRowsPdf.filter((a: any) => a.geo !== null);
    const declMeasuredPdf = geoMeasuredRows.reduce((t: number, a: any) => t + a.declare, 0);
    const geoSumPdf = geoMeasuredRows.reduce((t: number, a: any) => t + (a.geo as number), 0);
    const pendingAttM = attRowsPdf.filter((a: any) => a.geo === null).reduce((t: number, a: any) => t + a.declare, 0);
    const pctTxt = (v: number | null) => v === null ? '—' : `${v > 0 ? '+' : ''}${toFixedFr(v, 1)} %`;
    // Ratios « par mètre » déjà calculés par la revue des tirs, sans les explosifs des creusements divers (porte du métrage)
    const perMeter = (v: number | null, d: number) => v === null ? '—' : toFixedFr(v, d);

    const [year, month] = rapportMonth.split('-');
    const monthNames = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
    const monthLabel = `${monthNames[parseInt(month) - 1]} ${year}`;

    const html = `<!DOCTYPE html>
    <html lang="fr">
    <head>
      <meta charset="UTF-8">
      <title>Rapport Production — HYDROMINES - SMI — ${monthLabel}</title>
      <script>${html2pdfLibSrc}</script>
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
        .header { background: #fffcf1; border-bottom: 3px solid #d9b45a; padding: 20px 28px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
        .header-left h1 { color: #0e2a38; font-size: 16px; font-weight: 900; text-transform: uppercase; letter-spacing: 2px; }
        .header-left p { color: #7c6a3e; font-size: 9px; text-transform: uppercase; letter-spacing: 1px; margin-top: 3px; }
        .header-right { text-align: right; }
        .header-right .mois { color: #0e2a38; font-size: 18px; font-weight: 900; text-transform: uppercase; }
        .header-right .site { color: #64748b; font-size: 9px; text-transform: uppercase; letter-spacing: 1px; margin-top: 2px; }
        .section-title { font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 1.5px; color: #7c6a3e; border-left: 4px solid #d9b45a; padding-left: 10px; margin: 18px 0 10px; }
        .kpi-grid { display: grid; grid-template-columns: repeat(4,1fr); gap: 12px; margin-bottom: 18px; }
        .kpi { border: 1.5px solid #e2e8f0; border-radius: 8px; padding: 12px; text-align: center; }
        .kpi-value { font-size: 22px; font-weight: 900; color: #0e2a38; }
        .kpi-label { font-size: 8px; text-transform: uppercase; color: #64748b; font-weight: 700; margin-top: 3px; letter-spacing: 0.8px; }
        .kpi-sub { font-size: 8px; color: #94a3b8; margin-top: 2px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
        th { background: #fbf8ef; color: #7c6a3e; border-bottom: 1.5px solid #e2c675; padding: 6px 6px; font-size: 8px; letter-spacing: 0.3px; text-align: left; }
        td { padding: 5px 6px; border-bottom: 1px solid #f1f5f9; font-size: 9.5px; }
        tr:nth-child(even) td { background: #f8fafc; }
        tr { page-break-inside: avoid; }
        .section-title { page-break-after: avoid; }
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
      <div class="no-print" style="background:#fffcf1; padding:12px 24px; display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #d9b45a; font-family: system-ui, -apple-system, sans-serif; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);">
        <div style="display:flex; align-items:center; gap:8px;">
          <div>
            <div style="color:#0e2a38; font-weight:800; font-size:13px; text-transform:uppercase; letter-spacing:0.5px;">Aperçu du Rapport Mensuel</div>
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
              Généré le ${format(serverNow(), 'dd/MM/yyyy')} · Direction technique
            </p>
          </div>
          <div class="header-right">
            <div class="mois">${monthLabel}</div>
            <div class="site">Période : ${formatDateFr(rapportPeriod.start)} au ${formatDateFr(rapportPeriod.end)}</div>
            <div class="site">Mine Souterraine d'Argent</div>
          </div>
        </div>

        <div class="section-title">Indicateurs Clés de Performance</div>
      <div class="kpi-grid">
        <div class="kpi">
          <div class="kpi-value">${toFixedFr(totalMeteragePlatf, 0)} m</div>
          <div class="kpi-label">Métrage Plateforme</div>
          <div class="kpi-sub">Tous chantiers · Prévu : ${toFixedFr(totalMeteragePlan, 0)} m</div>
        </div>
        ${totalMetrageGeo !== null ? `
        <div class="kpi">
          <div class="kpi-value" style="color:#16a34a">
            ${toFixedFr(totalMetrageGeo, 0)} m
          </div>
          <div class="kpi-label">Métrage Géomètre Officiel</div>
          <div class="kpi-sub">Chantiers mesurés seulement (${toFixedFr(declMeasuredPdf, 0)} m déclarés sur ces chantiers) · Attachements géomètre SMI</div>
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

      ${rapportAttachement && attHasGeo(rapportAttachement) ? `
      <div class="attachement-box">
        Attachements géomètres disponibles — Métrage officiel :
        <strong>${toFixedFr(Number(rapportAttachement.totalMetrageGeometre) || 0, 1)} m</strong>
        (dont 9 m² : ${toFixedFr(Number(rapportAttachement.totalMetrage9m2) || 0, 1)} m |
        12 m² : ${toFixedFr(Number(rapportAttachement.totalMetrage12m2) || 0, 1)} m${Number(rapportAttachement.totalMetrage4m2) > 0 ? ` | 4 m² : ${toFixedFr(Number(rapportAttachement.totalMetrage4m2), 1)} m` : ''}${Object.entries((rapportAttachement.totalMetrageParSection || {}) as Record<string, number>).filter(([k, v]) => !['9', '12', '4'].includes(k) && Number(v) > 0).map(([k, v]) => ` | ${k} m² : ${toFixedFr(Number(v), 1)} m`).join('')})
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
            <th>Déblayé (m³)</th>
            <th>ANFO (kg)</th>
            <th>Tovex (kg)</th>
            <th>Amorces</th>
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
              <td>${toFixedFr(d.totalDeblayageRealised || 0, 1)}</td>
              <td>${toFixedFr(d.totalAnfo || 0, 0)}</td>
              <td>${toFixedFr(d.totalTovex || 0, 1)}</td>
              <td>${toFixedFr(d.totalAmorces || 0, 0)}</td>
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
            <td>${toFixedFr(totalDeblayage, 1)}</td>
            <td>${toFixedFr(totalAnfo, 0)} kg</td>
            <td>${toFixedFr(totalTovex, 1)} kg</td>
            <td>${toFixedFr(totalAmorces, 0)}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
      <p class="note">
        Seuls les registres scellés sont comptés.${nbNonRealises > 0 ? ` ${nbNonRealises} jour${nbNonRealises > 1 ? 's' : ''} passé${nbNonRealises > 1 ? 's' : ''} avec un planning mais sans registre scellé : prévu compté, réalisé = 0.` : ''}
        Couleurs du taux : vert ≥ 100 %, orange 80–99 %, rouge &lt; 80 %.
      </p>

      <div class="section-title">Minage par type d'avancement et sondages T28</div>
      ${typeBreakdownHtml(typeBreakdown(rapportRegs, rapportDays.filter(d => !d.prodDoc && d.planDoc).map(d => d.planDoc)))}

      <div class="section-title">Réalisation par secteur</div>
      <table>
        <thead>
          <tr><th>Secteur</th><th>Forage prévu (m)</th><th>Forage réalisé (m)</th><th>Taux forage</th><th>Sondage T28 (m)</th><th>Total forage + sondage (m)</th><th>Déblayage prévu (m³)</th><th>Déblayage réalisé (m³)</th><th>Taux déblayage</th></tr>
        </thead>
        <tbody>
          ${rapportSectors.map(sec => `
          <tr>
            <td><strong>${esc(sec.name)}</strong></td>
            <td>${toFixedFr(sec.planMet, 1)}</td>
            <td><strong>${toFixedFr(sec.realMet, 1)}</strong></td>
            <td><span class="badge ${badgeOf(sec.metSuccessRate)}">${sec.metSuccessRate === null ? '—' : `${toFixedFr(sec.metSuccessRate, 0)}%`}</span></td>
            <td>${toFixedFr(sondageOfSector(sec.name), 2)}</td>
            <td><strong>${toFixedFr(sec.realMet + sondageOfSector(sec.name), 2)}</strong></td>
            <td>${toFixedFr(sec.planVol, 1)}</td>
            <td><strong>${toFixedFr(sec.realVol, 1)}</strong></td>
            <td><span class="badge ${badgeOf(sec.volSuccessRate)}">${sec.volSuccessRate === null ? '—' : `${toFixedFr(sec.volSuccessRate, 0)}%`}</span></td>
          </tr>`).join('')}
        </tbody>
      </table>
      <p class="note">Déblayage du mois : ${toFixedFr(totalDeblayage, 1)} m³ réalisés pour ${toFixedFr(totalDeblayagePlan, 1)} m³ prévus${Math.abs(totalDeblayage - rapportSectors.reduce((a, x) => a + x.realVol, 0)) > 0.05 ? ` (dont ${toFixedFr(totalDeblayage - rapportSectors.reduce((a, x) => a + x.realVol, 0), 1)} m³ sans secteur reconnu, non repris dans le tableau)` : ''}. Le Bure Imiter Est est compté dans Imiter Est.</p>

      ${rapportSondages.length ? `
      <div class="section-title">Sondages T28</div>
      <table>
        <thead><tr><th>Chantier</th><th>Sondage n°</th><th>Lignes</th><th>Réalisé (m)</th></tr></thead>
        <tbody>
          ${rapportSondages.map(r => `<tr><td><strong>${esc(r.chantierName)}</strong></td><td>${esc(r.sondageName)}${r.ratees ? ` (${r.ratees} raté${r.ratees > 1 ? 's' : ''})` : ''}</td><td>${r.lines}</td><td><strong>${toFixedFr(r.real, 2)}</strong></td></tr>`).join('')}
        </tbody>
        <tfoot><tr><td colspan="2">Total du mois : ${rapportSondages.length} sondage${rapportSondages.length > 1 ? 's' : ''}</td><td>${rapportSondages.reduce((t, r) => t + r.lines, 0)}</td><td>${toFixedFr(rapportSondages.reduce((t, r) => t + r.real, 0), 2)}</td></tr></tfoot>
      </table>` : ''}

      <div class="section-title">Explosifs du mois (ANFO, Tovex et amorces comptés séparément)</div>
      <table>
        <thead>
          <tr><th>Secteur</th><th>Tirs</th><th>Mètres forés</th><th>ANFO (kg)</th><th>ANFO (kg/m)</th><th>Tovex (kg)</th><th>Tovex (kg/m)</th><th>Amorces</th><th>Amorces (/m)</th></tr>
        </thead>
        <tbody>
          ${BLAST_SECTORS.map(name => { const t = blastOfSector(name); return `
          <tr>
            <td><strong>${esc(name)}</strong></td>
            <td>${t.tirs}</td>
            <td>${toFixedFr(t.meters, 1)}</td>
            <td>${toFixedFr(t.anfo, 0)}</td>
            <td>${perMeter(t.anfoPerMeter, 1)}</td>
            <td>${toFixedFr(t.tovex, 1)}</td>
            <td>${perMeter(t.tovexPerMeter, 2)}</td>
            <td>${toFixedFr(t.amorces, 0)}</td>
            <td>${perMeter(t.amorcesPerMeter, 2)}</td>
          </tr>`; }).join('')}
          ${otherBlast.tirs > 0 ? `
          <tr>
            <td><strong>Secteur non renseigné</strong></td>
            <td>${otherBlast.tirs}</td><td>${toFixedFr(otherBlast.meters, 1)}</td>
            <td>${toFixedFr(otherBlast.anfo, 0)}</td><td>${perMeter(otherBlast.anfoPerMeter, 1)}</td>
            <td>${toFixedFr(otherBlast.tovex, 1)}</td><td>${perMeter(otherBlast.tovexPerMeter, 2)}</td>
            <td>${toFixedFr(otherBlast.amorces, 0)}</td><td>${perMeter(otherBlast.amorcesPerMeter, 2)}</td>
          </tr>` : ''}
        </tbody>
        <tfoot>
          <tr style="background:#f1f5f9; font-weight:900;">
            <td>TOTAL MOIS</td><td>${bt.tirs}</td><td>${toFixedFr(bt.meters, 1)}</td>
            <td>${toFixedFr(bt.anfo, 0)}</td><td>${perMeter(bt.anfoPerMeter, 1)}</td>
            <td>${toFixedFr(bt.tovex, 1)}</td><td>${perMeter(bt.tovexPerMeter, 2)}</td>
            <td>${toFixedFr(bt.amorces, 0)}</td><td>${perMeter(bt.amorcesPerMeter, 2)}</td>
          </tr>
        </tfoot>
      </table>
      <p class="note">
        ${bt.anfoPctOfTheo === null ? 'ANFO : aucun gabarit connu, pas de comparaison au théorique.' : `ANFO réel : ${toFixedFr(bt.anfoPctOfTheo, 0)} % du théorique calculé (${toFixedFr(bt.knownAnfo, 0)} kg réels pour ${toFixedFr(bt.theo, 0)} kg théoriques, tolérance ± ${EXPLOSIFS_ECART_TOLERANCE_PCT} %).`}
        ${Math.abs(totalAnfo - bt.anfo) > 0.5 || Math.abs(totalTovex - bt.tovex) > 0.05 ? ` Ce tableau ne compte que les lignes où l'on a tiré (au moins une volée ou une volée ratée) : le détail journalier ci-dessus totalise ${toFixedFr(totalAnfo, 0)} kg d'ANFO et ${toFixedFr(totalTovex, 1)} kg de Tovex, toutes lignes confondues.` : ''}
        ${bt.unknownRounds > 0 ? ` ${bt.unknownRounds} volée${bt.unknownRounds > 1 ? 's' : ''} sans gabarit connu exclue${bt.unknownRounds > 1 ? 's' : ''} de cette comparaison.` : ''}
      </p>

      <div class="section-title">Volées ratées</div>
      ${ratedRows.length === 0 ? `<p class="note">Aucune volée ratée déclarée sur ${bt.tirs} tir${bt.tirs > 1 ? 's' : ''} ce mois-ci.</p>` : `
      <table>
        <thead><tr><th>Date</th><th>Poste</th><th>Secteur</th><th>Chantier</th><th>Mineur</th></tr></thead>
        <tbody>
          ${ratedRows.slice(0, 25).map(r => `
          <tr>
            <td>${formatDateFr(r.date)}</td>
            <td>${r.poste}</td>
            <td>${esc(r.sector || '—')}</td>
            <td>${esc(r.chantier)}</td>
            <td>${esc(r.miner?.name || '—')}</td>
          </tr>`).join('')}
        </tbody>
      </table>
      <p class="note">${ratedRows.length} volée${ratedRows.length > 1 ? 's' : ''} ratée${ratedRows.length > 1 ? 's' : ''} sur ${bt.tirs} tir${bt.tirs > 1 ? 's' : ''} (${bt.successPct === null ? '—' : toFixedFr(bt.successPct, 1)} % de réussite).${ratedRows.length > 25 ? ` Les 25 premières sont listées.` : ''}</p>`}

      <div class="section-title">Déclaré et géomètre par chantier</div>
      ${attRowsPdf.length === 0 ? `<p class="note">Aucun attachement géomètre saisi pour ${monthLabel}.</p>` : `
      <table>
        <thead><tr><th>Chantier</th><th>Secteur</th><th>Déclaré (m)</th><th>Géomètre (m)</th><th>Écart</th><th>État</th></tr></thead>
        <tbody>
          ${attRowsPdf.map((a: any) => `
          <tr>
            <td><strong>${esc(a.name)}</strong></td>
            <td>${esc(a.secteur)}</td>
            <td>${toFixedFr(a.declare, 1)}</td>
            <td>${a.geo === null ? 'En attente' : toFixedFr(a.geo, 1)}</td>
            <td>${pctTxt(a.ecart)}</td>
            <td>${a.state === 'attente' ? '<span class="badge badge-grey">En attente</span>' : a.state === 'conforme' ? '<span class="badge badge-green">Conforme</span>' : a.state === 'surveiller' ? '<span class="badge badge-amber">À surveiller</span>' : a.state === 'gonflage' ? '<span class="badge badge-red">Gonflage</span>' : '<span class="badge badge-grey">Sous-déclaré</span>'}</td>
          </tr>`).join('')}
        </tbody>
        <tfoot>
          <tr style="background:#f1f5f9; font-weight:900;">
            <td>TOTAL chantiers mesurés</td><td></td>
            <td>${toFixedFr(declMeasuredPdf, 1)}</td>
            <td>${geoMeasuredRows.length > 0 ? toFixedFr(geoSumPdf, 1) : '—'}</td>
            <td>${geoMeasuredRows.length > 0 ? pctTxt(computeEcartPctActual(geoSumPdf, declMeasuredPdf)) : '—'}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
      <p class="note">Écart = (déclaré − géomètre) ÷ géomètre : positif = déclaré supérieur au géomètre. Conforme jusqu'à ± ${SEUIL_FIABLE_MAX} %, gonflage au-delà de + ${SEUIL_SUSPECT} %. « En attente » : le géomètre n'a pas encore mesuré ce chantier, aucun écart n'est calculé.${pendingAttM > 0.05 ? ` ${toFixedFr(pendingAttM, 1)} m déclarés concernent des chantiers pas encore mesurés par le géomètre (hors total).` : ''}${outsideAttM > 0.05 ? ` ${toFixedFr(outsideAttM, 1)} m déclarés concernent des chantiers absents de l'attachement.` : ''}</p>`}

      <div class="footer">
        <div>HYDROMINES - SMI | Document Confidentiel</div>
        <div class="signature-box">
          Directeur Technique
        </div>
      </div>
      </div>
    </body></html>`;

    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => { setGeneratingPDF(false); }, 600);
  };

  const overviewBilan = getBilanJournal();
  const overviewExplosifs = getExplosifsStats();
  // Synthèse du mois (période de clôture) : mêmes jours que les pages d'Analyse — registres scellés + jours passés « prévu non réalisé ».
  const getHeroSynthesis = () => {
    const days = buildAlignedDays({
      reportType: 'month', filterMonth: selectedMois, closures,
      productionDocs: allProductionDocs, planningSheets: allPlanningSheets, todayStr
    });
    const sums = buildDaySummaries(days, { advances, wagonsTargetOf });
    const totalReel = sums.reduce((s, d) => s + d.totalMeterageRealised, 0);
    const totalPlan = sums.reduce((s, d) => s + d.totalMeteragePlanned, 0);
    const monthAgg = computeSectorAggregates(days, allChantiers, advances);
    const { sectors } = monthAgg;
    const sectorReelTotal = sectors.reduce((s, v) => s + v.realMet, 0);
    const best = sectorReelTotal > 0 ? [...sectors].sort((a, b) => b.realMet - a.realMet)[0] : null;
    return {
      days,
      monthAgg,
      pct: rateOf(totalReel, totalPlan),
      totalReel,
      totalPlan,
      bestSector: best && totalReel > 0 ? { name: best.name, contribution: (best.realMet / totalReel) * 100 } : null
    };
  };

  /**
   * Vue d'ensemble : un seul mois pilote la page (décision de Yahya, 4 déc. 2026).
   * Le mois de clôture en cours laisse « Santé des secteurs » sur le jour en direct ; un autre mois bascule
   * les cadrans sur « Mois » et place le Journal sur le dernier jour scellé de ce mois (navigation libre ensuite).
   * « Poste en cours » n'est jamais concerné : il reste toujours en direct.
   */
  const overviewCurrentMonth = monthKeyForDate(miningDayIso(), closures);
  const chooseOverviewMonth = (m: string) => {
    if (!m) return;
    setSelectedMois(m);
    setRapportMonth(m);
    setSectorScope(m === overviewCurrentMonth ? 'day' : 'month');
    const today = miningDayIso();
    const per = getMonthPeriod(m, closures);
    const sealedDays = allProductionDocs
      .map(d => String(d.date || d.id))
      .filter(d => d >= per.start && d <= per.end && d <= today)
      .sort();
    pickJournalDate(sealedDays[sealedDays.length - 1] || (per.end < today ? per.end : today));
  };

  const heroSynthesis = getHeroSynthesis();
  const overviewSectorHealth = getSectorHealth(sectorScope, heroSynthesis.days, heroSynthesis.monthAgg);
  const bureFocusData = getBureFocusData(bureFocusPeriod);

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
  // Calcul lourd (tout l'historique des registres) : refait seulement quand les données changent.
  const comparisonData = useMemo(() => getComparisonData(), [allProductionDocs, closures, historiqueAttachements, todayStr, allChantiers]); // eslint-disable-line react-hooks/exhaustive-deps
  // Référence réelle du simulateur : dernier mois de clôture COMPLET ayant des volées (à défaut, le mois en cours).
  const simRef = (() => {
    const withData = comparisonData.filter(d => d.ratioRounds > 0 && d.declaredMeters > 0);
    const complete = withData.filter(d => !d.isCurrent);
    const ref = complete.length > 0 ? complete[complete.length - 1] : withData[withData.length - 1];
    if (!ref) return null;
    return {
      month: ref.month,
      partial: ref.isCurrent,
      // Porte du métrage : volées, ANFO et mètres des seules lignes comptées au mètre (jamais un creusement divers)
      rounds: ref.ratioRounds,
      meters: ref.declaredMeters,
      anfo: ref.ratioAnfo,
      advancePerRound: ref.declaredMeters / ref.ratioRounds,
      kgPerMeter: ref.ratioAnfo / ref.declaredMeters,
    };
  })();
  const simVolees = simVoleesIn ?? (simRef ? simRef.rounds : 100);
  const simLongueur = simLongueurIn ?? (simRef ? simRef.advancePerRound : 2.0);
  const simSucces = simSuccesIn ?? 100;
  const simChargeTarget = simChargeIn ?? (simRef ? simRef.kgPerMeter : 20);
  const simMetres = simVolees * simLongueur * (simSucces / 100);
  const simAnfoKg = simMetres * simChargeTarget;
  const chefsForCurrentPost = getChefsForCurrentPost();
  // Aide-mineurs classés sur la MÊME période que les autres classements (registres scellés de la période),
  // et sur la période précédente pour l'évolution des rangs.
  // Classement bâti sur ce qui est RÉELLEMENT inscrit dans les registres scellés (comme les mineurs et les conducteurs) :
  // un aide-mineur devenu inactif, promu ou venu en dépannage garde ses mètres assistés du mois.
  const rankAssistants = (days: AlignedDay[]) => {
    const docs = days.map(d => d.prodDoc).filter(Boolean);
    const seen = new Map<string, string>(); // matricule → nom inscrit au registre
    docs.forEach((pDoc: any) => POSTE_KEYS_DT.forEach(pKey => {
      (pDoc.postes?.[pKey]?.minage || []).forEach((row: any) => {
        const r = row.reel || row;
        const mat = typeof r.assistantMatricule === 'string' ? r.assistantMatricule.trim().toUpperCase() : '';
        if (mat && !seen.has(mat)) seen.set(mat, String(r.assistantName || '').trim());
      });
    }));
    return Array.from(seen.entries())
      .map(([mat, regName]) => {
        const e: any = employees.find((x: any) => String(x.matricule || '').trim().toUpperCase() === mat);
        return {
          ...calculateAssistantMinerStats(mat, docs),
          name: e ? `${e.nom || ''} ${e.prenom || ''}`.trim() : (regName || mat)
        };
      })
      .filter((s: any) => s.totalMetersAssisted > 0)
      .sort((a: any, b: any) => b.totalMetersAssisted - a.totalMetersAssisted || b.roundsAssisted - a.roundsAssisted);
  };
  const aideMineurRanking = rankAssistants(compareAlignedDays);
  const aideMineurPrevRanking = rankAssistants(comparePrevAlignedDays);
  // Les courbes du Focus Bure suivent son sélecteur de période. Pour « Dernier jour scellé », un seul point ne
  // dirait rien : elles montrent les 7 jours qui se terminent à ce jour.
  const bureChartStart = bureFocusPeriod === 'jour' ? addDaysStr(bureFocusData.end, -6) : bureFocusData.start;
  const bureChartEnd = bureFocusData.end;
  const deblayageVolumeData = getDeblayageVolumeDaily(bureChartStart, bureChartEnd);
  const bureEngineDailyTrend = getBureEngineDailyTrend(bureChartStart, bureChartEnd);
  const extractionDailyTrend = getExtractionDailyTrend(bureChartStart, bureChartEnd);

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



  // ── Vue d'ensemble : données du bandeau, du mini-menu et des blocs repliables ──────────────
  const gonflage = (() => {
    // Les métrages géomètres ne sont signés et saisis QU'À LA FIN DU MOIS : le gonflage ne se calcule donc
    // QUE sur les chantiers dont le géomètre a réellement saisi (reel > 0). Sans score géomètre : « attente », aucune alerte.
    const chantiersAtt = currentAttachement?.chantiers || [];
    const chantiersGeometre = chantiersAtt.filter((c: any) => hasGeoRow(c));
    let gonflageTotal = 0;
    let nbChefs = 0;
    let nbSurveiller = 0; // à surveiller (+10 à +15 %)
    let nbSous = 0;       // sous-déclarés (< −10 %)
    let pire: { nom: string; metres: number } | null = null;
    for (const c of chantiersGeometre as any[]) {
      const declare = productionByChantier[c.chantierId] || 0;
      const stt = attStateOf(c.metrageGeometre, declare, true);
      if (stt === 'surveiller') nbSurveiller++;
      if (stt === 'sous') nbSous++;
      const reel = Number(c.metrageGeometre) || 0;
      const g = declare - reel;
      if (g > 0 && isGonflageSuspect(c.metrageGeometre, declare, true)) {
        gonflageTotal += g;
        nbChefs++;
        if (!pire || g > pire.metres) pire = { nom: c.chantierName, metres: g };
      }
    }
    const etat: 'attente' | 'alerte' | 'conforme' =
      chantiersGeometre.length === 0 ? 'attente' : nbChefs > 0 ? 'alerte' : 'conforme';
    // Une ligne par chantier de l'attachement : déclaré (plateforme), géomètre, écart (règle des Attachements).
    const rows = (chantiersAtt as any[]).map((c) => {
      const declare = productionByChantier[c.chantierId] || 0;
      const measured = hasGeoRow(c);
      return {
        name: c.chantierName, sector: c.secteur || '', declare,
        geo: measured ? Number(c.metrageGeometre) : null,
        ecartPct: measured ? computeEcartPctActual(Number(c.metrageGeometre), declare) : null,
        suspect: isGonflageSuspect(c.metrageGeometre, declare, measured),
      };
    });
    // Sans attachement enregistré : le déclaré du mois reste visible, chantier par chantier.
    const rowsOrDeclared = rows.length > 0 ? rows : allChantiers
      .filter((c: any) => (productionByChantier[c.id] || 0) > 0)
      .map((c: any) => ({ name: c.name, sector: c.sector || c.secteur || '', declare: productionByChantier[c.id] || 0, geo: null, ecartPct: null, suspect: false }));
    return { etat, gonflageTotal, nbChefs, nbSurveiller, nbSous, pire, rows: rowsOrDeclared };
  })();

  // Volées ratées & explosifs : les tirs du mois de clôture affiché et ceux du mois précédent (registres scellés).
  const blastNameOf = (mat: string, fallback?: string): string => {
    const e = employees.find((x: any) => String(x.matricule || '').toUpperCase().trim() === String(mat || '').toUpperCase().trim());
    const full = e ? `${e.prenom || ''} ${e.nom || ''}`.trim() : '';
    return full || (fallback || '').trim() || mat;
  };
  const blastOpts = { chantiers: allChantiers, theoOf: theoreticalAnfoOfRow, nameOf: blastNameOf };

  // ── JOURNAL : tout ce que la page du jour affiche ─────────────────────────────────────────────
  const personName = (mat: unknown, fallback?: string): string | null => {
    const m = typeof mat === 'string' ? mat.trim().toUpperCase() : '';
    if (m) return blastNameOf(m, fallback);
    return (fallback || '').trim() || null;
  };
  // Chefs d'un secteur (chef + second chef) ; chefs d'un poste = chefs de TOUS ses secteurs (sans doublon).
  // `post.chiefMatricule` (ancien champ) ne sert que si aucun chef de secteur n'est renseigné : il ne contient que le premier.
  const sectorChefsLabel = (sc: any): string | null => {
    const a = personName(sc?.chiefMatricule, sc?.chiefName);
    const b = personName(sc?.secondChiefMatricule, sc?.secondChiefName);
    return [a, b].filter(Boolean).join(' / ') || null;
  };
  const posteChefsLabel = (post: any): string | null => {
    const names: string[] = [];
    Object.keys(post?.sectorChefs || {}).forEach(sec => {
      const l = sectorChefsLabel(post.sectorChefs[sec]);
      if (l) l.split(' / ').forEach(n => { if (!names.includes(n)) names.push(n); });
    });
    if (names.length) return names.join(' · ');
    return personName(post?.chiefMatricule, post?.chiefName);
  };
  const journalResolvedIds = new Set(journalExplications.filter(e => isResolvedStatus(e.status)).map(e => e.id));
  const journalPostes: JournalPoste[] = ([1, 2, 3] as const).map((n) => {
    const pKey = `poste${n}`;
    const post = journalProduction?.postes?.[pKey];
    const status: PosteStatus = journalSealed ? 'scelle' : (post?.status === 'planifie' || (!post && journalPlanning)) ? 'planifie' : post ? 'non_scelle' : 'non_saisi';
    const rows: any[] = journalSealed ? (post?.minage || []) : [];
    const shot = rows.filter(r => { const x = r?.reel || r; return x && (x.volee_ratee === true || Number(x.realRounds || x.rounds || 0) > 0); });
    const rateesBySector: Record<string, number> = {};
    shot.forEach(r => { if ((r.reel || r).volee_ratee === true) { const k = sectorKeyOf(r) || 'Non renseigné'; rateesBySector[k] = (rateesBySector[k] || 0) + 1; } });
    const sm = posteSummary(pKey);
    const gaps = journalSealed ? detectMinageGapsForDoc({ ...journalProduction, id: journalDate, date: journalDate }, { poste: pKey as any }) : [];
    return {
      n,
      label: `Poste ${n}`,
      hours: n === 1 ? '07h00–14h00' : n === 2 ? '15h00–22h00' : '23h00–06h00',
      status,
      chef: posteChefsLabel(post),
      sectors: posteSectorStats(pKey).map(sec => ({
        name: sec.name,
        planMet: sec.planMet,
        realMet: sec.realMet,
        rate: rateOf(sec.realMet, sec.planMet),
        ratees: rateesBySector[sec.name] || 0,
        chef: sectorChefsLabel(post?.sectorChefs?.[sec.name]),
      })),
      planMet: sm.totalMeteragePlanned,
      realMet: sm.totalMeterageRealised,
      rate: rateOf(sm.totalMeterageRealised, sm.totalMeteragePlanned),
      wagons: sm.totalWagonsRealised,
      wagonsPlan: sm.totalWagonsPlanned,
      anfo: sm.totalAnfo,
      tovex: sm.totalTovex,
      amorces: sm.totalAmorces,
      tirs: shot.length,
      ratees: shot.filter(r => (r.reel || r).volee_ratee === true).length,
      gaps: gaps.length,
      gapsExplained: gaps.filter(g => journalResolvedIds.has(g.id)).length,
      explications: journalExplications.filter(e => e.poste === pKey && isResolvedStatus(e.status)).map((e, i) => ({
        id: e.id || String(i),
        chantier: e.chantierName || e.chantierId || 'Chantier',
        cause: e.causeLabel || 'Cause non précisée',
        remarks: e.remarks || undefined,
        by: e.reportedBy || undefined,
      })),
    };
  });
  const journalData: JournalDayData = {
    date: journalDate,
    todayStr,
    sealed: bilan.sealed,
    notice: bilan.sealed ? null : `${journalProduction
      ? `Le registre du ${formatDateFr(journalDate)} n'est pas scellé : le réalisé n'est pas compté.`
      : `Aucun registre enregistré pour le ${formatDateFr(journalDate)}.`} ${journalPlanning
      ? `Prévu : planning du ${formatDateFr(journalPlanId)}.`
      : `Aucun planning enregistré pour ce jour (${formatDateFr(journalPlanId)}).`}`,
    totalReel: bilan.totalReel,
    totalPlan: bilan.totalPlan,
    metRate: journalMetRate,
    wagonsReel: bilan.totalWagonsReel,
    wagonsPlan: bilan.totalWagonsPlan,
    wagRate: journalWagRate,
    anfo: bilan.totalAnfo,
    ratioAnfo: bilan.ratioAnfo,
    tovex: journalPostes.reduce((t, p) => t + p.tovex, 0),
    amorces: journalPostes.reduce((t, p) => t + p.amorces, 0),
    ecartsTotal: bilan.ecartsTotal,
    ecartsExpliques: bilan.ecartsExpliques,
    postes: journalPostes,
    month: journalMonthCumul,
  };
  const generateDayReport = async () => {
    setGeneratingDayPdf(true);
    const win = window.open('', '_blank');
    if (!win) { setGeneratingDayPdf(false); setDtNotice("Le navigateur a bloqué l'ouverture du PDF. Autorisez les fenêtres pop-up pour ce site, puis réessayez."); return; }
    try {
      const [{ default: libSrc }, { buildJournalReportHtml }] = await Promise.all([
        import('html2pdf.js/dist/html2pdf.bundle.min.js?raw'),
        import('../lib/journalReport'),
      ]);
      win.document.open();
      win.document.write(buildJournalReportHtml(journalData, { libSrc, generatedAt: format(serverNow(), 'dd/MM/yyyy HH:mm') }));
      win.document.close();
    } catch {
      win.close();
      setDtNotice("Le PDF du jour n'a pas pu être généré. Réessayez dans un instant.");
    } finally {
      setGeneratingDayPdf(false);
    }
  };
  const blastRows = collectBlastRows(monthAlignedDays.filter(d => d.prodDoc).map(d => ({ date: d.prodDate, doc: d.prodDoc })), blastOpts);
  const blastPrevRows = collectBlastRows(prevMonthAlignedDays.filter(d => d.prodDoc).map(d => ({ date: d.prodDate, doc: d.prodDoc })), blastOpts);
  const blastDays = (() => {
    const period = getMonthPeriod(selectedMois, closures);
    const sealed = new Set(monthAlignedDays.filter(d => d.prodDoc).map(d => d.prodDate));
    const end = period.end < todayStr ? period.end : todayStr;
    const out: { date: string; sealed: boolean }[] = [];
    for (let d = period.start; d <= end && out.length < 62; d = addDaysStr(d, 1)) out.push({ date: d, sealed: sealed.has(d) });
    return out;
  })();
  const blastRatees = blastRows.filter(r => r.ratee).length;
  // Tirs = volées tirées ou ratées ; une ligne avec des explosifs sans volée n'est pas un tir (même compte que la carte « Réussite des tirs »)
  const blastTirs = blastRows.filter(r => r.tir).length;

  // Sélecteur de période partagé par « Classements RH » et « Volées ratées & explosifs ».
  const periodBar = (
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4 bg-white border border-slate-200 rounded-2xl px-5 py-3">
              <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-500">
                Période de la comparaison · {compareScope === 'month' ? `cumul ${deMois(selectedMois)} (période de clôture)` : `journée du ${formatDateFr(journalDate)}`}
              </p>
              <div className="flex gap-1 bg-slate-100 rounded-lg p-1">
                {([['month', 'Mois de clôture'], ['day', 'Journée du Journal']] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCompareScope(key)}
                    className={`text-[10px] font-bold px-3 py-1.5 rounded-md transition-colors ${
                      compareScope === key ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
  );

  // Les deux listes sont distinctes (points d'attention du jour / alertes opérationnelles du centre d'alertes) : on les additionne.
  const critCount = overviewAlerts.filter(a => a.type === 'critique').length + dtAlerts.filter(a => a.type === 'red').length;
  const attCount = overviewAlerts.filter(a => a.type !== 'critique').length + dtAlerts.filter(a => a.type === 'amber').length;
  const forceAll = forceMount || presentationMode;

  const gonflageSummary =
    gonflage.etat === 'attente' ? <SummaryPill tone="none">En attente du géomètre</SummaryPill>
    : gonflage.etat === 'alerte' ? <SummaryPill tone="bad">{gonflage.nbChefs} chantier{gonflage.nbChefs > 1 ? 's' : ''} suspect{gonflage.nbChefs > 1 ? 's' : ''}</SummaryPill>
    : gonflage.nbSurveiller + gonflage.nbSous > 0 ? <SummaryPill tone="warn">{gonflage.nbSurveiller > 0 ? `${gonflage.nbSurveiller} à surveiller` : ''}{gonflage.nbSurveiller > 0 && gonflage.nbSous > 0 ? ' · ' : ''}{gonflage.nbSous > 0 ? `${gonflage.nbSous} sous-déclaré${gonflage.nbSous > 1 ? 's' : ''}` : ''}</SummaryPill>
    : <SummaryPill tone="ok">Conforme</SummaryPill>;
  const alertesSummary = critCount + attCount === 0
    ? <SummaryPill tone="ok">Tout est nominal</SummaryPill>
    : <>
        {critCount > 0 && <SummaryPill tone="bad">{critCount} critique{critCount > 1 ? 's' : ''}</SummaryPill>}
        {attCount > 0 && <SummaryPill tone="warn">{attCount} à surveiller</SummaryPill>}
      </>;
  // Chiffre clé de chaque barre (couleur = règle unique des taux : vert ≥ 100 %, ambre 80–99 %, rouge < 80 %).
  const secteursSummary = heroSynthesis.totalPlan > 0
    ? <SummaryPill tone={rateTone(heroSynthesis.pct)}>{monthLabelFr(selectedMois)} : {rateLabel(heroSynthesis.pct)} du plan</SummaryPill>
    : <SummaryPill tone="none">Aucun prévu sur {monthLabelFr(selectedMois)}</SummaryPill>;
  const kpiSummary = (
    overviewBilan.sealed
      ? <SummaryPill tone={rateTone(rateOf(overviewBilan.totalReel, overviewBilan.totalPlan))}>
          {formatDateFr(journalDate)} : {toFixedFr(overviewBilan.totalReel, 1)} m · {overviewBilan.totalWagonsReel} wagon{overviewBilan.totalWagonsReel > 1 ? 's' : ''}
        </SummaryPill>
      : <SummaryPill tone="none">{formatDateFr(journalDate)} : registre non scellé</SummaryPill>
  );
  const bureSummary = (
    <SummaryPill tone={rateTone(rateOf(bureFocusData.wagonsActual, bureFocusData.wagonsTarget))}>
      {toFixedFr(bureFocusData.meterage, 1)} m · {bureFocusData.wagonsActual} wagon{bureFocusData.wagonsActual > 1 ? 's' : ''}
      {bureFocusData.wagonsTarget > 0 ? ` sur ${bureFocusData.wagonsTarget}` : ''}
    </SummaryPill>
  );
  const comparatifSummary = trendSummary && trendSummary.change !== null
    ? <SummaryPill tone="none">Cadence de forage : {trendSummary.change >= 0 ? '+' : '−'}{toFixedFr(Math.abs(trendSummary.change), 1)} % vs {trendSummary.versus}</SummaryPill>
    : undefined;
  const rhPill = rhSummary
    ? <SummaryPill tone="none">1ᵉʳ mineur : {rhSummary.name} · {toFixedFr(rhSummary.meters, 1)} m</SummaryPill>
    : undefined;
  const voleesSummary = blastRows.length === 0 ? undefined : (
    <SummaryPill tone={blastRatees > 0 ? 'warn' : 'ok'}>
      {blastRatees} volée{blastRatees > 1 ? 's' : ''} ratée{blastRatees > 1 ? 's' : ''} sur {blastTirs} tir{blastTirs > 1 ? 's' : ''}
    </SummaryPill>
  );
  // Modifications tracées du mois : descellements, rescellements (avant → après), fiches modifiées, explications…
  const tracedLogs = auditLogs.filter((log: any) => {
    if (!TRACED_ACTIONS.has(log.action)) return false;
    if (log.month) return log.month === selectedMois;
    const d = log.date || (log.timestamp ? String(log.timestamp).substring(0, 10) : '');
    return !!d && isDateInMonthPeriod(d, selectedMois, closures);
  });
  const tracedChangesCount = tracedLogs.reduce((t: number, l: any) => t + (Array.isArray(l.changes) ? l.changes.length : 0), 0);
  const chantierNameOf = (id: string) => allChantiers.find((c: any) => c.id === id)?.name || id;
  const tracedSummary = (
    <SummaryPill tone="none">
      {tracedLogs.length === 0 ? 'Aucune modification ce mois' : `${tracedLogs.length} action${tracedLogs.length > 1 ? 's' : ''} · ${tracedChangesCount} changement${tracedChangesCount > 1 ? 's' : ''}`}
    </SummaryPill>
  );
  const auditSummary = (
    <SummaryPill tone="none">
      {userEngagement.length === 0 ? 'Aucune action ce mois' : `${userEngagement.length} utilisateur${userEngagement.length > 1 ? 's' : ''} actif${userEngagement.length > 1 ? 's' : ''}`}
    </SummaryPill>
  );
  const postePill = <SummaryPill tone="none">{currentShiftInfo.releve ? `Relève · ${currentShiftInfo.name} terminé` : `${currentShiftInfo.name} · ${currentShiftInfo.hours} · ${Math.round(currentShiftInfo.progress)} %`}</SummaryPill>;

  // Statut global, porté par la capsule du bandeau (même compte que le badge « Alertes » du mini-menu).
  const tickerStatus: TickerStatus = critCount > 0
    ? { tone: 'bad', label: `${critCount} critique${critCount > 1 ? 's' : ''}`, extra: attCount > 0 ? `+ ${attCount} à surveiller` : undefined, onClick: () => goToSection('alertes') }
    : attCount > 0
    ? { tone: 'warn', label: `${attCount} à surveiller`, onClick: () => goToSection('alertes') }
    : { tone: 'ok', label: 'Tout est nominal' };

  const goToSection = (id: string) => {
    if (DT_COLLAPSIBLE.includes(id)) blocks.setOpen(id, true);
    setForceMount(true); // monte les blocs différés ; leur hauteur change pendant qu'ils se chargent
    const el = () => document.getElementById(`dt-${id}`);
    const misaligned = () => {
      const e = el();
      if (!e) return false;
      const top = e.getBoundingClientRect().top;
      return top < 88 || top > 168; // position visée ≈ 128 px (en-tête 64 + marge de défilement 64)
    };
    window.setTimeout(() => el()?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' }), 220);
    // Recalages : si la page a encore bougé (blocs chargés après coup), on se replace sur la section visée.
    [1100, 1900, 3000].forEach((delay) => {
      window.setTimeout(() => { if (misaligned()) el()?.scrollIntoView({ behavior: 'auto', block: 'start' }); }, delay);
    });
  };
  const scrollToTop = () => {
    document.getElementById('dt-top')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  };

  const navItems: NavItem[] = [
    { id: 'secteurs', label: 'Secteurs' },
    { id: 'kpi', label: 'KPI' },
    { id: 'bure', label: 'Bure Est' },
    { id: 'comparatif', label: 'Comparatif' },
    { id: 'rh', label: 'RH' },
    { id: 'gonflage', label: 'Gonflage' },
    { id: 'alertes', label: 'Alertes', badge: critCount > 0 ? { count: critCount, tone: 'bad' } : attCount > 0 ? { count: attCount, tone: 'warn' } : undefined },
    { id: 'volees', label: 'Volées & Explosifs' },
    { id: 'audit', label: 'Audit' },
    { id: 'modifs', label: 'Modifications' },
  ];

  const shaftLevels: ShaftLevel[] = [
    ...navItems.map(n => ({ id: n.id, label: n.label, tone: n.id === 'alertes' ? n.badge?.tone : undefined })),
    { id: 'poste', label: 'Poste en cours' },
  ];

  const tickerItems: TickerItem[] = [
    ...overviewAlerts.filter(a => a.type === 'critique').map(a => ({ text: a.text, tone: 'bad' as const, target: 'alertes' })),
    ...dtAlerts.filter(a => a.type === 'red').map(a => ({ text: a.message, tone: 'bad' as const, target: 'alertes' })),
    ...overviewAlerts.filter(a => a.type !== 'critique').map(a => ({ text: a.text, tone: 'warn' as const, target: 'alertes' })),
    ...dtAlerts.filter(a => a.type === 'amber').map(a => ({ text: a.message, tone: 'warn' as const, target: 'alertes' })),
    ...(overviewBilan.sealed ? [
    { text: overviewBilan.totalPlan > 0 ? `Métrage du ${formatDateFr(journalDate)} : ${toFixedFr(overviewBilan.totalReel, 1)} m sur ${toFixedFr(overviewBilan.totalPlan, 1)} m prévus (${rateLabel(rateOf(overviewBilan.totalReel, overviewBilan.totalPlan))})` : `Métrage du ${formatDateFr(journalDate)} : ${toFixedFr(overviewBilan.totalReel, 1)} m (aucun prévu pour ce jour)`, tone: 'info' as const, target: 'kpi' },
    { text: overviewBilan.totalWagonsPlan > 0 ? `Wagons du ${formatDateFr(journalDate)} : ${overviewBilan.totalWagonsReel} sur ${overviewBilan.totalWagonsPlan} prévus` : `Wagons du ${formatDateFr(journalDate)} : ${overviewBilan.totalWagonsReel} (aucun prévu pour ce jour)`, tone: 'info' as const, target: 'kpi' },
    ] : [{ text: `Journée du ${formatDateFr(journalDate)} : registre non scellé, métrage et wagons en attente`, tone: 'info' as const, target: 'kpi' }]),
    ...(heroSynthesis.totalPlan > 0
      ? [{ text: `Production de ${monthLabelFr(selectedMois)} à ${rateLabel(heroSynthesis.pct)} du prévu${heroSynthesis.bestSector && heroSynthesis.bestSector.contribution > 0 ? ` — ${heroSynthesis.bestSector.name} en tête` : ''}`, tone: 'info' as const, target: 'secteurs' }]
      : []),
    ...(overviewExplosifs.theorique > 0
      ? [{ text: `ANFO ${monthLabelFr(explosifsMonth)} : ${fmtNum(overviewExplosifs.knownAnfo, 0)} kg sur ${fmtNum(overviewExplosifs.theorique, 0)} kg théoriques`, tone: 'info' as const, target: 'volees' }]
      : []),
  ];

  return (
    <div className="min-h-screen bg-white p-2.5 sm:p-4 md:p-6 max-w-full overflow-x-clip">
      {dtNotice && (
        <div role="alert" className="fixed top-4 left-1/2 -translate-x-1/2 z-[300] max-w-[92vw] px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-[12px] font-bold shadow-lg flex items-center gap-3">
          <span>{dtNotice}</span>
          <button type="button" onClick={() => setDtNotice(null)} aria-label="Fermer" className="text-rose-500 font-black cursor-pointer">×</button>
        </div>
      )}
      <DTHeader tabs={tabs} active={activeTab} onTab={(id) => setActiveTab(id as DTTab)} onRapport={() => setShowRapport(true)} />

      <div className="p-6">
        {activeTab === 'vue_ensemble' && (
          <div className={presentationMode ? PRESENTATION_WRAPPER : 'space-y-6'}>

            {presentationMode && (
              <PresentationBar title="Espace Direction Technique" subtitle="Vue d'ensemble" onExit={presentation.exit} />
            )}

            <div id="dt-top" className="scroll-mt-16" />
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
              {!presentationMode && <PresentationButton onClick={presentation.enter} />}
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

            {/* BANDEAU D'INFORMATIONS (sa capsule porte le statut global ; défile de gauche à droite) + MINI-MENU COLLANT */}
            <NewsTicker items={tickerItems} status={tickerStatus} onItemClick={goToSection} />
            {!presentationMode && (
              <SectionNav
                items={navItems}
                onGo={goToSection}
                onTop={scrollToTop}
                allOpen={blocks.allOpen}
                onToggleAll={() => blocks.setAll(!blocks.allOpen)}
                month={selectedMois}
                onMonth={chooseOverviewMonth}
              />
            )}

            {/* PUITS DE MINE : chaque bloc est une recette (N1, N2…) ; la cage suit la lecture */}
            <div className="dt-shaft-layout">
              <MineShaft levels={shaftLevels} onGo={goToSection} scrollKey={presentationMode} />
            {/* 2 · SECTEURS */}
            <Anchor id="secteurs">
              <CollapsibleSection
                id="secteurs"
                title="Santé des secteurs"
                icon={<Gauge />}
                summary={secteursSummary}
                open={presentationMode || blocks.isOpen('secteurs')}
                onToggle={(o) => blocks.setOpen('secteurs', o)}
              >
            {/* SANTÉ DES SECTEURS : un cadran par secteur, le Bure en sous-cadran d'Imiter Est */}
            <SectorDials
              sectors={overviewSectorHealth.sectors}
              bure={overviewSectorHealth.bure}
              sealed={overviewSectorHealth.hasRegister}
              totals={overviewSectorHealth.totals}
              scope={sectorScope}
              onScope={setSectorScope}
              periodLabel={sectorScope === 'month' ? `cumul ${deMois(selectedMois)}` : formatDateFr(journalDate)}
              expanded={expandedSector}
              onToggle={setExpandedSector}
              onBure={() => goToSection('bure')}
            />
              </CollapsibleSection>
            </Anchor>

            {/* 3 · KPI */}
            <Anchor id="kpi">
              <CollapsibleSection
                id="kpi"
                title="Indicateurs clés"
                icon={<TrendingUp />}
                summary={kpiSummary}
                open={presentationMode || blocks.isOpen('kpi')}
                onToggle={(o) => blocks.setOpen('kpi', o)}
              >
            {/* GRILLE DES 4 KPI CARDS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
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
                    value: overviewBilan.sealed ? toFixedFr(overviewBilan.totalReel, 1) : '—',
                    unit: `/ ${toFixedFr(overviewBilan.totalPlan, 1)} m`,
                    pct: mRate, tone: rateTone(mRate),
                    icon: 'pickaxe', targetTab: 'journal',
                    note: overviewBilan.sealed ? undefined : 'Registre non scellé'
                  },
                  {
                    label: `Wagons — ${formatDateFr(journalDate)}`,
                    value: overviewBilan.sealed ? `${overviewBilan.totalWagonsReel}` : '—',
                    unit: `/ ${overviewBilan.totalWagonsPlan} wagons`,
                    pct: wRate, tone: rateTone(wRate),
                    icon: 'wagon', targetTab: 'journal',
                    note: overviewBilan.sealed ? undefined : 'Registre non scellé'
                  },
                  {
                    label: `Fiabilité — ${monthLabelFr(selectedMois)}`,
                    value: fiabPct === null ? '—' : `${toFixedFr(fiabPct, 0)} %`,
                    unit: !currentAttachement ? 'Non saisi' : globalHasGeo ? `${globalFiab.label} · écart ${globalEcartPct > 0 ? '+' : globalEcartPct < 0 ? '−' : ''}${toFixedFr(Math.abs(globalEcartPct), 1)} %` : 'En attente du géomètre',
                    pct: fiabPct, tone: fiabTone,
                    icon: 'ruler', targetTab: 'attachements'
                  },
                  {
                    label: `ANFO — ${monthLabelFr(explosifsMonth)}`,
                    value: fmtNum(overviewExplosifs.monthlyAnfo, 0),
                    unit: overviewExplosifs.theorique > 0 ? `/ ${fmtNum(overviewExplosifs.theorique, 0)} kg théorique` : 'kg (théorique indisponible)',
                    pct: anfoPct, tone: anfoTone,
                    icon: 'bomb', targetTab: 'explosifs',
                    note: overviewExplosifs.unknownRounds > 0 ? `Total consommé. Comparaison au théorique : ${fmtNum(overviewExplosifs.knownAnfo, 0)} kg (${overviewExplosifs.unknownRounds} volée${overviewExplosifs.unknownRounds > 1 ? 's' : ''} sans gabarit exclue${overviewExplosifs.unknownRounds > 1 ? 's' : ''})` : undefined
                  },
                ];
                const BADGE: Record<string, string> = { ok: 'bg-emerald-50 text-emerald-700', warn: 'bg-amber-50 text-amber-700', bad: 'bg-rose-50 text-rose-700', none: 'bg-slate-100 text-slate-500' };
                const BAR: Record<string, string> = { ok: 'from-[#b8860b] to-[#ffd700]', warn: 'from-amber-500 to-amber-300', bad: 'from-rose-500 to-rose-400', none: 'from-slate-300 to-slate-200' };
                return kpis.map((kpi) => (
                  <KpiCard
                    key={kpi.label}
                    layout="stack"
                    label={kpi.label}
                    value={kpi.value}
                    unit={kpi.unit}
                    note={kpi.note}
                    tone={kpi.tone === 'none' ? 'neutral' : (kpi.tone as 'ok' | 'warn' | 'bad')}
                    icon={renderKPIIcon(kpi.icon)}
                    onClick={() => setActiveTab(kpi.targetTab)}
                  >
                    {kpi.pct !== null && (
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1 bg-[#EFE9D8] rounded-full overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.min(100, kpi.pct)}%` }}
                            transition={{ duration: 1.2, ease: "easeOut", delay: 0.2 }}
                            className={`h-full rounded-full bg-gradient-to-r ${BAR[kpi.tone]}`}
                          />
                        </div>
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full font-mono ${BADGE[kpi.tone]}`}>
                          {toFixedFr(kpi.pct, 0)} %
                        </span>
                      </div>
                    )}
                  </KpiCard>
                ));
              })()}
            </div>
              </CollapsibleSection>
            </Anchor>

            {/* 4 · BURE IMITER EST */}
            <Anchor id="bure">
              <CollapsibleSection
                id="bure"
                title="Focus Bure Imiter Est"
                icon={<Pickaxe />}
                summary={bureSummary}
                open={presentationMode || blocks.isOpen('bure')}
                onToggle={(o) => blocks.setOpen('bure', o)}
              >
              <LazyMount force={forceAll} minHeight={240}>
            {/* FOCUS BURE IMITER EST : trois lectures sur la période choisie, puis l'évolution quotidienne du mois */}
            <BureFocus
              period={bureFocusPeriod}
              onPeriod={setBureFocusPeriod}
              rangeLabel={`${formatDateFr(bureFocusData.start)}${bureFocusData.start !== bureFocusData.end ? ` → ${formatDateFr(bureFocusData.end)}` : ''}`}
              chartLabel={bureFocusPeriod === 'jour' ? `7 jours jusqu'au ${formatDateFr(bureChartEnd)}` : `${formatDateFr(bureChartStart)} → ${formatDateFr(bureChartEnd)}`}
              onDay={(iso) => { pickJournalDate(iso); setActiveTab('journal'); }}
              data={bureFocusData}
              godetsTrend={bureEngineDailyTrend}
              volumeTrend={deblayageVolumeData}
              wagonsTrend={extractionDailyTrend}
            />
              </LazyMount>
              </CollapsibleSection>
            </Anchor>

            {/* 5 · COMPARATIF MENSUEL */}
            <Anchor id="comparatif">
              <CollapsibleSection
                id="comparatif"
                title="Comparatif mensuel"
                icon={<BarChart3 />}
                summary={comparatifSummary}
                open={presentationMode || blocks.isOpen('comparatif')}
                onToggle={(o) => blocks.setOpen('comparatif', o)}
              >
              <LazyMount force={forceAll} minHeight={120}>
            {/* COMPARATIF MENSUEL : le mois de clôture face au précédent, puis les 12 derniers mois */}
            <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement du comparatif...</div>}>
              <MonthlyCompare
                allProductionDocs={allProductionDocs}
                allPlanningSheets={allPlanningSheets}
                chantiers={allChantiers}
                advances={advances}
                closures={closures}
                month={selectedMois}
                todayStr={todayStr}
                wagonsTargetOf={wagonsTargetOf}
                onSummary={onTrendSummary}
              />
            </Suspense>
              </LazyMount>
              </CollapsibleSection>
            </Anchor>

            {/* 6 · RH — CLASSEMENTS */}
            <Anchor id="rh">
              <CollapsibleSection
                id="rh"
                title="Classements RH"
                icon={<Award />}
                summary={rhPill}
                open={presentationMode || blocks.isOpen('rh')}
                onToggle={(o) => blocks.setOpen('rh', o)}
              >
              <LazyMount force={forceAll} minHeight={260}>
                {periodBar}
            {/* RH — LE PODIUM (mêmes chiffres que le tableau « Classements » de la page Analyse) */}
            <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement...</div>}>
              <RhPodium
                allProductionDocs={allProductionDocs}
                allPlanningSheets={allPlanningSheets}
                chantiers={allChantiers}
                employees={employees}
                reportType={compareScope}
                filterDate={journalDate}
                filterMonth={selectedMois}
                alignedDays={compareAlignedDays}
                advances={advances}
                assistants={aideMineurRanking}
                previousAlignedDays={comparePrevAlignedDays}
                previousAssistants={aideMineurPrevRanking}
                previousLabel={compareScope === 'month' ? monthLabelFr(comparePrevMonth) : `la veille (${formatDateFr(comparePrevDay)})`}
                onOpenDossier={openDossierRh}
                onSummary={onRhSummary}
              />
            </Suspense>
              </LazyMount>
              </CollapsibleSection>
            </Anchor>

            {/* 7 · GONFLAGE (replié) */}
            <Anchor id="gonflage">
              <CollapsibleSection
                id="gonflage"
                title="Détection de gonflage"
                icon={<Ruler />}
                summary={gonflageSummary}
                open={presentationMode || blocks.isOpen('gonflage')}
                onToggle={(o) => blocks.setOpen('gonflage', o)}
              >
                <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement...</div>}>
                  <GonflagePanel
                    etat={gonflage.etat}
                    monthLabel={monthLabelFr(selectedMois)}
                    rows={gonflage.rows}
                    nbSurveiller={gonflage.nbSurveiller}
                    nbSous={gonflage.nbSous}
                    seuilPct={SEUIL_SUSPECT}
                    onOpen={() => setActiveTab('attachements')}
                  />
                </Suspense>
              </CollapsibleSection>
            </Anchor>

            {/* 8 · ALERTES (repliées) — « ce qui mérite votre attention » + centre d'alertes */}
            <Anchor id="alertes">
              <CollapsibleSection
                id="alertes"
                title="Alertes"
                icon={<AlertTriangle />}
                summary={alertesSummary}
                open={presentationMode || blocks.isOpen('alertes')}
                onToggle={(o) => blocks.setOpen('alertes', o)}
              >
                <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement...</div>}>
                  <AlertsBoard
                    points={overviewAlerts.map(a => ({ type: a.type, text: a.text, onOpen: () => setActiveTab(a.source) }))}
                    alerts={dtAlerts}
                    scope={alertScope}
                    onScope={setAlertScope}
                    monthLabel={monthLabelFr(selectedMois)}
                  />
                </Suspense>
              </CollapsibleSection>
            </Anchor>

            {/* 9 · VOLÉES RATÉES & EXPLOSIFS (replié) */}
            <Anchor id="volees">
              <CollapsibleSection
                id="volees"
                title="Volées ratées & explosifs"
                icon={<Bomb />}
                summary={voleesSummary}
                open={presentationMode || blocks.isOpen('volees')}
                onToggle={(o) => blocks.setOpen('volees', o)}
              >
                <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement...</div>}>
                  <BlastReview
                    rows={blastRows}
                    prevRows={blastPrevRows}
                    days={blastDays}
                    monthLabel={monthLabelFr(selectedMois)}
                    prevLabel={monthLabelFr(previousMonthKey(selectedMois))}
                    tolerancePct={EXPLOSIFS_ECART_TOLERANCE_PCT}
                    causes={globalCausesData}
                    onOpenDay={(d) => { pickJournalDate(d); setActiveTab('journal'); }}
                    onOpenPerson={openDossierRh}
                    renderFullCompare={() => (
                      <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement...</div>}>
                        <SectorsCompare
                          allProductionDocs={allProductionDocs}
                          allPlanningSheets={allPlanningSheets}
                          chantiers={allChantiers}
                          employees={employees}
                          reportType="month"
                          filterDate={journalDate}
                          filterMonth={selectedMois}
                          alignedDays={monthAlignedDays}
                          advances={advances}
                        />
                      </Suspense>
                    )}
                  />
                </Suspense>
              </CollapsibleSection>
            </Anchor>

            {/* 10 · AUDIT D'ENGAGEMENT (replié) */}
            <Anchor id="audit">
              <CollapsibleSection
                id="audit"
                title="Audit d'engagement"
                icon={<Target />}
                summary={auditSummary}
                open={presentationMode || blocks.isOpen('audit')}
                onToggle={(o) => blocks.setOpen('audit', o)}
              >
                <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement...</div>}>
                  <EngagementAudit users={userEngagement} monthLabel={monthLabelFr(selectedMois)} truncated={auditLogs.length >= 2000} logLimit={2000} />
                </Suspense>
              </CollapsibleSection>
            </Anchor>

            {/* 10 bis · MODIFICATIONS TRACÉES (avant → après) */}
            <Anchor id="modifs">
              <CollapsibleSection
                id="modifs"
                title="Modifications tracées"
                icon={<History />}
                summary={tracedSummary}
                open={presentationMode || blocks.isOpen('modifs')}
                onToggle={(o) => blocks.setOpen('modifs', o)}
              >
                {tracedLogs.length === 0 ? (
                  <p className="text-[12px] font-bold text-slate-500 text-center py-6">Aucune modification tracée sur {monthLabelFr(selectedMois)}.</p>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-[11px] font-semibold text-[#9C8552]">
                      Chaque descellement garde une copie du registre scellé ; au rescellement, la plateforme compare et trace chaque différence. Le journal ne se modifie ni ne s'efface.
                    </p>
                    {tracedLogs.slice(0, 60).map((log: any) => <TraceEntry key={log.id} log={log} chantierName={chantierNameOf} />)}
                    {tracedLogs.length > 60 && <p className="text-[10px] font-semibold text-slate-400">… {tracedLogs.length - 60} actions plus anciennes ce mois.</p>}
                  </div>
                )}
              </CollapsibleSection>
            </Anchor>

            {/* 11 · POSTE EN COURS */}
            <Anchor id="poste">
              <CollapsibleSection
                id="poste"
                title="Poste en cours"
                icon={<Timer />}
                summary={postePill}
                open={presentationMode || blocks.isOpen('poste')}
                onToggle={(o) => blocks.setOpen('poste', o)}
              >
              <LazyMount force={forceAll} minHeight={160}>
                {/* LA GALERIE : le poste en cours, de la prise de poste à l'heure du tir */}
                <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement...</div>}>
                  <ShiftGallery
                    chefs={chefsForCurrentPost}
                    onOpenJournal={() => { pickJournalDate(miningDayIso()); setActiveTab('journal'); }}
                    onOpenGuide={() => window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: 'mineur_parfait' } }))}
                  />
                </Suspense>
              </LazyMount>
              </CollapsibleSection>
            </Anchor>
            </div>
          </div>
        )}

        {activeTab === 'journal' && (
          <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement...</div>}>
            <JournalDay
              data={journalData}
              loading={loadingJournal}
              onPickDate={pickJournalDate}
              prevDate={journalPrevDate}
              nextDate={journalNextDate}
              onOpenRegister={(d) => { window.sessionStorage.setItem('goto-production-date', d); window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: 'production' } })); }}
              onOpenExplications={(d) => { window.sessionStorage.setItem('goto-explications-date', d); window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: 'explications' } })); }}
              onOpenOverview={() => setActiveTab('vue_ensemble')}
              onPdf={generateDayReport}
              generatingPdf={generatingDayPdf}
            />
          </Suspense>
        )}

        {activeTab === 'attachements' && (
          <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement...</div>}>
            <AttachementsView
              month={selectedMois}
              onMonth={setSelectedMois}
              monthLabel={monthLabelFr(selectedMois)}
              loading={loadingAttachement}
              att={currentAttachement ? {
                valide: !!currentAttachement.valide,
                validePar: currentAttachement.validePar,
                dateValidation: currentAttachement.dateValidation,
                dateSaisie: typeof currentAttachement.dateSaisie === 'string' ? currentAttachement.dateSaisie : null,
                saisiPar: currentAttachement.saisiParNom || currentAttachement.saisiPar || null,
                motifAnnulation: currentAttachement.motifAnnulation || null,
                annulePar: currentAttachement.annulePar || null,
                dateAnnulation: currentAttachement.dateAnnulation || null,
              } : null}
              rows={attRows}
              totals={{
                geo: Number(currentAttachement?.totalMetrageGeometre) || 0,
                declare: currentAttachement ? totalPlatef : attMonthDeclaredAll,
                ecart: globalHasGeo ? ecartGlobal : null,
                ecartPct: globalHasGeo ? globalEcartPct : null,
                state: globalHasGeo ? attStateOf(currentAttachement?.totalMetrageGeometre, totalPlatef, true) : 'attente',
              }}
              seuilFiable={SEUIL_FIABLE_MAX}
              seuilSuspect={SEUIL_SUSPECT}
              outsideMeters={currentAttachement ? attMonthDeclaredAll - totalPlatefAllAtt : 0}
              pendingMeters={totalPlatefAllAtt - totalPlatef}
              anomalies={systematicAnomalies}
              history={attHistory}
              onSign={() => writeAttachementSignature(true)}
              onUnsign={(motif) => writeAttachementSignature(false, motif)}
              saisieOpen={saisieMode}
              saisieData={saisieData}
              declaredById={rawDeclaredSelected}
              onOpenSaisie={openSaisie}
              onCloseSaisie={() => setSaisieMode(false)}
              onSaisieValue={(id, v) => setSaisieData(prev => prev.map(ch => ch.chantierId === id
                ? { ...ch, metrageGeometre: v, mesureReportee: v === 0 ? (ch.mesureReportee ?? true) : undefined }
                : ch))}
              cumulMeters={Object.values(monthCert.chantiers).reduce((t, c) => t + c.prevDeclared, 0)}
              prevProvisional={prevProvisionalSelected}
              prevMonthLabel={prevPendingLabel}
              chantierNames={Object.fromEntries(allChantiers.map((c: any) => [c.id, c.name]))}
              prevPendingIds={prevPendingIds}
              onSaisieFlag={(id, patch) => setSaisieData(prev => prev.map(ch => ch.chantierId === id ? { ...ch, ...patch } : ch))}
              conso={saisieConso}
              onConso={(patch) => setSaisieConso(prev => ({ ...prev, ...patch }))}
              declaredExplosives={{ anfo: monthCert.explosives.anfo.declared, tovex: monthCert.explosives.tovex.declared, amorces: monthCert.explosives.amorces.declared }}
              certSummary={currentAttachement ? {
                declared: monthCert.totals.declared, certified: monthCert.totals.certified,
                provisional: monthCert.totals.provisional, unassigned: monthCert.totals.unassigned, unattributedGeo: monthCert.totals.unattributedGeo,
                explosives: [
                  { label: 'ANFO', unit: 'kg', declared: monthCert.explosives.anfo.declared, real: monthCert.explosives.anfo.real, k: monthCert.explosives.anfo.k },
                  { label: 'Tovex', unit: 'kg', declared: monthCert.explosives.tovex.declared, real: monthCert.explosives.tovex.real, k: monthCert.explosives.tovex.k },
                  { label: 'Amorces', unit: '', declared: monthCert.explosives.amorces.declared, real: monthCert.explosives.amorces.real, k: monthCert.explosives.amorces.k },
                ],
              } : null}
              onSaveSaisie={saveAttachement}
              saving={savingAttachement}
            />
            {/* Sondages T28 du mois : chantier, numéro de sondage, mètres planifiés et réalisés */}
            {(() => {
              const rows = sondageMonthTable(
                allProductionDocs.filter(d => { const ds = d.date || d.id; return ds && isDateInMonthPeriod(ds, selectedMois, closures); }),
                (id) => allChantiers.find((c: any) => c.id === id)?.name || '',
              );
              if (rows.length === 0) return null;
              const tr = rows.reduce((t, r) => t + r.real, 0);
              return (
                <div className="mt-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                  <h3 className="text-[13px] font-black text-slate-900">Sondages T28 — {monthLabelFr(selectedMois)}</h3>
                  <p className="text-[10.5px] font-semibold text-slate-500 mb-2">Mètres arrachés des registres scellés du mois, par chantier et par sondage (les sondages ne se planifient pas en mètres ; comptés à part du minage).</p>
                  <table className="w-full text-[11.5px]">
                    <thead><tr className="text-left text-slate-500 border-b border-slate-200">
                      <th className="py-1.5">Chantier</th><th className="py-1.5">Sondage n°</th>
                      <th className="py-1.5 text-right">Lignes</th><th className="py-1.5 text-right">Réalisé (m)</th>
                    </tr></thead>
                    <tbody>
                      {rows.map(r => (
                        <tr key={`${r.chantierId}|${r.sondageId}`} className="border-b border-slate-100">
                          <td className="py-1.5 font-bold text-slate-800">{r.chantierName}</td>
                          <td className="py-1.5">{r.sondageName}{r.ratees > 0 && <span className="ml-1.5 text-[10px] font-bold text-rose-700">({r.ratees} raté{r.ratees > 1 ? 's' : ''})</span>}</td>
                          <td className="py-1.5 text-right font-mono">{r.lines}</td>
                          <td className="py-1.5 text-right font-mono font-black">{toFixedFr(r.real, 2)}</td>
                        </tr>
                      ))}
                      <tr className="font-black text-slate-900">
                        <td className="py-1.5" colSpan={2}>Total du mois : {rows.length} sondage{rows.length > 1 ? 's' : ''}</td>
                        <td className="py-1.5 text-right font-mono">{rows.reduce((t, r) => t + r.lines, 0)}</td>
                        <td className="py-1.5 text-right font-mono">{toFixedFr(tr, 2)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </Suspense>
        )}

        {activeTab === 'explosifs' && (
          <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement...</div>}>
            <ExplosifsView
              month={explosifsMonth}
              onMonth={setExplosifsMonth}
              monthLabel={monthLabelFr(explosifsMonth)}
              tolerancePct={EXPLOSIFS_ECART_TOLERANCE_PCT}
              stats={{
                anfo: expStats.monthlyAnfo,
                tovex: expStats.monthlyTovex,
                amorces: expStats.monthlyAmorces,
                meters: expStats.monthlyMeterage,
                rounds: expStats.monthlyRounds,
                ratioAnfo: expStats.ratioAnfo,
                ratioTovex: expStats.ratioTovex,
                ratioAmorces: expStats.ratioAmorces,
                planMeters: explosifsHistory.reduce((t, d) => t + d.totalMeteragePlanned, 0),
                theo: expStats.theorique,
                knownAnfo: expStats.knownAnfo,
                ecartPct: expStats.ecartPct,
                state: expStats.ecartState,
                unknownRounds: expStats.unknownRounds,
              }}
              days={explosifsHistory.map(h => ({
                date: h.date,
                sealed: h.status === 'scelle',
                anfo: h.totalAnfo,
                tovex: h.totalTovex,
                amorces: h.totalAmorces,
                meters: h.totalMeterageRealised,
                rounds: h.totalRounds,
                ratioAnfo: h.ratioAnfo,
                theo: expStats.byDay[h.date]?.theo || 0,
                knownAnfo: expStats.byDay[h.date]?.known || 0,
              }))}
              sectors={(['Imiter 1', 'Imiter 2', 'Imiter Est'] as const).map(name => ({
                name,
                anfo: expStats.bySector[name]?.anfo || 0,
                tovex: expStats.bySector[name]?.tovex || 0,
                meters: expStats.bySector[name]?.meters || 0,
                theo: expStats.bySector[name]?.theo || 0,
                knownAnfo: expStats.bySector[name]?.known || 0,
                ratioAnfo: expStats.bySector[name]?.ratioAnfo || 0,
              }))}
              onOpenDay={(d) => { pickJournalDate(d); setActiveTab('journal'); }}
            />
            <div className="mt-4">
              <ExplosifsParPersonne
                monthLabel={monthLabelFr(explosifsMonth)}
                tolerancePct={EXPLOSIFS_ECART_TOLERANCE_PCT}
                certified={explosifsCert}
                onCertified={setExplosifsCertified}
                hasCert={hasAnyCert}
                sectors={explosifsSectors as any}
                miners={explosifsPersons.miners}
                aides={explosifsPersons.aides}
                onOpenPerson={openDossierRh}
              />
            </div>
          </Suspense>
        )}

        {showRapport && (() => {
          const totalMeters = rapportHistory.reduce((t, d) => t + d.totalMeterageRealised, 0);
          const totalMetersPlan = rapportHistory.reduce((t, d) => t + d.totalMeteragePlanned, 0);
          const totalWagons = rapportHistory.reduce((t, d) => t + d.totalWagonsRealised, 0);
          const rate = rateOf(totalMeters, totalMetersPlan);
          const tone = rateTone(rate);
          const nbSealed = rapportHistory.filter(d => d.status === 'scelle').length;
          const geo = rapportAttachement && attHasGeo(rapportAttachement) ? Number(rapportAttachement.totalMetrageGeometre) || 0 : null;
          const toneText = tone === 'ok' ? 'text-emerald-700' : tone === 'warn' ? 'text-amber-700' : tone === 'bad' ? 'text-rose-700' : 'text-slate-500';
          const tiles: Array<[string, string, string]> = [
            ['Forage réalisé', `${toFixedFr(totalMeters, 1)} m`, `${nbSealed} registre${nbSealed > 1 ? 's' : ''} scellé${nbSealed > 1 ? 's' : ''}`],
            ['Prévu', `${toFixedFr(totalMetersPlan, 1)} m`, 'Plannings des jours du mois'],
            ['Wagons extraits', toFixedFr(totalWagons, 0), 'Registres scellés'],
            ['Métrage géomètre', geo !== null ? `${toFixedFr(geo, 1)} m` : '—', geo !== null ? 'Attachement saisi (officiel)' : 'Attachement non saisi'],
          ];
          return (
            <div className="fixed inset-0 z-[250] flex items-start justify-center overflow-y-auto bg-[#0E2A38]/25 backdrop-blur-[2px] p-4 sm:p-8"
              role="dialog" aria-modal="true" aria-label="Rapport mensuel"
              onClick={(e) => { if (e.target === e.currentTarget) setShowRapport(false); }}>
              <div className="relative w-full max-w-3xl bg-[#FFFDF6] rounded-3xl border border-[#E2C675] shadow-2xl p-5 sm:p-7">
                <button type="button" onClick={() => setShowRapport(false)} aria-label="Fermer"
                  className="absolute right-4 top-4 p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
                <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Rapport mensuel de production</p>
                <div className="mt-1 flex flex-wrap items-center gap-3 pr-10">
                  <p className="text-[24px] font-extrabold text-[#0E2A38] capitalize">{monthLabelFr(rapportMonth)}</p>
                  <input type="month" value={rapportMonth} onChange={(e) => e.target.value && setRapportMonth(e.target.value)} aria-label="Mois du rapport"
                    className="bg-white border border-[#E2C675] text-[#7C6A3E] text-[11px] font-bold rounded-lg px-3 py-1.5 outline-none" />
                </div>
                <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {tiles.map(([l, v, n]) => (
                    <div key={l} className="rounded-2xl border border-[#E8E4DA] bg-white p-3.5">
                      <p className="text-[9px] font-black uppercase tracking-widest text-[#7C6A3E]">{l}</p>
                      <p className="text-[20px] font-extrabold text-[#0E2A38] mt-1" style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' }}>{v}</p>
                      <p className="text-[10px] font-semibold text-slate-400 mt-0.5">{n}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-3 rounded-2xl border border-[#E8E4DA] bg-white p-3.5">
                  <p className="flex justify-between text-[11px] font-semibold text-slate-600">
                    <span>Réalisation du prévu</span>
                    <span className={`font-black ${toneText}`}>{rate === null ? '—' : `${toFixedFr(rate, 1)} %`}</span>
                  </p>
                  <div className="mt-2 h-2.5 rounded-full bg-[#F3EFE4] overflow-hidden">
                    <div className={`h-full rounded-full ${RATE_BAR[tone]}`} style={{ width: `${rate !== null ? Math.min(100, rate) : 0}%` }} />
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[11px] font-semibold text-slate-500 max-w-md">Le PDF (A4) reprend ces chiffres, le détail jour par jour, les attachements du géomètre et la place pour le visa du Directeur technique.</p>
                  <button type="button" onClick={generateMonthlyReport} disabled={generatingPDF}
                    className="inline-flex items-center gap-2 text-[11px] font-black px-5 py-3 rounded-xl bg-gradient-to-r from-[#B8860B] to-[#D9B45A] text-white hover:brightness-105 transition cursor-pointer disabled:opacity-50">
                    <FileText className="w-4 h-4" />{generatingPDF ? 'Préparation…' : 'Générer le PDF'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {activeTab === 'comparaison' && (
          <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement...</div>}>
            <CompareView
              rows={comparisonData}
              metric={comparisonMetric}
              onMetric={setComparisonMetric}
              monthLabel={monthLabelFr}
              seuilFiable={SEUIL_FIABLE_MAX}
              seuilSuspect={SEUIL_SUSPECT}
              onOpenMonth={(m) => { setSelectedMois(m); setActiveTab('attachements'); }}
              sim={{
                ref: simRef,
                volees: simVolees, longueur: simLongueur, succes: simSucces, charge: simChargeTarget,
                setVolees: setSimVoleesIn, setLongueur: setSimLongueurIn, setSucces: setSimSuccesIn, setCharge: setSimChargeIn,
                reset: () => { setSimVoleesIn(null); setSimLongueurIn(null); setSimSuccesIn(null); setSimChargeIn(null); },
                metres: simMetres, anfo: simAnfoKg,
              }}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
};
