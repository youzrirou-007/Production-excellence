/* Déplacé tel quel depuis src/pages/Planning.tsx (découpage, étape 2) : aucun changement de logique. */
import type { AdvanceType, BarType, SectionM2 } from '../../lib/operationTypes';

// Excel interface structures matching Production schema for full planning alignment
export interface ExcelMinage {
  chantierId: string;
  chiefMatricule: string;
  chiefName: string;
  minerMatricule: string;
  minerName: string;
  assistantMatricule: string;
  assistantName: string;
  /** Section de la LIGNE (4, 9 ou 12 m²), préremplie par le chantier ; null = non saisie. */
  gallerySize: SectionM2 | null;
  /** Type d'avancement de la ligne (obligatoire pour enregistrer la fiche). */
  advanceType?: AdvanceType | '';
  plannedHoles: number;
  realHoles: number;
  emptyHoles?: number; // Trous forés mais non chargés
  realRounds: number;
  /** Volées prévues (anciennes fiches ; sinon 1 volée par poste). */
  plannedRounds?: number;
  barType?: BarType;
  meterage: number; // calculated target avancement
  anfo: number;
  tovex: number;
  amorces: number;

  // Custom UI groupings/overrides
  sectorGroup?: string;
  explosivesManualOverride?: boolean;
  isBoulonnage?: boolean;
  boulonnageType?: 'Boulonnage SPLIT 1.7m' | 'Soutènement SPLIT 1.7m & Grillage';
  plannedBolts?: number;
}

export interface ExcelDeblayage {
  chantierId: string;
  driverMatricule: string;
  driverName: string;
  engineId: string;
  engineCode: string;
  godets: number;
  volumeEstimated: number; // godets * capacité réelle du godet (1.7 m³ ST2D, 2.0 m³ ST2G)
  hoursWorked: number;

  // Custom UI grouping
  sectorGroup?: string;
}

export interface ExcelBoulonnage {
  chantierId: string;
  minerMatricule: string;
  minerName: string;
  assistantMatricule: string;
  assistantName: string;
  /** Type de travail annexe : les 6 types officiels ou un type ajouté dans l'Administration. */
  type: string;
  plannedBolts: number;
  realBolts: number;
  hasGrillage: boolean;
  grillageQuantity: number;
  sectorGroup?: string;
  /** Sondage T28 : sondage du chantier et mètres prévus (facultatifs). */
  sondageId?: string | null;
  sondageName?: string | null;
  plannedMeters?: number | null;
  /** Trou d'ancrage : trous, barre (1,2 m par défaut), longueur (m). */
  anchorHoles?: number | null;
  anchorBar?: BarType | null;
  anchorLengthM?: number | null;
  /** Mise à disposition : objet et heures ; type ajouté : heures et remarque. */
  madObject?: string;
  hours?: number | null;
  annexRemark?: string;
  /** Relevage et rectification : pétards. */
  petards?: number | null;
}

export interface ExcelExtraction {
  chantierName: string; // "Extraction Bure N340 Imiter Est"
  treuilliste: string;
  equipier1: string;
  equipier2: string;
  equipier3: string;
  equipier4: string;
  wagonsTarget: number;
  wagonsActual: number; // Not useful in planning but kept for structural synchronization
  sterileBureImiterEst: number;
  startTime: string; // Heure début
  endTime: string; // Heure finit
  treuilliste1?: string;
  treuilliste2?: string;
  treuilliste3?: string;
  ouvriersCount?: number;
  interposte?: boolean;
  interposteChef?: string;
}

export interface ExcelMaintenance {
  roleLabel: string; // MÉCANICIEN 1, etc.
  agentMatricule: string;
  agentName: string;
  engineId: string;
  engineCode: string;
  hoursSpent: number;
  workDescription: string;
  custom?: boolean; // ligne ajoutée manuellement : le rôle (Méca/Chaudr./Électr.) est alors choisissable
}
