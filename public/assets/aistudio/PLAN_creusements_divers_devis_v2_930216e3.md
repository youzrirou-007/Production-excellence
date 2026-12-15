# Plan d'action v2 : creusements divers, devis et rentabilité

**Projet** : Production HydroMines / HYDROSMI, site SMI Imiter
**Date** : 15/12/2026
**Base du code** : commit `3748887`, la version déployée chez Yahya
**Remplace** : `PLAN_creusements_divers_devis.md` (v1)

**Méthode** :
- chaque étape est livrée seule, avec ses tests, une comparaison « avant / après » des chiffres et le banc de rendu des vraies pages ;
- toute interface est d'abord proposée en **maquette**, puis construite après validation de Yahya ;
- Gemini relit ce plan, puis audite le code de la page Chantiers et des calculs de métrage.

## Ce qui change par rapport à la v1
1. **Nouvelle page « Creusements divers »** dans la catégorie **Opérations** du menu, au lieu d'un onglet dans Chantiers (décision de Yahya, §4, étape 3).
2. **Calendrier** : l'import de décembre se fera **entre le 5 et le 10 janvier** (et non le 18/12). Le projet commence donc tout de suite. L'outil « ajouter un mois sans vider la base » doit être prêt **avant le 5 janvier**.
3. **Les 7 points bloquants et les 7 remarques de Gemini sont intégrés.** Ils ont été vérifiés un par un dans le code, et leur suivi est au §7.
4. **HT ou TTC** : en attente, Yahya confirmera plus tard. Le champ existe et son libellé sera réglé à ce moment-là.

---

## 1. Les règles métier (validées par Yahya)

1. **Le métrage ne compte que :**
   - l'**Avancement** ;
   - les **Cheminées** (les bretelles sont des cheminées) ;
   - le **Sondage T28**, affiché à part avec son métrage et compté dans « Tout », comme aujourd'hui.
2. **Un creusement divers** (DF = déglinguage, ex. 1163 DF ; niches…) **ne compte jamais en mètres**, ni en réalisé, ni en planifié, ni en « métrage perdu » d'une volée ratée. Il est payé **au devis**, signé par le donneur d'ordre en fin de mois.
3. C'est pourtant **un vrai travail** (postes, volées, volées ratées, explosifs, équipe) : il est **analysé à part**, dans la page « Creusements divers ». Une volée ratée de DF reste une volée ratée.
4. **Le passé** : les 14 m de creusement divers déjà importés **sortent des DF** et **les totaux ne bougent pas** (étape 2a).
5. **Les mètres planifiés** des DF sont **retirés** du planifié et des taux de réalisation.
6. **Un devis = une seule opération** :
   - photo obligatoire ;
   - relié à un chantier, ou à « Autre » avec un texte libre (ex. « Mise à disposition d'un engin au service de TECHSUB ») ;
   - rattaché au **mois de clôture**.
7. **Les 48 h** : modification et suppression pendant 48 h après l'ajout (heure du serveur). Ensuite, **Superadmin seulement**, avec une trace avant/après.
8. **Les droits** :
   - **Secrétaire SMI** et **Responsable de chantier SMI** : dans l'Espace DT, onglets **Devis** et **Attachements & Fiabilité** seulement ;
   - dans Attachements, ils **saisissent** les mètres du géomètre et la consommation réelle, mais **ne signent pas** et **n'annulent pas** la signature ;
   - la rentabilité (nos coûts, la marge) est réservée à la **Direction** et au **Superadmin**.
9. **Nos coûts**, réglables dans l'Administration (Superadmin) avec **dates d'effet** :
   - coût d'un poste **détaillé par fonction** ;
   - explosifs ;
   - taillants, barres, EPI ;
   - engins.

   **L'air comprimé n'est pas compté**, car HydroMines ne le paie pas.

## 2. Ce que les données montrent (juillet → novembre 2026, mois calendaires)

| Constat | Aujourd'hui | Sans les creusements divers |
|---|---|---|
| Taux de réalisation de novembre (minage) | 47,7 % | **60,4 %** (106,5 m de DF planifiés) |
| Taux de réalisation de juillet | 54,1 % | **65,1 %** (88,5 m de DF planifiés) |
| ANFO au mètre | 26,5 kg/m | **24,6 kg/m** (3 128 kg d'ANFO en DF, soit 8,1 %) |
| Moyenne par volée | 1,22 m | **1,35 m** |

Le **1163 DF**, c'est 42 postes, 39 volées, 5 ratées, 962,5 kg d'ANFO et 9 mineurs en un mois, pour 0 m. Aujourd'hui, ce travail n'apparaît nulle part.

---

## 3. L'idée centrale : « une seule porte » pour le métrage

**En simple :** une seule règle, dans un seul fichier, dit si un mètre compte. Tous les calculs passent par elle, et un test empêche quiconque de la contourner.

**Nouveau fichier** `src/lib/meterageGate.ts`. Il ne s'applique **qu'aux lignes de minage**, et jamais à `boulonnage[]`, où vit le Sondage T28 :
- `isCreusementDivers(row, chantier?)`. Il lit le type de la ligne. Si une **ancienne ligne n'a pas de type** et que son chantier n'a **que** le type « Creusement divers », il la traite comme un DF. Sur un chantier mixte (Avancement + DF), seul le type de la ligne compte.
- `countedRealMeters(row, chantier?)` : réalisé avec le même repli qu'aujourd'hui (`realMeterage`, sinon `meterage`). Il renvoie **0** pour un DF et pour une volée ratée.
- `countedPlannedMeters(row, settings, chantier?)` : planifié, à partir de `plannedMeterageOf`. Il renvoie **0** pour un DF.
- `countedRoundsForAverage(row, chantier?)` : volées retenues dans les moyennes « m par volée ». Aucune volée de DF.
- `explosiveForMeterRatio(row, 'anfo' | 'tovex' | 'amorces', chantier?)` : explosifs retenus dans **tous** les ratios « par mètre » (ANFO, Tovex et amorces, chacun à part, jamais mélangés). Les explosifs des DF **restent comptés** dans la consommation totale et dans l'équilibre des explosifs.

**Garde-fou** `scripts/meterage-gate-test.ts`, **branché dans `npm run lint`** pour qu'il bloque vraiment avant déploiement :
1. Il teste la porte : DF, ratée, ancienne ligne sans type, chantier mixte, Sondage T28 intact.
2. Il **lit le code** et échoue si un fichier d'analyse ou d'affichage lit `realMeterage`, `meterage` ou `rowReal(...).meters`, ou appelle `plannedMeterageOf`, sans passer par la porte. Les seules exceptions sont écrites dans une liste courte : la saisie (Planification, Registre), l'import SMI et l'outil 2a, `changeTrace.ts`, les fichiers de types et la porte elle-même.

---

## 4. Les étapes

### Étape 0 (avant le 5 janvier) : l'import de décembre sans vider la base
- Mode « ajouter un mois » dans `ImportSMI.tsx`, qui aujourd'hui exige une base purgée.
- Aucune purge, avec un contrôle avant/après : juillet → novembre doivent rester identiques au centime de mètre.
- Testé sur une copie de la base avant l'import réel.

Ensuite, l'**outil 2a** est relancé pour les éventuels mètres de DF de décembre.

### Étape 1 : la porte, appliquée partout (aucune maquette : ce sont des calculs)
Tous les fichiers ci-dessous passent par la porte. Le **réalisé total de chaque mois reste identique au fichier SMI**.

**Chantiers et calculs communs**
- `src/pages/Chantiers.tsx`, `src/pages/Chantiers/*` ;
- `src/lib/chantierActivity.ts`, `chantierInsights.ts`, `chantierProgress.ts` (objectifs, `computeChantierRealMeterage`, `computeChantierPlanVsReal`), `plannedMeterage.ts`, `typeBreakdown.ts`.

« Tout » = Avancement + Cheminée + Sondage T28. Le bouton « Creusement divers » de la courbe disparaît. Avant de le retirer, on vérifie tous les consommateurs de `ACTIVITY_KINDS` et `ACTIVITY_FILTERS` (`ActivityTabs.tsx`, `Chantiers.tsx:3311`).

**Planification** (le planifié des DF ne compte plus)
- `src/pages/Planning.tsx:476-481` ;
- `src/features/planification/hooks/derived.ts`, `lib/validationReport.ts`, `actions/history.ts`, `lib/print.ts`, `lib/differences.ts`, `sheets/MinageSheet.tsx` ;
- `src/components/ExcelExportButton.tsx`, `PlanningCahiersCalendar.tsx`.

**Registre** (affichage)
- `src/features/registre/components/RegistreHeader.tsx`, `sheets/MinageTab.tsx`, `sheets/minage.tsx`.

**Espace DT**
- `src/pages/EspaceDT.tsx` (dont le Rapport mensuel PDF) ;
- `src/components/dt/*` : Santé des secteurs et leurs **détails**, Comparaison inter-mois, Suivi explosifs, BlastReview ;
- `src/lib/sectorAggregates.ts`, `daySummaries.ts`, `blastReview.ts` (`anfoPerMeter`, `tovexPerMeter`, `amorcesPerMeter`).

**Attachements, gonflage et certification**
- Les mètres déclarés d'un DF ne comptent pas dans « déclaré » : le géomètre ne mesure pas un DF.
- Fichier concerné : `src/lib/certification.ts`.

**Alertes et volées ratées**
- `src/lib/operationalAlerts.ts` (ANFO/m par gabarit, rendement faible par chantier) ;
- `src/lib/failedBlasts.ts` : une V.R de DF garde son statut de V.R, avec un métrage planifié de 0 et un **métrage perdu de 0**.

**Rapports**
- `src/pages/DailyReport.tsx`, `src/lib/consolidatedReport.ts`, `consolidatedReportPdf.ts`.
- Pour une ligne DF, on affiche **« Au devis »** à la place de « 0,00 m/volée — Faible ».

**Analyses**
- `src/pages/Analytics.tsx`, `AnalyseDashboard.tsx` (dont `realSpecificTovex`), `FailedBlasts.tsx` ;
- `src/components/HistoryTrends.tsx`, `BureImiterEstPremium.tsx`, `ChantierAnalysisPremium.tsx`, `GlobalRankings.tsx`, `SectorsCompare.tsx`, `PredictiveIntelligencePremium.tsx`.

**RH**
- `src/lib/rhCalculations.ts`, `rhDossier.ts`, `rhExcelData.ts`, `rhExcelBuild.ts`, `src/components/useLeaderboards.ts`.
- Un poste en DF compte comme présence et comme travail, mais **ni dans la moyenne m/volée ni dans les mètres du chef**. Ajout de « Postes en creusements divers : N ». La règle de comptage est en attente (§6, Q4).

**Explications**
- `src/lib/nonRealisation.ts` : un DF n'est **jamais** « rendement faible ».

**Textes**
- `SMI_CREUSEMENT_NOTE` (`typeBreakdown.ts`) est mise à jour : la note actuelle deviendrait fausse.

**Preuves livrées**
- un tableau « avant / après », mois par mois et secteur par secteur ;
- le réalisé mensuel est identique au fichier SMI ;
- le banc de rendu montre que **seules changent les valeurs attendues** ;
- le garde-fou est vert.

### Étape 2 : le passé (14 m) et la saisie du futur

**2a. Outil de report des mètres de DF** (Superadmin, page Import SMI)

**En simple :** on enlève les mètres de la ligne DF et on les pose sur la ligne d'avancement du même jour, du même secteur et du même poste. Le total du jour, du secteur et du mois ne bouge pas.

- **8 lignes concernées** : 28/08 (Traçage 600/1 et 600/2, 1 m chacune) et du 16 au 21/09 (1123 DF, 2 m × 6).
- **Lignes qui peuvent recevoir les mètres** : uniquement des lignes **Avancement réalisées**, avec des mètres > 0 et **pas en V.R**.
  - Priorité 1 : même jour, même secteur, **même poste** (c'est le cas de 7 lignes sur 8).
  - Priorité 2 : même jour, même secteur, autre poste (la ligne du 17/09, poste 3).
  - Sinon, l'outil **s'arrête et le dit**.
- **Partage** au prorata des mètres. Si la somme vaut 0, ce qui ne peut pas arriver avec la règle « > 0 » mais est quand même gardé par sécurité, l'outil s'arrête. L'arrondi au centimètre va à la plus grande ligne.
- **Les deux champs** sont mis à jour sur chaque ligne :
  - DF : `realMeterage` = 0 et `meterage` = 0 ;
  - lignes qui reçoivent : `realMeterage` et `meterage` augmentés du même montant.
  - Ainsi, aucun écran qui retombe sur `meterage` ne relit un ancien métrage.
- **Aperçu avant écriture** :
  - avant/après, ligne par ligne ;
  - totaux par jour, secteur et mois, contrôlés identiques ;
  - **impacts signalés** : attachement déjà saisi ou signé sur les chantiers touchés (écart déclaré/géomètre et certification), et ligne d'avancement qui sortirait ou entrerait dans le « rendement faible », avec une explication existante.
- **Sauvegarde JSON** téléchargée avant d'écrire.
- **Écriture** : chaque registre est écrit avec son `lastAuditId`, et une entrée `audit_logs` **dans le même lot** (`userUid`, `serverTs: serverTimestamp()`), conforme à `isValidAuditEntry()` et à `hasFreshAudit()`. Il y a moins de 20 écritures en tout.
- L'outil peut être **relancé sans risque** : il n'y a plus rien à déplacer sur une ligne déjà corrigée.

**2b. La saisie du futur**

*Planification*
- `editing/cells.ts` et `lib/explosives.ts` : `meterage` = 0 dès que la ligne est un DF. Les explosifs théoriques restent calculés (`recalculateExplosivesIfNeeded`).
- `MinageSheet.tsx` et `differences.ts` affichent « **Au devis** ».

*Registre journalier*
- `lib/fromPlan.ts` : pas de `meterage` initial sur une ligne DF.
- `editing/cells.ts` :
  - quand une ligne **passe** à « Creusement divers » (par le type ou par le chantier), `realMeterage` et `meterage` sont remis à 0 ;
  - plus aucun recalcul de mètres sur les volées ou la barre d'une ligne DF.
- `sheets/minage.tsx` : la case rendement est remplacée par un badge non modifiable « **Au devis** », de couleur neutre.
- `actions/seal.tsx` :
  - le contrôle « volée tirée sans explosif » se déclenche aussi quand `realRounds > 0`, y compris sur un DF ;
  - `rendementOverBar` est désactivé pour les DF.

### Étape 3 : la page « Creusements divers » (catégorie Opérations)
**Maquette proposée d'abord.** Mode clair, ivoire et or, mêmes couleurs de secteurs que l'Espace DT.

- **Emplacement** : menu, catégorie **II. Opérations**, juste après « Chantiers ».
- **Fichiers** : nouvelle page `src/pages/CreusementsDivers.tsx`, avec ses calculs dans `src/lib/creusementsDivers.ts`. Elle est **chargée seulement quand on l'ouvre**, donc rien n'alourdit la page Chantiers (4 289 lignes).
- **Accès** : les 4 rôles. Les montants et la marge sont visibles pour la Direction et le Superadmin seulement.

Onglets proposés :
1. **Vue d'ensemble** : le coût caché du mois (postes de minage et explosifs partis en DF, ANFO, Tovex et amorces à part), les alertes et les comparaisons (DF ou niches, par secteur, le plus long, le plus rapide).
2. **Fiches** : une carte d'identité par DF.
   - ruban des postes travaillés ;
   - réussite des tirs ;
   - explosifs réels comparés au théorique de l'Administration ;
   - équipe et nombre de postes ;
   - devis attachés (vignettes) ;
   - statut : en cours, terminé, devis reçu.
3. **Rentabilité** (Direction et Superadmin) : voir l'étape 5.
4. **Récapitulatif PDF du mois**, à apporter au donneur d'ordre avant la signature. Style officiel : fond blanc, logo HydroMines, couleurs pastel.

Les 4 mesures d'efficacité validées :
1. postes par DF ;
2. réussite des tirs ;
3. explosifs réels comparés au théorique ;
4. travail réel comparé au devis (heures, m³) quand le devis le porte.

Les alertes :
- **creusement divers travaillé sans devis** (travail non facturé) ;
- **DF qui accumule les ratées** ;
- **devis sans travail**.

### Étape 4 : droits, devis (Espace DT) et nos coûts (Administration)
**Maquette proposée d'abord.**

**4a. Ouvrir l'Espace DT au terrain, sans fuite**
- `Layout.tsx` : l'Espace DT est visible pour `responsible` et `secretary`.
- `EspaceDT.tsx` :
  - l'**onglet de départ** dépend du rôle (« Devis » pour le terrain), avec un repli forcé si l'onglet n'est pas autorisé ;
  - **chaque écoute Firestore est conditionnée au rôle**. Pour le terrain, il n'y a ni `audit_logs`, ni `non_realisation_explanations`, ni journal de production, ni `finance_costs`, et ni Santé des secteurs ni alertes ne sont calculées ;
  - le terrain ne charge que ce dont ses 2 onglets ont besoin.

**4b. Attachements : ne plus réécrire la signature**
- `saveAttachement` (`EspaceDT.tsx:1301-1335`) n'écrit plus **jamais** les champs de signature lors d'une saisie : `set(..., { merge: true })` ou `update`, sans `valide`, `validePar`, `dateValidation`, `motifAnnulation`, `annulePar`, `dateAnnulation` ni `historiqueSignatures`.
- `firestore.rules`, collection `attachements` :
  - **lecture** pour les 4 rôles ;
  - **création** pour Direction et Superadmin, ou pour le terrain avec `valide == false`, sans aucun champ de signature et avec `historiqueSignatures` vide ;
  - **modification par le terrain** seulement si le mois n'est pas signé, et sans toucher à aucun champ de signature ;
  - la règle actuelle de la Direction et du Superadmin (signature et annulation avec motif) est inchangée.

**4c. Un devis** (collection `devis`, une opération par devis)
- **Champs** :
  - numéro (facultatif) et date du devis ;
  - mois de clôture, proposé d'après la date et modifiable ;
  - **nature**, dans une liste réglable dans l'Administration : Creusement divers, Mise à disposition, Déblayage, Autre… ;
  - **chantier**, ou **« Autre »** avec un texte libre ;
  - engin (facultatif) ;
  - **heures**, **m³** et **postes** (facultatifs, saisis s'ils sont écrits sur le devis) ;
  - **montant (DH)**, avec un libellé HT ou TTC à confirmer ;
  - remarque ;
  - photo.
- **Horodatage serveur** : `createdAtTs: serverTimestamp()`. Les règles imposent `createdAtTs == request.time` à la création et interdisent de le modifier ensuite.
- **Fenêtre de 48 h** : `request.time < resource.data.createdAtTs + duration.value(48, 'h')` pour le Secrétaire et le Responsable. Ensuite, **Superadmin seulement**.
  - **Superadmin** = le rôle Superadmin (`hasRole(['admin'])`), comme pour l'Administration, ce qui inclut `isSuperAdmin()`.
- **Photo obligatoire et liée au devis**
  - Le devis se crée **dans le même lot** que sa photo, et les règles exigent `existsAfter(devis_photos/{id})`.
  - Une photo ne peut **jamais être supprimée seule** tant que son devis existe. Elle peut être **remplacée** dans les 48 h, ou plus tard par le Superadmin.
- **Trace** : chaque ajout, modification ou suppression écrit une entrée `audit_logs` (avant/après, `userUid`, `serverTs`).
- **Après 48 h** : voir §6, Q5.

**4d. La photo**
- **Compression dans le navigateur** :
  - redressée automatiquement ;
  - 2 000 px de côté maximum ;
  - WebP, avec un contrôle du type réel produit. Si le navigateur renvoie autre chose que `image/webp`, par exemple du PNG en silence, on **repasse en JPEG**.
- **Qualité** ajustée jusqu'à **650 Ko au maximum**, rangée en **`Bytes`** (et non en Base64, qui gonfle de 33 %) dans `devis_photos/{id}`, sous la limite de 1 Mo par document.
- **Les données GPS** disparaissent, puisque l'image est réencodée.
- **Zoom de contrôle** avant d'enregistrer : « le texte est-il lisible ? ».
- **Vignette** de 160 px, **5 à 8 Ko**, dans la fiche du devis. La liste reste légère.
- **Lecture** : `devis` passe par **un seul abonnement partagé** (`subscribeShared`). La photo complète est lue **uniquement à l'ouverture** (`getDoc`), et jamais par une écoute sur toute la collection.
- **Sauvegarde** : `devis`, `devis_photos` et `finance_costs` sont ajoutés à `OTHER_BACKUP_COLLECTIONS` (`src/lib/smiImport/importPlan.ts`), **jamais** à la purge.

**4e. Nos coûts** (collection `finance_costs`, Administration, Superadmin)
- **Droits** : lecture Direction et Superadmin, écriture Superadmin. Ce n'est **pas** dans `settings`, que tout le monde peut lire.
- **Chaque coût a une date d'effet**. Un registre est valorisé avec le **tarif en vigueur à sa date**.
- **Coût d'un poste par fonction** (mineur, aide-mineur, chef / responsable de secteur, conducteur d'engin, boutefeu, treuilliste…), avec des **composantes réglables** (ex. salaire, charges sociales, primes, transport, panier) et un total calculé.
- **Explosifs** : ANFO (DH/kg), Tovex (DH/kg), amorce (DH/unité).
- **Consommables** :
  - taillant : prix et volées par taillant ;
  - barre : prix et volées par barre ;
  - EPI : par personne et par poste.
- **Engins** : coût de l'heure par type (ST2D, ST2G), et éventuellement un coût par m³ déblayé (voir §6, Q3).
- **L'air comprimé n'est pas compté.**

### Étape 5 : « On gagne ou on perd ? » (Direction et Superadmin)
**Maquette proposée d'abord.**

**Le coût d'une opération**, calculé registre par registre au tarif en vigueur à sa date :
- main-d'œuvre (règle de partage du chef et du boutefeu : §6, Q1) ;
- explosifs réels ;
- volées × (taillant + barre) ;
- EPI ;
- engin (source des heures : §6, Q3).

**Honnêteté des chiffres** : s'il manque un tarif, un matricule ou des heures, l'écran affiche « **coût partiel : tarif ou poste manquant** » et dit lequel. On n'affiche **jamais** un 0 DH qui gonflerait la marge.

**Les analyses**
- **par devis** : montant, coût détaillé, marge en DH et en %, DH par poste, par heure et par m³ ;
- **par mois** et **par nature** ;
- **tendance** ;
- **prix minimum à demander** pour un DF en cours ;
- **travail non facturé**.

**Le rattachement devis ↔ travail** dépend de §6, Q2. Dans tous les cas, l'application **refuse les périodes qui se chevauchent** pour un même chantier, pour qu'aucun poste ne soit compté deux fois.

### Étape 6 : audit final
Audit de Gemini sur le code livré, banc de rendu complet, et vérification par Yahya sur le vrai site. La liste de clics sera fournie.

---

## 5. Calendrier et ordre
1. **Étape 1** (la porte) : tout de suite. Elle ne change que des calculs.
2. **Étape 2** (le passé et la saisie du futur).
3. **Étape 0** : le mode import « ajouter un mois », **prêt avant le 5 janvier**.
4. **Étapes 3, 4 et 5**, chacune avec sa maquette validée d'abord.
5. **Import de décembre** entre le 5 et le 10 janvier, puis l'outil 2a est relancé.
6. **Étape 6.**

## 6. Décisions en attente (Yahya)
- **HT ou TTC** pour le montant d'un devis : Yahya confirmera plus tard.
- **Q1. Chef et boutefeu dans le coût d'un DF.** Un chef ou un boutefeu suit souvent plusieurs fronts dans le même poste. *Proposition* :
  - le mineur et l'aide-mineur = 100 % de leur poste sur leur ligne ;
  - le chef et le boutefeu = leur coût de poste **partagé entre les volées** de leur secteur dans ce poste.
- **Q2. Un DF sur deux mois.** Le donneur d'ordre signe-t-il un devis **chaque fin de mois**, pour le travail du mois, ou **un seul devis à la fin** du DF ? *Proposition* : chaque devis porte une **période couverte** (par défaut, le mois de clôture). Son coût = le travail du chantier pendant cette période. Les chevauchements sont refusés.
- **Q3. Heures d'engin.** Le Registre compte le déblayage en godets et en m³, pas en heures. *Proposition* :
  - pour une mise à disposition, ce sont les heures **écrites sur le devis** ;
  - pour un DF, un **coût par m³ déblayé** réglable.
- **Q4. RH.** Qui reçoit « Postes en creusements divers » ? *Proposition* :
  - le mineur et l'aide-mineur de la ligne DF ;
  - le chef, pour chaque poste où il a encadré au moins une ligne DF ;
  - un poste mixte (DF + avancement) est compté « mixte ».
- **Q5. Après 48 h.** *Proposition* : le terrain envoie une **demande de modification dans la plateforme** (cloche du Superadmin, comme les autres approbations) au lieu de passer par un appel.

## 7. Suivi des remarques de Gemini (relecture du plan v1)

| Point | Vérifié dans le code | Décision |
|---|---|---|
| B1 `saveAttachement` réécrit les champs de signature | Oui (`EspaceDT.tsx:1306-1323`) | Corrigé (étape 4b) |
| B2 Espace DT : onglet de départ et écoutes non filtrées | Oui (`EspaceDT.tsx:165`, 10 `onSnapshot`) | Corrigé (étape 4a) |
| B3 48 h : horodatage serveur, photo liée, Superadmin | Oui (`createdAt` est souvent une chaîne ISO) | Corrigé (étape 4c) |
| B4 Scellement et cellules recalculent des mètres sur un DF | Oui (`seal.tsx:226`, `registre/editing/cells.ts`) | Corrigé (étape 2b) |
| B5 Porte : Tovex/m, amorces/m, lignes sans type | Oui (`blastReview.ts:144-145`) | Corrigé (§3) |
| B6 Couverture incomplète (planifié, alertes, rapports, composants) | Oui (échantillon vérifié) | Liste complétée (étape 1) |
| B7 Report 14 m : `meterage`, prorata, impacts | Oui | Corrigé (étape 2a) |
| Vignette 5–8 Ko, contrôle WebP, sauvegarde, `ActivityTabs`, note SMI, audit valide | — | Intégrés |
| Coûts : partage chef/boutefeu, DF sur deux mois, heures d'engin, RH, après 48 h, Superadmin | — | §6 (Q1 à Q5) ; Superadmin = rôle Superadmin |
