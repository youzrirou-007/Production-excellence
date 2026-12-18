import { collection, doc, type DocumentReference } from 'firebase/firestore';
import { db } from './firebase';
import { serverIso } from './serverClock';
import { buildAuditEntry, type AuditActor } from './auditTrail';
import { monthKeyForDate, type ClosuresMap } from './closurePeriods';
import { getFreeWindowMs } from './operationalDelays';
import { cleanForStore } from './changeTrace';

/**
 * Scellement / descellement d'un registre de production.
 *
 * RÈGLE (validée) : le terrain (Secrétaire, Responsable de chantier) désceller LUI-MÊME un registre pendant les 48 h qui
 * suivent son PREMIER scellement ; passé ce délai, il demande à la Direction (demande « unseal_register » approuvée
 * depuis la cloche). Direction et Superadmin désceller à tout moment. Dans tous les cas : motif obligatoire, tracé
 * dans le journal d'audit avec l'ancien état.
 *
 * Le délai se compte sur l'HEURE SERVEUR : le premier scellement écrit un document `production_seals/{registre}` qui ne
 * change plus jamais (règles Firestore : création seule). Les règles Firestore appliquent la même fenêtre — le bouton
 * n'est pas la seule protection.
 */

// Fenêtre libre de descellement : désormais réglable (48 h par défaut), lue dans src/lib/operationalDelays.ts
// via getFreeWindowMs(). Même valeur que la suppression libre d'un tir raté et que les règles Firestore.

/** Motif minimal (caractères) pour un descellement ou une demande. */
export const UNSEAL_REASON_MIN = 5;

/** Document « premier scellement » d'un registre (même identifiant que le registre `production`). */
export const sealDocRef = (prodDocId: string) => doc(db, 'production_seals', prodDocId);

/** Millisecondes du premier scellement (heure serveur) lues dans le document `production_seals`, sinon null. */
export function firstSealedMsOf(sealData: any): number | null {
  const t = sealData?.firstSealedAtTs;
  if (t && typeof t.toMillis === 'function') return t.toMillis();
  return null;
}

/** Fin de la fenêtre de descellement libre, ou null si le premier scellement est inconnu (ancien registre). */
export function unsealWindowEndsAt(firstSealedMs: number | null): number | null {
  return firstSealedMs === null ? null : firstSealedMs + getFreeWindowMs();
}

/** Vrai tant que le terrain peut désceller lui-même (heure serveur `nowMs`). */
export function isUnsealWindowOpen(firstSealedMs: number | null, nowMs: number): boolean {
  const end = unsealWindowEndsAt(firstSealedMs);
  return end !== null && nowMs < end;
}

/**
 * Règle B : le mois d'une date n'est pas forcément son mois calendaire (clôture de septembre le 26/09 → le 28/09 appartient
 * à octobre). Un registre est verrouillé seulement si le mois auquel il APPARTIENT est clôturé.
 */
export function isDateInClosedMonth(date: string, closures: ClosuresMap | Record<string, any> | null | undefined): boolean {
  const map = (closures || {}) as ClosuresMap;
  return !!map[monthKeyForDate(date, map)];
}

/**
 * Prépare l'écriture d'un descellement : le registre repasse en « brouillon » (document et chaque poste) et le journal
 * d'audit garde le motif et l'ancien état. L'appelant écrit les deux objets dans SA transaction.
 */
export function buildUnsealWrite(args: {
  currentData: any;
  date: string;
  siteId: string;
  actor: AuditActor;
  reason: string;
  /** Identifiant de la demande approuvée, quand le descellement exécute une approbation de la Direction. */
  approvalRequestId?: string;
  requestedByName?: string;
}): { payload: any; audit: ReturnType<typeof buildAuditEntry>; auditRef: DocumentReference } {
  const { currentData, date, siteId, actor, reason, approvalRequestId, requestedByName } = args;
  const motif = reason.trim();

  const postes: Record<string, any> = {};
  Object.keys(currentData?.postes || {}).forEach((k) => {
    postes[k] = currentData.postes[k] ? { ...currentData.postes[k], status: 'brouillon' } : currentData.postes[k];
  });

  const nowIso = serverIso();
  // Trace du descellement : son identifiant est porté par le registre (`lastAuditId`). Les règles Firestore refusent
  // tout changement d'un registre scellé si cette trace n'est pas créée dans le même lot.
  const auditRef = doc(collection(db, 'audit_logs'));
  const payload = {
    ...currentData,
    siteId: currentData?.siteId || siteId,
    status: 'brouillon',
    postes,
    timestamp: nowIso,
    unsealedAt: nowIso,
    unsealedBy: actor.email || actor.name,
    unsealedByName: actor.name,
    unsealReason: motif,
    // Constat 3 : on garde la date du PREMIER scellement (relance 48 h). Ancien registre sans cette date : son
    // horodatage de scellement, lu AVANT que le descellement ne l'écrase.
    firstSealedAt: currentData?.firstSealedAt || currentData?.timestamp || nowIso,
    lastAuditId: auditRef.id,
  };

  const how = approvalRequestId
    ? ` sur approbation de la Direction (demande de ${requestedByName || 'un utilisateur'})`
    : '';
  const audit = buildAuditEntry(
    actor,
    'DESCELLAGE',
    `Registre du ${date.split('-').reverse().join('/')} descellé par ${actor.name}${how}. Motif : ${motif}`,
    {
      targetDate: date,
      reason: motif,
      previousOperator: currentData?.operator || '',
      previousSealedAt: currentData?.timestamp || '',
      // Copie du registre TEL QU'IL ÉTAIT SCELLÉ : au rescellement, la plateforme la compare au nouveau registre et trace
      // chaque différence (avant → après). Le journal ne se modifie ni ne s'efface : la copie fait foi.
      sealedPostes: cleanForStore(currentData?.postes || {}),
      ...(approvalRequestId ? { approvalRequestId } : {}),
    }
  );

  return { payload, audit, auditRef };
}
