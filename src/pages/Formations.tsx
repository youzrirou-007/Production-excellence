import React, { useState, useEffect } from 'react';
import excellenceCartesImg from '../assets/images/excellence_cartes.webp';
import { FormationSlideDeck, SLIDE_DECKS } from './TechniqueMiniere/FormationSlideDeck';
import type { FormationModuleCard, ExtendedModuleType } from './TechniqueMiniere/types';
import { 
  getLearnerProgress,
  LearnerProgressState 
} from './TechniqueMiniere/FormationsGamification';
import { LivingModulePreview } from './TechniqueMiniere/LivingModulePreview';
import { PrestigeCertificateModal } from './TechniqueMiniere/PrestigeCertificateModal';
import { playUiClick } from '../utils/audioFeedback';
import { 
  Crown, Clock, ArrowRight, BookOpen, CheckCircle2, 
  Award
} from 'lucide-react';

export type { FormationModuleCard };

const MODULES_DATA: FormationModuleCard[] = [
  {
    id: '12m2',
    category: 'schema',
    categoryLabel: 'SCHÉMA DE FORAGE',
    badgeBg: 'bg-blue-600',
    badgeText: 'text-white',
    title: 'Galerie 12m² SMI — Imiter',
    subtitle: 'Gabarit de référence 3,8m × 3,5m',
    duration: '25 min',
    level: 'Intermédiaire',
    slidesCount: 24,
    hasQuiz: true,
    holes: '38 trous (35 chargés + 3 vides)',
    schemaType: '12m2',
    objectives: [
      'Bouchon compact SMI à 3 vides & 6 chargés à 0 ms (D0, 2 TOVEX 200g)',
      'Expansion concentrique en 4 groupes G1 à G4 (25 à 100 ms)',
      'Découpe douce de voûte (D6 en dernier) & bourrage géomécanique de 76 cm (Lb = 20 × D)'
    ]
  },
  {
    id: '12m2_intl',
    category: 'schema',
    categoryLabel: 'STANDARD INTERNATIONAL',
    badgeBg: 'bg-amber-600',
    badgeText: 'text-white',
    title: 'Galerie 12m² International',
    subtitle: 'Standard Langefors-Kihlström 1963',
    duration: '25 min',
    level: 'Expert',
    slidesCount: 18,
    hasQuiz: true,
    holes: '38 trous (32 chargés + 6 vides)',
    schemaType: '12m2_intl',
    objectives: [
      'Bouchon suédois à 6 trous vides centraux alignés (De = 65,8 mm)',
      'Calcul des burdens en roche très dure (> 180 MPa)',
      'Prévention des tirs bloqués, culots et overbreak'
    ]
  },
  {
    id: '9m2',
    category: 'schema',
    categoryLabel: 'TRAÇAGE ÉTROIT',
    badgeBg: 'bg-emerald-700',
    badgeText: 'text-white',
    title: 'Traçage 9m² SMI',
    subtitle: 'Profil compact 3,0m × 3,0m',
    duration: '20 min',
    level: 'Débutant',
    slidesCount: 18,
    hasQuiz: true,
    holes: '28 trous (27 chargés + 1 vide)',
    schemaType: '9m2',
    objectives: [
      'Optimisation sans Groupe 4 (G4 supprimé = -35 min forage)',
      'Bouchon cylindrique compact (1 vide central + 4 chargés)',
      'Maintien d\'un arrachement net de 1,70 m sans aucun culot'
    ]
  },
  {
    id: '9m2_intl',
    category: 'schema',
    categoryLabel: 'TRAÇAGE ÉTROIT INTERNATIONAL',
    badgeBg: 'bg-emerald-800',
    badgeText: 'text-white',
    title: 'Traçage 9m² International',
    subtitle: 'Standard Langefors compact 3,0m × 3,0m',
    duration: '20 min',
    level: 'Intermédiaire',
    slidesCount: 18,
    hasQuiz: true,
    holes: '30 trous (27 chargés + 3 vides)',
    schemaType: '9m2_intl',
    objectives: [
      'Bouchon cylindrique Langefors à 3 trous vides alignés',
      'Optimisation de l\'expansion sans Groupe 4 (G4 supprimé)',
      'Déconfinement fiabilisé en roche très dure (> 150 MPa)'
    ]
  },
  {
    id: 'explosifs',
    category: 'explosifs',
    categoryLabel: 'CHIMIE DES EXPLOSIFS',
    badgeBg: 'bg-orange-600',
    badgeText: 'text-white',
    title: 'Chimie des Explosifs & Bourrage',
    subtitle: 'Synergie ANFO / TOVEX & Confinement',
    duration: '20 min',
    level: 'Intermédiaire',
    slidesCount: 14,
    hasQuiz: true,
    objectives: [
      'Propriétés physico-chimiques ANFO vs TOVEX (VOD & Densité)',
      'Montage d\'une cartouche amorce de fond de trou',
      'Application de la formule du bourrage Lb = 20 × D (76cm)'
    ]
  },
  {
    id: 'securite',
    category: 'securite',
    categoryLabel: 'SÉCURITÉ & PRÉVENTION',
    badgeBg: 'bg-rose-600',
    badgeText: 'text-white',
    title: 'Sécurité Absolue, Purge & Tirs Ratés',
    subtitle: 'Protocole pré-forage & Gestion des Culots',
    duration: '30 min',
    level: 'Expert',
    slidesCount: 14,
    hasQuiz: true,
    objectives: [
      'Triptyque Aérage (3 m³/s), Arrosage et Purge méthodique',
      'Sonorisation de la roche à la barre en aluminium (2,5m/3.5m)',
      'Règle stricte des culots de trous (Misfires) : 20 cm d\'écart'
    ]
  },
  {
    id: 'diagnostic',
    category: 'diagnostic',
    categoryLabel: 'DIAGNOSTIC & PERFORMANCE',
    badgeBg: 'bg-indigo-600',
    badgeText: 'text-white',
    title: 'Diagnostic de Volée & Performance',
    subtitle: 'Analyse du Tas, Fragmentation & Overbreak',
    duration: '20 min',
    level: 'Intermédiaire',
    slidesCount: 14,
    hasQuiz: true,
    objectives: [
      'Lecture visuelle de la forme du tas de minerai (Muckpile)',
      'Évaluation de la granulométrie D50 pour le marinage LHD',
      'Analyse des hors-profils (sur-profil overbreak & piquets)'
    ]
  }
];

export const Formations: React.FC = () => {
  const [activeModule, setActiveModule] = useState<ExtendedModuleType | null>(null);
  const [certModalModule, setCertModalModule] = useState<ExtendedModuleType | null>(null);

  // Learner Progress synchronization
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

  if (activeModule) {
    return <FormationSlideDeck gabarit={activeModule} onClose={() => setActiveModule(null)} />;
  }

  return (
    <div className="min-h-screen bg-white text-slate-900 p-4 sm:p-6 md:p-10 space-y-8 flex flex-col justify-between font-sans">
      <div className="max-w-7xl mx-auto w-full space-y-8">
        
        {/* Header Banner - Fond blanc pur, texture marbre en liseré de bordure discret */}
        <div 
          id="formations-header-banner" 
          className="p-6 sm:p-8 md:p-10 rounded-3xl shadow-xl border-2 border-amber-400/50 relative overflow-hidden flex flex-col items-center justify-center text-center space-y-5 bg-white"
        >
          {/* Liseré marbre haut */}
          <div 
            className="absolute top-0 left-0 right-0 h-16 bg-cover bg-top bg-no-repeat pointer-events-none opacity-40"
            style={{ backgroundImage: `url(${excellenceCartesImg})`, maskImage: 'linear-gradient(to bottom, black, transparent)', WebkitMaskImage: 'linear-gradient(to bottom, black, transparent)' }}
          />
          {/* Liseré marbre bas */}
          <div 
            className="absolute bottom-0 left-0 right-0 h-16 bg-cover bg-bottom bg-no-repeat pointer-events-none opacity-40"
            style={{ backgroundImage: `url(${excellenceCartesImg})`, maskImage: 'linear-gradient(to top, black, transparent)', WebkitMaskImage: 'linear-gradient(to top, black, transparent)' }}
          />

          <div className="relative z-10 max-w-4xl space-y-3">
            <div className="inline-flex items-center gap-2 bg-amber-50 text-amber-800 text-[11px] font-black uppercase tracking-widest px-4 py-2 rounded-xl border border-amber-300 shadow-sm">
              <Crown className="w-4 h-4 text-amber-600" />
              INGÉNIERIE MINIÈRE & GÉOTECHNIQUE D'ABATTAGE
            </div>

            <h1 className="text-3xl sm:text-4xl md:text-5xl font-black uppercase tracking-tight text-slate-900 leading-tight">
              ACADÉMIE DE FORMATION
            </h1>

            <p className="text-slate-600 text-xs sm:text-sm md:text-base font-bold max-w-2xl mx-auto leading-relaxed">
              Formations immersives & qualifiantes — Schémas vectoriels HD, ateliers de forage, chimie des explosifs et attestations d'excellence.
            </p>

            {/* Live Badges Key Indicators */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2 text-[11px] font-black text-slate-700">
              <span className="px-3 py-1 bg-slate-100 rounded-lg border border-slate-200">
                📚 7 Modules Certifiants
              </span>
              <span className="px-3 py-1 bg-slate-100 rounded-lg border border-slate-200">
                📐 +98 Slides Vectorielles & Blueprints
              </span>
              <span className="px-3 py-1 bg-slate-100 rounded-lg border border-slate-200">
                🎯 Ateliers Foration & Bourrage
              </span>
              <span className="px-3 py-1 bg-amber-100 text-amber-900 rounded-lg border border-amber-300">
                🏆 Attestations Homologuées
              </span>
            </div>
          </div>
        </div>

        {/* Modules Bento Grid with Living Previews */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {MODULES_DATA.map((mod) => {
            const isCompleted = progress.completedModules.includes(mod.id);
            const score = progress.moduleScores[mod.id] || 100;

            return (
              <div
                key={mod.id}
                className="bg-white border-2 border-slate-200 hover:border-amber-400/80 rounded-3xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 relative flex flex-col justify-between group min-h-[520px]"
              >
                {/* Top & Bottom Gold Gradient Accents */}
                <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-600" />
                <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-600 via-yellow-400 to-amber-500" />

                <div className="p-6 sm:p-7 space-y-4 flex-1 flex flex-col justify-between">
                  
                  {/* Module Category, Level & Status Badges */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className={`${mod.badgeBg} ${mod.badgeText} text-[9px] font-black px-2.5 py-1 rounded-lg uppercase tracking-wider shadow-sm`}>
                        {mod.categoryLabel}
                      </span>
                      
                      {isCompleted ? (
                        <span className="text-[10px] font-black uppercase bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-lg border border-emerald-300 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" /> CERTIFIÉ ({score}%)
                        </span>
                      ) : (
                        <span className="text-[10px] font-extrabold uppercase bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-md border border-slate-200">
                          NIVEAU : {mod.level}
                        </span>
                      )}
                    </div>

                    <div>
                      <h2 className="text-xl font-black uppercase tracking-tight text-slate-900 group-hover:text-amber-600 transition-colors">
                        {mod.title}
                      </h2>
                      <p className="text-xs font-bold uppercase text-amber-600 tracking-wider mt-0.5">
                        {mod.subtitle}
                      </p>
                    </div>
                  </div>

                  {/* Living Animated Preview Box */}
                  <div 
                    onClick={() => {
                      playUiClick();
                      setActiveModule(mod.id);
                    }}
                    className="bg-white rounded-2xl p-2.5 flex items-center justify-center relative border border-slate-200 h-36 overflow-hidden cursor-pointer hover:border-amber-400 transition-colors shadow-sm"
                  >
                    <LivingModulePreview
                      moduleId={mod.id}
                      category={mod.category}
                      schemaType={mod.schemaType}
                    />
                  </div>

                  {/* Learning Objectives List */}
                  <div className="space-y-1.5">
                    <span className="text-[9px] font-black uppercase text-slate-400 tracking-wider block">
                      OBJECTIFS PÉDAGOGIQUES CLÉS :
                    </span>
                    <div className="space-y-1.5 text-xs text-slate-700 font-medium">
                      {mod.objectives.map((obj, oIdx) => (
                        <div key={oIdx} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 flex-shrink-0" />
                          <span className="leading-snug">{obj}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Module Metadata Metrics Bar */}
                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100 text-xs font-bold text-slate-700">
                    <div className="flex items-center gap-1.5 bg-slate-50 p-2 rounded-xl">
                      <Clock className="w-3.5 h-3.5 text-amber-500" />
                      <span>{mod.duration}</span>
                    </div>
                    <div className="flex items-center gap-1.5 bg-slate-50 p-2 rounded-xl">
                      <BookOpen className="w-3.5 h-3.5 text-amber-500" />
                      <span>{SLIDE_DECKS[mod.id]?.length ?? mod.slidesCount} Slides + Quiz</span>
                    </div>
                  </div>

                  {/* CTA Buttons Action Bar */}
                  <div className="pt-2 space-y-2">
                    <button
                      onClick={() => {
                        playUiClick();
                        setActiveModule(mod.id);
                      }}
                      className="w-full py-3 px-4 bg-slate-900 group-hover:bg-amber-500 text-white group-hover:text-slate-950 rounded-xl text-center text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all border border-amber-400/30 shadow-md cursor-pointer"
                    >
                      {isCompleted ? 'RÉVISER LA FORMATION' : 'DÉMARRER LA FORMATION'}
                      <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1.5" />
                    </button>

                    {isCompleted && (
                      <button
                        onClick={() => {
                          playUiClick();
                          setCertModalModule(mod.id);
                        }}
                        className="w-full py-2 px-3 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-xl text-center text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all border border-amber-300 cursor-pointer"
                      >
                        <Award className="w-3.5 h-3.5 text-amber-600" />
                        Télécharger Certificat PDF
                      </button>
                    )}
                  </div>

                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Educational Quality Footer */}
        <div className="bg-white border-2 border-slate-200 rounded-3xl p-6 sm:p-8 text-center space-y-3 shadow-sm">
          <div className="inline-flex items-center gap-2 text-amber-700 font-black text-xs uppercase tracking-widest bg-amber-50 px-4 py-1.5 rounded-xl border border-amber-300">
            <Award className="w-4 h-4 text-amber-600" />
            STANDARDS PÉDAGOGIQUES D'INGÉNIERIE MINIÈRE & GÉOTECHNIQUE SOUTERRAINE
          </div>
          <p className="text-xs text-slate-600 font-medium max-w-3xl mx-auto leading-relaxed">
            Chaque module inclut des plans vectoriels cotés, des calculs scientifiques d'ingénierie minière, des évaluations interactives par QCM, des ateliers de forage et des attestations d'excellence téléchargeables.
          </p>
        </div>

      </div>

      {certModalModule && (
        <PrestigeCertificateModal
          isOpen={!!certModalModule}
          onClose={() => setCertModalModule(null)}
          formationTitle={MODULES_DATA.find(m => m.id === certModalModule)?.title || 'Ingénierie Minière'}
          userName="Technicien Minier Qualifié"
          userEmail="mineur.expert@conseil-minier.com"
          scorePercent={progress.moduleScores[certModalModule] || 100}
          validationDate={new Date().toLocaleDateString('fr-FR')}
          certificateId={`CERT-${certModalModule.toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`}
        />
      )}

    </div>
  );
};

export default Formations;
