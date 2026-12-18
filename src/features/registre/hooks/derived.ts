import React from 'react';
import { computeSealedChantierMeterageMap } from '../../../lib/chantierProgress';
import { isSealedRegister } from '../../../lib/registerStatus';
import { buildAlignedDays } from '../../../lib/alignedDays';
import { format } from 'date-fns';
import { serverNow } from '../../../lib/serverClock';
import { buildDaySummaries } from '../../../lib/daySummaries';
import { getWagonsTargetForRegisterDate } from '../../../lib/wagonsTarget';
import { isPresenceTracked, detectPresenceGapsForDoc } from '../../../lib/planPresence';

export interface UsePresenceGapsDeps {
  EMPTY_ENCADREMENT_PLAN: any;
  chantiers: any;
  employees: any;
  getPostState: any;
  nameOfMatricule: any;
  noPlanFound: any;
  p1BoulonnageRows: any;
  p1ChiefMatricule: any;
  p1DeblayageRows: any;
  p1ExtractionRows: any;
  p1MaintenanceRows: any;
  p1MinageRows: any;
  p1SecondChiefMatricule: any;
  p1SectorChefs: any;
  p2BoulonnageRows: any;
  p2ChiefMatricule: any;
  p2DeblayageRows: any;
  p2ExtractionRows: any;
  p2MaintenanceRows: any;
  p2MinageRows: any;
  p2SecondChiefMatricule: any;
  p2SectorChefs: any;
  p3BoulonnageRows: any;
  p3ChiefMatricule: any;
  p3DeblayageRows: any;
  p3ExtractionRows: any;
  p3MaintenanceRows: any;
  p3MinageRows: any;
  p3SecondChiefMatricule: any;
  p3SectorChefs: any;
  planEncadrementByPost: any;
  sectorBoutefeusByPost: any;
  selectedDate: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 859 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const usePresenceGaps = (deps: UsePresenceGapsDeps) => {
  const { EMPTY_ENCADREMENT_PLAN, chantiers, employees, getPostState, nameOfMatricule, noPlanFound, p1BoulonnageRows, p1ChiefMatricule, p1DeblayageRows, p1ExtractionRows, p1MaintenanceRows, p1MinageRows, p1SecondChiefMatricule, p1SectorChefs, p2BoulonnageRows, p2ChiefMatricule, p2DeblayageRows, p2ExtractionRows, p2MaintenanceRows, p2MinageRows, p2SecondChiefMatricule, p2SectorChefs, p3BoulonnageRows, p3ChiefMatricule, p3DeblayageRows, p3ExtractionRows, p3MaintenanceRows, p3MinageRows, p3SecondChiefMatricule, p3SectorChefs, planEncadrementByPost, sectorBoutefeusByPost, selectedDate } = deps;
  return React.useMemo(() => {
    if (!isPresenceTracked(selectedDate) || noPlanFound) return [];
    const postOf = (pName: string) => {
      const st = getPostState(pName);
      return {
        minage: st.minageRows, deblayage: st.deblayageRows, boulonnage: st.boulonnageRows,
        extraction: st.extractionRows, maintenance: st.maintenanceRows,
        sectorChefs: st.sectorChefs, chiefMatricule: st.chiefMatricule, secondChiefMatricule: st.secondChiefMatricule,
        sectorBoutefeus: sectorBoutefeusByPost[pName] || {},
        planEncadrement: planEncadrementByPost[pName] || EMPTY_ENCADREMENT_PLAN,
      };
    };
    return detectPresenceGapsForDoc(
      { date: selectedDate, postes: { poste1: postOf('Poste 1'), poste2: postOf('Poste 2'), poste3: postOf('Poste 3') } },
      { nameOf: nameOfMatricule, chantierName: (id) => chantiers.find(c => c.id === id)?.name || '' },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedDate, noPlanFound, employees, chantiers, sectorBoutefeusByPost, planEncadrementByPost,
    p1MinageRows, p1DeblayageRows, p1BoulonnageRows, p1ExtractionRows, p1MaintenanceRows, p1SectorChefs, p1ChiefMatricule, p1SecondChiefMatricule,
    p2MinageRows, p2DeblayageRows, p2BoulonnageRows, p2ExtractionRows, p2MaintenanceRows, p2SectorChefs, p2ChiefMatricule, p2SecondChiefMatricule,
    p3MinageRows, p3DeblayageRows, p3BoulonnageRows, p3ExtractionRows, p3MaintenanceRows, p3SectorChefs, p3ChiefMatricule, p3SecondChiefMatricule,
  ]);
};

export interface UseArchiveRowsDeps {
  allPlanningSheets: any;
  allProductionDocs: any;
  archiveMonth: any;
  closuresMap: any;
  platformSettings: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 231 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useArchiveRows = (deps: UseArchiveRowsDeps) => {
  const { allPlanningSheets, allProductionDocs, archiveMonth, closuresMap, platformSettings } = deps;
  return React.useMemo(() => {
    const sealedDocs = allProductionDocs.filter(d => isSealedRegister(d));
    const days = buildAlignedDays({
      reportType: 'month',
      filterMonth: archiveMonth,
      closures: closuresMap,
      productionDocs: sealedDocs,
      planningSheets: allPlanningSheets,
      todayStr: format(new Date(serverNow()), 'yyyy-MM-dd')
    }).filter(d => !!d.prodDoc);
    // Attention : `Map` est ici l'icône lucide-react, pas la structure JS : on passe par un simple objet.
    const docByDate: Record<string, any> = {};
    days.forEach(d => { docByDate[d.prodDate] = d.prodDoc; });
    return buildDaySummaries(days, {
      advances: platformSettings,
      wagonsTargetOf: (registerDate: string) => getWagonsTargetForRegisterDate(platformSettings, registerDate)
    })
      .map(sum => {
        const reg = docByDate[sum.date];
        return {
          ...sum,
          secretary: reg?.sealedByName || (reg?.operator ? String(reg.operator).split('@')[0] : ''),
          lastUpdated: reg?.timestamp || ''
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [allProductionDocs, allPlanningSheets, archiveMonth, closuresMap, platformSettings]);
};

export interface UseChantierRealMeterageMapDeps {
  allProductionDocs: any;
  chantiers: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 173 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useChantierRealMeterageMap = (deps: UseChantierRealMeterageMapDeps) => {
  const { allProductionDocs, chantiers } = deps;
  // Règle n°12 (Yahya) : seuls les registres SCELLÉS comptent dans la barre d'avancement (comme la page Chantiers)
  return React.useMemo(() => computeSealedChantierMeterageMap(allProductionDocs, chantiers), [chantiers, allProductionDocs]);
};
