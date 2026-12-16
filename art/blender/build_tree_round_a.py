"""Génère le premier arbre semi-réaliste stylisé (feuillu rond, tree_round_a).

Lancement :
  blender.exe -b --factory-startup --python art/blender/build_tree_round_a.py

Sorties :
  art/blender/textures/tree_round_a_leaf_atlas.png  (feuillage : 16 ramilles RGBA)
  art/blender/textures/tree_round_a_core.jpg        (cœurs de masses, opaque)
  art/blender/textures/tree_round_a_bark.jpg        (écorce, 1024²)
  art/blender/textures/tree_round_a_bark_normal.jpg (relief de l'écorce, normal map 1024²)
  art/blender/tree_round_a.blend                    (source, textures intégrées)
  public/assets/models/tree_round_a.glb             (modèle exporté)

Structure : écorce (TreeBark), cœurs de feuillage opaques (TreeFoliageCores) et cartes
de feuilles alpha-testées (TreeFoliageCards). Les cœurs sont laissés hors de la passe
d'ombre côté Three.js pour laisser passer la lumière dans la couronne.

Conventions : Blender en Z haut, origine au centre de la base du tronc, échelle en mètres.
L'export glTF convertit en Y haut pour Three.js.
"""

import math
import os
import struct
import zlib

import bmesh
import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ART_DIR = os.path.join(ROOT, 'art', 'blender')
TEX_DIR = os.path.join(ART_DIR, 'textures')
BLEND_PATH = os.path.join(ART_DIR, 'tree_round_a.blend')
GLB_PATH = os.path.join(ROOT, 'public', 'assets', 'models', 'tree_round_a.glb')

ATLAS_SIZE = 1024
ATLAS_GRID = 4
CELL = ATLAS_SIZE // ATLAS_GRID
CELL_INSET = 8
SPRAY_CELLS = ATLAS_GRID * ATLAS_GRID  # 16 ramilles différentes, feuilles plus petites.
CORE_TEXTURE_SIZE = 512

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
# Textures procédurales
# ---------------------------------------------------------------------------

def write_png(path, pixels):
    """Écrit un tableau numpy HxWx3 (RGB) ou HxWx4 (RGBA) uint8 (ligne 0 = bas) en PNG 8 bits."""
    height, width, channels = pixels.shape
    raw = bytearray()
    for y in range(height - 1, -1, -1):
        raw.append(0)
        raw.extend(pixels[y].astype(np.uint8).tobytes())

    def chunk(tag, data):
        return (
            struct.pack('>I', len(data))
            + tag
            + data
            + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    png = b'\x89PNG\r\n\x1a\n'
    color_type = 6 if channels == 4 else 2
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, color_type, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(bytes(raw), 9))
    png += chunk(b'IEND', b'')
    with open(path, 'wb') as handle:
        handle.write(png)


def write_jpeg(path, pixels, quality=90):
    """Écrit un tableau numpy HxWx3 (uint8, ligne 0 = bas) en JPEG via l'API image de Blender."""
    height, width, _channels = pixels.shape
    rgba = np.ones((height, width, 4), dtype=np.float32)
    rgba[..., :3] = pixels.astype(np.float32) / 255.0
    image = bpy.data.images.new(os.path.basename(path), width=width, height=height, alpha=False)
    image.colorspace_settings.name = 'sRGB'
    image.pixels.foreach_set(rgba.ravel())
    image.file_format = 'JPEG'
    image.save(filepath=path, quality=quality)
    bpy.data.images.remove(image)


def draw_leaf(buf, cx, cy, angle, length, width, color):
    """Peint une feuille simple (ellipse pointue, nervure plus sombre) dans le tampon RGBA."""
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
    profile = np.clip(1.0 - u * u, 0.0, 1.0) ** 0.72 * (1.0 - 0.18 * u)
    edge = np.clip((profile - np.abs(v)) * width / 1.6, 0.0, 1.0)
    edge *= np.clip((1.0 - np.abs(u)) * length / 1.6, 0.0, 1.0)
    alpha = edge
    shade = (0.74 + 0.42 * (1.0 - np.abs(v) / np.maximum(profile, 1e-3))) * (0.84 + 0.32 * u)
    vein = np.exp(-((v / 0.10) ** 2)) * 0.20
    base = np.array(color, dtype=np.float32) / 255.0
    rgb = np.clip(base[None, None, :] * (shade - vein)[..., None], 0.0, 1.0)
    region = buf[y0:y1, x0:x1]
    a3 = alpha[..., None]
    region[..., :3] = rgb * a3 + region[..., :3] * (1.0 - a3)
    region[..., 3:4] = a3 + region[..., 3:4] * (1.0 - a3)


def draw_spray(buf, ox, oy, size, rng, palette, leaf_count, pad):
    """Peint une ramille de feuilles dans une cellule : tige courbe et feuilles alternées."""
    margin = pad
    base_x = ox + size * 0.5 + rng.uniform(-0.06, 0.06) * size
    base_y = oy + size * 0.08
    tip_x = ox + size * 0.5 + rng.uniform(-0.10, 0.10) * size
    tip_y = oy + size * 0.92
    ctrl_x = ox + size * 0.5 + rng.uniform(-0.20, 0.20) * size
    ctrl_y = oy + size * 0.50

    def bezier(t):
        s = 1.0 - t
        return (
            s * s * base_x + 2 * s * t * ctrl_x + t * t * tip_x,
            s * s * base_y + 2 * s * t * ctrl_y + t * t * tip_y,
        )

    # Tige : petites feuilles étroites brun-vert le long de la courbe.
    twig_color = (76, 64, 42)
    for i in range(9):
        t = (i + 0.5) / 9.0
        px, py = bezier(t)
        qx, qy = bezier(min(t + 0.07, 1.0))
        angle = math.atan2(qy - py, qx - px)
        draw_leaf(buf, px, py, angle, size * 0.055, size * 0.013, twig_color)

    leaves = []
    for i in range(leaf_count):
        t = 0.12 + 0.86 * (i + 0.5) / leaf_count
        px, py = bezier(t)
        qx, qy = bezier(min(t + 0.05, 1.0))
        tangent = math.atan2(qy - py, qx - px)
        side = 1.0 if i % 2 == 0 else -1.0
        spread = rng.uniform(0.50, 1.10)
        angle = tangent + side * spread + rng.uniform(-0.20, 0.20)
        # Feuilles petites : 10 à 15 % de la cellule (avant : 17 à 23 %).
        length = size * rng.uniform(0.10, 0.145)
        width = length * rng.uniform(0.44, 0.56)
        cx = px + math.cos(angle) * length * 0.90
        cy = py + math.sin(angle) * length * 0.90
        # Garde la feuille entière dans la cellule (marge de sécurité pour le filtrage mipmap).
        cx = min(max(cx, ox + margin + length), ox + size - margin - length)
        cy = min(max(cy, oy + margin + length), oy + size - margin - length)
        color = palette[int(rng.integers(0, len(palette)))]
        leaves.append((color, cx, cy, angle, length, width))

    # Feuilles terminales au bout de la ramille.
    for i in range(3):
        angle = math.atan2(tip_y - ctrl_y, tip_x - ctrl_x) + (i - 1) * 0.55 + rng.uniform(-0.25, 0.25)
        length = size * rng.uniform(0.10, 0.14)
        width = length * rng.uniform(0.44, 0.54)
        cx = min(max(tip_x + math.cos(angle) * length * 0.8, ox + margin + length), ox + size - margin - length)
        cy = min(max(tip_y + math.sin(angle) * length * 0.8, oy + margin + length), oy + size - margin - length)
        color = palette[int(rng.integers(0, len(palette)))]
        leaves.append((color, cx, cy, angle, length, width))

    # Feuilles sombres dessinées d'abord, feuilles claires par-dessus.
    leaves.sort(key=lambda leaf: 0.3 * leaf[0][0] + 0.6 * leaf[0][1] + 0.1 * leaf[0][2])
    for color, cx, cy, angle, length, width in leaves:
        draw_leaf(buf, cx, cy, angle, length, width, color)


def make_leaf_atlas(seed=20261):
    """Atlas 4x4 : 16 ramilles de feuilles sur fond transparent (2 à 3 verts par ramille)."""
    rng = np.random.default_rng(seed)
    buf = np.zeros((ATLAS_SIZE, ATLAS_SIZE, 4), dtype=np.float32)
    # Fond vert (et non noir) pour éviter les liserés sombres au filtrage des bords transparents.
    buf[..., 0] = 58 / 255.0
    buf[..., 1] = 92 / 255.0
    buf[..., 2] = 48 / 255.0
    buf[..., 3] = 0.0

    for cell in range(SPRAY_CELLS):
        col = cell % ATLAS_GRID
        row = cell // ATLAS_GRID
        ox = col * CELL
        oy = row * CELL
        # Chaque ramille reçoit 3 verts parmi les 10 de la palette.
        picks = rng.choice(len(LEAF_PALETTE), size=3, replace=False)
        palette = [LEAF_PALETTE[int(i)] for i in picks]
        draw_spray(buf, ox, oy, CELL, rng, palette, leaf_count=int(rng.integers(24, 33)), pad=CELL_INSET)

    return np.clip(buf * 255.0 + 0.5, 0, 255).astype(np.uint8)


def make_core_texture(size=CORE_TEXTURE_SIZE, seed=20264):
    """Feuillage dense et opaque des cœurs : fond vert moyen nuancé et feuilles superposées."""
    rng = np.random.default_rng(seed)
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32)
    u = xs / size * 2.0 * math.pi
    v = ys / size * 2.0 * math.pi
    blend = 0.5 + 0.5 * np.sin(u * 1.0 + 0.4) * np.sin(v * 1.0 + 1.1)
    dark = np.array([70, 114, 56], dtype=np.float32)
    light = np.array([108, 148, 72], dtype=np.float32)
    color = dark[None, None, :] + (light - dark)[None, None, :] * blend[..., None]

    buf = np.zeros((size, size, 4), dtype=np.float32)
    buf[..., :3] = color / 255.0
    buf[..., 3] = 1.0
    for _ in range(340):
        cx = rng.uniform(0.0, size)
        cy = rng.uniform(0.0, size)
        angle = rng.uniform(0.0, 2.0 * math.pi)
        length = rng.uniform(30.0, 54.0)
        width = length * rng.uniform(0.42, 0.54)
        leaf_color = CORE_PALETTE[int(rng.integers(0, len(CORE_PALETTE)))]
        draw_leaf(buf, cx, cy, angle, length, width, leaf_color)

    return np.clip(buf[..., :3] * 255.0 + 0.5, 0.0, 255.0).astype(np.uint8)


def make_bark_textures(size=1024, seed=20262):
    """Écorce 1024² répétable : albedo (sRGB) et normal map (tangente, convention OpenGL)."""
    rng = np.random.default_rng(seed)
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32)
    u = xs / size * 2.0 * math.pi
    v = ys / size * 2.0 * math.pi

    # Plaques et sillons verticaux ondulés (fréquences entières : texture répétable).
    ridges = np.zeros((size, size), dtype=np.float32)
    for freq, amp, wobble_freq in [(2, 0.28, 1), (3, 0.25, 2), (5, 0.20, 2), (8, 0.14, 3), (13, 0.09, 4), (21, 0.06, 5)]:
        phase = rng.uniform(0.0, 2.0 * math.pi)
        wobble = 1.35 * np.sin(v * wobble_freq + rng.uniform(0.0, 2.0 * math.pi))
        wobble += 0.55 * np.sin(v * (wobble_freq + 2) + rng.uniform(0.0, 2.0 * math.pi))
        ridges += amp * np.sin(freq * u + phase + wobble)
    ridge_h = (ridges - ridges.min()) / (ridges.max() - ridges.min())
    plates = ridge_h ** 0.85
    # Sillons profonds : creux étroits entre les plaques.
    fissure = np.clip((0.34 - ridge_h) / 0.34, 0.0, 1.0) ** 1.3

    # Stries fines et grain (bruit lissé, répétable par enroulement).
    striation = 0.5 + 0.5 * np.sin(u * 34.0 + 2.0 * np.sin(v * 3.0 + 0.4) + 0.8 * np.sin(v * 7.0 + 1.3))
    striation *= 0.55 + 0.45 * np.sin(u * 57.0 + 1.7 * np.sin(v * 5.0 + 2.1) + 0.9)
    grain = rng.random((size, size)).astype(np.float32)
    grain = (grain + np.roll(grain, 1, 0) + np.roll(grain, 1, 1) + np.roll(grain, 2, 0)) / 4.0
    grain = (grain - grain.min()) / (grain.max() - grain.min())

    height = 0.70 * plates + 0.17 * striation + 0.13 * grain
    height = height * (1.0 - 0.55 * fissure)
    height = (height - height.min()) / (height.max() - height.min())

    # Couleur : creux sombres, plaques brun-gris, arêtes claires.
    dark = np.array([38, 31, 25], dtype=np.float32)
    mid = np.array([100, 83, 65], dtype=np.float32)
    light = np.array([162, 142, 112], dtype=np.float32)
    t = height[..., None]
    color = np.where(t < 0.5, dark + (mid - dark) * (t / 0.5), mid + (light - mid) * ((t - 0.5) / 0.5))
    # Variation de teinte à grande échelle (plus froide / plus chaude).
    tone = 0.5 + 0.5 * np.sin(u * 1.0 + 0.9) * np.sin(v * 2.0 + 0.5)
    color *= (0.92 + 0.14 * tone)[..., None]
    # Mousse dans les creux et sur une partie du tronc.
    moss_noise = (
        np.sin(u * 2.0 + 0.7) * np.sin(v * 3.0 + 1.9)
        + 0.6 * np.sin(u * 5.0 - v * 2.0 + 0.3)
        + 0.35 * np.sin(u * 7.0 + v * 5.0)
    )
    moss = np.clip((moss_noise - 0.62) / 0.55, 0.0, 1.0) * (0.55 + 0.45 * fissure)
    moss = (moss * 0.5)[..., None]
    moss_color = np.array([70, 94, 50], dtype=np.float32)
    color = color * (1.0 - moss) + moss_color * moss
    # Sombrage des fissures.
    color *= (1.0 - 0.42 * fissure)[..., None]

    albedo = np.zeros((size, size, 3), dtype=np.uint8)
    albedo[...] = np.clip(color + 0.5, 0.0, 255.0).astype(np.uint8)

    # Normal map dérivée de la hauteur (+U vers la droite, +V vers le haut).
    dh_du = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dh_dv = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    strength = 30.0
    nx = -dh_du * strength
    ny = -dh_dv * strength
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
    normal = np.zeros((size, size, 3), dtype=np.uint8)
    normal[..., 0] = np.clip((nx * inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    normal[..., 1] = np.clip((ny * inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    normal[..., 2] = np.clip((inv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return albedo, normal


# ---------------------------------------------------------------------------
# Construction de la géométrie
# ---------------------------------------------------------------------------

class MeshBuilder:
    """Accumule sommets, faces, UV et couleurs par coin pour créer un maillage Blender."""

    def __init__(self):
        self.verts = []
        self.faces = []
        self.uvs = []
        self.colors = []
        self.smooth = []

    def vert(self, point):
        self.verts.append((float(point[0]), float(point[1]), float(point[2])))
        return len(self.verts) - 1

    def face(self, indices, uvs, colors, smooth=True):
        self.faces.append(tuple(indices))
        self.uvs.extend(uvs)
        self.colors.extend(colors)
        self.smooth.append(smooth)

    def to_object(self, name, material, collection):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        mesh.update()
        for polygon in mesh.polygons:
            polygon.use_smooth = self.smooth[polygon.index]
        uv_layer = mesh.uv_layers.new(name='UVMap')
        uv_layer.data.foreach_set('uv', [value for uv in self.uvs for value in uv])
        color_attr = mesh.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='CORNER')
        color_attr.data.foreach_set('color', [value for color in self.colors for value in color])
        mesh.color_attributes.active_color_index = 0
        mesh.color_attributes.render_color_index = 0
        mesh.materials.append(material)
        obj = bpy.data.objects.new(name, mesh)
        collection.objects.link(obj)
        return obj


def normalize(vector):
    length = float(np.linalg.norm(vector))
    return vector / length if length > 1e-9 else vector


def cubic_bezier(p0, p1, p2, p3, count):
    points = []
    for i in range(count):
        t = i / (count - 1)
        s = 1.0 - t
        points.append(tuple(
            s ** 3 * a + 3 * s * s * t * b + 3 * s * t * t * c + t ** 3 * d
            for a, b, c, d in zip(p0, p1, p2, p3)
        ))
    return points


def polyline_at(points, t):
    """Position et tangente unitaire le long d'une polyligne (t entre 0 et 1)."""
    pts = [np.array(p, dtype=np.float64) for p in points]
    lengths = [0.0]
    for i in range(1, len(pts)):
        lengths.append(lengths[-1] + float(np.linalg.norm(pts[i] - pts[i - 1])))
    target = max(0.0, min(1.0, t)) * lengths[-1]
    for i in range(1, len(pts)):
        if target <= lengths[i] or i == len(pts) - 1:
            segment = lengths[i] - lengths[i - 1]
            local = (target - lengths[i - 1]) / segment if segment > 1e-9 else 0.0
            point = pts[i - 1] + (pts[i] - pts[i - 1]) * local
            return point, normalize(pts[i] - pts[i - 1])
    return pts[-1], normalize(pts[-1] - pts[-2])


def add_tube(
    builder,
    points,
    radii,
    sides,
    uv_u,
    uv_v,
    color_fn,
    fixed_frame=False,
    flare_fn=None,
    cap_end=True,
    noise_amp=0.0,
    seed=0.0,
):
    """Ajoute un tube effilé (tronc, branche, rameau) le long d'une polyligne."""
    pts = [np.array(p, dtype=np.float64) for p in points]
    count = len(pts)
    tangents = []
    for i in range(count):
        if i == 0:
            tangent = pts[1] - pts[0]
        elif i == count - 1:
            tangent = pts[-1] - pts[-2]
        else:
            tangent = pts[i + 1] - pts[i - 1]
        tangents.append(normalize(tangent))

    normals = []
    if fixed_frame:
        for tangent in tangents:
            ref = np.array([1.0, 0.0, 0.0])
            normal = normalize(ref - tangent * float(np.dot(ref, tangent)))
            normals.append(normal)
    else:
        ref = np.array([1.0, 0.0, 0.0]) if abs(tangents[0][0]) < 0.85 else np.array([0.0, 1.0, 0.0])
        normal = normalize(np.cross(tangents[0], ref))
        normals.append(normal)
        for i in range(1, count):
            t0, t1 = tangents[i - 1], tangents[i]
            axis = np.cross(t0, t1)
            sin_a = float(np.linalg.norm(axis))
            cos_a = float(np.dot(t0, t1))
            if sin_a > 1e-7:
                axis = axis / sin_a
                angle = math.atan2(sin_a, cos_a)
                normal = (
                    normal * math.cos(angle)
                    + np.cross(axis, normal) * math.sin(angle)
                    + axis * float(np.dot(axis, normal)) * (1.0 - math.cos(angle))
                )
            normal = normalize(normal - t1 * float(np.dot(normal, t1)))
            normals.append(normal)

    lengths = [0.0]
    for i in range(1, count):
        lengths.append(lengths[-1] + float(np.linalg.norm(pts[i] - pts[i - 1])))

    ring_indices = []
    ring_uvs = []
    ring_colors = []
    for i in range(count):
        tangent = tangents[i]
        normal = normals[i]
        binormal = np.cross(tangent, normal)
        ring = []
        for k in range(sides):
            angle = 2.0 * math.pi * k / sides
            radius = radii[i]
            if flare_fn is not None:
                radius *= flare_fn(angle, pts[i][2], i)
            if noise_amp:
                radius *= 1.0 + noise_amp * math.sin(3.0 * angle + seed * 1.7 + i * 0.9) * math.sin(
                    2.0 * angle - seed * 0.6 + i * 0.5
                )
            position = pts[i] + (math.cos(angle) * normal + math.sin(angle) * binormal) * radius
            ring.append(builder.vert(position))
        ring_indices.append(ring)
        ring_uvs.append([(k / sides * uv_u, lengths[i] * uv_v) for k in range(sides + 1)])
        ring_colors.append([color_fn(pts[i], k / sides) for k in range(sides + 1)])

    for i in range(count - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            builder.face(
                (ring_indices[i][k], ring_indices[i][k2], ring_indices[i + 1][k2], ring_indices[i + 1][k]),
                [ring_uvs[i][k], ring_uvs[i][k + 1], ring_uvs[i + 1][k + 1], ring_uvs[i + 1][k]],
                [ring_colors[i][k], ring_colors[i][k + 1], ring_colors[i + 1][k + 1], ring_colors[i + 1][k]],
            )

    if cap_end:
        tip = pts[-1] + tangents[-1] * radii[-1] * 0.6
        center = builder.vert(tip)
        for k in range(sides):
            k2 = (k + 1) % sides
            builder.face(
                (ring_indices[-1][k], ring_indices[-1][k2], center),
                [
                    ring_uvs[-1][k],
                    ring_uvs[-1][k + 1],
                    ((k + 0.5) / sides * uv_u, lengths[-1] * uv_v + radii[-1] * 0.5),
                ],
                [ring_colors[-1][k], ring_colors[-1][k + 1], ring_colors[-1][k]],
            )


def cell_uv(cell, inset=CELL_INSET):
    """Rectangle UV (u0, v0, taille) d'une cellule de l'atlas, avec marge intérieure."""
    col = cell % ATLAS_GRID
    row = cell // ATLAS_GRID
    u0 = (col * CELL + inset) / ATLAS_SIZE
    v0 = (row * CELL + inset) / ATLAS_SIZE
    size = (CELL - 2 * inset) / ATLAS_SIZE
    return (u0, v0, size)


def add_core(builder, center, radius, rng, tint, core_scale):
    """Cœur de masse : icosphère irrégulière opaque, plus petite que la masse, texture dense."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    phase = rng.uniform(0.0, 2.0 * math.pi, size=3)
    index_map = {}
    for vert in bm.verts:
        d = np.array(vert.co[:])
        bump = (
            1.0
            + 0.16 * math.sin(3.1 * d[0] + phase[0]) * math.sin(2.7 * d[1] + phase[1])
            + 0.10 * math.sin(4.3 * d[2] + phase[2])
        )
        position = np.array(center) + np.array([
            d[0] * radius * core_scale,
            d[1] * radius * core_scale,
            d[2] * radius * core_scale * 0.88,
        ]) * bump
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


def add_card(builder, center, normal, size, uv_rect, tint, rng):
    """Ajoute une carte de feuillage (quad orienté, UV dans une cellule de ramille)."""
    n = normalize(normal)
    ref = np.array([0.0, 0.0, 1.0]) if abs(n[2]) < 0.9 else np.array([1.0, 0.0, 0.0])
    tangent = normalize(np.cross(n, ref))
    spin = rng.uniform(0.0, 2.0 * math.pi)
    tangent = tangent * math.cos(spin) + np.cross(n, tangent) * math.sin(spin)
    bitangent = np.cross(n, tangent)
    half = size * 0.5
    corners = [
        center - tangent * half - bitangent * half,
        center + tangent * half - bitangent * half,
        center + tangent * half + bitangent * half,
        center - tangent * half + bitangent * half,
    ]
    u0, v0, cs = uv_rect
    base_uv = [(u0, v0), (u0 + cs, v0), (u0 + cs, v0 + cs), (u0, v0 + cs)]
    rotation = int(rng.integers(0, 4))
    flip = bool(rng.integers(0, 2))
    uvs = []
    for i in range(4):
        uu, vv = base_uv[(i + rotation) % 4]
        if flip:
            uu = 2.0 * u0 + cs - uu
        uvs.append((uu, vv))
    indices = [builder.vert(corner) for corner in corners]
    builder.face(tuple(indices), uvs, [tint] * 4, smooth=False)


# ---------------------------------------------------------------------------
# Arbre : tronc, branches, masses de feuillage
# ---------------------------------------------------------------------------

def trunk_flare(angle, z, _ring):
    """Évasement du pied du tronc en racines-contreforts irrégulières."""
    height = max(z, 0.0)
    lobe_a = (0.5 + 0.5 * math.cos(4.0 * angle + 0.6)) ** 1.6
    lobe_b = (0.5 + 0.5 * math.cos(2.0 * angle + 2.0)) ** 2.0
    return 1.0 + math.exp(-height / 0.36) * (0.34 * lobe_a + 0.18 * lobe_b)


def bark_tint(point, _u):
    """Légère variation de teinte : plus sombre et moussue près du sol, plus claire en hauteur."""
    t = min(max(point[2] / 1.4, 0.0), 1.0)
    return (0.80 + 0.20 * t, 0.86 + 0.14 * t, 0.78 + 0.22 * t, 1.0)


def build_tree():
    bark = MeshBuilder()
    cores = MeshBuilder()
    cards = MeshBuilder()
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
    add_tube(
        bark,
        trunk_points,
        trunk_radii,
        sides=16,
        uv_u=2.0,
        uv_v=0.8,
        color_fn=bark_tint,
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
        points = cubic_bezier(start, p1, p2, p3, 8)
        radii = [r0 + (r1 - r0) * (i / 7.0) ** 0.85 for i in range(8)]
        add_tube(
            bark,
            points,
            radii,
            sides=8,
            uv_u=1.0,
            uv_v=0.8,
            color_fn=bark_tint,
            noise_amp=0.05,
            seed=10.0 + index,
        )

        # Deux sous-branches par branche maîtresse : étagement en hauteur et directions écartées.
        subs = [
            (0.44, 1.0, 36.0, 1.05, 0.78, 0.76),
            (0.66, -1.0, 30.0, 0.85, 0.60, 0.68),
        ]
        for sub_index, (t_attach, side_sign, az_offset, length, rise, sub_radius) in enumerate(subs):
            q, _ = polyline_at(points, t_attach)
            q_radius = r0 + (r1 - r0) * (t_attach ** 0.85)
            d_sub = polar(az + side_sign * az_offset)
            s1 = q + d_sub * (length * 0.30) + up * (rise * 0.16)
            s2 = q + d_sub * (length * 0.66) + up * (rise * 0.74)
            s3 = q + d_sub * length + up * rise
            sub_points = cubic_bezier(q, s1, s2, s3, 6)
            sub_r0 = q_radius * 0.62
            sub_radii = [sub_r0 + (0.024 - sub_r0) * (i / 5.0) for i in range(6)]
            add_tube(
                bark,
                sub_points,
                sub_radii,
                sides=6,
                uv_u=1.0,
                uv_v=0.9,
                color_fn=bark_tint,
                noise_amp=0.05,
                seed=40.0 + index * 2 + sub_index,
            )
            masses.append((s3 + up * 0.10 + d_sub * 0.05, sub_radius + rng.uniform(-0.03, 0.03)))

        # Masse médiane portée par le milieu de la branche.
        mid, _ = polyline_at(points, 0.50)
        side_pick = 1.0 if index % 2 == 0 else -1.0
        mid_center = mid + side * (0.22 * side_pick) + d * 0.10 + up * 0.48
        masses.append((mid_center, 0.78 + rng.uniform(-0.04, 0.08)))

        # Masse terminale, au bout de la branche.
        masses.append((p3 + up * 0.10, tip_radius))

    # Flèche centrale : sommet principal et épaule décalée pour un faîte en deux lobes.
    leader_points = cubic_bezier(
        (0.18, 0.00, 2.95),
        (0.02, 0.04, 3.85),
        (0.48, 0.16, 5.05),
        (0.22, -0.14, 6.35),
        8,
    )
    leader_radii = [0.215 + (0.05 - 0.215) * (i / 7.0) ** 0.8 for i in range(8)]
    add_tube(
        bark,
        leader_points,
        leader_radii,
        sides=8,
        uv_u=1.0,
        uv_v=0.8,
        color_fn=bark_tint,
        noise_amp=0.05,
        seed=60.0,
    )
    masses.append((np.array([0.22, -0.14, 6.46]), 0.96))
    side_top, _ = polyline_at(leader_points, 0.68)
    masses.append((side_top + np.array([0.72, 0.58, 0.36]), 0.86))
    # Deux masses de liaison sur la flèche : relient le sommet et l'épaule au reste de la couronne.
    bridge_top, _ = polyline_at(leader_points, 0.80)
    masses.append((bridge_top + np.array([0.00, 0.30, 0.30]), 0.84))
    bridge_mid, _ = polyline_at(leader_points, 0.50)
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
        add_core(cores, center, radius, rng, core_tint, rng.uniform(0.72, 0.78))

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
            direction = normalize(np.array([dx, dy * ct - dz * st, dy * st + dz * ct]))
            distance = radius * rng.uniform(0.72, 0.96)
            position = center + direction * distance
            # Normale tournée vers l'extérieur et le haut pour capter la lumière.
            normal = direction * 0.9 + up * 0.45 + rng.normal(scale=0.28, size=3)
            size = float(np.clip(rng.uniform(0.50, 0.72) + 0.08 * radius, 0.46, 0.80))
            cell = int(rng.integers(0, SPRAY_CELLS))
            tint = tints[int(rng.integers(0, len(tints)))]
            jitter = rng.uniform(0.95, 1.07, size=3)
            tint_rgba = (
                min(tint[0] * float(jitter[0]), 1.24),
                min(tint[1] * float(jitter[1]), 1.24),
                min(tint[2] * float(jitter[2]), 1.24),
                1.0,
            )
            add_card(cards, position, normal, size, cell_uv(cell), tint_rgba, rng)

    return bark, cores, cards


# ---------------------------------------------------------------------------
# Matériaux, scène, export
# ---------------------------------------------------------------------------

def load_packed_image(path, name, colorspace='sRGB'):
    image = bpy.data.images.load(path, check_existing=False)
    image.name = name
    image.colorspace_settings.name = colorspace
    image.pack()
    return image


def make_textured_material(name, image, roughness, normal_image=None):
    """Matériau opaque à texture, faces avant seules (écorce, cœurs de feuillage)."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.use_backface_culling = True
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = 0.0
    texture = nodes.new('ShaderNodeTexImage')
    texture.image = image
    texture.location = (-420, 200)
    links.new(texture.outputs['Color'], bsdf.inputs['Base Color'])
    if normal_image is not None:
        normal_texture = nodes.new('ShaderNodeTexImage')
        normal_texture.image = normal_image
        normal_texture.location = (-640, -180)
        normal_map = nodes.new('ShaderNodeNormalMap')
        normal_map.location = (-300, -180)
        links.new(normal_texture.outputs['Color'], normal_map.inputs['Color'])
        links.new(normal_map.outputs['Normal'], bsdf.inputs['Normal'])
    return material


def make_foliage_material(image):
    material = bpy.data.materials.new('Foliage')
    material.use_nodes = True
    material.use_backface_culling = False
    material.surface_render_method = 'DITHERED'
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.82
    bsdf.inputs['Metallic'].default_value = 0.0
    texture = nodes.new('ShaderNodeTexImage')
    texture.image = image
    texture.location = (-560, 200)
    links.new(texture.outputs['Color'], bsdf.inputs['Base Color'])
    # Arrondi alpha (Math ROUND) : l'exporteur glTF écrit alphaMode MASK avec un seuil de 0.5.
    clip = nodes.new('ShaderNodeMath')
    clip.operation = 'ROUND'
    clip.location = (-220, -60)
    links.new(texture.outputs['Alpha'], clip.inputs[0])
    links.new(clip.outputs['Value'], bsdf.inputs['Alpha'])
    return material


def main():
    os.makedirs(TEX_DIR, exist_ok=True)
    os.makedirs(os.path.dirname(GLB_PATH), exist_ok=True)

    # Scène vide (créée avant les JPEG, qui passent par l'API image de Blender).
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = 'TreeRoundA'
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0
    collection = bpy.data.collections.new('TreeRoundA')
    scene.collection.children.link(collection)

    atlas_path = os.path.join(TEX_DIR, 'tree_round_a_leaf_atlas.png')
    core_path = os.path.join(TEX_DIR, 'tree_round_a_core.jpg')
    bark_path = os.path.join(TEX_DIR, 'tree_round_a_bark.jpg')
    bark_normal_path = os.path.join(TEX_DIR, 'tree_round_a_bark_normal.jpg')
    write_png(atlas_path, make_leaf_atlas())
    write_jpeg(core_path, make_core_texture(), quality=90)
    bark_albedo, bark_normal = make_bark_textures()
    write_jpeg(bark_path, bark_albedo, quality=90)
    write_jpeg(bark_normal_path, bark_normal, quality=92)

    atlas_image = load_packed_image(atlas_path, 'TreeRoundA_LeafAtlas')
    core_image = load_packed_image(core_path, 'TreeRoundA_Core')
    bark_image = load_packed_image(bark_path, 'TreeRoundA_Bark')
    bark_normal_image = load_packed_image(bark_normal_path, 'TreeRoundA_BarkNormal', 'Non-Color')
    bark_material = make_textured_material('Bark', bark_image, 0.9, bark_normal_image)
    core_material = make_textured_material('FoliageCore', core_image, 0.86)
    foliage_material = make_foliage_material(atlas_image)

    bark_builder, cores_builder, cards_builder = build_tree()
    bark_obj = bark_builder.to_object('TreeBark', bark_material, collection)
    cores_obj = cores_builder.to_object('TreeFoliageCores', core_material, collection)
    cards_obj = cards_builder.to_object('TreeFoliageCards', foliage_material, collection)
    objects = [bark_obj, cores_obj, cards_obj]

    # Statistiques.
    tri_counts = [sum(len(p.vertices) - 2 for p in obj.data.polygons) for obj in objects]
    all_verts = [v.co for obj in objects for v in obj.data.vertices]
    min_x = min(v.x for v in all_verts)
    max_x = max(v.x for v in all_verts)
    min_y = min(v.y for v in all_verts)
    max_y = max(v.y for v in all_verts)
    min_z = min(v.z for v in all_verts)
    max_z = max(v.z for v in all_verts)
    print(
        '[tree_round_a] triangles: '
        f'bark {tri_counts[0]}, cores {tri_counts[1]}, cards {tri_counts[2]}, '
        f'total {sum(tri_counts)}'
    )
    print(f'[tree_round_a] bounds X [{min_x:.2f}, {max_x:.2f}] Y [{min_y:.2f}, {max_y:.2f}] Z [{min_z:.2f}, {max_z:.2f}]')

    bpy.context.preferences.filepaths.save_version = 0  # Pas de fichier de sauvegarde .blend1.
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)

    bpy.ops.export_scene.gltf(
        filepath=GLB_PATH,
        export_format='GLB',
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_vertex_color='ACTIVE',
        export_all_vertex_colors=False,
        export_animations=False,
        export_skins=False,
        export_morph=False,
        export_cameras=False,
        export_lights=False,
        use_selection=False,
    )
    print(f'[tree_round_a] blend: {BLEND_PATH} ({os.path.getsize(BLEND_PATH)} bytes)')
    print(f'[tree_round_a] glb:   {GLB_PATH} ({os.path.getsize(GLB_PATH)} bytes)')


if __name__ == '__main__':
    main()
