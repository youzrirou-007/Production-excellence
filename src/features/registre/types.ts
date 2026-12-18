/* Déplacé tel quel depuis src/pages/Production.tsx (découpage, étape 2) : aucun changement de logique. */
import type { AdvanceType, BarType } from '../../lib/operationTypes';

// Dynamic interfaces for Excel Sheets
export interface ExcelMinage {
  sector: string; // Imiter 1, Imiter 2, Imiter Est
  chantierId: string; // selected from master chantiers list
  chiefMatricule: string;
  chiefName: string;
  minerMatricule: string;
  minerName: string;
  assistantMatricule: string;
  assistantName: string;
  /** Section de la ligne (4, 9 ou 12 m²) ; null = non saisie (jamais devinée). */
  gallerySize: number | null;
  /** Type d'avancement de la ligne (Avancement, Cheminée, Creusement divers). */
  advanceType?: AdvanceType | '';
  plannedHoles: number;
  realHoles: number; // trous forés
  chargedHoles?: number; // Trous chargés d'explosifs
  emptyHoles?: number; // Trous forés mais non chargés
  plannedRounds: number;
  realRounds: number; // Nombre de volées
  barType?: BarType;
  meterage: number; // volées × avancée de la barre (Administration)
  realMeterage: number; // métrage arraché (new field)
  anfo: number; // ANFO kg
  tovex: number; // tovex kg
  amorces: number;
  volee_ratee?: boolean;
}

export interface ExcelDeblayage {
  chantierId: string; // Selected sector (Imiter 1, 2, Est)
  driverMatricule: string;
  driverName: string;
  engineId: string; // Selected engine LHD
  engineCode: string;
  godets: number;
  volumeEstimated: number; // godets * getBucketCapacity(engineCode, customCapacities)
  gasoil: number; // quantité gasoil prise
  lubrifiant1: string; // selected oil type 1
  lubrifiant1Qty: number; // Qty taken
  lubrifiant2: string; // selected oil type 2
  lubrifiant2Qty: number; // Qty taken
  startTime: string; // heure de début
  endTime: string; // heure de finition
  sector?: string; // sector group name
}

export interface ExcelExtraction {
  treuilliste: string;
  equipier1: string;
  equipier2: string;
  equipier3: string;
  equipier4: string;
  wagonsActual: number; // wagons chargés
  wagonsTarget: number; // 45
  sterileBureImiterEst: number; // stérile wagons
  startTime: string; // Heure début
  endTime: string; // Heure finit
  chantierName?: string; // Optional site title
  interposte?: boolean; // Inter-poste : l'équipe reste 2 h de plus (décision de Yahya)
  interposteChef?: string; // Matricule du chef resté pour l'inter-poste (facultatif)
}

export interface ExcelMaintenance {
  roleLabel: string; // Dropdown role prévu (eg, MECANICIEN, CHAUDRONNIER, etc.)
  agentMatricule: string;
  agentName: string;
  engineId: string;
  engineCode: string;
  hoursSpent: number;
  workDescription: string;
}

export interface ExcelBoulonnage {
  sectorGroup?: string;
  chantierId: string;
  minerMatricule: string;
  minerName: string;
  assistantMatricule: string;
  assistantName: string;
  /** Type de travail annexe : 6 types officiels ou type ajouté dans l'Administration. */
  type: string;
  plannedBolts: number;
  realBolts: number;
  /** Trous des boulons (comptés à part, jamais dans les trous de minage). */
  realHoles?: number;
  hasGrillage: boolean;
  grillageQuantity: number;
  /** FAIT / NON FAIT (boulonnage : écrit au scellement ; autres types : choisi). */
  done?: boolean;
  sondageId?: string | null;
  sondageName?: string | null;
  plannedMeters?: number | null;
  realMeters?: number | null;
  sondageEnd?: 'fini' | null;
  volee_ratee?: boolean;
  anchorHoles?: number | null;
  anchorBar?: BarType | null;
  anchorLengthM?: number | null;
  madObject?: string;
  hours?: number | null;
  annexRemark?: string;
  petards?: number | null;
  amorces?: number;
  tovex?: number;
  anfo?: number;
}

export interface ExcelRow<T> {
  rowId: string;
  plan: T;
  reel: T;
}

/* Types déplacés tels quels depuis le corps du composant Production (découpage) : types seuls, aucun effet à l'exécution. */
export type SectorPerson = { matricule: string; name: string };
export type PostEncadrementPlan = { sectorChiefs: Record<string, string>; sectorBoutefeus: Record<string, string> };
