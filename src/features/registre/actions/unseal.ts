import { isUnsealWindowOpen, UNSEAL_REASON_MIN, isDateInClosedMonth, buildUnsealWrite } from '../../../lib/registerSeal';
import { serverNow } from '../../../lib/serverClock';
import { actorFromAuth } from '../../../lib/auditTrail';
import { getDocId } from '../../../lib/siteHelpers';
import { submitApprovalRequest } from '../../../lib/approvals';
import { notify } from '../../../components/ToastHost';
import { doc, runTransaction } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { isSealedRegister } from '../../../lib/registerStatus';
import { getFreeWindowHours } from '../../../lib/operationalDelays';

export interface OpenUnsealDialogDeps {
  firstSealedMs: any;
  isDecider: any;
  isFieldRole: any;
  isMonthClosed: any;
  safeAlert: any;
  setUnsealDialog: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const openUnsealDialog = (deps: OpenUnsealDialogDeps) => {
  const { firstSealedMs, isDecider, isFieldRole, isMonthClosed, safeAlert, setUnsealDialog } = deps;
  
    if (isMonthClosed) {
      safeAlert("Ce mois est clôturé. Aucun descellement n'est autorisé.", "Mois Clôturé", "error");
      return;
    }
    if (!isDecider && !isFieldRole) {
      safeAlert("Vous n'avez pas l'autorisation de desceller ce registre.", "Accès Refusé", "error");
      return;
    }
    // Le délai se recalcule à l'instant du clic (heure serveur), pas sur l'affichage qui date de la dernière minute.
    const directNow = isDecider || isUnsealWindowOpen(firstSealedMs, serverNow());
    setUnsealDialog({ mode: directNow ? 'direct' : 'request', reason: '', busy: false, error: '' });
  };

export interface SubmitUnsealDialogDeps {
  activeSiteId: any;
  formatFrenchDate: any;
  isDecider: any;
  profile: any;
  selectedDate: any;
  setSaveStatus: any;
  setUnsealDialog: any;
  unsealDialog: any;
  user: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const submitUnsealDialog = async (deps: SubmitUnsealDialogDeps) => {
  const { activeSiteId, formatFrenchDate, isDecider, profile, selectedDate, setSaveStatus, setUnsealDialog, unsealDialog, user } = deps;
  
    if (!unsealDialog) return;
    const motif = unsealDialog.reason.trim();
    if (motif.length < UNSEAL_REASON_MIN) {
      setUnsealDialog({ ...unsealDialog, error: `Le motif est obligatoire (au moins ${UNSEAL_REASON_MIN} caractères).` });
      return;
    }
    setUnsealDialog({ ...unsealDialog, busy: true, error: '' });
    const actor = actorFromAuth(user, profile);
    const prodDocId = getDocId(activeSiteId, selectedDate);

    if (unsealDialog.mode === 'request') {
      try {
        await submitApprovalRequest({
          type: 'unseal_register',
          targetId: prodDocId,
          targetLabel: `Registre du ${formatFrenchDate(selectedDate)}`,
          reason: motif,
          actor
        });
        setUnsealDialog(null);
        notify({ type: 'success', title: 'Enregistrement confirmé', message: `Demande de descellement du registre du ${formatFrenchDate(selectedDate)} envoyée à la Direction. Vous serez prévenu(e) de sa décision dans les notifications.` });
      } catch (err: any) {
        console.error("Error sending unseal request: ", err);
        setUnsealDialog({ mode: 'request', reason: motif, busy: false, error: err?.message || "La demande n'a pas pu être envoyée. Rien n'a été modifié." });
      }
      return;
    }

    setSaveStatus('saving');
    try {
      const docRef = doc(db, 'production', prodDocId);
      const closuresDocRef = doc(db, 'settings', 'closures');

      await runTransaction(db, async (transaction) => {
        const closureSnap = await transaction.get(closuresDocRef);
        if (closureSnap.exists() && isDateInClosedMonth(selectedDate, closureSnap.data())) {
          throw new Error("CE_MOIS_EST_CLOTURE");
        }

        const docSnap = await transaction.get(docRef);
        if (!docSnap.exists()) {
          throw new Error("REGISTRE_INTROUVABLE");
        }
        if (!isSealedRegister(docSnap.data())) {
          throw new Error("DEJA_DESCELLE");
        }

        const { payload, audit, auditRef } = buildUnsealWrite({
          currentData: docSnap.data(),
          date: selectedDate,
          siteId: activeSiteId,
          actor,
          reason: motif
        });
        transaction.set(docRef, payload);
        transaction.set(auditRef, audit);
      });

      setUnsealDialog(null);
      // « idle » et non « saved » : le bouton du bas afficherait « GRAVÉ AVEC SUCCÈS » alors que le registre vient d'être rouvert.
      setSaveStatus('idle');
      notify({ type: 'success', title: 'Enregistrement confirmé', message: `Le registre journalier du ${formatFrenchDate(selectedDate)} a été descellé avec succès. Vous pouvez maintenant le modifier.` });
    } catch (err: any) {
      console.error("Error unsealing workbook: ", err);
      setSaveStatus('error');
      let message = "Erreur lors du descellement du registre. Rien n'a été modifié.";
      let nextMode: 'direct' | 'request' = 'direct';
      if (err?.message === "CE_MOIS_EST_CLOTURE") message = "Ce mois est clôturé. Aucun descellement n'est autorisé.";
      else if (err?.message === "REGISTRE_INTROUVABLE") message = "Aucun document enregistré trouvé pour cette date.";
      else if (err?.message === "DEJA_DESCELLE") message = "Ce registre n'est plus scellé (déjà descellé). Rechargez la page.";
      else if (err?.code === 'permission-denied' && !isDecider) {
        // Délai de 48 h dépassé côté serveur : on bascule le dialogue sur la demande à la Direction (motif conservé).
        message = `Le délai libre de ${getFreeWindowHours()} h est dépassé : le descellement direct est refusé. Envoyez votre demande à la Direction.`;
        nextMode = 'request';
      }
      setUnsealDialog({ mode: nextMode, reason: motif, busy: false, error: message });
    }
  };
