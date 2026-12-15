/* Déplacé tel quel depuis src/pages/Planning.tsx et src/pages/Production.tsx, versions identiques (découpage, étape 1) : aucun changement de logique. */

// Capacités godets par type d'engin LHD (en m³ foisonné)
export const LHD_BUCKET_CAPACITY: Record<string, number> = {
  'ST2D': 1.7,    // ancienne (3,0 t) — m³ foisonné stérile = 3,0 / 1,8
  'ST2D 1': 1.7,
  'ST2D 3': 1.7,
  'ST2D 4': 1.7,
  'ST2D 5': 1.7,
  'ST2D 6': 1.7,
  'ST2G': 2.0,    // nouvelle (3,6 t) — m³ foisonné stérile = 3,6 / 1,8
};

// Capacité par défaut si l'engin n'est pas reconnu
export const DEFAULT_BUCKET_CAPACITY = 1.7; // ST2D (5 engins sur 6) — même valeur par défaut que Production

// Fonction utilitaire pour obtenir la capacité d'un engin
export const getBucketCapacity = (engineCode: string, customCapacities?: Record<string, number>): number => {
  if (!engineCode) return DEFAULT_BUCKET_CAPACITY;
  const upperCode = engineCode.toUpperCase().trim();

  // 1. Chercher dans les customCapacities en priorité (depuis Firebase settings/platform)
  if (customCapacities) {
    if (customCapacities[upperCode] !== undefined) return Number(customCapacities[upperCode]);
    // Recherche par préfixe (ex: "ST2D-001" -> ST2D)
    const prefix = Object.keys(customCapacities).find(key => upperCode.startsWith(key.toUpperCase().trim()));
    if (prefix && customCapacities[prefix] !== undefined) return Number(customCapacities[prefix]);
  }

  // 2. Chercher par correspondance exacte locale
  if (LHD_BUCKET_CAPACITY[upperCode] !== undefined) return LHD_BUCKET_CAPACITY[upperCode];
  // 3. Chercher par préfixe local libre
  const staticPrefix = Object.keys(LHD_BUCKET_CAPACITY).find(key => upperCode.startsWith(key.toUpperCase()));
  return staticPrefix ? LHD_BUCKET_CAPACITY[staticPrefix] : DEFAULT_BUCKET_CAPACITY;
};
