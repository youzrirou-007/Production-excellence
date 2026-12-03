# MISSION : DEUXIÈME ANALYSE DU PLAN ET DES DONNÉES DE REPRISE — NE MODIFIE AUCUN FICHIER DU CODE

Les dossiers `docs/` et `AUDITS/` viennent d'être remis à la racine du projet par Yahya (ils avaient été supprimés) : ils contiennent la conception, le plan, les données de reprise et tes deux audits précédents.

Tu es l'auditeur de la plateforme « Production HydroMines ». Tu ne modifies, ne crées et ne supprimes AUCUN fichier de code, et tu n'écris rien dans Firestore.
Écris ton analyse dans `AUDITS/AUDIT_plan_v2_et_reprise.md`.

## À lire en entier, dans cet ordre

1. `docs/superpowers/specs/2026-12-03-types-avancement-reprise-smi-design.md` — la conception (sections 7 et 11 : décisions de Yahya).
2. `docs/superpowers/plans/2026-12-03-types-avancement-reprise-smi.md` — le plan révisé après ton premier audit. La dernière section, « Décisions du 3 décembre après-midi », remplace tout texte contraire.
3. `docs/superpowers/reprise/Rapport_equilibrage_donnees_SMI.md` et les 4 classeurs du même dossier : données équilibrées, chantiers par secteur, volées ratées, effectif.
4. Ton audit précédent `AUDITS/AUDIT_plan_types_avancement.md`, pour vérifier que chacun de tes points est bien traité.
5. Le code réel cité.

Les décisions de Yahya ne se discutent pas. Si une décision casse le code, prouve-le (fichier + ligne) et laisse Yahya trancher. N'invente aucune règle.

## Ce que je te demande

A. **Suivi de ton premier audit.** Pour chacun de tes 12 points de correction : traité, partiellement traité ou non traité dans le plan révisé ? Où (tâche, étape) ?
B. **Données équilibrées → plateforme.** Pour chaque colonne de la feuille « Données équilibrées » : dans quel champ Firestore va-t-elle (registre `production/{date}` : `minage[]` ou `boulonnage[]`, `plan` / `reel`, `planEncadrement`, `sectorChefs` ; `chantiers` ; `personnel` ; `non_realisation_explanations`) ? Signale toute colonne sans destination et tout champ obligatoire de la plateforme qui n'a pas de colonne.
C. **Totaux par mois.** Avec les fonctions actuelles de la plateforme (`daySummaries.ts`, `sectorAggregates.ts`, `chantierProgress.ts`, `rhDossier.ts`, `boulonnageReport.ts`, `failedBlasts.ts`, `nonRealisation.ts`), retrouvera-t-on exactement les totaux de la feuille « Totaux par mois » (8 totaux × 5 mois) et ceux de la feuille « Mineurs et aides » ? Quelle fonction donnerait un autre chiffre, et pourquoi (ratées avec mètres, lignes sans section, chantiers sans type, « SANS OUVRAGE », boulonnage avec trous, grillage décimal, ligne réalisée sans explosif) ?
D. **Volées ratées.** Les 324 lignes : identifiants exacts des explications, affichage dans Explications et Volées ratées, ratées non expliquées (9), NON FAIT des travaux annexes (8) — que manque-t-il dans le plan ?
E. **Nouveaux risques** créés par les décisions de l'après-midi : type d'avancement obligatoire seulement pour les chantiers de minage ; section portée par chaque ligne de minage (un chantier peut avoir des lignes à 9 et à 12 m²) ; explosifs théoriques par type × section × barre avec des valeurs propres au creusement divers ; décimale de grillage ; trous du boulonnage gardés sur la ligne ; ratées non justifiées affichées quel que soit l'âge du mois ; 8 lignes dont l'ouvrage a été attribué par Yahya.
F. **Ordre et faisabilité** d'ici demain soir : ce qui peut être livré en premier pour que SMI voie les cinq mois dans la plateforme, sans casser une page.

## Format

Français clair ; une section par lettre ; pour chaque point : fichier + ligne, problème, gravité (bloquant / important / mineur), correction proposée ; « constaté dans le code » séparé de « hypothèse ». Termine par la liste des corrections au plan, la plus importante d'abord, puis les questions pour Yahya.

Rappel : AUCUNE modification de code, AUCUNE écriture dans Firestore.
