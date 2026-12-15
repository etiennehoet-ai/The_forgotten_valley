import * as THREE from 'three';
import { CONFIG } from '../config';
import { createRandom } from '../utils/random';
import { pathCenterX, TEMPLE_X, TEMPLE_Z, terrainHeight } from './terrainData';

/**
 * Low bush clumps along the path edges and around the temple plateau.
 * Instanced, no physics collider.
 */
export function createBushes(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Bushes';

  const rng = createRandom(8123);
  const { count } = CONFIG.world.bushes;
  const { halfWidth } = CONFIG.world.path;
  const { halfX } = CONFIG.world.bounds;

  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    flatShading: true,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = 'BushClumps';
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let placed = 0;
  let attempts = 0;

  while (placed < count && attempts < count * 30) {
    attempts++;
    let x: number;
    let z: number;

    if (rng.next() < 0.72) {
      z = rng.range(-44, 40);
      const side = rng.next() < 0.5 ? -1 : 1;
      x = pathCenterX(z) + side * (halfWidth + rng.range(1.8, 8.5));
    } else {
      const angle = rng.range(0, Math.PI * 2);
      // Keep the stairs approach clear of bushes.
      if (Math.abs(angle - Math.PI / 2) < 0.45) continue;
      const radius = rng.range(16.5, 20);
      x = TEMPLE_X + Math.cos(angle) * radius;
      z = TEMPLE_Z + Math.sin(angle) * radius;
    }

    if (Math.abs(x) > halfX - 2) continue;
    const y = terrainHeight(x, z);
    if (y > 11) continue;

    const scaleX = rng.range(0.45, 0.9);
    const scaleY = rng.range(0.35, 0.6);
    const scaleZ = rng.range(0.45, 0.9);

    dummy.position.set(x, y + scaleY * 0.55, z);
    dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
    dummy.scale.set(scaleX, scaleY, scaleZ);
    dummy.updateMatrix();
    mesh.setMatrixAt(placed, dummy.matrix);

    color.setHSL(rng.range(0.23, 0.31), rng.range(0.38, 0.52), rng.range(0.22, 0.31));
    mesh.setColorAt(placed, color);
    placed++;
  }

  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) {
    mesh.instanceColor.needsUpdate = true;
  }
  group.add(mesh);
  return group;
}
