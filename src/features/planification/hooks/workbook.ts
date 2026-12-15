import { useEffect } from 'react';
import { buildContentSignature } from '../lib/rows';
import { serverIso, serverNow } from '../../../lib/serverClock';

export interface UseBeforeUnloadEffectDeps {
  hasUnsavedChangesRef: any;
  selectedDate: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 453 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useBeforeUnloadEffect = (deps: UseBeforeUnloadEffectDeps) => {
  const { hasUnsavedChangesRef, selectedDate } = deps;
  return useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      // la grille actuelle diffère de ce qui est gravé (même si la sauvegarde automatique de 30 s n'est pas encore passée)
      if (hasUnsavedChangesRef.current()) {
        e.preventDefault();
        e.returnValue = "Vous avez des modifications non enregistrées sur cette Planification. Souhaitez-vous vraiment quitter ?";
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [selectedDate]);
};

export interface UseAutosaveIntervalEffectDeps {
  autosaveDataRef: any;
  draftPendingRef: any;
  isMonthClosedForPlanning: any;
  savedContentRef: any;
  setLastAutosaveTime: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 425 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useAutosaveIntervalEffect = (deps: UseAutosaveIntervalEffectDeps) => {
  const { autosaveDataRef, draftPendingRef, isMonthClosedForPlanning, savedContentRef, setLastAutosaveTime } = deps;
  return useEffect(() => {
    if (isMonthClosedForPlanning) return;

    const autosaveInterval = setInterval(() => {
      try {
        const snap = autosaveDataRef.current;
        if (!snap) return;
        const currentSignature = buildContentSignature(
          snap.minageRowsByPost, snap.deblayageRowsByPost, snap.boulonnageRowsByPost,
          snap.extractionRowsByPost, snap.maintenanceRowsByPost,
          snap.sectorChiefs, snap.sectorBoutefeus
        );
        // Nothing changed since the last save: clear any stale draft, don't flag unsaved work.
        if (currentSignature === savedContentRef.current) {
          if (!draftPendingRef.current) { try { localStorage.removeItem(`planning_draft_${snap.date}`); } catch (e) {} }
          return;
        }
        localStorage.setItem(`planning_draft_${snap.date}`, JSON.stringify({ ...snap, savedAt: serverIso() }));
        setLastAutosaveTime(new Date(serverNow()));
      } catch (err) {
        console.warn("Autosave failed:", err);
      }
    }, 30000); // 30 seconds

    return () => clearInterval(autosaveInterval);
  }, [isMonthClosedForPlanning]);
};

export interface UseAutosaveSnapshotEffectDeps {
  autosaveDataRef: any;
  boulonnageRowsByPost: any;
  deblayageRowsByPost: any;
  duplicatedFromDayData: any;
  extractionRowsByPost: any;
  maintenanceRowsByPost: any;
  minageRowsByPost: any;
  sectorBoutefeus: any;
  sectorChiefs: any;
  selectedDate: any;
  yesterdayDateStr: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 397 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useAutosaveSnapshotEffect = (deps: UseAutosaveSnapshotEffectDeps) => {
  const { autosaveDataRef, boulonnageRowsByPost, deblayageRowsByPost, duplicatedFromDayData, extractionRowsByPost, maintenanceRowsByPost, minageRowsByPost, sectorBoutefeus, sectorChiefs, selectedDate, yesterdayDateStr } = deps;
  return useEffect(() => {
    autosaveDataRef.current = {
      date: selectedDate,
      minageRowsByPost,
      deblayageRowsByPost,
      boulonnageRowsByPost,
      extractionRowsByPost,
      maintenanceRowsByPost,
      sectorChiefs,
      sectorBoutefeus,
      yesterdayDateStr,        // date source de « Dupliquer J-1 » (libellés de l'analyse des écarts)
      duplicatedFromDayData,   // le modèle « Dupliquer J-1 » voyage avec le brouillon (suivi des écarts conservé)
    };
  }, [
    duplicatedFromDayData,
    yesterdayDateStr,
    selectedDate,
    minageRowsByPost,
    deblayageRowsByPost,
    boulonnageRowsByPost,
    extractionRowsByPost,
    maintenanceRowsByPost,
    sectorChiefs,
    sectorBoutefeus,
  ]);
};
