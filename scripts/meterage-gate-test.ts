/**
 * Porte unique du métrage (creusements divers) :  npx tsx scripts/meterage-gate-test.ts
 *
 * Règle (Yahya) : le métrage ne compte que l'Avancement et les Cheminées (les bretelles sont des cheminées) ;
 * le Sondage T28 (boulonnage) reste compté à part. Un creusement divers (DF, niches…) est payé AU DEVIS :
 * jamais de mètres (ni réalisés, ni planifiés, ni « perdus » sur une volée ratée), et ni ses volées ni ses
 * explosifs n'entrent dans les ratios « par mètre » (m/volée, kg/m). Ses volées et explosifs restent dans la
 * consommation totale.
 *
 * Partie 1 : la porte elle-même. Partie 2 : lecture du code — aucun fichier d'analyse ne lit les mètres sans passer par elle.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isCreusementDivers, countedRealMeters, countsInMeterRatios, countedStoredMeterage, rawRealMeters, liveRegisterMeters
} from '../src/lib/meterageGate';
import { plannedMeterageOf } from '../src/lib/plannedMeterage';
import { rowReal } from '../src/lib/chantierProgress';

// ── Partie 1 : la porte ──────────────────────────────────────────────
const df = { reel: { advanceType: 'Creusement divers', realMeterage: 2, realRounds: 1, anfo: 25, barType: '1.8m' }, plan: { advanceType: 'Creusement divers', meterage: 1.7, plannedRounds: 1, barType: '1.8m' } };
const av = { reel: { advanceType: 'Avancement', realMeterage: 1.6, realRounds: 1, anfo: 30, barType: '1.8m' }, plan: { advanceType: 'Avancement', meterage: 1.7, plannedRounds: 1, barType: '1.8m' } };
const ch = { reel: { advanceType: 'Cheminée', realMeterage: 1.1, realRounds: 1, anfo: 15, barType: '1.2m' } };
const vr = { reel: { advanceType: 'Avancement', realMeterage: 1.6, realRounds: 1, volee_ratee: true, barType: '1.8m' } };
const old = { reel: { realMeterage: 1.5, realRounds: 1, anfo: 30, barType: '1.8m' } };            // ancienne ligne sans type
const typeOnPlanOnly = { reel: { realMeterage: 3, realRounds: 2 }, plan: { advanceType: 'Creusement divers' } };

assert.equal(isCreusementDivers(df), true);
assert.equal(isCreusementDivers(av), false);
assert.equal(isCreusementDivers(ch), false);
assert.equal(isCreusementDivers(old), false, 'ancienne ligne sans type = Avancement (règle existante)');
assert.equal(isCreusementDivers(typeOnPlanOnly), true, 'type lu sur le réel, puis sur le plan');
assert.equal(isCreusementDivers({ advanceType: 'Creusement divers', meterage: 3 }), true, 'ligne de planning (à plat)');

// Réalisé : un DF ne compte jamais ; une volée ratée non plus ; le reste est inchangé
assert.equal(countedRealMeters(df), 0);
assert.equal(countedRealMeters(av), 1.6);
assert.equal(countedRealMeters(ch), 1.1);
assert.equal(countedRealMeters(vr), 0);
assert.equal(countedRealMeters(old), 1.5);
assert.equal(countedRealMeters({ advanceType: 'Avancement', meterage: 1.4 }), 1.4, 'ligne à plat : repli sur meterage (même règle que rowReal)');
assert.equal(countedRealMeters({ advanceType: 'Creusement divers', meterage: 1.4 }), 0);
assert.equal(rawRealMeters(df), 2, 'la valeur brute reste lisible pour l\'affichage de la case et l\'outil de report');

// Registre en cours de saisie : case vide → métrage théorique de la ligne (comme l'écran) ; DF → 0
assert.equal(liveRegisterMeters({ reel: { advanceType: 'Avancement', realMeterage: null, meterage: 1.7 } }), 1.7);
assert.equal(liveRegisterMeters({ reel: { advanceType: 'Avancement', realMeterage: 1.5, meterage: 1.7 } }), 1.5);
assert.equal(liveRegisterMeters({ reel: { advanceType: 'Creusement divers', realMeterage: 2, meterage: 1.7 } }), 0);

// rowReal (lecture unique des registres) passe par la porte
assert.equal(rowReal(df).meters, 0);
assert.equal(rowReal(df).isDF, true);
assert.equal(rowReal(df).rounds, 1, 'les volées d\'un DF restent des volées (travail réel)');
assert.equal(rowReal(df).anfo, 25, 'les explosifs d\'un DF restent dans la consommation');
assert.equal(rowReal(av).meters, 1.6);
assert.equal(rowReal(av).isDF, false);

// Planifié : un DF ne compte jamais
assert.equal(plannedMeterageOf(df.plan), 0);
assert.equal(plannedMeterageOf({ advanceType: 'Creusement divers', plannedRounds: 2, barType: '1.8m' }), 0);
assert.equal(plannedMeterageOf(av.plan), 1.7);
assert.equal(plannedMeterageOf({ plannedRounds: 2, barType: '1.2m' }), 2.2, 'ligne sans type inchangée');
assert.equal(countedStoredMeterage({ advanceType: 'Creusement divers', meterage: 3.4 }), 0);
assert.equal(countedStoredMeterage({ advanceType: 'Avancement', meterage: 3.4 }), 3.4);
assert.equal(countedStoredMeterage({ advanceType: 'Avancement' }), 0);

// Ratios « par mètre » (m/volée, ANFO/m, Tovex/m, amorces/m) : sans les DF
assert.equal(countsInMeterRatios(df), false);
assert.equal(countsInMeterRatios(av), true);
assert.equal(countsInMeterRatios(ch), true);

// ── Partie 2 : personne ne contourne la porte ─────────────────────────
// Fichiers autorisés à lire `realMeterage` / `.meterage` directement : la porte, la SAISIE (planification, registre),
// l'IMPORT SMI (qui écrit et contrôle les valeurs brutes), la trace des changements, les types, et les composants qui
// affichent un total DÉJÀ calculé par la porte (champ `meterage` d'un objet de synthèse, pas d'une ligne).
const ALLOWED = new Set<string>([
  'src/lib/meterageGate.ts',
  'src/lib/plannedMeterage.ts',
  'src/lib/chantierProgress.ts',
  'src/lib/operationTypes.ts',
  'src/lib/changeTrace.ts',
  'src/lib/smiImport/buildDocs.ts',
  'src/lib/smiImport/platformCheck.ts',
  'src/lib/smiImport/dfMeterTransfer.ts',
  'src/features/registre/types.ts',
  'src/features/registre/lib/rows.ts',
  'src/features/registre/lib/fromPlan.ts',
  'src/features/registre/editing/cells.ts',
  'src/features/registre/sheets/minage.tsx',
  'src/features/registre/actions/seal.tsx',
  'src/features/planification/editing/cells.ts',
  'src/features/planification/lib/differences.ts',
  // objets de synthèse (le champ `meterage` y est un total déjà filtré, pas une ligne de minage)
  'src/components/dt/BureFocus.tsx',
  'src/components/dt/SectorDials.tsx',
  'src/pages/Chantiers/SectorDonut.tsx',
  'src/pages/FailedBlasts.tsx',
  'src/pages/TechniqueMiniere/ChantierVoleeModal.tsx',
  'src/lib/failedBlasts.ts',
  // enregistrements DÉJÀ construits par rowReal (VoleeRecord, points de courbe) : `realMeterage` y vaut `rowReal(...).meters`
  'src/pages/Chantiers.tsx',
  'src/pages/Chantiers/ProgressCurve.tsx',
  'src/lib/chantierInsights.ts',
]);
// Lignes tolérées hors liste : totaux de synthèse nommés explicitement (`t.meterage`, `miner.meterage`, `data.meterage`…).
const SUMMARY_FIELD = /\b(t|miner|data|bureFocusData|cons)\.meterage\b/;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const files: string[] = [];
const walk = (dir: string) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(name)) files.push(p);
  }
};
walk(join(root, 'src'));

const offenders: string[] = [];
for (const file of files) {
  const rel = relative(root, file).split('\\').join('/');
  if (ALLOWED.has(rel) || rel.startsWith('src/types')) continue;
  readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    if (/\/\/.*métrage déjà filtré/.test(line)) return;                                   // total de synthèse, justifié sur la ligne
    const code = line.replace(/\/\/.*$/, '');
    // Lecture d'un champ de ligne : `x.realMeterage`, `x?.meterage`, `x['realMeterage']` (pas un nom de variable ni une clé écrite)
    const READ = /\??\.(realMeterage|meterage)\b|\[\s*['"](realMeterage|meterage)['"]\s*\]/;
    if (!READ.test(code)) return;
    const stripped = code.replace(new RegExp(SUMMARY_FIELD.source, 'g'), '');
    if (!READ.test(stripped)) return;
    offenders.push(`${rel}:${i + 1}: ${line.trim().slice(0, 140)}`);
  });
}
// Le garde-fou lui-même : il voit une lecture de champ, jamais un nom de variable
{
  const READ = /\??\.(realMeterage|meterage)\b|\[\s*['"](realMeterage|meterage)['"]\s*\]/;
  assert.ok(READ.test('total += Number(reel.realMeterage || 0);') && READ.test("x?.meterage") && READ.test("row['realMeterage']"));
  assert.ok(!READ.test('let realMeterage18 = 0;') && !READ.test('metrics.realMeterage24') && !READ.test('realMeterage: r.meters,'));
}
// Ratios « par mètre » : un numérateur d'explosifs divisé par des mètres doit être l'explosif FILTRÉ par la porte
// (nom en `ratio…`, `rAnfo…`, `rTov…`, `rAmorces…`, ou ANFO comparé au théorique `known…`/`theo…`). Sinon la ligne
// doit dire pourquoi (« métrage déjà filtré »). Évite qu'un ANFO de creusement divers gonfle un kg/m.
const RATIO = /([\w.?!]*(?:anfo|tovex|amorces|ammorces|explosive)s?\w*)\s*\)?\s*\/\s*\(?\s*([\w.?!]*(?:met|meter|meters|meterage|reel)\w*)/gi;
// Mêmes ratios écrits autrement : par une fonction `perM(x.anfo, x.meters)` ou par un nom court `kg / met`
const RATIO_CALL = /\w+\(\s*([\w.?!]*(?:anfo|tovex|amorces|ammorces|explosive)s?\w*)\s*,\s*([\w.?!]*(?:met|meter|meters|meterage|reel)\w*)/gi;
const RATIO_ALIAS = /\b(\w*kgs?)\s*\)?\s*\/\s*\(?\s*([\w.?!]*(?:met|meter|meters|meterage|reel)\w*)/gi;
const ratioOffenders: string[] = [];
for (const file of files) {
  const rel = relative(root, file).split('\\').join('/');
  readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    if (/\/\/.*métrage déjà filtré/.test(line)) return;
    for (const P of [RATIO, RATIO_CALL, RATIO_ALIAS]) for (const m of line.matchAll(P)) {
      const num = m[1].split('.').pop() || '';
      if (/ratio|^r(anfo|tov|amorces)|known|theo/i.test(num)) continue;
      ratioOffenders.push(`${rel}:${i + 1}: ${m[0]}`);
    }
  });
}
{
  const probe = (txt: string) => [RATIO, RATIO_CALL, RATIO_ALIAS].flatMap(P => Array.from(txt.matchAll(P))).filter(m => !/ratio|^r(anfo|tov|amorces)|known|theo/i.test(m[1].split('.').pop() || '')).length;
  assert.equal(probe('const x = s.anfo / s.meters;'), 1, 'le gardien voit un ANFO total ÷ mètres');
  assert.equal(probe('const x = s.ratioAnfo / s.meters;'), 0, 'le gardien accepte l\'ANFO filtré');
  assert.equal(probe('<td>${perM(t.anfo, t.meters, 1)}</td>'), 1, 'le gardien voit perM(ANFO total, mètres)');
  assert.equal(probe('explosives: met > 0 ? kg / met : null'), 1, 'le gardien voit kg / met');
  assert.equal(probe('explosives: met > 0 ? ratioKg / met : null'), 0, 'le gardien accepte un kg filtré');
}
assert.deepEqual(ratioOffenders, [], 'Ratio « par mètre » avec un explosif non filtré par la porte :\n' + ratioOffenders.join('\n'));

assert.deepEqual(offenders, [], 'Lecture de mètres qui contourne la porte (src/lib/meterageGate.ts) :\n' + offenders.join('\n'));

console.log(`meterage-gate OK (${files.length} fichiers lus, 0 contournement)`);
