import {
  addDoc,
  collection,
  deleteField,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import { serverIso, serverNow } from './serverClock';
import { buildAuditEntry, AuditActor } from './auditTrail';
import { isSealedRegister } from './registerStatus';
import { buildUnsealWrite, isDateInClosedMonth } from './registerSeal';

/**
 * Demandes d'approbation.
 *
 * Deux familles :
 *  1. Déverrouillage exceptionnel d'une planification (sous-collection
 *     daily_planning_sheets/{jour}/modification_requests) — l'approbation ouvre une fenêtre de
 *     modification de 24 h comptées depuis l'heure serveur exacte de l'approbation.
 *  2. Demandes génériques (collection approval_requests) : suppression d'un tir raté de plus de
 *     48 h, réouverture d'un mois clôturé, descellement d'un registre de production scellé depuis plus
 *     de 48 h. L'approbation EXÉCUTE réellement l'action dans la même transaction que la décision ;
 *     le refus n'écrit que la décision, l'élément n'est jamais touché.
 */

export const UNLOCK_WINDOW_MS = 24 * 60 * 60 * 1000;
// La fenêtre libre de suppression d'un tir raté par le terrain (48 h par défaut) est désormais réglable :
// voir src/lib/operationalDelays.ts (getFreeWindowMs / setFreeWindowHours). Les appelants l'y lisent directement.

export type ApprovalType = 'delete_failed_blast' | 'reopen_month' | 'unseal_register';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'obsolete';

export interface ApprovalRequest {
  id: string;
  type: ApprovalType;
  targetId: string;
  targetLabel: string;
  reason: string;
  requestedBy: string;
  requestedByUid: string;
  requestedByName: string;
  requestedByRole: string;
  requestedAt: string;
  status: ApprovalStatus;
  decidedBy?: string;
  decidedByName?: string;
  decidedAt?: string;
  rejectReason?: string;
  note?: string;
}

export const APPROVAL_TYPE_LABEL: Record<ApprovalType, string> = {
  delete_failed_blast: 'Suppression d\'un tir raté',
  reopen_month: 'Réouverture d\'un mois clôturé',
  unseal_register: 'Descellement d\'un registre de production',
};

/** Formate une date/heure en « JJ/MM/AAAA à HH:mm UTC » (fuseau de l'utilisateur, nommé explicitement). */
export const formatDateTimeFr = (isoOrMs: string | number): string => {
  const d = new Date(isoOrMs);
  if (isNaN(d.getTime())) return '—';
  const datePart = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
  const timePart = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(d);
  return `${datePart} à ${timePart}`;
};

// ---------------------------------------------------------------------------------------------
// 1. Déverrouillage d'une planification (sous-collection existante)
// ---------------------------------------------------------------------------------------------

export interface PlanningUnlockRef {
  refPath: string; // chemin complet du document de demande
  dateId: string;  // jour de la planification concernée
  requestedBy?: string;
  reason?: string;
}

/** Approuve : ouvre une fenêtre de 24 h à partir de l'heure serveur exacte. Retourne l'expiration (ms). */
export async function approvePlanningUnlock(req: PlanningUnlockRef, actor: AuditActor): Promise<number> {
  const reqRef = doc(db, req.refPath);
  const approvedAt = serverNow();
  const until = approvedAt + UNLOCK_WINDOW_MS;
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists()) throw new Error('Cette demande n\'existe plus.');
    if (snap.get('status') !== 'pending') throw new Error('Cette demande a déjà été traitée.');
    tx.update(reqRef, {
      status: 'approved',
      approvedBy: actor.email,
      approvedByName: actor.name,
      approvedAt: new Date(approvedAt).toISOString(),
      approvedAtTs: serverTimestamp(),
      reopenUntil: new Date(until).toISOString(),
    });
    // la fiche porte aussi la fin de la fenêtre : c'est ce que la base vérifie pour accepter les modifications du terrain
    const sheetRef = reqRef.parent.parent;
    if (sheetRef) tx.set(sheetRef, { reopenUntilTs: Timestamp.fromMillis(until) }, { merge: true });
    tx.set(
      doc(collection(db, 'audit_logs')),
      buildAuditEntry(
        actor,
        'APPROBATION_MODIFICATION',
        `Déverrouillage de la planification du ${req.dateId} approuvé. Modification autorisée jusqu'au ${formatDateTimeFr(until)} (24 h).`,
        { targetDate: req.dateId, requestedBy: req.requestedBy || '', reopenUntil: new Date(until).toISOString() }
      )
    );
  });
  return until;
}

/** Refuse : seule la décision est écrite, la planification n'est pas touchée. */
export async function rejectPlanningUnlock(req: PlanningUnlockRef, actor: AuditActor, reason: string): Promise<void> {
  const motif = reason.trim();
  if (!motif) throw new Error('Le motif de refus est obligatoire.');
  const reqRef = doc(db, req.refPath);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists()) throw new Error('Cette demande n\'existe plus.');
    if (snap.get('status') !== 'pending') throw new Error('Cette demande a déjà été traitée.');
    tx.update(reqRef, {
      status: 'rejected',
      rejectReason: motif,
      rejectedBy: actor.email,
      rejectedByName: actor.name,
      rejectedAt: serverIso(),
    });
    tx.set(
      doc(collection(db, 'audit_logs')),
      buildAuditEntry(
        actor,
        'REJET_MODIFICATION',
        `Déverrouillage de la planification du ${req.dateId} refusé. Motif : ${motif}`,
        { targetDate: req.dateId, requestedBy: req.requestedBy || '' }
      )
    );
  });
}

// ---------------------------------------------------------------------------------------------
// 2. Demandes génériques
// ---------------------------------------------------------------------------------------------

export async function submitApprovalRequest(params: {
  type: ApprovalType;
  targetId: string;
  targetLabel: string;
  reason: string;
  actor: AuditActor;
}): Promise<void> {
  const { type, targetId, targetLabel, reason, actor } = params;
  const motif = reason.trim();
  if (!motif) throw new Error('Le motif de la demande est obligatoire.');
  // Pas de doublon : une demande identique encore en attente (envoyée par la même personne) bloque l'envoi.
  try {
    const dup = await getDocs(query(
      collection(db, 'approval_requests'),
      where('requestedByUid', '==', actor.uid),
      where('targetId', '==', targetId),
      where('status', '==', 'pending')
    ));
    if (dup.docs.some(d => d.get('type') === type)) {
      throw new Error('Une demande identique est déjà en attente de décision de la Direction.');
    }
  } catch (err: any) {
    if (String(err?.message || '').startsWith('Une demande identique')) throw err;
    // lecture impossible (droits, réseau) : on n'empêche pas l'envoi
  }
  await addDoc(collection(db, 'approval_requests'), {
    type,
    targetId,
    targetLabel,
    reason: motif,
    requestedBy: actor.email,
    requestedByUid: actor.uid,
    requestedByName: actor.name,
    requestedByRole: actor.role,
    requestedAt: serverIso(),
    requestedAtTs: serverTimestamp(),
    status: 'pending',
  });
}

/**
 * Approuve ET exécute l'action demandée, en une seule transaction « tout ou rien » :
 * si l'une des écritures échoue, rien n'est modifié.
 * Si l'élément visé n'existe plus, la demande est classée « obsolète » (rien n'est supprimé).
 */
export async function approveApprovalRequest(req: ApprovalRequest, actor: AuditActor): Promise<{ outcome: 'executed' | 'obsolete' }> {
  const reqRef = doc(db, 'approval_requests', req.id);
  const decisionBase = {
    decidedBy: actor.email,
    decidedByUid: actor.uid,
    decidedByName: actor.name,
    decidedAt: serverIso(),
    decidedAtTs: serverTimestamp(),
  };

  return runTransaction(db, async (tx) => {
    const reqSnap = await tx.get(reqRef);
    if (!reqSnap.exists()) throw new Error('Cette demande n\'existe plus.');
    if (reqSnap.get('status') !== 'pending') throw new Error('Cette demande a déjà été traitée.');
    const auditRef = doc(collection(db, 'audit_logs'));

    if (req.type === 'delete_failed_blast') {
      const targetRef = doc(db, 'failed_blasts', req.targetId);
      const targetSnap = await tx.get(targetRef);
      const closuresSnapDel = await tx.get(doc(db, 'settings', 'closures'));
      if (!targetSnap.exists()) {
        tx.update(reqRef, { ...decisionBase, status: 'obsolete', note: 'Le tir raté n\'existe plus (déjà supprimé).' });
        return { outcome: 'obsolete' as const };
      }
      const snapshot = targetSnap.data();
      const delDate = String(snapshot?.date || '').substring(0, 10);
      if (delDate && closuresSnapDel.exists() && isDateInClosedMonth(delDate, closuresSnapDel.data())) {
        throw new Error('Le mois de cette déclaration est clôturé : rouvrez d\'abord le mois, puis approuvez la demande.');
      }
      tx.delete(targetRef);
      tx.update(reqRef, { ...decisionBase, status: 'approved', deletedSnapshot: snapshot });
      tx.set(
        auditRef,
        buildAuditEntry(
          actor,
          'SUPPRESSION_TIR_RATE',
          `Suppression approuvée du tir raté « ${req.targetLabel} » (demandée par ${req.requestedByName || req.requestedBy}). Motif : ${req.reason}`,
          { targetId: req.targetId, approvalRequestId: req.id, deletedSnapshot: snapshot }
        )
      );
      return { outcome: 'executed' as const };
    }

    if (req.type === 'reopen_month') {
      const closuresRef = doc(db, 'settings', 'closures');
      const closuresSnap = await tx.get(closuresRef);
      const closure = closuresSnap.exists() ? closuresSnap.get(req.targetId) : undefined;
      if (!closure) {
        tx.update(reqRef, { ...decisionBase, status: 'obsolete', note: 'Ce mois n\'est plus clôturé.' });
        return { outcome: 'obsolete' as const };
      }
      tx.update(closuresRef, { [req.targetId]: deleteField() });
      tx.update(reqRef, { ...decisionBase, status: 'approved' });
      tx.set(
        auditRef,
        buildAuditEntry(
          actor,
          'REOUVERTURE_MOIS',
          `Réouverture approuvée du mois ${req.targetId} (demandée par ${req.requestedByName || req.requestedBy}). Motif : ${req.reason}`,
          {
            month: req.targetId,
            approvalRequestId: req.id,
            originalClosedBy: closure.closedBy || '',
            originalClosedAt: closure.closedAt || '',
          }
        )
      );
      return { outcome: 'executed' as const };
    }

    if (req.type === 'unseal_register') {
      const prodRef = doc(db, 'production', req.targetId);
      const closuresRef = doc(db, 'settings', 'closures');
      const prodSnap = await tx.get(prodRef);
      const closuresSnap = await tx.get(closuresRef);
      if (!prodSnap.exists() || !isSealedRegister(prodSnap.data())) {
        tx.update(reqRef, { ...decisionBase, status: 'obsolete', note: 'Ce registre n\'est plus scellé (déjà descellé).' });
        return { outcome: 'obsolete' as const };
      }
      const date = String(prodSnap.get('date') || req.targetId);
      if (closuresSnap.exists() && isDateInClosedMonth(date, closuresSnap.data())) {
        throw new Error('Le mois de ce registre est clôturé : rouvrez d\'abord le mois, puis approuvez la demande.');
      }
      const { payload, audit, auditRef: unsealAuditRef } = buildUnsealWrite({
        currentData: prodSnap.data(),
        date,
        siteId: String(prodSnap.get('siteId') || ''),
        actor,
        reason: req.reason,
        approvalRequestId: req.id,
        requestedByName: req.requestedByName || req.requestedBy,
      });
      tx.set(prodRef, payload);
      tx.update(reqRef, { ...decisionBase, status: 'approved' });
      // La trace du descellement : même identifiant que celui porté par le registre (exigé par les règles Firestore)
      tx.set(unsealAuditRef, audit);
      return { outcome: 'executed' as const };
    }

    throw new Error('Type de demande inconnu.');
  });
}

/** Refuse : seule la décision est écrite, l'élément visé n'est jamais touché. */
export async function rejectApprovalRequest(req: ApprovalRequest, actor: AuditActor, reason: string): Promise<void> {
  const motif = reason.trim();
  if (!motif) throw new Error('Le motif de refus est obligatoire.');
  const reqRef = doc(db, 'approval_requests', req.id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists()) throw new Error('Cette demande n\'existe plus.');
    if (snap.get('status') !== 'pending') throw new Error('Cette demande a déjà été traitée.');
    tx.update(reqRef, {
      status: 'rejected',
      rejectReason: motif,
      decidedBy: actor.email,
      decidedByUid: actor.uid,
      decidedByName: actor.name,
      decidedAt: serverIso(),
      decidedAtTs: serverTimestamp(),
    });
    tx.set(
      doc(collection(db, 'audit_logs')),
      buildAuditEntry(
        actor,
        'REFUS_DEMANDE',
        `Demande refusée : ${APPROVAL_TYPE_LABEL[req.type]} « ${req.targetLabel} » (demandée par ${req.requestedByName || req.requestedBy}). Motif du refus : ${motif}`,
        { targetId: req.targetId, approvalRequestId: req.id }
      )
    );
  });
}

/** Réouverture directe d'un mois clôturé (Direction / Superadmin), tracée dans le journal d'audit. */
export async function reopenMonthDirect(month: string, actor: AuditActor): Promise<void> {
  const closuresRef = doc(db, 'settings', 'closures');
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(closuresRef);
    const closure = snap.exists() ? snap.get(month) : undefined;
    if (!closure) throw new Error('Ce mois n\'est plus clôturé.');
    tx.update(closuresRef, { [month]: deleteField() });
    tx.set(
      doc(collection(db, 'audit_logs')),
      buildAuditEntry(
        actor,
        'REOUVERTURE_MOIS',
        `Réouverture du mois ${month} (clôturé à l'origine par ${closure.closedBy || '—'}).`,
        { month, originalClosedBy: closure.closedBy || '', originalClosedAt: closure.closedAt || '' }
      )
    );
  });
}
