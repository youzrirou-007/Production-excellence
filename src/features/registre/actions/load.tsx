import { format } from 'date-fns';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { getDocId } from '../../../lib/siteHelpers';
import { preprocessPlannedRows, filterRealPlannedRows, createEmptyMinage, createEmptyDeblayage, createEmptyBoulonnage, createEmptyMaintenance } from '../lib/rows';
import type { PostEncadrementPlan, SectorPerson } from '../types';


export interface RestoreDraftDeps {
  safeAlert: any;
  selectedDate: any;
  setDraftAvailable: any;
  setP1BoulonnageRows: any;
  setP1ChiefMatricule: any;
  setP1ChiefName: any;
  setP1DeblayageRows: any;
  setP1ExtractionRows: any;
  setP1MaintenanceRows: any;
  setP1MinageRows: any;
  setP1SecondChiefMatricule: any;
  setP1SecondChiefName: any;
  setP1SectorChefs: any;
  setP2BoulonnageRows: any;
  setP2ChiefMatricule: any;
  setP2ChiefName: any;
  setP2DeblayageRows: any;
  setP2ExtractionRows: any;
  setP2MaintenanceRows: any;
  setP2MinageRows: any;
  setP2SecondChiefMatricule: any;
  setP2SecondChiefName: any;
  setP2SectorChefs: any;
  setP3BoulonnageRows: any;
  setP3ChiefMatricule: any;
  setP3ChiefName: any;
  setP3DeblayageRows: any;
  setP3ExtractionRows: any;
  setP3MaintenanceRows: any;
  setP3MinageRows: any;
  setP3SecondChiefMatricule: any;
  setP3SecondChiefName: any;
  setP3SectorChefs: any;
  setPlanEncadrementByPost: any;
  setSectorBoutefeusByPost: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const restoreDraft = (deps: RestoreDraftDeps) => {
  const { safeAlert, selectedDate, setDraftAvailable, setP1BoulonnageRows, setP1ChiefMatricule, setP1ChiefName, setP1DeblayageRows, setP1ExtractionRows, setP1MaintenanceRows, setP1MinageRows, setP1SecondChiefMatricule, setP1SecondChiefName, setP1SectorChefs, setP2BoulonnageRows, setP2ChiefMatricule, setP2ChiefName, setP2DeblayageRows, setP2ExtractionRows, setP2MaintenanceRows, setP2MinageRows, setP2SecondChiefMatricule, setP2SecondChiefName, setP2SectorChefs, setP3BoulonnageRows, setP3ChiefMatricule, setP3ChiefName, setP3DeblayageRows, setP3ExtractionRows, setP3MaintenanceRows, setP3MinageRows, setP3SecondChiefMatricule, setP3SecondChiefName, setP3SectorChefs, setPlanEncadrementByPost, setSectorBoutefeusByPost } = deps;
  
    const savedDraft = localStorage.getItem(`draft_production_${selectedDate}`);
    if (savedDraft) {
      try {
        const d = JSON.parse(savedDraft);
        if (Array.isArray(d.p1MinageRows)) setP1MinageRows(d.p1MinageRows);
        if (Array.isArray(d.p1DeblayageRows)) setP1DeblayageRows(d.p1DeblayageRows);
        if (Array.isArray(d.p1BoulonnageRows)) setP1BoulonnageRows(d.p1BoulonnageRows);
        if (Array.isArray(d.p1ExtractionRows)) setP1ExtractionRows(d.p1ExtractionRows);
        if (Array.isArray(d.p1MaintenanceRows)) setP1MaintenanceRows(d.p1MaintenanceRows);
        if (d.p1ChiefMatricule !== undefined) setP1ChiefMatricule(d.p1ChiefMatricule);
        if (d.p1ChiefName !== undefined) setP1ChiefName(d.p1ChiefName);
        if (d.p1SecondChiefMatricule !== undefined) setP1SecondChiefMatricule(d.p1SecondChiefMatricule);
        if (d.p1SecondChiefName !== undefined) setP1SecondChiefName(d.p1SecondChiefName);
        if (d.p1SectorChefs) setP1SectorChefs(d.p1SectorChefs);

        if (Array.isArray(d.p2MinageRows)) setP2MinageRows(d.p2MinageRows);
        if (Array.isArray(d.p2DeblayageRows)) setP2DeblayageRows(d.p2DeblayageRows);
        if (Array.isArray(d.p2BoulonnageRows)) setP2BoulonnageRows(d.p2BoulonnageRows);
        if (Array.isArray(d.p2ExtractionRows)) setP2ExtractionRows(d.p2ExtractionRows);
        if (Array.isArray(d.p2MaintenanceRows)) setP2MaintenanceRows(d.p2MaintenanceRows);
        if (d.p2ChiefMatricule !== undefined) setP2ChiefMatricule(d.p2ChiefMatricule);
        if (d.p2ChiefName !== undefined) setP2ChiefName(d.p2ChiefName);
        if (d.p2SecondChiefMatricule !== undefined) setP2SecondChiefMatricule(d.p2SecondChiefMatricule);
        if (d.p2SecondChiefName !== undefined) setP2SecondChiefName(d.p2SecondChiefName);
        if (d.p2SectorChefs) setP2SectorChefs(d.p2SectorChefs);

        if (Array.isArray(d.p3MinageRows)) setP3MinageRows(d.p3MinageRows);
        if (Array.isArray(d.p3DeblayageRows)) setP3DeblayageRows(d.p3DeblayageRows);
        if (Array.isArray(d.p3BoulonnageRows)) setP3BoulonnageRows(d.p3BoulonnageRows);
        if (Array.isArray(d.p3ExtractionRows)) setP3ExtractionRows(d.p3ExtractionRows);
        if (Array.isArray(d.p3MaintenanceRows)) setP3MaintenanceRows(d.p3MaintenanceRows);
        if (d.p3ChiefMatricule !== undefined) setP3ChiefMatricule(d.p3ChiefMatricule);
        if (d.p3ChiefName !== undefined) setP3ChiefName(d.p3ChiefName);
        if (d.p3SecondChiefMatricule !== undefined) setP3SecondChiefMatricule(d.p3SecondChiefMatricule);
        if (d.p3SecondChiefName !== undefined) setP3SecondChiefName(d.p3SecondChiefName);
        if (d.p3SectorChefs) setP3SectorChefs(d.p3SectorChefs);
        if (d.sectorBoutefeusByPost) setSectorBoutefeusByPost(d.sectorBoutefeusByPost);
        if (d.planEncadrementByPost) setPlanEncadrementByPost(d.planEncadrementByPost);

        setDraftAvailable(false);
        // Rien n'est écrit en base : on ne dit surtout pas « gravé ». Rappel clair à la place.
        safeAlert("Le brouillon local a été restauré. N'oubliez pas de cliquer sur « Graver » pour l'enregistrer durablement.", "Registre Journalier", "success");
      } catch (e) {
        console.error("Error parsing draft", e);
        safeAlert("Impossible de restaurer ce brouillon. Les données sauvegardées semblent corrompues.", "Brouillon corrompu", "error");
      }
    }
  };

export interface DiscardDraftDeps {
  loadGlobalWorkbook: any;
  safeConfirm: any;
  selectedDate: any;
  setDraftAvailable: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const discardDraft = (deps: DiscardDraftDeps) => {
  const { loadGlobalWorkbook, safeConfirm, selectedDate, setDraftAvailable } = deps;
  
    safeConfirm("Voulez-vous vraiment écraser votre travail en cours et supprimer définitivement ce brouillon local ?", () => {
      localStorage.removeItem(`draft_production_${selectedDate}`);
      setDraftAvailable(false);
      // on recharge la version enregistrée : le travail en cours est réellement écarté (sinon l'autosave recréait un brouillon)
      loadGlobalWorkbook(true);
    });
  };

export interface LoadGlobalWorkbookDeps {
  setLoadError: any;
  activeSiteId: any;
  buildDefaultSectorChefs: any;
  createEmptyExtraction: any;
  draftBaselineRef: any;
  encadrementPlanFromSheet: any;
  generateFromPlan: any;
  generateSaisieLibreDefaults: any;
  getPostState: any;
  loadGlobalWorkbook: any;
  loadSeqRef: any;
  loadedDateRef: any;
  mapToExcelRowArray: any;
  safeConfirm: any;
  selectedDate: any;
  setExactPlanMissing: any;
  setForceFreeEntryApproved: any;
  setIsTemplateLoaded: any;
  setLoading: any;
  setNoPlanFound: any;
  setP1BoulonnageRows: any;
  setP1ChiefMatricule: any;
  setP1ChiefName: any;
  setP1DeblayageRows: any;
  setP1ExtractionRows: any;
  setP1MaintenanceRows: any;
  setP1MinageRows: any;
  setP1SecondChiefMatricule: any;
  setP1SecondChiefName: any;
  setP1SectorChefs: any;
  setP2BoulonnageRows: any;
  setP2ChiefMatricule: any;
  setP2ChiefName: any;
  setP2DeblayageRows: any;
  setP2ExtractionRows: any;
  setP2MaintenanceRows: any;
  setP2MinageRows: any;
  setP2SecondChiefMatricule: any;
  setP2SecondChiefName: any;
  setP2SectorChefs: any;
  setP3BoulonnageRows: any;
  setP3ChiefMatricule: any;
  setP3ChiefName: any;
  setP3DeblayageRows: any;
  setP3ExtractionRows: any;
  setP3MaintenanceRows: any;
  setP3MinageRows: any;
  setP3SecondChiefMatricule: any;
  setP3SecondChiefName: any;
  setP3SectorChefs: any;
  setPlanEncadrementByPost: any;
  setPlanFoundType: any;
  setSectorBoutefeusByPost: any;
  setTemplateDateHint: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const loadGlobalWorkbook = async (deps: LoadGlobalWorkbookDeps, force: boolean = false, isManualClick: boolean = false) => {
  const { activeSiteId, buildDefaultSectorChefs, createEmptyExtraction, draftBaselineRef, encadrementPlanFromSheet, generateFromPlan, generateSaisieLibreDefaults, getPostState, loadGlobalWorkbook, loadSeqRef, loadedDateRef, mapToExcelRowArray, safeConfirm, selectedDate, setExactPlanMissing, setForceFreeEntryApproved, setIsTemplateLoaded, setLoadError, setLoading, setNoPlanFound, setP1BoulonnageRows, setP1ChiefMatricule, setP1ChiefName, setP1DeblayageRows, setP1ExtractionRows, setP1MaintenanceRows, setP1MinageRows, setP1SecondChiefMatricule, setP1SecondChiefName, setP1SectorChefs, setP2BoulonnageRows, setP2ChiefMatricule, setP2ChiefName, setP2DeblayageRows, setP2ExtractionRows, setP2MaintenanceRows, setP2MinageRows, setP2SecondChiefMatricule, setP2SecondChiefName, setP2SectorChefs, setP3BoulonnageRows, setP3ChiefMatricule, setP3ChiefName, setP3DeblayageRows, setP3ExtractionRows, setP3MaintenanceRows, setP3MinageRows, setP3SecondChiefMatricule, setP3SecondChiefName, setP3SectorChefs, setPlanEncadrementByPost, setPlanFoundType, setSectorBoutefeusByPost, setTemplateDateHint } = deps;
  
    // Numéro de chargement : si l'utilisateur change de date pendant qu'un ancien chargement attend le serveur,
    // la réponse de l'ancienne date est ignorée (elle ne recouvre jamais l'écran de la nouvelle date).
    const seq = ++loadSeqRef.current;
    const stale = () => seq !== loadSeqRef.current;
    let localTemplateLoaded = false;
    let localPlanFoundType: 'exact' | 'yesterday' | 'none' = 'none';
    // Fiche de planification de la veille (D-1) : encadrement planifié (chefs, boutefeux).
    let planSheetForD: any = null;

    // 1. Check if an exploitable exact plan exists for YESTERDAY (D-1) as today's (selectedDate) production is based on yesterday's plan
    try {
      const parts = selectedDate.split('-');
      const yDateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0);
      const yesterdayDateObj = new Date(yDateObj);
      yesterdayDateObj.setDate(yDateObj.getDate() - 1);
      const yesterdayDateStr = format(yesterdayDateObj, 'yyyy-MM-dd');

      const planRefForD = doc(db, 'daily_planning_sheets', getDocId(activeSiteId, yesterdayDateStr));
      const planSnapForD = await getDoc(planRefForD);
      if (stale()) return;
      let exactPlanExistsAndExploitable = false;
      if (planSnapForD.exists()) {
        const pd = planSnapForD.data();
        planSheetForD = pd;
        const hasMinage = !!(pd?.postes?.poste1?.minage?.length || pd?.postes?.poste2?.minage?.length || pd?.postes?.poste3?.minage?.length);
        const hasDeblayage = !!(pd?.postes?.poste1?.deblayage?.length || pd?.postes?.poste2?.deblayage?.length || pd?.postes?.poste3?.deblayage?.length);
        const hasExtraction = !!(pd?.postes?.poste1?.extraction?.length || pd?.postes?.poste2?.extraction?.length || pd?.postes?.poste3?.extraction?.length);
        const hasMaintenance = !!(pd?.postes?.poste1?.maintenance?.length || pd?.postes?.poste2?.maintenance?.length || pd?.postes?.poste3?.maintenance?.length);
        
        // Une fiche avec seulement des travaux annexes est aussi un vrai planning (Gemini, audit 63e8768 ; décision de Yahya)
        const hasAnnexes = !!(pd?.postes?.poste1?.boulonnage?.length || pd?.postes?.poste2?.boulonnage?.length || pd?.postes?.poste3?.boulonnage?.length);
        if (hasMinage || hasDeblayage || hasExtraction || hasMaintenance || hasAnnexes) {
          exactPlanExistsAndExploitable = true;
        }
      }
      setExactPlanMissing(!exactPlanExistsAndExploitable);
      setForceFreeEntryApproved(false);
    } catch (e) {
      console.warn("Error checking exact plan existence: ", e);
      // Gemini (audit b97ccf4) : sans réponse, on ne garde pas l'état de la date précédente — prudence : on suppose que
      // le planning existe (pas de saisie à la main tant qu'on ne sait pas).
      setExactPlanMissing(false);
    }

    const savedDraft = localStorage.getItem(`draft_production_${selectedDate}`);
    if (isManualClick && !force && savedDraft) {
      safeConfirm("Attention : Vous avez des saisies de brouillon locales non enregistrées. Recharger les données depuis le serveur principal écrasera vos modifications actuelles si vous ne les restaurez pas via la barre d'alerte. Voulez-vous vraiment continuer ?", async () => {
        await loadGlobalWorkbook(true, isManualClick);
      });
      return;
    }
    setLoading(true);
    setLoadError('');
    let loadFailed = false;
    loadedDateRef.current = null;
    draftBaselineRef.current = null;   // la référence « non modifié » sera reprise sur ce qui va être chargé
    setNoPlanFound(false);
    try {
      const parts = selectedDate.split('-');
      const yDateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0);
      const yesterdayDateObj = new Date(yDateObj);
      yesterdayDateObj.setDate(yDateObj.getDate() - 1);
      const yesterdayDateStr = format(yesterdayDateObj, 'yyyy-MM-dd');

      // Fetch consolidated production document for the selected date
      const docRef = doc(db, 'production', getDocId(activeSiteId, selectedDate));
      const snap = await getDoc(docRef);
      if (stale()) return;

      let loadedRegisterData: any = null;
      let loadedPlanSheet: any = null;
      if (snap.exists()) {
        const docData = snap.data();
        loadedRegisterData = docData;
        setIsTemplateLoaded(false);
        localTemplateLoaded = false;

        // Poste absent du registre déjà enregistré : on le reprend de la planification de la veille (s'il y en a une),
        // au lieu de le vider en « saisie libre ».
        const fillPostFromPlan = (postName: string, postKey: 'poste1' | 'poste2' | 'poste3'): boolean => {
          const raw = planSheetForD?.postes?.[postKey];
          if (!raw) return false;
          const pl = preprocessPlannedRows(raw);
          const st = getPostState(postName);
          st.setMinageRows(generateFromPlan(filterRealPlannedRows(pl.minage || [], 'minage'), createEmptyMinage, postName, 'minage'));
          st.setDeblayageRows(generateFromPlan(filterRealPlannedRows(pl.deblayage || [], 'deblayage'), createEmptyDeblayage, postName, 'deblayage'));
          st.setBoulonnageRows(generateFromPlan(filterRealPlannedRows(pl.boulonnage || [], 'boulonnage'), createEmptyBoulonnage, postName, 'boulonnage'));
          st.setExtractionRows(generateFromPlan(filterRealPlannedRows(pl.extraction || [], 'extraction'), createEmptyExtraction, postName, 'extraction'));
          st.setMaintenanceRows(generateFromPlan(filterRealPlannedRows(pl.maintenance || [], 'maintenance'), createEmptyMaintenance, postName, 'maintenance'));
          st.setChiefMatricule(raw.chiefMatricule || ''); st.setChiefName(raw.chiefName || '');
          st.setSecondChiefMatricule(raw.secondChiefMatricule || ''); st.setSecondChiefName(raw.secondChiefName || '');
          st.setSectorChefs(buildDefaultSectorChefs(postName, yesterdayDateStr, planSheetForD));
          return true;
        };

        // Post 1
        const p1Data = docData?.postes?.poste1;
        if (p1Data) {
          setP1MinageRows(mapToExcelRowArray(p1Data.minage || [], createEmptyMinage));
          setP1DeblayageRows(mapToExcelRowArray(p1Data.deblayage || [], createEmptyDeblayage));
          setP1BoulonnageRows(mapToExcelRowArray(p1Data.boulonnage || [], createEmptyBoulonnage));
          setP1ExtractionRows(mapToExcelRowArray(p1Data.extraction || [], createEmptyExtraction));
          setP1MaintenanceRows(mapToExcelRowArray(p1Data.maintenance || [], createEmptyMaintenance));
          setP1ChiefMatricule(p1Data.chiefMatricule || '');
          setP1ChiefName(p1Data.chiefName || '');
          setP1SecondChiefMatricule(p1Data.secondChiefMatricule || '');
          setP1SecondChiefName(p1Data.secondChiefName || '');
          setP1SectorChefs(p1Data.sectorChefs || buildDefaultSectorChefs('Poste 1', yesterdayDateStr, planSheetForD));
        } else if (!fillPostFromPlan('Poste 1', 'poste1')) {
          const defaults = generateSaisieLibreDefaults('Poste 1');
          setP1MinageRows(defaults.minage);
          setP1DeblayageRows(defaults.deblayage);
          setP1BoulonnageRows(defaults.boulonnage);
          setP1ExtractionRows(defaults.extraction);
          setP1MaintenanceRows(defaults.maintenance);
          setP1ChiefMatricule(''); setP1ChiefName('');
          setP1SecondChiefMatricule(''); setP1SecondChiefName('');
          setP1SectorChefs(buildDefaultSectorChefs('Poste 1', yesterdayDateStr, planSheetForD));
        }

        // Post 2
        const p2Data = docData?.postes?.poste2;
        if (p2Data) {
          setP2MinageRows(mapToExcelRowArray(p2Data.minage || [], createEmptyMinage));
          setP2DeblayageRows(mapToExcelRowArray(p2Data.deblayage || [], createEmptyDeblayage));
          setP2BoulonnageRows(mapToExcelRowArray(p2Data.boulonnage || [], createEmptyBoulonnage));
          setP2ExtractionRows(mapToExcelRowArray(p2Data.extraction || [], createEmptyExtraction));
          setP2MaintenanceRows(mapToExcelRowArray(p2Data.maintenance || [], createEmptyMaintenance));
          setP2ChiefMatricule(p2Data.chiefMatricule || '');
          setP2ChiefName(p2Data.chiefName || '');
          setP2SecondChiefMatricule(p2Data.secondChiefMatricule || '');
          setP2SecondChiefName(p2Data.secondChiefName || '');
          setP2SectorChefs(p2Data.sectorChefs || buildDefaultSectorChefs('Poste 2', yesterdayDateStr, planSheetForD));
        } else if (!fillPostFromPlan('Poste 2', 'poste2')) {
          const defaults = generateSaisieLibreDefaults('Poste 2');
          setP2MinageRows(defaults.minage);
          setP2DeblayageRows(defaults.deblayage);
          setP2BoulonnageRows(defaults.boulonnage);
          setP2ExtractionRows(defaults.extraction);
          setP2MaintenanceRows(defaults.maintenance);
          setP2ChiefMatricule(''); setP2ChiefName('');
          setP2SecondChiefMatricule(''); setP2SecondChiefName('');
          setP2SectorChefs(buildDefaultSectorChefs('Poste 2', yesterdayDateStr, planSheetForD));
        }

        // Post 3
        const p3Data = docData?.postes?.poste3;
        if (p3Data) {
          setP3MinageRows(mapToExcelRowArray(p3Data.minage || [], createEmptyMinage));
          setP3DeblayageRows(mapToExcelRowArray(p3Data.deblayage || [], createEmptyDeblayage));
          setP3BoulonnageRows(mapToExcelRowArray(p3Data.boulonnage || [], createEmptyBoulonnage));
          setP3ExtractionRows(mapToExcelRowArray(p3Data.extraction || [], createEmptyExtraction));
          setP3MaintenanceRows(mapToExcelRowArray(p3Data.maintenance || [], createEmptyMaintenance));
          setP3ChiefMatricule(p3Data.chiefMatricule || '');
          setP3ChiefName(p3Data.chiefName || '');
          setP3SecondChiefMatricule(p3Data.secondChiefMatricule || '');
          setP3SecondChiefName(p3Data.secondChiefName || '');
          setP3SectorChefs(p3Data.sectorChefs || buildDefaultSectorChefs('Poste 3', yesterdayDateStr, planSheetForD));
        } else if (!fillPostFromPlan('Poste 3', 'poste3')) {
          const defaults = generateSaisieLibreDefaults('Poste 3');
          setP3MinageRows(defaults.minage);
          setP3DeblayageRows(defaults.deblayage);
          setP3BoulonnageRows(defaults.boulonnage);
          setP3ExtractionRows(defaults.extraction);
          setP3MaintenanceRows(defaults.maintenance);
          setP3ChiefMatricule(''); setP3ChiefName('');
          setP3SecondChiefMatricule(''); setP3SecondChiefName('');
          setP3SectorChefs(buildDefaultSectorChefs('Poste 3', yesterdayDateStr, planSheetForD));
        }

      } else {
        // No production, try loaded daily_planning_sheets
        // Force loading only from yesterday's planning (D-1) as today's production is linked to yesterday's plan
        const planSnap = await getDoc(doc(db, 'daily_planning_sheets', getDocId(activeSiteId, yesterdayDateStr)));
        if (stale()) return;
        const activePlanDateStr = yesterdayDateStr;

        if (planSnap.exists()) {
          const planData = planSnap.data();
          loadedPlanSheet = planData;
          setIsTemplateLoaded(true);
          localTemplateLoaded = true;
          setPlanFoundType('yesterday');
          localPlanFoundType = 'yesterday';
          setTemplateDateHint(format(new Date(activePlanDateStr + "T12:00:00"), 'dd/MM/yyyy'));

          // Post 1
          const p1PlanRaw = planData?.postes?.poste1;
          if (p1PlanRaw) {
            const p1Plan = preprocessPlannedRows(p1PlanRaw);
            const p1Min = generateFromPlan(filterRealPlannedRows(p1Plan.minage || [], 'minage'), createEmptyMinage, 'Poste 1', 'minage');
            setP1MinageRows(p1Min);
            const p1Deb = generateFromPlan(filterRealPlannedRows(p1Plan.deblayage || [], 'deblayage'), createEmptyDeblayage, 'Poste 1', 'deblayage');
            setP1DeblayageRows(p1Deb);
            const p1Bou = generateFromPlan(filterRealPlannedRows(p1Plan.boulonnage || [], 'boulonnage'), createEmptyBoulonnage, 'Poste 1', 'boulonnage');
            setP1BoulonnageRows(p1Bou);
            const p1Ext = generateFromPlan(filterRealPlannedRows(p1Plan.extraction || [], 'extraction'), createEmptyExtraction, 'Poste 1', 'extraction');
            setP1ExtractionRows(p1Ext);
            const p1Maint = generateFromPlan(filterRealPlannedRows(p1Plan.maintenance || [], 'maintenance'), createEmptyMaintenance, 'Poste 1', 'maintenance');
            setP1MaintenanceRows(p1Maint);
            setP1ChiefMatricule(p1PlanRaw.chiefMatricule || '');
            setP1ChiefName(p1PlanRaw.chiefName || '');
            setP1SecondChiefMatricule(p1PlanRaw.secondChiefMatricule || '');
            setP1SecondChiefName(p1PlanRaw.secondChiefName || '');
            setP1SectorChefs(buildDefaultSectorChefs('Poste 1', activePlanDateStr, planData));
          } else {
            setP1MinageRows([]);
            setP1DeblayageRows([]);
            setP1BoulonnageRows([]);
            setP1ExtractionRows([]);
            setP1MaintenanceRows([]);
            setP1ChiefMatricule(''); setP1ChiefName('');
            setP1SecondChiefMatricule(''); setP1SecondChiefName('');
            setP1SectorChefs(buildDefaultSectorChefs('Poste 1', activePlanDateStr));
          }

          // Post 2
          const p2PlanRaw = planData?.postes?.poste2;
          if (p2PlanRaw) {
            const p2Plan = preprocessPlannedRows(p2PlanRaw);
            const p2Min = generateFromPlan(filterRealPlannedRows(p2Plan.minage || [], 'minage'), createEmptyMinage, 'Poste 2', 'minage');
            setP2MinageRows(p2Min);
            const p2Deb = generateFromPlan(filterRealPlannedRows(p2Plan.deblayage || [], 'deblayage'), createEmptyDeblayage, 'Poste 2', 'deblayage');
            setP2DeblayageRows(p2Deb);
            const p2Bou = generateFromPlan(filterRealPlannedRows(p2Plan.boulonnage || [], 'boulonnage'), createEmptyBoulonnage, 'Poste 2', 'boulonnage');
            setP2BoulonnageRows(p2Bou);
            const p2Ext = generateFromPlan(filterRealPlannedRows(p2Plan.extraction || [], 'extraction'), createEmptyExtraction, 'Poste 2', 'extraction');
            setP2ExtractionRows(p2Ext);
            const p2Maint = generateFromPlan(filterRealPlannedRows(p2Plan.maintenance || [], 'maintenance'), createEmptyMaintenance, 'Poste 2', 'maintenance');
            setP2MaintenanceRows(p2Maint);
            setP2ChiefMatricule(p2PlanRaw.chiefMatricule || '');
            setP2ChiefName(p2PlanRaw.chiefName || '');
            setP2SecondChiefMatricule(p2PlanRaw.secondChiefMatricule || '');
            setP2SecondChiefName(p2PlanRaw.secondChiefName || '');
            setP2SectorChefs(buildDefaultSectorChefs('Poste 2', activePlanDateStr, planData));
          } else {
            setP2MinageRows([]);
            setP2DeblayageRows([]);
            setP2BoulonnageRows([]);
            setP2ExtractionRows([]);
            setP2MaintenanceRows([]);
            setP2ChiefMatricule(''); setP2ChiefName('');
            setP2SecondChiefMatricule(''); setP2SecondChiefName('');
            setP2SectorChefs(buildDefaultSectorChefs('Poste 2', activePlanDateStr));
          }

          // Post 3
          const p3PlanRaw = planData?.postes?.poste3;
          if (p3PlanRaw) {
            const p3Plan = preprocessPlannedRows(p3PlanRaw);
            const p3Min = generateFromPlan(filterRealPlannedRows(p3Plan.minage || [], 'minage'), createEmptyMinage, 'Poste 3', 'minage');
            setP3MinageRows(p3Min);
            const p3Deb = generateFromPlan(filterRealPlannedRows(p3Plan.deblayage || [], 'deblayage'), createEmptyDeblayage, 'Poste 3', 'deblayage');
            setP3DeblayageRows(p3Deb);
            const p3Bou = generateFromPlan(filterRealPlannedRows(p3Plan.boulonnage || [], 'boulonnage'), createEmptyBoulonnage, 'Poste 3', 'boulonnage');
            setP3BoulonnageRows(p3Bou);
            const p3Ext = generateFromPlan(filterRealPlannedRows(p3Plan.extraction || [], 'extraction'), createEmptyExtraction, 'Poste 3', 'extraction');
            setP3ExtractionRows(p3Ext);
            const p3Maint = generateFromPlan(filterRealPlannedRows(p3Plan.maintenance || [], 'maintenance'), createEmptyMaintenance, 'Poste 3', 'maintenance');
            setP3MaintenanceRows(p3Maint);
            setP3ChiefMatricule(p3PlanRaw.chiefMatricule || '');
            setP3ChiefName(p3PlanRaw.chiefName || '');
            setP3SecondChiefMatricule(p3PlanRaw.secondChiefMatricule || '');
            setP3SecondChiefName(p3PlanRaw.secondChiefName || '');
            setP3SectorChefs(buildDefaultSectorChefs('Poste 3', activePlanDateStr, planData));
          } else {
            setP3MinageRows([]);
            setP3DeblayageRows([]);
            setP3BoulonnageRows([]);
            setP3ExtractionRows([]);
            setP3MaintenanceRows([]);
            setP3ChiefMatricule(''); setP3ChiefName('');
            setP3SecondChiefMatricule(''); setP3SecondChiefName('');
            setP3SectorChefs(buildDefaultSectorChefs('Poste 3', activePlanDateStr));
          }

        } else {
          // Both do not exist -> Free Entry
          setNoPlanFound(true);
          setIsTemplateLoaded(false);
          localTemplateLoaded = false;
          setPlanFoundType('none');
          localPlanFoundType = 'none';

          const default1 = generateSaisieLibreDefaults('Poste 1');
          setP1MinageRows(default1.minage);
          setP1DeblayageRows(default1.deblayage);
          setP1BoulonnageRows(default1.boulonnage);
          setP1ExtractionRows(default1.extraction);
          setP1MaintenanceRows(default1.maintenance);
          setP1ChiefMatricule(''); setP1ChiefName('');
          setP1SecondChiefMatricule(''); setP1SecondChiefName('');
          setP1SectorChefs(buildDefaultSectorChefs('Poste 1', selectedDate));

          const default2 = generateSaisieLibreDefaults('Poste 2');
          setP2MinageRows(default2.minage);
          setP2DeblayageRows(default2.deblayage);
          setP2BoulonnageRows(default2.boulonnage);
          setP2ExtractionRows(default2.extraction);
          setP2MaintenanceRows(default2.maintenance);
          setP2ChiefMatricule(''); setP2ChiefName('');
          setP2SecondChiefMatricule(''); setP2SecondChiefName('');
          setP2SectorChefs(buildDefaultSectorChefs('Poste 2', selectedDate));

          const default3 = generateSaisieLibreDefaults('Poste 3');
          setP3MinageRows(default3.minage);
          setP3DeblayageRows(default3.deblayage);
          setP3BoulonnageRows(default3.boulonnage);
          setP3ExtractionRows(default3.extraction);
          setP3MaintenanceRows(default3.maintenance);
          setP3ChiefMatricule(''); setP3ChiefName('');
          setP3SecondChiefMatricule(''); setP3SecondChiefName('');
          setP3SectorChefs(buildDefaultSectorChefs('Poste 3', selectedDate));
        }
      }
      // Encadrement planifié (chefs, boutefeux) et boutefeux réels de chaque poste.
      {
        const sheet = loadedRegisterData ? planSheetForD : loadedPlanSheet;
        const encByPost: Record<string, PostEncadrementPlan> = {};
        const bfByPost: Record<string, Record<string, SectorPerson>> = {};
        (['Poste 1', 'Poste 2', 'Poste 3'] as const).forEach(pName => {
          const pk = pName === 'Poste 1' ? 'poste1' : pName === 'Poste 2' ? 'poste2' : 'poste3';
          const savedPost = loadedRegisterData?.postes?.[pk];
          const enc: PostEncadrementPlan = savedPost?.planEncadrement
            ? { sectorChiefs: savedPost.planEncadrement.sectorChiefs || {}, sectorBoutefeus: savedPost.planEncadrement.sectorBoutefeus || {} }
            : encadrementPlanFromSheet(sheet, pName);
          encByPost[pName] = enc;
          const bf: Record<string, SectorPerson> = {};
          if (savedPost?.sectorBoutefeus) {
            Object.keys(savedPost.sectorBoutefeus).forEach(sec => {
              const v = savedPost.sectorBoutefeus[sec];
              const m = (typeof v === 'string' ? v : v?.matricule || '').trim().toUpperCase();
              if (m) bf[sec] = { matricule: m, name: typeof v === 'string' ? '' : (v?.name || '') };
            });
          } else {
            // Prérempli avec le boutefeu planifié, comme le reste de l'équipe.
            Object.keys(enc.sectorBoutefeus).forEach(sec => { bf[sec] = { matricule: enc.sectorBoutefeus[sec], name: '' }; });
          }
          bfByPost[pName] = bf;
        });
        setPlanEncadrementByPost(encByPost);
        setSectorBoutefeusByPost(bfByPost);
      }

      // Keep old setTemplateDateHint for backward compatibility state trackers if any
      if (!localTemplateLoaded && localPlanFoundType === 'none') {
        setTemplateDateHint(format(yesterdayDateObj, 'dd/MM/yyyy'));
      }
    } catch (err) {
      console.error("Erreur de chargement du classeur : ", err);
      loadFailed = true;
      if (!stale()) {
        setLoadError(`Impossible de charger le registre du ${format(new Date(`${selectedDate}T12:00:00`), 'dd/MM/yyyy')}. Vérifiez la connexion puis réessayez : rien n'a été modifié ni enregistré.`);
      }
    } finally {
      // Jour marqué « chargé » seulement si le chargement a réussi : sinon aucun brouillon n'est écrit avec une grille qui n'est pas la bonne.
      if (!stale()) { if (!loadFailed) loadedDateRef.current = selectedDate; setLoading(false); }
    }
  };
