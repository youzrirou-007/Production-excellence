import { advanceOf, parseBar, toAdvanceSettingsMap } from './operationTypes';
import { isCreusementDivers } from './meterageGate';

/**
 * Métrage PRÉVU d'une ligne de minage de la planification.
 *
 * Le planning enregistre déjà le métrage de la ligne (`meterage` = volées × avancée de la barre utilisée).
 * Si ce champ manque ou vaut 0, on le recalcule avec le NOMBRE DE VOLÉES × l'avancée de LA BARRE de la ligne
 * (réglée par barre dans l'Administration : barre − 0,1 m par défaut). Barre inconnue → 0 (jamais devinée).
 * Un CREUSEMENT DIVERS n'a jamais de métrage prévu (payé au devis) : 0 — porte unique `meterageGate.ts`.
 */
export interface AdvanceSettings {
  advance_18m?: number | null;
  advance_24m?: number | null;
}

export const DEFAULT_ADVANCE_18M = 1.7;
export const DEFAULT_ADVANCE_24M = 2.3;

export function plannedMeterageOf(row: any, settings?: AdvanceSettings | null): number {
  if (!row) return 0;
  if (isCreusementDivers(row)) return 0;
  const stored = Number(row.meterage);
  if (isFinite(stored) && stored > 0) return stored;

  const rounds = Number(row.plannedRounds);
  if (!isFinite(rounds) || rounds <= 0) return 0;

  const bar = parseBar(row.barType);
  if (!bar) return 0;
  // Ancien réglage passé par l'appelant (advance_18m / advance_24m) prioritaire, sinon réglage vivant de l'Administration.
  const legacy = settings ? toAdvanceSettingsMap(null, settings) : {};
  const advance = legacy[bar] ?? advanceOf(bar);
  return Math.round(rounds * advance * 1e6) / 1e6;
}

/**
 * Identifiant de la fiche de planning qui prépare un jour de production :
 * le planning du jour D est enregistré sous la date D-1. Calcul en UTC pur (aucun décalage d'heure possible).
 */
export function planningIdForProductionDate(dateStr: string): string {
  const d = String(dateStr || '').substring(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return d;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  dt.setUTCDate(dt.getUTCDate() - 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/**
 * Date du registre de production préparé par une fiche de planning :
 * la fiche enregistrée sous la date D prépare le registre du jour D+1 (inverse de planningIdForProductionDate).
 */
export function productionDateForPlanningId(planningId: string): string {
  const d = String(planningId || '').substring(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return d;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  dt.setUTCDate(dt.getUTCDate() + 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}
