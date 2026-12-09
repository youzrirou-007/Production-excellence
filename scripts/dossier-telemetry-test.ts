// Test du calcul des rapports de télémétrie du dossier (npx tsx scripts/dossier-telemetry-test.ts)
import { buildReport, formatDuration, type TelemetryBatch } from '../src/lib/dossierTelemetry';

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.error('ÉCHEC :', m); } else console.log('ok :', m); };

const T0 = Date.UTC(2026, 11, 8, 9, 0, 0);
const dev = { type: 'téléphone', os: 'iOS 17', browser: 'Safari' };
const b = (sid: string, did: string, page: 'index' | 'voir', doc: string, events: [number, string, string, number][], internal = false): TelemetryBatch => ({
  id: `${sid}-${page}-${doc}`, dossier: 'hydrosmi-8-december', sid, did, internal, page, doc, seq: 1, dev, ref: 'https://mail.google.com/',
  events: events.map(([s, k, d, n]) => ({ t: T0 + s * 1000, k, d, n })), clientAt: T0, receivedAt: T0,
});

const batches: TelemetryBatch[] = [
  b('s1', 'd1', 'index', '', [[0, 'enter', 'accueil', 0], [10, 'scroll', '', 50], [20, 'open', 'analyse', 0], [20, 'leave', '', 0], [20, 'hide', '', 0]]),
  b('s1', 'd1', 'voir', 'analyse', [[21, 'enter', 'analyse', 0], [22, 'loaded', 'analyse', 43], [22, 'page', 'analyse', 1],
    [52, 'page', 'analyse', 5], [67, 'ping', '', 0], [82, 'download', 'Analyse_ACTIVITE_HYDROMINES_SMI.pdf', 0], [83, 'leave', '', 0]]),
  // une longue absence (onglet caché) ne doit pas compter comme lecture
  b('s2', 'd2', 'voir', 'xl-40', [[0, 'enter', 'xl-40', 0], [5, 'sheet', 'Points', 1], [9, 'search', '1458', 0], [10, 'hide', '', 0], [610, 'show', '', 0], [620, 'leave', '', 0]]),
  // appareil interne (toi) : masqué par défaut
  b('s3', 'd3', 'index', '', [[0, 'enter', 'accueil', 0], [40, 'leave', '', 0]], true),
];

const r = buildReport(batches, false);
ok(!r.sessions.find(x => x.sid === 's1')!.journal.some(l => /Quitte l’onglet/.test(l.text)), 'pas de « quitte l’onglet » en double au changement de page');
ok(r.totals.visits === 2, `2 visites hors interne (obtenu ${r.totals.visits})`);
ok(r.totals.internalHidden === 1, '1 visite interne masquée');
ok(r.totals.opens === 2, `2 aperçus ouverts (obtenu ${r.totals.opens})`);
ok(r.totals.downloads === 1, '1 téléchargement');
const s1 = r.sessions.find(s => s.sid === 's1')!;
ok(s1.activeMs === 82_000, `visite 1 : 82 s actives, la seconde de chargement entre deux pages ne compte pas (obtenu ${s1.activeMs / 1000} s)`);
ok(s1.source === 'Gmail', 'provenance Gmail');
const an = r.docs.find(d => d.entry.id === 'analyse')!;
ok(an.pageMs[1] === 30_000 && an.pageMs[5] === 31_000, `page 1 : 30 s, page 5 : 31 s (obtenu ${JSON.stringify(an.pageMs)})`);
ok(an.pagesSeen === 2 && an.downloads === 1 && an.opens === 1, 'analyse : 2 pages vues, 1 aperçu, 1 téléchargement');
const s2 = r.sessions.find(s => s.sid === 's2')!;
ok(s2.activeMs === 20_000, `visite 2 : l'absence de 10 min n'est pas comptée (obtenu ${s2.activeMs / 1000} s)`);
const x40 = r.docs.find(d => d.entry.id === 'xl-40')!;
ok(x40.searches.includes('1458') && x40.sheets.includes('Points'), 'recherche et feuille enregistrées');
ok(r.devices.map(d => d.label).join(',') === 'Appareil 1,Appareil 2', 'appareils numérotés dans l’ordre');
ok(!s1.journal.some(l => /ping/i.test(l.text)), 'les « ping » ne sont jamais affichés');
ok(buildReport(batches, true).totals.visits === 3, 'avec l’interne : 3 visites');
ok(formatDuration(83_000) === '1 min 23 s' && formatDuration(3_725_000) === '1 h 02', 'format des durées');

// Visites cochées « ce sont mes visites » (une visite précise, ou tout un appareil)
const plus: TelemetryBatch[] = [...batches,
  b('s4', 'd2', 'index', '', [[700, 'enter', 'accueil', 0], [730, 'leave', '', 0]]),
  b('s5', 'd4', 'index', '', [[800, 'enter', 'accueil', 0], [820, 'leave', '', 0]]),
];
const base = buildReport(plus, false);
ok(base.totals.visits === 4, `sans marque : 4 visites hors interne (obtenu ${base.totals.visits})`);
const mv = buildReport(plus, false, { sids: ['s2'], dids: [] });
ok(mv.totals.visits === 3 && !mv.sessions.some(x => x.sid === 's2'), 'visite s2 cochée : masquée');
ok(mv.sessions.some(x => x.sid === 's4'), 'les autres visites du même appareil restent visibles');
ok(mv.totals.internalHidden === 2, `2 visites masquées : l'appareil interne + s2 (obtenu ${mv.totals.internalHidden})`);
ok(mv.devices.find(d => d.did === 'd2')!.visits === 1, 'appareil 2 : il ne lui reste qu’une visite');
const md = buildReport(plus, false, { sids: [], dids: ['d2'] });
ok(md.totals.visits === 2 && !md.sessions.some(x => x.did === 'd2'), 'appareil d2 coché : toutes ses visites masquées');
const all = buildReport(plus, true, { sids: ['s5'], dids: ['d2'] });
ok(all.sessions.find(x => x.sid === 's5')!.mark === 'visit', 'avec « inclure » : la visite cochée porte la marque « visit »');
ok(all.sessions.find(x => x.sid === 's2')!.mark === 'device', 'avec « inclure » : l’appareil coché porte la marque « device »');
ok(all.sessions.find(x => x.sid === 's3')!.mark === 'auto', 'l’appareil ?moi=1 garde la marque « auto »');
ok(all.sessions.find(x => x.sid === 's1')!.mark === null, 'une visite ordinaire n’a pas de marque');
const lab = (r2: typeof base, did: string) => r2.devices.find(d => d.did === did)?.label;
ok(lab(base, 'd4') === lab(md, 'd4') && lab(md, 'd4') === 'Appareil 4', `les numéros d'appareil ne bougent pas quand on masque (obtenu ${lab(base, 'd4')} / ${lab(md, 'd4')})`);

// Paquets réels capturés pendant la visite simulée du dossier
import { readFileSync } from 'node:fs';
try {
  const real = JSON.parse(readFileSync('/tmp/telem_fixture.json', 'utf8')) as TelemetryBatch[];
  const rr = buildReport(real, true);
  console.log('visite réelle simulée :', rr.totals, '\n' + rr.sessions[0].journal.map(l => '   ' + l.text).join('\n'));
  ok(rr.totals.visits === 1 && rr.totals.opens === 2 && rr.totals.downloads === 1, 'visite réelle : 1 visite, 2 aperçus, 1 téléchargement');
} catch { console.log('(pas de paquets réels à relire)'); }

if (fails) { console.error(`\n${fails} échec(s)`); process.exit(1); }
console.log('\nTous les tests passent.');
