/**
 * Accès Firestore des étapes de l'import SMI (`runner.ts`). Les lectures se font toujours sur le serveur (jamais dans le
 * cache local) ; un lot est écrit en une seule fois. Un sceau (`create`) n'est posé que s'il n'existe pas : la règle
 * Firestore refuse de toute façon de modifier un sceau existant.
 */
import {
  collection, collectionGroup, doc, getCountFromServer, getDocFromServer, getDocsFromServer, limit as qLimit, query,
  serverTimestamp, where, writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { SERVER_TIME, type DbPort } from './runner';

const withServerTime = (data: any): any => {
  if (data === SERVER_TIME) return serverTimestamp();
  if (Array.isArray(data)) return data.map(withServerTime);
  if (data && typeof data === 'object') return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, withServerTime(v)]));
  return data;
};

export const firestorePort: DbPort = {
  async count(coll, opts) {
    const base = opts?.group ? collectionGroup(db, coll) : collection(db, coll);
    const q = opts?.whereEq ? query(base, where(opts.whereEq[0], '==', opts.whereEq[1])) : base;
    return (await getCountFromServer(q)).data().count;
  },
  async list(coll, opts) {
    const base = opts?.group ? collectionGroup(db, coll) : collection(db, coll);
    const snap = await getDocsFromServer(opts?.limit ? query(base, qLimit(opts.limit)) : base);
    return snap.docs.map(d => ({ id: d.id, path: d.ref.path, data: d.data() }));
  },
  async get(path) {
    const s = await getDocFromServer(doc(db, path));
    return s.exists() ? s.data() : null;
  },
  async commit(ops) {
    if (ops.length > 500) throw new Error('lot de plus de 500 écritures');
    const batch = writeBatch(db);
    ops.forEach(op => {
      if (op.type === 'delete') batch.delete(doc(db, op.path));
      else batch.set(doc(db, op.path), withServerTime(op.data));
    });
    await batch.commit();
  },
};
