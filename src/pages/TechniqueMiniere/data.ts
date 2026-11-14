import { HoleInfo, QuizQuestion, GabaritType } from './types';

export const HOLES_DATA: HoleInfo[] = [
  // BOUCHON BRÛLÉ (9 trous : 3 vides centraux + 6 chargés instantanés)
  // 3 trous vides (colonne centrale x=500, volume d'expansion cumulé selon Langefors-Kihlström)
  {
    id: 'v1',
    name: 'Bouchon - Trou Vide Central Supérieur (Ø 38 mm)',
    x: 500,
    y: 400,
    type: 'vide',
    label: 'V',
    desc: 'Trou vide d\'expansion (non chargé). Offre une surface libre et un volume de décompression immédiat pour le cisaillement de la roche.',
    delay: 0
  },
  {
    id: 'v2',
    name: 'Bouchon - Trou Vide Central Médian (Ø 38 mm)',
    x: 500,
    y: 430,
    type: 'vide',
    label: 'V',
    desc: 'Épicentre de décompression du bouchon. Reçoit la première onde de choc de rupture.',
    delay: 0
  },
  {
    id: 'v3',
    name: 'Bouchon - Trou Vide Central Inférieur (Ø 38 mm)',
    x: 500,
    y: 460,
    type: 'vide',
    label: 'V',
    desc: 'Trou d\'expansion inférieur. Facilite l\'évacuation gravitaire initiale des débris broyés.',
    delay: 0
  },
  // 3 trous chargés gauche (colonne gauche x=470, amorçage 0 ms avec cartouche de pied Tovex/Gomme A)
  {
    id: 'c1',
    name: 'Bouchon - Trou Chargé Gauche Supérieur',
    x: 470,
    y: 400,
    type: 'charge',
    label: '0',
    desc: 'Amorçage instantané (0 ms). Pousse la roche horizontalement vers la fente centrale libre.',
    delay: 0
  },
  {
    id: 'c2',
    name: 'Bouchon - Trou Chargé Gauche Médian',
    x: 470,
    y: 430,
    type: 'charge',
    label: '0',
    desc: 'Cisaillement direct vers le centre (0 ms). Libère le premier bloc de roche solide.',
    delay: 0
  },
  {
    id: 'c3',
    name: 'Bouchon - Trou Chargé Gauche Inférieur',
    x: 470,
    y: 460,
    type: 'charge',
    label: '0',
    desc: 'Assure la fracturation de la semelle gauche du bouchon (0 ms).',
    delay: 0
  },
  // 3 trous chargés droit (colonne droite x=530)
  {
    id: 'c4',
    name: 'Bouchon - Trou Chargé Droit Supérieur',
    x: 530,
    y: 400,
    type: 'charge',
    label: '0',
    desc: 'Amorçage instantané (0 ms). Pousse la roche symétriquement vers le vide d\'expansion.',
    delay: 0
  },
  {
    id: 'c5',
    name: 'Bouchon - Trou Chargé Droit Médian',
    x: 530,
    y: 430,
    type: 'charge',
    label: '0',
    desc: 'Libération symétrique droite par cisaillement direct à haute pression (0 ms).',
    delay: 0
  },
  {
    id: 'c6',
    name: 'Bouchon - Trou Chargé Droit Inférieur',
    x: 530,
    y: 460,
    type: 'charge',
    label: '0',
    desc: 'Assure la fracturation de la semelle droite du bouchon brûlé (0 ms).',
    delay: 0
  },

  // GROUPE 1 (4 trous, bleu - Échelon 1 : 25 ms)
  {
    id: 'g1_1',
    name: 'Groupe d\'Élargissement 1 - Haut Gauche',
    x: 430,
    y: 360,
    type: 'g1',
    label: '1',
    desc: 'Élargissement 1er échelon (25 ms). Pousse diagonalement vers la cavité centrale libérée.',
    delay: 25
  },
  {
    id: 'g1_2',
    name: 'Groupe d\'Élargissement 1 - Haut Droit',
    x: 570,
    y: 360,
    type: 'g1',
    label: '1',
    desc: 'Élargissement 1er échelon (25 ms). Fragmente le massif supérieur et élargit la cavité primaire.',
    delay: 25
  },
  {
    id: 'g1_3',
    name: 'Groupe d\'Élargissement 1 - Bas Gauche',
    x: 430,
    y: 500,
    type: 'g1',
    label: '1',
    desc: 'Élargissement 1er échelon (25 ms). Éjecte les blocs de base vers la cavité centrale.',
    delay: 25
  },
  {
    id: 'g1_4',
    name: 'Groupe d\'Élargissement 1 - Bas Droit',
    x: 570,
    y: 500,
    type: 'g1',
    label: '1',
    desc: 'Élargissement 1er échelon (25 ms). Équilibre l\'abattage du premier anneau concentrique.',
    delay: 25
  },

  // GROUPE 2 (4 trous, rouge - Échelon 2 : 50 ms)
  {
    id: 'g2_1',
    name: 'Groupe d\'Élargissement 2 - Gauche',
    x: 340,
    y: 430,
    type: 'g2',
    label: '2',
    desc: 'Élargissement 2ème échelon (50 ms). Cisaille la roche à gauche vers le vide élargi.',
    delay: 50
  },
  {
    id: 'g2_2',
    name: 'Groupe d\'Élargissement 2 - Droite',
    x: 660,
    y: 430,
    type: 'g2',
    label: '2',
    desc: 'Élargissement 2ème échelon (50 ms). Cisaille la roche à droite vers le vide.',
    delay: 50
  },
  {
    id: 'g2_3',
    name: 'Groupe d\'Élargissement 2 - Haut',
    x: 500,
    y: 280,
    type: 'g2',
    label: '2',
    desc: 'Élargissement 2ème échelon (50 ms). Prépare la rupture de la section sous voûte.',
    delay: 50
  },
  {
    id: 'g2_4',
    name: 'Groupe d\'Élargissement 2 - Bas',
    x: 500,
    y: 580,
    type: 'g2',
    label: '2',
    desc: 'Élargissement 2ème échelon (50 ms). Soulage l\'effort requis pour les trous de radier.',
    delay: 50
  },

  // GROUPE 3 (4 trous, cyan - Échelon 3 : 75 ms)
  {
    id: 'g3_1',
    name: 'Groupe d\'Élargissement 3 - Haut Gauche',
    x: 260,
    y: 240,
    type: 'g3',
    label: '3',
    desc: 'Élargissement 3ème échelon (75 ms). Fragmente la roche en diagonale haute-gauche.',
    delay: 75
  },
  {
    id: 'g3_2',
    name: 'Groupe d\'Élargissement 3 - Haut Droit',
    x: 740,
    y: 240,
    type: 'g3',
    label: '3',
    desc: 'Élargissement 3ème échelon (75 ms). Fragmente la roche en diagonale haute-droite.',
    delay: 75
  },
  {
    id: 'g3_3',
    name: 'Groupe d\'Élargissement 3 - Bas Gauche',
    x: 260,
    y: 555,
    type: 'g3',
    label: '3',
    desc: 'Élargissement 3ème échelon (75 ms). Ébauche l\'angle inférieur gauche de la galerie.',
    delay: 75
  },
  {
    id: 'g3_4',
    name: 'Groupe d\'Élargissement 3 - Bas Droit',
    x: 740,
    y: 555,
    type: 'g3',
    label: '3',
    desc: 'Élargissement 3ème échelon (75 ms). Ébauche l\'angle inférieur droit de la galerie.',
    delay: 75
  },

  // GROUPE 4 (4 trous, orange - Échelon 4 : 100 ms)
  {
    id: 'g4_1',
    name: 'Groupe d\'Élargissement 4 - Gauche',
    x: 180,
    y: 430,
    type: 'g4',
    label: '4',
    desc: 'Élargissement 4ème échelon (100 ms). Nettoie la zone médiane latérale gauche.',
    delay: 100
  },
  {
    id: 'g4_2',
    name: 'Groupe d\'Élargissement 4 - Droite',
    x: 820,
    y: 430,
    type: 'g4',
    label: '4',
    desc: 'Élargissement 4ème échelon (100 ms). Nettoie la zone médiane latérale droite.',
    delay: 100
  },
  {
    id: 'g4_3',
    name: 'Groupe d\'Élargissement 4 - Haut',
    x: 500,
    y: 170,
    type: 'g4',
    label: '4',
    desc: 'Élargissement 4ème échelon (100 ms). Libère l\'espace vertical sous la clé de voûte.',
    delay: 100
  },
  {
    id: 'g4_4',
    name: 'Groupe d\'Élargissement 4 - Bas',
    x: 500,
    y: 615,
    type: 'g4',
    label: '4',
    desc: 'Élargissement 4ème échelon (100 ms). Assure l\'abaissement final du cœur au-dessus du radier.',
    delay: 100
  },

  // RADIER (4 trous, violet - Échelon 5 : 125 ms -> dégage la sole par gravité)
  {
    id: 'rad1',
    name: 'Trou de Radier 1 - Pied Gauche',
    x: 160,
    y: 635,
    type: 'radier',
    label: 'R',
    desc: 'Découpe du radier (125 ms). Assure le niveau plat du sol et évite les bosselures en coin gauche.',
    delay: 125
  },
  {
    id: 'rad2',
    name: 'Trou de Radier 2 - Centre Gauche',
    x: 385,
    y: 635,
    type: 'radier',
    label: 'R',
    desc: 'Découpe du radier (125 ms). Nivelle la sole et assure une plate-forme plane pour les chargeuses LHD.',
    delay: 125
  },
  {
    id: 'rad3',
    name: 'Trou de Radier 3 - Centre Droit',
    x: 615,
    y: 635,
    type: 'radier',
    label: 'R',
    desc: 'Découpe du radier (125 ms). Maintient le plat de chargement central droit.',
    delay: 125
  },
  {
    id: 'rad4',
    name: 'Trou de Radier 4 - Pied Droit',
    x: 840,
    y: 635,
    type: 'radier',
    label: 'R',
    desc: 'Découpe du radier (125 ms). Profilage bas d\'angle droit.',
    delay: 125
  },

  // PAREMENTS (6 trous total, vert teal - Échelon 6 : 125 ms -> découpe les flancs)
  // Gauche
  {
    id: 'pg1',
    name: 'Trou de Parement Gauche - Bas',
    x: 125,
    y: 570,
    type: 'parement',
    label: 'PG',
    desc: 'Découpe parement gauche (125 ms). Définit la verticalité inférieure de la paroi.',
    delay: 125
  },
  {
    id: 'pg2',
    name: 'Trou de Parement Gauche - Milieu',
    x: 125,
    y: 450,
    type: 'parement',
    label: 'PG',
    desc: 'Découpe parement gauche (125 ms). Calibre la largeur utile de la galerie souterraine.',
    delay: 125
  },
  {
    id: 'pg3',
    name: 'Trou de Parement Gauche - Haut',
    x: 140,
    y: 330,
    type: 'parement',
    label: 'PG',
    desc: 'Découpe parement gauche (125 ms). Assure la transition avec la naissance de voûte.',
    delay: 125
  },
  // Droit
  {
    id: 'pd1',
    name: 'Trou de Parement Droit - Bas',
    x: 875,
    y: 570,
    type: 'parement',
    label: 'PD',
    desc: 'Découpe parement droit (125 ms). Définit la verticalité inférieure de la paroi droite.',
    delay: 125
  },
  {
    id: 'pd2',
    name: 'Trou de Parement Droit - Milieu',
    x: 875,
    y: 450,
    type: 'parement',
    label: 'PD',
    desc: 'Découpe parement droit (125 ms). Garantit la régularité et le profil utile droit.',
    delay: 125
  },
  {
    id: 'pd3',
    name: 'Trou de Parement Droit - Haut',
    x: 860,
    y: 330,
    type: 'parement',
    label: 'PD',
    desc: 'Découpe parement droit (125 ms). Raccordement symétrique droit à la voûte.',
    delay: 125
  },

  // VOÛTE (3 trous, rose - Échelon 7 final : 150 ms -> lissage doux préservant le toit)
  {
    id: 'voute1',
    name: 'Trou de Voûte - Clé de Voûte (Centre)',
    x: 500,
    y: 80,
    type: 'voute',
    label: 'VC',
    desc: 'Tir contrôlé de voûte (150 ms). Lissage final créant un arc régulier auto-portant sans ébranler le toit.',
    delay: 150
  },
  {
    id: 'voute2',
    name: 'Trou de Voûte - Flanc Gauche',
    x: 250,
    y: 200,
    type: 'voute',
    label: 'VL',
    desc: 'Tir contrôlé de voûte (150 ms). Découpe l\'épaulement cintré gauche de la galerie.',
    delay: 150
  },
  {
    id: 'voute3',
    name: 'Trou de Voûte - Flanc Droit',
    x: 750,
    y: 200,
    type: 'voute',
    label: 'VL',
    desc: 'Tir contrôlé de voûte (150 ms). Découpe l\'épaulement cintré droit de la galerie.',
    delay: 150
  }
];

export const HOLES_DATA_9: HoleInfo[] = [
  // BOUCHON CYLINDRIQUE (5 trous : 1 trou vide central réalésé Ø76mm + 4 trous chargés instantanés 0 ms)
  {
    id: 'v9_1',
    name: 'Bouchon - Trou Vide Central Réalésé (Ø 76 mm)',
    x: 500,
    y: 352,
    type: 'vide',
    label: 'V',
    desc: 'Trou vide central foré à Ø38mm puis réalésé à Ø76mm. Assure la surface de décompression nécessaire à l\'arrachement complet du métrage foré.',
    delay: 0
  },

  // 4 trous chargés du bouchon (0 ms - amorçage Tovex/Gomme A)
  {
    id: 'c9_1',
    name: 'Bouchon - Trou Chargé Haut',
    x: 500,
    y: 298,
    type: 'charge',
    label: '0',
    desc: 'Amorçage instantané (0 ms). Pousse la roche verticalement vers le trou vide central de décompression.',
    delay: 0
  },
  {
    id: 'c9_2',
    name: 'Bouchon - Trou Chargé Bas',
    x: 500,
    y: 406,
    type: 'charge',
    label: '0',
    desc: 'Amorçage instantané (0 ms). Pousse le massif inférieur vers la surface libre du trou vide central.',
    delay: 0
  },
  {
    id: 'c9_3',
    name: 'Bouchon - Trou Chargé Gauche',
    x: 446,
    y: 352,
    type: 'charge',
    label: '0',
    desc: 'Amorçage instantané (0 ms). Pousse la roche horizontalement gauche vers le centre libre.',
    delay: 0
  },
  {
    id: 'c9_4',
    name: 'Bouchon - Trou Chargé Droite',
    x: 554,
    y: 352,
    type: 'charge',
    label: '0',
    desc: 'Amorçage instantané (0 ms). Pousse la roche horizontalement droite vers le centre libre.',
    delay: 0
  },

  // GROUPE 1 (4 trous, bleu - Échelon 1 : 25 ms)
  {
    id: 'g1_9_1',
    name: 'Groupe d\'Élargissement 1 - Haut Gauche',
    x: 450,
    y: 292,
    type: 'g1',
    label: '1',
    desc: 'Élargissement 1er échelon (25 ms). Fragmente la roche en diagonale vers la cavité initiale ouverte.',
    delay: 25
  },
  {
    id: 'g1_9_2',
    name: 'Groupe d\'Élargissement 1 - Haut Droit',
    x: 550,
    y: 292,
    type: 'g1',
    label: '1',
    desc: 'Élargissement 1er échelon (25 ms). Fragmente la roche en diagonale supérieure droite.',
    delay: 25
  },
  {
    id: 'g1_9_3',
    name: 'Groupe d\'Élargissement 1 - Bas Gauche',
    x: 450,
    y: 412,
    type: 'g1',
    label: '1',
    desc: 'Élargissement 1er échelon (25 ms). Cisaille la base du cœur vers le centre libre.',
    delay: 25
  },
  {
    id: 'g1_9_4',
    name: 'Groupe d\'Élargissement 1 - Bas Droit',
    x: 550,
    y: 412,
    type: 'g1',
    label: '1',
    desc: 'Élargissement 1er échelon (25 ms). Pousse diagonalement vers la droite.',
    delay: 25
  },

  // GROUPE 2 (4 trous, rouge - Échelon 2 : 50 ms)
  {
    id: 'g2_9_1',
    name: 'Groupe d\'Élargissement 2 - Gauche',
    x: 380,
    y: 352,
    type: 'g2',
    label: '2',
    desc: 'Élargissement 2ème échelon (50 ms). Cisaille la roche latérale gauche.',
    delay: 50
  },
  {
    id: 'g2_9_2',
    name: 'Groupe d\'Élargissement 2 - Droite',
    x: 620,
    y: 352,
    type: 'g2',
    label: '2',
    desc: 'Élargissement 2ème échelon (50 ms). Cisaille la roche latérale droite.',
    delay: 50
  },
  {
    id: 'g2_9_3',
    name: 'Groupe d\'Élargissement 2 - Haut',
    x: 500,
    y: 242,
    type: 'g2',
    label: '2',
    desc: 'Élargissement 2ème échelon (50 ms). Crée l\'espace sous la voûte.',
    delay: 50
  },
  {
    id: 'g2_9_4',
    name: 'Groupe d\'Élargissement 2 - Bas',
    x: 500,
    y: 462,
    type: 'g2',
    label: '2',
    desc: 'Élargissement 2ème échelon (50 ms). Pousse et fragmente vers le bas du cœur.',
    delay: 50
  },

  // GROUPE 3 (4 trous, cyan - Échelon 3 : 75 ms)
  {
    id: 'g3_9_1',
    name: 'Groupe d\'Élargissement 3 - Haut Gauche',
    x: 320,
    y: 202,
    type: 'g3',
    label: '3',
    desc: 'Dernier élargissement (75 ms). Nettoie les bords et finalise le vide central avant le contour.',
    delay: 75
  },
  {
    id: 'g3_9_2',
    name: 'Groupe d\'Élargissement 3 - Haut Droit',
    x: 680,
    y: 202,
    type: 'g3',
    label: '3',
    desc: 'Dernier élargissement (75 ms). Nettoie les bords et finalise le vide central avant le contour.',
    delay: 75
  },
  {
    id: 'g3_9_3',
    name: 'Groupe d\'Élargissement 3 - Bas Gauche',
    x: 320,
    y: 502,
    type: 'g3',
    label: '3',
    desc: 'Dernier élargissement (75 ms). Nettoie les bords et finalise le vide central avant le contour.',
    delay: 75
  },
  {
    id: 'g3_9_4',
    name: 'Groupe d\'Élargissement 3 - Bas Droit',
    x: 680,
    y: 502,
    type: 'g3',
    label: '3',
    desc: 'Dernier élargissement (75 ms). Nettoie les bords et finalise le vide central avant le contour.',
    delay: 75
  },

  // RADIER (4 trous, violet - Échelon 4 : 100 ms -> dégage la sole)
  {
    id: 'rad9_1',
    name: 'Trou de Radier 1 - Pied Gauche',
    x: 300,
    y: 521,
    type: 'radier',
    label: 'R',
    desc: 'Découpe du radier (100 ms). Niveau plat de la sole souterraine, coin gauche.',
    delay: 100
  },
  {
    id: 'rad9_2',
    name: 'Trou de Radier 2 - Centre Gauche',
    x: 420,
    y: 521,
    type: 'radier',
    label: 'R',
    desc: 'Découpe du radier (100 ms). Assure le passage lisse des chargeuses LHD au centre gauche.',
    delay: 100
  },
  {
    id: 'rad9_3',
    name: 'Trou de Radier 3 - Centre Droit',
    x: 580,
    y: 521,
    type: 'radier',
    label: 'R',
    desc: 'Découpe du radier (100 ms). Assure le passage lisse des chargeuses LHD au centre droit.',
    delay: 100
  },
  {
    id: 'rad9_4',
    name: 'Trou de Radier 4 - Pied Droit',
    x: 700,
    y: 521,
    type: 'radier',
    label: 'R',
    desc: 'Découpe du radier (100 ms). Niveau plat de la sole souterraine, coin droit.',
    delay: 100
  },

  // PAREMENTS (4 trous, vert teal - Échelon 5 : 100 ms -> profile les flancs)
  {
    id: 'pg9_1',
    name: 'Trou de Parement Gauche - Bas',
    x: 280,
    y: 422,
    type: 'parement',
    label: 'PG',
    desc: 'Découpe parement gauche (100 ms). Régule la verticalité inférieure gauche de la paroi.',
    delay: 100
  },
  {
    id: 'pg9_2',
    name: 'Trou de Parement Gauche - Haut',
    x: 280,
    y: 322,
    type: 'parement',
    label: 'PG',
    desc: 'Découpe parement gauche (100 ms). Assure l\'alignement vertical supérieur gauche.',
    delay: 100
  },
  {
    id: 'pd9_1',
    name: 'Trou de Parement Droit - Bas',
    x: 720,
    y: 422,
    type: 'parement',
    label: 'PD',
    desc: 'Découpe parement droit (100 ms). Régule la verticalité inférieure droite de la paroi.',
    delay: 100
  },
  {
    id: 'pd9_2',
    name: 'Trou de Parement Droit - Haut',
    x: 720,
    y: 322,
    type: 'parement',
    label: 'PD',
    desc: 'Découpe parement droit (100 ms). Assure l\'alignement vertical supérieur droit.',
    delay: 100
  },

  // VOÛTE (3 trous, rose - Échelon 6 final : 125 ms -> tir contrôlé lissé)
  {
    id: 'voute9_1',
    name: 'Trou de Voûte - Clé de Voûte (Centre)',
    x: 500,
    y: 152,
    type: 'voute',
    label: 'VC',
    desc: 'Tir contrôlé de voûte (125 ms). Façonne l\'arc central supérieur de la galerie sans ébranler le toit.',
    delay: 125
  },
  {
    id: 'voute9_2',
    name: 'Trou de Voûte - Flanc Gauche',
    x: 380,
    y: 192,
    type: 'voute',
    label: 'VL',
    desc: 'Tir contrôlé de voûte (125 ms). Arrondit le coin latéral gauche sous l\'arc.',
    delay: 125
  },
  {
    id: 'voute9_3',
    name: 'Trou de Voûte - Flanc Droit',
    x: 620,
    y: 192,
    type: 'voute',
    label: 'VL',
    desc: 'Tir contrôlé de voûte (125 ms). Arrondit le coin latéral droit sous l\'arc.',
    delay: 125
  }
];

export const HOLES_DATA_12_INTL: HoleInfo[] = [
  {
    id: 'vi1',
    name: 'Bouchon Intl - Vide Gauche Supérieur',
    x: 470,
    y: 401,
    type: 'vide',
    label: 'V',
    desc: "Trou de décompression gauche. Volume disponible pour l'expansion initiale — Standard Langefors-Kihlström 1963.",
    delay: 0
  },
  {
    id: 'vi2',
    name: 'Bouchon Intl - Vide Gauche Médian',
    x: 470,
    y: 431,
    type: 'vide',
    label: 'V',
    desc: 'Relief hole médian gauche. Forme le prisme creux de décompression selon la méthode suédoise.',
    delay: 0
  },
  {
    id: 'vi3',
    name: 'Bouchon Intl - Vide Gauche Inférieur',
    x: 470,
    y: 461,
    type: 'vide',
    label: 'V',
    desc: "Relief hole inférieur gauche. Assure l'évacuation gravitaire des débris fragmentés.",
    delay: 0
  },
  {
    id: 'vi4',
    name: 'Bouchon Intl - Vide Droit Supérieur',
    x: 530,
    y: 401,
    type: 'vide',
    label: 'V',
    desc: 'Trou de décompression droit. Symétrie garantissant une expansion isotrope du massif.',
    delay: 0
  },
  {
    id: 'vi5',
    name: 'Bouchon Intl - Vide Droit Médian',
    x: 530,
    y: 431,
    type: 'vide',
    label: 'V',
    desc: "Relief hole médian droit. Complète le prisme d'expansion selon la méthode Grönlund.",
    delay: 0
  },
  {
    id: 'vi6',
    name: 'Bouchon Intl - Vide Droit Inférieur',
    x: 530,
    y: 461,
    type: 'vide',
    label: 'V',
    desc: 'Relief hole inférieur droit. Ratio 2:1 vides/chargés — volume détente supérieur.',
    delay: 0
  },
  {
    id: 'ci1',
    name: 'Bouchon Intl - Chargé Central Supérieur',
    x: 500,
    y: 401,
    type: 'charge',
    label: '0',
    desc: 'Trou chargé au TOVEX (0 ms). Concentre l\'énergie vers les 6 vides environnants.',
    delay: 0
  },
  {
    id: 'ci2',
    name: 'Bouchon Intl - Chargé Central Médian',
    x: 500,
    y: 431,
    type: 'charge',
    label: '0',
    desc: 'Charge centrale principale (0 ms). La faible charge relative (3 chargés vs 6 vides) garantit une expansion sans contre-pression.',
    delay: 0
  },
  {
    id: 'ci3',
    name: 'Bouchon Intl - Chargé Central Inférieur',
    x: 500,
    y: 461,
    type: 'charge',
    label: '0',
    desc: 'Amorçage 0 ms instantané. Libère le prisme initial pour les groupes suivants.',
    delay: 0
  },
  ...HOLES_DATA.slice(9).map(hole => ({
    ...hole,
    id: 'intl_' + hole.id,
    y: hole.type !== 'radier' ? hole.y + 1 : hole.y
  }))
];

export const HOLES_DATA_9_INTL: HoleInfo[] = [
  // BOUCHON CYLINDRIQUE INTL (7 trous : 4 chargés + 3 vides)
  {
    id: 'vi9_1',
    name: 'Bouchon Intl - Trou Vide Gauche (Ø 38 mm)',
    x: 480,
    y: 359,
    type: 'vide',
    label: 'V',
    desc: 'Trou vide d\'expansion gauche (Ø 38 mm). Augmente la surface libre initiale pour le cisaillement de la roche.',
    delay: 0
  },
  {
    id: 'vi9_2',
    name: 'Bouchon Intl - Trou Vide Central (Ø 38 mm)',
    x: 500,
    y: 359,
    type: 'vide',
    label: 'V',
    desc: 'Trou vide d\'expansion central (Ø 38 mm). Axe de symétrie de la décompression du bouchon.',
    delay: 0
  },
  {
    id: 'vi9_3',
    name: 'Bouchon Intl - Trou Vide Droit (Ø 38 mm)',
    x: 520,
    y: 359,
    type: 'vide',
    label: 'V',
    desc: 'Trou vide d\'expansion droit (Ø 38 mm). Assure un ratio optimal vides/chargés pour le traçage.',
    delay: 0
  },
  {
    id: 'ci9_1',
    name: 'Bouchon Intl - Chargé Central Haut',
    x: 500,
    y: 319,
    type: 'charge',
    label: '0',
    desc: 'Trou chargé au TOVEX (0 ms). Pousse la roche verticalement vers les 3 trous vides alignés.',
    delay: 0
  },
  {
    id: 'ci9_2',
    name: 'Bouchon Intl - Chargé Central Bas',
    x: 500,
    y: 399,
    type: 'charge',
    label: '0',
    desc: 'Trou chargé au TOVEX (0 ms). Pousse la roche vers le haut vers l\'espace d\'expansion.',
    delay: 0
  },
  {
    id: 'ci9_3',
    name: 'Bouchon Intl - Chargé Central Gauche',
    x: 450,
    y: 359,
    type: 'charge',
    label: '0',
    desc: 'Trou chargé au TOVEX (0 ms). Cisaille la roche horizontalement vers la gauche du prisme vide.',
    delay: 0
  },
  {
    id: 'ci9_4',
    name: 'Bouchon Intl - Chargé Central Droit',
    x: 550,
    y: 359,
    type: 'charge',
    label: '0',
    desc: 'Trou chargé au TOVEX (0 ms). Cisaille la roche horizontalement vers la droite du prisme vide.',
    delay: 0
  },
  ...HOLES_DATA_9.slice(5).map(hole => ({
    ...hole,
    id: 'intl9_' + hole.id
  }))
];

export const getHolesData = (gabarit: GabaritType): HoleInfo[] => {
  return gabarit === '9m2' ? HOLES_DATA_9 :
         gabarit === '9m2_intl' ? HOLES_DATA_9_INTL :
         gabarit === '12m2_intl' ? HOLES_DATA_12_INTL :
         HOLES_DATA;
};

export const QUIZ_DATA: QuizQuestion[] = [
  {
    id: 1,
    question: 'Quelle est la fonction principale des trous vides (vides de décharge) dans un bouchon brûlé ?',
    options: [
      'Contenir de plus grandes quantités d\'ANFO',
      'Offrir un volume d\'expansion libre pour que la roche cisaillée se dilate et s\'éjecte',
      'Éviter la propagation des vibrations vers les parements',
      'Réduire la poussière générée par le dynamitage'
    ],
    correctAnswer: 1,
    explanation: 'Dans un bouchon brûlé souterrain, les trous vides ne contiennent aucun explosif. Ils offrent l\'unique espace libre initial vers lequel la roche des trous chargés voisins se brise et s\'expanse. Sans ces trous vides, la roche resterait comprimée (effet de figeage) et la volée échouerait.'
  },
  {
    id: 2,
    question: 'En travaux souterrains (galerie SMI de diamètre Ø 38 mm), quelle est la longueur réglementaire du bourrage au col du trou ?',
    options: [
      'Lb = 5 × Diamètre du trou (19 cm — insuffisant, risque immédiat de coup soufflé)',
      'Lb = 10 × Diamètre du trou (38 cm — seuil critique insuffisant pour les gaz à 10 000 bars)',
      'Lb = 20 × Diamètre du trou (soit 76 cm — norme de confinement certifiée SMI)',
      'Lb = 50 × Diamètre du trou (190 cm — bloque le trou sans explosif)'
    ],
    correctAnswer: 2,
    explanation: 'La règle de l\'art minier et la norme certifiée SMI fixent le bourrage à Lb = 20 × Ø = 76 cm (soit des boudins de bourre d\'argile inerte compactée au fouloir). Ce confinement hermétique empêche tout coup soufflé (blow-out) et garantit la transmission totale de la pression des gaz de détonation au massif rocheux.'
  },
  {
    id: 3,
    question: 'Quel type d\'énergie mécanique est principalement requis pour abattre la roche de fond et comment l\'ANFO la produit-il ?',
    options: [
      'Une onde thermique qui liquéfie la roche granitique',
      'La libération massive et continue de gaz chauds sous haute pression (effet pneumatique)',
      'Une impulsion électromagnétique intense cassant la silice',
      'Un cisaillement par cavitation ultrasonique'
    ],
    correctAnswer: 1,
    explanation: 'L\'ANFO est un explosif pulvérulent (pneumatique) qui libère un volume géant de gaz chauds à ultra-haute pression (~48 000 bar). C\'est cette dilatation des gaz emprisonnés qui fissure le massif et pousse la roche fracturée vers l\'espace libre, d\'où le besoin absolu d\'un bourrage étanche.'
  },
  {
    id: 4,
    question: 'Pourquoi le tir de la voûte est-il exécuté en dernier échelon de retard (900 ms) ?',
    options: [
      'Pour laisser le temps au boutefeu de se cacher',
      'Parce que leurs détonateurs sont de mauvaise qualité',
      'Pour garantir que tout le cœur, le radier et les parements sont déjà évacués, permettant un tir de lissage doux qui préserve la clé de voûte et le toit contre l\'ébranlement',
      'Pour réduire le bruit global du tir'
    ],
    correctAnswer: 2,
    explanation: 'Le tir de la voûte en tout dernier échelon (800 à 1000 ms) permet un lissage à faible contrainte vers une surface libre totalement ouverte. Cela empêche les sur-fracturations vers le toit et garantit la stabilité autoportante de la galerie souterraine.'
  },
  {
    id: 5,
    question: 'Quel est l\'effet immédiat sur le terrain d\'un défaut d\'alignement ou de parallélisme des trous lors du forage ?',
    options: [
      'La galerie se creuse plus vite car il y a moins de résistance',
      'Les trous divergent, la distance de fardeau augmente en fond et on observe une perte majeure du métrage arraché (culots de trous résiduels)',
      'L\'ANFO explose avec une puissance doublée',
      'Aucun impact visuel ou opérationnel notable'
    ],
    correctAnswer: 1,
    explanation: 'Le non-parallélisme est la cause numéro un de perte de métrage. Si les trous divergent, la distance de moindre résistance (W) augmente en fond de trou au-delà de la capacité de l\'explosif. La roche de fond reste soudée au massif, créant de longs culots inutilisables.'
  },
  {
    id: 6,
    question: 'Pourquoi la consommation spécifique d\'explosifs (q en kg/m³) est-elle plus élevée dans une section de 9 m² (~2,3 kg/m³) que dans une section de 12 m² (~1,85 kg/m³) ?',
    options: [
      'Parce que le type d\'explosif utilisé est différent',
      'En raison de l\'effet de confinement géométrique : le bouchon brûlé énergivore représente une fraction plus grande du volume total dans une petite section',
      'Parce que le foreur utilise des tiges de forage plus courtes',
      'Parce que la roche est plus dure dans les petites galeries'
    ],
    correctAnswer: 1,
    explanation: 'Le bouchon brûlé requiert une concentration massive d\'énergie pour créer la cavité initiale. Dans une section étroite de 9 m², le volume du bouchon représente un pourcentage plus élevé du volume abattu total que dans une section de 12 m², augmentant naturellement le ratio global q = Masse / Volume.'
  },
  {
    id: 7,
    question: 'Que se passe-t-il si de l\'ANFO (Nitrate-Fioul) est chargé dans un trou de radier contenant de l\'eau de foration résiduelle sans soufflage préalable ?',
    options: [
      'L\'eau améliore la propagation de l\'onde de choc',
      'Le nitrate d\'ammonium se dissout instantanément dans l\'eau (> 5% d\'eau), formant une saumure inerte qui annule la détonation (raté de tir)',
      'L\'ANFO détone plus vite avec un dégagement de vapeur',
      'Le trou se transforme automatiquement en émulsion'
    ],
    correctAnswer: 1,
    explanation: 'L\'ANFO n\'a aucune résistance à l\'eau (0%). En présence de plus de 5% d\'eau, les billes de nitrate d\'ammonium se dissolvent, désensibilisant totalement le mélange et provoquant un raté de tir au pied de la galerie. Les trous humides doivent être soufflés à l\'air comprimé ou chargés en cartouches d\'émulsion Tovex étanches.'
  },
  {
    id: 8,
    question: 'En découpage lissé (Smooth Blasting) pour la voûte et les parements, quelle règle de dimensionnement géométrique doit être respectée entre l\'espacement (E) et le fardeau (V) ?',
    options: [
      'E / V = 2.0 (Espacement très large)',
      'E / V ≤ 0.8 (Espacement inférieur au fardeau avec E ≈ 45-50 cm)',
      'E / V = 5.0 (Trous très espacés pour économiser le forage)',
      'Aucune relation entre E et V n\'est requise'
    ],
    correctAnswer: 1,
    explanation: 'Pour guider la fissure préférentielle entre les trous de contour sans fissurer la roche encaissante du toit (toit auto-portant), la règle empirique de découpage lissé impose E / V ≤ 0.8 avec un entraxe rapproché (45 à 50 cm) et des charges réduites ou découplées.'
  }
];
