/**
 * Page Chantiers : lecture par type d'activité (minage par type + sondage T28).
 * Données d'essai = import SMI juillet → novembre 2026 ; les totaux doivent tomber sur le fichier.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collectActivity, totalsByKind, dailyByKind, matchesFilter, ACTIVITY_FILTERS } from '../src/lib/chantierActivity';

const SEED = process.env.SEED || '/tmp/harness/seed.json';
const seed: Record<string, any> = JSON.parse(readFileSync(SEED, 'utf8'));
const docs = (prefix: string) => Object.entries(seed).filter(([k]) => k.startsWith(prefix + '/')).map(([k, v]) => ({ id: k.split('/')[1], ...v }));
const prod = docs('production');
const sheets = docs('daily_planning_sheets');
const chantiers = docs('chantiers') as any[];

const lines = collectActivity(prod, sheets, chantiers, { advances: null, today: '2026-12-04' });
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
near(byKind('Avancement').m, 275.4, 'avancement réalisé'); near(byKind('Avancement').p, 468.1, 'avancement prévu');
near(byKind('Cheminée').m, 9, 'cheminée réalisé'); near(byKind('Cheminée').p, 9.9, 'cheminée prévu');
near(byKind('Creusement divers').m, 12, 'creusement réalisé'); near(byKind('Creusement divers').p, 67.7, 'creusement prévu');
near(byKind('Sondage T28').m, 48, 'sondage');

// Les filtres
assert.deepEqual(ACTIVITY_FILTERS, ['all', 'Avancement', 'Cheminée', 'Creusement divers', 'Sondage T28']);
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
