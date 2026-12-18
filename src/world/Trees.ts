import * as THREE from 'three';
import type { Physics } from '../physics/Physics';
import { createRandom } from '../utils/random';
import { refreshInstances } from './meshUtils';
import type { TreeModel, WorldModels } from './modelAssets';
import { isInsideBounds, terrainHeight } from './terrainData';
import { addTerrainContact } from './terrainMask';

export interface TreeSpot {
  x: number;
  z: number;
  scale: number;
  /** Blender tree model placed at this spot. */
  model: ModelKind;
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
 * Trees placed by role, from the most common broadleaf to the rare landmark trees.
 * Spots stay clear of the path, the trail, the viewpoint sight line, the temple building
 * and the rock outcrops. Background conifers form a ring on the outer hills around the
 * valley.
 */
export const TREE_SPOTS: readonly TreeSpot[] = [
  // Basic tree — common broadleaf of meadows and clearings (22 spots: entrance meadow,
  // trail-side clearings, east meadows and clearings around the temple approach).
  { x: 7.5, z: 29, model: 'basic', scale: 0.95 },
  { x: 6.5, z: 17, model: 'basic', scale: 0.95 },
  { x: 12, z: 38, model: 'basic', scale: 1.0 },
  { x: 2, z: 0, model: 'basic', scale: 1.0 },
  { x: 15, z: 0, model: 'basic', scale: 0.95 },
  { x: 18, z: 18, model: 'basic', scale: 1.0 },
  { x: 22, z: 2, model: 'basic', scale: 1.0 },
  { x: 27, z: 8, model: 'basic', scale: 0.95 },
  { x: 28, z: 19, model: 'basic', scale: 1.05 },
  { x: 26, z: 33, model: 'basic', scale: 1.05 },
  { x: 30, z: 37, model: 'basic', scale: 1.05 },
  { x: 26, z: 41, model: 'basic', scale: 1.0 },
  { x: 35, z: 40, model: 'basic', scale: 1.05 },
  { x: -22, z: 8, model: 'basic', scale: 1.0 },
  { x: -29, z: 23, model: 'basic', scale: 1.0 },
  { x: 14, z: -31, model: 'basic', scale: 0.95 },
  { x: 12, z: -20, model: 'basic', scale: 0.95 },
  { x: 20, z: -32, model: 'basic', scale: 1.0 },
  { x: 26, z: -25, model: 'basic', scale: 1.0 },
  { x: -12, z: -38, model: 'basic', scale: 1.0 },
  { x: 30, z: -45, model: 'basic', scale: 1.0 },
  { x: 33, z: -50, model: 'basic', scale: 1.05 },
  // Sparse tree — open zones, transitions and grove edges (16 spots, mostly on bamboo
  // fringes along the path, the trail and the hillside transitions).
  { x: -16, z: 28, model: 'sparse', scale: 0.95 },
  { x: 22, z: 22, model: 'sparse', scale: 1.05 },
  { x: -8, z: 8, model: 'sparse', scale: 1.0 },
  { x: 12, z: -14, model: 'sparse', scale: 1.0 },
  { x: 26, z: 14, model: 'sparse', scale: 1.05 },
  { x: -24, z: 20, model: 'sparse', scale: 1.0 },
  { x: 16, z: 6, model: 'sparse', scale: 1.0 },
  { x: 38, z: -2, model: 'sparse', scale: 1.0 },
  { x: 17, z: 42, model: 'sparse', scale: 1.05 },
  { x: -11, z: -31, model: 'sparse', scale: 0.95 },
  { x: 6, z: -4, model: 'sparse', scale: 0.95 },
  { x: 13, z: 14, model: 'sparse', scale: 1.05 },
  { x: 19, z: -26, model: 'sparse', scale: 1.0 },
  { x: 22, z: 37, model: 'sparse', scale: 1.05 },
  { x: -2, z: -33, model: 'sparse', scale: 1.0 },
  { x: 35, z: 9, model: 'sparse', scale: 1.05 },
  // Slender conifer — slopes and backdrop (24 spots in the valley: upper west and east
  // slopes, north and east rims around the temple, plus 27 background spots forming a ring
  // on the outer hills around the valley).
  { x: -14, z: 38, model: 'slender', scale: 1.0 },
  { x: -26, z: 32, model: 'slender', scale: 1.05 },
  { x: 24, z: -12, model: 'slender', scale: 1.1 },
  { x: -32, z: -2, model: 'slender', scale: 1.0 },
  { x: -28, z: -14, model: 'slender', scale: 1.0 },
  { x: -36, z: 26, model: 'slender', scale: 1.0 },
  { x: -38, z: -12, model: 'slender', scale: 1.0 },
  { x: -30, z: -8, model: 'slender', scale: 1.0 },
  { x: -28, z: -24, model: 'slender', scale: 1.15 },
  { x: 32, z: -30, model: 'slender', scale: 1.15 },
  { x: -26, z: -38, model: 'slender', scale: 1.05 },
  { x: 40, z: -36, model: 'slender', scale: 1.0 },
  { x: -26, z: -46, model: 'slender', scale: 1.05 },
  { x: 42, z: -18, model: 'slender', scale: 1.05 },
  { x: -42, z: 4, model: 'slender', scale: 1.0 },
  { x: -14, z: -52, model: 'slender', scale: 1.0 },
  { x: -46, z: -64, model: 'slender', scale: 1.1 },
  { x: -33, z: -56, model: 'slender', scale: 1.05 },
  { x: 41, z: -64, model: 'slender', scale: 1.1 },
  { x: 46, z: -61, model: 'slender', scale: 1.05 },
  { x: 46, z: -24, model: 'slender', scale: 1.05 },
  { x: 46, z: -30, model: 'slender', scale: 1.1 },
  { x: 35, z: -62, model: 'slender', scale: 1.05 },
  { x: 46, z: -39, model: 'slender', scale: 1.05 },
  // Slender conifer backdrop ring on the outer hills; spots outside the playable bounds
  // get no collider.
  { x: -74, z: -22, model: 'slender', scale: 1.0 },
  { x: -70, z: -30, model: 'slender', scale: 1.05 },
  { x: -22, z: -66, model: 'slender', scale: 1.05 },
  { x: -2, z: -80, model: 'slender', scale: 1.1 },
  { x: 12, z: -66, model: 'slender', scale: 1.0 },
  { x: 42, z: -52, model: 'slender', scale: 1.1 },
  { x: 62, z: -48, model: 'slender', scale: 1.0 },
  { x: 72, z: -28, model: 'slender', scale: 1.05 },
  { x: 76, z: -6, model: 'slender', scale: 1.0 },
  { x: 76, z: 4, model: 'slender', scale: 1.05 },
  { x: 66, z: 34, model: 'slender', scale: 1.1 },
  { x: 54, z: 48, model: 'slender', scale: 1.0 },
  { x: 40, z: 60, model: 'slender', scale: 1.05 },
  { x: 30, z: 66, model: 'slender', scale: 1.0 },
  { x: 18, z: 70, model: 'slender', scale: 1.05 },
  { x: -12, z: 70, model: 'slender', scale: 1.0 },
  { x: -22, z: 68, model: 'slender', scale: 1.05 },
  { x: -52, z: 50, model: 'slender', scale: 1.1 },
  { x: -60, z: 44, model: 'slender', scale: 1.0 },
  { x: -70, z: 24, model: 'slender', scale: 1.05 },
  { x: -74, z: 14, model: 'slender', scale: 1.0 },
  { x: -32, z: -66, model: 'slender', scale: 1.05 },
  { x: 54, z: -56, model: 'slender', scale: 1.1 },
  { x: 72, z: 20, model: 'slender', scale: 1.0 },
  { x: 48, z: 56, model: 'slender', scale: 1.05 },
  { x: -14, z: 60, model: 'slender', scale: 1.0 },
  { x: -66, z: 34, model: 'slender', scale: 1.05 },
  // Ancient tree — single landmark near the temple approach, on flat ground by the path.
  { x: 4, z: -21, model: 'ancient', scale: 1.0 },
  // Weeping willows — low wet hollows near the path, leaning toward the open ground
  // (fixed yaws). The valley has no water body yet, so these mark the dampest spots.
  { x: -12, z: 21, model: 'willow', scale: 1.0, yaw: -0.25 },
  { x: 8.5, z: 2.5, model: 'willow', scale: 1.0, yaw: 3.1 },
  { x: 18, z: 30, model: 'willow', scale: 1.0, yaw: 3.6 },
  // Cliff pines — two on the east knolls and four on cliff rims (west flank, north cliff
  // behind the temple, north-east edge), leaning downhill (fixed yaws).
  { x: 34, z: 26, model: 'cliffpine', scale: 1.0, yaw: -1.22 },
  { x: 32, z: -8, model: 'cliffpine', scale: 1.0, yaw: -1.97 },
  { x: -40, z: -59, model: 'cliffpine', scale: 1.0, yaw: -0.56 },
  { x: -43, z: -20, model: 'cliffpine', scale: 1.0, yaw: -0.77 },
  { x: -13, z: -64, model: 'cliffpine', scale: 1.0, yaw: -0.72 },
  { x: 42, z: 38, model: 'cliffpine', scale: 1.0, yaw: 2.78 },
  // Ginkgos — temple environment: two pairs on the approach and two pairs flanking the hall
  // on the plateau (formal rows, so all share scale 1.0).
  { x: 10, z: -26, model: 'ginkgo', scale: 1.0 },
  { x: -6, z: -27, model: 'ginkgo', scale: 1.0 },
  { x: 2.1, z: -39, model: 'ginkgo', scale: 1.0 },
  { x: 12.9, z: -39, model: 'ginkgo', scale: 1.0 },
  { x: -2.9, z: -49, model: 'ginkgo', scale: 1.0 },
  { x: 20.7, z: -49, model: 'ginkgo', scale: 1.0 },
  { x: -2.1, z: -58, model: 'ginkgo', scale: 1.0 },
  { x: 19.9, z: -58, model: 'ginkgo', scale: 1.0 },
  // Blossom trees — a few remarkable points: path start, junction meadow, viewpoint trail
  // edge and east side of the temple.
  { x: 5, z: 10, model: 'blossom', scale: 1.0 },
  { x: 0, z: 39, model: 'blossom', scale: 1.0 },
  { x: -16, z: 10.5, model: 'blossom', scale: 1.0 },
  { x: 27, z: -53, model: 'blossom', scale: 1.0 },
];

/**
 * Trees of the valley: the eight Blender tree models, each instanced per part (bark, leaf
 * cards, foliage cores). Trunks inside the playable area have cylinder colliders; background
 * spots outside the bounds have none. A spot whose model failed to load is skipped.
 */
export function createTrees(physics: Physics, models: WorldModels): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Trees';

  const rng = createRandom(4471);
  // Separate RNG so model tree scales and tints do not depend on the yaw sequence.
  const modelRng = createRandom(4472);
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
    const yaw = spot.yaw ?? rng.range(0, Math.PI * 2);
    const modelTree = modelTrees[spot.model];
    if (!modelTree) continue;
    // Root flare sinks slightly into the ground; size varies moderately, never stretched.
    const y = terrainHeight(spot.x, spot.z) - 0.08;
    const scale = spot.scale * modelRng.range(0.94, 1.1);
    modelSpots[spot.model].push({ x: spot.x, y, z: spot.z, yaw, scale });
    addTerrainContact(spot.x, spot.z, modelTree.colliderRadius * scale * 2.2 + 0.5);
    // Boundary walls keep the player inside the bounds: outer background conifers need no collider.
    if (isInsideBounds(spot.x, spot.z, 0)) {
      physics.addCylinder(
        spot.x,
        y + modelTree.colliderHalfHeight * scale,
        spot.z,
        modelTree.colliderRadius * scale,
        modelTree.colliderHalfHeight * scale,
      );
    }
  }

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  // One InstancedMesh per part and per tree kind (bark, leaf cards, foliage cores).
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

  return group;
}
