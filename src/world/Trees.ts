import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Physics } from '../physics/Physics';
import { clamp } from '../utils/math';
import { createRandom } from '../utils/random';
import { mergeParts, paintGeometryColor, refreshInstances } from './meshUtils';
import type { TreeModel, WorldModels } from './modelAssets';
import { isInsideBounds, terrainHeight } from './terrainData';

interface TreeVariant {
  trunk: THREE.BufferGeometry;
  canopy: THREE.BufferGeometry;
  trunkColor: number;
  colliderRadius: number;
  colliderHalfHeight: number;
}

export interface TreeSpot {
  x: number;
  z: number;
  variant: number;
  scale: number;
  /** Uses the loaded Blender model instead of the procedural variant when available. */
  model?: ModelKind;
  /** Fixed yaw in radians (leaning trees); when omitted, the yaw comes from the shared RNG. */
  yaw?: number;
}

/** Blender tree models loaded at boot. */
type ModelKind = 'basic' | 'sparse' | 'slender' | 'ancient' | 'willow' | 'cliffpine' | 'ginkgo' | 'blossom';
const MODEL_KINDS: readonly ModelKind[] = ['basic', 'sparse', 'slender', 'ancient', 'willow', 'cliffpine', 'ginkgo', 'blossom'];
const MODEL_GROUP_NAMES: Record<ModelKind, string> = {
  basic: 'Basic',
  sparse: 'Sparse',
  slender: 'SlenderConifer',
  ancient: 'AncientTree',
  willow: 'WeepingWillow',
  cliffpine: 'CliffPine',
  ginkgo: 'GinkgoTree',
  blossom: 'BlossomTree',
};

/** A model tree placed in the valley, ready to be instanced. */
interface ModelSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
}

/**
 * Trees at clearing edges, grove borders and hillsides.
 * Spots stay clear of the path, the trail, the viewpoint sight line and the temple plateau.
 */
export const TREE_SPOTS: readonly TreeSpot[] = [
  // Entrance meadow and gate framing. Four spots use the Blender basic tree, two the sparse
  // tree, and two hillside spots behind the meadow use the slender conifer.
  { x: -7, z: 30, variant: 1, scale: 1.05 },
  { x: 7.5, z: 29, variant: 0, scale: 0.95, model: 'basic' },
  { x: -7, z: 21, variant: 3, scale: 1.0, model: 'basic' },
  { x: 6.5, z: 17, variant: 2, scale: 0.95, model: 'basic' },
  { x: -10, z: 34, variant: 3, scale: 1.0 },
  { x: -14, z: 38, variant: 5, scale: 1.0, model: 'slender' },
  { x: 12, z: 38, variant: 0, scale: 1.0, model: 'basic' },
  { x: 24, z: 36, variant: 6, scale: 1.0 },
  { x: -16, z: 28, variant: 2, scale: 0.95, model: 'sparse' },
  { x: 22, z: 22, variant: 5, scale: 1.05, model: 'sparse' },
  { x: -26, z: 32, variant: 4, scale: 1.05, model: 'slender' },
  { x: 30, z: 34, variant: 3, scale: 1.1 },
  // Mid-valley path edges and clearings (six spots use the Blender sparse tree;
  // the spot east of the path near z = -21 uses the ancient tree, a single landmark
  // tree placed on the flattest ground near the path so its roots and moss sit on the terrain).
  { x: -8, z: 8, variant: 0, scale: 1.0, model: 'sparse' },
  { x: 8, z: 2, variant: 4, scale: 1.05 },
  { x: 4, z: -21, variant: 2, scale: 1.0, model: 'ancient' },
  { x: 12, z: -14, variant: 1, scale: 1.0, model: 'sparse' },
  { x: 24, z: -12, variant: 3, scale: 1.1, model: 'slender' },
  { x: 26, z: 14, variant: 1, scale: 1.05, model: 'sparse' },
  { x: -24, z: 20, variant: 0, scale: 1.0, model: 'sparse' },
  { x: 20, z: 30, variant: 2, scale: 1.0 },
  { x: -18, z: 9, variant: 1, scale: 1.0 },
  { x: 16, z: 6, variant: 0, scale: 1.0, model: 'sparse' },
  { x: -32, z: -2, variant: 2, scale: 1.0, model: 'slender' },
  { x: 30, z: 8, variant: 5, scale: 1.05 },
  { x: -28, z: -14, variant: 0, scale: 1.0, model: 'slender' },
  { x: 18, z: -24, variant: 1, scale: 1.0 },
  { x: -26, z: -28, variant: 6, scale: 1.0 },
  { x: 34, z: 18, variant: 2, scale: 1.0 },
  { x: -36, z: 26, variant: 3, scale: 1.0, model: 'slender' },
  { x: 38, z: -2, variant: 4, scale: 1.0, model: 'sparse' },
  { x: -38, z: -12, variant: 1, scale: 1.0, model: 'slender' },
  { x: -20, z: 19, variant: 6, scale: 0.95 },
  { x: 24, z: -2, variant: 6, scale: 0.95 },
  // Viewpoint framing and hillsides. Most hillside spots (upper slopes and outer flanks,
  // terrain height >= 8 m) use the slender conifer for the mountain backdrop.
  { x: -34, z: 16, variant: 1, scale: 0.95 },
  { x: -30, z: -8, variant: 3, scale: 1.0, model: 'slender' },
  { x: -28, z: -24, variant: 4, scale: 1.15, model: 'slender' },
  { x: 28, z: -22, variant: 0, scale: 1.1 },
  { x: 32, z: -30, variant: 4, scale: 1.15, model: 'slender' },
  { x: -26, z: -38, variant: 4, scale: 1.05, model: 'slender' },
  { x: 40, z: -36, variant: 2, scale: 1.0, model: 'slender' },
  { x: -26, z: -46, variant: 1, scale: 1.05, model: 'slender' },
  { x: 18, z: -34, variant: 3, scale: 1.05 },
  { x: -22, z: -44, variant: 0, scale: 1.0 },
  { x: 28, z: -44, variant: 5, scale: 1.0 },
  { x: 42, z: -18, variant: 3, scale: 1.05, model: 'slender' },
  { x: -42, z: 4, variant: 5, scale: 1.0, model: 'slender' },
  { x: -14, z: -52, variant: 4, scale: 1.0, model: 'slender' },
  { x: 30, z: -52, variant: 1, scale: 1.0 },
  // New tree types, appended so the yaw and scale sequence of the existing spots stays unchanged.
  // Weeping willow: single landmark west of the path edge, leaning toward the path and slightly
  // south (fixed yaw) so its hanging curtain stays clear of the ancient tree to the north.
  { x: 5, z: -14, variant: 4, scale: 1.0, model: 'willow', yaw: 3.7 },
  // Cliff pines on the east hillside, leaning downhill toward the south (fixed yaws).
  { x: 34, z: 26, variant: 3, scale: 1.0, model: 'cliffpine', yaw: -1.22 },
  { x: 32, z: -8, variant: 3, scale: 1.0, model: 'cliffpine', yaw: -1.97 },
  // Golden ginkgos framing the temple approach, one on each side of the path.
  { x: 10, z: -26, variant: 0, scale: 1.0, model: 'ginkgo' },
  { x: -6, z: -27, variant: 0, scale: 1.0, model: 'ginkgo' },
  // Flowering trees in open ground, clear of the bamboo groves and other trees: one in the
  // meadow east of the path near the trail junction, one at the path start behind the spawn.
  { x: 5, z: 10, variant: 6, scale: 1.0, model: 'blossom' },
  { x: 0, z: 39, variant: 6, scale: 1.0, model: 'blossom' },
];

/** Vertical color gradient on a canopy: darker underneath, lighter on top. */
function paintCanopy(
  geometry: THREE.BufferGeometry,
  dark: THREE.Color,
  light: THREE.Color,
  minY: number,
  maxY: number,
): void {
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const t = clamp((position.getY(i) - minY) / (maxY - minY), 0, 1);
    color.copy(dark).lerp(light, t);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
}

/** Rounded broadleaf tree: trunk with two branches and a canopy of overlapping blobs. */
function createRoundTree(seed: number): TreeVariant {
  const rng = createRandom(seed);

  const trunkParts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.2, 0.36, 3.8, 7, 1);
  trunk.translate(0, 1.9, 0);
  trunkParts.push(trunk);

  for (let i = 0; i < 2; i++) {
    const branch = new THREE.CylinderGeometry(0.08, 0.15, 1.7, 5, 1);
    branch.translate(0, 0.85, 0);
    branch.rotateZ(rng.range(0.5, 0.9) * (i === 0 ? 1 : -1));
    branch.rotateY(rng.range(0, Math.PI * 2));
    branch.translate(0, rng.range(2.4, 3.1), 0);
    trunkParts.push(branch);
  }
  const trunkGeometry = mergeParts(trunkParts, 'Unable to build tree trunk geometry');

  const canopyParts: THREE.BufferGeometry[] = [];
  const blobCount = 6;
  for (let i = 0; i < blobCount; i++) {
    const blob = new THREE.IcosahedronGeometry(1, 1);
    const angle = (i / blobCount) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const ring = i === 0 ? 0 : rng.range(0.9, 1.6);
    const radius = i === 0 ? rng.range(1.9, 2.2) : rng.range(1.2, 1.65);
    const centerY = i === 0 ? rng.range(4.9, 5.3) : rng.range(3.8, 5.2);
    blob.scale(radius, radius * 0.72, radius);
    blob.rotateY(rng.range(0, Math.PI * 2));
    blob.translate(Math.cos(angle) * ring, centerY, Math.sin(angle) * ring);
    canopyParts.push(blob);
  }
  const canopyGeometry = mergeParts(canopyParts, 'Unable to build tree canopy geometry');
  paintCanopy(
    canopyGeometry,
    new THREE.Color(0x3f5a32),
    new THREE.Color(0x6f8f4d),
    3.0,
    6.4,
  );

  return {
    trunk: trunkGeometry,
    canopy: canopyGeometry,
    trunkColor: 0x5c4632,
    colliderRadius: 0.36,
    colliderHalfHeight: 1.7,
  };
}

/** Tall layered pine: straight trunk with four stacked cone tiers. */
function createPineTree(seed: number): TreeVariant {
  const rng = createRandom(seed);

  const trunkGeometry = new THREE.CylinderGeometry(0.16, 0.3, 5.4, 7, 1);
  trunkGeometry.translate(0, 2.7, 0);

  const tiers = [
    { y: 3.4, radius: 2.3, height: 1.7 },
    { y: 4.5, radius: 1.85, height: 1.6 },
    { y: 5.5, radius: 1.4, height: 1.5 },
    { y: 6.4, radius: 0.9, height: 1.4 },
  ];
  const canopyParts: THREE.BufferGeometry[] = [];
  for (const tier of tiers) {
    const cone = new THREE.ConeGeometry(tier.radius, tier.height, 7, 1);
    cone.rotateY(rng.range(0, Math.PI * 2));
    cone.translate(rng.range(-0.12, 0.12), tier.y, rng.range(-0.12, 0.12));
    canopyParts.push(cone);
  }
  const canopyGeometry = mergeParts(canopyParts, 'Unable to build pine canopy geometry');
  paintCanopy(
    canopyGeometry,
    new THREE.Color(0x2f4a2e),
    new THREE.Color(0x5f7f45),
    2.5,
    7.1,
  );

  return {
    trunk: trunkGeometry,
    canopy: canopyGeometry,
    trunkColor: 0x4e3b2c,
    colliderRadius: 0.32,
    colliderHalfHeight: 2.4,
  };
}

/** Wide low tree: short thick trunk, spreading branches and a broad flat canopy. */
function createWideTree(seed: number): TreeVariant {
  const rng = createRandom(seed);

  const trunkParts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.24, 0.42, 2.8, 7, 1);
  trunk.translate(0, 1.4, 0);
  trunkParts.push(trunk);

  for (let i = 0; i < 3; i++) {
    const branch = new THREE.CylinderGeometry(0.1, 0.18, 2.2, 5, 1);
    branch.translate(0, 1.1, 0);
    branch.rotateZ(rng.range(0.75, 1.05) * (i % 2 === 0 ? 1 : -1));
    branch.rotateY((i / 3) * Math.PI * 2 + rng.range(-0.3, 0.3));
    branch.translate(0, rng.range(1.9, 2.4), 0);
    trunkParts.push(branch);
  }
  const trunkGeometry = mergeParts(trunkParts, 'Unable to build wide tree trunk geometry');

  const canopyParts: THREE.BufferGeometry[] = [];
  const blobCount = 6;
  for (let i = 0; i < blobCount; i++) {
    const blob = new THREE.IcosahedronGeometry(1, 1);
    const angle = (i / blobCount) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const ring = i === 0 ? 0 : rng.range(1.5, 2.4);
    const radius = i === 0 ? rng.range(1.7, 2.0) : rng.range(1.1, 1.5);
    const centerY = i === 0 ? rng.range(3.5, 3.8) : rng.range(2.9, 3.7);
    blob.scale(radius, radius * 0.6, radius);
    blob.rotateY(rng.range(0, Math.PI * 2));
    blob.translate(Math.cos(angle) * ring, centerY, Math.sin(angle) * ring);
    canopyParts.push(blob);
  }
  const canopyGeometry = mergeParts(canopyParts, 'Unable to build wide tree canopy geometry');
  paintCanopy(
    canopyGeometry,
    new THREE.Color(0x466036),
    new THREE.Color(0x7a9452),
    1.8,
    4.7,
  );

  return {
    trunk: trunkGeometry,
    canopy: canopyGeometry,
    trunkColor: 0x5a4431,
    colliderRadius: 0.42,
    colliderHalfHeight: 1.4,
  };
}

/** Tall slim tree with a pale trunk and a narrow, upright crown. */
function createSlimTree(seed: number): TreeVariant {
  const rng = createRandom(seed);

  const trunkGeometry = new THREE.CylinderGeometry(0.14, 0.24, 5.2, 7, 1);
  trunkGeometry.translate(0, 2.6, 0);

  const canopyParts: THREE.BufferGeometry[] = [];
  const blobCount = 5;
  for (let i = 0; i < blobCount; i++) {
    const blob = new THREE.IcosahedronGeometry(1, 1);
    const angle = (i / blobCount) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const ring = i === 0 ? 0 : rng.range(0.45, 0.85);
    const radius = i === 0 ? rng.range(1.35, 1.55) : rng.range(0.95, 1.3);
    const centerY = i === 0 ? rng.range(4.4, 4.8) : rng.range(3.4, 6.2);
    blob.scale(radius, radius * 1.15, radius);
    blob.rotateY(rng.range(0, Math.PI * 2));
    blob.translate(Math.cos(angle) * ring, centerY, Math.sin(angle) * ring);
    canopyParts.push(blob);
  }
  const canopyGeometry = mergeParts(canopyParts, 'Unable to build slim tree canopy geometry');
  paintCanopy(
    canopyGeometry,
    new THREE.Color(0x35502f),
    new THREE.Color(0x6a8a4a),
    2.6,
    7.6,
  );

  return {
    trunk: trunkGeometry,
    canopy: canopyGeometry,
    trunkColor: 0x8a7a66,
    colliderRadius: 0.28,
    colliderHalfHeight: 2.3,
  };
}

/** Flowering tree with a low spreading crown of soft pink blossom. */
function createBlossomTree(seed: number): TreeVariant {
  const rng = createRandom(seed);

  const trunkParts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.18, 0.32, 2.6, 7, 1);
  trunk.translate(0, 1.3, 0);
  trunkParts.push(trunk);

  for (let i = 0; i < 3; i++) {
    const branch = new THREE.CylinderGeometry(0.07, 0.14, 1.8, 5, 1);
    branch.translate(0, 0.9, 0);
    branch.rotateZ(rng.range(0.65, 0.95) * (i % 2 === 0 ? 1 : -1));
    branch.rotateY((i / 3) * Math.PI * 2 + rng.range(-0.3, 0.3));
    branch.translate(0, rng.range(1.7, 2.2), 0);
    trunkParts.push(branch);
  }
  const trunkGeometry = mergeParts(trunkParts, 'Unable to build blossom tree trunk geometry');

  const canopyParts: THREE.BufferGeometry[] = [];
  const blobCount = 7;
  for (let i = 0; i < blobCount; i++) {
    const blob = new THREE.IcosahedronGeometry(1, 1);
    const angle = (i / blobCount) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const ring = i === 0 ? 0 : rng.range(1.0, 1.9);
    const radius = i === 0 ? rng.range(1.3, 1.5) : rng.range(0.85, 1.25);
    const centerY = i === 0 ? rng.range(3.4, 3.7) : rng.range(2.6, 3.9);
    blob.scale(radius, radius * 0.8, radius);
    blob.rotateY(rng.range(0, Math.PI * 2));
    blob.translate(Math.cos(angle) * ring, centerY, Math.sin(angle) * ring);
    canopyParts.push(blob);
  }
  const canopyGeometry = mergeParts(canopyParts, 'Unable to build blossom tree canopy geometry');
  paintCanopy(
    canopyGeometry,
    new THREE.Color(0xd99aa8),
    new THREE.Color(0xfbe0e6),
    1.9,
    4.6,
  );

  return {
    trunk: trunkGeometry,
    canopy: canopyGeometry,
    trunkColor: 0x4a3628,
    colliderRadius: 0.34,
    colliderHalfHeight: 1.3,
  };
}

/** Simple low-poly conifer used for the distant forest on the outer hills. */
function createBackgroundTreeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const trunk = new THREE.CylinderGeometry(0.16, 0.26, 1.8, 5, 1);
  trunk.translate(0, 0.9, 0);
  parts.push(paintGeometryColor(trunk, new THREE.Color(0x4a3a2a)));

  const tiers = [
    { y: 2.2, radius: 1.5, height: 2.2 },
    { y: 3.4, radius: 1.1, height: 2.0 },
    { y: 4.4, radius: 0.7, height: 1.6 },
  ];
  const coneParts: THREE.BufferGeometry[] = [];
  for (const tier of tiers) {
    const cone = new THREE.ConeGeometry(tier.radius, tier.height, 6, 1);
    cone.translate(0, tier.y, 0);
    coneParts.push(cone);
  }
  const canopy = mergeParts(coneParts, 'Unable to build background tree geometry');
  paintCanopy(
    canopy,
    new THREE.Color(0x2f4a33),
    new THREE.Color(0x4f6b45),
    1.0,
    5.2,
  );
  parts.push(canopy);

  return mergeParts(parts, 'Unable to build background tree geometry');
}

/** Simple low-poly broadleaf tree used to mix into the distant forest. */
function createBackgroundBroadleafGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const trunk = new THREE.CylinderGeometry(0.18, 0.3, 2.2, 5, 1).toNonIndexed();
  trunk.translate(0, 1.1, 0);
  parts.push(paintGeometryColor(trunk, new THREE.Color(0x54412f)));

  const rng = createRandom(6631);
  const blobParts: THREE.BufferGeometry[] = [];
  const blobs = [
    { x: 0, y: 3.6, z: 0, r: 1.9 },
    { x: 1.1, y: 3.0, z: 0.3, r: 1.3 },
    { x: -1.0, y: 3.1, z: -0.4, r: 1.25 },
    { x: 0.2, y: 4.4, z: -0.5, r: 1.2 },
  ];
  for (const blob of blobs) {
    const geometry = new THREE.IcosahedronGeometry(blob.r, 1);
    geometry.scale(1, 0.78, 1);
    geometry.rotateY(rng.range(0, Math.PI * 2));
    geometry.translate(blob.x, blob.y, blob.z);
    blobParts.push(geometry);
  }
  const canopy = mergeParts(blobParts, 'Unable to build background broadleaf geometry');
  paintCanopy(
    canopy,
    new THREE.Color(0x3d5a35),
    new THREE.Color(0x6a8a4c),
    2.2,
    5.6,
  );
  parts.push(canopy);

  return mergeParts(parts, 'Unable to build background broadleaf geometry');
}

type ClusterKind = 'conifer' | 'broadleaf' | 'mixed';

interface TreeCluster {
  x: number;
  z: number;
  radius: number;
  kind: ClusterKind;
}

type BackgroundTreeKind = Exclude<ClusterKind, 'mixed'>;

interface BackgroundLayer {
  mesh: THREE.InstancedMesh;
  kind: BackgroundTreeKind;
  target: number;
  minHeight: number;
  maxHeight: number;
  minScale: number;
  maxScale: number;
}

interface BackgroundLoneSpot {
  x: number;
  z: number;
  kind: BackgroundTreeKind;
}

const RING_MIN_RADIUS = 56;
const RING_MAX_RADIUS = 110;

/** Lone trees on the east and west outer flanks, filling the last bare spots of the outer ring. */
const BACKGROUND_LONE_SPOTS: readonly BackgroundLoneSpot[] = [
  // East flank.
  { x: 101, z: 22, kind: 'broadleaf' },
  { x: 25, z: -96, kind: 'conifer' },
  // West flank.
  { x: -14, z: 49, kind: 'broadleaf' },
  { x: -30, z: 45, kind: 'broadleaf' },
  { x: -51, z: 80, kind: 'conifer' },
  { x: -78, z: 14, kind: 'broadleaf' },
  { x: -86, z: 18, kind: 'conifer' },
  { x: -61, z: -67, kind: 'conifer' },
];

/**
 * Instanced forest on the outer hills, outside the playable bounds. No colliders.
 * Trees grow in groves around scattered cluster centers, with a few lone trees
 * and open slopes between the groves.
 */
function createBackgroundForest(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'BackgroundForestGroup';
  const { count, broadleaf } = CONFIG.world.backgroundForest;
  const maxExtent = CONFIG.world.terrain.visualSize / 2 - 4;
  const rng = createRandom(7741);
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    flatShading: true,
  });

  const coniferSpots = BACKGROUND_LONE_SPOTS.filter((spot) => spot.kind === 'conifer');
  const broadleafSpots = BACKGROUND_LONE_SPOTS.filter((spot) => spot.kind === 'broadleaf');
  const conifers = new THREE.InstancedMesh(
    createBackgroundTreeGeometry(),
    material,
    count + coniferSpots.length,
  );
  conifers.name = 'BackgroundForest';
  const broadleaves = new THREE.InstancedMesh(
    createBackgroundBroadleafGeometry(),
    material,
    broadleaf + broadleafSpots.length,
  );
  broadleaves.name = 'BackgroundBroadleaf';

  // Grove centers on the outer hills, kept apart so open slopes stay between groves.
  const clusters: TreeCluster[] = [];
  let clusterAttempts = 0;
  while (clusters.length < 54 && clusterAttempts < 1400) {
    clusterAttempts++;
    const angle = rng.range(0, Math.PI * 2);
    const radius = rng.range(RING_MIN_RADIUS, RING_MAX_RADIUS);
    const x = Math.cos(angle) * radius;
    const z = -6 + Math.sin(angle) * radius;
    if (isInsideBounds(x, z, 6)) continue;
    const y = terrainHeight(x, z);
    if (y < 4 || y > 40) continue;
    if (clusters.some((cluster) => Math.hypot(cluster.x - x, cluster.z - z) < 11.5)) continue;
    const kindRoll = rng.next();
    clusters.push({
      x,
      z,
      radius: rng.range(4.5, 10.5),
      kind: kindRoll < 0.45 ? 'conifer' : kindRoll < 0.7 ? 'broadleaf' : 'mixed',
    });
  }

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const writeTree = (layer: BackgroundLayer, index: number, x: number, y: number, z: number): void => {
    const { mesh, minScale, maxScale } = layer;
    const scale = rng.range(minScale, maxScale);
    dummy.position.set(x, y - 0.25, z);
    dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
    dummy.scale.set(scale, scale * rng.range(0.9, 1.2), scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    const shade = rng.range(0.78, 1.04);
    color.setRGB(shade * rng.range(0.9, 1.02), shade, shade * rng.range(0.86, 1.0));
    mesh.setColorAt(index, color);
  };

  const fillLayer = (layer: BackgroundLayer): void => {
    const { mesh, kind, target, minHeight, maxHeight } = layer;
    const pool = clusters.filter((cluster) => cluster.kind === kind || cluster.kind === 'mixed');
    let placed = 0;
    let attempts = 0;
    while (placed < target && attempts < target * 30) {
      attempts++;
      let x: number;
      let z: number;
      if (pool.length > 0 && rng.next() < 0.9) {
        // Dense core, thinner edge.
        const cluster = pool[rng.int(0, pool.length - 1)];
        const angle = rng.range(0, Math.PI * 2);
        const radial = cluster.radius * Math.pow(rng.next(), 0.65);
        x = cluster.x + Math.cos(angle) * radial;
        z = cluster.z + Math.sin(angle) * radial;
      } else {
        // A few lone trees between the groves.
        const angle = rng.range(0, Math.PI * 2);
        const radius = rng.range(RING_MIN_RADIUS, RING_MAX_RADIUS);
        x = Math.cos(angle) * radius;
        z = -6 + Math.sin(angle) * radius;
      }
      if (isInsideBounds(x, z, 4)) continue;
      if (Math.abs(x) > maxExtent || Math.abs(z) > maxExtent) continue;
      const y = terrainHeight(x, z);
      if (y < minHeight || y > maxHeight) continue;

      writeTree(layer, placed, x, y, z);
      placed++;
    }
    mesh.count = placed;
  };

  const coniferLayer: BackgroundLayer = {
    mesh: conifers,
    kind: 'conifer',
    target: count,
    minHeight: 5,
    maxHeight: 42,
    minScale: 0.9,
    maxScale: 1.7,
  };
  const broadleafLayer: BackgroundLayer = {
    mesh: broadleaves,
    kind: 'broadleaf',
    target: broadleaf,
    minHeight: 4,
    maxHeight: 32,
    minScale: 0.9,
    maxScale: 1.6,
  };
  fillLayer(coniferLayer);
  fillLayer(broadleafLayer);

  const placeLoneSpots = (layer: BackgroundLayer, spots: readonly BackgroundLoneSpot[]): void => {
    for (const spot of spots) {
      const y = terrainHeight(spot.x, spot.z);
      writeTree(layer, layer.mesh.count, spot.x, y, spot.z);
      layer.mesh.count++;
    }
  };
  placeLoneSpots(coniferLayer, coniferSpots);
  placeLoneSpots(broadleafLayer, broadleafSpots);
  refreshInstances(conifers, broadleaves);
  group.add(conifers, broadleaves);
  return group;
}

/**
 * Trees of the valley: seven silhouettes (three broadleaf, one pine, one wide tree,
 * one slim pale tree, one flowering tree) instanced per variant, plus a mixed distant
 * forest on the outer hills. Trunks inside the playable area have cylinder colliders.
 * Spots flagged `model: 'basic'`, `'sparse'`, `'slender'`, `'ancient'`, `'willow'`,
 * `'cliffpine'`, `'ginkgo'` or `'blossom'` use the loaded Blender tree when it is available.
 */
export function createTrees(physics: Physics, models: WorldModels): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Trees';

  const variants = [
    createRoundTree(1801),
    createRoundTree(2707),
    createRoundTree(3613),
    createPineTree(4521),
    createWideTree(5431),
    createSlimTree(6547),
    createBlossomTree(7653),
  ];
  const trunkMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    flatShading: true,
  });
  const canopyMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    flatShading: true,
  });

  const rng = createRandom(4471);
  // Separate RNG so model tree scales do not shift procedural tree placement.
  const modelRng = createRandom(4472);
  const spotsByVariant = variants.map(() => [] as ModelSpot[]);
  const modelTrees: Record<ModelKind, TreeModel | null> = {
    basic: models.basicTree,
    sparse: models.sparseTree,
    slender: models.slenderConifer,
    ancient: models.ancientTree,
    willow: models.weepingWillow,
    cliffpine: models.cliffPine,
    ginkgo: models.ginkgoTree,
    blossom: models.blossomTree,
  };
  const modelSpots: Record<ModelKind, ModelSpot[]> = {
    basic: [],
    sparse: [],
    slender: [],
    ancient: [],
    willow: [],
    cliffpine: [],
    ginkgo: [],
    blossom: [],
  };

  for (const spot of TREE_SPOTS) {
    // Always draw the random yaw so fixed-yaw spots do not shift the sequence of later spots.
    const randomYaw = rng.range(0, Math.PI * 2);
    const yaw = spot.yaw ?? randomYaw;
    const modelTree = spot.model ? modelTrees[spot.model] : null;
    if (spot.model && modelTree) {
      // Root flare sinks slightly into the ground; size varies moderately, never stretched.
      const y = terrainHeight(spot.x, spot.z) - 0.08;
      const scale = spot.scale * modelRng.range(0.94, 1.1);
      modelSpots[spot.model].push({ x: spot.x, y, z: spot.z, yaw, scale });
      physics.addCylinder(
        spot.x,
        y + modelTree.colliderHalfHeight * scale,
        spot.z,
        modelTree.colliderRadius * scale,
        modelTree.colliderHalfHeight * scale,
      );
      continue;
    }
    const variantIndex = spot.variant % variants.length;
    const variant = variants[variantIndex];
    const y = terrainHeight(spot.x, spot.z) - 0.2;
    spotsByVariant[variantIndex].push({
      x: spot.x,
      y,
      z: spot.z,
      yaw,
      scale: spot.scale,
    });
    physics.addCylinder(
      spot.x,
      y + variant.colliderHalfHeight * spot.scale,
      spot.z,
      variant.colliderRadius * spot.scale,
      variant.colliderHalfHeight * spot.scale,
    );
  }

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  variants.forEach((variant, variantIndex) => {
    const entries = spotsByVariant[variantIndex];
    if (entries.length === 0) return;

    const trunks = new THREE.InstancedMesh(variant.trunk, trunkMaterial, entries.length);
    trunks.name = 'TreeTrunks';
    trunks.castShadow = true;
    trunks.receiveShadow = true;
    const canopies = new THREE.InstancedMesh(variant.canopy, canopyMaterial, entries.length);
    canopies.name = 'TreeCanopies';
    canopies.castShadow = true;
    canopies.receiveShadow = true;

    entries.forEach((entry, index) => {
      dummy.position.set(entry.x, entry.y, entry.z);
      dummy.rotation.set(0, entry.yaw, 0);
      dummy.scale.setScalar(entry.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(index, dummy.matrix);
      canopies.setMatrixAt(index, dummy.matrix);

      const trunkShade = rng.range(0.88, 1.1);
      color.setHex(variant.trunkColor).multiplyScalar(trunkShade);
      trunks.setColorAt(index, color);

      const canopyShade = rng.range(0.88, 1.08);
      color.setRGB(
        canopyShade * rng.range(0.94, 1.04),
        canopyShade,
        canopyShade * rng.range(0.9, 1.02),
      );
      canopies.setColorAt(index, color);
    });

    refreshInstances(trunks, canopies);
    group.add(trunks, canopies);
  });

  // Blender trees: one InstancedMesh per part (bark, leaf cards, foliage cores).
  for (const kind of MODEL_KINDS) {
    const modelTree = modelTrees[kind];
    const entries = modelSpots[kind];
    if (!modelTree || entries.length === 0) continue;
    const modelGroup = new THREE.Group();
    modelGroup.name = `TreeModel${MODEL_GROUP_NAMES[kind]}`;
    for (const part of modelTree.parts) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, entries.length);
      mesh.name = `TreeModel${part.material.name || 'Part'}`;
      mesh.castShadow = part.castShadow;
      mesh.receiveShadow = true;
      entries.forEach((entry, index) => {
        dummy.position.set(entry.x, entry.y, entry.z);
        dummy.rotation.set(0, entry.yaw, 0);
        dummy.scale.setScalar(entry.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
        const shade = modelRng.range(0.9, 1.06);
        color.setRGB(shade * modelRng.range(0.95, 1.04), shade, shade * modelRng.range(0.88, 1.0));
        mesh.setColorAt(index, color);
      });
      refreshInstances(mesh);
      modelGroup.add(mesh);
    }
    group.add(modelGroup);
  }

  group.add(createBackgroundForest());
  return group;
}
