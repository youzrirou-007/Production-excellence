/**
 * Explications « Changement de galerie » et « Prévu non réalisé » + relance après 48 h :
 * npx tsx scripts/galerie-explications-test.ts   (npm run lint)
 *
 * Décisions de Yahya :
 *  - une explication est demandée quand la galerie change (prévu A, réalisé B) ET quand une ligne prévue est vidée ;
 *  - causes : galerie non déblayée, panne d'engin, décision du chef, sécurité, autre (cause écrite à la main) ;
 *  - mêmes droits que les autres explications ; on peut toujours expliquer après 48 h ;
 *  - après 48 h, le secrétaire et le responsable de chantier reçoivent une notification pour justifier.
 */
import assert from 'node:assert/strict';
import { detectMinageGapsForDoc, getCausesForKind, GAP_KIND_LABELS, overdueGapsSummary, firstSealedIsoOf } from '../src/lib/nonRealisation';

const reg = (rows: any[], timestamp = '2026-11-10T20:00:00Z') => ({ id: '2026-11-10', date: '2026-11-10', status: 'scelle', timestamp, postes: { poste2: { minage: rows } } });
const moved = { plan: { chantierId: 'A', chantierName: 'Galerie A' }, reel: { chantierId: 'B', advanceType: 'Avancement', barType: '1.8m', realRounds: 1, realMeterage: 1.6, anfo: 25 } };
const emptied = { plan: { chantierId: 'D', chantierName: 'Galerie D' }, reel: { chantierId: '', realRounds: 0, anfo: 0 } };
const normal = { plan: { chantierId: 'C' }, reel: { chantierId: 'C', advanceType: 'Avancement', barType: '1.8m', realRounds: 1, realMeterage: 1.6, anfo: 25 } };
const movedVR = { plan: { chantierId: 'E' }, reel: { chantierId: 'F', advanceType: 'Avancement', barType: '1.8m', realRounds: 0, volee_ratee: true, anfo: 0 } };
const names: Record<string, string> = { A: 'Galerie A', B: 'Galerie B', C: 'Galerie C', D: 'Galerie D', E: 'Galerie E', F: 'Galerie F' };
const gaps = detectMinageGapsForDoc(reg([moved, emptied, normal, movedVR]), { chantierName: (id) => names[id] || id });

const byKind = (k: string) => gaps.filter(g => g.kind === k);
assert.equal(gaps.length, 4, 'changement A→B, prévu D non réalisé, V.R sur F, changement E→F ; rien pour la ligne normale');

const ch = byKind('changement_galerie');
assert.equal(ch.length, 2);
assert.equal(ch[0].chantierId, 'B', 'rattaché au chantier réalisé');
assert.equal(ch[0].plannedChantierId, 'A');
assert.equal(ch[0].plannedChantierName, 'Galerie A');
assert.equal(ch[0].id, '2026-11-10_poste2_A_minage__changement_galerie', 'identifiant propre, distinct de la volée de la même ligne');

const pn = byKind('prevu_non_realise');
assert.equal(pn.length, 1);
assert.equal(pn[0].chantierId, 'D', 'pas de chantier réalisé : rattaché au chantier prévu');
assert.equal(pn[0].id, '2026-11-10_poste2_D_minage');

const vr = byKind('volee_ratee');
assert.equal(vr.length, 1);
assert.equal(vr[0].chantierId, 'F');
assert.equal(vr[0].id, '2026-11-10_poste2_E_minage', 'identifiant de la V.R inchangé (explications déjà saisies)');

assert.equal(GAP_KIND_LABELS.changement_galerie, 'Changement de galerie');
assert.equal(GAP_KIND_LABELS.prevu_non_realise, 'Prévu non réalisé');
// Décision de Yahya : « Autre » en plus, et la cause est alors écrite à la main (la page l'exige déjà pour « Autre »)
const causes = ['Galerie non déblayée', "Panne d'engin", 'Décision du chef', 'Sécurité', 'Autre'];
assert.deepEqual(getCausesForKind('changement_galerie').map(c => c.label), causes);
assert.deepEqual(getCausesForKind('prevu_non_realise').map(c => c.label), causes);
assert.equal(getCausesForKind('changement_galerie').at(-1)!.id, 'autre', 'même identifiant « autre » que partout : la page exige alors la cause écrite');

// Relance après 48 h : seulement les écarts NON justifiés d'un registre scellé depuis plus de 48 h
const H = 3600 * 1000;
const sealedAt = Date.parse('2026-11-10T20:00:00Z');
const docs = [reg([moved, emptied, normal, movedVR])];
const none = overdueGapsSummary(docs, new Set(), sealedAt + 47 * H, 48 * H, []);
assert.equal(none.total, 0, 'avant 48 h : pas de relance');
const late = overdueGapsSummary(docs, new Set([ch[0].id]), sealedAt + 49 * H, 48 * H, []);
assert.equal(late.total, 3, 'après 48 h : 3 écarts non justifiés (le changement A→B est justifié)');
assert.equal(late.byKind.changement_galerie, 1);
assert.equal(late.byKind.prevu_non_realise, 1);
assert.equal(late.byKind.volee_ratee, 1);
assert.equal(overdueGapsSummary([{ ...docs[0], status: 'brouillon' }], new Set(), sealedAt + 49 * H, 48 * H, []).total, 0, 'brouillon : jamais');
// Décision de Yahya : un registre descellé puis rescellé garde le délai de son PREMIER scellement
const resealed = [{ ...docs[0], firstSealedAt: '2026-11-10T20:00:00Z', timestamp: '2026-11-12T10:00:00Z' }];
assert.equal(overdueGapsSummary(resealed, new Set(), sealedAt + 49 * H, 48 * H, []).total, 4, 'relance 49 h après le premier scellement, même rescellé hier');

// Date du premier scellement écrite au scellement (seal.tsx) : gardée à chaque rescellement
{
  const now = '2026-11-20T10:00:00.000Z';
  assert.equal(firstSealedIsoOf(true, now, '', null), now); // vrai 1er scellement : maintenant
  // Constat 3 (Gemini) : ancien registre / Pont SMI sans trace « production_seals » mais qui porte déjà sa date → on la garde
  assert.equal(firstSealedIsoOf(true, now, '2026-11-01T08:00:00.000Z', null), '2026-11-01T08:00:00.000Z');
  assert.equal(firstSealedIsoOf(false, now, '2026-11-10T08:00:00.000Z', null), '2026-11-10T08:00:00.000Z'); // rescellement : on garde
  const ts = { toDate: () => new Date('2026-11-05T07:30:00.000Z') };
  assert.equal(firstSealedIsoOf(false, now, undefined, ts), '2026-11-05T07:30:00.000Z'); // ancien registre : heure serveur du 1er scellement
  assert.equal(firstSealedIsoOf(false, now, '', null), now); // aucune trace : maintenant
}

console.log('galerie-explications OK');
