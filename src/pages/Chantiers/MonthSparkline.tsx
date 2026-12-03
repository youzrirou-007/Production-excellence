import React from 'react';
import { ArrowUpRight, ArrowDownRight, ArrowRight } from 'lucide-react';
import { fmtNum } from '../../lib/formatNumber';
import { trendOf } from '../../lib/chantierInsights';

/**
 * Tendance des 6 derniers mois CLÔTURÉS d'un chantier (métrage réalisé par mois).
 * Un clic sur un point ouvre ce mois-là. La flèche compare le dernier mois au précédent (± 5 % = stable).
 */
interface Props {
  points: Array<{ month: string; label: string; meters: number }>;
  onPick?: (month: string) => void;
}

export const MonthSparkline: React.FC<Props> = ({ points, onPick }) => {
  const W = 84, H = 22, P = 3;
  const max = Math.max(...points.map(p => p.meters), 0);
  if (max <= 0) return <span className="text-[10px] text-slate-300">—</span>;
  const x = (i: number) => P + (i / Math.max(points.length - 1, 1)) * (W - 2 * P);
  const y = (v: number) => H - P - (v / max) * (H - 2 * P);
  const n = points.length;
  const trend = n >= 2 ? trendOf(points[n - 2].meters, points[n - 1].meters) : null;
  const Arrow = trend === 'up' ? ArrowUpRight : trend === 'down' ? ArrowDownRight : ArrowRight;
  const tColor = trend === 'up' ? 'text-[#3B8F5C]' : trend === 'down' ? 'text-[#C1633F]' : 'text-[#9C8552]';
  return (
    <span className="inline-flex items-center gap-1" onClick={e => e.stopPropagation()}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-label="Métrage des 6 derniers mois clôturés">
        <polyline points={points.map((p, i) => `${x(i)},${y(p.meters)}`).join(' ')} fill="none" stroke="#C9962E" strokeWidth={1.5} />
        {points.map((p, i) => (
          <circle
            key={p.month}
            cx={x(i)}
            cy={y(p.meters)}
            r={i === n - 1 ? 2.6 : 2}
            fill={i === n - 1 ? '#B8860B' : '#E0BC6E'}
            className={onPick ? 'cursor-pointer' : ''}
            onClick={() => onPick?.(p.month)}
          >
            <title>{`${p.label} : ${fmtNum(p.meters)} m`}</title>
          </circle>
        ))}
      </svg>
      {trend && <Arrow className={`w-3.5 h-3.5 ${tColor}`} aria-label={trend === 'up' ? 'en hausse' : trend === 'down' ? 'en baisse' : 'stable'} />}
    </span>
  );
};
