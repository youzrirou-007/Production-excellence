import { doc, setDoc, getDocFromServer, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';

/**
 * Heure exacte du serveur Firestore.
 *
 * L'horloge de l'ordinateur de l'utilisateur ne doit jamais décider d'un verrouillage (24 h après
 * validation, fenêtre de déverrouillage de 24 h, etc.) : un PC mal réglé — ou volontairement
 * modifié — fausserait le résultat. On mesure donc une fois (puis toutes les 10 min) l'écart entre
 * l'horloge locale et l'heure serveur, et toute l'application utilise serverNow() / serverIso().
 */

let offsetMs = 0;
let lastSyncAt = 0;
let inflight: Promise<void> | null = null;

/** Heure serveur actuelle en millisecondes (estimée : horloge locale + écart mesuré). */
export const serverNow = (): number => Date.now() + offsetMs;

/** Heure serveur actuelle au format ISO. */
export const serverIso = (): string => new Date(serverNow()).toISOString();

/**
 * Date du jour « AAAA-MM-JJ » selon l'heure serveur, dans le fuseau de l'appareil.
 * À utiliser à la place de `new Date().toISOString().substring(0, 10)`, qui donne la date UTC :
 * entre minuit et 1 h (heure du Maroc) elle indique encore la veille.
 */
export const serverTodayStr = (): string => {
  const d = new Date(serverNow());
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/**
 * Jour MINIER en cours « AAAA-MM-JJ » : la journée va de 07h00 à 07h00. Entre 00h et 07h, on est encore dans
 * la journée commencée la veille (le poste 3 n'est pas fini, son registre n'est pas scellé).
 */
export const serverMiningDayStr = (): string => {
  const d = new Date(serverNow());
  if (d.getHours() < 7) d.setDate(d.getDate() - 1);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** true quand l'écart avec le serveur a été mesuré au moins une fois. */
export const isServerClockSynced = (): boolean => lastSyncAt > 0;

export async function syncServerClock(uid: string): Promise<void> {
  if (!uid) return;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const ref = doc(db, 'server_clock', uid);
      const t0 = Date.now();
      await setDoc(ref, { t: serverTimestamp() });
      const t1 = Date.now();
      const snap = await getDocFromServer(ref);
      const ts = snap.get('t');
      if (ts && typeof ts.toMillis === 'function') {
        // L'horodatage serveur est posé pendant l'écriture : on le compare au milieu de l'aller-retour.
        offsetMs = ts.toMillis() - Math.round((t0 + t1) / 2);
        lastSyncAt = Date.now();
      }
    } catch (err) {
      console.warn('Synchronisation horloge serveur impossible (heure locale utilisée en attendant):', err);
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Lance la synchronisation et la répète toutes les 10 minutes. Retourne la fonction d'arrêt. */
export function startServerClockSync(uid: string): () => void {
  syncServerClock(uid);
  const timer = setInterval(() => { syncServerClock(uid); }, 10 * 60 * 1000);
  return () => clearInterval(timer);
}
