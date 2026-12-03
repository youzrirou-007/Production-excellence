/**
 * Directives & Messages — données et écritures partagées (page Messages + fenêtre d'alerte du Layout).
 *
 * Modèle (Firestore) :
 *  - system_messages/{id}                : la directive (texte, ciblage, accusés `reads`, résumé du fil `threadMeta`,
 *                                          liste LÉGÈRE des pièces jointes `attachmentsMeta`, référence `ref`).
 *  - system_messages/{id}/attachments/{n}: le contenu d'une pièce jointe (base64), lu seulement à l'ouverture.
 *  - system_messages/{id}/thread/{post}  : les échanges, un fil par destinataire (`withKey`) avec l'expéditeur.
 *  - counters/directives_{année}         : compteur des références DIR-AAAA-NNNN.
 * Les anciennes directives (pièces jointes dans le document, réponse unique dans `reads`) restent lisibles.
 */
import {
  addDoc, collection, doc, getDocs, orderBy, query, runTransaction, updateDoc, where, setDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import { emailKeyOf } from './messageTargeting';
import { serverIso, serverNow, serverTodayStr } from './serverClock';

export type ReplyAct = 'recu' | 'applique' | 'bloque';
export const REPLY_ACTS: { key: ReplyAct; label: string; dot: string; cls: string; text: string }[] = [
  { key: 'recu', label: 'Bien reçu', dot: 'bg-sky-500', cls: 'bg-sky-50 text-sky-800 border-sky-200', text: 'Directive bien reçue.' },
  { key: 'applique', label: 'Appliqué sur le terrain', dot: 'bg-emerald-500', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200', text: 'Consigne transmise aux équipes et appliquée sur le chantier.' },
  { key: 'bloque', label: 'Bloqué, arbitrage requis', dot: 'bg-rose-500', cls: 'bg-rose-50 text-rose-800 border-rose-200', text: "Une contrainte empêche l'application ; demande d'arbitrage." },
];
export const replyActOf = (k?: string) => REPLY_ACTS.find(a => a.key === k);

export interface DirectiveContext {
  kind: 'chantier' | 'secteur' | 'registre';
  chantierId?: string;
  chantierName?: string;
  sector?: string;
  date?: string;
  poste?: 'poste1' | 'poste2' | 'poste3';
}
export const POSTE_LABELS: Record<string, string> = { poste1: 'Poste 1', poste2: 'Poste 2', poste3: 'Poste 3' };
export const contextLabel = (c?: DirectiveContext | null): string => {
  if (!c) return '';
  const d = c.date ? c.date.split('-').reverse().join('/') : '';
  if (c.kind === 'chantier') return [c.chantierName || c.chantierId, c.sector].filter(Boolean).join(' · ');
  if (c.kind === 'secteur') return [c.sector, c.poste ? POSTE_LABELS[c.poste] : ''].filter(Boolean).join(' · ');
  return ['Registre du ' + d, c.poste ? POSTE_LABELS[c.poste] : ''].filter(Boolean).join(' · ');
};

/** Ouvre la page liée au contexte (même navigation que le reste de la plateforme). */
export const openContext = (c?: DirectiveContext | null) => {
  if (!c) return;
  if (c.kind === 'registre' && c.date) {
    try { window.sessionStorage.setItem('goto-production-date', c.date); } catch { /* stockage indisponible */ }
    window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: 'production' } }));
  } else if (c.kind === 'chantier') {
    window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: 'chantiers' } }));
  } else {
    window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: 'analyse_terrain' } }));
  }
};

/** Validité : une consigne est « en vigueur » jusqu'à la fin du jour `validUntil` (heure serveur). */
export const todayServer = (): string => serverTodayStr();
export const isInForce = (msg: any, today = todayServer()): boolean => !!msg?.validUntil && msg.validUntil >= today && msg?.status !== 'closed';

// ---------------- Références DIR-AAAA-NNNN ----------------
export async function allocateDirectiveRef(): Promise<string | null> {
  const year = new Date(serverNow()).getUTCFullYear();
  const ref = doc(db, 'counters', `directives_${year}`);
  try {
    const n = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const next = (snap.exists() ? Number(snap.data().value) || 0 : 0) + 1;
      tx.set(ref, { value: next, updatedAt: serverIso() });
      return next;
    });
    return `DIR-${year}-${String(n).padStart(4, '0')}`;
  } catch {
    // Pas de numéro inventé : sans compteur, la directive part sans référence.
    return null;
  }
}

// ---------------- Pièces jointes ----------------
export interface AttachmentMeta { name: string; size: number; type: string }
export interface AttachmentFull extends AttachmentMeta { dataUrl: string }

export async function saveAttachments(messageId: string, files: AttachmentFull[]): Promise<number> {
  let saved = 0;
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    await setDoc(doc(db, 'system_messages', messageId, 'attachments', String(i)), { index: i, name: f.name, size: f.size, type: f.type, dataUrl: f.dataUrl });
    saved++;
  }
  return saved;
}

export async function loadAttachments(messageId: string): Promise<AttachmentFull[]> {
  const snap = await getDocs(query(collection(db, 'system_messages', messageId, 'attachments'), orderBy('index', 'asc')));
  return snap.docs.map(d => d.data() as AttachmentFull);
}

// ---------------- Fil d'échanges ----------------
export interface ThreadPost {
  id: string;
  withKey: string;          // le destinataire concerné par ce fil (clé e-mail)
  withEmail: string;
  parentSender: string;     // e-mail de l'expéditeur de la directive (règles d'accès)
  authorEmail: string;
  authorName: string;
  authorRole: string;
  text: string;
  act?: ReplyAct;
  createdAt: string;
}

/**
 * Fils visibles : tous (Direction, Superadmin), ceux de ses directives (expéditeur), ou le sien (destinataire).
 * Chaque requête porte le même filtre que les règles Firestore, sinon la lecture serait refusée.
 */
export async function loadThread(messageId: string, opts: { mode: 'all' | 'sender' | 'recipient'; myEmail: string }): Promise<ThreadPost[]> {
  const base = collection(db, 'system_messages', messageId, 'thread');
  const q = opts.mode === 'all' ? query(base)
    : opts.mode === 'sender' ? query(base, where('parentSender', '==', opts.myEmail.toLowerCase().trim()))
    : query(base, where('withKey', '==', emailKeyOf(opts.myEmail)));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }) as ThreadPost).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * Publie un message dans le fil d'un destinataire et met à jour :
 *  - le résumé du fil sur la directive (`threadMeta.<withKey>`) ;
 *  - pour le destinataire : son accusé (lu, acte, première réponse pour les anciennes vues).
 */
export async function postThreadReply(p: {
  message: any;
  withEmail: string;
  author: { email: string; name: string; role: string };
  text: string;
  act?: ReplyAct;
  isRecipient: boolean;
}): Promise<void> {
  const withKey = emailKeyOf(p.withEmail);
  const now = serverIso();
  await addDoc(collection(db, 'system_messages', p.message.id, 'thread'), {
    withKey,
    withEmail: p.withEmail.toLowerCase().trim(),
    parentSender: String(p.message.senderEmail || '').toLowerCase().trim(),
    authorEmail: p.author.email.toLowerCase().trim(),
    authorName: p.author.name,
    authorRole: p.author.role,
    text: p.text,
    ...(p.act ? { act: p.act } : {}),
    createdAt: now,
  });
  const prev = p.message.threadMeta?.[withKey];
  const upd: Record<string, any> = {
    [`threadMeta.${withKey}`]: { count: (Number(prev?.count) || 0) + 1, lastAt: now, lastBy: p.author.email.toLowerCase().trim() },
  };
  if (p.isRecipient) {
    const receipt = p.message.reads?.[withKey];
    if (!receipt?.readAt) {
      const created = toMillis(p.message.createdAt);
      upd[`reads.${withKey}.userEmail`] = p.author.email;
      upd[`reads.${withKey}.userName`] = p.author.name;
      upd[`reads.${withKey}.userRole`] = p.author.role;
      upd[`reads.${withKey}.readAt`] = now;
      upd[`reads.${withKey}.delaySeconds`] = created ? Math.max(0, Math.floor((serverNow() - created) / 1000)) : 0;
    }
    if (!receipt?.response) upd[`reads.${withKey}.response`] = p.text;
    upd[`reads.${withKey}.finalizedAt`] = now;
    if (p.act) upd[`reads.${withKey}.act`] = p.act;
  }
  await updateDoc(doc(db, 'system_messages', p.message.id), upd);
}

export const toMillis = (v: any): number => (v?.seconds ? v.seconds * 1000 : v ? new Date(v).getTime() || 0 : 0);

// ---------------- « Vu » des fils (par utilisateur, sur ce poste de travail) ----------------
const SEEN_KEY = (email: string) => `directive-thread-seen:${emailKeyOf(email)}`;
export const readSeen = (email: string): Record<string, string> => {
  try { return JSON.parse(window.localStorage.getItem(SEEN_KEY(email)) || '{}') || {}; } catch { return {}; }
};
export const markSeen = (email: string, messageId: string, at: string) => {
  try {
    const all = readSeen(email);
    all[messageId] = at;
    window.localStorage.setItem(SEEN_KEY(email), JSON.stringify(all));
  } catch { /* stockage indisponible */ }
};

/** Dernière activité d'un AUTRE que moi dans les fils que je peux voir. */
export const lastForeignActivity = (msg: any, myEmail: string, allThreads: boolean): string => {
  const me = myEmail.toLowerCase().trim();
  const myKey = emailKeyOf(myEmail);
  let last = '';
  Object.entries(msg?.threadMeta || {}).forEach(([k, v]: [string, any]) => {
    if (!allThreads && k !== myKey) return;
    if (v?.lastBy && v.lastBy !== me && v.lastAt > last) last = v.lastAt;
  });
  return last;
};
