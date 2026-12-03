import { collection, doc, getDocs, query, where, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { serverNow, serverIso, isServerClockSynced, syncServerClock } from './serverClock';
import { localDateStr, isPoste } from './rotation';

/**
 * La rotation COMMENCE LE LUNDI.
 *
 * Valider la rotation (vendredi, samedi ou dimanche) enregistre la semaine dans `rotations_history`
 * avec `applied: false`. Les fiches du personnel (`personnel.currentPost`) ne changent que le lundi :
 * cette fonction, appelée à l'ouverture de l'application par un compte autorisé, applique toute
 * rotation dont le lundi est arrivé (heure SERVEUR) et pas encore appliquée.
 *
 * Elle est idempotente : deux comptes qui l'exécutent en même temps écrivent les mêmes valeurs.
 * Les anciennes validations (sans champ `applied`) ont déjà été appliquées à l'époque : on n'y touche pas.
 */
export async function applyDueRotation(uid: string, appliedBy: string): Promise<number> {
  if (!isServerClockSynced()) await syncServerClock(uid);
  const today = localDateStr(serverNow());

  const pending = await getDocs(query(collection(db, 'rotations_history'), where('applied', '==', false)));
  let appliedWeeks = 0;

  // du plus ancien lundi au plus récent : le dernier appliqué doit être le plus récent
  const ordered = [...pending.docs].sort((a, b) => String(a.data()?.date || a.id).localeCompare(String(b.data()?.date || b.id)));
  for (const snap of ordered) {
    const data: any = snap.data();
    const monday: string = data?.date || snap.id;
    if (!monday || monday > today) continue; // pas encore lundi

    const assignments: Record<string, unknown> = data?.assignments && typeof data.assignments === 'object' ? data.assignments : {};
    const ids = Object.keys(assignments).filter(id => isPoste(assignments[id]));

    // Un seul lot par tranche de 400 fiches ; en cas d'échec d'un lot (fiche supprimée entre-temps), on retombe fiche par fiche.
    for (let i = 0; i < ids.length; i += 400) {
      const chunk = ids.slice(i, i + 400);
      try {
        const batch = writeBatch(db);
        chunk.forEach(id => batch.update(doc(db, 'personnel', id), { currentPost: assignments[id] }));
        await batch.commit();
      } catch (err) {
        console.warn('Application de la rotation : lot refusé, reprise fiche par fiche.', err);
        for (const id of chunk) {
          try { await updateDoc(doc(db, 'personnel', id), { currentPost: assignments[id] }); } catch { /* fiche supprimée : on continue */ }
        }
      }
    }

    await updateDoc(doc(db, 'rotations_history', snap.id), { applied: true, appliedAt: serverIso(), appliedBy });
    appliedWeeks += 1;
  }
  return appliedWeeks;
}
