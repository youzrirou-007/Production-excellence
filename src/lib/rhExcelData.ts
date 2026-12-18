/* ──────────────────────────────────────────────────────────────────────────
   Données du classeur Excel RH mensuel (scores de tout l'effectif).
   Transforme la carte `computeRh` (RhPersonStats) en lignes prêtes pour chaque
   feuille métier, avec le DÉCLARÉ et le CERTIFIÉ côte à côte. Aucun calcul
   nouveau ici : on lit les totaux déjà calculés (mêmes chiffres que l'écran).
   ────────────────────────────────────────────────────────────────────────── */

import { roleComparator, type RhPersonStats, type RhRole } from './rhDossier';

export interface RhEmployeeLite { matricule?: string; nom?: string; prenom?: string; fonction?: string; status?: string }

const nameOf = (mat: string, emps: RhEmployeeLite[]): string => {
  const e = emps.find(x => String(x.matricule || '').trim().toUpperCase() === mat.toUpperCase().trim());
  return e ? `${e.nom || ''} ${e.prenom || ''}`.trim() || mat : mat;
};

export interface RhExcelPerson { matricule: string; name: string; cells: (string | number | null)[] }
export interface RhExcelSheet {
  key: RhRole | 'presences';
  title: string;
  /** En-têtes de colonnes (la 1re colonne « Agent » et « Matricule » sont ajoutées par le builder). */
  columns: { header: string; width: number; kind: 'text' | 'num' | 'num1' | 'num2' | 'pct' }[];
  rows: RhExcelPerson[];
  /** Index (0-based dans `columns`) de la colonne qui porte la barre de données (option A). */
  barColumn?: number;
  note?: string;
}
export interface RhExcelTop { label: string; sheetKey: string; entries: { name: string; value: string }[] }
export interface RhExcelData {
  periodLabel: string;
  hasCert: boolean;
  kpis: { label: string; value: string }[];
  tops: RhExcelTop[];
  sheets: RhExcelSheet[];
}

const pct = (real: number, plan: number): number | null => (plan > 0 ? (real / plan) * 100 : null);
const ecartTheo = (known: number, theo: number): number | null => (theo > 0 ? ((known - theo) / theo) * 100 : null);
const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Construit toutes les feuilles. `cert` décide si la colonne certifiée est remplie (sinon = déclaré). */
export function buildRhExcelData(team: Map<string, RhPersonStats>, employees: RhEmployeeLite[], periodLabel: string, hasCert: boolean): RhExcelData {
  const people = Array.from(team.values());
  const withRole = (f: (s: RhPersonStats) => number) => people.filter(f);

  // ── MINEURS ──
  const miners = withRole(s => s.mineur.postes).sort(roleComparator('mineur', hasCert)!);
  const minerSheet: RhExcelSheet = {
    key: 'mineur', title: 'Mineurs',
    columns: [
      { header: 'Postes', width: 9, kind: 'num' },
      { header: 'Volées', width: 9, kind: 'num' },
      { header: 'V.R', width: 7, kind: 'num' },
      ...(hasCert
        ? [{ header: 'Mètres déclarés', width: 13, kind: 'num1' as const }, { header: 'Mètres certifiés', width: 13, kind: 'num1' as const }]
        : [{ header: 'Mètres forés', width: 13, kind: 'num1' as const }]),
      ...(hasCert
        ? [{ header: 'ANFO décl. (kg)', width: 12, kind: 'num1' as const }, { header: 'ANFO cert. (kg)', width: 12, kind: 'num1' as const }]
        : [{ header: 'ANFO (kg)', width: 12, kind: 'num1' as const }]),
      { header: 'ANFO kg/m', width: 10, kind: 'num2' },
      { header: hasCert ? 'Tovex cert. (kg)' : 'Tovex (kg)', width: 11, kind: 'num1' },
      { header: 'Tovex kg/m', width: 10, kind: 'num2' },
      { header: hasCert ? 'Amorces cert.' : 'Amorces', width: 10, kind: 'num' },
      { header: 'Amorces/volée', width: 11, kind: 'num1' },
      { header: 'Écart théo. (%)', width: 12, kind: 'pct' },
      ...(hasCert ? [{ header: 'dont provisoires (m)', width: 13, kind: 'num1' as const }] : []),
    ],
    barColumn: hasCert ? 4 : 3,
    rows: miners.map(s => {
      const mi = s.mineur;
      const met = hasCert ? mi.metersCert : mi.meters;
      const tov = hasCert ? mi.tovexCert : mi.tovex;
      const amo = hasCert ? mi.amorcesCert : mi.amorces;
      const known = hasCert ? mi.knownAnfoCert : mi.knownAnfo;
      // Ratios « par mètre » : explosifs des seules lignes comptées au mètre (jamais un creusement divers)
      const rAnfo = hasCert ? mi.ratioAnfoCert : mi.ratioAnfo;
      const rTov = hasCert ? mi.ratioTovexCert : mi.ratioTovex;
      return {
        matricule: s.matricule, name: nameOf(s.matricule, employees),
        cells: [
          mi.postes, mi.rounds, mi.vr || 0,
          ...(hasCert ? [r1(mi.meters), r1(mi.metersCert)] : [r1(mi.meters)]),
          ...(hasCert ? [r1(mi.anfo), r1(mi.anfoCert)] : [r1(mi.anfo)]),
          met > 0 ? r2(rAnfo / met) : null,
          r1(tov), met > 0 ? r2(rTov / met) : null,
          Math.round(amo), mi.rounds + mi.vr > 0 ? r1(amo / (mi.rounds + mi.vr)) : null,
          ecartTheo(known, mi.theo) === null ? null : Math.round(ecartTheo(known, mi.theo)!),
          ...(hasCert ? [mi.provisional > 0.05 ? r1(mi.provisional) : null] : []),
        ],
      };
    }),
    note: "Écart théorique = ANFO réel des lignes au gabarit connu, comparé au théorique. Amorces par volée : volées ratées comprises (leurs amorces sont consommées). Les mètres des chantiers non mesurés restent au déclaré.",
  };

  // ── AIDE-MINEURS ──
  const aides = withRole(s => s.aide.postes).sort(roleComparator('aide', hasCert)!);
  const aideSheet: RhExcelSheet = {
    key: 'aide', title: 'Aide-mineurs',
    columns: [
      { header: 'Postes', width: 9, kind: 'num' },
      { header: 'Volées', width: 9, kind: 'num' },
      { header: 'V.R', width: 7, kind: 'num' },
      ...(hasCert
        ? [{ header: 'Mètres déclarés', width: 13, kind: 'num1' as const }, { header: 'Mètres certifiés', width: 13, kind: 'num1' as const }]
        : [{ header: 'Mètres assistés', width: 13, kind: 'num1' as const }]),
      { header: 'Mètres/poste', width: 11, kind: 'num1' },
      { header: hasCert ? 'ANFO cert. (kg)' : 'ANFO assisté (kg)', width: 13, kind: 'num1' },
      { header: 'ANFO kg/m', width: 10, kind: 'num2' },
      { header: hasCert ? 'Tovex cert. (kg)' : 'Tovex (kg)', width: 11, kind: 'num1' },
      { header: 'Tovex kg/m', width: 10, kind: 'num2' },
      { header: hasCert ? 'Amorces cert.' : 'Amorces', width: 10, kind: 'num' },
      { header: 'Amorces/volée', width: 11, kind: 'num1' },
      ...(hasCert ? [{ header: 'dont provisoires (m)', width: 13, kind: 'num1' as const }] : []),
    ],
    barColumn: hasCert ? 4 : 3,
    rows: aides.map(s => {
      const a = s.aide;
      const met = hasCert ? a.metersCert : a.meters;
      return {
        matricule: s.matricule, name: nameOf(s.matricule, employees),
        cells: [
          a.postes, a.rounds, a.vr || 0,
          ...(hasCert ? [r1(a.meters), r1(a.metersCert)] : [r1(a.meters)]),
          a.postesMetrage > 0 ? r1(met / a.postesMetrage) : null, // postes au mètre (jamais un poste de creusement divers seul)
          r1(hasCert ? a.anfoCert : a.anfo),
          met > 0 ? r2((hasCert ? a.ratioAnfoCert : a.ratioAnfo) / met) : null,
          r1(hasCert ? a.tovexCert : a.tovex),
          met > 0 ? r2((hasCert ? a.ratioTovexCert : a.ratioTovex) / met) : null,
          Math.round(hasCert ? a.amorcesCert : a.amorces), a.rounds + a.vr > 0 ? r1((hasCert ? a.amorcesCert : a.amorces) / (a.rounds + a.vr)) : null,
          ...(hasCert ? [a.provisional > 0.05 ? r1(a.provisional) : null] : []),
        ],
      };
    }),
  };

  // ── CHEFS ──
  const chefs = withRole(s => s.chef.postes).sort(roleComparator('chef', hasCert)!);
  const chefSheet: RhExcelSheet = {
    key: 'chef', title: 'Chefs',
    columns: [
      { header: 'Postes dirigés', width: 11, kind: 'num' },
      ...(hasCert
        ? [{ header: 'Forage déclaré (m)', width: 13, kind: 'num1' as const }, { header: 'Forage certifié (m)', width: 13, kind: 'num1' as const }]
        : [{ header: 'Forage réalisé (m)', width: 13, kind: 'num1' as const }]),
      { header: 'Forage prévu (m)', width: 13, kind: 'num1' },
      { header: 'Réalisation (%)', width: 12, kind: 'pct' },
      { header: 'Déblayage (m³)', width: 12, kind: 'num1' },
      { header: hasCert ? 'Rendement certifié par secteur' : 'Rendement par secteur', width: 36, kind: 'text' },
      { header: "Inter-postes d'extraction", width: 13, kind: 'num' },
    ],
    barColumn: hasCert ? 2 : 1,
    rows: chefs.map(s => {
      const c = s.chef;
      const met = hasCert ? c.metersCert : c.meters;
      const secs = Object.entries(c.bySector)
        .sort((a, b) => (hasCert ? b[1].metersCert - a[1].metersCert : b[1].meters - a[1].meters))
        .map(([sec, v]) => `${sec} : ${r1(hasCert ? v.metersCert : v.meters)} m${v.planned > 0 ? `/${r1(v.planned)}` : ''}`)
        .join('  ·  ');
      return {
        matricule: s.matricule, name: nameOf(s.matricule, employees),
        cells: [
          c.postes, ...(hasCert ? [r1(c.meters), r1(c.metersCert)] : [r1(c.meters)]), r1(c.planned),
          pct(met, c.planned) === null ? null : Math.round(pct(met, c.planned)!),
          r1(c.volume), secs || '—', s.interposteChef || 0,
        ],
      };
    }),
    note: "Rendement secteur par secteur : un chef envoyé sur un autre secteur y est crédité de son forage.",
  };

  // ── BOULONNAGE ET TRAVAUX ANNEXES ── (sondage T28 et ancrage à part du minage et du boulonnage)
  const boul = withRole(s => s.boulonnage.postes + s.annexes.postes).sort((a, b) => b.boulonnage.bolts - a.boulonnage.bolts || b.annexes.sondageMeters - a.annexes.sondageMeters);
  const boulSheet: RhExcelSheet = {
    key: 'boulonnage', title: 'Boulonnage et annexes',
    columns: [
      { header: 'Postes boulonnage', width: 11, kind: 'num' },
      { header: 'Boulons posés', width: 12, kind: 'num' },
      { header: 'Boulons prévus', width: 12, kind: 'num' },
      { header: 'Réalisation (%)', width: 12, kind: 'pct' },
      { header: 'Grillage (m²)', width: 11, kind: 'num1' },
      { header: 'Postes autres annexes', width: 12, kind: 'num' },
      { header: 'Mètres de sondage T28', width: 13, kind: 'num1' },
      { header: "Trous d'ancrage", width: 11, kind: 'num' },
    ],
    barColumn: 1,
    rows: boul.map(s => {
      const b = s.boulonnage;
      const ax = s.annexes;
      return {
        matricule: s.matricule, name: nameOf(s.matricule, employees),
        cells: [b.postes, Math.round(b.bolts), b.plannedBolts > 0 ? Math.round(b.plannedBolts) : null,
          pct(b.bolts, b.plannedBolts) === null ? null : Math.round(pct(b.bolts, b.plannedBolts)!), b.grillage > 0 ? r1(b.grillage) : null,
          ax.postes > 0 ? ax.postes : null, ax.sondageMeters > 0 ? r1(ax.sondageMeters) : null, ax.anchorHoles > 0 ? Math.round(ax.anchorHoles) : null],
      };
    }),
    note: "Les mètres de sondage T28 et les trous d'ancrage sont comptés à part : jamais dans les mètres forés du minage.",
  };

  // ── CONDUCTEURS D'ENGINS ──
  const cond = withRole(s => s.conducteur.postes).sort((a, b) => b.conducteur.volume - a.conducteur.volume);
  const condSheet: RhExcelSheet = {
    key: 'conducteur', title: "Conducteurs d'engins",
    columns: [
      { header: 'Postes', width: 9, kind: 'num' },
      { header: 'Volume déblayé (m³)', width: 15, kind: 'num1' },
      { header: 'Godets', width: 9, kind: 'num' },
      { header: 'Volume/poste (m³)', width: 14, kind: 'num1' },
      { header: 'Engins conduits', width: 26, kind: 'text' },
    ],
    barColumn: 1,
    rows: cond.map(s => {
      const c = s.conducteur;
      return {
        matricule: s.matricule, name: nameOf(s.matricule, employees),
        cells: [c.postes, r1(c.volume), Math.round(c.godets), c.postes > 0 ? r1(c.volume / c.postes) : null,
          Object.keys(c.engines).join(', ') || '—'],
      };
    }),
  };

  // ── EXTRACTION ──
  const extr = withRole(s => s.extraction.postes).sort((a, b) => (pct(b.extraction.wagons, b.extraction.target) ?? -1) - (pct(a.extraction.wagons, a.extraction.target) ?? -1));
  const extrSheet: RhExcelSheet = {
    key: 'extraction', title: 'Extraction',
    columns: [
      { header: 'Postes', width: 9, kind: 'num' },
      { header: 'Treuilliste', width: 9, kind: 'num' },
      { header: 'Équipier', width: 9, kind: 'num' },
      { header: "Wagons de l'équipe", width: 13, kind: 'num' },
      { header: 'Objectif', width: 10, kind: 'num' },
      { header: 'Taux (%)', width: 10, kind: 'pct' },
      { header: 'Inter-postes', width: 11, kind: 'num' },
    ],
    barColumn: 3,
    rows: extr.map(s => {
      const e = s.extraction;
      return {
        matricule: s.matricule, name: nameOf(s.matricule, employees),
        cells: [e.postes, e.asTreuilliste, e.asEquipier, Math.round(e.wagons), e.target > 0 ? Math.round(e.target) : null,
          pct(e.wagons, e.target) === null ? null : Math.round(pct(e.wagons, e.target)!), e.interposte || 0],
      };
    }),
  };

  // ── MAINTENANCE ──
  const maint = withRole(s => s.maintenance.postes).sort((a, b) => b.maintenance.hours - a.maintenance.hours);
  const maintSheet: RhExcelSheet = {
    key: 'maintenance', title: 'Maintenance',
    columns: [
      { header: 'Postes', width: 9, kind: 'num' },
      { header: 'Heures', width: 10, kind: 'num1' },
      { header: 'Heures/poste', width: 11, kind: 'num1' },
      { header: 'Engins suivis', width: 26, kind: 'text' },
    ],
    barColumn: 1,
    rows: maint.map(s => {
      const m = s.maintenance;
      return {
        matricule: s.matricule, name: nameOf(s.matricule, employees),
        cells: [m.postes, r1(m.hours), m.postes > 0 ? r1(m.hours / m.postes) : null, Object.keys(m.engines).join(', ') || '—'],
      };
    }),
  };

  // ── BOUTEFEUX ──
  const bf = withRole(s => s.boutefeu.postes).sort((a, b) => b.boutefeu.postes - a.boutefeu.postes);
  const bfSheet: RhExcelSheet = {
    key: 'boutefeu', title: 'Boutefeux',
    columns: [
      { header: 'Postes', width: 9, kind: 'num' },
      { header: 'Secteurs alimentés', width: 30, kind: 'text' },
    ],
    barColumn: 0,
    rows: bf.map(s => ({
      matricule: s.matricule, name: nameOf(s.matricule, employees),
      cells: [s.boutefeu.postes, Object.keys(s.boutefeu.sectors).join(', ') || '—'],
    })),
  };

  // ── PRÉSENCES (tous les postes travaillés, toutes activités) ──
  const presRows = people.filter(s => s.postes > 0).sort((a, b) => b.postes - a.postes).map(s => ({
    matricule: s.matricule, name: nameOf(s.matricule, employees),
    cells: [s.postes, s.days, s.mineur.postes, s.aide.postes, s.boulonnage.postes, s.conducteur.postes, s.extraction.postes, s.maintenance.postes, s.chef.postes, s.boutefeu.postes] as (string | number | null)[],
  }));
  const presSheet: RhExcelSheet = {
    key: 'presences', title: 'Présences',
    columns: [
      { header: 'Postes travaillés', width: 12, kind: 'num' },
      { header: 'Jours', width: 9, kind: 'num' },
      { header: 'Forage', width: 9, kind: 'num' },
      { header: 'Aide', width: 8, kind: 'num' },
      { header: 'Boulonnage', width: 10, kind: 'num' },
      { header: 'Déblayage', width: 10, kind: 'num' },
      { header: 'Extraction', width: 10, kind: 'num' },
      { header: 'Maintenance', width: 11, kind: 'num' },
      { header: 'Chef', width: 8, kind: 'num' },
      { header: 'Boutefeu', width: 9, kind: 'num' },
    ],
    barColumn: 0,
    rows: presRows,
    note: "Un poste compte une fois par personne et par jour, quelle que soit l'activité (forage, boulonnage, déblayage, extraction, maintenance, chef, boutefeu).",
  };

  const sheets = [chefSheet, minerSheet, aideSheet, boulSheet, condSheet, extrSheet, maintSheet, bfSheet, presSheet]
    .filter(sh => sh.rows.length > 0);

  // ── VUE D'ENSEMBLE ──
  const activePeople = people.filter(s => s.postes > 0).length;
  const totalMeters = people.reduce((t, s) => t + s.mineur.meters, 0);
  const totalMetersCert = people.reduce((t, s) => t + s.mineur.metersCert, 0);
  const totalPostes = people.reduce((t, s) => t + s.postes, 0);
  const kpis = [
    { label: 'Effectif actif', value: String(activePeople) },
    { label: 'Postes travaillés', value: String(totalPostes) },
    { label: 'Mètres forés (déclarés)', value: `${r1(totalMeters)} m` },
    ...(hasCert ? [{ label: 'Mètres forés (certifiés)', value: `${r1(totalMetersCert)} m` }] : []),
  ];

  const fmtMeters = (v: number) => `${r1(v)} m`;
  const topMeters = (sheetKey: string, f: (s: RhPersonStats) => number, unit: (v: number) => string, pool: RhPersonStats[]) =>
    ({ label: sheetKey, sheetKey, entries: [...pool].sort((a, b) => f(b) - f(a)).slice(0, 3).map(s => ({ name: nameOf(s.matricule, employees), value: unit(f(s)) })) });
  const tops: RhExcelTop[] = [];
  // Chefs classés sur la réalisation du prévu (même règle que l'écran) : on affiche donc le % ET les mètres.
  if (chefs.length) tops.push({ label: 'Chefs', sheetKey: 'Chefs', entries: chefs.slice(0, 3).map(s => {
    const m = hasCert ? s.chef.metersCert : s.chef.meters;
    const p = pct(m, s.chef.planned);
    return { name: nameOf(s.matricule, employees), value: `${p === null ? '—' : `${Math.round(p)} % du prévu`} · ${fmtMeters(m)}` };
  }) });
  if (miners.length) tops.push({ label: 'Mineurs', sheetKey: 'Mineurs', entries: miners.slice(0, 3).map(s => ({ name: nameOf(s.matricule, employees), value: fmtMeters(hasCert ? s.mineur.metersCert : s.mineur.meters) })) });
  if (aides.length) tops.push({ label: 'Aide-mineurs', sheetKey: 'Aide-mineurs', entries: aides.slice(0, 3).map(s => ({ name: nameOf(s.matricule, employees), value: fmtMeters(hasCert ? s.aide.metersCert : s.aide.meters) })) });
  if (cond.length) tops.push(topMeters('Conducteurs', s => s.conducteur.volume, v => `${r1(v)} m³`, cond));
  if (boul.length) tops.push(topMeters('Boulonnage', s => s.boulonnage.bolts, v => `${Math.round(v)} boulons`, boul));

  return { periodLabel, hasCert, kpis, tops, sheets };
}
