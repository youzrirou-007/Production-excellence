import { addDoc, collection } from 'firebase/firestore';
import { db } from './firebase';
import { serverIso } from './serverClock';

/**
 * Journal d'audit unique (collection `audit_logs`).
 *
 * Toutes les entrées ont la même forme (date, timestamp, user, post, action, details) : les écrans
 * qui lisent ce journal (Espace Direction, tiroir d'audit du Planning) trient sur `timestamp`, une
 * entrée sans `timestamp` y serait invisible. L'heure est celle du serveur, pas celle du PC.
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
  };
};

/** Écrit une entrée d'audit. Ne bloque jamais l'action métier si l'écriture du journal échoue. */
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
