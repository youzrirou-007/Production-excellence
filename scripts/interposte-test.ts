import assert from 'node:assert/strict';
import { extractionMinutes, maxWagonsOf, posteMaxWagons } from '../src/lib/extractionInterposte';
import { generateOperationalAlerts } from '../src/lib/operationalAlerts';
import { computeRh } from '../src/lib/rhDossier';

// Décision de Yahya (18/12) : l'équipe d'extraction peut faire l'INTER-POSTE — toujours 2 h de plus après son poste
// (6 h effectives → 8 h) ; 8 min par wagon au minimum → 45 wagons au plus, 60 avec l'inter-poste.
assert.equal(extractionMinutes({}), 360);
assert.equal(extractionMinutes({ interposte: true }), 480);
assert.equal(maxWagonsOf({}), 45);
assert.equal(maxWagonsOf({ interposte: true }), 60);
assert.equal(posteMaxWagons([{ reel: {} }]), 45);
assert.equal(posteMaxWagons([{ reel: { interposte: true } }]), 60);
assert.equal(posteMaxWagons([]), 45);

const doc = (reel: any) => ({ id: '2026-11-20', date: '2026-11-20', status: 'scelle', postes: { poste1: { minage: [], extraction: [{ reel }] } } });
const imp = (d: any) => generateOperationalAlerts({ sealedDocs: [d], planningSheets: [], chantiers: [], advances: null, todayStr: '2026-12-01' } as any).filter(a => a.id.startsWith('extraction-impossible'));
assert.equal(imp(doc({ wagonsActual: 50 })).length, 1, '50 wagons sans inter-poste : impossible');
assert.equal(imp(doc({ wagonsActual: 50, interposte: true })).length, 0, '50 wagons avec inter-poste : possible');
assert.equal(imp(doc({ wagonsActual: 61, interposte: true })).length, 1, '61 wagons même avec inter-poste : impossible');
assert.match(imp(doc({ wagonsActual: 50 }))[0].message, /20\/11\/2026/, 'date en français');

// RH : « a travaillé l'inter-poste » pour l'équipe, et pour le chef qui reste (case facultative)
const rh = computeRh([doc({ wagonsActual: 50, interposte: true, interposteChef: 'C1', treuilliste: 'T1', equipier1: 'E1' })] as any, {
  chantiers: [], planningSheets: [], wagonsTargetFor: () => 45, advances: null,
} as any);
const st = (m: string) => rh.people.get(m) as any;
assert.equal(st('T1')?.extraction.interposte, 1, 'treuilliste : 1 inter-poste');
assert.equal(st('E1')?.extraction.interposte, 1, 'équipier : 1 inter-poste');
assert.equal(st('C1')?.interposteChef, 1, 'chef resté pour l inter-poste');
console.log('interposte OK');
