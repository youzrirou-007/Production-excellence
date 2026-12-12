import React, { useState, useEffect, useRef } from 'react';
import jsPDF from 'jspdf';
import confetti from 'canvas-confetti';
import { motion, AnimatePresence } from 'motion/react';
import { FormationSchemaViewer, FormationBlastStep, STEP_DELAYS_MS, STEP_COLORS } from './FormationSchemaViewer';
import { BlueprintInspectionViewer } from './BlueprintInspectionViewer';
import { DrillingCleanHoleGraphic } from './DrillingCleanHoleGraphic';
import { BourrageDiagramViewer } from './BourrageDiagramViewer';
import { BourrageZonageViewer } from './BourrageZonageViewer';
import { BourrageNonelArgileViewer } from './BourrageNonelArgileViewer';
import { BouchonFenetreGraphic } from './BouchonFenetreGraphic';
import { GestesBoutefeuGraphic } from './GestesBoutefeuGraphic';
import { FamillesTrousGraphic } from './FamillesTrousGraphic';
import { DeviationForageGraphic } from './DeviationForageGraphic';
import { TableauDosesGraphic } from './TableauDosesGraphic';
import { FormulaCard } from './FormulaCard';
import { SLIDES_12M2_AR } from './formation12m2Translations';
import { SLIDES_12M2_INTL_AR } from './formation12m2IntlTranslations';
import { SLIDES_9M2_AR } from './formation9m2Translations';
import { SLIDES_9M2_INTL_AR } from './formation9m2IntlTranslations';

// Aiguillage des traductions arabes par gabarit — un seul point à mettre à jour
// si un nouveau gabarit est ajouté un jour.
const AR_OVERRIDES_BY_GABARIT: Record<string, Record<number, Partial<Slide>>> = {
  '12m2': SLIDES_12M2_AR,
  '12m2_intl': SLIDES_12M2_INTL_AR,
  '9m2': SLIDES_9M2_AR,
  '9m2_intl': SLIDES_9M2_INTL_AR,
};
import { LoadingHoleSimulator, DrillingAngleSimulator, FieldDiagnosticMission } from './InteractiveWorkshops';
import { PrestigeCertificateModal } from './PrestigeCertificateModal';
import { addXpAndCheckBadges } from './FormationsGamification';
import { 
  playUiClick, 
  playSlideTransition, 
  playSuccessChime, 
  playBlastImpulse, 
  playWarningPulse, 
  toggleAudioSound, 
  getAudioSoundState 
} from '../../utils/audioFeedback';
import type { GabaritType, HoleInfo, ExtendedModuleType, Slide, SlideKeyMetric, SlideQuizQuestion } from './types';
import bannerExcellenceImg from '../../assets/images/Banner excellence.jpg';
import formationsBgImg from '../../assets/images/Formations arriere plan.jpg';
import formationsArBgImg from '../../assets/images/Formation arabe.jpg';
import excellenceLogoImg from '../../assets/images/excellence_logo.png';
import { 
  ChevronLeft, ChevronRight, X, ShieldAlert, CheckCircle2, Award, 
  RotateCcw, FileText, Share2, Flame, Zap, 
  AlertTriangle, Gauge, Check, HelpCircle, Layers, Wrench, Eye,
  Maximize2, Minimize2, ListOrdered, BookOpen, ShieldCheck, Compass, Tv, Play,
  Pause, Clock, Download, UserCheck, Shield, Volume2, VolumeX, ZoomIn, Ruler, Crosshair
} from 'lucide-react';

export type { ExtendedModuleType, Slide, SlideKeyMetric, SlideQuizQuestion };

// ==========================================
// 1. MODULE 12M² SMI — ENRICHED BY 5 EXPERTS (23 SLIDES)
// ==========================================
const SLIDES_12M2: Slide[] = [
  {
    type: 'intro',
    kicker: 'CAS : ROCHES SMI (SECTION 12M²)',
    title: 'Plan de Tir Standard 12 m² — Cas : Roches SMI (Arrachement Cible ≥ 98%)',
    expertTag: '📋 Phase : Cadrage général & Objectifs d\'avancement',
    body: [
      "Bienvenue dans le module technique d'abattage à l'explosif pour galeries de section 12 m² (section brute excavée 3,80 m × 3,50 m), appliqué au Cas : Roches SMI (massif à dominance de dureté moyenne avec passages durs fréquents, 80-150 MPa).",
      "Objectif Zéro Culot : 1,70 m forés = 1,70 m abattus nets (rendement d'avancement ≥ 98%) grâce à un parallélisme rigoureux et un amorçage séquentiel millimétrique.",
      "Spécifications de la Volée : 38 trous au total = 35 trous chargés en Ø 38 mm + 3 trous vides de décompression au centre (D0 à 0 ms). Les 6 trous de bouchon reçoivent 2 cartouches TOVEX (200g), les 29 autres reçoivent 1 cartouche TOVEX (100g)."
    ],
    metrics: [
      { label: 'Section Brute', value: '12', unit: 'm²' },
      { label: 'Total Trous', value: '38', subtext: '35 Chargés + 3 Vides' },
      { label: 'Profondeur Visée', value: '1.70', unit: 'm (Net abattu)' },
      { label: 'Rendement Cible', value: '≥ 98', unit: '%' }
    ]
  },
  {
    type: 'sommaire',
    kicker: 'PARCOURS PÉDAGOGIQUE DU BOUTEFEU',
    title: 'Sommaire Interactif & Navigation par Chapitre',
    expertTag: '📋 Phase : Parcours méthodologique & Sommaire',
    body: [
      "1. Géométrie & Outillage : Gabarit 12m², taillants Ø 38 mm, double fluide (air 6 bars + eau 3 bars).",
      "2. Méthodologie & Précision : Ordre de foration centripète, tolérances angulaires et élimination des culots.",
      "3. Mécanique du Bouchon D0 : Double TOVEX 200g, amorçage de fond (bottom priming) et fenêtre d'expansion 60×60 cm.",
      "4. Séquence Nonel & Profilage : Expansion G1 à G4, découpe de sole piquée 3°-5° et lissage doux de voûte.",
      "5. Pyrotechnie & Bourrage : Bilan matière 41 TOVEX (4,10 kg) + ~25,1 kg ANFO, loi Lb = Kb × D (76 cm), et 5 gestes d'or."
    ]
  },
  {
    kicker: 'ÉQUIPEMENTS DE FORATION & TAILLANTS Ø 38 MM',
    title: 'Spécifications Techniques de Forage pour Arracher 1,70 m Net',
    expertTag: '⚡ Foration : Spécifications techniques & Outillage',
    body: [
      "1. Barres Coniques H22 de 1,80 m : Longueur utile nette de 1,70 m après déduction de l'emmanchement dans le marteau perforateur pneumatique T23.",
      "2. Taillant Unique Ø 38 mm au Carbure : Les 35 trous chargés ET les 3 trous vides sont forés avec le même diamètre 38 mm (aucun changement d'outil requis).",
      "3. Pression Double Fluide : Air comprimé à 6 bars constants (pénétration 35-45 cm/min) + injection d'eau sous pression (min. 3-4 bars) pour le curage immédiat des boues et la suppression des poussières de silice.",
      "4. Calibre d'Usure des Boutons Carbure : Remplacement impératif du taillant dès que l'usure périphérique dépasse 2 mm (diamètre < 36 mm). Un taillant usé perd son guidage en fond de trou, ce qui augmente fortement le risque de déviation et de coincement de la barre."
    ],
    ruleOfArt: "Règle de l'Art : Taillant affûté Ø 38 mm + Barre droite + 6 bars d'air & 3 bars d'eau = Trous parfaitement rectilignes et foration rapide !",
    metrics: [
      { label: 'Diamètre Taillant', value: '38', unit: 'mm (Unique)' },
      { label: 'Longueur Utile', value: '1.70', unit: 'mètres' },
      { label: 'Pression Air', value: '6', unit: 'bars' },
      { label: 'Pression Eau', value: '3-4', unit: 'bars' }
    ]
  },
  {
    kicker: 'ARCHITECTURE DU PLAN DE TIR (38 TROUS)',
    title: 'Répartition Spatiale & Hiérarchie Temporelle des 38 Trous',
    expertTag: '📐 Méthodologie : Architecture spatiale & Séquençage',
    body: [
      "Le plan de tir SMI 12m² est structuré en 6 zones géométriques coordonnées par 7 étages de micro-retards Nonel :",
      "• Cœur / Bouchon (0 ms - D0) : 3 trous vides centraux + 6 trous chargés à double TOVEX 200g.",
      "• 1er Carré G1 (+25 ms - D1) : 4 trous en diagonale ouvrant le prisme initial (B1 ≈ 0,22 m).",
      "• 2ème Carré G2 (+50 ms - D2) : 4 trous élargissant la cavité à 1,60 m × 1,60 m.",
      "• Abattage Reins G3 & G4 (+75 ms & +100 ms - D3/D4) : 8 trous dégageant la masse vers le contour.",
      "• Radier & Parements (+125 ms - D5, palier commun) : 4 trous de sole (piqué 3°-5°) + 6 trous de flancs verticaux.",
      "• Voûte / Couronne (+150 ms - D6 / Dernier Délai) : 3 trous découpant le toit cintrée en espace libre."
    ],
    showSchema: true,
    highlightStep: 'tous',
    schemaType: '12m2'
  },
  {
    kicker: 'LES 4 FAMILLES DU GABARIT',
    title: 'Carte d\'Identité Visuelle du Front de Taille (Zonage Métier)',
    expertTag: '📐 Méthodologie : Zonage & Familles de trous',
    body: [
      "1. Le Bouchon (Zone Centrale Rouge) : 6 trous chargés + 3 trous vides centraux (9 trous). Découpe la fenêtre libre de 60×60 cm à 0 ms.",
      "2. L'Abattage / Reins (Zone Médiane Orange) : 16 trous répartis en 4 carrés concentriques (G1, G2, G3, G4). Élargissent la cavité vers la fenêtre.",
      "3. Les Parements & la Voûte (Zone Périphérique Bleue) : 6 parements (3 gauche + 3 droite) et 3 trous de voûte assurant un contour lisse et auto-portant.",
      "4. Le Radier (Zone Inférieure Violette) : 4 trous forés avec un piqué de 3° à 5° vers le bas pour garantir une sole plane sans bosses."
    ],
    customGraphic: 'familles_trous',
    ruleOfArt: "Règle de Chantier : Identifier les 4 familles permet au foreur d'orienter chaque trou et au boutefeu d'adapter la charge au milligramme !",
    metrics: [
      { label: 'Bouchon (Fenêtre)', value: '6 + 3', unit: 'trous' },
      { label: 'Abattage Reins', value: '16', unit: 'trous G1-G4' },
      { label: 'Parements & Voûte', value: '6 + 3', unit: 'trous' },
      { label: 'Radier (Sole)', value: '4', unit: 'trous (3°-5°)' }
    ]
  },
  {
    kicker: 'MÉTHODOLOGIE DU FOREUR',
    title: 'Chronologie Idéale de Forage : Du Centre vers la Périphérie',
    expertTag: '⚡ Foration : Ordre centripète & Alignement laser',
    body: [
      "Pour ne jamais perdre l'axe de la galerie et garantir un parallélisme parfait, respecter cet ordre chronologique strict :",
      "1. Étape 1 (Traçage) : Contrôle de l'axe au laser de guidage et traçage du cordeau de radier au front.",
      "2. Étape 2 (Vides Centraux) : Forer en premier les 3 trous vides centraux (repère spatial absolu).",
      "3. Étape 3 (Bouchon D0) : Forer les 6 trous de bouchon à 15 cm stricts des vides avec un parallélisme à 100%.",
      "4. Étape 4 (Expansion G1 à G4) : Forer les 16 trous d'abattage en progressant du centre vers l'extérieur.",
      "5. Étape 5 (Parements, Voûte & Radier) : Finir par les 6 parements, les 3 trous de voûte et les 4 trous de sole piqués à 3°-5°."
    ],
    ruleOfArt: "Règle d'Or : Forer du centre vers l'extérieur évite la fatigue sur le bouchon et garantit une précision maximale sur le cœur du tir !",
    metrics: [
      { label: '1. Axe Laser', value: '3 Vides', subtext: 'Repère central' },
      { label: '2. Bouchon', value: '6 Chargés', subtext: '15 cm des vides' },
      { label: '3. Reins', value: '16 Trous', subtext: 'Groupes 1 à 4' },
      { label: '4. Périphérie', value: '13 Trous', subtext: 'Contour & Sole' }
    ]
  },
  {
    kicker: 'PRÉCISION DE FORAGE & CULOT ZÉRO',
    title: 'Pourquoi 5° de Déviation Angulaire Volent 50 cm d\'Avancement ?',
    expertTag: '⚡ Foration : Précision angulaire & Tolérance culot',
    body: [
      "1. Parallélisme Idéal (0° d'écart) : Les trous gardent le fardeau nominal prévu (par exemple B1 ≈ 0,22 m pour le premier carré d'expansion) constant de la gueule au fond. Les ondes de choc se croisent et brisent 100% de la roche sur 1,70 m.",
      "2. Déviation Angulaire de 5° : Sur une longueur de 1,70 m, un angle de 5° génère un décalage de fond de 15 cm par trou. Deux trous qui divergent en sens opposé doublent l'écartement de fond à près de 60 cm !",
      "3. Conséquence Fatale : À 60 cm d'écartement au fond, la contrainte dynamique de l'ANFO tombe sous le seuil de rupture en traction de la roche. Le tir se fige à 1,20 m, laissant un culot massif de 50 cm.",
      "4. Contrôle de Profondeur, Deuxième Levier du Foreur : L'angle n'est pas le seul facteur — un trou sous-foré de quelques centimètres seulement produit directement un culot de la même longueur, même avec un parallélisme parfait. La profondeur réelle de chaque trou doit être vérifiée systématiquement au fouloir avant chargement, au même titre que l'angle."
    ],
    customGraphic: 'deviation_forage',
    safety: "Consigne Foreur : Aligner la glissière rigoureusement perpendiculaire au front. Une déviation de 5° détruit le bouchon et gaspille 30% d'explosif !",
    metrics: [
      { label: 'Angle Cible', value: '90', unit: 'degrés' },
      { label: 'Tolérance Écart', value: '< 1', unit: 'degré' },
      { label: 'Écart Fond si 5°', value: '~60', unit: 'cm (> Seuil)' },
      { label: 'Perte Avancement', value: '-50', unit: 'cm (Culot)' }
    ]
  },
  {
    kicker: 'BOUCHON BRÛLÉ D0 (0 ms)',
    title: 'Le Bouchon Brûlé : Cœur & Libération (Double TOVEX 200g & Amorçage de Fond)',
    expertTag: '💣 Pyrotechnie : Cinématique du bouchon central D0',
    body: [
      "• Confinement Triaxial Extrême : Au cœur du front sans surface libre latérale, la résistance au cisaillement de la roche est maximale.",
      "• Double Énergie de Choc : Le TOVEX développe une vitesse de détonation VOD de 4 800 m/s. La pression de détonation se calcule par la formule de Chapman-Jouguet : Pcj ≈ (ρ₀ × VOD²) / 4, où ρ₀ est la densité de l'explosif (kg/m³) et VOD sa vitesse de détonation (m/s). Pour un explosif de type TOVEX (densité usuelle 1,15 à 1,35 g/cm³), cela donne Pcj ≈ 7 à 8 GPa — à recalculer avec la densité exacte indiquée sur la fiche technique du fournisseur utilisé sur le chantier. 2 cartouches de 100g (soit 200g) garantissent le broyage instantané.",
      "• Amorçage de Fond (Bottom Priming) : Le détonateur Nonel D0 est inséré dans la cartouche de fond avec le fond du détonateur orienté vers la colonne d'ANFO (vers l'avant) pour une propagation continue.",
      "• Règle de Déconfinement : Pour les 29 autres trous du front, le massif étant déconfiné par le bouchon, 1 seule cartouche (100g) suffit amplement."
    ],
    showSchema: true,
    highlightStep: 'bouchon',
    schemaType: '12m2',
    ruleOfArt: "Règle Ingénieur : 2 cartouches TOVEX 100g bord à bord au fond du trou de bouchon, amorçage de fond orienté vers la gueule du trou.",
    metrics: [
      { label: 'Trous Vides', value: '3', unit: 'Ø 38 mm' },
      { label: 'Trous Chargés', value: '6', unit: '0 ms (D0)' },
      { label: 'TOVEX Bouchon', value: '2', unit: 'cart. (200g)' },
      { label: 'Pression Détonation', value: '≈ 7-8', unit: 'GPa (Pcj = ρ₀×VOD²/4)' }
    ]
  },
  {
    kicker: 'MÉCANIQUE DU BOUCHON — LA FENÊTRE LIBRE',
    title: 'Pourquoi le Bouchon Doit Sortir en Premier (0 ms) & Prévention du Gel',
    expertTag: '🪨 Géomécanique : Fenêtre d\'expansion & Foisonnement',
    body: [
      "1. Nécessité Absolue d'une Surface Libre : Dans la roche massive confinée, les explosifs ne peuvent pas cisailler la montagne sans espace de décompression.",
      "2. Ratio de Foisonnement (kf = 1,5 à 1,6) : La roche fragmentée occupe 50% à 60% de volume en plus. Les 3 trous vides centraux fournissent l'expansion volumique requise.",
      "3. Création de la Fenêtre 60×60 cm : À 0 ms (D0), les 6 trous de bouchon pulvérisent le prisme central et l'éjectent vers les 3 vides, créant une cavité béante.",
      "4. Prévention du Bouchon Gelé (Freeze Cut) : Si le fardeau est trop fort ou si les trous vides sont obstrués, la roche broyée se recomprime en une masse vitrifiée indémontable."
    ],
    customGraphic: 'bouchon_fenetre',
    ruleOfArt: "Règle Boutefeu : Si le bouchon s'ouvre à 100% ➔ 100% de la volée sort propre sans aucun culot résiduel !",
    metrics: [
      { label: 'Détonation', value: '0', unit: 'ms (D0)' },
      { label: 'Fenêtre Ouverte', value: '60×60', unit: 'cm' },
      { label: 'Coeff. Foisonnement', value: '1.5-1.6', subtext: 'Expansion roche' },
      { label: 'Culot Résiduel Cible', value: '0', unit: 'cm' }
    ]
  },
  {
    kicker: 'EXPANSION GROUPE 1 (D1 +25 ms)',
    title: 'Premier Carré d\'Élargissement (G1 - 4 Trous • 1 Cartouche TOVEX 100g)',
    expertTag: '💣 Pyrotechnie : Expansion progressive G1',
    body: [
      "À +25 millisecondes, le bouchon a expulsé la roche centrale et la cavité 60×60 cm est totalement dégagée.",
      "Les 4 trous du Groupe 1 détachent un prisme en diagonale vers le vide central. Le fardeau effectif est calibré à B1 ≈ 0,22 m (entraxe 30-35 cm).",
      "Amorçage G1 : 1 seule cartouche de TOVEX 100g en fond de trou suffit car la roche bénéficie de la surface libre créée par le bouchon."
    ],
    showSchema: true,
    highlightStep: 'g1',
    schemaType: '12m2',
    metrics: [
      { label: 'Délai Nonel', value: '+25', unit: 'ms (D1)' },
      { label: 'Fardeau B1', value: '~0.22', unit: 'mètres' },
      { label: 'TOVEX par Trou', value: '1', unit: 'cart. (100g)' },
      { label: 'Trous du Groupe', value: '4', unit: 'trous' }
    ]
  },
  {
    kicker: 'EXPANSION GROUPE 2 (D2 +50 ms)',
    title: 'Deuxième Carré d\'Élargissement (G2 - 4 Trous • 1 Cartouche TOVEX 100g)',
    expertTag: '💣 Pyrotechnie : Expansion progressive G2',
    body: [
      "À +50 millisecondes, le Groupe 2 prend le relais pour détruire les arêtes du premier carré et élargir la cavité à une section de 1,60 m × 1,60 m.",
      "Le fardeau nominal passe à B2 ≈ 0,38 m. La roche se détache facilement avec une faible consommation d'énergie spécifique.",
      "Amorçage G2 : 1 cartouche TOVEX 100g + 0,79 m d'ANFO + 76 cm de bourrage d'argile hermétique."
    ],
    showSchema: true,
    highlightStep: 'g2',
    schemaType: '12m2',
    metrics: [
      { label: 'Délai Nonel', value: '+50', unit: 'ms (D2)' },
      { label: 'Section Ouverte', value: '1.60×1.60', unit: 'm' },
      { label: 'Fardeau B2', value: '~0.38', unit: 'mètres' },
      { label: 'TOVEX par Trou', value: '1', unit: 'cart. (100g)' }
    ]
  },
  {
    kicker: 'EXPANSION GROUPE 3 (D3 +75 ms)',
    title: 'Troisième Carré d\'Élargissement (G3 - 4 Trous • 1 Cartouche TOVEX 100g)',
    expertTag: '💣 Pyrotechnie : Abattage principal G3 & G4',
    body: [
      "À +75 millisecondes, le Groupe 3 prend le relais pour détruire les arêtes du deuxième carré et élargir la cavité à 2,40 m × 2,40 m.",
      "Le fardeau nominal passe à B3 ≈ 0,55 m. Grâce aux surfaces libres déjà créées par le bouchon et les groupes G1/G2, la roche se détache sans résistance excessive.",
      "Amorçage G3 : 1 cartouche TOVEX 100g en fond de trou + 0,79 m d'ANFO en colonne continue + 76 cm de bourrage géomécanique d'argile."
    ],
    showSchema: true,
    highlightStep: 'g3',
    schemaType: '12m2',
    metrics: [
      { label: 'Délai Nonel', value: '+75', unit: 'ms (D3)' },
      { label: 'Section Ouverte', value: '2.40×2.40', unit: 'm' },
      { label: 'Fardeau B3', value: '~0.55', unit: 'mètres' },
      { label: 'TOVEX par Trou', value: '1', unit: 'cart. (100g)' }
    ]
  },
  {
    kicker: 'EXPANSION GROUPE 4 (D4 +100 ms)',
    title: 'Quatrième Carré d\'Expansion (G4 - 4 Trous • Décharge Pré-Contour)',
    expertTag: '💣 Pyrotechnie : Abattage principal G3 & G4',
    body: [
      "À +100 millisecondes, le Groupe 4 (4 trous médians) s'active pour former la couronne tampon finale (fardeau B4 ≈ 0,70 m).",
      "Rôle Géomécanique Clé de G4 : Il soulage et décharge la masse de roche devant les parements, la voûte et le radier.",
      "Protection du Profil : Grâce à G4, les trous de contour n'auront plus à cisailler qu'une épaisseur contrôlée de 50 cm, garantissant des parois lisses sans sur-profil."
    ],
    showSchema: true,
    highlightStep: 'g4',
    schemaType: '12m2',
    metrics: [
      { label: 'Délai Nonel', value: '+100', unit: 'ms (D4)' },
      { label: 'Fardeau B4', value: '~0.70', unit: 'mètres' },
      { label: 'Épaisseur Résiduelle', value: '50', unit: 'cm' },
      { label: 'TOVEX par Trou', value: '1', unit: 'cart. (100g)' }
    ]
  },
  {
    kicker: 'PROFILAGE RADIER & PAREMENTS',
    title: 'Découpe du Radier (Sole) et des Parements (Flancs Verticaux)',
    expertTag: '⚡ Foration : Profilage du radier & Parements',
    body: [
      "• Trous de Radier (4 trous à D5 +125 ms) : Forés avec un piqué (angle vers le bas) de 3° à 5° afin de découper une sole parfaitement plane sans ressauts ni bosses pour le passage fluide des chargeuses LHD.",
      "• Trous de Parements (6 trous à D5 +125 ms) : 3 trous à gauche et 3 trous à droite forés avec une dépouille de 2° à 3° vers l'extérieur pour calibrer la largeur de 3,80 m.",
      "Amorçage Radier : 1 cartouche TOVEX 100g au fond, 0,79 m d'ANFO et bourrage compacté de 76 cm (zone abattage standard).",
      "Amorçage Parements : 1 cartouche TOVEX 100g au fond, charge allégée de 0,95 m d'ANFO et bourrage compacté de 75 cm (zone de contour, comme la Voûte, pour éviter le sur-profil)."
    ],
    showSchema: true,
    highlightStep: 'radier_parements',
    schemaType: '12m2',
    metrics: [
      { label: 'Trous de Radier', value: '4', unit: 'Piqué 3°-5°' },
      { label: 'Trous Parements', value: '6', unit: 'Dépouille 2°-3°' },
      { label: 'Largeur Utile', value: '3.80', unit: 'mètres' },
      { label: 'Délai Détonation', value: '+125', unit: 'ms (D5)' }
    ]
  },
  {
    kicker: 'DÉCOUPE DOUCE DE VOÛTE (D5/D6 EN DERNIER)',
    title: 'La Voûte : Découpe de Sécurité & Profil Auto-Portant',
    expertTag: '🪨 Géotechnique : Stabilité du toit & Découpe douce',
    body: [
      "• Règle Pyrotechnique Absolue : Les 3 trous de voûte détonent TOUJOURS en tout dernier délai (+150 ms / D6) après évacuation complète de toute la roche inférieure.",
      "• Mécanisme de Soulagement : La charge de voûte casse vers un espace entièrement libre. Les gaz d'explosion s'échappent vers le bas sans fracturer le toit rocheux.",
      "• Charge Allégée & Bourrage Allongé : Bourrage étendu à 70-75 cm et charge d'ANFO réduite pour former un arc ogival régulier auto-portant, réduisant les chutes de blocs et le boulonnage."
    ],
    showSchema: true,
    highlightStep: 'voute',
    schemaType: '12m2',
    safety: "Interdiction formelle de faire détoner la voûte en même temps ou avant les parements et l'abattage !",
    metrics: [
      { label: 'Trous Voûte', value: '3', unit: '1 Clé + 2 Flancs' },
      { label: 'Délai Voûte', value: 'Dernier', subtext: 'Échelon final' },
      { label: 'Bourrage Voûte', value: '70-75', unit: 'cm' },
      { label: 'Économie Boulonnage', value: 'Jusqu\'à 50', unit: '%' }
    ]
  },
  {
    kicker: 'PLAN DE CHARGEMENT GLOBAL (TOVEX + ANFO)',
    title: 'Bilan Matière Certifié : 41 TOVEX 100g (4,10 kg) + ~25,1 kg ANFO',
    expertTag: '💣 Pyrotechnie : Bilan matière & Chargement global',
    body: [
      "Bilan pondéral certifié pour la volée 12m² SMI (35 trous chargés • Barre 1,80 m • Profondeur utile 1,70 m) :",
      "1. TOVEX Bouchon (6 trous chargés) : 2 cartouches de 100g (200g) par trou = 1,20 kg (12 cartouches) en amorce, complétées par ~0,91 kg d'ANFO par trou (1,00 m × 0,91 kg/m, soit ~5,4 kg pour les 6 trous). Confinement maximal.",
      "2. TOVEX Autres Trous (29 trous chargés) : 1 cartouche de 100g par trou = 2,90 kg (29 cartouches) en amorce, complétées par ~0,72 kg d'ANFO par trou (0,79 m × 0,91 kg/m, le reste des ~19,7 kg d'ANFO de la volée). Massif déconfiné.",
      "3. TOTAL TOVEX VOLÉE : 41 cartouches de 100g = 4,10 kg.",
      "4. ANFO (Nitrate-Fioul) : Injecté pneumatiquement à 5 bars (~0,95 kg par trou = 33 à 35 kg pour la volée complète).",
      "5. Bourrage Argileux : 76 cm d'argile compactée (laissant 0,79 m de colonne active utile par trou)."
    ],
    ruleOfArt: "Règle Boutefeu : 41 cartouches TOVEX 100g + ~25,1 kg ANFO + 76 cm d'argile = 1,70 m net d'avancement sans aucun culot !",
    metrics: [
      { label: 'Cartouches TOVEX 100g', value: '41', unit: 'cartouches' },
      { label: 'Masse TOVEX', value: '4.10', unit: 'kg' },
      { label: 'Masse ANFO', value: '~25.1', unit: 'kg' },
      { label: 'Masse Totale Explosifs', value: '~29.2', unit: 'kg' }
    ]
  },
  {
    kicker: 'BOURRAGE 1/3 — LOI UNIVERSELLE Lb = Kb × D',
    title: 'Calcul du Bourrage Lb = Kb × D selon la Résistance de la Roche',
    expertTag: '🪨 Géomécanique : Calcul du bourrage (Loi Konya)',
    body: [
      "1. Formule Universelle Langefors-Konya : Lb = Kb × D (Diamètre D = 38 mm = 3,8 cm). La longueur de bourrage dépend de la résistance en compression simple (UCS) du massif :",
      "   • Roche Très Dure (> 150 MPa) : Kb = 14 à 16 ➔ Lb = 55 à 60 cm",
      "   • Massif à Dominance Moyenne avec Passages Durs (Cas : Roches SMI, 80-150 MPa) : Kb = 20 ➔ Lb = 20 × 3,8 cm = 76 cm (0,76 m)",
      "   • Roche Tendre ou Fracturée (< 50 MPa) : Kb = 20 à 25 ➔ Lb = 76 à 95 cm",
      "2. Rôle du Bourrage de 76 cm (Cas : Roches SMI) : Il scelle les ~10 000 bars de pression de gaz de la colonne ANFO active de 0,79 m (pression quasi-statique de confinement, distincte du pic de détonation instantané du TOVEX en fond de trou).",
      "3. Conséquence de l'Omission du Bourrage : 90% de l'énergie s'échappe en souffle arrière ('coup de canon'), provoquant un culot résiduel systématique de 50 cm."
    ],
    customGraphic: 'bourrage_cut',
    ruleOfArt: "Règle d'Art : Calculer Kb × D = 20 × 3,8 cm = 76 cm d'argile compactée = Zéro culot et confinement total des gaz !",
    metrics: [
      { label: 'Formule', value: 'Lb = Kb × D', subtext: 'Langefors-Konya' },
      { label: 'Coefficient Kb (SMI)', value: '20', subtext: 'Dureté 80-150 MPa' },
      { label: 'Longueur Bourrage', value: '76', unit: 'cm' },
      { label: 'Colonne Active Utile', value: '0.79', unit: 'mètres' }
    ]
  },
  {
    kicker: 'SOUFFLAGE & CONTRÔLE AVANT CHARGEMENT',
    title: 'Soufflage Pneumatique à 6 Bars & Canne Antistatique Obligatoire',
    expertTag: '🛡️ Sécurité : Soufflage pneumatique & Contrôle',
    body: [
      "1. Soufflage Systématique des 38 Trous : Après la foration et AVANT d'introduire tout explosif, insérer la canne pneumatique jusqu'en butée au fond de chaque trou.",
      "2. Canne et Tuyaux Antistatiques Certifiés : L'air comprimé à 6 bars génère des frottements électrostatiques. Utiliser exclusivement des flexibles et cannes semi-conductrices en PEHD pour éliminer tout risque d'étincelle.",
      "3. Expulsion Totale de l'Eau et des Boues : L'ANFO est soluble dans l'eau ; la boue noie la colonne et empêche le TOVEX de coller à la roche.",
      "4. Contrôle de Profondeur au Fouloir : Mesurer les 1,70 m effectifs. Tout trou comblé de déblais doit être re-soufflé immédiatement."
    ],
    customGraphic: 'drilling_clean',
    safety: "Consigne Vitale : Ne jamais charger un trou humide ou encombré sans l'avoir soufflé à fond à l'air comprimé 6 bars !",
    metrics: [
      { label: 'Pression Soufflage', value: '6', unit: 'bars' },
      { label: 'Outil', value: 'Canne PEHD', subtext: 'Semi-conductrice' },
      { label: 'Propreté Fond', value: '100', unit: '% sec' },
      { label: 'Profondeur Contrôlée', value: '1.70', unit: 'mètres' }
    ]
  },
  {
    kicker: 'BOURRAGE 2/3 — ZONAGE SPATIAL DU FRONT',
    title: 'Bourrage Différencié : Bouchon vs Abattage vs Voûte & Parements',
    expertTag: '🪨 Géomécanique : Zonage spatial du bourrage',
    body: [
      "Pourquoi adapte-t-on la longueur de bourrage selon les zones du front de taille ?",
      "1. Bouchon Central (0 ms - Confinement Maximal) : Bourrage plus court de 50 à 55 cm (14 × D). On maximise la charge d'explosif (1,15-1,20 m) pour broyer le prisme central sans surface libre.",
      "2. Abattage / Reins (G1 à G4) : Bourrage standard de 76 cm (20 × D). Équilibre parfait entre fracturation et confinement.",
      "3. Voûte & Parements (Découpage Lisse) : Bourrage allongé de 70 à 75 cm (18-20 × D) et charge allégée pour éviter tout sur-profil (overbreak) et sécuriser les épontes."
    ],
    customGraphic: 'bourrage_zonage',
    ruleOfArt: "Règle Géomécanique : Adapter le bourrage par zone maximise l'arrachement au centre et préserve la tenue mécanique des parois !",
    metrics: [
      { label: 'Bourrage Bouchon', value: '50-55', unit: 'cm (14 × D)' },
      { label: 'Bourrage Abattage', value: '76', unit: 'cm (20 × D)' },
      { label: 'Bourrage Voûte/Contour', value: '70-75', unit: 'cm (18-20 × D)' },
      { label: 'Préservation Profil', value: '100', unit: '%' }
    ]
  },
  {
    kicker: 'BOURRAGE 3/3 — MATÉRIAU ARGILEUX & PROTECTION NONEL',
    title: 'Argile Plastique, Protection du Tube Nonel & Fouloir Bois',
    expertTag: '🛡️ Sécurité : Bourrage argileux & Protection Nonel',
    body: [
      "1. Pourquoi l'Argile Plastique en Souterrain ? Dans les trous ascendants de voûte (+15° à +30°), le sable ou gravillon s'écoulerait par gravité. L'argile compactée adhère aux parois et subit une expansion hydrostatique autobloquante sous les ~10 000 bars de la colonne ANFO.",
      "2. Matériaux Interdits : Interdiction absolue d'utiliser des poussières de forage sèches (drill dust) ou des cailloux anguleux qui cisaillent le tube Nonel sous l'effet de l'onde de choc.",
      "3. Protection du Tube Nonel : Maintenir le tube Nonel tendu le long de la génératrice supérieure du trou lors de l'enfoncement de l'argile pour éviter tout pincement.",
      "4. Fouloir Bois Antistatique Obligatoire : Tasser par boudins successifs de 15 cm à la perche en bois. Barres métalliques en acier formellement interdites."
    ],
    customGraphic: 'bourrage_nonel',
    safety: "Alerte Boutefeu : Tube Nonel pincé ou sectionné = Non-détonation = Raté de tir dangereux (Misfire) !",
    metrics: [
      { label: 'Matériau Conforme', value: 'Argile', subtext: 'Plastique calibrée' },
      { label: 'Passes de Tassement', value: '15', unit: 'cm / passe' },
      { label: 'Outil Autorisé', value: 'Fouloir bois', subtext: 'Antistatique' },
      { label: 'Débris Forage', value: '0', unit: '% (Interdit)' }
    ]
  },
  {
    kicker: 'CHARGEMENT & AVANCEMENT 100%',
    title: 'Les 5 Gestes d\'Or du Boutefeu pour Arracher 1,70 m Net',
    expertTag: '🛡️ Sécurité : Les 5 gestes d\'or de l\'avancement',
    body: [
      "1. Souffler à Fond (6 Bars) : Introduire la canne antistatique jusqu'au fond pour évacuer 100% de l'eau et des boues.",
      "2. Caler le TOVEX en Butée : Pousser la cartouche d'amorce au fouloir bois jusqu'au contact franc de la roche au fond.",
      "3. Injecter l'ANFO en Continu : Remonter le flexible lentement à vitesse constante pour former une colonne homogène de 0,79 m sans poches d'air.",
      "4. Bourrer à l'Argile (76 cm) : Tasser les boudins d'argile hermétiques au fouloir bois tout en maintenant le tube Nonel tendu.",
      "5. Contrôler le Peigne de Raccordement : Vérifier visuellement chaque connecteur de surface et la ligne de tir avant repli et mise à feu."
    ],
    customGraphic: 'gestes_boutefeu',
    ruleOfArt: "Règle de Chantier : Appliquer rigoureusement les 5 gestes d'or = 1,70 m forés = 1,70 m abattus au marinage sans culot !",
    metrics: [
      { label: '1. Soufflage', value: '6 bars', subtext: 'Continu au fond' },
      { label: '2. TOVEX', value: 'Butée', subtext: 'Fond franc' },
      { label: '3. ANFO', value: '0.79 m', subtext: 'Colonne continue' },
      { label: '4. Bourrage', value: '76 cm', subtext: 'Argile scellée' }
    ]
  },
  {
    kicker: 'TABLEAU DES DOSES PAR TROU & POINTAGE MAGASIN',
    title: 'Guide Pratique de Dosage des Explosifs & Pointage Terrain',
    expertTag: '📋 Phase : Tableau des doses & Pointage magasin',
    body: [
      "1. Bouchon (6 trous chargés D0) : 2 cartouches TOVEX 100g (200g) + 1,00 m d'ANFO + 55 cm de bourrage. Total zone = 12 cartouches (1,20 kg).",
      "2. Reins / Abattage (16 trous G1 à G4) : 1 cartouche TOVEX 100g + 0,79 m d'ANFO + 76 cm de bourrage. Total zone = 16 cartouches (1,60 kg).",
      "3. Parements (6 trous) : 1 cartouche TOVEX 100g + 0,95 m d'ANFO (charge allégée, comme la Voûte) + 75 cm de bourrage. Total zone = 6 cartouches (0,60 kg).",
      "4. Voûte (3 trous) : 1 cartouche TOVEX 100g + charge allégée (0,95 m ANFO) + 75 cm de bourrage. Total zone = 3 cartouches (0,30 kg).",
      "5. Radier (4 trous) : 1 cartouche TOVEX 100g + 0,79 m d'ANFO bien tassé + 76 cm de bourrage (piqué 3°-5°). Total zone = 4 cartouches (0,40 kg)."
    ],
    customGraphic: 'tableau_doses',
    ruleOfArt: "Pointage Magasin : 12 (Bouchon) + 16 (Reins) + 6 (Parements) + 3 (Voûte) + 4 (Radier) = Exactement 41 cartouches TOVEX 100g (4,10 kg) !",
    metrics: [
      { label: 'TOVEX Bouchon', value: '200', unit: 'g / trou' },
      { label: 'TOVEX Autres', value: '100', unit: 'g / trou' },
      { label: 'Total TOVEX Volée', value: '41', unit: 'cartouches (4,10 kg)' },
      { label: 'Total ANFO Volée', value: '~25.1', unit: 'kg' }
    ]
  },
  {
    type: 'synthesis',
    kicker: 'SYNTHÈSE GÉOMÉCANIQUE & BILAN DE VOLÉE',
    title: 'Bilan d\'Abattage, Ratios Économiques & Rendement SMI 12m²',
    expertTag: '📋 Phase : Synthèse géomécanique & Bilan de volée',
    body: [
      "• Section & Foration : Section brute 12 m² | 38 trous au total (35 chargés en Ø 38 mm + 3 trous vides de décompression).",
      "• Volume & Tonnage Abattu par Volée : 12 m² × 1,70 m net = 20,4 m³ en place. Avec une densité roche de 2,7 t/m³, chaque volée produit ~55 tonnes de minerai.",
      "• Consommation Spécifique d'Explosif (Facteur de Poudre) : ~38 kg d'explosifs totaux pour 20,4 m³ = 1,86 kg/m³ (soit ~0,69 kg/tonne), ratio optimal en roche dure sans sur-broyage.",
      "• Séquence Temporelle Validée : Bouchon D0 (0 ms) → G1 (25 ms) → G2 (50 ms) → G3 (75 ms) → G4 (100 ms) → Radier & Parements D5 (125 ms) → Voûte D6 (+150 ms en dernier).",
      "• Bourrage Hermétique : 76 cm d'argile compactée au fouloir bois = Scellement des ~10 000 bars de la colonne ANFO et arrachement net de 1,70 m sans aucun culot !"
    ],
    metrics: [
      { label: 'Volume Abattu', value: '~20.4', unit: 'm³ en place' },
      { label: 'Tonnage Volée', value: '~55', unit: 'tonnes' },
      { label: 'Facteur de Poudre', value: '1.86', unit: 'kg/m³' },
      { label: 'Rendement Avancement', value: '≥ 98', unit: '%' }
    ]
  },
  {
    type: 'quiz',
    kicker: 'TEST DE VALIDATION TECHNIQUE CERTIFIANTE',
    title: 'Évaluation des Connaissances : Galerie 12m² SMI (38 Trous)',
    expertTag: '🎯 Évaluation : Test de compétences & Validation technique',
    body: ["Testez votre maîtrise technique et pyrotechnique du plan de tir SMI 12m²."],
    quiz: {
      question: "Dans le plan de tir standard Galerie 12m² SMI (38 trous), pourquoi les 6 trous de bouchon reçoivent-ils 2 cartouches de TOVEX 100g (200g) à 0 ms, et quelle longueur de bourrage d'argile applique-t-on en abattage ?",
      options: [
        "Pour réduire les fumées de tir, avec 30 cm de poussière de forage",
        "Pour surmonter le confinement triaxial maximal au cœur du massif et ouvrir la fenêtre 60×60 cm vers les 3 vides, avec 76 cm (Lb = 20 × D) d'argile compactée",
        "Pour forer plus rapidement la roche tendre, avec 10 cm de gravier sec",
        "Parce que les trous vides sont également amorcés avec du cordeau détonant"
      ],
      correctAnswer: 1,
      explanation: "Le plan 12m² SMI compte exactement 38 trous (35 chargés + 3 vides). Les 6 trous de bouchon reçoivent 2 cartouches TOVEX 100g (200g) pour pulvériser le massif vierge confiné et créer la fenêtre ouverte de 60×60 cm à 0 ms. La formule universelle Lb = 20 × D donne exactement 76 cm d'argile compactée pour sceller la colonne utile de 0,79 m d'explosif."
    }
  }
];

// ==========================================
// 2. MODULE 12M² INTERNATIONAL (LANGEFORS)
// ==========================================
const SLIDES_12M2_INTL: Slide[] = [
  {
    type: 'intro',
    kicker: 'STANDARD INTERNATIONAL 12M²',
    title: 'Galerie 12m² Dimensionnement Langefors-Kihlström',
    expertTag: '🎓 Formateur & Ingénieur Mines',
    body: [
      "Le standard international 12m² (3,8m × 3,5m) applique la méthode suédoise de Langefors & Kihlström pour le calcul rigoureux des carrés d'expansion.",
      "Le plan de tir comprend exactement 38 trous au total : 6 trous vides de décompression réalésés à Ø 102 mm (méthode Langefors-Kihlström) + 32 trous chargés (taillant Ø 38 mm).",
      "Objectif de production : Avancement net de 1,70 m sans aucun culot résiduel, avec un facteur de poudre optimisé à 2,00 kg/m³."
    ],
    metrics: [
      { label: 'Section Utile', value: '12', unit: 'm²' },
      { label: 'Total Trous', value: '38', subtext: '32 Chargés + 6 Vides Ø102mm' },
      { label: 'Avancement Net', value: '1.70', unit: 'm / volée' },
      { label: 'Rendement Visé', value: '100', unit: '%' }
    ]
  },
  {
    type: 'sommaire',
    kicker: 'SOMMAIRE INTERACTIF',
    title: 'Table des Matières : 12m² Langefors & Dimensionnement',
    expertTag: '🎓 Concepteur Pédagogique',
    body: ["Cliquez sur une slide pour y accéder directement pendant votre présentation."]
  },
  {
    kicker: 'OUTILLAGE & TAILLANTS Ø38 MM',
    title: 'Taillants Uniques Ø 38 mm & Longueur Utile 1,70 m',
    expertTag: '⚡ Expert Forage & Outillage',
    body: [
      "1. Taillant Ø 38 mm : Les 32 trous chargés sont forés au taillant Ø 38 mm. Les 6 trous vides du bouchon sont forés au même Ø 38 mm puis réalésés à Ø 102 mm (méthode Langefors-Kihlström — voir slide dédiée).",
      "2. Fleuret de Forage 1,80 m : Longueur utile de forage = 1,70 m net après déduction de l'emmanchement dans le marteau.",
      "3. Pression de Fonctionnement : Le marteau perforateur T23 doit être alimenté à 6 bars de pression d'air constante pour maintenir une vitesse de pénétration de 35 à 45 cm/min."
    ],
    metrics: [
      { label: 'Diamètre Forage', value: '38', unit: 'mm (Unique)' },
      { label: 'Longueur Fleuret', value: '1.80', unit: 'mètres' },
      { label: 'Profondeur Utile', value: '1.70', unit: 'mètres' },
      { label: 'Pression Marteau', value: '6', unit: 'bars' }
    ]
  },
  {
    kicker: 'PLAN DE TIR GLOBAL 12M²',
    title: 'Architecture des 38 Trous & Équilibre Géomécanique',
    expertTag: '🎓 Concepteur & Expert Explosifs',
    body: [
      "Le plan de tir 12m² Langefors répartit les 38 trous selon les lois d'ouverture de l'École Suédoise :",
      "• 6 Trous Vides Réalésés Ø 102 mm : Disposés en 2 colonnes de 3 (gauche et droite), méthode Langefors-Kihlström.",
      "• 3 Trous de Bouchon Chargés (D0 à 0 ms) : Colonne centrale entre les 2 colonnes de vides. TOVEX renforcé (400g/trou) + ANFO complémentaire.",
      "• 16 Trous d'Abattage / Reins (G1 à G4) : 4 carrés d'expansion progressifs (D1 à D4), identiques à la méthode SMI une fois la fenêtre 60×60cm ouverte.",
      "• 4 Trous de Radier + 6 Trous de Parements + 3 Trous de Voûte : 13 trous de contour final."
    ],
    showSchema: true,
    highlightStep: 'tous',
    schemaType: '12m2_intl'
  },
  {
    kicker: 'LES 4 FAMILLES DU GABARIT 12M²',
    title: 'Organisation Spatiale des 38 Trous au Front',
    expertTag: '🎓 Formateur Terrain & Maître Boutefeu',
    body: [
      "1. Le Bouchon (Cœur Rouge) : 6 trous vides réalésés Ø102mm + 3 trous chargés à 0 ms (D0). C'est le moteur de la volée.",
      "2. Les Reins / Abattage (Zone Orange) : 16 trous répartis en 4 carrés concentriques (G1, G2, G3, G4).",
      "3. La Voûte (Zone Bleue) : 3 trous détonant en dernier (D5 à +125 ms) pour découper un arc auto-portant.",
      "4. Le Radier & Parements (Zone Verte) : 4 trous de sole inclinés vers le bas et 6 trous de parois latérales."
    ],
    customGraphic: 'familles_trous',
    ruleOfArt: "Règle Boutefeu : 3 bouchon + 16 reins + 4 radier + 6 parements + 3 voûte = 32 chargés (+ 6 vides = 38 trous).",
    metrics: [
      { label: 'Bouchon', value: '3 + 6', subtext: '3 Chargés + 6 Vides' },
      { label: 'Abattage Reins', value: '16', unit: 'trous (G1-G4)' },
      { label: 'Radier & Murs', value: '10', unit: 'trous (4 radier + 6 parements)' },
      { label: 'Voûte Toit', value: '3', unit: 'trous (D5 final)' }
    ]
  },
  {
    kicker: 'MÉTHODOLOGIE DU FOREUR',
    title: 'Chronologie de Forage : Du Centre vers les Bords',
    expertTag: '⚡ Chef Foreur & Maître Mineur',
    body: [
      "1. Étape 1 — Les 6 Trous Vides : Forer en premier les 2 colonnes de 3 trous vides avec un parallélisme parfait (niveau à bulle), puis réaléser à Ø102mm.",
      "2. Étape 2 — Les 3 Trous du Bouchon : Forer les 3 trous de la colonne centrale, entre les deux colonnes de vides, à 15 cm d'espacement.",
      "3. Étape 3 — Les 16 Trous d'Abattage : Forer les 4 carrés d'élargissement G1, G2, G3 et G4 en progressant vers l'extérieur.",
      "4. Étape 4 — Le Radier, Parements & Voûte : Finir par les 4 trous du radier (piqués vers le bas), les parements et la voûte."
    ],
    ruleOfArt: "Règle du Foreur : Toujours forer du centre vers la périphérie. Si on commence par les bords, la fatigue et les déviations ruinent le bouchon !",
    metrics: [
      { label: '1. Vides Centraux', value: '6', unit: 'trous Ø102mm' },
      { label: '2. Bouchon D0', value: '3', unit: 'trous' },
      { label: '3. Reins G1-G4', value: '16', unit: 'trous' },
      { label: '4. Contour Total', value: '13', unit: 'trous' }
    ]
  },
  {
    kicker: 'PRÉCISION DU FORAGE — CULOT ZÉRO',
    title: 'Pourquoi 5° de Déviation Volent 50 cm d\'Avancement ?',
    expertTag: '🪨 Expert Géotechnique & Foration',
    body: [
      "1. Parallélisme Rigoureux (90°) : Les trous forés parallèles conservent un espacement constant de 30 cm sur toute la longueur.",
      "2. Déviation de 5° : 5° d'écart à la gueule = 65 cm d'écartement au fond du trou ! L'explosif au fond est trop dispersé pour rompre la roche.",
      "3. Conséquence Directe : La volée s'arrête net à 1,20 m, laissant un culot résiduel de 50 cm et gaspillant 30% des explosifs."
    ],
    customGraphic: 'deviation_forage',
    safety: "Consigne Foreur : Toujours aligner la glissière du marteau parfaitement perpendiculaire au front. Ne jamais 'ouvrir' les angles !",
    metrics: [
      { label: 'Angle Forage Cible', value: '90', unit: 'degrés' },
      { label: 'Tolérance Écart', value: '< 1', unit: 'degré' },
      { label: 'Perte si Déviation', value: '-50', unit: 'cm (Culot)' },
      { label: 'Rendement Parallèle', value: '100', unit: '%' }
    ]
  },
  {
    kicker: 'BOUCHON LANGEFORS-KIHLSTRÖM D0',
    title: 'Le Bouchon à 6 Vides Réalésés & 3 Chargés Renforcés (400g TOVEX à 0 ms)',
    expertTag: '⚡ Expert Forage & Abattage',
    body: [
      "Méthode suédoise : cluster carré compact 3×3 — colonne gauche (3 vides), colonne centrale (3 chargés), colonne droite (3 vides), tous forés à Ø38mm puis les 6 vides réalésés à Ø 102 mm.",
      "Chacun des 3 trous chargés reçoit 4 cartouches de TOVEX 100g (soit 400g par trou = 1,20 kg au total), une charge doublée par rapport à SMI car chaque trou doit fragmenter un volume de roche deux fois plus grand (3 trous au lieu de 6 pour la même ouverture).",
      "Détonation instantanée à 0 ms (D0) : la roche est pulvérisée vers les 6 vides réalésés, créant la même fenêtre de libération de 60 × 60 cm que la méthode SMI."
    ],
    showSchema: true,
    highlightStep: 'bouchon',
    schemaType: '12m2_intl',
    metrics: [
      { label: 'Trous Vides Réalésés', value: '6', unit: 'Ø 102mm' },
      { label: 'Trous Chargés Bouchon', value: '3', unit: '0 ms (D0)' },
      { label: 'TOVEX / Trou Bouchon', value: '400', unit: 'g (4 cartouches)' },
      { label: 'Masse TOVEX Bouchon', value: '1.20', unit: 'kg (12 cartouches)' }
    ]
  },
  {
    kicker: 'POURQUOI CETTE MÉTHODE ? EXPLICATION COMPLÈTE',
    title: 'Le Bouchon International Expliqué : Réalésage, Dosage & Sources',
    expertTag: '🎓 Ingénieur Explosifs & Recherche Documentaire',
    body: [
      "1. Pourquoi réaléser les vides à Ø102mm ? La science confirme qu'un trou vide plus large améliore la fissuration radiale autour de lui (source : brevet d'ingénierie minière sur les méthodes de dégagement de front). C'est la raison pour laquelle la méthode Langefors classique utilise historiquement un ou plusieurs gros trous vides plutôt que des petits trous au même diamètre que le reste — contrairement à SMI qui garde Ø38mm partout par choix pratique d'équipement.",
      "2. Pourquoi 3 trous chargés au lieu de 6 ? Une étude réelle sur la mine de Karadon confirme le principe : quand la géométrie change, il faut garder la concentration de charge constante par rapport au volume de roche à fragmenter, pas la masse totale. Avec 3 trous au lieu de 6 pour ouvrir la même fenêtre, chaque trou doit casser environ 2 fois plus de roche — donc chaque trou reçoit 2 fois plus de charge (400g au lieu de 200g).",
      "3. Pourquoi TOVEX ET ANFO, pas TOVEX seul ? Une étude publiée dans Scientific Reports (Nature, 2023) sur la conception des coupes en galerie établit que casser vers un trou vide rond demande une concentration de charge plus forte que casser vers une ouverture déjà dégagée — d'où le TOVEX renforcé. Mais le TOVEX seul (4 cartouches ≈ 55-60cm) ne remplit pas toute la colonne utile de 1,15m : sans ANFO pour compléter, il resterait une zone du trou sans aucun explosif, donc un risque de culot local. Le TOVEX répond à \"quelle puissance pour casser un massif ultra-confiné\", l'ANFO répond à \"comment remplir toute la longueur utile du trou\".",
      "4. Objectif final : cette méthode garantit un arrachement supérieur à 95% du métrage foré, conforme aux standards internationaux de bonne pratique (la littérature de référence cite ~90% comme pratique courante pour une volée standard — notre méthode vise au-delà grâce au réalésage et au dosage recalculé)."
    ],
    ruleOfArt: "Règle d'Ingénieur : Chaque choix de la méthode internationale (réalésage, dosage, double explosif) répond à un principe scientifique précis, jamais à un hasard de conception.",
    metrics: [
      { label: 'Bénéfice Réalésage', value: 'Fissuration', subtext: 'radiale améliorée' },
      { label: 'Ratio Charge/Trou', value: '×2', subtext: 'vs SMI (3 trous au lieu de 6)' },
      { label: 'Rôle TOVEX', value: 'Puissance', subtext: 'confinement extrême' },
      { label: 'Rôle ANFO', value: 'Remplissage', subtext: 'colonne complète' }
    ]
  },
  {
    kicker: 'MÉCANIQUE DU BOUCHON — LA FENÊTRE OUVERTE',
    title: 'Pourquoi le Bouchon Doit Sortir en Premier (0 ms) ?',
    expertTag: '⚡ Maître Boutefeu & Formateur Terrain',
    body: [
      "1. Dans la roche massive sans surface libre, les explosifs ne peuvent pas casser la montagne s'ils n'ont pas un espace vide pour pousser.",
      "2. Les 3 trous chargés du bouchon (D0 à 0 ms) broient la roche et l'éjectent vers les 6 trous vides réalésés, créant une 'fenêtre ouverte' de 60 × 60 cm — identique à celle de SMI.",
      "3. Dès que cette fenêtre est ouverte, tous les autres trous (reins, radier, voûte) se détendent et tombent facilement vers le vide sans forcer."
    ],
    customGraphic: 'bouchon_fenetre',
    ruleOfArt: "Règle Boutefeu : Si le bouchon s'ouvre à 100% ➔ 100% de la volée sort propre sans aucun culot !",
    metrics: [
      { label: 'Détonation Bouchon', value: '0', unit: 'ms (D0)' },
      { label: 'Fenêtre Ouverte', value: '60×60', unit: 'cm' },
      { label: 'Rendement Visé', value: '100', unit: '%' },
      { label: 'Culot Résiduel', value: '0', unit: 'cm' }
    ]
  },
  {
    kicker: 'EXPANSION G1 À G4 — MÊME MÉTHODE QUE SMI',
    title: 'Pourquoi G1 à G4 Réutilisent le Calcul SMI (Pas une Formule Langefors Distincte)',
    expertTag: '🎓 Concepteur & Expert Explosifs',
    body: [
      "Une fois que le bouchon international a ouvert sa fenêtre de 60×60 cm (la même taille que SMI), le problème géométrique restant est identique : agrandir ce carré jusqu'à couvrir la section complète de 3,80m × 3,50m. Cette expansion ne dépend pas de la méthode utilisée pour ouvrir le bouchon (Langefors-Kihlström ou Konya) — c'est la même roche, la même galerie, le même point de départ.",
      "• Groupe 1 (+25 ms) : 4 trous, burden B1 ≈ 0,22 m ➔ Cavité élargie (méthode identique à SMI).",
      "• Groupe 2 (+50 ms) : 4 trous, burden B2 ≈ 0,38 m ➔ Cavité élargie à 1,60 m × 1,60 m.",
      "• Groupe 3 (+75 ms) : 4 trous, burden B3 ≈ 0,55 m ➔ Cavité élargie à 2,40 m × 2,40 m.",
      "• Groupe 4 (+100 ms) : 4 trous, burden B4 ≈ 0,70 m, épaisseur résiduelle 50cm avant le contour final."
    ],
    showSchema: true,
    highlightStep: 'g1',
    schemaType: '12m2_intl'
  },
  {
    kicker: 'EXPANSION GROUPE 2 (50 ms)',
    title: 'Deuxième Carré d\'Élargissement (G2 à +50 ms)',
    expertTag: '🪨 Expert Géotechnique',
    body: [
      "À +50 ms, les 4 trous du Groupe 2 détonent dans la roche déjà déconfinée par G1 — même logique et mêmes valeurs que la méthode SMI, la fenêtre de départ étant identique.",
      "Amorçage : 1 cartouche de TOVEX 100g au fond + colonne d'ANFO en vrac.",
      "La roche s'effondre en ligne directe vers le centre ouvert, préparant le dégagement pour les groupes périphériques."
    ],
    showSchema: true,
    highlightStep: 'g2',
    schemaType: '12m2_intl'
  },
  {
    kicker: 'EXPANSION GROUPES 3 & 4 (75 à 100 ms)',
    title: 'Zone Tampon & Préparation du Profil (G3 & G4)',
    expertTag: '⚡ Expert Forage & Abattage',
    body: [
      "Les Groupes 3 (+75 ms) et 4 (+100 ms) abattent les volumes massifs latéraux pour dégager l'espace nécessaire au profilage — reprise directe de la méthode SMI validée, la géométrie de départ étant identique.",
      "Chaque trou contient 1 cartouche de TOVEX 100g et environ 1,05 kg d'ANFO.",
      "Ces 8 trous permettent d'absorber l'énergie sans reporter d'ébranlement sur la voûte et les parements rocheux."
    ],
    showSchema: true,
    highlightStep: 'g3',
    schemaType: '12m2_intl'
  },
  {
    kicker: 'PROFILAGE RADIER & PAREMENTS',
    title: 'Plongement du Radier (3° à 5°) & Parements Verticaux',
    expertTag: '⚡ Expert Forage & Abattage',
    body: [
      "• 4 Trous de Radier : Doivent impérativement être forés avec un plongement de 3° à 5° vers le sol pour éviter que le sol ne monte et garantir une sole plate pour le roulage.",
      "• 6 Trous de Parements : Forés verticaux avec un léger évasement de 1,5° pour maintenir la largeur de 3,80 m.",
      "• Amorçage : 1 cartouche de TOVEX 100g par trou + colonne d'ANFO bien tassée."
    ],
    showSchema: true,
    highlightStep: 'radier_parements',
    schemaType: '12m2_intl'
  },
  {
    kicker: 'DÉCOUPE DOUCE DE VOÛTE',
    title: 'Découpe Douce de Voûte (D5 en DERNIER à +125 ms)',
    expertTag: '⚡ Expert Forage & Abattage',
    body: [
      "• 3 Trous de Voûte : Détonation impérative en DERNIER à +125 ms (D5).",
      "• Pourquoi en Dernier ? Toute la roche située en dessous est déjà tombée à D0, G1, G2, G3, G4 et aux parements. Les trous de voûte n'ont plus aucune résistance en dessous.",
      "• Amorçage Doux : 1 seule cartouche de TOVEX 100g et charge d'ANFO allégée pour préserver la voûte naturelle sans fissurer le toit."
    ],
    showSchema: true,
    highlightStep: 'voute',
    schemaType: '12m2_intl'
  },
  {
    type: 'formula',
    kicker: 'DOSAGE EXPLOSIFS & BOURRAGE',
    title: 'Bilan Massique Volée 12m² (4,10 kg TOVEX + ~22,5 kg ANFO)',
    expertTag: '💣 Expert Explosifs & Chimiste',
    body: [
      "Bilan pour une volée de 1,70 m net en galerie 12m² (32 trous chargés) :",
      "1. TOVEX Bouchon (3 trous) : 4 cartouches de 100g par trou = 1,20 kg (12 cartouches).",
      "2. TOVEX Autres Trous (29 trous, identiques SMI) : 1 cartouche de 100g par trou = 2,90 kg (29 cartouches).",
      "3. TOTAL TOVEX VOLÉE : 41 cartouches de 100g = 4,10 kg de TOVEX (même total qu'avec 6 trous, grâce au dosage renforcé sur 3 trous).",
      "4. ANFO Bouchon (3 trous) : ≈0,55 kg par trou = ≈1,65 kg. ANFO Autres Trous (29 trous) : ~0,72 kg par trou = ~20,9 kg. Total ANFO ~22,5 kg.",
      "5. Bourrage Géomécanique : 50-55 cm au bouchon, 76 cm en abattage, 70-75 cm au contour (identique zonage SMI)."
    ],
    metrics: [
      { label: 'Total Cartouches TOVEX', value: '41', unit: 'cartouches 100g' },
      { label: 'Masse TOVEX Volée', value: '4.10', unit: 'kg' },
      { label: 'Masse ANFO Volée', value: '~22.5', unit: 'kg' },
      { label: 'Longueur Bourrage', value: '50-75', unit: 'cm (zoné)' }
    ]
  },
  {
    kicker: 'BOURRAGE 1/3 — LOI UNIVERSELLE & DURETÉ',
    title: 'Calcul du Bourrage Lb = Kb × D & Confinement (10 000 Bars)',
    expertTag: '💣 Chimiste Explosifs & Ingénieur Mines',
    body: [
      "1. Formule Géomécanique : Lb = Kb × D. En roche dure/moyenne SMI (80-150 MPa), Kb = 20 ➔ Lb = 20 × 38 mm = 76 cm (0,76 m) d'argile compactée.",
      "2. Confinement des Gaz : Le bourrage bloque l'onde de choc et force les gaz à 10 000 bars à fracturer la roche vers le vide central au lieu d'être éjectés en coup de canon.",
      "3. Colonne Active : Sur 1,70 m forés, 76 cm de bourrage laissent exactement 0,79 m de colonne active d'explosifs."
    ],
    customGraphic: 'bourrage_cut',
    ruleOfArt: "Règle de l'Expert : 76 cm d'argile compactée libèrent 0,79 m d'explosif utile et garantissent l'arrachement de 1,70 m net sans culot !",
    metrics: [
      { label: 'Formule Bourrage', value: '20 × D', subtext: 'Standard SMI' },
      { label: 'Longueur Bourrage', value: '76', unit: 'cm (0,76 m)' },
      { label: 'Colonne Explosif', value: '0.79', unit: 'mètres' },
      { label: 'Pression Enfermée', value: '10 000', unit: 'bars' }
    ]
  },
  {
    kicker: 'NETTOYAGE & CONTRÔLE AVANT CHARGEMENT',
    title: 'Soufflage Pneumatique 6 Bars & Contrôle de Profondeur',
    expertTag: '⚡ Maître Boutefeu & Expert Forage',
    body: [
      "1. Soufflage à 6 Bars Obligatoire : Introduire la canne pneumatique jusqu'au fond de chacun des 38 trous pour expulser l'eau et les boues de forage.",
      "2. Contrôle de Profondeur (1,70 m) : Sonder chaque trou avec le fouloir gradué avant de charger. Tout trou bouché par des boues doit être re-soufflé immédiatement.",
      "3. Zéro Humidité pour l'ANFO : L'ANFO perd 100% de son énergie s'il est au contact d'eau stagnante. Le soufflage garantit un trou sec et propre."
    ],
    customGraphic: 'drilling_clean',
    ruleOfArt: "Règle Boutefeu : Pas un seul gramme d'explosif dans un trou avant d'avoir vérifié sa profondeur (1,70 m) et son soufflage complet !",
    metrics: [
      { label: 'Pression Soufflage', value: '6', unit: 'bars' },
      { label: 'Profondeur Contrôlée', value: '1.70', unit: 'mètres' },
      { label: 'Trous Traités', value: '38', unit: 'trous' },
      { label: 'Propreté Cible', value: '100', unit: '% sec' }
    ]
  },
  {
    kicker: 'BOURRAGE 2/3 — ZONAGE SPATIAL DU FRONT',
    title: 'Bourrage Différencié : Bouchon vs Abattage vs Voûte',
    expertTag: '⚡ Ingénieur Géomécanique & Abattage',
    body: [
      "Pourquoi ne met-on pas la même longueur de bourrage sur tout le front ?",
      "1. Bouchon Central (0 ms) : Bourrage court de 50 à 55 cm (14 × D) avec 200g de TOVEX pour maximiser la brisance au cœur.",
      "2. Reins / Abattage (G1 à G4) : Bourrage nominal de 76 cm (20 × D) pour cisailler la masse de roche vers le vide.",
      "3. Voûte & Parements (Contour) : Bourrage allongé de 70 à 75 cm (18-20 × D) avec charge allégée pour préserver le toit et éliminer les chutes de blocs."
    ],
    customGraphic: 'bourrage_zonage',
    ruleOfArt: "Règle Géomécanique : Adapter le bourrage par zone optimise la fragmentation au centre et protège les parois !",
    metrics: [
      { label: 'Bourrage Bouchon', value: '50-55', unit: 'cm (14 × D)' },
      { label: 'Bourrage Abattage', value: '76', unit: 'cm (20 × D)' },
      { label: 'Bourrage Voûte', value: '70-75', unit: 'cm (18-20 × D)' },
      { label: 'Profil Préservé', value: '100', unit: '%' }
    ]
  },
  {
    kicker: 'BOURRAGE 3/3 — MATÉRIAU & SÉCURITÉ NONEL',
    title: 'Argile Plastique, Fil Nonel Tendu & Fouloir Bois',
    expertTag: '🛡️ Chimiste Explosifs & Maître Boutefeu',
    body: [
      "1. Pourquoi l'Argile Plastique ? Dans les trous ascendants de voûte, le sable s'écoule par gravité. L'argile compactée adhère aux parois et gonfle sous 10 000 bars.",
      "2. Protection du Tube Nonel : Maintenir le tube Nonel tendu le long de la génératrice supérieure pendant le bourrage. Un tube pincé ou sectionné = Raté de tir !",
      "3. Fouloir Bois Obligatoire : Tasser les boudins d'argile de 15 cm à la perche en bois. Outils métalliques strictement interdits."
    ],
    customGraphic: 'bourrage_nonel',
    safety: "Alerte Sécurité : Ne jamais forer dans un culot de tir non explosé. Contrôle visuel et maintien d'une distance de sécurité ≥ 20 cm !",
    metrics: [
      { label: 'Matériau Standard', value: 'Argile', subtext: 'Plastique compactée' },
      { label: 'Outil de Bourrage', value: 'Fouloir bois', subtext: 'Antistatique' },
      { label: 'Passes de Tassement', value: '15', unit: 'cm / boudin' },
      { label: 'Tolérance Tube Pincé', value: '0', unit: 'tolérance' }
    ]
  },
  {
    kicker: 'CHARGEMENT & AVANCEMENT 100%',
    title: 'Les 4 Gestes d\'Or du Boutefeu pour Arracher 1,70 m',
    expertTag: '🛡️ Maître Boutefeu & Expert Orica',
    body: [
      "1. Souffler à Fond (6 Bars) : Introduire la canne au contact du fond pour chasser 100% de l'eau et des boues de forage.",
      "2. Caler le TOVEX en Butée : Pousser l'amorce au fouloir bois jusqu'à sentir le contact dur de la roche au fond.",
      "3. Injecter l'ANFO en Continu : Remonter le flexible lentement pour former une colonne continue de 0,79 m sans trou d'air.",
      "4. Bourrer à l'Argile (76 cm) : Tasser les boudins d'argile hermétiques au fouloir bois tout en gardant le fil Nonel tendu."
    ],
    customGraphic: 'gestes_boutefeu',
    ruleOfArt: "Règle de Chantier : Appliquer les 4 gestes d'or = 1,70 m forés = 1,70 m abattus net au marinage !",
    metrics: [
      { label: 'Pression Soufflage', value: '6', unit: 'bars' },
      { label: 'Contact TOVEX', value: 'Butée', subtext: 'Fond de trou' },
      { label: 'Colonne ANFO', value: '0.79', unit: 'mètres' },
      { label: 'Bourrage Argile', value: '76', unit: 'cm (20 × D)' }
    ]
  },
  {
    kicker: 'TABLEAU DES DOSES PAR TROU 12M²',
    title: 'Guide Pratique de Dosage des Explosifs 12m²',
    expertTag: '💣 Maître Boutefeu & Chimiste Explosifs',
    body: [
      "1. Bouchon (3 trous chargés D0) : 4 cartouches TOVEX 100g (400g) + ≈0,55 kg d'ANFO + 50-55 cm de bourrage.",
      "2. Reins / Abattage (16 trous G1 à G4, identiques SMI) : 1 cartouche TOVEX 100g + 0,79 m d'ANFO + 76 cm de bourrage.",
      "3. Voûte (3 trous D5) : 1 cartouche TOVEX 100g + charge allégée d'ANFO + 75 cm de bourrage.",
      "4. Radier (4 trous sole) : 1 cartouche TOVEX 100g + 0,79 m d'ANFO bien tassé + 76 cm de bourrage (plongement 3°-5°)."
    ],
    customGraphic: 'tableau_doses',
    ruleOfArt: "Règle Boutefeu : Respecter ce tableau au gramme près garantit 100% de rendement sans sur-consommation !",
    metrics: [
      { label: 'TOVEX Bouchon', value: '400', unit: 'g / trou (3 trous)' },
      { label: 'TOVEX Autres', value: '100', unit: 'g / trou (29 trous)' },
      { label: 'Total TOVEX', value: '4.10', unit: 'kg (41 cartouches)' },
      { label: 'Total ANFO', value: '~22.5', unit: 'kg' }
    ]
  },
  {
    type: 'quiz',
    kicker: 'TEST DE VALIDATION TECHNIQUE',
    title: 'Évaluation : 12m² Langefors & Dimensionnement',
    expertTag: '🎓 Formateur Pédagogique',
    body: ["Validez vos compétences techniques sur le plan de tir 12m²."],
    quiz: {
      question: "Combien de trous forés au total comporte le plan de tir 12m² International et quelle est la dose de TOVEX dans les 3 trous de bouchon ?",
      options: [
        "32 trous au total et 100g de TOVEX par trou",
        "38 trous au total (32 chargés + 6 vides réalésés Ø102mm) et 4 cartouches de 100g (400g) par trou de bouchon",
        "42 trous au total et 300g de TOVEX par trou",
        "28 trous au total et pas de TOVEX"
      ],
      correctAnswer: 1,
      explanation: "Le standard International comporte exactement 38 trous (32 chargés + 6 vides réalésés à Ø102mm) avec 400g de TOVEX (4 cartouches de 100g) dans chacun des 3 trous de bouchon D0 — dosage doublé par rapport à SMI car chaque trou doit fragmenter deux fois plus de roche."
    }
  },
  {
    type: 'synthesis',
    kicker: 'FICHE MNÉMOTECHNIQUE DE CHANTIER',
    title: 'Aide-Mémoire de Terrain 12m² Dimensionnement',
    expertTag: '🎓 Synthèse Générale des 5 Experts',
    body: [
      "• SECTION & PLAN : 12 m² (3,8m × 3,5m) | 38 trous total (32 Chargés Ø38mm + 6 Vides réalésés Ø102mm)",
      "• OUTILLAGE : Fleuret 1,80 m (1,70 m utile) | Taillant unique Ø 38 mm | Pression marteau 6 bars",
      "• SOUFFLAGE : Canne pneumatique 6 bars en butée au fond pour expulser 100% de l'eau et des boues",
      "• BOUCHON (D0 à 0 ms) : 4 Cartouches TOVEX 100g (400g/trou) pour 3 trous chargés = 1,20 kg TOVEX",
      "• AUTRES TROUS : 1 Cartouche TOVEX 100g (100g/trou) pour 29 trous chargés (identiques SMI) = 2,90 kg TOVEX",
      "• TOTAL EXPLOSIFS : 4,10 kg TOVEX (41 cartouches 100g) + ~22,5 kg ANFO (Total volée 1,70m ≈ 26,6 kg)",
      "• SÉQUENCE NONEL : Bouchon D0 (0ms) → G1 (25ms) → G2 (50ms) → G3 (75ms) → G4 (100ms) → Radier/Parements (100-125ms) → Voûte D5 (125ms)",
      "• BOURRAGE : 76 cm d'argile compactée au fouloir bois pour sceller les 10 000 bars et arracher 1,70 m net sans culot !"
    ]
  }
];

// ==========================================
// 3. MODULE 9M² TRAÇAGE ÉTROIT
// ==========================================
const SLIDES_9M2: Slide[] = [
  {
    type: 'intro',
    kicker: 'TRAÇAGE ÉTROIT 9M² SMI',
    title: 'Galerie & Traçage 9m² SMI (28 Trous)',
    expertTag: '🎓 Formateur & Direction Minière',
    body: [
      "Le traçage 9m² SMI (3,0m × 3,0m) est le profil d'avancement rapide privilégié pour les sous-niveaux d'exploitation et galeries de recoupement.",
      "Optimisé avec exactement 28 trous au total : 1 trou vide central + 27 trous chargés (dont 4 au bouchon cylindrique compact D0).",
      "Objectif technique : Réduction du temps de forage de 35 minutes par volée tout en garantissant un arrachement net de 1,70 m sans aucun culot."
    ],
    metrics: [
      { label: 'Section Utile', value: '9', unit: 'm²' },
      { label: 'Total Trous', value: '28', subtext: '27 Chargés + 1 Vide' },
      { label: 'Bouchon Compact', value: '4 + 1', subtext: '4 Chargés + 1 Vide' },
      { label: 'Gain Temps Forage', value: '-35', unit: 'min / volée' }
    ]
  },
  {
    type: 'sommaire',
    kicker: 'SOMMAIRE INTERACTIF',
    title: 'Table des Matières : Traçage 9m² SMI',
    expertTag: '🎓 Concepteur Pédagogique',
    body: ["Sélectionnez la slide souhaitée pour une présentation ciblée."]
  },
  {
    kicker: 'OUTILLAGE & TAILLANTS Ø38 MM',
    title: 'Taillants Uniques Ø 38 mm & Gabarit 3,0m × 3,0m',
    expertTag: '⚡ Expert Forage & Outillage',
    body: [
      "1. Taillant Unique Ø 38 mm : L'ensemble des 28 trous (le trou vide central et les 27 trous chargés) sont forés avec le même taillant de Ø 38 mm. Le trou vide central est ensuite réalésé à Ø 76 mm dans une étape séparée.",
      "2. Fleuret 1,80 m : Longueur utile de forage = 1,70 m net après déduction de l'emmanchement dans le marteau perforateur T23.",
      "3. Pression Marteau 6 Bars : Vitesse de pénétration maintenue à 35-45 cm/min avec arrosage d'eau constant pour évacuer les boues."
    ],
    metrics: [
      { label: 'Diamètre Forage', value: '38', unit: 'mm (Unique)' },
      { label: 'Longueur Fleuret', value: '1.80', unit: 'mètres' },
      { label: 'Profondeur Utile', value: '1.70', unit: 'mètres' },
      { label: 'Pression Marteau', value: '6', unit: 'bars' }
    ]
  },
  {
    kicker: 'PLAN DE TIR GLOBAL 9M²',
    title: 'Architecture & Répartition des 28 Trous',
    expertTag: '🎓 Concepteur & Expert Explosifs',
    body: [
      "Le plan de tir 9m² SMI répartit rigoureusement les 28 trous au front de taille :",
      "• 1 Trou Vide Central (non chargé) + 4 Trous de Bouchon (D0 à 0 ms - Double TOVEX 200g/trou).",
      "• 12 Trous d'Abattage / Reins répartis en 3 groupes (G1, G2, G3 à 25ms, 50ms, 75ms) — Le Groupe 4 est supprimé.",
      "• 4 Trous de Radier (sole avec piqué 3°-5°) + 4 Trous de Parements (+100 ms).",
      "• 3 Trous de Voûte (+125 ms en DERNIER - D5) pour préserver le toit en arc auto-portant."
    ],
    showSchema: true,
    highlightStep: 'tous',
    schemaType: '9m2'
  },
  {
    kicker: 'LES 4 FAMILLES DU GABARIT 9M²',
    title: 'Organisation Spatiale des 28 Trous au Front',
    expertTag: '🎓 Formateur Terrain & Maître Boutefeu',
    body: [
      "1. Le Bouchon (Cœur Rouge) : 1 trou vide + 4 trous chargés à 0 ms (D0). C'est le moteur de la volée.",
      "2. Les Reins / Abattage (Zone Orange) : 12 trous répartis en 3 carrés concentriques (G1, G2, G3).",
      "3. La Voûte (Zone Bleue) : 3 trous détonant en DERNIER (D5 à +125 ms) pour découper un arc régulier.",
      "4. Le Radier & Parements (Zone Verte) : 4 trous de sole inclinés et 4 trous de parois latérales (D4 à +100 ms)."
    ],
    customGraphic: 'familles_trous',
    ruleOfArt: "Règle Boutefeu : 4 bouchon + 12 reins + 4 radier + 4 parements + 3 voûte = 27 chargés (+ 1 vide = 28 trous).",
    metrics: [
      { label: 'Bouchon SMI', value: '4 + 1', subtext: '4 Chargés + 1 Vide' },
      { label: 'Abattage Reins', value: '12', unit: 'trous (G1 à G3)' },
      { label: 'Radier & Murs', value: '8', unit: 'trous (4 radier + 4 parements)' },
      { label: 'Voûte Toit', value: '3', unit: 'trous (D5 final)' }
    ]
  },
  {
    kicker: 'MÉTHODOLOGIE DU FOREUR 9M²',
    title: 'Chronologie de Forage : Du Centre vers les Bords',
    expertTag: '⚡ Chef Foreur & Maître Mineur',
    body: [
      "1. Étape 1 — Le Trou Vide Central : Forer en premier l'unique trou central à Ø 38 mm, parfaitement perpendiculaire, puis le réaléser à Ø 76 mm.",
      "2. Étape 2 — Les 4 Trous du Bouchon : Forer les 4 trous en carré étroit (25 à 30 cm du trou vide).",
      "3. Étape 3 — Les 12 Trous d'Abattage : Forer les 3 carrés d'élargissement G1, G2 et G3 vers l'extérieur.",
      "4. Étape 4 — Le Radier, Parements & Voûte : Finir par les 4 trous du radier (piqués 3°-5°), les 4 parements et les 3 trous de voûte."
    ],
    ruleOfArt: "Règle du Foreur : En section étroite, toujours commencer par le centre. Ne jamais forer la périphérie d'abord !",
    metrics: [
      { label: '1. Trou Vide', value: '1', unit: 'trou Ø76mm (réalésé)' },
      { label: '2. Bouchon D0', value: '4', unit: 'trous' },
      { label: '3. Reins G1-G3', value: '12', unit: 'trous' },
      { label: '4. Contour Total', value: '11', unit: 'trous' }
    ]
  },
  {
    kicker: 'PRÉCISION DU FORAGE 9M²',
    title: 'Pourquoi 5° de Déviation Volent 50 cm d\'Avancement ?',
    expertTag: '🪨 Expert Géotechnique & Foration',
    body: [
      "1. Parallélisme Rigoureux (90°) : Les trous forés parallèles conservent un espacement constant de 30 cm sur toute la longueur.",
      "2. Déviation de 5° : 5° d'écart à la gueule = 65 cm d'écartement au fond du trou ! Avec 1 seul trou vide, le bouchon se bloque immédiatement.",
      "3. Conséquence Directe : La volée s'arrête net à 1,20 m, laissant un culot résiduel de 50 cm et gaspillant 30% des explosifs."
    ],
    customGraphic: 'deviation_forage',
    safety: "Consigne Foreur : Toujours aligner la glissière du perforateur T23 parfaitement perpendiculaire au front. Ne jamais 'ouvrir' les angles !",
    metrics: [
      { label: 'Angle Forage Cible', value: '90', unit: 'degrés' },
      { label: 'Tolérance Écart', value: '< 1', unit: 'degré' },
      { label: 'Perte si Déviation', value: '-50', unit: 'cm (Culot)' },
      { label: 'Rendement Parallèle', value: '100', unit: '%' }
    ]
  },
  {
    kicker: 'BOUCHON COMPACT D0',
    title: 'Bouchon Cylindrique à 1 Trou Vide & 4 Chargés (0 ms)',
    expertTag: '⚡ Expert Forage & Chimiste Explosifs',
    body: [
      "En section 9m² SMI, le bouchon repose sur 1 trou vide central (Ø 38 mm foré, réalésé à Ø 76 mm) encadré par 4 trous chargés à 25-30 cm.",
      "Chacun des 4 trous de bouchon reçoit 2 cartouches de TOVEX 100g en amorce (soit 200g par trou = 0,80 kg au total) pour surmonter le confinement, complétées par ~1,05 kg d'ANFO par trou (soit ~4,2 kg pour les 4 trous) — le TOVEX amorce, l'ANFO reste toujours l'explosif principal.",
      "Détonation instantanée à 0 ms (D0) : Les 4 trous expulsent la roche vers l'unique trou vide, créant une cheminée de libération de 50 × 50 cm."
    ],
    showSchema: true,
    highlightStep: 'bouchon',
    schemaType: '9m2',
    ruleOfArt: "Règle du Bouchon Compact : Gardez une distance de 25 cm maximum entre le trou vide et les 4 trous chargés.",
    metrics: [
      { label: 'Trou Vide Central', value: '1', unit: 'Ø76mm (réalésé)' },
      { label: 'Trous Chargés Bouchon', value: '4', unit: '0 ms (D0)' },
      { label: 'TOVEX par Trou Bouchon', value: '200', unit: 'g (2 cartouches)' },
      { label: 'Masse TOVEX Bouchon', value: '0.80', unit: 'kg (8 cart.) + ~4,2kg ANFO' }
    ]
  },
  {
    kicker: 'MÉCANIQUE DU BOUCHON — LA FENÊTRE OUVERTE',
    title: 'Pourquoi le Bouchon Doit Sortir en Premier (0 ms) ?',
    expertTag: '⚡ Maître Boutefeu & Formateur Terrain',
    body: [
      "1. Dans la roche massive sans surface libre, les explosifs ne peuvent pas casser la montagne s'ils n'ont pas un espace vide pour pousser.",
      "2. Les 4 trous chargés du bouchon (D0 à 0 ms) broient la roche et l'éjectent vers le vide central, créant une 'fenêtre ouverte' de 50 × 50 cm.",
      "3. Dès que cette fenêtre est ouverte, tous les autres trous (reins G1-G3, radier, voûte) se détendent et tombent facilement vers le vide sans forcer."
    ],
    customGraphic: 'bouchon_fenetre',
    ruleOfArt: "Règle Boutefeu : Si le bouchon s'ouvre à 100% ➔ 100% de la volée sort propre sans aucun culot !",
    metrics: [
      { label: 'Détonation Bouchon', value: '0', unit: 'ms (D0)' },
      { label: 'Fenêtre Ouverte', value: '50×50', unit: 'cm' },
      { label: 'Rendement Visé', value: '100', unit: '%' },
      { label: 'Culot Résiduel', value: '0', unit: 'cm' }
    ]
  },
  {
    kicker: 'EXPANSION GROUPES 1 & 2 (25 à 50 ms)',
    title: 'Premier & Deuxième Carrés d\'Élargissement (G1 & G2)',
    expertTag: '🪨 Expert Géotechnique',
    body: [
      "• Groupe 1 (+25 ms) : 4 trous amorcés à 100g TOVEX, fardeau B1 ≈ 0,18 m ➔ Cavité élargie à environ 0,86 m × 0,86 m.",
      "• Groupe 2 (+50 ms) : 4 trous amorcés à 100g TOVEX, fardeau B2 ≈ 0,31 m ➔ Cavité élargie à environ 1,48 m × 1,48 m.",
      "La roche est cisaillée directement vers le centre dégagé par le bouchon, préparant le raccordement au contour."
    ],
    showSchema: true,
    highlightStep: 'g1',
    schemaType: '9m2'
  },
  {
    kicker: 'GROUPE 3 & SUPPRESSION DU G4',
    title: 'Groupe 3 (+75 ms) : Raccordement Direct sans G4',
    expertTag: '⚡ Expert Forage & Abattage',
    body: [
      "En section 9m² (3,0m × 3,0m), la distance entre le centre et les parois est réduite de 40 cm par rapport à une galerie 12m².",
      "Par conséquent, le Groupe 4 est totalement inutile : les 4 trous du Groupe 3 (+75 ms) dégagent directement le volume nécessaire avant le tir du contour.",
      "Gain par volée : 10 trous de forage en moins, 10 détonateurs économisés et environ 6,6 kg d'explosifs épargnés par rapport au 12m² (31,45 kg contre 37 à 39 kg pour le 12m²)."
    ],
    showSchema: true,
    highlightStep: 'g3',
    schemaType: '9m2',
    metrics: [
      { label: 'Total Trous Épargnés', value: '-10', unit: 'trous (vs 12m²)' },
      { label: 'Économie Explosifs', value: '-6.6', unit: 'kg (vs 12m²)' },
      { label: 'Gain Temps Cycle', value: '-35', unit: 'min / volée' }
    ]
  },
  {
    kicker: 'PROFILAGE RADIER & PAREMENTS',
    title: 'Plongement du Radier (3° à 5°) & Parements Étroits',
    expertTag: '⚡ Expert Forage & Abattage',
    body: [
      "• 4 Trous de Radier : Forés avec un plongement de 3° à 5° vers le bas pour maintenir la sole plate et propre.",
      "• 4 Trous de Parements : Dépouille de 1,5° vers l'extérieur pour maintenir la largeur utile de 3,0 m. Détonation à +100 ms.",
      "• Amorçage : 1 cartouche de TOVEX 100g par trou + colonne d'ANFO bien tassée."
    ],
    showSchema: true,
    highlightStep: 'radier_parements',
    schemaType: '9m2'
  },
  {
    kicker: 'DÉCOUPE DOUCE DE VOÛTE',
    title: 'Découpe Douce de Voûte (D5 en DERNIER à +125 ms)',
    expertTag: '⚡ Expert Forage & Abattage',
    body: [
      "• 3 Trous de Voûte : Détonation impérative en DERNIER à +125 ms (D5).",
      "• Pourquoi en Dernier ? Toute la roche sous la voûte est déjà tombée à D0, G1, G2, G3 et aux parements. Les 3 trous n'ont plus aucune résistance sous eux.",
      "• Amorçage Doux : 1 seule cartouche de TOVEX 100g et charge d'ANFO allégée pour préserver le toit en arc naturel sans fissuration."
    ],
    showSchema: true,
    highlightStep: 'voute',
    schemaType: '9m2'
  },
  {
    type: 'formula',
    kicker: 'DOSAGE EXPLOSIFS & BOURRAGE',
    title: 'Bilan Massique Volée 9m² (3,10 kg TOVEX + ~19,4 kg ANFO)',
    expertTag: '💣 Expert Explosifs & Chimiste',
    body: [
      "Bilan certifié pour une volée de 1,70 m net en traçage 9m² SMI (27 trous chargés) :",
      "1. TOVEX Bouchon (4 trous) : 2 cartouches de 100g par trou = 0,80 kg (8 cartouches).",
      "2. TOVEX Autres Trous (23 trous) : 1 cartouche de 100g par trou = 2,30 kg (23 cartouches).",
      "3. TOTAL TOVEX VOLÉE : 31 cartouches de 100g = 3,10 kg de TOVEX.",
      "4. ANFO (Nitrate-Fioul) : ~0,72 kg par trou × 27 trous = ~19,4 kg d'ANFO.",
      "5. Bourrage Géomécanique : 76 cm d'argile compactée par trou (20 × D pour Ø 38 mm)."
    ],
    metrics: [
      { label: 'Total Cartouches TOVEX', value: '31', unit: 'cartouches 100g' },
      { label: 'Masse TOVEX Volée', value: '3.10', unit: 'kg' },
      { label: 'Masse ANFO Volée', value: '~19.4', unit: 'kg' },
      { label: 'Longueur Bourrage', value: '76', unit: 'cm (20 × D)' }
    ]
  },
  {
    kicker: 'BOURRAGE 1/3 — LOI UNIVERSELLE & DURETÉ',
    title: 'Calcul du Bourrage Lb = Kb × D & Confinement (10 000 Bars)',
    expertTag: '💣 Chimiste Explosifs & Maître Boutefeu',
    body: [
      "1. Formule Géomécanique : Lb = Kb × D. En roche dure/moyenne SMI (80-150 MPa), Kb = 20 ➔ Lb = 20 × 38 mm = 76 cm (0,76 m) d'argile compactée.",
      "2. Confinement des Gaz : Le bourrage bloque l'onde de choc et force les gaz à 10 000 bars à fracturer la roche vers le vide central au lieu d'être éjectés en coup de canon.",
      "3. Colonne Active : Sur 1,70 m forés, 76 cm de bourrage laissent exactement 0,79 m de colonne active d'explosifs."
    ],
    customGraphic: 'bourrage_cut',
    ruleOfArt: "Règle Boutefeu : 76 cm d'argile = Sécurité maximale, 0,79 m d'explosif utile et avancement net de 1,70 mètre !",
    metrics: [
      { label: 'Formule Bourrage', value: '20 × D', subtext: 'Standard SMI' },
      { label: 'Longueur Bourrage', value: '76', unit: 'cm (0,76 m)' },
      { label: 'Trous Chargés', value: '27', unit: 'trous' },
      { label: 'Pression Enfermée', value: '10 000', unit: 'bars' }
    ]
  },
  {
    kicker: 'NETTOYAGE & CONTRÔLE AVANT CHARGEMENT',
    title: 'Soufflage Pneumatique 6 Bars & Contrôle de Profondeur',
    expertTag: '⚡ Maître Boutefeu & Expert Forage',
    body: [
      "1. Soufflage à 6 Bars Obligatoire : Introduire la canne pneumatique jusqu'au fond de chacun des 28 trous pour expulser l'eau et les boues de forage.",
      "2. Contrôle de Profondeur (1,70 m) : Sonder chaque trou avec le fouloir gradué avant de charger. Tout trou obstrué doit être re-soufflé immédiatement.",
      "3. Zéro Humidité pour l'ANFO : L'ANFO perd 100% de son énergie s'il est au contact d'eau stagnante. Le soufflage garantit un trou sec et propre."
    ],
    customGraphic: 'drilling_clean',
    ruleOfArt: "Règle Boutefeu : Pas un seul gramme d'explosif dans un trou avant d'avoir vérifié sa profondeur (1,70 m) et son soufflage complet !",
    metrics: [
      { label: 'Pression Soufflage', value: '6', unit: 'bars' },
      { label: 'Profondeur Contrôlée', value: '1.70', unit: 'mètres' },
      { label: 'Trous Traités', value: '28', unit: 'trous' },
      { label: 'Propreté Cible', value: '100', unit: '% sec' }
    ]
  },
  {
    kicker: 'BOURRAGE 2/3 — ZONAGE SPATIAL DU FRONT',
    title: 'Bourrage Différencié en Section Étroite 9m²',
    expertTag: '⚡ Ingénieur Géomécanique & Abattage',
    body: [
      "Pourquoi adapter la longueur de bourrage en section étroite de 9m² ?",
      "1. Bouchon Central (4 trous - 0 ms) : Bourrage court de 50 à 55 cm (14 × D) avec 200g de TOVEX pour maximiser la brisance au cœur.",
      "2. Abattage Reins / G1-G3 : Bourrage standard de 76 cm (20 × D) pour cisailler la masse vers le vide.",
      "3. Voûte & Parements (Contour Étroit) : Bourrage allongé de 70 cm (18 × D) avec charge allégée pour éliminer toute sur-fissuration du toit."
    ],
    customGraphic: 'bourrage_zonage',
    ruleOfArt: "Règle Traçage 9m² : Le bourrage de 70 cm en voûte garantit une voûte auto-portante sans ébranlement du toit !",
    metrics: [
      { label: 'Bouchon 9m²', value: '50-55', unit: 'cm (14 × D)' },
      { label: 'Abattage 9m²', value: '76', unit: 'cm (20 × D)' },
      { label: 'Voûte 9m²', value: '70', unit: 'cm (18 × D)' },
      { label: 'Voûte Auto-Portante', value: '100', unit: '%' }
    ]
  },
  {
    kicker: 'BOURRAGE 3/3 — MATÉRIAU & SÉCURITÉ NONEL',
    title: 'Argile Plastique, Protection du Tube Nonel & Fouloir Bois',
    expertTag: '🛡️ Chimiste Explosifs & Maître Boutefeu',
    body: [
      "1. Pourquoi l'Argile Plastique en Souterrain ? Dans les trous ascendants de voûte, le sable s'écoule par gravité. L'argile compactée adhère aux parois et gonfle sous 10 000 bars.",
      "2. Protection Vitale du Tube Nonel : Maintenir le tube Nonel tendu le long de la génératrice supérieure pendant le bourrage. Un tube pincé ou sectionné = Raté de tir !",
      "3. Fouloir Bois Antistatique Obligatoire : Tassement progressif par boudins de 15 cm à la perche en bois. Outils métalliques strictement interdits."
    ],
    customGraphic: 'bourrage_nonel',
    safety: "Alerte Sécurité : Ne jamais forer dans un culot de tir non explosé. Contrôle visuel et maintien d'une distance de sécurité ≥ 20 cm !",
    metrics: [
      { label: 'Matériau Standard', value: 'Argile', subtext: 'Plastique compactée' },
      { label: 'Passes de Tassement', value: '15', unit: 'cm / boudin' },
      { label: 'Outil de Bourrage', value: 'Fouloir bois', subtext: 'Antistatique' },
      { label: 'Risque Tube Pincé', value: '0', unit: 'tolérance (Raté)' }
    ]
  },
  {
    kicker: 'CHARGEMENT & AVANCEMENT 100%',
    title: 'Les 4 Gestes d\'Or du Boutefeu pour Arracher 1,70 m',
    expertTag: '🛡️ Maître Boutefeu & Expert Orica',
    body: [
      "1. Souffler à Fond (6 Bars) : Introduire la canne au contact du fond pour chasser 100% de l'eau et des boues de forage.",
      "2. Caler le TOVEX en Butée : Pousser l'amorce au fouloir bois jusqu'à sentir le contact dur de la roche au fond.",
      "3. Injecter l'ANFO en Continu : Remonter le flexible lentement pour former une colonne continue de 0,79 m sans trou d'air.",
      "4. Bourrer à l'Argile (76 cm) : Tasser les boudins d'argile hermétiques au fouloir bois tout en gardant le fil Nonel tendu."
    ],
    customGraphic: 'gestes_boutefeu',
    ruleOfArt: "Règle de Chantier : Appliquer les 4 gestes d'or = 1,70 m forés = 1,70 m abattus net au marinage !",
    metrics: [
      { label: 'Pression Soufflage', value: '6', unit: 'bars' },
      { label: 'Contact TOVEX', value: 'Butée', subtext: 'Fond de trou' },
      { label: 'Colonne ANFO', value: '0.79', unit: 'mètres' },
      { label: 'Bourrage Argile', value: '76', unit: 'cm (20 × D)' }
    ]
  },
  {
    kicker: 'TABLEAU DES DOSES PAR TROU 9M²',
    title: 'Guide Pratique de Dosage des Explosifs 9m²',
    expertTag: '💣 Maître Boutefeu & Chimiste Explosifs',
    body: [
      "1. Bouchon (4 trous chargés D0) : 2 cartouches TOVEX 100g (200g) + 1,00 m d'ANFO + 55 cm de bourrage.",
      "2. Reins / Abattage (12 trous G1 à G3) : 1 cartouche TOVEX 100g + 0,79 m d'ANFO + 76 cm de bourrage.",
      "3. Voûte (3 trous D5) : 1 cartouche TOVEX 100g + charge allégée (0,85 m ANFO) + 70 cm de bourrage.",
      "4. Radier (4 trous) : 1 cartouche TOVEX 100g + 0,79 m d'ANFO + 76 cm de bourrage. Parements (4 trous) : 1 cartouche TOVEX 100g + charge allégée de 0,85 m d'ANFO + 70 cm de bourrage (zone de contour, comme la Voûte, pour éviter le sur-profil)."
    ],
    customGraphic: 'tableau_doses',
    ruleOfArt: "Règle Boutefeu : Doser avec rigueur selon ce tableau = 100% de rendement d'abattage et zéro gaspillage d'explosif !",
    metrics: [
      { label: 'TOVEX Bouchon', value: '200', unit: 'g / trou (4 trous)' },
      { label: 'TOVEX Autres', value: '100', unit: 'g / trou (23 trous)' },
      { label: 'Total TOVEX', value: '3.10', unit: 'kg (31 cartouches)' },
      { label: 'Total ANFO', value: '~19.4', unit: 'kg' }
    ]
  },
  {
    type: 'quiz',
    kicker: 'TEST DE VALIDATION TECHNIQUE',
    title: 'Évaluation : Traçage 9m² SMI',
    expertTag: '🎓 Formateur Pédagogique',
    body: ["Testez vos compétences sur le plan de tir 9m² SMI."],
    quiz: {
      question: "Combien de trous forés au total comporte le gabarit 9m² SMI et comment est constitué son bouchon central ?",
      options: [
        "28 trous au total (27 chargés + 1 vide) avec un bouchon compact à 1 trou vide et 4 trous chargés à 0 ms",
        "38 trous au total avec 6 trous vides",
        "31 trous au total avec 6 trous chargés au bouchon",
        "24 trous au total sans trou vide"
      ],
      correctAnswer: 0,
      explanation: "Le traçage 9m² SMI comprend exactement 28 trous (27 chargés + 1 vide), avec un bouchon compact à 1 trou vide central et 4 trous chargés (200g TOVEX à 0 ms)."
    }
  },
  {
    type: 'synthesis',
    kicker: 'FICHE MNÉMOTECHNIQUE DE CHANTIER',
    title: 'Aide-Mémoire de Terrain Traçage 9m² SMI',
    expertTag: '🎓 Synthèse Générale des 5 Experts',
    body: [
      "• SECTION & PLAN : 9 m² (3,0m × 3,0m) | 28 trous total (27 Chargés Ø38mm + 1 Vide central Ø76mm réalésé)",
      "• OUTILLAGE : Fleuret 1,80 m (1,70 m utile) | Taillant unique Ø 38 mm | Pression marteau 6 bars",
      "• SOUFFLAGE : Canne pneumatique 6 bars en butée au fond pour expulser 100% de l'eau et des boues",
      "• BOUCHON (D0 à 0 ms) : 2 Cartouches TOVEX 100g (200g/trou) pour 4 trous chargés = 0,80 kg TOVEX",
      "• AUTRES TROUS : 1 Cartouche TOVEX 100g (100g/trou) pour 23 trous chargés = 2,30 kg TOVEX",
      "• TOTAL EXPLOSIFS : 3,10 kg TOVEX (31 cartouches 100g) + ~19,4 kg ANFO (Total volée 1,70m = ~22,5 kg)",
      "• SÉQUENCE NONEL : Bouchon D0 (0ms) → G1 (25ms) → G2 (50ms) → G3 (75ms) → Radier/Parements (100ms) → Voûte D5 (125ms)",
      "• OPTIMISATION : Suppression totale du Groupe 4 (-10 trous / -35 min de forage par volée)",
      "• BOURRAGE : 76 cm d'argile compactée au fouloir bois pour sceller les 10 000 bars et arracher 1,70 m net sans culot !"
    ]
  }
];

// ==========================================
// 3.5. MODULE TRAÇAGE 9M² INTERNATIONAL (LANGEFORS)
// ==========================================
const SLIDES_9M2_INTL: Slide[] = [
  {
    type: 'intro',
    kicker: 'STANDARD INTERNATIONAL 9M²',
    title: 'Traçage 9m² Standard International — 30 Trous (Bouchon Cylindrique 3 Vides)',
    expertTag: '🎓 Formateur & Ingénieur Suédois',
    body: [
      "Le standard international Langefors pour profil étroit 9m² (3,0m × 3,0m) s'appuie sur un bouchon cylindrique à 3 trous vides alignés (Ø 38 mm).",
      "Le plan de tir comprend exactement 30 trous au total : 3 trous vides centraux de décompression + 27 trous chargés (au taillant unique de Ø 38 mm).",
      "Le bouchon est composé de 3 trous vides et 4 trous chargés en croix (D0 à 0 ms), relayé par 12 trous d'abattage (G1, G2, G3) et 11 trous de contour (4 radier, 4 parements, 3 voûte) pour un arrachement net de 1,70 m sans culot."
    ],
    metrics: [
      { label: 'Section Galerie', value: '9.0', unit: 'm²' },
      { label: 'Total Trous', value: '30', subtext: '27 Chargés + 3 Vides' },
      { label: 'Bouchon Langefors', value: '4 + 3', subtext: '4 Chargés + 3 Vides' },
      { label: 'Avancement Net', value: '1.70', unit: 'm / volée' }
    ]
  },
  {
    type: 'sommaire',
    kicker: 'SOMMAIRE INTERACTIF',
    title: 'Table des Matières : Traçage 9m² International',
    expertTag: '🎓 Concepteur Pédagogique',
    body: ["Sélectionnez la slide souhaitée pour une présentation ciblée."]
  },
  {
    kicker: 'OUTILLAGE & TAILLANTS Ø38 MM',
    title: 'Taillants Uniques Ø 38 mm & Gabarit 3,0m × 3,0m',
    expertTag: '⚡ Expert Forage & Outillage',
    body: [
      "1. Taillant Unique Ø 38 mm : L'ensemble des 30 trous (les 3 trous vides centraux et les 27 trous chargés) sont forés avec le même taillant de Ø 38 mm.",
      "2. Fleuret de Forage 1,80 m : Longueur utile de forage = 1,70 m net après déduction de l'emmanchement dans le marteau perforateur T23.",
      "3. Pression Marteau 6 Bars : Vitesse de pénétration maintenue à 35-45 cm/min avec arrosage d'eau constant pour évacuer les boues."
    ],
    metrics: [
      { label: 'Diamètre Forage', value: '38', unit: 'mm (Unique)' },
      { label: 'Diamètre Équivalent', value: '65.8', unit: 'mm (3 vides)' },
      { label: 'Longueur Fleuret', value: '1.80', unit: 'mètres' },
      { label: 'Pression Marteau', value: '6', unit: 'bars' }
    ]
  },
  {
    kicker: 'PLAN DE TIR GLOBAL 9M² INTL',
    title: 'Architecture & Répartition des 30 Trous',
    expertTag: '🎓 Concepteur & Expert Explosifs',
    body: [
      "Le schéma International 9m² comprend 30 trous au total (3 Vides + 27 Chargés) :",
      "• Bouchon Cylindrique : 3 Trous Vides alignés horizontalement (0 ms) + 4 Trous Chargés en croix (D0 à 0 ms - Double TOVEX 200g/trou).",
      "• 12 Trous d'Abattage / Reins (G1 à G3) : 3 carrés d'expansion progressifs (4 en G1 à 25ms, 4 en G2 à 50ms, 4 en G3 à 75ms) — Le Groupe 4 est supprimé.",
      "• 4 Trous de Radier (sole avec plongement 3°-5°) + 4 Trous de Parements (+100 ms).",
      "• 3 Trous de Voûte (D5 à +125 ms en DERNIER) pour le profilage en arc auto-portant."
    ],
    showSchema: true,
    highlightStep: 'tous',
    schemaType: '9m2_intl'
  },
  {
    kicker: 'LES 4 FAMILLES DU GABARIT 9M² INTL',
    title: 'Organisation Spatiale des 30 Trous au Front',
    expertTag: '🎓 Formateur Terrain & Maître Boutefeu',
    body: [
      "1. Le Bouchon (Cœur Rouge) : 3 trous vides centraux + 4 trous chargés à 0 ms (D0). C'est le moteur de la volée.",
      "2. Les Reins / Abattage (Zone Orange) : 12 trous répartis en 3 carrés concentriques (G1, G2, G3).",
      "3. La Voûte (Zone Bleue) : 3 trous détonant en DERNIER (D5 à +125 ms) pour découper un toit cintré régulier.",
      "4. Le Radier & Parements (Zone Verte) : 4 trous de sole inclinés (3°-5°) et 4 trous de parois latérales (D4 à +100 ms)."
    ],
    customGraphic: 'familles_trous',
    ruleOfArt: "Règle Boutefeu : 4 bouchon + 12 reins + 4 radier + 4 parements + 3 voûte = 27 chargés (+ 3 vides = 30 trous).",
    metrics: [
      { label: 'Bouchon INTL', value: '4 + 3', subtext: '4 Chargés + 3 Vides' },
      { label: 'Abattage Reins', value: '12', unit: 'trous (G1 à G3)' },
      { label: 'Radier & Parements', value: '8', unit: 'trous (4 radier + 4 parements)' },
      { label: 'Voûte Toit', value: '3', unit: 'trous (D5 final)' }
    ]
  },
  {
    kicker: 'MÉTHODOLOGIE DU FOREUR 9M² INTL',
    title: 'Chronologie de Forage : Du Centre vers les Bords',
    expertTag: '⚡ Chef Foreur & Maître Mineur',
    body: [
      "1. Étape 1 — Les 3 Trous Vides Centraux : Forer les 3 trous vides de Ø 38 mm alignés horizontalement au centre avec parallélisme absolu.",
      "2. Étape 2 — Les 4 Trous du Bouchon : Forer les 4 trous chargés en croix entourant les 3 vides à une distance exacte de 25 cm.",
      "3. Étape 3 — Les 12 Trous d'Abattage : Forer les 3 carrés d'élargissement G1, G2 et G3 vers l'extérieur.",
      "4. Étape 4 — Le Radier, Parements & Voûte : Finir par les 4 trous du radier (piqués 3°-5°), les 4 parements et les 3 trous de voûte."
    ],
    ruleOfArt: "Règle du Foreur : En section étroite 9m², toujours forer les 3 vides en premier pour calibrer le repère central de toute la volée !",
    metrics: [
      { label: '1. Vides Centraux', value: '3', unit: 'trous Ø 38mm' },
      { label: '2. Bouchon D0', value: '4', unit: 'trous' },
      { label: '3. Reins G1-G3', value: '12', unit: 'trous' },
      { label: '4. Contour Total', value: '11', unit: 'trous' }
    ]
  },
  {
    kicker: 'PRÉCISION DU FORAGE 9M² INTL',
    title: 'Pourquoi 5° de Déviation Volent 50 cm d\'Avancement ?',
    expertTag: '🪨 Expert Géotechnique & Foration',
    body: [
      "1. Parallélisme Rigoureux (90°) : Les trous forés parallèles conservent un espacement constant de 30 cm sur toute la longueur.",
      "2. Déviation de 5° : 5° d'écart à la gueule = 65 cm d'écartement au fond du trou ! Même avec 3 vides, un trou dévié dissipe son énergie.",
      "3. Conséquence Directe : La volée s'arrête net à 1,20 m, laissant un culot résiduel de 50 cm et gaspillant 30% des explosifs."
    ],
    customGraphic: 'deviation_forage',
    safety: "Consigne Foreur : Toujours aligner la glissière du perforateur T23 parfaitement perpendiculaire au front. Ne jamais 'ouvrir' les angles !",
    metrics: [
      { label: 'Angle Forage Cible', value: '90', unit: 'degrés' },
      { label: 'Tolérance Écart', value: '< 1', unit: 'degré' },
      { label: 'Perte si Déviation', value: '-50', unit: 'cm (Culot)' },
      { label: 'Rendement Parallèle', value: '100', unit: '%' }
    ]
  },
  {
    kicker: 'BOUCHON 3 VIDES + 4 CHARGÉS',
    title: 'Le Bouchon Cylindrique Langefors (3 Vides Centraux)',
    expertTag: '⚡ Expert Forage & Abattage',
    body: [
      "Au cœur du front, 3 trous vides de Ø 38 mm sont forés côte à côte horizontalement avec un entraxe de 65 à 70 mm (Diamètre équivalent De = 65,8 mm).",
      "4 trous chargés au TOVEX encadrent ce prisme rectangulaire : 1 en haut, 1 en bas, 1 à gauche, 1 à droite.",
      "Lors de la détonation instantanée à 0 ms (D0), les 4 trous chargés (200g TOVEX chacun = 0,80 kg au total) expulsent la roche vers les 3 vides, créant une fente de libération de 60 × 50 cm."
    ],
    showSchema: true,
    highlightStep: 'bouchon',
    schemaType: '9m2_intl',
    metrics: [
      { label: 'Trous Vides Centraux', value: '3', unit: 'Ø 38mm' },
      { label: 'Trous Chargés Bouchon', value: '4', unit: '0 ms (D0)' },
      { label: 'TOVEX par Trou Bouchon', value: '200', unit: 'g (2 cartouches)' },
      { label: 'Masse TOVEX Bouchon', value: '0.80', unit: 'kg (8 cartouches)' }
    ],
    ruleOfArt: "Règle de l'Expert : Chargez systématiquement 2 cartouches de TOVEX 100g (soit 200g) par trou dans les 4 trous du bouchon D0."
  },
  {
    kicker: 'MÉCANIQUE DU BOUCHON — LA FENÊTRE OUVERTE',
    title: 'Pourquoi le Bouchon Doit Sortir en Premier (0 ms) ?',
    expertTag: '⚡ Maître Boutefeu & Formateur Terrain',
    body: [
      "1. Dans la roche massive sans surface libre, les explosifs ne peuvent pas casser la montagne s'ils n'ont pas un vide pour pousser.",
      "2. Les 4 trous chargés du bouchon (D0 à 0 ms) broient la roche et l'éjectent vers les 3 trous vides, créant une 'fenêtre ouverte' de 60 × 50 cm.",
      "3. Dès que cette fenêtre est ouverte, tous les autres trous (reins G1-G3, radier, parements, voûte) se détendent et tombent facilement vers le vide sans forcer."
    ],
    customGraphic: 'bouchon_fenetre',
    ruleOfArt: "Règle Boutefeu : Si le bouchon s'ouvre à 100% ➔ 100% de la volée sort propre sans aucun culot !",
    metrics: [
      { label: 'Détonation Bouchon', value: '0', unit: 'ms (D0)' },
      { label: 'Fenêtre Ouverte', value: '60×50', unit: 'cm' },
      { label: 'Rendement Visé', value: '100', unit: '%' },
      { label: 'Culot Résiduel', value: '0', unit: 'cm' }
    ]
  },
  {
    kicker: 'EXPANSION GROUPES 1 & 2 (25 à 50 ms)',
    title: 'Premier & Deuxième Carrés d\'Élargissement (G1 & G2)',
    expertTag: '🪨 Expert Géotechnique',
    body: [
      "• Groupe 1 (+25 ms / D1) : 4 trous amorcés à 100g TOVEX ➔ Cavité élargie à 0,80 m × 0,80 m autour des 3 vides.",
      "• Groupe 2 (+50 ms / D2) : 4 trous amorcés à 100g TOVEX ➔ Cavité élargie à 1,60 m × 1,60 m.",
      "La roche est expulsée en ligne directe vers le centre nettoyé par D0 et D1."
    ],
    showSchema: true,
    highlightStep: 'g1',
    schemaType: '9m2_intl'
  },
  {
    kicker: 'GROUPE 3 & SUPPRESSION DU G4',
    title: 'Groupe 3 (+75 ms) : Raccordement Direct sans G4',
    expertTag: '⚡ Expert Forage & Abattage',
    body: [
      "En section 9m² (3,0m × 3,0m), la distance entre le centre et les parois est réduite de 40 cm par rapport à une galerie 12m².",
      "Le Groupe 4 est totalement supprimé : les 4 trous du Groupe 3 (+75 ms) dégagent directement le volume nécessaire avant le tir du contour.",
      "Gain par volée : 8 trous de forage en moins, 8 détonateurs économisés et environ 8,35 kg d'explosifs épargnés par rapport au 12m² International."
    ],
    showSchema: true,
    highlightStep: 'g3',
    schemaType: '9m2_intl',
    metrics: [
      { label: 'Total Trous Épargnés', value: '-8', unit: 'trous (vs 12m² Intl)' },
      { label: 'Économie Explosifs', value: '-8.35', unit: 'kg (vs 12m² Intl)' },
      { label: 'Temps Gagné / Volée', value: '-35', unit: 'min' }
    ]
  },
  {
    kicker: 'PROFILAGE RADIER & PAREMENTS',
    title: 'Radier Incliné (4 Trous) & Parements (4 Trous à +100 ms)',
    expertTag: '⚡ Expert Forage & Abattage',
    body: [
      "• 4 Trous de Radier : Forés avec un piqué de 3° à 5° vers le bas pour maintenir une sole parfaitement plate et propre.",
      "• 4 Trous de Parements : Dépouille légère de 1,5° vers l'extérieur pour garantir une largeur nette de 3,0 m. Détonation à +100 ms.",
      "• Amorçage : 1 cartouche de TOVEX 100g par trou + colonne d'ANFO bien tassée."
    ],
    showSchema: true,
    highlightStep: 'radier_parements',
    schemaType: '9m2_intl'
  },
  {
    kicker: 'DÉCOUPE DOUCE DE VOÛTE',
    title: 'Découpe Douce de Voûte (D5 en DERNIER à +125 ms)',
    expertTag: '⚡ Expert Forage & Abattage',
    body: [
      "• 3 Trous de Voûte : Détonation impérative en DERNIER à +125 ms (D5).",
      "• Pourquoi en Dernier ? Toute la roche sous la voûte est déjà libérée à D0, G1, G2, G3 et aux parements. Les 3 trous n'ont plus aucune résistance sous eux.",
      "• Amorçage Doux : 1 seule cartouche de TOVEX 100g et charge d'ANFO allégée pour préserver le toit en arc naturel sans fissuration."
    ],
    showSchema: true,
    highlightStep: 'voute',
    schemaType: '9m2_intl',
    safety: "Alerte Voûte : Le tir de voûte doit impérativement avoir lieu en dernier (D5 à 125 ms) pour s'appuyer sur la cavité entièrement libre."
  },
  {
    type: 'formula',
    kicker: 'DOSAGE EXPLOSIFS & BOURRAGE',
    title: 'Bilan Massique Volée 9m² INTL (3,10 kg TOVEX + ~19,4 kg ANFO)',
    expertTag: '💣 Expert Explosifs & Chimiste',
    body: [
      "Bilan certifié pour une volée de 1,70 m net en traçage 9m² International (27 trous chargés) :",
      "1. TOVEX Bouchon (4 trous) : 2 cartouches de 100g par trou = 0,80 kg (8 cartouches).",
      "2. TOVEX Autres Trous (23 trous) : 1 cartouche de 100g par trou = 2,30 kg (23 cartouches).",
      "3. TOTAL TOVEX VOLÉE : 31 cartouches de 100g = 3,10 kg de TOVEX.",
      "4. ANFO (Nitrate-Fioul) : ~0,72 kg par trou × 27 trous = ~19,4 kg d'ANFO.",
      "5. Bourrage Géomécanique : 76 cm d'argile compactée par trou (20 × D pour Ø 38 mm)."
    ],
    metrics: [
      { label: 'Total Cartouches TOVEX', value: '31', unit: 'cartouches 100g' },
      { label: 'Masse TOVEX Volée', value: '3.10', unit: 'kg' },
      { label: 'Masse ANFO Volée', value: '~19.4', unit: 'kg' },
      { label: 'Longueur Bourrage', value: '76', unit: 'cm (20 × D)' }
    ]
  },
  {
    kicker: 'BOURRAGE 1/3 — LOI UNIVERSELLE & DURETÉ',
    title: 'Calcul du Bourrage Lb = Kb × D & Confinement (10 000 Bars)',
    expertTag: '💣 Chimiste Explosifs & Ingénieur Suédois',
    body: [
      "1. Calcul du Bourrage Langefors : Lb = Kb × D (Diamètre 38 mm). En roche dure, Kb = 20 ➔ Lb = 20 × 38 mm = 76 cm (0,76 m) d'argile compactée.",
      "2. Confinement en Roche Dure : Le bourrage bloque l'onde de choc et contraint les gaz à fracturer le massif vers les 3 vides au lieu d'être éjectés dans la galerie, libérant 0,79 m de colonne active utile.",
      "3. Élimination du Souffle Arrière : Le confinement hermétique transforme 100% de l'énergie des 10 000 bars en fragmentation utile sans coup de canon."
    ],
    customGraphic: 'bourrage_cut',
    ruleOfArt: "Règle Suédoise : Le bourrage de 76 cm garantit que 100% de l'énergie chimique de l'ANFO et du TOVEX est transformée en travail de fragmentation utile.",
    metrics: [
      { label: 'Formule Bourrage', value: '20 × D', subtext: 'Langefors' },
      { label: 'Longueur Bourrage', value: '76', unit: 'cm (0,76 m)' },
      { label: 'Trous Chargés', value: '27', unit: 'trous' },
      { label: 'Pression Rétenteur', value: '10 000', unit: 'bars' }
    ]
  },
  {
    kicker: 'NETTOYAGE & CONTRÔLE AVANT CHARGEMENT',
    title: 'Soufflage Pneumatique 6 Bars des 30 Trous & Contrôle',
    expertTag: '⚡ Maître Boutefeu & Expert Forage',
    body: [
      "1. Parallélisme & Propreté : Les 3 trous vides et les 27 trous chargés doivent être soufflés à blanc à la canne d'air comprimé (6 bars).",
      "2. Élimination des Boues & Eau : Introduire la canne au contact direct du fond de chaque trou pour chasser boues, déblais et eau d'infiltration.",
      "3. Amorce Optimale : Un trou sec et propre permet au TOVEX de transférer 100% de son onde de choc (4800 m/s) à l'ANFO sans aucune perte d'énergie."
    ],
    customGraphic: 'drilling_clean',
    ruleOfArt: "Règle de Chantier : Aucun trou n'est chargé avant d'avoir été soufflé à blanc à la canne d'air 6 bars !",
    metrics: [
      { label: 'Pression Soufflage', value: '6', unit: 'bars' },
      { label: 'Trous Vides Centraux', value: '3', unit: 'Ø 38mm' },
      { label: 'Tolérance Alignement', value: '< 1', unit: '°' },
      { label: 'Total Trous Traités', value: '30', unit: 'trous' }
    ]
  },
  {
    kicker: 'BOURRAGE 2/3 — ZONAGE SPATIAL DU FRONT',
    title: 'Bourrage Différencié en Section Étroite 9m² International',
    expertTag: '⚡ Ingénieur Géomécanique & Abattage',
    body: [
      "Pourquoi adapter la longueur de bourrage sur le front 9m² International ?",
      "1. Bouchon 3 Vides + 4 Chargés (0 ms) : Bourrage court de 50 à 55 cm (14 × D) pour concentrer l'énergie au contact des 3 vides.",
      "2. Carrés d'Expansion G1-G3 : Bourrage standard de 76 cm (20 × D) pour assurer l'ouverture progressive.",
      "3. Voûte Cintrée & Parements : Bourrage allongé de 70 cm (18 × D) pour préserver le contour régulier et stable de la galerie."
    ],
    customGraphic: 'bourrage_zonage',
    ruleOfArt: "Règle Suédoise : 70 cm en voûte protège les épontes et assure une stabilité maximale pour les équipes de foration !",
    metrics: [
      { label: 'Bouchon 3 Vides', value: '50-55', unit: 'cm (14 × D)' },
      { label: 'Expansion Reins', value: '76', unit: 'cm (20 × D)' },
      { label: 'Voûte Cintrée', value: '70', unit: 'cm (18 × D)' },
      { label: 'Stabilité Contour', value: '100', unit: '%' }
    ]
  },
  {
    kicker: 'BOURRAGE 3/3 — MATÉRIAU & SÉCURITÉ NONEL',
    title: 'Argile Plastique, Protection du Tube Nonel & Fouloir Bois',
    expertTag: '🛡️ Chimiste Explosifs & Maître Boutefeu',
    body: [
      "1. Pourquoi l'Argile Plastique en Souterrain ? Dans les trous ascendants de voûte (+15° à +30°), le sable ou gravillon s'écoulerait par gravité. L'argile compactée adhère aux parois et subit une expansion hydrostatique autobloquante sous 10 000 bars.",
      "2. Protection Vitale du Tube Nonel : Lors de l'introduction et du tassement, maintenez le tube Nonel tendu le long de la paroi supérieure. Un tube pincé ou sectionné = Non-initiation = Raté de tir mortel !",
      "3. Fouloir Bois Antistatique Obligatoire : Tassement progressif par boudins de 15 cm à la perche en bois. L'utilisation de barres métalliques en acier est formellement interdite (risque d'étincelles)."
    ],
    customGraphic: 'bourrage_nonel',
    safety: "Alerte Sécurité : Ne jamais forer dans un culot de tir non explosé. Contrôle visuel et maintien d'une distance de sécurité ≥ 20 cm !",
    ruleOfArt: "Règle du Boutefeu : Tassement modéré et régulier au fouloir bois = Tube Nonel intact et détonation instantanée à 100% !",
    metrics: [
      { label: 'Matériau Standard', value: 'Argile', subtext: 'Plastique auto-adhérente' },
      { label: 'Passes de Tassement', value: '15', unit: 'cm / boudin' },
      { label: 'Outil de Bourrage', value: 'Fouloir bois', subtext: 'Antistatique' },
      { label: 'Risque Tube Pincé', value: '0', unit: 'tolérance (Raté)' }
    ]
  },
  {
    kicker: 'CHARGEMENT & AVANCEMENT 100%',
    title: 'Les 4 Gestes d\'Or du Boutefeu pour Arracher 1,70 m',
    expertTag: '🛡️ Maître Boutefeu & Expert Orica',
    body: [
      "1. Souffler à Fond (6 Bars) : Introduire la canne au contact du fond pour chasser 100% de l'eau et des boues de forage.",
      "2. Caler le TOVEX en Butée : Pousser l'amorce au fouloir bois jusqu'à sentir le contact dur de la roche au fond.",
      "3. Injecter l'ANFO en Continu : Remonter le flexible lentement pour former une colonne continue de 0,79 m sans trou d'air.",
      "4. Bourrer à l'Argile (76 cm) : Tasser les boudins d'argile hermétiques au fouloir bois tout en gardant le fil Nonel tendu."
    ],
    customGraphic: 'gestes_boutefeu',
    ruleOfArt: "Règle de Chantier : Appliquer les 4 gestes d'or = 1,70 m forés = 1,70 m abattus net au marinage !",
    metrics: [
      { label: 'Pression Soufflage', value: '6', unit: 'bars' },
      { label: 'Contact TOVEX', value: 'Butée', subtext: 'Fond de trou' },
      { label: 'Colonne ANFO', value: '0.79', unit: 'mètres' },
      { label: 'Bourrage Argile', value: '76', unit: 'cm (20 × D)' }
    ]
  },
  {
    kicker: 'TABLEAU DES DOSES PAR TROU 9M² INTL',
    title: 'Guide Pratique de Dosage des Explosifs 9m² International',
    expertTag: '💣 Maître Boutefeu & Chimiste Explosifs',
    body: [
      "1. Bouchon (4 trous chargés D0) : 2 cartouches TOVEX 100g (200g) + 1,00 m d'ANFO + 55 cm de bourrage.",
      "2. Reins / Abattage (12 trous G1 à G3) : 1 cartouche TOVEX 100g + 0,79 m d'ANFO + 76 cm de bourrage.",
      "3. Voûte (3 trous D5) : 1 cartouche TOVEX 100g + charge allégée (0,85 m ANFO) + 70 cm de bourrage.",
      "4. Radier (4 trous) : 1 cartouche TOVEX 100g + 0,79 m d'ANFO + 76 cm de bourrage. Parements (4 trous) : 1 cartouche TOVEX 100g + charge allégée de 0,85 m d'ANFO + 70 cm de bourrage (zone de contour, comme la Voûte)."
    ],
    customGraphic: 'tableau_doses',
    ruleOfArt: "Règle Boutefeu : Doser avec rigueur selon ce tableau = 100% de rendement d'abattage et zéro gaspillage d'explosif !",
    metrics: [
      { label: 'TOVEX Bouchon', value: '200', unit: 'g / trou (4 trous)' },
      { label: 'TOVEX Autres', value: '100', unit: 'g / trou (23 trous)' },
      { label: 'Total TOVEX', value: '3.10', unit: 'kg (31 cartouches)' },
      { label: 'Total ANFO', value: '~19.4', unit: 'kg' }
    ]
  },
  {
    type: 'quiz',
    kicker: 'TEST DE VALIDATION TECHNIQUE',
    title: 'Évaluation : Traçage 9m² International Langefors',
    expertTag: '🎓 Formateur Pédagogique',
    body: ["Validez vos connaissances sur le schéma 9m² International Langefors."],
    quiz: {
      question: "Combien de trous forés au total comprend le gabarit 9m² International et quelle est la composition de son bouchon ?",
      options: [
        "30 trous au total (27 chargés + 3 vides) avec 3 trous vides alignés et 4 trous chargés à 0 ms",
        "28 trous au total avec 1 seul trou vide",
        "38 trous au total avec 6 trous chargés au bouchon",
        "24 trous au total sans trou vide"
      ],
      correctAnswer: 0,
      explanation: "Le standard 9m² International comprend exactement 30 trous (27 chargés + 3 vides alignés horizontalement), avec un bouchon cylindrique Langefors à 3 vides et 4 trous chargés (200g TOVEX à 0 ms)."
    }
  },
  {
    type: 'synthesis',
    kicker: 'FICHE MNÉMOTECHNIQUE DE CHANTIER',
    title: 'Aide-Mémoire de Terrain 9m² International Langefors',
    expertTag: '🎓 Synthèse Générale des 5 Experts',
    body: [
      "• SECTION & PLAN : 9 m² (3,0m × 3,0m) | 30 trous total (27 Chargés + 3 Vides alignés au centre de Ø 38 mm)",
      "• OUTILLAGE : Fleuret 1,80 m (1,70 m utile) | Taillant unique Ø 38 mm | Pression marteau 6 bars",
      "• SOUFFLAGE : Canne pneumatique 6 bars en butée au fond pour expulser 100% de l'eau et des boues",
      "• BOUCHON (D0 à 0 ms) : 2 Cartouches TOVEX 100g (200g/trou) pour 4 trous chargés = 0,80 kg TOVEX",
      "• AUTRES TROUS : 1 Cartouche TOVEX 100g (100g/trou) pour 23 trous chargés = 2,30 kg TOVEX",
      "• TOTAL EXPLOSIFS : 3,10 kg TOVEX (31 cartouches 100g) + ~19,4 kg ANFO (Total volée 1,70m ≈ ~22,5 kg)",
      "• SÉQUENCE NONEL : Bouchon D0 (0ms) → G1 (25ms) → G2 (50ms) → G3 (75ms) → Radier/Parements (100ms) → Voûte D5 (125ms)",
      "• BOURRAGE : 76 cm d'argile compactée au fouloir bois pour sceller les 10 000 bars et arracher 1,70 m net sans culot !",
      "• AVANTAGE LANGEFORS : 3 Vides centraux (De = 65,8 mm) offrant un volume d'expansion triple sans risque de pont de roche en massif très dur (> 150 MPa)."
    ]
  }
];

// ==========================================
// 4. MODULE INGÉNIERIE DES EXPLOSIFS
// ==========================================
const SLIDES_EXPLOSIFS: Slide[] = [
  {
    type: 'intro',
    kicker: 'SLIDE 01 — INGÉNIERIE CHIMIQUE',
    title: 'Chimie des Explosifs, Amorçage TOVEX & Confinement',
    expertTag: '💣 Expert Explosifs & Chimiste Mine',
    body: [
      "Ce module aborde la physique et la chimie de la détonation souterraine : la synergie thermodynamique entre l'ANFO (Nitrate-Fioul) et le TOVEX (Hydrogel).",
      "Apprenez à maîtriser les vitesses de détonation (VOD), calculer la densité de chargement et appliquer la formule scientifique du bourrage pour transformer 100% de l'énergie chimique en fracturation utile.",
      "Un module indispensable pour boutefeus, chefs de poste et ingénieurs de tir."
    ],
    metrics: [
      { label: 'ANFO VOD', value: '3,200', unit: 'm/s' },
      { label: 'TOVEX VOD', value: '4,800', unit: 'm/s' },
      { label: 'Pression Gaz', value: '10,000', unit: 'bar' }
    ]
  },
  {
    type: 'sommaire',
    kicker: 'SLIDE 02 — SOMMAIRE INTERACTIF',
    title: 'Table des Matières : Chimie des Explosifs',
    expertTag: '🎓 Concepteur Pédagogique',
    body: ["Accédez directement à une partie du cours."]
  },
  {
    kicker: 'PROPRIÉTÉS ANFO vs TOVEX',
    title: 'Complémentarité physique entre ANFO & TOVEX',
    expertTag: '💣 Expert Explosifs',
    body: [
      "• ANFO (94% Nitrate d'Ammonium + 6% Fioul) : Explosif vrac à forte production de gaz poussants. Densité vrac 0,80 g/cm³. VOD de 3 200 m/s. Nécessite une onde de choc initiale puissante pour s'amorcer.",
      "• TOVEX (Hydrogel sensibilisé) : Explosif moléculaire à haute vitesse de détonation (4 800 m/s), insensible à l'eau. Utilisé en cartouche d'amorce au fond du trou pour initier l'ANFO et casser le fond dur.",
      "Sensibilité à l'eau : L'ANFO se dissout instantanément au contact de l'eau stagnant dans les trous forés ! En trou mouillé, utilisez une gaine plastique étanche ou du TOVEX continu."
    ],
    ruleOfArt: "Règle de l'Expert : Insérez la cartouche de TOVEX avec le détonateur orienté VERS L'EMBOUCHURE du trou pour maximiser l'onde de détonation directe (amorce de fond).",
    metrics: [
      { label: 'Résistance Eau ANFO', value: 'NULLE', subtext: 'Se dégrade si mouillé' },
      { label: 'Résistance Eau TOVEX', value: 'EXCELLENTE', subtext: 'Étanche en trou d\'eau' }
    ]
  },
  {
    kicker: 'ORDRE STRICT DE CHARGEMENT',
    title: 'Séquence Opérationnelle de Chargement du Trou',
    expertTag: '💣 Expert Explosifs & Chargement',
    body: [
      "Le chargement d'un trou de mine souterrain répond à un ordre chronologique strict et non négociable :",
      "1. PURGE DE TROU : Insufflation d'air comprimé au tuyau rigide pour évacuation des boues de forage et de l'eau stagnante.",
      "2. AMORÇAGE DE FOND (TOVEX) : Enfilage du détonateur dans la cartouche de TOVEX (100g ou 200g au bouchon) et poussée au fond du trou.",
      "3. COLONNE D'ANFO : Injection pneumatique à 5 bar de l'ANFO depuis le fond vers l'embouchure sur la longueur calculée.",
      "4. BOURRAGE RÉTENTEUR (ARGILE) : Tassage d'une cartouche d'argile compactée de 76 cm à l'embouchure du trou (roche SMI, Kb = 20)."
    ],
    ruleOfArt: "Règle Absolue : Ne jamais inverser l'ordre TOVEX -> ANFO -> Argile. Un détonateur placé au milieu de la colonne d'ANFO réduit la brisance de fond de 50% !"
  },
  {
    kicker: 'MONTAGE CARTOUCHE AMORCE',
    title: 'Confection de la Cartouche Amorce & Détonateur',
    expertTag: '💣 Expert Explosifs',
    body: [
      "La confection de la cartouche amorce est l'acte le plus délicat de la préparation du tir :",
      "• Perforation de la Cartouche : Utiliser exclusivement un poinçon en bois ou en plastique rigide (anti-étincelle) pour percer le TOVEX.",
      "• Insertion du Détonateur : Insérer le détonateur pyrotechnique à amorçage électrique, à retard (délai ±2-5ms), dans l'axe de la cartouche.",
      "• Verrouillage : Réaliser une demi-clé avec les fils ou le tube Signal Tube autour de la cartouche pour éviter l'arrachage lors du poussage au fond du trou.",
      "Orientation : L'œillet d'amorçage du détonateur doit être orienté vers la colonne d'ANFO (vers l'embouchure)."
    ],
    safety: "Alerte Sécurité : Interdiction absolue d'utiliser un objet métallique (clou, tournevis) pour percer la cartouche de TOVEX !"
  },
  {
    kicker: 'GÉRER L\'EAU AU FRONT',
    title: 'Techniques de Chargement en Trou Mouillé',
    expertTag: '🪨 Expert Géotechnique & Explosifs',
    body: [
      "L'eau présente dans les trous de forage est l'ennemi numéro 1 de l'ANFO (dissolution du nitrate d'ammonium).",
      "1. Test d'Humidité : Introduire le tuyau de chargeur pneumatique. Si de l'eau sort en continu sous pression d'air, le trou est classé 'mouillé'.",
      "2. Solution Gaine Plastique : Insérer une gaine polyéthylène transparente fermée au fond avant d'injecter l'ANFO à l'intérieur de la gaine.",
      "3. Solution TOVEX Continu : Pour les trous du radier très humides, remplacer la colonne d'ANFO par du TOVEX en cartouches continues bout à bout."
    ],
    metrics: [
      { label: 'Risque Raté ANFO Mouillé', value: 'TRÈS ÉLEVÉ', subtext: 'Dissolution rapide du nitrate' },
      { label: 'Épaisseur Gaine', value: '150', unit: 'µm' },
      { label: 'Pression Purge Air', value: '6', unit: 'bar' }
    ]
  },
  {
    kicker: 'INJECTION PNEUMATIQUE',
    title: 'Pression & Vitesse d\'Éjection de l\'ANFO-Loader',
    expertTag: '💣 Expert Explosifs',
    body: [
      "L'ANFO est projeté dans le trou à l'aide d'un chargeur pneumatique sous pression réglée à 4,5 - 5,5 bar.",
      "• Densité Rechargée : L'impact pneumatique compacte les granules d'ANFO au fond du trou, faisant passer sa densité vrac de 0,80 à 0,95 g/cm³, ce qui augmente sa VOD à 3 600 m/s.",
      "• Électricité Statique : Le frottement de l'ANFO dans le tuyau génère jusqu'à 15 000 Volts de charge statique. Utiliser exclusivement un tuyau semi-conducteur noir relié à la terre de la mine."
    ],
    safety: "Alerte Statique : Un tuyau non semi-conducteur peut provoquer l'amorçage intempestif d'un détonateur électrique par décharge statique !"
  },
  {
    type: 'formula',
    kicker: 'FORMULE SCIENTIFIQUE BOURRAGE',
    title: 'Calcul de la Longueur de Bourrage (Lb = Kb × D)',
    expertTag: '💣 Expert Explosifs',
    body: [
      "Lorsqu'un trou détone, la pression des gaz monte à 10 000 bars en quelques micro-secondes.",
      "Sans bourrage rétenteur à l'embouchure, les gaz s'échappent à Mach 10 par l'ouverture (effet canon / coup soufflé) : 60% de l'énergie d'abattage est perdue !",
      "Formule Langefors-Konya : Lb = Kb × Ø trou. Le coefficient Kb dépend de la résistance en compression simple (UCS) du massif : roche très dure (> 150 MPa) Kb = 14 à 16, roche SMI (80-150 MPa, dure/moyenne) Kb = 20, roche tendre ou fracturée (< 50 MPa) Kb = 20 à 25.",
      "Calcul pour la roche SMI (Kb = 20) et un taillant Ø 38 mm : 20 × 38 mm = 760 mm ≈ 76 cm. Utiliser des cartouches d'argile plastique compactée sur 76 cm."
    ],
    metrics: [
      { label: 'Formule Bourrage', value: 'Kb × D', subtext: 'Langefors-Konya' },
      { label: 'Coefficient Kb (SMI)', value: '20', subtext: 'Dureté 80-150 MPa' },
      { label: 'Longueur Cible Ø38 (SMI)', value: '76', unit: 'cm' },
      { label: 'Gain de Pression', value: '+60%', subtext: 'Gaz retenus dans le trou' }
    ]
  },
  {
    kicker: 'STOCKAGE & POUDRIÈRE',
    title: 'Gestion des Dépôts d\'Explosifs & Registre d\'Émargement',
    expertTag: '🛡️ Expert QHSE & Sécurité Mine',
    body: [
      "Le stockage des explosifs en mine souterraine est soumis à une réglementation stricte :",
      "1. Séparation Absolue : Les détonateurs et les explosifs (ANFO, TOVEX) doivent être stockés dans des poudrières distinctes éloignées d'au moins 50 mètres.",
      "2. Ventilation Permanente : L'alvéole de stockage doit être balayée par un flux d'air frais continu (> 2,0 m³/s).",
      "3. Double Émargement : Toute entrée ou sortie de cartouche fait l'objet d'un registre signé conjointement par le responsable poudrière et le boutefeu."
    ],
    safety: "Consigne Poudrière : Aucun explosif ou détonateur ne doit rester au front en fin de poste !"
  },
  {
    kicker: 'FACTEUR DE POUDRE (qs)',
    title: 'Calcul du Facteur de Poudre & Consommation Spécifique',
    expertTag: '💣 Expert Explosifs & Chimiste',
    body: [
      "Le facteur de poudre (qs) exprime la quantité d'explosifs consommée par unité de volume de roche abattue :",
      "• Formule : qs = Masse totale d'explosifs (kg) ÷ Volume de galerie (m³).",
      "• Exemple 12m² SMI (volée 1,7m) : qs = 40,85 kg ÷ 20,4 m³ = 2,00 kg/m³.",
      "• Plage Optimale : Un qs compris entre 1,8 et 2,2 kg/m³ garantit une excellente fragmentation sans sur-fissuration des parois."
    ],
    metrics: [
      { label: 'Masse Explosifs (Volée 1,7m)', value: '40.85', unit: 'kg' },
      { label: 'Volume Abattu', value: '20.4', unit: 'm³' },
      { label: 'Facteur Poudre (qs)', value: '2.00', unit: 'kg/m³' }
    ]
  },
  {
    kicker: 'DÉTONATEURS À RETARD',
    title: 'Raccordement Pyrotechnique & Séquences Micro-Délai (MS)',
    expertTag: '💣 Expert Explosifs',
    body: [
      "Les détonateurs électriques ou pyrotechniques à retard permettent de décaler la mise à feu des trous par tranches de 25 ms :",
      "• Série Court-Délai (MS) : D0 (0 ms), D1 (25 ms), D2 (50 ms), D3 (75 ms), D4 (100 ms), D5 (125 ms).",
      "• Raccordement en Série : Vérifier la continuité électrique de la ligne de tir avec un ohmmètre de sécurité intrinsèque (courant de mesure < 10 mA).",
      "• Précision du Délai : Une tolérance de ±2 à 5 ms garantit que chaque groupe explose après l'évacuation complète de la roche du groupe précédent."
    ],
    metrics: [
      { label: 'Intervalle Court-Délai', value: '25', unit: 'ms' },
      { label: 'Courant Ohmmètre Max', value: '< 10', unit: 'mA' },
      { label: 'Précision Retard', value: '±2-5', unit: 'ms' }
    ]
  },
  {
    kicker: 'RÈGLE DE L\'ART BOUTEFEU',
    title: 'Les Bonnes Pratiques de Chargement du Boutefeu Certifié',
    expertTag: '🎓 Synthèse Générale des 5 Experts',
    body: [
      "1. Toujours vérifier la propreté du trou avant introduction du TOVEX.",
      "2. Maintenir une pression d'injection d'ANFO constante (5 bar) pour éviter les cavités d'air dans la colonne.",
      "3. Ne jamais compacter le bourrage d'argile avec un outil métallique.",
      "4. Mettre à la terre le chargeur pneumatique avant toute manipulation."
    ],
    ruleOfArt: "Règle de l'Expert Boutefeu : La qualité du bourrage d'argile (76 cm, Kb = 20 pour la roche SMI) équivaut à 20% d'explosif supplémentaire en termes d'énergie utile !"
  },
  {
    type: 'quiz',
    kicker: 'SLIDE 13 — TEST DE VALIDATION',
    title: 'Évaluation : Chimie & Chargement',
    expertTag: '🎓 Formateur Pédagogique',
    body: ["Testez vos connaissances sur le chargement."],
    quiz: {
      question: "Quelle est la longueur de bourrage rétenteur exigée pour un trou foré à Ø 38 mm en roche SMI (Kb = 20), selon la formule Lb = Kb × D ?",
      options: [
        "25 cm",
        "50 cm",
        "76 cm",
        "120 cm"
      ],
      correctAnswer: 2,
      explanation: "20 × 38 mm = 760 mm ≈ 76 cm. C'est la longueur optimale pour confiner les 10 000 bars de pression jusqu'à la fracturation complète de la roche SMI (80-150 MPa)."
    }
  },
  {
    type: 'synthesis',
    kicker: 'SLIDE 14 — FICHE MNÉMOTECHNIQUE',
    title: 'Aide-Mémoire de Terrain Ingénierie des Explosifs',
    expertTag: '🎓 Synthèse Générale des 5 Experts',
    body: [
      "• PRODUITS : TOVEX (Hydrogel VOD 4800 m/s) + ANFO (Nitrate-Fioul VOD 3200 m/s)",
      "• AMORÇAGE BOUCHON : 2 Cartouches TOVEX 100g (200g) par trou chargé du bouchon",
      "• AMORÇAGE AUTRES TROUS : 1 Cartouche TOVEX 100g par trou au fond",
      "• ORDRE STRICT : Insufflation -> TOVEX fond -> ANFO pneumatique (5 bar) -> Argile (76 cm)",
      "• FORMULE BOURRAGE : Kb × D (76 cm d'argile compactée pour Ø 38 mm, roche SMI Kb = 20)",
      "• TROUS MOUILLÉS : Utiliser une gaine polyéthylène étanche ou du TOVEX continu",
      "• SÉCURITÉ STATIQUE : Tuyau d'ANFO-loader semi-conducteur relié à la terre obligatoire"
    ]
  }
];

// ==========================================
// 5. MODULE SÉCURITÉ & PRÉVENTION QHSE
// ==========================================
const SLIDES_SECURITE: Slide[] = [
  {
    type: 'intro',
    kicker: 'SLIDE 01 — PRÉVENTION SOUTERRAINE',
    title: 'Sécurité Absolue, Purge du Front & Tirs Ratés (Misfires)',
    expertTag: '🛡️ Expert QHSE & Sécurité Mine',
    body: [
      "La sécurité en mine souterraine est la priorité absolue. La quasi-totalité des accidents graves survient lors de la purge de roches décollées ou lors du forage involontaire dans un tir raté (misfire).",
      "Ce module formalise les protocoles stricts d'assainissement de l'atmosphère (CO, NOx), la technique de sonorisation acoustique de la voûte et les consignes de gestion des culots de trous.",
      "Protéger votre vie et celle de vos collègues exige une discipline rigoureuse."
    ],
    metrics: [
      { label: 'Objectif Sécurité', value: 'ZERO', subtext: 'Accident toléré' },
      { label: 'Longueur Barre Purge', value: '2.5 / 3.5', unit: 'm' },
      { label: 'Distance Culot Min', value: '20', unit: 'cm' }
    ]
  },
  {
    type: 'sommaire',
    kicker: 'SLIDE 02 — SOMMAIRE INTERACTIF',
    title: 'Table des Matières : Sécurité & Purge',
    expertTag: '🎓 Concepteur Pédagogique',
    body: ["Sélectionnez le chapitre souhaité."]
  },
  {
    kicker: 'AÉRAGE & TOXIQUES POST-TIR',
    title: 'Contrôle Atmosphérique : Monoxyde de Carbone (CO) & NOx',
    expertTag: '🛡️ Expert QHSE',
    body: [
      "Après un tir de volée, la détonation libère des milliers de mètres cubes de monoxyde de carbone (CO) et d'oxydes d'azote (NOx) mortels et inodores.",
      "1. Ne pénétrez JAMAIS au front avant au moins 20 à 30 minutes d'aérage forcé à débit maximal (≥ 3 m³/s).",
      "2. Contrôlez l'atmosphère avec le détecteur multigaz portable maintenu à hauteur de torse (CO < 20 ppm, NO2 < 3 ppm, O2 > 19,5%).",
      "3. En cas d'alarme sonore du détecteur, faites immédiatement demi-tour vers la galerie d'air frais !"
    ],
    safety: "Le monoxyde de carbone (CO) est inodore, incolore et mortel à faible dose. Ne vous fiez jamais à votre odorat !"
  },
  {
    kicker: 'ARROSAGE DU FRONT',
    title: 'Abattage des Poussières de Silice & Révélation de la Roche',
    expertTag: '🛡️ Expert QHSE & Santé Mine',
    body: [
      "L'arrosage abondant du front de taille à la lance à eau haute pression est la première opération physique au retour du tir :",
      "• Abattage de la Silice : L'eau piège les micro-particules de silice libre alvéolaire (< 5 µm) responsables de la silicose pulmonaire.",
      "• Révélation des Fractures : La roche mouillée révèle les micro-fissures de découpe, les blocs instables en voûte et la présence de culots masqués sous la poussière.",
      "• Dissolution de l'ANFO Résiduel : L'eau dissout instantanément les éventuels résidus de nitrate d'ammonium insérés dans les crevasses."
    ],
    safety: "Alerte Santé : Ne jamais purger ou forer sur un front sec sans arrosage préalable !"
  },
  {
    kicker: 'TECHNIQUE DE PURGE',
    title: 'Sonorisation Acoustique & Purge Méthodique à la Barre Aluminium',
    expertTag: '🛡️ Expert QHSE & Sécurité Mine',
    body: [
      "La purge de la roche décollée est l'opération la plus exposée du mineur :",
      "• Équipement : Barre de purge en tube d'aluminium rigide avec pointe en acier (longueur 2,5m à 3,5m selon la hauteur de voûte).",
      "• Positionnement : Toujours se tenir sous une zone déjà purgée et boulonnée, à un angle de 45° par rapport à l'écaille ciblée.",
      "• Sonorisation Acoustique : Taper la roche avec la pointe de la barre. Un son clair et métallique indique une roche saine et compacte. Un son mat, creux ou 'sourd' indique une écaille décollée à faire tomber immédiatement."
    ],
    ruleOfArt: "Règle de Purge : Purger toujours de l'extérieur vers le front (de l'arrière vers l'avant) et du haut vers le bas !"
  },
  {
    kicker: 'ÉQUIPEMENTS DE PROTECTION',
    title: 'Équipements Individuels (EPI) & Détecteur Multigaz Portable',
    expertTag: '🛡️ Expert QHSE',
    body: [
      "Tout intervenant en zone souterraine doit porter la panoplie complète des EPI certifiés SMI :",
      "• Casque de sécurité avec jugulaire 4 points et lampe frontale LED minier (min 10 000 Lux).",
      "• Bottes de sécurité coquées étanches avec semelle anti-perforation en acier.",
      "• Détecteur multigaz portable (O2, CO, NO2, H2S) étalonné et fixé au niveau du torse.",
      "• Auto-sauveteur à oxygène chimique (durée 30-60 min) porté à la ceinture en permanence."
    ],
    metrics: [
      { label: 'Autonomie Lampe', value: '12', unit: 'heures' },
      { label: 'Efficacité Autosafe', value: '30-60', unit: 'min' },
      { label: 'Seuil Alarme CO', value: '20', unit: 'ppm' }
    ]
  },
  {
    kicker: 'PÉRIMÈTRE DE TIR',
    title: 'Protocole d\'Évacuation, Barrages & Postes de Garde',
    expertTag: '🛡️ Expert QHSE & Direction Mine',
    body: [
      "Avant toute mise à feu, le boutefeu doit appliquer le protocole d'évacuation générale :",
      "1. Évacuation de Zone : Évacuer tout le personnel dans un rayon de 150 mètres minimum autour du tir.",
      "2. Barrages Physiques : Placer des barrières croisées 'TIR EN COURS - ACCÈS INTERDIT' sur toutes les galeries d'accès.",
      "3. Postes de Garde : Positionner des gardes de tir humains aux intersections principales.",
      "4. Signal Sonore : Émettre 3 coups de sirène prolongés avant le déclenchement de la ligne de tir."
    ],
    safety: "Règle Absolue : Un tir ne doit JAMAIS être déclenché si un poste de garde n'a pas confirmé le verrouillage de sa galerie !"
  },
  {
    kicker: 'GESTION DES CULOTS',
    title: 'Règle d\'Or des Culots de Trous : Marquage Fluo & 20 cm d\'Écart',
    expertTag: '🛡️ Expert QHSE & Sécurité',
    body: [
      "Un culot de trou est le fond d'un trou de mine restant visible sur le front après le tir.",
      "DANGER EXTRÊME : Le culot peut abriter une cartouche de TOVEX non explosée ou un détonateur intact masqué sous la poussière.",
      "1. Interdiction stricte de forer dans un culot existant ou d'y introduire un outil métallique !",
      "2. Repérez et marquez TOUS les culots visibles à la peinture ROUGE FLUO.",
      "3. Tout nouveau trou foré doit respecter une distance minimale de 20 cm parallèles par rapport au culot.",
      "4. Traitement d'un raté : Seul le chef de tir habilité peut rincer le trou à l'eau sans pression ou ré-amorcer après évacuation du chantier."
    ],
    safety: "Forer dans un culot chargé est la première cause de mortalité par explosion involontaire en mine souterraine.",
    metrics: [
      { label: 'Distance Forage / Culot', value: '≥ 20', unit: 'cm' },
      { label: 'Marquage Obligatoire', value: 'FLUO', subtext: 'Peinture Rouge' }
    ]
  },
  {
    kicker: 'PROCÉDURE POUR TIR RATÉ',
    title: 'Traitement Méthodique d\'un Misfire (Raté de Tir)',
    expertTag: '🛡️ Expert QHSE & Chef Boutefeu',
    body: [
      "En cas d'absence de détonation ou de tir partiel (misfire) :",
      "1. Délai d'Attente Obligatoire : Maintien du périmètre de sécurité pendant 30 minutes minimum.",
      "2. Inspection Exclusive : Seul le chef de tir certifié est autorisé à s'approcher du front.",
      "3. Neutralisation à l'Eau : Rincer le trou à la lance à eau douce sans pression pour dissoudre l'ANFO résiduel.",
      "4. Ré-Amorçage Contrôlé : En cas de présence de TOVEX, introduire une nouvelle cartouche amorce neuve et tirer à nouveau après évacuation de la mine."
    ],
    safety: "Alerte Misfire : Interdiction absolue de tenter d'extraire une cartouche de TOVEX coincée à l'aide d'une pince ou d'un crochet !"
  },
  {
    kicker: 'SOUTÈNEMENT DU TOIT',
    title: 'Boulonnage de Confortement & Maillage de Sécurité',
    expertTag: '🪨 Expert Géotechnique & Sécurité',
    body: [
      "Après arrosage et purge, le soutènement immédiat du toit et des parements est obligatoire :",
      "• Boulons à Friction (Split Set) ou à Résine : Posés selon une maille régulière 1,0 m × 1,0 m en voûte.",
      "• Grillage Métallique Tressé : Placé pour retenir les petites écailles (< 50 mm) entre les plaques de boulons.",
      "• Contrôle de Traction : Test de tirage de boulons (pull-test) sur 1 boulon sur 20 (résistance minimale 8 à 10 tonnes)."
    ],
    metrics: [
      { label: 'Maille Boulonnage', value: '1.0 × 1.0', unit: 'm' },
      { label: 'Résistance Pull-Test', value: '8-10', unit: 'tonnes' },
      { label: 'Maillage Grillage', value: '50 × 50', unit: 'mm' }
    ]
  },
  {
    kicker: 'SÉCURITÉ ÉLECTRIQUE',
    title: 'Prévention des Amorçages Intempestifs & Mise à la Terre',
    expertTag: '⚡ Expert Électrique & QHSE',
    body: [
      "Les détonateurs électriques peuvent être déclenchés involontairement par des courants vagabonds, des fuites de câbles ou de la foudre en surface :",
      "• Shuntage des Fils : Conserver les fils de détonateur court-circuités (shuntés) jusqu'au raccordement final.",
      "• Éteindre les Émetteurs Radio : Couper les talkies-walkies et téléphones mobiles à moins de 10 mètres de la ligne de tir.",
      "• Isoler de la Foudre : Lors d'orages en surface, suspendre immédiatement tout raccordement électrique au fond."
    ],
    safety: "Alerte Électrique : Test de continuité de ligne interdit avec un multimètre classique !"
  },
  {
    kicker: 'CHARTE QHSE SOUTERRAIN',
    title: 'Les Commandements de Sécurité Absolue Chantier Minier',
    expertTag: '🎓 Synthèse Générale des 5 Experts',
    body: [
      "1. Aérage forcé 30 min minimum après chaque tir.",
      "2. Arrosage systématique du front avant toute intervention.",
      "3. Purge méthodique sous zone couverte avec barre alu de 2.5-3,5m.",
      "4. Interdiction absolue de forer dans un culot (écartement 20 cm).",
      "5. Port permanent du détecteur multigaz et de l'auto-sauveteur."
    ],
    ruleOfArt: "Règle de Vie Minière : Aucun mètre d'avancement ne vaut le risque d'une vie humaine !"
  },
  {
    type: 'quiz',
    kicker: 'SLIDE 13 — TEST DE VALIDATION',
    title: 'Évaluation : Sécurité & Purge',
    expertTag: '🎓 Formateur Pédagogique',
    body: ["Testez vos réflexes de sécurité."],
    quiz: {
      question: "Quelle est la consigne absolue à appliquer lorsqu'on découvre un culot de trou de mine sur le front après le tir ?",
      options: [
        "Nettoyer le culot en forant directement dedans avec le taillant",
        "Introduire une tige d'acier pour mesurer la profondeur restante",
        "Interdiction de forer dedans, le marquer à la peinture rouge fluo et forer à au moins 20 cm d'écart",
        "Remplir le culot avec du fioul pur"
      ],
      correctAnswer: 2,
      explanation: "Forer dans un culot peut faire détoner un reste de TOVEX ou un détonateur intact. La règle d'or est le marquage fluo et un écart minimal de 20 cm."
    }
  },
  {
    type: 'synthesis',
    kicker: 'SLIDE 14 — FICHE MNÉMOTECHNIQUE',
    title: 'Aide-Mémoire de Terrain Sécurité & QHSE',
    expertTag: '🎓 Synthèse Générale des 5 Experts',
    body: [
      "• AÉRAGE POST-TIR : 20-30 min à débit ≥ 3,0 m³/s | CO < 20 ppm | NO2 < 3 ppm | O2 > 19,5%",
      "• TRIPTYQUE FRONT : 1. Aérage -> 2. Arrosage abondant -> 3. Purge méthodique à la barre alu",
      "• SONORISATION : Son clair = roche saine | Son mat/sourd = écaille instable à faire tomber",
      "• CULOTS DE TROU : Interdiction de forer dedans | Marquage rouge fluo | Distance ≥ 20 cm",
      "• MISFIRE / RATÉ : Attente 30 min | Inspection exclusive par chef de tir | Rinçage eau douce",
      "• PÉRIMÈTRE : Évacuation 150 m | Barrages physiques | Postes de garde aux intersections | 3 coups de sirène",
      "• EPI OBLIGATOIRES : Casque jugulaire, bottes coquées, auto-sauveteur à la ceinture, détecteur multigaz"
    ]
  }
];

// ==========================================
// 6. MODULE DIAGNOSTIC & AUDIT DE VOLÉE
// ==========================================
const SLIDES_DIAGNOSTIC: Slide[] = [
  {
    type: 'intro',
    kicker: 'SLIDE 01 — AUDIT DE PERFORMANCE',
    title: 'Diagnostic de Volée, Fragmentation & Profil de Galerie',
    expertTag: '🪨 Expert Géotechnique & Chef d\'Exploitation',
    body: [
      "La volée ne s'arrête pas à la mise à feu. L'ingénieur et le chef de chantier doivent examiner le résultat du tir dès le retour au front.",
      "Ce module enseigne l'analyse du profil du tas de minerai (muckpile), la mesure de la granulométrie (D50), la détection du sur-profil (overbreak) et les corrections à apporter immédiatement pour la volée suivante.",
      "Transformez l'observation du terrain en leviers de rentabilité économique."
    ],
    metrics: [
      { label: 'Target Avancement', value: '> 95', unit: '%' },
      { label: 'Granulométrie D50', value: '250', unit: 'mm' },
      { label: 'Hors-Profil Max', value: '< 8', unit: '%' }
    ]
  },
  {
    type: 'sommaire',
    kicker: 'SLIDE 02 — SOMMAIRE INTERACTIF',
    title: 'Table des Matières : Diagnostic de Volée',
    expertTag: '🎓 Concepteur Pédagogique',
    body: ["Sélectionnez le chapitre de votre choix."]
  },
  {
    kicker: 'ANALYSE DU MUCKPILE',
    title: 'Profils du Tas de Minerai & Distribution de l\'Énergie',
    expertTag: '🪨 Expert Géotechnique',
    body: [
      "• TAS CONCENTRÉ À PENTE RÉGULIÈRE (Idéal) : Le tas s'étale régulièrement à 10-12m du front. Signe d'un foisonnement parfait et d'une excellente distribution de l'énergie.",
      "• TAS PROJETÉ TRÈS LOIN (> 25m) : Résultat d'un sur-dosage en ANFO ou d'un manque de bourrage. Risque d'endommager les câbles d'aérage et matériels.",
      "• TAS BLOQUÉ EN CLOCHE CONTRE LE FRONT : Roche compactée avec gros blocs. Signale un échec du bouchon (manque de surface libre) ou un tir de voûte prématuré."
    ],
    ruleOfArt: "Examinez la pente du tas avant d'engager le godet de la chargeuse LHD !"
  },
  {
    kicker: 'GRANULOMÉTRIE D50 & D80',
    title: 'Mesure de la Fragmentation & Détection des Blocs',
    expertTag: '🪨 Expert Géotechnique & Marinage',
    body: [
      "La granulométrie du minerai abattu conditionne directement la vitesse de marinage par les chargeuses LHD et l'usure des concasseurs en surface :",
      "• Granulométrie Cible (D50) : 50% des blocs doivent avoir un diamètre inférieur à 250 mm.",
      "• Taille Maximale (D80) : 80% des blocs sous 400 mm.",
      "• Blocs (> 600 mm) : La présence de blocs non cassés volumineux nécessite un pétardage secondaire ou un brise-roche hydraulique (BRH)."
    ],
    metrics: [
      { label: 'Cible D50', value: '250', unit: 'mm' },
      { label: 'Seuil D80', value: '400', unit: 'mm' }
    ]
  },
  {
    kicker: 'SUR-PROFIL (OVERBREAK)',
    title: 'Détection & Chiffrage du Sur-Profil (< 8% Max)',
    expertTag: '🪨 Expert Géotechnique & Topographie',
    body: [
      "Le sur-profil (overbreak) correspond au volume de roche abattu accidentellement en dehors du gabarit théorique (12m² ou 9m²) :",
      "• Conséquences Financières : Un sur-profil de 15% augmente le volume de marinage non rémunéré et exige 20% de béton projeté supplémentaire pour combler les cavités.",
      "• Causes Principales : Angle de dépouille exagéré des parements (> 3°), sur-chargement en ANFO dans la voûte ou déviation des trous de contour.",
      "• Seuil Toléré SMI : Hors-profil strictement inférieur à 8% de la section théorique."
    ],
    metrics: [
      { label: 'Hors-Profil Cible', value: '< 8', unit: '%' },
      { label: 'Surcoût Béton 15%', value: '+20', unit: '%' },
      { label: 'Tolérance Dépouille', value: '1.5', unit: '°' }
    ]
  },
  {
    kicker: 'SOUS-PROFIL (UNDERBREAK)',
    title: 'Identification des \'Pattes\' et \'Ventres\' au Front',
    expertTag: '⚡ Expert Forage & Abattage',
    body: [
      "Le sous-profil (underbreak) est le reliquat de roche non abattue dépassant à l'intérieur du gabarit théorique :",
      "• Problématique : Réduit le gabarit de passage des camions de transport et des chargeuses.",
      "• Origine : Forage trop court des trous de radier, sous-dosage d'ANFO ou déviation vers l'intérieur du profil.",
      "• Traitement : Recépage manuel à la perforatrice pneumatique ou micro-tir de rattrapage."
    ],
    safety: "Alerte Chantier : Tout sous-profil au radier endommage la suspension et les pneus des chargeuses LHD !"
  },
  {
    kicker: 'INSPECTION DES CULOTS',
    title: 'Analyse de la Profondeur Restante & Banquettes',
    expertTag: '🪨 Expert Géotechnique & Forage',
    body: [
      "L'inspection des culots de trous après le marinage indique la qualité du fond de volée :",
      "• Culots Réduits (< 10 cm) : Signe d'un arrachement parfait sur toute la longueur forée.",
      "• Culots Longs (> 20 cm) : Indique un échec partiel de fond de trou (sous-dosage, absence de double TOVEX au bouchon ou humidité).",
      "• Banquettes en Sole : Présence de dalles non cisaillées au radier dues à un piqué insuffisant des trous de sole."
    ],
    metrics: [
      { label: 'Longueur Culot Résiduel Idéale', value: '< 10', unit: 'cm' },
      { label: 'Culot Résiduel Critique', value: '> 20', unit: 'cm', subtext: 'longueur de trou non abattu, ≠ distance de sécurité au forage' },
      { label: 'Piqué Sole Requis', value: '3-5', unit: '°' }
    ]
  },
  {
    type: 'formula',
    kicker: 'CALCUL RENDEMENT D\'ARRACHEMENT',
    title: 'Taux d\'Avancement Net (Rarrach = Lréel / Lforé × 100)',
    expertTag: '🎓 Formateur & Direction Mine',
    body: [
      "Le rendement net d'arrachement est le baromètre numéro 1 de la performance de tir :",
      "• Formule : R arrach = (L avancement réel ÷ L longueur forée) × 100.",
      "• Exemple pour tige 1,8m (longueur utile 1,7m) : Si l'avancement mesuré est de 1,65 m, R arrach = (1,65 ÷ 1,70) × 100 = 97,0%.",
      "• Objectif Terrain SMI : Maintenir un rendement net d'arrachement supérieur à 95% sur toutes les volées de traçage."
    ],
    metrics: [
      { label: 'Rendement Cible', value: '> 95', unit: '%' },
      { label: 'Avancement Target (barre 1,8m)', value: '1.65', unit: 'm', subtext: 'longueur utile 1,7m' },
      { label: 'Avancement Target (barre 2,4m)', value: '2.22', unit: 'm', subtext: 'longueur utile 2,3m' }
    ]
  },
  {
    kicker: 'DIAGNOSTIC DU BOUCHON',
    title: 'Causes Principales d\'Échec du Bouchon Brûlé',
    expertTag: '⚡ Expert Forage & Explosifs',
    body: [
      "Lorsque la volée 'souffle' sans avancer (avancement < 50%), le bouchon est responsable dans 90% des cas :",
      "1. Déviation de Forage : Si les trous chargés convergent vers les trous vides, le burden s'annule et la roche se re-compacte.",
      "2. Oubli de la Double Cartouche TOVEX : Charger 1 seule cartouche au lieu de 2 (100g au lieu de 200g) ne fournit pas l'impulsion nécessaire au confinement triaxial.",
      "3. Écartement Excessif : Éloigner les 4 trous chargés du vide central de plus de 35 cm."
    ],
    ruleOfArt: "Règle de Correction : Ré-aligner l'affût du perforateur T23 et vérifier la double cartouche TOVEX de 100g !"
  },
  {
    kicker: 'AUDIT DE BOURRAGE',
    title: 'Traces d\'Effet Canon & Fuite de Pression',
    expertTag: '💣 Expert Explosifs',
    body: [
      "L'observation de l'embouchure des trous sur le front révèle la qualité du confinement :",
      "• Traces Noires Réglées : Brûlures circulaires à l'embouchure signifiant que les gaz ont été retenus par le bourrage jusqu'à la fracturation de la roche.",
      "• Traînées de Suie Linéaires (Effet Canon) : Les gaz se sont échappés à haute vitesse sans fracturer le massif.",
      "• Action Corrective : Rétablir la longueur de bourrage rétenteur d'argile à Kb × D = 76 cm pour Ø 38 mm (roche SMI, Kb = 20)."
    ],
    metrics: [
      { label: 'Perte Énergie Effet Canon', value: '-60', unit: '%' },
      { label: 'Formule Rétablissement', value: 'Kb × D', subtext: '76 cm d\'argile (SMI)' }
    ]
  },
  {
    kicker: 'MATRICE DE CORRECTION',
    title: 'Guide de Décision Terrain : Symptôme -> Action',
    expertTag: '🎓 Synthèse Générale des 5 Experts',
    body: [
      "• Symptôme 1 : Gros blocs au sommet du tas -> Augmenter le dosage en voûte ou ajouter 1 trou tampon.",
      "• Symptôme 2 : Culots longs (> 20 cm) au bouchon -> Réduire l'écartement au vide et mettre 2 cartouches TOVEX (200g).",
      "• Symptôme 3 : Projections à plus de 25m -> Vérifier le bourrage d'argile (cible 76 cm, Kb = 20) et réduire l'ANFO de 10%.",
      "• Symptôme 4 : Sur-profil important en voûte -> Réduire la dépouille des trous du toit à 1,5° max."
    ],
    ruleOfArt: "Règle de l'Ingénieur : Une anomalie observée au tas doit être corrigée sur le schéma de la volée suivante !"
  },
  {
    type: 'quiz',
    kicker: 'SLIDE 13 — TEST DE VALIDATION',
    title: 'Évaluation : Diagnostic de Volée',
    expertTag: '🎓 Formateur Pédagogique',
    body: ["Validez vos compétences d'analyse."],
    quiz: {
      question: "Quelle est la cause principale d'un tas de minerai bloqué en cloche contre le front avec de gros blocs non cassés ?",
      options: [
        "Un sur-dosage d'ANFO dans les parements",
        "Un échec du bouchon (manque d'espace libre d'expansion) ou un tir de voûte prématuré",
        "Un aérage trop fort du canard",
        "L'utilisation de barres de purge en aluminium"
      ],
      correctAnswer: 1,
      explanation: "Si le bouchon ne dégage pas la cavité initiale, la roche des trous suivants n'a aucun espace où s'éjecter et reste compactée contre le front."
    }
  },
  {
    type: 'synthesis',
    kicker: 'SLIDE 14 — FICHE MNÉMOTECHNIQUE',
    title: 'Aide-Mémoire de Terrain Diagnostic & Audit',
    expertTag: '🎓 Synthèse Générale des 5 Experts',
    body: [
      "• TARGET RENDEMENT : Avancement net ≥ 95% (1,65m pour tige 1,8m | 2,22m pour tige 2,4m)",
      "• GRANULOMÉTRIE CIBLE : D50 ≤ 250 mm | D80 ≤ 400 mm | Blocs (> 600 mm) à éliminer",
      "• MUCKPILE IDÉAL : Tas étalé à 10-12m du front à pente régulière | Pas de projections > 25m",
      "• OVERBREAK : Hors-profil strictement < 8% (contrôle de dépouille 1,5°)",
      "• CULOTS DE TROU : Inspection systématique | Culot < 10 cm = idéal | Culot > 20 cm = anomalie bouchon",
      "• BOURRAGE : Contrôle des traces d'effet canon | Maintien formule Kb × D = 76 cm d'argile (roche SMI)",
      "• ACTION CONTINU : Toute déviation observée déclenche un réglage immédiat du schéma suivant"
    ]
  }
];

export const SLIDE_DECKS: Record<ExtendedModuleType, Slide[]> = {
  '12m2': SLIDES_12M2,
  '12m2_intl': SLIDES_12M2_INTL,
  '9m2': SLIDES_9M2,
  '9m2_intl': SLIDES_9M2_INTL,
  'explosifs': SLIDES_EXPLOSIFS,
  'securite': SLIDES_SECURITE,
  'diagnostic': SLIDES_DIAGNOSTIC
};

const getDomainAccentColor = (expertTag?: string): string => {
  if (!expertTag) return 'transparent';
  if (expertTag.startsWith('⚡')) return '#0ea5e9';   // Forage - bleu ciel
  if (expertTag.startsWith('💣')) return '#ef4444';   // Pyrotechnie/Explosifs - rouge
  if (expertTag.startsWith('🪨')) return '#78716c';   // Géotechnique - pierre
  if (expertTag.startsWith('🛡️')) return '#ea580c';  // Sécurité - orange
  if (expertTag.startsWith('🎓')) return '#8b5cf6';   // Pédagogie/Synthèse - violet
  return 'transparent';
};

interface FormationSlideDeckProps {
  gabarit: ExtendedModuleType;
  onClose: () => void;
}

export const FormationSlideDeck: React.FC<FormationSlideDeckProps> = ({ gabarit, onClose }) => {
  const slides = SLIDE_DECKS[gabarit] || SLIDES_12M2;
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<number>(1);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [score, setScore] = useState(0);
  const [copied, setCopied] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(getAudioSoundState());
  const [lang, setLang] = useState<'fr' | 'ar'>('fr');

  // Blueprint vs Stepper view mode on schema slides
  const [schemaMode, setSchemaMode] = useState<'stepper' | 'blueprint'>('stepper');

  // Simulation Sequence State
  const [isSimulating, setIsSimulating] = useState(false);
  const [activeSimStep, setActiveSimStep] = useState<FormationBlastStep>('tous');
  const simTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Certificate Modal State
  const [certificateModalOpen, setCertificateModalOpen] = useState(false);

  const rawSlide = slides[index];
  const arOverride = AR_OVERRIDES_BY_GABARIT[gabarit]?.[index];
  const slide = (lang === 'ar' && arOverride) ? { ...rawSlide, ...arOverride } : rawSlide;
  const totalSlides = slides.length;

  // Séquence ordonnée de détonation en millisecondes
  const BLAST_STEPS: FormationBlastStep[] = ['bouchon', 'g1', 'g2', 'g3', 'g4', 'radier_parements', 'voute', 'tous'];

  // Gestion du plein écran
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);

    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {
        // Mode repli silencieux
      });
    }

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  // Réinitialisation ou synchronisation du simulateur à chaque changement de slide
  useEffect(() => {
    if (slide.showSchema) {
      setActiveSimStep(slide.highlightStep || 'tous');
      setIsSimulating(false);
      if (simTimerRef.current) clearInterval(simTimerRef.current);
    }
  }, [index, slide.showSchema, slide.highlightStep]);

  // Boucle de simulation pas-à-pas
  useEffect(() => {
    if (isSimulating) {
      let currentIdx = BLAST_STEPS.indexOf(activeSimStep);
      if (currentIdx === -1 || currentIdx >= BLAST_STEPS.length - 1) {
        currentIdx = 0;
        setActiveSimStep(BLAST_STEPS[0]);
        playBlastImpulse();
      }

      simTimerRef.current = setInterval(() => {
        currentIdx = (currentIdx + 1) % BLAST_STEPS.length;
        setActiveSimStep(BLAST_STEPS[currentIdx]);
        playBlastImpulse();
      }, 1400);
    } else {
      if (simTimerRef.current) clearInterval(simTimerRef.current);
    }

    return () => {
      if (simTimerRef.current) clearInterval(simTimerRef.current);
    };
  }, [isSimulating]);

  const toggleFullscreen = () => {
    playUiClick();
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
        setIsFullscreen(false);
      }
    }
  };

  const handleToggleSound = () => {
    const newState = toggleAudioSound();
    setSoundEnabled(newState);
    if (newState) {
      playUiClick();
    }
  };

  const handleNext = () => {
    if (index < totalSlides - 1) {
      playSlideTransition();
      setDirection(1);
      setIndex(prev => prev + 1);
      setSelectedAnswer(null);
      setQuizSubmitted(false);
    }
  };

  const handlePrev = () => {
    if (index > 0) {
      playSlideTransition();
      setDirection(-1);
      setIndex(prev => prev - 1);
      setSelectedAnswer(null);
      setQuizSubmitted(false);
    }
  };

  const handleQuizSubmit = () => {
    if (selectedAnswer === null || !slide.quiz) return;
    setQuizSubmitted(true);
    const isCorrect = selectedAnswer === slide.quiz.correctAnswer;
    if (isCorrect) {
      playSuccessChime();
      setScore(prev => prev + 1);
      
      // Update persistent progress & award XP
      addXpAndCheckBadges(150, gabarit, 100);
      window.dispatchEvent(new Event('smi_progress_updated'));

      // Déclenchement de confettis dorés et émeraudes
      try {
        confetti({
          particleCount: 70,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#f59e0b', '#ffd700', '#10b981', '#ffffff']
        });
      } catch (e) {
        // Ignorer silencieusement si canvas-confetti est restreint
      }
    } else {
      playWarningPulse();
      addXpAndCheckBadges(50, gabarit, 75);
      window.dispatchEvent(new Event('smi_progress_updated'));
    }
  };

  const handleReset = () => {
    playUiClick();
    setDirection(-1);
    setIndex(0);
    setSelectedAnswer(null);
    setQuizSubmitted(false);
    setScore(0);
  };

  const handleJumpToSlide = (slideIndex: number) => {
    playSlideTransition();
    setDirection(slideIndex > index ? 1 : -1);
    setIndex(slideIndex);
    setSelectedAnswer(null);
    setQuizSubmitted(false);
  };

  const getStepLegendInfo = (step?: FormationBlastStep) => {
    switch (step) {
      case 'bouchon':
        return {
          colorClass: 'text-amber-400',
          dotBg: 'bg-amber-400',
          name: 'Jaune Or (D0)',
          delay: '0 ms',
          description: "Bouchon central instantané pour créer la cavité de libération du massif",
        };
      case 'g1':
        return {
          colorClass: 'text-blue-400',
          dotBg: 'bg-blue-500',
          name: 'Bleu (G1)',
          delay: '25 ms',
          description: "1er carré d'expansion pour première ouverture vers le vide central",
        };
      case 'g2':
        return {
          colorClass: 'text-red-500',
          dotBg: 'bg-red-500',
          name: 'Rouge (G2)',
          delay: '50 ms',
          description: "2ème carré d'expansion (agrandissement de la cavité)",
        };
      case 'g3':
        return {
          colorClass: 'text-cyan-400',
          dotBg: 'bg-cyan-400',
          name: 'Cyan (G3)',
          delay: '100 ms',
          description: "3ème carré d'expansion (dégrossissage intermédiaire)",
        };
      case 'g4':
        return {
          colorClass: 'text-orange-500',
          dotBg: 'bg-orange-500',
          name: 'Orange (G4)',
          delay: '200 ms',
          description: "4ème carré (expansion périphérique externe)",
        };
      case 'radier_parements':
        return {
          colorClass: 'text-purple-400',
          dotBg: 'bg-purple-500',
          name: 'Violet (Sole & Parements)',
          delay: '350 - 500 ms',
          description: "Radier et parements latéraux (guidage du profil bas et parois)",
        };
      case 'voute':
        return {
          colorClass: 'text-yellow-300',
          dotBg: 'bg-yellow-300',
          name: 'Or Clair (Voûte)',
          delay: '750 - 1000 ms',
          description: "Couronne et voûte finale (découpage régulier du toit)",
        };
      case 'tous':
      default:
        return {
          colorClass: 'text-amber-400',
          dotBg: 'bg-gradient-to-r from-amber-400 via-cyan-400 to-rose-400',
          name: 'Séquence Complète',
          delay: '0 à 1000 ms',
          description: "Vue d'ensemble de la séquence de tir complète par groupes de micro-retards",
        };
    }
  };

  const handleDownloadSynthesis = () => {
    const allSlides = SLIDE_DECKS[gabarit] || slides;
    const moduleTitle = allSlides[0]?.title || 'Formation HYDROMINES';

    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const marginX = 18;
    const maxWidth = pageWidth - marginX * 2;
    let y = 18;

    const ensureSpace = (needed: number) => {
      if (y + needed > pageHeight - 15) {
        doc.addPage();
        y = 18;
      }
    };

    const addWrappedText = (text: string, fontSize: number, fontStyle: 'normal' | 'bold' = 'normal', color: [number, number, number] = [30, 41, 59]) => {
      doc.setFont('helvetica', fontStyle);
      doc.setFontSize(fontSize);
      doc.setTextColor(...color);
      const lines = doc.splitTextToSize(text, maxWidth);
      ensureSpace(lines.length * (fontSize * 0.42) + 2);
      doc.text(lines, marginX, y);
      y += lines.length * (fontSize * 0.42) + 2;
    };

    try {
      const logoWidth = 22;
      const logoHeight = 22;
      doc.addImage(excellenceLogoImg, 'PNG', (pageWidth - logoWidth) / 2, y, logoWidth, logoHeight);
      y += logoHeight + 4;
    } catch (e) {}

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(180, 140, 40);
    doc.text('INGÉNIERIE MINIÈRE & ABATTAGE · CAS : ROCHES SMI', pageWidth / 2, y, { align: 'center' });
    y += 8;

    doc.setDrawColor(212, 175, 55);
    doc.setLineWidth(0.5);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 8;

    addWrappedText(`FICHE MNÉMOTECHNIQUE DE TERRAIN`, 16, 'bold', [15, 23, 42]);
    addWrappedText(moduleTitle, 12, 'bold', [180, 140, 40]);
    y += 4;

    allSlides.forEach((s, idx) => {
      if (s.type === 'sommaire') return;

      ensureSpace(14);
      doc.setDrawColor(230, 230, 230);
      doc.setLineWidth(0.2);
      doc.line(marginX, y, pageWidth - marginX, y);
      y += 6;

      addWrappedText(`[${idx + 1}] ${s.kicker || ''}`, 8, 'bold', [180, 140, 40]);
      addWrappedText(s.title, 12, 'bold', [15, 23, 42]);
      y += 1;

      if (s.body?.length) {
        s.body.forEach(p => addWrappedText(p, 10, 'normal', [51, 65, 85]));
        y += 2;
      }

      if (s.metrics?.length) {
        addWrappedText('DONNÉES CLÉS :', 9, 'bold', [15, 23, 42]);
        s.metrics.forEach(m => {
          const line = `• ${m.label} : ${m.value}${m.unit ? ' ' + m.unit : ''}${m.subtext ? ' (' + m.subtext + ')' : ''}`;
          addWrappedText(line, 9.5, 'normal', [51, 65, 85]);
        });
        y += 2;
      }

      if (s.ruleOfArt) {
        addWrappedText(`RÈGLE DE L'ART : ${s.ruleOfArt}`, 9.5, 'normal', [15, 100, 60]);
        y += 2;
      }

      if (s.safety) {
        addWrappedText(`⚠ SÉCURITÉ : ${s.safety}`, 9.5, 'bold', [180, 40, 40]);
        y += 2;
      }

      if (s.quiz) {
        addWrappedText(`QUIZ : ${s.quiz.question}`, 9.5, 'bold', [15, 23, 42]);
        s.quiz.options.forEach((opt, i) => {
          addWrappedText(`  ${i === s.quiz!.correctAnswer ? '✓' : '–'} ${opt}`, 9, 'normal', [51, 65, 85]);
        });
        addWrappedText(`Explication : ${s.quiz.explanation}`, 9, 'normal', [51, 65, 85]);
        y += 2;
      }

      y += 3;
    });

    ensureSpace(12);
    doc.setDrawColor(212, 175, 55);
    doc.setLineWidth(0.5);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 6;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(120, 120, 120);
    doc.text(`Document généré depuis la plateforme HYDROMINES — ${new Date().toLocaleDateString('fr-FR')}`, pageWidth / 2, y, { align: 'center' });

    doc.save(`HYDROMINES_Memo_${gabarit}.pdf`);

    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (certificateModalOpen) {
          setCertificateModalOpen(false);
        } else if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          onClose();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [index, totalSlides, onClose, certificateModalOpen]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[9999] bg-gradient-to-b from-white via-amber-50/30 to-white flex flex-col justify-between overflow-hidden font-sans select-none">
      
      {/* Top Presentation Header Bar WITH BANNER EXCELLENCE IMAGE */}
      <div className="border-b border-amber-200 px-4 sm:px-6 py-3 flex items-center justify-between shadow-md relative z-20 overflow-hidden text-white bg-slate-900">
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none opacity-90"
          style={{ backgroundImage: `url(${bannerExcellenceImg})` }}
        />
        {/* Voile sombre : le texte clair reste lisible sur le marbre blanc */}
        <div className="marble-veil absolute inset-0 m-0 bg-[#0b0a08]/70 pointer-events-none" aria-hidden="true" />
        
        {/* Left: SMI Logo & Course Title */}
        <div className="flex items-center gap-3 sm:gap-4 relative z-10">
          <div className="flex items-center gap-2 bg-slate-950 p-1.5 px-3 rounded-xl border border-amber-500/40">
            <img 
              src={excellenceLogoImg} 
              alt="SMI Excellence Logo" 
              className="h-7 w-auto object-contain"
            />
            <div className="hidden md:block text-left border-l border-slate-800 pl-2">
              <span className="text-[10px] font-black uppercase text-amber-400 tracking-widest block">
                HYDROMINES
              </span>
              <span className="text-[9px] text-slate-400 font-extrabold uppercase block">
                CENTRE DE FORMATION
              </span>
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase text-amber-300 tracking-wider bg-amber-500/20 px-2 py-0.5 rounded border border-amber-400/40">
                PROJECTION & FORMATION
              </span>
              <span className="text-[11px] text-amber-400 font-mono font-bold">
                SLIDE {index + 1} / {totalSlides}
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono text-slate-300 bg-slate-950/60 px-2 py-0.5 rounded border border-slate-800">
                <Clock className="w-3 h-3 text-amber-400" /> ~4 min
              </span>
            </div>
            <h3 className="text-white text-sm md:text-base font-black tracking-tight truncate max-w-[200px] sm:max-w-xs md:max-w-md">
              {slide.title}
            </h3>
          </div>
        </div>

        {/* Center: Slide Progress Dots with Tooltip */}
        <div className="hidden lg:flex items-center gap-1.5 max-w-sm w-full mx-4">
          {slides.map((sItem, i) => (
            <button
              key={i}
              onClick={() => handleJumpToSlide(i)}
              className={`h-2 flex-1 rounded-full transition-all cursor-pointer relative group ${
                i === index 
                  ? 'bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.8)] scale-110' 
                  : i < index 
                  ? 'bg-amber-600/70' 
                  : 'bg-slate-800'
              }`}
              title={`${i + 1}. ${sItem.title}`}
            >
              <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 hidden group-hover:block z-30 bg-slate-900 text-white text-[10px] font-bold px-2 py-1 rounded shadow-lg whitespace-nowrap border border-amber-400/40 pointer-events-none">
                {i + 1}. {sItem.title}
              </div>
            </button>
          ))}
        </div>

        {/* Right Controls: Sommaire, Sound Toggle, Certificate, Fullscreen Toggle & Close */}
        <div className="flex items-center gap-1.5 sm:gap-2 relative z-10">
          <button
            onClick={() => handleJumpToSlide(1)}
            className="p-2 sm:px-3 sm:py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 hover:text-white transition-all cursor-pointer border border-amber-500/30 flex items-center gap-1.5 text-xs font-bold"
            title="Sommaire Interactif"
          >
            <ListOrdered className="w-4 h-4" />
            <span className="hidden xl:inline">Sommaire</span>
          </button>

          {gabarit === '12m2' && (
            <button
              onClick={() => setLang(lang === 'fr' ? 'ar' : 'fr')}
              className={`p-2 sm:p-2.5 rounded-xl transition-all cursor-pointer border font-black text-xs ${
                lang === 'ar'
                  ? 'bg-amber-500/20 text-amber-300 border-amber-400/40 hover:bg-amber-500/30'
                  : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
              }`}
              title={lang === 'ar' ? "التبديل إلى الفرنسية" : "Basculer en arabe"}
            >
              {lang === 'ar' ? 'FR' : 'AR'}
            </button>
          )}

          <button
            onClick={handleToggleSound}
            className={`p-2 sm:p-2.5 rounded-xl transition-all cursor-pointer border ${
              soundEnabled 
                ? 'bg-amber-500/20 text-amber-300 border-amber-400/40 hover:bg-amber-500/30' 
                : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
            }`}
            title={soundEnabled ? "Effets sonores activés (Cliquer pour couper)" : "Effets sonores coupés (Cliquer pour activer)"}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            onClick={() => {
              playUiClick();
              setCertificateModalOpen(true);
            }}
            className="px-3 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950 transition-all cursor-pointer shadow-md flex items-center gap-1.5 text-xs font-black"
            title="Générer mon Certificat Officiel SMI"
          >
            <Award className="w-4 h-4" />
            <span className="hidden sm:inline">Certificat</span>
          </button>

          <button
            onClick={toggleFullscreen}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 hover:text-white transition-all cursor-pointer border border-amber-500/30 flex items-center gap-1.5 text-xs font-bold"
            title={isFullscreen ? "Quitter le plein écran" : "Plein Écran Immersion Totale"}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            onClick={() => {
              playUiClick();
              onClose();
            }}
            className="p-2.5 rounded-xl bg-rose-900/80 hover:bg-rose-800 text-rose-200 hover:text-white transition-colors cursor-pointer border border-rose-700/50"
            title="Fermer la formation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Slide Content Workspace WITH FULL NATURAL BACKGROUND IMAGE (100% CONTRAST) */}
      <div className="flex-1 overflow-y-auto p-4 md:p-8 flex items-center justify-center relative overflow-x-hidden">
        
        {/* Full-bleed Background Image with 100% Native Contrast & Clarity (FR / AR adaptive) */}
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none transition-all duration-700"
          style={{ backgroundImage: `url(${lang === 'ar' ? (formationsArBgImg || formationsBgImg) : formationsBgImg})` }}
        />
        
        {/* Filigrane décoratif gauche */}
        <svg
          className="hidden lg:block absolute left-0 top-1/2 -translate-y-1/2 w-48 h-96 pointer-events-none select-none"
          style={{ opacity: 0.04 }}
          viewBox="0 0 200 400"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect x="85" y="20" width="14" height="280" rx="4" fill="#0f172a" />
          <rect x="60" y="290" width="64" height="24" rx="6" fill="#0f172a" />
          <rect x="40" y="314" width="104" height="16" rx="4" fill="#0f172a" />
          <circle cx="92" cy="330" r="10" fill="#0f172a" />
          <circle cx="130" cy="330" r="10" fill="#0f172a" />
          <line x1="92" y1="340" x2="92" y2="380" stroke="#0f172a" strokeWidth="8" />
          <line x1="130" y1="340" x2="130" y2="380" stroke="#0f172a" strokeWidth="8" />
          <path d="M85 15 L92 0 L99 15 Z" fill="#0f172a" />
        </svg>

        {/* Filigrane décoratif droit */}
        <svg
          className="hidden lg:block absolute right-0 top-1/2 -translate-y-1/2 w-48 h-96 pointer-events-none select-none"
          style={{ opacity: 0.04 }}
          viewBox="0 0 200 400"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <circle cx="100" cy="200" r="70" stroke="#0f172a" strokeWidth="6" />
          <circle cx="100" cy="200" r="45" stroke="#0f172a" strokeWidth="6" />
          <circle cx="100" cy="200" r="18" fill="#0f172a" />
          <line x1="100" y1="60" x2="100" y2="120" stroke="#0f172a" strokeWidth="4" />
          <line x1="100" y1="280" x2="100" y2="340" stroke="#0f172a" strokeWidth="4" />
          <line x1="-20" y1="200" x2="40" y2="200" stroke="#0f172a" strokeWidth="4" transform="translate(20,0)" />
          <line x1="160" y1="200" x2="220" y2="200" stroke="#0f172a" strokeWidth="4" transform="translate(-20,0)" />
        </svg>

        {/* Maximize Card Container with smooth directional transition (Ultra-Wide max-w-[1440px] for zero-scroll HD 16:9 presentation) */}
        <div className="max-w-[1440px] w-full relative px-2 sm:px-4">
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={index}
              custom={direction}
              initial={{ opacity: 0, x: direction > 0 ? 30 : -30, scale: 0.99 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: direction > 0 ? -30 : 30, scale: 0.99 }}
              transition={{ duration: 0.28, ease: [0.25, 1, 0.5, 1] }}
              className="w-full bg-white/98 backdrop-blur-sm border border-slate-200/80 rounded-3xl shadow-[0_25px_60px_rgba(15,23,42,0.18)] p-6 md:p-8 lg:p-9 space-y-5 relative overflow-hidden ring-1 ring-amber-500/20 min-h-[620px] flex flex-col justify-between"
              style={{ borderLeft: `4px solid ${getDomainAccentColor(slide.expertTag)}`, direction: lang === 'ar' ? 'rtl' : 'ltr', textAlign: lang === 'ar' ? 'right' : 'left' }}
            >
              {/* Top Gold Bar */}
              <div className="absolute top-0 left-0 right-0 h-2.5 bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-600 shadow-[0_0_15px_rgba(245,158,11,0.5)]" />

              {/* Header Metadata & Expert Badge */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black uppercase tracking-widest text-amber-600 flex items-center gap-1.5 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                    <Layers className="w-3.5 h-3.5 text-amber-500" />
                    {slide.kicker}
                  </span>
                  <span className="text-[10px] font-mono font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                    GABARIT 12 m²
                  </span>
                </div>

                {slide.expertTag && (
                  <span className="text-[11px] font-black uppercase bg-slate-900 text-amber-400 px-3 py-1 rounded-full border border-amber-400/50 shadow-[0_2px_10px_rgba(0,0,0,0.25)] flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5 text-amber-400" />
                    {slide.expertTag}
                  </span>
                )}
              </div>

              {/* SLIDE TYPE: WORKSHOP ATELIER INTERACTIF */}
              {slide.type === 'workshop' || slide.workshopType ? (
                <div className="space-y-4">
                  <div className="border-b border-slate-200 pb-2">
                    <h2 className="text-2xl font-black text-slate-900 tracking-tight">{slide.title}</h2>
                    {slide.body.length > 0 && (
                      <p className="text-sm text-slate-600 mt-1 font-medium">{slide.body[0]}</p>
                    )}
                  </div>

                  {slide.workshopType === 'loading' ? (
                    <LoadingHoleSimulator />
                  ) : slide.workshopType === 'drilling' ? (
                    <DrillingAngleSimulator />
                  ) : (
                    <FieldDiagnosticMission />
                  )}
                </div>
              ) : slide.type === 'intro' ? (
                /* SLIDE TYPE 1: INTRO SLIDE */
                <div className="space-y-6">
                  <div className="relative rounded-2xl overflow-hidden border-2 border-amber-500/40 shadow-xl h-52 md:h-64 flex items-center justify-center text-center p-6">
                    <img 
                      src={bannerExcellenceImg} 
                      alt="Banner Excellence SMI" 
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                    {/* Voile sombre : le texte clair reste lisible sur le marbre blanc */}
                    <div className="marble-veil absolute inset-0 m-0 bg-[#0b0a08]/70 pointer-events-none" aria-hidden="true" />
                    
                    <div className="relative z-10 space-y-3 max-w-3xl">
                      <div className="inline-flex items-center gap-2 bg-slate-950/80 backdrop-blur-md text-amber-400 border border-amber-400/50 text-xs font-black px-4 py-1.5 rounded-full uppercase tracking-wider shadow-lg">
                        <Award className="w-4 h-4 text-amber-400" /> MODULE HAUTE PERFORMANCE SMI
                      </div>
                      <h1 className="gold-title my-1 select-none text-2xl md:text-4xl font-black uppercase tracking-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                        {slide.title}
                      </h1>
                    </div>
                  </div>

                  <div className="space-y-3 text-slate-700 text-sm md:text-base leading-relaxed font-medium">
                    {slide.body.map((p, idx) => (
                      <p key={idx} className="bg-slate-50 p-4 rounded-xl border border-slate-200/80">
                        {p}
                      </p>
                    ))}
                  </div>

                  {/* Key Metrics - SWISS ENGINEERING STYLE */}
                  {slide.metrics && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                      {slide.metrics.map((m, mIdx) => (
                        <div key={mIdx} className="p-4 rounded-2xl shadow-xl border-2 border-amber-500/40 relative overflow-hidden flex flex-col justify-between text-center group transition-all">
                          <div 
                            className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none transition-transform duration-500 group-hover:scale-105"
                            style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0b1220 100%)' }}
                          />
                          <div className="relative z-10 space-y-1.5">
                            <span className="text-[11px] font-black uppercase tracking-wider text-amber-300 block drop-shadow-[0_2px_4px_rgba(0,0,0,1)]">{m.label}</span>
                            <div className="text-2xl sm:text-3xl font-black text-white tracking-tight drop-shadow-[0_3px_8px_rgba(0,0,0,1)] font-mono">
                              {m.value} <span className="text-xs font-black text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,1)]">{m.unit}</span>
                            </div>
                            {m.subtext && <span className="text-[10px] text-slate-100 font-bold block drop-shadow-[0_2px_4px_rgba(0,0,0,1)]">{m.subtext}</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : slide.type === 'sommaire' ? (
                /* SLIDE TYPE 2: INTERACTIVE SOMMAIRE PAR CHAPITRES (5 CHAPITRES + GROUPE NEUTRE) */
                /*
                 * RÉPARTITION DES SLIDES PAR CHAPITRE (MODULE 12M² SMI & MODULES STANDARDS) :
                 * • Chapitre 1 — Géométrie & Outillage :
                 *   - Slide 3 : ÉQUIPEMENTS DE FORATION & TAILLANTS Ø 38 MM
                 *   - Slide 4 : ARCHITECTURE DU PLAN DE TIR (38 TROUS)
                 *   - Slide 5 : LES 4 FAMILLES DU GABARIT
                 * • Chapitre 2 — Méthodologie & Précision :
                 *   - Slide 6 : MÉTHODOLOGIE DU FOREUR
                 *   - Slide 7 : PRÉCISION DE FORAGE & CULOT ZÉRO
                 * • Chapitre 3 — Mécanique du Bouchon D0 :
                 *   - Slide 8 : BOUCHON BRÛLÉ D0 (0 ms)
                 *   - Slide 9 : MÉCANIQUE DU BOUCHON — LA FENÊTRE LIBRE
                 * • Chapitre 4 — Séquence Nonel & Profilage :
                 *   - Slide 10 : EXPANSION GROUPE 1 (D1 +25 ms)
                 *   - Slide 11 : EXPANSION GROUPE 2 (D2 +50 ms)
                 *   - Slide 12 : EXPANSION GROUPE 3 (D3 +75 ms)
                 *   - Slide 13 : EXPANSION GROUPE 4 (D4 +100 ms)
                 *   - Slide 14 : PROFILAGE RADIER & PAREMENTS
                 *   - Slide 15 : DÉCOUPE DOUCE DE VOÛTE (D5/D6 EN DERNIER)
                 * • Chapitre 5 — Pyrotechnie & Bourrage :
                 *   - Slide 16 : PLAN DE CHARGEMENT GLOBAL (TOVEX + ANFO)
                 *   - Slide 17 : BOURRAGE 1/3 — LOI UNIVERSELLE Lb = Kb × D
                 *   - Slide 18 : SOUFFLAGE & CONTRÔLE AVANT CHARGEMENT
                 *   - Slide 19 : BOURRAGE 2/3 — ZONAGE SPATIAL DU FRONT
                 *   - Slide 20 : BOURRAGE 3/3 — MATÉRIAU ARGILEUX & PROTECTION NONEL
                 *   - Slide 21 : CHARGEMENT & AVANCEMENT 100%
                 *   - Slide 22 : TABLEAU DES DOSES PAR TROU & POINTAGE MAGASIN
                 * • 6. Introduction, Synthèse & Évaluation :
                 *   - Slide 1 : INTRODUCTION & CADRAGE DU MODULE
                 *   - Slide 23 : SYNTHÈSE GÉOMÉCANIQUE & BILAN DE VOLÉE
                 *   - Slide 24 : ÉVALUATION DES CONNAISSANCES & CERTIFICATION
                 */
                (() => {
                  // Définition des 5 chapitres pédagogiques + 6e groupe neutre
                  const CHAPTER_DEFS = [
                    {
                      id: 1,
                      title: '1. Géométrie & Outillage',
                      titleAr: 'الهندسة والعتاد',
                      icon: Wrench,
                      colorBg: 'bg-sky-50 border-sky-200 text-sky-900',
                      badgeBg: 'bg-sky-500/15 text-sky-700 border-sky-300',
                      matches: (s: Slide) => {
                        const txt = `${s.kicker} ${s.title}`.toLowerCase();
                        return txt.includes('équipement') || txt.includes('outillage') || txt.includes('taillant') ||
                               txt.includes('architecture') || txt.includes('4 familles') || txt.includes('zonage');
                      }
                    },
                    {
                      id: 2,
                      title: '2. Méthodologie & Précision',
                      titleAr: 'المنهجية والدقة',
                      icon: Compass,
                      colorBg: 'bg-amber-50 border-amber-200 text-amber-900',
                      badgeBg: 'bg-amber-500/15 text-amber-800 border-amber-300',
                      matches: (s: Slide) => {
                        const txt = `${s.kicker} ${s.title}`.toLowerCase();
                        return txt.includes('méthodologie') || txt.includes('précision') || txt.includes('déviation') ||
                               txt.includes('culot zéro') || txt.includes('chronologie');
                      }
                    },
                    {
                      id: 3,
                      title: '3. Mécanique du Bouchon D0',
                      titleAr: 'آلية ثقوب البوشون (Bouchon) D0',
                      icon: Flame,
                      colorBg: 'bg-rose-50 border-rose-200 text-rose-900',
                      badgeBg: 'bg-rose-500/15 text-rose-700 border-rose-300',
                      matches: (s: Slide) => {
                        const txt = `${s.kicker} ${s.title}`.toLowerCase();
                        return txt.includes('bouchon') || txt.includes('fenêtre libre') || txt.includes('brûlé');
                      }
                    },
                    {
                      id: 4,
                      title: '4. Séquence Nonel & Profilage',
                      titleAr: 'التسلسل بنظام Nonel والتشكيل (Profilage)',
                      icon: Clock,
                      colorBg: 'bg-emerald-50 border-emerald-200 text-emerald-900',
                      badgeBg: 'bg-emerald-500/15 text-emerald-700 border-emerald-300',
                      matches: (s: Slide) => {
                        const txt = `${s.kicker} ${s.title}`.toLowerCase();
                        return txt.includes('expansion') || txt.includes('groupe') || txt.includes('g1') ||
                               txt.includes('g2') || txt.includes('g3') || txt.includes('g4') ||
                               txt.includes('profilage') || txt.includes('radier') || txt.includes('parement') ||
                               txt.includes('voûte') || txt.includes('séquence');
                      }
                    },
                    {
                      id: 5,
                      title: '5. Pyrotechnie & Bourrage',
                      titleAr: 'المتفجرات والحشو (Bourrage)',
                      icon: Zap,
                      colorBg: 'bg-purple-50 border-purple-200 text-purple-900',
                      badgeBg: 'bg-purple-500/15 text-purple-700 border-purple-300',
                      matches: (s: Slide) => {
                        const txt = `${s.kicker} ${s.title}`.toLowerCase();
                        return txt.includes('chargement') || txt.includes('bourrage') || txt.includes('soufflage') ||
                               txt.includes('doses') || txt.includes('gestes') || txt.includes('pointage');
                      }
                    },
                    {
                      id: 6,
                      title: 'Introduction, Synthèse & Évaluation',
                      titleAr: 'المقدمة والخلاصة والتقييم',
                      icon: BookOpen,
                      colorBg: 'bg-slate-50 border-slate-200 text-slate-700',
                      badgeBg: 'bg-slate-500/15 text-slate-700 border-slate-300',
                      matches: (s: Slide) => {
                        if (s.type === 'intro' || s.type === 'quiz' || s.type === 'synthesis') return true;
                        const txt = `${s.kicker} ${s.title}`.toLowerCase();
                        return txt.includes('synthèse') || txt.includes('bilan de volée') || txt.includes('bilan d\'abattage');
                      }
                    }
                  ];

                  // Détecter si une slide relève du 6e groupe neutre
                  const isNeutralSlide = (s: Slide) => {
                    if (s.type === 'intro' || s.type === 'quiz' || s.type === 'synthesis') return true;
                    const txt = `${s.kicker} ${s.title}`.toLowerCase();
                    return txt.includes('synthèse') || txt.includes('bilan de volée') || txt.includes('bilan d\'abattage');
                  };

                  // Grouper les slides par chapitre (hors sommaire)
                  const chaptersWithSlides = CHAPTER_DEFS.map((chapter) => {
                    const chapterSlides: { item: Slide; sIdx: number }[] = [];

                    slides.forEach((item, sIdx) => {
                      if (item.type === 'sommaire') return;

                      // Les chapitres thématiques 1 à 5 n'incluent pas les slides neutres (intro, quiz, synthèse)
                      if (chapter.id <= 5 && isNeutralSlide(item)) return;

                      // Le 6e groupe neutre prend uniquement les slides neutres
                      if (chapter.id === 6 && !isNeutralSlide(item)) return;

                      // Vérifier le match thématique
                      if (chapter.matches(item)) {
                        // S'assurer qu'elle n'est pas déjà classée dans un chapitre précédent plus spécifique
                        const alreadyClassified = CHAPTER_DEFS.slice(0, chapter.id - 1).some(prev => prev.matches(item));
                        if (!alreadyClassified || chapter.id === 6) {
                          chapterSlides.push({ item, sIdx });
                        }
                      }
                    });

                    return { ...chapter, slides: chapterSlides };
                  });

                  // Rattachement de secours au chapitre 5 pour toute slide orpheline éventuelle
                  slides.forEach((item, sIdx) => {
                    if (item.type === 'sommaire' || isNeutralSlide(item)) return;
                    const isAssigned = chaptersWithSlides.slice(0, 5).some(c => c.slides.some(s => s.sIdx === sIdx));
                    if (!isAssigned) {
                      chaptersWithSlides[4].slides.push({ item, sIdx });
                    }
                  });

                  return (
                    <div className="space-y-5">
                      {/* Bandeau d'en-tête du sommaire */}
                      <div className="p-5 rounded-2xl border border-amber-500/40 shadow-lg relative overflow-hidden flex items-center gap-4">
                        <div 
                          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
                          style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0b1220 100%)' }}
                        />
                        <div className="relative z-10 bg-slate-900/80 backdrop-blur-md p-2.5 rounded-xl border border-amber-400/40 flex-shrink-0 shadow-md">
                          <ListOrdered className="w-7 h-7 text-amber-400" />
                        </div>
                        <div className="relative z-10">
                          <h4 className="font-black text-lg text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                            {lang === 'ar' ? 'الفهرس التفاعلي للتكوين' : 'Sommaire Interactif de la Formation'}
                          </h4>
                          <p className="text-xs text-slate-200 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                            {lang === 'ar' ? 'انقر على أي فصل للوصول إليه مباشرة.' : "Cliquez sur n'importe quel chapitre pour y accéder directement."}
                          </p>
                        </div>
                      </div>

                      {/* 5 Blocs de chapitres empilés verticalement */}
                      <div className="space-y-4 max-h-[500px] overflow-y-auto pr-2">
                        {chaptersWithSlides.map((chapter) => {
                          if (chapter.slides.length === 0) return null;
                          const IconComp = chapter.icon;

                          return (
                            <div 
                              key={chapter.id}
                              className="rounded-2xl border border-slate-200/90 bg-white/90 shadow-sm overflow-hidden"
                            >
                              {/* En-tête de chapitre */}
                              <div className={`px-4 py-2.5 border-b flex items-center justify-between ${chapter.colorBg}`}>
                                <div className="flex items-center gap-2.5">
                                  <div className="p-1.5 rounded-lg bg-white shadow-xs border border-slate-200/60">
                                    <IconComp className="w-4 h-4" />
                                  </div>
                                  <h5 className="font-extrabold text-xs sm:text-sm tracking-tight">{lang === 'ar' ? chapter.titleAr : chapter.title}</h5>
                                </div>
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${chapter.badgeBg}`}>
                                  {chapter.slides.length} slide{chapter.slides.length > 1 ? 's' : ''}
                                </span>
                              </div>

                              {/* Grille 2 colonnes des boutons de slides du chapitre */}
                              <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-2.5 bg-slate-50/40">
                                {chapter.slides.map(({ item, sIdx }) => {
                                  const arSommaireOverride = AR_OVERRIDES_BY_GABARIT[gabarit]?.[sIdx];
                                  const displayItem = (lang === 'ar' && arSommaireOverride) ? { ...item, ...arSommaireOverride } : item;
                                  return (
                                    <button
                                      key={sIdx}
                                      onClick={() => handleJumpToSlide(sIdx)}
                                      className={`text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer group ${
                                        sIdx === index 
                                          ? 'bg-amber-500 text-slate-950 border-amber-600 font-extrabold shadow-md' 
                                          : 'bg-white hover:bg-amber-50/60 border-slate-200 text-slate-800 hover:border-amber-400'
                                      }`}
                                    >
                                      <span className={`w-6 h-6 rounded-lg flex items-center justify-center font-black text-xs flex-shrink-0 mt-0.5 ${
                                        sIdx === index ? 'bg-slate-950 text-amber-400' : 'bg-slate-100 text-slate-700 group-hover:bg-amber-500 group-hover:text-slate-950 border border-slate-200/60'
                                      }`}>
                                        {sIdx + 1}
                                      </span>
                                      <div className="min-w-0">
                                        <span className="text-[9px] font-black uppercase tracking-wider block opacity-75 truncate">
                                          {displayItem.kicker}
                                        </span>
                                        <h6 className="font-black text-xs sm:text-[13px] leading-snug line-clamp-2">{displayItem.title}</h6>
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()
              ) : slide.type === 'quiz' ? (
                /* SLIDE TYPE 3: QUIZ AVEC RÉCOMPENSE & CERTIFICAT */
                <div className="space-y-6">
                  <div className="flex items-center justify-between gap-3 text-amber-600 bg-amber-50 p-4 rounded-2xl border border-amber-200">
                    <div className="flex items-center gap-3">
                      <HelpCircle className="w-8 h-8 flex-shrink-0" />
                      <div>
                        <h4 className="font-black text-slate-900 text-lg">Évaluation des Connaissances</h4>
                        <p className="text-xs text-slate-600">Validez vos compétences pour débloquer votre Certificat d'Excellence.</p>
                      </div>
                    </div>
                    {quizSubmitted && (
                      <button
                        onClick={() => {
                          playUiClick();
                          setCertificateModalOpen(true);
                        }}
                        className="px-4 py-2 bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl flex items-center gap-1.5 shadow-md cursor-pointer transition-all"
                      >
                        <Award className="w-4 h-4" /> Certificat PDF
                      </button>
                    )}
                  </div>

                  {slide.quiz && (
                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 space-y-4">
                      <h5 className="font-black text-slate-900 text-base">{slide.quiz.question}</h5>
                      <div className="space-y-2.5">
                        {slide.quiz.options.map((opt, optIdx) => {
                          const isSelected = selectedAnswer === optIdx;
                          const isCorrect = optIdx === slide.quiz?.correctAnswer;
                          
                          let btnStyle = "bg-white border-slate-200 text-slate-800 hover:border-amber-400 hover:bg-amber-50/50";
                          if (quizSubmitted) {
                            if (isCorrect) {
                              btnStyle = "bg-emerald-700 text-white border-emerald-700 font-extrabold";
                            } else if (isSelected && !isCorrect) {
                              btnStyle = "bg-rose-500 text-white border-rose-600 font-bold";
                            } else {
                              btnStyle = "bg-slate-100 border-slate-200 text-slate-400 opacity-60";
                            }
                          } else if (isSelected) {
                            btnStyle = "bg-slate-900 text-white border-slate-900 font-extrabold";
                          }

                          return (
                            <button
                              key={optIdx}
                              disabled={quizSubmitted}
                              onClick={() => {
                                playUiClick();
                                setSelectedAnswer(optIdx);
                              }}
                              className={`w-full text-left p-4 rounded-xl border text-sm transition-all flex items-center justify-between cursor-pointer ${btnStyle}`}
                            >
                              <div className="flex items-center gap-3">
                                <span className={`w-6 h-6 rounded-full text-xs flex items-center justify-center font-black ${
                                  isSelected ? 'bg-amber-400 text-slate-900' : 'bg-slate-200 text-slate-700'
                                }`}>
                                  {String.fromCharCode(65 + optIdx)}
                                </span>
                                <span>{opt}</span>
                              </div>
                              {quizSubmitted && isCorrect && <CheckCircle2 className="w-5 h-5 text-white" />}
                            </button>
                          );
                        })}
                      </div>

                      {!quizSubmitted ? (
                        <button
                          onClick={handleQuizSubmit}
                          disabled={selectedAnswer === null}
                          className="w-full py-3 bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-slate-950 font-black rounded-xl uppercase text-xs tracking-wider transition-colors shadow-md cursor-pointer mt-4"
                        >
                          Valider ma Réponse
                        </button>
                      ) : (
                        <div className="p-4.5 rounded-2xl border border-amber-500/30 relative overflow-hidden shadow-md">
                          <div 
                            className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
                            style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0b1220 100%)' }}
                          />
                          <div className="relative z-10 space-y-1.5 text-xs">
                            <p className="font-black flex items-center gap-2 text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                              <ShieldCheck className="w-4 h-4 text-amber-400" /> Validation Technique & Règle de l'Art :
                            </p>
                            <p className="text-slate-100 font-medium leading-relaxed drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">{slide.quiz.explanation}</p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : slide.type === 'synthesis' ? (
                /* SLIDE TYPE 4: SYNTHESIS */
                <div className="space-y-6">
                  <div className="p-6 rounded-2xl shadow-lg border border-amber-500/40 relative overflow-hidden flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div 
                      className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
                      style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0b1220 100%)' }}
                    />
                    <div className="relative z-10 flex items-center gap-4">
                      <div className="bg-slate-900/80 backdrop-blur-md p-2.5 rounded-xl border border-amber-400/40 flex-shrink-0 shadow-md">
                        <Award className="w-8 h-8 text-amber-400" />
                      </div>
                      <div>
                        <h4 className="font-black text-xl text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">Fiche Mnémotechnique & Certificat</h4>
                        <p className="text-xs text-slate-200 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">Synthèse opérationnelle pour le boutefeu et chef de chantier.</p>
                      </div>
                    </div>
                    
                    <div className="relative z-10 flex items-center gap-2 w-full sm:w-auto">
                      <button
                        onClick={handleDownloadSynthesis}
                        className="flex-1 sm:flex-none px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-amber-400 border border-amber-400/40 font-black text-xs uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
                      >
                        {copied ? <Check className="w-4 h-4" /> : <Download className="w-4 h-4" />}
                        {copied ? 'Téléchargé !' : 'Fiche Synthèse'}
                      </button>

                      <button
                        onClick={() => {
                          playUiClick();
                          setCertificateModalOpen(true);
                        }}
                        className="flex-1 sm:flex-none px-4 py-2.5 bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
                      >
                        <Award className="w-4 h-4" /> Certificat PDF
                      </button>
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 space-y-3 font-mono text-xs text-slate-800">
                    {slide.body.map((line, idx) => (
                      <div key={idx} className="p-3.5 bg-white border border-slate-200 rounded-xl flex items-start gap-3 shadow-sm">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500 mt-1 flex-shrink-0" />
                        <p className="leading-relaxed font-sans text-slate-800 font-bold">{line}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                /* SLIDE TYPE 5: TECHNICAL SLIDE WITH SCHEMAS & SIMULATION */
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
                  <div className={`space-y-4 ${(slide.showSchema || slide.customGraphic) ? 'lg:col-span-5 xl:col-span-5' : 'lg:col-span-12'}`}>
                    <h2 className="text-xl md:text-2xl lg:text-[26px] font-black text-slate-900 tracking-tight leading-snug">
                      {slide.title}
                    </h2>

                    <div className="space-y-2.5 text-slate-700 text-sm md:text-[15px] leading-relaxed">
                      {slide.body.map((paragraph, pIdx) => {
                        const isBourrageFormula = slide.kicker?.includes('BOURRAGE 1/3') && paragraph.includes('Formule Universelle Langefors-Konya');
                        const isBouchonFormula = slide.kicker?.includes('BOUCHON BRÛLÉ D0') && paragraph.includes('formule de Chapman-Jouguet');

                        return (
                          <React.Fragment key={pIdx}>
                            <p className="bg-slate-50/90 p-3.5 rounded-xl border border-slate-200/80 font-medium">
                              {paragraph}
                            </p>
                            {isBourrageFormula && (
                              <FormulaCard 
                                formula="Lb = Kb × D" 
                                legend="Lb = longueur de bourrage, Kb = coefficient de dureté de la roche, D = diamètre du trou (3,8 cm)" 
                              />
                            )}
                            {isBouchonFormula && (
                              <FormulaCard 
                                formula="Pcj ≈ (ρ₀ × VOD²) / 4" 
                                legend="Pcj = pression de détonation (Pa), ρ₀ = densité de l'explosif (kg/m³), VOD = vitesse de détonation (m/s)" 
                              />
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>

                    {/* Key Metrics - SWISS STYLE WITH HIGH CONTRAST */}
                    {slide.metrics && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                        {slide.metrics.map((m, mIdx) => (
                          <div key={mIdx} className="p-3 rounded-xl shadow-md border-2 border-amber-500/40 relative overflow-hidden text-center space-y-1 group transition-all">
                            <div 
                              className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none transition-transform duration-500 group-hover:scale-105"
                              style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0b1220 100%)' }}
                            />
                            <div className="relative z-10">
                              <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 block drop-shadow-[0_2px_4px_rgba(0,0,0,1)]">{m.label}</span>
                              <div className="text-lg sm:text-xl font-black text-white drop-shadow-[0_3px_6px_rgba(0,0,0,1)] font-mono">
                                {m.value} <span className="text-xs font-black text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,1)]">{m.unit}</span>
                              </div>
                              {m.subtext && <span className="text-[9px] text-slate-100 font-bold block truncate drop-shadow-[0_2px_4px_rgba(0,0,0,1)]">{m.subtext}</span>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Rule of Art */}
                    {slide.ruleOfArt && (
                      <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-3.5 flex items-start gap-3">
                        <ShieldCheck className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                        <div>
                          <h5 className="font-extrabold text-amber-900 text-xs uppercase tracking-wider">Règle de l'Art & Métier :</h5>
                          <p className="text-xs sm:text-[13px] text-amber-900 font-medium mt-0.5 leading-relaxed">{slide.ruleOfArt}</p>
                        </div>
                      </div>
                    )}

                    {/* Safety Alert */}
                    {slide.safety && (
                      <div className="bg-rose-50 border-2 border-rose-300 rounded-xl p-3.5 flex items-start gap-3">
                        <ShieldAlert className="w-5 h-5 text-rose-600 flex-shrink-0 mt-0.5" />
                        <div>
                          <h5 className="font-extrabold text-rose-900 text-xs uppercase tracking-wider">Alerte Sécurité Non Négociable :</h5>
                          <p className="text-xs sm:text-[13px] text-rose-900 font-semibold mt-0.5 leading-relaxed">{slide.safety}</p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Schema Graphic or Custom Diagram Column (Broadened to 7/12 for high visibility) */}
                  {slide.customGraphic ? (
                    <div className="lg:col-span-7 xl:col-span-7 space-y-3">
                      {slide.customGraphic === 'drilling_clean' ? (
                        <DrillingCleanHoleGraphic lang={lang} />
                      ) : slide.customGraphic === 'bourrage_zonage' ? (
                        <BourrageZonageViewer lang={lang} />
                      ) : slide.customGraphic === 'bourrage_nonel' ? (
                        <BourrageNonelArgileViewer lang={lang} />
                      ) : slide.customGraphic === 'bouchon_fenetre' ? (
                        <BouchonFenetreGraphic lang={lang} />
                      ) : slide.customGraphic === 'gestes_boutefeu' ? (
                        <GestesBoutefeuGraphic lang={lang} />
                      ) : slide.customGraphic === 'familles_trous' ? (
                        <FamillesTrousGraphic lang={lang} />
                      ) : slide.customGraphic === 'deviation_forage' ? (
                        <DeviationForageGraphic lang={lang} />
                      ) : slide.customGraphic === 'tableau_doses' ? (
                        <TableauDosesGraphic lang={lang} />
                      ) : (
                        <BourrageDiagramViewer diameterMm={38} holeDepthM={1.70} lang={lang} />
                      )}
                    </div>
                  ) : slide.showSchema && (
                    <div className="lg:col-span-7 xl:col-span-7 space-y-3">
                      {/* Mode Switcher Tabs */}
                      <div className="flex items-center justify-between bg-slate-100 p-1 rounded-xl border border-slate-200">
                        <button
                          onClick={() => {
                            playUiClick();
                            setSchemaMode('stepper');
                          }}
                          className={`flex-1 py-1 px-2.5 rounded-lg text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            schemaMode === 'stepper'
                              ? 'bg-slate-900 text-amber-400 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Play className="w-3 h-3 fill-current" /> Séquence Dynamique
                        </button>
                        
                        <button
                          onClick={() => {
                            playUiClick();
                            setSchemaMode('blueprint');
                          }}
                          className={`flex-1 py-1 px-2.5 rounded-lg text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            schemaMode === 'blueprint'
                              ? 'bg-amber-500 text-slate-950 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <ZoomIn className="w-3 h-3" /> Blueprint HD
                        </button>
                      </div>

                      {schemaMode === 'blueprint' ? (
                        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xl p-2">
                          <BlueprintInspectionViewer 
                            gabarit={slide.schemaType || (gabarit as GabaritType) || '12m2'} 
                            initialStep={activeSimStep}
                          />
                        </div>
                      ) : (
                        <div className="bg-slate-950 rounded-2xl p-3.5 sm:p-4 border-2 border-slate-800 shadow-2xl space-y-2.5">
                          <div className="flex items-center justify-between text-white border-b border-slate-800 pb-2">
                            <span className="text-[10px] font-black uppercase text-amber-400 tracking-wider flex items-center gap-1.5">
                              <Eye className="w-3 h-3" /> Séquence de Tir Interactive
                            </span>
                            
                            {/* Simulation Play / Pause Button */}
                            <button
                              onClick={() => {
                                playUiClick();
                                setIsSimulating(!isSimulating);
                              }}
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer ${
                                isSimulating 
                                  ? 'bg-rose-500 text-white animate-pulse' 
                                  : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                              }`}
                            >
                              {isSimulating ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 fill-current" />}
                              {isSimulating ? 'Pause' : 'Simuler Tir'}
                            </button>
                          </div>

                          {/* SVG Schema Viewer with Hover Inspector */}
                          <div className="h-60 sm:h-72 w-full flex items-center justify-center relative">
                            <FormationSchemaViewer
                              gabarit={slide.schemaType || (gabarit as GabaritType) || '12m2'}
                              highlightStep={activeSimStep}
                              className="w-full h-full max-h-60 sm:max-h-72"
                            />
                          </div>

                          {/* Micro-delays Step Selector Bar */}
                          <div className="grid grid-cols-4 gap-1 pt-0.5">
                            {(['bouchon', 'g1', 'g2', 'g3', 'g4', 'radier_parements', 'voute', 'tous'] as FormationBlastStep[]).map((st) => {
                              const isCur = activeSimStep === st;
                              const labels: Record<FormationBlastStep, string> = {
                                bouchon: 'D0 0ms',
                                g1: 'G1 25ms',
                                g2: 'G2 50ms',
                                g3: 'G3 75ms',
                                g4: 'G4 100ms',
                                radier_parements: 'Sole/Murs',
                                voute: 'Voûte',
                                tous: 'Tous'
                              };
                              return (
                                <button
                                  key={st}
                                  onClick={() => {
                                    playUiClick();
                                    setIsSimulating(false);
                                    setActiveSimStep(st);
                                  }}
                                  className={`py-1 text-[9px] font-black rounded-lg border transition-all cursor-pointer ${
                                    isCur
                                      ? 'bg-amber-400 text-slate-950 border-amber-400 shadow-md scale-105'
                                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white hover:border-slate-700'
                                  }`}
                                >
                                  {labels[st]}
                                </button>
                              );
                            })}
                          </div>

                          {/* Dynamic Legend */}
                          {(() => {
                            const legend = getStepLegendInfo(activeSimStep);
                            return (
                              <div className="bg-slate-900/90 p-2.5 rounded-xl border border-slate-800 text-center space-y-0.5">
                                <div className="flex items-center justify-center gap-2 text-[11px]">
                                  <span className={`w-2.5 h-2.5 rounded-full ${legend.dotBg} inline-block flex-shrink-0 shadow-sm`} />
                                  <span className={`font-black ${legend.colorClass} uppercase tracking-wider`}>
                                    {legend.name} • {legend.delay}
                                  </span>
                                </div>
                                <p className="text-[10px] text-slate-300 font-medium leading-tight">
                                  {legend.description}
                                </p>
                              </div>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* Bottom Navigation Toolbar */}
      <div className="bg-slate-900 border-t border-amber-200 px-6 py-4 flex items-center justify-between shadow-2xl relative z-20">
        <button
          onClick={handlePrev}
          disabled={index === 0}
          className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-white text-xs font-black uppercase tracking-wider rounded-xl flex items-center gap-2 transition-colors cursor-pointer border border-slate-700"
        >
          <ChevronLeft className="w-4 h-4" /> Précédent
        </button>

        <div className="flex items-center gap-4">
          <button
            onClick={handleReset}
            className="p-2.5 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-xl transition-colors cursor-pointer border border-slate-700"
            title="Recommencer la formation"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <span className="text-xs text-amber-400 font-mono font-bold hidden sm:inline">
            Slide {index + 1} de {totalSlides}
          </span>
          <div className="hidden md:flex items-center gap-3 text-[10px] text-slate-400 font-mono">
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-400">←</kbd>
              <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-400">→</kbd>
              Naviguer
            </span>
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-400">Esc</kbd>
              Quitter
            </span>
          </div>
        </div>

        <button
          onClick={handleNext}
          disabled={index === totalSlides - 1}
          className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-30 text-slate-950 text-xs font-black uppercase tracking-wider rounded-xl flex items-center gap-2 transition-all shadow-md cursor-pointer"
        >
          Suivant <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Modal Prestige Certificat Officiel d'Excellence SMI */}
      <PrestigeCertificateModal
        isOpen={certificateModalOpen}
        onClose={() => setCertificateModalOpen(false)}
        moduleName={slides[0]?.title || `Standard Gabarit ${gabarit.toUpperCase()}`}
        gabarit={gabarit}
        initialScore={score > 0 ? Math.round((score / Math.max(1, slides.filter(s => s.quiz).length)) * 100) : 98}
      />

    </div>
  );
};

