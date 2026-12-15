/* Déplacé tel quel depuis src/pages/Planning.tsx (découpage, étape 1) : aucun changement de logique. */
import { ANNEX_TYPES, chantierAdvanceTypes } from '../../../lib/operationTypes';
import { normalizeAnnexPlanRow } from '../../../lib/annexPlanRow';
import { isSectorMatching } from './sectors';
import { recalculateExplosivesIfNeeded } from './explosives';

/** Ligne de minage « sous-volée » (ancien format) : elle ne compte jamais dans les totaux ni les listes. */
// Numéro AFFICHÉ d'une ligne : sa position de haut en bas dans le tableau (secteur par secteur),
// et non son ordre de saisie dans la fiche. Sert à l'écran et dans les messages « ligne n ».
export const DISPLAY_SECTOR_ORDER = ['Imiter 1', 'Imiter 2', 'Imiter Est', 'Autres / Non classés'];
export const displayLineNumbers = (rows: any[]): Map<number, number> => {
  const out = new Map<number, number>();
  let n = 0;
  for (const sec of DISPLAY_SECTOR_ORDER) {
    (rows || []).forEach((r, i) => { if ((r?.sectorGroup || 'Autres / Non classés') === sec) out.set(i, ++n); });
  }
  // Une ligne d'un secteur inconnu garde un numéro (après les autres) plutôt que rien.
  (rows || []).forEach((_, i) => { if (!out.has(i)) out.set(i, ++n); });
  return out;
};

/** Une ligne de Boulonnage compte (écran, contrôle, sauvegarde, écarts J-1) : un chantier ET une équipe
 *  (mineur ou aide), ou un nom de mineur avec des boulons prévus. Une seule définition partout. */
/** Une ligne de Maintenance compte : un mécanicien affecté OU un engin choisi (intervention à affecter). Partout pareil. */
export const isFilledMaintenance = (r: any): boolean =>
  !!(r && ((r.agentMatricule || '').trim() || (r.engineId || '').trim() || (r.engineCode || '').trim()));

export const isFilledBoulonnage = (r: any): boolean =>
  !!(r && r.chantierId && (r.minerMatricule?.trim() || r.assistantMatricule?.trim() || (Number(r.plannedBolts) > 0 && r.minerName?.trim())));

export const isVoleeRow = (r: any): boolean => !!(r && typeof r.remarks === 'string' && r.remarks.includes('(Volée'));

export const POST_HOURS: Record<'Poste 1' | 'Poste 2' | 'Poste 3', { start: string; end: string; duration: number }> = {
  'Poste 1': { start: '07:00', end: '14:00', duration: 7 },
  'Poste 2': { start: '15:00', end: '22:00', duration: 7 },
  'Poste 3': { start: '23:00', end: '06:00', duration: 7 },
};

// Empreinte du contenu saisissable de la fiche : permet de savoir s'il existe de VRAIES
// modifications non enregistrées (évite l'avertissement injustifié à la fermeture de l'onglet).
export const buildContentSignature = (
  minage: any, deblayage: any, boulonnage: any, extraction: any, maintenance: any,
  chiefs: any, boutefeus: any
): string => JSON.stringify({ minage, deblayage, boulonnage, extraction, maintenance, chiefs, boutefeus }, (k, v) => (k === '_rk' ? undefined : v)); // _rk (clé React interne) n'est jamais une modification

// Clé React stable par ligne (_rk) : survit aux éditions ({...row}) mais pas persistée (retirée à l'enregistrement).
// Sans elle, les <tr> étaient indexés par position : supprimer une ligne au milieu décalait l'état transitoire
// (menu matricule ouvert, texte non validé) sur la ligne voisine.
let __rowKeySeq = 0;
export const nextRowKey = () => `rk_${(++__rowKeySeq).toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
export const tagRowKey = (row: any) => (row && row._rk ? row : { ...row, _rk: nextRowKey() });
// Pose une clé sur toutes les lignes d'un objet { 'Poste 1': [...], ... } (duplication, ancien brouillon).
export const tagRowsByPost = (obj: any) => Object.fromEntries(Object.entries(obj || {}).map(([k, v]) => [k, Array.isArray(v) ? v.map(tagRowKey) : v])) as any;

export const ensureMinimumRows = (
  loadedRows: any[],
  type: 'minage' | 'deblayage' | 'boulonnage',
  post: 'Poste 1' | 'Poste 2' | 'Poste 3',
  chantiersList: any[],
  platformSettings?: any
) => {
  const sectors: ('Imiter 2' | 'Imiter 1' | 'Imiter Est')[] = ['Imiter 2', 'Imiter 1', 'Imiter Est'];
  const result: any[] = [];
  const unassignedLoaded = [...loadedRows];

  sectors.forEach(sec => {
    const finalSectorRows: any[] = [];

    // Filter loaded rows explicitly belonging to this sector
    const sectorLoaded = unassignedLoaded.filter(row => {
      if (row.sectorGroup === sec) return true;
      const ch = chantiersList.find(c => c.id === row.chantierId);
      return ch ? isSectorMatching(ch.sector, sec) : false;
    });

    sectorLoaded.forEach(row => {
      // Ancienne ligne sans type d'avancement : le chantier n'en a qu'un → on le reprend (sinon il reste à choisir).
      let withType = row;
      if (type === 'minage' && !row.advanceType && row.chantierId) {
        const ch = chantiersList.find(c => c.id === row.chantierId);
        const types = ch ? chantierAdvanceTypes(ch) : [];
        if (types.length === 1) withType = { ...row, advanceType: types[0] };
      }
      finalSectorRows.push({ ...withType, sectorGroup: sec });
      const idx = unassignedLoaded.indexOf(row);
      if (idx !== -1) unassignedLoaded.splice(idx, 1);
    });

    // If no rows were loaded/planned for this sector, provide exactly 1 clean line ready for assignment
    if (finalSectorRows.length === 0) {
      if (type === 'minage') {
        // Ligne vide : type, section et barre seront remplis au choix du chantier
        finalSectorRows.push({
          chantierId: '', chiefMatricule: '', chiefName: '', minerMatricule: '', minerName: '',
          assistantMatricule: '', assistantName: '', gallerySize: null, advanceType: '', plannedHoles: 0, realHoles: 0,
          realRounds: 1, barType: '1.8m', meterage: 0, anfo: 0, tovex: 0, amorces: 0,
          sectorGroup: sec, explosivesManualOverride: false
        });
      } else if (type === 'deblayage') {
        finalSectorRows.push({
          chantierId: '', driverMatricule: '', driverName: '', engineId: '', engineCode: '',
          godets: 0, volumeEstimated: 0, hoursWorked: POST_HOURS[post].duration,
          sectorGroup: sec
        });
      } else {
        finalSectorRows.push({
          chantierId: '', minerMatricule: '', minerName: '', assistantMatricule: '', assistantName: '',
          type: 'Boulonnage', plannedBolts: 20, realBolts: 0, hasGrillage: false, grillageQuantity: 0,
          sectorGroup: sec
        });
      }
    }

    result.push(...finalSectorRows);
  });

  // Any remaining loaded rows that had unassigned/different sector
  if (unassignedLoaded.length > 0) {
    unassignedLoaded.forEach(row => {
      result.push({ ...row, sectorGroup: row.sectorGroup || 'Autres / Non classés' });
    });
  }

  if (type === 'minage') {
    return result.map(row => tagRowKey(recalculateExplosivesIfNeeded(row, platformSettings)));
  }
  if (type === 'boulonnage') {
    // Type officiel (« Soutenement » → « Soutènement ») ; un type ajouté dans l'Administration est gardé tel quel.
    return result.map(row => tagRowKey(normalizeAnnexPlanRow(row, [...ANNEX_TYPES, String(row.type || '')])));
  }
  return result.map(tagRowKey);
};
