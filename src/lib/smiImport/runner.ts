/**
 * Étapes de la page « Import SMI », sans Firestore : la page leur donne un accès à la base (`DbPort`, branché sur
 * Firestore) ; le test `scripts/import-runner-test.ts` leur donne une base en mémoire qui applique les mêmes refus
 * que les règles (sceau déjà posé, attachement signé, collection protégée). Ainsi la sauvegarde, la purge, l'import et
 * le contrôle final sont essayés de bout en bout avant d'être lancés sur la vraie base.
 */
import { getDocId } from '../siteHelpers';
import type { ParsedSmi } from './parseSmi';
import { SMI_SITE_ID, type BuiltSmi } from './buildDocs';
import { checkPlatformTotals } from './platformCheck';
import {
  BACKUP_READ_LIMIT, BATCH_SIZE, LOG_COLLECTIONS, OTHER_BACKUP_COLLECTIONS, PURGE_COLLECTIONS, PURGE_DELETE_LIMIT, chunk, toBackupValue,
} from './importPlan';

/** Valeur remplacée par l'heure du serveur au moment de l'écriture (sceaux). */
export const SERVER_TIME = '__SERVER_TIME__';

export type DbOp =
  | { type: 'set'; path: string; data: any }
  | { type: 'create'; path: string; data: any } // échoue si le document existe (sceaux)
  | { type: 'delete'; path: string };

export interface DbDoc { id: string; path: string; data: any }

export interface DbPort {
  /** Nombre de documents d'une collection (ou de toutes les sous-collections de ce nom), avec un filtre d'égalité. */
  count(coll: string, opts?: { group?: boolean; whereEq?: [string, unknown] }): Promise<number>;
  /** Documents d'une collection (au plus `limit`), lus sur le serveur. */
  list(coll: string, opts?: { group?: boolean; limit?: number }): Promise<DbDoc[]>;
  /** Un document par son chemin, ou null. */
  get(path: string): Promise<any | null>;
  /** Un lot d'écritures (au plus 500), tout ou rien. */
  commit(ops: DbOp[]): Promise<void>;
}

const GROUP = new Set(['modification_requests']);
const isGroup = (c: string) => GROUP.has(c);
/** Collections qui doivent être vides avant l'import (les attachements signés peuvent rester). */
export const MUST_BE_EMPTY = PURGE_COLLECTIONS.filter(c => c !== 'attachements');
const SMI_MONTH_ATTACHEMENTS = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].map(m => `SMI_${m}`);

export type CountKind = 'données' | 'journal' | 'autre';
export interface CollectionCount { name: string; count: number; kind: CountKind }

// ───────── 1. Sauvegarde ─────────
export async function countForBackup(db: DbPort): Promise<CollectionCount[]> {
  const list: CollectionCount[] = [];
  for (const c of PURGE_COLLECTIONS) list.push({ name: c, count: await db.count(c, { group: isGroup(c) }), kind: 'données' });
  for (const c of LOG_COLLECTIONS) list.push({ name: c, count: await db.count(c), kind: 'journal' });
  for (const c of OTHER_BACKUP_COLLECTIONS) list.push({ name: c, count: await db.count(c), kind: 'autre' });
  return list;
}

export interface BackupPayload {
  exportedAt: string;
  exportedBy: string;
  note: string;
  counts: Record<string, number>;
  collections: Record<string, DbDoc[]>;
}

/** Lit toute la base sauvegardée. Refus au-delà de la limite ; refus si un nombre lu diffère du nombre compté. */
export async function readBackup(db: DbPort, counts: CollectionCount[], who: string, nowIso: string): Promise<BackupPayload> {
  const total = counts.reduce((t, c) => t + c.count, 0);
  if (total > BACKUP_READ_LIMIT) throw new Error(`${total} documents : au-delà de ${BACKUP_READ_LIMIT} lectures, la sauvegarde est refusée (quota du jour).`);
  const collections: Record<string, DbDoc[]> = {};
  for (const c of counts) {
    const docs = await db.list(c.name, { group: isGroup(c.name) });
    collections[c.name] = docs.map(d => ({ id: d.id, path: d.path, data: toBackupValue(d.data) }));
  }
  const diff = counts.filter(c => collections[c.name].length < c.count);
  if (diff.length) throw new Error(`sauvegarde incomplète : ${diff.map(c => `${c.name} ${collections[c.name].length}/${c.count}`).join(', ')}.`);
  return {
    exportedAt: nowIso,
    exportedBy: who,
    note: 'production_history non sauvegardée (collection abandonnée, lecture refusée).',
    counts: Object.fromEntries(Object.entries(collections).map(([k, v]) => [k, v.length])),
    collections,
  };
}

// ───────── 3. Purge ─────────
export interface PurgeCheck {
  pendingApprovals: number;
  /** Mois de juillet à novembre 2026 dont l'attachement est signé (purge refusée). */
  signed: string[];
  closures: string;
  toDelete: { name: string; count: number }[];
  total: number;
  /** Raisons qui bloquent la purge (vide = autorisée). */
  blockers: string[];
}

export async function checkPurge(db: DbPort): Promise<PurgeCheck> {
  const pendingApprovals = await db.count('approval_requests', { whereEq: ['status', 'pending'] });
  const signed: string[] = [];
  for (const id of SMI_MONTH_ATTACHEMENTS) {
    const a = await db.get(`attachements/${id}`);
    if (a && a.valide === true) signed.push(id.replace('SMI_', ''));
  }
  const cl = await db.get('settings/closures');
  const toDelete: { name: string; count: number }[] = [];
  for (const c of PURGE_COLLECTIONS) toDelete.push({ name: c, count: await db.count(c, { group: isGroup(c) }) });
  const total = toDelete.reduce((t, c) => t + c.count, 0);
  const blockers: string[] = [];
  if (pendingApprovals > 0) blockers.push(`${pendingApprovals} demande(s) d'approbation en attente : à traiter d'abord dans Administration.`);
  if (signed.length) blockers.push(`Attachement(s) signé(s) : ${signed.join(', ')} — annulez d'abord la signature dans l'Espace DT.`);
  if (total > PURGE_DELETE_LIMIT) blockers.push(`${total} documents à supprimer : au-delà de ${PURGE_DELETE_LIMIT} (quota du jour).`);
  return { pendingApprovals, signed, closures: cl ? JSON.stringify(cl) : '(aucune date de clôture)', toDelete, total, blockers };
}

/** Vide les collections de données (sous-collections d'abord). Renvoie ce qui reste (attachements signés seulement). */
export async function runPurge(db: DbPort): Promise<{ deleted: number; remaining: { name: string; count: number }[] }> {
  const check = await checkPurge(db);
  if (check.blockers.length) throw new Error(check.blockers.join(' '));
  let deleted = 0;
  const order = ['modification_requests', ...PURGE_COLLECTIONS.filter(c => c !== 'modification_requests')];
  for (const c of order) {
    for (;;) {
      const docs = await db.list(c, { group: isGroup(c), limit: BATCH_SIZE });
      // Attachement signé : jamais supprimé (la signature s'annule d'abord dans l'Espace DT)
      const del = docs.filter(d => !(c === 'attachements' && d.data?.valide === true));
      if (del.length === 0) break;
      await db.commit(del.map(d => ({ type: 'delete', path: d.path })));
      deleted += del.length;
      if (docs.length < BATCH_SIZE) break;
    }
  }
  const remaining: { name: string; count: number }[] = [];
  for (const c of PURGE_COLLECTIONS) {
    const n = await db.count(c, { group: isGroup(c) });
    if (n > 0) remaining.push({ name: c, count: n });
  }
  return { deleted, remaining };
}

// ───────── 4. Import et contrôle final ─────────
export interface ImportResult {
  log: string[];
  ok: boolean;
  /** Écarts du contrôle final (vide si tout est identique). */
  problems: string[];
  checks: number;
}

export async function runImport(db: DbPort, parsed: ParsedSmi, built: BuiltSmi, actor: { email: string; name: string }, onLog?: (m: string) => void): Promise<ImportResult> {
  const log: string[] = [];
  const say = (m: string) => { log.push(m); onLog?.(m); };
  for (const c of MUST_BE_EMPTY) {
    const n = await db.count(c, { group: isGroup(c) });
    if (n > 0) throw new Error(`la base n'est pas vide (${c} : ${n} documents). Import refusé.`);
  }
  const writeAll = async (coll: string, docs: { id: string; data: any }[]) => {
    for (const part of chunk(docs)) await db.commit(part.map(d => ({ type: 'set', path: `${coll}/${d.id}`, data: d.data })));
    say(`${coll} : ${docs.length} documents écrits.`);
  };
  await writeAll('chantiers', built.chantiers);
  await writeAll('personnel', built.personnel);
  await writeAll('daily_planning_sheets', built.plannings);
  await writeAll('production', built.registers);
  await writeAll('non_realisation_explanations', built.explanations);
  // Sceaux : création seule, jamais modifiés ; seulement ceux qui n'existent pas encore.
  const missing: string[] = [];
  for (const r of built.registers) {
    const id = getDocId(SMI_SITE_ID, r.id);
    if (!(await db.get(`production_seals/${id}`))) missing.push(id);
  }
  for (const part of chunk(missing)) {
    await db.commit(part.map(id => ({ type: 'create', path: `production_seals/${id}`, data: { firstSealedAtTs: SERVER_TIME, firstSealedBy: actor.email, firstSealedByName: actor.name } })));
  }
  say(`production_seals : ${missing.length} créés, ${built.registers.length - missing.length} existaient déjà.`);
  await db.commit([{ type: 'set', path: 'settings/explanation_backlog', data: built.backlog }]);
  say(`Arriéré des explications : ${JSON.stringify(built.backlog)}.`);

  // Contrôle final : la base relue, les mêmes contrôles que l'aperçu
  const reread = async (coll: string) => (await db.list(coll)).map(d => ({ id: d.id, data: d.data }));
  const registers = await reread('production');
  const plannings = await reread('daily_planning_sheets');
  const chantiers = await reread('chantiers');
  const problems: string[] = [];
  const counts: [string, number, number][] = [
    ['production', registers.length, built.registers.length],
    ['daily_planning_sheets', plannings.length, built.plannings.length],
    ['chantiers', chantiers.length, built.chantiers.length],
    ['personnel', await db.count('personnel'), built.personnel.length],
    ['non_realisation_explanations', await db.count('non_realisation_explanations'), built.explanations.length],
  ];
  counts.forEach(([c, got, exp]) => { if (got !== exp) problems.push(`${c} : ${got} documents dans la base, ${exp} attendus.`); });
  const backlog = await db.get('settings/explanation_backlog');
  if (JSON.stringify(backlog) !== JSON.stringify(built.backlog)) problems.push(`Arriéré relu ${JSON.stringify(backlog)}, attendu ${JSON.stringify(built.backlog)}.`);
  for (const r of built.registers) {
    if (!(await db.get(`production_seals/${getDocId(SMI_SITE_ID, r.id)}`))) problems.push(`Sceau manquant : ${r.id}.`);
  }
  const rep = checkPlatformTotals(parsed, { registers, plannings, chantiers });
  rep.lines.filter(l => !l.ok).forEach(l => problems.push(`${l.group} — ${l.label} : fichier ${l.expected}, base ${l.actual}`));
  return { log, ok: problems.length === 0, problems, checks: rep.lines.length };
}
