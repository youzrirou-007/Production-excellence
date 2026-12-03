# Types d'avancement, Travaux annexes et reprise SMI — Plan d'exécution

> **Pour les agents qui exécutent :** une tâche à la fois, dans l'ordre. Chaque tâche se termine par ses vérifications ; on ne passe pas à la suivante tant qu'elles ne sont pas toutes vertes ET que Claude n'a pas relu les fichiers modifiés. Les étapes utilisent des cases (`- [ ]`).

**But :** que la plateforme suive exactement les opérations du fichier officiel SMI « ACTIVITÉ HYDROMINES SMI », avec les mêmes libellés, puis reparte uniquement de ses données (1er juillet → 30 novembre 2026) avec des totaux identiques.

**Architecture :** un fichier de règles unique (`src/lib/operationTypes.ts`) devient la seule source des types, barres, sections, avancées, explosifs théoriques et de la règle « volée ». Toutes les pages et bibliothèques passent par lui : plus aucun `'2.4m'`, `'9m2'`, `*18` / `*24` écrit à la main. Les opérations sans tir vont dans le tableau des Travaux annexes (`postes[pk].boulonnage[]`), jamais dans `minage[]`. La reprise passe par une page d'import réservée au Superadmin, qui montre les totaux avant toute écriture.

**Technique :** React 19, TypeScript, Vite, Firebase (Firestore, offre gratuite Spark), Tailwind, exceljs. Pas de framework de test : les tests sont des scripts `tsx` avec `node:assert/strict` dans `scripts/` (comme `scripts/shared-data-test.ts`). Contrôle global : `npm run lint` (tsc --noEmit) et `npm run build`.

**Conception :** `docs/superpowers/specs/2026-12-03-types-avancement-reprise-smi-design.md` (à lire en entier avant de commencer).

**Données de reprise :** `docs/superpowers/reprise/` — `Rapport_equilibrage_donnees_SMI.md`, `DATA_SMI_juillet-novembre_2026_equilibree.xlsx`, `Chantiers_SMI_par_secteur.xlsx`, `Volees_ratees_SMI_juillet-novembre_2026.xlsx`, `Effectif_SMI_38_personnes.xlsx`. L'import (tâche 10) lit la feuille « Données équilibrées », jamais le fichier SMI brut.

## Contraintes globales (valent pour toutes les tâches)

- Ne jamais inventer une donnée, une règle ou un chiffre. Si un point n'est pas dans ce plan ou la conception : s'arrêter et poser la question à Yahya.
- Ne jamais changer les données du fichier SMI.
- Libellés officiels des types d'avancement : `Avancement`, `Avancement Cheminée`, `Creusement divers`.
- Libellés des Travaux annexes : `Boulonnage`, `Soutènement`, `Sondage T28`, `Trou d'ancrage`, `Mise à disposition`, `Relevage et rectification`.
- Barres par type (révision 5, décision de Yahya 16 h 33) : Avancement Cheminée `1.2m` par défaut, puis `1.6m`, `0.8m` — **jamais `1.8m` ni `2.4m`** ; Avancement `1.8m` par défaut, puis `2.4m` ; Creusement divers `2.4m` par défaut, puis `1.8m`. Administration peut ajouter une autre barre de `ALL_BARS` à un type (sauf 1,8 / 2,4 pour la cheminée). Une barre déjà enregistrée sur une ligne est toujours affichée et gardée, même hors liste. Pas de seuils de rendement obligatoires pour la cheminée. Avancée par défaut = barre − 0,1 m : 0,7 / 1,1 / 1,5 / 1,7 / 2,3 m, réglable dans Administration.
- Sections : 4, 9, 12 m². Le « 8 » et « 8m2 » du fichier SMI = 9 m².
- Volée = ligne de minage réalisée avec ANFO > 0 ou Tovex > 0. Boulonnage, sondage, ancrage, mise à disposition, relevage et ligne sans explosif ne sont jamais des volées.
- Ne jamais additionner ANFO, Tovex et amorces entre eux.
- Mètres de sondage, mètres d'ancrage, boulons, m² de grillage, heures de mise à disposition, pétards : chacun dans son propre total, jamais dans le métrage de minage.
- Grillage en m² avec décimales autorisées (au dixième) ; boulons et pétards en unités, toujours entiers.
- Un objectif de métrage vide ne bloque jamais l'enregistrement d'un chantier ni la saisie.
- Analyses : registres scellés seulement (`status === 'scelle'`), période de clôture.
- Interface : mode clair, style de chaque page conservé, libellés en français.
- Ne jamais supprimer une page. La purge de la tâche 10 ne touche jamais `users`, `sites`, `platform_settings`, `settings/platform`, `engines` (la tâche 2 écrit bien dans `settings/platform`).
- Après chaque tâche, SANS EXCEPTION : `npm run lint` à 0 erreur, `npm run build` à 0 erreur, tous les scripts de test verts. Une tâche qui change une signature met à jour tous ses appelants dans la même tâche ; sinon elle ajoute une nouvelle fonction à côté de l'ancienne et la bascule se fait plus tard.
- Réglages : un seul document lu par la plateforme, `settings/platform`, via `PlatformSettingsContext`. `platform_settings/config` (`advance_18m`, `advance_24m`) n'est plus que lu en repli et continue d'être écrit par Administration tant qu'une page le lit directement.
- Une volée ratée n'a jamais de métrage (décision de Yahya du 3 décembre, 15 h 49 : les 3,8 m du fichier sont reportés sur des volées réalisées du même chantier et du même mois dans les données équilibrées ; minage 1 450,72 m).
- Rapports d'audit éventuels dans le dossier `AUDITS/`.

## Ce qu'on ne veut pas

- Un chiffre de la plateforme différent du fichier SMI après import.
- Une barre de cheminée lue comme 1,8 m, une section de 4 m² lue comme 9 m² (aujourd'hui `normalizeBarType` renvoie `'1.8m'` pour tout ce qui n'est pas `'2.4m'`, et `chantierProgress.rowReal` devine `meters >= 2.0 ? '2.4m' : '1.8m'`).
- Une volée fictive (aujourd'hui `nonRealisation.ts` fait `Math.max(1, realRounds)` dès qu'il y a des mètres).
- Une suppression sans sauvegarde téléchargée et vérifiée.
- Une trace ou un journal ajouté pour la confirmation « sondage terminé » (Yahya ne veut pas de trace ici).

## Points de vigilance (non couverts par un test unitaire simple)

1. Anciennes lignes sans type d'avancement → lues comme `Avancement`, sans réécrire la base (test dans la tâche 1).
2. Chantier à plusieurs types → la planification ne doit pas préremplir le type ; avec un seul type, préremplissage (test manuel tâche 6).
3. Import relancé deux fois, ou coupé au milieu → la page refuse un second import tant que la base n'est pas vide, et le contrôle final signale tout écart (tâche 10).
4. `production_seals/{date}` déjà existant (création seule, jamais modifiée) → l'import n'essaie pas de le recréer (tâche 10).
5. Sauvegarde sur l'offre gratuite (50 000 lectures/jour) → la page affiche le nombre de documents avant de lire et s'arrête si le total dépasse la limite (tâche 10).

---

### Tâche 1 : Fichier de règles unique

**Fichiers :**
- Créer : `src/lib/operationTypes.ts`
- Créer : `scripts/operation-types-test.ts`

**Interfaces produites :**
- `type AdvanceType = 'Avancement' | 'Avancement Cheminée' | 'Creusement divers'`
- `type AnnexType = 'Boulonnage' | 'Soutènement' | 'Sondage T28' | "Trou d'ancrage" | 'Mise à disposition' | 'Relevage et rectification'`
- `type BarType = '0.8m' | '1.2m' | '1.6m' | '1.8m' | '2.4m'`
- `type SectionM2 = 4 | 9 | 12`
- `ADVANCE_TYPES: readonly AdvanceType[]`, `ANNEX_TYPES: readonly AnnexType[]`, `ALL_BARS: readonly BarType[]`
- `type BarsByType = Partial<Record<AdvanceType, readonly BarType[]>>` ; `DEFAULT_BARS_BY_TYPE: Record<AdvanceType, readonly BarType[]>` = Avancement `['1.8m','2.4m']`, Avancement Cheminée `['1.2m','1.6m','0.8m']`, Creusement divers `['2.4m','1.8m']`
- `allowedBars(type: AdvanceType, barsByType?: BarsByType | null): readonly BarType[]` — liste du réglage si non vide (valeurs hors `ALL_BARS` retirées, doublons retirés, `1.8m`/`2.4m` toujours retirés pour la cheminée), sinon défaut ; si le réglage filtré est vide → défaut
- `defaultBar(type: AdvanceType, barsByType?: BarsByType | null): BarType` — premier élément de `allowedBars`
- `parseBar(raw: unknown): BarType | null` — accepte `'1.2'`, `'1,2'`, `'1.2m'`, `1.2` ; sinon `null` (JAMAIS de repli sur 1,8)
- `parseSection(raw: unknown): SectionM2 | null` — `8`, `'8'`, `'8m2'`, `9`, `'9m2'` → 9 ; `12`, `'12m2'` → 12 ; `4` → 4 ; sinon `null`
- `advanceOf(bar: BarType, settings?: AdvanceSettingsMap | null): number` — réglage s'il est > 0, sinon barre − 0,1
- `type AdvanceSettingsMap = Partial<Record<BarType, number>>`
- `readAdvanceType(row: { advanceType?: string } | null | undefined): AdvanceType` — vide ou inconnu → `'Avancement'`
- `isVolee(row: { realRounds?: number; anfo?: number; tovex?: number; volee_ratee?: boolean }): boolean` — `!volee_ratee && (realRounds absent ou > 0) && (anfo > 0 || tovex > 0)` ; `realRounds: 0` écrit = pas une volée ; les amorces seules ne font pas une volée
- `readAnnexType(row: { type?: string } | null | undefined, annexTypes?: readonly string[]): string` — `'Soutenement'` (sans accent, écrit par le code actuel) → `'Soutènement'` ; un type présent dans `annexTypes` (défaut `ANNEX_TYPES`) est rendu tel quel ; vide ou inconnu → `'Boulonnage'`
- Tâche 1 = ce fichier et son test seulement : aucun autre fichier n'est modifié (le remplacement de `9 | 12` par `SectionM2 | null` dans les pages se fait dans les tâches qui touchent ces pages : 3, 6, 8)
- `barLabel(bar: BarType): string` — `'1,2 m'`

- [ ] **Étape 1 : écrire le test qui échoue** (`scripts/operation-types-test.ts`)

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

- [ ] **Étape 2 : lancer `npx tsx scripts/operation-types-test.ts`** — attendu : échec (module introuvable).
- [ ] **Étape 3 : écrire `src/lib/operationTypes.ts`** avec les interfaces ci-dessus. Arrondi des avancées par défaut à 0,1 près (pas d'erreur flottante : `1.2 - 0.1` doit donner exactement `1.1`).
- [ ] **Étape 4 : relancer le test** — attendu : `operation-types OK`. Puis `npm run lint`.
- [ ] **Étape 5 : commit** `feat(regles): fichier de règles unique types, barres, sections, volée`.

### Tâche 2 : Réglages dans Administration (avancées, seuils, explosifs théoriques)

**Fichiers :**
- Modifier : `src/lib/operationTypes.ts` (ajout des explosifs théoriques)
- Modifier : `src/contexts/PlatformSettingsContext.tsx`
- Modifier : `src/pages/Admin.tsx` (bloc Paramètres, aujourd'hui l. ~322-426 et ~1725-1743)
- Modifier : `src/lib/yieldClassification.ts` (ajouts seulement)
- Modifier : `scripts/operation-types-test.ts`

**Interfaces :**
- Consomme : tâche 1.
- Produit :
  - `type TheoreticalExplosives = { trous: number; amorces: number; tovexKg: number; anfoKg: number }` (`trous` sert au nombre de trous prévus en Planification, comme aujourd'hui `getExplosifsData(...).totalHoles`)
  - `explosivesKey(section: SectionM2, bar: BarType): string` → `'4|1.2m'`
  - `defaultTheoreticalExplosives(section: SectionM2, bar: BarType): TheoreticalExplosives | null` — 9 et 12 m² à 1,8 / 2,4 m : valeurs de `getExplosifsData` (`explosifsCalc.ts`, gabarit SMI `9m2` / `12m2`, amorces = trous chargés) ; 4 m² à 0,8 / 1,2 / 1,6 m : `{ trous: 16, amorces: 16, tovexKg: 1.5, anfoKg: 15 }` (trous = amorces : voir question Q-E) ; autre combinaison : `null`
  - `theoreticalExplosives(section, bar, settings?: Record<string, TheoreticalExplosives> | null): TheoreticalExplosives | null` — réglage enregistré, sinon défaut, sinon `null` (aucun écart affiché quand `null`)
  - NE PAS changer `YIELD_THRESHOLDS` ni `classifyYield` dans cette tâche (sinon `tsc` casse dans 7 fichiers). Ajouter à côté : `yieldThresholdOf(bar: BarType): { performant: number; faible: number } | null` et `classifyYieldOrNull(meters: number, bar: BarType): YieldLevel | null` (`null` = barre sans seuil : affichage neutre, jamais rouge). La bascule des appelants se fait en tâche 4.
  - `setTheoreticalExplosives(map)` et `setAdvances(map)` : setters vivants, sur le modèle de `setYieldThresholds` (`yieldClassification.ts:40`), appelés par `PlatformSettingsContext`, pour que les fonctions pures (`theoreticalAnfo.ts`, `plannedMeterage.ts`) lisent les réglages sans React.
  - `toAdvanceSettingsMap(settingsPlatform, platformConfig): AdvanceSettingsMap` — seul endroit du repli `advance_18m` / `advance_24m`.
  - Stockage : `settings/platform` reçoit `advances`, `yieldThresholdsByBar`, `theoreticalExplosives`. `PlatformSettingsContext` écoute aussi `platform_settings/config` (repli). Administration écrit 1,8 et 2,4 m dans les deux documents.

- [ ] **Étape 1 : ajouter au test** :

```ts
import { defaultTheoreticalExplosives, theoreticalExplosives, explosivesKey } from '../src/lib/operationTypes';
import { classifyYieldOrNull as classifyYield } from '../src/lib/yieldClassification';
assert.deepEqual(defaultTheoreticalExplosives(4, '1.2m'), { trous: 16, amorces: 16, tovexKg: 1.5, anfoKg: 15 });
assert.equal(defaultTheoreticalExplosives(9, '1.2m'), null);
assert.equal(defaultTheoreticalExplosives(12, '1.8m')!.anfoKg > 0, true);
assert.deepEqual(theoreticalExplosives(4, '1.2m', { [explosivesKey(4, '1.2m')]: { trous: 18, amorces: 18, tovexKg: 2, anfoKg: 14 } }), { trous: 18, amorces: 18, tovexKg: 2, anfoKg: 14 });
assert.equal(classifyYield(1.0, '1.2m'), null);
assert.equal(classifyYield(1.2, '1.8m'), 'faible');
```

- [ ] **Étape 2 : lancer le test** — attendu : échec.
- [ ] **Étape 3 : implémenter** les fonctions, puis dans Administration un bloc « Barres et explosifs théoriques » : tableau d'avancée par barre, seuils performant / faible par barre (vides pour les cheminées), tableau section × barre (amorces, Tovex kg, ANFO kg) avec bouton « Valeurs par défaut ». Superadmin seul en écriture, comme les seuils actuels. `theoreticalAnfo.ts` n'est PAS modifié ici (il dépend de `gabaritOfMinageRow`, adapté en tâche 3).
- [ ] **Étape 4 : test vert, `npm run lint`, `npm run build`.** Contrôle à l'écran : 9 m² / 1,8 m affiche les mêmes valeurs qu'avant la tâche.
- [ ] **Étape 5 : commit** `feat(admin): avancées, seuils et explosifs théoriques réglables par barre et section`.

### Tâche 3 : Moteur de calcul — barres et métrage prévu

**Fichiers :**
- Modifier : `src/lib/plannedMeterage.ts`
- Modifier : `src/lib/theoreticalAnfo.ts`
- Modifier : `src/lib/chantierProgress.ts` (l. ~126-137, `rowReal`)
- Modifier : `src/lib/explosifsDeviation.ts` (`gabaritOfMinageRow`)
- Créer : `scripts/meterage-test.ts`

**Interfaces :**
- Consomme : `parseBar`, `advanceOf`, `parseSection`, `theoreticalExplosives`.
- Produit :
  - `normalizeBarType` n'est PAS modifié ici (il garde sa signature jusqu'à la tâche 4). Les fichiers de cette tâche utilisent `parseBar`.
  - `type BarTotalsMap = Partial<Record<BarType, { meters: number; rounds: number }>>` et `addToBarTotals(map, bar, meters, rounds): void`
  - `plannedMeterageOf(row, settings?: AdvanceSettingsMap | null): number` — `meterage` enregistré s'il est > 0, sinon `plannedRounds × advanceOf(bar)` ; barre inconnue → 0
  - `rowReal` ne devine plus la barre à partir des mètres et compte les mètres saisis même sur une ligne ratée (règle globale)
  - `gabaritOfMinageRow` lit la section via `parseSection` (4 / 9 / 12) ; `theoreticalAnfoOfRow` utilise `theoreticalExplosives(section, bar)` et renvoie `null` quand il n'y a pas de théorique

- [ ] **Étape 1 : test qui échoue** (`scripts/meterage-test.ts`) :

```ts
assert.equal(plannedMeterageOf({ plannedRounds: 2, barType: '1.2m' }), 2.2);
assert.equal(plannedMeterageOf({ plannedRounds: 3, barType: '2.4m' }), 6.9);
assert.equal(plannedMeterageOf({ plannedRounds: 1, barType: '' }), 0);
assert.equal(plannedMeterageOf({ plannedRounds: 4, barType: '1.8m', meterage: 6.5 }), 6.5);
const m: BarTotalsMap = {}; addToBarTotals(m, '1.2m', 1.1, 1); addToBarTotals(m, '1.8m', 1.7, 1);
assert.deepEqual(m, { '1.2m': { meters: 1.1, rounds: 1 }, '1.8m': { meters: 1.7, rounds: 1 } });
// cheminée sans barre : jamais devinée en 1,8 m
assert.notEqual(rowReal({ reel: { realMeterage: 1.0, realRounds: 1, anfo: 15 } }).bar, '1.8m');
// ratée avec mètres saisis : mètres comptés
assert.equal(rowReal({ reel: { realMeterage: 1.4, realRounds: 1, volee_ratee: true, barType: '1.8m' } }).meters, 0); // révision 4 : une ratée n'a jamais de métrage
assert.equal(rowReal({ reel: { realMeterage: 1.3, realRounds: 0, anfo: 0, tovex: 0, barType: '1.8m' } }).rounds, 0); // 0 reste 0 (plus de `|| 1`)
// théorique 4 m² cheminée
assert.equal(theoreticalAnfoOfRow({ gallerySize: 4, barType: '1.2m', realRounds: 2 }), 30);
```
(adapter les noms des champs retournés par `rowReal` à ceux du code, sans changer les valeurs attendues.)
(arrondir à 2 décimales dans l'assertion si besoin, jamais dans le stockage.)

- [ ] **Étape 2 : échec constaté.**
- [ ] **Étape 3 : implémenter.** Remplacer dans ces 4 fichiers toute comparaison `=== '2.4m'` / `!== '2.4m'` par les fonctions de la tâche 1.
- [ ] **Étape 4 : tests des tâches 1 et 3 verts, `npm run lint` et `npm run build` à 0 erreur.**
- [ ] **Étape 5 : commit** `refactor(calcul): barres dynamiques, plus de repli silencieux sur 1,8 m`.

### Tâche 4 : Agrégats et analyses — par barre, par type, règle « volée »

**Fichiers (relevés par Gemini, à revérifier par `grep -rn "18\b\|24\b\|'2.4m'\|'1.8m'" src`) :**
- `src/lib/daySummaries.ts`, `sectorAggregates.ts`, `nonRealisation.ts`, `blastReview.ts`, `failedBlasts.ts`, `chantierInsights.ts`, `operationalAlerts.ts`, `consolidatedReport.ts`, `consolidatedReportPdf.ts`, `rhCalculations.ts`, `rhDossier.ts`, `rhExcelData.ts`, `rhExcelBuild.ts`, `rhDossierPrint.ts`, `certification.ts`
- `src/components/YieldByBar.tsx`, `ChantierAnalysisPremium.tsx`, `PredictiveIntelligencePremium.tsx`, `BureImiterEstPremium.tsx`, `ExcelExportButton.tsx`, `useLeaderboards.ts`, `HistoryTrends.tsx`, `components/dt/MonthlyCompare.tsx`, `components/dt/ExplosifsView.tsx`
- `src/pages/AnalyseDashboard.tsx`, `Analytics.tsx`, `DailyReport.tsx`, `ExplicationNonRealise.tsx` (l. ~119 `lowYieldLabel`), `FailedBlasts.tsx`, `TechniqueMiniere/ChantierVoleeModal.tsx`
- Oubliés de la première version (audit Gemini) : `src/components/SectorsCompare.tsx`, `GlobalRankings.tsx`, `RHDossiersPremium.tsx`, `components/dt/ExplosifsParPersonne.tsx`, `components/dt/CompareView.tsx` (plancher du curseur sous 1 m), `components/RotationHistoryMatrix.tsx` (lit `platform_settings/config`), `src/pages/Chantiers.tsx` (calculs l. ~853-1158 et fiche imprimée l. ~1752-1795), `src/pages/Production.tsx` (récapitulatif l. ~5227-5303)
- `src/lib/yieldClassification.ts` : ici seulement, `YieldBarType` devient un alias de `BarType`, `normalizeBarType` renvoie `BarType | null`, `classifyYield` = `classifyYieldOrNull`, `barLabel` réexporté depuis `operationTypes.ts` ; tous les appelants mis à jour dans cette même tâche
- Toutes les pages qui lisent `platform_settings/config` passent par `PlatformSettingsContext`
- Créer : `scripts/aggregates-test.ts`

**Interfaces :**
- Consomme : `isVolee`, `readAdvanceType`, `BarTotalsMap`, `addToBarTotals`, `classifyYield`.
- Produit : `type TypeTotals = Partial<Record<AdvanceType, { rounds: number; meters: number }>>` et `addToTypeTotals(map, type, meters, rounds)` dans `operationTypes.ts` ; partout, les champs `meters18 / meters24 / rounds18 / rounds24` sont remplacés par `byBar: BarTotalsMap` et `byType: TypeTotals`.

- [ ] **Étape 1 : test qui échoue** (`scripts/aggregates-test.ts`) sur un registre fabriqué : une volée Avancement 1,8 m (1,6 m, ANFO 30), une volée Cheminée 1,2 m (1,0 m, ANFO 15), une ligne Creusement divers réalisée sans explosif avec 1,5 m, une volée ratée saisie avec 1,0 m (comptée 0 m, révision 4). Assertions sur la fonction de `daySummaries.ts` : volées = 2 ; mètres de minage = 4,1 (les mètres saisis comptent, comme le fichier SMI) ; `byType` = Avancement {1 ; 1,6}, Avancement Cheminée {1 ; 1,0}, Creusement divers {0 ; 1,5} ; `byBar['1.2m'].rounds` = 1.
- [ ] **Étape 2 : échec constaté.**
- [ ] **Étape 3 : implémenter fichier par fichier.** Dans `nonRealisation.ts`, supprimer `Math.max(1, …)` ; `countsInYieldAverage` et le classement « rendement faible » exigent `isVolee(row)` : une ligne sans explosif n'entre jamais dans une moyenne ni dans « rendement faible ». Une barre sans seuil s'affiche neutre, jamais en rouge (`Production.tsx` ~5280, `AnalyseDashboard.tsx` ~1857). Les composants affichent une ligne par barre présente et une ligne par type présent (barres et types sans données masqués).
- [ ] **Étape 4 : ajouter au test** : `nonRealisation` ne classe pas « rendement faible » la ligne Creusement divers sans explosif ; `sectorAggregates` donne les mêmes `byBar` que `daySummaries` sur le même registre. Puis tous les scripts verts, `npm run lint` et `npm run build` à 0 erreur.
- [ ] **Étape 5 : commit** `refactor(analyses): totaux par barre et par type, règle volée unique`.

### Tâche 5 : Chantiers et répertoire

**Fichiers :**
- Modifier : `src/lib/operationTypes.ts` (interface partagée `Chantier`, `ChantierSondage`)
- Modifier : `src/pages/Chantiers.tsx` (interface l. 35-49, validation l. ~279, nom unique l. ~287-289)
- Modifier : les copies locales de `Chantier` (`ChantierAnalysisPremium.tsx`, `PredictiveIntelligencePremium.tsx`, `ExplicationNonRealise.tsx`, `ChantierVoleeModal.tsx`, `EspaceDT.tsx` `AttachementChantier`) → importer l'interface partagée
- Modifier : `firebase-blueprint.json` (schéma Chantier)
- Modifier : les interfaces partielles `chantierProgress.ts` (`ChantierPeriodLike`), `certification.ts` (`CertChantierRef`), `rhDossier.ts` (`RhChantierRef`), `boulonnageReport.ts` (`ChantierInfo`) : ajouter `section` et `advanceTypes` quand le fichier en a besoin
- Modifier : `src/pages/EspaceDT.tsx` l. ~1459 (`certChantiersDT` transmet `section` et `advanceTypes`)
- Modifier : `src/pages/TechniqueMiniere/ChantierVoleeModal.tsx` (`VoleeRecord`, en-tête 4 / 9 / 12 m²)
- Modifier : `src/lib/chantierInsights.ts` l. ~68, ~136 et jauges `Production.tsx` l. ~3881-3883, ~3998 : objectif `null` → « — », jamais 0 % ni NaN

**Interfaces produites :**
- `interface ChantierSondage { id: string; name: string; target: number | null; status: 'en_cours' | 'termine'; completedAt?: string | null }`
- `interface Chantier { …champs actuels…; advanceTypes: AdvanceType[]; section: SectionM2 | null; plannedTotalMeterage: number | null; sondages?: ChantierSondage[] }` — `galleryType` reste lu pour les anciens documents via `parseSection`
- `chantierAdvanceTypes(c: Partial<Chantier>): AdvanceType[]` — `['Avancement']` seulement si `advanceTypes` n'est pas un tableau (ancien document) ; `[]` reste `[]` (chantier de travaux annexes, révision 4)

- [ ] **Étape 1 :** formulaire de création / modification : cases des 3 types (au moins une, sinon message « Choisissez au moins un type d'avancement »), section 4 / 9 / 12 m², objectif facultatif (vide accepté), bloc « Sondages T28 » (ajouter : nom proposé 1, 2, 3…, cible en m facultative ; afficher cumul, reste, statut ; bouton « Rouvrir » pour Secrétaire, Responsable, Superadmin).
- [ ] **Étape 2 :** répertoire : badges des types, filtre par type ; carte chantier : objectif total s'il existe, puis « Avancement : n volées · x m », « Creusement divers : … », « Cheminée : … ».
- [ ] **Étape 3 : `npm run lint`, `npm run build`.** Contrôles à l'écran : chantier sans objectif enregistré ; chantier sans type refusé ; ancien chantier affiché comme « Avancement ».
- [ ] **Étape 4 : commit** `feat(chantiers): types d'avancement, section 4 m², sondages, objectif facultatif`.

### Tâche 6 : Planification — colonne « Type d'avancement »

**Fichiers :**
- Modifier : `src/pages/Planning.tsx` (`ExcelMinage` l. ~142-160, `computeExplosives` l. ~222-229, tableau Minage, impression l. ~1421)
- Modifier : `src/lib/planningPrint.ts` (`PrintMinage` : ajouter `advanceType`)
- Modifier : `src/components/ExcelExportButton.tsx` (l. ~13-32, ~470-490 : type d'avancement, section 4 / 9 / 12, 5 barres ; importer les types de lignes au lieu de les recopier)

**Interfaces :**
- Consomme : `Chantier.advanceTypes`, `allowedBars`, `advanceOf`, `theoreticalExplosives`.
- Produit : champ `advanceType: AdvanceType` sur chaque ligne de minage (planning et `plan` du registre) ; `barType: BarType`.

- [ ] **Étape 1 :** colonne « Type d'avancement » après le chantier : liste = types du chantier ; un seul type → rempli automatiquement ; plusieurs → vide jusqu'au choix. Liste des barres = `allowedBars(type)` ; changer de type vide une barre devenue interdite. Explosifs prévus et trous prévus = `theoreticalExplosives(section, barre)` × volées (`trous` → `plannedHoles`) ; `null` → cellules vides, pas de zéro inventé.
- [ ] **Étape 2 :** validation de la fiche refusée tant qu'une ligne de minage n'a pas de type, avec le nom du chantier et le poste dans le message.
- [ ] **Étape 3 :** impression : colonne type, barre via `barLabel`.
- [ ] **Étape 4 : `npm run lint`, `npm run build`.** Contrôles : chantier mono-type, chantier multi-type, cheminée 1,2 m → 1,1 m par volée.
- [ ] **Étape 5 : commit** `feat(planification): type d'avancement obligatoire et barres par type`.

### Tâche 7 : Travaux annexes — Planification

**Fichiers :**
- Modifier : `src/pages/Planning.tsx` (`ExcelBoulonnage` l. ~189, onglet 3, impression l. ~1442)
- Modifier : `src/lib/planningPrint.ts`
- Modifier : `src/components/ExcelExportButton.tsx` (feuille « BOULONNAGE » l. ~536-573 → « TRAVAUX ANNEXES », libellé et détail de chaque type)
- Modifier : `src/lib/operationTypes.ts` : `readAnnexType(raw: unknown): AnnexType` (`'Soutenement'` → `'Soutènement'`, vide → `'Boulonnage'`)

**Interfaces produites (ligne de `boulonnage[]`) :**
- `type: AnnexType` (l'ancien `'Soutenement'` est lu comme `'Soutènement'`)
- Boulonnage / Soutènement : champs actuels inchangés.
- Sondage T28 : `sondageId`, `sondageName`, `plannedMeters: number | null`.
- Trou d'ancrage : `anchorHoles: number`, `anchorBar: BarType` (défaut `1.2m`), `anchorLengthM: number | null`.
- Mise à disposition : `madObject: string` (texte libre), `plannedHours: number | null`, équipe = mineur / aide comme les autres lignes.
- Relevage et rectification : `petards: number | null`.

- [ ] **Étape 1 :** renommer l'onglet « Travaux annexes » ; choix du type en début de ligne ; champs selon le type ; impression : libellé exact du type (fin du « tout ce qui n'est pas Soutenement = Boulonnage »).
- [ ] **Étape 2 :** sondage : choix parmi les sondages du chantier, affichage « Réalisé X m / cible Y m » (ou « cible non définie ») ; si le sondage est `termine`, dialogue de confirmation exact : « Le sondage {nom} du chantier {chantier} est déclaré terminé. Êtes-vous sûr qu'il reste des travaux dans ce sondage ? » (Oui / Non, aucune trace écrite).
- [ ] **Étape 3 : `npm run lint`, `npm run build`, contrôle des 6 types à l'écran.**
- [ ] **Étape 4 : commit** `feat(planification): onglet Travaux annexes et sondages T28`.

### Tâche 8 : Registre journalier et page Travaux annexes

**Fichiers :**
- Modifier : `src/pages/Production.tsx` (`ExcelMinage` l. ~88-110, récapitulatif l. ~5234-5247, onglet 3, scellement `commitSealAndSave`)
- Modifier : `src/lib/boulonnageReport.ts`, `src/pages/Boulonnage.tsx` (filtre par `readAnnexType`, `unsealedCandidates` l. ~253-256 étendu à tous les types), `src/components/BoulonnageExcelButton.tsx`, `src/components/Layout.tsx` (libellé du menu)
- Modifier : `src/lib/rhDossier.ts` l. ~304-322, garde-fou dès cette tâche : seules les lignes `Boulonnage` et `Soutènement` comptent comme postes de boulonnage
- Créer : `src/lib/annexReport.ts`, `scripts/annex-test.ts`

**Interfaces produites (`reel` des lignes de `boulonnage[]`) :**
- Sondage : `realMeters: number`, `sondageEnd: 'perce' | 'fini' | null`.
- Trou d'ancrage : `anchorHoles`, `anchorBar`, `anchorLengthM` ; `anchorMeters = anchorHoles × anchorLengthM` (null si longueur vide).
- Mise à disposition : `done: boolean`, `hours: number | null` (heures saisissables seulement si `done`).
- Relevage et rectification : `done: boolean`, `petards: number`, `amorces: number` (pré-rempli = pétards, modifiable), `tovex: number` (kg, ≤ 0,2 × pétards, sinon message), `anfo: number` (facultatif).
- `annexTotals(registers): { sondageMeters; anchorHoles; anchorMeters; madHours; petards; amorces; tovex; anfo; bolts; grillageM2 }` dans `annexReport.ts` ; heures, pétards et explosifs de mise à disposition et relevage comptés seulement si `done === true`.

- [ ] **Étape 1 : test qui échoue** (`scripts/annex-test.ts`) : 2 sondages (18 m et 10,8 m), un ancrage 15 trous × 1 m, un relevage FAIT 3 pétards 3 amorces 0,3 kg Tovex, un boulonnage 12 boulons 6 m². Assertions : `sondageMeters` 28,8 ; `anchorMeters` 15 ; `petards` 3 ; `bolts` 12 ; `grillageM2` 6 ; et `boulonnageReport` ne compte que le boulonnage et le soutènement.
- [ ] **Étape 2 : échec constaté, puis implémenter.**
- [ ] **Étape 3 :** minage : type repris du planning, modifiable, écart plan / réel signalé comme les autres champs. Statut d'un sondage CALCULÉ, jamais écrit au scellement (évite le refus Firestore pour le rôle `direction` et le cas du descellement) : `sondageStatus(chantier, sealedRegisters): 'en_cours' | 'termine'` dans `annexReport.ts` = terminé s'il existe une ligne scellée avec `sondageEnd` non vide postérieure à `chantier.sondages[i].reopenedAt` (champ écrit par « Rouvrir » de la tâche 5, rôles autorisés sur `chantiers`). `ChantierSondage.status` de la tâche 5 devient ce calcul ; seul `reopenedAt?: string | null` est stocké.
- [ ] **Étape 4 :** page « Travaux annexes » (ex-Boulonnage) : un bloc par type (sondages par chantier et par sondage avec cumul et reste ; ancrages en trous et mètres ; mise à disposition en heures ; relevage en pétards et explosifs ; boulonnage inchangé).
- [ ] **Étape 5 : tests verts, `npm run lint`, `npm run build`, commit** `feat(registre): travaux annexes, fin de sondage au scellement`.

### Tâche 9 : Espace DT et Dossier RH

**Fichiers :**
- Modifier : `src/pages/EspaceDT.tsx` (l. ~69-82, ~1167-1199 : `saveAttachement` ajoute `totalMetrage4m2`), `src/components/dt/AttachementsView.tsx` (l. ~468), `src/lib/rhDossier.ts`, `rhExcelData.ts`, `rhExcelBuild.ts`, `rhDossierPrint.ts`, `src/lib/certification.ts` (l. ~115-124), `src/components/RHDossiersPremium.tsx`, `src/components/dt/ExplosifsParPersonne.tsx`
- Créer : `scripts/rh-annexes-test.ts` — un registre avec sondage, ancrage, mise à disposition et relevage n'augmente ni les postes de boulonnage, ni les mètres, volées ou théorique du mineur ; `sondageMeters` et `anchorHoles` isolés ; facteur `k` des explosifs inchangé pour le minage

- [ ] **Étape 1 :** Espace DT : métrage par type et par barre ; libellés de section via `parseSection` (plus de forçage `'9' | '12'`) ; explosifs : écart au théorique seulement quand `theoreticalExplosives` n'est pas `null` ; explosifs du relevage affichés dans la consommation réelle, à part.
- [ ] **Étape 2 :** Dossier RH (écran, PDF, Excel) : colonnes « Mètres de sondage T28 » et « Trous d'ancrage » à part du métrage de minage.
- [ ] **Étape 3 : `npm run lint`, `npm run build`, commit** `feat(dt-rh): analyses par type, sondage et ancrage à part`.

### Tâche 10 : Page d'import SMI (Superadmin)

**Fichiers :**
- Créer : `src/lib/smiImport/parseSmi.ts` (lecture du classeur et de l'effectif, aucune écriture)
- Créer : `src/lib/smiImport/buildDocs.ts` (transformation en documents)
- Créer : `src/lib/smiImport/referenceTotals.ts`
- Créer : `src/pages/ImportSMI.tsx` (route et menu visibles du Superadmin seul)
- Créer : `scripts/smi-import-test.ts` (lit les 4 classeurs de `docs/superpowers/reprise/` — révision 4 ; `ACTIVITE_HYDROMINES_SMI.xlsx` brut n'est jamais lu)

**Règles de transformation :** *(remplacées par « Tâche 10 — import (réécrite) » de la révision 3 et par la révision 4 : l'import ne lit que les classeurs équilibrés ; les lignes ci-dessous restent seulement pour l'historique des décisions)*
- Feuille « Base données », colonnes A à Y ; lignes du 1er juillet au 30 novembre 2026 inclus.
- Personnes : correspondance par le texte exact de la colonne D du fichier d'effectif (« Écrit dans le fichier SMI ») ; matricule, nom, prénom, fonction de ce fichier ; aucune autre personne créée.
- Chantier = ouvrage ; secteur du fichier (« Imiter EST » → « Imiter Est ») ; types = types de minage rencontrés ; section = section la plus fréquente via `parseSection` ; objectif vide ; statut ouvert ; date de début = première date.
- Opérations : Avancement / Avancement Cheminée / Creusement divers → `minage[]` ; Boulonnage, Sondage T28, Trou d'encrage → `Trou d'ancrage`, Mise à disposition, Roulvage et Réctification → `Relevage et rectification` → `boulonnage[]`.
- Ligne réalisée → registre scellé du jour, poste du fichier ; ligne de minage ratée → `volee_ratee: true`, et sa cause exacte écrite dans `non_realisation_explanations` avec l'identifiant exact de `nonRealisation.ts` (`date_poste_chantier_minage`, suffixe `__idx` si doublon), pour qu'aucune ratée importée n'apparaisse « à justifier ». `failed_blasts` n'est pas utilisée (collection abandonnée, `firestore.rules` l. ~396).
- Ratées des travaux annexes (sondage 2, mise à disposition 1, boulonnage 8) : voir questions.
- Rendement → `realMeterage` (sondage : `realMeters`) ; Long.Forée → barre ; Trous → trous ; Retard + Micro-retard → amorces selon les colonnes ; ANFO → `anfo` ; Sigma 100 → `tovex` ; Boulons, Grillage → idem.
- Corrections déjà validées : ligne 607 trous et amorces 37,5 → 37 ; ligne 1695 amorces 37,5 → 37.
- Sondages : 8 sondages sur « Traçage -440 », dans l'ordre des jours sans couper une journée : 18 ; 18 ; 12 ; 18 ; 1,3 + 10,8 ; 8,4 ; 18 ; 10,8. Cible = mètres réalisés, statut `termine`. Les lignes sans mètres sont rattachées au sondage en cours ce jour-là.
- Ancrage : nombre de trous du fichier, longueur demandée 1 m, barre de Long.Forée si saisie.
- Planifié = réalisé, à deux endroits : dans chaque `production/{D}`, `row.plan` = `row.reel` et `post.planEncadrement` = chefs du réalisé (c'est ce que lit `planPresence.ts` l. ~181-250) ; et `daily_planning_sheets/{veille}` (`planningIdForProductionDate`). Test : `detectPresenceGapsForDoc` renvoie 0 écart sur chaque registre importé.
- Chef vide → importé vide. Mois importés : ouverts.
- Valeur sans équivalent (cintre, etc.) : ignorée, listée dans l'aperçu.

**Interfaces produites :**
- `parseSmi(workbook: ArrayBuffer, effectif: ArrayBuffer): ParsedSmi` avec `rows`, `people`, `chantiers`, `sondages`, `ignored`
- `computeTotals(parsed: ParsedSmi): SmiTotals`
- `REFERENCE_TOTALS: SmiTotals` — totaux PAR MOIS et sur la période, recalculés par Claude directement sur le fichier avec les règles de la plateforme (Yahya : « l'essentiel, ce sont les totaux mensuels vrais » ; on ne cherche plus à égaler le PDF). Valeurs fixées après les réponses aux questions ; valeurs (révision 4) : minage 1 450,72 m ; sondage 115,3 m ; ANFO 38 478,5 kg ; Tovex 4 014 kg ; amorces 29 189 ; trous 34 427 (minage 30 069 + boulonnage 4 338 + ancrage 20) ; boulons 4 840 ; grillage 735,3 m² ; volées 1 163 ; ratées de minage 314 ; écarts annexes 10 ; rendements faibles 279 ; chantiers 72 ; personnes 38 ; sondages 8
- `buildDocs(parsed): { personnel; chantiers; plannings; registers; explanations }`

- [ ] **Étape 1 : test qui échoue** (`scripts/smi-import-test.ts` ; il s'arrête avec un message clair si les fichiers de `scripts/fixtures/` sont absents) : `assert.deepEqual(computeTotals(parseSmi(xlsx, effectif)), REFERENCE_TOTALS)` (comparaison des décimales à 1e-9 près) ; plus : chaque personne du fichier a un matricule ; 8 sondages dont la somme fait 115,3 ; la ligne « Roulvage et Réctification » devient `Relevage et rectification`.
- [ ] **Étape 2 : échec constaté, puis implémenter `parseSmi`, `computeTotals`, `buildDocs`.** Test vert. `buildDocs` relu : ses totaux recalculés avec les fonctions de la plateforme (tâches 3, 4, 8) égalent aussi `REFERENCE_TOTALS`.
- [ ] **Étape 3 : page `ImportSMI.tsx`, quatre boutons dans l'ordre, chacun bloqué tant que le précédent n'est pas réussi :**
  1. « Sauvegarder » : compte d'abord les documents (requêtes de comptage), affiche séparément données et journaux, refuse au-delà de 40 000 lectures (marge pour l'aperçu, le contrôle final et les autres utilisateurs du jour). `production_history` n'est ni lue ni supprimée (aucune règle Firestore : lecture refusée, et collection abandonnée selon `daySummaries.ts:7`), puis télécharge `sauvegarde_SMI_AAAA-MM-JJ_HHhMM.json` et affiche le nombre de documents par collection.
  2. « Aperçu » : dépôt des deux fichiers, tableau des totaux face à `REFERENCE_TOTALS` (vert si égal, rouge sinon), liste des valeurs ignorées. Import impossible si un seul total est rouge.
  3. « Vider les données » : avant tout, contrôle bloquant et affiché : demandes `approval_requests` en attente (à traiter d'abord), attachements signés de juillet à novembre 2026 (signature à annuler d'abord dans l'Espace DT), contenu de `settings/closures` (affiché, non modifié). Puis confirmation tapée (« VIDER ») ; supprime seulement `production`, `daily_planning_sheets`, les `modification_requests` lus par `collectionGroup`, `planning`, `chantiers`, `personnel`, `attachements` non signés, `non_realisation_explanations`, `failed_blasts`, `rotations_drafts`, `rotations_history`, `modification_requests`, `maintenance`, `stocks` ; garde les journaux et collections protégées ; affiche ce qui reste (ex. attachements signés) et s'arrête si une collection de données n'est pas vide.
  4. « Importer » : refusé si la base n'est pas vide ; écrit par lots de 400 ; lit d'abord les `production_seals` existants (identifiant `getDocId('SMI', date)`) et ne met dans un lot que ceux qui n'existent pas ; à la fin, relit la base et compare à l'aperçu : « 0 écart » ou la liste exacte des écarts.
- [ ] **Étape 4 : `npm run lint`, `npm run build`.** Essai complet sur un projet Firebase de test si Yahya en a un ; sinon, essai des étapes 1 et 2 seulement sur la vraie base, et étapes 3-4 lancées par Yahya lui-même après relecture du code par Claude.
- [ ] **Étape 5 : commit** `feat(import): reprise du fichier SMI avec sauvegarde, aperçu et contrôle`.

### Tâche 11 (après l'import) : Sondage dans les attachements et la fiabilité

**Fichiers :** `src/components/dt/AttachementsView.tsx`, `src/pages/EspaceDT.tsx`, `src/lib/certification.ts`

- [ ] **Étape 1 :** dans l'attachement du mois, une saisie géomètre « mètres de sondage T28 » par chantier, à part du métrage de minage ; dans la fiabilité, comparaison déclaré / géomètre du sondage sur la même règle que le minage (période de clôture, case vide = non mesuré).
- [ ] **Étape 2 :** à détailler avec Yahya avant de coder (étape par étape, comme il l'a demandé).

---

## Choix faits par Claude (à confirmer ou corriger par Yahya / Gemini)

1. Explosifs théoriques rangés par **section × barre** (et non par type d'avancement), parce que la charge dépend physiquement de la section et de la longueur forée ; le type ne change pas la charge à section et barre égales.
2. `Relevage et rectification` : une seule opération, comme dans le fichier SMI.
3. Tovex du relevage plafonné à 0,2 kg par pétard (2 cartouches de 100 g) : message d'avertissement au-delà, pas de blocage.
4. Les lignes de sondage sans mètres sont rattachées au sondage en cours ce jour-là.

## Décisions de Yahya sur les données (3 décembre, 13 h 44)

- Totaux de référence : ceux de la plateforme recalculés sur le fichier, par mois ; le PDF ne sert plus de référence.
- Trous d'ancrage : réalisés. Boulonnage sans statut (lignes 1370, 1408) : réalisés.
- Avancement sans données (lignes 1068, 1080, 1092, « 570 Bassin ») : non importés (choix de Claude laissé par Yahya) : ni statut, ni mètres, ni explosifs.
- Ratées avec rendement (605, 660, 664) : mètres gardés, minage 1 449,52 m.
- Les « Choix faits par Claude » sont validés.

## Questions ouvertes (avant la tâche 4 pour Q-E, avant la tâche 8 pour Q-A à Q-C, avant la tâche 9 pour Q-D)

- Q-A. Boulonnage : le fichier donne aussi, sur des lignes de boulonnage, 4 438 trous, 100 amorces, 175 kg d'ANFO, 17,5 kg de Sigma (5 lignes) et 8 ratées. La ligne de boulonnage de la plateforme n'a ni trous, ni explosifs, ni statut raté.
- Q-B. Ligne 1713 (23 novembre, « Projet recoupe vers niches de recherche niv -570 ») : Boulonnage réalisé avec 1,2 m de rendement, 28 trous, barre 1,8 m, aucun boulon.
- Q-C. Grillage : total 735,3 m², avec des décimales ; la plateforme n'accepte que des entiers.
- Q-D. Explosifs du relevage (et du boulonnage s'il en garde) dans le facteur de certification `k` (`certification.ts`).
- Q-E. Trous prévus pour une volée de 4 m² (16 = nombre d'amorces ?) et un champ « Trous » réglable dans Administration.


## Décisions du 3 décembre après-midi (remplacent tout texte contraire ci-dessus)

- **Données à importer.** La tâche 10 importe la feuille « Données équilibrées » (1 786 lignes) telle quelle : les règles de transformation y sont déjà appliquées, il n'y a plus d'éclatement ni de correction dans le code. `REFERENCE_TOTALS` = feuille « Totaux par mois » : 8 totaux × 5 mois + période, écart 0 avec le fichier SMI.
- **Boulonnage.** Jamais d'explosif. Boulons planifiés / réalisés seulement. FAIT s'il y a au moins un boulon, sinon NON FAIT avec une ligne dans Explications. Les trous des boulons restent stockés sur la ligne (champ `trous`) pour l'équilibre du total des trous, affichés à part.
- **Soutènement.** Grillage seul ; la décimale 1,3 m² de la ligne 294 est autorisée.
- **Chantiers.** 72 chantiers (feuille par secteur dans `Chantiers_SMI_par_secteur.xlsx`). Les 8 lignes sans ouvrage du fichier sont attribuées par Yahya (colonne « Ouvrage » déjà remplie) : il n'existe aucun chantier « sans ouvrage ». Type d'avancement obligatoire seulement si le chantier fait du minage ; les 6 chantiers de travaux annexes seulement n'en ont pas.
- **Sections, par LIGNE de minage (et non par chantier) :** Avancement et Avancement Cheminée = section saisie (4, 9 ou 12 m²) ; Creusement divers (DF, déflincage) = section saisie 9 ou 12 m² (12 m² pour toutes les lignes importées) ; travaux annexes = pas de section. Le chantier garde une section par défaut qui préremplit la ligne. Un même chantier peut avoir des lignes à 9 m² (avancement) et à 12 m² (DF).
- **Explosifs théoriques : clé = type d'avancement × section × barre** (et non plus section × barre), tous réglables dans Administration. Valeurs par défaut :
  - Avancement 9 / 12 m² à 1,8 / 2,4 m : calcul actuel de `explosifsCalc.ts` ;
  - Avancement Cheminée 4 m² (0,8 / 1,2 / 1,6 m) : 16 trous, 16 amorces, 1,5 kg de Tovex, 15 kg d'ANFO ;
  - Creusement divers (9 ou 12 m²) : 20 trous, 19 chargés, 19 amorces, 2,3 kg de Tovex, 13,6 kg d'ANFO à 1,8 m et 24,0 kg à 2,4 m (valeurs du 9 m² baissées, à ajuster par Yahya).
  `explosivesKey(type, section, bar)` remplace `explosivesKey(section, bar)` ; tests de la tâche 2 adaptés (même valeurs pour la cheminée 4 m²).
- **Cheminée et creusement divers.** Ils restent dans le minage (métrage).
- **Volées ratées.** Les 324 lignes de `Volees_ratees_SMI_juillet-novembre_2026.xlsx` sont importées : 315 avec leur explication (identifiant de `nonRealisation.ts`), visibles dans Explications et Volées ratées ; les 9 sans cause, non expliquées, chacune dans son mois. Les NON FAIT des travaux annexes (7 boulonnages, 1 mise à disposition) ont aussi leur explication. **Une explication non justifiée reste affichée « à justifier » quel que soit l'âge de son mois** : à vérifier dans `ExplicationNonRealise.tsx` et le badge de `Layout.tsx` (aucun filtre de période sur les non justifiées).
- **Ligne 1068.** Réalisé, 24 détonateurs, sans explosif : pas une volée.
- **Métrage par secteur.** Chaque page qui donne un métrage par secteur (Chantiers, Espace DT, Analyse, rapports) affiche : mètres de minage, mètres de sondage T28, et leur total. Ce total = rendement total du fichier SMI pour ce secteur et ce mois, à l'identique (feuille « Totaux par secteur »). Exemple Imiter Est, période : minage 546,6 m + sondage 115,3 m = 661,9 m, comme le fichier. Seul écart de répartition : +1,2 m de minage en novembre à Imiter Est (ligne 1713, boulonnage devenu avancement), sans changement du total.


## Révision 3 — après l'audit Gemini v2 (`AUDITS/AUDIT_plan_v2_et_reprise.md`) : remplace tout texte contraire

**Tâche 1 — `operationTypes.ts`**
- `parseBar` : `0`, `1.5`, vide → `null` (barre inconnue, jamais devinée) ; `1.6` → `'1.6m'`.
- Ajouter `readAnnexType`, et `SectionM2 = 4 | 9 | 12` utilisé partout où il y a aujourd'hui `9 | 12` (`Planning.tsx:150`, `Production.tsx`, `ExcelExportButton.tsx`).
- `isVolee` inchangé (ANFO ou Tovex). Une ligne réalisée avec des mètres mais sans explosif (16 lignes, 22,36 m) : mètres comptés, `realRounds = 0`, hors moyenne de rendement ; tout calcul « mètres ÷ volées » est protégé contre la division par 0.

**Tâche 2 — explosifs théoriques : clé `type × section × barre` dans TOUTES les tâches**
- `TheoreticalExplosives` = `{ trous, amorces, tovexKg, anfoKg }` ; `explosivesKey(type: AdvanceType, section: SectionM2, bar: BarType)` ; `defaultTheoreticalExplosives(type, section, bar)` ; `theoreticalExplosives(type, section, bar, settings?)`. Défauts : voir « Décisions du 3 décembre après-midi ». Les tests de la tâche 2 passent le type (`'Avancement Cheminée', 4, '1.2m'`, `'Creusement divers', 12, '2.4m'` → `{ trous: 20, amorces: 19, tovexKg: 2.3, anfoKg: 24.0 }`).
- Tâches 3 (`theoreticalAnfoOfRow`, `gabaritOfMinageRow`), 6 (`computeExplosives`, `plannedHoles` = `trous × volées`) et 8 (`Production.tsx:2613` `unadjustedRowsCount`) appellent cette fonction à 3 dimensions. `explosifsCalc.ts` ne sert plus qu'à produire les valeurs par défaut de l'Avancement 9 / 12 m².
- Les 8 écrans qui lisent `platform_settings/config` directement (`EspaceDT.tsx:628`, `Chantiers.tsx:425`, `Analytics.tsx:95`, `Planning.tsx:1006`, `Production.tsx:1394`, `FailedBlasts.tsx:214`, `DailyReport.tsx:203`, `RotationHistoryMatrix.tsx:48`) passent par `PlatformSettingsContext` en tâche 4.

**Tâche 4 — fichiers ajoutés** : `src/lib/rhCalculations.ts`, `src/lib/consolidatedReportPdf.ts` (l. ~349 : plus de `|| 12`, section vide affichée « — »), `src/lib/failedBlasts.ts` (l. ~184) et `src/lib/nonRealisation.ts` (l. ~106) : une ratée a 0 m partout (révision 4 ; l'ancienne règle « mètres gardés sur une ratée » est retirée).

**Tâche 5 — chantiers**
- `advanceTypes` facultatif : `[]` autorisé pour un chantier de travaux annexes seulement ; obligatoire (≥ 1) dès que le chantier a du minage. Les listes de chantiers de l'onglet Minage (Planification, Registre) n'affichent que les chantiers avec au moins un type.
- `plannedTotalMeterage` vide ou 0 : enregistrement, modification et clôture toujours possibles (`Chantiers.tsx:279` assoupli).
- `ChantierSondage = { id, name, target: number | null, reopenedAt?: string | null }` (le statut est calculé, tâche 8).
- Section par ligne : `EspaceDT.tsx:1194-1199` et `AttachementsView.tsx` calculent les mètres par section à partir des lignes de minage (4 / 9 / 12 m² / « sans section »), jamais depuis `chantier.galleryType`.

**Tâche 7-8 — travaux annexes**
- Ligne `boulonnage[]` : ajout de `realHoles` (trous des boulons, affichés à part, jamais dans les trous de minage) et du statut calculé FAIT / NON FAIT (boulons > 0) ; sondage : `volee_ratee` possible (2 ratées) ; mise à disposition / relevage : `done`.
- Grillage : décimales au dixième dans `Production.tsx` (~2409, ~5661 `step`), `Planning.tsx` (~1924), `Boulonnage.tsx` (~83 `whole`), `boulonnageReport.ts` (~116, ~233, format Excel `0.0`). Les boulons restent entiers.

**Explications et volées ratées (nouvelle étape de la tâche 8)**
- `nonRealisation.ts` : nouvelle `detectAnnexGapsForDoc(doc)` (boulonnage NON FAIT, mise à disposition NON FAIT, sondage raté), identifiants `${date}_${poste}_${chantierId}_annexe_${type}` (suffixe `__idx` si doublon), affichée dans Explications et comptée dans le badge de `Layout.tsx`.
- Tout écart non justifié reste visible et compté, quel que soit son mois : `Layout.tsx` (~431-462) et `ExplicationNonRealise.tsx` (~183, ~193, ~451) ajoutent une file « En attente, tous mois ».
- Test : `scripts/explanations-test.ts` — registre de septembre avec une ratée sans explication et un boulonnage NON FAIT → 2 écarts « à justifier » visibles depuis décembre.

**Tâche 10 — import (réécrite)**
- Lit uniquement `docs/superpowers/reprise/` : feuille « Données équilibrées », `Chantiers_SMI_par_secteur.xlsx`, `Effectif_SMI_38_personnes.xlsx`, `Volees_ratees_SMI_juillet-novembre_2026.xlsx`. Aucune transformation du fichier SMI brut dans le code : les règles de la première version de la tâche 10 sont déjà appliquées dans ces fichiers.
- Explications : identifiants calculés en appelant `detectMinageGapsForDoc` / `detectAnnexGapsForDoc` sur chaque registre construit (jamais recalculés à la main) ; aucun document pour les 9 ratées sans cause.
- Sondages : créer les 8 sondages de « Traçage -440 » (nom 1 à 8, cible = mètres réalisés) ; chaque ligne est liée par sa colonne « Sondage n° » (les ratées 456 et 465 → sondage 1). Colonne « Fin du sondage » = « Fini » → `reel.sondageEnd = 'fini'` (8 lignes : 485, 493, 511, 524, 763, 802, 848, 860) ; vide → `null`.
- `sectorChefs` : un chef présent n'est jamais écrasé par une ligne sans chef du même poste et secteur.
- Contrôle final : 8 totaux × 5 mois, par secteur et par personne (feuilles « Totaux par mois », « Totaux par secteur », « Mineurs et aides »), écart 0.
- Test supplémentaire : `detectPresenceGapsForDoc` = 0 écart sur chaque registre importé (`scripts/smi-import-test.ts`).

## Décisions de Yahya — 3 décembre, 15 h 33 (remplacent tout texte contraire)

- **Travaux annexes : liste déroulante réglable dans Administration.** Valeurs de départ : Boulonnage, Soutènement (avec grillage), Trou d'ancrage, Mise à disposition, Sondage T28, Relevage et rectification. Yahya peut en ajouter dans les réglages. Les 6 types de départ gardent leurs champs propres (tâches 7-8) ; un type ajouté en réglage a les champs communs (équipe, FAIT / NON FAIT, heures, remarque). `ANNEX_TYPES` devient la liste par défaut, lue dans `settings/platform.annexTypes`.
- **Clôtures** de juillet à novembre 2026 : dernier jour du mois calendaire (les totaux mensuels restent ceux du fichier). Les mois importés restent ouverts tant que Yahya ne les clôture pas.
- **Sections et barres manquantes** : reprises dans les données équilibrées (section ou barre unique du même chantier) ; 8 lignes de cheminée restent sans section.
- **Rendements faibles des 5 mois** : l'import crée l'explication « Non expliqué dans le fichier de suivi Google Sheets » pour chaque écart « rendement faible » détecté par `detectMinageGapsForDoc` avec les seuils d'Administration au moment de l'import : **279** (révision 5), seuils 1,3 m / 1,9 m.
- **Justifier une ratée encore « à justifier » dans un mois clôturé : autorisé** (exception à la règle « explications d'un mois clôturé non modifiables », seulement pour un écart en attente ; une explication déjà saisie reste verrouillée).
- **Causes des ratées** : liste réorganisée, réglable dans Administration (voir la question de la cause « Air Comprimé »). Libellés : Faible air comprimé, Absence d'air comprimé, Panne d'engin, Panne perforateur, Absence (personnel), Outillage de foration, Eau de foration, Coupure électrique, Intempéries (crue d'oued / pluie), Préparation de chantier, Purge, Retard de descente — panne skip, Retard de descente, Retard de descente — grève SMI, Retard du tir de carrière SMI, Barre conique cassée, Taillant cassé, Autre.
- **Amorces : un seul champ, « Amorces » (29 189).** La colonne « Retard » du fichier est corrigée dans les données équilibrées pour égaler « Amorces » ; pas de champ « amorces directes ».
- **Volées ratées : jamais de métrage.** Les 3,8 m des lignes 605, 660 et 664 sont déjà reportés dans les données équilibrées sur des volées réalisées du même chantier et du même mois ; la règle « métrage = rendement saisi quel que soit le statut » est retirée : une ratée importée a 0 m.
- **Causes** : « Air Comprimé » → « Faible air comprimé » ; « Retard descente (Hydromines) » → « Retard de descente ».

## Révision 4 — après l'audit Gemini sur la v3 (`AUDITS/AUDIT_plan_v2_et_reprise.md`, 3 décembre 16 h) : remplace tout texte contraire

Chaque point a été vérifié dans le code et dans les classeurs avant d'être retenu.

**Classeurs de reprise (déjà corrigés, rien à faire dans le code)**
- exceljs 4.4.0 plantait sur les 4 classeurs (`reading 'anchors'`). Cause réelle : le dessin du logo écrit par openpyxl n'a pas le préfixe `xdr:` que lit exceljs (les chemins absolus `/xl/...` ne suffisaient pas à l'expliquer). Corrigé dans `officialiser.py` : préfixe `xdr:` et liens relatifs. Vérifié : exceljs lit 1 785 lignes, rendement 1 566,02, amorces 29 189, logo présent.
- Ligne 30 (boulonnage FAIT, 5 boulons) : la cause « Faible air comprimé » est retirée. Plus aucune ligne FAIT ou Réalisé n'a de cause.
- Rendements faibles : **279** lignes depuis la révision 5 (278 en barre 1,8 m ≤ 1,3 m, dont la ligne 940 ; 1 en barre 2,4 m ≤ 1,9 m), toutes des volées. Les 5 lignes à 1,3 m sans explosif (56, 569, 832, 845, 1015) ne sont pas des volées : pas d'explication.
- Feuille « Totaux par secteur » remise dans le classeur des données et produite par `chantiers_mois.py` : 0 écart, 3 secteurs × 7 totaux × 5 mois.
- Effectif : les notes « À vérifier » remplacées par la décision de Yahya (corrigé / gardé tel quel).

**Tâche 1**
- `allowedBars` : remplacé par la révision 5 (barres par type, réglables). Sans théorique réglé pour une combinaison, `theoreticalExplosives` renvoie `null` : pas de contrôle d'écart, pas d'erreur.
- `chantierAdvanceTypes` : voir sa ligne corrigée.
- `SectionM2 | null` partout où une section est lue ou saisie (`Planning.tsx:150`, `Production.tsx`, `ExcelExportButton.tsx`). `gabaritOfMinageRow` (`explosifsDeviation.ts:43`) : une ligne avec `gallerySize: null` reste sans section, sans reprendre celle du chantier.

**Tâche 2**
- Admin : seuils « Faible » réglables (déjà) ; liste des causes des ratées réglable (`settings/platform.failureCauses`, valeurs de départ = liste du 15 h 33 corrigée) ; liste des travaux annexes réglable (`settings/platform.annexTypes`, 6 types de départ, ajout d'un type avec nom seul).
- `readAnnexType(row, annexTypes)` garde tel quel un type présent dans `annexTypes` ; repli `'Boulonnage'` seulement pour une ligne ancienne sans type. Test : `readAnnexType({ reel: { type: 'Nettoyage radier' } }, [...ANNEX_TYPES, 'Nettoyage radier'])` → `'Nettoyage radier'`.

**Tâche 4 — correctifs de lecture**
- `chantierProgress.ts:136` : `realRounds` lu tel quel (`0` reste `0`) ; repli `1` seulement si le champ est absent ET `isVolee(row)`. Test : voir la ligne ajoutée au test de `rowReal`.
- `blastReview.ts:57` : toutes les lignes de minage réalisées comptent dans les mètres et les amorces ; `rounds += 1` seulement si `isVolee(row)`. Test (`scripts/aggregates-test.ts`) : une ligne réalisée sans explosif de 1,3 m → mètres +1,3, tirs +0. Objectif : l'onglet Tirs et le PDF mensuel de l'Espace DT affichent 1 450,72 m et 1 163 volées, comme « Totaux par mois ».
- `nonRealisation.ts:114` `evaluateMinageRow` : une ligne qui n'est pas une volée (`!isVolee`) n'est jamais un « rendement faible ».

**Tâche 8 — Explications**
- `ExplicationNonRealise.tsx:342` `isLocked(gap)` = mois clôturé ET explication déjà enregistrée ; un écart en attente reste justifiable.
- `ExplicationNonRealise.tsx:385` : `activity` et `activityLabel` viennent de l'écart (`'minage'` ou `'travaux_annexes'`) ; causes lues dans `settings/platform.failureCauses`.
- Page « Volées ratées » : 314 ratées de minage seulement. Les 2 sondages ratés, les 7 boulonnages NON FAIT et la mise à disposition NON FAIT sont dans Explications (filtre « Travaux annexes »), comme la colonne « Page de la plateforme » du classeur des ratées.
- Badge « à justifier » tous mois, sans lire tous les registres à chaque connexion (quota Spark) : `Layout.tsx` écoute le mois en cours et le mois précédent (comme aujourd'hui, deux périodes) et lit un seul document, `settings/explanation_backlog` = `{ 'AAAA-MM': nombre }`, pour les mois plus anciens. Ce document est écrit par l'import et par `ExplicationNonRealise.tsx` (scan « tous mois » et après chaque enregistrement). Règle Firestore ajoutée : `match /settings/explanation_backlog { allow write: if hasRole(['admin','responsible','secretary']); }` (à publier avec les autres règles).

**Tâche 10**
- Nom du champ des mètres de sondage : `reel.realMeters` (tâche 8, l. 271) ; minage : `reel.realMeterage`. Pas de troisième nom.
- Explications créées seulement pour les écarts renvoyés par `detectMinageGapsForDoc` / `detectAnnexGapsForDoc` : 314 ratées de minage avec cause sauf 9 → 305 ; 10 écarts annexes avec cause ; 279 rendements faibles (révision 5). Colonne « Cause » lue seulement si le statut est « Raté » ou « NON FAIT ».
- Avant d'importer, l'aperçu lit les seuils « Faible » d'Administration et bloque l'import s'ils ne sont pas 1,3 m / 1,9 m (bouton « Régler à 1,3 / 1,9 »), sinon les 278 explications ne correspondraient à aucun écart détecté.
- `parseSmi` est testé sur les 4 vrais classeurs avec exceljs (`scripts/smi-import-test.ts`) : la lecture ne doit pas planter (régression du logo).
- Résultat attendu après import, vérifié page par page : Production / Chantiers / Analyse 1 450,72 m minage et 1 163 volées ; Travaux annexes 115,3 m sondage, 4 840 boulons, 735,3 m² ; Volées ratées 314 ; Explications : 9 ratées + 0 annexe à justifier ; secteurs 385,7 / 518,42 / 661,9 m.

**Décision de Yahya (16 h 22)** : Cheminée 1337 (7 lignes) et 1183 Cheminée (1 ligne) passent en « Avancement Cheminée » dans les données équilibrées (159 modifications, chacune justifiée). Totaux identiques. Opérations : Avancement 1 343, Avancement Cheminée 21, Creusement divers 143. Ratées de minage : 298 Avancement + 2 Avancement Cheminée + 14 Creusement divers = 314.

## Révision 5 — décisions de Yahya, 3 décembre 16 h 33 (remplacent tout texte contraire)

- **Cheminée : barre 1,2 m par défaut, jamais 1,8 m ni 2,4 m.** Les 2 ratées de Cheminée 1337 (520, 533) saisies en 1,8 m sont corrigées en 1,2 m dans les données équilibrées (faute de saisie ; 161 modifications ; aucun total touché).
- **Barres par type** : voir `DEFAULT_BARS_BY_TYPE`, `allowedBars`, `defaultBar` (tâche 1).
- **Tâche 2 — Administration** : bloc « Barres par type d'avancement » écrit dans `settings/platform.barsByType` : pour chaque type, cases à cocher parmi `ALL_BARS` (1,8 et 2,4 m non proposées pour la cheminée), ordre = barre par défaut d'abord. Avancée et explosifs théoriques réglables pour chaque barre cochée. Seuils de rendement de la cheminée facultatifs (vides = pas de « rendement faible » pour la cheminée).
- **Tâche 6 — Planification (et tâche 8, Registre)** : quand le type est « Avancement Cheminée », la barre se remplit avec `defaultBar` (1,2 m) ; la liste de la barre propose seulement `allowedBars(type, settings.barsByType)` (1,2 m, puis 1,6 m et 0,8 m). Changer de type remet la barre par défaut du nouveau type si l'ancienne barre n'est pas dans sa liste. Une barre déjà enregistrée hors liste (ligne importée) reste affichée et n'est jamais effacée à l'ouverture.
- **Brettelle RB158 = Avancement Cheminée** (décision 16 h 39) : 1546, 1560 et 1100 passent en « Avancement Cheminée » ; 1100 (ratée) passe de 1,8 m à 1,2 m.
- **Un avancement n'a jamais de barre de 0,8, 1,2 ou 1,6 m** : 832 (Traçage -440) et 940 (Recoupe vers cheminée RB159, qui reste « Avancement ») passent à 1,8 m. La ligne 940 (1,0 m) devient un rendement faible : 279 explications importées.
- Données équilibrées après la révision 5 : Avancement 1 340 lignes (1,8 m : 1 339 ; 2,4 m : 1), Avancement Cheminée 24 (1,2 m : 23 ; 1,6 m : 1), Creusement divers 143 (2,4 m : 79 ; 1,8 m : 64). Ratées de minage : 297 + 3 + 14 = 314. 167 modifications. Totaux identiques.

## Révision 6 — tâche 2 découpée en 2A (logique) et 2B (réglages et écran Administration) : remplace la tâche 2 d'origine

Raison : une seule responsabilité par prompt (logique de calcul d'un côté, écran de l'autre). La tâche 1 est validée (test, lint, build relus par Claude le 3 décembre, 16 h 50).

**Tâche 2A — logique (fichiers : `src/lib/operationTypes.ts`, `src/lib/yieldClassification.ts` — ajouts seulement —, `scripts/operation-types-test.ts`)**
- `TheoreticalExplosives = { trous; amorces; tovexKg; anfoKg }` ; `TheoreticalExplosivesMap = Record<string, TheoreticalExplosives>` ; `explosivesKey(type, section, bar)` → `'Avancement Cheminée|4|1.2m'`.
- `defaultTheoreticalExplosives(type, section, bar)` : Avancement 9 / 12 m² × 1,8 / 2,4 m = `getExplosifsData` (`trous` = `totalHoles`, `amorces`, `tovexKg` = `tovexKgTotal`, `anfoKg` = `anfoKgTotal`) → 9 m² : 28 / 27 / 3,1 / 19,4 (1,8 m) et 34 (2,4 m) ; 12 m² : 38 / 35 / 4,1 / 25,1 (1,8 m) et 44,1 (2,4 m). Avancement Cheminée 4 m² × 0,8 / 1,2 / 1,6 m = 16 / 16 / 1,5 / 15. Creusement divers 9 / 12 m² = 20 / 19 / 2,3 / 13,6 (1,8 m) et 24 (2,4 m). Toute autre combinaison : `null`.
- `theoreticalExplosives(type, section | null, bar | null, settings?)` : `undefined` = réglage vivant ; `null` = défauts seuls ; valeur réglée valide (4 nombres finis ≥ 0) sinon défaut ; section ou barre `null` → `null`.
- Réglages vivants (modèle de `setYieldThresholds`) : `setTheoreticalExplosives`, `setAdvances`, `setBarsByType` ; `advanceOf(bar, settings?)` et `allowedBars(type, barsByType?)` lisent le réglage vivant quand le 2ᵉ paramètre est `undefined`.
- `toAdvanceSettingsMap(settingsPlatform, platformConfig)` : `settings/platform.advances` prioritaire, repli `platform_settings/config.advance_18m / advance_24m` pour 1,8 / 2,4 m ; valeurs ≤ 0 ou non numériques ignorées.
- `DEFAULT_FAILURE_CAUSES` (18 libellés, ordre de la décision 15 h 33 corrigée : « Retard de descente » sans suffixe) ; `failureCausesOf(settings)` (liste réglée nettoyée, sinon défaut) ; `annexTypesOf(settings)` (`ANNEX_TYPES` + types ajoutés, sans doublon).
- `yieldClassification.ts` : `setYieldThresholdsByBar` (barres 0,8 / 1,2 / 1,6 m seulement ; 1,8 / 2,4 m restent gérées par `setYieldThresholds`), `yieldThresholdOf(bar)`, `classifyYieldOrNull(meters, bar)` (`null` = pas de seuil = affichage neutre). `YIELD_THRESHOLDS`, `classifyYield`, `normalizeBarType` NE changent PAS (bascule des appelants en tâche 4).
- Test : contenu complet fourni dans le prompt de la tâche 2A (validé par Claude sur un brouillon : test vert, `tsc` 0 erreur).

**Tâche 2B — réglages et Administration (après relecture de 2A)** : `PlatformSettingsContext` appelle les setters de 2A et `setYieldThresholdsByBar` à chaque lecture de `settings/platform`, lit aussi `platform_settings/config` pour le repli des avancées ; Administration (Superadmin seul) : barres par type, avancée par barre, seuils par barre (cheminée facultatifs), explosifs théoriques type × section × barre avec « Valeurs par défaut », causes des ratées, travaux annexes (ajout seulement) ; écrit 1,8 / 2,4 m aussi dans `platform_settings/config`.

## Révision 7 — tâches 6 à 10 codées et testées par Claude (3 décembre, soir)

**Fait**
- Tâche 6 (Planification, minage) : colonne « Type d'avancement » (types du chantier, rempli s'il n'y en a qu'un, obligatoire à l'enregistrement avec poste et chantier dans le message) ; seuls les chantiers ayant un type apparaissent ; section 4 / 9 / 12 m² ou vide ; barres de `allowedBars(type)` (cheminée : 1,2 m par défaut) ; une barre hors liste reste affichée ; explosifs = théorique × volées, cases vides sans théorique ; métrage = volées × `advanceOf` ; impression, export Excel, collection `planning` et historique des modifications avec le type.
- Tâche 7 (Planification, travaux annexes) : types de `annexTypesOf(settings)` ; champs par type (`lib/annexPlanRow.ts`, `components/planning/AnnexDetailCell.tsx`) ; sondage choisi parmi ceux du chantier, avec la confirmation « Le sondage {nom} du chantier {chantier} est déclaré terminé… » ; impression et export Excel avec le détail.
- Tâche 8 (Registre, Travaux annexes, Explications, badge) : type / section / barre sur chaque ligne de minage ; théorique de l'Administration ; récapitulatif par barre (`YieldByBar`) ; travaux annexes par type (`components/registre/AnnexRealCell.tsx`) ; FAIT écrit au scellement (`lib/annexRegisterRow.ts`) ; scellement refusé sans « Fait / Non fait » ni sondage choisi ; page « Travaux annexes » (boulonnage et soutènement + un bloc par autre type ; grillage au dixième, rapport Excel compris) ; Explications : écarts annexes, causes de `settings/platform.failureCauses`, `activity` selon l'écart, écart à justifier ouvert même dans un mois clôturé, bandeau de l'arriéré ; badge : mois en cours + mois précédent + arriéré des mois plus anciens.
- Tâche 9 (Espace DT) : attachement enregistré avec la section du chantier (4, 9, 12 ou sans section, jamais forcée) ; rapport mensuel : sondage T28 par secteur et total « forage + sondage ».
- Tâche 10 : page `ImportSMI.tsx` (menu « Import SMI », Superadmin seul) ; règle Firestore `settings/explanation_backlog`.

**Constats dans les données (vérifiés par le test, rien n'a été inventé)**
- FAIT d'un boulonnage ou d'un soutènement = au moins un boulon OU du grillage (2 soutènements du fichier sont faits en grillage seul, 0 boulon) ; règle vérifiée sur les 260 lignes.
- 97 lignes « Boulonnage » ont du grillage : le grillage est donc saisissable sur le boulonnage aussi (avertissement seulement pour un soutènement sans grillage).
- Grillage au dixième (ex. 1,3 m²) : l'ancien rapport arrondissait à l'entier, il aurait faussé le total de 735,3 m².
- 8 lignes de cheminée (1337 et 1183) n'ont pas de section dans le fichier : elles restent sans section.
- Arriéré compté par mois calendaire (`2026-09` : 9) et diminué d'un à chaque écart traité.

**Test de bout en bout (`scripts/smi-import-test.ts`)** : 427 contrôles à 0 écart, plus : fiches de planification (type, section, barre permise, explosifs jamais recalculés), re-scellement neutre des travaux annexes, rapport Excel du boulonnage = fichier par mois, documents acceptés par Firestore (ni NaN, ni tableau dans un tableau, < 1 Mo) et contrôle identique après aller-retour.

**Non testé ici** : l'émulateur Firestore n'a pas pu être téléchargé (réseau) ; les étapes 3 et 4 de la page d'import et la règle de l'arriéré seront essayées par Yahya sur la vraie base, après la sauvegarde.

**Décisions de Yahya (3 décembre, 18 h 41) et suite**
- Volées ratées avec explosifs (lignes 1179 et 1488, la charge d'une volée complète) : **gardées telles quelles** (explosif réellement consommé ; aucun total, même par personne, ne change). Le Registre garde sa règle « V.R = explosifs à 0 » pour une nouvelle saisie.
- Tâche 11 faite : Espace DT, onglet Attachements et rapport PDF du mois : tableau « Sondages T28 » (chantier, sondage n°, planifié, réalisé, total du mois). Import : mètres planifiés d'un sondage = mètres réalisés (un sondage raté : 0). Test : réalisé = fichier chaque mois, 8 sondages, 115,3 m.
- Vérification renforcée (types React ajoutés le temps du contrôle) : correction d'un plantage du formulaire « Nouveau chantier » (remise à zéro sans section ni types) ; le Registre exige le type d'avancement au scellement ; rendu des nouveaux composants contrôlé pour chaque type de travail annexe.

## Révision 8 — planifié du minage, sondages sans planifié, import essayé de bout en bout (3 décembre, soir)

**Décisions de Yahya (19 h 33 et 19 h 58)**
- Planifié ≠ réalisé. Planifié du minage = volées prévues × avancée de la barre (Administration ; barre − 0,1 m par défaut). Import : chaque ligne de minage du fichier = 1 volée prévue (ratées, volées à 0 m et lignes sans explosif comprises). Réalisé = rendement du fichier, inchangé (1 450,72 m).
- Détail obligatoire par type d'avancement (jamais mélangé), avec le total.
- Sondages T28 : pas de métrage planifié, pas de cible ; on garde les mètres arrachés, le nombre de sondages et le chantier, et le sondage apparaît dans les analyses.

**Chiffres (juillet à novembre 2026)**

| Type | Barre (avancée) | Volées prévues | Planifié (m) | Volées réalisées | Ratées | Réalisé (m) |
|---|---|---|---|---|---|---|
| Avancement | 1,8 m (1,7) | 1 339 | 2 276,3 | 1 018 | 297 | 1 414,02 |
| Avancement | 2,4 m (2,3) | 1 | 2,3 | 1 | 0 | 1,3 |
| **Sous-total Avancement** | | **1 340** | **2 278,6** | **1 019** | **297** | **1 415,32** |
| Avancement Cheminée | 1,2 m (1,1) | 23 | 25,3 | 20 | 3 | 20 |
| Avancement Cheminée | 1,6 m (1,5) | 1 | 1,5 | 1 | 0 | 1,4 |
| **Sous-total Cheminée** | | **24** | **26,8** | **21** | **3** | **21,4** |
| Creusement divers | 1,8 m (1,7) | 64 | 108,8 | 48 | 13 | 2 |
| Creusement divers | 2,4 m (2,3) | 79 | 181,7 | 75 | 1 | 12 |
| **Sous-total Creusement divers** | | **143** | **290,5** | **123** | **14** | **14** |
| **Total minage** | | **1 507** | **2 595,9** | **1 163** | **314** | **1 450,72** |

Planifié par mois : juillet 525,4 ; août 466,7 ; septembre 545,7 ; octobre 553,5 ; novembre 504,6. Sondages T28 : 8 sondages, 14 lignes (2 ratées), 115,3 m.

**Fait**
- `lib/typeBreakdown.ts` + `components/reports/TypeBreakdownTable.tsx` : détail par type et par barre ; affiché dans le Rapport consolidé mensuel, le rapport PDF de l'Espace DT et l'aperçu de l'import. Le contrôle (`platformCheck`) vérifie chaque type, chaque mois : volées prévues, planifié, volées réalisées, ratées, réalisé, et les sondages (mètres, lignes, sondages) : **541 contrôles, 0 écart**.
- Sondages : plus de « mètres prévus » à la Planification, plus de cible dans la page Chantiers ; tableau « Sondages T28 » (chantier, sondage, lignes, réalisé).
- Import : étapes sorties de la page dans `lib/smiImport/runner.ts` (accès à la base injecté ; `firestorePort.ts` pour Firestore). `scripts/import-runner-test.ts` les essaie sur une base en mémoire qui applique les refus des règles : sauvegarde complète (sous-collections comprises, sans production_history), purge refusée (attachement signé, approbation en attente), import refusé sur base non vide, purge qui garde comptes, sites, engins, réglages, clôtures et journaux, sceau existant jamais modifié, import, contrôle final sur la base relue (541 contrôles, 0 écart), second import refusé.

## Révision 9 — essai de l'interface avec les données importées (3 décembre, 23 h)

Banc d'essai (non livré) : l'application lancée dans un navigateur, Firebase remplacé par une base en mémoire remplie avec exactement les documents de l'import. Résultats :
- Toutes les pages s'ouvrent sans erreur : Registre, Planification, Chantiers (tableau de bord, gestion, formulaire), Volées ratées, Explications, Travaux annexes, Rapport consolidé, Espace DT, Performance terrain, RH, Pilotage, Analytique, Administration, Import SMI.
- Totaux par mois lus à l'écran = fichier, pour les 5 mois : Rapport consolidé mensuel (planifié, volées, ratées, réalisé, sondages), Explications (à justifier, justifiés, volées ratées, rendements faibles ; septembre : 9 à justifier), Travaux annexes (boulons, grillage).
- Formulaire « Nouveau chantier » fermé puis rouvert : plus de plantage.
- Libellés corrigés : onglet du Registre « 3 · Travaux annexes », « Ajouter un travail annexe », message « Aucun travail annexe n'a été planifié », Configuration et Guide ; objectif de chantier vide affiché « — » (et plus « 0 m »).
