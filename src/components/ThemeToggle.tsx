import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { setTheme, useTheme } from '../theme/theme';

/** Bouton Jour / Nuit. variant « header » : bouton rond de l'entête ; « menu » : ligne du menu latéral (mobile). */
export function ThemeToggle({ uid, variant = 'header', className = '' }: { uid?: string | null; variant?: 'header' | 'menu'; className?: string }) {
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  const label = theme === 'dark' ? 'Passer en mode jour' : 'Passer en mode nuit';
  const Icon = theme === 'dark' ? Sun : Moon;

  if (variant === 'menu') {
    return (
      <button
        type="button"
        onClick={() => setTheme(next, uid)}
        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[#141414]/70 hover:text-[#141414] hover:bg-slate-100 transition-all ${className}`}
        aria-label={label}
        title={label}
      >
        <Icon className={`w-5 h-5 ${theme === 'dark' ? 'text-[#ffd700]' : 'text-[#1a5276]'}`} />
        <span className="text-xs font-bold uppercase tracking-widest">{theme === 'dark' ? 'Mode jour' : 'Mode nuit'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setTheme(next, uid)}
      className={`relative p-2 rounded-lg border border-white/25 bg-white/10 hover:bg-white/20 text-white/85 hover:text-[#ffd700] backdrop-blur-sm shadow-xs transition-all cursor-pointer ${className}`}
      aria-label={label}
      title={label}
    >
      <Icon className="w-5 h-5" />
    </button>
  );
}

export default ThemeToggle;
