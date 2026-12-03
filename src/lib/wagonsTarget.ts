import { serverTodayStr } from './serverClock';
/**
 * OBJECTIF DE WAGONS PAR POSTE — avec historique par date d'application.
 *
 * L'objectif n'est plus une valeur unique modifiable à tout moment : c'est une liste de changements datés
 * (`settings/platform.wagonsTargetHistory`). Un changement ne s'applique qu'aux plannings datés à partir de sa date :
 * les plannings et registres antérieurs gardent l'objectif d'origine (chaque ligne d'extraction mémorise d'ailleurs
 * sa propre valeur `wagonsTarget` au moment de sa création).
 *
 * Vocabulaire des dates (toutes au format 'YYYY-MM-DD') :
 *  - « date de planning » : la date de la fiche de la page Planning ;
 *  - « date de registre » : la date du Registre Journalier (page Production). Le registre d'un jour reprend le
 *    planning de la VEILLE, donc registre du jour D ↔ planning du jour D-1.
 */
export interface WagonsTargetEntry {
  /** Première date de planning à laquelle cette valeur s'applique. */
  from: string;
  value: number;
  setAt?: string;
  setBy?: string;
}

export interface WagonsTargetSettings {
  /** Ancien champ : valeur en vigueur AUJOURD'HUI (maintenu pour compatibilité) ; sert aussi de valeur de départ s'il n'y a pas d'historique. */
  defaultWagonsTarget?: number;
  wagonsTargetHistory?: WagonsTargetEntry[];
}

/** Valeur utilisée seulement si aucun réglage n'existe du tout. */
export const FALLBACK_WAGONS_TARGET = 45;
/** Date de départ attribuée à la valeur d'origine quand on crée le premier changement. */
export const WAGONS_TARGET_ORIGIN_DATE = '2000-01-01';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isDateStr = (s: unknown): s is string => typeof s === 'string' && DATE_RE.test(s);

const pad = (n: number) => String(n).padStart(2, '0');

/** Date du jour dans le fuseau de l'appareil (jamais en UTC : évite l'erreur d'un jour autour de minuit). */
export const todayStr = (): string => serverTodayStr(); // heure du serveur, pas l'horloge du PC

/** Ajoute (ou retire) des jours à une date 'YYYY-MM-DD' sans aucun décalage de fuseau. */
export const addDaysStr = (dateStr: string, days: number): string => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
};

export const previousDay = (dateStr: string): string => addDaysStr(dateStr, -1);

/** 'YYYY-MM-DD' → 'JJ/MM/AAAA' */
export const formatDateFr = (dateStr: string): string => (isDateStr(dateStr) ? dateStr.split('-').reverse().join('/') : dateStr);

/** Historique propre : entrées valides uniquement, triées par date, une seule valeur par date (la dernière écrite gagne). */
export const normalizeWagonsHistory = (history: unknown): WagonsTargetEntry[] => {
  if (!Array.isArray(history)) return [];
  const byDate = new Map<string, WagonsTargetEntry>();
  history.forEach((e: any) => {
    const value = Number(e?.value);
    if (isDateStr(e?.from) && Number.isFinite(value) && value > 0) {
      byDate.set(e.from, { from: e.from, value, setAt: e.setAt, setBy: e.setBy });
    }
  });
  return Array.from(byDate.values()).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
};

const legacyValue = (settings?: WagonsTargetSettings | null): number => {
  const v = Number(settings?.defaultWagonsTarget);
  return Number.isFinite(v) && v > 0 ? v : FALLBACK_WAGONS_TARGET;
};

/**
 * Objectif de wagons par poste applicable à une DATE DE PLANNING.
 * - Sans historique : l'ancien champ `defaultWagonsTarget` (ou 48 si rien n'est réglé).
 * - Avec historique : la valeur du dernier changement dont la date est antérieure ou égale à la date demandée ;
 *   une date plus ancienne que tout l'historique reçoit la toute première valeur.
 * - Sans date : la valeur en vigueur aujourd'hui.
 */
export const getWagonsTargetForDate = (settings: WagonsTargetSettings | null | undefined, dateStr?: string): number => {
  const history = normalizeWagonsHistory(settings?.wagonsTargetHistory);
  if (history.length === 0) return legacyValue(settings);
  const date = isDateStr(dateStr) ? dateStr : todayStr();
  let found: WagonsTargetEntry | null = null;
  for (const entry of history) {
    if (entry.from <= date) found = entry;
    else break;
  }
  return (found ?? history[0]).value;
};

/** Objectif applicable à une DATE DE REGISTRE (= planning de la veille). */
export const getWagonsTargetForRegisterDate = (settings: WagonsTargetSettings | null | undefined, registerDate?: string): number =>
  getWagonsTargetForDate(settings, isDateStr(registerDate) ? previousDay(registerDate) : undefined);

/**
 * Copie d'un planning d'une date vers une autre : si la cible de la ligne copiée était la valeur standard de la date
 * source (donc jamais modifiée à la main), elle prend la valeur standard de la date de destination ; une cible
 * modifiée à la main est conservée telle quelle.
 */
export const retargetWagonsOnCopy = (
  settings: WagonsTargetSettings | null | undefined,
  rowTarget: number,
  sourcePlanDate: string,
  destPlanDate: string
): number =>
  Number(rowTarget) === getWagonsTargetForDate(settings, sourcePlanDate)
    ? getWagonsTargetForDate(settings, destPlanDate)
    : rowTarget;

/**
 * Historique après l'ajout d'un changement. Règles :
 *  - la date d'application ne peut pas être dans le passé (on ne réécrit jamais l'historique) ;
 *  - une valeur déjà appliquée (date ≤ aujourd'hui) ne peut pas être remplacée ;
 *  - un changement PROGRAMMÉ (date future) à la même date est remplacé ;
 *  - au premier changement, la valeur actuelle devient la valeur d'origine (datée 2000-01-01).
 * Lève une Error avec un message lisible si le changement est refusé.
 */
export const buildHistoryWithChange = (
  settings: WagonsTargetSettings | null | undefined,
  newValue: number,
  from: string,
  meta: { setAt?: string; setBy?: string } = {}
): WagonsTargetEntry[] => {
  const today = todayStr();
  if (!Number.isInteger(newValue) || newValue < 1 || newValue > 1000) {
    throw new Error("L'objectif doit être un nombre entier de wagons entre 1 et 1000.");
  }
  if (!isDateStr(from)) throw new Error("La date d'application n'est pas valide.");
  if (from < today) throw new Error("La date d'application ne peut pas être dans le passé : les données passées gardent leur objectif d'origine.");
  const existing = normalizeWagonsHistory(settings?.wagonsTargetHistory);
  const base: WagonsTargetEntry[] = existing.length === 0
    ? [{ from: WAGONS_TARGET_ORIGIN_DATE, value: legacyValue(settings) }]
    : existing;
  const kept = base.filter(e => !(e.from === from && e.from > today));
  if (kept.some(e => e.from === from)) {
    throw new Error("Une valeur est déjà appliquée à cette date : choisissez une date ultérieure.");
  }
  return normalizeWagonsHistory([...kept, { from, value: newValue, setAt: meta.setAt, setBy: meta.setBy }]);
};

/** Historique après l'annulation d'un changement programmé (date future). Les valeurs déjà appliquées ne s'annulent jamais. */
export const buildHistoryWithoutScheduled = (settings: WagonsTargetSettings | null | undefined, from: string): WagonsTargetEntry[] => {
  const today = todayStr();
  return normalizeWagonsHistory(settings?.wagonsTargetHistory).filter(e => !(e.from === from && e.from > today));
};

/**
 * Lit la cible de wagons d'une ligne : une valeur absente (undefined / null / vide) renvoie `undefined`, mais **0 reste 0**.
 * 0 est une valeur saisie volontairement : il ne faut JAMAIS la remplacer par l'objectif standard
 * (ce que fait l'écriture `valeur || 48`).
 */
export const readWagonsTarget = (v: unknown): number | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

/** Date 'YYYY-MM-DD' d'un document de production ou de planning : champ `date`, sinon les 10 derniers caractères de l'identifiant `siteId_YYYY-MM-DD`. */
export const docDateOf = (docLike: any): string | undefined => {
  if (isDateStr(docLike?.date)) return docLike.date;
  const tail = String(docLike?.id ?? '').slice(-10);
  return isDateStr(tail) ? tail : undefined;
};
