/** Tâche 4 — agrégats par barre et par type, règle « volée » unique :  npx tsx scripts/aggregates-test.ts */
import assert from 'node:assert/strict';
import { summarizeDay } from '../src/lib/daySummaries';
import { computeSectorAggregates } from '../src/lib/sectorAggregates';
import { totalsOfMinage } from '../src/lib/consolidatedReport';
import { detectMinageGapsForDoc } from '../src/lib/nonRealisation';
import { collectBlastRows, totalsOf } from '../src/lib/blastReview';
import { setYieldThresholds } from '../src/lib/yieldClassification';

setYieldThresholds({ '1.8m': { faible: 1.3 }, '2.4m': { faible: 1.9 } });
const row = (reel: any) => ({ plan: { ...reel }, reel: { sector: 'Imiter 1', chantierId: 'c1', ...reel } });
const reg = {
  id: '2026-07-01', date: '2026-07-01', status: 'scelle',
  postes: { poste1: { minage: [
    row({ advanceType: 'Avancement', barType: '1.8m', realMeterage: 1.6, realRounds: 1, anfo: 30 }),
    row({ advanceType: 'Cheminée', barType: '1.2m', realMeterage: 1.0, realRounds: 1, anfo: 15 }),
    row({ advanceType: 'Creusement divers', barType: '2.4m', realMeterage: 1.5, realRounds: 0 }),
    row({ advanceType: 'Avancement', barType: '1.8m', realMeterage: 0, realRounds: 0, volee_ratee: true }),
    row({ advanceType: 'Avancement', barType: '1.8m', realMeterage: 1.3, realRounds: 0 }),
  ] } },
};
const chantiers = [{ id: 'c1', sector: 'Imiter 1' }];
const day = summarizeDay({ prodDate: reg.date, planDate: '2026-06-30', prodDoc: reg, planDoc: null } as any);
assert.equal(day.totalRounds, 2);
// les mètres saisis sans explosif comptent ; jamais ceux d'un creusement divers (porte du métrage : payé au devis)
assert.equal(Math.round(day.totalMeterageRealised * 100) / 100, 3.9);
const sec = computeSectorAggregates([{ prodDate: reg.date, planDate: '', prodDoc: reg, planDoc: null }] as any, chantiers).sectors[0];
assert.deepEqual(sec.byBar, { '1.8m': { meters: 1.6, rounds: 1 }, '1.2m': { meters: 1.0, rounds: 1 } });
assert.equal(sec.m18, 1.6); assert.equal(sec.r18, 1); // la cheminée 1,2 m n'entre jamais dans la moyenne 1,8 m
assert.equal(sec.byType['Creusement divers']?.meters ?? 0, 0); // creusement divers : jamais de mètres
assert.deepEqual(sec.byType['Cheminée'], { meters: 1.0, rounds: 1 });
const cons = totalsOfMinage(reg.postes.poste1.minage);
assert.deepEqual(cons.byBar, sec.byBar);
assert.equal(cons.failedRounds, 1);
// rendement faible : jamais pour une ligne sans explosif ni pour une cheminée sans seuil
const gaps = detectMinageGapsForDoc(reg);
assert.deepEqual(gaps.map(g => g.kind), ['volee_ratee']);
// Espace DT : mètres de toutes les lignes, tirs = volées + ratées
const bt = totalsOf(collectBlastRows([{ date: reg.date, doc: reg }], { chantiers, theoOf: () => null, nameOf: x => x }));
assert.equal(bt.tirs, 3);
assert.equal(Math.round(bt.meters * 100) / 100, 3.9);
console.log('aggregates OK');
