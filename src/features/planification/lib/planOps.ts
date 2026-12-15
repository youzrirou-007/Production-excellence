import { writeBatch } from 'firebase/firestore';
import { db } from '../../../lib/firebase';

/* Déplacé tel quel depuis src/pages/Planning.tsx (découpage) : aucun changement de logique. */
/** Écritures groupées : tout ou rien tant que le lot reste sous la limite Firestore (500) ; découpé au-delà (cas théorique). */
export type PlanOp =
  | { kind: 'set'; ref: any; data: any }
  | { kind: 'merge'; ref: any; data: any }
  | { kind: 'delete'; ref: any };
export const commitPlanOps = async (ops: PlanOp[]) => {
  const CHUNK = 450;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = writeBatch(db);
    ops.slice(i, i + CHUNK).forEach(op => {
      if (op.kind === 'delete') batch.delete(op.ref);
      else if (op.kind === 'merge') batch.set(op.ref, op.data, { merge: true });
      else batch.set(op.ref, op.data);
    });
    await batch.commit();
  }
};
