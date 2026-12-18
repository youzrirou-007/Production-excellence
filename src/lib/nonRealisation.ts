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

import { minageChantierOf } from './minageDuplicates';
import { yieldThresholdOf } from './yieldClassification';
import { isSealedRegister } from './registerStatus';
import { barOfRow, isVolee, readAnnexType, slugLabel, DEFAULT_FAILURE_CAUSES, type BarType } from './operationTypes';
import { countedStoredMeterage, isCreusementDivers, liveRegisterMeters } from './meterageGate';
import { plannedMetersOfRegisterRow } from './plannedReassignment';

/**
 * Seuil (inclus) du rendement faible, en mètres par volée, selon la barre : le seuil « Faible » ACTIF
 * de l'Administration (lu au moment de l'appel, donc toujours à jour). `null` : barre sans seuil (cheminée
 * sans seuil réglé, barre inconnue) → jamais de « rendement faible ».
 */
export const lowYieldThreshold = (bar: BarType | null | undefined): number | null =>
  bar ? (yieldThresholdOf(bar)?.faible ?? null) : null;

export type MinageGapKind = 'volee_ratee' | 'rendement_faible' | 'changement_galerie' | 'prevu_non_realise';
/** Écarts des travaux annexes : travail NON FAIT (boulonnage, mise à disposition…) ou sondage T28 raté. */
export type AnnexGapKind = 'annexe_non_faite' | 'sondage_rate' | 'annexe_videe';
export type GapKind = MinageGapKind | AnnexGapKind;

export const GAP_KIND_LABELS: Record<GapKind, string> = {
  volee_ratee: 'Volée ratée',
  rendement_faible: 'Rendement faible',
  changement_galerie: 'Changement de galerie',
  prevu_non_realise: 'Prévu non réalisé',
  annexe_non_faite: 'Travail non fait',
  sondage_rate: 'Sondage raté',
  annexe_videe: 'Prévu non réalisé',
};

/** Libellés au pluriel (messages : « 3 changements de galerie »). */
export const GAP_KIND_PLURAL: Record<GapKind, string> = {
  volee_ratee: 'volées ratées',
  rendement_faible: 'rendements faibles',
  changement_galerie: 'changements de galerie',
  prevu_non_realise: 'prévus non réalisés',
  annexe_non_faite: 'travaux non faits',
  sondage_rate: 'sondages ratés',
  annexe_videe: 'prévus non réalisés',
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

/**
 * Causes d'un changement de galerie (prévu A, réalisé B) ou d'une ligne prévue non réalisée — liste de Yahya, telle quelle,
 * plus « Autre » (sa décision) : la cause est alors écrite à la main (la page Explications l'exige pour « Autre »).
 */
export const CAUSES_GALERIE: CauseOption[] = [
  { id: 'galerie_non_deblayee', label: 'Galerie non déblayée' },
  { id: 'panne_engin', label: "Panne d'engin" },
  { id: 'decision_chef', label: 'Décision du chef' },
  { id: 'securite', label: 'Sécurité' },
  { id: CAUSE_AUTRE, label: 'Autre' },
];

/** Causes d'un déblayage prévu puis vidé (décision de Yahya : différentes du minage). */
export const CAUSES_DEBLAYAGE_VIDE: CauseOption[] = [
  { id: 'panne_engin', label: "Panne d'engin" },
  { id: 'absenteisme', label: 'Absentéisme' },
  { id: 'changement_consignes', label: 'Changement de consignes' },
  { id: CAUSE_AUTRE, label: 'Autre' },
];

/** Causes d'un travail annexe (sondage T28, mise à disposition…) prévu puis vidé : où est partie l'équipe (décision de Yahya). */
export const CAUSES_ANNEXE_VIDE: CauseOption[] = [
  { id: 'parti_autre_chantier', label: 'Parti sur un autre chantier' },
  { id: 'absenteisme', label: 'Absentéisme' },
  { id: 'changement_consignes', label: 'Changement de consignes' },
  { id: CAUSE_AUTRE, label: 'Autre' },
];

/**
 * Causes proposées pour un écart ; `failureCauses` = liste réglée dans Administration (volées ratées et travaux non faits).
 * `annexType` sert à une ligne prévue vidée : le déblayage et les travaux annexes ont leurs propres causes.
 */
export const getCausesForKind = (kind: GapKind, failureCauses?: readonly string[] | null, annexType?: string | null): CauseOption[] =>
  kind === 'rendement_faible' ? CAUSES_RENDEMENT_FAIBLE
    : kind === 'changement_galerie' || kind === 'prevu_non_realise' ? CAUSES_GALERIE
      : kind === 'annexe_videe' ? (annexType === 'Déblayage' ? CAUSES_DEBLAYAGE_VIDE : CAUSES_ANNEXE_VIDE)
        : causeOptionsFromLabels(failureCauses);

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
/**
 * Mètres prévus affichés dans une explication : les mètres écrits sur le plan (inchangé), sauf porte du métrage —
 * réalisé en creusement divers → 0 m ; prévu en creusement divers mais réalisé au mètre → prévu théorique (option B).
 */
function gapPlannedMeters(p: any, r: any): number {
  // Constat 4 : exactement le même prévu que toutes les pages (saisie libre, creusement divers, option B, barre utilisée)
  return plannedMetersOfRegisterRow({ plan: p || {}, reel: r || {} });
}

export const evaluateMinageRow = (plan: any, reel: any): MinageRowGap | null => {
  const p = plan || {};
  const r = reel || {};
  const barType = barOfRow({ plan: p, reel: r });
  const threshold = lowYieldThreshold(barType);
  // Porte du métrage : réalisé en creusement divers → 0 m ; prévu DF réalisé au mètre → prévu théorique (option B)
  const plannedMeters = gapPlannedMeters(p, r);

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
  /** Changement de galerie : chantier PRÉVU (le chantier réalisé est `chantierId`). */
  plannedChantierId?: string;
  plannedChantierName?: string;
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
      // Identifiant : construit comme avant (chantier du plan d'abord) pour que les explications déjà enregistrées
      // restent rattachées à leur volée. Chantier RATTACHÉ : règle n°13 (Yahya), toujours celui des réalisations.
      const idChantierId: string = plan.chantierId || reel.chantierId || '';
      const plannedId = String(plan.chantierId || '').trim();
      const rawChantierId: string = minageChantierOf(row);
      // Ligne vide (rien de prévu, rien de réalisé) : rien à expliquer
      if (!rawChantierId && !plannedId) return;

      const baseId = `${date}_${pKey}_${(idChantierId || `row_${idx}`).replace(/[\s/]+/g, '_')}_${MINAGE_ACTIVITY}`;
      const uniqueId = usedIds.has(baseId) ? `${baseId}__${idx}` : baseId;
      usedIds.add(uniqueId);
      const nameOf = (id: string) => opts.chantierName
        ? opts.chantierName(id, plan, reel)
        : (plan.sector || reel.sector || 'Chantier inconnu');
      const common = { date, poste: pKey, posteLabel: POSTE_LABELS[pKey], rowIndex: idx };
      const barType = barOfRow({ plan, reel });
      const threshold = lowYieldThreshold(barType);
      const plannedMeters = gapPlannedMeters(plan, reel);

      // Décision de Yahya : une ligne PRÉVUE puis vidée au registre (rien réalisé) s'explique (« Prévu non réalisé »),
      // rattachée au chantier prévu (il n'y a pas de chantier réalisé).
      if (!rawChantierId) {
        out.push({
          kind: 'prevu_non_realise', barType, plannedMeters, realMeters: 0, yieldPerRound: null, threshold,
          id: uniqueId, ...common, chantierId: plannedId.replace(/[\s/]+/g, '_'), chantierName: nameOf(plannedId),
        });
        return;
      }
      const cleanChantierId = rawChantierId.replace(/[\s/]+/g, '_');

      const gap = evaluateMinageRow(plan, reel);
      if (gap) {
        out.push({ ...gap, id: uniqueId, ...common, chantierId: cleanChantierId, chantierName: nameOf(rawChantierId) });
      }

      // Décision de Yahya : l'équipe prévue sur A est partie sur B → « Changement de galerie » à expliquer, rattaché à B
      // (règle n°13) ; identifiant propre, pour qu'une V.R ou un rendement faible de la même ligne garde le sien.
      if (plannedId && plannedId !== rawChantierId) {
        out.push({
          kind: 'changement_galerie', barType, plannedMeters, realMeters: liveRegisterMeters({ plan, reel }), yieldPerRound: null, threshold,
          id: `${uniqueId}__changement_galerie`, ...common,
          chantierId: cleanChantierId, chantierName: nameOf(rawChantierId),
          plannedChantierId: plannedId, plannedChantierName: nameOf(plannedId),
        });
      }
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

/**
 * Relance après le délai libre (48 h par défaut) — décision de Yahya : on peut toujours expliquer après 48 h, mais passé ce
 * délai le secrétaire et le responsable de chantier sont relancés. Compte les écarts (minage et travaux annexes) NON
 * justifiés des registres SCELLÉS dont le PREMIER scellement (`firstSealedAt`, heure serveur ; décision de Yahya) date de
 * plus de `windowMs`. Un ancien registre sans cette date prend l'heure de son scellement (`timestamp`).
 */
/**
 * Date (ISO) du PREMIER scellement à écrire sur le registre (décision de Yahya : la relance 48 h part de là).
 * 1er scellement → maintenant ; rescellement → la date déjà portée par le registre, sinon l'heure serveur du
 * document « premier scellement » (anciens registres), sinon maintenant (aucune trace connue).
 */
export function firstSealedIsoOf(isFirstSeal: boolean, nowIso: string, prevFirst: unknown, sealTs: any): string {
  // Constat 3 : une date déjà portée par le registre (ancien registre descellé, Pont SMI) est toujours gardée
  if (typeof prevFirst === 'string' && prevFirst) return prevFirst;
  if (isFirstSeal) return nowIso;
  if (sealTs && typeof sealTs.toDate === 'function') return sealTs.toDate().toISOString();
  return nowIso;
}

export const overdueGapsSummary = (
  docs: any[], resolvedIds: ReadonlySet<string>, nowMs: number, windowMs: number, annexTypes?: readonly string[]
): { total: number; byKind: Partial<Record<GapKind, number>> } => {
  const byKind: Partial<Record<GapKind, number>> = {};
  let total = 0;
  (docs || []).forEach((d) => {
    if (!isSealedRegister(d)) return;
    const sealedMs = Date.parse(String(d?.firstSealedAt || d?.timestamp || ''));
    if (!isFinite(sealedMs) || nowMs - sealedMs <= windowMs) return;
    const gaps: { id: string; kind: GapKind }[] = [...detectMinageGapsForDoc(d), ...detectAnnexGapsForDoc(d, { annexTypes })];
    gaps.forEach((g) => {
      if (resolvedIds.has(g.id)) return;
      total++;
      byKind[g.kind] = (byKind[g.kind] || 0) + 1;
    });
  });
  return { total, byKind };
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
      // Ligne PRÉVUE vidée (plan a un chantier, réel sans chantier) = prévu non réalisé (décision de Yahya)
      const videe = !!plan.chantierId && !reel.chantierId;
      const kind: AnnexGapKind | null =
        videe ? 'annexe_videe'
          : annexType === 'Sondage T28' && reel.volee_ratee === true ? 'sondage_rate'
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
    // Décision de Yahya (18/12) : une ligne PRÉVUE de déblayage vidée au registre = prévu non réalisé → même explication
    const debRows: any[] = Array.isArray(postes[pKey]?.deblayage) ? postes[pKey].deblayage : [];
    debRows.forEach((row, idx) => {
      const plan = row?.plan || {};
      const reel = row?.reel || {};
      const plannedId: string = plan.chantierId || '';
      if (!plannedId || reel.chantierId) return;
      const filled = Number(reel.godets) > 0 || Number(reel.volumeEstimated) > 0 || Number(reel.gasoil) > 0
        || !!String(reel.driverMatricule || '').trim() || !!String(reel.engineId || '').trim() || !!String(reel.engineCode || '').trim();
      if (filled) return;
      const cleanChantierId = plannedId.replace(/[\s/]+/g, '_');
      const baseId = `${date}_${pKey}_${cleanChantierId}_deblayage`;
      const uniqueId = usedIds.has(baseId) ? `${baseId}__d${idx}` : baseId;
      usedIds.add(uniqueId);
      out.push({
        kind: 'annexe_videe', id: uniqueId, date, poste: pKey, posteLabel: POSTE_LABELS[pKey],
        chantierId: cleanChantierId,
        chantierName: opts.chantierName ? opts.chantierName(plannedId, plan, reel) : (plan.sectorGroup || 'Chantier inconnu'),
        annexType: 'Déblayage', rowIndex: idx,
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
