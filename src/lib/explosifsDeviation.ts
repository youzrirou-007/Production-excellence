/**
 * Écart entre l'ANFO réellement consommé et l'ANFO théorique du calcul technique (même règle pour toutes les pages).
 * Au-delà de ± TOLERANCE, l'écart n'est plus « normal » : en excès = surconsommation, en défaut = sous-consommation.
 */
/** Valeur par défaut de la tolérance (repli / réinitialisation). */
export const EXPLOSIFS_ECART_TOLERANCE_DEFAULT = 20;

/**
 * Tolérance ACTIVE en % (liaison vivante). Par défaut 20 % ; le Superadmin peut la surcharger depuis
 * Administration → Paramètres (settings/platform.explosifsTolerancePct), appliquée au démarrage via
 * setExplosifsTolerancePct(). Les pages qui l'importent lisent la valeur à jour (liaison vivante ESM).
 */
export let EXPLOSIFS_ECART_TOLERANCE_PCT = 20;

/** Surcharge la tolérance active. Ignore toute valeur non numérique ou <= 0 (on garde alors le défaut courant). */
export function setExplosifsTolerancePct(pct?: number | null): void {
  const v = Number(pct);
  if (isFinite(v) && v > 0) EXPLOSIFS_ECART_TOLERANCE_PCT = v;
}

export type ExplosifsEcartState = 'inconnu' | 'normal' | 'sur' | 'sous';

/** `ecartPct` = (réel − théorique) / théorique × 100 ; `null` quand le théorique n'est pas calculable. */
export function explosifsEcartState(ecartPct: number | null | undefined): ExplosifsEcartState {
  if (ecartPct === null || ecartPct === undefined || !isFinite(ecartPct)) return 'inconnu';
  if (ecartPct > EXPLOSIFS_ECART_TOLERANCE_PCT) return 'sur';
  if (ecartPct < -EXPLOSIFS_ECART_TOLERANCE_PCT) return 'sous';
  return 'normal';
}

export const EXPLOSIFS_ECART_LABEL: Record<ExplosifsEcartState, string> = {
  inconnu: 'THÉORIQUE INDISPONIBLE',
  normal: 'NORMAL',
  sur: 'SURCONSOMMATION',
  sous: 'SOUS-CONSOMMATION',
};

/**
 * Gabarit d'une ligne de minage pour le calcul technique : la section saisie sur la ligne (9 ou 12 m²) prime ;
 * à défaut, celle du chantier ('9m2', '12m2', '9m2_intl', '12m2_intl'). `null` quand elle est inconnue — on ne devine JAMAIS
 * un gabarit (la ligne est alors exclue de la comparaison avec le théorique).
 */
export function gabaritOfMinageRow(rec: any, chantiers: any[]): string | null {
  const row = rec?.reel || rec || {};
  const size = Number(row.gallerySize ?? rec?.plan?.gallerySize);
  if (size === 9) return '9m2';
  if (size === 12) return '12m2';
  const cId = row.chantierId || rec?.plan?.chantierId;
  const gt = String((cId && (chantiers || []).find((c: any) => c.id === cId)?.galleryType) || '');
  return gt.startsWith('9m2') || gt.startsWith('12m2') ? gt : null;
}
