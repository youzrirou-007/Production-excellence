import { plannedMeterageOf, type AdvanceSettings } from './plannedMeterage';
import type { AlignedDay } from './alignedDays';

/**
 * Totaux d'un jour de production, calculés à partir des REGISTRES SCELLÉS et de la FICHE DE PLANNING de la veille.
 * Champs `totalMeteragePlanned`, `totalMeterageRealised`, etc. : ces totaux sont toujours recalculés depuis les registres
 * (jamais copiés), donc exacts même si un registre est descellé ou corrigé. L'ancienne collection `production_history`
 * (copie figée écrite au scellement) n'est plus ni écrite ni lue.
 *
 * - `status: 'scelle'`     : le registre du jour est scellé.
 * - `status: 'non_realise'`: jour passé avec un planning mais sans registre scellé → prévu compté, réel = 0.
 */
export interface DaySummary {
  id: string;
  date: string;
  status: 'scelle' | 'non_realise';
  sealed: boolean;
  totalMeteragePlanned: number;
  totalMeterageRealised: number;
  totalDeblayagePlanned: number;
  totalDeblayageRealised: number;
  totalWagonsPlanned: number;
  totalWagonsRealised: number;
  totalAnfo: number;
  totalTovex: number;
  totalAmorces: number;
  totalRounds: number;
}

export interface DaySummaryOptions {
  advances?: AdvanceSettings | null;
  /** Objectif de wagons par défaut pour un jour de registre (quand une ligne d'extraction n'a pas de cible propre). */
  wagonsTargetOf?: (registerDate: string) => number;
}

const POSTES = ['poste1', 'poste2', 'poste3'];
const num = (v: unknown): number => {
  const n = Number(v);
  return isFinite(n) ? n : 0;
};

/**
 * Wagons PRÉVUS d'une ligne d'extraction : seulement pour une VRAIE équipe (un treuilliste ET au moins un équipier),
 * exactement comme à l'enregistrement du registre. Une ligne vide ou incomplète n'a aucun objectif.
 * `plan` = la ligne de la fiche de planning (ou le bloc `plan` de la ligne du registre) ;
 * `wagonsDefault` = objectif en vigueur quand la ligne n'a pas de cible propre.
 */
export function plannedWagonsOfRow(plan: any, wagonsDefault: number): number {
  const p = plan || {};
  const hasTreuilliste = !!(p.treuilliste || p.treuilliste1);
  const nbEquipiers = [p.equipier1, p.equipier2, p.equipier3, p.equipier4].filter(e => !!(e && String(e).trim())).length;
  if (!(hasTreuilliste && nbEquipiers >= 1)) return 0;
  return p.wagonsTarget !== undefined && p.wagonsTarget !== null ? num(p.wagonsTarget) : wagonsDefault;
}

export function summarizeDay(day: AlignedDay, opts: DaySummaryOptions = {}): DaySummary {
  const { prodDoc, planDoc, prodDate } = day;
  const sealed = !!prodDoc;
  const s: DaySummary = {
    id: prodDate, date: prodDate, status: sealed ? 'scelle' : 'non_realise', sealed,
    totalMeteragePlanned: 0, totalMeterageRealised: 0,
    totalDeblayagePlanned: 0, totalDeblayageRealised: 0,
    totalWagonsPlanned: 0, totalWagonsRealised: 0,
    totalAnfo: 0, totalTovex: 0, totalAmorces: 0, totalRounds: 0
  };

  // Réalisé : registre scellé uniquement
  if (prodDoc?.postes) {
    POSTES.forEach(pKey => {
      (prodDoc.postes[pKey]?.minage || []).forEach((row: any) => {
        const reel = row?.reel || row || {};
        s.totalMeterageRealised += num(reel.realMeterage);
        s.totalRounds += num(reel.realRounds);
        s.totalAnfo += num(reel.anfo);
        s.totalTovex += num(reel.tovex);
        s.totalAmorces += num(reel.amorces ?? reel.ammorces);
      });
      (prodDoc.postes[pKey]?.deblayage || []).forEach((row: any) => {
        s.totalDeblayageRealised += num((row?.reel || row || {}).volumeEstimated);
      });
      (prodDoc.postes[pKey]?.extraction || []).forEach((row: any) => {
        s.totalWagonsRealised += num((row?.reel || row || {}).wagonsActual);
      });
    });
  }

  // Prévu : fiche de planning ; à défaut, plan recopié dans le registre
  const fromSheet = !!planDoc?.postes;
  const planSource = fromSheet ? planDoc : prodDoc;
  if (planSource?.postes) {
    const wagonsDefault = opts.wagonsTargetOf ? num(opts.wagonsTargetOf(prodDate)) : 0;
    POSTES.forEach(pKey => {
      (planSource.postes[pKey]?.minage || []).forEach((row: any) => {
        s.totalMeteragePlanned += plannedMeterageOf(fromSheet ? row : (row?.plan || {}), opts.advances);
      });
      (planSource.postes[pKey]?.deblayage || []).forEach((row: any) => {
        s.totalDeblayagePlanned += num((fromSheet ? row : (row?.plan || {})).volumeEstimated);
      });
      // Wagons prévus : seulement pour une VRAIE équipe d'extraction (voir plannedWagonsOfRow)
      (planSource.postes[pKey]?.extraction || []).forEach((row: any) => {
        s.totalWagonsPlanned += plannedWagonsOfRow(fromSheet ? row : (row?.plan || {}), wagonsDefault);
      });
    });
  }
  return s;
}

export function buildDaySummaries(days: AlignedDay[], opts: DaySummaryOptions = {}): DaySummary[] {
  return days.map(d => summarizeDay(d, opts)).sort((a, b) => a.date.localeCompare(b.date));
}
