import { type PlanningPrintData, type PrintPoste } from '../../../lib/planningPrint';
import { getWagonsTargetForDate } from '../../../lib/wagonsTarget';
import { displayLineNumbers, POST_HOURS } from './rows';
import { barLabelOf } from '../../../lib/yieldClassification';
import { readAnnexType, ANNEX_TYPES, sectionLabel, parseSection } from '../../../lib/operationTypes';
import { countedStoredMeterage } from '../../../lib/meterageGate';
import { annexDetailText } from '../../../lib/annexPlanRow';

export interface BuildPrintDataDeps {
  boulonnageRowsByPost: any;
  deblayageRowsByPost: any;
  extractionRowsByPost: any;
  isPlanningSavedInDb: any;
  maintenanceRowsByPost: any;
  minageRowsByPost: any;
  planningProductionDate: any;
  platformSettings: any;
  printChantier: any;
  printName: any;
  sectorBoutefeus: any;
  sectorChiefs: any;
  selectedDate: any;
  validationInfo: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const buildPrintData = (deps: BuildPrintDataDeps): PlanningPrintData => {
  const { boulonnageRowsByPost, deblayageRowsByPost, extractionRowsByPost, isPlanningSavedInDb, maintenanceRowsByPost, minageRowsByPost, planningProductionDate, platformSettings, printChantier, printName, sectorBoutefeus, sectorChiefs, selectedDate, validationInfo } = deps;
  
    const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
    const hours: Record<string, string> = { 'Poste 1': '07h00 – 14h00', 'Poste 2': '15h00 – 22h00', 'Poste 3': '23h00 – 06h00' };
    const sectors = ['Imiter 1', 'Imiter 2', 'Imiter Est'] as const;
    const defaultWagons = getWagonsTargetForDate(platformSettings, selectedDate);
    const postes: PrintPoste[] = posts.map(p => {
      const minRows = (minageRowsByPost[p] || []).filter((r: any) => r.chantierId?.trim() || r.minerMatricule?.trim() || r.assistantMatricule?.trim());
      const minOrder = displayLineNumbers(minRows);
      const minSorted = minRows.map((r, i) => ({ r, i })).sort((a, b) => (minOrder.get(a.i) || 0) - (minOrder.get(b.i) || 0)).map(x => x.r);
      const debRows = (deblayageRowsByPost[p] || []).filter((r: any) => r.chantierId?.trim() || r.driverMatricule?.trim() || r.engineId?.trim());
      const boulRows = (boulonnageRowsByPost[p] || []).filter((r: any) => r.chantierId?.trim() || r.minerMatricule?.trim() || r.assistantMatricule?.trim());
      const extRows = (extractionRowsByPost[p] || []).filter((r: any) => [r.treuilliste, r.equipier1, r.equipier2, r.equipier3, r.equipier4].some(x => String(x || '').trim()));
      const mntRows = (maintenanceRowsByPost[p] || []).filter((r: any) => r.agentMatricule?.trim() || r.engineId?.trim() || r.engineCode?.trim());
      const usedSectors = new Set(minRows.map((r: any) => r.sectorGroup));
      return {
        label: p,
        hours: hours[p],
        chefLabel: p === 'Poste 1' ? 'responsable de secteur' : 'chef de poste',
        chefs: sectors
          .map(sec => ({ sec, chef: (sectorChiefs as any)?.[p]?.[sec] || '', bf: (sectorBoutefeus as any)?.[p]?.[sec] || '' }))
          .filter(x => x.chef || x.bf || usedSectors.has(x.sec))
          .map(x => ({ sector: x.sec, chef: printName(x.chef), boutefeu: printName(x.bf) })),
        minage: minSorted.map((r: any) => ({
          sector: r.sectorGroup || '—',
          chantier: printChantier(r.chantierId),
          miner: printName(r.minerMatricule, r.minerName),
          aide: printName(r.assistantMatricule, r.assistantName),
          gabarit: sectionLabel(parseSection(r.gallerySize)),
          barre: r.barType ? barLabelOf(r.barType) : '—',
          advanceType: r.advanceType || '—',
          volees: Number(r.plannedRounds ?? r.realRounds ?? 0) || 0,
          // Porte du métrage : un creusement divers est payé au devis (affiché « Au devis » à l'impression)
          metres: countedStoredMeterage(r),
          anfo: Number(r.anfo) || 0,
          tovex: Number(r.tovex) || 0,
          amorces: Number(r.amorces) || 0,
        })),
        deblayage: debRows.map((r: any) => ({
          sector: r.sectorGroup || '—',
          chantier: printChantier(r.chantierId),
          conducteur: printName(r.driverMatricule, r.driverName),
          engin: r.engineCode || r.engineId || '—',
          godets: Number(r.godets) || 0,
          volume: Number(r.volumeEstimated) || 0,
          heures: Number(r.hoursWorked) || 0,
        })),
        boulonnage: boulRows.map((r: any) => ({
          sector: r.sectorGroup || '—',
          chantier: printChantier(r.chantierId),
          miner: printName(r.minerMatricule, r.minerName),
          aide: printName(r.assistantMatricule, r.assistantName),
          type: readAnnexType(r, [...ANNEX_TYPES, String(r.type || '')]),
          detail: annexDetailText(r),
        })),
        extraction: extRows.map((r: any) => ({
          treuilliste: printName(r.treuilliste),
          equipiers: [r.equipier1, r.equipier2, r.equipier3, r.equipier4].filter(x => String(x || '').trim()).map((x: string) => printName(x)),
          wagons: r.wagonsTarget !== undefined && r.wagonsTarget !== null ? (Number(r.wagonsTarget) || 0) : defaultWagons,
          horaire: `${(r.startTime || POST_HOURS[p].start).replace(':', 'h')} – ${(r.endTime || POST_HOURS[p].end).replace(':', 'h')}`,
        })),
        maintenance: mntRows.map((r: any) => ({
          role: r.roleLabel || '—',
          agent: printName(r.agentMatricule, r.agentName),
          engin: r.engineCode || r.engineId || '—',
          heures: Number(r.hoursSpent) || 0,
          operations: r.workDescription || '',
        })),
      };
    });
    return {
      planDate: selectedDate,
      registreDate: planningProductionDate,
      statut: validationInfo?.status === 'valide' ? 'Validée' : isPlanningSavedInDb ? 'Gravée' : 'Brouillon (non gravée)',
      postes,
    };
  };
