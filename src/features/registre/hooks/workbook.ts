import { useEffect } from 'react';
import { format } from 'date-fns';

export interface UseWorkbookLoadEffectDeps {
  setSelectedDate: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 652 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useWorkbookLoadEffect = (deps: UseWorkbookLoadEffectDeps) => {
  const { setSelectedDate } = deps;
  return useEffect(() => {
    const handleDateChange = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail?.date) {
        setSelectedDate(customEvent.detail.date);
      }
    };
    window.addEventListener('production-date-changed', handleDateChange);

    const pendingDate = window.sessionStorage.getItem('goto-production-date');
    if (pendingDate) {
      setSelectedDate(pendingDate);
      window.sessionStorage.removeItem('goto-production-date');
    }

    return () => window.removeEventListener('production-date-changed', handleDateChange);
  }, []);
};

export interface UseBeforeUnloadEffectDeps {
  draftBaselineRef: any;
  liveDraftJsonRef: any;
  readOnlyRef: any;
  selectedDate: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 631 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useBeforeUnloadEffect = (deps: UseBeforeUnloadEffectDeps) => {
  const { draftBaselineRef, liveDraftJsonRef, readOnlyRef, selectedDate } = deps;
  return useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const draft = localStorage.getItem(`draft_production_${selectedDate}`);
      const base = draftBaselineRef.current;
      const live = liveDraftJsonRef.current;
      // modification faite il y a moins d'1 s (pas encore dans le brouillon) : comptée aussi
      const unsavedInMemory = !readOnlyRef.current && !!base && base.date === selectedDate && !!live && live !== base.json;
      if ((draft && !readOnlyRef.current) || unsavedInMemory) {
        e.preventDefault();
        e.returnValue = "Vous avez des modifications non enregistrées sur ce Registre Journalier. Souhaitez-vous vraiment quitter ?";
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [selectedDate]);
};

export interface UseDraftSaveEffectDeps {
  draftBaselineRef: any;
  draftPendingRef: any;
  liveDraftJsonRef: any;
  loadedDateRef: any;
  loading: any;
  p1BoulonnageRows: any;
  p1ChiefMatricule: any;
  p1ChiefName: any;
  p1DeblayageRows: any;
  p1ExtractionRows: any;
  p1MaintenanceRows: any;
  p1MinageRows: any;
  p1SecondChiefMatricule: any;
  p1SecondChiefName: any;
  p1SectorChefs: any;
  p2BoulonnageRows: any;
  p2ChiefMatricule: any;
  p2ChiefName: any;
  p2DeblayageRows: any;
  p2ExtractionRows: any;
  p2MaintenanceRows: any;
  p2MinageRows: any;
  p2SecondChiefMatricule: any;
  p2SecondChiefName: any;
  p2SectorChefs: any;
  p3BoulonnageRows: any;
  p3ChiefMatricule: any;
  p3ChiefName: any;
  p3DeblayageRows: any;
  p3ExtractionRows: any;
  p3MaintenanceRows: any;
  p3MinageRows: any;
  p3SecondChiefMatricule: any;
  p3SecondChiefName: any;
  p3SectorChefs: any;
  planEncadrementByPost: any;
  readOnlyRef: any;
  sectorBoutefeusByPost: any;
  selectedDate: any;
  setDraftAvailable: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 553 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useDraftSaveEffect = (deps: UseDraftSaveEffectDeps) => {
  const { draftBaselineRef, draftPendingRef, liveDraftJsonRef, loadedDateRef, loading, p1BoulonnageRows, p1ChiefMatricule, p1ChiefName, p1DeblayageRows, p1ExtractionRows, p1MaintenanceRows, p1MinageRows, p1SecondChiefMatricule, p1SecondChiefName, p1SectorChefs, p2BoulonnageRows, p2ChiefMatricule, p2ChiefName, p2DeblayageRows, p2ExtractionRows, p2MaintenanceRows, p2MinageRows, p2SecondChiefMatricule, p2SecondChiefName, p2SectorChefs, p3BoulonnageRows, p3ChiefMatricule, p3ChiefName, p3DeblayageRows, p3ExtractionRows, p3MaintenanceRows, p3MinageRows, p3SecondChiefMatricule, p3SecondChiefName, p3SectorChefs, planEncadrementByPost, readOnlyRef, sectorBoutefeusByPost, selectedDate, setDraftAvailable } = deps;
  return useEffect(() => {
    if (!selectedDate || loading) return;
    
    const draftPayload = {
      p1MinageRows, p1DeblayageRows, p1BoulonnageRows, p1ExtractionRows, p1MaintenanceRows,
      p1ChiefMatricule, p1ChiefName, p1SecondChiefMatricule, p1SecondChiefName,
      p1SectorChefs,
      p2MinageRows, p2DeblayageRows, p2BoulonnageRows, p2ExtractionRows, p2MaintenanceRows,
      p2ChiefMatricule, p2ChiefName, p2SecondChiefMatricule, p2SecondChiefName,
      p2SectorChefs,
      p3MinageRows, p3DeblayageRows, p3BoulonnageRows, p3ExtractionRows, p3MaintenanceRows,
      p3ChiefMatricule, p3ChiefName, p3SecondChiefMatricule, p3SecondChiefName,
      p3SectorChefs,
      sectorBoutefeusByPost, planEncadrementByPost,
    };
    // photo immédiate (sans attendre l'anti-rebond) pour l'alerte de fermeture d'onglet
    liveDraftJsonRef.current = loadedDateRef.current === selectedDate ? JSON.stringify(draftPayload) : null;
    // Référence « non modifié » posée IMMÉDIATEMENT à la 1re photo après le chargement (et non après 1 s de calme) :
    // une modification faite dans la 1re seconde est ainsi bien vue comme telle (brouillon + alerte de fermeture).
    if (liveDraftJsonRef.current !== null && (draftBaselineRef.current === null || draftBaselineRef.current.date !== selectedDate)) {
      draftBaselineRef.current = { date: selectedDate, json: liveDraftJsonRef.current };
      // ancien brouillon identique à ce qui est enregistré (créé par l'ancienne version) : ce n'en est pas un
      try {
        const k0 = `draft_production_${selectedDate}`;
        if (localStorage.getItem(k0) === liveDraftJsonRef.current) { localStorage.removeItem(k0); setDraftAvailable(false); }
      } catch (e) {}
    }
    const handler = setTimeout(() => {
      
      // Check if there is some modified rows to justify saving a draft
      const hasData = [
        p1MinageRows, p1DeblayageRows, p1BoulonnageRows, p1ExtractionRows, p1MaintenanceRows,
        p2MinageRows, p2DeblayageRows, p2BoulonnageRows, p2ExtractionRows, p2MaintenanceRows,
        p3MinageRows, p3DeblayageRows, p3BoulonnageRows, p3ExtractionRows, p3MaintenanceRows
      ].some(arr => arr && arr.length > 0);
      
      if (!hasData) return;
      // Brouillon seulement s'il y a une VRAIE modification : la 1re photo stable après le chargement sert de référence.
      // Ouvrir un registre pour le lire ne crée donc plus de brouillon, et un registre scellé n'en crée jamais.
      const json = JSON.stringify(draftPayload);
      const key = `draft_production_${selectedDate}`;
      // les lignes affichées doivent être celles de CETTE date (chargement terminé), jamais celles de la date précédente
      if (loadedDateRef.current !== selectedDate) return;
      if (draftBaselineRef.current === null || draftBaselineRef.current.date !== selectedDate) {
        draftBaselineRef.current = { date: selectedDate, json };
        // ancien brouillon identique à ce qui est enregistré (créé par l'ancienne version) : ce n'en est pas un
        try { if (localStorage.getItem(key) === json) { localStorage.removeItem(key); setDraftAvailable(false); } } catch (e) {}
        return;
      }
      if (readOnlyRef.current) {
        // registre en lecture seule : un brouillon n'a plus de sens
        try { localStorage.removeItem(key); } catch (e) {}
        setDraftAvailable(false);
        return;
      }
      if (json === draftBaselineRef.current.json) {
        // identique à l'enregistré : on nettoie, SAUF si un brouillon attend la décision (Restaurer / Ignorer)
        if (!draftPendingRef.current) { try { localStorage.removeItem(key); } catch (e) {} }
        return;
      }
      localStorage.setItem(key, json);
    }, 1000); // 1-second debounce
    
    return () => clearTimeout(handler);
  }, [
    selectedDate, loading,
    p1MinageRows, p1DeblayageRows, p1BoulonnageRows, p1ExtractionRows, p1MaintenanceRows,
    p1ChiefMatricule, p1ChiefName, p1SecondChiefMatricule, p1SecondChiefName,
    p1SectorChefs,
    p2MinageRows, p2DeblayageRows, p2BoulonnageRows, p2ExtractionRows, p2MaintenanceRows,
    p2ChiefMatricule, p2ChiefName, p2SecondChiefMatricule, p2SecondChiefName,
    p2SectorChefs,
    p3MinageRows, p3DeblayageRows, p3BoulonnageRows, p3ExtractionRows, p3MaintenanceRows,
    p3ChiefMatricule, p3ChiefName, p3SecondChiefMatricule, p3SecondChiefName,
    p3SectorChefs,
    sectorBoutefeusByPost, planEncadrementByPost,
  ]);
};

export interface UseDraftCheckEffectDeps {
  selectedDate: any;
  setBridgeDate: any;
  setDraftAvailable: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 539 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useDraftCheckEffect = (deps: UseDraftCheckEffectDeps) => {
  const { selectedDate, setBridgeDate, setDraftAvailable } = deps;
  return useEffect(() => {
    if (!selectedDate) return;
    const draft = localStorage.getItem(`draft_production_${selectedDate}`);
    setDraftAvailable(!!draft);

    const parts = selectedDate.split('-');
    if (parts.length === 3) {
      const yDateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0);
      const yesterdayDateObj = new Date(yDateObj);
      yesterdayDateObj.setDate(yDateObj.getDate() - 1);
      setBridgeDate(format(yesterdayDateObj, 'yyyy-MM-dd'));
    }
  }, [selectedDate]);
};
