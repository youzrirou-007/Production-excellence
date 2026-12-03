/**
 * Rapport mensuel de boulonnage.
 *
 * Ce module ne dépend ni de Firebase ni du navigateur : il transforme les fiches de boulonnage des
 * registres scellés en un rapport agrégé (par chantier, par jour) puis construit le classeur Excel
 * (ExcelJS est fourni par l'appelant). Le fichier ne contient AUCUN nom de mineur ni d'aide-mineur :
 * uniquement des dates, des chantiers, des boulons posés (nombre entier) et du grillage posé (m², au dixième).
 *
 * Charte identique au « Cahier de planification » : colonne A vide, fond blanc, aucune grille visible
 * hors des tableaux, logo en haut à droite, bandeau HydroMines (bleu · vert #92D050 · rouge),
 * en-têtes de tableau en teinte légère, A4 paysage ajusté en largeur.
 */

import { getReportSiteName } from './reportBranding';

export type PostLabel = 'Poste 1' | 'Poste 2' | 'Poste 3';
export const POST_LABELS: PostLabel[] = ['Poste 1', 'Poste 2', 'Poste 3'];

/** Une fiche de boulonnage d'un registre scellé, réduite à ce dont le rapport a besoin. */
export interface BoulonnageLine {
  date: string;            // 'YYYY-MM-DD'
  poste: PostLabel;
  chantierId: string;      // '' si la fiche n'a pas de chantier
  sectorGroup?: string;    // secteur noté sur la fiche (secours si le chantier n'existe plus)
  bolts: number;           // boulons posés (réalisé)
  grillage: number;        // grillage posé en m² (réalisé)
}

export interface ChantierInfo { name: string; sector?: string }
export type ChantierInfoMap = Record<string, ChantierInfo | undefined>;

export interface ReportChantier {
  key: string;
  label: string;
  sector: string;
  days: number;
  bolts: number;
  grillage: number;
  deleted: boolean;
}

export interface ReportDetailRow {
  date: string;
  key: string;
  label: string;
  sector: string;
  p1: number;
  p2: number;
  p3: number;
  bolts: number;
  grillage: number;
}

export interface BoulonnageReport {
  sectors: { sector: string; chantiers: ReportChantier[]; bolts: number; grillage: number }[];
  detail: ReportDetailRow[];
  totals: { bolts: number; grillage: number; p1: number; p2: number; p3: number; days: number; chantiers: number };
  hasDeletedChantier: boolean;
}

const SECTOR_ORDER = ['Imiter 2', 'Imiter 1', 'Imiter Est'];
const OTHER_SECTOR = 'Autres chantiers';
const NO_CHANTIER_KEY = '__sans_chantier__';

/** Arrondi au dixième (m² de grillage) : aucune décimale parasite dans les sommes. */
const r1 = (n: number): number => Math.round(n * 10) / 10;

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Ramène un nom de secteur à sa forme officielle (Imiter 1 / Imiter 2 / Imiter Est) quand il la reconnaît. */
export const normalizeSector = (raw?: string): string => {
  const s = (raw || '').trim();
  if (!s) return OTHER_SECTOR;
  const l = s.toLowerCase();
  if (l.includes('imiter 1')) return 'Imiter 1';
  if (l.includes('imiter 2')) return 'Imiter 2';
  if (l.includes('est')) return 'Imiter Est';
  return s;
};

/** 'YYYY-MM-DD' → 'JJ/MM/AAAA' */
export const fmtDateFr = (d: string): string => {
  const [y, m, day] = (d || '').split('-');
  return y && m && day ? `${day}/${m}/${y}` : d || '';
};

const WEEKDAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const weekdayFr = (d: string): string => {
  const [y, m, day] = d.split('-').map(Number);
  if (!y || !m || !day) return '';
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, day)).getUTCDay()];
};
const excelDate = (d: string): Date => {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day));
};

/** Agrège les fiches : seules les fiches avec des boulons ou du grillage réellement posés comptent. */
export function aggregateBoulonnage(lines: BoulonnageLine[], infoMap: ChantierInfoMap): BoulonnageReport {
  type Acc = { key: string; id: string; sector: string; deleted: boolean; labelBase: string; dates: Set<string>; bolts: number; grillage: number };
  const chantiers = new Map<string, Acc>();
  const detail = new Map<string, ReportDetailRow & { _id: string }>();

  const describe = (id: string, sectorGroup?: string) => {
    if (!id) return { key: NO_CHANTIER_KEY, labelBase: 'Sans chantier', sector: normalizeSector(sectorGroup), deleted: false };
    if (id.startsWith('stock_')) return { key: id, labelBase: id.replace('stock_', 'STOCK : '), sector: normalizeSector(sectorGroup), deleted: false };
    const info = infoMap[id];
    if (info && (info.name || '').trim()) {
      return { key: id, labelBase: info.name.trim(), sector: normalizeSector(info.sector || sectorGroup), deleted: false };
    }
    return { key: id, labelBase: 'Chantier supprimé', sector: normalizeSector(sectorGroup), deleted: true };
  };

  lines.forEach(l => {
    const bolts = Math.max(0, Math.round(num(l.bolts)));
    const grillage = Math.max(0, r1(num(l.grillage))); // m² au dixième (le fichier SMI a des surfaces comme 1,3 m²)
    if (bolts === 0 && grillage === 0) return; // fiche prévue mais rien posé : pas dans le rapport
    const d = describe(l.chantierId, l.sectorGroup);

    let c = chantiers.get(d.key);
    if (!c) {
      c = { key: d.key, id: l.chantierId, sector: d.sector, deleted: d.deleted, labelBase: d.labelBase, dates: new Set(), bolts: 0, grillage: 0 };
      chantiers.set(d.key, c);
    }
    c.dates.add(l.date);
    c.bolts += bolts;
    c.grillage = r1(c.grillage + grillage);

    const dk = `${l.date}|${d.key}`;
    let r = detail.get(dk);
    if (!r) {
      r = { date: l.date, key: d.key, label: d.labelBase, sector: d.sector, p1: 0, p2: 0, p3: 0, bolts: 0, grillage: 0, _id: l.chantierId };
      detail.set(dk, r);
    }
    if (l.poste === 'Poste 1') r.p1 += bolts;
    else if (l.poste === 'Poste 2') r.p2 += bolts;
    else r.p3 += bolts;
    r.bolts += bolts;
    r.grillage = r1(r.grillage + grillage);
  });

  // Plusieurs chantiers supprimés : on les distingue par un numéro (« Chantier supprimé n°1 », …)
  const deletedKeys = [...chantiers.values()].filter(c => c.deleted).map(c => c.key).sort();
  const deletedLabel = new Map<string, string>();
  deletedKeys.forEach((k, i) => deletedLabel.set(k, deletedKeys.length > 1 ? `Chantier supprimé n°${i + 1}` : 'Chantier supprimé'));

  const reportChantiers: ReportChantier[] = [...chantiers.values()].map(c => ({
    key: c.key,
    label: deletedLabel.get(c.key) || c.labelBase,
    sector: c.sector,
    days: c.dates.size,
    bolts: c.bolts,
    grillage: c.grillage,
    deleted: c.deleted,
  }));

  const bySector = new Map<string, ReportChantier[]>();
  reportChantiers.forEach(c => { (bySector.get(c.sector) || bySector.set(c.sector, []).get(c.sector)!).push(c); });
  const order = SECTOR_ORDER.filter(s => bySector.has(s));
  [...bySector.keys()].filter(s => !order.includes(s) && s !== OTHER_SECTOR).sort().forEach(s => order.push(s));
  if (bySector.has(OTHER_SECTOR)) order.push(OTHER_SECTOR);

  const sectors = order.map(sector => {
    const list = bySector.get(sector)!.sort((a, b) => a.label.localeCompare(b.label, 'fr', { numeric: true }));
    return {
      sector,
      chantiers: list,
      bolts: list.reduce((t, c) => t + c.bolts, 0),
      grillage: r1(list.reduce((t, c) => t + c.grillage, 0)),
    };
  });

  const detailRows: ReportDetailRow[] = [...detail.values()].map(({ _id, ...r }) => ({
    ...r,
    label: deletedLabel.get(r.key) || r.label,
    grillage: r.grillage,
  })).sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label, 'fr', { numeric: true }));

  const totals = detailRows.reduce(
    (t, r) => ({ ...t, bolts: t.bolts + r.bolts, grillage: r1(t.grillage + r.grillage), p1: t.p1 + r.p1, p2: t.p2 + r.p2, p3: t.p3 + r.p3 }),
    { bolts: 0, grillage: 0, p1: 0, p2: 0, p3: 0, days: 0, chantiers: 0 }
  );
  totals.days = new Set(detailRows.map(r => r.date)).size;
  totals.chantiers = reportChantiers.length;

  return { sectors, detail: detailRows, totals, hasDeletedChantier: deletedKeys.length > 0 };
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Classeur Excel
// ─────────────────────────────────────────────────────────────────────────────────────────────

export interface ReportMeta {
  periodLine: string;       // ex. « Période : du 26/09/2026 au 25/10/2026 — mois d'octobre 2026 (période de clôture) »
  periodShort: string;      // ex. « 26/09/2026 → 25/10/2026 »
  statusLine: string;       // ex. « Mois clôturé » / « Mois en cours — rapport provisoire »
  generatedLabel: string;   // ex. « 06/11/2026 à 02:30 UTC+1 » (heure du serveur)
  provisional: boolean;
  unsealedDates: string[];  // journées avec boulonnage dont le registre n'est pas scellé (non comptées)
}

export interface LogoData { buffer: ArrayBuffer; extension: 'png' | 'jpeg' }

const FONT = 'Calibri';
const INK = '1F2937';
const NAVY = '1B2A44';
const GOLD_TEXT = '8A6A1F';
const WHITE = 'FFFFFF';
const GRID = 'E9ECEF';
const HYDRO_BLUE = '0090D0';
const HYDRO_RED = 'C42B2B';
const THEME = { tab: 'EFE2B8', band: 'FDFAF0', bandText: '735B1E', head: 'F8F2DE', line: 'EBDFB9' };

const sectorColors = (sec: string): { fill: string; text: string } => {
  const n = (sec || '').toLowerCase().trim();
  if (n.includes('imiter 1')) return { fill: 'F1F8FD', text: '3B6D8F' };
  if (n.includes('imiter 2')) return { fill: 'FDF2F4', text: '9A4558' };
  if (n.includes('est')) return { fill: 'F1FAF4', text: '3A7A55' };
  return { fill: 'F6F7F8', text: '5B6470' };
};

interface Col { header: string; width: number; numFmt?: string }

const A_WIDTH = 4.3;
const TARGET_TABLE_PX = 1160;
const LOGO_PX = 160.25;
const HEADER_ROWS = 4;
const HEADER_ROW_PT = 30;
const GAP_PT = 1.5;
const pxOf = (w: number) => Math.round(w * 7);
// Comptes : entiers, sans séparateur de milliers ni décimale ; zéro affiché « – »
const COUNT_FMT = '0;-0;"–"';
// Grillage : m² au dixième (valeurs déjà arrondies), décimale seulement si elle existe (6 → « 6 », 1,3 → « 1,3 ») ; zéro « – »
const AREA_FMT = '[=0]"–";General';

export function buildBoulonnageWorkbook(ExcelJS: any, report: BoulonnageReport, meta: ReportMeta, logo: LogoData | null) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = getReportSiteName();
  workbook.company = `${getReportSiteName()} — SMI Imiter`;
  workbook.title = `Rapport mensuel de boulonnage — ${meta.periodShort}`;
  workbook.created = new Date();

  const imageId: number | null = logo ? workbook.addImage({ buffer: logo.buffer, extension: logo.extension }) : null;

  const fill = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } });
  const hair = { style: 'thin' as const, color: { argb: GRID } };
  const boxHair = { top: hair, bottom: hair, left: hair, right: hair };
  const CENTER = (wrap = false) => ({ vertical: 'middle' as const, horizontal: 'center' as const, wrapText: wrap });

  const createSheet = (name: string, sheetTitle: string, baseCols: Col[]) => {
    const n = baseCols.length;
    const sumW = baseCols.reduce((t, c) => t + c.width, 0);
    const targetSumW = Math.max(sumW, TARGET_TABLE_PX / 7);
    const cols: Col[] = baseCols.map(c => ({ ...c, width: Math.round((c.width / sumW) * targetSumW * 10) / 10 }));

    const ws = workbook.addWorksheet(name, {
      views: [{ showGridLines: false, zoomScale: 100 }],
      properties: { tabColor: { argb: THEME.tab } },
      pageSetup: {
        paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
        margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 },
        horizontalCentered: true,
      },
      headerFooter: { oddFooter: `&L&8${getReportSiteName()} — SMI Imiter&C&8Page &P / &N&R&8&D` },
    });
    ws.columns = [{ width: A_WIDTH }, ...cols.map(c => ({ width: c.width }))];
    const lastCol = n + 1;

    // Géométrie du logo : en haut à droite, collé au bord droit du tableau
    const pxs = [pxOf(A_WIDTH), ...cols.map(c => pxOf(c.width))];
    const totalPx = pxs.reduce((t, v) => t + v, 0);
    const logoLeftPx = Math.max(0, totalPx - LOGO_PX);
    let acc = 0, logoColIdx = 0;
    for (; logoColIdx < pxs.length; logoColIdx++) {
      if (logoLeftPx < acc + pxs[logoColIdx]) break;
      acc += pxs[logoColIdx];
    }
    logoColIdx = Math.min(logoColIdx, pxs.length - 1);
    const logoColFrac = logoColIdx + (logoLeftPx - acc) / pxs[logoColIdx];
    const textEndCol = Math.max(3, Math.min(lastCol, logoColIdx));

    for (let i = 0; i < HEADER_ROWS; i++) ws.addRow([]).height = HEADER_ROW_PT;
    const mergeText = (rowFrom: number, rowTo: number, text: string, font: any) => {
      ws.mergeCells(rowFrom, 2, rowTo, textEndCol);
      const c = ws.getCell(rowFrom, 2);
      c.value = text;
      c.font = font;
      c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    };
    mergeText(1, 2, 'RAPPORT MENSUEL DE BOULONNAGE', { name: FONT, size: 20, bold: true, color: { argb: NAVY } });
    mergeText(3, 3, meta.periodLine, { name: FONT, size: 12, bold: true, color: { argb: GOLD_TEXT } });
    mergeText(4, 4, `${meta.statusLine}   •   HYDROMINES — SMI Imiter   •   Édité le ${meta.generatedLabel}`, { name: FONT, size: 9, color: { argb: '6B7280' } });

    if (imageId !== null) {
      ws.addImage(imageId, { tl: { col: logoColFrac, row: 0 }, ext: { width: LOGO_PX, height: LOGO_PX } });
    }

    ws.addRow([]).height = GAP_PT;

    // Bandeau de titre de la feuille : fond #F2F2F2, titre Century fusionné de la colonne C à la dernière colonne de contenu − 1
    const rSheet = ws.addRow(['']);
    rSheet.height = 26;
    const titleRow = rSheet.number;
    const startCol = n >= 4 ? 3 : 2;
    const endCol = n >= 4 ? n : n + 1;
    ws.mergeCells(titleRow, startCol, titleRow, endCol);
    const tc = ws.getCell(titleRow, startCol);
    tc.value = sheetTitle;
    tc.font = { name: 'Century', size: 12, bold: true, color: { argb: '404040' } };
    tc.alignment = { vertical: 'middle', horizontal: 'center' };
    for (let c = 2; c <= lastCol; c++) ws.getCell(titleRow, c).fill = fill('F2F2F2');

    ws.addRow([]).height = 10;
    return { ws, cols, n };
  };

  // Bandeau « charte HydroMines » : B bleu · C→(n) vert #92D050 · dernière colonne rouge
  const hydroBand = (ws: any, n: number, text: string) => {
    const rh = ws.addRow(['', '', text]);
    rh.height = 24;
    ws.mergeCells(rh.number, 3, rh.number, n);
    ws.getCell(rh.number, 2).fill = fill(HYDRO_BLUE);
    ws.getCell(rh.number, n + 1).fill = fill(HYDRO_RED);
    for (let c = 3; c <= n; c++) ws.getCell(rh.number, c).fill = fill('92D050');
    const hc = ws.getCell(rh.number, 3);
    hc.font = { name: 'Century', size: 11, bold: true, color: { argb: 'FFFFFF' } };
    hc.alignment = CENTER();
  };

  const sectorBand = (ws: any, n: number, sec: string) => {
    const col = sectorColors(sec);
    const r = ws.addRow(['', sec.toUpperCase()]);
    r.height = 21;
    ws.mergeCells(r.number, 2, r.number, n + 1);
    for (let c = 2; c <= n + 1; c++) ws.getCell(r.number, c).fill = fill(col.fill);
    const cell = ws.getCell(r.number, 2);
    cell.font = { name: FONT, size: 10, bold: true, color: { argb: col.text } };
    cell.alignment = CENTER();
  };

  const headerRow = (ws: any, cols: Col[]) => {
    const r = ws.addRow(['', ...cols.map(c => c.header)]);
    r.height = 26;
    for (let ci = 2; ci <= cols.length + 1; ci++) {
      const c = r.getCell(ci);
      c.font = { name: FONT, size: 10, bold: true, color: { argb: THEME.bandText } };
      c.fill = fill(THEME.head);
      c.border = { top: hair, left: hair, right: hair, bottom: { style: 'thin', color: { argb: THEME.line } } };
      c.alignment = CENTER(true);
    }
    return r;
  };

  const dataRow = (ws: any, values: (string | number | Date)[], cols: Col[]) => {
    const r = ws.addRow(['', ...values]);
    r.height = 21;
    for (let ci = 2; ci <= cols.length + 1; ci++) {
      const c = r.getCell(ci);
      c.font = { name: FONT, size: 10, color: { argb: INK } };
      c.fill = fill(WHITE);
      c.border = boxHair;
      c.alignment = CENTER(true);
      const f = cols[ci - 2].numFmt;
      if (f && typeof values[ci - 2] !== 'string') c.numFmt = f;
    }
    return r;
  };

  const totalRow = (ws: any, values: (string | number | Date)[], cols: Col[], strong = false) => {
    const r = ws.addRow(['', ...values]);
    r.height = strong ? 24 : 21;
    for (let ci = 2; ci <= cols.length + 1; ci++) {
      const c = r.getCell(ci);
      c.font = { name: strong ? 'Century' : FONT, size: strong ? 11 : 10, bold: true, color: { argb: strong ? NAVY : THEME.bandText } };
      c.fill = fill(strong ? 'F2F2F2' : 'FCFCFC');
      c.border = strong
        ? { top: { style: 'thin', color: { argb: NAVY } }, bottom: { style: 'thin', color: { argb: NAVY } }, left: hair, right: hair }
        : { top: { style: 'thin', color: { argb: THEME.line } }, bottom: hair, left: hair, right: hair };
      c.alignment = CENTER();
      const f = cols[ci - 2].numFmt;
      if (f && typeof values[ci - 2] !== 'string') c.numFmt = f;
    }
    return r;
  };

  const noteRow = (ws: any, n: number, text: string, tone: 'warn' | 'info') => {
    const r = ws.addRow(['', text]);
    r.height = 30;
    ws.mergeCells(r.number, 2, r.number, n + 1);
    for (let c = 2; c <= n + 1; c++) {
      const cell = ws.getCell(r.number, c);
      cell.fill = fill(tone === 'warn' ? 'FFF8E1' : 'F6F7F8');
      cell.border = boxHair;
    }
    const cell = ws.getCell(r.number, 2);
    cell.font = { name: FONT, size: 9.5, bold: tone === 'warn', color: { argb: tone === 'warn' ? '8A5A00' : '6B7280' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  };

  const emptyNote = (ws: any, n: number, text: string) => {
    const r = ws.addRow(['', text]);
    r.height = 21;
    ws.mergeCells(r.number, 2, r.number, n + 1);
    for (let c = 2; c <= n + 1; c++) { const cell = ws.getCell(r.number, c); cell.fill = fill(WHITE); cell.border = boxHair; }
    const cell = ws.getCell(r.number, 2);
    cell.font = { name: FONT, size: 9.5, color: { argb: '9CA3AF' } };
    cell.alignment = CENTER();
  };

  const notes = (ws: any, n: number) => {
    if (meta.unsealedDates.length > 0) {
      ws.addRow([]).height = 8;
      const shown = meta.unsealedDates.slice(0, 12).map(fmtDateFr).join(', ') + (meta.unsealedDates.length > 12 ? ` … (+${meta.unsealedDates.length - 12})` : '');
      noteRow(ws, n, `Attention — rapport provisoire : ${meta.unsealedDates.length} journée(s) comportant du boulonnage n'ont pas encore leur registre scellé et ne sont donc pas comptées : ${shown}.`, 'warn');
    }
    if (report.hasDeletedChantier) {
      ws.addRow([]).height = 8;
      noteRow(ws, n, 'Les lignes « Chantier supprimé » correspondent à des chantiers qui n\'existent plus dans la plateforme ; leurs boulons restent comptés dans les totaux.', 'info');
    }
  };

  const finalize = (ws: any, n: number, opts: { titleRowToRepeat?: number } = {}) => {
    ws.addRow([]).height = 12;
    const f = ws.addRow(['', `Document généré par la plateforme HYDROMINES le ${meta.generatedLabel} — SMI Imiter. Données issues des registres journaliers scellés (boulons posés = réalisé).`]);
    ws.mergeCells(f.number, 2, f.number, n + 1);
    const fc = ws.getCell(f.number, 2);
    fc.font = { name: FONT, size: 8, color: { argb: '9CA3AF' } };
    fc.alignment = CENTER();
    const contentLastRow = ws.rowCount;
    // Impression : uniquement la zone utile, en-tête de tableau répété sur chaque page
    ws.pageSetup.printArea = `A1:${colLetter(n + 1)}${contentLastRow}`;
    if (opts.titleRowToRepeat) ws.pageSetup.printTitlesRow = `${opts.titleRowToRepeat}:${opts.titleRowToRepeat}`;
    // Fond BLANC 100 % sur toute la zone (colonne A comprise) + centrage
    const lastRow = contentLastRow + 40;
    const lastColFill = n + 1 + 8;
    for (let c = n + 2; c <= lastColFill; c++) ws.getColumn(c).width = 9;
    for (let r = 1; r <= lastRow; r++) {
      for (let c = 1; c <= lastColFill; c++) {
        const cell = ws.getCell(r, c);
        if (!cell.fill || (cell.fill as any).type !== 'pattern') cell.fill = fill(WHITE);
        if (!cell.alignment || !cell.alignment.horizontal) cell.alignment = { ...(cell.alignment || {}), horizontal: 'center', vertical: 'middle' };
      }
    }
  };

  const colLetter = (idx: number): string => {
    let s = '';
    let n = idx;
    while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
    return s;
  };

  const { totals } = report;

  // ══════════════════════ FEUILLE 1 — SYNTHÈSE ══════════════════════
  {
    const baseCols: Col[] = [
      { header: 'Chantier', width: 30 },
      { header: 'Jours de travail', width: 18, numFmt: COUNT_FMT },
      { header: 'Boulons posés', width: 20, numFmt: COUNT_FMT },
      { header: 'Grillage posé (m²)', width: 20, numFmt: AREA_FMT },
    ];
    const { ws, cols, n } = createSheet('SYNTHÈSE', 'FEUILLE 1 — SYNTHÈSE : boulons posés par chantier', baseCols);
    hydroBand(ws, n, `BOULONS POSÉS  ·  ${meta.periodShort}`);

    if (report.sectors.length === 0) {
      emptyNote(ws, n, 'Aucun boulon posé sur cette période.');
    } else {
      report.sectors.forEach(sec => {
        sectorBand(ws, n, sec.sector);
        headerRow(ws, cols);
        sec.chantiers.forEach(c => {
          const label = /^\d+$/.test(c.label) ? parseInt(c.label, 10) : c.label;
          dataRow(ws, [label, c.days, c.bolts, c.grillage], cols);
        });
        totalRow(ws, ['Total secteur', '', sec.bolts, sec.grillage], cols);
        ws.addRow([]).height = 8;
      });
      totalRow(ws, ['TOTAL GÉNÉRAL', totals.days, totals.bolts, totals.grillage], cols, true);
    }

    notes(ws, n);

    // Bloc de signatures
    ws.addRow([]).height = 14;
    const sig = ws.addRow(['']);
    sig.height = 62;
    const leftEnd = Math.max(2, Math.min(1 + Math.ceil(n / 2), n)); // moitié gauche : colonnes B…leftEnd
    ws.mergeCells(sig.number, 2, sig.number, leftEnd);
    ws.mergeCells(sig.number, leftEnd + 1, sig.number, n + 1);
    const sigStyle = (cell: any, text: string) => {
      cell.value = text;
      cell.font = { name: FONT, size: 10, bold: true, color: { argb: '6B7280' } };
      cell.alignment = { vertical: 'top', horizontal: 'center', wrapText: true };
    };
    sigStyle(ws.getCell(sig.number, 2), 'Établi par (nom, date, signature)');
    sigStyle(ws.getCell(sig.number, leftEnd + 1), 'Visé par la Direction (nom, date, signature)');
    for (let c = 2; c <= n + 1; c++) ws.getCell(sig.number, c).border = { top: hair, bottom: hair, left: c === 2 || c === leftEnd + 1 ? hair : undefined, right: c === leftEnd || c === n + 1 ? hair : undefined };

    finalize(ws, n);
  }

  // ══════════════════════ FEUILLE 2 — DÉTAIL PAR JOUR ══════════════════════
  {
    const baseCols: Col[] = [
      { header: 'Date', width: 14, numFmt: 'dd/mm/yyyy' },
      { header: 'Jour', width: 13 },
      { header: 'Chantier', width: 26 },
      { header: 'Poste 1', width: 11, numFmt: COUNT_FMT },
      { header: 'Poste 2', width: 11, numFmt: COUNT_FMT },
      { header: 'Poste 3', width: 11, numFmt: COUNT_FMT },
      { header: 'Total boulons', width: 14, numFmt: COUNT_FMT },
      { header: 'Grillage (m²)', width: 14, numFmt: AREA_FMT },
    ];
    const { ws, cols, n } = createSheet('DÉTAIL PAR JOUR', 'FEUILLE 2 — DÉTAIL : boulons posés jour par jour et par chantier', baseCols);
    hydroBand(ws, n, `BOULONS POSÉS  ·  ${meta.periodShort}`);

    let headerRowNumber = 0;
    if (report.detail.length === 0) {
      emptyNote(ws, n, 'Aucun boulon posé sur cette période.');
    } else {
      headerRowNumber = headerRow(ws, cols).number;
      const byDate = new Map<string, ReportDetailRow[]>();
      report.detail.forEach(r => { (byDate.get(r.date) || byDate.set(r.date, []).get(r.date)!).push(r); });
      [...byDate.keys()].sort().forEach(date => {
        const rows = byDate.get(date)!;
        const dt = excelDate(date);
        const jour = weekdayFr(date);
        rows.forEach(r => {
          const label = /^\d+$/.test(r.label) ? parseInt(r.label, 10) : r.label;
          dataRow(ws, [dt, jour, label, r.p1, r.p2, r.p3, r.bolts, r.grillage], cols);
        });
        if (rows.length > 1) {
          const t = rows.reduce((a, r) => ({ p1: a.p1 + r.p1, p2: a.p2 + r.p2, p3: a.p3 + r.p3, bolts: a.bolts + r.bolts, grillage: r1(a.grillage + r.grillage) }), { p1: 0, p2: 0, p3: 0, bolts: 0, grillage: 0 });
          totalRow(ws, [dt, jour, 'Total du jour', t.p1, t.p2, t.p3, t.bolts, t.grillage], cols);
        }
      });
      totalRow(ws, ['', '', 'TOTAL DE LA PÉRIODE', totals.p1, totals.p2, totals.p3, totals.bolts, totals.grillage], cols, true);
    }

    notes(ws, n);
    finalize(ws, n, headerRowNumber ? { titleRowToRepeat: headerRowNumber } : {});
  }

  return workbook;
}
