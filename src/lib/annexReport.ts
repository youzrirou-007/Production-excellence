/**
 * TRAVAUX ANNEXES — règle unique de lecture des lignes `postes[p].boulonnage[]` des registres.
 *
 * Chaque type a son propre total, jamais mélangé au métrage de minage :
 *  - Boulonnage / Soutènement : boulons, m² de grillage, trous des boulons ;
 *  - Sondage T28 : mètres de sondage (un sondage raté vaut 0 m) ;
 *  - Trou d'ancrage : trous, mètres = trous × longueur demandée (si la longueur est saisie) ;
 *  - Mise à disposition : heures (seulement si FAIT) ;
 *  - Relevage et rectification : pétards et explosifs (seulement si FAIT) ;
 *  - type ajouté dans Administration : compté en lignes et en heures (seulement si FAIT).
 */
import { readAnnexType, type BarType } from './operationTypes';

export type AnnexPosteKey = 'poste1' | 'poste2' | 'poste3';
const POSTES: AnnexPosteKey[] = ['poste1', 'poste2', 'poste3'];

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export interface AnnexTotals {
  /** Lignes par type (FAIT et NON FAIT). */
  lines: Record<string, number>;
  bolts: number;
  grillageM2: number;
  /** Trous des boulons (Boulonnage / Soutènement), à part des trous de minage. */
  boltHoles: number;
  sondageMeters: number;
  sondageRatees: number;
  anchorHoles: number;
  /** Mètres d'ancrage connus (lignes avec une longueur demandée). */
  anchorMeters: number;
  madHours: number;
  petards: number;
  amorces: number;
  tovex: number;
  anfo: number;
  /** Lignes NON FAIT (tous types). */
  nonFait: number;
}

export const emptyAnnexTotals = (): AnnexTotals => ({
  lines: {}, bolts: 0, grillageM2: 0, boltHoles: 0, sondageMeters: 0, sondageRatees: 0,
  anchorHoles: 0, anchorMeters: 0, madHours: 0, petards: 0, amorces: 0, tovex: 0, anfo: 0, nonFait: 0,
});

/** Lecture d'UNE ligne de travaux annexes (réel) ajoutée à un cumul. */
export function addAnnexRow(t: AnnexTotals, row: any, annexTypes?: readonly string[]): void {
  const reel = row?.reel || row || {};
  const plan = row?.plan || {};
  if (!(reel.chantierId || plan.chantierId)) return;
  const type = readAnnexType({ type: reel.type || plan.type }, annexTypes);
  t.lines[type] = (t.lines[type] || 0) + 1;
  const done = reel.done !== false;
  if (reel.done === false) t.nonFait += 1;
  switch (type) {
    case 'Boulonnage':
    case 'Soutènement':
      t.bolts += num(reel.realBolts);
      t.grillageM2 += num(reel.grillageQuantity);
      t.boltHoles += num(reel.realHoles);
      break;
    case 'Sondage T28':
      if (reel.volee_ratee === true) t.sondageRatees += 1;
      else t.sondageMeters += num(reel.realMeters);
      break;
    case "Trou d'ancrage": {
      const holes = num(reel.anchorHoles);
      t.anchorHoles += holes;
      const len = Number(reel.anchorLengthM);
      if (Number.isFinite(len) && len > 0) t.anchorMeters += holes * len;
      break;
    }
    case 'Mise à disposition':
      if (done) t.madHours += num(reel.hours);
      break;
    case 'Relevage et rectification':
      if (done) {
        t.petards += num(reel.petards);
        t.amorces += num(reel.amorces);
        t.tovex += num(reel.tovex);
        t.anfo += num(reel.anfo);
      }
      break;
    default:
      if (done) t.madHours += num(reel.hours);
  }
}

/** Totaux des travaux annexes d'une liste de registres (l'appelant filtre les registres scellés et la période). */
export function annexTotals(
  registers: any[],
  opts: { annexTypes?: readonly string[]; rowFilter?: (row: any, register: any) => boolean } = {},
): AnnexTotals {
  const t = emptyAnnexTotals();
  (registers || []).forEach(reg => {
    POSTES.forEach(pk => {
      (reg?.postes?.[pk]?.boulonnage || []).forEach((row: any) => {
        if (opts.rowFilter && !opts.rowFilter(row, reg)) return;
        addAnnexRow(t, row, opts.annexTypes);
      });
    });
  });
  const r = (n: number) => Math.round(n * 1e6) / 1e6;
  (Object.keys(t) as (keyof AnnexTotals)[]).forEach(k => { if (typeof t[k] === 'number') (t as any)[k] = r(t[k] as number); });
  return t;
}

/** Barre d'un trou d'ancrage (1,2 m par défaut). */
export const anchorBarOf = (row: any): BarType => ((row?.reel || row || {}).anchorBar as BarType) || '1.2m';

export interface SondageRef { id: string; name: string; target: number | null; reopenedAt?: string | null }

/**
 * Statut d'un sondage CALCULÉ (jamais écrit au scellement) : « terminé » s'il existe une ligne scellée de ce sondage
 * marquée « percé » ou « fini » après sa dernière réouverture (`reopenedAt`).
 */
export function sondageStatus(sondage: SondageRef, sealedRegisters: any[]): 'en_cours' | 'termine' {
  const after = (sondage.reopenedAt || '').slice(0, 10);
  let done = false;
  (sealedRegisters || []).forEach(reg => {
    const date = String(reg?.date || reg?.id || '').slice(0, 10);
    if (after && date <= after) return;
    POSTES.forEach(pk => {
      (reg?.postes?.[pk]?.boulonnage || []).forEach((row: any) => {
        const reel = row?.reel || {};
        if (reel.sondageId === sondage.id && (reel.sondageEnd === 'fini' || reel.sondageEnd === 'perce')) done = true;
      });
    });
  });
  return done ? 'termine' : 'en_cours';
}

/** Mètres réalisés d'un sondage (lignes non ratées), après sa dernière réouverture comprise : cumul total. */
export function sondageMetersOf(sondageId: string, sealedRegisters: any[]): number {
  let m = 0;
  (sealedRegisters || []).forEach(reg => {
    POSTES.forEach(pk => {
      (reg?.postes?.[pk]?.boulonnage || []).forEach((row: any) => {
        const reel = row?.reel || {};
        if (reel.sondageId === sondageId && reel.volee_ratee !== true) m += num(reel.realMeters);
      });
    });
  });
  return Math.round(m * 1e6) / 1e6;
}

/** Une ligne du tableau « Sondages T28 » d'un mois : chantier, sondage, mètres planifiés et réalisés. */
export interface SondageMonthRow {
  chantierId: string;
  chantierName: string;
  sondageId: string;
  sondageName: string;
  /** Mètres planifiés (plan de la ligne du registre ; une ligne sans mètres prévus compte 0). */
  planned: number;
  /** Mètres réalisés (sondages ratés : 0 m). */
  real: number;
  /** Lignes du mois et sondages ratés. */
  lines: number;
  ratees: number;
}

/**
 * Sondages T28 des registres donnés (l'appelant filtre les registres scellés du mois) : une ligne par sondage,
 * triée par chantier puis par numéro. Un sondage sans identifiant est regroupé sous « non choisi ».
 */
export function sondageMonthTable(registers: any[], chantierNameOf: (id: string) => string): SondageMonthRow[] {
  const m = new Map<string, SondageMonthRow>();
  (registers || []).forEach(reg => {
    POSTES.forEach(pk => {
      (reg?.postes?.[pk]?.boulonnage || []).forEach((row: any) => {
        const reel = row?.reel || {};
        const plan = row?.plan || {};
        if (readAnnexType({ type: reel.type || plan.type }, [String(reel.type || plan.type || '')]) !== 'Sondage T28') return;
        const chantierId = reel.chantierId || plan.chantierId || '';
        if (!chantierId) return;
        const sondageId = reel.sondageId || plan.sondageId || '';
        const key = `${chantierId}|${sondageId}`;
        const cur = m.get(key) || {
          chantierId, chantierName: chantierNameOf(chantierId) || chantierId,
          sondageId, sondageName: reel.sondageName || plan.sondageName || (sondageId ? sondageId : 'non choisi'),
          planned: 0, real: 0, lines: 0, ratees: 0,
        };
        cur.lines += 1;
        cur.planned = Math.round((cur.planned + num(plan.plannedMeters)) * 1e6) / 1e6;
        if (reel.volee_ratee === true) cur.ratees += 1;
        else cur.real = Math.round((cur.real + num(reel.realMeters)) * 1e6) / 1e6;
        m.set(key, cur);
      });
    });
  });
  return [...m.values()].sort((a, b) =>
    a.chantierName.localeCompare(b.chantierName, 'fr', { numeric: true }) || a.sondageName.localeCompare(b.sondageName, 'fr', { numeric: true }));
}
