/* Déplacé tel quel depuis src/pages/Planning.tsx (découpage, étape 1) : aucun changement de logique. */
import { advanceOf, parseBar, parseSection, theoreticalExplosives, type AdvanceType, type BarType, type SectionM2 } from '../../../lib/operationTypes';

/**
 * Explosifs et trous PRÉVUS d'une ligne : théorique de l'Administration (type × section × barre) × volées.
 * Pas de théorique pour la combinaison (ou type / section / barre non saisis) → valeurs `null` : cellules vides,
 * jamais de zéro inventé.
 */
export const computeExplosives = (
  advanceType: AdvanceType | '' | undefined,
  gallerySize: SectionM2 | null | undefined,
  plannedRounds: number,
  barType: BarType | undefined,
) => {
  const t = advanceType && gallerySize !== null && gallerySize !== undefined && barType ? theoreticalExplosives(advanceType, gallerySize, barType) : null;
  const rounds = plannedRounds || 0;
  if (!t) return { anfo: null as number | null, tovex: null as number | null, amorces: null as number | null, plannedHoles: null as number | null };
  return {
    anfo: Math.round(t.anfoKg * rounds * 100) / 100,
    tovex: Math.round(t.tovexKg * rounds * 100) / 100,
    amorces: Math.round(t.amorces * rounds),
    plannedHoles: t.trous * rounds,
  };
};

/** Métrage prévu d'une ligne : volées × avancée de SA barre (réglage de l'Administration). Barre inconnue → 0. */
export const meterageOfPlanRow = (barType: BarType | undefined, rounds: number | undefined): number =>
  barType ? Math.round(advanceOf(barType) * (Number(rounds) || 1) * 1000) / 1000 : 0;

export const isMinageRowActive = (row: any): boolean => {
  const hasTeam = !!(row.minerMatricule?.trim() || row.assistantMatricule?.trim());
  return !!(row.chantierId && hasTeam);
};

export const recalculateExplosivesIfNeeded = (row: any, _platformSettings?: any) => {
  if (row.isBoulonnage) {
    return {
      ...row,
      plannedHoles: 0,
      realHoles: 0,
      anfo: 0,
      tovex: 0,
      amorces: 0,
      meterage: 0,
    };
  }
  if (!isMinageRowActive(row)) {
    return {
      ...row,
      plannedHoles: 0,
      realHoles: 0,
      anfo: 0,
      tovex: 0,
      amorces: 0,
    };
  } else {
    if (!row.explosivesManualOverride) {
      const computed = computeExplosives(row.advanceType, parseSection(row.gallerySize), row.plannedRounds || 1, parseBar(row.barType) || undefined);
      return {
        ...row,
        plannedHoles: computed.plannedHoles,
        realHoles: computed.plannedHoles,
        anfo: computed.anfo,
        tovex: computed.tovex,
        amorces: computed.amorces,
      };
    }
  }
  return row;
};
