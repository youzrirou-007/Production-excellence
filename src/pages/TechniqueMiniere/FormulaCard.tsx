import React from 'react';

interface FormulaCardProps {
  formula: string;      // ex: "Lb = Kb × D"
  legend?: string;       // ex: "Lb = longueur de bourrage, Kb = coefficient roche, D = diamètre"
}

export const FormulaCard: React.FC<FormulaCardProps> = ({ formula, legend }) => (
  <div className="my-2 rounded-xl border border-amber-400/50 bg-gradient-to-br from-amber-50 to-white px-4 py-3 shadow-sm">
    <p className="font-mono text-base md:text-lg font-black text-slate-900 tracking-wide text-center">
      {formula}
    </p>
    {legend && (
      <p className="text-[10px] text-slate-500 text-center mt-1 font-medium italic">
        {legend}
      </p>
    )}
  </div>
);
