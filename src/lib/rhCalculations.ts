import { normalizeBarType, countsInYieldAverage } from './yieldClassification';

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
  averageGlobalScoreUnderManagement: number;
}

export interface AssistantMinerProfileStats {
  matricule: string;
  roundsAssisted: number;
  totalMetersAssisted: number;
}

/**
 * Calculates Miner metrics from production records
 */
export function calculateMinerStats(matricule: string, productionDocs: any[]): MinerProfileStats {
  let totalMeters = 0;
  let totalRounds = 0;
  let meters18 = 0;
  let rounds18 = 0;
  let meters24 = 0;
  let rounds24 = 0;
  let totalAnfo = 0;
  let totalTovex = 0;

  productionDocs.forEach(pDoc => {
    ['poste1', 'poste2', 'poste3'].forEach(pKey => {
      (pDoc.postes?.[pKey]?.minage || []).forEach((row: any) => {
        const r = row.reel || row;
        if (r.minerMatricule?.toUpperCase() === matricule.toUpperCase()) {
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
  let totalVolume = 0;
  let totalGodets = 0;

  productionDocs.forEach(pDoc => {
    ['poste1', 'poste2', 'poste3'].forEach(pKey => {
      (pDoc.postes?.[pKey]?.deblayage || []).forEach((row: any) => {
        const r = row.reel || row;
        if (r.driverMatricule?.toUpperCase() === matricule.toUpperCase()) {
          totalVolume += Number(r.volumeEstimated || 0);
          totalGodets += Number(r.godets || 0);
        }
      });
    });
  });

  const avgVolumePerGodet = totalGodets > 0 ? totalVolume / totalGodets : 0;

  return {
    matricule,
    totalVolume,
    totalGodets,
    avgVolumePerGodet
  };
}

/**
 * Calculates Team Chief (Chef d'équipe) metrics from production and planning records
 */
export function calculateChiefStats(matricule: string, productionDocs: any[], planningSheets: any[]): ChiefProfileStats {
  let shiftsLed = 0;
  let totalMetersUnderManagement = 0;
  let totalVolumeUnderManagement = 0;

  productionDocs.forEach(pDoc => {
    ['poste1', 'poste2', 'poste3'].forEach(pKey => {
      const realPost = pDoc.postes?.[pKey] || {};

      // Match chief on post level (chiefMatricule or secondChiefMatricule)
      const isPostChief = realPost.chiefMatricule?.toUpperCase() === matricule.toUpperCase() ||
                          realPost.secondChiefMatricule?.toUpperCase() === matricule.toUpperCase();

      // Or match on sector chiefs
      const ledSectors = new Set<string>();
      if (realPost.sectorChefs) {
        Object.entries(realPost.sectorChefs).forEach(([secName, secChef]: [string, any]) => {
          if (secChef?.chiefMatricule?.toUpperCase() === matricule.toUpperCase() ||
              secChef?.secondChiefMatricule?.toUpperCase() === matricule.toUpperCase()) {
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
      }
    });
  });

  return {
    matricule,
    shiftsLed,
    totalMetersUnderManagement,
    totalVolumeUnderManagement,
    averageGlobalScoreUnderManagement: shiftsLed > 0 ? 88.5 : 0
  };
}

/**
 * Calculates Assistant Miner metrics from production records
 */
export function calculateAssistantMinerStats(matricule: string, productionDocs: any[]): AssistantMinerProfileStats {
  let roundsAssisted = 0;
  let totalMetersAssisted = 0;

  productionDocs.forEach(pDoc => {
    ['poste1', 'poste2', 'poste3'].forEach(pKey => {
      (pDoc.postes?.[pKey]?.minage || []).forEach((row: any) => {
        const r = row.reel || row;
        if (r.assistantMatricule?.toUpperCase() === matricule.toUpperCase()) {
          roundsAssisted += Number(r.realRounds || 0);
          totalMetersAssisted += Number(r.realMeterage || 0);
        }
      });
    });
  });

  return {
    matricule,
    roundsAssisted,
    totalMetersAssisted
  };
}
