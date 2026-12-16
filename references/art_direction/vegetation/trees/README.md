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
| `basic_tree` | Feuillu rond, arbre de référence (clairières, entrée) | ~7 m | Livré |
| `sparse_tree` | Feuillu irrégulier, plus épars et asymétrique, feuillage un peu plus clair/jaune | ~7,4 m | Esquisse à valider |
| `slender_conifer` | Pin élancé à branches étagées, pentes et arrière-plans montagneux | ~9,5 m (proposé) | À venir |
| `ancient_tree` | Arbre ancien et tortueux, tronc noueux, écorce dédiée grise/claire | plus haut que `basic_tree` | À venir |

## Contenu actuel

- `basic_tree/renders/` : planches avant/après du premier arbre (01 à 09).
  « AVANT » = ancien arbre procédural, « APRÈS » = modèle Blender `basic_tree`.
- `sparse_tree/renders/` : esquisse de silhouette (`01_esquisse_comparaison.png` avec `basic_tree` à la même échelle, `02_esquisse_azimuts.png` 4 azimuts). Volumes seuls (cœurs des masses, sans cartes de feuilles) ; à valider avant les finitions.
- `slender_conifer/reference/pin_etage_reference.webp` : pin étagé fourni le
  16 décembre 2026 (limite haute, trop réaliste).
- `ancient_tree/reference/arbre_ancien_tortueux_reference.webp` : arbre ancien
  tortueux (illustration peinte) fourni le 16 décembre 2026 (limite haute, trop
  réaliste).

Les fichiers `.blend`, textures et `.glb` ne sont pas ici : ils vivent dans
`art/blender/` et `public/assets/models/`.
