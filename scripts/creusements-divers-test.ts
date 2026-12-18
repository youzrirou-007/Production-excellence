/**
 * Page « Creusements divers » — calcul du mois :  npx tsx scripts/creusements-divers-test.ts   (lancé aussi par npm run lint)
 *
 * Règles (Yahya) :
 *  - seules les lignes de type « Creusement divers » comptent (le type est lu sur la ligne, jamais sur le chantier) ;
 *  - un poste = un couple (jour, poste) sur un chantier ; une volée ratée reste une volée ratée, sans mètres ;
 *  - l'écart ANFO se calcule comme l'Espace DT : réel et théorique sur les SEULES lignes qui ont un théorique ;
 *  - seuls les registres scellés comptent ; la période est [début, fin] incluse.
 */
import assert from 'node:assert/strict';
import { buildDfMonth, ecartPct } from '../src/lib/creusementsDivers';

const line = (reel: any) => ({ plan: { advanceType: reel.advanceType }, reel: { sector: 'Imiter 2', ...reel } });
const DF = (r: any) => line({ advanceType: 'Creusement divers', chantierId: 'df', barType: '2.4m', gallerySize: 12, ...r });

const chantiers = [
  { id: 'df', name: '1163 DF', sector: 'Imiter 2' },
  { id: 'n', name: 'Niche 570', sector: 'Imiter Est' },
];

const docs = [
  { id: '2026-11-02', date: '2026-11-02', status: 'scelle', postes: {
    poste1: { minage: [
      DF({ realRounds: 1, anfo: 30, tovex: 2.5, amorces: 16, minerMatricule: '38', minerName: 'A', chiefMatricule: 'C1', chiefName: 'Chef 1' }),
      // même chantier, même poste, 2e ligne : interdit désormais à la saisie (minageDuplicates), mais 4 cas existent
      // dans les registres importés du fichier SMI → la page compte les données telles qu'elles sont : 1 seul poste
      DF({ realRounds: 1, anfo: 20, tovex: 2.5, amorces: 16, minerMatricule: '9', minerName: 'B', barType: '1.8m' }),
      // ligne d'avancement sur le même chantier : jamais comptée ici, seulement signalée
      line({ advanceType: 'Avancement', chantierId: 'df', realRounds: 1, anfo: 40 }),
    ] },
    poste2: { minage: [
      DF({ realRounds: 0, anfo: 0, volee_ratee: true, minerMatricule: '38', minerName: 'A' }),
      DF({ chantierId: 'n', realRounds: 1, anfo: 25, tovex: 2.5, amorces: 16, minerMatricule: '10', minerName: 'D' }),
    ] },
  } },
  // registre non scellé : ignoré
  { id: '2026-11-03', date: '2026-11-03', status: 'brouillon', postes: { poste1: { minage: [DF({ realRounds: 1, anfo: 99 })] } } },
  // hors période : ignoré
  { id: '2026-12-01', date: '2026-12-01', status: 'scelle', postes: { poste1: { minage: [DF({ realRounds: 1, anfo: 99 })] } } },
];

// Théorique : 24 kg par volée sur 2,4 m ; inconnu sur 1,8 m ; règle de theoreticalAnfoOfRow : une V.R sans ANFO
// saisi vaut 0 kg théorique (ma décision, Yahya), une V.R avec ANFO compte 1 volée
const theoOf = (r: any): number | null => {
  const reel = r.reel;
  if (reel.barType !== '2.4m') return null;
  if (!(Number(reel.realRounds) > 0) && reel.volee_ratee && !(Number(reel.anfo) > 0)) return 0;
  const rounds = Number(reel.realRounds || 0) || (reel.volee_ratee ? 1 : 0);
  return rounds > 0 ? rounds * 24 : null;
};

const m = buildDfMonth({ docs, chantiers, start: '2026-10-26', end: '2026-11-25', theoOf });

assert.equal(m.chantiers.length, 2, 'deux chantiers de creusements divers');
const df = m.chantiers.find(c => c.name === '1163 DF')!;
assert.equal(df.sector, 'Imiter 2');
assert.equal(df.rows, 3, 'trois lignes DF (la ligne d’avancement n’entre pas)');
assert.equal(df.postes, 2, 'deux postes : (02/11, poste 1) et (02/11, poste 2)');
assert.equal(df.rounds, 2, 'deux volées tirées');
assert.equal(df.failed, 1, 'une volée ratée');
assert.equal(df.anfo, 50);
assert.equal(df.tovex, 5);
assert.equal(df.amorces, 32);
// Lignes avec théorique : ligne 2,4 m (30 kg réel, 24 théo) et V.R 2,4 m sans ANFO (0 kg réel, 0 théo) → 30 / 24
assert.equal(df.knownAnfo, 30);
assert.equal(df.theoAnfo, 24);
assert.equal(df.unknownRounds, 1, 'la volée sur barre 1,8 m n’a pas de théorique');
assert.equal(df.otherTypeRows, 1, 'une ligne d’avancement sur le même chantier, signalée');
assert.equal(df.daysWorked, 1);
assert.deepEqual(df.days, [{ date: '2026-11-02', postes: ['poste1', 'poste2'], rounds: 2, failed: 1 }]);
assert.equal(df.firstDate, '2026-11-02');
assert.equal(df.lastDate, '2026-11-02');
assert.deepEqual(df.bars, { '2.4m': 2, '1.8m': 1 });
assert.deepEqual(df.miners.map(p => [p.matricule, p.postes]), [['38', 2], ['9', 1]], 'mineurs triés par postes');
assert.deepEqual(df.chiefs.map(p => p.name), ['Chef 1']);

assert.equal(m.totals.postes, 3);
assert.equal(m.totals.rounds, 3);
assert.equal(m.totals.failed, 1);
assert.equal(m.totals.anfo, 75);
assert.equal(m.totals.tovex, 7.5);
assert.equal(m.totals.amorces, 48);
assert.equal(m.totals.knownAnfo, 55, '30 (1163 DF) + 25 (niche, barre 2,4 m)');
assert.equal(m.totals.theoAnfo, 48, '24 (1163 DF) + 24 (niche)');
assert.equal(m.chantiers[0].name, '1163 DF', 'le chantier avec le plus de postes en premier');

assert.equal(ecartPct(30, 48), -37.5);
assert.equal(ecartPct(10, 0), null, 'pas de théorique : pas d’écart');

// Ancien registre : le champ s'appelait « ammorces » (comme dans le reste de la plateforme : amorces ?? ammorces)
const old = buildDfMonth({ docs: [{ id: '2026-11-05', date: '2026-11-05', status: 'scelle', postes: { poste1: { minage: [
  line({ advanceType: 'Creusement divers', chantierId: 'df', barType: '2.4m', realRounds: 1, anfo: 25, ammorces: 16 }),
] } } }], chantiers, start: '2026-10-26', end: '2026-11-25', theoOf });
assert.equal(old.totals.amorces, 16, 'ancien nom de champ « ammorces » lu');

// Mois vide
const empty = buildDfMonth({ docs: [], chantiers, start: '2026-10-26', end: '2026-11-25', theoOf });
assert.equal(empty.chantiers.length, 0);
assert.equal(empty.totals.postes, 0);

console.log('creusements-divers : OK');
