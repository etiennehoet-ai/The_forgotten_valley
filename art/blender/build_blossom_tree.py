"""Génère blossom_tree : arbre en fleurs, prunier sauvage (6e arbre).

Lancement :
  blender.exe -b --factory-startup --python art/blender/build_blossom_tree.py

Sorties (écrites par tree_common.export_tree) :
  art/blender/textures/blossom_tree_leaf_atlas.png  (fleurissement : 16 rameaux de fleurs RGBA)
  art/blender/textures/blossom_tree_core.jpg        (cœurs de masses, opaque)
  art/blender/textures/blossom_tree_bark.jpg        (écorce dédiée brun très foncé, 1024²)
  art/blender/textures/blossom_tree_bark_normal.jpg (relief de l'écorce, normal map 1024²)
  art/blender/blossom_tree.blend                    (source, textures intégrées)
  public/assets/models/blossom_tree.glb             (modèle exporté)

Structure : même système que basic_tree et ancient_tree (écorce, cœurs opaques, cartes
alpha-testées), appliqué à la silhouette validée en esquisse :
- petit tronc sombre tordu en zigzag, évasement discret et 4 courtes racines ;
- 6 branches basses étalées en courbes, avec rameaux secondaires, plus une flèche
  centrale et 4 branches hautes qui portent le faîte ;
- masses de fleurs en nuages (cœurs roses + cartes de grappes de fleurs à 5 pétales
  rose pâle à blanc, cœur doré, quelques petites feuilles vert tendre dans l'atlas) ;
- 4 petites pousses vert tendre dans le bas de la couronne ;
- 2 rameaux nus à fourche qui dépassent de la couronne ;
- écorce dédiée brun très foncé à plaques fines et lenticelles horizontales.
Hauteur ≈ 6,2 m, envergure ≈ 6,5 m.

Conventions : Blender en Z haut, origine au centre de la base du tronc, échelle en mètres.
L'export glTF convertit en Y haut pour Three.js.
"""

import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tree_common as tc  # noqa: E402

BLEND_PATH = os.path.join(tc.ART_DIR, 'blossom_tree.blend')
GLB_PATH = os.path.join(tc.ROOT, 'public', 'assets', 'models', 'blossom_tree.glb')

# Palette de 10 roses (sRGB 0-255) : du rose soutenu au blanc rosé.
BLOSSOM_PALETTE = [
    (212, 144, 160),
    (224, 162, 176),
    (234, 180, 190),
    (240, 194, 202),
    (246, 208, 214),
    (250, 220, 224),
    (252, 232, 232),
    (254, 242, 240),
    (230, 172, 186),
    (244, 200, 210),
]
# Petites feuilles vert tendre qui accompagnent les fleurs.
FRESH_LEAF_PALETTE = [
    (112, 142, 74),
    (128, 158, 82),
    (146, 172, 92),
    (102, 132, 68),
]
BLOSSOM_CENTER = (238, 196, 96)
TWIG_COLOR = (74, 56, 46)
CORE_PALETTE = [
    (206, 140, 156),
    (218, 156, 170),
    (228, 170, 182),
    (236, 184, 194),
    (244, 200, 208),
    (222, 162, 176),
]
# Multiplicateurs de couleur (COLOR_0) pour les cartes : du rose profond au blanc rosé.
CARD_TINTS = [
    (0.90, 0.88, 0.90),
    (0.96, 0.93, 0.93),
    (1.02, 0.99, 0.97),
    (1.08, 1.04, 1.00),
    (1.16, 1.10, 1.04),
]

# Tronc tordu en zigzag : (z, x, y, rayon), du pied au sommet.
TRUNK = [
    (-0.25, 0.00, 0.00, 0.46),
    (0.02, 0.00, 0.00, 0.36),
    (0.45, 0.16, 0.04, 0.31),
    (0.95, -0.06, 0.10, 0.28),
    (1.45, 0.20, -0.02, 0.26),
    (1.95, 0.05, 0.04, 0.23),
    (2.35, -0.12, 0.00, 0.19),
    (2.75, 0.02, 0.00, 0.12),
]

# Branches maîtresses basses : (z départ, azimut, portée, montée du bout, courbure, rameaux, bonus).
LIMBS = [
    (1.70, 205.0, 2.05, 0.85, 0.35, 1, -0.05),
    (2.00, 25.0, 2.85, 1.20, -0.45, 2, 0.15),
    (2.20, 110.0, 2.00, 1.05, 0.30, 1, 0.05),
    (2.45, 285.0, 2.30, 1.15, 0.35, 1, 0.10),
    (2.60, 165.0, 2.00, 1.30, -0.30, 1, 0.20),
    (2.55, 60.0, 1.55, 1.45, 0.25, 1, 0.30),
]

# Nuages du faîte : (dx, dy, z, rayon, bonus).
TOP_CLOUDS = [
    (0.02, 0.0, 5.45, 1.02, 0.60),
    (-0.70, 0.20, 5.15, 0.80, 0.45),
    (0.65, -0.25, 5.10, 0.78, 0.45),
    (0.10, 0.55, 5.00, 0.72, 0.40),
    (-0.10, -0.60, 4.90, 0.72, 0.40),
]

# Jeunes pousses vert tendre dans le bas de la couronne : (x, y, z, rayon).
GREEN_SHOOTS = [
    (-1.00, 0.10, 2.55, 0.42),
    (1.05, -0.35, 2.75, 0.45),
    (0.35, 0.95, 2.90, 0.40),
    (-0.45, -0.90, 3.00, 0.40),
]


# ---------------------------------------------------------------------------
# Textures : fleurs, cœur, écorce
# ---------------------------------------------------------------------------

def _blend(buf, y0, y1, x0, x1, rgb, alpha):
    """Mélange une couleur (rgb HxWx3 dans 0-1) avec le tampon RGBA selon alpha (HxW)."""
    region = buf[y0:y1, x0:x1]
    a3 = alpha[..., None]
    region[..., :3] = rgb * a3 + region[..., :3] * (1.0 - a3)
    region[..., 3:4] = a3 + region[..., 3:4] * (1.0 - a3)


def draw_petal(buf, cx, cy, angle, length, width, color):
    """Peint un pétale arrondi (ellipse pleine, légèrement ombrée vers le cœur)."""
    height, width_px = buf.shape[:2]
    ca, sa = math.cos(angle), math.sin(angle)
    extent = int(length + 2)
    x0 = max(0, int(cx - extent))
    x1 = min(width_px, int(cx + extent) + 1)
    y0 = max(0, int(cy - extent))
    y1 = min(height, int(cy + extent) + 1)
    if x1 <= x0 or y1 <= y0:
        return
    ys, xs = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    dx = xs + 0.5 - cx
    dy = ys + 0.5 - cy
    u = (dx * ca + dy * sa) / length
    v = (-dx * sa + dy * ca) / width
    profile = np.clip(1.0 - u * u, 0.0, 1.0) ** 0.55
    edge = np.clip((profile - np.abs(v)) * width / 1.6, 0.0, 1.0)
    edge *= np.clip((1.0 - np.abs(u)) * length / 1.6, 0.0, 1.0)
    shade = (0.86 + 0.20 * (1.0 - np.abs(v) / np.maximum(profile, 1e-3))) * (0.90 + 0.16 * u)
    base = np.array(color, dtype=np.float32) / 255.0
    rgb = np.clip(base[None, None, :] * shade[..., None], 0.0, 1.0)
    _blend(buf, y0, y1, x0, x1, rgb, edge)


def draw_dot(buf, cx, cy, radius, color):
    """Peint un petit disque doux (cœur doré de la fleur)."""
    height, width_px = buf.shape[:2]
    extent = int(radius + 2)
    x0 = max(0, int(cx - extent))
    x1 = min(width_px, int(cx + extent) + 1)
    y0 = max(0, int(cy - extent))
    y1 = min(height, int(cy + extent) + 1)
    if x1 <= x0 or y1 <= y0:
        return
    ys, xs = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    d = np.sqrt((xs + 0.5 - cx) ** 2 + (ys + 0.5 - cy) ** 2)
    alpha = np.clip((radius - d) / 1.4 + 0.5, 0.0, 1.0)
    base = np.array(color, dtype=np.float32) / 255.0
    rgb = np.broadcast_to(base[None, None, :], (y1 - y0, x1 - x0, 3)).copy()
    _blend(buf, y0, y1, x0, x1, rgb, alpha)


def draw_blossom(buf, cx, cy, radius, rng, palette):
    """Peint une fleur à 5 pétales rose pâle et cœur doré."""
    spin = rng.uniform(0.0, 2.0 * math.pi)
    for k in range(5):
        angle = spin + k * 2.0 * math.pi / 5.0 + rng.uniform(-0.10, 0.10)
        color = palette[int(rng.integers(0, len(palette)))]
        length = radius * rng.uniform(0.92, 1.08)
        width = radius * rng.uniform(0.62, 0.74)
        px = cx + math.cos(angle) * radius * 0.52
        py = cy + math.sin(angle) * radius * 0.52
        draw_petal(buf, px, py, angle, length, width, color)
    draw_dot(buf, cx, cy, radius * 0.24, BLOSSOM_CENTER)


def draw_blossom_spray(buf, ox, oy, size, rng, palette, leaf_palette, pad):
    """Peint une grappe de fleurs : rameau courbe, fleurs alternées, quelques jeunes feuilles."""
    margin = pad
    base_x = ox + size * 0.5 + rng.uniform(-0.05, 0.05) * size
    base_y = oy + size * 0.07
    tip_x = ox + size * 0.5 + rng.uniform(-0.10, 0.10) * size
    tip_y = oy + size * 0.90
    ctrl_x = ox + size * 0.5 + rng.uniform(-0.18, 0.18) * size
    ctrl_y = oy + size * 0.48

    def bezier(t):
        s = 1.0 - t
        return (
            s * s * base_x + 2.0 * s * t * ctrl_x + t * t * tip_x,
            s * s * base_y + 2.0 * s * t * ctrl_y + t * t * tip_y,
        )

    def clamp_center(cx, cy, r):
        cx = min(max(cx, ox + margin + r), ox + size - margin - r)
        cy = min(max(cy, oy + margin + r), oy + size - margin - r)
        return cx, cy

    # 1. Jeunes feuilles derrière les fleurs.
    for _ in range(int(rng.integers(2, 5))):
        t = rng.uniform(0.15, 0.85)
        px, py = bezier(t)
        angle = rng.uniform(0.0, 2.0 * math.pi)
        length = size * rng.uniform(0.085, 0.125)
        width = length * rng.uniform(0.42, 0.52)
        cx = px + math.cos(angle) * length * 0.75
        cy = py + math.sin(angle) * length * 0.75
        cx = min(max(cx, ox + margin + length), ox + size - margin - length)
        cy = min(max(cy, oy + margin + length), oy + size - margin - length)
        color = leaf_palette[int(rng.integers(0, len(leaf_palette)))]
        tc.draw_leaf(buf, cx, cy, angle, length, width, color)

    # 2. Rameau grêle (petits traits brun sombre le long de la courbe).
    for i in range(14):
        t = (i + 0.5) / 14.0
        px, py = bezier(t)
        qx, qy = bezier(min(t + 0.06, 1.0))
        angle = math.atan2(qy - py, qx - px)
        draw_petal(buf, px, py, angle, size * 0.050, size * 0.010, TWIG_COLOR)

    # 3. Fleurs le long du rameau, alternées de part et d'autre, puis au bout.
    blossoms = []
    count = int(rng.integers(6, 9))
    for i in range(count):
        t = 0.14 + 0.78 * (i + 0.5) / count
        px, py = bezier(t)
        qx, qy = bezier(min(t + 0.05, 1.0))
        tangent = math.atan2(qy - py, qx - px)
        side = 1.0 if i % 2 == 0 else -1.0
        r = size * rng.uniform(0.082, 0.112)
        offset = r * rng.uniform(0.85, 1.15)
        angle = tangent + side * rng.uniform(0.9, 1.4)
        cx = px + math.cos(angle) * offset
        cy = py + math.sin(angle) * offset
        cx, cy = clamp_center(cx, cy, r)
        blossoms.append((cx, cy, r))
    # Fleur terminale et deux fleurs voisines pour étoffer la pointe.
    for k in range(3):
        r = size * rng.uniform(0.085, 0.115)
        angle = rng.uniform(0.0, 2.0 * math.pi)
        dist = r * rng.uniform(0.2, 1.1) if k > 0 else 0.0
        cx = tip_x + math.cos(angle) * dist
        cy = tip_y + math.sin(angle) * dist
        cx, cy = clamp_center(cx, cy, r)
        blossoms.append((cx, cy, r))

    # Fleurs les plus sombres d'abord, les plus claires par-dessus.
    blossoms.sort(key=lambda b: rng.uniform(0.0, 1.0))
    for cx, cy, r in blossoms:
        draw_blossom(buf, cx, cy, r, rng, palette)


def make_blossom_atlas(palette, seed, background):
    """Atlas 4×4 : 16 grappes de fleurs sur fond transparent (teinte de fond rose)."""
    rng = np.random.default_rng(seed)
    buf = np.zeros((tc.ATLAS_SIZE, tc.ATLAS_SIZE, 4), dtype=np.float32)
    buf[..., 0] = background[0] / 255.0
    buf[..., 1] = background[1] / 255.0
    buf[..., 2] = background[2] / 255.0
    buf[..., 3] = 0.0
    for cell in range(tc.SPRAY_CELLS):
        col = cell % tc.ATLAS_GRID
        row = cell // tc.ATLAS_GRID
        ox = col * tc.CELL
        oy = row * tc.CELL
        picks = rng.choice(len(palette), size=4, replace=False)
        spray_palette = [palette[int(i)] for i in picks]
        draw_blossom_spray(buf, ox, oy, tc.CELL, rng, spray_palette, FRESH_LEAF_PALETTE, pad=tc.CELL_INSET)
    return np.clip(buf * 255.0 + 0.5, 0, 255).astype(np.uint8)


def make_blossom_core_texture(size=512, seed=54014):
    """Cœur de masse en fleurs : fond rose nuancé, fleurs et jeunes feuilles superposées."""
    rng = np.random.default_rng(seed)
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32)
    u = xs / size * 2.0 * math.pi
    v = ys / size * 2.0 * math.pi
    blend = 0.5 + 0.5 * np.sin(u * 1.0 + 0.4) * np.sin(v * 1.0 + 1.1)
    dark = np.array([196, 130, 148], dtype=np.float32)
    light = np.array([236, 186, 196], dtype=np.float32)
    color = dark[None, None, :] + (light - dark)[None, None, :] * blend[..., None]

    buf = np.zeros((size, size, 4), dtype=np.float32)
    buf[..., :3] = color / 255.0
    buf[..., 3] = 1.0
    # Quelques jeunes feuilles, puis beaucoup de fleurs de tailles variées.
    for _ in range(36):
        cx = rng.uniform(0.0, size)
        cy = rng.uniform(0.0, size)
        angle = rng.uniform(0.0, 2.0 * math.pi)
        length = rng.uniform(22.0, 36.0)
        width = length * rng.uniform(0.42, 0.52)
        leaf_color = FRESH_LEAF_PALETTE[int(rng.integers(0, len(FRESH_LEAF_PALETTE)))]
        tc.draw_leaf(buf, cx, cy, angle, length, width, leaf_color)
    for _ in range(300):
        cx = rng.uniform(0.0, size)
        cy = rng.uniform(0.0, size)
        radius = rng.uniform(13.0, 24.0)
        draw_blossom(buf, cx, cy, radius, rng, CORE_PALETTE)
    return np.clip(buf[..., :3] * 255.0 + 0.5, 0.0, 255.0).astype(np.uint8)


def make_blossom_bark_textures(size=1024, seed=54012):
    """Écorce dédiée du prunier : brun très foncé, plaques fines et lisses, lenticelles horizontales."""
    rng = np.random.default_rng(seed)
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32)
    u = xs / size * 2.0 * math.pi
    v = ys / size * 2.0 * math.pi

    # Plaques fines : sillons verticaux peu profonds et ondulés (fréquences entières : répétable).
    ridges = np.zeros((size, size), dtype=np.float32)
    for freq, amp, wobble_freq in [(2, 0.26, 1), (3, 0.22, 2), (5, 0.16, 2), (8, 0.10, 3), (13, 0.06, 4)]:
        phase = rng.uniform(0.0, 2.0 * math.pi)
        wobble = 1.1 * np.sin(v * wobble_freq + rng.uniform(0.0, 2.0 * math.pi))
        wobble += 0.45 * np.sin(v * (wobble_freq + 2) + rng.uniform(0.0, 2.0 * math.pi))
        ridges += amp * np.sin(freq * u + phase + wobble)
    ridge_h = (ridges - ridges.min()) / (ridges.max() - ridges.min())
    plates = ridge_h ** 0.75
    fissure = np.clip((0.26 - ridge_h) / 0.26, 0.0, 1.0) ** 1.4

    # Lenticelles : petites fentes horizontales claires, réparties sur toute la surface.
    lenticel = np.zeros((size, size), dtype=np.float32)
    for _ in range(320):
        cu = rng.uniform(0.0, size)
        cv = rng.uniform(0.0, size)
        half_w = rng.uniform(9.0, 30.0)
        half_h = rng.uniform(1.6, 3.0)
        x0 = int(cu - half_w - 2)
        x1 = int(cu + half_w + 3)
        y0 = int(cv - half_h - 2)
        y1 = int(cv + half_h + 3)
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        du = (xx + 0.5 - cu) / half_w
        dv = (yy + 0.5 - cv) / half_h
        patch = np.clip(1.0 - du * du - dv * dv, 0.0, 1.0) ** 0.7
        iy = np.mod(yy.astype(int), size)
        ix = np.mod(xx.astype(int), size)
        lenticel[iy, ix] = np.maximum(lenticel[iy, ix], patch)

    striation = 0.5 + 0.5 * np.sin(u * 26.0 + 2.0 * np.sin(v * 3.0 + 0.4) + 0.8 * np.sin(v * 7.0 + 1.3))
    striation *= 0.55 + 0.45 * np.sin(u * 44.0 + 1.7 * np.sin(v * 5.0 + 2.1) + 0.9)
    grain = rng.random((size, size)).astype(np.float32)
    grain = (grain + np.roll(grain, 1, 0) + np.roll(grain, 1, 1) + np.roll(grain, 2, 0)) / 4.0
    grain = (grain - grain.min()) / (grain.max() - grain.min())

    height = 0.62 * plates + 0.14 * striation + 0.12 * grain + 0.12 * lenticel
    height = height * (1.0 - 0.42 * fissure)
    height = (height - height.min()) / (height.max() - height.min())

    # Couleur : brun très sombre dans les creux, brun moyen sur les plaques, arêtes plus claires.
    dark = np.array([26, 19, 17], dtype=np.float32)
    mid = np.array([62, 46, 40], dtype=np.float32)
    light = np.array([108, 86, 72], dtype=np.float32)
    t = height[..., None]
    color = np.where(t < 0.5, dark + (mid - dark) * (t / 0.5), mid + (light - mid) * ((t - 0.5) / 0.5))
    tone = 0.5 + 0.5 * np.sin(u * 1.0 + 0.9) * np.sin(v * 2.0 + 0.5)
    color *= (0.92 + 0.14 * tone)[..., None]
    # Lenticelles gris-beige clair.
    lent_color = np.array([150, 128, 108], dtype=np.float32)
    lm = (lenticel * 0.75)[..., None]
    color = color * (1.0 - lm) + lent_color * lm
    color *= (1.0 - 0.45 * fissure)[..., None]

    albedo = np.zeros((size, size, 3), dtype=np.uint8)
    albedo[...] = np.clip(color + 0.5, 0.0, 255.0).astype(np.uint8)

    # Normal map dérivée de la hauteur (+U vers la droite, +V vers le haut).
    dh_du = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dh_dv = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    strength = 26.0
    nx = -dh_du * strength
    ny = -dh_dv * strength
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
    normal = np.zeros((size, size, 3), dtype=np.uint8)
    normal[..., 0] = np.clip((nx * inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    normal[..., 1] = np.clip((ny * inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    normal[..., 2] = np.clip((inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return albedo, normal


# ---------------------------------------------------------------------------
# Arbre : tronc, branches, nuages de fleurs
# ---------------------------------------------------------------------------

def trunk_flare(angle, z, _ring):
    """Évasement discret du pied du tronc en petits contreforts."""
    height = max(z, 0.0)
    lobe_a = (0.5 + 0.5 * math.cos(3.0 * angle + 0.5)) ** 1.6
    lobe_b = (0.5 + 0.5 * math.cos(4.0 * angle + 2.0)) ** 1.8
    return 1.0 + math.exp(-height / 0.32) * (0.28 * lobe_a + 0.14 * lobe_b)


def bark_tint(point, _u):
    """Teinte de l'écorce : brun très sombre au pied, un peu plus clair en hauteur."""
    t = min(max(point[2] / 3.0, 0.0), 1.0)
    return (0.80 + 0.20 * t, 0.80 + 0.18 * t, 0.82 + 0.20 * t, 1.0)


def trunk_at(z):
    """Position (x, y, z) et rayon du tronc à la hauteur z."""
    for i in range(1, len(TRUNK)):
        z0, x0, y0, r0 = TRUNK[i - 1]
        z1, x1, y1, r1 = TRUNK[i]
        if z <= z1:
            t = (z - z0) / (z1 - z0)
            return np.array([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z]), r0 + (r1 - r0) * t
    z0, x0, y0, r0 = TRUNK[-1]
    return np.array([x0, y0, z]), r0


def build_blossom_tree():
    bark = tc.MeshBuilder()
    cores = tc.MeshBuilder()
    cards = tc.MeshBuilder()
    rng = np.random.default_rng(54005)
    up = np.array([0.0, 0.0, 1.0])

    def polar(deg):
        rad = math.radians(deg)
        return np.array([math.cos(rad), math.sin(rad), 0.0])

    # (centre, rayon, bonus de teinte, genre) de chaque nuage de fleurs ou pousse verte.
    masses = []

    def add_mass(center, radius, bonus, kind='blossom'):
        masses.append((np.array(center, dtype=np.float64), float(radius), bonus, kind))

    # Tronc tordu en zigzag.
    trunk_points = [(x, y, z) for z, x, y, _r in TRUNK]
    trunk_radii = [r for *_rest, r in TRUNK]
    tc.add_tube(
        bark, trunk_points, trunk_radii, sides=12, uv_u=2.0, uv_v=0.8, color_fn=bark_tint,
        fixed_frame=True, flare_fn=trunk_flare, cap_end=False, noise_amp=0.06, seed=1.0,
    )

    # Quatre courtes racines qui s'étalent au sol.
    axis, radius = trunk_at(0.30)
    for k, (az, length) in enumerate([(35.0, 0.85), (140.0, 0.75), (235.0, 0.90), (320.0, 0.70)]):
        dd = polar(az)
        side = np.array([-dd[1], dd[0], 0.0])
        start = axis + dd * (radius * 0.82)
        p1 = start + dd * 0.20 + side * 0.06 + up * (-0.08)
        p2 = start + dd * (length * 0.62) + side * 0.10 + up * (-0.20)
        p3 = start + dd * length + side * (0.06 if k % 2 else -0.06) + up * (-0.27)
        rpts = tc.cubic_bezier(start, p1, p2, p3, 5)
        tc.add_tube(
            bark, rpts, [0.11, 0.09, 0.07, 0.05, 0.03], sides=5, uv_u=1.0, uv_v=0.9,
            color_fn=bark_tint, noise_amp=0.05, seed=80.0 + k,
        )

    def limb(z0, az, reach, rise, bend, twigs, bonus, seed):
        axis, tr = trunk_at(z0)
        dd = polar(az)
        side = np.array([-dd[1], dd[0], 0.0])
        start = axis + dd * (tr * 0.72)
        p1 = start + dd * (reach * 0.26) + side * (bend * 0.15) + up * (rise * 0.10 - 0.10)
        p2 = start + dd * (reach * 0.64) + side * (bend * 0.70) + up * (rise * 0.55)
        p3 = start + dd * reach + side * bend + up * rise
        pts = tc.cubic_bezier(start, p1, p2, p3, 8)
        r0 = max(tr * 0.62, 0.06)
        radii = [r0 + (0.030 - r0) * (i / 7.0) ** 0.8 for i in range(8)]
        tc.add_tube(
            bark, pts, radii, sides=7, uv_u=1.0, uv_v=0.9, color_fn=bark_tint, noise_amp=0.05, seed=seed,
        )
        pad_r = float(np.clip(0.46 + 0.17 * reach, 0.55, 1.05))
        tip = np.array(pts[-1], dtype=np.float64)
        add_mass(tip + up * 0.15, pad_r, bonus + 0.25)
        q, _ = tc.polyline_at(pts, 0.72)
        sgn = 1.0 if int(seed) % 2 == 0 else -1.0
        add_mass(q + side * (0.25 * sgn) + up * 0.42, pad_r * 0.86, bonus + 0.05)
        if reach >= 2.5:
            q, _ = tc.polyline_at(pts, 0.45)
            add_mass(q - side * (0.22 * sgn) + up * 0.40, pad_r * 0.78, bonus - 0.10)
        for k in range(twigs):
            t_attach = 0.50 + 0.20 * k
            q, _ = tc.polyline_at(pts, t_attach)
            sgn2 = 1.0 if (k + int(seed)) % 2 == 0 else -1.0
            tl = float(np.clip(0.36 * reach, 0.60, 1.10)) * rng.uniform(0.90, 1.10)
            tdd = polar(az + sgn2 * rng.uniform(32.0, 52.0))
            ttip = q + tdd * tl + up * rng.uniform(0.35, 0.65)
            tpts = tc.cubic_bezier(
                q, q + tdd * (tl * 0.35) + up * 0.12, q + tdd * (tl * 0.72) + up * 0.35, ttip, 5,
            )
            tc.add_tube(
                bark, tpts, [0.050, 0.042, 0.032, 0.022, 0.016], sides=5, uv_u=1.0, uv_v=0.9,
                color_fn=bark_tint, noise_amp=0.04, seed=seed + 3.0 + k,
            )
            add_mass(ttip + up * 0.12, pad_r * rng.uniform(0.68, 0.80), bonus + 0.15)
        return pts

    for i, (z0, az, reach, rise, bend, twigs, bonus) in enumerate(LIMBS):
        limb(z0, az, reach, rise, bend, twigs, bonus, 10.0 + i)

    # Flèche centrale : du sommet du tronc vers le nuage du faîte.
    leader_pts = tc.cubic_bezier(
        (0.02, 0.00, 2.68), (0.12, 0.05, 3.40), (-0.16, -0.06, 4.20), (0.02, 0.00, 5.00), 8,
    )
    leader_radii = [0.125 + (0.040 - 0.125) * (i / 7.0) ** 0.8 for i in range(8)]
    tc.add_tube(
        bark, leader_pts, leader_radii, sides=8, uv_u=1.0, uv_v=0.8, color_fn=bark_tint,
        noise_amp=0.05, seed=60.0,
    )

    # Quatre branches hautes qui portent les nuages du faîte.
    def upper_branch(t_attach, target, seed):
        q, _ = tc.polyline_at(leader_pts, t_attach)
        end = np.array([target[0], target[1], target[2] - target[3] * 0.55])
        mid = (q + end) * 0.5 + up * 0.22
        pts = tc.cubic_bezier(q, q + (end - q) * 0.30 + up * 0.16, mid, end, 6)
        radii = [0.070, 0.058, 0.046, 0.036, 0.028, 0.020]
        tc.add_tube(
            bark, pts, radii, sides=5, uv_u=1.0, uv_v=0.9, color_fn=bark_tint, noise_amp=0.04, seed=seed,
        )

    for k, (dx, dy, dz, r, bonus) in enumerate(TOP_CLOUDS):
        add_mass([dx, dy, dz], r, bonus)
        if k > 0:
            upper_branch(0.42 + 0.12 * (k - 1), (dx, dy, dz, r), 62.0 + k)

    # Jeunes pousses vert tendre, discrètes, dans le bas de la couronne.
    for cx, cy, cz, r in GREEN_SHOOTS:
        jx = rng.uniform(-0.10, 0.10)
        jy = rng.uniform(-0.10, 0.10)
        add_mass([cx + jx, cy + jy, cz], r, 0.0, kind='green')

    # Deux rameaux nus à fourche qui dépassent de la couronne.
    def naked(z0, az, length, rise, bend, seed):
        axis, tr = trunk_at(z0)
        dd = polar(az)
        side = np.array([-dd[1], dd[0], 0.0])
        start = axis + dd * (tr * 0.85)
        p1 = start + dd * (length * 0.30) + side * (bend * 0.2) + up * (rise * 0.10)
        p2 = start + dd * (length * 0.68) + side * (bend * 0.8) + up * (rise * 0.55)
        p3 = start + dd * length + side * bend + up * rise
        pts = tc.cubic_bezier(start, p1, p2, p3, 6)
        radii = [0.055 + (0.016 - 0.055) * (i / 5.0) ** 0.8 for i in range(6)]
        tc.add_tube(
            bark, pts, radii, sides=5, uv_u=1.0, uv_v=0.9, color_fn=bark_tint, noise_amp=0.05, seed=seed,
        )
        q, _ = tc.polyline_at(pts, 0.60)
        fd = polar(az + (38.0 if seed > 70 else -38.0))
        fpts = tc.cubic_bezier(q, q + fd * 0.20 + up * 0.08, q + fd * 0.42 + up * 0.16, q + fd * 0.62 + up * 0.32, 4)
        tc.add_tube(
            bark, fpts, [0.030, 0.024, 0.018, 0.010], sides=4, uv_u=1.0, uv_v=0.9,
            color_fn=bark_tint, noise_amp=0.04, seed=seed + 1.0,
        )

    naked(2.30, 330.0, 1.55, 1.35, 0.25, 71.0)
    naked(2.55, 205.0, 1.25, 1.05, -0.22, 72.0)

    # Fleurs : chaque nuage reçoit un cœur rose et des cartes de grappes réparties en surface
    # (sphère de Fibonacci inclinée, enveloppe aplatie comme les nuages de l'esquisse).
    golden = math.pi * (3.0 - math.sqrt(5.0))
    max_tint = len(CARD_TINTS) - 1
    green_tints = [(0.44, 0.86, 0.40), (0.50, 0.92, 0.44), (0.58, 0.96, 0.48)]
    for center, radius, bonus, kind in masses:
        height_factor = min(max((center[2] - 2.6) / 3.4, 0.0), 1.0)
        if kind == 'green':
            core_shade = float(np.clip(0.98 + rng.uniform(-0.04, 0.04), 0.92, 1.06))
            core_tint = (core_shade * 0.50, core_shade * 0.88, core_shade * 0.42, 1.0)
            tc.add_core(cores, center, radius, rng, core_tint, rng.uniform(0.76, 0.84), flat=0.82)
            tints = green_tints
            card_count = 14
            card_size_base = 0.38
        else:
            core_shade = float(np.clip(0.98 + 0.05 * height_factor + rng.uniform(-0.03, 0.03), 0.93, 1.06))
            hue = rng.uniform(-0.025, 0.025)
            core_tint = (core_shade * (1.0 + hue), core_shade * (0.97 - hue * 0.5), core_shade * (0.97 - hue), 1.0)
            tc.add_core(cores, center, radius, rng, core_tint, rng.uniform(0.76, 0.82), flat=0.84)
            level = 0.70 + 2.30 * height_factor + bonus + rng.uniform(-0.30, 0.30)
            base_index = float(np.clip(level * max_tint / 3.0, 0.0, max_tint))
            indices = sorted({int(np.clip(round(base_index + off), 0, max_tint)) for off in (-1, 0, 1)})
            tints = [CARD_TINTS[i] for i in indices]
            card_count = 30 if radius >= 0.85 else 26 if radius >= 0.70 else 20
            card_size_base = 0.42 + 0.26 * radius

        spin = rng.uniform(0.0, 2.0 * math.pi)
        tilt = rng.uniform(-0.55, 0.55)
        ct, st = math.cos(tilt), math.sin(tilt)
        for i in range(card_count):
            t = min((i + rng.uniform(0.2, 0.8)) / card_count, 1.0)
            yy = 1.0 - 2.0 * t
            rr = math.sqrt(max(1.0 - yy * yy, 0.0))
            theta = golden * i + spin
            dx, dy, dz = rr * math.cos(theta), rr * math.sin(theta), yy
            direction = tc.normalize(np.array([dx, dy * ct - dz * st, dy * st + dz * ct]))
            distance = radius * rng.uniform(0.72, 0.96)
            local = direction * distance
            position = center + np.array([local[0], local[1], local[2] * 0.82])
            normal = direction * 0.85 + up * 0.55 + rng.normal(scale=0.24, size=3)
            size = float(np.clip(card_size_base + rng.uniform(-0.05, 0.06), 0.38, 0.74))
            cell = int(rng.integers(0, tc.SPRAY_CELLS))
            tint = tints[int(rng.integers(0, len(tints)))]
            jitter = rng.uniform(0.95, 1.07, size=3)
            tint_rgba = (
                min(tint[0] * float(jitter[0]), 1.24),
                min(tint[1] * float(jitter[1]), 1.24),
                min(tint[2] * float(jitter[2]), 1.24),
                1.0,
            )
            tc.add_card(cards, position, normal, size, tc.cell_uv(cell), tint_rgba, rng)

    return bark, cores, cards


def main():
    textures = {
        'leaf_atlas': make_blossom_atlas(BLOSSOM_PALETTE, seed=54011, background=(214, 160, 172)),
        'core': make_blossom_core_texture(seed=54014),
    }
    textures['bark'], textures['bark_normal'] = make_blossom_bark_textures(seed=54012)
    tc.export_tree('blossom_tree', 'BlossomTree', textures, build_blossom_tree(), BLEND_PATH, GLB_PATH)


if __name__ == '__main__':
    main()
