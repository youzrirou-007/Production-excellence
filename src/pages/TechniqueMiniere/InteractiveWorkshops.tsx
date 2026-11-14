import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Sparkles, 
  RotateCcw, 
  CheckCircle2, 
  AlertTriangle, 
  Flame, 
  Layers, 
  Compass, 
  Play, 
  Pause, 
  Clock, 
  ShieldCheck, 
  Award, 
  Check, 
  ArrowRight,
  Info,
  ChevronRight,
  TrendingDown,
  Gauge
} from 'lucide-react';

// =========================================================================
// 1. ATELIER INTERACTIF 1 : CHARGEMENT EN FOND DE TROU (DRAG & DROP / SÉLECTEUR)
// =========================================================================
export const LoadingHoleSimulator: React.FC = () => {
  const [placedItems, setPlacedItems] = useState<string[]>([]);
  const [bourrageLengthCm, setBourrageLengthCm] = useState<number>(76);
  const [simulationResult, setSimulationResult] = useState<{
    status: 'idle' | 'success' | 'warning' | 'blown_out';
    title: string;
    message: string;
  }>({
    status: 'idle',
    title: 'Trou Prêt au Chargement',
    message: 'Placez les éléments dans l\'ordre opératoire strict pour configurer le tir.'
  });

  const availableItems = [
    { id: 'tovex_deto', label: '1. Cartouche Relais Tovex (100g) + Détonateur', color: 'bg-rose-500 text-white', type: 'primer' },
    { id: 'anfo_bulk', label: '2. Colonne ANFO Vrac (Injecté à 5 bars)', color: 'bg-amber-400 text-slate-950', type: 'anfo' },
    { id: 'stemming', label: '3. Bourre d\'Argile Inerte Hermétique', color: 'bg-emerald-600 text-white', type: 'stemming' },
  ];

  const handleAddItem = (itemId: string) => {
    if (placedItems.includes(itemId)) return;
    const newItems = [...placedItems, itemId];
    setPlacedItems(newItems);
    evaluateConfiguration(newItems, bourrageLengthCm);
  };

  const handleReset = () => {
    setPlacedItems([]);
    setBourrageLengthCm(76);
    setSimulationResult({
      status: 'idle',
      title: 'Trou Prêt au Chargement',
      message: 'Placez les éléments dans l\'ordre opératoire strict pour configurer le tir.'
    });
  };

  const evaluateConfiguration = (items: string[], bourrage: number) => {
    if (items.length < 3) {
      setSimulationResult({
        status: 'idle',
        title: 'Chargement en cours...',
        message: `Éléments insérés : ${items.length}/3. Continuez l'assemblage.`
      });
      return;
    }

    // Check sequence
    const isOrderCorrect = items[0] === 'tovex_deto' && items[1] === 'anfo_bulk' && items[2] === 'stemming';

    if (!isOrderCorrect) {
      setSimulationResult({
        status: 'warning',
        title: '🚨 DANGER : Ordre Inversé ou Amorçage au Collet !',
        message: 'L\'amorce de Tovex doit TOUJOURS être tassée en FOND DE TROU. Placer le détonateur au collet entraîne une onde oblique destructive et des culots majeurs.'
      });
      return;
    }

    if (bourrage < 76) {
      setSimulationResult({
        status: 'blown_out',
        title: '💨 COUP SOUFFLÉ (Effet Canon) !',
        message: `Bourrage insuffisant (${bourrage} cm < 76 cm • Lb = 20 × D). Les gaz à 10 000 bars s'éjectent par le col sans fracturer le massif rocheux ! Perte d'avancement estimée : > 40%.`
      });
      return;
    }

    setSimulationResult({
      status: 'success',
      title: '✅ CONFORMITÉ TOTALE SMI & CONFINEMENT OPTIMAL',
      message: `Amorçage de fond parfait (VOD > 4800 m/s) + Colonne ANFO compactée + Bourrage étanche de ${bourrage} cm (Lb ≥ 20 × D). Rendement d'avancement projeté : 98% !`
    });
  };

  return (
    <div className="bg-white border-2 border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <span className="text-[10px] font-black uppercase tracking-widest text-amber-600 bg-amber-50 px-2.5 py-1 rounded-md border border-amber-200">
            Atelier Interactif N°1 • Hands-on
          </span>
          <h3 className="text-xl font-black text-slate-900 mt-1">
            Simulateur de Chargement & Confinement du Trou
          </h3>
          <p className="text-xs text-slate-500 font-medium">
            Testez l'impact direct de la position de l'amorce et de la longueur de bourrage sur l'onde de choc.
          </p>
        </div>
        <button
          onClick={handleReset}
          className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Réinitialiser
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Actions de chargement */}
        <div className="lg:col-span-5 space-y-4">
          <div className="space-y-2">
            <span className="text-xs font-black uppercase text-slate-700 block">
              1. Sélectionnez l'ordre d'insertion :
            </span>
            <div className="space-y-2">
              {availableItems.map((item) => {
                const isUsed = placedItems.includes(item.id);
                return (
                  <button
                    key={item.id}
                    onClick={() => handleAddItem(item.id)}
                    disabled={isUsed}
                    className={`w-full p-3 text-left rounded-xl text-xs font-bold border transition-all flex items-center justify-between cursor-pointer ${
                      isUsed 
                        ? 'bg-slate-50 border-slate-200 text-slate-400 opacity-60 cursor-not-allowed'
                        : 'bg-white border-slate-300 hover:border-amber-400 hover:shadow-sm text-slate-800'
                    }`}
                  >
                    <span>{item.label}</span>
                    {isUsed ? (
                      <span className="text-[10px] bg-slate-200 text-slate-600 px-2 py-0.5 rounded font-black">
                        Inséré #{placedItems.indexOf(item.id) + 1}
                      </span>
                    ) : (
                      <span className="text-[10px] text-amber-600 font-black">+ Insérer</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Réglage du Bourrage */}
          <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-xs font-black uppercase text-slate-700">
                2. Longueur de Bourrage au Collet :
              </span>
              <span className={`text-sm font-black px-2.5 py-0.5 rounded ${
                bourrageLengthCm >= 76 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
              }`}>
                {bourrageLengthCm} cm
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={2}
              value={bourrageLengthCm}
              onChange={(e) => {
                const val = Number(e.target.value);
                setBourrageLengthCm(val);
                evaluateConfiguration(placedItems, val);
              }}
              className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-amber-500"
            />
            <div className="flex justify-between text-[9px] font-bold text-slate-400 uppercase">
              <span>0 cm</span>
              <span className="text-rose-600 font-bold">🚨 Risque &lt; 76 cm</span>
              <span className="text-emerald-700 font-extrabold">✅ Standard SMI : 76 cm</span>
              <span>100 cm</span>
            </div>
          </div>
        </div>

        {/* Vue en coupe dynamique du trou */}
        <div className="lg:col-span-7 bg-slate-50 border-2 border-slate-200 rounded-2xl p-6 space-y-5">
          <span className="text-xs font-black uppercase tracking-wider text-slate-600 block">
            Coupe Longitudinale du Trou de Forage (Ø 38 mm • L = 2,30 m)
          </span>

          {/* Tube de trou stylisé */}
          <div className="relative w-full h-16 bg-white border-2 border-slate-300 rounded-xl overflow-hidden shadow-inner flex items-center">
            {/* Indicateurs de zone */}
            <div className="absolute left-2 text-[9px] font-black uppercase text-slate-400 z-20">
              Fond de trou
            </div>
            <div className="absolute right-2 text-[9px] font-black uppercase text-slate-400 z-20">
              Collet (Front)
            </div>

            {/* Tranches d'explosifs chargées */}
            <div className="w-full h-full flex">
              {placedItems.map((itemId, idx) => {
                if (itemId === 'tovex_deto') {
                  return (
                    <motion.div
                      key={idx}
                      initial={{ width: 0 }}
                      animate={{ width: '15%' }}
                      className="h-full bg-rose-500 border-r-2 border-white flex items-center justify-center text-white text-[10px] font-black text-center px-1"
                    >
                      💥 Tovex Fond
                    </motion.div>
                  );
                }
                if (itemId === 'anfo_bulk') {
                  const stemmingPct = (bourrageLengthCm / 230) * 100;
                  const anfoPct = Math.max(15, 85 - stemmingPct);
                  return (
                    <motion.div
                      key={idx}
                      initial={{ width: 0 }}
                      animate={{ width: `${anfoPct}%` }}
                      className="h-full bg-amber-400 border-r-2 border-white flex items-center justify-center text-slate-950 text-[10px] font-black text-center px-1"
                    >
                      ⚡ ANFO Vrac (~950 kg/m³)
                    </motion.div>
                  );
                }
                if (itemId === 'stemming') {
                  const stemmingPct = Math.min(60, (bourrageLengthCm / 230) * 100);
                  return (
                    <motion.div
                      key={idx}
                      initial={{ width: 0 }}
                      animate={{ width: `${stemmingPct}%` }}
                      className={`h-full flex items-center justify-center text-white text-[10px] font-black text-center px-1 ${
                        bourrageLengthCm >= 76 ? 'bg-emerald-600' : 'bg-rose-500'
                      }`}
                    >
                      🧱 Bourre ({bourrageLengthCm} cm)
                    </motion.div>
                  );
                }
                return null;
              })}
            </div>
          </div>

          {/* Résultat thermodynamique */}
          <div className={`p-4 rounded-xl border-2 transition-all ${
            simulationResult.status === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
              : simulationResult.status === 'warning'
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : simulationResult.status === 'blown_out'
              ? 'bg-rose-50 border-rose-300 text-rose-950'
              : 'bg-white border-slate-200 text-slate-700'
          }`}>
            <div className="flex items-center gap-2 font-black text-sm">
              {simulationResult.status === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
              {simulationResult.status === 'warning' && <AlertTriangle className="w-5 h-5 text-amber-600" />}
              {simulationResult.status === 'blown_out' && <Flame className="w-5 h-5 text-rose-600" />}
              {simulationResult.status === 'idle' && <Info className="w-5 h-5 text-slate-500" />}
              <span>{simulationResult.title}</span>
            </div>
            <p className="text-xs font-medium mt-1 leading-relaxed">
              {simulationResult.message}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 2. ATELIER INTERACTIF 2 : CURSEUR D'ANGLE DE FORAGE & DÉVIATION MANUELLE T23
// =========================================================================
export const DrillingAngleSimulator: React.FC = () => {
  const [angleDeg, setAngleDeg] = useState<number>(0.5);
  const holeLengthM = 2.3; // Longueur standard SMI

  // Calcul du décalage en fond de trou : d = L * tan(angle)
  const deviationCm = parseFloat((holeLengthM * Math.tan((angleDeg * Math.PI) / 180) * 100).toFixed(1));
  const isOptimal = angleDeg <= 2.0;

  return (
    <div className="bg-white border-2 border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <span className="text-[10px] font-black uppercase tracking-widest text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md border border-blue-200">
            Atelier Interactif N°2 • Géomécanique
          </span>
          <h3 className="text-xl font-black text-slate-900 mt-1">
            Banc d'Essai du Parallélisme & Déviation Manuelle (Montabert T23)
          </h3>
          <p className="text-xs text-slate-500 font-medium">
            Manipulez l'angle d'attaque pour observer la divergence au fond du trou et l'apparition de culots.
          </p>
        </div>
        <div className={`px-4 py-2 rounded-xl text-xs font-black uppercase border ${
          isOptimal ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
        }`}>
          {isOptimal ? '✅ Parallélisme Conforme' : '🚨 Divergence Critique'}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Curseur et paramètres */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-4">
            <div className="flex justify-between items-center">
              <span className="text-xs font-black uppercase text-slate-700">
                Angle de Déviation de Forage (θ) :
              </span>
              <span className={`text-base font-black px-2.5 py-0.5 rounded ${
                isOptimal ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
              }`}>
                {angleDeg.toFixed(1)}°
              </span>
            </div>

            <input
              type="range"
              min={0}
              max={5}
              step={0.1}
              value={angleDeg}
              onChange={(e) => setAngleDeg(Number(e.target.value))}
              className="w-full h-2.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
            />

            <div className="flex justify-between text-[9px] font-bold text-slate-400 uppercase">
              <span>0,0° (Laser Parfait)</span>
              <span className="text-emerald-700 font-black">≤ 2,0° (Tolérance SMI)</span>
              <span className="text-rose-600 font-black">5,0° (Échec Total)</span>
            </div>
          </div>

          {/* Métriques télémétriques */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Dérive Fond de Trou</span>
              <p className={`text-2xl font-black mt-1 ${isOptimal ? 'text-slate-900' : 'text-rose-600'}`}>
                {deviationCm} <span className="text-xs font-bold text-slate-500">cm</span>
              </p>
              <span className="text-[9px] text-slate-500 font-medium">Pour tige de 2,30 m</span>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Rendement Prévu</span>
              <p className={`text-2xl font-black mt-1 ${isOptimal ? 'text-emerald-600' : 'text-rose-600'}`}>
                {isOptimal ? '98%' : `${Math.max(40, Math.round(98 - (deviationCm * 4)))}%`}
              </p>
              <span className="text-[9px] text-slate-500 font-medium">Avancement net</span>
            </div>
          </div>
        </div>

        {/* Schéma graphique blanc interactif */}
        <div className="lg:col-span-7 bg-slate-50 border-2 border-slate-200 rounded-2xl p-6 relative overflow-hidden flex flex-col items-center justify-center min-h-[260px]">
          <svg viewBox="0 0 500 200" className="w-full h-44">
            {/* Ligne de référence parallèle (Axe neutre) */}
            <line x1="40" y1="100" x2="440" y2="100" stroke="#94a3b8" strokeWidth="2" strokeDasharray="4 4" />
            <text x="40" y="85" fill="#64748b" fontSize="10" fontWeight="bold">Collet (0,0 m)</text>
            <text x="390" y="85" fill="#64748b" fontSize="10" fontWeight="bold">Fond (2,3 m)</text>

            {/* Trou Réel Foré avec Déviation */}
            <motion.line
              x1="40"
              y1="100"
              x2="440"
              y2={100 + (deviationCm * 4.5)}
              stroke={isOptimal ? '#059669' : '#dc2626'}
              strokeWidth="5"
              strokeLinecap="round"
            />

            {/* Arc angulaire */}
            <path
              d={`M 100,100 A 60,60 0 0,1 100,${100 + (angleDeg * 4)}`}
              fill="none"
              stroke="#d97706"
              strokeWidth="2"
            />
            <text x="110" y="115" fill="#d97706" fontSize="11" fontWeight="bold">θ = {angleDeg}°</text>

            {/* Flèche d'erreur en fond de trou */}
            <line
              x1="440"
              y1="100"
              x2="440"
              y2={100 + (deviationCm * 4.5)}
              stroke="#dc2626"
              strokeWidth="2"
              markerEnd="url(#arrow)"
            />
            <text
              x="445"
              y={105 + (deviationCm * 2.2)}
              fill="#dc2626"
              fontSize="11"
              fontWeight="900"
            >
              +{deviationCm} cm
            </text>
          </svg>

          <p className="text-[11px] font-semibold text-slate-600 text-center max-w-md mt-2">
            {isOptimal 
              ? '🎯 Alignement maîtrisé : Le fardeau reste dans les tolérances élastiques de la roche. Le bouchon va s\'ouvrir sans blocage.'
              : '⚠️ Alerte Culot : La distance de moindre résistance (W) a augmenté de plus de 8 cm. L\'explosif sera incapable de cisailler la roche de fond.'}
          </p>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 3. ATELIER INTERACTIF 3 : BANQUE DE DÉFIS & MISSIONS DIAGNOSTIC DE TERRAIN
// =========================================================================
export const FieldDiagnosticMission: React.FC = () => {
  const [activeCaseIdx, setActiveCaseIdx] = useState<number>(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [showResult, setShowResult] = useState<boolean>(false);
  const [score, setScore] = useState<number>(0);

  const cases = [
    {
      title: 'Mission 1 : Culot Massif de 80 cm au Centre',
      context: 'Après la volée de 12 m², la galerie n\'a avancé que de 1,40 m au lieu de 2,20 m. Tout le contour est foudroyé mais le centre forme une pointe rocheuse solide.',
      imageBadge: '🚨 Culot Central',
      options: [
        'La quantité de Tovex était insuffisante dans les parements',
        'Les trous du bouchon brûlé ont divergé au forage (> 3°), augmentant le fardeau de fond au-delà de la capacité d\'expansion',
        'L\'aérage secondaire était trop faible au moment du tir',
        'Le boutefeu a utilisé trop d\'argile de bourrage'
      ],
      correct: 1,
      explanation: 'Le non-parallélisme au bouchon brûlé est la cause de 90% des culots centraux. Si les trous s\'écartent de plus de 8 cm au fond, la roche reste soudée et bloque tout l\'avancement.'
    },
    {
      title: 'Mission 2 : Raté d\'Allumage Total sur les Trous de Sole (Radier)',
      context: 'Lors du marinage à la pelle LHD, le machiniste bute sur une bosse de roche dure au sol. Les 4 trous de sole sont intacts avec l\'amorce non explosée.',
      imageBadge: '💧 Présence d\'Eau',
      options: [
        'Le calibre des détonateurs était trop faible',
        'L\'ANFO a été chargé dans un trou de radier plein d\'eau de foration sans soufflage, ce qui a dissous le nitrate d\'ammonium',
        'La pression d\'eau de foration était trop basse',
        'Les cartouches de Tovex ont gelé'
      ],
      correct: 1,
      explanation: 'L\'ANFO a une résistance à l\'eau nulle (0%). L\'eau résiduelle au fond du radier dissout immédiatement le nitrate d\'ammonium en saumure inerte. Il faut toujours souffler à la canne d\'air ou utiliser de l\'émulsion étanche.'
    },
    {
      title: 'Mission 3 : Arrachement et Sur-profil Majeur de la Voûte',
      context: 'La voûte s\'est effondrée de 50 cm au-dessus du profil théorique, obligeant à poser 15 boulons d\'ancrage supplémentaires.',
      imageBadge: '🪨 Dégradation Toit',
      options: [
        'Le tir a été effectué trop tôt dans la journée',
        'Les trous de voûte ont été tirés en avance ou avec un entraxe trop large (E/V > 1.5) au lieu d\'un découpage lissé en dernier délai',
        'Le marteau Montabert T23 était trop puissant',
        'Le bourrage d\'argile a explosé vers le haut'
      ],
      correct: 1,
      explanation: 'La voûte doit impérativement détoner en DERNIER ABSOLU (+900 ms) avec un ratio E/V ≤ 0.8 pour découper doucement la clé de voûte sans choquer le massif sus-jacent.'
    }
  ];

  const currentCase = cases[activeCaseIdx];

  const handleSelectOption = (idx: number) => {
    if (showResult) return;
    setSelectedAnswer(idx);
    setShowResult(true);
    if (idx === currentCase.correct) {
      setScore(prev => prev + 1);
    }
  };

  const handleNextCase = () => {
    setSelectedAnswer(null);
    setShowResult(false);
    if (activeCaseIdx < cases.length - 1) {
      setActiveCaseIdx(prev => prev + 1);
    } else {
      setActiveCaseIdx(0);
      setScore(0);
    }
  };

  return (
    <div className="bg-white border-2 border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <span className="text-[10px] font-black uppercase tracking-widest text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Atelier Interactif N°3 • Gamification Terrain
          </span>
          <h3 className="text-xl font-black text-slate-900 mt-1">
            Missions Diagnostic de Chantier (Expertise Volée)
          </h3>
          <p className="text-xs text-slate-500 font-medium">
            Analysez les anomalies de tir réelles et identifiez la cause racine en conditions de mine.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-500">Score Expert :</span>
          <span className="px-3 py-1 bg-amber-50 border border-amber-300 text-amber-900 rounded-xl text-xs font-black">
            {score} / {cases.length}
          </span>
        </div>
      </div>

      {/* Carte du Cas Actuel */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="text-base font-black text-slate-900">{currentCase.title}</h4>
          <span className="text-[10px] font-black uppercase px-2.5 py-1 bg-slate-200 text-slate-800 rounded-md">
            Cas {activeCaseIdx + 1} sur {cases.length}
          </span>
        </div>

        <p className="text-xs text-slate-700 font-semibold leading-relaxed bg-white p-4 rounded-xl border border-slate-200">
          {currentCase.context}
        </p>

        {/* Options de réponse */}
        <div className="space-y-2.5 pt-2">
          <span className="text-xs font-black uppercase text-slate-600 block">
            Quelle est la cause géotechnique ou opératoire racine ?
          </span>
          <div className="space-y-2">
            {currentCase.options.map((option, oIdx) => {
              const isSelected = selectedAnswer === oIdx;
              const isCorrect = oIdx === currentCase.correct;

              let btnStyle = 'bg-white border-slate-300 hover:border-amber-400 text-slate-800';
              if (showResult) {
                if (isCorrect) {
                  btnStyle = 'bg-emerald-100 border-emerald-500 text-emerald-950 font-black';
                } else if (isSelected) {
                  btnStyle = 'bg-rose-100 border-rose-500 text-rose-950 font-bold';
                } else {
                  btnStyle = 'bg-white border-slate-200 text-slate-400 opacity-60';
                }
              }

              return (
                <button
                  key={oIdx}
                  onClick={() => handleSelectOption(oIdx)}
                  disabled={showResult}
                  className={`w-full p-3.5 text-left rounded-xl text-xs border transition-all flex items-center justify-between cursor-pointer ${btnStyle}`}
                >
                  <span>{option}</span>
                  {showResult && isCorrect && <CheckCircle2 className="w-4 h-4 text-emerald-700 flex-shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Explication & Bouton Suivant */}
        {showResult && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="p-4 bg-white border-2 border-slate-200 rounded-xl space-y-3"
          >
            <div className="flex items-center gap-2">
              {selectedAnswer === currentCase.correct ? (
                <span className="text-xs font-black text-emerald-700 uppercase flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> Diagnostic Exact !
                </span>
              ) : (
                <span className="text-xs font-black text-rose-600 uppercase flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" /> Diagnostic Erroné
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 font-medium leading-relaxed">
              {currentCase.explanation}
            </p>

            <button
              onClick={handleNextCase}
              className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-black uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              {activeCaseIdx < cases.length - 1 ? 'Cas Suivant' : 'Recommencer l\'Évaluation'}
              <ChevronRight className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </div>
    </div>
  );
};
