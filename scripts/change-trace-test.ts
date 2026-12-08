// Test du traçage avant / après (npx tsx scripts/change-trace-test.ts)
import assert from 'node:assert/strict';
import { diffPostes, cleanForStore, formatTraceValue, summarizeChanges, fieldLabel } from '../src/lib/changeTrace';

const volee = (rowId: string, smiLine: number, meters: number | null, anfo = 25) => ({
  rowId,
  plan: { chantierId: 'smi-1163-df', minerName: 'AFROU ALI', meterage: 2.3, anfo, smiLine },
  reel: { chantierId: 'smi-1163-df', minerName: 'AFROU ALI', realMeterage: meters, anfo, smiLine, volee_ratee: false },
});
const base = () => ({
  poste3: {
    status: 'scelle', chiefName: 'HAMZA IDIR',
    minage: [volee('smi-1457-m', 1457, 0), volee('smi-1458-m', 1458, 0)],
    boulonnage: [], deblayage: [], extraction: [], maintenance: [],
  },
});

// 1. Rien changé (le statut et les horodatages ne comptent pas)
{
  const a = base(); const b = base(); (b.poste3 as any).status = 'brouillon';
  assert.deepEqual(diffPostes(a, b), []);
}

// 2. Suppression du doublon 1458
{
  const a = base(); const b = base(); b.poste3.minage = [b.poste3.minage[0]];
  const ch = diffPostes(a, b);
  assert.equal(ch.length, 1);
  assert.equal(ch[0].kind, 'removed');
  assert.equal(ch[0].poste, 'poste3');
  assert.equal(ch[0].family, 'minage');
  assert.equal(ch[0].smiLine, 1458);
  assert.equal(ch[0].chantierId, 'smi-1163-df');
  assert.equal(ch[0].who, 'AFROU ALI');
  assert.ok(ch[0].summary.some(f => f.label === 'ANFO (kg)' && f.value === 25));
}

// 3. Rendement saisi : vide → 1,6 m, sur la bonne ligne
{
  const a = base(); const b = base(); (b.poste3.minage[0].reel as any).realMeterage = 1.6;
  const ch = diffPostes(a, b);
  assert.equal(ch.length, 1);
  assert.equal(ch[0].kind, 'modified');
  assert.equal(ch[0].smiLine, 1457);
  assert.deepEqual(ch[0].fields, [{ field: 'reel.realMeterage', label: 'Métrage réalisé', before: 0, after: 1.6 }]);
}

// 4. Ajout d'une ligne + champ prévu modifié + encadrement du poste
{
  const a = base(); const b = base();
  b.poste3.minage.push(volee('r-new', 0, 1.2) as any);
  (b.poste3.minage[1].plan as any).anfo = 37.5;
  (b.poste3 as any).chiefName = 'BEN AMAR MOHAMED';
  const ch = diffPostes(a, b);
  const kinds = ch.map(c => c.kind).sort();
  assert.deepEqual(kinds, ['added', 'modified', 'modified']);
  const enc = ch.find(c => c.family === 'encadrement')!;
  assert.deepEqual(enc.fields, [{ field: 'chiefName', label: 'Chef de poste', before: 'HAMZA IDIR', after: 'BEN AMAR MOHAMED' }]);
  const plan = ch.find(c => c.kind === 'modified' && c.family === 'minage')!;
  assert.deepEqual(plan.fields, [{ field: 'plan.anfo', label: 'Prévu : ANFO (kg)', before: 25, after: 37.5 }]);
}

// 5. Lignes sans rowId (fiche de planification) : appariées par chantier + personne + type, puis rang
{
  const p = (minerName: string, anfo: number) => ({ chantierId: 'c1', minerName, minerMatricule: minerName, anfo });
  const a = { poste1: { minage: [p('A', 25), p('B', 25)] } };
  const b = { poste1: { minage: [p('B', 25), p('A', 37.5)] } };   // ordre inversé : seul A change
  const ch = diffPostes(a, b);
  assert.equal(ch.length, 1);
  assert.equal(ch[0].who, 'A');
  assert.deepEqual(ch[0].fields, [{ field: 'anfo', label: 'ANFO (kg)', before: 25, after: 37.5 }]);
}

// 6. Booléens, vides et poste absent d'un côté
{
  const a = { poste1: { boulonnage: [{ rowId: 'b1', reel: { done: false, realBolts: null, type: 'Boulonnage' } }] } };
  const b = { poste1: { boulonnage: [{ rowId: 'b1', reel: { done: true, realBolts: 15, type: 'Boulonnage' } }] }, poste2: { minage: [] } };
  const ch = diffPostes(a, b);
  assert.equal(ch.length, 1);
  assert.deepEqual(ch[0].fields.map(f => f.label), ['Boulons posés', 'Fait']);
  assert.equal(formatTraceValue(null), 'vide');
  assert.equal(formatTraceValue(''), 'vide');
  assert.equal(formatTraceValue(true), 'Oui');
  assert.equal(formatTraceValue(1.6), '1,6');
  assert.equal(formatTraceValue('2.4m'), '2,4 m');
}

// 7. Copie stockable : aucun undefined, objets imbriqués gardés
{
  const c = cleanForStore({ a: undefined, b: [1, undefined, { c: undefined, d: 2 }], e: { f: null } });
  assert.deepEqual(c, { b: [1, null, { d: 2 }], e: { f: null } });
}

// 8. Résumé et libellés
{
  const a = base(); const b = base(); b.poste3.minage = [b.poste3.minage[0]]; (b.poste3.minage[0].reel as any).realMeterage = 1.6;
  assert.equal(summarizeChanges(diffPostes(a, b)), '1 ligne modifiée, 1 ligne supprimée');
  assert.equal(summarizeChanges([]), 'aucune différence');
  assert.equal(fieldLabel('reel.inconnu'), 'inconnu');
}

// 9. Normalisations de la page au scellement : vide ↔ 0, secteur déduit du chantier, ligne d'extraction vide → rien
{
  const a = { poste1: { boulonnage: [{ rowId: 'b1', plan: { chantierId: 'c', anfo: null }, reel: { chantierId: 'c', realBolts: 18 } }] } };
  const b = { poste1: {
    boulonnage: [{ rowId: 'b1', plan: { chantierId: 'c', anfo: 0, tovex: 0, sector: 'Imiter Est' }, reel: { chantierId: 'c', realBolts: 18, sector: 'Imiter Est' } }],
    extraction: [{ rowId: 'extraction_single_fixed', reel: { wagonsActual: 0, wagonsTarget: 0 } }],
  } };
  assert.deepEqual(diffPostes(a, b), []);
  // mais un vrai changement de secteur (déjà renseigné) reste tracé, et 0 → 5 aussi
  const c = JSON.parse(JSON.stringify(b)); c.poste1.boulonnage[0].reel.sector = 'Imiter 1'; c.poste1.boulonnage[0].plan.anfo = 5;
  assert.deepEqual(diffPostes(b, c).flatMap(x => x.fields.map(f => f.field)).sort(), ['plan.anfo', 'reel.sector']);
}

// 10. Résumé d'une ligne supprimée : seulement les valeurs qui pèsent (pas de 0 ni de « Non »)
{
  const a = base(); const b = base(); b.poste3.minage = [b.poste3.minage[0]];
  const s = diffPostes(a, b)[0].summary.map(x => x.label);
  assert.ok(!s.includes('Métrage réalisé') && !s.includes('Volée ratée') && s.includes('ANFO (kg)'));
}

console.log('change-trace OK');
