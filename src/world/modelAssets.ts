import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** One drawable part of a loaded model (geometry + material), ready for instancing. */
export interface TreeModelPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** Inner foliage cores skip the shadow pass so light reaches the crown interior. */
  castShadow: boolean;
}

/** A tree model loaded from a GLB file, with the trunk collider size at scale 1. */
export interface TreeModel {
  parts: TreeModelPart[];
  colliderRadius: number;
  colliderHalfHeight: number;
}

/** Models loaded at boot. A missing or invalid file falls back to null (procedural trees). */
export interface WorldModels {
  basicTree: TreeModel | null;
  sparseTree: TreeModel | null;
  slenderConifer: TreeModel | null;
  ancientTree: TreeModel | null;
  weepingWillow: TreeModel | null;
  cliffPine: TreeModel | null;
  ginkgoTree: TreeModel | null;
  blossomTree: TreeModel | null;
}

type TreeModelFile = {
  file: string;
  colliderRadius: number;
  colliderHalfHeight: number;
};

const TREE_MODELS: Record<keyof WorldModels, TreeModelFile> = {
  basicTree: { file: 'assets/models/basic_tree.glb', colliderRadius: 0.55, colliderHalfHeight: 1.5 },
  sparseTree: { file: 'assets/models/sparse_tree.glb', colliderRadius: 0.5, colliderHalfHeight: 1.5 },
  slenderConifer: {
    file: 'assets/models/slender_conifer.glb',
    colliderRadius: 0.42,
    colliderHalfHeight: 1.8,
  },
  // Trunk radius 0.80 m at ground level, flared foot up to ~1.34 m: radius 1.05 m plus the
  // player capsule (0.32 m) keeps the whole flared foot out of reach.
  ancientTree: { file: 'assets/models/ancient_tree.glb', colliderRadius: 1.05, colliderHalfHeight: 1.8 },
  // Flared foot up to ~0.88 m (roots lie flat on the ground); the leaning trunk is left free above.
  weepingWillow: {
    file: 'assets/models/weeping_willow.glb',
    colliderRadius: 0.85,
    colliderHalfHeight: 1.6,
  },
  // Flared foot up to ~0.76 m; the leaning trunk is left free above.
  cliffPine: { file: 'assets/models/cliff_pine.glb', colliderRadius: 0.85, colliderHalfHeight: 1.5 },
  // Trunk radius 0.44 m, flared foot up to ~0.62 m.
  ginkgoTree: { file: 'assets/models/ginkgo.glb', colliderRadius: 0.6, colliderHalfHeight: 2.0 },
  // Trunk radius 0.36 m, flared foot up to ~0.50 m.
  blossomTree: { file: 'assets/models/blossom_tree.glb', colliderRadius: 0.55, colliderHalfHeight: 1.4 },
};

/** Loads the mesh parts of a GLB tree (double-sided mask and alpha cutoff come from the file). */
async function loadTreeParts(loader: GLTFLoader, file: string): Promise<TreeModelPart[] | null> {
  try {
    const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}${file}`);
    gltf.scene.updateMatrixWorld(true);
    const parts: TreeModelPart[] = [];

    gltf.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const geometry = object.geometry.clone();
      geometry.applyMatrix4(object.matrixWorld);
      const material = Array.isArray(object.material) ? object.material[0] : object.material;
      if (material instanceof THREE.MeshStandardMaterial && material.map) {
        // Sharper textures at grazing angles (leaf cards in particular).
        material.map.anisotropy = 4;
      }
      parts.push({ geometry, material, castShadow: material.name !== 'FoliageCore' });
    });

    if (parts.length === 0) {
      console.warn(`[models] ${file} contains no mesh, using procedural trees instead.`);
      return null;
    }
    return parts;
  } catch (error) {
    console.warn(`[models] Unable to load ${file}, using procedural trees instead.`, error);
    return null;
  }
}

/** Loads the Blender-made tree models. Never throws: a failed model falls back to null. */
export async function loadWorldModels(): Promise<WorldModels> {
  const loader = new GLTFLoader();
  const keys = Object.keys(TREE_MODELS) as (keyof WorldModels)[];
  const loaded = await Promise.all(keys.map((key) => loadTreeParts(loader, TREE_MODELS[key].file)));
  const models = {} as WorldModels;
  keys.forEach((key, index) => {
    const parts = loaded[index];
    const { colliderRadius, colliderHalfHeight } = TREE_MODELS[key];
    models[key] = parts ? { parts, colliderRadius, colliderHalfHeight } : null;
  });
  return models;
}
