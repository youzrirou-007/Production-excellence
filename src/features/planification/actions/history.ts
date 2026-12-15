import { monthKeyForDate } from '../../../lib/closurePeriods';
import { productionDateForPlanningId } from '../../../lib/plannedMeterage';
import { monthLabelFr, frDate } from '../../shared/workbook/dates';
import { isVoleeRow } from '../lib/rows';
import { countedStoredMeterage } from '../../../lib/meterageGate';
import { toFixedFr } from '../../../lib/formatNumber';
import { getDocs, query, collection, where, doc, writeBatch } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { commitPlanOps, type PlanOp } from '../lib/planOps';
import { getDocId } from '../../../lib/siteHelpers';
import { serverIso } from '../../../lib/serverClock';
import { planAuditOp } from '../../../components/AuditLogsDrawer';
import { notify } from '../../../components/ToastHost';

export interface HandleDeleteHistoryRecordDeps {
  closuresMap: any;
  productionDates: any;
  profile: any;
  safeAlert: any;
  setIsDeleteModalOpen: any;
  setRecordToDelete: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const handleDeleteHistoryRecord = async (deps: HandleDeleteHistoryRecordDeps, record: any) => {
  const { closuresMap, productionDates, profile, safeAlert, setIsDeleteModalOpen, setRecordToDelete } = deps;
  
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

export interface ConfirmDeleteRecordDeps {
  activeSiteId: any;
  loadPlanningWorkbook: any;
  recordToDelete: any;
  safeAlert: any;
  selectedDate: any;
  setIsDeleteModalOpen: any;
  setRecordToDelete: any;
  user: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const confirmDeleteRecord = async (deps: ConfirmDeleteRecordDeps) => {
  const { activeSiteId, loadPlanningWorkbook, recordToDelete, safeAlert, selectedDate, setIsDeleteModalOpen, setRecordToDelete, user } = deps;
  
    if (!recordToDelete) return;

    // Save record properties locally before state resets
    const recordDate = recordToDelete.date;
    const operatorEmail = user?.email || 'Admin/Planificateur';

    // Détails du journal : mêmes règles de comptage que la liste (sous-volées exclues)
    const mainRows = Array.isArray(recordToDelete.minageRows) ? recordToDelete.minageRows.filter((r: any) => r && !isVoleeRow(r)) : [];
    const minageCount = mainRows.length;
    // Porte du métrage : un creusement divers est payé au devis (jamais de mètres prévus)
    const totalMeterage = mainRows.reduce((acc: number, r: any) => acc + countedStoredMeterage(r), 0);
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

export interface SubmitModificationRequestDeps {
  activeSiteId: any;
  requestReason: any;
  safeAlert: any;
  selectedDate: any;
  setIsRequestModalOpen: any;
  setRequestReason: any;
  user: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const submitModificationRequest = async (deps: SubmitModificationRequestDeps) => {
  const { activeSiteId, requestReason, safeAlert, selectedDate, setIsRequestModalOpen, setRequestReason, user } = deps;
  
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

