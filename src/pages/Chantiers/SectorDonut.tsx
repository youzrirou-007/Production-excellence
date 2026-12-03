import React, { useState } from 'react';
import { fmtNum } from '../../lib/formatNumber';

export interface SectorDonutSegment {
  id: string;
  label: string;
  color: string;
  meterage: number;
  plannedMeterage: number;
  progressPercent: number;
}

interface SectorDonutProps {
  segments: SectorDonutSegment[];
  totalMeterage: number;
  /** « de l'objectif » (vue globale) ou « du prévu » (vue mensuelle). */
  planLabel?: string;
}

const SIZE = 220;
const CENTER = SIZE / 2;
const RADIUS = 70;
const STROKE = 26;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export const SectorDonut: React.FC<SectorDonutProps> = ({ segments, totalMeterage, planLabel = "de l'objectif" }) => {
  const [hovered, setHovered] = useState<string | null>(null);
  const total = segments.reduce((acc, s) => acc + s.meterage, 0) || 1;

  let cumulativeFraction = 0;
  const arcs = segments.map(seg => {
    const fraction = seg.meterage / total;
    const startFraction = cumulativeFraction;
    cumulativeFraction += fraction;
        const dashLength = fraction * CIRCUMFERENCE;
    const dashOffset = -startFraction * CIRCUMFERENCE;
    return { ...seg, fraction, dashLength, dashOffset };
  });

  return (
    <div>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} style={{ width: '100%', height: 140 }} role="img" aria-label="Répartition du métrage réalisé entre les secteurs du site">
        <g transform={`rotate(-90 ${CENTER} ${CENTER})`}>
          {arcs.map(a => (
            <circle
              key={a.id}
              cx={CENTER}
              cy={CENTER}
              r={RADIUS}
              fill="none"
              stroke={a.color}
              strokeWidth={STROKE}
              strokeDasharray={`${a.dashLength} ${CIRCUMFERENCE}`}
              strokeDashoffset={a.dashOffset}
              style={{ cursor: 'pointer', opacity: hovered && hovered !== a.id ? 0.35 : 1, transition: 'opacity 0.15s' }}
              onMouseEnter={() => setHovered(a.id)}
              onMouseLeave={() => setHovered(null)}
            />
          ))}
        </g>
        <text x={CENTER} y={CENTER - 4} textAnchor="middle" style={{ fontSize: 15, fontWeight: 700, fill: '#1B2A44' }}>
          {fmtNum(totalMeterage)} m
        </text>
        <text x={CENTER} y={CENTER + 13} textAnchor="middle" style={{ fontSize: 10, fill: '#9C8552' }}>
          total
        </text>
      </svg>
      {/* Légende toujours visible (le survol ne doit pas être le seul moyen de lire les chiffres) */}
      <div className="mt-2 space-y-1">
        {arcs.map(a => (
          <div
            key={`legend-${a.id}`}
            onMouseEnter={() => setHovered(a.id)}
            onMouseLeave={() => setHovered(null)}
            className={`flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded-lg transition-colors ${hovered === a.id ? 'bg-[#FCF3E3]' : ''}`}
          >
            <span className="flex items-center gap-1.5 font-bold text-[#3A3226] whitespace-nowrap">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: a.color }} />
              {a.label}
            </span>
            <span className="text-right text-[#5B4A2A] leading-tight">
              <strong className="font-mono">{fmtNum(a.meterage)} m</strong>
              <span className="block text-[10px] text-[#9C8552]">
                {Math.round(a.fraction * 100)} % du total{a.plannedMeterage > 0 ? ` • ${a.progressPercent} % ${planLabel}` : ''}
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
