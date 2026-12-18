/**
 * Inter-poste de l'extraction (Bure N340) — décision de Yahya (18/12/2026).
 * Parfois l'équipe d'extraction continue pendant l'inter-poste : elle reste TOUJOURS 2 h de plus après son poste
 * (ex. poste 1 : remonte au jour à 16 h au lieu de 14 h). Le travail effectif passe de 6 h à 8 h.
 * Plancher physique : 8 min par wagon → 45 wagons au plus sur un poste, 60 avec l'inter-poste.
 */
export const BASE_EXTRACTION_MIN = 360;
export const INTERPOSTE_EXTRA_MIN = 120;
export const MIN_PER_WAGON = 8;

/** Minutes de travail effectif d'une ligne d'extraction (réel) : 360, ou 480 avec l'inter-poste. */
export function extractionMinutes(reel: any): number {
  return BASE_EXTRACTION_MIN + (reel?.interposte === true ? INTERPOSTE_EXTRA_MIN : 0);
}

/** Maximum physique de wagons d'une ligne : minutes ÷ 8 (45, ou 60 avec l'inter-poste). */
export function maxWagonsOf(reel: any): number {
  return Math.floor(extractionMinutes(reel) / MIN_PER_WAGON);
}

/** Maximum physique de wagons d'un poste (ses lignes d'extraction) : 60 si une ligne a fait l'inter-poste, sinon 45. */
export function posteMaxWagons(rows: any[]): number {
  return (rows || []).reduce((m: number, row: any) => Math.max(m, maxWagonsOf(row?.reel || row)), maxWagonsOf({}));
}
