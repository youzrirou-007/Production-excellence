

export interface GetMobilisedMatriculesDeps {
  boulonnageRowsByPost: any;
  chantiers: any;
  deblayageRowsByPost: any;
  extractionRowsByPost: any;
  getEmployeeName: any;
  maintenanceRowsByPost: any;
  minageRowsByPost: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const getMobilisedMatricules = (deps: GetMobilisedMatriculesDeps) => {
  const { boulonnageRowsByPost, chantiers, deblayageRowsByPost, extractionRowsByPost, getEmployeeName, maintenanceRowsByPost, minageRowsByPost } = deps;
  
    const list: { matricule: string; name: string; role: string; sheet: string; location: string }[] = [];
    const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];

    posts.forEach(p => {
      minageRowsByPost[p].forEach((r, i) => {
        const minageChantierName = chantiers.find(c => c.id === r.chantierId)?.name || `Ligne ${i + 1}`;
        // Sector/Post Chiefs are excluded from mobilization checks to ignore duplicate warnings
        if (r.minerMatricule) {
          list.push({ matricule: r.minerMatricule.trim().toUpperCase(), name: r.minerName, role: 'Mineur', sheet: `Minage (${p})`, location: minageChantierName });
        }
        if (r.assistantMatricule) {
          list.push({ matricule: r.assistantMatricule.trim().toUpperCase(), name: r.assistantName, role: 'Aide Mineur', sheet: `Minage (${p})`, location: minageChantierName });
        }
      });

      deblayageRowsByPost[p].forEach((r, i) => {
        const deblayageChantierName = chantiers.find(c => c.id === r.chantierId)?.name || `Ligne ${i + 1}`;
        if (r.driverMatricule) {
          list.push({ matricule: r.driverMatricule.trim().toUpperCase(), name: r.driverName, role: 'Conducteur', sheet: `Déblayage (${p})`, location: deblayageChantierName });
        }
      });

      const extRows = extractionRowsByPost[p] || [];
      extRows.forEach((r) => {
        const loc = 'Bure N340';
        if (r.treuilliste) {
          list.push({ matricule: r.treuilliste.trim().toUpperCase(), name: getEmployeeName(r.treuilliste).split(' (')[0], role: 'Treuilliste', sheet: `Extraction (${p})`, location: loc });
        }
        if (r.equipier1) {
          list.push({ matricule: r.equipier1.trim().toUpperCase(), name: getEmployeeName(r.equipier1).split(' (')[0], role: 'Équipier 1', sheet: `Extraction (${p})`, location: loc });
        }
        if (r.equipier2) {
          list.push({ matricule: r.equipier2.trim().toUpperCase(), name: getEmployeeName(r.equipier2).split(' (')[0], role: 'Équipier 2', sheet: `Extraction (${p})`, location: loc });
        }
        if (r.equipier3) {
          list.push({ matricule: r.equipier3.trim().toUpperCase(), name: getEmployeeName(r.equipier3).split(' (')[0], role: 'Équipier 3', sheet: `Extraction (${p})`, location: loc });
        }
        if (r.equipier4) {
          list.push({ matricule: r.equipier4.trim().toUpperCase(), name: getEmployeeName(r.equipier4).split(' (')[0], role: 'Équipier 4', sheet: `Extraction (${p})`, location: loc });
        }
      });

      const maintRows = maintenanceRowsByPost[p] || [];
      maintRows.forEach((r) => {
        if (r.agentMatricule) {
          list.push({ matricule: r.agentMatricule.trim().toUpperCase(), name: r.agentName, role: r.roleLabel, sheet: `Maintenance (${p})`, location: r.engineCode || 'Fixe' });
        }
      });

      const boulRows = boulonnageRowsByPost[p] || [];
      boulRows.forEach((r, i) => {
        const boulChantierName = chantiers.find(c => c.id === r.chantierId)?.name || `Ligne ${i + 1}`;
        if (r.minerMatricule) {
          list.push({ matricule: r.minerMatricule.trim().toUpperCase(), name: r.minerName, role: 'Mineur (Boulonnage)', sheet: `Boulonnage (${p})`, location: boulChantierName });
        }
        if (r.assistantMatricule) {
          list.push({ matricule: r.assistantMatricule.trim().toUpperCase(), name: r.assistantName, role: 'Aide Mineur (Boulonnage)', sheet: `Boulonnage (${p})`, location: boulChantierName });
        }
      });
    });

    return list;
  };
