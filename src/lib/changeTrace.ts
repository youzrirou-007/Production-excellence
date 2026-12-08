/**
 * Traçage avant / après des modifications (registre du réalisé, fiche de planification).
 *
 * Règle (Yahya, 6 déc. 2026) : toute modification se trace, on doit tout savoir. La comparaison lit uniquement les deux
 * versions enregistrées (la copie gardée au descellement et la version rescellée) : rien n'est déclaré ni estimé.
 */

export type TraceFamily = 'minage' | 'boulonnage' | 'deblayage' | 'extraction' | 'maintenance' | 'encadrement';
export interface TraceField { field: string; label: string; before: unknown; after: unknown }
export interface TraceChange {
  poste: string;
  family: TraceFamily;
  kind: 'added' | 'removed' | 'modified';
  rowId: string | null;
  smiLine: number | null;
  chantierId: string | null;
  who: string | null;
  /** Champs changés (ligne modifiée). */
  fields: TraceField[];
  /** Valeurs principales de la ligne (ligne ajoutée ou supprimée). */
  summary: Array<{ label: string; value: unknown }>;
}

const FAMILIES: Exclude<TraceFamily, 'encadrement'>[] = ['minage', 'boulonnage', 'deblayage', 'extraction', 'maintenance'];
export const FAMILY_LABEL: Record<TraceFamily, string> = {
  minage: 'Minage', boulonnage: 'Travaux annexes', deblayage: 'Déblayage', extraction: 'Extraction', maintenance: 'Maintenance', encadrement: 'Encadrement',
};
const ENCADREMENT_KEYS = ['chiefMatricule', 'chiefName', 'secondChiefMatricule', 'secondChiefName'];
/** Champs sans valeur métier : statut de la ligne ou du poste, clé d'affichage, horodatages. */
const IGNORED = new Set(['status', '_rk', 'updatedAt', 'createdAt', 'timestamp', 'savedAt']);

const LABELS: Record<string, string> = {
  chantierId: 'Chantier', chantierName: 'Chantier', sector: 'Secteur', sectorGroup: 'Secteur',
  minerMatricule: 'Mineur (matricule)', minerName: 'Mineur', assistantMatricule: 'Aide (matricule)', assistantName: 'Aide',
  chiefMatricule: 'Chef de poste (matricule)', chiefName: 'Chef de poste', secondChiefMatricule: 'Second chef (matricule)', secondChiefName: 'Second chef',
  advanceType: "Type d'avancement", type: 'Opération', gallerySize: 'Section (m²)', barType: 'Barre',
  plannedHoles: 'Trous prévus', realHoles: 'Trous forés', chargedHoles: 'Trous chargés', plannedRounds: 'Volées prévues', realRounds: 'Volées réalisées',
  meterage: 'Métrage', realMeterage: 'Métrage réalisé', volee_ratee: 'Volée ratée',
  anfo: 'ANFO (kg)', tovex: 'Tovex (kg)', amorces: 'Amorces', petards: 'Pétards', explosivesManualOverride: 'Explosifs saisis à la main',
  plannedBolts: 'Boulons prévus', realBolts: 'Boulons posés', hasGrillage: 'Grillage', grillageQuantity: 'Grillage (m²)', done: 'Fait',
  anchorHoles: "Trous d'ancrage", anchorBar: "Barre d'ancrage", anchorLengthM: "Longueur d'ancrage (m)", hours: 'Heures', madObject: 'Mise à disposition',
  plannedMeters: 'Mètres prévus', realMeters: 'Mètres réalisés', sondageId: 'Sondage', sondageName: 'Sondage', sondageEnd: 'Fin du sondage',
  wagonsTarget: 'Wagons (objectif)', wagonsActual: 'Wagons réalisés', godets: 'Godets', volumeEstimated: 'Volume (m³)', sterileBureImiterEst: 'Stérile Bure Imiter Est',
  equipier: 'Équipier', agentMatricule: 'Agent (matricule)', treuilliste: 'Treuilliste', engineId: 'Engin', engineCode: 'Engin', engineName: 'Engin',
  driverMatricule: 'Conducteur (matricule)', workDescription: 'Travaux', startTime: 'Début', endTime: 'Fin', hoursSpent: 'Heures',
  smiLine: 'Ligne SMI', visitType: 'Type de visite', description: 'Description',
};

/** Libellé français d'un champ ; `plan.x` devient « Prévu : … », `reel.x` le libellé seul. */
export function fieldLabel(path: string): string {
  const [head, ...rest] = path.split('.');
  if (rest.length && (head === 'plan' || head === 'reel')) {
    const key = rest.join('.');
    const base = LABELS[key] || key;
    return head === 'plan' ? `Prévu : ${base}` : base;
  }
  return LABELS[path] || path;
}

const isEmpty = (v: unknown) => v === null || v === undefined || v === '';
/** Valeur lisible : vide, Oui/Non, nombre à la française, barre « 2,4 m ». */
export function formatTraceValue(v: unknown): string {
  if (isEmpty(v)) return 'vide';
  if (typeof v === 'boolean') return v ? 'Oui' : 'Non';
  if (typeof v === 'number') return String(Math.round(v * 1000) / 1000).replace('.', ',');
  if (typeof v === 'string') {
    const bar = /^(\d+(?:\.\d+)?)m$/.exec(v);
    return bar ? `${bar[1].replace('.', ',')} m` : v;
  }
  if (Array.isArray(v)) return v.map(formatTraceValue).join(', ');
  return JSON.stringify(v);
}

/** Copie stockable dans Firestore : aucun `undefined` (refusé par Firestore), tableaux gardés (trou → null). */
export function cleanForStore<T>(x: T): T {
  if (Array.isArray(x)) return x.map(v => (v === undefined ? null : cleanForStore(v))) as any;
  if (x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype) {
    const out: any = {};
    Object.entries(x as any).forEach(([k, v]) => { if (v !== undefined) out[k] = cleanForStore(v); });
    return out;
  }
  return x;
}

/** Aplatit une ligne en chemins « champ » ou « plan.champ » / « reel.champ ». */
function flatten(row: any): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  Object.entries(row || {}).forEach(([k, v]) => {
    if (IGNORED.has(k) || k === 'rowId') return;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.entries(v as any).forEach(([k2, v2]) => { if (!IGNORED.has(k2)) out[`${k}.${k2}`] = v2; });
    } else out[k] = v;
  });
  return out;
}

const pick = (row: any, key: string) => row?.reel?.[key] ?? row?.plan?.[key] ?? row?.[key] ?? null;
const whoOf = (row: any): string | null =>
  pick(row, 'minerName') || pick(row, 'agentName') || pick(row, 'driverName') || pick(row, 'agentMatricule') || pick(row, 'driverMatricule') || pick(row, 'engineCode') || null;
const lineOf = (row: any): number | null => { const n = Number(pick(row, 'smiLine')); return isFinite(n) && n > 0 ? n : null; };

/** Clé d'appariement : rowId, sinon chantier + personne + opération, numérotée par rang d'apparition. */
function keyed(rows: any[]): Map<string, any> {
  const seen = new Map<string, number>(); const out = new Map<string, any>();
  (rows || []).forEach(r => {
    if (!r) return;
    let base = r.rowId ? `id:${r.rowId}` : `k:${pick(r, 'chantierId') || ''}|${pick(r, 'minerMatricule') || pick(r, 'agentMatricule') || pick(r, 'driverMatricule') || pick(r, 'engineId') || pick(r, 'minerName') || ''}|${pick(r, 'type') || ''}`;
    const n = (seen.get(base) || 0) + 1; seen.set(base, n);
    out.set(n > 1 ? `${base}#${n}` : base, r);
  });
  return out;
}

/** « Rien » : vide, 0 ou Non. La page complète ces valeurs par défaut au scellement ; elles ne pèsent sur aucun total. */
const isNothing = (v: unknown) => isEmpty(v) || v === 0 || v === false;
const same = (a: unknown, b: unknown) => (isNothing(a) && isNothing(b)) || JSON.stringify(a) === JSON.stringify(b);
/** Secteur déduit du chantier : son ajout automatique (vide → secteur) n'est pas une modification. */
const DERIVED = new Set(['sector', 'sectorGroup']);
const derivedFill = (field: string, before: unknown) => DERIVED.has(field.split('.').pop() || '') && isEmpty(before);
/** Valeurs principales d'une ligne ajoutée ou supprimée (celles qui pèsent dans les totaux). */
const SUMMARY_KEYS = ['realMeterage', 'meterage', 'realRounds', 'volee_ratee', 'anfo', 'tovex', 'amorces', 'realHoles', 'realBolts', 'grillageQuantity', 'realMeters', 'wagonsActual', 'volumeEstimated', 'type', 'advanceType', 'barType'];
function summaryOf(row: any) {
  return SUMMARY_KEYS.map(k => ({ label: LABELS[k] || k, value: pick(row, k) })).filter(x => !isNothing(x.value));
}

/** Différences entre deux versions des postes d'un registre (ou d'une fiche de planification). */
export function diffPostes(before: any, after: any): TraceChange[] {
  const out: TraceChange[] = [];
  const postes = Array.from(new Set([...Object.keys(before || {}), ...Object.keys(after || {})])).sort();
  postes.forEach(poste => {
    const a = before?.[poste] || {}; const b = after?.[poste] || {};
    const enc = ENCADREMENT_KEYS.filter(k => !same(a[k], b[k])).map(k => ({ field: k, label: fieldLabel(k), before: a[k] ?? null, after: b[k] ?? null }));
    if (enc.length) out.push({ poste, family: 'encadrement', kind: 'modified', rowId: null, smiLine: null, chantierId: null, who: null, fields: enc, summary: [] });
    FAMILIES.forEach(family => {
      const ra = keyed(a[family]); const rb = keyed(b[family]);
      const ctx = (r: any) => ({ rowId: r?.rowId || null, smiLine: lineOf(r), chantierId: pick(r, 'chantierId'), who: whoOf(r) });
      // Ligne vide (aucun chantier, aucune personne, aucune valeur) : modèle ajouté par la page, sans contenu
      const blank = (r: any) => !pick(r, 'chantierId') && !whoOf(r) && summaryOf(r).length === 0;
      ra.forEach((rowA, k) => {
        const rowB = rb.get(k);
        if (!rowB && blank(rowA)) return;
        if (!rowB) { out.push({ poste, family, kind: 'removed', ...ctx(rowA), fields: [], summary: summaryOf(rowA) }); return; }
        const fa = flatten(rowA); const fb = flatten(rowB);
        const fields = Array.from(new Set([...Object.keys(fa), ...Object.keys(fb)]))
          .filter(f => !same(fa[f], fb[f]) && !derivedFill(f, fa[f]))
          .sort((x, y) => (x.startsWith('plan.') ? 0 : 1) - (y.startsWith('plan.') ? 0 : 1) || fieldLabel(x).localeCompare(fieldLabel(y), 'fr'))
          .map(f => ({ field: f, label: fieldLabel(f), before: fa[f] ?? null, after: fb[f] ?? null }));
        if (fields.length) out.push({ poste, family, kind: 'modified', ...ctx(rowB), fields, summary: [] });
      });
      rb.forEach((rowB, k) => { if (!ra.has(k) && !blank(rowB)) out.push({ poste, family, kind: 'added', ...ctx(rowB), fields: [], summary: summaryOf(rowB) }); });
    });
  });
  return out;
}

/** « 1 ligne modifiée, 1 ligne supprimée » */
export function summarizeChanges(changes: TraceChange[]): string {
  if (!changes.length) return 'aucune différence';
  const n = (k: TraceChange['kind']) => changes.filter(c => c.kind === k).length;
  const part = (count: number, word: string) => count ? `${count} ligne${count > 1 ? 's' : ''} ${word}${count > 1 ? 's' : ''}` : '';
  return [part(n('modified'), 'modifiée'), part(n('added'), 'ajoutée'), part(n('removed'), 'supprimée')].filter(Boolean).join(', ');
}

export const POSTE_LABEL: Record<string, string> = { poste1: 'Poste 1', poste2: 'Poste 2', poste3: 'Poste 3' };
