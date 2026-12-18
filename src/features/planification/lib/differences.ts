import { sectionLabel, parseSection } from '../../../lib/operationTypes';
import { readWagonsTarget } from '../../../lib/wagonsTarget';
import { isFilledBoulonnage } from './rows';

export interface GetPlanningDifferencesDeps {
  boulonnageRowsByPost: any;
  chantiers: any;
  deblayageRowsByPost: any;
  duplicatedFromDayData: any;
  extractionRowsByPost: any;
  getEmployeeName: any;
  maintenanceRowsByPost: any;
  minageRowsByPost: any;
  sectorBoutefeus: any;
  sectorChiefs: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const getPlanningDifferences = (deps: GetPlanningDifferencesDeps): { type: string; post: string; desc: string }[] => {
  const { boulonnageRowsByPost, chantiers, deblayageRowsByPost, duplicatedFromDayData, extractionRowsByPost, getEmployeeName, maintenanceRowsByPost, minageRowsByPost, sectorBoutefeus, sectorChiefs } = deps;
  
    if (!duplicatedFromDayData) return [];

    const diffs: { type: string; post: string; desc: string }[] = [];
    const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
    const dbPostMapping = {
      'Poste 1': 'poste1',
      'Poste 2': 'poste2',
      'Poste 3': 'poste3'
    };

    // Les lignes d'hier et d'aujourd'hui sont appariées par leur CLÉ (chantier, conducteur, engin…), pas par leur rang :
    // supprimer ou ajouter une ligne ne décale plus toutes les comparaisons.
    const alignByKey = (oldL: any[], curL: any[], key: (r: any) => string): [any[], any[]] => {
      const used = new Set<number>(), a: any[] = [], b: any[] = [];
      oldL.forEach(o => {
        const j = curL.findIndex((c, ci) => !used.has(ci) && key(c) === key(o));
        a.push(o); b.push(j >= 0 ? curL[j] : undefined); if (j >= 0) used.add(j);
      });
      curL.forEach((c, ci) => { if (!used.has(ci)) { a.push(undefined); b.push(c); } });
      return [a, b];
    };
    const norm = (v: any) => (v === undefined || v === null ? '' : String(v).trim().toUpperCase());
    /** Champs supplémentaires comparés sur une ligne appariée (section, barre, explosifs, heures, grillage…). */
    const diffFields = (type: string, post: string, who: string, o: any, n: any, fields: Array<[string, string, string?]>) => {
      fields.forEach(([f, label, unit]) => {
        if (norm(o?.[f]) !== norm(n?.[f])) {
          // Section : « NS (sans section) » ou « — », jamais « 0 m² » ni « — m² » (Gemini)
          const show = (v: any) => (f === 'gallerySize' ? sectionLabel(parseSection(v)) : `${v ?? '—'}${v === undefined || v === null || v === '' ? '' : unit || ''}`);
          diffs.push({ type, post, desc: `${who} : ${label} | ${show(o?.[f])} ➔ ${show(n?.[f])}` });
        }
      });
    };
    posts.forEach(p => {
      const srcKey = dbPostMapping[p];
      const srcPost = duplicatedFromDayData.postes?.[srcKey] || {};

      // 1. Sector Chiefs
      const srcSectorChiefs = (duplicatedFromDayData.sectorChiefs || {})[p] || (duplicatedFromDayData.sectorChiefs || {})[srcKey] || {};
      const currentSectorChiefs = sectorChiefs[p] || {};
      ['Imiter 1', 'Imiter 2', 'Imiter Est'].forEach(sec => {
        const oldC = srcSectorChiefs[sec] || '';
        const newC = currentSectorChiefs[sec] || '';
        if (oldC.trim().toUpperCase() !== newC.trim().toUpperCase()) {
          const oldName = getEmployeeName(oldC) || 'Aucun';
          const newName = getEmployeeName(newC) || 'Aucun';
          diffs.push({
            type: 'Chef de Secteur',
            post: p,
            desc: `Secteur ${sec} : ${oldName} ➔ ${newName}`
          });
        }
      });

      // 2. Minage
      const oldMinage = srcPost.minage || [];
      const currentMinage = minageRowsByPost[p] || [];
      const filterMin = (list: any[]) => list.filter((r: any) => r.chantierId !== '' && (r.minerMatricule?.trim() || r.assistantMatricule?.trim()));
      const [fOldMin, fCurMin] = alignByKey(filterMin(oldMinage), filterMin(currentMinage), r => norm(r.chantierId));

      const maxMinLen = Math.max(fOldMin.length, fCurMin.length);
      for (let i = 0; i < maxMinLen; i++) {
        const oldRow = fOldMin[i];
        const newRow = fCurMin[i];

        if (oldRow && !newRow) {
          const chName = chantiers.find(c => c.id === oldRow.chantierId)?.name || 'Chantier';
          diffs.push({
            type: 'Minage',
            post: p,
            desc: `Supprimé : Chantier ${chName} (${getEmployeeName(oldRow.minerMatricule)})`
          });
        } else if (!oldRow && newRow) {
          const chName = chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier';
          diffs.push({
            type: 'Minage',
            post: p,
            desc: `Nouveau : Chantier ${chName} attribué à ${getEmployeeName(newRow.minerMatricule)}`
          });
        } else if (oldRow && newRow) {
          diffFields('Minage', p, `Chantier ${chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier'}`, oldRow, newRow, [['advanceType', "Type d'avancement"], ['gallerySize', 'Section', ' m²'], ['barType', 'Barre'], ['meterage', 'Métrage', ' m'], ['anfo', 'ANFO', ' kg'], ['tovex', 'Tovex', ' kg'], ['amorces', 'Amorces'], ['explosivesManualOverride', 'Explosifs saisis à la main']]);
          const chNewName = chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier';
          
          if (oldRow.minerMatricule?.trim().toUpperCase() !== newRow.minerMatricule?.trim().toUpperCase()) {
            diffs.push({
              type: 'Minage',
              post: p,
              desc: `Chantier ${chNewName} : Mineur changé | ${getEmployeeName(oldRow.minerMatricule) || 'Aucun'} ➔ ${getEmployeeName(newRow.minerMatricule)}`
            });
          }
          if (oldRow.assistantMatricule?.trim().toUpperCase() !== newRow.assistantMatricule?.trim().toUpperCase()) {
            diffs.push({
              type: 'Minage',
              post: p,
              desc: `Chantier ${chNewName} : aide-mineur changé | ${getEmployeeName(oldRow.assistantMatricule) || 'Aucun'} ➔ ${getEmployeeName(newRow.assistantMatricule)}`
            });
          }
          if (Number(oldRow.plannedHoles) !== Number(newRow.plannedHoles)) {
            diffs.push({
              type: 'Minage',
              post: p,
              desc: `Chantier ${chNewName} : Trous forés | ${oldRow.plannedHoles} ➔ ${newRow.plannedHoles}`
            });
          }
        }
      }

      // 3. Deblayage
      const oldDeb = srcPost.deblayage || [];
      const currentDeb = deblayageRowsByPost[p] || [];
      const filterDeb = (list: any[]) => list.filter((r: any) => (r.driverMatricule || '').trim() !== '');
      const [fOldDeb, fCurDeb] = alignByKey(filterDeb(oldDeb), filterDeb(currentDeb), r => norm(r.driverMatricule));

      const maxDebLen = Math.max(fOldDeb.length, fCurDeb.length);
      for (let i = 0; i < maxDebLen; i++) {
        const oldRow = fOldDeb[i];
        const newRow = fCurDeb[i];

        if (oldRow && !newRow) {
          diffs.push({
            type: 'Déblayage',
            post: p,
            desc: `Supprimé : Conducteur ${getEmployeeName(oldRow.driverMatricule)}`
          });
        } else if (!oldRow && newRow) {
          diffs.push({
            type: 'Déblayage',
            post: p,
            desc: `Nouveau : Conducteur ${getEmployeeName(newRow.driverMatricule)} affecté (${newRow.engineCode || 'sans engin'})`
          });
        } else if (oldRow && newRow) {
          if (oldRow.driverMatricule?.trim().toUpperCase() !== newRow.driverMatricule?.trim().toUpperCase()) {
            diffs.push({
              type: 'Déblayage',
              post: p,
              desc: `Ligne ${i + 1} : Conducteur changé | ${getEmployeeName(oldRow.driverMatricule)} ➔ ${getEmployeeName(newRow.driverMatricule)}`
            });
          }
          if (oldRow.engineId !== newRow.engineId || oldRow.engineCode !== newRow.engineCode) {
            diffs.push({
              type: 'Déblayage',
              post: p,
              desc: `Conducteur ${getEmployeeName(newRow.driverMatricule)} : Engin | ${oldRow.engineCode || oldRow.engineId || 'Aucun'} ➔ ${newRow.engineCode || newRow.engineId || 'Aucun'}`
            });
          }
          if (oldRow.chantierId !== newRow.chantierId) {
            const chOld = chantiers.find(c => c.id === oldRow.chantierId)?.name || 'Chantier';
            const chNew = chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier';
            diffs.push({
              type: 'Déblayage',
              post: p,
              desc: `Conducteur ${getEmployeeName(newRow.driverMatricule)} : Destination | ${chOld} ➔ ${chNew}`
            });
          }
          if (Number(oldRow.godets) !== Number(newRow.godets)) {
            diffs.push({
              type: 'Déblayage',
              post: p,
              desc: `Conducteur ${getEmployeeName(newRow.driverMatricule)} : Godets | ${oldRow.godets} ➔ ${newRow.godets}`
            });
          }
          if (Number(oldRow.hoursWorked) !== Number(newRow.hoursWorked)) {
            diffs.push({
              type: 'Déblayage',
              post: p,
              desc: `Conducteur ${getEmployeeName(newRow.driverMatricule)} : Heures | ${oldRow.hoursWorked} h ➔ ${newRow.hoursWorked} h`
            });
          }
        }
      }

      // 4. Extraction
      const oldExt = srcPost.extraction || [];
      const currentExt = extractionRowsByPost[p] || [];
      const fOldExt: any = { ...(oldExt[0] || {}) };
      const fCurExt: any = { ...(currentExt[0] || {}) };
      // ancien nom de champ (treuilliste1) lu comme au chargement
      fOldExt.treuilliste = fOldExt.treuilliste || fOldExt.treuilliste1 || '';
      fCurExt.treuilliste = fCurExt.treuilliste || fCurExt.treuilliste1 || '';
      // Comparer la cible wagons et les horaires si l'un des deux jours a une VRAIE extraction
      // (treuilliste ou au moins un équipier). Ainsi : pas de faux écart sur une ligne par défaut vide,
      // mais un changement volontaire est bien détecté même si J-1 n'avait pas d'extraction.
      const hasTeam = (r: any) => !!(String(r?.treuilliste || r?.treuilliste1 || '').trim()
        || [r?.equipier1, r?.equipier2, r?.equipier3, r?.equipier4].some(e => String(e || '').trim()));
      const oldHadExt = hasTeam(fOldExt) || hasTeam(fCurExt);

      if (norm(fOldExt.treuilliste) !== norm(fCurExt.treuilliste)) {
        diffs.push({
          type: 'Extraction',
          post: p,
          desc: `Treuilliste : ${getEmployeeName(fOldExt.treuilliste) || 'Aucun'} ➔ ${getEmployeeName(fCurExt.treuilliste) || 'Aucun'}`
        });
      }
      // Une cible vide = la cible du jour : pas un faux écart « — ➔ 45 » (Gemini)
      if (oldHadExt && readWagonsTarget(fOldExt.wagonsTarget) !== undefined && norm(fOldExt.wagonsTarget) !== norm(fCurExt.wagonsTarget)) {
        diffs.push({
          type: 'Extraction',
          post: p,
          desc: `Cible wagons : ${fOldExt.wagonsTarget ?? '—'} ➔ ${fCurExt.wagonsTarget ?? '—'}`
        });
      }
      if (oldHadExt) diffFields('Extraction', p, 'Horaires', fOldExt, fCurExt, [['startTime', 'début'], ['endTime', 'fin']]);
      ['equipier1', 'equipier2', 'equipier3', 'equipier4'].forEach((eq, idx) => {
        if (norm(fOldExt[eq]) !== norm(fCurExt[eq])) {
          diffs.push({
            type: 'Extraction',
            post: p,
            desc: `Équipier ${idx + 1} : ${getEmployeeName(fOldExt[eq]) || 'Aucun'} ➔ ${getEmployeeName(fCurExt[eq]) || 'Aucun'}`
          });
        }
      });

      // 5. Maintenance
      const oldMaint = srcPost.maintenance || [];
      const currentMaint = maintenanceRowsByPost[p] || [];
      const filterMaint = (list: any[]) => list.filter((r: any) => (r.agentMatricule || '').trim() !== '' || (r.engineId || r.engineCode || '').trim() !== '');
      const [fOldMaint, fCurMaint] = alignByKey(filterMaint(oldMaint), filterMaint(currentMaint), r => norm(r.engineId || r.engineCode || r.agentMatricule));

      const maxMaintLen = Math.max(fOldMaint.length, fCurMaint.length);
      for (let i = 0; i < maxMaintLen; i++) {
        const oldRow = fOldMaint[i];
        const newRow = fCurMaint[i];

        if (oldRow && !newRow) {
          diffs.push({
            type: 'Maintenance',
            post: p,
            desc: `Supprimé : Agent ${getEmployeeName(oldRow.agentMatricule)}`
          });
        } else if (!oldRow && newRow) {
          diffs.push({
            type: 'Maintenance',
            post: p,
            desc: `Nouveau : Agent ${getEmployeeName(newRow.agentMatricule)} (${newRow.roleLabel})`
          });
        } else if (oldRow && newRow) {
          diffFields('Maintenance', p, `Engin ${newRow.engineCode || newRow.engineId || ''}`, oldRow, newRow, [['hoursSpent', 'Heures', ' h'], ['roleLabel', 'Rôle']]); // l'engin est comparé plus bas (code lisible) : plus de doublon
          if (oldRow.agentMatricule?.trim().toUpperCase() !== newRow.agentMatricule?.trim().toUpperCase()) {
            diffs.push({
              type: 'Maintenance',
              post: p,
              desc: `Ligne ${i + 1} : Agent changé | ${getEmployeeName(oldRow.agentMatricule)} ➔ ${getEmployeeName(newRow.agentMatricule)}`
            });
          }
          if ((oldRow.engineCode || oldRow.engineId || '') !== (newRow.engineCode || newRow.engineId || '')) {
            diffs.push({
              type: 'Maintenance',
              post: p,
              desc: `Agent ${getEmployeeName(newRow.agentMatricule)} : Engin | ${oldRow.engineCode || oldRow.engineId || 'Aucun'} ➔ ${newRow.engineCode || newRow.engineId || 'Aucun'}`
            });
          }
          if ((oldRow.workDescription || '').trim() !== (newRow.workDescription || '').trim()) {
            diffs.push({
              type: 'Maintenance',
              post: p,
              desc: `Agent ${getEmployeeName(newRow.agentMatricule)} : Description | "${oldRow.workDescription || ''}" ➔ "${newRow.workDescription || ''}"`
            });
          }
        }
      }

      // 6. Boulonnage / Soutènement
      const oldBoul = srcPost.boulonnage || [];
      const currentBoul = boulonnageRowsByPost[p] || [];
      const filterBoul = (list: any[]) => list.filter(isFilledBoulonnage);
      const [fOldBoul, fCurBoul] = alignByKey(filterBoul(oldBoul), filterBoul(currentBoul), r => norm(r.chantierId));

      const maxBoulLen = Math.max(fOldBoul.length, fCurBoul.length);
      for (let i = 0; i < maxBoulLen; i++) {
        const oldRow = fOldBoul[i];
        const newRow = fCurBoul[i];

        if (oldRow && !newRow) {
          const chName = chantiers.find(c => c.id === oldRow.chantierId)?.name || 'Chantier';
          diffs.push({
            type: 'Boulonnage',
            post: p,
            desc: `Supprimé : Chantier ${chName} (${getEmployeeName(oldRow.minerMatricule)})`
          });
        } else if (!oldRow && newRow) {
          const chName = chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier';
          diffs.push({
            type: 'Boulonnage',
            post: p,
            desc: `Nouveau : Chantier ${chName} attribué à ${getEmployeeName(newRow.minerMatricule)}`
          });
        } else if (oldRow && newRow) {
          diffFields('Boulonnage', p, `Chantier ${chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier'}`, oldRow, newRow, [['type', 'Type'], ['plannedBolts', 'Boulons'], ['hasGrillage', 'Grillage'], ['grillageQuantity', 'Quantité grillage', ' m²'], ['sondageName', 'Sondage'], ['plannedMeters', 'Mètres prévus', ' m'], ['anchorHoles', "Trous d'ancrage"], ['anchorBar', "Barre d'ancrage"], ['anchorLengthM', "Longueur d'ancrage", ' m'], ['madObject', 'Objet'], ['hours', 'Heures', ' h'], ['petards', 'Pétards'], ['annexRemark', 'Remarque']]);
          const chNewName = chantiers.find(c => c.id === newRow.chantierId)?.name || 'Chantier';

          if (oldRow.minerMatricule?.trim().toUpperCase() !== newRow.minerMatricule?.trim().toUpperCase()) {
            diffs.push({
              type: 'Boulonnage',
              post: p,
              desc: `Chantier ${chNewName} : Mineur changé | ${getEmployeeName(oldRow.minerMatricule) || 'Aucun'} ➔ ${getEmployeeName(newRow.minerMatricule)}`
            });
          }
          if (oldRow.assistantMatricule?.trim().toUpperCase() !== newRow.assistantMatricule?.trim().toUpperCase()) {
            diffs.push({
              type: 'Boulonnage',
              post: p,
              desc: `Chantier ${chNewName} : Aide changé | ${getEmployeeName(oldRow.assistantMatricule) || 'Aucun'} ➔ ${getEmployeeName(newRow.assistantMatricule)}`
            });
          }
          if (Number(oldRow.plannedBolts) !== Number(newRow.plannedBolts)) {
            diffs.push({
              type: 'Boulonnage',
              post: p,
              desc: `Chantier ${chNewName} : Boulons prévus | ${oldRow.plannedBolts} ➔ ${newRow.plannedBolts}`
            });
          }
        }
      }

      // 7. Boutefeus de Secteur
      const srcSectorBf = (duplicatedFromDayData.sectorBoutefeus || {})[p] ||
                          (duplicatedFromDayData.sectorBoutefeus || {})[srcKey] || {};
      const currentSectorBf = sectorBoutefeus[p] || {};
      ['Imiter 1', 'Imiter 2', 'Imiter Est'].forEach(sec => {
        const oldBf = srcSectorBf[sec] || '';
        const newBf = currentSectorBf[sec] || '';
        if (oldBf.trim().toUpperCase() !== newBf.trim().toUpperCase()) {
          const oldName = getEmployeeName(oldBf) || 'Aucun';
          const newName = getEmployeeName(newBf) || 'Aucun';
          diffs.push({
            type: 'Boutefeu',
            post: p,
            desc: `Secteur ${sec} : ${oldName} ➔ ${newName}`
          });
        }
      });
    });

    return diffs;
  };
