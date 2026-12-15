import React, { useState, useEffect, useMemo, useRef } from 'react';
import { countedStoredMeterage } from '../lib/meterageGate';
import { annexTypesOf, type ChantierSondage } from '../lib/operationTypes';
import {
  RotateCcw,
  Trash2,
  AlertCircle,
  Lock,
  BookOpen
} from 'lucide-react';
import { serverNow } from '../lib/serverClock';
import { formatDateTimeFr } from '../lib/approvals';
import { useAuth } from '../contexts/AuthContext';
import { useSite } from '../contexts/SiteContext';
import { WagonsTargetEntry } from '../lib/wagonsTarget';
import { monthKeyForDate } from '../lib/closurePeriods';
import { productionDateForPlanningId } from '../lib/plannedMeterage';
import { format } from 'date-fns';
import { MobilisedMatriculesContext } from '../components/MatriculeAutocomplete';
import excellenceLogoImg from '../assets/images/excellence_logo.png';
import type { PlanningPrintData } from '../lib/planningPrint';
const PlanningCahiersCalendar = React.lazy(() => import('../components/PlanningCahiersCalendar').then(m => ({ default: m.PlanningCahiersCalendar })));
import { AuditLogsDrawer } from '../components/AuditLogsDrawer';
import { confirmDialog, infoDialog } from '../components/ConfirmHost';
import { notify } from '../components/ToastHost';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { sondageStatus } from '../lib/annexReport';
import { shiftDay } from '../lib/dateWindows';
import { frDate } from '../features/shared/workbook/dates';
import type { ExcelMinage, ExcelDeblayage, ExcelBoulonnage, ExcelExtraction, ExcelMaintenance } from '../features/planification/types';
import { isFilledMaintenance, isVoleeRow } from '../features/planification/lib/rows';
import { getDefaultExtractionRows as getDefaultExtractionRowsImpl } from '../features/planification/lib/defaults';
import { getPlanningValidationReport as getPlanningValidationReportImpl } from '../features/planification/lib/validationReport';
import { getPlanningDifferences as getPlanningDifferencesImpl } from '../features/planification/lib/differences';
import { buildPrintData as buildPrintDataImpl } from '../features/planification/lib/print';
import { loadPlanningWorkbook as loadPlanningWorkbookImpl, restoreLocalDraft as restoreLocalDraftImpl, discardLocalDraft as discardLocalDraftImpl, requestDateChange as requestDateChangeImpl, requestReload as requestReloadImpl, hasUnsavedChanges as hasUnsavedChangesImpl } from '../features/planification/actions/load';
import { triggerDuplicatePreviousDay as triggerDuplicatePreviousDayImpl, confirmDuplicateYesterday as confirmDuplicateYesterdayImpl } from '../features/planification/actions/duplicate';
import { savePlanningWorkbook as savePlanningWorkbookImpl, confirmSave as confirmSaveImpl, validatePlanningWorkbook as validatePlanningWorkbookImpl } from '../features/planification/actions/save';
import { handleDeleteHistoryRecord as handleDeleteHistoryRecordImpl, confirmDeleteRecord as confirmDeleteRecordImpl, submitModificationRequest as submitModificationRequestImpl } from '../features/planification/actions/history';
import { handleToggleManualOverride as handleToggleManualOverrideImpl, updateMinageCell as updateMinageCellImpl, updateDeblayageCell as updateDeblayageCellImpl, updateExtractionCell as updateExtractionCellImpl, updateMaintenanceCell as updateMaintenanceCellImpl, updateBoulonnageCell as updateBoulonnageCellImpl } from '../features/planification/editing/cells';
import { addRowToMaintenance as addRowToMaintenanceImpl, deleteMaintenanceRowAt as deleteMaintenanceRowAtImpl, addRowToBoulonnageSector as addRowToBoulonnageSectorImpl, isBoulonnageRowRemovable as isBoulonnageRowRemovableImpl, deleteBoulonnageRowAt as deleteBoulonnageRowAtImpl, addBoltingForSector as addBoltingForSectorImpl, addRowToMinageSector as addRowToMinageSectorImpl, isMinageRowRemovable as isMinageRowRemovableImpl, deleteMinageRowAt as deleteMinageRowAtImpl, addRowToDeblayageSector as addRowToDeblayageSectorImpl, addStockRowToDeblayageSector as addStockRowToDeblayageSectorImpl, addGoulouteRowToDeblayageSector as addGoulouteRowToDeblayageSectorImpl, addFosseRowToDeblayageSector as addFosseRowToDeblayageSectorImpl, isDeblayageRowRemovable as isDeblayageRowRemovableImpl, deleteDeblayageRowAt as deleteDeblayageRowAtImpl } from '../features/planification/editing/rows';
import { getMobilisedMatricules as getMobilisedMatriculesImpl } from '../features/planification/lib/mobilised';
import { renderPlanningStatusBanner as renderPlanningStatusBannerImpl } from '../features/planification/components/StatusBanner';
import { renderPreSaveModal as renderPreSaveModalImpl, renderModificationRequestModal as renderModificationRequestModalImpl, renderDuplicationWarningModal as renderDuplicationWarningModalImpl, renderDeleteWarningModal as renderDeleteWarningModalImpl } from '../features/planification/components/Modals';
import { renderPlanningHeader as renderPlanningHeaderImpl } from '../features/planification/components/PlanningHeader';
import { renderSummaryBar as renderSummaryBarImpl } from '../features/planification/components/SummaryBar';
import { renderWorkbook as renderWorkbookImpl } from '../features/planification/components/Workbook';
import { useExplosifsTotauxParPoste, useChantiersById, useActiveEmployeesByMatricule } from '../features/planification/hooks/derived';
import { useModificationRequestsEffect, useDeletionLogsEffect, useCatalogsEffect, useHistoryEffect, useClosuresEffect, useSondageStatusEffect } from '../features/planification/hooks/subscriptions';
import { useBeforeUnloadEffect, useAutosaveIntervalEffect, useAutosaveSnapshotEffect } from '../features/planification/hooks/workbook';
import { useBannerStylesEffect, useClockTickEffect } from '../features/planification/hooks/ui';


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
  useSondageStatusEffect({ activeSheetTab, setSealedRegsForSondage });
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
  useClockTickEffect({ clockNeededRef, setCurrentTime });

  // Écoute temps réel des clôtures (une seule souscription ; le verrou est dérivé de la date sélectionnée)
  useClosuresEffect({ setClosuresMap });

  // Reset autosave indicators on date changes
  useEffect(() => {
    setLastAutosaveTime(null);
    setDraftAvailable(null);
  }, [selectedDate]);

  // Inject premium banner styling (shimmer and subtleGlow animations)
  useBannerStylesEffect({  });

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
  useAutosaveSnapshotEffect({ autosaveDataRef, boulonnageRowsByPost, deblayageRowsByPost, duplicatedFromDayData, extractionRowsByPost, maintenanceRowsByPost, minageRowsByPost, sectorBoutefeus, sectorChiefs, selectedDate, yesterdayDateStr });

  // Autosave Draft silently every 30 seconds in localStorage (only if content changed).
  // The interval is created once per month-closed state, so the 30s cadence runs for real even
  // while the user keeps typing; it reads the latest content from autosaveDataRef.
  useAutosaveIntervalEffect({ autosaveDataRef, draftPendingRef, isMonthClosedForPlanning, savedContentRef, setLastAutosaveTime });

  const hasUnsavedChangesRef = useRef<() => boolean>(() => false);
  // Prevent closing the tab with unsaved modifications
  useBeforeUnloadEffect({ hasUnsavedChangesRef, selectedDate });

  // Pre-filled rows helpers for Maintenance & Extraction

  const getDefaultExtractionRows = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', forDate: string = selectedDate): ExcelExtraction[] => getDefaultExtractionRowsImpl({ platformSettings }, post, forDate);

  // Registre des cahiers + jours scellés : fenêtre de dates (lib/sharedData.ts). Par défaut les 180 derniers jours ;
  // le bouton « Charger les cahiers plus anciens » l'élargit. Les deux listes partagent la même borne : toute fiche
  // affichée a donc son registre scellé connu (la garde de suppression reste exacte).
  useHistoryEffect({ activeSiteId, historyFrom, historyWanted, setPlanningsHistory, setProductionDates });

  // Load baseline master configuration lists & historical saved sheets from Firestore
  useCatalogsEffect({ activeSiteId, markLoaded, setChantiers, setEmployees, setPlatformSettings });

  // Synchronize Deletion Logs Tracker ONLY when user profile is loaded
  useDeletionLogsEffect({ profile, setDeletedLogs });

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
  useModificationRequestsEffect({ activeSiteId, selectedDate, setModRequests });

  const loadPlanningWorkbook = () => loadPlanningWorkbookImpl({ activeSiteId, catalogsRef, getDefaultExtractionRows, loadSeqRef, loadedModRef, savedContentRef, selectedDate, setBoulonnageRowsByPost, setDeblayageRowsByPost, setDraftAvailable, setExtractionRowsByPost, setIsPlanningSavedInDb, setLoadError, setLoading, setMaintenanceRowsByPost, setMinageRowsByPost, setSectorBoutefeus, setSectorChiefs, setSignatureInfo, setValidationInfo });

  // Vrai quand la grille affichée diffère de ce qui est enregistré (vraies modifications non gravées).
  const hasUnsavedChanges = (): boolean => hasUnsavedChangesImpl({ boulonnageRowsByPost, deblayageRowsByPost, extractionRowsByPost, loadError, loading, maintenanceRowsByPost, minageRowsByPost, savedContentRef, sectorBoutefeus, sectorChiefs, workbookInitialized });
  hasUnsavedChangesRef.current = hasUnsavedChanges;

  // Changer de date abandonne les saisies non gravées : on demande confirmation (sauf fiche verrouillée, où rien ne peut être saisi).
  const requestDateChange = (newDate: string, then?: () => void) => requestDateChangeImpl({ hasUnsavedChanges, isLockedByNiveau2, isMonthClosedForPlanning, safeConfirm, selectedDate, setSelectedDate }, newDate, then);

  const requestReload = () => requestReloadImpl({ hasUnsavedChanges, isLockedByNiveau2, isMonthClosedForPlanning, loadPlanningWorkbook, safeConfirm });

  const restoreLocalDraft = () => restoreLocalDraftImpl({ draftAvailable, safeAlert, selectedDate, setBoulonnageRowsByPost, setDeblayageRowsByPost, setDraftAvailable, setDuplicatedFromDayData, setExtractionRowsByPost, setLastAutosaveTime, setMaintenanceRowsByPost, setMinageRowsByPost, setSectorBoutefeus, setSectorChiefs, setYesterdayDateStr });

  const discardLocalDraft = () => discardLocalDraftImpl({ selectedDate, setDraftAvailable });

  // Personnel lookup helper — index O(1) mémoïsé (clé = matricule en MAJUSCULES, employés actifs uniquement)
  const activeEmployeesByMatricule = useActiveEmployeesByMatricule({ employees });

  const getEmployeeName = (matricule: string) => {
    if (!matricule) return '';
    const emp = activeEmployeesByMatricule.get(String(matricule).trim().toUpperCase());
    if (!emp) return '';
    // Pas de « (undefined) » quand la fiche personnel n'a pas de fonction renseignée
    return emp.fonction ? `${emp.nom} ${emp.prenom} (${emp.fonction})` : `${emp.nom} ${emp.prenom}`;
  };

  // Index O(1) mémoïsé des chantiers par id (utilisé dans le rendu des grilles)
  const chantiersById = useChantiersById({ chantiers });

  // Totaux d'explosifs par poste — pré-calculés (évite 3 reduce par rendu dans la boucle d'affichage)
  const explosifsTotauxParPoste = useExplosifsTotauxParPoste({ minageRowsByPost });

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
  const buildPrintData = (): PlanningPrintData => buildPrintDataImpl({ boulonnageRowsByPost, deblayageRowsByPost, extractionRowsByPost, isPlanningSavedInDb, maintenanceRowsByPost, minageRowsByPost, planningProductionDate, platformSettings, printChantier, printName, sectorBoutefeus, sectorChiefs, selectedDate, validationInfo });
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


  // Cell state modifier handlers
  const handleToggleManualOverride = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => handleToggleManualOverrideImpl({ minageRowsByPost, platformSettings, setMinageRowsByPost }, post, flatIdx);

  const updateMinageCell = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelMinage, value: any) => updateMinageCellImpl({ chantiers, employees, minageRowsByPost, platformSettings, setMinageRowsByPost }, post, index, field, value);

  const updateDeblayageCell = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelDeblayage, value: any) => updateDeblayageCellImpl({ deblayageRowsByPost, employees, platformSettings, setDeblayageRowsByPost }, post, index, field, value);

  const updateExtractionCell = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelExtraction, value: any) => updateExtractionCellImpl({ setExtractionRowsByPost }, post, index, field, value);

  const updateMaintenanceCell = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelMaintenance, value: any) => updateMaintenanceCellImpl({ employees, maintenanceRowsByPost, setMaintenanceRowsByPost }, post, index, field, value);

  const addRowToMaintenance = (post: 'Poste 1' | 'Poste 2' | 'Poste 3') => addRowToMaintenanceImpl({ maintenanceRowsByPost, setMaintenanceRowsByPost }, post);

  const deleteMaintenanceRowAt = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number) => deleteMaintenanceRowAtImpl({ setMaintenanceRowsByPost }, post, index);

  const getMobilisedMatricules = () => getMobilisedMatriculesImpl({ boulonnageRowsByPost, chantiers, deblayageRowsByPost, extractionRowsByPost, getEmployeeName, maintenanceRowsByPost, minageRowsByPost });

  const addRowToBoulonnageSector = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', sec: string) => addRowToBoulonnageSectorImpl({ boulonnageRowsByPost, setBoulonnageRowsByPost }, post, sec);

  const isBoulonnageRowRemovable = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => isBoulonnageRowRemovableImpl({ boulonnageRowsByPost }, post, flatIdx);

  const deleteBoulonnageRowAt = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => deleteBoulonnageRowAtImpl({ setBoulonnageRowsByPost }, post, flatIdx);

  const addBoltingForSector = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', sector: string) => addBoltingForSectorImpl({ addRowToBoulonnageSector, safeAlert, setActiveSheetTab }, post, sector);

  const updateBoulonnageCell = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelBoulonnage, value: any) => updateBoulonnageCellImpl({ boulonnageRowsByPost, chantiersById, employees, safeConfirm, setBoulonnageRowsByPost, sondageStatusOf }, post, index, field, value);

  const addRowToMinageSector = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', sec: string) => addRowToMinageSectorImpl({ minageRowsByPost, platformSettings, setMinageRowsByPost }, post, sec);

  const isMinageRowRemovable = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => isMinageRowRemovableImpl({ minageRowsByPost }, post, flatIdx);

  const deleteMinageRowAt = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => deleteMinageRowAtImpl({ setMinageRowsByPost }, post, flatIdx);

  const addRowToDeblayageSector = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', sec: string) => addRowToDeblayageSectorImpl({ deblayageRowsByPost, setDeblayageRowsByPost }, post, sec);

  const addStockRowToDeblayageSector = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', sec: string) => addStockRowToDeblayageSectorImpl({ deblayageRowsByPost, setDeblayageRowsByPost }, post, sec);

  const addGoulouteRowToDeblayageSector = (post: 'Poste 1' | 'Poste 2' | 'Poste 3') => addGoulouteRowToDeblayageSectorImpl({ deblayageRowsByPost, setDeblayageRowsByPost }, post);

  const addFosseRowToDeblayageSector = (post: 'Poste 1' | 'Poste 2' | 'Poste 3') => addFosseRowToDeblayageSectorImpl({ deblayageRowsByPost, setDeblayageRowsByPost }, post);

  const isDeblayageRowRemovable = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => isDeblayageRowRemovableImpl({ deblayageRowsByPost }, post, flatIdx);

  const deleteDeblayageRowAt = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => deleteDeblayageRowAtImpl({ setDeblayageRowsByPost }, post, flatIdx);

  const triggerDuplicatePreviousDay = () => triggerDuplicatePreviousDayImpl({ isLockedByNiveau2, isMonthClosedForPlanning, loadError, loading, safeAlert, selectedDate, setIsDuplicationWarningModalOpen, setYesterdayDateStr });

  const confirmDuplicateYesterday = () => confirmDuplicateYesterdayImpl({ activeSiteId, chantiers, employees, getDefaultExtractionRows, isLockedByNiveau2, isMonthClosedForPlanning, loadSeqRef, platformSettings, safeAlert, selectedDate, setBoulonnageRowsByPost, setDeblayageRowsByPost, setDraftAvailable, setDuplicatedFromDayData, setExtractionRowsByPost, setIsDuplicationWarningModalOpen, setIsEcartAccepted, setLoading, setMaintenanceRowsByPost, setMinageRowsByPost, setSectorBoutefeus, setSectorChiefs, yesterdayDateStr });

  const getPlanningDifferences = (): { type: string; post: string; desc: string }[] => getPlanningDifferencesImpl({ boulonnageRowsByPost, chantiers, deblayageRowsByPost, duplicatedFromDayData, extractionRowsByPost, getEmployeeName, maintenanceRowsByPost, minageRowsByPost, sectorBoutefeus, sectorChiefs });


  const getPlanningValidationReport = () => getPlanningValidationReportImpl({ activeEmployeesByMatricule, boulonnageRowsByPost, deblayageRowsByPost, extractionRowsByPost, maintenanceRowsByPost, minageRowsByPost, platformSettings, sectorBoutefeus, sectorChiefs, selectedDate });

  // Master Workbook Persistence and Sync to granular discrete planning collection
  const savePlanningWorkbook = () => savePlanningWorkbookImpl({ chantiers, duplicatedFromDayData, getPlanningValidationReport, isEcartAccepted, isLockedByNiveau2, isMonthClosedForPlanning, loadError, loading, minageRowsByPost, safeAlert, setIsPreSaveModalOpen, setPreSaveReport, setSaveStatus, yesterdayDateStr });

  const confirmSave = (force: boolean = false) => confirmSaveImpl({ activeSiteId, boulonnageRowsByPost, chantiers, confirmSave, deblayageRowsByPost, employees, extractionRowsByPost, isLockedByNiveau2, isMonthClosedForPlanning, loadError, loadedModRef, maintenanceRowsByPost, minageRowsByPost, planningMonthKey, profile, safeAlert, safeConfirm, savedContentRef, sectorBoutefeus, sectorChiefs, selectedDate, setDraftAvailable, setIsPlanningSavedInDb, setIsPreSaveModalOpen, setPreSaveReport, setSaveStatus, setSignatureInfo, user }, force);

  const validatePlanningWorkbook = () => validatePlanningWorkbookImpl({ activeSiteId, hasUnsavedChanges, isLockedByNiveau2, isMonthClosedForPlanning, isPlanningSavedInDb, loadError, loading, profile, safeAlert, safeConfirm, selectedDate, setSaveStatus, setValidationInfo, user });

  const handleDeleteHistoryRecord = (record: any) => handleDeleteHistoryRecordImpl({ closuresMap, productionDates, profile, safeAlert, setIsDeleteModalOpen, setRecordToDelete }, record);

  const confirmDeleteRecord = () => confirmDeleteRecordImpl({ activeSiteId, loadPlanningWorkbook, recordToDelete, safeAlert, selectedDate, setIsDeleteModalOpen, setRecordToDelete, user });

  const submitModificationRequest = () => submitModificationRequestImpl({ activeSiteId, requestReason, safeAlert, selectedDate, setIsRequestModalOpen, setRequestReason, user });

  const totalMeterageEstime = [
    ...(minageRowsByPost['Poste 1'] || []),
    ...(minageRowsByPost['Poste 2'] || []),
    ...(minageRowsByPost['Poste 3'] || [])
  ].filter(r => !isVoleeRow(r) && r.chantierId && (r.minerMatricule || r.assistantMatricule))
   .reduce((sum, r) => sum + countedStoredMeterage(r), 0); // porte du métrage : un creusement divers = 0 m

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

  const renderPlanningStatusBanner = () => renderPlanningStatusBannerImpl({ currentTime, isLockedByNiveau2, isMonthClosedForPlanning, isPlanningSavedInDb, modRequests, monthClosureInfo, planningMonthKey, planningProductionDate, selectedDate, setIsRequestModalOpen, setRequestReason, validationInfo });

  // Matricules déjà planifiés dans la feuille (toutes postes/onglets) : les suggestions les proposent en dernier.
  const mobilisedMatriculesSet = new Set<string>(getMobilisedMatricules().map(m => m.matricule));

  return (
    <MobilisedMatriculesContext.Provider value={mobilisedMatriculesSet}>
    <div className="space-y-4">
      {/* Unified Header Banner with Banner excellence image */}
      {renderPlanningHeaderImpl({ boulonnageRowsByPost, chantiers, deblayageRowsByPost, employees, extractionRowsByPost, generatePrintSheet, generatingPrint, historyWanted, isLockedByNiveau2, isMonthClosedForPlanning, isPlanningSavedInDb, lastAutosaveTime, loadError, loading, maintenanceRowsByPost, minageRowsByPost, planningProductionDate, planningsHistory, requestDateChange, requestReload, savePlanningWorkbook, saveStatus, sectorBoutefeus, sectorChiefs, selectedDate, setIsAuditDrawerOpen, setViewMode, triggerDuplicatePreviousDay, validatePlanningWorkbook, validationInfo, viewMode })}

      {loading ? (
        <div className="py-20 text-center text-[10px] font-bold text-slate-500 uppercase tracking-widest animate-pulse">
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
          {renderWorkbookImpl({ activeSheetTab, addBoltingForSector, addFosseRowToDeblayageSector, addGoulouteRowToDeblayageSector, addRowToBoulonnageSector, addRowToDeblayageSector, addRowToMaintenance, addRowToMinageSector, addStockRowToDeblayageSector, annexTypeList, boulonnageRowsByPost, chantiers, chantiersById, deblayageRowsByPost, deleteBoulonnageRowAt, deleteDeblayageRowAt, deleteMaintenanceRowAt, deleteMinageRowAt, discardLocalDraft, draftAvailable, duplicatedFromDayData, employees, explosifsTotauxParPoste, extractionRowsByPost, getEmployeeName, getMobilisedMatricules, getPlanningDifferences, handleToggleManualOverride, isBoulonnageRowRemovable, isDeblayageRowRemovable, isEcartAccepted, isLockedByNiveau2, isMinageRowRemovable, isMonthClosedForPlanning, maintenanceRowsByPost, minageRowsByPost, platformSettings, renderPlanningStatusBanner, restoreLocalDraft, safeConfirm, sectorBoutefeus, sectorChiefs, selectedDate, setActiveSheetTab, setIsEcartAccepted, setSectorBoutefeus, setSectorChiefs, setShowDuplicateDetails, showDuplicateDetails, sondageStatusOf, updateBoulonnageCell, updateDeblayageCell, updateExtractionCell, updateMaintenanceCell, updateMinageCell, yesterdayDateStr })}

          {/* INTEGRATED FULL-WIDTH BOTTOM SUMMARY BAR */}
          {renderSummaryBarImpl({ completenessStats, isLockedByNiveau2, isMonthClosedForPlanning, isPlanningSavedInDb, loadError, loading, profile, savePlanningWorkbook, saveStatus, totalMeterageEstime, user, validatePlanningWorkbook, validationInfo })}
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
        renderDeleteWarningModalImpl({ confirmDeleteRecord, recordToDelete, setIsDeleteModalOpen, setRecordToDelete })
      )}


      {/* WARNING MODAL FOR J-1 PLANNING DUPLICATION */}
      {isDuplicationWarningModalOpen && (
        renderDuplicationWarningModalImpl({ confirmDuplicateYesterday, selectedDate, setIsDuplicationWarningModalOpen, yesterdayDateStr })
      )}

      {/* MODAL FOR MODIFICATION REQUEST UNDER VERROUILLAGE NIVEAU 2 */}
      {isRequestModalOpen && (
        renderModificationRequestModalImpl({ requestReason, selectedDate, setIsRequestModalOpen, setRequestReason, submitModificationRequest })
      )}

      {/* MODAL DE PRÉ-ENREGISTREMENT ET VALIDATION DES TOTAUX */}
      {isPreSaveModalOpen && preSaveReport && (
        renderPreSaveModalImpl({ confirmSave, preSaveReport, selectedDate, setIsPreSaveModalOpen, setPreSaveReport })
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
