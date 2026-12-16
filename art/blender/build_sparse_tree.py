"""Génère sparse_tree : feuillu irrégulier, plus épars et asymétrique (2e arbre).

Lancement :
  blender.exe -b --factory-startup --python art/blender/build_sparse_tree.py

Sorties (écrites par tree_common.export_tree) :
  art/blender/textures/sparse_tree_leaf_atlas.png  (feuillage : 16 ramilles RGBA)
  art/blender/textures/sparse_tree_core.jpg        (cœurs de masses, opaque)
  art/blender/textures/sparse_tree_bark.jpg        (écorce, 1024²)
  art/blender/textures/sparse_tree_bark_normal.jpg (relief de l'écorce, normal map 1024²)
  art/blender/sparse_tree.blend                    (source, textures intégrées)
  public/assets/models/sparse_tree.glb             (modèle exporté)

Structure : même système que basic_tree (écorce, cœurs opaques, cartes alpha-testées)
mais silhouette validée en esquisse : tronc plus fin, flèche en S, longue branche à
l'est, côté sud presque vide, 15 masses au lieu de 24, rameaux nus. Hauteur 7,24 m,
palette de feuillage plus claire et plus jaune que basic_tree.

Conventions : Blender en Z haut, origine au centre de la base du tronc, échelle en mètres.
L'export glTF convertit en Y haut pour Three.js.
"""

import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tree_common as tc  # noqa: E402

BLEND_PATH = os.path.join(tc.ART_DIR, 'sparse_tree.blend')
GLB_PATH = os.path.join(tc.ROOT, 'public', 'assets', 'models', 'sparse_tree.glb')

# Palette de 10 verts (sRGB 0-255) plus claire et plus jaune que basic_tree.
LEAF_PALETTE = [
    (66, 102, 44),
    (80, 116, 46),
    (96, 130, 48),
    (112, 142, 50),
    (128, 154, 56),
    (146, 168, 62),
    (164, 180, 72),
    (74, 120, 68),
    (90, 132, 76),
    (128, 144, 56),
]
CORE_PALETTE = [
    (78, 112, 46),
    (92, 126, 50),
    (106, 138, 54),
    (120, 150, 58),
    (134, 162, 64),
    (90, 126, 68),
]
# Multiplicateurs de couleur (COLOR_0) pour les cartes : du vert profond au vert clair.
CARD_TINTS = [
    (0.84, 0.92, 0.88),
    (0.88, 0.94, 0.80),
    (0.97, 1.02, 0.90),
    (1.05, 1.08, 0.92),
    (1.15, 1.14, 0.86),
]


# ---------------------------------------------------------------------------
# Arbre : tronc, branches, masses de feuillage
# ---------------------------------------------------------------------------

def trunk_flare(angle, z, _ring):
    """Évasement du pied du tronc en racines-contreforts irrégulières (variante de basic_tree)."""
    height = max(z, 0.0)
    lobe_a = (0.5 + 0.5 * math.cos(3.0 * angle + 0.9)) ** 1.6
    lobe_b = (0.5 + 0.5 * math.cos(2.0 * angle + 2.4)) ** 2.0
    return 1.0 + math.exp(-height / 0.34) * (0.32 * lobe_a + 0.17 * lobe_b)


def bark_tint(point, _u):
    """Légère variation de teinte : plus sombre près du sol, plus claire en hauteur."""
    t = min(max(point[2] / 1.4, 0.0), 1.0)
    return (0.80 + 0.20 * t, 0.86 + 0.14 * t, 0.78 + 0.22 * t, 1.0)


# Niveau de teinte des cartes par masse (0 = vert profond, 4 = vert clair du sommet),
# repris des 4 teintes de l'esquisse validée.
SHADE_DEEP = 0.6
SHADE_MID = 1.8
SHADE_LIGHT = 3.1
SHADE_TOP = 4.0


def build_sparse_tree():
    bark = tc.MeshBuilder()
    cores = tc.MeshBuilder()
    cards = tc.MeshBuilder()
    rng = np.random.default_rng(20273)
    up = np.array([0.0, 0.0, 1.0])

    def polar(deg):
        rad = math.radians(deg)
        return np.array([math.cos(rad), math.sin(rad), 0.0])

    def limb(az_deg, reach, z0, z1, r0, r1, bend, seed, sides=8, n=8):
        d = polar(az_deg)
        side = np.array([-d[1], d[0], 0.0])
        start = np.array([d[0] * 0.06, d[1] * 0.06, z0])
        p1 = start + d * (reach * 0.22) + side * (bend * 0.25) + up * 0.32
        p2 = start + d * (reach * 0.62) + side * (bend * 0.85) + up * ((z1 - z0) * 0.74)
        p3 = start + d * reach + side * bend + up * (z1 - z0)
        pts = tc.cubic_bezier(start, p1, p2, p3, n)
        radii = [r0 + (r1 - r0) * (i / (n - 1)) ** 0.85 for i in range(n)]
        tc.add_tube(
            bark, pts, radii, sides=sides, uv_u=1.0, uv_v=0.8, color_fn=bark_tint, noise_amp=0.05, seed=seed,
        )
        return pts, np.array(pts[-1], dtype=np.float64)

    def sub_branch(pts, attach_radius, t_attach, az_deg, length, rise, seed, sides=6, n=6):
        q, _ = tc.polyline_at(pts, t_attach)
        d = polar(az_deg)
        s1 = q + d * (length * 0.30) + up * (rise * 0.16)
        s2 = q + d * (length * 0.66) + up * (rise * 0.74)
        s3 = q + d * length + up * rise
        sub_points = tc.cubic_bezier(q, s1, s2, s3, n)
        sub_r0 = attach_radius * 0.62
        sub_radii = [sub_r0 + (0.024 - sub_r0) * (i / (n - 1)) for i in range(n)]
        tc.add_tube(
            bark, sub_points, sub_radii, sides=sides, uv_u=1.0, uv_v=0.9, color_fn=bark_tint, noise_amp=0.05, seed=seed,
        )
        return np.array(s3, dtype=np.float64)

    def twig(start, direction, length, seed, curl=0.25):
        d = tc.normalize(np.array(direction, dtype=np.float64))
        side = tc.normalize(np.cross(d, up)) if abs(d[2]) < 0.95 else np.array([1.0, 0.0, 0.0])
        p1 = start + d * (length * 0.35) + side * curl * 0.3 + up * 0.05
        p2 = start + d * (length * 0.70) - side * curl * 0.25 + up * 0.10
        p3 = start + d * length + up * 0.18
        points = tc.cubic_bezier(start, p1, p2, p3, 5)
        radii = [0.032 * (1.0 - 0.85 * i / 4.0) for i in range(5)]
        tc.add_tube(bark, points, radii, sides=5, uv_u=1.0, uv_v=0.9, color_fn=bark_tint, noise_amp=0.03, seed=seed)

    # Tronc un peu plus fin que basic_tree, légèrement incliné vers l'ouest.
    trunk_points = [
        (0.00, 0.00, -0.25), (0.00, 0.00, 0.02), (0.02, 0.01, 0.35), (0.06, 0.02, 0.80),
        (0.05, 0.04, 1.25), (0.00, 0.04, 1.70), (-0.06, 0.03, 2.10), (-0.10, 0.00, 2.50),
    ]
    trunk_radii = [0.47, 0.44, 0.37, 0.32, 0.285, 0.26, 0.23, 0.20]
    tc.add_tube(
        bark, trunk_points, trunk_radii, sides=14, uv_u=2.0, uv_v=0.8, color_fn=bark_tint,
        fixed_frame=True, flare_fn=trunk_flare, cap_end=False, noise_amp=0.04, seed=1.0,
    )

    # Flèche principale en S : part à l'ouest, remonte et revient au centre.
    leader = tc.cubic_bezier((-0.09, 0.00, 2.35), (-0.34, 0.06, 3.55), (-0.62, 0.16, 5.15), (-0.10, 0.00, 6.50), 8)
    leader_radii = [0.205 + (0.05 - 0.205) * (i / 7.0) ** 0.8 for i in range(8)]
    tc.add_tube(
        bark, leader, leader_radii, sides=8, uv_u=1.0, uv_v=0.8, color_fn=bark_tint, noise_amp=0.05, seed=60.0,
    )

    # Branches maîtresses (validées en esquisse) : longue à l'est, courte au sud,
    # haute au nord-ouest, basse à l'ouest.
    b_points, b_tip = limb(8.0, 3.15, 2.45, 4.30, 0.185, 0.045, 0.40, 10.0)
    c_points, c_tip = limb(200.0, 2.15, 1.95, 3.35, 0.155, 0.040, -0.30, 11.0)
    d_points, d_tip = limb(128.0, 2.00, 2.95, 5.05, 0.145, 0.040, 0.25, 12.0)
    _, e_tip = limb(292.0, 1.15, 2.55, 3.35, 0.110, 0.030, 0.20, 13.0, sides=6)

    a1_tip = sub_branch(leader, 0.093, 0.66, 40.0, 1.05, 0.25, 25.0)
    b1_tip = sub_branch(b_points, 0.114, 0.45, 46.0, 1.35, 1.00, 21.0)
    b2_tip = sub_branch(b_points, 0.092, 0.62, -26.0, 1.00, 0.25, 22.0)
    c1_tip = sub_branch(c_points, 0.086, 0.55, 230.0, 0.90, 0.55, 23.0)
    d1_tip = sub_branch(d_points, 0.087, 0.50, 93.0, 1.00, 0.55, 24.0)

    # Rameaux nus qui dépassent : marquent le côté épars.
    twig(b_tip + up * 0.05, (0.9, 0.35, 0.45), 0.85, 71.0)
    twig(b_tip + up * 0.05, (0.55, -0.3, 0.75), 0.55, 72.0, curl=-0.2)
    twig(np.array(leader[-1]), (0.25, 0.10, 1.0), 0.55, 73.0)
    twig(d_tip + up * 0.05, (-0.45, 0.65, 0.55), 0.60, 74.0)
    twig(c_tip + up * 0.05, (-0.85, -0.35, 0.35), 0.55, 75.0, curl=-0.2)
    twig(e_tip + up * 0.05, (0.45, -0.75, 0.45), 0.50, 76.0)

    # 15 masses seulement (24 pour basic_tree), écartées pour laisser voir les branches.
    masses = [
        ((-0.10, 0.00, 6.50), 0.66, SHADE_TOP),
        ((-0.72, 0.38, 5.60), 0.62, SHADE_LIGHT),
        (tuple(a1_tip + up * 0.10), 0.50, SHADE_LIGHT),
        (tuple(b1_tip + up * 0.10), 0.56, SHADE_MID),
        (tuple(b2_tip + up * 0.08), 0.44, SHADE_DEEP),
        (tuple(b_tip + up * 0.12), 0.68, SHADE_LIGHT),
        ((1.98, 0.52, 4.10), 0.56, SHADE_MID),
        ((1.05, 0.22, 3.90), 0.48, SHADE_DEEP),
        (tuple(c1_tip + up * 0.10), 0.46, SHADE_DEEP),
        (tuple(c_tip + up * 0.12), 0.58, SHADE_MID),
        ((-1.22, -0.42, 3.25), 0.44, SHADE_DEEP),
        (tuple(d1_tip + up * 0.10), 0.46, SHADE_MID),
        (tuple(d_tip + up * 0.12), 0.62, SHADE_LIGHT),
        ((-0.80, 0.82, 4.35), 0.46, SHADE_MID),
        (tuple(e_tip + up * 0.08), 0.34, SHADE_DEEP),
    ]

    golden = math.pi * (3.0 - math.sqrt(5.0))
    for center, radius, base_index in masses:
        center = np.array(center, dtype=np.float64)

        # Cœur : 0,72 à 0,78 fois le rayon de la masse, teinte claire (0,95 à 1,05).
        height_factor = min(max((center[2] - 3.2) / 2.8, 0.0), 1.0)
        core_shade = float(np.clip(0.99 + 0.04 * height_factor + rng.uniform(-0.03, 0.03), 0.95, 1.05))
        hue_warm = rng.uniform(-0.03, 0.03)
        core_tint = (core_shade * (0.97 + hue_warm), core_shade, core_shade * (0.90 - hue_warm), 1.0)
        tc.add_core(cores, center, radius, rng, core_tint, rng.uniform(0.72, 0.78))

        # 2 à 3 verts par masse, autour du niveau de teinte validé.
        base = base_index + rng.uniform(-0.35, 0.35)
        indices = sorted({int(np.clip(round(base + off), 0, len(CARD_TINTS) - 1)) for off in (-1, 0, 1)})
        tints = [CARD_TINTS[i] for i in indices]

        card_count = 22 if radius >= 0.62 else 18 if radius >= 0.46 else 14
        # Répartition stratifiée (sphère de Fibonacci inclinée), comme basic_tree.
        spin = rng.uniform(0.0, 2.0 * math.pi)
        tilt = rng.uniform(-0.6, 0.6)
        ct, st = math.cos(tilt), math.sin(tilt)
        for i in range(card_count):
            t = min((i + rng.uniform(0.2, 0.8)) / card_count, 1.0)
            yy = 1.0 - 2.0 * t
            rr = math.sqrt(max(1.0 - yy * yy, 0.0))
            theta = golden * i + spin
            dx, dy, dz = rr * math.cos(theta), rr * math.sin(theta), yy
            direction = tc.normalize(np.array([dx, dy * ct - dz * st, dy * st + dz * ct]))
            distance = radius * rng.uniform(0.72, 0.96)
            position = center + direction * distance
            # Normale tournée vers l'extérieur et le haut pour capter la lumière.
            normal = direction * 0.9 + up * 0.45 + rng.normal(scale=0.28, size=3)
            # Cartes un peu plus petites que basic_tree, proportionnées à la masse.
            size = float(np.clip(0.30 + 0.45 * radius + rng.uniform(-0.05, 0.08), 0.38, 0.76))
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
        'leaf_atlas': tc.make_leaf_atlas(LEAF_PALETTE, seed=20271, background=(74, 100, 44)),
        'core': tc.make_core_texture(CORE_PALETTE, dark=(86, 120, 50), light=(128, 158, 66), seed=20274),
    }
    textures['bark'], textures['bark_normal'] = tc.make_bark_textures(seed=20272)
    tc.export_tree('sparse_tree', 'SparseTree', textures, build_sparse_tree(), BLEND_PATH, GLB_PATH)


if __name__ == '__main__':
    main()
