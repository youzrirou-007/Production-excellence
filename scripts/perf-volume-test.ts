/**
 * Test de volume : fabrique 20 ans de registres et de plannings fictifs et chronomètre les calculs de base des pages.
 * Lancer :  npx tsx scripts/perf-volume-test.ts
 * Seuils volontairement larges (un navigateur est plus lent que Node) : si un calcul dépasse son seuil, le script échoue.
 */
import { buildAlignedDays } from '../src/lib/alignedDays';
import { isSealedRegister } from '../src/lib/registerStatus';

const YEARS = 20;
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ chantierId: `c${i}`, realRounds: 3, realMeterage: 5.4, minerMatricule: `M${i}` }));
const day = (d: Date) => d.toISOString().substring(0, 10);

const production: any[] = [];
const plannings: any[] = [];
const start = new Date(Date.UTC(2026 - YEARS, 0, 1));
for (let i = 0; i < YEARS * 365; i++) {
  const d = new Date(start.getTime() + i * 86_400_000);
  const id = day(d);
  const prev = day(new Date(d.getTime() - 86_400_000));
  production.push({ id, date: id, status: 'scelle', postes: { poste1: { minage: rows(8), deblayage: rows(6) }, poste2: { minage: rows(8) }, poste3: { minage: rows(6) } } });
  plannings.push({ id: prev, date: prev, postes: { poste1: { minage: rows(8) } } });
}

const results: { name: string; ms: number; max: number }[] = [];
function time(name: string, max: number, fn: () => void) {
  const t0 = performance.now();
  fn();
  results.push({ name, ms: performance.now() - t0, max });
}

time(`Filtrer les registres scellés (${production.length} docs)`, 150, () => production.filter(isSealedRegister));
time('Jours alignés, un mois, sur 20 ans de données', 150, () =>
  buildAlignedDays({ reportType: 'month', filterMonth: '2026-06', closures: {}, productionDocs: production, planningSheets: plannings, todayStr: '2026-11-14' })
);
time('Jours alignés, 12 mois, sur 20 ans de données', 600, () => {
  for (let m = 1; m <= 12; m++) {
    buildAlignedDays({ reportType: 'month', filterMonth: `2026-${String(m).padStart(2, '0')}`, closures: {}, productionDocs: production, planningSheets: plannings, todayStr: '2026-11-14' });
  }
});

let failed = false;
for (const r of results) {
  const ok = r.ms <= r.max;
  if (!ok) failed = true;
  console.log(`${ok ? 'OK  ' : 'LENT'}  ${r.ms.toFixed(1).padStart(8)} ms (seuil ${r.max} ms)  ${r.name}`);
}
if (failed) { console.error('Un calcul dépasse son seuil : vérifier les changements récents.'); process.exit(1); }
