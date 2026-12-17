"""Génère weeping_willow : saule pleureur penché, couronne en ombrelle et rideaux (5e arbre).

Lancement :
  blender.exe -b --factory-startup --python art/blender/build_weeping_willow.py

Sorties (écrites par tree_common.export_tree) :
  art/blender/textures/weeping_willow_leaf_atlas.png  (feuillage : 16 ramilles retombantes RGBA)
  art/blender/textures/weeping_willow_core.jpg        (cœurs de masses, opaque)
  art/blender/textures/weeping_willow_bark.jpg        (écorce dédiée brun-gris, 1024²)
  art/blender/textures/weeping_willow_bark_normal.jpg (relief de l'écorce, normal map 1024²)
  art/blender/weeping_willow.blend                    (source, textures intégrées)
  public/assets/models/weeping_willow.glb             (modèle exporté)

Structure : même système que basic_tree et ancient_tree (écorce, cœurs opaques, cartes
alpha-testées), appliqué à la silhouette validée en esquisse :
- tronc penché vers l'est (+X) en courbe ample, qui se redresse au sommet (≈ 29°),
  évasement au pied et racines courtes qui s'étalent au sol ;
- 8 bras maîtres arqués en ombrelle, avec rameaux latéraux en éventail ;
- rideaux de feuillage retombants : cœurs allongés verticalement et cartes de ramilles
  pendantes accrochées le long des bras et des rameaux, qui descendent jusqu'à ≈ 1 m
  du sol en laissant voir le tronc sous la couronne ;
- faîte en dôme et épaules, feuillage vert jaune pâle.
Hauteur ≈ 9,5 m, envergure ≈ 9,2 m.

Conventions : Blender en Z haut, origine au centre de la base du tronc, échelle en mètres.
L'export glTF convertit en Y haut pour Three.js.
"""

import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tree_common as tc  # noqa: E402

BLEND_PATH = os.path.join(tc.ART_DIR, 'weeping_willow.blend')
GLB_PATH = os.path.join(tc.ROOT, 'public', 'assets', 'models', 'weeping_willow.glb')

# Palette de 10 verts (sRGB 0-255) : verts jaune pâle du saule, plus clairs que basic_tree.
LEAF_PALETTE = [
    (92, 112, 52),
    (104, 124, 58),
    (118, 136, 62),
    (132, 148, 68),
    (146, 160, 74),
    (160, 172, 82),
    (174, 184, 92),
    (98, 118, 64),
    (112, 132, 70),
    (138, 152, 66),
]
CORE_PALETTE = [
    (98, 118, 54),
    (110, 130, 58),
    (122, 142, 64),
    (134, 152, 70),
    (146, 162, 76),
    (114, 134, 72),
]
# Multiplicateurs de couleur (COLOR_0) pour les cartes : du vert profond au vert clair.
CARD_TINTS = [
    (0.84, 0.92, 0.88),
    (0.88, 0.94, 0.80),
    (0.97, 1.02, 0.90),
    (1.05, 1.08, 0.92),
    (1.15, 1.14, 0.86),
]

# Tronc penché vers l'est (+X) en courbe ample, qui se redresse un peu au sommet : (z, x, y, rayon).
TRUNK = [
    (-0.05, 0.00, 0.00, 0.78),
    (0.02, 0.00, 0.00, 0.58),
    (0.80, 0.30, 0.03, 0.47),
    (1.70, 0.88, 0.06, 0.41),
    (2.60, 1.62, 0.06, 0.37),
    (3.50, 2.38, 0.03, 0.33),
    (4.40, 3.00, -0.01, 0.30),
    (5.30, 3.40, -0.05, 0.27),
    (6.20, 3.48, -0.06, 0.23),
    (7.00, 3.25, -0.03, 0.18),
    (7.70, 2.90, 0.02, 0.13),
    (8.30, 2.62, 0.05, 0.07),
]

# Racines courtes qui s'étalent au sol : (azimut, longueur, rayon au départ, courbure latérale).
ROOTS = [
    (25.0, 1.35, 0.17, 0.10),
    (100.0, 1.05, 0.14, -0.08),
    (175.0, 1.25, 0.16, -0.10),
    (250.0, 1.40, 0.17, 0.10),
    (320.0, 1.10, 0.15, -0.09),
    (62.0, 0.80, 0.11, 0.06),
    (215.0, 0.85, 0.11, -0.06),
    (285.0, 0.72, 0.10, 0.05),
]

# Bras maîtres en ombrelle : (z départ, azimut, portée, montée, courbure, rameaux, bonus de teinte).
LIMBS = [
    (3.55, 190.0, 3.50, 0.55, 0.30, 2, -0.10),   # bras bas ouest (élargit l'ombrelle)
    (4.10, 200.0, 3.30, 0.65, -0.30, 2, -0.05),  # ouest
    (4.45, 22.0, 3.80, 0.85, 0.45, 2, 0.00),     # grand bras est, dans le sens de la pente
    (5.10, 95.0, 2.90, 0.80, 0.30, 1, 0.12),     # nord (arrière)
    (5.35, 255.0, 2.95, 0.80, -0.30, 1, 0.10),   # sud (avant)
    (6.10, 50.0, 2.80, 0.70, -0.25, 1, 0.20),    # nord-est haut
    (6.45, 175.0, 2.70, 0.70, 0.30, 1, 0.20),    # ouest haut
    (7.00, 305.0, 2.05, 0.55, 0.20, 1, 0.28),    # sud-est haut
]

# Faîte : dôme et épaules autour du sommet du tronc : (dx, dy, dz, rayon, bonus).
DOME_PADS = [
    (0.0, 0.0, 0.38, 1.18, 0.55),
    (-0.62, -0.20, 0.02, 0.86, 0.45),
    (0.58, 0.26, -0.04, 0.86, 0.40),
    (-0.06, 0.55, -0.18, 0.78, 0.35),
    (-0.08, -0.58, -0.22, 0.76, 0.35),
    # Coussinets de liaison sous le dôme, pour que le faîte ne flotte pas au-dessus des rideaux.
    (-0.24, 0.10, -0.66, 0.88, 0.30),
    (-0.88, -0.14, -0.40, 0.78, 0.30),
    (0.46, 0.10, -0.74, 0.76, 0.35),
]


# ---------------------------------------------------------------------------
# Textures procédurales dédiées au saule
# ---------------------------------------------------------------------------

def draw_willow_leaf(buf, cx, cy, angle, length, width, color):
    """Peint une feuille de saule étroite et allongée (ellipse fine, nervure plus sombre)."""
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
    profile = np.clip(1.0 - u * u, 0.0, 1.0) ** 0.62 * (1.0 - 0.20 * u)
    edge = np.clip((profile - np.abs(v)) * width / 1.6, 0.0, 1.0)
    edge *= np.clip((1.0 - np.abs(u)) * length / 1.6, 0.0, 1.0)
    alpha = edge
    shade = (0.76 + 0.40 * (1.0 - np.abs(v) / np.maximum(profile, 1e-3))) * (0.86 + 0.30 * u)
    vein = np.exp(-((v / 0.11) ** 2)) * 0.18
    base = np.array(color, dtype=np.float32) / 255.0
    rgb = np.clip(base[None, None, :] * (shade - vein)[..., None], 0.0, 1.0)
    region = buf[y0:y1, x0:x1]
    a3 = alpha[..., None]
    region[..., :3] = rgb * a3 + region[..., :3] * (1.0 - a3)
    region[..., 3:4] = a3 + region[..., 3:4] * (1.0 - a3)


def draw_willow_strand(buf, ox, oy, size, rng, palette, x_start, x_end, ctrl, leaf_count, len_lo, len_hi, pad):
    """Peint un brin pendant : rameau grêle du haut de la cellule vers le bas, feuilles étroites alternées."""
    margin = pad
    x0 = ox + size * x_start
    y0 = oy + size * 0.965
    x2 = ox + size * x_end
    y2 = oy + size * 0.045
    x1 = ox + size * ((x_start + x_end) * 0.5 + ctrl)
    y1 = oy + size * 0.50

    def bez(t):
        s = 1.0 - t
        return (
            s * s * x0 + 2.0 * s * t * x1 + t * t * x2,
            s * s * y0 + 2.0 * s * t * y1 + t * t * y2,
        )

    # Rameau grêle : petits traits brun-vert le long de la courbe.
    twig_color = (84, 76, 42)
    for i in range(15):
        t = (i + 0.5) / 15.0
        px, py = bez(t)
        qx, qy = bez(min(t + 0.05, 1.0))
        angle = math.atan2(qy - py, qx - px)
        draw_willow_leaf(buf, px, py, angle, size * 0.050, size * 0.009, twig_color)

    leaves = []
    for i in range(leaf_count):
        t = 0.05 + 0.90 * (i + 0.5) / leaf_count
        px, py = bez(t)
        qx, qy = bez(min(t + 0.05, 1.0))
        tangent = math.atan2(qy - py, qx - px)
        side = 1.0 if i % 2 == 0 else -1.0
        spread = rng.uniform(0.35, 0.95)
        angle = tangent + side * spread + rng.uniform(-0.18, 0.18)
        # Feuilles longues et étroites : largeur ≈ 22 % de la longueur.
        length = size * rng.uniform(len_lo, len_hi)
        width = length * rng.uniform(0.20, 0.25)
        cx = px + math.cos(angle) * length * 0.82
        cy = py + math.sin(angle) * length * 0.82
        cx = min(max(cx, ox + margin + length * 0.7), ox + size - margin - length * 0.7)
        cy = min(max(cy, oy + margin + length * 0.7), oy + size - margin - length * 0.7)
        color = palette[int(rng.integers(0, len(palette)))]
        leaves.append((color, cx, cy, angle, length, width))

    # Pointe du brin : deux petites feuilles en éventail.
    tx, ty = bez(0.985)
    tqx, tqy = bez(0.95)
    tip_tangent = math.atan2(ty - tqy, tx - tqx)
    for k in (-1.0, 1.0):
        angle = tip_tangent + k * 0.42 + rng.uniform(-0.15, 0.15)
        length = size * rng.uniform(len_lo * 0.9, len_hi * 0.95)
        width = length * rng.uniform(0.20, 0.24)
        cx = min(max(tx + math.cos(angle) * length * 0.7, ox + margin + length * 0.7), ox + size - margin - length * 0.7)
        cy = min(max(ty + math.sin(angle) * length * 0.7, oy + margin + length * 0.7), oy + size - margin - length * 0.7)
        leaves.append((palette[int(rng.integers(0, len(palette)))], cx, cy, angle, length, width))

    # Feuilles sombres d'abord, feuilles claires par-dessus.
    leaves.sort(key=lambda leaf: 0.3 * leaf[0][0] + 0.6 * leaf[0][1] + 0.1 * leaf[0][2])
    for color, cx, cy, angle, length, width in leaves:
        draw_willow_leaf(buf, cx, cy, angle, length, width, color)


def draw_willow_spray(buf, ox, oy, size, rng, palette, pad):
    """Peint une ramille retombante aérée : trois brins pendants partant du même point d'attache."""
    # Brin central, puis deux brins latéraux plus courts qui s'écartent en tombant.
    draw_willow_strand(
        buf, ox, oy, size, rng, palette, 0.50 + rng.uniform(-0.04, 0.04), 0.52 + rng.uniform(-0.07, 0.07),
        rng.uniform(-0.10, 0.10), 11, 0.105, 0.160, pad,
    )
    draw_willow_strand(
        buf, ox, oy, size, rng, palette, 0.47 + rng.uniform(-0.04, 0.04), 0.21 + rng.uniform(-0.06, 0.06),
        rng.uniform(-0.16, 0.02), 7, 0.085, 0.130, pad,
    )
    draw_willow_strand(
        buf, ox, oy, size, rng, palette, 0.53 + rng.uniform(-0.04, 0.04), 0.80 + rng.uniform(-0.06, 0.06),
        rng.uniform(-0.02, 0.16), 7, 0.085, 0.130, pad,
    )


def make_willow_leaf_atlas(palette, seed, background):
    """Atlas 4x4 : 16 ramilles retombantes de feuilles de saule sur fond transparent (3 verts par ramille)."""
    rng = np.random.default_rng(seed)
    buf = np.zeros((tc.ATLAS_SIZE, tc.ATLAS_SIZE, 4), dtype=np.float32)
    # Fond vert (et non noir) pour éviter les liserés sombres au filtrage des bords transparents.
    buf[..., 0] = background[0] / 255.0
    buf[..., 1] = background[1] / 255.0
    buf[..., 2] = background[2] / 255.0
    buf[..., 3] = 0.0

    for cell in range(tc.SPRAY_CELLS):
        col = cell % tc.ATLAS_GRID
        row = cell // tc.ATLAS_GRID
        ox = col * tc.CELL
        oy = row * tc.CELL
        picks = rng.choice(len(palette), size=3, replace=False)
        spray_palette = [palette[int(i)] for i in picks]
        draw_willow_spray(buf, ox, oy, tc.CELL, rng, spray_palette, pad=tc.CELL_INSET)

    return np.clip(buf * 255.0 + 0.5, 0, 255).astype(np.uint8)


def make_willow_bark_textures(size=1024, seed=20292):
    """Écorce dédiée du saule : brun-gris foncé, sillons verticaux profonds et petites gerçures en losange."""
    rng = np.random.default_rng(seed)
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32)
    u = xs / size * 2.0 * math.pi
    v = ys / size * 2.0 * math.pi

    # Plaques et sillons verticaux ondulés (fréquences entières : texture répétable).
    ridges = np.zeros((size, size), dtype=np.float32)
    for freq, amp, wobble_freq, wobble_v in [
        (2, 0.28, 1.3, 1),
        (3, 0.25, 1.1, 2),
        (5, 0.20, 1.3, 2),
        (8, 0.14, 1.1, 3),
        (13, 0.09, 1.0, 4),
        (21, 0.06, 0.9, 5),
    ]:
        phase = rng.uniform(0.0, 2.0 * math.pi)
        wobble = wobble_freq * np.sin(v * wobble_v + rng.uniform(0.0, 2.0 * math.pi))
        wobble += 0.55 * wobble_freq * np.sin(v * (wobble_v + 2) + rng.uniform(0.0, 2.0 * math.pi))
        ridges += amp * np.sin(freq * u + phase + wobble)
    ridge_h = (ridges - ridges.min()) / (ridges.max() - ridges.min())
    plates = ridge_h ** 0.88
    fissure = np.clip((0.36 - ridge_h) / 0.36, 0.0, 1.0) ** 1.25

    # Gerçures ondulées en travers des sillons (réseau irrégulier, pas de losanges réguliers).
    cross_a = np.sin(3.0 * u + 5.0 * v + 1.3 * np.sin(v * 2.0 + 0.3) + 0.9 * np.sin(2.0 * v * 0.5 + u + 1.4))
    cross_b = np.sin(4.0 * u - 4.0 * v + 1.1 * np.sin(v * 3.0 + 1.1) + 0.8 * np.sin(u - 2.0 * v + 0.5))
    check = cross_a + 0.8 * cross_b
    crack = np.clip(1.0 - np.abs(check) / 0.26, 0.0, 1.0) ** 1.6
    crack *= 0.35 + 0.65 * (0.5 + 0.5 * np.sin(v * 1.0 + 0.4 * np.sin(u * 2.0)))
    crack = (crack + np.roll(crack, 1, 0) + np.roll(crack, 1, 1)) / 3.0

    # Stries fines et grain, en suivant les sillons.
    striation = 0.5 + 0.5 * np.sin(32.0 * u + 2.2 * np.sin(v * 3.0 + 0.4) + 0.8 * np.sin(v * 7.0 + 1.3))
    striation *= 0.55 + 0.45 * np.sin(53.0 * u + 1.7 * np.sin(v * 5.0 + 2.1) + 0.9)
    grain = rng.random((size, size)).astype(np.float32)
    grain = (grain + np.roll(grain, 1, 0) + np.roll(grain, 1, 1) + np.roll(grain, 2, 0)) / 4.0
    grain = (grain - grain.min()) / (grain.max() - grain.min())

    height = 0.70 * plates + 0.16 * striation + 0.14 * grain
    height = height * (1.0 - 0.56 * fissure) * (1.0 - 0.15 * crack)
    height = (height - height.min()) / (height.max() - height.min())

    # Couleur brun-gris foncé : creux presque noirs, plaques brun-gris, arêtes gris clair.
    dark = np.array([30, 24, 19], dtype=np.float32)
    mid = np.array([84, 72, 58], dtype=np.float32)
    light = np.array([136, 122, 102], dtype=np.float32)
    t = height[..., None]
    color = np.where(t < 0.5, dark + (mid - dark) * (t / 0.5), mid + (light - mid) * ((t - 0.5) / 0.5))
    tone = 0.5 + 0.5 * np.sin(u * 1.0 + 0.9) * np.sin(v * 2.0 + 0.5)
    color *= (0.92 + 0.15 * tone)[..., None]
    # Légère teinte gris-vert (lichen) dans les creux, discrète.
    lichen_noise = np.sin(u * 2.0 + 0.7) * np.sin(v * 3.0 + 1.9) + 0.6 * np.sin(u * 5.0 - v * 2.0 + 0.3)
    lichen = np.clip((lichen_noise - 0.62) / 0.55, 0.0, 1.0) * (0.5 + 0.5 * fissure) * 0.30
    lichen_color = np.array([96, 104, 80], dtype=np.float32)
    color = color * (1.0 - lichen[..., None]) + lichen_color * lichen[..., None]
    color *= (1.0 - 0.45 * fissure)[..., None]

    albedo = np.zeros((size, size, 3), dtype=np.uint8)
    albedo[...] = np.clip(color + 0.5, 0.0, 255.0).astype(np.uint8)

    # Normal map dérivée de la hauteur (+U vers la droite, +V vers le haut).
    dh_du = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dh_dv = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    strength = 36.0
    nx = -dh_du * strength
    ny = -dh_dv * strength
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
    normal = np.zeros((size, size, 3), dtype=np.uint8)
    normal[..., 0] = np.clip((nx * inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    normal[..., 1] = np.clip((ny * inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    normal[..., 2] = np.clip((inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return albedo, normal


# ---------------------------------------------------------------------------
# Géométrie du saule
# ---------------------------------------------------------------------------

def trunk_flare(angle, z, _ring):
    """Évasement du pied en grosses racines qui tournent un peu avec la hauteur."""
    height = max(z, 0.0)
    twist = height * 0.9
    lobe_a = (0.5 + 0.5 * math.cos(3.0 * (angle + twist) + 0.6)) ** 1.6
    lobe_b = (0.5 + 0.5 * math.cos(4.0 * (angle + twist) + 2.1)) ** 1.8
    return 1.0 + math.exp(-height / 0.42) * (0.34 * lobe_a + 0.18 * lobe_b)


def bark_tint(point, u):
    """Teinte de l'écorce : plus claire en hauteur, mousse verdâtre discrète sur le bas du tronc."""
    t = min(max(point[2] / 5.0, 0.0), 1.0)
    r = 0.84 + 0.16 * t
    g = 0.86 + 0.14 * t
    b = 0.84 + 0.16 * t
    if point[2] < 0.7:
        ang = u * 2.0 * math.pi
        patch = 0.5 + 0.5 * math.sin(ang * 3.0 + 0.9) * math.sin(point[2] * 6.0 + 0.4)
        moss = max(0.0, 1.0 - max(point[2], 0.0) / 0.7) * patch * 0.55
        r *= 1.0 - 0.30 * moss
        g *= 1.0 + 0.03 * moss
        b *= 1.0 - 0.42 * moss
    return (r, g, b, 1.0)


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


def add_hanging_card(cards, center, normal, down, height, uv_rect, tint, rng):
    """Carte de ramille retombante : quad vertical, le haut de la cellule en haut, rameau vers le bas."""
    n = tc.normalize(np.array(normal, dtype=np.float64))
    g = np.array(down, dtype=np.float64)
    t = g - n * float(np.dot(g, n))
    if float(np.linalg.norm(t)) < 0.2:
        ref = np.array([0.0, 0.0, -1.0])
        t = ref - n * float(np.dot(ref, n))
    if float(np.linalg.norm(t)) < 1e-6:
        t = np.array([0.0, 0.0, -1.0])
    t = tc.normalize(t)
    b = tc.normalize(np.cross(n, t))
    half_h = height * 0.5
    half_w = height * 0.30
    top_left = center - t * half_h - b * half_w
    top_right = center - t * half_h + b * half_w
    bottom_right = center + t * half_h + b * half_w
    bottom_left = center + t * half_h - b * half_w
    u0, v0, cs = uv_rect
    if bool(rng.integers(0, 2)):
        uvs = [(u0 + cs, v0 + cs), (u0, v0 + cs), (u0, v0), (u0 + cs, v0)]
    else:
        uvs = [(u0, v0 + cs), (u0 + cs, v0 + cs), (u0 + cs, v0), (u0, v0)]
    indices = [cards.vert(corner) for corner in (top_left, top_right, bottom_right, bottom_left)]
    cards.face(tuple(indices), uvs, [tint] * 4, smooth=False)


def build_weeping_willow():
    bark = tc.MeshBuilder()
    cores = tc.MeshBuilder()
    cards = tc.MeshBuilder()
    rng = np.random.default_rng(20295)
    up = np.array([0.0, 0.0, 1.0])

    def polar(deg):
        rad = math.radians(deg)
        return np.array([math.cos(rad), math.sin(rad), 0.0])

    # Coussins du faîte : (centre, rayon, bonus de teinte).
    masses = []

    def add_mass(center, radius, bonus):
        masses.append((np.array(center, dtype=np.float64), float(radius), bonus))

    # Rideaux retombants : (x haut, y haut, z haut, z bas, demi-largeur, bonus, dérive x, dérive y).
    strands = []

    def add_strand(top, z_bot, width, bonus, drift):
        strands.append((
            float(top[0]), float(top[1]), float(top[2]), float(z_bot), float(width), float(bonus),
            float(drift[0]), float(drift[1]),
        ))

    # Tronc penché, en courbe ample, évasement au pied.
    trunk_points = [(x, y, z) for z, x, y, _r in TRUNK]
    trunk_radii = [r for *_rest, r in TRUNK]
    tc.add_tube(
        bark, trunk_points, trunk_radii, sides=14, uv_u=2.0, uv_v=0.8, color_fn=bark_tint,
        fixed_frame=True, flare_fn=trunk_flare, cap_end=False, noise_amp=0.05, seed=1.0,
    )

    # Racines courtes qui s'étalent au sol.
    axis, radius = trunk_at(0.35)
    for k, (az, length, r0, curl) in enumerate(ROOTS):
        dd = polar(az)
        side = np.array([-dd[1], dd[0], 0.0])
        start = axis + dd * (radius * 0.78)
        p1 = start + dd * (length * 0.20) + side * (curl * 0.20) + up * (-0.10)
        p2 = start + dd * (length * 0.58) + side * (curl * 0.90) + up * (-0.26)
        p3 = start + dd * length + side * (curl * 0.55) + up * (-0.34)
        rpts = tc.cubic_bezier(start, p1, p2, p3, 5)
        radii = [r0, r0 * 0.84, r0 * 0.66, r0 * 0.46, 0.035]
        tc.add_tube(
            bark, rpts, radii, sides=5, uv_u=1.0, uv_v=0.9, color_fn=bark_tint, noise_amp=0.06, seed=80.0 + k,
        )

    def arch_limb(z0, az, reach, rise, bend, branches, seed, bonus):
        axis, tr = trunk_at(z0)
        dd = polar(az)
        side = np.array([-dd[1], dd[0], 0.0])
        start = axis + dd * (tr * 0.70)
        # Port en ombrelle : monte, s'étend, puis retombe au bout.
        p1 = start + dd * (reach * 0.22) + side * (bend * 0.10) + up * (rise * 0.75)
        p2 = start + dd * (reach * 0.62) + side * (bend * 0.65) + up * (rise * 1.05)
        p3 = start + dd * reach + side * bend + up * (rise - 0.95)
        pts = tc.cubic_bezier(start, p1, p2, p3, 9)
        r0 = max(tr * 0.55, 0.06)
        radii = [r0 + (0.035 - r0) * (i / 8.0) ** 0.8 for i in range(9)]
        tc.add_tube(
            bark, pts, radii, sides=7, uv_u=1.0, uv_v=0.9, color_fn=bark_tint, noise_amp=0.05, seed=seed,
        )
        # Rameaux latéraux en éventail, chacun porteur de rideaux.
        for k in range(branches):
            t = 0.42 + 0.28 * k
            q, _ = tc.polyline_at(pts, t)
            q_r = r0 + (0.035 - r0) * (t ** 0.8)
            sgn = 1.0 if (k + int(seed)) % 2 == 0 else -1.0
            sd = polar(az + sgn * rng.uniform(34.0, 52.0))
            slen = reach * rng.uniform(0.32, 0.42)
            tip = q + sd * slen + up * rng.uniform(-0.25, 0.15)
            spts = tc.cubic_bezier(
                q, q + sd * (slen * 0.4) + up * 0.30, q + sd * (slen * 0.8) + up * 0.20, tip, 5,
            )
            sr0 = max(q_r * 0.62, 0.040)
            sradii = [sr0 + (0.020 - sr0) * (i / 4.0) for i in range(5)]
            tc.add_tube(
                bark, spts, sradii, sides=5, uv_u=1.0, uv_v=0.9, color_fn=bark_tint, noise_amp=0.04,
                seed=seed + 2.0 + k,
            )
            for tt in (0.55, 0.95):
                qq, _ = tc.polyline_at(spts, tt)
                add_strand(
                    qq + up * 0.10, 1.25 + rng.uniform(0.0, 0.35), 0.40 + rng.uniform(0.0, 0.06), bonus,
                    (sd[0] * 0.30, sd[1] * 0.30),
                )
        # Rideaux le long du bras, espacés ; les plus proches du tronc tombent moins bas.
        for tt in (0.32, 0.50, 0.68, 0.86, 1.0):
            q, _ = tc.polyline_at(pts, tt)
            lat = side * rng.uniform(-0.30, 0.30)
            floor = 1.15 + 0.80 * (1.0 - tt) + rng.uniform(0.0, 0.35)
            top = q + lat + up * 0.15
            add_strand(
                top, floor, 0.41 + rng.uniform(0.0, 0.07), bonus, (dd[0] * 0.35, dd[1] * 0.35),
            )
        return pts

    for index, (z0, az, reach, rise, bend, branches, bonus) in enumerate(LIMBS):
        arch_limb(z0, az, reach, rise, bend, branches, 10.0 + index, bonus)

    # Faîte : dôme, épaules et coussinets de liaison, puis courts rideaux autour du sommet.
    top = trunk_at(8.25)[0]
    for dx, dy, dz, r, bonus in DOME_PADS:
        add_mass(np.array([top[0] + dx, top[1] + dy, top[2] + dz]), r, bonus)
    for k in range(5):
        ang = math.radians(k * 72.0 + 20.0)
        cx = top[0] + math.cos(ang) * 0.95
        cy = top[1] + math.sin(ang) * 0.90
        add_strand(
            np.array([cx, cy, top[2] - 0.10]), 3.5 + rng.uniform(0.0, 0.5), 0.40, 0.15,
            (math.cos(ang) * 0.35, math.sin(ang) * 0.35),
        )

    max_tint = len(CARD_TINTS) - 1

    def pick_tints(center_z, bonus):
        height_factor = min(max((center_z - 1.8) / 6.6, 0.0), 1.0)
        level = 0.45 + 2.65 * height_factor + bonus + rng.uniform(-0.35, 0.35)
        base_index = float(np.clip(level * max_tint / 3.0, 0.0, max_tint))
        indices = sorted({int(np.clip(round(base_index + off), 0, max_tint)) for off in (-1, 0, 1)})
        return [CARD_TINTS[i] for i in indices]

    def card_tint(tints):
        tint = tints[int(rng.integers(0, len(tints)))]
        jitter = rng.uniform(0.95, 1.07, size=3)
        return (
            min(tint[0] * float(jitter[0]), 1.24),
            min(tint[1] * float(jitter[1]), 1.24),
            min(tint[2] * float(jitter[2]), 1.24),
            1.0,
        )

    gold = math.pi * (3.0 - math.sqrt(5.0))

    # Rideaux : deux cœurs allongés empilés + cartes pendantes autour.
    for x, y, z_top, z_bot, width, bonus, dx, dy in strands:
        if z_top - z_bot < 1.6:
            z_bot = max(0.85, z_top - 1.6)
        span = z_top - z_bot
        if span <= 0.3:
            continue
        sh = math.hypot(dx, dy)
        if sh > 1e-6:
            ux, uy = dx / sh, dy / sh
        else:
            ux, uy = math.cos(rng.uniform(0.0, 2.0 * math.pi)), math.sin(rng.uniform(0.0, 2.0 * math.pi))
        down = tc.normalize(np.array([dx, dy, -span]))
        tints = pick_tints(z_top - span * 0.5, bonus)
        card_height = float(np.clip(span * 0.27, 0.80, 1.20))

        # Deux cœurs verticaux, plus sombres que les cartes : ombre intérieure du rideau.
        for seg in range(2):
            t_mid = 0.26 + 0.46 * seg
            cz = z_top - span * t_mid
            cx = x + dx * t_mid
            cy = y + dy * t_mid
            rz = span * 0.26
            rx = width * (1.0 - 0.08 * t_mid) * 0.68
            height_factor = min(max((cz - 1.8) / 6.6, 0.0), 1.0)
            core_shade = float(np.clip(0.86 + 0.05 * height_factor + rng.uniform(-0.03, 0.03), 0.82, 0.94))
            hue = rng.uniform(-0.03, 0.03)
            core_tint = (core_shade * (0.96 + hue), core_shade, core_shade * (0.86 - hue), 1.0)
            tc.add_core(cores, np.array([cx, cy, cz]), rx / 0.72, rng, core_tint, 0.72, flat=rz / rx)

        # Cartes pendantes réparties sur la hauteur du rideau, en colimaçon (angle d'or) pour éviter
        # les rangées alignées ; orientation verticale légèrement oscillante.
        card_count = 9 if span >= 3.4 else 7
        spin = rng.uniform(0.0, 2.0 * math.pi)
        for i in range(card_count):
            t = 0.05 + 0.90 * (i + rng.uniform(0.25, 0.75)) / card_count
            az = spin + gold * i + rng.uniform(-0.20, 0.20)
            radial = np.array([math.cos(az), math.sin(az), 0.0])
            tangential = np.array([-radial[1], radial[0], 0.0])
            rx = width * (1.0 - 0.08 * t) * 0.74
            center = np.array([x + dx * t, y + dy * t, z_top - span * t]) + radial * rx
            normal = radial * 0.9 + tangential * rng.uniform(-0.35, 0.35) + up * rng.uniform(-0.20, 0.20)
            height = card_height * rng.uniform(0.84, 1.16)
            down = tc.normalize(np.array([dx + rng.uniform(-0.10, 0.10), dy + rng.uniform(-0.10, 0.10), -span]))
            cell = int(rng.integers(0, tc.SPRAY_CELLS))
            add_hanging_card(cards, center, normal, down, height, tc.cell_uv(cell), card_tint(tints), rng)

    # Faîte : chaque coussin reçoit un cœur et des cartes de ramilles en surface (sphère de Fibonacci).
    for center, radius, bonus in masses:
        height_factor = min(max((center[2] - 2.2) / 7.2, 0.0), 1.0)
        core_shade = float(np.clip(0.95 + 0.05 * height_factor + rng.uniform(-0.03, 0.03), 0.90, 1.03))
        hue = rng.uniform(-0.03, 0.03)
        core_tint = (core_shade * (0.97 + hue), core_shade, core_shade * (0.88 - hue), 1.0)
        tc.add_core(cores, center, radius, rng, core_tint, rng.uniform(0.70, 0.76), flat=0.82)
        tints = pick_tints(center[2] + 0.8, bonus)
        card_count = 24 if radius >= 1.0 else 20 if radius >= 0.80 else 14
        spin = rng.uniform(0.0, 2.0 * math.pi)
        tilt = rng.uniform(-0.5, 0.5)
        ct, st = math.cos(tilt), math.sin(tilt)
        for i in range(card_count):
            t = min((i + rng.uniform(0.2, 0.8)) / card_count, 1.0)
            yy = 1.0 - 2.0 * t
            rr = math.sqrt(max(1.0 - yy * yy, 0.0))
            theta = gold * i + spin
            ddx, ddy, ddz = rr * math.cos(theta), rr * math.sin(theta), yy
            direction = tc.normalize(np.array([ddx, ddy * ct - ddz * st, ddy * st + ddz * ct]))
            # Pas de cartes sous les coussins (faces sombres inutiles sous le feuillage).
            if direction[2] < -0.50:
                continue
            position = center + direction * (radius * rng.uniform(0.72, 0.96))
            normal = direction * 0.85 + up * 0.55 + rng.normal(scale=0.25, size=3)
            size = float(np.clip(rng.uniform(0.46, 0.66) + 0.07 * radius, 0.44, 0.78))
            cell = int(rng.integers(0, tc.SPRAY_CELLS))
            tc.add_card(cards, position, normal, size, tc.cell_uv(cell), card_tint(tints), rng)

    return bark, cores, cards


def main():
    textures = {
        'leaf_atlas': make_willow_leaf_atlas(LEAF_PALETTE, seed=20291, background=(128, 146, 70)),
        'core': tc.make_core_texture(CORE_PALETTE, dark=(100, 120, 56), light=(148, 164, 86), seed=20294),
    }
    textures['bark'], textures['bark_normal'] = make_willow_bark_textures(seed=20292)
    tc.export_tree('weeping_willow', 'WeepingWillow', textures, build_weeping_willow(), BLEND_PATH, GLB_PATH)


if __name__ == '__main__':
    main()
