import React, { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { classifyYield, barLabel, YIELD_THRESHOLDS, formatYieldByBarText } from '../lib/yieldClassification';
import { YieldByBar } from './YieldByBar';
import { HardHat, Search, Printer, CalendarRange, ChevronDown, X, FileSpreadsheet } from 'lucide-react';
import { toFixedFr, fmtNum, fmtGrillage } from '../lib/formatNumber';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { serverNow } from '../lib/serverClock';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { monthKeyForDate, type ClosuresMap } from '../lib/closurePeriods';
import { buildCertifier } from '../lib/certification';
import { theoreticalAnfoOfRow } from '../lib/theoreticalAnfo';
import { EXPLOSIFS_ECART_TOLERANCE_PCT } from '../lib/explosifsDeviation';
import type { AdvanceSettings } from '../lib/plannedMeterage';
import { RED_BELOW_PCT } from '../lib/operationalAlerts';
import {
  PRESENCE_POSTES, PRESENCE_POSTE_LABELS, PRESENCE_TRACKING_START,
  detectPresenceGapsForDoc, isPresenceTracked, plannedPeopleOfPoste, presenceCauseById,
  type PresenceGap,
} from '../lib/planPresence';
import {
  computeRh, rolesOf, rankInRole, teamOfRole, pctOf, perRound, registerDateOf,
  RH_ROLE_LABELS, RH_POSTE_LABELS, ROLE_RANK_KEY,
  type RhOptions, type RhPersonStats, type RhRole, type RhJournalEntry,
} from '../lib/rhDossier';
import type { RhPrintData, RhPrintSection } from '../lib/rhDossierPrint';
import excellenceLogoImg from '../assets/images/excellence_logo.png';

// Fiche « personnel » telle qu'enregistrée dans Firestore (nom / prénom / fonction)
interface Employee {
  id: string;
  matricule: string;
  nom?: string;
  prenom?: string;
  fonction?: string;
  status?: string;
}

interface RHDossiersPremiumProps {
  employees: Employee[];
  /** Registres de production SCELLÉS (tout l'historique). */
  allProductionDocs: any[];
  allPlanningSheets: any[];
  chantiers?: any[];
  advances?: AdvanceSettings | null;
  closures?: ClosuresMap;
  /** Attachements (géomètre + consommation réelle) de tous les mois : base de la certification. Vide = tout au déclaré. */
  attachements?: any[];
  /** Registres de la période choisie en haut de page (mêmes jours que toute l'Analyse). */
  periodDocs?: any[];
  periodLabel?: string;
}

// Libellés des fonctions (mêmes identifiants que la page Administration)
const FONCTION_LABELS: Record<string, string> = {
  RESPONSABLE_CHANTIER: 'Responsable de chantiers',
  SECRETAIRE_CHANTIER: 'Secrétaire de chantiers',
  MAGASINIER: 'Magasinier',
  CHEF: 'Chef de poste',
  BOUTEFEU: 'Boutefeu',
  MINEUR: 'Mineur',
  TREUILLISTE: 'Treuilliste',
  CONDUCTEUR_ENGIN: "Conducteur d'engins",
  MECANICIEN: 'Mécanicien',
  AIDE_MINEUR: 'Aide-mineur',
  CHAUDRONNIER: 'Chaudronnier',
  ELECTRICIEN: 'Électricien',
  OUVRIER: 'Ouvrier',
  POMPISTE: 'Pompiste'
};

const normMat = (v: unknown): string => (typeof v === 'string' ? v.trim().toUpperCase() : '');
const dateFr = (iso: string) => iso.split('-').reverse().join('/');
const dayLong = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  if (isNaN(d.getTime())) return dateFr(iso);
  const s = format(d, 'EEEE d MMMM yyyy', { locale: fr });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  if (!y || !m) return key;
  const s = format(new Date(y, m - 1, 1), 'MMMM yyyy', { locale: fr });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const pctTxt = (p: number | null) => (p === null ? '—' : `${toFixedFr(p, 0)} %`);
const toneOf = (p: number | null): 'ok' | 'warn' | 'bad' | 'none' => (p === null ? 'none' : p >= 100 ? 'ok' : p >= RED_BELOW_PCT ? 'warn' : 'bad');
const TONE_TEXT = { ok: 'text-emerald-700', warn: 'text-[#9C7A2B]', bad: 'text-rose-700', none: 'text-slate-900' } as const;
const ordinal = (n: number) => (n === 1 ? '1er' : `${n}ᵉ`);
const plural = (n: number, w: string, ws = `${w}s`) => `${fmtNum(n, 0)} ${n > 1 ? ws : w}`;
const topEntries = (rec: Record<string, number>) => Object.entries(rec).sort((a, b) => b[1] - a[1]);

type Scope = { kind: 'page' } | { kind: 'all' } | { kind: 'month'; key: string };

interface Tile { label: string; value: string; note?: string; tone?: keyof typeof TONE_TEXT; noteBad?: boolean; node?: React.ReactNode }
/** Comparaison visuelle à l'ensemble du rôle (mêmes chiffres que la ligne « Ensemble des … »). */
interface Compare { label: string; me: number; team: number; unit: string; decimals: number }
interface RoleBlock {
  role: RhRole; title: string; tiles: Tile[]; chips?: Array<[string, number]>; chipsLabel?: string; bench: string[];
  /** Indices des tuiles reprises dans la bande de synthèse (chiffres lus en premier). */
  headline?: number[];
  rank?: { rank: number; total: number; key: string };
  compare?: Compare[];
}
/** Chiffres clés de chaque rôle pour la bande de synthèse (indices dans `tiles`). */
const HEADLINE: Partial<Record<RhRole, number[]>> = {
  mineur: [2, 3, 1], aide: [2, 3], boulonnage: [1, 3], conducteur: [1, 3], extraction: [1, 3], maintenance: [1], chef: [1, 3], boutefeu: [0, 1],
};
const finish = (b: RoleBlock, rk: { rank: number; total: number } | null, compare: Compare[]): RoleBlock => ({
  ...b,
  headline: (HEADLINE[b.role] || []).filter(i => i < b.tiles.length),
  rank: rk && ROLE_RANK_KEY[b.role] && rk.total > 1 ? { ...rk, key: ROLE_RANK_KEY[b.role] as string } : undefined,
  compare: compare.filter(c => isFinite(c.me) && isFinite(c.team) && (c.me > 0 || c.team > 0)),
});

/** Tuiles et repères d'un rôle (les mêmes chiffres servent à l'écran et à la fiche PDF). */
function buildRoleBlock(role: RhRole, s: RhPersonStats, team: Map<string, RhPersonStats>, cert: boolean): RoleBlock {
  const t = teamOfRole(team, role);
  const rk = rankInRole(team, role, s.matricule, cert);
  const rankLine = rk && ROLE_RANK_KEY[role] && rk.total > 1 ? `Rang : ${ordinal(rk.rank)} sur ${rk.total} (${ROLE_RANK_KEY[role]})` : '';
  const bench: string[] = [];
  const tiles: Tile[] = [];
  const cmp: Compare[] = [];
  const done = (b: RoleBlock) => finish(b, rk, cmp);
  switch (role) {
    case 'mineur': {
      const mi = s.mineur;
      const met = cert ? mi.metersCert : mi.meters;
      const anfo = cert ? mi.anfoCert : mi.anfo, tov = cert ? mi.tovexCert : mi.tovex, amo = cert ? mi.amorcesCert : mi.amorces;
      // Ratios « par mètre » : explosifs des seules lignes comptées au mètre (jamais un creusement divers)
      const rAnfo = cert ? mi.ratioAnfoCert : mi.ratioAnfo, rTov = cert ? mi.ratioTovexCert : mi.ratioTovex;
      const m18 = cert ? mi.m18Cert : mi.m18, m24 = cert ? mi.m24Cert : mi.m24;
      const kAnfo = cert ? mi.knownAnfoCert : mi.knownAnfo;
      const ecartTheo = mi.theo > 0 ? ((kAnfo - mi.theo) / mi.theo) * 100 : null;
      tiles.push(
        { label: 'Postes au forage', value: fmtNum(mi.postes, 0) },
        { label: 'Volées tirées', value: fmtNum(mi.rounds, 0), note: mi.vr > 0 ? plural(mi.vr, 'volée ratée', 'volées ratées') : 'aucune volée ratée', noteBad: mi.vr > 0 },
        { label: cert ? 'Mètres certifiés' : 'Mètres forés', value: `${fmtNum(met, 1)} m`, note: cert ? `déclaré ${fmtNum(mi.meters, 1)} m${mi.provisional > 0.05 ? ` · ${fmtNum(mi.provisional, 1)} m provisoires` : ''}` : undefined },
        { label: 'Rendement par barre', value: formatYieldByBarText({ meterage18: m18, rounds18: mi.r18, meterage24: m24, rounds24: mi.r24, byBar: cert ? mi.byBarCert : mi.byBar }), node: <YieldByBar byBar={cert ? mi.byBarCert : mi.byBar} meterage18={m18} rounds18={mi.r18} meterage24={m24} rounds24={mi.r24} size="sm" showCount={false} /> },
        { label: cert ? 'ANFO certifié' : 'ANFO', value: `${fmtNum(anfo, 1)} kg`, note: met > 0 ? `${toFixedFr(rAnfo / met, 2)} kg/m${cert ? ` · déclaré ${fmtNum(mi.anfo, 1)} kg` : ''}` : undefined },
        { label: 'Écart au théorique', value: ecartTheo === null ? '—' : `${ecartTheo > 0 ? '+' : ''}${toFixedFr(ecartTheo, 0)} %`, tone: ecartTheo === null ? 'none' : Math.abs(ecartTheo) <= EXPLOSIFS_ECART_TOLERANCE_PCT ? 'ok' : 'bad', note: mi.theo > 0 ? `théorique ${fmtNum(mi.theo, 1)} kg` : 'gabarit inconnu' },
        { label: cert ? 'Tovex certifié' : 'Tovex', value: `${fmtNum(tov, 2)} kg`, note: met > 0 ? `${toFixedFr(rTov / met, 2)} kg/m` : undefined },
        { label: cert ? 'Amorces certifiées' : 'Amorces', value: fmtNum(amo, 0), note: mi.rounds + mi.vr > 0 ? `${toFixedFr(amo / (mi.rounds + mi.vr), 1)} par volée${mi.vr > 0 ? ' (ratées comprises)' : ''}` : undefined },
      );
      if (t.count > 1) {
        const yt = formatYieldByBarText({ meterage18: cert ? t.m18Cert : t.m18, rounds18: t.r18, meterage24: cert ? t.m24Cert : t.m24, rounds24: t.r24, byBar: cert ? t.byBarCert : t.byBar }, { withCount: false });
        const tm = cert ? t.minerMetersCert : t.minerMeters, ta = cert ? t.minerRatioAnfoCert : t.minerRatioAnfo;
        bench.push(`Ensemble des ${t.count} mineurs : ${yt}${tm > 0 ? ` · ${toFixedFr(ta / tm, 2)} kg/m ANFO` : ''}`);
        const tm18 = cert ? t.m18Cert : t.m18, tm24 = cert ? t.m24Cert : t.m24;
        if (mi.r18 > 0 && t.r18 > 0) cmp.push({ label: 'Rendement 1,8 m', me: m18 / mi.r18, team: tm18 / t.r18, unit: 'm/volée', decimals: 2 });
        if (mi.r24 > 0 && t.r24 > 0) cmp.push({ label: 'Rendement 2,4 m', me: m24 / mi.r24, team: tm24 / t.r24, unit: 'm/volée', decimals: 2 });
        if (met > 0 && tm > 0) cmp.push({ label: 'ANFO au mètre', me: rAnfo / met, team: ta / tm, unit: 'kg/m', decimals: 2 });
      }
      break;
    }
    case 'aide': {
      const a = s.aide;
      const amet = cert ? a.metersCert : a.meters;
      const aanfo = cert ? a.anfoCert : a.anfo;
      const rAnfoAide = cert ? a.ratioAnfoCert : a.ratioAnfo, rTovAide = cert ? a.ratioTovexCert : a.ratioTovex;
      tiles.push(
        { label: 'Postes en aide', value: fmtNum(a.postes, 0) },
        { label: 'Volées assistées', value: fmtNum(a.rounds, 0), note: a.vr > 0 ? plural(a.vr, 'volée ratée', 'volées ratées') : undefined, noteBad: a.vr > 0 },
        { label: cert ? 'Mètres certifiés' : 'Mètres assistés', value: `${fmtNum(amet, 1)} m`, note: cert ? `déclaré ${fmtNum(a.meters, 1)} m${a.provisional > 0.05 ? ` · ${fmtNum(a.provisional, 1)} m provisoires` : ''}` : undefined },
        // Postes au mètre seulement : un poste passé en creusement divers (payé au devis) ne fait pas baisser ce ratio
        { label: 'Mètres par poste', value: a.postesMetrage > 0 ? `${toFixedFr(amet / a.postesMetrage, 1)} m` : '—',
          note: a.postesDF > 0 ? `sur ${fmtNum(a.postesMetrage, 0)} postes au mètre · ${plural(a.postesDF, 'poste en creusement divers', 'postes en creusement divers')}` : undefined },
        { label: cert ? 'ANFO certifié' : 'ANFO assisté', value: `${fmtNum(aanfo, 1)} kg`, note: amet > 0 ? `${toFixedFr(rAnfoAide / amet, 2)} kg/m` : undefined },
        { label: cert ? 'Tovex certifié' : 'Tovex', value: `${fmtNum(cert ? a.tovexCert : a.tovex, 2)} kg`, note: amet > 0 ? `${toFixedFr(rTovAide / amet, 2)} kg/m` : undefined },
        { label: cert ? 'Amorces certifiées' : 'Amorces', value: fmtNum(cert ? a.amorcesCert : a.amorces, 0), note: a.rounds + a.vr > 0 ? `${toFixedFr((cert ? a.amorcesCert : a.amorces) / (a.rounds + a.vr), 1)} par volée${a.vr > 0 ? ' (ratées comprises)' : ''}` : undefined },
      );
      if (t.count > 1 && t.aidePostesMetrage > 0) {
        bench.push(`Ensemble des ${t.count} aides : ${toFixedFr((cert ? t.aideMetersCert : t.aideMeters) / t.aidePostesMetrage, 1)} m par poste`);
        if (a.postesMetrage > 0) cmp.push({ label: 'Mètres par poste', me: amet / a.postesMetrage, team: (cert ? t.aideMetersCert : t.aideMeters) / t.aidePostesMetrage, unit: 'm', decimals: 1 });
      }
      break;
    }
    case 'boulonnage': {
      const b = s.boulonnage;
      const r = pctOf(b.bolts, b.plannedBolts);
      if (b.postes > 0) tiles.push(
        { label: 'Postes au boulonnage', value: fmtNum(b.postes, 0) },
        { label: 'Boulons posés', value: fmtNum(b.bolts, 0) },
        { label: 'Boulons prévus', value: b.plannedBolts > 0 ? fmtNum(b.plannedBolts, 0) : '—' },
        { label: 'Réalisation', value: pctTxt(r), tone: toneOf(r) },
      );
      if (b.grillage > 0) tiles.push({ label: 'Grillage posé', value: `${fmtGrillage(b.grillage)} m²` });
      // Autres travaux annexes, toujours à part du minage (jamais dans les mètres forés ni les volées)
      const ax = s.annexes;
      if (ax.postes > 0) tiles.push({ label: 'Postes aux autres travaux annexes', value: fmtNum(ax.postes, 0) });
      if (ax.sondageMeters > 0) tiles.push({ label: 'Mètres de sondage T28', value: `${fmtNum(ax.sondageMeters, 1)} m`, note: 'à part du métrage de minage' });
      if (ax.anchorHoles > 0) tiles.push({ label: "Trous d'ancrage", value: fmtNum(ax.anchorHoles, 0) });
      if (t.count > 1) {
        const tr = pctOf(t.bolts, t.plannedBolts);
        if (tr !== null) {
          bench.push(`Ensemble des ${t.count} agents au boulonnage : ${pctTxt(tr)} des boulons prévus`);
          if (r !== null) cmp.push({ label: 'Boulons prévus réalisés', me: r, team: tr, unit: '%', decimals: 0 });
        }
      }
      break;
    }
    case 'conducteur': {
      const c = s.conducteur;
      tiles.push(
        { label: 'Postes au déblayage', value: fmtNum(c.postes, 0) },
        { label: 'Volume déblayé', value: `${fmtNum(c.volume, 1)} m³` },
        { label: 'Godets chargés', value: fmtNum(c.godets, 0) },
        { label: 'Volume par poste', value: c.postes > 0 ? `${toFixedFr(c.volume / c.postes, 1)} m³` : '—' },
      );
      if (t.count > 1 && t.postes > 0) {
        bench.push(`Ensemble des ${t.count} conducteurs : ${toFixedFr(t.volume / t.postes, 1)} m³ par poste`);
        if (c.postes > 0) cmp.push({ label: 'Volume par poste', me: c.volume / c.postes, team: t.volume / t.postes, unit: 'm³', decimals: 1 });
      }
      const eng = topEntries(c.engines);
      if (eng.length) return done({ role, title: RH_ROLE_LABELS[role], tiles, bench: rankLine ? [...bench, rankLine] : bench, chips: eng, chipsLabel: 'Engins conduits (lignes de déblayage)' });
      break;
    }
    case 'extraction': {
      const e = s.extraction;
      const r = pctOf(e.wagons, e.target);
      tiles.push(
        { label: "Postes à l'extraction", value: fmtNum(e.postes, 0), note: [e.asTreuilliste ? `${e.asTreuilliste} comme treuilliste` : '', e.asEquipier ? `${e.asEquipier} comme équipier` : ''].filter(Boolean).join(' · ') },
        { label: 'Wagons de son équipe', value: fmtNum(e.wagons, 0) },
        { label: 'Objectif', value: e.target > 0 ? fmtNum(e.target, 0) : '—' },
        { label: "Taux de l'objectif", value: pctTxt(r), tone: toneOf(r) },
        // Décision de Yahya (18/12) : a travaillé l'inter-poste (+2 h après son poste)
        { label: 'Inter-postes travaillés', value: `${fmtNum(e.interposte || 0, 0)} poste${(e.interposte || 0) > 1 ? 's' : ''}` },
      );
      if (t.count > 1) {
        const tr = pctOf(t.wagons, t.target);
        if (tr !== null) {
          bench.push(`Ensemble des postes d'extraction : ${pctTxt(tr)} de l'objectif`);
          if (r !== null) cmp.push({ label: "Taux de l'objectif", me: r, team: tr, unit: '%', decimals: 0 });
        }
      }
      break;
    }
    case 'maintenance': {
      const m = s.maintenance;
      tiles.push(
        { label: 'Postes en maintenance', value: fmtNum(m.postes, 0) },
        { label: 'Heures déclarées', value: `${fmtNum(m.hours, 1)} h` },
        { label: 'Heures par poste', value: m.postes > 0 ? `${toFixedFr(m.hours / m.postes, 1)} h` : '—' },
      );
      const eng = topEntries(m.engines);
      if (eng.length) return done({ role, title: RH_ROLE_LABELS[role], tiles, bench, chips: eng, chipsLabel: 'Engins suivis (interventions)' });
      break;
    }
    case 'chef': {
      const c = s.chef;
      const cmet = cert ? c.metersCert : c.meters;
      const r = pctOf(cmet, c.planned);
      tiles.push(
        { label: 'Postes dirigés', value: fmtNum(c.postes, 0) },
        { label: cert ? 'Forage certifié' : 'Forage réalisé', value: `${fmtNum(cmet, 1)} m`, note: cert ? `déclaré ${fmtNum(c.meters, 1)} m` : undefined },
        { label: 'Forage prévu', value: c.planned > 0 ? `${fmtNum(c.planned, 1)} m` : '—' },
        { label: 'Réalisation du prévu', value: pctTxt(r), tone: toneOf(r) },
        { label: 'Volume déblayé', value: `${fmtNum(c.volume, 1)} m³` },
        // Décision de Yahya (18/12) : combien de fois un chef a travaillé comme mineur (remplacement d'un mineur)
        { label: "Inter-postes d'extraction (chef resté)", value: `${fmtNum(s.interposteChef || 0, 0)} poste${(s.interposteChef || 0) > 1 ? 's' : ''}` },
        { label: 'Postes travaillés comme mineur', value: `${fmtNum(s.mineur.postes, 0)} poste${s.mineur.postes > 1 ? 's' : ''}`, note: s.mineur.postes > 0 ? 'détail dans le journal' : undefined },
      );
      if (t.count > 1) {
        const tr = pctOf(cert ? t.chefMetersCert : t.chefMeters, t.chefPlanned);
        if (tr !== null) {
          bench.push(`Ensemble des ${t.count} chefs : ${pctTxt(tr)} du forage prévu`);
          if (r !== null) cmp.push({ label: 'Forage prévu réalisé', me: r, team: tr, unit: '%', decimals: 0 });
        }
      }
      // Rendement secteur par secteur : « Rendement sur Imiter Est : X m ».
      const secByMeters = Object.entries(c.bySector)
        .sort((a2, b2) => (cert ? b2[1].metersCert - a2[1].metersCert : b2[1].meters - a2[1].meters))
        .map(([sec, v]) => [`${sec} : ${fmtNum(cert ? v.metersCert : v.meters, 1)} m${v.planned > 0 ? ` / ${fmtNum(v.planned, 1)} m prévus` : ''}`, v.postes] as [string, number]);
      return done({ role, title: RH_ROLE_LABELS[role], tiles, bench: rankLine ? [...bench, rankLine] : bench, chips: secByMeters, chipsLabel: cert ? 'Rendement certifié par secteur' : 'Rendement par secteur' });
    }
    case 'boutefeu': {
      const b = s.boutefeu;
      const nbSect = Object.keys(b.sectors).length;
      tiles.push(
        { label: "Postes d'alimentation", value: fmtNum(b.postes, 0) },
        { label: 'Secteurs alimentés', value: fmtNum(nbSect, 0), note: 'détail jour par jour dans le journal' },
      );
      return done({ role, title: RH_ROLE_LABELS[role], tiles, bench, chips: topEntries(b.sectors), chipsLabel: 'Secteurs alimentés (postes)' });
    }
  }
  if (rankLine) bench.push(rankLine);
  return done({ role, title: RH_ROLE_LABELS[role], tiles, bench });
}

/** Constats chiffrés, sans appréciation inventée : seuls les seuils validés servent de critère. */
function buildInsights(s: RhPersonStats | null, presence: PresenceSummary | null, cert = false) {
  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const notes: string[] = [];
  if (s) {
    if (s.mineur.postes > 0) {
      ([['1.8m', cert ? s.mineur.m18Cert : s.mineur.m18, s.mineur.r18], ['2.4m', cert ? s.mineur.m24Cert : s.mineur.m24, s.mineur.r24]] as const).forEach(([bar, m, r]) => {
        if (r <= 0) return;
        const avg = m / r;
        const thr = YIELD_THRESHOLDS[bar];
        const lvl = classifyYield(avg, bar);
        if (lvl === 'performant') strengths.push(`Barre ${barLabel(bar)} : ${toFixedFr(avg, 2)} m/volée, performant (≥ ${fmtNum(thr.performant, 2)} m).`);
        else if (lvl === 'acceptable') notes.push(`Barre ${barLabel(bar)} : ${toFixedFr(avg, 2)} m/volée, acceptable (entre ${fmtNum(thr.faible, 2)} m et ${fmtNum(thr.performant, 2)} m).`);
        else weaknesses.push(`Barre ${barLabel(bar)} : ${toFixedFr(avg, 2)} m/volée, faible (≤ ${fmtNum(thr.faible, 2)} m).`);
      });
      if (s.mineur.vr > 0) notes.push(`${plural(s.mineur.vr, 'volée ratée', 'volées ratées')} sur ses lignes de forage (voir le journal).`);
    }
    if (s.aide.vr > 0) notes.push(`${plural(s.aide.vr, 'volée ratée', 'volées ratées')} sur les lignes où il était aide-mineur.`);
    const rated: Array<[string, number | null]> = [
      ['Forage prévu sur les postes dirigés', s.chef.postes > 0 ? pctOf(cert ? s.chef.metersCert : s.chef.meters, s.chef.planned) : null],
      ["Objectif de wagons de ses postes d'extraction", s.extraction.postes > 0 ? pctOf(s.extraction.wagons, s.extraction.target) : null],
      ['Boulons prévus', s.boulonnage.postes > 0 ? pctOf(s.boulonnage.bolts, s.boulonnage.plannedBolts) : null],
    ];
    rated.forEach(([what, r]) => {
      if (r === null) return;
      const txt = `${what} : ${pctTxt(r)} réalisés.`;
      if (r >= 100) strengths.push(txt); else if (r >= RED_BELOW_PCT) notes.push(txt); else weaknesses.push(txt);
    });
  }
  if (presence) {
    if (presence.imputable > 0) weaknesses.push(`${plural(presence.imputable, 'absence imputable', 'absences imputables')} au planning (absence non justifiée ou retard).`);
    if (presence.withoutCause > 0) notes.push(`${plural(presence.withoutCause, 'absence', 'absences')} du réalisé sans cause enregistrée (page Explications).`);
    if (presence.planned > 0 && presence.absences === 0) strengths.push(`Présent à tous ses postes planifiés (${presence.planned}).`);
    if (presence.replacements > 0) strengths.push(`A remplacé un collègue absent ${plural(presence.replacements, 'fois', 'fois')}.`);
  }
  return { strengths, weaknesses, notes };
}

interface PresenceSummary { planned: number; done: number; absences: number; imputable: number; nonImputable: number; withoutCause: number; replacements: number; gaps: PresenceGap[] }

/** Colonnes de l'évolution mois par mois, selon le rôle principal. */
function monthColumns(role: RhRole | undefined, cert = false): { headers: string[]; cells: (s: RhPersonStats) => string[]; key: ((s: RhPersonStats) => number | null) | null; keyLabel: string } {
  switch (role) {
    case 'mineur': return {
      headers: ['Volées', 'V.R', cert ? 'Mètres cert.' : 'Mètres', '1,8 m', '2,4 m', 'ANFO kg/m'],
      cells: s => {
        // ANFO au mètre : ANFO des seules lignes comptées au mètre (jamais un creusement divers)
        const m = cert ? s.mineur.metersCert : s.mineur.meters, a = cert ? s.mineur.ratioAnfoCert : s.mineur.ratioAnfo;
        const m18 = cert ? s.mineur.m18Cert : s.mineur.m18, m24 = cert ? s.mineur.m24Cert : s.mineur.m24;
        return [fmtNum(s.mineur.rounds, 0), fmtNum(s.mineur.vr, 0), fmtNum(m, 1),
          perRound(m18, s.mineur.r18) === null ? '—' : toFixedFr(perRound(m18, s.mineur.r18)!, 2),
          perRound(m24, s.mineur.r24) === null ? '—' : toFixedFr(perRound(m24, s.mineur.r24)!, 2),
          m > 0 ? toFixedFr(a / m, 2) : '—'];
      },
      key: s => (s.mineur.postes > 0 ? (cert ? s.mineur.metersCert : s.mineur.meters) : null), keyLabel: cert ? 'mètres certifiés' : 'mètres forés',
    };
    case 'aide': return {
      headers: ['Volées', 'V.R', cert ? 'Mètres cert.' : 'Mètres'],
      cells: s => [fmtNum(s.aide.rounds, 0), fmtNum(s.aide.vr, 0), fmtNum(cert ? s.aide.metersCert : s.aide.meters, 1)],
      key: s => (s.aide.postes > 0 ? (cert ? s.aide.metersCert : s.aide.meters) : null), keyLabel: cert ? 'mètres certifiés' : 'mètres assistés',
    };
    case 'boulonnage': return {
      headers: ['Boulons', 'Prévus', 'Taux'],
      cells: s => [fmtNum(s.boulonnage.bolts, 0), s.boulonnage.plannedBolts > 0 ? fmtNum(s.boulonnage.plannedBolts, 0) : '—', pctTxt(pctOf(s.boulonnage.bolts, s.boulonnage.plannedBolts))],
      key: s => (s.boulonnage.postes > 0 ? s.boulonnage.bolts : null), keyLabel: 'boulons posés',
    };
    case 'conducteur': return {
      headers: ['Volume m³', 'Godets', 'm³ / poste'],
      cells: s => [fmtNum(s.conducteur.volume, 1), fmtNum(s.conducteur.godets, 0), s.conducteur.postes > 0 ? toFixedFr(s.conducteur.volume / s.conducteur.postes, 1) : '—'],
      key: s => (s.conducteur.postes > 0 ? s.conducteur.volume : null), keyLabel: 'volume déblayé',
    };
    case 'extraction': return {
      headers: ['Wagons', 'Objectif', 'Taux'],
      cells: s => [fmtNum(s.extraction.wagons, 0), s.extraction.target > 0 ? fmtNum(s.extraction.target, 0) : '—', pctTxt(pctOf(s.extraction.wagons, s.extraction.target))],
      key: s => pctOf(s.extraction.wagons, s.extraction.target), keyLabel: "taux de l'objectif",
    };
    case 'maintenance': return {
      headers: ['Heures'],
      cells: s => [fmtNum(s.maintenance.hours, 1)],
      key: null, keyLabel: '',
    };
    case 'chef': return {
      headers: ['Dirigés', cert ? 'Certifié m' : 'Réalisé m', 'Prévu m', 'Taux'],
      cells: s => { const m = cert ? s.chef.metersCert : s.chef.meters; return [fmtNum(s.chef.postes, 0), fmtNum(m, 1), s.chef.planned > 0 ? fmtNum(s.chef.planned, 1) : '—', pctTxt(pctOf(m, s.chef.planned))]; },
      key: s => pctOf(cert ? s.chef.metersCert : s.chef.meters, s.chef.planned), keyLabel: 'réalisation du prévu',
    };
    case 'boutefeu': return {
      headers: ['Alimentation', 'Secteurs'],
      cells: s => [fmtNum(s.boutefeu.postes, 0), topEntries(s.boutefeu.sectors).map(([k, v]) => `${k} (${v})`).join(', ') || '—'],
      key: null, keyLabel: '',
    };
    default: return { headers: [], cells: () => [], key: null, keyLabel: '' };
  }
}

/** Évolution mensuelle : une valeur par mois actif, mois écrits sous chaque point, valeur au-dessus. */
const MonthTrend: React.FC<{ points: Array<{ label: string; value: number | null; text: string }>; label: string }> = ({ points, label }) => {
  const known = points.map((p, i) => ({ ...p, i })).filter(p => p.value !== null) as Array<{ label: string; value: number; text: string; i: number }>;
  if (known.length < 2) return null;
  const W = Math.max(320, points.length * 78), H = 96, padX = 28, top = 18, bottom = 22;
  const min = Math.min(...known.map(p => p.value)), max = Math.max(...known.map(p => p.value));
  const x = (i: number) => padX + (i / Math.max(1, points.length - 1)) * (W - padX * 2);
  const y = (v: number) => (max === min ? (top + H - bottom) / 2 : H - bottom - ((v - min) / (max - min)) * (H - bottom - top));
  const d = known.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  return (
    <div className="bg-white border border-[#EBDDB2] rounded-xl px-3 pt-2 pb-1 overflow-x-auto">
      <span className="text-[9.5px] font-bold text-[#9C8552]">{label}</span>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Évolution : ${label}`} className="block">
        <path d={`${d} L${x(known[known.length - 1].i).toFixed(1)},${H - bottom} L${x(known[0].i).toFixed(1)},${H - bottom} Z`} fill="#F6E7B8" opacity={0.45} />
        <path d={d} fill="none" stroke="#b8860b" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {known.map(p => (
          <g key={p.i}>
            <circle cx={x(p.i)} cy={y(p.value)} r={3.2} fill="#fff" stroke="#b8860b" strokeWidth={1.8} />
            <text x={x(p.i)} y={y(p.value) - 7} textAnchor="middle" fontSize={9.5} fontWeight={800} fill="#4A3A16" fontFamily="ui-monospace, monospace">{p.text}</text>
          </g>
        ))}
        {points.map((p, i) => <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize={9} fontWeight={700} fill="#9C8552">{p.label}</text>)}
      </svg>
    </div>
  );
};

/** Valeur de la personne face à l'ensemble du rôle : barre or = elle, trait foncé = ensemble. */
const CompareBar: React.FC<{ c: Compare }> = ({ c }) => {
  const scale = Math.max(c.me, c.team) * 1.15 || 1;
  const f = (v: number) => `${toFixedFr(v, c.decimals)}${c.unit === '%' ? ' %' : ` ${c.unit}`}`;
  return (
    <div className="grid grid-cols-[9.5rem_1fr_auto] items-center gap-3 text-[10.5px]">
      <span className="font-bold text-[#7C6A3E]">{c.label}</span>
      <div className="relative h-2 rounded-full bg-[#F3EBD3]">
        <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#b8860b] to-[#e0b83a]" style={{ width: `${(c.me / scale) * 100}%` }} />
        <div className="absolute -top-1 -bottom-1 w-0.5 rounded bg-[#3A3226]" style={{ left: `${(c.team / scale) * 100}%` }} title={`Ensemble : ${f(c.team)}`} />
      </div>
      <span className="font-mono whitespace-nowrap"><strong className="text-slate-900">{f(c.me)}</strong><span className="text-slate-500"> · ensemble {f(c.team)}</span></span>
    </div>
  );
};

const GRID_COLS: Record<number, string> = { 1: 'md:grid-cols-1', 2: 'md:grid-cols-2', 3: 'md:grid-cols-3', 4: 'md:grid-cols-4', 5: 'md:grid-cols-5', 6: 'md:grid-cols-6', 7: 'md:grid-cols-4', 8: 'md:grid-cols-4' };
/** Lundi de la semaine d'une date AAAA-MM-JJ (groupes du journal). */
const mondayOf = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };

export const RHDossiersPremium: React.FC<RHDossiersPremiumProps> = ({
  employees = [],
  allProductionDocs = [],
  allPlanningSheets = [],
  chantiers = [],
  advances = null,
  closures = {},
  attachements = [],
  periodDocs,
  periodLabel = 'Période choisie',
}) => {
  const { wagonsTargetForRegister } = usePlatformSettings();
  // Un agent peut être demandé par une autre page (podium) : son matricule est déposé dans la session.
  const [requestedMatricule] = useState<string>(() => {
    let wanted = '';
    try { wanted = sessionStorage.getItem('goto-rh-matricule') || ''; } catch { /* stockage indisponible */ }
    return (wanted || (window as any).__gotoRhMatricule || '').trim();
  });
  React.useEffect(() => {
    try { sessionStorage.removeItem('goto-rh-matricule'); } catch { /* stockage indisponible */ }
    delete (window as any).__gotoRhMatricule;
  }, []);
  const requestApplied = React.useRef(false);
  const [selectedMatricule, setSelectedMatricule] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [scope, setScope] = useState<Scope>({ kind: 'page' });
  const [journalShown, setJournalShown] = useState(12);
  const [failedOnly, setFailedOnly] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [xlsxBusy, setXlsxBusy] = useState(false);
  // Classeur Excel RH mensuel (toutes catégories) : mêmes chiffres que l'écran (team = computeRh).
  const exportRhExcel = async () => {
    if (xlsxBusy) return;
    setXlsxBusy(true);
    try {
      const [{ buildRhExcelData }, { buildRhWorkbook }, ExcelMod] = await Promise.all([
        import('../lib/rhExcelData'), import('../lib/rhExcelBuild'), import('exceljs'),
      ]);
      const ExcelJS = (ExcelMod as any).default || ExcelMod;
      const data = buildRhExcelData(team, employees as any, scopeLabel, certified);
      let logo: { buffer: ArrayBuffer; extension: 'png' | 'jpeg' } | null = null;
      try {
        const resp = await fetch(excellenceLogoImg);
        if (resp.ok) { const blob = await resp.blob(); logo = { buffer: await blob.arrayBuffer(), extension: blob.type.includes('jpeg') ? 'jpeg' : 'png' }; }
      } catch { /* logo optionnel */ }
      const wb = buildRhWorkbook(ExcelJS, data, logo);
      const buf = await wb.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = document.createElement('a');
      a.href = url; a.download = `Rapport_RH_${scopeLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } finally { setXlsxBusy(false); }
  };
  const [monthsShown, setMonthsShown] = useState(12);

  // Base de scores : « Déclaré » (registres) ou « Certifié » — métrage par les mesures géométriques (attachements), explosifs par la consommation réelle du mois.
  const [certified, setCertified] = useState(false);
  const hasAnyCert = useMemo(() => (attachements || []).some((a: any) => a?.certVersion), [attachements]);
  const certChantiers = useMemo(() => (chantiers || []).map((c: any) => ({ id: c.id, name: c.name, sector: c.sector, secteur: c.secteur, createdAt: c.createdAt, startDate: c.startDate, closedAt: c.closedAt })), [chantiers]);
  const certifier = useMemo(
    () => (certified ? buildCertifier({ docs: allProductionDocs, closures, chantiers: certChantiers, attachements }) : null),
    [certified, allProductionDocs, closures, certChantiers, attachements]
  );
  const opts: RhOptions = useMemo(() => ({
    chantiers: (chantiers || []).map((c: any) => ({ id: c.id, name: c.name, sector: c.sector })),
    planningSheets: allPlanningSheets,
    advances,
    wagonsTargetFor: (d: string) => wagonsTargetForRegister(d),
    certifier,
    theoOf: (row: any) => theoreticalAnfoOfRow(row, certChantiers),
  }), [chantiers, allPlanningSheets, advances, wagonsTargetForRegister, certifier, certChantiers]);
  const chantierName = React.useCallback((id: string) => opts.chantiers.find(c => c.id === id)?.name || '', [opts]);

  const monthOf = React.useCallback((doc: any) => monthKeyForDate(registerDateOf(doc), closures), [closures]);

  const scopeDocs = useMemo(() => {
    if (scope.kind === 'all') return allProductionDocs;
    if (scope.kind === 'month') return allProductionDocs.filter(d => monthOf(d) === scope.key);
    return periodDocs ?? allProductionDocs;
  }, [scope, allProductionDocs, periodDocs, monthOf]);
  const scopeDates = useMemo(() => new Set(scopeDocs.map(registerDateOf)), [scopeDocs]);
  const scopeLabel = scope.kind === 'all' ? "Tout l'historique" : scope.kind === 'month' ? monthLabel(scope.key) : periodLabel;

  // Tout le monde sur la période (repères d'équipe, rangs, nombre de postes dans la liste)
  const team = useMemo(() => computeRh(scopeDocs, opts).people, [scopeDocs, opts]);

  // Les agents avec leur nom complet et leur fonction lisibles (actifs d'abord, puis par nom)
  const people = useMemo(() => {
    return employees
      .map(emp => ({
        ...emp,
        displayName: `${emp.nom || ''} ${emp.prenom || ''}`.trim() || emp.matricule || emp.id,
        displayRole: FONCTION_LABELS[emp.fonction || ''] || emp.fonction || '—',
        isActive: (emp.status || 'actif') === 'actif'
      }))
      .sort((a, b) => (a.isActive === b.isActive ? a.displayName.localeCompare(b.displayName) : a.isActive ? -1 : 1));
  }, [employees]);

  const filteredEmployees = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return people.filter(emp => emp.displayName.toLowerCase().includes(q) || (emp.matricule || '').toLowerCase().includes(q) || emp.displayRole.toLowerCase().includes(q));
  }, [people, searchTerm]);

  React.useEffect(() => {
    if (people.length === 0) return;
    if (requestedMatricule && !requestApplied.current) {
      requestApplied.current = true;
      const wanted = requestedMatricule.toUpperCase();
      const match = people.find(emp => String(emp.matricule || '').trim().toUpperCase() === wanted);
      if (match) {
        setSelectedMatricule(match.matricule || match.id);
        window.setTimeout(() => { document.querySelector('[data-rh-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, 150);
        return;
      }
    }
    if (!selectedMatricule) setSelectedMatricule(people[0].matricule || people[0].id);
  }, [people, selectedMatricule, requestedMatricule]);

  const selectedEmployee = useMemo(() => people.find(emp => emp.matricule === selectedMatricule || emp.id === selectedMatricule), [people, selectedMatricule]);
  const mat = normMat(selectedEmployee?.matricule);
  React.useEffect(() => { setJournalShown(12); }, [mat, scope]);
  React.useEffect(() => { setMonthsShown(12); }, [mat]);

  const me: RhPersonStats | null = mat ? team.get(mat) || null : null;
  const journal: RhJournalEntry[] = useMemo(() => (mat ? computeRh(scopeDocs, opts, { only: mat, journalFor: mat }).journal : []), [scopeDocs, opts, mat]);

  // Mois par mois (tout l'historique), pour la personne choisie
  const months = useMemo(() => {
    if (!mat) return [] as Array<{ key: string; stats: RhPersonStats | null; dates: Set<string> }>;
    const byMonth = new Map<string, any[]>();
    allProductionDocs.forEach(d => { const k = monthOf(d); if (k) (byMonth.get(k) || byMonth.set(k, []).get(k)!).push(d); });
    return Array.from(byMonth.entries())
      .map(([key, docs]) => ({ key, stats: computeRh(docs, opts, { only: mat }).people.get(mat) || null, dates: new Set(docs.map(registerDateOf)) }))
      .sort((a, b) => b.key.localeCompare(a.key));
  }, [mat, allProductionDocs, opts, monthOf]);

  // ---- Respect de la planification (registres suivis) ----
  const [presenceCauses, setPresenceCauses] = useState<Record<string, any>>({});
  React.useEffect(() => {
    setPresenceCauses({});
    if (!mat) return;
    const unsub = onSnapshot(
      query(collection(db, 'non_realisation_explanations'), where('matricule', '==', mat)),
      (snap) => { const map: Record<string, any> = {}; snap.docs.forEach(d => { map[d.id] = d.data(); }); setPresenceCauses(map); },
      () => setPresenceCauses({}),
    );
    return () => unsub();
  }, [mat]);

  // Événements de planning de la personne (tout l'historique suivi), puis résumés par période
  const planEvents = useMemo(() => {
    const plannedDates: string[] = [];
    const replacementDates: string[] = [];
    const gaps: PresenceGap[] = [];
    if (!mat) return { plannedDates, replacementDates, gaps };
    allProductionDocs.forEach((d: any) => {
      const date = registerDateOf(d);
      if (!isPresenceTracked(date)) return;
      PRESENCE_POSTES.forEach(pk => {
        const post = d.postes?.[pk];
        if (!post) return;
        const plannedMap = plannedPeopleOfPoste(post, pk, { chantierName });
        if (plannedMap.has(mat)) plannedDates.push(date);
        plannedMap.forEach(p => { if (p.matricule !== mat && p.roles.some(r => r.replacedBy?.matricule === mat)) replacementDates.push(date); });
      });
      detectPresenceGapsForDoc({ ...d, date }, { chantierName }).forEach(g => { if (g.matricule === mat) gaps.push(g); });
    });
    gaps.sort((a, b) => b.date.localeCompare(a.date) || a.poste.localeCompare(b.poste));
    return { plannedDates, replacementDates, gaps };
  }, [mat, allProductionDocs, chantierName]);

  const summarizePresence = React.useCallback((dates: Set<string> | null): PresenceSummary => {
    const inP = (d: string) => !dates || dates.has(d);
    const gaps = planEvents.gaps.filter(g => inP(g.date));
    const planned = planEvents.plannedDates.filter(inP).length;
    let imputable = 0, nonImputable = 0, withoutCause = 0;
    gaps.forEach(g => {
      if (g.seenInPoste) { nonImputable++; return; }
      const c = presenceCauses[g.id];
      if (!c) { withoutCause++; return; }
      if (presenceCauseById(c.cause)?.imputable ?? c.imputable) imputable++; else nonImputable++;
    });
    return { planned, done: planned - gaps.length, absences: gaps.length, imputable, nonImputable, withoutCause, replacements: planEvents.replacementDates.filter(inP).length, gaps };
  }, [planEvents, presenceCauses]);

  const presence = useMemo(() => summarizePresence(scope.kind === 'all' ? null : scopeDates), [summarizePresence, scope, scopeDates]);
  const tracked = useMemo(() => Array.from(scopeDates).some(isPresenceTracked) || scope.kind === 'all', [scopeDates, scope]);

  const roles = rolesOf(me);
  const blocks = useMemo(() => (me ? rolesOf(me).map(r => buildRoleBlock(r, me, team, certified)) : []), [me, team, certified]);
  const insights = useMemo(() => {
    const ins = buildInsights(me, tracked ? presence : null, certified);
    // Plusieurs postes le même jour : possible (remplacement), mais à vérifier dans le registre
    const perDay = new Map<string, number>();
    journal.forEach(j => perDay.set(j.date, (perDay.get(j.date) || 0) + 1));
    const multi = Array.from(perDay.values()).filter(n => n > 1).length;
    if (multi > 0) ins.notes.push(`Inscrit dans plusieurs postes le même jour : ${plural(multi, 'jour')} (à vérifier dans le registre s'il ne s'agit pas d'un remplacement).`);
    return ins;
  }, [me, presence, tracked, journal, certified]);

  // Rôle principal sur tout l'historique (colonnes de l'évolution)
  const historyRole = useMemo(() => {
    const total: Record<string, number> = {};
    months.forEach(m => rolesOf(m.stats).forEach(r => { total[r] = (total[r] || 0) + (m.stats ? m.stats[r].postes : 0); }));
    return (Object.entries(total).sort((a, b) => b[1] - a[1])[0]?.[0] as RhRole | undefined);
  }, [months]);
  const cols = monthColumns(historyRole, certified);
  const activeMonths = useMemo(() => months.filter(m => (m.stats?.postes || 0) > 0 || summarizePresence(m.dates).absences > 0), [months, summarizePresence]);
  const bestKey = useMemo(() => {
    if (!cols.key || activeMonths.length < 2) return '';
    let best = '', bestV = -Infinity;
    activeMonths.forEach(m => { const v = m.stats ? cols.key!(m.stats) : null; if (v !== null && v > bestV) { bestV = v; best = m.key; } });
    return best;
  }, [activeMonths, cols]);

  const monthRows = activeMonths.map(m => {
    const pr = m.key >= PRESENCE_TRACKING_START.slice(0, 7) ? summarizePresence(m.dates) : null;
    return {
      key: m.key,
      cells: [monthLabel(m.key), fmtNum(m.stats?.days || 0, 0), fmtNum(m.stats?.postes || 0, 0),
        pr ? (pr.absences > 0 ? `${pr.absences} (${pr.imputable} imput.)` : '0') : '—',
        ...(m.stats ? cols.cells(m.stats) : cols.headers.map(() => '—'))],
    };
  });

  const presenceTiles: Tile[] = me || tracked ? [
    { label: "Jours d'activité", value: fmtNum(me?.days || 0, 0) },
    { label: 'Postes travaillés', value: fmtNum(me?.postes || 0, 0) },
    ...(tracked ? [
      { label: 'Postes planifiés', value: fmtNum(presence.planned, 0), note: `suivi depuis le ${dateFr(PRESENCE_TRACKING_START)}` },
      { label: 'Absences du réalisé', value: fmtNum(presence.absences, 0), tone: (presence.imputable > 0 ? 'bad' : presence.absences > 0 ? 'warn' : 'ok') as Tile['tone'],
        note: presence.absences > 0 ? `${presence.imputable} imputable${presence.imputable > 1 ? 's' : ''} · ${presence.nonImputable} justifiée${presence.nonImputable > 1 ? 's' : ''}${presence.withoutCause > 0 ? ` · ${presence.withoutCause} sans cause` : ''}` : 'aucune' },
      { label: 'Remplacements assurés', value: fmtNum(presence.replacements, 0) },
    ] : []),
  ] : [];

  const absenceLabel = (g: PresenceGap) => {
    const c = presenceCauses[g.id];
    const label = g.seenInPoste ? `Changement de poste (inscrit au ${PRESENCE_POSTE_LABELS[g.seenInPoste]})` : c ? `${c.causeLabel}${c.remarks ? ` — ${c.remarks}` : ''}` : 'Cause non indiquée';
    const bad = !g.seenInPoste && (!c || (presenceCauseById(c.cause)?.imputable ?? c.imputable));
    return { label, bad };
  };

  const openPrint = async () => {
    if (!selectedEmployee || printing) return;
    const win = window.open('', '_blank');
    if (!win) return;
    setPrinting(true);
    try {
      const [{ default: libSrc }, { buildRhDossierPrintHtml }] = await Promise.all([
        import('html2pdf.js/dist/html2pdf.bundle.min.js?raw'),
        import('../lib/rhDossierPrint'),
      ]);
      const sections: RhPrintSection[] = blocks.map(b => ({
        title: b.title,
        tiles: b.tiles.map(t => ({ label: t.label, value: t.value, note: t.note })),
        lines: [...(b.chips && b.chips.length ? [`${b.chipsLabel} : ${b.chips.map(([k, v]) => `${k} (${v})`).join(', ')}`] : []), ...b.bench],
      }));
      const data: RhPrintData = {
        name: selectedEmployee.displayName,
        fonction: selectedEmployee.displayRole,
        matricule: selectedEmployee.matricule,
        periodLabel: certified ? `${scopeLabel} · scores certifiés` : scopeLabel,
        presence: presenceTiles.map(t => ({ label: t.label, value: t.value, note: t.note })),
        sections,
        strengths: insights.strengths,
        weaknesses: insights.weaknesses,
        notes: insights.notes,
        months: { headers: ['Mois', 'Jours', 'Postes', 'Absences', ...cols.headers], rows: monthRows.slice(0, 12).map(r => r.cells) },
        absences: presence.gaps.slice(0, 20).map(g => `${dateFr(g.date)} · ${PRESENCE_POSTE_LABELS[g.poste]} · ${g.roles.map(r => `${r.roleLabel} (${r.place})`).join(', ')} — ${absenceLabel(g).label}`),
        journal: journal.slice(0, 20).map(j => ({ when: `${dateFr(j.date)} · ${RH_POSTE_LABELS[j.poste]}`, lines: j.lines.map(l => `${l.label} · ${l.place} : ${l.detail}`) })),
      };
      win.document.write(buildRhDossierPrintHtml(data, {
        libSrc,
        logoUrl: new URL(excellenceLogoImg, window.location.href).href,
        generatedAt: format(serverNow(), 'dd/MM/yyyy HH:mm'),
      }));
      win.document.close();
    } catch {
      win.close();
    } finally {
      setPrinting(false);
    }
  };

  // Bande de synthèse : jours et postes, puis les chiffres clés et le rang du rôle principal (le plus de postes)
  const primary = me && blocks.length ? [...blocks].sort((a, b) => me[b.role].postes - me[a.role].postes)[0] : undefined;
  const absTile = tracked && presence.absences > 0 ? presenceTiles.find(t => t.label === 'Absences du réalisé') : undefined;
  const bandCells: Tile[] = me ? [
    ...presenceTiles.slice(0, 2),
    ...(primary ? (primary.headline || []).map(i => ({ ...primary.tiles[i], label: primary.tiles[i].label })) : []),
    ...(primary?.rank ? [{ label: `Rang · ${RH_ROLE_LABELS[primary.role]}`, value: `${ordinal(primary.rank.rank)} / ${primary.rank.total}`, note: primary.rank.key }] : []),
    ...(absTile ? [absTile] : []),
  ].slice(0, 6) : [];
  // Journal : filtre « ratées seulement », puis groupes par semaine (compteurs sur la liste filtrée entière)
  const journalFailed = journal.filter(j => j.lines.some(l => l.tone === 'vr')).length;
  const journalList = failedOnly ? journal.filter(j => j.lines.some(l => l.tone === 'vr')) : journal;
  const journalWeeks = (() => {
    const counts = new Map<string, { postes: number; failed: number }>();
    journalList.forEach(j => { const k = mondayOf(j.date); const c = counts.get(k) || { postes: 0, failed: 0 }; c.postes += 1; c.failed += j.lines.filter(l => l.tone === 'vr').length; counts.set(k, c); });
    const out: Array<{ monday: string; postes: number; failed: number; entries: RhJournalEntry[] }> = [];
    journalList.slice(0, journalShown).forEach(j => {
      const k = mondayOf(j.date);
      let w = out[out.length - 1];
      if (!w || w.monday !== k) { w = { monday: k, ...(counts.get(k) || { postes: 0, failed: 0 }), entries: [] }; out.push(w); }
      w.entries.push(j);
    });
    return out;
  })();
  const navItems = [
    { id: 'rh-synthese', label: 'Synthèse' },
    ...(tracked && presenceTiles.length > 2 ? [{ id: 'rh-presence', label: 'Présence' }] : []),
    ...blocks.map(b => ({ id: `rh-role-${b.role}`, label: RH_ROLE_LABELS[b.role] })),
    ...(tracked && presence.gaps.length > 0 ? [{ id: 'rh-absences', label: 'Absences' }] : []),
    ...(journal.length > 0 ? [{ id: 'rh-journal', label: 'Journal' }] : []),
    ...(monthRows.length > 0 ? [{ id: 'rh-mois', label: 'Mois par mois' }] : []),
  ];

  const h5Cls = 'text-[10px] font-black text-[#9C7A2B] uppercase tracking-wider';

  const scopeBtn = (active: boolean) => `text-[10px] font-black uppercase tracking-wider py-1.5 px-3 rounded-lg transition-all cursor-pointer whitespace-nowrap ${active ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-sm' : 'text-[#7C6A3E] hover:text-[#4A3A16]'}`;

  return (
    <div className="space-y-6">
      <p className="text-[10.5px] leading-relaxed text-slate-600 font-medium px-1">
        Dossier individuel du personnel de fond, calculé uniquement sur les registres de production <strong>scellés</strong> : présence, travail réel par rôle, absences, évolution mois par mois.
      </p>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">

        {/* Registre du personnel */}
        <div className="bg-white border border-gray-100 rounded-3xl p-5 shadow-xs space-y-4 xl:col-span-1 xl:sticky xl:top-4">
          <div className="space-y-1.5">
            <h4 className="text-xs font-black uppercase text-slate-800">Registre du personnel fond</h4>
            <p className="text-[10px] text-slate-400 font-bold">Postes travaillés sur : {scopeLabel}</p>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Rechercher nom, rôle ou matricule..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-50 border border-slate-100 text-[10.5px] font-black uppercase text-slate-800 rounded-xl pl-9 pr-4 py-2 outline-none focus:bg-white"
            />
          </div>
          <div className="space-y-1.5 overflow-y-auto max-h-[34rem] pr-1">
            {filteredEmployees.map(emp => {
              const isSelected = emp.matricule === selectedMatricule || emp.id === selectedMatricule;
              const n = team.get(normMat(emp.matricule))?.postes || 0;
              return (
                <button
                  key={emp.id}
                  data-rh-selected={isSelected ? 'true' : undefined}
                  onClick={() => setSelectedMatricule(emp.matricule || emp.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isSelected ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] border-[#b8860b] text-white shadow-sm' : 'bg-slate-50 hover:bg-[#FFF8E1] border-slate-100 hover:border-[#E9D49A] text-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="text-[10.5px] font-black uppercase block truncate">{emp.displayName}</span>
                    <span className={`text-[8.5px] font-bold block ${isSelected ? 'text-white/85' : 'text-slate-500'}`}>
                      {emp.displayRole}{emp.isActive ? '' : ' • inactif'} · {n > 0 ? plural(n, 'poste') : 'aucun poste'}
                    </span>
                  </div>
                  <span className={`text-[9px] font-mono font-black border rounded px-1.5 py-0.5 shrink-0 ${isSelected ? 'bg-white text-[#8a6508] border-white' : 'bg-white text-slate-600 border-slate-200'}`}>
                    {emp.matricule || 'N/A'}
                  </span>
                </button>
              );
            })}
            {filteredEmployees.length === 0 && (
              <div className="text-center py-6 text-slate-400 text-[10px] uppercase font-black">Aucun collaborateur trouvé</div>
            )}
          </div>
        </div>

        {/* Passeport */}
        <div className="xl:col-span-2 space-y-6">
          {selectedEmployee ? (
            <div className="bg-gradient-to-br from-[#FFFDF6] via-white to-[#FFF8E1] border border-[#E2C675] text-slate-800 rounded-3xl p-6 relative overflow-clip shadow-sm space-y-6">
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#b8860b] via-[#e0b83a] to-[#b8860b]" />
              <div className="absolute top-0 right-0 p-8 opacity-[0.06] text-[#b8860b] pointer-events-none"><HardHat className="w-48 h-48" /></div>

              {/* En-tête : identité à gauche, période et exports à droite */}
              <div id="rh-synthese" className="relative scroll-mt-16 flex flex-col lg:flex-row justify-between lg:items-start gap-4">
                <div className="flex items-center gap-4">
                  <span className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#FFF3D0] to-[#F6E2A6] border border-[#E2C675] flex items-center justify-center text-[#9C7A2B] text-lg font-black shadow-2xs" aria-hidden="true">
                    {selectedEmployee.displayName.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('')}
                  </span>
                  <div>
                    <span className="text-[9px] text-[#9C7A2B] font-black tracking-widest uppercase block">Dossier RH · Passeport de rendement</span>
                    <h3 className="text-lg font-black uppercase text-slate-900 leading-tight">{selectedEmployee.displayName}</h3>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 mt-1.5 text-[10.5px] font-bold text-slate-500">
                      <span className="text-slate-800">{selectedEmployee.displayRole}</span>
                      <span className="text-[#D9C690]">|</span>
                      <span>Matricule <span className="text-[#9C7A2B] font-mono">{selectedEmployee.matricule}</span></span>
                      {roles.map(r => (
                        <span key={r} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFF8E1] border border-[#E9D49A] text-[#7C6A3E] text-[9.5px] font-black">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C9962E]" />{RH_ROLE_LABELS[r]}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex flex-col items-stretch lg:items-end gap-2">
                  <div className="flex flex-wrap gap-2 lg:justify-end">
                    <div className="inline-flex p-1 rounded-xl bg-[#F6F1E3] border border-[#E8DDBE]" role="group" aria-label="Période du dossier">
                      <button type="button" aria-pressed={scope.kind === 'page'} onClick={() => setScope({ kind: 'page' })} className={scopeBtn(scope.kind === 'page')}>{periodLabel}</button>
                      <button type="button" aria-pressed={scope.kind === 'all'} onClick={() => setScope({ kind: 'all' })} className={scopeBtn(scope.kind === 'all')}>Tout l'historique</button>
                    </div>
                    {hasAnyCert && (
                      <div className="inline-flex p-1 rounded-xl bg-[#F6F1E3] border border-[#E8DDBE]" role="group" aria-label="Base des scores">
                        <button type="button" aria-pressed={!certified} onClick={() => setCertified(false)} className={scopeBtn(!certified)}>Déclaré</button>
                        <button type="button" aria-pressed={certified} onClick={() => setCertified(true)} className={scopeBtn(certified)}>Certifié</button>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 lg:justify-end">
                    {scope.kind === 'month' && (
                      <button type="button" onClick={() => setScope({ kind: 'page' })} className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-sm cursor-pointer">
                        <CalendarRange className="w-3.5 h-3.5" /> {monthLabel(scope.key)} <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button type="button" onClick={exportRhExcel} disabled={xlsxBusy} className="inline-flex items-center justify-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#1B7A3D] to-[#2E9D55] text-white shadow-sm hover:brightness-110 cursor-pointer disabled:opacity-60" title="Rapport Excel de tout l'effectif, toutes catégories">
                      <FileSpreadsheet className="w-3.5 h-3.5" /> {xlsxBusy ? 'Génération…' : 'Rapport Excel'}
                    </button>
                    <button type="button" onClick={openPrint} disabled={printing} className="inline-flex items-center justify-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-3 py-1.5 rounded-lg bg-white border border-[#E2C675] text-[#7C6A3E] hover:bg-[#FFF8E1] cursor-pointer disabled:opacity-60">
                      <Printer className="w-3.5 h-3.5" /> {printing ? 'Préparation…' : 'Fiche PDF'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Bande de synthèse : les chiffres lus en premier, sur une ligne */}
              {bandCells.length > 0 ? (
                <div className="relative rounded-2xl border border-[#E2C675] bg-white/80 shadow-2xs">
                  <div className="absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-[#e0b83a] to-transparent" />
                  <div className={`grid grid-cols-2 ${GRID_COLS[Math.min(bandCells.length, 6)]} divide-x divide-[#F1E6C6]`}>
                    {bandCells.map(t => (
                      <div key={t.label} className="px-4 py-3.5 min-w-0">
                        <span className="text-[8.5px] text-[#9C8552] uppercase font-black tracking-wider block mb-1">{t.label}</span>
                        {t.node ? t.node : <span className={`text-[21px] leading-none font-mono font-black whitespace-nowrap ${TONE_TEXT[t.tone || 'none']}`}>{t.value}</span>}
                        {t.note && <span className={`block text-[9.5px] font-bold mt-1.5 leading-snug ${t.noteBad ? 'text-rose-700' : 'text-slate-500'}`}>{t.note}</span>}
                      </div>
                    ))}
                  </div>
                  <div className="px-4 py-1.5 border-t border-[#F1E6C6] text-[9.5px] font-bold text-[#9C8552]">{scopeLabel}{certified ? ' · scores certifiés' : ''}</div>
                </div>
              ) : (
                <p className="text-[11px] font-semibold text-slate-500">Aucun poste travaillé sur cette période.</p>
              )}

              {/* Constats : la conclusion avant le détail ; une colonne vide tient en une ligne */}
              {(insights.strengths.length + insights.weaknesses.length + insights.notes.length) > 0 && (() => {
                const all = [['Points forts', insights.strengths, 'text-emerald-700', 'bg-emerald-500'], ["Pistes d'amélioration", insights.weaknesses, 'text-amber-700', 'bg-amber-500'], ['À noter', insights.notes, 'text-slate-500', 'bg-slate-400']] as const;
                const full = all.filter(c => c[1].length > 0);
                const empty = all.filter(c => c[1].length === 0);
                return (
                  <div className="relative space-y-2">
                    <div className={`grid grid-cols-1 ${full.length >= 3 ? 'md:grid-cols-3' : full.length === 2 ? 'md:grid-cols-2' : ''} gap-3 text-[11px]`}>
                      {full.map(([title, items, cls, dot]) => (
                        <div key={title} className="bg-white border border-[#EBDDB2] px-4 py-3 rounded-xl">
                          <span className={`text-[8.5px] font-black uppercase tracking-wider flex items-center gap-1.5 mb-1.5 ${cls}`}><span className={`w-1.5 h-1.5 rounded-full ${dot}`} />{title}</span>
                          <ul className="space-y-1 text-slate-700 font-medium leading-snug">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
                        </div>
                      ))}
                    </div>
                    {empty.length > 0 && (
                      <p className="text-[10px] font-bold text-slate-400 px-1">{empty.map(c => c[0]).join(' · ')} : rien à signaler.</p>
                    )}
                  </div>
                );
              })()}

              {/* Mini-menu collant : sauter d'une partie à l'autre */}
              {navItems.length > 2 && (
                <nav className="sticky top-0 z-20 -mx-2 px-2 py-2 bg-[#FFFDF6]/95 backdrop-blur border-y border-[#F1E6C6] flex flex-wrap gap-1.5" aria-label="Parties du dossier">
                  {navItems.map(n => (
                    <button key={n.id} type="button" onClick={() => document.getElementById(n.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="text-[9.5px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg text-[#7C6A3E] hover:bg-[#FFF3D0] cursor-pointer">
                      {n.label}
                    </button>
                  ))}
                </nav>
              )}

              {/* Présence et planning (détail) */}
              {tracked && presenceTiles.length > 2 && (
                <div id="rh-presence" className="relative scroll-mt-16 space-y-2">
                  <h5 className={h5Cls}>Présence et planning</h5>
                  <div className={`grid grid-cols-2 ${GRID_COLS[presenceTiles.length - 2]} gap-px bg-[#EBDDB2] border border-[#EBDDB2] rounded-xl overflow-hidden`}>
                    {presenceTiles.slice(2).map(t => (
                      <div key={t.label} className="bg-white px-3.5 py-2.5">
                        <span className="text-[8.5px] text-slate-500 uppercase font-bold block">{t.label}</span>
                        <span className={`text-[15px] font-mono font-black ${TONE_TEXT[t.tone || 'none']}`}>{t.value}</span>
                        {t.note && <span className="block text-[9px] font-bold text-slate-500 mt-0.5 leading-snug">{t.note}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {certified && (
                <div className="rounded-xl border border-[#D9B45A] bg-[#FFF9E3] px-4 py-2.5">
                  <p className="text-[11px] font-bold text-[#7C6A3E]">Scores certifiés : le métrage est corrigé par les mesures géométriques de chaque chantier (attachements), les explosifs (ANFO, Tovex, amorces) par la consommation réelle du mois. Les mètres des chantiers non encore mesurés restent au déclaré (provisoires).</p>
                </div>
              )}

              {/* Un bloc par rôle tenu : lignes compactes, puis comparaison à l'ensemble du rôle */}
              {blocks.map(b => (
                <div key={b.role} id={`rh-role-${b.role}`} className="relative scroll-mt-16 space-y-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h5 className={h5Cls}>{b.title}</h5>
                    {b.rank && (
                      <span className="text-[10px] font-black text-[#7C6A3E]">
                        <span className="px-2 py-0.5 rounded-md bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white mr-1.5">{ordinal(b.rank.rank)} / {b.rank.total}</span>
                        {b.rank.key}
                      </span>
                    )}
                  </div>
                  <div className={`grid grid-cols-2 ${GRID_COLS[Math.min(b.tiles.length, 8)]} gap-px bg-[#EBDDB2] border border-[#EBDDB2] rounded-xl overflow-hidden`}>
                    {b.tiles.map(t => (
                      <div key={t.label} className="bg-white px-3.5 py-2.5 min-w-0">
                        <span className="text-[8.5px] text-slate-500 uppercase font-bold block">{t.label}</span>
                        {t.node ? <div className="mt-0.5">{t.node}</div> : <span className={`text-[15px] font-mono font-black ${TONE_TEXT[t.tone || 'none']}`}>{t.value}</span>}
                        {t.note && <span className={`block text-[9px] font-bold mt-0.5 leading-snug ${t.noteBad ? 'text-rose-700' : 'text-slate-500'}`}>{t.note}</span>}
                      </div>
                    ))}
                  </div>
                  {b.compare && b.compare.length > 0 && (
                    <div className="bg-white/70 border border-[#F1E6C6] rounded-xl px-4 py-2.5 space-y-2">
                      {b.compare.map(c => <CompareBar key={c.label} c={c} />)}
                    </div>
                  )}
                  {b.chips && b.chips.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[9px] font-black uppercase text-slate-500 mr-1">{b.chipsLabel} :</span>
                      {b.chips.map(([k, v]) => (
                        <span key={k} className="inline-flex items-center gap-1.5 text-[10px] font-bold pl-2 pr-0.5 py-0.5 rounded-full bg-[#FFF8E1] border border-[#E9D49A] text-[#7C6A3E]">{k}<span className="font-mono text-[9px] min-w-[1.25rem] text-center px-1 rounded-full bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white">{v}</span></span>
                      ))}
                    </div>
                  )}
                  {b.bench.filter(l => !l.startsWith('Rang :')).length > 0 && (
                    <p className="text-[10px] font-semibold text-slate-500">{b.bench.filter(l => !l.startsWith('Rang :')).join(' · ')}</p>
                  )}
                </div>
              ))}

              {/* Absences du réalisé */}
              {tracked && presence.gaps.length > 0 && (
                <div id="rh-absences" className="relative scroll-mt-16 space-y-2">
                  <h5 className={h5Cls}>Absences du réalisé <span className="normal-case font-bold text-slate-500">· {plural(presence.gaps.length, 'absence')}</span></h5>
                  <ul className="bg-white border border-[#EBDDB2] rounded-xl divide-y divide-[#F1E6C6] text-[11px]">
                    {presence.gaps.slice(0, 12).map(g => {
                      const { label, bad } = absenceLabel(g);
                      return (
                        <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2">
                          <span className={`w-1.5 h-1.5 rounded-full ${bad ? 'bg-rose-500' : 'bg-emerald-500'}`} />
                          <span className="font-mono font-bold text-slate-600">{dateFr(g.date)}</span>
                          <span className="font-bold text-slate-500">{PRESENCE_POSTE_LABELS[g.poste]}</span>
                          <span className="text-slate-600 font-semibold">{g.roles.map(r => `${r.roleLabel} · ${r.place}`).join(' ; ')}</span>
                          <span className={`ml-auto font-black ${bad ? 'text-rose-700' : 'text-emerald-700'}`}>{label}</span>
                        </li>
                      );
                    })}
                    {presence.gaps.length > 12 && <li className="px-3 py-2 text-slate-500 font-bold">… et {presence.gaps.length - 12} autre{presence.gaps.length - 12 > 1 ? 's' : ''} (voir la page Explications).</li>}
                  </ul>
                </div>
              )}

              {/* Journal des postes, groupé par semaine */}
              {journal.length > 0 && (
                <div id="rh-journal" className="relative scroll-mt-16 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h5 className={h5Cls}>Journal des postes <span className="normal-case font-bold text-slate-500">· {plural(journal.length, 'poste')}{journalFailed > 0 ? ` · ${plural(journalFailed, 'poste avec volée ratée', 'postes avec volée ratée')}` : ''}</span></h5>
                    {journalFailed > 0 && (
                      <div className="inline-flex p-0.5 rounded-lg bg-[#F6F1E3] border border-[#E8DDBE]" role="group" aria-label="Filtre du journal">
                        <button type="button" aria-pressed={!failedOnly} onClick={() => { setFailedOnly(false); setJournalShown(12); }} className={scopeBtn(!failedOnly)}>Tous</button>
                        <button type="button" aria-pressed={failedOnly} onClick={() => { setFailedOnly(true); setJournalShown(12); }} className={scopeBtn(failedOnly)}>Ratées seulement</button>
                      </div>
                    )}
                  </div>
                  <div className="bg-white border border-[#EBDDB2] rounded-xl overflow-hidden text-[11px]">
                    {journalWeeks.map(w => (
                      <div key={w.monday}>
                        <div className="flex flex-wrap items-center gap-x-3 px-3 py-1.5 bg-[#FFF8E1] border-y border-[#F1E6C6] first:border-t-0 text-[9.5px] font-black uppercase tracking-wider text-[#9C7A2B]">
                          <span>Semaine du {dayLong(w.monday).toLowerCase()}</span>
                          <span className="normal-case font-bold text-[#9C8552]">{plural(w.postes, 'poste')}{w.failed > 0 ? ` · ${w.failed} ratée${w.failed > 1 ? 's' : ''}` : ''}</span>
                        </div>
                        <ul className="divide-y divide-[#F6EEDA]">
                          {w.entries.map(j => {
                            const failed = j.lines.some(l => l.tone === 'vr');
                            return (
                              <li key={`${j.date}-${j.poste}`} className="grid grid-cols-1 sm:grid-cols-[12.5rem_1fr] gap-x-3 gap-y-1 px-3 py-2">
                                <span className="font-bold text-slate-700 flex items-center gap-1.5">
                                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${failed ? 'bg-rose-500' : 'bg-[#C9962E]'}`} />
                                  {dayLong(j.date).replace(/ \d{4}$/, '')} <span className="text-slate-400 font-semibold">· {RH_POSTE_LABELS[j.poste]}</span>
                                </span>
                                <div className="space-y-0.5">
                                  {j.lines.map((l, i) => (
                                    <div key={i} className={`flex flex-wrap gap-x-2 ${l.tone === 'vr' ? 'text-rose-700' : 'text-slate-600'}`}>
                                      <span className="font-black text-[#7C6A3E]">{l.label}</span>
                                      <span className="font-semibold">{l.place}</span>
                                      <span className="font-mono">{l.detail}</span>
                                    </div>
                                  ))}
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                  {journalList.length > journalShown && (
                    <button type="button" onClick={() => setJournalShown(n => n + 20)} className="w-full inline-flex items-center justify-center gap-1 text-[10px] font-black uppercase tracking-wider text-[#7C6A3E] py-2 cursor-pointer hover:text-[#4A3A16]">
                      Voir les {Math.min(20, journalList.length - journalShown)} suivants <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* Évolution mois par mois */}
              {monthRows.length > 0 && (
                <div id="rh-mois" className="relative scroll-mt-16 space-y-2">
                  <h5 className={h5Cls}>Évolution mois par mois <span className="normal-case font-bold text-slate-500">· cliquer un mois pour y filtrer le dossier</span></h5>
                  {cols.key && (
                    <MonthTrend
                      label={`${cols.keyLabel}, du plus ancien au plus récent`}
                      points={[...activeMonths].reverse().map(m => {
                        const v = m.stats ? cols.key!(m.stats) : null;
                        const short = new Date(Date.UTC(Number(m.key.slice(0, 4)), Number(m.key.slice(5, 7)) - 1, 1, 12)).toLocaleDateString('fr-FR', { month: 'short', timeZone: 'UTC' });
                        return { label: `${short} ${m.key.slice(2, 4)}`, value: v, text: v === null ? '' : toFixedFr(v, v >= 100 ? 0 : v >= 10 ? 1 : 2) };
                      })}
                    />
                  )}
                  <div className="overflow-x-auto bg-white border border-[#EBDDB2] rounded-xl">
                    <table className="w-full text-left border-collapse text-[10.5px]">
                      <thead>
                        <tr className="bg-[#FFF8E1] border-b border-[#E9D49A] text-[#7C6A3E] uppercase text-[8.5px] font-bold">
                          {['Mois', 'Jours', 'Postes', 'Absences', ...cols.headers].map(h => <th key={h} className="p-2.5 whitespace-nowrap">{h}</th>)}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1E6C6]">
                        {monthRows.slice(0, monthsShown).map(r => {
                          const active = scope.kind === 'month' && scope.key === r.key;
                          const best = r.key === bestKey;
                          return (
                            <tr key={r.key} onClick={() => setScope({ kind: 'month', key: r.key })} className={`cursor-pointer transition-colors ${active ? 'bg-[#FFF3D0]' : 'hover:bg-[#FFFBF0]'}`}>
                              {r.cells.map((c, i) => (
                                <td key={i} className={`p-2.5 whitespace-nowrap ${i === 0 ? 'font-black text-slate-800' : /%$/.test(c) ? `font-mono font-black ${TONE_TEXT[toneOf(parseFloat(c.replace(',', '.')))]}` : 'font-mono text-slate-600'}`}>
                                  {c}{i === 0 && best && <span className="ml-2 text-[8.5px] font-black uppercase px-1.5 py-0.5 rounded bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white">Meilleur mois</span>}
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {monthRows.length > monthsShown && (
                    <button type="button" onClick={() => setMonthsShown(monthRows.length)} className="w-full inline-flex items-center justify-center gap-1 text-[10px] font-black uppercase tracking-wider text-[#7C6A3E] py-2 cursor-pointer hover:text-[#4A3A16]">
                      Voir les {monthRows.length - monthsShown} mois précédents <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white border border-gray-100 rounded-3xl p-8 text-center text-slate-400 uppercase font-black text-[10px]">
              Aucun collaborateur sélectionné
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
