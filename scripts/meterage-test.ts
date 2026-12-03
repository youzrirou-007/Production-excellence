/** Tâche 3 — moteur de calcul (barres dynamiques, jamais de 1,8 m deviné) :  npx tsx scripts/meterage-test.ts */
import assert from 'node:assert/strict';
import { plannedMeterageOf } from '../src/lib/plannedMeterage';
import { rowReal } from '../src/lib/chantierProgress';
import { theoreticalAnfoOfRow } from '../src/lib/theoreticalAnfo';
import { sectionOfMinageRow, gabaritOfMinageRow } from '../src/lib/explosifsDeviation';
import { addToBarTotals, setAdvances, type BarTotalsMap } from '../src/lib/operationTypes';

assert.equal(plannedMeterageOf({ plannedRounds: 2, barType: '1.2m' }), 2.2);
assert.equal(plannedMeterageOf({ plannedRounds: 3, barType: '2.4m' }), 6.9);
assert.equal(plannedMeterageOf({ plannedRounds: 1, barType: '' }), 0);
assert.equal(plannedMeterageOf({ plannedRounds: 4, barType: '1.8m', meterage: 6.5 }), 6.5);
assert.equal(plannedMeterageOf({ plannedRounds: 2, barType: '1.8m' }, { advance_18m: 1.65 }), 3.3);
setAdvances({ '1.2m': 1.05 }); assert.equal(plannedMeterageOf({ plannedRounds: 2, barType: '1.2m' }), 2.1); setAdvances(null);
const m: BarTotalsMap = {}; addToBarTotals(m, '1.2m', 1.1, 1); addToBarTotals(m, '1.8m', 1.7, 1); addToBarTotals(m, null, 5, 5);
assert.deepEqual(m, { '1.2m': { meters: 1.1, rounds: 1 }, '1.8m': { meters: 1.7, rounds: 1 } });
// barre non saisie : jamais devinée en 1,8 m
assert.equal(rowReal({ reel: { realMeterage: 1.0, realRounds: 1, anfo: 15 } }).bar, null);
assert.equal(rowReal({ reel: { realMeterage: 1.0, realRounds: 1, anfo: 15, barType: '1.2m' } }).bar, '1.2m');
// une ratée n'a jamais de métrage
assert.equal(rowReal({ reel: { realMeterage: 1.4, realRounds: 1, volee_ratee: true, barType: '1.8m' } }).meters, 0);
// 0 volée reste 0 (plus de « || 1 »), les mètres d'une ligne sans explosif restent comptés
assert.equal(rowReal({ reel: { realMeterage: 1.3, realRounds: 0, anfo: 0, tovex: 0, barType: '1.8m' } }).rounds, 0);
assert.equal(rowReal({ reel: { realMeterage: 1.3, realRounds: 0, anfo: 0, tovex: 0, barType: '1.8m' } }).meters, 1.3);
// volée tirée sans avancement (0 m) : 1 volée, 0 m
assert.equal(rowReal({ reel: { realMeterage: 0, realRounds: 1, anfo: 25, barType: '2.4m' } }).rounds, 1);
// ancienne ligne sans realRounds : 1 seulement pour une vraie volée
assert.equal(rowReal({ reel: { realMeterage: 1.6, anfo: 30, barType: '1.8m' } }).rounds, 1);
assert.equal(rowReal({ reel: { realMeterage: 1.6, barType: '1.8m' } }).rounds, 0);
// section de la ligne, jamais celle du chantier quand la ligne est enregistrée sans section
const ch = [{ id: 'c1', section: 12, galleryType: '12m2' }];
assert.equal(sectionOfMinageRow({ reel: { chantierId: 'c1', gallerySize: null } }, ch), null);
assert.equal(sectionOfMinageRow({ reel: { chantierId: 'c1' } }, ch), 12);
assert.equal(sectionOfMinageRow({ reel: { chantierId: 'c1', gallerySize: 4 } }, ch), 4);
assert.equal(gabaritOfMinageRow({ reel: { chantierId: 'c1', gallerySize: 4 } }, ch), null);
// théorique 4 m² cheminée : 2 volées × 15 kg
assert.equal(theoreticalAnfoOfRow({ advanceType: 'Cheminée', gallerySize: 4, barType: '1.2m', realRounds: 2 }, []), 30);
// Avancement 9 m² 1,8 m : 19,4 kg par volée (calcul technique) ; combinaison inconnue : null
assert.equal(theoreticalAnfoOfRow({ gallerySize: 9, barType: '1.8m', realRounds: 1 }, []), 19.4);
assert.equal(theoreticalAnfoOfRow({ gallerySize: 4, barType: '1.8m', realRounds: 1 }, []), null);
// Creusement divers 12 m² 2,4 m : 24 kg
assert.equal(theoreticalAnfoOfRow({ advanceType: 'Creusement divers', gallerySize: 12, barType: '2.4m', realRounds: 1 }, []), 24);
console.log('meterage OK');
