import React, { useMemo } from 'react';
import { Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Line, ComposedChart } from 'recharts';

export interface MeterageSeriesPoint {
  key: string;
  label: string;
  meterage: number;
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

const CustomTooltip: React.FC<any> = ({ active, payload, label, targetLabel }) => {
  if (!active || !payload || !payload.length) return null;
  const p = payload[0].payload as MeterageSeriesPoint & { cumPct?: number };
  return (
    <div className="bg-[#fdfcfa] border border-[#ECE4D3] rounded-xl shadow-lg px-3.5 py-2.5 text-xs">
      <p className="font-black uppercase text-[#9C8552] text-[10px] tracking-wider mb-1">{label}</p>
      <p className="text-[#1B2A44]">
        <span className="font-bold">Métrage réalisé :</span> <span className="font-mono font-black text-[#C9962E]">{p.meterage} m</span>
      </p>
      {p.rounds18 > 0 && (
        <p className="text-[#1B2A44]">
          <span className="font-bold">Moyenne 1.8m :</span> <span className="font-mono font-black text-[#C9962E]">{(p.meterage18 / p.rounds18).toFixed(2)} m/volée</span> <span className="text-[#9C8552] text-[11px]">({p.rounds18} v.)</span>
        </p>
      )}
      {p.rounds24 > 0 && (
        <p className="text-[#1B2A44]">
          <span className="font-bold">Moyenne 2.4m :</span> <span className="font-mono font-black text-[#C9962E]">{(p.meterage24 / p.rounds24).toFixed(2)} m/volée</span> <span className="text-[#9C8552] text-[11px]">({p.rounds24} v.)</span>
        </p>
      )}
      {p.planned > 0 && (
        <p className="text-[#9C8552] text-[11px] mt-1 pt-1 border-t border-[#ECE4D3]">
          Planifié : <span className="font-mono">{p.planned.toFixed(1)} m</span>
        </p>
      )}
      {typeof p.cumPct === 'number' && (
        <p className="text-[#9C8552] text-[11px] mt-1 pt-1 border-t border-[#ECE4D3]">
          {targetLabel || "Cumul vers l'objectif"} : <span className="font-mono font-bold text-[#B3A480]">{p.cumPct}%</span>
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
    let max = series[0].meterage;
    series.forEach((p, i) => { if (p.meterage > max) { max = p.meterage; idx = i; } });
    return max > 0 ? idx : -1;
  }, [series]);

  const data = useMemo(() => {
    if (!target || target <= 0) return series;
    let cum = 0;
    return series.map(p => {
      cum += p.meterage;
      return { ...p, cumPct: Math.min(100, +(cum / target * 100).toFixed(1)) };
    });
  }, [series, target]);

  const renderPeakDot = (props: any) => {
    const { cx, cy, index } = props;
    if (index === peakIndex) {
      return <path key={`dot-${index}`} d={starPath(cx, cy, 7, 3)} fill="#C9962E" stroke="#fdfcfa" strokeWidth={1} />;
    }
    return <circle key={`dot-${index}`} cx={cx} cy={cy} r={3} fill="#C9962E" strokeWidth={0} />;
  };

  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart
        data={data}
        margin={{ top: 10, right: target ? 34 : 10, left: -20, bottom: 0 }}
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
        <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#B3A480', fontWeight: 700 }} axisLine={{ stroke: '#ECE4D3' }} tickLine={false} />
        <YAxis yAxisId="left" tick={{ fontSize: 10, fill: '#B3A480', fontWeight: 700 }} axisLine={false} tickLine={false} width={40} />
        {target ? (
          <YAxis yAxisId="pct" orientation="right" domain={[0, 100]} tick={{ fontSize: 9, fill: '#B3A480' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} width={30} />
        ) : null}
        <Tooltip content={<CustomTooltip targetLabel={targetLabel} />} cursor={{ stroke: '#E4D5A8', strokeDasharray: '4 4' }} />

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

        {granularity === 'day' && (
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
  );
};
