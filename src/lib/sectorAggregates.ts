import { countsInYieldAverage } from './yieldClassification';
import { plannedLinesOfPoste, plannedMetersOfLine, plannedRoundsOfLine, plannedDeblayageLinesOfPoste } from './plannedReassignment';
import { addToBarTotals, addToTypeTotals, advanceTypeOfRow, barOfRow, type AdvanceType, type BarType, type BarTotalsMap, type TypeTotals } from './operationTypes';
import { plannedMeterageOf, type AdvanceSettings } from './plannedMeterage';
import { countedRealMeters, countsInMeterRatios } from './meterageGate';
import type { AlignedDay } from './alignedDays';

/**
 * Totaux par secteur d'exploitation pour les pages d'Analyse (Comparatif Secteurs, Classements).
 *
 * - Trois secteurs : Imiter 1, Imiter 2, Imiter Est.
 * - Le Bure Imiter Est est un bure situé DANS Imiter Est : ses lignes sont comptées avec Imiter Est
 *   et suivies à part (`bure`, « dont Bure Imiter Est »), jamais additionnées deux fois.
 * - Prévu : fiche de planning du jour (enregistrée la veille) ; à défaut, le plan recopié dans le registre.
 *   C'est la même source que le tableau de bord, donc les totaux concordent partout.
 */
export type SectorName = 'Imiter 1' | 'Imiter 2' | 'Imiter Est';

/**
 * Activité d'un type d'avancement sur une barre (ex. « Avancement · 1,8 m ») : tout est compté, rien n'est filtré.
 * - `rounds` : volées réalisées (non ratées), volées à 0 m comprises ;
 * - `meters` : mètres réalisés (toutes les lignes, comme le métrage du secteur : la somme des cellules = `realMet`) ;
 * - `ratees` : volées ratées (V.R) ; `planRounds` / `planMeters` : le prévu de ce type sur cette barre.
 */
export interface ActivityCell {
  type: AdvanceType;
  bar: BarType | null;
  rounds: number;
  ratees: number;
  meters: number;
  planRounds: number;
  planMeters: number;
}

export interface SectorAgg {
  name: string;
  realMet: number;
  planMet: number;
  realRounds: number;
  /** Volées et ANFO des seules lignes comptées au mètre (jamais un creusement divers) : pour m/volée et kg/m. */
  ratioRounds: number;
  ratioAnfo: number;
  realVol: number;
  planVol: number;
  anfo: number;
  tovex: number;
  /** Moyennes par barre : 1,8 m et 2,4 m seulement (strict) ; toutes les barres dans `byBar`. */
  m18: number; r18: number; m24: number; r24: number;
  /** Volées réalisées par barre (cheminée comprise) et par type d'avancement. */
  byBar: BarTotalsMap;
  byType: TypeTotals;
  /** Activité par type d'avancement et par barre (clé « type|barre »). */
  activity: Record<string, ActivityCell>;
}

export interface SectorStats extends SectorAgg {
  /** Taux de réalisation du forage, en % — `null` si rien n'était planifié (jamais un faux 100 %). */
  metSuccessRate: number | null;
  volSuccessRate: number | null;
  anfoTotal: number;
  /** kg d'explosifs par mètre foré. */
  specificAnfo: number;
}

const emptyAgg = (name: string): SectorAgg => ({
  name, realMet: 0, planMet: 0, realRounds: 0, ratioRounds: 0, ratioAnfo: 0, realVol: 0, planVol: 0, anfo: 0, tovex: 0, m18: 0, r18: 0, m24: 0, r24: 0, byBar: {}, byType: {}, activity: {}
});

function activityCell(t: SectorAgg, type: AdvanceType, bar: BarType | null): ActivityCell {
  const key = `${type}|${bar || '-'}`;
  return (t.activity[key] ||= { type, bar, rounds: 0, ratees: 0, meters: 0, planRounds: 0, planMeters: 0 });
}

export const rateOf = (real: number, plan: number): number | null => (plan > 0 ? (real / plan) * 100 : null);

/** Couleur d'un taux de réalisation (règle unique de l'ERP) : ≥ 100 % vert, 80–99 % orange, < 80 % rouge ; `null` = rien de planifié. */
export type RateTone = 'ok' | 'warn' | 'bad' | 'none';
export const rateTone = (rate: number | null | undefined): RateTone =>
  rate === null || rate === undefined || !isFinite(rate) ? 'none' : rate >= 100 ? 'ok' : rate >= 80 ? 'warn' : 'bad';

/** Secteur d'une ligne : le chantier porte la classification la plus fine, sinon le secteur enregistré sur la ligne. */
export function recordSectorOf(rec: any, chantiers: any[]): string {
  const row = rec?.reel || rec || {};
  const plan = rec?.plan || {};
  const chantierId = row.chantierId || rec?.chantierId || plan.chantierId;
  if (chantierId) {
    const matched = (chantiers || []).find(c => c.id === chantierId);
    if (matched && matched.sector) return matched.sector;
  }
  return row.sector || plan.sector || rec?.sector || rec?.sectorGroup || row.sectorGroup || plan.sectorGroup || '';
}

export function normalizeSectorName(name: string): SectorName | 'Bure' | null {
  const s = (name || '').trim().toLowerCase();
  if (s === 'imiter 1') return 'Imiter 1';
  if (s === 'imiter 2') return 'Imiter 2';
  if (s === 'imiter est') return 'Imiter Est';
  if (s === 'bure imiter est' || s === 'imiter est bure') return 'Bure';
  return null;
}

export function computeSectorAggregates(
  alignedDays: AlignedDay[],
  chantiers: any[],
  advances?: AdvanceSettings | null
): { sectors: SectorStats[]; bure: SectorStats } {
  const data: Record<SectorName | 'Bure', SectorAgg> = {
    'Imiter 1': emptyAgg('Imiter 1'),
    'Imiter 2': emptyAgg('Imiter 2'),
    'Imiter Est': emptyAgg('Imiter Est'),
    'Bure': emptyAgg('Bure Imiter Est')
  };
  const POSTES = ['poste1', 'poste2', 'poste3'];
  const targets = (norm: SectorName | 'Bure'): SectorAgg[] =>
    norm === 'Bure' ? [data['Imiter Est'], data['Bure']] : [data[norm]];

  alignedDays.forEach(({ prodDoc, planDoc }) => {
    if (prodDoc?.postes) {
      POSTES.forEach(pKey => {
        // Minage réel
        (prodDoc.postes[pKey]?.minage || []).forEach((row: any) => {
          const norm = normalizeSectorName(recordSectorOf(row, chantiers));
          if (!norm) return;
          const reel = row.reel || row || {};
          // Porte du métrage : un creusement divers (payé au devis) et une volée ratée valent 0 m
          const vMet = countedRealMeters(row);
          const vRounds = Number(reel.realRounds || 0);
          const inRatio = countsInMeterRatios(row);
          targets(norm).forEach(t => {
            t.realMet += vMet;
            t.realRounds += vRounds;
            if (inRatio) { t.ratioRounds += vRounds; t.ratioAnfo += Number(reel.anfo || 0); }
            // Cumul par barre : les barres ne sont jamais mélangées dans une moyenne ; seules les volées réalisées comptent
            if (countsInYieldAverage(vMet, vRounds, reel.volee_ratee)) {
              const bar = barOfRow(row);
              if (bar === '2.4m') { t.m24 += vMet; t.r24 += vRounds; }
              else if (bar === '1.8m') { t.m18 += vMet; t.r18 += vRounds; }
              addToBarTotals(t.byBar, bar, vMet, vRounds);
            }
            if (!reel.volee_ratee) addToTypeTotals(t.byType, advanceTypeOfRow(row), vMet, vRounds);
            const cell = activityCell(t, advanceTypeOfRow(row), barOfRow(row));
            cell.meters += vMet;
            if (reel.volee_ratee) cell.ratees += 1; else cell.rounds += vRounds;
            t.anfo += Number(reel.anfo || 0);
            t.tovex += Number(reel.tovex || 0);
          });
        });
        // Déblayage réel
        (prodDoc.postes[pKey]?.deblayage || []).forEach((row: any) => {
          const norm = normalizeSectorName(recordSectorOf(row, chantiers));
          if (!norm) return;
          const reel = row.reel || row || {};
          targets(norm).forEach(t => { t.realVol += Number(reel.volumeEstimated || 0); });
        });
      });
    }

    // Prévu du minage : règles n°14, n°16 et porte du métrage (lib/plannedReassignment) — registre scellé d'abord,
    // ligne par ligne (le prévu suit le chantier réalisé et son secteur ; une ligne vidée ne compte pas) ; sinon la fiche.
    POSTES.forEach(pKey => {
      plannedLinesOfPoste(prodDoc, planDoc, pKey).forEach(line => {
        const norm = normalizeSectorName(recordSectorOf(line.sectorRow, chantiers));
        if (!norm) return;
        const planRow = line.plan;
        targets(norm).forEach(t => {
          const pm = plannedMetersOfLine(line, advances);
          t.planMet += pm;
          // Le prévu suit le réalisé (règle n°14) : il se range sous le TYPE et la BARRE réalisés de la ligne, comme le tableau par type
          const typeRow = line.registerRow || planRow;
          const cell = activityCell(t, advanceTypeOfRow(typeRow), barOfRow(typeRow));
          cell.planRounds += plannedRoundsOfLine(line, Number(planRow.plannedRounds || 0));
          cell.planMeters += pm;
        });
      });
    });
    // Prévu du déblayage : fiche de planning ; à défaut, plan recopié dans le registre
    const planSource = planDoc?.postes ? planDoc : prodDoc;
    if (planSource?.postes) {
      POSTES.forEach(pKey => {
        // Déblayage prévu : registre scellé d'abord, ligne vidée retirée (décision de Yahya)
        (prodDoc?.postes || planDoc?.postes ? plannedDeblayageLinesOfPoste(prodDoc, planDoc, pKey) : []).forEach((planRow: any) => {
          const norm = normalizeSectorName(recordSectorOf({ plan: planRow, reel: planRow }, chantiers) || planRow.sectorGroup);
          if (!norm) return;
          targets(norm).forEach(t => { t.planVol += Number(planRow.volumeEstimated || 0); });
        });
      });
    }
  });

  const enrich = (s: SectorAgg): SectorStats => {
    const anfoTotal = s.anfo; // ANFO seul : Tovex et amorces ne sont jamais additionnés
    return {
      ...s,
      metSuccessRate: rateOf(s.realMet, s.planMet),
      volSuccessRate: rateOf(s.realVol, s.planVol),
      anfoTotal,
      // ANFO au mètre : sans l'ANFO des creusements divers (ils n'ont aucun mètre en face)
      specificAnfo: s.realMet > 0 ? s.ratioAnfo / s.realMet : 0
    };
  };
  return {
    sectors: [enrich(data['Imiter 1']), enrich(data['Imiter 2']), enrich(data['Imiter Est'])],
    bure: enrich(data['Bure'])
  };
}
