/**
 * ANFO THÉORIQUE d'une ligne de forage : volées tirées × ANFO théorique de son type d'avancement, de sa section et de sa barre
 * (réglages de l'Administration, sinon valeurs par défaut). Règle unique : Espace DT (onglet Explosifs, PDF mensuel), Dossier RH.
 *  - `null` quand il n'y a pas de théorique (section, barre ou combinaison inconnue) : la ligne est exclue de la comparaison ;
 *  - une volée ratée sans volée comptée compte 1 volée (l'explosif a bien été chargé) ;
 *  - aucune volée enregistrée (et pas de volée ratée) : `null`, jamais un théorique de 0 kg.
 */
import { sectionOfMinageRow } from './explosifsDeviation';
import { advanceTypeOfRow, barOfRow, theoreticalExplosives } from './operationTypes';

export function theoreticalAnfoOfRow(r: any, chantiers: any[]): number | null {
  const row = r?.reel || r;
  if (!row) return null;
  const t = theoreticalExplosives(advanceTypeOfRow(r), sectionOfMinageRow(r, chantiers), barOfRow(r));
  if (!t) return null;
  const rounds = Number(row.realRounds || row.rounds || 0) || (row.volee_ratee === true ? 1 : 0);
  if (rounds <= 0) return null;
  return Math.round(rounds * t.anfoKg * 1e6) / 1e6;
}
