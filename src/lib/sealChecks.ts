/**
 * Contrôles du scellement du Registre journalier (fonctions pures, testées par scripts/seal-checks-test.ts).
 * Décisions de Yahya (18/12/2026) : aucune ligne remplie sans chantier ; rendement > prévu = confirmation (pas un blocage).
 */
import { advanceOf, parseBar } from './operationTypes';
import { isCreusementDivers, rawRealMeters } from './meterageGate';

const pos = (v: any) => Number(v) > 0;
const txt = (v: any) => !!String(v ?? '').trim();
// Le chantier RÉALISÉ seulement (Gemini, audit b97ccf4) : une ligne prévue dont on a effacé le chantier réalisé mais
// gardé des données ne doit pas passer (elle serait comptée au chantier prévu).
const chantierOf = (row: any) => txt(row?.reel?.chantierId) || (!row?.reel && txt(row?.chantierId));

/** Une ligne de travaux annexes vidée a-t-elle encore du travail réel saisi ? */
const annexHasWork = (r: any): boolean =>
  pos(r?.realBolts) || pos(r?.grillageQuantity) || pos(r?.realMeters) || pos(r?.anchorHoles) || pos(r?.hours)
  || pos(r?.petards) || pos(r?.realHoles) || pos(r?.amorces) || pos(r?.tovex) || pos(r?.anfo)
  || txt(r?.minerMatricule) || txt(r?.assistantMatricule) || txt(r?.madObject) || txt(r?.annexRemark) || r?.sondageEnd === true;
/** Une ligne de déblayage vidée a-t-elle encore du travail réel saisi ? */
const deblayageHasWork = (r: any): boolean =>
  pos(r?.godets) || pos(r?.volumeEstimated) || pos(r?.gasoil) || pos(r?.hoursSpent)
  || txt(r?.driverMatricule) || txt(r?.engineId) || txt(r?.engineCode);

/**
 * Ligne PRÉVUE vidée au registre : le plan a un chantier, le réel n'en a pas et n'a aucun travail saisi. C'est un
 * « prévu non réalisé » (décision de Yahya) — il ouvre une explication, il ne doit JAMAIS bloquer le scellement.
 */
export function isEmptiedPlannedAnnex(row: any): boolean {
  return txt(row?.plan?.chantierId) && !txt(row?.reel?.chantierId) && !annexHasWork(row?.reel || {});
}
export function isEmptiedPlannedDeblayage(row: any): boolean {
  return txt(row?.plan?.chantierId) && !txt(row?.reel?.chantierId) && !deblayageHasWork(row?.reel || {});
}

/** Index des lignes de DÉBLAYAGE remplies (conducteur, engin, godets, volume, gasoil) mais sans chantier. */
export function deblayageRowsWithoutChantier(rows: any[]): number[] {
  const out: number[] = [];
  (rows || []).forEach((row, i) => {
    const r = row?.reel || row || {};
    if (chantierOf(row) || isEmptiedPlannedDeblayage(row)) return; // ligne prévue vidée : explication, pas un blocage
    if (deblayageHasWork(r)) out.push(i);
  });
  return out;
}

/** Index des lignes de TRAVAUX ANNEXES remplies (équipe, réalisé, Fait coché) mais sans chantier. */
export function annexRowsWithoutChantier(rows: any[]): number[] {
  const out: number[] = [];
  (rows || []).forEach((row, i) => {
    const r = row?.reel || row || {};
    if (chantierOf(row) || isEmptiedPlannedAnnex(row)) return; // ligne prévue vidée : explication, pas un blocage
    const filled = annexHasWork(r) || r.done === true || txt(r.sondageId);
    const nonFaitLibre = r.done === false && !txt(row?.plan?.chantierId); // « Non fait » sans aucun chantier : faute
    if (filled || nonFaitLibre) out.push(i);
  });
  return out;
}

/**
 * Rendement d'une volée plus grand que son PRÉVU (avancée de la barre utilisée, toutes les barres) : possible quand la
 * roche est très fragile, donc on demande confirmation au scellement. Pas pour une volée ratée ni un creusement divers.
 */
export function rendementAbovePlanned(row: any): boolean {
  const r = row?.reel || {};
  if (!txt(r.chantierId) || r.volee_ratee === true || isCreusementDivers(row)) return false;
  const bar = parseBar(r.barType) || parseBar(row?.plan?.barType);
  if (!bar) return false;
  const rounds = Number(r.realRounds) > 1 ? Number(r.realRounds) : 1;
  return rawRealMeters(row) / rounds > advanceOf(bar) + 0.001;
}

/**
 * Décision de Yahya (18/12) : quand le planning de J−1 existe, on l'importe et on ne saisit RIEN à la main.
 * Index des lignes remplies À LA MAIN (chantier réalisé, aucun chantier venu du planning).
 */
export function manualRowsWhilePlanExists(rows: any[]): number[] {
  const out: number[] = [];
  (rows || []).forEach((row, i) => {
    if (txt(row?.reel?.chantierId) && !txt(row?.plan?.chantierId)) out.push(i);
  });
  return out;
}

/** Un brouillon local saisi à la main (aucune ligne venue du planning) : à ne pas restaurer si le planning J−1 existe. */
export function isFreeEntryDraft(draft: any): boolean {
  if (!draft || typeof draft !== 'object') return false;
  const keys = ['p1', 'p2', 'p3'].flatMap(p => [`${p}MinageRows`, `${p}DeblayageRows`, `${p}BoulonnageRows`]);
  const rows = keys.flatMap(k => (Array.isArray(draft[k]) ? draft[k] : []));
  // Gemini (audit b97ccf4) : un brouillon sans AUCUNE ligne venue du planning (vide, partiel, extraction seule…)
  // ne remplace jamais le planning d'hier.
  return !rows.some(r => txt(r?.plan?.chantierId));
}

/** Ligne PRÉVUE de déblayage vidée au registre (décision de Yahya, comme le minage) : le prévu reste, le réalisé est vide. */
export function emptiedPlannedDeblayage(row: any): any {
  const r = row?.reel || {};
  return { ...row, reel: { ...r, chantierId: '', driverMatricule: '', driverName: '', engineId: '', engineCode: '', godets: 0, volumeEstimated: 0, gasoil: 0, hoursSpent: 0 } };
}

/** Ligne PRÉVUE de travaux annexes vidée au registre : le prévu reste, le réalisé est vide et le travail est NON FAIT
 *  (il ouvre l'explication « Travail non fait », comme un prévu non réalisé). */
export function emptiedPlannedAnnex(row: any): any {
  const r = row?.reel || {};
  return { ...row, reel: { ...r, chantierId: '', minerMatricule: '', minerName: '', assistantMatricule: '', assistantName: '',
    realBolts: 0, grillageQuantity: 0, realMeters: 0, anchorHoles: 0, anchorLengthM: 0, hours: 0, petards: 0, realHoles: 0, amorces: 0, tovex: 0, anfo: 0,
    volee_ratee: false, sondageEnd: false, done: false,
    // Gemini (audit ef086a1) : ces restes feraient bloquer le scellement d'une ligne vidée → on les vide aussi
    sondageId: null, sondageName: null, madObject: '', annexRemark: '' } };
}

/** Une fiche de planning est-elle exploitable (au moins une ligne de minage, déblayage, extraction, maintenance ou
 *  travaux annexes sur un poste) ? Même règle au chargement du registre et pendant la saisie. */
export function isExploitablePlanSheet(pd: any): boolean {
  if (!pd || typeof pd !== 'object') return false;
  return ['poste1', 'poste2', 'poste3'].some(pk => ['minage', 'deblayage', 'extraction', 'maintenance', 'boulonnage']
    .some(k => Array.isArray(pd?.postes?.[pk]?.[k]) && pd.postes[pk][k].length > 0));
}

/** La fiche de J−1 d'un registre est-elle arrivée (liste en temps réel des fiches) ? id = date, ou `site_date`. */
export function planSheetArrived(sheets: any[], planningId: string): boolean {
  return (sheets || []).some(s => (s?.id === planningId || String(s?.id || '').endsWith(`_${planningId}`)) && isExploitablePlanSheet(s));
}
