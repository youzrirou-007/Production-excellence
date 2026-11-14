import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle, Info, X } from 'lucide-react';
import logoTransparent from '../assets/images/hydromines-logo-transparent.webp';

/**
 * Notifications (toasts) uniques de la plateforme.
 *  - notify({ type, message, title?, duration? }) : affiche une notification
 *  - <ToastHost /> est monté UNE seule fois, dans App.tsx.
 * Chaque notification a son propre minuteur : un nouveau message ne raccourcit jamais le précédent,
 * et le même message répété est fusionné (le minuteur repart de zéro).
 */
export type ToastType = 'success' | 'error' | 'info';

export interface ToastOptions {
  type?: ToastType;
  message: string;
  title?: string;
  /** Durée en ms (défaut : 5 s pour succès/info, 8 s pour erreur). 0 = reste jusqu'à fermeture. */
  duration?: number;
}

interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
  title?: string;
  duration: number;
  stamp: number; // change quand le même message est re-notifié : relance le minuteur
}

let push: ((t: ToastOptions) => void) | null = null;
const early: ToastOptions[] = [];

export function notify(options: ToastOptions): void {
  if (push) push(options);
  else early.push(options);
}

const STYLE: Record<ToastType, { bar: string; icon: React.ReactNode; title: string }> = {
  success: { bar: 'bg-[#1E8E5A]', icon: <CheckCircle className="w-5 h-5 text-[#1E8E5A]" />, title: 'Enregistré' },
  error: { bar: 'bg-[#B3261E]', icon: <AlertTriangle className="w-5 h-5 text-[#B3261E]" />, title: 'Erreur' },
  info: { bar: 'bg-[#00A0E3]', icon: <Info className="w-5 h-5 text-[#00A0E3]" />, title: 'Information' },
};

const MAX_VISIBLE = 4;
let nextId = 1;

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = (id: number) => {
    const t = timers.current.get(id);
    if (t) clearTimeout(t);
    timers.current.delete(id);
    setItems((cur) => cur.filter((i) => i.id !== id));
  };

  const arm = (item: ToastItem) => {
    const old = timers.current.get(item.id);
    if (old) clearTimeout(old);
    if (item.duration > 0) {
      timers.current.set(item.id, setTimeout(() => dismiss(item.id), item.duration));
    }
  };

  useEffect(() => {
    const add = (o: ToastOptions) => {
      const type = o.type || 'success';
      const duration = o.duration ?? (type === 'error' ? 8000 : 5000);
      setItems((cur) => {
        const same = cur.find((i) => i.type === type && i.message === o.message && i.title === o.title);
        if (same) {
          const renewed = { ...same, duration, stamp: same.stamp + 1 };
          arm(renewed);
          return cur.map((i) => (i.id === same.id ? renewed : i));
        }
        const created: ToastItem = { id: nextId++, type, message: o.message, title: o.title, duration, stamp: 0 };
        arm(created);
        const next = [...cur, created];
        // Au-delà de MAX_VISIBLE, on retire la plus ancienne.
        while (next.length > MAX_VISIBLE) {
          const gone = next.shift()!;
          const t = timers.current.get(gone.id);
          if (t) clearTimeout(t);
          timers.current.delete(gone.id);
        }
        return next;
      });
    };
    push = add;
    early.splice(0).forEach(add);
    const map = timers.current;
    return () => {
      push = null;
      map.forEach((t) => clearTimeout(t));
      map.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (items.length === 0) return null;

  return createPortal(
    <div
      className="fixed bottom-4 right-4 left-4 sm:left-auto z-[10040] flex flex-col gap-2.5 items-end pointer-events-none"
      aria-live="polite"
    >
      {items.map((t) => {
        const st = STYLE[t.type];
        return (
          <div
            key={t.id}
            role={t.type === 'error' ? 'alert' : 'status'}
            className="pointer-events-auto w-full sm:w-[360px] bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
          >
            <div className={`h-1 ${st.bar}`} />
            <div className="p-3.5 flex items-start gap-3">
              <img src={logoTransparent} alt="" className="h-5 w-auto object-contain mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-[11px] font-extrabold text-[#0E2A38] leading-tight">{t.title || st.title}</div>
                <p className="mt-0.5 text-[12px] leading-snug text-slate-600 whitespace-pre-line break-words">{t.message}</p>
              </div>
              <div className="shrink-0 flex items-center gap-1.5">
                {st.icon}
                <button
                  type="button"
                  onClick={() => dismiss(t.id)}
                  aria-label="Fermer la notification"
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>,
    document.body
  );
}
