/**
 * DOSSIER RH — calcul unique du travail réel de chaque personne, à partir des registres SCELLÉS.
 *
 * Règles (les mêmes que le Registre journalier) :
 *  - Présence : une personne est présente dans un poste si elle figure dans le réalisé de ce poste
 *    (forage, boulonnage, déblayage, extraction, maintenance, chef de secteur, boutefeu) — `realMatriculesOfPoste`.
 *  - Chef : les chefs saisis PAR SECTEUR priment ; le « chef du poste » (ancien format) ne compte que si aucun
 *    chef de secteur n'est saisi, car ce champ garde la valeur venue de la planification.
 *  - Secteur d'une ligne : réalisé, puis planifié, puis groupe de secteur, puis secteur du chantier.
 *  - Rendement : une moyenne PAR BARRE (1,8 m et 2,4 m jamais mélangées), volées ratées exclues.
 *  - Volée ratée (V.R) : comptée à part ; ses mètres et explosifs sont à zéro dans le registre.
 *  - Boutefeu : présence et secteurs alimentés seulement (aucun métrage).
 *  - Aucune valeur n'est inventée : un prévu absent donne « — », jamais 0 %.
 */

import { countsInYieldAverage } from './yieldClassification';
import { addToBarTotals, barOfRow, readAnnexType, type BarTotalsMap } from './operationTypes';
import { isProvisional, type Certifier } from './certification';
import { plannedLinesOfPoste, plannedMetersOfLine } from './plannedReassignment';
import { plannedMeterageOf, planningIdForProductionDate, type AdvanceSettings } from './plannedMeterage';
import { countedRealMeters, countsInMeterRatios } from './meterageGate';
import { readWagonsTarget } from './wagonsTarget';
import { realMatriculesOfPoste, normMat, PRESENCE_POSTES, type PresencePosteKey } from './planPresence';
import { fmtNum, fmtGrillage } from './formatNumber';

export const RH_SECTORS = ['Imiter 1', 'Imiter 2', 'Imiter Est'] as const;

export type RhRole = 'mineur' | 'aide' | 'boulonnage' | 'conducteur' | 'extraction' | 'maintenance' | 'chef' | 'boutefeu';

export const RH_ROLE_LABELS: Record<RhRole, string> = {
  mineur: 'Forage (mineur)',
  aide: 'Forage (aide-mineur)',
  boulonnage: 'Boulonnage et travaux annexes',
  conducteur: "Déblayage (conducteur d'engin)",
  extraction: 'Extraction (treuil)',
  maintenance: 'Maintenance',
  chef: 'Encadrement (chef)',
  boutefeu: 'Boutefeu',
};

export const RH_POSTE_LABELS: Record<PresencePosteKey, string> = { poste1: 'Poste 1', poste2: 'Poste 2', poste3: 'Poste 3' };

export interface RhChantierRef { id: string; name?: string; sector?: string }

export interface RhOptions {
  chantiers: RhChantierRef[];
  planningSheets: any[];
  advances?: AdvanceSettings | null;
  /** Objectif de wagons d'un registre (réglage daté de l'Administration). */
  wagonsTargetFor: (registerDate: string) => number;
  /** Certification du mois (géomètre + consommation réelle) : sans elle, le certifié vaut le déclaré. */
  certifier?: Certifier | null;
  /** ANFO théorique d'une ligne de forage (null si le gabarit est inconnu). */
  theoOf?: (row: any) => number | null;
}

/** Forage d'une personne (mineur ou aide) : déclaré et certifié côte à côte, explosifs et comparaison au théorique. */
export interface RhDrillStats {
  /**
   * Postes au forage (porte du métrage) : `postesMetrage` = postes avec au moins une ligne comptée au mètre (Avancement,
   * Cheminée), base de « mètres par poste » ; `postesDF` = postes passés UNIQUEMENT en creusement divers (payé au devis) ;
   * `postesMixtes` = postes avec les deux. Un poste en creusement divers ne fait jamais baisser un ratio par poste.
   */
  postesMetrage: number; postesDF: number; postesMixtes: number;
  metersCert: number;
  /** Rendement par barre (jamais de moyenne entre 1,8 m et 2,4 m) : mètres certifiés des volées comptées. */
  m18Cert: number; m24Cert: number;
  /** Volées comptées par barre, toutes barres (cheminée comprise) : déclaré et certifié. */
  byBar: BarTotalsMap; byBarCert: BarTotalsMap;
  anfo: number; tovex: number; amorces: number;
  anfoCert: number; tovexCert: number; amorcesCert: number;
  /** ANFO et Tovex des seules lignes comptées au mètre (jamais un creusement divers) : pour les ratios « kg/m ». */
  ratioAnfo: number; ratioTovex: number; ratioAnfoCert: number; ratioTovexCert: number;
  /** Théorique des lignes au gabarit connu, et l'ANFO de ces mêmes lignes (déclaré / certifié). */
  theo: number; knownAnfo: number; knownAnfoCert: number;
  /** Mètres sur des chantiers pas encore mesurés par le géomètre (gardés au déclaré). */
  provisional: number;
  /** Détail par chantier (fiche justificative). */
  byChantier: Record<string, { meters: number; metersCert: number; provisional: number }>;
}

/** Totaux d'une personne sur un ensemble de registres. */
export interface RhPersonStats {
  matricule: string;
  days: number;
  postes: number;
  mineur: { postes: number; rounds: number; meters: number; vr: number; m18: number; r18: number; m24: number; r24: number; anfo: number; tovex: number; amorces: number } & RhDrillStats;
  aide: { postes: number; rounds: number; meters: number; vr: number; m18: number; r18: number; m24: number; r24: number } & RhDrillStats;
  boulonnage: { postes: number; bolts: number; plannedBolts: number; grillage: number };
  /** Autres travaux annexes, à part du minage et du boulonnage : mètres de sondage T28, trous d'ancrage, lignes. */
  annexes: { postes: number; sondageMeters: number; anchorHoles: number; lines: number };
  conducteur: { postes: number; volume: number; godets: number; engines: Record<string, number> };
  extraction: { postes: number; asTreuilliste: number; asEquipier: number; wagons: number; target: number; interposte: number };
  /** Inter-postes de l'extraction où cette personne est restée comme chef (case facultative, décision de Yahya). */
  interposteChef: number;
  maintenance: { postes: number; hours: number; engines: Record<string, number> };
  chef: {
    postes: number; sectors: Record<string, number>; meters: number; planned: number; volume: number;
    metersCert: number;
    /** Rendement secteur par secteur (là où il a été saisi chef) : mètres, certifiés, prévu. */
    bySector: Record<string, { postes: number; meters: number; metersCert: number; planned: number }>;
  };
  boutefeu: { postes: number; sectors: Record<string, number> };
}

export interface RhJournalLine { role: RhRole; label: string; place: string; detail: string; tone?: 'vr' }
export interface RhJournalEntry { date: string; poste: PresencePosteKey; lines: RhJournalLine[] }

/** Libellé du journal RH pour une ligne de boulonnage / soutènement. */
const TYPE_JOURNAL_LABEL: Record<string, string> = { Boulonnage: 'Boulonnage', 'Soutènement': 'Soutènement' };

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const num = (v: unknown): number => { const n = Number(v); return isFinite(n) ? n : 0; };

const canonicalSector = (v: unknown): string => {
  const t = str(v).trim();
  if (!t) return '';
  // Le Bure Imiter Est est compté dans Imiter Est (règle métier commune à tous les écrans).
  if (/^(bure imiter est|imiter est bure)$/i.test(t)) return 'Imiter Est';
  return RH_SECTORS.find(k => k.toLowerCase() === t.toLowerCase()) || t;
};

/** Date du registre (AAAA-MM-JJ). */
export const registerDateOf = (d: any): string => str(d?.date || d?.id).slice(0, 10);

const emptyDrill = (): RhDrillStats => ({
  postesMetrage: 0, postesDF: 0, postesMixtes: 0,
  metersCert: 0, m18Cert: 0, m24Cert: 0, byBar: {}, byBarCert: {},
  anfo: 0, tovex: 0, amorces: 0, anfoCert: 0, tovexCert: 0, amorcesCert: 0,
  ratioAnfo: 0, ratioTovex: 0, ratioAnfoCert: 0, ratioTovexCert: 0,
  theo: 0, knownAnfo: 0, knownAnfoCert: 0, provisional: 0, byChantier: {},
});

const emptyStats = (matricule: string): RhPersonStats => ({
  matricule, days: 0, postes: 0,
  mineur: { postes: 0, rounds: 0, meters: 0, vr: 0, m18: 0, r18: 0, m24: 0, r24: 0, anfo: 0, tovex: 0, amorces: 0, ...emptyDrill() },
  aide: { postes: 0, rounds: 0, meters: 0, vr: 0, m18: 0, r18: 0, m24: 0, r24: 0, ...emptyDrill() },
  boulonnage: { postes: 0, bolts: 0, plannedBolts: 0, grillage: 0 },
  annexes: { postes: 0, sondageMeters: 0, anchorHoles: 0, lines: 0 },
  conducteur: { postes: 0, volume: 0, godets: 0, engines: {} },
  extraction: { postes: 0, asTreuilliste: 0, asEquipier: 0, wagons: 0, target: 0, interposte: 0 },
  interposteChef: 0,
  maintenance: { postes: 0, hours: 0, engines: {} },
  chef: { postes: 0, sectors: {}, meters: 0, planned: 0, volume: 0, metersCert: 0, bySector: {} },
  boutefeu: { postes: 0, sectors: {} },
});

/**
 * Chefs réels d'un poste avec leur périmètre : les secteurs qu'ils dirigent, ou « tout le poste »
 * (ancien format, seulement quand aucun chef de secteur n'est saisi).
 */
export function chiefsOfPost(post: any): Map<string, Set<string> | 'all'> {
  const out = new Map<string, Set<string> | 'all'>();
  if (!post) return out;
  const chefs = post.sectorChefs || {};
  Object.keys(chefs).forEach(sec => {
    const s = canonicalSector(sec);
    [chefs[sec]?.chiefMatricule, chefs[sec]?.secondChiefMatricule].forEach(m => {
      const n = normMat(m);
      if (!n || !s) return;
      const cur = out.get(n);
      const set = cur instanceof Set ? cur : new Set<string>();
      set.add(s);
      out.set(n, set);
    });
  });
  if (out.size === 0) {
    [post.chiefMatricule, post.secondChiefMatricule].forEach(m => { const n = normMat(m); if (n) out.set(n, 'all'); });
  }
  return out;
}

/** Secteur d'une ligne, dans le même ordre que le Registre. */
export function rowSectorOf(row: any, chantiers: RhChantierRef[]): string {
  const reel = row?.reel || row || {};
  const plan = row?.plan || {};
  const known = (v: unknown) => { const c = canonicalSector(v); return (RH_SECTORS as readonly string[]).includes(c) ? c : ''; };
  const chId = str(reel.chantierId || plan.chantierId || row?.chantierId);
  const ch = findChantier(chId, chantiers);
  return known(reel.sector) || known(plan.sector) || known(plan.sectorGroup) || known(reel.sectorGroup)
    || known(ch?.sector) || known(chId) || canonicalSector(reel.sector || plan.sector || ch?.sector || '');
}

/** Boutefeux réels d'un poste → secteurs alimentés. */
export function boutefeusOfPost(post: any): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const bf = post?.sectorBoutefeus || {};
  Object.keys(bf).forEach(sec => {
    const raw = bf[sec];
    const m = normMat(typeof raw === 'string' ? raw : raw?.matricule);
    const s = canonicalSector(sec);
    if (!m || !s) return;
    const set = out.get(m) || new Set<string>();
    set.add(s);
    out.set(m, set);
  });
  return out;
}

const chantierIndex = new WeakMap<RhChantierRef[], Map<string, RhChantierRef>>();
const findChantier = (id: string, chantiers: RhChantierRef[]): RhChantierRef | undefined => {
  if (!id) return undefined;
  let idx = chantierIndex.get(chantiers);
  if (!idx) { idx = new Map(chantiers.map(c => [c.id, c])); chantierIndex.set(chantiers, idx); }
  return idx.get(id);
};

export const chantierLabel = (id: string, chantiers: RhChantierRef[]): string => {
  if (!id) return '';
  if (id.startsWith('stock_')) return `Stock ${id.slice(6).replace(/_/g, ' ')}`;
  return findChantier(id, chantiers)?.name || id;
};

const bump = (rec: Record<string, number>, key: string, by = 1) => { if (key) rec[key] = (rec[key] || 0) + by; };

/**
 * Calcule les totaux de chaque personne (ou d'une seule si `only` est donné) et, en option, le journal
 * poste par poste de `journalFor`.
 */
export function computeRh(
  docs: any[],
  opts: RhOptions,
  params: { only?: string; journalFor?: string } = {}
): { people: Map<string, RhPersonStats>; journal: RhJournalEntry[] } {
  const only = params.only ? normMat(params.only) : '';
  const jMat = params.journalFor ? normMat(params.journalFor) : '';
  const people = new Map<string, RhPersonStats>();
  const journal: RhJournalEntry[] = [];
  const planById = new Map<string, any>();
  (opts.planningSheets || []).forEach(s => { if (s?.id) planById.set(s.id, s); });

  // Ensembles de postes (date|poste) par personne et par rôle : un poste compte une fois par rôle.
  const roleShifts = new Map<string, Record<RhRole, Set<string>>>();
  const daySets = new Map<string, Set<string>>();
  const shiftSets = new Map<string, Set<string>>();
  /** Postes (date|poste) de travaux annexes autres que le boulonnage, par personne. */
  const annexShifts = new Map<string, Set<string>>();

  const P = (m: string): RhPersonStats | null => {
    if (!m || (only && m !== only)) return null;
    let s = people.get(m);
    if (!s) {
      s = emptyStats(m);
      people.set(m, s);
      roleShifts.set(m, { mineur: new Set(), aide: new Set(), boulonnage: new Set(), conducteur: new Set(), extraction: new Set(), maintenance: new Set(), chef: new Set(), boutefeu: new Set() });
    }
    return s;
  };
  const mark = (m: string, role: RhRole, shift: string) => { roleShifts.get(m)?.[role].add(shift); };
  // Postes au forage par personne : lignes comptées au mètre / lignes de creusement divers (porte du métrage)
  const drillShifts = new Map<string, Record<'mineur' | 'aide', { metrage: Set<string>; df: Set<string> }>>();
  const markDrill = (m: string, role: 'mineur' | 'aide', shift: string, inRatio: boolean) => {
    if (!drillShifts.has(m)) drillShifts.set(m, { mineur: { metrage: new Set(), df: new Set() }, aide: { metrage: new Set(), df: new Set() } });
    drillShifts.get(m)![role][inRatio ? 'metrage' : 'df'].add(shift);
  };

  docs.forEach(doc => {
    const date = registerDateOf(doc);
    if (!date) return;
    const planSheet = planById.get(planningIdForProductionDate(date));

    PRESENCE_POSTES.forEach(pk => {
      const post = doc?.postes?.[pk];
      if (!post) return;
      const shift = `${date}|${pk}`;
      const jLines: RhJournalLine[] = [];

      // Présence (source unique du Registre)
      realMatriculesOfPoste(post).forEach(m => {
        if (only && m !== only) return;
        P(m);
        (daySets.get(m) || daySets.set(m, new Set()).get(m)!).add(date);
        (shiftSets.get(m) || shiftSets.set(m, new Set()).get(m)!).add(shift);
      });

      // Forage : mineur et aide (même ligne pour les deux : chacun reçoit la ligne entière, déclarée et certifiée)
      (post.minage || []).forEach((row: any) => {
        const r = row?.reel || {};
        const plan = row?.plan || {};
        // Porte du métrage : un creusement divers (payé au devis) et une volée ratée valent 0 m
        const meters = countedRealMeters(row);
        const inRatio = countsInMeterRatios(row);
        const rounds = num(r.realRounds);
        const vr = r.volee_ratee === true;
        const place = () => [chantierLabel(str(r.chantierId || plan.chantierId), opts.chantiers), rowSectorOf(row, opts.chantiers)].filter(Boolean).join(' · ');
        // Journal certifié si une certification est active : on montre les mètres certifiés (sinon déclarés).
        const detailMeters = () => (opts.certifier ? (L ? L.metersCert : meters) : meters);
        const detail = () => (vr ? 'Volée ratée' : `${fmtNum(rounds, 0)} volée${rounds > 1 ? 's' : ''} · ${fmtNum(detailMeters(), 1)} m${!opts.certifier ? '' : L && !isProvisional(L.status) ? ' cert.' : ' (provisoire)'}`);
        // Certification de la ligne (multiplicateurs de son mois) ; sans certification, tout reste au déclaré.
        const L = opts.certifier ? opts.certifier.lineOf(row, date) : null;
        const fM = L ? L.meterFactor : 1;
        const anfo = num(r.anfo), tovex = num(r.tovex), amorces = num(r.amorces || r.ammorces);
        const theo = opts.theoOf ? opts.theoOf(row) : null;
        const counts = countsInYieldAverage(meters, rounds, vr);
        const bar = barOfRow(row);
        const chId = (L?.chantierId || str(r.chantierId || plan.chantierId)) || '—';
        // Provisoire = chantier pas encore mesuré par le géomètre ; sans certification, cette notion n'existe pas (0).
        const prov = L && isProvisional(L.status) ? meters : 0;
        const addDrill = (d: RhDrillStats & { m18: number; r18: number; m24: number; r24: number }) => {
          d.metersCert += meters * fM;
          d.anfo += anfo; d.tovex += tovex; d.amorces += amorces;
          d.anfoCert += anfo * (L ? L.anfoFactor : 1);
          d.tovexCert += tovex * (L ? L.tovexFactor : 1);
          d.amorcesCert += amorces * (L ? L.amorcesFactor : 1);
          if (inRatio) {
            d.ratioAnfo += anfo; d.ratioTovex += tovex;
            d.ratioAnfoCert += anfo * (L ? L.anfoFactor : 1); d.ratioTovexCert += tovex * (L ? L.tovexFactor : 1);
          }
          if (theo !== null) { d.theo += theo; d.knownAnfo += anfo; d.knownAnfoCert += anfo * (L ? L.anfoFactor : 1); }
          d.provisional += prov;
          if (counts) {
            if (bar === '2.4m') { d.m24 += meters; d.r24 += rounds; d.m24Cert += meters * fM; }
            else if (bar === '1.8m') { d.m18 += meters; d.r18 += rounds; d.m18Cert += meters * fM; }
            addToBarTotals(d.byBar, bar, meters, rounds);
            addToBarTotals(d.byBarCert, bar, meters * fM, rounds);
          }
          if (meters > 0) {
            const b = (d.byChantier[chId] = d.byChantier[chId] || { meters: 0, metersCert: 0, provisional: 0 });
            b.meters += meters; b.metersCert += meters * fM; b.provisional += prov;
          }
        };
        const miner = normMat(r.minerMatricule);
        const s1 = P(miner);
        if (s1) {
          const mi = s1.mineur;
          mark(miner, 'mineur', shift);
          markDrill(miner, 'mineur', shift, inRatio);
          mi.meters += meters; mi.rounds += rounds;
          if (vr) mi.vr++;
          addDrill(mi);
          if (miner === jMat) jLines.push({ role: 'mineur', label: 'Mineur', place: place(), detail: detail(), ...(vr ? { tone: 'vr' as const } : {}) });
        }
        const aide = normMat(r.assistantMatricule);
        const s2 = P(aide);
        if (s2) {
          mark(aide, 'aide', shift);
          markDrill(aide, 'aide', shift, inRatio);
          s2.aide.meters += meters; s2.aide.rounds += rounds;
          if (vr) s2.aide.vr++;
          addDrill(s2.aide);
          if (aide === jMat) jLines.push({ role: 'aide', label: 'Aide-mineur', place: place(), detail: detail(), ...(vr ? { tone: 'vr' as const } : {}) });
        }
      });

      // Travaux annexes : seuls le Boulonnage et le Soutènement comptent comme postes de boulonnage ; le sondage T28,
      // l'ancrage et les autres types sont comptés à part (jamais dans le minage ni dans le boulonnage).
      (post.boulonnage || []).forEach((row: any) => {
        const r = row?.reel || {};
        const plan = row?.plan || {};
        const annexType = readAnnexType({ type: r.type || plan.type });
        const place = () => [chantierLabel(str(r.chantierId || plan.chantierId), opts.chantiers), rowSectorOf(row, opts.chantiers)].filter(Boolean).join(' · ');
        if (annexType !== 'Boulonnage' && annexType !== 'Soutènement') {
          const sondage = annexType === 'Sondage T28' && r.volee_ratee !== true ? num(r.realMeters) : 0;
          const anchor = annexType === "Trou d'ancrage" ? num(r.anchorHoles) : 0;
          const detail = () => [annexType, sondage > 0 ? `${fmtNum(sondage, 1)} m` : '', anchor > 0 ? `${fmtNum(anchor, 0)} trous` : '',
            r.volee_ratee === true ? 'raté' : r.done === false ? 'non fait' : ''].filter(Boolean).join(' · ');
          [r.minerMatricule, r.assistantMatricule].forEach((raw, i) => {
            const m = normMat(raw);
            const s = P(m);
            if (!s) return;
            if (i === 1 && m === normMat(r.minerMatricule)) return;
            // Un poste compte une fois pour les travaux annexes, quel que soit le nombre de lignes.
            const set = annexShifts.get(m) || new Set<string>();
            if (!set.has(shift)) { set.add(shift); s.annexes.postes += 1; }
            annexShifts.set(m, set);
            s.annexes.lines += 1;
            s.annexes.sondageMeters += sondage;
            s.annexes.anchorHoles += anchor;
            if (m === jMat) jLines.push({ role: 'boulonnage', label: i === 0 ? annexType : `${annexType} (aide)`, place: place(), detail: detail() });
          });
          return;
        }
        const bolts = num(r.realBolts);
        const planned = num(plan.plannedBolts);
        // Le grillage saisi compte toujours (Gemini : un drapeau hasGrillage absent ne doit pas le perdre)
        const grill = num(r.grillageQuantity);
        const detail = () => `${fmtNum(bolts, 0)} boulon${bolts > 1 ? 's' : ''}${planned > 0 ? ` (prévu ${fmtNum(planned, 0)})` : ''}${grill > 0 ? ` · grillage ${fmtGrillage(grill)}` : ''}${r.done === false ? ' · non fait' : ''}`;
        [r.minerMatricule, r.assistantMatricule].forEach((raw, i) => {
          const m = normMat(raw);
          const s = P(m);
          if (!s) return;
          // Une ligne compte une fois par personne, même si elle est inscrite aux deux places.
          if (i === 1 && m === normMat(r.minerMatricule)) return;
          mark(m, 'boulonnage', shift);
          s.boulonnage.bolts += bolts; s.boulonnage.plannedBolts += planned; s.boulonnage.grillage += grill;
          if (m === jMat) jLines.push({ role: 'boulonnage', label: i === 0 ? TYPE_JOURNAL_LABEL[annexType] : `${TYPE_JOURNAL_LABEL[annexType]} (aide)`, place: place(), detail: detail() });
        });
      });

      // Déblayage
      (post.deblayage || []).forEach((row: any) => {
        const r = row?.reel || {};
        const plan = row?.plan || {};
        const m = normMat(r.driverMatricule);
        const s = P(m);
        if (!s) return;
        const vol = num(r.volumeEstimated);
        const godets = num(r.godets);
        const engin = str(r.engineCode).trim();
        mark(m, 'conducteur', shift);
        s.conducteur.volume += vol; s.conducteur.godets += godets;
        bump(s.conducteur.engines, engin);
        if (m === jMat) {
          const place = [engin, chantierLabel(str(r.chantierId || plan.chantierId), opts.chantiers), rowSectorOf(row, opts.chantiers)].filter(Boolean).join(' · ');
          jLines.push({ role: 'conducteur', label: 'Conducteur', place, detail: `${fmtNum(godets, 0)} godet${godets > 1 ? 's' : ''} · ${fmtNum(vol, 1)} m³` });
        }
      });

      // Extraction (treuil) : le résultat de l'équipe du poste
      (post.extraction || []).forEach((row: any) => {
        const r = row?.reel || {};
        const plan = row?.plan || {};
        const wagons = num(r.wagonsActual);
        const target = readWagonsTarget(plan.wagonsTarget) ?? readWagonsTarget(r.wagonsTarget) ?? opts.wagonsTargetFor(date);
        const place = str(plan.installationName || plan.chantierName || r.installationName || r.chantierName) || 'Extraction';
        const seen = new Set<string>();
        const members: Array<[unknown, 'treuilliste' | 'equipier']> = [
          [r.treuilliste || r.treuilliste1, 'treuilliste'],
          [r.equipier1, 'equipier'], [r.equipier2, 'equipier'], [r.equipier3, 'equipier'], [r.equipier4, 'equipier'],
        ];
        members.forEach(([raw, kind]) => {
          const m = normMat(raw);
          if (!m || seen.has(m)) return;
          seen.add(m);
          const s = P(m);
          if (!s) return;
          mark(m, 'extraction', shift);
          s.extraction.wagons += wagons; s.extraction.target += target;
          if (kind === 'treuilliste') s.extraction.asTreuilliste++; else s.extraction.asEquipier++;
          if (r.interposte === true) s.extraction.interposte++; // a travaillé l'inter-poste (+2 h)
          if (m === jMat) jLines.push({ role: 'extraction', label: kind === 'treuilliste' ? 'Treuilliste' : 'Équipier', place, detail: `${fmtNum(wagons, 0)} wagon${wagons > 1 ? 's' : ''} sur ${fmtNum(target, 0)}` });
        });
      });

      // Chef resté pendant l'inter-poste de l'extraction (case facultative : vide, ce n'est pas grave).
      // Décision de Yahya : il est compté présent CE poste et dans SON journal, seulement si son matricule y est.
      (post.extraction || []).forEach((row: any) => {
        const r = row?.reel || {};
        if (r.interposte !== true) return;
        const c = normMat(r.interposteChef);
        const s = c ? P(c) : null;
        if (!s) return;
        s.interposteChef++;
        mark(c, 'extraction', shift); // présence du poste (comme l'équipe)
        if (c === jMat) jLines.push({ role: 'extraction', label: 'Chef (inter-poste)', place: 'Extraction', detail: "est resté pour l'inter-poste (+2 h)" });
      });

      // Maintenance (brigade technique)
      (post.maintenance || []).forEach((row: any) => {
        const r = row?.reel || {};
        const m = normMat(r.agentMatricule);
        const s = P(m);
        if (!s) return;
        const hours = num(r.hoursSpent);
        const engin = str(r.engineCode).trim();
        mark(m, 'maintenance', shift);
        s.maintenance.hours += hours;
        bump(s.maintenance.engines, engin);
        if (m === jMat) {
          const what = str(r.workDescription).trim();
          jLines.push({ role: 'maintenance', label: str(r.roleLabel).trim() || 'Maintenance', place: engin || '—', detail: `${fmtNum(hours, 1)} h${what ? ` · ${what}` : ''}` });
        }
      });

      // Chefs : postes dirigés, forage et déblayage de leur périmètre, prévu de la veille sur le même périmètre
      chiefsOfPost(post).forEach((scope, m) => {
        const s = P(m);
        if (!s) return;
        mark(m, 'chef', shift);
        const inScope = (row: any) => scope === 'all' || scope.has(rowSectorOf(row, opts.chantiers));
        if (scope === 'all') bump(s.chef.sectors, 'Tout le poste'); else scope.forEach(sec => bump(s.chef.sectors, sec));
        let met = 0, metCert = 0, metProv = 0, vol = 0, planned = 0;
        const secOf = (row: any) => (scope === 'all' ? 'Tout le poste' : rowSectorOf(row, opts.chantiers));
        const bySec = (sec: string) => (s.chef.bySector[sec] = s.chef.bySector[sec] || { postes: 0, meters: 0, metersCert: 0, planned: 0 });
        const secTouched = new Set<string>();
        (post.minage || []).forEach((row: any) => {
          if (!inScope(row)) return;
          const m = countedRealMeters(row);
          const Lc = opts.certifier ? opts.certifier.lineOf(row, date) : null;
          const mc = m * (Lc ? Lc.meterFactor : 1);
          met += m; metCert += mc; if (Lc && isProvisional(Lc.status)) metProv += m;
          const b = bySec(secOf(row)); b.meters += m; b.metersCert += mc; secTouched.add(secOf(row));
        });
        (post.deblayage || []).forEach((row: any) => { if (inScope(row)) vol += num(row?.reel?.volumeEstimated); });
        // Prévu du chef : règles n°14, n°16 et porte du métrage (lib/plannedReassignment) — le registre scellé d'abord,
        // ligne par ligne (le prévu suit le chantier réalisé et son secteur ; une ligne vidée ne compte pas) ; sinon la fiche
        plannedLinesOfPoste(doc, planSheet, pk).forEach(line => {
          if (!inScope(line.sectorRow)) return;
          const pl = plannedMetersOfLine(line, opts.advances);
          planned += pl;
          const b = bySec(secOf(line.sectorRow)); b.planned += pl; secTouched.add(secOf(line.sectorRow));
        });
        // Un poste compte pour chaque secteur où il a été saisi chef (même sans forage ce jour-là).
        (scope === 'all' ? ['Tout le poste'] : Array.from(scope)).forEach(sec => secTouched.add(sec));
        secTouched.forEach(sec => { bySec(sec).postes += 1; });
        s.chef.meters += met; s.chef.metersCert += metCert; s.chef.volume += vol; s.chef.planned += planned;
        if (m === jMat) {
          const where = scope === 'all' ? 'Tout le poste' : Array.from(scope).join(', ');
          jLines.push({ role: 'chef', label: pk === 'poste1' && scope !== 'all' ? 'Responsable de secteur' : 'Chef de poste', place: where, detail: `${fmtNum(opts.certifier ? metCert : met, 1)} m forés${!opts.certifier ? '' : met <= 0 ? '' : metProv >= met - 0.0001 ? ' (provisoire)' : metProv > 0 ? ` cert. (dont ${fmtNum(metProv, 1)} m provisoires)` : ' cert.'}${planned > 0 ? ` sur ${fmtNum(planned, 1)} m prévus` : ''}` });
        }
      });

      // Boutefeux : secteurs alimentés (aucun métrage)
      boutefeusOfPost(post).forEach((sectors, m) => {
        const s = P(m);
        if (!s) return;
        mark(m, 'boutefeu', shift);
        sectors.forEach(sec => bump(s.boutefeu.sectors, sec));
        if (m === jMat) jLines.push({ role: 'boutefeu', label: 'Boutefeu', place: 'Alimentation des secteurs', detail: Array.from(sectors).join(', ') });
      });

      if (jMat && jLines.length) journal.push({ date, poste: pk, lines: jLines });
    });
  });

  people.forEach((s, m) => {
    s.days = daySets.get(m)?.size || 0;
    s.postes = shiftSets.get(m)?.size || 0;
    const rs = roleShifts.get(m)!;
    s.mineur.postes = rs.mineur.size; s.aide.postes = rs.aide.size; s.boulonnage.postes = rs.boulonnage.size;
    s.conducteur.postes = rs.conducteur.size; s.extraction.postes = rs.extraction.size; s.maintenance.postes = rs.maintenance.size;
    s.chef.postes = rs.chef.size; s.boutefeu.postes = rs.boutefeu.size;
    const ds = drillShifts.get(m);
    (['mineur', 'aide'] as const).forEach(role => {
      const met = ds?.[role].metrage || new Set<string>(), df = ds?.[role].df || new Set<string>();
      s[role].postesMetrage = met.size;
      s[role].postesMixtes = Array.from(df).filter(x => met.has(x)).length;
      s[role].postesDF = df.size - s[role].postesMixtes;
    });
  });

  journal.sort((a, b) => b.date.localeCompare(a.date) || b.poste.localeCompare(a.poste));
  return { people, journal };
}

/** Rôles exercés (au moins un poste), du plus fréquent au moins fréquent. */
export const rolesOf = (s: RhPersonStats | null | undefined): RhRole[] => {
  if (!s) return [];
  const order: RhRole[] = ['mineur', 'aide', 'boulonnage', 'conducteur', 'extraction', 'maintenance', 'chef', 'boutefeu'];
  // Le bloc « Boulonnage et travaux annexes » s'affiche aussi pour une personne qui n'a fait que des sondages, ancrages…
  const postesOf = (r: RhRole) => (r === 'boulonnage' ? s.boulonnage.postes + s.annexes.postes : s[r].postes);
  return order.filter(r => postesOf(r) > 0).sort((a, b) => postesOf(b) - postesOf(a));
};

export const pctOf = (real: number, plan: number): number | null => (plan > 0 ? (real / plan) * 100 : null);
export const perRound = (m: number, r: number): number | null => (r > 0 ? m / r : null);

/** Valeur qui sert à classer un rôle (même ordre que le podium), et le libellé de ce critère. */
export const ROLE_RANK_KEY: Partial<Record<RhRole, string>> = {
  mineur: 'mètres forés',
  aide: 'mètres assistés',
  boulonnage: 'boulons posés',
  conducteur: 'volume déblayé',
  extraction: 'taux de wagons',
  chef: 'réalisation du prévu',
};

/** Comparateur du classement d'un rôle (meilleur en premier). */
/** Comparateur d'un rôle. `cert` : classer sur les valeurs certifiées (mesures géométriques), comme celles affichées. */
export function roleComparator(role: RhRole, cert = false): ((a: RhPersonStats, b: RhPersonStats) => number) | null {
  const nullLast = (ra: number | null, rb: number | null) => (ra === null && rb !== null ? 1 : ra !== null && rb === null ? -1 : ra !== null && rb !== null ? rb - ra : 0);
  switch (role) {
    case 'mineur': return cert ? (a, b) => b.mineur.metersCert - a.mineur.metersCert || b.mineur.rounds - a.mineur.rounds : (a, b) => b.mineur.meters - a.mineur.meters || b.mineur.rounds - a.mineur.rounds;
    case 'aide': return cert ? (a, b) => b.aide.metersCert - a.aide.metersCert || b.aide.rounds - a.aide.rounds : (a, b) => b.aide.meters - a.aide.meters || b.aide.rounds - a.aide.rounds;
    case 'boulonnage': return (a, b) => b.boulonnage.bolts - a.boulonnage.bolts;
    case 'conducteur': return (a, b) => b.conducteur.volume - a.conducteur.volume || b.conducteur.godets - a.conducteur.godets;
    case 'extraction': return (a, b) => nullLast(pctOf(a.extraction.wagons, a.extraction.target), pctOf(b.extraction.wagons, b.extraction.target)) || b.extraction.wagons - a.extraction.wagons;
    case 'chef': {
      const m = (p: RhPersonStats) => (cert ? p.chef.metersCert : p.chef.meters);
      return (a, b) => nullLast(pctOf(m(a), a.chef.planned), pctOf(m(b), b.chef.planned)) || m(b) - m(a);
    }
    default: return null;
  }
}

/** Rang (1 = meilleur, ex æquo partagés) d'une personne parmi celles du même rôle. */
export function rankInRole(people: Map<string, RhPersonStats>, role: RhRole, matricule: string, cert = false): { rank: number; total: number } | null {
  const cmp = roleComparator(role, cert);
  const me = people.get(normMat(matricule));
  if (!cmp || !me || me[role].postes === 0) return null;
  const list = Array.from(people.values()).filter(p => p[role].postes > 0);
  const better = list.filter(p => cmp(p, me) < 0).length;
  return { rank: better + 1, total: list.length };
}

/** Somme de plusieurs cumuls par barre. */
export function mergeBars(maps: BarTotalsMap[]): BarTotalsMap {
  const out: BarTotalsMap = {};
  maps.forEach(m => Object.entries(m || {}).forEach(([b, v]) => addToBarTotals(out, b as any, (v as any).meters, (v as any).rounds)));
  return out;
}

/** Repère de l'ensemble des personnes du même rôle (totaux cumulés, jamais une moyenne de moyennes). */
export function teamOfRole(people: Map<string, RhPersonStats>, role: RhRole) {
  const list = Array.from(people.values()).filter(p => p[role].postes > 0);
  const sum = (f: (p: RhPersonStats) => number) => list.reduce((a, p) => a + f(p), 0);
  return {
    count: list.length,
    postes: sum(p => p[role].postes),
    m18: sum(p => p.mineur.m18), r18: sum(p => p.mineur.r18), m24: sum(p => p.mineur.m24), r24: sum(p => p.mineur.r24),
    byBar: mergeBars(list.map(p => p.mineur.byBar)), byBarCert: mergeBars(list.map(p => p.mineur.byBarCert)),
    sondageMeters: sum(p => p.annexes.sondageMeters), anchorHoles: sum(p => p.annexes.anchorHoles),
    minerMeters: sum(p => p.mineur.meters), minerAnfo: sum(p => p.mineur.anfo), minerRatioAnfo: sum(p => p.mineur.ratioAnfo),
    aideMeters: sum(p => p.aide.meters),
    // Base de « mètres par poste » de l'aide : postes avec au moins une ligne comptée au mètre (jamais un poste de DF seul)
    aidePostesMetrage: sum(p => p.aide.postesMetrage),
    // Mêmes repères en certifié (mesures géométriques + consommation réelle).
    m18Cert: sum(p => p.mineur.m18Cert), m24Cert: sum(p => p.mineur.m24Cert),
    minerMetersCert: sum(p => p.mineur.metersCert), minerAnfoCert: sum(p => p.mineur.anfoCert), minerRatioAnfoCert: sum(p => p.mineur.ratioAnfoCert),
    aideMetersCert: sum(p => p.aide.metersCert), chefMetersCert: sum(p => p.chef.metersCert),
    bolts: sum(p => p.boulonnage.bolts), plannedBolts: sum(p => p.boulonnage.plannedBolts),
    volume: sum(p => p.conducteur.volume),
    wagons: sum(p => p.extraction.wagons), target: sum(p => p.extraction.target),
    chefMeters: sum(p => p.chef.meters), chefPlanned: sum(p => p.chef.planned),
  };
}
