/**
 * Délais opérationnels réglables (heure serveur).
 *
 * « Fenêtre libre terrain » : délai pendant lequel le Secrétaire / Responsable de chantier peut, SANS
 * validation de la Direction, supprimer lui-même une ancienne déclaration de tir raté OU désceller un
 * registre de production qu'il vient de sceller. Au-delà : passage par une demande à la Direction.
 *
 * Valeur par défaut 48 h, surchargée au démarrage par la config plateforme
 * (settings/platform.freeWindowHours) via setFreeWindowHours(). Les appelants lisent getFreeWindowMs()
 * au moment du calcul, donc une mise à jour s'applique partout au prochain rendu.
 */
export const FREE_WINDOW_HOURS_DEFAULT = 48;

let freeWindowMs = FREE_WINDOW_HOURS_DEFAULT * 60 * 60 * 1000;

/** Fenêtre libre terrain, en millisecondes (valeur active). */
export function getFreeWindowMs(): number {
  return freeWindowMs;
}

/** Fenêtre libre terrain, en heures (valeur active) — pour l'affichage et l'éditeur. */
export function getFreeWindowHours(): number {
  return freeWindowMs / (60 * 60 * 1000);
}

/** Surcharge la fenêtre libre terrain (en heures). Ignore toute valeur non numérique ou <= 0. */
export function setFreeWindowHours(hours?: number | null): void {
  const v = Number(hours);
  if (isFinite(v) && v > 0) freeWindowMs = v * 60 * 60 * 1000;
}
