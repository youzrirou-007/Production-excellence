// Onglets des feuilles (Planification, Registre journalier) — style « Plaque or ».
// Rail ivoire bordé d'or ; l'onglet actif est une plaque dorée au texte foncé ; chaque activité garde
// sa couleur sur son icône. Le mode nuit est géré par la couche générée (fond doré = îlot : le texte reste foncé).
import React from 'react';

export interface SheetTabItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  /** Couleur de l'activité, portée par l'icône des onglets non sélectionnés */
  accent: string;
}

export const SHEET_ACCENTS = {
  minage: '#DC2626',
  deblayage: '#0284C7',
  boulonnage: '#D97706',
  extraction: '#059669',
  maintenance: '#9333EA',
} as const;

interface Props {
  items: SheetTabItem[];
  active: string;
  onChange: (id: string) => void;
  /** Sur téléphone : les onglets passent à la ligne (true) ou défilent sur une seule ligne (false, par défaut) */
  wrapOnMobile?: boolean;
  className?: string;
}

export const SheetTabs: React.FC<Props> = ({ items, active, onChange, wrapOnMobile = false, className = '' }) => (
  <div className={`flex justify-center ${className}`}>
    <div
      role="tablist"
      className={`${wrapOnMobile ? 'flex flex-wrap' : 'flex overflow-x-auto sm:flex-wrap max-w-full'} justify-start sm:justify-center gap-1 p-1.5 rounded-2xl bg-[#FAF7F0] border border-[#E4D5A8] shadow-sm select-none`}
    >
      {items.map(item => {
        const on = active === item.id;
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(item.id)}
            className={`shrink-0 whitespace-nowrap px-3 py-1.5 text-[10px] sm:px-4 sm:py-2 sm:text-[11px] rounded-xl font-black uppercase tracking-wider flex items-center gap-2 transition-colors duration-200 cursor-pointer border focus:outline-none focus-visible:ring-2 focus-visible:ring-[#b8860b]/60 ${
              on
                ? 'bg-gradient-to-b from-[#F6DC8C] to-[#E2C675] text-[#2A1F08] border-[#C9A646] shadow-[0_2px_8px_rgba(184,134,11,0.30)]'
                : 'text-[#5B4A2A] border-transparent hover:bg-white hover:text-[#1B2A44]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" style={on ? undefined : { color: item.accent }} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  </div>
);
