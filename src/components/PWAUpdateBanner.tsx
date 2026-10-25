import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, X } from 'lucide-react';

/**
 * PWAUpdateBanner
 * Affiche une bannière discrète quand un nouveau Service Worker est prêt.
 * L'utilisateur clique "Actualiser" pour appliquer la mise à jour immédiatement.
 */
export function PWAUpdateBanner() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    // Recharge la page quand le SW prend le contrôle (après skipWaiting)
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });

    const checkForWaiting = (registration: ServiceWorkerRegistration) => {
      // Un SW en attente + un SW actif = mise à jour disponible
      if (registration.waiting && navigator.serviceWorker.controller) {
        setWaitingWorker(registration.waiting);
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
  }, []);

  const handleUpdate = useCallback(() => {
    if (waitingWorker) {
      // Demande au SW en attente de prendre le contrôle immédiatement
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    }
  }, [waitingWorker]);

  const handleDismiss = useCallback(() => {
    setVisible(false);
  }, []);

  if (!visible) return null;

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[9999] flex items-center gap-3 bg-slate-900 border border-slate-700 text-white text-sm font-medium px-4 py-3 rounded-xl shadow-2xl">
      <RefreshCw className="w-4 h-4 text-emerald-400 shrink-0" />
      <span className="text-slate-200 whitespace-nowrap">Nouvelle version disponible</span>
      <button
        onClick={handleUpdate}
        className="ml-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition-colors"
      >
        Actualiser
      </button>
      <button
        onClick={handleDismiss}
        className="text-slate-400 hover:text-slate-200 transition-colors"
        aria-label="Fermer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
