/**
 * REPRISE SMI — lecture des classeurs équilibrés (aucune écriture).
 *
 * Lit uniquement les fichiers de `docs/superpowers/reprise/` :
 *  - `DATA_SMI_juillet-novembre_2026_equilibree.xlsx` (feuilles « Données équilibrées », « Totaux par mois », « Totaux par secteur ») ;
 *  - `Chantiers_SMI_par_secteur.xlsx` (feuilles « Imiter 1 », « Imiter 2 », « Imiter Est ») ;
 *  - `Effectif_SMI_38_personnes.xlsx` ;
 *  - `Volees_ratees_SMI_juillet-novembre_2026.xlsx` (contrôle du nombre de lignes seulement).
 * Le fichier SMI brut n'est jamais lu : toutes les règles d'équilibrage sont déjà appliquées dans ces classeurs.
 * Aucune valeur n'est devinée : une colonne absente ou une valeur illisible est une erreur bloquante.
 */
import { parseBar, parseSection, normalizeAdvanceTypeName, ADVANCE_TYPES, ANNEX_TYPES, type AdvanceType, type BarType, type SectionM2, NO_SECTION } from '../operationTypes';

export type SmiSector = 'Imiter 1' | 'Imiter 2' | 'Imiter Est';
export const SMI_SECTORS: SmiSector[] = ['Imiter 1', 'Imiter 2', 'Imiter Est'];
export const SMI_MONTHS = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11'] as const;
export type SmiMonth = (typeof SMI_MONTHS)[number];
export const SMI_MONTH_LABELS: Record<SmiMonth, string> = {
  '2026-07': 'Juillet', '2026-08': 'Août', '2026-09': 'Septembre', '2026-10': 'Octobre', '2026-11': 'Novembre',
};

export interface SmiPersonRef { matricule: string; name: string }

export interface SmiRow {
  /** Numéro de ligne du fichier SMI d'origine (trace). Une ligne éclatée garde le même numéro. */
  line: number;
  date: string;
  month: SmiMonth;
  poste: 1 | 2 | 3;
  sector: SmiSector;
  ouvrage: string;
  section: SectionM2 | null;
  famille: 'Minage' | 'Travaux annexes';
  operation: string;
  statut: 'Réalisé' | 'Raté' | 'FAIT' | 'NON FAIT';
  cause: string | null;
  chef: SmiPersonRef | null;
  mineur: SmiPersonRef | null;
  aide: SmiPersonRef | null;
  rendement: number;
  barre: BarType | null;
  trous: number;
  amorces: number;
  anfo: number;
  tovex: number;
  boulons: number;
  grillage: number;
  sondageNo: string | null;
  sondageFini: boolean;
  volee: boolean;
  explicationRendement: string | null;
}

export interface SmiPerson {
  matricule: string;
  nom: string;
  prenom: string;
  /** Code de fonction de la plateforme : CHEF, MINEUR ou AIDE_MINEUR. */
  fonction: 'CHEF' | 'MINEUR' | 'AIDE_MINEUR';
  sector: SmiSector;
}

export interface SmiChantier {
  name: string;
  sector: SmiSector;
  advanceTypes: AdvanceType[];
  annexTypes: string[];
  section: SectionM2 | null;
  startDate: string;
}

/** Les 7 totaux de contrôle (fichier SMI = plateforme, écart 0). */
export const TOTAL_KEYS = ['rendement', 'anfo', 'tovex', 'amorces', 'trous', 'boulons', 'grillage'] as const;
export type TotalKey = (typeof TOTAL_KEYS)[number];
export type TotalsRow = Record<TotalKey, number>;
export const TOTAL_LABELS: Record<TotalKey, string> = {
  rendement: 'Rendement total (m)', anfo: 'ANFO (kg)', tovex: 'Sigma 100 → Tovex (kg)', amorces: 'Amorces',
  trous: 'Trous (tous)', boulons: 'Boulons', grillage: 'Grillage (m²)',
};

/** Totaux du FICHIER SMI lus dans les feuilles de contrôle : par mois (+ 'period') et par secteur × mois (+ 'period'). */
export interface SmiFileTotals {
  byMonth: Record<SmiMonth | 'period', TotalsRow>;
  bySector: Record<SmiSector, Record<SmiMonth | 'period', TotalsRow>>;
}

export interface ParsedSmi {
  rows: SmiRow[];
  people: SmiPerson[];
  chantiers: SmiChantier[];
  fileTotals: SmiFileTotals;
  /** Nombre de lignes du classeur des volées ratées (contrôle : 324). */
  rateesFileCount: number;
}

export class SmiParseError extends Error {}

// ───────────────────────── lecture bas niveau ─────────────────────────

type Cell = unknown;
interface Sheet { name: string; rows: Cell[][] }

/** Valeur simple d'une cellule exceljs (formule → résultat, texte riche → texte). */
const plain = (v: any): Cell => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    if ('result' in v) return plain(v.result);
    if ('richText' in v && Array.isArray(v.richText)) return v.richText.map((t: any) => t.text).join('');
    if ('text' in v) return String(v.text);
    return null;
  }
  return v;
};

async function readWorkbook(buf: ArrayBuffer, fileLabel: string): Promise<Sheet[]> {
  const ExcelJS: any = (await import('exceljs')).default ?? (await import('exceljs'));
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf);
  } catch (e: any) {
    throw new SmiParseError(`${fileLabel} : lecture impossible (${e?.message || e}).`);
  }
  const out: Sheet[] = [];
  wb.eachSheet((ws: any) => {
    const rows: Cell[][] = [];
    ws.eachRow({ includeEmpty: true }, (row: any, rowNumber: number) => {
      const vals: Cell[] = [];
      for (let c = 1; c <= ws.columnCount; c++) vals.push(plain(row.getCell(c).value));
      rows[rowNumber - 1] = vals;
    });
    for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
    out.push({ name: ws.name, rows });
  });
  return out;
}

const sheetOf = (sheets: Sheet[], name: string, fileLabel: string): Sheet => {
  const s = sheets.find(x => x.name === name);
  if (!s) throw new SmiParseError(`${fileLabel} : feuille « ${name} » introuvable.`);
  return s;
};

/** Index des colonnes à partir de la ligne d'en-tête ; toute colonne attendue absente est une erreur. */
const headerIndex = (row: Cell[], expected: string[], where: string): Record<string, number> => {
  const idx: Record<string, number> = {};
  const names = row.map(v => (v === null || v === undefined ? '' : String(v).trim()));
  for (const h of expected) {
    const i = names.indexOf(h);
    if (i < 0) throw new SmiParseError(`${where} : colonne « ${h} » introuvable.`);
    idx[h] = i;
  }
  return idx;
};

const isBlank = (v: Cell) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
const text = (v: Cell): string => (isBlank(v) ? '' : String(v).trim());

/** Nombre d'une cellule : vide → 0 ; texte non numérique → erreur. */
const numOrZero = (v: Cell, where: string): number => {
  if (isBlank(v)) return 0;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n)) throw new SmiParseError(`${where} : valeur non numérique « ${String(v)} ».`);
  return n;
};

const isoDate = (v: Cell, where: string): string => {
  if (v instanceof Date) {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${v.getUTCFullYear()}-${p(v.getUTCMonth() + 1)}-${p(v.getUTCDate())}`;
  }
  const s = text(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  throw new SmiParseError(`${where} : date illisible « ${String(v)} ».`);
};

/** Matricule provisoire (1 à 38) écrit en nombre dans les classeurs → texte « 12 ». */
const matricule = (v: Cell): string => {
  if (isBlank(v)) return '';
  if (typeof v === 'number') return String(Math.round(v));
  return String(v).trim().toUpperCase();
};

const sectorOf = (v: Cell, where: string): SmiSector => {
  const s = text(v);
  const found = SMI_SECTORS.find(x => x.toLowerCase() === s.toLowerCase());
  if (!found) throw new SmiParseError(`${where} : secteur inconnu « ${s} ».`);
  return found;
};

const round = (n: number, d = 6) => Math.round(n * 10 ** d) / 10 ** d;

// ───────────────────────── feuilles ─────────────────────────

const DATA_HEADERS = [
  'Ligne du fichier', 'Date', 'Poste', 'Secteur', 'Ouvrage (chantier)', 'Section (m²)', 'Famille', 'Opération', 'Statut', 'Cause',
  'Chef (matricule)', 'Chef', 'Mineur (matricule)', 'Mineur', 'Aide (matricule)', 'Aide-mineur', 'Rendement (m)', 'Barre (m)',
  'Trous', 'Amorces', 'ANFO (kg)', 'Tovex = Sigma 100 (kg)', 'Boulons', 'Grillage (m²)', 'Sondage n°', 'Fin du sondage', 'Volée',
  'Explication rendement faible',
];

const MINAGE_OPS = ADVANCE_TYPES as readonly string[];
const ANNEX_OPS = ANNEX_TYPES as readonly string[];

function parseDataRows(sheet: Sheet): SmiRow[] {
  const HEADER_ROW = 2; // 3e ligne
  const h = headerIndex(sheet.rows[HEADER_ROW] || [], DATA_HEADERS, '« Données équilibrées »');
  const out: SmiRow[] = [];
  for (let r = HEADER_ROW + 1; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] || [];
    const c = (name: string) => row[h[name]];
    if (isBlank(c('Ligne du fichier')) && isBlank(c('Date'))) continue;
    const where = `« Données équilibrées », ligne Excel ${r + 1}`;
    const line = numOrZero(c('Ligne du fichier'), where);
    const date = isoDate(c('Date'), where);
    const month = date.slice(0, 7) as SmiMonth;
    if (!(SMI_MONTHS as readonly string[]).includes(month)) throw new SmiParseError(`${where} : date hors de juillet → novembre 2026 (${date}).`);
    const poste = numOrZero(c('Poste'), where);
    if (poste !== 1 && poste !== 2 && poste !== 3) throw new SmiParseError(`${where} : poste « ${String(c('Poste'))} » inconnu.`);
    const famille = text(c('Famille'));
    if (famille !== 'Minage' && famille !== 'Travaux annexes') throw new SmiParseError(`${where} : famille « ${famille} » inconnue.`);
    // « Avancement Cheminée » du fichier se lit « Cheminée » (nom du type dans la plateforme)
    const opRaw = text(c('Opération'));
    const operation = famille === 'Minage' ? (normalizeAdvanceTypeName(opRaw) ?? opRaw) : opRaw;
    if (famille === 'Minage' && !MINAGE_OPS.includes(operation)) throw new SmiParseError(`${where} : opération de minage « ${operation} » inconnue.`);
    if (famille === 'Travaux annexes' && !ANNEX_OPS.includes(operation)) throw new SmiParseError(`${where} : travail annexe « ${operation} » inconnu.`);
    const statut = text(c('Statut'));
    if (!['Réalisé', 'Raté', 'FAIT', 'NON FAIT'].includes(statut)) throw new SmiParseError(`${where} : statut « ${statut} » inconnu.`);
    const sectionRaw = c('Section (m²)');
    const section = isBlank(sectionRaw) ? null : parseSection(sectionRaw);
    if (!isBlank(sectionRaw) && section === null) throw new SmiParseError(`${where} : section « ${String(sectionRaw)} » inconnue.`);
    const barreRaw = c('Barre (m)');
    const barre = isBlank(barreRaw) ? null : parseBar(barreRaw);
    if (!isBlank(barreRaw) && barre === null) throw new SmiParseError(`${where} : barre « ${String(barreRaw)} » inconnue.`);
    const person = (matCol: string, nameCol: string): SmiPersonRef | null => {
      const m = matricule(c(matCol));
      return m ? { matricule: m, name: text(c(nameCol)) } : null;
    };
    const volee = text(c('Volée')).toLowerCase() === 'oui';
    out.push({
      line, date, month, poste: poste as 1 | 2 | 3,
      sector: sectorOf(c('Secteur'), where),
      ouvrage: text(c('Ouvrage (chantier)')),
      section,
      famille,
      operation,
      statut: statut as SmiRow['statut'],
      cause: text(c('Cause')) || null,
      chef: person('Chef (matricule)', 'Chef'),
      mineur: person('Mineur (matricule)', 'Mineur'),
      aide: person('Aide (matricule)', 'Aide-mineur'),
      rendement: numOrZero(c('Rendement (m)'), where),
      barre,
      trous: numOrZero(c('Trous'), where),
      amorces: numOrZero(c('Amorces'), where),
      anfo: numOrZero(c('ANFO (kg)'), where),
      tovex: numOrZero(c('Tovex = Sigma 100 (kg)'), where),
      boulons: numOrZero(c('Boulons'), where),
      grillage: numOrZero(c('Grillage (m²)'), where),
      sondageNo: isBlank(c('Sondage n°')) ? null : String(numOrZero(c('Sondage n°'), where)),
      sondageFini: text(c('Fin du sondage')).toLowerCase() === 'fini',
      volee,
      explicationRendement: text(c('Explication rendement faible')) || null,
    } as SmiRow);
    if (!out[out.length - 1].ouvrage) throw new SmiParseError(`${where} : ouvrage vide.`);
  }
  return out;
}

const MONTH_COL_LABELS: Record<SmiMonth | 'period', string> = {
  '2026-07': 'Juillet', '2026-08': 'Août', '2026-09': 'Septembre', '2026-10': 'Octobre', '2026-11': 'Novembre', period: 'Total 5 mois',
};
const LABEL_TO_KEY: Record<string, TotalKey> = Object.fromEntries(TOTAL_KEYS.map(k => [TOTAL_LABELS[k], k])) as any;

const emptyTotals = (): TotalsRow => ({ rendement: 0, anfo: 0, tovex: 0, amorces: 0, trous: 0, boulons: 0, grillage: 0 });

function parseFileTotals(byMonthSheet: Sheet, bySectorSheet: Sheet): SmiFileTotals {
  const periods = [...SMI_MONTHS, 'period'] as const;
  const byMonth = Object.fromEntries(periods.map(p => [p, emptyTotals()])) as SmiFileTotals['byMonth'];
  const seen = new Set<TotalKey>();
  {
    const head = byMonthSheet.rows[2] || [];
    const h = headerIndex(head, periods.map(p => `${MONTH_COL_LABELS[p]} — fichier`), '« Totaux par mois »');
    for (let r = 3; r < byMonthSheet.rows.length; r++) {
      const row = byMonthSheet.rows[r] || [];
      const key = LABEL_TO_KEY[text(row[0])];
      if (!key || seen.has(key)) continue; // le premier tableau seulement
      seen.add(key);
      periods.forEach(p => { byMonth[p][key] = numOrZero(row[h[`${MONTH_COL_LABELS[p]} — fichier`]], `« Totaux par mois » ${TOTAL_LABELS[key]}`); });
    }
  }
  TOTAL_KEYS.forEach(k => { if (!seen.has(k)) throw new SmiParseError(`« Totaux par mois » : ligne « ${TOTAL_LABELS[k]} » introuvable.`); });

  const bySector = Object.fromEntries(SMI_SECTORS.map(s => [s, Object.fromEntries(periods.map(p => [p, emptyTotals()]))])) as SmiFileTotals['bySector'];
  const head = bySectorSheet.rows[2] || [];
  const h = headerIndex(head, ['Secteur', 'Indicateur', ...periods.map(p => `${MONTH_COL_LABELS[p]} — fichier`)], '« Totaux par secteur »');
  const seenS = new Set<string>();
  for (let r = 3; r < bySectorSheet.rows.length; r++) {
    const row = bySectorSheet.rows[r] || [];
    const key = LABEL_TO_KEY[text(row[h['Indicateur']])];
    const sec = text(row[h['Secteur']]);
    if (!key || !SMI_SECTORS.includes(sec as SmiSector)) continue;
    seenS.add(`${sec}|${key}`);
    periods.forEach(p => {
      bySector[sec as SmiSector][p][key] = numOrZero(row[h[`${MONTH_COL_LABELS[p]} — fichier`]], `« Totaux par secteur » ${sec} ${TOTAL_LABELS[key]}`);
    });
  }
  if (seenS.size !== SMI_SECTORS.length * TOTAL_KEYS.length) throw new SmiParseError('« Totaux par secteur » : il manque des lignes (3 secteurs × 7 totaux attendus).');
  return { byMonth, bySector };
}

const FONCTIONS: Record<string, SmiPerson['fonction']> = { 'chef de poste': 'CHEF', mineur: 'MINEUR', 'aide-mineur': 'AIDE_MINEUR' };

function parsePeople(sheet: Sheet): SmiPerson[] {
  const h = headerIndex(sheet.rows[2] || [], ['Matricule (provisoire)', 'Nom', 'Prénom', 'Fonction (majoritaire)', 'Secteur le plus fréquent'], 'Effectif');
  const out: SmiPerson[] = [];
  for (let r = 3; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] || [];
    const m = matricule(row[h['Matricule (provisoire)']]);
    if (!m) continue;
    const where = `Effectif, ligne Excel ${r + 1}`;
    const fonction = FONCTIONS[text(row[h['Fonction (majoritaire)']]).toLowerCase()];
    if (!fonction) throw new SmiParseError(`${where} : fonction « ${text(row[h['Fonction (majoritaire)']])} » inconnue.`);
    out.push({
      matricule: m,
      nom: text(row[h['Nom']]).toUpperCase(),
      prenom: text(row[h['Prénom']]),
      fonction,
      sector: sectorOf(row[h['Secteur le plus fréquent']], where),
    });
  }
  return out;
}

function parseChantiers(sheets: Sheet[]): SmiChantier[] {
  const out: SmiChantier[] = [];
  for (const sec of SMI_SECTORS) {
    const sheet = sheetOf(sheets, sec, 'Chantiers');
    const h = headerIndex(sheet.rows[2] || [], ['Chantier', "Types d'avancement", 'Travaux annexes', 'Section (m²)', 'Premier jour'], `Chantiers « ${sec} »`);
    for (let r = 3; r < sheet.rows.length; r++) {
      const row = sheet.rows[r] || [];
      const name = text(row[h['Chantier']]);
      if (!name || name === 'Total') continue;
      const where = `Chantiers « ${sec} », ligne Excel ${r + 1}`;
      const types = text(row[h["Types d'avancement"]]).split(',').map(s => s.trim()).filter(Boolean).map(s => normalizeAdvanceTypeName(s) ?? s);
      types.forEach(t => { if (!MINAGE_OPS.includes(t)) throw new SmiParseError(`${where} : type « ${t} » inconnu.`); });
      const annexes = text(row[h['Travaux annexes']]).split(',').map(s => s.trim()).filter(Boolean);
      const sRaw = row[h['Section (m²)']];
      const section = isBlank(sRaw) ? null : parseSection(sRaw);
      if (!isBlank(sRaw) && section === null) throw new SmiParseError(`${where} : section « ${String(sRaw)} » inconnue.`);
      // NS (sans section) n'est permis que pour un chantier de creusement divers (décision de Yahya)
      if (section === NO_SECTION && !types.includes('Creusement divers')) throw new SmiParseError(`${where} : « sans section » (NS) n'est permis que pour un creusement divers.`);
      out.push({
        name, sector: sec,
        advanceTypes: ADVANCE_TYPES.filter(t => types.includes(t)),
        annexTypes: annexes,
        section,
        startDate: isoDate(row[h['Premier jour']], where),
      });
    }
  }
  return out;
}

function countRatees(sheets: Sheet[]): number {
  const sheet = sheetOf(sheets, 'Détail', 'Volées ratées');
  const h = headerIndex(sheet.rows[2] || [], ['Ligne du fichier', 'Statut'], 'Volées ratées « Détail »');
  let n = 0;
  for (let r = 3; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] || [];
    if (!isBlank(row[h['Ligne du fichier']]) && ['Raté', 'NON FAIT'].includes(text(row[h['Statut']]))) n++;
  }
  return n;
}

export interface SmiFiles {
  data: ArrayBuffer;
  chantiers: ArrayBuffer;
  effectif: ArrayBuffer;
  ratees: ArrayBuffer;
}

/** Lit les 4 classeurs et vérifie leur cohérence interne (chantiers, personnes). Aucune écriture. */
export async function parseSmi(files: SmiFiles): Promise<ParsedSmi> {
  const data = await readWorkbook(files.data, 'Données équilibrées');
  const rows = parseDataRows(sheetOf(data, 'Données équilibrées', 'Données équilibrées'));
  const fileTotals = parseFileTotals(sheetOf(data, 'Totaux par mois', 'Données équilibrées'), sheetOf(data, 'Totaux par secteur', 'Données équilibrées'));
  const people = parsePeople((await readWorkbook(files.effectif, 'Effectif'))[0]);
  const chantiers = parseChantiers(await readWorkbook(files.chantiers, 'Chantiers'));
  const rateesFileCount = countRatees(await readWorkbook(files.ratees, 'Volées ratées'));

  // Cohérence : chaque ouvrage est un chantier connu (même secteur), chaque matricule une personne de l'effectif.
  const chantierKey = (s: string, n: string) => `${s}|${n}`;
  const known = new Set(chantiers.map(c => chantierKey(c.sector, c.name)));
  const names = new Map<string, number>();
  chantiers.forEach(c => names.set(c.name, (names.get(c.name) || 0) + 1));
  names.forEach((n, name) => { if (n > 1) throw new SmiParseError(`Chantiers : le nom « ${name} » apparaît ${n} fois.`); });
  const mats = new Set(people.map(p => p.matricule));
  if (mats.size !== people.length) throw new SmiParseError('Effectif : matricule en double.');
  rows.forEach(r => {
    if (!known.has(chantierKey(r.sector, r.ouvrage))) throw new SmiParseError(`Ligne ${r.line} : chantier « ${r.ouvrage} » (${r.sector}) absent du classeur des chantiers.`);
    [r.chef, r.mineur, r.aide].forEach(p => {
      if (p && !mats.has(p.matricule)) throw new SmiParseError(`Ligne ${r.line} : matricule ${p.matricule} absent de l'effectif.`);
    });
  });
  return { rows, people, chantiers, fileTotals, rateesFileCount };
}

/** Totaux des 7 indicateurs calculés sur les lignes (côté plateforme), par mois et par secteur. */
export function totalsOfRows(rows: SmiRow[]): SmiFileTotals {
  const periods = [...SMI_MONTHS, 'period'] as const;
  const byMonth = Object.fromEntries(periods.map(p => [p, emptyTotals()])) as SmiFileTotals['byMonth'];
  const bySector = Object.fromEntries(SMI_SECTORS.map(s => [s, Object.fromEntries(periods.map(p => [p, emptyTotals()]))])) as SmiFileTotals['bySector'];
  const add = (t: TotalsRow, r: SmiRow) => {
    t.rendement += r.rendement; t.anfo += r.anfo; t.tovex += r.tovex; t.amorces += r.amorces;
    t.trous += r.trous; t.boulons += r.boulons; t.grillage += r.grillage;
  };
  rows.forEach(r => {
    add(byMonth[r.month], r); add(byMonth.period, r);
    add(bySector[r.sector][r.month], r); add(bySector[r.sector].period, r);
  });
  const fix = (t: TotalsRow) => TOTAL_KEYS.forEach(k => { t[k] = round(t[k]); });
  periods.forEach(p => { fix(byMonth[p]); SMI_SECTORS.forEach(s => fix(bySector[s][p])); });
  return { byMonth, bySector };
}

export { emptyTotals, round as roundSmi };
