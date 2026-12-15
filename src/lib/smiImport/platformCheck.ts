/**
 * REPRISE SMI — contrôle des totaux « comme la plateforme les affichera ».
 *
 * Les registres construits (ou relus dans la base après l'import) passent dans les VRAIES fonctions de calcul des
 * pages (Tableau de bord, Comparatif secteurs, Chantiers, Volées ratées, Espace DT, Travaux annexes, Dossier RH) ;
 * chaque résultat est comparé au fichier SMI : par mois, par secteur, par chantier, par personne et sur les 5 mois.
 * Utilisé par le test de bout en bout (`scripts/smi-import-test.ts`) et par la page d'import (aperçu et contrôle final).
 *
 * Porte du métrage (décision de Yahya) : un creusement divers n'a jamais de mètres, ni réalisés ni planifiés (payé au
 * devis). Les attendus « comme la plateforme » appliquent donc la même règle au fichier ; les mètres de creusement
 * divers du fichier sont contrôlés à part (ils sont bien dans les registres, prêts pour l'outil de report, qui les
 * replace sur l'avancement : les totaux du fichier sont alors retrouvés exactement).
 */
import { summarizeDay } from '../daySummaries';
import { computeSectorAggregates, normalizeSectorName, recordSectorOf } from '../sectorAggregates';
import { computeChantierRealMeterage } from '../chantierProgress';
import { buildFailedBlastRegistry } from '../failedBlasts';
import { collectBlastRows, totalsOf as blastTotalsOf } from '../blastReview';
import { totalsOfMinage } from '../consolidatedReport';
import { annexTotals } from '../annexReport';
import { computeRh } from '../rhDossier';
import { planningIdForProductionDate } from '../plannedMeterage';
import { addToBarTotals, addToTypeTotals, advanceOf, isVolee, type BarTotalsMap, type BarType, type TypeTotals } from '../operationTypes';
import { typeBreakdown } from '../typeBreakdown';
import { SMI_MONTHS, SMI_MONTH_LABELS, SMI_SECTORS, type ParsedSmi, type SmiMonth, type SmiRow } from './parseSmi';

export interface CheckLine { group: string; label: string; expected: number; actual: number; ok: boolean }
export interface CheckReport { lines: CheckLine[]; ok: boolean }

const r6 = (n: number) => Math.round((Number(n) || 0) * 1e6) / 1e6;
const POSTES = ['poste1', 'poste2', 'poste3'] as const;

export interface PlatformDocs {
  registers: Array<{ id: string; data: any }>;
  plannings: Array<{ id: string; data: any }>;
  chantiers: Array<{ id: string; data: any }>;
}

export function checkPlatformTotals(parsed: ParsedSmi, docs: PlatformDocs): CheckReport {
  const lines: CheckLine[] = [];
  const add = (group: string, label: string, expected: number, actual: number) => {
    const e = r6(expected), a = r6(actual);
    lines.push({ group, label, expected: e, actual: a, ok: Math.abs(e - a) < 1e-6 });
  };
  const chantiers = docs.chantiers.map(c => ({ id: c.id, ...c.data }));
  const regs = docs.registers.map(r => ({ id: r.id, ...r.data }));
  const sheets = new Map(docs.plannings.map(p => [p.id, { id: p.id, ...p.data }]));
  const regsOf = (m?: SmiMonth) => regs.filter(r => !m || String(r.date).startsWith(m));
  const aligned = (m?: SmiMonth) => regsOf(m).map(r => ({
    prodDate: r.date, planDate: planningIdForProductionDate(r.date), prodDoc: r, planDoc: sheets.get(planningIdForProductionDate(r.date)) || null,
  }));
  const rowsOf = (m?: SmiMonth, pred: (r: SmiRow) => boolean = () => true) => parsed.rows.filter(r => (!m || r.month === m) && pred(r));
  const sum = (rows: SmiRow[], k: keyof SmiRow) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  const isMin = (r: SmiRow) => r.famille === 'Minage';
  // Porte du métrage : mètres d'une ligne tels que la plateforme les compte (0 pour un creusement divers)
  const isDF = (r: SmiRow) => isMin(r) && r.operation === 'Creusement divers';
  const met = (r: SmiRow) => (isDF(r) ? 0 : (Number(r.rendement) || 0));
  const sumMet = (rows: SmiRow[]) => rows.reduce((t, r) => t + met(r), 0);
  const dfMetersOf = (rows: SmiRow[]) => rows.filter(r => isDF(r) && r.statut !== 'Raté').reduce((t, r) => t + (Number(r.rendement) || 0), 0);
  const rawDfMetersOfDocs = (ds: any[]) => ds.flatMap(d => POSTES.flatMap(p => d.postes?.[p]?.minage || []))
    .filter((row: any) => (row?.reel?.advanceType) === 'Creusement divers' && row?.reel?.volee_ratee !== true)
    .reduce((t: number, row: any) => t + (Number(row?.reel?.realMeterage) || 0), 0);
  const minageRowsOfDocs = (ds: any[]) => ds.flatMap(d => POSTES.flatMap(p => d.postes?.[p]?.minage || []));

  for (const m of [...SMI_MONTHS, undefined] as Array<SmiMonth | undefined>) {
    const label = m ? SMI_MONTH_LABELS[m] : '5 mois';
    const file = m ? parsed.fileTotals.byMonth[m] : parsed.fileTotals.byMonth.period;
    // Tableau de bord / Rapport journalier (daySummaries)
    const days = aligned(m).map(d => summarizeDay(d as any));
    const sMet = days.reduce((s, d) => s + d.totalMeterageRealised, 0);
    const sPlan = days.reduce((s, d) => s + d.totalMeteragePlanned, 0);
    const sRounds = days.reduce((s, d) => s + d.totalRounds, 0);
    const ann = annexTotals(regsOf(m));
    add(`Mois — ${label}`, 'Mètres de minage (tableau de bord)', sumMet(rowsOf(m, isMin)), sMet);
    // Creusements divers du fichier : bien présents dans les registres (à reporter), jamais comptés par la plateforme
    add(`Mois — ${label}`, 'Mètres de creusement divers du fichier (payés au devis, à reporter)', dfMetersOf(rowsOf(m)), rawDfMetersOfDocs(regsOf(m)));
    // Planifié (décision de Yahya) : 1 volée prévue par ligne de minage × avancée de sa barre (Administration) ; jamais pour un creusement divers
    const planExp = sum(rowsOf(m, r => isMin(r) && !isDF(r)).map(r => ({ ...r, adv: advanceOf(r.barre as BarType) })) as any, 'adv' as any);
    add(`Mois — ${label}`, 'Métrage prévu (tableau de bord) = volées prévues × avancée de la barre', planExp, sPlan);
    // Détail par type d'avancement et par barre (jamais mélangés) : planifié, réalisé, volées, ratées
    const tb = typeBreakdown(regsOf(m));
    for (const type of ['Avancement', 'Cheminée', 'Creusement divers'] as const) {
      const fr = rowsOf(m, r => isMin(r) && r.operation === type);
      const t = tb.types.find(x => x.type === type);
      add(`Type ${type} — ${label}`, 'Volées prévues', fr.length, t?.plannedRounds ?? 0);
      add(`Type ${type} — ${label}`, 'Métrage prévu (m)', fr.reduce((s, r) => s + (isDF(r) ? 0 : advanceOf(r.barre as BarType)), 0), t?.plannedMeters ?? 0);
      add(`Type ${type} — ${label}`, 'Volées réalisées', fr.filter(r => r.volee).length, t?.realRounds ?? 0);
      add(`Type ${type} — ${label}`, 'Métrage réalisé (m)', sumMet(fr.filter(r => r.statut !== 'Raté')), t?.realMeters ?? 0);
      add(`Type ${type} — ${label}`, 'Volées ratées', fr.filter(r => r.statut === 'Raté').length, t?.ratees ?? 0);
    }
    add(`Mois — ${label}`, 'Métrage réalisé du minage (détail par type)', sumMet(rowsOf(m, isMin)), tb.total.realMeters);
    const sondFile = rowsOf(m, r => r.operation === 'Sondage T28');
    add(`Mois — ${label}`, 'Sondages T28 (mètres réalisés)', sum(sondFile.filter(r => r.statut !== 'Raté'), 'rendement'), tb.sondage.meters);
    add(`Mois — ${label}`, 'Sondages T28 (lignes)', sondFile.length, tb.sondage.lines);
    add(`Mois — ${label}`, 'Sondages T28 (sondages différents)', new Set(sondFile.map(r => r.sondageNo)).size, tb.sondage.sondages);
    add(`Mois — ${label}`, 'Volées', rowsOf(m, r => isMin(r) && r.volee).length, sRounds);
    add(`Mois — ${label}`, 'Rendement total = minage + sondage T28 (fichier SMI, hors creusements divers)', file.rendement - dfMetersOf(rowsOf(m)), sMet + ann.sondageMeters);
    add(`Mois — ${label}`, 'ANFO (kg)', file.anfo, days.reduce((s, d) => s + d.totalAnfo, 0) + ann.anfo);
    add(`Mois — ${label}`, 'Tovex (kg)', file.tovex, days.reduce((s, d) => s + d.totalTovex, 0) + ann.tovex);
    add(`Mois — ${label}`, 'Amorces', file.amorces, days.reduce((s, d) => s + d.totalAmorces, 0) + ann.amorces);
    // Registre consolidé (totaux de minage, trous)
    const cons = totalsOfMinage(minageRowsOfDocs(regsOf(m)));
    add(`Mois — ${label}`, 'Trous (minage + boulons + ancrage)', file.trous, cons.holes + ann.boltHoles + ann.anchorHoles);
    add(`Mois — ${label}`, 'Mètres de minage (registre consolidé)', sMet, cons.meterage);
    // Travaux annexes
    add(`Mois — ${label}`, 'Boulons', file.boulons, ann.bolts);
    add(`Mois — ${label}`, 'Grillage (m²)', file.grillage, ann.grillageM2);
    add(`Mois — ${label}`, 'Mètres de sondage T28', sum(rowsOf(m, r => r.operation === 'Sondage T28'), 'rendement'), ann.sondageMeters);
    // Volées ratées (page Volées ratées)
    const reg = buildFailedBlastRegistry({ productionDocs: regsOf(m), declarations: [], chantiers });
    add(`Mois — ${label}`, 'Volées ratées de minage', rowsOf(m, r => isMin(r) && r.statut === 'Raté').length, reg.entries.length);
    // Espace DT — tirs (blastReview)
    const blast = blastTotalsOf(collectBlastRows(regsOf(m).map(d => ({ date: d.date, doc: d })), { chantiers, theoOf: () => null, nameOf: (x) => x }));
    add(`Mois — ${label}`, 'Mètres de minage (Espace DT, tirs)', sMet, blast.meters);
    add(`Mois — ${label}`, 'Amorces du minage (Espace DT, tirs)', sum(rowsOf(m, isMin), 'amorces'), blast.amorces);
    add(`Mois — ${label}`, 'ANFO du minage (Espace DT, tirs)', sum(rowsOf(m, isMin), 'anfo'), blast.anfo);

    // Par secteur (Comparatif secteurs)
    const sec = computeSectorAggregates(aligned(m) as any, chantiers);
    for (const s of SMI_SECTORS) {
      const fs = m ? parsed.fileTotals.bySector[s][m] : parsed.fileTotals.bySector[s].period;
      const agg = sec.sectors.find(x => x.name === s)!;
      const annS = annexTotals(regsOf(m), { rowFilter: (row) => normalizeSectorName(recordSectorOf(row, chantiers)) === s });
      add(`Secteur ${s} — ${label}`, 'Rendement total = minage + sondage (hors creusements divers)', fs.rendement - dfMetersOf(rowsOf(m, r => r.sector === s)), agg.realMet + annS.sondageMeters);
      add(`Secteur ${s} — ${label}`, 'ANFO (kg)', fs.anfo, agg.anfo + annS.anfo);
      add(`Secteur ${s} — ${label}`, 'Tovex (kg)', fs.tovex, agg.tovex + annS.tovex);
      add(`Secteur ${s} — ${label}`, 'Boulons', fs.boulons, annS.bolts);
      add(`Secteur ${s} — ${label}`, 'Grillage (m²)', fs.grillage, annS.grillageM2);
      add(`Secteur ${s} — ${label}`, 'Volées', rowsOf(m, r => isMin(r) && r.volee && r.sector === s).length, agg.realRounds);
    }
  }

  // Par chantier (page Chantiers)
  for (const c of chantiers) {
    const expected = sumMet(parsed.rows.filter(r => isMin(r) && r.ouvrage === c.name && r.statut !== 'Raté'));
    add('Chantiers', c.name, expected, computeChantierRealMeterage(regs, c as any, chantiers as any));
  }

  // Par barre et par type d'avancement (volées réalisées seulement)
  const expBar: BarTotalsMap = {}; const expType: TypeTotals = {};
  parsed.rows.filter(r => isMin(r) && r.volee).forEach(r => { addToBarTotals(expBar, r.barre, r.rendement, 1); addToTypeTotals(expType, r.operation as any, r.rendement, 1); });
  const actBar: BarTotalsMap = {}; const actType: TypeTotals = {};
  minageRowsOfDocs(regs).forEach((row: any) => {
    const reel = row.reel || {};
    if (!isVolee(reel)) return;
    addToBarTotals(actBar, reel.barType, reel.realMeterage, reel.realRounds);
    addToTypeTotals(actType, reel.advanceType, reel.realMeterage, reel.realRounds);
  });
  Object.keys(expBar).forEach(b => { add('Par barre', `${b} — mètres`, (expBar as any)[b].meters, (actBar as any)[b]?.meters || 0); add('Par barre', `${b} — volées`, (expBar as any)[b].rounds, (actBar as any)[b]?.rounds || 0); });
  Object.keys(expType).forEach(t => { add('Par type', `${t} — mètres`, (expType as any)[t].meters, (actType as any)[t]?.meters || 0); add('Par type', `${t} — volées`, (expType as any)[t].rounds, (actType as any)[t]?.rounds || 0); });

  // Par barre (moyennes : volées réalisées avec des mètres) et par type, calculés par la plateforme
  const consAll = totalsOfMinage(minageRowsOfDocs(regs));
  const expBarAvg: BarTotalsMap = {};
  parsed.rows.filter(r => isMin(r) && r.volee && met(r) > 0).forEach(r => addToBarTotals(expBarAvg, r.barre, r.rendement, 1));
  Object.keys(expBarAvg).forEach(b => {
    add('Moyennes par barre (registre consolidé)', `${b} — mètres`, (expBarAvg as any)[b].meters, (consAll.byBar as any)[b]?.meters || 0);
    add('Moyennes par barre (registre consolidé)', `${b} — volées`, (expBarAvg as any)[b].rounds, (consAll.byBar as any)[b]?.rounds || 0);
  });
  add('Moyennes par barre (registre consolidé)', 'Aucune barre en trop', Object.keys(expBarAvg).length, Object.keys(consAll.byBar).length);
  const secAll = computeSectorAggregates(aligned() as any, chantiers).sectors;
  const expTypeAll: TypeTotals = {};
  parsed.rows.filter(r => isMin(r) && r.statut !== 'Raté').forEach(r => addToTypeTotals(expTypeAll, r.operation as any, met(r), r.volee ? 1 : 0));
  Object.keys(expTypeAll).forEach(t => {
    const actM = secAll.reduce((s, x) => s + ((x.byType as any)[t]?.meters || 0), 0);
    const actR = secAll.reduce((s, x) => s + ((x.byType as any)[t]?.rounds || 0), 0);
    add('Par type (comparatif secteurs)', `${t} — mètres`, (expTypeAll as any)[t].meters, actM);
    add('Par type (comparatif secteurs)', `${t} — volées`, (expTypeAll as any)[t].rounds, actR);
  });

  // Par personne (Dossier RH) : mètres de minage et volées du mineur, mètres de sondage à part
  const rh = computeRh(regs, { chantiers, planningSheets: [], wagonsTargetFor: () => 0 }).people;
  const people = new Set(parsed.rows.flatMap(r => [r.mineur?.matricule]).filter(Boolean) as string[]);
  people.forEach(mat => {
    const mine = parsed.rows.filter(r => isMin(r) && r.mineur?.matricule === mat);
    const st: any = rh.get(mat);
    add('Dossier RH (mineur)', `${mat} — mètres de minage`, sumMet(mine.filter(r => r.statut !== 'Raté')), st?.mineur?.meters ?? 0);
    add('Dossier RH (mineur)', `${mat} — volées`, mine.filter(r => r.volee).length, st?.mineur?.rounds ?? 0);
  });
  // Sondage T28 et ancrage : à part, par personne (mineur ou aide de la ligne)
  const annexPeople = new Set(parsed.rows.filter(r => r.famille === 'Travaux annexes').flatMap(r => [r.mineur?.matricule, r.aide?.matricule]).filter(Boolean) as string[]);
  annexPeople.forEach(mat => {
    const rows = parsed.rows.filter(r => (r.mineur?.matricule === mat || r.aide?.matricule === mat));
    const st: any = rh.get(mat);
    add('Dossier RH (annexes)', `${mat} — mètres de sondage`, sum(rows.filter(r => r.operation === 'Sondage T28' && r.statut !== 'Raté'), 'rendement'), st?.annexes?.sondageMeters ?? 0);
    add('Dossier RH (annexes)', `${mat} — trous d'ancrage`, sum(rows.filter(r => r.operation === "Trou d'ancrage"), 'trous'), st?.annexes?.anchorHoles ?? 0);
    add('Dossier RH (annexes)', `${mat} — boulons`, sum(rows.filter(r => r.operation === 'Boulonnage' || r.operation === 'Soutènement'), 'boulons'), st?.boulonnage?.bolts ?? 0);
  });

  return { lines, ok: lines.every(l => l.ok) };
}
