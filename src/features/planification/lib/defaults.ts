import type { ExcelMaintenance, ExcelExtraction } from '../types';
import { POST_HOURS } from './rows';
import { getWagonsTargetForDate } from '../../../lib/wagonsTarget';

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot. */
export const getDefaultMaintenanceRows = (post: 'Poste 1' | 'Poste 2' | 'Poste 3'): ExcelMaintenance[] => {
    if (post === 'Poste 1') {
      return [
        { roleLabel: 'MÉCANICIEN 1', agentMatricule: '', agentName: '', engineId: '', engineCode: '', hoursSpent: 3, workDescription: '' },
        { roleLabel: 'MÉCANICIEN 2', agentMatricule: '', agentName: '', engineId: '', engineCode: '', hoursSpent: 3, workDescription: '' },
        { roleLabel: 'MÉCANICIEN 3', agentMatricule: '', agentName: '', engineId: '', engineCode: '', hoursSpent: 3, workDescription: '' },
        { roleLabel: 'ÉLECTRICIEN', agentMatricule: '', agentName: '', engineId: '', engineCode: '', hoursSpent: 3, workDescription: '' },
        { roleLabel: 'CHAUDRONNIER', agentMatricule: '', agentName: '', engineId: '', engineCode: '', hoursSpent: 3, workDescription: '' }
      ];
    } else {
      return [
        { roleLabel: 'MÉCANICIEN 1', agentMatricule: '', agentName: '', engineId: '', engineCode: '', hoursSpent: 3, workDescription: '' }
      ];
    }
  };

export interface GetDefaultExtractionRowsDeps {
  platformSettings: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const getDefaultExtractionRows = (deps: GetDefaultExtractionRowsDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', forDate: string): ExcelExtraction[] => {
  const { platformSettings } = deps;
  
    const defaults = POST_HOURS[post];
    return [
      {
        chantierName: 'Extraction Bure N340 Imiter Est',
        treuilliste: '',
        equipier1: '',
        equipier2: '',
        equipier3: '',
        equipier4: '',
        wagonsTarget: getWagonsTargetForDate(platformSettings, forDate),
        wagonsActual: 0,
        sterileBureImiterEst: 0,
        startTime: defaults.start,
        endTime: defaults.end
      }
    ];
  };
