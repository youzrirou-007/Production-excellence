import { getWagonsTargetForDate } from '../../../lib/wagonsTarget';
import { displayLineNumbers, isVoleeRow, isFilledBoulonnage, isFilledMaintenance } from './rows';
import { countedStoredMeterage } from '../../../lib/meterageGate';
import { annexPlanWarnings } from '../../../lib/annexPlanRow';
import { plannedWagonsOfRow } from '../../../lib/daySummaries';

export interface GetPlanningValidationReportDeps {
  activeEmployeesByMatricule: any;
  boulonnageRowsByPost: any;
  deblayageRowsByPost: any;
  extractionRowsByPost: any;
  maintenanceRowsByPost: any;
  minageRowsByPost: any;
  platformSettings: any;
  sectorBoutefeus: any;
  sectorChiefs: any;
  selectedDate: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const getPlanningValidationReport = (deps: GetPlanningValidationReportDeps) => {
  const { activeEmployeesByMatricule, boulonnageRowsByPost, deblayageRowsByPost, extractionRowsByPost, maintenanceRowsByPost, minageRowsByPost, platformSettings, sectorBoutefeus, sectorChiefs, selectedDate } = deps;
  
    const warnings: string[] = [];
    const summary = {
      minage: 0,
      deblayage: 0,
      boulonnage: 0,
      extraction: 0,
      maintenance: 0,
      totalMeterageEstime: 0,
      totalAnfo: 0,
      totalTovex: 0,
      totalAmorces: 0,
      wagonsPlanifies: 0,
      wagonsObjectif: 0,
    };

    const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
    const defaultWagons = getWagonsTargetForDate(platformSettings, selectedDate);

    // Matricules saisis qui n'existent pas (ou plus) parmi le personnel actif : faute de frappe probable.
    const unknownMatricules: string[] = [];
    const checkMatricule = (mat: string | undefined, where: string) => {
      const m = (mat || '').trim();
      if (!m || m.toUpperCase() === 'M-') return;
      if (!activeEmployeesByMatricule.has(m.toUpperCase())) unknownMatricules.push(`${m.toUpperCase()} (${where})`);
    };

    posts.forEach(p => {
      // CHEFS ET BOUTEFEUS DE SECTEUR
      (['Imiter 2', 'Imiter 1', 'Imiter Est'] as const).forEach(sec => {
        checkMatricule(sectorChiefs[p]?.[sec], `chef ${sec}, ${p}`);
        checkMatricule(sectorBoutefeus[p]?.[sec], `boutefeu ${sec}, ${p}`);
      });

      // MINAGE
      const minageNo = displayLineNumbers(minageRowsByPost[p] || []);
      (minageRowsByPost[p] || []).forEach((row, idx) => {
        if (isVoleeRow(row)) return; // ne pas compter les sous-volées
        const hasTeam = !!(row.minerMatricule?.trim() || row.assistantMatricule?.trim());
        if (row.chantierId && hasTeam) {
          summary.minage++;
          summary.totalMeterageEstime += countedStoredMeterage(row); // un creusement divers : 0 m (au devis)
          summary.totalAnfo += Number(row.anfo) || 0;
          summary.totalTovex += Number(row.tovex) || 0;
          summary.totalAmorces += Number(row.amorces) || 0;
          checkMatricule(row.minerMatricule, `minage ${p}`);
          checkMatricule(row.assistantMatricule, `minage ${p}`);
        } else if (!row.chantierId && (row.minerMatricule?.trim() || row.assistantMatricule?.trim())) {
          warnings.push(`${p} — Minage, ligne ${minageNo.get(idx) ?? idx + 1} : agent affecté mais aucun chantier sélectionné`);
        } else if (row.chantierId && !hasTeam) {
          warnings.push(`${p} — Minage, ligne ${minageNo.get(idx) ?? idx + 1} : chantier sélectionné mais aucun mineur ni aide-mineur affecté`);
        }
      });

      // DEBLAYAGE (comptage par équipe : un conducteur unique par poste)
      const postDrivers = new Set<string>();
      const deblayageNo = displayLineNumbers(deblayageRowsByPost[p] || []);
      (deblayageRowsByPost[p] || []).forEach((row, idx) => {
        const hasDriver = !!(row.driverMatricule?.trim() || row.driverName?.trim());
        if (row.chantierId && hasDriver) {
          postDrivers.add(row.driverMatricule?.trim().toUpperCase() || row.driverName?.trim().toUpperCase());
          checkMatricule(row.driverMatricule, `déblayage ${p}`);
          if (!row.engineId && !row.engineCode) {
            warnings.push(`${p} — Déblayage, ligne ${deblayageNo.get(idx) ?? idx + 1} : conducteur affecté mais aucun engin choisi`);
          }
          if (!(Number(row.godets) > 0)) {
            warnings.push(`${p} — Déblayage, ligne ${deblayageNo.get(idx) ?? idx + 1} : conducteur affecté mais aucun godet prévu`);
          }
        } else if (!row.chantierId && hasDriver) {
          warnings.push(`${p} — Déblayage, ligne ${deblayageNo.get(idx) ?? idx + 1} : conducteur affecté mais aucun chantier sélectionné`);
        } else if (row.chantierId && !hasDriver) {
          warnings.push(`${p} — Déblayage, ligne ${deblayageNo.get(idx) ?? idx + 1} : chantier sélectionné mais aucun conducteur affecté`);
        }
      });
      summary.deblayage += postDrivers.size;

      // BOULONNAGE
      const boulonnageNo = displayLineNumbers(boulonnageRowsByPost[p] || []);
      (boulonnageRowsByPost[p] || []).forEach((row, idx) => {
        if (isFilledBoulonnage(row)) {
          summary.boulonnage++;
          checkMatricule(row.minerMatricule, `boulonnage ${p}`);
          checkMatricule(row.assistantMatricule, `boulonnage ${p}`);
          annexPlanWarnings(row).forEach(w => warnings.push(`${p} — ${row.type || 'Travaux annexes'}, ligne ${boulonnageNo.get(idx) ?? idx + 1} : ${w}`));
        } else if (!row.chantierId && (row.minerMatricule?.trim() || row.assistantMatricule?.trim())) {
          warnings.push(`${p} — Travaux annexes, ligne ${boulonnageNo.get(idx) ?? idx + 1} : agent affecté mais aucun chantier sélectionné`);
        } else if (row.chantierId) {
          warnings.push(`${p} — Travaux annexes, ligne ${boulonnageNo.get(idx) ?? idx + 1} : chantier sélectionné mais aucun mineur ni aide-mineur affecté (ligne non enregistrée)`);
        }
      });

      // EXTRACTION — les wagons ne comptent que pour une VRAIE équipe (treuilliste + au moins un équipier), comme partout ailleurs
      (extractionRowsByPost[p] || []).forEach((row) => {
        const target = row.wagonsTarget !== undefined && row.wagonsTarget !== null ? (Number(row.wagonsTarget) || 0) : defaultWagons;
        const nbEquipiers = [row.equipier1, row.equipier2, row.equipier3, row.equipier4].filter(e => !!(e && String(e).trim())).length;
        summary.wagonsObjectif += target;
        summary.wagonsPlanifies += plannedWagonsOfRow(row, defaultWagons);
        // un poste compte dès qu'une personne y est affectée (même règle que le compteur du haut, la gravure et Excel)
        if ((row.treuilliste || '').trim() || nbEquipiers > 0) summary.extraction++;
        if ((row.treuilliste || '').trim()) {
          if (nbEquipiers === 0) {
            warnings.push(`${p} — Extraction : treuilliste affecté mais aucun équipier. Les ${target} wagons de ce poste ne sont pas comptés tant qu'aucun équipier n'est affecté.`);
          }
        } else if (nbEquipiers > 0) {
          warnings.push(`${p} — Extraction : des équipiers sont affectés mais aucun treuilliste.`);
        }
        checkMatricule(row.treuilliste, `extraction ${p}`);
        [row.equipier1, row.equipier2, row.equipier3, row.equipier4].forEach(e => checkMatricule(e, `extraction ${p}`));
      });

      // MAINTENANCE
      (maintenanceRowsByPost[p] || []).forEach((row, idx) => {
        if (!isFilledMaintenance(row)) return;
        summary.maintenance++;
        if (!(row.agentMatricule || '').trim()) {
          warnings.push(`${p} — Maintenance, ligne ${idx + 1} : intervention sur ${row.engineCode || row.engineId} sans mécanicien affecté`);
        } else {
          checkMatricule(row.agentMatricule, `maintenance ${p}`);
          if (!row.engineId && !row.engineCode) {
            warnings.push(`${p} — Maintenance, ligne ${idx + 1} : agent affecté (${row.roleLabel}) mais aucun engin sélectionné`);
          }
          if (!row.workDescription) {
            warnings.push(`${p} — Maintenance, ligne ${idx + 1} : aucune description de l'intervention pour ${row.roleLabel}`);
          }
        }
      });
    });

    if (unknownMatricules.length > 0) {
      const s = unknownMatricules.length > 1 ? 's' : '';
      warnings.push(`Matricule${s} inconnu${s} ou inactif${s} : ${unknownMatricules.slice(0, 8).join(', ')}${unknownMatricules.length > 8 ? '…' : ''}`);
    }
    if (summary.minage + summary.deblayage + summary.boulonnage + summary.extraction + summary.maintenance === 0) {
      warnings.push("Aucune activité planifiée : la fiche sera enregistrée vide.");
    }

    return { summary, warnings };
  };
