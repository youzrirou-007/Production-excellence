import type { ExcelMinage, ExcelDeblayage, ExcelExtraction, ExcelMaintenance, ExcelBoulonnage, ExcelRow } from '../types';

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot. */
export const createEmptyMinage = (sector: string = ''): ExcelMinage => ({
    sector,
    chantierId: '',
    chiefMatricule: '',
    chiefName: '',
    minerMatricule: '',
    minerName: '',
    assistantMatricule: '',
    assistantName: '',
    gallerySize: null,
    advanceType: '',
    barType: '1.8m',
    plannedHoles: 0,
    realHoles: 0,
    chargedHoles: 0,
    emptyHoles: 0,
    plannedRounds: 1,
    realRounds: 0,
    meterage: 0,
    realMeterage: 0,
    anfo: 0,
    tovex: 0,
    amorces: 0
  });

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot. */
export const createEmptyDeblayage = (sector: string = '', start: string = '07:00', end: string = '14:00'): ExcelDeblayage => ({
    sector,
    chantierId: '',
    driverMatricule: '',
    driverName: '',
    engineId: '',
    engineCode: '',
    godets: 0,
    volumeEstimated: 0,
    gasoil: 0,
    lubrifiant1: '',
    lubrifiant1Qty: 0,
    lubrifiant2: '',
    lubrifiant2Qty: 0,
    startTime: start,
    endTime: end
  });

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot. */
export const createEmptyMaintenance = (): ExcelMaintenance => ({
    roleLabel: '',
    agentMatricule: '',
    agentName: '',
    engineId: '',
    engineCode: '',
    hoursSpent: 0,
    workDescription: ''
  });

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot. */
export const createEmptyBoulonnage = (sector: string = ''): ExcelBoulonnage => ({
    sectorGroup: sector,
    chantierId: '',
    minerMatricule: '',
    minerName: '',
    assistantMatricule: '',
    assistantName: '',
    type: 'Boulonnage',
    plannedBolts: 0,
    realBolts: 0,
    hasGrillage: false,
    grillageQuantity: 0
  });

export interface CreateEmptyExtractionDeps {
  wagonsTargetOfRegisterDay: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const createEmptyExtraction = (deps: CreateEmptyExtractionDeps, start: string = '08:00', end: string = '13:30'): ExcelExtraction => {
  const { wagonsTargetOfRegisterDay } = deps;
  return ({
    treuilliste: '',
    equipier1: '',
    equipier2: '',
    equipier3: '',
    equipier4: '',
    wagonsActual: 0,
    wagonsTarget: wagonsTargetOfRegisterDay,
    sterileBureImiterEst: 0,
    startTime: start,
    endTime: end,
    chantierName: 'Extraction Bure N340 Imiter Est'
  });
};

export interface NormalizeLoadedExtractionDeps {
  createEmptyExtraction: any;
  wagonsTargetOfRegisterDay: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const normalizeLoadedExtraction = (deps: NormalizeLoadedExtractionDeps, rows: ExcelRow<ExcelExtraction>[]): ExcelRow<ExcelExtraction>[] => {
  const { createEmptyExtraction, wagonsTargetOfRegisterDay } = deps;
  
    if (!rows || rows.length === 0) {
      const empty = createEmptyExtraction();
      return [{
        rowId: 'extraction_single_fixed',
        plan: empty,
        reel: empty
      }];
    }
    const first = rows[0];
    const plan = { ...createEmptyExtraction(), ...first.plan };
    const reel = { ...createEmptyExtraction(), ...first.reel };
    
    plan.chantierName = 'Extraction Bure N340 Imiter Est';
    reel.chantierName = 'Extraction Bure N340 Imiter Est';

    const planTreuilliste = plan.treuilliste || (plan as any).treuilliste1 || '';
    const reelTreuilliste = reel.treuilliste || (reel as any).treuilliste1 || '';

    plan.treuilliste = planTreuilliste;
    reel.treuilliste = reelTreuilliste;

    if (plan.wagonsTarget === undefined || plan.wagonsTarget === null) plan.wagonsTarget = wagonsTargetOfRegisterDay;
    if (reel.wagonsTarget === undefined || reel.wagonsTarget === null) reel.wagonsTarget = (plan.wagonsTarget !== undefined && plan.wagonsTarget !== null) ? plan.wagonsTarget : wagonsTargetOfRegisterDay;

    return [{
      rowId: first.rowId || 'extraction_single_fixed',
      plan,
      reel
    }];
  };

export interface GenerateSaisieLibreDefaultsDeps {
  createEmptyExtraction: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const generateSaisieLibreDefaults = (deps: GenerateSaisieLibreDefaultsDeps, postName: string) => {
  const { createEmptyExtraction } = deps;
  
    let start = '07:00';
    let end = '14:00';
    if (postName === 'Poste 1') { start = '07:00'; end = '14:00'; }
    else if (postName === 'Poste 2') { start = '15:00'; end = '22:00'; }
    else if (postName === 'Poste 3') { start = '23:00'; end = '06:00'; }

    const minageSectors = ['Imiter 2', 'Imiter 1', 'Imiter Est'];
    const minage: ExcelRow<ExcelMinage>[] = [];
    minageSectors.forEach(sec => {
      const count = (postName === 'Poste 1' && sec !== 'Imiter Est') ? 1 : 2;
      for (let i = 0; i < count; i++) {
        minage.push({
          rowId: `minage_saisie_${sec}_${i}_${Math.random().toString(36).substr(2, 9)}`,
          plan: createEmptyMinage(sec),
          reel: createEmptyMinage(sec)
        });
      }
    });

    const deblayageSectors = ['Imiter 2', 'Imiter 1', 'Imiter Est'];
    const deblayage: ExcelRow<ExcelDeblayage>[] = [];
    deblayageSectors.forEach(sec => {
      const count = sec === 'Imiter Est' ? 3 : 1;
      for (let i = 0; i < count; i++) {
        deblayage.push({
          rowId: `deblayage_saisie_${sec}_${i}_${Math.random().toString(36).substr(2, 9)}`,
          plan: createEmptyDeblayage(sec, start, end),
          reel: createEmptyDeblayage(sec, start, end)
        });
      }
    });

    const extraction: ExcelRow<ExcelExtraction>[] = Array.from({ length: 1 }, (_, i) => ({
      rowId: `extraction_saisie_${i}_${Math.random().toString(36).substr(2, 9)}`,
      plan: createEmptyExtraction(start, end),
      reel: createEmptyExtraction(start, end)
    }));

    const maintenance: ExcelRow<ExcelMaintenance>[] = Array.from({ length: 4 }, (_, i) => ({
      rowId: `maintenance_saisie_${i}_${Math.random().toString(36).substr(2, 9)}`,
      plan: createEmptyMaintenance(),
      reel: createEmptyMaintenance()
    }));

    const boulonnage: ExcelRow<ExcelBoulonnage>[] = [];

    return { minage, deblayage, extraction, maintenance, boulonnage };
  };

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot. */
export const preprocessPlannedRows = (pPlan: any) => {
    if (!pPlan) return { minage: [], boulonnage: [], deblayage: [], extraction: [], maintenance: [] };

    const rawMinage = pPlan.minage || [];
    const rawBoulonnage = pPlan.boulonnage || [];

    // 1. Minage rows are those that do NOT have isBoulonnage set to true
    const filteredMinage = rawMinage.filter((row: any) => !row.isBoulonnage);

    // 2. Bolting rows are the existing ones PLUS the ones from minage that have isBoulonnage === true
    const boltingFromMinage = rawMinage
      .filter((row: any) => row.isBoulonnage)
      .map((row: any) => {
        const isGrillage = row.boulonnageType === 'Soutènement SPLIT 1.7m & Grillage';
        return {
          sectorGroup: row.sectorGroup || row.sector || 'Autres / Non classés',
          chantierId: row.chantierId,
          minerMatricule: row.minerMatricule || '',
          minerName: row.minerName || '',
          assistantMatricule: row.assistantMatricule || '',
          assistantName: row.assistantName || '',
          type: isGrillage ? 'Soutènement' : 'Boulonnage',
          plannedBolts: row.plannedBolts !== undefined ? row.plannedBolts : 20,
          realBolts: 0,
          hasGrillage: isGrillage,
          grillageQuantity: 0
        };
      });

    const combinedBoulonnage = [...rawBoulonnage, ...boltingFromMinage];

    return {
      minage: filteredMinage,
      boulonnage: combinedBoulonnage,
      deblayage: pPlan.deblayage || [],
      extraction: pPlan.extraction || [],
      maintenance: pPlan.maintenance || []
    };
  };

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot. */
export const filterRealPlannedRows = <T,>(arr: T[], type: string): T[] => {
    if (!Array.isArray(arr)) return [];
    return arr.filter((item: any) => {
      if (!item) return false;
      if (type === 'minage') {
        const hasPersonnelOrWork = !!(item.minerMatricule || item.assistantMatricule || item.minerName);
        const hasChantier = !!(item.chantierId || item.chantierName);
        return hasChantier && hasPersonnelOrWork;
      }
      if (type === 'deblayage') {
        const hasChantier = !!(item.chantierId || item.chantierName);
        const hasDriverOrWork = !!(item.driverMatricule || item.driverName || item.engineId || (Number(item.godets) > 0));
        return hasChantier && hasDriverOrWork;
      }
      if (type === 'extraction') {
        // Safe check for planning fields (flexible for all posts including poste 3)
        return !!(item.treuilliste1 || item.treuilliste || item.equipier1 || item.equipier2 || item.chantierName || (item.wagonsTarget && item.wagonsTarget > 0));
      }
      if (type === 'maintenance') {
        return !!(item.agentMatricule || item.roleLabel);
      }
      if (type === 'boulonnage') {
        return !!(item.chantierId && (item.minerMatricule || item.assistantMatricule || (Number(item.plannedBolts) > 0 && item.minerName)));
      }
      return true;
    });
  };
