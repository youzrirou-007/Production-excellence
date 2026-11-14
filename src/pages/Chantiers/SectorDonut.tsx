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
}

const SIZE = 220;
const CENTER = SIZE / 2;
const RADIUS = 70;
const STROKE = 26;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function pointOnCircle(angleDeg: number, r: number) {
  // angle measured clockwise from 12 o'clock
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: CENTER + r * Math.sin(rad),
    y: CENTER - r * Math.cos(rad)
  };
}

export const SectorDonut: React.FC<SectorDonutProps> = ({ segments, totalMeterage }) => {
  const [hovered, setHovered] = useState<string | null>(null);
  const total = segments.reduce((acc, s) => acc + s.meterage, 0) || 1;

  let cumulativeFraction = 0;
  const arcs = segments.map(seg => {
    const fraction = seg.meterage / total;
    const startFraction = cumulativeFraction;
    cumulativeFraction += fraction;
    const midAngle = (startFraction + fraction / 2) * 360;
    const outerPoint = pointOnCircle(midAngle, RADIUS + STROKE / 2 + 2);
    const labelPoint = pointOnCircle(midAngle, RADIUS + STROKE / 2 + 18);
    const dashLength = fraction * CIRCUMFERENCE;
    const dashOffset = -startFraction * CIRCUMFERENCE;
    const isRightSide = Math.sin((midAngle * Math.PI) / 180) >= 0;
    return { ...seg, fraction, dashLength, dashOffset, outerPoint, labelPoint, isRightSide };
  });

  const hoveredSeg = arcs.find(a => a.id === hovered);

  return (
    <div>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} style={{ width: '100%', height: 150 }} role="img" aria-label="Répartition du métrage réalisé entre les secteurs du site">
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
          total site
        </text>
        {arcs.map(a => (
          <g key={`label-${a.id}`}>
            <circle cx={a.outerPoint.x} cy={a.outerPoint.y} r={2.5} fill={a.color} />
            <line x1={a.outerPoint.x} y1={a.outerPoint.y} x2={a.labelPoint.x} y2={a.labelPoint.y} stroke={a.color} strokeWidth={1} />
            <text
              x={a.labelPoint.x + (a.isRightSide ? 3 : -3)}
              y={a.labelPoint.y}
              textAnchor={a.isRightSide ? 'start' : 'end'}
              style={{ fontSize: 10, fill: '#5B4A2A', fontWeight: 600 }}
            >
              {a.label}
            </text>
          </g>
        ))}
      </svg>
      <p className="text-[11px] text-[#9C8552] mt-1.5 min-h-[16px]">
        {hoveredSeg
          ? `${hoveredSeg.label} — ${hoveredSeg.meterage.toFixed(0)}/${hoveredSeg.plannedMeterage.toFixed(0)} m, avancement ${hoveredSeg.progressPercent}%, ${Math.round(hoveredSeg.fraction * 100)}% du métrage total`
          : 'Survolez un secteur pour le détail'}
      </p>
    </div>
  );
};
