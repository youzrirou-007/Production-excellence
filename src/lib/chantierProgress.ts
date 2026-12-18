import { barOfRow, isVolee, type BarType } from './operationTypes';
import { plannedMeterageOf, productionDateForPlanningId, type AdvanceSettings } from './plannedMeterage';
import { docDateOf } from './wagonsTarget';
import { countedRealMeters, isCreusementDivers } from './meterageGate';
import { isSealedRegister } from './registerStatus';
import { minageChantierOf } from './minageDuplicates';
import { plannedLinesOfPoste, plannedMetersOfLine, plannedLineNames, plannedDaysOf } from './plannedReassignment';

/**
 * MÉTRAGE RÉEL CUMULÉ D'UN CHANTIER — source unique.
 *
 * C'est la somme des métrages réels de toutes les volées réalisées du chantier, lus dans les registres
 * journaliers (collection `production`). Les volées marquées « ratées » (`volee_ratee`) valent 0 m.
 *
 * ATTENTION : ne JAMAIS utiliser le champ manuel `currentMeterage` du document `chantiers` pour afficher un avancement :
 * personne ne le met à jour, il est donc toujours périmé.
 *
 * Le rapprochement ligne ↔ chantier est identique à celui de la page Chantiers (identifiant, avec repli sur le nom
 * pour les anciennes lignes), pour que toutes les pages affichent exactement le même cumul.
 *
 * PLUSIEURS CHANTIERS PEUVENT PORTER LE MÊME NOM (ex. « 1143 » en 2026, puis de nouveau plus tard) : chaque chantier est un
 * document distinct avec sa période (date de début → date de clôture). Le rattachement se fait d'abord par identifiant ;
 * le repli sur le nom n'est utilisé que pour les anciennes lignes sans identifiant, et, si le nom est partagé, uniquement
 * pour le chantier dont la période contient la date de la ligne.
 */
export interface ChantierPeriodLike {
  id: string;
  name?: string;
  createdAt?: string;
  startDate?: string;
  closedAt?: string | null;
}

const normName = (n?: string) => (n || '').toUpperCase().trim();

export const chantierStartDate = (c: ChantierPeriodLike): string =>
  c.startDate || (c.createdAt ? c.createdAt.substring(0, 10) : '');

export const chantierEndDate = (c: ChantierPeriodLike): string =>
  c.closedAt ? c.closedAt.substring(0, 10) : '9999-12-31';

/**
 * Le repli « par nom » est-il autorisé pour cette ligne ?
 * - Si la ligne porte l'identifiant d'un AUTRE chantier existant : jamais.
 * - Si le nom est unique sur le site : oui (comportement historique).
 * - Si le nom est partagé : seulement si la date de la ligne est dans la période de ce chantier.
 */
export const isNameFallbackAllowed = (
  chantier: ChantierPeriodLike | undefined,
  allChantiers: ChantierPeriodLike[] | undefined,
  rowDate: string,
  rowChantierId?: string
): boolean => {
  if (!chantier) return false;
  const all = allChantiers || [];
  if (rowChantierId && rowChantierId !== chantier.id && all.some(o => o.id === rowChantierId)) return false;
  const shared = all.some(o => o.id !== chantier.id && normName(o.name) === normName(chantier.name));
  if (!shared) return true;
  const d = (rowDate || '').substring(0, 10);
  if (!d) return false;
  const start = chantierStartDate(chantier);
  return (!start || d >= start) && d <= chantierEndDate(chantier);
};

/**
 * Une ligne (de production ou de planning) appartient-elle à ce chantier ?
 * Règle UNIQUE de rattachement, partagée par la page Chantiers, les registres et l'Analyse :
 * identifiant d'abord ; repli sur le nom (ligne ancienne sans identifiant) seulement si `isNameFallbackAllowed`.
 */
export const rowMatchesChantier = (
  chantier: ChantierPeriodLike,
  allChantiers: ChantierPeriodLike[] | undefined,
  rowChantierId: string | undefined,
  rowChantierNames: Array<string | undefined>,
  rowDate: string
): boolean => {
  const cName = chantier.name;
  return (
    rowChantierId === chantier.id ||
    !!(cName && (rowChantierId === cName || rowChantierNames.some(n => n === cName)) &&
      (!allChantiers || isNameFallbackAllowed(chantier, allChantiers, rowDate, rowChantierId)))
  );
};

/**
 * Chantier auquel appartient une ligne : identifiant d'abord, puis repli sur le nom (anciennes lignes), même règle que partout.
 * Renvoie `undefined` si la ligne n'appartient à aucun chantier connu.
 */
export const findChantierForRow = <T extends ChantierPeriodLike>(
  chantiers: T[],
  rowChantierId: string | undefined,
  rowChantierNames: Array<string | undefined>,
  rowDate: string
): T | undefined => {
  const direct = rowChantierId ? chantiers.find(c => c.id === rowChantierId) : undefined;
  if (direct) return direct;
  if (!rowChantierId && rowChantierNames.every(n => !n)) return undefined;
  return chantiers.find(c => rowMatchesChantier(c, chantiers, rowChantierId, rowChantierNames, rowDate));
};

export const computeChantierRealMeterage = (
  productionDocs: any[],
  chantier: { id: string; name?: string; createdAt?: string; startDate?: string; closedAt?: string | null },
  allChantiers?: ChantierPeriodLike[]
): number => {
  let total = 0;
  (productionDocs || []).forEach(prodDoc => {
    const postes = prodDoc?.postes || {};
    const prodDate: string = prodDoc?.date || prodDoc?.id?.split('_')?.[1] || '';
    ['poste1', 'poste2', 'poste3'].forEach(postKey => {
      (postes[postKey]?.minage || []).forEach((row: any) => {
        const reel = row.reel || row;
        const plan = row.plan || {};
        // Règle n°13 (Yahya) : toujours le chantier des réalisations (une ligne vidée n'appartient à aucun chantier)
        const rowChantierId = minageChantierOf(row);
        if (!rowMatchesChantier(chantier, allChantiers, rowChantierId, [row.chantierName, reel.chantierName], prodDate)) return;
        total += countedRealMeters(row);
      });
    });
  });
  return total;
};

/**
 * Règle n°12 — ma décision (Yahya) : la barre d'avancement des chantiers du Registre ne compte que les registres
 * SCELLÉS (comme la page Chantiers) ; un brouillon ou un modèle d'export ne compte pas.
 */
export const computeSealedChantierMeterageMap = (productionDocs: any[], chantiers: any[]): Record<string, number> => {
  const sealed = (productionDocs || []).filter(isSealedRegister);
  const map: Record<string, number> = {};
  (chantiers || []).forEach((c: any) => { map[c.id] = computeChantierRealMeterage(sealed, c, chantiers); });
  return map;
};

const POSTE_KEYS_ALL = ['poste1', 'poste2', 'poste3'] as const;

/**
 * Lecture UNIQUE d'une ligne de minage d'un registre scellé (mêmes règles que la page Chantiers) :
 * - une volée ratée (V.R) vaut 0 m et 0 volée ;
 * - un creusement divers (DF) vaut 0 m (payé au devis) mais garde ses volées et ses explosifs (`isDF` pour les ratios) ;
 * - volées = `realRounds` tel qu'il est saisi (0 reste 0) ; s'il manque (ancienne ligne), 1 seulement pour une vraie
 *   volée (ANFO ou Tovex) ; une ligne réalisée sans explosif garde ses mètres mais compte 0 volée ;
 * - la barre vient du réel, puis du plan ; jamais devinée (`null` si non saisie).
 */
export const rowReal = (row: any) => {
  const reel = row?.reel || row || {};
  const plan = row?.plan || {};
  const isRatee = reel.volee_ratee === true;
  // Porte unique du métrage : 0 m pour une volée ratée ET pour un creusement divers (payé au devis).
  const isDF = isCreusementDivers(row);
  const meters = countedRealMeters(row);
  const rawRounds = reel.realRounds !== undefined && reel.realRounds !== null && reel.realRounds !== '' ? reel.realRounds : row?.realRounds;
  const rounds = isRatee
    ? 0
    : (rawRounds !== undefined && rawRounds !== null && rawRounds !== ''
      ? (Number(rawRounds) > 0 ? Number(rawRounds) : 0)
      : (isVolee(reel) ? 1 : 0));
  const bar: BarType | null = barOfRow(row);
  return {
    reel,
    plan,
    isRatee,
    /** Creusement divers : 0 m ; ses volées et explosifs restent comptés, mais jamais dans un ratio « par mètre ». */
    isDF,
    meters,
    rounds,
    bar,
    anfo: Number(reel.anfo !== undefined ? reel.anfo : (row?.anfo || 0)) || 0,
    tovex: Number(reel.tovex !== undefined ? reel.tovex : (row?.tovex || 0)) || 0,
    // Règle n°13 (Yahya) : chantier des réalisations ; ligne vidée au registre → aucun chantier (elle sort du réalisé)
    chantierId: (minageChantierOf(row) || undefined) as string | undefined,
    chantierNames: [row?.chantierName, reel.chantierName] as Array<string | undefined>
  };
};

export interface ChantierPlanVsReal {
  /** Métrage prévu (planning de la veille) sur les jours pris en compte. */
  planned: number;
  /** Métrage réalisé LES MÊMES jours (jamais de comparaison avec des jours sans planning pour ce chantier). */
  realOnPlannedDays: number;
}

/**
 * Prévu vs réalisé par chantier, sur les mêmes jours planifiés.
 * Un jour compte seulement si son registre est scellé OU s'il est déjà passé (`todayStr` exclu) :
 * un planning à venir n'est jamais un retard, et un jour passé planifié sans registre scellé = prévu non réalisé.
 * Le planning du jour D est enregistré sous D-1.
 */
export const computeChantierPlanVsReal = (
  chantiers: ChantierPeriodLike[],
  sealedDocs: any[],
  planningSheets: any[],
  advances: AdvanceSettings | null | undefined,
  todayStr: string
): Record<string, ChantierPlanVsReal> => {
  const out: Record<string, ChantierPlanVsReal> = {};
  const sealedDates = new Set<string>();
  const realByChantierDate = new Map<string, number>();

  const docByDate = new Map<string, any>();
  (sealedDocs || []).forEach(doc => {
    const date = docDateOf(doc) || String(doc?.id || '');
    sealedDates.add(date);
    docByDate.set(date, doc);
    POSTE_KEYS_ALL.forEach(pKey => {
      (doc?.postes?.[pKey]?.minage || []).forEach((row: any) => {
        const r = rowReal(row);
        if (r.meters <= 0) return;
        const c = findChantierForRow(chantiers, r.chantierId, r.chantierNames, date);
        if (!c) return;
        const key = c.id + '|' + date;
        realByChantierDate.set(key, (realByChantierDate.get(key) || 0) + r.meters);
      });
    });
  });

  const plannedDates = new Map<string, Set<string>>();
  // Constat 2 : jours des fiches + registres scellés sans fiche (même source que toutes les pages)
  plannedDaysOf(planningSheets, docByDate, productionDateForPlanningId).forEach(({ prodDate, sheet }) => {
    if (!sealedDates.has(prodDate) && prodDate >= todayStr) return;
    POSTE_KEYS_ALL.forEach(pKey => {
      // Règles n°14, n°16 et porte du métrage (lib/plannedReassignment) : registre scellé d'abord, ligne par ligne
      plannedLinesOfPoste(docByDate.get(prodDate), sheet, pKey).forEach(line => {
        const c = findChantierForRow(chantiers, line.chantierId, plannedLineNames(line), prodDate);
        if (!c) return;
        const meters = plannedMetersOfLine(line, advances);
        if (meters <= 0) return;
        if (!out[c.id]) out[c.id] = { planned: 0, realOnPlannedDays: 0 };
        out[c.id].planned += meters;
        if (!plannedDates.has(c.id)) plannedDates.set(c.id, new Set<string>());
        plannedDates.get(c.id)!.add(prodDate);
      });
    });
  });

  Object.keys(out).forEach(cid => {
    let real = 0;
    plannedDates.get(cid)?.forEach(d => { real += realByChantierDate.get(cid + '|' + d) || 0; });
    out[cid].realOnPlannedDays = real;
  });
  return out;
};
