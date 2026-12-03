import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { FileText } from 'lucide-react';
import { serverNow } from '../../lib/serverClock';
import bannerExcellenceImg from '../../assets/images/Banner excellence.jpg';

/* ──────────────────────────────────────────────────────────────────────────
   En-tête de l'Espace Direction Technique : le bandeau et la barre d'onglets.
   - Le bandeau garde son image ; il n'écoute plus la souris (avant, chaque mouvement
     redessinait toute la page Espace DT) et n'a plus d'animation en boucle.
   - L'onglet actif est éclairé par un casque de mineur : le casque glisse d'un onglet
     à l'autre et sa lampe éclaire seulement l'onglet choisi et son texte.
   ────────────────────────────────────────────────────────────────────────── */

export const DIRECTEUR_TECHNIQUE = 'Hamid El Yaakouby';

const SHIFTS = [
  { label: 'Poste 1', start: 7 * 60 },
  { label: 'Poste 2', start: 15 * 60 },
  { label: 'Poste 3', start: 23 * 60 },
];
/** Lecture du moment : poste en cours, ou relève entre deux postes. */
const momentOf = (d: Date) => {
  const m = d.getHours() * 60 + d.getMinutes();
  for (let i = 0; i < SHIFTS.length; i++) {
    const e = (m - SHIFTS[i].start + 1440) % 1440;
    if (e < 7 * 60) return `${SHIFTS[i].label} en cours`;
    if (e < 8 * 60) return `Relève · ${SHIFTS[(i + 1) % 3].label} à ${String(SHIFTS[(i + 1) % 3].start / 60).padStart(2, '0')}h00`;
  }
  return '';
};
const clockFr = (d: Date) => `${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`;
const dateFr = (d: Date) => {
  const s = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((p) => p[0]).filter((c) => /[A-Z]/.test(c)).slice(0, 2).join('');

/** Couronne de la Direction, dessinée une fois (or sur ivoire). */
const Crown: React.FC = () => (
  <svg viewBox="0 0 64 64" className="w-9 h-9" aria-hidden="true">
    <defs>
      <linearGradient id="dt-crown-g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#F7E3A1" /><stop offset="50%" stopColor="#D9B45A" /><stop offset="100%" stopColor="#9C7A2B" />
      </linearGradient>
    </defs>
    <path d="M10 46 L14 20 L25 33 L32 14 L39 33 L50 20 L54 46 Z" fill="url(#dt-crown-g)" stroke="#8C6A1F" strokeWidth="1.6" strokeLinejoin="round" />
    <rect x="10" y="46" width="44" height="6" rx="2" fill="url(#dt-crown-g)" stroke="#8C6A1F" strokeWidth="1.4" />
    {[[14, 20], [32, 14], [50, 20]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="3" fill="#FFF6D8" stroke="#8C6A1F" strokeWidth="1.2" />)}
    {[22, 32, 42].map((x) => <circle key={x} cx={x} cy="49" r="1.6" fill="#FFFDF6" />)}
  </svg>
);

/** Casque de mineur vu de face, lampe allumée tournée vers l'onglet (réutilisé par les pages d'analyse). */
export const Helmet: React.FC = () => (
  <svg viewBox="0 0 48 30" className="w-12 h-[30px]" aria-hidden="true">
    <defs>
      <linearGradient id="dt-helmet-g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#FFFDF6" /><stop offset="100%" stopColor="#EADFC0" />
      </linearGradient>
      <radialGradient id="dt-lamp-g">
        <stop offset="0%" stopColor="#FFFBE6" /><stop offset="55%" stopColor="#FFE07A" /><stop offset="100%" stopColor="#E0A800" />
      </radialGradient>
    </defs>
    <path d="M6 24 Q6 5 24 4 Q42 5 42 24 Z" fill="url(#dt-helmet-g)" stroke="#B9A877" strokeWidth="1.2" />
    <path d="M24 4 Q22 14 22.5 24 M24 4 Q26 14 25.5 24" stroke="#D8CBA4" strokeWidth="1" fill="none" />
    <path d="M2 24.5 H46 Q46 27.5 42 27.5 H6 Q2 27.5 2 24.5 Z" fill="#E6D9B4" stroke="#B9A877" strokeWidth="1" />
    <path d="M7 19.5 H41" stroke="#D9B45A" strokeWidth="2" />
    <rect x="18" y="12" width="12" height="9" rx="2.2" fill="#3B4A54" />
    <circle className="dt-lamp__bulb" cx="24" cy="16.5" r="3.4" fill="url(#dt-lamp-g)" />
  </svg>
);

export interface DTTabItem { id: string; label: string; icon: React.ComponentType<{ className?: string }> }

export const DTHeader: React.FC<{
  tabs: DTTabItem[];
  active: string;
  onTab: (id: string) => void;
  onRapport: () => void;
}> = ({ tabs, active, onTab, onRapport }) => {
  const [now, setNow] = useState(() => new Date(serverNow()));
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date(serverNow())), 30000);
    return () => window.clearInterval(t);
  }, []);

  return (
    <>
      {/* Le bandeau */}
      <div className="relative overflow-hidden rounded-3xl border border-[#D9B45A]/60 mb-5 shadow-[0_14px_30px_-18px_rgba(124,90,0,0.45)]">
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${bannerExcellenceImg})` }} aria-hidden="true" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#FFFCF1]/95 via-[#FFFCF1]/80 to-[#FFFCF1]/35" aria-hidden="true" />
        <div className="relative flex flex-col md:flex-row items-center justify-between gap-5 px-5 py-6 sm:px-8 sm:py-7">
          <div className="flex items-center gap-4 min-w-0 flex-col sm:flex-row text-center sm:text-left">
            <span className="w-16 h-16 shrink-0 rounded-2xl bg-[#FFFDF6] border border-[#D9B45A] grid place-items-center shadow-[0_6px_16px_-8px_rgba(124,90,0,0.5)]">
              <Crown />
            </span>
            <div className="min-w-0">
              <h1 className="gold-title text-[22px] sm:text-[28px] md:text-[32px] font-black tracking-wider leading-none uppercase">Espace Direction Technique</h1>
              <div className="subtle-glow-line w-full mt-2 mb-2 opacity-80" />
              <p className="text-[11px] sm:text-xs font-bold text-slate-600 tracking-wide">HydroMines · Mine d'Imiter (SMI) · pilotage de la production</p>
            </div>
          </div>

          <div className="w-full md:w-auto shrink-0 rounded-2xl bg-[#FFFDF6]/95 border border-[#E2C675] px-4 py-3 flex items-center gap-3 shadow-[0_8px_20px_-14px_rgba(124,90,0,0.6)]">
            <span className="w-11 h-11 rounded-full grid place-items-center text-[14px] font-black text-white bg-gradient-to-br from-[#D9B45A] to-[#9C7A2B] ring-2 ring-[#FFF6D8]">
              {initials(DIRECTEUR_TECHNIQUE)}
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Directeur technique</p>
              <p className="text-[15px] font-extrabold text-[#0E2A38] leading-tight">{DIRECTEUR_TECHNIQUE}</p>
              <p className="text-[10px] font-semibold text-slate-500 mt-0.5 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {dateFr(now)} · {clockFr(now)} · {momentOf(now)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Les onglets : le casque éclaire l'onglet choisi */}
      <div className="mb-6 overflow-x-auto pt-9 pb-3 px-3 -mx-1 scrollbar-thin">
      <div className="flex w-max mx-auto gap-1.5" role="tablist" aria-label="Sections de l'Espace Direction Technique">
        {tabs.map((tab) => {
          const on = active === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onTab(tab.id)}
              className={`dt-tab relative shrink-0 flex items-center gap-2 px-3.5 py-3 rounded-xl text-[10px] font-black uppercase tracking-wider whitespace-nowrap border transition-colors duration-300 cursor-pointer select-none ${
                on ? 'dt-tab--on border-[#D9B45A] text-[#6B4E00]' : 'bg-white border-[#E8E4DA] text-slate-500 hover:text-slate-800 hover:border-[#D9B45A]/60'
              }`}
            >
              {on && (
                <>
                  {/* Lumière de la lampe, à l'intérieur de l'onglet seulement */}
                  <span key={`beam-${tab.id}`} className="dt-tab__beam" aria-hidden="true" />
                  <motion.span
                    layoutId="dt-helmet"
                    className="absolute left-1/2 -top-[33px] -ml-6 pointer-events-none"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    aria-hidden="true"
                  >
                    <Helmet />
                  </motion.span>
                </>
              )}
              <tab.icon className={`relative w-3.5 h-3.5 shrink-0 ${on ? 'text-[#9C7A2B]' : 'text-slate-400'}`} />
              <span className="relative">{tab.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onRapport}
          className="relative shrink-0 flex items-center gap-2 px-3.5 py-3 rounded-xl text-[10px] font-black uppercase tracking-wider whitespace-nowrap border bg-white border-[#E2C675] text-[#7C6A3E] hover:border-[#B8860B] transition-colors cursor-pointer"
        >
          <FileText className="w-3.5 h-3.5 shrink-0 text-[#B8860B]" />
          Rapport mensuel
        </button>
      </div>
      </div>
    </>
  );
};
