import React from 'react';
import { motion } from 'motion/react';
import { Calendar } from 'lucide-react';
import bannerExcellenceImg from '../../assets/images/Banner excellence.jpg';
import { Helmet } from '../dt/DTHeader';

/* ──────────────────────────────────────────────────────────────────────────
   En-tête commun des pages d'analyse, au langage de l'Espace Direction Technique :
   - bandeau ivoire et or (même image, voile clair), pictogramme dans un écrin doré,
     titre propre à la page, et carte de réglages à droite (période, jour / mois) ;
   - barre d'onglets éclairée par le casque de mineur (même lampe que l'Espace DT).
   ────────────────────────────────────────────────────────────────────────── */

export const AnalyseBanner: React.FC<{
  title: string;
  subtitle: React.ReactNode;
  icon: React.ReactNode;
  controls?: React.ReactNode;
  id?: string;
}> = ({ title, subtitle, icon, controls, id }) => (
  <div id={id} className="relative overflow-hidden rounded-3xl border border-[#D9B45A]/60 shadow-[0_14px_30px_-18px_rgba(124,90,0,0.45)]">
    <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${bannerExcellenceImg})` }} aria-hidden="true" />
    <div className="absolute inset-0 bg-gradient-to-r from-[#FFFCF1]/95 via-[#FFFCF1]/82 to-[#FFFCF1]/40" aria-hidden="true" />
    <div className="relative flex flex-col md:flex-row items-center justify-between gap-5 px-5 py-6 sm:px-8 sm:py-7">
      <div className="flex items-center gap-4 min-w-0 flex-col sm:flex-row text-center sm:text-left">
        <span className="w-16 h-16 shrink-0 rounded-2xl bg-[#FFFDF6] border border-[#D9B45A] grid place-items-center text-[#9C7A2B] shadow-[0_6px_16px_-8px_rgba(124,90,0,0.5)] [&_svg]:w-8 [&_svg]:h-8">
          {icon}
        </span>
        <div className="min-w-0">
          <h1 className="gold-title text-[22px] sm:text-[28px] md:text-[30px] font-black tracking-wider leading-none uppercase">{title}</h1>
          <div className="subtle-glow-line w-full mt-2 mb-2 opacity-80" />
          <p className="text-[11px] sm:text-xs font-bold text-slate-600 tracking-wide">{subtitle}</p>
        </div>
      </div>
      {controls && (
        <div className="w-full md:w-auto shrink-0 rounded-2xl bg-[#FFFDF6]/95 border border-[#E2C675] px-4 py-3 flex flex-col items-stretch gap-2.5 shadow-[0_8px_20px_-14px_rgba(124,90,0,0.6)]">
          {controls}
        </div>
      )}
    </div>
  </div>
);

export interface LampTabItem { id: string; label: string; icon: React.ComponentType<{ className?: string }> }

/** Onglets éclairés par le casque de mineur : la lampe n'éclaire que l'onglet choisi. */
export const LampTabs: React.FC<{
  tabs: LampTabItem[];
  active: string;
  onTab: (id: string) => void;
  layoutId: string;
  ariaLabel: string;
  trailing?: React.ReactNode;
}> = ({ tabs, active, onTab, layoutId, ariaLabel, trailing }) => (
  <div className="overflow-x-auto pt-9 pb-3 px-3 -mx-1 scrollbar-thin">
  <div className="flex w-max mx-auto gap-1.5" role="tablist" aria-label={ariaLabel}>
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
              <span key={`beam-${tab.id}`} className="dt-tab__beam" aria-hidden="true" />
              <motion.span
                layoutId={layoutId}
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
    {trailing}
  </div>
  </div>
);

/** Choix à deux ou trois boutons (Quotidien / Mensuel, 7 j / 30 j / 90 j), en clair. */
export const GoldSegment = <T extends string>({ value, options, onChange, ariaLabel }: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  ariaLabel: string;
}) => (
  <div className="inline-flex w-full p-1 rounded-xl bg-[#F6F1E3] border border-[#E8DDBE]" role="group" aria-label={ariaLabel}>
    {options.map(([v, label]) => (
      <button
        key={v}
        type="button"
        aria-pressed={value === v}
        onClick={() => onChange(v)}
        className={`flex-1 text-[10px] font-black uppercase tracking-wider py-1.5 px-3 rounded-lg transition-all cursor-pointer whitespace-nowrap ${
          value === v ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-sm' : 'text-[#7C6A3E] hover:text-[#4A3A16]'
        }`}
      >
        {label}
      </button>
    ))}
  </div>
);

const MONTHS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** Champ date ou mois toujours affiché en français (jj/mm/aaaa, « novembre 2026 »), le calendrier natif s'ouvre au clic. */
export const FrPeriodField: React.FC<{
  kind: 'date' | 'month';
  value: string;
  onChange: (v: string) => void;
  label: string;
}> = ({ kind, value, onChange, label }) => {
  const shown = kind === 'date'
    ? (value ? value.split('-').reverse().join('/') : 'jj/mm/aaaa')
    : (/^\d{4}-\d{2}/.test(value) ? `${MONTHS_FR[Number(value.slice(5, 7)) - 1]} ${value.slice(0, 4)}` : 'mois');
  return (
    <label className="relative flex items-center justify-between gap-2 rounded-xl bg-white border border-[#E2C675] px-3 py-1.5 cursor-pointer hover:border-[#B8860B] focus-within:ring-2 focus-within:ring-[#D9B45A]/40">
      <span className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[#9C7A2B]">
        <Calendar className="w-3.5 h-3.5" /> {label}
      </span>
      <span className="text-[12px] font-extrabold text-[#0E2A38] font-mono">{shown}</span>
      <input
        type={kind}
        aria-label={label}
        value={value}
        onChange={e => { if (e.target.value) onChange(e.target.value); }}
        onClick={e => { try { (e.currentTarget as any).showPicker?.(); } catch { /* navigateur sans showPicker */ } }}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      />
    </label>
  );
};
