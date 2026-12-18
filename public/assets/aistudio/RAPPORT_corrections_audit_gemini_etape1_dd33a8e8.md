# Étape 1 : corrections après l'audit de Gemini

**Livraison** : `MAJ_etape1_corrections_audit_gemini.zip` (17 fichiers, chemins complets)
**Où le placer** : décompresse-le à la racine du projet, là où se trouve `package.json`. Il remplace 16 fichiers et en ajoute 1 nouveau : `scripts/df-ratios-test.ts`.
**Versions** : base = ton code actuel (`b18ad29`, identique à ton ZIP envoyé) → `b123790`.
**Contrôles** : types stricts 0 remarque, gardien vert, 16 tests sur 16, construction du site OK, 4 pages rendues sans erreur. Ton code + ce ZIP = exactement le code testé (380 fichiers comparés).

## Chaque point de Gemini, vérifié dans le code

| Point | Vrai ? | Ce que j'ai fait |
|---|---|---|
| B1 Registre : total du jour du taux d'arrachement | **Oui** | Les volées de DF sortent aussi du total du jour (comme par poste). Le 12/11 : 63,1 % → **81,6 %**. |
| B2 Historique et tendances : 3 calculs kg/m | **Oui** | Courbe lissée, comparaison de périodes et total de période utilisent l'ANFO sans DF. |
| B3 Dossier RH : kg/m mois par mois | **Oui** | Écran et PDF utilisent l'ANFO sans DF. |
| B4 Report sur une ligne à plusieurs volées | **Risque réel** (aujourd'hui toutes tes lignes ont 0 ou 1 volée) | Plafond du report = jamais plus d'**une barre** sur une ligne : le scellement ne bloquera jamais. Prouvé par un test. |
| B5 Import de décembre bloqué | **Oui** | C'est l'**étape 0** du plan (« ajouter un mois sans vider la base »). Je la fais à part : j'ai besoin de ta réponse (question 3). |
| C1 Alerte « baisse 3 semaines » | **Oui, c'était ma faute** | Les volées de DF ne comptent plus dans cette moyenne. Prouvé par un test qui échoue sur l'ancienne version. |
| C2 Repasser une ligne de DF à Avancement | **Non, voulu** | Au Registre, le métrage réel se saisit toujours à la main : une case à 0, c'est une case vide, comme sur une ligne neuve. |
| C3 Ancienne ligne sans `realMeterage` | **Cas impossible** | Pour la plateforme, une telle ligne compte 0 m : elle ne reçoit jamais rien. Ajouté quand même : une ligne sans partie « réel » n'est jamais réécrite. |
| C4 Import : métrage prévu d'un DF | **Oui** | L'import écrit 0. Les 286 valeurs changées sont toutes des lignes de DF. |
| C5 Report « tout ou rien » | Choix | Je conseille de garder « tout ou rien » (question 2). |
| C6 Le gardien ne voyait pas les ratios | **Oui** | Il surveille maintenant chaque division « explosifs ÷ mètres ». En plus, un nouveau test avec des DF chargés en ANFO et en volées vérifie 20 ratios. |

## Ce que j'ai trouvé en plus (Gemini ne l'avait pas vu)

- **Espace DT, Journal du jour** : le kg/m du jour et celui du cumul du mois (écran et PDF) comptaient l'ANFO des DF. Corrigé.
- **Espace DT, simulateur** : sa référence (m/volée et kg/m du dernier mois) comptait les volées et l'ANFO des DF. Corrigé.

## Ce qui ne change pas
Les mètres réalisés et prévus de chaque mois, les totaux de consommation d'explosifs, et l'outil de report sur tes données : toujours 14 m, 2 groupes, 53 registres. Tu n'as pas encore lancé le report : fais-le après ce ZIP, comme expliqué dans le rapport précédent.
