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
| `basic_tree` | Feuillu courant, prairies et clairières | 7,48 m | Livré |
| `sparse_tree` | Zones ouvertes, transitions et lisières | 7,24 m | Livré |
| `slender_conifer` | Pentes et arrière-plans | ~9,6 m (aiguilles comprises) | Livré |
| `ancient_tree` | Arbre remarquable, près d'un lieu important | ~10,6 m | Livré |
| `weeping_willow` | Bord de l'eau, zones humides | ≈ 9,7 m | Livré |
| `cliff_pine` | Falaises et reliefs montagneux | ≈ 7,6 m | Livré |
| `ginkgo` | Environnement du temple, zones aménagées | ≈ 11,6 m | Livré |
| `blossom_tree` | Quelques points remarquables, près du temple ou d'un chemin | ≈ 6,3 m | Livré |

## Rôles, fréquences et lieux (indication de départ)

La répartition actuelle est une première intégration cohérente, pas une
répartition définitive. Les emplacements ci-dessous valent pour la carte
actuelle : ils peuvent changer selon l'évolution de son terrain, et diffèrent
d'une carte à l'autre.

Les rôles et les fréquences relatives ont été donnés par le développeur le
17 décembre 2026. Ils restent la référence de direction artistique : chaque
type garde son rôle et sa fréquence relative (du plus courant au plus rare),
mais les nombres et les positions exactes sont révisables.

### Principes généraux de placement (toute carte)

- Privilégier la diversité des silhouettes et éviter les répétitions trop
  visibles : pas de groupe du même type, de même taille et de même
  orientation, sauf volonté assumée (les ginkgos du temple).
- Tenir compte de la pente du terrain : les arbres penchés (`cliff_pine`,
  `weeping_willow`) vont sur les pentes et les bords de falaise ; un arbre
  droit ne va pas sur une pente trop forte, un arbre penché ne va pas en
  terrain plat.
- Chemins et zones de passage : ne jamais bloquer le chemin, le sentier ou un
  passage ; garder troncs et branches en retrait.
- Bâtiments et points d'intérêt : respecter les abords, l'approche et la
  visibilité (temple, belvédère, portail, etc.).
- Espaces ouverts et zones boisées : alterner prairies dégagées, lisières et
  bosquets ; ne pas répartir les arbres uniformément.
- Visibilité depuis les positions du joueur : vérifier les vues depuis le point
  de départ, le long du chemin, depuis le belvédère et les points hauts ; les
  arbres cadrent la vue sans la masquer.
- Cohérence avec le relief : pas d'arbre flottant, enfoncé ou posé sur un
  rocher ; le pied du tronc suit le sol.

### Rôles de référence et répartition actuelle

| Type | Rôle (référence) | Fréquence | Emplacement actuel (indication) | Nombre actuel |
| --- | --- | --- | --- | --- |
| `basic_tree` | Feuillu courant, prairies et clairières | très courant | Entrée, carrefour, prairies de l'est, clairières des abords du temple | 22 |
| `sparse_tree` | Zones ouvertes, transitions et lisières | courant | Lisières des bosquets de bambou, zones ouvertes et transitions | 16 |
| `slender_conifer` | Pentes et arrière-plans | très courant sur les reliefs | Pentes et flancs de la vallée (24), collines extérieures en arrière-plan (27) | 24 + 27 |
| `ancient_tree` | Arbre remarquable, près d'un lieu important | exceptionnel (unique) | Approche du temple, à (4, -21) | 1 |
| `weeping_willow` | Bord de l'eau, zones humides | rare, ponctuel | Creux bas et humides près du chemin ; la vallée n'a pas encore de point d'eau | 3 |
| `cliff_pine` | Falaises et reliefs montagneux | ponctuel | Deux buttes de l'est, flanc ouest, falaise nord derrière le temple, bord nord-est | 6 |
| `ginkgo` | Environnement du temple, zones aménagées | réservé au temple | Deux paires sur l'approche, deux paires autour du sanctuaire, échelle 1,0 | 8 |
| `blossom_tree` | Quelques points remarquables, près du temple ou d'un chemin | rare | Départ du chemin, prairie du carrefour, bord du sentier, flanc est du temple | 4 |

Total actuel : 84 arbres dans la vallée et 27 conifères d'arrière-plan en couronne
sur les collines autour de la vallée.

Règles appliquées à la carte actuelle :

- Garder les troncs à distance du chemin (≥ 4 m du centre), du sentier
  (≥ 3 m), du belvédère, de la ligne de vue du belvédère vers le temple, du
  temple et des rochers (y compris les rochers aléatoires).
- Ne pas planter dans les bosquets de bambou ; les lisières reviennent à
  `sparse_tree`.
- Espacer les troncs d'au moins ≈ 5 m (davantage pour les grands arbres :
  ≈ 6,5 m pour `ginkgo`, ≈ 8,5 m pour `weeping_willow`, ≈ 9 m pour
  `cliff_pine`, ≈ 10 m pour `ancient_tree`).
- `ancient_tree` reste unique ; `weeping_willow` ne va que dans un creux humide
  ou au bord d'un point d'eau ; `ginkgo` reste groupé autour du temple en
  rangées régulières ; `blossom_tree` reste peu nombreux, sur des points
  remarquables près d'un chemin ou du temple.
- Les arbres de la couronne d'arrière-plan sont des `slender_conifer` ; ceux
  situés hors zone jouable n'ont pas de collisionneur (les murs de limite
  empêchent le joueur d'y aller).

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
    24 emplacements dans la vallée (pentes, flancs et lisières) et 27 conifères
    d'arrière-plan sur les collines extérieures.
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
    3 emplacements dans les creux bas et humides près du chemin : (-12, 21),
    (8,5, 2,5) et (18, 30), penchés vers l'espace ouvert (yaws fixes -0,25,
    3,1 et 3,6 rad), collisionneur 0,85 m de rayon / 1,6 m de demi-hauteur.
    La vallée n'a pas encore de point d'eau : ces creux marquent les zones
    humides en attendant un plan d'eau.
- `cliff_pine/renders/` :
  - `01_azimuts.png` : modèle final, 4 azimuts.
  - `02_gros_plans.png` : galettes de la couronne, tronc penché et racines,
    aiguillées, branche morte et sommet.
  - `03_echelle.png` : `basic_tree`, `ancient_tree` et le pin à caméra égale.
  - Modèle : 6 243 triangles (écorce 2 229, cœurs 1 680, cartes 2 334), GLB
    1,87 Mo, hauteur ≈ 7,6 m, envergure ≈ 10,3 m ; tronc penché, 11 bras
    tendus portant des galettes plates étagées, branche morte au sommet,
    écorce brun-rouge/gris en écailles + normal map, aiguilles vert sombre
    bleuté ; 6 emplacements : deux buttes de l'est
    ((34, 26) et (32, -8)) et quatre bords de falaise ((-40, -59), (-43, -20),
    (-13, -64) derrière le temple et (42, 38) au bord nord-est), penchés vers le
    bas de la pente (yaws fixes -1,22, -1,97, -0,56, -0,77, -0,72 et 2,78 rad),
    collisionneur 0,85 m / 1,5 m.
- `ginkgo/renders/` :
  - `01_azimuts.png` : modèle final, 4 azimuts.
  - `02_gros_plans.png` : couronne dorée, tronc et pied, feuilles en éventail,
    sommet.
  - `03_echelle.png` : `basic_tree`, `ancient_tree` et le ginkgo à caméra égale.
  - Modèle : 8 101 triangles (écorce 3 465, cœurs 1 640, cartes 2 996), GLB
    1,94 Mo, hauteur ≈ 11,6 m, envergure ≈ 4,9 m ; tronc droit, 27 branches
    montantes en 8 étages, atlas de feuilles en éventail bilobées, écorce
    gris-brun à fissures verticales + normal map ; 8 emplacements autour du
    temple : deux paires sur l'approche ((10, -26), (-6, -27), puis (2,1, -39)
    et (12,9, -39)) et deux paires autour du sanctuaire ((-2,9, -49),
    (20,7, -49), (-2,1, -58) et (19,9, -58)), échelle 1,0 pour des rangées
    régulières, collisionneur 0,60 m / 2,0 m.
- `blossom_tree/renders/` :
  - `01_azimuts.png` : modèle final, 4 azimuts.
  - `02_gros_plans.png` : couronne en fleurs, tronc tordu et racines, fleurs
    de près, rameaux nus et sommet.
  - `03_echelle.png` : `basic_tree`, `ancient_tree` et l'arbre en fleurs à
    caméra égale.
  - Modèle : 3 695 triangles (écorce 1 799, cœurs 580, cartes 1 316), GLB
    1,89 Mo, hauteur ≈ 6,3 m, envergure ≈ 7,0 m ; tronc sombre tordu, 6 branches
    basses, 20 nuages de fleurs à 5 pétales rose pâle à blanc, pousses vert
    tendre, 2 rameaux nus, écorce brun très foncé + normal map ; 4 emplacements
    remarquables : (5, 10) dans la prairie à l'est du chemin près du carrefour du
    sentier, (0, 39) au départ du chemin derrière le point d'apparition,
    (-16, 10,5) au bord du sentier du belvédère et (27, -53) sur le flanc est du
    temple, collisionneur 0,55 m / 1,4 m.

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
