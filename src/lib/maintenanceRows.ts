/**
 * Lignes de maintenance du registre (feuille « Brigade Tech »).
 *
 * La maintenance elle-même est suivie sur une autre plateforme : ici on ne garde que
 * les HEURES RÉELLES et les AFFECTATIONS de la brigade technique (qui, sur quel engin, combien d'heures).
 * Le tableau du registre contient quelques lignes vides par poste : une ligne n'existe
 * pour les analyses que si un agent, un engin, des heures ou un descriptif a été saisi.
 */

const filled = (v: unknown): boolean => (typeof v === 'string' ? v.trim() !== '' : !!v);

/** Valeurs « réelles » d'une ligne (les registres stockent { plan, reel } ou une ligne à plat). */
export const maintenanceReelOf = (row: any): any => (row && row.reel) || row || {};

export const isMaintenanceRowFilled = (row: any): boolean => {
  const r = maintenanceReelOf(row);
  return (
    filled(r.agentMatricule) ||
    filled(r.mechanicMatricule) ||
    filled(r.agentName) ||
    filled(r.engineId) ||
    filled(r.engineCode) ||
    filled(r.workDescription) ||
    (Number(r.hoursSpent) || 0) > 0
  );
};

/** Heures réelles d'une ligne (0 si absentes ou invalides). */
export const maintenanceHoursOf = (row: any): number => {
  const h = Number(maintenanceReelOf(row).hoursSpent);
  return Number.isFinite(h) && h > 0 ? h : 0;
};
