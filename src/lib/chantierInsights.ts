/**
 * LECTURES AVANCÉES D'UN CHANTIER — fonctions pures, sans Firestore.
 *
 * Toutes partent des lignes de minage des registres SCELLÉS déjà rattachées au chantier (voir la page Chantiers).
 * Rien n'est inventé : quand les données ne suffisent pas, la fonction le dit (statut « insufficient », valeur null).
 *
 *  - ruban de galerie (segments par jour de tir, arrêts, volées ratées) ;
 *  - date de fin estimée au rythme réel des derniers jours ;
 *  - date à laquelle l'objectif a été atteint ;
 *  - alertes « à surveiller » (inactivité, volées ratées répétées, rendement en baisse) ;
 *  - répartitions par poste et par mineur ;
 *  - séries mensuelles.
 */
import type { VoleeRecord } from '../pages/TechniqueMiniere/ChantierVoleeModal';
import { countsInMeterRatios } from './meterageGate';
import { addToBarTotals, ALL_BARS, type BarTotalsMap, type BarType } from './operationTypes';

// ───────────────────────────── dates (UTC pur, jamais de décalage de fuseau) ─────────────────────────────
const toUtc = (d: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || '');
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN;
};
const fromUtc = (ms: number) => new Date(ms).toISOString().substring(0, 10);
export const addDays = (d: string, n: number): string => fromUtc(toUtc(d) + n * 86400000);
export const diffDays = (a: string, b: string): number => Math.round((toUtc(a) - toUtc(b)) / 86400000);
export const addMonths = (d: string, n: number): string => {
  const t = new Date(toUtc(d));
  const day = t.getUTCDate();
  t.setUTCDate(1);
  t.setUTCMonth(t.getUTCMonth() + n);
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(day, last));
  return fromUtc(t.getTime());
};
/** Lundi de la semaine d'une date. */
const mondayOf = (d: string): string => {
  const wd = new Date(toUtc(d)).getUTCDay(); // 0 = dimanche
  return addDays(d, -((wd + 6) % 7));
};

const shot = (r: VoleeRecord) => r.realRounds > 0 && r.realMeterage > 0;

// ───────────────────────────── ruban de galerie ─────────────────────────────
export interface RibbonDay {
  date: string;
  meters: number;
  rounds18: number;
  rounds24: number;
  meters18: number;
  meters24: number;
  /** Volées et mètres par barre (toutes barres, cheminée comprise). */
  byBar: BarTotalsMap;
  shifts: string[];
  miners: string[];
  /** Position (m) du front AVANT ce jour de tir. */
  from: number;
  /** Position (m) du front APRÈS ce jour de tir. */
  to: number;
}
export interface RibbonStop { afterDate: string; beforeDate: string; days: number; at: number }
export interface RibbonFailed { date: string; at: number }
export interface RibbonData {
  days: RibbonDay[];
  stops: RibbonStop[];
  failed: RibbonFailed[];
  total: number;
  objective: number;
  /** Longueur dessinée : objectif, ou métrage réel s'il le dépasse. */
  scale: number;
}

export function buildRibbon(records: VoleeRecord[], failedDates: string[], objective: number, stopDays: number): RibbonData {
  const byDate = new Map<string, RibbonDay>();
  records.forEach(r => {
    if (!shot(r)) return;
    const d = r.date.substring(0, 10);
    const day = byDate.get(d) || { date: d, meters: 0, rounds18: 0, rounds24: 0, meters18: 0, meters24: 0, byBar: {}, shifts: [], miners: [], from: 0, to: 0 };
    day.meters += r.realMeterage;
    if (r.barType === '2.4m') { day.rounds24 += r.realRounds; day.meters24 += r.realMeterage; }
    else if (r.barType === '1.8m') { day.rounds18 += r.realRounds; day.meters18 += r.realMeterage; }
    addToBarTotals(day.byBar, r.barType, r.realMeterage, r.realRounds);
    if (r.shift && !day.shifts.includes(r.shift)) day.shifts.push(r.shift);
    if (r.minerName && !day.miners.includes(r.minerName)) day.miners.push(r.minerName);
    byDate.set(d, day);
  });
  const days = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  let cum = 0;
  days.forEach(d => { d.shifts.sort(); d.from = cum; cum += d.meters; d.to = cum; });

  const stops: RibbonStop[] = [];
  for (let i = 1; i < days.length; i++) {
    const gap = diffDays(days[i].date, days[i - 1].date) - 1; // jours sans tir entre deux jours de tir
    if (gap >= stopDays) stops.push({ afterDate: days[i - 1].date, beforeDate: days[i].date, days: gap, at: days[i - 1].to });
  }

  // Une volée ratée se place au front du jour (après les tirs réussis de ce jour-là)
  const failed: RibbonFailed[] = failedDates
    .map(fd => fd.substring(0, 10))
    .filter(Boolean)
    .map(fd => {
      let at = 0;
      for (const d of days) { if (d.date <= fd) at = d.to; else break; }
      return { date: fd, at };
    });

  const obj = Number(objective) || 0;
  return { days, stops, failed, total: cum, objective: obj, scale: Math.max(obj, cum) || 1 };
}

// ───────────────────────────── objectif atteint ─────────────────────────────
/** Premier jour où le cumul réel a atteint l'objectif (null s'il ne l'est pas). */
export function objectiveReachedDate(records: VoleeRecord[], objective: number): string | null {
  const obj = Number(objective) || 0;
  if (obj <= 0) return null;
  const rib = buildRibbon(records, [], obj, 9999);
  const day = rib.days.find(d => d.to >= obj - 1e-9);
  return day ? day.date : null;
}

// ───────────────────────────── fin estimée ─────────────────────────────
export type FinishEstimate =
  | { status: 'done' }
  | { status: 'no-objective' }
  | { status: 'insufficient'; activeDays: number; minActiveDays: number; windowDays: number }
  | {
      status: 'ok';
      finish: string;
      daysLeft: number;
      remaining: number;
      windowMeters: number;
      activeDays: number;
      windowDays: number;
      /** Mètres par jour CALENDAIRE (jours sans tir compris) : c'est le rythme réel du chantier. */
      pacePerDay: number;
      plannedEnd: string | null;
      /** Semaines d'écart avec la fin prévue (positif = en retard), null sans durée prévue. */
      weeksVsPlanned: number | null;
    };

export function estimateFinish(
  records: VoleeRecord[],
  objective: number,
  refDate: string,
  opts: { windowDays?: number; minActiveDays?: number; startDate?: string; durationMonths?: number } = {}
): FinishEstimate {
  const windowDays = opts.windowDays ?? 30;
  const minActiveDays = opts.minActiveDays ?? 10;
  const obj = Number(objective) || 0;
  if (obj <= 0) return { status: 'no-objective' };
  const total = records.reduce((a, r) => a + (shot(r) ? r.realMeterage : 0), 0);
  const remaining = obj - total;
  if (remaining <= 0) return { status: 'done' };

  const from = addDays(refDate, -(windowDays - 1));
  const win = records.filter(r => shot(r) && r.date >= from && r.date <= refDate);
  const windowMeters = win.reduce((a, r) => a + r.realMeterage, 0);
  const activeDays = new Set(win.map(r => r.date.substring(0, 10))).size;
  if (activeDays < minActiveDays || windowMeters <= 0) return { status: 'insufficient', activeDays, minActiveDays, windowDays };

  const pacePerDay = windowMeters / windowDays;
  const daysLeft = Math.ceil(remaining / pacePerDay);
  const finish = addDays(refDate, daysLeft);
  const plannedEnd = opts.startDate && opts.durationMonths && opts.durationMonths > 0 ? addMonths(opts.startDate, opts.durationMonths) : null;
  const weeksVsPlanned = plannedEnd ? Math.round(diffDays(finish, plannedEnd) / 7) : null;
  return { status: 'ok', finish, daysLeft, remaining, windowMeters, activeDays, windowDays, pacePerDay, plannedEnd, weeksVsPlanned };
}

// ───────────────────────────── alertes « à surveiller » ─────────────────────────────
export interface AlertSettings { inactiveDays: number; failedCount: number; failedWindowDays: number }
export const DEFAULT_ALERT_SETTINGS: AlertSettings = { inactiveDays: 4, failedCount: 2, failedWindowDays: 7 };

export function readAlertSettings(platformSettings: any): AlertSettings {
  const n = (v: any, d: number) => (Number(v) >= 1 ? Math.round(Number(v)) : d);
  return {
    inactiveDays: n(platformSettings?.chantierAlertInactiveDays, DEFAULT_ALERT_SETTINGS.inactiveDays),
    failedCount: n(platformSettings?.chantierAlertFailedCount, DEFAULT_ALERT_SETTINGS.failedCount),
    failedWindowDays: n(platformSettings?.chantierAlertFailedWindowDays, DEFAULT_ALERT_SETTINGS.failedWindowDays),
  };
}

export type ChantierAlert =
  | { kind: 'inactive'; days: number; lastDate: string | null }
  | { kind: 'failed'; count: number; windowDays: number }
  | { kind: 'decline'; bar: BarType; weeks: Array<{ monday: string; avg: number }> };

/**
 * Alertes d'un chantier OUVERT, à la date de référence = dernier registre scellé (jamais « aujourd'hui » :
 * un registre pas encore scellé ne doit pas faire croire à un arrêt).
 */
export function chantierAlerts(
  records: VoleeRecord[],
  failedDates: string[],
  refDate: string,
  startDate: string,
  s: AlertSettings
): ChantierAlert[] {
  const out: ChantierAlert[] = [];
  if (!refDate) return out;

  // 1. Inactivité — une volée de creusement divers (0 m, payée au devis) est bien un jour de travail
  const worked = records.filter(r => (shot(r) || (!countsInMeterRatios(r) && r.realRounds > 0)) && r.date <= refDate);
  const lastDate = worked.reduce<string | null>((m, r) => (!m || r.date > m ? r.date.substring(0, 10) : m), null);
  const since = lastDate || startDate;
  if (since && since <= refDate) {
    const days = diffDays(refDate, since);
    if (days >= s.inactiveDays) out.push({ kind: 'inactive', days, lastDate });
  }

  // 2. Volées ratées répétées
  const from = addDays(refDate, -(s.failedWindowDays - 1));
  const nFailed = failedDates.filter(d => d >= from && d <= refDate).length;
  if (nFailed >= s.failedCount) out.push({ kind: 'failed', count: nFailed, windowDays: s.failedWindowDays });

  // 3. Rendement en baisse 3 semaines de suite (4 semaines complètes avant la semaine du registre de référence)
  const curMonday = mondayOf(refDate);
  const mondays = [4, 3, 2, 1].map(k => addDays(curMonday, -7 * k));
  const inWeek = (r: VoleeRecord, m: string) => r.date >= m && r.date <= addDays(m, 6);
  // Barre dominante des 4 semaines (celle qui a le plus de volées) ; les barres ne sont jamais mélangées.
  // Seules les volées avec des mètres comptent (jamais un creusement divers : 0 m, payé au devis).
  const shots = records.filter(r => shot(r) && r.date <= refDate);
  const roundsByBar: BarTotalsMap = {};
  shots.filter(r => r.date >= mondays[0]).forEach(r => addToBarTotals(roundsByBar, r.barType, r.realMeterage, r.realRounds));
  const bar: BarType | null = ALL_BARS.reduce<BarType | null>((best, b) => ((roundsByBar[b]?.rounds || 0) > (best ? roundsByBar[best]?.rounds || 0 : 0) ? b : best), null);
  const weeks = mondays.map(m => {
    const w = shots.filter(r => inWeek(r, m) && !!bar && r.barType === bar);
    const rounds = w.reduce((a, r) => a + r.realRounds, 0);
    const meters = w.reduce((a, r) => a + r.realMeterage, 0);
    return { monday: m, avg: rounds > 0 ? meters / rounds : NaN };
  });
  if (bar && weeks.every(w => isFinite(w.avg)) && weeks[0].avg > weeks[1].avg && weeks[1].avg > weeks[2].avg && weeks[2].avg > weeks[3].avg) {
    out.push({ kind: 'decline', bar, weeks });
  }
  return out;
}

// ───────────────────────────── répartitions ─────────────────────────────
export interface ShareRow { key: string; label: string; meters: number; rounds: number }

export function byShift(records: VoleeRecord[]): ShareRow[] {
  const m = new Map<string, ShareRow>();
  records.forEach(r => {
    if (!shot(r)) return;
    const k = r.shift || '—';
    const row = m.get(k) || { key: k, label: k, meters: 0, rounds: 0 };
    row.meters += r.realMeterage; row.rounds += r.realRounds;
    m.set(k, row);
  });
  return Array.from(m.values()).sort((a, b) => a.key.localeCompare(b.key));
}

/** Mineurs inscrits sur les lignes tirées (matricule d'abord, nom sinon). Les lignes sans mineur sont regroupées à part. */
export function byMiner(records: VoleeRecord[]): ShareRow[] {
  const m = new Map<string, ShareRow>();
  records.forEach(r => {
    if (!shot(r)) return;
    const k = (r.minerMatricule || '').trim() || (r.minerName || '').trim().toUpperCase() || '__none__';
    const label = r.minerName || (k === '__none__' ? 'Mineur non renseigné' : k);
    const row = m.get(k) || { key: k, label, meters: 0, rounds: 0 };
    row.meters += r.realMeterage; row.rounds += r.realRounds;
    m.set(k, row);
  });
  return Array.from(m.values()).sort((a, b) => (a.key === '__none__' ? 1 : b.key === '__none__' ? -1 : b.meters - a.meters));
}

// ───────────────────────────── séries mensuelles ─────────────────────────────
/** `ratioAnfo` = ANFO des volées comptées au mètre (porte du métrage : jamais un creusement divers), pour l'ANFO au mètre. */
export interface MonthPoint { month: string; meters: number; rounds18: number; rounds24: number; meters18: number; meters24: number; byBar: BarTotalsMap; ratioAnfo: number }

export function monthlySeries(records: VoleeRecord[], months: string[], monthKeyOf: (date: string) => string): MonthPoint[] {
  const map = new Map<string, MonthPoint>(months.map(mk => [mk, { month: mk, meters: 0, rounds18: 0, rounds24: 0, meters18: 0, meters24: 0, byBar: {}, ratioAnfo: 0 }]));
  records.forEach(r => {
    const p = map.get(monthKeyOf(r.date));
    if (!p) return;
    if (countsInMeterRatios(r)) p.ratioAnfo += r.anfo || 0;
    if (!shot(r)) return;
    p.meters += r.realMeterage;
    if (r.barType === '2.4m') { p.rounds24 += r.realRounds; p.meters24 += r.realMeterage; }
    else if (r.barType === '1.8m') { p.rounds18 += r.realRounds; p.meters18 += r.realMeterage; }
    addToBarTotals(p.byBar, r.barType, r.realMeterage, r.realRounds);
  });
  return months.map(mk => map.get(mk)!);
}

/** Tendance d'un mois sur le précédent : ±5 % = stable. */
export const trendOf = (prev: number, last: number): 'up' | 'down' | 'flat' | null => {
  if (prev <= 0 && last <= 0) return null;
  if (prev <= 0) return 'up';
  const d = (last - prev) / prev;
  return d >= 0.05 ? 'up' : d <= -0.05 ? 'down' : 'flat';
};
