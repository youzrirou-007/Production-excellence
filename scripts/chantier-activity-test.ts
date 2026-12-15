/**
 * Page Chantiers : lecture par type d'activité (minage par type + sondage T28).
 * Données d'essai = import SMI juillet → novembre 2026 ; les totaux doivent tomber sur le fichier.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collectActivity, totalsByKind, dailyByKind, matchesFilter, ACTIVITY_FILTERS } from '../src/lib/chantierActivity';
import { parseSmi } from '../src/lib/smiImport/parseSmi';
import { buildSmiDocs } from '../src/lib/smiImport/buildDocs';
import { planDfMeterTransfer, docsAfterTransfer } from '../src/lib/smiImport/dfMeterTransfer';

// Les données d'essai sont reconstruites ici depuis les classeurs de reprise du dépôt
// (avant : un fichier du banc d'essai hors dépôt, /tmp/harness/seed.json).
const DIR = 'docs/superpowers/reprise/';
const ab = (f: string) => { const b = readFileSync(DIR + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

(async () => {
const parsed = await parseSmi({
  data: ab('DATA_SMI_juillet-novembre_2026_equilibree.xlsx'), chantiers: ab('Chantiers_SMI_par_secteur.xlsx'),
  effectif: ab('Effectif_SMI_38_personnes.xlsx'), ratees: ab('Volees_ratees_SMI_juillet-novembre_2026.xlsx'),
});
const built = buildSmiDocs(parsed, { email: 'test@hydromines', name: 'Test' }, '2026-12-04T10:00:00.000Z');
const asDocs = (list: any[]) => list.map((d: any) => ({ id: d.id, ...d.data }));
const prod = asDocs(built.registers);
const sheets = asDocs(built.plannings);
const chantiers = asDocs(built.chantiers) as any[];

// Porte du métrage (creusements divers) : les 14 m saisis sur des creusements divers sont d'abord reportés sur l'avancement
// (outil Superadmin), comme sur la vraie base ; les totaux doivent rester ceux du fichier SMI.
const lines = collectActivity(docsAfterTransfer(prod, planDfMeterTransfer(prod, chantiers, null)), sheets, chantiers, { advances: null, today: '2026-12-04' });
const inMonth = (m: string) => (d: string) => d.startsWith(m);
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 0.011, `${what} : ${a} au lieu de ${b}`);

const FILE: Record<string, number> = { '2026-07': 284.5, '2026-08': 397.5, '2026-09': 344.4, '2026-10': 299.02, '2026-11': 240.6 };
for (const [m, total] of Object.entries(FILE)) {
  const t = totalsByKind(lines, inMonth(m));
  near(t.total.meters, total, `total ${m}`);
  near(t.rows.reduce((s, r) => s + r.meters, 0), t.total.meters, `somme des lignes ${m}`);
  assert.ok(t.rows.filter(r => r.kind === 'Sondage T28').every(r => r.planMeters === 0 && r.planRounds === 0), `sondage sans prévu ${m}`);
}

// Septembre, par type (contrôles du fichier SMI)
const sept = totalsByKind(lines, inMonth('2026-09'));
const byKind = (k: string) => sept.rows.filter(r => r.kind === k).reduce((a, r) => ({ m: a.m + r.meters, p: a.p + r.planMeters }), { m: 0, p: 0 });
// 275,4 m d'avancement + les 12 m reportés du 1123 DF (même secteur, même mois)
near(byKind('Avancement').m, 287.4, 'avancement réalisé'); near(byKind('Avancement').p, 468.1, 'avancement prévu');
near(byKind('Cheminée').m, 9, 'cheminée réalisé'); near(byKind('Cheminée').p, 9.9, 'cheminée prévu');
// Creusement divers : payé au devis, jamais lu en mètres (ni réalisé ni prévu)
assert.equal(sept.rows.filter(r => r.kind === 'Creusement divers').length, 0, 'aucune ligne de creusement divers');
near(byKind('Sondage T28').m, 48, 'sondage');

// Les filtres
assert.deepEqual(ACTIVITY_FILTERS, ['all', 'Avancement', 'Cheminée', 'Sondage T28']);
assert.ok(matchesFilter('Cheminée', 'all') && matchesFilter('Cheminée', 'Cheminée') && !matchesFilter('Cheminée', 'Avancement'));

// Série journalière de septembre
const days = Array.from({ length: 30 }, (_, i) => `2026-09-${String(i + 1).padStart(2, '0')}`);
const sAll = dailyByKind(lines, days, 'all');
near(sAll.reduce((s, d) => s + d.real, 0), 344.4, 'série Tout');
const sSond = dailyByKind(lines, days, 'Sondage T28');
near(sSond.reduce((s, d) => s + d.real, 0), 48, 'série sondage');
assert.equal(sSond.reduce((s, d) => s + d.planned, 0), 0, 'sondage jamais prévu');
near(dailyByKind(lines, days, 'Avancement').reduce((s, d) => s + d.planned, 0), 468.1, 'prévu avancement série');

console.log('chantier-activity OK');
})().catch(e => { console.error(e); process.exit(1); });
