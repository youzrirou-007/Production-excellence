# Rapport d'équilibrage — fichier « ACTIVITÉ HYDROMINES SMI » (1er juillet → 30 novembre 2026)

Préparé le 3 décembre 2026 pour l'intégration des cinq mois dans la plateforme Production HydroMines.
Fichiers joints :

- `DATA_SMI_juillet-novembre_2026_equilibree.xlsx` (données équilibrées, totaux par mois, modifications, totaux, mineurs et aides) ;
- `Chantiers_SMI_par_secteur.xlsx` (72 chantiers, une feuille par secteur) ;
- `Volees_ratees_SMI_juillet-novembre_2026.xlsx` (324 ratées et non faits, par cause et par mois).

## 1. Le problème

Le fichier SMI mélange parfois deux travaux sur une seule ligne. Exemples :

- un boulonnage qui porte aussi les trous, les amorces et l'ANFO d'une volée ;
- un avancement qui porte aussi des boulons ou du grillage.

D'autres lignes ont une opération mal choisie : un « boulonnage » sans aucun boulon mais avec des explosifs, ce qui est en réalité un avancement.

La plateforme range chaque travail à sa place : le minage d'un côté, les travaux annexes (boulonnage, soutènement, sondage, ancrage…) de l'autre. Importer ces lignes telles quelles aurait mis des explosifs dans le boulonnage et des boulons dans le minage. Les analyses, les scores des mineurs et la consommation par mètre auraient été faux.

## 2. La règle d'équilibrage (une seule, appliquée partout)

Quand une ligne porte les valeurs de deux familles d'opération, on la **sépare en deux lignes**. Les deux lignes gardent la même date, le même poste, le même ouvrage, la même équipe (chef, mineur, aide) et le même statut. Chaque famille reprend **ses propres valeurs**.

- **Aucune valeur n'est inventée, aucune n'est perdue.**
- Les totaux du fichier sont donc conservés, mois par mois.
- Chaque ligne modifiée garde son numéro de ligne d'origine. La feuille « Modifications » dit, pour chacune, ce qui a changé et pourquoi.

## 3. Ce qui a été corrigé (167 modifications)

| Cas | Lignes | Ce qui est fait | Pourquoi |
|---|---|---|---|
| Boulonnage + volée sur la même ligne | 568, 1137, 1723 | Séparée en un Boulonnage (boulons, trous des boulons) et un Avancement (trous de volée, amorces, ANFO, Sigma). Exemple, ligne 1137 : 47 trous = 19 boulons + 28 trous de volée. | Jamais d'explosif dans le boulonnage. |
| Boulonnage sans boulon, avec explosifs | 1650, 1713 | Devient Avancement. La ligne 1713 garde son 1,2 m. | Avancement mal saisi (décision de Yahya). |
| Boulonnage sans boulon, avec grillage | 1352 | Devient Soutènement (grillage), FAIT. | Grillage posé, aucun boulon saisi. Aucun nombre de boulons n'est inventé. |
| Avancement ou creusement divers avec boulons ou grillage | 18 lignes (260, 294, 311, 837, 845, 868, 898, 988, 1158, 1445, 1494, 1498, 1564, 1600, 1609, 1626, 1641, 1714) | Séparée en Minage et Boulonnage (ou Soutènement si seulement du grillage). | Deux travaux saisis sur une ligne. |
| Statut du boulonnage | 1370, 1408 (sans statut) et 1 ligne saisie ratée avec des boulons | FAIT. | Des boulons sont posés : c'est FAIT (règle de Yahya). |
| Boulonnage sans boulon | 7 lignes | NON FAIT, avec leur cause dans les Explications. | Aucun boulon : NON FAIT. |
| Libellés | Trou d'encrage (2 lignes), Roulvage et Réctification (1 ligne) | Trou d'ancrage (réalisé), Relevage et rectification. | Orthographe et décision de Yahya. |
| Demi-unités | 607 (trous et amorces), 1695 (amorces et détonateurs retard) | 37,5 → 37. | Une demi-unité n'existe pas. |
| Lignes vides | 1080, 1092 (« 570 Bassin ») | Non importées. | Seule la barre est saisie, aucun chiffre : aucun total touché. |
| Lignes 1068, 1080, 1092 (« 570 Bassin ») | 3 | Non importées. | Ni réalisées ni ratées, aucune amorce, aucun mètre, aucun explosif : rien à importer, aucun total touché. |
| Lignes sans ouvrage | 1704 → 1163 DF ; 1706, 1743, 1771 → 1120 Accès ; 1761, 1774 → 1344 recoupe niche ; 1769 → 1142 TR1 ; 1773 → 1163 DF | Attribuées par Yahya. | Le fichier ne donne pas l'ouvrage ; attribution faite d'après le suivi de l'équipe (mêmes mineur et aide les jours voisins, chantiers occupés au même poste). |
| Ratées sans cause | 9 lignes (septembre) | Importées comme ratées non expliquées, à justifier dans Explications. | Aucune cause dans le fichier. |
| Sections | 143 lignes de creusement divers | Avancement et Avancement Cheminée : section du fichier. Creusement divers (DF) : 12 m² pour toutes les lignes. Travaux annexes : pas de section. | Le DF a ses propres explosifs théoriques (décision de Yahya) ; les travaux annexes se comptent en nombre. |

## 3 bis. Compléments pour la plateforme (aucun total touché)

| Cas | Lignes | Ce qui est fait | Pourquoi |
|---|---|---|---|
| Réalisé avec des mètres mais sans explosif | 16 lignes (22,36 m) | Mètres gardés dans tous les totaux ; la ligne ne compte pas comme une volée. | Aucun ANFO ni Tovex saisi : ce n'est pas une volée, mais l'avancement a été fait. |
| Avancement sans section | 44 lignes | Section reprise des autres avancements du même chantier, quand il n'y en a qu'une. | Le fichier ne donne pas la section ; on reprend celle du chantier, sans l'inventer. |
| Cheminée saisie « Avancement » | 11 lignes (Cheminée 1337 : 7 ; 1183 Cheminée : 1 ; Brettelle RB158 : 3) | Opération « Avancement » → « Avancement Cheminée ». Section laissée vide : pas d'explosifs théoriques. Les ratées 520, 533 (Cheminée 1337) et 1100 (Brettelle RB158) étaient saisies en 1,8 m : faute de saisie, corrigée en 1,2 m (une cheminée ne se fore jamais à 1,8 m ; décision de Yahya). Aucun mètre ni explosif sur ces lignes. | L'ouvrage est une cheminée (décision de Yahya). Seul le type change : mètres, explosifs, volées et statut identiques. Aucune ligne du chantier ne donne de section. |
| Creusement divers (DF) | 143 lignes | Section 12 m². | Décision de Yahya. |
| Barre absente ou impossible (0 ; 1,5 m) | 6 lignes (886, 1125, 1184, 1185, 1186, 1207) | Barre de 1,8 m, seule barre des autres lignes du même chantier. | Une barre de 0 ou 1,5 m n'existe pas ; la barre ne change aucun total. |
| Rendement faible | volées sous les seuils « Faible » : 279 lignes (278 à 1,3 m ou moins avec la barre de 1,8 m, dont la ligne 940 après correction de sa barre ; 1 à 1,9 m ou moins avec celle de 2,4 m). Les 5 lignes à 1,3 m sans explosif (56, 569, 832, 845, 1015) ne sont pas des volées : pas d'explication | Explication importée : « Non expliqué dans le fichier de suivi Google Sheets ». | Le fichier SMI n'a pas d'explication de rendement ; la plateforme les montre expliquées. |
| Colonne « Retard » (micro-retard + retard) | 13 lignes | Corrigée ligne par ligne pour égaler la colonne « Amorces ». Total micro-retard + retard = total amorces = **29 189**. La plateforme garde un seul champ, « Amorces ». | La colonne « Amorces » suit le nombre de trous chargés ; la colonne « Retard » était vide ou fausse sur ces lignes (ex. ligne 607 : 5 au lieu de 37). |
| Volées ratées avec métrage | 605 (1,4 m), 660 (1,0 m), 664 (1,4 m) | Le métrage quitte la volée ratée et va sur des volées réalisées du **même chantier et du même mois**, d'abord celles du même mineur, par pas de 0,1 m, sans dépasser la barre − 0,1 m. La ratée garde sa cause, déjà expliquée. | Une volée ratée ne porte pas de métrage. Les totaux du mois, du secteur et du chantier ne changent pas. Le détail de chaque report est dans « Modifications ». |
| Cause sur une ligne FAIT | 1 ligne (30 : boulonnage, 5 boulons) | Cause « Faible air comprimé » retirée. | La ligne est FAIT : il n'y a rien à expliquer. Sans cela, la plateforme créerait une explication qui ne correspond à aucun écart. |
| Avancement avec une barre de 1,2 m | 832 (Traçage -440), 940 (Recoupe vers cheminée RB159) | Barre 1,2 m → 1,8 m ; l'opération reste « Avancement ». La ligne 940 (1,0 m) devient un rendement faible et reçoit l'explication importée. | Faute de saisie : un avancement se fore à 1,8 m ou 2,4 m, jamais à 1,2 m (décision de Yahya). Mètres et explosifs identiques. |
| Causes des ratées | 315 lignes | Libellés de la plateforme : Faible air comprimé (« Air Comprimé »), Absence (personnel), Panne perforateur (« Panne marteau »), Retard de descente, Retard de descente — panne skip / grève SMI, orthographe corrigée pour les autres. | Liste réorganisée par Yahya ; la cause d'origine reste dans la colonne « cause du fichier ». |

## 4. Les totaux : identiques au fichier

L'écart est de 0 pour chaque mois et sur la période :

| Indicateur | Fichier SMI | Plateforme | Écart |
|---|---|---|---|
| Rendement total | 1 566,02 m | 1 566,02 m | 0 |
| ANFO | 38 478,5 kg | 38 478,5 kg | 0 |
| Sigma 100 (Tovex) | 4 014 kg | 4 014 kg | 0 |
| Amorces | 29 189 | 29 189 | 0 |
| Trous | 34 427 | 34 427 | 0 |
| Boulons | 4 840 | 4 840 | 0 |
| Grillage | 735,3 m² | 735,3 m² | 0 |

(Amorces et trous : après les corrections des demi-unités 37,5 → 37. Micro-retard + retard = amorces = 29 189 après correction des 13 lignes.)

## 4 bis. Par secteur : identique aussi

La feuille « Totaux par secteur » compare les 7 totaux (rendement total, ANFO, Tovex, amorces, trous, boulons, grillage) pour chaque secteur et chaque mois : 0 écart partout. Elle donne aussi, par secteur, la part minage et la part sondage T28.

| Secteur | Rendement total (5 mois) | dont minage | dont sondage T28 |
|---|---|---|---|
| Imiter 1 | 385,7 m | 385,7 m | 0 |
| Imiter 2 | 518,42 m | 518,42 m | 0 |
| Imiter Est | 661,9 m | 546,6 m | 115,3 m |
| **Total** | **1 566,02 m** | **1 450,72 m** | **115,3 m** |

Le seul écart de répartition est à Imiter Est, en novembre : +1,2 m de minage (ligne 1713, boulonnage devenu avancement). Le rendement total d'Imiter Est reste le même.

## 5. Ce qui change, c'est seulement la répartition

| Répartition | Fichier SMI | Plateforme | Raison |
|---|---|---|---|
| Mètres de minage | 1 449,52 | 1 450,72 | Ligne 1713 rendue au minage (+1,2 m). Les 3,8 m des volées ratées restent dans le minage, sur des volées réalisées du même chantier. |
| Mètres saisis sur du boulonnage | 1,2 | 0 | Idem. |
| Mètres de sondage T28 | 115,3 | 115,3 | — |
| ANFO du minage | 38 303,5 kg | 38 478,5 kg | 175 kg rendus au minage. |
| ANFO saisi sur du boulonnage | 175 kg | 0 | Jamais d'explosif dans le boulonnage. |
| Trous de minage | 29 969 | 30 069 | 100 trous de volée rendus au minage. |
| Trous du boulonnage (trous des boulons) | 4 438 | 4 338 | Idem. |
| Trous d'ancrage | 20 | 20 | — |
| Boulons saisis sur du minage | 359 | 0 | Rendus au boulonnage. |
| Volées (minage réalisé avec ANFO ou Sigma) | 1 158 | 1 163 | Lignes 1650 et 1713, plus les 3 volées séparées des boulonnages. |

## 6. Par mois (plateforme)

| Mois | Minage réalisé | Minage raté | Volées | Mètres de minage | Mètres de sondage | Boulons | Grillage (m²) | ANFO (kg) | Tovex (kg) | Amorces | Trous |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Juillet | 244 | 58 | 237 | 284,5 | 0 | 1 245 | 177,3 | 8 001,5 | 857,5 | 5 667 | 6 975 |
| Août | 237 | 40 | 231 | 330,2 | 67,3 | 668 | 68 | 7 700 | 775 | 5 913 | 6 581 |
| Septembre | 242 | 73 | 237 | 296,4 | 48 | 773 | 36 | 6 774 | 824 | 5 628 | 6 413 |
| Octobre | 225 | 102 | 223 | 299,02 | 0 | 746 | 112 | 6 753 | 780 | 5 656 | 6 438 |
| Novembre | 245 | 41 | 235 | 240,6 | 0 | 1 408 | 342 | 9 250 | 777,5 | 6 325 | 8 020 |

## 7. Mineurs et aides-mineurs

Pour chacune des 38 personnes et pour chaque mois, la feuille « Mineurs et aides » compare le fichier et la plateforme. Les boulons et l'ANFO de chaque personne sont **identiques**, puisque une ligne séparée garde la même équipe. Les mètres de minage changent seulement pour :

- l'équipe de la ligne 1713 (23 novembre, boulonnage devenu avancement) : ASSARRARE YOUSSEF +1,2 m, OURKIYA YOUSSEF +1,2 m ;
- les équipes des 3 volées ratées avec métrage (août) et celles des volées qui ont reçu ce métrage (le détail est dans la feuille « Mineurs et aides » et dans « Modifications »).

## 8. Sondages T28 (« Traçage -440 »)

Les 8 sondages sont construits dans l'ordre des jours, sans couper une journée :

| Sondage | Mètres | Fin |
|---|---|---|
| 1 | 18 (7 août) | 7 août |
| 2 | 18 (8 août) | 8 août |
| 3 | 12 (10 août) | 10 août |
| 4 | 18 (11 août) | 11 août |
| 5 | 1,3 + 10,8 = 12,1 | 3 septembre |
| 6 | 8,4 | 7 septembre |
| 7 | 18 | 10 septembre |
| 8 | 10,8 | 11 septembre |
| **Total** | **115,3 m** | |

Les deux journées ratées du 5 et du 6 août (« Préparation de chantier ») sont rattachées au sondage 1. La cible de chaque sondage = ses mètres réalisés, et son statut est fini.

## 9. Chantiers et volées ratées

- **72 chantiers :** 20 à Imiter 1, 26 à Imiter 2 et 26 à Imiter Est. Il n'y a plus de groupe « sans ouvrage » : les 8 lignes sont attribuées.
- **6 chantiers sans minage** n'ont que des travaux annexes, donc pas de type d'avancement : Accès 1316, 1163 Cheminée, 1164 Accès vers Chemineé, 540 BASSIN, Cheminée 340, Cheminée 410.
- **Ratées et non faits :** 324 lignes (le fichier en comptait 325 : le boulonnage de la ligne 30, saisi raté, avait 5 boulons posés : il est devenu FAIT). Ce sont 297 avancements ratés, 3 avancements de cheminée ratés, 14 creusements divers ratés, 2 sondages ratés, 7 boulonnages NON FAIT et 1 mise à disposition NON FAIT.
- **Par mois :** juillet 61, août 44, septembre 75, octobre 102, novembre 42.
- **Causes :** 315 ont une cause (Air Comprimé 86, Absence 63, Panne d'engin 60, Panne marteau 44, Outillage de Foration 17…). 9 n'ont aucune cause. Le fichier comptait 87 « Air Comprimé » : la ligne 30 est devenue FAIT et sa cause a été retirée.

## 10. Plus aucun point ouvert sur les données

Toutes les lignes sont tranchées. Le grillage de 1,3 m² de la ligne 294 est gardé avec sa décimale, pour que le total mensuel reste exact (décision de Yahya).
