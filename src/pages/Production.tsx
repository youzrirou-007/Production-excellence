import React, { useState, useEffect, useRef } from 'react';
import { Clock, Sparkles, AlertTriangle, RotateCcw, CheckCircle, Info, Lock, Pencil, Calendar } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSite } from '../contexts/SiteContext';
import { annexTypesOf } from '../lib/operationTypes';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { countPendingMinageGaps } from '../lib/nonRealisation';
import {
  isPresenceTracked,
  type PresenceGap
} from '../lib/planPresence';
import { getWagonsTargetForRegisterDate, WagonsTargetEntry } from '../lib/wagonsTarget';
import { isSealedRegister, effectiveRegisterStatus } from '../lib/registerStatus';
import { monthKeyForDate, ClosuresMap } from '../lib/closurePeriods';
import { serverNow } from '../lib/serverClock';
import { type ApprovalRequest } from '../lib/approvals';
import { isUnsealWindowOpen, unsealWindowEndsAt } from '../lib/registerSeal';
import { TraceEntry } from '../components/TraceChanges';
import { format } from 'date-fns';
import { confirmDialog, infoDialog } from '../components/ConfirmHost';
import type { ExcelMinage, ExcelDeblayage, ExcelExtraction, ExcelMaintenance, ExcelBoulonnage, ExcelRow, SectorPerson, PostEncadrementPlan } from '../features/registre/types';
import { createEmptyExtraction as createEmptyExtractionImpl, normalizeLoadedExtraction as normalizeLoadedExtractionImpl, generateSaisieLibreDefaults as generateSaisieLibreDefaultsImpl } from '../features/registre/lib/rows';
import { mapToExcelRowArray as mapToExcelRowArrayImpl, generateFromPlan as generateFromPlanImpl } from '../features/registre/lib/fromPlan';
import { calculateAnomalies as calculateAnomaliesImpl } from '../features/registre/lib/anomalies';
import { standardizeHours as standardizeHoursImpl } from '../features/registre/lib/hours';
import { restoreDraft as restoreDraftImpl, discardDraft as discardDraftImpl, loadGlobalWorkbook as loadGlobalWorkbookImpl } from '../features/registre/actions/load';
import { saveWorkbook as saveWorkbookImpl, validateEnteredMatricules as validateEnteredMatriculesImpl, commitSealAndSave as commitSealAndSaveImpl } from '../features/registre/actions/seal';
import { isFreeEntryDraft, planSheetArrived } from '../lib/sealChecks';
import { planningIdForProductionDate } from '../lib/plannedMeterage';
import { notify } from '../components/ToastHost';
import { openUnsealDialog as openUnsealDialogImpl, submitUnsealDialog as submitUnsealDialogImpl } from '../features/registre/actions/unseal';
import { exportPlanningToProduction as exportPlanningToProductionImpl, savePresenceCause as savePresenceCauseImpl } from '../features/registre/actions/bridge';
import { focusCell as focusCellImpl, handleKeyDown as handleKeyDownImpl } from '../features/registre/editing/keyboard';
import { updateSectorChief as updateSectorChiefImpl, setSectorBoutefeu as setSectorBoutefeuImpl, updateMinageCell as updateMinageCellImpl, handleToggleVoleeRatee as handleToggleVoleeRateeImpl, updateDeblayageCell as updateDeblayageCellImpl, updateExtractionCell as updateExtractionCellImpl, updateMaintenanceCell as updateMaintenanceCellImpl, updateBoulonnageCell as updateBoulonnageCellImpl } from '../features/registre/editing/cells';
import { addMinageRowForSector as addMinageRowForSectorImpl, deleteMinageRow as deleteMinageRowImpl, addDeblayageRow as addDeblayageRowImpl, deleteDeblayageRow as deleteDeblayageRowImpl, addMaintenanceRow as addMaintenanceRowImpl, deleteMaintenanceRow as deleteMaintenanceRowImpl, addBoulonnageRow as addBoulonnageRowImpl, deleteBoulonnageRow as deleteBoulonnageRowImpl, addDeblayageRowForSector as addDeblayageRowForSectorImpl } from '../features/registre/editing/rows';
import { sectorOfRow as sectorOfRowImpl, plannedDeblayageVolume as plannedDeblayageVolumeImpl, renderDeblayageSectorCards as renderDeblayageSectorCardsImpl } from '../features/registre/sheets/deblayage';
import { renderMinageUnifiedTable as renderMinageUnifiedTableImpl } from '../features/registre/sheets/minage';
import { encadrementPlanFromSheet as encadrementPlanFromSheetImpl, buildDefaultSectorChefs as buildDefaultSectorChefsImpl } from '../features/registre/lib/encadrement';
import { renderHistoryTable as renderHistoryTableImpl } from '../features/registre/components/HistoryTable';
import { renderFooterTray as renderFooterTrayImpl } from '../features/registre/components/FooterTray';
import { renderPresencePanel as renderPresencePanelImpl } from '../features/registre/components/PresencePanel';
import { renderRegistreHeader as renderRegistreHeaderImpl } from '../features/registre/components/RegistreHeader';
import { renderDialogs as renderDialogsImpl } from '../features/registre/components/Dialogs';
import { renderWorkbook as renderWorkbookImpl } from '../features/registre/components/Workbook';
import { usePresenceGaps, useArchiveRows, useChantierRealMeterageMap } from '../features/registre/hooks/derived';
import { useWorkbookLoadEffect, useBeforeUnloadEffect, useDraftSaveEffect, useDraftCheckEffect } from '../features/registre/hooks/workbook';
import { usePendingUnsealEffect, useFirstSealEffect, useClosuresEffect, useRealtimeListenersEffect, usePresenceCausesEffect, useRegisterHistoryEffect } from '../features/registre/hooks/subscriptions';

// Aucune donnée fictive de secours (secteurs, employés, engins) : si une collection est vide
// ou inaccessible, l'écran reste vide plutôt que d'afficher de faux noms.

export const Production: React.FC = () => {
  const { user, profile } = useAuth();
  const { activeSiteId } = useSite();

  // Navigation clavier façon Excel (même comportement que la page Planification) :
  //  - Entrée ou flèche bas : même colonne, ligne suivante ; flèche haut : ligne précédente ;
  //  - flèche droite / gauche : colonne suivante / précédente (quand le curseur est au bout du texte) ;
  //  - dans une case numérique, les flèches haut / bas changent la valeur : Maj + flèche pour se déplacer.
  // Hors tableau (fiches), Entrée passe au champ suivant de la fiche.
  const FOCUSABLE = 'input:not([disabled]):not([readonly]):not([type="hidden"]), select:not([disabled])';
  const focusCell = (el: Element | null | undefined) => focusCellImpl({ FOCUSABLE }, el);
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => handleKeyDownImpl({ FOCUSABLE, focusCell }, e);
  
  // App views: 'sheet' (Excel Mode) or 'history' (Consolidated list)
  const [viewMode, setViewMode] = useState<'sheet' | 'history'>('sheet');
  const [activeSheetTab, setActiveSheetTab] = useState<'minage' | 'deblayage' | 'extraction' | 'maintenance' | 'boulonnage'>('minage');
  // Types de travaux annexes : 6 types officiels + types ajoutés dans l'Administration
  const { settings: rawPlatformSettingsForAnnex } = usePlatformSettings();
  const annexTypeList = React.useMemo(() => annexTypesOf(rawPlatformSettingsForAnnex), [rawPlatformSettingsForAnnex]);
  
  // Core filters
  const [selectedDate, setSelectedDate] = useState(() => format(new Date(serverNow()), 'yyyy-MM-dd'));

  // Platform Settings State
  const [platformSettings, setPlatformSettings] = useState<{
    sectors: string[];
    engines: string[];
    oils: string[];
    defaultWagonsTarget?: number;
    wagonsTargetHistory?: WagonsTargetEntry[];
    advance_18m?: number;
    advance_24m?: number;
    lhdBucketCapacities?: Record<string, number>;
  }>({
    sectors: ['Imiter 1', 'Imiter 2', 'Imiter Est'],
    engines: ['ST2D 1', 'ST2D 3', 'ST2D 4', 'ST2D 5', 'ST2D 6', 'ST2G'],
    oils: ['Huile Moteur 15W40', 'Huile Hydraulique HV46', 'Huile Hydraulique HV68', 'Huile Transmission SAE30', 'Huile Transmission SAE50', 'Graisse Extrême Pression'],
    defaultWagonsTarget: 45,
    advance_18m: 1.7,
    advance_24m: 2.3
  });

  const [isMonthClosed, setIsMonthClosed] = useState(false);

  // Objectif de wagons par poste de la journée affichée : valeur en vigueur à la date du planning (veille du registre).
  // Les anciennes dates gardent leur objectif d'origine ; une cible déjà enregistrée sur une ligne (même 0) n'est jamais écrasée.
  const wagonsTargetOfRegisterDay = getWagonsTargetForRegisterDate(platformSettings, selectedDate);

  // Premier scellement du registre affiché (document write-once `production_seals`, heure serveur) : point de départ de la
  // fenêtre de descellement libre de 48 h pour le terrain. `null` = inconnu (registre scellé avant cette règle, ou pas encore scellé).
  const [firstSealedMs, setFirstSealedMs] = useState<number | null>(null);
  // Demande de descellement (> 48 h) déjà envoyée par l'utilisateur pour le registre affiché, en attente de la Direction.
  // Historique tracé du registre affiché (descellements, rescellements avec avant → après)
  const [registerHistory, setRegisterHistory] = useState<any[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  useRegisterHistoryEffect({ selectedDate, setHistoryOpen, setRegisterHistory });
  const [pendingUnsealRequest, setPendingUnsealRequest] = useState<ApprovalRequest | null>(null);
  // Dialogue « motif » du descellement (direct) ou de la demande à la Direction.
  const [unsealDialog, setUnsealDialog] = useState<{ mode: 'direct' | 'request'; reason: string; busy: boolean; error: string } | null>(null);
  // Fait avancer l'affichage du compte à rebours de la fenêtre de 48 h (une fois par minute).
  const [, setClockTick] = useState(0);

  // Master lists from Firebase
  // Carte complète des clôtures (Règle B) + mois sélectionné pour filtrer les Archives par mois de clôture.
  const [closuresMap, setClosuresMap] = useState<ClosuresMap>({});
  const [archiveMonth, setArchiveMonth] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [chantiers, setChantiers] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [plannings, setPlannings] = useState<any[]>([]);
  const [allPlanningSheets, setAllPlanningSheets] = useState<any[]>([]);
  const [allProductionDocs, setAllProductionDocs] = useState<any[]>([]);
  // Métrage réel cumulé par chantier, calculé depuis les registres journaliers (jamais depuis le champ manuel `currentMeterage`)
  const chantierRealMeterageMap = useChantierRealMeterageMap({ allProductionDocs, chantiers });
  const [loading, setLoading] = useState(false);
  // Échec de chargement du registre : la grille est masquée (jamais les données d'une autre date) et la gravure est refusée — comme la Planification.
  const [loadError, setLoadError] = useState('');
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [isTemplateLoaded, setIsTemplateLoaded] = useState(false);
  const [templateDateHint, setTemplateDateHint] = useState('');
  const [noPlanFound, setNoPlanFound] = useState(false);
  const [planFoundType, setPlanFoundType] = useState<'same_date' | 'yesterday' | 'none'>('none');
  const [structureEditMode, setStructureEditMode] = useState<boolean>(false);
  
  
  // Custom non-blocking popups
  // Explications déjà traitées pour la date affichée (expliquées ou « non justifiées »).
  const [resolvedExplanationIds, setResolvedExplanationIds] = useState<ReadonlySet<string>>(() => new Set<string>());
  // Causes d'absence déjà enregistrées pour la date affichée (personnel planifié absent du réalisé).
  const [presenceExplanations, setPresenceExplanations] = useState<Record<string, any>>({});

  usePresenceCausesEffect({ selectedDate, setPresenceExplanations, setResolvedExplanationIds, user });

  // Écarts à justifier = volées ratées (V.R) ou à rendement faible du registre scellé, pas encore expliquées.
  const unexplainedGaps = React.useMemo(() => {
    const prodDoc = allProductionDocs.find(d => d.id === selectedDate);
    if (!prodDoc || !isSealedRegister(prodDoc)) return 0;
    return countPendingMinageGaps([{ ...prodDoc, date: prodDoc.date || selectedDate }], resolvedExplanationIds);
  }, [allProductionDocs, selectedDate, resolvedExplanationIds]);

  // Archives (Livre d'Or) : un registre scellé = une ligne, TOUJOURS recalculée depuis les registres `production` avec le même
  // moteur que le Rapport journalier, Analytics et l'Espace DT. Un registre descellé quitte les Archives ; il n'y a plus de copie figée.
  const sealedRegisterCount = React.useMemo(
    () => allProductionDocs.filter(d => isSealedRegister(d)).length,
    [allProductionDocs]
  );
  const archiveRows = useArchiveRows({ allPlanningSheets, allProductionDocs, archiveMonth, closuresMap, platformSettings });

  const safeConfirm = (message: string, onConfirm: () => void, onCancel?: () => void) => {
    void confirmDialog({ title: 'Confirmation SMI', message, tone: /supprim|effac|écras|annul|descell|rouvr|réouv|définitiv|irréversible/i.test(message) ? 'danger' : 'primary' })
      .then((ok) => { if (ok) onConfirm(); else onCancel?.(); });
  };

  const safeAlert = (message: string, title: string = "Signalement du bureau technique", type: 'error' | 'info' | 'success' = 'info') => {
    void infoDialog({ title, message, tone: type === 'error' ? 'danger' : type === 'success' ? 'success' : 'info' });
  };
  
  // Pont d'Exportation de Planification states
  const [syncingBridge, setSyncingBridge] = useState<boolean>(false);
  const [bridgeSuccessDate, setBridgeSuccessDate] = useState<string>('');
  const [bridgeDate, setBridgeDate] = useState<string>('');

  // Excel grids state for Poste 1
  const [p1MinageRows, setP1MinageRows] = useState<ExcelRow<ExcelMinage>[]>([]);
  const [p1DeblayageRows, setP1DeblayageRows] = useState<ExcelRow<ExcelDeblayage>[]>([]);
  const [p1BoulonnageRows, setP1BoulonnageRows] = useState<ExcelRow<ExcelBoulonnage>[]>([]);
  const [p1ExtractionRowsRaw, setP1ExtractionRowsRaw] = useState<ExcelRow<ExcelExtraction>[]>([]);
  const [p1MaintenanceRows, setP1MaintenanceRows] = useState<ExcelRow<ExcelMaintenance>[]>([]);
  const [p1ChiefMatricule, setP1ChiefMatricule] = useState<string>('');
  const [p1ChiefName, setP1ChiefName] = useState<string>('');
  const [p1SecondChiefMatricule, setP1SecondChiefMatricule] = useState<string>('');
  const [p1SecondChiefName, setP1SecondChiefName] = useState<string>('');
  const [p1SectorChefs, setP1SectorChefs] = useState<{ [key: string]: { chiefMatricule: string; chiefName: string; secondChiefMatricule: string; secondChiefName: string; } }>({
    'Imiter 2': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Imiter 1': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Imiter Est': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Autres / Non Classés': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' }
  });

  // Excel grids state for Poste 2
  const [p2MinageRows, setP2MinageRows] = useState<ExcelRow<ExcelMinage>[]>([]);
  const [p2DeblayageRows, setP2DeblayageRows] = useState<ExcelRow<ExcelDeblayage>[]>([]);
  const [p2BoulonnageRows, setP2BoulonnageRows] = useState<ExcelRow<ExcelBoulonnage>[]>([]);
  const [p2ExtractionRowsRaw, setP2ExtractionRowsRaw] = useState<ExcelRow<ExcelExtraction>[]>([]);
  const [p2MaintenanceRows, setP2MaintenanceRows] = useState<ExcelRow<ExcelMaintenance>[]>([]);
  const [p2ChiefMatricule, setP2ChiefMatricule] = useState<string>('');
  const [p2ChiefName, setP2ChiefName] = useState<string>('');
  const [p2SecondChiefMatricule, setP2SecondChiefMatricule] = useState<string>('');
  const [p2SecondChiefName, setP2SecondChiefName] = useState<string>('');
  const [p2SectorChefs, setP2SectorChefs] = useState<{ [key: string]: { chiefMatricule: string; chiefName: string; secondChiefMatricule: string; secondChiefName: string; } }>({
    'Imiter 2': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Imiter 1': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Imiter Est': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Autres / Non Classés': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' }
  });

  // Excel grids state for Poste 3
  const [p3MinageRows, setP3MinageRows] = useState<ExcelRow<ExcelMinage>[]>([]);
  const [p3DeblayageRows, setP3DeblayageRows] = useState<ExcelRow<ExcelDeblayage>[]>([]);
  const [p3BoulonnageRows, setP3BoulonnageRows] = useState<ExcelRow<ExcelBoulonnage>[]>([]);
  const [p3ExtractionRowsRaw, setP3ExtractionRowsRaw] = useState<ExcelRow<ExcelExtraction>[]>([]);
  const [p3MaintenanceRows, setP3MaintenanceRows] = useState<ExcelRow<ExcelMaintenance>[]>([]);
  const [p3ChiefMatricule, setP3ChiefMatricule] = useState<string>('');
  const [p3ChiefName, setP3ChiefName] = useState<string>('');
  const [p3SecondChiefMatricule, setP3SecondChiefMatricule] = useState<string>('');
  const [p3SecondChiefName, setP3SecondChiefName] = useState<string>('');
  const [p3SectorChefs, setP3SectorChefs] = useState<{ [key: string]: { chiefMatricule: string; chiefName: string; secondChiefMatricule: string; secondChiefName: string; } }>({
    'Imiter 2': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Imiter 1': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Imiter Est': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Autres / Non Classés': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' }
  });

  // Valeurs d'une ligne au moment où on la déclare « volée ratée » (rendues si on annule la V.R).
  const voleeRateeBackupRef = React.useRef<Record<string, Partial<ExcelMinage>>>({});

  // Boutefeu RÉEL par secteur et par poste (prérempli depuis la fiche de planification, modifiable comme toute l'équipe).
  const EMPTY_ENCADREMENT_PLAN: PostEncadrementPlan = { sectorChiefs: {}, sectorBoutefeus: {} };
  const [sectorBoutefeusByPost, setSectorBoutefeusByPost] = useState<Record<string, Record<string, SectorPerson>>>({ 'Poste 1': {}, 'Poste 2': {}, 'Poste 3': {} });
  // Encadrement PLANIFIÉ (chefs et boutefeux de la fiche de la veille) : sert à savoir qui était prévu et n'est pas venu.
  const [planEncadrementByPost, setPlanEncadrementByPost] = useState<Record<string, PostEncadrementPlan>>({ 'Poste 1': EMPTY_ENCADREMENT_PLAN, 'Poste 2': EMPTY_ENCADREMENT_PLAN, 'Poste 3': EMPTY_ENCADREMENT_PLAN });

  /** Chefs et boutefeux planifiés d'un poste, lus dans une fiche `daily_planning_sheets`. */
  const encadrementPlanFromSheet = (sheet: any, pName: string): PostEncadrementPlan => encadrementPlanFromSheetImpl({ EMPTY_ENCADREMENT_PLAN }, sheet, pName);

  const setSectorBoutefeu = (postName: string, sectorName: string, matricule: string, name: string) => setSectorBoutefeuImpl({ setSectorBoutefeusByPost }, postName, sectorName, matricule, name);

  // Helper to build default main sector-level chiefs
  const buildDefaultSectorChefs = (pName: string, yesterdayStr: string, planSheet?: any) => buildDefaultSectorChefsImpl({ employees, encadrementPlanFromSheet, plannings }, pName, yesterdayStr, planSheet);

  const createEmptyExtraction = (start: string = '08:00', end: string = '13:30'): ExcelExtraction => createEmptyExtractionImpl({ wagonsTargetOfRegisterDay }, start, end);

  const normalizeLoadedExtraction = (rows: ExcelRow<ExcelExtraction>[]): ExcelRow<ExcelExtraction>[] => normalizeLoadedExtractionImpl({ createEmptyExtraction, wagonsTargetOfRegisterDay }, rows);

  const p1ExtractionRows = normalizeLoadedExtraction(p1ExtractionRowsRaw);
  const p2ExtractionRows = normalizeLoadedExtraction(p2ExtractionRowsRaw);
  const p3ExtractionRows = normalizeLoadedExtraction(p3ExtractionRowsRaw);

  const setP1ExtractionRows = (val: any) => {
    if (typeof val === 'function') {
      setP1ExtractionRowsRaw(prev => val(normalizeLoadedExtraction(prev)));
    } else {
      setP1ExtractionRowsRaw(normalizeLoadedExtraction(val));
    }
  };
  const setP2ExtractionRows = (val: any) => {
    if (typeof val === 'function') {
      setP2ExtractionRowsRaw(prev => val(normalizeLoadedExtraction(prev)));
    } else {
      setP2ExtractionRowsRaw(normalizeLoadedExtraction(val));
    }
  };
  const setP3ExtractionRows = (val: any) => {
    if (typeof val === 'function') {
      setP3ExtractionRowsRaw(prev => val(normalizeLoadedExtraction(prev)));
    } else {
      setP3ExtractionRowsRaw(normalizeLoadedExtraction(val));
    }
  };

  const mapToExcelRowArray = <T,>(arr: any[], defaultCreatorWithSector: (sec: string) => T): ExcelRow<T>[] => mapToExcelRowArrayImpl({ chantiers }, arr, defaultCreatorWithSector);

  const generateFromPlan = <T,>(plannedList: T[], defaultCreatorWithSector: (sec: string) => T, postName: string, typeName: string): ExcelRow<T>[] => generateFromPlanImpl({ chantiers, wagonsTargetOfRegisterDay }, plannedList, defaultCreatorWithSector, postName, typeName);

  const generateSaisieLibreDefaults = (postName: string) => generateSaisieLibreDefaultsImpl({ createEmptyExtraction }, postName);

  // Local draft state to prevent losing inputted data
  const [draftAvailable, setDraftAvailable] = useState<boolean>(false);
  /** Contenu tel que chargé (référence pour savoir s'il y a de vraies modifications) ; null = à reprendre après le prochain chargement. */
  const draftBaselineRef = useRef<{ date: string; json: string } | null>(null);
  const liveDraftJsonRef = useRef<string | null>(null);
  const draftPendingRef = useRef(false); // bannière « Brouillon détecté » affichée : le brouillon ne doit JAMAIS être effacé tant qu'on n'a pas choisi
  /** Registre en lecture seule (mois clôturé ou scellé), lu par la sauvegarde automatique déclarée plus haut. */
  const readOnlyRef = useRef(false);
  const loadSeqRef = useRef(0);
  /** Date dont les lignes sont réellement affichées (fin du dernier chargement réussi). */
  const loadedDateRef = useRef<string | null>(null);
  const [exactPlanMissing, setExactPlanMissing] = useState<boolean>(false);
  const [forceFreeEntryApproved, setForceFreeEntryApproved] = useState<boolean>(false);

  // Listes issues de Firestore uniquement (aucune donnée fictive de secours)
  const activeEmployees = employees;


  /** Premières réponses reçues pour chaque liste / réglage. */
  const [catalogsLoaded, setCatalogsLoaded] = useState({ chantiers: false, rh: false, plannings: false, settings: false, opSettings: false });
  const markLoaded = (k: 'chantiers' | 'rh' | 'plannings' | 'settings' | 'opSettings') => setCatalogsLoaded(prev => prev[k] ? prev : { ...prev, [k]: true });

  // Real-time listeners
  useRealtimeListenersEffect({ markLoaded, setAllPlanningSheets, setAllProductionDocs, setChantiers, setEmployees, setPlannings, setPlatformSettings });

  // Détecteur de clôture en temps réel. Règle B : le mois d'un registre est celui dont la période le contient
  // (clôture de septembre le 26/09 → le registre du 28/09 appartient à octobre), pas son mois calendaire.
  useClosuresEffect({ selectedDate, setClosuresMap, setIsMonthClosed });

  // Premier scellement du registre affiché (heure serveur) → fenêtre de descellement libre de 48 h.
  useFirstSealEffect({ activeSiteId, selectedDate, setFirstSealedMs, user });

  // Demande de descellement déjà envoyée à la Direction pour ce registre (terrain : ses propres demandes seulement).
  usePendingUnsealEffect({ activeSiteId, selectedDate, setPendingUnsealRequest, user });

  // Rafraîchit l'affichage du délai restant sans rechargement.
  useEffect(() => {
    const t = setInterval(() => setClockTick(n => n + 1), 60000);
    return () => clearInterval(t);
  }, []);

  // Check if draft exists when date changes & initialize bridge date
  useDraftCheckEffect({ selectedDate, setBridgeDate, setDraftAvailable });

  // Save drafts to localStorage to prevent data loss on accidental reload (debounced to avoid UI lag on fast typing)
  useDraftSaveEffect({ draftBaselineRef, draftPendingRef, liveDraftJsonRef, loadedDateRef, loading, p1BoulonnageRows, p1ChiefMatricule, p1ChiefName, p1DeblayageRows, p1ExtractionRows, p1MaintenanceRows, p1MinageRows, p1SecondChiefMatricule, p1SecondChiefName, p1SectorChefs, p2BoulonnageRows, p2ChiefMatricule, p2ChiefName, p2DeblayageRows, p2ExtractionRows, p2MaintenanceRows, p2MinageRows, p2SecondChiefMatricule, p2SecondChiefName, p2SectorChefs, p3BoulonnageRows, p3ChiefMatricule, p3ChiefName, p3DeblayageRows, p3ExtractionRows, p3MaintenanceRows, p3MinageRows, p3SecondChiefMatricule, p3SecondChiefName, p3SectorChefs, planEncadrementByPost, readOnlyRef, sectorBoutefeusByPost, selectedDate, setDraftAvailable });

  // Prevent closing the tab with unsaved modifications
  useBeforeUnloadEffect({ draftBaselineRef, liveDraftJsonRef, readOnlyRef, selectedDate });

  const restoreDraft = () => {
    // Un vieux brouillon saisi à la main n'écrase jamais le planning d'hier (Gemini, audit 63e8768)
    try {
      const d = JSON.parse(localStorage.getItem(`draft_production_${selectedDate}`) || 'null');
      if (planOfDayExists && isFreeEntryDraft(d)) {
        safeAlert("Ce brouillon a été saisi à la main avant l'arrivée du planning d'hier. Il ne peut pas remplacer le planning : supprimez-le et remplissez le registre depuis le planning.", 'Brouillon', 'error');
        return;
      }
    } catch { /* brouillon illisible : la restauration le signale */ }
    restoreDraftImpl({ safeAlert, selectedDate, setDraftAvailable, setP1BoulonnageRows, setP1ChiefMatricule, setP1ChiefName, setP1DeblayageRows, setP1ExtractionRows, setP1MaintenanceRows, setP1MinageRows, setP1SecondChiefMatricule, setP1SecondChiefName, setP1SectorChefs, setP2BoulonnageRows, setP2ChiefMatricule, setP2ChiefName, setP2DeblayageRows, setP2ExtractionRows, setP2MaintenanceRows, setP2MinageRows, setP2SecondChiefMatricule, setP2SecondChiefName, setP2SectorChefs, setP3BoulonnageRows, setP3ChiefMatricule, setP3ChiefName, setP3DeblayageRows, setP3ExtractionRows, setP3MaintenanceRows, setP3MinageRows, setP3SecondChiefMatricule, setP3SecondChiefName, setP3SectorChefs, setPlanEncadrementByPost, setSectorBoutefeusByPost });
  };

  const discardDraft = () => discardDraftImpl({ loadGlobalWorkbook, safeConfirm, selectedDate, setDraftAvailable });

  // Initialize/Load workbook from firestore whenever Date changes
  useWorkbookLoadEffect({ setSelectedDate });

  // eslint-disable-next-line react-hooks/exhaustive-deps
  // employees/chantiers/engines volontairement exclus : non utilisés dans loadGlobalWorkbook, leur présence causait un écrasement de saisie en cours à chaque mise à jour de ces collections.
  // Le 1er chargement attend les listes et les réglages (objectif wagons, avancement, chefs planifiés) : une nouvelle
  // journée ne démarre plus sur les valeurs de secours. `catalogsReady` ne passe à vrai qu'une fois : les mises à jour
  // ultérieures des listes ne rechargent jamais le registre (pas d'écrasement d'une saisie en cours).
  const catalogsReady = catalogsLoaded.chantiers && catalogsLoaded.rh && catalogsLoaded.plannings && catalogsLoaded.settings && catalogsLoaded.opSettings;
  useEffect(() => {
    if (!catalogsReady) return;
    loadGlobalWorkbook();
  }, [selectedDate, activeSiteId, catalogsReady]);

  const loadGlobalWorkbook = (force: boolean = false, isManualClick: boolean = false) => loadGlobalWorkbookImpl({ activeSiteId, buildDefaultSectorChefs, createEmptyExtraction, draftBaselineRef, encadrementPlanFromSheet, generateFromPlan, generateSaisieLibreDefaults, getPostState, loadGlobalWorkbook, loadSeqRef, loadedDateRef, mapToExcelRowArray, safeConfirm, selectedDate, setExactPlanMissing, setForceFreeEntryApproved, setIsTemplateLoaded, setLoadError, setLoading, setNoPlanFound, setP1BoulonnageRows, setP1ChiefMatricule, setP1ChiefName, setP1DeblayageRows, setP1ExtractionRows, setP1MaintenanceRows, setP1MinageRows, setP1SecondChiefMatricule, setP1SecondChiefName, setP1SectorChefs, setP2BoulonnageRows, setP2ChiefMatricule, setP2ChiefName, setP2DeblayageRows, setP2ExtractionRows, setP2MaintenanceRows, setP2MinageRows, setP2SecondChiefMatricule, setP2SecondChiefName, setP2SectorChefs, setP3BoulonnageRows, setP3ChiefMatricule, setP3ChiefName, setP3DeblayageRows, setP3ExtractionRows, setP3MaintenanceRows, setP3MinageRows, setP3SecondChiefMatricule, setP3SecondChiefName, setP3SectorChefs, setPlanEncadrementByPost, setPlanFoundType, setSectorBoutefeusByPost, setTemplateDateHint }, force, isManualClick);

  // Live lookup helpers
  const getEmployeeName = (matricule: string) => {
    const emp = activeEmployees.find(e => (e.matricule || '').trim().toUpperCase() === (matricule || '').trim().toUpperCase());
    return emp ? `${emp.nom} ${emp.prenom} (${emp.fonction})` : '';
  };

  const getPostState = (post: string) => {
    if (post === 'Poste 1') {
      return {
        minageRows: p1MinageRows, setMinageRows: setP1MinageRows,
        deblayageRows: p1DeblayageRows, setDeblayageRows: setP1DeblayageRows,
        boulonnageRows: p1BoulonnageRows, setBoulonnageRows: setP1BoulonnageRows,
        extractionRows: p1ExtractionRows, setExtractionRows: setP1ExtractionRows,
        maintenanceRows: p1MaintenanceRows, setMaintenanceRows: setP1MaintenanceRows,
        chiefMatricule: p1ChiefMatricule, setChiefMatricule: setP1ChiefMatricule,
        chiefName: p1ChiefName, setChiefName: setP1ChiefName,
        secondChiefMatricule: p1SecondChiefMatricule, setSecondChiefMatricule: setP1SecondChiefMatricule,
        secondChiefName: p1SecondChiefName, setSecondChiefName: setP1SecondChiefName,
        sectorChefs: p1SectorChefs, setSectorChefs: setP1SectorChefs
      };
    } else if (post === 'Poste 2') {
      return {
        minageRows: p2MinageRows, setMinageRows: setP2MinageRows,
        deblayageRows: p2DeblayageRows, setDeblayageRows: setP2DeblayageRows,
        boulonnageRows: p2BoulonnageRows, setBoulonnageRows: setP2BoulonnageRows,
        extractionRows: p2ExtractionRows, setExtractionRows: setP2ExtractionRows,
        maintenanceRows: p2MaintenanceRows, setMaintenanceRows: setP2MaintenanceRows,
        chiefMatricule: p2ChiefMatricule, setChiefMatricule: setP2ChiefMatricule,
        chiefName: p2ChiefName, setChiefName: setP2ChiefName,
        secondChiefMatricule: p2SecondChiefMatricule, setSecondChiefMatricule: setP2SecondChiefMatricule,
        secondChiefName: p2SecondChiefName, setSecondChiefName: setP2SecondChiefName,
        sectorChefs: p2SectorChefs, setSectorChefs: setP2SectorChefs
      };
    } else {
      return {
        minageRows: p3MinageRows, setMinageRows: setP3MinageRows,
        deblayageRows: p3DeblayageRows, setDeblayageRows: setP3DeblayageRows,
        boulonnageRows: p3BoulonnageRows, setBoulonnageRows: setP3BoulonnageRows,
        extractionRows: p3ExtractionRows, setExtractionRows: setP3ExtractionRows,
        maintenanceRows: p3MaintenanceRows, setMaintenanceRows: setP3MaintenanceRows,
        chiefMatricule: p3ChiefMatricule, setChiefMatricule: setP3ChiefMatricule,
        chiefName: p3ChiefName, setChiefName: setP3ChiefName,
        secondChiefMatricule: p3SecondChiefMatricule, setSecondChiefMatricule: setP3SecondChiefMatricule,
        secondChiefName: p3SecondChiefName, setSecondChiefName: setP3SecondChiefName,
        sectorChefs: p3SectorChefs, setSectorChefs: setP3SectorChefs
      };
    }
  };



  // Row Manipulation Tools (Add/Delete/Modify)
  // Décision de Yahya (18/12) : quand le planning de J−1 existe, on l'importe et on ne saisit rien à la main
  // … et aussi quand la fiche d'hier arrive APRÈS l'ouverture du registre (liste des fiches en temps réel, Gemini)
  const planOfDayExists = (!exactPlanMissing || planSheetArrived(allPlanningSheets, planningIdForProductionDate(selectedDate))) && !loadError;
  const refuseManualLine = () => {
    if (!planOfDayExists) return false;
    notify({ type: 'error', title: 'Saisie à la main impossible', message: "Le planning d'hier existe : le registre se remplit depuis ce planning. Si l'équipe a travaillé sur une autre galerie, changez le chantier de sa ligne." });
    return true;
  };
  const addMinageRowForSector = (postName: string, sector: string) => { if (refuseManualLine()) return; addMinageRowForSectorImpl({ getPostState }, postName, sector); };

  const updateSectorChief = (postName: string, sectorName: string, type: 'chief' | 'second', matricule: string, name: string) => updateSectorChiefImpl({ getPostState }, postName, sectorName, type, matricule, name);

  const deleteMinageRow = (postName: string, index: number) => deleteMinageRowImpl({ getPostState }, postName, index);

  /** Quantités saisies : jamais de nombre négatif (wagons, godets, mètres, explosifs, heures…). */
  const updateMinageCell = (postName: string, index: number, field: keyof ExcelMinage, value: any) => updateMinageCellImpl({ chantiers, employees, getPostState }, postName, index, field, value);

  const handleToggleVoleeRatee = (postName: string, rowIndex: number) => handleToggleVoleeRateeImpl({ getPostState, selectedDate, voleeRateeBackupRef }, postName, rowIndex);

  const addDeblayageRow = (postName: string) => { if (refuseManualLine()) return; addDeblayageRowImpl({ getPostState }, postName); };

  const deleteDeblayageRow = (postName: string, index: number) => deleteDeblayageRowImpl({ getPostState }, postName, index);

  const updateDeblayageCell = (postName: string, index: number, field: keyof ExcelDeblayage, value: any) => updateDeblayageCellImpl({ activeEmployees, chantiers, getPostState, platformSettings }, postName, index, field, value);



  const updateExtractionCell = (postName: string, index: number, field: keyof ExcelExtraction, value: any) => updateExtractionCellImpl({ getPostState }, postName, index, field, value);

  const addMaintenanceRow = (postName: string) => { if (refuseManualLine()) return; addMaintenanceRowImpl({ getPostState }, postName); };

  const deleteMaintenanceRow = (postName: string, index: number) => deleteMaintenanceRowImpl({ getPostState }, postName, index);

  const updateMaintenanceCell = (postName: string, index: number, field: keyof ExcelMaintenance, value: any) => updateMaintenanceCellImpl({ activeEmployees, getPostState }, postName, index, field, value);

  const addBoulonnageRow = (postName: string) => { if (refuseManualLine()) return; addBoulonnageRowImpl({ getPostState }, postName); };

  const deleteBoulonnageRow = (postName: string, index: number) => deleteBoulonnageRowImpl({ getPostState }, postName, index);

  const updateBoulonnageCell = (postName: string, index: number, field: keyof ExcelBoulonnage, value: any) => updateBoulonnageCellImpl({ chantiers, employees, getPostState }, postName, index, field, value);

  const validateEnteredMatricules = (): boolean => validateEnteredMatriculesImpl({ employees, getPostState, safeAlert, sectorBoutefeusByPost });

  // Save Workbook : contrôles, puis scellement
  const saveWorkbook = () => saveWorkbookImpl({ chantiers, commitSealAndSave, getPostState, isMonthClosed, loadError, planOfDayExists, readOnlyRef, safeAlert, safeConfirm, validateEnteredMatricules });

  // Final Sealing and Database Commit
  const commitSealAndSave = () => commitSealAndSaveImpl({ EMPTY_ENCADREMENT_PLAN, activeSiteId, draftBaselineRef, formatFrenchDate, getEmployeeName, getPostState, planEncadrementByPost, profile, safeAlert, safeConfirm, sectorBoutefeusByPost, sectorOfRow, selectedDate, setDraftAvailable, setIsTemplateLoaded, setSaveStatus, setTemplateDateHint, user });

  // Qui peut quoi (voir lib/registerSeal.ts) : Direction/Superadmin descellent à tout moment ; Secrétaire et Responsable
  // pendant les 48 h qui suivent le premier scellement (heure serveur), ensuite ils envoient une demande à la Direction.
  const isDecider = !!profile && ['admin', 'direction'].includes(profile.role);
  const isFieldRole = !!profile && ['secretary', 'responsible'].includes(profile.role);
  const unsealWindowOpen = isUnsealWindowOpen(firstSealedMs, serverNow());
  const unsealWindowEnd = unsealWindowEndsAt(firstSealedMs);
  const canUnsealDirectly = isDecider || (isFieldRole && unsealWindowOpen);
  const openUnsealDialog = () => openUnsealDialogImpl({ firstSealedMs, isDecider, isFieldRole, isMonthClosed, safeAlert, setUnsealDialog });

  const submitUnsealDialog = () => submitUnsealDialogImpl({ activeSiteId, formatFrenchDate, isDecider, profile, selectedDate, setSaveStatus, setUnsealDialog, unsealDialog, user });

  const exportPlanningToProduction = (targetDate: string) => exportPlanningToProductionImpl({ activeSiteId, allProductionDocs, buildDefaultSectorChefs, createEmptyExtraction, encadrementPlanFromSheet, formatFrenchDate, generateFromPlan, isMonthClosed, loadError, loadGlobalWorkbook, safeAlert, safeConfirm, selectedDate, setBridgeSuccessDate, setDraftAvailable, setSyncingBridge, user }, targetDate);

  const standardizeHours = (postName: string) => standardizeHoursImpl({ getPostState }, postName);

  // Coherence / Operational Anomalies calculations for decision makers
  const calculateAnomalies = () => calculateAnomaliesImpl({ chantiers, getPostState, platformSettings });

  const renderMinageUnifiedTable = (postName: string) => renderMinageUnifiedTableImpl({ addMinageRowForSector, chantierRealMeterageMap, chantiers, deleteMinageRow, employees, getPostState, handleKeyDown, handleToggleVoleeRatee, isReadOnly, nameOfMatricule, planEncadrementByPost, sectorBoutefeusByPost, sectorOfRow, setSectorBoutefeu, structureEditMode, updateMinageCell, updateSectorChief }, postName);

  /**
   * Secteur d'une ligne (minage, déblayage…) : celui enregistré, sinon celui de la planification (sectorGroup),
   * sinon celui du chantier. Calculé à l'affichage, donc juste même si les chantiers arrivent après le registre.
   */
  const sectorOfRow = (rw: any): string => sectorOfRowImpl({ chantiers }, rw);

  /**
   * Volume PLANIFIÉ d'une ligne de déblayage : celui de la fiche ; à défaut, godets planifiés × capacité du godet de
   * l'engin planifié. `null` quand on ne peut pas le calculer (pas d'engin planifié) : jamais de valeur inventée.
   */
  const plannedDeblayageVolume = (plan: any): number | null => plannedDeblayageVolumeImpl({ platformSettings }, plan);

  const addDeblayageRowForSector = (postName: string, sector: string) => { if (refuseManualLine()) return; addDeblayageRowForSectorImpl({ getPostState }, postName, sector); };

  const renderDeblayageSectorCards = (postName: string, sectorName: string, borderColorAccent: string, textColorAccent: string, stripBgAccent: string) => renderDeblayageSectorCardsImpl({ addDeblayageRowForSector, chantierRealMeterageMap, chantiers, deleteDeblayageRow, employees, getPostState, handleKeyDown, nameOfMatricule, plannedDeblayageVolume, platformSettings, sectorOfRow, structureEditMode, updateDeblayageCell }, postName, sectorName, borderColorAccent, textColorAccent, stripBgAccent);

  const unfilledPlannings = allPlanningSheets
    .map(plan => {
      const rawId = plan.id;
      const underscoreIdx = rawId.lastIndexOf('_');
      const planDate = underscoreIdx !== -1 ? rawId.slice(underscoreIdx + 1) : rawId;
      const parts = planDate.split('-');
      if (parts.length !== 3) return null;
      const pDateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0);
      const expectedProdDateObj = new Date(pDateObj);
      expectedProdDateObj.setDate(pDateObj.getDate() + 1);
      const expectedProdDate = format(expectedProdDateObj, 'yyyy-MM-dd');
      
      // la journée reste « en attente de réalisé » tant que son registre n'est pas SCELLÉ (un brouillon ne suffit pas)
      const prodExists = allProductionDocs.some(prod => prod.id === expectedProdDate && effectiveRegisterStatus(prod) === 'scelle');
      return {
        id: planDate,
        planDate,
        expectedProdDate,
        exists: prodExists,
        planData: plan
      };
    })
    .filter((item): item is { id: string; planDate: string; expectedProdDate: string; exists: boolean; planData: any } => item !== null && !item.exists)
    .sort((a, b) => b.expectedProdDate.localeCompare(a.expectedProdDate));

  const formatFrenchDate = (dateStr: string) => {
    if (!dateStr || typeof dateStr !== 'string') return '';
    try {
      const parts = dateStr.split('-');
      if (parts.length !== 3) return dateStr;
      const [, month, day] = parts;
      const months = [
        'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
        'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
      ];
      const mIdx = parseInt(month, 10) - 1;
      const dNum = parseInt(day, 10);
      if (isNaN(mIdx) || isNaN(dNum) || mIdx < 0 || mIdx > 11) return dateStr;
      return `${dNum} ${months[mIdx]}`;
    } catch (e) {
      return dateStr;
    }
  };

  const anomalies = calculateAnomalies();

  // ---- Respect de la planification : personnel planifié absent du réalisé (calcul en direct sur la saisie) ----
  const nameOfMatricule = (m: string) => getEmployeeName(m).replace(/\s*\(([^()]*)\)\s*$/, '');
  const presenceGaps: PresenceGap[] = usePresenceGaps({ EMPTY_ENCADREMENT_PLAN, chantiers, employees, getPostState, nameOfMatricule, noPlanFound, p1BoulonnageRows, p1ChiefMatricule, p1DeblayageRows, p1ExtractionRows, p1MaintenanceRows, p1MinageRows, p1SecondChiefMatricule, p1SectorChefs, p2BoulonnageRows, p2ChiefMatricule, p2DeblayageRows, p2ExtractionRows, p2MaintenanceRows, p2MinageRows, p2SecondChiefMatricule, p2SectorChefs, p3BoulonnageRows, p3ChiefMatricule, p3DeblayageRows, p3ExtractionRows, p3MaintenanceRows, p3MinageRows, p3SecondChiefMatricule, p3SectorChefs, planEncadrementByPost, sectorBoutefeusByPost, selectedDate });
  const presencePendingCount = presenceGaps.filter(g => !g.seenInPoste && !presenceExplanations[g.id]).length;
  const [presenceOtherDrafts, setPresenceOtherDrafts] = useState<Record<string, string>>({});
  const [presenceSavingId, setPresenceSavingId] = useState<string | null>(null);
  const [presenceOtherOpen, setPresenceOtherOpen] = useState<Record<string, boolean>>({});

  // Les explications d'absence sont saisies par le secrétariat, les responsables et le super-admin ; la Direction consulte.
  const canExplainPresence = !!profile && ['admin', 'responsible', 'secretary'].includes(profile.role);
  const savePresenceCause = (gap: PresenceGap, causeId: string, remarks: string | null) => savePresenceCauseImpl({ canExplainPresence, setPresenceOtherOpen, setPresenceSavingId, user }, gap, causeId, remarks);

  draftPendingRef.current = draftAvailable;
  const currentDocStatus = effectiveRegisterStatus(allProductionDocs.find(doc => doc.id === selectedDate));
  const isReadOnly = isMonthClosed || currentDocStatus === 'scelle';
  readOnlyRef.current = isReadOnly;
  // « Aucun plan de référence » ne concerne que la SAISIE : un registre déjà scellé se consulte sans confirmation.
  // Elle ne s'applique pas non plus quand le registre existe déjà en base (modèle importé par le Pont SMI, saisie libre déjà
  // enregistrée, registre descellé) : la saisie a déjà été confirmée ou importée.
  const currentDocExists = allProductionDocs.some(doc => doc.id === selectedDate);
  const planGateActive = exactPlanMissing && currentDocStatus !== 'scelle' && !currentDocExists && !isMonthClosed;

  return (
    <div className="space-y-4 font-sans select-none pb-12">
      {/* Custom Non-blocking Dialog Overlays */}
      {renderDialogsImpl({ formatFrenchDate, isFieldRole, selectedDate, setUnsealDialog, submitUnsealDialog, unsealDialog, unsealWindowEnd })}

      {isMonthClosed && (
        <div className="font-sans py-2.5 px-4 bg-red-600 text-white font-extrabold uppercase rounded-xl text-center text-xs tracking-wider flex items-center justify-center gap-2 shadow-md animate-pulse">
          <Lock className="w-4 h-4 inline-block mr-1 align-[-2px]" />Mois de {(() => { const k = monthKeyForDate(selectedDate, closuresMap); const [y, m] = (k || '').split('-'); const M = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'][Number(m) - 1]; return M ? `${M} ${y}` : k; })()} clôturé — modification impossible
        </div>
      )}
      
      {/* Unified Header Banner with Banner excellence image */}
      {renderRegistreHeaderImpl({ allProductionDocs, currentDocStatus, isMonthClosed, loadError, loadGlobalWorkbook, noPlanFound, p1ExtractionRows, p1MinageRows, p2ExtractionRows, p2MinageRows, p3ExtractionRows, p3MinageRows, planFoundType, saveStatus, saveWorkbook, sealedRegisterCount, selectedDate, setSelectedDate, setViewMode, templateDateHint, viewMode })}

      {(() => {
        const status = effectiveRegisterStatus(allProductionDocs.find(doc => doc.id === selectedDate));
        return status === 'scelle' && (unexplainedGaps > 0 || presencePendingCount > 0) ? (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4 flex items-center gap-3">
            <AlertTriangle className="text-amber-600 w-5 h-5 flex-shrink-0" />
            <div className="flex-1">
              <span className="text-amber-800 text-sm">
                Ce registre comporte {[
                  unexplainedGaps > 0 ? `${unexplainedGaps} écart${unexplainedGaps > 1 ? 's' : ''} de minage à expliquer` : '',
                  presencePendingCount > 0 ? `${presencePendingCount} absence${presencePendingCount > 1 ? 's' : ''} sans cause` : '',
                ].filter(Boolean).join(' et ')}.
              </span>
            </div>
            <button 
              onClick={() => {
                window.sessionStorage.setItem('goto-explications-date', selectedDate);
                window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: 'explications' } }));
              }}
              className="text-amber-700 underline text-sm font-semibold hover:text-amber-900 whitespace-nowrap"
            >
              Voir les explications →
            </button>
          </div>
        ) : null;
      })()}

      {loading ? (
        <div className="py-24 text-center text-xs font-bold text-slate-500 uppercase tracking-widest animate-pulse flex flex-col items-center justify-center gap-3">
          <Clock className="w-8 h-8 text-[#00BFFF] animate-spin" />
          Synchronisation du registre journalier avec la base de données...
        </div>
      ) : viewMode === 'sheet' && loadError ? (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-8 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-red-600 mx-auto" />
          <p className="text-[12px] font-bold text-red-900 max-w-xl mx-auto leading-relaxed">{loadError}</p>
          <button
            type="button"
            onClick={() => loadGlobalWorkbook()}
            className="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white font-black px-4 py-2 rounded-xl text-[10px] uppercase tracking-wider cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Réessayer
          </button>
        </div>
      ) : viewMode === 'sheet' ? (
        <div className="space-y-6">
          
          {unfilledPlannings.length > 0 && (
            <div className="bg-amber-50/60 border border-amber-200/80 rounded-2xl p-3 flex flex-col md:flex-row gap-3 items-center justify-between shadow-xs">
              <div className="flex gap-2.5 items-center">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span className="text-[11px] text-amber-900 font-bold">
                  En attente de réalisé ({unfilledPlannings.length}) :
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs font-black shrink-0">
                {unfilledPlannings.map(plan => (
                  <button
                    key={plan.expectedProdDate}
                    type="button"
                    onClick={() => setSelectedDate(plan.expectedProdDate)}
                    className="px-2 py-1 bg-white hover:bg-amber-100 text-amber-800 border border-amber-200 hover:border-amber-300 rounded-lg font-extrabold uppercase text-[9px] tracking-wider transition-all cursor-pointer shadow-2xs"
                    title={`Basé sur la planification du ${formatFrenchDate(plan.planDate)}`}
                  >
                    <Calendar className="w-3 h-3 inline-block mr-1 align-[-2px]" />{formatFrenchDate(plan.expectedProdDate)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* RESPECT DE LA PLANIFICATION : personnel planifié qui n'apparaît nulle part dans le réalisé de son poste */}
          {isPresenceTracked(selectedDate) && !noPlanFound && (
            renderPresencePanelImpl({ canExplainPresence, presenceExplanations, presenceGaps, presenceOtherDrafts, presenceOtherOpen, presencePendingCount, presenceSavingId, savePresenceCause, setPresenceOtherDrafts, setPresenceOtherOpen })
          )}

          {/* PASSERELLE SMI DETACHEE - visible seulement si le chargement automatique du plan a échoué ET que le registre n'est pas scellé (un registre scellé ne se remplace pas) */}
          {planGateActive && (
            <div className="bg-white text-slate-800 border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3 relative overflow-hidden">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-1 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#00BFFF]" />
                  <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-900">
                    <span className="text-sky-700">Passerelle SMI</span> : Synchronisation Pont de Données
                  </h4>
                </div>
                <div className="inline-flex items-center px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md">
                  Pont d'Échange Actif
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-[11px] text-slate-600 font-bold">
                  Chargement automatique impossible. Sélectionnez la date de la planification à importer (généralement la veille) :
                </p>

                <div className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200/60 p-2 rounded-xl shrink-0">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[8px] font-black uppercase tracking-wider text-sky-700">Date du plan :</span>
                    <label className="relative inline-flex items-center bg-white text-slate-900 font-extrabold text-[10px] border border-slate-200 rounded-md px-1.5 py-0.5 focus-within:ring-1 focus-within:ring-[#00BFFF]/50 cursor-pointer">
                      <span className="font-mono">{bridgeDate ? bridgeDate.split('-').reverse().join('/') : 'jj/mm/aaaa'}</span>
                      <input
                        type="date"
                        aria-label="Date de la planification à importer"
                        value={bridgeDate}
                        onChange={(e) => setBridgeDate(e.target.value)}
                        onClick={e => { try { (e.currentTarget as any).showPicker?.(); } catch { /* navigateur sans showPicker */ } }}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                    </label>
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <span className="text-[8px] font-black uppercase tracking-wider text-slate-500">Action :</span>
                    <button
                      type="button"
                      onClick={() => exportPlanningToProduction(bridgeDate)}
                      disabled={syncingBridge}
                      className="bg-[#00BFFF] hover:bg-sky-500 disabled:bg-slate-300 disabled:text-slate-400 text-[#03202b] font-black px-3 py-1 cursor-pointer rounded-lg text-[9px] uppercase tracking-wider transition-all shadow-xs flex items-center gap-1 disabled:cursor-not-allowed"
                    >
                      {syncingBridge ? <Clock className="w-3 animate-spin"/> : <RotateCcw className="w-3"/>}
                      Force-Exporter
                    </button>
                  </div>
                </div>
              </div>

              {bridgeSuccessDate && (
                <div className="p-2 bg-emerald-50 border border-emerald-100 rounded-xl flex items-center gap-2 text-emerald-700 text-[9px] font-extrabold uppercase">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Succès : Planification du {formatFrenchDate(bridgeSuccessDate)} synchronisée !</span>
                </div>
              )}
            </div>
          )}
          
          {draftAvailable && !isReadOnly && (
            <div className="bg-amber-50/60 border-l-4 border-amber-500 p-3 flex flex-col sm:flex-row gap-3 items-center justify-between shadow-xs rounded-xl border border-amber-200">
              <div className="flex gap-2.5 items-center">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <div>
                  <h4 className="text-[11px] font-black uppercase text-amber-950 tracking-wider"><Pencil className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Brouillon détecté</h4>
                  <p className="text-[10px] text-amber-800 font-bold mt-0.5">
                    Des modifications locales non sauvegardées existent pour le {selectedDate}.
                  </p>
                </div>
              </div>
              <div className="flex gap-1.5 text-xs font-black shrink-0">
                <button
                  type="button"
                  onClick={restoreDraft}
                  className="bg-amber-600 hover:bg-amber-700 text-white px-3 py-1 rounded-lg font-bold uppercase text-[9px] tracking-wider transition-colors cursor-pointer"
                >
                  Restaurer
                </button>
                <button
                  type="button"
                  onClick={discardDraft}
                  className="bg-transparent hover:bg-slate-200 text-slate-500 px-2 py-1 rounded-lg font-bold uppercase text-[9px] tracking-wider transition-colors cursor-pointer"
                >
                  Ignorer
                </button>
              </div>
            </div>
          )}

          {isTemplateLoaded && (
            <div className="bg-sky-50/50 border border-sky-200/40 rounded-2xl p-3 flex gap-2.5 items-center shadow-xs mb-4">
              <Info className="w-4 h-4 text-[#00BFFF] shrink-0" />
              <div>
                <h4 className="text-[11px] font-black uppercase text-sky-900 tracking-wider">
                  Plan de référence pré-chargé ({templateDateHint})
                </h4>
                <p className="text-[10px] text-sky-800/80 font-bold mt-0.5">
                  Lignes pré-remplies automatiquement à partir de la planification du {templateDateHint}.
                </p>
              </div>
            </div>
          )}

          {planGateActive && (
            <div className="bg-red-50/60 border-l-4 border-red-500 p-3 flex flex-col sm:flex-row gap-3 items-center justify-between shadow-xs rounded-xl border border-red-200 mb-4" id="exact_plan_missing_alert">
              <div className="flex gap-2.5 items-center">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 animate-pulse" />
                <div>
                  <h4 className="text-[11px] font-black uppercase text-red-950 tracking-wider"><AlertTriangle className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Aucun plan de référence</h4>
                  <p className="text-[10px] text-red-900 font-bold mt-0.5">
                    Aucune planification pour le {formatFrenchDate(selectedDate)}.
                  </p>
                </div>
              </div>
              {!forceFreeEntryApproved && (
                <div className="shrink-0">
                  <button
                    type="button"
                    onClick={() => setForceFreeEntryApproved(true)}
                    className="bg-red-600 hover:bg-red-700 text-white font-extrabold uppercase text-[9px] tracking-wider px-3 py-1 rounded-lg transition-colors cursor-pointer shadow-xs"
                    id="btn_confirm_free_entry"
                  >
                    Saisie libre sans plan
                  </button>
                </div>
              )}
            </div>
          )}

          {renderWorkbookImpl({ activeSheetTab, addBoulonnageRow, addDeblayageRow, addMaintenanceRow, allProductionDocs, annexTypeList, chantiers, deleteBoulonnageRow, deleteMaintenanceRow, employees, forceFreeEntryApproved, formatFrenchDate, getEmployeeName, getPostState, handleKeyDown, isReadOnly, p1DeblayageRows, p1ExtractionRows, p1MinageRows, p2DeblayageRows, p2ExtractionRows, p2MinageRows, p3DeblayageRows, p3ExtractionRows, p3MinageRows, planGateActive, plannedDeblayageVolume, platformSettings, renderDeblayageSectorCards, renderMinageUnifiedTable, sectorOfRow, selectedDate, setActiveSheetTab, setForceFreeEntryApproved, setStructureEditMode, standardizeHours, structureEditMode, updateBoulonnageCell, updateExtractionCell, updateMaintenanceCell, wagonsTargetOfRegisterDay })}

          {/* REALTIME SYSTEM ANOMALIES & AUDITS FOR THE RESPONSIBLES (RED AND AMBER WARNINGS) */}
          {anomalies.length > 0 && (
            <div className="bg-rose-50/40 border border-rose-200/60 p-5 rounded-2xl space-y-3 shadow-xs">
              <h4 className="text-xs font-black text-rose-950 uppercase tracking-widest flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-700 animate-pulse" /> Détecteur d'Incohérences & Anomalies de production en temps réel :
              </h4>
              <ul className="space-y-1.5 text-[11px] font-bold text-slate-700 list-disc list-inside">
                {anomalies.map((an, ind) => (
                  <li key={ind} className={an.level === 'danger' ? 'text-red-700 font-extrabold' : 'text-amber-700'}>
                    {an.msg}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Historique tracé du registre : chaque descellement (motif) et chaque rescellement (avant → après) */}
          {registerHistory.length > 0 && (
            <div className="rounded-2xl border border-[#E2C675] bg-[#FFFBF0] px-5 py-3.5">
              <button type="button" onClick={() => setHistoryOpen(v => !v)} className="w-full flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer">
                <span className="text-[11px] font-black uppercase tracking-wider text-[#8A6A12]">
                  Ce registre a été modifié {registerHistory.filter(l => l.action === 'RESCELLEMENT').length} fois · {registerHistory.length} action{registerHistory.length > 1 ? 's' : ''} tracée{registerHistory.length > 1 ? 's' : ''}
                </span>
                <span className="text-[10px] font-black text-[#B8860B]">{historyOpen ? 'Masquer l’historique' : 'Voir l’historique'}</span>
              </button>
              {historyOpen && (
                <div className="mt-3 space-y-2">
                  {registerHistory.map(l => <TraceEntry key={l.id} log={l} chantierName={(id) => chantiers.find((c: any) => c.id === id)?.name || id} />)}
                </div>
              )}
            </div>
          )}

          {/* LOWER FOOTER COMMAND TRAY AND PERSISTENCE CONTROL */}
          {renderFooterTrayImpl({ canUnsealDirectly, currentDocStatus, isDecider, isFieldRole, isMonthClosed, openUnsealDialog, pendingUnsealRequest, saveStatus, saveWorkbook, unsealWindowEnd, unsealWindowOpen, user })}
        </div>
      ) : (
        /* SOUCHIER / CONSOLIDATED HISTORIC LIST */
        renderHistoryTableImpl({ archiveMonth, archiveRows, handleKeyDown, sealedRegisterCount, setArchiveMonth })
      )}

      {/* Custom Keyframes Style */}
      <style>{`
        @keyframes shrinkWidth {
          from { transform: scaleX(1); }
          to { transform: scaleX(0); }
        }
      `}</style>
    </div>
  );
};