import React, { useState, useEffect, useMemo, useRef } from 'react';
import { advanceOf, allowedBars, annexTypesOf, ANNEX_TYPES, type ChantierSondage, chantierAdvanceTypes, chantierSection, defaultBar, parseBar, parseSection, readAnnexType, theoreticalExplosives, ALL_BARS, type AdvanceType, type BarType, type SectionM2 } from '../lib/operationTypes';
import { barLabelOf } from '../lib/yieldClassification';
import { 
  Check,
  Hammer,
  Save,
  RotateCcw,
  CheckCircle,
  Info,
  Wrench,
  Copy,
  Trash2,
  ClipboardList,
  AlertCircle,
  Tractor,
  Train,
  ShieldCheck,
  Lock,
  LockOpen,
  Clock,
  XCircle,
  Pencil,
  Zap,
  Archive,
  CalendarDays,
  Grid3X3,
  BookOpen,
  HardDrive,
  ScrollText,
  UserCheck,
  Bomb,
  Package,
  Waves,
  ArrowDownToLine,
  BarChart3,
  HelpCircle,
  Bolt,
  Printer
} from 'lucide-react';
import { collection, query, onSnapshot, setDoc, doc, getDocs, where, writeBatch, addDoc, getDoc, serverTimestamp } from 'firebase/firestore';
import { serverNow, serverIso } from '../lib/serverClock';
import { formatDateTimeFr } from '../lib/approvals';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useSite } from '../contexts/SiteContext';
import { getDocId, getDocSiteId } from '../lib/siteHelpers';
import { isSealedRegister } from '../lib/registerStatus';
import { plannedWagonsOfRow } from '../lib/daySummaries';
import { toFixedFr, fmtKg, fmtTovexKg } from '../lib/formatNumber';
import { getWagonsTargetForDate, normalizeWagonsHistory, retargetWagonsOnCopy, WagonsTargetEntry } from '../lib/wagonsTarget';
import { monthKeyForDate } from '../lib/closurePeriods';
import { productionDateForPlanningId } from '../lib/plannedMeterage';
import { format, addDays } from 'date-fns';
import { MatriculeAutocomplete, MobilisedMatriculesContext } from '../components/MatriculeAutocomplete';
import { PhotoBannerBg } from '../components/PhotoBanner';
import excellenceLogoImg from '../assets/images/excellence_logo.png';
import type { PlanningPrintData, PrintPoste } from '../lib/planningPrint';
import { ExcelExportButton } from '../components/ExcelExportButton';
const PlanningCahiersCalendar = React.lazy(() => import('../components/PlanningCahiersCalendar').then(m => ({ default: m.PlanningCahiersCalendar })));
import { AuditLogsDrawer, planAuditOp } from '../components/AuditLogsDrawer';
import { cleanForStore, diffPostes, summarizeChanges } from '../lib/changeTrace';
import { confirmDialog, infoDialog } from '../components/ConfirmHost';
import { notify } from '../components/ToastHost';
import { subscribeShared } from '../lib/sharedData';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { AnnexDetailCell } from '../components/planning/AnnexDetailCell';
import { annexDetailText, annexFieldsReset, annexPlanWarnings, normalizeAnnexPlanRow, tenth, whole } from '../lib/annexPlanRow';
import { sondageStatus } from '../lib/annexReport';
import { shiftDay } from '../lib/dateWindows';

const MONTHS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const monthLabelFr = (key: string): string => {
  const [y, m] = (key || '').split('-').map(Number);
  return y && m >= 1 && m <= 12 ? `${MONTHS_FR[m - 1]} ${y}` : key;
};

/** 'yyyy-MM-dd' → 'dd/MM/yyyy' (affichage uniquement ; la valeur stockée ne change jamais). */
const frDate = (d: string): string => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.substring(0, 10).split('-').reverse().join('/') : d || '');

/** Ligne de minage « sous-volée » (ancien format) : elle ne compte jamais dans les totaux ni les listes. */
// Numéro AFFICHÉ d'une ligne : sa position de haut en bas dans le tableau (secteur par secteur),
// et non son ordre de saisie dans la fiche. Sert à l'écran et dans les messages « ligne n ».
const DISPLAY_SECTOR_ORDER = ['Imiter 1', 'Imiter 2', 'Imiter Est', 'Autres / Non classés'];
const displayLineNumbers = (rows: any[]): Map<number, number> => {
  const out = new Map<number, number>();
  let n = 0;
  for (const sec of DISPLAY_SECTOR_ORDER) {
    (rows || []).forEach((r, i) => { if ((r?.sectorGroup || 'Autres / Non classés') === sec) out.set(i, ++n); });
  }
  // Une ligne d'un secteur inconnu garde un numéro (après les autres) plutôt que rien.
  (rows || []).forEach((_, i) => { if (!out.has(i)) out.set(i, ++n); });
  return out;
};

/** Heure toujours en 24 h (HH:MM), quelle que soit la langue du navigateur. */
const Time24Input: React.FC<{ value: string; onChange: (v: string) => void; label: string; onKeyDown?: React.KeyboardEventHandler<any> }> = ({ value, onChange, label, onKeyDown }) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(value || '') || [];
  const hh = String(Math.min(23, Number(m[1]) || 0)).padStart(2, '0');
  const mm = String(Math.min(59, Number(m[2]) || 0)).padStart(2, '0');
  const minutes = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));
  if (!minutes.includes(mm)) minutes.push(mm);
  minutes.sort();
  const cls = 'bg-transparent text-xs font-mono text-slate-800 font-bold outline-none cursor-pointer';
  return (
    <span className="inline-flex items-center gap-0.5" role="group" aria-label={label}>
      <select value={hh} onKeyDown={onKeyDown} onChange={e => onChange(`${e.target.value}:${mm}`)} className={cls} aria-label={`${label} : heures`}>
        {Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')).map(h => <option key={h} value={h}>{h}</option>)}
      </select>
      <span className="text-xs font-mono font-bold text-slate-500">h</span>
      <select value={mm} onKeyDown={onKeyDown} onChange={e => onChange(`${hh}:${e.target.value}`)} className={cls} aria-label={`${label} : minutes`}>
        {minutes.map(x => <option key={x} value={x}>{x}</option>)}
      </select>
    </span>
  );
};

/** Une ligne de Boulonnage compte (écran, contrôle, sauvegarde, écarts J-1) : un chantier ET une équipe
 *  (mineur ou aide), ou un nom de mineur avec des boulons prévus. Une seule définition partout. */
/** Une ligne de Maintenance compte : un mécanicien affecté OU un engin choisi (intervention à affecter). Partout pareil. */
const isFilledMaintenance = (r: any): boolean =>
  !!(r && ((r.agentMatricule || '').trim() || (r.engineId || '').trim() || (r.engineCode || '').trim()));

const isFilledBoulonnage = (r: any): boolean =>
  !!(r && r.chantierId && (r.minerMatricule?.trim() || r.assistantMatricule?.trim() || (Number(r.plannedBolts) > 0 && r.minerName?.trim())));

const isVoleeRow = (r: any): boolean => !!(r && typeof r.remarks === 'string' && r.remarks.includes('(Volée'));

/** Écritures groupées : tout ou rien tant que le lot reste sous la limite Firestore (500) ; découpé au-delà (cas théorique). */
type PlanOp =
  | { kind: 'set'; ref: any; data: any }
  | { kind: 'merge'; ref: any; data: any }
  | { kind: 'delete'; ref: any };
const commitPlanOps = async (ops: PlanOp[]) => {
  const CHUNK = 450;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = writeBatch(db);
    ops.slice(i, i + CHUNK).forEach(op => {
      if (op.kind === 'delete') batch.delete(op.ref);
      else if (op.kind === 'merge') batch.set(op.ref, op.data, { merge: true });
      else batch.set(op.ref, op.data);
    });
    await batch.commit();
  }
};

// Excel interface structures matching Production schema for full planning alignment
interface ExcelMinage {
  chantierId: string;
  chiefMatricule: string;
  chiefName: string;
  minerMatricule: string;
  minerName: string;
  assistantMatricule: string;
  assistantName: string;
  /** Section de la LIGNE (4, 9 ou 12 m²), préremplie par le chantier ; null = non saisie. */
  gallerySize: SectionM2 | null;
  /** Type d'avancement de la ligne (obligatoire pour enregistrer la fiche). */
  advanceType?: AdvanceType | '';
  plannedHoles: number;
  realHoles: number;
  emptyHoles?: number; // Trous forés mais non chargés
  realRounds: number;
  /** Volées prévues (anciennes fiches ; sinon 1 volée par poste). */
  plannedRounds?: number;
  barType?: BarType;
  meterage: number; // calculated target avancement
  anfo: number;
  tovex: number;
  amorces: number;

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
  volumeEstimated: number; // godets * capacité réelle du godet (1.7 m³ ST2D, 2.0 m³ ST2G)
  hoursWorked: number;

  // Custom UI grouping
  sectorGroup?: string;
}

interface ExcelBoulonnage {
  chantierId: string;
  minerMatricule: string;
  minerName: string;
  assistantMatricule: string;
  assistantName: string;
  /** Type de travail annexe : les 6 types officiels ou un type ajouté dans l'Administration. */
  type: string;
  plannedBolts: number;
  realBolts: number;
  hasGrillage: boolean;
  grillageQuantity: number;
  sectorGroup?: string;
  /** Sondage T28 : sondage du chantier et mètres prévus (facultatifs). */
  sondageId?: string | null;
  sondageName?: string | null;
  plannedMeters?: number | null;
  /** Trou d'ancrage : trous, barre (1,2 m par défaut), longueur (m). */
  anchorHoles?: number | null;
  anchorBar?: BarType | null;
  anchorLengthM?: number | null;
  /** Mise à disposition : objet et heures ; type ajouté : heures et remarque. */
  madObject?: string;
  hours?: number | null;
  annexRemark?: string;
  /** Relevage et rectification : pétards. */
  petards?: number | null;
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
  treuilliste1?: string;
  treuilliste2?: string;
  treuilliste3?: string;
  ouvriersCount?: number;
}

const POST_HOURS: Record<'Poste 1' | 'Poste 2' | 'Poste 3', { start: string; end: string; duration: number }> = {
  'Poste 1': { start: '07:00', end: '14:00', duration: 7 },
  'Poste 2': { start: '15:00', end: '22:00', duration: 7 },
  'Poste 3': { start: '23:00', end: '06:00', duration: 7 },
};

/**
 * Explosifs et trous PRÉVUS d'une ligne : théorique de l'Administration (type × section × barre) × volées.
 * Pas de théorique pour la combinaison (ou type / section / barre non saisis) → valeurs `null` : cellules vides,
 * jamais de zéro inventé.
 */
const computeExplosives = (
  advanceType: AdvanceType | '' | undefined,
  gallerySize: SectionM2 | null | undefined,
  plannedRounds: number,
  barType: BarType | undefined,
) => {
  const t = advanceType && gallerySize && barType ? theoreticalExplosives(advanceType, gallerySize, barType) : null;
  const rounds = plannedRounds || 0;
  if (!t) return { anfo: null as number | null, tovex: null as number | null, amorces: null as number | null, plannedHoles: null as number | null };
  return {
    anfo: Math.round(t.anfoKg * rounds * 100) / 100,
    tovex: Math.round(t.tovexKg * rounds * 100) / 100,
    amorces: Math.round(t.amorces * rounds),
    plannedHoles: t.trous * rounds,
  };
};

/** Métrage prévu d'une ligne : volées × avancée de SA barre (réglage de l'Administration). Barre inconnue → 0. */
const meterageOfPlanRow = (barType: BarType | undefined, rounds: number | undefined): number =>
  barType ? Math.round(advanceOf(barType) * (Number(rounds) || 1) * 1000) / 1000 : 0;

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
      amorces: 0,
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
      amorces: 0,
    };
  } else {
    if (!row.explosivesManualOverride) {
      const computed = computeExplosives(row.advanceType, parseSection(row.gallerySize), row.plannedRounds || 1, parseBar(row.barType) || undefined);
      return {
        ...row,
        plannedHoles: computed.plannedHoles,
        realHoles: computed.plannedHoles,
        anfo: computed.anfo,
        tovex: computed.tovex,
        amorces: computed.amorces,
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
const DEFAULT_BUCKET_CAPACITY = 1.7; // ST2D (5 engins sur 6) — même valeur par défaut que Production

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
      endTime: dEnd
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
    endTime: first.endTime || dEnd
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
  custom?: boolean; // ligne ajoutée manuellement : le rôle (Méca/Chaudr./Électr.) est alors choisissable
}

// Empreinte du contenu saisissable de la fiche : permet de savoir s'il existe de VRAIES
// modifications non enregistrées (évite l'avertissement injustifié à la fermeture de l'onglet).
const buildContentSignature = (
  minage: any, deblayage: any, boulonnage: any, extraction: any, maintenance: any,
  chiefs: any, boutefeus: any
): string => JSON.stringify({ minage, deblayage, boulonnage, extraction, maintenance, chiefs, boutefeus }, (k, v) => (k === '_rk' ? undefined : v)); // _rk (clé React interne) n'est jamais une modification

// Clé React stable par ligne (_rk) : survit aux éditions ({...row}) mais pas persistée (retirée à l'enregistrement).
// Sans elle, les <tr> étaient indexés par position : supprimer une ligne au milieu décalait l'état transitoire
// (menu matricule ouvert, texte non validé) sur la ligne voisine.
let __rowKeySeq = 0;
const nextRowKey = () => `rk_${(++__rowKeySeq).toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
const tagRowKey = (row: any) => (row && row._rk ? row : { ...row, _rk: nextRowKey() });
// Pose une clé sur toutes les lignes d'un objet { 'Poste 1': [...], ... } (duplication, ancien brouillon).
const tagRowsByPost = (obj: any) => Object.fromEntries(Object.entries(obj || {}).map(([k, v]) => [k, Array.isArray(v) ? v.map(tagRowKey) : v])) as any;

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
      // Ancienne ligne sans type d'avancement : le chantier n'en a qu'un → on le reprend (sinon il reste à choisir).
      let withType = row;
      if (type === 'minage' && !row.advanceType && row.chantierId) {
        const ch = chantiersList.find(c => c.id === row.chantierId);
        const types = ch ? chantierAdvanceTypes(ch) : [];
        if (types.length === 1) withType = { ...row, advanceType: types[0] };
      }
      finalSectorRows.push({ ...withType, sectorGroup: sec });
      const idx = unassignedLoaded.indexOf(row);
      if (idx !== -1) unassignedLoaded.splice(idx, 1);
    });

    // If no rows were loaded/planned for this sector, provide exactly 1 clean line ready for assignment
    if (finalSectorRows.length === 0) {
      if (type === 'minage') {
        // Ligne vide : type, section et barre seront remplis au choix du chantier
        finalSectorRows.push({
          chantierId: '', chiefMatricule: '', chiefName: '', minerMatricule: '', minerName: '',
          assistantMatricule: '', assistantName: '', gallerySize: null, advanceType: '', plannedHoles: 0, realHoles: 0,
          realRounds: 1, barType: '1.8m', meterage: 0, anfo: 0, tovex: 0, amorces: 0,
          sectorGroup: sec, explosivesManualOverride: false
        });
      } else if (type === 'deblayage') {
        finalSectorRows.push({
          chantierId: '', driverMatricule: '', driverName: '', engineId: '', engineCode: '',
          godets: 0, volumeEstimated: 0, hoursWorked: POST_HOURS[post].duration,
          sectorGroup: sec
        });
      } else {
        finalSectorRows.push({
          chantierId: '', minerMatricule: '', minerName: '', assistantMatricule: '', assistantName: '',
          type: 'Boulonnage', plannedBolts: 20, realBolts: 0, hasGrillage: false, grillageQuantity: 0,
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
    return result.map(row => tagRowKey(recalculateExplosivesIfNeeded(row, platformSettings)));
  }
  if (type === 'boulonnage') {
    // Type officiel (« Soutenement » → « Soutènement ») ; un type ajouté dans l'Administration est gardé tel quel.
    return result.map(row => tagRowKey(normalizeAnnexPlanRow(row, [...ANNEX_TYPES, String(row.type || '')])));
  }
  return result.map(tagRowKey);
};

export const Planning: React.FC = () => {
  const { user, profile } = useAuth();
  const { activeSiteId } = useSite();

  // App views: 'sheet' (Excel Mode) or 'history' (Consolidated lists)
  const [viewMode, setViewMode] = useState<'sheet' | 'history'>('sheet');
  // Bandeau « agent affecté plusieurs fois » : replié par défaut (c'est souvent normal : chantiers voisins).
  const [showDuplicateDetails, setShowDuplicateDetails] = useState(false);
  const [activeSheetTab, setActiveSheetTab] = useState<'minage' | 'deblayage' | 'extraction' | 'maintenance' | 'boulonnage'>('minage');
  // Types de travaux annexes : 6 types officiels + types ajoutés dans l'Administration (settings/platform.annexTypes)
  const { settings: rawPlatformSettings } = usePlatformSettings();
  const annexTypeList = useMemo(() => annexTypesOf(rawPlatformSettings), [rawPlatformSettings]);
  // Registres scellés : statut (en cours / terminé) des sondages T28, lus seulement quand l'onglet Travaux annexes est ouvert
  const [sealedRegsForSondage, setSealedRegsForSondage] = useState<any[] | null>(null);
  useEffect(() => {
    if (activeSheetTab !== 'boulonnage') return;
    const unsub = subscribeShared('production', {}, (docs) => setSealedRegsForSondage((docs as any[]).filter(isSealedRegister)),
      (err) => console.warn('Lecture des registres (statut des sondages) impossible :', err));
    return () => unsub();
  }, [activeSheetTab]);
  const sondageStatusOf = (sd: ChantierSondage): 'en_cours' | 'termine' | null =>
    sealedRegsForSondage ? sondageStatus(sd, sealedRegsForSondage) : null;

  // Core planning filters: default date is today
  // « Aujourd'hui » = date du SERVEUR, jamais celle du PC.
  const [selectedDate, setSelectedDate] = useState(() => format(new Date(serverNow()), 'yyyy-MM-dd'));

  // Clôtures mensuelles (temps réel). Règle B : le verrou dépend du mois auquel APPARTIENT le jour de production,
  // pas du mois calendaire. Une fiche enregistrée à la date S prépare le registre du jour S+1 : c'est le mois de S+1 qui décide.
  const [closuresMap, setClosuresMap] = useState<Record<string, any>>({});
  const planningProductionDate = useMemo(() => productionDateForPlanningId(selectedDate), [selectedDate]);
  const planningMonthKey = useMemo(() => monthKeyForDate(planningProductionDate, closuresMap), [planningProductionDate, closuresMap]);
  const monthClosureEntry = closuresMap[planningMonthKey];
  const isMonthClosedForPlanning = !!monthClosureEntry;
  const monthClosureInfo = monthClosureEntry
    ? { closedBy: monthClosureEntry.closedBy || 'Administrateur', closedAt: monthClosureEntry.closedAt || '' }
    : null;

  // Local autosave states
  const [lastAutosaveTime, setLastAutosaveTime] = useState<Date | null>(null);
  const [draftAvailable, setDraftAvailable] = useState<{ savedAt: string; data: any } | null>(null);
  // Bannière « brouillon local » affichée : l'auto-sauvegarde ne doit JAMAIS effacer ce brouillon avant la décision (Restaurer / Ignorer)
  const draftPendingRef = useRef(false);
  draftPendingRef.current = !!draftAvailable;
  // Empreinte du contenu tel qu'il est ENREGISTRÉ (mise à jour après chargement et après gravure)
  const savedContentRef = useRef<string>('');

  // Reference tables from Firebase
  const [planningsHistory, setPlanningsHistory] = useState<any[]>([]);
  // Profondeur de l'historique chargé : 180 jours, puis +365 jours à chaque clic ; 'all' = tout l'historique.
  const [historyDaysBack, setHistoryDaysBack] = useState<number | 'all'>(180);
  // Rapidité : les cahiers (180 jours de fiches + registres) ne se chargent qu'à la première ouverture de « Cahiers ».
  const [historyWanted, setHistoryWanted] = useState(false);
  useEffect(() => { if (viewMode === 'history') setHistoryWanted(true); }, [viewMode]);
  const historyFrom = useMemo(
    () => (historyDaysBack === 'all' ? undefined : shiftDay(format(new Date(serverNow()), 'yyyy-MM-dd'), -historyDaysBack)),
    [historyDaysBack]
  );
  const [deletedLogs, setDeletedLogs] = useState<any[]>([]);
  const [activeHistoryTab, setActiveHistoryTab] = useState<'books' | 'deletions'>('books');
  const [recordToDelete, setRecordToDelete] = useState<any | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const safeAlert = (
    message: string,
    title: string = 'Planification SMI',
    type: 'error' | 'info' | 'success' = 'info'
  ) => {
    void infoDialog({ title, message, tone: type === 'error' ? 'danger' : type === 'success' ? 'success' : 'info' });
  };

  const safeConfirm = (
    message: string,
    onConfirm: () => void,
    onCancel?: () => void
  ) => {
    void confirmDialog({ title: 'Confirmation SMI', message, tone: /supprim|effac|écras|annul|descell|rouvr|réouv|définitiv|irréversible/i.test(message) ? 'danger' : 'primary' })
      .then((ok) => { if (ok) onConfirm(); else onCancel?.(); });
  };

  const [chantiers, setChantiers] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  /** Premières réponses reçues pour chaque liste / réglage (la grille attend qu'elles soient toutes là). */
  const [catalogsLoaded, setCatalogsLoaded] = useState({ chantiers: false, rh: false, settings: false, opSettings: false });
  const markLoaded = (k: 'chantiers' | 'rh' | 'settings' | 'opSettings') => setCatalogsLoaded(prev => prev[k] ? prev : { ...prev, [k]: true });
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

  // Live catalogs mirror: loadPlanningWorkbook reads chantiers/platformSettings through this ref
  // so real-time updates to those collections never re-trigger a reload that would overwrite
  // the planning being typed. The reload only runs on explicit date/post changes (see effect below).
  const catalogsRef = useRef({ chantiers, platformSettings });
  useEffect(() => {
    catalogsRef.current = { chantiers, platformSettings };
  }, [chantiers, platformSettings]);
  const workbookInitialized = useRef(false);

  // Live snapshot of everything the autosave needs, so the 30s interval can be created once and
  // still read the current content (instead of being torn down and recreated on every keystroke,
  // which reset the 30s timer and meant continuous typing never triggered an autosave).
  const autosaveDataRef = useRef<any>(null);

  const [loading, setLoading] = useState(false);
  // Échec de chargement de la fiche : la grille est masquée (on n'affiche jamais les données d'une autre date) et l'enregistrement est refusé.
  const [loadError, setLoadError] = useState('');
  // Numéro du dernier chargement lancé : une réponse tardive d'une date précédente ne doit JAMAIS écraser la grille.
  const loadSeqRef = useRef(0);
  // Empreinte « dernière modification » de la fiche telle qu'ouverte : détecte qu'un collègue l'a modifiée entre-temps.
  const loadedModRef = useRef<string>('');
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
  // Heure exacte du serveur (jamais l'horloge du PC) pour le verrouillage à 24 h et la fenêtre de déverrouillage.
  const [currentTime, setCurrentTime] = useState(() => serverNow());

  // L'heure ne sert qu'au verrou de 24 h (fiche validée) et au compte à rebours d'un déverrouillage approuvé.
  // Rapidité : sans l'un ni l'autre, on ne redessine plus toute la page toutes les 10 s.
  const clockNeededRef = useRef(false);
  useEffect(() => {
    const timer = setInterval(() => {
      if (clockNeededRef.current) setCurrentTime(serverNow());
    }, 10000); // toutes les 10 s : compte à rebours exact à la minute
    return () => clearInterval(timer);
  }, []);

  // Écoute temps réel des clôtures (une seule souscription ; le verrou est dérivé de la date sélectionnée)
  useEffect(() => {
    const unsubClosure = onSnapshot(doc(db, 'settings', 'closures'), (docSnap) => {
      setClosuresMap(docSnap.exists() ? (docSnap.data() || {}) : {});
    }, (err) => {
      console.warn("Error reading closures settings for planning:", err);
    });
    return () => unsubClosure();
  }, []);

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

  // Keep the autosave snapshot in sync with the current content (cheap, runs on each change).
  useEffect(() => {
    autosaveDataRef.current = {
      date: selectedDate,
      minageRowsByPost,
      deblayageRowsByPost,
      boulonnageRowsByPost,
      extractionRowsByPost,
      maintenanceRowsByPost,
      sectorChiefs,
      sectorBoutefeus,
      yesterdayDateStr,        // date source de « Dupliquer J-1 » (libellés de l'analyse des écarts)
      duplicatedFromDayData,   // le modèle « Dupliquer J-1 » voyage avec le brouillon (suivi des écarts conservé)
    };
  }, [
    duplicatedFromDayData,
    yesterdayDateStr,
    selectedDate,
    minageRowsByPost,
    deblayageRowsByPost,
    boulonnageRowsByPost,
    extractionRowsByPost,
    maintenanceRowsByPost,
    sectorChiefs,
    sectorBoutefeus,
  ]);

  // Autosave Draft silently every 30 seconds in localStorage (only if content changed).
  // The interval is created once per month-closed state, so the 30s cadence runs for real even
  // while the user keeps typing; it reads the latest content from autosaveDataRef.
  useEffect(() => {
    if (isMonthClosedForPlanning) return;

    const autosaveInterval = setInterval(() => {
      try {
        const snap = autosaveDataRef.current;
        if (!snap) return;
        const currentSignature = buildContentSignature(
          snap.minageRowsByPost, snap.deblayageRowsByPost, snap.boulonnageRowsByPost,
          snap.extractionRowsByPost, snap.maintenanceRowsByPost,
          snap.sectorChiefs, snap.sectorBoutefeus
        );
        // Nothing changed since the last save: clear any stale draft, don't flag unsaved work.
        if (currentSignature === savedContentRef.current) {
          if (!draftPendingRef.current) { try { localStorage.removeItem(`planning_draft_${snap.date}`); } catch (e) {} }
          return;
        }
        localStorage.setItem(`planning_draft_${snap.date}`, JSON.stringify({ ...snap, savedAt: serverIso() }));
        setLastAutosaveTime(new Date(serverNow()));
      } catch (err) {
        console.warn("Autosave failed:", err);
      }
    }, 30000); // 30 seconds

    return () => clearInterval(autosaveInterval);
  }, [isMonthClosedForPlanning]);

  const hasUnsavedChangesRef = useRef<() => boolean>(() => false);
  // Prevent closing the tab with unsaved modifications
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      // la grille actuelle diffère de ce qui est gravé (même si la sauvegarde automatique de 30 s n'est pas encore passée)
      if (hasUnsavedChangesRef.current()) {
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

  const getDefaultExtractionRows = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', forDate: string = selectedDate): ExcelExtraction[] => {
    const defaults = POST_HOURS[post];
    return [
      {
        chantierName: 'Extraction Bure N340 Imiter Est',
        treuilliste: '',
        equipier1: '',
        equipier2: '',
        equipier3: '',
        equipier4: '',
        wagonsTarget: getWagonsTargetForDate(platformSettings, forDate),
        wagonsActual: 0,
        sterileBureImiterEst: 0,
        startTime: defaults.start,
        endTime: defaults.end
      }
    ];
  };

  // Registre des cahiers + jours scellés : fenêtre de dates (lib/sharedData.ts). Par défaut les 180 derniers jours ;
  // le bouton « Charger les cahiers plus anciens » l'élargit. Les deux listes partagent la même borne : toute fiche
  // affichée a donc son registre scellé connu (la garde de suppression reste exacte).
  useEffect(() => {
    if (!historyWanted) return;
    const mySite = activeSiteId || 'SMI';
    // 1. Load consolidated planning record history
    const unsubHist = subscribeShared('daily_planning_sheets', { from: historyFrom }, (docs) => {
      const historyList: any[] = [];
      docs.forEach(dData => {
        const dDoc = { id: dData.id as string };
        const date = dData.date || dDoc.id;
        // Seules les fiches du site actif : sinon « Ouvrir » / « Supprimer » agiraient sur la fiche d'un autre site.
        if (getDocSiteId(dDoc.id, date) !== mySite) return;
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
              // extraction réelle = un treuilliste OU au moins un équipier ; le chantierName est toujours
              // rempli par sanitizeExtractionRows, donc il ne peut pas servir de critère « ligne remplie »
              const activeExtraction = pVal.extraction.filter((r: any) => {
                // lignes sauvegardées : equipier1..4 (pas un tableau equipiers)
                const nbEq = [r.equipier1, r.equipier2, r.equipier3, r.equipier4].filter((e: any) => String(e || '').trim()).length;
                return String(r.treuilliste || '').trim() || nbEq > 0;
              });
              consolidatedExtraction.push(...activeExtraction);
            }
            if (pVal.maintenance) {
              // même règle que la validation : un engin seul (sans mécanicien) compte comme intervention
              const activeMaintenance = pVal.maintenance.filter((r: any) => isFilledMaintenance(r));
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
    }, (err) => {
      console.warn("Lecture de l'historique des fiches impossible:", err.message);
    });

    // 6. Jours dont le registre de production est RÉELLEMENT scellé (un simple modèle exporté du planning ne compte pas)
    const unsubProd = subscribeShared('production', { from: historyFrom }, (docs) => {
      const dates = new Set<string>();
      docs.forEach(dData => {
        const date = dData.date || dData.id;
        if (getDocSiteId(dData.id, date) !== mySite) return;
        if (!isSealedRegister(dData)) return;
        dates.add(date);
      });
      setProductionDates(dates);
    }, (err) => {
      console.warn("Permission warning or error reading production sub:", err.message);
    });

    return () => { unsubHist(); unsubProd(); };
  }, [activeSiteId, historyFrom, historyWanted]);

  // Load baseline master configuration lists & historical saved sheets from Firestore
  useEffect(() => {
    // 2. Open mining work sites (scoped to the active site, comme le reste de la page)
    const qChan = query(collection(db, 'chantiers'), where('status', '==', 'ouvert'), where('siteId', '==', activeSiteId));
    const unsubChan = onSnapshot(qChan, (snapshot) => {
      setChantiers(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      markLoaded('chantiers');
    }, (err) => {
      console.warn("Lecture des chantiers impossible:", err.message);
      markLoaded('chantiers');
    });

    // 3. Personnel records
    const unsubRH = subscribeShared('personnel', {}, (docs) => {
      setEmployees(docs);
      markLoaded('rh');
    }, (err) => {
      console.warn("Lecture du personnel impossible:", err.message);
      markLoaded('rh');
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
      markLoaded('settings');
    }, (err) => {
      console.warn("Permission logs on Snapshot setting platform:", err.message);
      markLoaded('settings');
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
      markLoaded('opSettings');
    }, (err) => {
      console.warn("Permission logs on Snapshot platform_settings config:", err.message);
      markLoaded('opSettings');
    });

    return () => { unsubChan(); unsubRH(); unsubSettings(); unsubOpSettings(); };
  }, [activeSiteId]);

  // Synchronize Deletion Logs Tracker ONLY when user profile is loaded
  useEffect(() => {
    if (!profile) return;

    const allowedRoles = ['admin', 'direction', 'responsible', 'secretary'];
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

  // Reload the grid on an explicit date change (a user action), and once at startup as soon
  // as the catalogs have arrived (so the first build isn't done with empty catalogs).
  // chantiers/platformSettings are intentionally kept out of the reload trigger: they update in
  // real time from elsewhere in the app, and reloading on those updates silently overwrote the
  // planning being typed. loadPlanningWorkbook reads their latest values through catalogsRef.
  // `lastLoadedKey` guards against loading the same date twice (mount + catalogs-ready).
  const lastLoadedKey = useRef<string>('');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const key = selectedDate;
    // Toutes les listes et les réglages (objectif wagons, godets, avancement 1,7 / 2,3 m) sont arrivés — même si
    // aucun chantier n'est ouvert : la grille n'est jamais construite avec des valeurs de secours.
    const catalogsReady = catalogsLoaded.chantiers && catalogsLoaded.rh && catalogsLoaded.settings && catalogsLoaded.opSettings;

    // Before the first successful build, wait for catalogs so the grid isn't built empty.
    if (!workbookInitialized.current && !catalogsReady) return;

    const dateChanged = key !== lastLoadedKey.current;
    const isInitialBuild = !workbookInitialized.current;

    // Reload on an explicit date change, or do the one-time initial build.
    if (dateChanged || isInitialBuild) {
      if (dateChanged) {
        setDuplicatedFromDayData(null);
        setIsEcartAccepted(false);
      }
      lastLoadedKey.current = key;
      workbookInitialized.current = true;
      loadPlanningWorkbook();
    }
  }, [selectedDate, chantiers, platformSettings, catalogsLoaded]);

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
    const seq = ++loadSeqRef.current;
    const dateAtCall = selectedDate;
    setLoading(true);
    setLoadError('');
    // Read catalogs from the live mirror so a real-time catalog update never forces a reload.
    const { chantiers, platformSettings } = catalogsRef.current;
    try {
      const docRef = doc(db, 'daily_planning_sheets', getDocId(activeSiteId, dateAtCall));
      const docSnap = await getDoc(docRef);
      // Une autre date a été ouverte pendant l'attente : cette réponse est périmée, on l'abandonne.
      if (seq !== loadSeqRef.current) return;

      // Check for newer local draft
      let firestoreSavedAt = 0;
      loadedModRef.current = docSnap.exists() ? String(docSnap.data().lastModifiedAt || docSnap.data().timestamp || '') : '';
      if (docSnap.exists()) {
        const docData = docSnap.data();
        const lastMod = docData.lastModifiedAt || docData.savedAt || docData.timestamp;
        if (lastMod) {
          firestoreSavedAt = new Date(lastMod).getTime();
        }
      }

      const draftKey = `planning_draft_${dateAtCall}`;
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
          const minageRowsRaw = (pData?.minage || []).map((row: any) =>
            row && row.amorces === undefined && row.ammorces !== undefined
              ? { ...row, amorces: row.ammorces }
              : row
          );
          loadedMinageByPost[p] = ensureMinimumRows(minageRowsRaw, 'minage', p, chantiers, platformSettings);
          loadedDeblayageByPost[p] = ensureMinimumRows(pData?.deblayage || [], 'deblayage', p, chantiers, platformSettings);
          loadedBoulonnageByPost[p] = ensureMinimumRows(pData?.boulonnage || [], 'boulonnage', p, chantiers, platformSettings);
          loadedExtractionByPost[p] = sanitizeExtractionRows(pData?.extraction, currentDefaults, getWagonsTargetForDate(platformSettings, dateAtCall));
          loadedMaintenanceByPost[p] = pData?.maintenance || [];
          if (loadedMaintenanceByPost[p].length === 0) {
            loadedMaintenanceByPost[p] = getDefaultMaintenanceRows(p);
          }
        });

        savedContentRef.current = buildContentSignature(
          loadedMinageByPost, loadedDeblayageByPost, loadedBoulonnageByPost,
          loadedExtractionByPost, loadedMaintenanceByPost,
          finalSectorChiefs, finalSectorBoutefeus
        );

        setMinageRowsByPost(loadedMinageByPost);
        setDeblayageRowsByPost(loadedDeblayageByPost);
        setBoulonnageRowsByPost(loadedBoulonnageByPost);
        setExtractionRowsByPost(loadedExtractionByPost);
        (['Poste 1','Poste 2','Poste 3'] as const).forEach(pp => { loadedMaintenanceByPost[pp] = (loadedMaintenanceByPost[pp] || []).map(tagRowKey); });
        setMaintenanceRowsByPost(loadedMaintenanceByPost);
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
        loadedExtractionByPost[p] = getDefaultExtractionRows(p, dateAtCall);
        loadedMaintenanceByPost[p] = getDefaultMaintenanceRows(p);
      });

      savedContentRef.current = buildContentSignature(
        loadedMinageByPost, loadedDeblayageByPost, loadedBoulonnageByPost,
        loadedExtractionByPost, loadedMaintenanceByPost,
        finalSectorChiefs, finalSectorBoutefeus
      );

      setMinageRowsByPost(loadedMinageByPost);
      setDeblayageRowsByPost(loadedDeblayageByPost);
      setBoulonnageRowsByPost(loadedBoulonnageByPost);
      setExtractionRowsByPost(loadedExtractionByPost);
      (['Poste 1','Poste 2','Poste 3'] as const).forEach(pp => { loadedMaintenanceByPost[pp] = (loadedMaintenanceByPost[pp] || []).map(tagRowKey); });
      setMaintenanceRowsByPost(loadedMaintenanceByPost);
      setSignatureInfo(null);
      setValidationInfo(null);
      setIsPlanningSavedInDb(false);
    } catch (err) {
      console.error("Erreur de chargement du classeur : ", err);
      if (seq === loadSeqRef.current) {
        setLoadError(`Impossible de charger la fiche du ${frDate(dateAtCall)}. Vérifiez la connexion puis réessayez : rien n'a été modifié ni enregistré.`);
      }
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  };

  // Vrai quand la grille affichée diffère de ce qui est enregistré (vraies modifications non gravées).
  const hasUnsavedChanges = (): boolean => {
    // Pendant un chargement (ou après un échec) la grille n'est pas affichée : il n'y a rien à perdre.
    if (!workbookInitialized.current || loading || loadError) return false;
    const cur = buildContentSignature(
      minageRowsByPost, deblayageRowsByPost, boulonnageRowsByPost,
      extractionRowsByPost, maintenanceRowsByPost,
      sectorChiefs, sectorBoutefeus
    );
    return cur !== savedContentRef.current;
  };
  hasUnsavedChangesRef.current = hasUnsavedChanges;

  // Changer de date abandonne les saisies non gravées : on demande confirmation (sauf fiche verrouillée, où rien ne peut être saisi).
  const requestDateChange = (newDate: string, then?: () => void) => {
    if (!newDate) return;
    if (newDate === selectedDate) { then?.(); return; }
    const apply = () => { setSelectedDate(newDate); then?.(); };
    if (hasUnsavedChanges() && !isMonthClosedForPlanning && !isLockedByNiveau2) {
      safeConfirm(
        `Des modifications de la fiche du ${frDate(selectedDate)} ne sont pas encore gravées. Changer de date les abandonne.\n\nContinuer ?`,
        apply
      );
    } else {
      apply();
    }
  };

  const requestReload = () => {
    if (hasUnsavedChanges() && !isMonthClosedForPlanning && !isLockedByNiveau2) {
      safeConfirm(
        'Recharger efface les modifications non gravées de cette fiche et reprend la version enregistrée.\n\nContinuer ?',
        () => { loadPlanningWorkbook(); }
      );
    } else {
      loadPlanningWorkbook();
    }
  };

  const restoreLocalDraft = () => {
    if (!draftAvailable) return;
    const { data } = draftAvailable;
    try {
      if (data.minageRowsByPost) setMinageRowsByPost(tagRowsByPost(data.minageRowsByPost));
      if (data.deblayageRowsByPost) setDeblayageRowsByPost(tagRowsByPost(data.deblayageRowsByPost));
      if (data.boulonnageRowsByPost) setBoulonnageRowsByPost(tagRowsByPost(data.boulonnageRowsByPost));
      if (data.extractionRowsByPost) setExtractionRowsByPost(data.extractionRowsByPost);
      if (data.maintenanceRowsByPost) setMaintenanceRowsByPost(tagRowsByPost(data.maintenanceRowsByPost));
      if (data.sectorChiefs) setSectorChiefs(data.sectorChiefs);
      if (data.sectorBoutefeus) setSectorBoutefeus(data.sectorBoutefeus);
      if (data.duplicatedFromDayData) {
        setDuplicatedFromDayData(data.duplicatedFromDayData);
        // date source J-1 : celle du brouillon, sinon la veille de la fiche courante
        setYesterdayDateStr(data.yesterdayDateStr || format(addDays(new Date(`${selectedDate}T00:00:00`), -1), 'yyyy-MM-dd'));
      }

      setLastAutosaveTime(new Date(data.savedAt));
      setDraftAvailable(null);
      safeAlert("Le brouillon local a été restauré. N'oubliez pas de cliquer sur « Graver » pour l'enregistrer durablement.", "Planification SMI", "success");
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
    if (!emp) return '';
    // Pas de « (undefined) » quand la fiche personnel n'a pas de fonction renseignée
    return emp.fonction ? `${emp.nom} ${emp.prenom} (${emp.fonction})` : `${emp.nom} ${emp.prenom}`;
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
    const res: Record<string, { anfo: number; tovex: number; amorces: number; chantiers: number; meters: number }> = {};
    for (const p of posts) {
      const rows = minageRowsByPost[p] || [];
      // Lignes « principales » avec un chantier (une sous-volée n'est pas un chantier de plus)
      const main = rows.filter(r => !isVoleeRow(r) && !!r.chantierId);
      res[p] = {
        chantiers: new Set(main.map(r => r.chantierId)).size,
        meters: main.reduce((sum, r) => sum + (Number(r.meterage) || 0), 0),
        anfo: rows.reduce((sum, r) => sum + (Number(r.anfo) || 0), 0),
        tovex: rows.reduce((sum, r) => sum + (Number(r.tovex) || 0), 0),
        amorces: rows.reduce((sum, r) => sum + (Number(r.amorces) || 0), 0),
      };
    }
    return res;
  }, [minageRowsByPost]);

  // ── Fiche A4 (PDF) des 3 postes : même charte que l'export Excel ─────────────────────────────
  const [generatingPrint, setGeneratingPrint] = useState(false);
  const printName = (matricule?: string, fallback?: string): string => {
    const m = String(matricule || '').trim().toUpperCase();
    if (!m) return (fallback || '').trim();
    const emp = employees.find((e: any) => String(e.matricule || '').trim().toUpperCase() === m);
    return emp ? `${emp.nom || ''} ${emp.prenom || ''}`.trim() || m : ((fallback || '').trim() || m);
  };
  const printChantier = (id?: string): string => {
    if (!id) return '—';
    if (id.startsWith('stock_')) return `Stock : ${id.replace('stock_', '')}`;
    if (id === 'goulotte_BURE') return 'Remplissage de la goulotte';   // mêmes libellés qu'à l'écran et dans Excel
    if (id === 'fosse_BURE') return 'Déblayage de la fosse';
    return chantiersById.get(id)?.name || id;
  };
  const buildPrintData = (): PlanningPrintData => {
    const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
    const hours: Record<string, string> = { 'Poste 1': '07h00 – 14h00', 'Poste 2': '15h00 – 22h00', 'Poste 3': '23h00 – 06h00' };
    const sectors = ['Imiter 1', 'Imiter 2', 'Imiter Est'] as const;
    const defaultWagons = getWagonsTargetForDate(platformSettings, selectedDate);
    const postes: PrintPoste[] = posts.map(p => {
      const minRows = (minageRowsByPost[p] || []).filter((r: any) => r.chantierId?.trim() || r.minerMatricule?.trim() || r.assistantMatricule?.trim());
      const minOrder = displayLineNumbers(minRows);
      const minSorted = minRows.map((r, i) => ({ r, i })).sort((a, b) => (minOrder.get(a.i) || 0) - (minOrder.get(b.i) || 0)).map(x => x.r);
      const debRows = (deblayageRowsByPost[p] || []).filter((r: any) => r.chantierId?.trim() || r.driverMatricule?.trim() || r.engineId?.trim());
      const boulRows = (boulonnageRowsByPost[p] || []).filter((r: any) => r.chantierId?.trim() || r.minerMatricule?.trim() || r.assistantMatricule?.trim());
      const extRows = (extractionRowsByPost[p] || []).filter((r: any) => [r.treuilliste, r.equipier1, r.equipier2, r.equipier3, r.equipier4].some(x => String(x || '').trim()));
      const mntRows = (maintenanceRowsByPost[p] || []).filter((r: any) => r.agentMatricule?.trim() || r.engineId?.trim() || r.engineCode?.trim());
      const usedSectors = new Set(minRows.map((r: any) => r.sectorGroup));
      return {
        label: p,
        hours: hours[p],
        chefLabel: p === 'Poste 1' ? 'responsable de secteur' : 'chef de poste',
        chefs: sectors
          .map(sec => ({ sec, chef: (sectorChiefs as any)?.[p]?.[sec] || '', bf: (sectorBoutefeus as any)?.[p]?.[sec] || '' }))
          .filter(x => x.chef || x.bf || usedSectors.has(x.sec))
          .map(x => ({ sector: x.sec, chef: printName(x.chef), boutefeu: printName(x.bf) })),
        minage: minSorted.map((r: any) => ({
          sector: r.sectorGroup || '—',
          chantier: printChantier(r.chantierId),
          miner: printName(r.minerMatricule, r.minerName),
          aide: printName(r.assistantMatricule, r.assistantName),
          gabarit: r.gallerySize ? `${r.gallerySize} m²` : '—',
          barre: r.barType ? barLabelOf(r.barType) : '—',
          advanceType: r.advanceType || '—',
          volees: Number(r.plannedRounds ?? r.realRounds ?? 0) || 0,
          metres: Number(r.meterage) || 0,
          anfo: Number(r.anfo) || 0,
          tovex: Number(r.tovex) || 0,
          amorces: Number(r.amorces) || 0,
        })),
        deblayage: debRows.map((r: any) => ({
          sector: r.sectorGroup || '—',
          chantier: printChantier(r.chantierId),
          conducteur: printName(r.driverMatricule, r.driverName),
          engin: r.engineCode || r.engineId || '—',
          godets: Number(r.godets) || 0,
          volume: Number(r.volumeEstimated) || 0,
          heures: Number(r.hoursWorked) || 0,
        })),
        boulonnage: boulRows.map((r: any) => ({
          sector: r.sectorGroup || '—',
          chantier: printChantier(r.chantierId),
          miner: printName(r.minerMatricule, r.minerName),
          aide: printName(r.assistantMatricule, r.assistantName),
          type: readAnnexType(r, [...ANNEX_TYPES, String(r.type || '')]),
          detail: annexDetailText(r),
        })),
        extraction: extRows.map((r: any) => ({
          treuilliste: printName(r.treuilliste),
          equipiers: [r.equipier1, r.equipier2, r.equipier3, r.equipier4].filter(x => String(x || '').trim()).map((x: string) => printName(x)),
          wagons: r.wagonsTarget !== undefined && r.wagonsTarget !== null ? (Number(r.wagonsTarget) || 0) : defaultWagons,
          horaire: `${(r.startTime || POST_HOURS[p].start).replace(':', 'h')} – ${(r.endTime || POST_HOURS[p].end).replace(':', 'h')}`,
        })),
        maintenance: mntRows.map((r: any) => ({
          role: r.roleLabel || '—',
          agent: printName(r.agentMatricule, r.agentName),
          engin: r.engineCode || r.engineId || '—',
          heures: Number(r.hoursSpent) || 0,
          operations: r.workDescription || '',
        })),
      };
    });
    return {
      planDate: selectedDate,
      registreDate: planningProductionDate,
      statut: validationInfo?.status === 'valide' ? 'Validée' : isPlanningSavedInDb ? 'Gravée' : 'Brouillon (non gravée)',
      postes,
    };
  };
  const generatePrintSheet = async () => {
    setGeneratingPrint(true);
    const win = window.open('', '_blank');
    if (!win) { setGeneratingPrint(false); notify({ type: 'error', title: 'Fiche A4', message: "Le navigateur a bloqué la fenêtre du PDF : autorisez les fenêtres pour cette page." }); return; }
    try {
      const [{ default: libSrc }, { buildPlanningPrintHtml }] = await Promise.all([
        import('html2pdf.js/dist/html2pdf.bundle.min.js?raw'),
        import('../lib/planningPrint'),
      ]);
      win.document.open();
      win.document.write(buildPlanningPrintHtml(buildPrintData(), {
        libSrc,
        logoUrl: new URL(excellenceLogoImg, window.location.href).href,
        generatedAt: format(serverNow(), 'dd/MM/yyyy HH:mm'),
      }));
      win.document.close();
    } catch {
      win.close();
      notify({ type: 'error', title: 'Fiche A4', message: "La fiche PDF n'a pas pu être préparée. Réessayez." });
    } finally {
      setGeneratingPrint(false);
    }
  };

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
    // Tab / Maj+Tab : déplacement natif du navigateur (comme dans le Registre). L'ancien code les enfermait
    // dans le <tbody> courant : impossible de sortir vers les boutons ou le poste suivant.
    if (isTab) return;

    // En-tête de secteur (Chef / Boutefeu) : une grande cellule (colSpan) → Entrée et flèches passent d'un champ à l'autre
    {
      const hdrInput = e.target as HTMLElement;
      const hdrTd = hdrInput?.closest?.('td') as HTMLTableCellElement | null;
      if (hdrTd && hdrTd.colSpan > 1 && !(hdrInput instanceof HTMLTextAreaElement)) {
        const fields = Array.from(hdrTd.querySelectorAll('input:not([disabled]), select:not([disabled])')) as HTMLElement[];
        const at = fields.indexOf(hdrInput);
        if (at !== -1) {
          const forward = isEnter || isArrowDown || isArrowRight;
          if ((isArrowLeft || isArrowRight) && hdrInput instanceof HTMLInputElement && hdrInput.value &&
              hdrInput.selectionStart !== (isArrowRight ? hdrInput.value.length : 0)) return;
          const nxt = fields[at + (forward ? 1 : -1)];
          if (nxt) {
            e.preventDefault();
            nxt.focus();
            if (nxt instanceof HTMLInputElement) nxt.select();
          }
          return;
        }
      }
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
        while (nextRowIndex < trList.length) {
          const nextTr = trList[nextRowIndex];
          const nextTdList = Array.from(nextTr.querySelectorAll('td')) as HTMLTableCellElement[];
          const nextTd = nextTdList[colIndex];
          if (nextTd) {
            const tgt = nextTd.querySelector('input:not([disabled]), select:not([disabled])') as HTMLInputElement | HTMLSelectElement;
            if (tgt) {
              tgt.focus();
              if (tgt instanceof HTMLInputElement) tgt.select();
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
        const shouldMove = currentInput instanceof HTMLSelectElement || isNumberInput ||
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
        const shouldMove = currentInput instanceof HTMLSelectElement || isNumberInput ||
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
    clone[flatIdx] = { ...clone[flatIdx], explosivesManualOverride: !oldVal };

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
    // Saisie manuelle : jamais de valeur négative ; trous et amorces sont des nombres entiers.
    let safeValue = value;
    if (field === 'plannedHoles' || field === 'amorces') {
      safeValue = Math.max(0, Math.round(Number(value) || 0));
    } else if (field === 'anfo' || field === 'tovex') {
      safeValue = Math.max(0, Number(value) || 0);
    }
    clone[index] = { ...clone[index], [field]: safeValue };
    // Le plan n'a pas de « réel » : trous forés = trous prévus (même règle que le calcul automatique).
    if (field === 'plannedHoles') clone[index].realHoles = safeValue;
    
    if (field === 'chantierId') {
      const selectedChantier = chantiers.find(c => c.id === value);
      if (selectedChantier) {
        // La section du chantier préremplit la ligne ; un seul type → rempli, plusieurs → à choisir.
        clone[index].gallerySize = chantierSection(selectedChantier);
        const types = chantierAdvanceTypes(selectedChantier);
        const cur = clone[index].advanceType;
        clone[index].advanceType = types.length === 1 ? types[0] : (cur && types.includes(cur as AdvanceType) ? cur : '');
        if (clone[index].advanceType) {
          const t = clone[index].advanceType as AdvanceType;
          if (!allowedBars(t).includes(clone[index].barType as BarType)) clone[index].barType = defaultBar(t);
        }
      }
      // Une galerie = une seule volée par poste : le métrage correspond toujours à 1 volée.
      clone[index].meterage = meterageOfPlanRow(clone[index].barType, clone[index].plannedRounds);
    }
    if (field === 'advanceType') {
      const t = value as AdvanceType | '';
      clone[index].advanceType = t;
      // La barre par défaut du type (cheminée : 1,2 m) remplace une barre qu'il ne propose pas.
      if (t && !allowedBars(t).includes(clone[index].barType as BarType)) clone[index].barType = defaultBar(t);
      clone[index].meterage = meterageOfPlanRow(clone[index].barType, clone[index].plannedRounds);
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
      const newBarType = parseBar(value) || undefined;
      clone[index].barType = newBarType;
      // Une galerie = une seule volée par poste : le métrage correspond toujours à 1 volée.
      clone[index].meterage = meterageOfPlanRow(newBarType, clone[index].plannedRounds);
    }
    if (field === 'gallerySize') {
      clone[index].gallerySize = value === '' || value === null ? null : parseSection(value);
    }

    // Cleanly and dynamically recalculate explosives of the targeted row based on activity
    clone[index] = recalculateExplosivesIfNeeded(clone[index], platformSettings);

    setMinageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

  const updateDeblayageCell = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelDeblayage, value: any) => {
    const clone = [...(deblayageRowsByPost[post] || [])];
    if (!clone[index]) return;
    // Godets = nombre entier ≥ 0 ; heures ≥ 0.
    if (field === 'godets') value = Math.max(0, Math.round(Number(value) || 0));
    if (field === 'hoursWorked') value = Math.max(0, Number(value) || 0);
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
      const engineRef = clone[index].engineId || clone[index].engineCode || '';
      const bucketCapacity = getBucketCapacity(engineRef, platformSettings?.lhdBucketCapacities);
      clone[index].volumeEstimated = Number(value) * bucketCapacity;
    }
    setDeblayageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

  const updateExtractionCell = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelExtraction, value: any) => {
    // Mise à jour fonctionnelle (toujours sur l'état le plus récent) : évite d'écraser une ligne ajoutée entre-temps.
    // « Cible wagons » est la seule valeur saisie : le champ historique sterileBureImiterEst en est le miroir (lu par d'autres pages).
    if (field === 'wagonsTarget') value = Math.max(0, Math.round(Number(value) || 0));
    setExtractionRowsByPost(prev => {
      const clone = [...(prev[post] || [])];
      if (!clone[index]) return prev;
      clone[index] = field === 'wagonsTarget'
        ? { ...clone[index], wagonsTarget: value, sterileBureImiterEst: Number(value) || 0 }
        : { ...clone[index], [field]: value };
      return { ...prev, [post]: clone };
    });
  };

  const updateMaintenanceCell = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelMaintenance, value: any) => {
    const clone = [...(maintenanceRowsByPost[post] || [])];
    if (!clone[index]) return;
    clone[index] = { ...clone[index], [field]: value };

    if (field === 'agentMatricule') {
      const emp = employees.find(e => e.matricule?.toUpperCase() === String(value).trim().toUpperCase());
      clone[index].agentName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'engineId') {
      clone[index].engineCode = String(value);
    }
    if (field === 'hoursSpent') clone[index].hoursSpent = Math.max(0, Number(value) || 0);
    setMaintenanceRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

  const addRowToMaintenance = (post: 'Poste 1' | 'Poste 2' | 'Poste 3') => {
    const currentRows = maintenanceRowsByPost[post] || [];
    // Ligne ajoutée manuellement : rôle choisissable (Mécanicien / Chaudronnier / Électricien),
    // au lieu d'être codé en dur « Mécanicien ». Défaut = MÉCANICIEN, modifiable via le select.
    const newRow: ExcelMaintenance = {
      roleLabel: 'MÉCANICIEN',
      agentMatricule: '',
      agentName: '',
      engineId: '',
      engineCode: '',
      hoursSpent: 3,
      workDescription: '',
      custom: true
    };
    setMaintenanceRowsByPost(prev => ({
      ...prev,
      [post]: [...currentRows, tagRowKey(newRow)]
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
      ...(annexFieldsReset('Boulonnage') as any),
      sectorGroup: sec
    };

    const clone = [...currentRows];
    if (lastIndex !== -1) {
      clone.splice(lastIndex + 1, 0, tagRowKey(newRow));
    } else {
      clone.push(tagRowKey(newRow));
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

    let safeValue = value;
    if (field === 'plannedBolts') safeValue = whole(value) ?? 0;
    else if (field === 'grillageQuantity') safeValue = tenth(value) ?? 0; // m², au dixième
    else if (field === 'anchorHoles' || field === 'petards') safeValue = whole(value);
    else if (field === 'plannedMeters' || field === 'anchorLengthM' || field === 'hours') safeValue = tenth(value);
    else if (field === 'anchorBar') safeValue = parseBar(value) || '1.2m';
    let updatedRow: any = { ...clone[index], [field]: safeValue };
    if (field === 'minerMatricule' || field === 'assistantMatricule') {
      const emp = employees.find(e => e.matricule?.toUpperCase() === String(value).trim().toUpperCase());
      const nameField = field === 'minerMatricule' ? 'minerName' : 'assistantName';
      updatedRow[nameField] = emp ? `${emp.nom} ${emp.prenom}` : '';
    }

    // Nouveau type : ses propres champs repartent à vide (aucune valeur d'un autre type ne reste dans la ligne)
    if (field === 'type') updatedRow = { ...updatedRow, ...annexFieldsReset(String(value)) };

    // Autre chantier : le sondage choisi appartenait à l'ancien chantier
    if (field === 'chantierId') { updatedRow.sondageId = null; updatedRow.sondageName = null; }

    if (field === 'sondageId') {
      const ch = chantiersById.get(updatedRow.chantierId);
      const sd = (ch?.sondages || []).find((x: ChantierSondage) => x.id === value) || null;
      updatedRow.sondageId = sd ? sd.id : null;
      updatedRow.sondageName = sd ? sd.name : null;
      const apply = () => {
        clone[index] = updatedRow;
        setBoulonnageRowsByPost(prev => ({ ...prev, [post]: clone }));
      };
      // Sondage déjà déclaré terminé : on demande confirmation avant de le planifier
      if (sd && sondageStatusOf(sd) === 'termine') {
        safeConfirm(`Le sondage ${sd.name} du chantier ${ch?.name || updatedRow.chantierId} est déclaré terminé. Êtes-vous sûr qu'il reste des travaux dans ce sondage ?`, apply);
        return;
      }
      apply();
      return;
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
      assistantMatricule: '', assistantName: '', gallerySize: null, advanceType: '', plannedHoles: 0, realHoles: 0,
      realRounds: 1, barType: '1.8m', meterage: 0, anfo: 0, tovex: 0, amorces: 0,
      sectorGroup: sec, explosivesManualOverride: false
    }, platformSettings);

    const clone = [...currentRows];
    if (lastIndex !== -1) {
      clone.splice(lastIndex + 1, 0, tagRowKey(newRow));
    } else {
      clone.push(tagRowKey(newRow));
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
      godets: 0, volumeEstimated: 0, hoursWorked: POST_HOURS[post].duration,
      sectorGroup: sec
    };

    const clone = [...currentRows];
    if (lastIndex !== -1) {
      clone.splice(lastIndex + 1, 0, tagRowKey(newRow));
    } else {
      clone.push(tagRowKey(newRow));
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
      godets: 0, volumeEstimated: 0, hoursWorked: POST_HOURS[post].duration,
      sectorGroup: sec
    };

    const clone = [...currentRows];
    if (lastIndex !== -1) {
      clone.splice(lastIndex + 1, 0, tagRowKey(newRow));
    } else {
      clone.push(tagRowKey(newRow));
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
      sectorGroup: sec
    };
    const clone = [...currentRows];
    if (lastIndex !== -1) clone.splice(lastIndex + 1, 0, tagRowKey(newRow));
    else clone.push(tagRowKey(newRow));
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
      sectorGroup: sec
    };
    const clone = [...currentRows];
    if (lastIndex !== -1) clone.splice(lastIndex + 1, 0, tagRowKey(newRow));
    else clone.push(tagRowKey(newRow));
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
    if (loading || loadError) return;
    if (isMonthClosedForPlanning || isLockedByNiveau2) {
      safeAlert("Cette fiche est verrouillée : la duplication n'est pas possible.", "Planification SMI", "error");
      return;
    }
    const parts = selectedDate.split('-');
    if (parts.length !== 3) {
      safeAlert("Date non valide.", "Planification SMI", "error");
      return;
    }
    const selectedDateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));

    // Le LUNDI, la composition des équipes et la rotation des postes changent à SMI Imiter.
    // La fiche qui prépare le registre du lundi est celle du DIMANCHE (planning de la veille) : c'est elle qui se fait
    // à la main. La fiche du lundi (registre du mardi) peut de nouveau dupliquer celle du dimanche.
    if (selectedDateObj.getDay() === 0) {
      safeAlert("Le lundi, la composition des équipes et la rotation des postes changent à SMI Imiter. Cette fiche du dimanche prépare le registre du lundi : elle doit être configurée à la main, la duplication de la veille est désactivée pour cette date.", "Planification SMI", "info");
      return;
    }

    const previousDateObj = addDays(selectedDateObj, -1);
    const yDateStr = format(previousDateObj, 'yyyy-MM-dd');
    setYesterdayDateStr(yDateStr);
    setIsDuplicationWarningModalOpen(true);
  };

  const confirmDuplicateYesterday = async () => {
    setIsDuplicationWarningModalOpen(false);
    if (isMonthClosedForPlanning || isLockedByNiveau2) return;
    // Même mécanisme anti-réponse-tardive que le chargement : si l'on change de date pendant la lecture, on abandonne.
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      const docRef = doc(db, 'daily_planning_sheets', getDocId(activeSiteId, yesterdayDateStr));
      const docSnap = await getDoc(docRef);
      if (seq !== loadSeqRef.current) return;

      if (!docSnap.exists()) {
        safeAlert(`Aucune planification trouvée pour le jour précédent (J-1 : ${frDate(yesterdayDateStr)}).`, "Planification SMI", "info");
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
          clonedMinage[p] = (srcData.minage || []).map((row: any) => {
            const finalRow: ExcelMinage = { ...row, amorces: row.amorces !== undefined ? row.amorces : row.ammorces };
            if (row.chiefMatricule) {
              const emp = employees.find(e => e.matricule?.toUpperCase() === row.chiefMatricule.toUpperCase());
              finalRow.chiefName = emp ? `${emp.nom} ${emp.prenom}` : (row.chiefName || '');
            }
            if (row.minerMatricule) {
              const emp = employees.find(e => e.matricule?.toUpperCase() === row.minerMatricule.toUpperCase());
              finalRow.minerName = emp ? `${emp.nom} ${emp.prenom}` : (row.minerName || '');
            }
            if (row.assistantMatricule) {
              const emp = employees.find(e => e.matricule?.toUpperCase() === row.assistantMatricule.toUpperCase());
              finalRow.assistantName = emp ? `${emp.nom} ${emp.prenom}` : (row.assistantName || '');
            }
            return finalRow;
          });
          clonedMinage[p] = ensureMinimumRows(clonedMinage[p], 'minage', p, chantiers, platformSettings);

          // Clone Deblayage direct - safely preserving existing driver names
          clonedDeblayage[p] = (srcData.deblayage || []).map((row: ExcelDeblayage) => {
            const finalRow = { ...row };
            if (row.driverMatricule) {
              const emp = employees.find(e => e.matricule?.toUpperCase() === row.driverMatricule.toUpperCase());
              finalRow.driverName = emp ? `${emp.nom} ${emp.prenom}` : (row.driverName || '');
            }
            return finalRow;
          });
          clonedDeblayage[p] = ensureMinimumRows(clonedDeblayage[p], 'deblayage', p, chantiers, platformSettings);

          // Clone Boulonnage direct - safely preserving agent names
          clonedBoulonnage[p] = (srcData.boulonnage || []).map((row: ExcelBoulonnage) => {
            const finalRow = { ...row };
            if (row.minerMatricule) {
              const emp = employees.find(e => e.matricule?.toUpperCase() === row.minerMatricule.toUpperCase());
              finalRow.minerName = emp ? `${emp.nom} ${emp.prenom}` : (row.minerName || '');
            }
            if (row.assistantMatricule) {
              const emp = employees.find(e => e.matricule?.toUpperCase() === row.assistantMatricule.toUpperCase());
              finalRow.assistantName = emp ? `${emp.nom} ${emp.prenom}` : (row.assistantName || '');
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
              finalRow.agentName = emp ? `${emp.nom} ${emp.prenom}` : (row.agentName || '');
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
        }
      });

      setMinageRowsByPost(clonedMinage);
      setDeblayageRowsByPost(clonedDeblayage);
      setBoulonnageRowsByPost(tagRowsByPost(clonedBoulonnage));
      setSectorChiefs(clonedSectorChiefs);
      setSectorBoutefeus(clonedSectorBoutefeus);
      setExtractionRowsByPost(clonedExtraction);
      setMaintenanceRowsByPost(tagRowsByPost(clonedMaintenance));
      setDraftAvailable(null); // la grille vient d'être remplacée par le J-1 : un ancien brouillon ne doit plus pouvoir l'écraser

      safeAlert(`Les données du J-1 (${frDate(yesterdayDateStr)}) sont importées. Le secrétaire de permanence doit maintenant ajuster la planification de la journée si nécessaire.`, "Planification SMI", "success");
    } catch (err) {
      console.error("Erreur de duplication J-1: ", err);
      if (seq === loadSeqRef.current) {
        safeAlert("Une erreur est survenue lors de la duplication de la journée d'hier.", "Planification SMI", "error");
      }
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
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

    // Les lignes d'hier et d'aujourd'hui sont appariées par leur CLÉ (chantier, conducteur, engin…), pas par leur rang :
    // supprimer ou ajouter une ligne ne décale plus toutes les comparaisons.
    const alignByKey = (oldL: any[], curL: any[], key: (r: any) => string): [any[], any[]] => {
      const used = new Set<number>(), a: any[] = [], b: any[] = [];
      oldL.forEach(o => {
        const j = curL.findIndex((c, ci) => !used.has(ci) && key(c) === key(o));
        a.push(o); b.push(j >= 0 ? curL[j] : undefined); if (j >= 0) used.add(j);
      });
      curL.forEach((c, ci) => { if (!used.has(ci)) { a.push(undefined); b.push(c); } });
      return [a, b];
    };
    const norm = (v: any) => (v === undefined || v === null ? '' : String(v).trim().toUpperCase());
    /** Champs supplémentaires comparés sur une ligne appariée (section, barre, explosifs, heures, grillage…). */
    const diffFields = (type: string, post: string, who: string, o: any, n: any, fields: Array<[string, string, string?]>) => {
      fields.forEach(([f, label, unit]) => {
        if (norm(o?.[f]) !== norm(n?.[f])) diffs.push({ type, post, desc: `${who} : ${label} | ${o?.[f] ?? '—'}${unit || ''} ➔ ${n?.[f] ?? '—'}${unit || ''}` });
      });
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
      const [fOldMin, fCurMin] = alignByKey(filterMin(oldMinage), filterMin(currentMinage), r => norm(r.chantierId));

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
          diffFields('Minage', p, `Chantier ${chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier'}`, oldRow, newRow, [['advanceType', "Type d'avancement"], ['gallerySize', 'Section', ' m²'], ['barType', 'Barre'], ['meterage', 'Métrage', ' m'], ['anfo', 'ANFO', ' kg'], ['tovex', 'Tovex', ' kg'], ['amorces', 'Amorces'], ['explosivesManualOverride', 'Explosifs saisis à la main']]);
          const chNewName = chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier';
          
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
              desc: `Chantier ${chNewName} : aide-mineur changé | ${getEmployeeName(oldRow.assistantMatricule) || 'Aucun'} ➔ ${getEmployeeName(newRow.assistantMatricule)}`
            });
          }
          if (Number(oldRow.plannedHoles) !== Number(newRow.plannedHoles)) {
            diffs.push({
              type: 'Minage',
              post: p,
              desc: `Chantier ${chNewName} : Trous forés | ${oldRow.plannedHoles} ➔ ${newRow.plannedHoles}`
            });
          }
        }
      }

      // 3. Deblayage
      const oldDeb = srcPost.deblayage || [];
      const currentDeb = deblayageRowsByPost[p] || [];
      const filterDeb = (list: any[]) => list.filter((r: any) => (r.driverMatricule || '').trim() !== '');
      const [fOldDeb, fCurDeb] = alignByKey(filterDeb(oldDeb), filterDeb(currentDeb), r => norm(r.driverMatricule));

      const maxDebLen = Math.max(fOldDeb.length, fCurDeb.length);
      for (let i = 0; i < maxDebLen; i++) {
        const oldRow = fOldDeb[i];
        const newRow = fCurDeb[i];

        if (oldRow && !newRow) {
          diffs.push({
            type: 'Déblayage',
            post: p,
            desc: `Supprimé : Conducteur ${getEmployeeName(oldRow.driverMatricule)}`
          });
        } else if (!oldRow && newRow) {
          diffs.push({
            type: 'Déblayage',
            post: p,
            desc: `Nouveau : Conducteur ${getEmployeeName(newRow.driverMatricule)} affecté (${newRow.engineCode || 'sans engin'})`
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
              desc: `Conducteur ${getEmployeeName(newRow.driverMatricule)} : Engin | ${oldRow.engineCode || oldRow.engineId || 'Aucun'} ➔ ${newRow.engineCode || newRow.engineId || 'Aucun'}`
            });
          }
          if (oldRow.chantierId !== newRow.chantierId) {
            const chOld = chantiers.find(c => c.id === oldRow.chantierId)?.name || 'Chantier';
            const chNew = chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier';
            diffs.push({
              type: 'Déblayage',
              post: p,
              desc: `Conducteur ${getEmployeeName(newRow.driverMatricule)} : Destination | ${chOld} ➔ ${chNew}`
            });
          }
          if (Number(oldRow.godets) !== Number(newRow.godets)) {
            diffs.push({
              type: 'Déblayage',
              post: p,
              desc: `Conducteur ${getEmployeeName(newRow.driverMatricule)} : Godets | ${oldRow.godets} ➔ ${newRow.godets}`
            });
          }
          if (Number(oldRow.hoursWorked) !== Number(newRow.hoursWorked)) {
            diffs.push({
              type: 'Déblayage',
              post: p,
              desc: `Conducteur ${getEmployeeName(newRow.driverMatricule)} : Heures | ${oldRow.hoursWorked} h ➔ ${newRow.hoursWorked} h`
            });
          }
        }
      }

      // 4. Extraction
      const oldExt = srcPost.extraction || [];
      const currentExt = extractionRowsByPost[p] || [];
      const fOldExt: any = { ...(oldExt[0] || {}) };
      const fCurExt: any = { ...(currentExt[0] || {}) };
      // ancien nom de champ (treuilliste1) lu comme au chargement
      fOldExt.treuilliste = fOldExt.treuilliste || fOldExt.treuilliste1 || '';
      fCurExt.treuilliste = fCurExt.treuilliste || fCurExt.treuilliste1 || '';
      // Comparer la cible wagons et les horaires si l'un des deux jours a une VRAIE extraction
      // (treuilliste ou au moins un équipier). Ainsi : pas de faux écart sur une ligne par défaut vide,
      // mais un changement volontaire est bien détecté même si J-1 n'avait pas d'extraction.
      const hasTeam = (r: any) => !!(String(r?.treuilliste || r?.treuilliste1 || '').trim()
        || [r?.equipier1, r?.equipier2, r?.equipier3, r?.equipier4].some(e => String(e || '').trim()));
      const oldHadExt = hasTeam(fOldExt) || hasTeam(fCurExt);

      if (norm(fOldExt.treuilliste) !== norm(fCurExt.treuilliste)) {
        diffs.push({
          type: 'Extraction',
          post: p,
          desc: `Treuilliste : ${getEmployeeName(fOldExt.treuilliste) || 'Aucun'} ➔ ${getEmployeeName(fCurExt.treuilliste) || 'Aucun'}`
        });
      }
      if (oldHadExt && norm(fOldExt.wagonsTarget) !== norm(fCurExt.wagonsTarget)) {
        diffs.push({
          type: 'Extraction',
          post: p,
          desc: `Cible wagons : ${fOldExt.wagonsTarget ?? '—'} ➔ ${fCurExt.wagonsTarget ?? '—'}`
        });
      }
      if (oldHadExt) diffFields('Extraction', p, 'Horaires', fOldExt, fCurExt, [['startTime', 'début'], ['endTime', 'fin']]);
      ['equipier1', 'equipier2', 'equipier3', 'equipier4'].forEach((eq, idx) => {
        if (norm(fOldExt[eq]) !== norm(fCurExt[eq])) {
          diffs.push({
            type: 'Extraction',
            post: p,
            desc: `Équipier ${idx + 1} : ${getEmployeeName(fOldExt[eq]) || 'Aucun'} ➔ ${getEmployeeName(fCurExt[eq]) || 'Aucun'}`
          });
        }
      });

      // 5. Maintenance
      const oldMaint = srcPost.maintenance || [];
      const currentMaint = maintenanceRowsByPost[p] || [];
      const filterMaint = (list: any[]) => list.filter((r: any) => (r.agentMatricule || '').trim() !== '' || (r.engineId || r.engineCode || '').trim() !== '');
      const [fOldMaint, fCurMaint] = alignByKey(filterMaint(oldMaint), filterMaint(currentMaint), r => norm(r.engineId || r.engineCode || r.agentMatricule));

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
          diffFields('Maintenance', p, `Engin ${newRow.engineCode || newRow.engineId || ''}`, oldRow, newRow, [['hoursSpent', 'Heures', ' h'], ['roleLabel', 'Rôle']]); // l'engin est comparé plus bas (code lisible) : plus de doublon
          if (oldRow.agentMatricule?.trim().toUpperCase() !== newRow.agentMatricule?.trim().toUpperCase()) {
            diffs.push({
              type: 'Maintenance',
              post: p,
              desc: `Ligne ${i + 1} : Agent changé | ${getEmployeeName(oldRow.agentMatricule)} ➔ ${getEmployeeName(newRow.agentMatricule)}`
            });
          }
          if ((oldRow.engineCode || oldRow.engineId || '') !== (newRow.engineCode || newRow.engineId || '')) {
            diffs.push({
              type: 'Maintenance',
              post: p,
              desc: `Agent ${getEmployeeName(newRow.agentMatricule)} : Engin | ${oldRow.engineCode || oldRow.engineId || 'Aucun'} ➔ ${newRow.engineCode || newRow.engineId || 'Aucun'}`
            });
          }
          if ((oldRow.workDescription || '').trim() !== (newRow.workDescription || '').trim()) {
            diffs.push({
              type: 'Maintenance',
              post: p,
              desc: `Agent ${getEmployeeName(newRow.agentMatricule)} : Description | "${oldRow.workDescription || ''}" ➔ "${newRow.workDescription || ''}"`
            });
          }
        }
      }

      // 6. Boulonnage / Soutènement
      const oldBoul = srcPost.boulonnage || [];
      const currentBoul = boulonnageRowsByPost[p] || [];
      const filterBoul = (list: any[]) => list.filter(isFilledBoulonnage);
      const [fOldBoul, fCurBoul] = alignByKey(filterBoul(oldBoul), filterBoul(currentBoul), r => norm(r.chantierId));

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
          diffFields('Boulonnage', p, `Chantier ${chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier'}`, oldRow, newRow, [['type', 'Type'], ['plannedBolts', 'Boulons'], ['hasGrillage', 'Grillage'], ['grillageQuantity', 'Quantité grillage', ' m²'], ['sondageName', 'Sondage'], ['plannedMeters', 'Mètres prévus', ' m'], ['anchorHoles', "Trous d'ancrage"], ['anchorBar', "Barre d'ancrage"], ['anchorLengthM', "Longueur d'ancrage", ' m'], ['madObject', 'Objet'], ['hours', 'Heures', ' h'], ['petards', 'Pétards'], ['annexRemark', 'Remarque']]);
          const chNewName = chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier';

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
      const srcSectorBf = (duplicatedFromDayData.sectorBoutefeus || {})[p] ||
                          (duplicatedFromDayData.sectorBoutefeus || {})[srcKey] || {};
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
    const defaultWagons = getWagonsTargetForDate(platformSettings, selectedDate);

    // Matricules saisis qui n'existent pas (ou plus) parmi le personnel actif : faute de frappe probable.
    const unknownMatricules: string[] = [];
    const checkMatricule = (mat: string | undefined, where: string) => {
      const m = (mat || '').trim();
      if (!m || m.toUpperCase() === 'M-') return;
      if (!activeEmployeesByMatricule.has(m.toUpperCase())) unknownMatricules.push(`${m.toUpperCase()} (${where})`);
    };

    posts.forEach(p => {
      // CHEFS ET BOUTEFEUS DE SECTEUR
      (['Imiter 2', 'Imiter 1', 'Imiter Est'] as const).forEach(sec => {
        checkMatricule(sectorChiefs[p]?.[sec], `chef ${sec}, ${p}`);
        checkMatricule(sectorBoutefeus[p]?.[sec], `boutefeu ${sec}, ${p}`);
      });

      // MINAGE
      const minageNo = displayLineNumbers(minageRowsByPost[p] || []);
      (minageRowsByPost[p] || []).forEach((row, idx) => {
        if (isVoleeRow(row)) return; // ne pas compter les sous-volées
        const hasTeam = !!(row.minerMatricule?.trim() || row.assistantMatricule?.trim());
        if (row.chantierId && hasTeam) {
          summary.minage++;
          summary.totalMeterageEstime += Number(row.meterage) || 0;
          summary.totalAnfo += Number(row.anfo) || 0;
          summary.totalTovex += Number(row.tovex) || 0;
          summary.totalAmorces += Number(row.amorces) || 0;
          checkMatricule(row.minerMatricule, `minage ${p}`);
          checkMatricule(row.assistantMatricule, `minage ${p}`);
        } else if (!row.chantierId && (row.minerMatricule?.trim() || row.assistantMatricule?.trim())) {
          warnings.push(`${p} — Minage, ligne ${minageNo.get(idx) ?? idx + 1} : agent affecté mais aucun chantier sélectionné`);
        } else if (row.chantierId && !hasTeam) {
          warnings.push(`${p} — Minage, ligne ${minageNo.get(idx) ?? idx + 1} : chantier sélectionné mais aucun mineur ni aide-mineur affecté`);
        }
      });

      // DEBLAYAGE (comptage par équipe : un conducteur unique par poste)
      const postDrivers = new Set<string>();
      const deblayageNo = displayLineNumbers(deblayageRowsByPost[p] || []);
      (deblayageRowsByPost[p] || []).forEach((row, idx) => {
        const hasDriver = !!(row.driverMatricule?.trim() || row.driverName?.trim());
        if (row.chantierId && hasDriver) {
          postDrivers.add(row.driverMatricule?.trim().toUpperCase() || row.driverName?.trim().toUpperCase());
          checkMatricule(row.driverMatricule, `déblayage ${p}`);
          if (!row.engineId && !row.engineCode) {
            warnings.push(`${p} — Déblayage, ligne ${deblayageNo.get(idx) ?? idx + 1} : conducteur affecté mais aucun engin choisi`);
          }
          if (!(Number(row.godets) > 0)) {
            warnings.push(`${p} — Déblayage, ligne ${deblayageNo.get(idx) ?? idx + 1} : conducteur affecté mais aucun godet prévu`);
          }
        } else if (!row.chantierId && hasDriver) {
          warnings.push(`${p} — Déblayage, ligne ${deblayageNo.get(idx) ?? idx + 1} : conducteur affecté mais aucun chantier sélectionné`);
        } else if (row.chantierId && !hasDriver) {
          warnings.push(`${p} — Déblayage, ligne ${deblayageNo.get(idx) ?? idx + 1} : chantier sélectionné mais aucun conducteur affecté`);
        }
      });
      summary.deblayage += postDrivers.size;

      // BOULONNAGE
      const boulonnageNo = displayLineNumbers(boulonnageRowsByPost[p] || []);
      (boulonnageRowsByPost[p] || []).forEach((row, idx) => {
        if (isFilledBoulonnage(row)) {
          summary.boulonnage++;
          checkMatricule(row.minerMatricule, `boulonnage ${p}`);
          checkMatricule(row.assistantMatricule, `boulonnage ${p}`);
          annexPlanWarnings(row).forEach(w => warnings.push(`${p} — ${row.type || 'Travaux annexes'}, ligne ${boulonnageNo.get(idx) ?? idx + 1} : ${w}`));
        } else if (!row.chantierId && (row.minerMatricule?.trim() || row.assistantMatricule?.trim())) {
          warnings.push(`${p} — Travaux annexes, ligne ${boulonnageNo.get(idx) ?? idx + 1} : agent affecté mais aucun chantier sélectionné`);
        } else if (row.chantierId) {
          warnings.push(`${p} — Travaux annexes, ligne ${boulonnageNo.get(idx) ?? idx + 1} : chantier sélectionné mais aucun mineur ni aide-mineur affecté (ligne non enregistrée)`);
        }
      });

      // EXTRACTION — les wagons ne comptent que pour une VRAIE équipe (treuilliste + au moins un équipier), comme partout ailleurs
      (extractionRowsByPost[p] || []).forEach((row) => {
        const target = row.wagonsTarget !== undefined && row.wagonsTarget !== null ? (Number(row.wagonsTarget) || 0) : defaultWagons;
        const nbEquipiers = [row.equipier1, row.equipier2, row.equipier3, row.equipier4].filter(e => !!(e && String(e).trim())).length;
        summary.wagonsObjectif += target;
        summary.wagonsPlanifies += plannedWagonsOfRow(row, defaultWagons);
        // un poste compte dès qu'une personne y est affectée (même règle que le compteur du haut, la gravure et Excel)
        if ((row.treuilliste || '').trim() || nbEquipiers > 0) summary.extraction++;
        if ((row.treuilliste || '').trim()) {
          if (nbEquipiers === 0) {
            warnings.push(`${p} — Extraction : treuilliste affecté mais aucun équipier. Les ${target} wagons de ce poste ne sont pas comptés tant qu'aucun équipier n'est affecté.`);
          }
        } else if (nbEquipiers > 0) {
          warnings.push(`${p} — Extraction : des équipiers sont affectés mais aucun treuilliste.`);
        }
        checkMatricule(row.treuilliste, `extraction ${p}`);
        [row.equipier1, row.equipier2, row.equipier3, row.equipier4].forEach(e => checkMatricule(e, `extraction ${p}`));
      });

      // MAINTENANCE
      (maintenanceRowsByPost[p] || []).forEach((row, idx) => {
        if (!isFilledMaintenance(row)) return;
        summary.maintenance++;
        if (!(row.agentMatricule || '').trim()) {
          warnings.push(`${p} — Maintenance, ligne ${idx + 1} : intervention sur ${row.engineCode || row.engineId} sans mécanicien affecté`);
        } else {
          checkMatricule(row.agentMatricule, `maintenance ${p}`);
          if (!row.engineId && !row.engineCode) {
            warnings.push(`${p} — Maintenance, ligne ${idx + 1} : agent affecté (${row.roleLabel}) mais aucun engin sélectionné`);
          }
          if (!row.workDescription) {
            warnings.push(`${p} — Maintenance, ligne ${idx + 1} : aucune description de l'intervention pour ${row.roleLabel}`);
          }
        }
      });
    });

    if (unknownMatricules.length > 0) {
      const s = unknownMatricules.length > 1 ? 's' : '';
      warnings.push(`Matricule${s} inconnu${s} ou inactif${s} : ${unknownMatricules.slice(0, 8).join(', ')}${unknownMatricules.length > 8 ? '…' : ''}`);
    }
    if (summary.minage + summary.deblayage + summary.boulonnage + summary.extraction + summary.maintenance === 0) {
      warnings.push("Aucune activité planifiée : la fiche sera enregistrée vide.");
    }

    return { summary, warnings };
  };

  // Master Workbook Persistence and Sync to granular discrete planning collection
  const savePlanningWorkbook = async () => {
    if (loading || loadError) return;
    if (isMonthClosedForPlanning) {
      safeAlert("Ce mois est clôturé. Aucune modification n'est permise sur cette planification.", "Planification SMI", "error");
      return;
    }
    if (isLockedByNiveau2) {
      safeAlert("Cette planification est verrouillée : elle a été validée il y a plus de 24 h. Faites une demande de modification à la Direction.", "Planification SMI", "error");
      return;
    }
    if (duplicatedFromDayData && !isEcartAccepted) {
      safeAlert(`Écarts non validés : vous avez dupliqué la planification d'hier (${frDate(yesterdayDateStr)}) mais vous n'avez pas encore validé les écarts.\n\nVérifiez l'analyse des écarts en bas de page, puis cliquez sur « Valider les écarts de planification J-1 » pour autoriser l'enregistrement.`, "Planification SMI", "info");
      setSaveStatus('idle');
      return;
    }

    // Type d'avancement OBLIGATOIRE sur chaque ligne de minage active (le chantier et le poste sont cités).
    const missingType: string[] = [];
    (['Poste 1', 'Poste 2', 'Poste 3'] as const).forEach(p => {
      (minageRowsByPost[p] || []).forEach(row => {
        if (isVoleeRow(row) || !isMinageRowActive(row) || row.advanceType) return;
        missingType.push(`${p} — ${chantiers.find(c => c.id === row.chantierId)?.name || row.chantierId}`);
      });
    });
    if (missingType.length > 0) {
      safeAlert(`Type d'avancement manquant : choisissez-le sur chaque ligne de minage avant d'enregistrer.\n\n${missingType.join('\n')}`, "Planification SMI", "error");
      setSaveStatus('idle');
      return;
    }

    // Nouveau : calculer le rapport de validation et ouvrir la modale de pré-enregistrement
    const report = getPlanningValidationReport();
    setPreSaveReport(report);
    setIsPreSaveModalOpen(true);
  };

  const confirmSave = async (force: boolean = false) => {
    // Le mois a pu être clôturé pendant que la modale de pré-validation était ouverte.
    if (isMonthClosedForPlanning) {
      setIsPreSaveModalOpen(false);
      setPreSaveReport(null);
      setSaveStatus('idle');
      safeAlert("Ce mois vient d'être clôturé. L'enregistrement a été annulé : aucune modification n'a été écrite.", "Planification SMI", "error");
      return;
    }
    if (isLockedByNiveau2 || loadError) {
      setIsPreSaveModalOpen(false);
      setPreSaveReport(null);
      setSaveStatus('idle');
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

      // Un collègue a modifié la fiche depuis son ouverture : on ne l'écrase jamais sans le dire.
      const remoteMod = String(docData.lastModifiedAt || docData.timestamp || '');
      if (!force && docSnap.exists() && remoteMod !== loadedModRef.current) {
        setSaveStatus('idle');
        safeConfirm(
          `Cette fiche a été modifiée par ${docData.lastModifiedBy || docData.operator || 'un autre utilisateur'} (${formatDateTimeFr(remoteMod)}) depuis que vous l'avez ouverte.\n\nSi vous continuez, ses modifications seront remplacées par les vôtres. Pour les consulter d'abord, annulez puis cliquez sur « Recharger ».`,
          () => { confirmSave(true); }
        );
        return;
      }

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
        const pBoulonnage = (boulonnageRowsByPost[p] || []).filter(isFilledBoulonnage);
        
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

        // retire la clé React interne _rk avant l'enregistrement (elle ne doit pas partir en base)
        const stripRk = (arr: any[]) => (arr || []).map(({ _rk, ...rest }: any) => rest);
        newPostesObj[pk] = {
          ...newPostesObj[pk],
          status: 'planifie',
          minage: stripRk(pMinage),
          deblayage: stripRk(pDeblayage),
          boulonnage: stripRk(pBoulonnage),
          extraction: stripRk(extractionRowsByPost[p] || []),
          // une ligne « engin + travaux » sans mécanicien encore désigné est gardée (comme à l'impression et dans Excel)
          maintenance: stripRk((maintenanceRowsByPost[p] || []).filter(isFilledMaintenance)),
          sectorChiefs: sectorChiefs[p] || {},
          sectorBoutefeus: sectorBoutefeus[p] || {}
        };
      });

      const operatorName = profile?.name || user?.email || 'Planificateur de Direction SMI';
      const nowStr = serverIso();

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
        postes: newPostesObj,
        savedBy: savedByVal,
        savedAt: savedAtVal,
        lastModifiedBy: operatorName,
        lastModifiedAt: nowStr,
        validatedBy: validatedByVal,
        validatedByUid: validatedByUidVal,
        validatedAt: validatedAtVal,
        // mois de clôture de la fiche : la base refuse toute modification du terrain une fois ce mois clôturé
        monthKey: planningMonthKey
      };

      // Collection « planning » (une ligne par activité) : les anciennes lignes de la date sont supprimées
      // et les nouvelles écrites dans le MÊME lot que la fiche (tout ou rien, jamais une moitié).
      const planColl = collection(db, 'planning');
      const existSnap = await getDocs(query(planColl, where('date', '==', selectedDate)));
      const planOps: PlanOp[] = existSnap.docs.map(d => ({ kind: 'delete', ref: d.ref }) as PlanOp);
      const addBatch = { set: (ref: any, data: any) => { planOps.push({ kind: 'set', ref, data }); } };
      for (const p of posts) {
        const pk = p === 'Poste 1' ? 'poste1' : p === 'Poste 2' ? 'poste2' : 'poste3';
        const pDataObj = newPostesObj[pk];

        if (pDataObj?.minage) {
          for (const row of pDataObj.minage) {
            const chantierObj = chantiers.find(c => c.id === row.chantierId);
            addBatch.set(doc(planColl), {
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
              galleryType: row.gallerySize ? `${row.gallerySize}m2` : null,
              section: row.gallerySize ?? null,
              advanceType: row.advanceType || null,
              barType: row.barType || null,
              plannedHoles: row.plannedHoles,
              sector: row.sectorGroup || '',
              explosives: {
                anfo: row.anfo,
                tovex: row.tovex,
                amorces: row.amorces
              }
            });
          }
        }

        if (pDataObj?.deblayage) {
          for (const row of pDataObj.deblayage) {
            const chantierObj = chantiers.find(c => c.id === row.chantierId);
            addBatch.set(doc(planColl), {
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
            addBatch.set(doc(planColl), {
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
              boulonnageType: row.type, // type de travail annexe (officiel ou ajouté dans l'Administration)
              plannedBolts: row.plannedBolts,
              realBolts: row.realBolts || 0,
              hasGrillage: row.hasGrillage,
              grillageQuantity: row.grillageQuantity,
              sondageId: row.sondageId ?? null,
              sondageName: row.sondageName ?? null,
              plannedMeters: row.plannedMeters ?? null,
              anchorHoles: row.anchorHoles ?? null,
              anchorBar: row.anchorBar ?? null,
              anchorLengthM: row.anchorLengthM ?? null,
              madObject: row.madObject || '',
              hours: row.hours ?? null,
              petards: row.petards ?? null,
              annexRemark: row.annexRemark || '',
              sector: row.sectorGroup || ''
            });
          }
        }

        if (pDataObj?.extraction) {
          for (const row of pDataObj.extraction) {
            if ([row.treuilliste, row.equipier1, row.equipier2, row.equipier3, row.equipier4].some(m => (m || '').trim())) {
              addBatch.set(doc(planColl), {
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
                sterileBureImiterEst: Number(row.wagonsTarget) || 0, // miroir de la cible wagons (champ historique)
                startTime: row.startTime,
                endTime: row.endTime
              });
            }
          }
        }

        if (pDataObj?.maintenance) {
          for (const row of pDataObj.maintenance) {
            addBatch.set(doc(planColl), {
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
      // Trace préparée AVANT l'écriture et enregistrée dans le même lot que la fiche (tout ou rien).
      // Fiche déjà enregistrée puis modifiée : chaque différence est tracée (avant → après).
      const planChanges = docData.savedAt ? cleanForStore(diffPostes(docData.postes || {}, newPostesObj)) : [];
      const saveAudit = planChanges.length
        ? planAuditOp(
            user?.email || 'Planificateur SMI',
            'MODIFICATION PLAN',
            'TOUS LES POSTES',
            selectedDate,
            `Fiche de planification du ${frDate(selectedDate)} modifiée : ${summarizeChanges(planChanges)}.`,
            { targetDate: selectedDate, userName: operatorName, changes: planChanges, changesCount: planChanges.length }
          )
        : planAuditOp(
            user?.email || 'Planificateur SMI',
            'SAUVEGARDE PLAN',
            'TOUS LES POSTES',
            selectedDate,
            "Gravure et enregistrement définitif de la planification journalière dans la base de données SMI."
          );
      await commitPlanOps([{ kind: 'merge', ref: docRef, data: updateData }, { kind: 'set', ref: saveAudit.ref, data: saveAudit.data }, ...planOps]);

      loadedModRef.current = nowStr;
      setSignatureInfo({
        savedBy: savedByVal,
        savedAt: savedAtVal,
        lastModifiedBy: operatorName,
        lastModifiedAt: nowStr
      });
      setIsPlanningSavedInDb(true);
      setSaveStatus('saved');
      
      // Clean local draft on successful save
      try {
        localStorage.removeItem(`planning_draft_${selectedDate}`);
      } catch (draftErr) {
        console.warn("Error cleaning local draft:", draftErr);
      }
      setDraftAvailable(null); // la fiche vient d'être gravée : la bannière « brouillon » n'a plus de sens

      // Le contenu actuel devient la référence « enregistré » : plus d'avertissement injustifié
      savedContentRef.current = buildContentSignature(
        minageRowsByPost, deblayageRowsByPost, boulonnageRowsByPost,
        extractionRowsByPost, maintenanceRowsByPost,
        sectorChiefs, sectorBoutefeus
      );

      setTimeout(() => setSaveStatus('idle'), 2500);
    } catch (err) {
      console.error("Erreur de sauvegarde de planification :", err);
      setSaveStatus('error');
      safeAlert("L'enregistrement a échoué : rien n'a été écrit. Vérifiez la connexion puis recommencez ; vos saisies sont toujours à l'écran.", "Planification SMI", "error");
    }
  };

  const validatePlanningWorkbook = async () => {
    if (loading || loadError) return;
    if (isLockedByNiveau2) {
      safeAlert("Cette fiche est verrouillée (validée depuis plus de 24 h). Une demande de réouverture est nécessaire.", "Planification SMI", "error");
      return;
    }
    if (isMonthClosedForPlanning) {
      safeAlert("Ce mois est clôturé. Aucune validation n'est permise.", "Planification SMI", "error");
      return;
    }
    if (!isPlanningSavedInDb) {
      safeAlert("Veuillez d'abord enregistrer la planification avant de la valider.", "Planification SMI", "info");
      return;
    }
    if (hasUnsavedChanges()) {
      safeAlert("Des modifications ne sont pas encore gravées. Gravez la fiche avant de la valider : c'est la version enregistrée qui serait validée.", "Planification SMI", "info");
      return;
    }
    safeConfirm(
      "Voulez-vous vraiment valider cette planification ?\n\nAprès validation, une fenêtre d'édition libre de 24 heures sera ouverte. Au-delà, toute modification demandera une approbation.",
      async () => {
        try {
          setSaveStatus('saving');
          const docRef = doc(db, 'daily_planning_sheets', getDocId(activeSiteId, selectedDate));
          const validatorName = profile?.name || user?.displayName || user?.email || 'Planificateur de Direction SMI';
          const validatorUid = user?.uid || '';
          const nowStr = serverIso();

          const updateValData = {
            status: 'valide',
            validatedBy: validatorName,
            validatedByUid: validatorUid,
            validatedAt: nowStr,
            validatedAtTs: serverTimestamp()
          };

          // Validation et sa trace : un seul lot (tout ou rien).
          const valAudit = planAuditOp(
            user?.email || 'Planificateur SMI',
            'VALIDATION PLAN',
            'TOUS LES POSTES',
            selectedDate,
            `Validation officielle de la planification du ${frDate(selectedDate)} par ${validatorName}.`
          );
          await commitPlanOps([{ kind: 'merge', ref: docRef, data: updateValData }, { kind: 'set', ref: valAudit.ref, data: valAudit.data }]);

          setValidationInfo({
            validatedBy: validatorName,
            validatedByUid: validatorUid,
            validatedAt: nowStr,
            status: 'valide'
          });
          setSaveStatus('saved');
          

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
    const allowedRoles = ['admin', 'direction', 'responsible', 'secretary'];
    if (!profile || !allowedRoles.includes(profile.role)) {
      safeAlert("Seuls les administrateurs et planificateurs de la plateforme peuvent supprimer des cahiers.", "Planification SMI", "error");
      return;
    }

    // Verrou de clôture : une fiche appartenant à un mois clôturé ne peut JAMAIS être supprimée.
    // On teste le mois de LA FICHE (l'historique couvre tous les mois), pas celui de la date sélectionnée, et selon la
    // Règle B : la fiche datée S prépare le jour S+1, dont le mois peut différer du mois calendaire de S.
    const recordDateStr = typeof record?.date === 'string' ? record.date : '';
    const recordMonth = recordDateStr ? monthKeyForDate(productionDateForPlanningId(recordDateStr), closuresMap) : '';
    if (recordMonth && closuresMap[recordMonth]) {
      const info = closuresMap[recordMonth];
      safeAlert(
        `Le mois ${monthLabelFr(recordMonth)} est clôturé${info?.closedBy ? ` par ${info.closedBy}` : ''}.\n\nLes fiches d'un mois clôturé sont verrouillées définitivement : la suppression est impossible.`,
        "Planification SMI",
        "error"
      );
      return;
    }

    // Fiche validée : seules la Direction et l'administration (qui approuvent aussi les déverrouillages) peuvent la supprimer.
    if (record?.status === 'valide' && !['admin', 'direction'].includes(profile.role)) {
      safeAlert("Cette fiche est validée. Seules la Direction ou l'administration peuvent la supprimer (comme pour toute modification après validation).", "Planification SMI", "error");
      return;
    }

    // Le registre de production du jour préparé par cette fiche est déjà scellé : la fiche en est le « prévu », elle doit rester.
    const preparedDay = productionDateForPlanningId(recordDateStr);
    if (productionDates.has(preparedDay)) {
      safeAlert(`Le registre de production du ${frDate(preparedDay)} est déjà scellé. Cette fiche en est le « prévu » : elle ne peut plus être supprimée.`, "Planification SMI", "error");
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

    // Détails du journal : mêmes règles de comptage que la liste (sous-volées exclues)
    const mainRows = Array.isArray(recordToDelete.minageRows) ? recordToDelete.minageRows.filter((r: any) => r && !isVoleeRow(r)) : [];
    const minageCount = mainRows.length;
    const totalMeterage = mainRows.reduce((acc: number, r: any) => acc + (Number(r.meterage) || 0), 0);
    const logDetails = `${minageCount} chantier${minageCount > 1 ? 's' : ''} de tir, ${toFixedFr(totalMeterage, 1)} m d'avancement`;

    try {
      // Fiche + lignes détaillées « planning » + trace du journal : un seul lot (tout ou rien).
      // Avant, la fiche partait d'abord puis le nettoyage « en arrière-plan » pouvait échouer et laisser des lignes
      // orphelines que la Production aurait continué à lire comme « prévu ».
      const planSnap = await getDocs(query(collection(db, 'planning'), where('date', '==', recordDate)));
      const ops: PlanOp[] = [
        { kind: 'delete', ref: doc(db, 'daily_planning_sheets', getDocId(activeSiteId, recordDate)) },
        ...planSnap.docs.map(d => ({ kind: 'delete', ref: d.ref }) as PlanOp),
        {
          kind: 'set',
          ref: doc(collection(db, 'deleted_plannings_log')),
          data: {
            date: recordDate,
            deletedBy: operatorEmail,
            deletedAt: serverIso(),
            details: `Suppression définitive du cahier : ${logDetails}`
          }
        }
      ];
      // Trace dans le même lot que la suppression (tout ou rien)
      const delAudit = planAuditOp(
        operatorEmail,
        'SUPPRESSION PLAN',
        'TOUS LES POSTES',
        recordDate,
        `Suppression définitive de toute la planification journalière du ${frDate(recordDate)}.`
      );
      ops.splice(1, 0, { kind: 'set', ref: delAudit.ref, data: delAudit.data });
      await commitPlanOps(ops);

      // anciennes demandes de déverrouillage de cette date : effacées aussi (sinon elles réapparaissent si la fiche est recréée)
      try {
        const reqSnap = await getDocs(collection(db, 'daily_planning_sheets', getDocId(activeSiteId, recordDate), 'modification_requests'));
        if (!reqSnap.empty) { const b = writeBatch(db); reqSnap.docs.forEach(d => b.delete(d.ref)); await b.commit(); }
      } catch (e) { console.warn('Demandes de déverrouillage non effacées :', e); }

      setIsDeleteModalOpen(false);
      setRecordToDelete(null);

      // Un brouillon local de cette date n'a plus lieu d'être
      try { localStorage.removeItem(`planning_draft_${recordDate}`); } catch (e) {}

      // La fiche supprimée est celle qui est ouverte : on recharge, sinon la grille garderait l'état « déjà enregistrée »
      // et « Valider » recréerait une fiche vide.
      if (recordDate === selectedDate) {
        await loadPlanningWorkbook();
      }

      notify({ type: 'success', title: 'Planification supprimée', message: `La planification du ${frDate(recordDate)} a été supprimée définitivement.` });

    } catch (err) {
      console.error("Erreur lors de la suppression de la planification :", err);
      safeAlert("La suppression a échoué : rien n'a été supprimé. Vérifiez la connexion puis recommencez.", "Planification SMI", "error");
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
      
      // Demande et trace : un seul lot (tout ou rien)
      const reqAudit = planAuditOp(
        email,
        'DEMANDE MODIFICATION',
        'TOUS LES POSTES',
        selectedDate,
        `Demande de modification soumise pour le ${frDate(selectedDate)}. Raison : ${requestReason}`
      );
      await commitPlanOps([
        {
          kind: 'set',
          ref: doc(subCollRef),
          data: {
            requestedBy: email,
            requestedByUid: uid,
            requestedAt: serverIso(),
            reason: requestReason,
            status: 'pending'
          }
        },
        { kind: 'set', ref: reqAudit.ref, data: reqAudit.data }
      ]);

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
  ].filter(r => !isVoleeRow(r) && r.chantierId && (r.minerMatricule || r.assistantMatricule))
   .reduce((sum, r) => sum + (Number(r.meterage) || 0), 0);

  const completenessStats = {
    minage: [
      ...(minageRowsByPost['Poste 1'] || []),
      ...(minageRowsByPost['Poste 2'] || []),
      ...(minageRowsByPost['Poste 3'] || [])
    ].filter(r => !isVoleeRow(r) && r.chantierId && (r.minerMatricule?.trim() || r.assistantMatricule?.trim())).length,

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
    ].filter(r => [r.treuilliste, r.equipier1, r.equipier2, r.equipier3, r.equipier4].some(m => (m || '').trim())).length,

    maintenance: [
      ...(maintenanceRowsByPost['Poste 1'] || []),
      ...(maintenanceRowsByPost['Poste 2'] || []),
      ...(maintenanceRowsByPost['Poste 3'] || [])
    ].filter(isFilledMaintenance).length,
  };

  // L'horloge n'est utile que si la fiche est validée ou qu'un déverrouillage est approuvé.
  const clockNeeded = (validationInfo?.status === 'valide' && !!validationInfo?.validatedAt) || modRequests.some(r => r.status === 'approved');
  clockNeededRef.current = clockNeeded;
  // Dès que l'horloge redevient utile, on la remet à l'heure tout de suite (jamais un verrou calculé sur une heure périmée).
  useEffect(() => { if (clockNeeded) setCurrentTime(serverNow()); }, [clockNeeded, validationInfo]);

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
            <Lock className="w-5 h-5 shrink-0 text-red-700" />
            <div>
              <span className="font-black text-red-800 uppercase text-[9px] tracking-widest block mb-0.5">
                Mois clôturé — Aucune modification possible
              </span>
              Cette fiche prépare le registre du {frDate(planningProductionDate)}, qui appartient au mois de {monthLabelFr(planningMonthKey)}. Ce mois a été clôturé{closedDateFormatted ? ` le ${closedDateFormatted}` : ''} par <strong>{monthClosureInfo?.closedBy || 'Administrateur'}</strong>. Pour le rouvrir, faites une demande depuis le Registre journalier (Clôture mensuelle) : la Direction ou le Superadmin l'approuve.
            </div>
          </div>
        </div>
      );
    }

    if (!isPlanningSavedInDb) return null;
    const todayStr = format(new Date(serverNow()), 'yyyy-MM-dd');
    const formattedDate = frDate(selectedDate);
    const preparedDay = frDate(planningProductionDate);

    // 1. Verrou Niveau 2 : validée depuis plus de 24 h et aucune réouverture approuvée en cours
    if (isLockedByNiveau2) {
      const valDateFormatted = validationInfo?.validatedAt 
        ? format(new Date(validationInfo.validatedAt), 'dd/MM/yyyy à HH:mm') 
        : '';
        
      const pendingReq = modRequests.find(r => r.status === 'pending');
      const rejectedReq = modRequests.find(r => r.status === 'rejected');

      return (
        <div className="p-[1.5px] bg-gradient-to-r from-red-600 via-amber-500 to-red-700 rounded-2xl mb-2.5 shadow-md">
          <div className="bg-red-50 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 text-red-950 text-[11px] font-medium leading-normal select-none">
            <div className="flex items-center gap-3">
              <Lock className="w-5 h-5 shrink-0 text-red-700" />
              <div>
                <span className="font-black text-red-800 uppercase text-[9px] tracking-widest block mb-0.5">Planification verrouillée — Niveau 2</span>
                Fiche validée le <strong>{valDateFormatted}</strong> par <strong>{validationInfo?.validatedBy || 'Administrateur'}</strong>. Toute modification requiert l'approbation de la Direction ou du Superadmin.
              </div>
            </div>
            
            <div className="flex flex-col items-stretch md:items-end gap-1.5 shrink-0">
              {pendingReq ? (
                <span className="text-amber-800 font-extrabold px-3 py-1.5 rounded-lg text-[9px] uppercase tracking-wide border border-amber-200 bg-amber-50 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" /> Demande de modification en attente d'approbation
                </span>
              ) : rejectedReq ? (
                <div className="flex flex-col items-stretch md:items-end gap-1">
                  <span className="text-red-800 font-extrabold px-3 py-1 bg-red-100 border border-red-200 rounded-lg text-[9px] uppercase tracking-wide flex items-center gap-1.5">
                    <XCircle className="w-3.5 h-3.5" /> Demande refusée par la Direction / le Superadmin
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
                  <Pencil className="w-3.5 h-3.5" /> Demander une modification
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    // 2. Fenêtre de réouverture approuvée en cours
    const activeReopenRequest = modRequests.find(r => {
      if (r.status !== 'approved') return false;
      const reopenUntilTime = r.reopenUntil ? new Date(r.reopenUntil).getTime() : 0;
      return reopenUntilTime > currentTime;
    });

    if (activeReopenRequest) {
      const diffMs = new Date(activeReopenRequest.reopenUntil).getTime() - currentTime;
      const diffMinutes = Math.max(0, Math.ceil(diffMs / 1000 / 60));
      const remainingLabel = diffMinutes >= 60
        ? `${Math.floor(diffMinutes / 60)} h ${String(diffMinutes % 60).padStart(2, '0')} min`
        : `${diffMinutes} min`;
      const expiryLabel = formatDateTimeFr(activeReopenRequest.reopenUntil);
      return (
        <div className="p-[1.5px] bg-gradient-to-r from-sky-400 via-[#ffd700] to-sky-500 rounded-2xl mb-2.5 shadow-md">
          <div className="bg-sky-50 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 text-sky-950 text-[11px] font-medium leading-normal">
            <div className="flex items-center gap-3">
              <LockOpen className="w-5 h-5 shrink-0 text-sky-700" />
              <div>
                <span className="font-black text-sky-700 uppercase text-[9px] tracking-widest block mb-0.5">Fenêtre temporaire de modification active</span>
                Planification réouverte temporairement par <strong>{activeReopenRequest.approvedByName || activeReopenRequest.approvedBy || 'la Direction'}</strong>.<br />
                Toutes les modifications sont autorisées et seront tracées. Cette autorisation expire le <strong>{expiryLabel}</strong> (24 h après l'approbation). Reste : <strong>{remainingLabel}</strong>.
              </div>
            </div>
            <span className="bg-sterile/10 text-sky-800 font-black px-3 py-1.5 rounded-lg text-[9.5px] uppercase border border-sterile/20 animate-pulse self-center flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5" /> Édition ré-autorisée ({remainingLabel})
            </span>
          </div>
        </div>
      );
    }

    // 3. Bandeau normal (fiche non verrouillée). La fiche datée S prépare le registre de production du jour S+1.
    let message = "";
    let StatusIcon = ClipboardList;
    if (selectedDate < todayStr) {
      message = `La fiche du ${formattedDate} (registre du ${preparedDay}) est déjà enregistrée. Toute modification sera tracée.`;
      StatusIcon = Archive;
    } else if (selectedDate === todayStr) {
      message = `Fiche du jour : elle prépare le registre de production du ${preparedDay}.`;
      StatusIcon = Zap;
    } else {
      message = `Fiche programmée à l'avance : elle prépare le registre de production du ${preparedDay}.`;
      StatusIcon = CalendarDays;
    }

    const isPast = selectedDate < todayStr;
    const bannerGradient = isPast ? "from-amber-300 to-amber-300" : "from-sky-300 to-sky-300";
    
    const bannerBgClass = isPast ? "bg-amber-50 text-amber-900" : "bg-sky-50 text-sky-950";
    const headerClass = isPast 
      ? "font-black text-amber-800 uppercase text-[8.5px] tracking-widest block mb-0.5"
      : "font-black text-sky-900 uppercase text-[8.5px] tracking-widest block mb-0.5";

    return (
      <div className={`p-px bg-gradient-to-r ${bannerGradient} rounded-2xl mb-2.5 shadow-sm`}>
        <div className={`${bannerBgClass} rounded-2xl p-3.5 flex items-center gap-3 text-[11px] font-medium leading-normal select-none`}>
          <StatusIcon className="w-4 h-4 shrink-0" />
          <div>
            <span className={headerClass}>Statut de la planification</span>
            {message}
          </div>
        </div>
      </div>
    );
  };

  // Matricules déjà planifiés dans la feuille (toutes postes/onglets) : les suggestions les proposent en dernier.
  const mobilisedMatriculesSet = new Set<string>(getMobilisedMatricules().map(m => m.matricule));

  return (
    <MobilisedMatriculesContext.Provider value={mobilisedMatriculesSet}>
    <div className="space-y-4">
      {/* Unified Header Banner with Banner excellence image */}
      <div 
        id="unified-planning-banner" 
        className="photo-banner p-3 sm:p-6 md:pt-11 md:pb-6 md:pl-14 md:pr-10 rounded-2xl sm:rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden flex flex-col items-center justify-center text-center gap-6 md:items-stretch md:text-left"
      >
        {/* Photo de la bannière (planification) + voile sombre */}
        <PhotoBannerBg name="planification" pos="78% 34%" />

        <div className="relative z-10 w-full flex flex-col items-center justify-center text-center gap-6 md:items-stretch md:text-left md:justify-between md:min-h-[364px]">
          {/* Centered Column: Header Title on One Line, Subtitle, Date & Shift controls */}
          <div className="flex flex-col justify-center items-center text-center space-y-3.5 max-w-3xl px-2 pl-6 sm:pl-12 lg:pl-16 mx-auto w-full md:items-start md:text-left md:mx-0 md:max-w-[620px] md:px-0 md:pl-0 lg:pl-0">
            {/* Upper Decorative Gold Line */}
            <div className="subtle-glow-line w-full opacity-80 md:w-[230px]" />
            
            {/* Premium Gold Shimmer Title - Pushed slightly right to avoid hiding the raw gold in the banner image */}
            <h1 className="gold-title my-1 select-none text-[15px] sm:text-lg md:text-xl lg:text-[23px] tracking-[0.06em] whitespace-normal sm:whitespace-nowrap leading-none text-center md:text-left md:text-[30px] md:leading-[1.05] md:whitespace-normal">
              PLANIFICATION<br className="hidden md:block" /> JOURNALIÈRE
            </h1>
            
            {/* Lower Decorative Gold Line */}
            <div className="subtle-glow-line w-full opacity-80 md:w-[230px]" />

            <button
              type="button"
              onClick={() => {
                try { sessionStorage.setItem('guide-open', 'pl-ouvrir'); } catch { /* sans stockage : le guide s'ouvre à la première leçon */ }
                window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: '/tutoriel' } }));
              }}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 hover:text-[#b8860b] hover:underline underline-offset-2 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" /> Aide : préparer et valider la planification
            </button>

            {/* Centered shift and date options paired inside harmonized Amber/Gold capsules */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1.5 w-full md:justify-start">
              <div className="inline-flex items-center gap-2 bg-amber-50/60 border border-amber-100/80 px-3 py-1.5 rounded-xl shadow-xs">
                <span className="text-[10px] font-black uppercase text-minage tracking-wider flex items-center gap-1">
                  <CalendarDays className="w-3.5 h-3.5" /> Plan théorique du :
                </span>
                {/* Date toujours affichée en jj/mm/aaaa (le champ natif suivrait la langue du navigateur) ;
                    le sélecteur natif reste dessous, invisible, pour choisir la date. */}
                <label className="pb-keep relative inline-flex items-center gap-1.5 bg-white hover:bg-amber-50/30 text-slate-950 font-extrabold text-[12px] border border-amber-200 rounded-lg px-2.5 py-1 cursor-pointer transition-colors focus-within:ring-1 focus-within:ring-[#b8860b]/30">
                  <span className="font-mono">{frDate(selectedDate)}</span>
                  <CalendarDays className="w-3.5 h-3.5 text-minage" />
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={e => { if (e.target.value) requestDateChange(e.target.value); }}
                    onClick={e => { try { (e.currentTarget as any).showPicker?.(); } catch { /* navigateur sans showPicker */ } }}
                    aria-label="Date du planning"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </label>
                <span className="text-[10px] font-bold text-amber-900/80 tracking-normal">
                  prépare le registre du <strong className="font-black text-amber-950">{frDate(planningProductionDate)}</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Centered Controls Row: View toggles & Quick action items */}
          <div className="flex flex-wrap items-center justify-center gap-4 w-full mx-auto md:justify-between md:flex-nowrap md:items-end">
            {/* Top view switcher buttons - Premium Amber styling */}
            <div className="flex gap-1 p-1 bg-slate-100 rounded-xl w-full max-w-xs border border-slate-200 shadow-xs justify-center md:shrink-0 md:w-[320px]">
                <button 
                  onClick={() => setViewMode('sheet')}
                  className={`flex-1 px-4 py-1.5 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all text-center cursor-pointer ${
                    viewMode === 'sheet' 
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' 
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                  }`}
                >
                  <span className="inline-flex items-center justify-center gap-1.5"><Grid3X3 className="w-3.5 h-3.5" /> Planification</span>
                </button>
                <button 
                  onClick={() => setViewMode('history')}
                  className={`flex-1 px-4 py-1.5 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all text-center cursor-pointer ${
                    viewMode === 'history' 
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' 
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                  }`}
                >
                  <span className="inline-flex items-center justify-center gap-1.5"><BookOpen className="w-3.5 h-3.5" /> Cahiers{historyWanted ? ` (${planningsHistory.length})` : ''}</span>
                </button>
              </div>

              {/* Bottom action buttons aligned perfectly at the bottom */}
              {viewMode === 'sheet' && (
                <div className="flex flex-wrap justify-center lg:justify-end gap-1.5 w-full items-center mt-auto md:w-auto md:flex-1 md:justify-end">
                  {lastAutosaveTime && (
                    <span className="text-[8.5px] text-slate-400 font-medium select-none mr-2 inline-flex items-center gap-1">
                      <HardDrive className="w-3 h-3" /> Brouillon local sauvé à {format(lastAutosaveTime, 'HH:mm')}
                    </span>
                  )}
                  <button
                    onClick={() => setIsAuditDrawerOpen(true)}
                    className="bg-slate-50 hover:bg-amber-50/50 text-slate-800 hover:text-minage border border-slate-200 hover:border-amber-200 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                    title="Consulter le registre d'audit et historique des événements"
                  >
                    <ScrollText className="w-3.5 h-3.5" /> Traces d'audit
                  </button>
                  <ExcelExportButton
                    selectedDate={selectedDate}
                    minageRowsByPost={minageRowsByPost}
                    deblayageRowsByPost={deblayageRowsByPost}
                    extractionRowsByPost={extractionRowsByPost}
                    maintenanceRowsByPost={maintenanceRowsByPost}
                    boulonnageRowsByPost={boulonnageRowsByPost}
                    sectorChiefs={sectorChiefs}
                    sectorBoutefeus={sectorBoutefeus}
                    chantiers={chantiers}
                    employees={employees}
                  />
                  <button
                    type="button"
                    onClick={generatePrintSheet}
                    disabled={generatingPrint || loading}
                    className="bg-white hover:bg-amber-50/50 text-slate-800 hover:text-minage border border-slate-200 hover:border-amber-200 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all flex items-center gap-1 shadow-xs font-sans cursor-pointer disabled:opacity-50"
                    title="Fiche A4 des 3 postes, prête à imprimer (PDF)"
                  >
                    <Printer className="w-3.5 h-3.5 text-minage" /> {generatingPrint ? 'Préparation…' : 'Fiche A4 (PDF)'}
                  </button>
                  <button
                    onClick={triggerDuplicatePreviousDay}
                    disabled={isLockedByNiveau2 || isMonthClosedForPlanning || loading || !!loadError}
                    className={`border px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all flex items-center gap-1 shadow-xs font-sans ${isLockedByNiveau2 || isMonthClosedForPlanning ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60' : 'bg-amber-50 hover:bg-amber-100/70 text-amber-800 border-amber-200/80 cursor-pointer'}`}
                    title="Dupliquer la planification complète du jour précédent J-1"
                  >
                    <Copy className="w-3 h-3 text-amber-600" /> Dupliquer J-1
                  </button>

                  <button
                    onClick={requestReload}
                    className="bg-slate-50 hover:bg-amber-50/50 text-slate-800 hover:text-minage border border-slate-200 hover:border-amber-200 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all flex items-center gap-1 cursor-pointer"
                    title="Réinitialiser ou recharger depuis le cloud"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-minage" /> Recharger
                  </button>
                  <button
                    onClick={savePlanningWorkbook}
                    disabled={saveStatus === 'saving' || isLockedByNiveau2 || isMonthClosedForPlanning || loading || !!loadError}
                    className={`font-black px-4 py-1.5 rounded-lg text-[9.5px] uppercase tracking-wider flex items-center gap-2 transition-all shadow-md active:translate-y-px hover:scale-[1.02] active:scale-[0.98] ${
                      isLockedByNiveau2 || isMonthClosedForPlanning
                        ? 'bg-slate-200 text-slate-400 border border-slate-200 cursor-not-allowed opacity-60' 
                        : 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] hover:from-[#a07409] hover:to-[#e5bf4e] text-slate-950 cursor-pointer border border-minage/30'
                    }`}
                    title="Graver le planning : enregistrement officiel de la fiche"
                  >
                    <Save className="w-3.5 h-3.5" /> 
                    {saveStatus === 'saving' ? '...' : saveStatus === 'saved' ? 'Enregistré !' : 'Graver le planning'}
                  </button>
                  {isPlanningSavedInDb && (!validationInfo || validationInfo.status !== 'valide') && !isMonthClosedForPlanning && (
                    <button
                      onClick={validatePlanningWorkbook}
                      disabled={saveStatus === 'saving' || loading || !!loadError}
                      className="bg-emerald-700 hover:bg-emerald-800 text-white font-black px-3.5 py-1.5 rounded-lg text-[9px] uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-sm active:translate-y-px cursor-pointer"
                      title="Valider officiellement cette planification"
                    >
                      <Check className="w-3.5 h-3.5" /> Valider
                    </button>
                  )}
                  {validationInfo?.status === 'valide' && (
                    <div className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase flex items-center gap-1.5 shadow-sm select-none">
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>
                        Validée {validationInfo.validatedAt ? (() => {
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
          Chargement de la planification...
        </div>
      ) : viewMode === 'sheet' && loadError ? (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-8 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
          <p className="text-[12px] font-bold text-red-900 max-w-xl mx-auto leading-relaxed">{loadError}</p>
          <button
            type="button"
            onClick={loadPlanningWorkbook}
            className="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white font-black px-4 py-2 rounded-xl text-[10px] uppercase tracking-wider cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Réessayer
          </button>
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
                    <strong className="text-amber-700 font-black uppercase text-[8px] tracking-wider inline-flex items-center gap-1"><Lock className="w-2.5 h-2.5" /> Validée et verrouillée</strong> — <strong className="text-slate-800 font-extrabold">{validationInfo.validatedBy || 'Administrateur'}</strong> {validationInfo.validatedAt ? (() => {
                      try { return `· ${format(new Date(validationInfo.validatedAt), 'dd/MM/yyyy à HH:mm')}`; } catch { return ''; }
                    })() : ''}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* SPREADSHEET WORKSPACE */}
          <div className="w-full space-y-4 bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
            
            {draftAvailable && !isMonthClosedForPlanning && !isLockedByNiveau2 && (
              <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4 text-amber-900 text-[11px] font-medium select-none w-full shadow-sm animate-fade-in mb-3">
                <div className="flex items-center gap-3">
                  <HardDrive className="w-5 h-5 shrink-0 text-amber-700" />
                  <div>
                    <span className="font-black text-amber-800 uppercase text-[9px] tracking-widest block mb-0.5">
                      Brouillon local non enregistré disponible
                    </span>
                    Un brouillon non enregistré existe pour le {frDate(selectedDate)} (sauvegardé le {format(new Date(draftAvailable.savedAt), 'dd/MM/yyyy à HH:mm')}). Voulez-vous le restaurer ?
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
              <div className="p-[1.5px] bg-gradient-to-r from-[#ffd700] via-[#f59e0b] to-[#b8860b] rounded-2xl shadow-[0_4px_24px_rgba(148,163,184,0.06)] backdrop-blur-md">
                <div className="flex overflow-x-auto sm:flex-wrap items-center justify-start sm:justify-center bg-white/95 rounded-2xl p-1.5 sm:p-2.5 gap-1.5 select-none scrollbar-thin">
                  {[
                    { 
                      id: 'minage', 
                      label: '1 · Forage et minage', 
                      icon: Hammer,
                      activeClass: 'border-red-200 bg-red-50 text-red-700 shadow-[0_4px_12px_rgba(220,38,38,0.08)]', 
                      inactiveClass: 'text-slate-500 hover:text-red-700 hover:bg-red-50/40 hover:border-red-100',
                      glowDot: 'bg-red-600 shadow-[0_0_8px_rgba(220,38,38,0.5)]'
                    },
                    { 
                      id: 'deblayage', 
                      label: '2 · Déblayage', 
                      icon: Tractor,
                      activeClass: 'border-sky-200 bg-sky-50 text-sky-600 shadow-[0_4px_12px_rgba(14,165,233,0.08)]', 
                      inactiveClass: 'text-slate-500 hover:text-sky-600 hover:bg-sky-50/40 hover:border-sky-100',
                      glowDot: 'bg-sky-500 shadow-[0_0_8px_rgba(14,165,233,0.5)]'
                    },
                    { 
                      id: 'boulonnage', 
                      label: '3 · Travaux annexes', 
                      icon: ShieldCheck,
                      activeClass: 'border-amber-200 bg-amber-50/80 text-amber-700 shadow-[0_4px_12px_rgba(217,119,6,0.1)]', 
                      inactiveClass: 'text-slate-500 hover:text-amber-700 hover:bg-amber-50/40 hover:border-amber-100',
                      glowDot: 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.6)]'
                    },
                    { 
                      id: 'extraction', 
                      label: '4 · Extraction', 
                      icon: Train,
                      activeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700 shadow-[0_4px_12px_rgba(5,150,105,0.08)]', 
                      inactiveClass: 'text-slate-500 hover:text-emerald-700 hover:bg-emerald-50/40 hover:border-emerald-100',
                      glowDot: 'bg-emerald-600 shadow-[0_0_8px_rgba(5,150,105,0.5)]'
                    },
                    { 
                      id: 'maintenance', 
                      label: '5 · Maintenance', 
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
                <div className="h-[2.5px] w-full max-w-xl rounded-full bg-gradient-to-r from-transparent via-[#ffd700] via-[#f59e0b] via-[#b8860b] to-transparent shadow-[0_1px_8px_rgba(255,215,0,0.45)]" />
              </div>
            </div>

            <fieldset key={`${selectedDate}-${isLockedByNiveau2}-${isMonthClosedForPlanning}`} disabled={isLockedByNiveau2 || isMonthClosedForPlanning} className={(isLockedByNiveau2 || isMonthClosedForPlanning) ? "pointer-events-none opacity-90 select-none cursor-not-allowed" : ""}>
            {/* SHEET 1: BLASTING & MINAGE INTERACTIVE EXCEL GRID (3 SHIFTS VERTICALLY STACKED) */}
            {activeSheetTab === 'minage' && (
              <div className="space-y-8">
                {(() => {
                  const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
                  const postHoursLabels: Record<string, string> = {
                    'Poste 1': '07h - 14h',
                    'Poste 2': '15h - 22h',
                    'Poste 3': '23h - 06h'
                  };

                  return posts.map(p => {
                    const rowsForPost = minageRowsByPost[p] || [];
                    const lineNo = displayLineNumbers(rowsForPost);
                    const SECTOR_ORDER = ['Imiter 1', 'Imiter 2', 'Imiter Est', 'Autres / Non classés'];

                    return (
                      <div key={p} className="p-[1.5px] bg-gradient-to-r from-[#ffd700] via-[#f59e0b] to-[#b8860b] rounded-2xl shadow-sm">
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
                          {/* Total du poste, en un coup d'œil */}
                          {(() => {
                            const t = explosifsTotauxParPoste[p];
                            if (!t || t.chantiers === 0) return <span className="mt-1.5 text-[10.5px] font-bold text-slate-400">Aucun chantier planifié</span>;
                            return (
                              <span className="mt-1.5 inline-flex flex-wrap items-center justify-center gap-x-2 text-[10.5px] font-bold text-slate-600 bg-amber-50/70 border border-amber-200 rounded-full px-3 py-0.5">
                                <span>{t.chantiers} chantier{t.chantiers > 1 ? 's' : ''}</span>
                                <span className="text-amber-300">·</span>
                                <span className="font-mono font-black text-blue-700">{toFixedFr(t.meters, 1)} m</span>
                                <span className="text-amber-300">·</span>
                                <span className="font-mono font-black text-minage">{fmtKg(t.anfo)} kg ANFO</span>
                                <span className="text-amber-300">·</span>
                                <span className="font-mono font-black text-slate-700">{fmtTovexKg(t.tovex)} kg Tovex</span>
                                <span className="text-amber-300">·</span>
                                <span className="font-mono font-black text-slate-700">{t.amorces} amorce{t.amorces > 1 ? 's' : ''}</span>
                              </span>
                            );
                          })()}
                          
                          {/* Option B: Max right Add Bolting Station Dropdown */}
                          <div className="relative sm:absolute right-0 sm:top-1/2 sm:-translate-y-1/2 flex items-center gap-2 mt-2 sm:mt-0">
                            <span className="text-[9.5px] font-black text-slate-400 uppercase tracking-wider hidden md:inline-flex items-center gap-1"><ShieldCheck className="w-3 h-3" /> Ajouter un travail annexe :</span>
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
                              <option value="" disabled className="text-slate-500 font-extrabold">Choisir le secteur</option>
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
                                <th className="p-3 min-w-[118px] border-r border-slate-700/40 text-amber-200 font-black tracking-[0.08em]">Type d'avancement</th>
                                <th className="p-3 min-w-[144px] border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Mineur (matricule / nom)</th>
                                <th className="p-3 min-w-[144px] border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Aide-mineur</th>
                                <th className="p-3 border-r border-slate-700/40 w-20 text-center text-slate-300 font-semibold">Section</th>
                                <th className="p-3 border-r border-slate-700/40 w-24 text-center text-slate-300 font-semibold">Type de barre</th>
                                <th className="p-3 border-r border-slate-700/40 w-20 text-center text-amber-200 font-black">Métrage planifié</th>
                                <th className="p-3 border-r border-slate-700/40 w-16 text-center text-slate-300 font-semibold">Trous prévus</th>
                                <th className="p-3 border-r border-slate-700/40 w-16 text-center text-amber-200 font-black">ANFO <span className="normal-case">(kg)</span></th>
                                <th className="p-3 border-r border-slate-700/40 w-16 text-center text-slate-300 font-semibold">Tovex <span className="normal-case">(kg)</span></th>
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
                                    <tr className="bg-[#FFF8E1] border-t-[3px] border-b border-t-[#D9B45A] border-b-[#E8D9A8] select-none">
                                      <td colSpan={12} className="py-2.5 px-3">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                          <div className="flex flex-wrap items-center gap-2">
                                            {(() => {
                                              const style = getSectorBadgeStyles(sec);
                                              return (
                                                <span className={`inline-flex items-center gap-2 px-3 py-1 text-[10px] font-extrabold uppercase rounded-lg ${style.bg}`}>
                                                  <span className={`w-2 h-2 rounded-full ${style.dot}`} />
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
                                              + Ajouter une ligne
                                            </button>

                                            {/* Sector Chief Selection */}
                                            {sec !== 'Autres / Non classés' && (
                                              <div className="flex items-center gap-2 bg-white border border-slate-200 px-3 py-1 rounded-lg shadow-sm">
                                                <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest inline-flex items-center gap-1">
                                                  <UserCheck className="w-3 h-3" /> {p === 'Poste 1' ? 'Responsable de secteur' : 'Chef de poste'} :
                                                </span>
                                                <div className="w-56 text-black font-semibold text-[10.5px]">
                                                  <MatriculeAutocomplete
                                                    onKeyDown={handleKeyDown}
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
                                                    placeholder="Matricule du chef…"
                                                  />
                                                </div>
                                              </div>
                                            )}

                                            {/* Sector Boutefeu Selection — disponible sur tous les postes.
                                                Le Poste 3 n'a normalement pas de boutefeu, mais si le donneur
                                                d'ordre l'exige le champ reste saisissable (et facultatif). */}
                                            {sec !== 'Autres / Non classés' && (
                                              <div className="flex items-center gap-2 bg-amber-50/75 border border-amber-200 px-3 py-1 rounded-lg shadow-sm">
                                                <span className="text-[9px] font-black text-amber-800 uppercase tracking-widest flex items-center gap-1 select-none">
                                                  <Bomb className="w-3 h-3" /> Boutefeu{p === 'Poste 3' ? ' (facultatif)' : ''} :
                                                </span>
                                                <div className="w-56 text-black font-semibold text-[10.5px]">
                                                  <MatriculeAutocomplete
                                                    onKeyDown={handleKeyDown}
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
                                                    placeholder={p === 'Poste 3' ? 'Boutefeu (si exigé)…' : 'Matricule du boutefeu…'}
                                                  />
                                                </div>
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                      </td>
                                    </tr>

                                    {/* Group matching rows */}
                                    {sectorRowsWithIdx.map(({ row, idx: flatIdx }, sIdx) => {
                                      // Minage : seulement les chantiers qui ont au moins un type d'avancement (pas les chantiers de travaux annexes seuls)
                                      const options = chantiers.filter(c => (sec === 'Autres / Non classés' || isSectorMatching(c.sector, sec)) && chantierAdvanceTypes(c).length > 0);
                                      const hasChantier = options.some(o => o.id === row.chantierId);
                                      const fallbackChantier = row.chantierId && !hasChantier ? (chantiersById.get(row.chantierId) || null) : null;

                                      // Evaluate row span dynamically for miner, assistant, rounds, and meters columns
                                      const isChild = isVoleeRow(row);
                                      let rowSpan = 1;
                                      if (!isChild) {
                                        let nextIdx = sIdx + 1;
                                        while (
                                          nextIdx < sectorRowsWithIdx.length &&
                                          (sectorRowsWithIdx[nextIdx].row as any).remarks &&
                                          (sectorRowsWithIdx[nextIdx].row as any).remarks.includes('(Volée')
                                        ) {
                                          rowSpan++;
                                          nextIdx++;
                                        }
                                      }

                                      return (
                                        <tr 
                                          key={(row as any)._rk || flatIdx}
                                          className="border-b border-slate-300 even:bg-slate-50/70 hover:bg-amber-50/50 focus-within:bg-amber-50/70"
                                        >
                                          {/* Line Index & Delete Action */}
                                          <td className="p-1 px-1.5 border-r border-slate-300 text-center text-[10.5px] text-slate-500 font-mono w-8 select-none relative group bg-slate-50 sticky left-0 z-20">
                                            <span className="group-hover:opacity-0 transition-opacity">{lineNo.get(flatIdx) ?? flatIdx + 1}</span>
                                            {isMinageRowRemovable(p, flatIdx) && (
                                              <button
                                                type="button"
                                                onClick={() => deleteMinageRowAt(p, flatIdx)}
                                                className="absolute inset-x-0.5 top-0.5 bottom-0.5 bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded cursor-pointer text-[10.5px] font-black border-none outline-none"
                                                title="Retirer cette ligne"
                                              ><Trash2 className="w-3 h-3" /></button>
                                            )}
                                          </td>

                                          {/* Chantier dropdown selection */}
                                          <td className="p-1 border-r border-slate-300 min-w-[124px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40 sticky left-8 z-20 bg-white shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">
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

                                          {/* Type d'avancement : types du chantier ; un seul → rempli automatiquement */}
                                          <td className={`p-1 border-r border-slate-300 min-w-[118px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset ${row.chantierId && !row.advanceType ? 'bg-red-50' : ''}`}>
                                            {(() => {
                                              const ch = chantiersById.get(row.chantierId);
                                              const types = ch ? chantierAdvanceTypes(ch) : [];
                                              const list = row.advanceType && !types.includes(row.advanceType as AdvanceType) ? [row.advanceType as AdvanceType, ...types] : types;
                                              return (
                                                <select
                                                  value={row.advanceType || ''}
                                                  disabled={!row.chantierId}
                                                  onChange={e => updateMinageCell(p, flatIdx, 'advanceType', e.target.value)}
                                                  onKeyDown={handleKeyDown}
                                                  className={`w-full bg-transparent border-0 font-bold p-0.5 text-[11px] outline-none ${row.chantierId && !row.advanceType ? 'text-red-700' : 'text-slate-800'}`}
                                                  title={row.chantierId && !row.advanceType ? "Type d'avancement à choisir" : undefined}
                                                >
                                                  <option value="">{row.chantierId ? 'À choisir' : '—'}</option>
                                                  {list.map(t => <option key={t} value={t}>{t}</option>)}
                                                </select>
                                              );
                                            })()}
                                          </td>

                                          {/* Mineur */}
                                          {!isChild && (
                                            <td rowSpan={rowSpan} className="p-0.5 border-r border-slate-300 min-w-[180px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40 align-middle">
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
                                            <td rowSpan={rowSpan} className="p-0.5 border-r border-slate-300 min-w-[180px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40 align-middle">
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
                                          <td className="p-1 border-r border-slate-300 w-20 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                            <select
                                              value={row.gallerySize === null || row.gallerySize === undefined ? '' : String(row.gallerySize)}
                                              onChange={e => updateMinageCell(p, flatIdx, 'gallerySize', e.target.value === '' ? null : Number(e.target.value))}
                                              onKeyDown={handleKeyDown}
                                              className="w-full bg-transparent border-none text-center outline-none font-bold text-slate-800 text-[11px]"
                                            >
                                              <option value="">—</option>
                                              <option value="4">4 m²</option>
                                              <option value="9">9 m²</option>
                                              <option value="12">12 m²</option>
                                            </select>
                                          </td>

                                          {/* Type Barre */}
                                          {!isChild && (
                                            <td rowSpan={rowSpan} className="p-1 border-r border-slate-300 w-24 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40 align-middle">
                                              {(() => {
                                                // Barres du type (Administration) ; une barre déjà enregistrée hors liste reste affichée.
                                                const bars: BarType[] = row.advanceType ? [...allowedBars(row.advanceType as AdvanceType)] : [...ALL_BARS];
                                                const cur = parseBar(row.barType);
                                                if (cur && !bars.includes(cur)) bars.push(cur);
                                                return (
                                                  <select onKeyDown={handleKeyDown}
                                                    value={cur || ''}
                                                    onChange={e => updateMinageCell(p, flatIdx, 'barType', e.target.value)}
                                                    className="w-full bg-transparent border-none text-center outline-none font-bold text-slate-800 text-[11px]"
                                                  >
                                                    {!cur && <option value="">—</option>}
                                                    {bars.map(b => <option key={b} value={b}>{barLabelOf(b)}</option>)}
                                                  </select>
                                                );
                                              })()}
                                            </td>
                                          )}

                                          {/* Mètres prévus */}
                                          {!isChild && (
                                            <td rowSpan={rowSpan} className="p-1 border-r border-slate-300 w-20 text-center font-mono font-extrabold text-blue-600 bg-slate-50/80 select-none align-middle animate-fade-in">
                                              {row.chantierId ? `${toFixedFr(row.meterage, 1)} m` : <span className="text-slate-400 font-bold">—</span>}
                                            </td>
                                          )}

                                              {/* Trous prévus */}
                                              <td className="p-1 border-r border-slate-300 w-16 text-center relative group/trous focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                                {row.explosivesManualOverride ? (
                                                  <div className="flex items-center justify-center gap-1">
                                                    <input
                                                      type="number"
                                                      min={0}
                                                      value={row.plannedHoles ?? ''}
                                                      onChange={e => updateMinageCell(p, flatIdx, 'plannedHoles', Number(e.target.value))}
                                                      onKeyDown={handleKeyDown}
                                                      className="w-full bg-transparent text-center font-mono font-bold text-[11px] outline-none border-none py-0.5 text-red-600"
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
                                                    <span className="inline-flex items-center gap-1"><Info className="w-3 h-3" /> Spécifications de tir et de forage</span>
                                                  </div>
                                                  <p className="font-semibold leading-relaxed text-slate-200">
                                                    {(() => {
                                                      // Théorique de l'Administration : type d'avancement × section × barre
                                                      const secM2 = parseSection(row.gallerySize);
                                                      const bar = parseBar(row.barType);
                                                      const t = row.advanceType && secM2 && bar ? theoreticalExplosives(row.advanceType as AdvanceType, secM2, bar) : null;
                                                      if (!t) return <>Pas d'explosifs théoriques pour cette ligne (type d'avancement, section ou barre non renseigné, ou combinaison non réglée dans l'Administration).</>;
                                                      return (
                                                        <>Théorique par volée pour <strong className="text-white">{row.advanceType}, {secM2} m², barre {barLabelOf(bar!)}</strong> : <strong className="text-white font-black">{t.trous} trous</strong>, <strong className="text-sterile font-black">{t.amorces} amorces</strong>, {toFixedFr(t.tovexKg, 1)} kg de Tovex et {toFixedFr(t.anfoKg, 1)} kg d'ANFO (réglables dans l'Administration).</>
                                                      );
                                                    })()}
                                                  </p>
                                                  <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-950"></div>
                                                </div>
                                              </td>

                                              {/* ANFO */}
                                              <td className="p-1 border-r border-slate-300 w-16 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                                {row.explosivesManualOverride ? (
                                                  <div className="flex items-center justify-center gap-1">
                                                    <input
                                                      type="number"
                                                      min={0}
                                                      value={row.anfo ?? ''}
                                                      onChange={e => updateMinageCell(p, flatIdx, 'anfo', Number(e.target.value))}
                                                      onKeyDown={handleKeyDown}
                                                      className="w-full bg-transparent text-center font-mono font-bold text-[11px] outline-none border-none py-0.5 text-red-600"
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
                                                    {row.anfo === null || row.anfo === undefined ? '' : fmtKg(row.anfo)}
                                                  </div>
                                                )}
                                              </td>

                                              {/* Tovex */}
                                              <td className="p-1 border-r border-slate-300 w-16 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                                {row.explosivesManualOverride ? (
                                                  <div className="flex items-center justify-center gap-1">
                                                    <input
                                                      type="number"
                                                      step="0.1"
                                                      min={0}
                                                      value={row.tovex ?? ''}
                                                      onChange={e => updateMinageCell(p, flatIdx, 'tovex', Number(e.target.value))}
                                                      onKeyDown={handleKeyDown}
                                                      className="w-full bg-transparent text-center font-mono font-bold text-[11px] outline-none border-none py-0.5 text-red-600"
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
                                                    {row.tovex === null || row.tovex === undefined ? '' : fmtTovexKg(row.tovex)}
                                                  </div>
                                                )}
                                              </td>

                                              {/* Amorces */}
                                              <td className="p-1 border-r border-slate-300 w-16 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                                {row.explosivesManualOverride ? (
                                                  <div className="flex items-center justify-center gap-1">
                                                    <input
                                                      type="number"
                                                      min={0}
                                                      value={row.amorces ?? ''}
                                                      onChange={e => updateMinageCell(p, flatIdx, 'amorces', Number(e.target.value))}
                                                      onKeyDown={handleKeyDown}
                                                      className="w-full bg-transparent text-center font-mono font-bold text-[11px] outline-none border-none py-0.5 text-red-600"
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
                                                    {row.amorces}
                                                  </div>
                                                )}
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
                            <span className="text-[10px] font-black uppercase text-slate-500 tracking-[0.08em] inline-flex items-center gap-1.5"><Bomb className="w-3.5 h-3.5" /> Bilan estimé des explosifs — {p}</span>
                          </div>
                          <div className="flex flex-col sm:flex-row items-stretch rounded-xl border border-slate-200 overflow-hidden bg-white">
                            {/* ANFO — dominant */}
                            <div className="flex-[1.4] px-4 py-3 border-b sm:border-b-0 sm:border-r border-slate-300 flex flex-col justify-center bg-amber-50/40">
                              <span className="text-[8.5px] font-black uppercase text-slate-400 tracking-[0.1em]">ANFO</span>
                              <span className="stat-num text-xl font-black text-minage leading-tight mt-0.5">
                                {fmtKg(explosifsTotauxParPoste[p]?.anfo || 0)}<span className="text-xs text-slate-400 font-bold"> kg</span>
                              </span>
                            </div>
                            {/* Tovex & Amorces — secondaires */}
                            <div className="flex-1 px-4 py-3 flex flex-col justify-center gap-2">
                              <div className="flex items-baseline justify-between">
                                <span className="text-[9px] font-bold uppercase text-slate-500 tracking-wider">Tovex</span>
                                <span className="stat-num text-sm font-black text-slate-800">{fmtTovexKg(explosifsTotauxParPoste[p]?.tovex || 0)}<span className="text-[10px] text-slate-400 font-bold"> kg</span></span>
                              </div>
                              <div className="flex items-baseline justify-between border-t border-slate-100 pt-1.5">
                                <span className="text-[9px] font-bold uppercase text-slate-500 tracking-wider">Amorces / Détonateurs</span>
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
                  const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
                  const postHoursLabels: Record<string, string> = {
                    'Poste 1': '07h - 14h',
                    'Poste 2': '15h - 22h',
                    'Poste 3': '23h - 06h'
                  };

                  return posts.map(p => {
                    const rowsForPost = deblayageRowsByPost[p] || [];
                    const lineNo = displayLineNumbers(rowsForPost);
                    const SECTOR_ORDER = ['Imiter 1', 'Imiter 2', 'Imiter Est', 'Autres / Non classés'];

                    return (
                      <div key={p} className="p-[1.5px] bg-gradient-to-r from-[#ffd700] via-[#f59e0b] to-[#b8860b] rounded-2xl shadow-sm">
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
                                <th className="p-3 min-w-[160px] border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Conducteur d'engin (matricule / nom)</th>
                                <th className="p-3 border-r border-slate-700/40 min-w-[140px] text-slate-300 font-semibold tracking-[0.08em]">Machine / Engin</th>
                                <th className="p-3 border-r border-slate-700/40 w-20 text-center text-slate-300 font-semibold">Godets planifiés</th>
                                <th className="p-3 border-r border-slate-700/40 w-24 text-center text-amber-200 font-black">Volume estimé <span className="normal-case">(m³)</span></th>
                                <th className="p-3 text-center w-24 text-slate-300 font-semibold">Heures de travail</th>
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
                                    <tr className="bg-[#FFF8E1] border-t-[3px] border-b border-t-[#D9B45A] border-b-[#E8D9A8] select-none">
                                      <td colSpan={7} className="py-2 px-3">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                          <div className="flex flex-wrap items-center gap-2">
                                            {(() => {
                                              const style = getSectorBadgeStyles(sec);
                                              return (
                                                <span className={`inline-flex items-center gap-2 px-3 py-1 text-[10px] font-extrabold uppercase rounded-lg ${style.bg}`}>
                                                  <span className={`w-2 h-2 rounded-full ${style.dot}`} />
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
                                              + Ajouter une ligne
                                            </button>

                                            <button
                                              type="button"
                                              onClick={() => addStockRowToDeblayageSector(p, sec)}
                                              className="text-[9px] font-black text-amber-950 hover:bg-amber-200 bg-amber-100 border border-amber-200 px-2.5 py-1.5 rounded transition-all cursor-pointer flex items-center gap-1 uppercase tracking-wider"
                                              title={`Ajouter un déblayage de stock à ${sec}`}
                                            >
                                              <Package className="w-3 h-3" /> + Stock manuel
                                            </button>
                                            {sec === 'Imiter Est' && (
                                              <>
                                                <button
                                                  type="button"
                                                  onClick={() => addGoulouteRowToDeblayageSector(p)}
                                                  className="text-[9px] font-black text-sky-950 hover:bg-sky-200 bg-sky-100 border border-sky-200 px-2.5 py-1.5 rounded transition-all cursor-pointer flex items-center gap-1 uppercase tracking-wider"
                                                  title="Ajouter une ligne Remplissage de la goulotte (Imiter Est Bure)"
                                                >
                                                  <Waves className="w-3 h-3" /> + Goulotte
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => addFosseRowToDeblayageSector(p)}
                                                  className="text-[9px] font-black text-purple-950 hover:bg-purple-200 bg-purple-100 border border-purple-200 px-2.5 py-1.5 rounded transition-all cursor-pointer flex items-center gap-1 uppercase tracking-wider"
                                                  title="Ajouter une ligne Déblayage de la fosse (Imiter Est Bure)"
                                                >
                                                  <ArrowDownToLine className="w-3 h-3" /> + Fosse
                                                </button>
                                              </>
                                            )}
                                          </div>
                                        </div>
                                      </td>
                                    </tr>

                                    {/* Sector matching rows */}
                                    {sectorRowsWithIdx.map(({ row, idx: flatIdx }) => {
                                      const options = chantiers.filter(c => sec === 'Autres / Non classés' || isSectorMatching(c.sector, sec));
                                      const hasChantier = options.some(o => o.id === row.chantierId);
                                      const fallbackChantier = row.chantierId && !hasChantier ? (chantiersById.get(row.chantierId) || null) : null;

                                      return (
                                        <tr 
                                          key={(row as any)._rk || flatIdx}
                                          className="border-b border-slate-300 even:bg-slate-50/70 hover:bg-amber-50/50 focus-within:bg-amber-50/70"
                                        >
                                          {/* Line Index & Trash */}
                                          <td className="p-1 px-1.5 border-r border-slate-300 text-center text-[10.5px] text-slate-500 font-mono w-8 select-none relative group bg-slate-50 sticky left-0 z-20">
                                            <span className="group-hover:opacity-0 transition-opacity">{lineNo.get(flatIdx) ?? flatIdx + 1}</span>
                                            {isDeblayageRowRemovable(p, flatIdx) && (
                                              <button
                                                type="button"
                                                onClick={() => deleteDeblayageRowAt(p, flatIdx)}
                                                className="absolute inset-x-0.5 top-0.5 bottom-0.5 bg-red-100 hover:bg-red-200 text-red-600 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded cursor-pointer text-[10.5px] font-black border-none outline-none"
                                                title="Retirer cette ligne"
                                              ><Trash2 className="w-3 h-3" /></button>
                                            )}
                                          </td>

                                          {/* Chantier dropdown selection */}
                                          <td className="p-1 border-r border-slate-300 min-w-[124px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40 sticky left-8 z-20 bg-white shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">
                                            {row.chantierId?.startsWith('stock_') ? (
                                              <div className="flex items-center gap-1.5 w-full">
                                                <button
                                                  type="button"
                                                  onClick={() => updateDeblayageCell(p, flatIdx, 'chantierId', '')}
                                                  className="text-[8.5px] bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-900 font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0 transition-all cursor-pointer select-none"
                                                  title="Revenir à un chantier standard"
                                                >
                                                  Retirer stock
                                                </button>
                                                <input
                                                  type="text"
                                                  value={row.chantierId.replace('stock_', '')}
                                                  onChange={e => updateDeblayageCell(p, flatIdx, 'chantierId', 'stock_' + e.target.value)}
                                                  onKeyDown={handleKeyDown}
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
                                                  Retirer goulotte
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
                                                  Retirer fosse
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
                                                <option value="stock_NOUVEAU STOCK" className="text-amber-800 font-bold bg-amber-50">+ Nouveau stock</option>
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
                                          <td className="p-0.5 border-r border-slate-300 min-w-[160px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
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
                                          <td className="p-1 border-r border-slate-300 min-w-[140px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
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
                                          <td className="p-1 border-r border-slate-300 w-20 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                            <input
                                              type="number"
                                              min={0}
                                              step={1}
                                              value={row.godets === 0 ? '' : row.godets}
                                              placeholder="0"
                                              onChange={e => updateDeblayageCell(p, flatIdx, 'godets', Number(e.target.value))}
                                              onKeyDown={handleKeyDown}
                                              className="w-full bg-transparent text-center font-bold text-[11px] outline-none border-0 text-slate-800"
                                            />
                                            <div className="text-[8px] text-slate-400 mt-0.5 text-center select-none font-bold">
                                              {getBucketCapacity(row.engineId || '', platformSettings?.lhdBucketCapacities).toFixed(1).replace('.', ',')} m³/godet
                                            </div>
                                          </td>

                                          {/* Volume estimated */}
                                          <td className="p-1 border-r border-slate-300 w-24 text-center font-mono font-extrabold text-blue-600 bg-slate-50/80 select-none">
                                            {toFixedFr(row.volumeEstimated, 1)} m³
                                          </td>

                                          {/* Hours worked */}
                                          <td className="p-1 border-r border-slate-300 w-24 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                            <input
                                              type="number"
                                              min={0}
                                              step="0.5"
                                              value={row.hoursWorked}
                                              onChange={e => updateDeblayageCell(p, flatIdx, 'hoursWorked', Number(e.target.value))}
                                              onKeyDown={handleKeyDown}
                                              className="w-full bg-transparent text-center font-bold text-[11px] outline-none border-0 text-slate-800"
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
                      endTime: POST_HOURS[p].end
                    };
                    const idx = 0;
                    const tName = getEmployeeName(row.treuilliste);
                    const eq1Name = getEmployeeName(row.equipier1);
                    const eq2Name = getEmployeeName(row.equipier2);
                    const eq3Name = getEmployeeName(row.equipier3);
                    const eq4Name = getEmployeeName(row.equipier4);

                    return (
                      <div key={p} className="p-[1.5px] bg-gradient-to-r from-[#ffd700] via-[#f59e0b] to-[#b8860b] rounded-2xl shadow-sm">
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
                                <CalendarDays className="w-3.5 h-3.5" /> Planification du poste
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
                                  <MatriculeAutocomplete onKeyDown={handleKeyDown}
                                    value={row.treuilliste || ''}
                                    onChange={(matricule) => updateExtractionCell(p, idx, 'treuilliste', matricule)}
                                    employees={employees}
                                    fonctions={['TREUILLISTE']}
                                    post={p}
                                    placeholder="Saisir matricule..."
                                  />
                                  <span className="text-[11px] text-sky-700 block truncate max-w-full font-extrabold mt-1.5">
                                    {tName || 'Aucun treuilliste affecté'}
                                  </span>
                                </div>

                                {/* Crew grid */}
                                <div className="grid grid-cols-2 gap-3">
                                  <div className="bg-slate-50/60 border border-slate-200 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                      Équipier Prévu 1
                                    </label>
                                    <MatriculeAutocomplete onKeyDown={handleKeyDown}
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
                                    <MatriculeAutocomplete onKeyDown={handleKeyDown}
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
                                    <MatriculeAutocomplete onKeyDown={handleKeyDown}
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
                                    <MatriculeAutocomplete onKeyDown={handleKeyDown}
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
                                    <Time24Input onKeyDown={handleKeyDown}
                                      value={row.startTime || POST_HOURS[p].start}
                                      onChange={v => updateExtractionCell(p, idx, 'startTime', v)}
                                      label="Heure de début prévue"
                                    />
                                  </div>

                                  <div className="bg-slate-50/60 border border-slate-200 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9.5px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                      Heure Fin Prévue
                                    </label>
                                    <Time24Input onKeyDown={handleKeyDown}
                                      value={row.endTime || POST_HOURS[p].end}
                                      onChange={v => updateExtractionCell(p, idx, 'endTime', v)}
                                      label="Heure de fin prévue"
                                    />
                                  </div>
                                </div>

                                {/* Target numbers */}
                                <div className="grid grid-cols-1 gap-3">
                                  <div className="bg-emerald-50/70 border border-emerald-100 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9.5px] font-black text-emerald-800 uppercase tracking-wider mb-1.5">
                                      Cible Wagons
                                    </label>
                                    <input
                                      type="number"
                                      min="0"
                                      step={1}
                                      value={row.wagonsTarget}
                                      onKeyDown={handleKeyDown}
                                      onChange={e => updateExtractionCell(p, idx, 'wagonsTarget', Number(e.target.value))}
                                      className="w-full text-sm font-extrabold text-emerald-950 font-mono outline-none bg-transparent"
                                    />
                                  </div>

                                </div>

                                
                              </div>
                            </div>

                            {/* Footer analysis info */}
                            <div className="border-t border-slate-200 pt-4 flex flex-wrap items-center justify-between gap-4 select-none text-[10px] font-mono font-black uppercase">
                              <div className="flex items-center gap-1.5 text-emerald-700">
                                <ClipboardList className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Intervalle ciblé :</span>
                                <strong className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-100 px-2.5 py-0.5 rounded-md shadow-sm font-sans font-extrabold normal-case">
                                  8 min / wagon
                                </strong>
                              </div>
                              <span className="text-slate-400 text-[9px]">
                                Bure N340 Imiter Est • SMI HYDROMINES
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
                      <div key={p} className="p-[1.5px] bg-gradient-to-r from-[#ffd700] via-[#f59e0b] to-[#b8860b] rounded-2xl shadow-sm">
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
                                <th className="p-3 text-center w-8 bg-slate-900 border-r border-slate-700/40 text-minage-bright font-black sticky top-0 left-0 z-30">#</th>
                                <th className="p-3 w-40 border-r border-slate-700/40 bg-slate-900 text-minage-bright font-black tracking-[0.08em] sticky top-0 left-8 z-30 border-l-2 border-l-[#b8860b] shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">Rôle fixe SMI</th>
                                <th className="p-3 w-28 border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Matricule du spécialiste</th>
                                <th className="p-3 w-44 border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Nom du spécialiste</th>
                                <th className="p-3 w-52 border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Engin d'intervention</th>
                                <th className="p-3 w-20 border-r border-slate-700/40 text-center text-slate-300 font-semibold">Heures</th>
                                <th className="p-3 border-r border-slate-700/40 text-slate-300 font-semibold">Opérations de maintenance planifiées</th>
                                <th className="p-3 text-center w-12 border-l border-slate-700/40 text-amber-200 font-black">Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {rowsForPost.map((row, idx) => {
                                const expertValidName = getEmployeeName(row.agentMatricule);

                                return (
                                  <tr key={(row as any)._rk || idx} className="border-b border-slate-300 even:bg-slate-50/70 hover:bg-amber-50/50 focus-within:bg-amber-50/70">
                                    <td className="p-2 px-3 text-[10px] font-mono text-slate-400 text-center bg-slate-50 border-r border-slate-300 sticky left-0 z-20">{idx + 1}</td>
                                    <td className="p-2 px-3 border-r border-slate-300 font-extrabold uppercase text-purple-700 bg-purple-50/90 text-[10.5px] sticky left-8 z-20 shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">
                                      {row.custom ? (
                                        <select onKeyDown={handleKeyDown}
                                          value={row.roleLabel}
                                          onChange={e => updateMaintenanceCell(p, idx, 'roleLabel', e.target.value)}
                                          className="w-full bg-transparent border-0 outline-none font-extrabold uppercase text-purple-700 text-[10.5px] cursor-pointer"
                                          title="Choisir le rôle de cette ligne"
                                        >
                                          <option value="MÉCANICIEN">Mécanicien</option>
                                          <option value="CHAUDRONNIER">Chaudronnier</option>
                                          <option value="ÉLECTRICIEN">Électricien</option>
                                        </select>
                                      ) : (
                                        row.roleLabel
                                      )}
                                    </td>
                                    <td className="p-2 px-2.5 border-r border-slate-300 min-w-[110px] focus-within:ring-2 focus-within:ring-purple-200 focus-within:bg-purple-50/10">
                                      <MatriculeAutocomplete onKeyDown={handleKeyDown}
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
                                    <td className="p-2 px-3 border-r border-slate-300 text-[11px] font-extrabold text-slate-700 bg-slate-50/50">
                                      {expertValidName ? expertValidName.split(' (')[0] : (row.agentMatricule ? 'Matricule inconnu' : '—')}
                                    </td>
                                    <td className="p-2 px-2.5 border-r border-slate-300 focus-within:ring-2 focus-within:ring-purple-200">
                                      <select onKeyDown={handleKeyDown}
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
                                    <td className="p-2 px-2 text-center border-r border-slate-300 focus-within:ring-2 focus-within:ring-purple-200">
                                      <input onKeyDown={handleKeyDown}
                                        type="number"
                                        min={0}
                                        step={0.5}
                                        value={row.hoursSpent}
                                        onChange={e => updateMaintenanceCell(p, idx, 'hoursSpent', Number(e.target.value))}
                                        className="w-full text-[11px] font-mono text-center outline-none bg-transparent p-0 text-slate-800 font-bold"
                                      />
                                    </td>
                                    <td className="p-2 px-3 border-r border-slate-300 focus-within:ring-2 focus-within:ring-purple-200">
                                      <input onKeyDown={handleKeyDown}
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
                                        title="Supprimer cette ligne"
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
                            <span>+ Ajouter une ligne</span>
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
                  const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
                  const postHoursLabels: Record<string, string> = {
                    'Poste 1': '07h - 14h',
                    'Poste 2': '15h - 22h',
                    'Poste 3': '23h - 06h'
                  };

                  return posts.map(p => {
                    const rowsForPost = boulonnageRowsByPost[p] || [];
                    const lineNo = displayLineNumbers(rowsForPost);
                    const SECTOR_ORDER = ['Imiter 1', 'Imiter 2', 'Imiter Est', 'Autres / Non classés'];

                    return (
                      <div key={p} className="p-[1.5px] bg-gradient-to-r from-[#ffd700] via-[#f59e0b] to-[#b8860b] rounded-2xl shadow-sm">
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
                                <th className="p-3 text-center w-8 bg-slate-900 border-r border-slate-700/40 text-minage-bright font-black sticky top-0 left-0 z-30">#</th>
                                <th className="p-3 min-w-[140px] border-r border-slate-700/40 bg-slate-900 text-minage-bright font-black tracking-[0.08em] sticky top-0 left-8 z-30 border-l-2 border-l-[#b8860b] shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">Chantier</th>
                                <th className="p-3 min-w-[180px] border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Mineur</th>
                                <th className="p-3 min-w-[180px] border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Aide-mineur</th>
                                <th className="p-3 w-44 border-r border-slate-700/40 text-center text-slate-300 font-semibold">Type</th>
                                <th className="p-3 min-w-[260px] border-r border-slate-700/40 text-center text-amber-200 font-black">Détail planifié</th>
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
                                    <tr className="bg-[#FFF8E1] border-t-[3px] border-b border-t-[#D9B45A] border-b-[#E8D9A8] select-none">
                                      <td colSpan={7} className="py-2.5 px-3">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                          <div className="flex flex-wrap items-center gap-2">
                                            {(() => {
                                              const style = getSectorBadgeStyles(sec);
                                              return (
                                                <span className={`inline-flex items-center gap-2 px-3 py-1 text-[10px] font-extrabold uppercase rounded-lg ${style.bg}`}>
                                                  <span className={`w-2 h-2 rounded-full ${style.dot}`} />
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
                                              title={`Ajouter un travail annexe à ${sec}`}
                                            >
                                              + Ajouter une ligne
                                            </button>
                                          </div>
                                        </div>
                                      </td>
                                    </tr>

                                    {/* Group matching rows or placeholder */}
                                    {sectorRowsWithIdx.length === 0 ? (
                                      <tr className="border-b border-slate-200 bg-slate-50/20">
                                        <td colSpan={7} className="py-3 px-3 text-center text-slate-400 italic text-[10.5px]">
                                          Aucun travail annexe planifié pour ce secteur.{' '}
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
                                      const options = chantiers.filter(c => sec === 'Autres / Non classés' || isSectorMatching(c.sector, sec));
                                      const hasChantier = options.some(o => o.id === row.chantierId);
                                      const fallbackChantier = row.chantierId && !hasChantier ? (chantiersById.get(row.chantierId) || null) : null;

                                      return (
                                        <tr 
                                          key={(row as any)._rk || flatIdx}
                                          className="border-b border-slate-300 even:bg-slate-50/70 hover:bg-amber-50/50 focus-within:bg-amber-50/70"
                                        >
                                          {/* Line Index & Delete Action */}
                                          <td className="p-1 px-1.5 border-r border-slate-300 text-center text-[10.5px] text-slate-500 font-mono w-8 select-none relative group bg-slate-50 sticky left-0 z-20">
                                            <span className="group-hover:opacity-0 transition-opacity">{lineNo.get(flatIdx) ?? flatIdx + 1}</span>
                                            {isBoulonnageRowRemovable(p, flatIdx) && (
                                              <button
                                                type="button"
                                                onClick={() => deleteBoulonnageRowAt(p, flatIdx)}
                                                className="absolute inset-x-0.5 top-0.5 bottom-0.5 bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded cursor-pointer text-[10.5px] font-black border-none outline-none"
                                                title="Retirer cette ligne"
                                              ><Trash2 className="w-3 h-3" /></button>
                                            )}
                                          </td>

                                          {/* Chantier dropdown selection */}
                                          <td className="p-1 border-r border-slate-300 min-w-[124px] focus-within:ring-2 focus-within:ring-amber-300 focus-within:ring-inset focus-within:bg-amber-50/10 sticky left-8 z-20 bg-white shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">
                                            <select onKeyDown={handleKeyDown}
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
                                          <td className="p-0.5 border-r border-slate-300 min-w-[180px] focus-within:ring-2 focus-within:ring-amber-300 focus-within:ring-inset focus-within:bg-amber-50/10 align-middle">
                                            <MatriculeAutocomplete onKeyDown={handleKeyDown}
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
                                          <td className="p-0.5 border-r border-slate-300 min-w-[180px] focus-within:ring-2 focus-within:ring-amber-300 focus-within:ring-inset focus-within:bg-amber-50/10 align-middle">
                                            <MatriculeAutocomplete onKeyDown={handleKeyDown}
                                              value={row.assistantMatricule}
                                              onChange={(matricule) => updateBoulonnageCell(p, flatIdx, 'assistantMatricule', matricule)}
                                              employees={employees}
                                              sector={sec !== 'Autres / Non classés' ? sec : undefined}
                                              fonctions={['AIDE_MINEUR']}
                                              post={p}
                                              placeholder="M-..."
                                            />
                                          </td>

                                          {/* Type de travail annexe : 6 types officiels + types ajoutés dans l'Administration */}
                                          <td className="p-1 border-r border-slate-300 text-center focus-within:ring-2 focus-within:ring-amber-300">
                                            <select onKeyDown={handleKeyDown}
                                              value={row.type}
                                              onChange={e => updateBoulonnageCell(p, flatIdx, 'type', e.target.value)}
                                              className="w-full text-[11px] font-extrabold border-0 outline-none bg-transparent text-amber-800 text-center font-sans"
                                            >
                                              {(annexTypeList.includes(row.type) ? annexTypeList : [row.type, ...annexTypeList]).map(t => (
                                                <option key={t} value={t} className="text-slate-800">{t}</option>
                                              ))}
                                            </select>
                                          </td>

                                          {/* Détail : champs propres au type */}
                                          <td className="p-1.5 border-r border-slate-300 bg-slate-50/40">
                                            <AnnexDetailCell
                                              row={row}
                                              sondages={(chantiersById.get(row.chantierId)?.sondages || []) as ChantierSondage[]}
                                              sondageStatusOf={sondageStatusOf}
                                              onField={(f, v) => updateBoulonnageCell(p, flatIdx, f as keyof ExcelBoulonnage, v)}
                                              onKeyDown={handleKeyDown}
                                            />
                                          </td>

                                          {/* Actions */}
                                          <td className="p-1 text-center bg-slate-50/30">
                                            {isBoulonnageRowRemovable(p, flatIdx) && (
                                              <button
                                                type="button"
                                                onClick={() => deleteBoulonnageRowAt(p, flatIdx)}
                                                className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                                                title="Supprimer cette ligne de travaux annexes"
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
                <div id="duplicate-warnings-banner" className="my-3 border border-amber-200 bg-amber-50/60 text-amber-950 px-4 py-2.5 rounded-xl shadow-none">
                  <div className={`flex flex-wrap items-center gap-2 ${showDuplicateDetails ? 'pb-1.5 border-b border-amber-200 mb-2' : ''}`}>
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500 animate-none"></span>
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-800">
                      <span className="inline-flex items-center gap-1.5"><Info className="w-3.5 h-3.5" /> {duplicates.length} agent{duplicates.length > 1 ? 's' : ''} affecté{duplicates.length > 1 ? 's' : ''} plusieurs fois</span>
                    </span>
                    <span className="text-[10px] font-semibold text-amber-800/80">(souvent normal : chantiers voisins)</span>
                    <button
                      type="button"
                      onClick={() => setShowDuplicateDetails(v => !v)}
                      aria-expanded={showDuplicateDetails}
                      className="ml-auto text-[10px] font-black uppercase tracking-wider text-amber-900 bg-white border border-amber-300 hover:border-amber-500 px-2.5 py-1 rounded-lg cursor-pointer"
                    >
                      {showDuplicateDetails ? 'Masquer' : 'Afficher'}
                    </button>
                  </div>
                  {showDuplicateDetails && (
                  <div className="max-h-32 overflow-y-auto pr-1 divide-y divide-amber-200/40">
                    {duplicates.map(([mat, occurrences]) => {
                      const firstOcc = occurrences[0];
                      return (
                        <div key={mat} className="py-1.5 text-[9.5px] font-medium text-amber-900 leading-relaxed">
                          Le matricule <strong className="font-mono bg-amber-100 px-1 text-amber-950 border border-amber-200 rounded font-black">{mat}</strong> {(() => { const nm = String(firstOcc.name || getEmployeeName(mat) || '').replace(/\s*\(([^()]+)\)\s*$/, (_m: string, f: string) => `, ${f.toLowerCase().replace(/_/g, ' ')}`).trim(); return nm ? `(${nm})` : ''; })()} est affecté plusieurs fois : {occurrences.map((occ, oIdx) => (
                            <React.Fragment key={oIdx}>
                              {oIdx > 0 ? (oIdx === occurrences.length - 1 ? ' et ' : ', ') : ''}
                              <strong className="text-amber-950">{occ.sheet} — {occ.location}</strong>
                            </React.Fragment>
                          ))}. Vérifiez si c'est voulu.
                        </div>
                      );
                    })}
                  </div>
                  )}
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
                    msg: `Sécurité explosive (P1) : Le secteur actif "${sec}" n'a pas de Boutefeu affecté pour le transport des explosifs.`
                  });
                }
              });

              // Norm warning
              const hasActiveP1Minage = sectorsList.some(sec => isSectorActiveForMinage('Poste 1', sec));
              if (hasActiveP1Minage) {
                if (uniqueP1Bfts.length < 2) {
                  alerts.push({
                    level: 'warning',
                    msg: `Effectif boutefeu (P1) : moins de 2 boutefeus distincts sont planifiés au Poste 1 (${uniqueP1Bfts.length} trouvé${uniqueP1Bfts.length > 1 ? 's' : ''}). La norme est de 2.`
                  });
                } else if (uniqueP1Bfts.length > 2) {
                  alerts.push({
                    level: 'info',
                    msg: `Répartition boutefeu (P1) : ${uniqueP1Bfts.length} boutefeus différents sont programmés au Poste 1 (la norme habituelle est de 2).`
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
                    msg: `Sécurité explosive (P2) : Le secteur actif "${sec}" n'a pas de Boutefeu affecté pour le transport des explosifs.`
                  });
                }
              });

              const hasActiveP2Minage = sectorsList.some(sec => isSectorActiveForMinage('Poste 2', sec));
              if (hasActiveP2Minage) {
                if (uniqueP2Bfts.length < 1) {
                  alerts.push({
                    level: 'danger',
                    msg: `Effectif boutefeu (P2) : aucun boutefeu n'est planifié au Poste 2 alors que des tirs sont actifs.`
                  });
                } else if (uniqueP2Bfts.length > 1) {
                  alerts.push({
                    level: 'warning',
                    msg: `Effectif boutefeu (P2) : plus d'un boutefeu est planifié au Poste 2 (la norme habituelle est de 1 seul).`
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
                  msg: `Logistique (P3) : des boutefeus sont planifiés au Poste 3, qui n'en a normalement pas. Vérifiez que c'est voulu.`
                });
              }

              if (alerts.length === 0) return null;

              return (
                <div id="boutefeu-warnings-banner" className="my-3 border border-amber-200 bg-amber-50/50 p-4 rounded-xl">
                  <div className="flex items-center gap-2 pb-1.5 border-b border-amber-200 mb-2">
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse"></span>
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 flex items-center gap-1">
                      <Bomb className="w-3.5 h-3.5" /> Conformité logistique des boutefeus
                    </span>
                  </div>
                  <div className="max-h-36 overflow-y-auto pr-1 space-y-1">
                    {alerts.map((al, idx) => {
                      const colorClass = al.level === 'danger' ? 'text-red-700 bg-red-50 border border-red-200 font-bold' : al.level === 'warning' ? 'text-amber-800 bg-amber-100/40 border border-amber-200 font-bold' : 'text-slate-800 bg-sky-50 border border-sky-100';
                      return (
                        <div key={idx} className={`p-2 rounded text-[10px] leading-relaxed ${colorClass}`}>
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
                      <BarChart3 className="w-4 h-4" /> Analyse comparative des écarts avec la veille (J-1 : {frDate(yesterdayDateStr)})
                    </span>
                  </div>
                  <span className="text-[9.5px] px-2.5 py-1 bg-sky-100 text-sky-900 font-extrabold uppercase rounded-full">
                    Origine : importation du {frDate(yesterdayDateStr)}
                  </span>
                </div>

                {(() => {
                  const differencesList = getPlanningDifferences();
                  if (differencesList.length === 0) {
                    return (
                      <div className="bg-emerald-50/50 border border-emerald-100 p-4 rounded-xl text-center text-emerald-950 text-[10.5px]">
                        <p className="font-extrabold text-[11px] mb-1 flex items-center justify-center gap-1.5"><CheckCircle className="w-4 h-4" /> Planification identique à la veille</p>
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
                      {isEcartAccepted ? 'Écarts validés par le secrétaire de permanence' : 'Validation des écarts requise'}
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
                          "Attention : cette planification est STRICTEMENT IDENTIQUE à celle d'hier (aucun chantier, aucune équipe, aucun effectif modifié).\n\nCeci est très inhabituel en conditions réelles d'exploitation — vérifiez que vous n'avez pas simplement dupliqué J-1 sans l'adapter à la réalité du terrain d'aujourd'hui.\n\nConfirmez-vous que cette planification identique est réellement intentionnelle ?",
                          () => setIsEcartAccepted(true)
                        );
                      } else {
                        setIsEcartAccepted(true);
                      }
                    }}
                    className={`w-full sm:w-auto px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-wider shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer border ${
                      isEcartAccepted 
                        ? 'bg-emerald-700 hover:bg-emerald-800 border-emerald-700 text-white' 
                        : 'bg-amber-600 hover:bg-amber-700 border-amber-500 text-white'
                    }`}
                  >
                    {isEcartAccepted ? 'Écarts validés (annuler)' : 'Valider les écarts de planification J-1'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* INTEGRATED FULL-WIDTH BOTTOM SUMMARY BAR */}
          <div className="p-[1.5px] bg-gradient-to-r from-[#ffd700] via-[#f59e0b] to-[#b8860b] rounded-2xl shadow-lg mt-6">
            <div className="bg-white p-4 flex flex-col md:flex-row items-center justify-between gap-4 rounded-2xl">
              <div className="flex flex-wrap items-center gap-6">
                <div className="border-r border-slate-300 pr-6">
                  <span className="text-slate-400 uppercase text-[8px] font-black tracking-wider block">Activités planifiées</span>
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
                <div className="border-r border-slate-300 pr-6">
                  <span className="text-slate-400 uppercase text-[8px] font-black tracking-wider block">Objectif d'avancement</span>
                  <span className="text-base font-black text-sterile mt-0.5 block">
                    {toFixedFr(totalMeterageEstime, 1)} m
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 uppercase text-[8px] font-black tracking-wider block">Coordinateur</span>
                  <span className="text-[10px] font-extrabold text-slate-600 mt-0.5 block">
                    {profile?.name || user?.email || 'Secrétaire de Planification SMI'}
                  </span>
                </div>
              </div>

              <div className="flex flex-col md:flex-row gap-2 w-full md:w-auto">
                <button 
                  onClick={savePlanningWorkbook}
                  disabled={saveStatus === 'saving' || isLockedByNiveau2 || isMonthClosedForPlanning || loading || !!loadError}
                  className={`w-full md:w-auto py-2.5 px-6 font-extrabold uppercase tracking-widest text-[10px] rounded-xl transition-all shadow-md active:translate-y-px flex items-center justify-center gap-1.5 ${
                    isLockedByNiveau2 || isMonthClosedForPlanning
                      ? 'bg-slate-200 text-slate-400 cursor-not-allowed opacity-60 border border-slate-200 shadow-none' 
                      : 'bg-sterile hover:bg-sky-500 text-white cursor-pointer hover:shadow-lg'
                  }`}
                >
                  <Save className="w-4 h-4" />
                  {saveStatus === 'saving' ? 'Enregistrement…' : saveStatus === 'saved' ? 'Enregistré' : 'Graver le planning'}
                </button>
                {isPlanningSavedInDb && (!validationInfo || validationInfo.status !== 'valide') && !isMonthClosedForPlanning && (
                  <button
                    onClick={validatePlanningWorkbook}
                    disabled={saveStatus === 'saving' || loading || !!loadError}
                    className="w-full md:w-auto bg-emerald-700 hover:bg-emerald-800 text-white py-2.5 px-6 font-extrabold uppercase tracking-widest text-[10px] rounded-xl transition-all shadow-md hover:shadow-lg active:translate-y-px cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    Valider la planification
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* CONSOLIDATED HISTORY LIST VIEW & DELETIONS JOURNAL SUB-TABS */
        <div className="space-y-4">
          {/* Sub-tabs switcher with a distinct Hydromines look */}
          <div className="flex border border-slate-200 bg-slate-50/50 p-1.5 rounded-xl gap-1.5 w-fit">
            <button
              onClick={() => setActiveHistoryTab('books')}
              className={`px-4 py-2 rounded-lg font-extrabold text-[10px] uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 ${
                activeHistoryTab === 'books'
                  ? 'bg-white text-slate-950 shadow-sm border border-slate-200'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" /> Cahiers en calendrier ({planningsHistory.length})
            </button>
            <button
              onClick={() => setActiveHistoryTab('deletions')}
              className={`px-4 py-2 rounded-lg font-extrabold text-[10px] uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 ${
                activeHistoryTab === 'deletions'
                  ? 'bg-red-50 text-red-600 shadow-sm border border-red-200'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" /> Journal de suppressions ({deletedLogs.length})
            </button>
          </div>

          {activeHistoryTab === 'books' ? (
            <div className="space-y-2">
              <React.Suspense fallback={<div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-[11px] font-bold text-slate-400">Chargement des cahiers…</div>}>
                <PlanningCahiersCalendar
                  records={planningsHistory}
                  sealedRegisterDates={productionDates}
                  today={format(new Date(serverNow()), 'yyyy-MM-dd')}
                  canDelete={!!profile && ['admin', 'direction', 'responsible', 'secretary'].includes(profile.role)}
                  onOpen={(d) => requestDateChange(d, () => setViewMode('sheet'))}
                  onOpenRegister={(d) => { window.sessionStorage.setItem('goto-production-date', d); window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: 'production' } })); }}
                  onDelete={handleDeleteHistoryRecord}
                />
              </React.Suspense>
              {historyDaysBack !== 'all' && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-slate-100 bg-slate-50/60">
                  <span className="text-[10px] font-bold text-slate-500">
                    Cahiers depuis le {historyFrom ? frDate(historyFrom) : '—'}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setHistoryDaysBack(d => (d === 'all' ? 'all' : d + 365))}
                      className="px-3 py-1.5 bg-white hover:bg-amber-50 text-slate-700 border border-slate-200 rounded-lg font-extrabold uppercase text-[9px] tracking-wider cursor-pointer"
                    >
                      Charger les cahiers plus anciens
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryDaysBack('all')}
                      className="px-3 py-1.5 bg-white hover:bg-amber-50 text-slate-500 border border-slate-200 rounded-lg font-extrabold uppercase text-[9px] tracking-wider cursor-pointer"
                    >
                      Tout l'historique
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* COMPREHENSIVE DELETIONS JOURNAL TABLE */
            <div className="bg-white border border-slate-200 rounded-2xl shadow-md overflow-hidden animate-fade-in">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-red-50/30 text-rose-950 border-b border-rose-100">
                      {[
                        'Fiche du',
                        'Supprimée le',
                        'Supprimée par',
                        'Détails'
                      ].map(h => (
                        <th key={h} className="px-5 py-3 text-[9px] font-extrabold uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[11px]">
                    {deletedLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-red-50/10 transition-colors">
                        <td className="px-5 py-3 font-mono font-bold text-red-600">{frDate(log.date)}</td>
                        <td className="px-5 py-3 text-slate-500 font-medium">
                          {log.deletedAt ? formatDateTimeFr(log.deletedAt) : 'Inconnu'}
                        </td>
                        <td className="px-5 py-3">
                          <span className="bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-0.5 font-extrabold uppercase rounded text-[9px]">
                            {String(log.deletedBy || 'Inconnu').split('@')[0]}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-slate-600 font-semibold italic">
                          {log.details || 'Planification supprimée.'}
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
                <h3 className="font-extrabold uppercase tracking-wider text-[12px] text-white">Suppression d'une planification</h3>
                <p className="text-[9px] text-sterile font-black uppercase tracking-widest">SMI · HYDROMINES — Planification</p>
              </div>
            </div>

            {/* Modal Contents */}
            <div className="p-6 space-y-4">
              <p className="text-[11.5px] text-slate-700 leading-relaxed font-semibold">
                Voulez-vous vraiment supprimer définitivement la planification complète du <strong className="text-red-600 font-black underline">{frDate(recordToDelete.date)}</strong> ?
              </p>

              <div className="bg-slate-50 border border-slate-100 p-3.5 rounded-xl space-y-2 text-[10.5px]">
                <div className="flex justify-between items-center">
                  <span className="text-slate-400 font-bold uppercase text-[9px]">Chantiers de tir :</span>
                  <span className="text-slate-900 font-black">
                    {recordToDelete.minageRows ? recordToDelete.minageRows.filter((r: any) => !isVoleeRow(r)).length : 0}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400 font-bold uppercase text-[9px]">Avancement prévu :</span>
                  <span className="text-sterile font-black">
                    {toFixedFr(recordToDelete.minageRows
                      ? recordToDelete.minageRows.filter((r: any) => !isVoleeRow(r)).reduce((acc: number, r: any) => acc + (Number(r.meterage) || 0), 0)
                      : 0, 1)} m
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400 font-bold uppercase text-[9px]">Enregistrée par :</span>
                  <span className="text-slate-700 font-black uppercase text-[9px]">
                    {recordToDelete.operator ? recordToDelete.operator.split('@')[0] : 'SMI USER'}
                  </span>
                </div>
              </div>

              <div className="bg-red-50 border border-red-100 p-3.5 rounded-xl text-[10px] text-red-700 flex gap-2.5 items-start">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="font-extrabold uppercase tracking-wide leading-relaxed">
                  Cette action est définitive et supprimera tous les postes associés. Elle sera également consignée dans le journal de suppressions.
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
                <h3 className="font-extrabold uppercase tracking-wider text-[12px] text-white">Duplication de la veille (J-1)</h3>
                <p className="text-[9px] text-sterile font-black uppercase tracking-widest">Ajustements à faire sur le réel</p>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4">
              <div className="bg-sterile/5 p-4 rounded-2xl border border-sky-100 flex gap-3 text-[11px] text-sky-950 font-semibold leading-relaxed">
                <ClipboardList className="w-6 h-6 shrink-0 text-sky-700" />
                <p>
                  Vous copiez la planification complète du <strong className="text-sky-800 underline font-black">{frDate(yesterdayDateStr)}</strong> vers la fiche du <strong className="text-sterile font-black">{frDate(selectedDate)}</strong>. Le contenu actuellement affiché sera remplacé.
                </p>
              </div>

              <div className="space-y-2.5 text-[10px] text-slate-700 leading-relaxed font-medium">
                <p className="uppercase text-[9px] font-black tracking-wider text-slate-400">Règles SMI :</p>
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
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="leading-relaxed font-extrabold uppercase">
                  Après la duplication, ces écarts doivent être validés avant que l'enregistrement final ne soit autorisé.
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
                <h3 className="font-extrabold uppercase tracking-wider text-[12px] text-white">Demande de déverrouillage exceptionnel</h3>
                <p className="text-[9px] text-red-200 font-bold uppercase tracking-widest">Planification {frDate(selectedDate)}</p>
              </div>
            </div>

            {/* Modal Body */}
            <form onSubmit={(e) => { e.preventDefault(); submitModificationRequest(); }}>
              <div className="p-6 space-y-4">
                <div className="bg-red-50/50 p-4 rounded-2xl border border-red-100 flex gap-3 text-[11px] text-red-950 font-semibold leading-relaxed">
                  <AlertCircle className="w-6 h-6 shrink-0 text-red-600" />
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
                    Une notification instantanée sera transmise à la Direction et au Superadmin. Une fois approuvée, une fenêtre d'édition libre de 24 heures vous sera accordée, avec l'heure exacte d'expiration.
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
                <h3 className="font-extrabold uppercase tracking-wider text-[12px] text-white">Contrôle avant gravure</h3>
                <p className="text-[9px] text-amber-200 font-black uppercase tracking-widest">
                  Fiche du {frDate(selectedDate)} — validation des totaux et de la cohérence
                </p>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5 overflow-y-auto max-h-[60vh]">
              {/* Warnings / Alerts Section */}
              {preSaveReport.warnings.length > 0 ? (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center gap-2 text-amber-800 font-extrabold text-[11px] uppercase tracking-wider">
                    <span className="inline-flex items-center gap-1.5"><AlertCircle className="w-4 h-4" /> Avertissements de cohérence ({preSaveReport.warnings.length}) :</span>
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
                    Vous pouvez enregistrer malgré ces avertissements, mais vérifiez la cohérence de la fiche.
                  </p>
                </div>
              ) : (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex gap-3 text-emerald-950 items-center">
                  <CheckCircle className="w-6 h-6 shrink-0 text-emerald-600" />
                  <div>
                    <h4 className="font-extrabold text-[11px] uppercase tracking-wider text-emerald-800">Aucune anomalie détectée</h4>
                    <p className="text-[10px] font-semibold text-emerald-700 mt-0.5">Tous les agents et chantiers sont cohérents sur l'ensemble des trois postes.</p>
                  </div>
                </div>
              )}

              {/* Aggregated Totals Grid */}
              <div className="space-y-3">
                <h4 className="text-[10px] font-black uppercase text-slate-400 tracking-wider flex items-center gap-1.5"><BarChart3 className="w-3.5 h-3.5" /> Résumé des activités planifiées</h4>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-center">
                    <p className="text-[8px] font-black uppercase text-slate-500 tracking-wider">Minage</p>
                    <p className="stat-num text-lg font-black text-slate-800 mt-1">{preSaveReport.summary.minage}</p>
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Chantier(s)</p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-center">
                    <p className="text-[8px] font-black uppercase text-slate-500 tracking-wider">Déblayage</p>
                    <p className="stat-num text-lg font-black text-slate-800 mt-1">{preSaveReport.summary.deblayage}</p>
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Engin(s) LHD</p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-center">
                    <p className="text-[8px] font-black uppercase text-slate-500 tracking-wider">Boulonnage</p>
                    <p className="stat-num text-lg font-black text-slate-800 mt-1">{preSaveReport.summary.boulonnage || 0}</p>
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Chantier(s)</p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-center">
                    <p className="text-[8px] font-black uppercase text-slate-500 tracking-wider">Extraction</p>
                    <p className="stat-num text-lg font-black text-slate-800 mt-1">{preSaveReport.summary.extraction}</p>
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Poste(s) avec équipe</p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-center">
                    <p className="text-[8px] font-black uppercase text-slate-500 tracking-wider">Maintenance</p>
                    <p className="stat-num text-lg font-black text-slate-800 mt-1">{preSaveReport.summary.maintenance}</p>
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Intervention(s)</p>
                  </div>
                </div>
              </div>

              {/* Quantified Resource Totals */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                <h4 className="text-[10px] font-black uppercase text-slate-500 tracking-wider flex items-center gap-1.5"><Wrench className="w-3.5 h-3.5" /> Estimation des explosifs et de l'avancement</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="border-r border-slate-300 pr-2">
                    <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Métrage d'avancement</p>
                    <p className="stat-num text-md font-black text-slate-800 mt-1">+{toFixedFr(preSaveReport.summary.totalMeterageEstime, 1)} m</p>
                    <p className="text-[7.5px] text-slate-400 font-bold uppercase">Cumulé sur les tirs</p>
                  </div>
                  <div className="border-r border-slate-300 pr-2">
                    <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Explosif ANFO</p>
                    <p className="stat-num text-md font-black text-amber-700 mt-1">{fmtKg(preSaveReport.summary.totalAnfo)} kg</p>
                    <p className="text-[7.5px] text-slate-400 font-bold uppercase">ANFO estimé</p>
                  </div>
                  <div className="border-r border-slate-300 pr-2">
                    <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Explosif Tovex</p>
                    <p className="stat-num text-md font-black text-indigo-700 mt-1">{fmtTovexKg(preSaveReport.summary.totalTovex)} kg</p>
                    <p className="text-[7.5px] text-slate-400 font-bold uppercase">Tovex estimé</p>
                  </div>
                  <div>
                    <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Amorces / Détonateurs</p>
                    <p className="stat-num text-md font-black text-sky-700 mt-1">{preSaveReport.summary.totalAmorces} u.</p>
                    <p className="text-[7.5px] text-slate-400 font-bold uppercase">Détonateurs estimés</p>
                  </div>
                </div>
              </div>

              {/* Wagons : prévus par une VRAIE équipe (treuilliste + au moins un équipier) vs cible cumulée des 3 postes */}
              {(
                <div className={`rounded-2xl p-4 border ${
                  preSaveReport.summary.wagonsPlanifies >= preSaveReport.summary.wagonsObjectif
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-amber-50 border-amber-200'
                }`}>
                  <h4 className="text-[10px] font-black uppercase text-slate-500 tracking-wider mb-3 flex items-center gap-1.5"><Train className="w-3.5 h-3.5" /> Extraction — wagons des 3 postes</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Wagons planifiés</p>
                      <p className={`stat-num text-2xl font-black mt-1 ${
                        preSaveReport.summary.wagonsPlanifies >= preSaveReport.summary.wagonsObjectif ? 'text-emerald-700' : 'text-amber-700'
                      }`}>{preSaveReport.summary.wagonsPlanifies}</p>
                      <p className="text-[7.5px] text-slate-400 font-bold uppercase">Postes avec équipe complète</p>
                    </div>
                    <div>
                      <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Objectif wagons</p>
                      <p className="stat-num text-2xl font-black text-slate-800 mt-1">{preSaveReport.summary.wagonsObjectif}</p>
                      <p className="text-[7.5px] text-slate-400 font-bold uppercase">Cible cumulée des 3 postes</p>
                    </div>
                  </div>
                  <p className={`text-[9px] font-black uppercase tracking-wider mt-3 ${
                    preSaveReport.summary.wagonsPlanifies >= preSaveReport.summary.wagonsObjectif ? 'text-emerald-700' : 'text-amber-700'
                  }`}>
                    {(() => {
                      const { wagonsPlanifies: planned, wagonsObjectif: target, extraction: nbTreuillistes } = preSaveReport.summary;
                      const gap = Math.abs(planned - target);
                      const plural = gap > 1 ? 's' : '';
                      return (planned >= target
                        ? `Objectif couvert — écart de +${gap} wagon${plural}`
                        : `Sous l'objectif — il manque ${gap} wagon${plural}`)
                        + ` · ${nbTreuillistes} treuilliste${nbTreuillistes > 1 ? 's' : ''} affecté${nbTreuillistes > 1 ? 's' : ''}`;
                    })()}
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
                onClick={() => confirmSave(false)}
                className="px-5 py-2 bg-gradient-to-r from-amber-600 to-[#b8860b] text-white font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer shadow-md flex items-center justify-center gap-1.5 hover:shadow-lg active:translate-y-px"
              >
                <Save className="w-3.5 h-3.5" /> Graver le planning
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



    </div>
    </MobilisedMatriculesContext.Provider>
  );
};
