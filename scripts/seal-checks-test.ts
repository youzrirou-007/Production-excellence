import assert from 'node:assert/strict';
import { deblayageRowsWithoutChantier, annexRowsWithoutChantier, rendementAbovePlanned, manualRowsWhilePlanExists, isFreeEntryDraft } from '../src/lib/sealChecks';
import { advanceOf } from '../src/lib/operationTypes';
import { annexFieldsOf, annexFieldsReset, setPlannedBoltsDefault, whole } from '../src/lib/annexPlanRow';

// Décision de Yahya (18/12) : une ligne de DÉBLAYAGE remplie sans chantier bloque le scellement (avec sa place)
const emptyD = { reel: { chantierId: '', driverMatricule: '', engineId: '', godets: 0, volumeEstimated: 0, gasoil: 0, startTime: '07:00', endTime: '14:00' } };
assert.deepEqual(deblayageRowsWithoutChantier([emptyD]), [], 'ligne vide : rien');
assert.deepEqual(deblayageRowsWithoutChantier([emptyD, { reel: { ...emptyD.reel, godets: 12 } }]), [1], 'godets sans chantier');
assert.deepEqual(deblayageRowsWithoutChantier([{ reel: { ...emptyD.reel, driverMatricule: 'M1' } }]), [0], 'conducteur sans chantier');
assert.deepEqual(deblayageRowsWithoutChantier([{ reel: { ...emptyD.reel, engineId: 'ST2D 1' } }]), [0], 'engin sans chantier');
assert.deepEqual(deblayageRowsWithoutChantier([{ reel: { ...emptyD.reel, godets: 12, chantierId: 'A' } }]), [], 'avec chantier : OK');

// … et une ligne de TRAVAUX ANNEXES remplie sans chantier aussi
const emptyA = { reel: { chantierId: '', type: 'Boulonnage', minerMatricule: '', assistantMatricule: '', plannedBolts: 20, realBolts: 0, grillageQuantity: 0 } };
assert.deepEqual(annexRowsWithoutChantier([emptyA]), [], 'ligne vide (20 boulons prévus par défaut) : rien');
assert.deepEqual(annexRowsWithoutChantier([{ reel: { ...emptyA.reel, realBolts: 8 } }]), [0], 'boulons posés sans chantier');
assert.deepEqual(annexRowsWithoutChantier([{ reel: { ...emptyA.reel, minerMatricule: 'M1' } }]), [0], 'équipe sans chantier');
assert.deepEqual(annexRowsWithoutChantier([{ reel: { ...emptyA.reel, done: true } }]), [0], 'Fait coché sans chantier');
assert.deepEqual(annexRowsWithoutChantier([{ reel: { ...emptyA.reel, type: 'Sondage T28', realMeters: 6 } }]), [0], 'mètres de sondage sans chantier');
assert.deepEqual(annexRowsWithoutChantier([{ plan: { chantierId: 'A' }, reel: { ...emptyA.reel, chantierId: 'A', realBolts: 8 } }]), [], 'chantier réalisé : OK');

// Décision de Yahya (18/12) : rendement d'une volée plus grand que le PRÉVU (avancée de la barre), toutes les barres → confirmation
const R = (bar: string, m: number, extra: any = {}) => ({ reel: { chantierId: 'A', advanceType: 'Avancement', barType: bar, realRounds: 1, realMeterage: m, ...extra } });
assert.equal(rendementAbovePlanned(R('1.8m', advanceOf('1.8m'))), false, 'égal au prévu : OK');
assert.equal(rendementAbovePlanned(R('1.8m', 1.75)), true, '1,75 m sur barre 1,8 m');
assert.equal(rendementAbovePlanned(R('2.4m', 2.35)), true, 'barre 2,4 m');
assert.equal(rendementAbovePlanned(R('1.2m', 1.15, { advanceType: 'Cheminée' })), true, 'cheminée 1,2 m');
assert.equal(rendementAbovePlanned(R('0.8m', 0.75, { advanceType: 'Cheminée' })), true, 'barre 0,8 m');
assert.equal(rendementAbovePlanned(R('1.8m', 1.9, { volee_ratee: true })), false, 'volée ratée : non');
assert.equal(rendementAbovePlanned(R('2.4m', 2.35, { advanceType: 'Creusement divers' })), false, 'creusement divers : pas de prévu');

// Décision de Yahya (18/12) : planning J−1 présent → aucune ligne ajoutée à la main, aucun vieux brouillon « à la main »
assert.deepEqual(manualRowsWhilePlanExists([{ plan: { chantierId: 'A' }, reel: { chantierId: 'B' } }, { plan: { chantierId: '' }, reel: { chantierId: 'C' } }, { plan: {}, reel: { chantierId: '' } }]), [1]);
assert.equal(isFreeEntryDraft({ p1MinageRows: [{ plan: { chantierId: '' }, reel: { chantierId: 'C' } }] }), true, 'brouillon à la main');
assert.equal(isFreeEntryDraft({ p1MinageRows: [{ plan: { chantierId: 'A' }, reel: { chantierId: 'A' } }] }), false, 'brouillon venu du planning');

// Décisions de Yahya (18/12) : boulonnage = boulons seulement, grillage = Soutènement ; norme de boulons réglable
assert.deepEqual(annexFieldsOf('Boulonnage'), ['bolts']);
assert.deepEqual(annexFieldsOf('Soutènement'), ['bolts', 'grillage']);
assert.equal(whole('12.7'), 12, 'grillage en nombre entier');
assert.equal(annexFieldsReset('Boulonnage').plannedBolts, 20, 'norme par défaut');
setPlannedBoltsDefault(24);
assert.equal(annexFieldsReset('Boulonnage').plannedBolts, 24, 'norme réglée dans l\'Administration');
setPlannedBoltsDefault(undefined);
assert.equal(annexFieldsReset('Boulonnage').plannedBolts, 20, 'réglage vide : 20');

console.log('seal-checks OK');

// Décision de Yahya (18/12 matin) : une ligne PRÉVUE de déblayage ou de travaux annexes supprimée est VIDÉE (comme le minage)
import { emptiedPlannedDeblayage, emptiedPlannedAnnex } from '../src/lib/sealChecks';
import { detectAnnexGapsForDoc, getCausesForKind } from '../src/lib/nonRealisation';
{
  const dRow = { plan: { chantierId: 'D1', sectorGroup: 'Imiter 1', godets: 20 }, reel: { chantierId: 'D1', sectorGroup: 'Imiter 1', godets: 18, driverMatricule: 'M1', engineId: 'ST2D 1' } };
  const dV = emptiedPlannedDeblayage(dRow);
  assert.equal(dV.plan.chantierId, 'D1', 'le prévu reste');
  assert.equal(dV.reel.chantierId, '', 'le réalisé est vidé');
  assert.equal(dV.reel.godets, 0);
  assert.equal(dV.reel.driverMatricule, '');
  const aRow = { plan: { chantierId: 'A1', type: 'Boulonnage', plannedBolts: 20 }, reel: { chantierId: 'A1', type: 'Boulonnage', realBolts: 12, minerMatricule: 'M2', done: true } };
  const aV = emptiedPlannedAnnex(aRow);
  assert.equal(aV.reel.done, false, 'travail prévu vidé = NON FAIT');
  assert.equal(aV.reel.realBolts, 0);
  assert.equal(aV.reel.minerMatricule, '');
  assert.deepEqual(annexRowsWithoutChantier([aV]), [], 'une ligne prévue vidée ne bloque pas le scellement');
  const doc = { id: '2026-11-21', date: '2026-11-21', postes: { poste1: { deblayage: [dV], boulonnage: [aV] } } };
  const gaps = detectAnnexGapsForDoc(doc);
  assert.equal(gaps.filter(g => g.kind === 'annexe_videe' && g.annexType === 'Boulonnage').length, 1, 'boulonnage prévu vidé = prévu non réalisé');
  assert.equal(gaps.filter(g => g.kind === 'annexe_videe' && g.annexType === 'Déblayage').length, 1, 'déblayage prévu vidé = prévu non réalisé');
  // Décisions de Yahya (18/12 soir) : un T28 ou une mise à disposition prévu puis vidé ne bloque pas et demande une explication
  const t28 = { plan: { chantierId: 'T1', type: 'Sondage T28', sondageId: 's1', sondageName: 'S1' }, reel: { chantierId: 'T1', type: 'Sondage T28', sondageId: 's1', sondageName: 'S1', realMeters: 6 } };
  const t28v = emptiedPlannedAnnex(t28);
  assert.equal(t28v.reel.sondageId, null, 'sondage vidé');
  assert.deepEqual(annexRowsWithoutChantier([t28v]), [], 'T28 vidé ne bloque pas');
  const docT = { id: '2026-11-22', date: '2026-11-22', postes: { poste1: { boulonnage: [t28v] } } };
  assert.equal(detectAnnexGapsForDoc(docT).filter(g => g.kind === 'annexe_videe' && g.annexType === 'Sondage T28').length, 1, 'T28 vidé : explication demandée');
  // Causes : déblayage ≠ minage ≠ annexe (décisions de Yahya)
  assert.deepEqual(getCausesForKind('annexe_videe', null, 'Déblayage').map(c => c.id), ['panne_engin', 'absenteisme', 'changement_consignes', 'autre']);
  assert.deepEqual(getCausesForKind('annexe_videe', null, 'Sondage T28').map(c => c.id), ['parti_autre_chantier', 'absenteisme', 'changement_consignes', 'autre']);
  // Gemini (audit b97ccf4) : chantier RÉALISÉ effacé sur une ligne prévue qui garde des données → bloqué ; « Non fait » sans aucun chantier → bloqué
  assert.deepEqual(deblayageRowsWithoutChantier([{ plan: { chantierId: 'D1' }, reel: { chantierId: '', godets: 5 } }]), [0]);
  assert.deepEqual(annexRowsWithoutChantier([{ plan: { chantierId: 'A1' }, reel: { chantierId: '', realBolts: 5 } }]), [0]);
  assert.deepEqual(annexRowsWithoutChantier([{ plan: {}, reel: { chantierId: '', done: false } }]), [0], 'Non fait sans chantier');
  assert.deepEqual(annexRowsWithoutChantier([{ plan: {}, reel: { chantierId: '', anfo: 2 } }]), [0], 'explosifs de relevage sans chantier');
  // Gemini : un brouillon sans AUCUNE ligne venue du planning ne remplace jamais le planning (même vide ou partiel)
  assert.equal(isFreeEntryDraft({ p1MinageRows: [] }), true, 'brouillon vide');
  assert.equal(isFreeEntryDraft({ p1ExtractionRows: [{ reel: { wagonsActual: 10 } }] }), true, 'brouillon d\u2019extraction seule');
  assert.equal(isFreeEntryDraft({ p1MinageRows: [{ plan: { chantierId: 'A' }, reel: {} }] }), false);
}
console.log('seal-checks (lot 3) OK');

// Gemini (audit b97ccf4) : la fiche J−1 arrivée APRÈS l'ouverture du registre est vue pendant la saisie
import { isExploitablePlanSheet, planSheetArrived } from '../src/lib/sealChecks';
assert.equal(isExploitablePlanSheet({ postes: { poste2: { boulonnage: [{}] } } }), true, 'annexes seules = planning');
assert.equal(isExploitablePlanSheet({ postes: { poste1: { minage: [] } } }), false);
assert.equal(planSheetArrived([{ id: '2026-11-19', postes: { poste1: { minage: [{}] } } }], '2026-11-19'), true);
assert.equal(planSheetArrived([{ id: 'SITE_2026-11-19', postes: { poste1: { deblayage: [{}] } } }], '2026-11-19'), true);
assert.equal(planSheetArrived([{ id: '2026-11-18', postes: { poste1: { minage: [{}] } } }], '2026-11-19'), false);
console.log('seal-checks (fiche arrivée) OK');
