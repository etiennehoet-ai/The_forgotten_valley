"""Génère ancient_tree : arbre ancien et tortueux, tronc noueux, écorce grise/claire (4e arbre).

Lancement :
  blender.exe -b --factory-startup --python art/blender/build_ancient_tree.py

Sorties (écrites par tree_common.export_tree) :
  art/blender/textures/ancient_tree_leaf_atlas.png  (feuillage : 16 ramilles RGBA)
  art/blender/textures/ancient_tree_core.jpg        (cœurs de masses, opaque)
  art/blender/textures/ancient_tree_bark.jpg        (écorce dédiée grise/claire, 1024²)
  art/blender/textures/ancient_tree_bark_normal.jpg (relief de l'écorce, normal map 1024²)
  art/blender/ancient_tree.blend                    (source, textures intégrées)
  public/assets/models/ancient_tree.glb             (modèle exporté)

Structure : même système que basic_tree et sparse_tree (écorce, cœurs opaques, cartes
alpha-testées), appliqué à la silhouette validée en esquisse puis ajustée :
- tronc épais en zigzag torsadé (virages amples et rapprochés, surtout dans les 4
  premiers mètres), plus large vers le sol (0,80 m de rayon au pied, évasement en
  grosses racines-contreforts qui tournent avec la hauteur), 7 racines-charpentières
  en S, 7 nœuds/loupes ;
- 8 branches maîtresses asymétriques, port lourd qui retombe puis se relève ;
- branches nues sans feuilles près de la base (4) et branches mortes hautes (3) ;
- mousse et petites plantes au pied des racines (coussins vert sombre + cartes) ;
- couronne large en coussins, vert olive plus sombre sur la grande branche basse à l'est.
Hauteur ≈ 10,6 m, envergure ≈ 9 m.

Conventions : Blender en Z haut, origine au centre de la base du tronc, échelle en mètres.
L'export glTF convertit en Y haut pour Three.js.
"""

import math
import os
import sys

import bmesh
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tree_common as tc  # noqa: E402

BLEND_PATH = os.path.join(tc.ART_DIR, 'ancient_tree.blend')
GLB_PATH = os.path.join(tc.ROOT, 'public', 'assets', 'models', 'ancient_tree.glb')

# Palette de 10 verts (sRGB 0-255) : verts olive d'arbre ancien, un peu plus doux que basic_tree.
LEAF_PALETTE = [
    (48, 80, 46),
    (58, 92, 50),
    (70, 104, 54),
    (82, 114, 58),
    (94, 124, 62),
    (108, 134, 68),
    (122, 146, 76),
    (54, 88, 62),
    (68, 100, 68),
    (102, 122, 60),
]
CORE_PALETTE = [
    (56, 88, 50),
    (66, 98, 52),
    (76, 108, 56),
    (86, 118, 60),
    (98, 128, 64),
    (64, 98, 64),
]
# Multiplicateurs de couleur (COLOR_0) pour les cartes : du vert profond au vert clair.
CARD_TINTS = [
    (0.84, 0.92, 0.88),
    (0.88, 0.94, 0.80),
    (0.97, 1.02, 0.90),
    (1.05, 1.08, 0.92),
    (1.15, 1.14, 0.86),
]

# Tronc tordu en zigzag : (z, x, y, rayon), du pied au sommet.
# Plus large vers le sol ; virages amples et rapprochés dans les 4 premiers mètres
# (est → ouest → est → ouest → est), puis spirale plus douce jusqu'au sommet.
TRUNK = [
    (-0.30, 0.00, 0.00, 0.92),
    (0.02, 0.00, 0.00, 0.80),
    (0.38, 0.24, 0.06, 0.73),
    (0.85, 0.42, 0.14, 0.66),
    (1.35, 0.30, 0.16, 0.61),
    (1.85, 0.02, 0.08, 0.56),
    (2.35, -0.22, -0.04, 0.51),
    (2.85, -0.18, -0.12, 0.47),
    (3.35, 0.10, -0.16, 0.44),
    (3.85, 0.38, -0.10, 0.41),
    (4.45, 0.30, 0.00, 0.38),
    (5.10, -0.06, 0.08, 0.35),
    (5.75, -0.38, 0.12, 0.315),
    (6.40, -0.42, 0.20, 0.285),
    (7.05, -0.16, 0.22, 0.255),
    (7.70, 0.18, 0.12, 0.22),
    (8.35, 0.34, -0.04, 0.175),
    (8.92, 0.24, -0.14, 0.12),
    (9.35, 0.16, -0.10, 0.06),
]

# Racines-charpentières en S : (azimut, longueur, courbure latérale, rayon au départ).
ROOTS = [
    (20.0, 1.65, 0.55, 0.22),
    (72.0, 1.25, -0.45, 0.18),
    (128.0, 1.40, 0.50, 0.19),
    (190.0, 1.55, -0.55, 0.21),
    (242.0, 1.35, 0.50, 0.19),
    (300.0, 1.70, -0.55, 0.22),
    (348.0, 1.20, 0.45, 0.17),
]

# Nœuds et loupes sur le tronc : (z, azimut, rx, ry, rz).
BURLS = [
    (0.95, 50.0, 0.34, 0.30, 0.42),
    (1.70, 255.0, 0.32, 0.28, 0.40),
    (2.60, 135.0, 0.30, 0.27, 0.36),
    (3.55, 15.0, 0.28, 0.25, 0.34),
    (4.60, 200.0, 0.26, 0.23, 0.32),
    (5.90, 80.0, 0.24, 0.21, 0.28),
    (7.20, 300.0, 0.22, 0.20, 0.26),
]

# Branches maîtresses : (z départ, azimut, portée, montée du bout, courbure, rameaux, teinte).
LIMBS = [
    (4.20, 10.0, 3.40, 0.55, 0.45, 2, -0.35),   # grande branche basse est, masse sombre
    (3.40, 190.0, 3.00, 0.85, -0.40, 2, 0.0),   # branche ouest
    (2.85, 235.0, 2.30, 0.45, 0.30, 1, -0.1),   # basse sud-ouest
    (4.70, 100.0, 2.20, 0.70, 0.30, 1, -0.1),   # nord (arrière)
    (5.60, 40.0, 2.70, 0.95, -0.30, 2, 0.15),   # nord-est
    (6.30, 165.0, 2.40, 1.00, 0.35, 2, 0.25),   # ouest haut
    (6.00, 280.0, 1.80, 0.60, 0.25, 1, 0.05),   # sud
    (7.20, 330.0, 1.90, 0.75, -0.28, 1, 0.35),  # est haut
]

# Branches nues près de la base du tronc (sans feuilles) : (z, azimut, longueur, montée, courbure, rayon, fourches).
LOW_BARE = [
    (1.25, 65.0, 0.95, 0.30, 0.20, 0.090, 2),
    (1.80, 210.0, 1.30, 0.45, -0.28, 0.105, 2),
    (2.35, 325.0, 1.00, 0.35, 0.22, 0.095, 1),
    (2.95, 115.0, 1.15, 0.50, -0.24, 0.100, 1),
]

# Mousse et petites plantes au pied des racines : (azimut, distance, rayon, teinte, plantes).
MOSS_SPOTS = [
    (35.0, 1.20, 0.34, 0.80, 4),
    (95.0, 1.00, 0.30, 0.76, 3),
    (160.0, 1.15, 0.36, 0.82, 4),
    (215.0, 0.95, 0.28, 0.74, 3),
    (285.0, 1.30, 0.38, 0.84, 5),
    (330.0, 0.90, 0.26, 0.72, 2),
    (5.0, 1.50, 0.26, 0.78, 3),
]


def make_ancient_bark_textures(size=1024, seed=20292):
    """Écorce dédiée de l'arbre ancien : veines torsadées, crevasses profondes, tons gris/clairs."""
    rng = np.random.default_rng(seed)
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32)
    u = xs / size * 2.0 * math.pi
    v = ys / size * 2.0 * math.pi

    # Veines torsadées (fréquences entières en u et v : texture répétable).
    # (fréquence autour du tronc, enroulement vertical, amplitude, ondulation, fréquence d'ondulation)
    ridges = np.zeros((size, size), dtype=np.float32)
    for freq_u, twist_v, amp, wobble_freq, wobble_v in [
        (2, 1, 0.26, 1.3, 1),
        (3, -1, 0.24, 1.1, 2),
        (5, 2, 0.20, 1.3, 2),
        (7, -2, 0.15, 1.1, 3),
        (11, 3, 0.10, 1.0, 4),
        (16, -3, 0.07, 0.9, 5),
    ]:
        phase = rng.uniform(0.0, 2.0 * math.pi)
        wobble = wobble_freq * np.sin(v * wobble_v + rng.uniform(0.0, 2.0 * math.pi))
        wobble += 0.55 * wobble_freq * np.sin(v * (wobble_v + 2) + rng.uniform(0.0, 2.0 * math.pi))
        ridges += amp * np.sin(freq_u * u + twist_v * v + phase + wobble)
    ridge_h = (ridges - ridges.min()) / (ridges.max() - ridges.min())
    plates = ridge_h ** 1.25
    # Crevasses profondes et étroites entre les plaques.
    fissure = np.clip((0.42 - ridge_h) / 0.42, 0.0, 1.0) ** 1.1

    # Stries fines et grain, en suivant la torsion.
    striation = 0.5 + 0.5 * np.sin(30.0 * u - 5.0 * v + 2.2 * np.sin(v * 3.0 + 0.4) + 0.8 * np.sin(v * 7.0 + 1.3))
    striation *= 0.55 + 0.45 * np.sin(52.0 * u + 7.0 * v + 1.7 * np.sin(v * 5.0 + 2.1) + 0.9)
    grain = rng.random((size, size)).astype(np.float32)
    grain = (grain + np.roll(grain, 1, 0) + np.roll(grain, 1, 1) + np.roll(grain, 2, 0)) / 4.0
    grain = (grain - grain.min()) / (grain.max() - grain.min())

    height = 0.70 * plates + 0.15 * striation + 0.15 * grain
    height = height * (1.0 - 0.62 * fissure)
    height = (height - height.min()) / (height.max() - height.min())

    # Couleur grise/claire : creux gris foncé, plaques gris-beige, arêtes presque blanches.
    dark = np.array([52, 46, 40], dtype=np.float32)
    mid = np.array([130, 122, 108], dtype=np.float32)
    light = np.array([198, 190, 174], dtype=np.float32)
    t = height[..., None]
    color = np.where(t < 0.5, dark + (mid - dark) * (t / 0.5), mid + (light - mid) * ((t - 0.5) / 0.5))
    tone = 0.5 + 0.5 * np.sin(u * 1.0 + 0.9) * np.sin(v * 2.0 + 0.5)
    color *= (0.92 + 0.16 * tone)[..., None]
    # Légère teinte gris-vert (lichen) dans les creux.
    lichen_noise = np.sin(u * 2.0 + 0.7) * np.sin(v * 3.0 + 1.9) + 0.6 * np.sin(u * 5.0 - v * 2.0 + 0.3)
    lichen = np.clip((lichen_noise - 0.55) / 0.6, 0.0, 1.0) * (0.5 + 0.5 * fissure) * 0.35
    lichen_color = np.array([128, 134, 112], dtype=np.float32)
    color = color * (1.0 - lichen[..., None]) + lichen_color * lichen[..., None]
    color *= (1.0 - 0.5 * fissure)[..., None]

    albedo = np.zeros((size, size, 3), dtype=np.uint8)
    albedo[...] = np.clip(color + 0.5, 0.0, 255.0).astype(np.uint8)

    # Normal map dérivée de la hauteur (+U vers la droite, +V vers le haut).
    dh_du = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dh_dv = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    strength = 42.0
    nx = -dh_du * strength
    ny = -dh_dv * strength
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
    normal = np.zeros((size, size, 3), dtype=np.uint8)
    normal[..., 0] = np.clip((nx * inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    normal[..., 1] = np.clip((ny * inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    normal[..., 2] = np.clip((inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return albedo, normal


def trunk_flare(angle, z, _ring):
    """Évasement du pied en grosses racines-contreforts torsadées (les lobes tournent avec la hauteur)."""
    height = max(z, 0.0)
    twist = height * 1.1
    lobe_a = (0.5 + 0.5 * math.cos(4.0 * (angle + twist) + 0.5)) ** 1.5
    lobe_b = (0.5 + 0.5 * math.cos(3.0 * (angle + twist) + 2.2)) ** 1.8
    return 1.0 + math.exp(-height / 0.48) * (0.44 * lobe_a + 0.24 * lobe_b)


def bark_tint(point, u):
    """Teinte de l'écorce : plus claire en hauteur, mousse verdâtre sur le bas du tronc et des racines."""
    t = min(max(point[2] / 5.0, 0.0), 1.0)
    r = 0.82 + 0.18 * t
    g = 0.84 + 0.16 * t
    b = 0.86 + 0.18 * t
    if point[2] < 0.75:
        ang = u * 2.0 * math.pi
        patch = 0.5 + 0.5 * math.sin(ang * 3.0 + 0.9) * math.sin(point[2] * 6.0 + 0.4)
        moss = max(0.0, 1.0 - max(point[2], 0.0) / 0.75) * patch * 0.75
        r *= 1.0 - 0.42 * moss
        g *= 1.0 - 0.02 * moss
        b *= 1.0 - 0.55 * moss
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


def add_burl(builder, center, rx, ry, rz, rng, tint):
    """Nœud ou loupe d'écorce : icosphère irrégulière texturée avec l'écorce."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    phase = rng.uniform(0.0, 2.0 * math.pi, size=3)
    spin = rng.uniform(0.0, 2.0 * math.pi)
    cs, sn = math.cos(spin), math.sin(spin)
    index_map = {}
    for vert in bm.verts:
        d = np.array(vert.co[:])
        bump = 1.0 + 0.10 * math.sin(3.1 * d[0] + phase[0]) * math.sin(2.7 * d[1] + phase[1]) + 0.06 * math.sin(4.3 * d[2] + phase[2])
        offset = np.array([
            (d[0] * cs - d[1] * sn) * rx,
            (d[0] * sn + d[1] * cs) * ry,
            d[2] * rz,
        ]) * bump
        index_map[vert.index] = builder.vert(np.array(center) + offset)
    for face in bm.faces:
        indices = []
        uvs = []
        colors = []
        for vert in face.verts:
            d = vert.co
            indices.append(index_map[vert.index])
            uvs.append((0.04 + 0.92 * (0.5 + 0.5 * d[0]), 0.04 + 0.92 * (0.5 + 0.5 * d[2])))
            colors.append(tint)
        builder.face(tuple(indices), uvs, colors, smooth=True)
    bm.free()


def build_ancient_tree():
    bark = tc.MeshBuilder()
    cores = tc.MeshBuilder()
    cards = tc.MeshBuilder()
    rng = np.random.default_rng(20293)
    up = np.array([0.0, 0.0, 1.0])

    def polar(deg):
        rad = math.radians(deg)
        return np.array([math.cos(rad), math.sin(rad), 0.0])

    # (centre, rayon, bonus de teinte) de chaque coussin de feuillage.
    masses = []

    def add_mass(center, radius, bonus):
        masses.append((np.array(center, dtype=np.float64), float(radius), bonus))

    # Tronc épais, tordu, à la silhouette irrégulière.
    trunk_points = [(x, y, z) for z, x, y, _r in TRUNK]
    trunk_radii = [r for *_rest, r in TRUNK]
    tc.add_tube(
        bark, trunk_points, trunk_radii, sides=14, uv_u=2.0, uv_v=0.8, color_fn=bark_tint,
        fixed_frame=True, flare_fn=trunk_flare, cap_end=False, noise_amp=0.07, seed=1.0,
    )

    # Racines-charpentières qui rampent hors du tronc, en zigzag (deux virages en S).
    for k, (az, length, curl, r0) in enumerate(ROOTS):
        axis, radius = trunk_at(0.40)
        d = polar(az)
        side = np.array([-d[1], d[0], 0.0])
        start = axis + d * (radius * 0.80)
        mid = start + d * (length * 0.50) + side * (curl * 0.55) + up * (-0.26)
        end = start + d * length - side * (curl * 0.22) + up * (-0.36)
        seg1 = tc.cubic_bezier(
            start, start + d * (length * 0.16) + side * (curl * 0.30) + up * (-0.10),
            start + d * (length * 0.36) + side * (curl * 0.64) + up * (-0.20), mid, 5,
        )
        seg2 = tc.cubic_bezier(
            mid, mid + d * (length * 0.14) - side * (curl * 0.14) + up * (-0.05),
            mid + d * (length * 0.30) - side * (curl * 0.42) + up * (-0.04), end, 5,
        )
        pts = seg1 + seg2[1:]
        radii = [r0, r0 * 0.86, r0 * 0.74, r0 * 0.63, r0 * 0.53, r0 * 0.45, r0 * 0.37, r0 * 0.28, 0.05]
        tc.add_tube(
            bark, pts, radii, sides=5, uv_u=1.0, uv_v=0.9, color_fn=bark_tint, noise_amp=0.07, seed=80.0 + k,
        )

    # Nœuds et loupes sur le tronc.
    for k, (z, az, rx, ry, rz) in enumerate(BURLS):
        axis, radius = trunk_at(z)
        center = axis + polar(az) * (radius * 0.86)
        add_burl(bark, center, rx, ry, rz, rng, bark_tint(center, (k * 0.37) % 1.0))

    def twig(start, az_deg, length, rise, seed, r0=0.06):
        d = polar(az_deg)
        p1 = start + d * (length * 0.32) + up * (rise * 0.18 - 0.04)
        p2 = start + d * (length * 0.68) + up * (rise * 0.62)
        p3 = start + d * length + up * rise
        pts = tc.cubic_bezier(start, p1, p2, p3, 5)
        radii = [r0, r0 * 0.76, r0 * 0.54, r0 * 0.32, 0.018]
        tc.add_tube(
            bark, pts, radii, sides=5, uv_u=1.0, uv_v=0.9, color_fn=bark_tint, noise_amp=0.06, seed=seed,
        )
        return np.array(pts[-1], dtype=np.float64)

    def limb(z0, az_deg, reach, rise, bend, twig_count, bonus, seed):
        axis, trunk_r = trunk_at(z0)
        d = polar(az_deg)
        side = np.array([-d[1], d[0], 0.0])
        start = axis + d * (trunk_r * 0.72)
        # Port lourd : la branche retombe un peu avant de se relever.
        p1 = start + d * (reach * 0.24) + side * (bend * 0.12) + up * (rise * 0.05 - 0.28)
        p2 = start + d * (reach * 0.62) + side * (bend * 0.70) + up * (rise * 0.50 - 0.14)
        p3 = start + d * reach + side * bend + up * rise
        pts = tc.cubic_bezier(start, p1, p2, p3, 8)
        r0 = max(trunk_r * 0.60, 0.055)
        radii = [r0 + (0.032 - r0) * (i / 7.0) ** 0.8 for i in range(8)]
        tc.add_tube(
            bark, pts, radii, sides=6, uv_u=1.0, uv_v=0.9, color_fn=bark_tint, noise_amp=0.06, seed=seed,
        )
        pad_r = float(np.clip(0.50 + 0.16 * reach, 0.55, 1.02))
        sign = 1.0 if int(seed) % 2 == 0 else -1.0

        # Coussins de feuilles sur la moitié extérieure de la branche (le début reste nu).
        add_mass(np.array(pts[-1], dtype=np.float64) + up * 0.15, pad_r, bonus + 0.2)
        q, _ = tc.polyline_at(pts, 0.74)
        add_mass(q + side * (0.22 * sign) + up * 0.34, pad_r * 0.85, bonus)
        if reach >= 2.5:
            q, _ = tc.polyline_at(pts, 0.48)
            add_mass(q - side * (0.22 * sign) + up * 0.30, pad_r * 0.74, bonus - 0.15)

        # Rameaux secondaires noueux, chacun avec son coussin terminal.
        for k in range(twig_count):
            t_attach = 0.46 + 0.20 * k if twig_count > 1 else 0.62
            q, _ = tc.polyline_at(pts, t_attach)
            q_r = r0 + (0.032 - r0) * (t_attach ** 0.8)
            tw_sign = 1.0 if (k + int(seed)) % 2 == 0 else -1.0
            tw_len = float(np.clip(0.34 * reach, 0.60, 1.10)) * rng.uniform(0.88, 1.10)
            tw_rise = rng.uniform(0.30, 0.62)
            tip = twig(q, az_deg + tw_sign * rng.uniform(30.0, 48.0), tw_len, tw_rise, seed + 3.0 + k, r0=max(q_r * 0.6, 0.045))
            add_mass(tip + up * 0.12, pad_r * rng.uniform(0.68, 0.80), bonus + 0.1)
        return pts

    limb_pts = []
    for index, (z0, az, reach, rise, bend, twigs, bonus) in enumerate(LIMBS):
        limb_pts.append(limb(z0, az, reach, rise, bend, twigs, bonus, 10.0 + index))

    # Branche ou rameau nu (sans feuilles), avec fourches.
    def naked_limb(start, az_deg, length, rise, bend, r0, seed, forks=1):
        d = polar(az_deg)
        side = np.array([-d[1], d[0], 0.0])
        p1 = start + d * (length * 0.30) + side * (bend * 0.22) + up * (rise * 0.10 - 0.18)
        p2 = start + d * (length * 0.68) + side * (bend * 0.80) + up * (rise * 0.55 - 0.08)
        p3 = start + d * length + side * bend + up * rise
        pts = tc.cubic_bezier(start, p1, p2, p3, 7)
        radii = [r0 + (0.02 - r0) * (i / 6.0) ** 0.8 for i in range(7)]
        tc.add_tube(
            bark, pts, radii, sides=5, uv_u=1.0, uv_v=0.9, color_fn=bark_tint, noise_amp=0.07, seed=seed,
        )
        for k in range(forks):
            q, _ = tc.polyline_at(pts, 0.50 + 0.22 * k)
            for sign in (1.0, -1.0):
                fd = polar(az_deg + sign * rng.uniform(28.0, 50.0))
                fl = length * rng.uniform(0.30, 0.44)
                f1 = q + fd * (fl * 0.45) + up * rng.uniform(0.04, 0.22)
                f2 = q + fd * fl + up * rng.uniform(0.12, 0.40)
                fpts = tc.cubic_bezier(q, q + fd * (fl * 0.3) + up * 0.04, f1, f2, 4)
                tc.add_tube(
                    bark, fpts, [r0 * 0.5, r0 * 0.38, r0 * 0.26, 0.014], sides=4, uv_u=1.0, uv_v=0.9,
                    color_fn=bark_tint, noise_amp=0.06, seed=seed + 1.0 + k * 2.0 + (0.5 if sign > 0 else 0.0),
                )

    # Branches nues près de la base du tronc (sans feuilles).
    for k, (z, az, length, rise, bend, r0, forks) in enumerate(LOW_BARE):
        axis, radius = trunk_at(z)
        start = axis + polar(az) * (radius * 0.85)
        naked_limb(start, az, length, rise, bend, r0, 60.0 + k, forks)

    # Branches mortes nues qui dépassent de la couronne (comme sur la référence).
    top_axis, top_radius = trunk_at(9.15)
    naked_limb(top_axis + polar(140.0) * (top_radius * 0.6), 140.0, 1.85, 1.00, 0.28, 0.085, 71.0, forks=2)
    east_q, _ = tc.polyline_at(limb_pts[0], 0.70)
    naked_limb(east_q + up * 0.15, 16.0, 2.00, 0.60, 0.32, 0.080, 72.0, forks=2)
    mid_axis, mid_radius = trunk_at(6.45)
    naked_limb(mid_axis + polar(200.0) * (mid_radius * 0.8), 200.0, 1.70, 1.25, -0.25, 0.075, 73.0, forks=1)

    # Coussins du sommet : dôme principal et épaules décalées (couronne large et irrégulière).
    top_tip = trunk_at(9.30)[0]
    add_mass(np.array([top_tip[0], top_tip[1], 9.38]), 1.35, 0.6)
    add_mass(np.array([-1.20, 0.30, 8.72]), 1.12, 0.5)
    add_mass(np.array([1.10, -0.30, 8.38]), 0.98, 0.45)
    add_mass(np.array([-2.05, 0.10, 7.75]), 1.00, 0.35)
    add_mass(np.array([1.85, 0.70, 7.35]), 0.92, 0.3)

    # Feuillage : chaque coussin reçoit un cœur clair et des cartes de ramilles réparties
    # en surface (sphère de Fibonacci inclinée, enveloppe aplatie comme les coussins).
    golden = math.pi * (3.0 - math.sqrt(5.0))
    max_tint = len(CARD_TINTS) - 1
    for center, radius, bonus in masses:
        height_factor = min(max((center[2] - 2.4) / 7.2, 0.0), 1.0)
        core_shade = float(np.clip(0.97 + 0.05 * height_factor + rng.uniform(-0.03, 0.03), 0.93, 1.05))
        hue = rng.uniform(-0.03, 0.03)
        core_tint = (core_shade * (0.96 + hue), core_shade, core_shade * (0.90 - hue), 1.0)
        tc.add_core(cores, center, radius, rng, core_tint, rng.uniform(0.70, 0.76), flat=0.80)

        level = 0.45 + 2.65 * height_factor + bonus + rng.uniform(-0.35, 0.35)
        base_index = float(np.clip(level * max_tint / 3.0, 0.0, max_tint))
        indices = sorted({int(np.clip(round(base_index + off), 0, max_tint)) for off in (-1, 0, 1)})
        tints = [CARD_TINTS[i] for i in indices]

        card_count = 30 if radius >= 1.05 else 26 if radius >= 0.78 else 22 if radius >= 0.60 else 16
        spin = rng.uniform(0.0, 2.0 * math.pi)
        tilt = rng.uniform(-0.5, 0.5)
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
            position = center + np.array([local[0], local[1], local[2] * 0.80])
            normal = direction * 0.9 + up * 0.45 + rng.normal(scale=0.28, size=3)
            size = float(np.clip(0.48 + 0.34 * radius + rng.uniform(-0.05, 0.08), 0.50, 0.92))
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

    # Mousse et petites plantes au pied des racines : coussins vert sombre et cartes dressées.
    for az, distance, radius, shade, plant_count in MOSS_SPOTS:
        pos = polar(az) * distance
        center = np.array([pos[0], pos[1], 0.10])
        moss_tint = (shade * 0.80, shade, shade * 0.66, 1.0)
        tc.add_core(cores, center, radius, rng, moss_tint, 0.92, flat=0.42)
        for _ in range(plant_count):
            angle = rng.uniform(0.0, 2.0 * math.pi)
            radial = np.array([math.cos(angle), math.sin(angle), 0.0])
            size = rng.uniform(0.30, 0.46)
            base = center + radial * (radius * rng.uniform(0.15, 0.80))
            position = base + up * (size * 0.34)
            normal = radial * rng.uniform(0.3, 0.7) + up * 0.35 + rng.normal(scale=0.25, size=3)
            plant_shade = rng.uniform(0.98, 1.14)
            plant_tint = (plant_shade * 0.95, plant_shade, plant_shade * 0.78, 1.0)
            tc.add_card(cards, position, normal, size, tc.cell_uv(int(rng.integers(0, tc.SPRAY_CELLS))), plant_tint, rng)

    return bark, cores, cards


def main():
    textures = {
        'leaf_atlas': tc.make_leaf_atlas(LEAF_PALETTE, seed=20291, background=(62, 96, 52)),
        'core': tc.make_core_texture(CORE_PALETTE, dark=(58, 92, 52), light=(98, 130, 68), seed=20294),
    }
    textures['bark'], textures['bark_normal'] = make_ancient_bark_textures(seed=20292)
    tc.export_tree('ancient_tree', 'AncientTree', textures, build_ancient_tree(), BLEND_PATH, GLB_PATH)


if __name__ == '__main__':
    main()
