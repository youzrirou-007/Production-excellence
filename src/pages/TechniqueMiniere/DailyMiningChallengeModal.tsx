import React, { useState, useEffect } from 'react';
import confetti from 'canvas-confetti';
import { 
  Zap, Clock, Award, CheckCircle2, AlertTriangle, X, 
  RotateCcw, ArrowRight, ShieldCheck, Flame, Sparkles
} from 'lucide-react';
import { 
  playSuccessChime, 
  playUiClick, 
  playWarningPulse, 
  playBlastImpulse 
} from '../../utils/audioFeedback';
import { addXpAndCheckBadges } from './FormationsGamification';

export interface ChallengeQuestion {
  id: number;
  question: string;
  context: string;
  options: string[];
  correct: number;
  explanation: string;
  expertTip: string;
}

const DAILY_QUESTIONS_POOL: ChallengeQuestion[] = [
  {
    id: 1,
    question: "Quelle est la distance minimale de sécurité absolue entre un nouveau trou de forage et un culot (misfire) ?",
    context: "Situation de reprise de front après volée",
    options: [
      "5 cm",
      "10 cm",
      "20 cm au minimum",
      "50 cm"
    ],
    correct: 2,
    explanation: "La norme minière stricte impose un écart d'au moins 20 cm par rapport à tout culot pour éviter une explosion par friction.",
    expertTip: "Règle QHSE : Marquer systématiquement les culots à la peinture rouge fluo avant de pointer le taillant."
  },
  {
    id: 2,
    question: "Selon la formule d'ingénierie minière, quelle est la longueur de bourrage étanche (Lb) requise pour un trou de Ø 38 mm ?",
    context: "Calcul du confinement de tir",
    options: [
      "Lb = 10 × D (38 cm)",
      "Lb = 20 × D (76 cm)",
      "Lb = 40 × D (152 cm)",
      "10 cm suffisent"
    ],
    correct: 1,
    explanation: "La formule universelle est Lb = 20 × D, soit pour 38 mm : 20 × 0.038 = 0,76 m (76 cm) de bourrage inerte.",
    expertTip: "Un sous-bourrage provoque l'effet canon (blow-out) et une perte de 40% de l'énergie de fracturation."
  },
  {
    id: 3,
    question: "Dans le standard Galerie 12m² SMI, combien de cartouches de TOVEX sont chargées par trou au niveau du bouchon central ?",
    context: "Renforcement du déconfinement initial",
    options: [
      "0 cartouche (100% ANFO)",
      "1 cartouche (100g)",
      "2 cartouches de 100g (Total 200g)",
      "4 cartouches"
    ],
    correct: 2,
    explanation: "Les 6 trous chargés du bouchon central reçoivent 2 cartouches de TOVEX (200g) pour vaincre le confinement triaxial maximal.",
    expertTip: "Tous les autres trous du schéma 12m² ne reçoivent qu'une seule cartouche amorce de 100g."
  },
  {
    id: 4,
    question: "Quel est le micro-retard d'allumage des détonateurs du Groupe 1 (G1) entourant le bouchon central ?",
    context: "Séquence pyrotechnique Nonel",
    options: [
      "0 ms (Instant D0)",
      "25 ms",
      "50 ms",
      "100 ms"
    ],
    correct: 1,
    explanation: "L'allumage progresse par micro-étages réguliers de 25 ms : D0 = 0 ms (bouchon) -> G1 = 25 ms -> G2 = 50 ms -> G3 = 75 ms -> G4 = 100 ms -> Voûte = 125 ms.",
    expertTip: "L'échelonnement milliseconde garantit une face libre pour chaque tranche de roche abattue."
  },
  {
    id: 5,
    question: "Quel débit d'air frais minimal doit être garanti en bout de canard au front de taille avant d'autoriser l'accès des mineurs ?",
    context: "Contrôle atmosphérique & Aérage secondaire",
    options: [
      "0.5 m³/s",
      "1.5 m³/s",
      "Au moins 3,0 m³/s",
      "10.0 m³/s"
    ],
    correct: 2,
    explanation: "Le débit d'aérage secondaire doit être supérieur ou égal à 3 m³/s pour purger les gaz de tir toxiques (CO < 20 ppm, NO2 < 3 ppm).",
    expertTip: "Ne jamais couper le ventilateur d'aérage secondaire pendant les phases de foration et de chargement."
  }
];

export const DailyMiningChallengeModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(60);
  const [isRunning, setIsRunning] = useState(false);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [score, setScore] = useState(0);
  const [isFinished, setIsFinished] = useState(false);
  const [challengeQuestions, setChallengeQuestions] = useState<ChallengeQuestion[]>([]);

  // Initialisation du défi
  useEffect(() => {
    if (isOpen) {
      // Shuffle 4 questions from pool
      const shuffled = [...DAILY_QUESTIONS_POOL].sort(() => 0.5 - Math.random()).slice(0, 4);
      setChallengeQuestions(shuffled);
      setCurrentIdx(0);
      setTimeLeft(60);
      setSelectedOption(null);
      setIsAnswered(false);
      setScore(0);
      setIsFinished(false);
      setIsRunning(true);
    } else {
      setIsRunning(false);
    }
  }, [isOpen]);

  // Chronomètre 60 secondes
  useEffect(() => {
    if (!isRunning || isFinished) return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setIsRunning(false);
          setIsFinished(true);
          playWarningPulse();
          return 0;
        }
        if (prev === 10) {
          playWarningPulse();
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isRunning, isFinished]);

  if (!isOpen) return null;

  const currentQ = challengeQuestions[currentIdx];

  const handleSelectOption = (idx: number) => {
    if (isAnswered || isFinished) return;
    playUiClick();
    setSelectedOption(idx);
    setIsAnswered(true);

    const isCorrect = idx === currentQ.correct;
    if (isCorrect) {
      playSuccessChime();
      setScore(s => s + 1);
    } else {
      playWarningPulse();
    }
  };

  const handleNextQuestion = () => {
    playUiClick();
    if (currentIdx + 1 < challengeQuestions.length) {
      setCurrentIdx(i => i + 1);
      setSelectedOption(null);
      setIsAnswered(false);
    } else {
      // Terminé avec succès
      setIsFinished(true);
      setIsRunning(false);
      playBlastImpulse();
      
      const xpEarned = (score + (selectedOption === currentQ.correct ? 1 : 0)) * 25 + 50;
      addXpAndCheckBadges(xpEarned);
      window.dispatchEvent(new Event('smi_progress_updated'));

      try {
        confetti({
          particleCount: 120,
          spread: 80,
          origin: { y: 0.6 },
          colors: ['#f59e0b', '#fbbf24', '#10b981', '#3b82f6']
        });
      } catch {}
    }
  };

  const handleRestart = () => {
    playUiClick();
    const shuffled = [...DAILY_QUESTIONS_POOL].sort(() => 0.5 - Math.random()).slice(0, 4);
    setChallengeQuestions(shuffled);
    setCurrentIdx(0);
    setTimeLeft(60);
    setSelectedOption(null);
    setIsAnswered(false);
    setScore(0);
    setIsFinished(false);
    setIsRunning(true);
  };

  const timerColor = timeLeft > 20 ? 'text-amber-400 border-amber-400' : 'text-rose-400 border-rose-400 animate-pulse';

  return (
    <div className="fixed inset-0 z-[10000] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-slate-900 border-2 border-amber-500/50 rounded-3xl max-w-xl w-full text-white shadow-2xl overflow-hidden flex flex-col relative">
        
        {/* Header with Timer & XP Badge */}
        <div className="p-5 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-500/20 rounded-2xl border border-amber-400/40">
              <Zap className="w-5 h-5 text-amber-400 fill-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-400">RÉFLEXES CHANTIER</span>
                <span className="text-[9px] bg-slate-800 px-2 py-0.5 rounded text-slate-300 font-mono">CHALLENGE DU JOUR</span>
              </div>
              <h3 className="text-base font-black text-white">Défi Éclair 60s du Boutefeu</h3>
            </div>
          </div>

          {/* Countdown Clock */}
          <div className="flex items-center gap-2">
            <div className={`px-3 py-1.5 rounded-xl border font-mono font-black text-sm flex items-center gap-1.5 bg-slate-950 ${timerColor}`}>
              <Clock className="w-4 h-4" />
              <span>{timeLeft}s</span>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Challenge Body */}
        <div className="p-6 space-y-5">
          {!isFinished ? (
            currentQ && (
              <div className="space-y-4">
                
                {/* Progress bar */}
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Question {currentIdx + 1} sur {challengeQuestions.length}</span>
                  <span className="font-mono text-amber-400 font-bold">Score : {score} point(s)</span>
                </div>
                <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                  <div 
                    className="bg-amber-400 h-full transition-all duration-300"
                    style={{ width: `${((currentIdx + 1) / challengeQuestions.length) * 100}%` }}
                  />
                </div>

                {/* Situation Context & Question */}
                <div className="space-y-2 pt-1">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block bg-slate-800/80 px-2.5 py-1 rounded-lg w-fit border border-slate-700">
                    Contexte : {currentQ.context}
                  </span>
                  <h4 className="text-base sm:text-lg font-black text-white leading-snug">
                    {currentQ.question}
                  </h4>
                </div>

                {/* Options */}
                <div className="space-y-2 pt-2">
                  {currentQ.options.map((opt, oIdx) => {
                    let btnStyle = "bg-slate-800/90 border-slate-700 text-slate-200 hover:border-amber-400/80 hover:bg-slate-800";
                    if (isAnswered) {
                      if (oIdx === currentQ.correct) {
                        btnStyle = "bg-emerald-950/80 border-emerald-400 text-emerald-200 font-black shadow-md";
                      } else if (oIdx === selectedOption) {
                        btnStyle = "bg-rose-950/80 border-rose-500 text-rose-200";
                      } else {
                        btnStyle = "bg-slate-900/40 border-slate-800 text-slate-500 opacity-50";
                      }
                    }

                    return (
                      <button
                        key={oIdx}
                        disabled={isAnswered}
                        onClick={() => handleSelectOption(oIdx)}
                        className={`w-full text-left p-3.5 rounded-xl border text-xs sm:text-sm font-semibold transition-all flex items-center justify-between cursor-pointer ${btnStyle}`}
                      >
                        <span>{opt}</span>
                        {isAnswered && oIdx === currentQ.correct && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Instant Feedback & Next button */}
                {isAnswered && (
                  <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2 animate-fadeIn">
                    <p className="text-xs text-slate-300 font-medium leading-relaxed">
                      💡 <span className="font-bold text-amber-400">{currentQ.explanation}</span>
                    </p>
                    <p className="text-[11px] text-slate-400 font-semibold border-t border-slate-800/80 pt-1.5">
                      ⚠️ {currentQ.expertTip}
                    </p>
                    <div className="pt-2 flex justify-end">
                      <button
                        onClick={handleNextQuestion}
                        className="px-4 py-2 bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
                      >
                        {currentIdx + 1 < challengeQuestions.length ? 'Question Suivante' : 'Terminer le Défi'}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

              </div>
            )
          ) : (
            /* Result Screen */
            <div className="text-center space-y-5 py-4">
              <div className="w-16 h-16 rounded-3xl bg-amber-500/20 border-2 border-amber-400/60 mx-auto flex items-center justify-center text-3xl shadow-xl">
                {score >= 3 ? '🏆' : '⚡'}
              </div>

              <div className="space-y-1.5">
                <h4 className="text-xl font-black text-white">
                  {score >= 3 ? 'Excellence Opérationnelle Validée !' : 'Défi Terminé — Bon Réflexe !'}
                </h4>
                <p className="text-xs text-slate-400">
                  Score final : <span className="font-mono text-amber-400 font-bold text-sm">{score} / {challengeQuestions.length}</span> bonnes réponses en {60 - timeLeft}s.
                </p>
              </div>

              <div className="p-4 bg-slate-950 rounded-2xl border border-slate-800 inline-flex items-center gap-3">
                <Sparkles className="w-5 h-5 text-amber-400" />
                <div className="text-left">
                  <span className="text-[10px] font-black uppercase text-slate-400 block">RÉCOMPENSE ATTRIBUÉE</span>
                  <span className="text-sm font-black text-amber-300 font-mono">+{score * 25 + 50} XP Expérience Mineur</span>
                </div>
              </div>

              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  onClick={handleRestart}
                  className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs uppercase tracking-wider rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Rejouer
                </button>
                <button
                  onClick={onClose}
                  className="px-5 py-2.5 bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl shadow-md transition-all cursor-pointer"
                >
                  Continuer les Formations
                </button>
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
};
