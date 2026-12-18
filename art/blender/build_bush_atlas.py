"""Génère l'atlas de feuillage des buissons.

Atlas 512², grille 4×4 (cellule 0 en bas à gauche, UV 0..0.25) :
- cellule 0 : masse de feuilles opaque pour les cœurs sombres des buissons ;
- cellules 1 à 10 : grappes de feuilles vertes sur fond transparent ;
- cellules 11 à 13 : grappes de feuilles rouges / rousses (buissons d'automne) ;
- cellules 14 et 15 : grappes vertes avec fleurs blanches et roses.

Commande :
  blender.exe -b --factory-startup --python art/blender/build_bush_atlas.py

Sorties :
  public/assets/textures/bushes/bush_leaf_atlas.png  (texture utilisée en jeu)
  art/blender/textures/bush_leaf_atlas.png           (source)
"""

import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tree_common

ROOT = tree_common.ROOT
PUBLIC_PATH = os.path.join(ROOT, 'public', 'assets', 'textures', 'bushes', 'bush_leaf_atlas.png')
SOURCE_PATH = os.path.join(ROOT, 'art', 'blender', 'textures', 'bush_leaf_atlas.png')

SIZE = 512
GRID = 4
CELL = SIZE // GRID
INSET = 8

GREEN_PALETTE = [
    (104, 146, 62),
    (126, 166, 72),
    (142, 180, 82),
    (86, 128, 58),
    (156, 188, 92),
    (76, 114, 54),
]
RED_PALETTE = [
    (176, 86, 48),
    (152, 64, 44),
    (194, 104, 52),
    (130, 72, 42),
    (162, 96, 56),
]
CORE_PALETTE = [
    (62, 98, 50),
    (80, 118, 60),
    (96, 138, 70),
    (54, 88, 46),
    (106, 146, 76),
]
BLOSSOM_PALETTE = [
    (244, 232, 236),
    (240, 214, 224),
    (248, 240, 238),
    (236, 204, 220),
]
BACKGROUND = (104, 138, 70)


def draw_cluster(buf, ox, oy, size, rng, palette, leaf_count, pad):
    """Peint une grappe de feuilles en éventail autour d'une courte tige."""
    cx = ox + size * 0.5
    cy = oy + size * 0.45
    stem_color = (76, 64, 42)
    for i in range(6):
        t = (i + 0.5) / 6.0
        stem_len = size * 0.30
        tree_common.draw_leaf(
            buf,
            cx + (t - 0.5) * size * 0.03,
            cy - stem_len * t,
            -math.pi / 2,
            size * 0.055,
            size * 0.013,
            stem_color,
        )
    # Feuilles réparties en éventail, du centre vers le bord de la cellule.
    for _ in range(leaf_count):
        angle = rng.uniform(0.0, 2.0 * math.pi)
        dist = size * (0.05 + 0.20 * math.sqrt(rng.uniform(0.0, 1.0)))
        lx = cx + math.cos(angle) * dist
        ly = cy + math.sin(angle) * dist
        leaf_angle = angle + rng.uniform(-0.7, 0.7)
        length = size * rng.uniform(0.14, 0.19)
        width = length * rng.uniform(0.50, 0.62)
        margin = pad + length
        lx = min(max(lx, ox + margin), ox + size - margin)
        ly = min(max(ly, oy + margin), oy + size - margin)
        color = palette[int(rng.integers(0, len(palette)))]
        tree_common.draw_leaf(buf, lx, ly, leaf_angle, length, width, color)


def draw_blossoms(buf, ox, oy, size, rng, count):
    """Ajoute quelques fleurs à cinq pétales sur une grappe verte."""
    for _ in range(count):
        angle = rng.uniform(0.0, 2.0 * math.pi)
        dist = size * 0.24 * math.sqrt(rng.uniform(0.0, 1.0))
        cx = ox + size * 0.5 + math.cos(angle) * dist
        cy = oy + size * 0.45 + math.sin(angle) * dist
        radius = size * rng.uniform(0.032, 0.042)
        color = BLOSSOM_PALETTE[int(rng.integers(0, len(BLOSSOM_PALETTE)))]
        spin = rng.uniform(0.0, 2.0 * math.pi)
        for k in range(5):
            petal_angle = spin + k * 2.0 * math.pi / 5.0
            tree_common.draw_leaf(
                buf,
                cx + math.cos(petal_angle) * radius,
                cy + math.sin(petal_angle) * radius,
                petal_angle,
                radius,
                radius * 0.82,
                color,
            )
        tree_common.draw_leaf(buf, cx, cy, 0.0, radius * 0.45, radius * 0.45, (228, 196, 104))


def make_core_cell(rng):
    """Cellule opaque : fond vert nuancé recouvert de feuilles sombres superposées."""
    ys, xs = np.mgrid[0:CELL, 0:CELL].astype(np.float32)
    u = xs / CELL * 2.0 * math.pi
    v = ys / CELL * 2.0 * math.pi
    blend = 0.5 + 0.5 * np.sin(u * 1.0 + 0.4) * np.sin(v * 1.0 + 1.1)
    dark = np.array((64, 100, 54), dtype=np.float32)
    light = np.array((92, 132, 68), dtype=np.float32)
    color = dark[None, None, :] + (light - dark)[None, None, :] * blend[..., None]

    buf = np.zeros((CELL, CELL, 4), dtype=np.float32)
    buf[..., :3] = color / 255.0
    buf[..., 3] = 1.0
    for _ in range(170):
        cx = rng.uniform(0.0, CELL)
        cy = rng.uniform(0.0, CELL)
        angle = rng.uniform(0.0, 2.0 * math.pi)
        length = rng.uniform(11.0, 19.0)
        width = length * rng.uniform(0.50, 0.62)
        leaf_color = CORE_PALETTE[int(rng.integers(0, len(CORE_PALETTE)))]
        tree_common.draw_leaf(buf, cx, cy, angle, length, width, leaf_color)
    return np.clip(buf * 255.0 + 0.5, 0.0, 255.0).astype(np.uint8)


def make_atlas():
    rng = np.random.default_rng(4127)
    buf = np.zeros((SIZE, SIZE, 4), dtype=np.float32)
    # Fond vert transparent (évite les liserés sombres au filtrage des bords).
    buf[..., 0] = BACKGROUND[0] / 255.0
    buf[..., 1] = BACKGROUND[1] / 255.0
    buf[..., 2] = BACKGROUND[2] / 255.0
    buf[..., 3] = 0.0

    # Cellule 0 (rangée 0, colonne 0) : masse opaque pour les cœurs.
    buf[0:CELL, 0:CELL, :] = make_core_cell(rng).astype(np.float32) / 255.0

    for cell in range(1, GRID * GRID):
        col = cell % GRID
        row = cell // GRID
        ox = col * CELL
        oy = row * CELL
        palette = RED_PALETTE if 11 <= cell <= 13 else GREEN_PALETTE
        picks = rng.choice(len(palette), size=3, replace=False)
        colors = [palette[int(i)] for i in picks]
        leaf_count = int(rng.integers(13, 20)) if cell <= 13 else int(rng.integers(12, 17))
        draw_cluster(buf, ox, oy, CELL, rng, colors, leaf_count=leaf_count, pad=INSET)
        if cell >= 14:
            draw_blossoms(buf, ox, oy, CELL, rng, count=int(rng.integers(7, 11)))

    return np.clip(buf * 255.0 + 0.5, 0.0, 255.0).astype(np.uint8)


def main():
    os.makedirs(os.path.dirname(PUBLIC_PATH), exist_ok=True)
    os.makedirs(os.path.dirname(SOURCE_PATH), exist_ok=True)
    pixels = make_atlas()
    tree_common.write_png(SOURCE_PATH, pixels)
    tree_common.write_png(PUBLIC_PATH, pixels)
    print(f'[bush_atlas] {PUBLIC_PATH} ({os.path.getsize(PUBLIC_PATH)} bytes)')
    print(f'[bush_atlas] {SOURCE_PATH} ({os.path.getsize(SOURCE_PATH)} bytes)')


main()
