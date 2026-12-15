import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { createRandom } from '../utils/random';
import { pathCenterX, TEMPLE_X, TEMPLE_Z, terrainHeight } from './terrainData';

/** Small tuft made of a few bent triangle blades. */
function createTuftGeometry(): THREE.BufferGeometry {
  const rng = createRandom(2211);
  const blades: THREE.BufferGeometry[] = [];

  for (let i = 0; i < 6; i++) {
    const height = rng.range(0.28, 0.5);
    const width = rng.range(0.05, 0.08);
    const angle = rng.range(0, Math.PI * 2);
    const bend = rng.range(0.08, 0.22);
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const px = -dz;
    const pz = dx;

    const blade = new THREE.BufferGeometry();
    blade.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          -px * width, 0, -pz * width,
          px * width, 0, pz * width,
          dx * bend, height, dz * bend,
        ],
        3,
      ),
    );
    blade.computeVertexNormals();
    blades.push(blade);
  }

  const merged = mergeGeometries(blades, false);
  for (const blade of blades) {
    blade.dispose();
  }
  if (!merged) {
    throw new Error('Unable to build grass tuft geometry');
  }
  return merged;
}

/**
 * Sparse grass tufts on the valley floor. Instanced, no shadows and no collider.
 */
export function createGrass(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Grass';

  const { tufts } = CONFIG.world.grass;
  const rng = createRandom(6421);
  const geometry = createTuftGeometry();
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, tufts);
  mesh.name = 'GrassTufts';
  mesh.castShadow = false;
  mesh.receiveShadow = false;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const { halfWidth } = CONFIG.world.path;
  let placed = 0;
  let attempts = 0;

  while (placed < tufts && attempts < tufts * 8) {
    attempts++;
    const x = rng.range(-36, 36);
    const z = rng.range(-64, 42);
    if (Math.abs(x - pathCenterX(z)) < halfWidth + 0.5) continue;
    // Keep the temple platform and stairs clear.
    if (Math.abs(x - TEMPLE_X) < 9.5 && Math.abs(z - TEMPLE_Z) < 7.5) continue;
    const y = terrainHeight(x, z);
    if (y > 10.5) continue;

    const scale = rng.range(0.8, 1.5);
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
    dummy.scale.set(scale, scale * rng.range(0.85, 1.25), scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(placed, dummy.matrix);

    color.setHSL(rng.range(0.2, 0.29), rng.range(0.35, 0.5), rng.range(0.28, 0.42));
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
