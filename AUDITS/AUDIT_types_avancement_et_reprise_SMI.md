# Audit d'architecture — Alignement sur le fichier officiel SMI (« ACTIVITÉ HYDROMINES SMI »), nouveaux types d'avancement, Sondage T28 et plan de reprise juillet → novembre 2026

> **Statut du document** : Audit en **lecture seule** sur le code source existant (`src/`, `firestore.rules`, `firebase-blueprint.json`, `firebase.json`, `server.ts`). Aucun fichier source, de configuration ou document Firestore n'a été modifié lors de cette analyse.
>
> **Convention de lecture** :
> - **[Constaté dans le code]** : fait directement vérifié dans les fichiers cités (chemin + lignes exactes).
> - **[Hypothèse à confirmer par Yahya]** : point métier ou structure Excel non présent dans le dépôt, nécessitant arbitrage avant implémentation.
> - **Sévérité** : `bloquant` (casse fonctionnelle, corruption ou blocage de reprise) · `important` (faux calcul, perte de granularité ou dette d'architecture) · `mineur` (libellé, ergonomie ou nettoyage).

---

## Synthèse exécutive

L'architecture actuelle repose sur deux hypothèses implicites profondément ancrées dans plus de 25 fichiers :
1. **Tout creusement de chantier est binaire en barres** (`'1.8m'` vs `'2.4m'`) et **binaire en section** (`'9m2'` vs `'12m2'`). Les fonctions de normalisation (`normalizeBarType`, `rowReal`, `plannedMeterageOf`, `computeVoleeData`, `calculateMinerStats`, `YieldByBar`) rabattent silencieusement toute autre valeur sur `'1.8m'`. Ajouter les barres cheminées (`0.8m`, `1.2m`, `1.6m`) sans refactorisation préalable fausserait immédiatement le métrage prévu, le rendement m/volée, les seuils de couleur, l'ANFO théorique, les dossiers RH et les exports PDF/Excel.
2. **Toute ligne de `postes[pk].minage` est un tir à l'explosif**, et le métrage n'existe que dans `minage`. Le `Sondage T28` (forage sans explosif compté en mètres, jamais compté en volées ni mélangé au métrage minage) doit donc être **complètement isolé** de `minage` (recommandation : stockage dédié dans `boulonnage` renommé `Travaux annexes` ou sous-tableau dédié `sondages`), avec suivi par sondage nommé, objectif en mètres, cumul et statut `TERMINÉ` (« Percé / Fini »).
3. **La remise à zéro juillet → novembre 2026 ne peut pas être exécutée depuis le navigateur** : `firestore.rules` interdit explicitement toute suppression (`allow update, delete: if false;` ou `allow delete: if false;`) sur au moins 7 collections (`deleted_plannings_log`, `production_seals`, `security_incidents`, `audit_logs`, `counters`, `logs`, `approval_requests`) ainsi que sur `attachements` validés et `system_messages/*/thread`. Le plan de sauvegarde, de purge et de réimportation Excel SMI doit obligatoirement passer par un **script Node.js outillé avec le SDK Firebase Admin**.

---

## A. Inventaire exhaustif des structures et champs existants

### A.1 Interfaces `Chantier` dupliquées (dette structurelle)

**[Constaté dans le code]** — Il n'existe aucune définition unique partagée de `Chantier` : l'interface est redéclarée localement dans au moins **8 emplacements** avec des types divergents sur `galleryType` et des champs optionnels incohérents (`bloquant` pour l'ajout des types d'opérations).

| Fichier | Lignes | Symbole | Définition / divergence constatée | Impact |
| :--- | :--- | :--- | :--- | :--- |
| `src/pages/Chantiers.tsx` | 35–49 | `interface Chantier` | `galleryType: '9m2' \| '12m2'`, `plannedTotalMeterage: number`, `currentMeterage: number`, `durationMonths?`, `startDate?`, `status: 'ouvert' \| 'fermé'` | Modèle de référence UI, ne porte aucun `operationTypes` ni `sondages` |
| `src/pages/EspaceDT.tsx` | 69–82 | `interface AttachementChantier` | `galleryType: '9' \| '12'` (chaîne sans `m2`), `secteur: string`, `metrageGeometre: number \| null` | Divergence de format (`'9'` vs `'9m2'`), perdrait `Avancement Cheminée` ou d'autres gabarits (`bloquant`) |
| `src/components/ChantierAnalysisPremium.tsx` | 29–39 | `interface Chantier` | `galleryType: '9m2' \| '12m2'`, `plannedTotalMeterage: number` | Copie locale à synchroniser |
| `src/components/PredictiveIntelligencePremium.tsx` | 10–20 | `interface Chantier` | `galleryType?: '9m2' \| '12m2'` (optionnel) | Copie locale à synchroniser |
| `src/pages/TechniqueMiniere/ChantierVoleeModal.tsx` | 48–55 | `interface Chantier` (prop) | `galleryType: '9m2' \| '12m2'`, `plannedTotalMeterage` | Copie locale à synchroniser |
| `src/lib/chantierProgress.ts` | 22–28 | `interface ChantierPeriodLike` | `{ id, name?, sector?, startDate?, closedAt?, createdAt?, status? }` | Sous-ensemble minimal sans `galleryType` ni `operationTypes` |
| `src/lib/certification.ts` | 46 | `interface CertChantierRef` | `{ id, name?, sector?, galleryType? }` | Utilisé pour la certification géomètre & ANFO théorique |
| `src/lib/rhDossier.ts` | 40 | `interface RhChantierRef` | `{ id, name?, sector? }` | Utilisé pour le rattachement secteur |
| `src/lib/boulonnageReport.ts` | 29 | `interface ChantierInfo` | `{ id, name?, sector? }` | Utilisé pour les rapports boulonnage |
| `firebase-blueprint.json` | 40–55 | Schéma `Chantier` | `galleryType` contraint par `enum: ["9m2", "12m2"]` | À mettre à jour pour refléter le schéma réel |

### A.2 Inventaire des occurrences critiques (`barType`, `galleryType`, `gallerySize`, `meterage`, `realMeterage`, `realRounds`, `plannedTotalMeterage`, `type: 'Boulonnage' | 'Soutenement'`)

**[Constaté dans le code]**

| Domaine | Fichier | Lignes | Symbole / code exact | Comportement actuel | Sévérité |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`barType`** | `src/lib/yieldClassification.ts` | 16–23, 60–66, 87–117 | `YieldBarType = '1.8m' \| '2.4m'`, `normalizeBarType`, `YIELD_THRESHOLDS`, `barLabel`, `BarTotals` | Tout ce qui n'est pas `'2.4m'` est converti en `'1.8m'` | `bloquant` |
| **`barType`** | `src/lib/plannedMeterage.ts` | 11–33 | `AdvanceSettings` (`advance_18m`, `advance_24m`), `plannedMeterageOf` | `normalizeBarType(...) === '2.4m' ? a24 : a18` | `bloquant` |
| **`barType`** | `src/lib/theoreticalAnfo.ts` | 19 | `const barType = normalizeBarType(...) === '2.4m' ? '2.4' : '1.8'` | Force `'2.4'` ou `'1.8'` pour calcul ANFO théorique | `bloquant` |
| **`barType`** | `src/lib/chantierProgress.ts` | 126, 137 | `rowReal` | Si `barType` absent, déduit `(meters >= 2.0 ? '2.4m' : '1.8m')`, puis passe dans `normalizeBarType` | `bloquant` |
| **`barType`** | `src/pages/TechniqueMiniere/explosifsCalc.ts` | 27, 42 | `barreType: '1.8' \| '2.4'`, `drilledDepthM = barreType === '1.8' ? 1.7 : 2.3` | Aucune prise en charge de `0.8`, `1.2`, `1.6` ni des cheminées | `bloquant` |
| **`barType`** | `src/pages/Planning.tsx` | 155, 225–229, 1421, 4177–4191 | `ExcelMinage.barType`, `computeExplosives`, PDF (`r.barType === '2.4m' ? '2,4 m' : '1,8 m'`) | Saisie UI et PDF strictement binaires | `bloquant` |
| **`barType`** | `src/pages/Production.tsx` | 105, 5234–5247 | `ExcelMinage.barType`, récapitulatif journalier (`is24m`, `advance_24m ?? 2.3 : advance_18m ?? 1.7`) | Regroupe toute barre ≠ `2.4m` dans `1.8m` et applique `1.7 m/volée` | `bloquant` |
| **`barType`** | `src/pages/Chantiers.tsx` | 222, 853–870, 913–920, 1038–1064, 1154–1158 | `cadence18`/`cadence24`, `computeVoleeData`, `computeMonthBreakdown`, `classifyVolee` | Classement, moyenne dominante et tri limités à 1.8 / 2.4 | `bloquant` |
| **`barType`** | `src/pages/TechniqueMiniere/ChantierVoleeModal.tsx` | 11, 32–35, 103, 132–133 | `VoleeRecord.barType`, `rounds18m`, `rounds24m` | Fiche volée limitée à 2 barres | `important` |
| **`barType`** | `src/lib/chantierInsights.ts` | 45–48, 75–76, 179, 213–217, 258, 268–269 | `buildRibbon`, `chantierAlerts`, `monthlySeries` | Courbes, ruban et alertes de baisse ne séparent que `18m` et `24m` | `important` |
| **`barType`** | `src/lib/rhCalculations.ts` | 14–17, 78–86 | `meters18`, `rounds18`, `meters24`, `rounds24` | Agrégation binaire des stats mineur | `important` |
| **`barType`** | `src/lib/rhDossier.ts` | 58, 74–75, 261, 274–275, 503, 507 | `meters18/24`, `rounds18/24` | Idem dossier RH complet | `important` |
| **`barType`** | `src/lib/sectorAggregates.ts` | 25, 99–100 | `meterage18`, `meterage24`, `rounds18`, `rounds24` | Agrégats secteurs limités à 2 barres | `important` |
| **`barType`** | `src/lib/consolidatedReport.ts` | 140, 164–165 | Totaux `18` et `24` | Rapport consolidé DT limité à 2 barres | `important` |
| **`barType`** | `src/lib/operationalAlerts.ts` | 55–58, 82, 100–104, 168–171 | Alertes rendement / écart par barre | N'évalue que 1.8 / 2.4 | `important` |
| **`barType`** | `src/pages/AnalyseDashboard.tsx` | 371–374, 428–436 | `realMeterage18/24`, `realRounds18/24` | Dashboard limité à 2 barres | `important` |
| **`barType`** | `src/components/YieldByBar.tsx` | 6–9, 48–52 | `YieldByBarProps` (`meterage18/24`, `rounds18/24`) | Composant visuel incapable d'afficher `0.8`, `1.2`, `1.6` | `important` |
| **`barType`** | `src/components/BureImiterEstPremium.tsx` | 46, 109–110 | Compteurs `18`/`24` | Idem | `important` |
| **`barType`** | `src/components/ChantierAnalysisPremium.tsx` | 75–78, 132–138 | Compteurs `18`/`24` | Idem | `important` |
| **`barType`** | `src/components/dt/MonthlyCompare.tsx` | 23, 35–36, 60–61, 123–124, 145–146 | Comparatif mensuel `18`/`24` | Idem | `important` |
| **`barType`** | `src/pages/Admin.tsx` | 322–323, 341–347, 397–400, 425–426, 1725–1743 | `advance_18m`, `advance_24m`, `yieldThresholds['1.8m' \| '2.4m']` | Pas de champs Admin pour les avances de cheminée (`0.8`/`1.2`/`1.6`) | `bloquant` |
| **`galleryType` / `gallerySize`** | `src/pages/Chantiers.tsx` | 39, 208, 229, 245, 317, 348 | `galleryType: '9m2' \| '12m2'` | Seuls 2 gabarits autorisés | `important` |
| **`galleryType` / `gallerySize`** | `src/pages/Planning.tsx` | 150, 222–228, 1420 | `gallerySize: 9 \| 12` | Seuls 9 et 12 m² gérés dans `computeExplosives` | `important` |
| **`galleryType` / `gallerySize`** | `src/pages/Production.tsx` | 98, 3966–3968 | `gallerySize: number`, affichage `galleryType === '9m2' ? '9m²' : '12m²'` | Affichage binaire dans Déblayage / Minage | `mineur` |
| **`galleryType` / `gallerySize`** | `src/pages/EspaceDT.tsx` & `src/components/dt/AttachementsView.tsx` | `EspaceDT`: 73, 1167, 1178, 1194–1199 ; `AttachementsView`: 468 | `galleryType: '9' \| '12'`, libellés « Traçage 9 m² / Galerie 12 m² » | Regroupe de force toute galerie ou cheminée en `'9'` ou `'12'` | `important` |
| **`galleryType` / `gallerySize`** | `src/lib/explosifsDeviation.ts` | 43–51 | `gabaritOfMinageRow` | Retourne `9m2`, `12m2`, `9m2_intl`, `12m2_intl` ou `null` | `important` |
| **`galleryType` / `gallerySize`** | `src/components/dt/ExplosifsView.tsx` | 116 | Texte explicatif UI | Mentionne en dur `(9 m² / 12 m²) et de sa barre (1,8 m / 2,4 m)` | `mineur` |
| **`meterage` / `realMeterage` / `realRounds`** | `src/lib/daySummaries.ts` | 70–77 | Boucle `postes[pk].minage` | Additionne `realMeterage`, `realRounds`, `anfo`, `tovex`, `amorces` sans contrôle d'explosifs ni d'opération | `bloquant` |
| **`meterage` / `realMeterage` / `realRounds`** | `src/lib/nonRealisation.ts` | 109–119 | `realMeters > 0` avec `Math.max(1, Number(r.realRounds) || 1)` (l. 114) | Toute ligne dans `minage` avec `realMeterage > 0` et `realRounds = 0` se voit attribuer `1` volée fictive → risque d'alerte `rendement_faible` | `bloquant` |
| **`meterage` / `realMeterage` / `realRounds`** | `src/lib/blastReview.ts` | 52–57 | `if (!ratee && !(rounds > 0)) return;` | Exclut les lignes sans volée, mais suppose que toute ligne `minage` réalisée est un tir | `important` |
| **`meterage` / `realMeterage` / `realRounds`** | `src/pages/Analytics.tsx` | 237–243, 287–309 | Somme `realMeterage`, `realRounds` depuis `postes[pk].minage` | Additionne aveuglément tout ce qui est dans `minage` | `important` |
| **`plannedTotalMeterage`** | `src/pages/Chantiers.tsx` | 40, 279, 870, 927, 987 | `plannedTotalMeterage: number` (requis > 0 à l'édition l. 279) | Objectif unique en mètres : inadapté si un chantier n'a que du boulonnage, ou s'il combine minage + sondages T28 distincts | `bloquant` |
| **`plannedTotalMeterage`** | `src/pages/Production.tsx` | 3881–3883, 3998 | Jauge de progression sur cartes Déblayage | Compare `chantierRealMeterageMap[id]` à `plannedTotalMeterage` | `important` |
| **`type: 'Boulonnage' \| 'Soutenement'`** | `src/pages/Planning.tsx` | 164–166, 189, 246–255, 1442 | `ExcelBoulonnage.type` + champs hérités `isBoulonnage` sur `ExcelMinage` | Seules 2 valeurs ; `Planning.tsx:1442` fait `r.type === 'Soutenement' ? 'Soutènement' : 'Boulonnage'` (tout nouveau type serait labellisé `Boulonnage` !) | `bloquant` |
| **`type: 'Boulonnage' \| 'Soutenement'`** | `src/lib/boulonnageReport.ts` | Ensemble (1–546) | Agrégats boulons / grillage | Supposent uniquement boulons (u) et grillage (m²) ; ignorerait les mètres de `Sondage T28` | `important` |
| **`type: 'Boulonnage' \| 'Soutenement'`** | `src/pages/Boulonnage.tsx` | 1–200, 885–1080 | Page dédiée boulonnage | Titres et colonnes figés sur boulons + grillage (à renommer en « Travaux annexes » incluant Sondage T28) | `important` |

---

## B. Risques de casse avec l'hypothèse à 2 barres (`1.8m` / `2.4m`) et les 5 types d'opérations

**[Constaté dans le code]**

1. **Écrasement silencieux des barres cheminées (`0.8m`, `1.2m`, `1.6m`) en `'1.8m'`** (`bloquant`) :
   - `normalizeBarType` (`src/lib/yieldClassification.ts:20-23`) retourne `'1.8m'` pour toute chaîne différente de `'2.4m'`.
   - `rowReal` (`src/lib/chantierProgress.ts:126,137`) déduit la barre depuis le métrage quand elle manque : `meters >= 2.0 ? '2.4m' : '1.8m'`, puis appelle `normalizeBarType`. Une volée cheminée à `1.1 m` devient donc `'1.8m'`.
   - Conséquence en cascade : `plannedMeterageOf` (`src/lib/plannedMeterage.ts:29`) calcule `1.7 m` au lieu de `1.1 m` (pour une barre `1.2m`) ; `computeExplosives` (`src/pages/Planning.tsx:229`) et `theoreticalAnfo` (`src/lib/theoreticalAnfo.ts:19`) calculent les explosifs avec une profondeur de `1.7 m` (`explosifsCalc.ts:42`) ; `Production.tsx:5246` calcule un taux d'arrachement faux sur `1.7 m`.
2. **Fausses alertes de rendement faible (`faible`) sur les cheminées** (`bloquant`) :
   - `YIELD_THRESHOLDS` (`src/lib/yieldClassification.ts`) juge `'1.8m'` performant si `>= 1.5 m/volée` et faible sous un seuil proche de `1.3 m`. Une cheminée forée en barre `1.2m` (avance théorique `1.1 m`, réel ~`1.0–1.1 m`) sera **systématiquement classée en rouge (`faible`)** dans `Chantiers.tsx`, `YieldByBar.tsx`, `operationalAlerts.ts` et `rhDossier.ts` !
3. **Impossibilité d'afficher les statistiques par barre** (`important`) :
   - `YieldByBar.tsx:6-9,48-52`, `Chantiers.tsx:853-885`, `rhCalculations.ts:14-17`, `rhDossier.ts:74-75`, `sectorAggregates.ts:99-100`, `consolidatedReport.ts:140`, `AnalyseDashboard.tsx:371-374`, `MonthlyCompare.tsx:23` ont tous des propriétés codées en dur `*18` et `*24`. Toute somme dynamique (`Record<BarType, { meters, rounds }>`) requiert leur réécriture.
4. **Absence des paramètres d'avance cheminée en Administration** (`bloquant`) :
   - `Admin.tsx:322-426` et `PlatformSettingsContext.tsx` ne gèrent que `advance_18m` et `advance_24m` dans `platform_settings/config`, et `yieldThresholds['1.8m' | '2.4m']` dans `settings/platform`. Les cheminées (`0.8m`, `1.2m`, `1.6m`) doivent disposer d'avances configurables en Admin (valeurs par défaut `barre - 0.1 m` → `0.7`, `1.1`, `1.5`), ainsi que de seuils de rendement adaptés par barre.
5. **Pollution du métrage et des volées si `Sondage T28` ou `Boulonnage` touche `minage`** (`bloquant`) :
   - `daySummaries.ts:70-77` et `Analytics.tsx:237-243` somment toutes les lignes de `minage` sans vérifier la présence d'explosifs ni le type d'opération.
   - `Production.tsx:1216-1233` possède encore une logique de migration de lignes `isBoulonnage` héritées dans `minage`.
   - `nonRealisation.ts:114` force `realRounds >= 1` dès que `realMeters > 0` dans `minage`.
   - Si une ligne `Sondage T28` est stockée dans `minage`, elle créera de fausses volées, faussera l'ANFO/m, déclenchera de fausses alertes dans `nonRealisation.ts`, `failedBlasts.ts` et `Production.tsx` (`anyBlastWithoutExplosives`), et comptera dans les primes de forage explosif de `rhDossier.ts`.
6. **Règle d'impression et d'attachements Espace DT** (`important`) :
   - `Planning.tsx:1421` imprime `'1,8 m'` pour toute barre autre que `'2.4m'`.
   - `Planning.tsx:1442` imprime `'Boulonnage'` pour tout type autre que `'Soutenement'`.
   - `EspaceDT.tsx:1167,1178,1194-1199` et `AttachementsView.tsx:468` forcent tout chantier en `'9'` ou `'12'`. Or les cheminées (`Avancement Cheminée`) et les `Creusement divers` peuvent ne pas relever d'une distinction 9 m² / 12 m² dans l'attachement ou nécessiter un libellé explicite dans l'Excel SMI.

---

## C. Logique métier dupliquée et conception de `src/lib/operationTypes.ts`

### C.1 Logiques actuellement dupliquées à centraliser

**[Constaté dans le code]**
- Normalisation des barres : `normalizeBarType` (`yieldClassification.ts`), fallback `meters >= 2.0 ? '2.4m' : '1.8m'` (`chantierProgress.ts`), ternaires locaux `=== '2.4m'` dans `Chantiers.tsx`, `Production.tsx`, `Planning.tsx`, `chantierInsights.ts`, `rhCalculations.ts`, `AnalyseDashboard.tsx`.
- Calcul de l'avance prévue par volée : `plannedMeterage.ts:29` vs `Production.tsx:5246` vs `explosifsCalc.ts:42` vs `Planning.tsx:4177-4191`.
- Classification du statut « volée » : `blastReview.ts:52-57`, `countsInYieldAverage` (`yieldClassification.ts`), `nonRealisation.ts:109-119`, `daySummaries.ts:70-77`.
- Définition des sections/gabarits et secteurs : `SECTOR_CONFIG` répété dans `Chantiers.tsx:71-75`, `sectorAggregates.ts`, `Production.tsx:3787`, `planPresence.ts:142`, `explosifsDeviation.ts:43-51`.

### C.2 Architecture cible proposée pour `src/lib/operationTypes.ts`

Ce module devient l'**unique source de vérité structurelle** (les éléments structurels y sont codés en dur ; seuls les seuils et avances cheminée sont lus depuis `PlatformSettings`).

```ts
// Proposition d'architecture pour src/lib/operationTypes.ts (NON CRÉÉ durant l'audit)

export type MinageOperationType =
  | 'Avancement'
  | 'Avancement Cheminée'
  | 'Creusement divers';

export type AnnexeOperationType =
  | 'Boulonnage'
  | 'Sondage T28';

export type OfficialOperationType = MinageOperationType | AnnexeOperationType;

export const MINAGE_OPERATIONS: readonly MinageOperationType[] = [
  'Avancement',
  'Avancement Cheminée',
  'Creusement divers',
] as const;

export const ANNEXE_OPERATIONS: readonly AnnexeOperationType[] = [
  'Boulonnage',
  'Sondage T28',
] as const;

export const ALL_OFFICIAL_OPERATIONS: readonly OfficialOperationType[] = [
  ...MINAGE_OPERATIONS,
  ...ANNEXE_OPERATIONS,
] as const;

// Types de barres structurels autorisés par opération de minage
export type HorizontalBarType = '1.8m' | '2.4m';
export type ChemineeBarType = '0.8m' | '1.2m' | '1.6m';
export type BarType = HorizontalBarType | ChemineeBarType;

export const HORIZONTAL_BARS: readonly HorizontalBarType[] = ['1.8m', '2.4m'] as const;
export const CHEMINEE_BARS: readonly ChemineeBarType[] = ['0.8m', '1.2m', '1.6m'] as const;
export const ALL_BARS: readonly BarType[] = [...HORIZONTAL_BARS, ...CHEMINEE_BARS] as const;

export const DEFAULT_BAR_ADVANCES: Record<BarType, number> = {
  '0.8m': 0.7,
  '1.2m': 1.1,
  '1.6m': 1.5,
  '1.8m': 1.7,
  '2.4m': 2.3,
};

export function allowedBarsForOperation(op?: string | null): readonly BarType[] {
  return op === 'Avancement Cheminée' ? CHEMINEE_BARS : HORIZONTAL_BARS;
}

export function defaultBarForOperation(op?: string | null): BarType {
  return op === 'Avancement Cheminée' ? '1.2m' : '1.8m';
}

export function normalizeOfficialBarType(
  raw: unknown,
  op?: string | null
): BarType {
  const s = String(raw ?? '').trim().replace(',', '.').toLowerCase();
  if (s === '0.8' || s === '0.8m') return '0.8m';
  if (s === '1.2' || s === '1.2m') return '1.2m';
  if (s === '1.6' || s === '1.6m') return '1.6m';
  if (s === '2.4' || s === '2.4m') return '2.4m';
  if (s === '1.8' || s === '1.8m') return '1.8m';
  return defaultBarForOperation(op);
}

export function barAdvanceOf(
  bar: BarType,
  settings?: {
    advance_08m?: number;
    advance_12m?: number;
    advance_16m?: number;
    advance_18m?: number;
    advance_24m?: number;
  } | null
): number {
  switch (bar) {
    case '0.8m': return Number(settings?.advance_08m) > 0 ? Number(settings!.advance_08m) : 0.7;
    case '1.2m': return Number(settings?.advance_12m) > 0 ? Number(settings!.advance_12m) : 1.1;
    case '1.6m': return Number(settings?.advance_16m) > 0 ? Number(settings!.advance_16m) : 1.5;
    case '2.4m': return Number(settings?.advance_24m) > 0 ? Number(settings!.advance_24m) : 2.3;
    case '1.8m':
    default:     return Number(settings?.advance_18m) > 0 ? Number(settings!.advance_18m) : 1.7;
  }
}

/**
 * Règle métier stricte :
 * Une « volée » est UNIQUEMENT un tir AVEC explosifs (anfo > 0 || tovex > 0 || amorces > 0)
 * sur une opération de minage (Avancement, Avancement Cheminée, Creusement divers).
 * Boulonnage, Sondage T28 ou ligne à 0 explosif n'est JAMAIS une volée.
 */
export function isTrueVolee(row: {
  operationType?: string;
  realRounds?: number;
  anfo?: number;
  tovex?: number;
  amorces?: number;
  volee_ratee?: boolean;
}): boolean {
  if (row.operationType === 'Boulonnage' || row.operationType === 'Sondage T28') return false;
  if (row.volee_ratee) return false;
  const hasExplosives =
    (Number(row.anfo) || 0) > 0 ||
    (Number(row.tovex) || 0) > 0 ||
    (Number(row.amorces) || 0) > 0;
  return hasExplosives && (Number(row.realRounds) || 0) > 0;
}
```

---

## D. Architecture du `Sondage T28` (données, UI Planning/Production, alertes et analytique isolée)

### D.1 Où stocker le `Sondage T28` ? (Décision d'architecture)

**[Constaté dans le code]** — Dans `daily_planning_sheets` et `production`, chaque poste (`poste1`, `poste2`, `poste3`) contient 5 tableaux (`src/lib/presence.ts:22-28`, `src/lib/planPresence.ts:107-140`) : `minage`, `boulonnage`, `deblayage`, `extraction`, `maintenance`.

- **Option 1 (Déconseillée)** : mettre `Sondage T28` dans `minage`.
  - *Risque critique* : oblige à ajouter un filtre d'exclusion dans **18+ fichiers** (`daySummaries.ts`, `sectorAggregates.ts`, `nonRealisation.ts`, `blastReview.ts`, `failedBlasts.ts`, `chantierProgress.ts`, `chantierInsights.ts`, `rhDossier.ts`, `rhCalculations.ts`, `certification.ts`, `Analytics.tsx`, `AnalyseDashboard.tsx`, `Chantiers.tsx`, `operationalAlerts.ts`, `consolidatedReport.ts`, etc.). Un seul oubli polluerait les volées, les primes et la consommation spécifique d'ANFO.
- **Option 2 (Recommandée)** : stocker `Sondage T28` dans `postes[pk].boulonnage` (qui correspond à l'onglet renommé **« 3 · Travaux annexes »**, avec `type: 'Boulonnage' | 'Soutenement' | 'Sondage T28'`), **OU** dans un 6e tableau frère `postes[pk].sondages` (avec ajout d'une clé dans `ROW_FIELDS` de `planPresence.ts` et `FIELDS` de `presence.ts`).
  - *Comparaison* : Utiliser `postes[pk].boulonnage` avec `type: 'Sondage T28'` réutilise immédiatement **sans aucune régression** la détection de présence planifiée/réalisée (`presence.ts:24`, `planPresence.ts:115-120`), les règles `firestore.rules` existantes sur `planning`/`production`, l'impression PDF de planning et le rattachement chantier. Il suffit alors que `boulonnageReport.ts` filtre `type !== 'Sondage T28'` pour les totaux boulons/grillage et que la nouvelle couche `sondageReport.ts` agrège uniquement `type === 'Sondage T28'`.

### D.2 Modèle de données des sondages sur le document `chantiers/{chantierId}`

Pour gérer **plusieurs sondages nommés par chantier** (ex. `S1`, `S2`, `T28-Nord`), chacun avec son objectif en mètres, son cumul et son statut :

```ts
export interface ChantierSondage {
  id: string;                 // ex: "sond_1" ou slug stable
  name: string;               // ex: "T28-S1" (obligatoire, unique sur le chantier)
  plannedMeterage: number;    // objectif en mètres (> 0)
  status: 'en_cours' | 'termine';
  completedAt?: string | null; // YYYY-MM-DD (renseigné quand coché « Percé / Fini »)
  completedBy?: string | null; // email / acteur
}
```
Sur le document `chantiers/{id}` :
- `operationTypes: OfficialOperationType[]` (`>= 1` obligatoire, multi-sélection autorisée).
- `sondages?: ChantierSondage[]` (obligatoire avec `>= 1` sondage si `'Sondage T28'` est sélectionné sur le chantier).
- `plannedTotalMeterage`: reste dédié au **minage** (ou `0` autorisé si le chantier ne fait *que* `Boulonnage` ou `Sondage T28` — nécessite d'assouplir `Chantiers.tsx:279` qui bloque actuellement `<= 0` !).

### D.3 Modèle de ligne en Planning et Production (`type: 'Sondage T28'`)

Sur chaque ligne d'annexe (`postes[pk].boulonnage[]`) lorsque `type === 'Sondage T28'` :
- `type: 'Sondage T28'`
- `chantierId: string`
- `sondageId: string` et `sondageName: string` (sélectionné dans la liste des sondages du chantier)
- `minerMatricule`, `minerName`, `assistantMatricule`, `assistantName`
- `plannedMeterage: number` (Planning), `realMeterage: number` (Production)
- `sondageTermine: boolean` (case à cocher **« Percé / Fini »** en Production, qui affiche le badge `TERMINÉ` et met à jour `chantiers/{id}.sondages[].status = 'termine'` lors du scellement du registre)
- `plannedBolts: 0`, `realBolts: 0`, `hasGrillage: false`, `grillageQuantity: 0` (explicitement à `0`, jamais d'explosifs, jamais de `barType` de minage).

### D.4 Flux UX & Alertes obligatoires

1. **En fiche Chantier (`Chantiers.tsx`)** :
   - Multi-sélection des opérations officielles (`>= 1` obligatoire).
   - Si `Sondage T28` est coché : bloc dédié permettant d'ajouter/éditer les sondages nommés du chantier avec leur objectif en mètres, l'affichage du **cumul réalisé**, du **reste à forer** (`max(0, plannedMeterage - cumul)`), et le badge `TERMINÉ` (avec possibilité pour un profil autorisé de rouvrir un sondage terminé si erreur de saisie).
2. **En Planification (`Planning.tsx`)** :
   - Dans l'onglet 1 (Minage) : sélection **obligatoire** du `operationType` parmi les opérations minage autorisées du chantier (`Avancement`, `Avancement Cheminée`, `Creusement divers`). Si le chantier n'a qu'une seule opération minage, pré-sélection automatique ; sinon liste déroulante obligatoire.
   - Dans l'onglet 3 renommé **« 3 · Travaux annexes »** : choix du type d'annexe (`Boulonnage`, `Soutènement`, `Sondage T28`). Si `Sondage T28`, choix du chantier puis choix du **sondage nommé**, avec affichage immédiat `Réalisé X m / Objectif Y m (Reste Z m)`.
   - **Alerte bloquante/avertissement si sondage `TERMINÉ`** : si un utilisateur planifie un sondage déjà marqué `status === 'termine'`, afficher un bandeau d'alerte explicite (« Ce sondage est déjà marqué Percé / Terminé ») et bloquer ou exiger une confirmation explicite selon la règle choisie par Yahya (cf. Section I).
3. **En Production (`Production.tsx`)** :
   - Onglet 1 : `operationType` hérité du planning mais **modifiable** en saisie réelle (si l'équipe a finalement effectué un `Creusement divers` au lieu d'`Avancement`, ou changé de barre).
   - Onglet 3 (**« 3 · Travaux annexes »**) : pour `Sondage T28`, saisie du métrage foré réel (en m) + case à cocher **« Percé / Fini »** qui affiche le badge `TERMINÉ`. Au scellement du registre (`commitSealAndSave`), persister `status: 'termine'` et `completedAt: selectedDate` sur le sondage correspondant du chantier (uniquement sur les registres scellés, conformément à la règle de la plateforme).
4. **Isolation analytique et RH** :
   - Les mètres de `Sondage T28` apparaissent dans un bloc séparé **« Sondage T28 (sans explosifs) »** sur `EspaceDT`, `Boulonnage.tsx` (renommé **Travaux annexes**), `Chantiers.tsx` et le dossier RH (`rhDossier.ts` / Excel RH) afin qu'ils ne gonflent **jamais** le métrage minage, les volées ni le ratio kg ANFO / m.

---

## E. Plan complet de sauvegarde, remise à zéro Firestore et états vides

### E.1 Inventaire exhaustif des collections, sous-collections et singletons

**[Constaté dans le code]** (croisement `firestore.rules`, `firebase-blueprint.json`, `Layout.tsx`, `sharedData.ts`, `EspaceDT.tsx`, `Admin.tsx`) :

| Collection / Document | Type | À purger (juil→nov 2026) ? | Justification & précautions |
| :--- | :--- | :--- | :--- |
| `production` | Opérationnelle | **OUI (100 %)** | Registres journaliers scellés et brouillons |
| `production_seals` | Sécurité/audit | **OUI (100 %)** | Preuves de scellement des registres supprimés |
| `daily_planning_sheets` | Opérationnelle | **OUI (100 %)** | Fiches de planification |
| `daily_planning_sheets/*/modification_requests` | Sous-collection | **OUI (récursif)** | Demandes de déverrouillage planning (requêtées via `collectionGroup` dans `Layout.tsx:491`) |
| `planning` | Legacy | **OUI (si présente)** | Anciennes lignes de planning (`firestore.rules:158`) |
| `production_history` | Legacy | **OUI (si présente)** | Citée dans `firebase-blueprint.json:309` et `daySummaries.ts:7` |
| `chantiers` | Référentiel op. | **OUI (100 %)** | Recréés exclusivement depuis l'Excel SMI (ou conservés uniquement si correspondance exacte vérifiée — ici remise à zéro exigée) |
| `personnel` | RH | **OUI (100 %)** | Reconstruit exactement avec les personnes présentes dans l'Excel SMI + `fonction` majoritaire |
| `attachements` | DT / Certification | **OUI (100 %)** | Mensuels signés/brouillons recréés/re-certifiés sur la période |
| `non_realisation_explanations` | Écarts & Présence | **OUI (100 %)** | Explications de non-réalisation et absences présence |
| `failed_blasts` | Tirs ratés | **OUI (100 %)** | Anciennes déclarations manuelles |
| `rotations_drafts` & `rotations_history` | Rotation postes | **OUI (100 %)** | Brouillons et historiques hebdomadaires de rotation |
| `approval_requests` | Workflow | **OUI (100 %)** | Demandes d'approbation pendantes/historiques |
| `modification_requests` | Workflow (racine) | **OUI (100 %)** | Collection racine présente dans `firestore.rules:365` |
| `deleted_plannings_log` | Audit | **OUI (100 %)** | Journaux de suppressions antérieures |
| `audit_logs` & `logs` | Audit | **OUI (100 %)** | Traces historiques avant remise à zéro |
| `maintenance` & `stocks` | Opérationnelles | **OUI (100 %)** | Si présentes (`firebase-blueprint.json`) |
| `security_incidents` | Sécurité | **OUI / ou archiver** | Traces d'incidents pré-reprise |
| `settings/closures` | Singleton config | **RÉINITIALISER** | Doit être reconstruit avec les **exactes bornes de clôture mensuelle** (juillet → novembre 2026) correspondant aux mois de l'Excel SMI (Règle B) |
| `users` | Comptes (≤ 5) | **CONSERVER** | Ne jamais supprimer les comptes utilisateurs autorisés |
| `sites/SMI` | Site | **CONSERVER** | Identifiant du site unique |
| `platform_settings/config` | Paramètres Admin | **CONSERVER + ENRICHIR** | Garder l'existant, ajouter `advance_08m`, `advance_12m`, `advance_16m` |
| `settings/platform` | Paramètres Admin | **CONSERVER + ENRICHIR** | Seuils de rendement et liste des engins |
| `engines` | Engins | **CONSERVER** | Référentiel LHD |
| `system_messages` (+ `attachments`, `thread`) & `counters` | Messagerie DT | **CONSERVER ou PURGER messages test** | Si purgé, remettre `counters` à zéro proprement via Admin SDK |
| `user_presence` & `server_clock` | Technique | **CONSERVER** | Documents éphémères de session et d'horloge serveur |

### E.2 Pourquoi `firestore.rules` impose le SDK Admin Node.js (et bloque toute purge client)

**[Constaté dans le code]** — Les règles Firestore suivantes bloquent irrémédiablement une suppression depuis l'interface web (`bloquant`) :
- `deleted_plannings_log` (`firestore.rules:188`) : `allow update, delete: if false;`
- `production_seals` (`firestore.rules:233`) : `allow update, delete: if false;`
- `security_incidents` (`firestore.rules:249`) : `allow update, delete: if false;`
- `audit_logs` (`firestore.rules:256`) : `allow update, delete: if false;`
- `counters` (`firestore.rules:319`) : `allow delete: if false;`
- `logs` (`firestore.rules:391`) : `allow update, delete: if false;`
- `approval_requests` (`firestore.rules:427`) : `allow delete: if false;`
- `system_messages/*/thread` (`firestore.rules:310`) : `allow update, delete: if false;`
- `attachements` (`firestore.rules:342`) : `allow delete: if hasRole(['admin']) && resource.data.valide != true;` (les mois signés ne peuvent pas être supprimés côté client sans annulation préalable).

**Procédure obligatoire de sauvegarde et purge** :
1. **Sauvegarde complète (Snapshot JSON horodaté)** : script Node.js utilisant `firebase-admin` (`firestore.recursiveDelete` non appelé encore) exportant **toutes** les collections + sous-collections (`daily_planning_sheets/*/modification_requests`, `system_messages/*/attachments`, `system_messages/*/thread`) et les singletons (`settings/*`, `platform_settings/config`, `sites/*`) dans un fichier local chiffré/archivé hors dépôt (`backup_SMI_YYYY-MM-DD.json`) avec vérification du nombre de documents exportés.
2. **Ordre de suppression (Admin SDK)** :
   1. Sous-collections d'abord (ou via `db.recursiveDelete(collectionRef)`) : `daily_planning_sheets`, `system_messages` (si souhaité).
   2. Collections d'écarts et scellements : `production_seals`, `non_realisation_explanations`, `failed_blasts`, `modification_requests`, `approval_requests`.
   3. Journaux et attaches : `production`, `attachements`, `rotations_drafts`, `rotations_history`, `production_history`, `planning`.
   4. Référentiels : `chantiers`, `personnel`, `maintenance`, `stocks`.
   5. Audit/logs : `deleted_plannings_log`, `audit_logs`, `logs`, `security_incidents`.
3. **Vérification « base vide »** avant réimportation.

### E.3 Comportement vérifié des écrans à l'état vide (après purge, ou sur activités non renseignées dans l'Excel)

**[Constaté dans le code]** — Audit des modules qui resteront vides si l'Excel SMI ne couvre que certaines activités (ex. absence de déblayage, d'extraction, de maintenance ou de rotation) :

| Module | Lignes vérifiées | Comportement à l'état vide | Risque résiduel |
| :--- | :--- | :--- | :--- |
| **Déblayage LHD (`Production.tsx`)** | `Production.tsx:3862`, `3881–3883` | Affiche les cartes ou un secteur vide sans erreur (`rows.length > 0`). Si `plannedTotalMeterage === 0`, n'invente plus `100 m` (commentaire l. 3881). | `mineur` |
| **Extraction / Wagons (`BureImiterEstPremium.tsx`, `Production.tsx`, `wagonsTarget.ts`)** | `Production.tsx:4721–4726` | Totalise `0 u` sans division par zéro. | `mineur` |
| **Maintenance (`Production.tsx`, `AnalyseDashboard.tsx`)** | `AnalyseDashboard.tsx:392–393` | Seules les heures réelles sont additionnées ; `0 h` à vide. | `mineur` |
| **Rotation des postes (`RotationPoste.tsx`, `Layout.tsx`)** | `Layout.tsx:523–543`, `applyDueRotation.ts` | Si `rotations_history` est vide et que le jour courant est samedi/dimanche/lundi, la **pastille rouge « Rotation des Postes » s'allumera** dans la barre latérale (`!snap.exists()` à `Layout.tsx:538`), ce qui est normal sur la semaine courante, mais aucun historique passé n'est requis. | `mineur` |
| **Badge Explications (`Layout.tsx`)** | `Layout.tsx:438–440`, `planPresence.ts:21` | Compte `0` si `production` est vide sur la période courante. Attention : pour l'historique réimporté (juillet → novembre 2026), `PRESENCE_TRACKING_START` est fixé au `'2026-11-17'` (`planPresence.ts:21`) : tout registre réimporté **à partir du 17/11/2026** sans explication générera des alertes d'absence si `planning` ≠ `production` ! | `important` |
| **Saisie libre (`Production.tsx`)** | `Production.tsx:4644–4648`, `5036–5083` | Sur les jours sans `daily_planning_sheets`, affiche « Saisie Libre (Aucun Plan Théorique) ». | `mineur` |
| **Bure Imiter Est (`EspaceDT`, `BureImiterEstPremium.tsx`)** | `BureImiterEstPremium.tsx:46,109-110` | À vérifier lors de la refonte des barres (`1.8`/`2.4`), pas de division par zéro à 0 mètre/0 wagon. | `mineur` |

---

## F. Mapping Excel SMI (« ACTIVITÉ HYDROMINES SMI ») → Firestore & contrôle d'intégrité

> **Note de transparence** : Le fichier Excel « ACTIVITÉ HYDROMINES SMI » étant sur Google Drive hors du dépôt local, les correspondances de colonnes précises ci-dessous distinguent ce qui est **exigé par le schéma Firestore vérifié** et les **hypotheses de colonnes Excel à confirmer par Yahya**.

### F.1 Règles de correspondance des collections cibles

| Donnée Excel SMI | Collection Firestore cible | Champs générés / règle de transformation |
| :--- | :--- | :--- |
| **Liste des chantiers + gabarit/opérations** | `chantiers/{id}` | `siteId: 'SMI'`, `name` (normalisé majuscules), `sector` (`'Imiter 1' \| 'Imiter 2' \| 'Imiter Est'`), `operationTypes: OfficialOperationType[]`, `galleryType` (si applicable : `'9m2' \| '12m2'` ou gabarit cheminée), `plannedTotalMeterage`, `sondages` (si `Sondage T28`), `startDate` (= 1re date d'activité connue dans le fichier), `status` (`'ouvert'` / `'fermé'`), `closedAt`, `createdAt`. |
| **Personnes citées dans le fichier** | `personnel/{id}` | **Exactement** les personnes présentes dans l'Excel SMI (aucun agent fantôme). `matricule`, `nom`, `prenom`, `secteur` (secteur majoritaire ou dernier connu), **`fonction` = rôle majoritaire exercé dans le fichier Excel** (ex. si 85 postes Mineur et 4 postes Aide-mineur → `'Mineur'`). `actif: true`, `siteId: 'SMI'`. |
| **Journées d'activité (juil → nov 2026)** | `production/{YYYY-MM-DD}` | ID document = `YYYY-MM-DD` (format vérifié dans `Production.tsx:4658` et `Layout.tsx:443`). `date`, `siteId: 'SMI'`, `status: 'scelle'` (obligatoire pour que `isSealedRegister` accepte les documents), `sealedAt`, `sealedBy: 'IMPORT_EXCEL_SMI'`, `postes: { poste1, poste2, poste3 }` avec `minage[]`, `boulonnage[]` (incluant `Sondage T28`), `deblayage[]`, `extraction[]`, `maintenance[]`, `sectorChefs`, `sectorBoutefeus`. |
| **Preuves de scellement** | `production_seals/{YYYY-MM-DD}` | Recommandé pour cohérence avec `production` (`isSealedRegister` vérifie `doc.status === 'scelle'` mais la présence du doc miroir garantit l'audit). |
| **Planification historique** *(si présente dans Excel)* | `daily_planning_sheets/{YYYY-MM-DD}` | **Attention au décalage D-1 (`plannedMeterage.ts`)** : la production du jour `D` est liée à la fiche de planning `D-1` (`planningIdForProductionDate(D)`). Si l'Excel contient le « Prévu » du jour `D`, il doit être écrit dans `daily_planning_sheets/{D-1}` **ET** dans `row.plan` du registre `production/{D}` ! |
| **Clôtures mensuelles (Règle B)** | `settings/closures` | Clés `'2026-07'`, `'2026-08'`, `'2026-09'`, `'2026-10'`, `'2026-11'` renseignées aux **dates exactes de coupure paie/attachement SMI** utilisées dans l'Excel. |
| **Attachements géomètre mensuels** *(si présents)* | `attachements/SMI_{YYYY-MM}` | `siteId: 'SMI'`, `mois`, `valide` (selon statut Excel), `chantiers[]`, `consoReelle`. |

### F.2 Règle de calcul de `personnel.fonction` (rôle majoritaire)

**[Constaté + Algorithme requis]** — Lors de l'import :
- Pour chaque personne identifiée (matricule, ou nom normalisé si matricule absent dans l'Excel) :
  - Compter toutes ses occurrences sur juillet → novembre 2026 par rôle normalisé (`Mineur`, `Aide-mineur`, `Conducteur d'engin`, `Treuilliste`, `Équipier`, `Boutefeu`, `Chef de poste`, `Responsable de secteur`, `Agent de maintenance`).
  - Affecter à `personnel.fonction` le rôle ayant la **fréquence maximale** (en cas d'égalité stricte : priorité à la fonction la plus récente ou hiérarchique — à valider avec Yahya).
  - Règle d'or : la **paie / prime sur un poste donné** utilise le rôle réellement tenu sur la ligne de `production`, tandis que `personnel.fonction` sert d'affichage fiche RH et de valeur par défaut dans les sélecteurs.

### F.3 Contrôles de non-inventivité & vérification « Totaux === 100 % »

- **Champs Firestore sans source dans l'Excel** : checklist chef (`checklist`), horaires précis début/fin (`startTime`/`endTime`) si absents, `croquisUrl`, `durationMonths` → **ne rien inventer** (laisser `null`, `undefined` ou `''` plutôt que de fabriquer des données).
- **Champs Excel sans équivalent actuel** : libellé exact d'opération (`Avancement`, `Avancement Cheminée`, `Creusement divers`, `Boulonnage`, `Sondage T28`), nom du sondage (`T28-S1`...), statut percé (`TERMINÉ`) → couverts par la refonte Section C & D **avant** d'exécuter l'import.
- **Script de réconciliation post-import (bloquant avant mise en ligne)** : comparer automatiquement, mois par mois (juillet → novembre 2026) et par secteur + par chantier :
  1. Total mètres minage (par opération et par barre),
  2. Total volées minage (hors boulonnage, hors Sondage T28, hors 0 explosif),
  3. Total ANFO (kg), total Tovex (kg), total Amorces (u) — **jamais additionnés ensemble**,
  4. Total boulons (u) et grillage (m²),
  5. Total mètres `Sondage T28` (strictement séparé),
  6. Total godets / volume déblayage et total wagons extraction (Imiter Est uniquement).
  → Écart toléré : **0,00** (tolérance flottante `< 0.01`).

---

## G. Impact sur `firestore.rules`, les index Firestore et `server.ts`

### G.1 `firestore.rules`

**[Constaté dans le code]** — Fichier `/firestore.rules` (443 lignes) :
- `chantiers` (l. 122–135) : validation souple (`isValidSite`, `hasRole`), aucune restriction d'enum sur `galleryType` ou `operationTypes` dans les rules elles-mêmes → **pas de blocage** à l'ajout de `operationTypes` et `sondages[]`.
- `production` / `daily_planning_sheets` (l. 158–234) : ne bloquent pas de nouveaux champs sur les objets dans `postes.posteX.minage[]` / `boulonnage[]`. **Toutefois**, lors du scellement (`Production.tsx`), si l'utilisateur scellant un registre met à jour `chantiers/{id}.sondages[].status = 'termine'`, vérifier que les rôles autorisés à sceller (`secretary`, `responsible`, `admin`) ont bien `allow update` sur `chantiers` :
  - **[Constaté]** `firestore.rules` donne `update` sur `chantiers` à `admin`, `responsible`, `secretary` — cohérent avec `Chantiers.tsx:121`. Attention toutefois si un profil sans droit `chantiers` pouvait sceller (ex. vérification de rôle requise).
- **Règles de suppression immuables (l. 188, 233, 249, 256, 310, 319, 342, 391, 427)** : déjà identifiées en E.2 → imposent l'usage exclusif du SDK Admin Node.js pour la remise à zéro.

### G.2 Index composites Firestore (`firestore.indexes.json`)

**[Constaté dans le code]** — `firebase.json` ne déclare **aucune clé `indexes`**, et aucun fichier `firestore.indexes.json` n'existe à la racine du projet.
- Des contournements existent dans le code (`sharedData.ts:89-92` filtre `siteId` côté client pour éviter un index composite `siteId + date`).
- Toutefois, des requêtes multi-critères ou `collectionGroup` sont présentes :
  - `Planning.tsx:960` (requête sur `daily_planning_sheets`),
  - `EspaceDT.tsx:578-579`,
  - `approvals.ts:163-165`,
  - `Layout.tsx:491` : `query(collectionGroup(db, 'modification_requests'), where('status', '==', 'pending'))` — requiert un index `COLLECTION_GROUP` sur `modification_requests (status ASC)`.
- **Recommandation (`important`)** : créer et versionner `/firestore.indexes.json` + le déclarer dans `firebase.json` avant le réimport massif pour garantir zéro erreur `FAILED_PRECONDITION` après réinitialisation.

### G.3 `server.ts`

**[Constaté dans le code]** — `/server.ts` est uniquement un serveur Express léger servant `/api/health`, les middlewares Vite en dev et `dist/` en production. Il ne contient **aucune logique métier**, aucune connexion Firestore ni règle de calcul. Aucun impact sur `server.ts` pour la refonte ni pour la reprise (les scripts de purge/import sont des scripts CLI ponctuels exécutés côté opérateur, pas des routes web).

---

## H. Séquence de refactoring recommandée étape par étape

Ordre strict visant **zéro régression** et **aucune donnée fausse** à chaque palier :

1. **Phase 1 — Fondation métier unique (`src/lib/operationTypes.ts` + Settings Admin)**
   - Créer `src/lib/operationTypes.ts` (types officiels, barres `0.8m`/`1.2m`/`1.6m`/`1.8m`/`2.4m`, `isTrueVolee`, `allowedBarsForOperation`, `barAdvanceOf`, interface unifiée `Chantier` + `ChantierSondage`).
   - Étendre `src/contexts/PlatformSettingsContext.tsx` et `src/pages/Admin.tsx` pour les avances cheminées (`advance_08m`, `advance_12m`, `advance_16m`) et seuils de rendement par barre.
   - Mettre à jour `src/pages/TechniqueMiniere/explosifsCalc.ts` pour supporter les barres/gabarits cheminée et `Creusement divers`.

2. **Phase 2 — Moteur de calcul partagé (barres dynamiques + isolation Sondage T28)**
   - Refactorer `src/lib/yieldClassification.ts` (`YieldBarType` → toutes les 5 barres, `Record<BarType, BarTotals>`), `src/lib/plannedMeterage.ts`, `src/lib/theoreticalAnfo.ts`, `src/lib/chantierProgress.ts`, `src/lib/explosifsDeviation.ts`.
   - Mettre à jour les bibliothèques d'agrégation pour supporter les 5 barres dynamiquement et appliquer `isTrueVolee` : `daySummaries.ts`, `sectorAggregates.ts`, `blastReview.ts`, `nonRealisation.ts`, `failedBlasts.ts`, `chantierInsights.ts`, `operationalAlerts.ts`, `consolidatedReport.ts`, `consolidatedReportPdf.ts`.
   - Mettre à jour `boulonnageReport.ts` (exclure `Sondage T28` des totaux boulons/grillage) et créer l'agrégateur `Sondage T28` isolé.
   - Mettre à jour `rhCalculations.ts`, `rhDossier.ts`, `certification.ts`, `rhExcelData.ts`, `rhExcelBuild.ts`, `rhDossierPrint.ts` (suppression de la limite `18`/`24`, ajout section dédiée `Sondage T28`).

3. **Phase 3 — Référentiel Chantiers & Interfaces de saisie (Planning / Production / Travaux annexes)**
   - `src/pages/Chantiers.tsx` + `src/pages/TechniqueMiniere/ChantierVoleeModal.tsx` : sélection obligatoire `>= 1` opération officielle, gestion des sondages T28 nommés + objectifs + badge `TERMINÉ`, tableau/tri multi-barres.
   - `src/pages/Planning.tsx` + `src/lib/planningPrint.ts` : choix obligatoire du type d'avancement en Minage, filtrage des barres selon l'opération, onglet 3 renommé **« 3 · Travaux annexes »** avec `Sondage T28` + alerte si sondage `TERMINÉ`.
   - `src/pages/Production.tsx` : héritage + édition du type d'avancement, récapitulatif journalier multi-barres, onglet 3 **« 3 · Travaux annexes »** avec case **« Percé / Fini »** (`TERMINÉ`) et mise à jour du chantier au scellement.
   - `src/pages/Boulonnage.tsx` (+ libellé menu `src/components/Layout.tsx`) : renommage en **« Travaux annexes »** et tableau dédié `Sondage T28`.

4. **Phase 4 — Tableaux de bord, Espace DT & Composants visuels**
   - `src/components/YieldByBar.tsx`, `src/components/ChantierAnalysisPremium.tsx`, `src/components/PredictiveIntelligencePremium.tsx`, `src/components/BureImiterEstPremium.tsx`, `src/components/ExcelExportButton.tsx`.
   - `src/pages/AnalyseDashboard.tsx`, `src/pages/Analytics.tsx`, `src/pages/EspaceDT.tsx`, `src/components/dt/AttachementsView.tsx` (enlever le forçage `'9' | '12'`), `src/components/dt/MonthlyCompare.tsx`, `src/components/dt/ExplosifsView.tsx`, `src/components/dt/JournalDay.tsx`.
   - Vérification complète TypeScript + `npm run lint` + `npm run build` + `firebase-blueprint.json` + `firestore.indexes.json`.

5. **Phase 5 — Sauvegarde, Purge & Réimportation Excel SMI (juillet → novembre 2026)**
   - Snapshot JSON complet de la base actuelle via Admin SDK.
   - Purge complète Admin SDK (hors `users`, `sites/SMI`, `platform_settings`, `settings/platform`, `engines`).
   - Configuration de `settings/closures` pour juillet → novembre 2026.
   - Dry-run du script d'import Excel SMI + contrôle d'intégrité à 100 % → exécution en production → contrôle visuel Espace DT / Chantiers / RH / PDF / Excel.

---

## I. Cas limites imprévus & Questions métier ouvertes pour Yahya

### I.1 Cas limites détectés dans le code (non couverts aujourd'hui)

1. **`PRESENCE_TRACKING_START = '2026-11-17'` (`src/lib/planPresence.ts:21`)** (`important`) : tout registre réimporté entre le `2026-11-17` et le `2026-11-30` déclenchera la détection d'absences dans `Layout.tsx` (pastille rouge) s'il existe une différence entre `daily_planning_sheets` et `production`, ou si la feuille de planning n'existe pas / diffère de l'Excel. Prévoir lors de l'import soit de renseigner `presence` / aligner `plan` et `reel` sur les lignes importées, soit d'ajuster la date de coupure.
2. **Chantiers sans objectif de minage (`plannedTotalMeterage = 0`)** (`bloquant`) : aujourd'hui `Chantiers.tsx:279` refuse toute sauvegarde si `plannedTotalMeterage <= 0`. Si un chantier est uniquement dédié au `Boulonnage` ou au `Sondage T28`, il faut autoriser `plannedTotalMeterage = 0` dès lors que le chantier n'a aucune opération de minage (et à l'inverse, l'exiger uniquement si au moins une opération minage est cochée).
3. **Conversion historique `isBoulonnage` (`Production.tsx:1216-1233`)** (`mineur`) : conservée pour rétrocompatibilité, mais après la remise à zéro totale, aucune donnée héritée de ce format n'existera plus.
4. **Règle de nom unique sur chantiers ouverts (`Chantiers.tsx:287-289`)** (`important`) : si dans l'Excel SMI deux travaux successifs portent le même nom sur juillet–novembre 2026, l'ancien chantier doit impérativement être importé avec `status: 'fermé'` et `closedAt` avant l'ouverture du cycle suivant, sous peine de collision d'association par nom (`findChantierForRow`).
5. **Décalage J / J-1 des fiches de planning (`plannedMeterage.ts`)** (`bloquant`) : sur la plateforme, la planification pour la production du jour `J` porte l'ID `J-1`. Le script d'import Excel doit respecter strictement ce décalage si l'Excel SMI fournit du planifié jour par jour.

### I.2 Questions métier ouvertes pour Yahya (priorisées)

#### Priorité 1 — Bloquantes avant Phase 1/2 (calculs & règles métier)
1. **Paramètres de tir des cheminées et creusements divers (`explosifsCalc.ts`, `theoreticalAnfo.ts`)** :
   - Quelles sont les sections / gabarits officiels dans l'Excel SMI pour `Avancement Cheminée` et `Creusement divers` (ou utilisent-ils aussi `9 m²` / `12 m²`, ou une section spécifique cheminée ex. `4 m²` / `2×2` ?) ?
   - Quels sont le **nombre de trous théoriques**, l'**ANFO théorique (kg)**, le **Tovex théorique (kg)** et le **nombre d'amorces théoriques** par volée pour les barres `0.8m`, `1.2m` et `1.6m` en cheminée (et pour `Creusement divers`) ? Sinon, comment `EspaceDT` / `explosifsDeviation.ts` doivent-ils calculer l'écart théorique explosifs sur ces lignes ?
2. **Seuils de rendement (`YIELD_THRESHOLDS`) pour les barres `0.8m`, `1.2m`, `1.6m`** :
   - Quels seuils exacts définissent `Performant` (vert), `Acceptable` (ambre) et `Faible` (rouge) en m/volée pour `0.8m`, `1.2m` et `1.6m` ?
3. **Sondage T28 — Comportement si sondage `TERMINÉ` en Planification** :
   - Lorsqu'un sondage est déjà marqué **« Percé / Fini » (`TERMINÉ`)**, la planification d'une nouvelle ligne sur ce sondage doit-elle être **strictement bloquée**, ou affichée avec une **alerte confirmable** ? Qui peut réouvrir un sondage marqué `TERMINÉ` par erreur (Admin seul, ou Secrétaire / Responsable) ?
4. **Sondage T28 — Comptabilisation en Certification Géomètre & Primes RH** :
   - Les mètres de `Sondage T28` passent-ils par la saisie géomètre / certification dans `EspaceDT` (`Attachements`), ou sont-ils payés/suivis séparément des mètres de creusement ? Et dans le Dossier RH (`rhDossier.ts` / Excel RH), comment doivent-ils apparaître (colonne dédiée par collaborateur) ?

#### Priorité 2 — Bloquantes avant Phase 5 (Purge & Reprise Excel SMI juillet → novembre 2026)
5. **Structure exacte du fichier Excel « ACTIVITÉ HYDROMINES SMI »** :
   - Pouvez-vous fournir un extrait / en-têtes exacts des onglets de ce classeur (colonnes disponibles : Date, Poste, Secteur, Chantier, Type d'avancement, Barre, Volées, Métrage prévu / réalisé, ANFO, Tovex, Amorces, Boulons, Grillage, Sondage T28, Déblayage, Extraction, Matricules/Noms des agents, Remarques) ?
6. **Dates exactes de clôture mensuelle (Règle B — `settings/closures`) pour juillet, août, septembre, octobre et novembre 2026** :
   - Quels jours exacts marquent la coupure de chaque mois dans l'Excel SMI (ex. 25 ou 26 du mois, ou 1er → 30/31) ?
7. **Règle d'égalité pour `personnel.fonction` (rôle majoritaire)** :
   - Si un agent a exactement le même nombre de postes dans deux fonctions (ex. 10 fois `Mineur` et 10 fois `Aide-mineur`), quelle règle tranche (fonction la plus récente, ou hiérarchie métier) ?
   - Si l'Excel SMI ne contient que des noms sans matricule (ou des variantes d'orthographe), disposez-vous d'une table de correspondance matricule ↔ nom officielle pour éviter les doublons dans `personnel` ?
8. **Attachements géomètre historiques (juillet → novembre 2026)** :
   - Les métrages géomètre signés pour juillet → novembre 2026 doivent-ils aussi être importés et marqués `valide: true` (verrouillés) lors de la reprise, et figurent-ils dans l'Excel SMI ou dans des attachements séparés ?
9. **Périmètre des données hors minage/annexes dans l'Excel** :
   - L'Excel SMI contient-il uniquement les travaux d'avancement/annexes, ou également le Déblayage LHD, l'Extraction (wagons Bure Imiter Est) et la Maintenance ? S'ils sont absents de l'Excel, confirmez-vous qu'ils doivent rester entièrement vides sur la période juillet → novembre 2026 ?
