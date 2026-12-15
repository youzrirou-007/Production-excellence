import { parseBar, advanceOf, parseSection } from '../../../lib/operationTypes';
import { getBucketCapacity, DEFAULT_BUCKET_CAPACITY } from '../../shared/workbook/buckets';

export interface CalculateAnomaliesDeps {
  chantiers: any;
  getPostState: any;
  platformSettings: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const calculateAnomalies = (deps: CalculateAnomaliesDeps) => {
  const { chantiers, getPostState, platformSettings } = deps;
  
    const logs: { level: 'warning' | 'info' | 'danger'; msg: string }[] = [];
    const shifts = ['Poste 1', 'Poste 2', 'Poste 3'];
    
    // Track chef assignments to find repetitions across posts
    const chefShifts: { [matricule: string]: { name: string; shifts: string[] } } = {};

    shifts.forEach(shiftName => {
      const state = getPostState(shiftName);
      const { minageRows: minageWrappers, deblayageRows: deblayageWrappers, sectorChefs } = state;
      const minageRows = minageWrappers.map(w => w.reel);
      const deblayageRows = deblayageWrappers.map(w => w.reel);

      // Check missing chief / double chief within each sector
      const sectors = ['Imiter 2', 'Imiter 1', 'Imiter Est', 'Autres / Non Classés'];
      sectors.forEach(secName => {
        const sectorRows = minageRows.filter(r => (r.sector || '').trim().toLowerCase() === secName.trim().toLowerCase() && r.chantierId);
        const secChief = (sectorChefs || {})[secName] || { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' };
        
        // Missing sector chief when active (Shift 3 is optional as per user criteria: "parfois comme la 3eme poste on a pas un chef et c'est pas grave")
        if (sectorRows.length > 0 && !secChief.chiefMatricule && shiftName !== 'Poste 3') {
          logs.push({
            level: 'danger',
            msg: `Encadrement requis pour ${secName} (${shiftName}) : Des activités de minage sont saisies mais aucun Chef de Poste n'est spécifié pour ce secteur.`
          });
        }

        // Double chief within same sector
        if (secChief.chiefMatricule && secChief.secondChiefMatricule && secChief.chiefMatricule.trim().toUpperCase() === secChief.secondChiefMatricule.trim().toUpperCase()) {
          logs.push({
            level: 'danger',
            msg: `Doublon d'encadrement sur le secteur ${secName} du ${shiftName} : Le chef principal et le deuxième chef possèdent le même matricule (${secChief.chiefMatricule}).`
          });
        }

        // Track chef assignments across shifts ONLY if there is actual activity in this sector for this shift!
        if (sectorRows.length > 0) {
          if (secChief.chiefMatricule) {
            const key = secChief.chiefMatricule.trim().toUpperCase();
            if (!chefShifts[key]) {
              chefShifts[key] = { name: secChief.chiefName || secChief.chiefMatricule, shifts: [] };
            }
            if (!chefShifts[key].shifts.includes(shiftName)) {
              chefShifts[key].shifts.push(shiftName);
            }
          }
          if (secChief.secondChiefMatricule) {
            const key = secChief.secondChiefMatricule.trim().toUpperCase();
            if (!chefShifts[key]) {
              chefShifts[key] = { name: secChief.secondChiefName || secChief.secondChiefMatricule, shifts: [] };
            }
            if (!chefShifts[key].shifts.includes(shiftName)) {
              chefShifts[key].shifts.push(shiftName);
            }
          }
        }
      });

      // 4. Mismatch in scoop vs blast volume
      deblayageRows.forEach(row => {
        if (row.chantierId && row.godets > 0) {
          // toutes les lignes de Minage du chantier (pas seulement la 1re) : volées additionnées, ratées exclues
          const blasts = minageRows.filter(b => b.chantierId === row.chantierId);
          const blast = blasts.length ? { ...blasts.find(b => !b.volee_ratee) ?? blasts[0], realRounds: blasts.reduce((a, b) => a + (b.volee_ratee ? 0 : Number(b.realRounds) || 0), 0) } : undefined;
          const chantierObj = chantiers.find(c => c.id === row.chantierId);
          const cName = chantierObj ? chantierObj.name : 'Chantier';
          
          if (blast) {
            const blastBar = parseBar(blast.barType);
            const advanceFactor = blastBar ? advanceOf(blastBar) : 0;
            const bucketCap = getBucketCapacity(row.engineId || row.engineCode || '', platformSettings?.lhdBucketCapacities) || DEFAULT_BUCKET_CAPACITY;
            // Section inconnue ou barre inconnue : pas de volume théorique (aucune section inventée)
            const inSituVol = blast.realRounds * advanceFactor * (parseSection(blast.gallerySize) || 0);
            const looseVol = inSituVol * 1.5;
            const expectedBuckets = Math.ceil(looseVol / bucketCap);
            // Aucune volée tirée aujourd'hui sur ce chantier (0 volée ou toutes ratées) : le déblayage
            // correspond à du stérile d'un poste précédent. Pas de volume théorique → pas d'alerte « ~0 godets ».
            const noBlastToday = blast.realRounds <= 0;

            if (!noBlastToday && row.godets > expectedBuckets * 1.4) {
              logs.push({
                level: 'danger',
                msg: `Décalage de Déblayage (${shiftName}) sur ${cName} : Le conducteur déclare ${row.godets} godets. Maximum théorique attendu : ~${expectedBuckets} godets.`
              });
            }
          }
        }
      });
    });

    // 5. Chef repetitions across different shifts
    Object.keys(chefShifts).forEach(mat => {
      const assignment = chefShifts[mat];
      if (assignment.shifts.length > 1) {
        logs.push({
          level: 'warning',
          msg: `Rotation de personnel suspecte : Le chef de poste de fond ${assignment.name} (${mat}) est affecté simultanément sur plusieurs postes distincts : ${assignment.shifts.join(', ')}.`
        });
      }
    });

    return logs;
  };
