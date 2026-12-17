import * as THREE from 'three';
import type { Physics } from '../physics/Physics';
import { createRandom } from '../utils/random';
import { refreshInstances } from './meshUtils';
import type { TreeModel, WorldModels } from './modelAssets';
import { terrainHeight } from './terrainData';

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
 * Trees at clearing edges, grove borders and hillsides.
 * Spots stay clear of the path, the trail, the viewpoint sight line and the temple plateau.
 */
export const TREE_SPOTS: readonly TreeSpot[] = [
  // Entrance meadow and gate framing: four basic trees, two sparse trees and two slender
  // conifers on the hillsides behind the meadow.
  { x: 7.5, z: 29, model: 'basic', scale: 0.95 },
  { x: -7, z: 21, model: 'basic', scale: 1.0 },
  { x: 6.5, z: 17, model: 'basic', scale: 0.95 },
  { x: -14, z: 38, model: 'slender', scale: 1.0 },
  { x: 12, z: 38, model: 'basic', scale: 1.0 },
  { x: -16, z: 28, model: 'sparse', scale: 0.95 },
  { x: 22, z: 22, model: 'sparse', scale: 1.05 },
  { x: -26, z: 32, model: 'slender', scale: 1.05 },
  // Mid-valley path edges and clearings: six sparse trees and five slender conifers; the spot
  // east of the path near z = -21 uses the ancient tree, a single landmark tree placed on the
  // flattest ground near the path so its roots and moss sit on the terrain.
  { x: -8, z: 8, model: 'sparse', scale: 1.0 },
  { x: 4, z: -21, model: 'ancient', scale: 1.0 },
  { x: 12, z: -14, model: 'sparse', scale: 1.0 },
  { x: 24, z: -12, model: 'slender', scale: 1.1 },
  { x: 26, z: 14, model: 'sparse', scale: 1.05 },
  { x: -24, z: 20, model: 'sparse', scale: 1.0 },
  { x: 16, z: 6, model: 'sparse', scale: 1.0 },
  { x: -32, z: -2, model: 'slender', scale: 1.0 },
  { x: -28, z: -14, model: 'slender', scale: 1.0 },
  { x: -36, z: 26, model: 'slender', scale: 1.0 },
  { x: 38, z: -2, model: 'sparse', scale: 1.0 },
  { x: -38, z: -12, model: 'slender', scale: 1.0 },
  // Viewpoint framing and hillsides: nine slender conifers for the mountain backdrop.
  { x: -30, z: -8, model: 'slender', scale: 1.0 },
  { x: -28, z: -24, model: 'slender', scale: 1.15 },
  { x: 32, z: -30, model: 'slender', scale: 1.15 },
  { x: -26, z: -38, model: 'slender', scale: 1.05 },
  { x: 40, z: -36, model: 'slender', scale: 1.0 },
  { x: -26, z: -46, model: 'slender', scale: 1.05 },
  { x: 42, z: -18, model: 'slender', scale: 1.05 },
  { x: -42, z: 4, model: 'slender', scale: 1.0 },
  { x: -14, z: -52, model: 'slender', scale: 1.0 },
  // Weeping willow: single landmark west of the path edge, leaning toward the path and slightly
  // south (fixed yaw) so its hanging curtain stays clear of the ancient tree to the north.
  { x: 5, z: -14, model: 'willow', scale: 1.0, yaw: 3.7 },
  // Cliff pines on the east hillside, leaning downhill toward the south (fixed yaws).
  { x: 34, z: 26, model: 'cliffpine', scale: 1.0, yaw: -1.22 },
  { x: 32, z: -8, model: 'cliffpine', scale: 1.0, yaw: -1.97 },
  // Golden ginkgos framing the temple approach, one on each side of the path.
  { x: 10, z: -26, model: 'ginkgo', scale: 1.0 },
  { x: -6, z: -27, model: 'ginkgo', scale: 1.0 },
  // Flowering trees in open ground, clear of the bamboo groves and other trees: one in the
  // meadow east of the path near the trail junction, one at the path start behind the spawn.
  { x: 5, z: 10, model: 'blossom', scale: 1.0 },
  { x: 0, z: 39, model: 'blossom', scale: 1.0 },
];

/**
 * Trees of the valley: the eight Blender tree models, each instanced per part (bark, leaf
 * cards, foliage cores). Trunks inside the playable area have cylinder colliders.
 * A spot whose model failed to load is skipped.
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
    // Always draw the random yaw so fixed-yaw spots do not shift the sequence of later spots.
    const randomYaw = rng.range(0, Math.PI * 2);
    const yaw = spot.yaw ?? randomYaw;
    const modelTree = modelTrees[spot.model];
    if (!modelTree) continue;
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
