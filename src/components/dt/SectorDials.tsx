import React from 'react';
import { ChevronDown } from 'lucide-react';
import { toFixedFr, fmtNum, fmtGrillage } from '../../lib/formatNumber';
import { rateTone, type RateTone } from '../../lib/sectorAggregates';

/* ──────────────────────────────────────────────────────────────────────────
   Santé des secteurs (Espace DT) : un cadran par secteur.
   L'arc se remplit jusqu'au taux d'avancement (réel ÷ prévu) dans la couleur du secteur
   (Imiter 1 rouge, Imiter 2 bleu, Imiter Est vert) ; l'état (vert ≥ 100 %, ambre 80–99 %, rouge < 80 %)
   est écrit en toutes lettres sous le cadran.
   L'arc fin intérieur suit le déblayage (m³ réalisés ÷ prévus), avec la même règle.
   Le Bure Imiter Est est un sous-cadran DANS le cadran d'Imiter Est : il est compté
   avec ce secteur et suivi à part, exactement comme sur le terrain.
   ────────────────────────────────────────────────────────────────────────── */

export interface ActivityRow {
  /** Avancement, Cheminée ou Creusement divers. */
  type: string;
  bar: string | null;
  /** Volées réalisées (volées à 0 m comprises). */
  rounds: number;
  ratees: number;
  meters: number;
  planRounds: number;
  planMeters: number;
  /** Mètres ÷ volées réalisées ; `null` = aucune volée réalisée. */
  avg: number | null;
}

export interface SectorDialData {
  name: string;
  /** Mètres réalisés des opérations d'avancement : ce que mesure le cadran (décision de Yahya, 4 déc. 2026). */
  reel: number;
  /** Mètres prévus des opérations d'avancement. */
  plan: number;
  /** Taux d'avancement ; `null` = rien de planifié en avancement, ou registre non scellé. */
  pct: number | null;
  /** Mètres de minage, tous types. */
  minage: number;
  /** Métrage total du secteur : minage + sondage T28 (le lingot en haut à droite). */
  totalMet: number;
  /** Une ligne par type d'avancement et par barre : tout est affiché, rien n'est filtré. */
  activity: ActivityRow[];
  sondage: { meters: number; lines: number; ratees: number };
  annex: { bolts: number; grillage: number; anchorHoles: number; petards: number; madHours: number };
  /** Part du secteur dans le métrage total de la période, en %. */
  contribution: number;
  rounds: number;
  /** Volées des seules lignes comptées au mètre (jamais un creusement divers) : base de la moyenne m/volée. */
  ratioRounds: number;
  vol: number;
  planVol: number;
  /** Taux de réalisation du déblayage (m³ réalisés ÷ prévus) ; `null` = rien de planifié. */
  volPct: number | null;
  /** kg d'ANFO par mètre de minage ; `null` = aucun mètre. */
  anfoPerMeter: number | null;
  anfo: number;
  tovex: number;
  chantierBreakdown: { chantier: string; meterage: number }[];
}

export interface BureDialData {
  reel: number;
  plan: number;
  pct: number | null;
}

const TONE_COLOR: Record<RateTone, string> = { ok: '#1E8E5A', warn: '#D97706', bad: '#B42318', none: '#94A3B8' };
const TONE_LABEL: Record<RateTone, string> = { ok: 'Dans le plan', warn: 'À surveiller', bad: 'En retard', none: 'Rien de planifié' };
/** Couleur d'identité de chaque secteur (la pastille à côté du nom). */
const SECTOR_GEM: Record<string, string> = { 'Imiter 1': '#B8323A', 'Imiter 2': '#1A8FD1', 'Imiter Est': '#4DB877' };

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
/** Couleur de chaque type d'activité (repère à gauche de la ligne). */
const TYPE_COLOR: Record<string, string> = {
  'Avancement': '#B8860B', 'Cheminée': '#4F6D8F', 'Creusement divers': '#9C6B30', 'Sondage T28': '#7A5CA8',
};
const barLabel = (bar: string | null) => (bar ? `barre ${bar.replace('m', '').replace('.', ',')} m` : 'barre non renseignée');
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
        <circle className="dt-dial__arc" cx={CX} cy={CY} r={R} fill="none" stroke={SECTOR_GEM[sector.name] || TONE_COLOR[tone]} strokeWidth="11" strokeLinecap="round"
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
      <text x={CX} y={bure ? 86 : 96} textAnchor="middle" style={{ fontFamily: MONO, fontSize: 30, fontWeight: 800, letterSpacing: '-.03em', fill: sector.pct === null ? '#94A3B8' : '#0E2A38' }}>
        {sector.pct === null ? '—' : toFixedFr(sector.pct, 0)}
        {sector.pct !== null && <tspan dx="3" style={{ fontSize: 15, fontWeight: 700, fill: '#64748B' }}>%</tspan>}
      </text>
      <text x={CX} y={bure ? 99 : 110} textAnchor="middle" style={{ fontSize: 7, fontWeight: 900, letterSpacing: '.08em', fill: '#9C7A2B' }}>
        TAUX D'AVANCEMENT
      </text>
      <text x={CX} y={bure ? 112 : 123} textAnchor="middle" style={{ fontSize: 9.5, fontWeight: 700, fill: '#64748B' }}>
        {sealed ? toFixedFr(sector.reel, 1) : '—'} / {toFixedFr(sector.plan, 1)} m
      </text>
      {!sealed && (
        <text x={CX} y={bure ? 124 : 136} textAnchor="middle" style={{ fontSize: 8, fontWeight: 700, fill: '#94A3B8', textTransform: 'uppercase', letterSpacing: '.08em' }}>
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
            <circle className="dt-dial__arc" cx={CX} cy={BCY} r={BR + 3.5} fill="none" stroke={SECTOR_GEM['Imiter Est']} strokeWidth="4" strokeLinecap="round"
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
  /** Métrage de la période, tous secteurs : le minage et le sondage T28, affichés au-dessus des cadrans. */
  totals?: { minage: number; sondage: number };
}> = ({ sectors, bure, sealed, scope, onScope, periodLabel, expanded, onToggle, onBure, totals }) => {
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
          Arc épais : avancement, couleur du secteur · arc fin : déblayage · état :
          <span className="inline-block w-2 h-2 rounded-full align-middle ml-2 mr-1" style={{ background: TONE_COLOR.ok }} />≥ 100 %
          <span className="inline-block w-2 h-2 rounded-full align-middle ml-3 mr-1" style={{ background: TONE_COLOR.warn }} />80 – 99 %
          <span className="inline-block w-2 h-2 rounded-full align-middle ml-3 mr-1" style={{ background: TONE_COLOR.bad }} />&lt; 80 %
        </p>
      </div>
      {!sealed && (
        <p className="text-[11px] font-semibold text-slate-500 mb-4 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
          Le registre de cette journée n'est pas scellé : aucun taux n'est calculé. Choisissez un autre jour dans le Journal de la Mine.
        </p>
      )}

      {totals && (
        <div className="dt-total-plate" role="group" aria-label="Métrage total de la période">
          <span className="dt-total-plate__label">Total métrage · {periodLabel}</span>
          <span className="dt-total-plate__value" style={{ fontFamily: MONO }}>
            {sealed ? toFixedFr(totals.minage + totals.sondage, 1) : '—'}<span className="dt-total-plate__unit">m</span>
          </span>
          {sealed && (
            <span className="dt-total-plate__bar" aria-hidden="true">
              {sectors.filter((x) => x.contribution > 0).map((x) => (
                <span
                  key={x.name}
                  className="dt-total-plate__seg"
                  style={{ flexGrow: x.contribution, background: SECTOR_GEM[x.name] || '#8C98A6' }}
                >
                  {x.contribution >= 9 && <span style={{ fontFamily: MONO }}>{toFixedFr(x.contribution, 0)} %</span>}
                </span>
              ))}
            </span>
          )}
          {totals.sondage > 0 && (
            <span className="dt-total-plate__split">
              Minage <b>{toFixedFr(totals.minage, 1)}</b> m
              <span className="dt-total-plate__dot" aria-hidden="true">·</span>
              Sondage T28 <b>{toFixedFr(totals.sondage, 1)}</b> m
            </span>
          )}
        </div>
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
                <span className="dt-dial-metric" title="Métrage réalisé du secteur (minage + sondage T28)">
                  {sealed
                    ? <><span style={{ fontFamily: MONO }}>{toFixedFr(s.totalMet, 1)}</span><span className="dt-dial-metric__u">m</span></>
                    : <span className="dt-dial-metric__none">Non scellé</span>}
                </span>
              </span>

              <Dial uid={`${uid}${i}`} sector={s} bure={isEst ? bure : null} sealed={sealed} onBure={onBure} />

              {/* État du taux d'avancement, en toutes lettres */}
              <span className={`flex justify-center mb-3 ${isEst && bure ? 'mt-4' : '-mt-1'}`}>
                <span className={`dt-dial-state dt-dial-state--${sealed ? tone : 'none'}`}>
                  <span className="dt-dial-state__dot" />
                  {sealed ? TONE_LABEL[tone] : 'Registre non scellé'}
                </span>
              </span>

              {/* Activités de la période : une ligne par type et par barre, rien n'est filtré */}
              <span className="dt-act" role="table" aria-label={`Activités ${s.name}`}>
                <span className="dt-act__row dt-act__row--head" role="row">
                  <span role="columnheader">Activité</span>
                  <span role="columnheader" title="Volées réalisées (à 0 m comprises)">Volées</span>
                  <span role="columnheader" title="Volées ratées">V.R</span>
                  <span role="columnheader" title="Mètres réalisés / prévus">Mètres</span>
                  <span role="columnheader" title="Mètres ÷ volées réalisées">Moy.</span>
                </span>
                {s.activity.length === 0 && s.sondage.meters === 0 && s.sondage.ratees === 0 ? (
                  <span className="dt-act__empty">Aucune activité de minage sur la période.</span>
                ) : null}
                {s.activity.map((a) => (
                  <span key={`${a.type}|${a.bar}`} className="dt-act__row" role="row"
                    title={`Prévu : ${a.planRounds} volée${a.planRounds > 1 ? 's' : ''} · ${toFixedFr(a.planMeters, 1)} m`}>
                    <span className="dt-act__label" role="cell">
                      <span className="dt-act__mark" style={{ background: TYPE_COLOR[a.type] || '#94A3B8' }} />
                      <span className="min-w-0">
                        <span className="dt-act__type">{a.type}</span>
                        <span className="dt-act__bar">{barLabel(a.bar)}</span>
                      </span>
                    </span>
                    <span className="dt-act__num" role="cell">{sealed ? a.rounds : '—'}</span>
                    <span className={`dt-act__num ${a.ratees > 0 ? 'dt-act__num--bad' : 'dt-act__num--mute'}`} role="cell">{sealed ? a.ratees : '—'}</span>
                    <span className="dt-act__num" role="cell">
                      {a.type === 'Creusement divers'
                        ? <span className="dt-act__num--mute" title="Payé au devis : jamais de mètres">Au devis</span>
                        : <span className={a.meters === 0 ? 'dt-act__num--mute' : ''}>{sealed ? toFixedFr(a.meters, 1) : '—'}</span>}
                      {a.planMeters > 0 && <span className="dt-act__plan">/ {toFixedFr(a.planMeters, 1)}</span>}
                    </span>
                    <span className="dt-act__num dt-act__num--avg" role="cell">{sealed && a.avg !== null ? toFixedFr(a.avg, 2) : '—'}</span>
                  </span>
                ))}
                {(s.sondage.meters > 0 || s.sondage.ratees > 0) && (
                  <span className="dt-act__row" role="row">
                    <span className="dt-act__label" role="cell">
                      <span className="dt-act__mark" style={{ background: TYPE_COLOR['Sondage T28'] }} />
                      <span className="min-w-0">
                        <span className="dt-act__type">Sondage T28</span>
                        <span className="dt-act__bar">{s.sondage.lines} ligne{s.sondage.lines > 1 ? 's' : ''} · non planifié</span>
                      </span>
                    </span>
                    <span className="dt-act__num dt-act__num--mute" role="cell">—</span>
                    <span className={`dt-act__num ${s.sondage.ratees > 0 ? 'dt-act__num--bad' : 'dt-act__num--mute'}`} role="cell">{sealed ? s.sondage.ratees : '—'}</span>
                    <span className="dt-act__num" role="cell">{sealed ? toFixedFr(s.sondage.meters, 1) : '—'}</span>
                    <span className="dt-act__num dt-act__num--mute" role="cell">—</span>
                  </span>
                )}
                <span className="dt-act__row dt-act__row--total" role="row">
                  <span role="cell">Total</span>
                  <span className="dt-act__num" role="cell">{sealed ? s.rounds : '—'}</span>
                  <span className="dt-act__num" role="cell">{sealed ? s.activity.reduce((n, a) => n + a.ratees, 0) + s.sondage.ratees : '—'}</span>
                  <span className="dt-act__num" role="cell">{sealed ? toFixedFr(s.totalMet, 1) : '—'}</span>
                  <span className="dt-act__num dt-act__num--avg" role="cell" title="Mètres de minage ÷ volées réalisées">{sealed && s.ratioRounds > 0 ? toFixedFr(s.minage / s.ratioRounds, 2) : '—'}</span>
                </span>
              </span>

              {/* Travaux annexes et consommations : seulement ce qui existe */}
              <span className="dt-act-chips">
                {s.annex.bolts > 0 && <span className="dt-chip"><b>{fmtNum(s.annex.bolts, 0)}</b> boulons</span>}
                {s.annex.grillage > 0 && <span className="dt-chip"><b>{fmtGrillage(s.annex.grillage)}</b> m² grillage</span>}
                {s.annex.anchorHoles > 0 && <span className="dt-chip"><b>{fmtNum(s.annex.anchorHoles, 0)}</b> trous d'ancrage</span>}
                {s.annex.petards > 0 && <span className="dt-chip"><b>{fmtNum(s.annex.petards, 0)}</b> pétards</span>}
                {s.annex.madHours > 0 && <span className="dt-chip"><b>{toFixedFr(s.annex.madHours, 1)}</b> h mise à disposition</span>}
              </span>
              <span className="block">
                <Row label="Déblayé">{sealed ? fmtNum(s.vol, 0) : '—'} m³{s.planVol > 0 ? <span className="text-slate-400 font-semibold"> / {fmtNum(s.planVol, 0)}</span> : null}</Row>
                <Row label="ANFO">{sealed ? fmtNum(s.anfo, 0) : '—'}<span className="text-slate-400 font-semibold"> kg</span>{s.anfoPerMeter !== null && <span className="text-slate-400 font-semibold"> · {toFixedFr(s.anfoPerMeter, 1)} kg/m</span>}</Row>
                <Row label="Tovex">{sealed ? toFixedFr(s.tovex, 1) : '—'}<span className="text-slate-400 font-semibold"> kg</span></Row>
                {isEst && bure && (
                  <Row label="Dont Bure (avancement)">{sealed ? toFixedFr(bure.reel, 1) : '—'} m{bure.plan > 0 ? <span className="text-slate-400 font-semibold"> / {toFixedFr(bure.plan, 1)}</span> : null}</Row>
                )}
              </span>

              <span className="block mt-auto pt-3">
                <span className="flex items-baseline justify-between mb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Part du métrage total</span>
                  <span className="text-[11px] font-black text-[#7C6A3E]" style={{ fontFamily: MONO }}>{sealed ? `${toFixedFr(s.contribution, 0)} %` : '—'}</span>
                </span>
                <span className="block h-1.5 rounded-full bg-[#EFE9D8] overflow-hidden">
                  <span className="block h-full rounded-full" style={{ width: `${sealed ? Math.max(0, Math.min(s.contribution, 100)) : 0}%`, background: SECTOR_GEM[s.name] || '#b8860b' }} />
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
