import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Crown, HardHat, Tractor, Users, MapPin, Train, Handshake, ChevronDown, Table2, Trophy, ArrowUp, ArrowDown, Minus, Sparkles } from 'lucide-react';
import { toFixedFr } from '../../lib/formatNumber';
import { rateTone, normalizeSectorName, type RateTone } from '../../lib/sectorAggregates';
import { useLeaderboards, type LeaderboardsInput } from '../useLeaderboards';
import type { AlignedDay } from '../../lib/alignedDays';

const GlobalRankings = lazy(() => import('../GlobalRankings').then((m) => ({ default: m.GlobalRankings })));

/* ──────────────────────────────────────────────────────────────────────────
   Classements RH de l'Espace DT : le podium.
   Les trois premiers montent sur trois lingots (or, argent, bronze) ; les suivants
   sont listés dessous avec une barre à l'échelle du premier. Les chiffres viennent
   du calcul partagé des classements (les mêmes que le tableau de la page Analyse),
   et le « tableau complet » reste accessible d'un clic.
   À côté de chaque nom : l'évolution du rang par rapport à la période précédente.
   Un clic sur une personne ouvre son Dossier RH.
   ────────────────────────────────────────────────────────────────────────── */

type Category = 'mineurs' | 'aides' | 'conducteurs' | 'chefs' | 'equipes' | 'chantiers';

export interface AssistantRank {
  matricule: string;
  name: string;
  totalMetersAssisted: number;
  roundsAssisted: number;
}

/** Évolution du rang : nombre de places gagnées (> 0) ou perdues (< 0), 0 = inchangé, 'new' = absent du classement précédent. */
type Trend = number | 'new' | null;

interface Entry {
  key: string;
  /** Matricule de la personne (absent pour un chantier) : sert à ouvrir son Dossier RH. */
  matricule?: string;
  name: string;
  sub: string;
  /** Mesure qui classe ; `null` = pas de taux (rien de prévu). */
  value: number | null;
  valueText: string;
  unit: string;
  tone?: RateTone;
  stats: Array<{ label: string; text: string }>;
}

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const TONE_TEXT: Record<RateTone, string> = { ok: '#1E8E5A', warn: '#D97706', bad: '#B42318', none: '#94A3B8' };

const CATEGORIES: Array<{ id: Category; label: string; icon: React.ReactNode; rule: string }> = [
  { id: 'mineurs', label: 'Mineurs', icon: <HardHat className="w-3.5 h-3.5" />, rule: 'Classés par mètres forés' },
  { id: 'aides', label: 'Aide-mineurs', icon: <Handshake className="w-3.5 h-3.5" />, rule: 'Classés par mètres forés en assistance' },
  { id: 'conducteurs', label: 'Conducteurs LHD', icon: <Tractor className="w-3.5 h-3.5" />, rule: 'Classés par volume déblayé' },
  { id: 'chefs', label: 'Chefs de poste', icon: <Users className="w-3.5 h-3.5" />, rule: 'Classés par réalisation du forage (réalisé ÷ prévu)' },
  { id: 'equipes', label: "Équipes d'extraction", icon: <Train className="w-3.5 h-3.5" />, rule: 'Classées par réalisation des wagons (extraits ÷ prévus)' },
  { id: 'chantiers', label: 'Chantiers', icon: <MapPin className="w-3.5 h-3.5" />, rule: 'Classés par mètres forés' },
];

const initials = (name: string) => {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] || '') + (words[1]?.[0] || words[0]?.[1] || '')).toUpperCase() || '—';
};
const yieldText = (m18: number, r18: number, m24: number, r24: number) => {
  const parts: string[] = [];
  if (r18 > 0) parts.push(`1,8 m : ${toFixedFr(m18 / r18, 2)}`);
  if (r24 > 0) parts.push(`2,4 m : ${toFixedFr(m24 / r24, 2)}`);
  return parts.length ? `${parts.join(' · ')} m/v` : '—';
};
const pctText = (rate: number | null) => (rate === null ? 'sans prévu' : toFixedFr(rate, 0));
const normMat = (m: unknown) => String(m ?? '').trim().toUpperCase();
const NO_DAYS: AlignedDay[] = [];

/** Pastille d'évolution du rang par rapport à la période précédente. */
const TrendBadge: React.FC<{ trend: Trend; versus: string }> = ({ trend, versus }) => {
  if (trend === null) return null;
  const base = 'inline-flex items-center gap-0.5 rounded-full border px-1.5 py-px text-[9px] font-black align-middle whitespace-nowrap';
  if (trend === 'new') return <span className={`${base} bg-[#FFF7DC] text-[#7C6A3E] border-[#E2C675]`} title={`Absent du classement de ${versus}`}><Sparkles className="w-2.5 h-2.5" />Nouveau</span>;
  if (trend > 0) return <span className={`${base} bg-emerald-50 text-emerald-700 border-emerald-200`} title={`${trend} place${trend > 1 ? 's' : ''} gagnée${trend > 1 ? 's' : ''} par rapport à ${versus}`}><ArrowUp className="w-2.5 h-2.5" />{trend}</span>;
  if (trend < 0) return <span className={`${base} bg-rose-50 text-rose-700 border-rose-200`} title={`${-trend} place${-trend > 1 ? 's' : ''} perdue${-trend > 1 ? 's' : ''} par rapport à ${versus}`}><ArrowDown className="w-2.5 h-2.5" />{-trend}</span>;
  return <span className={`${base} bg-slate-100 text-slate-500 border-slate-200`} title={`Même rang que ${versus}`}><Minus className="w-2.5 h-2.5" /></span>;
};

const METALS = [
  { name: 'or', bezel: ['#F7E3A1', '#D9B45A', '#9C7A2B'], face: '#FFF9E3' },
  { name: 'argent', bezel: ['#F4F6F8', '#B9C2CC', '#7E8A97'], face: '#F8FAFB' },
  { name: 'bronze', bezel: ['#F3D3B3', '#C98F5E', '#8E5A2E'], face: '#FDF3E9' },
] as const;

/** Médaillon du lauréat : lunette dans le métal de son rang, initiales au centre. */
const Medallion: React.FC<{ uid: string; rank: number; label: string; icon?: React.ReactNode }> = ({ uid, rank, label, icon }) => {
  const metal = METALS[rank - 1];
  const size = rank === 1 ? 88 : 70;
  return (
    <span className="relative inline-block" style={{ width: size, height: size }}>
      <svg viewBox="0 0 88 88" width={size} height={size} aria-hidden="true" className="block">
        <defs>
          <linearGradient id={`${uid}-m${rank}`} x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={metal.bezel[0]} /><stop offset="45%" stopColor={metal.bezel[1]} /><stop offset="100%" stopColor={metal.bezel[2]} />
          </linearGradient>
          <radialGradient id={`${uid}-f${rank}`} cx="70%" cy="20%" r="90%">
            <stop offset="0%" stopColor="#FFFFFF" /><stop offset="100%" stopColor={metal.face} />
          </radialGradient>
        </defs>
        <circle cx="44" cy="44" r="41" fill={`url(#${uid}-m${rank})`} />
        <circle cx="44" cy="44" r="34.5" fill={`url(#${uid}-f${rank})`} stroke="rgba(255,255,255,.7)" strokeWidth="1.5" />
        {!icon && (
          <text x="44" y="52.5" textAnchor="middle" style={{ fontFamily: MONO, fontSize: 23, fontWeight: 800, letterSpacing: '-.02em', fill: '#0E2A38' }}>{label}</text>
        )}
      </svg>
      {icon && <span className="absolute inset-0 grid place-items-center text-[#0E2A38]">{icon}</span>}
    </span>
  );
};

const Stat: React.FC<{ label: string; text: string }> = ({ label, text }) => (
  <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
    <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">{label}</span>
    <span className="text-[11px] font-bold text-slate-700" style={{ fontFamily: MONO }}>{text}</span>
  </span>
);

export const RhPodium: React.FC<LeaderboardsInput & {
  /** Aide-mineurs classés sur la même période que le reste. */
  assistants: AssistantRank[];
  /** Jours de la période précédente (mois de clôture précédent, ou veille) : sert seulement à l'évolution des rangs. */
  previousAlignedDays?: AlignedDay[];
  previousAssistants?: AssistantRank[];
  /** « octobre 2026 » ou « la veille (14/11/2026) ». */
  previousLabel?: string;
  /** Ouvre le Dossier RH d'une personne (matricule). */
  onOpenDossier?: (matricule: string) => void;
  /** Chiffre clé remonté à la barre du bloc : le premier mineur. */
  onSummary?: (summary: { name: string; meters: number } | null) => void;
}> = (props) => {
  const { assistants, onSummary, previousAssistants, previousLabel = 'la période précédente', onOpenDossier } = props;
  const input: LeaderboardsInput = {
    allProductionDocs: props.allProductionDocs, allPlanningSheets: props.allPlanningSheets,
    chantiers: props.chantiers, employees: props.employees,
    reportType: props.reportType, filterDate: props.filterDate, filterMonth: props.filterMonth,
    alignedDays: props.alignedDays, advances: props.advances,
  };
  const uid = React.useId().replace(/:/g, '');
  const { leaderboards, getPersonnelName } = useLeaderboards(input);
  // Même calcul sur la période précédente, uniquement pour comparer les rangs.
  const { leaderboards: previous } = useLeaderboards({ ...input, alignedDays: props.previousAlignedDays ?? NO_DAYS });
  const [category, setCategory] = useState<Category>('mineurs');
  const [view, setView] = useState<'podium' | 'table'>('podium');
  const [showAll, setShowAll] = useState(false);

  // Premier mineur (même liste que le tableau) remonté à la barre du bloc.
  const topMiner = leaderboards.miners[0];
  const topMinerName = topMiner && topMiner.meters > 0 ? topMiner.name : null;
  const topMinerMeters = topMiner ? topMiner.meters : 0;
  useEffect(() => {
    if (!onSummary) return;
    onSummary(topMinerName ? { name: topMinerName, meters: topMinerMeters } : null);
  }, [onSummary, topMinerName, topMinerMeters]);

  const entries: Entry[] = useMemo(() => {
    switch (category) {
      case 'mineurs':
        return leaderboards.miners.map((m) => ({
          key: normMat(m.matricule), matricule: m.matricule, name: m.name, sub: `Matricule ${m.matricule}`,
          value: m.meters, valueText: toFixedFr(m.meters, 1), unit: 'm',
          stats: [
            { label: 'Volées', text: String(m.rounds) },
            { label: 'Rendement', text: yieldText(m.m18, m.r18, m.m24, m.r24) },
            { label: 'ANFO', text: m.anfoPerMeter > 0 ? `${toFixedFr(m.anfoPerMeter, 1)} kg/m` : '—' },
            { label: 'Postes', text: String(m.shiftsCount) },
          ],
        }));
      case 'aides':
        return assistants.map((a) => ({
          key: normMat(a.matricule), matricule: a.matricule, name: a.name || a.matricule, sub: `Matricule ${a.matricule}`,
          value: a.totalMetersAssisted, valueText: toFixedFr(a.totalMetersAssisted, 1), unit: 'm',
          stats: [{ label: 'Volées assistées', text: String(a.roundsAssisted) }],
        }));
      case 'conducteurs':
        return leaderboards.drivers.map((d) => ({
          key: normMat(d.matricule), matricule: d.matricule, name: d.name, sub: `Matricule ${d.matricule}`,
          value: d.volume, valueText: toFixedFr(d.volume, 1), unit: 'm³',
          stats: [
            { label: 'Godets', text: String(d.godets) },
            { label: 'Par godet', text: d.avgVolumePerGodet > 0 ? `${toFixedFr(d.avgVolumePerGodet, 2)} m³` : '—' },
            { label: 'Postes', text: String(d.shiftsCount) },
          ],
        }));
      case 'chefs':
        return leaderboards.chiefs.map((c) => ({
          key: normMat(c.matricule), matricule: c.matricule, name: c.name, sub: `Matricule ${c.matricule}`,
          value: c.metersAchievementRate, valueText: pctText(c.metersAchievementRate), unit: c.metersAchievementRate === null ? '' : '%',
          tone: rateTone(c.metersAchievementRate),
          stats: [
            { label: 'Forage', text: `${toFixedFr(c.totalMetersUnderManagement, 1)}${c.totalPlannedMetersUnderManagement > 0 ? ` / ${toFixedFr(c.totalPlannedMetersUnderManagement, 1)}` : ''} m` },
            { label: 'Déblayage', text: `${toFixedFr(c.totalVolumeUnderManagement, 1)} m³` },
            { label: 'Postes dirigés', text: String(c.shiftsLed) },
          ],
        }));
      case 'equipes':
        return leaderboards.crews.map((cr) => ({
          key: cr.key, matricule: cr.treuilliste, name: getPersonnelName(cr.treuilliste),
          sub: cr.equipiers.length ? `avec ${cr.equipiers.map(getPersonnelName).join(' · ')}` : 'Treuilliste',
          value: cr.rate, valueText: pctText(cr.rate), unit: cr.rate === null ? '' : '%',
          tone: rateTone(cr.rate),
          stats: [
            { label: 'Wagons', text: `${cr.wagonsActual} / ${cr.wagonsTarget}` },
            { label: 'Par poste', text: toFixedFr(cr.wagonsPerPoste, 1) },
            { label: 'Postes', text: String(cr.postes) },
          ],
        }));
      case 'chantiers':
        return leaderboards.chantiersList.map((ch) => ({
          key: ch.id, name: ch.name, sub: normalizeSectorName(ch.sector) === 'Bure' ? 'Imiter Est (Bure)' : ch.sector,
          value: ch.meters, valueText: toFixedFr(ch.meters, 1), unit: 'm',
          stats: [
            { label: 'Volées', text: String(ch.rounds) },
            { label: 'Déblayé', text: `${toFixedFr(ch.volume, 1)} m³` },
            { label: 'Part du forage', text: `${toFixedFr(ch.share, 0)} %` },
          ],
        }));
      default:
        return [];
    }
  }, [category, leaderboards, assistants, getPersonnelName]);

  // Rang de chacun sur la période précédente (même catégorie, même règle de classement).
  const previousRank = useMemo(() => {
    const keys: string[] =
      category === 'mineurs' ? previous.miners.map((m) => normMat(m.matricule))
      : category === 'aides' ? (previousAssistants || []).map((a) => normMat(a.matricule))
      : category === 'conducteurs' ? previous.drivers.map((d) => normMat(d.matricule))
      : category === 'chefs' ? previous.chiefs.map((c) => normMat(c.matricule))
      : category === 'equipes' ? previous.crews.map((cr) => cr.key)
      : previous.chantiersList.map((ch) => ch.id);
    const map = new Map<string, number>();
    keys.forEach((k, i) => { if (!map.has(k)) map.set(k, i + 1); });
    return map;
  }, [category, previous, previousAssistants]);
  // Sans classement précédent (aucun registre scellé sur la période précédente), aucune évolution n'est affichée.
  const hasPrevious = previousRank.size > 0;
  const trendOf = (key: string, rank: number): Trend => {
    if (!hasPrevious) return null;
    const before = previousRank.get(key);
    return before === undefined ? 'new' : before - rank;
  };
  // Une personne n'est cliquable que si elle existe bien dans le fichier du personnel.
  const knownMatricules = useMemo(() => new Set(input.employees.map((e: any) => normMat(e.matricule))), [input.employees]);
  const dossierOf = (e: Entry): (() => void) | undefined =>
    onOpenDossier && e.matricule && knownMatricules.has(normMat(e.matricule)) ? () => onOpenDossier(e.matricule!) : undefined;

  const cat = CATEGORIES.find((c) => c.id === category)!;
  const top = entries.slice(0, 3);
  const rest = entries.slice(3);
  const visibleRest = showAll ? rest : rest.slice(0, 5);
  const leaderValue = Math.max(entries[0]?.value ?? 0, 0);
  const medalIcon = category === 'chantiers' ? <MapPin className="w-6 h-6" /> : undefined;
  // Ordre d'affichage sur grand écran : 2e à gauche, 1er au centre, 3e à droite.
  const stage = [top[1], top[0], top[2]].map((e, i) => (e ? { entry: e, rank: [2, 1, 3][i] } : null)).filter(Boolean) as Array<{ entry: Entry; rank: number }>;

  return (
    <div>
      {/* Catégories + bascule podium / tableau */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap gap-1 bg-slate-100 rounded-xl p-1" role="group" aria-label="Catégorie du classement">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => { setCategory(c.id); setShowAll(false); setView('podium'); }}
              aria-pressed={view === 'podium' && category === c.id}
              className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                view === 'podium' && category === c.id ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {c.icon}{c.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setView(view === 'podium' ? 'table' : 'podium')}
          className="inline-flex items-center gap-1.5 text-[10px] font-bold px-3 py-2 rounded-lg border border-[#E2C675] bg-white text-[#7C6A3E] hover:border-[#b8860b] transition-colors cursor-pointer"
        >
          {view === 'podium' ? <Table2 className="w-3.5 h-3.5" /> : <Trophy className="w-3.5 h-3.5" />}
          {view === 'podium' ? 'Tableau complet' : 'Revenir au podium'}
        </button>
      </div>

      {view === 'table' ? (
        <Suspense fallback={<div className="text-[11px] text-slate-400 text-center py-8">Chargement...</div>}>
          <GlobalRankings {...input} hideSectors />
        </Suspense>
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-[#E8E4DA] bg-white py-12 text-center">
          <p className="text-[12px] font-bold text-slate-500">Aucune donnée sur cette période pour « {cat.label} ».</p>
          <p className="text-[11px] text-slate-400 mt-1">Changez la période ci-dessus, ou attendez que les registres soient scellés.</p>
        </div>
      ) : (
        <>
          {/* Scène : les trois premiers sur leurs lingots */}
          <div key={category} className="dt-podium">
            <p className="relative text-center text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">{cat.rule}</p>
            <p className="relative text-center text-[10px] font-semibold text-slate-400 mt-1 mb-5">
              {hasPrevious ? `Flèches : évolution du rang par rapport à ${previousLabel}` : `Pas de classement sur ${previousLabel} : aucune évolution affichée`}
            </p>
            <div className="dt-podium__stage">
              {stage.map(({ entry, rank }) => {
                const open = dossierOf(entry);
                const Who: any = open ? 'button' : 'div';
                return (
                <div key={entry.key} className={`dt-podium__col dt-podium__col--${rank}`}>
                  <Who
                    {...(open ? { type: 'button', onClick: open, title: `Ouvrir le Dossier RH de ${entry.name}` } : {})}
                    className={`dt-podium__who ${open ? 'dt-podium__who--link' : ''}`}
                  >
                    {rank === 1 && <Crown className="w-5 h-5 mx-auto mb-1 text-[#b8860b]" aria-hidden="true" />}
                    <span className={`inline-block ${rank === 1 ? 'dt-podium__glory' : ''}`}>
                      <Medallion uid={uid} rank={rank} label={initials(entry.name)} icon={medalIcon} />
                    </span>
                    <span className={`block mt-2 font-black uppercase text-slate-800 leading-tight ${rank === 1 ? 'text-[14px]' : 'text-[12px]'}`}>
                      <span className="dt-podium__name">{entry.name}</span> <TrendBadge trend={trendOf(entry.key, rank)} versus={previousLabel} />
                    </span>
                    <span className="block text-[9px] font-semibold text-slate-400 mt-0.5 truncate" style={{ fontFamily: MONO }}>{entry.sub}</span>
                    <span className={`block mt-1.5 font-extrabold leading-none ${rank === 1 ? 'text-[30px]' : 'text-[22px]'}`} style={{ fontFamily: MONO, color: entry.tone ? TONE_TEXT[entry.tone] : '#0E2A38' }}>
                      {entry.valueText}{entry.unit && <span className={`font-bold text-slate-400 ${rank === 1 ? 'text-[14px]' : 'text-[11px]'}`}> {entry.unit}</span>}
                    </span>
                    <span className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-0.5">
                      {entry.stats.slice(0, rank === 1 ? 3 : 2).map((s) => <Stat key={s.label} label={s.label} text={s.text} />)}
                    </span>
                  </Who>
                  <div className={`dt-podium__ingot dt-podium__ingot--${rank}`} aria-hidden="true"><span>{rank}</span></div>
                </div>
                );
              })}
            </div>
          </div>

          {/* Les suivants : barre à l'échelle du premier */}
          {rest.length > 0 && (
            <div className="mt-4 rounded-2xl border border-[#E8E4DA] bg-white divide-y divide-[#F3EDDB]">
              {visibleRest.map((e, i) => {
                const ratio = leaderValue > 0 && e.value !== null ? Math.max(0, Math.min(e.value / leaderValue, 1)) : 0;
                const open = dossierOf(e);
                const rank = i + 4;
                return (
                  <div key={e.key} className="grid grid-cols-[2rem_minmax(0,2.4fr)_minmax(0,0.8fr)_auto] sm:grid-cols-[2.25rem_minmax(0,1.1fr)_minmax(0,0.9fr)_5.5rem_minmax(0,1.7fr)] items-center gap-3 px-4 py-2.5">
                    <span className="w-7 h-7 rounded-full border border-[#E2C675] bg-[#FFFCF1] grid place-items-center text-[11px] font-black text-[#7C6A3E]" style={{ fontFamily: MONO }}>{rank}</span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 min-w-0">
                        {open ? (
                          <button type="button" onClick={open} title={`Ouvrir le Dossier RH de ${e.name}`} className="text-[12px] font-black uppercase text-slate-800 truncate hover:underline decoration-[#b8860b] underline-offset-2 cursor-pointer text-left">{e.name}</button>
                        ) : (
                          <span className="text-[12px] font-black uppercase text-slate-800 truncate">{e.name}</span>
                        )}
                        <span className="shrink-0"><TrendBadge trend={trendOf(e.key, rank)} versus={previousLabel} /></span>
                      </span>
                      <span className="block text-[9px] font-semibold text-slate-400 truncate" style={{ fontFamily: MONO }}>{e.sub}</span>
                    </span>
                    <span className="block h-1.5 rounded-full bg-[#EFE9D8] overflow-hidden">
                      <span className="block h-full rounded-full" style={{ width: `${ratio * 100}%`, background: e.tone ? TONE_TEXT[e.tone] : '#0E2A38' }} />
                    </span>
                    <span className="text-right text-[13px] font-extrabold whitespace-nowrap" style={{ fontFamily: MONO, color: e.tone ? TONE_TEXT[e.tone] : '#0E2A38' }}>
                      {e.valueText}{e.unit && <span className="text-[10px] font-bold text-slate-400"> {e.unit}</span>}
                    </span>
                    <span className="hidden sm:flex justify-end gap-x-4 overflow-hidden">
                      {e.stats.slice(0, 2).map((s) => <Stat key={s.label} label={s.label} text={s.text} />)}
                    </span>
                  </div>
                );
              })}
              {rest.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAll(!showAll)}
                  className="w-full flex items-center justify-center gap-1.5 py-2.5 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  {showAll ? 'Réduire la liste' : `Voir les ${rest.length - 5} suivants`}
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showAll ? 'rotate-180' : ''}`} />
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
