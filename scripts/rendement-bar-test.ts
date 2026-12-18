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
// Chaque volée est contrôlée toute seule (décision de Yahya) : mètres de la ligne ÷ volées de la ligne
assert.equal(rendementOverBar(3.2, '1.8m', 2), false, '2 volées pour 3,2 m en barre 1,8 m : 1,6 m par volée, accepté');
assert.equal(rendementOverBar(3.8, '1.8m', 2), true, '2 volées pour 3,8 m : 1,9 m par volée, refusé');
assert.equal(rendementOverBar(1.7, '1.8m', 0), false, 'volée non renseignée : contrôle sur la ligne');
assert.equal(rendementOverBar(1.9, '1.8m', 1), true);
// vides : rien à signaler
assert.equal(rendementOverBar(null, '1.8m'), false);
assert.equal(rendementOverBar(1.5, null), false);
assert.equal(rendementOverBar(0, '1.8m'), false);
console.log('rendement-bar OK');
