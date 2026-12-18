import assert from 'node:assert/strict';
import { generateOperationalAlerts } from '../src/lib/operationalAlerts';

// Règle de Yahya : 8 min par wagon est un plancher physique → 45 wagons au plus sur un poste (6 h). Plus = fausse déclaration.
const doc = (wagons: number[]) => ({ id: '2026-11-20', date: '2026-11-20', status: 'scelle', postes: {
  poste1: { minage: [], extraction: wagons.map(w => ({ reel: { wagonsActual: w } })) } } });
const imp = (d: any) => generateOperationalAlerts({ sealedDocs: [d], planningSheets: [], chantiers: [], advances: null, todayStr: '2026-12-01' } as any)
  .filter(a => a.id.startsWith('extraction-impossible'));
assert.equal(imp(doc([45])).length, 0, '45 wagons : possible');
assert.equal(imp(doc([46])).length, 1, '46 wagons : impossible');
assert.equal(imp(doc([30, 20])).length, 1, 'somme du poste : 50');
assert.equal(imp(doc([46]))[0].type, 'red');
assert.equal(imp(doc([46]))[0].category, 'EXTRACTION');
console.log('extraction-alert OK');
