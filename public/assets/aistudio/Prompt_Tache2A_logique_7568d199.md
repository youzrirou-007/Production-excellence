# Tâche 2A — Logique : explosifs théoriques, réglages vivants, listes réglables, seuils par barre

La tâche 1 est validée : test, lint et build ont été relus et sont tous à 0 erreur. Tu réalises maintenant **la tâche 2A seulement : de la logique pure, sans aucun écran**. L'écran Administration et le branchement des réglages viendront ensuite, dans la tâche 2B. Claude relira chaque ligne que tu écris.

## 1. À lire avant d'écrire quoi que ce soit

1. `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md`, section **« Révision 6 »** (fin du fichier) : elle remplace la tâche 2 d'origine.
2. `src/lib/operationTypes.ts` (ton fichier de la tâche 1).
3. `src/lib/yieldClassification.ts` : modèle de `setYieldThresholds` (un réglage « vivant » qui modifie un objet en mémoire).
4. `src/pages/TechniqueMiniere/explosifsCalc.ts` : la fonction `getExplosifsData` donne les valeurs par défaut de l'Avancement.

Si tu trouves une contradiction entre ces fichiers et ce prompt, **arrête-toi** et décris-la, sans rien écrire.

## 2. Fichiers concernés (et aucun autre)

- `src/lib/operationTypes.ts` : **ajouts seulement**. Ne change rien à l'existant, sauf la première ligne de `allowedBars` et celle de `advanceOf` (voir 3.3).
- `src/lib/yieldClassification.ts` : **ajouts seulement**, à la fin du fichier. `YIELD_THRESHOLDS`, `classifyYield`, `normalizeBarType`, `barLabel` et `setYieldThresholds` ne changent pas d'un caractère.
- `scripts/operation-types-test.ts` : remplacé par le contenu de la section 4.

## 3. Ce qu'il faut ajouter

### 3.1 Explosifs théoriques (dans `operationTypes.ts`)

```ts
export type TheoreticalExplosives = { trous: number; amorces: number; tovexKg: number; anfoKg: number };
export type TheoreticalExplosivesMap = Record<string, TheoreticalExplosives>;
export function explosivesKey(type: AdvanceType, section: SectionM2, bar: BarType): string; // 'Avancement Cheminée|4|1.2m'
export function defaultTheoreticalExplosives(type: AdvanceType, section: SectionM2, bar: BarType): TheoreticalExplosives | null;
export function theoreticalExplosives(type: AdvanceType, section: SectionM2 | null, bar: BarType | null, settings?: TheoreticalExplosivesMap | null): TheoreticalExplosives | null;
```

**`defaultTheoreticalExplosives`** :
- **Avancement**, section 9 ou 12, barre `'1.8m'` ou `'2.4m'` : appelle `getExplosifsData('9m2' | '12m2', '1.8' | '2.4')` (import depuis `../pages/TechniqueMiniere/explosifsCalc`) et renvoie :
  - `trous` = `totalHoles` ;
  - `amorces` = `amorces` ;
  - `tovexKg` = `tovexKgTotal` ;
  - `anfoKg` = `anfoKgTotal`.
- **Avancement Cheminée**, section 4, barre `'0.8m'`, `'1.2m'` ou `'1.6m'` : `{ trous: 16, amorces: 16, tovexKg: 1.5, anfoKg: 15 }`.
- **Creusement divers**, section 9 ou 12 : `{ trous: 20, amorces: 19, tovexKg: 2.3, anfoKg: 13.6 }` en `'1.8m'` ; même chose avec `anfoKg: 24` en `'2.4m'`.
- **Toute autre combinaison** : `null` (on n'invente jamais de valeur).

**`theoreticalExplosives`** :
- Section ou barre `null` → `null`.
- Le 4ᵉ paramètre choisit la source des réglages :
  - `undefined` → le réglage vivant (3.2) ;
  - `null` → aucun réglage, défauts seuls ;
  - un objet → cet objet.
- Si cette source contient une valeur **valide** pour `explosivesKey(type, section, bar)`, on renvoie une copie de cette valeur. Une valeur est valide si ses 4 champs sont des nombres finis ≥ 0.
- Sinon, on renvoie `defaultTheoreticalExplosives(...)`.

### 3.2 Réglages vivants (dans `operationTypes.ts`)

```ts
export function setTheoreticalExplosives(map: TheoreticalExplosivesMap | null | undefined): void;
export function setAdvances(map: AdvanceSettingsMap | null | undefined): void;
export function setBarsByType(map: BarsByType | null | undefined): void;
```

Chaque appel **remplace** tout le réglage vivant correspondant. `null` ou `undefined` le vide.

### 3.3 Brancher le réglage vivant (2 seules modifications de l'existant)

- **`advanceOf(bar, settings?)`** : si `settings` vaut `undefined`, on lit le réglage vivant de `setAdvances`. Si c'est `null` ou un objet, rien ne change par rapport à aujourd'hui.
- **`allowedBars(type, barsByType?)`** : si `barsByType` vaut `undefined`, on lit le réglage vivant de `setBarsByType`. Si c'est `null` ou un objet, rien ne change. Le filtre (valeurs hors `ALL_BARS`, doublons, 1,8 et 2,4 m interdits pour la cheminée) s'applique aussi au réglage vivant.

### 3.4 Avancées (dans `operationTypes.ts`)

```ts
export function toAdvanceSettingsMap(settingsPlatform: unknown, platformConfig: unknown): AdvanceSettingsMap;
```

- On lit d'abord `settingsPlatform.advances` : pour chaque barre de `ALL_BARS`, on garde la valeur si c'est un nombre fini > 0.
- Ensuite, seulement si `'1.8m'` (ou `'2.4m'`) est encore absent, on prend `platformConfig.advance_18m` (ou `advance_24m`) s'il s'agit d'un nombre fini > 0.
- Toute autre valeur est ignorée. Si les deux paramètres sont `null`, on renvoie `{}`.

### 3.5 Listes réglables (dans `operationTypes.ts`)

```ts
export const DEFAULT_FAILURE_CAUSES: readonly string[];
export function failureCausesOf(settings: unknown): string[];
export function annexTypesOf(settings: unknown): string[];
```

**`DEFAULT_FAILURE_CAUSES`** contient exactement ces 18 libellés, dans cet ordre (copie les caractères à l'identique, tirets longs compris) :

Faible air comprimé · Absence d'air comprimé · Panne d'engin · Panne perforateur · Absence (personnel) · Outillage de foration · Eau de foration · Coupure électrique · Intempéries (crue d'oued / pluie) · Préparation de chantier · Purge · Retard de descente — panne skip · Retard de descente · Retard de descente — grève SMI · Retard du tir de carrière SMI · Barre conique cassée · Taillant cassé · Autre

**`failureCausesOf`** : lit `settings.failureCauses`.
- On ne garde que les textes ; chacun est débarrassé de ses espaces au début et à la fin.
- On retire les textes vides et les doublons, en gardant l'ordre.
- Si le résultat est vide, on renvoie une copie de `DEFAULT_FAILURE_CAUSES`.

**`annexTypesOf`** : renvoie `[...ANNEX_TYPES]`, suivi des types de `settings.annexTypes` nettoyés de la même façon et absents de `ANNEX_TYPES`. Les 6 types de départ ne peuvent jamais être retirés.

### 3.6 Seuils par barre (à la fin de `yieldClassification.ts`)

```ts
import type { BarType } from './operationTypes';
export function setYieldThresholdsByBar(next?: Partial<Record<BarType, { performant?: number; faible?: number }>> | null): void;
export function yieldThresholdOf(bar: BarType): { performant: number; faible: number } | null;
export function classifyYieldOrNull(meterage: number, bar: BarType): YieldLevel | null;
```

- **`setYieldThresholdsByBar`** :
  - remplace le réglage vivant des barres `'0.8m'`, `'1.2m'` et `'1.6m'` **seulement** ; `null` le vide ;
  - un seuil n'est gardé que si `performant` et `faible` sont tous deux des nombres finis > 0 ;
  - toute entrée `'1.8m'` ou `'2.4m'` est ignorée : ces deux barres restent gérées par `setYieldThresholds`.
- **`yieldThresholdOf`** :
  - pour `'1.8m'` et `'2.4m'` : une copie de `YIELD_THRESHOLDS[bar]` ;
  - pour les autres barres : une copie du seuil réglé, sinon `null` (cas normal de la cheminée : pas de seuil).
- **`classifyYieldOrNull`** :
  - `null` si `yieldThresholdOf(bar)` vaut `null` ;
  - sinon, même règle que `classifyYield`, arrondi à 3 décimales compris.

Ajoute un court commentaire en français au-dessus de chaque nouvel export.

## 4. Remplace tout le contenu de `scripts/operation-types-test.ts` par ceci, exactement

```ts
import assert from 'node:assert/strict';
import {
  allowedBars, defaultBar, parseBar, parseSection, advanceOf, readAdvanceType, readAnnexType, isVolee, barLabel, ANNEX_TYPES,
  explosivesKey, defaultTheoreticalExplosives, theoreticalExplosives, setTheoreticalExplosives, setAdvances, setBarsByType,
  toAdvanceSettingsMap, DEFAULT_FAILURE_CAUSES, failureCausesOf, annexTypesOf,
} from '../src/lib/operationTypes';
import { classifyYieldOrNull, yieldThresholdOf, setYieldThresholdsByBar } from '../src/lib/yieldClassification';
assert.deepEqual(allowedBars('Avancement Cheminée'), ['1.2m', '1.6m', '0.8m']);
assert.deepEqual(allowedBars('Avancement'), ['1.8m', '2.4m']);
assert.deepEqual(allowedBars('Creusement divers'), ['2.4m', '1.8m']);
assert.equal(defaultBar('Avancement Cheminée'), '1.2m'); assert.equal(defaultBar('Avancement'), '1.8m'); assert.equal(defaultBar('Creusement divers'), '2.4m');
assert.deepEqual(allowedBars('Avancement', { Avancement: ['1.8m', '2.4m', '1.2m'] }), ['1.8m', '2.4m', '1.2m']);
assert.deepEqual(allowedBars('Avancement Cheminée', { 'Avancement Cheminée': ['1.2m', '1.8m', '2.4m', '1.6m'] }), ['1.2m', '1.6m']);
assert.deepEqual(allowedBars('Avancement Cheminée', { 'Avancement Cheminée': ['1.8m'] }), ['1.2m', '1.6m', '0.8m']);
assert.deepEqual(allowedBars('Avancement', { Avancement: [] }), ['1.8m', '2.4m']);
assert.deepEqual(allowedBars('Avancement', { Avancement: ['3m' as any, '1.8m', '1.8m'] }), ['1.8m']);
assert.deepEqual(allowedBars('Avancement', null), ['1.8m', '2.4m']);
assert.equal(parseBar('1,2'), '1.2m'); assert.equal(parseBar(2.4), '2.4m'); assert.equal(parseBar('1.6m'), '1.6m');
assert.equal(parseBar('3'), null); assert.equal(parseBar(''), null); assert.equal(parseBar(0), null); assert.equal(parseBar(1.5), null); assert.equal(parseBar(null), null);
assert.equal(parseSection('8m2'), 9); assert.equal(parseSection(8), 9); assert.equal(parseSection('4'), 4); assert.equal(parseSection('7'), null);
assert.equal(advanceOf('1.2m'), 1.1); assert.equal(advanceOf('2.4m'), 2.3); assert.equal(advanceOf('0.8m'), 0.7);
assert.equal(advanceOf('1.2m', { '1.2m': 1.05 }), 1.05); assert.equal(advanceOf('1.8m', { '1.8m': 0 }), 1.7);
assert.equal(readAdvanceType({}), 'Avancement'); assert.equal(readAdvanceType({ advanceType: 'Creusement divers' }), 'Creusement divers');
assert.equal(isVolee({ realRounds: 1, anfo: 30 }), true); assert.equal(isVolee({ realRounds: 1, tovex: 1.5 }), true);
assert.equal(isVolee({ realRounds: 1 }), false); assert.equal(isVolee({ realRounds: 0, anfo: 30 }), false);
assert.equal(isVolee({ realRounds: 1, anfo: 30, volee_ratee: true }), false);
assert.equal(isVolee({ anfo: 30 }), true); assert.equal(isVolee({ realRounds: 1, amorces: 20 } as any), false);
assert.equal(readAnnexType({ type: 'Soutenement' }), 'Soutènement'); assert.equal(readAnnexType({}), 'Boulonnage');
assert.equal(readAnnexType({ type: 'Nettoyage radier' }), 'Boulonnage'); assert.equal(readAnnexType({ type: 'Nettoyage radier' }, [...ANNEX_TYPES, 'Nettoyage radier']), 'Nettoyage radier');
assert.equal(barLabel('1.2m'), '1,2 m');
// ── Tâche 2A : explosifs théoriques, réglages vivants, listes réglables, seuils par barre ──
const D16 = { trous: 16, amorces: 16, tovexKg: 1.5, anfoKg: 15 };
assert.equal(explosivesKey('Avancement Cheminée', 4, '1.2m'), 'Avancement Cheminée|4|1.2m');
assert.deepEqual(defaultTheoreticalExplosives('Avancement', 9, '1.8m'), { trous: 28, amorces: 27, tovexKg: 3.1, anfoKg: 19.4 });
assert.deepEqual(defaultTheoreticalExplosives('Avancement', 9, '2.4m'), { trous: 28, amorces: 27, tovexKg: 3.1, anfoKg: 34 });
assert.deepEqual(defaultTheoreticalExplosives('Avancement', 12, '1.8m'), { trous: 38, amorces: 35, tovexKg: 4.1, anfoKg: 25.1 });
assert.deepEqual(defaultTheoreticalExplosives('Avancement', 12, '2.4m'), { trous: 38, amorces: 35, tovexKg: 4.1, anfoKg: 44.1 });
assert.deepEqual(defaultTheoreticalExplosives('Avancement Cheminée', 4, '0.8m'), D16);
assert.deepEqual(defaultTheoreticalExplosives('Avancement Cheminée', 4, '1.2m'), D16);
assert.deepEqual(defaultTheoreticalExplosives('Avancement Cheminée', 4, '1.6m'), D16);
assert.deepEqual(defaultTheoreticalExplosives('Creusement divers', 9, '1.8m'), { trous: 20, amorces: 19, tovexKg: 2.3, anfoKg: 13.6 });
assert.deepEqual(defaultTheoreticalExplosives('Creusement divers', 12, '2.4m'), { trous: 20, amorces: 19, tovexKg: 2.3, anfoKg: 24 });
assert.equal(defaultTheoreticalExplosives('Avancement', 4, '1.8m'), null);
assert.equal(defaultTheoreticalExplosives('Avancement', 9, '1.2m'), null);
assert.equal(defaultTheoreticalExplosives('Avancement Cheminée', 9, '1.2m'), null);
assert.equal(defaultTheoreticalExplosives('Creusement divers', 4, '2.4m'), null);
const CUSTOM = { trous: 18, amorces: 18, tovexKg: 2, anfoKg: 14 };
assert.deepEqual(theoreticalExplosives('Avancement Cheminée', 4, '1.2m', { [explosivesKey('Avancement Cheminée', 4, '1.2m')]: CUSTOM }), CUSTOM);
assert.deepEqual(theoreticalExplosives('Avancement Cheminée', 4, '1.2m', { 'Avancement Cheminée|4|1.2m': { trous: -1, amorces: 18, tovexKg: 2, anfoKg: 14 } }), D16);
assert.deepEqual(theoreticalExplosives('Avancement', 9, '1.2m', { 'Avancement|9|1.2m': CUSTOM }), CUSTOM);
assert.equal(theoreticalExplosives('Avancement', null, '1.8m'), null);
assert.equal(theoreticalExplosives('Avancement', 9, null), null);
setTheoreticalExplosives({ 'Avancement Cheminée|4|1.2m': CUSTOM });
assert.deepEqual(theoreticalExplosives('Avancement Cheminée', 4, '1.2m'), CUSTOM);
assert.deepEqual(theoreticalExplosives('Avancement Cheminée', 4, '1.2m', null), D16);
setTheoreticalExplosives(null);
assert.deepEqual(theoreticalExplosives('Avancement Cheminée', 4, '1.2m'), D16);
setAdvances({ '1.2m': 1.05 });
assert.equal(advanceOf('1.2m'), 1.05); assert.equal(advanceOf('1.2m', null), 1.1); assert.equal(advanceOf('1.8m'), 1.7);
setAdvances(null);
assert.equal(advanceOf('1.2m'), 1.1);
setBarsByType({ Avancement: ['1.8m', '2.4m', '1.2m'] });
assert.deepEqual(allowedBars('Avancement'), ['1.8m', '2.4m', '1.2m']); assert.deepEqual(allowedBars('Avancement', null), ['1.8m', '2.4m']);
assert.equal(defaultBar('Avancement Cheminée'), '1.2m');
setBarsByType(null);
assert.deepEqual(allowedBars('Avancement'), ['1.8m', '2.4m']);
assert.deepEqual(toAdvanceSettingsMap({ advances: { '1.2m': 1.05 } }, { advance_18m: 1.65, advance_24m: 2.25 }), { '1.2m': 1.05, '1.8m': 1.65, '2.4m': 2.25 });
assert.deepEqual(toAdvanceSettingsMap({ advances: { '1.8m': 1.7 } }, { advance_18m: 1.65 }), { '1.8m': 1.7 });
assert.deepEqual(toAdvanceSettingsMap({ advances: { '1.2m': 0, '3m': 2 } }, { advance_18m: 'x' }), {});
assert.deepEqual(toAdvanceSettingsMap(null, null), {});
assert.equal(DEFAULT_FAILURE_CAUSES.length, 18);
assert.equal(DEFAULT_FAILURE_CAUSES[0], 'Faible air comprimé'); assert.equal(DEFAULT_FAILURE_CAUSES[12], 'Retard de descente'); assert.equal(DEFAULT_FAILURE_CAUSES[17], 'Autre');
assert.deepEqual(failureCausesOf({ failureCauses: [' Purge ', 'Purge', '', 12, 'Taillant cassé'] }), ['Purge', 'Taillant cassé']);
assert.deepEqual(failureCausesOf({ failureCauses: [] }), [...DEFAULT_FAILURE_CAUSES]);
assert.deepEqual(failureCausesOf(null), [...DEFAULT_FAILURE_CAUSES]);
assert.deepEqual(annexTypesOf({ annexTypes: ['Nettoyage radier', ' Boulonnage ', 'Nettoyage radier', 3] }), [...ANNEX_TYPES, 'Nettoyage radier']);
assert.deepEqual(annexTypesOf(null), [...ANNEX_TYPES]);
assert.equal(classifyYieldOrNull(1.0, '1.2m'), null);
assert.equal(classifyYieldOrNull(1.2, '1.8m'), 'faible'); assert.equal(classifyYieldOrNull(1.6, '1.8m'), 'performant'); assert.equal(classifyYieldOrNull(1.4, '1.8m'), 'acceptable');
assert.deepEqual(yieldThresholdOf('2.4m'), { performant: 2.2, faible: 1.8 });
assert.equal(yieldThresholdOf('1.6m'), null);
setYieldThresholdsByBar({ '1.2m': { performant: 1.1, faible: 0.8 }, '1.6m': { performant: 0, faible: 1 } });
assert.equal(classifyYieldOrNull(0.8, '1.2m'), 'faible'); assert.equal(classifyYieldOrNull(1.0, '1.2m'), 'acceptable'); assert.equal(classifyYieldOrNull(1.1, '1.2m'), 'performant');
assert.equal(yieldThresholdOf('1.6m'), null);
setYieldThresholdsByBar({ '1.8m': { performant: 9, faible: 9 } } as any);
assert.deepEqual(yieldThresholdOf('1.8m'), { performant: 1.6, faible: 1.2 });
setYieldThresholdsByBar(null);
assert.equal(yieldThresholdOf('1.2m'), null);
console.log('operation-types OK');
```

## 5. Vérifications obligatoires (dans cet ordre)

1. `npx tsx scripts/operation-types-test.ts` → doit afficher exactement `operation-types OK`.
2. `npm run lint` → 0 erreur.
3. `npm run build` → 0 erreur.

Si une vérification échoue, corrige **uniquement** `src/lib/operationTypes.ts` ou les ajouts de `src/lib/yieldClassification.ts`. Tu ne modifies jamais le test pour le faire passer.

## 6. Interdit

- Modifier un autre fichier que les 3 de la section 2.
- Changer le comportement de `classifyYield`, `YIELD_THRESHOLDS`, `normalizeBarType` ou `setYieldThresholds`.
- Toucher à `PlatformSettingsContext`, à `Admin.tsx` ou à une page : c'est la tâche 2B.
- Inventer une valeur d'explosif, une barre ou une cause. En cas de doute, arrête-toi et pose la question.

## 7. Ce que tu me rends

- La liste des fichiers modifiés (3).
- La sortie complète des 3 commandes de la section 5.
- Le contenu complet de `src/lib/operationTypes.ts`, et les lignes ajoutées à `src/lib/yieldClassification.ts`.
