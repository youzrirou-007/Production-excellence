/**
 * MÉTRAGE RÉEL CUMULÉ D'UN CHANTIER — source unique.
 *
 * C'est la somme des métrages réels de toutes les volées réalisées du chantier, lus dans les registres
 * journaliers (collection `production`). Les volées marquées « ratées » (`volee_ratee`) valent 0 m.
 *
 * ⚠️ Ne JAMAIS utiliser le champ manuel `currentMeterage` du document `chantiers` pour afficher un avancement :
 * personne ne le met à jour, il est donc toujours périmé.
 *
 * Le rapprochement ligne ↔ chantier est identique à celui de la page Chantiers (identifiant, avec repli sur le nom
 * pour les anciennes lignes), pour que toutes les pages affichent exactement le même cumul.
 */
export const computeChantierRealMeterage = (
  productionDocs: any[],
  chantier: { id: string; name?: string }
): number => {
  const cName = chantier.name;
  let total = 0;
  (productionDocs || []).forEach(prodDoc => {
    const postes = prodDoc?.postes || {};
    ['poste1', 'poste2', 'poste3'].forEach(postKey => {
      (postes[postKey]?.minage || []).forEach((row: any) => {
        const reel = row.reel || row;
        const plan = row.plan || {};
        const rowChantierId = row.chantierId || reel.chantierId || plan.chantierId;
        const isMatch =
          rowChantierId === chantier.id ||
          (cName && (rowChantierId === cName || row.chantierName === cName || reel.chantierName === cName));
        if (!isMatch) return;
        if (reel.volee_ratee === true) return;
        total += Number(reel.realMeterage !== undefined ? reel.realMeterage : (row.realMeterage || row.meterage || 0)) || 0;
      });
    });
  });
  return total;
};
