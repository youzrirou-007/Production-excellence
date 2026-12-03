/**
 * Un registre de production est « réellement scellé » quand son statut est « scelle » ET qu'il ne s'agit pas
 * d'un registre-modèle créé par le pont d'exportation du planning (Production → « Exporter le planning »).
 *
 * Ce pont enregistre un document `status: 'scelle'` dont chaque poste est `status: 'planifie'` : le réalisé n'y est pas
 * encore saisi (les explosifs y sont seulement recopiés depuis le plan). Ce document ne doit JAMAIS compter comme un
 * jour réalisé dans les analyses.
 *
 * Un registre descellé (`brouillon`) n'est pas scellé non plus.
 *
 * Anciens registres : ceux d'avant l'introduction du champ `status` n'en ont pas. Ils ont été saisis et validés à
 * l'époque : on les considère comme SCELLÉS (tant qu'ils contiennent des postes et qu'aucun poste n'est en brouillon
 * ou « planifié »).
 */
const hasStatus = (doc: any): boolean =>
  doc.status !== undefined && doc.status !== null && String(doc.status).trim() !== '';

export function isSealedRegister(doc: any): boolean {
  if (!doc) return false;
  const postes = doc.postes && typeof doc.postes === 'object' ? Object.values(doc.postes) : [];
  if (hasStatus(doc)) {
    if (doc.status !== 'scelle') return false;
  } else {
    // Ancien registre sans statut : scellé s'il contient des postes et qu'aucun n'est un brouillon.
    if (postes.length === 0) return false;
    if (postes.some((p: any) => p && p.status === 'brouillon')) return false;
  }
  // Un modèle d'export : au moins un poste « planifie » → pas un registre scellé.
  return !postes.some((p: any) => p && p.status === 'planifie');
}

/**
 * Un document est un « modèle d'export » créé par le Pont SMI : sa racine porte `status: 'scelle'` mais au moins
 * un de ses postes est `status: 'planifie'` (le réalisé n'y est pas encore saisi). Un vrai registre scellé n'a
 * jamais de poste « planifie ». Ce cas doit être traité comme un registre à remplir, PAS comme un registre scellé
 * en lecture seule — sinon la page se verrouille dès l'export et le descellement devient impossible.
 */
export function isExportTemplate(doc: any): boolean {
  if (!doc) return false;
  if (doc.status !== 'scelle') return false;
  const postes = doc.postes && typeof doc.postes === 'object' ? Object.values(doc.postes) : [];
  return postes.some((p: any) => p && p.status === 'planifie');
}

/**
 * Statut à afficher / tester pour un registre : le statut enregistré, ou « scelle » pour un ancien registre
 * sans statut (voir ci-dessus). `undefined` quand le document n'existe pas ou n'est pas exploitable.
 * Un modèle d'export (racine « scelle » + poste « planifie ») est rapporté « planifie » : il est à remplir,
 * donc éditable, et ne compte jamais comme un jour réalisé/scellé.
 */
export function effectiveRegisterStatus(doc: any): string | undefined {
  if (!doc) return undefined;
  if (isExportTemplate(doc)) return 'planifie';
  if (hasStatus(doc)) return doc.status;
  return isSealedRegister(doc) ? 'scelle' : undefined;
}
