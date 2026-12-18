import { countsInYieldAverage } from './yieldClassification';
import { barOfRow } from './operationTypes';
import { plannedLinesOfPoste, plannedMetersOfLine } from './plannedReassignment';
import { plannedMeterageOf, planningIdForProductionDate, AdvanceSettings } from './plannedMeterage';
import { chiefsOfPost, rowSectorOf, type RhChantierRef } from './rhDossier';
import { countedRealMeters, countsInMeterRatios } from './meterageGate';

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
  specificAnfoConsumption: number; // kg d'ANFO par mètre (Tovex et amorces à part)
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
  let ratioAnfo = 0; // ANFO des seules lignes comptées au mètre (jamais un creusement divers)

  if (target) {
    productionDocs.forEach(pDoc => {
      ['poste1', 'poste2', 'poste3'].forEach(pKey => {
        (pDoc.postes?.[pKey]?.minage || []).forEach((row: any) => {
          const r = row.reel || row;
          if (norm(r.minerMatricule) === target) {
            // Porte du métrage : un creusement divers (payé au devis) vaut 0 m
            totalMeters += countedRealMeters(row);
            totalRounds += Number(r.realRounds || 0);
            if (countsInMeterRatios(row)) ratioAnfo += Number(r.anfo || 0);
            // Cumul par barre : 1.8m et 2.4m ne sont jamais mélangées dans une moyenne ; seules les volées réalisées comptent
            const vMet = countedRealMeters(row);
            const vRounds = Number(r.realRounds || 0);
            if (countsInYieldAverage(vMet, vRounds, r.volee_ratee)) {
              if (barOfRow(row) === '2.4m') {
                meters24 += vMet;
                rounds24 += vRounds;
              } else if (barOfRow(row) === '1.8m') {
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

  const specificAnfoConsumption = totalMeters > 0 ? ratioAnfo / totalMeters : 0;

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
    specificAnfoConsumption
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
  advances?: AdvanceSettings | null,
  chantiers: RhChantierRef[] = []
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
        // Même règle que le Registre : les chefs saisis par secteur priment ; le « chef du poste » (ancien format)
        // ne compte que si aucun chef de secteur n'est saisi (ce champ garde la valeur venue de la planification).
        const scope = chiefsOfPost(realPost).get(target);
        if (!scope) return;
        shiftsLed++;
        const inScope = (row: any) => scope === 'all' || scope.has(rowSectorOf(row, chantiers));

        (realPost.minage || []).forEach((row: any) => {
          if (inScope(row)) totalMetersUnderManagement += countedRealMeters(row); // un creusement divers : 0 m
        });
        (realPost.deblayage || []).forEach((row: any) => {
          if (inScope(row)) totalVolumeUnderManagement += Number((row.reel || row).volumeEstimated || 0);
        });
        // Règles n°14, n°16 et porte du métrage : registre scellé d'abord, ligne par ligne ; sinon la fiche
        plannedLinesOfPoste(pDoc, planSheet, pKey).forEach(line => {
          if (inScope(line.sectorRow)) totalPlannedMetersUnderManagement += plannedMetersOfLine(line, advances);
        });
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
            totalMetersAssisted += countedRealMeters(row); // un creusement divers : 0 m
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
