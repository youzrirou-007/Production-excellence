import type { ExcelMinage, ExcelDeblayage, ExcelExtraction, ExcelMaintenance, ExcelBoulonnage } from '../types';
import { whole, tenth, annexFieldsReset } from '../../../lib/annexPlanRow';
import { allowedBars, defaultBar, parseSection, sectionForType, parseBar, advanceOf, chantierAdvanceTypes, chantierSection, type AdvanceType, type BarType, type ChantierSondage } from '../../../lib/operationTypes';
import { getBucketCapacity } from '../../shared/workbook/buckets';
import { isCreusementDivers } from '../../../lib/meterageGate';
import { notify } from '../../../components/ToastHost';
import { isChantierTakenInPoste } from '../../../lib/minageDuplicates';


export interface UpdateSectorChiefDeps {
  getPostState: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const updateSectorChief = (deps: UpdateSectorChiefDeps, postName: string, sectorName: string, type: 'chief' | 'second', matricule: string, name: string) => {
  const { getPostState } = deps;
  
    const state = getPostState(postName);
    const sectorChefs = state.sectorChefs || {};
    
    const updated = {
      ...sectorChefs,
      [sectorName]: {
        ...(sectorChefs[sectorName] || { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' }),
        ...(type === 'chief'
          ? { chiefMatricule: matricule, chiefName: name }
          : { secondChiefMatricule: matricule, secondChiefName: name })
      }
    };
    
    state.setSectorChefs(updated);

    // Sync overall post chief details for backwards compatibility / overall report view.
    const activeSectorsWithChefs = Object.keys(updated)
      .map(s => updated[s])
      .filter(sc => sc.chiefMatricule);
      
    if (activeSectorsWithChefs.length > 0) {
      const primary = activeSectorsWithChefs[0];
      state.setChiefMatricule(primary.chiefMatricule);
      state.setChiefName(primary.chiefName);
      
      const seconds = activeSectorsWithChefs
        .filter(sc => sc.secondChiefMatricule);
      if (seconds.length > 0) {
        state.setSecondChiefMatricule(seconds[0].secondChiefMatricule || '');
        state.setSecondChiefName(seconds[0].secondChiefName || '');
      } else {
        state.setSecondChiefMatricule('');
        state.setSecondChiefName('');
      }
    } else {
      state.setChiefMatricule('');
      state.setChiefName('');
      state.setSecondChiefMatricule('');
      state.setSecondChiefName('');
    }
  };

export interface SetSectorBoutefeuDeps {
  setSectorBoutefeusByPost: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const setSectorBoutefeu = (deps: SetSectorBoutefeuDeps, postName: string, sectorName: string, matricule: string, name: string) => {
  const { setSectorBoutefeusByPost } = deps;
  
    setSectorBoutefeusByPost(prev => ({
      ...prev,
      [postName]: { ...(prev[postName] || {}), [sectorName]: { matricule: (matricule || '').trim().toUpperCase(), name: name || '' } }
    }));
  };

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot. */
export const noNegative = (v: any) => {
    if (typeof v === 'number') return v < 0 ? 0 : v;
    if (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v.replace(',', '.'))) && Number(v.replace(',', '.')) < 0) return '0';
    return v;
  };

export interface UpdateMinageCellDeps {
  chantiers: any;
  employees: any;
  getPostState: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const updateMinageCell = (deps: UpdateMinageCellDeps, postName: string, index: number, field: keyof ExcelMinage, value: any) => {
  const { chantiers, employees, getPostState } = deps;
  
    value = noNegative(value);
    const { setMinageRows, minageRows } = getPostState(postName);
    // Décision de Yahya : un chantier = une seule ligne de minage par poste (deux lignes de minage sur une même galerie
    // dans un poste, c'est impossible). Le choix est refusé, la ligne garde son chantier.
    if (field === 'chantierId' && value && isChantierTakenInPoste(minageRows, String(value), index)) {
      const name = chantiers.find((c: any) => c.id === value)?.name || 'ce chantier';
      notify({ type: 'error', title: 'Chantier en double', message: `Impossible : ${name} a déjà une ligne de minage dans ce poste. Une galerie n'a qu'une seule ligne de minage par poste.` });
      return;
    }
    const clone = [...minageRows];
    const rowWrapper = clone[index];
    // Entiers ≥ 0 : un demi-trou, un demi-trou chargé ou une demi-amorce n'existent pas sur le terrain.
    // Même garde-fou que le tableau des travaux annexes (updateBoulonnageCell).
    if (['realHoles', 'chargedHoles', 'amorces'].includes(field as string)) value = whole(value) ?? 0;
    // Décision de Yahya : une galerie = UNE seule volée par poste. Plus d'une volée est impossible : refusé, remis à 1.
    if (field === 'realRounds') {
      value = whole(value) ?? 0;
      if (value > 1) {
        notify({ type: 'error', title: 'Volées', message: 'Impossible : une galerie ne peut avoir qu\'une seule volée par poste. Le nombre est remis à 1.' });
        value = 1;
      }
    }
    const updatedReel = { ...rowWrapper.reel, [field]: value };
    
    // If volée is marked as failed/ratée, force quantities to zero for production metrics
    // Décision de Yahya (18/12) : une V.R GARDE ses trous forés (forage non fini, etc.) ; le reste est à 0
    const VR_ZERO = ['anfo', 'tovex', 'amorces', 'chargedHoles', 'realRounds', 'realMeterage', 'meterage'];
    if (updatedReel.volee_ratee && VR_ZERO.includes(field as string)) {
      (updatedReel as any)[field] = 0;
    }

    if (field === 'minerMatricule') {
      const emp = employees.find(e => (e.matricule || '').trim().toUpperCase() === String(value).trim().toUpperCase());
      updatedReel.minerName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'assistantMatricule') {
      const emp = employees.find(e => (e.matricule || '').trim().toUpperCase() === String(value).trim().toUpperCase());
      updatedReel.assistantName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'advanceType') {
      // La barre par défaut du type (cheminée : 1,2 m) remplace une barre que ce type ne propose pas.
      const t = value as AdvanceType | '';
      if (t && !allowedBars(t).includes(updatedReel.barType as BarType)) updatedReel.barType = defaultBar(t);
      updatedReel.gallerySize = sectionForType(t, parseSection(updatedReel.gallerySize)); // NS = niches seulement
      field = 'barType';
    }
    if (field === 'gallerySize') {
      updatedReel.gallerySize = value === '' || value === null ? null : parseSection(value);
    }
    if (field === 'realRounds' || field === 'barType') {
      // la barre RÉELLE (modifiable dans le registre) prime sur celle du planning
      const bar = parseBar(updatedReel.barType) || parseBar(rowWrapper.plan?.barType);
      if (field === 'barType') value = updatedReel.realRounds ?? 1;
      const advanceFactor = bar ? advanceOf(bar) : 0;
      const computed = updatedReel.volee_ratee ? 0 : (Number(value) || 0) * advanceFactor;
      // Seul le métrage théorique est recalculé automatiquement. realMeterage (métrage RÉEL mesuré
      // sur le terrain) est 100% manuel, dès la première saisie — on ne le touche jamais ici, pour
      // ne jamais écraser silencieusement une vraie mesure déjà mesurée par l'équipe au sol.
      updatedReel.meterage = computed;
    }
    if (field === 'realHoles' || field === 'chargedHoles') {
      const realH = field === 'realHoles' ? Number(value) : (Number(updatedReel.realHoles) || 0);
      const chargedH = field === 'chargedHoles' ? Number(value) : (Number(updatedReel.chargedHoles) || 0);
      updatedReel.emptyHoles = Math.max(0, realH - chargedH);
    }
    if (field === 'chantierId') {
      const foundChan = chantiers.find(c => c.id === value);
      if (foundChan) {
        // Type, section et barre du chantier quand la ligne n'en a pas encore
        const types = chantierAdvanceTypes(foundChan);
        if (!updatedReel.advanceType || !types.includes(updatedReel.advanceType as AdvanceType)) {
          updatedReel.advanceType = types.length === 1 ? types[0] : '';
        }
        if (updatedReel.gallerySize === null || updatedReel.gallerySize === undefined) updatedReel.gallerySize = chantierSection(foundChan);
        if (updatedReel.advanceType && !allowedBars(updatedReel.advanceType as AdvanceType).includes(updatedReel.barType as BarType)) {
          updatedReel.barType = defaultBar(updatedReel.advanceType as AdvanceType);
          // Métrage théorique de la nouvelle barre (le métrage réel reste 100 % saisi à la main)
          const nb = parseBar(updatedReel.barType);
          updatedReel.meterage = updatedReel.volee_ratee || !nb ? 0 : (Number(updatedReel.realRounds) || 0) * advanceOf(nb);
        }
      }
      if (foundChan && foundChan.sector) {
        updatedReel.sector = foundChan.sector;
        // Le chef de chaque secteur est déjà proposé dans l'en-tête « chefs de secteur » (planning de la veille,
        // sinon le chef du secteur) : plus d'écriture dans l'ancien champ global « chef de poste », qui n'est plus affiché.
      } else if (!value) {
        updatedReel.sector = rowWrapper.plan?.sector || updatedReel.sector; // « Choisir le chantier » : retour au secteur prévu
      }
    }
    // Porte du métrage : un creusement divers est payé au devis — jamais de mètres, ni théoriques ni réels
    if (isCreusementDivers({ plan: rowWrapper.plan, reel: updatedReel })) { updatedReel.meterage = 0; updatedReel.realMeterage = 0; }
    clone[index] = { ...rowWrapper, reel: updatedReel };
    setMinageRows(clone);
  };

export interface HandleToggleVoleeRateeDeps {
  getPostState: any;
  selectedDate: any;
  voleeRateeBackupRef: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const handleToggleVoleeRatee = (deps: HandleToggleVoleeRateeDeps, postName: string, rowIndex: number) => {
  const { getPostState, selectedDate, voleeRateeBackupRef } = deps;
  
    const { minageRows, setMinageRows } = getPostState(postName);
    const clone = [...minageRows];
    const rowWrapper = clone[rowIndex];
    if (!rowWrapper) return;

    const updatedReel = { ...rowWrapper.reel };
    const isCurrentlyRatee = updatedReel.volee_ratee === true;
    const backupKey = `${selectedDate}|${postName}|${rowWrapper.rowId}`;

    if (!isCurrentlyRatee) {
      // Valeurs saisies gardées en mémoire : annuler la V.R les remet telles quelles (rien à ressaisir).
      voleeRateeBackupRef.current[backupKey] = {
        meterage: updatedReel.meterage, realMeterage: updatedReel.realMeterage, realRounds: updatedReel.realRounds,
        realHoles: updatedReel.realHoles, chargedHoles: updatedReel.chargedHoles, emptyHoles: updatedReel.emptyHoles,
        anfo: updatedReel.anfo, tovex: updatedReel.tovex, amorces: updatedReel.amorces,
      };
      updatedReel.volee_ratee = true;
      updatedReel.meterage = 0;
      updatedReel.realMeterage = 0;
      updatedReel.realRounds = 0;
      // trous forés gardés (décision de Yahya, 18/12) : on veut savoir combien de trous ont été forés avant le raté
      updatedReel.chargedHoles = 0;
      updatedReel.emptyHoles = 0;
      updatedReel.anfo = 0;
      updatedReel.tovex = 0;
      updatedReel.amorces = 0;
    } else {
      updatedReel.volee_ratee = false;
      const saved = voleeRateeBackupRef.current[backupKey];
      if (saved) {
        Object.assign(updatedReel, saved);
        delete voleeRateeBackupRef.current[backupKey];
      }
    }

    clone[rowIndex] = { ...rowWrapper, reel: updatedReel };
    setMinageRows(clone);
  };

export interface UpdateDeblayageCellDeps {
  activeEmployees: any;
  chantiers: any;
  getPostState: any;
  platformSettings: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const updateDeblayageCell = (deps: UpdateDeblayageCellDeps, postName: string, index: number, field: keyof ExcelDeblayage, value: any) => {
  const { activeEmployees, chantiers, getPostState, platformSettings } = deps;
  
    value = noNegative(value);
    const { setDeblayageRows, deblayageRows } = getPostState(postName);
    const clone = [...deblayageRows];
    const rowWrapper = clone[index];
    const updatedReel = { ...rowWrapper.reel, [field]: value };

    if (field === 'driverMatricule') {
      const emp = activeEmployees.find(e => (e.matricule || '').trim().toUpperCase() === String(value).trim().toUpperCase());
      updatedReel.driverName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'chantierId') {
      // comme en Minage : rattacher la ligne au secteur du chantier choisi (le badge secteur suit)
      const foundChan = chantiers.find(c => c.id === value);
      if (foundChan && foundChan.sector) updatedReel.sector = foundChan.sector;
      else if (!value) updatedReel.sector = rowWrapper.plan?.sector || updatedReel.sector; // « Choisir le chantier » : retour au secteur prévu
    }
    if (field === 'engineId' || field === 'engineCode') {
      const code = String(value);
      updatedReel.engineCode = code;
      updatedReel.engineId = code;
      const cap = getBucketCapacity(code, platformSettings?.lhdBucketCapacities);
      updatedReel.volumeEstimated = (Number(updatedReel.godets) || 0) * cap;
    }
    if (field === 'godets') {
      const gCount = Number(value) || 0;
      const engCode = updatedReel.engineCode || updatedReel.engineId || rowWrapper.plan.engineCode || '';
      const cap = getBucketCapacity(engCode, platformSettings?.lhdBucketCapacities);
      updatedReel.volumeEstimated = gCount * cap;
    }
    clone[index] = { ...rowWrapper, reel: updatedReel };
    setDeblayageRows(clone);
  };

export interface UpdateExtractionCellDeps {
  getPostState: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const updateExtractionCell = (deps: UpdateExtractionCellDeps, postName: string, index: number, field: keyof ExcelExtraction, value: any) => {
  const { getPostState } = deps;
  
    value = noNegative(value);
    const { setExtractionRows, extractionRows } = getPostState(postName);
    const clone = [...extractionRows];
    const rowWrapper = clone[index];
    const updatedReel: any = { ...rowWrapper.reel, [field]: value };
    // Décocher l'inter-poste efface le chef resté (décision de Yahya : pas de matricule fantôme)
    if (field === 'interposte' && value !== true) updatedReel.interposteChef = '';
    clone[index] = { ...rowWrapper, reel: updatedReel };
    setExtractionRows(clone);
  };

export interface UpdateMaintenanceCellDeps {
  activeEmployees: any;
  getPostState: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const updateMaintenanceCell = (deps: UpdateMaintenanceCellDeps, postName: string, index: number, field: keyof ExcelMaintenance, value: any) => {
  const { activeEmployees, getPostState } = deps;
  
    value = noNegative(value);
    const { setMaintenanceRows, maintenanceRows } = getPostState(postName);
    const clone = [...maintenanceRows];
    const rowWrapper = clone[index];
    const updatedReel = { ...rowWrapper.reel, [field]: value };

    if (field === 'agentMatricule') {
      const emp = activeEmployees.find(e => (e.matricule || '').trim().toUpperCase() === String(value).trim().toUpperCase());
      updatedReel.agentName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'engineId') {
      updatedReel.engineCode = String(value);
    }
    clone[index] = { ...rowWrapper, reel: updatedReel };
    setMaintenanceRows(clone);
  };

export interface UpdateBoulonnageCellDeps {
  chantiers: any;
  employees: any;
  getPostState: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const updateBoulonnageCell = (deps: UpdateBoulonnageCellDeps, postName: string, index: number, field: keyof ExcelBoulonnage, value: any) => {
  const { chantiers, employees, getPostState } = deps;
  
    const { setBoulonnageRows, boulonnageRows } = getPostState(postName);
    const clone = [...boulonnageRows];
    const rowWrapper = clone[index];
    // Entiers ≥ 0 : boulons, trous, pétards, amorces. Au dixième ≥ 0 : grillage (m²), mètres, longueur, heures, explosifs.
    let safeValue = value;
    if (['realBolts', 'realHoles', 'anchorHoles', 'petards', 'amorces'].includes(field as string)) safeValue = whole(value) ?? 0;
    else if (field === 'grillageQuantity') safeValue = whole(value) ?? 0; // m², nombre entier (décision de Yahya)
    else if (['realMeters', 'anchorLengthM', 'hours', 'tovex', 'anfo'].includes(field as string)) safeValue = tenth(value) ?? 0;
    else if (field === 'anchorBar') safeValue = parseBar(value) || '1.2m';
    let updatedReel: any = { ...rowWrapper.reel, [field]: safeValue };

    if (field === 'minerMatricule') {
      const emp = employees.find(e => (e.matricule || '').trim().toUpperCase() === String(value).trim().toUpperCase());
      updatedReel.minerName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'assistantMatricule') {
      const emp = employees.find(e => (e.matricule || '').trim().toUpperCase() === String(value).trim().toUpperCase());
      updatedReel.assistantName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'chantierId') {
      const foundChan = chantiers.find(c => c.id === value);
      if (foundChan && foundChan.sector) {
        updatedReel.sectorGroup = foundChan.sector;
      }
      // Le sondage choisi appartenait à l'ancien chantier
      updatedReel.sondageId = null; updatedReel.sondageName = null;
    }
    if (field === 'type') {
      // Nouveau type : ses champs repartent à vide ; grillage prévu au planning repris pour un soutènement.
      updatedReel = { ...updatedReel, ...annexFieldsReset(String(value)), plannedBolts: rowWrapper.reel.plannedBolts, done: undefined, realMeters: null, sondageEnd: null, volee_ratee: false };
      if (value === 'Soutènement') updatedReel.grillageQuantity = Number(rowWrapper.plan?.grillageQuantity) || 0;
    }
    if (field === 'sondageId') {
      const ch = chantiers.find(c => c.id === updatedReel.chantierId);
      const sd = (ch?.sondages || []).find((x: ChantierSondage) => x.id === value) || null;
      updatedReel.sondageId = sd ? sd.id : null;
      updatedReel.sondageName = sd ? sd.name : null;
    }
    if (field === 'volee_ratee' && value === true) updatedReel.realMeters = 0; // sondage raté : 0 m
    clone[index] = { ...rowWrapper, reel: updatedReel };
    setBoulonnageRows(clone);
  };
