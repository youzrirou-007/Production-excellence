import { previousMonthKey, nextMonthKey, type ClosuresMap } from './closurePeriods';

/**
 * Règles de la clôture mensuelle (Règle B), vérifiées avant toute écriture dans settings/closures.
 *
 *  - un mois à venir ne se clôture JAMAIS ;
 *  - la date de clôture (= premier jour de la période suivante) n'est jamais dans le futur ;
 *  - elle tombe en fin de mois (du 20 au dernier jour) ou dans les premiers jours (1er au 5) du mois suivant ;
 *  - elle est postérieure à la date de clôture du mois précédent, si celui-ci est déjà clôturé.
 *
 * `today` est la date du jour selon l'heure serveur (serverTodayStr()).
 * Renvoie le message d'erreur à afficher, ou null si la clôture est autorisée.
 */
export const CLOSURE_MIN_DAY = 20;
export const CLOSURE_MAX_NEXT_MONTH_DAY = 5;

export const isFutureMonth = (monthKey: string, today: string): boolean => monthKey > today.substring(0, 7);

const frDate = (s: string): string => s.split('-').reverse().join('/');

export function validateClosure(
  monthKey: string,
  closureDate: string,
  today: string,
  closures: ClosuresMap | null | undefined
): string | null {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return 'Mois invalide.';
  if (isFutureMonth(monthKey, today)) {
    return `Le mois ${monthKey} n'a pas encore commencé : on ne clôture jamais un mois à venir.`;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(closureDate) || Number.isNaN(Date.parse(closureDate))) {
    return 'Date de clôture invalide (AAAA-MM-JJ).';
  }
  if (closureDate > today) {
    return `La date de clôture (${frDate(closureDate)}) ne peut pas être dans le futur : aujourd'hui, nous sommes le ${frDate(today)}.`;
  }
  const earliest = `${monthKey}-${String(CLOSURE_MIN_DAY).padStart(2, '0')}`;
  const latest = `${nextMonthKey(monthKey)}-${String(CLOSURE_MAX_NEXT_MONTH_DAY).padStart(2, '0')}`;
  if (closureDate < earliest || closureDate > latest) {
    return `La date de clôture du mois ${monthKey} doit être comprise entre le ${frDate(earliest)} et le ${frDate(latest)}.`;
  }
  const prev = closures?.[previousMonthKey(monthKey)]?.closureDate;
  if (prev && closureDate <= prev) {
    return `La date de clôture doit être postérieure à celle du mois précédent (${frDate(prev)}).`;
  }
  return null;
}
