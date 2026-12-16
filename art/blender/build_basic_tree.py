"""Génère basic_tree : feuillu rond, arbre de référence (1er arbre).

Lancement :
  blender.exe -b --factory-startup --python art/blender/build_basic_tree.py

Sorties (écrites par tree_common.export_tree) :
  art/blender/textures/basic_tree_leaf_atlas.png  (feuillage : 16 ramilles RGBA)
  art/blender/textures/basic_tree_core.jpg        (cœurs de masses, opaque)
  art/blender/textures/basic_tree_bark.jpg        (écorce, 1024²)
  art/blender/textures/basic_tree_bark_normal.jpg (relief de l'écorce, normal map 1024²)
  art/blender/basic_tree.blend                    (source, textures intégrées)
  public/assets/models/basic_tree.glb             (modèle exporté)

Structure : écorce (TreeBark), cœurs de feuillage opaques (TreeFoliageCores) et cartes
de feuilles alpha-testées (TreeFoliageCards). Les cœurs sont laissés hors de la passe
d'ombre côté Three.js pour laisser passer la lumière dans la couronne.

Conventions : Blender en Z haut, origine au centre de la base du tronc, échelle en mètres.
L'export glTF convertit en Y haut pour Three.js.
"""

import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tree_common as tc  # noqa: E402

BLEND_PATH = os.path.join(tc.ART_DIR, 'basic_tree.blend')
GLB_PATH = os.path.join(tc.ROOT, 'public', 'assets', 'models', 'basic_tree.glb')

# Palette de 10 verts (sRGB 0-255) : profonds, moyens, frais, jaune-vert, bleutés et olive.
LEAF_PALETTE = [
    (50, 96, 48),
    (62, 110, 52),
    (78, 126, 54),
    (92, 140, 58),
    (106, 152, 64),
    (124, 166, 70),
    (142, 178, 80),
    (58, 112, 74),
    (72, 126, 84),
    (110, 138, 62),
]
CORE_PALETTE = [
    (62, 104, 52),
    (74, 118, 56),
    (86, 130, 60),
    (98, 142, 66),
    (110, 152, 72),
    (72, 118, 76),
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
    """Évasement du pied du tronc en racines-contreforts irrégulières."""
    height = max(z, 0.0)
    lobe_a = (0.5 + 0.5 * math.cos(4.0 * angle + 0.6)) ** 1.6
    lobe_b = (0.5 + 0.5 * math.cos(2.0 * angle + 2.0)) ** 2.0
    return 1.0 + math.exp(-height / 0.36) * (0.34 * lobe_a + 0.18 * lobe_b)


def build_basic_tree():
    bark = tc.MeshBuilder()
    cores = tc.MeshBuilder()
    cards = tc.MeshBuilder()
    rng = np.random.default_rng(20263)
    up = np.array([0.0, 0.0, 1.0])

    # Tronc plus robuste, légèrement sinueux, évasement en racines à la base.
    trunk_points = [
        (0.00, 0.00, -0.25),
        (0.00, 0.00, 0.02),
        (0.02, 0.01, 0.32),
        (0.05, 0.02, 0.70),
        (0.03, 0.04, 1.10),
        (-0.03, 0.03, 1.50),
        (-0.04, 0.00, 1.90),
        (0.02, -0.02, 2.25),
        (0.08, -0.02, 2.55),
        (0.14, -0.01, 2.85),
        (0.18, 0.00, 3.10),
    ]
    trunk_radii = [0.54, 0.51, 0.43, 0.385, 0.355, 0.335, 0.315, 0.295, 0.275, 0.24, 0.19]
    tc.add_tube(
        bark,
        trunk_points,
        trunk_radii,
        sides=16,
        uv_u=2.0,
        uv_v=0.8,
        color_fn=tc.bark_tint,
        fixed_frame=True,
        flare_fn=trunk_flare,
        cap_end=False,
        noise_amp=0.04,
        seed=1.0,
    )

    def polar(deg):
        rad = math.radians(deg)
        return np.array([math.cos(rad), math.sin(rad), 0.0])

    # (centre, rayon) de chaque masse de feuillage, déduite des branches et sous-branches.
    masses = []

    # Branches maîtresses étagées : azimut, portée, z départ, z bout, rayon base, rayon bout,
    # courbure latérale, rayon de la masse terminale. Volontairement asymétriques :
    # basses et longues à l'est/sud-est, plus hautes au nord-ouest.
    branch_specs = [
        (18.0, 2.35, 2.55, 4.10, 0.185, 0.050, 0.35, 0.98),
        (92.0, 2.15, 2.68, 4.85, 0.165, 0.045, -0.30, 0.90),
        (152.0, 2.25, 2.80, 5.45, 0.175, 0.045, 0.25, 0.94),
        (226.0, 2.05, 2.62, 4.30, 0.160, 0.045, -0.28, 0.86),
        (308.0, 2.30, 2.50, 4.45, 0.170, 0.045, 0.30, 0.92),
    ]
    for index, (az, reach, z0, z1, r0, r1, bend, tip_radius) in enumerate(branch_specs):
        d = polar(az)
        side = np.array([-d[1], d[0], 0.0])
        start = np.array([d[0] * 0.10, d[1] * 0.10, z0])
        p1 = start + d * (reach * 0.22) + side * (bend * 0.25) + up * 0.35
        p2 = start + d * (reach * 0.62) + side * (bend * 0.85) + up * ((z1 - z0) * 0.74)
        p3 = start + d * reach + side * bend + up * (z1 - z0)
        points = tc.cubic_bezier(start, p1, p2, p3, 8)
        radii = [r0 + (r1 - r0) * (i / 7.0) ** 0.85 for i in range(8)]
        tc.add_tube(
            bark,
            points,
            radii,
            sides=8,
            uv_u=1.0,
            uv_v=0.8,
            color_fn=tc.bark_tint,
            noise_amp=0.05,
            seed=10.0 + index,
        )

        # Deux sous-branches par branche maîtresse : étagement en hauteur et directions écartées.
        subs = [
            (0.44, 1.0, 36.0, 1.05, 0.78, 0.76),
            (0.66, -1.0, 30.0, 0.85, 0.60, 0.68),
        ]
        for sub_index, (t_attach, side_sign, az_offset, length, rise, sub_radius) in enumerate(subs):
            q, _ = tc.polyline_at(points, t_attach)
            q_radius = r0 + (r1 - r0) * (t_attach ** 0.85)
            d_sub = polar(az + side_sign * az_offset)
            s1 = q + d_sub * (length * 0.30) + up * (rise * 0.16)
            s2 = q + d_sub * (length * 0.66) + up * (rise * 0.74)
            s3 = q + d_sub * length + up * rise
            sub_points = tc.cubic_bezier(q, s1, s2, s3, 6)
            sub_r0 = q_radius * 0.62
            sub_radii = [sub_r0 + (0.024 - sub_r0) * (i / 5.0) for i in range(6)]
            tc.add_tube(
                bark,
                sub_points,
                sub_radii,
                sides=6,
                uv_u=1.0,
                uv_v=0.9,
                color_fn=tc.bark_tint,
                noise_amp=0.05,
                seed=40.0 + index * 2 + sub_index,
            )
            masses.append((s3 + up * 0.10 + d_sub * 0.05, sub_radius + rng.uniform(-0.03, 0.03)))

        # Masse médiane portée par le milieu de la branche.
        mid, _ = tc.polyline_at(points, 0.50)
        side_pick = 1.0 if index % 2 == 0 else -1.0
        mid_center = mid + side * (0.22 * side_pick) + d * 0.10 + up * 0.48
        masses.append((mid_center, 0.78 + rng.uniform(-0.04, 0.08)))

        # Masse terminale, au bout de la branche.
        masses.append((p3 + up * 0.10, tip_radius))

    # Flèche centrale : sommet principal et épaule décalée pour un faîte en deux lobes.
    leader_points = tc.cubic_bezier(
        (0.18, 0.00, 2.95),
        (0.02, 0.04, 3.85),
        (0.48, 0.16, 5.05),
        (0.22, -0.14, 6.35),
        8,
    )
    leader_radii = [0.215 + (0.05 - 0.215) * (i / 7.0) ** 0.8 for i in range(8)]
    tc.add_tube(
        bark,
        leader_points,
        leader_radii,
        sides=8,
        uv_u=1.0,
        uv_v=0.8,
        color_fn=tc.bark_tint,
        noise_amp=0.05,
        seed=60.0,
    )
    masses.append((np.array([0.22, -0.14, 6.46]), 0.96))
    side_top, _ = tc.polyline_at(leader_points, 0.68)
    masses.append((side_top + np.array([0.72, 0.58, 0.36]), 0.86))
    # Deux masses de liaison sur la flèche : relient le sommet et l'épaule au reste de la couronne.
    bridge_top, _ = tc.polyline_at(leader_points, 0.80)
    masses.append((bridge_top + np.array([0.00, 0.30, 0.30]), 0.84))
    bridge_mid, _ = tc.polyline_at(leader_points, 0.50)
    masses.append((bridge_mid + np.array([-0.65, 0.45, 0.35]), 0.84))

    # Feuillage : 24 masses irrégulières, chacune avec un petit cœur clair et des cartes
    # de 0,46 à 0,80 m réparties en surface, tournées vers l'extérieur et le haut.
    for center, radius in masses:
        center = np.array(center, dtype=np.float64)
        height_factor = min(max((center[2] - 3.2) / 2.8, 0.0), 1.0)

        # Cœur : 0,72 à 0,78 fois le rayon de la masse, teinte claire (0,95 à 1,05).
        core_shade = float(np.clip(0.99 + 0.04 * height_factor + rng.uniform(-0.03, 0.03), 0.95, 1.05))
        hue_warm = rng.uniform(-0.03, 0.03)
        core_tint = (core_shade * (0.97 + hue_warm), core_shade, core_shade * (0.90 - hue_warm), 1.0)
        tc.add_core(cores, center, radius, rng, core_tint, rng.uniform(0.72, 0.78))

        # 2 à 3 verts par masse, plus clairs en haut de la couronne.
        base_index = 1.0 + 1.5 * height_factor + rng.uniform(-0.45, 0.45)
        indices = sorted({int(np.clip(round(base_index + off), 0, len(CARD_TINTS) - 1)) for off in (-1, 0, 1)})
        tints = [CARD_TINTS[i] for i in indices]

        card_count = 26 if radius >= 0.85 else 22 if radius >= 0.70 else 18
        # Répartition stratifiée (sphère de Fibonacci inclinée) : enveloppe régulière,
        # sans grand trou laissant voir le cœur.
        spin = rng.uniform(0.0, 2.0 * math.pi)
        tilt = rng.uniform(-0.6, 0.6)
        ct, st = math.cos(tilt), math.sin(tilt)
        golden = math.pi * (3.0 - math.sqrt(5.0))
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
            size = float(np.clip(rng.uniform(0.50, 0.72) + 0.08 * radius, 0.46, 0.80))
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
        'leaf_atlas': tc.make_leaf_atlas(LEAF_PALETTE, seed=20261, background=(58, 92, 48)),
        'core': tc.make_core_texture(CORE_PALETTE, dark=(70, 114, 56), light=(108, 148, 72), seed=20264),
    }
    textures['bark'], textures['bark_normal'] = tc.make_bark_textures(seed=20262)
    tc.export_tree('basic_tree', 'BasicTree', textures, build_basic_tree(), BLEND_PATH, GLB_PATH)


if __name__ == '__main__':
    main()
