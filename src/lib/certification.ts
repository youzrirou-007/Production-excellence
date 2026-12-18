/* ──────────────────────────────────────────────────────────────────────────
   CERTIFICATION DU MOIS (mètres géomètre + consommation réelle d'explosifs)

   Principe : les registres scellés ne sont JAMAIS modifiés. On calcule à côté
   un « certifié » à partir de deux vrais chiffres saisis dans Espace DT :
     1. les mètres du géomètre, CHANTIER PAR CHANTIER ;
     2. la consommation réelle du mois (ANFO kg, Tovex kg, amorces), POUR TOUTE LA MINE.

   Mètres — correction d'un chantier = géomètre ÷ déclaré (même déclaré que l'onglet Attachements).
     - Chaque ligne de forage du chantier est multipliée par cette correction (mineur, aide, chef).
     - Chantier non mesuré ce mois (« Absent de l'attachement ») ou mesure reportée : PROVISOIRE,
       la ligne garde son déclaré (correction 1) et reste signalée.
     - Mesure cumulée (case cochée) : correction = géomètre ÷ (déclaré du mois + mètres provisoires
       accumulés depuis la dernière mesure), appliquée aux lignes du mois. Les mois provisoires ne sont
       pas recalculés : ils portent une mention de régularisation.
       La chaîne des mois provisoires ne traverse que des attachements saisis avec ce système
       (`certVersion`) : un mois sans attachement, ou un ancien attachement, arrête la chaîne
       (on ne réécrit jamais l'histoire avec d'anciennes cases vides).
     - 0 m « réellement mesuré » (choix explicite à la saisie) : correction 0, avec explication.
     - Géomètre > 0 sur un chantier sans aucun mètre déclaré : « Mesuré sans déclaration »,
       ces mètres ne sont attribués à personne.
     - Ligne de forage sans chantier reconnu : impossible à certifier, gardée au déclaré (provisoire).
   Explosifs — correction d'un produit = consommation réelle ÷ total déclaré du mois (registres scellés).
     ANFO, Tovex et amorces ont chacun leur correction ; ils ne sont jamais additionnés.
   Le nombre de volées n'est jamais corrigé (une volée tirée est un fait).
   Aucun arrondi dans les calculs : seul l'affichage arrondit.
   ────────────────────────────────────────────────────────────────────────── */

import { isDateInMonthPeriod, monthKeyForDate, previousMonthKey, nextMonthKey, type ClosuresMap } from './closurePeriods';
import { rowReal, findChantierForRow } from './chantierProgress';
import { countedRealMeters } from './meterageGate';

const POSTES = ['poste1', 'poste2', 'poste3'] as const;

/** Version du système de certification écrite dans chaque attachement enregistré avec la nouvelle saisie. */
export const CERT_VERSION = 1;
/** Nombre maximal de mois provisoires repris dans une mesure cumulée. */
const MAX_CHAIN = 12;

/** Une correction hors de cette plage déclenche un AVERTISSEMENT (faute de frappe probable), jamais un blocage. */
export const CERT_ALERT_MIN = 0.5;
export const CERT_ALERT_MAX = 1.5;
export const isCertAlert = (k: number | null): boolean => k !== null && k > 0 && (k < CERT_ALERT_MIN || k > CERT_ALERT_MAX);
/** Explosifs : une consommation saisie à 0 alors que des explosifs sont déclarés est aussi signalée. */
export const isConsoAlert = (k: number | null): boolean => k !== null && (k === 0 || isCertAlert(k));

export interface CertChantierRef { id: string; name?: string; sector?: string; secteur?: string; createdAt?: string; startDate?: string; closedAt?: string | null }

/** Ligne d'attachement telle qu'enregistrée. */
export interface CertAttRow {
  chantierId: string;
  chantierName?: string;
  secteur?: string;
  metrageGeometre: number | null;
  /** Le géomètre n'a pas pu mesurer ce mois (0 tapé puis « Mesure reportée ») : chantier provisoire. */
  mesureReportee?: boolean;
  /** La mesure de ce mois couvre aussi les mètres provisoires des mois précédents. */
  cumulPrecedent?: boolean;
}

export interface ConsoReelle {
  anfoKg: number | null;
  tovexKg: number | null;
  amorces: number | null;
  saisiPar?: string;
  saisiLe?: string;
}

export interface CertAttachement {
  mois: string;
  chantiers?: CertAttRow[];
  /** Enregistrements récents : une case vide = non mesuré, un 0 saisi = mesuré à 0 m. Anciens : 0 = non mesuré. */
  zeroMeasured?: boolean;
  consoReelle?: ConsoReelle | null;
  /** Présent sur les attachements enregistrés avec la saisie « certification » : leurs cases vides sont des chantiers provisoires. */
  certVersion?: number;
}

export type AttachementLookup = (mois: string) => CertAttachement | null | undefined;

/** Le géomètre a-t-il réellement mesuré ce chantier ce mois ? (même règle que l'onglet Attachements) */
export const isMeasuredAttRow = (att: Pick<CertAttachement, 'zeroMeasured'> | null | undefined, c: CertAttRow | null | undefined): boolean => {
  if (!att || !c || c.mesureReportee) return false;
  const v: any = c.metrageGeometre;
  return att.zeroMeasured ? v !== null && v !== undefined && v !== '' : (Number(v) || 0) > 0;
};

const dateOfDoc = (d: any): string => String(d?.date || d?.id || '').substring(0, 10);

/** Chantier d'une ligne de forage : même recherche que l'onglet Attachements et la page Chantiers. */
export function chantierIdOfMinageRow(row: any, dateStr: string, chantiers: CertChantierRef[]): string | null {
  // Règle n°13 (Yahya) : toujours le chantier des réalisations (une ligne vidée au registre n'appartient à aucun chantier)
  const rr = rowReal(row);
  const found = findChantierForRow(chantiers as any[], rr.chantierId, rr.chantierNames, dateStr);
  return (found?.id || rr.chantierId || null) as string | null;
}

// ── Mémoire de calcul : le même mois n'est parcouru qu'une fois pour les mêmes registres, chantiers et clôtures ──
interface MonthDeclared { byChantier: Record<string, number>; unassigned: number; anfo: number; tovex: number; amorces: number }
const NO_CLOSURES = {};
const NO_LIST: any[] = [];
const memo = new WeakMap<object, WeakMap<object, WeakMap<object, Map<string, MonthDeclared>>>>();
const monthDeclared = (docs: any[], mois: string, closures: ClosuresMap | null | undefined, chantiers: CertChantierRef[]): MonthDeclared => {
  const k1 = (docs || NO_LIST) as object, k2 = (chantiers || NO_LIST) as object, k3 = (closures || NO_CLOSURES) as object;
  let a = memo.get(k1); if (!a) { a = new WeakMap(); memo.set(k1, a); }
  let b = a.get(k2); if (!b) { b = new WeakMap(); a.set(k2, b); }
  let c = b.get(k3); if (!c) { c = new Map(); b.set(k3, c); }
  const hit = c.get(mois);
  if (hit) return hit;
  const out: MonthDeclared = { byChantier: {}, unassigned: 0, anfo: 0, tovex: 0, amorces: 0 };
  (docs || []).forEach(d => {
    const dateStr = dateOfDoc(d);
    if (!dateStr || !isDateInMonthPeriod(dateStr, mois, closures)) return;
    POSTES.forEach(pk => {
      (d?.postes?.[pk]?.minage || []).forEach((row: any) => {
        const r = row?.reel || {};   // comme rhDossier : on ne lit que la partie « reel » (anciens documents plats ignorés des deux côtés)
        out.anfo += Number(r.anfo || 0) || 0;
        out.tovex += Number(r.tovex || 0) || 0;
        out.amorces += Number(r.amorces || r.ammorces || 0) || 0;
        // Porte du métrage : un creusement divers (payé au devis, jamais mesuré par le géomètre) vaut 0 m déclaré
        const m = countedRealMeters(row);
        const id = chantierIdOfMinageRow(row, dateStr, chantiers);
        if (!id) { out.unassigned += m; return; }
        out.byChantier[id] = (out.byChantier[id] || 0) + m;
      });
    });
  });
  c.set(mois, out);
  return out;
};

/** Mètres déclarés (registres scellés) par chantier sur une période de clôture — la base de toute comparaison. Ne pas modifier l'objet rendu. */
export function declaredMetersByChantier(docs: any[], mois: string, closures: ClosuresMap | null | undefined, chantiers: CertChantierRef[]): Record<string, number> {
  return monthDeclared(docs, mois, closures, chantiers).byChantier;
}

/** Explosifs déclarés du mois (toutes les lignes de forage des registres scellés, tous secteurs) — mêmes sommes que l'onglet Explosifs. */
export function declaredExplosivesOfMonth(docs: any[], mois: string, closures: ClosuresMap | null | undefined, chantiers: CertChantierRef[] = NO_LIST) {
  const m = monthDeclared(docs, mois, closures, chantiers);
  return { anfo: m.anfo, tovex: m.tovex, amorces: m.amorces };
}

export type ChantierCertStatus =
  | 'certifie'          // mesuré : correction appliquée
  | 'zero'              // 0 m réellement mesuré (choix explicite) : correction 0
  | 'reportee'          // mesure reportée au mois prochain : provisoire
  | 'absent'            // attachement saisi, chantier non mesuré : provisoire (« Absent de l'attachement »)
  | 'non_saisi'         // aucun attachement pour ce mois : provisoire
  | 'a_confirmer'       // 0 saisi AVANT ce système (sans le choix « reportée / réellement mesuré ») : provisoire
  | 'sans_declaration'; // géomètre > 0, rien de déclaré : mètres non attribués

export const CERT_STATUS_LABEL: Record<ChantierCertStatus, string> = {
  certifie: 'Certifié géomètre',
  zero: 'Mesuré à 0 m par le géomètre',
  reportee: 'Mesure reportée au mois prochain',
  absent: "Absent de l'attachement",
  non_saisi: 'Attachement non saisi',
  a_confirmer: '0 m saisi sans confirmation',
  sans_declaration: 'Mesuré sans déclaration',
};

/** Les lignes de ce chantier gardent leur déclaré, en attendant le géomètre. */
export const isProvisional = (s: ChantierCertStatus): boolean => s === 'reportee' || s === 'absent' || s === 'non_saisi' || s === 'a_confirmer';

export interface ChantierCert {
  chantierId: string;
  status: ChantierCertStatus;
  /** Mètres déclarés du mois. */
  declared: number;
  /** Mètres provisoires des mois précédents inclus dans la mesure (0 sans mesure cumulée). */
  prevDeclared: number;
  /** Mètres du géomètre (null si non mesuré). */
  geo: number | null;
  /** Correction calculée (null tant qu'elle n'existe pas). */
  k: number | null;
  /** Multiplicateur appliqué aux lignes du mois (1 si provisoire). */
  factor: number;
  /** Mètres certifiés du mois sur ce chantier (= déclaré × facteur). */
  certified: number;
  alert: boolean;
  /** Mention pour un mois provisoire régularisé plus tard (information seulement, rien n'est recalculé). */
  regularisation?: { mois: string; k: number; certified: number };
}

export interface ExplosiveCert {
  declared: number;
  real: number | null;
  k: number | null;
  /** Multiplicateur appliqué à chaque ligne (1 sans consommation saisie). */
  factor: number;
  status: 'certifie' | 'non_saisi' | 'sans_declaration';
  alert: boolean;
}

export interface MonthCertification {
  mois: string;
  hasAttachement: boolean;
  chantiers: Record<string, ChantierCert>;
  explosives: { anfo: ExplosiveCert; tovex: ExplosiveCert; amorces: ExplosiveCert };
  hasConso: boolean;
  /** Multiplicateur des mètres d'une ligne de ce chantier (1 pour un chantier inconnu ou provisoire). */
  meterFactorOf: (chantierId: string | null | undefined) => number;
  statusOf: (chantierId: string | null | undefined) => ChantierCertStatus;
  /** Totaux du mois ; `declared` et `certified` comprennent les lignes sans chantier reconnu (gardées au déclaré). */
  totals: { declared: number; certified: number; provisional: number; unassigned: number; unattributedGeo: number };
}

const explosiveCert = (declared: number, real: number | null | undefined): ExplosiveCert => {
  const r = real === null || real === undefined || (real as any) === '' || !isFinite(Number(real)) ? null : Number(real);
  if (r === null) return { declared, real: null, k: null, factor: 1, status: 'non_saisi', alert: false };
  if (declared <= 0) return { declared, real: r, k: null, factor: 1, status: 'sans_declaration', alert: false };
  const k = r / declared;
  return { declared, real: r, k, factor: k, status: 'certifie', alert: isConsoAlert(k) };
};

interface Ctx { docs: any[]; closures: ClosuresMap | null | undefined; chantiers: CertChantierRef[]; attOf: AttachementLookup }

const rowOf = (att: CertAttachement | null | undefined, id: string) => (att?.chantiers || []).find(c => c.chantierId === id);

/**
 * Mètres provisoires accumulés jusqu'au mois `mois` INCLUS pour un chantier : déclaré de chaque mois non mesuré,
 * en remontant tant que le mois a un attachement « certification » où ce chantier n'est pas mesuré.
 */
const carriedProvisional = (ctx: Ctx, id: string, mois: string, depth = 0): number => {
  if (depth >= MAX_CHAIN) return 0;
  const att = ctx.attOf(mois);
  if (!att || !att.certVersion) return 0;           // pas d'attachement (ou ancien) : la chaîne s'arrête
  if (isMeasuredAttRow(att, rowOf(att, id))) return 0; // mesuré ce mois : rien de provisoire
  const dec = monthDeclared(ctx.docs, mois, ctx.closures, ctx.chantiers).byChantier[id] || 0;
  return dec + carriedProvisional(ctx, id, previousMonthKey(mois), depth + 1);
};

/** Correction d'un chantier mesuré un mois donné (null s'il n'est pas mesuré ou sans base). */
const kOfMonth = (ctx: Ctx, id: string, mois: string): { k: number | null; measured: boolean; cumul: boolean } => {
  const att = ctx.attOf(mois);
  const row = rowOf(att, id);
  if (!isMeasuredAttRow(att, row)) return { k: null, measured: false, cumul: false };
  const dec = monthDeclared(ctx.docs, mois, ctx.closures, ctx.chantiers).byChantier[id] || 0;
  const prev = row!.cumulPrecedent ? carriedProvisional(ctx, id, previousMonthKey(mois)) : 0;
  const denom = dec + prev;
  return { k: denom > 0 ? (Number(row!.metrageGeometre) || 0) / denom : null, measured: true, cumul: !!row!.cumulPrecedent };
};

/** Chantiers provisoires des mois précédents, à rappeler lors de la saisie du mois (mètres non encore certifiés). */
export function provisionalFromPreviousMonth(
  mois: string, docs: any[], closures: ClosuresMap | null | undefined, chantiers: CertChantierRef[], attOf: AttachementLookup,
): Record<string, number> {
  const ctx: Ctx = { docs, closures, chantiers, attOf };
  const prevMois = previousMonthKey(mois);
  const prevAtt = attOf(prevMois);
  if (!prevAtt || !prevAtt.certVersion) return {};
  // Collecte des chantiers candidats sur toute la chaîne : un chantier foré il y a 2 mois et à l'arrêt le mois dernier
  // ne figure pas dans le déclaré du mois dernier — il faut quand même le proposer en mesure cumulée.
  const ids = new Set<string>();
  let m = prevMois;
  for (let i = 0; i < MAX_CHAIN; i++) {
    const att = attOf(m);
    if (!att || !att.certVersion) break;                 // la chaîne s'arrête : on ne remonte pas au-delà
    Object.keys(monthDeclared(docs, m, closures, chantiers).byChantier).forEach(id => ids.add(id));
    (att.chantiers || []).forEach(c => { if (!isMeasuredAttRow(att, c)) ids.add(c.chantierId); });
    m = previousMonthKey(m);
  }
  const out: Record<string, number> = {};
  ids.forEach(id => {
    // On ne propose que les chantiers encore provisoires jusqu'au mois dernier inclus (pas ceux déjà mesurés depuis).
    const v = carriedProvisional(ctx, id, prevMois);
    if (v > 0.0001) out[id] = v;
  });
  return out;
}

export interface CertifyInput {
  mois: string;
  /** Registres SCELLÉS uniquement. */
  docs: any[];
  closures: ClosuresMap | null | undefined;
  chantiers: CertChantierRef[];
  /** Attachement de n'importe quel mois (celui du mois, des mois précédents et suivants). */
  attOf: AttachementLookup;
}

export function certifyMonth(input: CertifyInput): MonthCertification {
  const ctx: Ctx = { docs: input.docs, closures: input.closures, chantiers: input.chantiers, attOf: input.attOf };
  const { mois } = input;
  const att = input.attOf(mois) || null;
  const md = monthDeclared(ctx.docs, mois, ctx.closures, ctx.chantiers);
  const declared = md.byChantier;
  const hasAttachement = !!att;
  const attRows = new Map<string, CertAttRow>((att?.chantiers || []).map(c => [c.chantierId, c]));
  const ids = new Set<string>([...Object.keys(declared), ...attRows.keys()]);
  const out: Record<string, ChantierCert> = {};

  ids.forEach(id => {
    const dec = declared[id] || 0;
    const row = attRows.get(id);
    const base = { chantierId: id, declared: dec, prevDeclared: 0, geo: null as number | null, k: null as number | null, factor: 1, certified: dec, alert: false };
    if (!hasAttachement) { out[id] = { ...base, status: 'non_saisi' }; return; }
    if (row?.mesureReportee) { out[id] = { ...base, status: 'reportee' }; return; }
    if (!isMeasuredAttRow(att, row)) { out[id] = { ...base, status: 'absent' }; return; }
    const geo = Number(row!.metrageGeometre) || 0;
    const prev = row!.cumulPrecedent ? carriedProvisional(ctx, id, previousMonthKey(mois)) : 0;
    const denom = dec + prev;
    if (denom <= 0) {
      out[id] = { ...base, geo, prevDeclared: prev, status: geo > 0 ? 'sans_declaration' : 'certifie', certified: 0 };
      return;
    }
    // Un 0 saisi avant ce système n'a jamais été confirmé « réellement mesuré » : on ne met personne à 0 sur cette base.
    if (geo === 0 && !att!.certVersion) { out[id] = { ...base, geo, prevDeclared: prev, status: 'a_confirmer' }; return; }
    const k = geo / denom;
    out[id] = {
      ...base, geo, prevDeclared: prev, k, factor: k, certified: dec * k,
      status: geo === 0 ? 'zero' : 'certifie',
      alert: isCertAlert(k),
    };
  });

  // Mention de régularisation : un chantier provisoire ce mois, repris plus tard dans une mesure cumulée.
  if (att?.certVersion) {
    Object.values(out).forEach(c => {
      if (!isProvisional(c.status) || c.declared <= 0) return;
      let m = mois;
      for (let i = 0; i < MAX_CHAIN; i++) {
        m = nextMonthKey(m);
        const a = input.attOf(m);
        if (!a || !a.certVersion) return;                 // chaîne interrompue : pas de régularisation connue
        const r = kOfMonth(ctx, c.chantierId, m);
        if (!r.measured) continue;                        // encore provisoire ce mois-là
        if (r.cumul && r.k !== null) c.regularisation = { mois: m, k: r.k, certified: c.declared * r.k };
        return;
      }
    });
  }

  const conso = att?.consoReelle || null;
  const explosives = {
    anfo: explosiveCert(md.anfo, conso?.anfoKg),
    tovex: explosiveCert(md.tovex, conso?.tovexKg),
    amorces: explosiveCert(md.amorces, conso?.amorces),
  };
  const all = Object.values(out);
  return {
    mois,
    hasAttachement,
    chantiers: out,
    explosives,
    hasConso: !!conso && (conso.anfoKg !== null || conso.tovexKg !== null || conso.amorces !== null),
    meterFactorOf: (id) => (id && out[id] ? out[id].factor : 1),
    statusOf: (id) => (id && out[id] ? out[id].status : (hasAttachement ? 'absent' : 'non_saisi')),
    totals: {
      declared: all.reduce((t, c) => t + c.declared, 0) + md.unassigned,
      certified: all.reduce((t, c) => t + c.certified, 0) + md.unassigned,
      provisional: all.filter(c => isProvisional(c.status)).reduce((t, c) => t + c.declared, 0) + md.unassigned,
      unassigned: md.unassigned,
      unattributedGeo: all.filter(c => c.status === 'sans_declaration').reduce((t, c) => t + (c.geo || 0), 0),
    },
  };
}

/**
 * Déclaré À COMPARER au géomètre, par chantier : le déclaré du mois, plus — pour un chantier mesuré en cumul —
 * les mètres provisoires des mois précédents (sinon l'écart serait faux : 63 m mesurés pour 40 m + 30 m forés).
 */
export function comparableDeclaredByChantier(
  docs: any[], mois: string, closures: ClosuresMap | null | undefined, chantiers: CertChantierRef[], attOf: AttachementLookup,
): Record<string, number> {
  const out = { ...declaredMetersByChantier(docs, mois, closures, chantiers) };
  const att = attOf(mois);
  const cumulRows = (att?.chantiers || []).filter(c => c.cumulPrecedent && isMeasuredAttRow(att, c));
  if (cumulRows.length === 0) return out;
  const ctx: Ctx = { docs, closures, chantiers, attOf };
  cumulRows.forEach(c => {
    const extra = carriedProvisional(ctx, c.chantierId, previousMonthKey(mois));
    if (extra > 0) out[c.chantierId] = (out[c.chantierId] || 0) + extra;
  });
  return out;
}

/** Ligne de forage certifiée (mineur, aide et chef utilisent la même ligne). */
export interface CertifiedLine {
  chantierId: string | null;
  status: ChantierCertStatus;
  meters: number; metersCert: number;
  anfo: number; anfoCert: number;
  tovex: number; tovexCert: number;
  amorces: number; amorcesCert: number;
  /** Volées : jamais corrigées. */
  rounds: number;
  /** Multiplicateurs appliqués à cette ligne (1 = gardée au déclaré). */
  meterFactor: number; anfoFactor: number; tovexFactor: number; amorcesFactor: number;
  /** Mois de clôture de la ligne. */
  mois: string;
}

/**
 * Certificateur multi-mois : retrouve le mois de clôture de chaque ligne et lui applique la certification de CE mois.
 * `attachements` = tous les attachements connus (un par mois).
 */
export function buildCertifier(opts: { docs: any[]; closures: ClosuresMap | null | undefined; chantiers: CertChantierRef[]; attachements: CertAttachement[] }) {
  const byMonth = new Map<string, CertAttachement>((opts.attachements || []).filter(a => a?.mois).map(a => [a.mois, a]));
  const attOf: AttachementLookup = (m) => byMonth.get(m) || null;
  const cache = new Map<string, MonthCertification>();
  const monthCert = (mois: string): MonthCertification => {
    let c = cache.get(mois);
    if (!c) {
      c = certifyMonth({ mois, docs: opts.docs, closures: opts.closures, chantiers: opts.chantiers, attOf });
      cache.set(mois, c);
    }
    return c;
  };
  const lineOf = (row: any, dateStr: string): CertifiedLine => {
    const mois = monthKeyForDate(dateStr, opts.closures);
    const cert = monthCert(mois);
    const id = chantierIdOfMinageRow(row, dateStr, opts.chantiers);
    const r = row?.reel || {};   // identique à rhDossier
    const meters = countedRealMeters(row); // porte du métrage : un creusement divers vaut 0 m
    const anfo = Number(r.anfo || 0) || 0;
    const tovex = Number(r.tovex || 0) || 0;
    const amorces = Number(r.amorces || r.ammorces || 0) || 0;
    const f = cert.meterFactorOf(id);
    const e = cert.explosives;
    return {
      chantierId: id,
      status: cert.statusOf(id),
      meters, metersCert: meters * f,
      anfo, anfoCert: anfo * e.anfo.factor,
      tovex, tovexCert: tovex * e.tovex.factor,
      amorces, amorcesCert: amorces * e.amorces.factor,
      rounds: Number(r.realRounds || r.rounds || 0) || 0,
      meterFactor: f, anfoFactor: e.anfo.factor, tovexFactor: e.tovex.factor, amorcesFactor: e.amorces.factor,
      mois,
    };
  };
  return { monthCert, lineOf };
}

export type Certifier = ReturnType<typeof buildCertifier>;
