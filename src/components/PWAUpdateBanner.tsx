import { useState, useEffect, useCallback, useRef } from 'react';
import { RefreshCw, X } from 'lucide-react';
import logoTransparent from '../assets/images/hydromines-logo-transparent.webp';

/**
 * PWAUpdateBanner
 * Affiche une bannière discrète quand un nouveau Service Worker est prêt.
 * L'utilisateur clique « Actualiser » : la mise à jour s'applique et la page se recharge.
 * Si la mise à jour ne démarre pas en 4 s, la bannière propose de recharger la page à la main
 * (elle ne reste jamais bloquée sans explication).
 */
type Phase = 'ready' | 'updating' | 'failed';

export function PWAUpdateBanner() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [visible, setVisible] = useState(false);
  const [phase, setPhase] = useState<Phase>('ready');
  const failTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    // Recharge la page quand le SW prend le contrôle (après skipWaiting)
    let refreshing = false;
    const onControllerChange = () => {
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    const checkForWaiting = (registration: ServiceWorkerRegistration) => {
      // Un SW en attente + un SW actif = mise à jour disponible
      if (registration.waiting && navigator.serviceWorker.controller) {
        setWaitingWorker(registration.waiting);
        setPhase('ready');
        setVisible(true);
      }
    };

    navigator.serviceWorker.getRegistration().then((registration) => {
      if (!registration) return;

      // Cas rare : SW déjà en attente au moment du montage
      checkForWaiting(registration);

      // Nouvelle mise à jour détectée pendant la session
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed') {
            checkForWaiting(registration);
          }
        });
      });
    });

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      if (failTimer.current) clearTimeout(failTimer.current);
    };
  }, []);

  const handleUpdate = useCallback(() => {
    if (!waitingWorker) { window.location.reload(); return; }
    setPhase('updating');
    // Demande au SW en attente de prendre le contrôle immédiatement
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    if (failTimer.current) clearTimeout(failTimer.current);
    failTimer.current = setTimeout(() => setPhase('failed'), 4000);
  }, [waitingWorker]);

  const handleDismiss = useCallback(() => {
    if (failTimer.current) clearTimeout(failTimer.current);
    setVisible(false);
  }, []);

  if (!visible) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[9999] flex items-center gap-3 bg-white border border-slate-200 text-[#0E2A38] text-sm px-4 py-2.5 rounded-2xl shadow-xl max-w-[95vw]"
    >
      <img src={logoTransparent} alt="" className="h-5 w-auto object-contain shrink-0" />
      <RefreshCw className={`w-4 h-4 text-[#00A0E3] shrink-0 ${phase === 'updating' ? 'animate-spin' : ''}`} />
      <span className="text-slate-700">
        {phase === 'ready' && 'Nouvelle version disponible'}
        {phase === 'updating' && 'Mise à jour en cours…'}
        {phase === 'failed' && 'La mise à jour ne démarre pas. Rechargez la page.'}
      </span>
      {phase !== 'updating' && (
        <button
          onClick={phase === 'failed' ? () => window.location.reload() : handleUpdate}
          className="bg-[#00A0E3] hover:bg-[#0B6F9E] text-white text-xs font-bold px-3 py-1.5 rounded-lg transition-colors"
        >
          {phase === 'failed' ? 'Recharger' : 'Actualiser'}
        </button>
      )}
      <button
        onClick={handleDismiss}
        className="text-slate-400 hover:text-slate-700 transition-colors"
        aria-label="Fermer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
