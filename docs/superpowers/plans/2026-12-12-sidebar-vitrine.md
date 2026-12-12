# Barre latérale « vitrine » du Bure — plan de réalisation

> **Pour les agents :** exécuter tâche par tâche (superpowers:executing-plans). Cases à cocher `- [ ]`.

**But :** la barre latérale devient une colonne photo sombre (Bure vu de l'intérieur), identique jour/nuit, avec la cage visible sous le logo (« vitrine ») et des libellés toujours lisibles.

**Architecture :** une couche photo (`<img>` WebP positionnée en pixels) + un voile (dégradé en pixels) dans `<aside>` ; les couleurs des libellés passent de l'encre foncée/cyan au blanc/or. La barre porte `bg-[#0b0a08]` : la couche nuit en fait un îlot (rendu identique au jour).

**Pile :** React 19 + TypeScript + Tailwind v4 (classes), Vite. Vérification par robots Playwright (contraste aux pixels, contraste classique, captures).

**Spec :** `docs/superpowers/specs/2026-12-12-sidebar-photo-design.md`

## Contraintes globales
- Photo : `bure_v1.jpg` 756 × 1344 fournie par Yaya, gardée telle quelle (pas de 4K), convertie en WebP.
- Cadrage validé « 2 · Vitrine » : photo large de 683 px, centrée, haut à −69 px ; bloc logo ouvert avec 150 px sous la plaque ; « DIRECTION » ≈ 294 px du haut sur un écran de 900 px.
- Lisibilité : libellés ≥ 4,5:1 sur le pixel le plus défavorable (mesuré ≥ 9,2:1 à l'essai).
- Toujours écrire « Hydromines ».
- Livraison : seulement les fichiers modifiés depuis l'état du zip mode nuit appliqué (`/tmp/code/base_nuit`).

## Points à surveiller (non couverts par un test dédié)
- Barre réduite (72 px) : icônes blanches au-dessus de la zone claire de la vitrine → voile plus fort quand la barre est réduite.
- Tiroir mobile : même rendu, bouton Jour/Nuit lisible sur fond sombre.
- `<aside>` de la page Chantiers : la règle nuit qui la concerne ne doit pas changer.
- Alerte « Explications » (fond rose clair) illisible sur fond sombre → fond rouge translucide.
- Info-bulle de la barre réduite : garder un fort contraste.

---

### Tâche 1 : photo, voile et plaque du logo
**Fichiers :** créer `src/assets/images/sidebar-bure.webp` ; modifier `src/components/Layout.tsx`.
- [ ] Convertir `bure_v1.jpg` en WebP (qualité 82).
- [ ] Remplacer la couche `sidebarGoldVeil` par `<img>` (largeur 683 px, `top: -69px`, centrée, `max-w-none`) + voile : ouvert = `rgba(8,7,6,.15) 0px, .10 90px, .18 198px, .70 270px, .86 342px, .88 675px, .70 100%` ; réduit = `.30 0px, .82 70px, .88 100%`.
- [ ] `<aside>` : `bg-[#0b0a08]`, bord `#E2C675` 35 %, ombre `4px 0 22px rgba(0,0,0,.35)`, classe `sidebar-photo`.
- [ ] Bloc logo : ouvert `pb-[150px]` sans filet ; plaque ivoire `#FFFCF1`, bord `#E2C675`, logo 92 px ; réduit : plaque compacte, logo 36 px.
- [ ] Vérifier : capture ouverte/réduite, « DIRECTION » ≈ 294 px.

### Tâche 2 : couleurs des libellés et des états
**Fichiers :** `src/components/Layout.tsx`, `src/components/ThemeToggle.tsx`.
- [ ] Catégories : texte `#E9C978` gras, pastille or, filets or 30 %.
- [ ] Pages : blanc 90 %, survol blanc 8 % ; page active : dégradé or + barre or (indicateur animé passe du cyan à l'or) ; Espace DT : couronne et point en or.
- [ ] Alerte Explications : `bg-red-500/15` au lieu de `bg-red-50/60`.
- [ ] Bas de barre (« Réduire ») et bouton Jour/Nuit mobile : blanc translucide ; info-bulle : bord et point or.
- [ ] Vérifier : robot aux pixels sur tous les libellés (ouvert, jour et nuit) ≥ 4,5:1.

### Tâche 3 : mode nuit
**Fichiers :** `src/theme/night.css`.
- [ ] Limiter les deux règles `html.dark aside …` à `aside:not(.sidebar-photo)` (l'aside de Chantiers garde son traitement).
- [ ] Vérifier : barre identique jour/nuit (comparaison de captures) ; robot de contraste nuit sur Chantiers = inchangé.

### Tâche 4 : vérification finale et livraison
- [ ] `npx tsc --noEmit` = 0 erreur ; `npx vite build` réussi.
- [ ] Captures : ouvert/réduit × jour/nuit, tiroir mobile.
- [ ] Zip des fichiers modifiés depuis `base_nuit`, testé sur une copie (identique + compile).
