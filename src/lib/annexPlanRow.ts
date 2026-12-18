/**
 * Lignes de travaux annexes de la Planification (onglet « Travaux annexes », `postes[p].boulonnage[]`).
 * Chaque type a ses propres champs ; changer de type remet à vide les champs des autres types
 * (aucune valeur d'un ancien type ne reste cachée dans la ligne).
 */
import { ANNEX_TYPES, parseBar, readAnnexType, type BarType } from './operationTypes';

export type AnnexFieldKind =
  | 'bolts' | 'grillage' | 'sondage' | 'plannedMeters'
  | 'anchorHoles' | 'anchorBar' | 'anchorLength'
  | 'madObject' | 'hours' | 'petards' | 'remarks';

/** Champs saisis pour chaque type (un type ajouté dans l'Administration : heures et remarque). */
export function annexFieldsOf(type: string): AnnexFieldKind[] {
  switch (type) {
    case 'Boulonnage': return ['bolts']; // décision de Yahya (18/12) : boulonnage = boulons seulement ; le grillage = Soutènement
    case 'Soutènement': return ['bolts', 'grillage'];
    case 'Sondage T28': return ['sondage']; // pas de mètres planifiés : seul le réalisé compte (décision de Yahya)
    case "Trou d'ancrage": return ['anchorHoles', 'anchorBar', 'anchorLength'];
    case 'Mise à disposition': return ['madObject', 'hours'];
    case 'Relevage et rectification': return ['petards'];
    default: return ['hours', 'remarks'];
  }
}

/** Boulons prévus d'office sur une nouvelle ligne de boulonnage : la norme d'un poste (20), réglable dans l'Administration. */
export const DEFAULT_PLANNED_BOLTS = 20;
let livePlannedBolts = DEFAULT_PLANNED_BOLTS;
export function setPlannedBoltsDefault(n: unknown): void {
  const v = Math.floor(Number(n));
  livePlannedBolts = Number.isFinite(v) && v >= 0 ? v : DEFAULT_PLANNED_BOLTS;
}
export function plannedBoltsDefault(): number { return livePlannedBolts; }

/** Barre par défaut d'un trou d'ancrage. */
export const DEFAULT_ANCHOR_BAR: BarType = '1.2m';

/** Valeurs de départ des champs propres à un type (les autres champs annexes sont remis à vide). */
export function annexFieldsReset(type: string): Record<string, any> {
  const f = annexFieldsOf(type);
  return {
    type,
    plannedBolts: f.includes('bolts') ? livePlannedBolts : 0, // norme du poste (Administration)
    realBolts: 0,
    hasGrillage: type === 'Soutènement',
    grillageQuantity: 0,
    sondageId: null,
    sondageName: null,
    plannedMeters: null,
    anchorHoles: null,
    anchorBar: f.includes('anchorBar') ? DEFAULT_ANCHOR_BAR : null,
    anchorLengthM: null,
    madObject: '',
    hours: null,
    petards: null,
    annexRemark: '',
  };
}

/** Ligne lue d'une fiche : type officiel (« Soutenement » → « Soutènement »), barre d'ancrage lisible. */
export function normalizeAnnexPlanRow(row: Record<string, any>, annexTypes?: readonly string[]): Record<string, any> {
  const type = readAnnexType(row, annexTypes);
  const out: Record<string, any> = { ...row, type };
  if (type === "Trou d'ancrage") out.anchorBar = parseBar(row.anchorBar) || DEFAULT_ANCHOR_BAR;
  if (type === 'Soutènement') out.hasGrillage = true;
  return out;
}

/** Nombre positif ou nul arrondi au dixième (grillage, mètres, heures, longueur). Vide → null. */
export function tenth(v: unknown): number | null {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 10) / 10) : null;
}

/** Entier positif ou nul (boulons, trous, pétards). Vide → null. */
export function whole(v: unknown): number | null {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
}

/** Avertissements de pré-enregistrement d'une ligne remplie (rien n'est bloquant). */
export function annexPlanWarnings(row: Record<string, any>): string[] {
  const type = readAnnexType(row, [...ANNEX_TYPES, String(row.type || '')]);
  const w: string[] = [];
  const f = annexFieldsOf(type);
  if (f.includes('bolts') && !(Number(row.plannedBolts) > 0)) w.push('aucun boulon planifié');
  if (type === 'Soutènement' && !(Number(row.grillageQuantity) > 0)) w.push('surface de grillage (m²) non renseignée');
  if (f.includes('sondage') && !row.sondageId) w.push('aucun sondage choisi');
  if (f.includes('anchorHoles') && !(Number(row.anchorHoles) > 0)) w.push("nombre de trous d'ancrage non renseigné");
  if (f.includes('madObject') && !String(row.madObject || '').trim()) w.push('objet de la mise à disposition non renseigné');
  return w;
}

/** Texte court du détail d'une ligne (impression, export). */
export function annexDetailText(row: Record<string, any>): string {
  const type = readAnnexType(row, [...ANNEX_TYPES, String(row.type || '')]);
  const fr = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
  const parts: string[] = [];
  switch (type) {
    case 'Boulonnage':
      parts.push(`${Number(row.plannedBolts) || 0} boulons`);
      if (Number(row.grillageQuantity) > 0) parts.push(`${fr(Number(row.grillageQuantity))} m² de grillage`);
      break;
    case 'Soutènement':
      parts.push(`${Number(row.plannedBolts) || 0} boulons`);
      parts.push(Number(row.grillageQuantity) > 0 ? `${fr(Number(row.grillageQuantity))} m² de grillage` : 'grillage non renseigné');
      break;
    case 'Sondage T28':
      parts.push(row.sondageName ? `sondage ${row.sondageName}` : 'sondage non choisi');
      break;
    case "Trou d'ancrage": {
      if (Number(row.anchorHoles) > 0) parts.push(`${row.anchorHoles} trous`);
      const bar = parseBar(row.anchorBar);
      if (bar) parts.push(`barre ${bar.replace('m', '').replace('.', ',')} m`);
      if (Number(row.anchorLengthM) > 0) parts.push(`longueur ${fr(Number(row.anchorLengthM))} m`);
      break;
    }
    case 'Mise à disposition':
      if (String(row.madObject || '').trim()) parts.push(String(row.madObject).trim());
      if (Number(row.hours) > 0) parts.push(`${fr(Number(row.hours))} h`);
      break;
    case 'Relevage et rectification':
      if (Number(row.petards) > 0) parts.push(`${row.petards} pétards`);
      break;
    default:
      if (Number(row.hours) > 0) parts.push(`${fr(Number(row.hours))} h`);
      if (String(row.annexRemark || '').trim()) parts.push(String(row.annexRemark).trim());
  }
  return parts.join(', ') || '—';
}
