import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, ArrowUp, CalendarDays } from 'lucide-react';

/* ──────────────────────────────────────────────────────────────────────────
   Briques de la « Vue d'ensemble » de l'Espace DT :
   - blocs repliables (état mémorisé), chargement différé des blocs du bas,
   - bandeau défilant façon chaîne d'information, mini-menu collant.
   ────────────────────────────────────────────────────────────────────────── */

const STORAGE_KEY = 'dt_vue_blocks_v1';

/** Blocs repliés par défaut ; tout autre bloc repliable est ouvert tant que l'utilisateur ne l'a pas replié. */
export const DEFAULT_OPEN: Record<string, boolean> = {
  gonflage: false,
  alertes: false,
  volees: false,
  audit: false,
  modifs: false,
};

export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

/**
 * Section « courante » de la Vue d'ensemble, publiée par le mini-menu et écoutée par le puits de mine.
 * Passe par ce petit bus (et non par l'état de la page) pour ne pas re-rendre toute la page à chaque défilement.
 */
let activeSectionNow = '';
const activeSectionListeners = new Set<(id: string) => void>();
const publishActiveSection = (id: string) => {
  if (id === activeSectionNow) return;
  activeSectionNow = id;
  activeSectionListeners.forEach((fn) => fn(id));
};
export const subscribeActiveSection = (fn: (id: string) => void): (() => void) => {
  activeSectionListeners.add(fn);
  fn(activeSectionNow);
  return () => { activeSectionListeners.delete(fn); };
};

/** État ouvert/replié de chaque bloc, mémorisé dans le navigateur (lecture/écriture protégées). */
export function useBlockState(collapsibleIds: string[], defaults: Record<string, boolean> = {}) {
  const [state, setState] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });

  const persist = (next: Record<string, boolean>) => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* stockage indisponible : on garde l'état en mémoire */ }
  };

  const isOpen = useCallback((id: string) => (id in state ? !!state[id] : defaults[id] ?? DEFAULT_OPEN[id] ?? true),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [state]);

  const setOpen = useCallback((id: string, open: boolean) => {
    setState((prev) => {
      const next = { ...prev, [id]: open };
      persist(next);
      return next;
    });
  }, []);

  const setAll = useCallback((open: boolean) => {
    setState((prev) => {
      const next = { ...prev };
      collapsibleIds.forEach((id) => { next[id] = open; });
      persist(next);
      return next;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collapsibleIds.join('|')]);

  const allOpen = collapsibleIds.every((id) => isOpen(id));

  return { isOpen, setOpen, setAll, allOpen };
}

/** Ancre de navigation : toujours rendue, même quand son contenu n'est pas encore monté. */
export const Anchor: React.FC<{ id: string; children: React.ReactNode }> = ({ id, children }) => (
  <div id={`dt-${id}`} className="scroll-mt-16">{children}</div>
);

/** Ne monte le contenu que lorsqu'il approche de l'écran (ou si `force`). Une fois monté, il le reste. */
export const LazyMount: React.FC<{ force?: boolean; minHeight?: number; children: React.ReactNode }> = ({ force = false, minHeight = 160, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => { if (force) setVisible(true); }, [force]);

  useEffect(() => {
    if (visible) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setVisible(true); io.disconnect(); }
    }, { rootMargin: '700px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  if (visible || force) return <>{children}</>;
  return <div ref={ref} style={{ minHeight }} aria-hidden="true" />;
};

/** Bloc repliable : barre de titre « carte KPI » toujours visible (titre + résumé), contenu monté seulement à l'ouverture. */
export const CollapsibleSection: React.FC<{
  id: string;
  title: string;
  icon?: React.ReactNode;
  summary?: React.ReactNode;
  open: boolean;
  onToggle: (open: boolean) => void;
  children: React.ReactNode;
}> = ({ id, title, icon, summary, open, onToggle, children }) => (
  <section className="dt-section mb-6">
    <button
      type="button"
      onClick={() => onToggle(!open)}
      aria-expanded={open}
      aria-controls={`dt-panel-${id}`}
      title={open ? 'Replier ce bloc' : 'Déplier ce bloc'}
      className="kpi-card dt-section-head"
    >
      <span className="flex items-center gap-3 min-w-0">
        {icon && <span className="kpi-card__icon" aria-hidden="true">{icon}</span>}
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
          <span className="kpi-card__label dt-section-head__title">{title}</span>
          {summary}
        </span>
      </span>
      <span className="dt-chevron" aria-hidden="true"><ChevronDown /></span>
    </button>
    {open && (
      <div id={`dt-panel-${id}`} className="dt-section-body">
        {children}
      </div>
    )}
  </section>
);

/** Pastille de résumé affichée dans la barre d'un bloc replié. */
export const SummaryPill: React.FC<{ tone: 'ok' | 'warn' | 'bad' | 'none'; children: React.ReactNode }> = ({ tone, children }) => {
  const cls = tone === 'bad' ? 'bg-rose-50 text-rose-700 border-rose-200'
    : tone === 'warn' ? 'bg-amber-50 text-amber-700 border-amber-200'
    : tone === 'ok' ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : 'bg-slate-100 text-slate-500 border-slate-200';
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide whitespace-nowrap ${cls}`}>{children}</span>;
};

/* ── Bandeau défilant ───────────────────────────────────────────────────── */

export interface TickerItem {
  text: string;
  tone: 'bad' | 'warn' | 'info';
  target?: string;
}

/**
 * Bandeau d'informations en boucle continue, défilant de GAUCHE vers la DROITE.
 * Pause au survol / au toucher ; sans animation (rotation d'une phrase à la fois) si l'utilisateur les a désactivées.
 */
export interface TickerStatus {
  tone: 'ok' | 'warn' | 'bad';
  label: string;
  /** Complément affiché seulement sur grand écran (ex. « + 1 à surveiller »). */
  extra?: string;
  onClick?: () => void;
}

export const NewsTicker: React.FC<{ items: TickerItem[]; status?: TickerStatus; onItemClick?: (target: string) => void }> = ({ items, status, onItemClick }) => {
  const reduced = useMemo(() => prefersReducedMotion(), []);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!reduced || items.length < 2) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % items.length), 5000);
    return () => clearInterval(t);
  }, [reduced, items.length]);

  if (items.length === 0) return null;

  const dot = (tone: TickerItem['tone']) => (tone === 'bad' ? 'bg-rose-500' : tone === 'warn' ? 'bg-amber-500' : 'bg-[#b8860b]');
  const color = (tone: TickerItem['tone']) => (tone === 'bad' ? 'text-rose-700' : tone === 'warn' ? 'text-amber-700' : 'text-slate-700');

  const renderItem = (it: TickerItem, key: string) => {
    const inner = (
      <>
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot(it.tone)}`} />
        <span className={`text-[12px] ${it.tone === 'bad' ? 'font-black' : 'font-semibold'} ${color(it.tone)}`}>{it.text}</span>
      </>
    );
    return it.target && onItemClick ? (
      <button key={key} type="button" onClick={() => onItemClick(it.target!)} className="inline-flex items-center gap-2 px-6 cursor-pointer hover:underline">
        {inner}
      </button>
    ) : (
      <span key={key} className="inline-flex items-center gap-2 px-6">{inner}</span>
    );
  };

  // Une moitié doit être plus large que la zone visible pour que la boucle soit continue : on répète les phrases si besoin.
  const totalChars = items.reduce((s, it) => s + it.text.length + 6, 0);
  const repeat = Math.max(1, Math.ceil(300 / Math.max(totalChars, 1)));
  const half = Array.from({ length: repeat }, () => items).flat();
  // ≈ 9 caractères par seconde : rythme de lecture confortable.
  const duration = Math.max(30, Math.round((totalChars * repeat) / 9));

  return (
    <div
      role="region"
      aria-label="Bandeau d'informations"
      className="mb-6 flex items-stretch overflow-hidden rounded-2xl border border-[#b8860b]/30 bg-white"
    >
      {(() => {
        // La capsule porte le statut global : dorée = nominal, ambre = à surveiller, rouge = critique (seul cas où le point pulse).
        const tone = status?.tone ?? 'ok';
        const capsule = tone === 'bad' ? 'bg-gradient-to-r from-rose-700 to-rose-600 text-white'
          : tone === 'warn' ? 'bg-gradient-to-r from-amber-500 to-amber-300 text-slate-950'
          : 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950';
        const dotCls = tone === 'bad' ? 'bg-white animate-pulse' : 'bg-slate-950';
        const content = (
          <>
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotCls}`} />
            <span className="flex flex-col items-start leading-tight">
              <span className="text-[8px] font-black uppercase tracking-[0.2em] opacity-80">En direct</span>
              {status && (
                <span className="text-[11px] font-black uppercase tracking-wide whitespace-nowrap">
                  {status.label}
                  {status.extra && <span className="hidden md:inline"> {status.extra}</span>}
                </span>
              )}
            </span>
          </>
        );
        const base = `shrink-0 z-10 flex items-center gap-2.5 px-4 py-1.5 ${capsule}`;
        return status?.onClick ? (
          <button type="button" onClick={status.onClick} className={`${base} cursor-pointer`} title="Voir les alertes">{content}</button>
        ) : (
          <div className={base}>{content}</div>
        );
      })()}
      <div className="relative flex-1 flex items-center overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_3%,black_97%,transparent)]">
        {reduced ? (
          <div className="py-2.5 flex items-center">{renderItem(items[index % items.length], 'single')}</div>
        ) : (
          <div className="dt-ticker-track flex w-max shrink-0 whitespace-nowrap py-2.5" style={{ ['--dt-ticker-dur' as string]: `${duration}s` }}>
            <div className="flex shrink-0 items-center">{half.map((it, i) => renderItem(it, `a${i}`))}</div>
            <div className="flex shrink-0 items-center" aria-hidden="true">{half.map((it, i) => renderItem(it, `b${i}`))}</div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ── Mini-menu collant ──────────────────────────────────────────────────── */

export interface NavItem {
  id: string;
  label: string;
  badge?: { count: number; tone: 'bad' | 'warn' };
}

export const SectionNav: React.FC<{
  items: NavItem[];
  onGo: (id: string) => void;
  onTop: () => void;
  allOpen: boolean;
  onToggleAll: () => void;
  /** Mois affiché par toute la Vue d'ensemble (facultatif : sans `onMonth`, aucun sélecteur n'est rendu). */
  month?: string;
  onMonth?: (m: string) => void;
}> = ({ items, onGo, onTop, allOpen, onToggleAll, month, onMonth }) => {
  const [active, setActive] = useState<string>('');
  const ids = items.map((i) => i.id).join('|');

  const navRef = useRef<HTMLElement>(null);
  useEffect(() => { publishActiveSection(active); }, [active]);
  useEffect(() => () => publishActiveSection(''), []);
  // Après un clic sur le menu, la section choisie reste surlignée jusqu'à ce que l'utilisateur défile lui-même.
  const lockRef = useRef<{ id: string; until: number } | null>(null);
  const handleGo = (id: string) => {
    lockRef.current = { id, until: Date.now() + 4000 };
    setActive(id);
    onGo(id);
  };

  // Section « courante » = la dernière dont le haut est passé sous le menu collant (en fin de page : la dernière visible).
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const order = ids.split('|');
    let scroller: HTMLElement | null = nav.parentElement;
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    const target: HTMLElement | Window = scroller || window;
    let raf = 0;
    const compute = () => {
      raf = 0;
      const lock = lockRef.current;
      if (lock && Date.now() < lock.until) { setActive(lock.id); return; }
      const line = nav.getBoundingClientRect().bottom + 24;
      const viewBottom = scroller ? scroller.getBoundingClientRect().bottom : window.innerHeight;
      const atBottom = scroller
        ? scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4
        : window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
      let current = '';
      for (const id of order) {
        const el = document.getElementById(`dt-${id}`);
        if (!el) continue;
        const top = el.getBoundingClientRect().top;
        if (top <= line || (atBottom && top < viewBottom - 40)) current = id;
      }
      setActive(current);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(compute); };
    const release = () => { lockRef.current = null; onScroll(); };
    target.addEventListener('scroll', onScroll, { passive: true });
    target.addEventListener('wheel', release, { passive: true });
    target.addEventListener('touchmove', release, { passive: true });
    window.addEventListener('keydown', release);
    window.addEventListener('resize', onScroll);
    compute();
    return () => {
      target.removeEventListener('scroll', onScroll);
      target.removeEventListener('wheel', release);
      target.removeEventListener('touchmove', release);
      window.removeEventListener('keydown', release);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ids]);

  return (
    <nav
      ref={navRef}
      aria-label="Sections de la vue d'ensemble"
      className="sticky top-0 z-30 mb-6 flex items-center gap-1 rounded-2xl border border-slate-200 bg-white/95 px-2 py-1.5 shadow-sm backdrop-blur"
    >
      {onMonth && (
        <>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="dt-month" title="Mois affiché par toute la vue d'ensemble">
              <span className="dt-month__icon" aria-hidden="true"><CalendarDays /></span>
              <input
                type="month"
                value={month || ''}
                onChange={(e) => e.target.value && onMonth(e.target.value)}
                aria-label="Mois de la vue d'ensemble"
              />
            </span>
          </div>
          <span className="mx-1 h-5 w-px shrink-0 bg-slate-200" aria-hidden="true" />
        </>
      )}
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
      {items.map((it) => {
        const isActive = active === it.id;
        return (
          <button
            key={it.id}
            type="button"
            onClick={() => handleGo(it.id)}
            aria-current={isActive ? 'true' : undefined}
            className={`relative shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[10px] font-black uppercase tracking-wider whitespace-nowrap cursor-pointer transition-colors ${
              isActive ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {it.label}
            {it.badge && it.badge.count > 0 && (
              <span className={`min-w-[16px] rounded-full px-1 text-center text-[9px] font-black text-white ${it.badge.tone === 'bad' ? 'bg-rose-600' : 'bg-amber-500'}`}>
                {it.badge.count}
              </span>
            )}
          </button>
        );
      })}
      </div>
      <span className="mx-1 h-5 w-px shrink-0 bg-slate-200" aria-hidden="true" />
      <button
        type="button"
        onClick={onToggleAll}
        className="shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[10px] font-black uppercase tracking-wider whitespace-nowrap text-slate-600 hover:bg-slate-100 cursor-pointer"
      >
        {allOpen ? <ChevronsDownUp className="w-3.5 h-3.5" /> : <ChevronsUpDown className="w-3.5 h-3.5" />}
        {allOpen ? 'Tout replier' : 'Tout déplier'}
      </button>
      <button
        type="button"
        onClick={onTop}
        className="shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[10px] font-black uppercase tracking-wider whitespace-nowrap text-slate-600 hover:bg-slate-100 cursor-pointer"
      >
        <ArrowUp className="w-3.5 h-3.5" />
        Haut
      </button>
    </nav>
  );
};
