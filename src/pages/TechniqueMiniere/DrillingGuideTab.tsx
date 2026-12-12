import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Play, 
  Pause, 
  RotateCcw, 
  Info, 
  Layers, 
  Compass, 
  ChevronRight, 
  ChevronLeft, 
  Sparkles, 
  AlertTriangle, 
  TrendingDown, 
  CheckCircle, 
  AlertOctagon,
  ZoomIn,
  ZoomOut,
  Volume2,
  VolumeX,
  Eye,
  Activity,
  Maximize2,
  Minimize2,
  Move,
  Gauge,
  Sliders,
  Target,
  Wrench,
  Crosshair,
  ShieldCheck,
  Zap,
  HardHat,
  Droplet,
  Flame,
  Check,
  CornerDownRight,
  Sun,
  Grid3X3,
  Palette
} from 'lucide-react';
import { HOLES_DATA, getHolesData } from './data';
import { HoleInfo, GabaritType } from './types';
import bannerExcellenceImg from '../../assets/images/Banner excellence.jpg';

// Helper to retrieve drilling angles & orientation specifications for Montabert T23
export interface HoleDrillingSpecs {
  theoreticalAngle: number; // 90° = strict perpendicular to rock face
  pitchAngle: number; // Vertical angle (positive = looking up, negative = dipping down)
  yawAngle: number; // Horizontal angle (positive = look-out right, negative = look-out left)
  toleranceDeg: number;
  taillantDiameterMm: number;
  ruleTitle: string;
  ruleDesc: string;
  techniqueT23: string;
}

export const getHoleDrillingSpecs = (hole: HoleInfo): HoleDrillingSpecs => {
  switch (hole.type) {
    case 'vide':
      return {
        theoreticalAngle: 90.0,
        pitchAngle: 0.0,
        yawAngle: 0.0,
        toleranceDeg: 0.5,
        taillantDiameterMm: 38,
        ruleTitle: 'Parallélisme Absolu (90,0°)',
        ruleDesc: 'Trou vide d\'expansion servant de surface libre initiale. Doit être strictement perpendiculaire.',
        techniqueT23: 'Aligner le marteau T23 perpendiculairement au front. Maintenir une pression d\'avance modérée pour éviter tout flambement du fleuret Hex 22.'
      };
    case 'charge':
      return {
        theoreticalAngle: 90.0,
        pitchAngle: 0.0,
        yawAngle: 0.0,
        toleranceDeg: 0.5,
        taillantDiameterMm: 38,
        ruleTitle: 'Cœur du Bouchon (90,0° Strict)',
        ruleDesc: 'Trou chargé à amorçage instantané (0 ms). Doit rester strictement parallèle aux trous vides voisins à 15 cm.',
        techniqueT23: 'Utiliser la règle graduée pour vérifier l\'entraxe de 15 cm. Vérifier l\'alignement visuel avec la canne témoin avant d\'engager la pleine percussion.'
      };
    case 'g1':
    case 'g2':
    case 'g3':
    case 'g4':
      return {
        theoreticalAngle: 90.0,
        pitchAngle: 0.0,
        yawAngle: 0.0,
        toleranceDeg: 1.0,
        taillantDiameterMm: 38,
        ruleTitle: 'Élargissement Concentrique (90,0°)',
        ruleDesc: 'Couronne d\'abattage concentrique chassant la roche vers la cavité centrale élargie.',
        techniqueT23: 'Maintenir l\'axe du poussoir aligné avec l\'axe de forage pour éviter le coincement de la tige en fond de trou.'
      };
    case 'radier':
      return {
        theoreticalAngle: 92.5,
        pitchAngle: -2.5,
        yawAngle: 0.0,
        toleranceDeg: 1.0,
        taillantDiameterMm: 38,
        ruleTitle: 'Plongée Sole (-2,5° vers le bas)',
        ruleDesc: 'Piquage vers le sol pour compenser le talon du marteau Montabert T23 et garantir un plancher plat sans bosses.',
        techniqueT23: 'Caler solidement la griffe du poussoir pneumatique au sol. Piquer légèrement de 2,5° vers le bas pour loger la charge sous le niveau fini du radier.'
      };
    case 'parement': {
      const isLeft = hole.x < 500;
      return {
        theoreticalAngle: 93.5,
        pitchAngle: 0.0,
        yawAngle: isLeft ? -3.5 : 3.5,
        toleranceDeg: 1.0,
        taillantDiameterMm: 38,
        ruleTitle: isLeft ? 'Évasement Flanc Gauche (-3,5°)' : 'Évasement Flanc Droit (+3,5°)',
        ruleDesc: 'Angle de look-out latéral permettant de maintenir la largeur utile de la galerie volée après volée sans réduction.',
        techniqueT23: 'Positionner le marteau T23 avec une ouverture de 3,5° vers la paroi pour assurer le dégagement du gabarit de circulation.'
      };
    }
    case 'voute':
      return {
        theoreticalAngle: 94.0,
        pitchAngle: 4.0,
        yawAngle: 0.0,
        toleranceDeg: 1.0,
        taillantDiameterMm: 38,
        ruleTitle: 'Dévers Ciel (+4,0° vers le haut)',
        ruleDesc: 'Angle de look-out vertical pour sculpter l\'arche autoportante de la voûte et éviter les sous-profils au ciel.',
        techniqueT23: 'Monter le poussoir à angle raide. Forer la clé centrale en premier, puis les deux flancs de voûte en maintenant l\'inclinaison de 4° vers le haut.'
      };
    default:
      return {
        theoreticalAngle: 90.0,
        pitchAngle: 0.0,
        yawAngle: 0.0,
        toleranceDeg: 1.0,
        taillantDiameterMm: 38,
        ruleTitle: 'Forage Standard (90,0°)',
        ruleDesc: 'Perforation standard avec marteau pneumatique Montabert T23.',
        techniqueT23: 'Respecter le parallélisme et la pression d\'air comprimé de 6 bar.'
      };
  }
};

// Helper to retrieve color, gradient and label properties for each specific hole type
export const getHoleVisuals = (type: string) => {
  switch (type) {
    case 'vide':
      return {
        cylinder: 'url(#cylinder-grad-vide)',
        stroke: '#94a3b8', // Slate Blue Gray (cohérent avec Plan de Tir 2D)
        collar: '#64748b',
        text: 'Vide de décharge (Ø 38mm)',
        badgeClass: 'bg-slate-500/10 text-slate-400 border-slate-500/20'
      };
    case 'charge':
      return {
        cylinder: 'url(#cylinder-grad-charge)',
        stroke: '#f59e0b', // Gold (cohérent avec Plan de Tir 2D)
        collar: '#d97706',
        text: 'Trou de mine (Bouchon)',
        badgeClass: 'bg-amber-500/10 text-amber-400 border-amber-500/20'
      };
    case 'g1':
      return {
        cylinder: 'url(#cylinder-grad-g1)',
        stroke: '#3b82f6', // Royal Blue (cohérent avec Plan de Tir 2D)
        collar: '#2563eb',
        text: 'Bouchon - Élargisseur G1',
        badgeClass: 'bg-blue-500/10 text-blue-400 border-blue-500/20'
      };
    case 'g2':
      return {
        cylinder: 'url(#cylinder-grad-g2)',
        stroke: '#ef4444', // Red (cohérent avec Plan de Tir 2D)
        collar: '#dc2626',
        text: 'Bouchon - Élargisseur G2',
        badgeClass: 'bg-red-500/10 text-red-400 border-red-500/20'
      };
    case 'g3':
      return {
        cylinder: 'url(#cylinder-grad-g3)',
        stroke: '#22d3ee', // Cyan (cohérent avec Plan de Tir 2D)
        collar: '#0891b2',
        text: 'Bouchon - Élargisseur G3',
        badgeClass: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20'
      };
    case 'g4':
      return {
        cylinder: 'url(#cylinder-grad-g4)',
        stroke: '#f97316', // Orange (cohérent avec Plan de Tir 2D)
        collar: '#ea580c',
        text: 'Bouchon - Élargisseur G4',
        badgeClass: 'bg-orange-500/10 text-orange-400 border-orange-500/20'
      };
    case 'radier':
      return {
        cylinder: 'url(#cylinder-grad-radier)',
        stroke: '#8b5cf6', // Violet (cohérent avec Plan de Tir 2D)
        collar: '#7c3aed',
        text: 'Radier (Trous de Sole)',
        badgeClass: 'bg-purple-500/10 text-purple-400 border-purple-500/20'
      };
    case 'parement':
      return {
        cylinder: 'url(#cylinder-grad-parement)',
        stroke: '#14b8a6', // Teal (cohérent avec Plan de Tir 2D)
        collar: '#0d9488',
        text: 'Parement (Trous de Flancs)',
        badgeClass: 'bg-teal-500/10 text-teal-400 border-teal-500/20'
      };
    case 'voute':
      return {
        cylinder: 'url(#cylinder-grad-voute)',
        stroke: '#f43f5e', // Rose / Light Crimson (cohérent avec Plan de Tir 2D)
        collar: '#e11d48',
        text: 'Voûte (Trous de Ciel)',
        badgeClass: 'bg-rose-500/10 text-rose-400 border-rose-500/20'
      };
    default:
      return {
        cylinder: 'url(#cylinder-grad-gold)',
        stroke: '#fbbf24',
        collar: '#d97706',
        text: 'Trou de mine',
        badgeClass: 'bg-slate-500/10 text-slate-400 border-slate-500/20'
      };
  }
};

interface DrillingGuideTabProps {
  gabarit?: GabaritType;
}

export const DrillingGuideTab: React.FC<DrillingGuideTabProps> = ({ gabarit = '12m2' }) => {
  const is9m2 = gabarit.startsWith('9m2');

  // Stem (Tige) selection
  const [tige, setTige] = useState<'1.8m' | '2.4m'>('1.8m');

  // Guide 3D réaliste par défaut (public/guide-forage-3d) ; le guide 2D reste accessible par son bouton
  const [guideMode, setGuideMode] = useState<'2d' | '3d'>('3d');
  const frame3dRef = useRef<HTMLIFrameElement>(null);
  const guide3dHash = `${({ '12m2': 'g12m2', '12m2_intl': 'g12i', '9m2': 'g9m2', '9m2_intl': 'g9i' } as Record<string, string>)[gabarit] ?? 'g12m2'}-barre${tige === '2.4m' ? '24' : '18'}`;
  const guide3dSrc = `${import.meta.env.BASE_URL}guide-forage-3d/index.html#${guide3dHash}`;
  const targetDepth = tige === '1.8m' ? 1.7 : 2.3;

  // Exact gallery geometry defining 2D profile coordinates & 3D projection parameters
  const galleryGeometry = useMemo(() => {
    if (is9m2) {
      return {
        xMin: 280,
        xMax: 720,
        yWall: 280,
        yMax: 520,
        yCtrl: -160,
        yApex: 60,
      };
    } else {
      // '12m2' or '12m2_intl'
      return {
        xMin: 60,
        xMax: 940,
        yWall: 280,
        yMax: 670,
        yCtrl: -180,
        yApex: 50,
      };
    }
  }, [gabarit]);

  // View modes
  // 'guide': Step-by-step 3D Guide, 'hud': Visual Laser Inclinometer, 'specs_t23': Montabert T23 Specs, 'compare': Good vs Bad split-screen
  const [viewMode, setViewMode] = useState<'guide' | 'hud' | 'specs_t23' | 'compare'>('guide');
  const [hudSimulatedDeviation, setHudSimulatedDeviation] = useState<number>(0.0); // Simulated deviation in deg for testing
  const [hudActiveTab, setHudActiveTab] = useState<'laser' | 'compass' | 'tolerance'>('laser');

  // Animation & Séquencing States
  const [activePhaseIdx, setActivePhaseIdx] = useState<number>(0);
  const [activeHoleInPhaseIdx, setActiveHoleInPhaseIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [animationSpeed, setAnimationSpeed] = useState<'x-slow' | 'normal' | 'x1' | 'x2' | 'x3'>('normal');
  const [drillProgress, setDrillProgress] = useState<number>(0); // 0 to 100 for current active step
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [controlsVisible, setControlsVisible] = useState<boolean>(true);
  const hideControlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isFullscreen) {
      setControlsVisible(true);
      return;
    }
    const resetHideTimer = () => {
      setControlsVisible(true);
      if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = setTimeout(() => setControlsVisible(false), 3000);
    };
    resetHideTimer();
    window.addEventListener('mousemove', resetHideTimer);
    return () => {
      window.removeEventListener('mousemove', resetHideTimer);
      if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);
    };
  }, [isFullscreen]);

  // Interactivity controls for 3D Viewport
  const [zoom, setZoom] = useState<number>(1.45); // Taille confortable par défaut (équivaut à 6 clics de zoom avant depuis l'ancien 0.85)
  const [angleX, setAngleX] = useState<number>(0); // 0 by default for straight-on face-to-face view
  const [angleY, setAngleY] = useState<number>(0); // 0 by default for straight-on face-to-face view
  const [panX, setPanX] = useState<number>(0);
  const [panY, setPanY] = useState<number>(0);
  const [dragMode, setDragMode] = useState<'rotate' | 'pan'>('rotate');
  const [isRotating, setIsRotating] = useState<boolean>(false); // disabled by default for clear static initial presentation
  const [showParallelLines, setShowParallelLines] = useState<boolean>(true);
  const [showAngles, setShowAngles] = useState<boolean>(true);
  const [canvasTheme, setCanvasTheme] = useState<'studio' | 'grid' | 'spotlight'>('studio'); // 'studio' (Studio Pro Blanc), 'grid' (Plan Technique), 'spotlight' (Chantier 5000K)

  // Hovered Hole Info
  const [hoveredHole, setHoveredHole] = useState<HoleInfo | null>(null);

  // Custom user inputs for calculator
  const [calcDepth, setCalcDepth] = useState<number>(1.7);
  const [calcTamping, setCalcTamping] = useState<number>(76); // cm

  // Escape key listener to exit fullscreen
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Drag states for rotating the 3D SVG
  const isDragging = useRef<boolean>(false);
  const previousMousePosition = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStartButton = useRef<number>(0);

  // Web Audio Synth for realistic drilling sound effects (rubbing and vibration)
  const audioCtxRef = useRef<AudioContext | null>(null);
  const drillGainNodeRef = useRef<GainNode | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(true); // Safe default

  const initAudio = () => {
    if (audioCtxRef.current) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      
      const gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(0, ctx.currentTime);
      gainNode.connect(ctx.destination);
      drillGainNodeRef.current = gainNode;
      audioCtxRef.current = ctx;

      // Rumble oscillator (hammer impact)
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(45, ctx.currentTime); 
      
      const oscFilter = ctx.createBiquadFilter();
      oscFilter.type = 'lowpass';
      oscFilter.frequency.setValueAtTime(80, ctx.currentTime);
      
      osc.connect(oscFilter);
      oscFilter.connect(gainNode);
      osc.start();

      // Metal friction hiss (brown/white noise mix)
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;

      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(1000, ctx.currentTime);
      noiseFilter.Q.setValueAtTime(2.5, ctx.currentTime);

      noise.connect(noiseFilter);
      noiseFilter.connect(gainNode);
      noise.start();

    } catch (e) {
      console.warn("Failed to initialize drilling Web Audio synth:", e);
    }
  };

  // Sound control effect
  useEffect(() => {
    if (!audioCtxRef.current || !drillGainNodeRef.current) return;
    const isDrillingNow = isPlaying && drillProgress > 0 && drillProgress < 100;
    
    if (isDrillingNow && !isMuted) {
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume();
      }
      drillGainNodeRef.current.gain.setTargetAtTime(0.12, audioCtxRef.current.currentTime, 0.08);
    } else {
      drillGainNodeRef.current.gain.setTargetAtTime(0, audioCtxRef.current.currentTime, 0.12);
    }
  }, [isPlaying, drillProgress, isMuted]);

  // Master sorted drilling list based on active gallery size
  const drillHolesList = useMemo(() => {
    const rawHoles = getHolesData(gabarit as GabaritType);
    
    const typeGroups: Record<string, HoleInfo[]> = {
      vide: [],
      charge: [],
      g1: [],
      g2: [],
      g3: [],
      g4: [],
      radier: [],
      parement: [],
      voute: [],
    };
    
    rawHoles.forEach(h => {
      if (typeGroups[h.type]) {
        typeGroups[h.type].push(h);
      }
    });
    
    // Sort items within each category for natural physical drilling paths (e.g. left to right, top to bottom)
    typeGroups.vide.sort((a, b) => a.y - b.y);
    typeGroups.charge.sort((a, b) => a.x - b.x || a.y - b.y);
    typeGroups.g1.sort((a, b) => a.x - b.x || a.y - b.y);
    typeGroups.g2.sort((a, b) => a.x - b.x || a.y - b.y);
    typeGroups.g3.sort((a, b) => a.x - b.x || a.y - b.y);
    typeGroups.g4.sort((a, b) => a.x - b.x || a.y - b.y);
    typeGroups.radier.sort((a, b) => a.x - b.x);
    typeGroups.parement.sort((a, b) => a.y - b.y || a.x - b.x);
    // La Voûte n'est PAS triée par position : la clé de voûte centrale doit TOUJOURS être forée
    // en premier (règle de sécurité), suivie du flanc gauche puis du flanc droit. Cet ordre est
    // déjà celui de la déclaration des trous dans data.ts (ex: voute1/voute2/voute3,
    // voute9_1/voute9_2/voute9_3) — on conserve donc l'ordre naturel du tableau, sans le retrier.
    
    const sorted: HoleInfo[] = [];
    const order = ['vide', 'charge', 'g1', 'g2', 'g3', 'g4', 'radier', 'parement', 'voute'];
    order.forEach(t => {
      sorted.push(...typeGroups[t]);
    });
    
    return sorted;
  }, [gabarit]);

  // Structured Drilling Phases according to User Specs
  // 12m²: 4 widening groups after the core.
  // 9m²: 3 widening groups after the core.
  const phases = useMemo(() => {
    if (gabarit === '9m2') {
      return [
        {
          id: 'bouchon',
          title: '1. Bouchon Cylindrique (Core)',
          desc: 'Forage du cœur de la volée : 1 trou vide de décharge central (V) non chargé pour l\'expansion de la roche, et 4 trous de mine chargés tirés à 0ms.',
          types: ['vide', 'charge'],
          color: 'from-amber-500 to-yellow-400',
          badge: 'Étape 1 : Le Bouchon'
        },
        {
          id: 'g1',
          title: '2. Élargissement - Groupe 1',
          desc: 'Premier anneau concentrique de 4 trous autour du bouchon. Pousse la roche diagonalement vers le vide central d\'abattage.',
          types: ['g1'],
          color: 'from-blue-500 to-cyan-400',
          badge: 'Étape 2 : Élargisseur 1'
        },
        {
          id: 'g2',
          title: '3. Élargissement - Groupe 2',
          desc: 'Deuxième couronne d\'abattage de 4 trous à retardement (50ms). Augmente la cavité centrale libérée.',
          types: ['g2'],
          color: 'from-rose-500 to-pink-400',
          badge: 'Étape 3 : Élargisseur 2'
        },
        {
          id: 'g3',
          title: '4. Élargissement - Groupe 3',
          desc: 'Troisième couronne d\'abattage concentrique de 4 trous à 75ms d\'allumage préparant le contour de la galerie.',
          types: ['g3'],
          color: 'from-teal-500 to-emerald-400',
          badge: 'Étape 4 : Élargisseur 3'
        },
        {
          id: 'radier',
          title: '5. Radier — Découpe du Plancher',
          desc: '4 trous de sol. Définissent le niveau plancher définitif du traçage 9m². Profondeur identique aux autres trous.',
          types: ['radier'],
          color: 'from-violet-600 to-purple-500',
          badge: 'Étape 5 : Radier (Sol)'
        },
        {
          id: 'parements',
          title: '6. Parements — Découpe des Parois',
          desc: '4 trous latéraux (2 par côté). Forés en alternance gauche/droite. Maille : 55-60cm entre trous. Découpe les parois verticales du traçage 9m².',
          types: ['parement'],
          color: 'from-teal-600 to-cyan-500',
          badge: 'Étape 6 : Parements (Murs)'
        },
        {
          id: 'voute',
          title: '7. Voûte — Toujours en Dernier',
          desc: '3 trous : clé de voûte centrale EN PREMIER, puis flanc gauche, puis flanc droit. Dernière opération de forage sans exception.',
          types: ['voute'],
          color: 'from-rose-600 to-pink-500',
          badge: 'Étape 7 : Voûte (Arche) — DERNIÈRE'
        }
      ];
    } else if (gabarit === '9m2_intl') {
      return [
        {
          id: 'bouchon',
          title: '1. Bouchon Standard International (9m²)',
          desc: 'Configuration standard international à 7 trous : 3 trous vides d\'expansion (non chargés) alignés horizontalement au centre, et 4 trous de mine chargés au TOVEX tirés à 0ms pour casser la roche vers le prisme libre.',
          types: ['vide', 'charge'],
          color: 'from-amber-500 to-yellow-400',
          badge: 'Étape 1 : Bouchon International'
        },
        {
          id: 'g1',
          title: '2. Élargissement - Groupe 1',
          desc: 'Premier anneau concentrique de 4 trous autour du bouchon. Pousse la roche diagonalement vers la fente centrale d\'abattage.',
          types: ['g1'],
          color: 'from-blue-500 to-cyan-400',
          badge: 'Étape 2 : Élargisseur 1'
        },
        {
          id: 'g2',
          title: '3. Élargissement - Groupe 2',
          desc: 'Deuxième couronne d\'abattage de 4 trous à retardement (50ms). Augmente la cavité centrale libérée.',
          types: ['g2'],
          color: 'from-rose-500 to-pink-400',
          badge: 'Étape 3 : Élargisseur 2'
        },
        {
          id: 'g3',
          title: '4. Élargissement - Groupe 3',
          desc: 'Troisième couronne d\'abattage concentrique de 4 trous à 75ms d\'allumage préparant le contour de la galerie.',
          types: ['g3'],
          color: 'from-teal-500 to-emerald-400',
          badge: 'Étape 4 : Élargisseur 3'
        },
        {
          id: 'radier',
          title: '5. Radier — Découpe du Plancher',
          desc: '4 trous de sol. Définissent le niveau plancher définitif du traçage 9m². Profondeur identique aux autres trous.',
          types: ['radier'],
          color: 'from-violet-600 to-purple-500',
          badge: 'Étape 5 : Radier (Sol)'
        },
        {
          id: 'parements',
          title: '6. Parements — Découpe des Parois',
          desc: '4 trous latéraux (2 par côté). Forés en alternance gauche/droite. Maille : 55-60cm entre trous. Découpe les parois verticales du traçage 9m².',
          types: ['parement'],
          color: 'from-teal-600 to-cyan-500',
          badge: 'Étape 6 : Parements (Murs)'
        },
        {
          id: 'voute',
          title: '7. Voûte — Toujours en Dernier',
          desc: '3 trous : clé de voûte centrale EN PREMIER, puis flanc gauche, puis flanc droit. Dernière opération de forage sans exception.',
          types: ['voute'],
          color: 'from-rose-600 to-pink-500',
          badge: 'Étape 7 : Voûte (Arche) — DERNIÈRE'
        }
      ];
    } else if (gabarit === '12m2_intl') {
      return [
        {
          id: 'bouchon',
          title: '1. Le Bouchon Standard International (Langefors)',
          desc: 'Bouchon cylindrique selon la méthode Langefors-Kihlström (1963) : 6 trous vides de décharge (non chargés) pour expansion maximale, et 3 trous chargés au TOVEX tirés à 0ms.',
          types: ['vide', 'charge'],
          color: 'from-amber-500 to-yellow-400',
          badge: 'Étape 1 : Bouchon Intl.'
        },
        {
          id: 'g1',
          title: '2. Élargissement - Groupe 1',
          desc: 'Premier anneau concentrique de 4 trous autour du bouchon. Casse la roche vers la large cavité centrale créée par les 6 trous de décharge.',
          types: ['g1'],
          color: 'from-blue-500 to-cyan-400',
          badge: 'Étape 2 : Élargisseur 1'
        },
        {
          id: 'g2',
          title: '3. Élargissement - Groupe 2',
          desc: 'Deuxième couronne d\'abattage de 4 trous (50ms) pour accroître le volume d\'ouverture. Ratio vide/chargé favorable.',
          types: ['g2'],
          color: 'from-rose-500 to-pink-400',
          badge: 'Étape 3 : Élargisseur 2'
        },
        {
          id: 'g3',
          title: '4. Élargissement - Groupe 3',
          desc: 'Troisième couronne de 4 trous (75ms). Progression concentrique symétrique vers le contour de la galerie.',
          types: ['g3'],
          color: 'from-teal-500 to-emerald-400',
          badge: 'Étape 4 : Élargisseur 3'
        },
        {
          id: 'g4',
          title: '5. Élargissement - Groupe 4',
          desc: 'Quatrième couronne de 4 trous (100ms), dernière étape avant les trous de finition périphérique.',
          types: ['g4'],
          color: 'from-orange-500 to-amber-400',
          badge: 'Étape 5 : Élargisseur 4'
        },
        {
          id: 'radier',
          title: '6. Radier — Découpe du Plancher',
          desc: '4 trous de sol forés en dernier avant les parements. Le radier découpe le niveau de plancher définitif de la galerie — garantissant le passage des LHD et wagons. Forage identique aux autres trous, profondeur pleine (1,7m ou 2,3m).',
          types: ['radier'],
          color: 'from-violet-600 to-purple-500',
          badge: 'Étape 6 : Radier (Sol)'
        },
        {
          id: 'parements',
          title: '7. Parements — Découpe des Parois',
          desc: '6 trous latéraux (3 par côté). Forés en alternance gauche/droite pour maintenir l\'équilibre des contraintes dans la roche : 1 trou gauche → 1 trou droit → 1 trou gauche → ... Maille : 60-65cm entre trous. Les parements découpent les parois verticales de la galerie.',
          types: ['parement'],
          color: 'from-teal-600 to-cyan-500',
          badge: 'Étape 7 : Parements (Murs)'
        },
        {
          id: 'voute',
          title: '8. Voûte — Toujours en Dernier',
          desc: '3 trous d\'arche : trou central (clé de voûte) foré EN PREMIER, puis trou flanc gauche, puis trou flanc droit. Le trou central définit la clé de l\'arche — les deux flancs convergent vers lui. La voûte est TOUJOURS la dernière opération de forage. Un profil arqué correct = stabilité structurelle de la galerie = sécurité de l\'équipe.',
          types: ['voute'],
          color: 'from-rose-600 to-pink-500',
          badge: 'Étape 8 : Voûte (Arche) — DERNIÈRE'
        }
      ];
    } else {
      // 12m² SMI
      return [
        {
          id: 'bouchon',
          title: '1. Le Bouchon Brûlé SMI (Core)',
          desc: 'Configuration terrain HYDROMINES - SMI : 3 trous vides de décharge (Ø38mm, non chargés) et 6 trous de mine chargés au TOVEX tirés à 0ms simultanément.',
          types: ['vide', 'charge'],
          color: 'from-amber-500 to-yellow-400',
          badge: 'Étape 1 : Le Bouchon'
        },
        {
          id: 'g1',
          title: '2. Élargissement - Groupe 1',
          desc: 'Premier anneau concentrique de 4 trous entourant le bouchon. Casse la roche vers la cavité centrale libérée.',
          types: ['g1'],
          color: 'from-blue-500 to-cyan-400',
          badge: 'Étape 2 : Élargisseur 1'
        },
        {
          id: 'g2',
          title: '3. Élargissement - Groupe 2',
          desc: 'Deuxième couronne d\'abattage concentrique de 4 trous (50ms) pour accroître le volume d\'ouverture rocheux.',
          types: ['g2'],
          color: 'from-rose-500 to-pink-400',
          badge: 'Étape 3 : Élargisseur 2'
        },
        {
          id: 'g3',
          title: '4. Élargissement - Groupe 3',
          desc: 'Troisième couronne d\'abattage concentrique de 4 trous (75ms) poussant la roche de manière symétrique vers le centre.',
          types: ['g3'],
          color: 'from-teal-500 to-emerald-400',
          badge: 'Étape 4 : Élargisseur 3'
        },
        {
          id: 'g4',
          title: '5. Élargissement - Groupe 4',
          desc: 'Quatrième couronne d\'abattage concentrique de 4 trous (100ms), dernière étape de broyage avant le contour de la galerie.',
          types: ['g4'],
          color: 'from-orange-500 to-amber-400',
          badge: 'Étape 5 : Élargisseur 4'
        },
        {
          id: 'radier',
          title: '6. Radier — Découpe du Plancher',
          desc: '4 trous de sol forés en dernier avant les parements. Le radier découpe le niveau de plancher définitif de la galerie — garantissant le passage des LHD et wagons. Forage identique aux autres trous, profondeur pleine (1,7m ou 2,3m).',
          types: ['radier'],
          color: 'from-violet-600 to-purple-500',
          badge: 'Étape 6 : Radier (Sol)'
        },
        {
          id: 'parements',
          title: '7. Parements — Découpe des Parois',
          desc: '6 trous latéraux (3 par côté). Forés en alternance gauche/droite pour maintenir l\'équilibre des contraintes dans la roche : 1 trou gauche → 1 trou droit → 1 trou gauche → ... Maille : 60-65cm entre trous. Les parements découpent les parois verticales de la galerie.',
          types: ['parement'],
          color: 'from-teal-600 to-cyan-500',
          badge: 'Étape 7 : Parements (Murs)'
        },
        {
          id: 'voute',
          title: '8. Voûte — Toujours en Dernier',
          desc: '3 trous d\'arche : trou central (clé de voûte) foré EN PREMIER, puis trou flanc gauche, puis trou flanc droit. Le trou central définit la clé de l\'arche — les deux flancs convergent vers lui. La voûte est TOUJOURS la dernière opération de forage. Un profil arqué correct = stabilité structurelle de la galerie = sécurité de l\'équipe.',
          types: ['voute'],
          color: 'from-rose-600 to-pink-500',
          badge: 'Étape 8 : Voûte (Arche) — DERNIÈRE'
        }
      ];
    }
  }, [gabarit]);

  const activePhase = phases[activePhaseIdx] || phases[0];

  // Filter holes that belong to the active phase
  const activePhaseHoles = useMemo(() => {
    if (!activePhase) return [];
    return drillHolesList.filter(h => activePhase.types.includes(h.type));
  }, [activePhase, drillHolesList]);

  const selectedHole = activePhaseHoles[activeHoleInPhaseIdx] || activePhaseHoles[0] || null;

  // Position réelle du trou actif dans la séquence COMPLÈTE de forage (toutes phases confondues),
  // recalculée dynamiquement selon le gabarit actif — jamais une valeur figée (28, 38...).
  const globalHoleIndex = selectedHole
    ? drillHolesList.findIndex(h => h.id === selectedHole.id) + 1
    : 0;
  const globalHoleTotal = drillHolesList.length;

  // Reset drill progress when selecting a new hole manually or switching phase
  const selectHoleManually = (idx: number) => {
    setIsPlaying(false);
    setActiveHoleInPhaseIdx(idx);
    setDrillProgress(100); // Instantly drilled when manually inspected
  };

  const handleNextHole = () => {
    setIsPlaying(false);
    if (activeHoleInPhaseIdx < activePhaseHoles.length - 1) {
      setActiveHoleInPhaseIdx(prev => prev + 1);
      setDrillProgress(100);
    } else {
      // Move to next phase
      if (activePhaseIdx < phases.length - 1) {
        setActivePhaseIdx(prev => prev + 1);
        setActiveHoleInPhaseIdx(0);
        setDrillProgress(100);
      }
    }
  };

  const handlePrevHole = () => {
    setIsPlaying(false);
    if (activeHoleInPhaseIdx > 0) {
      setActiveHoleInPhaseIdx(prev => prev - 1);
      setDrillProgress(100);
    } else {
      // Move to previous phase
      if (activePhaseIdx > 0) {
        setActivePhaseIdx(prev => prev - 1);
        // We'll set the index to the last hole of the previous phase in its own hook
      }
    }
  };

  // Sync state transitions safely
  useEffect(() => {
    setActiveHoleInPhaseIdx(0);
    setDrillProgress(0);
  }, [activePhaseIdx]);

  useEffect(() => {
    setActivePhaseIdx(0);
    setActiveHoleInPhaseIdx(0);
    setDrillProgress(0);
  }, [gabarit]);

  // Auto-incremental rotation of 3D view
  useEffect(() => {
    if (!isRotating || isDragging.current) return;
    const interval = setInterval(() => {
      setAngleY((prev) => (prev + 0.3) % 360);
    }, 40);
    return () => clearInterval(interval);
  }, [isRotating]);

  // Drilling simulator sequencer logic — moteur basé sur le temps réel écoulé (requestAnimationFrame),
  // garantit que chaque trou a un mouvement de forage visible, peu importe la vitesse choisie.
  useEffect(() => {
    if (!isPlaying) return;

    // Durée totale de forage d'UN trou, en millisecondes réelles (remplace l'ancien système de tics).
    const drillDurationMs =
      animationSpeed === 'x-slow' ? 3000 :
      animationSpeed === 'normal' ? 1500 :
      animationSpeed === 'x1' ? 750 :
      animationSpeed === 'x2' ? 375 :
      150; // x3

    // Pause entre la fin d'un trou et le début du suivant.
    const pauseMs =
      animationSpeed === 'x-slow' ? 2500 :
      animationSpeed === 'normal' ? 1400 :
      animationSpeed === 'x1' ? 700 :
      animationSpeed === 'x2' ? 300 :
      100;

    let rafId: number;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let startTimestamp: number | null = null;
    let hasScheduledAdvance = false;

    const animateDrilling = (timestamp: number) => {
      if (startTimestamp === null) startTimestamp = timestamp;
      const elapsed = timestamp - startTimestamp;
      const progress = Math.min(100, (elapsed / drillDurationMs) * 100);
      setDrillProgress(progress);

      if (progress >= 100) {
        if (!hasScheduledAdvance) {
          hasScheduledAdvance = true;
          timeoutId = setTimeout(() => {
            if (activeHoleInPhaseIdx < activePhaseHoles.length - 1) {
              // Trou suivant dans la même phase (toujours +1, jamais de saut)
              setDrillProgress(0);
              setActiveHoleInPhaseIdx(activeHoleInPhaseIdx + 1);
            } else {
              // Phase terminée : phase suivante (ou retour au début), premier trou de cette phase
              setDrillProgress(0);
              setActivePhaseIdx(activePhaseIdx < phases.length - 1 ? activePhaseIdx + 1 : 0);
              setActiveHoleInPhaseIdx(0);
            }
          }, pauseMs);
        }
        return; // Ce trou est terminé, on arrête de planifier des frames pour lui.
      }

      rafId = requestAnimationFrame(animateDrilling);
    };

    rafId = requestAnimationFrame(animateDrilling);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [isPlaying, activePhaseIdx, activeHoleInPhaseIdx, activePhaseHoles.length, phases.length, animationSpeed]);

  // Drilling status check helper for rendering
  const getHoleDrillingStatus = (hole: HoleInfo) => {
    const holePhaseIdx = phases.findIndex(p => p.types.includes(hole.type));
    if (holePhaseIdx < 0) return 'not_drilled';
    
    if (holePhaseIdx < activePhaseIdx) {
      return 'drilled';
    }
    if (holePhaseIdx > activePhaseIdx) {
      return 'not_drilled';
    }
    
    const holeIdxInPhase = activePhaseHoles.findIndex(h => h.id === hole.id);
    if (holeIdxInPhase < activeHoleInPhaseIdx) {
      return 'drilled';
    }
    if (holeIdxInPhase === activeHoleInPhaseIdx) {
      return 'drilling';
    }
    return 'not_drilled';
  };

  // Table de correspondance phase → distance de référence, pour le Carnet de Cotes.
  // Valeurs identiques à celles utilisées dans getReferenceHole (Prompt 30).
  const getPhaseDistances = (gab: GabaritType | string): Record<string, { label: string; distCm: number }> => {
    const isSmall = gab === '9m2' || gab === '9m2_intl';
    return {
      bouchon: { label: 'Bouchon → Vide Central', distCm: 15 },
      g1: { label: 'Fardeau B1 (Vide → G1)', distCm: isSmall ? 18 : 22 },
      g2: { label: 'Fardeau B2 (G1 → G2)', distCm: isSmall ? 31 : 38 },
      g3: { label: 'Fardeau B3 (G2 → G3)', distCm: isSmall ? 45 : 55 },
      g4: { label: 'Fardeau B4 (G3 → G4)', distCm: 70 },
      radier: { label: 'Maille Radier', distCm: 72 },
      parements: { label: 'Maille Parements', distCm: 62 },
      voute: { label: 'Maille Voûte', distCm: 52 },
    };
  };

  // Distance computation helper (Curated real physical dimensions of HYDROMINES - SMI)
  const getReferenceHole = (hole: HoleInfo, holesList: HoleInfo[]): { refHole: HoleInfo; label: string; distCm: number } | null => {
    if (hole.type === 'vide') {
      if (hole.id === 'v2' || hole.id === 'v9_1') {
        const v1 = holesList.find(h => h.id === 'v1');
        if (v1) return { refHole: v1, label: "Entraxes vides", distCm: 30 };
      }
      if (hole.id === 'v3') {
        const v2 = holesList.find(h => h.id === 'v2');
        if (v2) return { refHole: v2, label: "Entraxes vides", distCm: 30 };
      }
      return null;
    }
    
    if (hole.type === 'charge') {
      const emptyHoles = holesList.filter(h => h.type === 'vide');
      if (emptyHoles.length > 0) {
        let nearest = emptyHoles[0];
        let minDist = Infinity;
        emptyHoles.forEach(eh => {
          const d = Math.sqrt((eh.x - hole.x)**2 + (eh.y - hole.y)**2);
          if (d < minDist) {
            minDist = d;
            breakTarget: // break out optimization or similar
            minDist = d;
            nearest = eh;
          }
        });
        // 15 cm precisely as requested for realistic bouchon to central void distance
        const distCm = 15; 
        return { refHole: nearest, label: "Distance au vide central", distCm };
      }
    }
    
    if (hole.type === 'g1') {
      const emptyHoles = holesList.filter(h => h.type === 'vide');
      if (emptyHoles.length > 0) {
        const targetEmpty = emptyHoles.find(h => h.id === 'v2') || emptyHoles[0];
        const distCm = (gabarit === '9m2' || gabarit === '9m2_intl') ? 18 : 22;
        return { refHole: targetEmpty, label: "Fardeau B1 : vide → G1", distCm };
      }
    }
    
    if (hole.type === 'g2') {
      const g1Holes = holesList.filter(h => h.type === 'g1');
      if (g1Holes.length > 0) {
        let nearest = g1Holes[0];
        let minDist = Infinity;
        g1Holes.forEach(gh => {
          const d = Math.sqrt((gh.x - hole.x)**2 + (gh.y - hole.y)**2);
          if (d < minDist) {
            minDist = d;
            nearest = gh;
          }
        });
        const distCm = (gabarit === '9m2' || gabarit === '9m2_intl') ? 31 : 38;
        return { refHole: nearest, label: "Fardeau B2 : G1 → G2", distCm };
      }
    }
    
    if (hole.type === 'g3') {
      const g2Holes = holesList.filter(h => h.type === 'g2');
      if (g2Holes.length > 0) {
        let nearest = g2Holes[0];
        let minDist = Infinity;
        g2Holes.forEach(gh => {
          const d = Math.sqrt((gh.x - hole.x)**2 + (gh.y - hole.y)**2);
          if (d < minDist) {
            minDist = d;
            nearest = gh;
          }
        });
        const distCm = (gabarit === '9m2' || gabarit === '9m2_intl') ? 45 : 55;
        return { refHole: nearest, label: "Fardeau B3 : G2 → G3", distCm };
      }
    }
    
    if (hole.type === 'g4') {
      const g3Holes = holesList.filter(h => h.type === 'g3');
      if (g3Holes.length > 0) {
        let nearest = g3Holes[0];
        let minDist = Infinity;
        g3Holes.forEach(gh => {
          const d = Math.sqrt((gh.x - hole.x)**2 + (gh.y - hole.y)**2);
          if (d < minDist) {
            minDist = d;
            nearest = gh;
          }
        });
        const distCm = 70;
        return { refHole: nearest, label: "Fardeau B4 : G3 → G4", distCm };
      }
    }
    
    if (['radier', 'parement', 'voute'].includes(hole.type)) {
      const siblings = holesList.filter(h => h.type === hole.type && h.id !== hole.id);
      if (siblings.length > 0) {
        let nearest = siblings[0];
        let minDist = Infinity;
        siblings.forEach(sh => {
          const d = Math.sqrt((sh.x - hole.x)**2 + (sh.y - hole.y)**2);
          if (d < minDist) {
            minDist = d;
            nearest = sh;
          }
        });
        let distCm = 62;
        if (hole.type === 'radier') distCm = 72;
        if (hole.type === 'voute') distCm = 52;
        return { refHole: nearest, label: "Maille de forage (SMI)", distCm };
      }
    }
    
    return null;
  };

  // Dynamic centering calculation based on the bounding box of projected coordinates
  const projectionTranslation = useMemo(() => {
    const geom = galleryGeometry;
    const points = [
      { x: geom.xMin, y: geom.yMax, z: 0 },
      { x: geom.xMax, y: geom.yMax, z: 0 },
      { x: 500, y: geom.yApex, z: 0 },
      { x: geom.xMin, y: geom.yWall, z: 0 },
      { x: geom.xMax, y: geom.yWall, z: 0 },
      { x: geom.xMin, y: geom.yMax, z: targetDepth },
      { x: geom.xMax, y: geom.yMax, z: targetDepth },
      { x: 500, y: geom.yApex, z: targetDepth },
      { x: geom.xMin, y: geom.yWall, z: targetDepth },
      { x: geom.xMax, y: geom.yWall, z: targetDepth }
    ];

    let minX1 = Infinity;
    let maxX1 = -Infinity;
    let minY2 = Infinity;
    let maxY2 = -Infinity;

    // Bounding box calculation performed in unzoomed space to prevent zoom-canceling math
    const BASE_SCALE = 0.44;
    const scaleFactor = BASE_SCALE; 
    const scaleFactorZ = 100;

    const radX = (angleX * Math.PI) / 180;
    const radY = (angleY * Math.PI) / 180;

    points.forEach(p => {
      const cx = (p.x - 500) * scaleFactor;
      const cy = (p.y - 360) * scaleFactor;
      const cz = (p.z - targetDepth / 2) * scaleFactorZ;

      // Y-axis rotation (yaw)
      const x1 = cx * Math.cos(radY) - cz * Math.sin(radY);
      const z1 = cx * Math.sin(radY) + cz * Math.cos(radY);

      // X-axis rotation (pitch)
      const y2 = cy * Math.cos(radX) - z1 * Math.sin(radX);

      if (x1 < minX1) minX1 = x1;
      if (x1 > maxX1) maxX1 = x1;
      if (y2 < minY2) minY2 = y2;
      if (y2 > maxY2) maxY2 = y2;
    });

    const projCenterX = (minX1 + maxX1) / 2;
    const projCenterY = (minY2 + maxY2) / 2;
    const width = maxX1 - minX1;
    const height = maxY2 - minY2;

    const MAX_WIDTH = 800;
    const MAX_HEIGHT = 580;
    const CAP = 4.5;
    // Échelles X et Y calculées et plafonnées INDÉPENDAMMENT : chaque gabarit remplit ainsi
    // toujours 100% de la largeur ET 100% de la hauteur du cadre, quelle que soit sa forme
    // naturelle (le 9m² est plus proche du carré, le 12m² plus large — les deux doivent
    // paraître de la même taille à l'écran).
    const autoFitScaleX = width > 0 ? Math.min(MAX_WIDTH / width, CAP) : 1.0;
    const autoFitScaleY = height > 0 ? Math.min(MAX_HEIGHT / height, CAP) : 1.0;

    return {
      offsetX: projCenterX,
      offsetY: projCenterY,
      width: width,
      height: height,
      autoFitScaleX: autoFitScaleX,
      autoFitScaleY: autoFitScaleY
    };
  }, [angleX, angleY, targetDepth, galleryGeometry]);

  // 3D Isometric SVG projection helper
  const projectPoint = (x: number, y: number, z: number, angleXDeg: number, angleYDeg: number): { x: number; y: number } => {
    // Math optimized to separate base projection geometry from responsive zoom
    const BASE_SCALE = 0.44;
    const scaleFactor = BASE_SCALE;
    const scaleFactorZ = 100;

    // Center coordinates projected cleanly
    const cx = (x - 500) * scaleFactor;
    const cy = (y - 360) * scaleFactor; 
    const cz = (z - targetDepth / 2) * scaleFactorZ; 

    const radX = (angleXDeg * Math.PI) / 180;
    const radY = (angleYDeg * Math.PI) / 180;

    // Y-axis rotation (yaw)
    const x1 = cx * Math.cos(radY) - cz * Math.sin(radY);
    const z1 = cx * Math.sin(radY) + cz * Math.cos(radY);

    // X-axis rotation (pitch)
    const y2 = cy * Math.cos(radX) - z1 * Math.sin(radX);

    // Échelles X et Y indépendantes combinées avec le zoom réactif — remplissage total
    // garanti sur les deux axes, quel que soit le gabarit.
    const afsX = projectionTranslation.autoFitScaleX * zoom;
    const afsY = projectionTranslation.autoFitScaleY * zoom;
    // Align the top of the 3D bounding box perfectly with the "Légende Volée (3D)" title (at y = 45) under any zoom level
    const centerY = 45 + 290 * zoom;
    return {
      x: 500 + (x1 - projectionTranslation.offsetX) * afsX + panX,
      y: centerY + (y2 - projectionTranslation.offsetY) * afsY + panY
    };
  };

  // Drag-to-rotate & drag-to-pan events
  const handleMouseDown = (e: React.MouseEvent) => {
    isDragging.current = true;
    previousMousePosition.current = { x: e.clientX, y: e.clientY };
    dragStartButton.current = e.button;
    if (e.button === 2) {
      e.preventDefault();
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging.current) return;
    const deltaX = e.clientX - previousMousePosition.current.x;
    const deltaY = e.clientY - previousMousePosition.current.y;

    const shouldPan = dragMode === 'pan' || e.shiftKey || dragStartButton.current === 2;

    if (shouldPan) {
      setPanX((prev) => prev + deltaX);
      setPanY((prev) => prev + deltaY);
    } else {
      setAngleY((prev) => (prev + deltaX * 0.5) % 360);
      setAngleX((prev) => Math.max(-50, Math.min(50, prev - deltaY * 0.5)));
    }

    previousMousePosition.current = { x: e.clientX, y: e.clientY };
  };

  const handleMouseUp = () => {
    isDragging.current = false;
  };

  const refInfo = useMemo(() => {
    if (!selectedHole) return null;
    return getReferenceHole(selectedHole, drillHolesList);
  }, [selectedHole, drillHolesList]);

  // Good vs Bad Drilling mathematics
  const getLostMeterage = (deviationAngle: number): { culot: number; yieldPct: number } => {
    const targetCm = targetDepth * 100;
    const radians = (deviationAngle * Math.PI) / 180;
    const culot = Math.round(targetCm * Math.tan(radians));
    const realAdvanceCm = Math.max(0, targetCm - culot);
    const yieldPct = Math.min(100, Math.max(0, Math.round((realAdvanceCm / targetCm) * 100)));
    return { culot, yieldPct };
  };

  const manualCalculatorVerdict = useMemo(() => {
    const minTamping = 76; 
    const isConforme = calcTamping >= minTamping;
    const delta = minTamping - calcTamping;
    const lostM = isConforme ? 0 : Number((delta * 0.03).toFixed(2));
    const finalAdvance = Math.max(0, targetDepth - lostM);
    const pct = Math.round((finalAdvance / targetDepth) * 100);

    return {
      isConforme,
      lostM,
      finalAdvance: Number(finalAdvance.toFixed(2)),
      pct
    };
  }, [targetDepth, calcTamping]);

  if (guideMode === '3d') {
    return (
      <div className="space-y-4 text-slate-900" id="drilling-guide-tab">
      {/* Choix du guide : 2D pédagogique / 3D réaliste (même carte, même barre) */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => setGuideMode('2d')}
          aria-pressed={guideMode === '2d'}
          className={`px-6 py-3 rounded-xl text-xs font-black uppercase tracking-widest border-2 transition-all cursor-pointer ${
            guideMode === '2d'
              ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 border-[#b8860b] shadow-md'
              : 'bg-white text-slate-700 border-amber-300 hover:border-[#b8860b] hover:text-slate-950'
          }`}
        >
          🎯 Guide 2D
        </button>
        <button
          type="button"
          onClick={() => setGuideMode('3d')}
          aria-pressed={guideMode === '3d'}
          className={`px-6 py-3 rounded-xl text-xs font-black uppercase tracking-widest border-2 transition-all cursor-pointer ${
            guideMode === '3d'
              ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 border-[#b8860b] shadow-md'
              : 'bg-white text-slate-700 border-amber-300 hover:border-[#b8860b] hover:text-slate-950'
          }`}
        >
          🏔️ Guide 3D réaliste
        </button>
      </div>
        <div className="relative rounded-3xl overflow-hidden border border-amber-300 shadow-xl bg-black" style={{ height: 'min(80vh, 860px)', minHeight: 520 }}>
          <iframe
            key={guide3dSrc}
            ref={frame3dRef}
            src={guide3dSrc}
            title="Guide de forage 3D — Hydromines"
            className="absolute inset-0 w-full h-full border-0"
            allow="fullscreen; autoplay"
            allowFullScreen
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-slate-900" id="drilling-guide-tab">
      {/* Choix du guide : 2D pédagogique / 3D réaliste (même carte, même barre) */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => setGuideMode('2d')}
          aria-pressed={guideMode === '2d'}
          className={`px-6 py-3 rounded-xl text-xs font-black uppercase tracking-widest border-2 transition-all cursor-pointer ${
            guideMode === '2d'
              ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 border-[#b8860b] shadow-md'
              : 'bg-white text-slate-700 border-amber-300 hover:border-[#b8860b] hover:text-slate-950'
          }`}
        >
          🎯 Guide 2D
        </button>
        <button
          type="button"
          onClick={() => setGuideMode('3d')}
          aria-pressed={guideMode === '3d'}
          className={`px-6 py-3 rounded-xl text-xs font-black uppercase tracking-widest border-2 transition-all cursor-pointer ${
            guideMode === '3d'
              ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 border-[#b8860b] shadow-md'
              : 'bg-white text-slate-700 border-amber-300 hover:border-[#b8860b] hover:text-slate-950'
          }`}
        >
          🏔️ Guide 3D réaliste
        </button>
      </div>
      
      {/* EXPLANATORY HEADER BANNER WITH BANNER EXCELLENCE IMAGE */}
      <div className="p-6 md:p-8 rounded-3xl border border-amber-500/30 shadow-xl relative overflow-hidden flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-white">
        {/* Banner Image Background */}
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
          style={{ backgroundImage: `url(${bannerExcellenceImg})` }}
        />
        {/* Voile sombre : le texte clair reste lisible sur le marbre blanc */}
        <div className="marble-veil absolute inset-0 m-0 bg-[#0b0a08]/70 pointer-events-none" aria-hidden="true" />
        <div className="space-y-2 relative z-10">
          <div className="flex items-center gap-2">
            <span className="bg-amber-500/10 text-[#ffd700] text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-md border border-amber-400/30 backdrop-blur-xs">
              MODULE HYDROMINES
            </span>
            <span className="bg-emerald-500/10 text-emerald-300 text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-md border border-emerald-400/30 backdrop-blur-xs">
              SIMULATEUR MONTABERT T23
            </span>
          </div>
          <h2 className="text-xl md:text-2xl font-black uppercase tracking-wide text-white font-sans drop-shadow-sm">
            Guide de Forage & Implantation d'Arche ({is9m2 ? '9 m²' : '12 m²'})
          </h2>
          <p className="text-xs text-amber-100 max-w-3xl leading-relaxed drop-shadow-xs">
            Pour la mine souterraine de <strong className="text-white">HYDROMINES - SMI (Maroc)</strong>, la régularité spatiale est le premier facteur d'arrachement. 
            Ce guide interactif instruit pas-à-pas sur la séquence de perforation, les distances inter-trous critiques et la géométrie des semelles, parements et voûtes.
          </p>
        </div>

        {/* Stem (Tige) Switcher */}
        <div className="bg-slate-900/85 backdrop-blur-md p-2 rounded-xl border border-amber-500/30 flex items-center gap-2 shrink-0 relative z-10 shadow-lg">
          <span className="text-[10px] font-black text-amber-200 uppercase tracking-wider px-2">
            Longueur Tige :
          </span>
          <button
            onClick={() => { setTige('1.8m'); if (calcDepth > 1.7) setCalcDepth(1.7); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
              tige === '1.8m'
                ? 'bg-amber-500 text-slate-950 shadow-sm font-black'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            1,8 m (Volée 1,7m)
          </button>
          <button
            onClick={() => { setTige('2.4m'); setCalcDepth(2.3); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
              tige === '2.4m'
                ? 'bg-amber-500 text-slate-950 shadow-sm font-black'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            2,4 m (Volée 2,3m)
          </button>
        </div>
      </div>

      {/* VIEW SELECTOR TABS */}
      <div className="flex flex-wrap border-b border-slate-200 gap-2 sm:gap-6">
        <button
          onClick={() => setViewMode('guide')}
          className={`pb-3 font-black text-xs uppercase tracking-wider border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
            viewMode === 'guide'
              ? 'border-amber-500 text-slate-950'
              : 'border-transparent text-slate-400 hover:text-slate-700'
          }`}
        >
          <Layers className="w-4 h-4 text-amber-500" />
          1. Simulateur & Séquenceur 3D Pas-à-Pas
        </button>
        <button
          onClick={() => setViewMode('hud')}
          className={`pb-3 font-black text-xs uppercase tracking-wider border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
            viewMode === 'hud'
              ? 'border-amber-500 text-slate-950'
              : 'border-transparent text-slate-400 hover:text-slate-700'
          }`}
        >
          <Crosshair className="w-4 h-4 text-emerald-500" />
          2. Réticule HUD & Inclinomètre Visée 3D
        </button>
        <button
          onClick={() => setViewMode('specs_t23')}
          className={`pb-3 font-black text-xs uppercase tracking-wider border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
            viewMode === 'specs_t23'
              ? 'border-amber-500 text-slate-950'
              : 'border-transparent text-slate-400 hover:text-slate-700'
          }`}
        >
          <Wrench className="w-4 h-4 text-blue-500" />
          3. Fiche Montabert T23 & Taillant Ø38mm
        </button>
        <button
          onClick={() => setViewMode('compare')}
          className={`pb-3 font-black text-xs uppercase tracking-wider border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
            viewMode === 'compare'
              ? 'border-amber-500 text-slate-950'
              : 'border-transparent text-slate-400 hover:text-slate-700'
          }`}
        >
          <Compass className="w-4 h-4 text-purple-500" />
          4. Comparatif "Bon Forage" vs Déviation
        </button>
      </div>

      <AnimatePresence mode="wait">

        {/* ========================================================= */}
        {/* MODULE 1A : GUIDE INTERACTIF AVEC ROTATION ET SÉQUENCEUR */}
        {/* ========================================================= */}
        {viewMode === 'guide' && (
          <motion.div
            key="view-guide-interactive"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            className="flex flex-col space-y-6"
          >
            {/* TOP ROW: 3D VIEWPORT WITH ADVANCED GRAPHICS (Full-Width) */}
            <div className="w-full flex flex-col space-y-4">
              
              <div className={isFullscreen 
                ? "fixed inset-0 z-50 bg-slate-100 flex flex-col w-screen h-screen p-2 overflow-hidden animate-in fade-in duration-200" 
                : "bg-white border border-slate-200 rounded-3xl relative shadow-sm overflow-hidden flex flex-col h-[820px]"
              }>
                
                {/* Visual Header of Canvas */}
                <div className={`p-3.5 bg-white border-b border-slate-100 flex flex-wrap justify-between items-center gap-3 z-10 transition-opacity duration-500 ${isFullscreen && !controlsVisible ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
                  <div className="flex items-center gap-3">
                    <span className="flex h-2.5 w-2.5 relative">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500"></span>
                    </span>
                    <div>
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
                        Visualiseur 3D Mathématique Rigide
                      </h3>
                      <p className="text-[10px] text-slate-500 uppercase tracking-widest font-mono">
                        {activePhase.badge} &bull; Perforation active
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Theme Switcher : Studio Blanc / Plan Technique / Chantier 5000K */}
                    <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-[10px] font-bold">
                      <button
                        onClick={() => setCanvasTheme('studio')}
                        className={`px-2.5 py-1 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer ${
                          canvasTheme === 'studio'
                            ? 'bg-white text-slate-900 shadow-xs font-black'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                        title="Mode Studio Blanc / Gris Perle (Recommandé)"
                      >
                        <Palette className="w-3.5 h-3.5 text-amber-500" />
                        <span>Studio Blanc</span>
                      </button>

                      <button
                        onClick={() => setCanvasTheme('grid')}
                        className={`px-2.5 py-1 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer ${
                          canvasTheme === 'grid'
                            ? 'bg-white text-slate-900 shadow-xs font-black'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                        title="Mode Plan Technique / Papier Millimétré SMI"
                      >
                        <Grid3X3 className="w-3.5 h-3.5 text-blue-500" />
                        <span>Plan Technique</span>
                      </button>

                      <button
                        onClick={() => setCanvasTheme('spotlight')}
                        className={`px-2.5 py-1 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer ${
                          canvasTheme === 'spotlight'
                            ? 'bg-white text-slate-900 shadow-xs font-black'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                        title="Mode Projecteur Chantier Blanc 5000K"
                      >
                        <Sun className="w-3.5 h-3.5 text-amber-600" />
                        <span>Chantier 5000K</span>
                      </button>
                    </div>

                    {/* Audio Synth Activator */}
                    <button
                      onClick={() => {
                        initAudio();
                        setIsMuted(prev => !prev);
                      }}
                      className={`px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 text-[9px] font-black uppercase tracking-wider ${
                        !isMuted 
                          ? 'bg-amber-50 border-amber-300 text-amber-900 font-black shadow-xs' 
                          : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-800'
                      }`}
                      title={isMuted ? "Activer le son du perforateur" : "Couper le son"}
                    >
                      {isMuted ? <VolumeX className="w-3.5 h-3.5 text-slate-400" /> : <Volume2 className="w-3.5 h-3.5 text-amber-600" />}
                      {!isMuted ? 'SON ON' : 'SON OFF'}
                    </button>

                    {/* Fullscreen Toggle Button */}
                    <button
                      onClick={() => setIsFullscreen(prev => !prev)}
                      className="px-2.5 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-slate-700 transition-colors cursor-pointer flex items-center gap-1.5 text-[9px] font-black uppercase tracking-wider shadow-2xs"
                      title={isFullscreen ? "Quitter Plein Écran (Echap)" : "Plein Écran"}
                    >
                      {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-rose-600" /> : <Maximize2 className="w-3.5 h-3.5 text-slate-600" />}
                      {isFullscreen ? <span className="text-rose-600">QUITTER</span> : 'PLEIN ÉCRAN'}
                    </button>
                  </div>
                </div>

                {/* The Interactive SVG Canvas */}
                <div 
                  className="flex-1 min-h-0 relative cursor-grab active:cursor-grabbing select-none"
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                  onMouseLeave={handleMouseUp}
                  onContextMenu={(e) => e.preventDefault()}
                  id="svg-viewport-area"
                >
                  <svg 
                    className="absolute inset-0 w-full h-full"
                    viewBox="0 0 1000 880"
                    preserveAspectRatio="xMidYMid meet"
                  >
                    <defs>
                      {/* 1. STUDIO BLANC THEME GRADIENTS */}
                      <linearGradient id="studio-grad-bg" x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#ffffff" />
                        <stop offset="60%" stopColor="#f8fafc" />
                        <stop offset="100%" stopColor="#f1f5f9" />
                      </linearGradient>

                      {/* 2. PLAN TECHNIQUE PATTERN (Papier millimétré clair) */}
                      <pattern id="tech-grid-pattern-small" width="20" height="20" patternUnits="userSpaceOnUse">
                        <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e2e8f0" strokeWidth="0.5" />
                      </pattern>
                      <pattern id="tech-grid-pattern" width="100" height="100" patternUnits="userSpaceOnUse">
                        <rect width="100" height="100" fill="url(#tech-grid-pattern-small)" />
                        <path d="M 100 0 L 0 0 0 100" fill="none" stroke="#cbd5e1" strokeWidth="1" />
                      </pattern>

                      {/* 3. SPOTLIGHT 5000K GRADIENT */}
                      <radialGradient id="spotlight-grad-bg" cx="50%" cy="45%" r="65%">
                        <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
                        <stop offset="45%" stopColor="#fefce8" stopOpacity="0.85" />
                        <stop offset="80%" stopColor="#f8fafc" stopOpacity="1" />
                        <stop offset="100%" stopColor="#f1f5f9" stopOpacity="1" />
                      </radialGradient>

                      {/* ROCK MASS GRADIENTS FOR LIGHT BACKGROUND */}
                      <radialGradient id="rock-face-light" cx="50%" cy="50%" r="55%">
                        <stop offset="0%" stopColor="#f1f5f9" stopOpacity="0.9" />
                        <stop offset="70%" stopColor="#e2e8f0" stopOpacity="0.8" />
                        <stop offset="100%" stopColor="#cbd5e1" stopOpacity="0.7" />
                      </radialGradient>

                      <radialGradient id="rock-back-light" cx="50%" cy="50%" r="55%">
                        <stop offset="0%" stopColor="#e2e8f0" stopOpacity="0.6" />
                        <stop offset="100%" stopColor="#94a3b8" stopOpacity="0.4" />
                      </radialGradient>

                      {/* VIBRANT HOLE GRADIENTS FOR LIGHT BACKGROUNDS */}
                      {/* VIDE - Steel Gray */}
                      <linearGradient id="cylinder-grad-vide" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#64748b" stopOpacity="0.95" />
                        <stop offset="70%" stopColor="#475569" stopOpacity="0.8" />
                        <stop offset="100%" stopColor="#334155" stopOpacity="0.3" />
                      </linearGradient>
                      {/* CHARGE - Amber Gold */}
                      <linearGradient id="cylinder-grad-charge" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#f59e0b" stopOpacity="1" />
                        <stop offset="70%" stopColor="#d97706" stopOpacity="0.85" />
                        <stop offset="100%" stopColor="#92400e" stopOpacity="0.3" />
                      </linearGradient>
                      {/* G1 - Royal Blue */}
                      <linearGradient id="cylinder-grad-g1" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#3b82f6" stopOpacity="1" />
                        <stop offset="70%" stopColor="#2563eb" stopOpacity="0.85" />
                        <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.3" />
                      </linearGradient>
                      {/* G2 - Bright Red */}
                      <linearGradient id="cylinder-grad-g2" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#ef4444" stopOpacity="1" />
                        <stop offset="70%" stopColor="#dc2626" stopOpacity="0.85" />
                        <stop offset="100%" stopColor="#b91c1c" stopOpacity="0.3" />
                      </linearGradient>
                      {/* G3 - Cyan */}
                      <linearGradient id="cylinder-grad-g3" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#06b6d4" stopOpacity="1" />
                        <stop offset="70%" stopColor="#0891b2" stopOpacity="0.85" />
                        <stop offset="100%" stopColor="#0e7490" stopOpacity="0.3" />
                      </linearGradient>
                      {/* G4 - Orange */}
                      <linearGradient id="cylinder-grad-g4" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#f97316" stopOpacity="1" />
                        <stop offset="70%" stopColor="#ea580c" stopOpacity="0.85" />
                        <stop offset="100%" stopColor="#c2410c" stopOpacity="0.3" />
                      </linearGradient>
                      {/* RADIER - Violet */}
                      <linearGradient id="cylinder-grad-radier" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#8b5cf6" stopOpacity="1" />
                        <stop offset="70%" stopColor="#7c3aed" stopOpacity="0.85" />
                        <stop offset="100%" stopColor="#6d28d9" stopOpacity="0.3" />
                      </linearGradient>
                      {/* PAREMENT - Teal */}
                      <linearGradient id="cylinder-grad-parement" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#14b8a6" stopOpacity="1" />
                        <stop offset="70%" stopColor="#0d9488" stopOpacity="0.85" />
                        <stop offset="100%" stopColor="#0f766e" stopOpacity="0.3" />
                      </linearGradient>
                      {/* VOUTE - Rose */}
                      <linearGradient id="cylinder-grad-voute" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#f43f5e" stopOpacity="1" />
                        <stop offset="70%" stopColor="#e11d48" stopOpacity="0.85" />
                        <stop offset="100%" stopColor="#be123c" stopOpacity="0.3" />
                      </linearGradient>
                      {/* Headlamp cone */}
                      <linearGradient id="headlamp-beam" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#fef08a" stopOpacity="0.75" />
                        <stop offset="100%" stopColor="#fef08a" stopOpacity="0.0" />
                      </linearGradient>
                    </defs>

                    {/* DYNAMIC CANVAS BACKGROUND SELECTION */}
                    {canvasTheme === 'studio' && (
                      <rect width="100%" height="100%" fill="url(#studio-grad-bg)" />
                    )}
                    {canvasTheme === 'grid' && (
                      <>
                        <rect width="100%" height="100%" fill="#ffffff" />
                        <rect width="100%" height="100%" fill="url(#tech-grid-pattern)" opacity="0.65" />
                      </>
                    )}
                    {canvasTheme === 'spotlight' && (
                      <rect width="100%" height="100%" fill="url(#spotlight-grad-bg)" />
                    )}

                    {/* Grid floor representation in 3D */}
                    <g opacity="0.35" stroke="#94a3b8" strokeWidth="0.75">
                      {Array.from({ length: 9 }).map((_, i) => {
                        const xVal = galleryGeometry.xMin + i * (galleryGeometry.xMax - galleryGeometry.xMin) / 8;
                        const pStart = projectPoint(xVal, galleryGeometry.yMax, 0, angleX, angleY);
                        const pEnd = projectPoint(xVal, galleryGeometry.yMax, targetDepth, angleX, angleY);
                        return <line key={i} x1={pStart.x} y1={pStart.y} x2={pEnd.x} y2={pEnd.y} />;
                      })}
                    </g>

                    {/* Outer Front Face Gabarit Outline */}
                    <path 
                      d={`M ${projectPoint(galleryGeometry.xMin, galleryGeometry.yMax, 0, angleX, angleY).x} ${projectPoint(galleryGeometry.xMin, galleryGeometry.yMax, 0, angleX, angleY).y}
                          L ${projectPoint(galleryGeometry.xMin, galleryGeometry.yWall, 0, angleX, angleY).x} ${projectPoint(galleryGeometry.xMin, galleryGeometry.yWall, 0, angleX, angleY).y}
                          Q ${projectPoint(500, galleryGeometry.yCtrl, 0, angleX, angleY).x} ${projectPoint(500, galleryGeometry.yCtrl, 0, angleX, angleY).y}
                            ${projectPoint(galleryGeometry.xMax, galleryGeometry.yWall, 0, angleX, angleY).x} ${projectPoint(galleryGeometry.xMax, galleryGeometry.yWall, 0, angleX, angleY).y}
                          L ${projectPoint(galleryGeometry.xMax, galleryGeometry.yMax, 0, angleX, angleY).x} ${projectPoint(galleryGeometry.xMax, galleryGeometry.yMax, 0, angleX, angleY).y}
                          Z`}
                      fill="url(#rock-face-light)"
                      stroke={canvasTheme === 'grid' ? '#2563eb' : '#64748b'}
                      strokeWidth={canvasTheme === 'grid' ? "2" : "1.5"}
                      strokeDasharray={canvasTheme === 'grid' ? undefined : "4 4"}
                    />

                    {/* Back Extruded Face of Gallery (Theoretical Advance Limit) */}
                    <path 
                      d={`M ${projectPoint(galleryGeometry.xMin, galleryGeometry.yMax, targetDepth, angleX, angleY).x} ${projectPoint(galleryGeometry.xMin, galleryGeometry.yMax, targetDepth, angleX, angleY).y}
                          L ${projectPoint(galleryGeometry.xMin, galleryGeometry.yWall, targetDepth, angleX, angleY).x} ${projectPoint(galleryGeometry.xMin, galleryGeometry.yWall, targetDepth, angleX, angleY).y}
                          Q ${projectPoint(500, galleryGeometry.yCtrl, targetDepth, angleX, angleY).x} ${projectPoint(500, galleryGeometry.yCtrl, targetDepth, angleX, angleY).y}
                            ${projectPoint(galleryGeometry.xMax, galleryGeometry.yWall, targetDepth, angleX, angleY).x} ${projectPoint(galleryGeometry.xMax, galleryGeometry.yWall, targetDepth, angleX, angleY).y}
                          L ${projectPoint(galleryGeometry.xMax, galleryGeometry.yMax, targetDepth, angleX, angleY).x} ${projectPoint(galleryGeometry.xMax, galleryGeometry.yMax, targetDepth, angleX, angleY).y}
                          Z`}
                      fill="url(#rock-back-light)"
                      stroke="#94a3b8"
                      strokeWidth="1"
                    />

                    {/* ALL DRILLING HOLES (Tubes projected in the rock mass) */}
                    {drillHolesList.map((hole) => {
                      const status = getHoleDrillingStatus(hole);
                      const isDrilledOrDrilling = status === 'drilled' || status === 'drilling';

                      // Animated depth ratio for active drilling hole
                      const isDrilling = status === 'drilling';
                      const holeDepth = targetDepth * (isDrilling ? drillProgress / 100 : 1.0);

                      const pStart = projectPoint(hole.x, hole.y, 0, angleX, angleY);
                      const pEnd = projectPoint(hole.x, hole.y, holeDepth, angleX, angleY);

                      const holeVisuals = getHoleVisuals(hole.type);
                      const cylinderColor = holeVisuals.cylinder;
                      const strokeColor = holeVisuals.stroke;

                      const isHovered = hoveredHole?.id === hole.id || (selectedHole?.id === hole.id);

                      return (
                        <g 
                          key={hole.id}
                          className="transition-all cursor-pointer"
                          onMouseEnter={() => setHoveredHole(hole)}
                          onMouseLeave={() => setHoveredHole(null)}
                          onClick={() => {
                            // Find which phase contains this hole and select it
                            const holePhaseIdx = phases.findIndex(p => p.types.includes(hole.type));
                            if (holePhaseIdx >= 0) {
                              setActivePhaseIdx(holePhaseIdx);
                              const phaseHoles = drillHolesList.filter(h => phases[holePhaseIdx].types.includes(h.type));
                              const hIdx = phaseHoles.findIndex(h => h.id === hole.id);
                              if (hIdx >= 0) {
                                setActiveHoleInPhaseIdx(hIdx);
                                setDrillProgress(0);
                              }
                            }
                          }}
                        >
                          {/* Ideal normal projection guide lines (Parallélisme check) */}
                          {showParallelLines && isDrilledOrDrilling && (
                            <line 
                              x1={pStart.x} y1={pStart.y}
                              x2={projectPoint(hole.x, hole.y, targetDepth * 1.5, angleX, angleY).x}
                              y2={projectPoint(hole.x, hole.y, targetDepth * 1.5, angleX, angleY).y}
                              stroke="#64748b"
                              strokeWidth="0.6"
                              strokeDasharray="2 4"
                              strokeOpacity="0.6"
                            />
                          )}

                          {/* 3D Cylinder representation - only if drilled or drilling */}
                          {isDrilledOrDrilling && (
                            <line 
                              x1={pStart.x} y1={pStart.y}
                              x2={pEnd.x} y2={pEnd.y}
                              stroke={strokeColor}
                              strokeWidth={isHovered ? 5.5 : 2.8}
                              strokeLinecap="round"
                              opacity={isHovered ? 1.0 : 0.9}
                            />
                          )}

                          {/* Front collar ring: Solid if drilled/drilling, dashed if planned/not_drilled */}
                          <circle 
                            cx={pStart.x}
                            cy={pStart.y}
                            r={isHovered ? 5.5 : isDrilledOrDrilling ? 3.0 : 2.2}
                            fill={isDrilledOrDrilling ? holeVisuals.collar : '#ffffff'}
                            stroke={strokeColor}
                            strokeWidth={isDrilledOrDrilling ? "0.8" : "1.2"}
                            strokeDasharray={isDrilledOrDrilling ? undefined : "1.5 1"}
                            opacity={isHovered ? 1.0 : isDrilledOrDrilling ? 1.0 : 0.85}
                          />

                          {/* Réalésage : trous vides réalésés selon le gabarit (12m2_intl → Ø102mm, 9m2 → Ø76mm) */}
                          {(gabarit === '12m2_intl' || gabarit === '9m2') && hole.type === 'vide' && isDrilledOrDrilling && (
                            <circle
                              cx={pStart.x}
                              cy={pStart.y}
                              r={gabarit === '12m2_intl' ? (isHovered ? 8.5 : 6.0) : (isHovered ? 6.5 : 4.5)}
                              fill="none"
                              stroke={strokeColor}
                              strokeWidth="1"
                              strokeDasharray="2 1.5"
                              opacity="0.55"
                            />
                          )}

                          {/* Étiquette du diamètre du vide réalésé : toujours visible en 9m² (un seul vide),
                              visible au forage ou au survol en 12m² International (6 vides). Masquée quand ce
                              trou est le trou actuellement actif : l'infobulle standard affiche déjà le diamètre
                              dans son propre texte à ce moment-là, et les deux se superposeraient au même endroit. */}
                          {(gabarit === '9m2' || gabarit === '12m2_intl') && hole.type === 'vide' && isDrilledOrDrilling &&
                            (gabarit === '9m2' || status === 'drilling' || isHovered) &&
                            selectedHole?.id !== hole.id && (
                            <g pointerEvents="none">
                              <rect
                                x={pStart.x + 9}
                                y={pStart.y - 17}
                                width="46"
                                height="11"
                                rx="3"
                                fill="#ffffff"
                                stroke="#d97706"
                                strokeWidth="0.8"
                                opacity="0.95"
                              />
                              <text
                                x={pStart.x + 32}
                                y={pStart.y - 9.2}
                                textAnchor="middle"
                                fontSize="7"
                                fontWeight="800"
                                fill="#b45309"
                              >
                                {gabarit === '9m2' ? 'Ø 76 mm' : 'Ø 102 mm'}
                              </text>
                            </g>
                          )}

                          {/* Halo discret sur le trou activement en cours de forage */}
                          {status === 'drilling' && (
                            <circle
                              cx={pStart.x}
                              cy={pStart.y}
                              r="9"
                              fill="none"
                              stroke="#f59e0b"
                              strokeWidth="1.2"
                              opacity="0.7"
                              className="animate-ping"
                            />
                          )}

                          {/* Anneau de progression : se remplit de 0 à 100% pendant le forage de CE trou,
                              pour que chaque forage (vide, chargés du bouchon, groupes...) soit bien visible */}
                          {status === 'drilling' && (
                            <circle
                              cx={pStart.x}
                              cy={pStart.y}
                              r="12"
                              fill="none"
                              stroke="#f59e0b"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeDasharray="75.4"
                              strokeDashoffset={75.4 * (1 - Math.max(0, Math.min(100, drillProgress)) / 100)}
                              transform={`rotate(-90 ${pStart.x} ${pStart.y})`}
                              opacity="0.95"
                            />
                          )}

                          {/* Tiny target center dot for planned holes */}
                          {!isDrilledOrDrilling && (
                            <circle 
                              cx={pStart.x}
                              cy={pStart.y}
                              r="1.3"
                              fill={strokeColor}
                              opacity="0.9"
                            />
                          )}

                          {/* Float visual tooltip tag when hovered */}
                          {isHovered && (
                            <g transform={`translate(${pStart.x}, ${pStart.y - 12})`} className="pointer-events-none">
                              <rect 
                                x="-45" 
                                y="-6" 
                                width="90" 
                                height="12" 
                                rx="3" 
                                fill="#ffffff" 
                                stroke={strokeColor} 
                                strokeWidth="1.2" 
                                opacity="0.98"
                              />
                              <text 
                                x="0" 
                                y="2" 
                                textAnchor="middle" 
                                fill="#0f172a" 
                                fontSize="5.5" 
                                fontWeight="black" 
                                fontFamily="monospace"
                              >
                                {hole.name} • {hole.label}
                              </text>
                            </g>
                          )}
                        </g>
                      );
                    })}

                    {/* VISUAL PRIOR CAVITY REPRESENTATION (Vide créé par les tirs précédents) */}
                    {selectedHole && (() => {
                      const getPriorHolesList = (type: string, holes: HoleInfo[]): HoleInfo[] => {
                        if (type === 'charge') {
                          return holes.filter(h => h.type === 'vide');
                        }
                        if (type === 'g1') {
                          return holes.filter(h => ['vide', 'charge'].includes(h.type));
                        }
                        if (type === 'g2') {
                          return holes.filter(h => ['vide', 'charge', 'g1'].includes(h.type));
                        }
                        if (type === 'g3') {
                          return holes.filter(h => ['vide', 'charge', 'g1', 'g2'].includes(h.type));
                        }
                        if (type === 'g4') {
                          return holes.filter(h => ['vide', 'charge', 'g1', 'g2', 'g3'].includes(h.type));
                        }
                        if (['radier', 'parement', 'voute'].includes(type)) {
                          return holes.filter(h => ['vide', 'charge', 'g1', 'g2', 'g3', 'g4'].includes(h.type));
                        }
                        return [];
                      };

                      const priorHoles = getPriorHolesList(selectedHole.type, drillHolesList);
                      if (priorHoles.length === 0) return null;

                      // Find bounds of prior holes
                      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                      priorHoles.forEach(h => {
                        if (h.x < minX) minX = h.x;
                        if (h.x > maxX) maxX = h.x;
                        if (h.y < minY) minY = h.y;
                        if (h.y > maxY) maxY = h.y;
                      });

                      // We add a padding margin to represent the full cavity volume expanded around these holes
                      const padding = selectedHole.type === 'charge' ? 15 : 25;
                      const pTL = projectPoint(minX - padding, minY - padding, 0, angleX, angleY);
                      const pTR = projectPoint(maxX + padding, minY - padding, 0, angleX, angleY);
                      const pBR = projectPoint(maxX + padding, maxY + padding, 0, angleX, angleY);
                      const pBL = projectPoint(minX - padding, maxY + padding, 0, angleX, angleY);

                      // Center point for labeling
                      const centerX = (minX + maxX) / 2;
                      const centerY = (minY + maxY) / 2;
                      const pCenter = projectPoint(centerX, centerY, 0, angleX, angleY);

                      // Get cavity name based on active type
                      const getCavityLabel = (type: string) => {
                        if (type === 'charge') {
                          if (gabarit === '9m2') return "VIDE CENTRAL RÉALÉSÉ (Ø 76 mm)";
                          if (gabarit === '12m2_intl') return "VIDES CENTRAUX RÉALÉSÉS (Ø 102 mm)";
                          return "VIDES DE DILATATION (Ø 38 mm)";
                        }
                        if (type === 'g1') return "VIDE LIBÉRÉ DU BOUCHON (1er TIR)";
                        if (type === 'g2') return "CAVITÉ CUMULÉE (BOUCHON + G1)";
                        if (type === 'g3') return "CAVITÉ CUMULÉE (BOUCHON + G1 + G2)";
                        if (type === 'g4') return "CAVITÉ CUMULÉE (BOUCHON + G1 à G3)";
                        return "CAVITÉ CENTRALE D'ABATTAGE DISPONIBLE";
                      };

                      return (
                        <g id="prior-blasted-cavity" className="animate-fade-in">
                          {/* Shaded cavity polygon */}
                          <polygon 
                            points={`${pTL.x},${pTL.y} ${pTR.x},${pTR.y} ${pBR.x},${pBR.y} ${pBL.x},${pBL.y}`}
                            fill="#f59e0b"
                            fillOpacity="0.1"
                            stroke="#d97706"
                            strokeWidth="1.5"
                            strokeDasharray="4 3"
                            className="animate-pulse"
                          />

                          {/* Glowing corner indicators */}
                          <circle cx={pTL.x} cy={pTL.y} r="2.5" fill="#d97706" />
                          <circle cx={pTR.x} cy={pTR.y} r="2.5" fill="#d97706" />
                          <circle cx={pBR.x} cy={pBR.y} r="2.5" fill="#d97706" />
                          <circle cx={pBL.x} cy={pBL.y} r="2.5" fill="#d97706" />

                          {/* Cavity label tag */}
                          <g transform={`translate(${pCenter.x}, ${pCenter.y - (selectedHole.type === 'charge' ? 24 : 44)})`}>
                            <rect 
                              x="-105" 
                              y="-7" 
                              width="210" 
                              height="14" 
                              rx="4" 
                              fill="#ffffff" 
                              stroke="#d97706" 
                              strokeWidth="1" 
                              filter="drop-shadow(0 1px 2px rgba(0,0,0,0.08))"
                            />
                            <text 
                              x="0" 
                              y="2.5" 
                              textAnchor="middle" 
                              fill="#92400e" 
                              fontSize="6.5" 
                              fontWeight="black" 
                              fontFamily="monospace"
                              className="tracking-wider"
                            >
                              {getCavityLabel(selectedHole.type)}
                            </text>
                          </g>
                        </g>
                      );
                    })()}

                    {/* DYNAMIC DISTANCE DIMENSION TAGS */}
                    {selectedHole && refInfo && (() => {
                      const pStart = projectPoint(selectedHole.x, selectedHole.y, 0, angleX, angleY);
                      const pEnd = projectPoint(refInfo.refHole.x, refInfo.refHole.y, 0, angleX, angleY);
                      
                      const midX = (pStart.x + pEnd.x) / 2;
                      const midY = (pStart.y + pEnd.y) / 2;

                      return (
                        <g id="distance-measurer-laser" className="animate-fade-in">
                          {/* Dashed measurement line between collars */}
                          <line 
                            x1={pStart.x} y1={pStart.y}
                            x2={pEnd.x} y2={pEnd.y}
                            stroke="#d97706"
                            strokeWidth="1.8"
                            strokeDasharray="3 3"
                            className="animate-pulse"
                          />

                          {/* Reference collar accent ring */}
                          <circle cx={pEnd.x} cy={pEnd.y} r="7" fill="none" stroke="#d97706" strokeWidth="1.4" className="animate-ping" />

                          {/* Digital dimension tag on white pill */}
                          <g transform={`translate(${midX}, ${midY})`}>
                            <rect 
                              x="-25" 
                              y="-8" 
                              width="50" 
                              height="16" 
                              rx="5" 
                              fill="#ffffff" 
                              stroke="#d97706" 
                              strokeWidth="1.5" 
                              filter="drop-shadow(0 1px 3px rgba(0,0,0,0.1))"
                            />
                            <text 
                              x="0" 
                              y="3" 
                              textAnchor="middle" 
                              fill="#92400e" 
                              fontSize="8" 
                              fontWeight="black" 
                              fontFamily="monospace"
                            >
                              {refInfo.distCm} cm
                            </text>
                          </g>

                          {/* Dimension helper text floating */}
                          <g transform={`translate(${midX}, ${midY - 14})`}>
                            <rect 
                              x="-55" 
                              y="-6" 
                              width="110" 
                              height="11" 
                              rx="3" 
                              fill="#f8fafc" 
                              stroke="#cbd5e1" 
                              strokeWidth="0.8" 
                            />
                            <text 
                              x="0" 
                              y="2" 
                              textAnchor="middle" 
                              fill="#475569" 
                              fontSize="6" 
                              fontWeight="bold" 
                              className="uppercase tracking-widest"
                            >
                              {refInfo.label}
                            </text>
                          </g>
                        </g>
                      );
                    })()}

                    {/* MONTABERT T23 PNEUMATIC DRILL & JACKLEG */}
                    {selectedHole && (() => {
                      const pStart = projectPoint(selectedHole.x, selectedHole.y, 0, angleX, angleY);
                      const pLegBase = projectPoint(500 - 45, galleryGeometry.yMax, -1.25, angleX, angleY);
                      const pOperator = projectPoint(500 - 65, galleryGeometry.yMax - 25, -1.15, angleX, angleY);

                      const isDrilling = getHoleDrillingStatus(selectedHole) === 'drilling';
                      const drillPercentage = isDrilling ? drillProgress : 100;
                      const t23Scale = Math.max(0.8, Math.min(2.5, zoom * 1.2));

                      return (
                        <g id="montabert-t23-drill">
                          <g transform={`translate(${pStart.x}, ${pStart.y}) scale(${t23Scale}) translate(${-pStart.x}, ${-pStart.y})`}>
                            {/* 1. OPERATOR SILHOUETTE */}
                            <g opacity="0.95">
                              {/* Torso */}
                              <path
                                d={`M ${pOperator.x - 12} ${pOperator.y + 15} L ${pOperator.x + 12} ${pOperator.y + 15} L ${pOperator.x + 8} ${pOperator.y + 50} L ${pOperator.x - 8} ${pOperator.y + 50} Z`}
                                fill="#334155"
                                stroke="#1e293b"
                                strokeWidth="1.5"
                              />
                              {/* Head */}
                              <circle cx={pOperator.x} cy={pOperator.y} r="8.5" fill="#334155" />
                              {/* Safety helmet (orange) */}
                              <path
                                d={`M ${pOperator.x - 10} ${pOperator.y - 1} A 10 10 0 0 1 ${pOperator.x + 10} ${pOperator.y - 1} Z`}
                                fill="#f97316"
                                stroke="#c2410c"
                                strokeWidth="1"
                              />
                              {/* Helmet cap brim */}
                              <path
                                d={`M ${pOperator.x - 11} ${pOperator.y - 1} L ${pOperator.x + 12} ${pOperator.y - 1}`}
                                stroke="#c2410c"
                                strokeWidth="1.5"
                              />
                              {/* Helmet lamp light cone pointing to the target */}
                              <polygon
                                points={`${pOperator.x} ${pOperator.y - 3} ${pStart.x - 10} ${pStart.y - 10} ${pStart.x + 10} ${pStart.y + 10}`}
                                fill="url(#headlamp-beam)"
                                opacity="0.3"
                              />
                              {/* Arms extending to the drill handles */}
                              <path
                                d={`M ${pOperator.x - 10} ${pOperator.y + 20} Q ${(pOperator.x + pStart.x) / 2 - 15} ${(pOperator.y + pStart.y) / 2 + 10} ${pStart.x - 12} ${pStart.y + 5}`}
                                fill="none"
                                stroke="#334155"
                                strokeWidth="4"
                                strokeLinecap="round"
                              />
                            </g>

                            {/* 2. PNEUMATIC JACKLEG SUPPORT */}
                            <g>
                              {/* Outer tube */}
                              <line
                                x1={pLegBase.x} y1={pLegBase.y}
                                x2={(pLegBase.x + pStart.x) / 2} y2={(pLegBase.y + pStart.y) / 2}
                                stroke="#475569"
                                strokeWidth="4.5"
                                strokeLinecap="round"
                              />
                              {/* Inner silver rod extension */}
                              <line
                                x1={(pLegBase.x + pStart.x) / 2} y1={(pLegBase.y + pStart.y) / 2}
                                x2={pStart.x - 10} y2={pStart.y + 6}
                                stroke="#94a3b8"
                                strokeWidth="2.5"
                                strokeLinecap="round"
                              />
                              {/* Swivel bracket connector */}
                              <circle cx={pStart.x - 10} cy={pStart.y + 6} r="3" fill="#334155" />
                            </g>

                            {/* 3. PERFORATEUR MONTABERT T23 BODY */}
                            <g>
                              <rect
                                x={pStart.x - 16}
                                y={pStart.y - 5}
                                width="12"
                                height="10"
                                rx="1.5"
                                fill="#475569"
                                stroke="#334155"
                                strokeWidth="1.2"
                                transform={`rotate(${Math.atan2(pStart.y - pOperator.y, pStart.x - pOperator.x) * (180 / Math.PI)}, ${pStart.x - 10}, ${pStart.y})`}
                              />
                              {/* Air line hose connection */}
                              <path
                                d={`M ${pStart.x - 16} ${pStart.y + 2} Q ${pStart.x - 25} ${pStart.y + 12} ${pOperator.x - 5} ${pOperator.y + 40}`}
                                fill="none"
                                stroke="#0284c7"
                                strokeWidth="2"
                                strokeDasharray="1.5 1.5"
                                opacity="0.85"
                              />
                              {/* Water line hose connection */}
                              <path
                                d={`M ${pStart.x - 16} ${pStart.y - 2} Q ${pStart.x - 22} ${pStart.y - 12} ${pOperator.x - 15} ${pOperator.y + 40}`}
                                fill="none"
                                stroke="#059669"
                                strokeWidth="1.5"
                                opacity="0.85"
                              />
                            </g>

                            {/* 4. DRILL STEEL / FLEURET */}
                            <line
                              x1={pStart.x - 8} y1={pStart.y}
                              x2={pStart.x} y2={pStart.y}
                              stroke="#64748b"
                              strokeWidth="2.5"
                              strokeLinecap="round"
                            />

                            {/* Sparks contact point */}
                            {isDrilling && drillPercentage > 0 && drillPercentage < 100 && (
                              <g>
                                <circle cx={pStart.x} cy={pStart.y} r="6" fill="#f97316" className="animate-ping" opacity="0.8" />
                                <circle cx={pStart.x} cy={pStart.y} r="2.5" fill="#fef08a" />
                                {Array.from({ length: 4 }).map((_, i) => {
                                  const angle = (i * Math.PI) / 2 + (Date.now() / 150);
                                  const sx = pStart.x + Math.cos(angle) * 8;
                                  const sy = pStart.y + Math.sin(angle) * 8;
                                  return (
                                    <line
                                      key={i}
                                      x1={pStart.x} y1={pStart.y}
                                      x2={sx} y2={sy}
                                      stroke="#ea580c"
                                      strokeWidth="1.2"
                                    />
                                  );
                                })}
                              </g>
                            )}
                          </g>
                        </g>
                      );
                    })()}
                  </svg>

                  {/* Drag-to-rotate guide label */}
                  <div className="absolute bottom-4 left-4 text-[9px] font-mono text-slate-600 uppercase tracking-widest bg-white/95 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-200 pointer-events-none flex flex-col gap-0.5 shadow-xs">
                    <span>🖱️ {dragMode === 'rotate' ? "Glisser pour pivoter l'arche (3D)" : "Glisser pour déplacer le schéma"}</span>
                    <span className="text-[8px] text-slate-500 lowercase font-normal">clic droit ou Shift+glisser pour déplacer</span>
                  </div>

                  {/* Visual legends panel (Clean White Frosted Card) */}
                  <div className="absolute top-4 right-4 bg-white/95 border border-slate-200 rounded-2xl p-3 space-y-1.5 z-10 text-[9px] pointer-events-none shadow-md backdrop-blur-md w-[160px]">
                    <span className="font-black uppercase tracking-wider text-slate-900 block pb-1 border-b border-slate-100">Légende Volée (3D)</span>
                    
                    {/* Primary empty central void */}
                    <div className="flex items-center gap-2.5">
                      <span className="w-3 h-2 bg-[#64748b] rounded-xs shadow-2xs"></span>
                      <span className="text-slate-800 font-bold">Vide de décharge (V)</span>
                    </div>

                    {/* Charged initial cut hole */}
                    <div className="flex items-center gap-2.5">
                      <span className="w-3 h-2 bg-[#f59e0b] rounded-xs shadow-2xs"></span>
                      <span className="text-slate-800 font-bold">Trou Bouchon (0)</span>
                    </div>

                    {/* Concentric expanders (g1-g4) */}
                    <div className="space-y-1 pt-1.5 border-t border-slate-100">
                      <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Élargisseurs</span>
                      <div className="flex items-center gap-2.5">
                        <span className="w-3 h-2 bg-[#3b82f6] rounded-xs shadow-2xs"></span>
                        <span className="text-slate-800 font-bold">Étape 2 : G1</span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="w-3 h-2 bg-[#ef4444] rounded-xs shadow-2xs"></span>
                        <span className="text-slate-800 font-bold">Étape 3 : G2</span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="w-3 h-2 bg-[#06b6d4] rounded-xs shadow-2xs"></span>
                        <span className="text-slate-800 font-bold">Étape 4 : G3</span>
                      </div>
                      {drillHolesList.some(h => h.type === 'g4') && (
                        <div className="flex items-center gap-2.5">
                          <span className="w-3 h-2 bg-[#f97316] rounded-xs shadow-2xs"></span>
                          <span className="text-slate-800 font-bold">Étape 5 : G4</span>
                        </div>
                      )}
                    </div>

                    {/* Trim & Contour final cutting holes */}
                    <div className="space-y-1 pt-1.5 border-t border-slate-100">
                      <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Gabarit Contour</span>
                      <div className="flex items-center gap-2.5">
                        <span className="w-3 h-2 bg-[#f43f5e] rounded-xs shadow-2xs"></span>
                        <span className="text-slate-800 font-bold">Voûte (Arche)</span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="w-3 h-2 bg-[#14b8a6] rounded-xs shadow-2xs"></span>
                        <span className="text-slate-800 font-bold">Parements (Murs)</span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="w-3 h-2 bg-[#8b5cf6] rounded-xs shadow-2xs"></span>
                        <span className="text-slate-800 font-bold">Radier (Sol)</span>
                      </div>
                    </div>
                  </div>

                  {/* Carnet de Cotes — panneau cumulatif des distances déjà enseignées */}
                  <div className="absolute bottom-4 right-4 bg-white/95 border border-amber-300 rounded-2xl p-3 space-y-1.5 z-10 text-[9px] pointer-events-none shadow-md backdrop-blur-md w-[190px] font-mono">
                    <span className="font-black uppercase tracking-wider text-amber-900 block pb-1 border-b border-amber-200">
                      📏 Carnet de Cotes
                    </span>
                    {phases.map((phase, pIdx) => {
                      const dist = getPhaseDistances(gabarit)[phase.id];
                      if (!dist) return null;
                      const isDone = pIdx < activePhaseIdx;
                      const isCurrent = pIdx === activePhaseIdx;
                      return (
                        <div
                          key={phase.id}
                          className={`flex items-center justify-between gap-2 ${
                            isDone ? 'text-emerald-700' : isCurrent ? 'text-amber-700 font-black' : 'text-slate-300'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <span>{isDone ? '✓' : isCurrent ? '→' : '·'}</span>
                            <span className="truncate">{dist.label}</span>
                          </span>
                          <span>{isDone || isCurrent ? `${dist.distCm}cm` : '—'}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Canvas Zoom & Rotation actions bar */}
                <div className={`p-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 z-10 transition-opacity duration-500 ${isFullscreen && !controlsVisible ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
                  
                  {/* Left: Zoom & Auto-Rotation & Interaction Tools */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() => setZoom((prev) => Math.min(1.8, prev + 0.1))}
                      className="p-2 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl text-slate-700 cursor-pointer shadow-2xs transition-colors"
                      title="Zoom Avant"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setZoom((prev) => Math.max(0.5, prev - 0.1))}
                      className="p-2 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl text-slate-700 cursor-pointer shadow-2xs transition-colors"
                      title="Zoom Arrière"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setIsRotating(!isRotating)}
                      className={`px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-wider cursor-pointer transition-all border shadow-2xs ${
                        isRotating 
                          ? 'bg-amber-500 text-slate-950 border-amber-500 font-black' 
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                      title="Auto-rotation de l'arche"
                    >
                      {isRotating ? '🔄 ROTATION ON' : '🔄 ROTATION OFF'}
                    </button>

                    {/* Drag Mode Selector */}
                    <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
                      <button
                        onClick={() => setDragMode('rotate')}
                        className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider transition-colors cursor-pointer flex items-center gap-1 ${
                          dragMode === 'rotate' 
                            ? 'bg-amber-500 text-slate-950 font-black shadow-xs' 
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                        title="Faire glisser pour pivoter en 3D"
                      >
                        <Compass className="w-3 h-3" />
                        Pivoter
                      </button>
                      <button
                        onClick={() => setDragMode('pan')}
                        className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider transition-colors cursor-pointer flex items-center gap-1 ${
                          dragMode === 'pan' 
                            ? 'bg-amber-500 text-slate-950 font-black shadow-xs' 
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                        title="Faire glisser pour déplacer (Pan / Translation)"
                      >
                        <Move className="w-3 h-3" />
                        Déplacer
                      </button>
                    </div>

                    {(panX !== 0 || panY !== 0) && (
                      <button
                        onClick={() => {
                          setPanX(0);
                          setPanY(0);
                        }}
                        className="px-2.5 py-2 bg-white hover:bg-slate-100 text-rose-600 border border-slate-200 rounded-xl text-[9px] font-black uppercase tracking-wider cursor-pointer transition-colors shadow-2xs"
                        title="Réinitialiser la position au centre"
                      >
                        Recentrer
                      </button>
                    )}
                  </div>

                  {/* Center: SEQUENCER PLAYBACK ACTION BUTTONS (PAUSE, LECTURE, ÉTAPE) */}
                  <div className="flex items-center gap-1.5 bg-white p-1 rounded-2xl border border-slate-200 shadow-2xs">
                    <button
                      onClick={handlePrevHole}
                      className="p-2 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-xl cursor-pointer transition-colors"
                      title="Étape Précédente (Trou Précédent)"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => setIsPlaying(!isPlaying)}
                      className={`px-4 py-2 rounded-xl flex items-center gap-1.5 transition-all text-[10px] font-black uppercase tracking-widest cursor-pointer shadow-xs ${
                        isPlaying 
                          ? 'bg-rose-500 hover:bg-rose-600 text-white shadow-rose-900/10' 
                          : 'bg-amber-500 hover:bg-amber-400 text-slate-950 font-black shadow-amber-500/10'
                      }`}
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {isPlaying ? "PAUSE" : "LECTURE"}
                    </button>

                    <button
                      onClick={handleNextHole}
                      className="p-2 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-xl cursor-pointer transition-colors"
                      title="Étape Suivante (Trou Suivant)"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Speed Control: -1, Normal, x1, x2, x3 */}
                  <div className="flex items-center gap-1 bg-white p-1 rounded-2xl border border-slate-200 shadow-2xs">
                    {([
                      { key: 'x-slow', label: '−1' },
                      { key: 'normal', label: 'Normal' },
                      { key: 'x1', label: '×2' },
                      { key: 'x2', label: '×4' },
                      { key: 'x3', label: '×8' },
                    ] as const).map((s) => (
                      <button
                        key={s.key}
                        onClick={() => setAnimationSpeed(s.key)}
                        title={
                          s.key === 'x-slow' ? 'Ralenti : mode formation détaillé' :
                          s.key === 'normal' ? 'Vitesse normale' :
                          s.key === 'x1' ? 'Accélérer 1' :
                          s.key === 'x2' ? 'Accélérer 2' :
                          'Accélérer 3 : vue d\'ensemble rapide'
                        }
                        className={`px-2.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wide cursor-pointer transition-colors ${
                          animationSpeed === s.key
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-50 hover:bg-slate-100 text-slate-600'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>

                  {/* Right: Camera Orientation Presets */}
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => {
                        setAngleX(0);
                        setAngleY(0);
                        setZoom(1.45);
                        setPanX(0);
                        setPanY(0);
                        setIsRotating(false);
                      }}
                      className={`px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-wider cursor-pointer border transition-all shadow-2xs ${
                        angleX === 0 && angleY === 0 && !isRotating
                          ? 'bg-amber-500 text-slate-950 border-amber-500 font-black'
                          : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                      title="Profil Face par Défaut"
                    >
                      PROFIL FACE (DÉFAUT)
                    </button>
                    <button
                      onClick={() => {
                        setAngleX(18);
                        setAngleY(-25);
                        setZoom(1.45);
                        setPanX(0);
                        setPanY(0);
                        setIsRotating(false);
                      }}
                      className={`px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-wider cursor-pointer border transition-all shadow-2xs ${
                        angleX === 18 && angleY === -25
                          ? 'bg-amber-500 text-slate-950 border-amber-500 font-black'
                          : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                      title="Perspective 3D Inclinée"
                    >
                      PERSPECTIVE 3D
                    </button>
                  </div>

                </div>
              </div>
              
              {/* PHASES STEPPER BAR */}
              <div className={`bg-white border border-slate-200 shadow-sm transition-opacity duration-500 ${
                isFullscreen
                  ? `fixed bottom-4 left-4 right-4 z-[60] rounded-3xl p-4 space-y-3 ${!controlsVisible ? 'opacity-0 pointer-events-none' : 'opacity-100'}`
                  : 'rounded-3xl p-4 space-y-3'
              }`}>
                <h4 className="text-[11px] font-black uppercase text-amber-600 tracking-widest flex items-center gap-2">
                  <Layers className="w-4 h-4 text-amber-500" />
                  Phases d'Implantation de la Volée
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {phases.map((phase, idx) => {
                    const isActive = activePhaseIdx === idx;
                    return (
                      <button
                        key={phase.id}
                        onClick={() => setActivePhaseIdx(idx)}
                        className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between h-20 shadow-2xs ${
                          isActive 
                            ? 'bg-amber-50 border-amber-400 text-slate-900 font-black ring-2 ring-amber-400/25' 
                            : 'bg-slate-50/70 border-slate-200 text-slate-600 hover:bg-white hover:border-slate-300'
                        }`}
                      >
                        <span className={`text-[9px] font-black uppercase tracking-wider ${isActive ? 'text-amber-700' : 'text-slate-400'}`}>
                          Phase {idx + 1}
                        </span>
                        <span className="text-xs font-black truncate text-slate-900 mt-1 leading-tight">
                          {phase.title.split(' (')[0]}
                        </span>
                        <span className="text-[9px] font-mono text-slate-500 truncate mt-0.5 font-bold">
                          {activePhaseIdx > idx ? 'FORÉ ✓' : isActive ? 'FORAGE EN COURS' : 'EN ATTENTE'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

            </div>

            {/* BOTTOM PANEL: POSTE DE FORAGE ET DIRECTIVES TECHNIQUES */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch w-full">
              
              {/* PUPITRE DU MINEUR FOREUR (7 cols) */}
              <div className="lg:col-span-7 flex flex-col">
                <div className="bg-white border border-slate-200 rounded-3xl p-5 space-y-4 shadow-sm h-full flex flex-col justify-between">
                
                <div className="border-b border-slate-100 pb-3 flex justify-between items-center">
                  <div>
                    <span className="text-[9px] font-black text-amber-600 uppercase tracking-widest block">
                      PERFORATEUR PNEUMATIQUE MONTABERT T23
                    </span>
                    <h3 className="text-sm font-black uppercase tracking-wide text-slate-900 font-mono">
                      Pupitre de Commande Perforation (Geste Mineur)
                    </h3>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="bg-slate-50 border border-slate-200 text-xs font-mono font-black text-emerald-700 px-2.5 py-1 rounded-lg">
                      {activeHoleInPhaseIdx + 1} / {activePhaseHoles.length} TROUS (PHASE)
                    </span>
                    <span className="bg-amber-50 border border-amber-200 text-[10px] font-mono font-black text-amber-700 px-2.5 py-1 rounded-lg">
                      {globalHoleIndex} / {globalHoleTotal} TROUS FORÉS AU TOTAL
                    </span>
                  </div>
                </div>

                {/* HOLE-BY-HOLE STEPPER SELECTOR (Trou par Trou) */}
                <div className="space-y-2">
                  <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block">
                    Séquence Trou par Trou :
                  </span>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto bg-slate-50 p-2 rounded-2xl border border-slate-200">
                    {activePhaseHoles.map((hole, hIdx) => {
                      const isHoleSelected = activeHoleInPhaseIdx === hIdx;
                      const status = getHoleDrillingStatus(hole);
                      
                      return (
                        <button
                          key={hole.id}
                          onClick={() => selectHoleManually(hIdx)}
                          className={`w-7 h-7 rounded-lg font-mono text-[10px] font-black flex items-center justify-center transition-all cursor-pointer border ${
                            isHoleSelected
                              ? 'bg-amber-400 text-slate-950 font-black border-amber-500 scale-110 shadow-md ring-4 ring-amber-500/25'
                              : status === 'drilled'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300 font-extrabold'
                              : 'bg-white hover:bg-slate-100 text-slate-400 border-slate-200'
                          }`}
                          title={hole.name}
                        >
                          {hole.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* SEQUENCER PLAYBACK ACTION BUTTONS */}
                <div className="grid grid-cols-4 gap-2">
                  <button
                    onClick={handlePrevHole}
                    className="py-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 rounded-xl flex items-center justify-center transition-all cursor-pointer shadow-xs"
                    title="Trou Précédent"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => setIsPlaying(!isPlaying)}
                    className={`col-span-2 py-2.5 rounded-xl flex items-center justify-center gap-2 transition-all text-xs font-black uppercase tracking-widest cursor-pointer shadow-xs ${
                      isPlaying 
                        ? 'bg-rose-500 hover:bg-rose-600 text-white shadow-rose-900/10' 
                        : 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-500/10 font-black'
                    }`}
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 font-black" />}
                    {isPlaying ? "PAUSE" : "AUTO PLAY"}
                  </button>

                  <button
                    onClick={handleNextHole}
                    className="py-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 rounded-xl flex items-center justify-center transition-all cursor-pointer shadow-xs"
                    title="Trou Suivant"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* DRILLING METRICS GAUGES */}
                {selectedHole && (
                  <div className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                    
                    {/* Active hole identification */}
                    <div className="flex justify-between items-start border-b border-slate-200 pb-2.5">
                      <div>
                        <span className="text-[8px] font-bold text-slate-500 uppercase tracking-widest block">FORAGE EN COURS</span>
                        <h4 
                          className="text-xs font-black font-mono leading-relaxed uppercase text-slate-900"
                        >
                          {selectedHole.name}
                        </h4>
                      </div>
                      <span className={`text-[9px] font-black uppercase px-2.5 py-1 rounded-md border ${getHoleVisuals(selectedHole.type).badgeClass}`}>
                        {getHoleVisuals(selectedHole.type).text}
                      </span>
                    </div>

                    {/* Progress Bar of Drill Depth */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[9px] font-bold text-slate-500 uppercase">
                        <span>Pénétration Tige ({tige})</span>
                        <span className="font-mono text-slate-900 font-black">
                          {((drillProgress / 100) * targetDepth).toFixed(2)} m / {targetDepth} m ({Math.round(drillProgress)}%)
                        </span>
                      </div>
                      <div className="w-full bg-slate-200 border border-slate-300 rounded-full h-3 overflow-hidden">
                        <div 
                          className="h-full bg-gradient-to-r from-amber-500 via-yellow-400 to-emerald-500 transition-all duration-75 relative"
                          style={{ width: `${drillProgress}%` }}
                        >
                          <div className="absolute right-0 top-0 bottom-0 w-1 bg-white animate-pulse" />
                        </div>
                      </div>
                    </div>

                    {/* Drill variables table */}
                    <div className="grid grid-cols-2 gap-2 text-center pt-1.5">
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                        <span className="text-[8px] text-slate-500 block uppercase font-bold">Diamètre Taillant</span>
                        <span className="text-xs font-black text-slate-900 font-mono">
                          38 mm (T23)
                        </span>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                        <span className="text-[8px] text-slate-500 block uppercase font-bold">Inclinaison Guide</span>
                        <span className="text-xs font-black text-emerald-700 font-mono">90,0° (Parfait)</span>
                      </div>
                    </div>

                    {/* Educational explanation card (La clé pour un nouveau mineur!) */}
                    <div className="bg-white p-3 rounded-xl border border-slate-200 text-xs leading-relaxed text-slate-700 shadow-2xs">
                      <p className="font-black text-slate-900 flex items-center gap-1 uppercase text-[10px] mb-1">
                        <Info className="w-3.5 h-3.5 text-amber-500" /> Note Opérateur :
                      </p>
                      <p className="text-[11.5px] leading-normal font-medium text-slate-600">
                        {selectedHole.desc}
                        {refInfo && ` Foré à une distance critique de précisément ${refInfo.distCm} cm pour garantir le volume de décompression adéquat.`}
                      </p>
                    </div>

                  </div>
                )}

                </div>
              </div>

              {/* TECHNICAL MANUAL ADVICE (5 cols) */}
              <div className="lg:col-span-5 flex flex-col">
                <div className="bg-white border border-slate-200 rounded-3xl p-5 space-y-4 shadow-sm text-slate-800 h-full flex flex-col">
                <div className="border-b border-slate-100 pb-2 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-900">
                    Les Directives d'Arrachement (SMI)
                  </h4>
                </div>

                <div className="space-y-2.5 text-xs text-slate-600 leading-normal">
                  <p className="font-medium text-[11.5px] leading-relaxed">
                    Le perforateur de galerie d'Imiter doit assurer que <strong>l'écartement (E)</strong> et la <strong>banquette (W)</strong> soient strictement parallèles. Tout dérapage angulaire crée un pont rocheux infranchissable en fond de volée.
                  </p>
                  
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 font-mono text-[10.5px] text-slate-700 space-y-1">
                    <div className="flex justify-between">
                      <span>• Bouchon au vide central :</span>
                      <strong className="text-slate-900">15 cm constants (SMI)</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>• Élargisseurs (G1 à G4) :</span>
                      <strong className="text-slate-900">30 cm à 75 cm progressifs</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>• Spacing de Découpe (Voûte) :</span>
                      <strong className="text-purple-700">50 cm constants</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>• Spacing de Découpe (Parements) :</span>
                      <strong className="text-purple-700">60 cm constants</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>• Spacing de Découpe (Radier) :</span>
                      <strong className="text-slate-900">70 cm constants</strong>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          </motion.div>
        )}

        {/* ========================================================= */}
        {/* MODULE 2 : RÉTICULE HUD & INCLINOMÈTRE DE VISÉE 3D       */}
        {/* ========================================================= */}
        {viewMode === 'hud' && (
          <motion.div
            key="view-hud-inclinometer"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            className="space-y-6"
          >
            {/* Guide Pédagogique Ultra Simple en Haut */}
            <div className="bg-gradient-to-r from-amber-50 via-white to-blue-50 border border-amber-200 rounded-3xl p-5 shadow-sm space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center font-black shrink-0 shadow-sm">
                  💡
                </div>
                <div>
                  <h3 className="text-sm font-black uppercase text-slate-900 tracking-wider">
                    L'Astuce Simple du Mineur : "L'Effet Lampe Torche"
                  </h3>
                  <p className="text-xs text-slate-600 font-medium">
                    Une déviation de seulement <strong className="text-amber-700">1° à l'entrée</strong> décale le fond du trou de <strong className="text-amber-700">4 à 5 cm</strong> au bout des 2,20 m de tige !
                  </p>
                </div>
              </div>

              {/* 3 Règles d'Or Visuelles Rapides */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 font-black text-xs flex items-center justify-center shrink-0">
                    🎯
                  </div>
                  <div className="text-xs">
                    <strong className="text-slate-900 block font-black">1. Bouchon (Centre)</strong>
                    <span className="text-slate-500 text-[11px]">Tout droit à 90° (parallèle absolu)</span>
                  </div>
                </div>

                <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-800 font-black text-xs flex items-center justify-center shrink-0">
                    ⬇️
                  </div>
                  <div className="text-xs">
                    <strong className="text-slate-900 block font-black">2. Radier (Sol)</strong>
                    <span className="text-slate-500 text-[11px]">Piquer vers le bas (-2,5°)</span>
                  </div>
                </div>

                <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-purple-100 text-purple-800 font-black text-xs flex items-center justify-center shrink-0">
                    ↗️
                  </div>
                  <div className="text-xs">
                    <strong className="text-slate-900 block font-black">3. Voûte & Murs</strong>
                    <span className="text-slate-500 text-[11px]">Ouvrir vers l'extérieur (+3,5° / +4°)</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Top Selector: Hole Picker for Target Alignment */}
            <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-100 border border-emerald-300 flex items-center justify-center text-emerald-700">
                    <Crosshair className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-wider text-slate-900 font-mono">
                      HUD de Guidage Angulaire & Mire Laser (Montabert T23)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Cliquez sur un trou pour afficher son inclinaison obligatoire et le geste à faire avec la béquille
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
                  <span className="text-xs font-bold text-slate-500 uppercase font-mono">Taillant Imiter :</span>
                  <span className="text-xs font-black text-slate-900 font-mono">Ø 38 mm (Bouton Carbure)</span>
                </div>
              </div>

              {/* Hole category badges quick switcher */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block">
                  Choisir le trou à viser au front :
                </span>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto bg-slate-50 p-2.5 rounded-2xl border border-slate-200">
                  {drillHolesList.map((hole, idx) => {
                    const isHoleSelected = selectedHole?.id === hole.id;
                    const visuals = getHoleVisuals(hole.type);

                    return (
                      <button
                        key={hole.id}
                        onClick={() => {
                          const pIdx = phases.findIndex(p => p.types.includes(hole.type));
                          if (pIdx >= 0) {
                            setActivePhaseIdx(pIdx);
                            const phaseHoles = drillHolesList.filter(h => phases[pIdx].types.includes(h.type));
                            const hIdx = phaseHoles.findIndex(h => h.id === hole.id);
                            if (hIdx >= 0) setActiveHoleInPhaseIdx(hIdx);
                          }
                        }}
                        className={`px-2.5 py-1.5 rounded-xl font-mono text-[10px] font-black flex items-center gap-1.5 transition-all cursor-pointer border ${
                          isHoleSelected
                            ? 'bg-amber-400 text-slate-950 font-black border-amber-500 shadow-md ring-2 ring-amber-500/30'
                            : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200 shadow-2xs'
                        }`}
                      >
                        <span 
                          className="w-2.5 h-2.5 rounded-full shrink-0" 
                          style={{ backgroundColor: visuals.stroke }} 
                        />
                        <span>{hole.label}</span>
                        <span className="text-[9px] opacity-70 font-sans truncate max-w-[90px]">{hole.name.split(' - ')[1] || hole.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Main Interactive HUD Grid */}
            {selectedHole && (() => {
              const specs = getHoleDrillingSpecs(selectedHole);
              const visuals = getHoleVisuals(selectedHole.type);
              
              // Effective angles with user simulated deviation
              const effectivePitch = specs.pitchAngle + hudSimulatedDeviation;
              const isDeviationCritical = Math.abs(hudSimulatedDeviation) > specs.toleranceDeg;
              const isDeviationFatal = Math.abs(hudSimulatedDeviation) > 3.0;

              // Culot generated in cm at bottom of hole: length * tan(deviation) * 100
              const driftAtBottomCm = Math.round(targetDepth * Math.tan(Math.abs(hudSimulatedDeviation) * (Math.PI / 180)) * 100);

              // Estimated mineral and financial loss
              const estimatedLossTonnes = (driftAtBottomCm > 5 ? (driftAtBottomCm * 0.08).toFixed(1) : "0.0");
              const estimatedLossDH = (driftAtBottomCm > 5 ? Math.round(driftAtBottomCm * 35) : 0);

              return (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                  
                  {/* LEFT: 3D HUD RETICLE VIEWFINDER (7 cols) - Bright White / Crisp Theme */}
                  <div className="lg:col-span-7 bg-white border border-slate-200 rounded-3xl p-6 relative overflow-hidden shadow-sm flex flex-col justify-between min-h-[460px]">
                    
                    {/* Reticle Top Info Header */}
                    <div className="flex justify-between items-center z-10 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                        <span className="text-xs font-black uppercase text-slate-800 tracking-wider">
                          VISEUR DE POSITION &bull; FRONT DE TAILLE
                        </span>
                      </div>
                      <span className="text-xs font-mono font-black text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200">
                        CIBLE ID: {selectedHole.id.toUpperCase()} ({selectedHole.label})
                      </span>
                    </div>

                    {/* HUD Central Reticle Graphic on Clean Light Background */}
                    <div className="relative w-full h-[280px] flex items-center justify-center my-2 bg-slate-50/80 rounded-2xl border border-slate-100">
                      <svg className="w-full h-full" viewBox="-150 -150 300 300">
                        <defs>
                          <radialGradient id="hud-glow-light" cx="0" cy="0" r="100%">
                            <stop offset="0%" stopColor="#10b981" stopOpacity="0.08" />
                            <stop offset="70%" stopColor="#10b981" stopOpacity="0.02" />
                            <stop offset="100%" stopColor="#f8fafc" stopOpacity="0" />
                          </radialGradient>
                        </defs>

                        {/* Background Glow */}
                        <circle cx="0" cy="0" r="130" fill="url(#hud-glow-light)" />

                        {/* Outer Compass Degree Ring */}
                        <circle cx="0" cy="0" r="120" fill="none" stroke="#cbd5e1" strokeWidth="1.5" />
                        <circle cx="0" cy="0" r="128" fill="none" stroke="#94a3b8" strokeWidth="0.8" strokeDasharray="3 6" />

                        {/* Ticks around circumference */}
                        {Array.from({ length: 24 }).map((_, i) => {
                          const angle = (i * 15 * Math.PI) / 180;
                          const r1 = 112;
                          const r2 = 120;
                          return (
                            <line
                              key={i}
                              x1={Math.cos(angle) * r1}
                              y1={Math.sin(angle) * r1}
                              x2={Math.cos(angle) * r2}
                              y2={Math.sin(angle) * r2}
                              stroke={i % 6 === 0 ? "#059669" : "#94a3b8"}
                              strokeWidth={i % 6 === 0 ? 2 : 1}
                            />
                          );
                        })}

                        {/* Tolerance Zone Circle */}
                        <circle 
                          cx="0" 
                          cy="0" 
                          r={specs.toleranceDeg * 18} 
                          fill={isDeviationCritical ? "rgba(239, 68, 68, 0.1)" : "rgba(16, 185, 129, 0.15)"} 
                          stroke={isDeviationCritical ? "#ef4444" : "#10b981"} 
                          strokeWidth="1.5" 
                          strokeDasharray="4 2"
                        />

                        {/* Axis Crosshairs */}
                        <line x1="-135" y1="0" x2="135" y2="0" stroke="#cbd5e1" strokeWidth="1" strokeDasharray="4 4" />
                        <line x1="0" y1="-135" x2="0" y2="135" stroke="#cbd5e1" strokeWidth="1" strokeDasharray="4 4" />

                        {/* Distance rings */}
                        <circle cx="0" cy="0" r="40" fill="none" stroke="#e2e8f0" strokeWidth="1" />
                        <circle cx="0" cy="0" r="80" fill="none" stroke="#e2e8f0" strokeWidth="1" />

                        {/* Theoretical Target Center (Diamond) */}
                        <g transform={`translate(${specs.yawAngle * 10}, ${-specs.pitchAngle * 10})`}>
                          <polygon 
                            points="0,-8 8,0 0,8 -8,0" 
                            fill="#fef3c7" 
                            stroke="#d97706" 
                            strokeWidth="2" 
                          />
                          <circle cx="0" cy="0" r="2" fill="#d97706" />
                          <text 
                            x="12" 
                            y="-4" 
                            fill="#b45309" 
                            fontSize="8.5" 
                            fontFamily="sans-serif" 
                            fontWeight="bold"
                          >
                            CIBLE PARFAITE ({specs.pitchAngle > 0 ? `+${specs.pitchAngle}` : specs.pitchAngle}°)
                          </text>
                        </g>

                        {/* Actual Montabert T23 Laser Crosshair Position with simulated deviation */}
                        <g 
                          transform={`translate(${specs.yawAngle * 10}, ${-(effectivePitch) * 10})`}
                          className="transition-transform duration-100"
                        >
                          {/* Outer Reticle Ring */}
                          <circle 
                            cx="0" 
                            cy="0" 
                            r="16" 
                            fill="none" 
                            stroke={isDeviationFatal ? "#dc2626" : isDeviationCritical ? "#ea580c" : "#059669"} 
                            strokeWidth="2.5" 
                          />
                          {/* Inner Dot */}
                          <circle 
                            cx="0" 
                            cy="0" 
                            r="3" 
                            fill={isDeviationFatal ? "#dc2626" : isDeviationCritical ? "#ea580c" : "#059669"} 
                          />
                          {/* Horizontal Crossbars */}
                          <line 
                            x1="-24" y1="0" x2="-16" y2="0" 
                            stroke={isDeviationFatal ? "#dc2626" : isDeviationCritical ? "#ea580c" : "#059669"} 
                            strokeWidth="2.5" 
                          />
                          <line 
                            x1="16" y1="0" x2="24" y2="0" 
                            stroke={isDeviationFatal ? "#dc2626" : isDeviationCritical ? "#ea580c" : "#059669"} 
                            strokeWidth="2.5" 
                          />
                          {/* Vertical Crossbars */}
                          <line 
                            x1="0" y1="-24" x2="0" y2="-16" 
                            stroke={isDeviationFatal ? "#dc2626" : isDeviationCritical ? "#ea580c" : "#059669"} 
                            strokeWidth="2.5" 
                          />
                          <line 
                            x1="0" y1="16" x2="0" y2="24" 
                            stroke={isDeviationFatal ? "#dc2626" : isDeviationCritical ? "#ea580c" : "#059669"} 
                            strokeWidth="2.5" 
                          />

                          {/* Laser Beam ping indicator */}
                          {!isDeviationCritical && (
                            <circle cx="0" cy="0" r="28" fill="none" stroke="#10b981" strokeWidth="1.5" className="animate-ping" opacity="0.6" />
                          )}
                        </g>

                        {/* Angle readouts on canvas */}
                        <text x="-140" y="-125" fill="#475569" fontSize="8.5" fontFamily="monospace" fontWeight="bold">INCLINAISON : {effectivePitch.toFixed(1)}°</text>
                        <text x="-140" y="-112" fill="#64748b" fontSize="8" fontFamily="monospace">AZIMUT : {specs.yawAngle.toFixed(1)}°</text>
                        <text x="65" y="-125" fill="#64748b" fontSize="8" fontFamily="monospace">TOLÉRANCE : ±{specs.toleranceDeg.toFixed(1)}°</text>
                        <text x="65" y="-112" fill={isDeviationCritical ? "#dc2626" : "#059669"} fontSize="8.5" fontFamily="monospace" fontWeight="bold">
                          {isDeviationCritical ? "⚠️ HORS GABARIT" : "✓ ALIGNÉ (PARFAIT)"}
                        </text>
                      </svg>
                    </div>

                    {/* Bottom Live Deviation Simulator Controller */}
                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2 z-10">
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                          <Sliders className="w-3.5 h-3.5 text-amber-600" />
                          Testez avec le curseur : "Et si le mineur dévie sa main ?"
                        </span>
                        <span className={`font-mono font-black text-xs px-2 py-0.5 rounded-md ${
                          isDeviationFatal 
                            ? 'bg-red-100 text-red-700 border border-red-300' 
                            : isDeviationCritical 
                            ? 'bg-orange-100 text-orange-700 border border-orange-300' 
                            : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        }`}>
                          Décalage : {hudSimulatedDeviation > 0 ? `+${hudSimulatedDeviation.toFixed(1)}°` : `${hudSimulatedDeviation.toFixed(1)}°`}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-[10px] font-mono text-slate-400 font-bold">-5,0° (Trop bas)</span>
                        <input
                          type="range"
                          min="-5.0"
                          max="5.0"
                          step="0.1"
                          value={hudSimulatedDeviation}
                          onChange={(e) => setHudSimulatedDeviation(Number(e.target.value))}
                          className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-amber-500"
                        />
                        <span className="text-[10px] font-mono text-slate-400 font-bold">+5,0° (Trop haut)</span>
                        <button
                          onClick={() => setHudSimulatedDeviation(0)}
                          className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-[10px] font-black uppercase text-slate-950 rounded-lg transition-colors cursor-pointer shadow-xs"
                        >
                          Remettre à Zéro
                        </button>
                      </div>
                    </div>

                  </div>

                  {/* RIGHT: SIMPLE DRILLING SPECIFICATIONS & GESTURAL GUIDE (5 cols) */}
                  <div className="lg:col-span-5 flex flex-col justify-between space-y-4">
                    
                    {/* Card 1: Target Angular Verdict */}
                    <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-4">
                      <div className="flex justify-between items-start border-b border-slate-100 pb-3">
                        <div>
                          <span className="text-[9px] font-bold text-amber-600 uppercase tracking-widest block">
                            CONSIGNE D'ANGLE SIMPLE
                          </span>
                          <h4 className="text-sm font-black text-slate-900 uppercase font-mono">
                            {specs.ruleTitle}
                          </h4>
                        </div>
                        <span className={`text-[9px] font-black uppercase px-2.5 py-1 rounded-lg border ${visuals.badgeClass}`}>
                          {visuals.text}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-center">
                        <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
                          <span className="text-[9px] text-slate-500 uppercase font-bold block">Angle Requis</span>
                          <span className="text-lg font-black text-slate-900 font-mono">
                            {specs.theoreticalAngle.toFixed(1)}°
                          </span>
                          <span className="text-[9px] text-slate-500 block mt-0.5">
                            ({specs.pitchAngle === 0 ? "Tout Droit" : specs.pitchAngle > 0 ? `+${specs.pitchAngle}° vers le haut` : `${specs.pitchAngle}° vers le bas`})
                          </span>
                        </div>

                        <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
                          <span className="text-[9px] text-slate-500 uppercase font-bold block">Décalage au Fond</span>
                          <span className={`text-lg font-black font-mono ${
                            isDeviationCritical ? 'text-red-600' : 'text-emerald-600'
                          }`}>
                            {driftAtBottomCm} cm
                          </span>
                          <span className="text-[9px] text-slate-500 block mt-0.5">
                            à {targetDepth} m de profondeur
                          </span>
                        </div>
                      </div>

                      {/* Rule Description in Simple Language */}
                      <div className="bg-blue-50/70 p-3.5 rounded-2xl border border-blue-200/80 text-xs text-slate-700 space-y-1">
                        <span className="text-[10px] font-black uppercase tracking-wider text-blue-900 flex items-center gap-1">
                          <Info className="w-3.5 h-3.5 text-blue-600" />
                          Pourquoi cette consigne est obligatoire ?
                        </span>
                        <p className="text-xs leading-relaxed text-blue-950 font-medium">
                          {specs.ruleDesc}
                        </p>
                      </div>

                      {/* Montabert T23 Gestural technique */}
                      <div className="bg-amber-50 p-3.5 rounded-2xl border border-amber-200 text-xs text-amber-950 space-y-1">
                        <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 flex items-center gap-1 font-mono">
                          <HardHat className="w-3.5 h-3.5 text-amber-600" />
                          Geste des mains avec le Montabert T23 :
                        </span>
                        <p className="text-xs leading-relaxed font-medium">
                          {specs.techniqueT23}
                        </p>
                      </div>
                    </div>

                    {/* Card 2: Impact of deviation & Losses */}
                    <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-3">
                      <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                        <AlertTriangle className={`w-4 h-4 shrink-0 ${isDeviationCritical ? 'text-red-500' : 'text-emerald-500'}`} />
                        <h5 className="text-xs font-black uppercase tracking-wider text-slate-900">
                          Résultat du Tir à l'Explosif
                        </h5>
                      </div>

                      {isDeviationCritical ? (
                        <div className="text-xs text-red-900 bg-red-50 p-3 rounded-2xl border border-red-200 space-y-2">
                          <div className="flex items-center justify-between">
                            <strong className="font-black uppercase text-[10px] text-red-700">❌ ATTENTION : RISQUE DE CULOT</strong>
                            <span className="text-[10px] font-bold bg-red-200 text-red-900 px-2 py-0.5 rounded-md font-mono">Tir Raté</span>
                          </div>
                          <p className="leading-relaxed text-[11.5px]">
                            Avec <strong>{Math.abs(hudSimulatedDeviation).toFixed(1)}°</strong> d'erreur, le fond du trou s'écarte de <strong>{driftAtBottomCm} cm</strong>. L'ANFO ne brisera pas la roche au centre, laissant un culot de <strong>{Math.min(80, driftAtBottomCm * 2)} cm</strong> non abattu.
                          </p>
                          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-red-200 text-[11px] font-mono">
                            <div>Perte minerai : <strong className="text-red-700">{estimatedLossTonnes} tonnes</strong></div>
                            <div>Coût explosif perdu : <strong className="text-red-700">{estimatedLossDH} DH</strong></div>
                          </div>
                        </div>
                      ) : (
                        <div className="text-xs text-emerald-950 bg-emerald-50 p-3 rounded-2xl border border-emerald-200 space-y-1">
                          <div className="flex items-center justify-between">
                            <strong className="font-black uppercase text-[10px] text-emerald-800">✓ PARFAIT : 100% DE RÉUSSITE</strong>
                            <span className="text-[10px] font-bold bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded-md font-mono">Rendement 100%</span>
                          </div>
                          <p className="leading-relaxed text-[11.5px]">
                            L'angle est parfait (tolérance SMI $\pm {specs.toleranceDeg}^\circ$). Toute la roche sera cisaillée net et projetée sans aucun bloc dur en fond de galerie.
                          </p>
                        </div>
                      )}
                    </div>

                  </div>

                </div>
              );
            })()}
          </motion.div>
        )}

        {/* ========================================================= */}
        {/* MODULE 3 : FICHE TECHNIQUE MONTABERT T23 & TAILLANT 38MM */}
        {/* ========================================================= */}
        {viewMode === 'specs_t23' && (
          <motion.div
            key="view-specs-t23"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            className="space-y-6"
          >
            {/* Header Banner on Light Theme */}
            <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-amber-100 border border-amber-300 flex items-center justify-center">
                  <Wrench className="w-7 h-7 text-amber-700" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[9px] font-black uppercase bg-amber-500 text-slate-950 px-2 py-0.5 rounded-md font-mono">
                      EQUIPEMENT REEL MINE D'IMITER
                    </span>
                    <span className="text-[9px] font-black uppercase bg-emerald-100 border border-emerald-300 text-emerald-800 px-2 py-0.5 rounded-md font-mono">
                      100% FORAGE MANUEL SOUTERRAIN
                    </span>
                  </div>
                  <h3 className="text-lg font-black uppercase tracking-wider text-slate-900 font-mono mt-1">
                    Perforateur Pneumatique Montabert T23 sur Poussoir
                  </h3>
                  <p className="text-xs text-slate-600 font-medium">
                    Fleuret monobloc hexagonal Hex 22 × 108 mm & Taillant bouton carbure Ø 38 mm
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="bg-slate-50 px-4 py-2 rounded-2xl border border-slate-200 text-center">
                  <span className="text-[9px] text-slate-500 uppercase font-bold block">Diamètre Forage</span>
                  <span className="text-sm font-black text-slate-900 font-mono">Ø 38 mm</span>
                </div>
                <div className="bg-slate-50 px-4 py-2 rounded-2xl border border-slate-200 text-center">
                  <span className="text-[9px] text-slate-500 uppercase font-bold block">Pression Réseau</span>
                  <span className="text-sm font-black text-emerald-700 font-mono">6,0 bar</span>
                </div>
              </div>
            </div>

            {/* Technical Specs Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              
              {/* Card 1: Caractéristiques Moteur */}
              <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-3">
                <div className="flex items-center gap-2 text-amber-700 font-black text-xs uppercase tracking-wider border-b border-slate-100 pb-2">
                  <Zap className="w-4 h-4" />
                  1. Marteau Percussion
                </div>
                <div className="space-y-2 font-mono text-xs text-slate-700">
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Poids Marteau :</span>
                    <strong className="text-slate-900">28,5 kg</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Alésage Piston :</span>
                    <strong className="text-slate-900">70 mm</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Course Piston :</span>
                    <strong className="text-slate-900">55 mm</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Fréquence Frappe :</span>
                    <strong className="text-amber-700 font-black">2 500 coups/min</strong>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">Rotation :</span>
                    <strong className="text-slate-900">Roue à rochet (Gauche)</strong>
                  </div>
                </div>
              </div>

              {/* Card 2: Réseau Fluides */}
              <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-3">
                <div className="flex items-center gap-2 text-blue-700 font-black text-xs uppercase tracking-wider border-b border-slate-100 pb-2">
                  <Droplet className="w-4 h-4" />
                  2. Alimentation Fluides
                </div>
                <div className="space-y-2 font-mono text-xs text-slate-700">
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Pression Air Min :</span>
                    <strong className="text-slate-900">5,5 bar</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Pression Air Nominale :</span>
                    <strong className="text-blue-700 font-black">6.0 à 6,5 bar</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Débit d'Air Requis :</span>
                    <strong className="text-slate-900">53 L/s (3,2 m³/min)</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Pression Eau Rinçage :</span>
                    <strong className="text-emerald-700 font-black">3.0 à 4,0 bar</strong>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">Balayage :</span>
                    <strong className="text-slate-900">Injection Centrale</strong>
                  </div>
                </div>
              </div>

              {/* Card 3: Fleuret & Taillant 38mm */}
              <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-3">
                <div className="flex items-center gap-2 text-emerald-700 font-black text-xs uppercase tracking-wider border-b border-slate-100 pb-2">
                  <Target className="w-4 h-4" />
                  3. Fleuret & Taillant
                </div>
                <div className="space-y-2 font-mono text-xs text-slate-700">
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Section Fleuret :</span>
                    <strong className="text-slate-900">Hex 22 mm</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Emmanchement :</span>
                    <strong className="text-slate-900">22 × 108 mm à collerette</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Diamètre Taillant :</span>
                    <strong className="text-emerald-700 font-black">Ø 38 mm</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Type de Taillant :</span>
                    <strong className="text-slate-900">Boutons Carbure (7 pastilles)</strong>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">Longueurs Tiges :</span>
                    <strong className="text-slate-900">1,8 m et 2,4 m</strong>
                  </div>
                </div>
              </div>

              {/* Card 4: Poussoir Télescopique */}
              <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-3">
                <div className="flex items-center gap-2 text-purple-700 font-black text-xs uppercase tracking-wider border-b border-slate-100 pb-2">
                  <ShieldCheck className="w-4 h-4" />
                  4. Béquille Poussoir
                </div>
                <div className="space-y-2 font-mono text-xs text-slate-700">
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Poids Poussoir :</span>
                    <strong className="text-slate-900">15,0 kg</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Course Télescopique :</span>
                    <strong className="text-slate-900">1 300 mm</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Poussoir Replié :</span>
                    <strong className="text-slate-900">1 680 mm</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Contrôle Avance :</span>
                    <strong className="text-purple-700 font-black">Poignée tournante</strong>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">Ancrage Sol :</span>
                    <strong className="text-slate-900">Pointe acier trempé</strong>
                  </div>
                </div>
              </div>

            </div>

            {/* Directives Opérationnelles SMI en Fond Blanc */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              
              <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-4 shadow-sm">
                <h4 className="text-xs font-black uppercase text-amber-700 tracking-wider flex items-center gap-2 font-mono">
                  <HardHat className="w-4 h-4" />
                  Protocole d'Amorçage de Forage avec Montabert T23
                </h4>

                <div className="space-y-3 text-xs text-slate-700">
                  <div className="flex gap-3 items-start bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                    <span className="w-6 h-6 rounded-lg bg-amber-500 text-slate-950 font-mono font-black flex items-center justify-center shrink-0 text-xs shadow-xs">
                      1
                    </span>
                    <div>
                      <strong className="text-slate-900 block font-black">Purge des canalisations :</strong>
                      Ouvrir brièvement la vanne d'air pour chasser les poussières du flexible avant raccordement. Raccorder l'eau et ouvrir à 3,5 bar pour établir le jet de rinçage avant tout contact rocheux.
                    </div>
                  </div>

                  <div className="flex gap-3 items-start bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                    <span className="w-6 h-6 rounded-lg bg-amber-500 text-slate-950 font-mono font-black flex items-center justify-center shrink-0 text-xs shadow-xs">
                      2
                    </span>
                    <div>
                      <strong className="text-slate-900 block font-black">Amorçage à mi-puissance (Collaring) :</strong>
                      Présenter le taillant Ø 38 mm perpendiculaire au front. Déclencher la percussion à débit réduit sur les 5 premiers centimètres pour créer le guide de centrage sans déraper.
                    </div>
                  </div>

                  <div className="flex gap-3 items-start bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                    <span className="w-6 h-6 rounded-lg bg-amber-500 text-slate-950 font-mono font-black flex items-center justify-center shrink-0 text-xs shadow-xs">
                      3
                    </span>
                    <div>
                      <strong className="text-slate-900 block font-black">Plein régime & équilibrage poussoir :</strong>
                      Engager la pleine ouverture de la vanne d'air. Régler la béquille pour maintenir une pression d'avance constante (environ 80-100 kgf) sans faire cabrer le marteau.
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-4 shadow-sm">
                <h4 className="text-xs font-black uppercase text-emerald-700 tracking-wider flex items-center gap-2 font-mono">
                  <ShieldCheck className="w-4 h-4" />
                  Règles d'Entretien du Taillant Ø 38 mm & Sécurité
                </h4>

                <div className="space-y-3 text-xs text-slate-700">
                  <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 space-y-1">
                    <span className="text-[10px] font-black text-amber-700 uppercase font-mono block">
                      • Critère de réaffûtage des boutons carbure :
                    </span>
                    <p className="text-slate-600 leading-relaxed text-[11.5px]">
                      Réaffûter le taillant dès que le méplat d'usure sur les boutons atteint <strong>1/3 du diamètre du bouton (soit ~3 mm)</strong>. Forer avec un taillant trop usé augmente de 40% les contraintes de torsion et provoque la rupture du fleuret Hex 22.
                    </p>
                  </div>

                  <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 space-y-1">
                    <span className="text-[10px] font-black text-emerald-700 uppercase font-mono block">
                      • Graissage de ligne obligatoire :
                    </span>
                    <p className="text-slate-600 leading-relaxed text-[11.5px]">
                      Vérifier le niveau d'huile du graisseur de ligne toutes les 2 volées (huile minérale spéciale perfo viscosité ISO 100). Régler à <strong>2 à 3 gouttes/minute</strong> pour garantir la lubrification de la boîte de distribution et du piston.
                    </p>
                  </div>

                  <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 space-y-1">
                    <span className="text-[10px] font-black text-blue-700 uppercase font-mono block">
                      • Neutralisation totale des poussières :
                    </span>
                    <p className="text-slate-600 leading-relaxed text-[11.5px]">
                      Ne JAMAIS forer à sec en souterrain. L'eau sous pression continue évacue les boues de déblais (cuttings) et élimine tout risque de silicose pour l'équipe d'abattage.
                    </p>
                  </div>
                </div>
              </div>

            </div>
          </motion.div>
        )}

        {/* ========================================================= */}
        {/* MODULE 4 : COMPARAISON BON FORAGE VS MAUVAIS FORAGE      */}
        {/* ========================================================= */}
        {viewMode === 'compare' && (
          <motion.div
            key="view-comparative"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            className="space-y-6"
          >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

              {/* LEFT CARD: BON FORAGE (CONFORME) */}
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                <div className="bg-emerald-700 text-white px-5 py-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="w-5 h-5 text-emerald-100 shrink-0" />
                    <div>
                      <h3 className="font-black uppercase text-xs tracking-wider">FORAGE CORRECT (CONFORME)</h3>
                      <p className="text-[10px] text-emerald-100 font-medium font-sans">Parallélisme parfait &bull; Écartement maîtrisé</p>
                    </div>
                  </div>
                  <span className="bg-white/20 text-white font-mono text-xs font-black px-2.5 py-1 rounded-lg">
                    Rendement : ~98%
                  </span>
                </div>

                <div className="bg-slate-950 h-[280px] relative flex items-center justify-center">
                  <svg className="w-full h-full" viewBox="0 0 400 240">
                    <defs>
                      <linearGradient id="correct-cyl-tab" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#10b981" stopOpacity="0.85" />
                        <stop offset="85%" stopColor="#047857" stopOpacity="0.5" />
                        <stop offset="100%" stopColor="#064e3b" stopOpacity="0.1" />
                      </linearGradient>
                    </defs>
                    <rect x="20" y="30" width="360" height="180" fill="#111827" fillOpacity="0.7" rx="10" stroke="#334155" />
                    
                    <line x1="160" y1="30" x2="160" y2="210" stroke="#1e293b" strokeDasharray="3 3" />
                    
                    {[50, 80, 110, 140, 170, 200].map((yOffset, idx) => (
                      <g key={idx}>
                        <line 
                          x1="40" y1={yOffset}
                          x2="280" y2={yOffset}
                          stroke="url(#correct-cyl-tab)"
                          strokeWidth="6"
                          strokeLinecap="round"
                        />
                        <circle cx="40" cy={yOffset} r="4" fill="#10b981" />
                        <line x1="40" y1={yOffset} x2="350" y2={yOffset} stroke="#10b981" strokeWidth="0.5" strokeDasharray="4 4" strokeOpacity="0.4" />
                        <text x="50" y={yOffset - 6} fill="#34d399" fontSize="7" fontFamily="monospace">0,0°</text>
                      </g>
                    ))}

                    <line x1="280" y1="30" x2="280" y2="210" stroke="#10b981" strokeWidth="1.5" strokeDasharray="2 2" />
                    <text x="285" y="45" fill="#10b981" fontSize="8" fontWeight="black" fontFamily="monospace">PLAN ARRACHÉ ({targetDepth.toFixed(1)}m)</text>

                    <rect x="280" y="30" width="100" height="180" fill="#020617" fillOpacity="0.9" />
                    <text x="330" y="125" textAnchor="middle" fill="#475569" fontSize="9" fontWeight="bold">MASSIF INTACT</text>
                  </svg>

                  <div className="absolute bottom-3 left-3 bg-slate-900/90 text-white p-2 rounded-lg border border-slate-800 text-[10px] space-y-0.5 pointer-events-none font-mono">
                    <span className="text-emerald-400 font-black block">✓ Aucun culot résiduel</span>
                    <span className="text-slate-300">✓ Énergie ANFO canalisée</span>
                  </div>
                </div>

                <div className="p-5 space-y-3.5 text-xs text-slate-600">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">AVANCEMENT VOLÉE</span>
                      <span className="text-lg font-black text-slate-900">{targetDepth.toFixed(1)} mètres</span>
                    </div>
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">CULOTS ENREGISTRÉS</span>
                      <span className="text-lg font-black text-emerald-600">0 cm</span>
                    </div>
                  </div>

                  <div className="space-y-1 bg-emerald-50 text-emerald-950 p-3.5 rounded-xl border border-emerald-200">
                    <span className="font-bold block text-emerald-900 text-[11px] uppercase">Rendement d'abattage optimal</span>
                    <p className="leading-relaxed text-[11px]">
                      Tous les trous sont parallèles. La pression de détonation de l'ANFO s'exerce de manière strictement uniforme sur toute la longueur. La roche se cisaille à 100% jusqu'à l'extrémité forée.
                    </p>
                  </div>
                </div>
              </div>

              {/* RIGHT CARD: MAUVAIS FORAGE (NON-CONFORME) */}
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                <div className="bg-red-600 text-white px-5 py-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertOctagon className="w-5 h-5 text-red-100 shrink-0" />
                    <div>
                      <h3 className="font-black uppercase text-xs tracking-wider">FORAGE INCORRECT (DÉVIANT)</h3>
                      <p className="text-[10px] text-red-100 font-medium">Trous divergents &bull; Mauvais parallélisme (&gt; 5°)</p>
                    </div>
                  </div>
                  <span className="bg-white/20 text-white font-mono text-xs font-black px-2.5 py-1 rounded-lg">
                    Rendement : ~65%
                  </span>
                </div>

                <div className="bg-slate-950 h-[280px] relative flex items-center justify-center">
                  <svg className="w-full h-full" viewBox="0 0 400 240">
                    <defs>
                      <linearGradient id="deviant-cyl-tab" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#ef4444" stopOpacity="0.85" />
                        <stop offset="70%" stopColor="#b91c1c" stopOpacity="0.5" />
                        <stop offset="100%" stopColor="#7f1d1d" stopOpacity="0.1" />
                      </linearGradient>
                    </defs>
                    <rect x="20" y="30" width="360" height="180" fill="#111827" fillOpacity="0.7" rx="10" stroke="#334155" />
                    
                    {[50, 80, 110, 140, 170, 200].map((y, idx) => (
                      <line key={idx} x1="40" y1={y} x2="280" y2={y} stroke="#334155" strokeWidth="0.5" strokeDasharray="2 4" strokeOpacity="0.5" />
                    ))}

                    {/* Hole 1: Diverges upwards */}
                    <line x1="40" y1="50" x2="250" y2="35" stroke="url(#deviant-cyl-tab)" strokeWidth="6" strokeLinecap="round" />
                    <circle cx="40" cy="50" r="4" fill="#ef4444" />
                    <text x="50" y="44" fill="#f87171" fontSize="7" fontFamily="monospace">6,2° ↑</text>

                    {/* Hole 2: Perfect contrast */}
                    <line x1="40" y1="80" x2="280" y2="80" stroke="url(#correct-cyl-tab)" strokeWidth="6" strokeLinecap="round" opacity="0.4" />
                    <circle cx="40" cy="80" r="4" fill="#10b981" opacity="0.4" />

                    {/* Hole 3: Converges downwards */}
                    <line x1="40" y1="110" x2="240" y2="125" stroke="url(#deviant-cyl-tab)" strokeWidth="6" strokeLinecap="round" />
                    <circle cx="40" cy="110" r="4" fill="#ef4444" />
                    <text x="50" y="104" fill="#f87171" fontSize="7" fontFamily="monospace">4,8° ↓</text>

                    {/* Hole 4: Diverges downwards */}
                    <line x1="40" y1="140" x2="230" y2="165" stroke="url(#deviant-cyl-tab)" strokeWidth="6" strokeLinecap="round" />
                    <circle cx="40" cy="140" r="4" fill="#ef4444" />
                    <text x="50" y="134" fill="#f87171" fontSize="7" fontFamily="monospace">7,5° ↓</text>

                    {/* Hole 5: Diverges upwards */}
                    <line x1="40" y1="170" x2="260" y2="185" stroke="url(#deviant-cyl-tab)" strokeWidth="6" strokeLinecap="round" />
                    <circle cx="40" cy="170" r="4" fill="#ef4444" />
                    <text x="50" y="164" fill="#f87171" fontSize="7" fontFamily="monospace">5,1° ↑</text>

                    <line x1="210" y1="30" x2="210" y2="210" stroke="#ef4444" strokeWidth="1.5" />
                    <text x="110" y="45" fill="#ef4444" fontSize="8" fontWeight="black" fontFamily="monospace">AVANCEMENT COUPE (1,1m)</text>

                    <path 
                      d="M 210,30 L 280,30 L 280,210 L 210,210 Z" 
                      fill="#1e1b4b" 
                      fillOpacity="0.8" 
                      stroke="#ef4444" 
                      strokeWidth="0.5"
                    />
                    <text x="245" y="125" textAnchor="middle" fill="#f87171" fontSize="9" fontWeight="black" className="animate-pulse">
                      CULOTS (60cm)
                    </text>

                    <line x1="280" y1="30" x2="280" y2="210" stroke="#f59e0b" strokeWidth="1" strokeDasharray="3 3" />
                  </svg>

                  <div className="absolute bottom-3 left-3 bg-red-950/95 text-white p-2 rounded-lg border border-red-900 text-[10px] space-y-0.5 pointer-events-none font-mono">
                    <span className="text-red-400 font-black block">✗ Perte majeure de confinement</span>
                    <span className="text-red-300">✗ Risque de coup soufflé</span>
                  </div>
                </div>

                <div className="p-5 space-y-3.5 text-xs text-slate-600">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">AVANCEMENT CONSTATÉ</span>
                      <span className="text-lg font-black text-red-600">1,1 mètres</span>
                    </div>
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">PERTE DE MÉTRAGE (CULOT)</span>
                      <span className="text-lg font-black text-red-600">60 cm / volée</span>
                    </div>
                  </div>

                  <div className="space-y-1 bg-red-50 text-red-950 p-3.5 rounded-xl border border-red-200">
                    <span className="font-bold block text-red-900 text-[11px] uppercase">Gaspillage d'explosifs & Danger</span>
                    <p className="leading-relaxed text-[11px]">
                      La déviation angulaire de forage élargit la distance entre charges au-delà du seuil critique de rupture. L'ANFO n'a plus l'énergie requise pour briser le massif de fond. La volée échoue à mi-chemin.
                    </p>
                  </div>
                </div>
              </div>

            </div>

            {/* EDUCATIONAL IMPACT CALCULATOR PANEL */}
            <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-5">
              <div className="border-b border-slate-100 pb-3">
                <h4 className="text-sm font-black uppercase text-amber-600 tracking-wider flex items-center gap-2 font-mono">
                  <TrendingDown className="w-5 h-5 text-amber-500" />
                  Simulateur de Bourrage & Rendement Explosif (ANFO)
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Vérifiez le bouchon d'argile pour éviter le "coup soufflé" (perte de gaz par la bouche du trou)
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                
                {/* Input 1: Profondeur */}
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase text-slate-700 tracking-wider block">
                    Profondeur forée (mètres)
                  </label>
                  <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                    <input 
                      type="range" 
                      min="1.0" 
                      max="3.0" 
                      step="0.1"
                      value={calcDepth}
                      onChange={(e) => setCalcDepth(Number(e.target.value))}
                      className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-amber-500"
                    />
                    <span className="font-mono font-black text-xs text-slate-900 w-12 text-right">{calcDepth} m</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-normal font-medium">
                    Longueur de la tige introduite par le perforateur.
                  </p>
                </div>

                {/* Input 2: Bourrage */}
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase text-slate-700 tracking-wider block">
                    Longueur du bourrage d'argile (cm)
                  </label>
                  <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                    <input 
                      type="range" 
                      min="20" 
                      max="150" 
                      step="1"
                      value={calcTamping}
                      onChange={(e) => setCalcTamping(Number(e.target.value))}
                      className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-amber-500"
                    />
                    <span className="font-mono font-black text-xs text-slate-900 w-12 text-right">{calcTamping} cm</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-normal font-medium">
                    Règle SMI : <strong>20 × Ø trou = 76 cm minimum</strong> d'argile compactée.
                  </p>
                </div>

                {/* Output Verdict Card */}
                <div className={`p-4 rounded-2xl border transition-all ${
                  manualCalculatorVerdict.isConforme 
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950' 
                    : 'bg-red-50 border-red-200 text-red-950'
                } flex flex-col justify-between`}>
                  
                  <div className="flex justify-between items-start">
                    <span className="text-[10px] font-black uppercase tracking-wider block text-slate-700">
                      Verdict Étanchéité
                    </span>
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wide ${
                      manualCalculatorVerdict.isConforme ? 'bg-emerald-200 text-emerald-900' : 'bg-red-200 text-red-900'
                    }`}>
                      {manualCalculatorVerdict.isConforme ? '✓ Conforme' : '⚠️ Coup Soufflé'}
                    </span>
                  </div>

                  <div className="py-2.5">
                    <div className="text-2xl font-black font-mono tracking-tight text-slate-900">
                      {manualCalculatorVerdict.pct}% <span className="text-xs text-slate-500 font-medium font-sans">d'énergie utile</span>
                    </div>
                    {manualCalculatorVerdict.lostM > 0 ? (
                      <p className="text-xs text-red-700 leading-tight mt-1 font-medium">
                        ⚠️ Bourrage trop court : fuite des gaz et perte de <strong>{manualCalculatorVerdict.lostM} m</strong> d'avancement.
                      </p>
                    ) : (
                      <p className="text-xs text-emerald-800 leading-tight mt-1 font-medium">
                        ✓ Étanchéité maximale. Toute l'énergie brise le massif rocheux.
                      </p>
                    )}
                  </div>

                  <div className="text-xs text-slate-600 border-t border-slate-200 pt-2 flex justify-between font-mono">
                    <span>Avancement Obtenu :</span>
                    <strong className="text-slate-900 font-black">{manualCalculatorVerdict.finalAdvance} m</strong>
                  </div>

                </div>

              </div>
            </div>
          </motion.div>
        )}

      </AnimatePresence>
    </div>
  );
};

export default DrillingGuideTab;
