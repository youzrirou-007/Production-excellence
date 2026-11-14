/**
 * Couche de données partagée (performance).
 *
 * Avant : chaque page ouvrait ses propres abonnements Firestore, souvent sur la collection ENTIÈRE
 * (production, daily_planning_sheets...). Chaque changement de page relisait et recalculait tout.
 * Maintenant :
 *  - UN SEUL abonnement par (collection, fenêtre de dates, site) pour toute l'application ;
 *  - une fenêtre étroite réutilise un abonnement plus large déjà actif (aucune lecture en plus) ;
 *  - après le départ de la dernière page, l'abonnement reste vivant KEEP_ALIVE_MS : revenir sur une page
 *    est instantané, sans relecture ;
 *  - la fenêtre porte sur le champ `date` (texte AAAA-MM-JJ), bornes incluses ;
 *  - compteur de lectures par collection (getReadStats) pour repérer les dérives.
 *
 * Les callbacks reçoivent des tableaux `{ id, ...data }` : même forme que ce que les pages construisaient
 * à partir de `snap.docs`, donc les calculs en aval ne changent pas.
 */
import { collection, onSnapshot, query, where, type QueryConstraint, type Unsubscribe } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, db } from './firebase';

export interface SharedWindow {
  /** Date de début incluse (AAAA-MM-JJ). Absent = pas de borne basse. */
  from?: string;
  /** Date de fin incluse (AAAA-MM-JJ). Absent = pas de borne haute. */
  to?: string;
  /** Restreint à un site (champ siteId), pour les collections qui en ont un. */
  siteId?: string;
}

type Doc = { id: string; [k: string]: any };
interface Listener {
  onDocs: (docs: Doc[]) => void;
  onError?: (err: Error) => void;
}

interface Entry {
  key: string;
  coll: string;
  win: SharedWindow;
  unsub: Unsubscribe | null;
  docs: Doc[];
  ready: boolean;
  error: Error | null;
  listeners: Set<Listener>;
  refs: number;
  /** Vrai après une réinitialisation (déconnexion) : l'entrée ne doit plus rien toucher. */
  dead: boolean;
  killTimer: ReturnType<typeof setTimeout> | null;
}

/** Durée pendant laquelle un abonnement orphelin reste actif (navigation aller-retour sans relecture). */
const KEEP_ALIVE_MS = 60_000;

const entries = new Map<string, Entry>();
const reads: Record<string, number> = {};

const keyOf = (coll: string, w: SharedWindow) => `${coll}|${w.from || ''}|${w.to || ''}|${w.siteId || ''}`;

function covers(outer: SharedWindow, inner: SharedWindow): boolean {
  // Un abonnement sans site couvre aussi une demande « pour un site » (filtrée côté client).
  if (outer.siteId && outer.siteId !== inner.siteId) return false;
  if (outer.from && (!inner.from || inner.from < outer.from)) return false;
  if (outer.to && (!inner.to || inner.to > outer.to)) return false;
  return true;
}

function inWindow(d: Doc, w: SharedWindow): boolean {
  if (w.siteId && d.siteId !== w.siteId) return false;
  if (!w.from && !w.to) return true;
  const day = typeof d.date === 'string' ? d.date.substring(0, 10) : '';
  if (!day) return false;
  if (w.from && day < w.from) return false;
  if (w.to && day > w.to) return false;
  return true;
}

// Point d'injection pour les tests : remplace l'ouverture réelle d'un abonnement Firestore.
let opener: ((entry: Entry, push: (docs: Doc[]) => void) => Unsubscribe) | null = null;

function open(entry: Entry) {
  if (opener) {
    entry.unsub = opener(entry, (docs) => {
      entry.docs = docs; entry.ready = true; entry.error = null;
      entry.listeners.forEach((l) => l.onDocs(entry.docs.slice()));
    });
    return;
  }
  const constraints: QueryConstraint[] = [];
  // siteId + plage de dates demanderait un index composite : dans ce cas le site est filtré côté client.
  if (entry.win.siteId && !entry.win.from && !entry.win.to) constraints.push(where('siteId', '==', entry.win.siteId));
  if (entry.win.from) constraints.push(where('date', '>=', entry.win.from));
  if (entry.win.to) constraints.push(where('date', '<=', entry.win.to));
  const ref = constraints.length ? query(collection(db, entry.coll), ...constraints) : collection(db, entry.coll);
  entry.unsub = onSnapshot(
    ref,
    (snap) => {
      // Lectures facturées : uniquement ce qui vient du serveur (pas du cache local).
      if (!snap.metadata.fromCache) reads[entry.coll] = (reads[entry.coll] || 0) + snap.docChanges().length;
      entry.docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as object) }));
      entry.ready = true;
      entry.error = null;
      entry.listeners.forEach((l) => l.onDocs(entry.docs.slice()));
    },
    (err) => {
      entry.error = err;
      entry.ready = true;
      entry.listeners.forEach((l) => l.onError?.(err));
    }
  );
}

function release(entry: Entry) {
  entry.refs -= 1;
  if (entry.refs > 0 || entry.dead) return;
  entry.killTimer = setTimeout(() => {
    if (entry.refs > 0 || entry.dead) return;
    entry.unsub?.();
    // Ne supprime que SA propre entrée (une entrée neuve de même clé peut exister après une reconnexion).
    if (entries.get(entry.key) === entry) entries.delete(entry.key);
  }, KEEP_ALIVE_MS);
}

/**
 * S'abonne à une collection (avec fenêtre de dates facultative). Renvoie la fonction de désabonnement.
 * `onDocs` est appelé à chaque changement (et tout de suite si les données sont déjà là).
 */
export function subscribeShared(
  coll: string,
  win: SharedWindow,
  onDocs: (docs: Doc[]) => void,
  onError?: (err: Error) => void
): () => void {
  // 1. Un abonnement vivant plus large (ou identique) ? On le réutilise et on filtre côté client.
  let host: Entry | null = null;
  for (const e of entries.values()) {
    if (e.coll !== coll || e.error) continue;
    if (covers(e.win, win) && (!host || e.docs.length < host.docs.length || e.key === keyOf(coll, win))) {
      host = e;
      if (e.key === keyOf(coll, win)) break;
    }
  }
  if (!host) {
    host = { key: keyOf(coll, win), coll, win, unsub: null, docs: [], ready: false, error: null, listeners: new Set(), refs: 0, dead: false, killTimer: null };
    entries.set(host.key, host);
    open(host);
  }

  const entry = host;
  if (entry.killTimer) { clearTimeout(entry.killTimer); entry.killTimer = null; }
  entry.refs += 1;

  const exact = entry.key === keyOf(coll, win);
  const needsFilter = !exact || !!win.siteId || !!win.from || !!win.to;
  const listener: Listener = {
    onDocs: needsFilter ? (docs) => onDocs(docs.filter((d) => inWindow(d, win))) : onDocs,
    onError,
  };
  entry.listeners.add(listener);
  if (entry.ready) {
    if (entry.error) onError?.(entry.error);
    else listener.onDocs(entry.docs.slice());
  }

  let done = false;
  return () => {
    if (done) return;
    done = true;
    entry.listeners.delete(listener);
    release(entry);
  };
}

/** Exposé pour les tests (scripts/shared-data-test.ts). */
export const __internals = {
  covers, inWindow, keyOf,
  setOpener: (fn: typeof opener) => { opener = fn; },
  entryCount: () => entries.size,
};

/** Lectures serveur cumulées depuis l'ouverture de l'application (par collection). */
export function getReadStats(): Record<string, number> {
  return { ...reads };
}

/** Nombre d'abonnements Firestore réellement ouverts (diagnostic). */
export function getOpenSubscriptions(): { key: string; refs: number; docs: number }[] {
  return Array.from(entries.values()).map((e) => ({ key: e.key, refs: e.refs, docs: e.docs.length }));
}

/**
 * À la déconnexion (ou changement de compte) on coupe TOUS les abonnements et on vide les données en mémoire :
 * rien ne doit survivre d'un compte à l'autre, même pendant la période de conservation de 60 secondes.
 */
let lastUid: string | null | undefined;
onAuthStateChanged(auth, (user) => {
  const uid = user ? user.uid : null;
  // Déconnexion ou changement de compte (pas la simple première connexion).
  if (lastUid && uid !== lastUid) {
    entries.forEach((e) => {
      e.dead = true;
      if (e.killTimer) clearTimeout(e.killTimer);
      e.unsub?.();
      e.listeners.clear();
    });
    entries.clear();
  }
  lastUid = uid;
});

// Diagnostic en console : window.__hmData.stats()
if (typeof window !== 'undefined') {
  (window as any).__hmData = { stats: getReadStats, subs: getOpenSubscriptions };
}
