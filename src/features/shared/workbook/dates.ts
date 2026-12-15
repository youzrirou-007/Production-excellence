/* Déplacé tel quel depuis src/pages/Planning.tsx (découpage, étape 1) : aucun changement de logique. */

export const MONTHS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

export const monthLabelFr = (key: string): string => {
  const [y, m] = (key || '').split('-').map(Number);
  return y && m >= 1 && m <= 12 ? `${MONTHS_FR[m - 1]} ${y}` : key;
};

/** 'yyyy-MM-dd' → 'dd/MM/yyyy' (affichage uniquement ; la valeur stockée ne change jamais). */
export const frDate = (d: string): string => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.substring(0, 10).split('-').reverse().join('/') : d || '');
