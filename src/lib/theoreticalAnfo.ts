/**
 * ANFO THÉORIQUE d'une ligne de forage : volées tirées × ANFO théorique de son type d'avancement, de sa section et de sa barre
 * (réglages de l'Administration, sinon valeurs par défaut). Règle unique : Espace DT (onglet Explosifs, PDF mensuel), Dossier RH.
 *  - `null` quand il n'y a pas de théorique (section, barre ou combinaison inconnue) : la ligne est exclue de la comparaison ;
 *  - une volée ratée sans volée comptée compte 1 volée SI de l'ANFO a été saisi (l'explosif a bien été chargé) ;
 *  - ma décision (Yahya) : une volée ratée SANS ANFO saisi (0 kg) ne compte pas au théorique : 0 kg (jamais `null`,
 *    sinon elle serait comptée parmi les volées « sans théorique »). Elle reste une volée ratée partout ailleurs ;
 *  - aucune volée enregistrée (et pas de volée ratée) : `null`, jamais un théorique de 0 kg.
 */
import { sectionOfMinageRow } from './explosifsDeviation';
import { advanceTypeOfRow, barOfRow, theoreticalExplosives } from './operationTypes';

/**
 * Volées d'une ligne qui comptent au THÉORIQUE (règle unique, aussi pour l'Analytique) : les volées tirées ; une volée
 * ratée avec de l'ANFO saisi compte 1 volée ; une volée ratée sans ANFO (0 kg) compte 0 (ma décision, Yahya).
 */
export function theoreticalRoundsOfRow(r: any): number {
  const row = r?.reel || r;
  if (!row) return 0;
  const counted = Number(row.realRounds || row.rounds || 0);
  if (counted > 0) return counted;
  return row.volee_ratee === true && Number(row.anfo) > 0 ? 1 : 0;
}

export function theoreticalAnfoOfRow(r: any, chantiers: any[]): number | null {
  const row = r?.reel || r;
  if (!row) return null;
  const t = theoreticalExplosives(advanceTypeOfRow(r), sectionOfMinageRow(r, chantiers), barOfRow(r));
  if (!t) return null;
  const rounds = theoreticalRoundsOfRow(r);
  if (rounds <= 0) return row.volee_ratee === true ? 0 : null;
  return Math.round(rounds * t.anfoKg * 1e6) / 1e6;
}
