// src/lib/closurePeriods.ts
// Système de clôture mensuelle à date variable — Règle B.
// La "closureDate" saisie pour un mois = le PREMIER jour du mois suivant.
// Donc une date D appartient au mois M  <=>  clôture(M-1) <= D < clôture(M).
// Les dates sont au format 'YYYY-MM-DD' (comparables lexicographiquement = chronologiquement).

export interface MonthClosure {
  closureDate?: string;   // 'YYYY-MM-DD' — premier jour du mois suivant (Règle B). Optionnel tant que non saisi.
  closedBy?: string;
  closedAt?: string;      // horodatage du clic de clôture (audit) — NE sert PAS au calcul de période.
  month?: string;
}

export type ClosuresMap = Record<string, MonthClosure | undefined>;

export interface MonthPeriod {
  start: string;           // 'YYYY-MM-DD' — inclus
  end: string;             // 'YYYY-MM-DD' — inclus
  startIsClosure: boolean; // true si le début provient de la clôture du mois précédent
  endIsClosure: boolean;   // true si la fin provient de la clôture de ce mois (sinon mois en cours)
}

const pad = (n: number): string => String(n).padStart(2, '0');

// 'YYYY-MM' -> 'YYYY-MM' du mois précédent
export function previousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, 1));
  d.setUTCMonth(d.getUTCMonth() - 1);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

// premier jour calendaire : 'YYYY-MM-01'
function firstCalendarDay(monthKey: string): string {
  return `${monthKey}-01`;
}

// dernier jour calendaire : 'YYYY-MM-DD'
function lastCalendarDay(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate(); // jour 0 du mois suivant = dernier jour de ce mois
  return `${monthKey}-${pad(last)}`;
}

// 'YYYY-MM-DD' moins 1 jour
function minusOneDay(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/**
 * Renvoie la période réelle d'un mois (Règle B), bornes INCLUSES.
 * - début = closureDate du mois précédent, sinon 1er jour calendaire du mois.
 * - fin   = closureDate du mois (− 1 jour), sinon dernier jour calendaire du mois.
 */
export function getMonthPeriod(monthKey: string, closures: ClosuresMap | null | undefined): MonthPeriod {
  const cl = closures || {};
  const prevKey = previousMonthKey(monthKey);
  const prevClosure = cl[prevKey]?.closureDate;
  const thisClosure = cl[monthKey]?.closureDate;

  const start = prevClosure ? prevClosure : firstCalendarDay(monthKey);
  const end = thisClosure ? minusOneDay(thisClosure) : lastCalendarDay(monthKey);

  return {
    start,
    end,
    startIsClosure: !!prevClosure,
    endIsClosure: !!thisClosure,
  };
}

/**
 * Vrai si la date (ou début de date 'YYYY-MM-DD...') tombe dans la période du mois donné.
 * Remplace les filtres du type `date.startsWith('YYYY-MM')`.
 */
export function isDateInMonthPeriod(
  date: string,
  monthKey: string,
  closures: ClosuresMap | null | undefined
): boolean {
  if (!date) return false;
  const d = date.substring(0, 10);
  const { start, end } = getMonthPeriod(monthKey, closures);
  return d >= start && d <= end;
}

// 'YYYY-MM' -> 'YYYY-MM' du mois suivant
export function nextMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, 1));
  d.setUTCMonth(d.getUTCMonth() + 1);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

/**
 * Mois (clé 'YYYY-MM') auquel appartient une date selon la Règle B.
 * Une date du calendrier peut appartenir au mois précédent, au même mois ou au mois suivant
 * (ex. clôture de septembre = 26/09 → le 28/09 appartient à octobre).
 * Sans clôture saisie, c'est simplement le mois calendaire.
 */
export function monthKeyForDate(date: string, closures: ClosuresMap | null | undefined): string {
  const d = (date || '').substring(0, 10);
  const calendarKey = d.substring(0, 7);
  if (!/^\d{4}-\d{2}$/.test(calendarKey)) return calendarKey;
  const candidates = [calendarKey, nextMonthKey(calendarKey), previousMonthKey(calendarKey)];
  for (const key of candidates) {
    if (isDateInMonthPeriod(d, key, closures)) return key;
  }
  return calendarKey;
}
