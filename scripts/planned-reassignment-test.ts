/**
 * Où va le prévu — règles n°14, n°16, n°17 et porte du métrage (Yahya) :  npx tsx scripts/planned-reassignment-test.ts   (npm run lint)
 *  - source : registre SCELLÉ qui porte le plan → son plan, ligne par ligne ; sinon la fiche de planning ;
 *  - n°14 : prévu A, réalisé B → le prévu va à B (et à son secteur) ;
 *  - n°16 / n°17 : ligne prévue puis vidée (ou supprimée) → le prévu ne compte nulle part ;
 *  - porte du métrage : ligne réalisée en creusement divers → 0 m prévu.
 */
import assert from 'node:assert/strict';
import { plannedLinesOfPoste, plannedMetersOfLine, plannedTargetOfRegisterRow, plannedMetersOfRegisterRow } from '../src/lib/plannedReassignment';
import { computeChantierPlanVsReal } from '../src/lib/chantierProgress';
import { plannedMeterageOf } from '../src/lib/plannedMeterage';
import { computeSectorAggregates } from '../src/lib/sectorAggregates';
import { buildPostBlocks, totalsOfMinage } from '../src/lib/consolidatedReport';
import { summarizeDay } from '../src/lib/daySummaries';
import { typeBreakdown } from '../src/lib/typeBreakdown';
import { collectActivity } from '../src/lib/chantierActivity';
import { evaluateMinageRow, detectMinageGapsForDoc } from '../src/lib/nonRealisation';

const P = (chantierId: string, extra: any = {}) => ({ chantierId, barType: '1.8m', plannedRounds: 1, advanceType: 'Avancement', ...extra });
const R = (chantierId: string, extra: any = {}) => ({ chantierId, advanceType: 'Avancement', barType: '1.8m', realRounds: 1, realMeterage: 1.5, anfo: 25, ...extra });
const reg = (id: string, status: string, rows: any[]) => ({ id, date: id, status, postes: { poste2: { minage: rows } } });

// Registre scellé du 10/11 (poste 2) et fiche de planning du 09/11 (pour le 10/11), avec une ligne Z supprimée au registre
const register = reg('2026-11-10', 'scelle', [
  { plan: P('A'), reel: R('B') },                                       // A → B (règle n°14)
  { plan: P('C'), reel: R('C') },                                       // normale
  { plan: P('D'), reel: { chantierId: '', realRounds: 0, anfo: 0 } },   // vidée (règle n°16)
  { plan: P('G'), reel: R('G') },                                       // ancien doublon : G reste G
  { plan: P('G'), reel: R('H') },                                       // ancien doublon : G → H
  { plan: {}, reel: R('L') },                                           // ajoutée au registre (saisie libre) : prévu théorique 1 volée × barre utilisée
]);
const sheet = { id: '2026-11-09', postes: { poste2: { minage: ['A', 'C', 'D', 'G', 'G', 'Z'].map(c => P(c)) } } };
const one = plannedMeterageOf(P('A'), null);
assert.ok(one > 0);

// 1) Lignes de prévu : le registre scellé est la source, ligne par ligne
const lines = plannedLinesOfPoste(register, sheet, 'poste2');
assert.deepEqual(lines.map(l => l.chantierId), ['B', 'C', 'G', 'H', 'L'], 'A→B, C, G, G→H ; D vidée et Z supprimée ne comptent pas ; L (saisie libre) : prévu théorique');
assert.ok(lines.every(l => l.registerRow), 'toutes viennent du registre');
// Sans registre scellé (jour prévu non réalisé) : la fiche
assert.deepEqual(plannedLinesOfPoste(null, sheet, 'poste2').map(l => l.chantierId), ['A', 'C', 'D', 'G', 'G', 'Z']);
assert.deepEqual(plannedLinesOfPoste({ ...register, status: 'brouillon' }, sheet, 'poste2').map(l => l.chantierId), ['A', 'C', 'D', 'G', 'G', 'Z'], 'brouillon : la fiche');
// Registre scellé créé à la main (aucune ligne prévue) : il fait foi, L reçoit son prévu (décision de Yahya, 17/12)
assert.deepEqual(plannedLinesOfPoste(reg('2026-11-10', 'scelle', [{ plan: {}, reel: R('L') }]), sheet, 'poste2').map(l => l.chantierId), ['L']);
// Registre scellé dont le poste n'a AUCUNE ligne : jour prévu non réalisé → la fiche
assert.deepEqual(plannedLinesOfPoste(reg('2026-11-10', 'scelle', []), sheet, 'poste2').map(l => l.chantierId), ['A', 'C', 'D', 'G', 'G', 'Z']);
// Pas de fiche : le plan recopié dans le registre (même non scellé), comme avant
assert.deepEqual(plannedLinesOfPoste({ ...register, status: 'brouillon' }, null, 'poste2').map(l => l.chantierId), ['B', 'C', 'G', 'H', 'L']);
// Autre poste : rien
assert.deepEqual(plannedLinesOfPoste(register, sheet, 'poste1'), []);

// 2) Porte du métrage : A (Avancement) réalisé sur un creusement divers → 0 m prévu
const toDF = { plan: P('A'), reel: R('DF', { advanceType: 'Creusement divers', realMeterage: 0 }) };
assert.equal(plannedMetersOfRegisterRow(toDF, null), 0, 'réalisé en creusement divers : jamais de mètres prévus');
assert.equal(plannedMetersOfLine(plannedLinesOfPoste(reg('2026-11-12', 'scelle', [toDF]), null, 'poste2')[0], null), 0);
assert.equal(plannedMetersOfRegisterRow({ plan: P('C'), reel: R('C') }, null), one);
assert.equal(plannedTargetOfRegisterRow(register.postes.poste2.minage[2]), null, 'ligne vidée');

// 3) Barre « prévu / réalisé » des chantiers
const chantiers = ['A', 'B', 'C', 'D', 'G', 'H', 'Z', 'L'].map(id => ({ id, name: id }));
const pvr = computeChantierPlanVsReal(chantiers, [register], [sheet], null, '2026-12-01');
assert.equal(pvr.A?.planned || 0, 0, 'A ne garde rien de prévu');
assert.equal(pvr.B?.planned, one, 'B reçoit le prévu');
assert.equal(pvr.D?.planned || 0, 0, 'D (vidée) : prévu retiré');
assert.equal(pvr.Z?.planned || 0, 0, 'Z (supprimée au registre) : prévu retiré, comme une ligne vidée');
assert.equal(pvr.G?.planned, one);
assert.equal(pvr.H?.planned, one);
assert.equal(pvr.L?.planned, one, 'L (saisie libre) : prévu théorique');

// 4) Par secteur : le prévu suit B dans son secteur
const chS = [{ id: 'A', name: 'A', sector: 'Imiter 1' }, { id: 'B', name: 'B', sector: 'Imiter 2' }, { id: 'C', name: 'C', sector: 'Imiter 2' }, { id: 'D', name: 'D', sector: 'Imiter 1' }, { id: 'G', name: 'G', sector: 'Imiter Est' }, { id: 'H', name: 'H', sector: 'Imiter Est' }, { id: 'Z', name: 'Z', sector: 'Imiter Est' }, { id: 'L', name: 'L', sector: 'Imiter Est' }];
const day = { prodDate: '2026-11-10', planDate: '2026-11-09', prodDoc: register, planDoc: sheet };
const agg = computeSectorAggregates([day as any], chS, null);
const planOf = (n: string) => (agg.sectors.find((x: any) => x.name === n) as any)?.planMet;
assert.equal(planOf('Imiter 1'), 0, 'Imiter 1 : A parti sur B, D vidée');
assert.equal(planOf('Imiter 2'), 2 * one, 'Imiter 2 : B (reçu de A) + C');
assert.equal(planOf('Imiter Est'), 3 * one, 'Imiter Est : G + H + L saisie libre (Z supprimée ne compte pas)');
// Résumé du jour (total du site)
assert.equal(summarizeDay(day as any, {}).totalMeteragePlanned, 5 * one); // B, C, G, H + L (saisie libre)
// Jour prévu sans registre scellé : toute la fiche compte (prévu non réalisé)
assert.equal(summarizeDay({ prodDate: '2026-11-10', planDate: '2026-11-09', prodDoc: null, planDoc: sheet } as any, {}).totalMeteragePlanned, 6 * one);

// 5) Rapport consolidé : la ligne vidée sort du rapport ; une ligne réalisée en creusement divers n'a pas de prévu
const blocks = buildPostBlocks(register, chS);
const allMinage = blocks.flatMap(b => b.sectors.flatMap(s => s.minage));
assert.equal(allMinage.length, 5, '6 lignes au registre − 1 vidée');
assert.equal(totalsOfMinage(allMinage, null).rows, 5);
assert.equal(totalsOfMinage([toDF], null).planMeterage, 0);

// 6) Tableau « Minage par type d'avancement »
const tb = typeBreakdown([reg('2026-11-12', 'scelle', [toDF, { plan: P('C'), reel: R('C') }])]);
const dfRow = tb.types.find(t => t.type === 'Creusement divers')!;
assert.equal(dfRow.plannedMeters, 0, 'la ligne Creusement divers n’a jamais de mètres prévus');
assert.equal(dfRow.plannedRounds, 1, 'sa volée prévue reste comptée');
assert.equal(tb.total.plannedMeters, one);
// Jours passés planifiés sans registre scellé : leur prévu compte aussi (comme la Synthèse mensuelle)
const tb2 = typeBreakdown([], [sheet]);
assert.equal(tb2.total.plannedMeters, 6 * one);
assert.equal(tb2.total.plannedRounds, 6);
assert.equal(tb2.total.realRounds, 0);

// 7) Audit du 17/12 : le prévu d'une ligne se range sous le TYPE RÉALISÉ partout (comme le tableau par type)
{
  const toCh = reg('2026-11-13', 'scelle', [{ plan: P('C'), reel: R('C', { advanceType: 'Cheminée' }) }]);
  const chC = [{ id: 'C', name: 'C', sector: 'Imiter 2' }];
  const a2 = computeSectorAggregates([{ prodDate: '2026-11-13', planDate: '2026-11-12', prodDoc: toCh, planDoc: null } as any], chC, null);
  const act = (a2.sectors.find((x: any) => x.name === 'Imiter 2') as any).activity;
  assert.equal(act['Cheminée|1.8m']?.planRounds, 1, 'secteurs : prévu rangé sous le type réalisé (Cheminée)');
  assert.equal(act['Avancement|1.8m']?.planRounds || 0, 0, 'secteurs : rien sous le type prévu (Avancement)');
  const actLines = collectActivity([toCh], [{ id: '2026-11-12', postes: { poste2: { minage: [P('C')] } } }], chC, { advances: null, today: '2026-12-01' });
  assert.equal(actLines.plan[0]?.kind, 'Cheminée', 'activité des chantiers : prévu rangé sous le type réalisé');
}
// 8) Audit du 17/12 : une V.R réalisée en creusement divers a 0 m prévu dans les Explications (comme les Volées ratées)
{
  const g = evaluateMinageRow(P('A'), R('DF', { advanceType: 'Creusement divers', volee_ratee: true, realMeterage: 0 }));
  assert.equal(g?.kind, 'volee_ratee');
  assert.equal(g?.plannedMeters, 0, 'V.R en creusement divers : 0 m prévu');
  assert.equal(evaluateMinageRow(P('A', { meterage: one }), R('A', { volee_ratee: true }))?.plannedMeters, one, 'V.R normale : son prévu (mètres écrits sur le plan)');
  assert.equal(evaluateMinageRow(P('A', { meterage: one }), R('DF', { advanceType: 'Creusement divers', volee_ratee: true, realMeterage: 0 }))?.plannedMeters, 0, 'V.R en creusement divers, plan avec mètres écrits : 0 m');
}

// 9) Option B (décision de Yahya, 17/12) : prévu en CREUSEMENT DIVERS mais réalisé AU MÈTRE (Avancement, Cheminée)
//    → prévu théorique = 1 volée (règle n°3 : une ligne = une volée) × avancée de la barre (barre RÉALISÉE, sinon celle du plan)
{
  const DFP = (extra: any = {}) => P('N570', { advanceType: 'Creusement divers', ...extra });
  const one24 = plannedMeterageOf({ barType: '2.4m', plannedRounds: 1 }, null);
  assert.equal(plannedMetersOfRegisterRow({ plan: DFP(), reel: R('X') }, null), one, 'DF prévu, Avancement réalisé : 1 volée × 1,8 m');
  assert.equal(plannedMetersOfRegisterRow({ plan: DFP({ plannedRounds: 0 }), reel: R('X') }, null), one, 'case volée vide ou 0 : 1 volée (une ligne = une volée)');
  assert.equal(plannedMetersOfRegisterRow({ plan: DFP({ plannedRounds: '' }), reel: R('X') }, null), one, 'case vide : 1 volée');
  assert.equal(plannedMetersOfRegisterRow({ plan: DFP({ plannedRounds: 2 }), reel: R('X') }, null), one, 'jamais plus d\'1 volée par ligne');
  assert.equal(plannedMetersOfRegisterRow({ plan: DFP(), reel: R('X', { barType: '2.4m' }) }, null), one24, 'barre réalisée 2,4 m');
  assert.equal(plannedMetersOfRegisterRow({ plan: DFP(), reel: R('X', { advanceType: 'Creusement divers', realMeterage: 0 }) }, null), 0, 'DF prévu et DF réalisé : 0 m');
  assert.equal(plannedMetersOfRegisterRow({ plan: DFP(), reel: { chantierId: '', realRounds: 0 } }, null), 0, 'DF prévu puis vidé : 0 m');
  const regB = reg('2026-11-14', 'scelle', [{ plan: DFP(), reel: R('X') }]);
  const pvrB = computeChantierPlanVsReal([{ id: 'X', name: 'X' }, { id: 'N570', name: 'N570' }], [regB], [{ id: '2026-11-13', postes: { poste2: { minage: [DFP()] } } }], null, '2026-12-01');
  assert.equal(pvrB.X?.planned, one, 'le chantier réalisé X reçoit le prévu théorique');
  assert.equal(pvrB.N570?.planned || 0, 0);
  const tbB = typeBreakdown([regB]);
  assert.equal(tbB.types.find((t: any) => t.type === 'Avancement')?.plannedMeters, one, 'tableau par type : prévu théorique sous Avancement');
  // L'explication « changement de galerie » est demandée (Niche 570 prévue → X réalisé), rattachée au chantier réalisé X
  const gapsB = detectMinageGapsForDoc(regB);
  assert.equal(gapsB.filter(g => g.kind === 'changement_galerie').length, 1, 'explication du changement demandée');
  assert.equal(gapsB.find(g => g.kind === 'changement_galerie')?.chantierId, 'X');
  const gB = evaluateMinageRow(DFP(), R('X', { volee_ratee: true, realMeterage: 0 }));
  assert.equal(gB?.plannedMeters, one, 'Explications : V.R au mètre sur un DF prévu → prévu théorique');
}

// 10) Audit Gemini de f477f6f + décisions de Yahya (17/12 soir)
{
  const one12 = plannedMeterageOf({ barType: '1.2m', plannedRounds: 1 }, null);
  // Décision de Yahya (17/12 soir) : ligne ajoutée au registre (saisie libre) → prévu = 1 volée × barre UTILISÉE
  const LP = { chantierId: '', barType: '1.8m', plannedRounds: 1, meterage: 0, advanceType: '' };
  const libre = { plan: LP, reel: R('X') };
  assert.equal(plannedMetersOfRegisterRow(libre, null), one, 'saisie libre 1,8 m → 1 volée × 1,8 m');
  assert.equal(plannedMetersOfRegisterRow({ plan: LP, reel: R('X', { advanceType: 'Cheminée', barType: '1.2m' }) }, null), one12, 'cheminée 1,2 m');
  assert.equal(plannedMetersOfRegisterRow({ plan: LP, reel: R('X', { advanceType: 'Creusement divers', realMeterage: 0 }) }, null), 0, 'DF libre : au devis');
  assert.equal(plannedMetersOfRegisterRow({ plan: LP, reel: { chantierId: '', realRounds: 0 } }, null), 0, 'ligne libre vide');
  const tbL = typeBreakdown([reg('2026-11-15', 'scelle', [libre])]);
  assert.equal(tbL.total.plannedMeters, one);
  assert.equal(tbL.total.plannedRounds, 1);
  assert.equal(totalsOfMinage([libre] as any, null).planMeterage, one, 'Rapport consolidé');
  assert.equal(computeChantierPlanVsReal([{ id: 'X', name: 'X' }], [reg('2026-11-15', 'scelle', [libre, { plan: P('Y'), reel: R('Y') }])], [], null, '2026-12-01').X?.planned, one, 'Chantiers : X a son prévu');
  // Question 2 de Yahya : prévu 1,8 m, foré avec la barre 1,2 m → prévu recalculé avec la barre UTILISÉE
  assert.equal(plannedMetersOfRegisterRow({ plan: P('A', { meterage: one }), reel: R('A', { barType: '1.2m' }) }, null), one12, 'Q2 : barre utilisée');
  assert.equal(plannedMetersOfRegisterRow({ plan: P('A', { meterage: one }), reel: R('A') }, null), one, 'même barre : prévu du plan');
  // Constat 4 : les Explications lisent le même prévu (plan à 0 m écrit, 1 volée 1,8 m → recalculé)
  assert.equal(evaluateMinageRow(P('A', { meterage: 0 }), R('A', { volee_ratee: true, realMeterage: 0 }))?.plannedMeters, one, 'C4');
  assert.equal(evaluateMinageRow(P('A', { meterage: one }), R('A', { barType: '1.2m', volee_ratee: true, realMeterage: 0 }))?.plannedMeters, one12, 'C4 + Q2');
  // Question 1 de Yahya (constat 5) : option B → 1 volée prévue aussi dans les tableaux, même si la case portait 0
  const regB0 = reg('2026-11-16', 'scelle', [{ plan: P('N570', { advanceType: 'Creusement divers', plannedRounds: 0 }), reel: R('X') }]);
  assert.equal(typeBreakdown([regB0]).types.find((t: any) => t.type === 'Avancement')?.plannedRounds, 1, 'Q1 : tableau par type');
  const aB = computeSectorAggregates([{ prodDate: '2026-11-16', planDate: '2026-11-15', prodDoc: regB0, planDoc: null } as any], [{ id: 'X', name: 'X', sector: 'Imiter 2' }, { id: 'N570', name: 'N570', sector: 'Imiter 2' }], null);
  assert.equal((aB.sectors.find((x: any) => x.name === 'Imiter 2') as any).activity['Avancement|1.8m']?.planRounds, 1, 'Q1 : secteurs');
  // Constat 2 : un jour scellé SANS fiche de planning compte aussi dans Chantiers
  const noSheet = reg('2026-11-17', 'scelle', [{ plan: P('B'), reel: R('B') }]);
  assert.equal(computeChantierPlanVsReal([{ id: 'B', name: 'B' }], [noSheet], [], null, '2026-12-01').B?.planned, one, 'C2 : Chantiers');
  assert.equal(collectActivity([noSheet], [], [{ id: 'B', name: 'B', sector: 'Imiter 1' }], { advances: null, today: '2026-12-01' }).plan.length, 1, 'C2 : activité');
}

// 11) Décision de Yahya (17/12 soir) : registre créé À LA MAIN (aucune ligne venue du planning) → chaque réalisé a son prévu,
//     sur TOUTES les pages (synthèse, secteurs, Chantiers, RH…), pas seulement au Registre
{
  const LP2 = { chantierId: '', barType: '1.8m', plannedRounds: 1, meterage: 0, advanceType: '' };
  const main = reg('2026-11-19', 'scelle', [{ plan: LP2, reel: R('M') }, { plan: LP2, reel: R('K', { advanceType: 'Cheminée', barType: '1.2m' }) }]);
  assert.deepEqual(plannedLinesOfPoste(main, null, 'poste2').map(l => l.chantierId), ['M', 'K'], 'sans fiche');
  assert.deepEqual(plannedLinesOfPoste(main, { postes: { poste2: { minage: [] } } }, 'poste2').map(l => l.chantierId), ['M', 'K'], 'fiche vide');
  const one12b = plannedMeterageOf({ barType: '1.2m', plannedRounds: 1 }, null);
  assert.equal(summarizeDay({ prodDate: '2026-11-19', planDate: '2026-11-18', prodDoc: main, planDoc: null } as any, {}).totalMeteragePlanned, one + one12b, 'synthèse');
  assert.equal(computeChantierPlanVsReal([{ id: 'M', name: 'M' }, { id: 'K', name: 'K' }], [main], [], null, '2026-12-01').K?.planned, one12b, 'Chantiers');
  assert.equal(typeBreakdown([main]).total.plannedMeters, one + one12b, 'tableau par type = synthèse');
  // Creusement divers à la main : 0 m mais 1 volée prévue (comme un creusement divers planifié)
  const dfm = { plan: LP2, reel: R('N', { advanceType: 'Creusement divers', realMeterage: 0 }) };
  assert.equal(plannedMetersOfRegisterRow(dfm, null), 0);
  assert.equal(typeBreakdown([reg('2026-11-20', 'scelle', [dfm])]).total.plannedRounds, 1);
}

// 12) Gemini (audit 892a5a1) : ligne PLANIFIÉE à 0 volée et 0 m écrits mais réalisée → 1 volée × barre (règle n°3, jamais un réalisé sans prévu)
{
  const z = { plan: P('A', { plannedRounds: 0, meterage: 0 }), reel: R('A') };
  assert.equal(plannedMetersOfRegisterRow(z, null), one, '0 volée planifiée mais réalisée → 1 volée × barre');
  assert.equal(typeBreakdown([reg('2026-11-21', 'scelle', [z])]).total.plannedRounds, 1);
  assert.equal(plannedMetersOfRegisterRow({ plan: P('A', { plannedRounds: 0, meterage: 0 }), reel: { chantierId: '', realRounds: 0 } }, null), 0, 'vidée : 0');
}

console.log('planned-reassignment OK');

