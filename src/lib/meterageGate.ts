import { advanceTypeOfRow } from './operationTypes';

/**
 * PORTE UNIQUE DU MÉTRAGE — ma décision (Yahya).
 *
 * Le métrage ne compte que l'Avancement et les Cheminées (les bretelles sont des cheminées). Le Sondage T28
 * (boulonnage) est compté à part, avec son propre métrage, et n'est jamais concerné ici.
 *
 * Un CREUSEMENT DIVERS (DF = déglinguage, ex. 1163 DF ; niches…) est payé AU DEVIS, signé par le donneur d'ordre
 * en fin de mois : il n'a JAMAIS de mètres — ni réalisés, ni planifiés, ni « perdus » sur une volée ratée. C'est
 * pourtant un vrai travail : ses volées, ses volées ratées et ses explosifs restent dans les comptes de volées et
 * dans la consommation totale, mais jamais dans un ratio « par mètre » (m/volée, ANFO/m, Tovex/m, amorces/m).
 *
 * Tous les calculs passent par ce fichier (directement, ou via `rowReal` et `plannedMeterageOf` qui l'appliquent).
 * Le test `scripts/meterage-gate-test.ts`, lancé par `npm run lint`, refuse toute lecture de mètres qui la contourne.
 *
 * Le type est lu sur la ligne (réel, puis plan). Une ligne sans type ne peut être ni enregistrée en planification
 * ni scellée au registre (contrôles existants), et toutes les lignes de la base en portent un : il n'y a donc pas de
 * repli sur le chantier.
 */

/** La ligne de minage (registre, plan ou ligne de planning à plat) est-elle un creusement divers ? */
export function isCreusementDivers(row: any): boolean {
  if (!row) return false;
  return advanceTypeOfRow(row) === 'Creusement divers';
}

/**
 * Valeur BRUTE saisie dans la case « mètres » d'une ligne de registre (`realMeterage`, sinon `meterage`), sans filtre.
 * Réservée à l'affichage de la case elle-même et à l'outil de report des anciens mètres : jamais pour un total.
 */
export function rawRealMeters(row: any): number {
  const reel = row?.reel || row || {};
  return Number(reel.realMeterage !== undefined ? reel.realMeterage : (row?.realMeterage || row?.meterage || 0)) || 0;
}

/**
 * Mètres d'une ligne du registre EN COURS DE SAISIE (avant scellement) : la case « mètres » peut encore être vide,
 * on reprend alors le métrage théorique de la ligne, comme l'écran l'a toujours fait. 0 pour un creusement divers.
 */
export function liveRegisterMeters(row: any): number {
  if (!row || isCreusementDivers(row)) return 0;
  const reel = row?.reel || row || {};
  return Number(reel.realMeterage === undefined || reel.realMeterage === null ? reel.meterage : reel.realMeterage) || 0;
}

/** Mètres RÉALISÉS qui comptent : 0 pour un creusement divers et pour une volée ratée ; sinon la valeur saisie. */
export function countedRealMeters(row: any): number {
  if (!row) return 0;
  const reel = row?.reel || row || {};
  if (reel.volee_ratee === true) return 0;
  if (isCreusementDivers(row)) return 0;
  return rawRealMeters(row);
}

/**
 * Métrage ENREGISTRÉ d'une ligne de planning (`meterage`, tel que la fiche l'a calculé) qui compte : 0 pour un DF.
 * Pour un prévu avec recalcul (volées × avancée de la barre), utiliser `plannedMeterageOf`, qui applique aussi la porte.
 */
export function countedStoredMeterage(row: any): number {
  if (!row || isCreusementDivers(row)) return 0;
  return Number(row.meterage) || 0;
}

/**
 * La ligne entre-t-elle dans les ratios « par mètre » (m/volée, ANFO/m, Tovex/m, amorces/m) ?
 * Non pour un creusement divers : ses volées et ses explosifs n'ont aucun mètre en face.
 */
export function countsInMeterRatios(row: any): boolean {
  return !isCreusementDivers(row);
}
