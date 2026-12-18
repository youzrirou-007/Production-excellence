import React from 'react';
import { ANNEX_TYPES, readAnnexType, sectionLabel, parseSection } from '../lib/operationTypes';
import { countedStoredMeterage, isCreusementDivers } from '../lib/meterageGate';
import { annexDetailText } from '../lib/annexPlanRow';
import { FileSpreadsheet } from 'lucide-react';
import logoImg from '../assets/images/excellence_logo.png';
import { infoDialog } from './ConfirmHost';

// ─────────────────────────────────────────────────────────────────────────────
// Export Excel « Cahier de planification » — document destiné au donneur d'ordre.
// 5 feuilles : Minage · Déblayage · Extraction · Maintenance · Boulonnage.
// Charte : fond blanc 100 % (aucune grille visible hors des tableaux), couleurs TOUJOURS légères,
// 6 lignes d'en-tête vides avec le logo à droite, titre en gras, période de la planification.
// ─────────────────────────────────────────────────────────────────────────────

interface ExcelMinage {
  chantierId: string;
  chiefMatricule?: string;
  chiefName?: string;
  minerMatricule: string;
  minerName?: string;
  assistantMatricule: string;
  assistantName?: string;
  gallerySize: number | null;
  advanceType?: string;
  plannedHoles?: number;
  plannedRounds?: number;
  realRounds?: number;
  barType?: string;
  meterage: number;
  anfo: number;
  tovex: number;
  amorces: number;
  remarks?: string;
  sectorGroup?: string;
}

interface ExcelDeblayage {
  chantierId: string;
  driverMatricule: string;
  driverName?: string;
  engineId: string;
  engineCode: string;
  godets: number;
  volumeEstimated: number;
  hoursWorked: number;
  remarks?: string;
  sectorGroup?: string;
}

interface ExcelExtraction {
  chantierName: string;
  treuilliste: string;
  treuilliste1?: string;
  equipier1: string;
  equipier2: string;
  equipier3: string;
  equipier4: string;
  wagonsTarget: number;
  startTime: string;
  endTime: string;
  remarks?: string;
}

interface ExcelMaintenance {
  roleLabel: string;
  agentMatricule: string;
  agentName?: string;
  engineId: string;
  engineCode: string;
  hoursSpent: number;
  workDescription: string;
}

interface ExcelBoulonnage {
  chantierId: string;
  minerMatricule: string;
  minerName?: string;
  assistantMatricule: string;
  assistantName?: string;
  type: string;
  plannedBolts: number;
  hasGrillage?: boolean;
  grillageQuantity?: number;
  sectorGroup?: string;
}

type PostName = 'Poste 1' | 'Poste 2' | 'Poste 3';

interface ExcelExportButtonProps {
  selectedDate: string;
  minageRowsByPost: Record<PostName, ExcelMinage[]>;
  deblayageRowsByPost: Record<PostName, ExcelDeblayage[]>;
  extractionRowsByPost: Record<PostName, ExcelExtraction[]>;
  maintenanceRowsByPost: Record<PostName, ExcelMaintenance[]>;
  boulonnageRowsByPost?: Record<PostName, ExcelBoulonnage[]>;
  sectorChiefs: Record<PostName, Record<'Imiter 2' | 'Imiter 1' | 'Imiter Est', string>>;
  sectorBoutefeus?: Record<PostName, Record<'Imiter 2' | 'Imiter 1' | 'Imiter Est', string>>;
  chantiers: any[];
  employees: any[];
}

// ── Charte graphique (toutes les teintes sont volontairement LÉGÈRES) ───────────────────────────
const FONT = 'Calibri';
const INK = '1F2937';
const NAVY = '1B2A44';
const GOLD_TEXT = '8A6A1F';
const WHITE = 'FFFFFF';
const GRID = 'E9ECEF';
const HYDRO_BLUE = '0090D0';   // bleu du logo Hydromines
const HYDRO_RED = 'C42B2B';    // rouge du logo Hydromines

interface SheetTheme { tab: string; band: string; bandText: string; head: string; line: string }
const THEMES: Record<'minage' | 'deblayage' | 'extraction' | 'maintenance' | 'boulonnage', SheetTheme> = {
  minage:      { tab: 'F3CFCB', band: 'FDF5F4', bandText: '7D3A34', head: 'FBEDEB', line: 'EDD3D0' },
  deblayage:   { tab: 'C9DEF1', band: 'F4F8FC', bandText: '35597A', head: 'EAF1F9', line: 'D3E2F0' },
  boulonnage:  { tab: 'EFE2B8', band: 'FDFAF0', bandText: '735B1E', head: 'F8F2DE', line: 'EBDFB9' },
  extraction:  { tab: 'C9E4D2', band: 'F5FAF6', bandText: '3A6B4C', head: 'E9F4ED', line: 'D2E6D9' },
  maintenance: { tab: 'DDD2F0', band: 'F8F5FC', bandText: '5B4784', head: 'F0EBF8', line: 'DDD4EE' },
};

// Couleurs légères par secteur (même logique que les pastilles de la page Planning)
const sectorColors = (sec: string): { fill: string; text: string } => {
  const n = (sec || '').toLowerCase().trim();
  if (n.includes('imiter 1')) return { fill: 'F1F8FD', text: '3B6D8F' };
  if (n.includes('imiter 2')) return { fill: 'FDF2F4', text: '9A4558' };
  if (n.includes('est') && n.includes('bure')) return { fill: 'F2F3FC', text: '535AA0' };
  if (n.includes('est')) return { fill: 'F1FAF4', text: '3A7A55' };
  return { fill: 'F6F7F8', text: '5B6470' };
};

const POST_HOURS: Record<PostName, string> = {
  'Poste 1': '07:00 – 14:00',
  'Poste 2': '15:00 – 22:00',
  'Poste 3': '23:00 – 06:00',
};

const POSTS: PostName[] = ['Poste 1', 'Poste 2', 'Poste 3'];
const SECTOR_ORDER = ['Imiter 2', 'Imiter 1', 'Imiter Est'];

interface Col { header: string; width: number; align?: 'left' | 'center' | 'right' }

// Mise en page : colonne A = marge blanche vide (étroite) ; le contenu commence en colonne B.
const A_WIDTH = 4.3;            // ≈ moitié de la largeur par défaut d'Excel (8,43)
const TARGET_TABLE_PX = 1160;   // largeur visée du contenu (B → dernière colonne) : rendu sobre et lisible à 100 % de zoom
const LOGO_PX = 160.25;         // 4,24 cm × 4,24 cm  (≈ 160,25 px à 96 dpi)
const HEADER_ROWS = 4;          // lignes d'en-tête : 4 × 30 pt = 120 pt = 160 px = hauteur exacte du logo
const HEADER_ROW_PT = 30;
const GAP_PT = 1.5;             // 2 px entre le bas du logo et le tableau
const pxOf = (w: number) => Math.round(w * 7);

export const ExcelExportButton: React.FC<ExcelExportButtonProps> = ({
  selectedDate,
  minageRowsByPost,
  deblayageRowsByPost,
  extractionRowsByPost,
  maintenanceRowsByPost,
  boulonnageRowsByPost,
  sectorChiefs,
  sectorBoutefeus,
  chantiers,
  employees
}) => {

  const getChantierName = (id: string) => {
    if (id && id.startsWith('stock_')) return id.replace('stock_', 'STOCK : ');
    if (id === 'goulotte_BURE') return 'Remplissage de la goulotte';
    if (id === 'fosse_BURE') return 'Déblayage de la fosse';
    const ch = chantiers.find(c => c.id === id);
    return ch ? ch.name : id || '—';
  };

  const getEmployeeName = (matricule?: string, fallbackName?: string) => {
    if (!matricule) return fallbackName || '';
    const emp = employees.find(e => e.matricule?.toUpperCase() === String(matricule).toUpperCase());
    return emp ? `${emp.nom} ${emp.prenom}` : (fallbackName || matricule);
  };

  // Chantier numérique (ex. 1143) → nombre, pour un alignement propre dans Excel
  const chantierCell = (id: string, name?: string): string | number => {
    const label = (name || getChantierName(id) || '').trim();
    return /^\d+$/.test(label) ? parseInt(label, 10) : label;
  };

  const periodLabel = (() => {
    try {
      const d = new Date(`${selectedDate}T12:00:00`);
      const s = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      return s.charAt(0).toUpperCase() + s.slice(1);
    } catch {
      return selectedDate;
    }
  })();

  const exportToExcel = async () => {
    try {
      const ctxBoulonnage = boulonnageRowsByPost || ({ 'Poste 1': [], 'Poste 2': [], 'Poste 3': [] } as Record<PostName, ExcelBoulonnage[]>);

      const hasAny = POSTS.some(p =>
        (minageRowsByPost[p] || []).some(r => r.chantierId?.trim() || r.minerMatricule?.trim() || r.assistantMatricule?.trim()) ||
        (deblayageRowsByPost[p] || []).some(r => r.driverMatricule?.trim() || r.chantierId?.trim() || r.engineId?.trim()) ||
        (extractionRowsByPost[p] || []).some(r => r.treuilliste?.trim() || r.treuilliste1?.trim() || r.equipier1?.trim() || r.equipier2?.trim() || r.equipier3?.trim() || r.equipier4?.trim()) ||
        (maintenanceRowsByPost[p] || []).some(r => r.agentMatricule?.trim() || r.engineId?.trim()) ||
        (ctxBoulonnage[p] || []).some(r => r.chantierId?.trim() || r.minerMatricule?.trim() || r.assistantMatricule?.trim())
      );
      if (!hasAny) {
        await infoDialog({ title: 'Planification vide', message: `Le cahier de planification du ${selectedDate} est entièrement vide.\n\nAucune affectation n'a été planifiée : le fichier Excel ne peut pas être généré.` });
        return;
      }

      const ExcelJS = (await import('exceljs')).default;
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'HYDROMINES';
      workbook.company = 'HYDROMINES — SMI Imiter';
      workbook.title = `Cahier de planification — ${selectedDate}`;
      workbook.created = new Date();

      // ── Logo (proportions respectées) ──
      let imageId: number | null = null;
      try {
        const response = await fetch(logoImg);
        if (response.ok) {
          const blob = await response.blob();
          const buf = await blob.arrayBuffer();
          const isJpeg = blob.type.includes('jpeg') || blob.type.includes('jpg');
          imageId = workbook.addImage({ buffer: buf, extension: isJpeg ? 'jpeg' : 'png' });
        }
      } catch (e) {
        console.warn('Logo indisponible pour l\'export Excel :', e);
      }

      const fill = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } });
      const hair = { style: 'thin' as const, color: { argb: GRID } };
      const boxHair = { top: hair, bottom: hair, left: hair, right: hair };

      // ── Création d'une feuille avec en-tête professionnel ──
      const createSheet = (name: string, theme: SheetTheme, sheetTitle: string, baseCols: Col[]) => {
        // Largeurs proportionnelles ajustées pour que le contenu occupe toute la fenêtre Excel
        const n = baseCols.length;
        const sumW = baseCols.reduce((t, c) => t + c.width, 0);
        const targetSumW = Math.max(sumW, (TARGET_TABLE_PX) / 7);
        const cols: Col[] = baseCols.map(c => ({ ...c, width: Math.round((c.width / sumW) * targetSumW * 10) / 10 }));

        const ws = workbook.addWorksheet(name, {
          views: [{ showGridLines: false, zoomScale: 100 }],
          properties: { tabColor: { argb: theme.tab } },
          pageSetup: {
            paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
            margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 },
            horizontalCentered: true,
          },
          headerFooter: { oddFooter: '&L&8HYDROMINES — SMI Imiter&C&8Page &P / &N&R&8&D' },
        });
        // Colonne A : vide, blanche, étroite. Le contenu commence en B.
        ws.columns = [{ width: A_WIDTH }, ...cols.map(c => ({ width: c.width }))];
        const lastCol = n + 1; // index (1-based) de la dernière colonne de contenu

        // ── Géométrie du logo (haut à droite, collé au bord droit du tableau) ──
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
        // Le titre occupe tout l'espace à GAUCHE du logo (colonnes B … colonne précédant celle où commence le logo)
        const textEndCol = Math.max(3, Math.min(lastCol, logoColIdx)); // logoColIdx (0-based) == dernière colonne 1-based entièrement à gauche

        // ── En-tête : lignes adaptées à la hauteur du logo ──
        for (let i = 0; i < HEADER_ROWS; i++) ws.addRow([]).height = HEADER_ROW_PT;
        const mergeText = (rowFrom: number, rowTo: number, text: string, font: any) => {
          ws.mergeCells(rowFrom, 2, rowTo, textEndCol);
          const c = ws.getCell(rowFrom, 2);
          c.value = text;
          c.font = font;
          c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        };
        mergeText(1, 2, 'CAHIER DE PLANIFICATION JOURNALIÈRE DES TRAVAUX', { name: FONT, size: 20, bold: true, color: { argb: NAVY } });
        mergeText(3, 3, `Période de planification : ${periodLabel}`, { name: FONT, size: 12, bold: true, color: { argb: GOLD_TEXT } });
        mergeText(4, 4, `Poste 1 : ${POST_HOURS['Poste 1']}   •   Poste 2 : ${POST_HOURS['Poste 2']}   •   Poste 3 : ${POST_HOURS['Poste 3']}   •   HYDROMINES — SMI Imiter`, { name: FONT, size: 9, color: { argb: '6B7280' } });

        if (imageId !== null) {
          ws.addImage(imageId, { tl: { col: logoColFrac, row: 0 }, ext: { width: LOGO_PX, height: LOGO_PX } });
        }

        // 2 px sous le logo : le tableau commence aussitôt
        ws.addRow([]).height = GAP_PT;

        // Bandeau de titre de la feuille (couleur légère)
        const rSheet = ws.addRow(['', sheetTitle]);
        rSheet.height = 26;
        ws.mergeCells(rSheet.number, 2, rSheet.number, lastCol);
        const sc = ws.getCell(rSheet.number, 2);
        sc.font = { name: FONT, size: 12, bold: true, color: { argb: theme.bandText } };
        sc.alignment = { vertical: 'middle', horizontal: 'center' };
        for (let c = 2; c <= lastCol; c++) {
          ws.getCell(rSheet.number, c).fill = fill(theme.band);
          ws.getCell(rSheet.number, c).border = { bottom: { style: 'thin', color: { argb: theme.line } } };
        }

        ws.addRow([]).height = 10;
        return ws;
      };

      const CENTER = (wrap = false) => ({ vertical: 'middle' as const, horizontal: 'center' as const, wrapText: wrap });

      const postBand = (ws: any, n: number, post: PostName, label: string, hydro = true, redEnd = true) => {
        if (hydro) {
          // Variante « charte Hydromines » (Sheet 1) : B bleu · C→J vert #92D050 fusionnés · K rouge
          const rh = ws.addRow(['', '', `${post.toUpperCase()}  ·  ${POST_HOURS[post]}  ·  ${label}`]);
          rh.height = 24;
          const gEnd = redEnd ? n : n + 1;
          ws.mergeCells(rh.number, 3, rh.number, gEnd);
          ws.getCell(rh.number, 2).fill = fill(HYDRO_BLUE);
          if (redEnd) ws.getCell(rh.number, n + 1).fill = fill(HYDRO_RED);
          for (let c = 3; c <= gEnd; c++) ws.getCell(rh.number, c).fill = fill('92D050');
          const hc = ws.getCell(rh.number, 3);
          hc.font = { name: 'Century', size: 11, bold: true, color: { argb: 'FFFFFF' } };
          hc.alignment = CENTER();
          return;
        }
        const r = ws.addRow(['', `${post.toUpperCase()}  ·  ${POST_HOURS[post]}  ·  ${label}`]);
        r.height = 24;
        ws.mergeCells(r.number, 2, r.number, n + 1);
        for (let c = 2; c <= n + 1; c++) {
          const cell = ws.getCell(r.number, c);
          cell.fill = fill('FBF9F3');
          cell.border = { top: { style: 'thin', color: { argb: 'EFE8D2' } }, bottom: { style: 'thin', color: { argb: 'EFE8D2' } } };
        }
        const cell = ws.getCell(r.number, 2);
        cell.font = { name: FONT, size: 11, bold: true, color: { argb: '85692A' } };
        cell.alignment = CENTER();
      };

      // Ligne 6 : fond #F2F2F2 de B à la dernière colonne, titre Century fusionné de startCol à n (= dernière colonne − 1)
      const hydroTitle = (ws: any, n: number, startCol: number) => {
        const titleRow = ws.rowCount - 1;
        ws.unMergeCells(titleRow, 2, titleRow, n + 1);
        const tv = ws.getCell(titleRow, 2).value;
        ws.getCell(titleRow, 2).value = null;
        ws.mergeCells(titleRow, startCol, titleRow, n);
        const tc = ws.getCell(titleRow, startCol);
        tc.value = tv;
        tc.font = { name: 'Century', size: 12, bold: true, color: { argb: '404040' } };
        tc.alignment = { vertical: 'middle', horizontal: 'center' };
        for (let c = 2; c <= n + 1; c++) {
          ws.getCell(titleRow, c).fill = fill('F2F2F2');
          ws.getCell(titleRow, c).border = {};
        }
      };

      const sectorBand = (ws: any, n: number, sec: string, extra: string) => {
        const col = sectorColors(sec);
        const r = ws.addRow(['', `${sec.toUpperCase()}${extra ? '   —   ' + extra : ''}`]);
        r.height = 21;
        ws.mergeCells(r.number, 2, r.number, n + 1);
        for (let c = 2; c <= n + 1; c++) ws.getCell(r.number, c).fill = fill(col.fill);
        const cell = ws.getCell(r.number, 2);
        cell.font = { name: FONT, size: 10, bold: true, color: { argb: col.text } };
        cell.alignment = CENTER();
      };

      const headerRow = (ws: any, cols: Col[], theme: SheetTheme) => {
        const r = ws.addRow(['', ...cols.map(c => c.header)]);
        r.height = 26;
        for (let ci = 2; ci <= cols.length + 1; ci++) {
          const c = r.getCell(ci);
          c.font = { name: FONT, size: 10, bold: true, color: { argb: theme.bandText } };
          c.fill = fill(theme.head);
          c.border = { top: hair, left: hair, right: hair, bottom: { style: 'thin', color: { argb: theme.line } } };
          c.alignment = CENTER(true);
        }
      };

      const dataRow = (ws: any, values: (string | number)[], cols: Col[]) => {
        const r = ws.addRow(['', ...values]);
        r.height = 21;
        for (let ci = 2; ci <= cols.length + 1; ci++) {
          const c = r.getCell(ci);
          c.font = { name: FONT, size: 10, color: { argb: INK } };
          c.fill = fill(WHITE);
          c.border = boxHair;
          c.alignment = CENTER(true);
        }
        return r;
      };

      const totalRow = (ws: any, values: (string | number)[], cols: Col[], theme: SheetTheme) => {
        const r = ws.addRow(['', ...values]);
        r.height = 21;
        for (let ci = 2; ci <= cols.length + 1; ci++) {
          const c = r.getCell(ci);
          c.font = { name: FONT, size: 10, bold: true, color: { argb: theme.bandText } };
          c.fill = fill('FCFCFC');
          c.border = { top: { style: 'thin', color: { argb: theme.line } }, bottom: hair, left: hair, right: hair };
          c.alignment = CENTER();
        }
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

      // Regroupe des lignes par secteur dans l'ordre métier
      const bySector = <T extends { sectorGroup?: string }>(rows: T[]) => {
        const map: Record<string, T[]> = {};
        rows.forEach(r => { const s = r.sectorGroup || 'Autres chantiers'; (map[s] = map[s] || []).push(r); });
        const order = SECTOR_ORDER.filter(s => map[s]?.length);
        Object.keys(map).forEach(s => { if (!order.includes(s)) order.push(s); });
        return order.map(s => ({ sec: s, rows: map[s] }));
      };

      const finalize = (ws: any, n: number) => {
        ws.addRow([]).height = 12;
        const f = ws.addRow(['', `Document généré par la plateforme HYDROMINES le ${new Date().toLocaleDateString('fr-FR')} — SMI Imiter. Planification prévisionnelle sujette aux ajustements opérationnels.`]);
        ws.mergeCells(f.number, 2, f.number, n + 1);
        const fc = ws.getCell(f.number, 2);
        fc.font = { name: FONT, size: 8, color: { argb: '9CA3AF' } };
        fc.alignment = CENTER();
        // Fond BLANC 100 % + double centrage (horizontal ET vertical) sur toute la zone, colonne A comprise.
        const lastRow = ws.rowCount + 40;
        const lastCol = n + 1 + 8;
        for (let c = n + 2; c <= lastCol; c++) ws.getColumn(c).width = 9;
        for (let r = 1; r <= lastRow; r++) {
          for (let c = 1; c <= lastCol; c++) {
            const cell = ws.getCell(r, c);
            if (!cell.fill || (cell.fill as any).type !== 'pattern') cell.fill = fill(WHITE);
            if (!cell.alignment || !cell.alignment.horizontal) cell.alignment = { ...(cell.alignment || {}), horizontal: 'center', vertical: 'middle' };
          }
        }
      };

      const num = (v: any) => (Number.isFinite(Number(v)) ? Number(v) : 0);

      // ══════════════════════ 1. MINAGE ══════════════════════
      {
        const cols: Col[] = [
          { header: 'Chantier', width: 14 },
          { header: "Type d'avancement", width: 20 },
          { header: 'Mineur', width: 26, align: 'left' },
          { header: 'Aide-Mineur', width: 26, align: 'left' },
          { header: 'Section', width: 10 },
          { header: 'Barre', width: 9 },
          { header: 'Volées prévues', width: 10 },
          { header: 'Métrage prévu (m)', width: 12 },
          { header: 'ANFO (kg)', width: 11 },
          { header: 'TOVEX (kg)', width: 11 },
          { header: 'Amorces (u)', width: 11 },
        ];
        const ws = createSheet('MINAGE', THEMES.minage, 'SHEET 1 — MINAGE : alignement forage et tirs', cols);
        const n = cols.length;
        hydroTitle(ws, n, 3);
        POSTS.forEach(post => {
          const rows = (minageRowsByPost[post] || []).filter(r => r.chantierId?.trim() || r.minerMatricule?.trim() || r.assistantMatricule?.trim());
          postBand(ws, n, post, 'Minage');
          if (rows.length === 0) { emptyNote(ws, n, 'Aucun chantier de minage planifié pour ce poste.'); ws.addRow([]).height = 8; return; }
          bySector<ExcelMinage>(rows).forEach(({ sec, rows: secRows }) => {
            const chief = getEmployeeName(sectorChiefs?.[post]?.[sec as 'Imiter 2'] || secRows.find(r => r.chiefMatricule)?.chiefMatricule, secRows.find(r => r.chiefName)?.chiefName);
            const bf = getEmployeeName(sectorBoutefeus?.[post]?.[sec as 'Imiter 2']);
            const parts = [
              chief ? `${post === 'Poste 1' ? 'Responsable de secteur' : 'Chef de poste'} : ${chief}` : '',
              bf ? `Boutefeu : ${bf}` : ''
            ].filter(Boolean).join('   •   ');
            sectorBand(ws, n, sec, parts);
            headerRow(ws, cols, THEMES.minage);
            let tM = 0, tA = 0, tT = 0, tAm = 0, tV = 0;
            secRows.forEach(r => {
              const rounds = num(r.plannedRounds ?? r.realRounds);
              // Porte du métrage : un creusement divers est payé au devis (jamais de mètres)
              tM += countedStoredMeterage(r); tA += num(r.anfo); tT += num(r.tovex); tAm += num(r.amorces); tV += rounds;
              dataRow(ws, [
                chantierCell(r.chantierId),
                r.advanceType || '—',
                getEmployeeName(r.minerMatricule, r.minerName),
                getEmployeeName(r.assistantMatricule, r.assistantName),
                sectionLabel(parseSection(r.gallerySize)),
                r.barType ? `${String(r.barType).replace('m', '').replace('.', ',')} m` : '—',
                rounds,
                isCreusementDivers(r) ? 'Au devis' : Number(countedStoredMeterage(r).toFixed(1)),
                Number(num(r.anfo).toFixed(1)),
                Number(num(r.tovex).toFixed(1)),
                num(r.amorces),
              ], cols);
            });
            totalRow(ws, ['Total secteur', '', '', '', '', '', tV, Number(tM.toFixed(1)), Number(tA.toFixed(1)), Number(tT.toFixed(1)), tAm], cols, THEMES.minage);
            ws.addRow([]).height = 8;
          });
        });
        finalize(ws, n);
      }

      // ══════════════════════ 2. DÉBLAYAGE ══════════════════════
      {
        const cols: Col[] = [
          { header: 'Chantier', width: 14 },
          { header: 'Conducteur', width: 28, align: 'left' },
          { header: 'Engin', width: 16 },
          { header: 'Godets prévus', width: 12 },
          { header: 'Volume estimé (m³)', width: 14 },
          { header: 'Durée (h)', width: 10 },
          { header: 'Remarques', width: 36, align: 'left' },
        ];
        const ws = createSheet('DÉBLAYAGE', THEMES.deblayage, 'SHEET 2 — DÉBLAYAGE : chargement et évacuation', cols);
        hydroTitle(ws, cols.length, 4);
        const n = cols.length;
        POSTS.forEach(post => {
          const rows = (deblayageRowsByPost[post] || []).filter(r => r.chantierId?.trim() || r.driverMatricule?.trim() || r.engineId?.trim());
          postBand(ws, n, post, 'Déblayage', true, false);
          if (rows.length === 0) { emptyNote(ws, n, 'Aucun déblayage planifié pour ce poste.'); ws.addRow([]).height = 8; return; }
          bySector<ExcelDeblayage>(rows).forEach(({ sec, rows: secRows }) => {
            const chief = getEmployeeName(sectorChiefs?.[post]?.[sec as 'Imiter 2']);
            sectorBand(ws, n, sec, chief ? `${post === 'Poste 1' ? 'Responsable de secteur' : 'Chef de poste'} : ${chief}` : '');
            headerRow(ws, cols, THEMES.deblayage);
            let tG = 0, tV = 0;
            secRows.forEach(r => {
              tG += num(r.godets); tV += num(r.volumeEstimated);
              dataRow(ws, [
                chantierCell(r.chantierId),
                getEmployeeName(r.driverMatricule, r.driverName),
                r.engineCode || r.engineId || '—',
                num(r.godets),
                Number(num(r.volumeEstimated).toFixed(1)),
                num(r.hoursWorked),
                r.remarks || '',
              ], cols);
            });
            totalRow(ws, ['Total secteur', '', '', tG, Number(tV.toFixed(1)), '', ''], cols, THEMES.deblayage);
            ws.addRow([]).height = 8;
          });
        });
        finalize(ws, n);
      }

      // ══════════════════════ 3. BOULONNAGE ══════════════════════
      {
        const cols: Col[] = [
          { header: 'Chantier', width: 14 },
          { header: 'Mineur', width: 28, align: 'left' },
          { header: 'Aide-Mineur', width: 28, align: 'left' },
          { header: 'Type de travail', width: 26 },
          { header: 'Boulons prévus', width: 13 },
          { header: 'Grillage (m²)', width: 12 },
          { header: 'Détail', width: 40, align: 'left' },
        ];
        const ws = createSheet('TRAVAUX ANNEXES', THEMES.boulonnage, 'SHEET 3 — TRAVAUX ANNEXES', cols);
        hydroTitle(ws, cols.length, 3);
        const n = cols.length;
        POSTS.forEach(post => {
          const rows = (ctxBoulonnage[post] || []).filter(r => r.chantierId?.trim() || r.minerMatricule?.trim() || r.assistantMatricule?.trim());
          postBand(ws, n, post, 'Travaux annexes');
          if (rows.length === 0) { emptyNote(ws, n, 'Aucun travail annexe planifié pour ce poste.'); ws.addRow([]).height = 8; return; }
          bySector<ExcelBoulonnage>(rows).forEach(({ sec, rows: secRows }) => {
            sectorBand(ws, n, sec, '');
            headerRow(ws, cols, THEMES.boulonnage);
            let tB = 0, tG = 0;
            secRows.forEach(r => {
              // Boulons et grillage : seulement Boulonnage et Soutènement (les autres types n'en ont pas)
              const type = readAnnexType(r, [...ANNEX_TYPES, String(r.type || '')]);
              const withBolts = type === 'Boulonnage' || type === 'Soutènement';
              // Soutènement ; une ancienne ligne de boulonnage du fichier SMI garde son grillage (données sources inchangées)
              const grill = type === 'Soutènement' || (type === 'Boulonnage' && num(r.grillageQuantity) > 0) ? num(r.grillageQuantity) : 0;
              if (withBolts) tB += num(r.plannedBolts);
              tG += grill;
              dataRow(ws, [
                chantierCell(r.chantierId),
                getEmployeeName(r.minerMatricule, r.minerName),
                getEmployeeName(r.assistantMatricule, r.assistantName),
                type,
                withBolts ? num(r.plannedBolts) : '—',
                type === 'Soutènement' || grill > 0 ? Math.round(grill * 10) / 10 : '—',
                withBolts ? '' : annexDetailText(r),
              ], cols);
            });
            totalRow(ws, ['Total secteur', '', '', '', tB, Math.round(tG * 10) / 10, ''], cols, THEMES.boulonnage);
            ws.addRow([]).height = 8;
          });
        });
        finalize(ws, n);
      }

      // ══════════════════════ 4. EXTRACTION ══════════════════════
      {
        const cols: Col[] = [
          { header: 'Installation', width: 28, align: 'left' },
          { header: 'Treuilliste', width: 24, align: 'left' },
          { header: 'Équipier 1', width: 22, align: 'left' },
          { header: 'Équipier 2', width: 22, align: 'left' },
          { header: 'Équipier 3', width: 22, align: 'left' },
          { header: 'Équipier 4', width: 22, align: 'left' },
          { header: 'Cible wagons', width: 12 },
          { header: 'Horaire', width: 14 },
        ];
        const ws = createSheet('EXTRACTION', THEMES.extraction, 'SHEET 4 — EXTRACTION : objectifs wagons (bure et treuil)', cols);
        hydroTitle(ws, cols.length, 3);
        const n = cols.length;
        let grandTarget = 0;
        POSTS.forEach(post => {
          const rows = (extractionRowsByPost[post] || []).filter(r => r.treuilliste?.trim() || r.treuilliste1?.trim() || r.equipier1?.trim() || r.equipier2?.trim() || r.equipier3?.trim() || r.equipier4?.trim());
          postBand(ws, n, post, 'Extraction');
          if (rows.length === 0) { emptyNote(ws, n, 'Aucune extraction planifiée pour ce poste.'); ws.addRow([]).height = 8; return; }
          headerRow(ws, cols, THEMES.extraction);
          let tW = 0;
          rows.forEach(r => {
            tW += num(r.wagonsTarget);
            dataRow(ws, [
              r.chantierName || 'Extraction Bure N340 Imiter Est',
              getEmployeeName(r.treuilliste || r.treuilliste1),
              getEmployeeName(r.equipier1),
              getEmployeeName(r.equipier2),
              getEmployeeName(r.equipier3),
              getEmployeeName(r.equipier4),
              num(r.wagonsTarget),
              r.startTime && r.endTime ? `${r.startTime} – ${r.endTime}` : '',
            ], cols);
          });
          grandTarget += tW;
          totalRow(ws, ['Total poste', '', '', '', '', '', tW, ''], cols, THEMES.extraction);
          ws.addRow([]).height = 8;
        });
        totalRow(ws, ['Total journée (3 postes)', '', '', '', '', '', grandTarget, ''], cols, THEMES.extraction);
        finalize(ws, n);
      }

      // ══════════════════════ 5. MAINTENANCE ══════════════════════
      {
        const cols: Col[] = [
          { header: 'Rôle', width: 20 },
          { header: 'Agent', width: 28, align: 'left' },
          { header: 'Matricule', width: 12 },
          { header: 'Engin', width: 16 },
          { header: 'Durée (h)', width: 10 },
          { header: 'Intervention / Directives', width: 44, align: 'left' },
        ];
        const ws = createSheet('MAINTENANCE', THEMES.maintenance, 'SHEET 5 — MAINTENANCE : brigade programmée', cols);
        hydroTitle(ws, cols.length, 3);
        const n = cols.length;
        POSTS.forEach(post => {
          const rows = (maintenanceRowsByPost[post] || []).filter(r => r.agentMatricule?.trim() || r.engineId?.trim());
          postBand(ws, n, post, 'Maintenance', true, false);
          if (rows.length === 0) { emptyNote(ws, n, 'Aucune intervention de maintenance planifiée pour ce poste.'); ws.addRow([]).height = 8; return; }
          headerRow(ws, cols, THEMES.maintenance);
          let tH = 0;
          rows.forEach(r => {
            tH += num(r.hoursSpent);
            dataRow(ws, [
              r.roleLabel || '—',
              getEmployeeName(r.agentMatricule, r.agentName),
              r.agentMatricule || '',
              r.engineCode || r.engineId || '—',
              num(r.hoursSpent),
              r.workDescription || '',
            ], cols);
          });
          totalRow(ws, ['Total poste', '', '', '', Number(tH.toFixed(1)), ''], cols, THEMES.maintenance);
          ws.addRow([]).height = 8;
        });
        finalize(ws, n);
      }

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      // « Hydromines - planification 06 11 2026 » : des espaces (pas de _ ni de - dans la date ; le « / » est interdit dans un nom de fichier)
      const [fy, fm, fd] = selectedDate.split('-');
      link.download = `Hydromines - planification ${fd} ${fm} ${fy}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

    } catch (e) {
      console.error('Échec de l\'export Excel :', e);
      await infoDialog({ title: 'Export impossible', tone: 'danger', message: 'Une erreur est survenue lors de la génération du fichier Excel.' });
    }
  };

  return (
    <button
      onClick={exportToExcel}
      className="bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold px-3.5 py-1.5 rounded-lg text-[9px] uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-sm active:translate-y-px cursor-pointer border border-emerald-500/30"
      title="Télécharger le cahier de planification (Excel, 5 feuilles) pour le donneur d'ordre"
    >
      <FileSpreadsheet className="w-3.5 h-3.5 text-white" />
      <span>Exporter Planning</span>
    </button>
  );
};
