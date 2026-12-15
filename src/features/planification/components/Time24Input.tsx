/* Déplacé tel quel depuis src/pages/Planning.tsx (découpage, étape 3) : aucun changement de logique. */
import React from 'react';

/** Heure toujours en 24 h (HH:MM), quelle que soit la langue du navigateur. */
export const Time24Input: React.FC<{ value: string; onChange: (v: string) => void; label: string; onKeyDown?: React.KeyboardEventHandler<any> }> = ({ value, onChange, label, onKeyDown }) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(value || '') || [];
  const hh = String(Math.min(23, Number(m[1]) || 0)).padStart(2, '0');
  const mm = String(Math.min(59, Number(m[2]) || 0)).padStart(2, '0');
  const minutes = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));
  if (!minutes.includes(mm)) minutes.push(mm);
  minutes.sort();
  const cls = 'bg-transparent text-xs font-mono text-slate-800 font-bold outline-none cursor-pointer';
  return (
    <span className="inline-flex items-center gap-0.5" role="group" aria-label={label}>
      <select value={hh} onKeyDown={onKeyDown} onChange={e => onChange(`${e.target.value}:${mm}`)} className={cls} aria-label={`${label} : heures`}>
        {Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')).map(h => <option key={h} value={h}>{h}</option>)}
      </select>
      <span className="text-xs font-mono font-bold text-slate-500">h</span>
      <select value={mm} onKeyDown={onKeyDown} onChange={e => onChange(`${hh}:${e.target.value}`)} className={cls} aria-label={`${label} : minutes`}>
        {minutes.map(x => <option key={x} value={x}>{x}</option>)}
      </select>
    </span>
  );
};
