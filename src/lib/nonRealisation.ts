/**
 * RÈGLE UNIQUE de la page « Explication de non-réalisation ».
 *
 * Source de vérité pour toutes les pages (Explications, menu, Production, Rapport journalier).
 * Ne jamais réécrire ces seuils ailleurs : importer depuis ce fichier.
 *
 * Une explication est obligatoire pour DEUX cas seulement, tous deux sur les volées de minage
 * du registre de Production (registres scellés) :
 *
 *  1. VOLÉE RATÉE : la volée est marquée « V.R » dans Production (reel.volee_ratee).
 *  2. RENDEMENT FAIBLE : la volée a été réalisée (métrage réel > 0, non ratée) et son rendement
 *     est inférieur ou égal au seuil « Faible » de sa barre — le MÊME seuil que partout ailleurs,
 *     réglé dans Administration → Paramètres (YIELD_THRESHOLDS, lib/yieldClassification.ts).
 *     Aucun seuil n'est écrit en dur ici.
 *
 * Aucun pourcentage n'intervient : ni planifié/réalisé, ni taux d'atteinte.
 * Les autres activités (déblayage, extraction, maintenance) ne génèrent plus d'écart à justifier.
 *
 * Un métrage réel de 0 SANS marquage V.R n'est pas une volée ratée ni un rendement faible :
 * c'est une volée non renseignée / non exécutée, elle n'est pas signalée ici.
 */

import { yieldThresholdOf } from './yieldClassification';
import { isSealedRegister } from './registerStatus';
import { barOfRow, isVolee, readAnnexType, slugLabel, DEFAULT_FAILURE_CAUSES, type BarType } from './operationTypes';
import { countedStoredMeterage, liveRegisterMeters } from './meterageGate';

/**
 * Seuil (inclus) du rendement faible, en mètres par volée, selon la barre : le seuil « Faible » ACTIF
 * de l'Administration (lu au moment de l'appel, donc toujours à jour). `null` : barre sans seuil (cheminée
 * sans seuil réglé, barre inconnue) → jamais de « rendement faible ».
 */
export const lowYieldThreshold = (bar: BarType | null | undefined): number | null =>
  bar ? (yieldThresholdOf(bar)?.faible ?? null) : null;

export type MinageGapKind = 'volee_ratee' | 'rendement_faible';
/** Écarts des travaux annexes : travail NON FAIT (boulonnage, mise à disposition…) ou sondage T28 raté. */
export type AnnexGapKind = 'annexe_non_faite' | 'sondage_rate';
export type GapKind = MinageGapKind | AnnexGapKind;

export const GAP_KIND_LABELS: Record<GapKind, string> = {
  volee_ratee: 'Volée ratée',
  rendement_faible: 'Rendement faible',
  annexe_non_faite: 'Travail non fait',
  sondage_rate: 'Sondage raté',
};

export interface CauseOption {
  id: string;
  label: string;
}

export const CAUSE_AUTRE = 'autre';
export const CAUSE_NON_JUSTIFIE = 'non_justifie';

/** Identifiant d'une cause à partir de son libellé (« Autre » → « autre »). Les causes sont réglables dans Administration. */
export const causeIdFromLabel = (label: string): string => slugLabel(label) || CAUSE_AUTRE;

/** Causes des volées ratées et des travaux annexes non faits : liste réglable (Administration), « Autre » toujours présent. */
export const causeOptionsFromLabels = (labels: readonly string[] | null | undefined): CauseOption[] => {
  const src = labels && labels.length ? labels : DEFAULT_FAILURE_CAUSES;
  const out: CauseOption[] = src.map(l => ({ id: causeIdFromLabel(l), label: l }));
  if (!out.some(o => o.id === CAUSE_AUTRE)) out.push({ id: CAUSE_AUTRE, label: 'Autre' });
  return out;
};

/** Causes par défaut d'une volée ratée (liste de l'Administration par défaut). */
export const CAUSES_VOLEE_RATEE: CauseOption[] = causeOptionsFromLabels(DEFAULT_FAILURE_CAUSES);

/** Suggestions pour une volée à rendement faible. « Autre » → préciser dans les remarques. */
export const CAUSES_RENDEMENT_FAIBLE: CauseOption[] = [
  { id: 'non_respect_alignement_trous', label: "Non-respect de l'alignement des trous" },
  { id: 'non_respect_methodes_forage', label: 'Non-respect des méthodes de forage' },
  { id: CAUSE_AUTRE, label: 'Autre' },
];

/** Causes proposées pour un écart ; `failureCauses` = liste réglée dans Administration (volées ratées et travaux annexes). */
export const getCausesForKind = (kind: GapKind, failureCauses?: readonly string[] | null): CauseOption[] =>
  kind === 'rendement_faible' ? CAUSES_RENDEMENT_FAIBLE : causeOptionsFromLabels(failureCauses);

export type PosteKey = 'poste1' | 'poste2' | 'poste3';
export const POSTE_KEYS: PosteKey[] = ['poste1', 'poste2', 'poste3'];
export const POSTE_LABELS: Record<PosteKey, string> = {
  poste1: 'Poste 1',
  poste2: 'Poste 2',
  poste3: 'Poste 3',
};

export const MINAGE_ACTIVITY = 'minage';
export const MINAGE_ACTIVITY_LABEL = 'Forage & Minage';
export const ANNEX_ACTIVITY = 'travaux_annexes';
export const ANNEX_ACTIVITY_LABEL = 'Travaux annexes';

/** Résultat de l'évaluation d'UNE ligne de minage (une ligne = une volée). */
export interface MinageRowGap {
  kind: MinageGapKind;
  /** Barre de la ligne (`null` : non saisie, jamais devinée). */
  barType: BarType | null;
  /** Métrage planifié de la ligne (0 si inconnu) — information seulement, aucun calcul de taux. */
  plannedMeters: number;
  /** Métrage réel de la volée (0 pour une volée ratée). */
  realMeters: number;
  /** Rendement en m par volée (null pour une volée ratée). */
  yieldPerRound: number | null;
  /** Seuil appliqué (m) ; `null` si la barre n'a pas de seuil. */
  threshold: number | null;
}

/**
 * Évalue une ligne de minage {plan, reel}. Renvoie null si aucune explication n'est requise.
 * - Volée ratée : marquage « V.R » (reel.volee_ratee).
 * - Rendement faible : seulement une VRAIE volée (`isVolee` : ANFO ou Tovex) dont la barre a un seuil « Faible ».
 *   Une ligne réalisée sans explosif (mètres sans volée) n'est jamais un rendement faible.
 * - Un creusement divers (payé au devis) n'est JAMAIS un rendement faible ; une V.R de DF reste une V.R, avec 0 m prévu.
 */
export const evaluateMinageRow = (plan: any, reel: any): MinageRowGap | null => {
  const p = plan || {};
  const r = reel || {};
  const barType = barOfRow({ plan: p, reel: r });
  const threshold = lowYieldThreshold(barType);
  // Porte du métrage : un creusement divers n'a jamais de mètres prévus (payé au devis)
  const plannedMeters = countedStoredMeterage(p);

  // 1) Volée ratée — marquage explicite « V.R » dans Production.
  if (r.volee_ratee === true) {
    return { kind: 'volee_ratee', barType, plannedMeters, realMeters: 0, yieldPerRound: null, threshold };
  }

  // 2) Rendement faible — même lecture du métrage réel que Production (repli sur `meterage` pour les anciens registres).
  // Porte du métrage : un creusement divers vaut 0 m (jamais signalé)
  const realMeters = liveRegisterMeters({ plan: p, reel: r });
  if (!(realMeters > 0)) return null; // 0 m sans V.R : volée non renseignée, pas signalée.
  if (!isVolee(r)) return null; // mètres sans explosif : pas une volée
  if (threshold === null) return null; // barre sans seuil (cheminée) : jamais « faible »

  const rounds = Number(r.realRounds) > 0 ? Number(r.realRounds) : 1;
  // Arrondi à 3 décimales : 1.3 doit rester 1.3 (pas 1.3000000000000003) face au seuil.
  const yieldPerRound = Math.round((realMeters / rounds) * 1000) / 1000;
  if (yieldPerRound <= threshold) {
    return { kind: 'rendement_faible', barType, plannedMeters, realMeters, yieldPerRound, threshold };
  }
  return null;
};

export interface DetectedMinageGap extends MinageRowGap {
  /** Identifiant de l'explication dans `non_realisation_explanations`. */
  id: string;
  date: string;
  poste: PosteKey;
  posteLabel: string;
  /** Identifiant de chantier « nettoyé » (utilisé dans l'id). */
  chantierId: string;
  chantierName: string;
  rowIndex: number;
}

export interface DetectOptions {
  /** Restreindre à un poste (par défaut : les trois). */
  poste?: 'all' | PosteKey;
  /** Nom d'affichage du chantier ; reçoit l'id du chantier, le plan et le réel. */
  chantierName?: (chantierId: string, plan: any, reel: any) => string;
}

/**
 * Détecte les volées à expliquer dans UN registre de production (document `production`).
 * Ne tient pas compte du statut du document : l'appelant filtre les registres scellés.
 *
 * Les identifiants sont IDENTIQUES à ceux de l'ancienne page (`date_poste_chantier_minage`, suffixe
 * `__index` pour un doublon) : les explications déjà enregistrées restent rattachées aux mêmes volées.
 */
export const detectMinageGapsForDoc = (docData: any, opts: DetectOptions = {}): DetectedMinageGap[] => {
  const out: DetectedMinageGap[] = [];
  if (!docData) return out;
  const date: string = docData.date || docData.id;
  if (!date) return out;

  const postes = docData.postes || {};
  const wanted: PosteKey[] = !opts.poste || opts.poste === 'all' ? POSTE_KEYS : [opts.poste];
  const usedIds = new Set<string>();

  wanted.forEach((pKey) => {
    const post = postes[pKey];
    if (!post) return;
    const rows: any[] = Array.isArray(post[MINAGE_ACTIVITY]) ? post[MINAGE_ACTIVITY] : [];

    rows.forEach((row, idx) => {
      const plan = row?.plan || {};
      const reel = row?.reel || {};
      const rawChantierId: string = plan.chantierId || reel.chantierId || '';
      if (!rawChantierId) return; // ligne vide

      const cleanChantierId = (rawChantierId || `row_${idx}`).replace(/[\s/]+/g, '_');
      const baseId = `${date}_${pKey}_${cleanChantierId}_${MINAGE_ACTIVITY}`;
      const uniqueId = usedIds.has(baseId) ? `${baseId}__${idx}` : baseId;
      usedIds.add(uniqueId);

      const gap = evaluateMinageRow(plan, reel);
      if (!gap) return;

      const name = opts.chantierName
        ? opts.chantierName(rawChantierId, plan, reel)
        : (plan.sector || reel.sector || 'Chantier inconnu');

      out.push({
        ...gap,
        id: uniqueId,
        date,
        poste: pKey,
        posteLabel: POSTE_LABELS[pKey],
        chantierId: cleanChantierId,
        chantierName: name,
        rowIndex: idx,
      });
    });
  });

  return out;
};

/** Une explication est « traitée » quand elle est expliquée ou marquée non justifiée. */
export const isResolvedStatus = (status?: string | null): boolean =>
  status === 'explained' || status === 'unjustified';

/**
 * Nombre d'écarts encore à justifier dans une liste de registres :
 * volées détectées dans les registres SCELLÉS dont l'explication n'est pas encore enregistrée.
 * `resolvedIds` = identifiants des explications déjà traitées (expliquées ou non justifiées).
 */
export const countPendingMinageGaps = (docs: any[], resolvedIds: ReadonlySet<string>): number => {
  let n = 0;
  (docs || []).forEach((d) => {
    if (!isSealedRegister(d)) return;
    detectMinageGapsForDoc(d).forEach((g) => {
      if (!resolvedIds.has(g.id)) n++;
    });
  });
  return n;
};

// ───────────────────────── Travaux annexes ─────────────────────────

export interface DetectedAnnexGap {
  kind: AnnexGapKind;
  /** Identifiant de l'explication dans `non_realisation_explanations`. */
  id: string;
  date: string;
  poste: PosteKey;
  posteLabel: string;
  /** Identifiant de chantier « nettoyé » (utilisé dans l'id). */
  chantierId: string;
  chantierName: string;
  /** Type du travail annexe (« Boulonnage », « Mise à disposition », « Sondage T28 »…). */
  annexType: string;
  rowIndex: number;
}

/**
 * Écarts des TRAVAUX ANNEXES d'un registre (`postes[p].boulonnage[]`) :
 *  - sondage T28 marqué raté (`reel.volee_ratee === true`) ;
 *  - travail marqué NON FAIT (`reel.done === false` ; un boulonnage sans boulon est enregistré NON FAIT au scellement).
 * Identifiant : `date_poste_chantier_annexe_type` (suffixe `__index` pour un doublon).
 */
export const detectAnnexGapsForDoc = (
  docData: any,
  opts: { poste?: 'all' | PosteKey; chantierName?: (chantierId: string, plan: any, reel: any) => string; annexTypes?: readonly string[] } = {}
): DetectedAnnexGap[] => {
  const out: DetectedAnnexGap[] = [];
  if (!docData) return out;
  const date: string = docData.date || docData.id;
  if (!date) return out;
  const postes = docData.postes || {};
  const wanted: PosteKey[] = !opts.poste || opts.poste === 'all' ? POSTE_KEYS : [opts.poste];
  wanted.forEach((pKey) => {
    const rows: any[] = Array.isArray(postes[pKey]?.boulonnage) ? postes[pKey].boulonnage : [];
    const usedIds = new Set<string>();
    rows.forEach((row, idx) => {
      const plan = row?.plan || {};
      const reel = row?.reel || {};
      const rawChantierId: string = reel.chantierId || plan.chantierId || '';
      if (!rawChantierId) return;
      const annexType = readAnnexType({ type: reel.type || plan.type }, opts.annexTypes);
      const kind: AnnexGapKind | null =
        annexType === 'Sondage T28' && reel.volee_ratee === true ? 'sondage_rate'
          : reel.done === false ? 'annexe_non_faite'
            : null;
      const cleanChantierId = rawChantierId.replace(/[\s/]+/g, '_');
      const baseId = `${date}_${pKey}_${cleanChantierId}_annexe_${slugLabel(annexType)}`;
      const uniqueId = usedIds.has(baseId) ? `${baseId}__${idx}` : baseId;
      usedIds.add(uniqueId);
      if (!kind) return;
      out.push({
        kind, id: uniqueId, date, poste: pKey, posteLabel: POSTE_LABELS[pKey],
        chantierId: cleanChantierId,
        chantierName: opts.chantierName ? opts.chantierName(rawChantierId, plan, reel) : (reel.sectorGroup || plan.sectorGroup || 'Chantier inconnu'),
        annexType, rowIndex: idx,
      });
    });
  });
  return out;
};

/** Écarts des travaux annexes encore à justifier (registres scellés, explication non traitée). */
export const countPendingAnnexGaps = (docs: any[], resolvedIds: ReadonlySet<string>, annexTypes?: readonly string[]): number => {
  let n = 0;
  (docs || []).forEach((d) => {
    if (!isSealedRegister(d)) return;
    // Mêmes types que la page Explications : sinon un type ajouté changerait l'identifiant de l'écart
    detectAnnexGapsForDoc(d, { annexTypes }).forEach((g) => { if (!resolvedIds.has(g.id)) n++; });
  });
  return n;
};
