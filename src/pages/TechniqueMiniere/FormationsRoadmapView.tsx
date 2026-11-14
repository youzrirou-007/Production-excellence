import React from 'react';
import { 
  CheckCircle2, ArrowRight, Clock, BookOpen, ShieldCheck, 
  Flame, Award, Sparkles, Lock, Star, ChevronRight, Play, Eye
} from 'lucide-react';
import { FormationModuleCard, ExtendedModuleType } from './types';
import { getLearnerProgress } from './FormationsGamification';
import { playUiClick } from '../../utils/audioFeedback';

export interface RoadmapStep {
  stepNumber: number;
  title: string;
  subtitle: string;
  categoryTag: string;
  modules: FormationModuleCard[];
  description: string;
  skillsGained: string[];
}

export const FormationsRoadmapView: React.FC<{
  modules: FormationModuleCard[];
  onSelectModule: (id: ExtendedModuleType) => void;
}> = ({ modules, onSelectModule }) => {
  const progress = getLearnerProgress();

  const getModule = (id: string) => modules.find(m => m.id === id);

  const ROADMAP_STEPS: RoadmapStep[] = [
    {
      stepNumber: 1,
      title: "Étape 1 — Fondamentaux QHSE, Purge & Aérage",
      subtitle: "Le pré-requis non négociable avant toute foration",
      categoryTag: "SÉCURITÉ STRICTE",
      description: "Apprentissage du triptyque de sécurité (Aérage 3 m³/s, Arrosage, Purge méthodique) et de la règle absolue des 20 cm sur culots de trous (misfires).",
      skillsGained: [
        "Sonorisation de la roche à la barre alu",
        "Protocole de détection des culots non détonés",
        "Mesure multigaz CO & NO2 post-tir"
      ],
      modules: [getModule('securite')].filter(Boolean) as FormationModuleCard[]
    },
    {
      stepNumber: 2,
      title: "Étape 2 — Traçage Compact 9m² (SMI & Langefors)",
      subtitle: "Forage en profil étroit et optimisation d'avancement",
      categoryTag: "TRAÇAGE DE BASE",
      description: "Assimilation des gabarits compacts 3,0m × 3,0m, bouchon cylindrique sans Groupe 4 et comparaison entre standard SMI et standard suédois Langefors.",
      skillsGained: [
        "Positionnement du bouchon sans sur-forage",
        "Suppression du Groupe 4 en profil étroit",
        "Maintien d'un rendement d'avancement ≥ 95%"
      ],
      modules: [getModule('9m2'), getModule('9m2_intl')].filter(Boolean) as FormationModuleCard[]
    },
    {
      stepNumber: 3,
      title: "Étape 3 — Galeries Principales 12m² SMI & International",
      subtitle: "Le standard de référence des travaux miniers souterrains",
      categoryTag: "CŒUR DE MÉTIER",
      description: "Maîtrise complète de la section utile 3,8m × 3,5m, des 7 étages de micro-retards Nonel (D0 à D5) et du bouchon suédois à 6 trous vides centraux.",
      skillsGained: [
        "Implantation du bouchon à 3 vides centraux SMI",
        "Calcul des burdens en roche très dure (> 180 MPa)",
        "Découpe douce de voûte sans écaillage de parement"
      ],
      modules: [getModule('12m2'), getModule('12m2_intl')].filter(Boolean) as FormationModuleCard[]
    },
    {
      stepNumber: 4,
      title: "Étape 4 — Chimie Énergétique, ANFO & Bourrage",
      subtitle: "Optimisation de l'onde de choc et confinement de tir",
      categoryTag: "PYROTECHNIE AVANCÉE",
      description: "Comportement thermodynamique du couplage TOVEX + ANFO, montage de la cartouche amorce de fond et application de la formule Lb = 20 × D.",
      skillsGained: [
        "Densités et vitesses de détonation VOD",
        "Bourrage étanche 76 cm sans effet canon",
        "Régulation de pression d'injection d'ANFO"
      ],
      modules: [getModule('explosifs')].filter(Boolean) as FormationModuleCard[]
    },
    {
      stepNumber: 5,
      title: "Étape 5 — Diagnostic de Volée & Analyse Granulométrique",
      subtitle: "Évaluation du tas de minerai, D50 et sur-profils",
      categoryTag: "EXPERTISE FINALE",
      description: "Analyse post-tir de la forme du tas (Muckpile), optimisation du cycle de chargement LHD et contrôle géotechnique des hors-profils.",
      skillsGained: [
        "Lecture du profil du tas pour godet LHD",
        "Contrôle de la granulométrie D50",
        "Prévention de l'overbreak et des piquets"
      ],
      modules: [getModule('diagnostic')].filter(Boolean) as FormationModuleCard[]
    }
  ];

  return (
    <div className="space-y-8 py-4">
      
      {/* Roadmap Intro banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-amber-950/80 rounded-3xl p-6 md:p-8 text-white border-2 border-amber-500/40 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-400/40 text-xs font-black uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            Parcours Recommandé par la Direction Technique
          </div>
          <h2 className="text-2xl md:text-3xl font-black tracking-tight">
            Arbre de Progression & Qualifications Minières
          </h2>
          <p className="text-slate-300 text-xs sm:text-sm font-medium leading-relaxed">
            Suivez les 5 étapes pédagogiques ordonnées pour franchir chaque jalon technique et obtenir l'homologation officielle Maître-Artificier SMI.
          </p>
        </div>

        <div className="bg-slate-950/80 p-4 rounded-2xl border border-slate-700 text-center space-y-1 flex-shrink-0">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block">AVANCEMENT DU PARCOURS</span>
          <div className="text-2xl font-black text-amber-400 font-mono">
            {progress.completedModules.length} / 7 <span className="text-xs text-slate-400 font-sans">modules validés</span>
          </div>
          <span className="text-[11px] text-emerald-400 font-bold block">
            {Math.round((progress.completedModules.length / 7) * 100)}% du cursus achevé
          </span>
        </div>
      </div>

      {/* Sequential Steps */}
      <div className="relative space-y-8 pl-4 sm:pl-8 before:absolute before:left-8 sm:before:left-12 before:top-8 before:bottom-8 before:w-1 before:bg-gradient-to-b before:from-amber-500 before:via-slate-300 before:to-slate-200">
        {ROADMAP_STEPS.map((step) => {
          const stepModuleIds = step.modules.map(m => m.id);
          const isStepCompleted = stepModuleIds.every(id => progress.completedModules.includes(id));
          const isStepInProgress = stepModuleIds.some(id => progress.completedModules.includes(id)) && !isStepCompleted;

          return (
            <div key={step.stepNumber} className="relative pl-8 sm:pl-12 group">
              
              {/* Step Marker Badge on vertical line */}
              <div className={`absolute left-0 sm:left-4 -translate-x-1/2 top-4 w-9 h-9 rounded-2xl flex items-center justify-center font-mono font-black text-sm shadow-md border-2 transition-all ${
                isStepCompleted 
                  ? 'bg-emerald-600 border-emerald-300 text-white' 
                  : isStepInProgress
                    ? 'bg-amber-500 border-yellow-300 text-slate-950 animate-pulse'
                    : 'bg-white border-slate-300 text-slate-700'
              }`}>
                {isStepCompleted ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  step.stepNumber
                )}
              </div>

              {/* Step Card Container */}
              <div className={`bg-white rounded-3xl p-6 sm:p-7 border-2 transition-all shadow-sm hover:shadow-md space-y-6 ${
                isStepCompleted 
                  ? 'border-emerald-200 bg-gradient-to-br from-white to-emerald-50/20' 
                  : isStepInProgress
                    ? 'border-amber-300 bg-gradient-to-br from-white to-amber-50/20'
                    : 'border-slate-200'
              }`}>
                
                {/* Step Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                        {step.categoryTag}
                      </span>
                      {isStepCompleted && (
                        <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" /> ÉTAPE VALIDÉE
                        </span>
                      )}
                    </div>
                    <h3 className="text-xl font-black text-slate-900 tracking-tight mt-1">
                      {step.title}
                    </h3>
                    <p className="text-xs font-bold text-amber-700 uppercase tracking-wider">
                      {step.subtitle}
                    </p>
                  </div>

                  <span className="text-xs font-bold text-slate-500">
                    {step.modules.length} module{step.modules.length > 1 ? 's' : ''} requis
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-slate-600 font-medium leading-relaxed">
                  {step.description}
                </p>

                {/* Skills Gained */}
                <div className="space-y-2 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                  <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider block">
                    COMPÉTENCES OPÉRATIONNELLES ACQUISES :
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-medium text-slate-700">
                    {step.skillsGained.map((skill, sIdx) => (
                      <div key={sIdx} className="flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0 mt-0.5" />
                        <span className="leading-snug">{skill}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Step Module Cards Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  {step.modules.map((mod) => {
                    const isModCompleted = progress.completedModules.includes(mod.id);
                    return (
                      <div
                        key={mod.id}
                        onClick={() => {
                          playUiClick();
                          onSelectModule(mod.id);
                        }}
                        className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between space-y-4 group/card ${
                          isModCompleted
                            ? 'bg-white border-emerald-300/80 hover:border-emerald-500 shadow-sm'
                            : 'bg-slate-50 border-slate-200 hover:border-amber-400 hover:bg-white shadow-sm'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className={`${mod.badgeBg} ${mod.badgeText} text-[8px] font-black px-2 py-0.5 rounded uppercase tracking-wider`}>
                              {mod.categoryLabel}
                            </span>
                            <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                              <Clock className="w-3 h-3 text-amber-500" /> {mod.duration}
                            </span>
                          </div>

                          <h4 className="text-base font-black text-slate-900 group-hover/card:text-amber-600 transition-colors">
                            {mod.title}
                          </h4>
                          <p className="text-xs text-slate-500 font-medium line-clamp-1">
                            {mod.subtitle}
                          </p>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                          {isModCompleted ? (
                            <span className="text-xs font-black text-emerald-600 flex items-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4" /> Certifié (100%)
                            </span>
                          ) : (
                            <span className="text-xs font-bold text-slate-500 flex items-center gap-1">
                              <BookOpen className="w-3.5 h-3.5 text-amber-500" /> {mod.slidesCount} Slides HD
                            </span>
                          )}

                          <button className="px-3 py-1.5 bg-slate-900 group-hover/card:bg-amber-500 text-white group-hover/card:text-slate-950 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1 transition-all">
                            {isModCompleted ? 'Réviser' : 'Démarrer'}
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

              </div>

            </div>
          );
        })}
      </div>

    </div>
  );
};
