# Tâche 1 (correction) — Barres par type d'avancement dans `src/lib/operationTypes.ts`

Ton travail sur la tâche 1 a été relu : il est correct et ses tests passent. Yahya vient de changer une règle métier, qu'il faut maintenant appliquer. Tu modifies **seulement** les 2 fichiers de la tâche 1.

## 1. À lire avant d'écrire quoi que ce soit

- `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md` :
  - « Contraintes globales », ligne « Barres par type » ;
  - « Tâche 1 » (interfaces et test mis à jour) ;
  - la section **« Révision 5 »**, en fin de fichier.

## 2. La nouvelle règle (décision de Yahya)

- **Avancement Cheminée** : barre **1,2 m par défaut**, puis 1,6 m et 0,8 m. **Jamais 1,8 m ni 2,4 m**, même si un réglage les contient.
- **Avancement** : 1,8 m par défaut, puis 2,4 m.
- **Creusement divers** : 2,4 m par défaut, puis 1,8 m.
- Administration pourra plus tard (tâche 2) ajouter une autre barre de `ALL_BARS` à un type. La fonction reçoit donc ce réglage en paramètre facultatif.

## 3. Modifications de `src/lib/operationTypes.ts`

1. Supprime les constantes `CHEMINEE_BARS` et `STANDARD_BARS`.
2. Ajoute ces exports :

```ts
export type BarsByType = Partial<Record<AdvanceType, readonly BarType[]>>;
export const DEFAULT_BARS_BY_TYPE: Record<AdvanceType, readonly BarType[]>;
// Avancement : ['1.8m', '2.4m'] ; Avancement Cheminée : ['1.2m', '1.6m', '0.8m'] ; Creusement divers : ['2.4m', '1.8m']
export function defaultBar(type: AdvanceType, barsByType?: BarsByType | null): BarType;
```

3. Remplace la signature de `allowedBars` par :

```ts
export function allowedBars(type: AdvanceType, barsByType?: BarsByType | null): readonly BarType[];
```

Règles de `allowedBars` :
- Si `barsByType?.[type]` est un tableau, on le parcourt dans l'ordre et on garde chaque valeur qui remplit les 3 conditions :
  - elle fait partie de `ALL_BARS` ;
  - elle n'est pas déjà dans la liste (pas de doublon) ;
  - ce n'est pas `'1.8m'` ni `'2.4m'` si le type est `'Avancement Cheminée'`.
- Si la liste obtenue n'est pas vide, on la renvoie. Sinon (réglage absent, `null`, vide ou entièrement filtré), on renvoie `DEFAULT_BARS_BY_TYPE[type]`.

Règle de `defaultBar` : le premier élément de `allowedBars(type, barsByType)`.

Le reste du fichier ne change pas. Ajoute un court commentaire en français au-dessus de chaque nouvel export.

## 4. Remplace tout le contenu de `scripts/operation-types-test.ts` par ceci, exactement

```ts
import assert from 'node:assert/strict';
import { allowedBars, defaultBar, parseBar, parseSection, advanceOf, readAdvanceType, readAnnexType, isVolee, barLabel, ANNEX_TYPES } from '../src/lib/operationTypes';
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
console.log('operation-types OK');
```

## 5. Vérifications obligatoires (dans cet ordre)

1. `npx tsx scripts/operation-types-test.ts` → doit afficher exactement `operation-types OK`.
2. `npm run lint` → 0 erreur.
3. `npm run build` → 0 erreur.

Si une vérification échoue, corrige **uniquement** `src/lib/operationTypes.ts`. Tu ne modifies jamais le test pour le faire passer.

## 6. Interdit

- Modifier un autre fichier que les 2 ci-dessus.
- Brancher ces fonctions dans les pages : c'est l'objet des tâches 2, 6 et 8.
- Inventer une règle. En cas de doute, arrête-toi et pose la question.

## 7. Ce que tu me rends

- La liste des fichiers modifiés (2).
- La sortie complète des 3 commandes de la section 5.
- Le contenu complet de `src/lib/operationTypes.ts`.
