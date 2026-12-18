/**
 * Lignes de travaux annexes du Registre (`postes[p].boulonnage[]`, `{ plan, reel }`).
 *  - Boulonnage et Soutènement : FAIT dès qu'au moins un boulon est posé ou du grillage installé, sinon NON FAIT
 *    (écrit au scellement ; règle vérifiée sur les 260 lignes du fichier SMI, dont 2 soutènements faits en grillage seul) ;
 *  - Sondage T28 : mètres réalisés, fin de sondage, sondage raté (0 m) ; pas de case Fait ;
 *  - autres types : case « Fait / Non fait » à cocher avant de sceller.
 * Un travail NON FAIT (ou un sondage raté) ouvre une explication (nonRealisation.detectAnnexGapsForDoc).
 */
import { ANNEX_TYPES, readAnnexType } from './operationTypes';

const typeOf = (reel: any, plan?: any): string =>
  readAnnexType({ type: reel?.type || plan?.type }, [...ANNEX_TYPES, String(reel?.type || plan?.type || '')]);

/** Type dont l'état se déduit des boulons posés et du grillage installé. */
export const isBoltAnnex = (type: string): boolean => type === 'Boulonnage' || type === 'Soutènement';

/** Type qui demande une case « Fait / Non fait ». */
export const needsDoneChoice = (type: string): boolean => !isBoltAnnex(type) && type !== 'Sondage T28';

/** Ligne prête à sceller : `done` écrit pour le boulonnage, ancien type « Soutenement » corrigé. */
export function finalizeAnnexRowAtSeal<R extends { plan?: any; reel?: any }>(row: R): R {
  const reel = { ...(row.reel || {}) };
  const type = typeOf(reel, row.plan);
  reel.type = type;
  if (isBoltAnnex(type)) {
    reel.done = (Number(reel.realBolts) || 0) > 0 || (Number(reel.grillageQuantity) || 0) > 0;
  }
  if (type === 'Sondage T28') {
    delete reel.done;
    if (reel.volee_ratee === true) reel.realMeters = 0;
  }
  return { ...row, reel };
}

/** Lignes remplies (chantier choisi) sans choix « Fait / Non fait » : le scellement est refusé. */
export function annexRowsMissingDone(rows: any[]): number[] {
  const out: number[] = [];
  (rows || []).forEach((row, i) => {
    const reel = row?.reel || {};
    // Ligne vidée (prévue, réel sans chantier) : vider = travail non fait → aucun blocage (décision de Yahya)
    if (row?.plan?.chantierId && !reel.chantierId) return;
    if (!reel.chantierId) return;
    if (needsDoneChoice(typeOf(reel, row?.plan)) && typeof reel.done !== 'boolean') out.push(i);
  });
  return out;
}

/** Lignes de sondage remplies sans sondage choisi. */
export function sondageRowsWithoutSondage(rows: any[]): number[] {
  const out: number[] = [];
  (rows || []).forEach((row, i) => {
    const reel = row?.reel || {};
    // Un sondage T28 prévu puis vidé ne redemande pas « choisissez le sondage » (décision de Yahya)
    if (row?.plan?.chantierId && !reel.chantierId) return;
    if (!reel.chantierId) return;
    if (typeOf(reel, row?.plan) === 'Sondage T28' && !reel.sondageId) out.push(i);
  });
  return out;
}
