/**
 * Creusements divers et ratios « par mètre » :  npx tsx scripts/df-ratios-test.ts   (lancé aussi par npm run lint)
 *
 * Jeu d'essai : une volée d'avancement normale et des creusements divers TRÈS chargés en ANFO, Tovex, amorces et volées.
 * Chaque fonction de la plateforme qui sort un ratio par mètre (kg/m, m/volée) doit donner le ratio de l'avancement seul ;
 * les totaux de consommation et de volées, eux, gardent les creusements divers.
 */
import assert from 'node:assert/strict';
import { summarizeDay } from '../src/lib/daySummaries';
import { computeSectorAggregates } from '../src/lib/sectorAggregates';
import { totalsOfMinage } from '../src/lib/consolidatedReport';
import { collectBlastRows, totalsOf } from '../src/lib/blastReview';
import { computeRh } from '../src/lib/rhDossier';
import { monthlySeries, chantierAlerts, DEFAULT_ALERT_SETTINGS } from '../src/lib/chantierInsights';
import { evaluateMinageRow } from '../src/lib/nonRealisation';
import { buildFailedBlastRegistry } from '../src/lib/failedBlasts';
import { plannedMeterageOf } from '../src/lib/plannedMeterage';
import { setYieldThresholds } from '../src/lib/yieldClassification';

setYieldThresholds({ '1.8m': { faible: 1.3 }, '2.4m': { faible: 1.9 } });
const near = (a: number | null, b: number, what: string) => assert.ok(a !== null && Math.abs(a - b) < 1e-9, `${what} : ${a} au lieu de ${b}`);
const row = (reel: any) => ({ plan: { ...reel, meterage: reel.advanceType === 'Creusement divers' ? 0 : 1.7 }, reel: { sector: 'Imiter 2', chantierId: reel.cid || 'av', minerMatricule: '7', ...reel } });
const AV = row({ advanceType: 'Avancement', barType: '1.8m', gallerySize: 9, realMeterage: 1.6, realRounds: 1, anfo: 30, tovex: 5, amorces: 28 });
const DF = row({ cid: 'df', advanceType: 'Creusement divers', barType: '2.4m', gallerySize: 9, realMeterage: 0, realRounds: 3, anfo: 100, tovex: 10, amorces: 60 });
const DF_OLD = row({ cid: 'df', advanceType: 'Creusement divers', barType: '1.8m', gallerySize: 9, realMeterage: 2, realRounds: 1, anfo: 50, tovex: 4, amorces: 20 });
const DF_VR = row({ cid: 'df', advanceType: 'Creusement divers', barType: '2.4m', gallerySize: 9, realMeterage: 0, realRounds: 0, anfo: 0, volee_ratee: true });
const reg = { id: '2026-12-01', date: '2026-12-01', status: 'scelle', postes: { poste1: { minage: [AV, DF, DF_OLD, DF_VR] } } };
const chantiers = [{ id: 'av', name: 'Accès', sector: 'Imiter 2' }, { id: 'df', name: '1163 DF', sector: 'Imiter 2' }];

// Tableau de bord / journal / explosifs (daySummaries)
const day = summarizeDay({ prodDate: reg.date, planDate: '2026-11-30', prodDoc: reg, planDoc: null } as any);
near(day.totalMeterageRealised, 1.6, 'jour : mètres');
near(day.totalAnfo, 180, 'jour : ANFO consommé (DF compris)');
near(day.ratioAnfo / day.totalMeterageRealised, 30 / 1.6, 'jour : kg/m');
near(day.ratioTovex / day.totalMeterageRealised, 5 / 1.6, 'jour : Tovex/m');
near(day.ratioAmorces / day.totalMeterageRealised, 28 / 1.6, 'jour : amorces/m');

// Santé des secteurs
const sec = computeSectorAggregates([{ prodDate: reg.date, planDate: '', prodDoc: reg, planDoc: null }] as any, chantiers).sectors.find(s => s.name === 'Imiter 2')!;
near(sec.realMet, 1.6, 'secteur : mètres'); near(sec.anfo, 180, 'secteur : ANFO consommé');
near(sec.specificAnfo, 30 / 1.6, 'secteur : kg/m'); near(sec.ratioRounds, 1, 'secteur : volées du m/volée');
near(sec.realRounds, 5, 'secteur : volées tirées (DF comprises)');

// Registre consolidé / rapport journalier
const cons = totalsOfMinage(reg.postes.poste1.minage);
near(cons.meterage, 1.6, 'consolidé : mètres');
assert.deepEqual(Object.keys(cons.byBar), ['1.8m'], 'consolidé : aucune moyenne de barre pour un DF');
near(cons.byBar['1.8m']!.meters / cons.byBar['1.8m']!.rounds, 1.6, 'consolidé : m/volée 1,8 m');

// Espace DT — revue des tirs
const bt = totalsOf(collectBlastRows([{ date: reg.date, doc: reg }], { chantiers, theoOf: () => null, nameOf: x => x }));
near(bt.meters, 1.6, 'tirs : mètres'); near(bt.anfo, 180, 'tirs : ANFO consommé');
near(bt.anfoPerMeter, 30 / 1.6, 'tirs : ANFO/m'); near(bt.tovexPerMeter, 5 / 1.6, 'tirs : Tovex/m'); near(bt.amorcesPerMeter, 28 / 1.6, 'tirs : amorces/m');

// Dossier RH (mineur 7 : toutes les lignes)
const mi = computeRh([reg], { chantiers, planningSheets: [], wagonsTargetFor: () => 0 } as any).people.get('7')!.mineur;
near(mi.meters, 1.6, 'RH : mètres'); near(mi.anfo, 180, 'RH : ANFO consommé');
near(mi.ratioAnfo / mi.meters, 30 / 1.6, 'RH : kg/m'); near(mi.ratioTovex / mi.meters, 5 / 1.6, 'RH : Tovex/m');

// Page Chantiers — séries mensuelles et alertes
const rec = (date: string, r: any) => ({ id: date + Math.random(), date, shift: 'Poste 1', barType: r.reel.barType, advanceType: r.reel.advanceType,
  realMeterage: r.reel.advanceType === 'Creusement divers' ? 0 : r.reel.realMeterage, realRounds: r.reel.realRounds, minerName: '', chiefName: '',
  anfo: r.reel.anfo, tovex: r.reel.tovex || 0, amorces: r.reel.amorces || 0, isRatee: false });
const ms = monthlySeries([rec('2026-12-01', AV), rec('2026-12-01', DF)] as any, ['2026-12'], d => d.slice(0, 7))[0];
near(ms.ratioAnfo / ms.meters, 30 / 1.6, 'chantier : kg/m du mois');
// Rendement en baisse 4 semaines de suite (1,6 → 1,5 → 1,4 → 1,3) : des volées de DF sur la même barre n'y changent rien
const weeks = ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'];
const avWeek = (d: string, m: number) => rec(d, row({ advanceType: 'Avancement', barType: '1.8m', realMeterage: m, realRounds: 1, anfo: 30 }));
const dfWeek = (d: string) => rec(d, row({ advanceType: 'Creusement divers', barType: '1.8m', realMeterage: 0, realRounds: 3, anfo: 90 }));
const recs = [avWeek(weeks[0], 1.6), dfWeek(weeks[0]), avWeek(weeks[1], 1.5), avWeek(weeks[2], 1.4), avWeek(weeks[3], 1.3), dfWeek('2026-12-03')];
const alerts = chantierAlerts(recs as any, [], '2026-12-03', '2026-11-02', DEFAULT_ALERT_SETTINGS);
assert.ok(alerts.some(a => a.kind === 'decline'), 'baisse détectée malgré les volées de DF');
assert.ok(!alerts.some(a => a.kind === 'inactive'), 'une volée de DF le 03/12 = le chantier a travaillé');

// Explications et volées ratées
assert.equal(evaluateMinageRow(DF_OLD.plan, { ...DF_OLD.reel, realMeterage: 0.5 }), null, 'un DF n\'est jamais « rendement faible »');
const vr = buildFailedBlastRegistry({ productionDocs: [reg], declarations: [], chantiers }).entries;
assert.equal(vr.length, 1, 'la V.R du DF reste une V.R'); near(vr[0].lostMeterage, 0, 'V.R de DF : 0 m perdu');
near(plannedMeterageOf({ advanceType: 'Creusement divers', plannedRounds: 2, barType: '2.4m' }), 0, 'DF : 0 m prévu');

console.log('df-ratios OK');
