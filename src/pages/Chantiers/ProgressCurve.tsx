import React, { useMemo } from 'react';
import { fmtNum, toFixedFr, axisTickFr } from '../../lib/formatNumber';
import { Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Line, ComposedChart, ReferenceLine } from 'recharts';

export interface MeterageSeriesPoint {
  key: string;
  label: string;
  /** null = point à venir (pas encore de registre) : la courbe s'arrête au lieu de tomber à 0. */
  meterage: number | null;
  rounds: number;
  planned: number;
  meterage18: number;
  rounds18: number;
  meterage24: number;
  rounds24: number;
}

interface ProgressCurveProps {
  series: MeterageSeriesPoint[];
  granularity: 'month' | 'day';
  onPointClick?: (point: MeterageSeriesPoint) => void;
  target?: number;
  targetLabel?: string;
}

const CustomTooltip: React.FC<any> = ({ active, payload, label, targetLabel, granularity, avgDaily }) => {
  if (!active || !payload || !payload.length) return null;
  const p = payload[0].payload as MeterageSeriesPoint & { cumPct?: number | null };
  if (p.meterage === null) return null;
  return (
    <div className="bg-[#fdfcfa] border border-[#ECE4D3] rounded-xl shadow-lg px-3.5 py-2.5 text-xs">
      <p className="font-black uppercase text-[#9C8552] text-[10px] tracking-wider mb-1">
        {granularity === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(p.key)
          ? new Date(p.key + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
          : label}
      </p>
      <p className="text-[#1B2A44]">
        <span className="font-bold">Métrage réalisé :</span> <span className="font-mono font-black text-[#C9962E]">{toFixedFr(p.meterage, 1)} m</span>
      </p>
      {p.rounds18 > 0 && (
        <p className="text-[#1B2A44]">
          <span className="font-bold">Moyenne 1,8 m :</span> <span className="font-mono font-black text-[#C9962E]">{toFixedFr(p.meterage18 / p.rounds18, 2)} m/volée</span> <span className="text-[#9C8552] text-[11px]">({p.rounds18} v.)</span>
        </p>
      )}
      {p.rounds24 > 0 && (
        <p className="text-[#1B2A44]">
          <span className="font-bold">Moyenne 2,4 m :</span> <span className="font-mono font-black text-[#C9962E]">{toFixedFr(p.meterage24 / p.rounds24, 2)} m/volée</span> <span className="text-[#9C8552] text-[11px]">({p.rounds24} v.)</span>
        </p>
      )}
      {granularity === 'day' && p.meterage === 0 && (
        <p className="text-[#9C8552] text-[11px] italic">Aucun métrage réalisé ce jour</p>
      )}
      {granularity === 'day' && p.rounds > 0 && (
        <p className="text-[#1B2A44]">
          <span className="font-bold">Volées du jour :</span> <span className="font-mono font-black text-[#C9962E]">{p.rounds}</span>
        </p>
      )}
      {granularity === 'day' && avgDaily > 0 && p.meterage > 0 && (
        <p className="text-[#9C8552] text-[11px]">
          vs moyenne journalière ({toFixedFr(avgDaily, 1)} m) : <span className={`font-mono font-bold ${p.meterage >= avgDaily ? 'text-[#3B8F5C]' : 'text-[#C1633F]'}`}>{p.meterage >= avgDaily ? '+' : ''}{toFixedFr(p.meterage - avgDaily, 1)} m</span>
        </p>
      )}
      {p.planned > 0 && (
        <p className="text-[#9C8552] text-[11px] mt-1 pt-1 border-t border-[#ECE4D3]">
          Prévu (planning) : <span className="font-mono">{toFixedFr(p.planned, 1)} m</span>
        </p>
      )}
      {typeof p.cumPct === 'number' && (
        <p className="text-[#9C8552] text-[11px] mt-1 pt-1 border-t border-[#ECE4D3]">
          {targetLabel || "Cumul vers l'objectif"} : <span className="font-mono font-bold text-[#B3A480]">{fmtNum(p.cumPct)} %</span>
        </p>
      )}
    </div>
  );
};

function starPath(cx: number, cy: number, outerR: number, innerR: number): string {
  let path = '';
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    path += (i === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1) + ' ';
  }
  return path + 'Z';
}

export const ProgressCurve: React.FC<ProgressCurveProps> = ({ series, granularity, onPointClick, target, targetLabel }) => {
  const peakIndex = useMemo(() => {
    if (series.length === 0) return -1;
    let idx = 0;
    let max = series[0].meterage ?? 0;
    series.forEach((p, i) => { if ((p.meterage ?? 0) > max) { max = p.meterage ?? 0; idx = i; } });
    return max > 0 ? idx : -1;
  }, [series]);

  // Statistiques du mois (mode jour) : total, jours actifs, moyenne par jour actif, meilleur jour
  const dayStats = useMemo(() => {
    if (granularity !== 'day') return null;
    const total = series.reduce((a, p) => a + (p.meterage ?? 0), 0);
    const activeDays = series.filter(p => (p.meterage ?? 0) > 0).length;
    const avgDaily = activeDays > 0 ? total / activeDays : 0;
    const best = series.reduce((b, p) => ((p.meterage ?? 0) > (b?.meterage ?? 0) ? p : b), null as MeterageSeriesPoint | null);
    // Jours écoulés seulement (les jours à venir ne sont pas des jours « sans activité »)
    const daysCount = series.filter(p => p.meterage !== null).length;
    return { total, activeDays, avgDaily, best, daysCount };
  }, [series, granularity]);

  const data = useMemo(() => {
    if (!target || target <= 0) return series;
    let cum = 0;
    return series.map(p => {
      if (p.meterage === null) return { ...p, cumPct: null };
      cum += p.meterage;
      // Pourcentage réel, jamais plafonné : un dépassement du prévu doit se voir
      return { ...p, cumPct: +(cum / target * 100).toFixed(1) };
    });
  }, [series, target]);

  const renderPeakDot = (props: any) => {
    const { cx, cy, index, payload } = props;
    if (payload?.meterage === null || cx == null || cy == null) return <g key={`dot-${index}`} />;
    if (index === peakIndex) {
      return <path key={`dot-${index}`} d={starPath(cx, cy, 7, 3)} fill="#C9962E" stroke="#fdfcfa" strokeWidth={1} />;
    }
    return <circle key={`dot-${index}`} cx={cx} cy={cy} r={3} fill="#C9962E" strokeWidth={0} />;
  };

  return (
    <>
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart
        data={data}
        margin={{ top: 10, right: target ? 8 : 10, left: 4, bottom: 0 }}
        onClick={(state: any) => {
          if (onPointClick && state && state.activePayload && state.activePayload[0]) {
            onPointClick(state.activePayload[0].payload);
          }
        }}
      >
        <defs>
          <linearGradient id="colorGoldFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#C9962E" stopOpacity={0.22} />
            <stop offset="95%" stopColor="#C9962E" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#F1EAD6" vertical={false} />
        <XAxis dataKey="label" interval={0} tick={{ fontSize: granularity === 'day' ? 9 : 10, fill: '#B3A480', fontWeight: 700 }} axisLine={{ stroke: '#ECE4D3' }} tickLine={false} />
        <YAxis yAxisId="left" tick={{ fontSize: 10, fill: '#B3A480', fontWeight: 700 }} axisLine={false} tickLine={false} width={52} tickFormatter={axisTickFr} />
        {target ? (
          <YAxis yAxisId="pct" orientation="right" domain={[0, (dataMax: number) => Math.max(100, Math.ceil((dataMax || 0) / 10) * 10)]} tick={{ fontSize: 9, fill: '#B3A480' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} width={44} />
        ) : null}
        <Tooltip content={<CustomTooltip targetLabel={targetLabel} granularity={granularity} avgDaily={dayStats?.avgDaily ?? 0} />} cursor={{ stroke: '#E4D5A8', strokeDasharray: '4 4' }} />

        {/* Halo doré : même tracé, plus épais et transparent, dessiné derrière la ligne principale */}
        <Line yAxisId="left" type="monotone" dataKey="meterage" stroke="#D9AE4E" strokeOpacity={0.35} strokeWidth={9} dot={false} activeDot={false} isAnimationActive={false} />

        <Area
          yAxisId="left"
          type="monotone"
          dataKey="meterage"
          stroke="#C9962E"
          strokeWidth={2.5}
          fill="url(#colorGoldFill)"
          dot={renderPeakDot}
          activeDot={{ r: 5, fill: '#C9962E', cursor: 'pointer' }}
          isAnimationActive={false}
        />

        {granularity === 'day' && dayStats && dayStats.avgDaily > 0 && (
          <ReferenceLine yAxisId="left" y={dayStats.avgDaily} stroke="#3B8F5C" strokeDasharray="5 4" strokeWidth={1.2} />
        )}

        {granularity === 'day' && series.some(p => p.planned > 0) && (
          <Line
            yAxisId="left"
            type="monotone"
            dataKey="planned"
            stroke="#B3A480"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
            isAnimationActive={false}
          />
        )}

        {target ? (
          <Line
            yAxisId="pct"
            type="monotone"
            dataKey="cumPct"
            stroke="#B3A480"
            strokeWidth={1.3}
            strokeDasharray="3 3"
            dot={false}
            isAnimationActive={false}
          />
        ) : null}
      </ComposedChart>
    </ResponsiveContainer>
    {dayStats && (
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 mt-2 px-1 text-[11px] font-bold text-[#9C8552]">
        <span>Total du mois : <strong className="font-mono text-[#1B2A44]">{toFixedFr(dayStats.total, 1)} m</strong></span>
        <span>Jours actifs : <strong className="font-mono text-[#1B2A44]">{dayStats.activeDays}</strong> / {dayStats.daysCount}</span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-0.5 border-t-2 border-dashed border-[#3B8F5C]" />
          Avancement moyen par jour actif : <strong className="font-mono text-[#3B8F5C]">{toFixedFr(dayStats.avgDaily, 1)} m</strong>
        </span>
        {dayStats.best && dayStats.best.meterage > 0 && (
          <span>Meilleur jour : <strong className="font-mono text-[#1B2A44]">{dayStats.best.label} ({fmtNum(dayStats.best.meterage)} m)</strong></span>
        )}
      </div>
    )}
    </>
  );
};
