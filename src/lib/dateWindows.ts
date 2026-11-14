/**
 * Petits utilitaires pour fabriquer des fenêtres de dates (AAAA-MM-JJ) pour lib/sharedData.ts.
 * Calcul en UTC sur des dates « calendaires » : aucun décalage de fuseau ou d'heure d'été.
 */
export function shiftDay(iso: string, days: number): string {
  const [y, m, d] = iso.substring(0, 10).split('-').map(Number);
  const t = new Date(Date.UTC(y, (m || 1) - 1, d || 1) + days * 86_400_000);
  return t.toISOString().substring(0, 10);
}

/** Plus petite date (ordre texte) parmi celles qui existent. */
export function earliest(...dates: (string | null | undefined)[]): string {
  const ok = dates.filter((d): d is string => !!d && d.length >= 10).map((d) => d.substring(0, 10));
  return ok.sort()[0] || '';
}
