export interface HoleInfo {
  id: string;
  name: string;
  x: number;
  y: number;
  type: 'vide' | 'charge' | 'g1' | 'g2' | 'g3' | 'g4' | 'radier' | 'parement' | 'voute';
  label: string;
  desc: string;
  delay: number;
}

export type TabType = 'schema' | 'vue3d' | 'drilling' | 'explosifs' | 'bourrage' | 'calculs' | 'ingenierie';

export type GabaritType = '12m2' | '12m2_intl' | '9m2' | '9m2_intl';

export type ExtendedModuleType = GabaritType | 'explosifs' | 'securite' | 'diagnostic';

export interface QuizQuestion {
  id: number;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
}

export interface SlideKeyMetric {
  label: string;
  value: string;
  unit?: string;
  subtext?: string;
}

export interface SlideQuizQuestion {
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
}

export interface Slide {
  kicker: string;
  title: string;
  body: string[];
  safety?: string;
  ruleOfArt?: string;
  expertTag?: string;
  metrics?: SlideKeyMetric[];
  highlightStep?: 'tous' | 'bouchon' | 'g1' | 'g2' | 'g3' | 'g4' | 'radier_parements' | 'voute';
  showSchema?: boolean;
  schemaType?: GabaritType;
  customGraphic?: 'drilling_clean' | 'bourrage_cut' | 'bourrage_zonage' | 'bourrage_nonel' | 'bouchon_fenetre' | 'gestes_boutefeu' | 'familles_trous' | 'deviation_forage' | 'tableau_doses';
  quiz?: SlideQuizQuestion;
  workshopType?: 'loading' | 'drilling' | 'diagnostic';
  type?: 'intro' | 'sommaire' | 'standard' | 'formula' | 'quiz' | 'synthesis' | 'workshop';
}

export interface FormationModuleCard {
  id: ExtendedModuleType;
  category: 'schema' | 'explosifs' | 'securite' | 'diagnostic';
  categoryLabel: string;
  badgeBg: string;
  badgeText: string;
  title: string;
  subtitle: string;
  duration: string;
  level: 'Débutant' | 'Intermédiaire' | 'Expert';
  slidesCount: number;
  hasQuiz: boolean;
  objectives: string[];
  holes?: string;
  schemaType?: '12m2' | '12m2_intl' | '9m2' | '9m2_intl';
}
