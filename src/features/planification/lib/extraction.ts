/* Déplacé tel quel depuis src/pages/Planning.tsx (découpage, étape 2) : aucun changement de logique. */
import type { ExcelExtraction } from '../types';

export const sanitizeExtractionRows = (
  rows: any[] | undefined, 
  defaults?: { start: string; end: string },
  defaultWagonsTarget: number = 45
): ExcelExtraction[] => {
  const dStart = defaults?.start || '08:00';
  const dEnd = defaults?.end || '13:30';
  if (!rows || rows.length === 0) {
    return [{
      chantierName: 'Extraction Bure N340 Imiter Est',
      treuilliste: '',
      equipier1: '',
      equipier2: '',
      equipier3: '',
      equipier4: '',
      wagonsTarget: defaultWagonsTarget,
      wagonsActual: 0,
      sterileBureImiterEst: 0,
      startTime: dStart,
      endTime: dEnd
    }];
  }
  const first = rows[0] || {};
  return [{
    chantierName: 'Extraction Bure N340 Imiter Est',
    treuilliste: first.treuilliste || first.treuilliste1 || '',
    equipier1: first.equipier1 || '',
    equipier2: first.equipier2 || '',
    equipier3: first.equipier3 || '',
    equipier4: first.equipier4 || '',
    wagonsTarget: first.wagonsTarget !== undefined ? first.wagonsTarget : defaultWagonsTarget,
    wagonsActual: first.wagonsActual || 0,
    sterileBureImiterEst: first.sterileBureImiterEst || 0,
    startTime: first.startTime || dStart,
    endTime: first.endTime || dEnd
  }];
};
