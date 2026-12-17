"""Génère cliff_pine : pin penché en balcon, galettes de feuillage étagées (5e arbre).

Lancement :
  blender.exe -b --factory-startup --python art/blender/build_cliff_pine.py

Sorties (écrites par tree_common.export_tree) :
  art/blender/textures/cliff_pine_leaf_atlas.png  (aiguillées : 16 rameaux d'aiguilles RGBA)
  art/blender/textures/cliff_pine_core.jpg        (cœurs de galettes d'aiguilles, opaque)
  art/blender/textures/cliff_pine_bark.jpg        (écorce dédiée brun-rouge/gris, 1024²)
  art/blender/textures/cliff_pine_bark_normal.jpg (relief de l'écorce, normal map 1024²)
  art/blender/cliff_pine.blend                    (source, textures intégrées)
  public/assets/models/cliff_pine.glb             (modèle exporté)

Structure : même système que slender_conifer (écorce, cœurs opaques, cartes alpha-testées),
appliqué à la silhouette validée en esquisse :
- tronc penché vers l'est (≈ 25–30°) et sinueux, évasement et racines d'ancrage,
  3 nœuds/loupes ;
- 11 branches en bras tendu, chacune portant une galette plate (« nuage » de pin),
  plus un coussin plus clair posé dessus pour l'étagement ;
- galettes faites d'un cœur aplati et de cartes d'aiguillées : rosace à plat sur le dessus,
  éventails verticaux sur le pourtour, franges sous le bord et touffes montantes ;
- branche morte nue au sommet (avec fourche) et deux petits chicots bas ;
- écorce dédiée : plaques brun-rouge/gris en écailles, fissures profondes, normal map.
Hauteur ≈ 7,4 m, envergure ≈ 9,2 m.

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

BLEND_PATH = os.path.join(tc.ART_DIR, 'cliff_pine.blend')
GLB_PATH = os.path.join(tc.ROOT, 'public', 'assets', 'models', 'cliff_pine.glb')

# Palette de 10 verts de pin (sRGB 0-255) : verts bleutés et sombres, un peu plus clairs que slender_conifer.
NEEDLE_PALETTE = [
    (30, 58, 44),
    (36, 66, 48),
    (44, 76, 52),
    (52, 86, 54),
    (62, 94, 58),
    (72, 104, 62),
    (40, 72, 58),
    (50, 82, 64),
    (32, 64, 48),
    (84, 114, 68),
]
CORE_PALETTE = [
    (28, 54, 40),
    (34, 62, 44),
    (40, 70, 48),
    (46, 78, 50),
    (52, 84, 54),
    (36, 64, 50),
]
# Multiplicateurs de couleur (COLOR_0) pour les cartes : du vert profond au vert clair.
CARD_TINTS = [
    (0.82, 0.90, 0.86),
    (0.88, 0.94, 0.80),
    (0.97, 1.02, 0.90),
    (1.05, 1.08, 0.92),
    (1.15, 1.14, 0.86),
]

# Tronc penché vers l'est en courbe : (z, x, y, rayon), du pied au sommet.
TRUNK = [
    (-0.30, 0.00, 0.00, 0.70),
    (0.02, 0.00, 0.00, 0.52),
    (0.65, 0.28, 0.02, 0.44),
    (1.35, 0.72, 0.04, 0.39),
    (2.05, 1.20, 0.03, 0.36),
    (2.78, 1.62, 0.00, 0.33),
    (3.55, 1.88, -0.04, 0.30),
    (4.35, 2.12, -0.02, 0.26),
    (5.10, 2.42, 0.03, 0.21),
    (5.70, 2.62, 0.06, 0.14),
    (6.15, 2.72, 0.06, 0.07),
]

# Galettes de feuillage étagées : (cx, cy, cz, rx, ry, rz, hauteur d'attache sur le tronc, courbure latérale du bras).
PADS = [
    (2.55, 0.05, 6.55, 1.80, 1.45, 0.48, 5.55, 0.20),
    (1.35, -0.15, 6.20, 1.25, 1.05, 0.40, 5.15, -0.20),
    (4.05, 0.25, 5.95, 1.35, 1.10, 0.42, 4.95, 0.25),
    (4.55, -0.35, 5.20, 1.42, 1.20, 0.42, 4.55, -0.25),
    (4.00, 0.55, 4.40, 1.35, 1.15, 0.40, 3.95, 0.25),
    (0.15, 0.35, 5.15, 1.40, 1.15, 0.40, 4.55, 0.20),
    (-0.55, -0.45, 4.30, 1.45, 1.20, 0.42, 3.70, -0.20),
    (-2.15, 0.35, 3.75, 1.35, 1.10, 0.40, 3.05, 0.30),
    (1.75, 1.55, 5.40, 1.30, 1.05, 0.38, 4.70, 0.20),
    (2.35, -1.45, 4.60, 1.30, 1.05, 0.40, 4.05, -0.20),
    (1.55, -0.55, 3.50, 0.95, 0.80, 0.35, 2.70, 0.15),
]

# Racines d'ancrage qui épousent le sol : (azimut, longueur, courbure latérale en S, rayon au départ).
ROOTS = [
    (150.0, 1.30, 0.35, 0.16),
    (225.0, 1.10, -0.30, 0.14),
    (35.0, 1.00, 0.30, 0.14),
    (300.0, 0.90, -0.25, 0.12),
    (90.0, 0.80, 0.25, 0.11),
]

# Nœuds et loupes sur le tronc : (z, azimut, rx, ry, rz).
BURLS = [
    (1.55, 20.0, 0.25, 0.22, 0.31),
    (3.15, 210.0, 0.23, 0.21, 0.29),
    (4.55, 110.0, 0.20, 0.18, 0.25),
]

# Petits chicots bas et nus : (z, azimut, longueur, montée).
STUBS = [
    (1.40, 250.0, 0.42, 0.10),
    (2.30, 60.0, 0.36, 0.14),
]


def make_cliff_pine_bark_textures(size=1024, seed=25292):
    """Écorce dédiée du pin en balcon : plaques brun-rouge/gris en écailles, fissures profondes."""
    rng = np.random.default_rng(seed)
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32)
    u = xs / size * 2.0 * math.pi
    v = ys / size * 2.0 * math.pi

    # Plaques d'écailles allongées le long du tronc (fréquences entières : texture répétable).
    ridges = np.zeros((size, size), dtype=np.float32)
    for freq_u, drift_v, amp, wob in [
        (4, 1, 0.20, 1.35),
        (6, -1, 0.19, 1.20),
        (9, 2, 0.15, 1.50),
        (13, -2, 0.11, 1.30),
        (19, 3, 0.07, 1.10),
    ]:
        phase = rng.uniform(0.0, 2.0 * math.pi)
        wobble = wob * np.sin(v * max(abs(drift_v), 1) + rng.uniform(0.0, 2.0 * math.pi))
        ridges += amp * np.sin(freq_u * u + drift_v * v + phase + wobble)
    ridge_h = (ridges - ridges.min()) / (ridges.max() - ridges.min())
    plates = ridge_h ** 0.90
    crack_v = np.clip((0.36 - ridge_h) / 0.36, 0.0, 1.0) ** 1.25

    # Cassures transversales : les plaques se détachent en écailles.
    breaks = np.zeros((size, size), dtype=np.float32)
    for freq_v, drive_u, amp, wob in [
        (5, 2, 0.34, 1.9),
        (8, -2, 0.26, 2.1),
        (12, 3, 0.16, 1.7),
    ]:
        phase = rng.uniform(0.0, 2.0 * math.pi)
        wobble = wob * np.sin(u * drive_u + rng.uniform(0.0, 2.0 * math.pi))
        breaks += amp * np.sin(freq_v * v + phase + wobble)
    breaks_h = (breaks - breaks.min()) / (breaks.max() - breaks.min())
    crack_h = np.clip((0.30 - breaks_h) / 0.30, 0.0, 1.0) ** 1.5
    fissure = np.clip(crack_v + 0.70 * crack_h * plates, 0.0, 1.0)

    # Stries fines et grain, en suivant les écailles.
    striation = 0.5 + 0.5 * np.sin(28.0 * u + 4.0 * v + 1.9 * np.sin(v * 3.0 + 0.5) + 0.7 * np.sin(v * 7.0 + 1.2))
    striation *= 0.55 + 0.45 * np.sin(46.0 * u - 6.0 * v + 1.5 * np.sin(v * 5.0 + 2.0) + 0.8)
    grain = rng.random((size, size)).astype(np.float32)
    grain = (grain + np.roll(grain, 1, 0) + np.roll(grain, 1, 1) + np.roll(grain, 2, 0)) / 4.0
    grain = (grain - grain.min()) / (grain.max() - grain.min())

    height = 0.72 * plates + 0.16 * striation + 0.12 * grain
    height = height * (1.0 - 0.60 * fissure)
    height = (height - height.min()) / (height.max() - height.min())

    # Couleur : creux brun très sombre, plaques brun-rouge/gris, arêtes gris clair.
    dark = np.array([32, 23, 18], dtype=np.float32)
    mid = np.array([96, 70, 51], dtype=np.float32)
    light = np.array([154, 120, 90], dtype=np.float32)
    t = height[..., None]
    color = np.where(t < 0.5, dark + (mid - dark) * (t / 0.5), mid + (light - mid) * ((t - 0.5) / 0.5))
    tone = 0.5 + 0.5 * np.sin(u * 1.0 + 0.6) * np.sin(v * 2.0 + 1.3)
    color *= (0.90 + 0.18 * tone)[..., None]
    # Lichen gris-vert dans les creux et sur quelques plaques.
    lichen_noise = np.sin(u * 2.0 + 0.9) * np.sin(v * 3.0 + 1.6) + 0.6 * np.sin(u * 5.0 - v * 2.0 + 0.5)
    lichen = np.clip((lichen_noise - 0.45) / 0.6, 0.0, 1.0) * (0.35 + 0.65 * fissure) * 0.40
    lichen_color = np.array([124, 128, 104], dtype=np.float32)
    color = color * (1.0 - lichen[..., None]) + lichen_color * lichen[..., None]
    color *= (1.0 - 0.46 * fissure)[..., None]

    albedo = np.zeros((size, size, 3), dtype=np.uint8)
    albedo[...] = np.clip(color + 0.5, 0.0, 255.0).astype(np.uint8)

    # Normal map dérivée de la hauteur (+U vers la droite, +V vers le haut).
    dh_du = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dh_dv = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    strength = 40.0
    nx = -dh_du * strength
    ny = -dh_dv * strength
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
    normal = np.zeros((size, size, 3), dtype=np.uint8)
    normal[..., 0] = np.clip((nx * inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    normal[..., 1] = np.clip((ny * inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    normal[..., 2] = np.clip((inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return albedo, normal


def make_cliff_pine_core_texture(size=512, seed=25295):
    """Masse dense d'aiguilles pour les cœurs : fond vert sombre nuancé, aiguilles courtes et serrées."""
    rng = np.random.default_rng(seed)
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32)
    u = xs / size * 2.0 * math.pi
    v = ys / size * 2.0 * math.pi
    blend = 0.5 + 0.5 * np.sin(u * 1.0 + 0.4) * np.sin(v * 1.0 + 1.1)
    dark = np.array([26, 50, 38], dtype=np.float32)
    light = np.array([62, 92, 60], dtype=np.float32)
    color = dark[None, None, :] + (light - dark)[None, None, :] * blend[..., None]

    buf = np.zeros((size, size, 4), dtype=np.float32)
    buf[..., :3] = color / 255.0
    buf[..., 3] = 1.0
    for _ in range(1000):
        cx = rng.uniform(0.0, size)
        cy = rng.uniform(0.0, size)
        angle = rng.uniform(0.0, 2.0 * math.pi)
        length = rng.uniform(18.0, 36.0)
        width = rng.uniform(2.6, 4.0)
        stroke_color = CORE_PALETTE[int(rng.integers(0, len(CORE_PALETTE)))]
        tc.draw_needle(buf, cx, cy, angle, length, width, stroke_color)

    return np.clip(buf[..., :3] * 255.0 + 0.5, 0.0, 255.0).astype(np.uint8)


def trunk_flare(angle, z, _ring):
    """Évasement du pied en racines d'ancrage (arbre de pente)."""
    height = max(z, 0.0)
    lobe_a = (0.5 + 0.5 * math.cos(3.0 * angle + 1.1)) ** 1.6
    lobe_b = (0.5 + 0.5 * math.cos(5.0 * angle + 0.3)) ** 1.8
    return 1.0 + math.exp(-height / 0.38) * (0.30 * lobe_a + 0.16 * lobe_b)


def bark_tint(point, _u):
    """Teinte de l'écorce : plus sombre au pied, un peu plus claire en hauteur."""
    t = min(max(point[2] / 4.5, 0.0), 1.0)
    return (0.78 + 0.16 * t, 0.80 + 0.13 * t, 0.78 + 0.16 * t, 1.0)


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


def add_flat_core(builder, center, rx, ry, rz, rng, tint):
    """Cœur de galette : icosphère irrégulière opaque écrasée (rx, ry, rz), texture d'aiguilles."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    phase = rng.uniform(0.0, 2.0 * math.pi, size=3)
    index_map = {}
    for vert in bm.verts:
        d = np.array(vert.co[:])
        bump = (
            1.0
            + 0.09 * math.sin(3.1 * d[0] + phase[0]) * math.sin(2.7 * d[1] + phase[1])
            + 0.07 * math.sin(4.3 * d[2] + phase[2])
        )
        position = np.array(center) + np.array([d[0] * rx, d[1] * ry, d[2] * rz]) * bump
        index_map[vert.index] = builder.vert(position)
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


def add_burl(builder, center, rx, ry, rz, rng, tint):
    """Nœud ou loupe d'écorce : icosphère irrégulière texturée avec l'écorce (UV d'écorce, subdiv 2)."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    phase = rng.uniform(0.0, 2.0 * math.pi, size=3)
    spin = rng.uniform(0.0, 2.0 * math.pi)
    cs, sn = math.cos(spin), math.sin(spin)
    index_map = {}
    for vert in bm.verts:
        d = np.array(vert.co[:])
        bump = (
            1.0
            + 0.10 * math.sin(3.1 * d[0] + phase[0]) * math.sin(2.7 * d[1] + phase[1])
            + 0.06 * math.sin(4.3 * d[2] + phase[2])
        )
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


def build_cliff_pine():
    bark = tc.MeshBuilder()
    cores = tc.MeshBuilder()
    cards = tc.MeshBuilder()
    rng = np.random.default_rng(25293)
    up = np.array([0.0, 0.0, 1.0])

    def polar(deg):
        rad = math.radians(deg)
        return np.array([math.cos(rad), math.sin(rad), 0.0])

    # Tronc penché, sinueux, à évasement en racines d'ancrage.
    trunk_points = [(x, y, z) for z, x, y, _r in TRUNK]
    trunk_radii = [r for *_rest, r in TRUNK]
    tc.add_tube(
        bark, trunk_points, trunk_radii, sides=14, uv_u=2.0, uv_v=0.8, color_fn=bark_tint,
        fixed_frame=True, flare_fn=trunk_flare, cap_end=False, noise_amp=0.07, seed=1.0,
    )

    # Racines d'ancrage en S qui rampent hors du tronc et s'enfoncent dans le sol.
    axis, radius = trunk_at(0.32)
    for k, (az, length, curl, r0) in enumerate(ROOTS):
        d = polar(az)
        side = np.array([-d[1], d[0], 0.0])
        start = axis + d * (radius * 0.80)
        mid = start + d * (length * 0.52) + side * (curl * 0.60) + up * (-0.20)
        end = start + d * length - side * (curl * 0.15) + up * (-0.38)
        seg1 = tc.cubic_bezier(
            start, start + d * (length * 0.16) + side * (curl * 0.30) + up * (-0.06),
            start + d * (length * 0.36) + side * (curl * 0.70) + up * (-0.14), mid, 5,
        )
        seg2 = tc.cubic_bezier(
            mid, mid + d * (length * 0.14) - side * (curl * 0.15) + up * (-0.04),
            mid + d * (length * 0.30) - side * (curl * 0.45) + up * (-0.04), end, 5,
        )
        rpts = seg1 + seg2[1:]
        radii = [r0, r0 * 0.88, r0 * 0.78, r0 * 0.66, r0 * 0.56, r0 * 0.46, r0 * 0.36, r0 * 0.25, 0.05]
        tc.add_tube(
            bark, rpts, radii, sides=5, uv_u=1.0, uv_v=0.9, color_fn=bark_tint, noise_amp=0.07, seed=80.0 + k,
        )

    # Nœuds et loupes sur le tronc.
    for k, (z, az, rx, ry, rz) in enumerate(BURLS):
        axis, tr = trunk_at(z)
        center = axis + polar(az) * (tr * 0.86)
        add_burl(bark, center, rx, ry, rz, rng, bark_tint(center, (k * 0.37) % 1.0))

    # Petits chicots bas et nus.
    for k, (z, az, length, rise) in enumerate(STUBS):
        axis, tr = trunk_at(z)
        d = polar(az)
        start = axis + d * (tr * 0.72)
        pts = tc.cubic_bezier(
            start, start + d * (length * 0.35) + up * (rise * 0.15),
            start + d * (length * 0.72) + up * (rise * 0.55), start + d * length + up * rise, 4,
        )
        tc.add_tube(
            bark, pts, [0.048, 0.038, 0.028, 0.016], sides=4, uv_u=1.0, uv_v=0.9,
            color_fn=bark_tint, noise_amp=0.04, seed=60.0 + k,
        )

    # (centre, rx, ry, rz, bonus de teinte, coussin secondaire) de chaque galette.
    masses = []

    # Bras tendu vers chaque galette, avec galette principale et coussin plus clair posé dessus.
    for k, (cx, cy, cz, rx, ry, rz, z_attach, bend) in enumerate(PADS):
        axis, tr = trunk_at(z_attach)
        end = np.array([cx, cy, cz - rz * 0.55])
        hvec = np.array([end[0] - axis[0], end[1] - axis[1], 0.0])
        hlen = float(np.linalg.norm(hvec))
        d = hvec / hlen if hlen > 0.05 else polar(0.0)
        side = np.array([-d[1], d[0], 0.0])
        start = axis + d * (tr * 0.70)
        p1 = start + (end - start) * 0.26 + up * 0.24
        p2 = start + (end - start) * 0.66 + up * 0.30 + side * bend
        pts = tc.cubic_bezier(start, p1, p2, end, 8)
        r0 = max(tr * 0.52, 0.055)
        radii = [r0 + (0.030 - r0) * (i / 7.0) ** 0.8 for i in range(8)]
        tc.add_tube(
            bark, pts, radii, sides=7, uv_u=1.0, uv_v=0.9, color_fn=bark_tint, noise_amp=0.06, seed=10.0 + k,
        )

        bonus = (cz - 3.4) * 0.08
        masses.append((np.array([cx, cy, cz], dtype=np.float64), rx, ry, rz, bonus, False))
        if rx >= 1.25:
            lx = rng.uniform(-0.42, 0.42)
            ly = rng.uniform(-0.36, 0.36)
            lr = rx * rng.uniform(0.55, 0.72)
            masses.append((
                np.array([cx + lx, cy + ly, cz + rz * 0.90 + 0.02], dtype=np.float64),
                lr, lr * rng.uniform(0.78, 0.90), 0.24, bonus + 0.38, True,
            ))

    # Branche morte nue qui dépasse du sommet, avec une fourche.
    top_pt = trunk_at(5.85)[0]
    dd = polar(150.0)
    tip = top_pt + dd * 1.30 + up * 0.90
    tpts = tc.cubic_bezier(top_pt, top_pt + dd * 0.35 + up * 0.50, top_pt + dd * 0.85 + up * 0.30, tip, 5)
    tc.add_tube(
        bark, tpts, [0.06, 0.05, 0.04, 0.03, 0.015], sides=5, uv_u=1.0, uv_v=0.9,
        color_fn=bark_tint, noise_amp=0.04, seed=70.0,
    )
    q, _ = tc.polyline_at(tpts, 0.55)
    fd = polar(115.0)
    fpts = tc.cubic_bezier(q, q + fd * 0.20 + up * 0.14, q + fd * 0.42 + up * 0.24, q + fd * 0.62 + up * 0.42, 4)
    tc.add_tube(
        bark, fpts, [0.035, 0.028, 0.020, 0.012], sides=4, uv_u=1.0, uv_v=0.9,
        color_fn=bark_tint, noise_amp=0.04, seed=71.0,
    )

    # Feuillage : chaque galette reçoit un cœur aplati vert foncé et des cartes d'aiguillées :
    # rosace à plat sur le dessus, éventails verticaux sur le pourtour, franges et touffes.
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

    for center, rx, ry, rz, bonus, is_layer in masses:
        mean_r = (rx + ry) * 0.5
        height_factor = min(max((center[2] - 3.2) / 4.0, 0.0), 1.0)

        # Cœur aplati : petit et sombre, il ne sert que d'ombre interne aux aiguilles.
        core_shade = float(np.clip(0.70 + 0.04 * height_factor + rng.uniform(-0.03, 0.03), 0.64, 0.78))
        hue_cool = rng.uniform(-0.02, 0.04)
        core_tint = (core_shade * (0.92 + hue_cool), core_shade, core_shade * (1.0 - 0.5 * hue_cool), 1.0)
        add_flat_core(cores, center, rx * 0.50, ry * 0.50, rz * 0.46, rng, core_tint)

        level = 0.55 + 2.45 * height_factor + bonus + rng.uniform(-0.35, 0.35)
        base_index = float(np.clip(level * max_tint / 3.0, 0.0, max_tint))
        indices = sorted({int(np.clip(round(base_index + off), 0, max_tint)) for off in (-1, 0, 1)})
        tints = [CARD_TINTS[i] for i in indices]
        spin = rng.uniform(0.0, 2.0 * math.pi)

        # 1. Rosace à plat sur le dessus de la galette (deux couronnes de cartes qui se chevauchent).
        n_top = int(round(17.0 * mean_r)) + (4 if is_layer else 8)
        for i in range(n_top):
            angle = spin + 2.0 * math.pi * (i + rng.uniform(-0.30, 0.30)) / n_top
            radial = np.array([math.cos(angle), math.sin(angle), 0.0])
            tangential = np.array([-radial[1], radial[0], 0.0])
            f = rng.uniform(0.05, 0.58)
            base = center + np.array([
                math.cos(angle) * f * rx, math.sin(angle) * f * ry, rz * rng.uniform(0.28, 0.60),
            ])
            grow = radial * 0.86 + tangential * rng.uniform(-0.34, 0.34) + up * rng.uniform(0.02, 0.18)
            normal = up + radial * rng.uniform(-0.30, 0.36) + tangential * rng.uniform(-0.36, 0.36)
            size = float(np.clip(mean_r * rng.uniform(0.48, 0.68), 0.48, 1.0))
            cell = int(rng.integers(0, tc.SPRAY_CELLS))
            add_spray_card(cards, base, grow, normal, size, tc.cell_uv(cell), pick_tint(tints), rng)

        # 2. Éventails verticaux sur le pourtour : donnent la silhouette en aiguilles.
        n_rim = int(round(12.0 * mean_r)) + (3 if is_layer else 5)
        for i in range(n_rim):
            angle = spin + 0.4 + 2.0 * math.pi * (i + rng.uniform(-0.25, 0.25)) / n_rim
            radial = np.array([math.cos(angle), math.sin(angle), 0.0])
            tangential = np.array([-radial[1], radial[0], 0.0])
            f = rng.uniform(0.70, 0.95)
            base = center + np.array([
                math.cos(angle) * f * rx, math.sin(angle) * f * ry, rz * rng.uniform(-0.12, 0.28),
            ])
            grow = radial * 0.90 + tangential * rng.uniform(-0.28, 0.28) + up * rng.uniform(0.02, 0.34)
            normal = tangential + radial * rng.uniform(-0.18, 0.18) + up * rng.uniform(-0.22, 0.45)
            size = float(np.clip(mean_r * rng.uniform(0.42, 0.60), 0.46, 0.90))
            cell = int(rng.integers(0, tc.SPRAY_CELLS))
            add_spray_card(cards, base, grow, normal, size, tc.cell_uv(cell), pick_tint(tints), rng)

        # 3. Franges sous le bord : épaississent la galette et cassent le dessous trop net.
        n_under = int(round(6.5 * mean_r)) + 2
        for i in range(n_under):
            angle = spin + 0.9 + 2.0 * math.pi * (i + rng.uniform(-0.30, 0.30)) / n_under
            radial = np.array([math.cos(angle), math.sin(angle), 0.0])
            tangential = np.array([-radial[1], radial[0], 0.0])
            f = rng.uniform(0.52, 0.90)
            base = center + np.array([
                math.cos(angle) * f * rx, math.sin(angle) * f * ry, -rz * rng.uniform(0.10, 0.38),
            ])
            grow = radial * 0.88 + tangential * rng.uniform(-0.24, 0.24) + up * rng.uniform(-0.26, -0.04)
            normal = tangential + radial * rng.uniform(-0.15, 0.15) + up * rng.uniform(-0.30, 0.30)
            size = float(np.clip(mean_r * rng.uniform(0.36, 0.52), 0.44, 0.78))
            cell = int(rng.integers(0, tc.SPRAY_CELLS))
            add_spray_card(cards, base, grow, normal, size, tc.cell_uv(cell), pick_tint(tints), rng)

        # 4. Touffes montantes au sommet de la galette.
        n_tuft = 5 if is_layer else 8
        for _ in range(n_tuft):
            angle = rng.uniform(0.0, 2.0 * math.pi)
            radial = np.array([math.cos(angle), math.sin(angle), 0.0])
            tangential = np.array([-radial[1], radial[0], 0.0])
            f = rng.uniform(0.04, 0.30)
            base = center + np.array([
                math.cos(angle) * f * rx, math.sin(angle) * f * ry, rz * rng.uniform(0.25, 0.50),
            ])
            grow = radial * rng.uniform(0.35, 0.75) + up * rng.uniform(0.38, 0.85)
            normal = tangential + up * rng.uniform(-0.25, 0.25)
            size = float(np.clip(mean_r * rng.uniform(0.40, 0.56), 0.44, 0.80))
            cell = int(rng.integers(0, tc.SPRAY_CELLS))
            add_spray_card(cards, base, grow, normal, size, tc.cell_uv(cell), pick_tint(tints), rng)

    return bark, cores, cards


def main():
    textures = {
        'leaf_atlas': tc.make_needle_atlas(NEEDLE_PALETTE, seed=25291, background=(36, 54, 40)),
        'core': make_cliff_pine_core_texture(seed=25295),
    }
    textures['bark'], textures['bark_normal'] = make_cliff_pine_bark_textures(seed=25292)
    tc.export_tree('cliff_pine', 'CliffPine', textures, build_cliff_pine(), BLEND_PATH, GLB_PATH)


if __name__ == '__main__':
    main()
