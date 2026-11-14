/**
 * MOTEUR UNIQUE des alertes opérationnelles (forage, explosifs, présence).
 *
 * Utilisé par le Centre d'Alertes de l'Analyse ET par l'Espace DT : les deux écrans affichent les mêmes alertes,
 * calculées avec les mêmes règles. Il ne lit que les registres SCELLÉS qu'on lui donne (jamais un brouillon) et
 * uniquement les fiches de planning qu'on lui donne : le périmètre (période choisie ou tout l'historique) est
 * décidé par l'appelant.
 */
import { format, parseISO } from 'date-fns';
import { avgPerRound, countsInYieldAverage, classifyYield, barLabel, YIELD_THRESHOLDS } from './yieldClassification';
import { planningIdForProductionDate, type AdvanceSettings } from './plannedMeterage';
import { findChantierForRow, rowReal, computeChantierPlanVsReal } from './chantierProgress';
import { docDateOf } from './wagonsTarget';
import { toFixedFr, fmtNum } from './formatNumber';

export type AlertType = 'red' | 'amber' | 'blue';
export type AlertCategory = 'FORAGE' | 'DÉBLAYAGE' | 'EXTRACTION' | 'MAINTENANCE' | 'ÉNERGIE' | 'RH' | 'GLOBAL';

export interface AlertItem {
  id: string;
  type: AlertType;
  title: string;
  message: string;
  category: AlertCategory;
  metric: string;
  deviation?: string;
}

/**
 * Seuil unique de la zone ROUGE d'un taux de réalisation (réel ÷ prévu) : en dessous de 80 %.
 * Vert à 100 % et plus, orange de 80 à 99 %. Les barres, les badges et les alertes utilisent ce même seuil.
 */
export const RED_BELOW_PCT = 80;

export const severityOrder: Record<AlertType, number> = { red: 0, amber: 1, blue: 2 };

const GALLERY_LABELS: Record<string, string> = { '9m2': '9 m²', '12m2': '12 m²' };

export interface OperationalAlertsInput {
  /** Registres de production SCELLÉS du périmètre analysé. */
  sealedDocs: any[];
  /** Fiches de planning du périmètre (la fiche du jour D est enregistrée sous D-1). */
  planningSheets: any[];
  chantiers: any[];
  advances?: AdvanceSettings | null;
  /** Date du jour d'après l'horloge serveur, 'yyyy-MM-dd'. */
  todayStr: string;
}

interface ChantierSpec {
  meters: number;
  explosives: number;
  m18: number;
  r18: number;
  m24: number;
  r24: number;
}

const dateFr = (iso: string): string => {
  try {
    return format(parseISO(iso), 'dd/MM/yyyy');
  } catch {
    return iso;
  }
};

export function generateOperationalAlerts({ sealedDocs, planningSheets, chantiers, advances, todayStr }: OperationalAlertsInput): AlertItem[] {
  const list: AlertItem[] = [];
  if (!sealedDocs || sealedDocs.length === 0) return list;

  const POSTES = ['poste1', 'poste2', 'poste3'];
  // Un chantier clôturé ne génère plus d'alerte
  const closedIds = new Set(chantiers.filter(c => c.status === 'fermé').map(c => c.id));
  const chantierById = new Map<string, any>(chantiers.map(c => [c.id, c]));
  const nameOf = (id: string) => chantierById.get(id)?.name || id;

  // A. Cumuls par chantier et moyennes du périmètre
  const specs: Record<string, ChantierSpec> = {};
  // Cumuls par barre : 1.8m et 2.4m ne sont jamais mélangées dans une moyenne
  let overallM18 = 0, overallR18 = 0, overallM24 = 0, overallR24 = 0;
  // Explosifs spécifiques : on compare un chantier aux chantiers du MÊME gabarit (une galerie de 12 m² consomme plus qu'une de 9 m²)
  const gabaritTotals: Record<string, { meters: number; explosives: number }> = {};
  const gabaritOf = (cid: string): string => chantierById.get(cid)?.galleryType || 'inconnu';

  sealedDocs.forEach(pDoc => {
    const date = docDateOf(pDoc) || String(pDoc.id);
    POSTES.forEach(pKey => {
      (pDoc.postes?.[pKey]?.minage || []).forEach((row: any) => {
        const r = rowReal(row);
        const c = findChantierForRow(chantiers, r.chantierId, r.chantierNames, date);
        if (!c) return;
        if (!specs[c.id]) specs[c.id] = { meters: 0, explosives: 0, m18: 0, r18: 0, m24: 0, r24: 0 };
        const sp = specs[c.id];
        const explosives = r.anfo + r.tovex;
        sp.meters += r.meters;
        sp.explosives += explosives;
        if (countsInYieldAverage(r.meters, r.rounds, r.isRatee)) {
          if (r.bar === '2.4m') {
            sp.m24 += r.meters; sp.r24 += r.rounds; overallM24 += r.meters; overallR24 += r.rounds;
          } else {
            sp.m18 += r.meters; sp.r18 += r.rounds; overallM18 += r.meters; overallR18 += r.rounds;
          }
        }
        const g = gabaritOf(c.id);
        if (!gabaritTotals[g]) gabaritTotals[g] = { meters: 0, explosives: 0 };
        gabaritTotals[g].meters += r.meters;
        gabaritTotals[g].explosives += explosives;
      });
    });
  });

  const overallAvgYield18 = avgPerRound(overallM18, overallR18) ?? 0;
  const overallAvgYield24 = avgPerRound(overallM24, overallR24) ?? 0;

  // B. ANOMALIES

  // 1. Surconsommation d'explosifs : plus de 25 % au-dessus de la moyenne des chantiers de même gabarit
  Object.keys(specs).forEach(cId => {
    if (closedIds.has(cId)) return;
    const sp = specs[cId];
    if (sp.meters <= 5) return;
    const g = gabaritOf(cId);
    const gt = gabaritTotals[g];
    const groupAvg = gt && gt.meters > 0 ? gt.explosives / gt.meters : 0;
    const specExp = sp.explosives / sp.meters;
    if (groupAvg > 0 && specExp > groupAvg * 1.25) {
      const pct = ((specExp - groupAvg) / groupAvg) * 100;
      const groupLabel = GALLERY_LABELS[g] ? `les galeries de ${GALLERY_LABELS[g]}` : 'l\'ensemble des chantiers';
      list.push({
        id: `exp-${cId}`,
        type: 'red',
        title: "SURCONSOMMATION D'EXPLOSIFS",
        message: `Le chantier "${nameOf(cId)}" consomme ${toFixedFr(specExp, 1)} kg d'explosifs par mètre foré, contre une moyenne de ${toFixedFr(groupAvg, 1)} kg/m pour ${groupLabel}.`,
        category: 'ÉNERGIE',
        metric: `${toFixedFr(specExp, 1)} kg/m`,
        deviation: `+${pct.toFixed(0)}%`
      });
    }
  });

  // 2. Retard d'avancement : réalisé < 80 % du planifié, sur les mêmes jours planifiés, chantiers ouverts uniquement
  const planVsReal = computeChantierPlanVsReal(chantiers, sealedDocs, planningSheets, advances, todayStr);
  Object.keys(planVsReal).forEach(cId => {
    if (closedIds.has(cId)) return;
    const { planned, realOnPlannedDays } = planVsReal[cId];
    if (planned <= 10) return;
    const pctReal = (realOnPlannedDays / planned) * 100;
    if (pctReal < RED_BELOW_PCT) {
      list.push({
        id: `forage-gap-${cId}`,
        type: 'red',
        title: "RETARD D'AVANCEMENT SUR FRONT",
        message: `Le chantier "${nameOf(cId)}" affiche un retard de production linéaire : ${toFixedFr(realOnPlannedDays, 1)} m forés sur ${toFixedFr(planned, 1)} m planifiés (jours planifiés uniquement).`,
        category: 'FORAGE',
        metric: `${pctReal.toFixed(0)}% d'objectif`,
        deviation: `Déficit de ${toFixedFr((planned - realOnPlannedDays), 1)} m`
      });
    }
  });

  // 3. Rendement de forage FAIBLE — classé avec les seuils validés de SA barre (lib/yieldClassification),
  // et comparé à la moyenne de la MÊME barre (1.8m et 2.4m ne sont jamais mélangées)
  Object.keys(specs).forEach(cId => {
    if (closedIds.has(cId)) return;
    const sp = specs[cId];
    ([
      { bar: '1.8m' as const, m: sp.m18, r: sp.r18, overall: overallAvgYield18 },
      { bar: '2.4m' as const, m: sp.m24, r: sp.r24, overall: overallAvgYield24 },
    ]).forEach(b => {
      if (b.r <= 2) return;
      const yld = b.m / b.r;
      if (classifyYield(yld, b.bar) !== 'faible') return;
      const thr = YIELD_THRESHOLDS[b.bar].faible;
      const pct = b.overall > 0 ? ((b.overall - yld) / b.overall) * 100 : 0;
      list.push({
        id: `yield-${cId}-${b.bar}`,
        type: 'amber',
        title: `FAIBLE RENDEMENT PAR VOLÉE (BARRE ${barLabel(b.bar)})`,
        message: `Le rendement moyen de tir du chantier "${nameOf(cId)}" en barre ${barLabel(b.bar)} est de ${toFixedFr(yld, 2)} m/volée, niveau faible (≤ ${fmtNum(thr, 2)} m), contre une moyenne de ${toFixedFr(b.overall, 2)} m/volée pour cette barre.`,
        category: 'FORAGE',
        metric: `${toFixedFr(yld, 2)} m/v`,
        deviation: pct > 0 ? `-${pct.toFixed(0)}% vs moyenne` : 'Niveau faible'
      });
    });
  });

  // (Pas d'alerte de maintenance : la maintenance est suivie sur une autre plateforme ; ici on ne garde
  //  que les heures réelles et les affectations de la brigade technique, sans seuil d'alerte.)

  // 4. Brigade incomplète (< 85 % de la présence planifiée)
  // Le planning du jour D est enregistré sous la date D-1 ; on compte les agents distincts par poste.
  const planningById = new Map<string, any>((planningSheets || []).map(sh => [sh.id, sh]));
  sealedDocs.forEach(pDoc => {
    const dateStr = docDateOf(pDoc) || String(pDoc.id);
    const sDoc = planningById.get(planningIdForProductionDate(dateStr));
    if (!sDoc) return;
    let dailyRealPres = 0;
    let dailyPlanPres = 0;

    const collect = (post: any, set: Set<string>, src: 'reel' | 'plan') => {
      const pick = (r: any) => (src === 'reel' ? (r.reel || r) : (r.plan || r));
      (post.minage || []).forEach((r: any) => { const x = pick(r); [x.minerMatricule, x.assistantMatricule].forEach(m => m && set.add(String(m).trim().toUpperCase())); });
      (post.deblayage || []).forEach((r: any) => { const x = pick(r); if (x.driverMatricule) set.add(String(x.driverMatricule).trim().toUpperCase()); });
      (post.extraction || []).forEach((r: any) => {
        const x = pick(r);
        [x.treuilliste, x.equipier1, x.equipier2, x.equipier3, x.equipier4].forEach(m => m && set.add(String(m).trim().toUpperCase()));
      });
    };

    POSTES.forEach(pKey => {
      const realSet = new Set<string>();
      const planSet = new Set<string>();
      collect(pDoc.postes?.[pKey] || {}, realSet, 'reel');
      collect(sDoc.postes?.[pKey] || {}, planSet, 'plan');
      dailyRealPres += realSet.size;
      dailyPlanPres += planSet.size;
    });

    if (dailyPlanPres > 0) {
      const rate = (dailyRealPres / dailyPlanPres) * 100;
      if (rate < 85) {
        list.push({
          id: `presence-gap-${dateStr}`,
          type: 'amber',
          title: "BRIGADE INCOMPLÈTE",
          message: `Le taux de présence du ${dateFr(dateStr)} était de ${rate.toFixed(0)}% (${dailyRealPres} présents pour ${dailyPlanPres} planifiés).`,
          category: 'RH',
          metric: `${rate.toFixed(0)}% présence`,
          deviation: `Absentéisme`
        });
      }
    }
  });

  return list.sort((a, b) => severityOrder[a.type] - severityOrder[b.type]);
}
