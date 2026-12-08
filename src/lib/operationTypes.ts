/**
 * Source de vérité unique pour les opérations de minage et travaux annexes (types officiels SMI,
 * barres, sections, avancées par défaut et règle d'identification d'une volée).
 */

import { getExplosifsData } from '../pages/TechniqueMiniere/explosifsCalc';

export type AdvanceType = 'Avancement' | 'Cheminée' | 'Creusement divers';
export type AnnexType =
  | 'Boulonnage'
  | 'Soutènement'
  | 'Sondage T28'
  | "Trou d'ancrage"
  | 'Mise à disposition'
  | 'Relevage et rectification';
export type BarType = '0.8m' | '1.2m' | '1.6m' | '1.8m' | '2.4m';
export type SectionM2 = 4 | 9 | 12;
export type AdvanceSettingsMap = Partial<Record<BarType, number>>;

export const ADVANCE_TYPES: readonly AdvanceType[] = [
  'Avancement',
  'Cheminée',
  'Creusement divers',
] as const;

export const ANNEX_TYPES: readonly AnnexType[] = [
  'Boulonnage',
  'Soutènement',
  'Sondage T28',
  "Trou d'ancrage",
  'Mise à disposition',
  'Relevage et rectification',
] as const;

export const ALL_BARS: readonly BarType[] = ['0.8m', '1.2m', '1.6m', '1.8m', '2.4m'] as const;

/** Carte des barres autorisées par type d'avancement (issue des réglages d'Administration). */
export type BarsByType = Partial<Record<AdvanceType, readonly BarType[]>>;

/** Barres autorisées par défaut pour chaque type d'avancement (la première est la barre par défaut). */
export const DEFAULT_BARS_BY_TYPE: Record<AdvanceType, readonly BarType[]> = {
  Avancement: ['1.8m', '2.4m'],
  'Cheminée': ['1.2m', '1.6m', '0.8m'],
  'Creusement divers': ['2.4m', '1.8m'],
} as const;

/** Renvoie les barres autorisées pour un type d'avancement, filtrées depuis un réglage éventuel ou par défaut. */
export function allowedBars(type: AdvanceType, barsByType?: BarsByType | null): readonly BarType[] {
  const source = barsByType === undefined ? liveBarsByType : barsByType;
  const configured = source ? (normalizeTypeKeys(source as Record<string, any>) as BarsByType)[type] : undefined;
  if (Array.isArray(configured)) {
    const out: BarType[] = [];
    for (const item of configured) {
      if (!ALL_BARS.includes(item)) continue;
      if (out.includes(item)) continue;
      if (type === 'Cheminée' && (item === '1.8m' || item === '2.4m')) continue;
      out.push(item);
    }
    if (out.length > 0) return out;
  }
  return DEFAULT_BARS_BY_TYPE[type];
}

/** Renvoie la barre par défaut d'un type d'avancement (premier élément de allowedBars). */
export function defaultBar(type: AdvanceType, barsByType?: BarsByType | null): BarType {
  return allowedBars(type, barsByType)[0];
}

/** Analyse une barre brute (ex. 1.2, '1,2', '1.2m') sans jamais inventer de repli ; renvoie null si inconnue. */
/** Longueur de la barre en mètres (1.8m → 1.8) ; null si inconnue. */
export function barMeters(bar: BarType | string | null | undefined): number | null {
  if (!bar) return null;
  const n = parseFloat(String(bar));
  return Number.isFinite(n) ? n : null;
}

/** true si le rendement saisi dépasse la longueur de la barre (physiquement impossible). Tolérance 1 mm pour les arrondis. */
export function rendementOverBar(realMeterage: number | null | undefined, bar: BarType | string | null | undefined): boolean {
  const m = barMeters(bar);
  if (m === null || realMeterage === null || realMeterage === undefined) return false;
  return realMeterage > m + 0.001;
}

export function parseBar(raw: unknown): BarType | null {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return null;

  let text: string;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    text = String(raw);
  } else if (typeof raw === 'string') {
    text = raw.trim().replace(',', '.').replace(/\s*m$/i, '').trim();
  } else {
    return null;
  }

  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const num = Number(text);
  if (num === 0.8) return '0.8m';
  if (num === 1.2) return '1.2m';
  if (num === 1.6) return '1.6m';
  if (num === 1.8) return '1.8m';
  if (num === 2.4) return '2.4m';
  return null;
}

/** Convertit une section brute en 4, 9 ou 12 m² (8 / '8m2' → 9) ; renvoie null pour toute autre valeur. */
export function parseSection(raw: unknown): SectionM2 | null {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return null;
  if (typeof raw === 'number' && !Number.isFinite(raw)) return null;

  const normalized = String(raw)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/(?:m2|m²)$/, '');

  if (normalized === '4') return 4;
  if (normalized === '8' || normalized === '9') return 9;
  if (normalized === '12') return 12;
  return null;
}

/** Calcule l'avancée théorique d'une barre : réglage positif s'il existe, sinon barre − 0,1 m sans bruit flottant. */
export function advanceOf(bar: BarType, settings?: AdvanceSettingsMap | null): number {
  const configured = (settings === undefined ? liveAdvances : settings)?.[bar];
  if (typeof configured === 'number' && Number.isFinite(configured) && configured > 0) {
    return configured;
  }
  const barLength = Number(bar.slice(0, -1));
  return Math.round((barLength - 0.1) * 10) / 10;
}

/** Lit le type d'avancement d'une ligne de minage en le ramenant à 'Avancement' s'il est absent ou inconnu. */
/**
 * Nom officiel d'un type d'avancement. « Avancement Cheminée » (ancien libellé, et texte du fichier SMI) se lit
 * « Cheminée » (décision de Yahya, 3 déc. 23 h 22). Renvoie null pour un texte qui n'est pas un type.
 */
export function normalizeAdvanceTypeName(raw: unknown): AdvanceType | null {
  const t = typeof raw === 'string' ? raw.trim() : '';
  if (/^avancement\s+chemin[ée]e$/i.test(t)) return 'Cheminée';
  return (ADVANCE_TYPES as readonly string[]).includes(t) ? (t as AdvanceType) : null;
}

/** Une carte dont les clés commencent par un type (« type » ou « type|section|barre ») : ancien libellé corrigé. */
export function normalizeTypeKeys<T>(map: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = {};
  Object.entries(map).forEach(([k, v]) => {
    const [head, ...rest] = k.split('|');
    const t = normalizeAdvanceTypeName(head);
    const key = t ? [t, ...rest].join('|') : k;
    if (!(key in out) || key === k) out[key] = v;
  });
  return out;
}

export function readAdvanceType(row: { advanceType?: string } | null | undefined): AdvanceType {
  return normalizeAdvanceTypeName(row?.advanceType) ?? 'Avancement';
}

/** Lit le type d'un travail annexe ('Soutenement' → 'Soutènement', liste réglable, sinon 'Boulonnage'). */
export function readAnnexType(
  row: { type?: string } | null | undefined,
  annexTypes?: readonly string[]
): string {
  const raw = typeof row?.type === 'string' ? row.type.trim() : '';
  if (!raw) return 'Boulonnage';
  if (raw === 'Soutenement') return 'Soutènement';
  const validTypes = annexTypes ?? ANNEX_TYPES;
  return validTypes.includes(raw) ? raw : 'Boulonnage';
}

/** Détermine si une ligne de minage constitue une vraie volée (non ratée, realRounds absent ou > 0, ANFO ou Tovex > 0). */
export function isVolee(row: {
  realRounds?: number;
  anfo?: number;
  tovex?: number;
  volee_ratee?: boolean;
}): boolean {
  if (!row || row.volee_ratee === true) return false;
  if (row.realRounds !== undefined && !(Number(row.realRounds) > 0)) return false;
  return (Number(row.anfo) || 0) > 0 || (Number(row.tovex) || 0) > 0;
}

/** Formate le libellé d'affichage d'une barre avec la virgule française (ex. '1.2m' → '1,2 m'). */
export function barLabel(bar: BarType): string {
  return `${bar.slice(0, -1).replace('.', ',')} m`;
}

/** Quantités théoriques d'explosifs et de trous pour une volée. */
export type TheoreticalExplosives = {
  trous: number;
  amorces: number;
  tovexKg: number;
  anfoKg: number;
};

/** Carte des explosifs théoriques indexée par explosivesKey(type, section, barre). */
export type TheoreticalExplosivesMap = Record<string, TheoreticalExplosives>;

let liveTheoreticalExplosives: TheoreticalExplosivesMap | null = null;
let liveAdvances: AdvanceSettingsMap | null = null;
let liveBarsByType: BarsByType | null = null;

/** Remplace le réglage vivant des explosifs théoriques (null ou undefined le vide). */
export function setTheoreticalExplosives(map: TheoreticalExplosivesMap | null | undefined): void {
  liveTheoreticalExplosives = map && typeof map === 'object' ? normalizeTypeKeys(map as Record<string, any>) as TheoreticalExplosivesMap : null;
}

/** Remplace le réglage vivant des avancées par barre (null ou undefined le vide). */
export function setAdvances(map: AdvanceSettingsMap | null | undefined): void {
  liveAdvances = map && typeof map === 'object' ? { ...map } : null;
}

/** Remplace le réglage vivant des barres autorisées par type d'avancement (null ou undefined le vide). */
export function setBarsByType(map: BarsByType | null | undefined): void {
  liveBarsByType = map && typeof map === 'object' ? normalizeTypeKeys(map as Record<string, any>) as BarsByType : null;
}

/** Construit la clé unique d'explosifs théoriques pour un triplet type × section × barre. */
export function explosivesKey(type: AdvanceType, section: SectionM2, bar: BarType): string {
  return `${type}|${section}|${bar}`;
}

/** Renvoie les explosifs théoriques par défaut pour un triplet type × section × barre, ou null si non défini. */
export function defaultTheoreticalExplosives(
  type: AdvanceType,
  section: SectionM2,
  bar: BarType
): TheoreticalExplosives | null {
  if (type === 'Avancement') {
    if ((section === 9 || section === 12) && (bar === '1.8m' || bar === '2.4m')) {
      const data = getExplosifsData(section === 9 ? '9m2' : '12m2', bar === '1.8m' ? '1.8' : '2.4');
      return {
        trous: data.totalHoles,
        amorces: data.amorces,
        tovexKg: data.tovexKgTotal,
        anfoKg: data.anfoKgTotal,
      };
    }
    return null;
  }

  if (type === 'Cheminée') {
    if (section === 4 && (bar === '0.8m' || bar === '1.2m' || bar === '1.6m')) {
      return { trous: 16, amorces: 16, tovexKg: 1.5, anfoKg: 15 };
    }
    return null;
  }

  if (type === 'Creusement divers') {
    if (section === 9 || section === 12) {
      if (bar === '1.8m') return { trous: 20, amorces: 19, tovexKg: 2.3, anfoKg: 13.6 };
      if (bar === '2.4m') return { trous: 20, amorces: 19, tovexKg: 2.3, anfoKg: 24 };
    }
    return null;
  }

  return null;
}

function isValidTheoreticalExplosives(value: unknown): value is TheoreticalExplosives {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.trous === 'number' &&
    Number.isFinite(v.trous) &&
    v.trous >= 0 &&
    typeof v.amorces === 'number' &&
    Number.isFinite(v.amorces) &&
    v.amorces >= 0 &&
    typeof v.tovexKg === 'number' &&
    Number.isFinite(v.tovexKg) &&
    v.tovexKg >= 0 &&
    typeof v.anfoKg === 'number' &&
    Number.isFinite(v.anfoKg) &&
    v.anfoKg >= 0
  );
}

/** Renvoie les explosifs théoriques réglés (ou vivants si settings est undefined) s'ils sont valides, sinon les défauts. */
export function theoreticalExplosives(
  type: AdvanceType,
  section: SectionM2 | null,
  bar: BarType | null,
  settings?: TheoreticalExplosivesMap | null
): TheoreticalExplosives | null {
  if (section === null || bar === null) return null;
  const source = settings === undefined ? liveTheoreticalExplosives : settings;
  const configured = source ? normalizeTypeKeys(source as Record<string, any>)[explosivesKey(type, section, bar)] : undefined;
  if (isValidTheoreticalExplosives(configured)) {
    return {
      trous: configured.trous,
      amorces: configured.amorces,
      tovexKg: configured.tovexKg,
      anfoKg: configured.anfoKg,
    };
  }
  return defaultTheoreticalExplosives(type, section, bar);
}

/** Fusionne les avancées de settings/platform avec le repli platform_settings/config (1,8 m et 2,4 m). */
export function toAdvanceSettingsMap(
  settingsPlatform: unknown,
  platformConfig: unknown
): AdvanceSettingsMap {
  const out: AdvanceSettingsMap = {};
  const rawAdvances =
    settingsPlatform && typeof settingsPlatform === 'object'
      ? (settingsPlatform as { advances?: unknown }).advances
      : null;

  if (rawAdvances && typeof rawAdvances === 'object') {
    const advancesObj = rawAdvances as Record<string, unknown>;
    for (const bar of ALL_BARS) {
      const value = advancesObj[bar];
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        out[bar] = value;
      }
    }
  }

  if (platformConfig && typeof platformConfig === 'object') {
    const cfg = platformConfig as Record<string, unknown>;
    if (
      out['1.8m'] === undefined &&
      typeof cfg.advance_18m === 'number' &&
      Number.isFinite(cfg.advance_18m) &&
      cfg.advance_18m > 0
    ) {
      out['1.8m'] = cfg.advance_18m;
    }
    if (
      out['2.4m'] === undefined &&
      typeof cfg.advance_24m === 'number' &&
      Number.isFinite(cfg.advance_24m) &&
      cfg.advance_24m > 0
    ) {
      out['2.4m'] = cfg.advance_24m;
    }
  }

  return out;
}

/** Liste par défaut des 18 causes de non-réalisation / ratées. */
export const DEFAULT_FAILURE_CAUSES: readonly string[] = [
  'Faible air comprimé',
  "Absence d'air comprimé",
  "Panne d'engin",
  'Panne perforateur',
  'Absence (personnel)',
  'Outillage de foration',
  'Eau de foration',
  'Coupure électrique',
  "Intempéries (crue d'oued / pluie)",
  'Préparation de chantier',
  'Purge',
  'Retard de descente — panne skip',
  'Retard de descente',
  'Retard de descente — grève SMI',
  'Retard du tir de carrière SMI',
  'Barre conique cassée',
  'Taillant cassé',
  'Autre',
] as const;

/** Renvoie la liste des causes réglées (nettoyée, sans vide ni doublon), sinon une copie de DEFAULT_FAILURE_CAUSES. */
export function failureCausesOf(settings: unknown): string[] {
  const raw =
    settings && typeof settings === 'object'
      ? (settings as { failureCauses?: unknown }).failureCauses
      : null;

  if (Array.isArray(raw)) {
    const out: string[] = [];
    for (const item of raw) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      if (trimmed && !out.includes(trimmed)) {
        out.push(trimmed);
      }
    }
    if (out.length > 0) return out;
  }

  return [...DEFAULT_FAILURE_CAUSES];
}

/** Renvoie les 6 types de travaux annexes de base suivis des types personnalisés nettoyés et sans doublon. */
export function annexTypesOf(settings: unknown): string[] {
  const out: string[] = [...ANNEX_TYPES];
  const raw =
    settings && typeof settings === 'object'
      ? (settings as { annexTypes?: unknown }).annexTypes
      : null;

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      if (trimmed && !out.includes(trimmed)) {
        out.push(trimmed);
      }
    }
  }

  return out;
}

// ───────── Tâches 3 et 4 : totaux par barre et par type d'avancement ─────────

/** Mètres et volées cumulés par barre (une barre absente n'a pas d'entrée). */
export type BarTotalsMap = Partial<Record<BarType, { meters: number; rounds: number }>>;

/** Ajoute des mètres et des volées à une barre ; une barre inconnue (null) n'est jamais rangée dans une autre. */
export function addToBarTotals(map: BarTotalsMap, bar: BarType | null, meters: number, rounds: number): void {
  if (!bar) return;
  const cur = map[bar] || { meters: 0, rounds: 0 };
  cur.meters += Number(meters) || 0;
  cur.rounds += Number(rounds) || 0;
  map[bar] = cur;
}

/** Mètres et volées cumulés par type d'avancement. */
export type TypeTotals = Partial<Record<AdvanceType, { meters: number; rounds: number }>>;

/** Ajoute des mètres et des volées à un type d'avancement. */
export function addToTypeTotals(map: TypeTotals, type: AdvanceType, meters: number, rounds: number): void {
  const cur = map[type] || { meters: 0, rounds: 0 };
  cur.meters += Number(meters) || 0;
  cur.rounds += Number(rounds) || 0;
  map[type] = cur;
}

/** Barres présentes dans un cumul, dans l'ordre de ALL_BARS. */
export function barsIn(map: BarTotalsMap | null | undefined): BarType[] {
  return ALL_BARS.filter(b => !!map?.[b] && ((map[b]!.rounds || 0) > 0 || (map[b]!.meters || 0) > 0));
}

/** Types présents dans un cumul, dans l'ordre de ADVANCE_TYPES. */
export function typesIn(map: TypeTotals | null | undefined): AdvanceType[] {
  return ADVANCE_TYPES.filter(t => !!map?.[t] && ((map[t]!.rounds || 0) > 0 || (map[t]!.meters || 0) > 0));
}

/** Identifiant stable d'un libellé (cause, type de travail annexe) : minuscules, sans accent, « _ » entre les mots. */
export function slugLabel(label: string): string {
  return String(label || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

/** Barre d'une ligne de minage (réel, puis plan) ; jamais devinée. */
export function barOfRow(row: any): BarType | null {
  const reel = row?.reel || row || {};
  const plan = row?.plan || {};
  return parseBar(reel.barType) ?? parseBar(row?.barType) ?? parseBar(plan.barType);
}

/** Section d'une ligne de minage (réel, puis plan) ; `null` = section non saisie (jamais devinée ici). */
export function sectionOfRow(row: any): SectionM2 | null {
  const reel = row?.reel || row || {};
  const plan = row?.plan || {};
  return parseSection(reel.gallerySize) ?? parseSection(plan.gallerySize);
}

/** Type d'avancement d'une ligne de minage (réel, puis plan ; ancienne ligne sans type → « Avancement »). */
export function advanceTypeOfRow(row: any): AdvanceType {
  const reel = row?.reel || row || {};
  const plan = row?.plan || {};
  return readAdvanceType({ advanceType: reel.advanceType || plan.advanceType });
}

// ───────── Tâche 5 : chantier partagé ─────────

/** Sondage T28 d'un chantier. Le statut (en cours / terminé) est CALCULÉ (annexReport.sondageStatus), jamais stocké. */
export interface ChantierSondage {
  id: string;
  /** Nom proposé 1, 2, 3… (modifiable). */
  name: string;
  /** Cible en mètres (facultative). */
  target: number | null;
  /** Date de la dernière réouverture (AAAA-MM-JJ) : une fin de sondage antérieure ne compte plus. */
  reopenedAt?: string | null;
}

/** Champs d'un chantier lus par la plateforme (les anciens documents gardent `galleryType`). */
export interface ChantierCore {
  id: string;
  name: string;
  sector: string;
  /** Types d'avancement du chantier ; `[]` = chantier de travaux annexes seulement. Absent = ancien document. */
  advanceTypes?: AdvanceType[];
  /** Section par défaut (4, 9 ou 12 m²) qui préremplit les lignes ; `null` = pas de section. */
  section?: SectionM2 | null;
  /** Ancien champ ('9m2' | '12m2'), lu seulement si `section` est absent. */
  galleryType?: string;
  /** Objectif total (facultatif : vide ou 0 = non renseigné). */
  plannedTotalMeterage?: number | null;
  sondages?: ChantierSondage[];
}

/** Types d'avancement d'un chantier : `['Avancement']` seulement pour un ancien document sans le champ ; `[]` reste `[]`. */
export function chantierAdvanceTypes(c: Partial<ChantierCore> | null | undefined): AdvanceType[] {
  if (!c) return [];
  if (!Array.isArray(c.advanceTypes)) return ['Avancement'];
  const named = c.advanceTypes.map(normalizeAdvanceTypeName);
  return ADVANCE_TYPES.filter(t => named.includes(t));
}

/** Section par défaut d'un chantier (champ `section`, sinon l'ancien `galleryType`) ; `null` si aucune. */
export function chantierSection(c: Partial<ChantierCore> | null | undefined): SectionM2 | null {
  if (!c) return null;
  if (c.section !== undefined) return parseSection(c.section);
  return parseSection(c.galleryType);
}

/** Libellé d'une section : « 9 m² », ou « — ». */
export const sectionLabel = (s: SectionM2 | null | undefined): string => (s ? `${s} m²` : '—');

/** Objectif total d'un chantier, ou `null` s'il n'est pas renseigné (jamais 0 % ni NaN). */
export function chantierObjective(c: Partial<ChantierCore> | null | undefined): number | null {
  const n = Number(c?.plannedTotalMeterage);
  return Number.isFinite(n) && n > 0 ? n : null;
}
