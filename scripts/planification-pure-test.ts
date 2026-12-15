/**
 * Test de caractérisation (découpage, étape 1) : fige la sortie des fonctions pures de la Planification
 * sur les vraies fiches importées (juillet → novembre 2026) et sur des cas limites.
 *   npx tsx scripts/planification-pure-test.ts            → compare à la référence
 *   npx tsx scripts/planification-pure-test.ts --update   → réécrit la référence (seulement si un changement est VOULU)
 * La référence a été produite avec le code d'origine déplacé mot pour mot : toute différence future est une régression.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parseSmi } from '../src/lib/smiImport/parseSmi';
import { buildSmiDocs } from '../src/lib/smiImport/buildDocs';
import { monthLabelFr, frDate } from '../src/features/shared/workbook/dates';
import { getBucketCapacity } from '../src/features/shared/workbook/buckets';
import { isEstSector, isSectorMatching, getSectorBadgeStyles } from '../src/features/planification/lib/sectors';
import { computeExplosives, meterageOfPlanRow, isMinageRowActive, recalculateExplosivesIfNeeded } from '../src/features/planification/lib/explosives';
import { displayLineNumbers, isFilledMaintenance, isFilledBoulonnage, isVoleeRow, buildContentSignature, ensureMinimumRows, tagRowKey } from '../src/features/planification/lib/rows';

const GOLDEN = 'scripts/fixtures/planification-pure.golden.json';
const DIR = 'docs/superpowers/reprise/';
const ab = (f: string) => { const b = readFileSync(DIR + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
// _rk est une clé d'écran aléatoire : jamais comparée.
const sha = (x: any): string => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const noRk = (x: any): any => JSON.parse(JSON.stringify(x, (k, v) => (k === '_rk' ? undefined : v)));

(async () => {
  const parsed = await parseSmi({
    data: ab('DATA_SMI_juillet-novembre_2026_equilibree.xlsx'), chantiers: ab('Chantiers_SMI_par_secteur.xlsx'),
    effectif: ab('Effectif_SMI_38_personnes.xlsx'), ratees: ab('Volees_ratees_SMI_juillet-novembre_2026.xlsx'),
  });
  const built = buildSmiDocs(parsed, { email: 'test@hydromines', name: 'Test' }, '2026-12-04T10:00:00.000Z');
  const chantiers = built.chantiers.map(d => ({ id: d.id, ...d.data })) as any[];
  const sheets = built.plannings.map(d => ({ id: d.id, ...d.data })) as any[];
  const posts = ['Poste 1', 'Poste 2', 'Poste 3'] as const;
  const out: Record<string, any> = {};

  // Cas limites
  out.dates = ['2026-12', '2026-01', '2026-13', '', 'x'].map(k => monthLabelFr(k))
    .concat(['2026-12-13', '2026-12-13T10:00', '', '13/12/2026'].map(frDate));
  out.buckets = ['', 'ST2D', 'st2d 1', 'ST2D-001', 'ST2G', 'ST2G 9', 'LHD-X', ' st2g '].map(c => [c, getBucketCapacity(c), getBucketCapacity(c, { 'LHD': 3.1, 'ST2G 9': 2.5 })]);
  out.sectors = ['Imiter 1', 'Imiter 2', 'Imiter Est', 'Bure N340', 'est', '', 'Autre'].map(a => [a, isEstSector(a), isSectorMatching(a, 'Imiter Est'), getSectorBadgeStyles(a).dot]);
  out.explosives = [
    computeExplosives('Avancement', 9 as any, 1, '1.8m' as any), computeExplosives('Avancement', 12 as any, 2, '2.4m' as any),
    computeExplosives('Cheminée', 4 as any, 3, '1.2m' as any), computeExplosives('', 9 as any, 1, '1.8m' as any),
    computeExplosives('Avancement', null, 1, '1.8m' as any), computeExplosives('Avancement', 9 as any, 0, '1.8m' as any),
  ];
  out.meterage = [['1.8m', 1], ['2.4m', 2], ['1.2m', undefined], [undefined, 3], ['1.8m', 0]].map(([b, r]) => meterageOfPlanRow(b as any, r as any));
  out.predicates = [
    {}, { chantierId: 'c' }, { chantierId: 'c', minerMatricule: ' ' }, { chantierId: 'c', assistantMatricule: 'A1' },
    { agentMatricule: 'M' }, { engineCode: 'ST2D' }, { chantierId: 'c', plannedBolts: 20, minerName: 'X' }, { remarks: 'x (Volée 2)' },
  ].map(r => [isMinageRowActive(r), isFilledMaintenance(r), isFilledBoulonnage(r), isVoleeRow(r)]);
  out.recalcEdge = noRk([
    { isBoulonnage: true, anfo: 9, meterage: 3 }, { chantierId: 'c', anfo: 7 },
    { chantierId: 'c', minerMatricule: 'M1', advanceType: 'Avancement', gallerySize: 9, plannedRounds: 2, barType: '1.8m' },
    { chantierId: 'c', minerMatricule: 'M1', advanceType: 'Avancement', gallerySize: 9, plannedRounds: 2, barType: '1.8m', explosivesManualOverride: true, anfo: 55 },
  ].map(r => recalculateExplosivesIfNeeded(r)));

  // Vraies fiches : recalcul, lignes minimales, numéros d'affichage, signature
  out.sheets = {};
  for (const sh of sheets) {
    const p = sh.postes || {};
    const per: any = {};
    for (const post of posts) {
      const k = post === 'Poste 1' ? 'poste1' : post === 'Poste 2' ? 'poste2' : 'poste3';
      const ps = p[k] || {};
      const minage = ps.minage || [], deblayage = ps.deblayage || [], boulonnage = ps.boulonnage || [];
      // Empreinte par partie : la référence reste légère et un écart dit exactement fiche, poste et fonction.
      per[post] = {
        recalc: sha(noRk(minage.map((r: any) => recalculateExplosivesIfNeeded(r)))),
        minMinage: sha(noRk(ensureMinimumRows(minage, 'minage', post, chantiers))),
        minDeblayage: sha(noRk(ensureMinimumRows(deblayage, 'deblayage', post, chantiers))),
        minBoulonnage: sha(noRk(ensureMinimumRows(boulonnage, 'boulonnage', post, chantiers))),
        lines: sha([...displayLineNumbers(ensureMinimumRows(minage, 'minage', post, chantiers)).entries()]),
        sig: sha(buildContentSignature(minage.map(tagRowKey), deblayage, boulonnage, ps.extraction || [], ps.maintenance || [], ps.chiefs || {}, ps.boutefeus || {})),
      };
    }
    out.sheets[sh.id] = per;
  }

  const json = JSON.stringify(out);
  if (process.argv.includes('--update') || !existsSync(GOLDEN)) {
    writeFileSync(GOLDEN, json);
    console.log(`référence écrite : ${sheets.length} fiches, ${(json.length / 1024).toFixed(0)} Ko`);
    return;
  }
  const ref = JSON.parse(readFileSync(GOLDEN, 'utf8'));
  for (const key of Object.keys(ref)) assert.deepEqual(out[key], ref[key], `écart sur « ${key} »`);
  assert.equal(Object.keys(out.sheets).length, Object.keys(ref.sheets).length);
  console.log(`planification-pure OK (${Object.keys(ref.sheets).length} fiches réelles + cas limites)`);
})().catch(e => { console.error(e); process.exit(1); });
