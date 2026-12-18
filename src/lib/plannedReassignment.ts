/**
 * OÙ VA LE PRÉVU D'UNE LIGNE DE MINAGE — décisions de Yahya :
 *  - règle n°14 : l'équipe prévue sur A partie sur B → « le chantier réalisé prend même le métrage prévu » : le réalisé ET
 *    le prévu vont à B (et à son secteur, et à son chef) ; A reste comme avant ;
 *  - règle n°16 : une ligne prévue puis VIDÉE au registre (ou supprimée : règle n°17) → ses mètres ne sont dans le prévu
 *    d'AUCUN chantier et sa volée n'est pas comptée ; on veut seulement la cause (explication « Prévu non réalisé ») ;
 *  - porte du métrage (règle n°2) : une ligne RÉALISÉE en creusement divers n'a jamais de mètres, ni réalisés ni prévus.
 *
 * SOURCE DU PRÉVU D'UN JOUR ET D'UN POSTE :
 *  - registre SCELLÉ qui porte le plan → le plan recopié dans le registre (`row.plan`), LIGNE PAR LIGNE : chaque ligne porte
 *    son prévu ET son réalisé, il n'y a donc rien à apparier (sur la base actuelle, ce plan est identique à la fiche de
 *    planning au centième : 2 305,40 m, 1 507 lignes) ;
 *  - sinon (jour planifié sans registre scellé = prévu non réalisé ; registre en saisie libre) → la fiche de planning.
 *    Sans fiche de planning, le plan recopié dans le registre (même non scellé) reste la source, comme avant.
 */
import { isSealedRegister } from './registerStatus';
import { isCreusementDivers } from './meterageGate';
import { plannedMeterageOf, type AdvanceSettings } from './plannedMeterage';

const str = (v: any) => String(v ?? '').trim();

export interface PlannedTarget { chantierId: string; sectorRow: any }

/** Prévu recopié dans le REGISTRE (`row.plan` + `row.reel`) : chantier réalisé ; ligne vidée → null (ne compte pas). */
export function plannedTargetOfRegisterRow(row: any): PlannedTarget | null {
  const planned = str(row?.plan?.chantierId);
  if (!row?.reel) return { chantierId: planned || str(row?.chantierId), sectorRow: row };
  const real = str(row.reel.chantierId);
  if (planned && !real) return null; // règle n°16 : ligne prévue puis vidée
  return { chantierId: real || planned, sectorRow: row };
}

export interface PlannedLine {
  /** Ligne de plan : barre, volées prévues, explosifs prévus, équipe prévue. */
  plan: any;
  /** Chantier qui reçoit le prévu : le chantier RÉALISÉ quand le registre scellé le dit (règle n°14), sinon le prévu. */
  chantierId: string;
  /** Ligne à donner aux fonctions qui trouvent le secteur (celui du chantier réalisé). */
  sectorRow: any;
  /** Ligne complète du registre (plan + réel) ; null quand le prévu vient de la fiche de planning. */
  registerRow: any | null;
}

/**
 * Le registre a-t-il au moins une ligne avec un chantier (venue du planning OU saisie à la main) pour ce poste ?
 * Décision de Yahya (17/12) : un registre créé à la main fait foi comme un registre venu du planning — chaque
 * réalisé y reçoit son prévu ; la fiche ne sert que si le poste du registre est vide (jour prévu non réalisé).
 */
const carriesPlan = (doc: any, poste: string): boolean =>
  (doc?.postes?.[poste]?.minage || []).some((r: any) => !!str(r?.plan?.chantierId) || !!str(r?.reel?.chantierId));

/** Une ligne de déblayage PRÉVUE puis vidée (plan a un chantier, réel sans chantier ni travail saisi) : décision de Yahya. */
const isEmptiedDeblayageLine = (r: any): boolean => {
  if (!str(r?.plan?.chantierId) || str(r?.reel?.chantierId)) return false;
  const re = r?.reel || {};
  return !(Number(re.godets) > 0 || Number(re.volumeEstimated) > 0 || Number(re.gasoil) > 0
    || str(re.driverMatricule) || str(re.engineId) || str(re.engineCode));
};
const carriesDeblayagePlan = (doc: any, poste: string): boolean =>
  (doc?.postes?.[poste]?.deblayage || []).some((r: any) => !!str(r?.plan?.chantierId) || !!str(r?.reel?.chantierId));

/**
 * Lignes de déblayage PRÉVUES d'un poste (pour le volume planifié), même règle que le minage (décision de Yahya) :
 * registre scellé d'abord (une ligne vidée est retirée), sinon la fiche de planning. On renvoie l'objet « plan » à compter.
 */
export function plannedDeblayageLinesOfPoste(prodDoc: any, sheet: any, poste: string): any[] {
  const sheetPost = sheet?.postes?.[poste];
  if (prodDoc && carriesDeblayagePlan(prodDoc, poste) && (isSealedRegister(prodDoc) || !sheetPost)) {
    const out: any[] = [];
    (prodDoc.postes?.[poste]?.deblayage || []).forEach((row: any) => {
      if (isEmptiedDeblayageLine(row)) return; // ligne prévue vidée : plus de volume prévu (comme le minage)
      // Saisie libre (réel sans plan) : on prend le réel comme sa propre référence
      out.push(str(row?.plan?.chantierId) ? (row.plan || {}) : (str(row?.reel?.chantierId) ? (row.reel || {}) : null));
    });
    return out.filter(Boolean);
  }
  return (sheetPost?.deblayage || []).map((row: any) => row?.plan || row || {});
}

/** Lignes de prévu d'un poste pour un jour (voir l'en-tête : registre scellé d'abord, sinon fiche de planning). */
export function plannedLinesOfPoste(prodDoc: any | null | undefined, sheet: any | null | undefined, poste: string): PlannedLine[] {
  const sheetPost = sheet?.postes?.[poste];
  // Constat 6 (Gemini) gardé volontairement : un poste sans aucune ligne prévue (saisie libre) garde le prévu de la fiche.
  // Depuis la règle n°17, supprimer une ligne prévue la VIDE (le plan reste) : le cas « toutes supprimées » ne naît plus.
  if (prodDoc && carriesPlan(prodDoc, poste) && (isSealedRegister(prodDoc) || !sheetPost)) {
    const out: PlannedLine[] = [];
    (prodDoc.postes?.[poste]?.minage || []).forEach((row: any) => {
      // Ligne ajoutée au registre (saisie libre) : décision de Yahya (17/12) — son chantier réalisé reçoit un prévu
      // théorique (1 volée × barre utilisée), sinon le taux de réussite serait gonflé (réalisé sans prévu)
      if (!str(row?.plan?.chantierId)) {
        const realId = str(row?.reel?.chantierId);
        if (realId) out.push({ plan: row.plan || {}, chantierId: realId, sectorRow: row, registerRow: row });
        return;
      }
      const target = plannedTargetOfRegisterRow(row);
      if (!target) return; // règle n°16 : ligne prévue puis vidée → aucun prévu
      out.push({ plan: row.plan, chantierId: target.chantierId, sectorRow: row, registerRow: row });
    });
    return out;
  }
  return (sheetPost?.minage || []).map((row: any) => {
    const plan = row?.plan || row || {};
    return { plan, chantierId: str(plan.chantierId), sectorRow: row, registerRow: null };
  });
}

/**
 * Mètres prévus d'une ligne de registre (porte du métrage sur le type RÉALISÉ) :
 * - réalisée en creusement divers (ou prévue DF et vidée) → 0 m (payé au devis) ;
 * - option B (décision de Yahya, 17/12) : prévue en creusement divers mais réalisée AU MÈTRE (Avancement, Cheminée)
 *   → prévu THÉORIQUE = 1 volée (règle n°3 : une ligne = une volée) × avancée de la barre (barre réalisée, sinon
 *   celle du plan), pour que le
 *   chantier réalisé n'ait jamais des mètres sans prévu en face ;
 * - ligne ajoutée au registre (saisie libre, sans chantier prévu) : décision de Yahya (17/12) → prévu théorique
 *   = 1 volée × barre UTILISÉE (sans chantier réalisé → 0) ;
 * - barre UTILISÉE différente de la barre prévue → prévu recalculé avec la barre utilisée, 1 volée (décision de Yahya) ;
 * - sinon → le prévu du plan.
 */
export function plannedMetersOfRegisterRow(row: any, advances?: AdvanceSettings | null): number {
  const plan = row?.plan || {};
  const libre = !!row?.reel && !str(plan.chantierId);
  if (libre && !str(row.reel.chantierId)) return 0; // ligne libre encore vide : rien réalisé, rien prévu
  if (isCreusementDivers(row)) return 0;
  const realBar = row?.reel && str(row.reel.chantierId) ? str(row.reel.barType) : '';
  if (libre || isCreusementDivers(plan) || (realBar && realBar !== str(plan.barType))) {
    return plannedMeterageOf({ barType: realBar || plan.barType, plannedRounds: 1 }, advances);
  }
  const m = plannedMeterageOf(plan, advances);
  // Ligne planifiée à 0 volée et 0 m mais RÉALISÉE : une ligne = une volée (règle n°3) → jamais un réalisé sans prévu
  if (!(m > 0) && realBar) return plannedMeterageOf({ barType: realBar, plannedRounds: 1 }, advances);
  return m;
}

/**
 * Volées prévues d'une ligne de registre : saisie libre → 1 dès qu'un chantier est réalisé ; option B (prévu en creusement divers, réalisé au mètre)
 * → toujours 1 (décision de Yahya : en face du prévu théorique) ; sinon → `stored` (ce que la page lisait déjà).
 */
export function plannedRoundsOfRegisterRow(row: any, stored: number): number {
  const plan = row?.plan || {};
  // saisie libre : 1 volée prévue dès qu'un chantier est réalisé (creusement divers compris, comme une ligne planifiée)
  if (row?.reel && !str(plan.chantierId)) return str(row.reel.chantierId) ? 1 : 0;
  if (isCreusementDivers(plan) && !isCreusementDivers(row)) return 1;
  // Ligne planifiée à 0 volée mais réalisée : 1 volée (règle n°3), en face de son prévu
  if (!(stored > 0) && row?.reel && str(row.reel.chantierId)) return 1;
  return stored;
}

/** Volées prévues d'une ligne de prévu (registre → règle ci-dessus ; fiche → ce qui est écrit). */
export function plannedRoundsOfLine(line: PlannedLine, stored: number): number {
  return line.registerRow ? plannedRoundsOfRegisterRow(line.registerRow, stored) : stored;
}

/**
 * Jours qui portent un prévu : chaque fiche de planning (jour de production = lendemain) + chaque registre SCELLÉ
 * qui n'a pas de fiche (constat 2 : le registre porte son plan recopié ; toutes les pages le comptent).
 */
export function plannedDaysOf(
  planningSheets: any[] | null | undefined,
  docByDate: Map<string, any>,
  prodDateOfSheet: (sheetId: string) => string
): Array<{ prodDate: string; sheet: any | null }> {
  const out: Array<{ prodDate: string; sheet: any | null }> = [];
  const covered = new Set<string>();
  (planningSheets || []).forEach(sheet => {
    if (!sheet?.id) return;
    const prodDate = prodDateOfSheet(sheet.id);
    covered.add(prodDate);
    out.push({ prodDate, sheet });
  });
  docByDate.forEach((doc, date) => { if (!covered.has(date) && isSealedRegister(doc)) out.push({ prodDate: date, sheet: null }); });
  return out;
}

/** Mètres prévus d'une ligne de prévu (même porte du métrage sur le type réalisé quand le registre le dit). */
export function plannedMetersOfLine(line: PlannedLine, advances?: AdvanceSettings | null): number {
  return line.registerRow ? plannedMetersOfRegisterRow(line.registerRow, advances) : plannedMeterageOf(line.plan, advances);
}

/** Noms de repli pour retrouver le chantier d'une ligne de prévu (côté réalisé quand le registre le dit). */
export const plannedLineNames = (line: PlannedLine): Array<string | undefined> =>
  line.registerRow ? [line.registerRow?.reel?.chantierName, line.registerRow?.chantierName] : [line.plan?.chantierName];
