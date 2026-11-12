import { normalizeBarType } from './yieldClassification';

/**
 * Métrage PRÉVU d'une ligne de minage de la planification.
 *
 * Le planning enregistre déjà le métrage de la ligne (`meterage` = avancée théorique de la barre utilisée,
 * réglée dans l'Administration : `advance_18m` = 1,7 m et `advance_24m` = 2,3 m par défaut).
 * Si ce champ manque ou vaut 0, on le recalcule avec le NOMBRE DE VOLÉES × l'avancée de LA BARRE de la ligne
 * (1,8 m ou 2,4 m) — jamais avec 1,7 m en dur pour toutes les barres.
 */
export interface AdvanceSettings {
  advance_18m?: number | null;
  advance_24m?: number | null;
}

export const DEFAULT_ADVANCE_18M = 1.7;
export const DEFAULT_ADVANCE_24M = 2.3;

export function plannedMeterageOf(row: any, settings?: AdvanceSettings | null): number {
  if (!row) return 0;
  const stored = Number(row.meterage);
  if (isFinite(stored) && stored > 0) return stored;

  const rounds = Number(row.plannedRounds);
  if (!isFinite(rounds) || rounds <= 0) return 0;

  const a18 = Number(settings?.advance_18m);
  const a24 = Number(settings?.advance_24m);
  const advance = normalizeBarType(row.barType) === '2.4m'
    ? (a24 > 0 ? a24 : DEFAULT_ADVANCE_24M)
    : (a18 > 0 ? a18 : DEFAULT_ADVANCE_18M);
  return rounds * advance;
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
