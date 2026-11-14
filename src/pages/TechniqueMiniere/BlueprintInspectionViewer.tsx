import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ZoomIn, 
  Layers, 
  Maximize2, 
  RotateCw, 
  Eye, 
  Ruler, 
  Info, 
  Crosshair,
  Compass,
  CheckCircle2
} from 'lucide-react';
import { HOLES_DATA, HOLES_DATA_9, HOLES_DATA_12_INTL, HOLES_DATA_9_INTL } from './data';
import { getExplosifsData } from './explosifsCalc';
import type { GabaritType, HoleInfo } from './types';
import { STEP_COLORS, STEP_DELAYS_MS, getStepGroup, type FormationBlastStep } from './FormationSchemaViewer';
import { playUiClick, playBlastImpulse } from '../../utils/audioFeedback';

interface BlueprintInspectionViewerProps {
  gabarit: GabaritType;
  className?: string;
  initialStep?: FormationBlastStep;
}

export type ViewMode = 'face' | 'profil' | 'eclatee';

export const BlueprintInspectionViewer: React.FC<BlueprintInspectionViewerProps> = ({
  gabarit,
  className,
  initialStep = 'tous'
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>('face');
  const [profileBarre, setProfileBarre] = useState<'1.8' | '2.4'>('1.8');

  // Profil longitudinal : le bourrage est de 76 cm (20 × Ø38) pour les DEUX barres — il ne dépend pas de la longueur
  // de la barre. Seule la colonne d'ANFO change (profondeur forée − bourrage − amorce). Les kg viennent de explosifsCalc.ts.
  const profilDepthM = profileBarre === '2.4' ? 2.3 : 1.7;
  const profilStemM = 0.76;
  const profilAnfoM = Math.max(0, profilDepthM - profilStemM - 0.15);
  const profilAnfoKgPerHole = getExplosifsData('12m2', profileBarre).anfoKgPerHole;
  const profilFr = (n: number) => n.toFixed(2).replace('.', ',');
  const profilStemPx = Math.round((profilStemM / profilDepthM) * 750); // 750 px = profondeur forée
  const [selectedHole, setSelectedHole] = useState<HoleInfo | null>(null);
  const [hoveredHole, setHoveredHole] = useState<HoleInfo | null>(null);
  const [activeStep, setActiveStep] = useState<FormationBlastStep>(initialStep);

  // Synchronisation dynamique avec l'étape de la slide courante
  useEffect(() => {
    if (initialStep) {
      setActiveStep(initialStep);
    }
  }, [initialStep]);
  const [isLoupeActive, setIsLoupeActive] = useState<boolean>(false);
  const [loupePos, setLoupePos] = useState<{ x: number; y: number }>({ x: 500, y: 400 });
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [showDimensions, setShowDimensions] = useState<boolean>(true);
  const containerRef = useRef<HTMLDivElement>(null);

  const holes: HoleInfo[] =
    gabarit === '9m2' ? HOLES_DATA_9 :
    gabarit === '9m2_intl' ? HOLES_DATA_9_INTL :
    gabarit === '12m2_intl' ? HOLES_DATA_12_INTL :
    HOLES_DATA;

  const is9m2 = gabarit.startsWith('9m2');

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current || !isLoupeActive) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 1000;
    const y = ((e.clientY - rect.top) / rect.height) * 800;
    setLoupePos({ x: Math.max(100, Math.min(900, x)), y: Math.max(100, Math.min(700, y)) });
  };

  const stepsList: { id: FormationBlastStep; label: string; delay: string }[] = [
    { id: 'tous', label: 'Vue Globale', delay: '0 - 150 ms' },
    { id: 'bouchon', label: '1. Bouchon Brûlé', delay: '0 ms (D0)' },
    { id: 'g1', label: '2. Carré G1', delay: '+25 ms (D1)' },
    { id: 'g2', label: '3. Carré G2', delay: '+50 ms (D2)' },
    { id: 'g3', label: '4. Carré G3', delay: '+75 ms (D3)' },
    { id: 'g4', label: '5. Carré G4', delay: '+100 ms (D4)' },
    { id: 'radier_parements', label: '6. Sole & Parements', delay: '+125 ms (D5)' },
    { id: 'voute', label: '7. Voûte Lissage', delay: '+150 ms (D6)' },
  ];

  return (
    <div className={`bg-white border-2 border-slate-200 rounded-3xl p-6 shadow-sm space-y-5 ${className || ''}`}>
      {/* Header & Modes bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase tracking-widest text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
              Swiss Precision Blueprint 2.0
            </span>
            <span className="text-[10px] font-black uppercase text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
              Section {is9m2 ? '9.0 m²' : '12.0 m²'}
            </span>
          </div>
          <h3 className="text-lg font-black text-slate-900 mt-1">
            Explorateur Technique Haute Résolution du Front de Taille
          </h3>
        </div>

        {/* View Switchers */}
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
          <button
            onClick={() => { playUiClick(); setViewMode('face'); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
              viewMode === 'face' ? 'bg-white text-blue-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Eye className="w-3.5 h-3.5" /> Face Frontale
          </button>
          <button
            onClick={() => { playUiClick(); setViewMode('profil'); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
              viewMode === 'profil' ? 'bg-white text-blue-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" /> Profil Longi ({profileBarre === '2.4' ? '2.3m' : '1.7m'})
          </button>
          <button
            onClick={() => { playUiClick(); setViewMode('eclatee'); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
              viewMode === 'eclatee' ? 'bg-white text-blue-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" /> Éclaté des Charges
          </button>
        </div>
      </div>

      {/* Control Tools Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs bg-slate-50 p-2.5 rounded-2xl border border-slate-200">
        <div className="flex items-center gap-2">
          <button
            onClick={() => { playUiClick(); setIsLoupeActive(!isLoupeActive); }}
            className={`px-3 py-1.5 rounded-xl font-bold border transition-all flex items-center gap-1.5 cursor-pointer ${
              isLoupeActive ? 'bg-amber-500 text-slate-950 border-amber-600 font-black shadow-sm' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            <ZoomIn className="w-3.5 h-3.5" /> Loupe HD (2.5x)
          </button>
          <button
            onClick={() => { playUiClick(); setShowGrid(!showGrid); }}
            className={`px-2.5 py-1.5 rounded-xl font-bold border transition-all flex items-center gap-1 cursor-pointer ${
              showGrid ? 'bg-white text-blue-900 border-blue-300' : 'bg-slate-100 text-slate-400 border-slate-200'
            }`}
          >
            Grille Millimétrée
          </button>
          <button
            onClick={() => { playUiClick(); setShowDimensions(!showDimensions); }}
            className={`px-2.5 py-1.5 rounded-xl font-bold border transition-all flex items-center gap-1 cursor-pointer ${
              showDimensions ? 'bg-white text-blue-900 border-blue-300' : 'bg-slate-100 text-slate-400 border-slate-200'
            }`}
          >
            Cotes Géométriques
          </button>
        </div>

        {/* Step Selector Pills */}
        <div className="flex flex-wrap gap-1">
          {stepsList.map(st => (
            <button
              key={st.id}
              onClick={() => { playUiClick(); setActiveStep(st.id); }}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase transition-all cursor-pointer border ${
                activeStep === st.id 
                  ? 'bg-slate-900 text-white border-slate-900 shadow-sm' 
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Canvas Area */}
      <div 
        ref={containerRef}
        onMouseMove={handleMouseMove}
        className="relative w-full bg-slate-50/70 border-2 border-slate-200 rounded-2xl overflow-hidden min-h-[380px] flex items-center justify-center cursor-crosshair select-none"
      >
        {/* VIEW 1 : FACE FRONTALE BLUEPRINT */}
        {viewMode === 'face' && (
          <svg viewBox="0 0 1000 800" className="w-full h-full max-h-[460px] p-2">
            <defs>
              {/* Engineering Grid Pattern */}
              <pattern id="swissGrid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#e2e8f0" strokeWidth="1" />
                <path d="M 200 0 L 0 0 0 200" fill="none" stroke="#cbd5e1" strokeWidth="1.5" />
              </pattern>

              {/* Glowing Shockwave Filter */}
              <filter id="bpGlow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur in="SourceGraphic" stdDeviation="4" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Grid */}
            {showGrid && <rect width="1000" height="800" fill="url(#swissGrid)" />}

            {/* Gallery Theoretical Boundary (Section Réelle Calibrée) */}
            {is9m2 ? (
              <g>
                <path
                  d="M 180 640 L 180 400 Q 180 140 500 80 Q 820 140 820 400 L 820 640 Z"
                  fill="none"
                  stroke="#0f172a"
                  strokeWidth="2.5"
                  opacity="0.9"
                />
                <path
                  d="M 186 634 L 186 402 Q 186 146 500 86 Q 814 146 814 402 L 814 634 Z"
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="1.5"
                  strokeDasharray="6 4"
                  opacity="0.7"
                />
              </g>
            ) : (
              <g>
                <path
                  d="M 90 660 L 90 410 Q 90 120 500 60 Q 910 120 910 410 L 910 660 Z"
                  fill="none"
                  stroke="#0f172a"
                  strokeWidth="2.5"
                  opacity="0.9"
                />
                <path
                  d="M 98 652 L 98 412 Q 98 126 500 68 Q 902 126 902 412 L 902 652 Z"
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="1.5"
                  strokeDasharray="6 4"
                  opacity="0.7"
                />
              </g>
            )}

            {/* Dimension lines & Laser Guidance if enabled */}
            {showDimensions && (
              <g stroke="#64748b" strokeWidth="1.2" fontSize="11" fontWeight="bold" fill="#475569">
                {/* Horizontal width cote */}
                <line x1={is9m2 ? 180 : 90} y1="710" x2={is9m2 ? 820 : 910} y2="710" />
                <line x1={is9m2 ? 180 : 90} y1="698" x2={is9m2 ? 180 : 90} y2="722" />
                <line x1={is9m2 ? 820 : 910} y1="698" x2={is9m2 ? 820 : 910} y2="722" />
                <text x="500" y="730" textAnchor="middle" fill="#0f172a" fontSize="12" fontWeight="900" fontFamily="monospace">
                  LARGEUR BRUTE L = {is9m2 ? '3,00 m' : '3,80 m'}
                </text>

                {/* Vertical height cote */}
                <line x1={is9m2 ? 130 : 45} y1={is9m2 ? 640 : 660} x2={is9m2 ? 130 : 45} y2={is9m2 ? 80 : 60} />
                <line x1={is9m2 ? 118 : 33} y1={is9m2 ? 640 : 660} x2={is9m2 ? 142 : 57} y2={is9m2 ? 640 : 660} />
                <line x1={is9m2 ? 118 : 33} y1={is9m2 ? 80 : 60} x2={is9m2 ? 142 : 57} y2={is9m2 ? 80 : 60} />
                <text
                  x={is9m2 ? 120 : 35}
                  y="370"
                  textAnchor="middle"
                  fill="#0f172a"
                  fontSize="12"
                  fontWeight="900"
                  fontFamily="monospace"
                  transform={`rotate(-90 ${is9m2 ? 120 : 35} 370)`}
                >
                  HAUTEUR H = {is9m2 ? '3,00 m' : '3,50 m'}
                </text>

                {/* Central laser crosshairs */}
                <line x1="500" y1="40" x2="500" y2="680" stroke="#0284c7" strokeWidth="1" strokeDasharray="4 4" opacity="0.6" />
                <line x1="60" y1="360" x2="940" y2="360" stroke="#0284c7" strokeWidth="1" strokeDasharray="4 4" opacity="0.6" />
              </g>
            )}

            {/* Holes Rendering with Pedagogical Opacity & Focus */}
            {holes.map((hole) => {
              const isVide = hole.type === 'vide';
              const stepGroup = getStepGroup(hole, gabarit);
              const isActive = activeStep === 'tous' || stepGroup === activeStep;
              const isHovered = hoveredHole?.id === hole.id || selectedHole?.id === hole.id;
              const stepColor = STEP_COLORS[stepGroup] || '#64748b';

              const isDone = activeStep !== 'tous' && (() => {
                const order: FormationBlastStep[] = ['bouchon', 'g1', 'g2', 'g3', 'g4', 'radier_parements', 'voute'];
                const activeIdx = order.indexOf(activeStep);
                const holeIdx = order.indexOf(stepGroup);
                return holeIdx !== -1 && holeIdx < activeIdx;
              })();

              // Opacité pédagogique :
              // - Trous actifs du groupe : 1.0 (très lumineux avec halo onde de choc)
              // - Trous vides (expansion centrale) : 0.85 lors du bouchon, 0.40 pour les autres étapes
              // - Trous déjà tirés dans la séquence : 0.30 (rappel discret)
              // - Trous futurs : 0.15 (discrétion absolue en filigrane pour éliminer la confusion visuelle)
              const groupOpacity = isVide 
                ? (activeStep === 'bouchon' || activeStep === 'tous' ? 0.85 : 0.35) 
                : isActive 
                  ? 1 
                  : isDone 
                    ? 0.30 
                    : 0.15;

              const baseRadius = isVide ? 14 : (isActive || isHovered) ? 13 : 9;
              const fill = isVide ? '#ffffff' : isActive ? stepColor : '#94a3b8';
              const stroke = isVide ? '#0f172a' : isActive ? '#0f172a' : '#64748b';

              return (
                <g
                  key={hole.id}
                  opacity={groupOpacity}
                  className="cursor-pointer transition-all duration-300"
                  onMouseEnter={() => { setHoveredHole(hole); }}
                  onMouseLeave={() => { setHoveredHole(null); }}
                  onClick={() => { playUiClick(); setSelectedHole(hole); }}
                >
                  {/* Active shockwave aura & highlight ring for active holes */}
                  {isActive && !isVide && (
                    <>
                      <circle
                        cx={hole.x}
                        cy={hole.y}
                        r={baseRadius + 10}
                        fill={stepColor}
                        opacity={0.3}
                        filter="url(#bpGlow)"
                      />
                      <circle
                        cx={hole.x}
                        cy={hole.y}
                        r={baseRadius + 5}
                        fill="none"
                        stroke={stepColor}
                        strokeWidth={1.5}
                        opacity={0.8}
                      />
                    </>
                  )}

                  {/* Hole Circle */}
                  <circle
                    cx={hole.x}
                    cy={hole.y}
                    r={baseRadius}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isVide ? 3 : isActive ? 2.5 : 1}
                  />

                  {/* Empty hole clover crosshair icon */}
                  {isVide && (
                    <g stroke="#0f172a" strokeWidth={activeStep === 'bouchon' || activeStep === 'tous' ? 2 : 1.2}>
                      <line x1={hole.x - 7} y1={hole.y} x2={hole.x + 7} y2={hole.y} />
                      <line x1={hole.x} y1={hole.y - 7} x2={hole.x} y2={hole.y + 7} />
                    </g>
                  )}

                  {/* Delay ID badge inside hole - only visible when active or in all-view */}
                  {!isVide && (isActive || activeStep === 'tous') && (
                    <text
                      x={hole.x}
                      y={hole.y + 3.5}
                      fill={stepColor === '#ffd700' || stepColor === '#facc15' ? '#000000' : '#ffffff'}
                      fontSize={isActive ? "10" : "8.5"}
                      fontWeight="900"
                      textAnchor="middle"
                    >
                      {hole.id}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}

        {/* VIEW 2 : PROFIL FORAGE LONGITUDINAL */}
        {viewMode === 'profil' && (
          <div className="w-full p-6 space-y-4">
            {/* Header bar with barre toggle */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase text-amber-600 tracking-wider">Coupe Réelle de Chargement SMI</span>
                <h4 className="text-sm font-black text-slate-900">
                  Profil Longitudinal de Forage ({profileBarre === '2.4' ? 'Barre 2,4m • Utile 2,30m' : 'Barre 1,8m • Utile 1,70m'})
                </h4>
              </div>
              <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => { playUiClick(); setProfileBarre('1.8'); }}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    profileBarre === '1.8' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Barre 1,8m (1,70m)
                </button>
                <button
                  type="button"
                  onClick={() => { playUiClick(); setProfileBarre('2.4'); }}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    profileBarre === '2.4' ? 'bg-white text-amber-700 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Barre 2,4m (2,30m)
                </button>
              </div>
            </div>

            {/* Légende cotes */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
              <div className="bg-slate-50 border border-slate-200 p-2 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Collet (Front)</span>
                <span className="text-xs font-black text-slate-800">X = 0,00 m</span>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 p-2 rounded-xl">
                <span className="text-[10px] uppercase font-black text-emerald-700 block">Bourrage Conforme</span>
                <span className="text-xs font-black text-emerald-900">
                  76 cm (20 × Ø38)
                </span>
              </div>
              <div className="bg-amber-50 border border-amber-200 p-2 rounded-xl">
                <span className="text-[10px] uppercase font-black text-amber-700 block">Colonne ANFO Vrac</span>
                <span className="text-xs font-black text-amber-900">
                  {profilFr(profilAnfoM)} m (~{profilFr(profilAnfoKgPerHole)} kg)
                </span>
              </div>
              <div className="bg-rose-50 border border-rose-200 p-2 rounded-xl">
                <span className="text-[10px] uppercase font-black text-rose-700 block">Amorce Tovex Fond</span>
                <span className="text-xs font-black text-rose-900">
                  15 cm (1 cartouche) • 2 cartouches au bouchon
                </span>
              </div>
            </div>

            <svg viewBox="0 0 900 300" className="w-full h-56">
              {/* Massif rocheux */}
              <rect x="100" y="30" width="750" height="240" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2" rx="4" />
              
              {/* Trou 1 (Voûte - Lissage) */}
              <g>
                <text x="15" y="70" fontSize="11" fontWeight="bold" fill="#0f172a">Voûte (Lissage)</text>
                {/* Bourrage */}
                <rect x="100" y="55" width={profilStemPx} height="22" fill="#059669" />
                <rect x={100 + profilStemPx} y="55" width={685 - profilStemPx} height="22" fill="#f59e0b" />
                <rect x="785" y="55" width="65" height="22" fill="#e11d48" />
                <text x={100 + profilStemPx / 2} y="70" textAnchor="middle" fill="white" fontSize="9" fontWeight="900">
                  Bourrage 76 cm
                </text>
                <text x={(100 + profilStemPx + 785) / 2} y="70" textAnchor="middle" fill="white" fontSize="9" fontWeight="bold">ANFO Vrac</text>
                <text x="800" y="70" fill="white" fontSize="9" fontWeight="bold">D6 (+150ms)</text>
              </g>

              {/* Trou 2 (Bouchon central) */}
              <g>
                <text x="15" y="150" fontSize="11" fontWeight="bold" fill="#0f172a">Bouchon Brûlé</text>
                <rect x="100" y="135" width={profilStemPx} height="28" fill="#059669" />
                <rect x={100 + profilStemPx} y="135" width={665 - profilStemPx} height="28" fill="#facc15" />
                <rect x="765" y="135" width="85" height="28" fill="#e11d48" />
                <text x={100 + profilStemPx / 2} y="153" textAnchor="middle" fill="white" fontSize="10" fontWeight="900">
                  Bourrage 76 cm
                </text>
                <text x={(100 + profilStemPx + 765) / 2} y="153" textAnchor="middle" fill="#0f172a" fontSize="10" fontWeight="bold">ANFO Forte Pression</text>
                <text x="778" y="153" fill="white" fontSize="9" fontWeight="black">💥 2x Tovex (D0)</text>
              </g>

              {/* Trou 3 (Radier / Sole) */}
              <g>
                <text x="15" y="230" fontSize="11" fontWeight="bold" fill="#0f172a">Radier (Sole)</text>
                <rect x="100" y="215" width={profilStemPx} height="22" fill="#059669" />
                <rect x={100 + profilStemPx} y="215" width={685 - profilStemPx} height="22" fill="#3b82f6" />
                <rect x="785" y="215" width="65" height="22" fill="#e11d48" />
                <text x={100 + profilStemPx / 2} y="230" textAnchor="middle" fill="white" fontSize="9" fontWeight="900">
                  Bourrage 76 cm
                </text>
                <text x={(100 + profilStemPx + 785) / 2} y="230" textAnchor="middle" fill="white" fontSize="9" fontWeight="bold">ANFO Vrac</text>
                <text x="800" y="230" fill="white" fontSize="9" fontWeight="bold">D5 (+125ms)</text>
              </g>

              {/* Cotes de longueur */}
              <line x1="100" y1="285" x2="850" y2="285" stroke="#0f172a" strokeWidth="1.5" />
              <circle cx="100" cy="285" r="3" fill="#0f172a" />
              <circle cx="850" cy="285" r="3" fill="#0f172a" />
              <text x="475" y="280" textAnchor="middle" fontSize="11" fontWeight="900" fill="#0f172a">
                Profondeur Utile Totale = {profilFr(profilDepthM)} m (Bourrage 0,76 m • 20 × D)
              </text>
            </svg>
          </div>
        )}

        {/* VIEW 3 : VUE ÉCLATÉE DES CHARGES (PYROTECHNIE) */}
        {viewMode === 'eclatee' && (
          <div className="w-full p-6 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2 shadow-sm">
              <span className="text-[10px] font-black uppercase text-rose-600 bg-rose-50 px-2 py-0.5 rounded">Étage 1 : Amorce de Fond</span>
              <h4 className="text-xs font-black text-slate-900">Hydrogel Tovex (Ø 32mm) + Détonateur</h4>
              <p className="text-[11px] text-slate-600 leading-relaxed font-medium">
                Placée au fond absolu (15 à 20 cm). Vitesse de détonation ultra-haute (&gt;4800 m/s) pour initier l'onde plane de choc sans surpression au collet.
              </p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2 shadow-sm">
              <span className="text-[10px] font-black uppercase text-amber-600 bg-amber-50 px-2 py-0.5 rounded">Étage 2 : Énergie de Gaz</span>
              <h4 className="text-xs font-black text-slate-900">Nitrate-Fioul Vrac (ANFO Injecté)</h4>
              <p className="text-[11px] text-slate-600 leading-relaxed font-medium">
                Pression d'injection pneumatique régulière (~950 kg/m³). Dégagement thermique massif (3800 kJ/kg) pour pousser la roche cisaillée vers le vide d'expansion.
              </p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2 shadow-sm">
              <span className="text-[10px] font-black uppercase text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Étage 3 : Confinement Étanche</span>
              <h4 className="text-xs font-black text-slate-900">Bourre d'Argile Dense (76 cm • Lb = 20 × D)</h4>
              <p className="text-[11px] text-slate-600 leading-relaxed font-medium">
                Verrouille les gaz à 10 000 bars à l'intérieur du massif pendant les 15 premières millisecondes de fracturation mécanique, évitant tout coup soufflé.
              </p>
            </div>
          </div>
        )}

        {/* LOUPE ZOOM CIRCLE OVERLAY (Point 5) */}
        {isLoupeActive && viewMode === 'face' && (
          <div
            className="absolute pointer-events-none rounded-full border-4 border-amber-500 bg-white/95 shadow-2xl overflow-hidden flex items-center justify-center z-30"
            style={{
              width: '180px',
              height: '180px',
              left: `${(loupePos.x / 1000) * 100}%`,
              top: `${(loupePos.y / 800) * 100}%`,
              transform: 'translate(-50%, -50%)',
            }}
          >
            <div className="text-center p-2">
              <Crosshair className="w-6 h-6 text-amber-500 mx-auto mb-1 opacity-75" />
              <span className="text-[10px] font-black uppercase text-slate-900 block">Inspection HD</span>
              <span className="text-[9px] font-bold text-slate-500">X: {Math.round(loupePos.x)} | Y: {Math.round(loupePos.y)}</span>
              {hoveredHole && (
                <div className="mt-1 text-[10px] font-extrabold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                  Trou #{hoveredHole.id} ({hoveredHole.type})
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Selected Hole Detailed Telemetry Card */}
      {selectedHole && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white border-2 border-slate-900 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center font-black text-sm">
              #{selectedHole.id}
            </div>
            <div>
              <h4 className="text-xs font-black uppercase text-slate-900">
                Trou de Mine : {selectedHole.type.toUpperCase()}
              </h4>
              <p className="text-[11px] font-semibold text-slate-500">
                Coordonnées front : X={selectedHole.x} mm, Y={selectedHole.y} mm • Profondeur utile : {profileBarre === '1.8' ? '1,70 m (Barre 1,80m)' : '2,30 m (Barre 2,40m)'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs font-bold">
            <div>
              <span className="text-[9px] uppercase text-slate-400 block">Délai Allumage</span>
              <span className="text-blue-900 font-black">{STEP_DELAYS_MS[getStepGroup(selectedHole, gabarit)]}</span>
            </div>
            <div>
              <span className="text-[9px] uppercase text-slate-400 block">Charge Conseillée</span>
              <span className="text-emerald-700 font-black">
                {selectedHole.type === 'vide' 
                  ? 'Trou vide Ø38 (Expansion volumique)' 
                  : selectedHole.id.startsWith('b') 
                    ? '2x TOVEX 100g (200g) + 1,10m ANFO' 
                    : '1x TOVEX 100g (100g) + 1,10m ANFO'}
              </span>
            </div>
            <button
              onClick={() => setSelectedHole(null)}
              className="text-xs text-slate-400 hover:text-slate-900 font-black px-2 py-1 rounded-md"
            >
              Fermer ✕
            </button>
          </div>
        </motion.div>
      )}
    </div>
  );
};
