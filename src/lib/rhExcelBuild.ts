/* ──────────────────────────────────────────────────────────────────────────
   Classeur Excel RH mensuel — même charte que le « Cahier de planification » :
   fond blanc 100 %, logo en haut à droite, titre centré, bandeaux de colonnes,
   couleurs légères. Option A : barres de données dans les cellules (dataBar),
   aucune image de graphique. Une feuille « Vue d'ensemble » + une par métier.
   Ne contient aucun calcul métier : il reçoit les lignes déjà prêtes.
   ────────────────────────────────────────────────────────────────────────── */

import type { RhExcelData, RhExcelSheet } from './rhExcelData';

export interface RhExcelLogo { buffer: ArrayBuffer; extension: 'png' | 'jpeg' }

const FONT = 'Calibri';
const NAVY = '1B2A44';
const GOLD_TEXT = '8A6A1F';
const INK = '1F2937';
const WHITE = 'FFFFFF';
const GRID = 'E9ECEF';
const HYDRO_BLUE = '0090D0';
const HYDRO_GREEN = '92D050';

const A_WIDTH = 4.3;
const LOGO_PX = 160.25;
const HEADER_ROWS = 4;
const HEADER_ROW_PT = 30;
const GAP_PT = 1.5;
const pxOf = (w: number) => Math.round(w * 7);

const fill = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } });
const hair = { style: 'thin' as const, color: { argb: GRID } };
const boxHair = { top: hair, bottom: hair, left: hair, right: hair };
const CENTER = (wrap = false) => ({ vertical: 'middle' as const, horizontal: 'center' as const, wrapText: wrap });
const LEFT = (wrap = false) => ({ vertical: 'middle' as const, horizontal: 'left' as const, wrapText: wrap });

const numFmt = (kind: string): string | undefined =>
  kind === 'num1' ? '0.0' : kind === 'num2' ? '0.00' : kind === 'pct' ? '0"%"' : kind === 'num' ? '0' : undefined;

export function buildRhWorkbook(ExcelJS: any, data: RhExcelData, logo: RhExcelLogo | null) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'HYDROMINES';
  wb.company = 'HYDROMINES — SMI Imiter';
  wb.title = `Rapport RH — ${data.periodLabel}`;
  wb.created = new Date();
  const imageId: number | null = logo ? wb.addImage({ buffer: logo.buffer, extension: logo.extension }) : null;

  // ── En-tête commun (logo à droite, titre centré sur la largeur à gauche du logo) ──
  const header = (ws: any, widths: number[], sheetTitle: string, bandColor: string, bandText: string) => {
    const lastCol = widths.length + 1;
    ws.columns = [{ width: A_WIDTH }, ...widths.map(w => ({ width: w }))];
    const pxs = [pxOf(A_WIDTH), ...widths.map(pxOf)];
    const totalPx = pxs.reduce((t, v) => t + v, 0);
    const logoLeftPx = Math.max(0, totalPx - LOGO_PX);
    let acc = 0, idx = 0;
    for (; idx < pxs.length; idx++) { if (logoLeftPx < acc + pxs[idx]) break; acc += pxs[idx]; }
    idx = Math.min(idx, pxs.length - 1);
    const logoColFrac = idx + (logoLeftPx - acc) / pxs[idx];
    const textEndCol = Math.max(3, Math.min(lastCol, idx));
    for (let i = 0; i < HEADER_ROWS; i++) ws.addRow([]).height = HEADER_ROW_PT;
    const mergeText = (rf: number, rt: number, text: string, font: any) => {
      ws.mergeCells(rf, 2, rt, textEndCol);
      const c = ws.getCell(rf, 2); c.value = text; c.font = font; c.alignment = CENTER(true);
    };
    mergeText(1, 2, 'RAPPORT DES RESSOURCES HUMAINES', { name: FONT, size: 20, bold: true, color: { argb: NAVY } });
    mergeText(3, 3, `Période : ${data.periodLabel}${data.hasCert ? '  •  scores certifiés (mesures géométriques + consommation réelle)' : '  •  scores déclarés'}`, { name: FONT, size: 12, bold: true, color: { argb: GOLD_TEXT } });
    mergeText(4, 4, 'HYDROMINES — SMI Imiter', { name: FONT, size: 9, color: { argb: '6B7280' } });
    if (imageId !== null) ws.addImage(imageId, { tl: { col: logoColFrac, row: 0 }, ext: { width: LOGO_PX, height: LOGO_PX } });
    ws.addRow([]).height = GAP_PT;
    // Bandeau de titre de la feuille, centré
    const rs = ws.addRow(['', sheetTitle]); rs.height = 26;
    ws.mergeCells(rs.number, 2, rs.number, lastCol);
    const sc = ws.getCell(rs.number, 2);
    sc.font = { name: FONT, size: 12, bold: true, color: { argb: bandText } };
    sc.alignment = CENTER();
    for (let c = 2; c <= lastCol; c++) { ws.getCell(rs.number, c).fill = fill(bandColor); ws.getCell(rs.number, c).border = { bottom: { style: 'thin', color: { argb: 'E4D9B8' } } }; }
    ws.addRow([]).height = 8;
    return { lastCol };
  };

  const pageSetup = {
    paperSize: 9, orientation: 'landscape' as const, fitToPage: true, fitToWidth: 1, fitToHeight: 0,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 },
    horizontalCentered: true,
  };
  const footerText = { oddFooter: '&L&8HYDROMINES — SMI Imiter&C&8Page &P / &N&R&8&D' };

  const finalize = (ws: any, lastCol: number) => {
    ws.addRow([]).height = 10;
    const f = ws.addRow(['', `Document généré par la plateforme HYDROMINES le ${new Date().toLocaleDateString('fr-FR')} — SMI Imiter.`]);
    ws.mergeCells(f.number, 2, f.number, lastCol);
    const fc = ws.getCell(f.number, 2); fc.font = { name: FONT, size: 8, color: { argb: '9CA3AF' } }; fc.alignment = CENTER();
    const lastRow = ws.rowCount + 30;
    const extend = lastCol + 6;
    for (let c = lastCol + 1; c <= extend; c++) ws.getColumn(c).width = 9;
    for (let r = 1; r <= lastRow; r++) for (let c = 1; c <= extend; c++) {
      const cell = ws.getCell(r, c);
      if (!cell.fill || (cell.fill as any).type !== 'pattern') cell.fill = fill(WHITE);
      if (!cell.alignment || !cell.alignment.horizontal) cell.alignment = CENTER();
    }
  };

  // ══ VUE D'ENSEMBLE ══
  {
    const widths = [20, 20, 20, 20, 20];
    const ws = wb.addWorksheet('Vue d\'ensemble', { views: [{ showGridLines: false, zoomScale: 100 }], properties: { tabColor: { argb: 'D9B45A' } }, pageSetup, headerFooter: footerText });
    const { lastCol } = header(ws, widths, 'SYNTHÈSE DE LA PÉRIODE', 'FFF7DC', GOLD_TEXT);
    // KPIs (tuiles)
    const kr = ws.addRow(['']); kr.height = 46;
    data.kpis.slice(0, 5).forEach((k, i) => {
      const col = 2 + i;
      const c = ws.getCell(kr.number, col);
      c.value = `${k.value}\n${k.label}`;
      c.font = { name: FONT, size: 11, bold: true, color: { argb: NAVY } };
      c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      c.fill = fill('FBF7EC'); c.border = boxHair;
    });
    ws.addRow([]).height = 12;
    // Podiums Top 3 par catégorie
    data.tops.forEach(top => {
      const rb = ws.addRow(['', `TOP 3 · ${top.label}`]); rb.height = 22;
      ws.mergeCells(rb.number, 2, rb.number, lastCol);
      const bc = ws.getCell(rb.number, 2); bc.font = { name: FONT, size: 11, bold: true, color: { argb: GOLD_TEXT } }; bc.alignment = LEFT();
      for (let c = 2; c <= lastCol; c++) ws.getCell(rb.number, c).fill = fill('FDFAF0');
      top.entries.forEach((e, i) => {
        const r = ws.addRow(['', `${i + 1}`, e.name, '', '', e.value]); r.height = 20;
        ws.mergeCells(r.number, 3, r.number, 5);
        ws.getCell(r.number, 2).font = { name: FONT, size: 11, bold: true, color: { argb: i === 0 ? 'B8860B' : '9CA3AF' } };
        ws.getCell(r.number, 2).alignment = CENTER();
        ws.getCell(r.number, 3).font = { name: FONT, size: 11, color: { argb: INK } };
        ws.getCell(r.number, 3).alignment = LEFT();
        ws.getCell(r.number, lastCol).font = { name: FONT, size: 11, bold: true, color: { argb: NAVY } };
        ws.getCell(r.number, lastCol).alignment = { vertical: 'middle', horizontal: 'right' };
        for (let c = 2; c <= lastCol; c++) ws.getCell(r.number, c).border = { bottom: hair };
      });
      ws.addRow([]).height = 8;
    });
    const nav = ws.addRow(['', 'Le détail complet de chaque métier est dans sa feuille (onglets en bas).']); nav.height = 20;
    ws.mergeCells(nav.number, 2, nav.number, lastCol);
    ws.getCell(nav.number, 2).font = { name: FONT, size: 9.5, italic: true, color: { argb: '6B7280' } };
    ws.getCell(nav.number, 2).alignment = CENTER();
    finalize(ws, lastCol);
  }

  // ══ UNE FEUILLE PAR MÉTIER ══
  const buildSheet = (sh: RhExcelSheet) => {
    const nameW = 26, matW = 11;
    const widths = [nameW, matW, ...sh.columns.map(c => c.width)];
    const ws = wb.addWorksheet(sh.title, { views: [{ showGridLines: false, zoomScale: 100 }], properties: { tabColor: { argb: 'E2C675' } }, pageSetup, headerFooter: footerText });
    const { lastCol } = header(ws, widths, sh.title.toUpperCase(), 'F8F2DE', GOLD_TEXT);
    // Ligne d'en-tête des colonnes
    const hr = ws.addRow(['', 'Agent', 'Matricule', ...sh.columns.map(c => c.header)]); hr.height = 30;
    for (let c = 2; c <= lastCol; c++) {
      const cell = hr.getCell(c);
      cell.font = { name: FONT, size: 10, bold: true, color: { argb: GOLD_TEXT } };
      cell.fill = fill('F8F2DE'); cell.border = { top: hair, left: hair, right: hair, bottom: { style: 'thin', color: { argb: 'E4D9B8' } } };
      cell.alignment = CENTER(true);
    }
    const firstDataRow = ws.rowCount + 1;
    sh.rows.forEach((row, ri) => {
      const r = ws.addRow(['', row.name, row.matricule, ...row.cells.map(v => (v === null ? '' : v))]); r.height = 20;
      for (let c = 2; c <= lastCol; c++) {
        const cell = r.getCell(c);
        const colDef = c >= 4 ? sh.columns[c - 4] : null;
        cell.font = { name: FONT, size: 10, color: { argb: INK }, bold: c === 2 };
        cell.fill = fill(ri % 2 === 0 ? WHITE : 'FCFBF7');
        cell.border = boxHair;
        cell.alignment = c === 2 || (colDef && colDef.kind === 'text') ? LEFT(true) : CENTER();
        if (colDef) { const nf = numFmt(colDef.kind); if (nf && typeof cell.value === 'number') cell.numFmt = nf; }
      }
    });
    // Barre de données (option A) sur la colonne principale
    if (sh.rows.length > 0 && sh.barColumn !== undefined) {
      const col = 4 + sh.barColumn; // 1-based : A(1) Agent(2) Mat(3) puis colonnes
      const letter = ws.getColumn(col).letter;
      ws.addConditionalFormatting({
        ref: `${letter}${firstDataRow}:${letter}${firstDataRow + sh.rows.length - 1}`,
        rules: [{ type: 'dataBar', cfvo: [{ type: 'min' }, { type: 'max' }], color: { argb: 'FFD9B45A' }, gradient: false } as any],
      });
    }
    if (sh.note) {
      ws.addRow([]).height = 6;
      const nr = ws.addRow(['', sh.note]); nr.height = 28;
      ws.mergeCells(nr.number, 2, nr.number, lastCol);
      const nc = ws.getCell(nr.number, 2); nc.font = { name: FONT, size: 9, italic: true, color: { argb: '8A6A1F' } }; nc.alignment = LEFT(true);
    }
    finalize(ws, lastCol);
  };
  data.sheets.forEach(buildSheet);

  // bande HydroMines discrète en pied de la vue d'ensemble (rappel de la charte)
  void HYDRO_BLUE; void HYDRO_GREEN;
  return wb;
}
