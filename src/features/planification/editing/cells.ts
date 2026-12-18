import { recalculateExplosivesIfNeeded, meterageOfPlanRow } from '../lib/explosives';
import { isCreusementDivers } from '../../../lib/meterageGate';
import { isChantierTakenInPoste } from '../../../lib/minageDuplicates';
import { notify } from '../../../components/ToastHost';
import type { ExcelMinage, ExcelDeblayage, ExcelExtraction, ExcelMaintenance, ExcelBoulonnage } from '../types';
import { chantierSection, chantierAdvanceTypes, allowedBars, defaultBar, parseBar, parseSection, sectionForType, type AdvanceType, type BarType, type ChantierSondage } from '../../../lib/operationTypes';
import { getBucketCapacity } from '../../shared/workbook/buckets';
import { whole, tenth, annexFieldsReset } from '../../../lib/annexPlanRow';

export interface HandleToggleManualOverrideDeps {
  minageRowsByPost: any;
  platformSettings: any;
  setMinageRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const handleToggleManualOverride = (deps: HandleToggleManualOverrideDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', flatIdx: number) => {
  const { minageRowsByPost, platformSettings, setMinageRowsByPost } = deps;
  
    const clone = [...(minageRowsByPost[post] || [])];
    if (!clone[flatIdx]) return;
    const oldVal = clone[flatIdx].explosivesManualOverride;
    clone[flatIdx] = { ...clone[flatIdx], explosivesManualOverride: !oldVal };

    if (oldVal) {
      // Repasser en automatique, relancer compute
      clone[flatIdx] = recalculateExplosivesIfNeeded(clone[flatIdx], platformSettings);
    }
    setMinageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

export interface UpdateMinageCellDeps {
  chantiers: any;
  employees: any;
  minageRowsByPost: any;
  platformSettings: any;
  setMinageRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const updateMinageCell = (deps: UpdateMinageCellDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelMinage, value: any) => {
  const { chantiers, employees, minageRowsByPost, platformSettings, setMinageRowsByPost } = deps;
  
    const originalRows = minageRowsByPost[post] || [];

    // Décision de Yahya : un chantier = une seule ligne de minage par poste. Le choix est refusé, la ligne garde son chantier.
    if (field === 'chantierId' && value && isChantierTakenInPoste(originalRows, String(value), index)) {
      const name = chantiers.find((c: any) => c.id === value)?.name || 'ce chantier';
      notify({ type: 'error', title: 'Chantier en double', message: `Impossible : ${name} a déjà une ligne de minage au ${post}. Une galerie n'a qu'une seule ligne de minage par poste.` });
      return;
    }
    const clone = [...originalRows];
    if (!clone[index]) return;
    // Saisie manuelle : jamais de valeur négative ; trous et amorces sont des nombres entiers.
    let safeValue = value;
    if (field === 'plannedHoles' || field === 'amorces') {
      safeValue = Math.max(0, Math.round(Number(value) || 0));
    } else if (field === 'anfo' || field === 'tovex') {
      safeValue = Math.max(0, Number(value) || 0);
    }
    clone[index] = { ...clone[index], [field]: safeValue };
    // Le plan n'a pas de « réel » : trous forés = trous prévus (même règle que le calcul automatique).
    if (field === 'plannedHoles') clone[index].realHoles = safeValue;
    
    if (field === 'chantierId') {
      const selectedChantier = chantiers.find(c => c.id === value);
      if (selectedChantier) {
        // La section du chantier préremplit la ligne ; un seul type → rempli, plusieurs → à choisir.
        clone[index].gallerySize = chantierSection(selectedChantier);
        const types = chantierAdvanceTypes(selectedChantier);
        const cur = clone[index].advanceType;
        clone[index].advanceType = types.length === 1 ? types[0] : (cur && types.includes(cur as AdvanceType) ? cur : '');
        if (clone[index].advanceType) {
          const t = clone[index].advanceType as AdvanceType;
          if (!allowedBars(t).includes(clone[index].barType as BarType)) clone[index].barType = defaultBar(t);
        }
      }
      // Une galerie = une seule volée par poste : le métrage correspond toujours à 1 volée.
      clone[index].meterage = meterageOfPlanRow(clone[index].barType, clone[index].plannedRounds);
    }
    if (field === 'advanceType') {
      const t = value as AdvanceType | '';
      clone[index].advanceType = t;
      clone[index].gallerySize = sectionForType(t, parseSection(clone[index].gallerySize)); // NS = niches seulement
      // La barre par défaut du type (cheminée : 1,2 m) remplace une barre qu'il ne propose pas.
      if (t && !allowedBars(t).includes(clone[index].barType as BarType)) clone[index].barType = defaultBar(t);
      clone[index].meterage = meterageOfPlanRow(clone[index].barType, clone[index].plannedRounds);
    }
    if (field === 'chiefMatricule') {
      const emp = employees.find(e => e.matricule?.toUpperCase() === String(value).trim().toUpperCase());
      clone[index].chiefName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'minerMatricule') {
      const emp = employees.find(e => e.matricule?.toUpperCase() === String(value).trim().toUpperCase());
      clone[index].minerName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'assistantMatricule') {
      const emp = employees.find(e => e.matricule?.toUpperCase() === String(value).trim().toUpperCase());
      clone[index].assistantName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }



    if (field === 'barType') {
      const newBarType = parseBar(value) || undefined;
      clone[index].barType = newBarType;
      // Une galerie = une seule volée par poste : le métrage correspond toujours à 1 volée.
      clone[index].meterage = meterageOfPlanRow(newBarType, clone[index].plannedRounds);
    }
    if (field === 'gallerySize') {
      clone[index].gallerySize = value === '' || value === null ? null : parseSection(value);
    }

    // Cleanly and dynamically recalculate explosives of the targeted row based on activity
    clone[index] = recalculateExplosivesIfNeeded(clone[index], platformSettings);
    // Porte du métrage : un creusement divers est payé au devis — jamais de mètres prévus (les explosifs restent calculés)
    if (isCreusementDivers(clone[index])) clone[index] = { ...clone[index], meterage: 0 };

    setMinageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

export interface UpdateDeblayageCellDeps {
  deblayageRowsByPost: any;
  employees: any;
  platformSettings: any;
  setDeblayageRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const updateDeblayageCell = (deps: UpdateDeblayageCellDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelDeblayage, value: any) => {
  const { deblayageRowsByPost, employees, platformSettings, setDeblayageRowsByPost } = deps;
  
    const clone = [...(deblayageRowsByPost[post] || [])];
    if (!clone[index]) return;
    // Godets = nombre entier ≥ 0 ; heures ≥ 0.
    if (field === 'godets') value = Math.max(0, Math.round(Number(value) || 0));
    if (field === 'hoursWorked') value = Math.max(0, Number(value) || 0);
    clone[index] = { ...clone[index], [field]: value };

    if (field === 'driverMatricule') {
      const emp = employees.find(e => e.matricule?.toUpperCase() === String(value).trim().toUpperCase());
      clone[index].driverName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'engineId') {
      clone[index].engineCode = String(value);
      // Si des godets sont déjà saisies, recalculer le volume avec la nouvelle capacité
      if (Number(clone[index].godets) > 0) {
        const bucketCapacity = getBucketCapacity(String(value), platformSettings?.lhdBucketCapacities);
        clone[index].volumeEstimated = Number(clone[index].godets) * bucketCapacity;
      }
    }
    if (field === 'godets') {
      const engineRef = clone[index].engineId || clone[index].engineCode || '';
      const bucketCapacity = getBucketCapacity(engineRef, platformSettings?.lhdBucketCapacities);
      clone[index].volumeEstimated = Number(value) * bucketCapacity;
    }
    setDeblayageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

export interface UpdateExtractionCellDeps {
  setExtractionRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const updateExtractionCell = (deps: UpdateExtractionCellDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelExtraction, value: any) => {
  const { setExtractionRowsByPost } = deps;
  
    // Mise à jour fonctionnelle (toujours sur l'état le plus récent) : évite d'écraser une ligne ajoutée entre-temps.
    // « Cible wagons » est la seule valeur saisie : le champ historique sterileBureImiterEst en est le miroir (lu par d'autres pages).
    if (field === 'wagonsTarget') value = Math.max(0, Math.round(Number(value) || 0));
    setExtractionRowsByPost(prev => {
      const clone = [...(prev[post] || [])];
      if (!clone[index]) return prev;
      clone[index] = field === 'wagonsTarget'
        ? { ...clone[index], wagonsTarget: value, sterileBureImiterEst: Number(value) || 0 }
        : field === 'interposte' && value !== true
          ? { ...clone[index], interposte: false, interposteChef: '' } // décocher efface le chef resté
          : { ...clone[index], [field]: value };
      return { ...prev, [post]: clone };
    });
  };

export interface UpdateMaintenanceCellDeps {
  employees: any;
  maintenanceRowsByPost: any;
  setMaintenanceRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const updateMaintenanceCell = (deps: UpdateMaintenanceCellDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelMaintenance, value: any) => {
  const { employees, maintenanceRowsByPost, setMaintenanceRowsByPost } = deps;
  
    const clone = [...(maintenanceRowsByPost[post] || [])];
    if (!clone[index]) return;
    clone[index] = { ...clone[index], [field]: value };

    if (field === 'agentMatricule') {
      const emp = employees.find(e => e.matricule?.toUpperCase() === String(value).trim().toUpperCase());
      clone[index].agentName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'engineId') {
      clone[index].engineCode = String(value);
    }
    if (field === 'hoursSpent') clone[index].hoursSpent = Math.max(0, Number(value) || 0);
    setMaintenanceRowsByPost(prev => ({ ...prev, [post]: clone }));
  };

export interface UpdateBoulonnageCellDeps {
  boulonnageRowsByPost: any;
  chantiersById: any;
  employees: any;
  safeConfirm: any;
  setBoulonnageRowsByPost: any;
  sondageStatusOf: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const updateBoulonnageCell = (deps: UpdateBoulonnageCellDeps, post: 'Poste 1' | 'Poste 2' | 'Poste 3', index: number, field: keyof ExcelBoulonnage, value: any) => {
  const { boulonnageRowsByPost, chantiersById, employees, safeConfirm, setBoulonnageRowsByPost, sondageStatusOf } = deps;
  
    const originalRows = boulonnageRowsByPost[post] || [];
    const clone = [...originalRows];
    if (!clone[index]) return;

    let safeValue = value;
    if (field === 'plannedBolts') safeValue = whole(value) ?? 0;
    else if (field === 'grillageQuantity') safeValue = whole(value) ?? 0; // m², nombre entier (décision de Yahya)
    else if (field === 'anchorHoles' || field === 'petards') safeValue = whole(value);
    else if (field === 'plannedMeters' || field === 'anchorLengthM' || field === 'hours') safeValue = tenth(value);
    else if (field === 'anchorBar') safeValue = parseBar(value) || '1.2m';
    let updatedRow: any = { ...clone[index], [field]: safeValue };
    if (field === 'minerMatricule' || field === 'assistantMatricule') {
      const emp = employees.find(e => e.matricule?.toUpperCase() === String(value).trim().toUpperCase());
      const nameField = field === 'minerMatricule' ? 'minerName' : 'assistantName';
      updatedRow[nameField] = emp ? `${emp.nom} ${emp.prenom}` : '';
    }

    // Nouveau type : ses propres champs repartent à vide (aucune valeur d'un autre type ne reste dans la ligne)
    if (field === 'type') updatedRow = { ...updatedRow, ...annexFieldsReset(String(value)) };

    // Autre chantier : le sondage choisi appartenait à l'ancien chantier
    if (field === 'chantierId') { updatedRow.sondageId = null; updatedRow.sondageName = null; }

    if (field === 'sondageId') {
      const ch = chantiersById.get(updatedRow.chantierId);
      const sd = (ch?.sondages || []).find((x: ChantierSondage) => x.id === value) || null;
      updatedRow.sondageId = sd ? sd.id : null;
      updatedRow.sondageName = sd ? sd.name : null;
      const apply = () => {
        clone[index] = updatedRow;
        setBoulonnageRowsByPost(prev => ({ ...prev, [post]: clone }));
      };
      // Sondage déjà déclaré terminé : on demande confirmation avant de le planifier
      if (sd && sondageStatusOf(sd) === 'termine') {
        safeConfirm(`Le sondage ${sd.name} du chantier ${ch?.name || updatedRow.chantierId} est déclaré terminé. Êtes-vous sûr qu'il reste des travaux dans ce sondage ?`, apply);
        return;
      }
      apply();
      return;
    }

    clone[index] = updatedRow;
    setBoulonnageRowsByPost(prev => ({ ...prev, [post]: clone }));
  };
