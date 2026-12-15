import * as THREE from 'three';
import { CONFIG } from '../config';
import { valueNoise2D } from '../utils/math';
import { createRandom } from '../utils/random';

interface MountainRing {
  count: number;
  seed: number;
  distance: readonly [number, number];
  radius: readonly [number, number];
  height: readonly [number, number];
  material: THREE.Material;
}

/**
 * Jagged low-poly mountain: rings of vertices from the base up to a single peak.
 */
function createMountainGeometry(radius: number, height: number, seed: number): THREE.BufferGeometry {
  const sectors = 10;
  const levels = [0, 0.2, 0.42, 0.64, 0.84, 1];
  const peakX = (valueNoise2D(seed, 3.1) - 0.5) * radius * 0.3;
  const peakZ = (valueNoise2D(seed, 7.7) - 0.5) * radius * 0.3;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < levels.length; r++) {
    const t = levels[r];
    for (let s = 0; s < sectors; s++) {
      const angle = (s / sectors) * Math.PI * 2;
      const ridge =
        0.72 +
        0.5 * valueNoise2D(Math.cos(angle) * 1.6 + seed, Math.sin(angle) * 1.6 + seed * 1.7);
      const ringRadius = t === 1 ? 0 : radius * Math.pow(1 - t, 1.25) * ridge;
      const wobble =
        t === 1
          ? 0
          : (valueNoise2D(seed + r * 2.3, angle * 1.9 + seed) - 0.5) *
            height *
            0.12 *
            (1 - Math.pow(t, 4));
      positions.push(
        Math.cos(angle) * ringRadius + peakX * t,
        height * t + wobble,
        Math.sin(angle) * ringRadius + peakZ * t,
      );
    }
  }

  for (let r = 0; r < levels.length - 1; r++) {
    for (let s = 0; s < sectors; s++) {
      const a = r * sectors + s;
      const b = r * sectors + ((s + 1) % sectors);
      const c = (r + 1) * sectors + s;
      const d = (r + 1) * sectors + ((s + 1) % sectors);
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Two rings of background mountains around the valley: a closer green-grey range
 * and a farther blue range that fades into the fog.
 */
export function createMountains(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Mountains';

  const { nearCount, farCount, centerZ } = CONFIG.world.mountains;
  const nearMaterial = new THREE.MeshStandardMaterial({
    color: 0x5f8176,
    roughness: 1,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  const farMaterial = new THREE.MeshStandardMaterial({
    color: 0x93aebd,
    roughness: 1,
    flatShading: true,
    side: THREE.DoubleSide,
  });

  const rings: readonly MountainRing[] = [
    {
      count: nearCount,
      seed: 4107,
      distance: [92, 112],
      radius: [28, 42],
      height: [24, 38],
      material: nearMaterial,
    },
    {
      count: farCount,
      seed: 9203,
      distance: [150, 195],
      radius: [42, 62],
      height: [46, 74],
      material: farMaterial,
    },
  ];

  for (const ring of rings) {
    const rng = createRandom(ring.seed);
    for (let i = 0; i < ring.count; i++) {
      const angle = (i / ring.count) * Math.PI * 2 + rng.range(-0.12, 0.12);
      const distance = rng.range(ring.distance[0], ring.distance[1]);
      const radius = rng.range(ring.radius[0], ring.radius[1]);
      const height = rng.range(ring.height[0], ring.height[1]);
      const geometry = createMountainGeometry(radius, height, ring.seed + i * 17.3);
      const mesh = new THREE.Mesh(geometry, ring.material);
      mesh.position.set(Math.cos(angle) * distance, -4, centerZ + Math.sin(angle) * distance);
      mesh.rotation.y = rng.range(0, Math.PI * 2);
      mesh.name = 'Mountain';
      group.add(mesh);
    }
  }

  return group;
}
