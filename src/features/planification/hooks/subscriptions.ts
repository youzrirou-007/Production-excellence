import { useEffect } from 'react';
import { subscribeShared } from '../../../lib/sharedData';
import { isSealedRegister } from '../../../lib/registerStatus';
import { onSnapshot, doc, query, collection, where } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { getDocSiteId, getDocId } from '../../../lib/siteHelpers';
import { isFilledMaintenance } from '../lib/rows';
import { normalizeWagonsHistory } from '../../../lib/wagonsTarget';

export interface UseModificationRequestsEffectDeps {
  activeSiteId: any;
  selectedDate: any;
  setModRequests: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 686 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useModificationRequestsEffect = (deps: UseModificationRequestsEffectDeps) => {
  const { activeSiteId, selectedDate, setModRequests } = deps;
  return useEffect(() => {
    if (!selectedDate) {
      setModRequests([]);
      return;
    }
    const q = collection(db, 'daily_planning_sheets', getDocId(activeSiteId, selectedDate), 'modification_requests');
    const unsub = onSnapshot(q, (snapshot) => {
      const list: any[] = [];
      snapshot.forEach(docSnap => {
        list.push({ id: docSnap.id, ...docSnap.data() });
      });
      setModRequests(list);
    }, (err) => {
      console.error("Error listening modification_requests subcollection :", err);
    });
    return () => unsub();
  }, [selectedDate, activeSiteId]);
};

export interface UseDeletionLogsEffectDeps {
  profile: any;
  setDeletedLogs: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 626 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useDeletionLogsEffect = (deps: UseDeletionLogsEffectDeps) => {
  const { profile, setDeletedLogs } = deps;
  return useEffect(() => {
    if (!profile) return;

    const allowedRoles = ['admin', 'direction', 'responsible', 'secretary'];
    if (!allowedRoles.includes(profile.role)) return;

    const qDelLogs = query(collection(db, 'deleted_plannings_log'));
    const unsubDelLogs = onSnapshot(qDelLogs, (snapshot) => {
      const logsList: any[] = [];
      snapshot.docs.forEach(dDoc => {
        const dData = dDoc.data();
        logsList.push({
          id: dDoc.id,
          date: dData.date || 'Inconnu',
          deletedBy: dData.deletedBy || 'Inconnu',
          deletedAt: dData.deletedAt || '',
          details: dData.details || ''
        });
      });
      // Sort logs by deletedAt descending
      logsList.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
      setDeletedLogs(logsList);
    }, (err) => {
      console.warn("Permission logs on deleted_plannings_log:", err.message);
    });

    return () => unsubDelLogs();
  }, [profile]);
};

export interface UseCatalogsEffectDeps {
  activeSiteId: any;
  markLoaded: any;
  setChantiers: any;
  setEmployees: any;
  setPlatformSettings: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 560 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useCatalogsEffect = (deps: UseCatalogsEffectDeps) => {
  const { activeSiteId, markLoaded, setChantiers, setEmployees, setPlatformSettings } = deps;
  return useEffect(() => {
    // 2. Open mining work sites (scoped to the active site, comme le reste de la page)
    const qChan = query(collection(db, 'chantiers'), where('status', '==', 'ouvert'), where('siteId', '==', activeSiteId));
    const unsubChan = onSnapshot(qChan, (snapshot) => {
      setChantiers(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      markLoaded('chantiers');
    }, (err) => {
      console.warn("Lecture des chantiers impossible:", err.message);
      markLoaded('chantiers');
    });

    // 3. Personnel records
    const unsubRH = subscribeShared('personnel', {}, (docs) => {
      setEmployees(docs);
      markLoaded('rh');
    }, (err) => {
      console.warn("Lecture du personnel impossible:", err.message);
      markLoaded('rh');
    });

    // 5. Platform settings (Restrictive lists)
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
          lhdBucketCapacities: data.lhdBucketCapacities || {
            'ST2D': 1.7,
            'ST2D 1': 1.7,
            'ST2D 3': 1.7,
            'ST2D 4': 1.7,
            'ST2D 5': 1.7,
            'ST2D 6': 1.7,
            'ST2G': 2.0,
          }
        }));
      }
      markLoaded('settings');
    }, (err) => {
      console.warn("Permission logs on Snapshot setting platform:", err.message);
      markLoaded('settings');
    });

    const unsubOpSettings = onSnapshot(doc(db, 'platform_settings', 'config'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setPlatformSettings(prev => ({
          ...prev,
          advance_18m: data.advance_18m ?? 1.7,
          advance_24m: data.advance_24m ?? 2.3,
        }));
      }
      markLoaded('opSettings');
    }, (err) => {
      console.warn("Permission logs on Snapshot platform_settings config:", err.message);
      markLoaded('opSettings');
    });

    return () => { unsubChan(); unsubRH(); unsubSettings(); unsubOpSettings(); };
  }, [activeSiteId]);
};

export interface UseHistoryEffectDeps {
  activeSiteId: any;
  historyFrom: any;
  historyWanted: any;
  setPlanningsHistory: any;
  setProductionDates: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 472 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useHistoryEffect = (deps: UseHistoryEffectDeps) => {
  const { activeSiteId, historyFrom, historyWanted, setPlanningsHistory, setProductionDates } = deps;
  return useEffect(() => {
    if (!historyWanted) return;
    const mySite = activeSiteId || 'SMI';
    // 1. Load consolidated planning record history
    const unsubHist = subscribeShared('daily_planning_sheets', { from: historyFrom }, (docs) => {
      const historyList: any[] = [];
      docs.forEach(dData => {
        const dDoc = { id: dData.id as string };
        const date = dData.date || dDoc.id;
        // Seules les fiches du site actif : sinon « Ouvrir » / « Supprimer » agiraient sur la fiche d'un autre site.
        if (getDocSiteId(dDoc.id, date) !== mySite) return;
        const mainStatus = dData.status || 'brouillon';
        
        let consolidatedMinage: any[] = [];
        let consolidatedDeblayage: any[] = [];
        let consolidatedExtraction: any[] = [];
        let consolidatedMaintenance: any[] = [];
        
        if (dData.postes) {
          Object.values(dData.postes).forEach((pVal: any) => {
            if (pVal.minage) {
              const activeMinage = pVal.minage.filter((r: any) => 
                r.chantierId && r.chantierId.trim() !== '' && 
                (r.minerMatricule?.trim() || r.assistantMatricule?.trim() || r.minerName?.trim())
              );
              consolidatedMinage.push(...activeMinage);
            }
            if (pVal.deblayage) {
              const activeDeblayage = pVal.deblayage.filter((r: any) => 
                r.chantierId && r.chantierId.trim() !== '' &&
                (r.driverMatricule?.trim() || r.driverName?.trim() || r.engineId || Number(r.godets) > 0)
              );
              consolidatedDeblayage.push(...activeDeblayage);
            }
            if (pVal.extraction) {
              // extraction réelle = un treuilliste OU au moins un équipier ; le chantierName est toujours
              // rempli par sanitizeExtractionRows, donc il ne peut pas servir de critère « ligne remplie »
              const activeExtraction = pVal.extraction.filter((r: any) => {
                // lignes sauvegardées : equipier1..4 (pas un tableau equipiers)
                const nbEq = [r.equipier1, r.equipier2, r.equipier3, r.equipier4].filter((e: any) => String(e || '').trim()).length;
                return String(r.treuilliste || '').trim() || nbEq > 0;
              });
              consolidatedExtraction.push(...activeExtraction);
            }
            if (pVal.maintenance) {
              // même règle que la validation : un engin seul (sans mécanicien) compte comme intervention
              const activeMaintenance = pVal.maintenance.filter((r: any) => isFilledMaintenance(r));
              consolidatedMaintenance.push(...activeMaintenance);
            }
          });
        }
        
        historyList.push({
          id: dDoc.id,
          date,
          status: mainStatus,
          minageRows: consolidatedMinage,
          deblayageRows: consolidatedDeblayage,
          extractionRows: consolidatedExtraction,
          maintenanceRows: consolidatedMaintenance,
          operator: dData.operator || 'SMI USER',
          timestamp: dData.timestamp || ''
        });
      });
      // Sort history list by date desc
      historyList.sort((a, b) => b.date.localeCompare(a.date));
      setPlanningsHistory(historyList);
    }, (err) => {
      console.warn("Lecture de l'historique des fiches impossible:", err.message);
    });

    // 6. Jours dont le registre de production est RÉELLEMENT scellé (un simple modèle exporté du planning ne compte pas)
    const unsubProd = subscribeShared('production', { from: historyFrom }, (docs) => {
      const dates = new Set<string>();
      docs.forEach(dData => {
        const date = dData.date || dData.id;
        if (getDocSiteId(dData.id, date) !== mySite) return;
        if (!isSealedRegister(dData)) return;
        dates.add(date);
      });
      setProductionDates(dates);
    }, (err) => {
      console.warn("Permission warning or error reading production sub:", err.message);
    });

    return () => { unsubHist(); unsubProd(); };
  }, [activeSiteId, historyFrom, historyWanted]);
};

export interface UseClosuresEffectDeps {
  setClosuresMap: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 279 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useClosuresEffect = (deps: UseClosuresEffectDeps) => {
  const { setClosuresMap } = deps;
  return useEffect(() => {
    const unsubClosure = onSnapshot(doc(db, 'settings', 'closures'), (docSnap) => {
      setClosuresMap(docSnap.exists() ? (docSnap.data() || {}) : {});
    }, (err) => {
      console.warn("Error reading closures settings for planning:", err);
    });
    return () => unsubClosure();
  }, []);
};

export interface UseSondageStatusEffectDeps {
  activeSheetTab: any;
  setSealedRegsForSondage: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 132 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useSondageStatusEffect = (deps: UseSondageStatusEffectDeps) => {
  const { activeSheetTab, setSealedRegsForSondage } = deps;
  return useEffect(() => {
    if (activeSheetTab !== 'boulonnage') return;
    const unsub = subscribeShared('production', {}, (docs) => setSealedRegsForSondage((docs as any[]).filter(isSealedRegister)),
      (err) => console.warn('Lecture des registres (statut des sondages) impossible :', err));
    return () => unsub();
  }, [activeSheetTab]);
};
