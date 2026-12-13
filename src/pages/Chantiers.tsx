import React, { useState, useEffect, useMemo, useDeferredValue, useCallback, useRef } from 'react';
import { CountUp } from './Chantiers/CountUp';
import { Plus, MapPin, Layers, Target, X, Upload, ImageIcon, Unlock, Lock, Trash2, CheckCircle, Search, Edit2, Flame, Clock, TrendingUp, TrendingDown, Calendar, CheckCircle2, AlertTriangle, Maximize2, Printer, ArrowRight, ChevronRight, ChevronLeft, Sparkles, Zap, Download, Copy, ExternalLink, RefreshCw, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { collection, query, onSnapshot, addDoc, deleteDoc, doc, updateDoc, setDoc, deleteField, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useSite } from '../contexts/SiteContext';
import { useAuth } from '../contexts/AuthContext';
import { actorFromAuth, commitWithAudit } from '../lib/auditTrail';
import { serverIso, serverNow, serverTodayStr } from '../lib/serverClock';
import { ChantierVoleeModal, VoleeRecord } from './TechniqueMiniere/ChantierVoleeModal';
import { ProgressCurve, type MeterageSeriesPoint } from './Chantiers/ProgressCurve';
import { GalleryRibbon } from './Chantiers/GalleryRibbon';
import { MonthSparkline } from './Chantiers/MonthSparkline';
import {
  buildRibbon, estimateFinish, objectiveReachedDate, chantierAlerts, readAlertSettings, monthlySeries, byShift, byMiner, diffDays,
  type RibbonData, type FinishEstimate, type ChantierAlert, type MonthPoint
} from '../lib/chantierInsights';
import { usePresentationMode, PresentationButton, PresentationBar, PRESENTATION_WRAPPER } from '../components/dt/PresentationMode';
import { SectorDonut } from './Chantiers/SectorDonut';
import { PhotoBannerBg } from '../components/PhotoBanner';
import { chantierStartDate, chantierEndDate, findChantierForRow, rowReal } from '../lib/chantierProgress';
import { plannedMeterageOf, productionDateForPlanningId } from '../lib/plannedMeterage';
import { RED_BELOW_PCT } from '../lib/operationalAlerts';
import { buildFailedBlastRegistry } from '../lib/failedBlasts';
import { fmtNum, fmtKg, fmtTovexKg, toFixedFr } from '../lib/formatNumber';
import { isSealedRegister } from '../lib/registerStatus';
import { isDateInMonthPeriod, getMonthPeriod, previousMonthKey, ClosuresMap } from '../lib/closurePeriods';
import { classifyYield, classifyYieldOrNull, YIELD_THRESHOLDS, avgPerRound, formatYieldByBarText, barLabelOf } from '../lib/yieldClassification';
import { addToBarTotals, addToTypeTotals, advanceTypeOfRow, readAdvanceType, barsIn, typesIn, ALL_BARS, ADVANCE_TYPES, chantierAdvanceTypes, chantierSection, sectionLabel as sectionLabelTxt, type BarTotalsMap, type TypeTotals, type BarType, type AdvanceType, type SectionM2, type ChantierSondage } from '../lib/operationTypes';
import { ChantierTypeFields, SondagesEditor, chantierTypeError } from './Chantiers/ChantierTypeFields';
import { countsInYieldAverage } from '../lib/yieldClassification';
import { YieldByBar } from '../components/YieldByBar';
import { confirmDialog } from '../components/ConfirmHost';
import { notify } from '../components/ToastHost';
import { KpiCard } from '../components/KpiCard';
import { collectActivity, totalsByKind, dailyByKind, metersByChantier, ACTIVITY_FILTERS, ACTIVITY_KINDS, ACTIVITY_LABEL, ACTIVITY_COLOR, type ActivityFilter, type ActivityKind } from '../lib/chantierActivity';
import { ActivityTotalPlate } from './Chantiers/ActivityTotalPlate';
import { ActivityTabs } from './Chantiers/ActivityTabs';
import { subscribeShared } from '../lib/sharedData';

interface Chantier {
  id: string;
  name: string;
  sector: string;
  /** Ancien champ de section ('9m2' | '12m2') : lu via chantierSection() quand `section` est absent. */
  galleryType?: '9m2' | '12m2';
  /** Section par défaut (4, 9, 12 m²) ; null = aucune. */
  section?: SectionM2 | null;
  /** Types d'avancement ; [] = chantier de travaux annexes seulement ; absent = ancien document (Avancement). */
  advanceTypes?: AdvanceType[];
  sondages?: ChantierSondage[];
  /** Objectif total facultatif (null ou 0 = non renseigné). */
  plannedTotalMeterage: number;
  currentMeterage: number;
  durationMonths?: number;
  startDate?: string; // 'YYYY-MM-DD' — début réel des travaux (par défaut : date d'enregistrement)
  monthlyTargets?: Record<string, number>;
  status: 'ouvert' | 'fermé';
  croquisUrl?: string;
  createdAt: string;
  closedAt?: string | null;
}

/** Somme exacte (sans arrondi d'affichage) : la somme des chantiers égale le total du site. */
const round6 = (n: number) => Math.round((Number(n) || 0) * 1e6) / 1e6;

/** Ajoute un cumul par barre à un autre. */
const mergeBarsInto = (into: BarTotalsMap, from?: BarTotalsMap | null) => {
  Object.entries(from || {}).forEach(([b, v]) => addToBarTotals(into, b as BarType, (v as any).meters, (v as any).rounds));
};
/** Ajoute un cumul par type d'avancement à un autre. */
const mergeTypesInto = (into: TypeTotals, from?: TypeTotals | null) => {
  Object.entries(from || {}).forEach(([t, v]) => addToTypeTotals(into, t as any, (v as any).meters, (v as any).rounds));
};

/**
 * Cumuls d'une liste de volées (règle unique de la page) :
 *  - totaux : toutes les lignes (mètres saisis, volées comptées) ;
 *  - moyennes par barre (1,8 / 2,4 m et `byBar`) : seulement les volées réalisées avec des mètres (`countsInYieldAverage`),
 *    chaque barre à part, cheminée comprise ;
 *  - par type d'avancement : toutes les lignes non ratées.
 */
function aggregateRecords(records: VoleeRecord[]) {
  let totalAnfo = 0, totalTovex = 0, totalAmorces = 0, totalRounds = 0, totalMeterage = 0;
  let rounds18m = 0, rounds24m = 0, meterage18m = 0, meterage24m = 0;
  const byBar: BarTotalsMap = {};
  const byType: TypeTotals = {};
  records.forEach(r => {
    totalAnfo += r.anfo || 0; totalTovex += r.tovex || 0; totalAmorces += r.amorces || 0;
    totalRounds += r.realRounds; totalMeterage += r.realMeterage;
    if (countsInYieldAverage(r.realMeterage, r.realRounds, r.isRatee)) {
      if (r.barType === '2.4m') { rounds24m += r.realRounds; meterage24m += r.realMeterage; }
      else if (r.barType === '1.8m') { rounds18m += r.realRounds; meterage18m += r.realMeterage; }
      addToBarTotals(byBar, r.barType, r.realMeterage, r.realRounds);
    }
    if (!r.isRatee && r.advanceType) addToTypeTotals(byType, readAdvanceType(r), r.realMeterage, r.realRounds);
  });
  return { totalAnfo, totalTovex, totalAmorces, totalRounds, totalMeterage: round6(totalMeterage), rounds18m, rounds24m, meterage18m, meterage24m, byBar, byType };
}

/** Moyenne réelle (m/volée) de la barre qui a le plus de volées ; null sans volée. */
const dominantAvgOf = (byBar: BarTotalsMap): number | null => {
  const bars = barsIn(byBar);
  if (!bars.length) return null;
  const dom = bars.reduce((a, b) => ((byBar[b]!.rounds || 0) > (byBar[a]!.rounds || 0) ? b : a));
  return avgPerRound(byBar[dom]!.meters, byBar[dom]!.rounds);
};

/** « 23 × 1,2 m • 5 × 1,8 m » : volées par barre présente. */
const barCountsText = (byBar?: BarTotalsMap | null): string =>
  barsIn(byBar).map(b => `${byBar![b]!.rounds} × ${barLabelOf(b)}`).join(' • ') || '—';

/** « Avancement : 12 v. · 18,4 m » : volées et mètres par type d'avancement présent. */
const typeTotalsText = (byType?: TypeTotals | null, sep = ' · '): string =>
  typesIn(byType).map(t => `${t} : ${byType![t]!.rounds} v. · ${toFixedFr(byType![t]!.meters, 1)} m`).join(sep) || '—';

interface FailedBlast {
  id?: string;
  date: string;
  sector: string;
  post?: string;
  chantierId: string;
  plannedMeterage?: number;
  realMeterage?: number;
  cause?: string;
  subCause?: string;
  correctiveAction?: string;
  comment?: string;
  status?: string;
  siteId?: string;
  chantierName?: string;
}

// Config centralisée des 3 secteurs visuels du site.
// Les valeurs stockées en base ('Bure Imiter Est' / 'Imiter Est' / 'Imiter 2' / 'Imiter 1') ne changent pas —
// on centralise ici uniquement le regroupement et la couleur, pour qu'un secteur ait la même couleur partout.
const SECTOR_CONFIG = [
  // Mêmes couleurs que l'Espace DT (SectorDials)
  { id: 'imiter_est', label: 'Imiter Est', color: '#4DB877', lightColor: '#86D3A3', matches: (s: string) => s === 'Imiter Est' || s === 'Bure Imiter Est' },
  { id: 'imiter_2', label: 'Imiter 2', color: '#1A8FD1', lightColor: '#6DB8E4', matches: (s: string) => s === 'Imiter 2' },
  { id: 'imiter_1', label: 'Imiter 1', color: '#B8323A', lightColor: '#D9757B', matches: (s: string) => s === 'Imiter 1' }
] as const;

const POSTE_KEYS = ['poste1', 'poste2', 'poste3'] as const;
const POSTE_LABELS: Record<(typeof POSTE_KEYS)[number], string> = { poste1: 'Poste 1', poste2: 'Poste 2', poste3: 'Poste 3' };

// Le Bure fait partie d'Imiter Est : ce n'est pas un secteur. Les anciens chantiers enregistrés
// « Bure Imiter Est » sont affichés et proposés sous « Imiter Est » (la donnée n'est pas réécrite).
const SECTOR_OPTIONS = ['Imiter Est', 'Imiter 2', 'Imiter 1'] as const;
const sectorLabel = (s?: string): string => (s === 'Bure Imiter Est' ? 'Imiter Est' : (s || ''));

// Règle de couleur des taux de la plateforme : ≥ 100 % vert, ≥ 80 % ambre, sinon rouge.
const rateTextClass = (pct: number | null): string =>
  pct === null ? 'text-slate-400' : pct >= 100 ? 'text-[#2E7A4C]' : pct >= RED_BELOW_PCT ? 'text-[#B7791F]' : 'text-[#A44F2E]';
const fmtRate = (pct: number | null): string => (pct === null ? '—' : `${pct} %`);
// Date 'YYYY-MM-DD' → « 12 sept. 2026 », sans décalage de fuseau
const fmtDayFr = (d: string): string =>
  new Date(d.substring(0, 10) + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// Bloc d'un secteur dans le rapport imprimé : même règle de regroupement (SECTOR_CONFIG) que le reste de la page.
const getSectorBlockData = (cfgId: string, chantiersSource: Chantier[], summaries: any[]) => {
  const cfg = SECTOR_CONFIG.find(sc => sc.id === cfgId);
  const secChs = cfg ? chantiersSource.filter(c => cfg.matches(c.sector)) : [];
  const secStats = summaries.find(s => s.key === cfgId);
  return { secChs, secStats };
};

export const Chantiers: React.FC = () => {
  const { activeSiteId } = useSite();
  const { user: authUser, profile: authProfile } = useAuth();
  const auditActor = () => actorFromAuth(authUser, authProfile);
  const [chantiers, setChantiers] = useState<Chantier[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [loading, setLoading] = useState(false);

  // Production / Registre Journalier integration for Real-Time Rounds Tracking
  const [allProductionDocs, setAllProductionDocs] = useState<any[]>([]);
  const [failedBlasts, setFailedBlasts] = useState<FailedBlast[]>([]);
  const [selectedChantierForVolees, setSelectedChantierForVolees] = useState<Chantier | null>(null);
  // Jour à afficher dans le journal quand on clique sur le ruban de galerie
  const [journalFocusDate, setJournalFocusDate] = useState<string | null>(null);
  const [platformSettings, setPlatformSettings] = useState<any>(null);
  // Registre du personnel : nom affiché pour un matricule (fiche chantier, liste des mineurs)
  const [personnelNames, setPersonnelNames] = useState<Map<string, string>>(new Map());
  // Fiches de planification : source du métrage PRÉVU par mois (même source que le Cockpit)
  const [allPlanningSheets, setAllPlanningSheets] = useState<any[]>([]);
  // Droits : secrétaire, responsable et super-admin gèrent les chantiers ; la direction consulte.
  const canManage = !!authProfile && ['admin', 'responsible', 'secretary'].includes(authProfile.role);
  // Règle B : clôtures mensuelles à date variable (settings/closures) — un mois = [clôture(M-1) ; clôture(M) − 1 jour]
  const [closuresMap, setClosuresMap] = useState<ClosuresMap>({});
  const [closuresLoaded, setClosuresLoaded] = useState(false);

  // Active Datasets (Données réelles issues de Firestore)
  const activeChantiers = chantiers;
  // Règle de la plateforme : toute analyse ne compte que les registres SCELLÉS (un brouillon ou un modèle d'export du planning
  // n'est pas du réalisé). `allProductionDocs` reste la liste complète, utilisée seulement pour les contrôles de suppression.
  const activeProductionDocs = useMemo(() => allProductionDocs.filter(isSealedRegister), [allProductionDocs]);
  // Volées ratées = celles cochées « V.R » dans les registres scellés de Production
  // + les anciennes déclarations manuelles non doublonnées. Même règle que la page « Volées ratées ».
  const activeFailedBlasts = useMemo<FailedBlast[]>(
    () => buildFailedBlastRegistry({
      productionDocs: allProductionDocs,
      declarations: failedBlasts,
      chantiers,
      advances: platformSettings,
    }).entries.map(e => ({
      id: e.id,
      date: e.date,
      sector: e.sector,
      post: e.post,
      chantierId: e.chantierId,
      chantierName: e.chantierName,
      plannedMeterage: e.plannedMeterage,
      realMeterage: e.realMeterage,
      cause: e.cause,
      comment: e.remarks,
      status: e.status,
    })),
    [allProductionDocs, failedBlasts, chantiers, platformSettings]
  );

  // Cycles : plusieurs chantiers peuvent porter le même nom (travaux successifs). On numérote par ordre de début.
  const cycleInfo = useMemo(() => {
    const groups: Record<string, Chantier[]> = {};
    chantiers.forEach(c => {
      const k = (c.name || '').toUpperCase().trim();
      (groups[k] = groups[k] || []).push(c);
    });
    const info: Record<string, { cycle: number; total: number }> = {};
    Object.values(groups).forEach(list => {
      list.sort((a, b) => (chantierStartDate(a) + (a.createdAt || '')).localeCompare(chantierStartDate(b) + (b.createdAt || '')));
      list.forEach((c, i) => { info[c.id] = { cycle: i + 1, total: list.length }; });
    });
    return info;
  }, [chantiers]);

  // Libellé d'un chantier : « 1143 » ou « 1143 (cycle 2) » quand le nom est partagé
  const chantierLabel = (c: { id: string; name: string }) => {
    const ci = cycleInfo[c.id];
    return ci && ci.total > 1 ? `${c.name} (cycle ${ci.cycle})` : c.name;
  };
  // Période des travaux : « du 12 sept. 2026 au 5 déc. 2026 » / « depuis le … (en cours) »
  const chantierPeriodText = (c: Chantier) => {
    const st = chantierStartDate(c);
    if (!st) return '';
    if (c.status === 'ouvert') return `Depuis le ${fmtDayFr(st)} (en cours)`;
    // Chantier fermé : jamais « en cours », même si la date de clôture manque
    return c.closedAt ? `Du ${fmtDayFr(st)} au ${fmtDayFr(chantierEndDate(c))}` : `Depuis le ${fmtDayFr(st)} — fermé (date de clôture non renseignée)`;
  };

  // Time navigation & Month comparison state
  // 'all' (vue globale) ou 'YYYY-MM'. À l'entrée de la page : le mois en cours (et non la vue globale).
  // Valeur provisoire = mois calendaire ; corrigée selon la Règle B dès que les clôtures sont chargées (voir plus bas).
  const [selectedMonth, setSelectedMonth] = useState<string>(() => serverTodayStr().substring(0, 7));
  const initialMonthRef = useRef<string>(selectedMonth);
  const monthDefaultDoneRef = useRef(false);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'gestion'>('dashboard');
  const [kpi4Alt, setKpi4Alt] = useState<boolean>(false); // false = Explosif au mètre, true = Taux de réussite
  const [curveYear, setCurveYear] = useState<string>(serverTodayStr().substring(0, 4));
  // Type d'activité regardé (courbe, tableau) : Tout = minage + sondage T28 (décision de Yahya, 4 déc. 2026)
  const [activity, setActivity] = useState<ActivityFilter>('all');
  const [etatChantiersOpen, setEtatChantiersOpen] = useState<'performant' | 'acceptable' | 'faible' | null>(null);
  
  // Executive Drill-Down & Fullscreen State
  const [focusedChantier, setFocusedChantier] = useState<Chantier | null>(null);
  
  // Print & PDF Report Modal State
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);
  
  // Toast Notification state

  // Gestion des Chantiers Tab State
  const [previewCroquis, setPreviewCroquis] = useState<{ url: string; name: string; sector: string } | null>(null);
  const [gestionSearch, setGestionSearch] = useState('');
  const [gestionStatus, setGestionStatus] = useState<'all' | 'ouvert' | 'fermé'>('all');
  const [gestionSector, setGestionSector] = useState<string>('all');

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    sector: 'Imiter Est',
    section: 12 as SectionM2 | null,
    advanceTypes: ['Avancement'] as AdvanceType[],
    annexOnly: false,
    plannedTotalMeterage: 0,
    durationMonths: 0,
    startDate: serverTodayStr(),
    croquisUrl: ''
  });

  // Search & Filtering State
  const [searchQuery, setSearchQuery] = useState('');
  // Recherche différée : la frappe reste fluide pendant que la liste des chantiers se recalcule.
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [statusFilter, setStatusFilter] = useState<'all' | 'ouvert' | 'fermé'>('all');
  const [sizeFilter, setSizeFilter] = useState<'all' | '4' | '9' | '12'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | AdvanceType | 'annexes'>('all');
  const [sectorFilter, setSectorFilter] = useState<string>('all');
  const [tableSortBy, setTableSortBy] = useState<'meterage' | 'type' | 'progress' | 'cadence18' | 'cadence24' | 'name'>('meterage');
  // Chantiers sans activité ni prévu sur le mois : repliés sous une ligne ouvrable
  const [showInactive, setShowInactive] = useState(false);
  const [watchOpen, setWatchOpen] = useState(false);

  // Edit State
  const [editingChantier, setEditingChantier] = useState<Chantier | null>(null);
  const [editFormData, setEditFormData] = useState({
    name: '',
    sector: 'Imiter Est',
    section: 12 as SectionM2 | null,
    advanceTypes: ['Avancement'] as AdvanceType[],
    annexOnly: false,
    sondages: [] as ChantierSondage[],
    plannedTotalMeterage: 0,
    durationMonths: 3,
    startDate: '',
    croquisUrl: ''
  });

  // Clôture d'un chantier : on choisit la date effective de clôture (par défaut aujourd'hui)
  const [closingChantier, setClosingChantier] = useState<Chantier | null>(null);
  const [closeDate, setCloseDate] = useState<string>(serverTodayStr());

  const startEditing = (c: Chantier) => {
    setEditingChantier(c);
    setEditFormData({
      name: c.name,
      sector: sectorLabel(c.sector),
      section: chantierSection(c),
      advanceTypes: chantierAdvanceTypes(c),
      annexOnly: Array.isArray(c.advanceTypes) && c.advanceTypes.length === 0,
      sondages: Array.isArray(c.sondages) ? c.sondages : [],
      plannedTotalMeterage: Number(c.plannedTotalMeterage) || 0,
      durationMonths: c.durationMonths && c.durationMonths > 0 ? c.durationMonths : 0,
      startDate: chantierStartDate(c),
      croquisUrl: c.croquisUrl || ''
    });
  };

  const handleEditImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Stored as base64 inside the chantier document; a Firestore doc is capped at ~1 MB total and
      // base64 inflates size by ~37%, so keep the source file under 700 KB to avoid a failed save.
      if (file.size > 700 * 1024) {
        showToast("Croquis trop lourd. Limite : 700 Ko (pour tenir dans un enregistrement Firestore). Compressez l'image.", "error");
        return;
      }
      
      const reader = new FileReader();
      reader.onloadend = () => {
        setEditFormData(prev => ({ ...prev, croquisUrl: reader.result as string }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingChantier || !canManage) return;
    
    if (!editFormData.name.trim()) {
      showToast("Le nom du chantier est requis.", "error");
      return;
    }
    // Objectif facultatif : vide accepté (jamais bloquant)
    if (Number(editFormData.plannedTotalMeterage) < 0) {
      showToast("L'objectif de métrage ne peut pas être négatif.", "error");
      return;
    }
    const editTypeErr = chantierTypeError(editFormData);
    if (editTypeErr) { showToast(editTypeErr, "error"); return; }

    const newName = editFormData.name.toUpperCase().trim();
    // Deux chantiers du même site avec le même nom se mélangeraient dans les statistiques (rattachement par nom en secours).
    // Un nom peut être réutilisé (nouveau chantier plus tard, retour sur un ancien chantier) : seul un chantier OUVERT du même nom bloque.
    const nameTaken = editingChantier.status === 'ouvert' &&
      chantiers.some(c => c.id !== editingChantier.id && c.status === 'ouvert' && (c.name || '').toUpperCase().trim() === newName);
    if (nameTaken) {
      showToast(`Un chantier ouvert porte déjà le nom « ${newName} ». Clôturez-le d'abord ou choisissez un autre nom.`, "error");
      return;
    }
    if (!editFormData.startDate) {
      showToast("La date de début des travaux est requise.", "error");
      return;
    }
    if (editFormData.startDate > serverTodayStr()) {
      showToast("La date de début ne peut pas être dans le futur.", "error");
      return;
    }
    if (editingChantier.closedAt && editFormData.startDate > editingChantier.closedAt.substring(0, 10)) {
      showToast("La date de début ne peut pas être après la date de clôture du chantier.", "error");
      return;
    }

    // Liste précise des champs réellement modifiés : le message de succès dit ce qui a changé (ou qu'il n'y a rien eu à enregistrer).
    const newPlanned = Number(editFormData.plannedTotalMeterage);
    const newDuration = Number(editFormData.durationMonths) > 0 ? Number(editFormData.durationMonths) : 0;
    const oldDuration = editingChantier.durationMonths && editingChantier.durationMonths > 0 ? editingChantier.durationMonths : 0;
    const changed: string[] = [];
    // Un nom qui ne diffère que par les majuscules n'est pas un renommage : on garde le nom enregistré
    const nameChanged = newName !== (editingChantier.name || '').toUpperCase().trim();
    const finalName = nameChanged ? newName : editingChantier.name;
    if (nameChanged) changed.push('nom');
    // « Bure Imiter Est » (ancien libellé) = « Imiter Est » : ce n'est pas une modification
    if (editFormData.sector !== sectorLabel(editingChantier.sector)) changed.push('secteur');
    if (editFormData.section !== chantierSection(editingChantier)) changed.push('section');
    const newTypes = editFormData.annexOnly ? [] : ADVANCE_TYPES.filter(t => editFormData.advanceTypes.includes(t));
    if (JSON.stringify(newTypes) !== JSON.stringify(Array.isArray(editingChantier.advanceTypes) ? ADVANCE_TYPES.filter(t => editingChantier.advanceTypes!.includes(t)) : null)) changed.push("types d'avancement");
    if (JSON.stringify(editFormData.sondages) !== JSON.stringify(editingChantier.sondages || [])) changed.push('sondages');
    if (newPlanned !== Number(editingChantier.plannedTotalMeterage)) changed.push('objectif');
    if (newDuration !== oldDuration) changed.push('durée prévue');
    if (editFormData.startDate !== chantierStartDate(editingChantier)) changed.push('date de début');
    if ((editFormData.croquisUrl || '') !== (editingChantier.croquisUrl || '')) changed.push('croquis');

    if (changed.length === 0) {
      setEditingChantier(null);
      notify({ type: 'info', message: "Aucune modification : les valeurs sont identiques à celles déjà enregistrées." });
      return;
    }

    // Renommer coupe le lien avec les anciennes lignes du registre rattachées par le NOM (sans identifiant).
    if (nameChanged) {
      const legacyRows = getChantierVoleeData(editingChantier.id, editingChantier.plannedTotalMeterage).nameMatchedRows;
      if (legacyRows > 0) {
        const ok = await confirmDialog({
          title: 'Renommer ce chantier ?',
          message: `${legacyRows} ancienne${legacyRows > 1 ? 's' : ''} ligne${legacyRows > 1 ? 's' : ''} du registre ${legacyRows > 1 ? 'sont rattachées' : 'est rattachée'} à « ${editingChantier.name} » par le nom seulement (sans identifiant).\n\nAprès le renommage, ${legacyRows > 1 ? 'elles ne seront plus comptées' : 'elle ne sera plus comptée'} dans l'avancement de ce chantier.`,
          tone: 'danger',
          confirmLabel: 'Renommer quand même'
        });
        if (!ok) return;
      }
    }

    setLoading(true);
    try {
      const chUpdate = {
        name: finalName,
        sector: editFormData.sector,
        section: editFormData.section,
        // Ancien champ gardé pour les pages qui le lisent encore : seulement 9 et 12 m²
        galleryType: editFormData.section === 9 || editFormData.section === 12 ? `${editFormData.section}m2` : deleteField(),
        advanceTypes: newTypes,
        sondages: editFormData.sondages,
        plannedTotalMeterage: newPlanned > 0 ? newPlanned : null,
        durationMonths: newDuration > 0 ? newDuration : deleteField(),
        startDate: editFormData.startDate,
        croquisUrl: editFormData.croquisUrl
      };
      const before = {
        name: editingChantier.name, sector: editingChantier.sector, section: chantierSection(editingChantier), advanceTypes: chantierAdvanceTypes(editingChantier),
        plannedTotalMeterage: Number(editingChantier.plannedTotalMeterage) || 0, durationMonths: oldDuration,
        startDate: chantierStartDate(editingChantier), croquis: !!editingChantier.croquisUrl
      };
      const after = {
        name: finalName, sector: editFormData.sector, section: editFormData.section, advanceTypes: newTypes,
        plannedTotalMeterage: newPlanned, durationMonths: newDuration, startDate: editFormData.startDate, croquis: !!editFormData.croquisUrl
      };
      // Modification et trace : un seul lot (tout ou rien).
      await commitWithAudit([{ type: 'update', ref: doc(db, 'chantiers', editingChantier.id), data: chUpdate }], auditActor(), 'MODIFICATION_CHANTIER', `Chantier « ${editingChantier.name} » modifié : ${changed.join(', ')}.`, { targetId: editingChantier.id, before, after });
      setEditingChantier(null);
      showToast(`Chantier mis à jour (${changed.join(', ')}).`, "success");
    } catch (err: any) {
      console.error("Edit chantier error:", err);
      showToast(`Erreur lors de la modification : ${err?.message || err}`, "error");
      handleFirestoreError(err, OperationType.UPDATE, `chantiers/${editingChantier.id}`);
    } finally {
      setLoading(false);
    }
  };

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    notify({ type, message });
  };

  useEffect(() => {
    // Abonnements partagés (lib/sharedData.ts). Le cumul d'un chantier (avancement du projet) lit tout l'historique : pas de fenêtre.
    const unsub = subscribeShared('chantiers', { siteId: activeSiteId }, (docs) => {
      setChantiers(docs as unknown as Chantier[]);
    }, (error) => {
      console.error("Firestore loading error:", error);
      showToast("Erreur lors de la synchronisation des données depuis le cloud.", "error");
      handleFirestoreError(error, OperationType.GET, 'chantiers');
    });

    // 2. Subscribe to Production records (from daily reports)
    const unsubProd = subscribeShared('production', {}, (docs) => {
      setAllProductionDocs(docs);
    }, (err) => {
      console.warn("Production query warning:", err);
    });

    const unsubPersonnel = subscribeShared('personnel', {}, (docs) => {
      const m = new Map<string, string>();
      (docs as any[]).forEach(e => {
        const name = `${e.nom || ''} ${e.prenom || ''}`.trim();
        if (e.matricule && name) m.set(String(e.matricule).trim(), name);
      });
      setPersonnelNames(m);
    }, (err) => {
      console.warn("Personnel query warning:", err);
    });

    const unsubPlannings = subscribeShared('daily_planning_sheets', {}, (docs) => {
      setAllPlanningSheets(docs);
    }, (err) => {
      console.warn("Planning query warning:", err);
    });

    // 3. Subscribe to Failed Blasts (Tirs ratés / soufflés)
    const qFailed = query(
      collection(db, 'failed_blasts'),
      where('siteId', '==', activeSiteId)
    );
    const unsubFailed = onSnapshot(qFailed, (snapshot) => {
      setFailedBlasts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as FailedBlast)));
    }, (err) => {
      console.warn("Failed blasts query warning:", err);
    });

    // 4. Subscribe to Platform Settings
    const unsubSettings = onSnapshot(doc(db, 'platform_settings', 'config'), (snap) => {
      if (snap.exists()) {
        setPlatformSettings(snap.data());
      }
    }, (err) => {
      console.warn("Settings query warning:", err);
    });

    // 5. Clôtures mensuelles (Règle B)
    const unsubClosures = onSnapshot(doc(db, 'settings', 'closures'), (snap) => {
      setClosuresMap(snap.exists() ? ((snap.data() || {}) as ClosuresMap) : {});
      setClosuresLoaded(true);
    }, (err) => {
      console.warn("Closures query warning:", err);
    });

    return () => {
      unsub();
      unsubProd();
      unsubPlannings();
      unsubPersonnel();
      unsubFailed();
      unsubSettings();
      unsubClosures();
    };
  }, [activeSiteId]);


  // Mode présentation (standard de la plateforme) ; ← → font défiler les secteurs (null = tous)
  const presentation = usePresentationMode();
  const [presSector, setPresSector] = useState<number | null>(null);
  useEffect(() => {
    if (!presentation.on) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if (e.key === 'ArrowRight') setPresSector(p => (p === null ? 0 : p >= SECTOR_CONFIG.length - 1 ? null : p + 1));
      if (e.key === 'ArrowLeft') setPresSector(p => (p === null ? SECTOR_CONFIG.length - 1 : p === 0 ? null : p - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [presentation.on]);

  // Échap ferme la fenêtre du DESSUS seulement (aperçu du croquis → journal → fenêtres d'édition → rapport → fiche).
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (previewCroquis) { setPreviewCroquis(null); return; }
      if (selectedChantierForVolees) { setSelectedChantierForVolees(null); return; }
      if (closingChantier) { setClosingChantier(null); return; }
      if (editingChantier) { setEditingChantier(null); return; }
      if (showAdd) { setShowAdd(false); return; }
      if (showPrintModal) { setShowPrintModal(false); return; }
      if (focusedChantier) setFocusedChantier(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewCroquis, selectedChantierForVolees, closingChantier, editingChantier, showAdd, showPrintModal, focusedChantier]);

  // ─── Rapport imprimable (aperçu, impression, nouvel onglet, téléchargement, copie) ───
  // Une seule source pour toutes les sorties : les mêmes chiffres que la page, pour la période affichée.
  const reportPeriodLabel = () => (selectedMonth === 'all' ? 'Vue globale — tout l\'historique' : formatMonthLabel(selectedMonth));
  const reportIssuedAt = () => new Date(serverNow()).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' });
  const reportPlannedLabel = selectedMonth === 'all' ? 'Objectif' : 'Prévu (planning)';
  const escHtml = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));

  const buildPrintHTML = () => {
    const periodStr = reportPeriodLabel();
    const dateStr = reportIssuedAt();
    const pctOf = (real: number, planned: number) => (planned > 0 ? `${Math.round((real / planned) * 100)} %` : '—');

    return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <title>Hydromines — Avancement des chantiers — ${escHtml(periodStr)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; padding: 24px; color: #1B2A44; background: #ffffff; margin: 0; line-height: 1.4; }
    .header { border-bottom: 3px solid #C9962E; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
    .eyebrow { font-size: 10px; font-weight: 800; color: #9C8552; letter-spacing: .08em; text-transform: uppercase; }
    .title { font-size: 20px; font-weight: 900; color: #1B2A44; margin: 2px 0 0; }
    .subtitle { font-size: 11px; color: #7C6A3E; font-weight: 600; margin-top: 4px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 20px; }
    .kpi { border: 1px solid #ECE4D3; border-radius: 10px; padding: 11px; background: #FDFBF6; }
    .kpi-title { font-size: 9px; font-weight: 800; text-transform: uppercase; color: #9C8552; letter-spacing: .5px; }
    .kpi-val { font-size: 19px; font-weight: 900; color: #1B2A44; margin-top: 3px; }
    .kpi-sub { font-size: 10px; color: #7C6A3E; font-weight: 600; }
    .sector-block { margin-bottom: 20px; page-break-inside: avoid; }
    .sector-header { background: #FFF8E1; border: 1px solid #E2C675; border-radius: 8px; padding: 8px 12px; display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 6px; }
    .sector-name { font-size: 12.5px; font-weight: 900; text-transform: uppercase; color: #7C6A3E; }
    .sector-stats { font-size: 11px; font-weight: 800; color: #5B4A2A; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th { background: #FCF9F1; text-align: left; padding: 7px 8px; font-size: 9px; font-weight: 800; text-transform: uppercase; color: #9C8552; border-bottom: 2px solid #ECE4D3; }
    td { padding: 7px 8px; border-bottom: 1px solid #F1EAD6; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .badge { display: inline-block; padding: 2px 6px; font-size: 8.5px; font-weight: 800; text-transform: uppercase; border-radius: 4px; }
    .badge-active { background: #F1F7F1; color: #3B8F5C; border: 1px solid #DCEBDD; }
    .badge-closed { background: #F1EEE6; color: #7C6A3E; border: 1px solid #E4D5A8; }
    .footer { font-size: 9px; color: #9C8552; text-align: center; margin-top: 24px; border-top: 1px solid #ECE4D3; padding-top: 10px; }
    @media print { body { padding: 0; } .no-print { display: none !important; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="eyebrow">Hydromines • Travaux fond SMI Imiter</div>
      <h1 class="title">Avancement des chantiers</h1>
      <div class="subtitle">Période : <strong>${escHtml(periodStr)}</strong> • Émis le ${escHtml(dateStr)}</div>
    </div>
    <div class="no-print"><button onclick="window.print()" style="background:#C9962E;color:#fff;border:1px solid #B9862A;padding:7px 14px;border-radius:6px;font-weight:900;cursor:pointer;font-size:11px;">Imprimer</button></div>
  </div>

  <div class="kpi-grid">
    <div class="kpi">
      <div class="kpi-title">Métrage réalisé</div>
      <div class="kpi-val">${fmtNum(siteMetrics.totalMeterage)} m</div>
      <div class="kpi-sub">${reportPlannedLabel} : ${fmtNum(siteMetrics.effectivePlanned)} m (${pctOf(siteMetrics.totalMeterage, siteMetrics.effectivePlanned)})</div>
    </div>
    <div class="kpi">
      <div class="kpi-title">Volées réalisées</div>
      <div class="kpi-val">${siteMetrics.totalRounds}</div>
      <div class="kpi-sub">${barCountsText(siteMetrics.byBar)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-title">Taux de réussite des tirs</div>
      <div class="kpi-val">${fmtRate(siteMetrics.successRate)}</div>
      <div class="kpi-sub">${siteMetrics.failedRounds} volée${siteMetrics.failedRounds > 1 ? 's' : ''} ratée${siteMetrics.failedRounds > 1 ? 's' : ''}</div>
    </div>
    <div class="kpi">
      <div class="kpi-title">Rendement moyen</div>
      <div class="kpi-val" style="font-size:14px;line-height:1.5;">${formatYieldByBarText({ meterage18: siteMetrics.meterage18m, rounds18: siteMetrics.rounds18m, meterage24: siteMetrics.meterage24m, rounds24: siteMetrics.rounds24m, byBar: siteMetrics.byBar }, { sep: '<br>' })}</div>
      <div class="kpi-sub">ANFO : ${fmtNum(siteMetrics.anfoPerMeter)} kg/m</div>
    </div>
  </div>

  ${SECTOR_CONFIG.map(cfg => {
    const { secChs, secStats } = getSectorBlockData(cfg.id, activeChantiers, sectorSummaries);
    if (secChs.length === 0) return '';
    return `
      <div class="sector-block">
        <div class="sector-header">
          <span class="sector-name">${cfg.label} (${secChs.length} chantier${secChs.length > 1 ? 's' : ''})</span>
          <span class="sector-stats">${fmtNum(secStats?.totalMeterage || 0)} m / ${fmtNum(secStats?.effectivePlanned || 0)} m (${pctOf(secStats?.totalMeterage || 0, secStats?.effectivePlanned || 0)})</span>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width:24%;">Chantier</th>
              <th style="width:9%;">Section</th>
              <th class="num" style="width:12%;">Réalisé</th>
              <th class="num" style="width:13%;">${reportPlannedLabel}</th>
              <th class="num" style="width:9%;">%</th>
              <th class="num" style="width:8%;">Volées</th>
              <th class="num" style="width:15%;">Rendement</th>
              <th style="width:10%;text-align:center;">Statut</th>
            </tr>
          </thead>
          <tbody>
            ${secChs.map(c => {
              const cs = getChantierMonthBreakdown(c.id, selectedMonth);
              return `
                <tr>
                  <td><strong>${escHtml(chantierLabel(c))}</strong></td>
                  <td>${sectionLabelTxt(chantierSection(c))}</td>
                  <td class="num" style="font-weight:800;">${fmtNum(cs.totalMeterage)} m</td>
                  <td class="num" style="color:#7C6A3E;">${cs.plannedMeterage > 0 ? `${fmtNum(cs.plannedMeterage)} m` : '—'}</td>
                  <td class="num" style="font-weight:900;">${pctOf(cs.totalMeterage, cs.plannedMeterage)}</td>
                  <td class="num">${cs.totalRounds}</td>
                  <td class="num">${formatYieldByBarText({ meterage18: cs.meterage18m, rounds18: cs.rounds18m, meterage24: cs.meterage24m, rounds24: cs.rounds24m, byBar: cs.byBar }, { withCount: false, sep: '<br>' }) || '—'}</td>
                  <td style="text-align:center;"><span class="badge ${c.status !== 'ouvert' ? 'badge-closed' : 'badge-active'}">${c.status !== 'ouvert' ? 'Fermé' : 'Ouvert'}</span></td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;
  }).join('')}

  <div class="footer">
    Hydromines — sous-traitant SMI Imiter • Registres scellés uniquement • Prévu = Planification (jours écoulés) • Généré par la plateforme le ${escHtml(dateStr)}
  </div>
</body>
</html>`;
  };

  // Impression du rapport seul (iframe invisible) : jamais toute la page de l'application.
  const handlePrintReport = () => printHtml(buildPrintHTML());
  function printHtml(html: string) {
    try {
      const iframe = document.createElement('iframe');
      iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
      document.body.appendChild(iframe);
      const d = iframe.contentWindow?.document;
      if (!d) { document.body.removeChild(iframe); return; }
      d.open(); d.write(html); d.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => document.body.removeChild(iframe), 1500);
      }, 250);
    } catch (e) {
      console.error('Print error:', e);
      showToast("Impossible de lancer l'impression.", 'error');
    }
  }

  const handleDownloadReportHtml = () => {
    try {
      const blob = new Blob([buildPrintHTML()], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hydromines_avancement_chantiers_${selectedMonth === 'all' ? 'global' : selectedMonth}.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Rapport téléchargé.', 'success');
    } catch (e) {
      console.error('Download error:', e);
      showToast('Erreur lors de la génération du fichier.', 'error');
    }
  };

  const handleOpenReportTab = () => {
    try {
      const blob = new Blob([buildPrintHTML()], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const win = window.open(url, '_blank');
      if (!win) showToast("Le navigateur a bloqué le nouvel onglet : utilisez « Imprimer » ou « Télécharger ».", 'error');
    } catch (e) {
      console.error('Open tab error:', e);
      handlePrintReport();
    }
  };

  const handleCopySummary = async () => {
    try {
      const pctOf = (real: number, planned: number) => (planned > 0 ? `${Math.round((real / planned) * 100)} %` : '—');
      let summaryText = `HYDROMINES — AVANCEMENT DES CHANTIERS (${reportPeriodLabel()})\n`;
      summaryText += `--------------------------------------------------\n`;
      summaryText += `• Métrage réalisé : ${fmtNum(siteMetrics.totalMeterage)} m / ${reportPlannedLabel.toLowerCase()} ${fmtNum(siteMetrics.effectivePlanned)} m (${pctOf(siteMetrics.totalMeterage, siteMetrics.effectivePlanned)})\n`;
      summaryText += `• Volées réalisées : ${siteMetrics.totalRounds} (${barCountsText(siteMetrics.byBar)})\n`;
      summaryText += `• Taux de réussite des tirs : ${fmtRate(siteMetrics.successRate)} (${siteMetrics.failedRounds} ratées)\n`;
      summaryText += `• Rendement moyen : ${formatYieldByBarText({ meterage18: siteMetrics.meterage18m, rounds18: siteMetrics.rounds18m, meterage24: siteMetrics.meterage24m, rounds24: siteMetrics.rounds24m, byBar: siteMetrics.byBar })}\n`;
      summaryText += `• ANFO : ${fmtKg(siteMetrics.totalAnfo)} kg (${fmtNum(siteMetrics.anfoPerMeter)} kg/m)\n\n`;
      SECTOR_CONFIG.forEach(cfg => {
        const sm = sectorSummaries.find(x => x.key === cfg.id);
        if (!sm || sm.chantiersCount === 0) return;
        summaryText += `[${cfg.label}] ${fmtNum(sm.totalMeterage)} m / ${fmtNum(sm.effectivePlanned)} m (${pctOf(sm.totalMeterage, sm.effectivePlanned)}) — ${sm.totalRounds} volées — ${formatYieldByBarText({ meterage18: sm.meterage18m, rounds18: sm.rounds18m, meterage24: sm.meterage24m, rounds24: sm.rounds24m, byBar: sm.byBar })}\n`;
      });
      await navigator.clipboard.writeText(summaryText);
      showToast('Synthèse copiée.', 'success');
    } catch (e) {
      showToast('Erreur lors de la copie.', 'error');
    }
  };

  // Mois (Règle B) auquel appartient une date 'YYYY-MM-DD' : une date de fin de mois calendaire peut
  // appartenir au mois suivant (clôture le 25 → le 25 est le 1er jour du mois suivant).
  const monthKeyOfDate = (date: string): string => {
    const cal = (date || '').substring(0, 7);
    if (cal.length < 7) return cal;
    const [y, m] = cal.split('-').map(Number);
    const nd = new Date(Date.UTC(y, m, 1));
    const next = `${nd.getUTCFullYear()}-${String(nd.getUTCMonth() + 1).padStart(2, '0')}`;
    for (const cand of [cal, previousMonthKey(cal), next]) {
      if (isDateInMonthPeriod(date, cand, closuresMap)) return cand;
    }
    return cal;
  };

  // Mois en cours par défaut, selon la Règle B : après la clôture (ex. le 25), les jours suivants appartiennent déjà
  // au mois suivant. Fait une seule fois, quand les clôtures arrivent, sans écraser un mois choisi entre-temps.
  useEffect(() => {
    if (!closuresLoaded || monthDefaultDoneRef.current) return;
    monthDefaultDoneRef.current = true;
    const current = monthKeyOfDate(serverTodayStr());
    setSelectedMonth(prev => (prev === initialMonthRef.current ? current : prev));
  }, [closuresLoaded]);

  // 1. Extract all distinct months (Règle B) available in production and failed blasts records
  const availableMonths = useMemo(() => {
    const monthSet = new Set<string>();
    activeProductionDocs.forEach(d => {
      const dt = d.date || d.id?.split('_')?.[1] || '';
      if (dt && dt.length >= 7) {
        monthSet.add(monthKeyOfDate(dt)); // format 'YYYY-MM'
      }
    });
    activeFailedBlasts.forEach(fb => {
      if (fb.date && fb.date.length >= 7) {
        monthSet.add(monthKeyOfDate(fb.date));
      }
    });
    const today = serverTodayStr();
    monthSet.add(monthKeyOfDate(today));

    return Array.from(monthSet).sort((a, b) => b.localeCompare(a));
  }, [activeProductionDocs, activeFailedBlasts, closuresMap]);

  const formatMonthLabel = (mKey: string) => {
    if (mKey === 'all') return 'VUE GLOBALE';
    const [year, month] = mKey.split('-');
    if (!year || !month) return mKey;
    const date = new Date(Number(year), Number(month) - 1, 1);
    const label = date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    return label.charAt(0).toUpperCase() + label.slice(1);
  };

  // Previous month detection for comparisons
  const previousMonth = useMemo(() => {
    if (selectedMonth === 'all') return null;
    const [yStr, mStr] = selectedMonth.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    if (!y || !m) return null;
    const prevDate = new Date(y, m - 2, 1);
    const prevYear = prevDate.getFullYear();
    const prevMonthNum = String(prevDate.getMonth() + 1).padStart(2, '0');
    return `${prevYear}-${prevMonthNum}`;
  }, [selectedMonth]);

  // ─────────────────────────────────────────────────────────────────────────────────────────────
  // DONNÉES PAR CHANTIER — un SEUL passage sur les registres scellés, puis mise en cache.
  // Avant, chaque cellule, chaque tri et chaque carte relisait tout le registre : la page ralentissait
  // à mesure que l'historique grandissait. Les règles de lecture d'une ligne sont celles de toute la
  // plateforme (rowReal / findChantierForRow) : mêmes chiffres que le Cockpit et l'Analyse.
  // ─────────────────────────────────────────────────────────────────────────────────────────────
  type DeblayageRecord = { id: string; date: string; volumeEstimated: number; godets: number };
  type ChantierRaw = { records: VoleeRecord[]; deblayageRecords: DeblayageRecord[]; failedBlasts: FailedBlast[]; nameMatchedRows: number };

  const rawByChantier = useMemo(() => {
    const map = new Map<string, ChantierRaw>();
    activeChantiers.forEach(c => map.set(c.id, { records: [], deblayageRecords: [], failedBlasts: [], nameMatchedRows: 0 }));

    activeProductionDocs.forEach(prodDoc => {
      const date: string = prodDoc.date || prodDoc.id?.split('_')?.[1] || '';
      const postes = prodDoc.postes || {};
      POSTE_KEYS.forEach(postKey => {
        const shift = POSTE_LABELS[postKey];
        (postes[postKey]?.minage || []).forEach((row: any, idx: number) => {
          const r = rowReal(row);
          const c = findChantierForRow(activeChantiers, r.chantierId, r.chantierNames, date);
          if (!c) return;
          const bucket = map.get(c.id)!;
          if (r.chantierId !== c.id) bucket.nameMatchedRows++;
          const reel = r.reel;
          const amorces = Number(reel.amorces ?? reel.ammorces ?? row.amorces ?? row.ammorces ?? 0) || 0;
          bucket.records.push({
            id: `${prodDoc.id}_${postKey}_${idx}`,
            date,
            shift,
            barType: r.bar,
            advanceType: advanceTypeOfRow(row),
            realMeterage: r.meters,
            realRounds: r.rounds,
            isRatee: r.isRatee,
            // Noms tels que saisis dans le registre — jamais de nom inventé quand le champ est vide
            minerName: reel.minerName || row.minerName || '',
            minerMatricule: String(reel.minerMatricule || row.minerMatricule || ''),
            assistantName: reel.assistantName || row.assistantName || '',
            chiefName: reel.chiefName || row.chiefName || '',
            anfo: r.anfo,
            tovex: r.tovex,
            amorces,
            remarks: reel.remarks || row.remarks || ''
          });
        });
        // Déblayage : même rattachement que le minage (identifiant de la ligne, du réel ou du plan, puis nom)
        (postes[postKey]?.deblayage || []).forEach((row: any, idx: number) => {
          const d = row.reel || row || {};
          const plan = row.plan || {};
          const c = findChantierForRow(activeChantiers, row.chantierId || d.chantierId || plan.chantierId, [row.chantierName, d.chantierName], date);
          if (!c) return;
          map.get(c.id)!.deblayageRecords.push({
            id: `${prodDoc.id}_${postKey}_deb_${idx}`,
            date,
            volumeEstimated: Number(d.volumeEstimated || 0) || 0,
            godets: Number(d.godets || 0) || 0
          });
        });
      });
    });

    activeFailedBlasts.forEach(fb => {
      const c = findChantierForRow(activeChantiers, fb.chantierId, [fb.chantierName], fb.date);
      if (c) map.get(c.id)!.failedBlasts.push(fb);
    });

    map.forEach(b => b.records.sort((a, b2) => b2.date.localeCompare(a.date) || b2.shift.localeCompare(a.shift)));
    return map;
  }, [activeChantiers, activeProductionDocs, activeFailedBlasts]);

  // Métrage PRÉVU par chantier et par mois — lu dans la Planification (comme le Cockpit), jamais réparti
  // au prorata. Un jour compte s'il est scellé ou déjà passé : un planning à venir n'est pas un retard.
  const plannedIndex = useMemo(() => {
    const out = new Map<string, number>();
    const siteByMonth = new Map<string, number>();
    const siteByDate = new Map<string, number>();
    const today = serverTodayStr();
    const sealedDates = new Set(activeProductionDocs.map(d => String(d.date || d.id?.split('_')?.[1] || '').substring(0, 10)));
    allPlanningSheets.forEach(sheet => {
      if (!sheet?.id) return;
      const prodDate = productionDateForPlanningId(sheet.id);
      if (!sealedDates.has(prodDate) && prodDate >= today) return;
      const mk = monthKeyOfDate(prodDate);
      POSTE_KEYS.forEach(pk => {
        (sheet.postes?.[pk]?.minage || []).forEach((row: any) => {
          const p = row.plan || row;
          const c = findChantierForRow(activeChantiers, p.chantierId, [p.chantierName], prodDate);
          if (!c) return;
          const m = plannedMeterageOf(p, platformSettings);
          if (m <= 0) return;
          const key = `${c.id}|${mk}`;
          out.set(key, (out.get(key) || 0) + m);
          siteByMonth.set(mk, (siteByMonth.get(mk) || 0) + m);
          siteByDate.set(prodDate, (siteByDate.get(prodDate) || 0) + m);
        });
      });
    });
    return { byChantierMonth: out, site: { byMonth: siteByMonth, byDate: siteByDate } };
    // monthKeyOfDate dépend de closuresMap
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allPlanningSheets, activeProductionDocs, activeChantiers, platformSettings, closuresMap]);

  // Lecture par type d'activité : réalisé (minage par type + sondage T28) et prévu, une seule fois par changement de données
  const activityLines = useMemo(
    () => collectActivity(activeProductionDocs, allPlanningSheets, activeChantiers, { advances: platformSettings, today: serverTodayStr() }),
    [activeProductionDocs, allPlanningSheets, activeChantiers, platformSettings]
  );
  const inSelectedPeriod = useCallback(
    (date: string) => selectedMonth === 'all' || isDateInMonthPeriod(date, selectedMonth, closuresMap),
    [selectedMonth, closuresMap]
  );
  const periodTotals = useMemo(() => totalsByKind(activityLines, inSelectedPeriod), [activityLines, inSelectedPeriod]);
  const metersByFilter = useMemo(() => {
    const out = {} as Record<ActivityFilter, number>;
    ACTIVITY_FILTERS.forEach(f => {
      out[f] = periodTotals.rows.filter(r => f === 'all' || r.kind === f).reduce((sum, r) => sum + r.meters, 0);
    });
    return out;
  }, [periodTotals]);
  const chantierActivity = useMemo(() => metersByChantier(activityLines, inSelectedPeriod, activity), [activityLines, inSelectedPeriod, activity]);

  const plannedByChantierMonth = plannedIndex.byChantierMonth;
  const plannedSite = plannedIndex.site;

  // Caches recréés dès qu'une donnée change : chaque chantier n'est calculé qu'une fois par affichage.
  const voleeCache = useMemo(() => new Map<string, ReturnType<typeof computeVoleeData>>(), [rawByChantier, platformSettings]);
  const breakdownCache = useMemo(() => new Map<string, ReturnType<typeof computeMonthBreakdown>>(), [rawByChantier, plannedByChantierMonth, closuresMap, activeChantiers]);

  function computeVoleeData(chantierId: string, plannedTotalMeterage: number) {
    const raw = rawByChantier.get(chantierId) || { records: [] as VoleeRecord[], deblayageRecords: [] as DeblayageRecord[], failedBlasts: [] as FailedBlast[], nameMatchedRows: 0 };
    const { records, deblayageRecords } = raw;
    const chantierFailedBlasts = raw.failedBlasts;
    const agg = aggregateRecords(records);
    const { totalAnfo, totalTovex, totalAmorces, rounds18m, rounds24m, meterage18m, meterage24m, byBar, byType, totalRounds } = agg;
    const failedRounds = chantierFailedBlasts.length;
    const totalTirsCount = totalRounds + failedRounds;
    // Aucun tir = pas de taux (jamais « 100 % » inventé)
    const successRate: number | null = totalTirsCount > 0 ? Math.round((totalRounds / totalTirsCount) * 100) : null;
    const effectiveMeterage = agg.totalMeterage;

    // Volées restantes : moyenne RÉELLE de la barre dominante (barres jamais mélangées).
    // Sans volée réalisée, pas d'estimation (pas d'avance théorique supposée).
    const dominantAvg = dominantAvgOf(byBar);
    const planned = Number(plannedTotalMeterage) || 0;
    const remainingMeterage = Math.max(0, planned - effectiveMeterage);
    const estimatedRoundsLeft: number | null = dominantAvg !== null && dominantAvg > 0 ? Math.ceil(remainingMeterage / dominantAvg) : null;

    const uniqueDates = new Set(records.filter(r => r.realRounds > 0).map(r => r.date));
    return {
      records,
      deblayageRecords,
      failedBlasts: chantierFailedBlasts,
      nameMatchedRows: raw.nameMatchedRows,
      stats: {
        totalRounds,
        rounds18m,
        rounds24m,
        meterage18m,
        meterage24m,
        byBar,
        byType,
        totalMeterage: effectiveMeterage,
        totalAnfo,
        totalTovex,
        totalAmorces,
        estimatedRoundsLeft,
        failedRounds,
        totalTirsCount,
        successRate,
        activeShootingDays: uniqueDates.size
      }
    };
  }

  const getChantierVoleeData = (chantierId: string, plannedTotalMeterage: number) => {
    const key = `${chantierId}|${Number(plannedTotalMeterage) || 0}`;
    let v = voleeCache.get(key);
    if (!v) { v = computeVoleeData(chantierId, plannedTotalMeterage); voleeCache.set(key, v); }
    return v;
  };

  function computeMonthBreakdown(chantierId: string, monthKey: string) {
    const chantierObj = activeChantiers.find(c => c.id === chantierId);
    const fullData = getChantierVoleeData(chantierId, Number(chantierObj?.plannedTotalMeterage) || 0);
    const inPeriod = (date: string) => monthKey === 'all' || isDateInMonthPeriod(date, monthKey, closuresMap);
    const currentRecords = monthKey === 'all' ? fullData.records : fullData.records.filter(r => inPeriod(r.date));
    const currentFailed = monthKey === 'all' ? fullData.failedBlasts : fullData.failedBlasts.filter(fb => inPeriod(fb.date));

    const agg = aggregateRecords(currentRecords);
    const { rounds18m, rounds24m, meterage18m, meterage24m, totalAnfo, totalTovex, totalAmorces, totalRounds, totalMeterage, byBar, byType } = agg;
    const failedRounds = currentFailed.length;
    const totalTirs = totalRounds + failedRounds;
    const successRate: number | null = totalTirs > 0 ? Math.round((totalRounds / totalTirs) * 100) : null;

    // Prévu de la période : objectif du chantier en vue globale ; planning du mois en vue mensuelle.
    const plannedMeterage = monthKey === 'all'
      ? (Number(chantierObj?.plannedTotalMeterage) || 0)
      : (plannedByChantierMonth.get(`${chantierId}|${monthKey}`) || 0);

    const currentDeblayage = monthKey === 'all' ? fullData.deblayageRecords : fullData.deblayageRecords.filter(d => inPeriod(d.date));
    const totalVolume = currentDeblayage.reduce((acc, d) => acc + d.volumeEstimated, 0);
    const totalGodets = currentDeblayage.reduce((acc, d) => acc + d.godets, 0);

    return {
      records: currentRecords,
      failedBlasts: currentFailed,
      byBar,
      byType,
      // Pas d'arrondi ici (seulement à l'affichage) : la somme des chantiers doit égaler exactement le total du site.
      totalMeterage: round6(totalMeterage),
      plannedMeterage: Number(plannedMeterage.toFixed(1)),
      totalRounds,
      rounds18m,
      rounds24m,
      failedRounds,
      totalTirs,
      successRate,
      meterage18m: Number(meterage18m.toFixed(2)),
      meterage24m: Number(meterage24m.toFixed(2)),
      totalAnfo: Number(totalAnfo.toFixed(1)),
      totalTovex: Number(totalTovex.toFixed(2)),
      totalAmorces,
      totalVolume: Number(totalVolume.toFixed(1)),
      totalGodets
    };
  }

  const getChantierMonthBreakdown = (chantierId: string, monthKey: string) => {
    const key = `${chantierId}|${monthKey}`;
    let v = breakdownCache.get(key);
    if (!v) { v = computeMonthBreakdown(chantierId, monthKey); breakdownCache.set(key, v); }
    return v;
  };

  // ─── Lectures avancées par chantier (ruban, fin estimée, objectif atteint, alertes) ───
  // Date de référence = dernier registre scellé (≤ aujourd'hui) : un registre pas encore scellé ne crée pas de faux arrêt.
  const refDate = useMemo(() => {
    const today = serverTodayStr();
    let last = '';
    activeProductionDocs.forEach(d => {
      const dt = String(d.date || d.id?.split('_')?.[1] || '').substring(0, 10);
      if (dt && dt <= today && dt > last) last = dt;
    });
    return last || today;
  }, [activeProductionDocs]);
  const alertSettings = useMemo(() => readAlertSettings(platformSettings), [platformSettings]);

  const insightsByChantier = useMemo(() => {
    const map = new Map<string, {
      ribbon: RibbonData;
      finish: FinishEstimate;
      reachedOn: string | null;
      alerts: ChantierAlert[];
      failedDates: string[];
    }>();
    activeChantiers.forEach(c => {
      const raw = rawByChantier.get(c.id);
      const records = raw?.records || [];
      const failedDates = (raw?.failedBlasts || []).map(f => String(f.date || '').substring(0, 10)).filter(Boolean);
      const objective = Number(c.plannedTotalMeterage) || 0;
      map.set(c.id, {
        ribbon: buildRibbon(records, failedDates, objective, alertSettings.inactiveDays),
        finish: c.status === 'ouvert'
          ? estimateFinish(records, objective, refDate, { startDate: chantierStartDate(c), durationMonths: Number(c.durationMonths) || 0 })
          : { status: 'done' as const },
        reachedOn: objectiveReachedDate(records, objective),
        alerts: c.status === 'ouvert' ? chantierAlerts(records, failedDates, refDate, chantierStartDate(c), alertSettings) : [],
        failedDates
      });
    });
    return map;
  }, [activeChantiers, rawByChantier, refDate, alertSettings]);

  // 6 derniers mois CLÔTURÉS (le mois en cours est exclu : il n'est pas fini)
  const lastClosedMonths = useMemo(() => {
    const cur = monthKeyOfDate(serverTodayStr());
    const out: string[] = [];
    let mk = previousMonthKey(cur);
    for (let i = 0; i < 6; i++) { out.unshift(mk); mk = previousMonthKey(mk); }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closuresMap]);
  const monthShortLabel = (mk: string) => {
    const l = new Date(Date.UTC(Number(mk.substring(0, 4)), Number(mk.substring(5, 7)) - 1, 1, 12)).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit', timeZone: 'UTC' });
    return l.charAt(0).toUpperCase() + l.slice(1);
  };
  const monthlyByChantier = useMemo(() => {
    const map = new Map<string, MonthPoint[]>();
    activeChantiers.forEach(c => map.set(c.id, monthlySeries(rawByChantier.get(c.id)?.records || [], lastClosedMonths, monthKeyOfDate)));
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChantiers, rawByChantier, lastClosedMonths, closuresMap]);

  const watchList = useMemo(() => activeChantiers
    .filter(c => c.status === 'ouvert')
    .flatMap(c => (insightsByChantier.get(c.id)?.alerts || []).map(a => ({ c, a }))),
  [activeChantiers, insightsByChantier]);

  const alertText = (a: ChantierAlert): string => {
    if (a.kind === 'inactive') {
      return a.lastDate
        ? `sans volée depuis ${a.days} jour${a.days > 1 ? 's' : ''} (dernière le ${fmtDayFr(a.lastDate)})`
        : `aucune volée depuis l'ouverture (${a.days} jour${a.days > 1 ? 's' : ''})`;
    }
    if (a.kind === 'failed') return `${a.count} volées ratées en ${a.windowDays} jours`;
    return `rendement ${barLabelOf(a.bar)} en baisse 3 semaines de suite : ${a.weeks.map(w => toFixedFr(w.avg, 2)).join(' → ')} m/volée`;
  };

  // Classification forage/minage : la règle vit dans src/lib/yieldClassification.ts (source unique pour toute la plateforme).
  // Ici on garde seulement l'adaptation vers les 3 couleurs utilisées par cette page (vert / orange / rouge).
  // Barre sans seuil (cheminée sans seuil réglé) ou inconnue : pas de classement (null), jamais une couleur inventée.
  const classifyVolee = (realMeterage: number, barType: BarType | null): 'green' | 'orange' | 'red' | null => {
    const level = barType ? classifyYieldOrNull(realMeterage, barType) : null;
    if (!level) return null;
    return level === 'performant' ? 'green' : level === 'faible' ? 'red' : 'orange';
  };

  // Couleur de texte d'une moyenne, selon les seuils de SA barre (1.8m et 2.4m ne sont jamais mélangées)
  const yieldColorClass = (avg: number, bar: '1.8m' | '2.4m') => {
    const level = classifyYield(avg, bar);
    return level === 'performant' ? 'text-[#2E7A4C]' : level === 'faible' ? 'text-[#A44F2E]' : 'text-[#B45309]';
  };

  // Série pour la future courbe annuelle/journalière : un seul passage sur activeProductionDocs,
  // restreint aux chantiers du site actif (garde anti-fuite inter-site).
  const buildMeterageSeries = (granularity: 'month' | 'day', periodKey: string): MeterageSeriesPoint[] => {
    // Même source que le reste de la page (rawByChantier) : identifiant, puis nom pour les anciennes lignes.
    type Bucket = { meterage: number; rounds: number; m18: number; r18: number; m24: number; r24: number };
    const buckets: Record<string, Bucket> = {};
    rawByChantier.forEach(raw => {
      raw.records.forEach(r => {
        // Filtre de type : les volées et rendements ne comptent que les lignes du type regardé
        if (activity !== 'all' && r.advanceType !== activity) return;
        const bucketKey = granularity === 'month' ? monthKeyOfDate(r.date) : r.date.substring(0, 10);
        if (granularity === 'month' ? !bucketKey.startsWith(periodKey) : !isDateInMonthPeriod(r.date, periodKey, closuresMap)) return;
        const b = (buckets[bucketKey] ||= { meterage: 0, rounds: 0, m18: 0, r18: 0, m24: 0, r24: 0 });
        b.meterage += r.realMeterage;
        b.rounds += r.realRounds;
        if (countsInYieldAverage(r.realMeterage, r.realRounds, r.isRatee)) {
          if (r.barType === '2.4m') { b.m24 += r.realMeterage; b.r24 += r.realRounds; }
          else if (r.barType === '1.8m') { b.m18 += r.realMeterage; b.r18 += r.realRounds; }
        }
      });
    });

    // Un point à venir n'a pas de valeur (null) : la courbe s'arrête à aujourd'hui au lieu de tomber à 0.
    const today = serverTodayStr();
    const currentMonth = monthKeyOfDate(today);
    // Mètres réalisés et prévus du type regardé (Tout = minage + sondage T28), même lecture que la plaque
    const keyOf = (d: string): string | null => granularity === 'month'
      ? (monthKeyOfDate(d).startsWith(periodKey) ? monthKeyOfDate(d) : null)
      : (isDateInMonthPeriod(d, periodKey, closuresMap) ? d.substring(0, 10) : null);
    const realByKey = new Map<string, number>();
    const planByKey = new Map<string, number>();
    activityLines.real.forEach(l => {
      if (activity !== 'all' && l.kind !== activity) return;
      const k = keyOf(l.date); if (k) realByKey.set(k, (realByKey.get(k) || 0) + l.meters);
    });
    activityLines.plan.forEach(l => {
      if (activity !== 'all' && l.kind !== activity) return;
      const k = keyOf(l.date); if (k) planByKey.set(k, (planByKey.get(k) || 0) + l.meters);
    });
    const point = (key: string, label: string, isFuture: boolean, _planned: number): MeterageSeriesPoint => {
      const b = buckets[key] || { meterage: 0, rounds: 0, m18: 0, r18: 0, m24: 0, r24: 0 };
      const planned = planByKey.get(key) || 0;
      return {
        key,
        label,
        meterage: isFuture ? null : Number((realByKey.get(key) || 0).toFixed(1)),
        rounds: b.rounds,
        planned: Number(planned.toFixed(1)),
        meterage18: Number(b.m18.toFixed(2)),
        rounds18: b.r18,
        meterage24: Number(b.m24.toFixed(2)),
        rounds24: b.r24
      };
    };

    if (granularity === 'month') {
      return Array.from({ length: 12 }, (_, i) => {
        const key = `${periodKey}-${String(i + 1).padStart(2, '0')}`;
        const label = new Date(Date.UTC(Number(periodKey), i, 1, 12)).toLocaleDateString('fr-FR', { month: 'short', timeZone: 'UTC' });
        // Le mois en cours (non clôturé) est marqué d'un astérisque : sa baisse n'est pas un recul, il n'est pas fini
        const nice = label.charAt(0).toUpperCase() + label.slice(1);
        return point(key, key === currentMonth ? `${nice}*` : nice, key > currentMonth, plannedSite.byMonth.get(key) || 0);
      });
    }

    // Mode mensuel : TOUS les jours de la PÉRIODE du mois (Règle B : de la clôture précédente à la veille de la clôture).
    const period = getMonthPeriod(periodKey, closuresMap);
    const days: string[] = [];
    {
      const cur = new Date(period.start + 'T12:00:00Z');
      const endD = new Date(period.end + 'T12:00:00Z');
      while (cur <= endD && days.length < 62) {
        days.push(cur.toISOString().substring(0, 10));
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    }
    return days.map(key => point(key, key.substring(8, 10), key > today, plannedSite.byDate.get(key) || 0));
  };

  // Années disponibles pour la future navigation de la courbe (dérivées des vrais mois avec données)
  const availableYears = useMemo(() => {
    const years = new Set<string>();
    availableMonths.forEach(m => years.add(m.substring(0, 4)));
    years.add(serverTodayStr().substring(0, 4));
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [availableMonths]);

  // Operational health indicator helper for chantiers
  const getChantierHealth = (c: Chantier, stats: any) => {
    if (c.status !== 'ouvert') {
      return {
        level: 'closed' as const,
        label: 'Clôturé',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-300',
        dotColor: 'bg-slate-400'
      };
    }
    // Cumul réel de toutes les périodes (jamais le champ manuel, jamais le seul mois sélectionné)
    const currentMeterage = getChantierVoleeData(c.id, c.plannedTotalMeterage).stats.totalMeterage || 0;
    const progress = c.plannedTotalMeterage > 0 ? (currentMeterage / c.plannedTotalMeterage) * 100 : 0;
    if (progress >= 100) {
      return {
        level: 'completed' as const,
        label: 'Objectif atteint',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-300',
        dotColor: 'bg-emerald-500'
      };
    }
    if (stats.failedRounds > 0) {
      return {
        level: 'critical' as const,
        label: `${stats.failedRounds} volée${stats.failedRounds > 1 ? 's' : ''} ratée${stats.failedRounds > 1 ? 's' : ''}`,
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-300',
        dotColor: 'bg-rose-500'
      };
    }
    if (!stats.totalRounds) {
      return {
        level: 'idle' as const,
        label: 'Aucune volée',
        badgeClass: 'bg-slate-50 text-slate-500 border-slate-200',
        dotColor: 'bg-slate-300'
      };
    }
    const healthAvg18 = avgPerRound(stats.meterage18m || 0, stats.rounds18m || 0);
    const healthAvg24 = avgPerRound(stats.meterage24m || 0, stats.rounds24m || 0);
    const isSlowCadence =
      (healthAvg18 !== null && classifyYield(healthAvg18, '1.8m') === 'faible') ||
      (healthAvg24 !== null && classifyYield(healthAvg24, '2.4m') === 'faible');
    if (isSlowCadence) {
      return {
        level: 'warning' as const,
        label: 'Cadence lente',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-300',
        dotColor: 'bg-amber-500'
      };
    }
    return {
      level: 'optimal' as const,
      label: 'Cadence normale',
      badgeClass: 'bg-sky-50 text-sky-700 border-sky-300',
      dotColor: 'bg-sky-500'
    };
  };

  // Global Sector Leaderboards and Summaries for the selected period
  const sectorSummaries = useMemo(() => {
    // Mêmes secteurs, mêmes libellés et mêmes couleurs que le tableau et le donut (SECTOR_CONFIG)
    const sectors = SECTOR_CONFIG.map(cfg => ({ key: cfg.id, label: cfg.label, color: cfg.color, filter: (c: Chantier) => cfg.matches(c.sector) }));

    const results = sectors.map(sec => {
      const secChantiers = activeChantiers.filter(sec.filter);
      const totalPlanned = secChantiers.reduce((acc, c) => acc + (Number(c.plannedTotalMeterage) || 0), 0);
      
      let totalMeterage = 0;
      let totalRounds = 0;
      let rounds18m = 0;
      let rounds24m = 0;
      let meterage18m = 0;
      let meterage24m = 0;
      const byBar: BarTotalsMap = {};
      const byType: TypeTotals = {};
      let failedRounds = 0;
      let prevMonthMeterage = 0;
      let totalAnfo = 0;
      let totalTovex = 0;
      let totalAmorces = 0;
      let totalVolume = 0;
      let totalGodets = 0;
      let plannedMeterageMonth = 0;

      secChantiers.forEach(c => {
        const currentStats = getChantierMonthBreakdown(c.id, selectedMonth);
        totalMeterage += currentStats.totalMeterage;
        totalRounds += currentStats.totalRounds;
        rounds18m += currentStats.rounds18m;
        rounds24m += currentStats.rounds24m;
        meterage18m += currentStats.meterage18m;
        meterage24m += currentStats.meterage24m;
        mergeBarsInto(byBar, currentStats.byBar);
        mergeTypesInto(byType, currentStats.byType);
        failedRounds += currentStats.failedRounds;
        totalAnfo += currentStats.totalAnfo;
        totalTovex += currentStats.totalTovex;
        totalAmorces += currentStats.totalAmorces;
        totalVolume += currentStats.totalVolume;
        totalGodets += currentStats.totalGodets;
        plannedMeterageMonth += currentStats.plannedMeterage;

        if (previousMonth) {
          const prevStats = getChantierMonthBreakdown(c.id, previousMonth);
          prevMonthMeterage += prevStats.totalMeterage;
        }
      });

      const totalTirs = totalRounds + failedRounds;
      const successRate: number | null = totalTirs > 0 ? Math.round((totalRounds / totalTirs) * 100) : null;
      const effectiveSecPlanned = selectedMonth === 'all' ? totalPlanned : plannedMeterageMonth;
      // Pourcentage réel, jamais plafonné : un dépassement d'objectif doit se voir
      const progressPercent = effectiveSecPlanned > 0 ? Math.round((totalMeterage / effectiveSecPlanned) * 100) : 0;
      const anfoPerMeter = totalMeterage > 0 ? Number((totalAnfo / totalMeterage).toFixed(1)) : 0;
      
      // Month-over-month delta
      const deltaMeterage = previousMonth ? Number((totalMeterage - prevMonthMeterage).toFixed(1)) : 0;
      const deltaPercent = (previousMonth && prevMonthMeterage > 0) 
        ? Math.round(((totalMeterage - prevMonthMeterage) / prevMonthMeterage) * 100) 
        : 0;

      return {
        ...sec,
        chantiersCount: secChantiers.length,
        activeChantiersCount: secChantiers.filter(c => c.status === 'ouvert').length,
        totalPlanned,
        effectivePlanned: Number(effectiveSecPlanned.toFixed(1)),
        totalMeterage: round6(totalMeterage),
        plannedMeterageMonth: Number(plannedMeterageMonth.toFixed(1)),
        prevMonthMeterage: round6(prevMonthMeterage),
        deltaMeterage,
        deltaPercent,
        progressPercent,
        totalRounds,
        rounds18m,
        rounds24m,
        byBar,
        byType,
        failedRounds,
        totalTirs,
        successRate,
        meterage18m: Number(meterage18m.toFixed(2)),
        meterage24m: Number(meterage24m.toFixed(2)),
        totalAnfo: Number(totalAnfo.toFixed(1)),
        totalTovex,
        totalAmorces,
        anfoPerMeter,
        totalVolume: Number(totalVolume.toFixed(1)),
        totalGodets
      };
    });

    // Rank sectors by totalMeterage (descending)
    return results.sort((a, b) => b.totalMeterage - a.totalMeterage);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChantiers, selectedMonth, previousMonth, breakdownCache]);

  // Overall Site Metrics across all sectors for the active time period
  const siteMetrics = useMemo(() => {
    let totalPlanned = 0;
    let totalMeterage = 0;
    let plannedMeterageMonth = 0;
    let prevTotalMeterage = 0;
    let rounds18m = 0;
    let rounds24m = 0;
    let meterage18m = 0;
    let meterage24m = 0;
    let totalRounds = 0;
    const byBar: BarTotalsMap = {};
    const byType: TypeTotals = {};
    let failedRounds = 0;
    let totalAnfo = 0;
    let totalTovex = 0;
    let totalAmorces = 0;
    let totalVolume = 0;
    let totalGodets = 0;

    activeChantiers.forEach(c => {
      totalPlanned += Number(c.plannedTotalMeterage) || 0;
      const stats = getChantierMonthBreakdown(c.id, selectedMonth);
      totalMeterage += stats.totalMeterage;
      plannedMeterageMonth += stats.plannedMeterage;
      rounds18m += stats.rounds18m;
      rounds24m += stats.rounds24m;
      meterage18m += stats.meterage18m;
      meterage24m += stats.meterage24m;
      totalRounds += stats.totalRounds;
      mergeBarsInto(byBar, stats.byBar);
      mergeTypesInto(byType, stats.byType);
      failedRounds += stats.failedRounds;
      totalAnfo += stats.totalAnfo;
      totalTovex += stats.totalTovex;
      totalAmorces += stats.totalAmorces;
      totalVolume += stats.totalVolume;
      totalGodets += stats.totalGodets;

      if (previousMonth) {
        const prevStats = getChantierMonthBreakdown(c.id, previousMonth);
        prevTotalMeterage += prevStats.totalMeterage;
      }
    });

    const totalTirs = totalRounds + failedRounds;
    const successRate: number | null = totalTirs > 0 ? Math.round((totalRounds / totalTirs) * 100) : null;
    const effectivePlanned = selectedMonth === 'all' ? totalPlanned : plannedMeterageMonth;
    // Pourcentage réel, jamais plafonné à 100 %
    const progressPercent = effectivePlanned > 0 ? Math.round((totalMeterage / effectivePlanned) * 100) : 0;
    const anfoPerMeter = totalMeterage > 0 ? Number((totalAnfo / totalMeterage).toFixed(1)) : 0;
    const deltaMeterage = previousMonth ? Number((totalMeterage - prevTotalMeterage).toFixed(1)) : 0;
    const deltaPercent = (previousMonth && prevTotalMeterage > 0)
      ? Math.round(((totalMeterage - prevTotalMeterage) / prevTotalMeterage) * 100)
      : 0;

    const leaderSector = sectorSummaries.length > 0 ? sectorSummaries[0] : null;

    return {
      totalPlanned,
      effectivePlanned: Number(effectivePlanned.toFixed(1)),
      totalMeterage: round6(totalMeterage),
      plannedMeterageMonth: Number(plannedMeterageMonth.toFixed(1)),
      prevTotalMeterage: round6(prevTotalMeterage),
      deltaMeterage,
      deltaPercent,
      progressPercent,
      rounds18m,
      rounds24m,
      byBar,
      byType,
      totalRounds,
      failedRounds,
      totalTirs,
      successRate,
      meterage18m: Number(meterage18m.toFixed(2)),
      meterage24m: Number(meterage24m.toFixed(2)),
      totalAnfo: Number(totalAnfo.toFixed(1)),
      totalTovex,
      totalAmorces,
      totalVolume: Number(totalVolume.toFixed(1)),
      totalGodets,
      anfoPerMeter,
      leaderSector
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChantiers, selectedMonth, previousMonth, sectorSummaries, breakdownCache]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Stored as base64 inside the chantier document; a Firestore doc is capped at ~1 MB total and
      // base64 inflates size by ~37%, so keep the source file under 700 KB to avoid a failed save.
      if (file.size > 700 * 1024) {
        showToast("Croquis trop lourd. Limite : 700 Ko (pour tenir dans un enregistrement Firestore). Compressez l'image.", "error");
        return;
      }
      
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormData(prev => ({ ...prev, croquisUrl: reader.result as string }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    
    if (!formData.name.trim()) {
      showToast("Le nom du chantier est requis.", "error");
      return;
    }
    // Objectif facultatif : vide accepté (jamais bloquant)
    if (Number(formData.plannedTotalMeterage) < 0) {
      showToast("L'objectif de métrage ne peut pas être négatif.", "error");
      return;
    }
    const createTypeErr = chantierTypeError(formData);
    if (createTypeErr) { showToast(createTypeErr, "error"); return; }

    const createName = formData.name.toUpperCase().trim();
    // Seul un chantier OUVERT du même nom bloque : un chantier fermé/clôturé ne bloque jamais la réutilisation du nom.
    if (chantiers.some(c => c.status === 'ouvert' && (c.name || '').toUpperCase().trim() === createName)) {
      showToast(`Un chantier « ${createName} » est déjà ouvert. Clôturez-le d'abord pour en ouvrir un nouveau du même nom.`, "error");
      return;
    }
    if (!formData.startDate) {
      showToast("La date de début des travaux est requise.", "error");
      return;
    }
    if (formData.startDate > serverTodayStr()) {
      showToast("La date de début ne peut pas être dans le futur.", "error");
      return;
    }

    setLoading(true);
    try {
      const newChantierRef = doc(collection(db, 'chantiers'));
      // Action et trace : un seul lot (tout ou rien).
      await commitWithAudit([{ type: 'set', ref: newChantierRef, data: {
        name: createName,
        sector: formData.sector,
        siteId: activeSiteId,
        section: formData.section,
        ...(formData.section === 9 || formData.section === 12 ? { galleryType: `${formData.section}m2` } : {}),
        advanceTypes: formData.annexOnly ? [] : ADVANCE_TYPES.filter(t => formData.advanceTypes.includes(t)),
        plannedTotalMeterage: Number(formData.plannedTotalMeterage) > 0 ? Number(formData.plannedTotalMeterage) : null,
        ...(Number(formData.durationMonths) > 0 ? { durationMonths: Number(formData.durationMonths) } : {}),
        currentMeterage: 0,
        status: 'ouvert',
        startDate: formData.startDate,
        croquisUrl: formData.croquisUrl,
        createdAt: serverIso()
      } }], auditActor(), 'CREATION_CHANTIER', `Chantier « ${createName} » créé (${formData.sector}, ${sectionLabelTxt(formData.section)}, ${formData.annexOnly ? 'travaux annexes seulement' : formData.advanceTypes.join(', ')}).`);
      
      // Reset form & states
      setFormData({ 
        name: '', 
        sector: 'Imiter Est',
        section: 12,
        advanceTypes: ['Avancement'],
        annexOnly: false,
        plannedTotalMeterage: 0, 
        durationMonths: 0,
        startDate: serverTodayStr(),
        croquisUrl: '' 
      });
      setShowAdd(false);
      showToast("Le nouveau chantier a été enregistré et ouvert avec succès !", "success");
    } catch (err: any) {
      console.error("Create chantier error:", err);
      showToast(`Erreur lors de l'enregistrement : ${err?.message || err}`, "error");
      handleFirestoreError(err, OperationType.CREATE, 'chantiers');
    } finally {
      setLoading(false);
    }
  };

  // Clic sur le statut : fermé → réouverture directe (si aucun chantier ouvert du même nom) ; ouvert → fenêtre de clôture (choix de la date).
  const toggleStatus = async (id: string, currentStatus: string) => {
    if (!canManage) return;
    const target = chantiers.find(c => c.id === id);
    if (!target) return;
    if (currentStatus === 'ouvert') {
      setCloseDate(serverTodayStr());
      setClosingChantier(target);
      return;
    }
    // Réouverture : un seul chantier ouvert par nom
    const nm = (target.name || '').toUpperCase().trim();
    if (chantiers.some(c => c.id !== id && c.status === 'ouvert' && (c.name || '').toUpperCase().trim() === nm)) {
      showToast(`Réouverture impossible : un chantier « ${target.name} » est déjà ouvert. Pour un nouveau cycle, créez un nouveau chantier.`, "error");
      return;
    }
    try {
      // Réouverture et trace : un seul lot (tout ou rien).
      await commitWithAudit([{ type: 'update', ref: doc(db, 'chantiers', id), data: { status: 'ouvert', closedAt: null } }], auditActor(), 'REOUVERTURE_CHANTIER', `Chantier « ${target.name} » rouvert.`);
      showToast('Chantier réouvert.', 'success');
    } catch (err: any) {
      console.error(err);
      showToast("Erreur lors de la réouverture du chantier.", "error");
      handleFirestoreError(err, OperationType.UPDATE, `chantiers/${id}`);
    }
  };

  // Ouvre la fenêtre de clôture avec une date proposée (modifiable), bornée entre le début des travaux et aujourd'hui
  const openClose = (c: Chantier, proposed: string) => {
    if (!canManage) return;
    const today = serverTodayStr();
    const start = chantierStartDate(c);
    let d = proposed > today ? today : proposed;
    if (start && d < start) d = start;
    setCloseDate(d);
    setClosingChantier(c);
  };

  const confirmClose = async () => {
    if (!closingChantier || !canManage) return;
    const today = serverTodayStr();
    const start = chantierStartDate(closingChantier);
    if (!closeDate) { showToast("Choisissez la date de clôture.", "error"); return; }
    if (closeDate > today) { showToast("La date de clôture ne peut pas être dans le futur.", "error"); return; }
    if (start && closeDate < start) { showToast("La date de clôture ne peut pas précéder la date de début des travaux.", "error"); return; }
    try {
      // Clôture et trace : un seul lot (tout ou rien).
      await commitWithAudit([{ type: 'update', ref: doc(db, 'chantiers', closingChantier.id), data: {
        status: 'fermé',
        // Midi UTC : la date choisie reste la même quel que soit le fuseau d'affichage
        closedAt: `${closeDate}T12:00:00.000Z`
      } }], auditActor(), 'CLOTURE_CHANTIER', `Chantier « ${closingChantier.name} » clôturé au ${closeDate}.`);
      setClosingChantier(null);
      showToast('Chantier clôturé.', 'success');
    } catch (err: any) {
      console.error(err);
      showToast("Erreur lors de la clôture du chantier.", "error");
      handleFirestoreError(err, OperationType.UPDATE, `chantiers/${closingChantier.id}`);
    }
  };

  // Does any production record or failed blast reference this chantier (by id or name)?
  // Deleting a chantier that has linked data would leave orphan documents (lost traceability).
  const chantierHasLinkedData = (id: string, name?: string): boolean => {
    // Le nom ne compte que s'il est unique : avec des chantiers de même nom (anciens cycles), seul l'identifiant fait foi.
    const nameShared = chantiers.some(c => c.id !== id && (c.name || '').toUpperCase().trim() === (name || '').toUpperCase().trim());
    const nameNorm = nameShared ? '' : (name || '').toUpperCase().trim();
    const matchesChantier = (val: any, altName?: any) =>
      val === id || (!!nameNorm && (String(val || '').toUpperCase().trim() === nameNorm || String(altName || '').toUpperCase().trim() === nameNorm));

    const inProduction = allProductionDocs.some(prodDoc => {
      const postes = prodDoc.postes || {};
      return ['poste1', 'poste2', 'poste3'].some(pk => {
        const rows = postes[pk]?.minage || [];
        return rows.some((row: any) => {
          const reel = row.reel || row; const plan = row.plan || {};
          return matchesChantier(row.chantierId || reel.chantierId || plan.chantierId, row.chantierName || reel.chantierName);
        });
      });
    });
    if (inProduction) return true;

    // Le déblayage référence aussi le chantier : le supprimer laisserait des lignes orphelines.
    const inDeblayage = allProductionDocs.some(prodDoc => {
      const postes = prodDoc.postes || {};
      return ['poste1', 'poste2', 'poste3'].some(pk => {
        const rows = postes[pk]?.deblayage || [];
        return rows.some((row: any) => {
          const r = row.reel || row; const plan = row.plan || {};
          return matchesChantier(row.chantierId || r.chantierId || plan.chantierId, row.chantierName || r.chantierName);
        });
      });
    });
    if (inDeblayage) return true;

    // Boulonnage / Soutènement (registres) et fiches de Planification : un chantier qui y figure ne doit pas disparaître
    // (sinon les fiches liées afficheraient « Chantier supprimé »).
    const rowRefersChantier = (row: any) => {
      const r = row?.reel || row || {}; const plan = row?.plan || {};
      return matchesChantier(row?.chantierId || r.chantierId || plan.chantierId, row?.chantierName || r.chantierName);
    };
    const inBoulonnage = allProductionDocs.some(prodDoc =>
      ['poste1', 'poste2', 'poste3'].some(pk => (prodDoc.postes?.[pk]?.boulonnage || []).some(rowRefersChantier))
    );
    if (inBoulonnage) return true;
    const inPlanning = allPlanningSheets.some(sheet =>
      ['poste1', 'poste2', 'poste3'].some(pk =>
        ['minage', 'deblayage', 'boulonnage'].some(kind => (sheet.postes?.[pk]?.[kind] || []).some(rowRefersChantier))
      )
    );
    if (inPlanning) return true;

    return failedBlasts.some(fb => matchesChantier(fb.chantierId, (fb as any).chantierName));
  };

  const deleteChantier = async (id: string) => {
    if (!canManage) return;
    const target = chantiers.find(c => c.id === id);

    // Protect traceability: block hard delete when production / failed blasts reference this chantier.
    if (chantierHasLinkedData(id, target?.name)) {
      showToast(
        "Suppression impossible : ce chantier a des données liées (production, boulonnage, planification ou volées ratées). Fermez-le plutôt (bouton Clôturer) pour préserver l'historique.",
        "error"
      );
      return;
    }

    if (await confirmDialog({ title: 'Supprimer ce chantier ?', message: `Le chantier « ${target?.name || id} » sera supprimé définitivement de la plateforme.\n\nL'opération sera tracée dans le journal d'audit.`, tone: 'danger', confirmLabel: 'Supprimer définitivement' })) {
      try {
        // Suppression et trace (avec la copie du chantier) : un seul lot (tout ou rien).
        await commitWithAudit([{ type: 'delete', ref: doc(db, 'chantiers', id) }], auditActor(), 'SUPPRESSION_CHANTIER', `Chantier « ${target?.name || id} » supprimé définitivement.`, { targetId: id, deletedSnapshot: target ? JSON.parse(JSON.stringify(target)) : null });
        showToast("Le chantier a été définitivement supprimé.", 'success');
      } catch (err: any) {
        console.error(err);
        showToast("Erreur lors de la suppression.", "error");
        handleFirestoreError(err, OperationType.DELETE, `chantiers/${id}`);
      }
    }
  };

  // Custom hierarchical sorting strategy requested by user:
  // 1. Bure Imiter Est (Bure / N340)
  // 2. Imiter Est
  // 3. Imiter 2
  // 4. Imiter 1
  const getSectorWeight = (sectorStr: string, nameStr: string): number => {
    const s = (sectorStr || '').toLowerCase().trim();
    const n = (nameStr || '').toLowerCase().trim();
    
    if (s.includes('bure') || s.includes('n340') || n.includes('bure')) {
      return 1;
    }
    if (s.includes('est') || n.includes('est')) {
      return 2;
    }
    if (s.includes('2') || s.includes('ii')) {
      return 3;
    }
    if (s.includes('1') || s.includes('i')) {
      return 4;
    }
    return 5;
  };

  const sortedChantiers = [...activeChantiers].sort((a, b) => {
    const wA = getSectorWeight(a.sector, a.name);
    const wB = getSectorWeight(b.sector, b.name);
    
    if (wA !== wB) {
      return wA - wB;
    }
    // Secondary sort: alphabetically by name for consistency
    return a.name.localeCompare(b.name);
  });

  const filteredChantiers = sortedChantiers.filter(c => {
    // Search by name or sector
    const matchesSearch = c.name.toLowerCase().includes(deferredSearchQuery.toLowerCase()) || 
                          c.sector.toLowerCase().includes(deferredSearchQuery.toLowerCase());
    
    // Filter by status (ouvert/fermé/all)
    // Tout statut autre que « ouvert » est un chantier fermé (anciennes saisies sans accent comprises)
    const matchesStatus = statusFilter === 'all' || (statusFilter === 'ouvert' ? c.status === 'ouvert' : c.status !== 'ouvert');
    
    // Filter by size
    const matchesSize = sizeFilter === 'all' || String(chantierSection(c)) === sizeFilter;
    const cTypes = chantierAdvanceTypes(c);
    const matchesType = typeFilter === 'all' || (typeFilter === 'annexes' ? cTypes.length === 0 : cTypes.includes(typeFilter));

    // Filter by sector — centralisé via SECTOR_CONFIG (même règle que partout ailleurs sur la page)
    const matchesSector = sectorFilter === 'all'
      ? true
      : (SECTOR_CONFIG.find(cfg => cfg.id === sectorFilter)?.matches(c.sector) ?? true);
    
    return matchesSearch && matchesStatus && matchesSize && matchesType && matchesSector;
  });

  // Slide-Over Executive Drill-Down Inspection Drawer
  // Nom d'un mineur : registre du personnel (matricule) d'abord, puis le nom saisi au registre
  const minerLabel = (r: { key: string; label: string }) =>
    r.key === '__none__' ? 'Mineur non renseigné' : (personnelNames.get(r.key) || r.label);

  // ─── Fiche chantier : cycles du même nom ───
  const cyclesOf = (c: Chantier) => {
    const nm = (c.name || '').toUpperCase().trim();
    return activeChantiers
      .filter(o => (o.name || '').toUpperCase().trim() === nm)
      .sort((a, b) => (chantierStartDate(a) + (a.createdAt || '')).localeCompare(chantierStartDate(b) + (b.createdAt || '')))
      .map(o => {
        const st = getChantierVoleeData(o.id, o.plannedTotalMeterage).stats;
        return {
          c: o,
          start: chantierStartDate(o),
          end: o.status === 'ouvert' ? null : (o.closedAt ? o.closedAt.substring(0, 10) : null),
          meters: st.totalMeterage,
          m18: st.meterage18m,
          m24: st.meterage24m,
          avg18: avgPerRound(st.meterage18m, st.rounds18m),
          avg24: avgPerRound(st.meterage24m, st.rounds24m),
          rounds18: st.rounds18m,
          byBar: st.byBar,
          rounds24: st.rounds24m
        };
      });
  };

  // Texte de la date de fin estimée (même texte dans la fiche, les cartes et la fiche PDF)
  const finishText = (f: FinishEstimate | undefined, reachedOn: string | null): { main: string; detail: string; tone: 'ok' | 'warn' | 'bad' | 'neutral' } => {
    if (!f || f.status === 'done') return { main: reachedOn ? `Objectif atteint le ${fmtDayFr(reachedOn)}` : 'Objectif atteint', detail: '', tone: 'ok' };
    if (f.status === 'no-objective') return { main: 'Objectif non renseigné', detail: 'Pas d\'estimation sans objectif.', tone: 'neutral' };
    if (f.status === 'insufficient') return { main: 'Fin estimée : pas assez de tirs récents', detail: `${f.activeDays} jour${f.activeDays > 1 ? 's' : ''} de tir sur les ${f.windowDays} derniers jours (${f.minActiveDays} nécessaires).`, tone: 'neutral' };
    const vs = f.weeksVsPlanned === null || !f.plannedEnd
      ? ''
      : f.weeksVsPlanned > 0 ? ` • ${f.weeksVsPlanned} semaine${f.weeksVsPlanned > 1 ? 's' : ''} de retard sur la fin prévue (${fmtDayFr(f.plannedEnd)})`
      : f.weeksVsPlanned < 0 ? ` • ${-f.weeksVsPlanned} semaine${f.weeksVsPlanned < -1 ? 's' : ''} d'avance sur la fin prévue (${fmtDayFr(f.plannedEnd)})`
      : ` • dans les temps (fin prévue le ${fmtDayFr(f.plannedEnd)})`;
    return {
      main: `Fin estimée vers le ${fmtDayFr(f.finish)}`,
      detail: `Au rythme des ${f.windowDays} derniers jours : ${toFixedFr(f.windowMeters, 1)} m en ${f.activeDays} jours de tir, soit ${toFixedFr(f.pacePerDay, 2)} m par jour calendaire, pour ${toFixedFr(f.remaining, 1)} m restants${vs}.`,
      tone: f.weeksVsPlanned === null ? 'neutral' : f.weeksVsPlanned > 0 ? 'bad' : 'ok'
    };
  };

  // Frise : début → (objectif atteint) → dernier registre → fin estimée / fin prévue / clôture
  const renderTimeline = (c: Chantier) => {
    const ins = insightsByChantier.get(c.id);
    const start = chantierStartDate(c);
    if (!start) return null;
    const f = ins?.finish;
    const marks: Array<{ d: string; label: string; color: string; dashed?: boolean }> = [{ d: start, label: 'Début', color: '#9C8552' }];
    if (ins?.reachedOn) marks.push({ d: ins.reachedOn, label: 'Objectif atteint', color: '#3B8F5C' });
    if (c.status !== 'ouvert' && c.closedAt) marks.push({ d: c.closedAt.substring(0, 10), label: 'Clôture', color: '#7C6A3E' });
    else marks.push({ d: refDate, label: 'Dernier registre', color: '#1B2A44' });
    if (f && f.status === 'ok') {
      marks.push({ d: f.finish, label: 'Fin estimée', color: '#B8860B' });
      if (f.plannedEnd) marks.push({ d: f.plannedEnd, label: 'Fin prévue', color: '#B3A480', dashed: true });
    }
    const min = start;
    const max = marks.reduce((m, x) => (x.d > m ? x.d : m), start);
    const span = Math.max(diffDays(max, min), 1);
    const pos = (d: string) => `${Math.min(100, Math.max(0, (diffDays(d, min) / span) * 100))}%`;
    const sorted = [...marks].sort((a, b) => a.d.localeCompare(b.d));
    return (
      <div className="relative pt-1 pb-1">
        <div className="relative h-8">
          <div className="absolute left-0 right-0 top-[13px] h-[3px] rounded-full bg-[#EFE8DC]" />
          <div className="absolute left-0 top-[13px] h-[3px] rounded-full bg-gradient-to-r from-[#b8860b] to-[#e0b83a]" style={{ width: pos(c.status !== 'ouvert' && c.closedAt ? c.closedAt.substring(0, 10) : refDate) }} />
          {sorted.map((m, i) => (
            <span
              key={`${m.label}-${i}`}
              className="absolute top-[7px] -translate-x-1/2 w-[15px] h-[15px] rounded-full border-2 bg-white"
              style={{ left: pos(m.d), borderColor: m.color, borderStyle: m.dashed ? 'dashed' : 'solid' }}
              title={`${m.label} : ${fmtDayFr(m.d)}`}
            />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 mt-1">
          {sorted.map((m, i) => (
            <div key={`l-${m.label}-${i}`} className="flex items-center gap-1.5 text-[10.5px]">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: m.color }} />
              <span className="font-bold text-[#5B4A2A]">{m.label}</span>
              <span className="text-[#7A6A48]">{fmtDayFr(m.d)}</span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // ─── Fiche PDF d'un chantier (une page, tout l'historique) ───
  const buildChantierPrintHTML = (c: Chantier) => {
    const st = getChantierVoleeData(c.id, c.plannedTotalMeterage);
    const s = st.stats;
    const ins = insightsByChantier.get(c.id);
    const obj = Number(c.plannedTotalMeterage) || 0;
    const pct = obj > 0 ? Math.round((s.totalMeterage / obj) * 100) : null;
    const ft = finishText(ins?.finish, ins?.reachedOn || null);
    const shifts = byShift(st.records);
    const miners = byMiner(st.records);
    const months = monthlyByChantier.get(c.id) || [];
    const cycles = cyclesOf(c);
    const issued = reportIssuedAt();
    const yieldTxt = (m18: number, r18: number, m24: number, r24: number, byBar?: BarTotalsMap) =>
      formatYieldByBarText({ meterage18: m18, rounds18: r18, meterage24: m24, rounds24: r24, byBar }, { withCount: false, sep: '<br>' }) || '—';
    return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Fiche chantier — ${escHtml(chantierLabel(c))}</title>
<style>
@page { size: A4 portrait; margin: 13mm; } * { box-sizing: border-box; }
body { font-family: -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #1B2A44; margin: 0; padding: 22px; font-size: 11px; line-height: 1.4; }
.h { border-bottom: 3px solid #C9962E; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; }
.eb { font-size: 9.5px; font-weight: 800; color: #9C8552; text-transform: uppercase; letter-spacing: .08em; }
h1 { font-size: 21px; margin: 2px 0 0; } .sub { color: #7C6A3E; font-weight: 600; }
.g { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px; }
.k { border: 1px solid #ECE4D3; background: #FDFBF6; border-radius: 9px; padding: 9px; }
.kt { font-size: 8.5px; font-weight: 800; color: #9C8552; text-transform: uppercase; } .kv { font-size: 17px; font-weight: 900; margin-top: 2px; } .ks { font-size: 9.5px; color: #7C6A3E; }
.box { border: 1px solid #ECE4D3; border-radius: 9px; padding: 10px; margin-bottom: 10px; page-break-inside: avoid; }
.bt { font-size: 10px; font-weight: 900; text-transform: uppercase; color: #7C6A3E; margin-bottom: 6px; }
table { width: 100%; border-collapse: collapse; } th { text-align: left; font-size: 8.5px; text-transform: uppercase; color: #9C8552; border-bottom: 1.5px solid #ECE4D3; padding: 4px 6px; } td { border-bottom: 1px solid #F1EAD6; padding: 4px 6px; }
.n { text-align: right; } .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.f { font-size: 8.5px; color: #9C8552; text-align: center; margin-top: 14px; border-top: 1px solid #ECE4D3; padding-top: 7px; }
</style></head><body>
<div class="h"><div><div class="eb">Hydromines • Fiche chantier</div><h1>${escHtml(chantierLabel(c))}</h1>
<div class="sub">${escHtml(sectorLabel(c.sector))} • ${sectionLabelTxt(chantierSection(c))} • ${escHtml(chantierPeriodText(c))} • ${c.status === 'ouvert' ? 'Ouvert' : 'Fermé'}</div></div>
<div class="sub">Émise le ${escHtml(issued)}</div></div>
<div class="g">
<div class="k"><div class="kt">Avancement</div><div class="kv">${fmtNum(s.totalMeterage)} m</div><div class="ks">${obj > 0 ? `objectif ${fmtNum(obj)} m (${pct} %)` : 'objectif non renseigné'}</div></div>
<div class="k"><div class="kt">Volées réalisées</div><div class="kv">${fmtNum(s.totalRounds)}</div><div class="ks">${barCountsText(s.byBar)}</div></div>
<div class="k"><div class="kt">Réussite des tirs</div><div class="kv">${fmtRate(s.successRate)}</div><div class="ks">${s.failedRounds} volée(s) ratée(s)</div></div>
<div class="k"><div class="kt">Rendement moyen</div><div class="kv" style="font-size:12px">${yieldTxt(s.meterage18m, s.rounds18m, s.meterage24m, s.rounds24m, s.byBar)}${typesIn(s.byType).length > 1 ? `<div class="ks">${escHtml(typeTotalsText(s.byType, ' • '))}</div>` : ''}</div></div>
</div>
<div class="box"><div class="bt">Fin du chantier</div><div><strong>${escHtml(ft.main)}</strong></div>${ft.detail ? `<div class="ks">${escHtml(ft.detail)}</div>` : ''}</div>
<div class="two">
<div class="box"><div class="bt">Métrage par poste</div><table><tr><th>Poste</th><th class="n">Métrage</th><th class="n">Volées</th></tr>
${shifts.map(r => `<tr><td>${escHtml(r.label)}</td><td class="n">${fmtNum(r.meters, 1)} m</td><td class="n">${r.rounds}</td></tr>`).join('') || '<tr><td colspan="3">—</td></tr>'}</table></div>
<div class="box"><div class="bt">Explosifs (tout l'historique)</div><table>
<tr><td>ANFO</td><td class="n">${fmtKg(s.totalAnfo)} kg</td></tr><tr><td>ANFO au mètre</td><td class="n">${s.totalMeterage > 0 ? toFixedFr(s.totalAnfo / s.totalMeterage, 1) : '—'} kg/m</td></tr>
<tr><td>TOVEX</td><td class="n">${fmtTovexKg(s.totalTovex)} kg</td></tr><tr><td>Détonateurs</td><td class="n">${fmtNum(s.totalAmorces)}</td></tr></table></div>
</div>
<div class="box"><div class="bt">Mineurs inscrits sur les lignes tirées</div><table><tr><th>Mineur</th><th class="n">Métrage</th><th class="n">Volées</th></tr>
${miners.slice(0, 12).map(r => `<tr><td>${escHtml(minerLabel(r))}${r.key !== '__none__' && personnelNames.has(r.key) ? ` <span style="color:#9C8552">(${escHtml(r.key)})</span>` : ''}</td><td class="n">${fmtNum(r.meters, 1)} m</td><td class="n">${r.rounds}</td></tr>`).join('') || '<tr><td colspan="3">—</td></tr>'}
${miners.length > 12 ? `<tr><td colspan="3">… et ${miners.length - 12} autre(s)</td></tr>` : ''}</table></div>
<div class="box"><div class="bt">6 derniers mois clôturés</div><table><tr><th>Mois</th><th class="n">Métrage</th><th class="n">Rendement</th><th class="n">ANFO au mètre</th></tr>
${months.map(p => `<tr><td>${escHtml(formatMonthLabel(p.month))}</td><td class="n">${fmtNum(p.meters, 1)} m</td><td class="n">${yieldTxt(p.meters18, p.rounds18, p.meters24, p.rounds24, p.byBar)}</td><td class="n">${p.meters > 0 ? `${toFixedFr(p.anfo / p.meters, 1)} kg/m` : '—'}</td></tr>`).join('')}</table></div>
${cycles.length > 1 ? `<div class="box"><div class="bt">Cycles du chantier « ${escHtml(c.name)} »</div><table><tr><th>Cycle</th><th>Période</th><th class="n">Métrage</th><th class="n">Rendement</th></tr>
${cycles.map((cy, i) => `<tr><td>${i + 1}${cy.c.id === c.id ? ' (cette fiche)' : ''}</td><td>${fmtDayFr(cy.start)} → ${cy.end ? fmtDayFr(cy.end) : 'en cours'}</td><td class="n">${fmtNum(cy.meters, 1)} m</td><td class="n">${yieldTxt(cy.m18, cy.rounds18, cy.m24, cy.rounds24, cy.byBar)}</td></tr>`).join('')}</table></div>` : ''}
<div class="f">Hydromines — sous-traitant SMI Imiter • Registres journaliers scellés uniquement • Fiche générée par la plateforme le ${escHtml(issued)}</div>
</body></html>`;
  };

  const renderChantierSlideOver = () => {
    if (!focusedChantier) return null;

    const fullStats = getChantierVoleeData(
      focusedChantier.id,
      focusedChantier.plannedTotalMeterage
    );
    const monthStats = getChantierMonthBreakdown(focusedChantier.id, selectedMonth);
    const activeStats = selectedMonth === 'all' ? {
      totalMeterage: fullStats.stats.totalMeterage,
      totalRounds: fullStats.stats.totalRounds,
      rounds18m: fullStats.stats.rounds18m,
      rounds24m: fullStats.stats.rounds24m,
      failedRounds: fullStats.stats.failedRounds,
      successRate: fullStats.stats.successRate,
      meterage18m: fullStats.stats.meterage18m,
      meterage24m: fullStats.stats.meterage24m,
      byBar: fullStats.stats.byBar,
      byType: fullStats.stats.byType,
      totalAnfo: fullStats.stats.totalAnfo,
      totalTovex: fullStats.stats.totalTovex,
      totalAmorces: fullStats.stats.totalAmorces,
    } : {
      totalMeterage: monthStats.totalMeterage,
      totalRounds: monthStats.totalRounds,
      rounds18m: monthStats.rounds18m,
      rounds24m: monthStats.rounds24m,
      failedRounds: monthStats.failedRounds,
      successRate: monthStats.successRate,
      meterage18m: monthStats.meterage18m,
      meterage24m: monthStats.meterage24m,
      byBar: monthStats.byBar,
      byType: monthStats.byType,
      totalAnfo: monthStats.totalAnfo,
      totalTovex: monthStats.totalTovex,
      totalAmorces: monthStats.totalAmorces,
    };

    const health = getChantierHealth(focusedChantier, activeStats);
    // Métrage réel cumulé (toutes périodes), calculé en direct depuis les volées — pas depuis
    // currentMeterage qui n'est mis à jour que manuellement. Même correction que l'onglet Gestion (Phase 9).
    const liveTotalMeterage = fullStats.stats.totalMeterage;
    // Objectif absent ou illisible → 0 (jamais « NaN ») : pas de progression ni de projection calculables.
    const focusedPlanned = Number(focusedChantier.plannedTotalMeterage) || 0;
    // Pourcentage réel, jamais plafonné : un dépassement d'objectif doit se voir
    const progress = focusedPlanned > 0
      ? Math.round((liveTotalMeterage / focusedPlanned) * 100)
      : 0;
    const remainingMeterage = Math.max(0, focusedPlanned - liveTotalMeterage);
    // Projection sur le rendement RÉEL cumulé du chantier (toutes périodes) : le reste est un reste du projet entier
    const fullDominantAvg = dominantAvgOf(fullStats.stats.byBar);
    const estRoundsLeft: number | null = fullDominantAvg !== null && fullDominantAvg > 0 ? Math.ceil(remainingMeterage / fullDominantAvg) : null;
    const anfoPerMeter = activeStats.totalMeterage > 0 ? Number((activeStats.totalAnfo / activeStats.totalMeterage).toFixed(1)) : 0;

    return (
      <div className="fixed inset-0 z-[320] overflow-hidden">
        {/* Backdrop overlay with blur */}
        <div
          onClick={() => setFocusedChantier(null)}
          className="absolute inset-0 bg-slate-900/30 backdrop-blur-sm transition-opacity"
        />

        <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
          <aside
            className="w-screen max-w-xl bg-white border-l border-slate-200 shadow-2xl flex flex-col relative z-10"
          >
            {/* Header with Clean White & Amber Executive Accent */}
            <div className="chantiers-flat-card text-slate-900 p-6 border-b-0 relative rounded-none">
              <div className="flex items-start justify-between gap-4 relative">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="chantiers-gold-band text-[#5B4A2A] text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full tracking-wider">
                      Fiche chantier
                    </span>
                    <span className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${health.badgeClass}`}>
                      <span className={`w-1.5 h-1.5 rounded-full inline-block mr-1.5 ${health.dotColor}`} />
                      {health.label}
                    </span>
                    {focusedChantier.status !== 'ouvert' && (
                      <span className="text-[10px] font-bold text-slate-400 ml-1">
                        {focusedChantier.closedAt ? `clôturé le ${fmtDayFr(focusedChantier.closedAt.substring(0, 10))}` : 'date de clôture non renseignée'}
                      </span>
                    )}
                  </div>
                  <h3 className="text-2xl font-black uppercase tracking-tight text-slate-900 flex items-center gap-2 mt-1">
                    <MapPin className="w-6 h-6 text-amber-600 shrink-0" /> {chantierLabel(focusedChantier)}
                  </h3>
                  <p className="text-xs text-[#5B4A2A] font-medium">
                    Secteur : <span className="text-[#8C6A1F] font-bold">{sectorLabel(focusedChantier.sector)}</span> • Section : <span className="text-[#2E6FA8] font-bold">{sectionLabelTxt(chantierSection(focusedChantier))}</span> • Types : <span className="text-[#2E6FA8] font-bold">{chantierAdvanceTypes(focusedChantier).length ? chantierAdvanceTypes(focusedChantier).join(', ') : 'Travaux annexes seulement'}</span>
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => printHtml(buildChantierPrintHTML(focusedChantier))}
                  className="px-3 py-2 rounded-xl bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white text-[11px] font-black uppercase tracking-wider cursor-pointer inline-flex items-center gap-1.5 shadow-sm"
                  title="Imprimer ou enregistrer la fiche du chantier en PDF (tout l'historique)"
                >
                  <Printer className="w-3.5 h-3.5" /> Fiche PDF
                </button>
                <button
                  onClick={() => setFocusedChantier(null)}
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 transition-all cursor-pointer border border-slate-200"
                  title="Fermer (Échap)"
                >
                  <X className="w-5 h-5" />
                </button>
                </div>
              </div>

              {selectedMonth !== 'all' && (
                <div className="mt-3 text-[10px] font-bold text-slate-700 bg-slate-100 px-3 py-1 rounded-lg border border-slate-200 inline-flex items-center gap-1.5">
                  <Calendar className="w-3 h-3 text-amber-600" />
                  Période filtrée : {formatMonthLabel(selectedMonth)}
                </div>
              )}
            </div>

            {/* Scrollable Content Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50/50">
              {/* Main Progress Metric Card */}
              <div className="chantiers-flat-card p-5 space-y-1">
                <div className="flex items-center justify-between relative">
                  <span className="text-[11px] font-black uppercase tracking-wider text-[#7A6A48]">Avancement cumulé (tout l'historique)</span>
                  <span className={`text-xs font-black px-2 py-0.5 rounded-md border bg-white border-[#ECE4D3] ${rateTextClass(focusedPlanned > 0 ? progress : null)}`}>
                    {focusedPlanned > 0 ? `${progress} % de l'objectif` : 'Objectif non renseigné'}
                  </span>
                </div>

                <div className="flex items-center gap-4 relative pt-1">
                  <svg viewBox="0 0 90 90" style={{ width: 78, height: 78 }} className="flex-shrink-0" role="img" aria-label={`Anneau de progression à ${progress} pourcent`}>
                    <circle cx="45" cy="45" r="38" fill="none" stroke="#F1EEE6" strokeWidth="7" />
                    <circle
                      cx="45" cy="45" r="38" fill="none" stroke="#C9962E" strokeWidth="7" strokeLinecap="round"
                      strokeDasharray="238.76"
                      strokeDashoffset={238.76 * (1 - Math.min(100, progress) / 100)}
                      transform="rotate(-90 45 45)"
                    />
                    <text x="45" y="41" textAnchor="middle" style={{ fontSize: 17, fontWeight: 700, fill: '#1B2A44' }}>{progress} %</text>
                    <text x="45" y="55" textAnchor="middle" style={{ fontSize: 8, fill: '#7A6A48' }}>objectif</text>
                  </svg>
                  <div>
                    <div className="text-2xl font-black text-[#1B2A44] font-mono">
                      {fmtNum(liveTotalMeterage, 1)} m
                      <span className="text-sm font-bold text-[#7A6A48] ml-1.5">/ {fmtNum(focusedChantier.plannedTotalMeterage)} m</span>
                    </div>
                    <div className="text-xs font-bold text-[#5B4A2A] mt-1">
                      {liveTotalMeterage > focusedPlanned && focusedPlanned > 0
                        ? <>Dépassement <span className="font-black text-[#2E7A4C] font-mono">+{toFixedFr(liveTotalMeterage - focusedPlanned, 1)} m</span></>
                        : <>Reste <span className="font-black text-[#8C6A1F] font-mono">{toFixedFr(remainingMeterage, 1)} m</span></>}
                    </div>
                  </div>
                </div>
              </div>

              {/* La galerie : ruban jour par jour + calendrier du chantier */}
              {(() => {
                const ins = insightsByChantier.get(focusedChantier.id);
                if (!ins) return null;
                const ft = finishText(ins.finish, ins.reachedOn);
                return (
                  <div className="chantiers-flat-card p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase tracking-wider text-[#7A6A48]">La galerie, jour par jour</span>
                      <span className="text-[10px] font-bold text-[#7A6A48]">{ins.ribbon.days.length} jours de tir • {ins.ribbon.stops.length} arrêt{ins.ribbon.stops.length > 1 ? 's' : ''} ≥ {alertSettings.inactiveDays} j</span>
                    </div>
                    <GalleryRibbon
                      data={ins.ribbon}
                      variant="full"
                      onDayClick={d => { setJournalFocusDate(d); setSelectedChantierForVolees(focusedChantier); }}
                    />
                    <div className="pt-3 border-t border-dashed border-[#ECE0C4] space-y-2">
                      <div>
                        <p className={`text-xs font-black ${ft.tone === 'bad' ? 'text-[#A44F2E]' : ft.tone === 'ok' ? 'text-[#2E7A4C]' : 'text-[#1B2A44]'}`}>{ft.main}</p>
                        {ft.detail && <p className="text-[10.5px] text-[#7C6A3E] mt-0.5 leading-snug">{ft.detail}</p>}
                      </div>
                      {renderTimeline(focusedChantier)}
                    </div>
                  </div>
                );
              })()}

              {/* 4 Performance Indicators Grid */}
              <div className="grid grid-cols-2 gap-3">
                {/* Volées & Longueurs */}
                <div className="chantiers-flat-card p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="text-[10px] font-black uppercase tracking-wider">Volées réalisées</span>
                    <Flame className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="text-2xl font-black text-slate-900 font-mono">
                    {fmtNum(activeStats.totalRounds)}
                  </div>
                  <div className="flex items-center gap-2 pt-1 border-t border-slate-100 text-[9.5px] font-black">
                    {barsIn(activeStats.byBar).length === 0 ? <span className="text-slate-400">—</span> : barsIn(activeStats.byBar).map(b => (
                      <span key={b} className={b === '2.4m' ? 'text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200' : b === '1.8m' ? 'text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200' : 'text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200'}>
                        {activeStats.byBar[b]!.rounds} × {barLabelOf(b)}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Qualité & Taux de Succès */}
                <div className="chantiers-flat-card p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="text-[10px] font-black uppercase tracking-wider">Réussite des tirs</span>
                    <Target className="w-4 h-4 text-emerald-500" />
                  </div>
                  <div className={`text-2xl font-black font-mono ${rateTextClass(activeStats.successRate)}`}>
                    {fmtRate(activeStats.successRate)}
                  </div>
                  <div className="pt-1 border-t border-slate-100 text-[9.5px]">
                    {activeStats.failedRounds > 0 ? (
                      <span className="text-rose-600 font-black inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        {activeStats.failedRounds} volée{activeStats.failedRounds > 1 ? 's' : ''} ratée{activeStats.failedRounds > 1 ? 's' : ''}
                      </span>
                    ) : activeStats.successRate === null ? (
                      <span className="text-slate-400 font-bold">Aucun tir sur la période</span>
                    ) : (
                      <span className="text-emerald-600 font-bold inline-flex items-center gap-1">
                        <CheckCircle className="w-3 h-3" />
                        Aucune volée ratée
                      </span>
                    )}
                  </div>
                </div>

                {/* Cadence Moyenne */}
                <div className="chantiers-flat-card p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="text-[10px] font-black uppercase tracking-wider">Rendement moyen</span>
                    <TrendingUp className="w-4 h-4 text-sky-500" />
                  </div>
                  <div className="font-mono min-w-0">
                    <YieldByBar byBar={activeStats.byBar} meterage18={activeStats.meterage18m} rounds18={activeStats.rounds18m} meterage24={activeStats.meterage24m} rounds24={activeStats.rounds24m} size="md" layout="col" className="!items-start" />
                  </div>
                  <div className="text-[9.5px] text-slate-500 pt-1 border-t border-slate-100 font-medium">
                    m/volée, par barre
                  </div>
                  {typesIn(activeStats.byType).length > 0 && (
                    <div className="text-[9.5px] text-slate-600 font-semibold space-y-0.5">
                      {typesIn(activeStats.byType).map(t => <div key={t}>{t} : {activeStats.byType[t]!.rounds} v. · {toFixedFr(activeStats.byType[t]!.meters, 1)} m</div>)}
                    </div>
                  )}
                </div>

                {/* Estimation d'Achèvement */}
                <div className="chantiers-flat-card p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="text-[10px] font-black uppercase tracking-wider">Volées restantes</span>
                    <Clock className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="text-2xl font-black text-amber-700 font-mono">
                    {remainingMeterage <= 0 ? '0' : estRoundsLeft === null ? '—' : `≈ ${fmtNum(estRoundsLeft)}`}
                  </div>
                  <div className="text-[9.5px] text-slate-500 pt-1 border-t border-slate-100 font-medium">
                    {focusedPlanned <= 0 ? 'Objectif non renseigné' : remainingMeterage <= 0 ? 'Objectif atteint' : estRoundsLeft === null ? 'Pas encore de volée pour estimer' : `Pour les ${toFixedFr(remainingMeterage, 1)} m restants`}
                  </div>
                </div>
              </div>

              {/* Explosives Consumption Card */}
              <div className="chantiers-flat-card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center font-bold shadow-xs">
                      <Zap className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-black uppercase text-slate-900 tracking-wider">Explosifs consommés</h4>
                      <p className="text-[10px] text-slate-500 font-medium">{selectedMonth === 'all' ? 'Tout l\'historique' : formatMonthLabel(selectedMonth)}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-[9px] font-black uppercase text-slate-400 block">ANFO au mètre</span>
                    <span className="text-xs font-black text-amber-800 font-mono">{fmtNum(anfoPerMeter)} kg/m</span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="bg-white/90 backdrop-blur-xs p-2.5 rounded-xl border border-amber-200/70 text-center">
                    <span className="text-[8.5px] font-black text-slate-400 uppercase block">ANFO</span>
                    <span className="text-sm font-black text-amber-800 font-mono">{fmtKg(activeStats.totalAnfo)}</span>
                    <span className="text-[9px] font-bold text-slate-400 ml-0.5">kg</span>
                  </div>
                  <div className="bg-white/90 backdrop-blur-xs p-2.5 rounded-xl border border-amber-200/70 text-center">
                    <span className="text-[8.5px] font-black text-slate-400 uppercase block">TOVEX</span>
                    <span className="text-sm font-black text-rose-700 font-mono">{fmtTovexKg(activeStats.totalTovex)}</span>
                    <span className="text-[9px] font-bold text-slate-400 ml-0.5">kg</span>
                  </div>
                  <div className="bg-white/90 backdrop-blur-xs p-2.5 rounded-xl border border-amber-200/70 text-center">
                    <span className="text-[8.5px] font-black text-slate-400 uppercase block">Détonateurs</span>
                    <span className="text-sm font-black text-slate-800 font-mono">{fmtNum(activeStats.totalAmorces)}</span>
                  </div>
                </div>
              </div>

              {/* Répartition par poste et par mineur (période affichée) */}
              {(() => {
                const recs = selectedMonth === 'all' ? fullStats.records : monthStats.records;
                const shifts = byShift(recs);
                const miners = byMiner(recs);
                const maxShift = Math.max(...shifts.map(r => r.meters), 1);
                return (
                  <div className="chantiers-flat-card p-5 space-y-4">
                    <div>
                      <span className="text-[11px] font-black uppercase tracking-wider text-[#7A6A48] block mb-2">Métrage par poste • {selectedMonth === 'all' ? 'tout l\'historique' : formatMonthLabel(selectedMonth)}</span>
                      {shifts.length === 0 ? <p className="text-[11px] text-[#7A6A48] italic">Aucun tir sur la période</p> : shifts.map(r => (
                        <div key={r.key} className="flex items-center gap-2 text-[11px] mb-1">
                          <span className="w-14 font-bold text-[#5B4A2A]">{r.label}</span>
                          <div className="flex-1 h-2 bg-[#F1EEE6] rounded-full overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-[#b8860b] to-[#e0b83a]" style={{ width: `${(r.meters / maxShift) * 100}%` }} /></div>
                          <span className="w-28 text-right font-mono text-[#1B2A44]">{fmtNum(r.meters, 1)} m <span className="text-[#7A6A48]">({r.rounds} v.)</span></span>
                        </div>
                      ))}
                    </div>
                    <div>
                      <span className="text-[11px] font-black uppercase tracking-wider text-[#7A6A48] block mb-1">Mineurs</span>
                      <p className="text-[10px] text-[#7A6A48] mb-1.5">Métrage des lignes tirées où le mineur est inscrit au registre (même lecture que le dossier RH).</p>
                      {miners.length === 0 ? <p className="text-[11px] text-[#7A6A48] italic">Aucun tir sur la période</p> : (
                        <div className="divide-y divide-[#F1EAD6]">
                          {miners.slice(0, 8).map((r, i) => (
                            <div key={r.key} className="flex items-center justify-between text-[11px] py-1">
                              <span className={`font-bold ${r.key === '__none__' ? 'text-[#7A6A48] italic' : 'text-[#3A3226]'}`}>{r.key === '__none__' ? '' : `${i + 1}. `}{minerLabel(r)}{r.key !== '__none__' && personnelNames.has(r.key) && <span className="font-normal text-[#7A6A48]"> • {r.key}</span>}</span>
                              <span className="font-mono text-[#1B2A44]">{fmtNum(r.meters, 1)} m <span className="text-[#7A6A48]">• {r.rounds} v.</span></span>
                            </div>
                          ))}
                          {miners.length > 8 && <p className="text-[10px] text-[#7A6A48] pt-1">… et {miners.length - 8} autre{miners.length - 8 > 1 ? 's' : ''} (voir la fiche PDF)</p>}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* 6 derniers mois clôturés */}
              {(() => {
                const months = monthlyByChantier.get(focusedChantier.id) || [];
                if (months.every(m => m.meters <= 0)) return null;
                const maxM = Math.max(...months.map(m => m.meters), 1);
                return (
                  <div className="chantiers-flat-card p-5">
                    <span className="text-[11px] font-black uppercase tracking-wider text-[#7A6A48] block mb-2">6 derniers mois clôturés</span>
                    <div className="space-y-1">
                      {months.map(m => {
                        const a18 = avgPerRound(m.meters18, m.rounds18);
                        const a24 = avgPerRound(m.meters24, m.rounds24);
                        return (
                          <button key={m.month} type="button" onClick={() => setSelectedMonth(m.month)} className="w-full grid grid-cols-[52px_1fr_auto] items-center gap-2 text-[11px] px-1 py-0.5 rounded hover:bg-[#FCF3E3] cursor-pointer text-left" title={`Voir ${formatMonthLabel(m.month)}`}>
                            <span className="font-bold text-[#5B4A2A]">{monthShortLabel(m.month)}</span>
                            <div className="h-2 bg-[#F1EEE6] rounded-full overflow-hidden"><div className="h-full rounded-full bg-[#C9962E]" style={{ width: `${(m.meters / maxM) * 100}%` }} /></div>
                            <span className="font-mono text-[#1B2A44] whitespace-nowrap">
                              {fmtNum(m.meters, 1)} m
                              <span className="text-[#7A6A48]">
                                {a18 !== null ? ` • 1,8 : ${toFixedFr(a18, 2)}` : ''}{a24 !== null ? ` • 2,4 : ${toFixedFr(a24, 2)}` : ''}
                                {m.meters > 0 ? ` • ${toFixedFr(m.anfo / m.meters, 1)} kg/m` : ''}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[10px] text-[#7A6A48] mt-1.5">Métrage • rendement par barre (m/volée) • ANFO au mètre. Cliquer un mois pour l'ouvrir.</p>
                  </div>
                );
              })()}

              {/* Cycles précédents du même nom */}
              {(() => {
                const cycles = cyclesOf(focusedChantier);
                if (cycles.length < 2) return null;
                const idx = cycles.findIndex(x => x.c.id === focusedChantier.id);
                const prev = idx > 0 ? cycles[idx - 1] : null;
                const me = cycles[idx];
                const cmp = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);
                const d18 = prev ? cmp(me.avg18, prev.avg18) : null;
                const d24 = prev ? cmp(me.avg24, prev.avg24) : null;
                return (
                  <div className="chantiers-flat-card p-5 space-y-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-[#7A6A48] block">Cycles du chantier « {focusedChantier.name} »</span>
                    {cycles.map((cy, i) => (
                      <button key={cy.c.id} type="button" onClick={() => setFocusedChantier(cy.c)} className={`w-full text-left rounded-xl border px-3 py-2 text-[11px] cursor-pointer ${cy.c.id === focusedChantier.id ? 'border-[#E2C675] bg-[#FFF8E1]' : 'border-[#ECE4D3] bg-white hover:bg-[#FCF3E3]'}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-[#1B2A44]">Cycle {i + 1}{cy.c.id === focusedChantier.id ? ' • cette fiche' : ''}</span>
                          <span className="font-mono text-[#1B2A44]">{fmtNum(cy.meters, 1)} m</span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#7C6A3E]">
                          <span>{fmtDayFr(cy.start)} → {cy.end ? fmtDayFr(cy.end) : 'en cours'}</span>
                          <span>{cy.avg18 !== null ? `1,8 : ${toFixedFr(cy.avg18, 2)}` : ''}{cy.avg18 !== null && cy.avg24 !== null ? ' • ' : ''}{cy.avg24 !== null ? `2,4 : ${toFixedFr(cy.avg24, 2)}` : ''}</span>
                        </div>
                      </button>
                    ))}
                    {prev && (d18 !== null || d24 !== null) && (
                      <p className="text-[10.5px] font-bold text-[#5B4A2A]">
                        Par rapport au cycle précédent :
                        {d18 !== null && <span className={d18 >= 0 ? ' text-[#2E7A4C]' : ' text-[#A44F2E]'}> barre 1,8 m {d18 >= 0 ? '+' : ''}{toFixedFr(d18, 2)} m/volée</span>}
                        {d18 !== null && d24 !== null && ' •'}
                        {d24 !== null && <span className={d24 >= 0 ? ' text-[#2E7A4C]' : ' text-[#A44F2E]'}> barre 2,4 m {d24 >= 0 ? '+' : ''}{toFixedFr(d24, 2)} m/volée</span>}
                      </p>
                    )}
                  </div>
                );
              })()}

              {/* Optional Croquis Technique */}
              {focusedChantier.croquisUrl && (
                <div className="chantiers-flat-card p-4 space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#7A6A48] block relative">
                    Croquis technique
                  </span>
                  <div className="rounded-xl overflow-hidden border border-dashed border-[#E4D5A8] max-h-48 flex items-center justify-center bg-[#FCF9F1] relative">
                    <img
                      src={focusedChantier.croquisUrl}
                      alt={`Croquis ${focusedChantier.name}`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Actions Footer */}
            <div className="p-5 bg-white border-t border-slate-200 space-y-2">
              <button
                onClick={() => {
                  setJournalFocusDate(null);
                  setSelectedChantierForVolees(focusedChantier);
                }}
                className="w-full bg-gradient-to-r from-[#C9962E] to-[#E0BC6E] hover:from-[#B9862A] hover:to-[#D0AC5E] text-white py-3 px-4 rounded-xl font-black text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-sm border border-[#B9862A] cursor-pointer"
              >
                <Flame className="w-4 h-4 text-slate-950" />
                <span>Ouvrir le journal des tirs ({fullStats.records.length} lignes)</span>
                <ArrowRight className="w-4 h-4 ml-auto text-slate-950" />
              </button>

              <p className="text-center text-[9.5px] font-bold uppercase tracking-wider text-slate-400 pt-1">
                {canManage ? 'Modification depuis l\'onglet Gestion des chantiers' : 'Consultation seule'}
              </p>
            </div>
          </aside>
        </div>
      </div>
    );
  };

  const curveSeries = useMemo(
    () => selectedMonth === 'all' ? buildMeterageSeries('month', curveYear) : buildMeterageSeries('day', selectedMonth),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedMonth, curveYear, rawByChantier, plannedSite, closuresMap, activityLines, activity]
  );
  // Objectif de la courbe annuelle : le PRÉVU de l'année dans la Planification (jamais l'objectif total des projets)
  const curvePlanned = useMemo(() => curveSeries.reduce((a, p) => a + (p.planned || 0), 0), [curveSeries]);

  // Segments du donut secteur — calcul indépendant, synchronisé sur le filtre temporel
  // Cercle par secteur : tout le métrage de la période (minage de tous types + sondage T28), comme l'Espace DT
  const sectorOfChantier = new Map(activeChantiers.map(c => [c.id, c.sector] as const));
  const sectorDonutSegments = SECTOR_CONFIG.map(cfg => {
    const inSector = (id: string) => cfg.matches(String(sectorOfChantier.get(id) || '')); // String() : le secteur vient de Firestore (type inconnu), la valeur texte est inchangée
    let meterage = 0;
    let planned = 0;
    activityLines.real.forEach(l => { if (inSector(l.chantierId) && inSelectedPeriod(l.date)) meterage += l.meters; });
    activityLines.plan.forEach(l => { if (inSector(l.chantierId) && inSelectedPeriod(l.date)) planned += l.meters; });
    return {
      id: cfg.id,
      label: cfg.label,
      color: cfg.color,
      meterage: Number(meterage.toFixed(1)),
      plannedMeterage: Number(planned.toFixed(1)),
      progressPercent: planned > 0 ? Math.round((meterage / planned) * 100) : 0
    };
  });

  // Classement performant / faible — basé sur la dernière volée réelle de chaque chantier ouvert pour la période affichée
  const chantiersWithLastVolee = sortedChantiers
    .filter(c => c.status === 'ouvert')
    .map(c => {
      const data = selectedMonth === 'all'
        ? getChantierVoleeData(c.id, c.plannedTotalMeterage)
        : getChantierMonthBreakdown(c.id, selectedMonth);
      // Dernière VRAIE volée réalisée avec des mètres (une ligne sans explosif n'est pas une volée)
      const validRecords = data.records.filter(r => countsInYieldAverage(r.realMeterage, r.realRounds, r.isRatee));
      const last = validRecords[0];
      // rendement PAR volée : une ligne de 2 volées pour 2,4 m vaut 1,2 m par volée, pas 2,4 m
      const perRound = last ? last.realMeterage / Math.max(1, Number(last.realRounds) || 1) : 0;
      const classification = last ? classifyVolee(perRound, last.barType) : null;
      return last && classification ? { chantier: c, last, classification } : null;
    })
    .filter((x): x is { chantier: Chantier; last: VoleeRecord; classification: 'green' | 'orange' | 'red' } => x !== null);

  const performantChantiers = chantiersWithLastVolee.filter(x => x.classification === 'green');
  const acceptableChantiers = chantiersWithLastVolee.filter(x => x.classification === 'orange');
  const faibleChantiers = chantiersWithLastVolee.filter(x => x.classification === 'red');

  // Écarts réalisé vs planifié par chantier, pour la période affichée
  const chantierGapList = sortedChantiers
    .filter(c => c.status === 'ouvert')
    .map(c => {
      const stats = getChantierMonthBreakdown(c.id, selectedMonth);
      // Même base que la carte : objectif du chantier (vue globale) ou prévu du mois (planning)
      const pct = stats.plannedMeterage > 0 ? Math.round((stats.totalMeterage / stats.plannedMeterage) * 100) : 0;
      const deltaPercent = pct - 100;
      return { id: c.id, name: c.name, ...stats, pct, deltaPercent };
    })
    .filter(c => c.plannedMeterage > 0)
    .sort((a, b) => a.deltaPercent - b.deltaPercent);
  const worstGapChantier = chantierGapList.length > 0 ? chantierGapList[0] : null;

  // Navigation de période : ◀ mois ▶ + bascule mois en cours / vue globale (flèches seules, le mois est affiché entre elles)
  // onBanner : sur la photo, l'état désactivé est déjà rendu par le style « verre sombre » de la bannière (pas d'opacité en plus)
  const renderMonthNav = (onBanner = false) => {
    const idx = availableMonths.indexOf(selectedMonth);
    const arrowCls = `w-9 h-9 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 ${onBanner ? '' : 'disabled:opacity-30 '}disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center justify-center shadow-2xs`;
    return (
      <div className={`flex flex-wrap items-center gap-2 ${onBanner ? 'justify-center md:justify-end' : ''}`}>
        {selectedMonth !== 'all' && (
          <button
            type="button"
            onClick={() => { if (idx >= 0 && idx < availableMonths.length - 1) setSelectedMonth(availableMonths[idx + 1]); }}
            disabled={idx >= availableMonths.length - 1}
            className={arrowCls}
            title="Mois précédent"
            aria-label="Mois précédent"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
        <div className="pb-keep flex items-center bg-white border border-[#E4D5A8] rounded-xl px-3 py-1.5 shadow-2xs">
          <select
            value={selectedMonth}
            onChange={e => setSelectedMonth(e.target.value)}
            aria-label="Période analysée"
            className="text-xs font-black text-[#1B2A44] bg-transparent outline-none cursor-pointer pr-1"
          >
            <option value="all">VUE GLOBALE</option>
            {availableMonths.map(mKey => (
              <option key={mKey} value={mKey}>{formatMonthLabel(mKey)}</option>
            ))}
          </select>
        </div>
        {selectedMonth !== 'all' && (
          <button
            type="button"
            onClick={() => { if (idx > 0) setSelectedMonth(availableMonths[idx - 1]); }}
            disabled={idx <= 0}
            className={arrowCls}
            title="Mois suivant"
            aria-label="Mois suivant"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
        {/* Bascule : mois en cours (horloge serveur) ↔ vue globale */}
        <button
          type="button"
          onClick={() => setSelectedMonth(selectedMonth === 'all' ? monthKeyOfDate(serverTodayStr()) : 'all')}
          className="px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer border bg-white hover:bg-[#FCF3E3] text-slate-700 border-slate-200"
        >
          {selectedMonth === 'all' ? 'Mois en cours' : 'Vue globale'}
        </button>
      </div>
    );
  };

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-6 md:p-8 shadow-sm space-y-8 relative">

      {/* Unified Executive Header Banner (Slim & Prestige Design) */}
      <div 
        id="chantiers-header-banner" 
        className="photo-banner p-5 md:pt-11 md:pb-7 md:pl-14 md:pr-10 rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden flex flex-col justify-between gap-5"
      >
        {/* Photo de la bannière (carrefour de galeries, plaques Safety first / Chantiers Hydromines) + voile sombre */}
        <PhotoBannerBg name="chantiers" pos="70% 40%" />

        <div className="relative z-10 w-full flex flex-col items-center justify-center text-center md:items-start md:text-left md:justify-start">
          {/* Centered Title Column: Header Title, Subtitle, Shift Tag & Active Comparison */}
          <div className="flex flex-col justify-center items-center text-center space-y-2 max-w-3xl px-1 w-full mx-auto md:items-start md:text-left md:mx-0 md:max-w-[620px] md:px-0 md:space-y-3">
            {/* Upper Decorative Gold Line */}
            <div className="subtle-glow-line w-full max-w-xl mx-auto opacity-70 md:mx-0 md:w-[230px]" />
            
            {/* Premium Gold Shimmer Title - Centered */}
            <h1 className="gold-title my-0.5 select-none text-[15px] sm:text-lg md:text-[20px] lg:text-[22px] tracking-[0.05em] whitespace-normal sm:whitespace-nowrap leading-tight text-center md:text-left md:text-[30px] md:leading-[1.05] md:whitespace-normal">
              RÉPERTOIRE<br className="hidden md:block" /> DES CHANTIERS
            </h1>

            {/* Lower Decorative Gold Line */}
            <div className="subtle-glow-line w-full max-w-xl mx-auto opacity-70 md:mx-0 md:w-[230px]" />
            
            {/* Subtitle directly on banner */}
            <p className="uppercase tracking-[0.2em] block text-[9px] md:text-[10px] font-extrabold text-slate-700 text-center md:text-left">
              HYDROMINES • Suivi des chantiers et de leur avancement
            </p>

          </div>
        </div>

        {/* Bannière de pilotage : onglets en bas à gauche ; à droite (Tableau de Bord), présentation, rapport et période */}
        <div className="relative z-10 w-full flex flex-col md:flex-row md:items-end justify-between gap-4 mt-auto">
          <div className="flex gap-1 p-1 bg-slate-100 rounded-xl w-full max-w-sm mx-auto border border-slate-200 shadow-xs md:mx-0 md:w-[400px]">
            {([['dashboard', 'Tableau de Bord', Sparkles], ['gestion', 'Gestion des Chantiers', Edit2]] as const).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex-1 px-3 py-2 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                  activeTab === id
                    ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </div>

          {activeTab === 'dashboard' && (
            <div className="flex flex-col items-center md:items-end gap-2.5">
              <div className="flex flex-wrap items-center justify-center gap-2 md:justify-end">
                <PresentationButton onClick={() => { setPresSector(null); presentation.enter(); }} />
                {/* Rapport imprimable de la période affichée */}
                <button
                  type="button"
                  onClick={() => setShowPrintModal(true)}
                  className="px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer border border-[#b8860b]/30 bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-sm inline-flex items-center gap-1.5"
                  title="Aperçu, impression et téléchargement du rapport de la période"
                >
                  <Printer className="w-3.5 h-3.5" /> Rapport
                </button>
              </div>
              {selectedMonth !== 'all' && (() => {
                const per = getMonthPeriod(selectedMonth, closuresMap);
                return (
                  <p className="text-[10px] font-bold text-slate-400 text-center md:text-right">
                    Période de clôture : du {fmtDayFr(per.start)} au {fmtDayFr(per.end)}{!per.endIsClosure ? ' (mois en cours, non clôturé)' : ''}
                  </p>
                );
              })()}
              {renderMonthNav(true)}
            </div>
          )}
        </div>
      </div>

      {/* À surveiller : une ligne repliée (compteurs par motif), la liste s'ouvre au clic */}
      {watchList.length > 0 && !presentation.on && (() => {
        const n = (k: ChantierAlert['kind']) => watchList.filter(w => w.a.kind === k).length;
        const counts = [
          { k: 'inactive' as const, label: 'sans volée récente', icon: <Clock className="w-3.5 h-3.5 text-[#B7791F]" /> },
          { k: 'failed' as const, label: 'volées ratées répétées', icon: <AlertTriangle className="w-3.5 h-3.5 text-[#A44F2E]" /> },
          { k: 'decline' as const, label: 'rendement en baisse', icon: <TrendingDown className="w-3.5 h-3.5 text-[#A44F2E]" /> }
        ].map(x => ({ ...x, count: n(x.k) })).filter(x => x.count > 0);
        return (
          <div className="rounded-2xl border border-[#F0D9CC] bg-[#FFFAF6] px-4 py-2.5">
            <button type="button" onClick={() => setWatchOpen(v => !v)} className="w-full flex flex-wrap items-center gap-x-4 gap-y-1 text-left cursor-pointer">
              <span className="text-[11px] font-black uppercase tracking-wider text-[#A0634A] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" /> À surveiller · {watchList.length} alerte{watchList.length > 1 ? 's' : ''}
              </span>
              {counts.map(x => (
                <span key={x.k} className="inline-flex items-center gap-1 text-[11px] font-bold text-[#7C6A3E]">{x.icon}{x.count} {x.label}</span>
              ))}
              <span className="ml-auto text-[10px] font-black text-[#A0634A]">{watchOpen ? 'Replier' : 'Voir la liste'}</span>
            </button>
            {watchOpen && (
              <div className="mt-2.5 pt-2.5 border-t border-[#F0D9CC]">
                <p className="text-[10px] font-bold text-[#7A6A48] mb-2">
                  Au dernier registre scellé ({fmtDayFr(refDate)}) • seuils réglables dans Administration › Paramètres opérationnels
                </p>
                <div className="flex flex-wrap gap-2">
                  {watchList.map(({ c, a }, i) => (
                    <button
                      key={`${c.id}-${a.kind}-${i}`}
                      type="button"
                      onClick={() => setFocusedChantier(c)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white border border-[#F0D9CC] hover:border-[#C1633F] text-[11px] text-[#3A3226] cursor-pointer transition-colors text-left"
                      title="Ouvrir la fiche du chantier"
                    >
                      {a.kind === 'inactive' ? <Clock className="w-3.5 h-3.5 text-[#B7791F] shrink-0" /> : a.kind === 'failed' ? <AlertTriangle className="w-3.5 h-3.5 text-[#A44F2E] shrink-0" /> : <TrendingDown className="w-3.5 h-3.5 text-[#A44F2E] shrink-0" />}
                      <strong>{chantierLabel(c)}</strong>
                      <span className="text-[#7C6A3E]">{alertText(a)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {activeTab === 'dashboard' && (
        <div className={presentation.on ? PRESENTATION_WRAPPER : 'contents'}>
          {presentation.on && (
            <PresentationBar
              title="Répertoire des chantiers"
              subtitle={`${selectedMonth === 'all' ? 'Vue globale' : formatMonthLabel(selectedMonth)} • ${presSector === null ? 'tous les secteurs' : SECTOR_CONFIG[presSector].label} • ← → secteurs`}
              onExit={presentation.exit}
            />
          )}
          {/* Période analysée : en mode normal, ces commandes sont sur la bannière ; en mode présentation (plein écran,
              bannière cachée), cette carte reste affichée pour changer de mois pendant la présentation */}
          {presentation.on && <div className="mb-6 p-4 sm:p-5 rounded-2xl bg-[#fdfcfa] border border-[#E4D5A8] shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative overflow-hidden">
            <div className="flex items-center gap-3.5 relative">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-slate-950 shadow-xs shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black text-[#8B6B23] uppercase tracking-widest">
                    Période analysée
                  </span>
                  <span className="text-[9.5px] font-mono font-black px-2 py-0.5 rounded bg-white text-[#5B4A2A] border border-[#E4D5A8] shadow-2xs">
                    {selectedMonth === 'all' ? 'VUE GLOBALE' : formatMonthLabel(selectedMonth)}
                  </span>
                </div>
                <h3 className="text-sm sm:text-base font-black text-[#1B2A44] tracking-tight mt-0.5">
                  {selectedMonth === 'all'
                    ? 'Cumul de tout l\'historique'
                    : (() => {
                      // « Mois de septembre 2026 », « Mois d'août 2026 » : minuscule et élision devant voyelle
                      const lower = formatMonthLabel(selectedMonth).toLocaleLowerCase('fr-FR');
                      return /^[aeiouéâ]/.test(lower) ? `Mois d'${lower}` : `Mois de ${lower}`;
                    })()}
                </h3>
                {selectedMonth !== 'all' && (() => {
                  const per = getMonthPeriod(selectedMonth, closuresMap);
                  return (
                    <p className="text-[10px] font-bold text-[#7A6A48] mt-0.5">
                      Période de clôture : du {fmtDayFr(per.start)} au {fmtDayFr(per.end)}{!per.endIsClosure ? ' (mois en cours, non clôturé)' : ''}
                    </p>
                  );
                })()}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {renderMonthNav()}
              {/* Rapport imprimable de la période affichée */}
              <button
                type="button"
                onClick={() => setShowPrintModal(true)}
                className="px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer border border-[#b8860b]/30 bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-sm inline-flex items-center gap-1.5"
                title="Aperçu, impression et téléchargement du rapport de la période"
              >
                <Printer className="w-3.5 h-3.5" /> Rapport
              </button>
            </div>
          </div>}

          {/* Total métrage de la période et son détail par type (même total que l'Espace DT) */}
          <ActivityTotalPlate totals={periodTotals} periodLabel={selectedMonth === 'all' ? 'tout l\'historique' : formatMonthLabel(selectedMonth)} />

          {/* Nouveau bandeau KPI (Phase 4/8) — habillage marbre/or (Phase 2/7 style) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">

            {/* KPI 1: Taux d'avancement — avancement seul (cheminée, creusement divers et sondage à part) */}
            {(() => {
              const adv = periodTotals.rows.filter(r => r.kind === 'Avancement');
              const advReal = adv.reduce((t, r) => t + r.meters, 0);
              const advPlan = adv.reduce((t, r) => t + r.planMeters, 0);
              const pct = advPlan > 0 ? Math.round((advReal / advPlan) * 100) : null;
              return (
                <KpiCard
                  label={<>Taux d'avancement {selectedMonth !== 'all' && `(${formatMonthLabel(selectedMonth)})`}</>}
                  value={pct === null ? '—' : <CountUp value={pct} decimals={0} suffix=" %" />}
                  tone={pct === null ? 'neutral' : pct >= 100 ? 'ok' : pct >= RED_BELOW_PCT ? 'warn' : 'bad'}
                  note={advPlan > 0
                    ? `Avancement : ${fmtNum(advReal)} m réalisés / ${fmtNum(advPlan)} m prévus`
                    : `Avancement : ${fmtNum(advReal)} m réalisés · aucun prévu`}
                  icon={<Target className="w-5 h-5" />}
                />
              );
            })()}

            {/* KPI 2: Moyenne par type et par barre = mètres ÷ volées réalisées (volées à 0 m comprises) */}
            {(() => {
              const rows = periodTotals.rows.filter(r => r.kind !== 'Sondage T28' && r.rounds > 0 && r.avg !== null);
              return (
                <KpiCard label="Moyenne par volée" value={rows.length === 0 ? '—' : ''} icon={<TrendingUp className="w-5 h-5" />}>
                  {rows.length > 0 && (
                    <div className="mt-1 divide-y divide-[#F0E6CF]">
                      {rows.map(r => {
                        // Les seuils de rendement concernent l'avancement : les autres types restent neutres
                        const lvl = r.kind === 'Avancement' && r.bar ? classifyYieldOrNull(r.avg as number, r.bar) : null;
                        return (
                          <div key={`${r.kind}|${r.bar}`} className="flex items-center gap-2 py-1">
                            <span className="w-1 h-4 rounded-full shrink-0" style={{ background: ACTIVITY_COLOR[r.kind] }} />
                            <span className="flex-1 min-w-0 text-[10.5px] font-bold text-[#5B4A24] leading-tight">
                              {ACTIVITY_LABEL[r.kind]}
                              <span className="block text-[9.5px] font-semibold text-[#7A6A48]">{r.rounds} vol.{r.bar ? ` · barre ${barLabelOf(r.bar)}` : ''}</span>
                            </span>
                            <span className={`text-sm font-black font-mono ${lvl === 'performant' ? 'text-[#2E7A4C]' : lvl === 'faible' ? 'text-[#A44F2E]' : lvl === 'acceptable' ? 'text-[#B45309]' : 'text-slate-700'}`}>{toFixedFr(r.avg as number, 2)}</span>
                          </div>
                        );
                      })}
                      <p className="pt-1 text-[9.5px] font-semibold text-[#7A6A48]">m/volée = mètres ÷ volées réalisées</p>
                    </div>
                  )}
                </KpiCard>
              );
            })()}

            {/* KPI 3: Volume Déblayé */}
            <KpiCard
              label="Volume déblayé"
              value={<CountUp value={siteMetrics.totalVolume} decimals={0} />}
              unit="m³"
              note={`${siteMetrics.totalGodets.toLocaleString('fr-FR')} godets`}
              icon={<Layers className="w-5 h-5" />}
            />

            {/* KPI 4: bascule Explosif au mètre <-> Taux de réussite */}
            <KpiCard
              label={kpi4Alt ? 'Réussite des tirs' : 'ANFO au mètre'}
              value={kpi4Alt
                ? (siteMetrics.successRate === null ? '—' : <CountUp value={siteMetrics.successRate} decimals={0} suffix=" %" />)
                : <CountUp value={siteMetrics.anfoPerMeter} decimals={1} />}
              unit={kpi4Alt ? undefined : 'kg/m'}
              tone={kpi4Alt && siteMetrics.successRate !== null ? (siteMetrics.successRate >= 100 ? 'ok' : siteMetrics.successRate >= RED_BELOW_PCT ? 'warn' : 'bad') : 'neutral'}
              note={kpi4Alt
                ? `${fmtNum(siteMetrics.totalRounds)} volées réussies sur ${fmtNum(siteMetrics.totalTirs)} tirs`
                : `${fmtKg(siteMetrics.totalAnfo)} kg d'ANFO sur la période`}
              icon={kpi4Alt ? <CheckCircle2 className="w-5 h-5" /> : <Flame className="w-5 h-5" />}
            >
              <button
                type="button"
                onClick={() => setKpi4Alt(!kpi4Alt)}
                className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#7A6A48] hover:text-[#7C6A3E] cursor-pointer"
                title="Changer d'indicateur"
              >
                <RefreshCw className="w-3 h-3" /> Changer d'indicateur
              </button>
            </KpiCard>

          </div>

          {/* Courbe d'avancement (Phase 5/8) — habillage marbre/or (Phase 3/7 style) */}
          <div className="chantiers-flat-card p-5 mb-8">
            <ActivityTabs value={activity} onChange={setActivity} meters={metersByFilter} />
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4 relative">
              <div>
                <h3 className="text-xs font-black text-[#5B4A2A] uppercase tracking-widest">
                  Courbe d'avancement {selectedMonth === 'all' ? `— année ${curveYear}` : `— ${formatMonthLabel(selectedMonth)}`}
                  {activity !== 'all' && <span className="text-[#9C7A2B]"> · {ACTIVITY_LABEL[activity]}</span>}
                </h3>
                <div className="flex flex-wrap items-center gap-3 mt-1 text-[10px] font-bold text-[#7A6A48]">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#C9962E]" />
                    {selectedMonth === 'all' ? 'Métrage mensuel réalisé (m)' : 'Métrage journalier réalisé (m)'}
                  </span>
                  {selectedMonth !== 'all' && curvePlanned > 0 && (
                    <span className="flex items-center gap-1.5">
                      <span className="w-3.5 h-0.5 border-t-2 border-dashed border-[#B3A480]" />
                      Prévu par jour (planning)
                    </span>
                  )}
                  {curvePlanned > 0 && (
                    <span className="flex items-center gap-1.5">
                      <span className="w-3.5 h-0.5 border-t border-dotted border-[#B3A480]" />
                      {selectedMonth === 'all'
                        ? `Cumul vs prévu de l'année (planning : ${fmtNum(curvePlanned)} m)`
                        : `Cumul vs prévu du mois (planning : ${fmtNum(curvePlanned)} m)`}
                    </span>
                  )}
                </div>
              </div>
              {selectedMonth !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedMonth('all')}
                  className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[#5B4A2A] chantiers-gold-band px-3 py-1.5 rounded-lg cursor-pointer"
                >
                  <ArrowRight className="w-3 h-3 rotate-180" />
                  Retour à l'année
                </button>
              )}
            </div>
            {activity !== 'all' && (metersByFilter[activity] || 0) === 0 && (
              <p className="mb-3 text-[11px] font-bold text-[#7A6A48]">
                {activity === 'Sondage T28' ? 'Aucun sondage' : `Aucun mètre de ${ACTIVITY_LABEL[activity].toLowerCase()}`} sur la période.
              </p>
            )}
            <div className="flex flex-col lg:flex-row gap-5 relative">
              <div className="flex-1 min-w-0">
                <ProgressCurve
                  series={curveSeries}
                  granularity={selectedMonth === 'all' ? 'month' : 'day'}
                  target={curvePlanned}
                  targetLabel={selectedMonth === 'all' ? "Cumul vs prévu de l'année" : 'Cumul vs prévu du mois'}
                  onPointClick={(point) => {
                    if (selectedMonth === 'all') {
                      setSelectedMonth(point.key);
                    }
                  }}
                />
                {selectedMonth === 'all' && curveYear === serverTodayStr().substring(0, 4) && (
                  <p className="text-[10px] font-bold text-[#7A6A48] mt-1 px-1">* Mois en cours, pas encore clôturé : son métrage n'est que partiel.</p>
                )}
              </div>
              {selectedMonth === 'all' && (
                <div className="w-full lg:w-40 flex-shrink-0">
                  <select
                    value={curveYear}
                    onChange={e => setCurveYear(e.target.value)}
                    className="w-full mb-2 px-2.5 py-1.5 text-xs font-bold border border-slate-200 rounded-lg outline-none cursor-pointer"
                  >
                    {availableYears.map(y => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                  <div className="grid grid-cols-6 lg:grid-cols-2 gap-1">
                    {Array.from({ length: 12 }, (_, i) => {
                      const mKey = `${curveYear}-${String(i + 1).padStart(2, '0')}`;
                      const label = new Date(Date.UTC(Number(curveYear), i, 1, 12)).toLocaleDateString('fr-FR', { month: 'short', timeZone: 'UTC' });
                      const isFuture = mKey > monthKeyOfDate(serverTodayStr());
                      return (
                        <button
                          type="button"
                          key={mKey}
                          disabled={isFuture}
                          onClick={() => setSelectedMonth(mKey)}
                          className="px-2 py-1.5 rounded-lg text-[11px] font-bold text-center whitespace-nowrap transition-colors cursor-pointer bg-[#FAF7F0] text-[#5B4A2A] border border-[#ECE4D3] hover:bg-[#FCF3E3] disabled:opacity-35 disabled:cursor-not-allowed"
                          title={isFuture ? 'Mois à venir' : `Voir ${formatMonthLabel(mKey)}`}
                        >
                          {label.charAt(0).toUpperCase() + label.slice(1)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

{/* 2 grandes cartes — le réalisé vs prévu est déjà porté par la plaque « Total métrage » */}
<div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">

  {/* Carte 2: Métrage par Secteur */}
  <div className="chantiers-flat-card p-5">
    <h3 className="text-xs font-black text-[#5B4A2A] uppercase tracking-widest mb-2 relative">Métrage par secteur</h3>
    <div className="relative">
      <SectorDonut segments={sectorDonutSegments} totalMeterage={periodTotals.total.meters} planLabel={selectedMonth === 'all' ? "de l'objectif" : 'du prévu'} />
    </div>
  </div>

  {/* Carte 3: État des Chantiers */}
  <div className="chantiers-flat-card p-5">
    <div className="flex items-center justify-between mb-3">
      <h3 className="text-xs font-black text-[#5B4A2A] uppercase tracking-widest relative">État des chantiers</h3>
      <span className="text-[10px] font-bold text-[#6F5F42] bg-[#F4EFE6] px-2 py-0.5 rounded-full">Dernière volée</span>
    </div>
    {(() => {
      const total = performantChantiers.length + acceptableChantiers.length + faibleChantiers.length;
      const perfPct = total > 0 ? Math.round((performantChantiers.length / total) * 100) : 0;
      const acceptPct = total > 0 ? Math.round((acceptableChantiers.length / total) * 100) : 0;
      const faiblePct = total > 0 ? Math.max(0, 100 - perfPct - acceptPct) : 0;
      return (
        <>
          {/* Ligne 1 : Performants (Vert) */}
          <div className="relative mb-2.5">
            <button
              type="button"
              onClick={() => setEtatChantiersOpen(etatChantiersOpen === 'performant' ? null : 'performant')}
              className={`w-full flex items-center justify-between p-2 rounded-xl transition-colors cursor-pointer mb-1 ${
                etatChantiersOpen === 'performant' ? 'bg-[#E7F3E7] ring-1 ring-[#3B8F5C]' : 'hover:bg-[#F1F7F1]'
              }`}
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[#3A3226]">
                <TrendingUp className="w-4 h-4 text-[#2E7A4C]" />
                Performants <span className="text-[10px] font-medium text-[#6F5F42] hidden sm:inline">(&ge;{fmtNum(YIELD_THRESHOLDS['1.8m'].performant, 2)} m / &ge;{fmtNum(YIELD_THRESHOLDS['2.4m'].performant, 2)} m)</span>
              </span>
              <span className="text-sm font-black text-[#2E7A4C] font-mono">{performantChantiers.length}</span>
            </button>
            <div className="h-1.5 bg-[#F1EEE6] rounded-full overflow-hidden mx-2">
              <div className="h-full rounded-full transition-all duration-300" style={{ width: `${perfPct}%`, background: 'linear-gradient(90deg,#3B8F5C,#6DBB8A)' }} />
            </div>
          </div>

          {/* Ligne 2 : Conformes / Acceptables (Orange / Ambre) */}
          <div className="relative mb-2.5">
            <button
              type="button"
              onClick={() => setEtatChantiersOpen(etatChantiersOpen === 'acceptable' ? null : 'acceptable')}
              className={`w-full flex items-center justify-between p-2 rounded-xl transition-colors cursor-pointer mb-1 ${
                etatChantiersOpen === 'acceptable' ? 'bg-[#FDF2E2] ring-1 ring-[#D97706]' : 'hover:bg-[#FCF3E3]'
              }`}
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[#3A3226]">
                <span className="w-2 h-2 rounded-full bg-[#D97706] ml-1 mr-1" />
                Acceptables <span className="text-[10px] font-medium text-[#6F5F42] hidden sm:inline">(&gt;{fmtNum(YIELD_THRESHOLDS['1.8m'].faible, 2)} m et &lt;{fmtNum(YIELD_THRESHOLDS['1.8m'].performant, 2)} m / &gt;{fmtNum(YIELD_THRESHOLDS['2.4m'].faible, 2)} m et &lt;{fmtNum(YIELD_THRESHOLDS['2.4m'].performant, 2)} m)</span>
              </span>
              <span className="text-sm font-black text-[#B45309] font-mono">{acceptableChantiers.length}</span>
            </button>
            <div className="h-1.5 bg-[#F1EEE6] rounded-full overflow-hidden mx-2">
              <div className="h-full rounded-full transition-all duration-300" style={{ width: `${acceptPct}%`, background: 'linear-gradient(90deg,#D97706,#F59E0B)' }} />
            </div>
          </div>

          {/* Ligne 3 : Avancement Faible (Rouge / Corail) */}
          <div className={`relative ${faibleChantiers.length > 0 ? 'chantiers-soft-pulse' : ''}`}>
            <button
              type="button"
              onClick={() => setEtatChantiersOpen(etatChantiersOpen === 'faible' ? null : 'faible')}
              className={`w-full flex items-center justify-between p-2 rounded-xl transition-colors cursor-pointer mb-1 ${
                etatChantiersOpen === 'faible' ? 'bg-[#FDECE7] ring-1 ring-[#C1633F]' : 'hover:bg-[#FBF1EC]'
              }`}
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[#3A3226]">
                <TrendingDown className="w-4 h-4 text-[#A44F2E]" />
                Avancement faible <span className="text-[10px] font-medium text-[#6F5F42] hidden sm:inline">(&le;{fmtNum(YIELD_THRESHOLDS['1.8m'].faible, 2)} m / &le;{fmtNum(YIELD_THRESHOLDS['2.4m'].faible, 2)} m)</span>
              </span>
              <span className="text-sm font-black text-[#A44F2E] font-mono">{faibleChantiers.length}</span>
            </button>
            <div className="h-1.5 bg-[#F1EEE6] rounded-full overflow-hidden mx-2">
              <div className="h-full rounded-full transition-all duration-300" style={{ width: `${faiblePct}%`, background: 'linear-gradient(90deg,#C1633F,#DE9B7C)' }} />
            </div>
          </div>
        </>
      );
    })()}

    {etatChantiersOpen && (
      <div className="mt-3 pt-3 border-t border-dashed border-[#ECE0C4] space-y-1.5 max-h-[220px] overflow-y-auto relative pr-1">
        <div className="text-[10px] font-black uppercase tracking-wider text-[#6F5F42] px-1 mb-1 flex items-center justify-between">
          <span>
            {etatChantiersOpen === 'performant' ? 'Chantiers performants' : etatChantiersOpen === 'acceptable' ? 'Chantiers acceptables' : 'Chantiers à avancement faible'}
          </span>
          <span className="font-mono">
            {etatChantiersOpen === 'performant' ? performantChantiers.length : etatChantiersOpen === 'acceptable' ? acceptableChantiers.length : faibleChantiers.length}
          </span>
        </div>
        {(
          etatChantiersOpen === 'performant'
            ? performantChantiers
            : etatChantiersOpen === 'acceptable'
            ? acceptableChantiers
            : faibleChantiers
        ).map(x => (
          <div key={x.chantier.id} className="flex items-center justify-between text-[11px] px-2 py-1.5 rounded-lg bg-[#FAF8F5] border border-[#EFE8DC]/80 hover:bg-[#F4EFE6] transition-colors">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-[#1B2A44]">{chantierLabel(x.chantier)}</span>
              <span className="text-[10px] font-semibold text-[#6F5F42] bg-[#ECE4D3] px-1.5 py-0.5 rounded">
                barre {x.last.barType ? barLabelOf(x.last.barType) : '—'} • {fmtDayFr(x.last.date)}
              </span>
            </div>
            <span className={`font-black px-2 py-0.5 rounded-md font-mono text-[11px] ${
              x.classification === 'green' ? 'bg-[#E7F3E7] text-[#2E7D4E] border border-[#C5E3CE]' :
              x.classification === 'orange' ? 'bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A]' :
              'bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA]'
            }`}>
              {toFixedFr(x.last.realMeterage, 1)} m{(Number(x.last.realRounds) || 1) > 1 ? ` (${Number(x.last.realRounds)} vol. · ${toFixedFr(x.last.realMeterage / Number(x.last.realRounds), 2)} m/vol.)` : ''}
            </span>
          </div>
        ))}
        {(
          etatChantiersOpen === 'performant'
            ? performantChantiers
            : etatChantiersOpen === 'acceptable'
            ? acceptableChantiers
            : faibleChantiers
        ).length === 0 && (
          <p className="text-[11px] text-[#7A6A48] italic px-1 py-1">Aucun chantier dans cette catégorie</p>
        )}
      </div>
    )}
  </div>

</div>

      {sortedChantiers.length === 0 ? (
        <div className="p-12 text-center text-[11px] font-black uppercase text-slate-500 tracking-widest">
          Aucun chantier enregistré pour ce site
        </div>
      ) : (
        <div className="space-y-8">
          {/* Search, Filtration & Sector Selection Bar */}
          <div className="bg-slate-50 border border-gray-100/80 rounded-2xl p-4 flex flex-col md:flex-row gap-4 items-center justify-between">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input 
                type="text"
                placeholder="Rechercher un chantier…"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-white border border-gray-200 focus:border-[#C9962E] focus:ring-1 focus:ring-[#C9962E]/30 rounded-xl pl-10 pr-4 py-2.5 text-xs font-semibold outline-none transition-all placeholder:text-slate-400 text-slate-700"
              />
              {searchQuery && (
                <button 
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
              {/* Sector Filter */}
              <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-3 py-2 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Secteur :</span>
                <select
                  value={sectorFilter}
                  onChange={e => setSectorFilter(e.target.value)}
                  className="text-xs font-bold text-slate-700 outline-none bg-transparent cursor-pointer"
                >
                  <option value="all">Tous les secteurs</option>
                  {SECTOR_CONFIG.map(cfg => <option key={cfg.id} value={cfg.id}>{cfg.label}</option>)}
                </select>
              </div>

              {/* Status Filter */}
              <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-3 py-2 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Statut :</span>
                <select
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value as any)}
                  className="text-xs font-bold text-slate-700 outline-none bg-transparent cursor-pointer"
                >
                  <option value="all">Tous</option>
                  <option value="ouvert">Ouverts</option>
                  <option value="fermé">Fermés</option>
                </select>
              </div>

              {/* Size Filter */}
              <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-3 py-2 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Section :</span>
                <select
                  value={sizeFilter}
                  onChange={e => setSizeFilter(e.target.value as any)}
                  className="text-xs font-bold text-slate-700 outline-none bg-transparent cursor-pointer"
                >
                  <option value="all">Toutes</option>
                  <option value="4">4 m²</option>
                  <option value="9">9 m²</option>
                  <option value="12">12 m²</option>
                </select>
              </div>

              {/* Filtre par type d'avancement */}
              <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-3 py-2 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Type :</span>
                <select
                  value={typeFilter}
                  onChange={e => setTypeFilter(e.target.value as any)}
                  className="text-xs font-bold text-slate-700 outline-none bg-transparent cursor-pointer"
                >
                  <option value="all">Tous</option>
                  {ADVANCE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  <option value="annexes">Travaux annexes seulement</option>
                </select>
              </div>

              {(searchQuery || statusFilter !== 'all' || sizeFilter !== 'all' || typeFilter !== 'all' || sectorFilter !== 'all') && (
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                    setSizeFilter('all');
                    setTypeFilter('all');
                    setSectorFilter('all');
                  }}
                  className="text-[10px] text-rose-500 hover:text-rose-700 font-extrabold uppercase tracking-wider py-2 px-3 rounded-xl hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  Réinitialiser
                </button>
              )}

              {/* Tri par indicateurs / mois */}
              <div className="flex items-center gap-1.5 ml-auto flex-wrap">
                <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">
                  Trier par :
                </span>
                <button
                  type="button"
                  onClick={() => setTableSortBy('meterage')}
                  className={`px-2.5 py-1 rounded-lg text-[9.5px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    tableSortBy === 'meterage'
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                  title="Trier par métrage réalisé sur la période"
                >
                  {selectedMonth === 'all' ? 'Métrage Cumulé' : 'Métrage Réalisé'}
                </button>
                <button
                  type="button"
                  onClick={() => setTableSortBy('type')}
                  className={`px-2.5 py-1 rounded-lg text-[9.5px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    tableSortBy === 'type'
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                  title="Trier par type : avancement, cheminée, creusement divers, sondage T28, puis métrage"
                >
                  Type
                </button>
                <button
                  type="button"
                  onClick={() => setTableSortBy('progress')}
                  className={`px-2.5 py-1 rounded-lg text-[9.5px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    tableSortBy === 'progress'
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                  title="Trier par pourcentage d'avancement"
                >
                  % Avancement
                </button>
                <button
                  type="button"
                  onClick={() => setTableSortBy('cadence18')}
                  className={`px-2.5 py-1 rounded-lg text-[9.5px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    tableSortBy === 'cadence18'
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                  title="Trier par cadence moyenne m/volée en barre 1,8 m"
                >
                  Cadence 1,8 m
                </button>
                <button
                  type="button"
                  onClick={() => setTableSortBy('cadence24')}
                  className={`px-2.5 py-1 rounded-lg text-[9.5px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    tableSortBy === 'cadence24'
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                  title="Trier par cadence moyenne m/volée en barre 2,4 m"
                >
                  Cadence 2,4 m
                </button>
                <button
                  type="button"
                  onClick={() => setTableSortBy('name')}
                  className={`px-2.5 py-1 rounded-lg text-[9.5px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    tableSortBy === 'name'
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                  title="Trier par identifiant de chantier"
                >
                  Identifiant
                </button>
              </div>

              <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider bg-slate-100 px-3 py-2 rounded-xl">
                {filteredChantiers.length} trouvé{filteredChantiers.length > 1 ? 's' : ''}
              </div>
            </div>
          </div>

          {/* Tableau détaillé groupé par secteur — enrichi (Phase B) */}
          {SECTOR_CONFIG.map((cfg, cfgIdx) => {
            // Mode présentation : un secteur par écran (flèches ← →)
            if (presentation.on && presSector !== null && presSector !== cfgIdx) return null;
            // Le bouton de type au-dessus de la courbe filtre aussi les lignes
            const secChantiers = filteredChantiers.filter(c => cfg.matches(c.sector)
              && (activity === 'all' || (chantierActivity.get(c.id)?.kinds.has(activity) ?? false)));
            if (secChantiers.length === 0) return null;

            // Tri intelligent et réactif des chantiers selon le filtre actif
            const sortedSecChantiers = [...secChantiers].sort((a, b) => {
              const statsA = getChantierMonthBreakdown(a.id, selectedMonth);
              const statsB = getChantierMonthBreakdown(b.id, selectedMonth);

              if (tableSortBy === 'meterage') {
                const ra = chantierActivity.get(a.id)?.real || 0, rb = chantierActivity.get(b.id)?.real || 0;
                if (rb !== ra) return rb - ra;
                return (Number(b.plannedTotalMeterage) || 0) - (Number(a.plannedTotalMeterage) || 0);
              }
              if (tableSortBy === 'type') {
                const rank = (id: string, c: Chantier) => {
                  const kinds = [...(chantierActivity.get(id)?.kinds ?? new Set(chantierAdvanceTypes(c) as ActivityKind[]))];
                  const idx = kinds.map(k => ACTIVITY_KINDS.indexOf(k)).filter(i => i >= 0);
                  return idx.length ? Math.min(...idx) : ACTIVITY_KINDS.length;
                };
                const ra = rank(a.id, a), rb = rank(b.id, b);
                if (ra !== rb) return ra - rb;
                return (chantierActivity.get(b.id)?.real || 0) - (chantierActivity.get(a.id)?.real || 0);
              }
              if (tableSortBy === 'progress') {
                const planA = selectedMonth === 'all' ? (Number(a.plannedTotalMeterage) || 0) : statsA.plannedMeterage;
                const planB = selectedMonth === 'all' ? (Number(b.plannedTotalMeterage) || 0) : statsB.plannedMeterage;
                const pctA = planA > 0 ? (statsA.totalMeterage / planA) : 0;
                const pctB = planB > 0 ? (statsB.totalMeterage / planB) : 0;
                return pctB - pctA;
              }
              if (tableSortBy === 'cadence18') {
                const avgA = avgPerRound(statsA.meterage18m, statsA.rounds18m);
                const avgB = avgPerRound(statsB.meterage18m, statsB.rounds18m);
                return (avgB ?? -1) - (avgA ?? -1);
              }
              if (tableSortBy === 'cadence24') {
                const avgA = avgPerRound(statsA.meterage24m, statsA.rounds24m);
                const avgB = avgPerRound(statsB.meterage24m, statsB.rounds24m);
                return (avgB ?? -1) - (avgA ?? -1);
              }
              return a.name.localeCompare(b.name);
            });
            // Inactif sur le mois = ni ligne de registre (minage, annexes, sondage) ni prévu sur la période
            const isIdle = (c: Chantier) => {
              if (selectedMonth === 'all') return false;
              const st = getChantierMonthBreakdown(c.id, selectedMonth);
              const ca = chantierActivity.get(c.id);
              return st.totalRounds === 0 && st.totalMeterage === 0 && st.failedRounds === 0 && !ca;
            };
            const idleChantiers = sortedSecChantiers.filter(isIdle);
            const shownChantiers = showInactive ? sortedSecChantiers : sortedSecChantiers.filter(c => !isIdle(c));

            return (
              <div key={cfg.id} className="mb-8 rounded-2xl overflow-hidden border border-[#ECE4D3] chantiers-flat-card">
                <div className="chantiers-gold-band px-4 py-2.5 flex items-center gap-2 relative">
                  <span
                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: cfg.color, boxShadow: `0 0 0 2px #fdfcfa, 0 0 0 3px ${cfg.color}` }}
                  />
                  <span className="text-[#5B4A2A] font-black text-xs uppercase tracking-widest">{cfg.label}</span>
                  <span className="text-[#7A6A48] text-[10px] font-bold ml-auto">
                    {secChantiers.length} chantier{secChantiers.length > 1 ? 's' : ''}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full bg-[#fdfcfa] text-xs relative">
                    <thead>
                      <tr className="bg-[#FCF9F1]">
                        <th className="text-left px-4 py-2 text-[#7A6A48] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">Chantier</th>
                        <th className="text-left px-2.5 py-2 text-[#7A6A48] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">Type</th>
                        <th className="text-right px-2.5 py-2 text-[#7A6A48] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">
                          {selectedMonth === 'all' ? 'Objectif' : 'Prévu mois'}
                        </th>
                        <th className="text-right px-2.5 py-2 text-[#7A6A48] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">
                          {selectedMonth === 'all' ? 'Réalisé cumulé' : 'Réalisé mois'}
                        </th>
                        <th className="text-left px-2.5 py-2 text-[#7A6A48] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap w-[13%]">
                          {selectedMonth === 'all' ? 'Galerie • % de l\'objectif' : '% du prévu'}
                        </th>
                        <th className="text-center px-2.5 py-2 text-[#7A6A48] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap" title={`Métrage par mois clôturé, de ${monthShortLabel(lastClosedMonths[0])} à ${monthShortLabel(lastClosedMonths[lastClosedMonths.length - 1])}`}>
                          6 derniers mois
                        </th>
                        <th className="text-center px-2.5 py-2 text-[#7A6A48] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap" title="Volées réalisées avec des mètres, par barre (cheminée comprise)">Volées par barre</th>
                        <th className="text-center px-2.5 py-2 text-[#7A6A48] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">Ratées</th>
                        <th className="text-center px-2.5 py-2 text-[#7A6A48] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">Succès</th>
                        <th className="text-center px-2.5 py-2 text-[#7A6A48] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap" title="Mètres par volée, chaque barre avec ses propres seuils">Cadence par barre</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shownChantiers.map((c, idx) => {
                        const stats = getChantierMonthBreakdown(c.id, selectedMonth);
                        const ca = chantierActivity.get(c.id);
                        const isMonthView = selectedMonth !== 'all';
                        // Réalisé de la ligne = minage du type regardé + sondage T28 (Tout = les deux)
                        const realValue = ca?.real || 0;
                        const sondageValue = ca?.sondage || 0;
                        const hasActivity = stats.totalRounds > 0 || stats.totalMeterage > 0 || realValue > 0 || (ca?.kinds.size ?? 0) > 0;
                        const plannedValue = isMonthView
                          ? (ca?.planned || 0)
                          : (c.plannedTotalMeterage || stats.plannedMeterage);
                        // Pourcentage réel (non plafonné) ; seule la barre graphique est limitée à sa largeur
                        // Le sondage T28 n'est jamais planifié : le % du prévu se lit sur le minage seul
                        const progressPct = plannedValue > 0
                          ? Math.round(((realValue - sondageValue) / plannedValue) * 100)
                          : null;
                        const kindsShown: ActivityKind[] = ca && ca.kinds.size > 0
                          ? ACTIVITY_KINDS.filter(k => ca.kinds.has(k))
                          : (chantierAdvanceTypes(c) as ActivityKind[]).filter(k => ACTIVITY_KINDS.includes(k));
                        return (
                          <tr
                            key={c.id}
                            onClick={() => setFocusedChantier(c)}
                            className={`border-t border-[#F1EAD6] hover:bg-[#FCF3E3] cursor-pointer transition-colors ${idx % 2 === 1 ? 'bg-[#FEFCF7]' : ''}`}
                          >
                            <td className="px-4 py-2.5 font-bold text-[#3A3226] min-w-[180px] max-w-[250px]">
                              <div className="flex items-start gap-1.5">
                                {isMonthView && hasActivity && (
                                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" title="Actif sur ce mois" />
                                )}
                                <span className="leading-snug">{chantierLabel(c)}<span className="block text-[9.5px] font-semibold text-[#7A6A48]">Section {sectionLabelTxt(chantierSection(c))}{!isMonthView && c.status !== 'ouvert' && <span className="ml-1.5 px-1.5 rounded bg-[#F1EEE6] text-[#7A6A48]">Fermé</span>}</span></span>
                              </div>
                            </td>
                            <td className="px-2.5 py-2.5">
                              <div className="flex flex-wrap gap-1 max-w-[150px]">
                                {kindsShown.length === 0
                                  ? <span className="text-[9.5px] font-bold text-slate-400">Annexes</span>
                                  : kindsShown.map(k => (
                                    <span key={k} className="inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.5 rounded-md border whitespace-nowrap"
                                      style={{ color: ACTIVITY_COLOR[k], borderColor: ACTIVITY_COLOR[k] + '55', background: ACTIVITY_COLOR[k] + '12' }}>
                                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: ACTIVITY_COLOR[k] }} />
                                      {k === 'Creusement divers' ? 'Creus. divers' : k}
                                    </span>
                                  ))}
                              </div>
                            </td>
                            <td className="px-2.5 py-2.5 text-right text-[#7A6A48] font-mono whitespace-nowrap">
                              {plannedValue > 0 ? `${fmtNum(plannedValue)} m` : '—'}
                            </td>
                            <td
                              className="px-2.5 py-2.5 text-right text-[#3A3226] font-mono font-semibold whitespace-nowrap"
                              title={sondageValue > 0 ? `Minage ${fmtNum(realValue - sondageValue)} m · Sondage T28 ${fmtNum(sondageValue)} m` : undefined}
                            >
                              {realValue > 0 ? `${fmtNum(realValue)} m` : '0 m'}
                              {sondageValue > 0 && <span className="block text-[9px] font-bold text-[#7A5CA8]">dont sondage {fmtNum(sondageValue)} m</span>}
                            </td>
                            <td className="px-2.5 py-2.5">
                              {!isMonthView && insightsByChantier.get(c.id) ? (
                                <div className="flex items-center gap-2">
                                  <GalleryRibbon data={insightsByChantier.get(c.id)!.ribbon} className="flex-1 min-w-[90px]" />
                                  <span className={`text-[10px] font-black w-11 text-right font-mono ${rateTextClass(progressPct)}`}>{progressPct === null ? '—' : `${progressPct} %`}</span>
                                </div>
                              ) : progressPct !== null ? (
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-1.5 bg-[#F1EEE6] rounded-full overflow-hidden min-w-[50px]">
                                    <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, progressPct)}%`, background: progressPct > 100 ? 'linear-gradient(90deg,#3B8F5C,#6DBB8A)' : `linear-gradient(90deg, ${cfg.color}, ${cfg.lightColor})` }} />
                                  </div>
                                  <span className={`text-[10px] font-black w-11 text-right font-mono ${rateTextClass(progressPct)}`}>{progressPct} %</span>
                                </div>
                              ) : (
                                <span className="text-[9.5px] font-bold text-slate-400 italic">
                                  {isMonthView ? (hasActivity ? 'Sans prévu ce mois' : 'Inactif ce mois') : 'Objectif non renseigné'}
                                </span>
                              )}
                            </td>
                            <td className="px-2.5 py-2.5 text-center">
                              <MonthSparkline
                                points={(monthlyByChantier.get(c.id) || []).map(p => ({ month: p.month, label: formatMonthLabel(p.month), meters: p.meters }))}
                                onPick={mk => setSelectedMonth(mk)}
                              />
                            </td>
                            <td className="px-2.5 py-2.5 text-center font-semibold text-[#5B4A2A] whitespace-nowrap text-[11px]">{hasActivity || !isMonthView ? barCountsText(stats.byBar) : '-'}</td>
                            <td className="px-2.5 py-2.5 text-center font-semibold text-[#A44F2E]">{hasActivity || stats.failedRounds > 0 || !isMonthView ? stats.failedRounds : '-'}</td>
                            <td className={`px-2.5 py-2.5 text-center font-bold ${rateTextClass(stats.successRate)}`}>{fmtRate(stats.successRate)}</td>
                            <td className="px-2.5 py-2.5 text-center font-mono">
                              {hasActivity && barsIn(stats.byBar).length > 0
                                ? <YieldByBar byBar={stats.byBar} size="sm" showCount={false} />
                                : <span className="text-[#5B4A2A]">-</span>}
                            </td>
                          </tr>
                        );
                      })}
                      {idleChantiers.length > 0 && (
                        <tr className="border-t border-[#F1EAD6]">
                          <td colSpan={10} className="px-4 py-2">
                            <button
                              type="button"
                              onClick={() => setShowInactive(v => !v)}
                              className="text-[10px] font-black text-[#7A6A48] hover:text-[#5B4A2A] cursor-pointer"
                            >
                              {showInactive
                                ? 'Replier les chantiers inactifs'
                                : `${idleChantiers.length} chantier${idleChantiers.length > 1 ? 's' : ''} inactif${idleChantiers.length > 1 ? 's' : ''} ce mois — afficher`}
                            </button>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}
        </div>
      )}

      {activeTab === 'gestion' && (
        <div className="space-y-8">
          {/* Header & Controls Toolbar */}
          <div className="chantiers-flat-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 relative">
              <div>
                <h2 className="text-base font-black text-[#1B2A44] uppercase tracking-wide flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#8C6A1F]" />
                  Gestion des chantiers par secteur
                </h2>
                <p className="text-[11px] font-bold text-[#7A6A48] mt-0.5">
                  {canManage
                    ? 'Création, modification, clôture et suppression — chaque action est tracée dans le journal d\'audit.'
                    : 'Consultation : la gestion des chantiers est réservée au secrétariat, aux responsables et à l\'administrateur.'}
                </p>
              </div>

              {canManage && <button
                onClick={() => {
                  setFormData({
                    name: '',
                    sector: 'Imiter Est',
                    section: 12,
                    advanceTypes: ['Avancement'],
                    annexOnly: false,
                    plannedTotalMeterage: 0,
                    durationMonths: 0,
                    startDate: serverTodayStr(),
                    croquisUrl: ''
                  });
                  setShowAdd(true);
                }}
                className="px-4 py-2.5 rounded-xl text-white font-black text-xs uppercase tracking-wider flex items-center gap-2 transition-all shadow-md cursor-pointer bg-gradient-to-r from-[#b8860b] to-[#e0b83a] border border-[#b8860b]/30"
              >
                <Plus className="w-4 h-4" />
                <span>Nouveau chantier</span>
              </button>}
            </div>

            {/* Filters Row */}
            <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100">
              {/* Sélecteur de Période (Mois / Global) */}
              <div className="flex items-center gap-1.5 bg-[#FAF7F0] px-3 py-1.5 rounded-xl border border-[#E4D5A8]">
                <Calendar className="w-3.5 h-3.5 text-[#7A6A48]" />
                <span className="text-[10px] font-black uppercase tracking-wider text-[#5B4A2A]">Période :</span>
                <select
                  value={selectedMonth}
                  onChange={e => setSelectedMonth(e.target.value)}
                  className="bg-transparent text-xs font-black text-[#1B2A44] outline-none cursor-pointer pr-1"
                >
                  <option value="all">VUE GLOBALE</option>
                  {availableMonths.map(m => (
                    <option key={m} value={m}>
                      {formatMonthLabel(m)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Search Bar */}
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher un chantier…"
                  value={gestionSearch}
                  onChange={e => setGestionSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 placeholder-slate-500 focus:bg-white focus:border-amber-400 outline-none transition-all"
                />
              </div>

              {/* Sectors Filter Pills */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
                <button
                  type="button"
                  onClick={() => setGestionSector('all')}
                  className={`px-3 py-1 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all cursor-pointer ${
                    gestionSector === 'all'
                      ? 'bg-white text-slate-900 shadow-2xs border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tous Secteurs
                </button>
                {SECTOR_CONFIG.map(sec => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setGestionSector(sec.id)}
                    className={`px-2.5 py-1 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer ${
                      gestionSector === sec.id
                        ? 'bg-white text-slate-900 shadow-2xs border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: sec.color }} />
                    {sec.label}
                  </button>
                ))}
              </div>

              {/* Status Filter Pills */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs ml-auto">
                <button
                  type="button"
                  onClick={() => setGestionStatus('all')}
                  className={`px-3 py-1 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all cursor-pointer ${
                    gestionStatus === 'all'
                      ? 'bg-white text-slate-900 shadow-2xs border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tous
                </button>
                <button
                  type="button"
                  onClick={() => setGestionStatus('ouvert')}
                  className={`px-3 py-1 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all cursor-pointer ${
                    gestionStatus === 'ouvert'
                      ? 'bg-white text-emerald-700 shadow-2xs border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Ouverts
                </button>
                <button
                  type="button"
                  onClick={() => setGestionStatus('fermé')}
                  className={`px-3 py-1 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all cursor-pointer ${
                    gestionStatus === 'fermé'
                      ? 'bg-white text-slate-700 shadow-2xs border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Fermés
                </button>
              </div>
            </div>
          </div>

          {/* Sectors Display */}
          <div className="space-y-10">
            {SECTOR_CONFIG.filter(sec => gestionSector === 'all' || sec.id === gestionSector).map(sec => {
              const allSecChantiers = sortedChantiers.filter(c => sec.matches(c.sector));
              const filteredSecChantiers = allSecChantiers.filter(c => {
                const matchesSearch = !gestionSearch.trim() || 
                  c.name.toLowerCase().includes(gestionSearch.toLowerCase()) || 
                  c.sector.toLowerCase().includes(gestionSearch.toLowerCase());
                const matchesStatus = gestionStatus === 'all' || (gestionStatus === 'ouvert' ? c.status === 'ouvert' : c.status !== 'ouvert');
                return matchesSearch && matchesStatus;
              });

              const totalCount = allSecChantiers.length;
              const activeCount = allSecChantiers.filter(c => c.status === 'ouvert').length;
              // Objectif et réalisé calculés selon le contexte temporel actif (mois sélectionné ou cumul annuel)
              const totalPlanned = allSecChantiers.reduce((sum, c) => sum + getChantierMonthBreakdown(c.id, selectedMonth).plannedMeterage, 0);
              const totalRealized = allSecChantiers.reduce((sum, c) => sum + getChantierMonthBreakdown(c.id, selectedMonth).totalMeterage, 0);
              // Pourcentage réel (non plafonné) ; seule la barre est limitée à sa largeur
              const globalSecPercent: number | null = totalPlanned > 0 ? Math.round((totalRealized / totalPlanned) * 100) : null;

              return (
                <div key={sec.id} className="space-y-4">
                  {/* Sector Header Banner */}
                  <div className="chantiers-gold-band rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 relative overflow-hidden">
                    <div className="flex items-center gap-3 relative">
                      <div 
                        className="w-3.5 h-8 rounded-full"
                        style={{ backgroundColor: sec.color }}
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-black text-[#1B2A44] uppercase tracking-tight">
                            Secteur {sec.label}
                          </h3>
                          <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-white/70 text-[#5B4A2A] border border-[#E4D5A8]">
                            {totalCount} chantier{totalCount > 1 ? 's' : ''} • {activeCount} actif{activeCount > 1 ? 's' : ''}
                          </span>
                        </div>
                        <p className="text-[11px] font-bold text-[#7A6A48] mt-0.5">
                          {selectedMonth === 'all' ? 'Cumul historique' : formatMonthLabel(selectedMonth)} : <strong className="text-[#5B4A2A]">{fmtNum(totalRealized)} m</strong> réalisés
                          {globalSecPercent !== null
                            ? <> / {fmtNum(totalPlanned)} m {selectedMonth === 'all' ? 'd\'objectif' : 'prévus'} (<span className={rateTextClass(globalSecPercent)}>{globalSecPercent} %</span>)</>
                            : selectedMonth === 'all' ? '' : ' — aucun prévu ce mois'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 relative">
                      <div className="w-32 hidden sm:block">
                        <div className="h-2 bg-white/60 rounded-full overflow-hidden border border-[#E4D5A8]">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${Math.min(100, globalSecPercent ?? 0)}%`, background: `linear-gradient(90deg, ${sec.color}, ${sec.lightColor})` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Chantiers Cards Grid */}
                  {filteredSecChantiers.length === 0 ? (
                    <div className="p-8 text-center bg-white rounded-2xl border border-dashed border-slate-200 text-slate-500 text-xs font-bold">
                      Aucun chantier trouvé dans {sec.label} avec les critères sélectionnés
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                      {filteredSecChantiers.map(c => {
                        // Métrage réel et planifié synchronisés avec la période active (mois sélectionné ou global)
                        const stats = getChantierMonthBreakdown(c.id, selectedMonth);
                        const liveMeterage = stats.totalMeterage;
                        const effectivePlanned = stats.plannedMeterage || 0;
                        // Pourcentage réel (non plafonné) ; la barre graphique seule est limitée à 100 %
                        const progress: number | null = effectivePlanned > 0
                          ? Math.round((liveMeterage / effectivePlanned) * 100)
                          : null;
                        // Reste / dépassement : toujours sur l'objectif TOTAL du chantier et le cumul réel
                        const objective = Number(c.plannedTotalMeterage) || 0;
                        const cumul = getChantierMonthBreakdown(c.id, 'all').totalMeterage;
                        const remaining = objective - cumul;

                        return (
                          <div
                            key={c.id}
                            className="chantiers-flat-card hover:shadow-md transition-all flex flex-col group"
                          >
                            {/* Emplacement Croquis Géométrique */}
                            <div className="relative h-44 w-full bg-[#FAF7F0] overflow-hidden border-b border-slate-100 flex items-center justify-center">
                              {c.croquisUrl ? (
                                <>
                                  <img
                                    src={c.croquisUrl}
                                    alt={`Croquis géométrique ${c.name}`}
                                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 cursor-pointer"
                                    onClick={() => setPreviewCroquis({ url: c.croquisUrl!, name: chantierLabel(c), sector: sectorLabel(c.sector) })}
                                  />

                                  <span className="absolute top-2.5 left-2.5 text-[9px] font-black uppercase tracking-wider bg-white/90 text-[#7C6A3E] px-2 py-0.5 rounded-md flex items-center gap-1 border border-[#E2C675]">
                                    <ImageIcon className="w-3 h-3 text-[#8C6A1F]" />
                                    Croquis
                                  </span>

                                  <button
                                    type="button"
                                    onClick={() => setPreviewCroquis({ url: c.croquisUrl!, name: chantierLabel(c), sector: sectorLabel(c.sector) })}
                                    className="absolute top-2.5 right-2.5 p-1.5 bg-white/90 hover:bg-white text-[#7C6A3E] border border-[#E2C675] rounded-lg transition-colors cursor-pointer"
                                    title="Agrandir le croquis"
                                  >
                                    <Maximize2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              ) : (
                                <div className="h-full w-full flex flex-col items-center justify-center p-4 text-center bg-slate-50 [background-image:radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:12px_12px]">
                                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center mb-2 shadow-2xs">
                                    <ImageIcon className="w-5 h-5 text-slate-300" />
                                  </div>
                                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                                    Pas de croquis
                                  </span>
                                  {canManage && (
                                    <button
                                      type="button"
                                      onClick={() => startEditing(c)}
                                      className="mt-2 text-[10px] font-bold text-amber-700 hover:text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-md transition-colors cursor-pointer"
                                    >
                                      + Ajouter un croquis
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Corps de la carte */}
                            <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                              <div>
                                {/* En-tête : Nom + Gabarit + Statut */}
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <h4 className="text-base font-black text-slate-900 uppercase tracking-tight">
                                      {c.name}
                                      {cycleInfo[c.id]?.total > 1 && (
                                        <span className="ml-1.5 align-middle text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 normal-case tracking-normal">
                                          cycle {cycleInfo[c.id].cycle}
                                        </span>
                                      )}
                                    </h4>
                                    <span className="block text-[10px] font-bold text-slate-400 tracking-wide">{chantierPeriodText(c)}</span>
                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                                      Section : <strong className="text-slate-700">{sectionLabelTxt(chantierSection(c))}</strong>
                                      {' • '}<strong className="text-slate-700">{chantierAdvanceTypes(c).length ? chantierAdvanceTypes(c).join(', ') : 'Travaux annexes seulement'}</strong>
                                    </span>
                                    <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                                      Secteur : <strong className="text-slate-700">{sectorLabel(c.sector)}</strong>
                                    </span>
                                  </div>

                                  <span
                                    className={`text-[9.5px] font-black uppercase px-2.5 py-1 rounded-md border ${
                                      c.status === 'ouvert'
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : 'bg-slate-100 text-slate-500 border-slate-200'
                                    }`}
                                  >
                                    {c.status === 'ouvert' ? 'Ouvert' : 'Fermé'}
                                  </span>
                                </div>

                                {/* Progression métrique */}
                                <div className="mt-3 space-y-1.5">
                                  <div className="text-xs">
                                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                      {selectedMonth === 'all' ? 'Avancement' : 'Ce mois'}
                                    </span>
                                    <div className="flex items-baseline flex-wrap gap-x-1">
                                      <span className="font-mono font-black text-slate-900">
                                        {fmtNum(liveMeterage)} m
                                      </span>
                                      <span className="text-slate-400 text-[10px]">
                                        / {effectivePlanned > 0 ? `${fmtNum(effectivePlanned)} m${selectedMonth === 'all' ? '' : ' prévus'}` : (selectedMonth === 'all' ? '—' : 'aucun prévu')}
                                      </span>
                                      {progress !== null && (
                                        <span className={`text-[10px] font-black ml-1 ${rateTextClass(progress)}`}>
                                          ({progress} %)
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Vue globale : ruban de galerie ; vue mensuelle : barre du mois */}
                                  {selectedMonth === 'all' && insightsByChantier.get(c.id) ? (
                                    <GalleryRibbon data={insightsByChantier.get(c.id)!.ribbon} />
                                  ) : (
                                  <div className="w-full h-2 bg-[#F1EEE6] rounded-full overflow-hidden border border-[#ECE4D3]">
                                    <div
                                      className="h-full rounded-full transition-all duration-500"
                                      style={{ width: `${Math.min(100, progress ?? 0)}%`, background: (progress ?? 0) >= 100 ? 'linear-gradient(90deg,#3B8F5C,#6DBB8A)' : `linear-gradient(90deg, ${sec.color}, ${sec.lightColor})` }}
                                    />
                                  </div>
                                  )}

                                  <div className="flex justify-between items-center text-[9px] text-slate-400 font-semibold pt-0.5">
                                    <span>
                                      {objective <= 0
                                        ? 'Objectif non renseigné'
                                        : remaining >= 0
                                          ? <>Reste : <strong className="text-slate-600">{toFixedFr(remaining, 1)} m</strong></>
                                          : <>Dépassement : <strong className="text-[#2E7A4C]">+{toFixedFr(-remaining, 1)} m</strong></>}
                                      {selectedMonth !== 'all' && objective > 0 && <> • Objectif : <strong className="text-slate-600">{fmtNum(objective)} m</strong></>}
                                    </span>
                                    <span className="text-slate-400 whitespace-nowrap">
                                      {c.status === 'ouvert'
                                        ? 'En exploitation'
                                        : c.closedAt
                                          ? `Clôturé le ${fmtDayFr(c.closedAt)}`
                                          : 'Fermé'}
                                    </span>
                                  </div>

                                  {/* Fin estimée (chantier ouvert) */}
                                  {c.status === 'ouvert' && (() => {
                                    const ins = insightsByChantier.get(c.id);
                                    const f = ins?.finish;
                                    if (!f || f.status !== 'ok') return null;
                                    return (
                                      <p className="text-[10px] font-bold text-[#7C6A3E]" title={finishText(f, null).detail}>
                                        Fin estimée vers le <strong className="text-[#1B2A44]">{fmtDayFr(f.finish)}</strong>
                                        {f.weeksVsPlanned !== null && (
                                          <span className={f.weeksVsPlanned > 0 ? 'text-[#A44F2E]' : 'text-[#2E7A4C]'}>
                                            {f.weeksVsPlanned > 0 ? ` • ${f.weeksVsPlanned} sem. de retard` : f.weeksVsPlanned < 0 ? ` • ${-f.weeksVsPlanned} sem. d'avance` : ' • dans les temps'}
                                          </span>
                                        )}
                                      </p>
                                    );
                                  })()}

                                  {/* Objectif atteint mais chantier encore ouvert : proposer la clôture (gestionnaires seulement) */}
                                  {canManage && c.status === 'ouvert' && insightsByChantier.get(c.id)?.reachedOn && (
                                    <div className="mt-1 rounded-xl border border-[#DCEBDD] bg-[#F1F7F1] px-3 py-2 flex items-center justify-between gap-2">
                                      <span className="text-[10.5px] font-bold text-[#2E6B47]">
                                        Objectif atteint le {fmtDayFr(insightsByChantier.get(c.id)!.reachedOn!)}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => openClose(c, insightsByChantier.get(c.id)!.reachedOn!)}
                                        className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg bg-white border border-[#B9DCC3] text-[#2E6B47] hover:bg-[#E7F3E7] cursor-pointer whitespace-nowrap"
                                      >
                                        Clôturer ?
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Barre d'actions */}
                              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => setFocusedChantier(c)}
                                  className="px-3 py-1.5 rounded-lg text-[#5B4A2A] hover:bg-[#FCF3E3] border border-[#ECE4D3] text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer"
                                  title="Ouvrir la fiche du chantier"
                                >
                                  <Target className="w-3.5 h-3.5 text-[#7A6A48]" />
                                  <span>Fiche</span>
                                </button>
                                {canManage && <>
                                <button
                                  type="button"
                                  onClick={() => startEditing(c)}
                                  className="px-3 py-1.5 rounded-lg text-[#5B4A2A] hover:text-[#5B4A2A] hover:bg-[#FCF3E3] border border-[#ECE4D3] hover:border-[#E4D5A8] text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer"
                                  title="Modifier les paramètres du chantier"
                                >
                                  <Edit2 className="w-3.5 h-3.5 text-[#7A6A48]" />
                                  <span>Modifier</span>
                                </button>

                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => toggleStatus(c.id, c.status)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                                    title={c.status === 'ouvert' ? 'Clôturer le chantier' : 'Réouvrir le chantier'}
                                  >
                                    {c.status === 'ouvert' ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => deleteChantier(c.id)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                    title="Supprimer définitivement"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                                </>}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modern High-contrast Custom Addition Form Modal */}
      {showAdd && (
        <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-sm z-[320] flex items-center justify-center p-4">
          <div 
            className="bg-white w-full max-w-lg rounded-2xl border border-gray-200 p-8 shadow-2xl relative"
          >
            {/* Close modal button */}
            <button 
              onClick={() => {
                setShowAdd(false);
                setFormData({
                  name: '',
                  sector: 'Imiter Est',
                  section: 12,
                  advanceTypes: ['Avancement'],
                  annexOnly: false,
                  plannedTotalMeterage: 0,
                  durationMonths: 0,
                  startDate: serverTodayStr(),
                  croquisUrl: ''
                });
              }} 
              className="absolute right-6 top-6 p-2 hover:bg-slate-50 rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5 text-slate-500" />
            </button>

            {/* Title block */}
            <div className="mb-6 text-center sm:text-left">
              <h3 className="text-2xl font-black tracking-tight uppercase text-slate-900">Nouveau chantier</h3>
              <p className="text-[10px] font-bold uppercase text-[#7A6A48] tracking-widest mt-0.5">Le chantier sera ouvert et proposé dans la planification</p>
            </div>

            {/* Input Form structure */}
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-4">
                {/* Chantier Name */}
                <div>
                  <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">Nom du chantier (ex. : TB 340 Nord)</label>
                  <input 
                    required 
                    type="text"
                    maxLength={20}
                    placeholder="Saisir identifiant unique..." 
                    value={formData.name} 
                    onChange={e => setFormData({...formData, name: e.target.value})} 
                    className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#C9962E] focus:bg-white rounded-xl px-4 py-3 text-sm font-extrabold uppercase outline-none transition-all" 
                  />
                </div>
                
                {/* Sector and gallery config */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">Secteur</label>
                    <select 
                      value={formData.sector} 
                      onChange={e => setFormData({...formData, sector: e.target.value})} 
                      className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#C9962E] rounded-xl px-3 py-3 text-xs font-extrabold uppercase outline-none cursor-pointer transition-all"
                    >
                      {SECTOR_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </div>
                </div>
                <ChantierTypeFields value={formData} onChange={v => setFormData(prev => ({ ...prev, ...v }))} />

                {/* Total Avancement Objective */}
                <div>
                  <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">Objectif total du chantier (m)</label>
                  <input 
                    type="number" 
                    min="0"
                    placeholder="Facultatif (ex. : 500)" 
                    value={formData.plannedTotalMeterage === 0 ? '' : formData.plannedTotalMeterage} 
                    onChange={e => setFormData({...formData, plannedTotalMeterage: Number(e.target.value)})} 
                    className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#C9962E] focus:bg-white rounded-xl px-4 py-3 text-sm font-extrabold outline-none transition-all" 
                  />
                </div>

                {/* Date de début réelle des travaux */}
                <div>
                  <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">Date de début des travaux</label>
                  <input 
                    required
                    type="date" 
                    max={serverTodayStr()}
                    value={formData.startDate} 
                    onChange={e => setFormData({...formData, startDate: e.target.value})} 
                    className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#C9962E] focus:bg-white rounded-xl px-4 py-3 text-sm font-extrabold outline-none transition-all" 
                  />
                </div>

                {/* Durée prévisionnelle (optionnelle) — sert à répartir l'objectif par mois */}
                <div>
                  <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">Durée prévue en mois (facultatif, pour information)</label>
                  <input 
                    type="number" 
                    min="1"
                    placeholder="Ex : 3 — laissez vide si inconnue" 
                    value={formData.durationMonths === 0 ? '' : formData.durationMonths} 
                    onChange={e => setFormData({...formData, durationMonths: Number(e.target.value)})} 
                    className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#C9962E] focus:bg-white rounded-xl px-4 py-3 text-sm font-extrabold outline-none transition-all" 
                  />
                </div>

                {/* Optional Front Profile Image upload with rich feedback */}
                <div>
                  <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">Croquis technique (facultatif)</label>
                  <div className="relative border border-dashed border-gray-200 p-6 text-center hover:border-[#C9962E] rounded-xl transition-all cursor-pointer bg-slate-50/50 hover:bg-slate-100/40 group">
                    <input 
                      type="file" 
                      accept="image/*" 
                      onChange={handleImageUpload} 
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" 
                    />
                    {formData.croquisUrl ? (
                      <div className="flex items-center justify-center gap-3">
                        <img 
                          src={formData.croquisUrl} 
                          alt="Preview" 
                          className="w-12 h-12 object-cover border border-slate-200 rounded-lg shadow-xs" 
                        />
                        <div className="text-left">
                          <span className="text-[9px] font-bold uppercase text-[#2E7A4C] block">Croquis chargé</span>
                          <span className="text-[8px] text-gray-400 block font-semibold">Cliquez pour modifier</span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-1.5">
                        <Upload className="w-6 h-6 text-slate-300 group-hover:text-[#8C6A1F] transition-colors" />
                        <span className="text-[9px] font-bold uppercase text-slate-500">Cliquez pour téléverser un fichier</span>
                        <span className="text-[8px] text-gray-500 font-semibold uppercase">Format PNG ou JPG • 700 Ko maximum</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Action triggering Button */}
              <button 
                type="submit" 
                disabled={loading} 
                className="w-full bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white py-4 rounded-xl font-black uppercase tracking-wider shadow-md transition-all disabled:opacity-50 flex items-center justify-center text-xs cursor-pointer"
              >
                {loading ? 'Enregistrement…' : 'Ouvrir le chantier'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Fenêtre de clôture : choix de la date effective */}
      {closingChantier && (
        <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-sm z-[320] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl border border-gray-200 p-7 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setClosingChantier(null)}
              className="absolute right-5 top-5 p-2 hover:bg-slate-50 rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5 text-slate-500" />
            </button>
            <h3 className="text-lg font-black uppercase tracking-tight text-slate-900 flex items-center gap-2">
              <Lock className="w-5 h-5 text-[#8C6A1F]" /> Clôturer le chantier {chantierLabel(closingChantier)}
            </h3>
            <p className="text-[11px] font-bold text-slate-500 mt-2 leading-relaxed">
              Le chantier ne sera plus proposé dans le Planning. Ses données restent dans l'historique. Pour reprendre ce même nom plus tard, créez un nouveau chantier (nouveau cycle).
            </p>
            <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500 mt-5 mb-1.5 block">Date effective de clôture</label>
            <input
              type="date"
              value={closeDate}
              min={chantierStartDate(closingChantier) || undefined}
              max={serverTodayStr()}
              onChange={e => setCloseDate(e.target.value)}
              className="w-full bg-slate-50 border border-gray-200 focus:border-[#C9962E] rounded-xl px-4 py-3 text-sm font-extrabold outline-none"
            />
            {insightsByChantier.get(closingChantier.id)?.reachedOn === closeDate && (
              <p className="text-[10.5px] font-bold text-[#2E6B47] mt-1.5">Date proposée : jour où l'objectif de {fmtNum(closingChantier.plannedTotalMeterage)} m a été atteint. Vous pouvez la changer.</p>
            )}
            <div className="flex gap-3 mt-6">
              <button type="button" onClick={() => setClosingChantier(null)} className="w-1/3 border border-slate-200 hover:bg-slate-50 text-slate-600 py-3 rounded-xl font-bold uppercase tracking-wider text-[10px] cursor-pointer">Annuler</button>
              <button type="button" onClick={confirmClose} className="flex-1 bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white py-3 rounded-xl font-black uppercase tracking-wider text-[10px] cursor-pointer">Confirmer la clôture</button>
            </div>
          </div>
        </div>
      )}

      {/* Modern High-contrast Custom Modification Form Modal */}
      {editingChantier && (
        <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-sm z-[320] flex items-center justify-center p-4">
          <div 
            className="bg-white w-full max-w-lg rounded-2xl border border-gray-200 p-8 shadow-2xl relative"
          >
            {/* Close modal button */}
            <button 
              onClick={() => {
                setEditingChantier(null);
              }} 
              className="absolute right-6 top-6 p-2 hover:bg-slate-50 rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5 text-slate-500" />
            </button>

            {/* Title block */}
            <div className="mb-6 text-center sm:text-left">
              <h3 className="text-2xl font-black tracking-tight uppercase text-slate-900 flex items-center gap-2">
                <Edit2 className="w-5 h-5 text-[#8C6A1F]" /> Modifier le chantier
              </h3>
              <p className="text-[10px] font-bold uppercase text-[#7A6A48] tracking-widest mt-0.5">Chaque modification est tracée dans le journal d'audit</p>
            </div>

            {/* Input Form structure */}
            <form onSubmit={handleEditSubmit} className="space-y-5">
              <div className="space-y-4">
                {/* Chantier Name */}
                <div>
                  <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">Nom du chantier</label>
                  <input 
                    required 
                    type="text"
                    maxLength={20}
                    placeholder="Saisir identifiant unique..." 
                    value={editFormData.name} 
                    onChange={e => setEditFormData({...editFormData, name: e.target.value})} 
                    className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#C9962E] focus:bg-white rounded-xl px-4 py-3 text-sm font-extrabold uppercase outline-none transition-all" 
                  />
                </div>
                
                {/* Sector and gallery config */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">Secteur</label>
                    <select 
                      value={editFormData.sector} 
                      onChange={e => setEditFormData({...editFormData, sector: e.target.value})} 
                      className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#C9962E] rounded-xl px-3 py-3 text-xs font-extrabold uppercase outline-none cursor-pointer transition-all"
                    >
                      {SECTOR_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </div>
                </div>
                <ChantierTypeFields value={editFormData} onChange={v => setEditFormData(prev => ({ ...prev, ...v }))} />
                {editingChantier && (
                  <SondagesEditor
                    sondages={editFormData.sondages}
                    onChange={sondages => setEditFormData(prev => ({ ...prev, sondages }))}
                    chantierId={editingChantier.id}
                    sealedRegisters={activeProductionDocs}
                    todayStr={serverTodayStr()}
                  />
                )}

                {/* Meterage Adjustment Configuration Grid */}
                <div className="grid grid-cols-1 gap-4">
                  <div>
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">Objectif total du chantier (m)</label>
                    <input 
                      type="number" 
                      min="0"
                      placeholder="Facultatif" 
                      value={editFormData.plannedTotalMeterage === 0 ? '' : editFormData.plannedTotalMeterage} 
                      onChange={e => setEditFormData({...editFormData, plannedTotalMeterage: Number(e.target.value)})} 
                      className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#C9962E] focus:bg-white rounded-xl px-4 py-3 text-sm font-extrabold outline-none transition-all" 
                    />
                  </div>

                  <div>
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">Date de début des travaux</label>
                    <input 
                      required
                      type="date" 
                      max={editingChantier.closedAt ? editingChantier.closedAt.substring(0, 10) : serverTodayStr()}
                      value={editFormData.startDate} 
                      onChange={e => setEditFormData({...editFormData, startDate: e.target.value})} 
                      className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#C9962E] focus:bg-white rounded-xl px-4 py-3 text-sm font-extrabold outline-none transition-all" 
                    />
                  </div>

                  <div>
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">Durée prévue en mois (facultatif, pour information)</label>
                    <input 
                      type="number" 
                      min="1"
                      placeholder="Laissez vide si inconnue" 
                      value={editFormData.durationMonths === 0 ? '' : editFormData.durationMonths} 
                      onChange={e => setEditFormData({...editFormData, durationMonths: Number(e.target.value)})} 
                      className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#C9962E] focus:bg-white rounded-xl px-4 py-3 text-sm font-extrabold outline-none transition-all" 
                    />
                  </div>

                </div>

                {/* Optional Front Profile Image upload with rich feedback */}
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500 block">Croquis technique</label>
                    {editFormData.croquisUrl && (
                      <button
                        type="button"
                        onClick={() => setEditFormData(prev => ({ ...prev, croquisUrl: '' }))}
                        className="text-[8px] font-extrabold text-rose-500 uppercase hover:underline"
                      >
                        Retirer le croquis
                      </button>
                    )}
                  </div>
                  <div className="relative border border-dashed border-gray-200 p-5 text-center hover:border-[#C9962E] rounded-xl transition-all cursor-pointer bg-slate-50/50 hover:bg-slate-100/40 group">
                    <input 
                      type="file" 
                      accept="image/*" 
                      onChange={handleEditImageUpload} 
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" 
                    />
                    {editFormData.croquisUrl ? (
                      <div className="flex items-center justify-center gap-3">
                        <img 
                          src={editFormData.croquisUrl} 
                          alt="Preview" 
                          className="w-12 h-12 object-cover border border-slate-200 rounded-lg shadow-xs" 
                        />
                        <div className="text-left">
                          <span className="text-[9px] font-bold uppercase text-emerald-600 block">Croquis chargé</span>
                          <span className="text-[8px] text-gray-400 block font-semibold">Cliquez pour modifier le fichier</span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-1">
                        <Upload className="w-5 h-5 text-slate-300 group-hover:text-[#8C6A1F] transition-colors" />
                        <span className="text-[9px] font-bold uppercase text-slate-500">Cliquez pour importer un croquis</span>
                        <span className="text-[8px] text-slate-500 font-semibold uppercase">Format PNG ou JPG • 700 Ko maximum</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Action triggering Button */}
              <div className="flex gap-3 pt-2">
                <button 
                  type="button"
                  onClick={() => setEditingChantier(null)}
                  className="w-1/3 border border-slate-200 hover:bg-slate-50 hover:border-slate-300 text-slate-600 py-3 rounded-xl font-bold uppercase tracking-wider transition-all text-[10px] cursor-pointer"
                >
                  Annuler
                </button>
                <button 
                  type="submit" 
                  disabled={loading} 
                  className="flex-1 bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white py-3 rounded-xl font-black uppercase tracking-wider shadow-md transition-all disabled:opacity-50 flex items-center justify-center text-[10px] cursor-pointer whitespace-nowrap"
                >
                  {loading ? 'Enregistrement…' : 'Enregistrer les modifications'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rapport de la période : l'aperçu EST le document imprimé (même HTML), donc aucune différence possible */}
      {showPrintModal && (
        <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-sm z-[320] flex items-center justify-center p-3 sm:p-6" onClick={() => setShowPrintModal(false)}>
          <div
            className="bg-white w-full max-w-5xl h-[92vh] rounded-2xl border border-[#ECE4D3] shadow-2xl flex flex-col overflow-hidden text-slate-800"
            onClick={e => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="bg-[#FFF8E1] border-b border-[#E2C675] px-6 py-4 flex flex-wrap items-center justify-between gap-3 flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-white text-[#B8860B] border border-[#E2C675] rounded-xl">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black uppercase tracking-tight text-[#1B2A44]">Rapport d'avancement des chantiers</h3>
                  <p className="text-[11px] font-bold text-[#7C6A3E]">Période : {reportPeriodLabel()}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={handlePrintReport} className="px-3.5 py-2 bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-sm flex items-center gap-2 cursor-pointer">
                  <Printer className="w-4 h-4" /> Imprimer / PDF
                </button>
                <button type="button" onClick={handleOpenReportTab} className="px-3.5 py-2 bg-white hover:bg-[#FCF3E3] text-[#5B4A2A] border border-[#E2C675] font-bold text-xs uppercase tracking-wider rounded-xl flex items-center gap-1.5 cursor-pointer">
                  <ExternalLink className="w-4 h-4" /> Nouvel onglet
                </button>
                <button type="button" onClick={handleDownloadReportHtml} className="px-3.5 py-2 bg-white hover:bg-[#FCF3E3] text-[#5B4A2A] border border-[#E2C675] font-bold text-xs uppercase tracking-wider rounded-xl flex items-center gap-1.5 cursor-pointer">
                  <Download className="w-4 h-4" /> Télécharger
                </button>
                <button type="button" onClick={handleCopySummary} className="px-3 py-2 bg-white hover:bg-[#FCF3E3] text-[#5B4A2A] border border-[#E2C675] font-bold text-xs uppercase tracking-wider rounded-xl flex items-center gap-1.5 cursor-pointer" title="Copier un résumé texte (message, e-mail)">
                  <Copy className="w-4 h-4" /> Copier
                </button>
                <button type="button" onClick={() => setShowPrintModal(false)} className="p-2 text-[#7C6A3E] hover:bg-white rounded-xl cursor-pointer" title="Fermer (Échap)">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <iframe title="Aperçu du rapport" srcDoc={buildPrintHTML()} className="flex-1 w-full bg-white border-0" />
          </div>
        </div>
      )}

      {/* Real-time Mining Rounds & Historical Blast Modal */}
      {selectedChantierForVolees && (
        <ChantierVoleeModal
          isOpen={!!selectedChantierForVolees}
          onClose={() => setSelectedChantierForVolees(null)}
          chantier={selectedChantierForVolees}
          label={chantierLabel(selectedChantierForVolees)}
          focusDate={journalFocusDate}
          {...getChantierVoleeData(
            selectedChantierForVolees.id,
            selectedChantierForVolees.plannedTotalMeterage
          )}
        />
      )}

      {/* Slide-Over Executive Drill-Down Inspection Drawer */}
      <>
        {focusedChantier && renderChantierSlideOver()}
      </>

      {/* Aperçu du croquis (fond clair) */}
      {previewCroquis && (
        <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-sm z-[340] flex items-center justify-center p-4" onClick={() => setPreviewCroquis(null)}>
          <div
            className="bg-white w-full max-w-4xl rounded-2xl border border-[#ECE4D3] shadow-2xl overflow-hidden relative flex flex-col max-h-[90vh]"
            onClick={e => e.stopPropagation()}
          >
            <div className="bg-[#FFF8E1] border-b border-[#E2C675] px-6 py-4 flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white text-[#B8860B] rounded-xl border border-[#E2C675]">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black uppercase tracking-tight text-[#1B2A44]">Croquis — {previewCroquis.name}</h3>
                  <p className="text-[10px] font-bold text-[#7C6A3E] uppercase tracking-wider">Secteur : {previewCroquis.sector}</p>
                </div>
              </div>
              <button onClick={() => setPreviewCroquis(null)} className="p-1.5 hover:bg-white rounded-lg transition-colors cursor-pointer text-[#7C6A3E]" title="Fermer (Échap)">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 bg-[#FDFBF6] flex items-center justify-center overflow-auto flex-1">
              <img
                src={previewCroquis.url}
                alt={`Croquis ${previewCroquis.name}`}
                className="max-h-[70vh] w-auto object-contain rounded-xl border border-[#ECE4D3] bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
