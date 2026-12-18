import { type ExcelRow } from '../types';
import { chantierAdvanceTypes, normalizeAdvanceTypeName, parseSection, chantierSection, parseBar, defaultBar, advanceOf, theoreticalExplosives, readAnnexType, ANNEX_TYPES, type AdvanceType, type SectionM2 } from '../../../lib/operationTypes';

export interface MapToExcelRowArrayDeps {
  chantiers: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const mapToExcelRowArray = <T,>(deps: MapToExcelRowArrayDeps, arr: any[], defaultCreatorWithSector: (sec: string) => T): ExcelRow<T>[] => {
  const { chantiers } = deps;
  
    if (!Array.isArray(arr)) return [];
    return arr.map((item, idx) => {
      let planObj = item?.plan || item;
      let reelObj = item?.reel || item;

      // Ensure plan explosives are flattened
      if (planObj && typeof planObj === 'object') {
        const explosives = planObj.explosives || {};
        const anfo = explosives.anfo !== undefined ? explosives.anfo : (planObj.anfo !== undefined ? planObj.anfo : 0);
        const tovex = explosives.tovex !== undefined ? explosives.tovex : (planObj.tovex !== undefined ? planObj.tovex : 0);
        const amorces = explosives.amorces !== undefined ? explosives.amorces : (explosives.ammorces !== undefined ? explosives.ammorces : (planObj.amorces !== undefined ? planObj.amorces : (planObj.ammorces !== undefined ? planObj.ammorces : 0)));
        planObj = { ...planObj, anfo, tovex, amorces };
      }

      // Rétro-compatibilité : anciens enregistrements « réel » sauvegardés sous le nom ammorces
      if (reelObj && typeof reelObj === 'object' && reelObj.amorces === undefined && reelObj.ammorces !== undefined) {
        reelObj = { ...reelObj, amorces: reelObj.ammorces };
      }

      // Toute ligne appartient à un secteur : celui de la planification (sectorGroup), sinon celui du chantier.
      // (Un stock de stérile planifié sous Imiter 1 reste à Imiter 1, même s'il n'est pas un chantier connu.)
      const knownSectors = ['Imiter 2', 'Imiter 1', 'Imiter Est'];
      const matchSector = (v: unknown): string => {
        const t = typeof v === 'string' ? v.trim().toLowerCase() : '';
        return knownSectors.find(k => k.toLowerCase() === t) || '';
      };
      const resolvedSector =
        matchSector(reelObj?.sector) || matchSector(planObj?.sector) ||
        matchSector(planObj?.sectorGroup) || matchSector(reelObj?.sectorGroup) || matchSector(item?.sector) ||
        matchSector(chantiers.find((c: any) => c.id === (planObj?.chantierId || reelObj?.chantierId))?.sector) ||
        matchSector(planObj?.chantierId) || matchSector(reelObj?.chantierId);
      if (resolvedSector) {
        if (planObj && typeof planObj === 'object' && !matchSector(planObj.sector)) planObj = { ...planObj, sector: resolvedSector };
        if (reelObj && typeof reelObj === 'object' && !matchSector(reelObj.sector)) reelObj = { ...reelObj, sector: resolvedSector };
      }

      if (item && 'rowId' in item && 'plan' in item && 'reel' in item) {
        return {
          ...item,
          plan: planObj,
          reel: reelObj
        } as ExcelRow<T>;
      }
      const sector = item?.sector || item?.reel?.sector || item?.plan?.sector || '';
      return {
        rowId: item?.rowId || `row_${idx}_${Math.random().toString(36).substr(2, 9)}`,
        plan: planObj || defaultCreatorWithSector(sector),
        reel: reelObj || defaultCreatorWithSector(sector),
      };
    });
  };

export interface GenerateFromPlanDeps {
  chantiers: any;
  wagonsTargetOfRegisterDay: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const generateFromPlan = <T,>(deps: GenerateFromPlanDeps, plannedList: T[], defaultCreatorWithSector: (sec: string) => T, _postName: string, typeName: string): ExcelRow<T>[] => {
  const { chantiers, wagonsTargetOfRegisterDay } = deps;
  
    if (!plannedList || plannedList.length === 0) {
      return [];
    }
    return plannedList.map((plannedItem: any, idx) => {
      // Decode sector supporting both 'sector' & 'sectorGroup'
      let sector = plannedItem?.sector || plannedItem?.sectorGroup || '';
      if (!sector && plannedItem?.chantierId) {
        const foundChan = chantiers.find((c: any) => c.id === plannedItem.chantierId);
        if (foundChan) {
          sector = foundChan.sector || '';
        }
      }

      const explosives = plannedItem?.explosives || {};
      const planValue = { 
        ...plannedItem, 
        sector,
        ...(typeName === 'minage' ? {
          plannedRounds: 1,
          anfo: explosives.anfo !== undefined ? explosives.anfo : (plannedItem?.anfo || 0),
          tovex: explosives.tovex !== undefined ? explosives.tovex : (plannedItem?.tovex || 0),
          amorces: explosives.amorces !== undefined ? explosives.amorces : (explosives.ammorces !== undefined ? explosives.ammorces : (plannedItem?.amorces || plannedItem?.ammorces || 0)),
        } : {})
      };
      
      const reelValue: any = {
        ...defaultCreatorWithSector(sector),
        chantierId: plannedItem?.chantierId || '',
        sector: sector,
      };
      
      if (typeName === 'minage') {
        // Type, section et barre du plan ; sinon ceux du chantier ; jamais devinés.
        const chanOfPlan = chantiers.find((c: any) => c.id === plannedItem?.chantierId);
        const chanTypes = chanOfPlan ? chantierAdvanceTypes(chanOfPlan) : [];
        const planType: AdvanceType | '' = normalizeAdvanceTypeName(plannedItem?.advanceType)
          ?? (chanTypes.length === 1 ? chanTypes[0] : '');
        const gSize: SectionM2 | null = parseSection(plannedItem?.gallerySize) ?? parseSection(plannedItem?.galleryType) ?? (chanOfPlan ? chantierSection(chanOfPlan) : null);
        reelValue.advanceType = planType;
        reelValue.gallerySize = gSize;
        reelValue.barType = parseBar(plannedItem?.barType) || (planType ? defaultBar(planType) : '1.8m');
        reelValue.minerMatricule = plannedItem?.minerMatricule || '';
        reelValue.minerName = plannedItem?.minerName || '';
        reelValue.assistantMatricule = plannedItem?.assistantMatricule || '';
        reelValue.assistantName = plannedItem?.assistantName || '';
        
        // Ensure each separated card represents exactly 1 volée
        reelValue.plannedRounds = 1;
        reelValue.realRounds = 1;
        // Porte du métrage : un creusement divers est payé au devis (jamais de métrage théorique)
        reelValue.meterage = planType === 'Creusement divers' ? 0 : advanceOf(reelValue.barType);
        // realMeterage (métrage RÉEL) reste à 0 par défaut : 100% manuel, dès la première saisie.
        reelValue.realMeterage = 0;

        // Pré-remplissage automatique du réel avec les valeurs planifiées (trous + explosifs) —
        // le secrétaire ajuste ensuite ce qui diffère vraiment du terrain. Théorique : réglage de
        // l'Administration (type × section × barre), le même que la Planification.
        const tPrefill = planType && gSize !== null ? theoreticalExplosives(planType, gSize, reelValue.barType) : null;
        reelValue.realHoles = plannedItem?.plannedHoles || tPrefill?.trous || 0;
        reelValue.chargedHoles = tPrefill ? tPrefill.amorces : 0; // un trou chargé = une amorce
        reelValue.anfo = planValue.anfo ?? 0;
        reelValue.tovex = planValue.tovex || 0;
        reelValue.amorces = planValue.amorces || 0;
      } else if (typeName === 'deblayage') {
        reelValue.driverMatricule = plannedItem?.driverMatricule || '';
        reelValue.driverName = plannedItem?.driverName || '';
        reelValue.engineId = plannedItem?.engineId || '';
        reelValue.engineCode = plannedItem?.engineCode || '';
        reelValue.godets = plannedItem?.godets || 0;
        reelValue.volumeEstimated = plannedItem?.volumeEstimated || 0;
      } else if (typeName === 'maintenance') {
        reelValue.agentMatricule = plannedItem?.agentMatricule || '';
        reelValue.agentName = plannedItem?.agentName || '';
        reelValue.roleLabel = plannedItem?.roleLabel || '';
        reelValue.engineId = plannedItem?.engineId || '';
        reelValue.engineCode = plannedItem?.engineCode || '';
      } else if (typeName === 'extraction') {
        reelValue.treuilliste = plannedItem?.treuilliste || '';
        reelValue.equipier1 = plannedItem?.equipier1 || '';
        reelValue.equipier2 = plannedItem?.equipier2 || '';
        reelValue.equipier3 = plannedItem?.equipier3 || '';
        reelValue.equipier4 = plannedItem?.equipier4 || '';
        reelValue.wagonsTarget = plannedItem?.wagonsTarget !== undefined && plannedItem?.wagonsTarget !== null ? Number(plannedItem.wagonsTarget) : wagonsTargetOfRegisterDay;
        reelValue.wagonsActual = plannedItem?.wagonsActual !== undefined && plannedItem?.wagonsActual !== null ? Number(plannedItem.wagonsActual) : 0;
        reelValue.sterileBureImiterEst = 0; // plus de saisie « stérile » séparée : une seule valeur, « Wagons Réels »
        reelValue.installationName = plannedItem?.installationName || plannedItem?.chantierName || 'Bure';
        // Inter-poste prévu dans la planification → repris dans le réalisé (décision de Yahya)
        reelValue.interposte = plannedItem?.interposte === true;
        reelValue.interposteChef = plannedItem?.interposteChef || '';
      } else if (typeName === 'boulonnage') {
        reelValue.minerMatricule = plannedItem?.minerMatricule || '';
        reelValue.minerName = plannedItem?.minerName || '';
        reelValue.assistantMatricule = plannedItem?.assistantMatricule || '';
        reelValue.assistantName = plannedItem?.assistantName || '';
        // Travail annexe : type et détail du plan ; le réalisé reste à saisir (rien n'est supposé fait).
        const annexType = readAnnexType(plannedItem, [...ANNEX_TYPES, String(plannedItem?.type || '')]);
        reelValue.type = annexType;
        reelValue.realBolts = 0;
        reelValue.grillageQuantity = 0;
        reelValue.hasGrillage = annexType === 'Soutènement' || !!plannedItem?.hasGrillage;
        if (annexType === 'Sondage T28') {
          reelValue.sondageId = plannedItem?.sondageId ?? null;
          reelValue.sondageName = plannedItem?.sondageName ?? null;
          reelValue.realMeters = null;
          reelValue.sondageEnd = null;
          reelValue.volee_ratee = false;
        } else if (annexType === "Trou d'ancrage") {
          reelValue.anchorHoles = plannedItem?.anchorHoles ?? null;
          reelValue.anchorBar = parseBar(plannedItem?.anchorBar) || '1.2m';
          reelValue.anchorLengthM = plannedItem?.anchorLengthM ?? null;
        } else if (annexType === 'Mise à disposition') {
          reelValue.madObject = plannedItem?.madObject || '';
          reelValue.hours = plannedItem?.hours ?? null;
        } else if (annexType === 'Relevage et rectification') {
          reelValue.petards = plannedItem?.petards ?? null;
        } else if (annexType !== 'Boulonnage' && annexType !== 'Soutènement') {
          reelValue.hours = plannedItem?.hours ?? null;
          reelValue.annexRemark = plannedItem?.annexRemark || '';
        }
      }
      
      return {
        rowId: `${typeName}_${idx}_${Math.random().toString(36).substr(2, 9)}`,
        plan: planValue,
        reel: reelValue as unknown as T
      };
    });
  };
