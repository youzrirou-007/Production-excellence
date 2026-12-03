# Audit du plan d'exécution — Types d'avancement, Travaux annexes et reprise SMI

> **Statut du document** : Audit en **lecture seule** (aucun fichier source, de configuration, de test, ni document Firestore modifié). Seul ce rapport a été créé dans `AUDITS/`.
>
> **Documents de référence audités** :
> - Conception : `docs/superpowers/specs/2026-12-03-types-avancement-reprise-smi-design.md` (notamment les décisions validées §§ 7 et 11)
> - Plan d'exécution : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md` (11 tâches)
> - Audit d'architecture préalable : `AUDITS/AUDIT_types_avancement_et_reprise_SMI.md`
> - Code source, règles `firestore.rules` et schéma `firebase-blueprint.json` réels du dépôt.
>
> **Convention de lecture** :
> - **[Constaté dans le code]** : fait vérifié directement dans les fichiers cités (chemin + lignes exactes).
> - **[Hypothèse]** : point dépendant des fichiers Excel externes non présents dans le dépôt ou d'un arbitrage métier encore ouvert.
> - **Gravité** : `bloquant` (casse compilation/build, erreur Firestore bloquante, écart de totaux ou corruption métier) · `important` (fichier oublié, perte de granularité, divergence entre écrans) · `mineur` (ergonomie, cas limite rare, nettoyage).

---

## Verdict synthétique

Le plan d'exécution respecte bien les décisions prises par Yahya dans la conception (§§ 7 et 11) et résout le blocage des suppressions Firestore identifié dans l'audit précédent en excluant les collections de journaux immuables (`audit_logs`, `logs`, `production_seals`, `approval_requests`, etc.).

Toutefois, **le plan ne peut pas être exécuté tel quel sans casser `npm run lint` (`tsc --noEmit`) dès les tâches 2 et 3, ni sans provoquer des erreurs bloquantes ou des écarts de totaux lors de la tâche 10**. Cinq points `bloquant`s ressortent du croisement avec le code réel :
1. **Réglages scindés en deux documents Firestore distincts** (`settings/platform` vs `platform_settings/config`), non traités comme tels en tâche 2.
2. **Casse TypeScript (`tsc --noEmit`) assumée en tâches 2 et 3**, en contradiction avec la règle globale du plan (*« Après chaque tâche : `npm run lint` sans erreur, `npm run build` sans erreur »*).
3. **`production_history` absent de `firestore.rules`**, ce qui ferait échouer la sauvegarde et la purge de la tâche 10 en `PERMISSION_DENIED`.
4. **`detectPresenceGapsForDoc` (`src/lib/planPresence.ts`) lit le prévu dans `production` (`row.plan` et `post.planEncadrement`), et non dans `daily_planning_sheets`**, et `failedBlasts` est obsolète face à `non_realisation_explanations` pour les 325 volées ratées.
5. **Absence de champ cible et de recalcul pour « boulonnage (rendement) 1,2 m »** inclus dans `REFERENCE_TOTALS` (`1 566,02 m`), plus une divergence entre `chantierProgress.ts` et `daySummaries.ts` sur les volées ratées portant un métrage (Q4 : `3,8 m`).

---

## A. Faisabilité tâche par tâche (1 à 11)

### Tâche 1 — Fichier de règles unique (`src/lib/operationTypes.ts`, `scripts/operation-types-test.ts`)
- **[Constaté dans le code]** `package.json` dispose bien de `tsx` (`^4.21.0`), de `"lint": "tsc --noEmit"` et de `"build": "vite build && esbuild server.ts ..."`. Le dossier `scripts/` existe déjà et contient `scripts/shared-data-test.ts` utilisant `node:assert/strict`.
- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:57-94`.
  - **Problème** : Risque de double définition à venir pour `barLabel` (défini ici en tâche 1 sur `BarType` l. 69, puis listé comme modifié dans `src/lib/yieldClassification.ts` en tâche 3 l. 138, où `barLabel` existe déjà aux l. 65-66 avec la signature `(barType?: string | null): string`).
  - **Gravité** : `mineur`.
  - **Correction proposée** : Garder une seule implémentation dans `operationTypes.ts` et ne faire dans `yieldClassification.ts` qu'un réexport (ou une façade compatible acceptant `BarType | string | null | undefined`).

### Tâche 2 — Réglages dans Administration (avancées, seuils, explosifs théoriques)
- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:115` · `src/pages/Admin.tsx:367-435, 1732-1750` · `src/contexts/PlatformSettingsContext.tsx:55-67` · `src/pages/Analytics.tsx:95` · `src/pages/AnalyseDashboard.tsx:243` · `src/pages/FailedBlasts.tsx:214`.
  - **Problème** : **[Constaté dans le code]** Le plan indique *« Réglages Firestore (`settings/platform` ou `platform_settings/config`, là où sont déjà `advance_18m` et `yieldThresholds`) »*. Or ce sont **deux documents différents** :
    - `platform_settings/config` porte `advance_18m` et `advance_24m` (`Admin.tsx:421-435, 1732-1739`), lus par des `onSnapshot` locaux dans plusieurs pages (`Analytics.tsx:95`, `AnalyseDashboard.tsx:243`, `FailedBlasts.tsx:214`, etc.).
    - `settings/platform` porte `yieldThresholds`, `explosifsTolerancePct`, `freeWindowHours`, `reportSiteName`, `wagonsTargetHistory` (`Admin.tsx:367-405, 1745-1750`) et est seul écouté par `PlatformSettingsContext.tsx:56`.
    Si les nouvelles avancées et explosifs théoriques sont écrits uniquement dans `settings/platform` sans mettre à jour les lecteurs de `platform_settings/config` (ou sans faire lire les deux documents au `PlatformSettingsContext`), les pages qui n'écoutent que `platform_settings/config` ne verront jamais les avancées de cheminée modifiées en Admin. Par ailleurs, la contrainte globale l. 28 (*« Ne jamais toucher `users`, `sites`, `platform_settings`, `settings/platform`, `engines` »*) vise la purge de la tâche 10 mais doit exclure explicitement la tâche 2 pour éviter toute ambiguïté.
  - **Gravité** : `bloquant`.
  - **Correction proposée** : Trancher dans le plan le stockage cible unique (ex. écrire `advances` + `yieldThresholds` + `theoreticalExplosives` dans `settings/platform` tout en continuant à lire `platform_settings/config` en repli via `PlatformSettingsContext`, et basculer toutes les pages consommant `advance_*` vers `PlatformSettingsContext` en tâche 3/4 — ou maintenir un double écritoire `advance_18m`/`advance_24m` dans `platform_settings/config`).

- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:113-114, 132` · `src/lib/yieldClassification.ts:31, 75` · `src/components/YieldByBar.tsx:65` · `src/lib/consolidatedReportPdf.ts:340` · `src/lib/operationalAlerts.ts:175` · `src/lib/nonRealisation.ts:31` · `src/components/RHDossiersPremium.tsx:239-243` · `src/pages/Production.tsx:5279-5284` · `src/pages/AnalyseDashboard.tsx:1857-1861`.
  - **Problème** : **[Constaté dans le code]** Changer dès la tâche 2 `YIELD_THRESHOLDS` en `Partial<Record<BarType, ...>>` et `classifyYield` en `YieldLevel | null` casse immédiatement `npm run lint` (`tsc --noEmit`) exigé à l'étape 4 (l. 132) sur au moins 5 fichiers non modifiés en tâche 2 :
    - `YieldByBar.tsx:65` : `LEVEL_CLASS[classifyYield(it.avg, it.bar)]` (indexation par `null` interdite, `TS2538`).
    - `consolidatedReportPdf.ts:340` : `YIELD_LABELS[level]` (indexation par `null` interdite).
    - `operationalAlerts.ts:175` et `nonRealisation.ts:31` : `YIELD_THRESHOLDS[bar].faible` (`Object is possibly 'undefined'`, `TS2532`).
    - `RHDossiersPremium.tsx:239-243` : `thr.performant` / `thr.faible` (`TS2532`).
    - En outre, `Production.tsx:5280-5284` et `AnalyseDashboard.tsx:1857-1861` utilisent une cascade `if performant / else if acceptable / else [rouge faible]` : un retour `null` s'afficherait en rouge « faible » au lieu de neutre.
  - **Gravité** : `bloquant`.
  - **Correction proposée** : Ne pas casser la signature de `classifyYield` / `YIELD_THRESHOLDS` en tâche 2, ou exposer d'abord une fonction dédiée (ou `classifyYieldOrNull` / `yieldThresholdOf(bar)`) puis adapter les appelants en même temps que le basculement de type.

- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:109, 131` · `src/lib/theoreticalAnfo.ts:12-21` · `src/lib/explosifsDeviation.ts:43-51` · `src/pages/TechniqueMiniere/explosifsCalc.ts:25-71`.
  - **Problème** : **[Constaté dans le code]**
    1. Le plan l. 131 demande d'adapter `theoreticalAnfo.ts` en tâche 2, alors que `gabaritOfMinageRow` (`explosifsDeviation.ts:43-51`, tâche 3) retourne encore `'9m2' | '12m2' | '9m2_intl' | '12m2_intl' | null` et ne lit pas `4 m²` ni `chantier.section` (tâche 5).
    2. `theoreticalAnfo.ts` lit aujourd'hui uniquement les lignes de production ; si les valeurs Admin sont stockées dans `settings/platform` (`PlatformSettingsContext`), `theoreticalAnfoOfRow` (fonction pure sans contexte React) devra recevoir `theoreticalExplosives` en paramètre optionnel (ou via un setter vivant comme `setYieldThresholds` dans `yieldClassification.ts:40`), ce que l'interface de la tâche 2 ne spécifie pas.
    3. `TheoreticalExplosives` (`{ amorces, tovexKg, anfoKg }`, l. 109) ne contient pas `totalHoles` (nb de trous), alors que `Planning.tsx:236` utilise `getExplosifsData` pour remplir `plannedHoles` (`base.totalHoles * rounds`).
    4. Les gabarits historiques `'9m2_intl'` / `'12m2_intl'` dans `explosifsCalc.ts:31-49` ont des charges différentes de `'9m2'` / `'12m2'` (ex. 27 vs 27 mais `totalHoles` 30 vs 28 pour 9 m² intl ; 32 vs 35 trous chargés pour 12 m² intl).
  - **Gravité** : `important`.
  - **Correction proposée** : Préciser comment `theoreticalAnfoOfRow` accède aux réglages Admin (paramètre ou setter global comme `setYieldThresholds`), déplacer la bascule de `theoreticalAnfo.ts` après l'adaptation de `gabaritOfMinageRow` (ou livrer les deux ensemble), et préciser le calcul de `plannedHoles` en section `4 m²` et en cas de surcharge Admin.

### Tâche 3 — Moteur de calcul (barres et métrage prévu)
- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:147, 166` · `src/lib/yieldClassification.ts:16, 61` · `src/lib/chantierProgress.ts:137` · `src/lib/nonRealisation.ts:31, 79, 100`.
  - **Problème** : **[Constaté dans le code]** Passer `normalizeBarType` à `BarType | null` en tâche 3 en repoussant la mise à jour des appelants à la tâche 4 (*« Ici le lint signalera les appelants cassés : les corriger dans la tâche 4, pas ici, sauf erreur de type bloquant le build »*, l. 166) est incompatible avec la règle globale l. 29 (`npm run lint` sans erreur après chaque tâche). `tsc --noEmit` échouera sur `chantierProgress.ts:137` (`YieldBarType` vs `BarType | null`), `nonRealisation.ts:100` (`lowYieldThreshold(barType)`), `useLeaderboards.ts:133`, `sectorAggregates.ts:99`, `rhCalculations.ts:79`, `rhDossier.ts:261`, `BureImiterEstPremium.tsx:109`, `consolidatedReport.ts:164`, `HistoryTrends.tsx:119`.
  - **Gravité** : `bloquant`.
  - **Correction proposée** : Soit garder `normalizeBarType` intact jusqu'à la tâche 4 et faire consommer `parseBar` aux 3 fichiers neufs (`plannedMeterage.ts`, `explosifsDeviation.ts`, `chantierProgress.ts` avec retour typé adapté), soit fusionner la migration de signature avec la tâche 4.

### Tâche 4 — Agrégats et analyses (par barre, par type, règle « volée »)
- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:171-185`.
  - **Problème** : **[Constaté dans le code]**
    1. **Plusieurs fichiers utilisant `m18/r18/m24/r24` ou `'1.8m' | '2.4m'` manquent dans la liste l. 172-174** :
       - `src/components/SectorsCompare.tsx:107-108, 171-180, 291`
       - `src/components/GlobalRankings.tsx:184`
       - `src/components/RHDossiersPremium.tsx:112, 119, 126, 236-244, 274-281`
       - `src/components/dt/ExplosifsParPersonne.tsx:38, 122-124, 147-153`
       - `src/pages/Chantiers.tsx:853-870, 913-920, 1038-1064, 1154-1158, 1756-1795` (cité seulement en tâche 5)
       - `src/pages/Production.tsx:5227-5303` (cité seulement en tâche 8, alors que changer `YieldByBar` ou `classifyYield` en tâche 4 le casse).
    2. **Règle `isVolee` vs `countsInYieldAverage` et `nonRealisation.ts`** : Dans `yieldClassification.ts:126`, `countsInYieldAverage(meters, rounds, voleeRatee)` ne vérifie pas les explosifs (`anfo > 0 || tovex > 0`). Si une ligne `Creusement divers` sans explosif porte `realMeterage = 1.5` et `realRounds = 1`, `isVolee` vaut `false` (donc 0 volée dans le test l. 181), mais `countsInYieldAverage` la compterait encore dans la moyenne m/volée et `nonRealisation.ts:114-117` pourrait la classer `rendement_faible` (même après suppression de `Math.max(1, ...)` !).
  - **Gravité** : `important`.
  - **Correction proposée** : Ajouter les 6 fichiers oubliés ci-dessus dans le périmètre de la tâche 4 ; exiger dans `countsInYieldAverage` et `nonRealisation.ts` que la ligne soit une vraie volée (`isVolee`) avant d'entrer dans la moyenne par barre ou d'être classée `rendement_faible`.

### Tâche 5 — Chantiers et répertoire
- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:190-203` · `src/pages/EspaceDT.tsx:1459` · `src/pages/TechniqueMiniere/ChantierVoleeModal.tsx:48-55, 79`.
  - **Problème** : **[Constaté dans le code]**
    1. `EspaceDT.tsx:1459` (`certChantiersDT`) construit un sous-objet chantier sans `galleryType`, `section` ni `advanceTypes` et le passe à `buildCertifier` / `computeRh`.
    2. `ChantierVoleeModal.tsx:7-62` et `Chantiers.tsx:1752-1774` (PDF fiche chantier) affichent en dur `'9 m²' | '12 m²'` et `m18/r18/m24/r24`.
    3. `src/lib/chantierProgress.ts:22-28`, `src/lib/certification.ts:46`, `src/lib/rhDossier.ts:40`, `src/lib/boulonnageReport.ts:29` ont aussi leurs propres interfaces `*Chantier*` partielles.
    4. `Chantier.plannedTotalMeterage: number | null` : vérifier `chantierInsights.ts:68, 136` (`objective: number`) et les jauges dans `Production.tsx:3881-3883, 3998` pour que `null` donne toujours `—` (jamais `0 %` ni `NaN`).
  - **Gravité** : `important`.
  - **Correction proposée** : Mettre à jour `certChantiersDT`, `ChantierVoleeModal` (et son type `VoleeRecord`), l'impression HTML de `Chantiers.tsx` et toutes les interfaces `*Chantier*` partielles pour inclure `section` et `advanceTypes`.

### Tâche 6 — Planification (colonne « Type d'avancement »)
- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:207-219` · `src/components/ExcelExportButton.tsx:13-32, 470-490` · `src/pages/Planning.tsx:221-265`.
  - **Problème** : **[Constaté dans le code]** `src/components/ExcelExportButton.tsx` (l'export Excel du cahier de planification) est **oublié**. Il redéclare `ExcelMinage` (`gallerySize: 9 | 12`, `barType?: '1.8m' | '2.4m'`) et exporte `${r.gallerySize} m²` et `r.barType || '—'` sans colonne « Type d'avancement ». De plus, `Planning.tsx:221-238` (`computeExplosives`) doit supporter `gallerySize: 4 | 9 | 12` et préciser le calcul de `plannedHoles` lorsque `theoreticalExplosives` vient de 4 m² ou d'une surcharge Admin.
  - **Gravité** : `important`.
  - **Correction proposée** : Ajouter `src/components/ExcelExportButton.tsx` en tâche 6 (et partager les types `ExcelMinage` / `ExcelBoulonnage` ou `PlanningExportRow`), et définir le comportement de `plannedHoles`.

### Tâche 7 — Travaux annexes — Planification
- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:223-238` · `src/components/ExcelExportButton.tsx:71-82, 536-573`.
  - **Problème** : **[Constaté dans le code]** `ExcelExportButton.tsx:536-573` a sa propre feuille « BOULONNAGE » avec `r.type === 'Soutenement' ? 'Soutènement & grillage' : 'Boulonnage'` (l. 563). Sans mise à jour, toute ligne `Sondage T28`, `Trou d'ancrage`, `Mise à disposition` ou `Relevage et rectification` exportée en Excel depuis la Planification serait libellée `Boulonnage` avec `0` boulon.
  - **Gravité** : `important`.
  - **Correction proposée** : Ajouter `src/components/ExcelExportButton.tsx` en tâche 7 : renommer la feuille en `TRAVAUX ANNEXES`, lire le type via `readAnnexType` et afficher le détail spécifique (sondage, ancrage, MAD, relevage).

### Tâche 8 — Registre journalier et page Travaux annexes
- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:242-258` · `src/pages/Production.tsx:2747-2816, 5595-5669` · `src/pages/Boulonnage.tsx:85, 252-256, 333-411` · `firestore.rules:117` · `src/lib/rhDossier.ts:304-322`.
  - **Problème** : **[Constaté dans le code]**
    1. **Permissions de scellement si rôle `direction`** : La tâche 8 (l. 256) met à jour `chantiers/{id}.sondages[].status = 'termine'` lors du scellement (`commitSealAndSave`). Or `firestore.rules:117` n'autorise l'écriture sur `chantiers` qu'aux rôles `['admin', 'responsible', 'secretary']` — **pas `direction`**. Si un compte `direction` scelle ou re-scelle un registre contenant un sondage coché « Percé / Fini », l'écriture sur `chantiers` échouera en `PERMISSION_DENIED` (et bloquera le scellement s'il est dans la même transaction).
    2. **Descellement / modification d'un sondage déjà passé `termine`** : Le plan ne prévoit pas ce qui se passe si l'utilisateur descelle le registre dans les 48 h, décoche « Percé / Fini » (ou supprime la ligne) et re-scelle : `status` resterait bloqué à `'termine'`.
    3. **Filtre `post.boulonnage[]` dans `Boulonnage.tsx` et `rhDossier.ts`** : `Boulonnage.tsx:253-256` ne détecte les journées non scellées que via `realBolts` / `grillageQuantity`, ignorant les sondages/ancrages/MAD/relevage ; et `chantierStats` / `minerStats` (`l. 345-409`) somment toutes les lignes de `boulonnage[]`. Surtout, `rhDossier.ts:304-322` (modifié seulement en tâche 9) compte **chaque** ligne de `post.boulonnage` comme un poste `'boulonnage'` (`s.boulonnage.postes++`).
    4. **Garde `done === true` dans `annexReport.ts`** : La signature de `annexTotals` (l. 252) ne rappelle pas d'ignorer `hours`, `petards`, `amorces`, `tovex`, `anfo` lorsque `reel.done !== true`.
  - **Gravité** : `important`.
  - **Correction proposée** : (a) Dans `commitSealAndSave`, soit n'exécuter la mise à jour `chantiers` que si `!isDirection` (ou ajouter `direction` sur ce champ / prévenir dans l'UI), et respecter l'ordre Firestore `reads before writes` dans `runTransaction` ; (b) documenter la réouverture manuelle depuis Chantiers (comme déjà prévu en tâche 5) ou la réévaluation au re-scellement ; (c) filtrer explicitement par `readAnnexType` dans `Boulonnage.tsx` et `boulonnageReport.ts` et exiger `reel.done === true` pour MAD et Relevage dans `annexReport.ts`.

### Tâche 9 — Espace DT et Dossier RH
- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:262-267` · `src/lib/certification.ts:115-124` · `src/lib/rhDossier.ts:304-322` · `src/components/RHDossiersPremium.tsx:112-281` · `src/components/dt/ExplosifsParPersonne.tsx:38-153` · `src/pages/EspaceDT.tsx:1167, 1194-1199, 1459`.
  - **Problème** : **[Constaté dans le code]**
    1. **`certification.ts` manquant pour les explosifs du Relevage** : Le plan l. 265 demande d'afficher les explosifs du relevage *« dans la consommation réelle, à part »*. Or dans `certification.ts:115-124` (`monthDeclared` → `declaredExplosivesOfMonth`), le total déclaré servant de dénominateur au facteur de certification `k = consommation réelle / déclaré` ne lit que `minage[]`. Si la consommation réelle saisie dans `AttachementsView.tsx:504-518` inclut tout le magasin (minage + relevage), ne pas clarifier comment `certification.ts` traite le relevage fausserait le facteur `k` appliqué aux mineurs (ou créerait un écart entre le total « consommé réel » et les sommes certifiées).
    2. **Fichiers oubliés en tâche 9** : `src/components/RHDossiersPremium.tsx` (l'écran du Dossier RH, l. 266 le mentionne mais le fichier n'est pas listé l. 263 !) et `src/components/dt/ExplosifsParPersonne.tsx`.
    3. **`rhDossier.ts:304-322`** : doit filtrer `post.boulonnage` par `readAnnexType` afin de ne compter dans `s.boulonnage` que `Boulonnage` et `Soutènement`, et alimenter les compteurs dédiés « Mètres de sondage T28 » et « Trous d'ancrage ».
    4. **`EspaceDT.tsx:1194-1199` & `1459`** : `saveAttachement` enregistre `totalMetrage9m2` et `totalMetrage12m2` (aucun champ `totalMetrage4m2`), et `certChantiersDT` ne transmet pas `section`/`galleryType`.
  - **Gravité** : `bloquant` (sur l'impact primes via `certification.ts` et le filtrage `rhDossier.ts`).
  - **Correction proposée** : Ajouter `src/lib/certification.ts`, `src/components/RHDossiersPremium.tsx` et `src/components/dt/ExplosifsParPersonne.tsx` aux fichiers de la tâche 9 ; trancher le traitement du Relevage dans `certification.ts` (ex. l'ajouter dans le dénominateur de `k` global des explosifs tout en l'excluant du théorique `theo` et des `kg/m` de minage, ou afficher un champ séparé dans la consommation réelle) ; filtrer `post.boulonnage` dans `rhDossier.ts`.

### Tâche 10 — Page d'import SMI (Superadmin)
- Voir détails complets en **Sections D et E** (`production_history` bloqué par `firestore.rules`, `row.plan`/`planEncadrement` manquants pour `planPresence.ts`, `non_realisation_explanations` manquant dans `buildDocs` au lieu de `failedBlasts`, champ manquant pour `1,2 m` de boulonnage, garde-fous sur `attachements` signés et `approval_requests` pendantes).

### Tâche 11 — Sondage dans les attachements et la fiabilité (après l'import)
- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:308-313`.
  - **Problème** : **[Constaté dans le code]** `certification.ts` associe aujourd'hui un unique `metrageGeometre` par chantier et calcule un unique `meterFactorOf(chantierId)` utilisé pour le minage. En tâche 11, un chantier ayant à la fois du minage et du sondage T28 (ex. « Traçage -440 ») devra porter un deuxième champ géomètre séparé et un facteur distinct qui n'affecte jamais `metersCert` du minage.
  - **Gravité** : `mineur` (la tâche 11 indique explicitement l. 313 qu'elle sera détaillée avec Yahya avant de coder).

---

## B. Ordre d'exécution

**[Constaté dans le code]** En l'état actuel du plan, **les tâches 2 et 3 ne respectent pas la règle globale l. 29** (*« Après chaque tâche : `npm run lint` sans erreur, `npm run build` sans erreur »*) :

1. **Tâche 1** : OK (module isolé, aucune casse).
2. **Tâche 2** : **CASSE `npm run lint` (`tsc --noEmit`)** en passant `YIELD_THRESHOLDS` en `Partial` et `classifyYield` en `YieldLevel | null` sans mettre à jour `YieldByBar.tsx:65`, `consolidatedReportPdf.ts:340`, `operationalAlerts.ts:175`, `nonRealisation.ts:31`, `RHDossiersPremium.tsx:239-243`, ni `Production.tsx:5280` / `AnalyseDashboard.tsx:1857`. De plus, `theoreticalAnfo.ts` consomme des types préparés seulement en tâche 3 (`explosifsDeviation.ts`).
3. **Tâche 3** : **CASSE `npm run lint` (`tsc --noEmit`)** explicitement (l. 166) sur tous les appelants de `normalizeBarType` avant la tâche 4.
4. **Tâche 8 avant Tâche 9** : Si la plateforme est utilisée en production entre les deux tâches pour saisir un `Sondage T28`, `Trou d'ancrage`, `MAD` ou `Relevage`, `rhDossier.ts:304` les comptera à tort comme des postes de boulonnage jusqu'à la tâche 9.

**Séquence corrigée recommandée pour garantir un build et un `tsc --noEmit` 100 % verts à chaque commit** :
- **Tâche 1** : `operationTypes.ts` + tests.
- **Tâche 2** : Admin + `PlatformSettingsContext.tsx` + fonctions `theoreticalExplosives` / `yieldThresholdOf` (sans encore changer le type de retour de `classifyYield` ni `YIELD_THRESHOLDS`, ou en gardant des adaptateurs typés).
- **Tâche 3 + Tâche 4 (types)** : Soit migrer tous les appelants de `normalizeBarType` / `classifyYield` / `barTotals` dans le même lot, soit créer `parseBar` + `byBar` en parallèle en tâche 3 et basculer les appelants en tâche 4 avant de supprimer les anciens types binaires.
- **Tâche 8 & 9** : Dans `rhDossier.ts`, poser dès la tâche 8 le garde-fou `if (readAnnexType(...) === 'Boulonnage' || 'Soutènement')` sur `post.boulonnage` pour éviter toute pollution entre tâche 8 et tâche 9.

---

## C. Interfaces partagées — cohérence entre tâches et code existant

| Symbole | Défini / Modifié dans le plan | État constaté dans le code / incohérence | Action proposée |
| :--- | :--- | :--- | :--- |
| **`BarType` vs `YieldBarType`** | Tâche 1 (`BarType`), Tâche 3 (`yieldClassification.ts`) | `YieldBarType = '1.8m' \| '2.4m'` utilisé dans `YieldByBar.tsx:48`, `nonRealisation.ts:23,31,79`, `yieldClassification.ts:16`. | Remplacer `YieldBarType` par un alias de `BarType` (`export type YieldBarType = BarType`) dans la même passe que les appelants. |
| **`barLabel`** | Tâche 1 (`operationTypes.ts:69`) et Tâche 3 (`yieldClassification.ts:138`) | Existe déjà à `yieldClassification.ts:65` avec signature `(barType?: string \| null) => string`. | Définir `barLabel(bar: BarType)` dans `operationTypes.ts` et réexporter (ou adapter avec `parseBar`) depuis `yieldClassification.ts`. |
| **`AdvanceSettings` vs `AdvanceSettingsMap`** | Tâche 1 (`AdvanceSettingsMap = Partial<Record<BarType, number>>`), Tâche 2 (repli `advance_18m/24m`), Tâche 3 (`plannedMeterage.ts`) | `plannedMeterage.ts:11` exporte `AdvanceSettings { advance_18m?, advance_24m? }`, importé par `EspaceDT.tsx`, `Chantiers.tsx`, `DailyReport.tsx`, `FailedBlasts.tsx`, `rhDossier.ts`, `HistoryTrends.tsx`, `BureImiterEstPremium.tsx`, `ChantierAnalysisPremium.tsx`. | Écrire une fonction unique `toAdvanceSettingsMap(rawSettings, rawConfig)` dans `operationTypes.ts` (ou `plannedMeterage.ts`) et garder le repli `advance_18m` / `advance_24m` à un seul endroit. |
| **`Chantier` & `AttachementChantier`** | Tâche 5 (`operationTypes.ts` + `EspaceDT.tsx` + `firebase-blueprint.json`) | 9 déclarations locales trouvées (`Chantiers.tsx:35`, `EspaceDT.tsx:69`, `ChantierAnalysisPremium.tsx:29`, `PredictiveIntelligencePremium.tsx:10`, `ChantierVoleeModal.tsx:48`, `chantierProgress.ts:22`, `certification.ts:46`, `rhDossier.ts:40`, `boulonnageReport.ts:29`) + `ExplicationNonRealise.tsx`. `galleryType` vaut `'9m2' \| '12m2'` partout sauf `EspaceDT` (`'9' \| '12'`). | Importer `Chantier` partagé partout ; conserver `section` dérivé par `parseSection(c.section ?? c.galleryType)` ; corriger `AttachementChantier` et `certChantiersDT` (`EspaceDT.tsx:1459`). |
| **`AnnexType` (`'Soutènement'` vs `'Soutenement'`)** | Tâche 1 (`operationTypes.ts:58`), Tâche 7 (`Planning.tsx`, `planningPrint.ts`) | `Planning.tsx:189`, `Production.tsx:5602`, `Boulonnage.tsx:85` et `ExcelExportButton.tsx:77` utilisent `'Soutenement'` sans accent. | Ajouter `readAnnexType(raw: unknown): AnnexType` dans `operationTypes.ts` (comme `readAdvanceType`) convertissant `'Soutenement'` → `'Soutènement'`. |
| **`ExcelMinage` / `ExcelBoulonnage`** | Tâches 6–8 (`Planning.tsx`, `Production.tsx`) | Copiés une 3e fois dans `src/components/ExcelExportButton.tsx:13-32, 71-82`. | Centraliser ou synchroniser `ExcelExportButton.tsx` en tâches 6 et 7. |
| **`ByBar` / `ByType` (`BarTotalsMap`, `TypeTotals`)** | Tâche 4 | `HistoryTrends.tsx:43` a `MetricOption` avec `'rendement18' \| 'rendement24'` en dur ; `ExplosifsParPersonne.tsx:38` a `m18/r18/m24/r24/m18Cert/m24Cert`. | Mettre à jour `ExplosifsParPersonne`, `RHDossiersPremium`, `SectorsCompare`, `GlobalRankings`, `HistoryTrends` et `useLeaderboards` sur `byBar`. |

---

## D. Données existantes & Firestore (tâche 10, `firestore.rules` et quota Spark)

### D.1 Collections lors de la sauvegarde et du vidage (vérification `firestore.rules`)

| Collection / sous-collection | Prévue dans le plan (l. 303) | Règle réelle dans `firestore.rules` (Superadmin = `admin`) | Verdict & action |
| :--- | :--- | :--- | :--- |
| **`production_history`** | À sauvegarder et vider | **Aucune règle dans `firestore.rules` (l. 1–443)** ! Toute lecture/suppression client retourne **`PERMISSION_DENIED`**. | **`bloquant`** — Retirer `production_history` de `ImportSMI.tsx` (collection obsolète d'après `daySummaries.ts:7-8`) ou déployer une règle avant l'import si une purge est réellement requise. |
| `production` | Vider | `read` (l. 216), `delete` (l. 224) pour `admin`. | OK. |
| `daily_planning_sheets` | Vider | `read` (l. 159), `delete` (l. 165) pour `admin`. | OK. |
| `daily_planning_sheets/*/modification_requests` | Vider (l. 303) | `read` via `collectionGroup` (l. 375), `delete` (l. 172) pour `admin`. | OK — Attention : `getDocs(collection(db, 'daily_planning_sheets'))` **ne lit pas** la sous-collection ; utiliser `collectionGroup(db, 'modification_requests')` pour sauvegarder et vider avant de vérifier la vacuité. |
| `planning`, `chantiers`, `personnel`, `non_realisation_explanations`, `failed_blasts`, `rotations_drafts`, `rotations_history`, `modification_requests`, `maintenance`, `stocks` | Vider | `read` et `delete`/`write` autorisés pour `admin` (l. 115-125, 178-182, 237-240, 346-380, 395-405). | OK. |
| `attachements` non signés | Vider (l. 303) | `delete` autorisé seulement si `valide != true` (l. 342). | **`important`** — Voir D.2 sur les attachements signés restants. |
| `production_seals` | Conservée (l. 45, 304) | `create` autorisé (`firstSealedAtTs == request.time`), `update, delete: if false` (l. 231-233). | **`important`** — Utiliser `getDocId('SMI', date)` = `YYYY-MM-DD` (`siteHelpers.ts:1-4`) et vérifier l'existence avant d'ajouter au `writeBatch`, sinon un document préexistant fait échouer tout le batch de 400 écritures. |
| `approval_requests`, `audit_logs`, `logs`, `deleted_plannings_log`, `security_incidents`, `counters` | Conservées | `delete: if false` (l. 188, 249, 256, 319, 391, 427). | OK pour la purge, mais voir D.2 pour `approval_requests` pendantes. |

### D.2 Risques sur les données conservées après purge
- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:303` · `docs/superpowers/specs/2026-12-03-types-avancement-reprise-smi-design.md:106` · `src/components/Layout.tsx:491-505` · `firestore.rules:342, 427`.
  - **Problème** : **[Constaté dans le code]**
    1. **`attachements` signés conservés** : Si un attachement signé existe déjà pour un mois entre `2026-07` et `2026-11`, il restera en base et appliquera ses anciens facteurs `k` (et anciens IDs de chantiers) aux données SMI fraîchement importées ! Le plan ne prévoit pas de contrôler leur présence ni d'exiger l'annulation de leur signature avant le vidage.
    2. **`approval_requests` en attente** : La conception (§ 8.7 l. 106) demandait explicitement de vérifier les demandes d'approbation en attente avant purge, mais la tâche 10 (l. 303) l'a omis. Comme `approval_requests` a `allow delete: if false` (`firestore.rules:427`), toute demande restée `status: 'pending'` laissera la pastille rouge allumée dans `Layout.tsx:498-504` et pourra être exécutée après coup sur les nouvelles données.
    3. **`settings/closures`** : Le plan l. 289 précise que les mois importés restent ouverts, mais ne vérifie pas si `settings/closures` contient déjà des clôtures antérieures ou des dates de coupure incompatibles avec les mois juillet–novembre 2026.
  - **Gravité** : `important`.
  - **Correction proposée** : À l'étape 3 (« Vider les données »), contrôler et afficher en blocage ou alerte explicite : (a) toute `approval_requests` `status === 'pending'` (à rejeter/traiter avant), (b) tout `attachements` signé sur `2026-07..2026-11` (à désigner avec motif dans Espace DT avant), (c) l'état actuel de `settings/closures`.

### D.3 Quota Spark (50 000 lectures / jour)
- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:46, 301, 304`.
  - **Problème** : **[Constaté dans le code]** Le plafond de `45 000` lectures pour le bouton « Sauvegarder » laisse `5 000` lectures de marge pour le reste de la journée. Or la tâche 10 enchaîne : comptage (`getCountFromServer`), sauvegarde complète de **toutes** les collections (y compris journaux conservés + sous-collections `attachments`, `thread`, `modification_requests`), vérifications de vacuité, lecture des `production_seals` existants, puis **relecture intégrale** de la base importée à l'étape 4 (l. 304, soit ~1 500 à 2 000 lectures supplémentaires rien que pour les documents importés, plus les `onSnapshot` des utilisateurs ouverts). En outre, `system_messages/*/attachments` peut contenir des pièces jointes volumineuses.
  - **Gravité** : `mineur`.
  - **Correction proposée** : Afficher séparément le volume des collections de données vs journaux dans l'étape « Sauvegarder » et baisser le seuil d'alerte ou préciser que les `onSnapshot` d'autres onglets consomment aussi du quota ce jour-là.

---

## E. Tâche 10 — Transformation ligne par ligne et `REFERENCE_TOTALS`

### E.1 `boulonnage (rendement) 1,2 m` manquant dans le modèle cible (`bloquant`)
- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:282, 284, 295, 299`.
  - **Problème** : **[Constaté dans le code]** `REFERENCE_TOTALS` (l. 295) compte `boulonnage (rendement) 1,2 m` dans `total 1 566,02 m` (`1 449,52 + 115,3 + 1,2`). Or le plan l. 282 envoie les lignes `Boulonnage` dans `boulonnage[]`, et ni les tâches 7/8 (`annexReport.ts`), ni `boulonnageReport.ts`, ni la tâche 10 ne définissent un champ pour porter un métrage de rendement sur une ligne de `Boulonnage` ! Ainsi, le contrôle post-import (l. 299 : *« ses totaux recalculés avec les fonctions de la plateforme (tâches 3, 4, 8) égalent aussi REFERENCE_TOTALS »*) ne pourra pas retrouver `1 566,02 m` (il trouvera `1 564,82 m`).
  - **Gravité** : `bloquant`.
  - **Correction proposée** : Identifier avec Yahya la ou les lignes SMI portant ces `1,2 m` de boulonnage (erreur de saisie d'origine dans l'Excel SMI ou champ spécifique à prévoir sur `boulonnage[]` et dans `annexReport.ts` / `REFERENCE_TOTALS`).

### E.2 `planPresence.ts` lit `row.plan` et `post.planEncadrement` dans `production`, pas dans `daily_planning_sheets` (`bloquant`)
- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:288` · `src/lib/planPresence.ts:178-250`.
  - **Problème** : **[Constaté dans le code]** Le plan l. 288 prévoit d'écrire la fiche de planning de la veille (`daily_planning_sheets/{D-1}`) comme copie du réalisé *« (aucune fausse absence après le 17 novembre) »*. Or `detectPresenceGapsForDoc` (`planPresence.ts:181-250`) ne lit **jamais** `daily_planning_sheets` : il compare uniquement `row.plan` / `post.planEncadrement` (à l'intérieur du document `production/{D}`) à `row.reel` / `post.sectorChefs` / `post.sectorBoutefeus` du même document `production/{D}` !
  - **Gravité** : `bloquant` (s'il y a copie partielle ou désynchronisation entre `row.plan` et `row.reel`).
  - **Correction proposée** : Dans `buildDocs`, remplir `row.plan` et `post.planEncadrement` dans chaque document `production/{D}` comme **miroir exact** de `row.reel` et `post.sectorChefs` / `post.sectorBoutefeus` (en laissant vides les chefs absents du fichier SMI, l. 289), en plus de créer `daily_planning_sheets/{D-1}` (pour `daySummaries`, `sectorAggregates` et `HistoryTrends`).

### E.3 `failedBlasts` vs `non_realisation_explanations` pour les 325 volées ratées (`important`)
- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:283, 296, 303` · `src/lib/nonRealisation.ts:149-216` · `src/lib/failedBlasts.ts:161-216` · `firestore.rules:396`.
  - **Problème** : **[Constaté dans le code]**
    1. `buildDocs(parsed)` (l. 296) retourne `{ personnel; chantiers; plannings; registers; failedBlasts }` mais **pas `non_realisation_explanations`**. Or `failed_blasts` est marquée obsolète (`firestore.rules:396` : *« cette collection ne reçoit plus de nouvelle saisie »*), et `buildFailedBlastRegistry` (`failedBlasts.ts:161-215`) lit les causes des `volee_ratee: true` de `production` **exclusivement dans `non_realisation_explanations`** (ID `${date}_${poste}_${cleanChantierId}_minage` avec `__${idx}` si doublon). Si `non_realisation_explanations` n'est pas peuplée lors de l'import, les ~322–325 volées ratées apparaîtront toutes comme **`status: 'pending'` (« À justifier »)** dans `ExplicationNonRealise.tsx` et déclencheront le badge rouge permanent dans `Layout.tsx:464-473` !
    2. De plus, d'après la conception (§ 5 l. 45, 48), parmi les lignes ratées du fichier SMI figurent **2 lignes de Sondage T28 ratées** et **1 ligne de Mise à disposition ratée** (qui vont dans `boulonnage[]`). `detectMinageGapsForDoc` (`nonRealisation.ts:162`) ne parcourt que `minage[]`, pas `boulonnage[]`. Il faut donc vérifier si les `325` ratées de `REFERENCE_TOTALS` incluent ces 3 lignes annexes (`322` minage + `3` annexes = `325`), sinon le contrôle post-import sur `minage[]` affichera `322 ≠ 325`.
  - **Gravité** : `important`.
  - **Correction proposée** : Remplacer `failedBlasts` par `explanations` (`non_realisation_explanations` construites via `detectMinageGapsForDoc` ou avec exactement le même schéma d'ID) dans `buildDocs`, et séparer dans `SmiTotals` les ratées `minage` (`322` ?) des ratées `annexes` (`3` ?) après vérification sur le fichier réel.

### E.4 Cohérence des arrondis, trous et présences `>= 2026-11-17`
- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:285, 298` · `docs/superpowers/specs/2026-12-03-types-avancement-reprise-smi-design.md:45-48`.
  - **Problème** : **[Constaté + Hypothèse]**
    - Tolérance `1e-9` (l. 298) : OK pour l'addition de décimales binaires en TypeScript si les deux côtés somment les mêmes nombres bruts, mais à vérifier sur `anfo` (`38 478,5`) et `tovex` (`4 014`) si Excel stocke plus de 2 décimales sur certaines lignes.
    - **`34 427` trous** : **[Hypothèse]** Vérifier lors du `smi-import-test` si les 20 trous des 2 lignes `Trou d'encrage` (5 + 15) et d'éventuels trous de `Roulvage et Réctification` sont inclus dans `34 427` ou si `34 427` est uniquement `minage` (`totalHoles`).
    - **`relevage` (1 ligne, 16 oct.) et `mise à disposition` (1 ligne, 6 sept.)** : préciser dans l. 282-287 comment les colonnes du fichier SMI (heures, pétards, amorces, Tovex, ANFO) sont mappées sur ces 2 lignes précises.

---

## F. Tests (`scripts/*.ts` sous `tsx` + `node:assert/strict`)

**[Constaté dans le code]** L'approche par scripts `tsx` est adaptée au projet (`scripts/shared-data-test.ts` existe déjà). Toutefois, la couverture prévue par le plan présente **4 lacunes notables** :

1. **Tâche 4 (`scripts/aggregates-test.ts`) trop étroite (`important`)** : Le plan l. 181 ne teste qu'une fonction de `daySummaries.ts`. Aucun test n'est prévu sur `sectorAggregates.ts`, `chantierProgress.ts` (`rowReal` sur une cheminée sans `barType` pour vérifier qu'il ne devine plus `1.8m`), `nonRealisation.ts` (suppression de `Math.max(1, ...)` et exclusion des lignes sans explosif du classement `rendement_faible`), ni sur `theoreticalAnfo.ts` (`4 m²` et combinaison `null`).
2. **Aucun test sur `rhDossier.ts` et `certification.ts` en tâche 9 (`important`)** : Comme ces calculs servent à payer les primes, il manque un test `scripts/rh-annexes-test.ts` vérifiant qu'un registre contenant un `Sondage T28`, un `Trou d'ancrage`, une `Mise à disposition` et un `Relevage et rectification` :
   - n'incrémente ni `s.boulonnage.postes`, ni `s.mineur.meters`, ni `s.mineur.rounds`, ni `s.mineur.theo`,
   - isole `sondageMeters` et `anchorHoles`,
   - garde un facteur `k` exact sur les explosifs.
3. **Aucun test sur `planPresence.ts` sur un document issu de `buildDocs` (`important`)** : Un test `assert.equal(detectPresenceGapsForDoc(prodDoc).length, 0)` sur des registres importés `>= 2026-11-17` (y compris lignes sans chef, lignes ratées et lignes annexes) garantirait avant import l'absence de fausses absences.
4. **Dépendance de `scripts/smi-import-test.ts` aux fichiers Excel confidentiels (`.gitignore`) (`mineur`)** : Si les fixtures Excel ne sont pas commitées, le script échouera en environnement vierge sauf si un petit jeu synthétique (ou un test conditionnel sur présence de `scripts/fixtures/*.xlsx`) est prévu en complément.

---

## G. Oublis du plan (inventaire exhaustif constaté dans le code)

1. **`src/components/ExcelExportButton.tsx:13-32, 71-82, 478-479, 563` (`important`)** : Export Excel complet du cahier de planification non mentionné dans tout le plan (ni type d'avancement, ni `4 m²`, ni 5 barres, ni les 6 libellés d'annexes).
2. **`src/components/dt/ExplosifsParPersonne.tsx:38, 122-124, 147-153` (`important`)** : Affiche le rendement par barre des mineurs dans Espace DT → Explosifs en lisant `m18/r18/m24/r24` et en libellant en dur `Barre 1,8 m` / `Barre 2,4 m`.
3. **`src/components/RHDossiersPremium.tsx:112-126, 236-244, 274-281` (`important`)** : Oublié dans les tâches 4 et 9 ; lit `m18/r18/m24/r24`, boucle sur `['1.8m', '2.4m']`, accède à `YIELD_THRESHOLDS[bar].performant` sans garde `undefined` et rend les tableaux et fiches écran du Dossier RH.
4. **`src/components/SectorsCompare.tsx:107-108, 171-180, 291` et `src/components/GlobalRankings.tsx:184` (`important`)** : Absents de la tâche 4 ; consomment `m18/r18/m24/r24` dans Espace DT / Analyse.
5. **`src/pages/Chantiers.tsx:1752-1774` et `src/pages/TechniqueMiniere/ChantierVoleeModal.tsx:11, 32-55` (`important`)** : Fiche HTML/PDF chantier (cycles et mois clôturés en `m18/m24`, entête `9 m² / 12 m²`) et modale détail volée non adaptés aux 5 barres et 3 sections dans le plan.
6. **`src/pages/ExplicationNonRealise.tsx:119-120` et `src/components/HistoryTrends.tsx:43, 99, 119` (`important`)** : `lowYieldLabel` et les onglets historiques `'rendement18' | 'rendement24'` figés sur 2 barres.
7. **`src/lib/certification.ts` en tâche 9 (`bloquant`)** : Traitement du Relevage dans `monthDeclared` / `declaredExplosivesOfMonth` omis jusqu'en tâche 11.
8. **`src/pages/Production.tsx:1216-1233` (`mineur`)** : Logique héritée convertissant d'anciennes lignes `row.isBoulonnage` de `minage` vers `boulonnage` ; vérifier qu'elle reste tolérante sans perturber `readAdvanceType`.
9. **`src/pages/Boulonnage.tsx:253-256` et `src/components/BoulonnageExcelButton.tsx:58` (`mineur`)** : Détection des registres non scellés (`unsealedCandidates`) à étendre aux nouveaux travaux annexes, et libellé de la page/menu.
10. **`src/components/dt/CompareView.tsx:218` (`mineur`)** : Le simulateur borne le curseur « Avancement moyen par volée » à `min={Math.min(1, ...)}` — pour une cheminée à `0,8 m` (avancée `0,7 m`), ce min peut rester à `Math.min(0.5, ...)` si un mois n'a que des cheminées.

---

## H. Revue des « Choix faits par Claude » et des « Questions ouvertes avant la tâche 10 »

*(Analyse factuelle de ce que le code impose ou simplifie ; aucun choix métier n'est modifié à la place de Yahya.)*

### H.1 Les 4 « Choix faits par Claude » (`plan:317-322`)

1. **Explosifs théoriques rangés par `section × barre` (et non par type d'avancement)** :
   - **[Constaté dans le code]** `explosifsCalc.ts` et `explosifsDeviation.ts` ne dépendent déjà que du couple `(section, barre)`. Ce choix évite une matrice 3×3×5 (45 entrées) au profit de 3×5 (15 entrées, dont 5 actives par défaut). **Point technique non couvert** : si le plan supprime l'appel direct à `explosifsCalc.ts` pour 4 m² ou les valeurs surchargées, il faut préciser comment `Planning.tsx:236` détermine `plannedHoles` (aujourd'hui lu sur `getExplosifsData(...).totalHoles`).
2. **`Relevage et rectification` en une seule opération** :
   - **[Constaté dans le code]** Aucun écran actuel ne les distingue ; une seule valeur dans `AnnexType` s'intègre proprement dans `postes[pk].boulonnage[]`, `annexReport.ts` et l'import SMI (1 ligne le 16 oct.). Aucune contrainte technique contraire.
3. **Tovex du relevage plafonné à 0,2 kg par pétard (avertissement, pas blocage)** :
   - **[Constaté dans le code]** `explosifsCalc.ts:17` fixe 1 cartouche = `0,1 kg`. Un contrôle d'alerte non bloquant côté UI `Production.tsx` ne pose aucune difficulté.
4. **Lignes de sondage sans mètres rattachées au sondage en cours ce jour-là** :
   - **[Constaté dans le code]** Toute ligne de `Sondage T28` porte `sondageId` / `sondageName`. Cas limite à prévoir dans le script d'import : si l'une des 2 lignes ratées de Sondage T28 sur « Traçage -440 » (conception § 5 l. 45) survient avant le tout premier sondage ayant des mètres, elle doit être rattachée explicitement au 1er sondage (ou rester avec `sondageId: ''`).

### H.2 Les 4 « Questions ouvertes avant la tâche 10 » (`plan:324-330`)

- **Q1 — 2 lignes `Trou d'encrage` sans statut (lignes 1449 et 1452, 5 et 15 trous, barre 1,2 m)** :
  - *Impact code* : Selon la décision validée en conception § 7 l. 72 (*« un nombre de trous saisi = réalisé »*) et tâche 8, dès qu'une ligne d'ancrage porte `anchorHoles > 0`, `annexReport.ts` et `rhDossier.ts` la comptent comme réalisée (`20` trous, `20 m` à `1 m/trou`). Si Yahya opte pour `1 762 / 1 437`, la règle de `buildDocs` et `annexReport` est uniforme ; s'il exige `1 760 / 1 435`, il faudrait soit un drapeau explicite « sans statut / non réalisé » sur l'ancrage, soit accepter l'écart sur `1 760 / 1 435` entre comptage « statut PDF » et comptage « trous réalisés ».
- **Q2 — 2 lignes `Boulonnage` sans statut (19 et 20 boulons)** :
  - *Impact code* : **[Constaté dans le code]** Dans `Boulonnage.tsx:254, 365` et `boulonnageReport.ts`, il n'existe **aucun statut réalisé/raté** sur `boulonnage[]` : toute ligne avec `realBolts > 0` est comptée comme posée. De plus, `REFERENCE_TOTALS` indique `4 840` boulons (l. 295). Il faut vérifier dans l'Excel SMI si `4 840` inclut ou exclut ces `19 + 20 = 39` boulons : le comportement en base (remplir `realBolts` ou le laisser à `0`) doit être aligné sur ce chiffre `4 840`.
- **Q3 — 3 lignes `Avancement` sans rien d'autre que la barre (« 570 Bassin », 29 sept. → 1er oct.)** :
  - *Impact code* : **[Constaté dans le code]** Dans `nonRealisation.ts:19-20, 112`, une ligne `minage` sans `volee_ratee: true` et avec `realMeterage = 0` n'est **ni comptée comme volée ni signalée en explication** (seul `plannedMeterage` compterait si la barre et `plannedRounds` sont remplis). À l'inverse, les importer en `volee_ratee: true` sans cause augmente le compteur des ratées de `3` et crée `3` lignes « À justifier » dans `ExplicationNonRealise`. Ne pas les importer ou les importer à 0 sans `volee_ratee` évite de fausser les explications.
- **Q4 — 3 volées ratées avec un rendement saisi (`1,4 + 1,0 + 1,4 = 3,8 m` compris dans `1 449,52 m`)** :
  - *Impact code critique constaté* : Le code actuel est **incohérent entre deux pages** :
    - `chantierProgress.ts:112, 133` (`computeChantierRealMeterage` et `rowReal` utilisés par `Chantiers.tsx` et `ChantierAnalysisPremium.tsx`) force **`0 m`** dès que `volee_ratee === true` (`if (reel.volee_ratee === true) return;`).
    - `daySummaries.ts:72`, `sectorAggregates.ts:92` et `rhDossier.ts:287` additionnent `reel.realMeterage` **sans vérifier `volee_ratee`**, tout en les excluant de `countsInYieldAverage`.
    - Conséquence directe : si ces `3,8 m` sont conservés sur les 3 lignes `volee_ratee: true`, **Production / Espace DT afficheront `1 449,52 m` tandis que la page Chantiers affichera `1 445,72 m`** (`-3,8 m`) ! Si on conserve les `3,8 m`, il faudra aligner `chantierProgress.ts` (ou vice versa, si on met `0 m`, accepter `1 445,72 m` dans `REFERENCE_TOTALS`).

---

## Liste priorisée des corrections à apporter au plan

1. **[Bloquant — Tâche 10 / `firestore.rules`]** Retirer `production_history` de la sauvegarde et du vidage dans `ImportSMI.tsx` (ou ajouter une règle `admin` dans `firestore.rules` avant exécution), sous peine de `PERMISSION_DENIED`.
2. **[Bloquant — Tâche 2]** Clarifier l'architecture `settings/platform` vs `platform_settings/config` (unification de lecture dans `PlatformSettingsContext` ou double écriture de repli) pour que toutes les pages voient les avancées de cheminée et les réglages d'explosifs théoriques.
3. **[Bloquant — Tâches 2 & 3]** Adapter l'ordre ou introduire des fonctions de transition pour que `npm run lint` (`tsc --noEmit`) et `npm run build` passent **réellement à 0 erreur après chaque tâche** (sans étape intermédiaire cassant le `tsc`).
4. **[Bloquant — Tâche 10 / `planPresence.ts`]** Remplir `row.plan` et `post.planEncadrement` dans chaque document `production` importé comme miroir exact du réalisé (en plus de `daily_planning_sheets/{D-1}`), afin que `detectPresenceGapsForDoc` ne génère aucune fausse absence à partir du `2026-11-17`.
5. **[Bloquant — Tâche 10 / `REFERENCE_TOTALS`]** Résoudre le stockage et le recalcul du `boulonnage (rendement) 1,2 m` (champ dédié vs correction d'erreur source dans l'Excel SMI) pour que la réconciliation post-import atteigne `0 écart`.
6. **[Bloquant — Tâche 9 / `certification.ts` & `rhDossier.ts`]** Ajouter `src/lib/certification.ts` en tâche 9 pour définir le traitement du `Relevage et rectification` dans `declaredExplosivesOfMonth` et le facteur `k`, et filtrer `post.boulonnage` par type dès la tâche 8/9 dans `rhDossier.ts`.
7. **[Important — Tâche 10 / `failedBlasts` vs `non_realisation_explanations`]** Faire produire par `buildDocs` des documents `non_realisation_explanations` (au schéma d'ID exact de `nonRealisation.ts`) pour les volées ratées avec leur cause, et ventiler dans `SmiTotals` les ratées `minage` vs `annexes` (2 sondages + 1 MAD).
8. **[Important — Tâches 4, 5, 6, 7, 9]** Ajouter les fichiers oubliés au plan : `src/components/ExcelExportButton.tsx`, `src/components/RHDossiersPremium.tsx`, `src/components/dt/ExplosifsParPersonne.tsx`, `src/components/SectorsCompare.tsx`, `src/components/GlobalRankings.tsx`, `src/pages/TechniqueMiniere/ChantierVoleeModal.tsx`, `src/pages/ExplicationNonRealise.tsx:119`, `src/components/HistoryTrends.tsx`, `src/pages/Chantiers.tsx:1752-1774`, et l'adaptation de `EspaceDT.tsx:1459` (`certChantiersDT`).
9. **[Important — Tâche 8]** Traiter le cas du scellement par un compte `direction` (`firestore.rules:117` ne l'autorise pas sur `chantiers`), respecter `reads before writes` dans la transaction de `commitSealAndSave`, exiger `reel.done === true` sur MAD/Relevage dans `annexReport.ts`, et compléter `Boulonnage.tsx` (`unsealedCandidates` et filtrage par type).
10. **[Important — Tâche 10 pré-vol]** Vérifier avant la purge s'il existe des `approval_requests` `status === 'pending'` et des `attachements` signés sur `2026-07..2026-11`, et gérer les `production_seals` déjà présents (`getDocId` + vérification préalable hors échec de batch).
11. **[Important — Tests]** Ajouter des tests `tsx` sur `nonRealisation.ts`, `theoreticalAnfo.ts`, `rhDossier.ts` (isolation des travaux annexes), `planPresence.ts` (0 fausse absence post-import) et `chantierProgress.ts`.
12. **[Mineur]** Préciser le calcul de `plannedHoles` pour `4 m²` et les valeurs Admin surchargées dans `Planning.tsx`, le rattachement d'une éventuelle ligne de sondage ratée antérieure au 1er sondage avec mètres, et abaisser le plancher du simulateur dans `CompareView.tsx:218` sous `1 m`.

---

## Questions à poser à Yahya

1. **Volées ratées avec `3,8 m` (Q4)** : Souhaites-tu garder ces `3,8 m` sur les 3 volées ratées (ce qui impose aussi de modifier `chantierProgress.ts` pour que la page Chantiers affiche `1 449,52 m` comme Production/Espace DT), ou ramener leur métrage à `0 m` pour respecter la règle actuelle « volée ratée = 0 m » (`1 445,72 m`) ?
2. **Boulonnage `1,2 m` de rendement et 2 lignes sans statut (Q2 + § E.1)** : D'où viennent les `1,2 m` de rendement sur une ligne `Boulonnage` dans le fichier SMI (doit-on les ignorer comme saisie erronée de la colonne Rendement, ou les conserver dans un total séparé), et les `4 840` boulons de référence incluent-ils les `19 + 20 = 39` boulons des 2 lignes sans statut ?
3. **Trous d'ancrage sans statut (Q1) et 3 lignes Avancement sans données (Q3)** : Confirme-t-on pour `REFERENCE_TOTALS` : (a) `1 762 / 1 437` avec les 2 ancrages comptés réalisés (ou `1 760 / 1 435` en excluant l'ancrage du décompte volées/opérations minage), (b) ignorer ou importer à `0 m` sans statut raté les 3 lignes de « 570 Bassin », et (c) séparer `322` ratées minage + `3` ratées annexes (`325` au total) et préciser si `34 427` trous incluent les `20` trous d'ancrage ?
4. **Explosifs du `Relevage et rectification` dans la consommation réelle (`certification.ts`)** : Quand le Directeur technique saisit la consommation réelle du mois (sorties du magasin) dans l'attachement, cette saisie inclut-elle les explosifs utilisés en relevage ? Si oui, faut-il inclure le relevage dans le calcul du facteur `k` des explosifs du mois (en le gardant exclu du théorique `theo` et des `kg/m` de minage), ou le saisir/déduire séparément ?
5. **Nombre de trous prévus (`plannedHoles`) en section `4 m²` / valeurs Admin** : Quelle valeur de trous totaux par défaut doit remplir `Planning.tsx` pour une volée `4 m²` (et en cas de modification dans Administration) — faut-il ajouter un champ « Trous » en Administration à côté d'Amorces / Tovex / ANFO ?
6. **Attachements signés et clôtures avant reprise** : Y a-t-il aujourd'hui dans la base des `attachements` déjà signés sur `2026-07` → `2026-11` (qu'il faudra désigner avant l'import pour ne pas appliquer d'anciens coefficients), et quelles dates exactes de clôture mensuelle faut-il conserver ou renseigner dans `settings/closures` ?
