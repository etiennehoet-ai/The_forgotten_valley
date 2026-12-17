"""Génère ginkgo : ginkgo doré en colonne, étages de branches montantes (5e arbre).

Lancement :
  blender.exe -b --factory-startup --python art/blender/build_ginkgo.py

Sorties (écrites par tree_common.export_tree) :
  art/blender/textures/ginkgo_leaf_atlas.png  (feuillage : 16 grappes de feuilles en éventail RGBA)
  art/blender/textures/ginkgo_core.jpg        (cœurs de masses, opaque)
  art/blender/textures/ginkgo_bark.jpg        (écorce dédiée gris-brun, 1024²)
  art/blender/textures/ginkgo_bark_normal.jpg (relief de l'écorce, normal map 1024²)
  art/blender/ginkgo.blend                    (source, textures intégrées)
  public/assets/models/ginkgo.glb             (modèle exporté)

Structure : même système que basic_tree, sparse_tree, slender_conifer et ancient_tree
(écorce, cœurs opaques, cartes alpha-testées), appliqué à la silhouette validée en
esquisse :
- tronc droit à léger serpentement, évasement discret, 4 courtes racines, quelques
  branchettes nues sous la couronne ;
- 27 branches montantes réparties en 8 étages irréguliers (azimuts et hauteurs variés),
  longueur décroissante avec la hauteur, rameau secondaire sur les branches basses ;
- coussins dorés le long du tronc et au bout des branches, cœurs opaques et cartes de
  grappes de feuilles en éventail ;
- feuilles de ginkgo bilobées à nervures rayonnantes dessinées dans l'atlas, palette
  du vieil or ocre (bas, intérieur) au jaune clair (haut, extérieur) ;
- écorce dédiée gris-brun à longues fissures verticales.
Hauteur ≈ 11,6 m, envergure ≈ 5 m.

Conventions : Blender en Z haut, origine au centre de la base du tronc, échelle en mètres.
L'export glTF convertit en Y haut pour Three.js.
"""

import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tree_common as tc  # noqa: E402

BLEND_PATH = os.path.join(tc.ART_DIR, 'ginkgo.blend')
GLB_PATH = os.path.join(tc.ROOT, 'public', 'assets', 'models', 'ginkgo.glb')

# Palette de 10 ors (sRGB 0-255) : ocre profond, or moyen, jaune clair.
LEAF_PALETTE = [
    (182, 128, 30),
    (196, 142, 34),
    (208, 154, 38),
    (220, 168, 42),
    (230, 180, 46),
    (238, 192, 52),
    (244, 202, 60),
    (250, 214, 72),
    (216, 164, 38),
    (242, 208, 66),
]
CORE_PALETTE = [
    (180, 130, 36),
    (192, 142, 40),
    (204, 154, 44),
    (216, 166, 48),
    (226, 178, 52),
    (196, 146, 42),
]
# Multiplicateurs de couleur (COLOR_0) pour les cartes : de l'or profond au jaune clair.
CARD_TINTS = [
    (0.90, 0.88, 0.80),
    (0.96, 0.95, 0.86),
    (1.02, 1.02, 0.94),
    (1.10, 1.08, 0.98),
    (1.20, 1.16, 1.02),
]

# Tronc : (z, x, y, rayon), du pied au sommet.
TRUNK = [
    (-0.25, 0.00, 0.00, 0.50),
    (0.02, 0.00, 0.00, 0.44),
    (0.60, 0.02, 0.01, 0.40),
    (1.50, 0.06, 0.03, 0.36),
    (2.40, 0.05, 0.00, 0.335),
    (3.20, 0.02, -0.02, 0.31),
    (4.10, -0.01, 0.00, 0.285),
    (5.00, -0.03, 0.02, 0.265),
    (5.90, 0.00, 0.02, 0.245),
    (6.80, 0.03, 0.00, 0.22),
    (7.70, 0.02, 0.01, 0.185),
    (8.60, 0.00, 0.02, 0.15),
    (9.40, 0.01, 0.00, 0.11),
    (10.10, 0.02, 0.00, 0.07),
    (10.55, 0.02, 0.00, 0.03),
]

# Branches montantes, une par hauteur et par azimut (aucun étage symétrique) :
# (z de départ, azimut, portée, montée du bout, courbure latérale, rayon du coussin, bonus de teinte).
BRANCHES = [
    (4.20, 14.0, 0.85, 0.82, 0.10, 0.72, -0.24),
    (4.35, 100.0, 0.82, 0.80, -0.10, 0.70, -0.22),
    (4.22, 192.0, 0.88, 0.85, 0.11, 0.74, -0.22),
    (4.40, 280.0, 0.84, 0.82, -0.10, 0.70, -0.20),
    (4.95, 52.0, 1.12, 0.95, 0.13, 0.84, -0.12),
    (5.10, 140.0, 1.08, 0.92, -0.12, 0.82, -0.10),
    (5.00, 228.0, 1.16, 0.98, 0.13, 0.86, -0.10),
    (5.20, 318.0, 1.05, 0.92, -0.12, 0.82, -0.08),
    (5.70, 30.0, 1.24, 0.96, 0.14, 0.88, 0.00),
    (5.85, 115.0, 1.22, 0.94, -0.13, 0.86, 0.00),
    (5.78, 200.0, 1.28, 1.00, 0.14, 0.88, 0.02),
    (5.95, 290.0, 1.20, 0.94, -0.13, 0.86, 0.05),
    (6.55, 68.0, 1.22, 0.94, 0.13, 0.86, 0.08),
    (6.70, 155.0, 1.18, 0.90, -0.12, 0.84, 0.10),
    (6.62, 245.0, 1.24, 0.96, 0.12, 0.86, 0.10),
    (6.82, 338.0, 1.16, 0.90, -0.12, 0.82, 0.12),
    (7.38, 10.0, 1.10, 0.88, 0.11, 0.80, 0.16),
    (7.45, 128.0, 1.08, 0.86, -0.11, 0.78, 0.18),
    (7.55, 250.0, 1.12, 0.90, 0.11, 0.80, 0.18),
    (8.05, 82.0, 0.94, 0.82, 0.10, 0.74, 0.22),
    (8.15, 195.0, 0.92, 0.80, -0.10, 0.72, 0.24),
    (8.22, 315.0, 0.90, 0.82, 0.10, 0.72, 0.26),
    (8.70, 35.0, 0.74, 0.76, 0.09, 0.66, 0.30),
    (8.78, 160.0, 0.72, 0.74, -0.09, 0.64, 0.32),
    (8.82, 268.0, 0.72, 0.76, 0.09, 0.64, 0.32),
    (9.28, 100.0, 0.56, 0.72, 0.07, 0.60, 0.38),
    (9.36, 235.0, 0.54, 0.70, -0.07, 0.58, 0.40),
]

# Coussins qui garnissent le fût : (hauteur, rayon, bonus de teinte).
COLUMN_PADS = [
    (4.55, 0.80, -0.30),
    (5.35, 0.92, -0.30),
    (6.15, 0.98, -0.28),
    (6.95, 0.94, -0.26),
    (7.75, 0.86, -0.24),
    (8.50, 0.78, -0.20),
    (9.20, 0.70, -0.14),
    (9.85, 0.62, -0.05),
]

# Branchettes nues sous la couronne : (z, azimut, longueur).
STUBS = [(2.70, 40.0, 0.30), (3.15, 160.0, 0.34), (3.55, 285.0, 0.32), (3.85, 95.0, 0.28)]

# Racines courtes : (azimut, longueur).
ROOTS = [(35.0, 0.85), (130.0, 0.70), (215.0, 0.90), (310.0, 0.72)]


def trunk_flare(angle, z, _ring):
    """Évasement discret du pied du tronc (ginkgo à fût droit)."""
    height = max(z, 0.0)
    lobe_a = (0.5 + 0.5 * math.cos(3.0 * angle + 0.7)) ** 1.6
    lobe_b = (0.5 + 0.5 * math.cos(5.0 * angle + 1.9)) ** 1.8
    return 1.0 + math.exp(-height / 0.34) * (0.26 * lobe_a + 0.14 * lobe_b)


def bark_tint(point, _u):
    """Teinte de l'écorce : plus sombre au pied, plus claire en hauteur, lichen gris-vert au sol."""
    t = min(max(point[2] / 6.0, 0.0), 1.0)
    r = 0.80 + 0.20 * t
    g = 0.84 + 0.16 * t
    b = 0.80 + 0.22 * t
    if point[2] < 0.6:
        moss = max(0.0, 1.0 - max(point[2], 0.0) / 0.6) * 0.35
        r *= 1.0 - 0.30 * moss
        g *= 1.0 - 0.08 * moss
        b *= 1.0 - 0.38 * moss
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


# ---------------------------------------------------------------------------
# Textures procédurales du ginkgo : feuilles en éventail, écorce gris-brun
# ---------------------------------------------------------------------------

def draw_stalk(buf, x0, y0, angle, length, width, color):
    """Peint un fin pédoncule / rameau (trait effilé) dans le tampon RGBA."""
    height, width_px = buf.shape[:2]
    ca, sa = math.cos(angle), math.sin(angle)
    extent = int(length + 2)
    x_min = max(0, int(x0 - extent))
    x_max = min(width_px, int(x0 + extent) + 1)
    y_min = max(0, int(y0 - extent))
    y_max = min(height, int(y0 + extent) + 1)
    if x_max <= x_min or y_max <= y_min:
        return
    ys, xs = np.mgrid[y_min:y_max, x_min:x_max].astype(np.float32)
    dx = xs + 0.5 - x0
    dy = ys + 0.5 - y0
    u = dx * ca + dy * sa
    along = np.clip(u / max(length, 1e-3), 0.0, 1.0)
    d = np.abs(-dx * sa + dy * ca)
    half = width * 0.5 * (1.0 - 0.35 * along)
    cover = np.clip(half + 0.5 - d, 0.0, 1.0)
    ends = np.clip(u / 1.2, 0.0, 1.0) * np.clip((length - u) / 1.2, 0.0, 1.0)
    alpha = np.clip(cover * ends, 0.0, 1.0)
    base = np.array(color, dtype=np.float32) / 255.0
    rgb = np.broadcast_to(base[None, None, :], (y_max - y_min, x_max - x_min, 3))
    region = buf[y_min:y_max, x_min:x_max]
    a3 = alpha[..., None]
    region[..., :3] = rgb * a3 + region[..., :3] * (1.0 - a3)
    region[..., 3:4] = a3 + region[..., 3:4] * (1.0 - a3)


def draw_fan_leaf(buf, bx, by, angle, length, rng, color):
    """Peint une feuille de ginkgo en éventail : bilobée, bord ondulé, nervures rayonnantes."""
    height_px, width_px = buf.shape[:2]
    ca, sa = math.cos(angle), math.sin(angle)
    extent = int(length * 1.08 + 3)
    x0 = max(0, int(bx - extent))
    x1 = min(width_px, int(bx + extent) + 1)
    y0 = max(0, int(by - extent))
    y1 = min(height_px, int(by + extent) + 1)
    if x1 <= x0 or y1 <= y0:
        return
    ys, xs = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    dx = xs + 0.5 - bx
    dy = ys + 0.5 - by
    u = dx * ca + dy * sa  # axe pétiole -> bord
    v = -dx * sa + dy * ca  # latéral
    r = np.sqrt(u * u + v * v)
    theta = np.arctan2(v, np.maximum(u, 1e-4))
    half_angle = 0.92 + rng.uniform(-0.06, 0.06)
    phase = rng.uniform(0.0, 0.5)
    # Bord extérieur : échancrure centrale (feuille bilobée) et bord légèrement ondulé.
    notch = 0.14 * np.exp(-((theta - rng.uniform(-0.04, 0.04)) / 0.11) ** 2)
    ripple = 0.035 * np.cos(theta * 11.0 + phase)
    radius = length * (0.95 - notch + ripple)
    inner = length * 0.15
    outer_edge = np.clip((radius - r) / 1.4, 0.0, 1.0)
    inner_edge = np.clip((r - inner) / 1.4, 0.0, 1.0)
    side_edge = np.clip((half_angle - np.abs(theta)) * r / 1.4, 0.0, 1.0)
    alpha = outer_edge * inner_edge * side_edge
    # Nervures rayonnantes depuis la base, feuille plus claire vers le bord.
    t = np.clip((r - inner) / (length - inner), 0.0, 1.0)
    veins = 0.5 + 0.5 * np.cos(theta * 44.0 + 0.6 * np.sin(r * 0.25 + phase))
    shade = (0.84 + 0.26 * t) * (1.0 - 0.12 * veins) * (0.93 + 0.10 * np.cos(theta * 2.0 + phase))
    base = np.array(color, dtype=np.float32) / 255.0
    rgb = np.clip(base[None, None, :] * shade[..., None], 0.0, 1.0)
    region = buf[y0:y1, x0:x1]
    a3 = alpha[..., None]
    region[..., :3] = rgb * a3 + region[..., :3] * (1.0 - a3)
    region[..., 3:4] = a3 + region[..., 3:4] * (1.0 - a3)


def draw_fan_spray(buf, ox, oy, size, rng, palette, leaf_count, pad):
    """Peint une grappe de ginkgo : court rameau courbe portant des feuilles en éventail."""
    margin = pad + 2

    def fit_length(px, py, angle, length):
        """Raccourcit la feuille pour que son bord reste dans la cellule."""
        dx, dy = math.cos(angle), math.sin(angle)
        max_len = length
        for coord, direction, lo, hi in (
            (px, dx, ox + margin, ox + size - margin),
            (py, dy, oy + margin, oy + size - margin),
        ):
            if direction > 1e-6:
                max_len = min(max_len, (hi - coord) / direction)
            elif direction < -1e-6:
                max_len = min(max_len, (lo - coord) / direction)
        return max_len

    base_x = ox + size * 0.5 + rng.uniform(-0.05, 0.05) * size
    base_y = oy + size * 0.10
    twig_len = size * rng.uniform(0.36, 0.46)
    tip_x = ox + size * 0.5 + rng.uniform(-0.12, 0.12) * size
    tip_y = base_y + twig_len
    ctrl_x = (base_x + tip_x) * 0.5 + rng.uniform(-0.05, 0.05) * size
    ctrl_y = base_y + twig_len * 0.5

    def bezier(t):
        s = 1.0 - t
        return (
            s * s * base_x + 2 * s * t * ctrl_x + t * t * tip_x,
            s * s * base_y + 2 * s * t * ctrl_y + t * t * tip_y,
        )

    # Rameau brun-vert.
    for i in range(10):
        t = (i + 0.5) / 10.0
        px, py = bezier(t)
        qx, qy = bezier(min(t + 0.06, 1.0))
        angle = math.atan2(qy - py, qx - px)
        draw_stalk(buf, px, py, angle, size * 0.05, 3.0, (112, 86, 40))

    leaves = []
    # Feuilles en grappe sur le haut du rameau, de part et d'autre.
    for i in range(leaf_count):
        t = 0.36 + 0.64 * (i + 0.5) / leaf_count
        px, py = bezier(t)
        qx, qy = bezier(min(t + 0.05, 1.0))
        tangent = math.atan2(qy - py, qx - px)
        side = 1.0 if i % 2 == 0 else -1.0
        spread = rng.uniform(0.30, 1.05)
        angle = tangent + side * spread + rng.uniform(-0.15, 0.15)
        length = fit_length(px, py, angle, size * rng.uniform(0.155, 0.215))
        if length < size * 0.085:
            continue
        color = palette[int(rng.integers(0, len(palette)))]
        leaves.append((color, px, py, angle, length))
    # Feuilles terminales en éventail au bout du rameau.
    tip_tangent = math.atan2(tip_y - ctrl_y, tip_x - ctrl_x)
    for k in range(3):
        angle = tip_tangent + (k - 1) * 0.62 + rng.uniform(-0.15, 0.15)
        length = fit_length(tip_x, tip_y, angle, size * rng.uniform(0.15, 0.20))
        if length < size * 0.085:
            continue
        color = palette[int(rng.integers(0, len(palette)))]
        leaves.append((color, tip_x, tip_y, angle, length))

    # Feuilles sombres d'abord, claires par-dessus.
    leaves.sort(key=lambda leaf: 0.5 * leaf[0][0] + 0.5 * leaf[0][1])
    for color, px, py, angle, length in leaves:
        draw_fan_leaf(buf, px, py, angle, length, rng, color)


def make_fan_atlas(palette, seed, background):
    """Atlas 4x4 : 16 grappes de feuilles de ginkgo sur fond transparent (3 ors par grappe)."""
    rng = np.random.default_rng(seed)
    buf = np.zeros((tc.ATLAS_SIZE, tc.ATLAS_SIZE, 4), dtype=np.float32)
    # Fond jaune (et non noir) pour éviter les liserés sombres au filtrage des bords transparents.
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
        draw_fan_spray(buf, ox, oy, tc.CELL, rng, spray_palette, int(rng.integers(6, 9)), tc.CELL_INSET)
    return np.clip(buf * 255.0 + 0.5, 0, 255).astype(np.uint8)


def make_ginkgo_bark_textures(size=1024, seed=53012):
    """Écorce dédiée du ginkgo : gris-brun à longues fissures verticales, plaques liégeuses."""
    rng = np.random.default_rng(seed)
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32)
    u = xs / size * 2.0 * math.pi
    v = ys / size * 2.0 * math.pi

    # Plaques verticales : sillons ondulés qui filent le long du tronc (fréquences entières).
    ridges = np.zeros((size, size), dtype=np.float32)
    for freq_u, amp, wobble_freq, wobble_amp in [
        (2, 0.28, 1, 0.9),
        (3, 0.25, 2, 0.7),
        (5, 0.20, 2, 0.55),
        (8, 0.14, 3, 0.45),
        (13, 0.09, 4, 0.35),
        (21, 0.06, 5, 0.25),
    ]:
        phase = rng.uniform(0.0, 2.0 * math.pi)
        wobble = wobble_amp * np.sin(v * wobble_freq + rng.uniform(0.0, 2.0 * math.pi))
        wobble += 0.4 * wobble_amp * np.sin(v * (wobble_freq + 2) + rng.uniform(0.0, 2.0 * math.pi))
        ridges += amp * np.sin(freq_u * u + phase + wobble)
    ridge_h = (ridges - ridges.min()) / (ridges.max() - ridges.min())
    plates = ridge_h ** 0.9
    fissure = np.clip((0.36 - ridge_h) / 0.36, 0.0, 1.0) ** 1.25

    # Stries verticales fines (fibres de l'écorce) et grain lissé.
    striation = 0.5 + 0.5 * np.sin(u * 36.0 + 1.8 * np.sin(v * 3.0 + 0.4) + 0.7 * np.sin(v * 7.0 + 1.3))
    striation *= 0.55 + 0.45 * np.sin(u * 58.0 + 1.5 * np.sin(v * 5.0 + 2.1) + 0.9)
    grain = rng.random((size, size)).astype(np.float32)
    grain = (grain + np.roll(grain, 1, 0) + np.roll(grain, 1, 1) + np.roll(grain, 2, 0)) / 4.0
    grain = (grain - grain.min()) / (grain.max() - grain.min())

    height = 0.70 * plates + 0.17 * striation + 0.13 * grain
    height = height * (1.0 - 0.58 * fissure)
    height = (height - height.min()) / (height.max() - height.min())

    # Couleur gris-brun : creux brun foncé, plaques gris-taupe, arêtes gris clair.
    dark = np.array([42, 35, 28], dtype=np.float32)
    mid = np.array([104, 93, 79], dtype=np.float32)
    light = np.array([164, 152, 134], dtype=np.float32)
    t = height[..., None]
    color = np.where(t < 0.5, dark + (mid - dark) * (t / 0.5), mid + (light - mid) * ((t - 0.5) / 0.5))
    tone = 0.5 + 0.5 * np.sin(u * 1.0 + 0.6) * np.sin(v * 2.0 + 1.2)
    color *= (0.92 + 0.15 * tone)[..., None]
    # Lichen gris-vert discret dans les creux.
    lichen_noise = np.sin(u * 2.0 + 0.7) * np.sin(v * 3.0 + 1.9) + 0.6 * np.sin(u * 5.0 - v * 2.0 + 0.3)
    lichen = np.clip((lichen_noise - 0.60) / 0.55, 0.0, 1.0) * (0.45 + 0.55 * fissure) * 0.38
    lichen_color = np.array([116, 122, 98], dtype=np.float32)
    color = color * (1.0 - lichen[..., None]) + lichen_color * lichen[..., None]
    color *= (1.0 - 0.45 * fissure)[..., None]

    albedo = np.zeros((size, size, 3), dtype=np.uint8)
    albedo[...] = np.clip(color + 0.5, 0, 255).astype(np.uint8)

    # Normal map dérivée de la hauteur (+U vers la droite, +V vers le haut).
    dh_du = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dh_dv = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    strength = 34.0
    nx = -dh_du * strength
    ny = -dh_dv * strength
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
    normal = np.zeros((size, size, 3), dtype=np.uint8)
    normal[..., 0] = np.clip((nx * inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    normal[..., 1] = np.clip((ny * inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    normal[..., 2] = np.clip((inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return albedo, normal


# ---------------------------------------------------------------------------
# Arbre : tronc, branches, coussins de feuillage
# ---------------------------------------------------------------------------

def build_ginkgo():
    bark = tc.MeshBuilder()
    cores = tc.MeshBuilder()
    cards = tc.MeshBuilder()
    rng = np.random.default_rng(53003)
    up = np.array([0.0, 0.0, 1.0])

    def polar(deg):
        rad = math.radians(deg)
        return np.array([math.cos(rad), math.sin(rad), 0.0])

    # (centre, rayon, bonus de teinte, écrasement vertical) de chaque coussin.
    masses = []

    def add_mass(center, radius, bonus, flat=0.86):
        masses.append((np.array(center, dtype=np.float64), float(radius), bonus, flat))

    # Tronc droit à léger serpentement.
    trunk_points = [(x, y, z) for z, x, y, _r in TRUNK]
    trunk_radii = [r for *_rest, r in TRUNK]
    tc.add_tube(
        bark, trunk_points, trunk_radii, sides=14, uv_u=2.0, uv_v=0.8, color_fn=bark_tint,
        fixed_frame=True, flare_fn=trunk_flare, cap_end=False, noise_amp=0.04, seed=1.0,
    )

    # Quatre courtes racines qui s'étalent au sol.
    axis, radius = trunk_at(0.30)
    for k, (az, length) in enumerate(ROOTS):
        dd = polar(az)
        side = np.array([-dd[1], dd[0], 0.0])
        start = axis + dd * (radius * 0.80)
        p1 = start + dd * 0.20 + side * 0.07 + up * (-0.10)
        p2 = start + dd * (length * 0.62) + side * 0.12 + up * (-0.24)
        p3 = start + dd * length + side * (0.08 if k % 2 else -0.08) + up * (-0.30)
        rpts = tc.cubic_bezier(start, p1, p2, p3, 5)
        tc.add_tube(
            bark, rpts, [0.125 + 0.02 * (k % 2), 0.10, 0.078, 0.055, 0.03], sides=5, uv_u=1.0, uv_v=0.9,
            color_fn=bark_tint, noise_amp=0.05, seed=80.0 + k,
        )

    # Branchètes nues sous la couronne.
    for k, (z, az, length) in enumerate(STUBS):
        axis, trunk_r = trunk_at(z)
        d = polar(az)
        start = axis + d * (trunk_r * 0.7)
        pts = tc.cubic_bezier(
            start, start + d * (length * 0.35) + up * 0.02, start + d * (length * 0.72) + up * 0.03,
            start + d * length + up * 0.06, 4,
        )
        tc.add_tube(
            bark, pts, [0.042, 0.034, 0.027, 0.018], sides=4, uv_u=1.0, uv_v=0.9,
            color_fn=bark_tint, noise_amp=0.03, seed=90.0 + k,
        )

    def branch(z0, az_deg, reach, rise, bend, pad_r, bonus, seed):
        axis, trunk_r = trunk_at(z0)
        d = polar(az_deg)
        side = np.array([-d[1], d[0], 0.0])
        start = axis + d * (trunk_r * 0.55)
        p1 = start + d * (reach * 0.24) + side * (bend * 0.10) + up * (rise * 0.16)
        p2 = start + d * (reach * 0.62) + side * (bend * 0.65) + up * (rise * 0.58)
        p3 = start + d * reach + side * bend + up * rise
        pts = tc.cubic_bezier(start, p1, p2, p3, 7)
        r0 = max(trunk_r * 0.46, 0.035)
        radii = [r0 + (0.022 - r0) * (i / 6.0) ** 0.8 for i in range(7)]
        tc.add_tube(
            bark, pts, radii, sides=6, uv_u=1.0, uv_v=0.9, color_fn=bark_tint, noise_amp=0.04, seed=seed,
        )
        sign = 1.0 if int(seed) % 2 == 0 else -1.0

        # Coussin terminal et coussin d'épaule sur la moitié extérieure.
        add_mass(np.array(pts[-1], dtype=np.float64) + up * 0.14, pad_r, bonus + 0.12)
        q, _ = tc.polyline_at(pts, 0.72)
        add_mass(q + side * (0.20 * sign) + up * 0.30, pad_r * 0.74, bonus - 0.05)

        # Rameau secondaire montant sur les branches assez longues.
        if reach >= 1.0:
            t_attach = 0.46
            q2, _ = tc.polyline_at(pts, t_attach)
            q_r = r0 + (0.022 - r0) * (t_attach ** 0.8)
            tw_d = polar(az_deg - sign * rng.uniform(36.0, 56.0))
            tw_len = float(np.clip(0.46 * reach, 0.42, 0.78)) * rng.uniform(0.90, 1.08)
            tw_rise = rng.uniform(0.36, 0.58)
            t1 = q2 + tw_d * (tw_len * 0.34) + up * (tw_rise * 0.20)
            t2 = q2 + tw_d * (tw_len * 0.72) + up * (tw_rise * 0.62)
            t3 = q2 + tw_d * tw_len + up * tw_rise
            tw_pts = tc.cubic_bezier(q2, t1, t2, t3, 5)
            tw_r0 = max(q_r * 0.56, 0.020)
            tw_radii = [tw_r0 + (0.018 - tw_r0) * (i / 4.0) for i in range(5)]
            tc.add_tube(
                bark, tw_pts, tw_radii, sides=5, uv_u=1.0, uv_v=0.9, color_fn=bark_tint,
                noise_amp=0.03, seed=seed + 2.0,
            )
            add_mass(np.array(tw_pts[-1], dtype=np.float64) + up * 0.10, pad_r * 0.68, bonus + 0.06)

    for index, (z0, az, reach, rise, bend, pad_r, bonus) in enumerate(BRANCHES):
        branch(z0, az, reach, rise, bend, pad_r, bonus, 10.0 + index)

    # Coussins du fût (plus sombres, à l'intérieur de la colonne).
    for z, r, bonus in COLUMN_PADS:
        axis, _ = trunk_at(z)
        jitter = np.array([rng.uniform(-0.07, 0.07), rng.uniform(-0.07, 0.07), 0.0])
        add_mass(axis + jitter + up * 0.16, r, bonus, flat=0.90)

    # Sommet : dôme principal et épaules, feuillage clair.
    for dx, dy, dz, r, bonus in [
        (0.02, 0.00, 10.38, 0.92, 0.55),
        (0.40, -0.24, 10.12, 0.66, 0.46),
        (-0.38, 0.22, 10.00, 0.64, 0.42),
        (-0.06, 0.40, 10.02, 0.56, 0.38),
        (0.04, -0.38, 9.92, 0.56, 0.38),
    ]:
        add_mass(np.array([dx, dy, dz]), r, bonus, flat=0.92)

    # Feuillage : chaque coussin reçoit un cœur doré et des cartes de grappes en éventail
    # réparties en surface (sphère de Fibonacci inclinée, enveloppe écrasée comme un coussin).
    golden = math.pi * (3.0 - math.sqrt(5.0))
    max_tint = len(CARD_TINTS) - 1
    for center, radius, bonus, flat in masses:
        height_factor = min(max((center[2] - 4.0) / 7.0, 0.0), 1.0)

        # Cœur : 0,66 à 0,72 du rayon, plus clair en haut de la couronne.
        core_shade = float(np.clip(1.02 + 0.05 * height_factor + rng.uniform(-0.03, 0.03), 0.97, 1.10))
        hue = rng.uniform(-0.025, 0.025)
        core_tint = (core_shade * (0.99 + hue), core_shade, core_shade * (0.86 - hue), 1.0)
        tc.add_core(cores, center, radius, rng, core_tint, rng.uniform(0.66, 0.72), flat=flat)

        # 2 à 3 ors parmi CARD_TINTS, autour du niveau validé en esquisse.
        level = 0.70 + 2.50 * height_factor + 0.85 * bonus + rng.uniform(-0.28, 0.28)
        base_index = float(np.clip(level * max_tint / 3.0, 0.0, max_tint))
        indices = sorted({int(np.clip(round(base_index + off), 0, max_tint)) for off in (-1, 0, 1)})
        tints = [CARD_TINTS[i] for i in indices]

        card_count = 26 if radius >= 0.88 else 22 if radius >= 0.72 else 16
        spin = rng.uniform(0.0, 2.0 * math.pi)
        tilt = rng.uniform(-0.45, 0.45)
        ct, st = math.cos(tilt), math.sin(tilt)
        for i in range(card_count):
            t = min((i + rng.uniform(0.2, 0.8)) / card_count, 1.0)
            yy = 1.0 - 2.0 * t
            rr = math.sqrt(max(1.0 - yy * yy, 0.0))
            theta = golden * i + spin
            dx, dy, dz = rr * math.cos(theta), rr * math.sin(theta), yy
            direction = tc.normalize(np.array([dx, dy * ct - dz * st, dy * st + dz * ct]))
            distance = radius * rng.uniform(0.70, 0.95)
            local = direction * distance
            position = center + np.array([local[0], local[1], local[2] * flat])
            normal = direction * 0.95 + up * 0.36 + rng.normal(scale=0.22, size=3)
            size = float(np.clip(0.48 + 0.34 * radius + rng.uniform(-0.05, 0.07), 0.50, 0.90))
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
        'leaf_atlas': make_fan_atlas(LEAF_PALETTE, seed=53011, background=(168, 130, 52)),
        'core': tc.make_core_texture(CORE_PALETTE, dark=(182, 134, 40), light=(232, 188, 64), seed=53014),
    }
    textures['bark'], textures['bark_normal'] = make_ginkgo_bark_textures(seed=53012)
    tc.export_tree('ginkgo', 'GinkgoTree', textures, build_ginkgo(), BLEND_PATH, GLB_PATH)


if __name__ == '__main__':
    main()
