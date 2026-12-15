import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { getDocId } from '../../../lib/siteHelpers';
import type { ExcelMinage, ExcelDeblayage, ExcelBoulonnage, ExcelExtraction, ExcelMaintenance } from '../types';
import { POST_HOURS, ensureMinimumRows, buildContentSignature, tagRowKey, tagRowsByPost } from '../lib/rows';
import { sanitizeExtractionRows } from '../lib/extraction';
import { getWagonsTargetForDate } from '../../../lib/wagonsTarget';
import { getDefaultMaintenanceRows } from '../lib/defaults';
import { frDate } from '../../shared/workbook/dates';
import { format, addDays } from 'date-fns';

export interface LoadPlanningWorkbookDeps {
  activeSiteId: any;
  catalogsRef: any;
  getDefaultExtractionRows: any;
  loadSeqRef: any;
  loadedModRef: any;
  savedContentRef: any;
  selectedDate: any;
  setBoulonnageRowsByPost: any;
  setDeblayageRowsByPost: any;
  setDraftAvailable: any;
  setExtractionRowsByPost: any;
  setIsPlanningSavedInDb: any;
  setLoadError: any;
  setLoading: any;
  setMaintenanceRowsByPost: any;
  setMinageRowsByPost: any;
  setSectorBoutefeus: any;
  setSectorChiefs: any;
  setSignatureInfo: any;
  setValidationInfo: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const loadPlanningWorkbook = async (deps: LoadPlanningWorkbookDeps) => {
  const { activeSiteId, catalogsRef, getDefaultExtractionRows, loadSeqRef, loadedModRef, savedContentRef, selectedDate, setBoulonnageRowsByPost, setDeblayageRowsByPost, setDraftAvailable, setExtractionRowsByPost, setIsPlanningSavedInDb, setLoadError, setLoading, setMaintenanceRowsByPost, setMinageRowsByPost, setSectorBoutefeus, setSectorChiefs, setSignatureInfo, setValidationInfo } = deps;
  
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

export interface RestoreLocalDraftDeps {
  draftAvailable: any;
  safeAlert: any;
  selectedDate: any;
  setBoulonnageRowsByPost: any;
  setDeblayageRowsByPost: any;
  setDraftAvailable: any;
  setDuplicatedFromDayData: any;
  setExtractionRowsByPost: any;
  setLastAutosaveTime: any;
  setMaintenanceRowsByPost: any;
  setMinageRowsByPost: any;
  setSectorBoutefeus: any;
  setSectorChiefs: any;
  setYesterdayDateStr: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const restoreLocalDraft = (deps: RestoreLocalDraftDeps) => {
  const { draftAvailable, safeAlert, selectedDate, setBoulonnageRowsByPost, setDeblayageRowsByPost, setDraftAvailable, setDuplicatedFromDayData, setExtractionRowsByPost, setLastAutosaveTime, setMaintenanceRowsByPost, setMinageRowsByPost, setSectorBoutefeus, setSectorChiefs, setYesterdayDateStr } = deps;
  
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

export interface DiscardLocalDraftDeps {
  selectedDate: any;
  setDraftAvailable: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const discardLocalDraft = (deps: DiscardLocalDraftDeps) => {
  const { selectedDate, setDraftAvailable } = deps;
  
    const draftKey = `planning_draft_${selectedDate}`;
    localStorage.removeItem(draftKey);
    setDraftAvailable(null);
  };

export interface RequestDateChangeDeps {
  hasUnsavedChanges: any;
  isLockedByNiveau2: any;
  isMonthClosedForPlanning: any;
  safeConfirm: any;
  selectedDate: any;
  setSelectedDate: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const requestDateChange = (deps: RequestDateChangeDeps, newDate: string, then?: () => void) => {
  const { hasUnsavedChanges, isLockedByNiveau2, isMonthClosedForPlanning, safeConfirm, selectedDate, setSelectedDate } = deps;
  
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

export interface RequestReloadDeps {
  hasUnsavedChanges: any;
  isLockedByNiveau2: any;
  isMonthClosedForPlanning: any;
  loadPlanningWorkbook: any;
  safeConfirm: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const requestReload = (deps: RequestReloadDeps) => {
  const { hasUnsavedChanges, isLockedByNiveau2, isMonthClosedForPlanning, loadPlanningWorkbook, safeConfirm } = deps;
  
    if (hasUnsavedChanges() && !isMonthClosedForPlanning && !isLockedByNiveau2) {
      safeConfirm(
        'Recharger efface les modifications non gravées de cette fiche et reprend la version enregistrée.\n\nContinuer ?',
        () => { loadPlanningWorkbook(); }
      );
    } else {
      loadPlanningWorkbook();
    }
  };

export interface HasUnsavedChangesDeps {
  boulonnageRowsByPost: any;
  deblayageRowsByPost: any;
  extractionRowsByPost: any;
  loadError: any;
  loading: any;
  maintenanceRowsByPost: any;
  minageRowsByPost: any;
  savedContentRef: any;
  sectorBoutefeus: any;
  sectorChiefs: any;
  workbookInitialized: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const hasUnsavedChanges = (deps: HasUnsavedChangesDeps): boolean => {
  const { boulonnageRowsByPost, deblayageRowsByPost, extractionRowsByPost, loadError, loading, maintenanceRowsByPost, minageRowsByPost, savedContentRef, sectorBoutefeus, sectorChiefs, workbookInitialized } = deps;
  
    // Pendant un chargement (ou après un échec) la grille n'est pas affichée : il n'y a rien à perdre.
    if (!workbookInitialized.current || loading || loadError) return false;
    const cur = buildContentSignature(
      minageRowsByPost, deblayageRowsByPost, boulonnageRowsByPost,
      extractionRowsByPost, maintenanceRowsByPost,
      sectorChiefs, sectorBoutefeus
    );
    return cur !== savedContentRef.current;
  };
