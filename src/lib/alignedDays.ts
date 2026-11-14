import { getMonthPeriod, type ClosuresMap } from './closurePeriods';
import { planningIdForProductionDate } from './plannedMeterage';

/**
 * Jours d'analyse : pour chaque jour de production, le registre scellé (s'il existe) et la fiche de planning
 * qui l'a préparé (enregistrée sous la veille).
 *
 * UNE SEULE règle pour toutes les pages d'Analyse :
 * - jour : le jour choisi ;
 * - mois : la période de clôture du mois (Règle B — pas le mois calendaire) ;
 * - un jour sans registre scellé compte (en « prévu seul ») seulement s'il est PASSÉ : le planning du jour en cours
 *   ou des jours à venir ne doit jamais gonfler le prévu.
 */
export interface AlignedDay {
  prodDate: string;
  planDate: string;
  prodDoc: any | null;
  planDoc: any | null;
}

const isoDay = (y: number, m: number, d: number): string =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** Liste les jours 'YYYY-MM-DD' de start à end inclus (calcul UTC pur : aucun décalage d'heure possible). */
export function daysBetween(start: string, end: string): string[] {
  const ms = /^(\d{4})-(\d{2})-(\d{2})$/.exec(start || '');
  const me = /^(\d{4})-(\d{2})-(\d{2})$/.exec(end || '');
  if (!ms || !me) return [];
  const out: string[] = [];
  const cur = new Date(Date.UTC(Number(ms[1]), Number(ms[2]) - 1, Number(ms[3])));
  const last = Date.UTC(Number(me[1]), Number(me[2]) - 1, Number(me[3]));
  while (cur.getTime() <= last && out.length < 400) {
    out.push(isoDay(cur.getUTCFullYear(), cur.getUTCMonth() + 1, cur.getUTCDate()));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

export interface BuildAlignedDaysInput {
  /** 'range' : plage de dates libre (ex. « 30 derniers jours » de la page Analytique), de rangeStart à rangeEnd inclus. */
  reportType: 'day' | 'month' | 'range';
  filterDate?: string;
  filterMonth?: string;
  rangeStart?: string;
  rangeEnd?: string;
  closures?: ClosuresMap | null;
  productionDocs: any[];
  planningSheets: any[];
  todayStr: string;
}

export function buildAlignedDays({
  reportType, filterDate = '', filterMonth = '', rangeStart = '', rangeEnd = '', closures, productionDocs, planningSheets, todayStr
}: BuildAlignedDaysInput): AlignedDay[] {
  const productionMap = new Map<string, any>((productionDocs || []).map(d => [d.id, d]));
  const planningMap = new Map<string, any>((planningSheets || []).map(d => [d.id, d]));
  const out: AlignedDay[] = [];

  if (reportType === 'day') {
    const planDate = planningIdForProductionDate(filterDate);
    out.push({
      prodDate: filterDate,
      planDate,
      prodDoc: productionMap.get(filterDate) || null,
      planDoc: planningMap.get(planDate) || null
    });
    return out;
  }

  const span = reportType === 'range'
    ? { start: rangeStart, end: rangeEnd }
    : getMonthPeriod(filterMonth, closures);
  daysBetween(span.start, span.end).forEach(dateStr => {
    const planDate = planningIdForProductionDate(dateStr);
    const pDoc = productionMap.get(dateStr);
    const sDoc = planningMap.get(planDate);
    if (pDoc || (sDoc && dateStr < todayStr)) {
      out.push({ prodDate: dateStr, planDate, prodDoc: pDoc || null, planDoc: sDoc || null });
    }
  });
  return out;
}
