import { addDays, format } from 'date-fns';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { getDocId } from '../../../lib/siteHelpers';
import { frDate } from '../../shared/workbook/dates';
import type { ExcelMinage, ExcelDeblayage, ExcelBoulonnage, ExcelExtraction, ExcelMaintenance } from '../types';
import { ensureMinimumRows, POST_HOURS, tagRowsByPost } from '../lib/rows';
import { sanitizeExtractionRows } from '../lib/extraction';
import { getWagonsTargetForDate, retargetWagonsOnCopy } from '../../../lib/wagonsTarget';
import { getDefaultMaintenanceRows } from '../lib/defaults';

export interface TriggerDuplicatePreviousDayDeps {
  isLockedByNiveau2: any;
  isMonthClosedForPlanning: any;
  loadError: any;
  loading: any;
  safeAlert: any;
  selectedDate: any;
  setIsDuplicationWarningModalOpen: any;
  setYesterdayDateStr: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const triggerDuplicatePreviousDay = (deps: TriggerDuplicatePreviousDayDeps) => {
  const { isLockedByNiveau2, isMonthClosedForPlanning, loadError, loading, safeAlert, selectedDate, setIsDuplicationWarningModalOpen, setYesterdayDateStr } = deps;
  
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

export interface ConfirmDuplicateYesterdayDeps {
  activeSiteId: any;
  chantiers: any;
  employees: any;
  getDefaultExtractionRows: any;
  isLockedByNiveau2: any;
  isMonthClosedForPlanning: any;
  loadSeqRef: any;
  platformSettings: any;
  safeAlert: any;
  selectedDate: any;
  setBoulonnageRowsByPost: any;
  setDeblayageRowsByPost: any;
  setDraftAvailable: any;
  setDuplicatedFromDayData: any;
  setExtractionRowsByPost: any;
  setIsDuplicationWarningModalOpen: any;
  setIsEcartAccepted: any;
  setLoading: any;
  setMaintenanceRowsByPost: any;
  setMinageRowsByPost: any;
  setSectorBoutefeus: any;
  setSectorChiefs: any;
  yesterdayDateStr: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const confirmDuplicateYesterday = async (deps: ConfirmDuplicateYesterdayDeps) => {
  const { activeSiteId, chantiers, employees, getDefaultExtractionRows, isLockedByNiveau2, isMonthClosedForPlanning, loadSeqRef, platformSettings, safeAlert, selectedDate, setBoulonnageRowsByPost, setDeblayageRowsByPost, setDraftAvailable, setDuplicatedFromDayData, setExtractionRowsByPost, setIsDuplicationWarningModalOpen, setIsEcartAccepted, setLoading, setMaintenanceRowsByPost, setMinageRowsByPost, setSectorBoutefeus, setSectorChiefs, yesterdayDateStr } = deps;
  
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
