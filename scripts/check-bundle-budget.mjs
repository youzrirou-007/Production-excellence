/**
 * Budget de taille des fichiers JavaScript du build (dist/assets). Échoue si un fichier dépasse son plafond.
 * Lancer après `vite build` :  node scripts/check-bundle-budget.mjs
 * Pour relever un plafond volontairement, modifier LIMITS_KB ci-dessous (et le justifier dans le commit).
 */
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'dist/assets';
const DEFAULT_KB = 450; // plafond par défaut pour une page
// Plafonds spécifiques (préfixe du nom de fichier) : bibliothèques lourdes chargées à la demande, et pages déjà identifiées.
const LIMITS_KB = {
  'vendor-excel': 1000,
  'vendor-pdf': 650,
  'vendor-firebase': 600,
  'vendor-three': 600,
  'vendor-recharts': 480,
  'EspaceDT': 250,
  'html2pdf': 950,   // chargé uniquement à l'export du rapport mensuel
  'Formations': 900,
  'Formation': 800,
  'TechniqueMiniere': 420,
};

const files = readdirSync(DIR).filter((f) => f.endsWith('.js'));
let bad = 0;
for (const f of files) {
  const kb = statSync(join(DIR, f)).size / 1024;
  const key = Object.keys(LIMITS_KB).find((k) => f.startsWith(k));
  const limit = key ? LIMITS_KB[key] : DEFAULT_KB;
  if (kb > limit) {
    bad++;
    console.error(`TROP GROS  ${kb.toFixed(0).padStart(5)} Ko > ${limit} Ko  ${f}`);
  }
}
if (bad) { console.error(`${bad} fichier(s) dépassent le budget.`); process.exit(1); }
console.log(`Budget respecté (${files.length} fichiers JS).`);
