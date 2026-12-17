# Arbres – références et rendus

Ce dossier regroupe, pour chaque type d'arbre modélisé dans Blender, une image de
référence (si elle existe) et les rendus générés du modèle.

## Convention

- `<nom>/reference/` : image d'inspiration fournie par le développeur.
  Les images fournies sont des **limites hautes**, plus réalistes que le rendu
  cible du jeu. Le niveau de réalisme à atteindre est celui de `basic_tree`.
- `<nom>/renders/` : rendus du modèle du jeu (esquisse, 4 azimuts, gros plans,
  comparaisons avant/après, vue en jeu).

## Types d'arbres

| Dossier | Rôle en jeu | Hauteur | État |
| --- | --- | --- | --- |
| `basic_tree` | Feuillu rond, arbre de référence (clairières, entrée) | 7,48 m | Livré |
| `sparse_tree` | Feuillu irrégulier, plus épars et asymétrique, feuillage un peu plus clair/jaune | 7,24 m | Livré |
| `slender_conifer` | Pin élancé à branches étagées, pentes et arrière-plans montagneux | ~9,6 m (aiguilles comprises) | Livré |
| `ancient_tree` | Arbre ancien et tortueux, tronc noueux, écorce dédiée grise/claire | ~10,6 m | Livré |
| `weeping_willow` | Saule pleureur penché, arbre-repère au bord du chemin | ≈ 9,7 m | Livré |
| `cliff_pine` | Pin en balcon penché, flancs de colline | ≈ 7,6 m | Livré |
| `ginkgo` | Ginkgo doré en colonne, approche du temple | ≈ 11,6 m | Livré |
| `blossom_tree` | Arbre en fleurs (prunier sauvage), prairie du carrefour et départ du chemin | ≈ 6,3 m | Livré |

Comparaison des 8 modèles finaux à la même échelle (rendus des GLB livrés) :
`00_comparaison_finale.png`.

En jeu, seuls ces 8 modèles Blender servent d'arbres : les anciens arbres procéduraux
low-poly (variantes de la vallée et forêt des collines extérieures) ont été retirés.

## Contenu actuel

- `basic_tree/renders/` : planches avant/après du premier arbre (01 à 09).
  « AVANT » = ancien arbre procédural, « APRÈS » = modèle Blender `basic_tree`.
- `sparse_tree/renders/` :
  - `01_esquisse_comparaison.png`, `02_esquisse_azimuts.png` : esquisse validée
    (volumes seuls, avec `basic_tree` à la même échelle).
  - `03_azimuts.png` : modèle final, 4 azimuts.
  - `04_gros_plans.png` : couronne, pied du tronc, cartes de feuilles, dessous.
  - `05_avant_apres.png` : arbre procédural de l'emplacement (avant) contre
    `sparse_tree` (après), face au soleil et de profil.
  - Modèle : 2 214 triangles, GLB 1,69 Mo, hauteur 7,24 m, 15 masses de feuillage.
- `slender_conifer/reference/pin_etage_reference.webp` : pin étagé fourni le
  16 décembre 2026 (limite haute, trop réaliste).
- `slender_conifer/renders/` :
  - `01_esquisse_avant_apres.png`, `02_esquisse_azimuts.png`,
    `03_esquisse_echelle.png` : esquisse initiale (volumes seuls, couleurs
    plates, 5 étages symétriques, hauteur 9,52 m). Hauteur validée ; ajustements
    demandés ensuite : étages moins symétriques et vraies aiguilles de pin.
  - `04_azimuts.png` : modèle final, 4 azimuts.
  - `05_gros_plans.png` : couronne, aiguillées d'une galette, pied du tronc,
    sommet.
  - `06_avant_apres.png` : pin procédural à cônes (avant) contre
    `slender_conifer` (après), face au soleil et de profil.
  - `07_echelle.png` : `basic_tree`, pin procédural et `slender_conifer` à
    caméra égale.
  - Modèle : 5 550 triangles (écorce 2 338, cœurs 1 200, cartes 2 012), GLB
    1,82 Mo, hauteur ≈ 9,7 m aiguilles comprises, envergure ≈ 6,6 m, tronc nu
    sous ≈ 3,4 m avec 5 chicots, 17 branches à des hauteurs et azimuts tous
    différents, 61 masses de feuillage (cœurs aplatis + cartes d'aiguillées),
    16 emplacements en jeu (clairières, bords du chemin, pentes et flancs).
- `ancient_tree/reference/arbre_ancien_tortueux_reference.webp` : arbre ancien
  tortueux (illustration peinte) fourni le 16 décembre 2026 (limite haute, trop
  réaliste).
- `ancient_tree/renders/` :
  - `01_esquisse_avant_apres.png`, `02_esquisse_azimuts.png`,
    `03_esquisse_echelle.png` : esquisse initiale (volumes seuls, couleurs
    plates, 10,31 m). Ajustements demandés ensuite : tronc plus large vers le
    sol et plus tordu, branches nues près de la base, mousse au pied des
    racines, écorce dédiée grise/claire.
  - `04_azimuts.png` : modèle final, 4 azimuts.
  - `05_gros_plans.png` : couronne, tronc tordu et nœuds, racines et mousse,
    branche nue basse.
  - `06_avant_apres.png` : arbre rond procédural du jeu, variante 2 qui occupait
    l'emplacement d'origine (avant) contre `ancient_tree` (après), face au soleil
    et de profil.
  - `07_echelle.png` : `basic_tree`, arbre rond procédural et `ancient_tree` à
    caméra égale.
  - `08_placement.png` : `ancient_tree` posé sur le terrain du jeu à (4, -21) :
    vue depuis le chemin en approche du temple, et gros plan du pied (racines et
    mousse au sol).
  - Modèle : 6 602 triangles (écorce 3 990, cœurs 860, cartes 1 752), GLB
    2,07 Mo, hauteur ≈ 10,6 m, envergure ≈ 9,5 m ; tronc torsadé en zigzag
    (virages amples et rapprochés dans les 4 premiers mètres, 0,80 m de rayon
    au pied, évasement en grosses racines qui tournent avec la hauteur),
    7 racines-charpentières en S, 7 nœuds, 8 branches maîtresses, 4 branches
    nues basses et 3 branches mortes hautes, mousse et petites plantes au pied,
    écorce dédiée grise/claire (veines torsadées, crevasses profondes, normal
    map dédiée), 1 emplacement en jeu ((4, -21), arbre-repère unique à l'est du
    chemin sur le terrain le plus plat trouvé près du chemin : écart ≤ 0,2 m sur
    2,5 m, pour que racines et mousse restent au sol), collisionneur élargi à
    1,05 m de rayon pour couvrir le pied évasé (jusqu'à ≈ 1,34 m au sol).
- `weeping_willow/renders/` :
  - `01_azimuts.png` : modèle final, 4 azimuts.
  - `02_gros_plans.png` : couronne en ombrelle, tronc penché, pied et racines,
    rideau de feuilles retombantes.
  - `03_echelle.png` : `basic_tree`, `ancient_tree` et le saule à caméra égale.
  - Modèle : 6 281 triangles (écorce 2 115, cœurs 2 840, cartes 1 326), GLB
    2,14 Mo, hauteur ≈ 9,7 m, envergure ≈ 9,3 m ; tronc penché vers l'est
    (≈ 29°), couronne en ombrelle, rideaux de feuillage retombants, écorce
    brun-gris à sillons + normal map, feuilles étroites vert jaune pâle ;
    1 emplacement en jeu à (5, -14), penché vers le chemin et légèrement vers le
    sud (yaw fixe 3,7 rad) pour dégager l'arbre ancien voisin, collisionneur
    0,85 m de rayon / 1,6 m de demi-hauteur.
- `cliff_pine/renders/` :
  - `01_azimuts.png` : modèle final, 4 azimuts.
  - `02_gros_plans.png` : galettes de la couronne, tronc penché et racines,
    aiguillées, branche morte et sommet.
  - `03_echelle.png` : `basic_tree`, `ancient_tree` et le pin à caméra égale.
  - Modèle : 6 243 triangles (écorce 2 229, cœurs 1 680, cartes 2 334), GLB
    1,87 Mo, hauteur ≈ 7,6 m, envergure ≈ 10,3 m ; tronc penché, 11 bras
    tendus portant des galettes plates étagées, branche morte au sommet,
    écorce brun-rouge/gris en écailles + normal map, aiguilles vert sombre
    bleuté ; 2 emplacements sur le flanc est ((34, 26) et (32, -8)), penchés
    vers le bas de la pente (yaw fixe -1,22 et -1,97 rad), collisionneur
    0,85 m / 1,5 m.
- `ginkgo/renders/` :
  - `01_azimuts.png` : modèle final, 4 azimuts.
  - `02_gros_plans.png` : couronne dorée, tronc et pied, feuilles en éventail,
    sommet.
  - `03_echelle.png` : `basic_tree`, `ancient_tree` et le ginkgo à caméra égale.
  - Modèle : 8 101 triangles (écorce 3 465, cœurs 1 640, cartes 2 996), GLB
    1,94 Mo, hauteur ≈ 11,6 m, envergure ≈ 4,9 m ; tronc droit, 27 branches
    montantes en 8 étages, atlas de feuilles en éventail bilobées, écorce
    gris-brun à fissures verticales + normal map ; 2 emplacements de part et
    d'autre du chemin vers le temple ((10, -26) et (-6, -27)), collisionneur
    0,60 m / 2,0 m.
- `blossom_tree/renders/` :
  - `01_azimuts.png` : modèle final, 4 azimuts.
  - `02_gros_plans.png` : couronne en fleurs, tronc tordu et racines, fleurs
    de près, rameaux nus et sommet.
  - `03_echelle.png` : `basic_tree`, `ancient_tree` et l'arbre en fleurs à
    caméra égale.
  - Modèle : 3 695 triangles (écorce 1 799, cœurs 580, cartes 1 316), GLB
    1,89 Mo, hauteur ≈ 6,3 m, envergure ≈ 7,0 m ; tronc sombre tordu, 6 branches
    basses, 20 nuages de fleurs à 5 pétales rose pâle à blanc, pousses vert
    tendre, 2 rameaux nus, écorce brun très foncé + normal map ; 2 emplacements
    en terrain ouvert, hors des bosquets de bambou et à l'écart des autres arbres
    ((5, 10) dans la prairie à l'est du chemin près du carrefour du sentier, et
    (0, 39) au départ du chemin derrière le point d'apparition), collisionneur
    0,55 m / 1,4 m.

## Esquisses des nouveaux types (validées, modèles finaux livrés)

Quatre types proposés le 17 décembre 2026 pour accentuer la variété, puis
modélisés en modèles finaux (voir les dossiers ci-dessus).
Les planches d'esquisse (volumes seuls, couleurs plates) sont conservées ici.

- `esquisses/00_comparaison.png` : les 4 esquisses et `basic_tree` à la même
  échelle et dans la même orientation.
- `esquisses/01` et `02` : saule pleureur penché (tronc courbé vers l'est,
  couronne en ombrelle, rideaux de feuillage retombants, vert jaune pâle).
  Hauteur ≈ 9,5 m, envergure ≈ 9,2 m, penché d'environ 29°.
- `esquisses/03` et `04` : pin en balcon (tronc penché, branches en bras tendu,
  galettes de feuillage plates et étagées, vert foncé). Hauteur ≈ 7,4 m,
  envergure ≈ 9,2 m.
- `esquisses/05` et `06` : ginkgo doré (arbre en colonne, étages de coussins
  jaune d'or du bas de la couronne au sommet). Hauteur ≈ 11,6 m, envergure ≈ 4,7 m.
- `esquisses/07` et `08` : arbre en fleurs, prunier sauvage (petit tronc sombre
  et tordu, branches basses en nuages rose pâle, quelques pousses vertes et
  deux rameaux nus). Hauteur ≈ 6,2 m, envergure ≈ 6,5 m.

Chaque paire contient la planche des 4 azimuts et la planche d'échelle
(`basic_tree`, `ancient_tree` et l'esquisse à caméra égale).

Les fichiers `.blend`, textures et `.glb` ne sont pas ici : ils vivent dans
`art/blender/` et `public/assets/models/`.
