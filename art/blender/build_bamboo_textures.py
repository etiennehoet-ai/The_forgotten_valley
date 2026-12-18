"""Génère les textures du bambou.

- bamboo_culm.png : surface du chaume répétable (256²), une bande de nœud en haut et en bas de tuile ;
- bamboo_culm_normal.png : normal map correspondante (relief du nœud et des stries) ;
- bamboo_leaf_atlas.png : atlas 512², grille 4×4 de rameaux de feuilles de bambou sur fond transparent.

Commande :
  blender.exe -b --factory-startup --python art/blender/build_bamboo_textures.py

Sorties :
  public/assets/textures/bamboo/  (textures utilisées en jeu)
  art/blender/textures/           (sources)
"""

import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tree_common

ROOT = tree_common.ROOT
PUBLIC_DIR = os.path.join(ROOT, 'public', 'assets', 'textures', 'bamboo')
SOURCE_DIR = os.path.join(ROOT, 'art', 'blender', 'textures')

CULM_SIZE = 256
ATLAS_SIZE = 512
GRID = 4
CELL = ATLAS_SIZE // GRID
INSET = 8

# Feuilles de bambou : verts frais, quelques feuilles jaunies.
LEAF_PALETTE = [
    (118, 162, 72),
    (140, 180, 84),
    (158, 194, 96),
    (102, 144, 62),
    (172, 202, 104),
    (128, 168, 78),
]
YELLOW_PALETTE = [
    (190, 186, 88),
    (202, 196, 100),
]
BACKGROUND = (104, 138, 70)
TWIG_COLOR = (96, 104, 58)


def periodic_noise(size, freq, rng):
    """Bruit 1D lissé et périodique sur [0, 1) (pour une texture qui se répète)."""
    values = rng.random(freq)
    t = np.arange(size) / size * freq
    i0 = np.floor(t).astype(int) % freq
    i1 = (i0 + 1) % freq
    f = t - np.floor(t)
    f = f * f * (3.0 - 2.0 * f)
    return values[i0] * (1.0 - f) + values[i1] * f


def make_culm_textures(size=CULM_SIZE, seed=7301):
    """Chaume : stries verticales, bande de nœud en haut/bas de tuile, couleur et relief."""
    rng = np.random.default_rng(seed)
    ys = np.arange(size) / size
    streak = (
        0.55 * periodic_noise(size, 7, rng)
        + 0.30 * periodic_noise(size, 19, rng)
        + 0.15 * periodic_noise(size, 53, rng)
    )
    bands = 0.5 + 0.5 * np.sin(ys * 2.0 * math.pi * 2.0 + streak[None, :] * 3.0)
    streak2d = streak[None, :] * (0.85 + 0.15 * bands)

    # Bande de nœud centrée sur v = 0 et v = 1 (les anneaux de la géométrie sont aux bords de tuile).
    dv = np.minimum(ys, 1.0 - ys)[:, None]
    node = np.exp(-((dv / 0.045) ** 2))
    groove = np.exp(-(((dv - 0.075) / 0.03) ** 2))
    height = (0.5 + 0.32 * node - 0.12 * groove + 0.10 * (streak2d - 0.5)).astype(np.float32)

    base = np.array((212.0, 220.0, 196.0))
    node_color = np.array((156.0, 164.0, 130.0))
    pale = np.array((236.0, 236.0, 214.0))
    shade = 0.86 + 0.22 * (streak2d - 0.5)
    rgb = base[None, None, :] * shade[..., None]
    rgb = rgb * (1.0 - 0.78 * node[..., None]) + node_color[None, None, :] * (0.78 * node[..., None])
    rgb = rgb * (1.0 - 0.35 * groove[..., None]) + pale[None, None, :] * (0.35 * groove[..., None])
    color = np.clip(rgb + 0.5, 0, 255).astype(np.uint8)
    normal = tree_common.normal_map_from_height(height, 9.0)
    return color, normal


def draw_bamboo_spray(buf, ox, oy, size, rng, palette, leaf_count, pad):
    """Rameau de bambou : tige fine courbe et longues feuilles lancéolées retombantes."""
    base_x = ox + size * 0.5 + rng.uniform(-0.05, 0.05) * size
    base_y = oy + size * 0.06
    tip_x = ox + size * 0.5 + rng.uniform(-0.12, 0.12) * size
    tip_y = oy + size * 0.94
    ctrl_x = ox + size * 0.5 + rng.uniform(-0.22, 0.22) * size
    ctrl_y = oy + size * 0.50

    def bezier(t):
        s = 1.0 - t
        return (
            s * s * base_x + 2 * s * t * ctrl_x + t * t * tip_x,
            s * s * base_y + 2 * s * t * ctrl_y + t * t * tip_y,
        )

    # Tige : petites feuilles étroites brun-vert le long de la courbe.
    for i in range(10):
        t = (i + 0.5) / 10.0
        px, py = bezier(t)
        qx, qy = bezier(min(t + 0.06, 1.0))
        angle = math.atan2(qy - py, qx - px)
        tree_common.draw_leaf(buf, px, py, angle, size * 0.06, size * 0.012, TWIG_COLOR)

    leaves = []
    for i in range(leaf_count):
        t = 0.15 + 0.85 * (i + 0.5) / leaf_count
        px, py = bezier(t)
        side = 1.0 if i % 2 == 0 else -1.0
        # Feuilles retombantes : elles partent vers l'extérieur et penchent vers le bas.
        droop = rng.uniform(0.15, 0.85)
        angle = (math.pi - droop) if side > 0 else droop
        angle += rng.uniform(-0.2, 0.2)
        length = size * rng.uniform(0.24, 0.34)
        width = length * rng.uniform(0.09, 0.125)
        cx = px + math.cos(angle) * length * 0.85
        cy = py + math.sin(angle) * length * 0.85
        margin = pad + length
        cx = min(max(cx, ox + margin), ox + size - margin)
        cy = min(max(cy, oy + margin), oy + size - margin)
        if rng.random() < 0.12:
            color = YELLOW_PALETTE[int(rng.integers(0, len(YELLOW_PALETTE)))]
        else:
            color = palette[int(rng.integers(0, len(palette)))]
        leaves.append((color, cx, cy, angle, length, width))

    # Feuilles terminales au bout du rameau.
    tip_angle = math.atan2(tip_y - ctrl_y, tip_x - ctrl_x)
    for i in range(3):
        angle = tip_angle + (i - 1) * 0.5 + rng.uniform(-0.2, 0.2)
        length = size * rng.uniform(0.24, 0.32)
        width = length * rng.uniform(0.09, 0.125)
        cx = min(max(tip_x + math.cos(angle) * length * 0.8, ox + pad + length), ox + size - pad - length)
        cy = min(max(tip_y + math.sin(angle) * length * 0.8, oy + pad + length), oy + size - pad - length)
        color = palette[int(rng.integers(0, len(palette)))]
        leaves.append((color, cx, cy, angle, length, width))

    # Feuilles sombres d'abord, feuilles claires par-dessus.
    leaves.sort(key=lambda leaf: 0.3 * leaf[0][0] + 0.6 * leaf[0][1] + 0.1 * leaf[0][2])
    for color, cx, cy, angle, length, width in leaves:
        tree_common.draw_leaf(buf, cx, cy, angle, length, width, color)


def make_leaf_atlas():
    rng = np.random.default_rng(9157)
    buf = np.zeros((ATLAS_SIZE, ATLAS_SIZE, 4), dtype=np.float32)
    # Fond vert transparent (évite les liserés sombres au filtrage des bords).
    buf[..., 0] = BACKGROUND[0] / 255.0
    buf[..., 1] = BACKGROUND[1] / 255.0
    buf[..., 2] = BACKGROUND[2] / 255.0
    buf[..., 3] = 0.0

    for cell in range(GRID * GRID):
        col = cell % GRID
        row = cell // GRID
        ox = col * CELL
        oy = row * CELL
        picks = rng.choice(len(LEAF_PALETTE), size=3, replace=False)
        palette = [LEAF_PALETTE[int(i)] for i in picks]
        draw_bamboo_spray(buf, ox, oy, CELL, rng, palette, leaf_count=int(rng.integers(7, 11)), pad=INSET)

    return np.clip(buf * 255.0 + 0.5, 0, 255).astype(np.uint8)


def write_outputs(name, pixels):
    public_path = os.path.join(PUBLIC_DIR, name)
    source_path = os.path.join(SOURCE_DIR, name)
    tree_common.write_png(source_path, pixels)
    tree_common.write_png(public_path, pixels)
    print(f'[bamboo_textures] {public_path} ({os.path.getsize(public_path)} bytes)')


def main():
    os.makedirs(PUBLIC_DIR, exist_ok=True)
    os.makedirs(SOURCE_DIR, exist_ok=True)
    culm_color, culm_normal = make_culm_textures()
    write_outputs('bamboo_culm.png', culm_color)
    write_outputs('bamboo_culm_normal.png', culm_normal)
    write_outputs('bamboo_leaf_atlas.png', make_leaf_atlas())


main()
