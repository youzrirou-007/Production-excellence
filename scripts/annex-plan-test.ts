/**
 * Lignes de travaux annexes de la Planification (lib/annexPlanRow.ts).
 *   npx tsx scripts/annex-plan-test.ts
 */
import assert from 'node:assert/strict';
import { annexDetailText, annexFieldsOf, annexFieldsReset, annexPlanWarnings, normalizeAnnexPlanRow, tenth, whole } from '../src/lib/annexPlanRow';

// Champs par type
assert.deepEqual(annexFieldsOf('Boulonnage'), ['bolts']); // décision de Yahya (18/12) : le grillage = Soutènement
assert.deepEqual(annexPlanWarnings({ type: 'Boulonnage', plannedBolts: 12, grillageQuantity: 0 }), []);
assert.equal(annexDetailText({ type: 'Boulonnage', plannedBolts: 12, grillageQuantity: 6 }), '12 boulons, 6 m² de grillage');
assert.deepEqual(annexFieldsOf('Soutènement'), ['bolts', 'grillage']);
assert.deepEqual(annexFieldsOf('Sondage T28'), ['sondage']);
assert.deepEqual(annexFieldsOf("Trou d'ancrage"), ['anchorHoles', 'anchorBar', 'anchorLength']);
assert.deepEqual(annexFieldsOf('Mise à disposition'), ['madObject', 'hours']);
assert.deepEqual(annexFieldsOf('Relevage et rectification'), ['petards']);
assert.deepEqual(annexFieldsOf('Purge'), ['hours', 'remarks']);

// Changer de type : aucune valeur de l'ancien type ne reste
const r1: Record<string, any> = { ...annexFieldsReset('Soutènement'), grillageQuantity: 12.5, plannedBolts: 30 };
const r2: Record<string, any> = { ...r1, ...annexFieldsReset("Trou d'ancrage") };
assert.equal(r2.plannedBolts, 0);
assert.equal(r2.grillageQuantity, 0);
assert.equal(r2.hasGrillage, false);
assert.equal(r2.anchorBar, '1.2m');
assert.equal(annexFieldsReset('Sondage T28').anchorBar, null);

// Lecture d'une ancienne ligne
assert.equal(normalizeAnnexPlanRow({ type: 'Soutenement' }).type, 'Soutènement');
assert.equal(normalizeAnnexPlanRow({ type: 'Soutenement' }).hasGrillage, true);
assert.equal(normalizeAnnexPlanRow({}).type, 'Boulonnage');
assert.equal(normalizeAnnexPlanRow({ type: "Trou d'ancrage" }).anchorBar, '1.2m');
assert.equal(normalizeAnnexPlanRow({ type: "Trou d'ancrage", anchorBar: '1.6m' }).anchorBar, '1.6m');
assert.equal(normalizeAnnexPlanRow({ type: 'Purge' }, ['Boulonnage', 'Purge']).type, 'Purge');

// Nombres saisis
assert.equal(tenth('12,46'), 12.5);
assert.equal(tenth(''), null);
assert.equal(tenth(-3), 0);
assert.equal(whole('7.9'), 7);
assert.equal(whole(''), null);

// Avertissements
assert.deepEqual(annexPlanWarnings({ type: 'Soutènement', plannedBolts: 20, grillageQuantity: 0 }), ['surface de grillage (m²) non renseignée']);
assert.deepEqual(annexPlanWarnings({ type: 'Sondage T28' }), ['aucun sondage choisi']);
assert.deepEqual(annexPlanWarnings({ type: 'Relevage et rectification' }), []);
assert.deepEqual(annexPlanWarnings({ type: 'Purge' }), []);

// Détail imprimé
assert.equal(annexDetailText({ type: 'Soutènement', plannedBolts: 20, grillageQuantity: 7.5 }), '20 boulons, 7,5 m² de grillage');
assert.equal(annexDetailText({ type: "Trou d'ancrage", anchorHoles: 6, anchorBar: '1.2m', anchorLengthM: 1 }), '6 trous, barre 1,2 m, longueur 1 m');
assert.equal(annexDetailText({ type: 'Sondage T28', sondageName: '3', plannedMeters: 4.5 }), 'sondage 3');
assert.equal(annexDetailText({ type: 'Purge', hours: 2, annexRemark: 'toit' }), '2 h, toit');

console.log('annex-plan OK');
