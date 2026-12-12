/**
 * Thème Jour / Nuit — mémorisé par utilisateur (sur l'appareil).
 * - « hydrosmi-theme » : dernier choix sur cet appareil, lu AVANT l'affichage par index.html (pas d'éclair blanc).
 * - « hydrosmi-theme:<uid> » : choix propre à chaque utilisateur ; repris dès la connexion.
 * La classe « dark » est posée sur <html> ; les couleurs sont dans src/theme/night.css (+ couche générée).
 */
import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';
const GLOBAL_KEY = 'hydrosmi-theme';
const userKey = (uid: string) => `${GLOBAL_KEY}:${uid}`;
const EVENT = 'hydrosmi-theme-change';
const META_COLOR: Record<Theme, string> = { light: '#0f172a', dark: '#0b0e13' };

const read = (key: string): Theme | null => {
  try { const v = localStorage.getItem(key); return v === 'dark' || v === 'light' ? v : null; } catch { return null; }
};
const write = (key: string, t: Theme) => { try { localStorage.setItem(key, t); } catch { /* stockage indisponible : le choix vaut pour la session */ } };

export const currentTheme = (): Theme =>
  typeof document !== 'undefined' && document.documentElement.classList.contains('dark') ? 'dark' : 'light';

function apply(t: Theme, animate: boolean) {
  const root = document.documentElement;
  if (animate) {
    root.classList.add('theme-switching');
    window.setTimeout(() => root.classList.remove('theme-switching'), 400);
  }
  root.classList.toggle('dark', t === 'dark');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META_COLOR[t]);
  window.dispatchEvent(new CustomEvent(EVENT, { detail: t }));
}

/** Choix de l'utilisateur (bouton). */
export function setTheme(t: Theme, uid?: string | null) {
  write(GLOBAL_KEY, t);
  if (uid) write(userKey(uid), t);
  apply(t, true);
}

/** À la connexion : reprend le choix propre à cet utilisateur (s'il en a un). */
export function restoreUserTheme(uid?: string | null) {
  if (!uid) return;
  const t = read(userKey(uid));
  if (t && t !== currentTheme()) { write(GLOBAL_KEY, t); apply(t, false); }
}

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};
export const useTheme = (): Theme => useSyncExternalStore(subscribe, currentTheme, () => 'light');
