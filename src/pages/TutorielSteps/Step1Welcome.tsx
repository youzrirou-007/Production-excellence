import React, { useState } from 'react';
import { motion } from 'motion/react';
import { 
  Activity, 
  HardHat, 
  ArrowRight, 
  Wrench, 
  Flame, 
  Sparkles, 
  Users, 
  Trophy, 
  AlertTriangle
} from 'lucide-react';

export const Step1Welcome: React.FC = () => {
  const [activeCycleIndex, setActiveCycleIndex] = useState<number | null>(null);

  const cycleSteps = [
    {
      id: 1,
      title: 'Forage',
      subtitle: 'Précision géométrique',
      icon: Wrench,
      desc: 'Forage des trous du schéma de tir. Respect rigoureux du parallélisme pour éviter la déviation.',
            safety: 'Vérification du toit et purge des blocs instables'
    },
    {
      id: 2,
      title: 'Chargement',
      subtitle: 'Dosage de l\'énergie',
      icon: Flame,
      desc: 'Introduction des cartouches de Tovex (dynamite de fond) et injection pneumatique du nitrate ANFO en colonne.',
            safety: 'Interdiction de fumer, balisage strict de la zone'
    },
    {
      id: 3,
      title: 'Tir',
      subtitle: 'Séquence décalée',
      icon: Sparkles,
      desc: 'Détonation par micro-retards (en millisecondes). La séquence débute au centre pour créer le vide d\'expansion.',
            safety: 'Évacuation de la zone avant le tir'
    },
    {
      id: 4,
      title: 'Marinage',
      subtitle: 'Déblayage rapide',
      icon: Users,
      desc: 'Chargement et évacuation des blocs de roche abattus par le chargeur (LHD) vers le puits d\'extraction.',
            safety: 'Arrosage du tas pour rabattre les poussières et les gaz'
    },
    {
      id: 5,
      title: 'Extraction',
      subtitle: 'Évacuation vers la surface',
      icon: Trophy,
      desc: 'Remontée des wagons de stérile par le skip jusqu\'à la surface, via la bure d\'extraction.',
            safety: 'Inspections régulières des câbles et guides de cage'
    }
  ];

  return (
    <div className="space-y-8" id="step1-workspace">
      <div>
        <p className="text-sm text-slate-600 leading-relaxed font-medium">
          Pour saisir correctement le registre, il faut comprendre le travail que vos équipes font au front de taille. 
          Cette leçon présente le cycle de production d'une galerie : chaque donnée que vous saisissez correspond à l'une de ses cinq étapes.
        </p>
      </div>

      {/* Mining Cycle */}
      <div className="space-y-4 pt-2">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
          <Activity className="w-4 h-4 text-[#b8860b]" />
          <h4 className="text-xs font-black text-slate-800">
            Le cycle de production d'une galerie
          </h4>
        </div>

        <p className="text-[11px] text-slate-500 font-semibold ">
          Cliquez sur chaque étape du cycle pour en savoir plus :
        </p>

        {/* Chevron style horizontal timeline */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {cycleSteps.map((step, idx) => {
            const Icon = step.icon;
            const isActive = activeCycleIndex === idx;

            return (
              <div
                key={step.id}
                onClick={() => setActiveCycleIndex(isActive ? null : idx)}
                className={`p-4 border rounded-2xl cursor-pointer transition-all duration-300 text-center relative overflow-hidden flex flex-col justify-between ${
                  isActive 
                    ? 'bg-amber-50/50 border-[#b8860b] ring-1 ring-[#b8860b]/20 shadow-xs' 
                    : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/20'
                }`}
              >
                <div className="space-y-2">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center mx-auto transition-colors ${
                    isActive ? 'bg-[#b8860b] text-white' : 'bg-slate-100 text-slate-500'
                  }`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <h5 className="text-xs font-black text-slate-800">
                    {step.id}. {step.title}
                  </h5>
                  <p className="text-[11px] text-slate-400 font-bold ">
                    {step.subtitle}
                  </p>
                </div>

                <div className="mt-3 text-[11.5px] text-[#b8860b] font-bold flex items-center justify-center gap-0.5">
                  <span>Savoir plus</span>
                  <ArrowRight className="w-3 h-3" />
                </div>
              </div>
            );
          })}
        </div>

        {/* Cycle Step Details drawer */}
        {activeCycleIndex !== null && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-slate-50 border border-slate-100 rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4"
          >
            <div className="md:col-span-2 space-y-1">
              <span className="text-[11px] font-black bg-slate-900 text-white px-2 py-0.5 rounded-md">
                Description
              </span>
              <h5 className="text-xs font-black text-[#b8860b] mt-2">
                Étape {cycleSteps[activeCycleIndex].id} : {cycleSteps[activeCycleIndex].title}
              </h5>
              <p className="text-[11.5px] text-slate-600 leading-relaxed font-medium">
                {cycleSteps[activeCycleIndex].desc}
              </p>
            </div>
            <div className="bg-white border border-slate-200/60 p-3.5 rounded-xl space-y-2.5">
              <div>
                <span className="text-[11px] font-black text-rose-400">Consigne de sécurité</span>
                <p className="text-[11.5px] font-bold text-rose-700 leading-tight">
                  <AlertTriangle className="w-3 h-3 inline-block mr-1 align-[-2px]" />{cycleSteps[activeCycleIndex].safety}
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </div>

      {/* Role Summary with custom style */}
      <div className="bg-[#b8860b]/5 border border-[#b8860b]/20 rounded-3xl p-6 flex items-start gap-4">
        <div className="p-3 bg-[#b8860b]/15 rounded-2xl text-[#b8860b] shrink-0 mt-0.5 shadow-2xs">
          <HardHat className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h4 className="text-xs font-black text-slate-900">
            Votre mission de secrétaire de chantier
          </h4>
          <p className="text-[11.5px] text-slate-600 mt-1 leading-relaxed font-medium">
            Vous n'êtes pas au fond de la mine, mais vous êtes <strong className="text-slate-950">le centre névralgique du contrôle technique</strong>. 
            C'est vous qui saisissez les fiches d'avancement, vérifiez la conformité des tirs, comparez le planifié au réel, et signalez immédiatement les volées ratées. 
            Sans votre rigueur de saisie, la Direction pilote à l'aveugle.
          </p>
        </div>
      </div>
    </div>
  );
};
