/**
 * REGISTRE UNIQUE des volées ratées.
 *
 * Une volée ratée se déclare à UN seul endroit : dans Production, en cochant « V.R » sur la ligne de minage.
 * Ce fichier lit ces lignes et en fait la liste utilisée par la page « Volées ratées » ET par la page « Chantiers »
 * (taux de réussite) : les deux pages comptent donc exactement les mêmes volées.
 *
 * Les anciennes déclarations saisies à la main (collection `failed_blasts`) restent visibles et comptées, sauf
 * quand elles décrivent la même volée qu'une ligne de Production (même jour, même poste, même chantier) :
 * Production fait foi, la déclaration n'est alors pas comptée une seconde fois.
 *
 * La cause d'une volée ratée n'est PAS saisie ici : elle vient de la page « Explications » (collection
 * `non_realisation_explanations`, même identifiant que la volée), pour ne jamais la saisir deux fois.
 */

import {
  CAUSES_VOLEE_RATEE,
  detectMinageGapsForDoc,
  isResolvedStatus,
  type PosteKey,
} from './nonRealisation';
import { isSealedRegister } from './registerStatus';
import { plannedMeterageOf, type AdvanceSettings } from './plannedMeterage';
import { normalizeSectorName, recordSectorOf } from './sectorAggregates';
import { findChantierForRow } from './chantierProgress';
import { monthKeyForDate, type ClosuresMap } from './closurePeriods';
import { isCreusementDivers } from './meterageGate';
import { minageChantierOf } from './minageDuplicates';
import { plannedMetersOfRegisterRow } from './plannedReassignment';

export type FailedBlastStatus = 'pending' | 'explained' | 'unjustified';
export type FailedBlastSource = 'production' | 'declaration';

/** Les trois secteurs d'exploitation ; le Bure Imiter Est est compté dans Imiter Est. */
export const FAILED_BLAST_SECTORS = ['Imiter 1', 'Imiter 2', 'Imiter Est'] as const;
export const SECTOR_UNKNOWN = 'Non renseigné';

export const FAILED_BLAST_POSTS = ['Poste 1', 'Poste 2', 'Poste 3'] as const;

export const FAILED_BLAST_STATUS_LABELS: Record<FailedBlastStatus, string> = {
  pending: 'À justifier',
  explained: 'Justifiée',
  unjustified: 'Non justifiée',
};

export interface FailedBlastEntry {
  /** Identifiant unique dans la liste (identifiant de l'écart pour Production, `decl_…` pour une ancienne déclaration). */
  id: string;
  source: FailedBlastSource;
  /** Identifiant du document `failed_blasts` (anciennes déclarations seulement). */
  declarationId?: string;
  /** Horodatage serveur de création (anciennes déclarations) — sert au délai de suppression. */
  createdAtTs?: any;
  date: string; // AAAA-MM-JJ
  poste: PosteKey | null;
  /** « Poste 1 », « Poste 2 », « Poste 3 » (ou « — » si inconnu). */
  post: string;
  chantierId: string;
  chantierName: string;
  sector: string;
  /** 0 = métrage planifié inconnu. */
  plannedMeterage: number;
  realMeterage: number;
  /** Métrage perdu = planifié − réalisé (jamais négatif). */
  lostMeterage: number;
  cause: string;
  remarks: string;
  status: FailedBlastStatus;
  reportedBy: string;
  reportedAt: string;
  siteId?: string;
}

export interface BuildRegistryInput {
  productionDocs: any[];
  /** Documents de la collection `failed_blasts` (avec leur `id`). */
  declarations: any[];
  chantiers: any[];
  /** Explications enregistrées, indexées par identifiant d'écart. */
  explanations?: Record<string, any> | null;
  advances?: AdvanceSettings | null;
  /**
   * true (défaut) : seuls les registres scellés comptent (chiffres officiels : Explications, Chantiers, Volées ratées).
   * false : tous les registres, y compris ceux en cours de saisie (réservé aux contrôles techniques, aucune page d'analyse ne l'utilise).
   */
  sealedOnly?: boolean;
}

export interface FailedBlastRegistry {
  entries: FailedBlastEntry[];
  /** Anciennes déclarations non recomptées car identiques à une volée de Production. */
  duplicatesHidden: number;
}

/** Secteur d'affichage : Bure Imiter Est → Imiter Est ; valeur inconnue → « Non renseigné ». */
export const sectorForFailedBlast = (raw: string | null | undefined): string => {
  const n = normalizeSectorName(String(raw || ''));
  if (n === null) return SECTOR_UNKNOWN;
  return n === 'Bure' ? 'Imiter Est' : n;
};

const POSTE_BY_LABEL: Record<string, PosteKey> = {
  'poste 1': 'poste1',
  'poste 2': 'poste2',
  'poste 3': 'poste3',
  poste1: 'poste1',
  poste2: 'poste2',
  poste3: 'poste3',
};

/** « Poste 2 » / « poste2 » → 'poste2' ; autre valeur → null. */
export const parsePoste = (raw: string | null | undefined): PosteKey | null => {
  const t = String(raw || '').trim().toLowerCase();
  if (POSTE_BY_LABEL[t]) return POSTE_BY_LABEL[t];
  // variantes anciennes : « Poste-1 », « poste_2 », « P3 »…
  const m = t.replace(/[\s_-]+/g, '').match(/^p(?:oste)?([123])$/);
  return m ? (`poste${m[1]}` as PosteKey) : null;
};

export const posteDisplay = (poste: PosteKey | null): string =>
  poste === 'poste1' ? 'Poste 1' : poste === 'poste2' ? 'Poste 2' : poste === 'poste3' ? 'Poste 3' : '—';

const causeLabelOf = (exp: any): string => {
  if (!exp) return '';
  const known = CAUSES_VOLEE_RATEE.find(c => c.id === exp.cause);
  return String(exp.causeLabel || known?.label || exp.cause || '');
};

const asStatus = (raw: any): FailedBlastStatus =>
  raw === 'explained' || raw === 'unjustified' ? raw : 'pending';

const posNum = (v: any): number => {
  const n = Number(v);
  return isFinite(n) && n > 0 ? n : 0;
};

/** Liste des volées ratées (Production + anciennes déclarations), la plus récente d'abord. */
export function buildFailedBlastRegistry(input: BuildRegistryInput): FailedBlastRegistry {
  const { productionDocs, declarations, chantiers, advances } = input;
  const explanations = input.explanations || {};
  const sealedOnly = input.sealedOnly !== false;
  const entries: FailedBlastEntry[] = [];
  const productionKeyCount = new Map<string, number>();

  // 1) Production : chaque ligne de minage cochée V.R.
  (productionDocs || []).forEach((docData) => {
    if (!docData) return;
    if (sealedOnly && !isSealedRegister(docData)) return;

    detectMinageGapsForDoc(docData)
      .filter(g => g.kind === 'volee_ratee')
      .forEach((g) => {
        const row = docData.postes?.[g.poste]?.minage?.[g.rowIndex] || {};
        const plan = row.plan || {};
        const reel = row.reel || {};
        // Règle n°13 (Yahya) : la volée ratée a eu lieu sur le chantier RÉALISÉ (prévu A, réalisé B → B)
        const rawChantierId: string = minageChantierOf(row);
        const chantier = findChantierForRow(
          chantiers || [],
          rawChantierId,
          row.reel ? [row.chantierName, reel.chantierName] : [row.chantierName, plan.chantierName],
          g.date
        );
        const resolvedChantierId = chantier?.id || rawChantierId;
        const exp = explanations[g.id];
        const status: FailedBlastStatus = exp && isResolvedStatus(exp.status) ? asStatus(exp.status) : 'pending';
        // Porte du métrage : une V.R de creusement divers reste une V.R, mais sans mètres prévus ni perdus (payé au devis)
        const isDF = isCreusementDivers(row);
        // Porte du métrage (même calcul que toutes les pages) : réalisée en creusement divers → 0 m prévu et perdu ;
        // prévue DF mais réalisée au mètre → prévu théorique (option B, décision de Yahya)
        let planned = plannedMetersOfRegisterRow(row, advances);
        if (!(planned > 0) && !isDF) {
          // Pas de planning la veille (saisie libre, chantier ajouté en Production) : on estime la perte avec
          // l'avancée standard de la barre réellement utilisée, seulement si la barre est connue.
          const knownBar = reel.barType || row.barType || plan.barType;
          if (knownBar) {
            const rounds = Number(reel.realRounds ?? row.realRounds ?? plan.plannedRounds) || 1;
            planned = plannedMeterageOf({ barType: knownBar, plannedRounds: rounds }, advances);
          }
        }

        entries.push({
          id: g.id,
          source: 'production',
          date: g.date,
          poste: g.poste,
          post: posteDisplay(g.poste),
          chantierId: resolvedChantierId,
          chantierName: chantier?.name || reel.chantierName || (row.reel ? '' : plan.chantierName) || row.chantierName || 'Chantier inconnu',
          sector: sectorForFailedBlast(chantier?.sector || recordSectorOf(row, chantiers || [])),
          plannedMeterage: planned,
          realMeterage: 0,
          lostMeterage: planned,
          cause: status === 'explained' ? causeLabelOf(exp) : '',
          remarks: exp ? String(exp.remarks ?? exp.otherDetails ?? '') : '',
          status,
          reportedBy: exp ? String(exp.reportedBy || '') : '',
          reportedAt: exp ? String(exp.reportedAt || '') : '',
        });

        const key = `${g.date}|${g.poste}|${resolvedChantierId}`;
        productionKeyCount.set(key, (productionKeyCount.get(key) || 0) + 1);
      });
  });

  // 2) Anciennes déclarations manuelles.
  let duplicatesHidden = 0;
  (declarations || []).forEach((b) => {
    if (!b) return;
    const date = String(b.date || '').substring(0, 10);
    if (!date) return;
    const chantier = findChantierForRow(chantiers || [], b.chantierId, [b.chantierName], date);
    const resolvedChantierId = chantier?.id || String(b.chantierId || '');
    const poste = parsePoste(b.post);

    if (poste) {
      const key = `${date}|${poste}|${resolvedChantierId}`;
      const left = productionKeyCount.get(key) || 0;
      if (left > 0) {
        productionKeyCount.set(key, left - 1);
        duplicatesHidden++;
        return;
      }
    }

    const planned = posNum(b.plannedMeterage);
    const real = Math.max(0, Number(b.realMeterage) || 0);
    entries.push({
      id: `decl_${b.id}`,
      source: 'declaration',
      declarationId: b.id,
      createdAtTs: b.createdAtTs,
      date,
      poste,
      post: poste ? posteDisplay(poste) : String(b.post || '—'),
      chantierId: resolvedChantierId,
      chantierName: chantier?.name || b.chantierName || 'Chantier inconnu',
      sector: sectorForFailedBlast(b.sector || chantier?.sector),
      plannedMeterage: planned,
      realMeterage: real,
      lostMeterage: Math.max(0, planned - real),
      cause: String(b.cause || ''),
      remarks: String(b.comment || ''),
      status: asStatus(b.status),
      reportedBy: String(b.reportedBy || ''),
      reportedAt: String(b.reportedAt || ''),
      siteId: b.siteId,
    });
  });

  entries.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    if (a.post !== b.post) return a.post.localeCompare(b.post);
    return a.chantierName.localeCompare(b.chantierName, 'fr');
  });

  return { entries, duplicatesHidden };
}

// ---------------------------------------------------------------------------------------------
// Calculs des rapports (chiffres réels uniquement)
// ---------------------------------------------------------------------------------------------

export const sumLostMeters = (entries: FailedBlastEntry[]): number =>
  entries.reduce((acc, e) => acc + e.lostMeterage, 0);

export interface CountRow {
  label: string;
  count: number;
  lostMeters: number;
}

/** Regroupe par libellé ; trié du plus fréquent au moins fréquent (puis par ordre alphabétique). */
export function groupFailedBlasts(
  entries: FailedBlastEntry[],
  pick: (e: FailedBlastEntry) => string
): CountRow[] {
  const map = new Map<string, CountRow>();
  entries.forEach((e) => {
    const label = pick(e) || '—';
    const row = map.get(label) || { label, count: 0, lostMeters: 0 };
    row.count += 1;
    row.lostMeters += e.lostMeterage;
    map.set(label, row);
  });
  return Array.from(map.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'fr'));
}

export const NO_CAUSE_LABEL = 'Cause non renseignée';

/** Cause affichée dans les statistiques : la cause saisie, sinon « Cause non renseignée ». */
export const causeForStats = (e: FailedBlastEntry): string => e.cause || NO_CAUSE_LABEL;

/** Mois de clôture (AAAA-MM, Règle B) auquel appartient une volée. */
export const monthKeyOfEntry = (e: FailedBlastEntry, closures: ClosuresMap | null | undefined): string =>
  monthKeyForDate(e.date, closures);

/** Semestre (1 = janvier–juin, 2 = juillet–décembre) d'une clé de mois AAAA-MM. */
export const semesterOfMonthKey = (monthKey: string): 1 | 2 =>
  Number(monthKey.substring(5, 7)) <= 6 ? 1 : 2;

export type ReportScope =
  | { kind: 'month'; monthKey: string }
  | { kind: 'semester'; year: string; semester: 1 | 2 }
  | { kind: 'year'; year: string };

/** Volées d'un rapport (mensuel / semestriel / annuel), selon les mois de CLÔTURE. */
export function entriesForReport(
  entries: FailedBlastEntry[],
  scope: ReportScope,
  closures: ClosuresMap | null | undefined
): FailedBlastEntry[] {
  return entries.filter((e) => {
    const mk = monthKeyOfEntry(e, closures);
    if (scope.kind === 'month') return mk === scope.monthKey;
    if (mk.substring(0, 4) !== scope.year) return false;
    if (scope.kind === 'year') return true;
    return semesterOfMonthKey(mk) === scope.semester;
  });
}
