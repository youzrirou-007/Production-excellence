import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, ClipboardList } from 'lucide-react';
import { serverNow } from '../../lib/serverClock';
import { HOLES_DATA } from '../../pages/TechniqueMiniere/data';
import logoHydromines from '../../assets/images/hydromines-logo-transparent.webp';
import { prefersReducedMotion } from './VueEnsembleKit';

/* ──────────────────────────────────────────────────────────────────────────
   Poste en cours (Espace DT) : la galerie.
   Coupe en long d'une galerie : l'entrée est le début du poste, le front de taille
   sa fin. Le mineur avance avec l'heure ; derrière lui la galerie est éclairée,
   devant lui elle est encore sombre.
   Le déroulé vient de la page « Le Mineur Parfait » (10 étapes) et des horaires du site :
     0 h 00 → 1 h 20  préparation (étapes 1 à 5)
     1 h 20 → 6 h 00  forage (étapes 6 et 7)
     6 h 00 → 7 h 00  chargement et tir : la dernière heure du poste (étapes 8 et 9)
     7 h 00 → 8 h 00  remontée, registre (étape 10), relève — l'aérage tourne en permanence
   La galerie suit l'HORLOGE : elle ne montre aucune donnée de production en direct.
   ────────────────────────────────────────────────────────────────────────── */

const SHIFTS = [
  { key: 'Poste 1', label: 'Poste 1', start: 7 * 60, sky: 'day' as const },
  { key: 'Poste 2', label: 'Poste 2', start: 15 * 60, sky: 'dusk' as const },
  { key: 'Poste 3', label: 'Poste 3 (nuit)', start: 23 * 60, sky: 'night' as const },
];
const WORK = 7 * 60;      // durée du poste
const PREP_END = 80;      // début du forage : 1 h 20 après la prise de poste
const BLAST_START = 6 * 60; // dernière heure : chargement et tir
const CYCLE = 8 * 60;     // poste + heure de relève

type Phase = 'prep' | 'forage' | 'tir' | 'releve';

const PHASES: Array<{ id: Phase; label: string; from: number; to: number; steps: Array<[number, string]> }> = [
  { id: 'prep', label: 'Préparation', from: 0, to: PREP_END, steps: [[1, 'Prise de poste'], [2, 'Aérage'], [3, 'Arrosage'], [4, 'Purge'], [5, 'Matériel']] },
  { id: 'forage', label: 'Forage', from: PREP_END, to: BLAST_START, steps: [[6, 'Forage'], [7, 'Nettoyage des trous']] },
  { id: 'tir', label: 'Chargement et tir', from: BLAST_START, to: WORK, steps: [[8, 'Chargement'], [9, 'Pré-tir et mise à feu']] },
  { id: 'releve', label: 'Relève', from: WORK, to: CYCLE, steps: [[10, 'Registre']] },
];

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (minutesOfDay: number) => { const m = ((minutesOfDay % 1440) + 1440) % 1440; return `${pad(Math.floor(m / 60))}h${pad(m % 60)}`; };
const span = (minutes: number) => { const m = Math.max(0, Math.round(minutes)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${pad(m % 60)}`; };

/** Poste en cours et minutes écoulées depuis sa prise de poste (0 à 479 : le poste, puis l'heure de relève). */
const shiftAt = (minutesOfDay: number) => {
  for (let i = 0; i < SHIFTS.length; i++) {
    const elapsed = (minutesOfDay - SHIFTS[i].start + 1440) % 1440;
    if (elapsed < CYCLE) return { index: i, shift: SHIFTS[i], elapsed };
  }
  return { index: 0, shift: SHIFTS[0], elapsed: 0 };
};
const phaseOf = (elapsed: number): Phase => (elapsed < PREP_END ? 'prep' : elapsed < BLAST_START ? 'forage' : elapsed < WORK ? 'tir' : 'releve');

// Géométrie de la coupe (unités du dessin)
const W = 1000, H = 284;
const ROOF = 54, FLOOR = 236;
const X0 = 128, X1 = 902, FACE = 934;
const xOf = (elapsed: number) => X0 + ((X1 - X0) * Math.min(Math.max(elapsed, 0), WORK)) / WORK;
const HOLES_EMPTY = HOLES_DATA.filter((h) => h.type === 'vide').length;
const HOLES_CHARGED = HOLES_DATA.length - HOLES_EMPTY;
const pct = (x: number) => `${(x / W) * 100}%`;
const MONO = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' } as const;
const PUDDLES = [0.2, 0.47, 0.78].map((f) => X0 + (X1 - X0) * f);

/** Le mineur, de trois quarts dos : casque et lampe au chapeau, combinaison, bottes longues, logo au dos. */
const Miner: React.FC<{ walking: boolean }> = ({ walking }) => (
  <g className={walking ? 'dt-miner dt-miner--walking' : 'dt-miner'}>
    {/* jambe et botte arrière */}
    <g className="dt-miner__leg dt-miner__leg--b">
      <path d="M-10 -50 L-2 -50 L-1 -26 L-11 -26 Z" fill="#1F4154" />
      <path d="M-11.5 -28 h11 v22 q9 1 11 6 h-22 z" fill="#14191E" />
      <rect x="-11.5" y="-29" width="11" height="2.6" rx="1" fill="#2B333A" />
    </g>
    {/* jambe et botte avant */}
    <g className="dt-miner__leg dt-miner__leg--f">
      <path d="M2 -50 L11 -50 L12 -26 L2 -26 Z" fill="#24485C" />
      <path d="M1.5 -28 h11 v22 q9 1 11 6 h-22 z" fill="#181E24" />
      <rect x="1.5" y="-29" width="11" height="2.6" rx="1" fill="#30383F" />
      <rect x="2" y="-38" width="10" height="2.2" fill="#D8DEE2" opacity=".85" />
    </g>
    {/* bras arrière */}
    <path d="M-14 -78 q-5 10 -4 24 l5 0 q0 -12 3 -20 z" fill="#1F4154" />
    {/* buste : combinaison, bande réfléchissante, ceinture */}
    <path d="M-14 -80 Q0 -85 15 -80 L13 -49 L-11 -49 Z" fill="#24485C" />
    <rect x="-12.4" y="-58" width="26" height="2.4" fill="#D8DEE2" opacity=".85" />
    <rect x="-11.6" y="-51.5" width="25" height="3.4" rx="1" fill="#141A1F" />
    {/* batterie de la lampe à la ceinture, et son câble jusqu'au casque */}
    <rect x="-9" y="-55.5" width="7" height="6.5" rx="1.2" fill="#2B333A" />
    <path d="M-5.5 -55.5 C-9 -68 -6 -82 -2 -89" fill="none" stroke="#141A1F" strokeWidth="1.1" />
    {/* écusson HydroMines cousu dans le dos */}
    <rect x="-8.5" y="-78.5" width="18" height="18" rx="2.5" fill="#FFFDF6" stroke="#D9B45A" strokeWidth=".6" />
    <image href={logoHydromines} x="-8.2" y="-78.2" width="17.4" height="17.4" preserveAspectRatio="xMidYMid meet" />
    {/* bras avant */}
    <path d="M14 -79 q7 9 7 23 l-5 1 q-1 -11 -5 -18 z" fill="#2A5067" />
    <circle cx="18.5" cy="-54" r="3" fill="#141A1F" />
    <circle cx="-16" cy="-53" r="2.8" fill="#141A1F" />
    {/* nuque, casque, lampe au chapeau */}
    <rect x="-3" y="-87" width="7" height="6" rx="2" fill="#C49A78" />
    <path d="M-9 -90 Q-9 -103 2.5 -103 Q13 -103 13.5 -91 L19 -90.2 L19 -88.6 L-9 -88.6 Z" fill="#F6F1E2" stroke="#B9A877" strokeWidth=".7" />
    <path d="M-8.6 -92.2 H13.6" stroke="#D9B45A" strokeWidth="1.4" />
    <rect x="12.5" y="-98.5" width="5.2" height="4.6" rx="1" fill="#2B333A" />
    <circle cx="18" cy="-96.2" r="1.9" fill="#FFF6C9" />
  </g>
);

/** Front de taille vu de face : le gabarit 12 m² SMI (38 trous) du schéma de tir. */
const BlastFace: React.FC<{ phase: Phase }> = ({ phase }) => {
  const charged = phase === 'tir';
  return (
    <svg viewBox="70 50 860 650" className="w-full h-auto" role="img" aria-label={`Front de taille : gabarit 12 m², ${HOLES_DATA.length} trous`}>
      <path d="M 100 670 L 100 430 Q 100 200 500 80 Q 900 200 900 430 L 900 670 Z" fill="#F4EEDC" stroke="#8C7A4B" strokeWidth="7" strokeLinejoin="round" />
      <path d="M 100 670 L 900 670" stroke="#5F5335" strokeWidth="9" strokeLinecap="round" />
      {charged && HOLES_DATA.filter((h) => h.type !== 'vide').map((h) => (
        <path key={`n${h.id}`} d={`M ${h.x} ${h.y} Q ${(h.x + 500) / 2} ${h.y + 46} 500 690`} fill="none" stroke="#D97706" strokeWidth="2" opacity=".55" />
      ))}
      {HOLES_DATA.map((h) => (h.type === 'vide'
        ? <circle key={h.id} cx={h.x} cy={h.y} r="15" fill="#FFFDF6" stroke="#0E2A38" strokeWidth="5" />
        : <circle key={h.id} cx={h.x} cy={h.y} r="13" fill={charged ? '#D97706' : '#0E2A38'} stroke={charged ? '#7A4203' : 'none'} strokeWidth="3" />
      ))}
    </svg>
  );
};

/** Cadran 24 h : les trois postes, et l'aiguille sur l'heure actuelle. */
const DayDial: React.FC<{ uid: string; minutesOfDay: number; current: number }> = ({ uid, minutesOfDay, current }) => {
  const R = 40, C = 2 * Math.PI * R;
  const arc = (startMin: number, lengthMin: number, color: string, width: number, key: string) => (
    <circle key={key} cx="60" cy="60" r={R} fill="none" stroke={color} strokeWidth={width} strokeLinecap="butt"
      strokeDasharray={`${(lengthMin / 1440) * C} ${C}`} transform={`rotate(${(startMin / 1440) * 360 - 90} 60 60)`} />
  );
  const angle = (minutesOfDay / 1440) * 360;
  return (
    <svg viewBox="0 0 120 120" className="shrink-0 w-[84px] h-[84px] sm:w-28 sm:h-28" role="img" aria-label="Les trois postes sur 24 heures">
      <defs>
        <linearGradient id={`${uid}-dbz`} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#F7E3A1" /><stop offset="45%" stopColor="#D9B45A" /><stop offset="100%" stopColor="#9C7A2B" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="56" fill="#FFFCF1" stroke={`url(#${uid}-dbz)`} strokeWidth="3" />
      {arc(0, 1440, '#EFE9D8', 9, 'track')}
      {SHIFTS.map((s, i) => arc(s.start, WORK, i === current ? '#B8860B' : '#9FB0BA', 9, s.key))}
      <g transform={`rotate(${angle} 60 60)`}>
        <path d="M60 60 L60 12" stroke="#0E2A38" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="60" cy="13" r="3" fill="#0E2A38" />
      </g>
      {[0, 6, 12, 18].map((h) => {
        const a = ((h / 24) * 360 - 90) * (Math.PI / 180);
        return <text key={h} x={60 + 25 * Math.cos(a)} y={60 + 25 * Math.sin(a) + 3} textAnchor="middle" style={{ fontSize: 8.5, fontWeight: 800, fill: '#7F8EA0', paintOrder: 'stroke', stroke: '#FFFCF1', strokeWidth: 3, strokeLinejoin: 'round' }}>{h}h</text>;
      })}
      <circle cx="60" cy="60" r="4" fill="#0E2A38" />
    </svg>
  );
};

export const ShiftGallery: React.FC<{
  /** Chefs du poste en cours, par secteur. */
  chefs: Array<{ sector: string; chefName: string }>;
  onOpenGuide?: () => void;
  onOpenJournal?: () => void;
}> = ({ chefs, onOpenGuide, onOpenJournal }) => {
  const uid = React.useId().replace(/:/g, '');
  const rootRef = useRef<HTMLDivElement>(null);
  const [minutesOfDay, setMinutesOfDay] = useState(() => { const d = new Date(serverNow()); return d.getHours() * 60 + d.getMinutes(); });
  // L'heure avance une fois par minute : c'est la seule mise à jour de la scène.
  useEffect(() => {
    const tick = () => { const d = new Date(serverNow()); setMinutesOfDay(d.getHours() * 60 + d.getMinutes()); };
    const t = window.setInterval(tick, 30000);
    return () => window.clearInterval(t);
  }, []);

  // Arrivée : le mineur marche de l'entrée jusqu'à sa position, une seule fois, à l'ouverture du bloc.
  const still = prefersReducedMotion();
  const [arrived, setArrived] = useState(still);
  const [walking, setWalking] = useState(false);
  useEffect(() => {
    if (still) return;
    const a = window.setTimeout(() => { setArrived(true); setWalking(true); }, 80);
    const b = window.setTimeout(() => setWalking(false), 2300);
    return () => { window.clearTimeout(a); window.clearTimeout(b); };
  }, [still]);

  // Hors de l'écran, les animations sont mises en pause.
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => setPaused(!entries.some((e) => e.isIntersecting)));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const { index, shift, elapsed } = shiftAt(minutesOfDay);
  const phase = phaseOf(elapsed);
  const working = phase !== 'releve';

  // Sur petit écran la galerie dépasse la largeur : elle s'ouvre centrée sur le mineur.
  const scrollerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 1) return;
    const at = working ? xOf(elapsed) / W : 0.5;
    el.scrollLeft = at * el.scrollWidth - el.clientWidth / 2;
  }, [index, phase]); // eslint-disable-line react-hooks/exhaustive-deps
  const next = SHIFTS[(index + 1) % SHIFTS.length];
  const minerX = arrived ? xOf(elapsed) : X0 - 26;
  const litTo = working ? Math.max(minerX, X0) : X0;
  const active = PHASES.find((p) => p.id === phase)!;
  const endOfShift = shift.start + WORK;
  const sky = shift.sky;

  return (
    <div ref={rootRef} className={`dt-gallery-block ${paused ? 'dt-gallery--paused' : ''}`}>
      {/* Lecture du poste */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-4 min-w-0">
          <DayDial uid={uid} minutesOfDay={minutesOfDay} current={index} />
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Il est {clock(minutesOfDay)}</p>
            <p className="text-[20px] sm:text-[24px] font-extrabold leading-tight text-[#0E2A38]">
              {shift.label} <span className="text-[14px] font-bold text-slate-400 whitespace-nowrap">{clock(shift.start)} – {clock(endOfShift)}</span>
            </p>
            <p className="mt-1.5 flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide ${phase === 'tir' ? 'bg-amber-50 text-amber-700 border-amber-200' : phase === 'releve' ? 'bg-slate-100 text-slate-600 border-slate-200' : 'bg-[#FFF7DC] text-[#7C6A3E] border-[#E2C675]'}`}>
                {active.label} · étape{active.steps.length > 1 ? 's' : ''} {active.steps[0][0]}{active.steps.length > 2 ? ` à ${active.steps[active.steps.length - 1][0]}` : active.steps.length === 2 ? ` et ${active.steps[1][0]}` : ''}
              </span>
              <span className="text-[11px] font-semibold text-slate-500">
                {working
                  ? <>{span(elapsed)} écoulées · reste {span(WORK - elapsed)}{phase !== 'tir' ? <> · heure du tir dans {span(BLAST_START - elapsed)}</> : null}</>
                  : <>Poste terminé · relève : {next.label} à {clock(next.start)}</>}
              </span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {onOpenJournal && (
            <button type="button" onClick={onOpenJournal} className="inline-flex items-center gap-1.5 text-[10px] font-bold px-3 py-2 rounded-lg border border-[#E2C675] bg-white text-[#7C6A3E] hover:border-[#b8860b] transition-colors cursor-pointer">
              <ClipboardList className="w-3.5 h-3.5" />Journal du jour
            </button>
          )}
          {onOpenGuide && (
            <button type="button" onClick={onOpenGuide} className="inline-flex items-center gap-1.5 text-[10px] font-bold px-3 py-2 rounded-lg border border-[#E2C675] bg-white text-[#7C6A3E] hover:border-[#b8860b] transition-colors cursor-pointer">
              <BookOpen className="w-3.5 h-3.5" />Le Mineur Parfait
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_212px] gap-4 items-stretch">
        {/* La galerie */}
        <div className="min-w-0">
          <div ref={scrollerRef} className="dt-gallery-scroll">
          <div className="dt-gallery-scroll__inner">
          <div className="dt-gallery" data-sky={sky}>
            <div className="dt-gallery__rock" aria-hidden="true" />
            <svg viewBox={`0 0 ${W} ${H}`} className="relative block w-full h-auto" role="img"
              aria-label={working ? `${shift.label} : ${span(elapsed)} écoulées sur 7 heures, phase ${active.label}` : `${shift.label} terminé, relève à ${clock(next.start)}`}>
              <defs>
                <linearGradient id={`${uid}-dark`} x1="0" y1="0" x2="1" y2="0">
                  {working
                    ? <><stop offset="0%" stopColor="#8097A3" /><stop offset="55%" stopColor="#5C7785" /><stop offset="100%" stopColor="#445F6E" /></>
                    : <><stop offset="0%" stopColor="#B9C6CC" /><stop offset="55%" stopColor="#9FB0B9" /><stop offset="100%" stopColor="#8A9EA9" /></>}
                </linearGradient>
                <linearGradient id={`${uid}-lit`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FFF4CF" /><stop offset="55%" stopColor="#F2E3B6" /><stop offset="100%" stopColor="#DCCB9C" />
                </linearGradient>
                <linearGradient id={`${uid}-edge`} x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#F2E3B6" stopOpacity="1" /><stop offset="100%" stopColor="#F2E3B6" stopOpacity="0" />
                </linearGradient>
                <linearGradient id={`${uid}-beam`} x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#FFF9DC" stopOpacity=".9" /><stop offset="100%" stopColor="#FFF3BF" stopOpacity="0" />
                </linearGradient>
                <linearGradient id={`${uid}-shade`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0B1C26" stopOpacity=".34" /><stop offset="14%" stopColor="#0B1C26" stopOpacity="0" />
                  <stop offset="86%" stopColor="#0B1C26" stopOpacity="0" /><stop offset="100%" stopColor="#0B1C26" stopOpacity=".3" />
                </linearGradient>
                <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1">
                  {sky === 'day' && <><stop offset="0%" stopColor="#BFE3F7" /><stop offset="100%" stopColor="#FFF6DA" /></>}
                  {sky === 'dusk' && <><stop offset="0%" stopColor="#F6B46A" /><stop offset="60%" stopColor="#FBD9A0" /><stop offset="100%" stopColor="#FFEFCF" /></>}
                  {sky === 'night' && <><stop offset="0%" stopColor="#1B2E46" /><stop offset="100%" stopColor="#3B5673" /></>}
                </linearGradient>
                <clipPath id={`${uid}-clip`}><path d={`M96 ${ROOF + 3} Q300 ${ROOF - 5} 520 ${ROOF + 2} T${FACE} ${ROOF + 1} L${FACE} ${FLOOR} L96 ${FLOOR} Z`} /></clipPath>
              </defs>

              {/* Le jour à l'entrée : soleil du matin, fin de journée, ou nuit */}
              <rect x="0" y="0" width="100" height={FLOOR + 6} fill={`url(#${uid}-sky)`} />
              {sky === 'day' && <><circle cx="44" cy="52" r="34" fill="#FFF3B8" opacity=".55" /><circle cx="44" cy="52" r="17" fill="#FFE27A" /></>}
              {sky === 'dusk' && <><circle cx="40" cy="150" r="46" fill="#FFD27A" opacity=".5" /><circle cx="40" cy="150" r="20" fill="#F59E0B" /></>}
              {sky === 'night' && <>
                <circle cx="46" cy="50" r="15" fill="#F4F1E4" /><circle cx="52" cy="46" r="13" fill="#1F334C" />
                {[[18, 30], [72, 22], [84, 70], [22, 96], [66, 118], [34, 140]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" fill="#F4F1E4" opacity=".85" />)}
              </>}
              <path d={`M0 ${FLOOR - 26} Q40 ${FLOOR - 48} 100 ${FLOOR - 22} L100 ${FLOOR + 8} L0 ${FLOOR + 8} Z`} fill={sky === 'night' ? '#22384A' : '#B9A977'} />

              {/* La galerie : sombre devant, éclairée derrière le mineur */}
              <g clipPath={`url(#${uid}-clip)`}>
                <rect x="96" y="0" width={FACE - 96} height={H} fill={`url(#${uid}-dark)`} />
                <rect className="dt-gallery__lit" x="96" y="0" width={Math.max(0, litTo - 96)} height={H} fill={`url(#${uid}-lit)`} />
                {working && <rect className="dt-gallery__lit" x={litTo} y="0" width="46" height={H} fill={`url(#${uid}-edge)`} />}
                {sky !== 'night' && <path d={`M96 ${ROOF} L210 ${FLOOR} L96 ${FLOOR} Z`} fill="#FFFBE6" opacity=".55" />}
                {/* zone de tir : la dernière heure du poste */}
                <rect x={xOf(BLAST_START)} y={FLOOR - 7} width={X1 - xOf(BLAST_START) + 32} height="7" fill={`url(#${uid}-hz)`} opacity=".9" />
                {/* flaques : un peu d'eau par endroits */}
                {PUDDLES.map((px, i) => (
                  <g key={px}>
                    <ellipse cx={px} cy={FLOOR - 2.5} rx={i === 1 ? 34 : 24} ry="3.6" fill="#7FB4CC" opacity=".8" />
                    <ellipse cx={px - 5} cy={FLOOR - 3.2} rx={i === 1 ? 16 : 11} ry="1.1" fill="#E6F6FF" opacity={Math.abs(px - litTo) < 60 && working ? 0.95 : 0.45} />
                  </g>
                ))}
                {/* faisceau de la lampe */}
                {working && (
                  <g className="dt-gallery__miner" style={{ transform: `translate(${minerX}px, 0px)` }}>
                    <path d={`M18 ${FLOOR - 96} L236 ${FLOOR - 156} L236 ${FLOOR - 26} Z`} fill={`url(#${uid}-beam)`} />
                  </g>
                )}
                <rect x="96" y={ROOF - 8} width={FACE - 96} height={FLOOR - ROOF + 8} fill={`url(#${uid}-shade)`} />
              </g>
              <defs>
                <pattern id={`${uid}-hz`} width="16" height="7" patternUnits="userSpaceOnUse" patternTransform="skewX(-30)">
                  <rect width="16" height="7" fill="#F5C518" /><rect width="8" height="7" fill="#1B1F24" />
                </pattern>
              </defs>

              {/* rails */}
              <path d={`M100 ${FLOOR + 1} H${FACE - 26}`} stroke="#5E6B73" strokeWidth="2.6" />
              {Array.from({ length: 34 }, (_, i) => <rect key={i} x={106 + i * 24} y={FLOOR + 2.4} width="9" height="3" fill="#7A6A4A" opacity=".8" />)}

              {/* gaine d'aérage au toit : le ventilateur tourne en permanence */}
              <path d={`M104 ${ROOF + 15} H${FACE - 64}`} stroke="#E0B23A" strokeWidth="11" strokeLinecap="round" />
              <path d={`M104 ${ROOF + 12} H${FACE - 64}`} stroke="#F5D777" strokeWidth="2.5" strokeLinecap="round" opacity=".9" />
              {Array.from({ length: 9 }, (_, i) => <path key={i} d={`M${150 + i * 90} ${ROOF + 2} v8`} stroke="#3B4A54" strokeWidth="1.6" />)}
              <rect x="97" y={ROOF + 6} width="13" height="18" rx="3" fill="#5E6B73" /><circle cx="103.5" cy={ROOF + 15} r="4.6" fill="#2F3D47" />

              {/* cintres : un par heure, et sa lampe (allumée derrière le mineur) */}
              {Array.from({ length: 8 }, (_, h) => {
                const x = xOf(h * 60);
                const on = working ? h * 60 <= elapsed : false;
                return (
                  <g key={h}>
                    <path d={`M${x} ${FLOOR} V${ROOF + 2}`} stroke="#3B4A54" strokeWidth="3.2" opacity=".75" />
                    <path d={`M${x - 7} ${ROOF + 3} H${x + 7}`} stroke="#3B4A54" strokeWidth="3.2" strokeLinecap="round" opacity=".75" />
                    <circle cx={x + 9} cy={ROOF + 30} r="2.8" fill={on ? '#FFE9A0' : '#77868F'} />
                    {on && <circle cx={x + 9} cy={ROOF + 30} r="8" fill="#FFE9A0" opacity=".3" />}
                  </g>
                );
              })}

              {/* portail d'entrée */}
              <path d={`M90 ${FLOOR + 8} V${ROOF - 6} Q90 ${ROOF - 18} 104 ${ROOF - 18} V${ROOF + 2} H100 V${FLOOR + 8} Z`} fill="#D8CDB0" stroke="#8C7A4B" strokeWidth="1.5" />

              {/* front de taille et perforateur T23 sur sa béquille */}
              <path d={`M${FACE - 1} ${ROOF} q-8 36 -2 72 t1 ${FLOOR - ROOF - 72}`} fill="none" stroke="#1C2A33" strokeWidth="3" opacity=".7" />
              {phase === 'forage' && (
                <g>
                  {/* flexibles d'air et d'eau */}
                  <path d={`M${FACE - 104} ${FLOOR - 63} q-26 22 -34 60 h-60`} fill="none" stroke="#1C2A33" strokeWidth="2.2" strokeLinecap="round" opacity=".75" />
                  <path d={`M${FACE - 100} ${FLOOR - 60} q-18 26 -22 57 h-40`} fill="none" stroke="#2F6F8F" strokeWidth="1.6" strokeLinecap="round" opacity=".8" />
                  {/* béquille */}
                  <path d={`M${FACE - 84} ${FLOOR - 62} L${FACE - 110} ${FLOOR - 2}`} stroke="#5E6B73" strokeWidth="5.5" strokeLinecap="round" />
                  <path d={`M${FACE - 86} ${FLOOR - 58} L${FACE - 101} ${FLOOR - 24}`} stroke="#C9D3D9" strokeWidth="1.6" strokeLinecap="round" />
                  {/* fleuret, puis corps du perforateur */}
                  <path d={`M${FACE - 58} ${FLOOR - 74} L${FACE - 3} ${FLOOR - 87}`} stroke="#DCE4E8" strokeWidth="2" strokeLinecap="round" />
                  <path d={`M${FACE - 102} ${FLOOR - 63.5} L${FACE - 56} ${FLOOR - 74.5}`} stroke="#34434D" strokeWidth="11" strokeLinecap="round" />
                  <path d={`M${FACE - 92} ${FLOOR - 66} L${FACE - 70} ${FLOOR - 71.2}`} stroke="#E0B23A" strokeWidth="3.4" strokeLinecap="round" />
                  <circle cx={FACE - 105} cy={FLOOR - 62.6} r="3.2" fill="#1C2A33" />
                </g>
              )}
              {phase === 'tir' && (
                <g fill="none" stroke="#E08A0B" strokeWidth="1.6" strokeLinecap="round">
                  {[-150, -122, -94, -66, -38].map((dy) => (
                    <path key={dy} d={`M${FACE - 3} ${FLOOR + dy} Q${FACE - 26} ${FLOOR + dy + 10} ${FACE - 30} ${FLOOR - 4}`} opacity=".85" />
                  ))}
                  <path d={`M${FACE - 30} ${FLOOR - 4} H${xOf(BLAST_START) + 8}`} strokeDasharray="5 4" opacity=".85" />
                  <circle cx={FACE - 30} cy={FLOOR - 4} r="2.4" fill="#E08A0B" stroke="none" />
                </g>
              )}

              {/* le mineur */}
              {working && (
                <g className="dt-gallery__miner" style={{ transform: `translate(${minerX}px, ${FLOOR}px)` }}>
                  <ellipse cx="3" cy="1" rx="23" ry="3.4" fill="#0B1C26" opacity=".28" />
                  <Miner walking={walking} />
                </g>
              )}
            </svg>

            {/* Effets animés : posés au-dessus du dessin, qui reste fixe entre deux minutes */}
            <div className="dt-gallery__fx" aria-hidden="true">
              <div className="dt-gallery__airflow" style={{ left: `${(108 / W) * 100}%`, width: `${((FACE - 174) / W) * 100}%`, top: `${((ROOF + 15) / H) * 100}%` }}><i /></div>
              <div className="dt-gallery__dripline" style={{ left: `${(PUDDLES[1] / W) * 100}%`, top: `${((ROOF + 8) / H) * 100}%`, height: `${((FLOOR - ROOF - 12) / H) * 100}%` }} />
              <div className="dt-gallery__ripple" style={{ left: `${(PUDDLES[1] / W) * 100}%`, top: `${((FLOOR - 3) / H) * 100}%` }} />
              {working && (
                <div className="dt-gallery__dust" style={{ left: `${(minerX / W) * 100}%`, top: `${((FLOOR - 150) / H) * 100}%`, width: `${(236 / W) * 100}%`, height: `${(120 / H) * 100}%` }}>
                  {[[34, 40, 0], [54, 62, 1.3], [72, 30, 2.1], [46, 22, 0.6], [84, 70, 2.8]].map(([l, t, delay]) => (
                    <i key={l} style={{ left: `${l}%`, top: `${t}%`, animationDelay: `${delay}s` }} />
                  ))}
                </div>
              )}
              {!working && [0, 1, 2].map((i) => (
                <div key={i} className="dt-gallery__smoke" style={{ left: `${((FACE - 300 - i * 210) / W) * 100}%`, top: `${((ROOF + 10 + i * 26) / H) * 100}%`, animationDelay: `${i * -4}s` }} />
              ))}
            </div>

            {/* pancarte de relève */}
            {!working && (
              <div className="dt-gallery__sign">
                <p className="text-[11px] font-black uppercase tracking-wider text-[#0E2A38]">Heure du tir passée · galerie évacuée</p>
                <p className="text-[11px] font-semibold text-slate-600 mt-0.5">Aérage en cours : accès interdit 30 min minimum</p>
                <p className="text-[11px] font-bold text-[#7C6A3E] mt-0.5">Relève : {next.label} à {clock(next.start)}</p>
              </div>
            )}
          </div>

          {/* La ligne du temps du poste, alignée sur la galerie : heures, avancement, les trois temps */}
          <div className="relative h-4 mt-1.5" aria-hidden="true">
            {Array.from({ length: 8 }, (_, h) => (
              <span key={h} className="absolute -translate-x-1/2 text-[10px] font-black text-slate-500" style={{ left: pct(xOf(h * 60)), ...MONO }}>
                {clock(shift.start + h * 60).replace(/h00$/, 'h')}
              </span>
            ))}
          </div>
          <div className="relative h-2.5 mt-1" aria-hidden="true">
            <div className="absolute inset-y-0 rounded-full overflow-hidden bg-[#EDE7D6]" style={{ left: pct(X0), width: pct(X1 - X0) }}>
              <div className="absolute inset-y-0 right-0 dt-gallery__tirzone" style={{ width: `${((WORK - BLAST_START) / WORK) * 100}%` }} />
              <div className="absolute inset-y-0 left-0 dt-gallery__railfill" style={{ width: `${(Math.min(elapsed, WORK) / WORK) * 100}%` }} />
              <div className="absolute inset-y-0 w-px bg-white" style={{ left: `${(PREP_END / WORK) * 100}%` }} />
              <div className="absolute inset-y-0 w-px bg-white" style={{ left: `${(BLAST_START / WORK) * 100}%` }} />
            </div>
            {working && <span className="absolute top-1/2 w-3.5 h-3.5 -ml-[7px] -mt-[7px] rounded-full bg-[#0E2A38] ring-2 ring-white" style={{ left: pct(xOf(elapsed)) }} />}
          </div>
          <div className="relative h-4 mt-1" aria-hidden="true">
            {PHASES.slice(0, 3).map((p) => (
              <span key={p.id} className={`absolute -translate-x-1/2 whitespace-nowrap text-[9px] font-black uppercase tracking-wide ${p.id === phase ? 'text-[#7C6A3E]' : 'text-slate-400'}`} style={{ left: pct(xOf((p.from + p.to) / 2)) }}>
                {p.id === 'tir' ? 'Tir' : p.label}
              </span>
            ))}
          </div>

          </div>
          </div>

          {/* Les dix étapes du Mineur Parfait, rangées dans les quatre temps du poste */}
          <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[1.5fr_1fr_1.3fr_.75fr] gap-2">
            {PHASES.map((p) => {
              const state = p.id === phase ? 'now' : elapsed >= p.to ? 'done' : 'todo';
              return (
                <div key={p.id} className={`rounded-xl border px-3 py-2 ${state === 'now' ? 'border-[#D9B45A] bg-[#FFF9E3]' : state === 'done' ? 'border-[#E8E4DA] bg-white' : 'border-[#EEEAE0] bg-white opacity-60'}`}>
                  <p className="flex flex-wrap items-baseline justify-between gap-x-2">
                    <span className={`text-[10px] font-black uppercase tracking-wider ${state === 'now' ? 'text-[#7C6A3E]' : 'text-slate-500'}`}>{p.label}</span>
                    <span className="text-[9px] font-bold text-slate-400 whitespace-nowrap" style={MONO}>{clock(shift.start + p.from)}–{clock(shift.start + p.to)}</span>
                  </p>
                  <p className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-1">
                    {p.steps.map(([n, name]) => (
                      <span key={n} className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600 whitespace-nowrap">
                        <span className={`w-4 h-4 rounded-full grid place-items-center text-[8px] font-black ${state === 'now' ? 'bg-[#B8860B] text-white' : state === 'done' ? 'bg-[#0E2A38] text-white' : 'bg-slate-200 text-slate-500'}`}>{n}</span>
                        {name}
                      </span>
                    ))}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Front de taille et pancarte des chefs */}
        <div className="grid grid-cols-2 lg:grid-cols-1 gap-3 content-start">
          <div className="rounded-2xl border border-[#E8E4DA] bg-white p-3">
            <p className="text-center text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Front de taille</p>
            <p className="text-center text-[9px] font-semibold text-slate-400 mb-1.5">Gabarit 12 m² · {HOLES_DATA.length} trous</p>
            <BlastFace phase={phase} />
            <p className="mt-2 flex items-center gap-1.5 text-[10px] font-semibold text-slate-600">
              <span className={`w-2.5 h-2.5 rounded-full ${phase === 'tir' ? 'bg-[#D97706]' : 'bg-[#0E2A38]'}`} />{HOLES_CHARGED} trous {phase === 'tir' ? 'en chargement' : 'de mine'}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[10px] font-semibold text-slate-600">
              <span className="w-2.5 h-2.5 rounded-full border-2 border-[#0E2A38] bg-white" />{HOLES_EMPTY} trous vides (bouchon)
            </p>
          </div>
          <div className="rounded-2xl border border-[#D9B45A] bg-[#FFFCF1] p-3">
            <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-1.5">Chefs du poste</p>
            {chefs.map((c) => (
              <p key={c.sector} className="flex items-baseline justify-between gap-2 text-[11px] py-0.5">
                <span className="font-semibold text-slate-500 whitespace-nowrap">{c.sector}</span>
                <span className={`font-bold text-right ${c.chefName === 'Aucun' ? 'text-slate-300 italic' : 'text-slate-800'}`}>{c.chefName === 'Aucun' ? 'Non renseigné' : c.chefName}</span>
              </p>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
