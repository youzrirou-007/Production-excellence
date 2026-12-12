import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle, HelpCircle, Info } from 'lucide-react';
import logoTransparent from '../assets/images/hydromines-logo-transparent.webp';

/**
 * Boîte de dialogue unique de la plateforme (remplace alert() / confirm() du navigateur).
 *  - confirmDialog({...}) -> Promise<boolean>  (true = confirmé, false = annulé / Échap)
 *  - infoDialog({...})    -> Promise<void>     (un seul bouton)
 * <ConfirmHost /> est monté UNE seule fois, dans App.tsx.
 */
export type DialogTone = 'primary' | 'danger' | 'info' | 'success';

export interface DialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: DialogTone;
}

interface QueuedDialog extends DialogOptions {
  kind: 'confirm' | 'info';
  resolve: (value: boolean) => void;
}

let enqueue: ((d: QueuedDialog) => void) | null = null;
const pendingBeforeMount: QueuedDialog[] = [];

function push(d: QueuedDialog) {
  if (enqueue) enqueue(d);
  else pendingBeforeMount.push(d);
}

export function confirmDialog(options: DialogOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => push({ ...options, kind: 'confirm', resolve }));
}

export function infoDialog(options: Omit<DialogOptions, 'cancelLabel'>): Promise<void> {
  return new Promise<void>((resolve) =>
    push({ tone: 'info', ...options, kind: 'info', resolve: () => resolve() })
  );
}

const TONES: Record<DialogTone, { bar: string; button: string; icon: React.ReactNode }> = {
  primary: {
    bar: 'bg-[#00A0E3]',
    // texte blanc : cyan foncé #0B6F9E (5,55:1) ; le cyan vif #00A0E3 (2,94:1) reste pour la barre et l'icône
    button: 'bg-[#0B6F9E] hover:bg-[#0A5F87] focus-visible:ring-[#00A0E3]/40',
    icon: <HelpCircle className="w-5 h-5 text-[#00A0E3]" />,
  },
  danger: {
    bar: 'bg-[#B3261E]',
    button: 'bg-[#B3261E] hover:bg-[#8C1D18] focus-visible:ring-[#B3261E]/40',
    icon: <AlertTriangle className="w-5 h-5 text-[#B3261E]" />,
  },
  success: {
    bar: 'bg-[#1E8E5A]',
    // texte blanc : vert #177A4C (5,35:1) au lieu de #1E8E5A (4,14:1)
    button: 'bg-[#177A4C] hover:bg-[#166B43] focus-visible:ring-[#1E8E5A]/40',
    icon: <CheckCircle className="w-5 h-5 text-[#1E8E5A]" />,
  },
  info: {
    bar: 'bg-[#00A0E3]',
    // texte blanc : cyan foncé #0B6F9E (5,55:1) ; le cyan vif #00A0E3 (2,94:1) reste pour la barre et l'icône
    button: 'bg-[#0B6F9E] hover:bg-[#0A5F87] focus-visible:ring-[#00A0E3]/40',
    icon: <Info className="w-5 h-5 text-[#00A0E3]" />,
  },
};

export function ConfirmHost() {
  const [queue, setQueue] = useState<QueuedDialog[]>([]);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const current = queue[0];

  useEffect(() => {
    enqueue = (d) => setQueue((q) => [...q, d]);
    if (pendingBeforeMount.length) {
      const early = pendingBeforeMount.splice(0);
      setQueue((q) => [...q, ...early]);
    }
    return () => { enqueue = null; };
  }, []);

  const close = (result: boolean) => {
    if (!current) return;
    current.resolve(result);
    setQueue((q) => q.slice(1));
  };

  useEffect(() => {
    if (!current) return;
    // Action destructrice : le focus va sur « Annuler » pour éviter un Entrée accidentel.
    const target = current.tone === 'danger' ? cancelRef.current : confirmRef.current;
    target?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  if (!current) return null;
  const tone = TONES[current.tone || (current.kind === 'info' ? 'info' : 'primary')];

  return createPortal(
    <div
      className="fixed inset-0 z-[10050] flex items-center justify-center p-4 bg-[#0E2A38]/55 backdrop-blur-sm"
      onMouseDown={(e) => { if (e.target === e.currentTarget && current.kind === 'confirm') close(false); }}
      role="presentation"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="hm-dialog-title"
        aria-describedby="hm-dialog-message"
        className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
      >
        <div className={`h-1 ${tone.bar}`} />
        <div className="px-6 pt-5 flex items-center justify-between">
          <img src={logoTransparent} alt="HYDROMINES" className="h-7 w-auto object-contain" />
          {tone.icon}
        </div>
        <div className="px-6 pt-3 pb-5">
          <h3 id="hm-dialog-title" className="text-[15px] font-extrabold text-[#0E2A38] leading-snug">
            {current.title}
          </h3>
          <p id="hm-dialog-message" className="mt-2 text-[13px] leading-relaxed text-slate-600 whitespace-pre-line">
            {current.message}
          </p>
        </div>
        <div className="px-6 pb-5 flex justify-end gap-2.5">
          {current.kind === 'confirm' && (
            <button
              ref={cancelRef}
              type="button"
              onClick={() => close(false)}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 transition-colors"
            >
              {current.cancelLabel || 'Annuler'}
            </button>
          )}
          <button
            ref={confirmRef}
            type="button"
            onClick={() => close(true)}
            className={`px-4 py-2 rounded-xl text-xs font-bold text-white focus:outline-none focus-visible:ring-2 transition-colors ${tone.button}`}
          >
            {current.confirmLabel || (current.kind === 'info' ? 'Compris' : 'Confirmer')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
