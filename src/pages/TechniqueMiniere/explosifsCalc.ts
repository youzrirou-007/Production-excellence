import { GabaritType } from './types';

export interface ExplosifsData {
  totalHoles: number;
  emptyHoles: number;
  loadedHoles: number;
  anfoKgPerHole: number;
  anfoKgTotal: number;
  tovexCartouches: number;
  tovexKgTotal: number;
  totalExplosifKg: number;
  volumeRocheM3: number;
  consommationSpecifiqueKgM3: number;
  amorces: number;
}

const TOVEX_CARTOUCHE_KG = 0.1;
// Règle de terrain SMI : bourrage = 20 × Ø taillant = 20 × 0.038 = 0.76 m (76 cm)
const TAMPING_M = 0.76;
const TOVEX_LENGTH_M = 0.15; // Cartouche d'amorce en fond de trou
// Densité de l'ANFO : 0.80 g/cm³ = 800 kg/m³
const ANFO_DENSITY_KGM3 = 800;
const HOLE_RADIUS_M = 0.019; // Ø 38 mm -> r = 19 mm = 0.019 m

export const getExplosifsData = (
  gabarit: GabaritType,
  barreType: '1.8' | '2.4'
): ExplosifsData => {
  const is9m2 = gabarit.startsWith('9m2');
  const sectionM2 = is9m2 ? 9.0 : 12.0;
  const totalHoles = is9m2 
    ? (gabarit === '9m2_intl' ? 30 : 28) 
    : 38;
  const emptyHoles =
    gabarit === '12m2' ? 3 :
    gabarit === '12m2_intl' ? 6 :
    gabarit === '9m2_intl' ? 3 :
    1; // 9m² SMI : 1 seul trou vide réalésé (Ø76mm) au bouchon, confirmé dans data.ts (HOLES_DATA_9)

  const loadedHoles = totalHoles - emptyHoles;

  const drilledDepthM = barreType === '1.8' ? 1.7 : 2.3;
  const anfoColumnM = Math.max(0, drilledDepthM - TAMPING_M - TOVEX_LENGTH_M);
  const anfoPerMeterKg = Math.PI * Math.pow(HOLE_RADIUS_M, 2) * ANFO_DENSITY_KGM3;
  const anfoKgPerHole = parseFloat((anfoColumnM * anfoPerMeterKg).toFixed(3));
  const anfoKgTotal = parseFloat((anfoKgPerHole * loadedHoles).toFixed(1));

  // Bouchon loaded holes receive 2 TOVEX cartouches (200g total), other loaded holes receive 1 (100g total)
  const bouchonLoadedHoles = gabarit === '12m2' ? 6 : gabarit === '12m2_intl' ? 3 : 4;
  const otherLoadedHoles = Math.max(0, loadedHoles - bouchonLoadedHoles);
  const tovexCartouches = (bouchonLoadedHoles * 2) + (otherLoadedHoles * 1);
  const tovexKgTotal = parseFloat((tovexCartouches * TOVEX_CARTOUCHE_KG).toFixed(2));

  // Total explosive mass
  const totalExplosifKg = parseFloat((anfoKgTotal + tovexKgTotal).toFixed(1));

  // In-situ Rock volume pulled (m3) = Section * Advance (approx 95-100% of drilled depth in hard rock)
  const advanceM = drilledDepthM;
  const volumeRocheM3 = parseFloat((sectionM2 * advanceM).toFixed(2));

  // Powder factor q (kg / m3) = Total Explosives / Rock Volume
  // In 9m² narrower gallery, q is naturally higher (~2.2-2.4 kg/m³) than 12m² (~1.8-1.9 kg/m³)
  const consommationSpecifiqueKgM3 = volumeRocheM3 > 0 
    ? parseFloat((totalExplosifKg / volumeRocheM3).toFixed(2)) 
    : 0;

  // 1 amorce (détonateur) per loaded hole
  const amorces = loadedHoles;

  return {
    totalHoles,
    emptyHoles,
    loadedHoles,
    anfoKgPerHole,
    anfoKgTotal,
    tovexCartouches,
    tovexKgTotal,
    totalExplosifKg,
    volumeRocheM3,
    consommationSpecifiqueKgM3,
    amorces,
  };
};
