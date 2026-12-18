/**
 * RESPECT DE LA PLANIFICATION — source unique de vérité (Registre, Explications, Dossier RH).
 *
 * Une personne PLANIFIÉE dans un poste (minage, boulonnage, déblayage, extraction, maintenance, chef, boutefeu)
 * qui n'apparaît NULLE PART dans le réalisé de ce même poste est « absente du réalisé » : il faut une cause.
 *
 *  - Déplacée dans le même poste (autre chantier, autre rôle) → présente, rien à expliquer.
 *  - Vue dans un AUTRE poste le même jour → cause « Changement de poste » remplie automatiquement.
 *  - Chantier non réalisé → c'est une volée ratée (bouton V.R) : l'équipe reste inscrite au réalisé, elle est présente.
 *
 * Les causes sont enregistrées dans `non_realisation_explanations` (activity = 'presence'), avec l'identifiant
 * `presence_<date>_<poste>_<MATRICULE>` : une seule explication par personne, par poste et par jour.
 *
 * Le suivi commence le PRESENCE_TRACKING_START : les registres plus anciens ne sont pas contrôlés (sinon des
 * centaines d'absences « à expliquer » apparaîtraient d'un coup sur des journées déjà closes).
 */

import { isSealedRegister } from './registerStatus';

/** Premier jour de registre contrôlé (date du registre, AAAA-MM-JJ). */
export const PRESENCE_TRACKING_START = '2026-11-17';

export const PRESENCE_ACTIVITY = 'presence';
export const PRESENCE_ACTIVITY_LABEL = 'Respect de la planification';
export const PRESENCE_GAP_TYPE = 'absent_du_realise';

export type PresencePosteKey = 'poste1' | 'poste2' | 'poste3';
export const PRESENCE_POSTES: PresencePosteKey[] = ['poste1', 'poste2', 'poste3'];
export const PRESENCE_POSTE_LABELS: Record<PresencePosteKey, string> = {
  poste1: 'Poste 1',
  poste2: 'Poste 2',
  poste3: 'Poste 3',
};

export interface PresenceCause {
  id: string;
  label: string;
  /** true : compte contre l'agent dans son dossier RH. */
  imputable: boolean;
}

export const PRESENCE_CAUSE_CHANGEMENT_POSTE = 'changement_poste';
export const PRESENCE_CAUSE_AUTRE = 'autre';

export const PRESENCE_CAUSES: PresenceCause[] = [
  { id: 'absence_non_justifiee', label: 'Absence non justifiée', imputable: true },
  { id: 'retard', label: 'Retard', imputable: true },
  { id: 'maladie', label: 'Maladie', imputable: false },
  { id: 'conge', label: 'Congé', imputable: false },
  { id: 'permission', label: 'Permission', imputable: false },
  { id: 'repos', label: 'Repos ou récupération', imputable: false },
  { id: 'accident_travail', label: 'Accident de travail', imputable: false },
  { id: 'formation', label: 'Formation', imputable: false },
  { id: PRESENCE_CAUSE_CHANGEMENT_POSTE, label: 'Changement de poste', imputable: false },
  { id: 'erreur_planification', label: 'Erreur de planification', imputable: false },
  { id: PRESENCE_CAUSE_AUTRE, label: 'Autre (préciser)', imputable: false },
];

export const presenceCauseById = (id?: string | null): PresenceCause | undefined =>
  PRESENCE_CAUSES.find(c => c.id === id);

export const isPresenceTracked = (date?: string | null): boolean =>
  !!date && String(date).slice(0, 10) >= PRESENCE_TRACKING_START;

export const normMat = (v: unknown): string => (typeof v === 'string' ? v.trim().toUpperCase() : '');

export const presenceGapId = (date: string, poste: PresencePosteKey, matricule: string): string =>
  `presence_${String(date).slice(0, 10)}_${poste}_${normMat(matricule).replace(/[\s/]+/g, '_')}`;

/** Un rôle planifié non tenu par la personne (une personne peut en avoir plusieurs dans le même poste). */
export interface PresenceRole {
  role: string;
  roleLabel: string;
  activityLabel: string;
  /** Chantier, secteur ou installation. */
  place: string;
  /** Personne inscrite à sa place dans le réalisé (même ligne, même rôle). */
  replacedBy?: { matricule: string; name: string };
}

export interface PresenceGap {
  id: string;
  date: string;
  poste: PresencePosteKey;
  posteLabel: string;
  matricule: string;
  name: string;
  roles: PresenceRole[];
  /** Vue dans le réalisé d'un autre poste le même jour → cause « Changement de poste » automatique. */
  seenInPoste?: PresencePosteKey;
}

export interface PresenceDetectOptions {
  /** Nom complet d'un matricule (« NOM Prénom »). */
  nameOf?: (matricule: string) => string;
  /** Nom d'un chantier à partir de son identifiant. */
  chantierName?: (chantierId: string) => string;
}

interface FieldDef {
  mat: string;
  name?: string;
  role: string;
  roleLabel: string;
}

const ROW_FIELDS: Record<string, { activityLabel: string; fields: FieldDef[] }> = {
  minage: {
    activityLabel: 'Forage et minage',
    fields: [
      { mat: 'minerMatricule', name: 'minerName', role: 'mineur', roleLabel: 'Mineur' },
      { mat: 'assistantMatricule', name: 'assistantName', role: 'aide_mineur', roleLabel: 'Aide-mineur' },
    ],
  },
  boulonnage: {
    activityLabel: 'Boulonnage et soutènement',
    fields: [
      { mat: 'minerMatricule', name: 'minerName', role: 'mineur', roleLabel: 'Mineur' },
      { mat: 'assistantMatricule', name: 'assistantName', role: 'aide_mineur', roleLabel: 'Aide-mineur' },
    ],
  },
  deblayage: {
    activityLabel: 'Déblayage',
    fields: [{ mat: 'driverMatricule', name: 'driverName', role: 'conducteur', roleLabel: "Conducteur d'engin" }],
  },
  extraction: {
    activityLabel: 'Extraction',
    fields: [
      { mat: 'treuilliste', role: 'treuilliste', roleLabel: 'Treuilliste' },
      { mat: 'equipier1', role: 'equipier', roleLabel: 'Équipier' },
      { mat: 'equipier2', role: 'equipier', roleLabel: 'Équipier' },
      { mat: 'equipier3', role: 'equipier', roleLabel: 'Équipier' },
      { mat: 'equipier4', role: 'equipier', roleLabel: 'Équipier' },
    ],
  },
  maintenance: {
    activityLabel: 'Maintenance',
    fields: [{ mat: 'agentMatricule', name: 'agentName', role: 'maintenance', roleLabel: 'Agent de maintenance' }],
  },
};

const SECTOR_KEYS = ['Imiter 2', 'Imiter 1', 'Imiter Est'];

/** Libellé du chef de secteur, comme dans la Planification : « Responsable de secteur » au Poste 1, « Chef de poste » ensuite. */
export const chefRoleLabel = (poste: PresencePosteKey): string =>
  poste === 'poste1' ? 'Responsable de secteur' : 'Chef de poste';

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));

/** Matricules présents dans le réalisé d'un poste (toutes activités, chefs et boutefeux compris). */
export const realMatriculesOfPoste = (post: any): Set<string> => {
  const set = new Set<string>();
  if (!post) return set;
  const add = (m: unknown) => { const n = normMat(m); if (n) set.add(n); };
  Object.keys(ROW_FIELDS).forEach(act => {
    const rows: any[] = Array.isArray(post[act]) ? post[act] : [];
    rows.forEach(row => {
      const reel = row?.reel || {};
      ROW_FIELDS[act].fields.forEach(f => add(reel[f.mat]));
      if (act === 'extraction') { add(reel.treuilliste1); if (reel.interposte === true) add(reel.interposteChef); } // chef resté en inter-poste
    });
  });
  const chefs = post.sectorChefs || {};
  Object.keys(chefs).forEach(sec => { add(chefs[sec]?.chiefMatricule); add(chefs[sec]?.secondChiefMatricule); });
  const bf = post.sectorBoutefeus || {};
  Object.keys(bf).forEach(sec => add(typeof bf[sec] === 'string' ? bf[sec] : bf[sec]?.matricule));
  // Chef « du poste » (ancien format) : seulement quand les chefs par secteur ne sont pas renseignés, car ce champ
  // garde la valeur chargée depuis la planification tant qu'on ne touche pas aux chefs de secteur.
  const hasSectorChefs = Object.keys(chefs).some(sec => normMat(chefs[sec]?.chiefMatricule) || normMat(chefs[sec]?.secondChiefMatricule));
  if (!hasSectorChefs) {
    add(post.chiefMatricule);
    add(post.secondChiefMatricule);
  }
  return set;
};

/**
 * Personnes planifiées d'un poste, avec leurs rôles. Lit le plan de chaque ligne du registre et l'encadrement
 * planifié (`planEncadrement` : chefs et boutefeux de la fiche de planification).
 */
export const plannedPeopleOfPoste = (
  post: any,
  poste: PresencePosteKey,
  opts: PresenceDetectOptions = {},
): Map<string, { matricule: string; name: string; roles: PresenceRole[] }> => {
  const out = new Map<string, { matricule: string; name: string; roles: PresenceRole[] }>();
  if (!post) return out;
  const push = (matRaw: unknown, nameRaw: unknown, role: PresenceRole) => {
    const m = normMat(matRaw);
    if (!m) return;
    const entry = out.get(m) || { matricule: m, name: '', roles: [] };
    if (!entry.name) entry.name = str(nameRaw).trim() || (opts.nameOf ? opts.nameOf(m) : '');
    entry.roles.push(role);
    out.set(m, entry);
  };
  const placeOf = (plan: any, reel: any, act: string): string => {
    if (act === 'extraction') return str(plan.installationName || plan.chantierName || reel.installationName || 'Extraction');
    if (act === 'maintenance') return str(plan.engineCode || plan.engineId || plan.roleLabel || 'Maintenance');
    const id = str(plan.chantierId || reel.chantierId);
    const name = id && opts.chantierName ? opts.chantierName(id) : '';
    return name || str(plan.sector || plan.sectorGroup || reel.sector) || id || '—';
  };

  Object.keys(ROW_FIELDS).forEach(act => {
    const rows: any[] = Array.isArray(post[act]) ? post[act] : [];
    rows.forEach(row => {
      const plan = row?.plan || {};
      const reel = row?.reel || {};
      ROW_FIELDS[act].fields.forEach(f => {
        const pm = act === 'extraction' && f.mat === 'treuilliste' ? (plan.treuilliste || plan.treuilliste1) : plan[f.mat];
        if (!normMat(pm)) return;
        const rm = act === 'extraction' && f.mat === 'treuilliste' ? (reel.treuilliste || reel.treuilliste1) : reel[f.mat];
        const replaced = normMat(rm) && normMat(rm) !== normMat(pm)
          ? { matricule: normMat(rm), name: str(f.name ? reel[f.name] : '').trim() || (opts.nameOf ? opts.nameOf(normMat(rm)) : '') }
          : undefined;
        push(pm, f.name ? plan[f.name] : '', {
          role: f.role,
          roleLabel: act === 'maintenance' && plan.roleLabel ? str(plan.roleLabel) : f.roleLabel,
          activityLabel: ROW_FIELDS[act].activityLabel,
          place: placeOf(plan, reel, act),
          ...(replaced ? { replacedBy: replaced } : {}),
        });
      });
    });
  });

  // Encadrement planifié (chefs et boutefeux par secteur)
  const enc = post.planEncadrement || {};
  const realChefs = post.sectorChefs || {};
  const realBf = post.sectorBoutefeus || {};
  SECTOR_KEYS.forEach(sec => {
    const chef = enc.sectorChiefs?.[sec];
    if (normMat(chef)) {
      const rc = normMat(realChefs?.[sec]?.chiefMatricule);
      push(chef, '', {
        role: 'chef',
        roleLabel: chefRoleLabel(poste),
        activityLabel: 'Encadrement',
        place: sec,
        ...(rc && rc !== normMat(chef)
          ? { replacedBy: { matricule: rc, name: str(realChefs[sec]?.chiefName).trim() || (opts.nameOf ? opts.nameOf(rc) : '') } }
          : {}),
      });
    }
    const bf = enc.sectorBoutefeus?.[sec];
    if (normMat(bf)) {
      const rbRaw = realBf?.[sec];
      const rb = normMat(typeof rbRaw === 'string' ? rbRaw : rbRaw?.matricule);
      push(bf, '', {
        role: 'boutefeu',
        roleLabel: 'Boutefeu',
        activityLabel: 'Encadrement',
        place: sec,
        ...(rb && rb !== normMat(bf)
          ? { replacedBy: { matricule: rb, name: str(typeof rbRaw === 'string' ? '' : rbRaw?.name).trim() || (opts.nameOf ? opts.nameOf(rb) : '') } }
          : {}),
      });
    }
  });
  return out;
};

/**
 * Personnes planifiées absentes du réalisé, pour UN registre (document `production` ou état en cours de saisie
 * de même forme : { date, postes: { poste1: {...}, ... } }). Ne filtre ni la date de départ ni le scellement :
 * l'appelant décide (voir `isPresenceTracked` et `isSealedRegister`).
 */
export const detectPresenceGapsForDoc = (docData: any, opts: PresenceDetectOptions = {}): PresenceGap[] => {
  const out: PresenceGap[] = [];
  if (!docData) return out;
  const date: string = str(docData.date || docData.id).slice(0, 10);
  if (!date) return out;
  const postes = docData.postes || {};
  const realByPoste: Record<string, Set<string>> = {};
  PRESENCE_POSTES.forEach(pk => { realByPoste[pk] = realMatriculesOfPoste(postes[pk]); });

  PRESENCE_POSTES.forEach(pk => {
    const post = postes[pk];
    if (!post) return;
    const planned = plannedPeopleOfPoste(post, pk, opts);
    planned.forEach(p => {
      if (realByPoste[pk].has(p.matricule)) return; // présent dans ce poste (même s'il a changé de chantier ou de rôle)
      const seenInPoste = PRESENCE_POSTES.find(other => other !== pk && realByPoste[other].has(p.matricule));
      out.push({
        id: presenceGapId(date, pk, p.matricule),
        date,
        poste: pk,
        posteLabel: PRESENCE_POSTE_LABELS[pk],
        matricule: p.matricule,
        name: p.name || (opts.nameOf ? opts.nameOf(p.matricule) : ''),
        roles: p.roles,
        ...(seenInPoste ? { seenInPoste } : {}),
      });
    });
  });
  return out;
};

/** Une absence est réglée quand sa cause est enregistrée, ou quand l'agent a été vu dans un autre poste. */
export const isPresenceGapResolved = (gap: PresenceGap, resolvedIds: ReadonlySet<string>): boolean =>
  !!gap.seenInPoste || resolvedIds.has(gap.id);

/** Nombre d'absences encore à expliquer dans des registres SCELLÉS suivis (date ≥ début du suivi). */
export const countPendingPresenceGaps = (docs: any[], resolvedIds: ReadonlySet<string>): number => {
  let n = 0;
  (docs || []).forEach(d => {
    if (!isSealedRegister(d)) return;
    if (!isPresenceTracked(d.date || d.id)) return;
    detectPresenceGapsForDoc(d).forEach(g => { if (!isPresenceGapResolved(g, resolvedIds)) n++; });
  });
  return n;
};

/** Résumé court des rôles : « Mineur · Recoupe 12 Sud » ; plusieurs rôles séparés par « ; ». */
export const describeRoles = (roles: PresenceRole[]): string =>
  roles.map(r => `${r.roleLabel} · ${r.place}`).join(' ; ');

/** Remplaçants (sans doublon) : « IDRISSI Omar (M006) ». */
export const describeReplacements = (roles: PresenceRole[]): string => {
  const seen = new Set<string>();
  const parts: string[] = [];
  roles.forEach(r => {
    if (!r.replacedBy || seen.has(r.replacedBy.matricule)) return;
    seen.add(r.replacedBy.matricule);
    parts.push(r.replacedBy.name ? `${r.replacedBy.name} (${r.replacedBy.matricule})` : r.replacedBy.matricule);
  });
  return parts.join(', ');
};

/** Document de cause, tel qu'enregistré dans `non_realisation_explanations`. */
export const buildPresenceExplanation = (
  gap: PresenceGap,
  cause: PresenceCause,
  remarks: string | null,
  actor: { email?: string | null; uid?: string | null },
  atIso: string,
) => ({
  date: gap.date,
  poste: gap.poste,
  activity: PRESENCE_ACTIVITY,
  activityLabel: PRESENCE_ACTIVITY_LABEL,
  gapType: PRESENCE_GAP_TYPE,
  matricule: gap.matricule,
  agentName: gap.name || null,
  roles: gap.roles.map(r => ({
    role: r.role,
    roleLabel: r.roleLabel,
    activityLabel: r.activityLabel,
    place: r.place,
    replacedBy: r.replacedBy || null,
  })),
  cause: cause.id,
  causeLabel: cause.label,
  imputable: cause.imputable,
  remarks: remarks && remarks.trim() ? remarks.trim() : null,
  reportedBy: actor.email || null,
  reportedByUid: actor.uid || null,
  reportedAt: atIso,
  status: 'explained',
});
