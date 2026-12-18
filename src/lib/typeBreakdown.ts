/**
 * Détail du minage par type d'avancement et par barre (planifié et réalisé), plus les sondages T28, pour une liste de
 * registres. Sert au Rapport consolidé mensuel, au rapport PDF de l'Espace DT et à l'aperçu de l'import SMI.
 *  - Planifié : volées prévues (plan de la ligne) et métrage prévu = volées prévues × avancée de la barre
 *    (`plannedMeterageOf`, réglage de l'Administration) ;
 *  - Réalisé : volées (règle `isVolee`) et mètres réalisés (une volée ratée vaut 0 m) ;
 *  - Sondages T28 : nombre de sondages, lignes et mètres réalisés (les sondages ne se planifient pas en mètres).
 * Les types ne sont jamais mélangés : chaque type a ses lignes par barre et son sous-total, puis le total du minage.
 */
import {
  ADVANCE_TYPES, ALL_BARS, advanceOf, advanceTypeOfRow, barOfRow, isVolee, readAnnexType,
  type AdvanceType, type BarType,
} from './operationTypes';
import { plannedMeterageOf } from './plannedMeterage';
import { plannedTargetOfRegisterRow, plannedMetersOfRegisterRow, plannedRoundsOfRegisterRow } from './plannedReassignment';
import { liveRegisterMeters } from './meterageGate';

const POSTES = ['poste1', 'poste2', 'poste3'] as const;
const num = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

export interface BreakdownCell {
  plannedRounds: number;
  plannedMeters: number;
  realRounds: number;
  realMeters: number;
  ratees: number;
}
export interface BreakdownBarRow extends BreakdownCell { bar: BarType | null; advance: number | null }
export interface BreakdownTypeRow extends BreakdownCell { type: AdvanceType; bars: BreakdownBarRow[] }
export interface TypeBreakdown {
  types: BreakdownTypeRow[];
  total: BreakdownCell;
  sondage: { sondages: number; lines: number; meters: number; ratees: number };
  /** Lignes de minage reprises du fichier SMI (juillet à novembre 2026). */
  importedRows: number;
}

/**
 * Note du creusement divers (porte du métrage, décision de Yahya) : payé au devis, il n'a jamais de mètres ;
 * ses volées et ses volées ratées restent comptées. Affichée dès qu'un creusement divers apparaît dans le tableau.
 */
export const SMI_CREUSEMENT_NOTE =
  "Creusement divers (DF, niches…) : payé au devis, il n'a jamais de mètres, ni prévus ni réalisés, et n'entre dans aucun taux de réalisation ; ses volées et ses volées ratées restent comptées.";
export const showSmiCreusementNote = (tb: TypeBreakdown): boolean =>
  tb.types.some(t => t.type === 'Creusement divers' && (t.realRounds > 0 || t.ratees > 0 || t.plannedRounds > 0));

const empty = (): BreakdownCell => ({ plannedRounds: 0, plannedMeters: 0, realRounds: 0, realMeters: 0, ratees: 0 });
const add = (a: BreakdownCell, b: BreakdownCell) => {
  a.plannedRounds += b.plannedRounds; a.plannedMeters = r6(a.plannedMeters + b.plannedMeters);
  a.realRounds += b.realRounds; a.realMeters = r6(a.realMeters + b.realMeters); a.ratees += b.ratees;
};

/**
 * `plannedOnlySheets` : fiches de planning des jours PASSÉS planifiés sans registre scellé (« prévu non réalisé ») — leur
 * prévu compte dans « Planifié », comme dans la Synthèse mensuelle du même rapport (sinon les deux totaux divergent).
 */
export function typeBreakdown(registers: any[], plannedOnlySheets: any[] = []): TypeBreakdown {
  const cells = new Map<string, BreakdownCell>(); // `${type}|${bar}`
  const sondIds = new Set<string>();
  const sondage = { sondages: 0, lines: 0, meters: 0, ratees: 0 };
  let importedRows = 0;
  (registers || []).forEach(reg => POSTES.forEach(pk => {
    (reg?.postes?.[pk]?.minage || []).forEach((row: any) => {
      const reel = row?.reel || {};
      const plan = row?.plan || {};
      if (!(reel.chantierId || plan.chantierId)) return;
      // Règle n°16 (Yahya) : ligne prévue puis vidée au registre → ni prévu, ni volée comptés
      if (plannedTargetOfRegisterRow(row) === null) return;
      if (reel.smiLine !== undefined && reel.smiLine !== null) importedRows += 1;
      const type = advanceTypeOfRow(row);
      const bar = barOfRow(row);
      const key = `${type}|${bar ?? ''}`;
      const c = cells.get(key) || empty();
      const planned = !!(plan.chantierId || reel.chantierId); // saisie libre : prévu théorique (décision de Yahya)
      // Volées prévues : option B et saisie libre → 1 (décisions de Yahya)
      c.plannedRounds += planned ? plannedRoundsOfRegisterRow(row, num(plan.plannedRounds ?? plan.realRounds)) : 0;
      // Porte du métrage : une ligne réalisée (ou prévue) en creusement divers n'a jamais de mètres prévus
      c.plannedMeters = r6(c.plannedMeters + (planned ? plannedMetersOfRegisterRow(row) : 0));
      if (reel.volee_ratee === true) c.ratees += 1;
      else {
        // Porte du métrage : un creusement divers (payé au devis) vaut 0 m
        c.realMeters = r6(c.realMeters + liveRegisterMeters(row));
        if (isVolee(reel)) c.realRounds += num(reel.realRounds) > 0 ? num(reel.realRounds) : 1;
      }
      cells.set(key, c);
    });
    (reg?.postes?.[pk]?.boulonnage || []).forEach((row: any) => {
      const reel = row?.reel || {};
      const plan = row?.plan || {};
      const t = readAnnexType({ type: reel.type || plan.type }, [String(reel.type || plan.type || '')]);
      if (t !== 'Sondage T28' || !(reel.chantierId || plan.chantierId)) return;
      sondage.lines += 1;
      const id = reel.sondageId || plan.sondageId;
      if (id) sondIds.add(id);
      if (reel.volee_ratee === true) sondage.ratees += 1;
      else sondage.meters = r6(sondage.meters + num(reel.realMeters));
    });
  }));
  // Jours planifiés non réalisés : le prévu de la fiche (type et barre du plan)
  (plannedOnlySheets || []).forEach(sheet => POSTES.forEach(pk => {
    (sheet?.postes?.[pk]?.minage || []).forEach((r: any) => {
      const p = r?.plan || r || {};
      if (!p.chantierId) return;
      const type = advanceTypeOfRow(p);
      const bar = barOfRow(p);
      const key = `${type}|${bar ?? ''}`;
      const c = cells.get(key) || empty();
      c.plannedRounds += num(p.plannedRounds ?? p.realRounds);
      c.plannedMeters = r6(c.plannedMeters + plannedMeterageOf(p));
      cells.set(key, c);
    });
  }));
  sondage.sondages = sondIds.size;
  const total = empty();
  const types: BreakdownTypeRow[] = ADVANCE_TYPES.map(type => {
    const t: BreakdownTypeRow = { type, ...empty(), bars: [] };
    [...ALL_BARS, null].forEach(bar => {
      const c = cells.get(`${type}|${bar ?? ''}`);
      if (!c) return;
      t.bars.push({ bar, advance: bar ? advanceOf(bar) : null, ...c });
      add(t, c);
    });
    add(total, t);
    return t;
  }).filter(t => t.bars.length > 0);
  return { types, total, sondage, importedRows };
}

const fr2 = (n: number) => (Math.round(n * 100) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const barText = (b: BarType | null) => (b ? `${b.replace('m', '').replace('.', ',')} m` : 'non renseignée');

/** Tableau HTML (rapports PDF) : même tableau que l'écran (barres, total minage, sondage T28, total du mois). */
export function typeBreakdownHtml(tb: TypeBreakdown, totalLabel = 'Total du mois'): string {
  const cells = (c: BreakdownCell) =>
    `<td>${c.plannedRounds}</td><td>${fr2(c.plannedMeters)}</td><td>${c.realRounds}</td><td>${c.ratees}</td><td><strong>${fr2(c.realMeters)}</strong></td>`;
  const body = tb.types.map(t => [
    ...t.bars.map(b => `<tr><td>${t.type}</td><td>${barText(b.bar)}${b.advance !== null ? ` (avancée ${fr2(b.advance)} m)` : ''}</td>${cells(b)}</tr>`),
    t.bars.length > 1 ? `<tr style="font-weight:700;background:#F8FAFC"><td colspan="2">${t.type} (toutes barres)</td>${cells(t)}</tr>` : '',
  ].join('')).join('');
  const s = tb.sondage;
  return `<table>
    <thead><tr><th>Type d'avancement</th><th>Barre</th><th>Volées prévues</th><th>Planifié (m)</th><th>Volées réalisées</th><th>Volées ratées</th><th>Réalisé (m)</th></tr></thead>
    <tbody>${body}
      <tr style="font-weight:700;background:#FFFBEB"><td colspan="2">Total minage</td>${cells(tb.total)}</tr>
      <tr><td>Sondage T28</td><td>${s.sondages} sondage${s.sondages > 1 ? 's' : ''} · ${s.lines} ligne${s.lines > 1 ? 's' : ''}</td><td>—</td><td>—</td><td>—</td><td>${s.ratees > 0 ? `${s.ratees} raté${s.ratees > 1 ? 's' : ''}` : '—'}</td><td><strong>${fr2(s.meters)}</strong></td></tr>
    </tbody>
    <tfoot><tr><td colspan="2">${totalLabel}</td><td>${tb.total.plannedRounds}</td><td>${fr2(tb.total.plannedMeters)}</td><td>${tb.total.realRounds}</td><td>${tb.total.ratees + s.ratees}</td><td>${fr2(tb.total.realMeters + s.meters)}</td></tr></tfoot>
  </table>
  <p style="font-size:9px;color:#475569;margin-top:4px">Planifié = volées prévues × avancée de la barre (réglage de l'Administration). Réalisé = mètres réellement avancés (une volée ratée vaut 0 m). Le sondage T28 n'est pas planifié en mètres : le total du mois additionne ses mètres et ses ratés à ceux du minage.</p>
  ${showSmiCreusementNote(tb) ? `<p style="font-size:9px;color:#7C6A3E;margin-top:2px">${SMI_CREUSEMENT_NOTE}</p>` : ''}`;
}
