/**
 * Un chantier = une seule ligne de minage par poste :  npx tsx scripts/minage-duplicates-test.ts   (npm run lint)
 *
 * Ma décision (Yahya) : deux lignes de minage sur un même chantier dans un même poste, c'est impossible (une galerie =
 * une volée par poste). Le boulonnage (travaux annexes) avec un minage sur le même chantier reste permis : il n'est pas
 * dans le minage. Une ligne sans chantier n'est jamais un doublon.
 */
import assert from 'node:assert/strict';
import { minageChantierOf, isChantierTakenInPoste, duplicateMinageLines, isMinageLineWithoutChantier } from '../src/lib/minageDuplicates';
import { computeSealedChantierMeterageMap, rowReal, computeChantierRealMeterage } from '../src/lib/chantierProgress';
import { detectMinageGapsForDoc } from '../src/lib/nonRealisation';
import { buildFailedBlastRegistry } from '../src/lib/failedBlasts';
import { plannedMeterageOf } from '../src/lib/plannedMeterage';
import { deleteMinageRow } from '../src/features/registre/editing/rows';
import { plannedTargetOfRegisterRow } from '../src/lib/plannedReassignment';
import { buildDfMonth } from '../src/lib/creusementsDivers';

// lecture du chantier : registre (réel puis plan) et planning (ligne à plat)
assert.equal(minageChantierOf({ reel: { chantierId: 'a' }, plan: { chantierId: 'b' } }), 'a');
// Registre : le secrétaire a remis « (Choisir le chantier) » → la ligne est VIDE, même si le planning prévoyait b
assert.equal(minageChantierOf({ reel: { chantierId: '' }, plan: { chantierId: 'b' } }), '');
assert.equal(isChantierTakenInPoste([{ reel: { chantierId: '' }, plan: { chantierId: 'A' } }, { reel: { chantierId: '' }, plan: {} }], 'A', 1), false,
  'déplacer A de la ligne 1 vers la ligne 2 est permis');
// ligne sans partie réel (ancien format) : le plan compte
assert.equal(minageChantierOf({ plan: { chantierId: 'b' } }), 'b');
assert.equal(minageChantierOf({ chantierId: 'c' }), 'c');
assert.equal(minageChantierOf({ reel: {} }), '');

const rows = [{ chantierId: 'a' }, { chantierId: 'b' }, { chantierId: '' }, { chantierId: '' }];
assert.equal(isChantierTakenInPoste(rows, 'a', 1), true, 'a est déjà sur la ligne 1');
assert.equal(isChantierTakenInPoste(rows, 'a', 0), false, 'la ligne elle-même ne compte pas');
assert.equal(isChantierTakenInPoste(rows, 'z', 2), false);
assert.equal(isChantierTakenInPoste(rows, '', 2), false, 'sans chantier : jamais un doublon');

// doublons : la 2e ligne (et les suivantes) d'un même chantier, avec le numéro de la 1re
assert.deepEqual(duplicateMinageLines([
  { reel: { chantierId: 'a' } }, { reel: { chantierId: 'b' } }, { reel: { chantierId: 'a' } }, { reel: { chantierId: '' } }, { reel: { chantierId: '' } }, { reel: { chantierId: 'a' } },
]), [{ index: 2, firstIndex: 0, chantierId: 'a' }, { index: 5, firstIndex: 0, chantierId: 'a' }]);
assert.deepEqual(duplicateMinageLines([]), []);

// Règle n°11 (Yahya) : une ligne de minage SANS chantier mais avec des chiffres ou une équipe est refusée au scellement
const empty = { reel: { chantierId: '', realRounds: 0, realMeterage: 0, anfo: 0, tovex: 0, amorces: 0, realHoles: 0, chargedHoles: 0, minerMatricule: '', assistantMatricule: '' }, plan: { chantierId: 'A' } };
assert.equal(isMinageLineWithoutChantier(empty), false, 'ligne vidée sans aucun chiffre : rien à refuser');
for (const [k, v] of [['realRounds', 1], ['realMeterage', 1.2], ['anfo', 25], ['tovex', 2.5], ['amorces', 16], ['ammorces', 16], ['realHoles', 30], ['chargedHoles', 28], ['minerMatricule', '38'], ['assistantMatricule', '9'], ['volee_ratee', true]] as const) {
  assert.equal(isMinageLineWithoutChantier({ ...empty, reel: { ...empty.reel, [k]: v } }), true, `sans chantier avec ${k}`);
}
assert.equal(isMinageLineWithoutChantier({ reel: { chantierId: 'A', realRounds: 1, anfo: 25 } }), false, 'avec chantier : normal');
assert.equal(isMinageLineWithoutChantier({ chantierId: '', realRounds: 1 }), false, 'ligne de planning à plat : pas concernée');

// Règle n°12 (Yahya) : la barre d'avancement d'un chantier (Registre) ne compte que les registres SCELLÉS
const regRow = (m: number) => ({ plan: { chantierId: 'A' }, reel: { chantierId: 'A', advanceType: 'Avancement', realRounds: 1, realMeterage: m } });
const map = computeSealedChantierMeterageMap([
  { id: '2026-11-01', date: '2026-11-01', status: 'scelle', postes: { poste1: { minage: [regRow(1.5)] } } },
  { id: '2026-11-02', date: '2026-11-02', status: 'brouillon', postes: { poste1: { minage: [regRow(1.6)] } } },
  { id: '2026-11-03', date: '2026-11-03', status: 'scelle', postes: { poste1: { status: 'planifie', minage: [regRow(1.7)] } } }, // modèle d'export
], [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }]);
assert.equal(map.A, 1.5, 'seul le registre scellé compte');
assert.equal(map.B, 0);

// Page Creusements divers : une ligne vidée au registre n'est pas donnée au chantier du planning
const dfMonth = buildDfMonth({ docs: [{ id: '2026-11-05', date: '2026-11-05', status: 'scelle', postes: { poste1: { minage: [
  { plan: { chantierId: 'df', advanceType: 'Creusement divers' }, reel: { chantierId: '', advanceType: 'Creusement divers', realRounds: 0, anfo: 0 } },
  // cas de Gemini : la ligne du planning porte aussi le NOM du chantier prévu
  { plan: { chantierId: 'df', chantierName: '1163 DF', advanceType: 'Creusement divers' }, reel: { chantierId: '', advanceType: 'Creusement divers', realRounds: 0, anfo: 0 } },
] } } }], chantiers: [{ id: 'df', name: '1163 DF', sector: 'Imiter 2' }], start: '2026-11-01', end: '2026-11-30', theoOf: () => null });
assert.equal(dfMonth.chantiers.length, 0, 'aucun poste compté pour une ligne sans chantier réel');

// Règle n°13 (Yahya) : on prend TOUJOURS le chantier des réalisations (prévu A, réalisé B → B)
const moved = { plan: { chantierId: 'A', advanceType: 'Avancement', barType: '1.8m' }, reel: { chantierId: 'B', advanceType: 'Avancement', barType: '1.8m', realRounds: 0, volee_ratee: true, anfo: 0 } };
assert.equal(rowReal(moved).chantierId, 'B', 'journaux et activité : chantier réalisé');
assert.ok(!rowReal({ plan: { chantierId: 'A' }, reel: { chantierId: '' } }).chantierId, 'ligne vidée : aucun chantier (disparaît du réalisé)');
const regMoved = { id: '2026-11-07', date: '2026-11-07', status: 'scelle', postes: { poste1: { minage: [moved] } } };
const gaps = detectMinageGapsForDoc(regMoved);
assert.deepEqual(gaps.map(g => g.kind), ['volee_ratee', 'changement_galerie'], 'la V.R ET le changement de galerie sont à expliquer');
assert.equal(gaps[0].chantierId, 'B', 'explication rattachée au chantier réalisé');
assert.equal(gaps[0].id, '2026-11-07_poste1_A_minage', 'identifiant inchangé : les explications déjà saisies restent attachées');
const fb = buildFailedBlastRegistry({ productionDocs: [regMoved], declarations: [], chantiers: [{ id: 'A', name: 'Galerie A', sector: 'Imiter 1' }, { id: 'B', name: 'Galerie B', sector: 'Imiter 2' }] });
assert.equal(fb.entries[0].chantierId, 'B', 'volée ratée sur le chantier réalisé B');
assert.equal(fb.entries[0].chantierName, 'Galerie B');
assert.equal(fb.entries[0].sector, 'Imiter 2');
const movedMeters = { plan: { chantierId: 'A' }, reel: { chantierId: 'B', advanceType: 'Avancement', realRounds: 1, realMeterage: 1.6 } };
const docsM = [{ id: '2026-11-08', date: '2026-11-08', status: 'scelle', postes: { poste1: { minage: [movedMeters] } } }];
assert.equal(computeChantierRealMeterage(docsM, { id: 'A', name: 'A' }), 0, 'les mètres ne vont pas au chantier prévu');
assert.equal(computeChantierRealMeterage(docsM, { id: 'B', name: 'B' }), 1.6);

// Règle n°17 (Yahya) : SUPPRIMER une ligne PRÉVUE au registre = la vider (« Prévu non réalisé ») ; une ligne ajoutée au
// registre sans prévu se supprime normalement
let rowsState: any[] = [
  { rowId: 'p', plan: { chantierId: 'A', barType: '1.8m', plannedRounds: 1 }, reel: { chantierId: 'A', sector: 'Imiter 1', barType: '1.8m', realRounds: 1, realMeterage: 1.5, anfo: 25, tovex: 2.5, amorces: 16, realHoles: 30, chargedHoles: 28, minerMatricule: '38', assistantMatricule: '9', advanceType: 'Avancement' } },
  { rowId: 'l', plan: { chantierId: '' }, reel: { chantierId: 'L', realRounds: 1 } },
];
const depsDel = { getPostState: () => ({ minageRows: rowsState, setMinageRows: (f: any) => { rowsState = typeof f === 'function' ? f(rowsState) : f; } }) };
deleteMinageRow(depsDel, 'Poste 2', 0);
assert.equal(rowsState.length, 2, 'la ligne prévue reste au registre');
assert.equal(rowsState[0].plan.chantierId, 'A', 'son prévu reste affiché');
assert.equal(rowsState[0].reel.chantierId, '', 'son réalisé est vidé');
assert.equal(rowsState[0].reel.realRounds, 0);
assert.equal(rowsState[0].reel.anfo, 0);
assert.equal(rowsState[0].reel.minerMatricule, '');
assert.equal(rowsState[0].reel.sector, 'Imiter 1', 'elle reste dans son secteur');
assert.equal(isMinageLineWithoutChantier(rowsState[0]), false, 'vidée : le scellement l’accepte');
assert.equal(plannedTargetOfRegisterRow(rowsState[0]), null, 'son prévu ne compte nulle part');
const gapsDel = detectMinageGapsForDoc({ id: '2026-11-09', date: '2026-11-09', status: 'scelle', postes: { poste2: { minage: rowsState } } });
assert.deepEqual(gapsDel.map(g => g.kind), ['prevu_non_realise'], 'une explication « Prévu non réalisé » est demandée');
deleteMinageRow(depsDel, 'Poste 2', 1);
assert.equal(rowsState.length, 1, 'la ligne ajoutée sans prévu est vraiment supprimée');

// Volée ratée sur une ligne prévue en Avancement mais réalisée en creusement divers : 0 m prévu, 0 m perdu (porte du métrage)
const vrDF = { id: '2026-11-11', date: '2026-11-11', status: 'scelle', postes: { poste1: { minage: [
  { plan: { chantierId: 'A', advanceType: 'Avancement', barType: '1.8m', plannedRounds: 1 }, reel: { chantierId: 'DF', advanceType: 'Creusement divers', barType: '1.8m', realRounds: 0, volee_ratee: true, anfo: 0 } },
] } } };
const fbDF = buildFailedBlastRegistry({ productionDocs: [vrDF], declarations: [], chantiers: [{ id: 'A', name: 'A', sector: 'Imiter 1' }, { id: 'DF', name: '1163 DF', sector: 'Imiter 2' }] });
assert.equal(fbDF.entries[0].plannedMeterage, 0);
assert.equal(fbDF.entries[0].lostMeterage, 0);

// Option B (Yahya, 17/12) : V.R au mètre sur une ligne PRÉVUE en creusement divers → prévu théorique = 1 volée × barre
const vrB = { id: '2026-11-12', date: '2026-11-12', status: 'scelle', postes: { poste1: { minage: [
  { plan: { chantierId: 'DF', advanceType: 'Creusement divers', barType: '1.8m', plannedRounds: 1 }, reel: { chantierId: 'A', advanceType: 'Avancement', barType: '1.8m', realRounds: 0, volee_ratee: true, anfo: 0 } },
] } } };
const fbB = buildFailedBlastRegistry({ productionDocs: [vrB], declarations: [], chantiers: [{ id: 'A', name: 'A', sector: 'Imiter 1' }, { id: 'DF', name: '1163 DF', sector: 'Imiter 2' }] });
assert.equal(fbB.entries[0].plannedMeterage, plannedMeterageOf({ barType: '1.8m', plannedRounds: 1 }), 'V.R : 1 volée × 1,8 m');

console.log('minage-duplicates OK');
