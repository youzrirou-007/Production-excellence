# Étape 1 : correctifs finaux (contre-vérification de Gemini et tes 3 réponses)

**Livraison** : `MAJ_etape1_correctifs_finaux.zip` (14 fichiers, chemins complets)
**Versions** : `b123790` (ton code actuel) → `956cb7d`
**Contrôles** : types stricts 0 remarque, gardien vert, 16 tests sur 16, construction du site OK, 4 pages rendues sans erreur. Report automatique testé sur la copie de ta base. Ton code + ce ZIP + le fichier supprimé = exactement le code testé (380 fichiers, 0 écart).

## Où placer les fichiers

1. **Décompresse le ZIP à la racine du projet**, là où se trouve `package.json`. Il remplace 13 fichiers et en ajoute 1 nouveau : `src/lib/dfMeterMigration.ts`.
2. **Supprime ce fichier**, qui ne sert plus (c'était la carte de l'outil) : `src/components/admin/DfMeterTransferCard.tsx`. Garde le dossier `src/components/admin` : il contient d'autres fichiers.

## Tes 3 réponses

### 1. Chaque volée traitée toute seule
Le contrôle du scellement « le rendement dépasse la barre » regarde maintenant **chaque volée** : mètres de la ligne ÷ volées de la ligne. Comme chez toi une ligne = une volée, rien ne change au quotidien. Une ligne juste n'est jamais bloquée. Seule une volée avec plus de mètres que la longueur de la barre (ex. 1,9 m avec une barre de 1,8 m) reste signalée, parce que c'est physiquement impossible.

### 2. Sans outil, sans sauvegarde
La carte de la page Import SMI est retirée. **Le report se fait tout seul, une seule fois** : la première fois que tu ouvres la plateforme avec ton compte Superadmin après le déploiement.
- Les 14 m des creusements divers sont reportés sur l'avancement du même secteur et du même mois (53 registres). Aucune ligne ne dépasse sa barre, et les totaux par mois et par secteur ne changent pas.
- Une notification verte te le confirme. La trace est dans les Traces d'audit (« REPORT_METRES_CREUSEMENTS_DIVERS »).
- Un repère dans les réglages empêche qu'il se refasse, même avec deux onglets ouverts en même temps.
- S'il y avait le moindre souci de total, rien n'est écrit et une notification rouge te le dit.

### 3. Décembre
D'accord : tu m'enverras le même fichier, coupé à décembre seulement. Je construirai l'**étape 0** (ajouter un mois sans vider la base). À l'import, la plateforme mettra **elle-même** les mètres des creusements divers de décembre sur l'avancement, sans outil.

## La contre-vérification de Gemini

| Point | Vrai ? | Ce que j'ai fait |
|---|---|---|
| B1 Espace DT, Comparatif : ANFO/m (carte et 12 mois) | **Oui** | ANFO sans DF. |
| B2 Espace DT, PDF mensuel : ANFO, Tovex, amorces par mètre | **Oui** | Le PDF reprend les ratios déjà justes de la revue des tirs. |
| C1 Le gardien ne voyait pas `kg / met` ni `perM(anfo, mètres)` | **Oui** | Il les voit maintenant. Testé : sur l'ancienne version, il trouve bien ces 2 fautes. |
| C2 Mètres par poste des aides-mineurs | **Oui** | Calculé sur les **postes au mètre** seulement. Si l'aide a des postes en creusement divers, la case l'indique : « sur N postes au mètre · X postes en creusement divers ». Les compteurs existent maintenant pour le mineur et l'aide (postes au mètre, postes en DF seuls, postes mixtes). Leur affichage complet viendra avec la page « Creusements divers ». |
| C3 Repasser une ligne de DF à Avancement | **Non** | Gemini dit qu'une ligne neuve affiche l'avancée théorique. C'est faux : une ligne neuve démarre à **0** (`fromPlan.ts:125`, `rows.ts:23`). Repasser à Avancement donne exactement l'état d'une ligne neuve. |
| Champ inutilisé dans la page Analyse | Oui | Retiré. |
| kg/volée et amorces/volée | Juste | Rien à changer : ces ratios gardent les DF au numérateur et au dénominateur. |
