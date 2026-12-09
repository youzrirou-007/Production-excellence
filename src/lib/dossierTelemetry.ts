// Télémétrie du dossier public « /hydrosmi-8-december/ » : transforme les paquets bruts de la collection
// « dossier_telemetry » en rapports (visites, appareils, documents, journal de chaque visite).
// Aucun accès Firestore ici : fonctions pures, testables seules.

export type TelemetryEvent = { t: number; k: string; d: string; n: number };

export type TelemetryDevice = {
  type?: string; os?: string; browser?: string; lang?: string; tz?: string;
  sw?: number; sh?: number; vw?: number; vh?: number; dpr?: number; touch?: boolean; ua?: string;
};

export type TelemetryBatch = {
  id: string;
  dossier: string;
  sid: string;
  did: string;
  internal: boolean;
  page: 'index' | 'voir';
  doc: string;
  seq: number;
  dev: TelemetryDevice;
  ref: string;
  events: TelemetryEvent[];
  clientAt: number;
  receivedAt: number | null; // millisecondes (heure du serveur Google)
};

export type CatalogEntry = { id: string; type: 'pdf' | 'xlsx'; file: string; title: string; pages: number };

// Les 15 documents du dossier (repris de public/hydrosmi-8-december/a/docs.js).
export const DOSSIER_CATALOG: CatalogEntry[] = [
  { id: 'zero', type: 'pdf', file: 'Zero_ligne_fausse_HYDROSMI.pdf', title: 'Zéro ligne fausse', pages: 8 },
  { id: 'circuit', type: 'pdf', file: 'Circuit_dune_correction_HYDROSMI.pdf', title: 'Circuit d’une correction', pages: 10 },
  { id: 'tracabilite', type: 'pdf', file: 'Tracabilite_des_operations_HYDROSMI.pdf', title: 'La traçabilité des opérations', pages: 6 },
  { id: 'base', type: 'pdf', file: 'Base_de_donnees_HYDROSMI.pdf', title: 'La base de données HYDROSMI', pages: 8 },
  { id: 'reglages', type: 'pdf', file: 'Reglages_de_la_plateforme_et_des_seuils_HYDROSMI.pdf', title: 'Les réglages de la plateforme et des seuils', pages: 12 },
  { id: 'analyse', type: 'pdf', file: 'Analyse_ACTIVITE_HYDROMINES_SMI.pdf', title: 'Analyse du suivi ACTIVITÉ HYDROMINES SMI', pages: 43 },
  { id: 'lignes', type: 'pdf', file: 'Toutes_les_lignes_a_corriger_SMI.pdf', title: 'Toutes les lignes à corriger', pages: 11 },
  { id: 'corrections', type: 'pdf', file: 'Corrections_de_novembre_avant_apres_SMI.pdf', title: 'Les corrections de novembre, avant et après', pages: 8 },
  { id: 'samedis', type: 'pdf', file: 'Pattern_des_samedis_SMI_novembre_2026.pdf', title: 'Le pattern des samedis', pages: 9 },
  { id: 'xl-novembre', type: 'xlsx', file: 'Lignes_de_novembre_a_corriger_SMI.xlsx', title: 'Lignes de novembre à corriger', pages: 0 },
  { id: 'xl-40', type: 'xlsx', file: '40_points_a_verifier_SMI.xlsx', title: 'Les 40 points à vérifier', pages: 0 },
  { id: 'xl-ratees', type: 'xlsx', file: 'Analyse_des_volees_ratees_SMI_novembre_2026.xlsx', title: 'Les volées ratées de novembre', pages: 0 },
  { id: 'xl-data', type: 'xlsx', file: 'DATA_HYDROMINES_2_decembre_2026.xlsx', title: 'DATA HYDROMINES', pages: 0 },
  { id: 'xl-act5', type: 'xlsx', file: 'ACTIVITE_HYDROMINES_SMI_5_decembre_2026.xlsx', title: 'ACTIVITÉ HYDROMINES SMI · version du 5 décembre', pages: 0 },
  { id: 'xl-act8', type: 'xlsx', file: 'ACTIVITE_HYDROMINES_SMI_8_decembre_2026.xlsx', title: 'ACTIVITÉ HYDROMINES SMI · version du 8 décembre', pages: 0 },
];
const BY_ID = new Map(DOSSIER_CATALOG.map(c => [c.id, c]));
const BY_FILE = new Map(DOSSIER_CATALOG.map(c => [c.file, c]));

export function docTitle(id: string): string {
  if (!id || id === 'accueil') return 'Accueil du dossier';
  return BY_ID.get(id)?.title || id;
}
export function docFromFile(file: string): CatalogEntry | undefined {
  return BY_FILE.get(file);
}

// Un écart entre deux événements compte comme lecture active jusqu'à 30 s (le script envoie un « ping » toutes les 15 s
// tant que l'onglet est visible) ; au-delà, la personne est considérée comme absente.
const ACTIVE_CAP_MS = 30_000;

// Visites que le super-administrateur a cochées comme étant les siennes (document « dossier_telemetry_meta/mine »).
// « auto » : appareil ouvert une fois avec ?moi=1 ; « device » : appareil coché ; « visit » : visite cochée seule.
export type MineMarks = { sids: string[]; dids: string[] };
export type Mark = 'auto' | 'device' | 'visit' | null;

export type JournalLine = { t: number; icon: string; text: string; doc?: string };

export type SessionReport = {
  sid: string;
  did: string;
  deviceLabel: string;
  device: TelemetryDevice;
  internal: boolean;
  mark: Mark;
  start: number;
  end: number;
  activeMs: number;
  source: string;
  opened: string[];      // documents ouverts en aperçu (ids, dans l'ordre)
  downloads: string[];   // fichiers téléchargés (ids ou noms)
  maxScroll: number;
  journal: JournalLine[];
};

export type DocReport = {
  entry: CatalogEntry;
  opens: number;
  downloads: number;
  activeMs: number;
  pagesSeen: number;        // nombre de pages distinctes affichées (PDF)
  pageMs: Record<number, number>;
  searches: string[];
  sheets: string[];
  sessions: number;         // visites où le document a été ouvert
  lastAt: number;
};

export type DeviceReport = {
  did: string;
  label: string;
  device: TelemetryDevice;
  internal: boolean;
  mark: Mark;
  visits: number;
  activeMs: number;
  firstAt: number;
  lastAt: number;
};

export type TelemetryReport = {
  sessions: SessionReport[];
  docs: DocReport[];
  devices: DeviceReport[];
  totals: { visits: number; devices: number; activeMs: number; opens: number; downloads: number; lastAt: number; internalHidden: number };
};

export function describeDevice(d: TelemetryDevice): string {
  const parts = [d.type ? d.type.charAt(0).toUpperCase() + d.type.slice(1) : 'Appareil', d.os, d.browser].filter(Boolean);
  return parts.join(' · ');
}

export function sourceLabel(ref: string): string {
  if (!ref) return 'Lien direct (e-mail ou favori)';
  try {
    const h = new URL(ref).hostname;
    if (h.includes('mail.google')) return 'Gmail';
    if (h.includes('outlook') || h.includes('live.com') || h.includes('office')) return 'Outlook';
    if (h.includes('production-hydromines')) return 'Plateforme HYDROSMI';
    return h;
  } catch { return 'Lien direct (e-mail ou favori)'; }
}

export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60), r = s % 60;
  if (m < 60) return r ? `${m} min ${String(r).padStart(2, '0')} s` : `${m} min`;
  const h = Math.floor(m / 60), mm = m % 60;
  return `${h} h ${String(mm).padStart(2, '0')}`;
}

function fileLabel(file: string): string {
  const c = docFromFile(file);
  return c ? c.title : file;
}

function journalLine(e: TelemetryEvent & { page: string; doc: string }): JournalLine | null {
  const doc = e.page === 'voir' ? e.doc : 'accueil';
  switch (e.k) {
    case 'enter': return e.page === 'voir'
      ? { t: e.t, icon: 'eye', text: `Ouvre l’aperçu « ${docTitle(e.doc)} »`, doc }
      : { t: e.t, icon: 'login', text: 'Arrive sur l’accueil du dossier', doc };
    case 'loaded': {
      const c = BY_ID.get(e.d);
      return { t: e.t, icon: 'file', text: c?.type === 'xlsx' ? `Classeur chargé (${e.n} feuille${e.n > 1 ? 's' : ''})` : `Document chargé (${e.n} pages)`, doc };
    }
    case 'page': return { t: e.t, icon: 'page', text: `Lit la page ${e.n}`, doc };
    case 'zoom': return { t: e.t, icon: 'zoom', text: `Zoom à ${e.n} %`, doc };
    case 'sheet': return { t: e.t, icon: 'sheet', text: `Ouvre la feuille « ${e.d} »`, doc };
    case 'search': return { t: e.t, icon: 'search', text: `Recherche « ${e.d} »`, doc };
    case 'download': return { t: e.t, icon: 'download', text: `Télécharge « ${fileLabel(e.d)} »`, doc };
    case 'open': return { t: e.t, icon: 'click', text: `Clique sur l’aperçu « ${docTitle(e.d)} »`, doc };
    case 'scroll': return { t: e.t, icon: 'scroll', text: `Fait défiler l’accueil jusqu’à ${e.n} %`, doc };
    case 'hide': return { t: e.t, icon: 'hide', text: 'Quitte l’onglet (passe à autre chose)', doc };
    case 'show': return { t: e.t, icon: 'show', text: 'Revient sur l’onglet', doc };
    case 'leave': return { t: e.t, icon: 'logout', text: e.page === 'voir' ? 'Ferme l’aperçu' : 'Quitte l’accueil', doc };
    case 'click': return { t: e.t, icon: 'click', text: `Clique : ${e.d}`, doc };
    case 'error': return { t: e.t, icon: 'error', text: `Échec d’ouverture de « ${docTitle(e.d)} »`, doc };
    default: return null; // « ping » et inconnus : jamais affichés
  }
}

export function buildReport(batches: TelemetryBatch[], includeInternal: boolean, mine: MineMarks = { sids: [], dids: [] }): TelemetryReport {
  const autoDids = new Set(batches.filter(b => b.internal).map(b => b.did));
  const mineDids = new Set(mine.dids || []);
  const mineSids = new Set(mine.sids || []);
  const markOf = (did: string, sid?: string): Mark =>
    autoDids.has(did) ? 'auto' : mineDids.has(did) ? 'device' : sid && mineSids.has(sid) ? 'visit' : null;
  const kept = batches.filter(b => includeInternal || markOf(b.did, b.sid) === null);
  const internalHidden = includeInternal ? 0 : new Set(batches.filter(b => markOf(b.did, b.sid) !== null).map(b => b.sid)).size;

  // Appareils : numérotés dans l'ordre de leur première apparition, sur toutes les visites,
  // pour qu'un appareil garde son numéro quand on masque ou affiche des visites.
  const firstSeen = new Map<string, number>();
  for (const b of batches) for (const e of b.events) firstSeen.set(b.did, Math.min(firstSeen.get(b.did) ?? Infinity, e.t));
  const deviceNum = new Map([...firstSeen.entries()].sort((a, b) => a[1] - b[1]).map(([did], i) => [did, i + 1]));
  const deviceInfo = new Map<string, TelemetryDevice>();
  for (const b of batches) if (!deviceInfo.has(b.did)) deviceInfo.set(b.did, b.dev || {});

  // Regroupement par visite
  const bySid = new Map<string, TelemetryBatch[]>();
  for (const b of kept) { const l = bySid.get(b.sid) || []; l.push(b); bySid.set(b.sid, l); }

  const docs = new Map<string, DocReport>();
  const docOf = (id: string): DocReport | null => {
    const entry = BY_ID.get(id); if (!entry) return null;
    let r = docs.get(id);
    if (!r) { r = { entry, opens: 0, downloads: 0, activeMs: 0, pagesSeen: 0, pageMs: {}, searches: [], sheets: [], sessions: 0, lastAt: 0 }; docs.set(id, r); }
    return r;
  };

  const sessions: SessionReport[] = [];
  for (const [sid, list] of bySid) {
    const all = list.flatMap(b => b.events.map(e => ({ ...e, page: b.page, doc: b.doc })))
      .sort((a, b) => a.t - b.t || (a.k === 'enter' ? -1 : 0));
    // En changeant de page, le navigateur signale à la fois « quitte la page » et « onglet caché » : on garde la première.
    const leaves = all.filter(e => e.k === 'leave').map(e => e.t);
    const evs = all.filter(e => !(e.k === 'hide' && leaves.some(t => Math.abs(t - e.t) <= 1500)));
    if (!evs.length) continue;
    const first = list[0];
    const s: SessionReport = {
      sid, did: first.did, deviceLabel: `Appareil ${deviceNum.get(first.did) ?? '?'}`, device: deviceInfo.get(first.did) || {},
      internal: markOf(first.did, sid) !== null, mark: markOf(first.did, sid), start: evs[0].t, end: evs[evs.length - 1].t, activeMs: 0,
      source: sourceLabel(list.find(b => b.ref)?.ref || ''), opened: [], downloads: [], maxScroll: 0, journal: [],
    };
    const openedInSession = new Set<string>();
    let visible = true;
    const curPage = new Map<string, number>();
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i];
      if (i > 0 && visible) {
        const prev = evs[i - 1];
        const gap = Math.min(Math.max(0, e.t - prev.t), ACTIVE_CAP_MS);
        s.activeMs += gap;
        if (prev.page === 'voir') {
          const r = docOf(prev.doc);
          if (r) {
            r.activeMs += gap;
            const p = curPage.get(prev.doc);
            if (p) r.pageMs[p] = (r.pageMs[p] || 0) + gap;
          }
        }
      }
      if (e.k === 'hide' || e.k === 'leave') visible = false;
      if (e.k === 'show' || e.k === 'enter') visible = true;

      if (e.k === 'enter' && e.page === 'voir') {
        s.opened.push(e.doc);
        const r = docOf(e.doc);
        if (r) { r.opens++; r.lastAt = Math.max(r.lastAt, e.t); if (!openedInSession.has(e.doc)) { openedInSession.add(e.doc); r.sessions++; } }
      }
      if (e.k === 'page' && e.page === 'voir') curPage.set(e.doc, e.n);
      if (e.k === 'download') {
        const c = docFromFile(e.d);
        s.downloads.push(c ? c.id : e.d);
        if (c) { const r = docOf(c.id); if (r) { r.downloads++; r.lastAt = Math.max(r.lastAt, e.t); } }
      }
      if (e.k === 'search' && e.page === 'voir') { const r = docOf(e.doc); if (r && !r.searches.includes(e.d)) r.searches.push(e.d); }
      if (e.k === 'sheet' && e.page === 'voir') { const r = docOf(e.doc); if (r && !r.sheets.includes(e.d)) r.sheets.push(e.d); }
      if (e.k === 'scroll') s.maxScroll = Math.max(s.maxScroll, e.n);
      const line = journalLine(e);
      if (line) s.journal.push(line);
    }
    sessions.push(s);
  }
  for (const r of docs.values()) r.pagesSeen = Object.keys(r.pageMs).length;
  sessions.sort((a, b) => b.start - a.start);

  const shownDids = [...new Set(sessions.map(s => s.did))].sort((a, b) => (deviceNum.get(a) ?? 0) - (deviceNum.get(b) ?? 0));
  const devices: DeviceReport[] = shownDids.map(did => {
    const ss = sessions.filter(s => s.did === did);
    const dm = markOf(did);
    return {
      did, label: `Appareil ${deviceNum.get(did)}`, device: deviceInfo.get(did) || {}, internal: dm !== null, mark: dm,
      visits: ss.length, activeMs: ss.reduce((a, s) => a + s.activeMs, 0),
      firstAt: Math.min(...ss.map(s => s.start)), lastAt: Math.max(...ss.map(s => s.end)),
    };
  });

  const docList = DOSSIER_CATALOG.map(c => docs.get(c.id) || { entry: c, opens: 0, downloads: 0, activeMs: 0, pagesSeen: 0, pageMs: {}, searches: [], sheets: [], sessions: 0, lastAt: 0 });

  return {
    sessions,
    docs: docList,
    devices,
    totals: {
      visits: sessions.length,
      devices: devices.length,
      activeMs: sessions.reduce((a, s) => a + s.activeMs, 0),
      opens: docList.reduce((a, d) => a + d.opens, 0),
      downloads: docList.reduce((a, d) => a + d.downloads, 0),
      lastAt: sessions.reduce((a, s) => Math.max(a, s.end), 0),
      internalHidden,
    },
  };
}
