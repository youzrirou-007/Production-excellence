import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { prefersReducedMotion, subscribeActiveSection } from './VueEnsembleKit';

/* ──────────────────────────────────────────────────────────────────────────
   Puits de mine de la Vue d'ensemble (Espace DT) — décor de navigation.
   Coupe verticale d'un bure : parements rocheux humides, lumière du jour à
   l'orifice, guidage, câble et cage. Chaque bloc de la page est une recette
   (N1, N2…) ; la cage descend avec le défilement et s'arrête au niveau lu.
   Purement décoratif pour les lecteurs d'écran (le mini-menu porte la navigation).
   ────────────────────────────────────────────────────────────────────────── */

export interface ShaftLevel {
  id: string;
  label: string;
  /** Feu de la recette : rouge (critique) ou ambre (à surveiller). */
  tone?: 'bad' | 'warn';
}

/** Décalage entre le haut d'un bloc et l'axe de sa barre de titre (barre de 66 px). */
const STATION_OFFSET = 33;
/** Position de lecture sous le menu collant : marge de défilement des ancres (64 px) + axe de la barre de titre. */
const READ_LINE = 64 + STATION_OFFSET;

export const MineShaft: React.FC<{
  levels: ShaftLevel[];
  onGo?: (id: string) => void;
  /** À changer quand le conteneur qui défile change (ex. mode présentation) : la cage se rebranche dessus. */
  scrollKey?: string | number | boolean;
}> = ({ levels, onGo, scrollKey }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const cageRef = useRef<HTMLDivElement>(null);
  const cableRef = useRef<HTMLDivElement>(null);
  const ysRef = useRef<number[]>([]);
  const navActiveRef = useRef<string>('');
  const updateRef = useRef<() => void>(() => {});
  const [ys, setYs] = useState<number[]>([]);
  const [lit, setLit] = useState(0);
  const ids = levels.map((l) => l.id).join('|');

  // Position des recettes : axe de la barre de titre de chaque bloc, mesuré dans le conteneur des blocs.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const layout = root?.parentElement;
    if (!root || !layout) return;
    const order = ids.split('|');
    const measure = () => {
      if (root.offsetParent === null) return; // masqué (mobile) : rien à calculer
      const base = layout.getBoundingClientRect().top;
      const next = order.map((id) => {
        const el = document.getElementById(`dt-${id}`);
        return el ? Math.round(el.getBoundingClientRect().top - base + STATION_OFFSET) : -1;
      });
      const prev = ysRef.current;
      if (next.length !== prev.length || next.some((v, i) => v !== prev[i])) {
        ysRef.current = next;
        setYs(next);
      }
      updateRef.current();
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(layout);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [ids]);

  // La cage suit la ligne de lecture (sous le menu collant) ; elle ne dépasse ni la première ni la dernière recette.
  useEffect(() => {
    const root = rootRef.current;
    const layout = root?.parentElement;
    if (!root || !layout) return;
    const order = ids.split('|');
    let scroller: HTMLElement | null = layout.parentElement;
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    const target: HTMLElement | Window = scroller || window;
    let raf = 0;
    const update = () => {
      raf = 0;
      const stations = ysRef.current.filter((v) => v >= 0);
      if (root.offsetParent === null || stations.length === 0) return;
      const first = stations[0];
      const last = stations[stations.length - 1];
      const scrollerTop = scroller ? scroller.getBoundingClientRect().top : 0;
      let y = scrollerTop + READ_LINE - layout.getBoundingClientRect().top;
      // En fin de page, le menu désigne la dernière section visible : la cage la rejoint.
      const navIdx = order.indexOf(navActiveRef.current);
      if (navIdx >= 0 && ysRef.current[navIdx] >= 0) y = Math.max(y, ysRef.current[navIdx]);
      y = Math.min(Math.max(y, first), last);
      if (cageRef.current) cageRef.current.style.transform = `translate3d(0, ${y}px, 0)`;
      if (cableRef.current) cableRef.current.style.height = `${Math.max(0, y - 30)}px`;
      let idx = 0;
      ysRef.current.forEach((sy, i) => { if (sy >= 0 && sy <= y + 10) idx = i; });
      setLit(idx);
    };
    updateRef.current = update;
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    const unsubscribe = subscribeActiveSection((id) => { navActiveRef.current = id; onScroll(); });
    target.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => {
      unsubscribe();
      target.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
      updateRef.current = () => {};
    };
  }, [ids, scrollKey]);

  const still = prefersReducedMotion();

  return (
    <div ref={rootRef} className={`dt-shaft hidden lg:block ${still ? 'dt-shaft--still' : ''}`} aria-hidden="true">
      <div className="dt-shaft__clip">
        <div className="dt-shaft__rock" />
        <div className="dt-shaft__depth" />
        <div className="dt-shaft__void" />
        <div className="dt-shaft__wet dt-shaft__wet--l" />
        <div className="dt-shaft__wet dt-shaft__wet--r" />
        <div className="dt-shaft__sun" />
        <div className="dt-shaft__glints">
          <i style={{ top: 26, left: 27 }} /><i style={{ top: 64, left: 25 }} /><i style={{ top: 112, left: 28 }} />
          <i style={{ top: 158, left: 26 }} /><i style={{ top: 214, left: 27 }} />
        </div>
        <div className="dt-shaft__guides" />
        <div className="dt-shaft__collar" />
        <div className="dt-shaft__flare" />

        {/* Gouttes qui tombent des parements, à différentes profondeurs */}
        <div className="dt-shaft__drips">
          <i style={{ top: '9%', left: 30, animationDelay: '0s' }} />
          <i style={{ top: '24%', left: 51, animationDelay: '1.7s' }} />
          <i style={{ top: '41%', left: 33, animationDelay: '0.9s' }} />
          <i style={{ top: '58%', left: 49, animationDelay: '2.6s' }} />
          <i style={{ top: '74%', left: 31, animationDelay: '3.4s' }} />
          <i style={{ top: '88%', left: 47, animationDelay: '1.2s' }} />
        </div>

        {/* Câble et cage */}
        <div ref={cableRef} className="dt-shaft__cable" />
        <div ref={cageRef} className="dt-shaft__cage">
          <span className="dt-shaft__halo" />
          <svg viewBox="0 0 30 44" width="30" height="44" focusable="false">
            <path d="M15 0v6" stroke="#2f3d47" strokeWidth="1.6" />
            <path d="M15 5.5 4.5 12h21z" fill="#5d6c76" stroke="#2f3d47" strokeWidth=".8" strokeLinejoin="round" />
            <rect x="4.5" y="12" width="21" height="27" rx="1.6" fill="rgba(16,30,40,.62)" stroke="#9aa8b1" strokeWidth="1.3" />
            <path d="M9.7 12.6v26M15 12.6v26M20.3 12.6v26" stroke="#9aa8b1" strokeWidth=".7" opacity=".75" />
            <path d="M4.5 25.5h21" stroke="#d9b45a" strokeWidth="1.5" />
            <rect x="3.5" y="38" width="23" height="3" rx="1" fill="#b8860b" />
            <path d="M2.2 16v6M27.8 16v6M2.2 30v6M27.8 30v6" stroke="#2f3d47" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="15" cy="15.6" r="2.1" fill="#fff6c9" />
          </svg>
        </div>

        {/* Puisard : l'eau des parements se rassemble au fond du bure */}
        <div className="dt-shaft__sump">
          <i /><i /><i />
        </div>
      </div>

      {/* Recettes : une par bloc de la page */}
      {levels.map((lv, i) => (ys[i] >= 0 && ys[i] !== undefined ? (
        <div
          key={lv.id}
          className="dt-shaft__station"
          data-lit={i === lit ? 'true' : undefined}
          data-tone={lv.tone}
          style={{ top: ys[i] }}
          title={`Niveau ${i + 1} — ${lv.label}`}
          onClick={() => onGo?.(lv.id)}
        >
          <span className="dt-shaft__plate">N{i + 1}</span>
          <span className="dt-shaft__mouth" />
          <span className="dt-shaft__lamp" />
          <span className="dt-shaft__beam" />
        </div>
      ) : null))}
    </div>
  );
};
