/**
 * Page Chantiers — lecture par type d'activité (décision de Yahya, 4 déc. 2026).
 *
 * Le métrage du mois = minage (Avancement + Cheminée) + Sondage T28, comme l'Espace DT. Un creusement divers (DF, niches…)
 * est payé au devis : il n'a jamais de mètres et n'est pas lu ici (porte du métrage, décision de Yahya) ; il a sa page.
 * Les registres scellés et les fiches de planification sont lus une fois en lignes typées (réalisé et prévu),
 * puis cumulés par type, par barre et par jour. Rien n'est filtré : volées à 0 m et ratées sont comptées.
 * Le sondage T28 ne se planifie jamais en mètres : il n'a pas de prévu.
 */
import { plannedLinesOfPoste, plannedMetersOfLine, plannedLineNames, plannedRoundsOfLine, plannedDaysOf } from './plannedReassignment';
import { advanceTypeOfRow, readAnnexType, type AdvanceType, type BarType } from './operationTypes';
import { findChantierForRow, rowReal } from './chantierProgress';
import { plannedMeterageOf, productionDateForPlanningId, type AdvanceSettings } from './plannedMeterage';
import { countedRealMeters, isCreusementDivers } from './meterageGate';

export type ActivityKind = AdvanceType | 'Sondage T28';
export type ActivityFilter = 'all' | ActivityKind;
export const ACTIVITY_KINDS: ActivityKind[] = ['Avancement', 'Cheminée', 'Creusement divers', 'Sondage T28'];
/** Boutons de la courbe : « Tout » = Avancement + Cheminée + Sondage T28 ; jamais de bouton « Creusement divers » (payé au devis). */
export const ACTIVITY_FILTERS: ActivityFilter[] = ['all', ...ACTIVITY_KINDS.filter(k => k !== 'Creusement divers')];
export const ACTIVITY_LABEL: Record<ActivityFilter, string> = {
  all: 'Tout', 'Avancement': 'Avancement', 'Cheminée': 'Cheminée', 'Creusement divers': 'Creusement divers', 'Sondage T28': 'Sondage T28',
};
/** Couleur de repère de chaque type (mêmes teintes que les cadrans de l'Espace DT). */
export const ACTIVITY_COLOR: Record<ActivityKind, string> = {
  'Avancement': '#B8860B', 'Cheminée': '#4F6D8F', 'Creusement divers': '#9C6B30', 'Sondage T28': '#7A5CA8',
};

export interface RealLine { chantierId: string; date: string; kind: ActivityKind; bar: BarType | null; meters: number; rounds: number; ratee: boolean }
export interface PlanLine { chantierId: string; date: string; kind: AdvanceType; bar: BarType | null; rounds: number; meters: number }
export interface ActivityLines { real: RealLine[]; plan: PlanLine[] }

const POSTES = ['poste1', 'poste2', 'poste3'] as const;
const dateOfDoc = (doc: any): string => String(doc?.date || String(doc?.id || '').split('_').pop() || '').substring(0, 10);

export const matchesFilter = (kind: ActivityKind, f: ActivityFilter): boolean => f === 'all' || f === kind;

export function collectActivity(
  prodDocs: any[],
  planningSheets: any[],
  chantiers: any[],
  opts: { advances: AdvanceSettings | null; today: string },
): ActivityLines {
  const real: RealLine[] = [];
  const plan: PlanLine[] = [];
  const sealedDates = new Set<string>();
  const docByDate = new Map<string, any>();

  (prodDocs || []).forEach(doc => {
    const date = dateOfDoc(doc);
    sealedDates.add(date);
    docByDate.set(date, doc);
    POSTES.forEach(pk => {
      (doc?.postes?.[pk]?.minage || []).forEach((row: any) => {
        const r = rowReal(row);
        if (r.isDF) return; // porte du métrage : un creusement divers est payé au devis (page « Creusements divers »)
        const c = findChantierForRow(chantiers, r.chantierId, r.chantierNames, date);
        if (!c) return;
        const meters = countedRealMeters(row);
        real.push({ chantierId: c.id, date, kind: advanceTypeOfRow(row), bar: r.bar, meters, rounds: r.rounds, ratee: r.isRatee });
      });
      (doc?.postes?.[pk]?.boulonnage || []).forEach((row: any) => {
        const reel = row?.reel || row || {};
        const p = row?.plan || {};
        if (readAnnexType({ type: reel.type || p.type }) !== 'Sondage T28') return;
        const c = findChantierForRow(chantiers, reel.chantierId || p.chantierId || row?.chantierId, [reel.chantierName, p.chantierName, row?.chantierName], date);
        if (!c) return;
        const ratee = reel.volee_ratee === true;
        real.push({ chantierId: c.id, date, kind: 'Sondage T28', bar: null, meters: ratee ? 0 : Number(reel.realMeters || 0) || 0, rounds: 0, ratee });
      });
    });
  });

  // Prévu : jour de production scellé ou déjà passé (un planning à venir n'est pas un retard).
  // Règles n°14, n°16 et porte du métrage (lib/plannedReassignment) : registre scellé d'abord, ligne par ligne ;
  // prévu A parti sur B → B ; ligne vidée → prévu et volée ne comptent nulle part.
  // Constat 2 : jours des fiches + registres scellés sans fiche (même source que toutes les pages)
  plannedDaysOf(planningSheets, docByDate, productionDateForPlanningId).forEach(({ prodDate, sheet }) => {
    if (!sealedDates.has(prodDate) && prodDate >= opts.today) return;
    POSTES.forEach(pk => {
      plannedLinesOfPoste(docByDate.get(prodDate), sheet, pk).forEach(line => {
        const p = line.plan;
        // porte du métrage : un creusement divers (prévu ou réalisé) n'est pas dans l'activité au mètre
        if (isCreusementDivers(line.registerRow || p)) return;
        const c = findChantierForRow(chantiers, line.chantierId, plannedLineNames(line), prodDate);
        if (!c) return;
        const meters = plannedMetersOfLine(line, opts.advances);
        const rounds = plannedRoundsOfLine(line, Number(p.plannedRounds || 0) || 0);
        if (meters <= 0 && rounds <= 0) return;
        // Le prévu suit le réalisé (règle n°14) : type et barre réalisés de la ligne du registre, sinon ceux du plan
        const typeRow = line.registerRow || p;
        plan.push({ chantierId: c.id, date: prodDate, kind: advanceTypeOfRow(typeRow), bar: rowReal(typeRow).bar, rounds, meters });
      });
    });
  });
  return { real, plan };
}

export interface KindTotal {
  kind: ActivityKind; bar: BarType | null;
  rounds: number; ratees: number; meters: number; planRounds: number; planMeters: number;
  /** Mètres ÷ volées réalisées (zéros compris) ; `null` = aucune volée (et toujours pour le sondage). */
  avg: number | null;
}
export interface PeriodTotals { rows: KindTotal[]; total: { meters: number; rounds: number; ratees: number; planMeters: number } }

const BAR_ORDER: (BarType | null)[] = ['0.8m', '1.2m', '1.6m', '1.8m', '2.4m', null];

export function totalsByKind(lines: ActivityLines, inPeriod: (date: string) => boolean, keep: (chantierId: string) => boolean = () => true): PeriodTotals {
  const map = new Map<string, KindTotal>();
  const cell = (kind: ActivityKind, bar: BarType | null) => {
    const key = `${kind}|${bar || '-'}`;
    let c = map.get(key);
    if (!c) { c = { kind, bar, rounds: 0, ratees: 0, meters: 0, planRounds: 0, planMeters: 0, avg: null }; map.set(key, c); }
    return c;
  };
  lines.real.forEach(l => {
    if (!inPeriod(l.date) || !keep(l.chantierId)) return;
    const c = cell(l.kind, l.kind === 'Sondage T28' ? null : l.bar);
    c.meters += l.meters;
    if (l.ratee) c.ratees += 1; else c.rounds += l.rounds;
  });
  lines.plan.forEach(l => {
    if (!inPeriod(l.date) || !keep(l.chantierId)) return;
    const c = cell(l.kind, l.bar);
    c.planRounds += l.rounds; c.planMeters += l.meters;
  });
  const rows = [...map.values()]
    .map(c => ({ ...c, avg: c.kind !== 'Sondage T28' && c.rounds > 0 ? c.meters / c.rounds : null }))
    .sort((a, b) => ACTIVITY_KINDS.indexOf(a.kind) - ACTIVITY_KINDS.indexOf(b.kind) || BAR_ORDER.indexOf(a.bar) - BAR_ORDER.indexOf(b.bar));
  const total = rows.reduce((t, r) => ({ meters: t.meters + r.meters, rounds: t.rounds + r.rounds, ratees: t.ratees + r.ratees, planMeters: t.planMeters + r.planMeters }),
    { meters: 0, rounds: 0, ratees: 0, planMeters: 0 });
  return { rows, total };
}

/** Mètres réalisés et prévus par jour (ou par clé de période via `keyOf`) pour un filtre de type. */
export function dailyByKind(
  lines: ActivityLines, keys: string[], filter: ActivityFilter,
  keyOf: (date: string) => string | null = d => d, keep: (chantierId: string) => boolean = () => true,
): { key: string; real: number; planned: number }[] {
  const real = new Map<string, number>(); const planned = new Map<string, number>();
  lines.real.forEach(l => {
    if (!matchesFilter(l.kind, filter) || !keep(l.chantierId)) return;
    const k = keyOf(l.date); if (k) real.set(k, (real.get(k) || 0) + l.meters);
  });
  lines.plan.forEach(l => {
    if (!matchesFilter(l.kind, filter) || !keep(l.chantierId)) return;
    const k = keyOf(l.date); if (k) planned.set(k, (planned.get(k) || 0) + l.meters);
  });
  return keys.map(key => ({ key, real: real.get(key) || 0, planned: planned.get(key) || 0 }));
}

/** Mètres par chantier pour un filtre (tableau, cercle par secteur). */
export function metersByChantier(lines: ActivityLines, inPeriod: (date: string) => boolean, filter: ActivityFilter): Map<string, { real: number; planned: number; kinds: Set<ActivityKind>; sondage: number }> {
  const out = new Map<string, { real: number; planned: number; kinds: Set<ActivityKind>; sondage: number }>();
  const get = (id: string) => { let v = out.get(id); if (!v) { v = { real: 0, planned: 0, kinds: new Set(), sondage: 0 }; out.set(id, v); } return v; };
  lines.real.forEach(l => {
    if (!inPeriod(l.date) || !matchesFilter(l.kind, filter)) return;
    const v = get(l.chantierId); v.real += l.meters; v.kinds.add(l.kind);
    if (l.kind === 'Sondage T28') v.sondage += l.meters;
  });
  lines.plan.forEach(l => {
    if (!inPeriod(l.date) || !matchesFilter(l.kind, filter)) return;
    const v = get(l.chantierId); v.planned += l.meters; v.kinds.add(l.kind);
  });
  return out;
}
