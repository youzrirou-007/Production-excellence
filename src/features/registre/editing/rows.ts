import { createEmptyMinage, createEmptyDeblayage, createEmptyMaintenance, createEmptyBoulonnage } from '../lib/rows';

export interface AddMinageRowForSectorDeps {
  getPostState: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const addMinageRowForSector = (deps: AddMinageRowForSectorDeps, postName: string, sector: string) => {
  const { getPostState } = deps;
  
    const { setMinageRows, minageRows } = getPostState(postName);
    setMinageRows([
      ...minageRows,
      {
        rowId: `minage_add_${Math.random().toString(36).substr(2, 9)}`,
        plan: createEmptyMinage(sector),
        reel: createEmptyMinage(sector)
      }
    ]);
  };

export interface DeleteMinageRowDeps {
  getPostState: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const deleteMinageRow = (deps: DeleteMinageRowDeps, postName: string, index: number) => {
  const { getPostState } = deps;
  
    const { setMinageRows } = getPostState(postName);
    setMinageRows(prev => prev.filter((_, i) => i !== index));
  };

export interface AddDeblayageRowDeps {
  getPostState: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const addDeblayageRow = (deps: AddDeblayageRowDeps, postName: string) => {
  const { getPostState } = deps;
  
    const { setDeblayageRows, deblayageRows } = getPostState(postName);
    let start = '07:00';
    let end = '14:00';
    if (postName === 'Poste 1') { start = '07:00'; end = '14:00'; }
    else if (postName === 'Poste 2') { start = '15:00'; end = '22:00'; }
    else if (postName === 'Poste 3') { start = '23:00'; end = '06:00'; }

    setDeblayageRows([
      ...deblayageRows,
      {
        rowId: `deblayage_add_${Math.random().toString(36).substr(2, 9)}`,
        plan: createEmptyDeblayage('Imiter 1', start, end),
        reel: createEmptyDeblayage('Imiter 1', start, end)
      }
    ]);
  };

export interface DeleteDeblayageRowDeps {
  getPostState: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const deleteDeblayageRow = (deps: DeleteDeblayageRowDeps, postName: string, index: number) => {
  const { getPostState } = deps;
  
    const { setDeblayageRows } = getPostState(postName);
    setDeblayageRows(prev => prev.filter((_, i) => i !== index));
  };

export interface AddMaintenanceRowDeps {
  getPostState: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const addMaintenanceRow = (deps: AddMaintenanceRowDeps, postName: string) => {
  const { getPostState } = deps;
  
    const { setMaintenanceRows, maintenanceRows } = getPostState(postName);
    setMaintenanceRows([
      ...maintenanceRows,
      {
        rowId: `maintenance_add_${Math.random().toString(36).substr(2, 9)}`,
        plan: createEmptyMaintenance(),
        reel: createEmptyMaintenance()
      }
    ]);
  };

export interface DeleteMaintenanceRowDeps {
  getPostState: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const deleteMaintenanceRow = (deps: DeleteMaintenanceRowDeps, postName: string, index: number) => {
  const { getPostState } = deps;
  
    const { setMaintenanceRows } = getPostState(postName);
    setMaintenanceRows(prev => prev.filter((_, i) => i !== index));
  };

export interface AddBoulonnageRowDeps {
  getPostState: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const addBoulonnageRow = (deps: AddBoulonnageRowDeps, postName: string) => {
  const { getPostState } = deps;
  
    const { setBoulonnageRows, boulonnageRows } = getPostState(postName);
    setBoulonnageRows([
      ...boulonnageRows,
      {
        rowId: `boulonnage_add_${Math.random().toString(36).substr(2, 9)}`,
        plan: createEmptyBoulonnage(),
        reel: createEmptyBoulonnage()
      }
    ]);
  };

export interface DeleteBoulonnageRowDeps {
  getPostState: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const deleteBoulonnageRow = (deps: DeleteBoulonnageRowDeps, postName: string, index: number) => {
  const { getPostState } = deps;
  
    const { setBoulonnageRows } = getPostState(postName);
    setBoulonnageRows(prev => prev.filter((_, i) => i !== index));
  };

export interface AddDeblayageRowForSectorDeps {
  getPostState: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const addDeblayageRowForSector = (deps: AddDeblayageRowForSectorDeps, postName: string, sector: string) => {
  const { getPostState } = deps;
  
    const { setDeblayageRows, deblayageRows } = getPostState(postName);
    let start = '07:00';
    let end = '14:00';
    if (postName === 'Poste 1') { start = '07:00'; end = '14:00'; }
    else if (postName === 'Poste 2') { start = '15:00'; end = '22:00'; }
    else if (postName === 'Poste 3') { start = '23:00'; end = '06:00'; }

    setDeblayageRows([
      ...deblayageRows,
      {
        rowId: `deblayage_add_${Math.random().toString(36).substr(2, 9)}`,
        plan: createEmptyDeblayage(sector, start, end),
        reel: createEmptyDeblayage(sector, start, end)
      }
    ]);
  };
