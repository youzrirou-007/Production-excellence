import { useEffect } from 'react';
import { query, collection, where, onSnapshot, doc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../../lib/firebase';
import { isResolvedStatus } from '../../../lib/nonRealisation';
import { PRESENCE_ACTIVITY } from '../../../lib/planPresence';
import { subscribeShared } from '../../../lib/sharedData';
import { normalizeWagonsHistory } from '../../../lib/wagonsTarget';
import { isDateInClosedMonth, sealDocRef, firstSealedMsOf } from '../../../lib/registerSeal';
import { ClosuresMap } from '../../../lib/closurePeriods';
import { getDocId } from '../../../lib/siteHelpers';
import type { ApprovalRequest } from '../../../lib/approvals';

export interface UsePendingUnsealEffectDeps {
  activeSiteId: any;
  selectedDate: any;
  setPendingUnsealRequest: any;
  user: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 517 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const usePendingUnsealEffect = (deps: UsePendingUnsealEffectDeps) => {
  const { activeSiteId, selectedDate, setPendingUnsealRequest, user } = deps;
  return useEffect(() => {
    if (!selectedDate || !user?.uid) { setPendingUnsealRequest(null); return; }
    const q = query(collection(db, 'approval_requests'), where('requestedByUid', '==', user.uid));
    const unsub = onSnapshot(q, (snap) => {
      const targetId = getDocId(activeSiteId, selectedDate);
      const found = snap.docs
        .map(d => ({ id: d.id, ...(d.data() as any) } as ApprovalRequest))
        .find(r => r.type === 'unseal_register' && r.targetId === targetId && r.status === 'pending');
      setPendingUnsealRequest(found || null);
    }, (err) => {
      console.warn("Lecture des demandes de descellement impossible :", err.message);
      setPendingUnsealRequest(null);
    });
    return () => unsub();
  }, [selectedDate, activeSiteId, user?.uid]);
};

export interface UseFirstSealEffectDeps {
  activeSiteId: any;
  selectedDate: any;
  setFirstSealedMs: any;
  user: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 505 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useFirstSealEffect = (deps: UseFirstSealEffectDeps) => {
  const { activeSiteId, selectedDate, setFirstSealedMs, user } = deps;
  return useEffect(() => {
    if (!selectedDate || !user) { setFirstSealedMs(null); return; }
    setFirstSealedMs(null);
    const unsub = onSnapshot(sealDocRef(getDocId(activeSiteId, selectedDate)), (snap) => {
      setFirstSealedMs(snap.exists() ? firstSealedMsOf(snap.data()) : null);
    }, (err) => {
      console.warn("Lecture du premier scellement impossible :", err.message);
      setFirstSealedMs(null);
    });
    return () => unsub();
  }, [selectedDate, activeSiteId, user]);
};

export interface UseClosuresEffectDeps {
  selectedDate: any;
  setClosuresMap: any;
  setIsMonthClosed: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 488 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useClosuresEffect = (deps: UseClosuresEffectDeps) => {
  const { selectedDate, setClosuresMap, setIsMonthClosed } = deps;
  return useEffect(() => {
    if (!selectedDate) return;
    const unsubClosure = onSnapshot(doc(db, 'settings', 'closures'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setIsMonthClosed(isDateInClosedMonth(selectedDate, data));
        setClosuresMap(data as ClosuresMap); // pour le filtre mensuel des Archives (Règle B)
      } else {
        setIsMonthClosed(false);
        setClosuresMap({});
      }
    }, (err) => {
      console.warn("Error reading closures settings:", err);
    });
    return () => unsubClosure();
  }, [selectedDate]);
};

export interface UseRealtimeListenersEffectDeps {
  markLoaded: any;
  setAllPlanningSheets: any;
  setAllProductionDocs: any;
  setChantiers: any;
  setEmployees: any;
  setPlannings: any;
  setPlatformSettings: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 399 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useRealtimeListenersEffect = (deps: UseRealtimeListenersEffectDeps) => {
  const { markLoaded, setAllPlanningSheets, setAllProductionDocs, setChantiers, setEmployees, setPlannings, setPlatformSettings } = deps;
  return useEffect(() => {
    // 1. Chantiers (les Archives se calculent depuis les registres `production`, il n'y a plus de copie figée à lire)
    const unsubChan = subscribeShared('chantiers', {}, (docs) => {
      setChantiers(docs); markLoaded('chantiers');
    }, (err) => {
      console.warn("Permission logs on Snapshot chantiers:", err.message); markLoaded('chantiers');
    });

    // 3. Personnel
    const unsubRH = subscribeShared('personnel', {}, (docs) => {
      setEmployees(docs); markLoaded('rh');
    }, (err) => {
      console.warn("Permission logs on Snapshot personnel:", err.message); markLoaded('rh');
    });

    // 4. Plans
    const qPlan = query(collection(db, 'planning'));
    const unsubPlan = onSnapshot(qPlan, (snapshot) => {
      setPlannings(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }))); markLoaded('plannings');
    }, (err) => {
      console.warn("Permission logs on Snapshot planning:", err.message); markLoaded('plannings');
    });

    // 6. Platform Settings Restrictive lists
    const unsubSettings = onSnapshot(doc(db, 'settings', 'platform'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setPlatformSettings(prev => ({
          ...prev,
          sectors: data.sectors || ['Imiter 1', 'Imiter 2', 'Imiter Est'],
          engines: data.engines || ['ST2D 1', 'ST2D 3', 'ST2D 4', 'ST2D 5', 'ST2D 6', 'ST2G'],
          oils: data.oils || ['Huile Moteur 15W40', 'Huile Hydraulique HV46', 'Huile Hydraulique HV68', 'Huile Transmission SAE30', 'Huile Transmission SAE50', 'Graisse Extrême Pression'],
          defaultWagonsTarget: data.defaultWagonsTarget !== undefined ? data.defaultWagonsTarget : 45,
          wagonsTargetHistory: normalizeWagonsHistory(data.wagonsTargetHistory),
          // capacités réelles des godets LHD (sinon les volumes Déblayage restent figés sur 1.7 / 2.0 en dur)
          lhdBucketCapacities: data.lhdBucketCapacities || {
            'ST2D': 1.7, 'ST2D 1': 1.7, 'ST2D 3': 1.7, 'ST2D 4': 1.7,
            'ST2D 5': 1.7, 'ST2D 6': 1.7, 'ST2G': 2.0,
          }
        }));
      }
      markLoaded('settings');
    }, (err) => {
      console.warn("Permission logs on Snapshot setting platform:", err.message); markLoaded('settings');
    });

    // 6b. Operational Settings Configuration
    const unsubOpSettings = onSnapshot(doc(db, 'platform_settings', 'config'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setPlatformSettings(prev => ({
          ...prev,
          advance_18m: data.advance_18m ?? 1.7,
          advance_24m: data.advance_24m ?? 2.3
        }));
      }
      markLoaded('opSettings');
    }, (err) => {
      console.warn("Permission logs on Snapshot setting platform config:", err.message); markLoaded('opSettings');
    });

    // 7. Daily Planning Sheets (for notifications of unfilled plannings)
    // Abonnements partagés (lib/sharedData.ts). Le métrage cumulé par chantier (barres de progression) lit tout l'historique
    // des registres : pas de fenêtre ici tant que ce cumul n'est pas pré-calculé.
    const unsubDailyPlannings = subscribeShared('daily_planning_sheets', {}, (sheets) => {
      setAllPlanningSheets(sheets);
    }, (err) => {
      console.warn("Permission logs on Snapshot daily_planning_sheets:", err.message);
    });

    // 8. Production (for checking unfilled plannings)
    const unsubProduction = subscribeShared('production', {}, (docs) => {
      setAllProductionDocs(docs);
    }, (err) => {
      console.warn("Permission logs on Snapshot production:", err.message);
    });

    return () => {
      unsubChan();
      unsubRH(); 
      unsubPlan(); 
      unsubSettings(); 
      unsubOpSettings();
      unsubDailyPlannings();
      unsubProduction();
    };
  }, []);
};

export interface UsePresenceCausesEffectDeps {
  selectedDate: any;
  setPresenceExplanations: any;
  setResolvedExplanationIds: any;
  user: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 194 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const usePresenceCausesEffect = (deps: UsePresenceCausesEffectDeps) => {
  const { selectedDate, setPresenceExplanations, setResolvedExplanationIds, user } = deps;
  return useEffect(() => {
    if (!user || !selectedDate) return;

    const q = query(
      collection(db, 'non_realisation_explanations'),
      where('date', '==', selectedDate)
    );

    const unsub = onSnapshot(q, (snap) => {
      const ids = new Set<string>();
      const presence: Record<string, any> = {};
      snap.docs.forEach(d => {
        const data = d.data();
        if (isResolvedStatus(data.status)) ids.add(d.id);
        if (data.activity === PRESENCE_ACTIVITY) presence[d.id] = data;
      });
      setResolvedExplanationIds(ids);
      setPresenceExplanations(presence);
    }, (err) => {
      handleFirestoreError(err, OperationType.GET, 'non_realisation_explanations');
    });

    return () => unsub();
  }, [user, selectedDate]);
};

export interface UseRegisterHistoryEffectDeps {
  selectedDate: any;
  setHistoryOpen: any;
  setRegisterHistory: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 144 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useRegisterHistoryEffect = (deps: UseRegisterHistoryEffectDeps) => {
  const { selectedDate, setHistoryOpen, setRegisterHistory } = deps;
  return useEffect(() => {
    setHistoryOpen(false);
    if (!selectedDate) { setRegisterHistory([]); return; }
    const q = query(collection(db, 'audit_logs'), where('targetDate', '==', selectedDate));
    const unsub = onSnapshot(q, snap => {
      setRegisterHistory(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))
        .filter((l: any) => l.action === 'DESCELLAGE' || l.action === 'RESCELLEMENT')
        .sort((a: any, b: any) => String(b.timestamp || '').localeCompare(String(a.timestamp || ''))));
    }, () => setRegisterHistory([]));
    return () => unsub();
  }, [selectedDate]);
};
