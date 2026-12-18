import { useMemo } from 'react';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { readWagonsTarget, docDateOf } from '../lib/wagonsTarget';
import { countsInYieldAverage } from '../lib/yieldClassification';
import { addToBarTotals, barOfRow, type BarTotalsMap } from '../lib/operationTypes';
import type { AdvanceSettings } from '../lib/plannedMeterage';
import { findChantierForRow } from '../lib/chantierProgress';
import { countedRealMeters, countsInMeterRatios } from '../lib/meterageGate';
import { minageChantierOf } from '../lib/minageDuplicates';
import { calculateChiefStats } from '../lib/rhCalculations';
import { chiefsOfPost } from '../lib/rhDossier';
import { computeSectorAggregates, recordSectorOf } from '../lib/sectorAggregates';
import { buildAlignedDays, type AlignedDay } from '../lib/alignedDays';
import { serverMiningDayStr } from '../lib/serverClock';

/* Calcul des classements de la période (mineurs, conducteurs, chefs de poste, chantiers, équipes d'extraction, secteurs).
   Un seul calcul, utilisé par le tableau « Classements » de la page Analyse et par le podium de l'Espace DT. */

export interface LeaderboardsInput {
  allProductionDocs: any[];
  allPlanningSheets: any[];
  chantiers: any[];
  employees: any[];
  reportType: 'day' | 'month';
  filterDate: string;
  filterMonth: string;
  /** Jours d'analyse calculés par l'appelant (même règle partout : période de clôture, passé seulement). */
  alignedDays?: AlignedDay[];
  /** Avancées 1,8 m / 2,4 m de l'Administration (pour recalculer un prévu absent). */
  advances?: AdvanceSettings | null;
}

const POSTES = ['poste1', 'poste2', 'poste3'] as const;

export function useLeaderboards({
  allProductionDocs, allPlanningSheets, chantiers, employees,
  reportType, filterDate, filterMonth, alignedDays: alignedDaysProp, advances
}: LeaderboardsInput) {
  const { wagonsTargetForRegister } = usePlatformSettings();

  const getPersonnelName = (matricule: string) => {
    if (!matricule) return '—';
    const match = employees.find(e => e.matricule?.toUpperCase() === matricule.toUpperCase());
    return match ? `${match.nom} ${match.prenom}` : matricule;
  };

  const getChantierName = (id: string) => {
    if (!id) return '—';
    if (id.startsWith('stock_')) return id.replace('stock_', 'STOCK : ').toUpperCase();
    const match = chantiers.find(c => c.id === id);
    return match ? match.name : id;
  };

  // Jours d'analyse : fournis par le tableau de bord, sinon calculés avec la même règle
  const alignedDays: AlignedDay[] = useMemo(
    () => alignedDaysProp ?? buildAlignedDays({
      reportType, filterDate, filterMonth,
      productionDocs: allProductionDocs, planningSheets: allPlanningSheets,
      todayStr: serverMiningDayStr()
    }),
    [alignedDaysProp, reportType, filterDate, filterMonth, allProductionDocs, allPlanningSheets]
  );

  const leaderboards = useMemo(() => {
    type Miner = { matricule: string; name: string; meters: number; rounds: number; anfo: number; ratioAnfo: number; tovex: number; shifts: Set<string>; m18: number; r18: number; m24: number; r24: number; byBar: BarTotalsMap };
    type Driver = { matricule: string; name: string; volume: number; godets: number; shifts: Set<string> };
    type Chantier = { id: string; name: string; sector: string; meters: number; volume: number; rounds: number };
    type Crew = { key: string; treuilliste: string; equipiers: string[]; wagonsActual: number; wagonsTarget: number; postes: number };

    const minerData: Record<string, Miner> = {};
    const driverData: Record<string, Driver> = {};
    const chantierProgress: Record<string, Chantier> = {};
    const crewData: Record<string, Crew> = {};
    const chiefMatricules = new Set<string>();
    const chiefNames: Record<string, string> = {};
    const prodDocs: any[] = [];

    const chantierEntry = (rowChantierId: string | undefined, names: Array<string | undefined>, date: string, secName: string): Chantier | null => {
      if (!rowChantierId) return null;
      const matched = findChantierForRow(chantiers as Array<{ id: string; name?: string; sector?: string }>, rowChantierId, names, date);
      const key = matched?.id || rowChantierId;
      if (!chantierProgress[key]) {
        chantierProgress[key] = { id: key, name: getChantierName(key), sector: matched?.sector || secName, meters: 0, volume: 0, rounds: 0 };
      }
      return chantierProgress[key];
    };

    alignedDays.forEach(({ prodDate, prodDoc }) => {
      if (!prodDoc) return;
      prodDocs.push(prodDoc);
      const date = docDateOf(prodDoc) || prodDate;

      POSTES.forEach(pKey => {
        const postObj = prodDoc.postes?.[pKey] || {};
        const shiftKey = `${date}|${pKey}`;

        // Chefs présents sur ce poste (chef de poste, second, chefs de secteur) — règle des Dossiers RH
        const addChief = (mat: unknown, name?: string) => {
          if (typeof mat !== 'string' || !mat.trim()) return;
          const m = mat.trim().toUpperCase();
          chiefMatricules.add(m);
          if (name && !chiefNames[m]) chiefNames[m] = name;
        };
        // Même règle que le Registre : chefs de secteur d'abord, « chef du poste » seulement sans chef de secteur
        const realChiefs = chiefsOfPost(postObj);
        Object.values(postObj.sectorChefs || {}).forEach((sc: any) => {
          if (realChiefs.has(String(sc?.chiefMatricule || '').trim().toUpperCase())) addChief(sc?.chiefMatricule, sc?.chiefName);
        });
        if (realChiefs.has(String(postObj.chiefMatricule || '').trim().toUpperCase())) addChief(postObj.chiefMatricule, postObj.chiefName);
        realChiefs.forEach((_scope, m) => addChief(m));

        // Minage : mineurs et chantiers
        (postObj.minage || []).forEach((row: any) => {
          const r = row.reel || row || {};
          const plan = row.plan || {};
          const secName = recordSectorOf(row, chantiers);
          // Porte du métrage : un creusement divers (payé au devis) vaut 0 m et son ANFO reste hors du kg/m
          const meters = countedRealMeters(row);
          const rounds = Number(r.realRounds || 0);
          const anfo = Number(r.anfo || 0);
          const inRatio = countsInMeterRatios(row);
          const tovex = Number(r.tovex || 0);

          if (r.minerMatricule) {
            const mat = String(r.minerMatricule).toUpperCase().trim();
            if (!minerData[mat]) {
              minerData[mat] = { matricule: mat, name: getPersonnelName(mat), meters: 0, rounds: 0, anfo: 0, ratioAnfo: 0, tovex: 0, shifts: new Set<string>(), m18: 0, r18: 0, m24: 0, r24: 0, byBar: {} };
            }
            const m = minerData[mat];
            m.meters += meters;
            m.rounds += rounds;
            m.anfo += anfo;
            if (inRatio) m.ratioAnfo += anfo;
            m.tovex += tovex;
            m.shifts.add(shiftKey);
            // Cumul par barre : 1,8 m et 2,4 m ne sont jamais mélangées dans une moyenne ; seules les volées réalisées comptent
            if (countsInYieldAverage(meters, rounds, r.volee_ratee)) {
              const bar = barOfRow(row);
              if (bar === '2.4m') { m.m24 += meters; m.r24 += rounds; }
              else if (bar === '1.8m') { m.m18 += meters; m.r18 += rounds; }
              addToBarTotals(m.byBar, bar, meters, rounds);
            }
          }

          // Règle n°13 (Yahya) : toujours le chantier des réalisations (une ligne vidée ne crée pas de fiche à 0 m)
          const cIdMinage = minageChantierOf(row);
          const entry = cIdMinage ? chantierEntry(cIdMinage, [row.chantierName, r.chantierName], date, secName) : null;
          if (entry) { entry.meters += meters; entry.rounds += rounds; }
        });

        // Déblayage : conducteurs et chantiers
        (postObj.deblayage || []).forEach((row: any) => {
          const r = row.reel || row || {};
          const plan = row.plan || {};
          const secName = recordSectorOf(row, chantiers);
          const vol = Number(r.volumeEstimated || 0);
          const godets = Number(r.godets || 0);

          if (r.driverMatricule) {
            const mat = String(r.driverMatricule).toUpperCase().trim();
            if (!driverData[mat]) {
              driverData[mat] = { matricule: mat, name: getPersonnelName(mat), volume: 0, godets: 0, shifts: new Set<string>() };
            }
            driverData[mat].volume += vol;
            driverData[mat].godets += godets;
            driverData[mat].shifts.add(shiftKey);
          }

          const entry = chantierEntry(r.chantierId || plan.chantierId || row.chantierId, [row.chantierName, r.chantierName], date, secName);
          if (entry) entry.volume += vol;
        });

        // Extraction : équipes (treuilliste + équipiers)
        (postObj.extraction || []).forEach((row: any) => {
          const r = row.reel || row || {};
          const plan = row.plan || {};
          const treuilliste = r.treuilliste || r.treuilliste1;
          if (!treuilliste) return;
          const wAct = Number(r.wagonsActual || 0);
          const equipiers = [r.equipier1, r.equipier2, r.equipier3, r.equipier4].map(e => String(e ?? '').trim()).filter(Boolean);
          // Même règle que les KPI : un objectif de wagons n'existe que pour une vraie équipe (treuilliste + au moins un équipier).
          const wTarget = equipiers.length >= 1
            ? (readWagonsTarget(plan.wagonsTarget) ?? readWagonsTarget(r.wagonsTarget) ?? wagonsTargetForRegister(docDateOf(prodDoc)))
            : 0;
          // Une équipe = un treuilliste + l'ensemble de ses équipiers (casse et ordre sans importance).
          const crewKey = `${String(treuilliste).toUpperCase().trim()}_${equipiers.map(e => e.toUpperCase()).sort().join('+')}`;
          if (!crewData[crewKey]) {
            crewData[crewKey] = {
              key: crewKey,
              treuilliste,
              equipiers,
              wagonsActual: 0, wagonsTarget: 0, postes: 0
            };
          }
          crewData[crewKey].wagonsActual += wAct;
          crewData[crewKey].wagonsTarget += wTarget;
          crewData[crewKey].postes += 1;
        });
      });
    });

    // Classés par la mesure principale (aucun « score » à pondération arbitraire)
    const miners = Object.values(minerData).map(m => {
      // ANFO seul : Tovex et amorces ne sont jamais additionnés à l'ANFO
      return {
        ...m,
        shiftsCount: m.shifts.size,
        anfoTotal: m.anfo,
        anfoPerMeter: m.meters > 0 ? m.ratioAnfo / m.meters : 0 // kg/m, sans l'ANFO des creusements divers
      };
    }).sort((a, b) => b.meters - a.meters || b.rounds - a.rounds);

    const drivers = Object.values(driverData).map(d => ({
      ...d,
      shiftsCount: d.shifts.size,
      avgVolumePerGodet: d.godets > 0 ? d.volume / d.godets : 0
    })).sort((a, b) => b.volume - a.volume || b.godets - a.godets);

    // Chefs : mêmes calculs que le Dossier RH (postes dirigés, forage sous sa direction, prévu de la veille)
    const chiefs = Array.from(chiefMatricules).map(mat => {
      const st = calculateChiefStats(mat, prodDocs, allPlanningSheets, advances, chantiers);
      return { ...st, name: getPersonnelName(mat) !== mat ? getPersonnelName(mat) : (chiefNames[mat] || mat) };
    }).sort((a, b) => {
      const ra = a.metersAchievementRate, rb = b.metersAchievementRate;
      if (ra === null && rb !== null) return 1;
      if (ra !== null && rb === null) return -1;
      if (ra !== null && rb !== null && rb !== ra) return rb - ra;
      return b.totalMetersUnderManagement - a.totalMetersUnderManagement;
    });

    const totalMeters = Object.values(chantierProgress).reduce((acc, c) => acc + c.meters, 0);
    const chantiersList = Object.values(chantierProgress).map(ch => ({
      ...ch,
      share: totalMeters > 0 ? (ch.meters / totalMeters) * 100 : 0
    })).sort((a, b) => b.meters - a.meters || b.volume - a.volume);

    const crews = Object.values(crewData).map(cr => ({
      ...cr,
      rate: cr.wagonsTarget > 0 ? (cr.wagonsActual / cr.wagonsTarget) * 100 : null as number | null,
      wagonsPerPoste: cr.postes > 0 ? cr.wagonsActual / cr.postes : 0
    })).sort((a, b) => {
      if (a.rate === null && b.rate !== null) return 1;
      if (a.rate !== null && b.rate === null) return -1;
      if (a.rate !== null && b.rate !== null && b.rate !== a.rate) return b.rate - a.rate;
      return b.wagonsActual - a.wagonsActual;
    });

    const { sectors, bure } = computeSectorAggregates(alignedDays, chantiers, advances);
    return { miners, drivers, chiefs, chantiersList, crews, sectors, bure };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alignedDays, chantiers, employees, allPlanningSheets, advances, wagonsTargetForRegister]);

  return { leaderboards, alignedDays, getPersonnelName };
}
