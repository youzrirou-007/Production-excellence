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
 *     est inférieur ou égal au seuil de sa barre :
 *        - barre 1,8 m : rendement ≤ 1,3 m
 *        - barre 2,4 m : rendement ≤ 1,9 m
 *
 * Aucun pourcentage n'intervient : ni planifié/réalisé, ni taux d'atteinte.
 * Les autres activités (déblayage, extraction, maintenance) ne génèrent plus d'écart à justifier.
 *
 * Un métrage réel de 0 SANS marquage V.R n'est pas une volée ratée ni un rendement faible :
 * c'est une volée non renseignée / non exécutée, elle n'est pas signalée ici.
 */

import { normalizeBarType, type YieldBarType } from './yieldClassification';
import { isSealedRegister } from './registerStatus';

/** Seuil (inclus) du rendement faible, en mètres par volée, selon la barre. */
export const LOW_YIELD_EXPLANATION_MAX: Record<YieldBarType, number> = {
  '1.8m': 1.3,
  '2.4m': 1.9,
};

export type MinageGapKind = 'volee_ratee' | 'rendement_faible';

export const GAP_KIND_LABELS: Record<MinageGapKind, string> = {
  volee_ratee: 'Volée ratée',
  rendement_faible: 'Rendement faible',
};

export interface CauseOption {
  id: string;
  label: string;
}

export const CAUSE_AUTRE = 'autre';
export const CAUSE_NON_JUSTIFIE = 'non_justifie';

/** Suggestions pour une volée ratée. « Autre » → préciser dans les remarques. */
export const CAUSES_VOLEE_RATEE: CauseOption[] = [
  { id: 'barre_conique_cassee', label: 'Barre conique cassée' },
  { id: 'taillant_casse', label: 'Taillant cassé' },
  { id: CAUSE_AUTRE, label: 'Autre' },
];

/** Suggestions pour une volée à rendement faible. « Autre » → préciser dans les remarques. */
export const CAUSES_RENDEMENT_FAIBLE: CauseOption[] = [
  { id: 'non_respect_alignement_trous', label: "Non-respect de l'alignement des trous" },
  { id: 'non_respect_methodes_forage', label: 'Non-respect des méthodes de forage' },
  { id: CAUSE_AUTRE, label: 'Autre' },
];

export const getCausesForKind = (kind: MinageGapKind): CauseOption[] =>
  kind === 'volee_ratee' ? CAUSES_VOLEE_RATEE : CAUSES_RENDEMENT_FAIBLE;

export type PosteKey = 'poste1' | 'poste2' | 'poste3';
export const POSTE_KEYS: PosteKey[] = ['poste1', 'poste2', 'poste3'];
export const POSTE_LABELS: Record<PosteKey, string> = {
  poste1: 'P1 (Matin)',
  poste2: 'P2 (Après-midi)',
  poste3: 'P3 (Nuit)',
};

export const MINAGE_ACTIVITY = 'minage';
export const MINAGE_ACTIVITY_LABEL = 'Forage & Minage';

/** Résultat de l'évaluation d'UNE ligne de minage (une ligne = une volée). */
export interface MinageRowGap {
  kind: MinageGapKind;
  barType: YieldBarType;
  /** Métrage planifié de la ligne (0 si inconnu) — information seulement, aucun calcul de taux. */
  plannedMeters: number;
  /** Métrage réel de la volée (0 pour une volée ratée). */
  realMeters: number;
  /** Rendement en m par volée (null pour une volée ratée). */
  yieldPerRound: number | null;
  /** Seuil appliqué (m). */
  threshold: number;
}

/**
 * Évalue une ligne de minage {plan, reel}. Renvoie null si aucune explication n'est requise.
 */
export const evaluateMinageRow = (plan: any, reel: any): MinageRowGap | null => {
  const p = plan || {};
  const r = reel || {};

  // Barre : 2,4 m si le plan OU le réel le dit (même règle que le reste de la plateforme).
  const barType = normalizeBarType(r.barType === '2.4m' || p.barType === '2.4m' ? '2.4m' : '1.8m');
  const threshold = LOW_YIELD_EXPLANATION_MAX[barType];
  const plannedMeters = Number(p.meterage) || 0;

  // 1) Volée ratée — marquage explicite « V.R » dans Production.
  if (r.volee_ratee === true) {
    return { kind: 'volee_ratee', barType, plannedMeters, realMeters: 0, yieldPerRound: null, threshold };
  }

  // 2) Rendement faible — même lecture du métrage réel que Production (repli sur `meterage` pour les anciens registres).
  const rawMeters = r.realMeterage !== undefined && r.realMeterage !== null ? r.realMeterage : r.meterage;
  const realMeters = Number(rawMeters) || 0;
  if (!(realMeters > 0)) return null; // 0 m sans V.R : volée non renseignée, pas signalée.

  const rounds = Math.max(1, Number(r.realRounds) || 1);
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
