// Formatage d'AFFICHAGE uniquement (aucune donnée stockée n'est modifiée).
// Évite les décimales parasites du type 13,432532632 kg (sommes de nombres décimaux, ratios, moyennes).

/** Arrondit à `max` décimales et supprime les zéros inutiles (13.4 → "13,4" ; 13 → "13"). Séparateur français. */
export const fmtNum = (v: unknown, max = 1): string => {
  const n = Number(v);
  if (!isFinite(n)) return '0';
  return n.toLocaleString('fr-FR', { maximumFractionDigits: max });
};

/**
 * Équivalent de `Number.toFixed` avec la VIRGULE décimale française (affichage uniquement) : 2.5 → « 2,50 » avec 2 décimales.
 * Garde le nombre de décimales demandé (contrairement à `fmtNum`) et ne groupe pas les milliers.
 */
export const toFixedFr = (v: unknown, digits = 1): string => {
  const n = Number(v);
  return (isFinite(n) ? n : 0).toFixed(digits).replace('.', ',');
};

/** ANFO, kg : 1 décimale max. */
export const fmtKg = (v: unknown): string => fmtNum(v, 1);

/** TOVEX, kg : 2 décimales max (cartouche = 0,1 kg). */
export const fmtTovexKg = (v: unknown): string => fmtNum(v, 2);

/** Formatter pour les <Tooltip> Recharts : arrondit toute valeur numérique à 2 décimales max, laisse le texte tel quel. */
export const chartTooltipFormatter = (value: any): any => (typeof value === 'number' ? fmtNum(value, 2) : value);

/** Graduations des axes Recharts avec la virgule française (12.5 → « 12,5 »). */
export const axisTickFr = (value: any): any => (typeof value === 'number' ? fmtNum(value, 1) : value);

/** Grillage (m²) : entier si rond (saisie neuve), 1 décimale sinon (anciennes lignes du fichier SMI, ex. 1,3 m²). */
export const fmtGrillage = (v: unknown): string => { const n = Number(v) || 0; return Number.isInteger(n) ? fmtNum(n, 0) : fmtNum(n, 1); };
