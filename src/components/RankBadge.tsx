import React from 'react';

/** Rang d'un classement : pastille or / argent / bronze pour le podium, simple numéro ensuite (pas d'emoji). */
export const RankBadge: React.FC<{ rank: number }> = ({ rank }) => {
  const tone =
    rank === 1 ? 'bg-[#b8860b] text-white'
    : rank === 2 ? 'bg-slate-400 text-white'
    : rank === 3 ? 'bg-amber-700 text-white'
    : 'text-slate-500';
  return (
    <span className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[9px] font-black ${tone}`} aria-label={`Rang ${rank}`}>
      {rank}
    </span>
  );
};
