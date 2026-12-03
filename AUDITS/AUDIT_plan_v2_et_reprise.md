# Audit v2 — Plan révisé (Révision 3 & Décisions 15 h 33) et classeurs de reprise SMI (juillet–novembre 2026)

- **Périmètre examiné (lecture seule, aucune modification de code ni de base)** :
  - `docs/superpowers/specs/2026-12-03-types-avancement-reprise-smi-design.md` (l. 1–131, décisions §§ 7 et 11)
  - `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md` (l. 1–432, incluant « Décisions du 3 décembre après-midi », « Révision 3 » et « Décisions de Yahya — 3 décembre, 15 h 33 »)
  - `docs/superpowers/reprise/Rapport_equilibrage_donnees_SMI.md` (l. 1–151, incluant « § 3 bis Compléments pour la plateforme »)
  - Les 4 classeurs de `docs/superpowers/reprise/` : `DATA_SMI_juillet-novembre_2026_equilibree.xlsx` (`1 785` lignes), `Chantiers_SMI_par_secteur.xlsx` (`72` chantiers), `Effectif_SMI_38_personnes.xlsx` (`38` personnes), `Volees_ratees_SMI_juillet-novembre_2026.xlsx` (`324` lignes)
  - L'audit précédent : `AUDITS/AUDIT_plan_types_avancement.md` (l. 1–319)
  - Le code source réel : `src/lib/*`, `src/pages/*`, `src/components/*`, `src/contexts/PlatformSettingsContext.tsx`, `firestore.rules`, `package.json`
- **Règle de preuve** : Chaque constat distingue ce qui est **`[Constaté dans le code]` / `[Constaté dans le classeur]` / `[Constaté dans le plan]`** de ce qui relève d'une **`[Hypothèse]`**. Aucune règle métier ni aucun chiffre n'est inventé.

---

## Alerte technique bloquante découverte sur les 4 classeurs (avant toute section)

- **Fichier / ligne** : `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md:9, 296, 300` · `package.json:22` · `node_modules/exceljs/lib/xlsx/xlsx.js:100` · les 4 fichiers `.xlsx` de `docs/superpowers/reprise/`.
- **Problème (`[Constaté]`, gravité : `bloquant`)** : Les 4 classeurs mis à jour contiennent désormais chacun des images intégrées (`xl/drawings/drawing*.xml`) dont la relation dans `xl/worksheets/_rels/sheet*.xml.rels` utilise un chemin absolu avec barre oblique initiale (`Target="/xl/drawings/drawing1.xml"`). Testé directement avec `ExcelJS` (`4.4.0`, déclaré dans `package.json:22`), **`wb.xlsx.readFile(...)` plante immédiatement sur les 4 fichiers** avec :
  `TypeError: Cannot read properties of undefined (reading 'anchors') at exceljs/lib/xlsx/xlsx.js:100`.
- **Correction proposée** : Avant ou dans la Tâche 10 (`parseSmi.ts` et `scripts/smi-import-test.ts`), soit régénérer les 4 classeurs avec des cibles relatives (`../drawings/drawing*.xml`) / sans relations de dessins cassées, soit normaliser le XML des `.rels` (ou supprimer les entrées `drawing` du zip en mémoire) avant d'appeler `workbook.xlsx.load(buffer)`.

---

## A. Suivi du 1er audit (`AUDITS/AUDIT_plan_types_avancement.md`)

Reprise des **12 corrections priorisées** (`AUDITS/AUDIT_plan_types_avancement.md:296-307`) face au plan révisé (`Révision 3` l. 384–419 et `Décisions 15 h 33` l. 421–432).

| # | Point du 1er audit | Statut | Où dans le plan révisé | Ce qui reste incomplet / contradiction interne |
|---|---|---|---|---|
| **1** | **[Bloquant]** Retirer `production_history` de `ImportSMI.tsx` (règles `firestore.rules`) | **Traité** | Tâche 10 (`plan:326`) | `[Constaté]` `production_history` n'est ni lue ni supprimée. |
| **2** | **[Bloquant]** Clarifier `settings/platform` vs `platform_settings/config` | **Traité** | Contraintes (`plan:30, 32`), Tâche 2 (`plan:118-119`), Révision 3 (`plan:394`) | `[Constaté]` `plan:30` lève l'ambiguïté pour la Tâche 2, `PlatformSettingsContext` devient l'unique source et les 8 lecteurs directs de `platform_settings/config` sont migrés en Tâche 4 (`plan:394`). |
| **3** | **[Bloquant]** Faire passer `tsc --noEmit` / `npm run lint` après chaque tâche | **Traité** *(sauf contradiction sur `3,8 m`)* | Contraintes (`plan:31`), Tâches 2–4 (`plan:116, 151, 188`), Révision 3 (`plan:391-394`) | `[Constaté]` Révision 3 aligne enfin les Tâches 2, 3, 6 et 8 sur `explosivesKey(type, section, bar)`. *(Reste la contradiction interne sur les ratées avec métrage entre `plan:169, 196, 396` et `plan:33, 430`.)* |
| **4** | **[Bloquant]** Remplir `row.plan` + `post.planEncadrement` en miroir dans `production/{D}` (`planPresence.ts`) | **Traité** | Tâche 10 (`plan:313, 419`) | `[Constaté]` Miroir complet prévu + test `detectPresenceGapsForDoc === 0` ajouté. |
| **5** | **[Bloquant]** `boulonnage (rendement) 1,2 m` & `REFERENCE_TOTALS` | **Traité** | Décisions (`plan:368`), Révision 3 (`plan:414`) | `[Constaté]` Ligne `1713` reclassée en `Avancement` dans `Données équilibrées` (`1 450,72 m` minage), import direct sans re-transformation du fichier brut. *(Attention : les `plan:303-315` d'origine doivent être marquées obsolètes plus clairement car elles mentionnent encore « Base données » et les libellés bruts.)* |
| **6** | **[Bloquant]** Ajouter `certification.ts` (`Relevage`) et filtrer `post.boulonnage` dans `rhDossier.ts` | **Traité** | Tâche 8 (`plan:267`), Tâche 9 (`plan:286-287`) | `[Constaté]` Garde-fou dès Tâche 8 + `certification.ts` + test `scripts/rh-annexes-test.ts`. |
| **7** | **[Important]** `non_realisation_explanations` + ventilation `SmiTotals` (`minage` vs `annexes`) | **Partiellement traité** | Révision 3 (`plan:408-411, 415`), Décisions 15 h 33 (`plan:426-427`) | `[Constaté]` `detectAnnexGapsForDoc` et la file multi-mois sont ajoutés, et l'écriture d'écarts `pending` en mois clôturé est autorisée (`plan:427`). **Mais** : (a) `ExplicationNonRealise.tsx:385` écrit en dur `activity: MINAGE_ACTIVITY` — il faut aussi l'adapter pour les annexes ; (b) `plan:426` et `Rapport:56` citent **`285`** rendements faibles alors que col. 28 de `Données équilibrées` en porte **`278`** (et les défauts actuels de `yieldClassification.ts:21-22` sont `1,2 / 1,8 m`, pas `1,3 / 1,9 m`) ; (c) `failedBlasts.ts:147` ne lit toujours pas les `2 Sondage T28 — Raté` si ceux-ci doivent y figurer. |
| **8** | **[Important]** Ajouter les fichiers oubliés des Tâches 4, 5, 6, 7, 9 | **Traité** *(sauf `boulonnageReport.ts` liste Tâche 4)* | Tâche 4 (`plan:187`), Révision 3 (`plan:394, 396, 406`) | `[Constaté]` `rhCalculations.ts`, `consolidatedReportPdf.ts:349`, `failedBlasts.ts:184`, `nonRealisation.ts:106`, `Analytics.tsx:95`, `RotationHistoryMatrix.tsx`, `SectorsCompare`, `GlobalRankings`, `RHDossiersPremium`, `ExplosifsParPersonne`, `CompareView`, `ExcelExportButton` sont tous désormais couverts. |
| **9** | **[Important]** Tâche 8 (`direction`, transaction, `reel.done === true`, `Boulonnage.tsx`) | **Traité** | Tâche 8 (`plan:275, 279`), Révision 3 (`plan:401, 405-406`) | `[Constaté]` `sondageStatus` calculé, `done === true`, `reopenedAt`, décimales sur grillage (`1,3 m²`), `realHoles` sur `boulonnage[]` sont intégrés. *(Il reste à ajouter `sondageEnd: 'fini'` à l'import Tâche 10 pour les 8 sondages et à gérer les types d'annexes personnalisés de `plan:423` dans `readAnnexType`.)* |
| **10** | **[Important]** Pré-vol avant purge (`approval_requests`, `attachements` signés, `closures`, `production_seals`) | **Traité** | Tâche 10 (`plan:328-329`), Décisions 15 h 33 (`plan:424`) | `[Constaté]` Contrôles bloquants + dates de clôtures précisées (dernier jour du mois calendaire, mois importés ouverts). |
| **11** | **[Important]** Tests `tsx` supplémentaires (`explanations`, `rh-annexes`, `planPresence`) | **Traité** | Révision 3 (`plan:411, 419`), Tâche 9 (`plan:287`) | `[Constaté]` `scripts/explanations-test.ts`, `scripts/rh-annexes-test.ts` et le contrôle `detectPresenceGapsForDoc === 0` sont prévus. *(Restera à vérifier `scripts/meterage-test.ts:169` et `aggregates-test.ts:196` alignés sur la décision « ratée = 0 m ».)* |
| **12** | **[Mineur]** `plannedHoles` `4 m²` / `DF`, rattachement `Sondage n°`, plancher `CompareView` | **Partiellement traité** | Révision 3 (`plan:393, 416`) | `[Constaté]` `plannedHoles = trous × volées` et la liaison par `Sondage n°` (`456, 465 → 1`) sont ajoutés. **Mais** : (a) `plan:416` oublie d'écrire `reel.sondageEnd = 'fini'` sur les 8 lignes de fin de sondage, sans quoi `sondageStatus()` (`plan:279`) les verra tous `'en_cours'` ; (b) `allowedBars('Avancement')` (`plan:66`) exclut `1.2m` et `1.6m` alors que `Données équilibrées` contient `10` lignes `Avancement` avec barre `1,2 m` ou `1,6 m`. |

---

## B. Données équilibrées → plateforme (`Données équilibrées`, `1 785` lignes)

### B.1 Correspondance complète des 29 colonnes (`DATA_SMI_juillet-novembre_2026_equilibree.xlsx` → Firestore)

`[Constaté dans le classeur]` La feuille « Données équilibrées » comporte désormais **`1 785` lignes de données** (lignes Excel `4..1788`, dates du `2026-07-01` au `2026-11-30`, `151` jours uniques). Par rapport à la version précédente du classeur : la ligne `1068` (`24` retard sans amorces ni explosif) et la colonne `Détonateurs retard` ont été **supprimées**, et la colonne **`Explication rendement faible`** a été **ajoutée**.

| # | Colonne exacte | Valeurs constatées dans le classeur | Cible Firestore exacte | Écart / Risque |
|---|---|---|---|---|
| 1 | `Ligne du fichier` | Entier (`30..1790+`) | *Aucune cible directe* (ordre d'insertion / trace d'audit) | Sans cible — utile pour conserver l'ordre stable dans `postes[pk].minage[]`. |
| 2 | `Date` | Numéro de série Excel (`46204..46356`, `2026-07-01` → `2026-11-30`) | `production/{YYYY-MM-DD}` (`date` + ID), `non_realisation_explanations.date`, `daily_planning_sheets/{D-1}` | Convertir le serial Excel en UTC `YYYY-MM-DD` (aucun décalage horaire). |
| 3 | `Poste` | `1`, `2`, `3` | `postes.poste1` / `poste2` / `poste3` + `non_realisation_explanations.poste` | OK (`poste${Poste}`). |
| 4 | `Secteur` | `Imiter 1`, `Imiter 2`, `Imiter Est` (`0` vide) | `row.reel.sector`, `row.plan.sector`, `sectorGroup`, `chantiers.sector`, clé de `post.sectorChefs` / `post.planEncadrement.sectorChefs` | OK. |
| 5 | `Ouvrage (chantier)` | `72` noms uniques (`0` vide, `0` « SANS OUVRAGE ») | Résolu vers `chantier.id` → `row.reel.chantierId`, `row.plan.chantierId`, `chantierName`, collection `chantiers` | OK. |
| 6 | `Section (m²)` | Minage : `9` (`932`), `12` (`551`), `4` (`16`), `NULL` (`8` : `Cheminée 1337` × 7, `1183 Cheminée` × 1) ; Annexes : `NULL` (`278`) | `row.reel.gallerySize` et `row.plan.gallerySize` (sur chaque ligne de `minage[]`, `4 \| 9 \| 12 \| null`) + défaut sur `chantiers.section` | **Important** : `Planning.tsx:150`, `Production.tsx` et `ExcelExportButton.tsx` doivent accepter `4 \| 9 \| 12 \| null` (aujourd'hui `9 \| 12`) et `8` lignes de cheminée restent à `null` (= pas de théorique). |
| 7 | `Famille` | `Minage` (`1 507`), `Travaux annexes` (`278`) | Aiguille vers `postes[pk].minage[]` (`1 507`) ou `postes[pk].boulonnage[]` (`278`) | OK (`plan:7, 19-20`). |
| 8 | `Opération` | `Avancement` (`1 351`), `Creusement divers` (`143`), `Avancement Cheminée` (`13`), `Boulonnage` (`258`), `Sondage T28` (`14`), `Soutènement` (`2`), `Trou d'ancrage` (`2`), `Relevage et rectification` (`1`), `Mise à disposition` (`1`) | Minage : `row.reel.advanceType` & `row.plan.advanceType` ; Annexes : `row.reel.type` & `row.plan.type` | **Mineur/Important** : `10` lignes `Avancement` portent une barre `1,2 m` ou `1,6 m` (hors `allowedBars('Avancement')`), et `3` lignes `Avancement` sur `Brettelle RB158` ont `Section = 4`. |
| 9 | `Statut` | Minage : `Réalisé` (`1 193`), `Raté` (`314`) ; Annexes : `FAIT` (`256`), `NON FAIT` (`8`), `Réalisé` (`12` Sondage), `Raté` (`2` Sondage) | Minage `Raté` → `volee_ratee: true` (`0 m`, `0` volée) ; Sondage `Raté` → `volee_ratee: true` ; Boulonnage/MAD `NON FAIT` → `done: false` (`0` boulon) | **Important** : `Boulonnage.tsx` et `ExcelBoulonnage` (`Planning.tsx:183`) n'ont aujourd'hui ni `done`, ni `volee_ratee`. |
| 10 | `Cause` | `315` causes sur les lignes `Raté`/`NON FAIT`, **`9` `Raté` sans cause**, **`+ 1` ligne `FAIT` avec cause résiduelle** (ligne fichier `30`, `Boulonnage FAIT` 5 boulons qui garde `Faible air comprimé`) | `non_realisation_explanations/{gapId}` (si `Statut` est `Raté` ou `NON FAIT` et `Cause` non vide) | **Important** : **ne créer d'explication que pour les lignes `Raté` ou `NON FAIT`** (ignorer la `Cause` résiduelle de la ligne `30` devenue `FAIT`, sinon un doc orphelin est créé !). Ne **rien** créer pour les `9` sans cause. |
| 11–12 | `Chef (matricule)`, `Chef` | `465` lignes vides (`420` minage, `45` annexes) | `row.reel.chiefMatricule/Name` + `postes[pk].sectorChefs[secteur]` + miroir `planEncadrement.sectorChefs` | **Important** : un poste/secteur peut avoir une ligne avec chef et une ligne sans chef : ne jamais écraser un chef existant par un vide (`plan:417`). |
| 13–14 | `Mineur (matricule)`, `Mineur` | `4` lignes Minage sans mineur | `row.reel.minerMatricule/Name` + miroir `row.plan` | OK (`personnel/{mat}`). |
| 15–16 | `Aide (matricule)`, `Aide-mineur` | `23` lignes vides (`16` minage, `7` annexes) | `row.reel.assistantMatricule/Name` + miroir `row.plan` | OK (`personnel/{mat}`). |
| 17 | `Rendement (m)` | Minage : `1 450,72 m` (`0 m` sur les `314` ratées) ; Sondage T28 : `115,3 m` | Minage : `row.reel.realMeterage` (+ `row.plan.meterage` miroir) ; Sondage : `row.reel.sondageMeters` (ou `realMeters`, voir B.2) | **Attention** : `Tâche 8` (`plan:271`) nomme ce champ `realMeters` alors que `B.2` et `Production` utilisent `realMeterage` — uniformiser le nom exact dans `Tâche 8` et `Tâche 10`. |
| 18 | `Barre (m)` | Minage : `1.8` (`1 404`), `2.4` (`80`), `1.2` (`22`), `1.6` (`1`) ; Annexes : `1.8` (`243`), `1.2` (`2` ancrage), `NULL` (`33`) | Minage : `row.reel.barType` & `row.plan.barType` ; Ancrage : `anchorBar` (`1.2m`) | `[Constaté]` Les anciennes valeurs `0 / 1.5 / vide` sur minage ont déjà été corrigées en `1.8` dans le classeur (`Modifications`). |
| 19 | `Trous` | Minage : `30 069` ; Boulonnage : `4 338` ; Trou d'ancrage : `20` | Minage : `row.reel.realHoles` (+ `plannedHoles` miroir) ; Boulonnage : **`row.reel.realHoles`** (`plan:405`) ; Ancrage : `row.reel.anchorHoles` | **Important** : `ExcelBoulonnage` et `boulonnageReport.ts` n'ont pas encore `realHoles` ; à ajouter pour que `30 069 + 4 338 + 20 = 34 427` soit exact. |
| 20 | `Amorces` | `29 189` | `row.reel.amorces` (+ `row.plan.amorces` miroir) | OK (colonne `Détonateurs retard` supprimée conformément à `plan:429`). |
| 21 | `ANFO (kg)` | `38 478,5 kg` (minage seul) | `row.reel.anfo` (+ `row.plan.anfo` miroir) | OK. |
| 22 | `Tovex = Sigma 100 (kg)` | `4 014 kg` (minage seul) | `row.reel.tovex` (+ `row.plan.tovex` miroir) | OK. |
| 23 | `Boulons` | `4 840` (`Boulonnage`) | `row.reel.realBolts` (+ `plannedBolts` miroir) | OK. |
| 24 | `Grillage (m²)` | `735,3 m²` (inclut `1,3 m²` sur `Soutènement` ligne `294`) | `row.reel.grillageQuantity` (+ `hasGrillage: true` si `> 0`) | **Bloquant sans Révision 3** : `Boulonnage.tsx:83`, `boulonnageReport.ts:116,233`, `Production.tsx:2409`, `Planning.tsx:1924` arrondissent aujourd'hui à l'entier (`735 m²` au lieu de `735,3 m²`). |
| 25 | `Sondage n°` | `1..8` sur les `14` lignes `Sondage T28` | `chantiers.sondages[]` (`id`, `name = '1'..'8'`) + `row.reel.sondageId` / `sondageNumber` | OK (`456, 465` ratées liées au sondage `1`). |
| 26 | `Fin du sondage` | `'Fini'` sur `8` lignes (1 par sondage `1..8`), vide sur `6` lignes | **`row.reel.sondageEnd = 'fini'`** (ou `null`) | **Important** : `plan:416` oublie d'indiquer d'écrire `sondageEnd: 'fini'` sur ces 8 lignes ! Sans lui, `sondageStatus()` (`plan:279`) renverra `'en_cours'` pour tous les sondages importés. |
| 27 | `Volée` | `'Oui'` (`1 163`), `NULL` (`622`) | Correspond à `realRounds = 1` si `'Oui'` (et `isVolee`) | **Important — Voir B.2 sur les `16` lignes avec mètres sans explosif.** |
| 28 | `Explication rendement faible` | `'Non expliqué dans le fichier de suivi Google Sheets'` sur **`278`** lignes (`277` en `1,8 m` ≤ `1,3 m` dont `203` à `1,3 m`, `1` en `2,4 m` à `1,3 m` — toutes `Volée = 'Oui'`) | `non_realisation_explanations/{gapId}` (`gapType: 'rendement_faible'`, `status: 'explained'`, `cause: 'autre'`, `causeLabel` / `remarks` = texte de col. 28) | **Bloquant** : (a) `Rapport:56` et `plan:426` annoncent **`285`** alors que le classeur contient **`278`** lignes remplies (les `4` lignes à `1,3 m` sans explosif ne l'ont pas) ; (b) `yieldClassification.ts:21-22` vaut **`1,2 / 1,8 m`** par défaut, pas **`1,3 / 1,9 m`** ! Voir C et E. |
| 29 | `Modification` | Notes d'équilibrage | *Aucune cible Firestore* (audit d'import uniquement) | Sans cible (journaliser si souhaité). |

### B.2 Champs obligatoires de la plateforme absents des colonnes ou ambigus

1. **`realRounds` sur les `16` lignes `Minage Réalisé` avec `Rendement > 0` sans explosif (`22,36 m`, `Volée = NULL`) — `[Constaté dans le classeur et le code]`** :
   - Lignes fichier `56, 133, 214, 311, 443, 567, 569, 607, 643, 832, 845, 970, 1015, 1350, 1620, 1722` (`4` d'entre elles ont `1,3 m` : `56, 569, 845, 1015`).
   - Conformément à `plan:389` (`realRounds = 0`), ces `16` lignes comptent dans `realMeterage` (`+22,36 m`) mais PAS dans `realRounds` (`1 163`).
   - **Vérifications nécessaires dans le code actuel** :
     - `blastReview.ts:57` (`if (r?.volee_ratee || Number(r?.realRounds) > 0)`) ignore ces `16` lignes : `blastReview` perdra `22,36 m` (et `242` amorces portées sur certaines de ces lignes, ainsi que `32` amorces sur la ligne `1790` qui a `0 m` et `Volée = NULL`) par rapport à `daySummaries.ts` !
     - `chantierProgress.ts:136` (`rowReal`) fait `(Number(reel.realRounds !== undefined ? reel.realRounds : (... || 1)) || 1)` : **en JS, `0 || 1 === 1` !!** Même si l'import écrit `realRounds: 0`, `chantierProgress.ts:136` transformera `0` en **`1`**, faussant le compteur de volées (`+30` volées sur les `16` + `14` lignes sans explosif) si `rowReal` n'est pas corrigé pour utiliser `isVolee` !
     - `consolidatedReportPdf.ts:336`, `nonRealisation.ts:114` (`Math.max(1, ...)`), `rhDossier.ts` doivent tous garder `realRounds = 0` sans division par 0 et sans classer les `4` lignes à `1,3 m` (`56, 569, 845, 1015`) en `rendement_faible` (`plan:389, 396`).
2. **`row.reel.chargedHoles`** : absent du classeur (seule `Trous` existe). `ImportSMI` peut laisser `undefined` (vérifier `Production.tsx:2616` et `explosifsDeviation` pour qu'aucun `0` trompeur ne bloque).
3. **`row.reel.sondageEnd`** : absent du nommage dans `plan:416` mais présent en col. 26 (`Fin du sondage = 'Fini'`). Doit impérativement être écrit (`'fini'`) à l'import.
4. **`siteId = 'SMI'`** et **`status = 'scelle'`** (+ `production_seals/{YYYY-MM-DD}`) : absents du classeur → injectés à l'import.
5. **`settings/closures` (`2026-07` → `2026-11`)** : désormais tranché (`plan:424` = dernier jour du mois calendaire, mois importés laissés ouverts jusqu'à clôture manuelle par Yahya).
6. **`chantiers.plannedTotalMeterage`, `startDate`, `status`** : `plannedTotalMeterage: null` (ou `0`), `startDate = Premier jour`, `status = 'ouvert'` (`Chantiers_SMI_par_secteur.xlsx`). Attention à `Chantiers.tsx:279` qui bloque l'édition tant que `plannedTotalMeterage <= 0` (`plan:400` le corrige).

---

## C. Totaux par mois (`Totaux par mois` + `Mineurs et aides`) vs code actuel de la plateforme

`[Constaté dans le classeur]` La feuille « Totaux par mois » donne **7 totaux globaux identiques** entre fichier SMI et plateforme (`1 566,02 m` rendement total, `38 478,5 kg` ANFO, `4 014 kg` Tovex, `29 189` amorces, `34 427` trous tous confondus, `4 840` boulons, `735,3 m²` grillage) + la répartition plateforme (`1 450,72 m` minage, `115,3 m` sondage T28, `30 069` trous minage, `4 338` trous boulonnage, `20` trous ancrage, `1 163` volées avec ANFO/Sigma).

**Si on interroge les fonctions ACTUELLES du code (avant modifications des Tâches 1–9) sur les documents issus de « Données équilibrées », voici chaque écart exact :**

| Fonction / Fichier actuel | Indicateur(s) | Chiffre classeur | Chiffre code actuel | Raison exacte constatée dans le code (`fichier:ligne`) |
|---|---|---|---|---|
| `daySummaries.ts:70-77` | Minage (m, volées, ANFO, Tovex, amorces) | `1 450,72 m`, `1 163 v.`, `38 478,5 kg`, `4 014 kg`, `29 189` | **Exact sur ces 5 champs** *(mais `0` sur sondage, boulons, grillage, trous)* | `[Constaté]` Maintenant que les `3,8 m` des lignes `605, 660, 664` ont été déplacés hors des volées ratées, `daySummaries` retrouve `1 450,72 m` (si sondage est hors `minage[]`). En revanche, `daySummaries` ignore `byBar` (affiche `0` pour `1,2 m` / `1,6 m`), `byType` et les travaux annexes (`115,3 m` sondage). |
| `sectorAggregates.ts:88-105` | Minage par secteur + `m18/m24` + `r18/r24` | `Imiter 1`: `385,7 m` · `Imiter 2`: `518,42 m` · `Imiter Est`: `546,6 m` minage + `115,3 m` sondage = `661,9 m` | **Exact sur `realMet`/`anfo`/`tovex`** *(mais faux sur `m18/r18` et `0 m` sondage)* | `[Constaté]` `sectorAggregates.ts:99-100` envoie toutes les volées `1,2 m` et `1,6 m` (`23` lignes minage dont `Avancement Cheminée` et `1183 Cheminée`) dans **`m18 / r18`** via `normalizeBarType` ! Et il n'additionne jamais les `115,3 m` de sondage T28 d'`Imiter Est` (`661,9 m` impossible sans Tâche 8/9). |
| `chantierProgress.ts:112, 133-137` | Mètres & volées par chantier | `1 450,72 m`, `1 163 v.` | **`1 450,72 m`**, mais **volées fausses (`+16` ou `+30`)** et barres `1,2/1,6` classées `1,8 m` | `[Constaté]` `isRatee` vaut `0 m` désormais (cohérent avec le classeur qui a `0 m` sur les ratées !). **Mais** `rowReal` l. `136` fait `(Number(reel.realRounds !== undefined ? ... : ... ) || 1)` : sur les `16` lignes réalisées sans explosif (`realRounds: 0, meters > 0`), `0 || 1` renvoie **`1` volée fictive** ! Et l. `137` classe `1,2 m` / `1,6 m` en `'1.8m'` (ou `'2.4m'` si `>= 2.0`). |
| `rhDossier.ts:245-322` & `Mineurs et aides` | Totaux par mineur/aide & boulonnage | `Mineurs et aides` (totaux minage, volées, boulons, ANFO, `115,3 m` sondage à part) | **Faux sur `boulonnage.postes`**, **`m18/r18`**, **`anfo` théorique**, et **`sondageMeters` absent** | `[Constaté]` (1) `rhDossier.ts:304-322` boucle sur TOUT `post.boulonnage[]` sans filtrer par `type` : il compte les `14` sondages T28 (`OUSAID ABDELMAJID`: `+115,3 m` dans `sondage` sur le classeur, mais comptés comme **postes de boulonnage** dans `rhDossier.ts` !), les `2` ancrages, `1` MAD et `1` relevage comme des postes de boulonnage. (2) `rhDossier.ts:261` met les cheminées `1,2 m / 1,6 m` dans `m18/r18`. (3) `rhDossier.ts:259` appelle `theoOf(row)` qui utilise aujourd'hui `(section, bar)` sans `advanceType` (`Creusement divers` faux sur `143` lignes). |
| `boulonnageReport.ts:114-140, 233` | Boulons & Grillage | **`4 840` boulons**, **`735,3 m²` grillage** | **`4 840` boulons**, **`735 m²` grillage (`-0,3 m²`)** | `[Constaté]` `Math.round(num(l.grillage))` (l. `116`) et `AREA_FMT = '0;-0;"–"'` (l. `233`) écrasent `1,3 m²` (ligne `294`) en `1 m²` (`177 m²` en juillet au lieu de `177,3 m²`). Et `boulonnageReport.ts` ne filtre pas encore par `readAnnexType` (même si aujourd'hui seules `Boulonnage` et `Soutènement` ont `realBolts`/`grillageQuantity` > 0). |
| `failedBlasts.ts:147-184` | Volées ratées | **`314` minage ratées** + **`2` Sondage T28 ratés** (`316`) | **`314` minage ratées**, **`0` Sondage T28 raté** | `[Constaté]` `buildFailedBlastRegistry` s'appuie sur `detectMinageGapsForDoc` : il trouve bien les `314` ratées minage (`0 m`), mais ignore les `2` `Sondage T28 — Raté` (ainsi que les `8` annexes `NON FAIT`). |
| `nonRealisation.ts:93-121, 162` | Écarts à justifier (ratées + rendements faibles + annexes) | `314` ratées + `10` annexes (`2` sondages + `7` boul. + `1` MAD) + **`278`** rendements faibles (col. 28) | **`314` ratées**, **`0` annexe**, **`74` ou `282` rendements faibles** selon les seuils Admin ! | `[Constaté]` (1) `nonRealisation.ts:162` ignore `boulonnage[]` (`-10` écarts annexes). (2) `evaluateMinageRow` (`l. 114`) fait `Math.max(1, Number(r.realRounds) || 1)` sans vérifier `isVolee` : les **`4` lignes à `1,3 m` sans explosif** (`56, 569, 845, 1015`) sont signalées à tort si le seuil est `1,3 m`. (3) **Défaut actuel dans `yieldClassification.ts:21-22` = `1,2 / 1,8 m`** (seulement `~74` lignes `<= 1,2`), alors que col. 28 du classeur a été générée pour **`1,3 / 1,9 m`** (`278` lignes). |

---

## D. Volées ratées (`Volees_ratees_SMI_juillet-novembre_2026.xlsx`, `324` lignes)

### D.1 Décomposition exacte constatée dans le classeur

`[Constaté dans Volees_ratees_SMI]` **`324` lignes** (`315` expliquées + **`9` non expliquées**, toutes en septembre `2026-09-17, 21, 22`) :
- **`300` `Avancement — Raté`** (`Minage`) + **`14` `Creusement divers — Raté`** (`Minage`) = **`314`** → `Volées ratées + Explications`
- **`2` `Sondage T28 — Raté`** (`2026-08-05` et `2026-08-06`, `Traçage -440`, cause `Préparation de chantier`, `Sondage n° = 1`) → `Explications (travaux annexes)`
- **`7` `Boulonnage — NON FAIT`** (`3` juil., `2` août, `1` sept., `1` nov.) → `Explications (travaux annexes)`
- **`1` `Mise à disposition — NON FAIT`** (`2026-09-06`, `Accès vers LP -440`, cause `Purge`) → `Explications (travaux annexes)`

*(Remarque sur `Données équilibrées` col. `Cause` : la ligne fichier `30` — `Boulonnage FAIT` avec `5` boulons — porte encore `Faible air comprimé` dans col. 10, d'où `87` occurrences dans `Données équilibrées` contre `86` dans `Volees_ratees_SMI`. L'import ne doit lire `Cause` que lorsque `Statut` vaut `Raté` ou `NON FAIT`.)*

### D.2 Identifiants exacts, affichage dans Explications / Volées ratées, et manques restants du plan

1. **Identifiants exacts (`[Constaté dans nonRealisation.ts:170-173]` et `plan:409, 415`)** :
   - Minage (`314` ratées + `278` rendements faibles) : `${date}_${pKey}_${cleanChantierId}_minage` (suffixe `__${idx}` sur `postes[pKey].minage[]` si un même chantier apparaît plusieurs fois sur le même poste). Révision 3 (`plan:415`) corrige le risque de collision (cas réel `2026-11-21 | poste2 | 530 RECOUPE NICHE2`) en générant les IDs directement via `detectMinageGapsForDoc(doc)`.
   - Annexes (`8` `NON FAIT` + `2` `Sondage T28 Raté`) : Révision 3 (`plan:409`) ajoute `detectAnnexGapsForDoc(doc)` avec ID `${date}_${poste}_${chantierId}_annexe_${type}` (`__${idx}` si doublon).
   - **Manque dans le plan (`ExplicationNonRealise.tsx:385`, `important`)** : `saveOne` dans `ExplicationNonRealise.tsx:385` écrit en dur `activity: MINAGE_ACTIVITY, activityLabel: MINAGE_ACTIVITY_LABEL` (`'minage'`, `'Forage & Minage'`) et `getCausesForKind(gap.kind)` (`CAUSES_VOLEE_RATEE`) ne contient pas encore les **`18` libellés réorganisés** listés à `plan:428`. Il faut mettre à jour `ExplicationNonRealise.tsx` pour enregistrer `gap.activity` / `gap.activityLabel` sur les annexes et charger les causes depuis `settings/platform` (`plan:428`).
2. **Les `9` ratées non expliquées (`sept. 2026`) et les `8` NON FAIT annexes (`bloquant` si incomplet)** :
   - **`ExplicationNonRealise.tsx:342` et `firestore.rules:236-240`** : Révision 3 (`plan:410`) prévoit la file multi-mois dans `Layout.tsx` et `ExplicationNonRealise.tsx`, et Décisions 15 h 33 (`plan:427`) autorise de justifier une ligne **`pending`** même si son mois est clôturé tout en verrouillant une ligne déjà résolue. Or aujourd'hui `isLocked(gap)` (`ExplicationNonRealise.tsx:342`) bloque TOUTE ligne en mois clôturé (même `pending`) : il faut modifier `isLocked(gap)` en `isDateInClosedMonth(gap.date, closures) && gap.status !== 'pending'` (côté `firestore.rules:239`, aucune règle ne bloque le mois clôturé aujourd'hui).
   - **`FailedBlasts.tsx` vs `2` Sondages T28 ratés** : `Volees_ratees_SMI` classe les `2` sondages ratés dans `Explications (travaux annexes)`, et `failedBlasts.ts:147` ne lit que `detectMinageGapsForDoc` (`314` ratées minage). Confirmer que `FailedBlasts.tsx` reste limité aux `314` volées ratées de minage (cohérent avec le titre « Volées ratées » et la colonne `Page de la plateforme` du classeur `Volees_ratees_SMI`).
3. **Les `278` vs `285` rendements faibles (`important`)** :
   - `Données équilibrées` col. 28 pré-remplit `278` explications (`'Non expliqué dans le fichier de suivi Google Sheets'`), tandis que `plan:426` et `Rapport:56` mentionnent `285` et que `yieldClassification.ts:21-22` a pour défauts **`1,2 m` et `1,8 m`** (et non `1,3 m` et `1,9 m` !). Si l'Administration n'est pas réglée à `1,3 / 1,9 m` avant l'import, `detectMinageGapsForDoc` ne verra pas les `203` lignes à `1,3 m` (`plan:426`).

---

## E. Nouveaux risques liés aux décisions de l'après-midi (`plan:366-432`)

1. **Type d'avancement obligatoire seulement si le chantier fait du minage (`plan:371, 399`)** :
   - `[Constaté]` `6` chantiers sur `72` (`Accès 1316`, `1163 Cheminée`, `1164 Accès vers Chemineé`, `540 BASSIN`, `Cheminée 340`, `Cheminée 410`) n'ont que des travaux annexes (`advanceTypes: []`). Révision 3 (`plan:399`) autorise `[]` et filtre les listes Minage sur `advanceTypes.length > 0`.
   - **Risque restant (`mineur`)** : les sélecteurs de chantier dans `Boulonnage.tsx`, `Planning` (onglet Travaux annexes) et `Production` (onglet Travaux annexes) doivent continuer à afficher ces `6` chantiers (`chantierAdvanceTypes()` ne doit PAS inventer `['Avancement']` sur un chantier explicitement créé avec `advanceTypes: []` — `plan:217` l'indique pour les « anciens documents » ; il faut limiter le repli `['Avancement']` au cas `advanceTypes === undefined` seulement, pas `advanceTypes.length === 0` !).
2. **Section portée par chaque LIGNE de minage (`plan:372, 402`)** :
   - `[Constaté]` `5` chantiers ont à la fois `9 m²` et `12 m²`, `Brettelle RB158` a `4 m²`, et `8` lignes de minage (`Cheminée 1337` × 7, `1183 Cheminée` × 1) gardent `Section = NULL`.
   - **Risque restant (`important`)** :
     - Dans `EspaceDT.tsx:1194-1199` (`saveAttachement`) et `AttachementsView.tsx:18, 1365`, Révision 3 (`plan:402`) passe le cumul `4 / 9 / 12 / sans section` par ligne. Mais `AttachementsView` saisit aujourd'hui **un seul métrage géomètre par chantier** (`metrageGeometre`) et l'UI affiche un badge `section` unique par chantier : un chantier mixte `9 + 12 m²` ou avec `8` lignes sans section doit afficher `'Mixte (9/12 m²)'` ou `'—'` sans forcer `9` ou `12`.
     - `Planning.tsx:150`, `Production.tsx` et `ExcelExportButton.tsx` doivent tous typer `gallerySize: SectionM2 | null` (`4 | 9 | 12 | null`), et `explosifsDeviation.ts:43` (`gabaritOfMinageRow`) ne doit pas retomber sur la section du chantier quand la ligne est explicitement `section: null` (sinon les `8` lignes de `Cheminée 1337` / `1183 Cheminée` n'ont déjà pas de section sur le chantier, mais une future ligne volontairement sans section pourrait hériter à tort).
3. **Explosifs théoriques `type × section × barre` (`Creusement divers`, `plan:373-377, 392-393`) et barres `1,2 m` / `1,6 m` sur `Avancement` (`important`)** :
   - `[Constaté dans Données équilibrées]` `10` lignes ont `Opération = 'Avancement'` avec `Barre = 1,2 m` (`832, 940, 543, 552, 560, 574, 587, 1546, 1560`) ou `1,6 m` (`1519`), et `3` lignes `Avancement` sur `Brettelle RB158` ont `Section = 4 m²` (`1100, 1546, 1560`).
   - **Risque** : si `allowedBars('Avancement')` interdit `1.2m` / `1.6m` dans `Planning.tsx` / `Production.tsx`, ouvrir ou modifier une de ces `10` lignes importées viderait sa barre ; et dans `defaultTheoreticalExplosives(type, section, bar)`, ces combinaisons retournent `null` (sans plantage si `null` est bien géré).
   - **Action** : vérifier en Tâche 6/8 que l'édition d'une ligne existante conserve une barre importée hors liste si non modifiée (ou demander à Yahya si ces `10` lignes restent `Avancement` et `4 m²` sans théorique).
4. **Grillage décimal autorisé (`1,3 m²`, `plan:370, 406`)** :
   - `[Constaté]` `plan:26` et `plan:406` autorisent désormais la décimale au dixième sur le grillage ; `Production.tsx:2409, 5661`, `Planning.tsx:1924`, `Boulonnage.tsx:83` (`whole`), `boulonnageReport.ts:116, 233` sont tous identifiés dans Révision 3. Risque résiduel : vérifier `Planning.tsx:5294` (`step` sur input grillage) et `fmtNum(..., 1)` dans `Boulonnage.tsx:453` pour afficher `735,3 m²` (et `177,3 m²` en juillet) sans `.0` disgracieux sur les entiers (`342 m²`).
5. **Trous du boulonnage (`4 338` trous) et champ `holes` (`plan:369, 405`)** :
   - `[Constaté]` `plan:405` ajoute `realHoles` sur `postes[pk].boulonnage[]` et précise de ne jamais les mélanger avec les trous de minage. **Risque (`mineur/important`)** : s'assurer que `boulonnageReport.ts` et `Boulonnage.tsx` restent inchangés sur les totaux boulons/grillage et affichent les trous de boulonnage dans un compteur distinct (et que `ImportSMI` additionne `minage.realHoles + boulonnage.realHoles + ancrage.anchorHoles = 34 427`).
6. **Ratées non justifiées affichées quel que soit l'âge du mois (`plan:379-380, 410, 427`)** :
   - `[Constaté]` Bloqué dans le code actuel par `Layout.tsx:431-462` (filtre mois courant), `ExplicationNonRealise.tsx:193` (filtre `filterMonth`), `ExplicationNonRealise.tsx:451` (`!isDateInClosedMonth` dans `pendingQueue`) et `ExplicationNonRealise.tsx:342` (`isLocked(gap)`).
   - **Risque restant (`important`)** : `Layout.tsx:438-469` s'abonne au mois courant uniquement ; si on ajoute un second listener sur tout `production` pour compter les anciens écarts, attention au quota Spark (`50 000` lectures/jour) si chaque connexion lit les `151+` documents `production` à chaque chargement d'application ! Mieux : requêter uniquement les registres scellés ou garder un cache / filtre raisonnable (151 docs × quelques utilisateurs/jour reste ~1 000 lectures, acceptable, mais à mesurer avec `npm run perf:volume`).
7. **8 lignes dont l'ouvrage a été attribué par Yahya + 4 notes restantes dans `Effectif_SMI_38_personnes.xlsx`** :
   - `[Constaté]` Dans `Données équilibrées`, il n'y a plus aucune ligne « SANS OUVRAGE » (`72` chantiers exacts). Dans `Effectif_SMI_38_personnes.xlsx`, `10` (`AIT ALI OULHAJ ELHOUSSAINE`) est corrigé, mais `4` matricules (`4 HAMZA IDIR`, `9 AFROU ALI`, `13 DAHNICH OMAR`, `21 TAMAAI ELHOUSSAINE`) portent encore une note dans la colonne `À vérifier` (simple mise à jour de `nom`/`prenom` possible ensuite sans casser le matricule).
8. **Types d'annexes dynamiques dans Administration (`plan:423`) vs `operationTypes.ts` (`important`)** :
   - `[Constaté]` `Décisions 15 h 33` (`plan:423`) prévoit désormais que `ANNEX_TYPES` devient une liste réglable dans `settings/platform.annexTypes` (6 types par défaut + ajout possible de types personnalisés avec équipe, `FAIT / NON FAIT`, heures, remarque). Or les Tâches 1, 2, 7 et 8 du plan ne contiennent pas encore d'étape Admin pour éditer `annexTypes`, ni de gestion des types personnalisés dans `readAnnexType` (qui sinon convertirait tout type personnalisé en `'Boulonnage'`), `Planning.tsx`, `Production.tsx` et `Boulonnage.tsx`.

---

## F. Ordre et faisabilité d'ici demain soir (4 décembre soir)

**Objectif réaliste** : permettre à SMI de consulter ses **5 mois (juillet–novembre 2026)** avec **0 écart** sur toutes les pages, sans casse en production.

1. **Lot 1 — Correctifs pré-import obligatoires (à livrer avant Tâche 10)** :
   - **Corriger l'ouverture des 4 `.xlsx` sous `exceljs`** (sinon Tâche 10 plante au chargement de chaque fichier).
   - **Tâches 1 & 2** : `operationTypes.ts` (`4 | 9 | 12 | null`, `5` barres, `parseBar`, `readAdvanceType`, `readAnnexType` tolérant `annexTypes`, `isVolee`), `explosivesKey(type, section, bar)` avec `Creusement divers`, réglages Admin (`1,3 / 1,9 m` si souhaité, `18` causes réorganisées de `plan:428`, `annexTypes`).
   - **Tâches 3 & 4 (socle calcul & lecture)** : `PlatformSettingsContext` sur les 8 pages, `theoreticalAnfo` en `(type, section, bar)`, `rowReal` (`chantierProgress.ts:136`) corrigé pour ne pas transformer `realRounds = 0` en `1` tout en gardant `ratée = 0 m` (retirer les scories `3,8 m` de `plan:169, 196, 396`), `boulonnageReport.ts` et `Boulonnage.tsx` décimaux pour le grillage, `rhDossier.ts` filtrant `post.boulonnage` dès Tâche 8, `nonRealisation.ts` + `ExplicationNonRealise.tsx` + `Layout.tsx` (annexes `NON FAIT`, multi-mois `pending` autorisé même en mois clôturé).
   - **Tâche 5 & 8 (schéma minimal compatible)** : `Chantiers` (`advanceTypes: []` permis pour les `6` chantiers annexes, objectif facultatif), `boulonnage[]` (`realHoles`, `done`, `volee_ratee`, `sondageEnd`), et **`Tâche 10` (`ImportSMI.tsx`)** lisant `Données équilibrées` + col. 28 + `sondageEnd: 'fini'` + `boulonnage FAIT` (ligne `30`) sans lire sa `Cause` résiduelle.
2. **Lot 2 — Si le temps manque le 4 déc. soir (mais à finir avant reprise de saisie ou paie)** :
   - UI complète des formulaires `Planning.tsx` (Tâche 6–7) pour saisir de nouveaux `Creusement divers` / `Sondage T28` / `annexTypes` personnalisés, et enrichissement visuel détaillé de `RHDossiersPremium` / `AttachementsView` (`4 m²` / sondage Tâche 11), **à condition** que les écrans consultés par SMI en lecture (`Chantiers`, `Production`, `Boulonnage`, `Explications`, `Volées ratées`, `Espace DT`, `Analyse`) utilisent déjà tous le nouveau moteur sans perte de données ni faux positifs.

---

## Liste priorisée des corrections à apporter au plan

1. **[Bloquant — `package.json:22`, `node_modules/exceljs/lib/xlsx/xlsx.js:100`, `plan:9, 296, 300`]**
   - **Problème** : Les 4 fichiers `.xlsx` de `docs/superpowers/reprise/` font planter `exceljs` 4.4.0 (`Cannot read properties of undefined (reading 'anchors')`) à cause de `Target="/xl/drawings/drawing*.xml"` dans les `.rels`.
   - **Correction proposée** : Réparer les 4 `.xlsx` (cibles relatives ou sans dessin) ou ajouter dans `parseSmi.ts` (et `smi-import-test.ts`) un prétraitement du buffer zip (ou basculer la lecture d'import sur un lecteur tolérant) avant `workbook.xlsx.load`.

2. **[Bloquant — `plan:33, 430` vs `plan:169, 196, 396` & `chantierProgress.ts:136`]**
   - **Problème** : `plan:33` et `plan:430` retirent la règle des ratées avec métrage (`Données équilibrées` a désormais `0 m` sur toutes les ratées), mais `plan:169` (`meterage-test.ts`), `plan:196` (`aggregates-test.ts` à `4,1 m`) et `plan:396` (`Révision 3` sur `failedBlasts.ts` et `nonRealisation.ts`) maintiennent encore l'ancienne règle. Par ailleurs, `chantierProgress.ts:136` fait `Number(...) || 1`, transformant `realRounds: 0` en `1` sur les `16` lignes sans explosif.
   - **Correction proposée** : Supprimer les mentions de ratée avec métrage aux lignes `169, 196, 396` (garder `0 m` sur `volee_ratee: true` partout), passer `aggregates-test.ts` à `4,1 - ratée` ou `ratée = 0 m`, et corriger `chantierProgress.ts:136` pour respecter `realRounds === 0` (et `isVolee`).

3. **[Bloquant — `plan:426`, `Rapport:56`, `yieldClassification.ts:21-22`, col. 28 de `Données équilibrées`]**
   - **Problème** : `plan:426` et `Rapport:56` indiquent **`285`** rendements faibles et s'appuient sur « les seuils d'Administration au moment de l'import », alors que : (a) `yieldClassification.ts:21-22` a `1,2 m / 1,8 m` par défaut (et non `1,3 m / 1,9 m`), et (b) la colonne 28 de `Données équilibrées` contient **`278`** lignes pré-remplies (`277` en `1,8 m` ≤ `1,3 m` + `1` en `2,4 m` ≤ `1,9 m`, toutes avec `Volée = 'Oui'`), et exclut les `4` lignes à `1,3 m` sans explosif.
   - **Correction proposée** : Aligner le chiffre du plan/rapport (`278` avec `isVolee` et seuils `1,3 / 1,9 m`) et préciser si `ImportSMI` crée les explications de rendement faible directement d'après la colonne 28 (`278` lignes) ET/OU vérifie/exige que les seuils Admin soient à `1,3 / 1,9 m` avant d'importer.

4. **[Important — `Données équilibrées` ligne `30` (`Cause` sur `FAIT`) & col. 26 `Fin du sondage` (`plan:416`)]**
   - **Problème** : (a) La ligne fichier `30` (`2026-07-01`, `Boulonnage`, `FAIT`, `5` boulons) contient encore `Cause = 'Faible air comprimé'` dans `Données équilibrées` ; (b) `plan:416` crée les `8` sondages de `Traçage -440` sans mentionner d'écrire `reel.sondageEnd = 'fini'` pour les `8` lignes marquées `Fin du sondage = 'Fini'`, ce qui laisserait tous les sondages `'en_cours'` selon `sondageStatus()` (`plan:279`).
   - **Correction proposée** : En Tâche 10, n'émettre d'explication que pour les écarts retournés par `detectMinageGapsForDoc` / `detectAnnexGapsForDoc` (donc jamais sur un `Boulonnage FAIT`), et mapper `Fin du sondage === 'Fini'` sur `reel.sondageEnd = 'fini'`.

5. **[Important — `ExplicationNonRealise.tsx:342, 385`, `nonRealisation.ts:49`, `plan:427-428`]**
   - **Problème** : (a) `ExplicationNonRealise.tsx:342` bloque toute écriture en mois clôturé (même `pending`), contredisant `plan:427` ; (b) `l. 385` écrit en dur `activity: 'minage'` même pour une annexe ; (c) `CAUSES_VOLEE_RATEE` (`nonRealisation.ts:49`) ne contient pas encore les `18` causes réglables de `plan:428`.
   - **Correction proposée** : Ajouter explicitement ces 3 points à la Tâche 8 / étape « Explications et volées ratées » (l. 408–411) et à la Tâche 2 (causes réglables en Admin).

6. **[Important — `plan:423` (`settings/platform.annexTypes` dynamique) vs `readAnnexType` & UIs]**
   - **Problème** : `Décisions 15 h 33` (`plan:423`) rend la liste des Travaux annexes extensible dans Administration, mais aucune tâche (2, 7, 8) ne prévoit la saisie Admin de `annexTypes` ni le fait que `readAnnexType` ne doit pas écraser un type personnalisé en `'Boulonnage'`.
   - **Correction proposée** : Ajouter une sous-étape en Tâche 2 (Admin `annexTypes`) et adapter `readAnnexType` / `Planning` / `Production` / `Boulonnage` pour conserver les types personnalisés avec les champs communs (`team`, `done`, `hours`, `remarks`).

7. **[Important — `blastReview.ts:57` sur les `16` lignes sans explosif (`22,36 m`) & ligne `1790` (`32` amorces)]**
   - **Problème** : `collectBlastRows` filtre `r?.volee_ratee || Number(r?.realRounds) > 0`, excluant les `16` lignes réalisées sans explosif (`realRounds: 0`, `22,36 m`) et les `32` amorces de la ligne `1790`, créant un écart de `22,36 m` entre `EspaceDT` (`blastReview` / PDF mensuel) et `daySummaries` / `Totaux par mois`.
   - **Correction proposée** : Inclure dans Tâche 4 la vérification/adaptation de `blastReview.ts:57` (sommer les mètres et amorces de toutes les lignes de minage tout en n'ajoutant `1` au compteur `rounds` que si `isVolee(row)`).

8. **[Mineur/Important — `plan:66, 217, 235` : `Avancement` avec barre `1,2 / 1,6 m` (`10` lignes) et `advanceTypes: []`]**
   - **Problème** : `Données équilibrées` contient `10` lignes `Opération = 'Avancement'` avec barre `1,2 m` ou `1,6 m` (et `3` lignes `Avancement` à `4 m²` sur `Brettelle RB158`) que `allowedBars('Avancement')` exclut en Tâche 6 ; et `chantierAdvanceTypes` (`plan:217`) ne doit pas renvoyer `['Avancement']` si `c.advanceTypes` vaut explicitement `[]` (cas des `6` chantiers annexes).
   - **Correction proposée** : Clarifier `chantierAdvanceTypes(c)`: repli `['Avancement']` seulement si `!Array.isArray(c.advanceTypes)` (ancien doc) ; en Tâche 6/8, conserver l'option déjà présente sur une ligne importée pour ne pas effacer `1.2m`/`1.6m` à l'ouverture.

9. **[Mineur — Nettoyage des sections historiques du plan (`plan:303-315, 320, 344-363`)]**
   - **Problème** : Les anciennes lignes de Tâche 10 (`Base données`, `Sondage T28`, `1 449,52 m`, `1 158 volées`, `« Choix faits par Claude »`) coexistent encore avec `Révision 3` et `Décisions 15 h 33`, ce qui expose un agent d'exécution à appliquer des règles obsolètes.
   - **Correction proposée** : Marquer explicitement les paragraphes `plan:302-315`, `320`, `342-363` comme remplacés par « Décisions du 3 décembre après-midi », « Révision 3 » et « Décisions 15 h 33 ».

---

## Questions pour Yahya

1. **Pourquoi `278` dans la colonne `Explication rendement faible` du classeur vs `285` dans le plan (`plan:426`) et le rapport (`l. 56`), et quels seuils Admin pour les 5 mois ?**
   - Dans `Données équilibrées`, **`278`** lignes (`277` en `1,8 m` ≤ `1,3 m`, `1` en `2,4 m` à `1,3 m`, toutes avec `Volée = 'Oui'`) portent l'explication « Non expliqué dans le fichier de suivi Google Sheets », et **`4`** autres lignes à `1,3 m` sans explosif n'en ont pas. Or le code actuel (`yieldClassification.ts:21-22`) a `1,2 m` et `1,8 m` par défaut. Doit-on régler les seuils Admin à **`1,3 m` / `1,9 m`** avant l'import et importer directement les **`278`** explications de la colonne 28 ?
2. **Les `10` lignes `Avancement` avec barre `1,2 m` ou `1,6 m` et les `3` lignes `Avancement` à `4 m²` dans `Données équilibrées` :**
   - S'agit-il bien de lignes à garder en `Opération = Avancement` (par exemple `Cheminée 1337` et `1183 Cheminée` dans `Chantiers_SMI_par_secteur.xlsx`), sans explosifs théoriques ni blocage si on les édite plus tard ?
3. **`blastReview.ts` (`EspaceDT` / PDF mensuel) sur les `16` lignes de minage réalisées sans explosif (`22,36 m`) :**
   - Confirme-t-on que le total de métrage dans l'onglet Tirs / PDF mensuel de l'Espace DT doit aussi inclure ces `22,36 m` (pour afficher `1 450,72 m` comme `Totaux par mois` et `daySummaries`), tout en gardant le compteur de volées à `1 163` ?
4. **Les `2` lignes `Sondage T28 — Raté` (5 et 6 août) :**
   - Doivent-elles apparaître uniquement dans **Explications** (onglet / filtre travaux annexes, comme indiqué dans `Volees_ratees_SMI`), ou aussi dans le tableau de la page **Volées ratées** (qui aujourd'hui n'affiche que les `314` ratées de minage) ?
5. **Les `4` matricules marqués `À vérifier` dans `Effectif_SMI_38_personnes.xlsx` (`4 HAMZA IDIR`, `9 AFROU ALI`, `13 DAHNICH OMAR`, `21 TAMAAI ELHOUSSAINE`) :**
   - Garde-t-on ces découpes telles quelles pour l'import de demain (sachant que le nom/prénom pourra être ajusté ensuite dans `personnel/{mat}` sans toucher aux matricules `4, 9, 13, 21`) ?
