/**
 * REPRISE SMI — construction des documents Firestore à partir des classeurs lus par `parseSmi` (aucune écriture).
 *
 * Règles (plan « types d'avancement et reprise SMI », révisions 3 à 6) :
 *  - un registre `production/{date}` SCELLÉ par jour, trois postes ; planifié = réalisé (plan de chaque ligne et
 *    encadrement planifié = réalisé) pour qu'aucune absence ni aucun écart de planification n'apparaisse ;
 *  - une fiche `daily_planning_sheets/{veille}` par jour, copie du réalisé ;
 *  - minage (Avancement, Cheminée, Creusement divers) → `postes[p].minage[]` ;
 *    travaux annexes → `postes[p].boulonnage[]` avec leur type ;
 *  - volée ratée → `volee_ratee: true`, 0 m ; sondage raté → `volee_ratee: true` ; NON FAIT → `done: false` ;
 *  - explications : seulement pour les écarts DÉTECTÉS par les règles de la plateforme (`nonRealisation.ts`) et
 *    expliqués dans le classeur (cause d'une ratée / NON FAIT, explication du rendement faible) ;
 *  - aucune valeur inventée : un champ absent du classeur reste absent (ou `null`).
 */
import {
  advanceOf, parseBar, slugLabel, type AdvanceType, type BarType,
} from '../operationTypes';
import {
  detectAnnexGapsForDoc, detectMinageGapsForDoc, causeIdFromLabel,
  MINAGE_ACTIVITY, MINAGE_ACTIVITY_LABEL, ANNEX_ACTIVITY, ANNEX_ACTIVITY_LABEL, CAUSE_AUTRE,
  type PosteKey,
} from '../nonRealisation';
import { planningIdForProductionDate } from '../plannedMeterage';
import type { ParsedSmi, SmiRow, SmiSector, SmiChantier } from './parseSmi';

export const SMI_SITE_ID = 'SMI';
export const SMI_IMPORT_SOURCE = 'import_smi_2026';

export interface ImportActor { email: string; name: string; uid?: string }

export interface BuiltDoc { id: string; data: Record<string, any> }

export interface BuiltSmi {
  personnel: BuiltDoc[];
  chantiers: BuiltDoc[];
  registers: BuiltDoc[];
  plannings: BuiltDoc[];
  explanations: BuiltDoc[];
  /** Écarts restés « à justifier » par mois (ratées sans cause) : document `settings/explanation_backlog`. */
  backlog: Record<string, number>;
  /** Contrôles internes de la construction (doit être vide). */
  problems: string[];
  /** Postes avec un deuxième chef de secteur (information affichée dans l'aperçu). */
  twoChiefs: string[];
}

const POSTE_KEYS: PosteKey[] = ['poste1', 'poste2', 'poste3'];
const posteKeyOf = (p: 1 | 2 | 3): PosteKey => (`poste${p}` as PosteKey);
const MINAGE_OPS: AdvanceType[] = ['Avancement', 'Cheminée', 'Creusement divers'];

/** Identifiant stable d'un chantier importé (même nom → même identifiant à chaque import). */
export const smiChantierId = (name: string): string => `smi-${slugLabel(name).replace(/_/g, '-')}`;

/** Identifiant d'un sondage d'un chantier (nom « 1 » à « 8 »). */
export const smiSondageId = (chantierName: string, no: string): string => `${smiChantierId(chantierName)}-sondage-${no}`;

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Champs communs d'une ligne (équipe, chantier, secteur). */
function teamFields(r: SmiRow, chantierId: string) {
  return {
    chantierId,
    minerMatricule: r.mineur?.matricule || '',
    minerName: r.mineur?.name || '',
    assistantMatricule: r.aide?.matricule || '',
    assistantName: r.aide?.name || '',
  };
}

/** Ligne de minage du registre : `plan` = `reel` (planifié = réalisé). */
function minageRow(r: SmiRow, chantierId: string, rowId: string) {
  const ratee = r.statut === 'Raté';
  const realRounds = r.volee ? 1 : 0;
  const reel: Record<string, any> = {
    sector: r.sector,
    ...teamFields(r, chantierId),
    chiefMatricule: r.chef?.matricule || '',
    chiefName: r.chef?.name || '',
    advanceType: r.operation as AdvanceType,
    gallerySize: r.section,
    plannedHoles: r.trous,
    realHoles: r.trous,
    plannedRounds: realRounds,
    realRounds,
    barType: r.barre,
    // `meterage` = métrage de la ligne (planifié = réalisé) ; `realMeterage` = métrage réel. Une ratée vaut 0 m.
    meterage: ratee ? 0 : r.rendement,
    realMeterage: ratee ? 0 : r.rendement,
    anfo: r.anfo,
    tovex: r.tovex,
    amorces: r.amorces,
    volee_ratee: ratee,
    smiLine: r.line,
  };
  // Planifié (décision de Yahya, 3 déc. 19 h 58) : chaque ligne de minage du fichier = 1 volée prévue, ratées et volées à 0 m
  // comprises ; métrage prévu = 1 × avancée de SA barre (réglage de l'Administration, barre − 0,1 m par défaut).
  // Le réalisé reste le rendement du fichier. Équipe, type, section, barre et explosifs du plan = ceux de la ligne.
  const { volee_ratee: _vr, realMeterage: _rm, smiLine: _sl, ...planBase } = reel;
  // Un creusement divers n'a jamais de métrage prévu (porte du métrage : payé au devis), comme à la Planification.
  const plan = { ...planBase, smiLine: r.line, plannedRounds: 1, realRounds: 1, meterage: r.operation === 'Creusement divers' ? 0 : advanceOf(r.barre as BarType) };
  return { rowId, plan, reel };
}

/** Ligne de travaux annexes du registre (`postes[p].boulonnage[]`) : `plan` = `reel`. */
function annexRow(r: SmiRow, chantierId: string, rowId: string, chantierName: string) {
  const base: Record<string, any> = {
    sectorGroup: r.sector,
    ...teamFields(r, chantierId),
    type: r.operation,
    smiLine: r.line,
  };
  if (r.barre) base.barType = r.barre;
  switch (r.operation) {
    case 'Boulonnage':
    case 'Soutènement': {
      base.plannedBolts = r.boulons;
      base.realBolts = r.boulons;
      base.realHoles = r.trous; // trous des boulons : comptés à part, jamais dans les trous de minage
      base.hasGrillage = r.grillage > 0;
      base.grillageQuantity = r.grillage;
      base.done = r.statut === 'FAIT';
      break;
    }
    case 'Sondage T28': {
      base.sondageId = r.sondageNo ? smiSondageId(chantierName, r.sondageNo) : null;
      base.sondageName = r.sondageNo || null;
      base.realMeters = r.statut === 'Raté' ? 0 : r.rendement;
      base.plannedMeters = null; // les sondages T28 ne se planifient pas en mètres (décision de Yahya) : réalisé seulement
      base.sondageEnd = r.sondageFini ? 'fini' : null;
      base.volee_ratee = r.statut === 'Raté';
      break;
    }
    case "Trou d'ancrage": {
      base.anchorHoles = r.trous;
      base.anchorBar = r.barre || '1.2m';
      base.anchorLengthM = 1; // longueur demandée : 1 m (décision de Yahya pour la reprise)
      base.done = r.statut === 'FAIT';
      break;
    }
    case 'Mise à disposition': {
      base.madObject = '';
      base.hours = null;
      base.done = r.statut === 'FAIT';
      break;
    }
    case 'Relevage et rectification': {
      base.petards = null;
      base.amorces = r.amorces;
      base.tovex = r.tovex;
      base.anfo = r.anfo;
      base.done = r.statut === 'FAIT';
      break;
    }
    default:
      throw new Error(`Travail annexe inconnu : ${r.operation}`);
  }
  return { rowId, plan: { ...base }, reel: base };
}

/** Ligne « plate » d'une fiche de planification à partir du plan d'une ligne de registre. */
const planningRowOf = (plan: Record<string, any>, kind: 'minage' | 'boulonnage') => {
  const { smiLine, ...rest } = plan;
  const out: Record<string, any> = { ...rest, sectorGroup: plan.sector || plan.sectorGroup || '' };
  if (kind === 'minage') {
    delete out.volee_ratee;
    delete out.realMeterage;
    // Explosifs et trous du plan = ceux du fichier SMI (planifié = réalisé), pas le théorique :
    // la Planification ne doit jamais les recalculer à l'ouverture de la fiche.
    out.explosivesManualOverride = true;
  }
  return out;
};

export function buildSmiDocs(parsed: ParsedSmi, actor: ImportActor, nowIso: string): BuiltSmi {
  const problems: string[] = [];
  const chantierByName = new Map<string, SmiChantier>(parsed.chantiers.map(c => [c.name, c]));

  // ── Personnel ──
  const personnel: BuiltDoc[] = parsed.people.map(p => ({
    id: p.matricule,
    data: {
      matricule: p.matricule, nom: p.nom, prenom: p.prenom, fonction: p.fonction, sector: p.sector,
      status: 'actif', currentPost: 'Poste 1', rotationGroup: 'default', source: SMI_IMPORT_SOURCE,
    },
  }));

  // ── Chantiers (+ sondages T28) ──
  const sondagesByChantier = new Map<string, Map<string, number>>();
  parsed.rows.filter(r => r.operation === 'Sondage T28').forEach(r => {
    if (!r.sondageNo) { problems.push(`Ligne ${r.line} : sondage sans numéro.`); return; }
    const m = sondagesByChantier.get(r.ouvrage) || new Map<string, number>();
    m.set(r.sondageNo, round6((m.get(r.sondageNo) || 0) + (r.statut === 'Raté' ? 0 : r.rendement)));
    sondagesByChantier.set(r.ouvrage, m);
  });
  const ids = new Set<string>();
  const chantiers: BuiltDoc[] = parsed.chantiers.map(c => {
    const id = smiChantierId(c.name);
    if (ids.has(id)) problems.push(`Identifiant de chantier en double : ${id}.`);
    ids.add(id);
    const sond = sondagesByChantier.get(c.name);
    const data: Record<string, any> = {
      name: c.name,
      sector: c.sector,
      siteId: SMI_SITE_ID,
      advanceTypes: c.advanceTypes,
      section: c.section,
      plannedTotalMeterage: null,
      currentMeterage: 0,
      status: 'ouvert',
      startDate: c.startDate,
      createdAt: nowIso,
      source: SMI_IMPORT_SOURCE,
    };
    // Ancien champ lu par les pages pas encore converties : seulement pour 9 et 12 m² (jamais deviné).
    if (c.section === 9 || c.section === 12) data.galleryType = `${c.section}m2`;
    if (sond) {
      data.sondages = [...sond.entries()]
        .sort((a, b) => Number(a[0]) - Number(b[0]))
        .map(([no]) => ({ id: smiSondageId(c.name, no), name: no, target: null, reopenedAt: null })); // pas de cible : seuls les mètres réalisés comptent
    }
    return { id, data };
  });

  // ── Registres et fiches de planification ──
  const byDate = new Map<string, SmiRow[]>();
  parsed.rows.forEach(r => { const l = byDate.get(r.date) || []; l.push(r); byDate.set(r.date, l); });
  const dates = [...byDate.keys()].sort();

  const registers: BuiltDoc[] = [];
  const plannings: BuiltDoc[] = [];
  /** Ligne source de chaque ligne de registre : `${date}|${poste}|minage|${index}` → ligne SMI. */
  const sourceOf = new Map<string, SmiRow>();
  /** Postes où deux chefs ont travaillé dans le même secteur (le second est enregistré « deuxième chef »). */
  const twoChiefs: string[] = [];

  for (const date of dates) {
    const postes: Record<string, any> = {};
    const sheetPostes: Record<string, any> = {};
    const sheetChiefs: Record<string, Record<string, string>> = {};
    for (const pk of POSTE_KEYS) {
      const rows = (byDate.get(date) || []).filter(r => posteKeyOf(r.poste) === pk).sort((a, b) => a.line - b.line);
      const minage: any[] = [];
      const boulonnage: any[] = [];
      const sectorChefs: Record<string, any> = {};
      const counters = new Map<string, number>();
      const nextId = (base: string) => { const n = (counters.get(base) || 0) + 1; counters.set(base, n); return n === 1 ? base : `${base}-${n}`; };
      for (const r of rows) {
        const chantier = chantierByName.get(r.ouvrage);
        if (!chantier) { problems.push(`Ligne ${r.line} : chantier « ${r.ouvrage} » inconnu.`); continue; }
        const cid = smiChantierId(chantier.name);
        if (r.chef) {
          // Premier chef rencontré = chef du secteur ; un autre chef le même poste = « deuxième chef » (champ du registre).
          const cur = sectorChefs[r.sector];
          if (!cur) {
            sectorChefs[r.sector] = { chiefMatricule: r.chef.matricule, chiefName: r.chef.name, secondChiefMatricule: '', secondChiefName: '' };
          } else if (cur.chiefMatricule !== r.chef.matricule) {
            if (!cur.secondChiefMatricule) { cur.secondChiefMatricule = r.chef.matricule; cur.secondChiefName = r.chef.name; }
            else if (cur.secondChiefMatricule !== r.chef.matricule) problems.push(`${date} ${pk} ${r.sector} : trois chefs différents (${cur.chiefMatricule}, ${cur.secondChiefMatricule}, ${r.chef.matricule}).`);
          }
        }
        if (MINAGE_OPS.includes(r.operation as AdvanceType)) {
          sourceOf.set(`${date}|${pk}|minage|${minage.length}`, r);
          minage.push(minageRow(r, cid, nextId(`smi-${r.line}-m`)));
        } else {
          sourceOf.set(`${date}|${pk}|boulonnage|${boulonnage.length}`, r);
          boulonnage.push(annexRow(r, cid, nextId(`smi-${r.line}-a`), chantier.name));
        }
      }
      // Chaque ligne de minage garde le chef écrit sur SA ligne du fichier SMI ; sans chef sur la ligne, le chef du secteur.
      minage.forEach(row => {
        const sc = sectorChefs[row.reel.sector];
        if (!row.reel.chiefMatricule && sc) {
          row.reel.chiefMatricule = sc.chiefMatricule; row.reel.chiefName = sc.chiefName;
          row.plan.chiefMatricule = sc.chiefMatricule; row.plan.chiefName = sc.chiefName;
        }
      });
      const planChiefs: Record<string, string> = Object.fromEntries(Object.entries(sectorChefs).map(([s, c]) => [s, (c as any).chiefMatricule]));
      const secondChiefs = Object.entries(sectorChefs).filter(([, c]) => (c as any).secondChiefMatricule).map(([s]) => `${date} ${pk} ${s}`);
      if (secondChiefs.length) twoChiefs.push(...secondChiefs);
      postes[pk] = {
        chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '',
        status: 'scelle',
        minage, deblayage: [], boulonnage, extraction: [], maintenance: [],
        sectorChefs,
        sectorBoutefeus: {},
        planEncadrement: { sectorChiefs: planChiefs, sectorBoutefeus: {} },
      };
      sheetPostes[pk] = {
        chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '',
        status: 'planifie',
        minage: minage.map(r => planningRowOf(r.plan, 'minage')),
        deblayage: [],
        boulonnage: boulonnage.map(r => planningRowOf(r.plan, 'boulonnage')),
        extraction: [], maintenance: [],
        sectorChiefs: planChiefs,
        sectorBoutefeus: {},
      };
      sheetChiefs[pk === 'poste1' ? 'Poste 1' : pk === 'poste2' ? 'Poste 2' : 'Poste 3'] = planChiefs;
    }
    registers.push({
      id: date,
      data: {
        date, siteId: SMI_SITE_ID, status: 'scelle',
        operator: actor.email, sealedByName: actor.name, timestamp: nowIso,
        postes, source: SMI_IMPORT_SOURCE,
      },
    });
    const planId = planningIdForProductionDate(date);
    plannings.push({
      id: planId,
      data: {
        date: planId, status: 'valide', operator: actor.name, timestamp: nowIso,
        sectorChiefs: sheetChiefs, sectorBoutefeus: { 'Poste 1': {}, 'Poste 2': {}, 'Poste 3': {} },
        postes: sheetPostes,
        savedBy: actor.name, savedAt: nowIso, lastModifiedBy: actor.name, lastModifiedAt: nowIso,
        validatedBy: actor.name, validatedByUid: actor.uid || null, validatedAt: nowIso,
        monthKey: planId.slice(0, 7),
        source: SMI_IMPORT_SOURCE,
      },
    });
  }

  // ── Explications : uniquement les écarts détectés par la plateforme, avec l'explication du classeur ──
  const explanations: BuiltDoc[] = [];
  const backlog: Record<string, number> = {};
  const chantierNameById = new Map(chantiers.map(c => [c.id, c.data.name as string]));
  const base = (date: string, poste: PosteKey, chantierId: string) => ({
    date, poste, chantierId, chantierName: chantierNameById.get(chantierId) || chantierId,
    reportedBy: actor.email, reportedByUid: actor.uid || null, reportedAt: nowIso, status: 'explained', history: [],
    source: SMI_IMPORT_SOURCE,
  });
  for (const reg of registers) {
    const date = reg.id;
    for (const g of detectMinageGapsForDoc(reg.data)) {
      const src = sourceOf.get(`${date}|${g.poste}|minage|${g.rowIndex}`);
      if (!src) { problems.push(`${g.id} : ligne source introuvable.`); continue; }
      const common = {
        ...base(date, g.poste, reg.data.postes[g.poste].minage[g.rowIndex].reel.chantierId),
        activity: MINAGE_ACTIVITY, activityLabel: MINAGE_ACTIVITY_LABEL,
        gapType: g.kind, barType: g.barType, plannedValue: g.plannedMeters, realValue: g.realMeters, yieldPerRound: g.yieldPerRound,
        smiLine: src.line,
      };
      if (g.kind === 'volee_ratee') {
        if (!src.cause) { backlog[date.slice(0, 7)] = (backlog[date.slice(0, 7)] || 0) + 1; continue; }
        const cause = causeIdFromLabel(src.cause);
        explanations.push({ id: g.id, data: { ...common, cause, causeLabel: src.cause, remarks: null, otherDetails: null } });
      } else if (g.kind === 'rendement_faible') {
        if (!src.explicationRendement) { problems.push(`Ligne ${src.line} : rendement faible détecté sans explication dans le classeur.`); continue; }
        explanations.push({ id: g.id, data: { ...common, cause: CAUSE_AUTRE, causeLabel: 'Autre', remarks: src.explicationRendement, otherDetails: src.explicationRendement } });
      } else {
        // Changement de galerie / prévu non réalisé (règle n°15) : le classeur SMI n'a pas cette information (plan = réalisé).
        // Si un tel écart apparaît quand même, il reste à justifier dans « Explications » (compté dans l'arriéré).
        backlog[date.slice(0, 7)] = (backlog[date.slice(0, 7)] || 0) + 1;
      }
    }
    for (const g of detectAnnexGapsForDoc(reg.data)) {
      const src = sourceOf.get(`${date}|${g.poste}|boulonnage|${g.rowIndex}`);
      if (!src) { problems.push(`${g.id} : ligne source introuvable.`); continue; }
      if (!src.cause) { backlog[date.slice(0, 7)] = (backlog[date.slice(0, 7)] || 0) + 1; continue; }
      const row = reg.data.postes[g.poste].boulonnage[g.rowIndex].reel;
      explanations.push({
        id: g.id,
        data: {
          ...base(date, g.poste, row.chantierId),
          activity: ANNEX_ACTIVITY, activityLabel: ANNEX_ACTIVITY_LABEL,
          gapType: g.kind, annexType: g.annexType, barType: parseBar(row.barType) as BarType | null,
          plannedValue: null, realValue: null, yieldPerRound: null,
          cause: causeIdFromLabel(src.cause), causeLabel: src.cause, remarks: null, otherDetails: null,
          smiLine: src.line,
        },
      });
    }
  }

  // Contrôle : chaque ligne avec une explication de rendement dans le classeur a bien un écart détecté.
  // Un creusement divers n'est jamais « rendement faible » (porte du métrage : payé au devis) : son explication de
  // rendement du classeur n'est pas reprise.
  const explainedLines = new Set(explanations.map(e => e.data.smiLine));
  parsed.rows.forEach(r => {
    if (r.explicationRendement && r.operation !== 'Creusement divers' && !explainedLines.has(r.line)) problems.push(`Ligne ${r.line} : explication de rendement faible sans écart détecté (vérifier les seuils « Faible » d'Administration : 1,3 m / 1,9 m).`);
    if ((r.statut === 'Raté' || r.statut === 'NON FAIT') && r.cause && !explainedLines.has(r.line)) problems.push(`Ligne ${r.line} : ratée / NON FAIT avec cause sans écart détecté.`);
  });

  // Avancée théorique : rien à écrire (planifié = réalisé) ; `advanceOf` importé pour garder la règle unique visible.
  void advanceOf;
  return { personnel, chantiers, registers, plannings, explanations, backlog, problems, twoChiefs };
}

/** Écarts attendus après import (contrôle) : par type et par mois. */
export function expectedGapCounts(parsed: ParsedSmi) {
  const ratees = parsed.rows.filter(r => r.famille === 'Minage' && r.statut === 'Raté').length;
  const annex = parsed.rows.filter(r => r.famille === 'Travaux annexes' && (r.statut === 'NON FAIT' || r.statut === 'Raté')).length;
  // Un creusement divers n'est jamais « rendement faible » (porte du métrage) : son explication n'est pas attendue
  const lowYield = parsed.rows.filter(r => !!r.explicationRendement && r.operation !== 'Creusement divers').length;
  const unexplained = parsed.rows.filter(r => (r.statut === 'Raté' || r.statut === 'NON FAIT') && !r.cause).length;
  return { ratees, annex, lowYield, unexplained };
}

export type { SmiSector };
