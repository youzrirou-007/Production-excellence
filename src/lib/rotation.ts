import { format, addDays, startOfWeek } from 'date-fns';

/**
 * Rotation hebdomadaire des postes — logique pure (aucun accès Firestore ici).
 *
 * Règles métier :
 *  - le cycle des équipes de production est Poste 1 → Poste 2 → Poste 3 → Poste 1 ;
 *  - la rotation COMMENCE LE LUNDI : on la valide le vendredi / samedi / dimanche, mais les fiches
 *    du personnel ne changent de poste que le lundi (voir lib/applyDueRotation.ts) ;
 *  - mécaniciens, électriciens, chaudronniers et boutefeux ne tournent pas automatiquement :
 *    ils restent dans leur poste et c'est le secrétariat qui les déplace à la main ;
 *  - ils font partie du « PARC HYDROMINES » (hors secteur) avec toute personne dont le secteur
 *    n'est ni Imiter 1, ni Imiter 2, ni Imiter Est.
 */

export type Poste = 'Poste 1' | 'Poste 2' | 'Poste 3';
export const POSTES: Poste[] = ['Poste 1', 'Poste 2', 'Poste 3'];

/** Mêmes horaires que Production et Planning. */
export const POSTE_HOURS: Record<Poste, string> = {
  'Poste 1': '07h – 14h',
  'Poste 2': '15h – 22h',
  'Poste 3': '23h – 06h',
};

export const ROTATION_CYCLE: Record<Poste, Poste> = {
  'Poste 1': 'Poste 2',
  'Poste 2': 'Poste 3',
  'Poste 3': 'Poste 1',
};

export const isPoste = (v: unknown): v is Poste => v === 'Poste 1' || v === 'Poste 2' || v === 'Poste 3';

export const getNextPost = (current: string): Poste => (ROTATION_CYCLE as Record<string, Poste>)[current] || 'Poste 1';

/** Fonctions qui suivent le cycle +1 par défaut. */
export const AUTO_ROTATE_FUNCTIONS = ['CHEF', 'MINEUR', 'AIDE_MINEUR', 'CONDUCTEUR_ENGIN', 'TREUILLISTE', 'OUVRIER', 'POMPISTE'];
/** Fonctions du Parc Hydromines : elles gardent leur poste, déplacées à la main. */
export const PARC_FUNCTIONS = ['MECANICIEN', 'ELECTRICIEN', 'CHAUDRONNIER', 'BOUTEFEU'];
/** Toutes les fonctions gérées par la page de rotation. */
export const ROTATION_FUNCTIONS = [...AUTO_ROTATE_FUNCTIONS, ...PARC_FUNCTIONS];

/** Poste proposé par défaut pour la semaine suivante. */
export const defaultNextPost = (fonction: string, currentPost?: string): Poste => {
  if (AUTO_ROTATE_FUNCTIONS.includes(fonction)) return getNextPost(currentPost || '');
  return isPoste(currentPost) ? currentPost : 'Poste 1';
};

export const ROTATION_SECTORS = ['Imiter 1', 'Imiter 2', 'Imiter Est'] as const;
export type RotationSector = (typeof ROTATION_SECTORS)[number];

/** Imiter Est inclut le Bure (ce n'est pas un secteur à part). « Autre » = hors secteur → PARC. */
export const normalizeSector = (sec?: string): RotationSector | 'Autre' => {
  if (!sec) return 'Autre';
  const s = sec.toLowerCase();
  if (s.includes('imiter 2')) return 'Imiter 2';
  if (s.includes('imiter 1')) return 'Imiter 1';
  if (s.includes('imiter est') || s.includes('bure')) return 'Imiter Est';
  return 'Autre';
};

export const ROLE_LABELS: Record<string, string> = {
  RESPONSABLE_CHANTIER: 'Responsable de chantiers',
  SECRETAIRE_CHANTIER: 'Secrétaire de chantiers',
  MAGASINIER: 'Magasinier',
  CHEF: 'Chef de poste',
  BOUTEFEU: 'Boutefeu',
  MINEUR: 'Mineur',
  TREUILLISTE: 'Treuilliste',
  CONDUCTEUR_ENGIN: "Conducteur d'engins",
  MECANICIEN: 'Mécanicien',
  AIDE_MINEUR: 'Aide-mineur',
  CHAUDRONNIER: 'Chaudronnier',
  ELECTRICIEN: 'Électricien',
  OUVRIER: 'Ouvrier',
  POMPISTE: 'Pompiste',
};
export const getRoleLabel = (roleId: string) => ROLE_LABELS[roleId] || roleId;

/** « 1 personne » / « 3 personnes » (accord correct, jamais « personne(s) »). */
export const plural = (n: number, one: string, many: string = one + 's'): string => `${n} ${n > 1 ? many : one}`;

/* ───────────────────────────── Dates (la rotation commence le lundi) ───────────────────────────── */

/** Date locale « yyyy-MM-dd » d'un instant (ms). */
export const localDateStr = (ms: number): string => format(new Date(ms), 'yyyy-MM-dd');

/** Lundi de la semaine qui contient cet instant (le lundi lui-même si on est lundi). */
export const mondayOnOrBefore = (ms: number): string => localDateStr(startOfWeek(new Date(ms), { weekStartsOn: 1 }).getTime());

/** Premier lundi STRICTEMENT après cet instant. */
export const mondayAfter = (ms: number): string => localDateStr(addDays(startOfWeek(new Date(ms), { weekStartsOn: 1 }), 7).getTime());

/**
 * Lundi dont la rotation doit être validée MAINTENANT, ou null si ce n'est pas le moment.
 * Samedi / dimanche → le lundi qui vient ; lundi → aujourd'hui (rattrapage si rien n'a été validé).
 */
export const rotationDueMonday = (nowMs: number): string | null => {
  const dow = new Date(nowMs).getDay();
  if (dow === 6 || dow === 0) return mondayAfter(nowMs);
  if (dow === 1) return localDateStr(nowMs);
  return null;
};

/** Compat : prochain lundi à partir d'une date (par défaut maintenant). */
export const getUpcomingMonday = (refDate: Date = new Date()): string => mondayAfter(refDate.getTime());

/** Compat : samedi courant ou prochain. */
export const getUpcomingSaturday = (refDate: Date = new Date()): string => {
  const diff = (6 - refDate.getDay() + 7) % 7;
  return format(addDays(refDate, diff), 'yyyy-MM-dd');
};

export const isDateStr = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** 2026-11-09 → 09/11/2026 */
export const dateFr = (s: string): string => (isDateStr(s) ? s.split('-').reverse().join('/') : s || '');

/** 2026-11-09 → lundi 9 novembre 2026 */
export const dateLongFr = (s: string): string => {
  if (!isDateStr(s)) return s || '';
  const [y, m, d] = s.split('-').map(Number);
  return new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, d)));
};

/** Horodatage ISO → « 07/11/2026 à 15:09 » (heure locale du PC, appliquée à un instant déjà serveur). */
export const dateTimeFr = (iso: string): string => {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} à ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/* ───────────────────────────── Modèle ───────────────────────────── */

export interface PersonLite {
  id: string;
  matricule: string;
  nom: string;
  prenom: string;
  fonction: string;
  sector: string;
  currentPost?: string;
}

export interface PumpingPoint {
  id: string;
  sector: string;
  label: string;
}

/** Points de pompage connus au départ (modifiables ensuite dans Administration). */
export const DEFAULT_PUMPING_POINTS: PumpingPoint[] = [
  { id: 'imiter-1-pompage', sector: 'Imiter 1', label: 'Pompage' },
  { id: 'imiter-2-niveau-300', sector: 'Imiter 2', label: 'Niveau 300' },
  { id: 'imiter-2-niveau-1070', sector: 'Imiter 2', label: 'Niveau 1070' },
];

export const DEFAULT_ENGINES = ['ST2D 1', 'ST2D 3', 'ST2D 4', 'ST2D 5', 'ST2D 6', 'ST2G'];

/** Réglages utiles à la rotation, lus dans settings/platform. */
export interface RotationConfig {
  engines: string[];
  /** engin → secteur (vide tant que rien n'est rattaché : tous les engins sont alors proposés). */
  engineSectors: Record<string, string>;
  pumpingPoints: PumpingPoint[];
}

const isPumpingPoint = (p: any): p is PumpingPoint =>
  !!p && typeof p.id === 'string' && typeof p.sector === 'string' && typeof p.label === 'string' && p.id !== '' && p.label.trim() !== '';

export const rotationConfigFromSettings = (settings: any): RotationConfig => {
  const engines = Array.isArray(settings?.engines) ? (settings.engines as unknown[]).filter((e): e is string => typeof e === 'string' && e.trim() !== '') : DEFAULT_ENGINES;
  const rawMap = settings?.engineSectors && typeof settings.engineSectors === 'object' ? settings.engineSectors : {};
  const engineSectors: Record<string, string> = {};
  Object.keys(rawMap).forEach(k => { if (typeof rawMap[k] === 'string' && rawMap[k]) engineSectors[k] = rawMap[k]; });
  const pts = Array.isArray(settings?.pumpingPoints) ? (settings.pumpingPoints as unknown[]).filter(isPumpingPoint) : DEFAULT_PUMPING_POINTS;
  return { engines, engineSectors, pumpingPoints: pts };
};

/** true dès qu'au moins un engin est rattaché à un secteur : le choix devient alors strict. */
export const enginesAreConfigured = (config: RotationConfig): boolean =>
  config.engines.some(e => !!config.engineSectors[e]);

/** Choix de la semaine (tout ce qui s'enregistre dans le brouillon puis dans l'historique). */
export interface WeekPlan {
  /** id fiche → poste de la semaine ('' = sans poste). */
  posts: Record<string, Poste | ''>;
  /** id conducteur → engin. */
  engines: Record<string, string>;
  /** id pompiste → id du point de pompage (choix explicite ; sinon répartition automatique). */
  pumps: Record<string, string>;
  /** Poste de l'équipe d'extraction du BURE N340 (toujours en Imiter Est). */
  extractionPost: Poste;
  /** Poste de l'équipe « pompage et extraction contre-puits » (un seul poste par semaine). */
  contrePuitsPost: Poste;
  /** Emplacement de l'équipe contre-puits cette semaine : id d'un ContrePuitsSite ('' = le premier). */
  contrePuitsSite: string;
}

export const emptyPlan = (): WeekPlan => ({
  posts: {}, engines: {}, pumps: {}, extractionPost: 'Poste 1', contrePuitsPost: 'Poste 1', contrePuitsSite: '',
});

/** Équipes spéciales : treuillistes et ouvriers, reconnus par leur secteur dans la fiche du personnel. */
export const BURE_SECTOR: RotationSector = 'Imiter Est';
export const CONTRE_PUITS_SECTOR: RotationSector = 'Imiter 2';
export const isTeamFunction = (fonction: string): boolean => fonction === 'TREUILLISTE' || fonction === 'OUVRIER';

/** Membres de l'équipe d'extraction du BURE N340 (secteur Imiter Est). */
export const isBureMember = (p: Pick<PersonLite, 'fonction' | 'sector'>): boolean =>
  isTeamFunction(p.fonction) && normalizeSector(p.sector) === BURE_SECTOR;

/** Membres de l'équipe contre-puits (secteur Imiter 2). */
export const isContrePuitsMember = (p: Pick<PersonLite, 'fonction' | 'sector'>): boolean =>
  isTeamFunction(p.fonction) && normalizeSector(p.sector) === CONTRE_PUITS_SECTOR;

/** Emplacement possible de l'équipe contre-puits : un point de pompage d'Imiter 2, ou Imiter Est. */
export interface ContrePuitsSite { id: string; sector: RotationSector; label: string }
export const IMITER_EST_SITE_ID = 'imiter-est';

export const toPersonLite = (e: any): PersonLite => ({
  id: String(e.id),
  matricule: String(e.matricule ?? ''),
  nom: String(e.nom ?? ''),
  prenom: String(e.prenom ?? ''),
  fonction: String(e.fonction ?? ''),
  sector: String(e.sector ?? ''),
  currentPost: typeof e.currentPost === 'string' ? e.currentPost : '',
});

export const personName = (p: Pick<PersonLite, 'nom' | 'prenom'>): string => `${p.nom || ''} ${p.prenom || ''}`.trim() || '—';

const byName = (a: PersonLite, b: PersonLite) =>
  (a.nom || '').localeCompare(b.nom || '', 'fr', { sensitivity: 'base' }) ||
  (a.prenom || '').localeCompare(b.prenom || '', 'fr', { sensitivity: 'base' }) ||
  (a.matricule || '').localeCompare(b.matricule || '', 'fr');

/** Poste effectif d'une personne dans le plan (retombe sur le défaut si absente du plan). */
export const postOf = (p: PersonLite, plan: WeekPlan): Poste | '' => {
  const v = plan.posts[p.id];
  return v !== undefined ? v : defaultNextPost(p.fonction, p.currentPost);
};

/* ───────────────────────────── Tableau (vue calculée) ───────────────────────────── */

export interface PumpSlot { point: PumpingPoint; pompiste?: PersonLite }

export interface CellData {
  chefs: PersonLite[];
  /** Mineurs et aides mineurs : deux listes indépendantes (aucun binôme). */
  mineurs: PersonLite[];
  aides: PersonLite[];
  conducteurs: { person: PersonLite; engine: string }[];
  pompage: PumpSlot[];
  pompistesSansPoint: PersonLite[];
  /** Équipe d'extraction du BURE N340 : Imiter Est, au poste choisi (treuilliste en tête). null = pas dans cette case. */
  bure: PersonLite[] | null;
  /** Équipe contre-puits : dans la case du poste et de l'emplacement choisis (treuilliste en tête). null = pas dans cette case. */
  contrePuits: { site: string; people: PersonLite[] } | null;
  /** Toute autre personne de ce secteur / poste (ex. ouvrier hors équipe) — jamais masquée. */
  autres: PersonLite[];
  count: number;
}

export interface SectorBoard { sector: RotationSector; cells: Record<Poste, CellData> }

export interface ParcCell {
  mecaniciens: PersonLite[];
  electriciens: PersonLite[];
  chaudronniers: PersonLite[];
  boutefeux: PersonLite[];
  /** Hors secteur sans fonction « parc » (secteur « Non assigné », « Atelier / Surface », vide…). */
  autres: PersonLite[];
  count: number;
}

export interface Board {
  sectors: SectorBoard[];
  parc: Record<Poste, ParcCell>;
  /** Personnes sans poste cette semaine. */
  sansPoste: PersonLite[];
  totalPeople: number;
  /** Personnes affichées quelque part sur le tableau (doit égaler totalPeople − sansPoste). */
  totalListed: number;
}

const emptyCell = (): CellData => ({
  chefs: [], mineurs: [], aides: [], conducteurs: [], pompage: [], pompistesSansPoint: [], bure: null, contrePuits: null, autres: [], count: 0,
});
const emptyParc = (): ParcCell => ({ mecaniciens: [], electriciens: [], chaudronniers: [], boutefeux: [], autres: [], count: 0 });

/** Points de pompage d'un secteur (ordre de configuration). */
export const pumpingPointsOf = (sector: string, config: RotationConfig): PumpingPoint[] =>
  config.pumpingPoints.filter(p => normalizeSector(p.sector) === sector);

/** Répartit les pompistes d'un secteur/poste sur les points : choix explicite d'abord, puis ordre alphabétique. */
export const resolvePumping = (
  pompistes: PersonLite[], points: PumpingPoint[], explicit: Record<string, string>,
): { slots: PumpSlot[]; sansPoint: PersonLite[] } => {
  const sorted = [...pompistes].sort(byName);
  const used = new Set<string>();
  const byPoint = new Map<string, PersonLite>();
  const rest: PersonLite[] = [];
  sorted.forEach(p => {
    const want = explicit[p.id];
    if (want && points.some(pt => pt.id === want) && !used.has(want)) { used.add(want); byPoint.set(want, p); } else { rest.push(p); }
  });
  const sansPoint: PersonLite[] = [];
  rest.forEach(p => {
    const free = points.find(pt => !used.has(pt.id));
    if (free) { used.add(free.id); byPoint.set(free.id, p); } else { sansPoint.push(p); }
  });
  return { slots: points.map(point => ({ point, pompiste: byPoint.get(point.id) })), sansPoint };
};

/** Emplacements possibles de l'équipe contre-puits : points de pompage d'Imiter 2 (réglages) puis Imiter Est. */
export const contrePuitsSitesOf = (config: RotationConfig): ContrePuitsSite[] => [
  ...pumpingPointsOf(CONTRE_PUITS_SECTOR, config).map(p => ({ id: p.id, sector: CONTRE_PUITS_SECTOR, label: p.label })),
  { id: IMITER_EST_SITE_ID, sector: 'Imiter Est' as RotationSector, label: 'Imiter Est' },
];

/** Emplacement choisi (le premier de la liste si le choix est vide ou n'existe plus). */
export const resolveContrePuitsSite = (plan: Pick<WeekPlan, 'contrePuitsSite'>, config: RotationConfig): ContrePuitsSite => {
  const sites = contrePuitsSitesOf(config);
  return sites.find(s => s.id === plan.contrePuitsSite) || sites[0];
};

/** Treuillistes d'abord, puis ouvriers ; alphabétique dans chaque groupe. */
const sortTeam = (list: PersonLite[]): PersonLite[] =>
  [...list].sort((a, b) => (a.fonction === 'TREUILLISTE' ? 0 : 1) - (b.fonction === 'TREUILLISTE' ? 0 : 1) || byName(a, b));

export const buildBoard = (people: PersonLite[], plan: WeekPlan, config: RotationConfig): Board => {
  const sectors: SectorBoard[] = ROTATION_SECTORS.map(sector => ({
    sector,
    cells: { 'Poste 1': emptyCell(), 'Poste 2': emptyCell(), 'Poste 3': emptyCell() },
  }));
  const parc: Record<Poste, ParcCell> = { 'Poste 1': emptyParc(), 'Poste 2': emptyParc(), 'Poste 3': emptyParc() };
  const sansPoste: PersonLite[] = [];

  const cpSite = resolveContrePuitsSite(plan, config);

  // Regroupe par secteur / poste
  type Bucket = { chefs: PersonLite[]; mineurs: PersonLite[]; aides: PersonLite[]; conducteurs: PersonLite[]; pompistes: PersonLite[]; bure: PersonLite[]; contrePuits: PersonLite[]; autres: PersonLite[] };
  const buckets = new Map<string, Bucket>();
  const bucketOf = (sector: string, post: Poste): Bucket => {
    const k = `${sector}|${post}`;
    let b = buckets.get(k);
    if (!b) { b = { chefs: [], mineurs: [], aides: [], conducteurs: [], pompistes: [], bure: [], contrePuits: [], autres: [] }; buckets.set(k, b); }
    return b;
  };

  [...people].sort(byName).forEach(p => {
    const post = postOf(p, plan);
    if (!post) { sansPoste.push(p); return; }
    if (PARC_FUNCTIONS.includes(p.fonction)) {
      const c = parc[post];
      if (p.fonction === 'MECANICIEN') c.mecaniciens.push(p);
      else if (p.fonction === 'ELECTRICIEN') c.electriciens.push(p);
      else if (p.fonction === 'CHAUDRONNIER') c.chaudronniers.push(p);
      else c.boutefeux.push(p);
      c.count += 1;
      return;
    }
    const sec = normalizeSector(p.sector);
    if (sec === 'Autre') { parc[post].autres.push(p); parc[post].count += 1; return; }
    const b = bucketOf(sec, post);
    switch (p.fonction) {
      case 'CHEF': b.chefs.push(p); break;
      case 'MINEUR': b.mineurs.push(p); break;
      case 'AIDE_MINEUR': b.aides.push(p); break;
      case 'CONDUCTEUR_ENGIN': b.conducteurs.push(p); break;
      case 'POMPISTE': b.pompistes.push(p); break;
      case 'TREUILLISTE':
      case 'OUVRIER':
        if (sec === BURE_SECTOR && post === plan.extractionPost) b.bure.push(p);
        // l'équipe contre-puits s'affiche dans le secteur de l'emplacement choisi, quel que soit le secteur de sa fiche
        else if (sec === CONTRE_PUITS_SECTOR && post === plan.contrePuitsPost) bucketOf(cpSite.sector, post).contrePuits.push(p);
        else b.autres.push(p);
        break;
      default: b.autres.push(p);
    }
  });

  sectors.forEach(sb => {
    POSTES.forEach(post => {
      const b = buckets.get(`${sb.sector}|${post}`);
      const cell = sb.cells[post];
      const bureHere = sb.sector === BURE_SECTOR && post === plan.extractionPost;
      const cpHere = sb.sector === cpSite.sector && post === plan.contrePuitsPost;
      if (!b) {
        // Case vide : on affiche tout de même les points de pompage du secteur et les équipes prévues ici.
        cell.pompage = pumpingPointsOf(sb.sector, config).map(point => ({ point }));
        if (bureHere) cell.bure = [];
        if (cpHere) cell.contrePuits = { site: cpSite.label, people: [] };
        return;
      }
      cell.chefs = b.chefs;
      cell.mineurs = [...b.mineurs].sort(byName);
      cell.aides = [...b.aides].sort(byName);
      cell.conducteurs = b.conducteurs.map(person => ({ person, engine: plan.engines[person.id] || '' }));
      const pump = resolvePumping(b.pompistes, pumpingPointsOf(sb.sector, config), plan.pumps);
      cell.pompage = pump.slots;
      cell.pompistesSansPoint = pump.sansPoint;
      cell.bure = bureHere ? sortTeam(b.bure) : null;
      cell.contrePuits = cpHere ? { site: cpSite.label, people: sortTeam(b.contrePuits) } : null;
      cell.autres = b.autres;
      cell.count = b.chefs.length + b.mineurs.length + b.aides.length + b.conducteurs.length + b.pompistes.length
        + b.bure.length + b.contrePuits.length + b.autres.length;
    });
  });

  let listed = 0;
  sectors.forEach(sb => POSTES.forEach(po => { listed += sb.cells[po].count; }));
  POSTES.forEach(po => { listed += parc[po].count; });
  return { sectors, parc, sansPoste, totalPeople: people.length, totalListed: listed };
};

/* ───────────────────────────── Engins, pompage, aides : choix proposés ───────────────────────────── */

/** Engins déjà pris par un AUTRE conducteur au même poste (tous secteurs confondus). */
const enginesTakenByOthers = (person: PersonLite, post: Poste, people: PersonLite[], plan: WeekPlan): Set<string> => {
  const taken = new Set<string>();
  people.forEach(o => {
    if (o.id === person.id || o.fonction !== 'CONDUCTEUR_ENGIN') return;
    if (postOf(o, plan) !== post) return;
    const e = plan.engines[o.id];
    if (e) taken.add(e);
  });
  return taken;
};

/** Engins du secteur du conducteur (si les engins sont rattachés) moins ceux déjà pris au même poste : le conflit est impossible. */
export const engineOptionsFor = (person: PersonLite, people: PersonLite[], plan: WeekPlan, config: RotationConfig): string[] => {
  const post = postOf(person, plan);
  if (!post) return [];
  const sector = normalizeSector(person.sector);
  const strict = enginesAreConfigured(config);
  const allowed = strict ? config.engines.filter(e => normalizeSector(config.engineSectors[e] || '') === sector) : config.engines;
  const taken = enginesTakenByOthers(person, post, people, plan);
  return allowed.filter(e => !taken.has(e));
};

/** Cet engin est-il autorisé pour ce secteur ? (faux si l'engin a été déplacé dans les réglages depuis la saisie) */
export const engineAllowedInSector = (engine: string, sector: string, config: RotationConfig): boolean => {
  if (!engine) return true;
  if (!config.engines.includes(engine)) return false;
  if (!enginesAreConfigured(config)) return true;
  return normalizeSector(config.engineSectors[engine] || '') === normalizeSector(sector);
};

/** Points de pompage libres pour ce pompiste (ceux pris explicitement par un autre au même poste sont retirés). */
export const pumpOptionsFor = (person: PersonLite, people: PersonLite[], plan: WeekPlan, config: RotationConfig): PumpingPoint[] => {
  const post = postOf(person, plan);
  const sector = normalizeSector(person.sector);
  if (!post || sector === 'Autre') return [];
  const points = pumpingPointsOf(sector, config);
  const takenExplicit = new Set<string>();
  people.forEach(o => {
    if (o.id === person.id || o.fonction !== 'POMPISTE' || postOf(o, plan) !== post || normalizeSector(o.sector) !== sector) return;
    const w = plan.pumps[o.id];
    if (w) takenExplicit.add(w);
  });
  return points.filter(pt => !takenExplicit.has(pt.id));
};

/**
 * Applique un changement de poste à des personnes et nettoie les choix devenus faux
 * (engin, point de pompage) pour qu'aucun ancien choix ne « suive » la personne dans son nouveau poste.
 */
export const applyPostChange = (plan: WeekPlan, ids: string[], post: Poste | ''): WeekPlan => {
  const next: WeekPlan = { ...plan, posts: { ...plan.posts }, engines: { ...plan.engines }, pumps: { ...plan.pumps } };
  ids.forEach(id => {
    if (next.posts[id] === post) return;
    next.posts[id] = post;
    delete next.engines[id];
    delete next.pumps[id];
  });
  return next;
};

/* ───────────────────────────── Points à contrôler (non bloquants) ───────────────────────────── */

export interface RotationWarning { key: string; text: string }

export const rotationWarnings = (board: Board, people: PersonLite[], plan: WeekPlan, config: RotationConfig): RotationWarning[] => {
  const out: RotationWarning[] = [];
  if (board.sansPoste.length > 0) {
    out.push({ key: 'sans-poste', text: `${plural(board.sansPoste.length, 'personne')} sans poste cette semaine : ${board.sansPoste.map(personName).join(', ')}.` });
  }
  board.sectors.forEach(sb => POSTES.forEach(po => {
    const c = sb.cells[po];
    if (c.count > 0 && c.chefs.length === 0) out.push({ key: `chef-${sb.sector}-${po}`, text: `${sb.sector} · ${po} : aucun chef de poste.` });
  }));
  // Équipes spéciales : tout membre hors du poste choisi apparaît dans « Autres » → on le signale
  const bureAway = people.filter(p => isBureMember(p) && postOf(p, plan) && postOf(p, plan) !== plan.extractionPost);
  if (bureAway.length > 0) out.push({ key: 'bure-hors-poste', text: `Équipe d'extraction BURE N340 : ${plural(bureAway.length, 'membre')} hors du ${plan.extractionPost} choisi (affiché${bureAway.length > 1 ? 's' : ''} dans « Autres »).` });
  const cpAway = people.filter(p => isContrePuitsMember(p) && postOf(p, plan) && postOf(p, plan) !== plan.contrePuitsPost);
  if (cpAway.length > 0) out.push({ key: 'cp-hors-poste', text: `Équipe contre-puits : ${plural(cpAway.length, 'membre')} hors du ${plan.contrePuitsPost} choisi (affiché${cpAway.length > 1 ? 's' : ''} dans « Autres »).` });
  if (plan.contrePuitsSite && !contrePuitsSitesOf(config).some(s => s.id === plan.contrePuitsSite)) {
    out.push({ key: 'cp-site', text: `Équipe contre-puits : l'emplacement enregistré n'existe plus, « ${resolveContrePuitsSite(plan, config).label} » est utilisé.` });
  }
  let sansPoint = 0;
  board.sectors.forEach(sb => POSTES.forEach(po => { sansPoint += sb.cells[po].pompistesSansPoint.length; }));
  if (sansPoint > 0) out.push({ key: 'sans-point', text: `${plural(sansPoint, 'pompiste')} sans point de pompage : ajoutez un point dans Administration ou changez son poste.` });
  const horsSecteur = POSTES.reduce((n, po) => n + board.parc[po].autres.length, 0);
  if (horsSecteur > 0) out.push({ key: 'hors-secteur', text: `${plural(horsSecteur, 'personne')} hors secteur affichée${horsSecteur > 1 ? 's' : ''} dans le Parc Hydromines (secteur à vérifier dans ${horsSecteur > 1 ? 'leur fiche' : 'sa fiche'}).` });
  // Engins : doublons au même poste ou engin déplacé hors du secteur
  const seen = new Map<string, string>();
  people.forEach(p => {
    if (p.fonction !== 'CONDUCTEUR_ENGIN') return;
    const post = postOf(p, plan);
    const e = plan.engines[p.id];
    if (!post || !e) return;
    const k = `${post}|${e}`;
    if (seen.has(k)) out.push({ key: `dup-${k}`, text: `Engin ${e} attribué à deux conducteurs en ${post}.` });
    seen.set(k, p.id);
    if (!engineAllowedInSector(e, p.sector, config)) out.push({ key: `eng-${p.id}`, text: `${personName(p)} : l'engin ${e} n'est plus rattaché à son secteur (Administration).` });
  });
  if (!enginesAreConfigured(config) && config.engines.length > 0) {
    out.push({ key: 'engines-unconfigured', text: "Aucun engin n'est rattaché à un secteur : tous les engins sont proposés. Rattachez-les dans Administration pour éviter les erreurs." });
  } else if (enginesAreConfigured(config)) {
    const orphan = config.engines.filter(e => !config.engineSectors[e]);
    if (orphan.length > 0) out.push({ key: 'engines-orphan', text: `${orphan.length > 1 ? 'Engins sans secteur, donc non proposés' : 'Engin sans secteur, donc non proposé'} : ${orphan.join(', ')} (Administration).` });
  }
  return out;
};

/** Compteurs par poste pour l'équilibrage (tous secteurs). */
export const tallyByPost = (people: PersonLite[], plan: WeekPlan) => {
  const t: Record<Poste, { total: number; chefs: number; mineurs: number; aides: number; conducteurs: number; pompistes: number }> = {
    'Poste 1': { total: 0, chefs: 0, mineurs: 0, aides: 0, conducteurs: 0, pompistes: 0 },
    'Poste 2': { total: 0, chefs: 0, mineurs: 0, aides: 0, conducteurs: 0, pompistes: 0 },
    'Poste 3': { total: 0, chefs: 0, mineurs: 0, aides: 0, conducteurs: 0, pompistes: 0 },
  };
  people.forEach(p => {
    const po = postOf(p, plan);
    if (!po) return;
    t[po].total += 1;
    if (p.fonction === 'CHEF') t[po].chefs += 1;
    if (p.fonction === 'MINEUR') t[po].mineurs += 1;
    if (p.fonction === 'AIDE_MINEUR') t[po].aides += 1;
    if (p.fonction === 'CONDUCTEUR_ENGIN') t[po].conducteurs += 1;
    if (p.fonction === 'POMPISTE') t[po].pompistes += 1;
  });
  return t;
};

/** Retire les clés vides / undefined avant écriture Firestore. */
export const cleanStringMap = (m: Record<string, string | undefined | null>): Record<string, string> => {
  const out: Record<string, string> = {};
  Object.keys(m).forEach(k => { const v = m[k]; if (typeof v === 'string' && v !== '') out[k] = v; });
  return out;
};

