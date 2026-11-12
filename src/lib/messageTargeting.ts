// Règle UNIQUE de ciblage des directives (utilisée par la page Messages ET par le popup d'alerte du Layout).
// Évite que les deux écrans ne soient pas d'accord sur « qui est destinataire de quoi ».

export const normEmail = (e?: string | null): string => (e || '').toLowerCase().trim();

/** Clé d'accusé de lecture : e-mail normalisé, points remplacés par « _ » (clé de champ Firestore). */
export const emailKeyOf = (e?: string | null): string => normEmail(e).replace(/\./g, '_');

export const isMessageSender = (msg: any, email?: string | null): boolean =>
  !!msg?.senderEmail && !!email && normEmail(msg.senderEmail) === normEmail(email);

/**
 * L'utilisateur est-il un DESTINATAIRE de la directive ?
 * - destinataire précis (targetUserEmail) → uniquement cette personne ;
 * - sinon → rôle ciblé identique au rôle de l'utilisateur, ou « all » ;
 * - l'expéditeur n'est jamais destinataire de sa propre directive.
 * (Les admin / direction voient toutes les directives pour le suivi, mais ne sont destinataires que si elles les visent.)
 */
// Anciennes directives : le rôle « direction_technique » n'existe plus (= « direction »).
const roleOf = (r?: string | null): string => (r === 'direction_technique' ? 'direction' : (r || ''));

export const isAddressee = (msg: any, email?: string | null, role?: string | null): boolean => {
  if (!msg || !email) return false;
  if (isMessageSender(msg, email)) return false;
  if (msg.targetUserEmail) return normEmail(msg.targetUserEmail) === normEmail(email);
  return msg.targetRole === 'all' || (!!role && roleOf(msg.targetRole) === role);
};

export interface ExpectedRecipient { email: string; name: string; role: string }

/** Destinataires attendus d'une directive, d'après les comptes enregistrés (hors comptes en attente et hors expéditeur). */
export const getExpectedRecipients = (msg: any, users: any[]): ExpectedRecipient[] => {
  const nameOf = (u: any) => (u.name || `${u.prenom || ''} ${u.nom || ''}`.trim() || u.email || 'Utilisateur');
  const real = (users || []).filter(u => u?.email && u.role && u.role !== 'pending' && !isMessageSender(msg, u.email));
  if (msg?.targetUserEmail) {
    const u = real.find(x => normEmail(x.email) === normEmail(msg.targetUserEmail));
    return [{ email: msg.targetUserEmail, name: u ? nameOf(u) : msg.targetUserEmail, role: u?.role || '' }];
  }
  return real
    .filter(u => msg?.targetRole === 'all' || u.role === roleOf(msg?.targetRole))
    .map(u => ({ email: u.email, name: nameOf(u), role: u.role }));
};
