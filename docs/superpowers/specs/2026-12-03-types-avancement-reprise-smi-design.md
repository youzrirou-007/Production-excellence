# Conception — Types d'avancement, Travaux annexes (sondages T28…) et reprise des données SMI

Date : 3 décembre 2026. Plateforme : Production HydroMines (React 18 / TypeScript / Vite / Firebase / Tailwind), site SMI Imiter.
Statut : version 2, à valider par Yahya. Intègre ses réponses du 3 décembre et le rapport Gemini `AUDITS/AUDIT_types_avancement_et_reprise_SMI.md`.
Échéance : 4 décembre 2026 au soir.

## 1. Intention

SMI suit nos opérations dans le fichier Excel officiel « ACTIVITÉ HYDROMINES SMI ». La plateforme doit suivre exactement les mêmes opérations, avec les mêmes libellés, et repartir uniquement des données de ce fichier (1er juillet → 30 novembre 2026), pour que ses totaux soient identiques à ceux du fichier et du PDF livré le 2 décembre.

Pourquoi : une seule vérité entre SMI et HydroMines ; les chiffres de la plateforme doivent être ceux que SMI a déjà vérifiés.

## 2. Objectifs

1. Chaque chantier porte ses types d'avancement (libellés officiels).
2. Planification : colonne obligatoire « Type d'avancement » ; Registre : type repris et modifiable.
3. Barres de cheminée (0,8 / 1,2 / 1,6 m) et section de 4 m² gérées partout sans être confondues avec 1,8 m / 9 m².
4. Onglet Boulonnage renommé « Travaux annexes » : Boulonnage, Soutènement, Sondage T28, Trou d'ancrage, Mise à disposition, Roulvage et Réctification.
5. Sondages T28 suivis sondage par sondage (cible, cumul, fini / percé).
6. Analyses de métrage : total du chantier + détail par type (volées et mètres) et par barre ; sondage toujours à part.
7. Base vidée de ses données puis remplie uniquement avec le fichier SMI, totaux identiques.

## 3. Non-objectifs (cette fois)

- Supprimer des pages : Déblayage, Extraction, Maintenance, Bure Imiter Est, Rotation restent ; seules leurs données sont vidées.
- Le cintre.
- Le sondage dans les attachements géomètre et la fiabilité (Espace DT) : prévu, mais à une étape suivante.
- Toute analyse non demandée.

## 4. Anti-objectifs (échec même si « ça marche »)

- Un total différent du fichier : 1 760 planifiées, 1 435 réalisées, 325 ratées, rendement 1 566,02 m (minage 1 449,52 ; sondage 115,3 ; boulonnage 1,2), ANFO 38 478,5 kg, Sigma 100 → Tovex 4 014 kg, amorces 29 189, trous 34 427, boulons 4 840.
- Une donnée inventée.
- Une suppression sans sauvegarde préalable.
- Une barre de cheminée rangée dans 1,8 m, ou une section de 4 m² rangée dans 9 m².
- Un mètre de sondage additionné au minage ou compté comme volée.
- Une personne absente du fichier présente dans la plateforme, ou l'inverse.

## 5. Ce que contient le fichier SMI (constaté)

- 1 767 lignes. Opérations : Avancement 1 349, Boulonnage 244, Creusement divers 143, Sondage T28 14, Avancement Cheminée 13, Trou d'encrage 2, Mise à disposition 1, Roulvage et Réctification 1.
- 72 ouvrages, chacun dans un seul secteur.
- Sections : 8 (1 094), 12 (456), 4 (16, dont les 13 cheminées), « 8m2 » (10).
- 38 personnes, noms seuls (nom et prénom collés), sans matricule.
- Sondage T28 : 14 lignes sur « Traçage -440 » (2 ratées « Préparation de chantier », 12 réalisées dont 9 avec des mètres : 18, 18, 12, 18, 1,3, 10,8, 8,4, 18, 10,8).
- Trou d'encrage : 2 lignes sur « 540 BASSIN » (31 oct. 5 trous ; 1er nov. 15 trous), ni réalisé ni raté saisi.
- Mise à disposition : 1 ligne (6 sept., « Accès vers LP -440 »), ratée.
- Roulvage et Réctification : 1 ligne (16 oct., « Accès vers LP -440 »), réalisée.

## 6. Approches (choix de Yahya : A)

- **A. Page d'import réservée au Superadmin — retenue.** Sauvegarde, aperçu des totaux avant toute écriture, suppression, import, contrôle après import. Connexion habituelle, aucune clé secrète.
- B. Programme Node avec clé de service (préconisé par Gemini) : écarté. Gemini l'estimait obligatoire parce que certaines collections refusent la suppression ; vérification faite (`firestore.rules`), ces collections sont seulement des journaux (audit_logs, logs, security_incidents, deleted_plannings_log, production_seals, counters, approval_requests, fils de messages) qui ne comptent dans aucun total : on les garde comme historique. Toutes les collections de données se suppriment avec le rôle Superadmin.
- C. Ressaisie manuelle : écartée.

## 7. Décisions de Yahya

Types et barres
- Types d'avancement = libellés officiels : Avancement, Avancement Cheminée, Creusement divers. ≥ 1 par chantier, plusieurs possibles, jamais de saisie libre.
- Barres : 1,8 / 2,4 m ; cheminée 0,8 / 1,2 / 1,6 m. Avancée = barre − 0,1 m, réglable dans Administration.
- Seuils de rendement des barres de cheminée : champs dans Administration remplis par Yahya ; vides = pas de classement « faible ».
- Sections : on ajoute 4 m². Le « 8 » et « 8m2 » du fichier deviennent 9 m² (Yahya demandera à SMI pourquoi 8).
- Explosifs théoriques de la section 4 m² : valeurs réglables dans Administration (ordre de grandeur donné : 16 amorces, 1,5 kg de Tovex, 15 kg d'ANFO par volée). Voir Q1.
- Sigma 100 du fichier = champ Tovex de la plateforme.

Chantiers et analyses
- L'objectif de métrage n'est jamais bloquant : un chantier sans objectif s'enregistre et se saisit ; l'objectif s'ajoute après. Les 72 chantiers importés n'ont pas d'objectif.
- Analyses : objectif total du chantier + détail par type en nombre de volées ET en mètres.

Travaux annexes
- Sondage T28 : un chantier a N sondages nommés 1, 2, 3… ; cible par sondage ; suivi cumulé ; au Registre, case « Percé » ou « Fini » qui termine le sondage ; en Planification, si on planifie un sondage terminé : « Le sondage n du chantier X est déclaré terminé. Êtes-vous sûr qu'il reste des travaux dans ce sondage ? » (confirmation, sans trace).
- Trou d'ancrage : opération de forage (pas de minage) ; un nombre de trous saisi = réalisé.
- Mise à disposition : équipe, objet en texte libre, heures ; au Registre : FAIT / NON FAIT, heures si FAIT.
- Mètres de sondage : colonne à part dans le Dossier RH, jamais dans le métrage de minage.

Reprise
- Sauvegarde complète avant tout ; on vide toutes les données ; on importe uniquement juillet → novembre 2026 ; les pages restent.
- Effectif = exactement les 38 personnes du fichier, matricules provisoires 1 à 38 (chefs d'abord), nom et prénom séparés (fichier `Effectif_SMI_38_personnes.xlsx`, vérifié par Yahya), fonction majoritaire.
- Sondages importés : 8 sondages construits dans l'ordre des jours sans couper une journée (18 ; 18 ; 12 ; 18 ; 1,3 + 10,8 ; 8,4 ; 18 ; 10,8 = 115,3 m), cible = mètres réalisés, statut fini.
- Lignes sans chef : importées sans chef.
- Mois importés : restent ouverts (décision du 1er décembre).

## 8. Conception

### 8.1 Fichier de règles unique — `src/lib/operationTypes.ts`
Seule source de vérité : types officiels (minage / annexes), barres permises par type, avancée par barre (lue dans Administration, valeur par défaut barre − 0,1), sections (4, 9, 12 m²), règle « volée = minage réalisé avec ANFO ou Tovex », lecture tolérante d'une ligne sans type (= Avancement). Plus aucune comparaison `'2.4m'` ou `'9m2'` écrite ailleurs ; les cumuls passent de `*18 / *24` à des cumuls par barre.

### 8.2 Administration
Avancées des barres de cheminée ; seuils de rendement par barre ; explosifs théoriques de la section 4 m² (amorces, Tovex, ANFO par volée).

### 8.3 Chantiers et répertoire
`advanceTypes` (≥ 1, cases à cocher), section (4 / 9 / 12 m²), objectif facultatif, sondages du chantier (nom, cible, cumul, reste, statut). Répertoire : badges et filtre par type.

### 8.4 Planification
Minage : colonne obligatoire « Type d'avancement » (types du chantier, auto si un seul) ; barres filtrées par type. Travaux annexes : type d'annexe ; sondage → choix du sondage, « Réalisé X m / cible Y m », alerte si terminé ; mise à disposition → équipe, objet, heures.

### 8.5 Registre journalier
Type repris et modifiable, écart plan/réel signalé. Sondage : mètres du jour + « Percé » / « Fini » (le sondage passe à terminé au scellement). Ancrage : nombre de trous. Mise à disposition et Roulvage : FAIT / NON FAIT, heures si FAIT.

### 8.6 Analyses
Par type (volées, mètres) et par barre dans Chantiers, Espace DT, rapports, Dossier RH ; Travaux annexes dans leurs propres blocs (sondage en mètres, ancrage en trous, mise à disposition en heures, boulonnage en boulons et m² de grillage).

### 8.7 Page d'import Superadmin
1. Sauvegarde JSON de toutes les collections (vérifier le volume face à la limite gratuite de 50 000 lectures/jour).
2. Dépôt du fichier Excel + fichier de l'effectif → aperçu : 72 chantiers, 38 personnes, 8 sondages, totaux par mois et période, comparés automatiquement aux totaux de référence (section 4).
3. Suppression des collections de données (journaux conservés ; demandes d'approbation en attente vérifiées avant).
4. Écriture : effectif, chantiers, fiches de planification (datées de la veille, identiques au réalisé, pour ne pas créer de fausses absences après le 17 novembre), registres scellés, volées ratées avec leur cause.
5. Recalcul par la plateforme et comparaison à l'aperçu : tout écart est affiché ; zéro écart attendu.

### 8.8 Ordre de construction
0 règles + Administration → 1 moteur de calcul partagé (barres, sections, volée) → 2 Chantiers → 3 Planification → 4 Registre + Travaux annexes → 5 analyses et Espace DT → 6 page d'import. Après chaque étape : relecture indépendante des fichiers modifiés ; Gemini sollicité pour une analyse quand une étape le justifie.

## 9. Laissé au constructeur
Noms des champs Firestore, découpage en composants, style visuel (celui de chaque page, clair), messages d'erreur, ordre technique des suppressions.

## 10. Choix faits par Claude (à vérifier par Yahya)
- Roulvage et Réctification traité comme la mise à disposition : FAIT / NON FAIT et heures.
- Ancrage : le nombre de trous est la seule quantité ; pas de mètres.
- Explosifs théoriques Administration : seulement pour la section 4 m² ; 9 et 12 m² gardent le calcul actuel (`explosifsCalc.ts`) — voir Q1.

## 11. Décisions complémentaires (3 décembre, 13 h 21) — remplacent la section 10 là où elles diffèrent

- Explosifs théoriques par volée : RÉGLABLES dans Administration pour toutes les barres et tous les types d'avancement (amorces, Tovex kg, ANFO kg). Valeurs par défaut : celles du calcul actuel (`explosifsCalc.ts`) pour 9 et 12 m² ; 16 amorces, 1,5 kg de Tovex, 15 kg d'ANFO pour la section 4 m². Cela remplace l'ancienne règle « calcul ANFO/TOVEX codé en dur ».
- Libellé : « Relevage et rectification » (le fichier écrit « Roulvage et Réctification » ; l'import fait la correspondance). Relevage = pétard foré pour faire sauter une bosse qui dépasse l'horizontale de la galerie ; rectification = bosses des parements ou du toit. Saisie : FAIT / NON FAIT, nombre de pétards, explosifs consommés (1 amorce par pétard ; Tovex possible, jusqu'à 2 cartouches de 100 g par pétard ; ANFO possible, facultatif). Ces explosifs comptent dans la consommation réelle, jamais comme volée ni dans les kg/m du minage.
- Trou d'ancrage : opération de forage, pas de minage. Saisie : nombre de trous, barre utilisée (le plus souvent 1,2 m), longueur forée demandée par trou (ex. 1 m). Métrage d'ancrage = trous × longueur demandée, suivi à part, jamais dans le métrage de minage.
- Sondage T28 dans les attachements géomètre et la fiabilité (Espace DT) : oui, en dernière étape.
- Effectif : fichier corrigé par Yahya (BOUTAYARA ICHOU, HAMZA IDIR, TAMAAI ELHOUSSAINE, AIT ALI OULHAJ ELHOUSSAINE ; AFROU ALI et DAHNICH OMAR gardés).

## 12. Questions ouvertes
Aucune bloquante. Le plan d'exécution signale les choix faits par Claude.
