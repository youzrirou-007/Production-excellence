import { isSealedRegister } from '../../../lib/registerStatus';
import { getDocId } from '../../../lib/siteHelpers';
import { getDoc, doc, setDoc } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { preprocessPlannedRows, filterRealPlannedRows, createEmptyMinage, createEmptyDeblayage, createEmptyBoulonnage, createEmptyMaintenance } from '../lib/rows';
import { serverIso } from '../../../lib/serverClock';
import { presenceCauseById, PRESENCE_CAUSE_AUTRE, buildPresenceExplanation, type PresenceGap } from '../../../lib/planPresence';
import { notify } from '../../../components/ToastHost';

export interface ExportPlanningToProductionDeps {
  loadError: any;
  activeSiteId: any;
  allProductionDocs: any;
  buildDefaultSectorChefs: any;
  createEmptyExtraction: any;
  encadrementPlanFromSheet: any;
  formatFrenchDate: any;
  generateFromPlan: any;
  isMonthClosed: any;
  loadGlobalWorkbook: any;
  safeAlert: any;
  safeConfirm: any;
  selectedDate: any;
  setBridgeSuccessDate: any;
  setDraftAvailable: any;
  setSyncingBridge: any;
  user: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const exportPlanningToProduction = async (deps: ExportPlanningToProductionDeps, targetDate: string) => {
  const { activeSiteId, allProductionDocs, buildDefaultSectorChefs, createEmptyExtraction, encadrementPlanFromSheet, formatFrenchDate, generateFromPlan, isMonthClosed, loadError, loadGlobalWorkbook, safeAlert, safeConfirm, selectedDate, setBridgeSuccessDate, setDraftAvailable, setSyncingBridge, user } = deps;
  
    if (!targetDate) return;
    if (loadError) {
      safeAlert("Le registre n'a pas pu être chargé : cliquez sur « Réessayer » avant d'importer le planning. Rien n'a été modifié.", "Chargement impossible", "error");
      return;
    }
    if (isMonthClosed) {
      safeAlert("Ce mois est clôturé. Aucune modification de production ou ré-exportation n'est autorisée.", "Mois Clôturé", "error");
      return;
    }
    // Un registre SCELLÉ ne se remplace jamais par un modèle de planning : il faut d'abord le desceller (motif tracé).
    const sealedMessage = `Le registre du ${formatFrenchDate(selectedDate)} est SCELLÉ : importer le planning l'écraserait. Si vous devez vraiment repartir du planning, descellez d'abord le registre (le motif est tracé dans le journal).`;
    if (isSealedRegister(allProductionDocs.find(d => d.id === getDocId(activeSiteId, selectedDate)))) {
      safeAlert(sealedMessage, "Registre Scellé", "error");
      return;
    }

    safeConfirm(
      `Attention : Cette action va écraser les données du réalisé de production actuel pour la date du ${formatFrenchDate(selectedDate)} avec les planifications du ${formatFrenchDate(targetDate)}. Vos éventuelles saisies de réalisé en cours pour cette journée seront remplacées. Voulez-vous vraiment continuer ?`,
      async () => {
        setSyncingBridge(true);
        setBridgeSuccessDate('');
        try {
          // Relecture serveur juste avant d'écrire : un collègue a pu sceller ce registre entre-temps.
          const liveSnap = await getDoc(doc(db, 'production', getDocId(activeSiteId, selectedDate)));
          if (liveSnap.exists() && isSealedRegister(liveSnap.data())) {
            safeAlert(sealedMessage, "Registre Scellé", "error");
            setSyncingBridge(false);
            return;
          }

          // 1. Fetch the daily planning sheet for targetDate
          const planSnap = await getDoc(doc(db, 'daily_planning_sheets', getDocId(activeSiteId, targetDate)));
          if (!planSnap.exists()) {
            safeAlert(`Aucune planification trouvée pour le ${formatFrenchDate(targetDate)}. Veuillez d'avance enregistrer une planification pour ce jour.`, "Saisie SMI requise", "error");
            setSyncingBridge(false);
            return;
          }

          const planData = planSnap.data();
          const postesObj: any = {};
          const postsList = ['Poste 1', 'Poste 2', 'Poste 3'];

          postsList.forEach(pName => {
            const pKey = pName === 'Poste 1' ? 'poste1' : pName === 'Poste 2' ? 'poste2' : 'poste3';
            const pPlanRaw = planData?.postes?.[pKey];
            const pPlan = pPlanRaw ? preprocessPlannedRows(pPlanRaw) : null;

            const minageRows = pPlan ? generateFromPlan(filterRealPlannedRows(pPlan.minage || [], 'minage'), createEmptyMinage, pName, 'minage') : [];
            const deblayageRows = pPlan ? generateFromPlan(filterRealPlannedRows(pPlan.deblayage || [], 'deblayage'), createEmptyDeblayage, pName, 'deblayage') : [];
            const boulonnageRows = pPlan ? generateFromPlan(filterRealPlannedRows(pPlan.boulonnage || [], 'boulonnage'), createEmptyBoulonnage, pName, 'boulonnage') : [];
            const extractionRows = pPlan ? generateFromPlan(filterRealPlannedRows(pPlan.extraction || [], 'extraction'), createEmptyExtraction, pName, 'extraction') : [];
            const maintenanceRows = pPlan ? generateFromPlan(filterRealPlannedRows(pPlan.maintenance || [], 'maintenance'), createEmptyMaintenance, pName, 'maintenance') : [];

            // Active planned rows
            const finalMinage = minageRows;
            const finalDeblayage = deblayageRows;
            const finalExtraction = extractionRows;
            const finalMaintenance = maintenanceRows;

            // Inject sector chiefs
            // 3e argument planData : repli sur les chefs stockés à la racine de la fiche de plan
            const sectorChefs = pPlanRaw?.sectorChefs || buildDefaultSectorChefs(pName, targetDate, planData);
            // encadrement planifié (chefs + boutefeus par secteur) recopié depuis la fiche de plan
            const encadrement = encadrementPlanFromSheet(planData, pName);

            // Map and format for production compatibility - with fallback chain for sector matching
            const mappedMinage = finalMinage.map((row: any) => {
              const rowSecName = row.reel?.sector || row.plan?.sector || row.sector || 'Autres / Non Classés';
              const secChief = sectorChefs[rowSecName] || { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' };
              return {
                ...row,
                reel: {
                  ...(row.reel || {}),
                  chiefMatricule: secChief.chiefMatricule || '',
                  chiefName: secChief.secondChiefName ? `${secChief.chiefName} / ${secChief.secondChiefName}` : secChief.chiefName || ''
                }
              };
            });

            postesObj[pKey] = {
              chiefMatricule: pPlanRaw?.chiefMatricule || '',
              chiefName: pPlanRaw?.chiefName || '',
              secondChiefMatricule: pPlanRaw?.secondChiefMatricule || '',
              secondChiefName: pPlanRaw?.secondChiefName || '',
              status: 'planifie',
              minage: mappedMinage,
              deblayage: finalDeblayage,
              boulonnage: boulonnageRows || [],
              extraction: finalExtraction,
              maintenance: finalMaintenance,
              sectorChefs: sectorChefs,
              // boutefeus par secteur + encadrement planifié, comme une sauvegarde normale (sinon perdus à l'export)
              sectorBoutefeus: encadrement.sectorBoutefeus || {},
              planEncadrement: encadrement
            };
          });

          const payload = {
            date: selectedDate,
            siteId: activeSiteId,
            status: 'scelle', // Treat as initialized/sealed template ready for editing
            operator: user?.email || 'Pont d\'Export SMI',
            timestamp: serverIso(),
            postes: postesObj
          };

          // Save to production without merge to prevent ghost fields from previous states
          await setDoc(doc(db, 'production', getDocId(activeSiteId, selectedDate)), payload);

          // le modèle importé remplace les saisies en cours : l'ancien brouillon local n'a plus de sens
          try { localStorage.removeItem(`draft_production_${selectedDate}`); } catch (e) {}
          setDraftAvailable(false);

          setBridgeSuccessDate(targetDate);
          
          // Since it is saved under selectedDate, we can reload of the workbook directly
          await loadGlobalWorkbook(true);
          
          setTimeout(() => {
            setBridgeSuccessDate('');
          }, 5000);

        } catch (err) {
          console.error("Error running SMI Data sync-bridge: ", err);
          safeAlert("Une erreur est survenue lors de l'exportation de la planification.", "Erreur d'exploitation", "error");
        } finally {
          setSyncingBridge(false);
        }
      }
    );
  };

export interface SavePresenceCauseDeps {
  canExplainPresence: any;
  setPresenceOtherOpen: any;
  setPresenceSavingId: any;
  user: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const savePresenceCause = async (deps: SavePresenceCauseDeps, gap: PresenceGap, causeId: string, remarks: string | null) => {
  const { canExplainPresence, setPresenceOtherOpen, setPresenceSavingId, user } = deps;
  
    const cause = presenceCauseById(causeId);
    if (!cause || !user || !canExplainPresence) return;
    if (cause.id === PRESENCE_CAUSE_AUTRE && !(remarks && remarks.trim())) {
      notify({ type: 'error', title: 'Cause « Autre »', message: 'Précisez la cause avant d\'enregistrer.' });
      return;
    }
    setPresenceSavingId(gap.id);
    try {
      await setDoc(doc(db, 'non_realisation_explanations', gap.id),
        buildPresenceExplanation(gap, cause, remarks, { email: user.email, uid: user.uid }, serverIso()));
      setPresenceOtherOpen(prev => ({ ...prev, [gap.id]: false }));
      notify({ type: 'success', title: 'Cause enregistrée', message: `${gap.name || gap.matricule} : ${cause.label}.` });
    } catch (err: any) {
      notify({ type: 'error', title: 'Cause non enregistrée', message: err?.message || String(err) });
    } finally {
      setPresenceSavingId(null);
    }
  };
