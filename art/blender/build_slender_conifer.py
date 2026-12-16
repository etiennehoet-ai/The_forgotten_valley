"""Génère slender_conifer : pin élancé à branches étagées asymétriques (3e arbre).

Lancement :
  blender.exe -b --factory-startup --python art/blender/build_slender_conifer.py

Sorties (écrites par tree_common.export_tree) :
  art/blender/textures/slender_conifer_leaf_atlas.png  (aiguillées : 16 rameaux d'aiguilles RGBA)
  art/blender/textures/slender_conifer_core.jpg        (cœurs de masses d'aiguilles, opaque)
  art/blender/textures/slender_conifer_bark.jpg        (écorce, 1024²)
  art/blender/textures/slender_conifer_bark_normal.jpg (relief de l'écorce, normal map 1024²)
  art/blender/slender_conifer.blend                    (source, textures intégrées)
  public/assets/models/slender_conifer.glb             (modèle exporté)

Structure : même système que basic_tree et sparse_tree (écorce, cœurs opaques, cartes
alpha-testées), mais silhouette validée en esquisse et ajustée :
- tronc droit et fin, nu sous ≈ 3,4 m avec 5 petits chicots ;
- 17 branches, chacune à sa propre hauteur et son propre azimut (aucun étage symétrique),
  longueur décroissante avec la hauteur, rameaux secondaires sur la moitié extérieure ;
- masses de feuillage aplaties (galettes de pin) portant des cartes d'aiguillées
  rayonnantes, sans feuilles larges ; palette de verts de pin sombres et froids.
Hauteur ≈ 9,6 m (aiguilles comprises), envergure ≈ 6,5 m.

Conventions : Blender en Z haut, origine au centre de la base du tronc, échelle en mètres.
L'export glTF convertit en Y haut pour Three.js.
"""

import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tree_common as tc  # noqa: E402

BLEND_PATH = os.path.join(tc.ART_DIR, 'slender_conifer.blend')
GLB_PATH = os.path.join(tc.ROOT, 'public', 'assets', 'models', 'slender_conifer.glb')

# Palette de 10 verts de pin (sRGB 0-255) : plus sombres et plus froids que basic_tree et sparse_tree.
NEEDLE_PALETTE = [
    (40, 74, 52),
    (48, 84, 56),
    (56, 94, 60),
    (66, 104, 62),
    (76, 114, 66),
    (88, 124, 72),
    (52, 90, 70),
    (64, 100, 76),
    (44, 80, 60),
    (98, 132, 78),
]
CORE_PALETTE = [
    (44, 78, 54),
    (52, 88, 58),
    (60, 96, 60),
    (68, 104, 64),
    (76, 112, 68),
    (50, 86, 68),
]
# Multiplicateurs de couleur (COLOR_0) pour les cartes : du vert profond au vert clair.
CARD_TINTS = [
    (0.84, 0.92, 0.88),
    (0.88, 0.94, 0.80),
    (0.97, 1.02, 0.90),
    (1.05, 1.08, 0.92),
    (1.15, 1.14, 0.86),
]

# Tronc : (z, x, y, rayon), du pied au sommet.
TRUNK = [
    (-0.25, 0.00, 0.00, 0.45),
    (0.02, 0.00, 0.00, 0.42),
    (0.45, 0.02, 0.01, 0.345),
    (1.10, 0.04, 0.02, 0.30),
    (1.90, 0.03, 0.04, 0.27),
    (2.70, 0.00, 0.05, 0.245),
    (3.50, -0.03, 0.04, 0.22),
    (4.40, -0.05, 0.01, 0.195),
    (5.40, -0.04, -0.03, 0.17),
    (6.40, -0.01, -0.05, 0.145),
    (7.40, 0.03, -0.04, 0.115),
    (8.30, 0.05, -0.01, 0.085),
    (8.85, 0.06, 0.02, 0.06),
    (9.05, 0.06, 0.04, 0.03),
]

# Écrasement vertical des cœurs : galettes plus plates que les masses des feuillus.
CORE_FLAT = 0.50

# Branches : (z de départ, azimut, longueur, montée du bout, courbure latérale, rameaux, bonus de teinte).
# Une branche par hauteur (aucune paire opposée au même niveau) et azimuts variés.
BRANCHES = [
    (3.45, 24.0, 2.45, 0.30, 0.25, 2, 0.0),
    (3.98, 205.0, 2.25, 0.32, -0.22, 2, 0.0),
    (4.30, 340.0, 1.08, 0.20, 0.14, 1, -0.15),
    (4.62, 118.0, 2.15, 0.27, 0.26, 2, 0.0),
    (5.12, 292.0, 1.95, 0.25, -0.20, 2, 0.0),
    (5.48, 48.0, 1.80, 0.24, 0.20, 2, 0.0),
    (5.92, 238.0, 1.72, 0.24, -0.22, 2, 0.1),
    (6.30, 338.0, 1.60, 0.22, 0.18, 1, 0.1),
    (6.68, 152.0, 1.45, 0.22, -0.18, 1, 0.1),
    (7.02, 72.0, 1.36, 0.21, 0.16, 1, 0.2),
    (7.32, 262.0, 1.22, 0.20, -0.16, 1, 0.2),
    (7.62, 18.0, 1.10, 0.20, 0.14, 1, 0.2),
    (7.90, 190.0, 1.00, 0.19, -0.14, 1, 0.3),
    (8.16, 318.0, 0.88, 0.19, 0.12, 1, 0.3),
    # Sommet : rameaux montants, plus courts.
    (8.30, 100.0, 0.72, 0.24, 0.10, 0, 0.5),
    (8.45, 228.0, 0.62, 0.28, -0.10, 0, 0.5),
    (8.58, 8.0, 0.55, 0.32, 0.10, 0, 0.5),
]

# Petits chicots nus sur la moitié basse du tronc : (z, azimut, longueur).
STUBS = [(1.15, 20.0, 0.18), (1.60, 75.0, 0.22), (2.15, 195.0, 0.26), (2.70, 318.0, 0.20), (3.08, 128.0, 0.24)]


def trunk_flare(angle, z, _ring):
    """Évasement du pied du tronc, plus discret que basic_tree (pin)."""
    height = max(z, 0.0)
    lobe_a = (0.5 + 0.5 * math.cos(5.0 * angle + 0.4)) ** 1.6
    lobe_b = (0.5 + 0.5 * math.cos(2.0 * angle + 1.3)) ** 2.0
    return 1.0 + math.exp(-height / 0.30) * (0.26 * lobe_a + 0.13 * lobe_b)


def bark_tint(point, _u):
    """Teinte du tronc : plus sombre au pied, un peu plus claire et froide en hauteur."""
    t = min(max(point[2] / 4.5, 0.0), 1.0)
    return (0.80 + 0.20 * t, 0.84 + 0.14 * t, 0.78 + 0.24 * t, 1.0)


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


def add_spray_card(cards, base, grow, normal, size, uv_rect, tint, rng):
    """Carte d'aiguillée : le bas de la cellule est posé en `base`, les aiguilles poussent vers `grow`."""
    g = tc.normalize(np.array(grow, dtype=np.float64))
    n = tc.normalize(np.array(normal, dtype=np.float64))
    t = g - n * float(np.dot(g, n))
    if float(np.linalg.norm(t)) < 0.15:
        ref = np.array([0.0, 0.0, 1.0]) if abs(n[2]) < 0.9 else np.array([1.0, 0.0, 0.0])
        t = ref - n * float(np.dot(ref, n))
    t = tc.normalize(t)
    b = tc.normalize(np.cross(n, t))
    half = size * 0.5
    center = base + t * half
    corners = [
        center - t * half - b * half,
        center - t * half + b * half,
        center + t * half + b * half,
        center + t * half - b * half,
    ]
    u0, v0, cs = uv_rect
    base_uv = [(u0, v0), (u0 + cs, v0), (u0 + cs, v0 + cs), (u0, v0 + cs)]
    flip = bool(rng.integers(0, 2))
    uvs = [(2.0 * u0 + cs - uu, vv) if flip else (uu, vv) for uu, vv in base_uv]
    indices = [cards.vert(corner) for corner in corners]
    cards.face(tuple(indices), uvs, [tint] * 4, smooth=False)


def build_slender_conifer():
    bark = tc.MeshBuilder()
    cores = tc.MeshBuilder()
    cards = tc.MeshBuilder()
    rng = np.random.default_rng(20283)
    up = np.array([0.0, 0.0, 1.0])

    def polar(deg):
        rad = math.radians(deg)
        return np.array([math.cos(rad), math.sin(rad), 0.0])

    # (centre, rayon, bonus de teinte, masse terminale) de chaque galette de feuillage.
    masses = []

    def add_mass(center, radius, bonus, is_tip=False):
        masses.append((np.array(center, dtype=np.float64), float(radius), bonus, is_tip))

    # Tronc droit et fin.
    trunk_points = [(x, y, z) for z, x, y, _r in TRUNK]
    trunk_radii = [r for *_rest, r in TRUNK]
    tc.add_tube(
        bark, trunk_points, trunk_radii, sides=12, uv_u=2.0, uv_v=0.8, color_fn=bark_tint,
        fixed_frame=True, flare_fn=trunk_flare, cap_end=False, noise_amp=0.035, seed=1.0,
    )

    def branch(az_deg, length, z0, rise, bend, seed, twig_count, bonus):
        axis, trunk_r = trunk_at(z0)
        d = polar(az_deg)
        side = np.array([-d[1], d[0], 0.0])
        start = axis + d * 0.05
        p1 = start + d * (length * 0.28) + side * (bend * 0.15) + up * (rise * 0.05 - 0.05)
        p2 = start + d * (length * 0.66) + side * (bend * 0.70) + up * (rise * 0.45 - 0.08)
        p3 = start + d * length + side * bend + up * rise
        pts = tc.cubic_bezier(start, p1, p2, p3, 7)
        r0 = max(trunk_r * 0.48, 0.03)
        radii = [r0 + (0.02 - r0) * (i / 6.0) ** 0.8 for i in range(7)]
        tc.add_tube(
            bark, pts, radii, sides=6, uv_u=1.0, uv_v=0.9, color_fn=bark_tint, noise_amp=0.04, seed=seed,
        )
        pad_r = float(np.clip(0.42 + 0.14 * length, 0.46, 0.78))
        sign = 1.0 if int(seed) % 2 == 0 else -1.0

        # Galettes sur la moitié extérieure de la branche (le début reste nu).
        add_mass(np.array(pts[-1], dtype=np.float64) + up * 0.10, pad_r, bonus + 0.25, is_tip=True)
        if length >= 1.0:
            q, _ = tc.polyline_at(pts, 0.74)
            add_mass(q + side * (0.14 * sign) + up * 0.18, pad_r * 0.82, bonus)
        if length >= 1.6:
            q, _ = tc.polyline_at(pts, 0.54)
            add_mass(q - side * (0.16 * sign) + up * 0.16, pad_r * 0.70, bonus - 0.15)

        # Rameaux secondaires sur la moitié extérieure, chacun avec sa galette terminale.
        for k in range(twig_count):
            t_attach = 0.42 + 0.22 * k if twig_count > 1 else 0.62
            q, _ = tc.polyline_at(pts, t_attach)
            q_r = r0 + (0.02 - r0) * (t_attach ** 0.8)
            tw_sign = 1.0 if (k + int(seed)) % 2 == 0 else -1.0
            tw_d = polar(az_deg + tw_sign * rng.uniform(34.0, 52.0))
            tw_len = float(np.clip(0.36 * length, 0.42, 0.88)) * rng.uniform(0.85, 1.1)
            tw_rise = rng.uniform(0.14, 0.30)
            s1 = q + tw_d * (tw_len * 0.35) + up * (tw_rise * 0.2 - 0.03)
            s2 = q + tw_d * (tw_len * 0.72) + up * (tw_rise * 0.6)
            s3 = q + tw_d * tw_len + up * tw_rise
            tw_pts = tc.cubic_bezier(q, s1, s2, s3, 4)
            tw_r0 = max(q_r * 0.58, 0.016)
            tw_radii = [tw_r0 + (0.016 - tw_r0) * (i / 3.0) for i in range(4)]
            tc.add_tube(
                bark, tw_pts, tw_radii, sides=4, uv_u=1.0, uv_v=0.9, color_fn=bark_tint,
                noise_amp=0.03, seed=seed + 3.0 + k,
            )
            add_mass(
                np.array(tw_pts[-1], dtype=np.float64) + up * 0.08, pad_r * rng.uniform(0.72, 0.86),
                bonus + 0.1, is_tip=True,
            )

    for index, (z0, az, length, rise, bend, twigs, bonus) in enumerate(BRANCHES):
        branch(az, length, z0, rise, bend, 10.0 + index, twigs, bonus)

    # Petits chicots nus sur la moitié basse du tronc (comme sur la référence).
    for k, (z, az, length) in enumerate(STUBS):
        axis, trunk_r = trunk_at(z)
        d = polar(az)
        start = axis + d * (trunk_r * 0.7)
        pts = tc.cubic_bezier(
            start, start + d * (length * 0.35) + up * (-0.03), start + d * (length * 0.72) + up * (-0.06),
            start + d * length + up * (-0.08), 4,
        )
        tc.add_tube(
            bark, pts, [0.042, 0.034, 0.027, 0.02], sides=4, uv_u=1.0, uv_v=0.9, color_fn=bark_tint,
            noise_amp=0.03, seed=90.0 + k,
        )

    # Touffes du sommet (sous la pointe du tronc ; les aiguilles dépassent jusqu'à ≈ 9,6 m).
    top = trunk_at(9.05)[0]
    top = np.array([top[0], top[1], 8.92])
    add_mass(top, 0.58, 0.6, is_tip=True)
    add_mass(top + np.array([-0.35, 0.28, -0.22]), 0.46, 0.4)
    add_mass(top + np.array([0.42, -0.20, -0.30]), 0.44, 0.3)

    # Feuillage : chaque galette reçoit un cœur aplati vert foncé et des cartes d'aiguillées
    # rayonnant autour d'elle (éventail vertical et dessus à plat).
    max_tint = len(CARD_TINTS) - 1

    def pick_tint(tints):
        tint = tints[int(rng.integers(0, len(tints)))]
        jitter = rng.uniform(0.95, 1.07, size=3)
        return (
            min(tint[0] * float(jitter[0]), 1.24),
            min(tint[1] * float(jitter[1]), 1.24),
            min(tint[2] * float(jitter[2]), 1.24),
            1.0,
        )

    for center, radius, bonus, is_tip in masses:
        height_factor = min(max((center[2] - 3.2) / 6.0, 0.0), 1.0)

        # Cœur : 0,56 à 0,62 du rayon de la masse (petit : les aiguillées font le volume),
        # teinte plus sombre que les cartes pour qu'il lise comme l'ombre interne des aiguilles.
        core_shade = float(np.clip(0.85 + 0.05 * height_factor + rng.uniform(-0.03, 0.03), 0.80, 0.93))
        hue_cool = rng.uniform(-0.02, 0.04)
        core_tint = (core_shade * (0.92 + hue_cool), core_shade, core_shade * (1.0 - 0.5 * hue_cool), 1.0)
        tc.add_core(cores, center, radius, rng, core_tint, rng.uniform(0.56, 0.62), flat=CORE_FLAT)

        # 2 à 3 verts parmi CARD_TINTS, autour du niveau de teinte validé en esquisse.
        level = 0.55 + 2.55 * height_factor + bonus + rng.uniform(-0.35, 0.35)
        base_index = float(np.clip(level * max_tint / 3.0, 0.0, max_tint))
        indices = sorted({int(np.clip(round(base_index + off), 0, max_tint)) for off in (-1, 0, 1)})
        tints = [CARD_TINTS[i] for i in indices]

        fan_count = 18 if radius >= 0.62 else 14 if radius >= 0.48 else 10
        spin = rng.uniform(0.0, 2.0 * math.pi)
        for i in range(fan_count):
            angle = spin + 2.0 * math.pi * (i + rng.uniform(-0.25, 0.25)) / fan_count
            radial = np.array([math.cos(angle), math.sin(angle), 0.0])
            tangential = np.array([-radial[1], radial[0], 0.0])
            base = center + radial * (radius * rng.uniform(0.15, 0.40)) + up * (radius * rng.uniform(-0.12, 0.10))
            grow = radial * 0.85 + tangential * rng.uniform(-0.30, 0.30) + up * rng.uniform(0.02, 0.42)
            if i % 2 == 0:
                # Éventail vertical tourné vers l'extérieur : donne la silhouette en aiguilles.
                normal = tangential + radial * rng.uniform(-0.2, 0.2) + up * rng.uniform(-0.35, 0.55)
            else:
                # Aiguillée à plat sur le dessus de la galette.
                normal = up + radial * rng.uniform(-0.35, 0.35) + tangential * rng.uniform(-0.45, 0.45)
            size = float(np.clip(radius * rng.uniform(1.0, 1.22), 0.46, 0.95))
            cell = int(rng.integers(0, tc.SPRAY_CELLS))
            add_spray_card(cards, base, grow, normal, size, tc.cell_uv(cell), pick_tint(tints), rng)

        # Aiguillées plus longues au sommet des galettes terminales (bout des branches en aiguilles).
        if is_tip:
            for _ in range(5):
                angle = rng.uniform(0.0, 2.0 * math.pi)
                radial = np.array([math.cos(angle), math.sin(angle), 0.0])
                base = center + radial * (radius * 0.15) + up * (radius * 0.20)
                grow = radial * 0.65 + up * rng.uniform(0.35, 0.85)
                normal = np.cross(radial, up) + up * rng.uniform(-0.2, 0.2)
                size = float(np.clip(radius * rng.uniform(0.95, 1.15), 0.45, 0.90))
                cell = int(rng.integers(0, tc.SPRAY_CELLS))
                add_spray_card(cards, base, grow, normal, size, tc.cell_uv(cell), pick_tint(tints), rng)

    return bark, cores, cards


def main():
    textures = {
        'leaf_atlas': tc.make_needle_atlas(NEEDLE_PALETTE, seed=20281, background=(58, 92, 58)),
        'core': tc.make_needle_core_texture(CORE_PALETTE, dark=(40, 72, 50), light=(84, 118, 72), seed=20284),
    }
    textures['bark'], textures['bark_normal'] = tc.make_bark_textures(seed=20282)
    tc.export_tree('slender_conifer', 'SlenderConifer', textures, build_slender_conifer(), BLEND_PATH, GLB_PATH)


if __name__ == '__main__':
    main()
