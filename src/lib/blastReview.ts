/**
 * Lecture des TIRS d'une période (bloc « Volées ratées & explosifs » de l'Espace DT).
 *
 * Tout part des lignes de minage des registres SCELLÉS qu'on lui donne (le périmètre est décidé par l'appelant).
 * Un « tir » est une ligne de minage où l'on a réellement tiré : une volée (ANFO ou Tovex, règle `isVolee`), ou la
 * case « V.R » (volée ratée) cochée. Une ligne réalisée SANS explosif (mètres sans volée) n'est pas un tir, mais ses
 * mètres et ses amorces comptent dans les totaux, comme partout ailleurs (mêmes totaux que le tableau de bord).
 * Une ligne planifiée mais non réalisée (rien de saisi) est ignorée.
 */
import { normalizeSectorName, recordSectorOf, type SectorName } from './sectorAggregates';
import { explosifsEcartState, type ExplosifsEcartState } from './explosifsDeviation';
import { isVolee } from './operationTypes';
import { minageChantierOf } from './minageDuplicates';
import { countedRealMeters, countsInMeterRatios, rawRealMeters } from './meterageGate';

export const BLAST_SECTORS: SectorName[] = ['Imiter 1', 'Imiter 2', 'Imiter Est'];
const POSTES = ['poste1', 'poste2', 'poste3'] as const;

export interface BlastPerson { matricule: string; name: string }

export interface BlastRow {
  date: string;
  poste: 1 | 2 | 3;
  /** Secteur de la ligne ; le Bure Imiter Est est compté dans Imiter Est. `null` = secteur non renseigné. */
  sector: SectorName | null;
  chantier: string;
  /** Vrai tir (volée ou V.R) ; faux pour une ligne réalisée sans explosif (mètres, amorces seulement). */
  tir: boolean;
  ratee: boolean;
  rounds: number;
  meters: number;
  /** La ligne entre-t-elle dans les ratios « par mètre » ? Non pour un creusement divers (porte du métrage). */
  inRatio: boolean;
  anfo: number;
  tovex: number;
  amorces: number;
  /** ANFO théorique du calcul technique ; `null` quand le gabarit de la ligne est inconnu. */
  theo: number | null;
  miner: BlastPerson | null;
  chief: BlastPerson | null;
  aide: BlastPerson | null;
}

const cleanMat = (m: unknown): string => (typeof m === 'string' ? m.trim().toUpperCase() : '');

export interface CollectOptions {
  chantiers: any[];
  /** ANFO théorique d'une ligne (calcul technique), `null` si le gabarit est inconnu. */
  theoOf: (row: any) => number | null;
  /** Nom d'une personne d'après son matricule (fiche du personnel), sinon le nom enregistré sur la ligne. */
  nameOf: (matricule: string, fallback?: string) => string;
}

/** Toutes les lignes de minage « tirées » des registres donnés. */
export function collectBlastRows(days: Array<{ date: string; doc: any }>, opts: CollectOptions): BlastRow[] {
  const out: BlastRow[] = [];
  for (const { date, doc } of days) {
    if (!doc) continue;
    POSTES.forEach((pKey, idx) => {
      const post = doc.postes?.[pKey];
      for (const r of (post?.minage || []) as any[]) {
        const row = r?.reel || r;
        if (!row) continue;
        const ratee = row.volee_ratee === true;
        const volee = isVolee(row);
        const rounds = volee ? (Number(row.realRounds) > 0 ? Number(row.realRounds) : 1) : 0;
        const anyQty = rawRealMeters(r) > 0 || Number(row.anfo || 0) > 0 || Number(row.tovex || 0) > 0 || Number(row.amorces || row.ammorces || 0) > 0;
        if (!ratee && !volee && !anyQty) continue; // ligne non réalisée : rien à compter
        const norm = normalizeSectorName(recordSectorOf(r, opts.chantiers));
        const sector: SectorName | null = norm === 'Bure' ? 'Imiter Est' : norm;
        // Règle n°13 (Yahya) : toujours le chantier des réalisations
        const chantierId = minageChantierOf(r);
        const chantier = (opts.chantiers || []).find((c: any) => c.id === chantierId);
        // Chef du tir : celui de la ligne, sinon le chef du secteur sur ce poste, sinon le chef de poste.
        const sectorChef = sector ? post?.sectorChefs?.[sector] : null;
        // Jamais de chef inventé : le chef du poste (ancien champ) ne sert que si AUCUN chef de secteur n'est saisi.
        // Un secteur sans chef saisi reste « sans chef » (rien n'est compté pour un autre chef).
        const postHasSectorChefs = Object.values(post?.sectorChefs || {}).some((c: any) => cleanMat(c?.chiefMatricule) || cleanMat(c?.secondChiefMatricule));
        const secChiefMat = cleanMat(sectorChef?.chiefMatricule);
        const chiefMat = cleanMat(row.chiefMatricule) || secChiefMat || (postHasSectorChefs ? '' : cleanMat(post?.chiefMatricule));
        const chiefFallback = cleanMat(row.chiefMatricule) ? row.chiefName : secChiefMat ? sectorChef?.chiefName : post?.chiefName;
        const person = (mat: unknown, fallback?: string): BlastPerson | null => {
          const m = cleanMat(mat);
          return m ? { matricule: m, name: opts.nameOf(m, fallback) } : null;
        };
        out.push({
          date,
          poste: (idx + 1) as 1 | 2 | 3,
          sector,
          chantier: chantier?.name || row.chantierName || chantierId || 'Chantier inconnu',
          tir: ratee || volee,
          ratee,
          rounds,
          // Porte du métrage : un creusement divers (payé au devis) vaut 0 m et reste hors des ratios « par mètre »
          meters: countedRealMeters(r),
          inRatio: countsInMeterRatios(r),
          anfo: Number(row.anfo || 0),
          tovex: Number(row.tovex || 0),
          amorces: Number(row.amorces || row.ammorces || 0),
          theo: opts.theoOf(r),
          miner: person(row.minerMatricule, row.minerName),
          chief: chiefMat ? { matricule: chiefMat, name: opts.nameOf(chiefMat, chiefFallback) } : null,
          aide: person(row.assistantMatricule, row.assistantName),
        });
      }
    });
  }
  return out;
}

export interface BlastTotals {
  tirs: number;
  ratees: number;
  /** Part des tirs réussis, en % ; `null` sans aucun tir. */
  successPct: number | null;
  meters: number;
  anfo: number;
  tovex: number;
  amorces: number;
  /** Chaque explosif est rapporté seul aux mètres forés ; `null` sans métrage. Jamais additionnés. */
  anfoPerMeter: number | null;
  tovexPerMeter: number | null;
  amorcesPerMeter: number | null;
  /** ANFO des lignes au gabarit connu, seul comparable au théorique. */
  knownAnfo: number;
  theo: number;
  /** ANFO réel ÷ théorique, en % ; `null` sans théorique. */
  anfoPctOfTheo: number | null;
  ecartPct: number | null;
  ecartState: ExplosifsEcartState;
  /** Volées dont le gabarit est inconnu : exclues de la comparaison au théorique. */
  unknownRounds: number;
}

export function totalsOf(rows: BlastRow[]): BlastTotals {
  let tirs = 0, ratees = 0, meters = 0, anfo = 0, tovex = 0, amorces = 0, knownAnfo = 0, theo = 0, unknownRounds = 0;
  // Explosifs des seules lignes comptées au mètre (jamais un creusement divers) : base des ratios « par mètre »
  let rAnfo = 0, rTovex = 0, rAmorces = 0;
  for (const r of rows) {
    if (r.tir) tirs++;
    if (r.ratee) ratees++;
    meters += r.meters; anfo += r.anfo; tovex += r.tovex; amorces += r.amorces;
    if (r.inRatio) { rAnfo += r.anfo; rTovex += r.tovex; rAmorces += r.amorces; }
    if (!r.tir) continue; // pas une volée : hors comparaison au théorique
    if (r.theo === null) unknownRounds += r.rounds || (r.ratee ? 1 : 0); // une volée ratée sans gabarit compte pour 1 volée exclue
    else { theo += r.theo; knownAnfo += r.anfo; }
  }
  const ecartPct = theo > 0 ? ((knownAnfo - theo) / theo) * 100 : null;
  return {
    tirs, ratees,
    successPct: tirs > 0 ? ((tirs - ratees) / tirs) * 100 : null,
    meters, anfo, tovex, amorces,
    anfoPerMeter: meters > 0 ? rAnfo / meters : null,
    tovexPerMeter: meters > 0 ? rTovex / meters : null,
    amorcesPerMeter: meters > 0 ? rAmorces / meters : null,
    knownAnfo, theo,
    anfoPctOfTheo: theo > 0 ? (knownAnfo / theo) * 100 : null,
    ecartPct,
    ecartState: explosifsEcartState(ecartPct),
    unknownRounds,
  };
}

export type BlastRole = 'miner' | 'chief' | 'aide';
export type BlastLevel = 'recurrent' | 'surveiller' | 'ponctuel';

export interface BlastPersonStat {
  matricule: string;
  name: string;
  tirs: number;
  ratees: number;
  /** Part des tirs ratés, en %. */
  failPct: number;
  days: number;
  level: BlastLevel;
  details: Array<{ date: string; poste: number; chantier: string; chief: string }>;
}

/**
 * Personnes ayant au moins une volée ratée, de la plus préoccupante à la moins préoccupante.
 * Niveau : récurrent si ≥ 3 ratées, ou ≥ 2 ratées sur ≥ 2 jours, ou ≥ 30 % d'échec sur au moins 3 tirs ;
 * à surveiller si ≥ 2 ratées ou ≥ 15 % d'échec ; sinon ponctuel. (Règle inchangée de l'Espace DT.)
 */
export function peopleOf(rows: BlastRow[], role: BlastRole): BlastPersonStat[] {
  const map = new Map<string, { name: string; tirs: number; ratees: number; days: Set<string>; details: BlastPersonStat['details'] }>();
  for (const r of rows) {
    if (!r.tir) continue;
    const p = r[role];
    if (!p) continue;
    let a = map.get(p.matricule);
    if (!a) { a = { name: p.name, tirs: 0, ratees: 0, days: new Set(), details: [] }; map.set(p.matricule, a); }
    a.tirs++;
    if (r.ratee) {
      a.ratees++;
      a.days.add(r.date);
      a.details.push({ date: r.date, poste: r.poste, chantier: r.chantier, chief: r.chief?.name || 'Non renseigné' });
    }
  }
  const rank: Record<BlastLevel, number> = { recurrent: 0, surveiller: 1, ponctuel: 2 };
  return Array.from(map.entries())
    .filter(([, a]) => a.ratees > 0)
    .map(([matricule, a]) => {
      const failPct = (a.ratees / a.tirs) * 100;
      const level: BlastLevel =
        a.ratees >= 3 || (a.ratees >= 2 && a.days.size >= 2) || (a.tirs >= 3 && failPct >= 30) ? 'recurrent'
        : a.ratees >= 2 || failPct >= 15 ? 'surveiller' : 'ponctuel';
      return {
        matricule, name: a.name, tirs: a.tirs, ratees: a.ratees, failPct, days: a.days.size, level,
        details: a.details.sort((x, y) => y.date.localeCompare(x.date) || x.poste - y.poste),
      };
    })
    .sort((a, b) => rank[a.level] - rank[b.level] || b.ratees - a.ratees || b.failPct - a.failPct || a.name.localeCompare(b.name));
}

export interface BlastCell { tirs: number; ratees: number }
/** Tirs et ratées par jour et par poste : clé `date|poste`. */
export function calendarOf(rows: BlastRow[]): Map<string, BlastCell> {
  const map = new Map<string, BlastCell>();
  for (const r of rows) {
    if (!r.tir) continue;
    const k = `${r.date}|${r.poste}`;
    const c = map.get(k) || { tirs: 0, ratees: 0 };
    c.tirs++;
    if (r.ratee) c.ratees++;
    map.set(k, c);
  }
  return map;
}
