# Tâche 1 — Fichier de règles unique `src/lib/operationTypes.ts`

Tu travailles sur la plateforme Production HydroMines (React 19, TypeScript, Vite, Firebase). Tu dois réaliser **la tâche 1 seulement** du plan, ni plus ni moins. Claude relira ensuite chaque ligne que tu écris.

## 1. À lire avant d'écrire quoi que ce soit

1. `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md` :
   - « Contraintes globales » ;
   - « Tâche 1 : Fichier de règles unique » ;
   - la section « Tâche 1 » de « Révision 3 » et celle de « Révision 4 » (en fin de fichier). La révision 4 remplace tout texte contraire.
2. `docs/superpowers/specs/2026-12-03-types-avancement-reprise-smi-design.md` (pour comprendre le métier).
3. `src/lib/yieldClassification.ts` et `src/pages/Boulonnage.tsx` (lignes 80 à 90) : pour voir comment le code actuel écrit les barres (`'1.8m'`, `'2.4m'`) et le type `'Soutenement'` **sans accent**.

Si tu trouves une contradiction entre ces documents et ce prompt, **arrête-toi** et décris-la, sans rien écrire.

## 2. Ce que tu fais

Tu crées **exactement 2 fichiers**. Tu ne modifies **aucun** autre fichier (ni page, ni bibliothèque, ni `package.json`).

### Fichier 1 : `src/lib/operationTypes.ts`

Il exporte exactement ceci (noms, types et signatures à respecter à la lettre) :

```ts
export type AdvanceType = 'Avancement' | 'Avancement Cheminée' | 'Creusement divers';
export type AnnexType = 'Boulonnage' | 'Soutènement' | 'Sondage T28' | "Trou d'ancrage" | 'Mise à disposition' | 'Relevage et rectification';
export type BarType = '0.8m' | '1.2m' | '1.6m' | '1.8m' | '2.4m';
export type SectionM2 = 4 | 9 | 12;
export type AdvanceSettingsMap = Partial<Record<BarType, number>>;

export const ADVANCE_TYPES: readonly AdvanceType[];   // dans cet ordre : Avancement, Avancement Cheminée, Creusement divers
export const ANNEX_TYPES: readonly AnnexType[];       // dans cet ordre : Boulonnage, Soutènement, Sondage T28, Trou d'ancrage, Mise à disposition, Relevage et rectification
export const ALL_BARS: readonly BarType[];            // '0.8m', '1.2m', '1.6m', '1.8m', '2.4m'

export function allowedBars(type: AdvanceType): readonly BarType[];
export function parseBar(raw: unknown): BarType | null;
export function parseSection(raw: unknown): SectionM2 | null;
export function advanceOf(bar: BarType, settings?: AdvanceSettingsMap | null): number;
export function readAdvanceType(row: { advanceType?: string } | null | undefined): AdvanceType;
export function readAnnexType(row: { type?: string } | null | undefined, annexTypes?: readonly string[]): string;
export function isVolee(row: { realRounds?: number; anfo?: number; tovex?: number; volee_ratee?: boolean }): boolean;
export function barLabel(bar: BarType): string;
```

Règles de chaque fonction :

- **`allowedBars`** : les 5 barres pour chaque type, dans l'ordre d'usage.
  - Avancement Cheminée : `'1.2m', '1.6m', '0.8m', '1.8m', '2.4m'`.
  - Avancement et Creusement divers : `'1.8m', '2.4m', '1.2m', '1.6m', '0.8m'`.
- **`parseBar`** : accepte `1.2`, `'1.2'`, `'1,2'`, `'1.2m'` (espaces tolérés) et renvoie la barre correspondante.
  - Toute autre valeur renvoie `null` : `0`, `1.5`, `3`, `''`, `null`, `undefined`.
  - **Interdit : ne jamais deviner ni remplacer par 1,8 m.**
- **`parseSection`** : `8`, `'8'`, `'8m2'`, `9`, `'9m2'` → `9` ; `12`, `'12'`, `'12m2'` → `12` ; `4`, `'4'`, `'4m2'` → `4` ; tout le reste → `null`.
- **`advanceOf`** : renvoie la valeur du réglage si elle est > 0, sinon barre − 0,1 m.
  - Le résultat doit être exact, sans erreur de virgule flottante : `'1.2m'` donne exactement `1.1`, `'2.4m'` exactement `2.3`, `'0.8m'` exactement `0.7`.
- **`readAdvanceType`** : renvoie le type s'il fait partie de `ADVANCE_TYPES`, sinon `'Avancement'`.
- **`readAnnexType`** :
  - `'Soutenement'` (sans accent, écrit par le code actuel) est lu comme `'Soutènement'` ;
  - un type présent dans `annexTypes` (par défaut `ANNEX_TYPES`) est rendu tel quel ;
  - vide ou inconnu → `'Boulonnage'`.
- **`isVolee`** : renvoie `true` seulement si toutes ces conditions sont réunies :
  - la ligne n'est pas ratée (`volee_ratee` n'est pas `true`) ;
  - `realRounds` est absent ou > 0 (un `realRounds: 0` écrit signifie « pas une volée ») ;
  - `anfo > 0` ou `tovex > 0`.

  Les amorces seules ne font jamais une volée.
- **`barLabel`** : `'1.2m'` → `'1,2 m'` (virgule française).

Ajoute un court commentaire en français au-dessus de chaque fonction. Aucune dépendance nouvelle.

### Fichier 2 : `scripts/operation-types-test.ts`

Copie **exactement** ce contenu, sans rien changer :

```ts
import assert from 'node:assert/strict';
import { allowedBars, parseBar, parseSection, advanceOf, readAdvanceType, readAnnexType, isVolee, barLabel, ANNEX_TYPES } from '../src/lib/operationTypes';
assert.deepEqual(allowedBars('Avancement Cheminée'), ['1.2m', '1.6m', '0.8m', '1.8m', '2.4m']);
assert.deepEqual(allowedBars('Creusement divers'), ['1.8m', '2.4m', '1.2m', '1.6m', '0.8m']);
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
console.log('operation-types OK');
```

## 3. Vérifications obligatoires (dans cet ordre)

1. `npx tsx scripts/operation-types-test.ts` → doit afficher exactement `operation-types OK`.
2. `npm run lint` → 0 erreur.
3. `npm run build` → 0 erreur.

Si une vérification échoue, corrige **uniquement** `src/lib/operationTypes.ts`. Tu ne modifies jamais le test pour le faire passer.

## 4. Interdit

- Modifier un autre fichier que les 2 ci-dessus.
- Renommer une fonction ou un type, ou en ajouter un qui n'est pas demandé.
- Inventer une règle métier. En cas de doute, arrête-toi et pose la question.
- Brancher ce fichier dans les pages : c'est l'objet des tâches suivantes.

## 5. Ce que tu me rends

- La liste des fichiers créés (il doit y en avoir 2, aucun fichier modifié).
- La sortie complète des 3 commandes de la section 3.
- Le contenu complet de `src/lib/operationTypes.ts`.
