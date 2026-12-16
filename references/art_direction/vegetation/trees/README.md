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
| `slender_conifer` | Pin élancé à branches étagées, pentes et arrière-plans montagneux | ~9,5 m (proposé) | Esquisse à valider |
| `ancient_tree` | Arbre ancien et tortueux, tronc noueux, écorce dédiée grise/claire | plus haut que `basic_tree` | À venir |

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
  - `01_esquisse_avant_apres.png` : pin procédural actuel (avant) contre
    l'esquisse `slender_conifer` (après), face au soleil et de profil.
  - `02_esquisse_azimuts.png` : esquisse seule, 4 azimuts.
  - `03_esquisse_echelle.png` : échelle à caméra égale avec `basic_tree` et le
    pin procédural.
  - Esquisse : volumes seuls, couleurs plates (écorce + 4 verts), hauteur
    9,52 m, envergure ≈ 6,2 m, tronc nu sous ≈ 3,4 m, 5 étages de branches.
- `ancient_tree/reference/arbre_ancien_tortueux_reference.webp` : arbre ancien
  tortueux (illustration peinte) fourni le 16 décembre 2026 (limite haute, trop
  réaliste).

Les fichiers `.blend`, textures et `.glb` ne sont pas ici : ils vivent dans
`art/blender/` et `public/assets/models/`.
