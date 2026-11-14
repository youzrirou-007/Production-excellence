import { normalizeBarType, countsInYieldAverage } from './yieldClassification';
import { plannedMeterageOf, planningIdForProductionDate, AdvanceSettings } from './plannedMeterage';

/**
 * Reusable Calculation Functions for HR Files (Miner, Driver, Chief, Assistant Miner)
 * Ready for future individual profile dashboard modules.
 */

export interface MinerProfileStats {
  matricule: string;
  totalMeters: number;
  totalRounds: number;
  meters18: number; // mètres réalisés en barre 1.8m
  rounds18: number; // volées en barre 1.8m
  meters24: number; // mètres réalisés en barre 2.4m
  rounds24: number; // volées en barre 2.4m
  totalAnfo: number;
  totalTovex: number;
  totalExplosives: number;
  specificExplosiveConsumption: number; // kg/meter
}

export interface DriverProfileStats {
  matricule: string;
  totalVolume: number;
  totalGodets: number;
  avgVolumePerGodet: number;
}

export interface ChiefProfileStats {
  matricule: string;
  shiftsLed: number;
  totalMetersUnderManagement: number;
  totalVolumeUnderManagement: number;
  /** Métrage prévu (planning de la veille) sur les mêmes postes / secteurs dirigés. */
  totalPlannedMetersUnderManagement: number;
  /**
   * Taux de réalisation du métrage prévu sous sa direction, en % (réel ÷ prévu × 100).
   * `null` quand aucun métrage n'était planifié : aucune note n'est inventée.
   */
  metersAchievementRate: number | null;
}

export interface AssistantMinerProfileStats {
  matricule: string;
  roundsAssisted: number;
  totalMetersAssisted: number;
}

/** Matricule comparable : sans espaces, en majuscules. */
const norm = (v: unknown): string => (typeof v === 'string' ? v.trim().toUpperCase() : '');

/**
 * Calculates Miner metrics from production records
 */
export function calculateMinerStats(matricule: string, productionDocs: any[]): MinerProfileStats {
  const target = norm(matricule);
  let totalMeters = 0;
  let totalRounds = 0;
  let meters18 = 0;
  let rounds18 = 0;
  let meters24 = 0;
  let rounds24 = 0;
  let totalAnfo = 0;
  let totalTovex = 0;

  if (target) {
    productionDocs.forEach(pDoc => {
      ['poste1', 'poste2', 'poste3'].forEach(pKey => {
        (pDoc.postes?.[pKey]?.minage || []).forEach((row: any) => {
          const r = row.reel || row;
          if (norm(r.minerMatricule) === target) {
            totalMeters += Number(r.realMeterage || 0);
            totalRounds += Number(r.realRounds || 0);
            // Cumul par barre : 1.8m et 2.4m ne sont jamais mélangées dans une moyenne ; seules les volées réalisées comptent
            const vMet = Number(r.realMeterage || 0);
            const vRounds = Number(r.realRounds || 0);
            if (countsInYieldAverage(vMet, vRounds, r.volee_ratee)) {
              if (normalizeBarType(r.barType || row.plan?.barType) === '2.4m') {
                meters24 += vMet;
                rounds24 += vRounds;
              } else {
                meters18 += vMet;
                rounds18 += vRounds;
              }
            }
            totalAnfo += Number(r.anfo || 0);
            totalTovex += Number(r.tovex || 0);
          }
        });
      });
    });
  }

  const totalExplosives = totalAnfo + totalTovex;
  const specificExplosiveConsumption = totalMeters > 0 ? totalExplosives / totalMeters : 0;

  return {
    matricule,
    totalMeters,
    totalRounds,
    meters18,
    rounds18,
    meters24,
    rounds24,
    totalAnfo,
    totalTovex,
    totalExplosives,
    specificExplosiveConsumption
  };
}

/**
 * Calculates Driver/Operator LHD metrics from production records
 */
export function calculateDriverStats(matricule: string, productionDocs: any[]): DriverProfileStats {
  const target = norm(matricule);
  let totalVolume = 0;
  let totalGodets = 0;

  if (target) {
    productionDocs.forEach(pDoc => {
      ['poste1', 'poste2', 'poste3'].forEach(pKey => {
        (pDoc.postes?.[pKey]?.deblayage || []).forEach((row: any) => {
          const r = row.reel || row;
          if (norm(r.driverMatricule) === target) {
            totalVolume += Number(r.volumeEstimated || 0);
            totalGodets += Number(r.godets || 0);
          }
        });
      });
    });
  }

  const avgVolumePerGodet = totalGodets > 0 ? totalVolume / totalGodets : 0;

  return {
    matricule,
    totalVolume,
    totalGodets,
    avgVolumePerGodet
  };
}

/**
 * Calculates Chef de Poste metrics from production and planning records.
 * Le taux de réalisation compare le métrage réel au métrage PLANIFIÉ la veille (fiche de planning du jour D
 * enregistrée sous D-1) sur exactement les mêmes postes et secteurs dirigés.
 */
export function calculateChiefStats(
  matricule: string,
  productionDocs: any[],
  planningSheets: any[],
  advances?: AdvanceSettings | null
): ChiefProfileStats {
  const target = norm(matricule);
  let shiftsLed = 0;
  let totalMetersUnderManagement = 0;
  let totalVolumeUnderManagement = 0;
  let totalPlannedMetersUnderManagement = 0;

  const planById = new Map<string, any>();
  (planningSheets || []).forEach(s => { if (s?.id) planById.set(s.id, s); });

  if (target) {
    productionDocs.forEach(pDoc => {
      const planSheet = planById.get(planningIdForProductionDate(pDoc.date || pDoc.id));

      ['poste1', 'poste2', 'poste3'].forEach(pKey => {
        const realPost = pDoc.postes?.[pKey] || {};

        // Match chief on post level (chiefMatricule or secondChiefMatricule)
        const isPostChief = norm(realPost.chiefMatricule) === target ||
                            norm(realPost.secondChiefMatricule) === target;

        // Or match on sector chiefs
        const ledSectors = new Set<string>();
        if (realPost.sectorChefs) {
          Object.entries(realPost.sectorChefs).forEach(([secName, secChef]: [string, any]) => {
            if (norm(secChef?.chiefMatricule) === target ||
                norm(secChef?.secondChiefMatricule) === target) {
              ledSectors.add(secName.toUpperCase());
            }
          });
        }

        const isSectorChief = ledSectors.size > 0;

        if (isPostChief || isSectorChief) {
          shiftsLed++;

          (realPost.minage || []).forEach((row: any) => {
            const r = row.reel || row;
            const rSector = (r.sector || '').toUpperCase();
            if (isPostChief || ledSectors.has(rSector)) {
              totalMetersUnderManagement += Number(r.realMeterage || 0);
            }
          });

          (realPost.deblayage || []).forEach((row: any) => {
            const r = row.reel || row;
            const rSector = (r.sector || '').toUpperCase();
            if (isPostChief || ledSectors.has(rSector)) {
              totalVolumeUnderManagement += Number(r.volumeEstimated || 0);
            }
          });

          (planSheet?.postes?.[pKey]?.minage || []).forEach((row: any) => {
            const p = row.plan || row;
            const pSector = (p.sector || '').toUpperCase();
            if (isPostChief || ledSectors.has(pSector)) {
              totalPlannedMetersUnderManagement += plannedMeterageOf(p, advances);
            }
          });
        }
      });
    });
  }

  return {
    matricule,
    shiftsLed,
    totalMetersUnderManagement,
    totalVolumeUnderManagement,
    totalPlannedMetersUnderManagement,
    metersAchievementRate: totalPlannedMetersUnderManagement > 0
      ? (totalMetersUnderManagement / totalPlannedMetersUnderManagement) * 100
      : null
  };
}

/**
 * Calculates Assistant Miner metrics from production records
 */
export function calculateAssistantMinerStats(matricule: string, productionDocs: any[]): AssistantMinerProfileStats {
  const target = norm(matricule);
  let roundsAssisted = 0;
  let totalMetersAssisted = 0;

  if (target) {
    productionDocs.forEach(pDoc => {
      ['poste1', 'poste2', 'poste3'].forEach(pKey => {
        (pDoc.postes?.[pKey]?.minage || []).forEach((row: any) => {
          const r = row.reel || row;
          if (norm(r.assistantMatricule) === target) {
            roundsAssisted += Number(r.realRounds || 0);
            totalMetersAssisted += Number(r.realMeterage || 0);
          }
        });
      });
    });
  }

  return {
    matricule,
    roundsAssisted,
    totalMetersAssisted
  };
}
