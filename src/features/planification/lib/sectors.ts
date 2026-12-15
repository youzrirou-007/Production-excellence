/* Déplacé tel quel depuis src/pages/Planning.tsx (découpage, étape 1) : aucun changement de logique. */

export const isEstSector = (s: string) => {
  const lower = (s || '').toLowerCase();
  return lower.includes('est') || lower.includes('bure');
};

export const isSectorMatching = (s1: string, s2: string) => {
  const norm1 = (s1 || '').toLowerCase().trim();
  const norm2 = (s2 || '').toLowerCase().trim();
  if (norm1 === norm2) return true;
  if (isEstSector(norm1) && isEstSector(norm2)) return true;
  return false;
};

export const getSectorBadgeStyles = (sec: string) => {
  const norm = (sec || '').toLowerCase().trim();
  if (norm.includes('imiter 1')) {
    return {
      bg: 'bg-sky-50 border border-sky-200 text-sky-800 shadow-xs ring-1 ring-sky-300/30',
      dot: 'bg-sky-500'
    };
  }
  if (norm.includes('imiter 2')) {
    return {
      bg: 'bg-rose-50 border border-rose-200 text-rose-800 shadow-xs ring-1 ring-rose-300/30',
      dot: 'bg-rose-500'
    };
  }
  if (norm.includes('est')) {
    return {
      bg: 'bg-emerald-50 border border-emerald-200 text-emerald-800 shadow-xs ring-1 ring-emerald-300/30',
      dot: 'bg-emerald-500'
    };
  }
  return {
    bg: 'bg-slate-50 border border-slate-200 text-slate-700 shadow-xs ring-1 ring-slate-300/30',
    dot: 'bg-slate-500'
  };
};
