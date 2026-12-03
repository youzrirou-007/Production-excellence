/**
 * RÈGLE UNIQUE de classification des rendements de minage (Performant / Acceptable / Faible).
 *
 * Source de vérité pour TOUTES les pages de la plateforme. Ne jamais réécrire ces seuils ailleurs :
 * importer `classifyYield` (ou `YIELD_THRESHOLDS`) depuis ce fichier.
 *
 * Seuils validés avec le chef de chantier :
 *  - Barre 1,8m (cible théorique 1,7m) : Performant >= 1,6m  |  Faible <= 1,2m
 *  - Barre 2,4m (cible théorique 2,3m) : Performant >= 2,2m  |  Faible <= 1,8m
 *  - Tout ce qui est strictement entre les deux seuils est Acceptable
 *    (exemples barre 1,8m : 1,55m et 1,59m sont Acceptables ; 1,60m est Performant).
 */

import { toFixedFr } from './formatNumber';
import type { BarTotalsMap } from './operationTypes';

/** Ordre d'affichage des barres (copie locale pour éviter une dépendance circulaire à l'exécution). */
const ALL_BARS_ORDER = ['0.8m', '1.2m', '1.6m', '1.8m', '2.4m'] as const;
/** Libellé d'une barre quelconque : '1.2m' → « 1,2 m ». */
export const barLabelOf = (bar: string): string => `${String(bar).replace(/m$/, '').replace('.', ',')} m`;

export type YieldBarType = '1.8m' | '2.4m';
export type YieldLevel = 'performant' | 'acceptable' | 'faible';

/** Valeurs par défaut (seuils validés terrain). Servent de repli et de « réinitialiser ». Jamais modifiées. */
export const YIELD_THRESHOLDS_DEFAULTS: Record<YieldBarType, { performant: number; faible: number }> = {
  '1.8m': { performant: 1.6, faible: 1.2 },
  '2.4m': { performant: 2.2, faible: 1.8 },
};

/**
 * Seuils ACTIFS. Par défaut = valeurs terrain ci-dessus ; le Superadmin peut les surcharger depuis
 * Administration → Paramètres (settings/platform.yieldThresholds), appliqués au démarrage via setYieldThresholds().
 * `classifyYield` et les pages lisent cet objet au moment de l'appel/rendu, donc une mise à jour s'applique
 * partout au prochain rendu (après rechargement pour une page déjà ouverte).
 */
export const YIELD_THRESHOLDS: Record<YieldBarType, { performant: number; faible: number }> = {
  '1.8m': { ...YIELD_THRESHOLDS_DEFAULTS['1.8m'] },
  '2.4m': { ...YIELD_THRESHOLDS_DEFAULTS['2.4m'] },
};

/**
 * Surcharge les seuils actifs depuis la config plateforme. Mute l'objet existant (même référence) pour que
 * tous les lecteurs voient la nouvelle valeur. Ignore toute valeur non numérique ou <= 0 (on garde alors le défaut).
 */
export function setYieldThresholds(
  next?: Partial<Record<YieldBarType, { performant?: number; faible?: number }>> | null
): void {
  if (!next || typeof next !== 'object') return;
  (['1.8m', '2.4m'] as YieldBarType[]).forEach(bar => {
    const incoming = next[bar];
    if (!incoming || typeof incoming !== 'object') return;
    const perf = Number(incoming.performant);
    const faible = Number(incoming.faible);
    if (isFinite(perf) && perf > 0) YIELD_THRESHOLDS[bar].performant = perf;
    if (isFinite(faible) && faible > 0) YIELD_THRESHOLDS[bar].faible = faible;
  });
}

export const YIELD_LABELS: Record<YieldLevel, string> = {
  performant: 'Performant',
  acceptable: 'Acceptable',
  faible: 'Faible',
};

/** Toute valeur autre que '2.4m' (absente, vide, '1.8m', etc.) est traitée comme une barre 1,8m. */
export const normalizeBarType = (barType?: string | null): YieldBarType =>
  barType === '2.4m' ? '2.4m' : '1.8m';

/** Libellé d'AFFICHAGE d'une barre, avec la virgule française : '1.8m' → « 1,8 m ». (La valeur stockée reste '1.8m' / '2.4m'.) */
export const barLabel = (barType?: string | null): string =>
  normalizeBarType(barType) === '2.4m' ? '2,4 m' : '1,8 m';

/**
 * Classe un rendement (mètres) selon la barre utilisée.
 * - Arrondi à 3 décimales avant comparaison pour éliminer le bruit des nombres flottants
 *   (ex. 1.7 - 0.1 = 1.5999999999999999 est bien lu comme 1.6).
 * - Une valeur vide / NaN / 0 renvoie 'faible' : c'est à l'appelant de traiter le cas
 *   « pas de donnée » (0 mètre, 0 volée) AVANT d'appeler cette fonction s'il veut l'ignorer.
 */
export const classifyYield = (meterage: number, barType?: string | null): YieldLevel => {
  const t = YIELD_THRESHOLDS[normalizeBarType(barType)];
  const v = Math.round((Number(meterage) || 0) * 1000) / 1000;
  if (v >= t.performant) return 'performant';
  if (v <= t.faible) return 'faible';
  return 'acceptable';
};

/**
 * MOYENNES PAR BARRE — les barres 1,8m et 2,4m ne sont JAMAIS mélangées dans une moyenne.
 * (Les totaux de mètres et de volées, eux, peuvent être additionnés.)
 */
export interface BarTotals {
  meterage18: number;
  rounds18: number;
  meterage24: number;
  rounds24: number;
}

/** Moyenne m/volée d'une barre. Renvoie null s'il n'y a aucune volée : « pas de donnée » ≠ « rendement nul ». */
export const avgPerRound = (meterage: number, rounds: number): number | null =>
  rounds > 0 ? meterage / rounds : null;

/** Barre dominante = celle qui a le plus de volées (égalité → 1.8m). Sert aux estimations (ex. volées restantes). */
export const dominantBar = (rounds18: number, rounds24: number): YieldBarType =>
  rounds24 > rounds18 ? '2.4m' : '1.8m';

/**
 * Texte de moyennes par barre, pour les exports texte/HTML.
 * Exemple : « 1,8 m : 1,64 m/v (9 v.) · 2,4 m : 2,10 m/v (3 v.) ». Renvoie « — » si aucune barre n'a de volée.
 */
export const formatYieldByBarText = (
  t: BarTotals & { byBar?: BarTotalsMap | null },
  opts: { withCount?: boolean; sep?: string } = {}
): string => {
  const { withCount = true, sep = ' · ' } = opts;
  const parts: string[] = [];
  const entries: Array<[string, number, number]> = t.byBar
    ? ALL_BARS_ORDER.filter(b => t.byBar![b]).map(b => [b, t.byBar![b]!.meters, t.byBar![b]!.rounds])
    : [['1.8m', t.meterage18, t.rounds18], ['2.4m', t.meterage24, t.rounds24]];
  entries.forEach(([bar, m, r]) => {
    const a = avgPerRound(m, r);
    if (a !== null) parts.push(`${barLabelOf(bar)} : ${toFixedFr(a, 2)} m/v${withCount ? ` (${r} v.)` : ''}`);
  });
  return parts.length > 0 ? parts.join(sep) : '—';
};

/**
 * Une volée n'entre dans une MOYENNE d'avancement (m/volée) que si elle est réalisée :
 *  - elle n'est pas marquée « ratée » dans Production (volee_ratee),
 *  - elle compte au moins 1 volée,
 *  - son métrage réel est strictement positif.
 * Les volées ratées sont comptées à part (page « Explications », compteur de tirs ratés), jamais dans une moyenne.
 */
export const countsInYieldAverage = (meters: number, rounds: number, voleeRatee?: boolean): boolean =>
  !voleeRatee && rounds > 0 && meters > 0;

import type { BarType } from './operationTypes';

const CHIMNEY_BARS: readonly BarType[] = ['0.8m', '1.2m', '1.6m'];
let liveThresholdsByBar: Partial<Record<BarType, { performant: number; faible: number }>> = {};

/** Remplace le réglage vivant des seuils pour les barres 0,8 m, 1,2 m et 1,6 m uniquement (null le vide). */
export function setYieldThresholdsByBar(
  next?: Partial<Record<BarType, { performant?: number; faible?: number }>> | null
): void {
  const fresh: Partial<Record<BarType, { performant: number; faible: number }>> = {};
  if (next && typeof next === 'object') {
    for (const bar of CHIMNEY_BARS) {
      const incoming = next[bar];
      if (!incoming || typeof incoming !== 'object') continue;
      if (
        typeof incoming.performant === 'number' &&
        Number.isFinite(incoming.performant) &&
        incoming.performant > 0 &&
        typeof incoming.faible === 'number' &&
        Number.isFinite(incoming.faible) &&
        incoming.faible > 0
      ) {
        fresh[bar] = { performant: incoming.performant, faible: incoming.faible };
      }
    }
  }
  liveThresholdsByBar = fresh;
}

/** Renvoie une copie des seuils actifs de la barre (YIELD_THRESHOLDS pour 1,8/2,4 m, réglage vivant sinon, ou null). */
export function yieldThresholdOf(bar: BarType): { performant: number; faible: number } | null {
  if (bar === '1.8m' || bar === '2.4m') {
    return { ...YIELD_THRESHOLDS[bar] };
  }
  const configured = liveThresholdsByBar[bar];
  return configured ? { ...configured } : null;
}

/** Classe un rendement selon la barre, ou renvoie null si aucun seuil n'est défini pour cette barre. */
export function classifyYieldOrNull(meterage: number, bar: BarType): YieldLevel | null {
  const t = yieldThresholdOf(bar);
  if (!t) return null;
  const v = Math.round((Number(meterage) || 0) * 1000) / 1000;
  if (v >= t.performant) return 'performant';
  if (v <= t.faible) return 'faible';
  return 'acceptable';
}
