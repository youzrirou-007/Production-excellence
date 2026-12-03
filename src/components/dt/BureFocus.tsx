import React from 'react';
import { ResponsiveContainer, AreaChart, Area, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { toFixedFr, fmtNum, chartTooltipFormatter } from '../../lib/formatNumber';
import { rateOf, rateTone, type RateTone } from '../../lib/sectorAggregates';

/* ──────────────────────────────────────────────────────────────────────────
   Focus Bure Imiter Est (Espace DT).
   En haut, trois lectures sur la période choisie : métrage arraché, déblayage des
   deux scooptrams du Bure, extraction de l'équipe dédiée. En bas, l'évolution
   quotidienne sur la même période, en trois courbes côte à côte ; un clic sur un
   jour ouvre cette journée dans le Journal de la Mine.
   Même langage que les cadrans des secteurs : ivoire, or, bleu ardoise, et la règle
   unique des taux (vert ≥ 100 %, ambre 80–99 %, rouge < 80 %).
   ────────────────────────────────────────────────────────────────────────── */

export type BurePeriod = 'jour' | 'semaine' | 'mois';

export interface BureFocusData {
  meterage: number;
  meteragePlan: number;
  wagonsActual: number;
  wagonsTarget: number;
  engineGodets: Record<string, number>;
  otherEngineGodets: Record<string, number>;
}

const TONE_COLOR: Record<RateTone, string> = { ok: '#1E8E5A', warn: '#D97706', bad: '#B42318', none: '#94A3B8' };
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const SLATE = '#0E2A38';
const GOLD = '#B8860B';
const PERIOD_LABEL: Record<BurePeriod, string> = { jour: 'Dernier jour scellé', semaine: '7 derniers jours', mois: 'Mois en cours' };

/** Petit cadran (même dessin que le sous-cadran « Bure » de la Santé des secteurs). */
const MiniRing: React.FC<{ uid: string; pct: number | null }> = ({ uid, pct }) => {
  const tone = rateTone(pct);
  const fill = pct === null ? 0 : Math.max(0, Math.min(pct, 100)) / 100;
  const r = 23.5;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 64 64" width="64" height="64" className="shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-bz`} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#F7E3A1" /><stop offset="45%" stopColor="#D9B45A" /><stop offset="100%" stopColor="#9C7A2B" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="#FFF9E3" stroke={`url(#${uid}-bz)`} strokeWidth="2.5" />
      <circle cx="32" cy="32" r={r} fill="none" stroke="#F0E2B6" strokeWidth="5" />
      {fill > 0 && (
        <circle className="dt-dial__arc" cx="32" cy="32" r={r} fill="none" stroke={TONE_COLOR[tone]} strokeWidth="5" strokeLinecap="round"
          strokeDasharray={`${fill * c} ${c}`} transform="rotate(-90 32 32)" />
      )}
      <text x="32" y="36.5" textAnchor="middle" style={{ fontFamily: MONO, fontSize: 12.5, fontWeight: 800, fill: pct === null ? '#94A3B8' : SLATE }}>
        {pct === null ? '—' : `${toFixedFr(pct, 0)}%`}
      </text>
    </svg>
  );
};

const Tile: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
    <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-3">{label}</p>
    {children}
  </div>
);

const ChartCard: React.FC<{ title: string; unit: string; empty: boolean; emptyText: string; legend?: React.ReactNode; children: React.ReactNode }> = ({ title, unit, empty, emptyText, legend, children }) => (
  <div className="rounded-2xl border border-[#E8E4DA] bg-white px-3 pt-4 pb-3">
    <h4 className="text-center text-[12px] font-black uppercase tracking-wider text-slate-800">{title}</h4>
    <p className="text-center text-[10px] font-semibold text-slate-400 mt-0.5">{unit}</p>
    <div className="h-4 mt-1 flex items-center justify-center gap-4 text-[10px] font-bold text-slate-500">{legend}</div>
    {empty ? (
      <div className="h-[170px] flex items-center justify-center text-center text-[11px] font-semibold text-slate-400 px-4">{emptyText}</div>
    ) : (
      <div className="h-[170px]">{children}</div>
    )}
  </div>
);

const axisTick = { fontSize: 9, fill: '#94A3B8' };

export const BureFocus: React.FC<{
  period: BurePeriod;
  onPeriod: (p: BurePeriod) => void;
  /** « 15/11/2026 » ou « 10/11/2026 → 16/11/2026 ». */
  rangeLabel: string;
  /** Période des courbes : « 10/11/2026 → 16/11/2026 » ou « 7 jours jusqu'au 15/11/2026 ». */
  chartLabel: string;
  data: BureFocusData;
  godetsTrend: Array<Record<string, number | string>>;
  volumeTrend: Array<{ iso: string; date: string; volume: number }>;
  wagonsTrend: Array<{ iso: string; date: string; wagons: number }>;
  /** Clic sur un jour d'une courbe (date AAAA-MM-JJ). */
  onDay?: (iso: string) => void;
}> = ({ period, onPeriod, rangeLabel, chartLabel, data, godetsTrend, volumeTrend, wagonsTrend, onDay }) => {
  const uid = React.useId().replace(/:/g, '');
  const g1 = data.engineGodets['ST2G 1'] || 0;
  const g3 = data.engineGodets['ST2G 3'] || 0;
  const gTotal = g1 + g3;
  const share1 = gTotal > 0 ? (g1 / gTotal) * 100 : 50;
  const others = Object.entries(data.otherEngineGodets);

  const godetsEmpty = !godetsTrend.some((d) => Number(d['ST2G 1']) > 0 || Number(d['ST2G 3']) > 0);
  const volumeEmpty = !volumeTrend.some((d) => d.volume > 0);
  const wagonsEmpty = !wagonsTrend.some((d) => d.wagons > 0);

  // Clic sur un jour d'une courbe → cette journée dans le Journal de la Mine.
  // Le graphique donne l'indice (ou le libellé) du jour survolé ; on retrouve sa date complète dans la série.
  const clickOn = (series: Array<Record<string, number | string>>) => (e: any) => {
    if (!onDay || !e) return;
    const rawIdx = e.activeTooltipIndex ?? e.activeIndex;
    const idx = rawIdx === null || rawIdx === undefined || rawIdx === '' ? NaN : Number(rawIdx);
    const point = Number.isInteger(idx) ? series[idx] : series.find((d) => d.date === e.activeLabel);
    const iso = point?.iso;
    if (typeof iso === 'string') onDay(iso);
  };
  const chartStyle = onDay ? { cursor: 'pointer' } : undefined;
  // Sur une courte période, chaque jour est marqué d'un point ; sur un mois, la courbe seule reste lisible.
  const dots = godetsTrend.length <= 10 ? { r: 2.5 } : false;

  return (
    <div>
      {/* Période des trois lectures */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex gap-1 bg-slate-100 rounded-lg p-1" role="group" aria-label="Période affichée">
            {(['jour', 'semaine', 'mois'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onPeriod(p)}
                aria-pressed={period === p}
                className={`text-[10px] font-bold px-3 py-1.5 rounded-md transition-colors cursor-pointer ${period === p ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                {PERIOD_LABEL[p]}
              </button>
            ))}
          </div>
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{rangeLabel}</p>
        </div>
        <p className="text-[10px] font-semibold text-slate-400">2 scooptrams dédiés : ST2G 1 et ST2G 3</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Tile label="Métrage arraché">
          <div className="flex items-center gap-4">
            <MiniRing uid={`${uid}m`} pct={rateOf(data.meterage, data.meteragePlan)} />
            <div className="min-w-0">
              <p className="text-[22px] font-extrabold leading-none text-[#0E2A38]" style={{ fontFamily: MONO }}>
                {toFixedFr(data.meterage, 1)}<span className="text-[12px] font-bold text-slate-400"> m</span>
              </p>
              <p className="text-[11px] font-semibold text-slate-500 mt-1.5">
                {data.meteragePlan > 0 ? `sur ${toFixedFr(data.meteragePlan, 1)} m prévus` : 'aucun métrage prévu'}
              </p>
            </div>
          </div>
        </Tile>

        <Tile label="Déblayage · godets">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-[22px] font-extrabold leading-none text-[#0E2A38]" style={{ fontFamily: MONO }}>
              {gTotal}<span className="text-[12px] font-bold text-slate-400"> godets</span>
            </p>
          </div>
          {/* Équilibre entre les deux engins : un engin à l'arrêt se voit tout de suite */}
          <div className="mt-3 flex h-2 rounded-full overflow-hidden bg-[#EFE9D8]">
            {gTotal > 0 && <span className="block h-full" style={{ width: `${share1}%`, background: SLATE }} />}
            {gTotal > 0 && <span className="block h-full" style={{ width: `${100 - share1}%`, background: GOLD }} />}
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] font-bold">
            <span className="flex items-center gap-1.5 text-slate-700"><span className="w-2 h-2 rounded-full" style={{ background: SLATE }} />ST2G 1 <span style={{ fontFamily: MONO }}>{g1}</span></span>
            <span className="flex items-center gap-1.5 text-slate-700"><span style={{ fontFamily: MONO }}>{g3}</span> ST2G 3<span className="w-2 h-2 rounded-full" style={{ background: GOLD }} /></span>
          </div>
        </Tile>

        <Tile label="Extraction · équipe dédiée">
          <div className="flex items-center gap-4">
            <MiniRing uid={`${uid}w`} pct={rateOf(data.wagonsActual, data.wagonsTarget)} />
            <div className="min-w-0">
              <p className="text-[22px] font-extrabold leading-none text-[#0E2A38]" style={{ fontFamily: MONO }}>
                {data.wagonsActual}<span className="text-[12px] font-bold text-slate-400"> wagon{data.wagonsActual > 1 ? 's' : ''}</span>
              </p>
              <p className="text-[11px] font-semibold text-slate-500 mt-1.5">
                {data.wagonsTarget > 0 ? `sur ${data.wagonsTarget} prévus` : 'aucun objectif prévu'}
              </p>
            </div>
          </div>
        </Tile>
      </div>

      {others.length > 0 && (
        <p className="mt-4 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
          Godets saisis au Bure sur un autre engin que ST2G 1 / ST2G 3 : {others.map(([e, g]) => `${e} (${g} godets)`).join(', ')}. Vérifier la saisie des registres concernés.
        </p>
      )}

      {/* Évolution quotidienne sur la période choisie */}
      <div className="flex items-center gap-3 mt-7 mb-4">
        <span className="h-px flex-1 bg-[#E8E4DA]" />
        <p className="text-[11px] font-black uppercase tracking-widest text-[#7C6A3E] text-center">Évolution quotidienne · {chartLabel}</p>
        <span className="h-px flex-1 bg-[#E8E4DA]" />
      </div>
      {onDay && (
        <p className="text-center text-[10px] font-semibold text-slate-400 -mt-2 mb-4">Cliquez sur un jour d'une courbe pour l'ouvrir dans le Journal de la Mine.</p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <ChartCard
          title="Godets par engin"
          unit="godets par jour"
          empty={godetsEmpty}
          emptyText="Aucun déblayage saisi au Bure sur cette période."
          legend={<>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-0.5 rounded" style={{ background: SLATE }} />ST2G 1</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-0.5 rounded" style={{ background: GOLD }} />ST2G 3</span>
          </>}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={godetsTrend} margin={{ top: 6, right: 8, bottom: 0, left: -18 }} onClick={clickOn(godetsTrend)} style={chartStyle}>
              <CartesianGrid vertical={false} stroke="#F1EBDA" />
              <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={{ stroke: '#E8E4DA' }} interval="preserveStartEnd" minTickGap={24} />
              <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip formatter={chartTooltipFormatter} />
              <Line type="monotone" dataKey="ST2G 1" stroke={SLATE} strokeWidth={2} dot={dots} activeDot={{ r: 5 }} />
              <Line type="monotone" dataKey="ST2G 3" stroke={GOLD} strokeWidth={2} dot={dots} activeDot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Volume déblayé" unit="m³ par jour" empty={volumeEmpty} emptyText="Aucun volume déblayé saisi au Bure sur cette période.">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={volumeTrend} margin={{ top: 6, right: 8, bottom: 0, left: -18 }} onClick={clickOn(volumeTrend)} style={chartStyle}>
              <defs>
                <linearGradient id={`${uid}-vol`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={GOLD} stopOpacity={0.32} /><stop offset="100%" stopColor={GOLD} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#F1EBDA" />
              <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={{ stroke: '#E8E4DA' }} interval="preserveStartEnd" minTickGap={24} />
              <YAxis tick={axisTick} tickLine={false} axisLine={false} />
              <Tooltip formatter={(v: number) => [`${fmtNum(v, 1)} m³`, 'Volume']} />
              <Area type="monotone" dataKey="volume" stroke={GOLD} strokeWidth={2} fill={`url(#${uid}-vol)`} dot={dots} activeDot={{ r: 5 }} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Wagons extraits" unit="wagons par jour" empty={wagonsEmpty} emptyText="Aucune extraction saisie sur cette période.">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={wagonsTrend} margin={{ top: 6, right: 8, bottom: 0, left: -18 }} onClick={clickOn(wagonsTrend)} style={chartStyle}>
              <defs>
                <linearGradient id={`${uid}-wag`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={SLATE} stopOpacity={0.26} /><stop offset="100%" stopColor={SLATE} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#F1EBDA" />
              <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={{ stroke: '#E8E4DA' }} interval="preserveStartEnd" minTickGap={24} />
              <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip formatter={(v: number) => [`${fmtNum(v, 0)} wagons`, 'Extraction']} />
              <Area type="monotone" dataKey="wagons" stroke={SLATE} strokeWidth={2} fill={`url(#${uid}-wag)`} dot={dots} activeDot={{ r: 5 }} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  );
};
