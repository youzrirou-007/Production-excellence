import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Wrench, 
  ChevronLeft, 
  Compass, 
  Layers, 
  Flame, 
  Activity, 
  HelpCircle,
  Crown,
  Grid,
  LayoutGrid
} from 'lucide-react';

// Subcomponents modular imports
import { HomeCards } from './TechniqueMiniere/HomeCards';
import { SectionHubModal } from './TechniqueMiniere/SectionHubModal';
import { SchemaTab } from './TechniqueMiniere/SchemaTab';
import { Vue3DSchemaTab } from './TechniqueMiniere/Vue3DSchemaTab';
import { DrillingGuideTab } from './TechniqueMiniere/DrillingGuideTab';
import { ExplosifsTab } from './TechniqueMiniere/ExplosifsTab';
import { BourrageTab } from './TechniqueMiniere/BourrageTab';
import { CalculsTab } from './TechniqueMiniere/CalculsTab';
import { IngenierieTab } from './TechniqueMiniere/IngenierieTab';
import { GabaritType, TabType } from './TechniqueMiniere/types';
import { PhotoBannerBg } from '../components/PhotoBanner';

export const TechniqueMiniere: React.FC = () => {
  // Navigation State: 'home' (4 sections), 'hub' (carte des 7 sous-modules de la section), 'detail' (vue onglets)
  const [viewMode, setViewMode] = useState<'home' | 'hub' | 'detail'>('home');
  const [activeTab, setActiveTab] = useState<TabType>('schema');
  const [gabarit, setGabarit] = useState<GabaritType>('12m2');
  // Plan de tir : un seul onglet, deux vues (schéma 2D ou vue 3D) choisies par deux boutons.
  const [schemaView, setSchemaView] = useState<'2d' | '3d'>('2d');

  // Quand on clique sur une grande carte de galerie -> ouverture directe du Hub de sélection de module
  const handleSelectGabarit = (selected: GabaritType) => {
    setGabarit(selected);
    setViewMode('hub');
  };

  // Quand on clique sur une sous-carte du Hub -> redirection immédiate vers l'onglet choisi
  const handleSelectTabFromHub = (tab: TabType) => {
    if (tab === 'vue3d') {
      // La carte « VUE 3D Schéma » ouvre l'onglet Plan de tir directement en vue 3D.
      setSchemaView('3d');
      setActiveTab('schema');
    } else {
      if (tab === 'schema') setSchemaView('2d');
      setActiveTab(tab);
    }
    setViewMode('detail');
  };

  const handleBackToHome = () => {
    setViewMode('home');
  };

  const handleBackToHub = () => {
    setViewMode('hub');
  };

  return (
    <div className="bg-white min-h-screen">
      <AnimatePresence mode="wait">
        
        {/* VUE 1 : GRILLES DES 4 GRANDES SECTIONS DE GALERIES */}
        {viewMode === 'home' && (
          <motion.div
            key="home-cards-view"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="w-full"
          >
            <HomeCards onSelect={handleSelectGabarit} />
          </motion.div>
        )}

        {/* VUE 2 : HUB DE SOUS-CARTES POUR LA SECTION CHOISIE (Plan de tir, 3D, Guide Forage, Explosifs, Bourrage, Prévisions, Académie) */}
        {viewMode === 'hub' && (
          <motion.div
            key="hub-modal-view"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            className="w-full"
          >
            <SectionHubModal
              gabarit={gabarit}
              onSelectTab={handleSelectTabFromHub}
              onBack={handleBackToHome}
            />
          </motion.div>
        )}

        {/* VUE 3 : DOSSIER COMPLET AVEC TOUS LES ONGLETS ACTIFS ACCESSIBLES */}
        {viewMode === 'detail' && (
          <motion.div
            key="detail-tabs-view"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            className="w-full max-w-7xl mx-auto px-4 md:px-8 py-6 space-y-6"
          >
            {/* NAVIGATION / HEADER BANNER WITH BANNER EXCELLENCE IMAGE */}
            <div className="photo-banner p-6 md:pt-11 md:pb-6 md:pl-14 md:pr-10 rounded-3xl border border-amber-500/30 shadow-xl relative overflow-hidden flex flex-col md:items-start justify-between gap-4">
              {/* Photo de la bannière (technique minière : taillant à boutons) + voile sombre */}
              <PhotoBannerBg name="technique" pos="75% 50%" />
              <div className="relative z-10 flex items-center gap-3.5 mx-auto md:mx-0 text-center md:text-left md:items-start">
                <button
                  onClick={handleBackToHub}
                  className="p-2.5 bg-slate-900/80 hover:bg-slate-900 rounded-xl border border-amber-400/40 transition-colors text-amber-300 flex items-center justify-center cursor-pointer group shadow-md"
                  title="Retour au menu des modules de la section"
                >
                  <ChevronLeft className="w-5 h-5 transition-transform group-hover:-translate-x-1" />
                </button>
                <div className="text-center md:text-left">
                  <span className="text-[10px] font-black uppercase text-amber-200 tracking-widest block">
                    Galerie active : {gabarit === '9m2' ? '9 m² — Traçage SMI' : gabarit === '9m2_intl' ? '9 m² — Traçage International' : gabarit === '12m2_intl' ? '12 m² — Standard International' : '12 m² — Gabarit SMI'}
                  </span>
                  <div className="hidden md:block subtle-glow-line w-[230px] opacity-80 mt-3 mb-3" />
                  <h1 className="text-lg md:text-[30px] md:leading-[1.05] font-black uppercase tracking-wider text-white flex items-center justify-center md:justify-start gap-2 drop-shadow-sm">
                    <Wrench className="w-5 h-5 text-amber-400 shrink-0 md:hidden" />
                    <span className="gold-title">DOSSIER DE TIR &<br className="hidden md:block" /> INGÉNIERIE DE VOLÉE</span>
                  </h1>
                  <div className="hidden md:block subtle-glow-line w-[230px] opacity-80 mt-3" />
                </div>
              </div>

              {/* Accès Badge + Bouton Hub */}
              <div className="relative z-10 mx-auto md:mx-0 flex items-center gap-2 md:mt-auto">
                <button
                  onClick={handleBackToHub}
                  className="inline-flex items-center gap-1.5 bg-slate-900/90 hover:bg-slate-950 text-amber-300 hover:text-white text-[10px] font-black uppercase tracking-wider px-3 py-2 rounded-xl border border-amber-400/40 shadow-lg cursor-pointer transition-all"
                  title="Voir la grille des modules"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-amber-400" />
                  Menu Modules
                </button>
                
                <span className="inline-flex items-center gap-1.5 bg-slate-900/80 backdrop-blur-md text-[#ffd700] text-[9px] font-black uppercase tracking-wider px-3.5 py-2 rounded-xl border border-[#ffd700]/40 shadow-lg">
                  <Crown className="w-3.5 h-3.5" />
                  HYDROMINES - SMI
                </span>
              </div>
            </div>

            {/* TAB SELECTOR BAR */}
            <div className="flex flex-wrap border-b border-slate-200 text-xs font-black uppercase tracking-widest gap-2 md:gap-4 lg:gap-6">
              
              {/* TAB 1 */}
              <button
                onClick={() => setActiveTab('schema')}
                className={`pb-4 border-b-2 transition-all ${
                  activeTab === 'schema'
                    ? 'border-amber-500 text-slate-950 font-black'
                    : 'border-transparent text-slate-400 hover:text-slate-900'
                }`}
              >
                🎯 Plan de tir interactif (2D / 3D)
              </button>

              {/* TAB 1.5 - DRILLING GUIDE */}
              <button
                onClick={() => setActiveTab('drilling')}
                className={`pb-4 border-b-2 transition-all ${
                  activeTab === 'drilling'
                    ? 'border-amber-500 text-slate-950 font-black'
                    : 'border-transparent text-slate-400 hover:text-slate-900'
                }`}
              >
                📐 Guide de forage 3D
              </button>

              {/* TAB 2 */}
              <button
                onClick={() => setActiveTab('explosifs')}
                className={`pb-4 border-b-2 transition-all ${
                  activeTab === 'explosifs'
                    ? 'border-amber-500 text-slate-950 font-black'
                    : 'border-transparent text-slate-400 hover:text-slate-900'
                }`}
              >
                🧨 Inventaire Explosifs
              </button>

              {/* TAB 3 */}
              <button
                onClick={() => setActiveTab('bourrage')}
                className={`pb-4 border-b-2 transition-all ${
                  activeTab === 'bourrage'
                    ? 'border-amber-500 text-slate-950 font-black'
                    : 'border-transparent text-slate-400 hover:text-slate-900'
                }`}
              >
                🔒 Étanchéité & Bourrage
              </button>

              {/* TAB 4 */}
              <button
                onClick={() => setActiveTab('calculs')}
                className={`pb-4 border-b-2 transition-all ${
                  activeTab === 'calculs'
                    ? 'border-amber-500 text-slate-950 font-black'
                    : 'border-transparent text-slate-400 hover:text-slate-900'
                }`}
              >
                📊 Prévisions & Simulation
              </button>

              {/* TAB 5 */}
              <button
                onClick={() => setActiveTab('ingenierie')}
                className={`pb-4 border-b-2 transition-all ${
                  activeTab === 'ingenierie'
                    ? 'border-amber-500 text-slate-950 font-black'
                    : 'border-transparent text-slate-400 hover:text-slate-900'
                }`}
              >
                🎓 Académie SMI
              </button>
            </div>

            {/* TAB CONTENT PANELS */}
            <div className="pt-2">
              <AnimatePresence mode="wait">
                
                {activeTab === 'schema' && (
                  <motion.div
                    key="tab-schema"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="flex flex-wrap items-center justify-center gap-3 mb-5" role="group" aria-label="Choix de la vue du plan de tir">
                      <button
                        type="button"
                        onClick={() => setSchemaView('2d')}
                        aria-pressed={schemaView === '2d'}
                        className={`shine-btn px-6 py-3 rounded-xl text-xs font-black uppercase tracking-widest border-2 transition-all cursor-pointer ${
                          schemaView === '2d'
                            ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 border-[#b8860b] shadow-md'
                            : 'bg-white text-slate-700 border-amber-300 hover:border-[#b8860b] hover:text-slate-950'
                        }`}
                      >
                        🎯 Schéma 2D
                      </button>
                      <button
                        type="button"
                        onClick={() => setSchemaView('3d')}
                        aria-pressed={schemaView === '3d'}
                        style={{ ['--shine-delay' as any]: '1.6s' }}
                        className={`shine-btn px-6 py-3 rounded-xl text-xs font-black uppercase tracking-widest border-2 transition-all cursor-pointer ${
                          schemaView === '3d'
                            ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 border-[#b8860b] shadow-md'
                            : 'bg-white text-slate-700 border-amber-300 hover:border-[#b8860b] hover:text-slate-950'
                        }`}
                      >
                        🏔️ Vue 3D
                      </button>
                    </div>
                    {schemaView === '2d' ? <SchemaTab gabarit={gabarit} /> : <Vue3DSchemaTab gabarit={gabarit} />}
                  </motion.div>
                )}

                {activeTab === 'drilling' && (
                  <motion.div
                    key="tab-drilling"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <DrillingGuideTab gabarit={gabarit} />
                  </motion.div>
                )}

                {activeTab === 'explosifs' && (
                  <motion.div
                    key="tab-explosifs"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <ExplosifsTab gabarit={gabarit} />
                  </motion.div>
                )}

                {activeTab === 'bourrage' && (
                  <motion.div
                    key="tab-bourrage"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <BourrageTab gabarit={gabarit} />
                  </motion.div>
                )}

                {activeTab === 'calculs' && (
                  <motion.div
                    key="tab-calculs"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <CalculsTab gabarit={gabarit} />
                  </motion.div>
                )}

                {activeTab === 'ingenierie' && (
                  <motion.div
                    key="tab-ingenierie"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <IngenierieTab gabarit={gabarit} />
                  </motion.div>
                )}

              </AnimatePresence>
            </div>

          </motion.div>
        )}

      </AnimatePresence>
    </div>
  );
};

export default TechniqueMiniere;
