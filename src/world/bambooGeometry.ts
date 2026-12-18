import * as THREE from 'three';

/** Leaf atlas layout (see art/blender/build_bamboo_textures.py): 4×4 cells over a 512 px image. */
const BAMBOO_ATLAS_GRID = 4;
export const BAMBOO_LEAF_CELLS = BAMBOO_ATLAS_GRID * BAMBOO_ATLAS_GRID;
const CELL_INSET = 0.01;

/** Radial sides and internodes of the stalk tube. */
const STALK_SIDES = 8;
const STALK_NODES = 10;

/** Radius profile along the stalk: flared base, gentle taper to a thin top. */
function stalkRadius(t: number): number {
  const flare = 1 + 0.35 * Math.exp(-((t / 0.03) ** 2));
  const taper = 1 - 0.55 * Math.pow(t, 1.4);
  return flare * taper;
}

/**
 * Unit stalk: height 0..1, radius 1, with a node ring at each internode boundary.
 * UV v repeats once per internode (v = 0..STALK_NODES), so the culm texture node band
 * lines up with the geometry rings. Bend and wind are applied in the vertex shader.
 */
export function createStalkGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ringCount = STALK_NODES * 2 + 1;
  const line = STALK_SIDES + 1;

  for (let ring = 0; ring < ringCount; ring++) {
    const node = ring % 2 === 0;
    const t = ring / (ringCount - 1);
    const radius = stalkRadius(t) * (node ? 1.09 : 0.99);
    for (let side = 0; side <= STALK_SIDES; side++) {
      const u = side / STALK_SIDES;
      const angle = u * Math.PI * 2;
      positions.push(Math.cos(angle) * radius, t, Math.sin(angle) * radius);
      uvs.push(u, t * STALK_NODES);
    }
  }
  for (let ring = 0; ring < ringCount - 1; ring++) {
    for (let side = 0; side < STALK_SIDES; side++) {
      const a = ring * line + side;
      const b = a + 1;
      const c = a + line;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Unit leaf card (1×1, +Y from twig base to leaf tips) mapped to one atlas cell. */
export function createLeafCardGeometry(cell: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1);
  const col = cell % BAMBOO_ATLAS_GRID;
  const row = Math.floor(cell / BAMBOO_ATLAS_GRID);
  const size = 1 / BAMBOO_ATLAS_GRID;
  const u0 = col * size + CELL_INSET;
  const v0 = row * size + CELL_INSET;
  const span = size - CELL_INSET * 2;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + uv.getX(i) * span, v0 + uv.getY(i) * span);
  }
  return geometry;
}
