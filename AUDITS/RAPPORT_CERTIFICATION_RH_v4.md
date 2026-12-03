# Rapport d'audit indépendant — Certification & RH (v4)

**Date :** 29 novembre 2026  
**Périmètre analysé :** Moteur de certification (`src/lib/certification.ts`), ANFO théorique (`src/lib/theoreticalAnfo.ts`), Dossier RH (`src/lib/rhDossier.ts`, `src/components/RHDossiersPremium.tsx`, `src/lib/rhDossierPrint.ts`), classeur Excel RH (`src/lib/rhExcelData.ts`, `src/lib/rhExcelBuild.ts`), Attachements et verrouillage (`src/components/dt/AttachementsView.tsx`, `src/pages/EspaceDT.tsx`), Explosifs par personne (`src/components/dt/ExplosifsParPersonne.tsx`, `src/components/dt/ExplosifsView.tsx`), intégration Analyse (`src/pages/AnalyseDashboard.tsx`, `src/components/dt/RhPodium.tsx`, `src/components/useLeaderboards.ts`) et règles de sécurité (`firestore.rules`).  
**Méthode :** Audit indépendant en lecture seule à partir du code source courant, avec vérification manuelle de bout en bout des formules, flux multi-mois, cas limites et droits d'accès.

---

## 1. Tests actifs vérifiés à la main

### Test 1 — Chantier A : 40 m déclarés, géomètre 36 m → `k = 0,9`, certifié 36 m
- **Code suivi :** `src/lib/certification.ts` (`certifyMonth`, lignes 281–314 ; `buildCertifier`, lignes 409–431) ; `src/lib/rhDossier.ts` (lignes 256–300, 399–403).
- **Déroulement chiffré :**
  1. `monthDeclared` lit `row.reel.realMeterage` sur les registres scellés de la période : `declared['A'] = 40`.
  2. `isMeasuredAttRow(att, rowA)` vaut `true` (`geo = 36`, `mesureReportee` faux).
  3. `cumulPrecedent` est faux (ou `prev = 0`) → `denom = 40 + 0 = 40`.
  4. `k = 36 / 40 = 0,9` ; `status = 'certifie'` ; `alert = isCertAlert(0,9) = false` (`0,5 ≤ 0,9 ≤ 1,5`).
  5. `certified = 40 × 0,9 = 36` m.
  6. Sur chaque ligne de minage du chantier A dans `computeRh`, `lineOf` applique `meterFactor = 0,9` à `metersCert`, `m18Cert` / `m24Cert`, `byChantier[A].metersCert` (mineur, aide-mineur et chef de secteur). La somme des lignes de A donne exactement `36,0 m`.
  7. Dans `AttachementsView` (`EspaceDT.tsx` lignes 669–672), l'écart affiché est `((40 − 36) / 36) × 100 = +11,1 %` (état `À surveiller`, correction `× 0,90 · 36,0 m certifiés`).
- **Verdict :** **CONFORME.**

### Test 2 — Chantier C : octobre 30 m non mesuré, novembre 0 m, décembre 40 m, géomètre décembre 63 m en cumul → `k = 0,9`, décembre certifié 36 m, régularisation octobre 27 m
- **Code suivi :** `src/lib/certification.ts` (`carriedProvisional` lignes 223–230, `kOfMonth` lignes 233–241, `provisionalFromPreviousMonth` lignes 244–269, `certifyMonth` lignes 292–331) ; `src/pages/EspaceDT.tsx` (lignes 1263–1276).
- **Hypothèse d'état :** Attachements d'octobre (`certVersion: 1`, C non mesuré : absent ou `mesureReportee: true`) et de novembre (`certVersion: 1`, C non mesuré et 0 m déclaré en novembre).
- **Déroulement chiffré :**
  1. Pour la saisie de décembre, `provisionalFromPreviousMonth('2026-12', ...)` parcourt la chaîne `2026-11` → `2026-10` (lignes 254–261) : il collecte `C` depuis `byChantier` d'octobre même si `C` n'a eu aucune déclaration en novembre, puis calcule `carriedProvisional(ctx, 'C', '2026-11') = 0 + (30 + 0) = 30`. `prevProvisionalSelected['C'] = 30`.
  2. Dans `certifyMonth` pour **décembre** (`cumulPrecedent: true`, `geo = 63`) :
     - `dec = 40`, `prev = carriedProvisional(ctx, 'C', '2026-11') = 30`, `denom = 40 + 30 = 70`.
     - `k = 63 / 70 = 0,9` (sans arrondi intermédiaire).
     - `certified = 40 × 0,9 = 36` m pour décembre.
  3. Dans `certifyMonth` pour **octobre** (`dec = 30`, `status = 'absent'` ou `'reportee'`) :
     - `certified` d'octobre reste `30` m (non recalculé rétroactivement).
     - La boucle de régularisation (lignes 320–329) avance à `2026-11` (`r.measured === false` → `continue`), puis à `2026-12` (`r.measured === true`, `r.cumul === true`, `r.k = 0,9`), et attache `regularisation = { mois: '2026-12', k: 0,9, certified: 30 × 0,9 = 27 }`.
     - `EspaceDT.tsx` ligne 1355 affiche sur la ligne d'octobre : `Régularisé en décembre 2026 : 27,0 m certifiés (−3,0 m)`.
- **Verdict :** **CONFORME** sur le calcul (voir toutefois TROMPEUR-5 sur le libellé affiché en décembre).

### Test 3 — ANFO du mois : 270 kg déclarés, 297 kg consommation réelle → chaque ligne × 1,1
- **Code suivi :** `src/lib/certification.ts` (`explosiveCert` lignes 207–213, `certifyMonth` lignes 333–338, `lineOf` lignes 415–428) ; `src/lib/rhDossier.ts` (lignes 268–271).
- **Déroulement chiffré :**
  1. `explosiveCert(270, 297)` : `r = 297`, `declared = 270`, `k = 297 / 270 = 1,1`, `factor = 1,1`, `status = 'certifie'`, `alert = isConsoAlert(1,1) = false`.
  2. `tovex` et `amorces` reçoivent séparément leur propre facteur (1 si non saisis), sans jamais être additionnés à l'ANFO.
  3. Sur chaque ligne de minage du mois, `lineOf` calcule `anfoCert = anfo × 1,1`, `rhDossier.ts` accumule `d.anfoCert += anfo × 1,1` et `d.knownAnfoCert += anfo × 1,1` (si le gabarit est connu). `rounds` n'est jamais multiplié (`lineOf` ligne 427).
  4. La somme des `anfoCert` de toutes les lignes de minage des registres scellés du mois est exactement `270 × 1,1 = 297,0 kg`.
- **Verdict :** **CONFORME.**

### Test 4 — Mineur dont le seul poste est une volée ratée sans gabarit connu → carte visible, pas de `NaN` ni division par zéro
- **Code suivi :** `src/pages/Production.tsx` (lignes 2254–2263) ; `src/lib/theoreticalAnfo.ts` (lignes 12–21) ; `src/lib/rhDossier.ts` (lignes 245–291) ; `src/components/dt/ExplosifsParPersonne.tsx` (lignes 73–79, 100, 115–155) ; `src/components/RHDossiersPremium.tsx` (lignes 108–124) ; `src/lib/rhExcelData.ts` (lignes 70–89).
- **Déroulement chiffré :**
  1. Sur la ligne de production, `volee_ratee: true` met `realRounds = 0`, `realMeterage = 0`, `anfo = 0`, `tovex = 0`, `amorces = 0`.
  2. `theoreticalAnfoOfRow(row, chantiers)` renvoie `null` dès la ligne 14 (`if (!gab) return null;`).
  3. `computeRh` produit pour ce mineur : `postes = 1`, `rounds = 0`, `vr = 1`, `meters = 0`, `metersCert = 0`, `theo = 0`, `knownAnfo = 0`, `knownAnfoCert = 0`, `anfo = 0`, `anfoCert = 0`, `tovex = 0`, `tovexCert = 0`, `amorces = 0`, `amorcesCert = 0`, `r18 = 0`, `r24 = 0`.
  4. Dans `ExplosifsParPersonne.tsx`, la ligne 100 :
     `const noTheo = list.filter(x => x.theo <= 0 && ((cert ? x.metersCert : x.metersDecl) > 0 || x.postes > 0 || x.vr > 0));`
     retient bien le mineur sous « Hors classement · gabarit inconnu » en mode Déclaré comme en mode Consommation certifiée.
  5. Dans `PersonCard` et `ProductPods` : `ecartPct(0, 0) === null` → `'n/d'` ; `meters > 0` est faux → `'—'` pour ANFO `kg/m` et Tovex `kg/m` ; `rounds = x.rounds + x.vr = 0 + 1 = 1` → `0 / 1 = 0,0 /volée` ; `v18 = null` et `v24 = null` (`r18 > 0`, `r24 > 0` faux). Aucune division par zéro, aucun `NaN`.
  6. Dans `RHDossiersPremium` et `rhExcelData.ts`, toutes les divisions utilisent les mêmes gardes (`theo > 0`, `met > 0`, `rounds + vr > 0`).
- **Verdict :** **CONFORME.**

---

## 2. Constatations par sévérité

*(Aucune anomalie de classe `FAUX` ou `RÉGRESSION` n'a été relevée dans les calculs du code actuel.)*

### TROMPEUR

#### TROMPEUR-1 — Boutons « Certifié » et « Consommation certifiée » actifs sur un mois sans attachement ou sans consommation réelle saisie
- **Fichiers et lignes :**
  - `src/pages/EspaceDT.tsx` : lignes 1457–1458 et 2955–2957
  - `src/components/dt/ExplosifsParPersonne.tsx` : lignes 116–124, 166–171
  - `src/components/RHDossiersPremium.tsx` : lignes 401, 715–720, 751–754
  - `src/lib/rhExcelData.ts` : lignes 55–68, 102–113, 141–148
  - `src/lib/rhExcelBuild.ts` : ligne 64
- **Code exact :**
  ```ts
  // src/pages/EspaceDT.tsx (1457-1458)
  const hasAnyCert = useMemo(() => allAttachements.some((a: any) => a?.certVersion), [allAttachements]);
  const explosifsCert = explosifsCertified && hasAnyCert;

  // src/components/RHDossiersPremium.tsx (401, 715-720)
  const hasAnyCert = useMemo(() => (attachements || []).some((a: any) => a?.certVersion), [attachements]);
  ```
  ```ts
  // src/lib/rhExcelBuild.ts (64)
  mergeText(3, 3, `Période : ${data.periodLabel}${data.hasCert ? '  •  scores certifiés (mesures géométriques + consommation réelle)' : '  •  scores déclarés'}`, ...);
  ```
- **Scénario chiffré :** Supposons qu'un attachement avec `certVersion: 1` existe pour septembre 2026, mais que novembre 2026 n'ait encore **aucun attachement** (ou ait un attachement avec les mètres du géomètre saisis et `consoReelle: null` ou seulement `anfoKg: 297`, `tovexKg: null`, `amorces: null`). Parce que `hasAnyCert` teste l'ensemble de l'historique et non le mois/périmètre affiché ni la présence de `consoReelle` :
  1. Dans **Suivi Explosifs**, l'utilisateur peut activer « Consommation certifiée » sur novembre 2026 : les valeurs affichées restent les valeurs déclarées (facteur `1`), sans aucune mention indiquant que la consommation réelle du mois n'a pas été saisie. Par ailleurs, ce bouton intitulé « Consommation certifiée » modifie aussi silencieusement les mètres (`metersCert`) et le rendement par barre (`m18Cert / r18`, `m24Cert / r24`) à la ligne 116 et lignes 122–124 de `ExplosifsParPersonne.tsx`.
  2. Dans **Dossier RH** (écran, Fiche PDF et **Excel**), l'utilisateur peut exporter un classeur Excel ou une fiche sur novembre 2026 en mode « Certifié » : l'en-tête proclame `scores certifiés (mesures géométriques + consommation réelle)` et les colonnes affichent `ANFO cert. (kg)`, `Tovex cert. (kg)`, `Amorces cert.` avec les chiffres purement déclarés, sans aucune mention provisoire sur les explosifs (la note provisoire sur `Mineurs`/`Aide-mineurs` ne concerne que les mètres).
- **Impact :** Présentation trompeuse de données déclarées brutes (y compris les explosifs) sous les intitulés « Consommation certifiée » et « scores certifiés (mesures géométriques + consommation réelle) ».

---

#### TROMPEUR-2 — Mètres provisoires des Chefs invisibles dans les tuiles, la fiche PDF et le classeur Excel RH
- **Fichiers et lignes :**
  - `src/lib/rhDossier.ts` : lignes 80–85, 392–418
  - `src/components/RHDossiersPremium.tsx` : lignes 203, 210–213
  - `src/lib/rhExcelData.ts` : lignes 141–167
- **Code exact :**
  ```ts
  // src/lib/rhDossier.ts (80-85, 401, 415, 418)
  chef: {
    postes: number; sectors: Record<string, number>; meters: number; planned: number; volume: number;
    metersCert: number;
    bySector: Record<string, { postes: number; meters: number; metersCert: number; planned: number }>;
  };
  ...
  met += m; metCert += mc; if (Lc && isProvisional(Lc.status)) metProv += m;
  ...
  s.chef.meters += met; s.chef.metersCert += metCert; s.chef.volume += vol; s.chef.planned += planned;
  // metProv n'est utilisé que pour la chaîne `detail` du journal à la ligne 418.
  ```
  ```tsx
  // src/components/RHDossiersPremium.tsx (203)
  { label: cert ? 'Forage certifié' : 'Forage réalisé', value: `${fmtNum(cmet, 1)} m`, note: cert ? `déclaré ${fmtNum(c.meters, 1)} m` : undefined },
  ```
- **Scénario chiffré :** Sur un mois où un chef a dirigé `100,0 m` sur des chantiers encore non mesurés par le géomètre (statut `'absent'`, `'reportee'` ou `'non_saisi'`), `s.chef.meters = 100`, `s.chef.metersCert = 100`. Alors que les rôles `Mineur` et `Aide-mineur` affichent `· 100,0 m provisoires` sur l'écran/PDF et disposent d'une colonne `dont provisoires (m)` dans Excel, le bloc Chef (écran, Fiche PDF et feuille Excel `Chefs`) affiche `Forage certifié : 100,0 m` (`déclaré 100,0 m`) et `Rendement certifié par secteur` sans aucune mention du caractère provisoire (seul le Journal des postes, plus bas, écrit `(provisoire)`).
- **Impact :** Le décideur qui consulte la tuile Chef, la Fiche PDF ou l'onglet `Chefs` du classeur Excel pour calculer une prime ne voit pas quelle part du « Forage certifié » repose encore sur du déclaré provisoire.

---

#### TROMPEUR-3 — Onglet « Suivi Explosifs » : cartes Secteurs sans rappel du déclaré en mode certifié et décalage non signalé avec le haut de l'onglet
- **Fichiers et lignes :**
  - `src/pages/EspaceDT.tsx` : lignes 2912–2963
  - `src/components/dt/ExplosifsParPersonne.tsx` : lignes 71–80, 146, 178–206
- **Code exact :**
  ```tsx
  // src/components/dt/ExplosifsParPersonne.tsx (ligne 146 vs ligne 200)
  // Ligne 146 (PersonCard — Mineurs et Aide-mineurs) :
  <ProductPods meters={met} anfo={anfo} tovex={x.tovex} amorces={x.amorces} rounds={x.rounds + x.vr} anfoDeclForSub={cert ? x.anfoDecl : undefined} />

  // Ligne 200 (vue Secteurs, vue par défaut) :
  <ProductPods meters={met} anfo={anfo} tovex={s.tovex} amorces={s.amorces} rounds={s.rounds + s.vr} />
  ```
- **Scénario chiffré :** Avec `270 kg` d'ANFO déclarés et `297 kg` de consommation réelle (`k = 1,1`), l'utilisateur passe `ExplosifsParPersonne` sur « Consommation certifiée » (vue par défaut : `Secteurs`).
  - La moitié haute de l'onglet (`ExplosifsView`, lignes 2912–2950) continue d'afficher `270 kg` en ANFO consommé et les `kg/m` déclarés par secteur, sans bascule ni mention.
  - Juste en dessous, la carte `Secteurs` de `ExplosifsParPersonne` totalise `297,0 kg` (sans libellé « certifié » sur le pod ni sous-ligne `déclaré ... kg`, alors que cette sous-ligne existe sur les cartes individuelles à la ligne 146).
- **Impact :** Deux lectures de consommation d'ANFO différentes (`270 kg` vs `297 kg`) apparaissent sur le même écran pour le même mois sans que les cartes Secteurs du bas ne signalent ni la valeur déclarée ni le changement de base.

---

#### TROMPEUR-4 — Rapport mensuel PDF de l'Espace DT déconnecté de la certification et du contexte des mesures cumulées / reportées
- **Fichiers et lignes :** `src/pages/EspaceDT.tsx` : lignes 1526–1569, 1707–1748, 1827–1912.
- **Code exact :**
  ```ts
  // src/pages/EspaceDT.tsx (1554-1561, 1889-1899)
  const declaredByChantier = getMonthlyProductionByChantier(rapportMonth);
  const attRowsPdf = (rapportAttachement?.chantiers || []).map((c: any) => {
    const declare = declaredByChantier[c.chantierId] || 0;
    const has = hasGeoRow(c);
    const geo = has ? Number(c.metrageGeometre) || 0 : null;
    const ecart = has ? computeEcartPctActual(geo as number, declare) : null;
    return { name: c.chantierName || c.chantierId, secteur: c.secteur || '—', declare, geo, ecart, state: attStateOf(c.metrageGeometre, declare, has) };
  });
  ```
- **Scénario chiffré :** Dans le cas du Test 2 (décembre : `40 m` forés en décembre, `30 m` reportés d'octobre, `63 m` mesurés en décembre, `k = 0,9`, consommation réelle ANFO `297 kg` vs `270 kg` déclarés, mois signé) :
  1. Le tableau **Explosifs du mois** du PDF (lignes 1827–1867) n'affiche que les `270 kg` déclarés et les `kg/m` déclarés, sans aucune mention de `consoReelle` ni des coefficients `k` des produits.
  2. Le tableau **Déclaré et géomètre par chantier** du PDF (lignes 1886–1911) n'affiche ni `k` (`× 0,90`), ni les mètres certifiés (`36,0 m`), ni l'état `mesureReportee` (affiché simplement `En attente`), ni l'état `0 m réellement mesuré` (affiché `0,0` sans mention `0 m certifié`). Sur la ligne du chantier C, le PDF affiche `Déclaré (m) : 70,0` juste après un tableau sectoriel qui comptabilise `40,0 m` en décembre, sans aucune note indiquant que `30,0 m` proviennent des mois précédents (`cumulPrecedent`).
  3. Le PDF ne mentionne pas non plus si l'attachement est signé (`valide`, `validePar`, `dateValidation`).
- **Impact :** Le document PDF officiel mensuel du Directeur technique diverge des écrans `Attachements & Fiabilité` et `Dossier RH` et rend incompréhensible la ligne `Déclaré (m)` lorsqu'une mesure est cumulée.

---

#### TROMPEUR-5 — Mention `Correction × k · X m certifiés` ambiguë en mesure cumulée et absence de note pour `Mesuré sans déclaration`
- **Fichiers et lignes :**
  - `src/components/dt/AttachementsView.tsx` : lignes 394–396
  - `src/pages/EspaceDT.tsx` : lignes 1346–1357
- **Code exact :**
  ```tsx
  // src/components/dt/AttachementsView.tsx (394-396)
  <span className="text-[10px] font-semibold text-slate-400"> · {toFixedFr(r.declare, 1)} / {r.geo === null ? '—' : toFixedFr(r.geo, 1)} m{r.ecartPct !== null ? ` · ${signed(r.ecartPct, 0, ' %')}` : ''}</span>
  {(r.k !== undefined && r.k !== null) && <span className={`block text-[10px] font-bold ${isAlertK(r.k) ? 'text-amber-700' : 'text-[#7C6A3E]'}`}>Correction {kTxt(r.k)} · {toFixedFr(r.certified ?? 0, 1)} m certifiés</span>}
  {r.note && <span className="block font-sans text-[10px] font-bold text-sky-700">{r.note}</span>}
  ```
  ```ts
  // src/pages/EspaceDT.tsx (1349-1356)
  if (cc.status === 'reportee') notes.push(...);
  if (cc.status === 'absent' && cc.declared > 0) notes.push(...);
  if (cc.status === 'zero') notes.push(...);
  if (cc.status === 'a_confirmer') notes.push(...);
  if (cc.prevDeclared > 0) notes.push(...);
  if (cc.regularisation) notes.push(...);
  // Aucun cas `if (cc.status === 'sans_declaration')`
  ```
- **Scénario chiffré :**
  1. Si un chantier a `0 m` déclaré en novembre, `30 m` provisoires en octobre, et que le géomètre mesure `27 m` en cumul en novembre (`k = 27 / 30 = 0,9`), la ligne novembre affiche :
     `+3,0 m · 30,0 / 27,0 m · +11 %`
     suivi immédiatement de :
     `Correction × 0,90 · 0,0 m certifiés` (car `certified = 0 × 0,9 = 0` pour novembre, la régularisation de `27 m` étant portée sur octobre). Sans préciser « sur ce mois », l'affichage `30,0 / 27,0 m` suivi de `0,0 m certifiés` paraît contradictoire (idem dans le Test 2 : `70,0 / 63,0 m` suivi de `36,0 m certifiés`).
  2. Si un chantier a `0 m` déclaré et `20 m` saisis par le géomètre (`status: 'sans_declaration'`), la ligne chantier affiche uniquement `-20,0 m · 0,0 / 20,0 m · -100 %` et le badge `Sous-déclaré`, sans note expliquant que ces `20 m` ne sont attribués à aucun agent (l'information n'apparaît que dans le résumé global du haut).
- **Impact :** Risque de confusion à la lecture directe des lignes chantier dans `Attachements & Fiabilité`.

---

#### TROMPEUR-6 — Rappel « déclaré X » incomplet sur les tuiles RH et divergence de classement entre Podium RH et Dossier RH
- **Fichiers et lignes :**
  - `src/components/RHDossiersPremium.tsx` : lignes 120–123, 141–143
  - `src/components/dt/RhPodium.tsx` : lignes 160–197
  - `src/components/useLeaderboards.ts` : lignes 110–220
- **Code exact :**
  ```ts
  // src/components/RHDossiersPremium.tsx (120, 122-123, 141-143)
  { label: cert ? 'ANFO certifié' : 'ANFO', value: `${fmtNum(anfo, 1)} kg`, note: met > 0 ? `${toFixedFr(anfo / met, 2)} kg/m${cert ? ` · déclaré ${fmtNum(mi.anfo, 1)} kg` : ''}` : undefined },
  ...
  { label: cert ? 'Tovex certifié' : 'Tovex', value: `${fmtNum(tov, 2)} kg`, note: met > 0 ? `${toFixedFr(tov / met, 2)} kg/m` : undefined },
  { label: cert ? 'Amorces certifiées' : 'Amorces', value: fmtNum(amo, 0), note: mi.rounds + mi.vr > 0 ? `${toFixedFr(amo / (mi.rounds + mi.vr), 1)} par volée...` : undefined },
  // Pour aide (141) : aucune mention `déclaré` même quand amet > 0.
  ```
- **Scénario chiffré :**
  1. Si un mineur a foré uniquement sur un chantier mesuré à `0 m réellement mesuré` (`metersCert = 0`, `met = 0`) tout en ayant `50 kg` d'ANFO déclaré (`55 kg` certifiés à `× 1,1`), la garde `met > 0` supprime totalement la note `déclaré 50,0 kg` de la tuile « ANFO certifié ». Les tuiles Tovex/Amorces (mineur et aide) et ANFO (aide) n'affichent jamais le déclaré.
  2. Dans `EspaceDT`, le bloc **Classements RH** (`RhPodium` via `useLeaderboards`) classe et affiche les mineurs, aide-mineurs et chefs uniquement sur le **déclaré**, sans indicateur de base et sans option certifiée. Cliquer sur un agent ouvre le **Dossier RH**, qui en mode « Certifié » recalcule les mètres, taux et rangs (`rankInRole(team, role, matricule, true)`) sur le certifié : le 1er du Podium dans l'Espace DT peut ne plus être 1er dans le Dossier RH certifié.
- **Impact :** Écart de rang et de chiffres possible entre le Podium de l'Espace DT et le Dossier RH certifié sans avertissement visuel.

---

### RISQUE

#### RISQUE-1 — Bouton de saisie actif pendant le chargement d'un attachement signé et écrasement complet via `setDoc`
- **Fichiers et lignes :**
  - `src/components/dt/AttachementsView.tsx` : lignes 126, 209–218, 230
  - `src/pages/EspaceDT.tsx` : lignes 494–514, 1142–1183, 1221–1241
- **Code exact :**
  ```tsx
  // src/components/dt/AttachementsView.tsx (126, 209-218)
  const locked = !!p.att?.valide;
  ...
  {locked ? (
    <span>...Mois signé · verrouillé</span>
  ) : (
    <button type="button" className={GOLD_SOLID} onClick={p.onOpenSaisie}>
      <Ruler className="w-3.5 h-3.5" />{p.att ? 'Modifier les métrages et la consommation' : 'Saisir les métrages et la consommation'}
    </button>
  )}
  ```
  ```ts
  // src/pages/EspaceDT.tsx (495-496, 1221)
  setLoadingAttachement(true);
  setCurrentAttachement(null);
  ...
  await setDoc(doc(db, 'attachements', docId), { ... });
  ```
- **Scénario :** Au changement de `selectedMois`, `currentAttachement` est réinitialisé à `null` avant la réponse de `onSnapshot`. Le bouton « Saisir les métrages et la consommation » se trouve hors du bloc `{p.loading ? ...}` et reste cliquable pendant le chargement : un clic rapide sur un mois déjà signé ouvre une modale vide (tout en échouant au `setDoc` côté Firestore si le mois est verrouillé). Par ailleurs, `saveAttachement` utilise `setDoc` sans `{ merge: true }` en recopiant `historiqueSignatures` depuis l'état React local `currentAttachement` : si l'enregistrement survenait avant résolution complète du snapshot sur un document existant non signé (`valide: false`), l'historique ou d'autres champs existants seraient écrasés.
- **Impact :** Comportement fragile en latence réseau lors du changement de mois.

---

#### RISQUE-2 — Règles Firestore sur `attachements` : création non bornée et contrôle de longueur seul sur `historiqueSignatures` lors du déverrouillage
- **Fichiers et lignes :** `firestore.rules` : lignes 322–343.
- **Code exact :**
  ```
  // firestore.rules (322-343)
  match /attachements/{attachementId} {
    allow read: if hasRole(['admin', 'direction']);
    allow create: if hasRole(['admin', 'direction']);
    allow update: if hasRole(['admin', 'direction']) && (
      resource.data.get('valide', false) != true
      || (
        request.resource.data.get('valide', false) == false
        && request.resource.data.get('motifAnnulation', '') is string
        && request.resource.data.get('motifAnnulation', '').size() >= 5
        && request.resource.data.get('motifAnnulation', '').matches('.*\\S.*')
        && request.resource.data.get('historiqueSignatures', []) is list
        && request.resource.data.get('historiqueSignatures', []).size() >= resource.data.get('historiqueSignatures', []).size()
        && request.resource.data.diff(resource.data).affectedKeys()
             .hasOnly(['valide', 'validePar', 'dateValidation', 'motifAnnulation', 'annulePar', 'dateAnnulation', 'historiqueSignatures'])
      )
    );
    allow delete: if hasRole(['admin']) && resource.data.get('valide', false) != true;
  }
  ```
- **Analyse :**
  - Le verrouillage fonctionnel est solide (les rôles terrain n'ont aucun accès en lecture ni en écriture ; un document avec `valide == true` bloque toute modification des métrages/consommation et toute suppression, y compris pour `admin`).
  - Toutefois, en cas de requête directe hors interface par un compte `admin` ou `direction` (rôles de confiance), `allow create` ne bloque pas la création directe d'un document déjà `valide: true` avec un `historiqueSignatures` vide, et lors du déverrouillage d'un document signé, la règle `size() >= resource.data.get('historiqueSignatures', []).size()` ne garantit pas que les entrées antérieures de `historiqueSignatures` soient conservées à l'identique (une écriture API pourrait remplacer un ancien élément tout en conservant une taille supérieure ou égale).
- **Impact :** Piste d'audit `historiqueSignatures` non strictement append-only au niveau des règles serveur.

---

#### RISQUE-3 — Modale « Vérification avant enregistrement » : Bure non regroupé et cumul précédent non visible dans le récapitulatif sectoriel
- **Fichiers et lignes :** `src/components/dt/AttachementsView.tsx` : lignes 156–173, 529–545.
- **Code exact :**
  ```ts
  // src/components/dt/AttachementsView.tsx (160-169)
  p.saisieData.forEach((c) => {
    const l = saisieLine(c);
    if (l.dec <= 0 && !l.measured) return;
    const key = c.secteur || 'Secteur non renseigné';
    const e = bySec.get(key) || { declared: 0, certified: 0, provisional: 0 };
    e.declared += l.dec;
    e.certified += l.certified;
    if (!l.measured) e.provisional += l.dec;
    bySec.set(key, e);
    if (l.alert) alerts++;
  });
  ```
- **Scénario chiffré :**
  1. Le Bure Imiter Est apparaît comme une ligne séparée dans le tableau de prévisualisation avant enregistrement alors que tout le reste de la plateforme (y compris le Dossier RH et l'onglet Explosifs) le fusionne dans `Imiter Est`.
  2. Pour un chantier ayant `0 m` déclaré ce mois mais `30 m` provisoires du mois précédent et mesuré `27 m` en cumul (`l.dec = 0`, `l.certified = 0`, `l.measured = true`), la condition `if (l.dec <= 0 && !l.measured)` ne l'exclut pas et la prévisualisation affiche une contribution nulle (`0,0 m / 0,0 m / —`) sans signaler l'impact de régularisation de `27 m` (`−3 m`) sur le mois antérieur. De plus, les mètres sur lignes sans chantier reconnu (`unassigned`) ne figurent pas dans cette prévisualisation.
- **Impact :** Prévisualisation partielle de l'effet réel d'une saisie cumulée et présentation sectorielle différente du reste de l'application.

---

#### RISQUE-4 — KPI Excel « Mètres forés » incomplet si une ligne n'a pas de matricule mineur, et libellé « mensuel » sur des exports non mensuels
- **Fichiers et lignes :**
  - `src/lib/rhExcelData.ts` : lignes 300–308
  - `src/components/RHDossiersPremium.tsx` : lignes 382, 419–425
  - `src/lib/rhExcelBuild.ts` : ligne 64
- **Code exact :**
  ```ts
  // src/lib/rhExcelData.ts (300-308)
  const totalMeters = people.reduce((t, s) => t + s.mineur.meters, 0);
  const totalMetersCert = people.reduce((t, s) => t + s.mineur.metersCert, 0);
  const kpis = [
    { label: 'Effectif actif', value: String(activePeople) },
    { label: 'Postes travaillés', value: String(totalPostes) },
    { label: 'Mètres forés (déclarés)', value: `${r1(totalMeters)} m` },
    ...(hasCert ? [{ label: 'Mètres forés (certifiés)', value: `${r1(totalMetersCert)} m` }] : []),
  ];
  ```
- **Scénario :**
  1. Si un registre scellé comporte une ligne de forage avec `realMeterage > 0` sans `minerMatricule` renseigné, ces mètres comptent dans `EspaceDT` (`certSummary.declared` / `certified`) et dans les totaux des Chefs (`s.chef.meters`), mais sont absents du KPI `Mètres forés` de la feuille `Vue d'ensemble` du classeur Excel (somme de `s.mineur` uniquement).
  2. Depuis `AnalyseDashboard` en vue quotidienne (« Quotidien ») ou lorsque le périmètre sélectionné dans `RHDossiersPremium` est « Tout l'historique », `exportRhExcel` exporte les données de ce périmètre dans un classeur conçu et titré pour un mois (sommant notamment des mètres provisoires et régularisés sur plusieurs mois sans ventilation mensuelle).
- **Impact :** Écart possible entre le KPI global Excel et celui d'Espace DT en cas de ligne sans matricule mineur, et agrégation multi-mois peu lisible sur un export « Tout l'historique ».

---

#### RISQUE-5 — Limite `limit(60)` sur `historiqueAttachements` dans `EspaceDT.tsx` et champ `secteurs.nbChantiers` imprécis écrit en base
- **Fichiers et lignes :**
  - `src/pages/EspaceDT.tsx` : lignes 575–592, 1201–1208, 1450–1456
  - `src/pages/AnalyseDashboard.tsx` : ligne 289
- **Code exact :**
  ```ts
  // src/pages/EspaceDT.tsx (576-581, 1201-1208)
  const q = query(
    collection(db, 'attachements'),
    where('siteId', '==', 'SMI'),
    orderBy('mois', 'desc'),
    limit(60)
  );
  ...
  saisieData.forEach(c => {
    if (!secteurs[c.secteur]) secteurs[c.secteur] = {
      metrageGeometre: 0, nbChantiers: 0
    };
    secteurs[c.secteur].metrageGeometre += (Number(c.metrageGeometre) || 0);
    secteurs[c.secteur].nbChantiers++;
  });
  ```
- **Analyse :**
  1. `EspaceDT` charge au maximum 60 mois d'attachements (5 ans), alors qu'`AnalyseDashboard` (ligne 289) charge toute la collection sans `limit`. Au-delà de 60 mois d'historique, `allAttachements` dans `EspaceDT` perdrait les mois les plus anciens (limitant la chaîne ou la comparaison inter-mois dans `EspaceDT` alors que le Dossier RH continuerait à les lire).
  2. Dans `saveAttachement`, `secteurs[sec].nbChantiers` compte tous les chantiers du formulaire (y compris les chantiers non mesurés à `null` et les mesures reportées), et crée une clé `""` si un chantier a un secteur vide. Aucun écran ne lit aujourd'hui `att.secteurs`, mais la donnée stockée est trompeuse si elle venait à être exploitée.
- **Impact :** Divergence potentielle au-delà de 5 ans d'historique et métadonnée `secteurs` inexacte dans Firestore.

---

#### RISQUE-6 — Hypothèse de cohérence sur `volee_ratee: true` entre `rowReal` et les moteurs de certification / RH
- **Fichiers et lignes :**
  - `src/lib/chantierProgress.ts` (`rowReal`, lignes 131–136)
  - `src/lib/rhDossier.ts` (lignes 248–250, 287–288, 398)
  - `src/lib/certification.ts` (lignes 120, 414, 427)
  - `src/lib/theoreticalAnfo.ts` (ligne 17)
  - `src/pages/Production.tsx` (lignes 2254–2263)
- **Code exact :**
  ```ts
  // src/lib/chantierProgress.ts (131-136)
  const isRatee = reel.volee_ratee === true;
  const meters = isRatee ? 0 : rawMeters;
  const rounds = (isRatee || rawMeters <= 0) ? 0 : ...;

  // src/lib/rhDossier.ts (248-250, 287-288) & src/lib/certification.ts (414, 427)
  const meters = num(r.realMeterage);
  const rounds = num(r.realRounds);
  const vr = r.volee_ratee === true;
  ...
  mi.meters += meters; mi.rounds += rounds;
  if (vr) mi.vr++;
  ```
- **Analyse :** Lors d'une saisie normale dans `Production.tsx` (lignes 2254–2263), marquer une volée ratée force `realMeterage = 0`, `realRounds = 0`, `anfo = 0`, `tovex = 0`, `amorces = 0`. En revanche, si un ancien document ou une correction manuelle en base comportait simultanément `volee_ratee: true` et `realRounds: 1` (ou `realMeterage > 0`), `rowReal` les forcerait à `0` tandis que `certification.ts` et `rhDossier.ts` les additionneraient tout en incrémentant `mi.vr` (portant `rounds + vr` à `2` pour une même volée et masquant les mètres sous le libellé `'Volée ratée'` du journal RH).
- **Impact :** Vulnérabilité latente à des documents mal formés ou anciens contenant à la fois `volee_ratee: true` et des valeurs numériques non nulles.

---

### QUESTION

#### QUESTION-1 — Couverture des seuils de tolérance distincts entre « Attachements » (±10 % / +15 %), « Certification » (`× 0,5` à `× 1,5`) et « Explosifs » (±20 %)
- **Fichiers et lignes :** `src/pages/EspaceDT.tsx` (lignes 678–701), `src/lib/certification.ts` (lignes 40–44), `src/lib/explosifsDeviation.ts` (ligne 13).
- **Constat :** Sur la même page `AttachementsView` (`EspaceDT.tsx`), le bloc de rapprochement qualifie un chantier de `Gonflage` au-delà de `+15 %` d'écart (`k ≈ 0,87`), tandis que l'avertissement de saisie `isCertAlert` ne se déclenche qu'en deçà de `k < 0,5` ou au-delà de `k > 1,5`, et que les écarts ANFO utilisent `±20 %` (`EXPLOSIFS_ECART_TOLERANCE_PCT`). Faut-il conserver ces trois échelles métier distinctes (contrôle terrain à 10/15 %, garde-fou de faute de frappe à 0,5/1,5, tolérance ANFO paramétrable) ou documenter explicitement cette distinction dans l'interface ?

---

## 3. Tableau récapitulatif des constatations par sévérité

| Sévérité | Nombre | Références |
|---|---:|---|
| **FAUX** | **0** | — |
| **RÉGRESSION** | **0** | — |
| **TROMPEUR** | **6** | TROMPEUR-1, TROMPEUR-2, TROMPEUR-3, TROMPEUR-4, TROMPEUR-5, TROMPEUR-6 |
| **RISQUE** | **6** | RISQUE-1, RISQUE-2, RISQUE-3, RISQUE-4, RISQUE-5, RISQUE-6 |
| **QUESTION** | **1** | QUESTION-1 |
| **Total** | **13** | — |

---

## 4. Tableau de cohérence inter-écrans

| Donnée / Indicateur | Espace DT · Attachements | Espace DT · Vue d'ensemble | Espace DT · Suivi Explosifs | Espace DT · PDF mensuel | Espace DT · Comparaison | Espace DT · Podium RH | Dossier RH · Écran & PDF | Dossier RH · Excel |
|---|---|---|---|---|---|---|---|---|
| **Mètres déclarés du mois (période clôture)** | `certSummary.declared` (toutes lignes scellées, avec `unassigned`) ; `totals.declare` (chantiers mesurés, avec cumul) | Synthèse secteurs (`monthAlignedDays`) | `expStats.monthlyMeterage` (déclaré) ; bas de page en certifié si bascule | `Métrage Plateforme` (total mois) ; `attRowsPdf` (avec cumul) | `declaredMeters` (total mois) ; `gap` sur mesurés avec cumul | Total déclaré des mineurs/aides/chefs | Mode Déclaré (identique) | Colonnes `Mètres déclarés` / `Forage déclaré` |
| **Mètres certifiés géomètre (`dec × k`)** | Affichés par chantier et en synthèse (`certSummary.certified`, `provisional`) | Non affichés | Affichés uniquement dans le bloc du bas en mode « Consommation certifiée » | **Absents** (seul `totalMetrageGeometre` affiché, sans `k` ni `certified`) | Non affichés (uniquement `Géomètre` brut) | **Absents** (podium toujours en déclaré) | Mode Certifié (`metersCert`, `m18Cert`, `m24Cert`) | Colonnes `Mètres certifiés` / `Forage certifié` |
| **Mètres provisoires (chantiers non mesurés)** | Signalés globalement et par ligne (`provisoire`, `reportée`, `régularisé`) | Chantiers en attente non alertés | Gardés au déclaré dans `metersCert` | **Statuts `reportée` et `cumulPrecedent` non détaillés** | Neutre (mesurés seulement) | Non applicable (déclaré) | Signalés pour **Mineur/Aide**, **absents pour Chef** | Colonne `dont provisoires` pour **Mineur/Aide**, **absente pour Chef** |
| **Consommation réelle ANFO / Tovex / Amorces** | Saisie et corrections `k` par produit, séparées | Non affichées (ANFO déclaré vs théorique) | Haut : **déclaré seul** ; Bas : **certifié si activé** (mais bouton visible même si `consoReelle` vide) | **Absente** (explosifs déclarés uniquement) | ANFO déclaré uniquement | Non applicable | Mode Certifié (sans mention si `consoReelle` absent ; rappel déclaré manquant sur Tovex/Amorces/Aide) | Colonnes `ANFO/Tovex/Amorces cert.` (même si `consoReelle` absent) |
| **ANFO théorique du gabarit** | Non affiché | Carte ANFO (`knownAnfo / theorique`) | Jauge et par secteur (gabarit connu uniquement) | Tableau `Explosifs du mois` + note | Non affiché | Non applicable | Tuile `Écart au théorique` (`theo > 0`) | Colonne `Écart théo. (%)` sur feuille `Mineurs` |
| **Secteur Bure Imiter Est** | Ligne chantier avec secteur du chantier (mais **séparé dans la modale de prévisualisation**) | Compté dans `Imiter Est` + Focus Bure dédié | Compté dans `Imiter Est` | Compté dans `Imiter Est` | Global mine | Compté dans `Imiter Est` | Compté dans `Imiter Est` | Compté dans `Imiter Est` |
| **Classement / Rangs** | Chantiers triés par gonflage décroissant | Podium en déclaré | Mineurs/Aides classés par `\|écart ANFO théo.\|` | — | — | Podium en **déclaré** | `rankInRole` suit la base active (Déclaré ou **Certifié**) | Trié selon `hasCert` (Déclaré ou **Certifié**) |

---

## 5. Points vérifiés et conformes

1. **Formules de certification des mètres (`src/lib/certification.ts`) :**
   - Calcul exact sans arrondi intermédiaire : `k = geo / (dec + prev)` puis `certified = dec × k`.
   - Chaîne des mois provisoires bornée à `MAX_CHAIN = 12` et strictement limitée aux attachements portant `certVersion` ; arrêt net sur mois manquant, ancien attachement ou mois déjà mesuré (`isMeasuredAttRow`).
   - Prise en compte des chantiers à `0 m` déclaré entre deux mois (ex. octobre 30 m → novembre 0 m → décembre 40 m) dans `provisionalFromPreviousMonth` et `carriedProvisional`.
   - Régularisation portée en mention informative sur le mois provisoire d'origine sans modification rétroactive de ses scores déjà payés.
   - Distinction exacte entre case vide (`absent` → provisoire), `0 m` + `mesureReportee: true` (`reportee` → provisoire), `0 m` + `mesureReportee: false` avec `certVersion` (`zero` → `k = 0`), ancien `0 m` sans `certVersion` (`a_confirmer` → provisoire), `geo > 0` sans déclaré (`sans_declaration` → non attribué à aucun agent), et lignes sans chantier reconnu (`unassigned` → gardées au déclaré).
2. **Explosifs séparés (`src/lib/certification.ts`, `src/lib/theoreticalAnfo.ts`, `src/lib/rhDossier.ts`) :**
   - `ANFO`, `Tovex` et `amorces` disposent chacun de leur facteur `k = real / declared`, jamais additionnés.
   - Les volées (`rounds`) ne sont jamais multipliées par un coefficient de correction.
   - `theoreticalAnfoOfRow` retourne `null` dès que le gabarit est inconnu (aucun gabarit deviné), compte 1 volée sur une volée ratée sans volée comptée, et reste identique entre `EspaceDT` et `RHDossiersPremium`.
   - Alertes non bloquantes `isCertAlert` (`< 0,5` ou `> 1,5`) et `isConsoAlert` (`=== 0`, `< 0,5` ou `> 1,5`) bien affichées en saisie et en prévisualisation.
3. **Dossier RH et rendements (`src/lib/rhDossier.ts`, `src/components/RHDossiersPremium.tsx`) :**
   - Rendement par barre (`1,8 m` et `2,4 m`) strictement séparé (`m18Cert / r18` et `m24Cert / r24`), volées ratées exclues de la moyenne de rendement (`countsInYieldAverage`).
   - Mineur et aide-mineur reçoivent chacun la ligne entière (déclarée et certifiée).
   - Comparateurs `roleComparator` et `rankInRole` cohérents avec la base affichée (déclaré ou certifié).
   - Journal des postes des chefs (`rhDossier.ts` ligne 418) distingue correctement `0 m`, `100 % provisoire`, `partiellement provisoire` et `100 % certifié`, avec le libellé `Responsable de secteur` sur le Poste 1.
   - Fiche PDF RH (`rhDossierPrint.ts`) reprend exactement les valeurs calculées à l'écran et applique `esc()` contre l'injection HTML.
4. **Saisie numérique et garde-fous `NaN` (`src/components/dt/AttachementsView.tsx`, `src/pages/EspaceDT.tsx`) :**
   - Saisie des métrages géomètres et consommations réelles protégée contre les valeurs négatives et `NaN` (`e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0)`), totaux réduits avec `Number(...) || 0`.
   - Suppression d'un chantier de la base gérée proprement à la réouverture (`openSaisie` lignes 1171–1181 conserve les lignes historiques de l'attachement).
   - Rappel des chantiers provisoires antérieurs (`prevPendingIds`, `prevPendingLabel` dans `EspaceDT.tsx` lignes 1269–1276) exclut correctement les chantiers déjà mesurés à `0`, certifiés, sans déclaration ou repris en cumul.
5. **Verrouillage, audit et sécurité (`firestore.rules`, `src/pages/EspaceDT.tsx`, `src/pages/AnalyseDashboard.tsx`) :**
   - Seuls les registres scellés (`isSealedRegister`) alimentent la certification, les explosifs et le Dossier RH ; les registres scellés ne sont jamais modifiés par la couche certification.
   - Accès à `attachements` restreint aux seuls rôles `admin` et `direction` dans `firestore.rules` (lignes 322–343), avec repli gracieux en erreur de permission dans `AnalyseDashboard.tsx` (lignes 289–291).
   - Un mois signé (`valide: true`) bloque toute écriture des métrages/consommation et toute suppression côté client et côté Firestore ; l'annulation de signature exige un motif non blanc d'au moins 5 caractères (`motifAnnulation`) et journalise la trace dans `historiqueSignatures` et `audit_logs`.
   - Aucune fuite de chemin d'écriture parallèle : les deux seules écritures sur `attachements` dans toute l'application se trouvent dans `EspaceDT.tsx` (`saveAttachement` ligne 1221 et `writeAttachementSignature` ligne 1398).
