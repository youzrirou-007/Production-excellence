import type { ExcelMaintenance, ExcelBoulonnage, ExcelMinage, ExcelDeblayage } from '../types';
import { tagRowKey, POST_HOURS } from '../lib/rows';
import { annexFieldsReset } from '../../../lib/annexPlanRow';
import { recalculateExplosivesIfNeeded } from '../lib/explosives';

export interface AddRowToMaintenanceDeps {
  maintenanceRowsByPost: any;
  setMaintenanceRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const addRowToMaintenance = (deps: AddRowToMaintenanceDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3') => {
  const { maintenanceRowsByPost, setMaintenanceRowsByPost } = deps;
  
    const currentRows = maintenanceRowsByPost[post] || [];
    // Ligne ajoutée manuellement : rôle choisissable (Mécanicien / Chaudronnier / Électricien),
    // au lieu d'être codé en dur « Mécanicien ». Défaut = MÉCANICIEN, modifiable via le select.
    const newRow: ExcelMaintenance = {
      roleLabel: 'MÉCANICIEN',
      agentMatricule: '',
      agentName: '',
      engineId: '',
      engineCode: '',
      hoursSpent: 3,
      workDescription: '',
      custom: true
    };
    setMaintenanceRowsByPost(prev => ({
      ...prev,
      [post]: [...currentRows, tagRowKey(newRow)]
    }));
  };

export interface DeleteMaintenanceRowAtDeps {
  setMaintenanceRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const deleteMaintenanceRowAt = (deps: DeleteMaintenanceRowAtDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number) => {
  const { setMaintenanceRowsByPost } = deps;
  
    setMaintenanceRowsByPost(prev => ({
      ...prev,
      [post]: prev[post].filter((_, idx) => idx !== index)
    }));
  };

export interface AddRowToBoulonnageSectorDeps {
  boulonnageRowsByPost: any;
  setBoulonnageRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const addRowToBoulonnageSector = (deps: AddRowToBoulonnageSectorDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', sec: string) => {
  const { boulonnageRowsByPost, setBoulonnageRowsByPost } = deps;
  
    const currentRows = boulonnageRowsByPost[post] || [];
    let lastIndex = -1;
    for (let i = 0; i < currentRows.length; i++) {
      if (currentRows[i].sectorGroup === sec) {
        lastIndex = i;
      }
    }

    const newRow: ExcelBoulonnage = {
      chantierId: '', minerMatricule: '', minerName: '', assistantMatricule: '', assistantName: '',
      ...(annexFieldsReset('Boulonnage') as any),
      sectorGroup: sec
    };

    const clone = [...currentRows];
    if (lastIndex !== -1) {
      clone.splice(lastIndex + 1, 0, tagRowKey(newRow));
    } else {
      clone.push(tagRowKey(newRow));
    }
    setBoulonnageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

export interface IsBoulonnageRowRemovableDeps {
  boulonnageRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const isBoulonnageRowRemovable = (deps: IsBoulonnageRowRemovableDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => {
  const { boulonnageRowsByPost } = deps;
  
    const currentRows = boulonnageRowsByPost[post] || [];
    return !!currentRows[flatIdx];
  };

export interface DeleteBoulonnageRowAtDeps {
  setBoulonnageRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const deleteBoulonnageRowAt = (deps: DeleteBoulonnageRowAtDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => {
  const { setBoulonnageRowsByPost } = deps;
  
    setBoulonnageRowsByPost(prev => ({
      ...prev,
      [post]: prev[post].filter((_, idx) => idx !== flatIdx)
    }));
  };

export interface AddBoltingForSectorDeps {
  addRowToBoulonnageSector: any;
  safeAlert: any;
  setActiveSheetTab: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const addBoltingForSector = (deps: AddBoltingForSectorDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', sector: string) => {
  const { addRowToBoulonnageSector, safeAlert, setActiveSheetTab } = deps;
  
    addRowToBoulonnageSector(post, sector);
    setActiveSheetTab('boulonnage');
    safeAlert(`Ligne de boulonnage ajoutée pour le secteur ${sector} (${post}). Remplissez l'équipe et le chantier sur l'onglet Boulonnage.`, "Boulonnage Secteur", "success");
  };

export interface AddRowToMinageSectorDeps {
  minageRowsByPost: any;
  platformSettings: any;
  setMinageRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const addRowToMinageSector = (deps: AddRowToMinageSectorDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', sec: string) => {
  const { minageRowsByPost, platformSettings, setMinageRowsByPost } = deps;
  
    const currentRows = minageRowsByPost[post] || [];
    let lastIndex = -1;
    for (let i = 0; i < currentRows.length; i++) {
      if (currentRows[i].sectorGroup === sec) {
        lastIndex = i;
      }
    }

    const newRow: ExcelMinage = recalculateExplosivesIfNeeded({
      chantierId: '', chiefMatricule: '', chiefName: '', minerMatricule: '', minerName: '',
      assistantMatricule: '', assistantName: '', gallerySize: null, advanceType: '', plannedHoles: 0, realHoles: 0,
      realRounds: 1, barType: '1.8m', meterage: 0, anfo: 0, tovex: 0, amorces: 0,
      sectorGroup: sec, explosivesManualOverride: false
    }, platformSettings);

    const clone = [...currentRows];
    if (lastIndex !== -1) {
      clone.splice(lastIndex + 1, 0, tagRowKey(newRow));
    } else {
      clone.push(tagRowKey(newRow));
    }
    setMinageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

export interface IsMinageRowRemovableDeps {
  minageRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const isMinageRowRemovable = (deps: IsMinageRowRemovableDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => {
  const { minageRowsByPost } = deps;
  
    const currentRows = minageRowsByPost[post] || [];
    const row = currentRows[flatIdx];
    if (!row) return false;
    const sec = row.sectorGroup || 'Autres / Non classés';
    const sectorIndices = currentRows
      .map((r, i) => r.sectorGroup === sec ? i : -1)
      .filter(i => i !== -1);
      
    return sectorIndices.length > 1;
  };

export interface DeleteMinageRowAtDeps {
  setMinageRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const deleteMinageRowAt = (deps: DeleteMinageRowAtDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => {
  const { setMinageRowsByPost } = deps;
  
    setMinageRowsByPost(prev => {
      const rows = [...(prev[post] || [])];
      if (!rows[flatIdx]) return prev;
      rows.splice(flatIdx, 1);
      return {
        ...prev,
        [post]: rows
      };
    });
  };

export interface AddRowToDeblayageSectorDeps {
  deblayageRowsByPost: any;
  setDeblayageRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const addRowToDeblayageSector = (deps: AddRowToDeblayageSectorDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', sec: string) => {
  const { deblayageRowsByPost, setDeblayageRowsByPost } = deps;
  
    const currentRows = deblayageRowsByPost[post] || [];
    let lastIndex = -1;
    for (let i = 0; i < currentRows.length; i++) {
      if (currentRows[i].sectorGroup === sec) {
        lastIndex = i;
      }
    }

    const newRow: ExcelDeblayage = {
      chantierId: '', driverMatricule: '', driverName: '', engineId: '', engineCode: '',
      godets: 0, volumeEstimated: 0, hoursWorked: POST_HOURS[post].duration,
      sectorGroup: sec
    };

    const clone = [...currentRows];
    if (lastIndex !== -1) {
      clone.splice(lastIndex + 1, 0, tagRowKey(newRow));
    } else {
      clone.push(tagRowKey(newRow));
    }
    setDeblayageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

export interface AddStockRowToDeblayageSectorDeps {
  deblayageRowsByPost: any;
  setDeblayageRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const addStockRowToDeblayageSector = (deps: AddStockRowToDeblayageSectorDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', sec: string) => {
  const { deblayageRowsByPost, setDeblayageRowsByPost } = deps;
  
    const currentRows = deblayageRowsByPost[post] || [];
    let lastIndex = -1;
    for (let i = 0; i < currentRows.length; i++) {
      if (currentRows[i].sectorGroup === sec) {
        lastIndex = i;
      }
    }

    const newRow: ExcelDeblayage = {
      chantierId: 'stock_TAILLE_STK',
      driverMatricule: '', driverName: '', engineId: '', engineCode: '',
      godets: 0, volumeEstimated: 0, hoursWorked: POST_HOURS[post].duration,
      sectorGroup: sec
    };

    const clone = [...currentRows];
    if (lastIndex !== -1) {
      clone.splice(lastIndex + 1, 0, tagRowKey(newRow));
    } else {
      clone.push(tagRowKey(newRow));
    }
    setDeblayageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

export interface AddGoulouteRowToDeblayageSectorDeps {
  deblayageRowsByPost: any;
  setDeblayageRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const addGoulouteRowToDeblayageSector = (deps: AddGoulouteRowToDeblayageSectorDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3') => {
  const { deblayageRowsByPost, setDeblayageRowsByPost } = deps;
  
    const sec = 'Imiter Est';
    const currentRows = deblayageRowsByPost[post] || [];
    let lastIndex = -1;
    for (let i = 0; i < currentRows.length; i++) {
      if (currentRows[i].sectorGroup === sec) lastIndex = i;
    }
    const newRow: ExcelDeblayage = {
      chantierId: 'goulotte_BURE',
      driverMatricule: '', driverName: '', engineId: '', engineCode: '',
      godets: 0, volumeEstimated: 0, hoursWorked: POST_HOURS[post].duration,
      sectorGroup: sec
    };
    const clone = [...currentRows];
    if (lastIndex !== -1) clone.splice(lastIndex + 1, 0, tagRowKey(newRow));
    else clone.push(tagRowKey(newRow));
    setDeblayageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

export interface AddFosseRowToDeblayageSectorDeps {
  deblayageRowsByPost: any;
  setDeblayageRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const addFosseRowToDeblayageSector = (deps: AddFosseRowToDeblayageSectorDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3') => {
  const { deblayageRowsByPost, setDeblayageRowsByPost } = deps;
  
    const sec = 'Imiter Est';
    const currentRows = deblayageRowsByPost[post] || [];
    let lastIndex = -1;
    for (let i = 0; i < currentRows.length; i++) {
      if (currentRows[i].sectorGroup === sec) lastIndex = i;
    }
    const newRow: ExcelDeblayage = {
      chantierId: 'fosse_BURE',
      driverMatricule: '', driverName: '', engineId: '', engineCode: '',
      godets: 0, volumeEstimated: 0, hoursWorked: POST_HOURS[post].duration,
      sectorGroup: sec
    };
    const clone = [...currentRows];
    if (lastIndex !== -1) clone.splice(lastIndex + 1, 0, tagRowKey(newRow));
    else clone.push(tagRowKey(newRow));
    setDeblayageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

export interface IsDeblayageRowRemovableDeps {
  deblayageRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const isDeblayageRowRemovable = (deps: IsDeblayageRowRemovableDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => {
  const { deblayageRowsByPost } = deps;
  
    const currentRows = deblayageRowsByPost[post] || [];
    const row = currentRows[flatIdx];
    if (!row) return false;
    // Les activités spéciales de Bure sont toujours supprimables (ajouts purement optionnels)
    if (row.chantierId === 'goulotte_BURE' || row.chantierId === 'fosse_BURE') return true;
    const sec = row.sectorGroup || 'Autres / Non classés';
    
    const sectorIndices = currentRows
      .map((r, i) => r.sectorGroup === sec ? i : -1)
      .filter(i => i !== -1);
      
    return sectorIndices.length > 1;
  };

export interface DeleteDeblayageRowAtDeps {
  setDeblayageRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const deleteDeblayageRowAt = (deps: DeleteDeblayageRowAtDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => {
  const { setDeblayageRowsByPost } = deps;
  
    setDeblayageRowsByPost(prev => ({
      ...prev,
      [post]: prev[post].filter((_, idx) => idx !== flatIdx)
    }));
  };
