import React from 'react';
import { classifyYieldOrNull, avgPerRound, barLabelOf } from '../lib/yieldClassification';
import { ALL_BARS, type BarTotalsMap, type BarType } from '../lib/operationTypes';
import { toFixedFr } from '../lib/formatNumber';

interface YieldByBarProps {
  meterage18?: number;
  rounds18?: number;
  meterage24?: number;
  rounds24?: number;
  /** Cumul par barre (toutes barres, cheminée comprise) : prioritaire sur les champs 1,8 / 2,4 m. */
  byBar?: BarTotalsMap | null;
  /** Affiche le nombre de volées entre parenthèses. Défaut : true. */
  showCount?: boolean;
  /** 'col' (une pastille par ligne, défaut) ou 'row' (côte à côte). */
  layout?: 'col' | 'row';
  size?: 'sm' | 'md' | 'lg';
  /** Texte affiché si aucune barre n'a de volée. Défaut : « — ». */
  emptyLabel?: string;
  className?: string;
}

const LEVEL_CLASS = {
  performant: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  acceptable: 'bg-amber-50 text-amber-800 border-amber-200',
  faible: 'bg-rose-50 text-rose-800 border-rose-200',
  /** Barre sans seuil (cheminée sans seuil réglé) : affichage neutre, jamais rouge. */
  neutre: 'bg-slate-50 text-slate-700 border-slate-200',
} as const;

const SIZE_CLASS = {
  sm: 'text-[9.5px] px-1.5 py-0.5',
  md: 'text-[10.5px] px-2 py-0.5',
  lg: 'text-sm px-2.5 py-1',
} as const;

/**
 * Affiche la moyenne de rendement (m/volée) PAR BARRE : une pastille par barre présente (cheminée comprise),
 * chacune colorée avec les seuils de sa propre barre (neutre sans seuil). Les barres ne sont jamais mélangées.
 * Une barre sans volée n'est pas affichée ; si aucune barre n'a de volée, affiche `emptyLabel`.
 */
export const YieldByBar: React.FC<YieldByBarProps> = ({
  meterage18 = 0,
  rounds18 = 0,
  meterage24 = 0,
  rounds24 = 0,
  byBar,
  showCount = true,
  layout = 'col',
  size = 'md',
  emptyLabel = '—',
  className = '',
}) => {
  const items: { bar: BarType; avg: number; rounds: number }[] = [];
  if (byBar) {
    ALL_BARS.forEach(b => {
      const v = byBar[b];
      const a = v ? avgPerRound(v.meters, v.rounds) : null;
      if (v && a !== null) items.push({ bar: b, avg: a, rounds: v.rounds });
    });
  } else {
    const a18 = avgPerRound(meterage18, rounds18);
    const a24 = avgPerRound(meterage24, rounds24);
    if (a18 !== null) items.push({ bar: '1.8m', avg: a18, rounds: rounds18 });
    if (a24 !== null) items.push({ bar: '2.4m', avg: a24, rounds: rounds24 });
  }

  if (items.length === 0) {
    return <span className={`text-slate-300 ${className}`}>{emptyLabel}</span>;
  }

  return (
    <span
      className={`inline-flex ${layout === 'row' ? 'flex-row flex-wrap items-center gap-1.5' : 'flex-col items-center gap-1'} ${className}`}
    >
      {items.map(it => (
        <span
          key={it.bar}
          className={`inline-flex items-center gap-1 border rounded font-mono font-black whitespace-nowrap ${SIZE_CLASS[size]} ${LEVEL_CLASS[classifyYieldOrNull(it.avg, it.bar) ?? 'neutre']}`}
          title={`Barre ${barLabelOf(it.bar)} : ${toFixedFr(it.avg, 2)} m par volée sur ${it.rounds} volée(s)`}
        >
          {barLabelOf(it.bar)} : {toFixedFr(it.avg, 2)} m/v
          {showCount && <span className="font-bold opacity-70">({it.rounds} v.)</span>}
        </span>
      ))}
    </span>
  );
};
