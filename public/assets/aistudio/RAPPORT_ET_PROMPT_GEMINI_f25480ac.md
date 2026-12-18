# Rapport + prompt pour Gemini — nouveautés depuis sa dernière vérification

Plateforme Production HydroMines / HYDROSMI (React 19, TypeScript, Vite, Firebase offre Spark, site SMI Imiter).
Gemini a validé l'étape 1 (commit `956cb7d`, « Conforme avec remarques »). Ce rapport couvre **les 3 commits suivants** :

| Commit | Contenu |
|---|---|
| `57ec8a5` | Une seule volée par galerie et par poste ; phrase du Comparatif sans creusements divers |
| `9b78e37` | Nouvelle page « Creusements divers » (étape 3) |
| `24724a4` | Correction des types mal saisis (SMI) ; nouvelle règle « volée ratée sans ANFO » |

---

## 1. Règles métier décidées par Yahya (la référence pour juger le code)

1. **Métrage** = Avancement + Cheminées (bretelles = cheminées) + Sondage T28 (compté à part, dans `boulonnage[]`).
2. **Creusement divers** (DF, niches) : **jamais de mètres**. Payé **au devis**. Ses volées, volées ratées et explosifs restent dans les totaux de consommation, jamais dans un ratio « par mètre ».
3. **Une ligne = une volée.** Une galerie ne peut avoir **qu'une seule volée par poste** : saisir 2 ou plus est **refusé** et la case revient à 1 (au registre et au scellement).
4. **Le type est lu sur la ligne**, jamais sur le chantier.
5. **Types mal saisis dans le suivi Excel SMI** (fautes de saisie) :
   - « 1143 Recoupe Niche 1 » et « 1143 Recoupe Niche 2 » sont des **accès vers les niches** → **Avancement partout** ;
   - « Niche 570 » → **Creusement divers partout**.
6. **Nouvelle règle (ANFO théorique)** : une **volée ratée avec 0 kg d'ANFO saisi ne compte pas au théorique** (0 kg théorique, et elle n'est pas non plus comptée « sans théorique »). Une volée ratée **avec** de l'ANFO saisi garde 1 volée au théorique. La règle est dans un seul fichier, donc elle vaut partout : Espace DT, Dossier RH, Analytique, page Creusements divers.
7. **Report des anciens mètres** : automatique, une seule fois, **sans outil ni sauvegarde**. Les mètres sont reportés sur l'avancement du **même secteur**, du **même mois calendaire** et du **même mois de clôture**, au prorata de la marge sous l'avancée de chaque barre, au centimètre près. Si un seul total par mois et par secteur change, **rien n'est écrit**.
8. **Devis** : ils arriveront **fin janvier**. Pour l'instant, on prépare seulement leur place. Le coût est un seul « Coût personnel » saisi à la main, avec l'engin à 600 DH/h par défaut (réglable). HT ou TTC n'est pas encore décidé.
9. **Décembre** : reporté à janvier (étape 0 : import d'un mois sans vider la base).

---

## 2. Ce qui est nouveau, fichier par fichier

### A. Une seule volée par poste (`57ec8a5`)
- `src/features/registre/editing/cells.ts` : si `realRounds > 1`, une notification d'erreur s'affiche et la case revient à 1.
- `src/features/registre/actions/seal.tsx` : le scellement refuse une ligne avec `realRounds > 1` (« une galerie n'a qu'une seule volée par poste, remettez 1 »).
- `src/features/registre/sheets/minage.tsx` : la case a `max={1}`.
- `src/components/dt/MonthlyCompare.tsx` : la phrase sous la carte donne l'ANFO **sans** les creusements divers.

### B. Page « Creusements divers » (`9b78e37`)
- **Nouveaux fichiers** :
  - `src/pages/CreusementsDivers.tsx` (affichage, **lecture seule**, aucune écriture) ;
  - `src/lib/creusementsDivers.ts` (calcul `buildDfMonth`, `ecartPct`) ;
  - `scripts/creusements-divers-test.ts`.
- Menu : catégorie Opérations, juste après Chantiers (`src/components/Layout.tsx`, id `creusements_divers`). Routage : `src/App.tsx`.
- Onglets :
  - **Vue d'ensemble** : 4 chiffres du mois, cartes « À regarder » (faits seulement, aucun seuil inventé), tableau par chantier avec la colonne Devis « À recevoir » ;
  - **Fiches** : calendrier jour par jour, explosifs, place du devis (bouton désactivé), coût en « coût partiel », liste des mineurs avec leurs postes, chefs de poste ;
  - **Rentabilité** : visible seulement par `admin` et `direction`, la place est prête.
- Règles du calcul :
  - seules les lignes `isCreusementDivers` comptent ;
  - un poste = un couple (jour, poste) par chantier ;
  - seuls les registres **scellés** comptent ;
  - la période est le **mois de clôture** (`getMonthPeriod`) ;
  - écart ANFO comme l'Espace DT : réel et théorique **seulement sur les lignes qui ont un théorique** ;
  - les lignes d'un autre type sur le même chantier sont **signalées** (`otherTypeRows`), jamais comptées ;
  - **aucune lecture de mètres** dans ce fichier.
- Récapitulatif PDF : `printElement`.

### C. Types mal saisis + règle « volée ratée sans ANFO » (`24724a4`)
- `src/lib/theoreticalAnfo.ts` : nouvelle règle n°6 (une seule fonction, `theoreticalAnfoOfRow`).
- **Nouveau** `src/lib/typeCorrections.ts` : `TYPE_CORRECTIONS` (3 chantiers), `planTypeCorrections(docs, chantiers)` (préparation pure, sans écriture). Elle corrige `reel.advanceType` et `plan.advanceType`, et ramène chaque chantier à un seul type (`advanceTypes`).
- **Nouveau** `src/lib/typeCorrectionMigration.ts` : `runTypeCorrectionOnce(actor)`.
  - Une seule fois, pour le Superadmin, **après** le premier report (`dfMetersToAvancement2026`).
  - Repère : `settings/migrations.typeCorrections2026`.
  - Les mètres des lignes devenues « Creusement divers » sont reportés par `planDfMeterTransfer` (même règle que le premier report).
  - Contrôle des totaux, sinon rien n'est écrit.
  - **Une** transaction : relecture des registres touchés, trace `audit_logs` (`CORRECTION_TYPES_SAISIE_SMI`), `lastAuditId` sur chaque registre, `advanceTypes` des 3 chantiers, repère.
- `src/components/Layout.tsx` : enchaîne les deux corrections automatiques, et notifie la réussite ou le refus.
- Tests : nouveau `scripts/type-corrections-test.ts` ; mis à jour `meterage-test.ts` et `creusements-divers-test.ts`. `package.json` → `npm run lint` lance maintenant aussi ces tests (l'action GitHub de déploiement lance `npm run lint`).

### Ce que Claude a vérifié
- `npm run lint` : types stricts sans erreur, gardien du métrage (282 fichiers, 0 contournement), tests verts.
- Les 19 scripts de test passent, et `npm run build` réussit.
- La page affichée avec une copie de la base (novembre) : les 3 onglets s'affichent sans erreur.
- Simulation sur la copie de la base :
  - corrections faites : 5 lignes (Niche 570 le 14/09, le 30/10 et le 17/11 ; 1143 Recoupe Niche 1 et 2 le 21/11) et 3 chantiers ;
  - 1,4 m reportés (Niche 570, 14/09, Imiter Est, septembre) ;
  - **0 écart** de total par mois et par secteur ; un 2e passage ne trouve plus rien à corriger.
- Novembre après correction et nouvelle règle : 48 postes, 42 volées tirées, 5 volées ratées, 1 112,5 kg d'ANFO, 893,6 kg théoriques (+24,5 %). 1163 DF : 744,0 kg théoriques (+12,6 %).

### Points ouverts, connus de Yahya (ne pas les compter comme fautes)
- Les 2 lignes « 1143 Recoupe Niche » du 21/11 deviennent de l'Avancement avec **0 m réalisé** pour 1 volée : elles peuvent apparaître comme « non réalisé ». Yahya doit dire combien de mètres elles avaient.
- Les 1,4 m reportés sont étalés par 1 à 3 cm sur environ 95 lignes de septembre, ce qui suit la règle n°7.
- Janvier (import de décembre) : le fichier Excel peut contenir les mêmes fautes de type.

---

## 3. PROMPT À COPIER POUR GEMINI

> Tu es auditeur de code **en lecture seule**. Tu ne modifies rien, tu ne proposes pas de « feu vert », tu ne demandes pas l'autorisation d'appliquer quoi que ce soit : tu **constates** et tu **expliques**.
>
> Projet : plateforme Production HydroMines (React 19, TypeScript, Vite, Firebase en offre Spark). Je te joins le code complet et le rapport ci-dessus (sections 1 et 2). Tu as déjà validé l'étape 1 (commit `956cb7d`). Audite **seulement les nouveautés** des commits `57ec8a5`, `9b78e37` et `24724a4`.
>
> **La référence, ce sont les règles métier de la section 1** (décisions du responsable). Ne les remets pas en cause. Vérifie que le code les respecte **exactement**.
>
> Vérifie en particulier :
> 1. **Une volée par poste** : peut-on encore enregistrer ou sceller une ligne avec 2 volées ou plus par un autre chemin (saisie libre, génération depuis le plan, import, copie, collage) ?
> 2. **Page Creusements divers** (`src/lib/creusementsDivers.ts`, `src/pages/CreusementsDivers.tsx`) :
>    - les chiffres sont-ils justes (postes, volées, volées ratées, ANFO, Tovex, amorces, écart) ?
>    - l'écart est-il calculé **comme l'Espace DT** (seulement sur les lignes qui ont un théorique) ?
>    - la page lit-elle des mètres quelque part ? Écrit-elle dans la base ?
>    - l'onglet Rentabilité est-il bien caché aux rôles autres que `admin` et `direction` ?
>    - le choix du mois suit-il bien le mois de clôture ?
>    - y a-t-il un cas qui casse l'affichage : mois vide, chantier sans secteur, ligne sans matricule, registre non scellé ?
> 3. **Nouvelle règle ANFO** (`src/lib/theoreticalAnfo.ts`) : une volée ratée à 0 kg vaut-elle bien 0 kg théorique **partout** (Espace DT : onglet Explosifs, PDF mensuel, santé des secteurs ; Dossier RH ; Analytique ; page Creusements divers), sans être comptée dans les volées « sans théorique » ? Une volée ratée **avec** de l'ANFO garde-t-elle 1 volée ?
> 4. **Correction des types** (`src/lib/typeCorrections.ts`, `src/lib/typeCorrectionMigration.ts`, `Layout.tsx`) :
>    - peut-elle s'exécuter deux fois ?
>    - peut-elle écrire si un total change, ou si un registre a changé entre la lecture et l'écriture ?
>    - attend-elle bien le premier report ?
>    - respecte-t-elle les règles de sécurité Firestore (`lastAuditId` exigé sur un registre scellé, droits d'écriture sur `chantiers`, `settings` et `audit_logs` pour le Superadmin) ?
>    - corrige-t-elle le plan **et** le réel de chaque ligne ?
>    - un chantier de la vraie base pourrait-il être manqué (identifiant différent, nom avec espaces) ?
> 5. **Régressions** : quelque chose de nouveau casse-t-il une page existante (Registre, Planification, Espace DT, Dossier RH, Volées ratées, Import SMI) ?
> 6. **Performance (offre Spark)** : la nouvelle page ajoute-t-elle des lectures Firestore inutiles ? Elle réutilise les abonnements partagés `subscribeShared`.
>
> **Format de ta réponse** :
> - un tableau : n° · fichier:ligne · gravité (**Bloquant** / **Important** / **Remarque**) · ce que tu as constaté · **pourquoi c'est une faute par rapport à quelle règle** · un exemple concret qui la déclenche ;
> - puis la liste de ce que tu as vérifié et trouvé **conforme** ;
> - puis ton verdict final : **Conforme**, **Conforme avec remarques** ou **Non conforme**.
>
> Si tu n'es pas sûr qu'une chose soit une faute, écris-le comme une **question**, sans affirmer. N'invente aucune règle métier.
