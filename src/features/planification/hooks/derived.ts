import { useMemo } from 'react';
import { isVoleeRow } from '../lib/rows';
import { countedStoredMeterage } from '../../../lib/meterageGate';

export interface UseExplosifsTotauxParPosteDeps {
  minageRowsByPost: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 745 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useExplosifsTotauxParPoste = (deps: UseExplosifsTotauxParPosteDeps) => {
  const { minageRowsByPost } = deps;
  return useMemo(() => {
    const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
    const res: Record<string, { anfo: number; tovex: number; amorces: number; chantiers: number; meters: number }> = {};
    for (const p of posts) {
      const rows = minageRowsByPost[p] || [];
      // Lignes « principales » avec un chantier (une sous-volée n'est pas un chantier de plus)
      const main = rows.filter(r => !isVoleeRow(r) && !!r.chantierId);
      res[p] = {
        chantiers: new Set(main.map(r => r.chantierId)).size,
        // Porte du métrage : un creusement divers est payé au devis (jamais de mètres prévus)
        meters: main.reduce((sum, r) => sum + countedStoredMeterage(r), 0),
        anfo: rows.reduce((sum, r) => sum + (Number(r.anfo) || 0), 0),
        tovex: rows.reduce((sum, r) => sum + (Number(r.tovex) || 0), 0),
        amorces: rows.reduce((sum, r) => sum + (Number(r.amorces) || 0), 0),
      };
    }
    return res;
  }, [minageRowsByPost]);
};

export interface UseChantiersByIdDeps {
  chantiers: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 737 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useChantiersById = (deps: UseChantiersByIdDeps) => {
  const { chantiers } = deps;
  return useMemo(() => {
    const map = new Map<string, any>();
    for (const c of chantiers) {
      if (c?.id) map.set(c.id, c);
    }
    return map;
  }, [chantiers]);
};

export interface UseActiveEmployeesByMatriculeDeps {
  employees: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 719 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useActiveEmployeesByMatricule = (deps: UseActiveEmployeesByMatriculeDeps) => {
  const { employees } = deps;
  return useMemo(() => {
    const map = new Map<string, any>();
    for (const e of employees) {
      if (e?.status === 'actif' && e?.matricule) {
        map.set(String(e.matricule).toUpperCase(), e);
      }
    }
    return map;
  }, [employees]);
};
