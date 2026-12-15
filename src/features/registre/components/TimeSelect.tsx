/* Déplacé tel quel depuis src/pages/Production.tsx (découpage, étape 3) : aucun changement de logique. */
import React from 'react';

// 30-minute interval helper for easy select inputs
export const timeOptions = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2);
  const m = (i % 2) * 30;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
});

export const renderTimeSelect = (value: string, onChange: (val: string) => void, onKeyDown?: (e: React.KeyboardEvent<HTMLSelectElement>) => void) => {
  const options = [...timeOptions];
  if (value && !options.includes(value)) {
    options.push(value);
    options.sort();
  }
  return (
    <select
      value={value || ''}
      onChange={e => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      className="w-full font-mono text-center border border-slate-200 p-1 text-[11px] rounded-none outline-none font-bold text-slate-700 bg-white cursor-pointer hover:border-slate-300 focus:border-[#8B0000]"
    >
      <option value="">--:--</option>
      {options.map(t => (
        <option key={t} value={t}>{t}</option>
      ))}
    </select>
  );
};
