import { addDoc, collection, doc, serverTimestamp, writeBatch, type DocumentReference, type SetOptions } from 'firebase/firestore';
import { db } from './firebase';
import { serverIso } from './serverClock';

/**
 * Journal d'audit unique (collection `audit_logs`).
 *
 * Toutes les entrées ont la même forme (date, timestamp, user, post, action, details) : les écrans
 * qui lisent ce journal (Espace Direction, tiroir d'audit du Planning) trient sur `timestamp`, une
 * entrée sans `timestamp` y serait invisible. L'heure est celle du serveur, pas celle du PC.
 *
 * Garanties imposées par les règles Firestore (pas seulement par l'écran) :
 *  - `userUid` doit être le compte connecté : personne n'écrit une trace au nom d'un collègue ;
 *  - `serverTs` est posé par Google (serverTimestamp) : l'heure de la trace ne peut pas être falsifiée ;
 *  - une trace ne se modifie ni ne s'efface.
 */

export interface AuditActor {
  email: string;
  uid: string;
  name: string;
  role: string;
}

export const actorFromAuth = (user: any, profile: any): AuditActor => ({
  email: user?.email || '',
  uid: user?.uid || '',
  name: profile?.name || user?.displayName || user?.email || 'Utilisateur',
  role: profile?.role || '',
});

export const buildAuditEntry = (
  actor: AuditActor,
  action: string,
  details: string,
  extra: Record<string, any> = {}
) => {
  const iso = serverIso();
  return {
    date: iso.slice(0, 10),
    timestamp: iso,
    user: actor.email || actor.name || 'Utilisateur',
    userName: actor.name,
    userUid: actor.uid,
    userRole: actor.role,
    post: '—',
    action,
    details,
    ...extra,
    // Heure posée par le serveur Google au moment de l'écriture (exigée par les règles Firestore).
    serverTs: serverTimestamp(),
  };
};

/** Une écriture métier à enregistrer dans le même lot que sa trace. */
export type AuditedOp =
  | { type: 'set'; ref: DocumentReference; data: Record<string, any>; options?: SetOptions }
  | { type: 'update'; ref: DocumentReference; data: Record<string, any> }
  | { type: 'delete'; ref: DocumentReference };

/**
 * Enregistre l'action ET sa trace dans un seul lot Firestore : soit les deux sont écrites, soit aucune.
 * Une action ne peut donc plus exister sans sa trace. En cas d'échec, l'erreur remonte à l'écran
 * (rien n'a été modifié). Renvoie l'identifiant de la trace.
 */
export const commitWithAudit = async (
  ops: AuditedOp[],
  actor: AuditActor,
  action: string,
  details: string,
  extra: Record<string, any> = {}
): Promise<string> => {
  const batch = writeBatch(db);
  ops.forEach((op) => {
    if (op.type === 'set') {
      if (op.options) batch.set(op.ref, op.data, op.options);
      else batch.set(op.ref, op.data);
    } else if (op.type === 'update') batch.update(op.ref, op.data);
    else batch.delete(op.ref);
  });
  const auditRef = doc(collection(db, 'audit_logs'));
  batch.set(auditRef, buildAuditEntry(actor, action, details, extra));
  await batch.commit();
  return auditRef.id;
};

/**
 * Écrit une trace SEULE, pour un événement qui n'écrit rien d'autre dans la base (ex. sauvegarde téléchargée).
 * Toute action qui modifie la base passe par `commitWithAudit`, jamais par cette fonction.
 */
export const writeAudit = async (
  actor: AuditActor,
  action: string,
  details: string,
  extra: Record<string, any> = {}
): Promise<void> => {
  try {
    await addDoc(collection(db, 'audit_logs'), buildAuditEntry(actor, action, details, extra));
  } catch (err) {
    console.error('Écriture du journal d\'audit impossible :', err);
  }
};

/**
 * Trace OBLIGATOIRE écrite AVANT une opération trop grande pour un seul lot (purge, import : des milliers de documents).
 * Si la trace ne peut pas être écrite, l'erreur remonte et l'opération ne démarre pas : jamais d'opération sans trace.
 */
export const writeAuditOrThrow = async (
  actor: AuditActor,
  action: string,
  details: string,
  extra: Record<string, any> = {}
): Promise<string> => {
  const ref = await addDoc(collection(db, 'audit_logs'), buildAuditEntry(actor, action, details, extra));
  return ref.id;
};
