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
}

const BASIC_TREE_FILE = 'assets/models/basic_tree.glb';
const SPARSE_TREE_FILE = 'assets/models/sparse_tree.glb';
const SLENDER_CONIFER_FILE = 'assets/models/slender_conifer.glb';
const ANCIENT_TREE_FILE = 'assets/models/ancient_tree.glb';
const BASIC_TREE_COLLIDER = { colliderRadius: 0.55, colliderHalfHeight: 1.5 };
const SPARSE_TREE_COLLIDER = { colliderRadius: 0.5, colliderHalfHeight: 1.5 };
const SLENDER_CONIFER_COLLIDER = { colliderRadius: 0.42, colliderHalfHeight: 1.8 };
// Trunk radius 0.80 m at ground level, flared foot up to ~1.34 m: radius 1.05 m plus the
// player capsule (0.32 m) keeps the whole flared foot out of reach.
const ANCIENT_TREE_COLLIDER = { colliderRadius: 1.05, colliderHalfHeight: 1.8 };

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
  const [basicParts, sparseParts, slenderParts, ancientParts] = await Promise.all([
    loadTreeParts(loader, BASIC_TREE_FILE),
    loadTreeParts(loader, SPARSE_TREE_FILE),
    loadTreeParts(loader, SLENDER_CONIFER_FILE),
    loadTreeParts(loader, ANCIENT_TREE_FILE),
  ]);
  return {
    basicTree: basicParts ? { parts: basicParts, ...BASIC_TREE_COLLIDER } : null,
    sparseTree: sparseParts ? { parts: sparseParts, ...SPARSE_TREE_COLLIDER } : null,
    slenderConifer: slenderParts ? { parts: slenderParts, ...SLENDER_CONIFER_COLLIDER } : null,
    ancientTree: ancientParts ? { parts: ancientParts, ...ANCIENT_TREE_COLLIDER } : null,
  };
}
