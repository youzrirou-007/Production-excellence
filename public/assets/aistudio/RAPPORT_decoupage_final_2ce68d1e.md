# Rapport final : découpage du Registre et de la Planification (étapes 1 à 8)

**Projet** : Production HydroMines / HYDROSMI (site SMI Imiter)
**Date** : 13/12/2026
**Base de départ** : `f37c678`, le code du ZIP du 13/12/2026
**Livraison** : `MAJ_decoupage_final.zip` (77 fichiers), plus 4 suppressions à faire à la main
**Plan suivi** : `2026-12-13-decoupage-registre-planification-v3.md`, relu par Gemini (verdict « prêt à exécuter »)

---

## 1. En bref

- **Seulement du rangement.** Aucun texte, aucun calcul, aucune couleur et aucune écriture Firestore n'a changé. Le code a été déplacé **mot pour mot** dans 69 fichiers sous `src/features/`.
- **Taille des pages :**
  - `src/pages/Planning.tsx` passe de **6 254 à 758 lignes** ;
  - `src/pages/Production.tsx` (Registre journalier) passe de **6 512 à 800 lignes** ;
  - le plus gros des nouveaux fichiers fait 604 lignes (objectif du plan : environ 600).
- **Écrans comparés.** La vraie page a été dessinée **avant et après** le découpage, avec les vraies fiches :
  - 60 écrans comparés : 5 dates, 2 pages, 6 écrans chacune (vue initiale et les 5 onglets) ;
  - **60/60 sont identiques au caractère près**.
- **Écritures comparées.** Les gravures (Planification) et le scellement (Registre) ont été rejoués : les écritures demandées à la base sont **identiques** entre les deux versions.
- **Contrôles automatiques** : compilation, `npm run build`, budget de taille (91 fichiers JS, comme avant), test de volume et **14/14 tests** : tout est vert.

---

## 2. Comment appliquer

### 2.1 Le ZIP (77 fichiers, chemins complets, à décompresser à la racine du projet)

**Remplacés (4)** :
- `firebase.json` : `assets/aistudio/**` n'est plus publié sur le site ;
- `src/pages/Planning.tsx` ;
- `src/pages/Production.tsx` ;
- `scripts/chantier-activity-test.ts` : test rendu autonome.

**Nouveaux (73)** :

| Dossier | Fichiers |
|---|---|
| `src/features/shared/workbook/` | `buckets.ts`, `dates.ts` |
| `src/features/planification/` | `types.ts` |
| `src/features/planification/lib/` | `defaults.ts`, `differences.ts`, `explosives.ts`, `extraction.ts`, `mobilised.ts`, `planOps.ts`, `print.ts`, `rows.ts`, `sectors.ts`, `validationReport.ts` |
| `src/features/planification/actions/` | `duplicate.ts`, `history.ts`, `load.ts`, `save.ts` |
| `src/features/planification/editing/` | `cells.ts`, `keyboard.tsx`, `rows.ts` |
| `src/features/planification/hooks/` | `derived.ts`, `subscriptions.ts`, `ui.ts`, `workbook.ts` |
| `src/features/planification/sheets/` | `MinageSheet.tsx`, `DeblayageSheet.tsx`, `ExtractionSheet.tsx`, `MaintenanceSheet.tsx`, `BoulonnageSheet.tsx` |
| `src/features/planification/components/` | `AnnexDetailCell.tsx` (déplacé), `Modals.tsx`, `PlanningHeader.tsx`, `StatusBanner.tsx`, `SummaryBar.tsx`, `Time24Input.tsx`, `Workbook.tsx` |
| `src/features/registre/` | `types.ts` |
| `src/features/registre/lib/` | `anomalies.ts`, `encadrement.ts`, `fromPlan.ts`, `hours.ts`, `rows.ts`, `time.ts` |
| `src/features/registre/actions/` | `bridge.ts`, `load.tsx`, `seal.tsx`, `unseal.ts` |
| `src/features/registre/editing/` | `cells.ts`, `keyboard.ts`, `rows.ts` |
| `src/features/registre/hooks/` | `derived.ts`, `subscriptions.ts`, `workbook.ts` |
| `src/features/registre/sheets/` | `MinageTab.tsx`, `DeblayageTab.tsx`, `ExtractionTab.tsx`, `MaintenanceTab.tsx`, `BoulonnageTab.tsx`, `minage.tsx`, `deblayage.tsx` |
| `src/features/registre/components/` | `AnnexRealCell.tsx` (déplacé), `Dialogs.tsx`, `EmployeeCell.tsx`, `FooterTray.tsx`, `HistoryTable.tsx`, `PresencePanel.tsx`, `RegistreHeader.tsx`, `TimeSelect.tsx`, `Workbook.tsx` |
| `scripts/` | `planification-pure-test.ts`, `decoupage-etape4-test.ts` |
| `scripts/fixtures/` | `planification-pure.golden.json`, `decoupage-etape4.golden.json` |

### 2.2 À supprimer à la main (4 fichiers et 2 dossiers vides)
1. `public/assets/aistudio/2026-12-13-decoupage-registre-planification-v2_e0eec26b.md`
2. `public/assets/aistudio/2026-12-13-decoupage-registre-planification_1d8dfa2c.md`
3. `src/components/planning/AnnexDetailCell.tsx`, puis le dossier `src/components/planning/`
4. `src/components/registre/AnnexRealCell.tsx`, puis le dossier `src/components/registre/`

**Application déjà testée** : le code du 13/12 a été repris, le ZIP décompressé par-dessus et les suppressions faites. Le résultat est identique, fichier pour fichier, au dépôt vérifié. La compilation, le build et les tests passent.

### 2.3 Avant de déployer : la recette sur la vraie base (section 9)
Le plan v3 l'impose pour les étapes 5 à 8 : le banc d'essai ne remplace jamais les vraies règles Firestore.

---

## 3. La méthode : déplacer sans rien changer

Trois outils, hors du dépôt, avec une preuve automatique pour chacun.

| Ce qui est déplacé | Comment | Pourquoi c'est équivalent |
|---|---|---|
| **Fonctions** (chargement, enregistrement, scellement, cellules, lignes, clavier…) | Le corps est recopié tel quel dans un module, avec une seule ligne ajoutée en tête : `const { … } = deps;`. La page garde une **enveloppe d'une ligne**, de même nom et de même signature : `const confirmSave = (force = false) => confirmSaveImpl({ … }, force);` | L'enveloppe est recréée à chaque rendu, comme la fonction d'origine, et elle passe les mêmes valeurs au moment de l'appel. Pas de `async` ajouté, donc aucun délai en plus. |
| **Blocs d'affichage** (feuilles, en-têtes, fenêtres) | Le JSX est recopié tel quel dans une fonction de rendu. Dans la page, un appel `{renderMinageSheetImpl({ … })}` prend sa place. | Une fonction appelée (et **pas** un nouveau composant) produit le même arbre, au même moment du rendu, avec les mêmes `key`. React ne voit aucune différence et rien n'est remonté. |
| **Effets et valeurs mémorisées** (`useEffect`, `useMemo`) | L'appel est recopié tel quel dans un petit hook (`useCatalogsEffect`, `useArchiveRows`…), lui-même appelé **à la même place** dans la page. | Ordre des hooks identique (48 pour la Planification, 33 pour le Registre), mêmes listes de dépendances, mêmes valeurs. |

**Refus automatiques.** L'outil refuse de déplacer un morceau dans ces cas :
- il appelle un autre hook ;
- il contient un `import()` dynamique ou `import.meta`, dont le chemin est relatif à la page ;
- il lit une variable modifiable (`let`) ou il réaffecte une variable de la page ;
- il dépend d'un type déclaré dans le composant ;
- **pour un hook** : il lit une variable déclarée plus bas dans la page, qui n'existerait pas encore au moment du rendu ;
- il utilise une déclaration de niveau fichier non importée.

---

## 4. Ce qui a été fait, étape par étape (plan v3)

| Étape | Contenu |
|---|---|
| Avant | Correctif de déploiement : `assets/aistudio/**` n'est plus publié ; le test chantier-activity est autonome. |
| 1 | Fonctions pures (dates, godets, secteurs, explosifs, lignes), avec un test de caractérisation sur 151 fiches réelles. |
| 2 | Types des lignes planifiées et réalisées, rangés par page **sans fusion** (comparaison champ par champ dans le rapport précédent). |
| 3 | Petits composants : `EmployeeCell`, `TimeSelect`, `Time24Input` ; `AnnexRealCell` et `AnnexDetailCell` migrés ; `getBucketCapacity` unifié (équivalence prouvée sur 96 cas). |
| 4 | Gros calculs (rapport de validation, différences, impression, anomalies, reprise du plan) : ancien code = nouveau code sur 14 230 cas réels. |
| 5 | **Contrat d'état** : 14 hooks pour la Planification et 13 pour le Registre (abonnements Firestore, brouillon et enregistrement automatique, garde de fermeture d'onglet, valeurs dérivées), appelés à la même place ; 2 types locaux sortis du composant (types seuls). |
| 6 | **Feuilles JSX** : Planification (5 feuilles, en-tête, classeur, barre de résumé, 4 fenêtres) ; Registre (5 onglets, en-tête, présence, classeur, historique, barre du bas, fenêtres). |
| 7 | **Transactions, mot pour mot** : `loadPlanningWorkbook`, `confirmSave`, `validatePlanningWorkbook`, `confirmDuplicateYesterday`, `confirmDeleteRecord`, `submitModificationRequest`, `loadGlobalWorkbook`, `saveWorkbook`, `commitSealAndSave`, `submitUnsealDialog`, `exportPlanningToProduction` (en entier), `savePresenceCause`. |
| 8 | Imports devenus inutiles retirés : 167 noms et 18 déclarations d'import entières dans les pages, plus 3 dans un module, y compris les 5 hérités de la base. Chaque module dont l'import a été retiré d'une page reste importé ailleurs, donc ses effets au chargement sont préservés. |

**Resté volontairement dans les pages** :
- les `useState` et `useRef` : c'est l'état lui-même ;
- de petites aides : `getPostState`, `markLoaded`, `safeAlert`, `safeConfirm`, `printName`, `printChantier`, `getEmployeeName` ;
- `generatePrintSheet`, qui contient un `import()` relatif à la page ;
- la vue Historique de la Planification, qui utilise `PlanningCahiersCalendar` chargé en différé avec un chemin relatif à la page ;
- l'effet de chargement de la fiche de la Planification, qui lit `loadPlanningWorkbook`, déclarée plus bas.

---

## 5. Preuves

| Contrôle | Résultat |
|---|---|
| `npx tsc --noEmit -p .` (application et `scripts/`) | 0 erreur |
| `npm run build` | OK |
| `npm run perf:bundle` (plafond 450 Kio par fichier) | « Budget respecté (91 fichiers JS) », **même nombre qu'à la base** : aucun nouveau morceau créé dans le site |
| `npm run perf:volume` | 3/3 OK |
| Tests `scripts/*-test.ts` | **14/14 OK**, dont `smi-import` (541 contrôles, 0 écart), `import-runner`, `planification-pure` et `decoupage-etape4` (14 230 cas) |
| Corps des **92 fonctions** déplacées, comparés caractère par caractère à la base (paramètres et type de retour compris) | 92/92 identiques |
| **50 blocs JSX et hooks**, comparés à la base. Un bloc qui contient l'appel d'un autre bloc est vérifié après remise du JSX de ce bloc à sa place. | 50/50 identiques |
| Étapes 1 à 3, et `planOps.ts` | Identiques mot pour mot |
| **Ordre des hooks** du composant (avant / après) | Planification 48 = 48 ; Registre 33 = 33 ; ordre identique |
| **Lu avant d'exister** : 32 appels faits pendant le rendu, suivis de proche en proche | Aucun risque. Le contrôle a été testé sur 2 cas piégés et les a détectés. |
| **Lignes retirées** des pages (11 462) | Toutes expliquées : 10 494 dans les modules, 750 vides, 84 suites d'import, 71 en-têtes de fonctions, 57 toujours dans la page (déplacées par l'affichage du diff), et 6 cas particuliers : les 5 paramètres de `updateSectorChief` sur plusieurs lignes, et l'ancienne table des godets remplacée à l'étape 3 |
| **Lignes ajoutées** aux pages (251) | Toutes expliquées : imports, 83 enveloppes, 27 appels de hooks, 13 appels de blocs, 66 lignes identiques à la base |
| **Rendu réel comparé avant/après**, 5 dates (15/07, 28/09, 12/11, 30/11, 13/12), 2 pages, vue initiale et 5 onglets | **60/60 écrans identiques au caractère près**, et environ 6 millions de caractères comparés |
| **Écritures** : gravure de la Planification avec les vraies données du 12/11 (18 écritures : la fiche, 15 documents `planning`, l'audit) ; gravure d'un jour vide (3) ; scellement du Registre d'un jour vide en saisie libre (3 : le registre, le sceau, l'audit) ; registres déjà scellés (refus, 0) | **Identiques** entre les deux versions, contenu compris |
| Les tests savent-ils échouer ? | Oui : erreurs volontaires détectées par `verify4`, par la preuve JSX, par le banc de rendu (exactement l'onglet modifié), par le test de l'étape 4 et par le contrôle « lu avant d'exister » |
| Application simulée du ZIP sur `f37c678` | Résultat identique au dépôt vérifié |

### Le banc de rendu (hors dépôt)
- **Les deux versions côte à côte.** La vraie page, avant et après, tourne dans un faux navigateur (jsdom), avec un utilisateur administrateur sur le site SMI, une heure figée et un `Math.random` fixé.
- **Fausse base Firestore, uniquement dans le banc.** Elle lit les vraies fiches importées (72 chantiers, 38 personnes, 151 registres, 151 fiches, 391 explications) et **note** les écritures sans les faire.
- **Rien n'est livré du banc.** Les contextes y sont exposés seulement dans les copies de test, et `import.meta.glob` (bannières) y est neutralisé à l'identique dans les deux copies. Aucun de ces changements n'est dans le ZIP.

---

## 6. Incidents rencontrés et corrigés pendant le travail

1. **`generatePrintSheet`** contient `import('../lib/planningPrint')`, un chemin relatif à la page. Une fois déplacée, la compilation échouait. Elle a été **remise dans la page à l'identique**, et l'outil refuse désormais ce cas.
2. **L'effet de chargement de la fiche (Planification)** lit `loadPlanningWorkbook`, déclarée plus bas. Sous forme de hook, il l'aurait lue pendant le rendu, avant qu'elle existe, et la page aurait planté. La compilation l'a signalé. L'effet a été **remis dans la page à l'identique**, et l'outil refuse désormais ce cas.
3. **Nom de fenêtre** : une fenêtre d'abord nommée « avertissement de duplication » était en fait la fenêtre « Contrôle avant gravure ». Elle a été renommée `renderPreSaveModal`, sans effet sur le code.
4. **Lignes blanches** (étape 4) : 5 lignes blanches avaient été retirées au mauvais endroit, entre deux instructions. Elles ont été remises comme dans la base, et l'outil a été corrigé.
5. **Auto-import** : un module s'importait lui-même (`noNegative`). Corrigé avant compilation.

---

## 7. Décisions prises par Claude (à confirmer par Yahya)

1. **Fonctions de rendu plutôt que composants.** Le plan parlait de « composants de feuille ». Un vrai composant (`<MinageSheet/>`) changerait l'identité React : remontage, perte du focus ou d'un état local. Un appel de fonction donne exactement le même arbre, et c'est ce que prouve la comparaison des 60 écrans. On pourra en faire de vrais composants plus tard, un par un.
2. **`deps` est typé `any`.** Les corps restent mot pour mot. La compilation vérifie quand même qu'aucune variable attendue ne manque dans chaque appel. Un typage précis pourra être fait plus tard, fichier par fichier.
3. **Non fait, parce que ce serait un changement de comportement et pas du rangement** :
   - plan 5 (c) : `catalogsRef` pour le Registre ;
   - plan 8 : regrouper les écoutes de réglages dans `PlatformSettingsContext` ;
   - `useReducer` ;
   - les 2 défauts connus du plan v3 §7.

   Chacun devra faire l'objet d'un commit à part, avec un test et ta validation.
4. **Laissés dans la page** : voir la liste du §4 (`generatePrintSheet`, vue Historique, effet de chargement de la fiche, `useState`/`useRef`, petites aides).
5. **`exportPlanningToProduction`** est déplacée **en entier**, mot pour mot (étape 7), au lieu d'être coupée en deux. C'est plus sûr que de couper la fonction.

---

## 8. Ce que le banc n'a pas exercé (honnêteté)

Le code de ces parcours a été déplacé **mot pour mot**, avec les mêmes règles et les mêmes preuves, mais aucun clic ne les a rejoués :
- descellement et demande de descellement ;
- validation Niveau 2 ;
- suppression d'une fiche de l'historique ;
- demande de modification ;
- duplication de la veille (J-1) ;
- passerelle « Exporter le planning » vers le Registre ;
- brouillon automatique et restauration ;
- navigation au clavier ;
- impression PDF.

Les vraies règles Firestore n'ont pas été testées non plus, puisque le banc utilise une fausse base. C'est l'objet de la recette ci-dessous.

---

## 9. Recette sur la vraie base (plan v3 §5), avant de déployer

À faire en local (`npm run dev`) ou dans l'aperçu AI Studio, avec un compte Superadministrateur :

1. Ouvrir la Planification et le Registre, passer sur les 5 onglets, changer de date deux fois rapidement.
2. **Planification** : modifier une fiche du jour, « Graver le planning » (contrôle avant gravure), puis vérifier la trace dans l'audit.
3. **Planification** : « Valider » (Niveau 2) ; demander une modification sur une fiche verrouillée.
4. **Planification** : dupliquer la veille ; imprimer la fiche en PDF (pas de fenêtre bloquée).
5. **Registre** : saisir quelques lignes, puis « Graver au registre SMI » (scellement).
6. **Registre** : desceller dans le délai libre, puis rescellement ; volée ratée (cocher et décocher).
7. **Registre** : enregistrer une cause d'absence (refus de « Autre » sans commentaire).
8. **Registre** : « Exporter le planning » sur un registre non scellé, puis refus sur un registre scellé.
9. **Brouillon** : saisir, recharger la page, restaurer ; fermer l'onglet avec des modifications (avertissement).
10. **Deux onglets** ouverts sur le même registre (conflit détecté).

**Ne jamais ouvrir la page Import SMI.**

---

## 10. Historique des commits (depuis `f37c678`)

```
8c3ddb4 refactor(découpage étape 8): imports devenus inutiles retirés
8ceccd3 refactor(découpage étape 5): effets et valeurs mémorisées en hooks appelés à la même place
5f2f105 refactor(découpage étape 6, Registre): onglets, en-tête, présence, classeur, historique, fenêtres
05e13db refactor(découpage étape 6, Planification): feuilles, en-tête, classeur, résumé, fenêtres
c1c1759 refactor(découpage étapes 5-7, Registre): chargement, scellement, descellement, passerelle, édition
61c4310 refactor(découpage étapes 5-7, Planification): chargement, enregistrement, validation, historique, édition
d82bdc3 style(découpage): lignes blanches identiques à la base
4c84849 style(découpage étape 4): imports et lignes vides
99b315e refactor(découpage étape 4): lib/print.ts
d27a829 test(découpage étape 4): typage d'une variable du test
09e69fd refactor(découpage étape 4): calculs sortis en fonctions testables
bc9ddf4 refactor: étape 3, petits composants et aides
6c4d90d refactor: étape 2, types de lignes rangés par page
1f1bab3 refactor(planification): étape 1, fonctions pures + test de caractérisation
f1403cb fix(deploy): ne jamais publier public/assets/aistudio
```
