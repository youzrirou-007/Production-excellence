# Plan d'action : creusements divers, efficacité et devis

**Projet** : Production HydroMines / HYDROSMI, site SMI Imiter
**Date** : 15/12/2026
**Base du code** : commit `3748887`, la version actuellement déployée chez Yahya
**Méthode** : chaque étape est livrée seule. Elle comporte des tests, une comparaison « avant / après » des chiffres et le banc de rendu des vraies pages. Pour l'interface, une maquette est **proposée d'abord** et attend la validation de Yahya.
**Relecture** : ce plan est relu par Gemini avant le moindre code. Ensuite, Gemini audite le code de la page Chantiers et des calculs de métrage.

---

## 1. Les règles métier (validées par Yahya)

1. **Le métrage ne compte que :**
   - l'**Avancement** ;
   - les **Cheminées** (les bretelles sont des cheminées) ;
   - le **Sondage T28**, affiché à part avec son métrage et compté dans « Tout », comme aujourd'hui.
2. **Un creusement divers** (DF = déglinguage, ex. 1163 DF ; niches…) **ne compte jamais en mètres**, ni en réalisé, ni en planifié. Il est payé **au devis**, que le donneur d'ordre signe à la fin du mois.
3. Un creusement divers est pourtant **un vrai travail** : postes, volées, volées ratées, explosifs, équipe. Ces chiffres sont gardés et **analysés à part**, dans l'onglet « Efficacité des creusements divers ».
4. **Le passé** : les mètres de creusement divers déjà importés (14 m) **sortent des DF**, mais **les totaux ne bougent pas**. La méthode est décrite au §4, étape 2.
5. **Les mètres planifiés** des creusements divers sont **retirés** du planifié et des taux de réalisation.
6. **Les devis** :
   - **un devis = une seule opération** (jamais plusieurs lignes) ;
   - une photo obligatoire, compressée et gardée sur la plateforme ;
   - le devis est relié à un chantier, ou à « Autre » avec un texte libre (ex. « Mise à disposition d'un engin au service de TECHSUB ») ;
   - il appartient au **mois de clôture**.
7. **Les 48 h** : un devis se modifie ou se supprime pendant 48 h après son ajout (heure du serveur). Ensuite, **seul le Superadmin** peut le changer, et chaque changement est tracé avec l'avant et l'après.
8. **Les droits** :
   - le **Secrétaire SMI** et le **Responsable de chantier SMI** ont accès, dans l'Espace DT, aux onglets **Devis** et **Attachements & Fiabilité** ;
   - dans Attachements & Fiabilité, ils **saisissent** les mètres du géomètre et la consommation réelle d'explosifs, mais **ne signent pas** et **n'annulent pas** la signature du mois (Direction et Superadmin seulement) ;
   - l'analyse **« on gagne ou on perd »** (nos coûts et la marge) est réservée à la **Direction** et au **Superadmin**.
9. **Nos coûts** sont réglables dans l'Administration (Superadmin), **jamais écrits dans le code** :
   - le **coût d'un poste**, détaillé par fonction ;
   - les **explosifs** ;
   - les **consommables** : taillants, barres, EPI ;
   - les **engins**.

   L'air comprimé n'est **pas** payé par HydroMines : il n'entre dans aucun coût.

---

## 2. Ce que les données montrent aujourd'hui (juillet → novembre 2026, mois calendaires)

| Constat | Aujourd'hui | Sans les creusements divers |
|---|---|---|
| Taux de réalisation de novembre (minage) | 47,7 % | **60,4 %** (106,5 m de DF planifiés) |
| Taux de réalisation de juillet | 54,1 % | **65,1 %** (88,5 m de DF planifiés) |
| ANFO au mètre | 26,5 kg/m | **24,6 kg/m** (3 128 kg d'ANFO en DF, soit 8,1 %) |
| Moyenne par volée | 1,22 m | **1,35 m** |
| Mètres réalisés de DF dans les totaux | 14 m | 0 m sur les DF (totaux inchangés, voir §4, étape 2) |

- **1163 DF** : 42 postes, 39 volées, 5 ratées, 962,5 kg d'ANFO, 9 mineurs, du 26/10 au 28/11, **0 m**. Aujourd'hui, ce travail n'apparaît nulle part comme travail.
- **Exemple RH** : un mineur a passé 44 % de ses postes en creusements divers. Son rendement paraît faible alors qu'il travaillait au devis, ce qui le pénalise pour la prime.

---

## 3. L'idée centrale : « une seule porte » pour le métrage

**En simple :** aujourd'hui, environ 35 fichiers additionnent les mètres chacun à sa façon. Si on les corrige un par un, on en oubliera un, maintenant ou dans un an. On crée donc **une seule porte**. Tous les calculs de mètres passent par elle, et c'est elle qui dit « ce mètre compte » ou « ce mètre ne compte pas ».

- **Nouveau fichier** `src/lib/meterageGate.ts`. Il contient la seule règle de toute l'application :
  - `countsInMeterage(type)` : vrai pour Avancement et Cheminée, faux pour Creusement divers ;
  - `isCreusementDivers(row)` ;
  - `countedRealMeters(row)` : les mètres réalisés qui comptent (0 pour un DF, 0 pour une volée ratée) ;
  - `countedPlannedMeters(row, settings)` : les mètres planifiés qui comptent (0 pour un DF). Elle s'appuie sur `plannedMeterageOf` ;
  - `countedRoundsForAverage(row)` : les volées retenues dans les moyennes « mètres par volée » (aucune volée de DF) ;
  - `anfoForMeterRatio(row)` : l'ANFO retenu dans les ratios « kg par mètre » (aucun ANFO de DF). L'ANFO des DF **reste compté** dans la consommation totale et dans l'équilibre des explosifs.
- **Garde-fou automatique** `scripts/meterage-gate-test.ts` :
  1. il teste la porte ;
  2. il **lit tout le code** et échoue si un fichier additionne `realMeterage` ou `meterage` sans passer par la porte. Les seules exceptions sont une liste courte et écrite : la saisie au Registre, l'import SMI et la porte elle-même.

  Ainsi, un oubli futur casse le test **avant** d'arriver sur le site.

---

## 4. Les étapes

### Étape 1 : la porte, appliquée partout (aucune maquette : ce sont des calculs)
**En simple :** on corrige tous les chiffres d'un coup, au même endroit.

Fichiers qui passent par la porte (liste à compléter avec l'audit de Gemini) :
- **Chantiers** : `src/pages/Chantiers.tsx`, `src/pages/Chantiers/*`, `src/lib/chantierActivity.ts`, `chantierInsights.ts`, `chantierProgress.ts` (objectifs et progression), `plannedMeterage.ts`, `typeBreakdown.ts`.
  - « Tout » = Avancement + Cheminée + Sondage T28.
  - Le bouton « Creusement divers » quitte la courbe des mètres : il devient l'onglet Efficacité (étape 3).
- **Espace DT** : `src/pages/EspaceDT.tsx`, `src/components/dt/*` (Santé des secteurs et leurs **détails**, Comparaison inter-mois, Suivi explosifs : kg/m sans DF, Rapport mensuel PDF), `src/lib/sectorAggregates.ts`, `daySummaries.ts`, `consolidatedReport*.ts`.
- **Attachements et gonflage** : les mètres déclarés d'un DF ne comptent pas dans « déclaré », puisque le géomètre ne mesure pas un DF.
- **Analyses** : `Analytics.tsx`, `AnalyseDashboard.tsx`, `DailyReport.tsx`, `FailedBlasts.tsx`, `HistoryTrends.tsx`, `BureImiterEstPremium.tsx`.
- **RH** : `src/lib/rhCalculations.ts`, `rhDossier.ts`, `rhExcel*.ts`, `certification.ts`, `src/components/useLeaderboards.ts`.
  - Un poste en creusement divers **compte comme présence et comme travail**.
  - Il **ne compte pas** dans la moyenne « mètres par volée », et le chef n'est crédité que des mètres qui comptent.
  - Le Dossier RH et l'Excel RH ajoutent la ligne « **Postes en creusements divers : N** ».
- **Explications** : `src/lib/nonRealisation.ts`. Un creusement divers n'est **jamais** « rendement faible ». Une volée ratée reste une volée ratée.

**Preuves livrées avec l'étape 1 :**
- un tableau « avant / après », mois par mois et secteur par secteur. Seuls changent les chiffres attendus : le planifié et les taux, les kg/m, les moyennes par volée et les scores RH touchés par des DF ;
- le **réalisé total de chaque mois reste identique au fichier SMI** ;
- le banc de rendu (vraies pages, vraies données) montre que **les seules différences d'écran sont celles du tableau**.

### Étape 2 : le passé et la saisie du futur
**2a. Les 14 m déjà importés sortent des DF, et les totaux ne bougent pas.**

**En simple :** on enlève les mètres de la ligne DF et on les pose sur la ligne d'avancement du même jour, du même secteur et du même poste. Le total du jour, du secteur et du mois reste donc exactement le même.

La règle est déterministe et vérifiée sur les données :
- 8 lignes concernées :
  - 28/08 : Traçage 600/1 et 600/2, 1 m chacune ;
  - du 16/09 au 21/09 : 1123 DF, 2 m × 6.
- 7 lignes ont une ligne d'avancement au **même poste**, le même jour et dans le même secteur. Pour la 8ᵉ (17/09, poste 3), on prend une ligne d'avancement d'un **autre poste du même jour et du même secteur**.
- S'il y a plusieurs lignes possibles, les mètres sont partagés au prorata de leurs mètres. L'arrondi au centimètre va à la plus grande ligne, pour que la somme reste exacte.
- La ligne DF **garde** ses volées, ses explosifs et son équipe. Seuls ses mètres passent à 0.
- Si aucune ligne ne peut recevoir les mètres, l'outil **s'arrête et l'affiche**. Il ne fait jamais rien en silence.

Comment c'est appliqué :
1. Un **outil réservé au Superadmin** (dans la page Import SMI) montre l'**aperçu** ligne par ligne (avant → après) et propose une **sauvegarde JSON** à télécharger.
2. Il écrit ensuite chaque registre avec sa **trace d'audit** (avant/après). Les règles Firestore le permettent déjà au Superadmin (`hasFreshAudit`).
3. L'outil peut être **relancé sans risque** : une ligne déjà corrigée n'a plus de mètres à déplacer. On le relancera **après l'import de décembre** (1–15 déc.), avec la même règle et les mêmes totaux.

*Conséquence assumée* : quelques mineurs et chefs des lignes d'avancement reçoivent ces quelques mètres (14 m au total). Ma décision (Yahya) : « ce sont des anciennes données, l'essentiel ce sont les totaux et les données du futur ».

**2b. La saisie du futur.**
- **Planification** : une ligne « Creusement divers » n'a plus de métrage planifié et affiche « **Au devis** ». Les explosifs théoriques du DF (Administration) restent calculés.
- **Registre journalier** : la case rendement d'une ligne DF est remplacée par « **Au devis** ». Volées, ratées et explosifs restent saisis normalement.
- Le scellement ne demande plus de rendement à une ligne DF.

**En simple :** si on ne peut plus saisir de mètres sur un DF, il n'y en aura plus jamais dans les données.

### Étape 3 : l'onglet « Efficacité des creusements divers » (page Chantiers)
**Une maquette est d'abord proposée à Yahya.** Mode clair, ivoire et or, mêmes couleurs de secteurs que l'Espace DT.

Nouveau fichier : `src/pages/Chantiers/CreusementsDiversTab.tsx`, avec ses calculs dans `src/lib/creusementsDivers.ts`. La page Chantiers n'ajoute qu'un troisième onglet.

Contenu proposé :
- **Le coût caché du mois** : « ce mois, N postes de minage (X %), N volées et N kg d'ANFO / Tovex / amorces, chacun à part, sont partis en creusements divers ».
- **La carte d'identité de chaque DF** (ex. 1163 DF) :
  - secteur, du … au …, nombre de postes et de jours ;
  - **ruban des postes travaillés**, qui montre les jours sans travail ;
  - volées réussies et ratées, avec le **taux de réussite des tirs** ;
  - **explosifs réels comparés aux explosifs théoriques** de l'Administration, par volée ;
  - **l'équipe** : mineurs, aides, chefs, avec leurs postes ;
  - **le devis attaché** : vignette, et « travail réel comparé au devis » quand le devis porte des heures ou des m³ ;
  - le statut : en cours, terminé, devis reçu.
- **Comparaisons** : DF contre niches, par secteur, le plus long, le plus rapide, la moyenne de postes par DF.
- **Alertes** :
  - un creusement divers travaillé ce mois **sans devis** (travail non facturé) ;
  - un DF qui **accumule les volées ratées** ;
  - un devis **sans aucun travail** enregistré.
- **Récapitulatif PDF du mois** (postes, volées, explosifs par DF), à apporter au donneur d'ordre **avant** la signature des devis. Style des documents officiels : fond blanc, logo HydroMines, couleurs pastel.
- Les **montants et la marge** n'apparaissent que pour la Direction et le Superadmin (étape 5).

Les 4 mesures d'efficacité validées :
1. postes par DF ;
2. réussite des tirs ;
3. explosifs réels comparés au théorique ;
4. travail réel comparé au devis (heures, m³) quand le devis le porte.

### Étape 4 : les devis (Espace DT), nos coûts (Administration) et les droits
**Une maquette est d'abord proposée à Yahya.**

**4a. Droits et accès**
- **Menu** (`src/components/Layout.tsx`) : l'Espace DT devient visible au Secrétaire et au Responsable de chantier, **avec seulement les onglets Devis et Attachements & Fiabilité**. Les autres onglets restent à la Direction et au Superadmin, et le filtrage se fait aussi dans `EspaceDT.tsx`.
- **Règles Firestore** (`firestore.rules`, déployées par l'action GitHub) :
  - `attachements` : lecture et saisie pour `responsible` et `secretary`, **sans** pouvoir toucher aux champs de signature (`valide`, `validePar`, `dateValidation`, `motifAnnulation`, `annulePar`, `dateAnnulation`, `historiqueSignatures`) ni modifier un mois signé ;
  - `devis` et `devis_photos` : lecture pour les 4 rôles. Création pour Secrétaire, Responsable et Superadmin. Modification et suppression pour Secrétaire et Responsable **pendant 48 h** après `createdAt` (heure serveur, `request.time`), puis **Superadmin seulement**. La Direction est en lecture seule, comme pour les chantiers ;
  - `finance_costs` (nos coûts) : lecture **Direction et Superadmin seulement**, écriture Superadmin seulement. Les coûts ne vont **pas** dans `settings`, que tout le monde peut lire.

**4b. Un devis** (collection `devis`, une opération par devis) :
- numéro (facultatif) et date du devis ;
- mois de clôture, choisi automatiquement d'après la date et modifiable ;
- **nature**, dans une liste réglable dans l'Administration : Creusement divers, Mise à disposition, Déblayage, Autre… ;
- **chantier**, dans la liste, ou **« Autre »** avec un texte libre ;
- engin (facultatif, pour une mise à disposition) ;
- **heures**, **m³** et **postes**, tous facultatifs, saisis seulement s'ils sont écrits sur le devis ;
- **montant** en dirhams. HT ou TTC : *à confirmer par Yahya* ;
- remarque ;
- **photo** obligatoire.

Chaque ajout, modification ou suppression écrit une trace dans `audit_logs`, avec l'avant et l'après.

**4c. La photo**, compressée dans le navigateur :
- redressée automatiquement selon le sens de la prise de vue ;
- réduite à 2 000 px de côté maximum, ce qui laisse le texte d'un A4 lisible ;
- enregistrée en WebP (JPEG si le téléphone ne sait pas faire de WebP), avec une qualité ajustée jusqu'à environ 600 Ko au maximum ;
- **débarrassée des données GPS**, parce qu'on réencode l'image.

Avant d'enregistrer, un **zoom de contrôle** demande : « le texte est-il lisible ? ».

**Où elle est rangée :** l'offre gratuite Spark n'a plus accès au stockage de fichiers Firebase depuis le 3 février 2026. La photo est donc rangée **dans Firestore**, en données binaires (`Bytes`), dans un document à part (`devis_photos/{id}`, moins de 1 Mo par document). Seule une **vignette** d'environ 20 Ko est gardée dans la fiche du devis : les listes restent rapides, et la photo complète n'est lue qu'à l'ouverture. Avec environ 300 Ko par devis, l'espace gratuit (1 Go) tient des années.

**4d. Nos coûts** (Administration, Superadmin) :
- **Chaque coût a une date d'effet** : un changement de prix ne modifie pas les mois passés.
- **Coût d'un poste, détaillé par fonction** (mineur, aide-mineur, chef / responsable de secteur, conducteur d'engin, boutefeu, treuilliste…). Les composantes sont réglables (ex. salaire du poste, charges sociales, primes, transport, panier…), et le total par poste est calculé.
- **Explosifs** : ANFO (DH/kg), Tovex (DH/kg), amorce (DH/unité).
- **Consommables** :
  - **taillant** : prix et nombre de volées par taillant, d'où un coût par volée ;
  - **barre** : prix et nombre de volées par barre ;
  - **EPI** : coût par personne et par poste.
- **Engins** : coût d'une heure par type (ST2D, ST2G).
- **L'air comprimé n'est pas compté**, car HydroMines ne le paie pas.

### Étape 5 : « Est-ce qu'on gagne ou est-ce qu'on perd ? » (Direction et Superadmin)
**Une maquette est d'abord proposée à Yahya.**

**Le coût d'une opération** est calculé à partir des données réelles et de nos coûts de la période :
- **main-d'œuvre** : postes × coût du poste de chaque fonction ;
- **explosifs réels** × leurs prix ;
- **volées** × (taillant + barre) ;
- **EPI** : postes × coût EPI ;
- **heures d'engin** × coût horaire, quand elles existent (mise à disposition, déblayage).

Pour un devis « Autre » sans chantier, le coût n'est calculé que si les heures et l'engin sont connus. Sinon, l'écran affiche « **coût non calculable** » : on n'invente rien.

Les analyses :
- **Par devis** : montant, coût détaillé, **marge en DH et en %**, DH par poste, DH par heure, DH par m³.
- **Par mois** : total des devis, total des coûts, marge, et le classement des opérations qui rapportent le plus et le moins.
- **Par nature** : DF, niche, mise à disposition, déblayage. Quel travail est rentable ?
- **Tendance** : marge mois par mois, prix obtenu par poste dans le temps.
- **Prix minimum à demander** (seuil de rentabilité) pour un DF en cours, à connaître **avant** la négociation du devis.
- **Travail non facturé** : postes et explosifs dépensés sur un creusement divers sans devis ce mois.

### Étape 6 : audit final
Audit de Gemini sur le code livré, banc de rendu complet, et vérification sur le vrai site par Yahya. La liste de clics sera fournie.

---

## 5. Calendrier et ordre

**Attention : l'import de décembre (1–15 déc.) est prévu le 18/12**, et le mode « ajouter un mois sans vider la base » n'est **pas encore construit**. Ordre recommandé :
1. **Avant le 18/12** : construire et tester le mode d'import de décembre (sans purge, avec contrôle avant/après de juillet à novembre).
2. Étape 1 : la porte. Elle ne change que des calculs, donc on peut la livrer avant ou après l'import.
3. Étape 2. L'outil de report des mètres est relancé après l'import de décembre.
4. Étapes 3, 4 et 5, chacune avec sa maquette validée d'abord.
5. Étape 6.

**En simple :** on règle d'abord les chiffres (la porte), puis on nettoie le passé et on protège le futur. Ensuite seulement viennent les nouveaux écrans, parce qu'ils s'appuient sur la porte.

---

## 6. Points encore à confirmer par Yahya
1. Le montant d'un devis est-il **HT ou TTC** ?
2. Les composantes exactes du **coût d'un poste** par fonction : on les règle ensemble au moment de l'étape 4. La structure est prévue pour en ajouter ou en retirer.

## 7. Questions posées à Gemini (relecture du plan)
Voir le prompt joint : `PROMPT_Gemini_relecture_plan_creusements_divers.md`.
