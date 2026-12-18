import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, valueNoise2D } from '../utils/math';
import { createRandom, type SeededRandom } from '../utils/random';

/** Leaf color families: the atlas has dedicated cells for each one. */
export type BushLeafType = 'green' | 'red' | 'flower';

export const BUSH_LEAF_TYPES: readonly BushLeafType[] = ['green', 'red', 'flower'];

/** Atlas layout (see art/blender/build_bush_atlas.py): 4×4 cells over a 512 px image. */
const ATLAS_GRID = 4;
const CELL_UV = 1 / ATLAS_GRID;
const CELL_INSET = 0.008;
/** Cell 0 holds the opaque foliage mass used by the inner cores; the other cells are leaf clusters. */
const CORE_CELL = 0;
const LEAF_CELLS: Record<BushLeafType, readonly number[]> = {
  green: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  red: [11, 12, 13],
  flower: [14, 15],
};

interface BushLobe {
  x: number;
  y: number;
  z: number;
  /** Ellipsoid radii of the leaf envelope around the lobe center. */
  rx: number;
  ry: number;
  rz: number;
  /** Leaf cards spread on this lobe. */
  cards: number;
}

interface BushShape {
  /** Mesh name prefix for this silhouette. */
  name: string;
  seed: number;
  /** Rough top height: leaf cards get lighter toward it. */
  top: number;
  /** Center used for the soft volume normal: the bush shades like one rounded mass. */
  centerY: number;
  cardSize: readonly [number, number];
  lobes: readonly BushLobe[];
}

const BUSH_SHAPES: readonly BushShape[] = [
  // 0: low round clump.
  {
    name: 'BushClumps',
    seed: 1.3,
    top: 1.08,
    centerY: 0.45,
    cardSize: [0.38, 0.52],
    lobes: [
      { x: 0, y: 0.5, z: 0, rx: 0.76, ry: 0.6, rz: 0.76, cards: 28 },
      { x: 0.42, y: 0.38, z: 0.18, rx: 0.5, ry: 0.42, rz: 0.5, cards: 14 },
      { x: -0.39, y: 0.37, z: -0.16, rx: 0.47, ry: 0.4, rz: 0.47, cards: 14 },
    ],
  },
  // 1: wide shrub.
  {
    name: 'BushShrubs',
    seed: 4.7,
    top: 1.22,
    centerY: 0.56,
    cardSize: [0.44, 0.62],
    lobes: [
      { x: 0, y: 0.58, z: 0, rx: 0.98, ry: 0.62, rz: 0.98, cards: 30 },
      { x: 0.65, y: 0.43, z: 0.19, rx: 0.63, ry: 0.48, rz: 0.63, cards: 18 },
      { x: -0.6, y: 0.4, z: -0.25, rx: 0.6, ry: 0.45, rz: 0.6, cards: 18 },
    ],
  },
  // 2: tall upright shrub.
  {
    name: 'BushTall',
    seed: 8.9,
    top: 1.88,
    centerY: 0.85,
    cardSize: [0.4, 0.56],
    lobes: [
      { x: 0, y: 0.9, z: 0, rx: 0.58, ry: 0.9, rz: 0.58, cards: 28 },
      { x: 0.38, y: 0.7, z: 0.18, rx: 0.48, ry: 0.65, rz: 0.48, cards: 16 },
      { x: -0.35, y: 0.62, z: -0.2, rx: 0.45, ry: 0.62, rz: 0.45, cards: 16 },
      { x: 0.05, y: 0.58, z: 0.38, rx: 0.42, ry: 0.55, rz: 0.42, cards: 14 },
    ],
  },
];

interface BushBuffers {
  positions: number[];
  normals: number[];
  colors: number[];
  uvs: number[];
}

/** Leaf cards and inner core are separate meshes: the core must not cast shadow on the leaves. */
export interface BushGeometries {
  cards: THREE.BufferGeometry;
  core: THREE.BufferGeometry;
}

export const BUSH_SHAPE_NAMES: readonly string[] = BUSH_SHAPES.map((shape) => shape.name);

const UP = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const QUAD_INDICES = [0, 1, 2, 0, 2, 3] as const;

function cellRect(cell: number): { u0: number; v0: number; size: number } {
  const col = cell % ATLAS_GRID;
  const row = Math.floor(cell / ATLAS_GRID);
  return {
    u0: col * CELL_UV + CELL_INSET,
    v0: row * CELL_UV + CELL_INSET,
    size: CELL_UV - CELL_INSET * 2,
  };
}

/** Inner core: a small smooth blob hidden behind the cards, dark like shaded foliage. */
function pushCore(buffers: BushBuffers, lobe: BushLobe, lobeIndex: number, seed: number): void {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const position = geometry.attributes.position;
  const coreScale = 0.6;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const factor =
      0.86 + 0.26 * valueNoise2D(x * 1.9 + lobeIndex * 3.7 + seed, z * 1.9 + y * 1.4 + seed);
    position.setXYZ(
      i,
      lobe.x + x * factor * lobe.rx * coreScale,
      Math.max(0.04, lobe.y + y * factor * lobe.ry * coreScale),
      lobe.z + z * factor * lobe.rz * coreScale,
    );
  }
  // Smooth normals: the core is a soft inner mass, hidden behind the leaf cards.
  toCreasedNormals(geometry, 2.5);

  const core = cellRect(CORE_CELL);
  const normal = geometry.attributes.normal;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    buffers.positions.push(x, y, z);
    buffers.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
    const shade = 0.5 + 0.14 * valueNoise2D(x * 2.3 + seed, z * 2.3 + y * 1.7);
    buffers.colors.push(shade, shade, shade);
    // Top-down projection into the opaque cell.
    const u = clamp(0.5 + (0.42 * (x - lobe.x)) / lobe.rx + lobeIndex * 0.17, 0.02, 0.98);
    const v = clamp(0.5 + (0.42 * (z - lobe.z)) / lobe.rz + lobe.x * 0.15, 0.02, 0.98);
    buffers.uvs.push(core.u0 + u * core.size, core.v0 + v * core.size);
  }
  geometry.dispose();
}

/** One leaf card: a quad using one atlas cell, oriented around the bush with a soft volume normal. */
function pushCard(
  buffers: BushBuffers,
  rng: SeededRandom,
  center: THREE.Vector3,
  pos: THREE.Vector3,
  faceNormal: THREE.Vector3,
  size: number,
  cell: number,
  lightness: number,
): void {
  const ref = Math.abs(faceNormal.y) < 0.9 ? UP : X_AXIS;
  const tangent = new THREE.Vector3().crossVectors(faceNormal, ref).normalize();
  const bitangent = new THREE.Vector3().crossVectors(faceNormal, tangent);
  const spin = rng.range(0, Math.PI * 2);
  const t = tangent
    .clone()
    .multiplyScalar(Math.cos(spin))
    .addScaledVector(bitangent, Math.sin(spin));
  const b = new THREE.Vector3().crossVectors(faceNormal, t);
  const halfW = size * 0.5 * rng.range(0.9, 1.1);
  const halfH = size * 0.5 * rng.range(0.85, 1.15);

  const corners = [
    pos.clone().addScaledVector(t, -halfW).addScaledVector(b, -halfH),
    pos.clone().addScaledVector(t, halfW).addScaledVector(b, -halfH),
    pos.clone().addScaledVector(t, halfW).addScaledVector(b, halfH),
    pos.clone().addScaledVector(t, -halfW).addScaledVector(b, halfH),
  ];

  const rect = cellRect(cell);
  const baseUvs: readonly (readonly [number, number])[] = [
    [rect.u0, rect.v0],
    [rect.u0 + rect.size, rect.v0],
    [rect.u0 + rect.size, rect.v0 + rect.size],
    [rect.u0, rect.v0 + rect.size],
  ];
  const rotation = rng.int(0, 3);
  const flip = rng.next() < 0.5;
  const uvs = corners.map((_, i) => {
    const [u, v] = baseUvs[(i + rotation) % 4];
    return flip ? [rect.u0 * 2 + rect.size - u, v] : [u, v];
  });

  // Soft volume normal: outward from the whole bush, blended with the card direction.
  const normal = pos
    .clone()
    .sub(center)
    .normalize()
    .multiplyScalar(0.55)
    .addScaledVector(faceNormal, 0.45)
    .normalize();

  for (const index of QUAD_INDICES) {
    const corner = corners[index];
    buffers.positions.push(corner.x, corner.y, corner.z);
    buffers.normals.push(normal.x, normal.y, normal.z);
    // Slight gradient from the lower edge to the upper edge of the card.
    const heightMix = clamp(((corner.y - pos.y) / (size * 0.5)) * 0.5 + 0.5, 0, 1);
    const shade = lightness * (0.9 + 0.1 * heightMix);
    buffers.colors.push(shade, shade, shade);
    buffers.uvs.push(uvs[index][0], uvs[index][1]);
  }
}

function toGeometry(buffers: BushBuffers): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffers.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(buffers.normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(buffers.colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buffers.uvs, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Builds one bush for a silhouette and a leaf family: leaf cards spread around solid inner
 * cores. UVs point into the cells of the bush leaf atlas.
 */
export function createBushGeometry(shapeIndex: number, leafType: BushLeafType): BushGeometries {
  const shape = BUSH_SHAPES[shapeIndex];
  const typeIndex = BUSH_LEAF_TYPES.indexOf(leafType);
  const rng = createRandom(Math.round(shape.seed * 1000) + typeIndex * 97);
  const cards: BushBuffers = { positions: [], normals: [], colors: [], uvs: [] };
  const core: BushBuffers = { positions: [], normals: [], colors: [], uvs: [] };
  const cells = LEAF_CELLS[leafType];
  const center = new THREE.Vector3(0, shape.centerY, 0);

  shape.lobes.forEach((lobe, index) => pushCore(core, lobe, index, shape.seed));

  for (const lobe of shape.lobes) {
    for (let i = 0; i < lobe.cards; i++) {
      const y = rng.range(-1, 1);
      const theta = rng.range(0, Math.PI * 2);
      const ring = Math.sqrt(1 - y * y);
      const dir = new THREE.Vector3(Math.cos(theta) * ring, y, Math.sin(theta) * ring);
      const depth = rng.range(0.78, 1.0);
      const pos = new THREE.Vector3(
        lobe.x + dir.x * lobe.rx * depth,
        Math.max(0.04, lobe.y + dir.y * lobe.ry * depth),
        lobe.z + dir.z * lobe.rz * depth,
      );
      const faceNormal = dir
        .clone()
        .add(new THREE.Vector3(rng.range(-0.4, 0.4), rng.range(-0.15, 0.4), rng.range(-0.4, 0.4)))
        .normalize();
      // Cards near the outer shell and the top are lighter; inner and low cards stay darker.
      const lightness = clamp(
        0.74 + 0.25 * (pos.y / shape.top) + 0.08 * depth + rng.range(-0.05, 0.05),
        0.62,
        1.05,
      );
      const cell = cells[rng.int(0, cells.length - 1)];
      const size = rng.range(shape.cardSize[0], shape.cardSize[1]);
      pushCard(cards, rng, center, pos, faceNormal, size, cell, lightness);
    }
  }

  return { cards: toGeometry(cards), core: toGeometry(core) };
}
