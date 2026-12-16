import * as THREE from 'three';
import { CONFIG } from '../config';
import { smoothstep, valueNoise2D } from '../utils/math';
import { createRandom } from '../utils/random';
import { mergeParts, refreshInstances } from './meshUtils';
import {
  distanceToPath,
  distanceToTrail,
  distanceToViewpoint,
  TEMPLE_X,
  TEMPLE_Z,
  terrainHeight,
} from './terrainData';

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

  return mergeParts(blades, 'Unable to build grass tuft geometry');
}

/**
 * Grass tufts in patches: dense meadows, thin areas, a fringe along the path
 * and shorter growth on the darker forest floor. Instanced, no shadows and no collider.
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

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const { halfWidth } = CONFIG.world.path;
  const { halfWidth: trailHalfWidth } = CONFIG.world.trail;
  const { radius: viewpointRadius } = CONFIG.world.viewpoint;
  const { halfX, minZ, maxZ } = CONFIG.world.bounds;
  let placed = 0;
  let attempts = 0;

  while (placed < tufts && attempts < tufts * 14) {
    attempts++;
    // Keep grass away from the steep outer slopes.
    const x = rng.range(-(halfX - 12), halfX - 12);
    const z = rng.range(minZ + 4, maxZ - 4);
    const pathDistance = distanceToPath(x, z);
    if (pathDistance < halfWidth + 0.4) continue;
    if (distanceToTrail(x, z) < trailHalfWidth + 0.5) continue;
    if (distanceToViewpoint(x, z) < viewpointRadius + 0.6) continue;
    // Keep the temple platform and stairs clear.
    if (Math.abs(x - TEMPLE_X) < 9.5 && Math.abs(z - TEMPLE_Z) < 7.5) continue;
    const y = terrainHeight(x, z);
    if (y > 11.5) continue;

    // Patchy meadows: dense patches, thin areas, and a fringe along the path.
    const patch = valueNoise2D(x * 0.085 + 7.7, z * 0.085 - 3.4);
    const nearPath = 1 - smoothstep(halfWidth + 0.5, halfWidth + 5, pathDistance);
    const forest = smoothstep(0.5, 0.8, valueNoise2D(x * 0.045 + 11.3, z * 0.045 + 4.7));
    const accept = Math.max(smoothstep(0.42, 0.68, patch), nearPath * 0.55) * (1 - forest * 0.5);
    if (rng.next() > accept) continue;

    const tall = smoothstep(0.5, 0.8, patch);
    const scale = rng.range(0.75, 1.25) * (0.85 + 0.55 * tall);
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
    dummy.scale.set(scale, scale * rng.range(0.85, 1.25), scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(placed, dummy.matrix);

    const dry = valueNoise2D(x * 0.2 - 6.1, z * 0.2 + 2.4);
    if (dry > 0.62) {
      color.setHSL(rng.range(0.14, 0.2), rng.range(0.32, 0.45), rng.range(0.36, 0.48));
    } else {
      color.setHSL(rng.range(0.2, 0.29), rng.range(0.35, 0.5), rng.range(0.28, 0.42));
    }
    mesh.setColorAt(placed, color);
    placed++;
  }

  mesh.count = placed;
  refreshInstances(mesh);
  group.add(mesh);
  return group;
}
