/**
 * Essai complet de la page « Import SMI » sur une base en mémoire qui applique les refus des règles Firestore :
 * sauvegarde → purge → import → contrôle final, puis les cas qui doivent être refusés.
 *   npx tsx scripts/import-runner-test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSmi } from '../src/lib/smiImport/parseSmi';
import { buildSmiDocs } from '../src/lib/smiImport/buildDocs';
import { setYieldThresholds } from '../src/lib/yieldClassification';
import { SERVER_TIME, checkPurge, countForBackup, readBackup, runImport, runPurge, type DbOp, type DbPort } from '../src/lib/smiImport/runner';
import { PROTECTED_COLLECTIONS } from '../src/lib/smiImport/importPlan';

const DIR = 'docs/superpowers/reprise/';
const ab = (f: string) => { const b = readFileSync(DIR + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

/** Base en mémoire : chemins « coll/id[/sous-coll/id] », données relues comme Firestore (aller-retour JSON). */
class MemoryDb implements DbPort {
  docs = new Map<string, any>();
  reads = 0;
  writes = 0;
  deletes = 0;
  seed(path: string, data: any) { this.docs.set(path, JSON.parse(JSON.stringify(data))); }
  private inColl(path: string, coll: string, group?: boolean) {
    const parts = path.split('/');
    return group ? parts.length >= 2 && parts[parts.length - 2] === coll : parts.length === 2 && parts[0] === coll;
  }
  async count(coll: string, opts?: { group?: boolean; whereEq?: [string, unknown] }) {
    return [...this.docs.entries()].filter(([p, d]) => this.inColl(p, coll, opts?.group) && (!opts?.whereEq || d?.[opts.whereEq[0]] === opts.whereEq[1])).length;
  }
  async list(coll: string, opts?: { group?: boolean; limit?: number }) {
    const out = [...this.docs.entries()].filter(([p]) => this.inColl(p, coll, opts?.group)).sort(([a], [b]) => a.localeCompare(b))
      .slice(0, opts?.limit ?? Infinity).map(([path, data]) => ({ id: path.split('/').pop()!, path, data: JSON.parse(JSON.stringify(data)) }));
    this.reads += out.length;
    return out;
  }
  async get(path: string) { this.reads++; const d = this.docs.get(path); return d === undefined ? null : JSON.parse(JSON.stringify(d)); }
  async commit(ops: DbOp[]) {
    assert.ok(ops.length > 0 && ops.length <= 500, `lot de ${ops.length} écritures`);
    // Tout ou rien : chaque opération est d'abord vérifiée comme le feraient les règles
    for (const op of ops) {
      const coll = op.path.split('/')[0];
      assert.ok(!(PROTECTED_COLLECTIONS as readonly string[]).includes(coll), `écriture dans une collection protégée : ${op.path}`);
      assert.ok(op.path !== 'settings/platform' && op.path !== 'settings/closures', `document protégé touché : ${op.path}`);
      assert.ok(coll !== 'production_history', 'production_history touchée');
      if (op.type === 'delete') {
        assert.ok(!(coll === 'attachements' && this.docs.get(op.path)?.valide === true), `attachement signé supprimé : ${op.path}`);
        assert.ok(coll !== 'production_seals', 'sceau supprimé');
      } else {
        if (op.type === 'create') assert.ok(!this.docs.has(op.path), `sceau déjà posé, refusé par la règle : ${op.path}`);
        if (coll === 'production_seals') assert.equal(op.type, 'create', 'un sceau ne se modifie pas');
        const json = JSON.stringify(op.data, (_k, v) => { assert.ok(v !== undefined && !(typeof v === 'number' && !Number.isFinite(v)), `valeur invalide dans ${op.path}`); return v; });
        assert.ok(Buffer.byteLength(json) < 1_000_000, `document trop gros : ${op.path}`);
      }
    }
    for (const op of ops) {
      if (op.type === 'delete') { this.docs.delete(op.path); this.deletes++; }
      else { this.docs.set(op.path, JSON.parse(JSON.stringify(op.data, (_k, v) => (v === SERVER_TIME ? '2026-12-04T08:00:00.000Z' : v)))); this.writes++; }
    }
  }
}

const snapshot = (db: MemoryDb, pred: (p: string) => boolean) => JSON.stringify([...db.docs.entries()].filter(([p]) => pred(p)).sort());

(async () => {
  setYieldThresholds({ '1.8m': { performant: 1.6, faible: 1.3 }, '2.4m': { performant: 2.2, faible: 1.9 } });
  const parsed = await parseSmi({
    data: ab('DATA_SMI_juillet-novembre_2026_equilibree.xlsx'), chantiers: ab('Chantiers_SMI_par_secteur.xlsx'),
    effectif: ab('Effectif_SMI_38_personnes.xlsx'), ratees: ab('Volees_ratees_SMI_juillet-novembre_2026.xlsx'),
  });
  const built = buildSmiDocs(parsed, { email: 'yahya@hydromines.ma', name: 'Yahya' }, '2026-12-04T08:00:00.000Z');

  // Base de départ : réglages, comptes, engins (protégés), anciennes données d'essai, journaux, un sceau déjà posé
  const db = new MemoryDb();
  db.seed('users/u1', { email: 'yahya@hydromines.ma', role: 'admin' });
  db.seed('sites/SMI', { name: 'SMI' });
  db.seed('engines/E1', { code: 'LHD-1' });
  db.seed('platform_settings/config', { advance_18m: 1.7 });
  db.seed('settings/platform', { failureCauses: ['Raté de tir'] });
  db.seed('settings/closures', { '2026-06': '2026-06-30' });
  db.seed('production_history/x', { old: true });
  for (let i = 0; i < 1234; i++) db.seed(`production/OLD_${i}`, { date: '2026-06-01', status: 'scelle' });
  db.seed('daily_planning_sheets/2026-06-01', { postes: {} });
  db.seed('daily_planning_sheets/2026-06-01/modification_requests/r1', { status: 'pending' });
  db.seed('modification_requests/m1', { status: 'done' });
  db.seed('chantiers/old', { name: 'Ancien' });
  db.seed('personnel/old', { matricule: 'X' });
  db.seed('attachements/SMI_2026-06', { valide: true });   // signé, autre mois : gardé
  db.seed('attachements/SMI_2026-07', { valide: false });  // non signé : supprimé
  db.seed('non_realisation_explanations/e', { status: 'explained' });
  db.seed('failed_blasts/f', {});
  db.seed('audit_logs/a', { action: 'X' });
  db.seed('approval_requests/ap', { status: 'approved' });
  const firstReg = built.registers[0].id;
  db.seed(`production_seals/${firstReg}`, { firstSealedAtTs: '2026-08-01T00:00:00.000Z', firstSealedBy: 'ancien' });
  const protectedBefore = snapshot(db, p => /^(users|sites|engines|platform_settings|production_history)\//.test(p) || p === 'settings/platform' || p === 'settings/closures');
  const logsBefore = snapshot(db, p => /^(audit_logs|approval_requests)\//.test(p));

  // 1. Sauvegarde
  const counts = await countForBackup(db);
  const backup = await readBackup(db, counts, 'yahya@hydromines.ma', '2026-12-04T08:00:00.000Z');
  assert.equal(backup.counts.production, 1234);
  assert.equal(backup.counts.modification_requests, 2);
  assert.equal(backup.collections.modification_requests.some(d => d.path === 'daily_planning_sheets/2026-06-01/modification_requests/r1'), true);
  assert.equal(backup.counts.users, 1);
  assert.equal(backup.counts.production_seals, 1);
  assert.ok(!('production_history' in backup.counts));
  const backupDocs = Object.values(backup.collections).reduce((t, l) => t + l.length, 0);
  assert.equal(backupDocs, [...db.docs.keys()].filter(p => !p.startsWith('production_history/')).length, 'sauvegarde : tous les documents sauf production_history');

  // 3. Purge refusée tant qu'un attachement de juillet–novembre est signé, ou qu'une approbation attend
  db.seed('attachements/SMI_2026-09', { valide: true });
  assert.deepEqual((await checkPurge(db)).signed, ['2026-09']);
  await assert.rejects(runPurge(db), /signé/);
  db.docs.delete('attachements/SMI_2026-09');
  db.seed('approval_requests/p', { status: 'pending' });
  await assert.rejects(runPurge(db), /approbation/);
  db.docs.delete('approval_requests/p');

  // Import refusé sur une base non vide
  await assert.rejects(runImport(db, parsed, built, { email: 'y', name: 'Y' }), /pas vide/);

  const purge = await runPurge(db);
  assert.deepEqual(purge.remaining, [{ name: 'attachements', count: 1 }], 'seul l\'attachement signé reste');
  assert.ok(db.docs.has('attachements/SMI_2026-06'));
  assert.ok(!db.docs.has('daily_planning_sheets/2026-06-01/modification_requests/r1'));
  assert.equal(snapshot(db, p => /^(users|sites|engines|platform_settings|production_history)\//.test(p) || p === 'settings/platform' || p === 'settings/closures'), protectedBefore, 'collections protégées intactes');
  assert.equal(snapshot(db, p => /^(audit_logs|approval_requests)\//.test(p)), logsBefore, 'journaux intacts');

  // 4. Import et contrôle final (base relue)
  const res = await runImport(db, parsed, built, { email: 'yahya@hydromines.ma', name: 'Yahya' });
  assert.deepEqual(res.problems, [], res.problems.join('\n'));
  assert.ok(res.ok && res.checks > 500, `contrôles : ${res.checks}`);
  assert.equal(await db.count('production'), built.registers.length);
  assert.equal(await db.count('production_seals'), built.registers.length);
  assert.equal(db.docs.get(`production_seals/${firstReg}`).firstSealedBy, 'ancien', 'sceau existant jamais modifié');
  assert.deepEqual(db.docs.get('settings/explanation_backlog'), { '2026-09': 9 });
  assert.deepEqual(db.docs.get('settings/platform'), { failureCauses: ['Raté de tir'] });
  assert.ok(db.writes < 18_000 && db.reads < 40_000, `quotas : ${db.writes} écritures, ${db.reads} lectures`);

  // Un second import est refusé (la base n'est plus vide)
  await assert.rejects(runImport(db, parsed, built, { email: 'y', name: 'Y' }), /pas vide/);

  console.log(`import-runner OK (${res.checks} contrôles après relecture, ${db.writes} écritures, ${db.deletes} suppressions, ${db.reads} lectures)`);
})().catch(e => { console.error(e); process.exit(1); });
