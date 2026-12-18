import {
  PostBlock, DayTotals, SectorBlock, SECTOR_OTHER,
  rowReel, rowPlan, isFailedRound, explosiveOf, wagonsActualOf, wagonsTargetOfRow,
  totalsOfMinage, totalsOfDeblayage, totalsOfExtraction, totalsOfMaintenance, bySectorKey,
} from './consolidatedReport';
import { plannedMeterageOf, type AdvanceSettings } from './plannedMeterage';
import { plannedMetersOfRegisterRow } from './plannedReassignment';
import { countedRealMeters, isCreusementDivers } from './meterageGate';
import { classifyYieldOrNull, barLabelOf, YIELD_LABELS } from './yieldClassification';
import { advanceTypeOfRow, barOfRow, sectionOfRow, sectionLabel } from './operationTypes';
import { rateOf } from './sectorAggregates';
import { toFixedFr, fmtNum } from './formatNumber';
import { getReportSiteName } from './reportBranding';

/**
 * PDF du rapport consolidé journalier — A4 paysage, mêmes chiffres que l'écran (modèle `consolidatedReport`).
 * Aucun séparateur de milliers « insécable » : la police Helvetica du PDF ne sait pas l'afficher.
 */
export interface ConsolidatedPdfSummary {
  totalMeteragePlanned: number;
  totalMeterageRealised: number;
  totalDeblayagePlanned: number;
  totalDeblayageRealised: number;
  totalWagonsPlanned: number;
  totalWagonsRealised: number;
}

export interface ConsolidatedPdfInput {
  date: string; // YYYY-MM-DD
  blocks: PostBlock[];
  totals: DayTotals;
  summary: ConsolidatedPdfSummary;
  advances?: AdvanceSettings | null;
  fallbackWagonsTarget: number;
  chantierName: (id: string) => string;
  personnelName: (matricule: string) => string;
  editedBy?: string;
  now: Date;
}

type RGB = [number, number, number];
interface Col { label: string; w: number; align?: 'left' | 'right' | 'center' }
interface CellObj { text: string; bold?: boolean; color?: RGB }
interface RowObj { cells: (string | CellObj)[]; fill?: RGB; bold?: boolean }

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

export const frenchLongDate = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return `${DAYS[d.getUTCDay()]} ${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
};

const frenchShortDate = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
};

/** Nombre pour le PDF : virgule française, sans espace insécable. */
const pn = (v: unknown, max = 1): string => fmtNum(v, max).replace(/[  ]/g, ' ');
const f1 = (v: unknown): string => toFixedFr(v, 1);
const pct = (r: number | null): string => (r === null ? '—' : `${toFixedFr(r, 1)} %`);

const RED: RGB = [153, 27, 27];
const GREEN: RGB = [21, 128, 61];
const AMBER: RGB = [180, 83, 9];
const GREY: RGB = [100, 100, 100];
const INK: RGB = [20, 20, 20];

const toneColor = (rate: number | null): RGB => (rate === null ? GREY : rate >= 100 ? GREEN : rate >= 80 ? AMBER : RED);

export async function buildConsolidatedPdf(input: ConsolidatedPdfInput): Promise<any> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF('l', 'mm', 'a4');
  const W = 297;
  const H = 210;
  const M = 12;
  const contentW = W - M * 2;
  const LINE = 3.5;
  const BOTTOM = H - 16;
  let y = 16;

  const setText = (c: RGB) => pdf.setTextColor(c[0], c[1], c[2]);
  const setFill = (c: RGB) => pdf.setFillColor(c[0], c[1], c[2]);

  const ensure = (h: number, redraw?: () => void) => {
    if (y + h > BOTTOM) {
      pdf.addPage();
      y = 14;
      if (redraw) redraw();
    }
  };

  // ── En-tête ──
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(20);
  pdf.setTextColor(2, 132, 199);
  pdf.text(getReportSiteName(), M, y);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  setText(GREY);
  pdf.text("Chantiers de la mine d'argent d'Imiter (SMI)", M, y + 5);
  pdf.setDrawColor(RED[0], RED[1], RED[2]);
  pdf.setLineWidth(0.8);
  pdf.line(M, y + 8, W - M, y + 8);

  y += 17;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  setText(INK);
  pdf.text('Rapport consolidé journalier', M, y);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  setText([80, 80, 80]);
  pdf.text(`Journée du ${frenchLongDate(input.date)}  ·  Registre scellé`, M, y + 5.5);

  // ── Bandeau chiffres clés ──
  const { totals, summary } = input;
  y += 11;
  setFill([248, 250, 252]);
  pdf.rect(M, y, contentW, 19, 'F');
  const rateMet = rateOf(summary.totalMeterageRealised, summary.totalMeteragePlanned);
  const rateWag = rateOf(summary.totalWagonsRealised, summary.totalWagonsPlanned);
  const kpis: { label: string; value: string; sub: string; color?: RGB }[] = [
    {
      label: 'MÉTRAGE RÉALISÉ', value: `${f1(summary.totalMeterageRealised)} m`,
      sub: summary.totalMeteragePlanned > 0 ? `Prévu ${f1(summary.totalMeteragePlanned)} m (${pct(rateMet)})` : 'Aucun prévu enregistré',
      color: toneColor(rateMet),
    },
    {
      label: 'VOLÉES', value: pn(totals.minage.rounds, 0),
      sub: totals.minage.failedRounds > 0 ? `dont ${totals.minage.failedRounds} ratée${totals.minage.failedRounds > 1 ? 's' : ''}` : 'aucune volée ratée',
      color: totals.minage.failedRounds > 0 ? RED : INK,
    },
    {
      label: 'EXPLOSIFS', value: `ANFO ${pn(totals.minage.anfo, 1)} kg`,
      sub: `Tovex ${pn(totals.minage.tovex, 2)} kg · Amorces ${pn(totals.minage.amorces, 0)}`,
    },
    {
      label: 'VOLUME DÉBLAYÉ', value: `${f1(summary.totalDeblayageRealised)} m³`,
      sub: `${pn(totals.deblayage.godets, 0)} godets${summary.totalDeblayagePlanned > 0 ? ` · prévu ${f1(summary.totalDeblayagePlanned)} m³` : ''}`,
    },
    {
      label: 'WAGONS', value: pn(summary.totalWagonsRealised, 0),
      sub: summary.totalWagonsPlanned > 0 ? `Objectif ${pn(summary.totalWagonsPlanned, 0)} (${pct(rateWag)})` : 'Aucun objectif enregistré',
      color: toneColor(rateWag),
    },
    {
      label: 'BRIGADE TECHNIQUE', value: `${f1(totals.maintenance.hours)} h`,
      sub: `${totals.maintenance.count} intervention${totals.maintenance.count > 1 ? 's' : ''}`,
    },
  ];
  const blockW = contentW / kpis.length;
  kpis.forEach((k, i) => {
    const bx = M + 4 + i * blockW;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    setText(GREY);
    pdf.text(k.label, bx, y + 5.5);
    pdf.setFontSize(11);
    setText(k.color || INK);
    pdf.text(k.value, bx, y + 11);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    setText(GREY);
    pdf.text(pdf.splitTextToSize(k.sub, blockW - 6).slice(0, 2), bx, y + 15);
  });
  y += 25;

  // ── Outils de mise en page ──
  const sectionBand = (title: string, color: RGB) => {
    ensure(18);
    setFill(color);
    pdf.rect(M, y, contentW, 7.5, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(255, 255, 255);
    pdf.text(title, M + 3, y + 5.2);
    y += 10;
  };

  const postLine = (label: string, chief: string) => {
    ensure(16);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    setText([138, 102, 13]);
    pdf.text(label, M, y + 4);
    if (chief) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      setText(GREY);
      pdf.text(`Chef de poste : ${chief}`, W - M, y + 4, { align: 'right' });
    }
    pdf.setDrawColor(230, 220, 190);
    pdf.setLineWidth(0.3);
    pdf.line(M, y + 6, W - M, y + 6);
    y += 8.5;
  };

  const sectorLine = (sector: string, extra: string) => {
    ensure(14);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    setText(sector === SECTOR_OTHER ? GREY : [30, 41, 59]);
    pdf.text(`Secteur : ${sector}`, M + 1, y + 3.6);
    if (extra) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      setText(GREY);
      pdf.text(pdf.splitTextToSize(extra, contentW - 60).slice(0, 1), W - M, y + 3.6, { align: 'right' });
    }
    y += 5.5;
  };

  const note = (text: string) => {
    ensure(8);
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(8);
    setText(GREY);
    pdf.text(text, M + 1, y + 3.5);
    y += 7;
  };

  const cellText = (c: string | CellObj): string => (typeof c === 'string' ? c : c.text);

  const drawTable = (cols: Col[], rows: RowObj[], headFill: RGB) => {
    const total = cols.reduce((s, c) => s + c.w, 0);
    const scale = contentW / total;
    const widths = cols.map(c => c.w * scale);
    const xs: number[] = [];
    let acc = M;
    widths.forEach(w => { xs.push(acc); acc += w; });

    const head = () => {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      const labels: string[][] = cols.map((c, i) => (pdf.splitTextToSize(c.label, widths[i] - 3) as string[]).slice(0, 2));
      const headH = Math.max(...labels.map(l => l.length)) > 1 ? 10 : 7;
      setFill(headFill);
      pdf.rect(M, y, contentW, headH, 'F');
      pdf.setTextColor(255, 255, 255);
      cols.forEach((c, i) => {
        const t = labels[i];
        if (c.align === 'right') pdf.text(t, xs[i] + widths[i] - 1.5, y + 4.4, { align: 'right' });
        else if (c.align === 'center') pdf.text(t, xs[i] + widths[i] / 2, y + 4.4, { align: 'center' });
        else pdf.text(t, xs[i] + 1.5, y + 4.4);
      });
      y += headH;
    };

    ensure(10 + 9, undefined);
    head();

    const measure = (row: RowObj) => {
      pdf.setFont('helvetica', row.bold ? 'bold' : 'normal');
      pdf.setFontSize(7.5);
      const wrapped: string[][] = row.cells.map((c, i) => pdf.splitTextToSize(cellText(c) || '', widths[i] - 3));
      const nLines = Math.max(1, ...wrapped.map(l => l.length));
      return { wrapped, rowH: nLines * LINE + 2.6 };
    };

    rows.forEach((row, ri) => {
      const { wrapped, rowH } = measure(row);
      // La ligne de total ne reste jamais seule en haut d'une page : on la garde avec la ligne qui la précède.
      const next = rows[ri + 1];
      const keepWithNext = next && next.bold ? measure(next).rowH : 0;
      ensure(rowH + keepWithNext, head);
      pdf.setFont('helvetica', row.bold ? 'bold' : 'normal');
      pdf.setFontSize(7.5);
      if (row.fill) { setFill(row.fill); pdf.rect(M, y, contentW, rowH, 'F'); }
      pdf.setDrawColor(225, 225, 225);
      pdf.setLineWidth(0.15);
      pdf.line(M, y + rowH, W - M, y + rowH);
      row.cells.forEach((c, i) => {
        const obj = typeof c === 'string' ? ({ text: c } as CellObj) : c;
        pdf.setFont('helvetica', obj.bold || row.bold ? 'bold' : 'normal');
        setText(obj.color || INK);
        const ty = y + 4;
        const align = cols[i].align;
        if (align === 'right') pdf.text(wrapped[i], xs[i] + widths[i] - 1.5, ty, { align: 'right', lineHeightFactor: 1.15 });
        else if (align === 'center') pdf.text(wrapped[i], xs[i] + widths[i] / 2, ty, { align: 'center', lineHeightFactor: 1.15 });
        else pdf.text(wrapped[i], xs[i] + 1.5, ty, { lineHeightFactor: 1.15 });
      });
      y += rowH;
    });
    y += 3;
  };

  const SUBTOTAL_FILL: RGB = [241, 245, 249];
  const FAIL_FILL: RGB = [254, 242, 242];

  const sectorExtra = (post: PostBlock, sector: string): string => {
    const chef = bySectorKey<any>(post.sectorChefs, sector);
    const parts: string[] = [];
    if (chef && (chef.chiefName || chef.secondChiefName)) {
      parts.push(`Chef de secteur : ${chef.chiefName || 'N/A'}${chef.secondChiefName ? ` · Adjoint : ${chef.secondChiefName}` : ''}`);
    }
    return parts.join('   |   ');
  };

  const personWithMat = (mat: string): string => {
    if (!mat) return '';
    const n = input.personnelName(mat);
    return n && n !== mat ? n : mat;
  };

  const hasRows = (pick: (s: SectorBlock) => any[]) => input.blocks.some(b => b.sectors.some(s => pick(s).length > 0));

  // ══ 1. Forage & minage ══
  sectionBand('1. FORAGE & MINAGE', [180, 83, 9]);
  if (!hasRows(s => s.minage)) note('Aucune ligne de minage enregistrée sur cette journée.');
  input.blocks.forEach(post => {
    const secs = post.sectors.filter(s => s.minage.length > 0);
    if (secs.length === 0) return;
    postLine(post.label, post.chiefName ? `${post.chiefName}${post.chiefMatricule ? ` (${post.chiefMatricule})` : ''}` : '');
    secs.forEach(s => {
      sectorLine(s.sector, sectorExtra(post, s.sector));
      const cols: Col[] = [
        { label: 'Chantier', w: 40 },
        { label: 'Mineur / Aide', w: 52 },
        { label: 'Trous forés', w: 15, align: 'right' },
        { label: 'Volées', w: 13, align: 'right' },
        { label: 'Métrage (m)', w: 18, align: 'right' },
        { label: 'Objectif (m)', w: 18, align: 'right' },
        { label: 'Rendement (m/volée)', w: 36 },
        { label: 'ANFO (kg)', w: 17, align: 'right' },
        { label: 'Tovex (kg)', w: 17, align: 'right' },
        { label: 'Amorces', w: 15, align: 'right' },
      ];
      const rows: RowObj[] = s.minage.map(r => {
        const reel = rowReel(r);
        const rounds = Number(reel.realRounds) || 0;
        // Porte du métrage : un creusement divers est payé au devis (jamais de mètres ni de rendement)
        const isDF = isCreusementDivers(r);
        const meters = countedRealMeters(r);
        const failed = isFailedRound(r);
        let yieldCell: CellObj;
        if (failed) yieldCell = { text: 'VOLÉE RATÉE', bold: true, color: RED };
        else if (isDF) yieldCell = { text: 'Au devis', color: GREY };
        else if (rounds > 0) {
          const ry = meters / rounds;
          const rb = barOfRow(r);
          const level = rb ? classifyYieldOrNull(ry, rb) : null;
          yieldCell = level
            ? { text: `${toFixedFr(ry, 2)} - ${YIELD_LABELS[level]}`, color: level === 'performant' ? GREEN : level === 'faible' ? RED : AMBER }
            : { text: `${toFixedFr(ry, 2)} m/volée`, color: GREY };
        } else yieldCell = { text: '—', color: GREY };
        // porte du métrage : une ligne réalisée (ou prévue) en creusement divers n'a jamais de mètres prévus
        const plan = plannedMetersOfRegisterRow(r, input.advances);
        const chantierId = reel.chantierId || rowPlan(r).chantierId || '';
        return {
          fill: failed ? FAIL_FILL : undefined,
          cells: [
            `${input.chantierName(chantierId)}\n${advanceTypeOfRow(r) !== 'Avancement' ? `${advanceTypeOfRow(r)} · ` : ''}Section ${sectionLabel(sectionOfRow(r))} · Barre ${barOfRow(r) ? barLabelOf(barOfRow(r)!) : '—'}`,
            `${personWithMat(reel.minerMatricule) || '—'}\nAide : ${personWithMat(reel.assistantMatricule) || 'N/A'}`,
            pn(reel.realHoles, 0),
            pn(rounds, 0),
            isDF ? '—' : f1(meters),
            plan > 0 ? f1(plan) : '—',
            yieldCell,
            f1(explosiveOf(r, 'anfo')),
            toFixedFr(explosiveOf(r, 'tovex'), 2),
            pn(explosiveOf(r, 'amorces'), 0),
          ],
        } as RowObj;
      });
      const t = totalsOfMinage(s.minage, input.advances);
      rows.push({
        bold: true, fill: SUBTOTAL_FILL,
        cells: ['Total secteur', '', pn(t.holes, 0), pn(t.rounds, 0), f1(t.meterage), t.planMeterage > 0 ? f1(t.planMeterage) : '—',
          t.failedRounds > 0 ? { text: `${t.failedRounds} volée${t.failedRounds > 1 ? 's' : ''} ratée${t.failedRounds > 1 ? 's' : ''}`, bold: true, color: RED } : '',
          f1(t.anfo), toFixedFr(t.tovex, 2), pn(t.amorces, 0)],
      });
      drawTable(cols, rows, [180, 83, 9]);
    });
  });

  // ══ 2. LHD & charge ══
  sectionBand('2. LHD & CHARGE (DÉBLAYAGE)', [29, 78, 216]);
  if (!hasRows(s => s.deblayage)) note('Aucune ligne de déblayage enregistrée sur cette journée.');
  input.blocks.forEach(post => {
    const secs = post.sectors.filter(s => s.deblayage.length > 0);
    if (secs.length === 0) return;
    postLine(post.label, post.chiefName ? `${post.chiefName}${post.chiefMatricule ? ` (${post.chiefMatricule})` : ''}` : '');
    secs.forEach(s => {
      sectorLine(s.sector, sectorExtra(post, s.sector));
      const cols: Col[] = [
        { label: 'Chantier', w: 50 },
        { label: 'Conducteur', w: 60 },
        { label: 'Engin LHD', w: 25 },
        { label: 'Godets', w: 18, align: 'right' },
        { label: 'Volume prévu (m³)', w: 28, align: 'right' },
        { label: 'Volume réalisé (m³)', w: 28, align: 'right' },
        { label: 'Écart vs prévu', w: 40 },
      ];
      const rows: RowObj[] = s.deblayage.map(r => {
        const reel = rowReel(r);
        const plan = rowPlan(r);
        const target = Number(plan.volumeEstimated) || 0;
        const real = Number(reel.volumeEstimated) || 0;
        const diff = real - target;
        let ecart: CellObj;
        if (target === 0) ecart = real === 0 ? { text: 'Conforme', color: GREY } : { text: `+${f1(real)} m³ (hors plan)`, color: GREEN };
        else {
          const p = (diff / target) * 100;
          ecart = { text: `${diff >= 0 ? '+' : ''}${f1(diff)} m³ (${p >= 0 ? '+' : ''}${f1(p)} %)`, color: diff >= 0 ? GREEN : RED };
        }
        return {
          cells: [
            input.chantierName(reel.chantierId || plan.chantierId || ''),
            personWithMat(reel.driverMatricule),
            String(reel.engineCode || reel.engineId || '—'),
            pn(reel.godets, 0),
            target > 0 ? f1(target) : '—',
            f1(real),
            ecart,
          ],
        } as RowObj;
      });
      const t = totalsOfDeblayage(s.deblayage);
      rows.push({ bold: true, fill: SUBTOTAL_FILL, cells: ['Total secteur', '', '', pn(t.godets, 0), t.planVolume > 0 ? f1(t.planVolume) : '—', f1(t.volume), ''] });
      drawTable(cols, rows, [29, 78, 216]);
    });
  });

  // ══ 3. Extraction & treuil ══
  sectionBand('3. EXTRACTION & TREUIL', [21, 128, 61]);
  if (!hasRows(s => s.extraction)) note('Aucune ligne d\'extraction enregistrée sur cette journée.');
  input.blocks.forEach(post => {
    const rowsAll = post.sectors.flatMap(s => s.extraction);
    if (rowsAll.length === 0) return;
    postLine(post.label, post.chiefName ? `${post.chiefName}${post.chiefMatricule ? ` (${post.chiefMatricule})` : ''}` : '');
    const cols: Col[] = [
      { label: 'Installation', w: 50 },
      { label: 'Équipe (treuilliste / équipiers)', w: 110 },
      { label: 'Objectif (wagons)', w: 28, align: 'right' },
      { label: 'Réalisé (wagons)', w: 28, align: 'right' },
      { label: 'Écart vs objectif', w: 40 },
    ];
    const rows: RowObj[] = rowsAll.map(r => {
      const reel = rowReel(r);
      const target = wagonsTargetOfRow(r, input.fallbackWagonsTarget);
      const actual = wagonsActualOf(r);
      let ecart: CellObj;
      if (target === 0) ecart = actual === 0 ? { text: "Pas d'extraction prévue", color: GREY } : { text: `+${pn(actual, 0)} wagons (non planifié)`, color: GREEN };
      else {
        const p = ((actual - target) / target) * 100;
        ecart = { text: `${p > 0 ? '+' : ''}${f1(p)} %`, color: toneColor((actual / target) * 100), bold: true };
      }
      const equipiers = [reel.equipier1 || r.equipier1, reel.equipier2 || r.equipier2, reel.equipier3 || r.equipier3, reel.equipier4 || r.equipier4]
        .filter(Boolean).map((m: string) => personWithMat(m)).join(' / ') || 'N/A';
      const treuilliste = reel.treuilliste || r.treuilliste;
      return {
        cells: [
          reel.installationName || reel.chantierName || r.installationName || r.chantierName || 'Bure Imiter Est',
          `Treuilliste : ${personWithMat(treuilliste) || 'N/A'}\nÉquipiers : ${equipiers}`,
          pn(target, 0),
          pn(actual, 0),
          ecart,
        ],
      } as RowObj;
    });
    const t = totalsOfExtraction(rowsAll, input.fallbackWagonsTarget);
    rows.push({ bold: true, fill: SUBTOTAL_FILL, cells: ['Total poste', '', pn(t.target, 0), pn(t.actual, 0), t.target > 0 ? pct(rateOf(t.actual, t.target)) : ''] });
    drawTable(cols, rows, [21, 128, 61]);
  });

  // ══ 4. Brigade technique ══
  sectionBand('4. BRIGADE TECHNIQUE', [126, 34, 206]);
  if (!input.blocks.some(b => b.maintenance.length > 0)) note('Aucune intervention enregistrée sur cette journée.');
  input.blocks.forEach(post => {
    if (post.maintenance.length === 0) return;
    postLine(post.label, '');
    const cols: Col[] = [
      { label: 'Rôle', w: 38 },
      { label: 'Agent', w: 62 },
      { label: 'Engin affecté', w: 28 },
      { label: 'Heures', w: 18, align: 'right' },
      { label: "Description de l'intervention", w: 127 },
    ];
    const rows: RowObj[] = post.maintenance.map(r => {
      const reel = rowReel(r);
      const mat = reel.agentMatricule || reel.mechanicMatricule || '';
      return {
        cells: [reel.roleLabel || '—', personWithMat(mat) || '—', String(reel.engineCode || reel.engineId || '—'), f1(reel.hoursSpent), reel.workDescription || '—'],
      } as RowObj;
    });
    const t = totalsOfMaintenance(post.maintenance);
    rows.push({ bold: true, fill: SUBTOTAL_FILL, cells: ['Total poste', '', '', f1(t.hours), `${t.count} intervention${t.count > 1 ? 's' : ''}`] });
    drawTable(cols, rows, [126, 34, 206]);
  });

  // ── Pieds de page ──
  const total = pdf.getNumberOfPages();
  const n = input.now;
  const two = (v: number) => String(v).padStart(2, '0');
  const stamp = `${two(n.getDate())}/${two(n.getMonth() + 1)}/${n.getFullYear()} à ${two(n.getHours())}:${two(n.getMinutes())}`;
  for (let i = 1; i <= total; i++) {
    pdf.setPage(i);
    pdf.setDrawColor(200, 200, 200);
    pdf.setLineWidth(0.2);
    pdf.line(M, H - 12, W - M, H - 12);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(120, 120, 120);
    pdf.text(`${getReportSiteName()} — SMI Imiter  ·  Rapport du ${frenchShortDate(input.date)}  ·  Édité le ${stamp}${input.editedBy ? ` par ${input.editedBy}` : ''}`, M, H - 8);
    pdf.text(`Page ${i} sur ${total}`, W - M, H - 8, { align: 'right' });
  }
  return pdf;
}

export async function downloadConsolidatedPdf(input: ConsolidatedPdfInput): Promise<void> {
  const pdf = await buildConsolidatedPdf(input);
  pdf.save(`Rapport_Consolide_${input.date}.pdf`);
}
