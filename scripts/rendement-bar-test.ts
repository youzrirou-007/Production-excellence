import assert from 'node:assert/strict';
import { rendementOverBar, barMeters } from '../src/lib/operationTypes';
assert.equal(barMeters('1.8m'), 1.8);
assert.equal(barMeters('2.4m'), 2.4);
assert.equal(barMeters(null), null);
// rendement ≤ barre : accepté
assert.equal(rendementOverBar(1.7, '1.8m'), false);
assert.equal(rendementOverBar(1.8, '1.8m'), false);
assert.equal(rendementOverBar(2.4, '2.4m'), false);
// rendement > barre : refusé
assert.equal(rendementOverBar(2.3, '1.8m'), true);
assert.equal(rendementOverBar(2.5, '2.4m'), true);
// vides : rien à signaler
assert.equal(rendementOverBar(null, '1.8m'), false);
assert.equal(rendementOverBar(1.5, null), false);
assert.equal(rendementOverBar(0, '1.8m'), false);
console.log('rendement-bar OK');
