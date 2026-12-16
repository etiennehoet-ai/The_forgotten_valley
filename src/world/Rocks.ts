import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Physics } from '../physics/Physics';
import { valueNoise2D } from '../utils/math';
import { createRandom } from '../utils/random';
import {
  distanceToTemple,
  distanceToTrail,
  distanceToViewpoint,
  isInsideBounds,
  pathCenterX,
  TEMPLE_X,
  TEMPLE_Z,
  terrainHeight,
} from './terrainData';

interface RockVariant {
  geometry: THREE.BufferGeometry;
  points: Float32Array;
}

interface RockSpec {
  x: number;
  z: number;
  variant: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  yaw: number;
  collider: boolean;
  materialIndex: number;
}

const NEAR_PATH_ROCKS: ReadonlyArray<{ z: number; side: 1 | -1; scale: number }> = [
  { z: 18, side: 1, scale: 1.15 },
  { z: 7, side: -1, scale: 0.95 },
  { z: -8, side: 1, scale: 1.3 },
  { z: -21, side: -1, scale: 1.0 },
  { z: -35, side: 1, scale: 1.35 },
  { z: -16, side: 1, scale: 0.55 },
  { z: 28, side: -1, scale: 0.5 },
  { z: -2, side: -1, scale: 0.6 },
];

function createRockVariant(seed: number): RockVariant {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const position = geometry.attributes.position;

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const n1 = valueNoise2D(x * 1.6 + seed, z * 1.6 + y * 0.9 + seed * 0.7);
    const n2 = valueNoise2D(y * 2.3 - seed, x * 2.3 + z * 1.1 + seed);
    const factor = 0.78 + 0.34 * n1 + 0.16 * n2;
    position.setXYZ(i, x * factor, y * factor * 0.82, z * factor);
  }

  geometry.computeVertexNormals();
  const points = new Float32Array(geometry.attributes.position.array);
  return { geometry, points };
}

/** Height difference around a rock footprint, used to avoid steep slopes where rocks look like they float. */
function heightRange(x: number, z: number, radius: number): number {
  let min = terrainHeight(x, z);
  let max = min;
  for (const [offsetX, offsetZ] of [[radius, 0], [-radius, 0], [0, radius], [0, -radius]]) {
    const h = terrainHeight(x + offsetX, z + offsetZ);
    min = Math.min(min, h);
    max = Math.max(max, h);
  }
  return max - min;
}

function buildSpecs(): RockSpec[] {
  const rng = createRandom(9151);
  const { halfWidth } = CONFIG.world.path;
  const { count } = CONFIG.world.rocks;
  const { maxZ } = CONFIG.world.bounds;
  const specs: RockSpec[] = [];

  const add = (x: number, z: number, scale: number, collider: boolean): void => {
    specs.push({
      x,
      z,
      variant: rng.int(0, 2),
      scaleX: scale * rng.range(0.85, 1.25),
      scaleY: scale * rng.range(0.6, 0.9),
      scaleZ: scale * rng.range(0.85, 1.25),
      yaw: rng.range(0, Math.PI * 2),
      collider,
      materialIndex: rng.int(0, 1),
    });
  };

  // Boulders and small stones along the path edges.
  for (const rock of NEAR_PATH_ROCKS) {
    const offset = halfWidth + rng.range(2.2, 3.4) + rock.scale * 0.5;
    add(pathCenterX(rock.z) + rock.side * offset, rock.z, rock.scale, rock.scale >= 0.75);
  }

  // Boulders framing the temple plateau, away from the stairs side (+z).
  for (const angle of [0.45, 2.35, 3.75, 5.55]) {
    const radius = rng.range(17.5, 19.5);
    const x = TEMPLE_X + Math.cos(angle) * radius;
    const z = TEMPLE_Z + Math.sin(angle) * radius;
    const scale = rng.range(1.0, 1.7);
    if (!isInsideBounds(x, z, 2)) continue;
    if (heightRange(x, z, 1.4 * scale) > 2.0 * scale) continue;
    add(x, z, scale, true);
  }

  // Larger boulders scattered on the hillsides.
  let attempts = 0;
  while (specs.length < count && attempts < 200) {
    attempts++;
    const z = rng.range(-60, maxZ - 8);
    const side = rng.next() < 0.5 ? -1 : 1;
    const x = pathCenterX(z) + side * rng.range(12, 25);
    if (!isInsideBounds(x, z, 3)) continue;
    if (distanceToTemple(x, z) < 18) continue;
    if (distanceToTrail(x, z) < 2.5) continue;
    if (distanceToViewpoint(x, z) < 4.5) continue;
    const scale = rng.range(1.0, 2.1);
    if (heightRange(x, z, 1.3 * scale) > 2.0 * scale) continue;
    add(x, z, scale, true);
  }

  return specs;
}

/** Scales and rotates rock points around y so the convex collider matches the mesh. */
function transformPoints(
  source: Float32Array,
  scaleX: number,
  scaleY: number,
  scaleZ: number,
  yaw: number,
): Float32Array {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const result = new Float32Array(source.length);
  for (let i = 0; i < source.length; i += 3) {
    const x = source[i] * scaleX;
    const y = source[i + 1] * scaleY;
    const z = source[i + 2] * scaleZ;
    result[i] = x * cos + z * sin;
    result[i + 1] = y;
    result[i + 2] = -x * sin + z * cos;
  }
  return result;
}

export function createRocks(physics: Physics): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Rocks';

  const variants = [createRockVariant(1.7), createRockVariant(5.3), createRockVariant(9.1)];
  const materials = [
    new THREE.MeshStandardMaterial({ color: 0x8a877d, roughness: 0.95, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x79766c, roughness: 0.95, flatShading: true }),
  ];

  for (const spec of buildSpecs()) {
    const variant = variants[spec.variant];
    const mesh = new THREE.Mesh(variant.geometry, materials[spec.materialIndex]);
    const y = terrainHeight(spec.x, spec.z) + spec.scaleY * 0.2;
    mesh.position.set(spec.x, y, spec.z);
    mesh.rotation.y = spec.yaw;
    mesh.scale.set(spec.scaleX, spec.scaleY, spec.scaleZ);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'Rock';
    group.add(mesh);

    if (spec.collider) {
      const points = transformPoints(variant.points, spec.scaleX, spec.scaleY, spec.scaleZ, spec.yaw);
      physics.addConvexHull(
        points,
        spec.x,
        y,
        spec.z,
        Math.max(spec.scaleX, spec.scaleY, spec.scaleZ),
      );
    }
  }

  return group;
}
