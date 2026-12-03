import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MonitorPlay, X } from 'lucide-react';
import { serverNow } from '../../lib/serverClock';

/* ──────────────────────────────────────────────────────────────────────────
   MODE PRÉSENTATION (Espace DT et pages d'analyse)
   - la page passe en plein écran, sur fond ivoire, tous les blocs ouverts ;
   - une capsule dorée en haut à droite rappelle la page, l'heure, et permet de sortir (ou Échap) ;
   - le bouton d'entrée est un lingot d'or : reflet lumineux qui le traverse, relief au survol.
   ────────────────────────────────────────────────────────────────────────── */

/** Conteneur plein écran du mode présentation. */
export const PRESENTATION_WRAPPER = 'pres-stage fixed inset-0 z-[300] overflow-y-auto p-6 sm:p-8 space-y-6';

export function usePresentationMode() {
  const [on, setOn] = useState(false);
  const wentFullscreen = useRef(false);

  const enter = useCallback(() => {
    setOn(true);
    try {
      const el: any = document.documentElement;
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req && !document.fullscreenElement) {
        const p = req.call(el);
        if (p && typeof p.then === 'function') p.then(() => { wentFullscreen.current = true; }).catch(() => { /* plein écran refusé : la page reste en mode présentation */ });
        else wentFullscreen.current = true;
      }
    } catch { /* navigateur sans plein écran */ }
  }, []);

  const exit = useCallback(() => {
    setOn(false);
    try {
      if (document.fullscreenElement && wentFullscreen.current) void document.exitFullscreen?.();
    } catch { /* déjà sorti */ }
    wentFullscreen.current = false;
  }, []);

  // Échap quitte ; sortir du plein écran (Échap du navigateur) quitte aussi le mode présentation.
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') exit(); };
    const onFs = () => { if (!document.fullscreenElement && wentFullscreen.current) { wentFullscreen.current = false; setOn(false); } };
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFs);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFs);
      document.body.style.overflow = prevOverflow;
    };
  }, [on, exit]);

  return { on, enter, exit };
}

/** Bouton d'entrée : lingot d'or clair, reflet lumineux qui le traverse. */
export const PresentationButton: React.FC<{ onClick: () => void; className?: string }> = ({ onClick, className = '' }) => (
  <button type="button" onClick={onClick} className={`pres-btn ${className}`} title="Afficher la page en plein écran, tous les blocs ouverts">
    <span className="pres-btn__icon" aria-hidden="true"><MonitorPlay /></span>
    <span className="pres-btn__text">
      <span className="pres-btn__label">Mode présentation</span>
      <span className="pres-btn__hint">plein écran</span>
    </span>
  </button>
);

const clockFr = (d: Date) => `${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`;

/** Capsule du mode présentation : titre de la page, heure, sortie. */
export const PresentationBar: React.FC<{ title: string; subtitle?: string; onExit: () => void }> = ({ title, subtitle, onExit }) => {
  const [now, setNow] = useState(() => new Date(serverNow()));
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date(serverNow())), 30000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="pres-bar" role="region" aria-label="Mode présentation">
      <span className="pres-bar__live" aria-hidden="true" />
      <span className="min-w-0">
        <span className="pres-bar__title">{title}</span>
        <span className="pres-bar__sub">{subtitle ? `${subtitle} · ` : ''}{clockFr(now)}</span>
      </span>
      <button type="button" onClick={onExit} className="pres-bar__exit">
        <X className="w-3.5 h-3.5" aria-hidden="true" />
        Quitter
        <kbd>Échap</kbd>
      </button>
    </div>
  );
};
