import React, { useState, useEffect } from 'react';
import confetti from 'canvas-confetti';
import { 
  Trophy, Award, Crown, Sparkles, Star, CheckCircle2, 
  ShieldCheck, Flame, Layers, Zap, BookOpen, Clock, X, ChevronRight, Lock
} from 'lucide-react';
import { playSuccessChime, playUiClick } from '../../utils/audioFeedback';

export interface MiningRank {
  title: string;
  minXp: number;
  maxXp: number;
  badgeColor: string;
  badgeBorder: string;
  textColor: string;
  icon: React.ReactNode;
  description: string;
}

export const MINING_RANKS: MiningRank[] = [
  {
    title: 'Apprenti Mineur SMI',
    minXp: 0,
    maxXp: 200,
    badgeColor: 'bg-slate-800',
    badgeBorder: 'border-slate-600',
    textColor: 'text-slate-200',
    icon: <BookOpen className="w-4 h-4 text-slate-300" />,
    description: 'Assimilation des fondamentaux de sécurité, triptyque aérage et purge.'
  },
  {
    title: 'Foreur Qualifié',
    minXp: 200,
    maxXp: 500,
    badgeColor: 'bg-blue-900/90',
    badgeBorder: 'border-blue-500/50',
    textColor: 'text-blue-200',
    icon: <ShieldCheck className="w-4 h-4 text-blue-400" />,
    description: 'Maîtrise du parallélisme, du pointage laser et des traçages 9m².'
  },
  {
    title: 'Boutefeu Certifié',
    minXp: 500,
    maxXp: 900,
    badgeColor: 'bg-amber-900/90',
    badgeBorder: 'border-amber-500/50',
    textColor: 'text-amber-300',
    icon: <Flame className="w-4 h-4 text-amber-400" />,
    description: 'Expertise des séquences Nonel D0-D5, ratios de charge et bourrage 76cm.'
  },
  {
    title: 'Maître-Artificier SMI',
    minXp: 900,
    maxXp: 9999,
    badgeColor: 'bg-gradient-to-r from-amber-600 to-yellow-500',
    badgeBorder: 'border-yellow-300',
    textColor: 'text-slate-950',
    icon: <Crown className="w-4 h-4 text-yellow-100" />,
    description: 'Plus haute distinction technique : maîtrise intégrale Langefors et zéro-incident.'
  }
];

export interface MiningBadge {
  id: string;
  title: string;
  category: string;
  icon: string;
  description: string;
  requirement: string;
  xpBonus: number;
}

export const MINING_BADGES: MiningBadge[] = [
  {
    id: 'badge_bouchon',
    title: 'Maître du Bouchon 12m²',
    category: 'Ingénierie de Forage',
    icon: '🎯',
    description: 'A validé le schéma 12m² SMI avec 100% de bonnes réponses sur le déconfinement.',
    requirement: 'Compléter le module 12m² SMI',
    xpBonus: 150
  },
  {
    id: 'badge_chimiste',
    title: 'Chimiste Pyrotechnique',
    category: 'Explosifs',
    icon: '💣',
    description: 'Expertise du montage TOVEX en amorce de fond et densité ANFO.',
    requirement: 'Compléter le module Chimie des Explosifs',
    xpBonus: 120
  },
  {
    id: 'badge_securite',
    title: 'Gardien Zéro-Accident',
    category: 'QHSE & Prévention',
    icon: '🛡️',
    description: 'Respect absolu de la règle des 20 cm sur culots et du triptyque de purge.',
    requirement: 'Compléter le module Sécurité & Purge',
    xpBonus: 150
  },
  {
    id: 'badge_langefors',
    title: 'Expert Langefors 1963',
    category: 'Standard International',
    icon: '📐',
    description: 'Maîtrise du bouchon suédois à 6 trous vides en roche très dure.',
    requirement: 'Compléter les modules 12m² et 9m² International',
    xpBonus: 180
  },
  {
    id: 'badge_diagnostic',
    title: 'Analyste de Volée',
    category: 'Performance',
    icon: '📊',
    description: 'Diagnostic précis de la granulométrie D50 et du profil du tas (Muckpile).',
    requirement: 'Compléter le module Diagnostic & Performance',
    xpBonus: 120
  },
  {
    id: 'badge_defi_eclair',
    title: 'Artificier Rapide 60s',
    category: 'Réflexes Chantier',
    icon: '⚡',
    description: 'A réussi le Défi Éclair du Jour en moins de 60 secondes sans aucune erreur.',
    requirement: 'Réussir 1 Défi Éclair du Jour',
    xpBonus: 100
  },
  {
    id: 'badge_grand_chelem',
    title: 'Grand Chelem SMI',
    category: 'Excellence Totale',
    icon: '👑',
    description: 'A complété les 7 modules de formation certifiants de l\'académie.',
    requirement: 'Obtenir les 7 certificats officiels',
    xpBonus: 300
  }
];

export interface LearnerProgressState {
  xp: number;
  completedModules: string[];
  moduleScores: Record<string, number>;
  unlockedBadges: string[];
  dailyChallengesCompleted: number;
  lastDailyDate?: string;
}

const STORAGE_KEY = 'smi_learner_progress_v2';

export const getLearnerProgress = (): LearnerProgressState => {
  if (typeof window === 'undefined') {
    return { xp: 350, completedModules: ['12m2'], moduleScores: { '12m2': 100 }, unlockedBadges: ['badge_bouchon'], dailyChallengesCompleted: 1 };
  }
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      return JSON.parse(saved);
    }
  } catch {
    // fallback
  }
  // Default welcoming initial state showing tangible progress
  const defaultState: LearnerProgressState = {
    xp: 380,
    completedModules: ['12m2', 'securite'],
    moduleScores: { '12m2': 100, 'securite': 95 },
    unlockedBadges: ['badge_bouchon', 'badge_securite'],
    dailyChallengesCompleted: 1
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(defaultState));
  } catch {}
  return defaultState;
};

export const saveLearnerProgress = (progress: LearnerProgressState) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {}
};

export const addXpAndCheckBadges = (
  xpToAdd: number, 
  moduleId?: string, 
  scorePercentage?: number
): { newXp: number; newBadges: string[]; rankUp: boolean } => {
  const current = getLearnerProgress();
  const oldRank = getCurrentRank(current.xp);
  
  let updatedXp = current.xp + xpToAdd;
  const completed = [...current.completedModules];
  const scores = { ...current.moduleScores };
  
  if (moduleId && !completed.includes(moduleId)) {
    completed.push(moduleId);
  }
  if (moduleId && scorePercentage !== undefined) {
    scores[moduleId] = Math.max(scores[moduleId] || 0, scorePercentage);
  }

  const unlocked = [...current.unlockedBadges];
  const newBadges: string[] = [];

  // Check Badge conditions
  if (completed.includes('12m2') && !unlocked.includes('badge_bouchon')) {
    unlocked.push('badge_bouchon');
    newBadges.push('badge_bouchon');
    updatedXp += 150;
  }
  if (completed.includes('explosifs') && !unlocked.includes('badge_chimiste')) {
    unlocked.push('badge_chimiste');
    newBadges.push('badge_chimiste');
    updatedXp += 120;
  }
  if (completed.includes('securite') && !unlocked.includes('badge_securite')) {
    unlocked.push('badge_securite');
    newBadges.push('badge_securite');
    updatedXp += 150;
  }
  if (completed.includes('12m2_intl') && completed.includes('9m2_intl') && !unlocked.includes('badge_langefors')) {
    unlocked.push('badge_langefors');
    newBadges.push('badge_langefors');
    updatedXp += 180;
  }
  if (completed.includes('diagnostic') && !unlocked.includes('badge_diagnostic')) {
    unlocked.push('badge_diagnostic');
    newBadges.push('badge_diagnostic');
    updatedXp += 120;
  }
  if (completed.length >= 7 && !unlocked.includes('badge_grand_chelem')) {
    unlocked.push('badge_grand_chelem');
    newBadges.push('badge_grand_chelem');
    updatedXp += 300;
  }

  const newProgress: LearnerProgressState = {
    ...current,
    xp: updatedXp,
    completedModules: completed,
    moduleScores: scores,
    unlockedBadges: unlocked
  };

  saveLearnerProgress(newProgress);
  
  const newRank = getCurrentRank(updatedXp);
  const rankUp = newRank.title !== oldRank.title;

  return { newXp: updatedXp, newBadges, rankUp };
};

export const getCurrentRank = (xp: number): MiningRank => {
  const rank = MINING_RANKS.find(r => xp >= r.minXp && xp < r.maxXp);
  return rank || MINING_RANKS[MINING_RANKS.length - 1];
};

export const getNextRank = (xp: number): MiningRank | null => {
  const currentIndex = MINING_RANKS.findIndex(r => xp >= r.minXp && xp < r.maxXp);
  if (currentIndex >= 0 && currentIndex < MINING_RANKS.length - 1) {
    return MINING_RANKS[currentIndex + 1];
  }
  return null;
};

// ==========================================
// COMPOSANT HEADER DE PROGRESSION & RANG
// ==========================================
export const FormationsGamificationBar: React.FC<{
  onOpenBadges: () => void;
  onOpenDailyChallenge: () => void;
  onOpenPocketCards: () => void;
}> = ({ onOpenBadges, onOpenDailyChallenge, onOpenPocketCards }) => {
  const [progress, setProgress] = useState<LearnerProgressState>(getLearnerProgress());

  useEffect(() => {
    const handleUpdate = () => setProgress(getLearnerProgress());
    window.addEventListener('storage', handleUpdate);
    window.addEventListener('smi_progress_updated', handleUpdate);
    return () => {
      window.removeEventListener('storage', handleUpdate);
      window.removeEventListener('smi_progress_updated', handleUpdate);
    };
  }, []);

  const rank = getCurrentRank(progress.xp);
  const nextRank = getNextRank(progress.xp);

  let progressPercent = 100;
  let xpNeededForNext = 0;
  if (nextRank) {
    const range = nextRank.minXp - rank.minXp;
    const currentInLevel = progress.xp - rank.minXp;
    progressPercent = Math.min(100, Math.max(0, Math.round((currentInLevel / range) * 100)));
    xpNeededForNext = nextRank.minXp - progress.xp;
  }

  const totalModulesCount = 7;
  const completedCount = progress.completedModules.length;
  const completionPercentage = Math.round((completedCount / totalModulesCount) * 100);

  return (
    <div className="bg-white border-2 border-slate-200 rounded-3xl p-5 md:p-6 shadow-sm space-y-4">
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5">
        
        {/* Learner Rank & Identity */}
        <div className="flex items-center gap-3.5">
          <div className={`p-3.5 rounded-2xl ${rank.badgeColor} border-2 ${rank.badgeBorder} shadow-md flex items-center justify-center relative overflow-hidden group`}>
            <div className="relative z-10">{rank.icon}</div>
            <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">RANG PROFESSIONNEL SMI</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-300/60 text-[10px] font-black">
                <Sparkles className="w-3 h-3 text-amber-500" /> NIVEAU {MINING_RANKS.indexOf(rank) + 1}/4
              </span>
            </div>
            <h2 className="text-lg md:text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
              {rank.title}
            </h2>
            <p className="text-xs text-slate-500 font-medium line-clamp-1 max-w-md">
              {rank.description}
            </p>
          </div>
        </div>

        {/* Action Quick Hub Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          {/* Daily 60s Challenge */}
          <button
            onClick={() => {
              playUiClick();
              onOpenDailyChallenge();
            }}
            className="flex-1 sm:flex-none px-4 py-2.5 bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer border border-yellow-300/60"
          >
            <Zap className="w-4 h-4 fill-slate-950" />
            Défi Éclair 60s
            <span className="px-1.5 py-0.5 bg-slate-950 text-amber-300 rounded text-[10px] font-mono">+100 XP</span>
          </button>

          {/* Pocket Cheat-sheets */}
          <button
            onClick={() => {
              playUiClick();
              onOpenPocketCards();
            }}
            className="flex-1 sm:flex-none px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer border border-slate-300"
          >
            <BookOpen className="w-4 h-4 text-amber-600" />
            Fiches Mémos & Formules
          </button>

          {/* Badges Collection Button */}
          <button
            onClick={() => {
              playUiClick();
              onOpenBadges();
            }}
            className="flex-1 sm:flex-none px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-amber-400 font-black text-xs uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer border border-slate-700 shadow-sm"
          >
            <Trophy className="w-4 h-4 text-amber-400" />
            Badges ({progress.unlockedBadges.length}/{MINING_BADGES.length})
          </button>
        </div>

      </div>

      {/* Progress Bars & Metric Counter Grid */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-2 border-t border-slate-100">
        
        {/* XP Progression to next Rank */}
        <div className="md:col-span-7 bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-extrabold text-slate-700 flex items-center gap-1.5">
              <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
              Expérience Totale : <span className="font-mono text-amber-700 font-black">{progress.xp} XP</span>
            </span>
            <span className="text-[11px] text-slate-500 font-bold">
              {nextRank ? `Encore ${xpNeededForNext} XP pour ${nextRank.title}` : 'Rang Maximal Atteint ★'}
            </span>
          </div>
          <div className="w-full bg-slate-200 rounded-full h-3 overflow-hidden p-0.5">
            <div 
              className="bg-gradient-to-r from-amber-500 to-yellow-400 h-full rounded-full transition-all duration-700 shadow-sm"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Modules Completion Stats */}
        <div className="md:col-span-5 bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80 flex items-center justify-between">
          <div className="space-y-0.5">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">PARCOURS D'ACADÉMIE</span>
            <div className="text-base font-black text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {completedCount} / {totalModulesCount} Modules Certifiés
            </div>
          </div>
          <div className="text-right">
            <span className="text-2xl font-black text-emerald-600 font-mono">{completionPercentage}%</span>
          </div>
        </div>

      </div>
    </div>
  );
};

// ==========================================
// MODAL DE LA COLLECTION DES BADGES
// ==========================================
export const BadgesCollectionModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;
  const progress = getLearnerProgress();

  return (
    <div className="fixed inset-0 z-[10000] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border-2 border-amber-500/40 rounded-3xl max-w-2xl w-full text-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="p-6 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-500/20 rounded-2xl border border-amber-400/40">
              <Trophy className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <h3 className="text-lg font-black tracking-tight text-white flex items-center gap-2">
                Trophées & Badges d'Excellence SMI
              </h3>
              <p className="text-xs text-slate-400">
                Débloqués : {progress.unlockedBadges.length} sur {MINING_BADGES.length} récompenses
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Badges Grid */}
        <div className="p-6 overflow-y-auto space-y-3">
          {MINING_BADGES.map((badge) => {
            const isUnlocked = progress.unlockedBadges.includes(badge.id);
            return (
              <div
                key={badge.id}
                className={`p-4 rounded-2xl border transition-all flex items-start gap-4 ${
                  isUnlocked
                    ? 'bg-gradient-to-r from-slate-800/90 to-amber-950/40 border-amber-400/50 shadow-md'
                    : 'bg-slate-950/60 border-slate-800 opacity-60'
                }`}
              >
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-2xl flex-shrink-0 border ${
                  isUnlocked ? 'bg-amber-500/20 border-amber-400/60 shadow-inner' : 'bg-slate-800 border-slate-700 grayscale'
                }`}>
                  {badge.icon}
                </div>

                <div className="flex-1 space-y-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-black text-white">{badge.title}</h4>
                      <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                        {badge.category}
                      </span>
                    </div>
                    <span className="text-xs font-mono font-black text-amber-400">
                      +{badge.xpBonus} XP
                    </span>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed font-medium">
                    {badge.description}
                  </p>

                  <div className="flex items-center gap-2 pt-1">
                    {isUnlocked ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-400 uppercase tracking-wider">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> DÉBLOQUÉ & VALIDÉ
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-400">
                        <Lock className="w-3 h-3 text-slate-500" /> Condition : {badge.requirement}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <span>Chaque badge enrichit votre profil et débloque le rang Maître-Artificier.</span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl text-xs transition-colors cursor-pointer"
          >
            Fermer
          </button>
        </div>

      </div>
    </div>
  );
};
