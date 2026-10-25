import React, { useState, useEffect, useMemo, useRef } from 'react';
import { getExplosifsData } from './TechniqueMiniere/explosifsCalc';
import { 
  Plus, 
  Check, 
  Search, 
  Filter, 
  Calendar, 
  Hammer, 
  MapPin, 
  Clock, 
  X, 
  FileSpreadsheet,
  Save,
  RotateCcw,
  CheckCircle,
  Info,
  Wrench,
  Truck,
  Lock,
  Pencil,
  Gauge,
  TrendingUp,
  Copy,
  Trash2,
  ClipboardList,
  AlertCircle,
  Tractor,
  Train,
  ShieldCheck
} from 'lucide-react';
import { collection, query, onSnapshot, setDoc, doc, getDocs, deleteDoc, where, writeBatch, addDoc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useSite } from '../contexts/SiteContext';
import { getDocId } from '../lib/siteHelpers';
import { getWagonsTargetForDate, normalizeWagonsHistory, retargetWagonsOnCopy, WagonsTargetEntry } from '../lib/wagonsTarget';
import { format, addDays } from 'date-fns';
import { MatriculeAutocomplete } from '../components/MatriculeAutocomplete';
import bannerExcellenceImg from '../assets/images/Banner excellence.jpg';
import { ExcelExportButton } from '../components/ExcelExportButton';
import { AuditLogsDrawer, logPlanningAction } from '../components/AuditLogsDrawer';

// Excel interface structures matching Production schema for full planning alignment
interface ExcelMinage {
  chantierId: string;
  chiefMatricule: string;
  chiefName: string;
  minerMatricule: string;
  minerName: string;
  assistantMatricule: string;
  assistantName: string;
  gallerySize: 9 | 12; // m²
  plannedHoles: number;
  realHoles: number;
  emptyHoles?: number; // Trous forés mais non chargés
  realRounds: number;
  barType?: '1.8m' | '2.4m';
  meterage: number; // calculated target avancement
  anfo: number;
  tovex: number;
  ammorces: number;
  remarks: string;

  // Custom UI groupings/overrides
  sectorGroup?: string;
  explosivesManualOverride?: boolean;
  isBoulonnage?: boolean;
  boulonnageType?: 'Boulonnage SPLIT 1.7m' | 'Soutènement SPLIT 1.7m & Grillage';
  plannedBolts?: number;
}

interface ExcelDeblayage {
  chantierId: string;
  driverMatricule: string;
  driverName: string;
  engineId: string;
  engineCode: string;
  godets: number;
  volumeEstimated: number; // godets * 1.5
  hoursWorked: number;
  remarks: string;

  // Custom UI grouping
  sectorGroup?: string;
}

interface ExcelBoulonnage {
  chantierId: string;
  minerMatricule: string;
  minerName: string;
  assistantMatricule: string;
  assistantName: string;
  type: 'Boulonnage' | 'Soutenement';
  plannedBolts: number;
  realBolts: number;
  hasGrillage: boolean;
  grillageQuantity: number;
  remarks: string;
  sectorGroup?: string;
}

interface ExcelExtraction {
  chantierName: string; // "Extraction Bure N340 Imiter Est"
  treuilliste: string;
  equipier1: string;
  equipier2: string;
  equipier3: string;
  equipier4: string;
  wagonsTarget: number;
  wagonsActual: number; // Not useful in planning but kept for structural synchronization
  sterileBureImiterEst: number;
  startTime: string; // Heure début
  endTime: string; // Heure finit
  remarks: string;
  treuilliste1?: string;
  treuilliste2?: string;
  treuilliste3?: string;
  ouvriersCount?: number;
}

const DEFAULT_ROWS_PER_SECTOR: Record<'Poste 1' | 'Poste 2' | 'Poste 3', Record<'Imiter 2' | 'Imiter 1' | 'Imiter Est', number>> = {
  'Poste 1': {
    'Imiter 2': 3,
    'Imiter 1': 2,
    'Imiter Est': 3,
  },
  'Poste 2': {
    'Imiter 2': 2,
    'Imiter 1': 2,
    'Imiter Est': 2,
  },
  'Poste 3': {
    'Imiter 2': 2,
    'Imiter 1': 2,
    'Imiter Est': 2,
  },
};

const POST_HOURS: Record<'Poste 1' | 'Poste 2' | 'Poste 3', { start: string; end: string; duration: number }> = {
  'Poste 1': { start: '07:00', end: '14:00', duration: 7 },
  'Poste 2': { start: '15:00', end: '22:00', duration: 7 },
  'Poste 3': { start: '23:00', end: '06:00', duration: 7 },
};

const computeExplosives = (
  gallerySize: 9 | 12,
  plannedRounds: number,
  _platformSettings?: any,
  barType: '1.8m' | '2.4m' = '1.8m'
) => {
  // Source unique de vérité : src/pages/TechniqueMiniere/explosifsCalc.ts (getExplosifsData)
  const gabarit = gallerySize === 9 ? '9m2' : '12m2';
  const barreType = barType === '2.4m' ? '2.4' : '1.8';
  const base = getExplosifsData(gabarit, barreType);
  const rounds = plannedRounds || 0;
  return {
    anfo: Math.round(base.anfoKgTotal * rounds * 100) / 100,
    tovex: Math.round(base.tovexKgTotal * rounds * 100) / 100,
    ammorces: Math.round(base.amorces * rounds),
    plannedHoles: base.totalHoles * rounds,
  };
};

const isMinageRowActive = (row: any): boolean => {
  const hasTeam = !!(row.minerMatricule?.trim() || row.assistantMatricule?.trim());
  return !!(row.chantierId && hasTeam);
};

const recalculateExplosivesIfNeeded = (row: any, platformSettings?: any) => {
  if (row.isBoulonnage) {
    return {
      ...row,
      plannedHoles: 0,
      realHoles: 0,
      anfo: 0,
      tovex: 0,
      ammorces: 0,
      meterage: 0,
    };
  }
  if (!isMinageRowActive(row)) {
    return {
      ...row,
      plannedHoles: 0,
      realHoles: 0,
      anfo: 0,
      tovex: 0,
      ammorces: 0,
    };
  } else {
    if (!row.explosivesManualOverride) {
      const computed = computeExplosives(row.gallerySize || 12, 1, platformSettings, row.barType || '1.8m');
      return {
        ...row,
        plannedHoles: computed.plannedHoles,
        realHoles: computed.plannedHoles,
        anfo: computed.anfo,
        tovex: computed.tovex,
        ammorces: computed.ammorces,
      };
    }
  }
  return row;
};

// Capacités godets par type d'engin LHD (en m³ foisonné)
const LHD_BUCKET_CAPACITY: Record<string, number> = {
  'ST2D': 1.7,    // ancienne (3,0 t) — m³ foisonné stérile = 3,0 / 1,8
  'ST2D 1': 1.7,
  'ST2D 3': 1.7,
  'ST2D 4': 1.7,
  'ST2D 5': 1.7,
  'ST2D 6': 1.7,
  'ST2G': 2.0,    // nouvelle (3,6 t) — m³ foisonné stérile = 3,6 / 1,8
};

// Capacité par défaut si l'engin n'est pas reconnu
const DEFAULT_BUCKET_CAPACITY = 2.0;

// Fonction utilitaire pour obtenir la capacité d'un engin
const getBucketCapacity = (engineCode: string, customCapacities?: Record<string, number>): number => {
  if (!engineCode) return DEFAULT_BUCKET_CAPACITY;
  const upperCode = engineCode.toUpperCase().trim();

  // 1. Chercher dans les customCapacities en priorité (depuis Firebase settings/platform)
  if (customCapacities) {
    if (customCapacities[upperCode] !== undefined) return Number(customCapacities[upperCode]);
    // Recherche par préfixe (ex: "ST2D-001" -> ST2D)
    const prefix = Object.keys(customCapacities).find(key => upperCode.startsWith(key.toUpperCase().trim()));
    if (prefix && customCapacities[prefix] !== undefined) return Number(customCapacities[prefix]);
  }

  // 2. Chercher par correspondance exacte locale
  if (LHD_BUCKET_CAPACITY[upperCode] !== undefined) return LHD_BUCKET_CAPACITY[upperCode];
  // 3. Chercher par préfixe local libre
  const staticPrefix = Object.keys(LHD_BUCKET_CAPACITY).find(key => upperCode.startsWith(key.toUpperCase()));
  return staticPrefix ? LHD_BUCKET_CAPACITY[staticPrefix] : DEFAULT_BUCKET_CAPACITY;
};

const isEstSector = (s: string) => {
  const lower = (s || '').toLowerCase();
  return lower.includes('est') || lower.includes('bure');
};

const isSectorMatching = (s1: string, s2: string) => {
  const norm1 = (s1 || '').toLowerCase().trim();
  const norm2 = (s2 || '').toLowerCase().trim();
  if (norm1 === norm2) return true;
  if (isEstSector(norm1) && isEstSector(norm2)) return true;
  return false;
};

const getSectorBadgeStyles = (sec: string) => {
  const norm = (sec || '').toLowerCase().trim();
  if (norm.includes('imiter 1')) {
    return {
      bg: 'bg-sky-50 border border-sky-200 text-sky-800 shadow-xs ring-1 ring-sky-300/30',
      dot: 'bg-sky-500'
    };
  }
  if (norm.includes('imiter 2')) {
    return {
      bg: 'bg-rose-50 border border-rose-200 text-rose-800 shadow-xs ring-1 ring-rose-300/30',
      dot: 'bg-rose-500'
    };
  }
  if (norm.includes('est') && norm.includes('bure')) {
    return {
      bg: 'bg-indigo-50 border border-indigo-200 text-indigo-800 shadow-xs ring-1 ring-indigo-300/30',
      dot: 'bg-indigo-500'
    };
  }
  if (norm.includes('est')) {
    return {
      bg: 'bg-emerald-50 border border-emerald-200 text-emerald-800 shadow-xs ring-1 ring-emerald-300/30',
      dot: 'bg-emerald-500'
    };
  }
  return {
    bg: 'bg-slate-50 border border-slate-200 text-slate-700 shadow-xs ring-1 ring-slate-300/30',
    dot: 'bg-slate-500'
  };
};

const sanitizeExtractionRows = (
  rows: any[] | undefined, 
  defaults?: { start: string; end: string },
  defaultWagonsTarget: number = 45
): ExcelExtraction[] => {
  const dStart = defaults?.start || '08:00';
  const dEnd = defaults?.end || '13:30';
  if (!rows || rows.length === 0) {
    return [{
      chantierName: 'Extraction Bure N340 Imiter Est',
      treuilliste: '',
      equipier1: '',
      equipier2: '',
      equipier3: '',
      equipier4: '',
      wagonsTarget: defaultWagonsTarget,
      wagonsActual: 0,
      sterileBureImiterEst: 0,
      startTime: dStart,
      endTime: dEnd,
      remarks: ''
    }];
  }
  const first = rows[0] || {};
  return [{
    chantierName: 'Extraction Bure N340 Imiter Est',
    treuilliste: first.treuilliste || first.treuilliste1 || '',
    equipier1: first.equipier1 || '',
    equipier2: first.equipier2 || '',
    equipier3: first.equipier3 || '',
    equipier4: first.equipier4 || '',
    wagonsTarget: first.wagonsTarget !== undefined ? first.wagonsTarget : defaultWagonsTarget,
    wagonsActual: first.wagonsActual || 0,
    sterileBureImiterEst: first.sterileBureImiterEst || 0,
    startTime: first.startTime || dStart,
    endTime: first.endTime || dEnd,
    remarks: first.remarks || ''
  }];
};

interface ExcelMaintenance {
  roleLabel: string; // MÉCANICIEN 1, etc.
  agentMatricule: string;
  agentName: string;
  engineId: string;
  engineCode: string;
  hoursSpent: number;
  workDescription: string;
}

// Empreinte du contenu saisissable de la fiche : permet de savoir s'il existe de VRAIES
// modifications non enregistrées (évite l'avertissement injustifié à la fermeture de l'onglet).
const buildContentSignature = (
  minage: any, deblayage: any, boulonnage: any, extraction: any, maintenance: any,
  chiefs: any, boutefeus: any, tasks: any
): string => JSON.stringify({ minage, deblayage, boulonnage, extraction, maintenance, chiefs, boutefeus, tasks });

const ensureMinimumRows = (
  loadedRows: any[],
  type: 'minage' | 'deblayage' | 'boulonnage',
  post: 'Poste 1' | 'Poste 2' | 'Poste 3',
  chantiersList: any[],
  platformSettings?: any
) => {
  const sectors: ('Imiter 2' | 'Imiter 1' | 'Imiter Est')[] = ['Imiter 2', 'Imiter 1', 'Imiter Est'];
  const result: any[] = [];
  const unassignedLoaded = [...loadedRows];

  sectors.forEach(sec => {
    const finalSectorRows: any[] = [];

    // Filter loaded rows explicitly belonging to this sector
    const sectorLoaded = unassignedLoaded.filter(row => {
      if (row.sectorGroup === sec) return true;
      const ch = chantiersList.find(c => c.id === row.chantierId);
      return ch ? isSectorMatching(ch.sector, sec) : false;
    });

    sectorLoaded.forEach(row => {
      finalSectorRows.push({ ...row, sectorGroup: sec });
      const idx = unassignedLoaded.indexOf(row);
      if (idx !== -1) unassignedLoaded.splice(idx, 1);
    });

    // If no rows were loaded/planned for this sector, provide exactly 1 clean line ready for assignment
    if (finalSectorRows.length === 0) {
      if (type === 'minage') {
        const explosives = computeExplosives(12, 1, platformSettings);
        const defMeterage = platformSettings?.advance_18m ?? 1.7;
        finalSectorRows.push({
          chantierId: '', chiefMatricule: '', chiefName: '', minerMatricule: '', minerName: '',
          assistantMatricule: '', assistantName: '', gallerySize: 12, plannedHoles: explosives.plannedHoles, realHoles: explosives.plannedHoles,
          realRounds: 1, barType: '1.8m', meterage: defMeterage, anfo: explosives.anfo, tovex: explosives.tovex, ammorces: explosives.ammorces, remarks: '',
          sectorGroup: sec, explosivesManualOverride: false
        });
      } else if (type === 'deblayage') {
        finalSectorRows.push({
          chantierId: '', driverMatricule: '', driverName: '', engineId: '', engineCode: '',
          godets: 0, volumeEstimated: 0, hoursWorked: POST_HOURS[post].duration, remarks: '',
          sectorGroup: sec
        });
      } else {
        finalSectorRows.push({
          chantierId: '', minerMatricule: '', minerName: '', assistantMatricule: '', assistantName: '',
          type: 'Boulonnage', plannedBolts: 20, realBolts: 0, hasGrillage: false, grillageQuantity: 0, remarks: '',
          sectorGroup: sec
        });
      }
    }

    result.push(...finalSectorRows);
  });

  // Any remaining loaded rows that had unassigned/different sector
  if (unassignedLoaded.length > 0) {
    unassignedLoaded.forEach(row => {
      result.push({ ...row, sectorGroup: row.sectorGroup || 'Autres / Non classés' });
    });
  }

  if (type === 'minage') {
    return result.map(row => recalculateExplosivesIfNeeded(row, platformSettings));
  }
  return result;
};

export const Planning: React.FC = () => {
  const { user, profile } = useAuth();
  const { activeSiteId } = useSite();

  // App views: 'sheet' (Excel Mode) or 'history' (Consolidated lists)
  const [viewMode, setViewMode] = useState<'sheet' | 'history'>('sheet');
  const [activeSheetTab, setActiveSheetTab] = useState<'minage' | 'deblayage' | 'extraction' | 'maintenance' | 'boulonnage'>('minage');

  // Core planning filters: default date is today
  const [selectedDate, setSelectedDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [selectedPost, setSelectedPost] = useState<'Poste 1' | 'Poste 2' | 'Poste 3'>('Poste 1');

  // Realtime month closure states
  const [isMonthClosedForPlanning, setIsMonthClosedForPlanning] = useState(false);
  const [monthClosureInfo, setMonthClosureInfo] = useState<{ closedBy: string; closedAt: string } | null>(null);
  const [closuresMap, setClosuresMap] = useState<Record<string, any>>({});

  // Local autosave states
  const [lastAutosaveTime, setLastAutosaveTime] = useState<Date | null>(null);
  const [draftAvailable, setDraftAvailable] = useState<{ savedAt: string; data: any } | null>(null);
  // Empreinte du contenu tel qu'il est ENREGISTRÉ (mise à jour après chargement et après gravure)
  const savedContentRef = useRef<string>('');

  // Reference tables from Firebase
  const [planningsHistory, setPlanningsHistory] = useState<any[]>([]);
  const [deletedLogs, setDeletedLogs] = useState<any[]>([]);
  const [activeHistoryTab, setActiveHistoryTab] = useState<'books' | 'deletions'>('books');
  const [recordToDelete, setRecordToDelete] = useState<any | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deletionNotification, setDeletionNotification] = useState<{ date: string; deletedBy: string } | null>(null);
  const [planConfirmModal, setPlanConfirmModal] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
    onCancel?: () => void;
  } | null>(null);

  const [planInfoModal, setPlanInfoModal] = useState<{
    title: string;
    message: string;
    type: 'error' | 'info' | 'success';
  } | null>(null);

  const safeAlert = (
    message: string,
    title: string = 'Planification SMI',
    type: 'error' | 'info' | 'success' = 'info'
  ) => {
    setPlanInfoModal({ title, message, type });
  };

  const safeConfirm = (
    message: string,
    onConfirm: () => void,
    onCancel?: () => void
  ) => {
    setPlanConfirmModal({ title: 'Confirmation SMI', message, onConfirm, onCancel });
  };

  const [chantiers, setChantiers] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [engines, setEngines] = useState<any[]>([]);
  const [platformSettings, setPlatformSettings] = useState<{
    sectors: string[];
    engines: string[];
    oils: string[];
    defaultWagonsTarget?: number;
    wagonsTargetHistory?: WagonsTargetEntry[];
    lhdBucketCapacities?: Record<string, number>;
    advance_18m?: number;
    advance_24m?: number;
  }>({
    sectors: ['Imiter 1', 'Imiter 2', 'Imiter Est'],
    engines: ['ST2D 1', 'ST2D 3', 'ST2D 4', 'ST2D 5', 'ST2D 6', 'ST2G'],
    oils: ['Huile Moteur 15W40', 'Huile Hydraulique HV46', 'Huile Hydraulique HV68', 'Huile Transmission SAE30', 'Huile Transmission SAE50', 'Graisse Extrême Pression'],
    defaultWagonsTarget: 45,
    lhdBucketCapacities: {
      'ST2D': 1.7,
      'ST2D 1': 1.7,
      'ST2D 3': 1.7,
      'ST2D 4': 1.7,
      'ST2D 5': 1.7,
      'ST2D 6': 1.7,
      'ST2G': 2.0,
    },
    advance_18m: 1.7,
    advance_24m: 2.3,
  });
  const [loading, setLoading] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // Traceability & signature states
  const [signatureInfo, setSignatureInfo] = useState<{
    savedBy?: string;
    savedAt?: string;
    lastModifiedBy?: string;
    lastModifiedAt?: string;
  } | null>(null);
  const [isPlanningSavedInDb, setIsPlanningSavedInDb] = useState(false);
  const [validationInfo, setValidationInfo] = useState<{
    validatedBy?: string;
    validatedByUid?: string;
    validatedAt?: string;
    status?: string;
  } | null>(null);
  const [modRequests, setModRequests] = useState<any[]>([]);
  const [currentTime, setCurrentTime] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(Date.now());
    }, 10000); // updates every 10 seconds to keep minutes countdown accurate
    return () => clearInterval(timer);
  }, []);

  // Realtime month closure detector for Planning
  useEffect(() => {
    if (!selectedDate) return;
    const monthStr = selectedDate.substring(0, 7); // 'YYYY-MM'
    const unsubClosure = onSnapshot(doc(db, 'settings', 'closures'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setClosuresMap(data || {});
        const monthData = data[monthStr];
        if (monthData) {
          setIsMonthClosedForPlanning(true);
          setMonthClosureInfo({
            closedBy: monthData.closedBy || 'Administrateur',
            closedAt: monthData.closedAt || ''
          });
        } else {
          setIsMonthClosedForPlanning(false);
          setMonthClosureInfo(null);
        }
      } else {
        setClosuresMap({});
        setIsMonthClosedForPlanning(false);
        setMonthClosureInfo(null);
      }
    }, (err) => {
      console.warn("Error reading closures settings for planning:", err);
    });
    return () => unsubClosure();
  }, [selectedDate]);

  // Reset autosave indicators on date changes
  useEffect(() => {
    setLastAutosaveTime(null);
    setDraftAvailable(null);
  }, [selectedDate]);

  // Inject premium banner styling (shimmer and subtleGlow animations)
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
        font-size: 26px;
        font-weight: 900;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        background: linear-gradient(
          90deg,
          #475569 0%,
          #b8860b 20%,
          #ffd700 35%,
          #e5c158 50%,
          #ffd700 65%,
          #b8860b 80%,
          #475569 100%
        );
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

  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const [requestReason, setRequestReason] = useState('');
  const [productionDates, setProductionDates] = useState<Set<string>>(new Set());

  // Audit Log control states
  const [isAuditDrawerOpen, setIsAuditDrawerOpen] = useState(false);

  // Duplication with previous day states (J-1)
  const [isDuplicationWarningModalOpen, setIsDuplicationWarningModalOpen] = useState(false);
  const [duplicatedFromDayData, setDuplicatedFromDayData] = useState<any | null>(null);
  const [isEcartAccepted, setIsEcartAccepted] = useState(false);
  const [yesterdayDateStr, setYesterdayDateStr] = useState('');

  // Pre-save validation report modal states
  const [isPreSaveModalOpen, setIsPreSaveModalOpen] = useState(false);
  const [preSaveReport, setPreSaveReport] = useState<{
    summary: { minage: number; deblayage: number; boulonnage: number; extraction: number; maintenance: number; totalMeterageEstime: number; totalAnfo: number; totalTovex: number; totalAmorces: number; wagonsPlanifies: number; wagonsObjectif: number; };
    warnings: string[];
  } | null>(null);

  // Soutènement / Boulonnage Inline Modal State
  const [activeBoulonnageModal, setActiveBoulonnageModal] = useState<{
    post: 'Poste 1' | 'Poste 2' | 'Poste 3';
    minageRowIndex: number;
    chantierId: string;
    chantierName: string;
  } | null>(null);

  const [modalBoulonnageEnabled, setModalBoulonnageEnabled] = useState(false);
  const [modalBoulonnageType, setModalBoulonnageType] = useState<'Boulonnage' | 'Soutenement'>('Boulonnage');
  const [modalPlannedBolts, setModalPlannedBolts] = useState<number>(20);
  const [modalHasGrillage, setModalHasGrillage] = useState<boolean>(false);
  const [modalGrillageQty, setModalGrillageQty] = useState<number>(0);
  const [modalBoulonnageRemarks, setModalBoulonnageRemarks] = useState<string>('');

  // Planning Excel grids template state
  const [minageRowsByPost, setMinageRowsByPost] = useState<Record<'Poste 1' | 'Poste 2' | 'Poste 3', ExcelMinage[]>>({
    'Poste 1': [],
    'Poste 2': [],
    'Poste 3': []
  });
  const [deblayageRowsByPost, setDeblayageRowsByPost] = useState<Record<'Poste 1' | 'Poste 2' | 'Poste 3', ExcelDeblayage[]>>({
    'Poste 1': [],
    'Poste 2': [],
    'Poste 3': []
  });
  const [boulonnageRowsByPost, setBoulonnageRowsByPost] = useState<Record<'Poste 1' | 'Poste 2' | 'Poste 3', ExcelBoulonnage[]>>({
    'Poste 1': [],
    'Poste 2': [],
    'Poste 3': []
  });
  const [sectorChiefs, setSectorChiefs] = useState<Record<'Poste 1' | 'Poste 2' | 'Poste 3', Record<'Imiter 2' | 'Imiter 1' | 'Imiter Est', string>>>({
    'Poste 1': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' },
    'Poste 2': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' },
    'Poste 3': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' }
  });
  const [sectorBoutefeus, setSectorBoutefeus] = useState<Record<'Poste 1' | 'Poste 2' | 'Poste 3', Record<'Imiter 2' | 'Imiter 1' | 'Imiter Est', string>>>({
    'Poste 1': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' },
    'Poste 2': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' },
    'Poste 3': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' }
  });
  const [sectorBoutefeuTasks, setSectorBoutefeuTasks] = useState<Record<'Poste 1' | 'Poste 2' | 'Poste 3', Record<'Imiter 2' | 'Imiter 1' | 'Imiter Est', string>>>({
    'Poste 1': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' },
    'Poste 2': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' },
    'Poste 3': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' }
  });
  const [extractionRowsByPost, setExtractionRowsByPost] = useState<Record<'Poste 1' | 'Poste 2' | 'Poste 3', ExcelExtraction[]>>({
    'Poste 1': [],
    'Poste 2': [],
    'Poste 3': []
  });
  const [maintenanceRowsByPost, setMaintenanceRowsByPost] = useState<Record<'Poste 1' | 'Poste 2' | 'Poste 3', ExcelMaintenance[]>>({
    'Poste 1': [],
    'Poste 2': [],
    'Poste 3': []
  });

  // Autosave Draft silently every 30 seconds in localStorage (uniquement si le contenu a changé)
  useEffect(() => {
    if (isMonthClosedForPlanning) return;

    const autosaveInterval = setInterval(() => {
      try {
        const currentSignature = buildContentSignature(
          minageRowsByPost, deblayageRowsByPost, boulonnageRowsByPost,
          extractionRowsByPost, maintenanceRowsByPost,
          sectorChiefs, sectorBoutefeus, sectorBoutefeuTasks
        );
        // Rien n'a changé depuis le dernier enregistrement : pas de brouillon, donc pas d'avertissement
        if (currentSignature === savedContentRef.current) {
          try { localStorage.removeItem(`planning_draft_${selectedDate}`); } catch (e) {}
          return;
        }
        const draft = {
          date: selectedDate,
          post: selectedPost,
          minageRowsByPost,
          deblayageRowsByPost,
          boulonnageRowsByPost,
          extractionRowsByPost,
          maintenanceRowsByPost,
          sectorChiefs,
          sectorBoutefeus,
          sectorBoutefeuTasks,
          savedAt: new Date().toISOString()
        };
        localStorage.setItem(`planning_draft_${selectedDate}`, JSON.stringify(draft));
        setLastAutosaveTime(new Date());
      } catch (err) {
        console.warn("Autosave failed:", err);
      }
    }, 30000); // 30 seconds

    return () => clearInterval(autosaveInterval);
  }, [
    selectedDate, 
    selectedPost, 
    minageRowsByPost, 
    deblayageRowsByPost, 
    boulonnageRowsByPost,
    extractionRowsByPost, 
    maintenanceRowsByPost, 
    sectorChiefs, 
    sectorBoutefeus, 
    sectorBoutefeuTasks,
    isMonthClosedForPlanning
  ]);

  // Prevent closing the tab with unsaved modifications
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const draft = localStorage.getItem(`planning_draft_${selectedDate}`);
      if (draft) {
        e.preventDefault();
        e.returnValue = "Vous avez des modifications non enregistrées sur cette Planification. Souhaitez-vous vraiment quitter ?";
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [selectedDate]);

  // Pre-filled rows helpers for Maintenance & Extraction
  const getDefaultMaintenanceRows = (post: 'Poste 1' | 'Poste 2' | 'Poste 3'): ExcelMaintenance[] => {
    if (post === 'Poste 1') {
      return [
        { roleLabel: 'MÉCANICIEN 1', agentMatricule: '', agentName: '', engineId: '', engineCode: '', hoursSpent: 3, workDescription: '' },
        { roleLabel: 'MÉCANICIEN 2', agentMatricule: '', agentName: '', engineId: '', engineCode: '', hoursSpent: 3, workDescription: '' },
        { roleLabel: 'MÉCANICIEN 3', agentMatricule: '', agentName: '', engineId: '', engineCode: '', hoursSpent: 3, workDescription: '' },
        { roleLabel: 'ÉLECTRICIEN', agentMatricule: '', agentName: '', engineId: '', engineCode: '', hoursSpent: 3, workDescription: '' },
        { roleLabel: 'CHAUDRONNIER', agentMatricule: '', agentName: '', engineId: '', engineCode: '', hoursSpent: 3, workDescription: '' }
      ];
    } else {
      return [
        { roleLabel: 'MÉCANICIEN 1', agentMatricule: '', agentName: '', engineId: '', engineCode: '', hoursSpent: 3, workDescription: '' }
      ];
    }
  };

  const getDefaultExtractionRows = (post: 'Poste 1' | 'Poste 2' | 'Poste 3'): ExcelExtraction[] => {
    const defaults = POST_HOURS[post];
    return [
      {
        chantierName: 'Extraction Bure N340 Imiter Est',
        treuilliste: '',
        equipier1: '',
        equipier2: '',
        equipier3: '',
        equipier4: '',
        wagonsTarget: getWagonsTargetForDate(platformSettings, selectedDate),
        wagonsActual: 0,
        sterileBureImiterEst: 0,
        startTime: defaults.start,
        endTime: defaults.end,
        remarks: ''
      }
    ];
  };

  // Load baseline master configuration lists & historical saved sheets from Firestore
  useEffect(() => {
    // 1. Load consolidated planning record history
    const qHist = query(collection(db, 'daily_planning_sheets'));
    const unsubHist = onSnapshot(qHist, (snapshot) => {
      const historyList: any[] = [];
      snapshot.docs.forEach(dDoc => {
        const dData = dDoc.data();
        const date = dData.date || dDoc.id;
        const mainStatus = dData.status || 'brouillon';
        
        let consolidatedMinage: any[] = [];
        let consolidatedDeblayage: any[] = [];
        let consolidatedExtraction: any[] = [];
        let consolidatedMaintenance: any[] = [];
        
        if (dData.postes) {
          Object.values(dData.postes).forEach((pVal: any) => {
            if (pVal.minage) {
              const activeMinage = pVal.minage.filter((r: any) => 
                r.chantierId && r.chantierId.trim() !== '' && 
                (r.minerMatricule?.trim() || r.assistantMatricule?.trim() || r.minerName?.trim())
              );
              consolidatedMinage.push(...activeMinage);
            }
            if (pVal.deblayage) {
              const activeDeblayage = pVal.deblayage.filter((r: any) => 
                r.chantierId && r.chantierId.trim() !== '' &&
                (r.driverMatricule?.trim() || r.driverName?.trim() || r.engineId || Number(r.godets) > 0)
              );
              consolidatedDeblayage.push(...activeDeblayage);
            }
            if (pVal.extraction) {
              const activeExtraction = pVal.extraction.filter((r: any) => r.treuilliste || (r.chantierName && r.chantierName.trim() !== ''));
              consolidatedExtraction.push(...activeExtraction);
            }
            if (pVal.maintenance) {
              const activeMaintenance = pVal.maintenance.filter((r: any) => r.agentMatricule && r.agentMatricule.trim() !== '');
              consolidatedMaintenance.push(...activeMaintenance);
            }
          });
        }
        
        historyList.push({
          id: dDoc.id,
          date,
          status: mainStatus,
          minageRows: consolidatedMinage,
          deblayageRows: consolidatedDeblayage,
          extractionRows: consolidatedExtraction,
          maintenanceRows: consolidatedMaintenance,
          operator: dData.operator || 'SMI USER',
          timestamp: dData.timestamp || ''
        });
      });
      // Sort history list by date desc
      historyList.sort((a, b) => b.date.localeCompare(a.date));
      setPlanningsHistory(historyList);
    });

    // 2. Open mining work sites (scoped to the active site, comme le reste de la page)
    const qChan = query(collection(db, 'chantiers'), where('status', '==', 'ouvert'), where('siteId', '==', activeSiteId));
    const unsubChan = onSnapshot(qChan, (snapshot) => {
      setChantiers(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    // 3. Personnel records
    const qRH = query(collection(db, 'personnel'));
    const unsubRH = onSnapshot(qRH, (snapshot) => {
      setEmployees(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    // 4. Heavy LHD machinery
    const qEngs = query(collection(db, 'engines'));
    const unsubEngs = onSnapshot(qEngs, (snapshot) => {
      setEngines(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    // 5. Platform settings (Restrictive lists)
    const unsubSettings = onSnapshot(doc(db, 'settings', 'platform'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setPlatformSettings(prev => ({
          ...prev,
          sectors: data.sectors || ['Imiter 1', 'Imiter 2', 'Imiter Est'],
          engines: data.engines || ['ST2D 1', 'ST2D 3', 'ST2D 4', 'ST2D 5', 'ST2D 6', 'ST2G'],
          oils: data.oils || ['Huile Moteur 15W40', 'Huile Hydraulique HV46', 'Huile Hydraulique HV68', 'Huile Transmission SAE30', 'Huile Transmission SAE50', 'Graisse Extrême Pression'],
          defaultWagonsTarget: data.defaultWagonsTarget !== undefined ? data.defaultWagonsTarget : 45,
          wagonsTargetHistory: normalizeWagonsHistory(data.wagonsTargetHistory),
          lhdBucketCapacities: data.lhdBucketCapacities || {
            'ST2D': 1.7,
            'ST2D 1': 1.7,
            'ST2D 3': 1.7,
            'ST2D 4': 1.7,
            'ST2D 5': 1.7,
            'ST2D 6': 1.7,
            'ST2G': 2.0,
          }
        }));
      }
    }, (err) => {
      console.warn("Permission logs on Snapshot setting platform:", err.message);
    });

    const unsubOpSettings = onSnapshot(doc(db, 'platform_settings', 'config'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setPlatformSettings(prev => ({
          ...prev,
          advance_18m: data.advance_18m ?? 1.7,
          advance_24m: data.advance_24m ?? 2.3,
        }));
      }
    }, (err) => {
      console.warn("Permission logs on Snapshot platform_settings config:", err.message);
    });

    // 6. Real-time tracking of filled production/registry dates
    const unsubProd = onSnapshot(collection(db, 'production'), (snapshot) => {
      const dates = new Set<string>();
      snapshot.docs.forEach(docSnap => {
        const dData = docSnap.data();
        if (dData.date) {
          dates.add(dData.date);
        } else {
          dates.add(docSnap.id);
        }
      });
      setProductionDates(dates);
    }, (err) => {
      console.warn("Permission warning or error reading production sub:", err.message);
    });

    return () => { unsubHist(); unsubChan(); unsubRH(); unsubEngs(); unsubSettings(); unsubOpSettings(); unsubProd(); };
  }, [activeSiteId]);

  // Synchronize Deletion Logs Tracker ONLY when user profile is loaded
  useEffect(() => {
    if (!profile) return;

    const allowedRoles = ['admin', 'direction', 'chief', 'responsible', 'secretary'];
    if (!allowedRoles.includes(profile.role)) return;

    const qDelLogs = query(collection(db, 'deleted_plannings_log'));
    const unsubDelLogs = onSnapshot(qDelLogs, (snapshot) => {
      const logsList: any[] = [];
      snapshot.docs.forEach(dDoc => {
        const dData = dDoc.data();
        logsList.push({
          id: dDoc.id,
          date: dData.date || 'Inconnu',
          deletedBy: dData.deletedBy || 'Inconnu',
          deletedAt: dData.deletedAt || '',
          details: dData.details || ''
        });
      });
      // Sort logs by deletedAt descending
      logsList.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
      setDeletedLogs(logsList);
    }, (err) => {
      console.warn("Permission logs on deleted_plannings_log:", err.message);
    });

    return () => unsubDelLogs();
  }, [profile]);

  // Sync Excel grid content whenever selected date, shift, or catalogs change
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // employees/engines volontairement exclus : non utilisés dans loadPlanningWorkbook, leur présence
  // causait un écrasement silencieux de la saisie en cours à chaque mise à jour de ces collections ailleurs dans l'app.
  useEffect(() => {
    setDuplicatedFromDayData(null);
    setIsEcartAccepted(false);
    loadPlanningWorkbook();
  }, [selectedDate, selectedPost, chantiers, platformSettings]);

  // Realtime subscription to modification requests subcollection for the selected day
  useEffect(() => {
    if (!selectedDate) {
      setModRequests([]);
      return;
    }
    const q = collection(db, 'daily_planning_sheets', getDocId(activeSiteId, selectedDate), 'modification_requests');
    const unsub = onSnapshot(q, (snapshot) => {
      const list: any[] = [];
      snapshot.forEach(docSnap => {
        list.push({ id: docSnap.id, ...docSnap.data() });
      });
      setModRequests(list);
    }, (err) => {
      console.error("Error listening modification_requests subcollection :", err);
    });
    return () => unsub();
  }, [selectedDate, activeSiteId]);

  const loadPlanningWorkbook = async () => {
    setLoading(true);
    try {
      const docRef = doc(db, 'daily_planning_sheets', getDocId(activeSiteId, selectedDate));
      const docSnap = await getDoc(docRef);

      // Check for newer local draft
      let firestoreSavedAt = 0;
      if (docSnap.exists()) {
        const docData = docSnap.data();
        const lastMod = docData.lastModifiedAt || docData.savedAt || docData.timestamp;
        if (lastMod) {
          firestoreSavedAt = new Date(lastMod).getTime();
        }
      }

      const draftKey = `planning_draft_${selectedDate}`;
      const localDraftStr = localStorage.getItem(draftKey);
      if (localDraftStr) {
        try {
          const draft = JSON.parse(localDraftStr);
          const draftSavedAt = draft.savedAt ? new Date(draft.savedAt).getTime() : 0;
          if (draftSavedAt > firestoreSavedAt) {
            setDraftAvailable({
              savedAt: draft.savedAt,
              data: draft
            });
          }
        } catch (e) {
          console.warn("Error parsing local draft:", e);
        }
      }

      const loadedSectorChiefs = docSnap.exists() ? (docSnap.data().sectorChiefs || {}) : {};
      const finalSectorChiefs = {
        'Poste 1': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '', ...loadedSectorChiefs['Poste 1'] },
        'Poste 2': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '', ...loadedSectorChiefs['Poste 2'] },
        'Poste 3': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '', ...loadedSectorChiefs['Poste 3'] }
      };
      setSectorChiefs(finalSectorChiefs);

      const loadedSectorBoutefeus = docSnap.exists() ? (docSnap.data().sectorBoutefeus || {}) : {};
      const finalSectorBoutefeus = {
        'Poste 1': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '', ...loadedSectorBoutefeus['Poste 1'] },
        'Poste 2': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '', ...loadedSectorBoutefeus['Poste 2'] },
        'Poste 3': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '', ...loadedSectorBoutefeus['Poste 3'] }
      };
      setSectorBoutefeus(finalSectorBoutefeus);

      const loadedSectorBoutefeuTasks = docSnap.exists() ? (docSnap.data().sectorBoutefeuTasks || {}) : {};
      const finalSectorBoutefeuTasks = {
        'Poste 1': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '', ...loadedSectorBoutefeuTasks['Poste 1'] },
        'Poste 2': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '', ...loadedSectorBoutefeuTasks['Poste 2'] },
        'Poste 3': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '', ...loadedSectorBoutefeuTasks['Poste 3'] }
      };
      setSectorBoutefeuTasks(finalSectorBoutefeuTasks);

      const loadedMinageByPost: Record<'Poste 1' | 'Poste 2' | 'Poste 3', ExcelMinage[]> = { 'Poste 1': [], 'Poste 2': [], 'Poste 3': [] };
      const loadedDeblayageByPost: Record<'Poste 1' | 'Poste 2' | 'Poste 3', ExcelDeblayage[]> = { 'Poste 1': [], 'Poste 2': [], 'Poste 3': [] };
      const loadedBoulonnageByPost: Record<'Poste 1' | 'Poste 2' | 'Poste 3', ExcelBoulonnage[]> = { 'Poste 1': [], 'Poste 2': [], 'Poste 3': [] };
      const loadedExtractionByPost: Record<'Poste 1' | 'Poste 2' | 'Poste 3', ExcelExtraction[]> = { 'Poste 1': [], 'Poste 2': [], 'Poste 3': [] };
      const loadedMaintenanceByPost: Record<'Poste 1' | 'Poste 2' | 'Poste 3', ExcelMaintenance[]> = { 'Poste 1': [], 'Poste 2': [], 'Poste 3': [] };

      const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];

      if (docSnap.exists()) {
        const docData = docSnap.data();
        setIsPlanningSavedInDb(true);
        setSignatureInfo({
          savedBy: docData.savedBy || docData.operator,
          savedAt: docData.savedAt || docData.timestamp,
          lastModifiedBy: docData.lastModifiedBy || docData.operator,
          lastModifiedAt: docData.lastModifiedAt || docData.timestamp
        });
        if (docData.status === 'valide' || docData.validatedAt) {
          setValidationInfo({
            validatedBy: docData.validatedBy,
            validatedByUid: docData.validatedByUid,
            validatedAt: docData.validatedAt,
            status: docData.status
          });
        } else {
          setValidationInfo(null);
        }
        posts.forEach(p => {
          const pk = p === 'Poste 1' ? 'poste1' : p === 'Poste 2' ? 'poste2' : 'poste3';
          const pData = docData.postes?.[pk];
          const currentDefaults = POST_HOURS[p];
          loadedMinageByPost[p] = ensureMinimumRows(pData?.minage || [], 'minage', p, chantiers, platformSettings);
          loadedDeblayageByPost[p] = ensureMinimumRows(pData?.deblayage || [], 'deblayage', p, chantiers, platformSettings);
          loadedBoulonnageByPost[p] = ensureMinimumRows(pData?.boulonnage || [], 'boulonnage', p, chantiers, platformSettings);
          loadedExtractionByPost[p] = sanitizeExtractionRows(pData?.extraction, currentDefaults, getWagonsTargetForDate(platformSettings, selectedDate));
          loadedMaintenanceByPost[p] = pData?.maintenance || [];
          if (loadedMaintenanceByPost[p].length === 0) {
            loadedMaintenanceByPost[p] = getDefaultMaintenanceRows(p);
          }
        });

        savedContentRef.current = buildContentSignature(
          loadedMinageByPost, loadedDeblayageByPost, loadedBoulonnageByPost,
          loadedExtractionByPost, loadedMaintenanceByPost,
          finalSectorChiefs, finalSectorBoutefeus, finalSectorBoutefeuTasks
        );

        setMinageRowsByPost(loadedMinageByPost);
        setDeblayageRowsByPost(loadedDeblayageByPost);
        setBoulonnageRowsByPost(loadedBoulonnageByPost);
        setExtractionRowsByPost(loadedExtractionByPost);
        setMaintenanceRowsByPost(loadedMaintenanceByPost);
        setLoading(false);
        return;
      }

      // If doc Snap does not exist, build templates
      posts.forEach(p => {
        loadedMinageByPost[p] = ensureMinimumRows([], 'minage', p, chantiers, platformSettings);
        loadedDeblayageByPost[p] = ensureMinimumRows([], 'deblayage', p, chantiers, platformSettings).map(row => ({
          ...row,
          hoursWorked: POST_HOURS[p].duration
        }));
        loadedBoulonnageByPost[p] = ensureMinimumRows([], 'boulonnage', p, chantiers, platformSettings);
        loadedExtractionByPost[p] = getDefaultExtractionRows(p);
        loadedMaintenanceByPost[p] = getDefaultMaintenanceRows(p);
      });

      savedContentRef.current = buildContentSignature(
        loadedMinageByPost, loadedDeblayageByPost, loadedBoulonnageByPost,
        loadedExtractionByPost, loadedMaintenanceByPost,
        finalSectorChiefs, finalSectorBoutefeus, finalSectorBoutefeuTasks
      );

      setMinageRowsByPost(loadedMinageByPost);
      setDeblayageRowsByPost(loadedDeblayageByPost);
      setBoulonnageRowsByPost(loadedBoulonnageByPost);
      setExtractionRowsByPost(loadedExtractionByPost);
      setMaintenanceRowsByPost(loadedMaintenanceByPost);
      setSignatureInfo(null);
      setValidationInfo(null);
      setIsPlanningSavedInDb(false);
    } catch (err) {
      console.error("Erreur de chargement du classeur : ", err);
    } finally {
      setLoading(false);
    }
  };

  const restoreLocalDraft = () => {
    if (!draftAvailable) return;
    const { data } = draftAvailable;
    try {
      if (data.minageRowsByPost) setMinageRowsByPost(data.minageRowsByPost);
      if (data.deblayageRowsByPost) setDeblayageRowsByPost(data.deblayageRowsByPost);
      if (data.boulonnageRowsByPost) setBoulonnageRowsByPost(data.boulonnageRowsByPost);
      if (data.extractionRowsByPost) setExtractionRowsByPost(data.extractionRowsByPost);
      if (data.maintenanceRowsByPost) setMaintenanceRowsByPost(data.maintenanceRowsByPost);
      if (data.sectorChiefs) setSectorChiefs(data.sectorChiefs);
      if (data.sectorBoutefeus) setSectorBoutefeus(data.sectorBoutefeus);
      if (data.sectorBoutefeuTasks) setSectorBoutefeuTasks(data.sectorBoutefeuTasks);
      
      setLastAutosaveTime(new Date(data.savedAt));
      setDraftAvailable(null);
      safeAlert("📥 Le brouillon local a été restauré avec succès ! N'oubliez pas de cliquer sur 'Graver' pour l'enregistrer durablement.", "Planification SMI", "success");
    } catch (err) {
      console.error("Error restoring draft:", err);
      safeAlert("Échec de la restauration du brouillon.", "Planification SMI", "error");
    }
  };

  const discardLocalDraft = () => {
    const draftKey = `planning_draft_${selectedDate}`;
    localStorage.removeItem(draftKey);
    setDraftAvailable(null);
  };

  // Personnel lookup helper — index O(1) mémoïsé (clé = matricule en MAJUSCULES, employés actifs uniquement)
  const activeEmployeesByMatricule = useMemo(() => {
    const map = new Map<string, any>();
    for (const e of employees) {
      if (e?.status === 'actif' && e?.matricule) {
        map.set(String(e.matricule).toUpperCase(), e);
      }
    }
    return map;
  }, [employees]);

  const getEmployeeName = (matricule: string) => {
    if (!matricule) return '';
    const emp = activeEmployeesByMatricule.get(String(matricule).trim().toUpperCase());
    return emp ? `${emp.nom} ${emp.prenom} (${emp.fonction})` : '';
  };

  // Index O(1) mémoïsé des chantiers par id (utilisé dans le rendu des grilles)
  const chantiersById = useMemo(() => {
    const map = new Map<string, any>();
    for (const c of chantiers) {
      if (c?.id) map.set(c.id, c);
    }
    return map;
  }, [chantiers]);

  // Totaux d'explosifs par poste — pré-calculés (évite 3 reduce par rendu dans la boucle d'affichage)
  const explosifsTotauxParPoste = useMemo(() => {
    const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
    const res: Record<string, { anfo: number; tovex: number; amorces: number }> = {};
    for (const p of posts) {
      const rows = minageRowsByPost[p] || [];
      res[p] = {
        anfo: rows.reduce((sum, r) => sum + (Number(r.anfo) || 0), 0),
        tovex: rows.reduce((sum, r) => sum + (Number(r.tovex) || 0), 0),
        amorces: rows.reduce((sum, r) => sum + (Number(r.ammorces) || 0), 0),
      };
    }
    return res;
  }, [minageRowsByPost]);

  const handleKeyDown = (e: React.KeyboardEvent<any>) => {
    const isEnter = e.key === 'Enter';
    const isTab = e.key === 'Tab';
    const isArrowUp = e.key === 'ArrowUp';
    const isArrowDown = e.key === 'ArrowDown';
    const isArrowLeft = e.key === 'ArrowLeft';
    const isArrowRight = e.key === 'ArrowRight';

    if (!isEnter && !isTab && !isArrowUp && !isArrowDown && !isArrowLeft && !isArrowRight) {
      return; 
    }

    const currentInput = e.target as HTMLInputElement | HTMLSelectElement;
    if (!currentInput) return;

    // Support number increments with arrow keys ONLY if it's a number type, unless we explicitly want Row navigation
    const isNumberInput = currentInput instanceof HTMLInputElement && currentInput.type === 'number';
    if (isNumberInput && (isArrowUp || isArrowDown)) {
      if (!e.shiftKey) {
        return;
      }
    }

    // Fast coordinate table grid resolution
    const currentTd = currentInput.closest('td');
    const currentTr = currentInput.closest('tr');
    const table = currentTr?.closest('table');

    if (currentTd && currentTr && table) {
      // Arrow keys/Enter/Tab grid cell navigation
      const trList = Array.from(table.querySelectorAll('tbody tr')) as HTMLTableRowElement[];
      const rowIndex = trList.indexOf(currentTr);
      const colCells = Array.from(currentTr.querySelectorAll('td')) as HTMLTableCellElement[];
      const colIndex = colCells.indexOf(currentTd);

      if (isArrowDown || isEnter) {
        e.preventDefault();
        let nextRowIndex = rowIndex + 1;
        let focused = false;
        while (nextRowIndex < trList.length) {
          const nextTr = trList[nextRowIndex];
          const nextTdList = Array.from(nextTr.querySelectorAll('td')) as HTMLTableCellElement[];
          const nextTd = nextTdList[colIndex];
          if (nextTd) {
            const tgt = nextTd.querySelector('input:not([disabled]), select:not([disabled])') as HTMLInputElement | HTMLSelectElement;
            if (tgt) {
              tgt.focus();
              if (tgt instanceof HTMLInputElement) tgt.select();
              focused = true;
              break;
            }
          }
          nextRowIndex++;
        }
        return;
      } else if (isArrowUp) {
        e.preventDefault();
        let prevRowIndex = rowIndex - 1;
        while (prevRowIndex >= 0) {
          const prevTr = trList[prevRowIndex];
          const prevTdList = Array.from(prevTr.querySelectorAll('td')) as HTMLTableCellElement[];
          const prevTd = prevTdList[colIndex];
          if (prevTd) {
            const tgt = prevTd.querySelector('input:not([disabled]), select:not([disabled])') as HTMLInputElement | HTMLSelectElement;
            if (tgt) {
              tgt.focus();
              if (tgt instanceof HTMLInputElement) tgt.select();
              break;
            }
          }
          prevRowIndex--;
        }
        return;
      } else if (isArrowRight) {
        const shouldMove = currentInput instanceof HTMLSelectElement || 
                           (currentInput instanceof HTMLInputElement && 
                            (!currentInput.value || currentInput.selectionStart === currentInput.value.length));
        if (shouldMove) {
          e.preventDefault();
          let nextColIndex = colIndex + 1;
          while (nextColIndex < colCells.length) {
            const nextTd = colCells[nextColIndex];
            const tgt = nextTd?.querySelector('input:not([disabled]), select:not([disabled])') as HTMLInputElement | HTMLSelectElement;
            if (tgt) {
              tgt.focus();
              if (tgt instanceof HTMLInputElement) tgt.select();
              break;
            }
            nextColIndex++;
          }
        }
        return;
      } else if (isArrowLeft) {
        const shouldMove = currentInput instanceof HTMLSelectElement || 
                           (currentInput instanceof HTMLInputElement && 
                            (!currentInput.value || currentInput.selectionStart === 0));
        if (shouldMove) {
          e.preventDefault();
          let prevColIndex = colIndex - 1;
          while (prevColIndex >= 0) {
            const prevTd = colCells[prevColIndex];
            const tgt = prevTd?.querySelector('input:not([disabled]), select:not([disabled])') as HTMLInputElement | HTMLSelectElement;
            if (tgt) {
              tgt.focus();
              if (tgt instanceof HTMLInputElement) tgt.select();
              break;
            }
            prevColIndex--;
          }
        }
        return;
      }
    }

    // Standard linear sequential input transition if not in structure or for Tab / Shift+Tab keys
    if (isTab || isEnter || isArrowDown || isArrowUp) {
      e.preventDefault();
      const container = currentInput.closest('[data-card-container="true"]') || currentInput.closest('tbody') || currentInput.closest('table') || document.body;
      const inputs = Array.from(
        container.querySelectorAll('input:not([disabled]), select:not([disabled])')
      ) as HTMLElement[];
      const idx = inputs.indexOf(currentInput);
      if (idx !== -1) {
        const isReverse = e.shiftKey || isArrowUp;
        const nextIdx = isReverse ? idx - 1 : idx + 1;
        if (nextIdx >= 0 && nextIdx < inputs.length) {
          inputs[nextIdx].focus();
          if (inputs[nextIdx] instanceof HTMLInputElement) {
            (inputs[nextIdx] as HTMLInputElement).select();
          }
        }
      }
    }
  };

  // Cell state modifier handlers
  const handleToggleManualOverride = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => {
    const clone = [...(minageRowsByPost[post] || [])];
    if (!clone[flatIdx]) return;
    const oldVal = clone[flatIdx].explosivesManualOverride;
    clone[flatIdx].explosivesManualOverride = !oldVal;
    
    if (oldVal) {
      // Repasser en automatique, relancer compute
      clone[flatIdx] = recalculateExplosivesIfNeeded(clone[flatIdx], platformSettings);
    }
    setMinageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

  const updateMinageCell = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelMinage, value: any) => {
    const originalRows = minageRowsByPost[post] || [];

    const clone = [...originalRows];
    if (!clone[index]) return;
    clone[index] = { ...clone[index], [field]: value };
    
    if (field === 'chantierId') {
      const selectedChantier = chantiers.find(c => c.id === value);
      if (selectedChantier) {
        const sizeVal: 9 | 12 = selectedChantier.galleryType === '9m2' ? 9 : 12;
        clone[index].gallerySize = sizeVal;
      }
      // Une galerie = une seule volée par poste : le métrage correspond toujours à 1 volée.
      const advanceFactor = clone[index].barType === '2.4m' 
        ? (platformSettings?.advance_24m ?? 2.3) 
        : (platformSettings?.advance_18m ?? 1.7);
      clone[index].meterage = advanceFactor;
    }
    if (field === 'chiefMatricule') {
      const emp = employees.find(e => e.matricule?.toUpperCase() === String(value).trim().toUpperCase());
      clone[index].chiefName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'minerMatricule') {
      const emp = employees.find(e => e.matricule?.toUpperCase() === String(value).trim().toUpperCase());
      clone[index].minerName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'assistantMatricule') {
      const emp = employees.find(e => e.matricule?.toUpperCase() === String(value).trim().toUpperCase());
      clone[index].assistantName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }



    if (field === 'barType') {
      const newBarType = value as '1.8m' | '2.4m';
      clone[index].barType = newBarType;
      // Une galerie = une seule volée par poste : le métrage correspond toujours à 1 volée.
      const advanceFactor = newBarType === '2.4m' ? (platformSettings?.advance_24m ?? 2.3) : (platformSettings?.advance_18m ?? 1.7);
      clone[index].meterage = advanceFactor;
    }

    // Cleanly and dynamically recalculate explosives of the targeted row based on activity
    clone[index] = recalculateExplosivesIfNeeded(clone[index], platformSettings);

    setMinageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

  const updateDeblayageCell = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelDeblayage, value: any) => {
    const clone = [...(deblayageRowsByPost[post] || [])];
    if (!clone[index]) return;
    clone[index] = { ...clone[index], [field]: value };

    if (field === 'driverMatricule') {
      const emp = employees.find(e => e.matricule?.toUpperCase() === String(value).trim().toUpperCase());
      clone[index].driverName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'engineId') {
      clone[index].engineCode = String(value);
      // Si des godets sont déjà saisies, recalculer le volume avec la nouvelle capacité
      if (Number(clone[index].godets) > 0) {
        const bucketCapacity = getBucketCapacity(String(value), platformSettings?.lhdBucketCapacities);
        clone[index].volumeEstimated = Number(clone[index].godets) * bucketCapacity;
      }
    }
    if (field === 'godets') {
      const engineCode = clone[index].engineCode || '';
      const bucketCapacity = getBucketCapacity(engineCode, platformSettings?.lhdBucketCapacities);
      clone[index].volumeEstimated = Number(value) * bucketCapacity;
    }
    setDeblayageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

  const updateExtractionCell = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelExtraction, value: any) => {
    const clone = [...(extractionRowsByPost[post] || [])];
    if (!clone[index]) return;
    clone[index] = { ...clone[index], [field]: value };
    setExtractionRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

  const updateMaintenanceCell = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelMaintenance, value: any) => {
    const clone = [...(maintenanceRowsByPost[post] || [])];
    if (!clone[index]) return;
    clone[index] = { ...clone[index], [field]: value };

    if (field === 'agentMatricule') {
      const emp = employees.find(e => e.matricule?.toUpperCase() === String(value).trim().toUpperCase());
      clone[index].agentName = emp ? `${emp.nom} ${emp.prenom}` : 'Inconnu';
    }
    if (field === 'engineId') {
      clone[index].engineCode = String(value);
    }
    setMaintenanceRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

  const addRowToMaintenance = (post: 'Poste 1' | 'Poste 2' | 'Poste 3') => {
    const currentRows = maintenanceRowsByPost[post] || [];
    const newIdx = currentRows.filter(r => r.roleLabel.startsWith('MÉCANICIEN')).length + 1;
    const newRow: ExcelMaintenance = {
      roleLabel: `MÉCANICIEN ${newIdx}`,
      agentMatricule: '',
      agentName: '',
      engineId: '',
      engineCode: '',
      hoursSpent: 3,
      workDescription: ''
    };
    setMaintenanceRowsByPost(prev => ({
      ...prev,
      [post]: [...currentRows, newRow]
    }));
  };

  const deleteMaintenanceRowAt = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number) => {
    setMaintenanceRowsByPost(prev => ({
      ...prev,
      [post]: prev[post].filter((_, idx) => idx !== index)
    }));
  };

  const getMobilisedMatricules = () => {
    const list: { matricule: string; name: string; role: string; sheet: string; location: string }[] = [];
    const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];

    posts.forEach(p => {
      minageRowsByPost[p].forEach((r, i) => {
        const minageChantierName = chantiers.find(c => c.id === r.chantierId)?.name || `Ligne ${i + 1}`;
        // Sector/Post Chiefs are excluded from mobilization checks to ignore duplicate warnings
        if (r.minerMatricule) {
          list.push({ matricule: r.minerMatricule.trim().toUpperCase(), name: r.minerName, role: 'Mineur', sheet: `Minage (${p})`, location: minageChantierName });
        }
        if (r.assistantMatricule) {
          list.push({ matricule: r.assistantMatricule.trim().toUpperCase(), name: r.assistantName, role: 'Aide Mineur', sheet: `Minage (${p})`, location: minageChantierName });
        }
      });

      deblayageRowsByPost[p].forEach((r, i) => {
        const deblayageChantierName = chantiers.find(c => c.id === r.chantierId)?.name || `Ligne ${i + 1}`;
        if (r.driverMatricule) {
          list.push({ matricule: r.driverMatricule.trim().toUpperCase(), name: r.driverName, role: 'Conducteur', sheet: `Déblayage (${p})`, location: deblayageChantierName });
        }
      });

      const extRows = extractionRowsByPost[p] || [];
      extRows.forEach((r) => {
        const loc = 'Bure N340';
        if (r.treuilliste) {
          list.push({ matricule: r.treuilliste.trim().toUpperCase(), name: getEmployeeName(r.treuilliste).split(' (')[0], role: 'Treuilliste', sheet: `Extraction (${p})`, location: loc });
        }
        if (r.equipier1) {
          list.push({ matricule: r.equipier1.trim().toUpperCase(), name: getEmployeeName(r.equipier1).split(' (')[0], role: 'Équipier 1', sheet: `Extraction (${p})`, location: loc });
        }
        if (r.equipier2) {
          list.push({ matricule: r.equipier2.trim().toUpperCase(), name: getEmployeeName(r.equipier2).split(' (')[0], role: 'Équipier 2', sheet: `Extraction (${p})`, location: loc });
        }
        if (r.equipier3) {
          list.push({ matricule: r.equipier3.trim().toUpperCase(), name: getEmployeeName(r.equipier3).split(' (')[0], role: 'Équipier 3', sheet: `Extraction (${p})`, location: loc });
        }
        if (r.equipier4) {
          list.push({ matricule: r.equipier4.trim().toUpperCase(), name: getEmployeeName(r.equipier4).split(' (')[0], role: 'Équipier 4', sheet: `Extraction (${p})`, location: loc });
        }
      });

      const maintRows = maintenanceRowsByPost[p] || [];
      maintRows.forEach((r) => {
        if (r.agentMatricule) {
          list.push({ matricule: r.agentMatricule.trim().toUpperCase(), name: r.agentName, role: r.roleLabel, sheet: `Maintenance (${p})`, location: r.engineCode || 'Fixe' });
        }
      });

      const boulRows = boulonnageRowsByPost[p] || [];
      boulRows.forEach((r, i) => {
        const boulChantierName = chantiers.find(c => c.id === r.chantierId)?.name || `Ligne ${i + 1}`;
        if (r.minerMatricule) {
          list.push({ matricule: r.minerMatricule.trim().toUpperCase(), name: r.minerName, role: 'Mineur (Boulonnage)', sheet: `Boulonnage (${p})`, location: boulChantierName });
        }
        if (r.assistantMatricule) {
          list.push({ matricule: r.assistantMatricule.trim().toUpperCase(), name: r.assistantName, role: 'Aide Mineur (Boulonnage)', sheet: `Boulonnage (${p})`, location: boulChantierName });
        }
      });
    });

    return list;
  };

  const addRowToBoulonnageSector = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', sec: string) => {
    const currentRows = boulonnageRowsByPost[post] || [];
    let lastIndex = -1;
    for (let i = 0; i < currentRows.length; i++) {
      if (currentRows[i].sectorGroup === sec) {
        lastIndex = i;
      }
    }

    const newRow: ExcelBoulonnage = {
      chantierId: '', minerMatricule: '', minerName: '', assistantMatricule: '', assistantName: '',
      type: 'Boulonnage', plannedBolts: 20, realBolts: 0, hasGrillage: false, grillageQuantity: 0, remarks: '',
      sectorGroup: sec
    };

    const clone = [...currentRows];
    if (lastIndex !== -1) {
      clone.splice(lastIndex + 1, 0, newRow);
    } else {
      clone.push(newRow);
    }
    setBoulonnageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

  const isBoulonnageRowRemovable = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => {
    const currentRows = boulonnageRowsByPost[post] || [];
    return !!currentRows[flatIdx];
  };

  const deleteBoulonnageRowAt = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => {
    setBoulonnageRowsByPost(prev => ({
      ...prev,
      [post]: prev[post].filter((_, idx) => idx !== flatIdx)
    }));
  };

  const addBoltingForSector = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', sector: string) => {
    addRowToBoulonnageSector(post, sector);
    setActiveSheetTab('boulonnage');
    safeAlert(`Ligne de boulonnage ajoutée pour le secteur ${sector} (${post}). Remplissez l'équipe et le chantier sur l'onglet Boulonnage.`, "Boulonnage Secteur", "success");
  };

  const updateBoulonnageCell = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelBoulonnage, value: any) => {
    const originalRows = boulonnageRowsByPost[post] || [];
    const clone = [...originalRows];
    if (!clone[index]) return;
    
    let updatedRow = { ...clone[index], [field]: value };
    if (field === 'minerMatricule' || field === 'assistantMatricule') {
      const emp = employees.find(e => e.matricule?.toUpperCase() === String(value).trim().toUpperCase());
      const nameField = field === 'minerMatricule' ? 'minerName' : 'assistantName';
      updatedRow[nameField] = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    
    if (field === 'type') {
      if (value === 'Soutenement') {
        updatedRow.hasGrillage = true;
        updatedRow.grillageQuantity = 1;
      } else {
        updatedRow.hasGrillage = false;
        updatedRow.grillageQuantity = 0;
      }
    }
    
    clone[index] = updatedRow;
    setBoulonnageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

  const addRowToMinageSector = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', sec: string) => {
    const currentRows = minageRowsByPost[post] || [];
    let lastIndex = -1;
    for (let i = 0; i < currentRows.length; i++) {
      if (currentRows[i].sectorGroup === sec) {
        lastIndex = i;
      }
    }

    const newRow: ExcelMinage = recalculateExplosivesIfNeeded({
      chantierId: '', chiefMatricule: '', chiefName: '', minerMatricule: '', minerName: '',
      assistantMatricule: '', assistantName: '', gallerySize: 12, plannedHoles: 0, realHoles: 0,
      realRounds: 1, barType: '1.8m', meterage: platformSettings?.advance_18m ?? 1.7, anfo: 0, tovex: 0, ammorces: 0, remarks: '',
      sectorGroup: sec, explosivesManualOverride: false
    }, platformSettings);

    const clone = [...currentRows];
    if (lastIndex !== -1) {
      clone.splice(lastIndex + 1, 0, newRow);
    } else {
      clone.push(newRow);
    }
    setMinageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

  const isMinageRowRemovable = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => {
    const currentRows = minageRowsByPost[post] || [];
    const row = currentRows[flatIdx];
    if (!row) return false;
    const sec = row.sectorGroup || 'Autres / Non classés';
    const sectorIndices = currentRows
      .map((r, i) => r.sectorGroup === sec ? i : -1)
      .filter(i => i !== -1);
      
    return sectorIndices.length > 1;
  };

  const deleteMinageRowAt = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => {
    setMinageRowsByPost(prev => {
      const rows = [...(prev[post] || [])];
      if (!rows[flatIdx]) return prev;
      rows.splice(flatIdx, 1);
      return {
        ...prev,
        [post]: rows
      };
    });
  };

  const addRowToDeblayageSector = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', sec: string) => {
    const currentRows = deblayageRowsByPost[post] || [];
    let lastIndex = -1;
    for (let i = 0; i < currentRows.length; i++) {
      if (currentRows[i].sectorGroup === sec) {
        lastIndex = i;
      }
    }

    const newRow: ExcelDeblayage = {
      chantierId: '', driverMatricule: '', driverName: '', engineId: '', engineCode: '',
      godets: 0, volumeEstimated: 0, hoursWorked: POST_HOURS[post].duration, remarks: '',
      sectorGroup: sec
    };

    const clone = [...currentRows];
    if (lastIndex !== -1) {
      clone.splice(lastIndex + 1, 0, newRow);
    } else {
      clone.push(newRow);
    }
    setDeblayageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

  const addStockRowToDeblayageSector = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', sec: string) => {
    const currentRows = deblayageRowsByPost[post] || [];
    let lastIndex = -1;
    for (let i = 0; i < currentRows.length; i++) {
      if (currentRows[i].sectorGroup === sec) {
        lastIndex = i;
      }
    }

    const newRow: ExcelDeblayage = {
      chantierId: 'stock_TAILLE_STK',
      driverMatricule: '', driverName: '', engineId: '', engineCode: '',
      godets: 0, volumeEstimated: 0, hoursWorked: POST_HOURS[post].duration, remarks: 'Déblayage et nettoyage du stockage',
      sectorGroup: sec
    };

    const clone = [...currentRows];
    if (lastIndex !== -1) {
      clone.splice(lastIndex + 1, 0, newRow);
    } else {
      clone.push(newRow);
    }
    setDeblayageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

  const addGoulouteRowToDeblayageSector = (post: 'Poste 1' | 'Poste 2' | 'Poste 3') => {
    const sec = 'Imiter Est';
    const currentRows = deblayageRowsByPost[post] || [];
    let lastIndex = -1;
    for (let i = 0; i < currentRows.length; i++) {
      if (currentRows[i].sectorGroup === sec) lastIndex = i;
    }
    const newRow: ExcelDeblayage = {
      chantierId: 'goulotte_BURE',
      driverMatricule: '', driverName: '', engineId: '', engineCode: '',
      godets: 0, volumeEstimated: 0, hoursWorked: POST_HOURS[post].duration,
      remarks: 'Remplissage de la goulotte',
      sectorGroup: sec
    };
    const clone = [...currentRows];
    if (lastIndex !== -1) clone.splice(lastIndex + 1, 0, newRow);
    else clone.push(newRow);
    setDeblayageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

  const addFosseRowToDeblayageSector = (post: 'Poste 1' | 'Poste 2' | 'Poste 3') => {
    const sec = 'Imiter Est';
    const currentRows = deblayageRowsByPost[post] || [];
    let lastIndex = -1;
    for (let i = 0; i < currentRows.length; i++) {
      if (currentRows[i].sectorGroup === sec) lastIndex = i;
    }
    const newRow: ExcelDeblayage = {
      chantierId: 'fosse_BURE',
      driverMatricule: '', driverName: '', engineId: '', engineCode: '',
      godets: 0, volumeEstimated: 0, hoursWorked: POST_HOURS[post].duration,
      remarks: 'Déblayage de la fosse',
      sectorGroup: sec
    };
    const clone = [...currentRows];
    if (lastIndex !== -1) clone.splice(lastIndex + 1, 0, newRow);
    else clone.push(newRow);
    setDeblayageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

  const isDeblayageRowRemovable = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => {
    const currentRows = deblayageRowsByPost[post] || [];
    const row = currentRows[flatIdx];
    if (!row) return false;
    // Les activités spéciales de Bure sont toujours supprimables (ajouts purement optionnels)
    if (row.chantierId === 'goulotte_BURE' || row.chantierId === 'fosse_BURE') return true;
    const sec = row.sectorGroup || 'Autres / Non classés';
    
    const sectorIndices = currentRows
      .map((r, i) => r.sectorGroup === sec ? i : -1)
      .filter(i => i !== -1);
      
    return sectorIndices.length > 1;
  };

  const deleteDeblayageRowAt = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => {
    setDeblayageRowsByPost(prev => ({
      ...prev,
      [post]: prev[post].filter((_, idx) => idx !== flatIdx)
    }));
  };

  const triggerDuplicatePreviousDay = () => {
    const parts = selectedDate.split('-');
    if (parts.length !== 3) {
      safeAlert("Date non valide.", "Planification SMI", "error");
      return;
    }
    const sourceDateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    
    // Check if the selected target date is a Monday (1)
    if (sourceDateObj.getDay() === 1) {
      safeAlert("⚠️ Les lundis, la composition des équipes et la rotation des postes changent de manière réglementaire à SMI Imiter. La planification du lundi doit impérativement être configurée manuellement. La duplication du dimanche vers le lundi est désactivée.", "Planification SMI", "info");
      return;
    }

    const targetDateObj = addDays(sourceDateObj, -1);
    const yDateStr = format(targetDateObj, 'yyyy-MM-dd');
    setYesterdayDateStr(yDateStr);
    setIsDuplicationWarningModalOpen(true);
  };

  const confirmDuplicateYesterday = async () => {
    setIsDuplicationWarningModalOpen(false);
    setLoading(true);
    try {
      const docRef = doc(db, 'daily_planning_sheets', getDocId(activeSiteId, yesterdayDateStr));
      const docSnap = await getDoc(docRef);

      if (!docSnap.exists()) {
        safeAlert(`Aucune planification trouvée pour le jour précédent (J-1 : ${yesterdayDateStr}).`, "Planification SMI", "info");
        setLoading(false);
        return;
      }

      const docData = docSnap.data();

      // Store fetched raw data for real-time difference engine
      setDuplicatedFromDayData(docData);
      setIsEcartAccepted(false);

      const clonedMinage: Record<'Poste 1' | 'Poste 2' | 'Poste 3', ExcelMinage[]> = { 'Poste 1': [], 'Poste 2': [], 'Poste 3': [] };
      const clonedDeblayage: Record<'Poste 1' | 'Poste 2' | 'Poste 3', ExcelDeblayage[]> = { 'Poste 1': [], 'Poste 2': [], 'Poste 3': [] };
      const clonedBoulonnage: Record<'Poste 1' | 'Poste 2' | 'Poste 3', ExcelBoulonnage[]> = { 'Poste 1': [], 'Poste 2': [], 'Poste 3': [] };
      const clonedExtraction: Record<'Poste 1' | 'Poste 2' | 'Poste 3', ExcelExtraction[]> = { 'Poste 1': [], 'Poste 2': [], 'Poste 3': [] };
      const clonedMaintenance: Record<'Poste 1' | 'Poste 2' | 'Poste 3', ExcelMaintenance[]> = { 'Poste 1': [], 'Poste 2': [], 'Poste 3': [] };
      const clonedSectorChiefs: Record<'Poste 1' | 'Poste 2' | 'Poste 3', Record<'Imiter 2' | 'Imiter 1' | 'Imiter Est', string>> = {
        'Poste 1': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' },
        'Poste 2': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' },
        'Poste 3': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' }
      };
      const clonedSectorBoutefeus: Record<'Poste 1' | 'Poste 2' | 'Poste 3', Record<'Imiter 2' | 'Imiter 1' | 'Imiter Est', string>> = {
        'Poste 1': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' },
        'Poste 2': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' },
        'Poste 3': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' }
      };
      const clonedSectorBoutefeuTasks: Record<'Poste 1' | 'Poste 2' | 'Poste 3', Record<'Imiter 2' | 'Imiter 1' | 'Imiter Est', string>> = {
        'Poste 1': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' },
        'Poste 2': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' },
        'Poste 3': { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' }
      };

      const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
      const dbPostMapping = {
        'Poste 1': 'poste1',
        'Poste 2': 'poste2',
        'Poste 3': 'poste3'
      };

      posts.forEach(p => {
        const srcKey = dbPostMapping[p];
        const srcData = docData.postes?.[srcKey];
        if (srcData) {
          // Clone Minage direct - safely preserving existing cached names if lookup fails
          clonedMinage[p] = (srcData.minage || []).map((row: ExcelMinage) => {
            const finalRow = { ...row };
            if (row.chiefMatricule) {
              const emp = employees.find(e => e.matricule?.toUpperCase() === row.chiefMatricule.toUpperCase());
              finalRow.chiefName = emp ? `${emp.nom} ${emp.prenom}` : (row.chiefName || 'Inconnu');
            }
            if (row.minerMatricule) {
              const emp = employees.find(e => e.matricule?.toUpperCase() === row.minerMatricule.toUpperCase());
              finalRow.minerName = emp ? `${emp.nom} ${emp.prenom}` : (row.minerName || 'Inconnu');
            }
            if (row.assistantMatricule) {
              const emp = employees.find(e => e.matricule?.toUpperCase() === row.assistantMatricule.toUpperCase());
              finalRow.assistantName = emp ? `${emp.nom} ${emp.prenom}` : (row.assistantName || 'Inconnu');
            }
            return finalRow;
          });
          clonedMinage[p] = ensureMinimumRows(clonedMinage[p], 'minage', p, chantiers, platformSettings);

          // Clone Deblayage direct - safely preserving existing driver names
          clonedDeblayage[p] = (srcData.deblayage || []).map((row: ExcelDeblayage) => {
            const finalRow = { ...row };
            if (row.driverMatricule) {
              const emp = employees.find(e => e.matricule?.toUpperCase() === row.driverMatricule.toUpperCase());
              finalRow.driverName = emp ? `${emp.nom} ${emp.prenom}` : (row.driverName || 'Inconnu');
            }
            return finalRow;
          });
          clonedDeblayage[p] = ensureMinimumRows(clonedDeblayage[p], 'deblayage', p, chantiers, platformSettings);

          // Clone Boulonnage direct - safely preserving agent names
          clonedBoulonnage[p] = (srcData.boulonnage || []).map((row: ExcelBoulonnage) => {
            const finalRow = { ...row };
            if (row.minerMatricule) {
              const emp = employees.find(e => e.matricule?.toUpperCase() === row.minerMatricule.toUpperCase());
              finalRow.minerName = emp ? `${emp.nom} ${emp.prenom}` : (row.minerName || 'Inconnu');
            }
            if (row.assistantMatricule) {
              const emp = employees.find(e => e.matricule?.toUpperCase() === row.assistantMatricule.toUpperCase());
              finalRow.assistantName = emp ? `${emp.nom} ${emp.prenom}` : (row.assistantName || 'Inconnu');
            }
            return finalRow;
          });

          // Clone Extraction direct
          clonedExtraction[p] = sanitizeExtractionRows(srcData.extraction, POST_HOURS[p], getWagonsTargetForDate(platformSettings, selectedDate)).map(row => ({
              ...row,
              wagonsTarget: retargetWagonsOnCopy(platformSettings, row.wagonsTarget, yesterdayDateStr, selectedDate)
            }));

          // Clone Maintenance direct - safely preserving agent names
          clonedMaintenance[p] = (srcData.maintenance || []).map((row: ExcelMaintenance) => {
            const finalRow = { ...row };
            if (row.agentMatricule) {
              const emp = employees.find(e => e.matricule?.toUpperCase() === row.agentMatricule.toUpperCase());
              finalRow.agentName = emp ? `${emp.nom} ${emp.prenom}` : (row.agentName || 'Inconnu');
            }
            return finalRow;
          });
          if (clonedMaintenance[p].length === 0) {
            clonedMaintenance[p] = getDefaultMaintenanceRows(p);
          }

          // Clone Sector Chiefs direct (support both 'Poste 1' and 'poste1' key schemas)
          const srcSectorChiefs = (docData.sectorChiefs || {})[p] || (docData.sectorChiefs || {})[srcKey] || srcData.sectorChiefs || {};
          clonedSectorChiefs[p] = {
            'Imiter 2': srcSectorChiefs['Imiter 2'] || '',
            'Imiter 1': srcSectorChiefs['Imiter 1'] || '',
            'Imiter Est': srcSectorChiefs['Imiter Est'] || ''
          };

          // Clone Sector Boutefeus direct
          const srcSectorBoutefeus = (docData.sectorBoutefeus || {})[p] || (docData.sectorBoutefeus || {})[srcKey] || srcData.sectorBoutefeus || {};
          clonedSectorBoutefeus[p] = {
            'Imiter 2': srcSectorBoutefeus['Imiter 2'] || '',
            'Imiter 1': srcSectorBoutefeus['Imiter 1'] || '',
            'Imiter Est': srcSectorBoutefeus['Imiter Est'] || ''
          };

          // Clone Sector Boutefeu Tasks direct
          const srcSectorBoutefeuTasks = (docData.sectorBoutefeuTasks || {})[p] || (docData.sectorBoutefeuTasks || {})[srcKey] || srcData.sectorBoutefeuTasks || {};
          clonedSectorBoutefeuTasks[p] = {
            'Imiter 2': srcSectorBoutefeuTasks['Imiter 2'] || '',
            'Imiter 1': srcSectorBoutefeuTasks['Imiter 1'] || '',
            'Imiter Est': srcSectorBoutefeuTasks['Imiter Est'] || ''
          };
        } else {
          clonedMinage[p] = ensureMinimumRows([], 'minage', p, chantiers, platformSettings);
          clonedDeblayage[p] = ensureMinimumRows([], 'deblayage', p, chantiers, platformSettings);
          clonedExtraction[p] = getDefaultExtractionRows(p);
          clonedMaintenance[p] = getDefaultMaintenanceRows(p);

          const srcSectorChiefs = (docData.sectorChiefs || {})[p] || (docData.sectorChiefs || {})[srcKey] || {};
          clonedSectorChiefs[p] = {
            'Imiter 2': srcSectorChiefs['Imiter 2'] || '',
            'Imiter 1': srcSectorChiefs['Imiter 1'] || '',
            'Imiter Est': srcSectorChiefs['Imiter Est'] || ''
          };
          const srcSectorBoutefeus = (docData.sectorBoutefeus || {})[p] || (docData.sectorBoutefeus || {})[srcKey] || {};
          clonedSectorBoutefeus[p] = {
            'Imiter 2': srcSectorBoutefeus['Imiter 2'] || '',
            'Imiter 1': srcSectorBoutefeus['Imiter 1'] || '',
            'Imiter Est': srcSectorBoutefeus['Imiter Est'] || ''
          };
          const srcSectorBoutefeuTasks = (docData.sectorBoutefeuTasks || {})[p] || (docData.sectorBoutefeuTasks || {})[srcKey] || {};
          clonedSectorBoutefeuTasks[p] = {
            'Imiter 2': srcSectorBoutefeuTasks['Imiter 2'] || '',
            'Imiter 1': srcSectorBoutefeuTasks['Imiter 1'] || '',
            'Imiter Est': srcSectorBoutefeuTasks['Imiter Est'] || ''
          };
        }
      });

      setMinageRowsByPost(clonedMinage);
      setDeblayageRowsByPost(clonedDeblayage);
      setBoulonnageRowsByPost(clonedBoulonnage);
      setSectorChiefs(clonedSectorChiefs);
      setSectorBoutefeus(clonedSectorBoutefeus);
      setSectorBoutefeuTasks(clonedSectorBoutefeuTasks);
      setExtractionRowsByPost(clonedExtraction);
      setMaintenanceRowsByPost(clonedMaintenance);

      safeAlert(`Données du J-1 (${yesterdayDateStr}) importées avec succès ! Le secrétaire de permanence doit maintenant ajuster les planifications de la journée si nécessaire.`, "Planification SMI", "success");
    } catch (err) {
      console.error("Erreur de duplication J-1: ", err);
      safeAlert("Une erreur est survenue lors de la duplication de la journée d'hier.", "Planification SMI", "error");
    } finally {
      setLoading(false);
    }
  };

  const getPlanningDifferences = (): { type: string; post: string; desc: string }[] => {
    if (!duplicatedFromDayData) return [];

    const diffs: { type: string; post: string; desc: string }[] = [];
    const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
    const dbPostMapping = {
      'Poste 1': 'poste1',
      'Poste 2': 'poste2',
      'Poste 3': 'poste3'
    };

    posts.forEach(p => {
      const srcKey = dbPostMapping[p];
      const srcPost = duplicatedFromDayData.postes?.[srcKey] || {};

      // 1. Sector Chiefs
      const srcSectorChiefs = (duplicatedFromDayData.sectorChiefs || {})[p] || (duplicatedFromDayData.sectorChiefs || {})[srcKey] || {};
      const currentSectorChiefs = sectorChiefs[p] || {};
      ['Imiter 1', 'Imiter 2', 'Imiter Est'].forEach(sec => {
        const oldC = srcSectorChiefs[sec] || '';
        const newC = currentSectorChiefs[sec] || '';
        if (oldC.trim().toUpperCase() !== newC.trim().toUpperCase()) {
          const oldName = getEmployeeName(oldC) || 'Aucun';
          const newName = getEmployeeName(newC) || 'Aucun';
          diffs.push({
            type: 'Chef de Secteur',
            post: p,
            desc: `Secteur ${sec} : ${oldName} ➔ ${newName}`
          });
        }
      });

      // 2. Minage
      const oldMinage = srcPost.minage || [];
      const currentMinage = minageRowsByPost[p] || [];
      const filterMin = (list: any[]) => list.filter((r: any) => r.chantierId !== '' && (r.minerMatricule?.trim() || r.assistantMatricule?.trim()));
      const fOldMin = filterMin(oldMinage);
      const fCurMin = filterMin(currentMinage);

      const maxMinLen = Math.max(fOldMin.length, fCurMin.length);
      for (let i = 0; i < maxMinLen; i++) {
        const oldRow = fOldMin[i];
        const newRow = fCurMin[i];

        if (oldRow && !newRow) {
          const chName = chantiers.find(c => c.id === oldRow.chantierId)?.name || 'Chantier';
          diffs.push({
            type: 'Minage',
            post: p,
            desc: `Supprimé : Chantier ${chName} (${getEmployeeName(oldRow.minerMatricule)})`
          });
        } else if (!oldRow && newRow) {
          const chName = chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier';
          diffs.push({
            type: 'Minage',
            post: p,
            desc: `Nouveau : Chantier ${chName} attribué à ${getEmployeeName(newRow.minerMatricule)}`
          });
        } else if (oldRow && newRow) {
          const chOldName = chantiers.find(c => c.id === oldRow.chantierId)?.name || 'Chantier';
          const chNewName = chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier';
          
          if (oldRow.chantierId !== newRow.chantierId) {
            diffs.push({
              type: 'Minage',
              post: p,
              desc: `Ligne ${i + 1} : Chantier modifié ${chOldName} ➔ ${chNewName}`
            });
          }
          if (oldRow.minerMatricule?.trim().toUpperCase() !== newRow.minerMatricule?.trim().toUpperCase()) {
            diffs.push({
              type: 'Minage',
              post: p,
              desc: `Chantier ${chNewName} : Mineur changé | ${getEmployeeName(oldRow.minerMatricule) || 'Aucun'} ➔ ${getEmployeeName(newRow.minerMatricule)}`
            });
          }
          if (oldRow.assistantMatricule?.trim().toUpperCase() !== newRow.assistantMatricule?.trim().toUpperCase()) {
            diffs.push({
              type: 'Minage',
              post: p,
              desc: `Chantier ${chNewName} : Aide-Mineur changé | ${getEmployeeName(oldRow.assistantMatricule) || 'Aucun'} ➔ ${getEmployeeName(newRow.assistantMatricule)}`
            });
          }
          if (Number(oldRow.plannedHoles) !== Number(newRow.plannedHoles)) {
            diffs.push({
              type: 'Minage',
              post: p,
              desc: `Chantier ${chNewName} : Trous perforés | ${oldRow.plannedHoles} ➔ ${newRow.plannedHoles}`
            });
          }
          if (Number(oldRow.realHoles) !== Number(newRow.realHoles)) {
            diffs.push({
              type: 'Minage',
              post: p,
              desc: `Chantier ${chNewName} : Trous chargés | ${oldRow.realHoles} ➔ ${newRow.realHoles}`
            });
          }
        }
      }

      // 3. Deblayage
      const oldDeb = srcPost.deblayage || [];
      const currentDeb = deblayageRowsByPost[p] || [];
      const filterDeb = (list: any[]) => list.filter((r: any) => r.driverMatricule !== '');
      const fOldDeb = filterDeb(oldDeb);
      const fCurDeb = filterDeb(currentDeb);

      const maxDebLen = Math.max(fOldDeb.length, fCurDeb.length);
      for (let i = 0; i < maxDebLen; i++) {
        const oldRow = fOldDeb[i];
        const newRow = fCurDeb[i];

        if (oldRow && !newRow) {
          diffs.push({
            type: 'Déblayage',
            post: p,
            desc: `Supprimé : Agent ${getEmployeeName(oldRow.driverMatricule)}`
          });
        } else if (!oldRow && newRow) {
          diffs.push({
            type: 'Déblayage',
            post: p,
            desc: `Nouveau : Agent ${getEmployeeName(newRow.driverMatricule)} affecté (${newRow.engineCode || 'Sans Engin'})`
          });
        } else if (oldRow && newRow) {
          if (oldRow.driverMatricule?.trim().toUpperCase() !== newRow.driverMatricule?.trim().toUpperCase()) {
            diffs.push({
              type: 'Déblayage',
              post: p,
              desc: `Ligne ${i + 1} : Conducteur changé | ${getEmployeeName(oldRow.driverMatricule)} ➔ ${getEmployeeName(newRow.driverMatricule)}`
            });
          }
          if (oldRow.engineId !== newRow.engineId || oldRow.engineCode !== newRow.engineCode) {
            diffs.push({
              type: 'Déblayage',
              post: p,
              desc: `Chauffeur ${getEmployeeName(newRow.driverMatricule)} : Engin | ${oldRow.engineCode || 'Aucun'} ➔ ${newRow.engineCode || 'Aucun'}`
            });
          }
          if (oldRow.chantierId !== newRow.chantierId) {
            const chOld = chantiers.find(c => c.id === oldRow.chantierId)?.name || 'Chantier';
            const chNew = chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier';
            diffs.push({
              type: 'Déblayage',
              post: p,
              desc: `Chauffeur ${getEmployeeName(newRow.driverMatricule)} : Destination | ${chOld} ➔ ${chNew}`
            });
          }
          if (Number(oldRow.godets) !== Number(newRow.godets)) {
            diffs.push({
              type: 'Déblayage',
              post: p,
              desc: `Chauffeur ${getEmployeeName(newRow.driverMatricule)} : Godets | ${oldRow.godets} ➔ ${newRow.godets}`
            });
          }
          if (Number(oldRow.hoursWorked) !== Number(newRow.hoursWorked)) {
            diffs.push({
              type: 'Déblayage',
              post: p,
              desc: `Chauffeur ${getEmployeeName(newRow.driverMatricule)} : Heures | ${oldRow.hoursWorked}h ➔ ${newRow.hoursWorked}h`
            });
          }
        }
      }

      // 4. Extraction
      const oldExt = srcPost.extraction || [];
      const currentExt = extractionRowsByPost[p] || [];
      const fOldExt = oldExt[0] || {};
      const fCurExt = currentExt[0] || {};

      if (fOldExt && fCurExt) {
        if (fOldExt.treuilliste !== fCurExt.treuilliste) {
          diffs.push({
            type: 'Extraction',
            post: p,
            desc: `Treuilliste : ${getEmployeeName(fOldExt.treuilliste) || 'Aucun'} ➔ ${getEmployeeName(fCurExt.treuilliste)}`
          });
        }
        if (fOldExt.wagonsTarget !== fCurExt.wagonsTarget) {
          diffs.push({
            type: 'Extraction',
            post: p,
            desc: `Cible wagons : ${fOldExt.wagonsTarget} ➔ ${fCurExt.wagonsTarget}`
          });
        }
        if (fOldExt.sterileBureImiterEst !== fCurExt.sterileBureImiterEst) {
          diffs.push({
            type: 'Extraction',
            post: p,
            desc: `Stérile prévu (Wg) : ${fOldExt.sterileBureImiterEst} ➔ ${fCurExt.sterileBureImiterEst}`
          });
        }
        ['equipier1', 'equipier2', 'equipier3', 'equipier4'].forEach((eq, idx) => {
          if (fOldExt[eq] !== fCurExt[eq]) {
            diffs.push({
              type: 'Extraction',
              post: p,
              desc: `Équipier ${idx + 1} : ${getEmployeeName(fOldExt[eq]) || 'Aucun'} ➔ ${getEmployeeName(fCurExt[eq])}`
            });
          }
        });
      }

      // 5. Maintenance
      const oldMaint = srcPost.maintenance || [];
      const currentMaint = maintenanceRowsByPost[p] || [];
      const filterMaint = (list: any[]) => list.filter((r: any) => r.agentMatricule !== '');
      const fOldMaint = filterMaint(oldMaint);
      const fCurMaint = filterMaint(currentMaint);

      const maxMaintLen = Math.max(fOldMaint.length, fCurMaint.length);
      for (let i = 0; i < maxMaintLen; i++) {
        const oldRow = fOldMaint[i];
        const newRow = fCurMaint[i];

        if (oldRow && !newRow) {
          diffs.push({
            type: 'Maintenance',
            post: p,
            desc: `Supprimé : Agent ${getEmployeeName(oldRow.agentMatricule)}`
          });
        } else if (!oldRow && newRow) {
          diffs.push({
            type: 'Maintenance',
            post: p,
            desc: `Nouveau : Agent ${getEmployeeName(newRow.agentMatricule)} (${newRow.roleLabel})`
          });
        } else if (oldRow && newRow) {
          if (oldRow.agentMatricule?.trim().toUpperCase() !== newRow.agentMatricule?.trim().toUpperCase()) {
            diffs.push({
              type: 'Maintenance',
              post: p,
              desc: `Ligne ${i + 1} : Agent changé | ${getEmployeeName(oldRow.agentMatricule)} ➔ ${getEmployeeName(newRow.agentMatricule)}`
            });
          }
          if (oldRow.engineCode !== newRow.engineCode) {
            diffs.push({
              type: 'Maintenance',
              post: p,
              desc: `Agent ${getEmployeeName(newRow.agentMatricule)} : Engin | ${oldRow.engineCode || 'Aucun'} ➔ ${newRow.engineCode || 'Aucun'}`
            });
          }
          if (oldRow.workDescription !== newRow.workDescription) {
            diffs.push({
              type: 'Maintenance',
              post: p,
              desc: `Agent ${getEmployeeName(newRow.agentMatricule)} : Description | "${oldRow.workDescription}" ➔ "${newRow.workDescription}"`
            });
          }
        }
      }

      // 6. Boulonnage / Soutènement
      const oldBoul = srcPost.boulonnage || [];
      const currentBoul = boulonnageRowsByPost[p] || [];
      const filterBoul = (list: any[]) => list.filter((r: any) => r.chantierId !== '' && (r.minerMatricule?.trim() || r.assistantMatricule?.trim()));
      const fOldBoul = filterBoul(oldBoul);
      const fCurBoul = filterBoul(currentBoul);

      const maxBoulLen = Math.max(fOldBoul.length, fCurBoul.length);
      for (let i = 0; i < maxBoulLen; i++) {
        const oldRow = fOldBoul[i];
        const newRow = fCurBoul[i];

        if (oldRow && !newRow) {
          const chName = chantiers.find(c => c.id === oldRow.chantierId)?.name || 'Chantier';
          diffs.push({
            type: 'Boulonnage',
            post: p,
            desc: `Supprimé : Chantier ${chName} (${getEmployeeName(oldRow.minerMatricule)})`
          });
        } else if (!oldRow && newRow) {
          const chName = chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier';
          diffs.push({
            type: 'Boulonnage',
            post: p,
            desc: `Nouveau : Chantier ${chName} attribué à ${getEmployeeName(newRow.minerMatricule)}`
          });
        } else if (oldRow && newRow) {
          const chOldName = chantiers.find(c => c.id === oldRow.chantierId)?.name || 'Chantier';
          const chNewName = chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier';

          if (oldRow.chantierId !== newRow.chantierId) {
            diffs.push({
              type: 'Boulonnage',
              post: p,
              desc: `Ligne ${i + 1} : Chantier modifié ${chOldName} ➔ ${chNewName}`
            });
          }
          if (oldRow.minerMatricule?.trim().toUpperCase() !== newRow.minerMatricule?.trim().toUpperCase()) {
            diffs.push({
              type: 'Boulonnage',
              post: p,
              desc: `Chantier ${chNewName} : Mineur changé | ${getEmployeeName(oldRow.minerMatricule) || 'Aucun'} ➔ ${getEmployeeName(newRow.minerMatricule)}`
            });
          }
          if (oldRow.assistantMatricule?.trim().toUpperCase() !== newRow.assistantMatricule?.trim().toUpperCase()) {
            diffs.push({
              type: 'Boulonnage',
              post: p,
              desc: `Chantier ${chNewName} : Aide changé | ${getEmployeeName(oldRow.assistantMatricule) || 'Aucun'} ➔ ${getEmployeeName(newRow.assistantMatricule)}`
            });
          }
          if (Number(oldRow.plannedBolts) !== Number(newRow.plannedBolts)) {
            diffs.push({
              type: 'Boulonnage',
              post: p,
              desc: `Chantier ${chNewName} : Boulons prévus | ${oldRow.plannedBolts} ➔ ${newRow.plannedBolts}`
            });
          }
        }
      }

      // 7. Boutefeus de Secteur
      const srcSectorBf = (duplicatedFromDayData.sectorBoutefeus || {})[srcKey] || {};
      const currentSectorBf = sectorBoutefeus[p] || {};
      ['Imiter 1', 'Imiter 2', 'Imiter Est'].forEach(sec => {
        const oldBf = srcSectorBf[sec] || '';
        const newBf = currentSectorBf[sec] || '';
        if (oldBf.trim().toUpperCase() !== newBf.trim().toUpperCase()) {
          const oldName = getEmployeeName(oldBf) || 'Aucun';
          const newName = getEmployeeName(newBf) || 'Aucun';
          diffs.push({
            type: 'Boutefeu',
            post: p,
            desc: `Secteur ${sec} : ${oldName} ➔ ${newName}`
          });
        }
      });
    });

    return diffs;
  };

  const saveModalBoulonnage = () => {
    if (!activeBoulonnageModal) return;
    const { post, minageRowIndex, chantierId } = activeBoulonnageModal;
    
    // Get miner and assistant info from the corresponding minage row
    const minageRow = minageRowsByPost[post]?.[minageRowIndex];
    const minerMatricule = minageRow?.minerMatricule || '';
    const minerName = minageRow?.minerName || '';
    const assistantMatricule = minageRow?.assistantMatricule || '';
    const assistantName = minageRow?.assistantName || '';
    const sectorGroup = minageRow?.sectorGroup || 'Autres / Non classés';

    setBoulonnageRowsByPost(prev => {
      const currentList = [...(prev[post] || [])];
      const bIdx = currentList.findIndex(r => r.chantierId === chantierId);
      
      if (modalBoulonnageEnabled) {
        const updatedRow: ExcelBoulonnage = {
          chantierId,
          minerMatricule,
          minerName,
          assistantMatricule,
          assistantName,
          type: modalBoulonnageType,
          plannedBolts: modalPlannedBolts,
          realBolts: 0,
          hasGrillage: modalHasGrillage,
          grillageQuantity: modalHasGrillage ? modalGrillageQty : 0,
          remarks: modalBoulonnageRemarks,
          sectorGroup
        };

        if (bIdx !== -1) {
          currentList[bIdx] = updatedRow;
        } else {
          currentList.push(updatedRow);
        }
      } else {
        // Disabled or cleared
        if (bIdx !== -1) {
          // Reset bolts to 0 to disable it
          currentList[bIdx] = {
            ...currentList[bIdx],
            plannedBolts: 0,
            realBolts: 0,
            hasGrillage: false,
            grillageQuantity: 0,
            type: 'Boulonnage',
            remarks: ''
          };
        }
      }
      return { ...prev, [post]: currentList };
    });

    // Mark unsaved local changes to trigger local draft sync
    setActiveBoulonnageModal(null);
  };

  const getPlanningValidationReport = () => {
    const warnings: string[] = [];
    const summary = {
      minage: 0,
      deblayage: 0,
      boulonnage: 0,
      extraction: 0,
      maintenance: 0,
      totalMeterageEstime: 0,
      totalAnfo: 0,
      totalTovex: 0,
      totalAmorces: 0,
      wagonsPlanifies: 0,
      wagonsObjectif: 0,
    };

    const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];

    posts.forEach(p => {
      // MINAGE
      (minageRowsByPost[p] || []).forEach((row, idx) => {
        const isVolee = row.remarks?.includes('(Volée');
        if (isVolee) return; // ne pas compter les sous-volées
        if (row.chantierId && (row.minerMatricule?.trim() || row.assistantMatricule?.trim())) {
          summary.minage++;
          summary.totalMeterageEstime += Number(row.meterage) || 0;
          summary.totalAnfo += Number(row.anfo) || 0;
          summary.totalTovex += Number(row.tovex) || 0;
          summary.totalAmorces += Number(row.ammorces) || 0;
        } else if (!row.chantierId && (row.minerMatricule?.trim() || row.assistantMatricule?.trim())) {
          warnings.push(`⛏️ ${p} — Minage ligne ${idx + 1} : agent assigné mais aucun chantier sélectionné`);
        } else if (row.chantierId && !row.minerMatricule?.trim() && !row.assistantMatricule?.trim()) {
          warnings.push(`⛏️ ${p} — Minage ligne ${idx + 1} : chantier sélectionné mais aucun mineur ou assistant assigné`);
        }
      });

      // DEBLAYAGE (Comptage par équipe / conducteur unique par poste)
      const postDrivers = new Set<string>();
      (deblayageRowsByPost[p] || []).forEach((row, idx) => {
        if (row.chantierId && (row.driverMatricule?.trim() || row.driverName?.trim())) {
          postDrivers.add(row.driverMatricule?.trim().toUpperCase() || row.driverName?.trim().toUpperCase());
        } else if (!row.chantierId && (row.driverMatricule?.trim() || row.driverName?.trim())) {
          warnings.push(`🚜 ${p} — Déblayage ligne ${idx + 1} : conducteur assigné mais aucun chantier sélectionné`);
        } else if (row.chantierId && !row.driverMatricule?.trim() && !row.driverName?.trim()) {
          warnings.push(`🚜 ${p} — Déblayage ligne ${idx + 1} : chantier sélectionné mais aucun conducteur assigné`);
        }
      });
      summary.deblayage += postDrivers.size;

      // BOULONNAGE
      (boulonnageRowsByPost[p] || []).forEach((row, idx) => {
        if (row.chantierId && (row.minerMatricule?.trim() || row.assistantMatricule?.trim())) {
          summary.boulonnage++;
        } else if (!row.chantierId && (row.minerMatricule?.trim() || row.assistantMatricule?.trim())) {
          warnings.push(`🛡️ ${p} — Boulonnage/Soutènement ligne ${idx + 1} : agent assigné mais aucun chantier sélectionné`);
        }
      });

      // EXTRACTION
      (extractionRowsByPost[p] || []).forEach((row) => {
        if (row.treuilliste) {
          summary.extraction++;
          summary.wagonsPlanifies += Number(row.sterileBureImiterEst) || 0;
          summary.wagonsObjectif += Number(row.wagonsTarget) || 0;
        }
      });

      // MAINTENANCE
      (maintenanceRowsByPost[p] || []).forEach((row, idx) => {
        if (row.agentMatricule) {
          summary.maintenance++;
          if (!row.engineId && !row.engineCode) {
            warnings.push(`🔧 ${p} — Maintenance ligne ${idx + 1} : agent assigné (${row.roleLabel}) mais aucune machine sélectionnée`);
          }
          if (!row.workDescription) {
            warnings.push(`🔧 ${p} — Maintenance ligne ${idx + 1} : aucune description de l'intervention pour ${row.roleLabel}`);
          }
        }
      });
    });

    return { summary, warnings };
  };

  // Master Workbook Persistence and Sync to granular discrete planning collection
  const savePlanningWorkbook = async () => {
    if (isMonthClosedForPlanning) {
      safeAlert("⚠️ Ce mois est clôturé. Aucune modification n'est permise sur cette planification.", "Planification SMI", "error");
      return;
    }
    if (duplicatedFromDayData && !isEcartAccepted) {
      safeAlert(`⚠️ ÉCARTS NON VALIDÉS : Vous avez dupliqué la planification d'hier (${yesterdayDateStr}) mais vous n'avez pas encore validé les écarts ou changements.\n\nVeuillez vérifier la liste d'analyse des écarts en bas de page et cliquer sur le bouton "Valider les écarts de planification J-1" pour autoriser l'enregistrement.`, "Planification SMI", "info");
      setSaveStatus('idle');
      return;
    }

    // Nouveau : calculer le rapport de validation et ouvrir la modale de pré-enregistrement
    const report = getPlanningValidationReport();
    setPreSaveReport(report);
    setIsPreSaveModalOpen(true);
  };

  const confirmSave = async () => {
    // Le mois a pu être clôturé pendant que la modale de pré-validation était ouverte.
    if (isMonthClosedForPlanning) {
      setIsPreSaveModalOpen(false);
      setPreSaveReport(null);
      setSaveStatus('idle');
      safeAlert("⚠️ Ce mois vient d'être clôturé. L'enregistrement a été annulé : aucune modification n'a été écrite.", "Planification SMI", "error");
      return;
    }
    setIsPreSaveModalOpen(false);
    setPreSaveReport(null);
    setSaveStatus('saving');
    try {
      const docRef = doc(db, 'daily_planning_sheets', getDocId(activeSiteId, selectedDate));
      
      const docSnap = await getDoc(docRef);
      const docData = docSnap.exists() ? docSnap.data() : {};
      const existingPostes = docData.postes || {};

      const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
      const newPostesObj = { ...existingPostes };

      posts.forEach(p => {
        const pk = p === 'Poste 1' ? 'poste1' : p === 'Poste 2' ? 'poste2' : 'poste3';
        const chiefMat = sectorChiefs[p] || { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' };
        const bfMat = sectorBoutefeus[p] || { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' };
        
        // Synthesize and attach chiefs & boutefeus row-by-row for backward-compatibility with downstream pipelines
        const pMinageObj = minageRowsByPost[p].map(r => {
          const sec = r.sectorGroup || 'Imiter 2';
          const chiefM = chiefMat[sec] || '';
          const emp = employees.find(e => e.matricule?.toUpperCase() === chiefM.trim().toUpperCase());
          const bfM = bfMat[sec] || '';
          const bfEmp = employees.find(e => e.matricule?.toUpperCase() === bfM.trim().toUpperCase());
          return {
            ...r,
            chiefMatricule: chiefM,
            chiefName: emp ? `${emp.nom} ${emp.prenom}` : '',
            boutefeuMatricule: bfM,
            boutefeuName: bfEmp ? `${bfEmp.nom} ${bfEmp.prenom}` : ''
          };
        });

        const pMinage = pMinageObj.filter(r => r.chantierId && (r.minerMatricule?.trim() || r.assistantMatricule?.trim()));
        const pDeblayage = deblayageRowsByPost[p].filter(r => r.chantierId && (r.driverMatricule?.trim() || r.driverName?.trim() || r.engineId || (Number(r.godets) > 0)));
        const pBoulonnage = (boulonnageRowsByPost[p] || []).filter(r => r.chantierId && (r.minerMatricule?.trim() || r.assistantMatricule?.trim() || (Number(r.plannedBolts) > 0 && r.minerName?.trim())));
        
        if (!newPostesObj[pk]) {
          newPostesObj[pk] = {
            chiefMatricule: '',
            chiefName: '',
            secondChiefMatricule: '',
            secondChiefName: '',
            status: 'planifie',
            minage: [],
            deblayage: [],
            boulonnage: [],
            extraction: [],
            maintenance: []
          };
        }

        newPostesObj[pk] = {
          ...newPostesObj[pk],
          status: 'planifie',
          minage: pMinage,
          deblayage: pDeblayage,
          boulonnage: pBoulonnage,
          extraction: extractionRowsByPost[p] || [],
          maintenance: (maintenanceRowsByPost[p] || []).filter(r => r.agentMatricule !== ''),
          sectorChiefs: sectorChiefs[p] || {},
          sectorBoutefeus: sectorBoutefeus[p] || {},
          sectorBoutefeuTasks: sectorBoutefeuTasks[p] || {}
        };
      });

      const operatorName = profile?.name || user?.email || 'Planificateur de Direction SMI';
      const nowStr = new Date().toISOString();

      const savedByVal = docData.savedBy || operatorName;
      const savedAtVal = docData.savedAt || nowStr;
      
      const savedStatus = docData.status === 'valide' ? 'valide' : 'planifie';
      const validatedByVal = docData.validatedBy || null;
      const validatedByUidVal = docData.validatedByUid || null;
      const validatedAtVal = docData.validatedAt || null;

      const updateData = {
        date: selectedDate,
        status: savedStatus,
        operator: operatorName,
        timestamp: nowStr,
        sectorChiefs: sectorChiefs,
        sectorBoutefeus: sectorBoutefeus,
        sectorBoutefeuTasks: sectorBoutefeuTasks,
        postes: newPostesObj,
        savedBy: savedByVal,
        savedAt: savedAtVal,
        lastModifiedBy: operatorName,
        lastModifiedAt: nowStr,
        validatedBy: validatedByVal,
        validatedByUid: validatedByUidVal,
        validatedAt: validatedAtVal
      };

      await setDoc(docRef, updateData, { merge: true });

      setSignatureInfo({
        savedBy: savedByVal,
        savedAt: savedAtVal,
        lastModifiedBy: operatorName,
        lastModifiedAt: nowStr
      });
      setIsPlanningSavedInDb(true);

      // Clean J-1 discrete logs to prevent duplicates
      const planColl = collection(db, 'planning');
      const qExist = query(planColl, where('date', '==', selectedDate));
      const existSnap = await getDocs(qExist);
      
      if (!existSnap.empty) {
        const deleteBatch = writeBatch(db);
        existSnap.docs.forEach(docD => deleteBatch.delete(docD.ref));
        await deleteBatch.commit();
      }

      // Populate discrete collection records
      for (const p of posts) {
        const pk = p === 'Poste 1' ? 'poste1' : p === 'Poste 2' ? 'poste2' : 'poste3';
        const pDataObj = newPostesObj[pk];

        if (pDataObj?.minage) {
          for (const row of pDataObj.minage) {
            const chantierObj = chantiers.find(c => c.id === row.chantierId);
            await addDoc(planColl, {
              date: selectedDate,
              post: p,
              type: 'minage',
              chantierId: row.chantierId,
              chantierName: chantierObj?.name || 'Chantier inconnu',
              chiefMatricule: row.chiefMatricule,
              chiefName: row.chiefName,
              minerMatricule: row.minerMatricule,
              minerName: row.minerName,
              assistantMatricule: row.assistantMatricule,
              assistantName: row.assistantName,
              galleryType: row.gallerySize === 9 ? '9m2' : '12m2',
              plannedHoles: row.plannedHoles,
              remarks: row.remarks || '',
              sector: row.sectorGroup || '',
              explosives: {
                anfo: row.anfo,
                tovex: row.tovex,
                ammorces: row.ammorces
              }
            });
          }
        }

        if (pDataObj?.deblayage) {
          for (const row of pDataObj.deblayage) {
            const chantierObj = chantiers.find(c => c.id === row.chantierId);
            await addDoc(planColl, {
              date: selectedDate,
              post: p,
              type: 'deblayage',
              chantierId: row.chantierId,
              chantierName: chantierObj?.name || 'Chantier inconnu',
              driverMatricule: row.driverMatricule,
              driverName: row.driverName,
              engineId: row.engineId,
              engineCode: row.engineCode,
              engineName: row.engineCode || row.engineId || '',
              sector: row.sectorGroup || ''
            });
          }
        }

        if (pDataObj?.boulonnage) {
          const chiefMat = sectorChiefs[p] || { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' };
          for (const row of pDataObj.boulonnage) {
            const chantierObj = chantiers.find(c => c.id === row.chantierId);
            const sec = row.sectorGroup || 'Imiter 2';
            const chiefM = chiefMat[sec] || '';
            const emp = employees.find(e => e.matricule?.toUpperCase() === chiefM.trim().toUpperCase());
            await addDoc(planColl, {
              date: selectedDate,
              post: p,
              type: 'boulonnage',
              chantierId: row.chantierId,
              chantierName: chantierObj?.name || 'Chantier inconnu',
              chiefMatricule: chiefM,
              chiefName: emp ? `${emp.nom} ${emp.prenom}` : '',
              minerMatricule: row.minerMatricule,
              minerName: row.minerName,
              assistantMatricule: row.assistantMatricule,
              assistantName: row.assistantName,
              boulonnageType: row.type, // 'Boulonnage' or 'Soutenement'
              plannedBolts: row.plannedBolts,
              realBolts: row.realBolts || 0,
              hasGrillage: row.hasGrillage,
              grillageQuantity: row.grillageQuantity,
              remarks: row.remarks || '',
              sector: row.sectorGroup || ''
            });
          }
        }

        if (pDataObj?.extraction) {
          for (const row of pDataObj.extraction) {
            if (row.treuilliste || row.equipier1) {
              await addDoc(planColl, {
                date: selectedDate,
                post: p,
                type: 'extraction',
                chantierName: row.chantierName,
                treuilliste: row.treuilliste,
                equipier1: row.equipier1,
                equipier2: row.equipier2,
                equipier3: row.equipier3,
                equipier4: row.equipier4,
                wagonsTarget: row.wagonsTarget,
                sterileBureImiterEst: row.sterileBureImiterEst,
                startTime: row.startTime,
                endTime: row.endTime,
                remarks: row.remarks
              });
            }
          }
        }

        if (pDataObj?.maintenance) {
          for (const row of pDataObj.maintenance) {
            await addDoc(planColl, {
              date: selectedDate,
              post: p,
              type: 'maintenance',
              agentMatricule: row.agentMatricule,
              agentName: row.agentName,
              agentFonction: row.roleLabel,
              engineId: row.engineId,
              engineCode: row.engineCode,
              engineName: row.engineCode || row.engineId || '',
              visitType: 'preventive',
              description: row.workDescription
            });
          }
        }
      }

      setSaveStatus('saved');
      
      // Clean local draft on successful save
      try {
        localStorage.removeItem(`planning_draft_${selectedDate}`);
      } catch (draftErr) {
        console.warn("Error cleaning local draft:", draftErr);
      }

      // Le contenu actuel devient la référence « enregistré » : plus d'avertissement injustifié
      savedContentRef.current = buildContentSignature(
        minageRowsByPost, deblayageRowsByPost, boulonnageRowsByPost,
        extractionRowsByPost, maintenanceRowsByPost,
        sectorChiefs, sectorBoutefeus, sectorBoutefeuTasks
      );

      try {
        await logPlanningAction(
          user?.email || 'Planificateur SMI',
          'SAUVEGARDE PLAN',
          'TOUS LES POSTES',
          selectedDate,
          "Gravure et enregistrement définitif de la planification journalière dans la base de données SMI."
        );
      } catch (logErr) {
        console.warn("Audit logs error writing: ", logErr);
      }
      setTimeout(() => setSaveStatus('idle'), 2500);
    } catch (err) {
      console.error("Erreur de sauvegarde de planification :", err);
      setSaveStatus('error');
    }
  };

  const validatePlanningWorkbook = async () => {
    if (isMonthClosedForPlanning) {
      safeAlert("⚠️ Ce mois est clôturé. Aucune validation n'est permise.", "Planification SMI", "error");
      return;
    }
    if (!isPlanningSavedInDb) {
      safeAlert("⚠️ Veuillez d'abord enregistrer la planification avant de la valider.", "Planification SMI", "info");
      return;
    }
    safeConfirm(
      "✓ Voulez-vous vraiment valider cette planification ?\n\nAprès validation, une fenêtre d'édition libre de 24 heures sera ouverte. Au-delà, toute modification demandera une approbation.",
      async () => {
        try {
          setSaveStatus('saving');
          const docRef = doc(db, 'daily_planning_sheets', getDocId(activeSiteId, selectedDate));
          const validatorName = profile?.name || user?.displayName || user?.email || 'Planificateur de Direction SMI';
          const validatorUid = user?.uid || '';
          const nowStr = new Date().toISOString();

          const updateValData = {
            status: 'valide',
            validatedBy: validatorName,
            validatedByUid: validatorUid,
            validatedAt: nowStr
          };

          await setDoc(docRef, updateValData, { merge: true });

          setValidationInfo({
            validatedBy: validatorName,
            validatedByUid: validatorUid,
            validatedAt: nowStr,
            status: 'valide'
          });
          setSaveStatus('saved');
          
          try {
            await logPlanningAction(
              user?.email || 'Planificateur SMI',
              'VALIDATION PLAN',
              'TOUS LES POSTES',
              selectedDate,
              `Validation officielle de la planification journalière par ${validatorName}.`
            );
          } catch (logErr) {
            console.warn("Audit logs error writing: ", logErr);
          }

          setTimeout(() => setSaveStatus('idle'), 2500);
        } catch (err: any) {
          console.error("Erreur de validation : ", err);
          safeAlert(`Erreur de validation : ${err.message}`, "Planification SMI", "error");
          setSaveStatus('error');
        }
      }
    );
    return;
  };

  const handleDeleteHistoryRecord = async (record: any) => {
    const allowedRoles = ['admin', 'direction', 'chief', 'responsible', 'secretary'];
    if (!profile || !allowedRoles.includes(profile.role)) {
      safeAlert("Seuls les administrateurs et planificateurs de la plateforme peuvent supprimer des cahiers.", "Planification SMI", "error");
      return;
    }

    // Verrou de clôture : une fiche appartenant à un mois clôturé ne peut JAMAIS être supprimée.
    // On teste le mois de LA FICHE (l'historique couvre tous les mois), pas celui de la date sélectionnée.
    const recordDateStr = typeof record?.date === 'string' ? record.date : '';
    const recordMonth = recordDateStr.substring(0, 7);
    if (recordMonth && closuresMap[recordMonth]) {
      const info = closuresMap[recordMonth];
      safeAlert(
        `⛔ Le mois ${recordMonth} est clôturé${info?.closedBy ? ` par ${info.closedBy}` : ''}.\n\nLes fiches d'un mois clôturé sont verrouillées définitivement : la suppression est impossible.`,
        "Planification SMI",
        "error"
      );
      return;
    }

    setRecordToDelete(record);
    setIsDeleteModalOpen(true);
  };

  const confirmDeleteRecord = async () => {
    if (!recordToDelete) return;

    // Save record properties locally before state resets
    const recordDate = recordToDelete.date;
    const operatorEmail = user?.email || 'Admin/Planificateur';
    
    // Safely compute details
    let minageCount = 0;
    let totalMeterage = 0;
    if (recordToDelete.minageRows && Array.isArray(recordToDelete.minageRows)) {
      minageCount = recordToDelete.minageRows.filter((r: any) => !(r.remarks && typeof r.remarks === 'string' && r.remarks.includes('(Volée'))).length;
      recordToDelete.minageRows.forEach((r: any) => {
        if (r) {
          const isVolee = r.remarks && typeof r.remarks === 'string' && r.remarks.includes('(Volée');
          if (!isVolee) {
            totalMeterage += (Number(r.meterage) || 0);
          }
        }
      });
    }
    const logDetails = `${minageCount} chantiers tirs, ${totalMeterage.toFixed(1)}m avancement`;

    try {
      // 1. Delete main daily planning sheet document
      const docRef = doc(db, 'daily_planning_sheets', getDocId(activeSiteId, recordDate));
      await deleteDoc(docRef);

      // Successfully deleted on server! We can immediately dismiss the modal so the user doesn't wait
      setIsDeleteModalOpen(false);
      setRecordToDelete(null);

      // Trigger custom UI validation notification in Hydromines sky blue
      setDeletionNotification({
        date: recordDate,
        deletedBy: operatorEmail.split('@')[0]
      });
      setTimeout(() => {
        setDeletionNotification(null);
      }, 5000);

      // 2. Clear out sub-planning collection records in a safe background task
      try {
        const planColl = collection(db, 'planning');
        const qExist = query(planColl, where('date', '==', recordDate));
        const existSnap = await getDocs(qExist);
        if (!existSnap.empty) {
          const batch = writeBatch(db);
          existSnap.docs.forEach(docD => {
            batch.delete(docD.ref);
          });
          await batch.commit();
        }
      } catch (cleanErr) {
        console.warn("Error cleaning up planning assignments:", cleanErr);
      }

      // 3. Write deletion trace to journal collection
      try {
        await addDoc(collection(db, 'deleted_plannings_log'), {
          date: recordDate,
          deletedBy: operatorEmail,
          deletedAt: new Date().toISOString(),
          details: `Suppression définitive du cahier : ${logDetails}`
        });
      } catch (logCollErr) {
        console.error("Error writing to deleted_plannings_log:", logCollErr);
      }

      // 4. Log to regular planning action audit trail
      try {
        await logPlanningAction(
          operatorEmail,
          'SUPPRESSION PLAN',
          'TOUS LES POSTES',
          recordDate,
          `Suppression définitive de toute la planification journalière pour le ${recordDate}.`
        );
      } catch (logErr) {
        console.warn("Audit logs error writing on delete: ", logErr);
      }

    } catch (err) {
      console.error("Erreur lors de la suppression de la planification :", err);
      safeAlert("Une erreur est survenue lors de la suppression.", "Planification SMI", "error");
      // Just in case, close modal
      setIsDeleteModalOpen(false);
      setRecordToDelete(null);
    }
  };

  const submitModificationRequest = async () => {
    if (!requestReason.trim()) {
      safeAlert("La raison de la modification est obligatoire.", "Planification SMI", "info");
      return;
    }

    try {
      const parentDocRef = doc(db, 'daily_planning_sheets', getDocId(activeSiteId, selectedDate));
      const subCollRef = collection(parentDocRef, 'modification_requests');
      
      const email = user?.email || 'Secrétaire';
      const uid = user?.uid || 'unknown-uid';
      
      await addDoc(subCollRef, {
        requestedBy: email,
        requestedByUid: uid,
        requestedAt: new Date().toISOString(),
        reason: requestReason,
        status: 'pending'
      });

      // Write trace in audit log
      await logPlanningAction(
        email,
        'DEMANDE MODIFICATION',
        'TOUS LES POSTES',
        selectedDate,
        `Demande de modification soumise pour le ${selectedDate}. Raison : ${requestReason}`
      );

      setIsRequestModalOpen(false);
      setRequestReason('');
    } catch (err) {
      console.error("Error submitting modification request :", err);
      safeAlert("Une erreur est survenue lors de la soumission de la demande.", "Planification SMI", "error");
    }
  };

  const totalMeterageEstime = [
    ...(minageRowsByPost['Poste 1'] || []),
    ...(minageRowsByPost['Poste 2'] || []),
    ...(minageRowsByPost['Poste 3'] || [])
  ].filter(r => r.chantierId && (r.minerMatricule || r.assistantMatricule))
   .reduce((sum, r) => sum + (Number(r.meterage) || 0), 0);

  const completenessStats = {
    minage: [
      ...(minageRowsByPost['Poste 1'] || []),
      ...(minageRowsByPost['Poste 2'] || []),
      ...(minageRowsByPost['Poste 3'] || [])
    ].filter(r => r.chantierId && (r.minerMatricule?.trim() || r.assistantMatricule?.trim())).length,

    deblayage: (['Poste 1', 'Poste 2', 'Poste 3'] as const).reduce((acc, p) => {
      const rows = deblayageRowsByPost[p] || [];
      const distinctDriversInPost = new Set(
        rows
          .filter(r => r.chantierId && (r.driverMatricule?.trim() || r.driverName?.trim()))
          .map(r => (r.driverMatricule?.trim().toUpperCase() || r.driverName?.trim().toUpperCase()))
      );
      return acc + distinctDriversInPost.size;
    }, 0),

    extraction: [
      ...(extractionRowsByPost['Poste 1'] || []),
      ...(extractionRowsByPost['Poste 2'] || []),
      ...(extractionRowsByPost['Poste 3'] || [])
    ].filter(r => r.treuilliste).length,

    maintenance: [
      ...(maintenanceRowsByPost['Poste 1'] || []),
      ...(maintenanceRowsByPost['Poste 2'] || []),
      ...(maintenanceRowsByPost['Poste 3'] || [])
    ].filter(r => r.agentMatricule).length,
  };

  const nonEmptyChantiersCount = completenessStats.minage;

  // Evaluate Niveau 2 lock status
  const isLockedByNiveau2 = (() => {
    if (!validationInfo || validationInfo.status !== 'valide' || !validationInfo.validatedAt) {
      return false;
    }
    const elapsedMs = currentTime - new Date(validationInfo.validatedAt).getTime();
    const exceeds24h = elapsedMs > 24 * 60 * 60 * 1000;
    
    // Check if there is an active approved reopening request
    const hasActiveReopen = modRequests.some(r => {
      if (r.status !== 'approved') return false;
      const reopenTime = r.reopenUntil ? new Date(r.reopenUntil).getTime() : 0;
      return currentTime < reopenTime;
    });

    return exceeds24h && !hasActiveReopen;
  })();

  const renderPlanningStatusBanner = () => {
    if (isMonthClosedForPlanning) {
      const closedDateFormatted = monthClosureInfo?.closedAt 
        ? format(new Date(monthClosureInfo.closedAt), 'dd/MM/yyyy à HH:mm')
        : '';
      return (
        <div className="p-[1.5px] bg-gradient-to-r from-red-600 via-amber-500 to-red-700 rounded-2xl mb-2.5 shadow-md animate-fade-in">
          <div className="bg-red-50 rounded-2xl p-4 flex items-center gap-3 text-red-900 text-[11px] font-medium select-none w-full">
            <span className="text-xl shrink-0">🔒</span>
            <div>
              <span className="font-black text-red-800 uppercase text-[9px] tracking-widest block mb-0.5">
                Mois clôturé — Aucune modification possible
              </span>
              Le mois {selectedDate.substring(0, 7)} a été clôturé le {closedDateFormatted} par <strong>{monthClosureInfo?.closedBy || 'Administrateur'}</strong>. Toute intervention est définitivement interdite.
            </div>
          </div>
        </div>
      );
    }

    if (!isPlanningSavedInDb) return null;
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const formattedDate = selectedDate.split('-').reverse().join('/');

    // 1. Check if we are locked by Niveau 2 (validated and > 24 hours past validation, without active approved request)
    if (isLockedByNiveau2) {
      const valDateFormatted = validationInfo?.validatedAt 
        ? format(new Date(validationInfo.validatedAt), 'dd/MM/yyyy à HH:mm') 
        : '';
        
      const pendingReq = modRequests.find(r => r.status === 'pending');
      const rejectedReq = modRequests.find(r => r.status === 'rejected');

      return (
        <div className="p-[1.5px] bg-gradient-to-r from-red-600 via-amber-500 to-red-700 rounded-2xl mb-2.5 shadow-md">
          <div className="bg-red-50 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 text-red-955 text-[11px] font-medium leading-normal select-none">
            <div className="flex items-center gap-3">
              <span className="text-xl shrink-0">🔒</span>
              <div>
                <span className="font-black text-red-800 uppercase text-[9px] tracking-widest block mb-0.5">Planification verrouillée — Niveau 2</span>
                Planification verrouillée — validée le <strong>{valDateFormatted}</strong> par <strong>{validationInfo?.validatedBy || 'Administrateur'}</strong>. Toute modification requiert une approbation direction ou admin.
              </div>
            </div>
            
            <div className="flex flex-col items-stretch md:items-end gap-1.5 shrink-0">
              {pendingReq ? (
                <span className="bg-amber-100 text-amber-800 font-extrabold px-3 py-1.5 rounded-lg text-[9px] uppercase tracking-wide border border-amber-200 bg-amber-50 flex items-center gap-1.5">
                  ⏳ Demande de modification en attente d'approbation
                </span>
              ) : rejectedReq ? (
                <div className="flex flex-col items-stretch md:items-end gap-1">
                  <span className="bg-red-100 text-red-800 font-extrabold px-3 py-1 bg-red-100 border border-red-200 rounded-lg text-[9px] uppercase tracking-wide">
                    ❌ Demande rejetée par l'admin
                  </span>
                  <span className="text-[9px] text-slate-500 italic max-w-xs truncate" title={rejectedReq.rejectReason}>
                    Motif : {rejectedReq.rejectReason || 'Non spécifié'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setRequestReason('');
                      setIsRequestModalOpen(true);
                    }}
                    className="bg-sky-600 hover:bg-sky-700 text-white font-bold px-2.5 py-1 rounded text-[9.5px] uppercase tracking-wider shadow-xs shrink-0 cursor-pointer mt-1"
                  >
                    Faire une nouvelle demande
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setRequestReason('');
                    setIsRequestModalOpen(true);
                  }}
                  className="bg-red-600 hover:bg-red-700 text-white font-black px-4 py-2 rounded-xl text-[10px] uppercase tracking-wider shadow-sm hover:shadow active:translate-y-px transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  📝 Demander une modification
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    // 2. Check if we have an active approved reopening request window
    const activeReopenRequest = modRequests.find(r => {
      if (r.status !== 'approved') return false;
      const reopenUntilTime = r.reopenUntil ? new Date(r.reopenUntil).getTime() : 0;
      return reopenUntilTime > currentTime;
    });

    if (activeReopenRequest) {
      const diffMs = new Date(activeReopenRequest.reopenUntil).getTime() - currentTime;
      const diffMinutes = Math.max(0, Math.ceil(diffMs / 1000 / 60));
      return (
        <div className="p-[1.5px] bg-gradient-to-r from-sky-400 via-[#ffd700] to-sky-500 rounded-2xl mb-2.5 shadow-md">
          <div className="bg-sky-50 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 text-sky-955 text-[11px] font-medium leading-normal">
            <div className="flex items-center gap-3">
              <span className="text-xl shrink-0">🔓</span>
              <div>
                <span className="font-black text-sky-700 uppercase text-[9px] tracking-widest block mb-0.5">Fenêtre temporaire de modification active</span>
                Planification réouverte temporairement par <strong>{activeReopenRequest.approvedBy || 'Admin'}</strong>.<br />
                Toutes les modifications sont autorisées et seront tracées. Temps d'uniquement 2 heures accordé. Reste : <strong>{diffMinutes} minute{diffMinutes > 1 ? 's' : ''}</strong>.
              </div>
            </div>
            <span className="bg-sterile/10 text-sky-800 font-black px-3 py-1.5 rounded-lg text-[9.5px] uppercase border border-sterile/20 animate-pulse self-center">
              ⚡ EDITION RE-AUTORISÉE ({diffMinutes} min)
            </span>
          </div>
        </div>
      );
    }

    // 3. Fallback to normal status banners if not locked
    let message = "";
    let icon = "📋";
    if (selectedDate < todayStr) {
      message = `⚠️ La planification du ${formattedDate} est déjà enregistrée. Toute modification sera tracée.`;
      icon = "🗄️";
    } else if (selectedDate === todayStr) {
      message = "Planning en cours d'exécution pour aujourd'hui.";
      icon = "⚡";
    } else {
      message = "Un planning futur est déjà programmé pour cette date.";
      icon = "📅";
    }

    const isPast = selectedDate < todayStr;
    const bannerGradient = isPast
      ? "from-amber-500/40 via-amber-400/95 to-amber-500/40"
      : "from-red-500/45 via-[#ffd700] to-[#00BFFF]/75";
    
    const bannerBgClass = isPast ? "bg-amber-50/90 text-amber-900" : "bg-sky-50/70 text-sky-955";
    const headerClass = isPast 
      ? "font-black text-amber-800 uppercase text-[8.5px] tracking-widest block mb-0.5"
      : "font-black text-sky-900 uppercase text-[8.5px] tracking-widest block mb-0.5";

    return (
      <div className={`p-[1.5px] bg-gradient-to-r ${bannerGradient} rounded-2xl mb-2.5 shadow-sm`}>
        <div className={`${bannerBgClass} rounded-2xl p-3.5 flex items-center gap-3 text-[11px] font-medium leading-normal select-none`}>
          <span className="text-base">{icon}</span>
          <div>
            <span className={headerClass}>Statut de la planification</span>
            {message}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Unified Header Banner with Banner excellence image */}
      <div 
        id="unified-planning-banner" 
        className="p-3 sm:p-6 md:p-8 rounded-2xl sm:rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden flex flex-col items-center justify-center text-center gap-6"
      >
        {/* Banner Image Background (100% original, untouched) */}
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
          style={{ backgroundImage: `url(${bannerExcellenceImg})` }}
        />

        <div className="relative z-10 w-full flex flex-col items-center justify-center text-center gap-6">
          {/* Centered Column: Header Title on One Line, Subtitle, Date & Shift controls */}
          <div className="flex flex-col justify-center items-center text-center space-y-3.5 max-w-3xl px-2 pl-6 sm:pl-12 lg:pl-16 mx-auto w-full">
            {/* Upper Decorative Gold Line */}
            <div className="subtle-glow-line w-full opacity-80" />
            
            {/* Premium Gold Shimmer Title - Pushed slightly right to avoid hiding the raw gold in the banner image */}
            <h1 className="gold-title my-1 select-none text-[15px] sm:text-lg md:text-xl lg:text-[23px] tracking-[0.06em] whitespace-normal sm:whitespace-nowrap leading-none text-center">
              PLANIFICATION — ORDONNANCEMENT SMI
            </h1>
            
            {/* Lower Decorative Gold Line */}
            <div className="subtle-glow-line w-full opacity-80" />

            {/* Subtitle directly on banner */}
            <p className="uppercase tracking-[0.2em] my-1.5 inline-block px-3 py-0.5 rounded-full bg-black/35 backdrop-blur-sm text-[9px] md:text-[10px] font-extrabold text-amber-50 text-center shadow-sm">
              Cahier de chargement théorique • Exploitation Minière Souterraine Imiter
            </p>

            {/* Centered shift and date options paired inside harmonized Amber/Gold capsules */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1.5 w-full">
              <div className="inline-flex items-center gap-2 bg-amber-50/60 border border-amber-100/80 px-3 py-1.5 rounded-xl shadow-xs">
                <span className="text-[10px] font-black uppercase text-minage tracking-wider flex items-center gap-1">
                  📅 Plan théorique du :
                </span>
                <input 
                  type="date"
                  value={selectedDate}
                  onChange={e => setSelectedDate(e.target.value)}
                  className="bg-white hover:bg-amber-50/30 text-slate-950 font-extrabold text-[12px] uppercase border border-amber-200 rounded-lg px-2.5 py-1 outline-none focus:ring-1 focus:ring-[#b8860b]/30 cursor-pointer transition-colors"
                />
              </div>

              {(activeSheetTab === 'minage' || activeSheetTab === 'deblayage') ? (
                <div className="inline-flex items-center gap-2 bg-amber-50/80 border border-amber-200/80 px-3 py-1.5 rounded-xl shadow-xs">
                  <span className="text-[10px] font-black uppercase text-amber-800 tracking-wider">
                    📚 3 postes synchronisés en continu
                  </span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 bg-amber-50/50 border border-amber-200 px-3 py-1 rounded-xl shadow-xs">
                  <span className="text-[10px] font-extrabold uppercase text-amber-800 tracking-wider">
                    Poste actif :
                  </span>
                  <select 
                    value={selectedPost}
                    onChange={e => setSelectedPost(e.target.value as any)}
                    className="bg-white text-slate-950 font-extrabold text-[11px] uppercase border border-amber-200 rounded-lg px-2 py-0.5 outline-none cursor-pointer focus:ring-1 focus:ring-[#b8860b]/30 transition-colors"
                  >
                    <option value="Poste 1">POSTE 1 (MATIN)</option>
                    <option value="Poste 2">POSTE 2 (MIDI)</option>
                    <option value="Poste 3">POSTE 3 (NUIT)</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Centered Controls Row: View toggles & Quick action items */}
          <div className="flex flex-wrap items-center justify-center gap-4 w-full mx-auto">
            {/* Top view switcher buttons - Premium Amber styling */}
            <div className="flex gap-1 p-1 bg-slate-100 rounded-xl w-full max-w-xs border border-slate-200 shadow-xs justify-center">
                <button 
                  onClick={() => setViewMode('sheet')}
                  className={`flex-1 px-4 py-1.5 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all text-center cursor-pointer ${
                    viewMode === 'sheet' 
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' 
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                  }`}
                >
                  🟩 Planification
                </button>
                <button 
                  onClick={() => setViewMode('history')}
                  className={`flex-1 px-4 py-1.5 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all text-center cursor-pointer ${
                    viewMode === 'history' 
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' 
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                  }`}
                >
                  📋 Cahiers ({planningsHistory.length})
                </button>
              </div>

              {/* Bottom action buttons aligned perfectly at the bottom */}
              {viewMode === 'sheet' && (
                <div className="flex flex-wrap justify-center lg:justify-end gap-1.5 w-full items-center mt-auto">
                  {lastAutosaveTime && (
                    <span className="text-[8.5px] text-slate-400 font-medium select-none mr-2">
                      💾 Brouillon local sauvé à {format(lastAutosaveTime, 'HH:mm')}
                    </span>
                  )}
                  <button
                    onClick={() => setIsAuditDrawerOpen(true)}
                    className="bg-slate-50 hover:bg-amber-50/50 text-slate-800 hover:text-minage border border-slate-200 hover:border-amber-200 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                    title="Consulter le registre d'audit et historique des événements"
                  >
                    🪵 Traces Audit
                  </button>
                  <ExcelExportButton
                    selectedDate={selectedDate}
                    minageRowsByPost={minageRowsByPost}
                    deblayageRowsByPost={deblayageRowsByPost}
                    extractionRowsByPost={extractionRowsByPost}
                    maintenanceRowsByPost={maintenanceRowsByPost}
                    sectorChiefs={sectorChiefs}
                    chantiers={chantiers}
                    employees={employees}
                  />
                  <button
                    onClick={triggerDuplicatePreviousDay}
                    disabled={isLockedByNiveau2 || isMonthClosedForPlanning}
                    className={`border px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all flex items-center gap-1 shadow-xs font-sans ${isLockedByNiveau2 || isMonthClosedForPlanning ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60' : 'bg-amber-50 hover:bg-amber-100/70 text-amber-800 border-amber-200/80 cursor-pointer'}`}
                    title="Dupliquer la planification complète du jour précédent J-1"
                  >
                    <Copy className="w-3 h-3 text-amber-600" /> Dupliquer J-1
                  </button>

                  <button
                    onClick={loadPlanningWorkbook}
                    className="bg-slate-50 hover:bg-amber-50/50 text-slate-800 hover:text-minage border border-slate-200 hover:border-amber-200 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all flex items-center gap-1 cursor-pointer"
                    title="Réinitialiser ou recharger depuis le cloud"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-minage" /> Recharger
                  </button>
                  <button
                    onClick={savePlanningWorkbook}
                    disabled={saveStatus === 'saving' || isLockedByNiveau2 || isMonthClosedForPlanning}
                    className={`font-black px-4 py-1.5 rounded-lg text-[9.5px] uppercase tracking-wider flex items-center gap-2 transition-all shadow-md active:translate-y-px hover:scale-[1.02] active:scale-[0.98] ${
                      isLockedByNiveau2 || isMonthClosedForPlanning
                        ? 'bg-slate-200 text-slate-400 border border-slate-200 cursor-not-allowed opacity-60' 
                        : 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] hover:from-[#a07409] hover:to-[#e5bf4e] text-slate-950 cursor-pointer border border-minage/30'
                    }`}
                    title="Enregistrer durablement ce document"
                  >
                    <Save className="w-3.5 h-3.5" /> 
                    {saveStatus === 'saving' ? '...' : saveStatus === 'saved' ? 'Enregistré !' : 'Graver'}
                  </button>
                  {isPlanningSavedInDb && (!validationInfo || validationInfo.status !== 'valide') && !isMonthClosedForPlanning && (
                    <button
                      onClick={validatePlanningWorkbook}
                      disabled={saveStatus === 'saving'}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-black px-3.5 py-1.5 rounded-lg text-[9px] uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-sm active:translate-y-px cursor-pointer"
                      title="Valider officiellement cette planification"
                    >
                      <Check className="w-3.5 h-3.5" /> Valider
                    </button>
                  )}
                  {validationInfo?.status === 'valide' && (
                    <div className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase flex items-center gap-1.5 shadow-sm select-none">
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>
                        ✓ Validée {validationInfo.validatedAt ? (() => {
                          try {
                            return `le ${format(new Date(validationInfo.validatedAt), 'dd/MM/yyyy à HH:mm')}`;
                          } catch {
                            return '';
                          }
                        })() : ''} par {validationInfo.validatedBy}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

      {loading ? (
        <div className="py-20 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest animate-pulse">
          Synchronisation du planning avec Firestore...
        </div>
      ) : viewMode === 'sheet' ? (
        <div className="space-y-4">
          
          {/* Signature & Audit Info Badge Bar — Frise de cycle de vie */}
          {signatureInfo && (
            <div className="mx-1 flex flex-col sm:flex-row sm:items-center sm:flex-wrap gap-2 text-[10px] text-slate-500/80 bg-slate-50 border border-slate-200 rounded-lg py-2 px-3 shadow-xs">
              {/* Jalon 1 — Initialisée */}
              <div className="flex items-center gap-1.5 select-none">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                <span>
                  <strong className="text-slate-500 font-black uppercase text-[8px] tracking-wider">Initialisée</strong> — <strong className="text-slate-800 font-extrabold">{signatureInfo.savedBy}</strong> {signatureInfo.savedAt ? (() => {
                    try { return `· ${format(new Date(signatureInfo.savedAt), 'dd/MM/yyyy à HH:mm')}`; } catch { return ''; }
                  })() : ''}
                </span>
              </div>

              {/* Jalon 2 — Dernière modification */}
              {signatureInfo.lastModifiedBy && (
                <div className="flex items-center gap-1.5 select-none sm:border-l sm:border-slate-200 sm:pl-3">
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                  <span>
                    <strong className="text-slate-500 font-black uppercase text-[8px] tracking-wider">Modifiée</strong> — <strong className="text-slate-800 font-extrabold">{signatureInfo.lastModifiedBy}</strong> {signatureInfo.lastModifiedAt ? (() => {
                      try { return `· ${format(new Date(signatureInfo.lastModifiedAt), 'dd/MM/yyyy à HH:mm')}`; } catch { return ''; }
                    })() : ''}
                  </span>
                </div>
              )}

              {/* Jalon 3 — Validée & verrouillée (uniquement si validée) */}
              {validationInfo?.status === 'valide' && (
                <div className="flex items-center gap-1.5 select-none sm:border-l sm:border-slate-200 sm:pl-3">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                  <span>
                    <strong className="text-amber-700 font-black uppercase text-[8px] tracking-wider">🔒 Validée & verrouillée</strong> — <strong className="text-slate-800 font-extrabold">{validationInfo.validatedBy || 'Administrateur'}</strong> {validationInfo.validatedAt ? (() => {
                      try { return `· ${format(new Date(validationInfo.validatedAt), 'dd/MM/yyyy à HH:mm')}`; } catch { return ''; }
                    })() : ''}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* SPREADSHEET WORKSPACE */}
          <div className="w-full space-y-4 bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
            
            {draftAvailable && (
              <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4 text-amber-900 text-[11px] font-medium select-none w-full shadow-sm animate-fade-in mb-3">
                <div className="flex items-center gap-3">
                  <span className="text-xl shrink-0">💾</span>
                  <div>
                    <span className="font-black text-amber-800 uppercase text-[9px] tracking-widest block mb-0.5">
                      Brouillon local non enregistré disponible
                    </span>
                    Un brouillon non enregistré existe pour le {selectedDate.split('-').reverse().join('/')} (sauvegardé le {format(new Date(draftAvailable.savedAt), 'dd/MM/yyyy à HH:mm')}). Voulez-vous le restaurer ?
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={restoreLocalDraft}
                    className="bg-amber-600 hover:bg-amber-700 text-white font-extrabold px-3 py-1.5 rounded-lg text-[9.5px] uppercase tracking-wider transition-all shadow-xs cursor-pointer"
                  >
                    Restaurer le brouillon
                  </button>
                  <button
                    onClick={discardLocalDraft}
                    className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-extrabold px-3 py-1.5 rounded-lg text-[9.5px] uppercase tracking-wider transition-all shadow-xs cursor-pointer"
                  >
                    Ignorer
                  </button>
                </div>
              </div>
            )}

            {renderPlanningStatusBanner()}

            {/* Sheet Tabs */}
            <div className="relative pb-6">
              <div className="p-[1.5px] bg-gradient-to-r from-red-600/70 via-amber-400 to-[#00BFFF]/75 rounded-2xl shadow-[0_4px_24px_rgba(148,163,184,0.06)] backdrop-blur-md">
                <div className="flex overflow-x-auto sm:flex-wrap items-center justify-start sm:justify-center bg-white/95 rounded-2xl p-1.5 sm:p-2.5 gap-1.5 select-none scrollbar-thin">
                  {[
                    { 
                      id: 'minage', 
                      label: 'Sheet 1 - Alignement Forage & Minage', 
                      icon: Hammer,
                      activeClass: 'border-red-200 bg-red-50 text-red-700 shadow-[0_4px_12px_rgba(220,38,38,0.08)]', 
                      inactiveClass: 'text-slate-500 hover:text-red-700 hover:bg-red-50/40 hover:border-red-100',
                      glowDot: 'bg-red-600 shadow-[0_0_8px_rgba(220,38,38,0.5)]'
                    },
                    { 
                      id: 'deblayage', 
                      label: 'Sheet 2 - Programme Déblayage & Vol', 
                      icon: Tractor,
                      activeClass: 'border-sky-200 bg-sky-50 text-sky-600 shadow-[0_4px_12px_rgba(14,165,233,0.08)]', 
                      inactiveClass: 'text-slate-500 hover:text-sky-600 hover:bg-sky-50/40 hover:border-sky-100',
                      glowDot: 'bg-sky-500 shadow-[0_0_8px_rgba(14,165,233,0.5)]'
                    },
                    { 
                      id: 'boulonnage', 
                      label: 'Sheet 3 - Boulonnage & Soutènement', 
                      icon: ShieldCheck,
                      activeClass: 'border-amber-200 bg-amber-50/80 text-amber-700 shadow-[0_4px_12px_rgba(217,119,6,0.1)]', 
                      inactiveClass: 'text-slate-500 hover:text-amber-700 hover:bg-amber-50/40 hover:border-amber-100',
                      glowDot: 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.6)]'
                    },
                    { 
                      id: 'extraction', 
                      label: 'Sheet 4 - Objectifs Extraction', 
                      icon: Train,
                      activeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700 shadow-[0_4px_12px_rgba(5,150,105,0.08)]', 
                      inactiveClass: 'text-slate-500 hover:text-emerald-700 hover:bg-emerald-50/40 hover:border-emerald-100',
                      glowDot: 'bg-emerald-600 shadow-[0_0_8px_rgba(5,150,105,0.5)]'
                    },
                    { 
                      id: 'maintenance', 
                      label: 'Sheet 5 - Brigade Maintenance Programmée', 
                      icon: Wrench,
                      activeClass: 'border-purple-200 bg-purple-50 text-purple-700 shadow-[0_4px_12px_rgba(147,51,234,0.08)]', 
                      inactiveClass: 'text-slate-500 hover:text-purple-700 hover:bg-purple-50/40 hover:border-purple-100',
                      glowDot: 'bg-purple-600 shadow-[0_0_8px_rgba(147,51,234,0.5)]'
                    },
                  ].map(sheet => {
                    const isActive = activeSheetTab === sheet.id;
                    const IconComponent = sheet.icon;
                    return (
                      <button
                        key={sheet.id}
                        onClick={() => setActiveSheetTab(sheet.id as any)}
                        className={`px-4 py-2 text-[10px] rounded-xl uppercase tracking-wider transition-all duration-300 flex items-center gap-2.5 select-none cursor-pointer border ${
                          isActive 
                            ? `${sheet.activeClass} font-black` 
                            : `${sheet.inactiveClass} font-semibold border-transparent`
                        }`}
                      >
                        {IconComponent && (
                          <IconComponent className={`w-3.5 h-3.5 ${isActive ? 'opacity-100 scale-105' : 'opacity-55'} transition-all duration-300`} />
                        )}
                        <span>{sheet.label}</span>
                        <span className={`w-1.5 h-1.5 rounded-full transition-all duration-300 ${
                          isActive ? `${sheet.glowDot} animate-pulse scale-110` : 'bg-slate-200'
                        }`} />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Option 1: Single Blended Hydromines Gradient Separator Line */}
              <div className="absolute -bottom-1 left-0 right-0 flex items-center justify-center pointer-events-none select-none">
                <div className="h-[2.5px] w-full max-w-xl rounded-full bg-gradient-to-r from-transparent via-red-600/80 via-amber-400 via-[#00BFFF]/90 to-transparent shadow-[0_1px_8px_rgba(255,215,0,0.45)]" />
              </div>
            </div>

            <fieldset key={`${selectedDate}-${isLockedByNiveau2}-${isMonthClosedForPlanning}`} disabled={isLockedByNiveau2 || isMonthClosedForPlanning} className={(isLockedByNiveau2 || isMonthClosedForPlanning) ? "pointer-events-none opacity-90 select-none cursor-not-allowed" : ""}>
            {/* SHEET 1: BLASTING & MINAGE INTERACTIVE EXCEL GRID (3 SHIFTS VERTICALLY STACKED) */}
            {activeSheetTab === 'minage' && (
              <div className="space-y-8">
                {(() => {
                  let globalIdxCounter = 0;
                  const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
                  const postHoursLabels: Record<string, string> = {
                    'Poste 1': '07h - 14h',
                    'Poste 2': '15h - 22h',
                    'Poste 3': '23h - 06h'
                  };

                  return posts.map(p => {
                    const rowsForPost = minageRowsByPost[p] || [];
                    const SECTOR_ORDER = ['Imiter 1', 'Imiter 2', 'Imiter Est', 'Imiter Est Bure', 'Autres / Non classés'];

                    return (
                      <div key={p} className="p-[1.5px] bg-gradient-to-r from-red-600/70 via-amber-400 to-[#00BFFF]/75 rounded-2xl shadow-sm">
                        <div className="bg-white p-4 rounded-2xl h-full">
                        {/* Shifty/Post block banner */}
                        <div className="relative flex flex-col items-center justify-center mb-5 mt-1 select-none">
                          <h4 className="text-[13px] font-black uppercase tracking-[0.25em] flex items-center gap-2">
                            <Hammer className="w-4 h-4 text-minage" />
                            <span className="bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                              {p}
                            </span>
                            <span className="font-extrabold tracking-normal text-[11px] bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                              ({postHoursLabels[p]})
                            </span>
                          </h4>
                          <div className="w-16 h-[1.5px] bg-gradient-to-r from-transparent via-[#b8860b]/35 to-transparent mt-1.5" />
                          
                          {/* Option B: Max right Add Bolting Station Dropdown */}
                          <div className="relative sm:absolute right-0 sm:top-1/2 sm:-translate-y-1/2 flex items-center gap-2 mt-2 sm:mt-0">
                            <span className="text-[9.5px] font-black text-slate-400 uppercase tracking-wider hidden md:inline">🛡️ AJOUTER BOULONNAGE :</span>
                            <select
                              value=""
                              onChange={(e) => {
                                if (e.target.value) {
                                  addBoltingForSector(p, e.target.value);
                                  e.target.value = "";
                                }
                              }}
                              className="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 text-[10px] font-black uppercase tracking-wider px-3 py-1.5 rounded-lg border border-amber-400/40 outline-none cursor-pointer shadow-sm transition-all"
                            >
                              <option value="" disabled className="text-slate-500 font-extrabold">➕ SELECTIONNER SECTEUR</option>
                              <option value="Imiter 1" className="bg-white text-slate-950 font-semibold">Secteur Imiter 1</option>
                              <option value="Imiter 2" className="bg-white text-slate-950 font-semibold">Secteur Imiter 2</option>
                              <option value="Imiter Est" className="bg-white text-slate-950 font-semibold">Secteur Imiter Est</option>
                            </select>
                          </div>
                        </div>

                        <div className="overflow-x-auto scrollbar-thin overscroll-x-contain rounded-lg border border-slate-200">
                          <table className="w-full text-left border-collapse text-[11px] min-w-[780px]">
                            <thead>
                              <tr className="bg-[#0f172a] text-white border-b-2 border-minage select-none text-[9.5px] font-extrabold tracking-[0.08em] uppercase sticky top-0 z-10">
                                <th className="p-3 border-r border-slate-700/40 text-center w-8 select-none bg-slate-900 text-minage-bright font-black sticky top-0 left-0 z-30">#</th>
                                <th className="p-3 min-w-[124px] border-r border-slate-700/40 bg-slate-900 text-minage-bright font-black tracking-[0.08em] sticky top-0 left-8 z-30 border-l-2 border-l-[#b8860b] shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">Chantier</th>
                                <th className="p-3 min-w-[144px] border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Mineur (Matricule / Nom)</th>
                                <th className="p-3 min-w-[144px] border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Aide-Mineur</th>
                                <th className="p-3 border-r border-slate-700/40 w-20 text-center text-slate-300 font-semibold">Section</th>
                                <th className="p-3 border-r border-slate-700/40 w-24 text-center text-slate-300 font-semibold">Type Barre</th>
                                <th className="p-3 border-r border-slate-700/40 w-20 text-center text-amber-200 font-black">Métrage planifié</th>
                                <th className="p-3 border-r border-slate-700/40 w-16 text-center text-slate-300 font-semibold">Trous prévus</th>
                                <th className="p-3 border-r border-slate-700/40 w-16 text-center text-amber-200 font-black">ANFO (kg)</th>
                                <th className="p-3 border-r border-slate-700/40 w-16 text-center text-slate-300 font-semibold">Tovex (kg)</th>
                                <th className="p-3 text-center w-16 text-amber-200 font-black">Amorces</th>
                                
                              </tr>
                            </thead>
                            <tbody>
                              {SECTOR_ORDER.map(sec => {
                                const sectorRowsWithIdx = rowsForPost
                                  .map((row, idx) => ({ row, idx }))
                                  .filter(item => (item.row.sectorGroup || 'Autres / Non classés') === sec);

                                if (sectorRowsWithIdx.length === 0) return null;

                                return (
                                  <React.Fragment key={sec}>
                                    {/* Sector Header Badge Row */}
                                    <tr className="bg-slate-50/80 border-y border-slate-200 select-none">
                                      <td colSpan={11} className="py-2.5 px-3">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                          <div className="flex flex-wrap items-center gap-2">
                                            {(() => {
                                              const style = getSectorBadgeStyles(sec);
                                              return (
                                                <span className={`inline-flex items-center gap-2 px-3 py-1 text-[10px] font-extrabold uppercase rounded-lg ${style.bg}`}>
                                                  <span className={`w-2 h-2 rounded-full ${style.dot} animate-pulse`} />
                                                  {sec === 'Autres / Non classés' ? 'Autres chantiers non classés' : sec}
                                                </span>
                                              );
                                            })()}
                                          </div>
                                          
                                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                                            {/* Button inline in header for high compactness */}
                                            <button
                                              type="button"
                                              onClick={() => addRowToMinageSector(p, sec)}
                                              className="text-[9.5px] font-black text-white hover:bg-sky-600 bg-sterile border border-transparent px-2.5 py-1.5 rounded transition-all cursor-pointer flex items-center gap-1 uppercase tracking-wider shadow-xs"
                                              title={`Ajouter un chantier de production à ${sec}`}
                                            >
                                              + Ajouter Ligne
                                            </button>

                                            {/* Sector Chief Selection */}
                                            {sec !== 'Autres / Non classés' && (
                                              <div className="flex items-center gap-2 bg-white border border-slate-200 px-3 py-1 rounded-lg shadow-sm">
                                                <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest">
                                                  👨‍✈️ {p === 'Poste 1' ? 'Responsable de secteur' : 'Chef de poste'} :
                                                </span>
                                                <div className="w-56 text-black font-semibold text-[10.5px]">
                                                  <MatriculeAutocomplete
                                                    value={sectorChiefs[p]?.[sec as 'Imiter 2' | 'Imiter 1' | 'Imiter Est'] || ''}
                                                    onChange={(matricule) => {
                                                      setSectorChiefs(prev => ({
                                                        ...prev,
                                                        [p]: {
                                                          ...(prev[p] || {}),
                                                          [sec]: matricule
                                                        }
                                                      }));
                                                    }}
                                                    employees={employees}
                                                    sector={sec !== 'Autres / Non classés' ? sec : undefined}
                                                    fonctions={['CHEF']}
                                                    post={p}
                                                    placeholder="Saisir Matricule Chef..."
                                                  />
                                                </div>
                                              </div>
                                            )}

                                            {/* Sector Boutefeu Selection */}
                                            {sec !== 'Autres / Non classés' && (
                                              p !== 'Poste 3' ? (
                                                <div className="flex items-center gap-2 bg-amber-50/75 border border-amber-200 px-3 py-1 rounded-lg shadow-sm">
                                                  <span className="text-[9px] font-black text-amber-800 uppercase tracking-widest flex items-center gap-1 select-none">
                                                    💣 Boutefeu :
                                                  </span>
                                                  <div className="w-56 text-black font-semibold text-[10.5px]">
                                                    <MatriculeAutocomplete
                                                      value={sectorBoutefeus[p]?.[sec as 'Imiter 2' | 'Imiter 1' | 'Imiter Est'] || ''}
                                                      onChange={(matricule) => {
                                                        setSectorBoutefeus(prev => ({
                                                          ...prev,
                                                          [p]: {
                                                            ...(prev[p] || {}),
                                                            [sec]: matricule
                                                          }
                                                        }));
                                                      }}
                                                      employees={employees}
                                                      fonctions={['BOUTEFEU']}
                                                      post={p}
                                                      placeholder="Saisir Boutefeu..."
                                                    />
                                                  </div>
                                                </div>
                                              ) : (
                                                <div className="flex items-center gap-2 bg-slate-100 border border-slate-200 px-3 py-1 rounded-lg text-slate-500 text-[9px] font-black uppercase tracking-widest select-none">
                                                  💤 Hors poste Boutefeu
                                                </div>
                                              )
                                            )}
                                          </div>
                                        </div>
                                      </td>
                                    </tr>

                                    {/* Group matching rows */}
                                    {sectorRowsWithIdx.map(({ row, idx: flatIdx }, sIdx) => {
                                      const globalIdx = globalIdxCounter++;
                                      const options = chantiers.filter(c => sec === 'Autres / Non classés' || isSectorMatching(c.sector, sec));
                                      const hasChantier = options.some(o => o.id === row.chantierId);
                                      const fallbackChantier = row.chantierId && !hasChantier ? (chantiersById.get(row.chantierId) || null) : null;

                                      // Evaluate row span dynamically for miner, assistant, rounds, and meters columns
                                      const isChild = !!(row.remarks && row.remarks.includes('(Volée'));
                                      let rowSpan = 1;
                                      if (!isChild) {
                                        let nextIdx = sIdx + 1;
                                        while (
                                          nextIdx < sectorRowsWithIdx.length &&
                                          sectorRowsWithIdx[nextIdx].row.remarks &&
                                          sectorRowsWithIdx[nextIdx].row.remarks.includes('(Volée')
                                        ) {
                                          rowSpan++;
                                          nextIdx++;
                                        }
                                      }

                                      return (
                                        <tr 
                                          key={flatIdx}
                                          className="border-b border-slate-200 hover:bg-slate-50 focus-within:bg-amber-50/40 transition-colors"
                                        >
                                          {/* Line Index & Delete Action */}
                                          <td className="p-1 px-1.5 border-r border-slate-200 text-center text-[10.5px] text-slate-500 font-mono w-8 select-none relative group bg-slate-50 sticky left-0 z-20">
                                            <span className="group-hover:opacity-0 transition-opacity">{flatIdx + 1}</span>
                                            {isMinageRowRemovable(p, flatIdx) && (
                                              <button
                                                type="button"
                                                onClick={() => deleteMinageRowAt(p, flatIdx)}
                                                className="absolute inset-x-0.5 top-0.5 bottom-0.5 bg-red-55 hover:bg-red-100 text-red-600 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded cursor-pointer text-[10.5px] font-black border-none outline-none"
                                                title="Retirer cette ligne"
                                              >
                                                🗑️
                                              </button>
                                            )}
                                          </td>

                                          {/* Chantier dropdown selection */}
                                          <td className="p-1 border-r border-slate-200 min-w-[124px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40 sticky left-8 z-20 bg-white shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">
                                            <select
                                              value={row.chantierId}
                                              onChange={e => updateMinageCell(p, flatIdx, 'chantierId', e.target.value)}
                                              onKeyDown={handleKeyDown}
                                              className="w-full bg-transparent border-0 font-extrabold p-0.5 text-[11px] uppercase outline-none text-slate-800"
                                            >
                                              <option value="">(Vide)</option>
                                              {fallbackChantier && (
                                                <option value={fallbackChantier.id}>
                                                  {fallbackChantier.name || fallbackChantier.id} (Hors-sec)
                                                </option>
                                              )}
                                              {options.map(c => (
                                                <option key={c.id} value={c.id}>{c.name || c.id}</option>
                                              ))}
                                            </select>
                                          </td>

                                          {/* Mineur */}
                                          {!isChild && (
                                            <td rowSpan={rowSpan} className="p-0.5 border-r border-slate-200 min-w-[180px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40 align-middle">
                                              <MatriculeAutocomplete
                                                value={row.minerMatricule}
                                                onChange={(matricule) => updateMinageCell(p, flatIdx, 'minerMatricule', matricule)}
                                                employees={employees}
                                                sector={sec !== 'Autres / Non classés' ? sec : undefined}
                                                fonctions={['MINEUR']}
                                                alternativeFonctions={['AIDE_MINEUR']}
                                                post={p}
                                                placeholder="M-..."
                                                onKeyDown={handleKeyDown}
                                              />
                                            </td>
                                          )}

                                          {/* Aide-Mineur */}
                                          {!isChild && (
                                            <td rowSpan={rowSpan} className="p-0.5 border-r border-slate-200 min-w-[180px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40 align-middle">
                                              <MatriculeAutocomplete
                                                value={row.assistantMatricule}
                                                onChange={(matricule) => updateMinageCell(p, flatIdx, 'assistantMatricule', matricule)}
                                                employees={employees}
                                                sector={sec !== 'Autres / Non classés' ? sec : undefined}
                                                fonctions={['AIDE_MINEUR']}
                                                post={p}
                                                placeholder="M-..."
                                                onKeyDown={handleKeyDown}
                                              />
                                            </td>
                                          )}

                                          {/* Section */}
                                          <td className="p-1 border-r border-slate-200 w-20 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                            <select
                                              value={row.gallerySize}
                                              onChange={e => updateMinageCell(p, flatIdx, 'gallerySize', Number(e.target.value))}
                                              onKeyDown={handleKeyDown}
                                              className="w-full bg-transparent border-none text-center outline-none font-bold text-slate-800 text-[11px]"
                                            >
                                              <option value={9}>9 m²</option>
                                              <option value={12}>12 m²</option>
                                            </select>
                                          </td>

                                          {/* Type Barre */}
                                          {!isChild && (
                                            <td rowSpan={rowSpan} className="p-1 border-r border-slate-200 w-24 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40 align-middle">
                                              <select
                                                value={row.barType || '1.8m'}
                                                onChange={e => updateMinageCell(p, flatIdx, 'barType', e.target.value)}
                                                className="w-full bg-transparent border-none text-center outline-none font-bold text-slate-800 text-[11px]"
                                              >
                                                <option value="1.8m">1.8m</option>
                                                <option value="2.4m">2.4m</option>
                                              </select>
                                            </td>
                                          )}

                                          {/* Mètres prévus */}
                                          {!isChild && (
                                            <td rowSpan={rowSpan} className="p-1 border-r border-slate-200 w-20 text-center font-mono font-extrabold text-blue-600 bg-slate-50/80 select-none align-middle animate-fade-in">
                                              {(Number(row.meterage) || 0).toFixed(1)} m
                                            </td>
                                          )}

                                              {/* Trous prévus */}
                                              <td className="p-1 border-r border-slate-200 w-16 text-center relative group/trous focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                                {row.explosivesManualOverride ? (
                                                  <div className="flex items-center justify-center gap-1">
                                                    <input
                                                      type="number"
                                                      value={row.plannedHoles}
                                                      onChange={e => updateMinageCell(p, flatIdx, 'plannedHoles', Number(e.target.value))}
                                                      onKeyDown={handleKeyDown}
                                                      className="w-full bg-transparent text-center font-mono font-bold text-[11px] outline-none border-none py-0.5 text-red-655"
                                                    />
                                                    <button
                                                      type="button"
                                                      onClick={() => handleToggleManualOverride(p, flatIdx)}
                                                      className="text-red-500 font-extrabold cursor-pointer hover:scale-125 transition-transform"
                                                      title="Clic pour repasser au calcul automatique"
                                                    >
                                                      *
                                                    </button>
                                                  </div>
                                                ) : (
                                                  <div
                                                    onDoubleClick={() => handleToggleManualOverride(p, flatIdx)}
                                                    className="cursor-pointer font-bold text-[11px] text-center select-none py-1 hover:bg-sky-50 w-full text-slate-800"
                                                    title="Double-clic pour modifier manuellement"
                                                  >
                                                    {row.plannedHoles}
                                                  </div>
                                                )}

                                                {/* High-fidelity professional tooltip popover */}
                                                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/trous:block w-72 bg-slate-950 text-slate-100 text-[10.5px] p-3 rounded-xl shadow-2xl z-50 border border-slate-800 pointer-events-none transition-all duration-200 text-left">
                                                  <div className="font-extrabold text-sterile uppercase tracking-wider text-[9px] mb-1">
                                                    ℹ️ Spécifications de Tir & Forage
                                                  </div>
                                                  <p className="font-semibold leading-relaxed text-slate-200">
                                                    {row.gallerySize === 12 ? (
                                                      <>Le gabarit de foration théorique pour <strong className="text-white">12m²</strong> est de <strong className="text-white font-black">38 trous</strong>, mais seuls <strong className="text-sterile font-black">32 trous sont chargés</strong> (ce qui explique pourquoi <strong className="text-white font-black">32</strong> s\'affiche pour le chargement et les amorces).</>
                                                    ) : (
                                                      <>Le gabarit de foration théorique pour <strong className="text-white">9m²</strong> est de <strong className="text-white font-black">28 trous</strong>, mais seuls <strong className="text-sterile font-black">26 trous sont chargés</strong> (ce qui explique pourquoi <strong className="text-white font-black">26</strong> s\'affiche pour le chargement et les amorces).</>
                                                    )}
                                                  </p>
                                                  <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-950"></div>
                                                </div>
                                              </td>

                                              {/* ANFO */}
                                              <td className="p-1 border-r border-slate-200 w-16 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                                {row.explosivesManualOverride ? (
                                                  <div className="flex items-center justify-center gap-1">
                                                    <input
                                                      type="number"
                                                      value={row.anfo}
                                                      onChange={e => updateMinageCell(p, flatIdx, 'anfo', Number(e.target.value))}
                                                      onKeyDown={handleKeyDown}
                                                      className="w-full bg-transparent text-center font-mono font-bold text-[11px] outline-none border-none py-0.5 text-red-655"
                                                    />
                                                    <button
                                                      type="button"
                                                      onClick={() => handleToggleManualOverride(p, flatIdx)}
                                                      className="text-red-500 font-extrabold cursor-pointer hover:scale-125 transition-transform"
                                                      title="Clic pour repasser au calcul automatique"
                                                    >
                                                      *
                                                    </button>
                                                  </div>
                                                ) : (
                                                  <div
                                                    onDoubleClick={() => handleToggleManualOverride(p, flatIdx)}
                                                    className="cursor-pointer font-bold text-[11px] text-center select-none py-1 hover:bg-sky-50 w-full text-slate-800"
                                                    title="Double-clic pour modifier manuellement"
                                                  >
                                                    {row.anfo}
                                                  </div>
                                                )}
                                              </td>

                                              {/* Tovex */}
                                              <td className="p-1 border-r border-slate-200 w-16 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                                {row.explosivesManualOverride ? (
                                                  <div className="flex items-center justify-center gap-1">
                                                    <input
                                                      type="number"
                                                      step="0.5"
                                                      value={row.tovex}
                                                      onChange={e => updateMinageCell(p, flatIdx, 'tovex', Number(e.target.value))}
                                                      onKeyDown={handleKeyDown}
                                                      className="w-full bg-transparent text-center font-mono font-bold text-[11px] outline-none border-none py-0.5 text-red-655"
                                                    />
                                                    <button
                                                      type="button"
                                                      onClick={() => handleToggleManualOverride(p, flatIdx)}
                                                      className="text-red-500 font-extrabold cursor-pointer hover:scale-125 transition-transform"
                                                      title="Clic pour repasser au calcul automatique"
                                                    >
                                                      *
                                                    </button>
                                                  </div>
                                                ) : (
                                                  <div
                                                    onDoubleClick={() => handleToggleManualOverride(p, flatIdx)}
                                                    className="cursor-pointer font-bold text-[11px] text-center select-none py-1 hover:bg-sky-50 w-full text-slate-800"
                                                    title="Double-clic pour modifier manuellement"
                                                  >
                                                    {(Number(row.tovex) || 0).toFixed(1)}
                                                  </div>
                                                )}
                                              </td>

                                              {/* Amorces */}
                                              <td className="p-1 border-r border-slate-200 w-16 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                                {row.explosivesManualOverride ? (
                                                  <div className="flex items-center justify-center gap-1">
                                                    <input
                                                      type="number"
                                                      value={row.ammorces}
                                                      onChange={e => updateMinageCell(p, flatIdx, 'ammorces', Number(e.target.value))}
                                                      onKeyDown={handleKeyDown}
                                                      className="w-full bg-transparent text-center font-mono font-bold text-[11px] outline-none border-none py-0.5 text-red-655"
                                                    />
                                                    <button
                                                      type="button"
                                                      onClick={() => handleToggleManualOverride(p, flatIdx)}
                                                      className="text-red-500 font-extrabold cursor-pointer hover:scale-125 transition-transform"
                                                      title="Clic pour repasser au calcul automatique"
                                                    >
                                                      *
                                                    </button>
                                                  </div>
                                                ) : (
                                                  <div
                                                    onDoubleClick={() => handleToggleManualOverride(p, flatIdx)}
                                                    className="cursor-pointer font-bold text-[11px] text-center select-none py-1 hover:bg-sky-50 w-full text-slate-800"
                                                    title="Double-clic pour modifier manuellement"
                                                  >
                                                    {row.ammorces}
                                                  </div>
                                                )}
                                              </td>

                                          {/* Remarks */}
                                          <td className="hidden">
                                            <input
                                              type="text"

                                              value={row.remarks || ''}
                                              onChange={e => updateMinageCell(p, flatIdx, 'remarks', e.target.value)}
                                              onKeyDown={handleKeyDown}
                                              className="w-full bg-transparent border-0 font-semibold p-0 text-[10.5px] outline-none uppercase"
                                            />
                                          </td>
                                        </tr>
                                      );
                                    })}

                                    {/* Row additions footer removed - moved inline in header */}
                                  </React.Fragment>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {/* Dynamic Explosives Summary Bento Cards Per Post */}
                        <div className="mt-4 border-t border-dashed border-slate-200 pt-3 select-none">
                          <div className="flex items-center gap-1.5 mb-2">
                            <span className="text-[10px] font-black uppercase text-slate-500 tracking-[0.08em]">🧨 Bilan Estimé des Explosifs — {p}</span>
                          </div>
                          <div className="flex flex-col sm:flex-row items-stretch rounded-xl border border-slate-200 overflow-hidden bg-white">
                            {/* ANFO — dominant */}
                            <div className="flex-[1.4] px-4 py-3 border-b sm:border-b-0 sm:border-r border-slate-200 flex flex-col justify-center bg-amber-50/40">
                              <span className="text-[8.5px] font-black uppercase text-slate-400 tracking-[0.1em]">ANFO</span>
                              <span className="stat-num text-xl font-black text-minage leading-tight mt-0.5">
                                {(explosifsTotauxParPoste[p]?.anfo || 0).toFixed(1)}<span className="text-xs text-slate-400 font-bold"> kg</span>
                              </span>
                            </div>
                            {/* Tovex & Amorces — secondaires */}
                            <div className="flex-1 px-4 py-3 flex flex-col justify-center gap-2">
                              <div className="flex items-baseline justify-between">
                                <span className="text-[9px] font-bold uppercase text-slate-500 tracking-wider">Tovex</span>
                                <span className="stat-num text-sm font-black text-slate-800">{(explosifsTotauxParPoste[p]?.tovex || 0).toFixed(2)}<span className="text-[10px] text-slate-400 font-bold"> kg</span></span>
                              </div>
                              <div className="flex items-baseline justify-between border-t border-slate-100 pt-1.5">
                                <span className="text-[9px] font-bold uppercase text-slate-500 tracking-wider">Amorces / Déto</span>
                                <span className="stat-num text-sm font-black text-slate-800">{(explosifsTotauxParPoste[p]?.amorces || 0)}<span className="text-[10px] text-slate-400 font-bold"> u.</span></span>
                              </div>
                            </div>
                          </div>
                        </div>

                      </div>
                    </div>
                    );
                  });
                })()}
              </div>
            )}

            {/* SHEET 2: LOADER DEBLAYAGE INTERACTIVE EXCEL GRID (3 SHIFTS VERTICALLY STACKED) */}
            {activeSheetTab === 'deblayage' && (
              <div className="space-y-8">
                {(() => {
                  let globalIdxCounter = 0;
                  const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
                  const postHoursLabels: Record<string, string> = {
                    'Poste 1': '07h - 14h',
                    'Poste 2': '15h - 22h',
                    'Poste 3': '23h - 06h'
                  };

                  return posts.map(p => {
                    const rowsForPost = deblayageRowsByPost[p] || [];
                    const SECTOR_ORDER = ['Imiter 1', 'Imiter 2', 'Imiter Est', 'Imiter Est Bure', 'Autres / Non classés'];

                    return (
                      <div key={p} className="p-[1.5px] bg-gradient-to-r from-red-600/70 via-amber-400 to-[#00BFFF]/75 rounded-2xl shadow-sm">
                        <div className="bg-white p-4 rounded-2xl h-full">
                        {/* Shifty/Post block banner */}
                        <div className="flex flex-col items-center justify-center mb-5 mt-1 select-none">
                          <h4 className="text-[13px] font-black uppercase tracking-[0.25em] flex items-center gap-2">
                            <Tractor className="w-4 h-4 text-minage" />
                            <span className="bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                              {p}
                            </span>
                            <span className="font-extrabold tracking-normal text-[11px] bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                              ({postHoursLabels[p]})
                            </span>
                          </h4>
                          <div className="w-16 h-[1.5px] bg-gradient-to-r from-transparent via-[#b8860b]/35 to-transparent mt-1.5" />
                        </div>

                        <div className="overflow-x-auto scrollbar-thin overscroll-x-contain rounded-lg border border-slate-200">
                          <table className="w-full text-left border-collapse text-[11px] min-w-[720px]">
                            <thead>
                              <tr className="bg-[#0f172a] text-white border-b-2 border-minage select-none text-[9.5px] font-extrabold tracking-[0.08em] uppercase sticky top-0 z-10">
                                <th className="p-3 border-r border-slate-700/40 text-center w-8 select-none bg-slate-900 text-minage-bright font-black sticky top-0 left-0 z-30">#</th>
                                <th className="p-3 min-w-[124px] border-r border-slate-700/40 bg-slate-900 text-minage-bright font-black tracking-[0.08em] sticky top-0 left-8 z-30 border-l-2 border-l-[#b8860b] shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">Chantier de nettoyage</th>
                                <th className="p-3 min-w-[160px] border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Conducteur engin (Matricule / Nom)</th>
                                <th className="p-3 border-r border-slate-700/40 min-w-[140px] text-slate-300 font-semibold tracking-[0.08em]">Machine / Engin</th>
                                <th className="p-3 border-r border-slate-700/40 w-20 text-center text-slate-300 font-semibold">Godets planifiés</th>
                                <th className="p-3 border-r border-slate-700/40 w-24 text-center text-amber-200 font-black">Volume estimé (m³)</th>
                                <th className="p-3 text-center w-24 text-slate-300 font-semibold">Heures travail</th>
                              </tr>
                            </thead>
                            <tbody>
                              {SECTOR_ORDER.map(sec => {
                                const sectorRowsWithIdx = rowsForPost
                                  .map((row, idx) => ({ row, idx }))
                                  .filter(item => (item.row.sectorGroup || 'Autres / Non classés') === sec);

                                if (sectorRowsWithIdx.length === 0) return null;

                                return (
                                  <React.Fragment key={sec}>
                                    {/* Group Sector Header */}
                                    <tr className="bg-slate-50/80 border-y border-slate-200 select-none">
                                      <td colSpan={7} className="py-2 px-3">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                          <div className="flex flex-wrap items-center gap-2">
                                            {(() => {
                                              const style = getSectorBadgeStyles(sec);
                                              return (
                                                <span className={`inline-flex items-center gap-2 px-3 py-1 text-[10px] font-extrabold uppercase rounded-lg ${style.bg}`}>
                                                  <span className={`w-2 h-2 rounded-full ${style.dot} animate-pulse`} />
                                                  {sec === 'Autres / Non classés' ? 'Autres chantiers non classés' : sec}
                                                </span>
                                              );
                                            })()}
                                          </div>
                                          
                                          <div className="flex items-center gap-2 shadow-sm rounded-md bg-white p-0.5">
                                            {/* Button inline in header for high compactness */}
                                            <button
                                              type="button"
                                              onClick={() => addRowToDeblayageSector(p, sec)}
                                              className="text-[9px] font-black text-white hover:bg-sky-600 bg-sterile border border-transparent px-2.5 py-1.5 rounded transition-all cursor-pointer flex items-center gap-1 uppercase tracking-wider"
                                              title={`Ajouter un chantier de nettoyage à ${sec}`}
                                            >
                                              + Ajouter Ligne
                                            </button>

                                            <button
                                              type="button"
                                              onClick={() => addStockRowToDeblayageSector(p, sec)}
                                              className="text-[9px] font-black text-amber-950 hover:bg-amber-200 bg-amber-100 border border-amber-200 px-2.5 py-1.5 rounded transition-all cursor-pointer flex items-center gap-1 uppercase tracking-wider"
                                              title={`Ajouter un déblayage de stock à ${sec}`}
                                            >
                                              📦 + Stock Manuel
                                            </button>
                                            {sec === 'Imiter Est' && (
                                              <>
                                                <button
                                                  type="button"
                                                  onClick={() => addGoulouteRowToDeblayageSector(p)}
                                                  className="text-[9px] font-black text-sky-950 hover:bg-sky-200 bg-sky-100 border border-sky-200 px-2.5 py-1.5 rounded transition-all cursor-pointer flex items-center gap-1 uppercase tracking-wider"
                                                  title="Ajouter une ligne Remplissage de la goulotte (Imiter Est Bure)"
                                                >
                                                  🌊 + Goulotte
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => addFosseRowToDeblayageSector(p)}
                                                  className="text-[9px] font-black text-purple-950 hover:bg-purple-200 bg-purple-100 border border-purple-200 px-2.5 py-1.5 rounded transition-all cursor-pointer flex items-center gap-1 uppercase tracking-wider"
                                                  title="Ajouter une ligne Déblayage de la fosse (Imiter Est Bure)"
                                                >
                                                  🕳️ + Fosse
                                                </button>
                                              </>
                                            )}
                                          </div>
                                        </div>
                                      </td>
                                    </tr>

                                    {/* Sector matching rows */}
                                    {sectorRowsWithIdx.map(({ row, idx: flatIdx }) => {
                                      const globalIdx = globalIdxCounter++;
                                      const options = chantiers.filter(c => sec === 'Autres / Non classés' || isSectorMatching(c.sector, sec));
                                      const hasChantier = options.some(o => o.id === row.chantierId);
                                      const fallbackChantier = row.chantierId && !hasChantier ? (chantiersById.get(row.chantierId) || null) : null;

                                      return (
                                        <tr 
                                          key={flatIdx}
                                          className="border-b border-slate-200 hover:bg-slate-50 focus-within:bg-amber-50/40 transition-colors"
                                        >
                                          {/* Line Index & Trash */}
                                          <td className="p-1 px-1.5 border-r border-slate-200 text-center text-[10.5px] text-slate-500 font-mono w-8 select-none relative group bg-slate-50 sticky left-0 z-20">
                                            <span className="group-hover:opacity-0 transition-opacity">{flatIdx + 1}</span>
                                            {isDeblayageRowRemovable(p, flatIdx) && (
                                              <button
                                                type="button"
                                                onClick={() => deleteDeblayageRowAt(p, flatIdx)}
                                                className="absolute inset-x-0.5 top-0.5 bottom-0.5 bg-red-100 hover:bg-red-200 text-red-600 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded cursor-pointer text-[10.5px] font-black border-none outline-none"
                                                title="Retirer cette ligne"
                                              >
                                                🗑️
                                              </button>
                                            )}
                                          </td>

                                          {/* Chantier dropdown selection */}
                                          <td className="p-1 border-r border-slate-200 min-w-[124px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40 sticky left-8 z-20 bg-white shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">
                                            {row.chantierId?.startsWith('stock_') ? (
                                              <div className="flex items-center gap-1.5 w-full">
                                                <button
                                                  type="button"
                                                  onClick={() => updateDeblayageCell(p, flatIdx, 'chantierId', '')}
                                                  className="text-[8.5px] bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-900 font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0 transition-all cursor-pointer select-none"
                                                  title="Revenir à un chantier standard"
                                                >
                                                  STOCK ✕
                                                </button>
                                                <input
                                                  type="text"
                                                  value={row.chantierId.replace('stock_', '')}
                                                  onChange={e => updateDeblayageCell(p, flatIdx, 'chantierId', 'stock_' + e.target.value)}
                                                  className="w-full bg-transparent font-extrabold p-0.5 text-[11px] uppercase outline-none text-amber-900 border-none"
                                                  placeholder="Nom du stock..."
                                                />
                                              </div>
                                            ) : row.chantierId === 'goulotte_BURE' ? (
                                              <div className="flex items-center gap-1.5 w-full">
                                                <button
                                                  type="button"
                                                  onClick={() => updateDeblayageCell(p, flatIdx, 'chantierId', '')}
                                                  className="text-[8.5px] bg-sky-100 hover:bg-sky-200 border border-sky-300 text-sky-900 font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0 transition-all cursor-pointer select-none"
                                                  title="Revenir à un chantier standard"
                                                >
                                                  GOULOTTE ✕
                                                </button>
                                                <span className="text-[11px] font-extrabold uppercase text-sky-900">Remplissage de la goulotte</span>
                                              </div>
                                            ) : row.chantierId === 'fosse_BURE' ? (
                                              <div className="flex items-center gap-1.5 w-full">
                                                <button
                                                  type="button"
                                                  onClick={() => updateDeblayageCell(p, flatIdx, 'chantierId', '')}
                                                  className="text-[8.5px] bg-purple-100 hover:bg-purple-200 border border-purple-300 text-purple-900 font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0 transition-all cursor-pointer select-none"
                                                  title="Revenir à un chantier standard"
                                                >
                                                  FOSSE ✕
                                                </button>
                                                <span className="text-[11px] font-extrabold uppercase text-purple-900">Déblayage de la fosse</span>
                                              </div>
                                            ) : (
                                              <select
                                                value={row.chantierId}
                                                onChange={e => updateDeblayageCell(p, flatIdx, 'chantierId', e.target.value)}
                                                onKeyDown={handleKeyDown}
                                                className="w-full bg-transparent border-0 font-extrabold p-0.5 text-[11px] uppercase outline-none text-slate-800"
                                              >
                                                <option value="">(Vide)</option>
                                                <option value="stock_NOUVEAU STOCK" className="text-amber-800 font-bold bg-amber-50">📦 + NOUVEAU STOCK</option>
                                                {fallbackChantier && (
                                                  <option value={fallbackChantier.id}>
                                                    {fallbackChantier.name || fallbackChantier.id} (Hors-sec)
                                                  </option>
                                                )}
                                                {options.map(c => (
                                                  <option key={c.id} value={c.id}>{c.name || c.id}</option>
                                                ))}
                                              </select>
                                            )}
                                          </td>

                                          {/* Driver */}
                                          <td className="p-0.5 border-r border-slate-200 min-w-[160px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                            <MatriculeAutocomplete
                                              value={row.driverMatricule}
                                              onChange={(matricule) => updateDeblayageCell(p, flatIdx, 'driverMatricule', matricule)}
                                              employees={employees}
                                              sector={sec !== 'Autres / Non classés' ? sec : undefined}
                                              fonctions={['CONDUCTEUR_ENGIN']}
                                              post={p}
                                              placeholder="M-..."
                                              onKeyDown={handleKeyDown}
                                            />
                                          </td>

                                          {/* Engine */}
                                          <td className="p-1 border-r border-slate-200 min-w-[140px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                            <select
                                              value={row.engineId}
                                              onChange={e => updateDeblayageCell(p, flatIdx, 'engineId', e.target.value)}
                                              onKeyDown={handleKeyDown}
                                              className="w-full bg-transparent border-0 font-bold text-[11px] uppercase outline-none text-slate-800"
                                            >
                                              <option value="">(Machine LHD)</option>
                                              {(platformSettings?.engines || []).map(eng => (
                                                <option key={eng} value={eng}>
                                                  {eng}
                                                </option>
                                              ))}
                                            </select>
                                          </td>

                                          {/* Godets */}
                                          <td className="p-1 border-r border-slate-200 w-20 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                            <input
                                              type="number"
                                              value={row.godets === 0 ? '' : row.godets}
                                              placeholder="0"
                                              onChange={e => updateDeblayageCell(p, flatIdx, 'godets', Number(e.target.value))}
                                              onKeyDown={handleKeyDown}
                                              className="w-full bg-transparent text-center font-bold text-[11px] outline-none border-0 text-slate-800"
                                            />
                                            <div className="text-[8px] text-slate-400 mt-0.5 text-center select-none font-bold">
                                              {getBucketCapacity(row.engineCode || '', platformSettings?.lhdBucketCapacities).toFixed(1)} m³/godet
                                            </div>
                                          </td>

                                          {/* Volume estimated */}
                                          <td className="p-1 border-r border-slate-200 w-24 text-center font-mono font-extrabold text-blue-600 bg-slate-50/80 select-none">
                                            {(Number(row.volumeEstimated) || 0).toFixed(1)} m³
                                          </td>

                                          {/* Hours worked */}
                                          <td className="p-1 border-r border-slate-200 w-24 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                            <input
                                              type="number"
                                              step="0.5"
                                              value={row.hoursWorked}
                                              onChange={e => updateDeblayageCell(p, flatIdx, 'hoursWorked', Number(e.target.value))}
                                              onKeyDown={handleKeyDown}
                                              className="w-full bg-transparent text-center font-bold text-[11px] outline-none border-0 text-slate-800"
                                            />
                                          </td>

                                          {/* Remarks */}
                                          <td className="hidden">
                                            <input
                                              type="text"
 
                                              value={row.remarks || ''}
                                              onChange={e => updateDeblayageCell(p, flatIdx, 'remarks', e.target.value)}
                                              onKeyDown={handleKeyDown}
                                              className="w-full bg-transparent border-0 font-semibold p-0 text-[10.5px] outline-none uppercase"
                                            />
                                          </td>
                                        </tr>
                                      );
                                    })}

                                    {/* Sector addition row removed - moved inline in header */}
                                  </React.Fragment>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                    );
                  });
                })()}
              </div>
            )}

            {/* SHEET 3: 3 SHIFTS VERTICALLY STACKED FOR EXTRACTION */}
            {activeSheetTab === 'extraction' && (() => {
              const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
              const postHoursLabels: Record<string, string> = {
                'Poste 1': '07h - 14h',
                'Poste 2': '15h - 22h',
                'Poste 3': '23h - 06h'
              };

              return (
                <div className="space-y-8">
                  {posts.map(p => {
                    const rowsForPost = extractionRowsByPost[p] || [];
                    const row = rowsForPost[0] || {
                      chantierName: 'Extraction Bure N340 Imiter Est',
                      treuilliste: '',
                      equipier1: '',
                      equipier2: '',
                      equipier3: '',
                      equipier4: '',
                      wagonsTarget: getWagonsTargetForDate(platformSettings, selectedDate),
                      sterileBureImiterEst: 0,
                      startTime: POST_HOURS[p].start,
                      endTime: POST_HOURS[p].end,
                      remarks: ''
                    };
                    const idx = 0;
                    const tName = getEmployeeName(row.treuilliste);
                    const eq1Name = getEmployeeName(row.equipier1);
                    const eq2Name = getEmployeeName(row.equipier2);
                    const eq3Name = getEmployeeName(row.equipier3);
                    const eq4Name = getEmployeeName(row.equipier4);

                    return (
                      <div key={p} className="p-[1.5px] bg-gradient-to-r from-red-600/70 via-amber-400 to-[#00BFFF]/75 rounded-2xl shadow-sm">
                        <div className="bg-white p-4 rounded-2xl h-full">
                        {/* Shifty/Post block banner */}
                        <div className="flex flex-col items-center justify-center mb-5 mt-1 select-none">
                          <h4 className="text-[13px] font-black uppercase tracking-[0.25em] flex items-center gap-2">
                            <Train className="w-4 h-4 text-minage" />
                            <span className="bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                              {p}
                            </span>
                            <span className="font-extrabold tracking-normal text-[11px] bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                              ({postHoursLabels[p]})
                            </span>
                          </h4>
                          <div className="w-16 h-[1.5px] bg-gradient-to-r from-transparent via-[#b8860b]/35 to-transparent mt-1.5" />
                        </div>

                        <div className="max-w-4xl mx-auto">
                          <div 
                            data-card-container="true"
                            className="bg-white border border-slate-200 p-6 shadow-md rounded-2xl space-y-6"
                          >
                            {/* Title Header */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                              <div>
                                <h3 className="text-lg font-black uppercase text-slate-800 mt-1 tracking-wide">
                                  Extraction Bure N340 Imiter Est
                                </h3>
                              </div>
                              <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase bg-emerald-50/70 text-emerald-600 px-3 py-1 rounded-lg border border-emerald-200/50 shadow-sm">
                                📅 Planification du Poste
                              </span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                              {/* Left Block: Personnel Assignations */}
                              <div className="space-y-4">
                                <div className="border-b border-slate-100 pb-1.5">
                                  <h4 className="text-[11px] font-extrabold uppercase text-slate-600 tracking-wider select-none">
                                    Assignations de l'équipe
                                  </h4>
                                </div>

                                {/* Treuilliste */}
                                <div className="bg-slate-50/60 border border-slate-200 p-3 shadow-none rounded-xl">
                                  <label className="block text-[9.5px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                    Treuilliste Prévu
                                  </label>
                                  <MatriculeAutocomplete
                                    value={row.treuilliste || ''}
                                    onChange={(matricule) => updateExtractionCell(p, idx, 'treuilliste', matricule)}
                                    employees={employees}
                                    fonctions={['TREUILLISTE']}
                                    post={p}
                                    placeholder="Saisir matricule..."
                                  />
                                  <span className="text-[11px] text-sky-700 block truncate max-w-full font-extrabold mt-1.5">
                                    {tName || '❌ Aucun treuilliste affecté (Libre)'}
                                  </span>
                                </div>

                                {/* Crew grid */}
                                <div className="grid grid-cols-2 gap-3">
                                  <div className="bg-slate-50/60 border border-slate-200 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                      Équipier Prévu 1
                                    </label>
                                    <MatriculeAutocomplete
                                      value={row.equipier1 || ''}
                                      onChange={(matricule) => updateExtractionCell(p, idx, 'equipier1', matricule)}
                                      employees={employees}
                                      fonctions={['OUVRIER']}
                                      post={p}
                                      placeholder="Matricule..."
                                    />
                                    <span className="text-[10px] text-slate-600 block truncate max-w-full font-bold mt-1">
                                      {eq1Name || '(Vide)'}
                                    </span>
                                  </div>

                                  <div className="bg-slate-50/60 border border-slate-200 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                      Équipier Prévu 2
                                    </label>
                                    <MatriculeAutocomplete
                                      value={row.equipier2 || ''}
                                      onChange={(matricule) => updateExtractionCell(p, idx, 'equipier2', matricule)}
                                      employees={employees}
                                      fonctions={['OUVRIER']}
                                      post={p}
                                      placeholder="Matricule..."
                                    />
                                    <span className="text-[10px] text-slate-600 block truncate max-w-full font-bold mt-1">
                                      {eq2Name || '(Vide)'}
                                    </span>
                                  </div>

                                  <div className="bg-slate-50/60 border border-slate-200 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                      Équipier Prévu 3
                                    </label>
                                    <MatriculeAutocomplete
                                      value={row.equipier3 || ''}
                                      onChange={(matricule) => updateExtractionCell(p, idx, 'equipier3', matricule)}
                                      employees={employees}
                                      fonctions={['OUVRIER']}
                                      post={p}
                                      placeholder="Matricule..."
                                    />
                                    <span className="text-[10px] text-slate-600 block truncate max-w-full font-bold mt-1">
                                      {eq3Name || '(Vide)'}
                                    </span>
                                  </div>

                                  <div className="bg-slate-50/60 border border-slate-200 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                      Équipier Prévu 4
                                    </label>
                                    <MatriculeAutocomplete
                                      value={row.equipier4 || ''}
                                      onChange={(matricule) => updateExtractionCell(p, idx, 'equipier4', matricule)}
                                      employees={employees}
                                      fonctions={['OUVRIER']}
                                      post={p}
                                      placeholder="Matricule..."
                                    />
                                    <span className="text-[10px] text-slate-600 block truncate max-w-full font-bold mt-1">
                                      {eq4Name || '(Vide)'}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              {/* Right Block: Metrics & Schedule */}
                              <div className="space-y-4">
                                <div className="border-b border-slate-100 pb-1.5">
                                  <h4 className="text-[11px] font-extrabold uppercase text-slate-600 tracking-wider select-none">
                                    Objectifs & Horaires
                                  </h4>
                                </div>

                                {/* Hours */}
                                <div className="grid grid-cols-2 gap-3">
                                  <div className="bg-slate-50/60 border border-slate-200 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9.5px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                      Heure Début Prévue
                                    </label>
                                    <input
                                      type="time"
                                      value={row.startTime || POST_HOURS[p].start}
                                      onChange={e => updateExtractionCell(p, idx, 'startTime', e.target.value)}
                                      className="w-full text-xs font-mono text-slate-800 font-bold outline-none bg-transparent"
                                    />
                                  </div>

                                  <div className="bg-slate-50/60 border border-slate-200 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9.5px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                      Heure Fin Prévue
                                    </label>
                                    <input
                                      type="time"
                                      value={row.endTime || POST_HOURS[p].end}
                                      onChange={e => updateExtractionCell(p, idx, 'endTime', e.target.value)}
                                      className="w-full text-xs font-mono text-slate-800 font-bold outline-none bg-transparent"
                                    />
                                  </div>
                                </div>

                                {/* Target numbers */}
                                <div className="grid grid-cols-2 gap-3">
                                  <div className="bg-emerald-50/70 border border-emerald-100 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9.5px] font-black text-emerald-800 uppercase tracking-wider mb-1.5">
                                      Cible Wagons (Target)
                                    </label>
                                    <input
                                      type="number"
                                      min="0"
                                      value={row.wagonsTarget}
                                      onKeyDown={handleKeyDown}
                                      onChange={e => updateExtractionCell(p, idx, 'wagonsTarget', Number(e.target.value))}
                                      className="w-full text-sm font-extrabold text-emerald-950 font-mono outline-none bg-transparent"
                                    />
                                  </div>

                                  <div className="bg-slate-50 border border-slate-200 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9.5px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                      Stérile Prévu (Wg)
                                    </label>
                                    <input
                                      type="number"
                                      min="0"
                                      value={row.sterileBureImiterEst}
                                      onKeyDown={handleKeyDown}
                                      onChange={e => updateExtractionCell(p, idx, 'sterileBureImiterEst', Number(e.target.value))}
                                      className="w-full text-sm font-extrabold text-slate-800 font-mono outline-none bg-transparent"
                                    />
                                  </div>
                                </div>

                                {/* Special instructions / Consignes */}
                                <div className="bg-white border border-slate-200 p-3 rounded-xl shadow-none">
                                  <label className="block text-[9.5px] font-black uppercase text-slate-500 tracking-wider mb-1.5">
                                    Consignes spéciales
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="Ex : Priorité évacuation Bure N340..."
                                    value={row.remarks || ''}
                                    onKeyDown={handleKeyDown}
                                    onChange={e => updateExtractionCell(p, idx, 'remarks', e.target.value)}
                                    className="w-full text-xs font-bold text-slate-805 bg-transparent outline-none border-b border-transparent hover:border-slate-200 focus:border-sterile"
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Footer analysis info */}
                            <div className="border-t border-slate-200 pt-4 flex flex-wrap items-center justify-between gap-4 select-none text-[10px] font-mono font-black uppercase">
                              <div className="flex items-center gap-1.5 text-emerald-700">
                                <ClipboardList className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Intervalle ciblé :</span>
                                <strong className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-100 px-2.5 py-0.5 rounded-md shadow-sm font-sans font-extrabold">
                                  8 min / wagon
                                </strong>
                              </div>
                              <span className="text-slate-400 text-[9px]">
                                Bure N340 Imiter Est • SMI Excellence
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              );
            })()}

            {/* SHEET 4: BRIGADE MAINTENANCE SUPPORT (3 SHIFTS VERTICALLY STACKED) */}
            {activeSheetTab === 'maintenance' && (
              <div className="space-y-8">
                {(() => {
                  const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
                  const postHoursLabels: Record<string, string> = {
                    'Poste 1': '07h - 14h',
                    'Poste 2': '15h - 22h',
                    'Poste 3': '23h - 06h'
                  };

                  return posts.map(p => {
                    const rowsForPost = maintenanceRowsByPost[p] || [];

                    return (
                      <div key={p} className="p-[1.5px] bg-gradient-to-r from-red-600/70 via-amber-400 to-[#00BFFF]/75 rounded-2xl shadow-sm">
                        <div className="bg-white p-4 rounded-2xl h-full">
                        {/* Shifty/Post block banner */}
                        <div className="flex flex-col items-center justify-center mb-5 mt-1 select-none">
                          <h4 className="text-[13px] font-black uppercase tracking-[0.25em] flex items-center gap-2">
                            <Wrench className="w-3.5 h-3.5 text-minage" />
                            <span className="bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                              {p}
                            </span>
                            <span className="font-extrabold tracking-normal text-[11px] bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                              ({postHoursLabels[p]})
                            </span>
                          </h4>
                          <div className="w-16 h-[1.5px] bg-gradient-to-r from-transparent via-[#b8860b]/35 to-transparent mt-1.5" />
                        </div>

                        <div className="overflow-x-auto scrollbar-thin overscroll-x-contain text-[11px] border border-slate-200 rounded-xl bg-white shadow-sm">
                          <table className="w-full text-left border-collapse min-w-[700px]">
                            <thead>
                              <tr className="bg-[#0f172a] text-white border-b-2 border-minage select-none text-[9.5px] font-extrabold tracking-wider uppercase">
                                <th className="p-3 text-center w-8 bg-slate-900 border-r border-slate-700/40 text-minage-bright font-black sticky top-0 left-0 z-30">Row</th>
                                <th className="p-3 w-40 border-r border-slate-700/40 bg-slate-900 text-minage-bright font-black tracking-[0.08em] sticky top-0 left-8 z-30 border-l-2 border-l-[#b8860b] shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">Rôle Fixe SMI</th>
                                <th className="p-3 w-28 border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Matr. Spécialiste</th>
                                <th className="p-3 w-44 border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Nom Spécialiste</th>
                                <th className="p-3 w-52 border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Machine d'Intervention</th>
                                <th className="p-3 w-20 border-r border-slate-700/40 text-center text-slate-300 font-semibold">Heures</th>
                                <th className="p-3 border-r border-slate-700/40 text-slate-300 font-semibold">Fiche d'Opérations techniques de maintenance planifiée</th>
                                <th className="p-3 text-center w-12 border-l border-slate-700/40 text-amber-200 font-black">Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {rowsForPost.map((row, idx) => {
                                const expertValidName = getEmployeeName(row.agentMatricule);

                                return (
                                  <tr key={idx} className="border-b border-slate-200 hover:bg-slate-50 focus-within:bg-amber-50/40 transition-colors">
                                    <td className="p-2 px-3 text-[10px] font-mono text-slate-400 text-center bg-slate-50 border-r border-slate-200 sticky left-0 z-20">{idx + 1}</td>
                                    <td className="p-2 px-3 border-r border-slate-200 font-extrabold uppercase text-purple-700 bg-purple-50/90 text-[10.5px] sticky left-8 z-20 shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">
                                      {row.roleLabel}
                                    </td>
                                    <td className="p-2 px-2.5 border-r border-slate-200 min-w-[110px] focus-within:ring-2 focus-within:ring-purple-200 focus-within:bg-purple-50/10">
                                      <MatriculeAutocomplete
                                        value={row.agentMatricule}
                                        onChange={(matricule) => updateMaintenanceCell(p, idx, 'agentMatricule', matricule)}
                                        employees={employees}
                                        fonctions={(() => {
                                          const norm = (row.roleLabel || '').toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
                                          if (norm.includes('MECANICIEN')) return ['MECANICIEN'];
                                          if (norm.includes('ELECTRICIEN')) return ['ELECTRICIEN'];
                                          if (norm.includes('CHAUDRONNIER')) return ['CHAUDRONNIER'];
                                          return ['MECANICIEN', 'CHAUDRONNIER', 'ELECTRICIEN'];
                                        })()}
                                        placeholder="M-..."
                                        post={p}
                                      />
                                    </td>
                                    <td className="p-2 px-3 border-r border-slate-200 text-[11px] font-extrabold text-slate-700 bg-slate-50/50">
                                      {expertValidName ? expertValidName.split(' ')[0] + ' ' + (expertValidName.split(' ')[1] || '') : 'Inconnu'}
                                    </td>
                                    <td className="p-2 px-2.5 border-r border-slate-200 focus-within:ring-2 focus-within:ring-purple-200">
                                      <select
                                        value={row.engineId}
                                        onChange={e => updateMaintenanceCell(p, idx, 'engineId', e.target.value)}
                                        className="w-full text-[11px] font-semibold border-0 outline-none bg-transparent p-0 text-slate-800"
                                      >
                                        <option value="">(Aucun engin repéré)</option>
                                        {(platformSettings?.engines || []).map(eng => (
                                          <option key={eng} value={eng}>
                                            {eng}
                                          </option>
                                        ))}
                                      </select>
                                    </td>
                                    <td className="p-2 px-2 text-center border-r border-slate-200 focus-within:ring-2 focus-within:ring-purple-200">
                                      <input
                                        type="number"
                                        value={row.hoursSpent}
                                        onChange={e => updateMaintenanceCell(p, idx, 'hoursSpent', Number(e.target.value))}
                                        className="w-full text-[11px] font-mono text-center outline-none bg-transparent p-0 text-slate-800 font-bold"
                                      />
                                    </td>
                                    <td className="p-2 px-3 border-r border-slate-200 focus-within:ring-2 focus-within:ring-purple-200">
                                      <input
                                        type="text"
                                        placeholder="Visite périodique des 250h, graissage, vidange pont..."
                                        value={row.workDescription}
                                        onChange={e => updateMaintenanceCell(p, idx, 'workDescription', e.target.value)}
                                        className="w-full text-[11px] border-0 outline-none bg-transparent p-0 uppercase text-slate-700 font-medium"
                                      />
                                    </td>
                                    <td className="p-2 text-center">
                                      <button
                                        type="button"
                                        onClick={() => deleteMaintenanceRowAt(p, idx)}
                                        className="text-red-400 hover:text-red-700 p-1.5 rounded transition-colors"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {/* Button for dynamic row addition */}
                        <div className="flex justify-end mt-3">
                          <button
                            type="button"
                            onClick={() => addRowToMaintenance(p)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[9px] font-black uppercase text-purple-600 bg-purple-50 hover:bg-purple-100/70 border border-purple-200/50 rounded-lg transition-all cursor-pointer shadow-xs"
                          >
                            <span>+ Ajouter Ligne</span>
                          </button>
                        </div>
                      </div>
                    </div>
                    );
                  });
                })()}
              </div>
            )}

            {/* SHEET 5: BOULONNAGE & SOUTENEMENT INTERACTIVE EXCEL GRID */}
            {activeSheetTab === 'boulonnage' && (
              <div className="space-y-8">
                {(() => {
                  let globalIdxCounter = 0;
                  const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
                  const postHoursLabels: Record<string, string> = {
                    'Poste 1': '07h - 14h',
                    'Poste 2': '15h - 22h',
                    'Poste 3': '23h - 06h'
                  };

                  return posts.map(p => {
                    const rowsForPost = boulonnageRowsByPost[p] || [];
                    const SECTOR_ORDER = ['Imiter 1', 'Imiter 2', 'Imiter Est', 'Autres / Non classés'];

                    return (
                      <div key={p} className="p-[1.5px] bg-gradient-to-r from-red-600/70 via-amber-400 to-[#00BFFF]/75 rounded-2xl shadow-sm">
                        <div className="bg-white p-4 rounded-2xl h-full">
                        {/* Shifty/Post block banner */}
                        <div className="flex flex-col items-center justify-center mb-5 mt-1 select-none">
                          <h4 className="text-[13px] font-black uppercase tracking-[0.25em] flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-amber-500" />
                            <span className="bg-gradient-to-r from-amber-600 via-[#b8860b] to-amber-600 bg-clip-text text-transparent">
                              {p}
                            </span>
                            <span className="font-extrabold tracking-normal text-[11px] bg-gradient-to-r from-amber-600 via-[#b8860b] to-amber-600 bg-clip-text text-transparent">
                              ({postHoursLabels[p]})
                            </span>
                          </h4>
                          <div className="w-16 h-[1.5px] bg-gradient-to-r from-transparent via-amber-500/35 to-transparent mt-1.5" />
                        </div>

                        <div className="overflow-x-auto scrollbar-thin overscroll-x-contain text-[11px] border border-slate-200 rounded-xl bg-white shadow-sm">
                          <table className="w-full text-left border-collapse min-w-[720px]">
                            <thead>
                              <tr className="bg-[#0f172a] text-white border-b-2 border-amber-500 select-none text-[9.5px] font-extrabold tracking-wider uppercase">
                                <th className="p-3 text-center w-8 bg-slate-900 border-r border-slate-700/40 text-minage-bright font-black sticky top-0 left-0 z-30">Row</th>
                                <th className="p-3 min-w-[140px] border-r border-slate-700/40 bg-slate-900 text-minage-bright font-black tracking-[0.08em] sticky top-0 left-8 z-30 border-l-2 border-l-[#b8860b] shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">Chantier</th>
                                <th className="p-3 min-w-[180px] border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Mineur</th>
                                <th className="p-3 min-w-[180px] border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Aide-Mineur</th>
                                <th className="p-3 w-36 border-r border-slate-700/40 text-center text-slate-300 font-semibold">Type</th>
                                <th className="p-3 w-28 border-r border-slate-700/40 text-center text-amber-200 font-black">Boulons Planifiés</th>
                                <th className="p-3 w-32 border-r border-slate-700/40 text-center text-slate-300 font-semibold">Grillage (Qté)</th>
                                <th className="p-3 border-r border-slate-700/40 text-slate-300 font-semibold">Remarques</th>
                                <th className="p-3 text-center w-12 border-l border-slate-700/40 text-amber-200 font-black">Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {SECTOR_ORDER.map(sec => {
                                const sectorRowsWithIdx = rowsForPost
                                  .map((row, idx) => ({ row, idx }))
                                  .filter(item => (item.row.sectorGroup || 'Autres / Non classés') === sec);

                                const isStandardSector = ['Imiter 1', 'Imiter 2', 'Imiter Est'].includes(sec);
                                if (sectorRowsWithIdx.length === 0 && !isStandardSector) return null;

                                return (
                                  <React.Fragment key={sec}>
                                    {/* Sector Header Badge Row */}
                                    <tr className="bg-slate-50/80 border-y border-slate-200 select-none">
                                      <td colSpan={9} className="py-2.5 px-3">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                          <div className="flex flex-wrap items-center gap-2">
                                            {(() => {
                                              const style = getSectorBadgeStyles(sec);
                                              return (
                                                <span className={`inline-flex items-center gap-2 px-3 py-1 text-[10px] font-extrabold uppercase rounded-lg ${style.bg}`}>
                                                  <span className={`w-2 h-2 rounded-full ${style.dot} animate-pulse`} />
                                                  {sec === 'Autres / Non classés' ? 'Autres chantiers non classés' : sec}
                                                </span>
                                              );
                                            })()}
                                          </div>
                                          
                                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() => addRowToBoulonnageSector(p, sec)}
                                              className="text-[9.5px] font-black text-white hover:bg-amber-600 bg-amber-500 border border-transparent px-2.5 py-1.5 rounded transition-all cursor-pointer flex items-center gap-1 uppercase tracking-wider shadow-xs"
                                              title={`Ajouter un chantier de boulonnage à ${sec}`}
                                            >
                                              + Ajouter Ligne
                                            </button>
                                          </div>
                                        </div>
                                      </td>
                                    </tr>

                                    {/* Group matching rows or placeholder */}
                                    {sectorRowsWithIdx.length === 0 ? (
                                      <tr className="border-b border-slate-200 bg-slate-50/20">
                                        <td colSpan={9} className="py-3 px-3 text-center text-slate-400 italic text-[10.5px]">
                                          Aucune opération de boulonnage planifiée pour ce secteur.{' '}
                                          <button
                                            type="button"
                                            onClick={() => addRowToBoulonnageSector(p, sec)}
                                            className="text-amber-600 font-bold underline hover:text-amber-700 ml-1 cursor-pointer"
                                          >
                                            + Ajouter une ligne
                                          </button>
                                        </td>
                                      </tr>
                                    ) : (
                                      sectorRowsWithIdx.map(({ row, idx: flatIdx }) => {
                                      const globalIdx = globalIdxCounter++;
                                      const options = chantiers.filter(c => sec === 'Autres / Non classés' || isSectorMatching(c.sector, sec));
                                      const hasChantier = options.some(o => o.id === row.chantierId);
                                      const fallbackChantier = row.chantierId && !hasChantier ? (chantiersById.get(row.chantierId) || null) : null;

                                      return (
                                        <tr 
                                          key={flatIdx}
                                          className="border-b border-slate-200 hover:bg-slate-50 focus-within:bg-amber-50/40 transition-colors"
                                        >
                                          {/* Line Index & Delete Action */}
                                          <td className="p-1 px-1.5 border-r border-slate-200 text-center text-[10.5px] text-slate-500 font-mono w-8 select-none relative group bg-slate-50 sticky left-0 z-20">
                                            <span className="group-hover:opacity-0 transition-opacity">{flatIdx + 1}</span>
                                            {isBoulonnageRowRemovable(p, flatIdx) && (
                                              <button
                                                type="button"
                                                onClick={() => deleteBoulonnageRowAt(p, flatIdx)}
                                                className="absolute inset-x-0.5 top-0.5 bottom-0.5 bg-red-55 hover:bg-red-100 text-red-600 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded cursor-pointer text-[10.5px] font-black border-none outline-none"
                                                title="Retirer cette ligne"
                                              >
                                                🗑️
                                              </button>
                                            )}
                                          </td>

                                          {/* Chantier dropdown selection */}
                                          <td className="p-1 border-r border-slate-200 min-w-[124px] focus-within:ring-2 focus-within:ring-amber-300 focus-within:ring-inset focus-within:bg-amber-50/10 sticky left-8 z-20 bg-white shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">
                                            <select
                                              value={row.chantierId}
                                              onChange={e => updateBoulonnageCell(p, flatIdx, 'chantierId', e.target.value)}
                                              className="w-full bg-transparent border-0 font-extrabold p-0.5 text-[11px] uppercase outline-none text-slate-800 font-sans"
                                            >
                                              <option value="">(Vide)</option>
                                              {fallbackChantier && (
                                                <option value={fallbackChantier.id}>
                                                  {fallbackChantier.name || fallbackChantier.id} (Hors-sec)
                                                </option>
                                              )}
                                              {options.map(c => (
                                                <option key={c.id} value={c.id}>{c.name || c.id}</option>
                                              ))}
                                            </select>
                                          </td>

                                          {/* Mineur */}
                                          <td className="p-0.5 border-r border-slate-200 min-w-[180px] focus-within:ring-2 focus-within:ring-amber-300 focus-within:ring-inset focus-within:bg-amber-50/10 align-middle">
                                            <MatriculeAutocomplete
                                              value={row.minerMatricule}
                                              onChange={(matricule) => updateBoulonnageCell(p, flatIdx, 'minerMatricule', matricule)}
                                              employees={employees}
                                              sector={sec !== 'Autres / Non classés' ? sec : undefined}
                                              fonctions={['MINEUR']}
                                              alternativeFonctions={['AIDE_MINEUR']}
                                              post={p}
                                              placeholder="M-..."
                                            />
                                          </td>

                                          {/* Aide-Mineur */}
                                          <td className="p-0.5 border-r border-slate-200 min-w-[180px] focus-within:ring-2 focus-within:ring-amber-300 focus-within:ring-inset focus-within:bg-amber-50/10 align-middle">
                                            <MatriculeAutocomplete
                                              value={row.assistantMatricule}
                                              onChange={(matricule) => updateBoulonnageCell(p, flatIdx, 'assistantMatricule', matricule)}
                                              employees={employees}
                                              sector={sec !== 'Autres / Non classés' ? sec : undefined}
                                              fonctions={['AIDE_MINEUR']}
                                              post={p}
                                              placeholder="M-..."
                                            />
                                          </td>

                                          {/* Type selection: Boulonnage or Soutenement */}
                                          <td className="p-1 border-r border-slate-200 text-center focus-within:ring-2 focus-within:ring-amber-300">
                                            <select
                                              value={row.type}
                                              onChange={e => updateBoulonnageCell(p, flatIdx, 'type', e.target.value)}
                                              className="w-full text-[11px] font-extrabold uppercase border-0 outline-none bg-transparent text-amber-800 text-center font-sans"
                                            >
                                              <option value="Boulonnage" className="text-slate-800">Boulonnage</option>
                                              <option value="Soutenement" className="text-slate-800">Soutènement</option>
                                            </select>
                                          </td>

                                          {/* Planned Bolts */}
                                          <td className="p-1 border-r border-slate-200 text-center font-mono focus-within:ring-2 focus-within:ring-amber-300">
                                            <input
                                              type="number"
                                              value={row.plannedBolts}
                                              onChange={e => updateBoulonnageCell(p, flatIdx, 'plannedBolts', Number(e.target.value))}
                                              className="w-full text-center text-[11px] font-black bg-transparent border-0 outline-none text-slate-800 font-mono"
                                              min={0}
                                            />
                                          </td>

                                          {/* Grillage Qté (1 or 0) */}
                                          <td className="p-1.5 border-r border-slate-200 text-center text-[10.5px] font-extrabold text-slate-700 bg-slate-50/50 font-mono select-none">
                                            {row.type === 'Soutenement' ? (
                                              <span className="text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100 flex items-center justify-center gap-1 font-sans text-[10px]">
                                                🕸️ Grillage : 1
                                              </span>
                                            ) : (
                                              <span className="text-slate-400">Aucun</span>
                                            )}
                                          </td>

                                          {/* Remarks */}
                                          <td className="p-1 border-r border-slate-200 focus-within:ring-2 focus-within:ring-amber-300">
                                            <input
                                              type="text"
                                              value={row.remarks || ''}
                                              onChange={e => updateBoulonnageCell(p, flatIdx, 'remarks', e.target.value)}
                                              placeholder="..."
                                              className="w-full text-left text-[11px] font-semibold bg-transparent border-0 outline-none text-slate-800 font-sans"
                                            />
                                          </td>

                                          {/* Actions */}
                                          <td className="p-1 text-center bg-slate-50/30">
                                            {isBoulonnageRowRemovable(p, flatIdx) && (
                                              <button
                                                type="button"
                                                onClick={() => deleteBoulonnageRowAt(p, flatIdx)}
                                                className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                                                title="Supprimer cette ligne de boulonnage"
                                              >
                                                <Trash2 className="w-3.5 h-3.5 mx-auto" />
                                              </button>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })
                                  )}
                                </React.Fragment>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                    );
                  });
                })()}
              </div>
            )}
            </fieldset>

            {/* REAL-TIME WORKER DUPLICATE WARNING SYSTEM */}
            {(() => {
              const mobilised = getMobilisedMatricules();
              const counts: Record<string, typeof mobilised> = {};
              mobilised.forEach(m => {
                const key = m.matricule.trim().toUpperCase();
                if (!key || key === 'M-' || key === 'INCONNU') return;
                if (!counts[key]) counts[key] = [];
                counts[key].push(m);
              });
              const duplicates = Object.entries(counts).filter(([_, list]) => list.length > 1);

              if (duplicates.length === 0) return null;

              return (
                <div id="duplicate-warnings-banner" className="my-3 border border-amber-200 bg-amber-50/60 text-amber-955 p-4 rounded-xl shadow-none">
                  <div className="flex items-center gap-2 pb-1.5 border-b border-amber-200 mb-2">
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500 animate-none"></span>
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-800">
                      ℹ️ Agent affecté sur plusieurs postes
                    </span>
                  </div>
                  <div className="max-h-32 overflow-y-auto pr-1 divide-y divide-amber-200/40">
                    {duplicates.map(([mat, occurrences]) => {
                      const firstOcc = occurrences[0];
                      return (
                        <div key={mat} className="py-1.5 text-[9.5px] font-medium text-amber-905 leading-relaxed">
                          Le matricule <strong className="font-mono bg-amber-100 px-1 text-amber-950 border border-amber-200 rounded font-black">{mat}</strong> ({firstOcc.name}) est affecté sur plusieurs postes : {occurrences.map((occ, oIdx) => (
                            <strong key={oIdx} className="text-amber-950">
                              {oIdx > 0 ? ' et ' : ''}
                              {occ.sheet} ({occ.location})
                            </strong>
                          ))}. Vérifiez si c'est intentionnel.
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* BOUTEFEU COMPLIANCE WARNINGS */}
            {(() => {
              const alerts: { level: 'info' | 'warning' | 'danger'; msg: string }[] = [];

              // Helper to check if a sector has active minage rows in a post
              const isSectorActiveForMinage = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', sector: string) => {
                const rows = minageRowsByPost[post] || [];
                const isEst = (s: string) => {
                  const low = (s || '').toLowerCase().trim();
                  return low.includes('imiter est') || low.includes('bure');
                };
                return rows.some(r => {
                  if (!r.chantierId) return false;
                  if (isEst(sector) && isEst(r.sectorGroup || '')) return true;
                  const chantier = chantiers.find((c: any) => c.id === r.chantierId);
                  if (isEst(sector) && isEst(chantier?.sector || '')) return true;
                  return (r.sectorGroup || '') === sector;
                });
              };

              const sectorsList = ['Imiter 2', 'Imiter 1', 'Imiter Est'] as const;

              // --- Poste 1 ---
              const p1Bfts = sectorsList
                .map(sec => sectorBoutefeus['Poste 1']?.[sec as 'Imiter 2' | 'Imiter 1' | 'Imiter Est'] || '')
                .filter(Boolean);
              const uniqueP1Bfts = Array.from(new Set(p1Bfts));

              // Check active sectors missing blasters
              sectorsList.forEach(sec => {
                if (isSectorActiveForMinage('Poste 1', sec) && !sectorBoutefeus['Poste 1']?.[sec as 'Imiter 2' | 'Imiter 1' | 'Imiter Est']) {
                  alerts.push({
                    level: 'danger',
                    msg: `⚠️ Sécurité explosive (P1) : Le secteur actif "${sec}" n'a pas de Boutefeu affecté pour le transport des explosifs.`
                  });
                }
              });

              // Norm warning
              const hasActiveP1Minage = sectorsList.some(sec => isSectorActiveForMinage('Poste 1', sec));
              if (hasActiveP1Minage) {
                if (uniqueP1Bfts.length < 2) {
                  alerts.push({
                    level: 'warning',
                    msg: `💡 Effectif Boutefeu (P1) : Moins de 2 Boutefeus distincts sont planifiés au Poste 1 (${uniqueP1Bfts.length} trouvé(s)). La norme est de 2.`
                  });
                } else if (uniqueP1Bfts.length > 2) {
                  alerts.push({
                    level: 'info',
                    msg: `ℹ️ Répartition Boutefeu (P1) : ${uniqueP1Bfts.length} Boutefeus différents sont programmés au Poste 1 (La norme habituelle est de 2).`
                  });
                }
              }

              // --- Poste 2 ---
              const p2Bfts = sectorsList
                .map(sec => sectorBoutefeus['Poste 2']?.[sec as 'Imiter 2' | 'Imiter 1' | 'Imiter Est'] || '')
                .filter(Boolean);
              const uniqueP2Bfts = Array.from(new Set(p2Bfts));

              sectorsList.forEach(sec => {
                if (isSectorActiveForMinage('Poste 2', sec) && !sectorBoutefeus['Poste 2']?.[sec as 'Imiter 2' | 'Imiter 1' | 'Imiter Est']) {
                  alerts.push({
                    level: 'danger',
                    msg: `⚠️ Sécurité explosive (P2) : Le secteur actif "${sec}" n'a pas de Boutefeu affecté pour le transport des explosifs.`
                  });
                }
              });

              const hasActiveP2Minage = sectorsList.some(sec => isSectorActiveForMinage('Poste 2', sec));
              if (hasActiveP2Minage) {
                if (uniqueP2Bfts.length < 1) {
                  alerts.push({
                    level: 'danger',
                    msg: `⚠️ Effectif Boutefeu (P2) : Aucun Boutefeu n'est planifié au Poste 2 alors que des tirs de mines sont actifs.`
                  });
                } else if (uniqueP2Bfts.length > 1) {
                  alerts.push({
                    level: 'warning',
                    msg: `💡 Effectif Boutefeu (P2) : Plus de 1 Boutefeu distinct est planifié pour le Poste 2 (La norme habituelle est de 1 seul).`
                  });
                }
              }

              // --- Poste 3 ---
              const p3Bfts = sectorsList
                .map(sec => sectorBoutefeus['Poste 3']?.[sec as 'Imiter 2' | 'Imiter 1' | 'Imiter Est'] || '')
                .filter(Boolean);
              if (p3Bfts.length > 0) {
                alerts.push({
                  level: 'warning',
                  msg: `💤 Alerte logistique (P3) : Des Boutefeus sont planifiés au Poste 3. Notez qu'ils ne travaillent pas sur ce poste normalement chez nous.`
                });
              }

              if (alerts.length === 0) return null;

              return (
                <div id="boutefeu-warnings-banner" className="my-3 border border-amber-200 bg-amber-50/50 p-4 rounded-xl">
                  <div className="flex items-center gap-2 pb-1.5 border-b border-amber-200 mb-2">
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse"></span>
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 flex items-center gap-1">
                      💣 CONFORMITÉ LOGISTIQUE BOUTEFEUS
                    </span>
                  </div>
                  <div className="max-h-36 overflow-y-auto pr-1 space-y-1">
                    {alerts.map((al, idx) => {
                      const colorClass = al.level === 'danger' ? 'text-red-700 bg-red-50 border border-red-200 font-bold' : al.level === 'warning' ? 'text-amber-800 bg-amber-100/40 border border-amber-200 font-bold' : 'text-slate-800 bg-sky-50 border border-sky-100';
                      return (
                        <div key={idx} className={`p-2 rounded text-[9.5px] uppercase tracking-wide leading-relaxed ${colorClass}`}>
                          {al.msg}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* ANALYSIS OF J-1 DUPLICATION DEVIATIONS (ÉCARTS) */}
            {duplicatedFromDayData && (
              <div className="my-5 border border-sky-200 bg-sky-50/20 text-slate-900 p-5 rounded-2xl shadow-xs font-sans animate-fade-in">
                <div className="flex items-center justify-between flex-wrap gap-3 pb-3 border-b border-sky-100 mb-4">
                  <div className="flex items-center gap-2">
                    <span className="flex h-2 w-2 relative">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-sky-500"></span>
                    </span>
                    <span className="text-[11px] font-black uppercase tracking-wider text-sky-950 flex items-center gap-1.5">
                      📊 ANALYSE COMPARATIVE DES ÉCARTS DE PLANIFICATION VS LA VEILLE (J-1 : {yesterdayDateStr})
                    </span>
                  </div>
                  <span className="text-[9.5px] px-2.5 py-1 bg-sky-100 text-sky-900 font-extrabold uppercase rounded-full">
                    Origine : Importation {yesterdayDateStr}
                  </span>
                </div>

                {(() => {
                  const differencesList = getPlanningDifferences();
                  if (differencesList.length === 0) {
                    return (
                      <div className="bg-emerald-50/50 border border-emerald-100 p-4 rounded-xl text-center text-emerald-950 text-[10.5px]">
                        <p className="font-extrabold text-[11px] mb-1">✅ PLANIFICATION IDENTIQUE À LA VEILLE</p>
                        <p className="font-medium text-emerald-800">
                          Tous les effectifs, postes, et affectations de chantiers sont strictement identiques à J-1.
                          Ajustez au besoin ou validez les écarts (identiques) pour autoriser l'enregistrement.
                        </p>
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-3">
                      <div className="text-[10px] text-slate-500 font-bold mb-1">
                        Le secrétaire a adapté la planification de J-1. Voici le résumé des {differencesList.length} écart(s) détecté(s) avant validation finale :
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-48 overflow-y-auto pr-1">
                        {differencesList.map((diff, index) => (
                          <div key={index} className="bg-white border border-slate-200 p-2.5 rounded-lg flex gap-2 items-start text-[9.5px]">
                            <span className="px-1.5 py-0.5 bg-slate-100 text-slate-700 font-black uppercase text-[7.5px] rounded select-none border border-slate-200 mt-0.5 shrink-0">
                              {diff.post}
                            </span>
                            <div className="flex-1 min-w-0">
                              <span className="font-black text-sky-800 block text-[8px] uppercase tracking-wider mb-0.5">
                                {diff.type}
                              </span>
                              <p className="text-slate-700 font-medium leading-relaxed" title={diff.desc}>
                                {diff.desc}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Validation status bar for J-1 Duplication deviations */}
                <div className="mt-4 pt-3 border-t border-sky-100 flex flex-col sm:flex-row items-center justify-between gap-3.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-sterile font-black uppercase">Statut réglementaire SMI :</span>
                    <span className={`px-2 py-0.5 text-[8.5px] font-black uppercase rounded-full border ${
                      isEcartAccepted 
                        ? 'bg-emerald-100 border-emerald-200 text-emerald-950' 
                        : 'bg-amber-100 border-amber-200 text-amber-950 animate-pulse'
                    }`}>
                      {isEcartAccepted ? '✓ Écarts validés par secrétaire de permanence' : '⚠ Validation des écarts requise'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      // Annuler une validation déjà faite : aucune friction nécessaire.
                      if (isEcartAccepted) {
                        setIsEcartAccepted(false);
                        return;
                      }
                      const differencesNow = getPlanningDifferences();
                      if (differencesNow.length === 0) {
                        // Cas suspect : planification strictement identique à J-1. Il est presque
                        // impossible d'avoir exactement les mêmes chantiers pour les mêmes équipes
                        // deux jours de suite — on exige une confirmation explicite et stricte.
                        safeConfirm(
                          "⚠️ ATTENTION : Cette planification est STRICTEMENT IDENTIQUE à celle d'hier (aucun chantier, aucune équipe, aucun effectif modifié).\n\nCeci est très inhabituel en conditions réelles d'exploitation — vérifiez que vous n'avez pas simplement dupliqué J-1 sans l'adapter à la réalité du terrain d'aujourd'hui.\n\nConfirmez-vous que cette planification identique est réellement intentionnelle ?",
                          () => setIsEcartAccepted(true)
                        );
                      } else {
                        setIsEcartAccepted(true);
                      }
                    }}
                    className={`w-full sm:w-auto px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-wider shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer border ${
                      isEcartAccepted 
                        ? 'bg-emerald-600 hover:bg-emerald-700 border-emerald-500 text-white' 
                        : 'bg-amber-600 hover:bg-amber-700 border-amber-500 text-white animate-bounce'
                    }`}
                  >
                    {isEcartAccepted ? '✓ Écarts Validés (Annuler)' : 'Valider les écarts de planification J-1'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* INTEGRATED FULL-WIDTH BOTTOM SUMMARY BAR */}
          <div className="p-[1.5px] bg-gradient-to-r from-red-600/70 via-amber-400 to-[#00BFFF]/75 rounded-2xl shadow-lg mt-6">
            <div className="bg-white p-4 flex flex-col md:flex-row items-center justify-between gap-4 rounded-2xl">
              <div className="flex flex-wrap items-center gap-6">
                <div className="border-r border-slate-200 pr-6">
                  <span className="text-slate-400 uppercase text-[8px] font-black tracking-wider block">Activités Planifiées</span>
                  <span className="text-[11px] font-medium text-slate-700 mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 select-none">
                    <span className="flex items-center gap-1.5">
                      <Hammer className="w-3.5 h-3.5 text-red-500" />
                      <span>Minage : <strong className="font-extrabold text-slate-900">{completenessStats.minage}</strong> {completenessStats.minage > 1 ? 'chantiers' : 'chantier'}</span>
                    </span>
                    <span className="text-slate-300">|</span>
                    <span className="flex items-center gap-1.5">
                      <Tractor className="w-3.5 h-3.5 text-sterile" />
                      <span>Déblayage : <strong className="font-extrabold text-slate-900">{completenessStats.deblayage}</strong> {completenessStats.deblayage > 1 ? 'équipes' : 'équipe'}</span>
                    </span>
                    <span className="text-slate-300">|</span>
                    <span className="flex items-center gap-1.5">
                      <Train className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Extraction : <strong className="font-extrabold text-slate-900">{completenessStats.extraction}</strong> {completenessStats.extraction > 1 ? 'postes' : 'poste'}</span>
                    </span>
                    <span className="text-slate-300">|</span>
                    <span className="flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5 text-purple-500" />
                      <span>Maintenance : <strong className="font-extrabold text-slate-900">{completenessStats.maintenance}</strong> {completenessStats.maintenance > 1 ? 'agents' : 'agent'}</span>
                    </span>
                  </span>
                </div>
                <div className="border-r border-slate-200 pr-6">
                  <span className="text-slate-400 uppercase text-[8px] font-black tracking-wider block">Objectif Avancement</span>
                  <span className="text-base font-black text-sterile mt-0.5 block">
                    {totalMeterageEstime.toFixed(1)} mètres
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 uppercase text-[8px] font-black tracking-wider block">Coordinateur</span>
                  <span className="text-[10px] font-extrabold text-slate-600 mt-0.5 block uppercase">
                    {user?.email || 'Secrétaire de Planification SMI'}
                  </span>
                </div>
              </div>

              <div className="flex flex-col md:flex-row gap-2 w-full md:w-auto">
                <button 
                  onClick={savePlanningWorkbook}
                  disabled={saveStatus === 'saving' || isLockedByNiveau2 || isMonthClosedForPlanning}
                  className={`w-full md:w-auto py-2.5 px-6 font-extrabold uppercase tracking-widest text-[10px] rounded-xl transition-all shadow-md active:translate-y-px flex items-center justify-center gap-1.5 ${
                    isLockedByNiveau2 || isMonthClosedForPlanning
                      ? 'bg-slate-200 text-slate-400 cursor-not-allowed opacity-60 border border-slate-200 shadow-none' 
                      : 'bg-sterile hover:bg-sky-500 text-white cursor-pointer hover:shadow-lg'
                  }`}
                >
                  <Save className="w-4 h-4" />
                  {saveStatus === 'saving' ? 'Validation ...' : saveStatus === 'saved' ? '✓ Enregistré !' : 'Graver l\'Ordonnancement Complet'}
                </button>
                {isPlanningSavedInDb && (!validationInfo || validationInfo.status !== 'valide') && !isMonthClosedForPlanning && (
                  <button
                    onClick={validatePlanningWorkbook}
                    disabled={saveStatus === 'saving'}
                    className="w-full md:w-auto bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 px-6 font-extrabold uppercase tracking-widest text-[10px] rounded-xl transition-all shadow-md hover:shadow-lg active:translate-y-px cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    ✓ Valider la planification
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* CONSOLIDATED HISTORY LIST VIEW & DELETIONS JOURNAL SUB-TABS */
        <div className="space-y-4">
          {/* Sub-tabs switcher with a distinct HydroMines look */}
          <div className="flex border border-slate-200 bg-slate-50/50 p-1.5 rounded-xl gap-1.5 w-fit">
            <button
              onClick={() => setActiveHistoryTab('books')}
              className={`px-4 py-2 rounded-lg font-extrabold text-[10px] uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 ${
                activeHistoryTab === 'books'
                  ? 'bg-white text-slate-950 shadow-sm border border-slate-200'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              📚 Registre des Cahiers ({planningsHistory.length})
            </button>
            <button
              onClick={() => setActiveHistoryTab('deletions')}
              className={`px-4 py-2 rounded-lg font-extrabold text-[10px] uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 ${
                activeHistoryTab === 'deletions'
                  ? 'bg-red-50 text-red-600 shadow-sm border border-red-200'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              🗑️ Journal de suppressions ({deletedLogs.length})
            </button>
          </div>

          {activeHistoryTab === 'books' ? (
            <div className="bg-white border border-slate-200 rounded-2xl shadow-md overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-700 border-b border-slate-200">
                      {[
                        'Date programmée', 
                        'Couverture', 
                        'Chantiers planifiés', 
                        'Avancement ciblé', 
                        'Sauvegardé par', 
                        'Fiche',
                        'Consulter',
                        ...(profile && ['admin', 'direction', 'chief', 'responsible', 'secretary'].includes(profile.role) ? ['Actions'] : [])
                      ].map(h => (
                        <th key={h} className="px-5 py-3 text-[9px] font-extrabold uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[11px]">
                    {planningsHistory.map((record) => (
                      <tr key={record.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-5 py-3 font-mono font-bold text-slate-800">{record.date}</td>
                        <td className="px-5 py-3">
                          <span className="bg-sky-50 text-sky-700 px-2.5 py-1 font-extrabold uppercase border border-sky-200 rounded text-[9px]">Journée entière (Consolidée)</span>
                        </td>
                        <td className="px-5 py-3 text-red-605 font-extrabold">
                          {record.minageRows ? record.minageRows.filter((r: any) => !(r.remarks && typeof r.remarks === 'string' && r.remarks.includes('(Volée'))).length : 0} chantiers tirs
                        </td>
                        <td className="px-5 py-3 font-extrabold text-blue-600">
                          {record.minageRows ? record.minageRows
                            .filter((r: any) => !(r.remarks && r.remarks.includes('(Volée')))
                            .reduce((acc: number, r: any) => acc + (r.meterage || 0), 0).toFixed(1) : '0.0'} m
                        </td>
                        <td className="px-5 py-3 text-slate-500 font-bold uppercase text-[10px]">
                          {record.operator ? record.operator.split('@')[0] : 'SMI USER'}
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex flex-col gap-1">
                            <div className="inline-flex items-center gap-1 w-max px-2 py-0.5 bg-green-50 border border-green-200 text-green-700 font-extrabold uppercase text-[8px] rounded">
                              <CheckCircle className="w-3 h-3 text-green-600" /> Planifié
                            </div>
                            {productionDates.has(record.date) ? (
                              <div className="inline-flex items-center gap-1 w-max px-2 py-0.5 bg-emerald-50 border border-emerald-200 text-emerald-800 font-extrabold uppercase text-[8px] rounded">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                Réalisé saisi
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1 w-max px-2 py-0.5 bg-amber-50 border border-amber-200 text-amber-800 font-extrabold uppercase text-[8px] rounded">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                En attente de saisie
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3">
                          <button
                            onClick={() => {
                              setSelectedDate(record.date);
                              setViewMode('sheet');
                            }}
                            className="bg-sky-50 hover:bg-sterile/20 text-sterile border border-sterile/30 px-2.5 py-1 rounded-lg text-[9px] font-extrabold uppercase transition-all flex items-center gap-1 cursor-pointer"
                            title="Ouvrir cette fiche sur la grille"
                          >
                            👁️ Ouvrir Grille
                          </button>
                        </td>
                        {profile && ['admin', 'direction', 'chief', 'responsible', 'secretary'].includes(profile.role) && (
                          <td className="px-5 py-3">
                            <button
                              onClick={() => handleDeleteHistoryRecord(record)}
                              className="bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 px-2.5 py-1 rounded-lg text-[9px] font-extrabold uppercase transition-all flex items-center gap-1 cursor-pointer"
                              title="Supprimer définitivement ce cahier"
                            >
                              <Trash2 className="w-3 h-3 text-red-500" /> Supprimer
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                    {planningsHistory.length === 0 && (
                      <tr>
                        <td colSpan={profile && ['admin', 'direction', 'chief', 'responsible', 'secretary'].includes(profile.role) ? 8 : 7} className="text-center p-16 italic text-slate-300 uppercase font-black text-[10px]">
                          Aucun grand livre de planification enregistré.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* COMPREHENSIVE DELETIONS JOURNAL TABLE */
            <div className="bg-white border border-slate-200 rounded-2xl shadow-md overflow-hidden animate-fade-in">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-red-50/30 text-rose-950 border-b border-rose-100">
                      {[
                        'Date de Planification',
                        'Moment de suppression d\'Ordonnance',
                        'Agent qui a supprimé',
                        'Détails / Contenu supprimé'
                      ].map(h => (
                        <th key={h} className="px-5 py-3 text-[9px] font-extrabold uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[11px]">
                    {deletedLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-red-50/10 transition-colors">
                        <td className="px-5 py-3 font-mono font-bold text-red-600">{log.date}</td>
                        <td className="px-5 py-3 text-slate-500 font-medium">
                          {log.deletedAt ? new Date(log.deletedAt).toLocaleString('fr-FR') : 'Inconnu'}
                        </td>
                        <td className="px-5 py-3">
                          <span className="bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-0.5 font-extrabold uppercase rounded text-[9px]">
                            {log.deletedBy.split('@')[0]}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-slate-600 font-semibold italic">
                          {log.details || 'Planification globale supprimée.'}
                        </td>
                      </tr>
                    ))}
                    {deletedLogs.length === 0 && (
                      <tr>
                        <td colSpan={4} className="text-center p-16 italic text-slate-300 uppercase font-black text-[10px]">
                          Aucune trace de suppression dans le journal.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* GORGEOUS CUSTOM DELETE WARNING MODAL IN HYDROMINES BLUE */}
      {isDeleteModalOpen && recordToDelete && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl border border-red-200 shadow-2xl max-w-md w-full overflow-hidden transform transition-all">
            {/* Warning Header featuring Hydromines Accent */}
            <div className="bg-gradient-to-r from-red-600 to-[#00BFFF] p-5 text-white flex items-center gap-4">
              <div className="bg-white/20 p-2.5 rounded-xl border border-white/20">
                <Trash2 className="w-8 h-8 text-white animate-pulse" />
              </div>
              <div>
                <h3 className="font-extrabold uppercase tracking-wider text-[12px] text-white">RELIQUAT D'ORDONNANCEMENT</h3>
                <p className="text-[9px] text-sterile font-black uppercase tracking-widest">SMI - Excellence Planificateur</p>
              </div>
            </div>

            {/* Modal Contents */}
            <div className="p-6 space-y-4">
              <p className="text-[11.5px] text-slate-700 leading-relaxed font-semibold">
                Êtes-vous absolument sûr de vouloir détruire définitivement la planification journalière complète du <strong className="text-red-600 font-black underline">{recordToDelete.date}</strong> ?
              </p>

              <div className="bg-slate-50 border border-slate-100 p-3.5 rounded-xl space-y-2 text-[10.5px]">
                <div className="flex justify-between items-center">
                  <span className="text-slate-400 font-bold uppercase text-[9px]">Scope de Blasting :</span>
                  <span className="text-slate-900 font-black uppercase">
                    {recordToDelete.minageRows ? recordToDelete.minageRows.filter((r: any) => !(r.remarks && typeof r.remarks === 'string' && r.remarks.includes('(Volée'))).length : 0} Chantiers tirs
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400 font-bold uppercase text-[9px]">Avancement Foré :</span>
                  <span className="text-sterile font-black">
                    {recordToDelete.minageRows ? recordToDelete.minageRows
                      .filter((r: any) => !(r.remarks && r.remarks.includes('(Volée')))
                      .reduce((acc: number, r: any) => acc + (r.meterage || 0), 0).toFixed(1) : '0.0'} m
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400 font-bold uppercase text-[9px]">Opérateur initial :</span>
                  <span className="text-slate-700 font-black uppercase text-[9px]">
                    {recordToDelete.operator ? recordToDelete.operator.split('@')[0] : 'SMI USER'}
                  </span>
                </div>
              </div>

              <div className="bg-red-50 border border-red-100 p-3.5 rounded-xl text-[10px] text-red-700 flex gap-2.5 items-start">
                <span className="text-base leading-none">⚠️</span>
                <p className="font-extrabold uppercase tracking-wide leading-relaxed">
                  Cette action est définitive et supprimera tous les postes associés. Elle sera également consignée dans le Journal de suppressions.
                </p>
              </div>
            </div>

            {/* Modal Controls */}
            <div className="bg-slate-50 border-t border-slate-100 px-6 py-4 flex flex-col sm:flex-row gap-2 justify-end">
              <button
                onClick={() => {
                  setIsDeleteModalOpen(false);
                  setRecordToDelete(null);
                }}
                className="order-2 sm:order-1 px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={confirmDeleteRecord}
                className="order-1 sm:order-2 px-5 py-2 bg-gradient-to-r from-red-600 to-red-500 hover:from-red-700 hover:to-red-600 text-white font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer shadow-md flex items-center justify-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" /> Oui, Supprimer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SYSTEM CONFIRMATION TRANSIENT NOTIFICATION IN HYDROMINES SLATE/CYAN BRANDING */}
      {deletionNotification && (
        <div className="fixed top-6 right-6 z-50 max-w-sm w-full bg-slate-900 text-white border border-sterile p-4 rounded-2xl shadow-[0_4px_30px_rgba(0,191,255,0.4)] animate-slide-in flex gap-3.5 items-center">
          <div className="bg-sterile/20 p-2 rounded-lg border border-sterile/30 text-sterile">
            <CheckCircle className="w-5 h-5 text-sterile" />
          </div>
          <div className="flex-1">
            <h4 className="text-[10px] font-black text-sterile uppercase tracking-wider">Excellence - Validation</h4>
            <p className="text-[9.5px] text-slate-200 font-bold mt-0.5 leading-relaxed">
              La planification du <span className="underline font-extrabold text-sterile">{deletionNotification.date}</span> a été supprimée définitivement par <span className="font-extrabold text-sterile">{deletionNotification.deletedBy}</span>.
            </p>
          </div>
          <button
            onClick={() => setDeletionNotification(null)}
            className="text-slate-400 hover:text-white text-xs font-bold px-1.5 py-0.5 hover:bg-white/10 rounded cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* WARNING MODAL FOR J-1 PLANNING DUPLICATION */}
      {isDuplicationWarningModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in font-sans">
          <div className="bg-white rounded-3xl border border-sky-300 shadow-2xl max-w-lg w-full overflow-hidden transform transition-all">
            {/* Elegant Sky Blue / Water Head */}
            <div className="bg-gradient-to-r from-sky-600 to-[#00BFFF] p-6 text-white flex items-center gap-4">
              <div className="bg-white/20 p-3 rounded-2xl border border-white/25">
                <Copy className="w-8 h-8 text-white" />
              </div>
              <div>
                <h3 className="font-extrabold uppercase tracking-wider text-[12px] text-white">DUPLICATION DE SÉCURITÉ J-1</h3>
                <p className="text-[9px] text-sterile font-black uppercase tracking-widest">Ajustements Réels Exigés</p>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4">
              <div className="bg-sterile/5 p-4 rounded-2xl border border-sky-100 flex gap-3 text-[11px] text-sky-950 font-semibold leading-relaxed">
                <span className="text-xl">📋</span>
                <p>
                  Vous clônez la planification complète de la veille (<strong className="text-sky-800 underline font-black">{yesterdayDateStr}</strong>) vers la date d'aujourd'hui (<strong className="text-sterile font-black">{selectedDate}</strong>).
                </p>
              </div>

              <div className="space-y-2.5 text-[10px] text-slate-700 leading-relaxed font-medium">
                <p className="uppercase text-[9px] font-black tracking-wider text-slate-400">Règles réglementaires SMI :</p>
                <div className="flex items-start gap-2">
                  <span className="text-sky-500 font-bold">1.</span>
                  <p>
                    Le secrétaire de permanence <strong>doit s'assurer</strong> que la planification d'aujourd'hui est réellement identique à celle d'hier.
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-sky-500 font-bold">2.</span>
                  <p>
                    Si non, le secrétaire <strong>doit impérativement ajuster la planification</strong> en écrivant les affectations réelles sur la grille.
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-sky-500 font-bold">3.</span>
                  <p>
                    Le panneau d'analyse en bas de page résumera <strong>tous les écarts</strong> par rapport à hier pour validation avant enregistrement.
                  </p>
                </div>
              </div>

              <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl text-amber-900 text-[9.5px] font-bold flex gap-2.5 items-start animate-pulse">
                <span className="text-base leading-none">⚠️</span>
                <p className="leading-relaxed font-extrabold uppercase">
                  Le système requiert de valider ces écarts après duplication avant que l'enregistrement final ne soit autorisé.
                </p>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="bg-slate-50 border-t border-slate-100 px-6 py-4 flex flex-col sm:flex-row gap-2 justify-end">
              <button
                onClick={() => {
                  setIsDuplicationWarningModalOpen(false);
                }}
                className="order-2 sm:order-1 px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={confirmDuplicateYesterday}
                className="order-1 sm:order-2 px-5 py-2 bg-gradient-to-r from-sky-600 to-[#00BFFF] text-white font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer shadow-md flex items-center justify-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" /> Oui, Je Valide & Duplique
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL FOR MODIFICATION REQUEST UNDER VERROUILLAGE NIVEAU 2 */}
      {isRequestModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in font-sans">
          <div className="bg-white rounded-3xl border border-red-200 shadow-2xl max-w-lg w-full overflow-hidden transform transition-all">
            {/* Header branding */}
            <div className="bg-gradient-to-r from-red-600 to-[#8B0000] p-6 text-white flex items-center gap-4">
              <div className="bg-white/20 p-3 rounded-2xl border border-white/25">
                <AlertCircle className="w-8 h-8 text-white animate-pulse" />
              </div>
              <div>
                <h3 className="font-extrabold uppercase tracking-wider text-[12px] text-white">Demande de Déverrouillage Exceptionnel</h3>
                <p className="text-[9px] text-red-200 font-bold uppercase tracking-widest">Planification {selectedDate.split('-').reverse().join('/')}</p>
              </div>
            </div>

            {/* Modal Body */}
            <form onSubmit={(e) => { e.preventDefault(); submitModificationRequest(); }}>
              <div className="p-6 space-y-4">
                <div className="bg-red-50/50 p-4 rounded-2xl border border-red-100 flex gap-3 text-[11px] text-red-950 font-semibold leading-relaxed">
                  <span className="text-xl">⚠️</span>
                  <p>
                    Cette planification a été verrouillée car <strong>plus de 24 heures</strong> se sont écoulées depuis sa validation officielle. Toute modification ultérieure doit faire l'objet d'un motif motivé et être approuvée par un administrateur.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[9.5px] font-black text-slate-400 uppercase tracking-wider">
                    Raison obligatoire de la modification <span className="text-red-600 font-extrabold">*</span>
                  </label>
                  <textarea
                    required
                    value={requestReason}
                    onChange={(e) => setRequestReason(e.target.value)}
                    placeholder="Ex: Rectification de l'affectation du boutefeu pour le Poste 2 suite à un congé de dernière minute..."
                    className="w-full text-[11px] p-3 border-2 border-slate-200 rounded-xl focus:border-verrou focus:ring-1 focus:ring-[#8B0000]/10 h-28 resize-none font-medium outline-none text-slate-800 placeholder-slate-400 bg-white"
                  />
                  <p className="text-[8.5px] text-slate-400 italic">
                    Une notification instantanée sera transmise dans l'espace d'administration. Une fois approuvée, une fenêtre d'édition libre de 2 heures vous sera accordée.
                  </p>
                </div>
              </div>

              {/* Modal Actions */}
              <div className="bg-slate-50 border-t border-slate-100 px-6 py-4 flex flex-col sm:flex-row gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setIsRequestModalOpen(false);
                    setRequestReason('');
                  }}
                  className="order-2 sm:order-1 px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="order-1 sm:order-2 px-5 py-2 bg-gradient-to-r from-red-600 to-[#8B0000] text-white font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer shadow-md flex items-center justify-center gap-1.5 hover:shadow-lg active:translate-y-px"
                >
                  <Check className="w-3.5 h-3.5" /> Transmettre la Demande
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE PRÉ-ENREGISTREMENT ET VALIDATION DES TOTAUX */}
      {isPreSaveModalOpen && preSaveReport && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in font-sans">
          <div className="bg-white rounded-3xl border border-amber-300 shadow-2xl max-w-2xl w-full overflow-hidden transform transition-all">
            {/* Elegant Amber/Gold Header for Validation */}
            <div className="bg-gradient-to-r from-amber-600 to-[#b8860b] p-6 text-white flex items-center gap-4">
              <div className="bg-white/20 p-3 rounded-2xl border border-white/25">
                <ClipboardList className="w-8 h-8 text-white" />
              </div>
              <div>
                <h3 className="font-extrabold uppercase tracking-wider text-[12px] text-white">RAPPORT DE PRÉ-ENREGISTREMENT</h3>
                <p className="text-[9px] text-amber-200 font-black uppercase tracking-widest">
                  Date du plan : {selectedDate} — Validation des totaux et cohérence
                </p>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5 overflow-y-auto max-h-[60vh]">
              {/* Warnings / Alerts Section */}
              {preSaveReport.warnings.length > 0 ? (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center gap-2 text-amber-800 font-extrabold text-[11px] uppercase tracking-wider">
                    <span>⚠️ Avertissements de Cohérence détectés ({preSaveReport.warnings.length}) :</span>
                  </div>
                  <ul className="space-y-1 text-[10px] text-amber-900 font-semibold max-h-36 overflow-y-auto">
                    {preSaveReport.warnings.map((warn, i) => (
                      <li key={i} className="flex gap-2 items-start bg-amber-100/50 p-1.5 rounded border border-amber-200/50">
                        <span className="text-amber-600 select-none">•</span>
                        <p className="flex-1 leading-relaxed">{warn}</p>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[9px] text-slate-500 font-bold uppercase tracking-wider pt-1">
                    * Note : Vous pouvez forcer l'enregistrement malgré ces avertissements, mais veillez à la cohérence du rapport final.
                  </p>
                </div>
              ) : (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex gap-3 text-emerald-950 items-center">
                  <span className="text-2xl select-none font-bold">✓</span>
                  <div>
                    <h4 className="font-extrabold text-[11px] uppercase tracking-wider text-emerald-800">Parfait ! Aucune anomalie détectée</h4>
                    <p className="text-[10px] font-semibold text-emerald-700 mt-0.5">Tous les agents et chantiers sont cohérents sur l'ensemble des trois postes.</p>
                  </div>
                </div>
              )}

              {/* Aggregated Totals Grid */}
              <div className="space-y-3">
                <h4 className="text-[10px] font-black uppercase text-slate-400 tracking-wider">📊 RÉSUMÉ DES ACTIVITÉS PLANIFIÉES</h4>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-center">
                    <p className="text-[8px] font-black uppercase text-slate-505 tracking-wider">Minage</p>
                    <p className="stat-num text-lg font-black text-slate-800 mt-1">{preSaveReport.summary.minage}</p>
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Chantier(s)</p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-center">
                    <p className="text-[8px] font-black uppercase text-slate-505 tracking-wider">Déblayage</p>
                    <p className="stat-num text-lg font-black text-slate-800 mt-1">{preSaveReport.summary.deblayage}</p>
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Engin(s) LHD</p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-center">
                    <p className="text-[8px] font-black uppercase text-slate-505 tracking-wider">Boulonnage</p>
                    <p className="stat-num text-lg font-black text-slate-800 mt-1">{preSaveReport.summary.boulonnage || 0}</p>
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Chantier(s)</p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-center">
                    <p className="text-[8px] font-black uppercase text-slate-505 tracking-wider">Extraction</p>
                    <p className="stat-num text-lg font-black text-slate-800 mt-1">{preSaveReport.summary.extraction}</p>
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Treuilliste(s)</p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-center">
                    <p className="text-[8px] font-black uppercase text-slate-505 tracking-wider">Maintenance</p>
                    <p className="stat-num text-lg font-black text-slate-800 mt-1">{preSaveReport.summary.maintenance}</p>
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Intervention(s)</p>
                  </div>
                </div>
              </div>

              {/* Quantified Resource Totals */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                <h4 className="text-[10px] font-black uppercase text-slate-500 tracking-wider">🛠️ ESTIMATION DES CONSOMMABLES & RENDEMENT</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="border-r border-slate-200 pr-2">
                    <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Métrage Avancement</p>
                    <p className="stat-num text-md font-black text-slate-800 mt-1">+{preSaveReport.summary.totalMeterageEstime.toFixed(1)} m</p>
                    <p className="text-[7.5px] text-slate-400 font-bold uppercase">Cumulé sur les tirs</p>
                  </div>
                  <div className="border-r border-slate-200 pr-2">
                    <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Explosif ANFO (kg)</p>
                    <p className="stat-num text-md font-black text-amber-700 mt-1">{preSaveReport.summary.totalAnfo.toFixed(0)} kg</p>
                    <p className="text-[7.5px] text-slate-400 font-bold uppercase">ANFO Estimé</p>
                  </div>
                  <div className="border-r border-slate-200 pr-2">
                    <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Explosif Tovex (kg)</p>
                    <p className="stat-num text-md font-black text-indigo-700 mt-1">{preSaveReport.summary.totalTovex.toFixed(1)} kg</p>
                    <p className="text-[7.5px] text-slate-400 font-bold uppercase">Tovex Estimé</p>
                  </div>
                  <div>
                    <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Amorces / Détonateurs</p>
                    <p className="stat-num text-md font-black text-sky-700 mt-1">{preSaveReport.summary.totalAmorces} unités</p>
                    <p className="text-[7.5px] text-slate-400 font-bold uppercase">Détonateurs Estimés</p>
                  </div>
                </div>
              </div>

              {/* Wagons Extraction : Planifié vs Objectif (cumul des postes actifs) */}
              {preSaveReport.summary.extraction > 0 && (
                <div className={`rounded-2xl p-4 border ${
                  preSaveReport.summary.wagonsPlanifies >= preSaveReport.summary.wagonsObjectif
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-amber-50 border-amber-200'
                }`}>
                  <h4 className="text-[10px] font-black uppercase text-slate-500 tracking-wider mb-3">🚃 EXTRACTION — WAGONS (CUMUL DES POSTES PLANIFIÉS)</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Wagons Planifiés</p>
                      <p className={`stat-num text-2xl font-black mt-1 ${
                        preSaveReport.summary.wagonsPlanifies >= preSaveReport.summary.wagonsObjectif ? 'text-emerald-700' : 'text-amber-700'
                      }`}>{preSaveReport.summary.wagonsPlanifies}</p>
                      <p className="text-[7.5px] text-slate-400 font-bold uppercase">Stérile prévu (somme)</p>
                    </div>
                    <div>
                      <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Objectif Wagons</p>
                      <p className="stat-num text-2xl font-black text-slate-800 mt-1">{preSaveReport.summary.wagonsObjectif}</p>
                      <p className="text-[7.5px] text-slate-400 font-bold uppercase">Cible cumulée</p>
                    </div>
                  </div>
                  <p className={`text-[9px] font-black uppercase tracking-wider mt-3 ${
                    preSaveReport.summary.wagonsPlanifies >= preSaveReport.summary.wagonsObjectif ? 'text-emerald-700' : 'text-amber-700'
                  }`}>
                    {preSaveReport.summary.wagonsPlanifies >= preSaveReport.summary.wagonsObjectif
                      ? `✓ Objectif couvert — écart +${preSaveReport.summary.wagonsPlanifies - preSaveReport.summary.wagonsObjectif} wagon(s)`
                      : `⚠️ Sous l'objectif — manque ${preSaveReport.summary.wagonsObjectif - preSaveReport.summary.wagonsPlanifies} wagon(s)`}
                    {` · ${preSaveReport.summary.extraction} ligne(s) d'extraction active(s)`}
                  </p>
                </div>
              )}
            </div>

            {/* Modal Actions Footer */}
            <div className="bg-slate-50 border-t border-slate-100 px-6 py-4 flex flex-col sm:flex-row gap-2 justify-end">
              <button
                type="button"
                onClick={() => {
                  setIsPreSaveModalOpen(false);
                  setPreSaveReport(null);
                }}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer"
              >
                Retour à la grille
              </button>
              <button
                type="button"
                onClick={confirmSave}
                className="px-5 py-2 bg-gradient-to-r from-amber-600 to-[#b8860b] text-white font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer shadow-md flex items-center justify-center gap-1.5 hover:shadow-lg active:translate-y-px"
              >
                <Save className="w-3.5 h-3.5" /> Graver durablement
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Real-time Trace Audit Logs Drawer */}
      <AuditLogsDrawer
        isOpen={isAuditDrawerOpen}
        onClose={() => setIsAuditDrawerOpen(false)}
        selectedDate={selectedDate}
      />

      {/* Modal Info/Alert */}
      {planInfoModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full mx-4 overflow-hidden">
            <div className={`px-6 py-4 flex items-center gap-3 ${
              planInfoModal.type === 'error' ? 'bg-rose-600' :
              planInfoModal.type === 'success' ? 'bg-emerald-600' : 'bg-[#1a5276]'
            }`}>
              <span className="text-white text-lg">
                {planInfoModal.type === 'error' ? '⛔' : planInfoModal.type === 'success' ? '✅' : 'ℹ️'}
              </span>
              <h3 className="text-white font-extrabold text-sm uppercase tracking-wider">
                {planInfoModal.title}
              </h3>
            </div>
            <div className="p-6">
              <p className="text-slate-700 text-sm leading-relaxed whitespace-pre-line">
                {planInfoModal.message}
              </p>
            </div>
            <div className="px-6 pb-5 flex justify-end">
              <button
                onClick={() => setPlanInfoModal(null)}
                className="px-5 py-2 bg-[#1a5276] text-white text-xs font-extrabold uppercase rounded-xl hover:bg-[#154360] transition-colors"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Confirm */}
      {planConfirmModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full mx-4 overflow-hidden">
            <div className="px-6 py-4 bg-[#1a5276] flex items-center gap-3">
              <span className="text-white text-lg">❓</span>
              <h3 className="text-white font-extrabold text-sm uppercase tracking-wider">
                {planConfirmModal.title}
              </h3>
            </div>
            <div className="p-6">
              <p className="text-slate-700 text-sm leading-relaxed whitespace-pre-line">
                {planConfirmModal.message}
              </p>
            </div>
            <div className="px-6 pb-5 flex justify-end gap-3">
              <button
                onClick={() => {
                  planConfirmModal.onCancel?.();
                  setPlanConfirmModal(null);
                }}
                className="px-5 py-2 bg-slate-100 text-slate-700 text-xs font-extrabold uppercase rounded-xl hover:bg-slate-200 transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={() => {
                  planConfirmModal.onConfirm();
                  setPlanConfirmModal(null);
                }}
                className="px-5 py-2 bg-[#1a5276] text-white text-xs font-extrabold uppercase rounded-xl hover:bg-[#154360] transition-colors"
              >
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SOUTÈNEMENT / BOULONNAGE CONFIGURATION MODAL */}
      {activeBoulonnageModal && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fade-in font-sans">
          <div className="bg-white rounded-3xl border border-amber-300 shadow-2xl max-w-lg w-full overflow-hidden transform transition-all">
            
            {/* Elegant Header */}
            <div className="bg-gradient-to-r from-amber-600 to-[#b8860b] p-5 text-white flex items-center gap-3.5 select-none">
              <div className="bg-white/15 p-2.5 rounded-2xl border border-white/20 shrink-0">
                <Hammer className="w-6 h-6 text-amber-200 animate-pulse" />
              </div>
              <div>
                <span className="font-extrabold text-[9px] uppercase tracking-widest text-amber-200 block mb-0.5">Configuration du Soutènement</span>
                <h3 className="font-black text-sm uppercase tracking-wider text-white">Chantier : {activeBoulonnageModal.chantierName}</h3>
                <p className="text-[9.5px] text-amber-100 font-bold uppercase mt-1">
                  En synchronisation avec le {activeBoulonnageModal.post}
                </p>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5">
              {/* Enabled Toggle Switch */}
              <div className="bg-amber-500/5 border border-amber-200/50 p-4 rounded-2xl flex items-center justify-between">
                <div>
                  <h4 className="text-[11px] font-black uppercase text-amber-950">Planifier un soutènement ?</h4>
                  <p className="text-[9.5px] text-amber-700/80 font-semibold mt-0.5">Cochez pour activer le boulonnage ou soutènement sur ce chantier</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={modalBoulonnageEnabled}
                    onChange={(e) => setModalBoulonnageEnabled(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                </label>
              </div>

              {modalBoulonnageEnabled && (
                <div className="space-y-4 animate-fade-in">
                  
                  {/* Type Selection */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">Type de travail</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setModalBoulonnageType('Boulonnage');
                          setModalHasGrillage(false);
                          setModalGrillageQty(0);
                        }}
                        className={`py-2.5 rounded-xl text-[10.5px] font-black uppercase tracking-wider border transition-all cursor-pointer ${
                          modalBoulonnageType === 'Boulonnage'
                            ? 'bg-amber-500/10 text-amber-600 border-amber-400 shadow-xs'
                            : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        🔩 Boulonnage standard
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setModalBoulonnageType('Soutenement');
                          setModalHasGrillage(true);
                          if (modalGrillageQty === 0) {
                            setModalGrillageQty(15);
                          }
                        }}
                        className={`py-2.5 rounded-xl text-[10.5px] font-black uppercase tracking-wider border transition-all cursor-pointer ${
                          modalBoulonnageType === 'Soutenement'
                            ? 'bg-indigo-600 bg-opacity-10 text-indigo-700 border-indigo-400 shadow-xs'
                            : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        🛡️ Soutènement lourd
                      </button>
                    </div>
                  </div>

                  {/* Planned Bolts input & presets */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">Nombre de boulons planifiés</label>
                      <span className="font-mono font-bold text-amber-600 text-[11px]">{modalPlannedBolts} unités</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min="5"
                        max="60"
                        step="5"
                        value={modalPlannedBolts}
                        onChange={(e) => setModalPlannedBolts(Number(e.target.value))}
                        className="flex-1 accent-amber-500"
                      />
                      <input
                        type="number"
                        value={modalPlannedBolts}
                        onChange={(e) => setModalPlannedBolts(Math.max(0, Number(e.target.value)))}
                        className="w-16 text-center font-mono font-bold text-xs bg-slate-50 border border-slate-200 rounded-lg py-1 text-slate-800"
                      />
                    </div>
                    {/* Quick Presets */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {[15, 20, 25, 30, 40].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setModalPlannedBolts(preset)}
                          className={`px-2.5 py-1 rounded-md text-[9.5px] font-black transition-all cursor-pointer ${
                            modalPlannedBolts === preset
                              ? 'bg-amber-500 text-white font-extrabold shadow-xs'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {preset} boulons
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Steel Mesh (Grillage) Toggle */}
                  <div className="space-y-3 pt-1 border-t border-slate-100">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="text-[10.5px] font-bold text-slate-800">Grillage de protection requis ?</h4>
                        <p className="text-[9px] text-slate-500">Ajouter du grillage d'acier galvanisé pour consolider la voûte</p>
                      </div>
                      <input
                        type="checkbox"
                        checked={modalHasGrillage}
                        onChange={(e) => {
                          setModalHasGrillage(e.target.checked);
                          if (e.target.checked && modalGrillageQty === 0) {
                            setModalGrillageQty(15);
                          }
                        }}
                        className="w-4 h-4 text-amber-600 border-slate-300 rounded focus:ring-amber-500 cursor-pointer"
                      />
                    </div>

                    {modalHasGrillage && (
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-4 animate-fade-in">
                        <span className="text-[10px] font-semibold text-slate-600">Surface de grillage (m²)</span>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="1"
                            value={modalGrillageQty}
                            onChange={(e) => setModalGrillageQty(Math.max(0, Number(e.target.value)))}
                            className="w-20 text-center font-mono font-bold text-xs bg-white border border-slate-300 rounded-lg py-1 text-slate-800 focus:ring-1 focus:ring-amber-500 focus:outline-none"
                          />
                          <span className="text-[10px] font-black text-slate-500">m²</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Remarks input */}
                  <div className="space-y-1.5 pt-1 border-t border-slate-100">
                    <label className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">Instructions de sécurité / Remarques</label>
                    <textarea
                      value={modalBoulonnageRemarks}
                      onChange={(e) => setModalBoulonnageRemarks(e.target.value)}
                      placeholder="Saisir des instructions ou remarques spécifiques pour l'équipe..."
                      rows={2}
                      className="w-full text-xs p-3 border border-slate-200 rounded-xl focus:ring-1 focus:ring-amber-500 focus:outline-none placeholder:text-slate-400"
                    />
                  </div>

                </div>
              )}

              {!modalBoulonnageEnabled && (
                <div className="bg-slate-50 p-6 rounded-2xl text-center select-none border border-dashed border-slate-200">
                  <span className="text-2xl block mb-2">🛡️</span>
                  <p className="text-[11px] text-slate-500 font-bold uppercase tracking-wide">Aucun soutènement planifié</p>
                  <p className="text-[9.5px] text-slate-400 font-semibold mt-1">Le chantier sera exploité uniquement en forage et minage standard sans renforcement.</p>
                </div>
              )}
            </div>

            {/* Modal Actions Footer */}
            <div className="bg-slate-50 border-t border-slate-100 px-6 py-4 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setActiveBoulonnageModal(null)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={saveModalBoulonnage}
                className="px-5 py-2 bg-gradient-to-r from-amber-600 to-[#b8860b] text-white font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer shadow-md hover:shadow-lg active:translate-y-px"
              >
                Enregistrer & Planifier
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  );
};
