import { plannedTargetOfRegisterRow, plannedMetersOfRegisterRow } from './plannedReassignment';
import { recordSectorOf } from './sectorAggregates';
import { countsInYieldAverage } from './yieldClassification';
import { addToBarTotals, addToTypeTotals, advanceTypeOfRow, barOfRow, type BarTotalsMap, type TypeTotals } from './operationTypes';
import { plannedMeterageOf, planningIdForProductionDate, productionDateForPlanningId, type AdvanceSettings } from './plannedMeterage';
import { countedRealMeters } from './meterageGate';
import { readWagonsTarget } from './wagonsTarget';
import { isSealedRegister } from './registerStatus';

/**
 * Rapport consolidé journalier : modèle de données PARTAGÉ par l'écran et le PDF (mêmes chiffres partout).
 *
 * - Un registre n'est repris que s'il est SCELLÉ (`isSealedRegister`) ; un brouillon ou un modèle d'export du
 *   planning n'est jamais compté.
 * - Aucune ligne ne disparaît : les lignes dont le secteur n'est pas Imiter 1 / Imiter 2 / Imiter Est (ou Bure
 *   Imiter Est, compté avec Imiter Est) vont dans le groupe « Autres / Non Classés », comme dans le Registre Journalier.
 * - Les quantités réalisées viennent de `reel` uniquement (jamais recopiées du plan).
 */
export type PostKey = 'poste1' | 'poste2' | 'poste3';
export type SheetKey = 'minage' | 'deblayage' | 'extraction' | 'maintenance';

export const POST_KEYS: PostKey[] = ['poste1', 'poste2', 'poste3'];
export const POST_LABELS: Record<PostKey, string> = {
  poste1: 'Poste 1 (Matin)',
  poste2: 'Poste 2 (Après-midi)',
  poste3: 'Poste 3 (Nuit)',
};

export const SECTOR_OTHER = 'Autres / Non Classés';
/** Ordre d'affichage métier. */
export const REPORT_SECTORS: string[] = ['Imiter 2', 'Imiter 1', 'Imiter Est', SECTOR_OTHER];

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export const rowReel = (r: any): any => (r && (r.reel || r)) || {};
export const rowPlan = (r: any): any => (r && r.plan) || {};

/** Groupe d'affichage d'une ligne : un des trois secteurs, ou « Autres / Non Classés ». */
export function reportSectorOf(rec: any, chantiers: any[]): string {
  const s = String(recordSectorOf(rec, chantiers) || '').trim().toLowerCase();
  if (s === 'imiter 1' || s === 'imiter1') return 'Imiter 1';
  if (s === 'imiter 2' || s === 'imiter2') return 'Imiter 2';
  if (s === 'imiter est' || s === 'imiterest' || s.includes('imiter est') || s.includes('bure')) return 'Imiter Est';
  return SECTOR_OTHER;
}

/** Valeur d'un dictionnaire dont la clé est un nom de secteur (insensible à la casse et aux espaces). */
export function bySectorKey<T = any>(dict: Record<string, T> | null | undefined, sector: string): T | undefined {
  if (!dict) return undefined;
  const key = Object.keys(dict).find(k => k.toLowerCase().trim() === sector.toLowerCase().trim());
  return key !== undefined ? dict[key] : undefined;
}

export interface SectorBlock {
  sector: string;
  minage: any[];
  deblayage: any[];
  extraction: any[];
}

export interface PostBlock {
  key: PostKey;
  label: string;
  chiefName: string;
  chiefMatricule: string;
  sectorChefs: Record<string, any>;
  sectors: SectorBlock[];
  maintenance: any[];
}

/** Découpe un registre en postes, puis en secteurs (ordre métier), en gardant TOUTES les lignes. */
export function buildPostBlocks(
  doc: any,
  chantiers: any[],
  chantierName: (id: string) => string = id => id
): PostBlock[] {
  const sortByChantier = (rows: any[]) => [...rows].sort((a, b) => {
    const ia = rowReel(a).chantierId || rowPlan(a).chantierId || a?.chantierId || '';
    const ib = rowReel(b).chantierId || rowPlan(b).chantierId || b?.chantierId || '';
    return String(chantierName(ia)).toLowerCase().localeCompare(String(chantierName(ib)).toLowerCase());
  });

  return POST_KEYS.map(key => {
    const p = doc?.postes?.[key] || {};
    const sectors: SectorBlock[] = [];
    REPORT_SECTORS.forEach(sector => {
      // Règle n°16 (Yahya) : une ligne de minage prévue puis vidée au registre sort du rapport (ni réalisé, ni prévu, ni
      // ligne comptée) ; sa cause est dans « Explications » (Prévu non réalisé).
      const pick = (sheet: 'minage' | 'deblayage' | 'extraction') =>
        sortByChantier((Array.isArray(p[sheet]) ? p[sheet] : []).filter((r: any) =>
          r && !(sheet === 'minage' && plannedTargetOfRegisterRow(r) === null) && reportSectorOf(r, chantiers) === sector));
      const block: SectorBlock = { sector, minage: pick('minage'), deblayage: pick('deblayage'), extraction: pick('extraction') };
      if (block.minage.length + block.deblayage.length + block.extraction.length > 0) sectors.push(block);
    });
    return {
      key,
      label: POST_LABELS[key],
      chiefName: p.chiefName || '',
      chiefMatricule: p.chiefMatricule || '',
      sectorChefs: p.sectorChefs || {},
      sectors,
      maintenance: Array.isArray(p.maintenance) ? p.maintenance.filter(Boolean) : [],
    };
  });
}

// ─── Lecture des lignes ────────────────────────────────────────────────────────────────────────────

export const isFailedRound = (r: any): boolean => rowReel(r).volee_ratee === true;

/** Explosif réalisé d'une ligne de minage (réel uniquement). */
export const explosiveOf = (r: any, field: 'anfo' | 'tovex' | 'amorces'): number => {
  const reel = rowReel(r);
  if (field === 'amorces') return num(reel.amorces ?? reel.ammorces);
  return num(reel[field]);
};

export const wagonsActualOf = (r: any): number => num(rowReel(r).wagonsActual);

/** Objectif de wagons d'une ligne : celui de la ligne (réel, puis plan), à défaut l'objectif applicable à la date du registre. */
export const wagonsTargetOfRow = (r: any, fallback: number): number => {
  const fromReel = readWagonsTarget(r?.reel?.wagonsTarget);
  if (fromReel !== undefined) return fromReel;
  const fromPlan = readWagonsTarget(r?.plan?.wagonsTarget);
  if (fromPlan !== undefined) return fromPlan;
  const flat = readWagonsTarget(r?.wagonsTarget);
  return flat !== undefined ? flat : fallback;
};

// ─── Totaux ────────────────────────────────────────────────────────────────────────────────────────

export interface MinageTotals {
  rows: number;
  meterage: number;
  planMeterage: number;
  rounds: number;
  holes: number;
  failedRounds: number;
  anfo: number;
  tovex: number;
  amorces: number;
  /** Cumuls par barre : 1,8 m et 2,4 m ne sont JAMAIS mélangées dans une moyenne (toutes les barres dans `byBar`). */
  meterage18: number; rounds18: number; meterage24: number; rounds24: number;
  byBar: BarTotalsMap;
  byType: TypeTotals;
}

export const emptyMinageTotals = (): MinageTotals => ({
  rows: 0, meterage: 0, planMeterage: 0, rounds: 0, holes: 0, failedRounds: 0, anfo: 0, tovex: 0, amorces: 0,
  meterage18: 0, rounds18: 0, meterage24: 0, rounds24: 0, byBar: {}, byType: {},
});

export function totalsOfMinage(rows: any[], advances?: AdvanceSettings | null): MinageTotals {
  const t = emptyMinageTotals();
  (rows || []).forEach(r => {
    const reel = rowReel(r);
    // Porte du métrage : un creusement divers (payé au devis) et une volée ratée valent 0 m
    const m = countedRealMeters(r);
    const rd = num(reel.realRounds);
    t.rows += 1;
    t.meterage += m;
    // porte du métrage : une ligne réalisée (ou prévue) en creusement divers n'a jamais de mètres prévus
    t.planMeterage += plannedMetersOfRegisterRow(r, advances);
    t.rounds += rd;
    t.holes += num(reel.realHoles);
    if (isFailedRound(r)) t.failedRounds += 1;
    t.anfo += explosiveOf(r, 'anfo');
    t.tovex += explosiveOf(r, 'tovex');
    t.amorces += explosiveOf(r, 'amorces');
    if (countsInYieldAverage(m, rd, reel.volee_ratee)) {
      const bar = barOfRow(r);
      if (bar === '2.4m') { t.meterage24 += m; t.rounds24 += rd; }
      else if (bar === '1.8m') { t.meterage18 += m; t.rounds18 += rd; }
      addToBarTotals(t.byBar, bar, m, rd);
    }
    if (!reel.volee_ratee) addToTypeTotals(t.byType, advanceTypeOfRow(r), m, rd);
  });
  return t;
}

export interface DeblayageTotals { rows: number; godets: number; volume: number; planVolume: number }
export function totalsOfDeblayage(rows: any[]): DeblayageTotals {
  const t = { rows: 0, godets: 0, volume: 0, planVolume: 0 };
  (rows || []).forEach(r => {
    t.rows += 1;
    t.godets += num(rowReel(r).godets);
    t.volume += num(rowReel(r).volumeEstimated);
    // Une ligne prévue vidée (réel sans chantier) ne compte plus son volume prévu (décision de Yahya)
    const videe = !!String(rowPlan(r).chantierId || '').trim() && !String(rowReel(r).chantierId || '').trim()
      && !(num(rowReel(r).godets) > 0 || num(rowReel(r).volumeEstimated) > 0 || String(rowReel(r).driverMatricule || '').trim());
    if (!videe) t.planVolume += num(rowPlan(r).volumeEstimated);
  });
  return t;
}

export interface ExtractionTotals { rows: number; actual: number; target: number }
export function totalsOfExtraction(rows: any[], fallbackTarget: number): ExtractionTotals {
  const t = { rows: 0, actual: 0, target: 0 };
  (rows || []).forEach(r => {
    t.rows += 1;
    t.actual += wagonsActualOf(r);
    t.target += wagonsTargetOfRow(r, fallbackTarget);
  });
  return t;
}

export interface MaintenanceTotals { count: number; hours: number }
export function totalsOfMaintenance(rows: any[]): MaintenanceTotals {
  return {
    count: (rows || []).length,
    hours: (rows || []).reduce((s, r) => s + num(rowReel(r).hoursSpent), 0),
  };
}

export interface DayTotals {
  minage: MinageTotals;
  deblayage: DeblayageTotals;
  extraction: ExtractionTotals;
  maintenance: MaintenanceTotals;
}

/** Totaux de la journée (3 postes, tous secteurs). */
export function computeDayTotals(blocks: PostBlock[], advances: AdvanceSettings | null | undefined, fallbackWagonsTarget: number): DayTotals {
  const all = (pick: (s: SectorBlock) => any[]) => blocks.flatMap(b => b.sectors.flatMap(pick));
  return {
    minage: totalsOfMinage(all(s => s.minage), advances),
    deblayage: totalsOfDeblayage(all(s => s.deblayage)),
    extraction: totalsOfExtraction(all(s => s.extraction), fallbackWagonsTarget),
    maintenance: totalsOfMaintenance(blocks.flatMap(b => b.maintenance)),
  };
}

// ─── Calendrier de complétude & registres manquants ───────────────────────────────────────────────

export type CalendarStatus = 'scelle' | 'brouillon' | 'planned-missing' | 'planned' | 'empty';

const dateKeyOf = (d: any): string => String(d?.date || d?.id || '').substring(0, 10);

/** Index des documents de production par date de registre. */
export function indexByDate(docs: any[]): Map<string, any> {
  const m = new Map<string, any>();
  (docs || []).forEach(d => { const k = dateKeyOf(d); if (k) m.set(k, d); });
  return m;
}

/**
 * Statut d'un jour pour le calendrier de complétude.
 * La fiche de planning qui prépare le registre du jour D est enregistrée sous D-1 ; un jour planifié n'est
 * « manquant » qu'une fois PASSÉ (le registre du jour en cours ou à venir n'est pas encore dû).
 */
export function calendarDayStatus(
  dateStr: string,
  prodByDate: Map<string, any>,
  planningById: Map<string, any>,
  todayStr: string
): CalendarStatus {
  const prod = prodByDate.get(dateStr);
  if (isSealedRegister(prod)) return 'scelle';
  if (prod && prod.status === 'brouillon') return 'brouillon';
  const planned = planningById.has(planningIdForProductionDate(dateStr));
  if (planned) return dateStr < todayStr ? 'planned-missing' : 'planned';
  return 'empty';
}

export interface MissingRegister {
  planDate: string;
  prodDate: string;
  /** Un brouillon existe : le registre est commencé mais pas scellé. */
  draft: boolean;
}

/** Registres attendus (planning enregistré, jour passé) mais pas encore scellés — du plus récent au plus ancien. */
export function missingRegisters(planningSheets: any[], prodDocs: any[], todayStr: string): MissingRegister[] {
  const prodByDate = indexByDate(prodDocs);
  const out: MissingRegister[] = [];
  (planningSheets || []).forEach(plan => {
    const planDate = String(plan?.id || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(planDate)) return;
    const prodDate = productionDateForPlanningId(planDate);
    if (prodDate >= todayStr) return;
    const doc = prodByDate.get(prodDate);
    if (isSealedRegister(doc)) return;
    out.push({ planDate, prodDate, draft: !!doc && doc.status === 'brouillon' });
  });
  return out.sort((a, b) => b.prodDate.localeCompare(a.prodDate));
}
