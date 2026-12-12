# Barre latérale photo — conception (validée par Yaya le 12/12/2026 : option A)

## Intention
Donner à la barre latérale la même identité que l'entête et les bannières (photo souterraine sombre et chaude, titres or),
avec des noms de pages et de catégories toujours lisibles, en jour comme en nuit.

## Objectifs
- Une photo dédiée : « le Bure vu de l'intérieur » (puits vertical), format vertical.
- Lisibilité garantie : noms de pages en blanc (≥ 7:1), catégories en or (≥ 4,5:1), mesurés sur le pixel le plus clair de la photo.
- Même rendu en jour et en nuit (comme l'entête), barre ouverte (260 px) et réduite (72 px), mobile compris.

## Non-objectifs
- Pas de changement de navigation, d'ordre des pages ou des catégories.
- Pas de retouche des bannières existantes dans ce lot (l'étalonnage des 4 photos froides est un sujet séparé, à valider à part).

## Approches considérées
- **A — colonne photo sombre identique jour/nuit (retenue).** Cadre en L avec l'entête, lisibilité maîtrisée par le voile.
- B — une seule photo en L (photo fixée à l'écran, vue à travers l'entête et la barre) : techniquement possible, mais la page couvre
  l'essentiel de la photo, l'effet ne se voit pas ; rendu presque identique à A. Écartée.
- C — barre claire avec photo pâle : photo presque invisible, décalage avec l'entête sombre. Écartée.

## Conception
- Fond : photo du bure (AVIF + WebP, comme les bannières), cadrée pour que le sujet (cage, guides, lampes) soit en haut, derrière le logo ;
  roche sombre et calme au milieu sous les noms.
- Voile : dégradé vertical sombre (#080706), léger en haut, fort sous les noms ; valeurs fixées par la mesure de contraste.
- Logo : sur une plaque ivoire (#FFFCF1, bord or #E2C675) — sans elle, « Mines · Eau · Environnement » est illisible sur fond sombre.
- Catégories : texte or (#E9C978), numéro dans une pastille or ; filets or translucides.
- Pages : texte et icônes blancs ; survol blanc translucide ; page active surlignée or (barre or à gauche, fond or translucide).
- Bouton « Réduire » et bouton Jour/Nuit (mobile) en blanc translucide.
- Mode nuit : la barre est un îlot (rendu identique au jour), comme les bannières photo.

## Cadrage retenu (Yaya, 12/12/2026 : « 2 · Vitrine »)
- Photo fournie par Yaya (`bure_v1.jpg`, 756 × 1344), gardée telle quelle, sans passage en 4K.
- La cage et ses lampes sont visibles sous la plaque du logo ; le voile reste léger dans cette « vitrine » puis devient fort sous « DIRECTION ».
- Plaque du logo réduite (logo 92 px de large).

## Reste au constructeur
- Valeurs exactes du voile après mesure sur la photo finale (robot aux pixels).
- Taille de la plaque du logo (à ajuster si Yaya la trouve trop présente).
