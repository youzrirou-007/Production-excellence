/**
 * Correction des types (fautes de saisie du suivi Excel SMI) :  npx tsx scripts/type-corrections-test.ts   (npm run lint)
 *
 * Ma décision (Yahya) : « 1143 Recoupe Niche 1 et 2 » sont des accès vers les niches → Avancement partout ;
 * « Niche 570 » est un creusement divers → Creusement divers partout. Une ligne Niche 570 qui portait des mètres en
 * Avancement voit ces mètres reportés sur l'avancement du même secteur et du même mois (même règle que le premier report) :
 * les totaux par mois et par secteur ne changent pas.
 */
import assert from 'node:assert/strict';
import { planTypeCorrections, TYPE_CORRECTIONS } from '../src/lib/typeCorrections';
import { planDfMeterTransfer, docsAfterTransfer, minageTotals } from '../src/lib/smiImport/dfMeterTransfer';

const row = (chantierId: string, advanceType: string, extra: any = {}) => ({
  plan: { chantierId, advanceType, barType: '1.8m', plannedRounds: 1 },
  reel: { chantierId, advanceType, sector: extra.sector || 'Imiter Est', barType: '1.8m', realRounds: 1, realMeterage: 0, anfo: 25, ...extra },
});
const chantiers = [
  { id: 'smi-1143-recoupe-niche-1', name: '1143 Recoupe Niche 1', sector: 'Imiter 2', advanceTypes: ['Avancement', 'Creusement divers'] },
  { id: 'smi-1143-recoupe-niche-2', name: '1143 Recoupe Niche 2', sector: 'Imiter 2', advanceTypes: ['Avancement', 'Creusement divers'] },
  { id: 'smi-niche-570', name: 'Niche 570', sector: 'Imiter Est', advanceTypes: ['Avancement', 'Creusement divers'] },
  { id: 'gal-est', name: 'Galerie Est', sector: 'Imiter Est', advanceTypes: ['Avancement'] },
];
const docs = [
  { id: '2026-09-14', date: '2026-09-14', status: 'scelle', postes: { poste2: { minage: [
    row('smi-niche-570', 'Avancement', { realMeterage: 1.4 }),               // faute : Niche 570 en avancement, avec 1,4 m
    row('gal-est', 'Avancement', { realMeterage: 0.9 }),                      // avancements qui recevront les 1,4 m
    row('gal-est', 'Avancement', { realMeterage: 0.9 }),
    row('gal-est', 'Avancement', { realMeterage: 0.9 }),
    row('smi-niche-570', 'Creusement divers'),                                // déjà juste : inchangé (index 4)
  ] } } },
  { id: '2026-11-21', date: '2026-11-21', status: 'scelle', postes: { poste2: { minage: [
    row('smi-1143-recoupe-niche-1', 'Creusement divers', { sector: 'Imiter 2' }), // faute
    row('smi-1143-recoupe-niche-2', 'Creusement divers', { sector: 'Imiter 2' }), // faute
    row('smi-1143-recoupe-niche-2', 'Avancement', { sector: 'Imiter 2' }),        // déjà juste
  ] } } },
];

assert.deepEqual(TYPE_CORRECTIONS.map(c => [c.chantierId, c.type]), [
  ['smi-1143-recoupe-niche-1', 'Avancement'],
  ['smi-1143-recoupe-niche-2', 'Avancement'],
  ['smi-niche-570', 'Creusement divers'],
]);

const p = planTypeCorrections(docs, chantiers);
assert.deepEqual(p.lines.map(l => [l.docId, l.poste, l.index, l.chantier, l.from, l.to]), [
  ['2026-09-14', 'poste2', 0, 'Niche 570', 'Avancement', 'Creusement divers'],
  ['2026-11-21', 'poste2', 0, '1143 Recoupe Niche 1', 'Creusement divers', 'Avancement'],
  ['2026-11-21', 'poste2', 1, '1143 Recoupe Niche 2', 'Creusement divers', 'Avancement'],
]);
// le plan ET le réel portent le bon type ; rien d'autre ne bouge
const sep = p.docsAfter.find((d: any) => d.id === '2026-09-14');
assert.equal(sep.postes.poste2.minage[0].reel.advanceType, 'Creusement divers');
assert.equal(sep.postes.poste2.minage[0].plan.advanceType, 'Creusement divers');
assert.equal(sep.postes.poste2.minage[0].reel.realMeterage, 1.4, 'les mètres ne sont pas touchés ici (le report s’en charge)');
assert.equal(docs[0].postes.poste2.minage[0].reel.advanceType, 'Avancement', 'les registres d’origine ne sont pas modifiés');
// chantiers : un seul type
assert.deepEqual(p.chantierUpdates, [
  { id: 'smi-1143-recoupe-niche-1', advanceTypes: ['Avancement'] },
  { id: 'smi-1143-recoupe-niche-2', advanceTypes: ['Avancement'] },
  { id: 'smi-niche-570', advanceTypes: ['Creusement divers'] },
]);

// Report des 1,4 m de la Niche 570 : totaux par mois et secteur identiques
const transfer = planDfMeterTransfer(p.docsAfter, chantiers, {});
assert.equal(transfer.movableMeters, 1.4);
const before = minageTotals(docs, chantiers, {}, 'porte');
const after = minageTotals(docsAfterTransfer(p.docsAfter, transfer), chantiers, {}, 'porte');
assert.deepEqual(after, before);

// Ligne à moitié corrigée à la main : le réel est juste, le plan porte encore l'ancien type → le plan est corrigé
const half = row('smi-1143-recoupe-niche-1', 'Avancement', { sector: 'Imiter 2' });
half.plan.advanceType = 'Creusement divers';
const ph = planTypeCorrections([{ id: '2026-11-22', date: '2026-11-22', status: 'scelle', postes: { poste1: { minage: [half] } } }], chantiers);
assert.equal(ph.lines.length, 1, 'la ligne dont seul le plan est faux est corrigée');
assert.equal(ph.lines[0].from, 'Creusement divers');
assert.equal(ph.docsAfter[0].postes.poste1.minage[0].plan.advanceType, 'Avancement');
assert.equal(ph.docsAfter[0].postes.poste1.minage[0].reel.advanceType, 'Avancement');

// Base déjà juste : rien à faire
const again = planTypeCorrections(docsAfterTransfer(p.docsAfter, transfer), chantiers.map(c => {
  const u = p.chantierUpdates.find(x => x.id === c.id);
  return u ? { ...c, advanceTypes: u.advanceTypes } : c;
}));
assert.equal(again.lines.length, 0);
assert.equal(again.chantierUpdates.length, 0);

console.log('type-corrections : OK');
