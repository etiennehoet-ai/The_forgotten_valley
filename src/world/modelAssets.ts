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
  roundTree: TreeModel | null;
}

const ROUND_TREE_FILE = 'assets/models/tree_round_a.glb';
const ROUND_TREE_COLLIDER = { colliderRadius: 0.55, colliderHalfHeight: 1.5 };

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
  const parts = await loadTreeParts(new GLTFLoader(), ROUND_TREE_FILE);
  return { roundTree: parts ? { parts, ...ROUND_TREE_COLLIDER } : null };
}
