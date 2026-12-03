import { realMatriculesOfPoste, normMat } from './planPresence';

/* Agents présents sur un registre de production (une journée).
   Règle unique, la même que le Registre et les dossiers RH (`realMatriculesOfPoste`) : TOUTES les activités
   (forage, boulonnage, déblayage, extraction avec treuilliste1, maintenance) plus les chefs de secteur et les boutefeux.
   Chaque agent compte une seule fois dans la journée, quel que soit le nombre de postes ou de lignes. */

const POSTES = ['poste1', 'poste2', 'poste3'] as const;

export function presentAgentsOfRegister(prodDoc: any, _chantiers?: any[]): Set<string> {
  const present = new Set<string>();
  if (!prodDoc?.postes) return present;
  POSTES.forEach((pKey) => realMatriculesOfPoste(prodDoc.postes[pKey]).forEach((m) => present.add(m)));
  return present;
}

/** Agents PLANIFIÉS d'un poste d'une fiche de planning : mêmes activités et même encadrement que `presentAgentsOfRegister`. */
export function plannedAgentsOfPost(post: any): Set<string> {
  const out = new Set<string>();
  if (!post) return out;
  const add = (m: unknown) => { const n = normMat(m); if (n) out.add(n); };
  const FIELDS: Record<string, string[]> = {
    minage: ['minerMatricule', 'assistantMatricule'],
    boulonnage: ['minerMatricule', 'assistantMatricule'],
    deblayage: ['driverMatricule'],
    extraction: ['treuilliste', 'treuilliste1', 'equipier1', 'equipier2', 'equipier3', 'equipier4'],
    maintenance: ['agentMatricule'],
  };
  Object.keys(FIELDS).forEach((act) => {
    (Array.isArray(post[act]) ? post[act] : []).forEach((row: any) => {
      const plan = row?.plan || row || {};
      FIELDS[act].forEach((f) => add(plan[f]));
    });
  });
  const enc = post.planEncadrement || {};
  Object.values(enc.sectorChiefs || {}).forEach(add);
  Object.values(enc.sectorBoutefeus || {}).forEach(add);
  // Fiche sans bloc d'encadrement dédié : chefs et boutefeux saisis directement sur le poste.
  // Fiche de planification : `sectorChefs[secteur]` et `sectorBoutefeus[secteur]` sont de simples matricules (texte) ;
  // le registre de production, lui, les enregistre en objets { chiefMatricule, secondChiefMatricule }. On lit les deux formes.
  const chefs = post.sectorChefs || {};
  let hasSectorChefs = false;
  Object.keys(chefs).forEach((sec) => {
    const c = chefs[sec];
    if (typeof c === 'string') { if (normMat(c)) hasSectorChefs = true; add(c); return; }
    if (normMat(c?.chiefMatricule) || normMat(c?.secondChiefMatricule)) hasSectorChefs = true;
    add(c?.chiefMatricule); add(c?.secondChiefMatricule);
  });
  const bf = post.sectorBoutefeus || {};
  Object.keys(bf).forEach((sec) => add(typeof bf[sec] === 'string' ? bf[sec] : bf[sec]?.matricule));
  // Ancien format : chef « du poste » seulement quand aucun chef de secteur n'est renseigné.
  if (!hasSectorChefs && !Object.values(enc.sectorChiefs || {}).some((m) => normMat(m))) {
    add(post.chiefMatricule);
    add(post.secondChiefMatricule);
  }
  return out;
}
