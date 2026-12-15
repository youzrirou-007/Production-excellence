import type { PostEncadrementPlan } from '../types';

export interface EncadrementPlanFromSheetDeps {
  EMPTY_ENCADREMENT_PLAN: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const encadrementPlanFromSheet = (deps: EncadrementPlanFromSheetDeps, sheet: any, pName: string): PostEncadrementPlan => {
  const { EMPTY_ENCADREMENT_PLAN } = deps;
  
    if (!sheet) return EMPTY_ENCADREMENT_PLAN;
    const pk = pName === 'Poste 1' ? 'poste1' : pName === 'Poste 2' ? 'poste2' : 'poste3';
    const chiefsSrc = sheet?.postes?.[pk]?.sectorChiefs || sheet?.sectorChiefs?.[pName] || {};
    const bfSrc = sheet?.postes?.[pk]?.sectorBoutefeus || sheet?.sectorBoutefeus?.[pName] || {};
    const pick = (src: any) => {
      const out: Record<string, string> = {};
      ['Imiter 2', 'Imiter 1', 'Imiter Est'].forEach(sec => {
        const v = typeof src?.[sec] === 'string' ? src[sec].trim().toUpperCase() : '';
        if (v) out[sec] = v;
      });
      return out;
    };
    return { sectorChiefs: pick(chiefsSrc), sectorBoutefeus: pick(bfSrc) };
  };

export interface BuildDefaultSectorChefsDeps {
  employees: any;
  encadrementPlanFromSheet: any;
  plannings: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const buildDefaultSectorChefs = (deps: BuildDefaultSectorChefsDeps, pName: string, yesterdayStr: string, planSheet?: any) => {
  const { employees, encadrementPlanFromSheet, plannings } = deps;
  
    const activeChefs = employees.filter(e => e.fonction === 'CHEF' && e.status === 'actif');
    const shiftPlans = plannings.filter(p => p.date === yesterdayStr && p.post === pName);

    const plannedChiefs = encadrementPlanFromSheet(planSheet, pName).sectorChiefs;
    const getSectorChefDefault = (sec: string) => {
      // 1. Le chef PLANIFIÉ dans la fiche de la veille (Planification).
      if (plannedChiefs[sec]) {
        const emp = employees.find(e => (e.matricule || '').trim().toUpperCase() === plannedChiefs[sec]);
        return { matricule: plannedChiefs[sec], name: emp ? `${emp.nom || ''} ${emp.prenom || ''}`.trim() : '' };
      }
      const planSec = shiftPlans.find(
        p => p.type === 'minage' && 
        (p.sector || '').toLowerCase() === sec.toLowerCase() && 
        p.chiefMatricule
      );
      if (planSec) {
        return {
          matricule: planSec.chiefMatricule,
          name: planSec.chiefName || ''
        };
      }
      const chf = activeChefs.find(e => (e.sector || '').toLowerCase() === sec.toLowerCase());
      return chf ? { matricule: chf.matricule || '', name: `${chf.nom || ''} ${chf.prenom || ''}`.trim() } : { matricule: '', name: '' };
    };

    return {
      'Imiter 2': { chiefMatricule: getSectorChefDefault('Imiter 2').matricule, chiefName: getSectorChefDefault('Imiter 2').name, secondChiefMatricule: '', secondChiefName: '' },
      'Imiter 1': { chiefMatricule: getSectorChefDefault('Imiter 1').matricule, chiefName: getSectorChefDefault('Imiter 1').name, secondChiefMatricule: '', secondChiefName: '' },
      'Imiter Est': { chiefMatricule: getSectorChefDefault('Imiter Est').matricule, chiefName: getSectorChefDefault('Imiter Est').name, secondChiefMatricule: '', secondChiefName: '' },
      'Autres / Non Classés': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' }
    };
  };
