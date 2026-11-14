import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowUp, ArrowDown, CheckCircle, AlertTriangle, Play, Activity } from 'lucide-react';

interface Step5Props {
  step5Sequence: string[];
  setStep5Sequence: React.Dispatch<React.SetStateAction<string[]>>;
  step5SequenceSuccess: boolean;
  step5SequenceSubmitted: boolean;
  step5Q: string;
  setStep5Q: (val: string) => void;
  moveSequenceItem: (index: number, direction: 'up' | 'down') => void;
  handleStep5VerifyOrder: () => void;
}

export const Step5DetonationSequence: React.FC<Step5Props> = ({
  step5Sequence,
  setStep5Sequence,
  step5SequenceSuccess,
  step5SequenceSubmitted,
  step5Q,
  setStep5Q,
  moveSequenceItem,
  handleStep5VerifyOrder
}) => {
  const [isPlayingAnimation, setIsPlayingAnimation] = useState(false);
  const [activeAnimStep, setActiveAnimStep] = useState<number | null>(null);

  const startDetonationAnimation = () => {
    setIsPlayingAnimation(true);
    setActiveAnimStep(0);

    const delays = [0, 1, 2, 3, 4, 5, 6];
    delays.forEach((stepIdx) => {
      setTimeout(() => {
        setActiveAnimStep(stepIdx);
        if (stepIdx === 6) {
          setTimeout(() => {
            setIsPlayingAnimation(false);
            setActiveAnimStep(null);
          }, 800);
        }
      }, stepIdx * 450);
    });
  };

  const getStepColorClass = (item: string) => {
    const ms = Number((item.match(/\((\d+)\s?ms\)/) || [])[1]);
    if (ms === 0) return 'border-l-4 border-l-yellow-500';
    if (ms === 25) return 'border-l-4 border-l-blue-500';
    if (ms === 50) return 'border-l-4 border-l-red-500';
    if (ms === 75) return 'border-l-4 border-l-cyan-500';
    if (ms === 100) return 'border-l-4 border-l-orange-500';
    if (ms === 125) return 'border-l-4 border-l-purple-500';
    if (ms === 150) return 'border-l-4 border-l-pink-500';
    return '';
  };

  const getStepBgColor = (idx: number) => {
    if (activeAnimStep === idx) return 'bg-[#b8860b]/15 border-[#b8860b]/40 shadow-xs ring-1 ring-[#b8860b]/10';
    return 'bg-white border-slate-200 hover:border-slate-300';
  };

  return (
    <div className="space-y-8" id="step5-workspace">
      <div>
        <p className="text-sm text-slate-600 leading-relaxed font-medium">
          Une détonation n'est jamais instantanée. Elle est ordonnée à la milliseconde près (ms). 
          <strong> Le bouchon au centre doit impérativement détoner en premier (0 ms)</strong> pour créer l'espace vide nécessaire avant que les couronnes d'élargissement ne s'abattent l'une après l'autre.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Sorting Timeline Column */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <span className="text-xs font-black text-[#b8860b] flex items-center gap-1.5">
              <Activity className="w-4 h-4" />
              Séquenceur de micro-retards : remettez les étapes dans l'ordre
            </span>
            <button
              onClick={startDetonationAnimation}
              disabled={isPlayingAnimation}
              className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-black text-[11.5px] rounded-xl transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5 fill-white" />
              {isPlayingAnimation ? "Simulation en cours…" : "Simuler la détonation"}
            </button>
          </div>

          <div className="space-y-2.5">
            <AnimatePresence mode="popLayout">
              {step5Sequence.map((item, idx) => {
                const stepColorBorder = getStepColorClass(item);
                const isCurrentActiveAnim = activeAnimStep === idx;

                return (
                  <motion.div
                    key={item}
                    layout
                    className={`p-3.5 border rounded-2xl flex items-center justify-between transition-all duration-300 shadow-2xs relative overflow-hidden ${stepColorBorder} ${getStepBgColor(idx)}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-6 h-6 rounded-lg text-[11.5px] font-mono font-bold flex items-center justify-center ${
                        isCurrentActiveAnim ? 'bg-[#b8860b] text-white animate-pulse' : 'bg-slate-100 text-slate-500'
                      }`}>
                        {idx + 1}
                      </div>
                      <div>
                        <span className="text-xs font-black text-slate-700">{item}</span>
                        {isCurrentActiveAnim && (
                          <span className="ml-2.5 text-[11px] font-black text-[#b8860b] animate-pulse">Détonation</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => moveSequenceItem(idx, 'up')}
                        disabled={idx === 0 || isPlayingAnimation}
                        className="p-1.5 hover:bg-slate-100 border border-slate-200 hover:border-slate-300 rounded-lg text-slate-500 cursor-pointer transition-colors disabled:opacity-30 disabled:pointer-events-none"
                        title="Monter"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => moveSequenceItem(idx, 'down')}
                        disabled={idx === step5Sequence.length - 1 || isPlayingAnimation}
                        className="p-1.5 hover:bg-slate-100 border border-slate-200 hover:border-slate-300 rounded-lg text-slate-500 cursor-pointer transition-colors disabled:opacity-30 disabled:pointer-events-none"
                        title="Descendre"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Progress pulse fill indicator */}
                    {isCurrentActiveAnim && (
                      <motion.div 
                        initial={{ left: '-100%' }}
                        animate={{ left: '0%' }}
                        transition={{ duration: 0.4 }}
                        className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#b8860b]"
                      />
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>

          <div className="pt-2 flex justify-end gap-2.5">
            <button
              onClick={handleStep5VerifyOrder}
              className="px-6 py-3 bg-[#b8860b] text-white hover:bg-[#9a7209] font-black text-xs rounded-xl transition-all cursor-pointer shadow-sm"
            >
              Vérifier la conformité de la séquence
            </button>
          </div>

          {step5SequenceSubmitted && (
            <motion.div 
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`p-4 rounded-2xl border text-xs font-bold leading-relaxed ${
                step5SequenceSuccess 
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800' 
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {step5SequenceSuccess ? (
                <p className="flex items-center gap-2 font-black ">
                  <CheckCircle className="w-5 h-5 shrink-0" /> Séquence conforme. Le front se décompresse vers le vide central sans perturbation.
                </p>
              ) : (
                <div className="space-y-1">
                  <p className="font-black flex items-center gap-1.5">
                    <AlertTriangle className="w-5 h-5 shrink-0 text-rose-600" /> Ordre non conforme
                  </p>
                  <p className="text-[10.5px] text-rose-600 font-bold leading-relaxed pl-6">
                    Le tir commence toujours par le Bouchon central (0 ms) pour vider le cœur, puis s'élargit du groupe 1 (25 ms) au groupe 4 (100 ms), passe aux parements et au radier (125 ms) et finit par la voûte (150 ms).
                  </p>
                </div>
              )}
            </motion.div>
          )}
        </div>

        {/* Informative Visual Timeline Explainer Card */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-slate-50 border border-slate-200/80 rounded-3xl p-5 space-y-4">
            <h5 className="text-[11.5px] font-black text-[#b8860b]">
              Visualisation : Onde de choc (ms)
            </h5>
            <p className="text-[11.5px] text-slate-600 leading-relaxed font-medium">
              Chaque micro-retard correspond à l'explosion ordonnée d'un groupe de trous. Le délai entre deux groupes d'élargissement est de <strong>25 ms</strong> ; les parements et le radier partent à 125 ms et la voûte en dernier, à 150 ms.
            </p>

            <div className="border border-slate-200 rounded-2xl p-4 bg-white text-center space-y-3 shadow-2xs">
              <span className="text-[11px] font-black text-slate-400 block">Propagation théorique</span>
              
              {/* Graphic animation representation */}
              <div className="w-36 h-36 mx-auto rounded-full bg-slate-900 relative overflow-hidden flex items-center justify-center border border-slate-800">
                
                {/* Outward rings */}
                <div className={`absolute w-6 h-6 rounded-full border border-yellow-500 ${isPlayingAnimation && activeAnimStep === 0 ? 'scale-150 border-2 bg-yellow-500/20' : ''} transition-all duration-300`} />
                <div className={`absolute w-12 h-12 rounded-full border border-blue-500 ${isPlayingAnimation && activeAnimStep === 1 ? 'scale-125 border-2 bg-blue-500/20' : ''} transition-all duration-300`} />
                <div className={`absolute w-18 h-18 rounded-full border border-red-500 ${isPlayingAnimation && activeAnimStep === 2 ? 'scale-115 border-2 bg-red-500/20' : ''} transition-all duration-300`} />
                <div className={`absolute w-24 h-24 rounded-full border border-cyan-500 ${isPlayingAnimation && activeAnimStep === 3 ? 'scale-110 border-2 bg-cyan-500/20' : ''} transition-all duration-300`} />
                <div className={`absolute w-28 h-28 rounded-full border border-orange-500 ${isPlayingAnimation && activeAnimStep === 4 ? 'scale-105 border-2 bg-orange-500/20' : ''} transition-all duration-300`} />
                <div className={`absolute w-32 h-32 rounded-full border border-purple-500 ${isPlayingAnimation && activeAnimStep === 5 ? 'scale-100 border-2 bg-purple-500/20' : ''} transition-all duration-300`} />
                <div className={`absolute w-36 h-36 rounded-full border border-pink-500 ${isPlayingAnimation && activeAnimStep === 6 ? 'scale-100 border-2 bg-pink-500/20' : ''} transition-all duration-300`} />

                <span className="text-[11px] font-mono font-bold text-slate-400 z-10 bg-slate-900/80 px-2 py-0.5 rounded-md border border-slate-800">
                  {isPlayingAnimation ? `${activeAnimStep !== null ? activeAnimStep * 25 : 0} ms` : 'En attente'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 font-bold ">Cliquez sur « Simuler la détonation » pour lancer</p>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
