import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Merges geometry parts into one geometry and disposes the temporary parts. */
export function mergeParts(
  parts: THREE.BufferGeometry[],
  errorMessage: string,
): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const part of parts) {
    part.dispose();
  }
  if (!merged) {
    throw new Error(errorMessage);
  }
  return merged;
}

/** Marks the instance buffers as changed after filling instanced meshes. */
export function refreshInstances(...meshes: THREE.InstancedMesh[]): void {
  for (const mesh of meshes) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }
}
