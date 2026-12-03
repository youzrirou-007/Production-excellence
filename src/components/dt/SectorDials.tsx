import React from 'react';
import { ChevronDown } from 'lucide-react';
import { toFixedFr, fmtNum } from '../../lib/formatNumber';
import { rateTone, type RateTone } from '../../lib/sectorAggregates';

/* ──────────────────────────────────────────────────────────────────────────
   Santé des secteurs (Espace DT) : un cadran par secteur.
   L'arc se remplit jusqu'au taux de réalisation du forage (réel ÷ prévu) et prend
   la couleur de la règle unique des taux (vert ≥ 100 %, ambre 80–99 %, rouge < 80 %).
   L'arc fin intérieur suit le déblayage (m³ réalisés ÷ prévus), avec la même règle.
   Le Bure Imiter Est est un sous-cadran DANS le cadran d'Imiter Est : il est compté
   avec ce secteur et suivi à part, exactement comme sur le terrain.
   ────────────────────────────────────────────────────────────────────────── */

export interface SectorDialData {
  name: string;
  reel: number;
  plan: number;
  /** Taux de réalisation du forage ; `null` = rien de planifié ou registre non scellé. */
  pct: number | null;
  /** Part du secteur dans les mètres réalisés du jour, en %. */
  contribution: number;
  rounds: number;
  vol: number;
  planVol: number;
  /** Taux de réalisation du déblayage (m³ réalisés ÷ prévus) ; `null` = rien de planifié. */
  volPct: number | null;
  /** Rendement de tir par barre, en m/volée ; `null` = aucune volée comptée avec cette barre. */
  yield18: number | null;
  yield24: number | null;
  /** kg d'explosifs par mètre foré ; `null` = aucun mètre foré. */
  anfoPerMeter: number | null;
  chantierBreakdown: { chantier: string; meterage: number }[];
}

export interface BureDialData {
  reel: number;
  plan: number;
  pct: number | null;
}

const TONE_COLOR: Record<RateTone, string> = { ok: '#1E8E5A', warn: '#D97706', bad: '#B42318', none: '#94A3B8' };
const TONE_LABEL: Record<RateTone, string> = { ok: 'Dans le plan', warn: 'À surveiller', bad: 'En retard', none: 'Rien de planifié' };
const TONE_CHIP: Record<RateTone, string> = {
  ok: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warn: 'bg-amber-50 text-amber-700 border-amber-200',
  bad: 'bg-rose-50 text-rose-700 border-rose-200',
  none: 'bg-slate-100 text-slate-500 border-slate-200',
};
/** Couleur d'identité de chaque secteur (la pastille à côté du nom). */
const SECTOR_GEM: Record<string, string> = { 'Imiter 1': '#B8323A', 'Imiter 2': '#1A8FD1', 'Imiter Est': '#8C98A6' };

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const CX = 100;
const CY = 96;
const R = 70;
const CIRC = 2 * Math.PI * R;
const SWEEP = 0.75; // l'arc couvre 270°, ouvert vers le bas
const rateText = (pct: number | null) => (pct === null ? '—' : `${toFixedFr(pct, 0)} %`);

/** Point du cadran à la fraction f de l'arc (0 = début, 1 = 100 %), au rayon r. */
const at = (f: number, r: number) => {
  const a = ((135 + 270 * f) * Math.PI) / 180;
  return { x: CX + r * Math.cos(a), y: CY + r * Math.sin(a) };
};

const R_VOL = 58.5;
const CIRC_VOL = 2 * Math.PI * R_VOL;

const Dial: React.FC<{ uid: string; sector: SectorDialData; bure?: BureDialData | null; sealed: boolean; onBure?: () => void }> = ({ uid, sector, bure, sealed, onBure }) => {
  const tone = rateTone(sector.pct);
  const fill = sector.pct === null ? 0 : Math.max(0, Math.min(sector.pct, 100)) / 100;
  const over = sector.pct !== null && sector.pct > 100 ? Math.min((sector.pct - 100) / 100, 1) : 0;
  const R_OVER = 79.5;
  const CIRC_OVER = 2 * Math.PI * R_OVER;

  const vTone = rateTone(sector.volPct);
  const vFill = sector.volPct === null ? 0 : Math.max(0, Math.min(sector.volPct, 100)) / 100;

  const bTone = rateTone(bure?.pct ?? null);
  const bFill = bure && bure.pct !== null ? Math.max(0, Math.min(bure.pct, 100)) / 100 : 0;
  const BR = 20;
  const BCY = 168;

  return (
    <svg viewBox="0 0 200 200" className="dt-dial w-full max-w-[210px] mx-auto" role="img"
      aria-label={`${sector.name} : ${sector.pct === null ? 'aucun taux' : `${toFixedFr(sector.pct, 0)} % du plan`}${bure ? `, Bure ${rateText(bure.pct)}` : ''}`}>
      <defs>
        <radialGradient id={`${uid}-face`} cx="72%" cy="18%" r="95%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="38%" stopColor="#FFFCF1" />
          <stop offset="100%" stopColor="#F6EFDB" />
        </radialGradient>
        <linearGradient id={`${uid}-bezel`} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#F7E3A1" />
          <stop offset="45%" stopColor="#D9B45A" />
          <stop offset="100%" stopColor="#9C7A2B" />
        </linearGradient>
        <filter id={`${uid}-shadow`} x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="-3" dy="5" stdDeviation="5" floodColor="#4A3A16" floodOpacity=".22" />
        </filter>
      </defs>

      {/* Boîtier : lunette dorée et cadran ivoire éclairé depuis le haut à droite */}
      <circle cx={CX} cy={CY} r="86" fill={`url(#${uid}-face)`} stroke={`url(#${uid}-bezel)`} strokeWidth="3" filter={`url(#${uid}-shadow)`} />

      {/* Graduations : un repère tous les 10 %, le seuil de 80 % en rouge, l'objectif de 100 % en or */}
      {Array.from({ length: 11 }, (_, i) => {
        const f = i / 10;
        const p1 = at(f, 53);
        const p2 = at(f, i === 8 || i === 10 ? 47 : i % 5 === 0 ? 49 : 50.5);
        return (
          <line key={i} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y}
            stroke={i === 8 ? '#B42318' : i === 10 ? '#B8860B' : '#C9BFA3'}
            strokeWidth={i === 8 || i === 10 ? 2 : 1} strokeLinecap="round" />
        );
      })}

      {/* Piste, puis arc de réalisation */}
      <circle cx={CX} cy={CY} r={R} fill="none" stroke="#ECE5D2" strokeWidth="11" strokeLinecap="round"
        strokeDasharray={`${SWEEP * CIRC} ${CIRC}`} transform={`rotate(135 ${CX} ${CY})`} />
      {fill > 0 && (
        <circle className="dt-dial__arc" cx={CX} cy={CY} r={R} fill="none" stroke={TONE_COLOR[tone]} strokeWidth="11" strokeLinecap="round"
          strokeDasharray={`${fill * SWEEP * CIRC} ${CIRC}`} transform={`rotate(135 ${CX} ${CY})`} />
      )}
      {/* Dépassement du plan : liseré d'or à l'extérieur de l'arc */}
      {over > 0 && (
        <circle cx={CX} cy={CY} r={R_OVER} fill="none" stroke="#B8860B" strokeWidth="2.5" strokeLinecap="round"
          strokeDasharray={`${over * SWEEP * CIRC_OVER} ${CIRC_OVER}`} transform={`rotate(135 ${CX} ${CY})`} />
      )}

      {/* Arc fin intérieur : déblayage (m³ réalisés ÷ prévus) */}
      <circle cx={CX} cy={CY} r={R_VOL} fill="none" stroke="#F1EBDA" strokeWidth="4" strokeLinecap="round"
        strokeDasharray={`${SWEEP * CIRC_VOL} ${CIRC_VOL}`} transform={`rotate(135 ${CX} ${CY})`} />
      {vFill > 0 && (
        <circle className="dt-dial__arc" cx={CX} cy={CY} r={R_VOL} fill="none" stroke={TONE_COLOR[vTone]} strokeWidth="4" strokeLinecap="round" opacity=".85"
          strokeDasharray={`${vFill * SWEEP * CIRC_VOL} ${CIRC_VOL}`} transform={`rotate(135 ${CX} ${CY})`} />
      )}

      {/* Lecture centrale */}
      <text x={CX} y={bure ? 90 : 96} textAnchor="middle" style={{ fontFamily: MONO, fontSize: 30, fontWeight: 800, letterSpacing: '-.03em', fill: sector.pct === null ? '#94A3B8' : '#0E2A38' }}>
        {sector.pct === null ? '—' : toFixedFr(sector.pct, 0)}
        {sector.pct !== null && <tspan dx="3" style={{ fontSize: 15, fontWeight: 700, fill: '#64748B' }}>%</tspan>}
      </text>
      <text x={CX} y={bure ? 107 : 114} textAnchor="middle" style={{ fontSize: 10.5, fontWeight: 700, fill: '#64748B' }}>
        {sealed ? toFixedFr(sector.reel, 1) : '—'} / {toFixedFr(sector.plan, 1)} m
      </text>
      {!sealed && (
        <text x={CX} y={bure ? 120 : 128} textAnchor="middle" style={{ fontSize: 8, fontWeight: 700, fill: '#94A3B8', textTransform: 'uppercase', letterSpacing: '.08em' }}>
          registre non scellé
        </text>
      )}

      {/* Sous-cadran du Bure, logé dans l'ouverture du cadran d'Imiter Est */}
      {bure && (
        <g
          onClick={onBure ? (e) => { e.stopPropagation(); onBure(); } : undefined}
          style={onBure ? { cursor: 'pointer' } : undefined}
          className="dt-dial__bure"
        >
          {onBure && <title>Ouvrir le Focus Bure Imiter Est</title>}
          <circle cx={CX} cy={BCY} r="28" fill="#FFF9E3" stroke={`url(#${uid}-bezel)`} strokeWidth="2.5" filter={`url(#${uid}-shadow)`} />
          <circle cx={CX} cy={BCY} r={BR + 3.5} fill="none" stroke="#F0E2B6" strokeWidth="4" />
          {bFill > 0 && (
            <circle className="dt-dial__arc" cx={CX} cy={BCY} r={BR + 3.5} fill="none" stroke={TONE_COLOR[bTone]} strokeWidth="4" strokeLinecap="round"
              strokeDasharray={`${bFill * 2 * Math.PI * (BR + 3.5)} ${2 * Math.PI * (BR + 3.5)}`} transform={`rotate(-90 ${CX} ${BCY})`} />
          )}
          <text x={CX} y={BCY - 4} textAnchor="middle" style={{ fontSize: 7.5, fontWeight: 800, letterSpacing: '.12em', fill: '#7C6A3E' }}>BURE</text>
          <text x={CX} y={BCY + 9} textAnchor="middle" style={{ fontFamily: MONO, fontSize: 11.5, fontWeight: 800, fill: bure.pct === null ? '#94A3B8' : '#0E2A38' }}>
            {rateText(bure.pct)}
          </text>
        </g>
      )}
    </svg>
  );
};

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-baseline justify-between gap-3 py-1.5 border-b border-[#F3EDDB] last:border-b-0">
    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</span>
    <span className="text-[12px] font-bold text-slate-800 text-right" style={{ fontFamily: MONO }}>{children}</span>
  </div>
);

export const SectorDials: React.FC<{
  sectors: SectorDialData[];
  bure: BureDialData | null;
  /** Faux = le registre de la journée n'est pas scellé : aucun taux n'est affiché. */
  sealed: boolean;
  scope: 'day' | 'month';
  onScope: (scope: 'day' | 'month') => void;
  /** « 15/11/2026 » ou « cumul de novembre 2026 ». */
  periodLabel: string;
  expanded: string | null;
  onToggle: (name: string | null) => void;
  /** Clic sur le sous-cadran du Bure. */
  onBure?: () => void;
}> = ({ sectors, bure, sealed, scope, onScope, periodLabel, expanded, onToggle, onBure }) => {
  const uid = React.useId().replace(/:/g, '');
  const open = sectors.find((s) => s.name === expanded) || null;
  const maxChantier = open ? Math.max(...open.chantierBreakdown.map((c) => c.meterage), 0) : 0;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex gap-1 bg-slate-100 rounded-lg p-1" role="group" aria-label="Période affichée">
            {([['day', 'Jour'], ['month', 'Mois']] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => onScope(val)}
                aria-pressed={scope === val}
                className={`text-[10px] font-bold px-3 py-1.5 rounded-md transition-colors cursor-pointer ${scope === val ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Réalisé ÷ prévu · {periodLabel}</p>
        </div>
        <p className="text-[10px] font-semibold text-slate-400">
          Arc épais : forage · arc fin : déblayage
          <span className="inline-block w-2 h-2 rounded-full align-middle ml-3 mr-1" style={{ background: TONE_COLOR.ok }} />≥ 100 %
          <span className="inline-block w-2 h-2 rounded-full align-middle ml-3 mr-1" style={{ background: TONE_COLOR.warn }} />80 – 99 %
          <span className="inline-block w-2 h-2 rounded-full align-middle ml-3 mr-1" style={{ background: TONE_COLOR.bad }} />&lt; 80 %
        </p>
      </div>
      {!sealed && (
        <p className="text-[11px] font-semibold text-slate-500 mb-4 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
          Le registre de cette journée n'est pas scellé : aucun taux n'est calculé. Choisissez un autre jour dans le Journal de la Mine.
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {sectors.map((s, i) => {
          const tone = rateTone(s.pct);
          const isOpen = expanded === s.name;
          const isEst = s.name === 'Imiter Est';
          return (
            <button
              key={s.name}
              type="button"
              onClick={() => onToggle(isOpen ? null : s.name)}
              aria-expanded={isOpen}
              className={`dt-dial-card text-left ${isOpen ? 'dt-dial-card--open' : ''}`}
            >
              <span className="flex items-center justify-between gap-2 mb-1">
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: SECTOR_GEM[s.name] || '#8C98A6' }} />
                  <span className="text-[13px] font-black uppercase tracking-wide text-slate-800 truncate">{s.name}</span>
                </span>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-wide ${TONE_CHIP[tone]}`}>
                  {sealed ? TONE_LABEL[tone] : 'Non scellé'}
                </span>
              </span>

              <Dial uid={`${uid}${i}`} sector={s} bure={isEst ? bure : null} sealed={sealed} onBure={onBure} />

              <span className="block mt-2">
                <Row label="Foré">{sealed ? toFixedFr(s.reel, 1) : '—'} m{s.plan > 0 ? <span className="text-slate-400 font-semibold"> / {toFixedFr(s.plan, 1)}</span> : null}</Row>
                <Row label="Volées tirées">{sealed ? s.rounds : '—'}</Row>
                <Row label="Déblayé">{sealed ? fmtNum(s.vol, 0) : '—'} m³{s.planVol > 0 ? <span className="text-slate-400 font-semibold"> / {fmtNum(s.planVol, 0)}</span> : null}</Row>
                <Row label="Rendement de tir">
                  {s.yield18 === null && s.yield24 === null ? '—' : (
                    <>
                      {s.yield18 !== null && <>1,8 m : {toFixedFr(s.yield18, 2)}</>}
                      {s.yield18 !== null && s.yield24 !== null && <span className="text-slate-300"> · </span>}
                      {s.yield24 !== null && <>2,4 m : {toFixedFr(s.yield24, 2)}</>}
                      <span className="text-slate-400 font-semibold"> m/v</span>
                    </>
                  )}
                </Row>
                <Row label="ANFO">{s.anfoPerMeter === null ? '—' : <>{toFixedFr(s.anfoPerMeter, 1)}<span className="text-slate-400 font-semibold"> kg/m</span></>}</Row>
                {isEst && bure && (
                  <Row label="Dont Bure">{sealed ? toFixedFr(bure.reel, 1) : '—'} m{bure.plan > 0 ? <span className="text-slate-400 font-semibold"> / {toFixedFr(bure.plan, 1)}</span> : null}</Row>
                )}
              </span>

              <span className="block mt-auto pt-3">
                <span className="flex items-baseline justify-between mb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Part des mètres du {scope === 'month' ? 'mois' : 'jour'}</span>
                  <span className="text-[11px] font-black text-[#7C6A3E]" style={{ fontFamily: MONO }}>{sealed ? `${toFixedFr(s.contribution, 0)} %` : '—'}</span>
                </span>
                <span className="block h-1.5 rounded-full bg-[#EFE9D8] overflow-hidden">
                  <span className="block h-full rounded-full bg-gradient-to-r from-[#b8860b] to-[#ffd700]" style={{ width: `${sealed ? Math.max(0, Math.min(s.contribution, 100)) : 0}%` }} />
                </span>
              </span>

              <span className="flex items-center justify-center gap-1 mt-3 text-[9px] font-black uppercase tracking-widest text-slate-400">
                {isOpen ? 'Masquer les chantiers' : 'Voir les chantiers'}
                <ChevronDown className={`w-3 h-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </span>
            </button>
          );
        })}
      </div>

      {open && (
        <div className="mt-4 rounded-2xl border border-[#E8E4DA] bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <span className="text-[12px] font-black uppercase tracking-wide text-slate-800">{open.name} — chantiers · {periodLabel}</span>
            <span className="text-[11px] font-bold text-[#b8860b]">{sealed ? `${toFixedFr(open.contribution, 0)} %` : '—'} des mètres du {scope === 'month' ? 'mois' : 'jour'}</span>
          </div>
          {open.chantierBreakdown.length === 0 ? (
            <p className="text-[11px] text-slate-400">Aucun mètre réalisé enregistré sur cette période.</p>
          ) : (
            <div className="space-y-2">
              {open.chantierBreakdown.map((c, ci) => (
                <div key={`${c.chantier}-${ci}`} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] items-center gap-3 text-[11px]">
                  <span className="text-slate-600 font-semibold truncate">{c.chantier}</span>
                  <span className="block h-1.5 rounded-full bg-[#EFE9D8] overflow-hidden">
                    <span className="block h-full rounded-full bg-[#0E2A38]" style={{ width: `${maxChantier > 0 ? (c.meterage / maxChantier) * 100 : 0}%` }} />
                  </span>
                  <span className="font-black text-slate-800" style={{ fontFamily: MONO }}>{toFixedFr(c.meterage, 1)} m</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
