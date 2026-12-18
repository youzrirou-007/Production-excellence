# Étape 1 : la porte du métrage (creusements divers)

**Livraison** : `MAJ_porte_metrage_creusements_divers.zip` (60 fichiers)
**Base** : ta version actuelle (commit `3748887`) → nouveau commit `b18ad29`
**Contrôles** : types stricts 0 remarque, garde-fou vert, 15 tests sur 15, construction du site OK, 4 pages rendues sans erreur, ZIP vérifié sur une copie propre de ta version.

---

## 1. En simple : ce qui a changé

1. **Une seule règle, dans un seul fichier** (`src/lib/meterageGate.ts`) : un creusement divers (DF, niches…) n'a **jamais de mètres**, ni réalisés, ni prévus, ni « perdus » sur une volée ratée. Tous les calculs de la plateforme passent par cette règle.
2. **Ses volées et ses explosifs restent comptés** (c'est du vrai travail), mais **jamais dans un ratio « par mètre »** : m/volée, ANFO/m, Tovex/m, amorces/m.
3. **La saisie** : en Planification et au Registre, une ligne DF affiche **« Au devis »**, et la plateforme n'y écrit plus jamais de mètres.
4. **Le passé** : un outil, dans la page Import SMI, replace les 14 m d'août et septembre sur des lignes d'avancement. **Les totaux de chaque mois et de chaque secteur restent ceux du fichier SMI.**
5. **Le garde-fou** : un test lit tout le code et refuse qu'un calcul contourne la règle. Il tourne avec `npm run lint` et, désormais, **avant chaque déploiement automatique**.

## 2. Où placer les fichiers

**Décompresse le ZIP à la racine du projet**, là où se trouve `package.json`. Les chemins sont déjà complets.

**5 fichiers nouveaux**
- `src/lib/meterageGate.ts` : la porte
- `src/lib/smiImport/dfMeterTransfer.ts` : le calcul du report des 14 m
- `src/components/admin/DfMeterTransferCard.tsx` : la carte de l'outil (page Import SMI)
- `scripts/meterage-gate-test.ts` : le garde-fou
- `scripts/df-meter-transfer-test.ts` : le test du report

**55 fichiers remplacés**
- **Projet** : `package.json` (le lint lance le garde-fou) ; `.github/workflows/deploy.yml` (contrôles avant de construire)
- **Calculs** (`src/lib/`) : `plannedMeterage`, `chantierProgress`, `chantierActivity`, `chantierInsights`, `daySummaries`, `sectorAggregates`, `blastReview`, `certification`, `consolidatedReport`, `consolidatedReportPdf`, `failedBlasts`, `nonRealisation`, `operationalAlerts`, `planningPrint`, `rhCalculations`, `rhDossier`, `rhExcelData`, `typeBreakdown`, `smiImport/buildDocs`, `smiImport/platformCheck`
- **Pages** (`src/pages/`) : `Chantiers`, `EspaceDT`, `Planning`, `DailyReport`, `Analytics`, `AnalyseDashboard`, `ImportSMI`
- **Composants** (`src/components/`) : `BureImiterEstPremium`, `ExcelExportButton`, `HistoryTrends`, `PlanningCahiersCalendar`, `RHDossiersPremium`, `useLeaderboards`, `dt/ExplosifsParPersonne`, `dt/ExplosifsView`, `dt/SectorDials`
- **Planification** (`src/features/planification/`) : `actions/history`, `components/Modals`, `editing/cells`, `hooks/derived`, `lib/print`, `lib/validationReport`, `sheets/MinageSheet`
- **Registre** (`src/features/registre/`) : `actions/seal`, `components/RegistreHeader`, `editing/cells`, `lib/fromPlan`, `sheets/MinageTab`, `sheets/minage`
- **Tests mis à jour** : `scripts/aggregates-test.ts`, `scripts/chantier-activity-test.ts`, `scripts/smi-import-test.ts`, `scripts/fixtures/decoupage-etape4.golden.json`

## 3. Ce que tu fais après avoir déployé (une seule fois)

1. Ouvre **Import SMI**, tout en bas : la carte **« Report des anciens mètres des creusements divers »**. Les 4 étapes d'import au-dessus ne sont pas concernées : ne les touche pas.
2. Clique **1. Analyser**. C'est en lecture seule, rien n'est écrit. Tu dois voir **14 m à reporter**, 2 groupes (août · Imiter Est : 2 m ; septembre · Imiter 2 : 12 m) et la ligne verte « chaque total par mois et par secteur reste identique ».
3. Clique **2. Télécharger la sauvegarde**. Garde ce fichier : c'est la copie des registres avant le report.
4. Clique **3. Reporter les mètres**. L'outil écrit tout en une seule fois, avec une trace d'audit, puis relit la base et confirme « plus rien à reporter ».

Tant que tu n'as pas fait ce report, août affiche 2 m de moins et septembre 12 m de moins. Après le report, tout revient aux chiffres du fichier.

Pour décembre : après l'import de janvier, relance **1. Analyser**. S'il trouve des mètres de DF, refais les étapes 2 et 3.

## 4. Les chiffres, avant et après (copie de ta base, après le report)

| Mois | Réalisé | Prévu avant → après | Taux avant → après |
|---|---|---|---|
| Juillet | 284,5 m (inchangé) | 525,4 → 436,9 m | 54,1 % → **65,1 %** |
| Août | 330,2 m (inchangé) | 466,7 → 463,3 m | 70,8 % → **71,3 %** |
| Septembre | 296,4 m (inchangé) | 545,7 → 478,0 m | 54,3 % → **62,0 %** |
| Octobre | 299,02 m (inchangé) | 553,5 → 529,1 m | 54,0 % → **56,5 %** |
| Novembre | 240,6 m (inchangé) | 504,6 → 398,1 m | 47,7 % → **60,4 %** |

(Mètres de minage du tableau de bord ; le Sondage T28 s'ajoute comme avant.)

**Ce qui change à l'écran** (comparé page par page, ancien code contre nouveau, au 12/11) :
- **Espace DT** : « novembre à 60 % du plan » au lieu de 48 %. Disparaissent les fausses alertes « 1163 DF : 0,0 m forés sur 84,4 m planifiés » et « Niche 570 : 0,0 m sur 11,9 m ». Dans la Santé des secteurs, la ligne Creusement divers affiche « Au devis ».
- **Chantiers** : le bouton « Creusement divers » de la courbe a disparu. La moyenne du mois passe de 1,02 à **1,25 m/volée**, et il y a 2 fausses alertes « sans volée récente » de moins (une volée de DF compte comme du travail).
- **Registre et Planification** : les lignes DF affichent « Au devis » ; l'objectif d'avancement du jour baisse d'autant.

## 5. Les décisions que j'ai prises (à toi de les valider)

1. **Le report des 14 m se fait sur le même secteur et le même mois, pas le même jour.** Le 16/09, il aurait fallu poser 4 m sur 3 lignes : elles seraient passées à 2,7 m par volée avec une barre de 1,8 m, ce qui est impossible et que la plateforme considère comme une faute. J'ai donc réparti les mètres sur toutes les lignes d'avancement du même secteur et du même mois. Chacune reçoit quelques centimètres (au maximum 0,43 m) et **aucune ne dépasse l'avancée de sa barre**. Les totaux par mois (calendaire et de clôture) et par secteur ne bougent pas. Le total d'un jour peut bouger de quelques centimètres. En tout : 53 registres, 189 lignes.
2. **Aucun repli sur le chantier pour une ligne sans type.** Toutes les lignes de ta base ont un type, et la plateforme refuse déjà d'enregistrer ou de sceller une ligne sans type. La règle lit donc le type de la ligne, rien d'autre.
3. **Page Chantiers** : les lignes DF ne sont plus lues du tout par le métrage (ni leurs volées ni leurs ratées). Elles auront leur page « Creusements divers ». La page « Volées ratées » garde toutes les V.R, DF comprises, avec 0 m perdu pour un DF.
4. **Une volée de DF compte comme du travail** pour les alertes « chantier à l'arrêt ».
5. **Import SMI** : les contrôles appliquent la même règle. Les 2 explications « rendement faible » du fichier sur le 1123 DF ne sont plus importées (un DF n'est jamais « rendement faible »). L'import de décembre passera donc ses contrôles.
6. **Scellement** : un DF dont la volée est saisie sans aucun explosif est maintenant signalé, comme une volée d'avancement.

## 6. À savoir

- Les explications « rendement faible » déjà écrites sur des lignes de DF restent dans la base, mais elles ne sont plus demandées ni affichées comme manquantes.
- Si un attachement d'août ou de septembre est déjà signé, l'outil te le dira : le métrage déclaré de quelques chantiers changera de quelques centimètres.
- **Pas encore fait**, et prévu avec la page « Creusements divers » (maquette d'abord) : le compteur RH « Postes en creusements divers » et « Postes mixtes ».
- Ta réponse 1 est notée : dans « Nos coûts », **un seul champ « Coût personnel »** saisi à la main ; le partage chef et boutefeu se fera plus tard. L'engin coûte **600 DH/h** par défaut, modifiable.

## 7. Vérification sur le vrai site (après déploiement et report)

1. **Import SMI** → Analyser : « Aucun mètre de creusement divers à reporter ».
2. **Espace DT**, novembre : 60 % du plan ; aucune alerte « 1163 DF … 0,0 m forés ».
3. **Chantiers**, septembre : total du mois 344,4 m (minage + T28), comme le fichier SMI ; pas de bouton « Creusement divers ».
4. **Registre**, un jour avec un DF (ex. 12/11) : la ligne DF affiche « Au devis ».
5. **Planification** : choisis un chantier DF sur une ligne → la case mètres affiche « Au devis ».
