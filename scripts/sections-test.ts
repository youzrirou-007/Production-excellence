import assert from 'node:assert/strict';
import { sectionForType, sectionChoices, allSections, parseSection, sectionLabel, allowedSections, setSectionsByType, theoreticalExplosives, NO_SECTION, DEFAULT_SECTIONS_BY_TYPE } from '../src/lib/operationTypes';

// Décisions de Yahya (18/12) : sections réglables par type (Superadmin, ajout possible), 1 m² en cheminée,
// « Sans section » (NS) possible pour le creusement divers.
assert.equal(parseSection('12m2'), 12);
assert.equal(parseSection(8), 9, 'le 8 m² du fichier SMI reste 9 m²');
assert.equal(parseSection('1'), 1, '1 m²');
assert.equal(parseSection('6 m²'), 6, 'section ajoutée dans le réglage');
assert.equal(parseSection('NS'), NO_SECTION);
assert.equal(parseSection('sans section'), NO_SECTION);
assert.equal(parseSection(''), null, 'vide = pas saisi');
assert.equal(parseSection('abc'), null);
assert.equal(parseSection(-3), null);
assert.equal(sectionLabel(NO_SECTION), 'NS (sans section)');
assert.equal(sectionLabel(12), '12 m²');
assert.equal(sectionLabel(null), '—');

assert.deepEqual([...DEFAULT_SECTIONS_BY_TYPE['Cheminée']], [4, 1], 'cheminée : 4 m² (défaut) et 1 m²');
assert.deepEqual([...allowedSections('Avancement', null)], [12, 9]);
assert.deepEqual([...allowedSections('Creusement divers', null)], [12, 9]);
setSectionsByType({ 'Creusement divers': [12, 9, NO_SECTION], 'Cheminée': [4, 1, 6] });
assert.deepEqual([...allowedSections('Creusement divers')], [12, 9, 0], 'NS choisi dans le réglage');
assert.deepEqual([...allowedSections('Cheminée')], [4, 1, 6], 'section ajoutée');
assert.deepEqual([...allowedSections('Avancement')], [12, 9], 'type non réglé : défaut');
setSectionsByType({ Avancement: [] });
assert.deepEqual([...allowedSections('Avancement')], [12, 9], 'liste vide : jamais aucune section');
setSectionsByType(null);

// Explosifs théoriques réglables aussi pour une section ajoutée ou NS
assert.equal(theoreticalExplosives('Cheminée', 1, '1.2m', {}), null, '1 m² sans réglage : pas de théorique inventé');
assert.deepEqual(theoreticalExplosives('Cheminée', 1, '1.2m', { 'Cheminée|1|1.2m': { trous: 6, amorces: 6, tovexKg: 0.5, anfoKg: 4 } }), { trous: 6, amorces: 6, tovexKg: 0.5, anfoKg: 4 });
assert.deepEqual(theoreticalExplosives('Creusement divers', NO_SECTION, '2.4m', { 'Creusement divers|0|2.4m': { trous: 10, amorces: 10, tovexKg: 1, anfoKg: 12 } })?.anfoKg, 12);
// Décision de Yahya (18/12 matin) : NS = niches (creusement divers) seulement ; jamais sur un chantier ni un avancement
setSectionsByType({ 'Creusement divers': [12, 9, NO_SECTION] });
assert.equal(allSections().includes(NO_SECTION), false, 'jamais NS comme section par défaut d\'un chantier');
assert.equal(sectionForType('Avancement', NO_SECTION), 12, 'NS → section par défaut de l\'avancement');
assert.equal(sectionForType('Cheminée', NO_SECTION), 4);
assert.equal(sectionForType('Creusement divers', NO_SECTION), NO_SECTION, 'NS reste sur une niche');
assert.equal(sectionForType('Avancement', 9), 9);
assert.equal(sectionChoices('Avancement', NO_SECTION).includes(NO_SECTION), false);
assert.equal(sectionChoices('Creusement divers', NO_SECTION).includes(NO_SECTION), true);
setSectionsByType(null);

console.log('sections OK');
