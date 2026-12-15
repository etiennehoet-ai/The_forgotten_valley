import * as THREE from 'three';
import { CONFIG } from '../config';
import { createRandom } from '../utils/random';
import { pathCenterX, terrainHeight } from './terrainData';

/**
 * Stone flagstones along the main path, from the spawn meadow to the temple stairs.
 * All stones share one instanced mesh.
 */
export function createPath(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Path';

  const { flagstoneSpacing, startZ } = CONFIG.world.path;
  const endZ = CONFIG.world.temple.z + 6.7;
  const rows = Math.floor((startZ - endZ) / flagstoneSpacing) + 1;
  const stonesPerRow = 2;
  const count = rows * stonesPerRow;

  const geometry = new THREE.CylinderGeometry(0.5, 0.5, 0.12, 7);
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    flatShading: true,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = 'Flagstones';
  mesh.castShadow = false;
  mesh.receiveShadow = true;

  const rng = createRandom(7319);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let index = 0;

  for (let row = 0; row < rows; row++) {
    const z = startZ - row * flagstoneSpacing;
    const centerX = pathCenterX(z);
    for (let column = 0; column < stonesPerRow; column++) {
      const side = column === 0 ? -1 : 1;
      const x = centerX + side * 0.66 + rng.range(-0.14, 0.14);
      const stoneZ = z + rng.range(-0.12, 0.12) + (column === 0 ? 0 : flagstoneSpacing * 0.35);
      const y = terrainHeight(x, stoneZ) + 0.02;

      dummy.position.set(x, y, stoneZ);
      dummy.rotation.set(rng.range(-0.03, 0.03), rng.range(0, Math.PI * 2), rng.range(-0.03, 0.03));
      dummy.scale.set(rng.range(0.95, 1.2), rng.range(0.8, 1.05), rng.range(0.75, 0.95));
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);

      color.setHSL(rng.range(0.09, 0.13), rng.range(0.1, 0.17), rng.range(0.42, 0.55));
      mesh.setColorAt(index, color);
      index++;
    }
  }

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) {
    mesh.instanceColor.needsUpdate = true;
  }
  group.add(mesh);
  return group;
}
