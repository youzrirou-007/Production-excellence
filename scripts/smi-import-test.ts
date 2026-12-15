/**
 * Test de BOUT EN BOUT de la reprise SMI (hors ligne, aucune base touchée) :
 *   npx tsx scripts/smi-import-test.ts
 *
 * 1. lit les 4 classeurs de `docs/superpowers/reprise/` (comme la page d'import) ;
 * 2. construit les documents Firestore (registres, fiches, chantiers, personnel, explications) ;
 * 3. passe les registres construits dans les VRAIES fonctions de calcul de la plateforme et vérifie que chaque total
 *    est identique au fichier SMI : par mois, par secteur, par chantier et sur les 5 mois.
 */
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { parseSmi, totalsOfRows, SMI_MONTHS, SMI_SECTORS, TOTAL_KEYS, type SmiFileTotals } from '../src/lib/smiImport/parseSmi';
import { buildSmiDocs, expectedGapCounts } from '../src/lib/smiImport/buildDocs';
import { checkPlatformTotals } from '../src/lib/smiImport/platformCheck';
import { setYieldThresholds } from '../src/lib/yieldClassification';
import { detectPresenceGapsForDoc } from '../src/lib/planPresence';
import { allowedBars } from '../src/lib/operationTypes';
import { aggregateBoulonnage, type BoulonnageLine } from '../src/lib/boulonnageReport';
import { sondageMonthTable } from '../src/lib/annexReport';
import { annexRowsMissingDone, finalizeAnnexRowAtSeal, sondageRowsWithoutSondage } from '../src/lib/annexRegisterRow';

const DIR = 'docs/superpowers/reprise/';
const FILES = {
  data: 'DATA_SMI_juillet-novembre_2026_equilibree.xlsx',
  chantiers: 'Chantiers_SMI_par_secteur.xlsx',
  effectif: 'Effectif_SMI_38_personnes.xlsx',
  ratees: 'Volees_ratees_SMI_juillet-novembre_2026.xlsx',
};
for (const f of Object.values(FILES)) {
  if (!existsSync(DIR + f)) { console.error(`Fichier absent : ${DIR + f}`); process.exit(1); }
}
const ab = (f: string) => { const b = readFileSync(DIR + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

const eqTotals = (a: SmiFileTotals, b: SmiFileTotals, label: string) => {
  for (const p of [...SMI_MONTHS, 'period'] as const) {
    for (const k of TOTAL_KEYS) {
      assert.ok(Math.abs(a.byMonth[p][k] - b.byMonth[p][k]) < 1e-9, `${label} ${p} ${k} : ${a.byMonth[p][k]} ≠ ${b.byMonth[p][k]}`);
      for (const s of SMI_SECTORS) assert.ok(Math.abs(a.bySector[s][p][k] - b.bySector[s][p][k]) < 1e-9, `${label} ${s} ${p} ${k}`);
    }
  }
};

const MINAGE_TYPES: string[] = ['Avancement', 'Cheminée', 'Creusement divers'];

(async () => {
  // Seuils « Faible » de Yahya (l'import exige ces réglages dans Administration)
  setYieldThresholds({ '1.8m': { faible: 1.3 }, '2.4m': { faible: 1.9 } });

  const parsed = await parseSmi({ data: ab(FILES.data), chantiers: ab(FILES.chantiers), effectif: ab(FILES.effectif), ratees: ab(FILES.ratees) });
  assert.equal(parsed.rows.length, 1785);
  assert.equal(parsed.people.length, 38);
  assert.equal(parsed.chantiers.length, 72);
  assert.equal(parsed.rateesFileCount, 324);
  eqTotals(totalsOfRows(parsed.rows), parsed.fileTotals, 'lignes vs feuilles de contrôle');

  // Chaque ligne réalisée de minage : « Volée = Oui » ⇔ ANFO ou Tovex (règle isVolee de la plateforme)
  parsed.rows.filter(r => r.famille === 'Minage' && r.statut === 'Réalisé')
    .forEach(r => assert.equal(r.volee, r.anfo > 0 || r.tovex > 0, `ligne ${r.line} : drapeau Volée incohérent`));

  const built = buildSmiDocs(parsed, { email: 'test@hydromines', name: 'Test import' }, '2026-12-04T10:00:00.000Z');
  assert.deepEqual(built.problems, []);
  assert.equal(built.personnel.length, 38);
  assert.equal(built.chantiers.length, 72);
  assert.equal(built.registers.length, 151);
  assert.equal(built.plannings.length, 151);
  const tr = built.chantiers.find(c => c.data.name === 'Traçage -440')!;
  assert.equal(tr.data.sondages.length, 8);
  tr.data.sondages.forEach((x: any) => assert.equal(x.target, null, 'sondage sans cible (décision de Yahya)'));

  // Explications : 305 ratées de minage + 277 rendements faibles + 10 travaux annexes ; 9 ratées non expliquées (septembre)
  const exp = expectedGapCounts(parsed);
  // 279 explications de rendement dans le classeur, dont 2 sur le creusement divers 1123 DF : jamais « rendement faible »
  // (porte du métrage, payé au devis), donc pas reprises.
  assert.deepEqual(exp, { ratees: 314, annex: 10, lowYield: 277, unexplained: 9 });
  const byKind = (k: string) => built.explanations.filter(e => e.data.gapType === k).length;
  assert.equal(byKind('volee_ratee'), 305);
  assert.equal(byKind('rendement_faible'), 277);
  assert.equal(byKind('annexe_non_faite') + byKind('sondage_rate'), 10);
  assert.equal(byKind('sondage_rate'), 2);
  assert.deepEqual(built.backlog, { '2026-09': 9 });
  assert.equal(new Set(built.explanations.map(e => e.id)).size, built.explanations.length);

  // Fiches de planification : chaque ligne de minage porte type, section et barre permis par son type,
  // et garde les explosifs du fichier (jamais recalculés à l'ouverture de la Planification)
  let planMinage = 0, noSection = 0;
  built.plannings.forEach(pl => Object.values<any>(pl.data.postes).forEach(po => (po.minage || []).forEach((row: any) => {
    planMinage++;
    assert.equal(row.explosivesManualOverride, true, `plan ${pl.id} : explosifs recalculables`);
    assert.ok(MINAGE_TYPES.includes(row.advanceType), `plan ${pl.id} : type ${row.advanceType}`);
    // Section vide seulement là où le fichier SMI n'en donne pas (cheminées 1337 et 1183) : jamais inventée
    if (row.gallerySize === null) noSection++;
    else assert.ok([4, 9, 12].includes(row.gallerySize), `plan ${pl.id} : section ${row.gallerySize}`);
    assert.ok(allowedBars(row.advanceType).includes(row.barType), `plan ${pl.id} : barre ${row.barType} pour ${row.advanceType}`);
  })));
  assert.equal(planMinage, parsed.rows.filter(r => MINAGE_TYPES.includes(r.operation as any)).length);
  assert.equal(noSection, parsed.rows.filter(r => MINAGE_TYPES.includes(r.operation as any) && r.section === null).length);
  assert.equal(noSection, 8);

  // Registre : re-sceller une ligne de travaux annexes importée ne change rien (FAIT ⇔ au moins un boulon ;
  // les autres types ont déjà leur choix Fait / Non fait ; aucun sondage sans sondage choisi)
  built.registers.forEach(reg => Object.values<any>(reg.data.postes).forEach(po => {
    const rows = po.boulonnage || [];
    rows.forEach((row: any) => assert.deepEqual(finalizeAnnexRowAtSeal(row).reel, row.reel, `annexe ${reg.id} ligne SMI ${row.reel.smiLine}`));
    assert.deepEqual(annexRowsMissingDone(rows), [], `annexe sans Fait / Non fait ${reg.id}`);
    assert.deepEqual(sondageRowsWithoutSondage(rows), [], `sondage non choisi ${reg.id}`);
  }));

  // Page Travaux annexes : le rapport Excel du boulonnage (boulons + grillage au dixième) = totaux du fichier, par mois
  for (const m of SMI_MONTHS) {
    const lines: BoulonnageLine[] = [];
    built.registers.filter(r => r.id.slice(0, 7) === m).forEach(reg => (['poste1', 'poste2', 'poste3'] as const).forEach((pk, i) =>
      (reg.data.postes[pk]?.boulonnage || []).forEach((row: any) => {
        if (!['Boulonnage', 'Soutènement'].includes(row.reel.type)) return;
        lines.push({ date: reg.id, poste: (['Poste 1', 'Poste 2', 'Poste 3'] as const)[i], chantierId: row.reel.chantierId, bolts: row.reel.realBolts, grillage: row.reel.grillageQuantity });
      })));
    const rep = aggregateBoulonnage(lines, {});
    assert.equal(rep.totals.bolts, parsed.fileTotals.byMonth[m].boulons, `boulons ${m}`);
    assert.ok(Math.abs(rep.totals.grillage - parsed.fileTotals.byMonth[m].grillage) < 1e-9, `grillage ${m} : ${rep.totals.grillage} ≠ ${parsed.fileTotals.byMonth[m].grillage}`);
  }

  // Espace DT, tableau « Sondages T28 » : réalisé = fichier par mois, rien de planifié, 8 sondages, 115,3 m
  let sondTotal = 0;
  const sondIds = new Set<string>();
  for (const m of SMI_MONTHS) {
    const rows = sondageMonthTable(built.registers.filter(r => r.id.slice(0, 7) === m).map(r => r.data), id => built.chantiers.find(c => c.id === id)?.data.name || '');
    const fileM = parsed.rows.filter(r => r.month === m && r.operation === 'Sondage T28' && r.statut !== 'Raté').reduce((t, r) => t + r.rendement, 0);
    const real = rows.reduce((t, r) => t + r.real, 0);
    assert.ok(Math.abs(real - fileM) < 1e-9, `sondages ${m} : ${real} ≠ ${fileM}`);
    rows.forEach(r => { assert.equal(r.planned, 0, `sondage ${r.sondageName} ${m} : aucun métrage planifié`); assert.ok(r.sondageId, 'sondage sans identifiant'); sondIds.add(r.sondageId); });
    sondTotal += real;
  }
  assert.ok(Math.abs(sondTotal - 115.3) < 1e-9, `sondages : ${sondTotal}`);
  assert.equal(sondIds.size, 8);

  // Aucune absence « planifié non réalisé » (planifié = réalisé)
  built.registers.forEach(r => assert.equal(detectPresenceGapsForDoc({ ...r.data, id: r.id }).length, 0, `présence ${r.id}`));

  // Documents acceptés par Firestore : ni NaN, ni Infinity, ni tableau dans un tableau, moins de 1 Mo ;
  // relus après un aller-retour (les champs undefined disparaissent, comme avec ignoreUndefinedProperties)
  const firestoreSafe = (v: any, path: string, inArray = false): void => {
    if (typeof v === 'number') assert.ok(Number.isFinite(v), `${path} : nombre invalide ${v}`);
    else if (Array.isArray(v)) { assert.ok(!inArray, `${path} : tableau dans un tableau`); v.forEach((x, i) => firestoreSafe(x, `${path}[${i}]`, true)); }
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { assert.ok(k.length > 0 && !k.startsWith('__'), `${path} : clé ${k}`); firestoreSafe(x, `${path}.${k}`); });
  };
  const allDocs = [...built.personnel, ...built.chantiers, ...built.registers, ...built.plannings, ...built.explanations];
  allDocs.forEach(d => { firestoreSafe(d.data, d.id); assert.ok(Buffer.byteLength(JSON.stringify(d.data)) < 900_000, `${d.id} : document trop gros`); });
  const roundTrip = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
  const rt = checkPlatformTotals(parsed, { registers: roundTrip(built.registers), plannings: roundTrip(built.plannings), chantiers: roundTrip(built.chantiers) });
  assert.equal(rt.lines.filter(l => !l.ok).length, 0, 'contrôle après aller-retour');

  // Totaux recalculés par les fonctions de la plateforme sur les registres construits
  const report = checkPlatformTotals(parsed, built);
  report.lines.forEach(l => { if (!l.ok) console.log('ÉCART', l.label, l.expected, l.actual); });
  assert.equal(report.lines.filter(l => !l.ok).length, 0);
  console.log(`smi-import OK (${report.lines.length} contrôles, 0 écart)`);
})().catch(e => { console.error(e); process.exit(1); });
