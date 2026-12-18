import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import type { Physics } from '../physics/Physics';
import { valueNoise2D } from '../utils/math';
import { createRandom } from '../utils/random';
import { refreshInstances } from './meshUtils';
import { attachRockMaterial } from './rockMaterial';
import { addTerrainContact } from './terrainMask';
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
  tint: THREE.Color;
}

interface RockPlane {
  x: number;
  y: number;
  z: number;
  d: number;
}

interface RockShape {
  seed: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  bandFrequency: number;
  bandStrength: number;
  planes: readonly RockPlane[];
}

/** Rocky outcrops placed on the hillside knolls, each made of a main boulder and smaller members. */
export const OUTCROPS: ReadonlyArray<{ x: number; z: number; scale: number }> = [
  { x: -37, z: -23, scale: 2.0 },
  { x: 33, z: -34, scale: 1.9 },
  { x: 23, z: -9, scale: 1.6 },
  { x: 27, z: 25, scale: 1.7 },
  { x: -37, z: 2, scale: 1.9 },
  { x: 12, z: 30, scale: 1.4 },
  { x: -38, z: 22, scale: 1.6 },
];

const NEAR_PATH_ROCKS: ReadonlyArray<{ z: number; side: 1 | -1; scale: number }> = [
  { z: 18, side: 1, scale: 1.15 },
  { z: 7, side: -1, scale: 0.95 },
  { z: -8, side: 1, scale: 1.3 },
  { z: -21, side: -1, scale: 1.0 },
  { z: -35, side: 1, scale: 1.35 },
  { z: -16, side: 1, scale: 0.55 },
  { z: 28, side: -1, scale: 0.5 },
  { z: -2, side: -1, scale: 0.6 },
  { z: 34, side: 1, scale: 0.7 },
  { z: 12, side: -1, scale: 0.8 },
  { z: -28, side: 1, scale: 0.9 },
  { z: -42, side: -1, scale: 0.75 },
];

/** Subtle per-rock tints (linear multipliers) over the shared rock texture. */
const ROCK_TINTS: readonly (readonly [number, number, number])[] = [
  [1.0, 0.98, 0.94],
  [0.92, 0.94, 0.97],
  [0.9, 0.96, 0.86],
];

/** Builds one rock shape: a lumpy base, height bands and cutting planes for broken faces. */
function createRockShape(
  seed: number,
  scaleX: number,
  scaleY: number,
  scaleZ: number,
  planeCount: number,
): RockShape {
  const rng = createRandom(Math.round(seed * 100));
  const planes: RockPlane[] = [];
  for (let i = 0; i < planeCount; i++) {
    // Mostly sideways and diagonal cuts, so the rock keeps a flat base and broken sides.
    const angle = rng.range(0, Math.PI * 2);
    const tilt = rng.range(-0.55, 0.55);
    const length = Math.hypot(1, tilt);
    planes.push({
      x: Math.cos(angle) / length,
      y: tilt / length,
      z: Math.sin(angle) / length,
      d: rng.range(0.62, 0.86),
    });
  }
  return {
    seed,
    scaleX,
    scaleY,
    scaleZ,
    bandFrequency: rng.range(5.5, 8.5),
    bandStrength: rng.range(0.03, 0.07),
    planes,
  };
}

/** Five silhouettes: rounded boulder, blocky mass, flat slab, tall rock and angular chunk. */
const ROCK_SHAPES: readonly RockShape[] = [
  createRockShape(1.7, 1.0, 0.85, 1.0, 5),
  createRockShape(5.3, 1.05, 0.8, 0.95, 7),
  createRockShape(9.1, 1.15, 0.5, 1.0, 5),
  createRockShape(13.4, 0.8, 1.2, 0.85, 6),
  createRockShape(17.9, 0.95, 0.9, 1.05, 6),
];

/** Deforms a point of the unit sphere into the rock shape. */
function shapeRockPoint(x: number, y: number, z: number, shape: RockShape): [number, number, number] {
  const { seed } = shape;
  const n1 = valueNoise2D(x * 1.6 + seed, z * 1.6 + y * 0.9 + seed * 0.7);
  const n2 = valueNoise2D(y * 2.3 - seed, x * 2.3 + z * 1.1 + seed);
  const n3 = valueNoise2D(x * 4.1 + z * 2.7 + seed * 1.3, y * 4.1 - seed * 0.5);
  const factor = 0.8 + 0.28 * n1 + 0.14 * n2 + 0.06 * (n3 - 0.5);
  let px = x * factor * shape.scaleX;
  let py = y * factor * shape.scaleY;
  let pz = z * factor * shape.scaleZ;

  // Sedimentary bands: slight ledges along the height.
  const band = 1 + shape.bandStrength * Math.sin(py * shape.bandFrequency + seed);
  px *= band;
  pz *= band;

  // Broken faces: points beyond a cutting plane are pushed back onto it.
  for (const plane of shape.planes) {
    const over = px * plane.x + py * plane.y + pz * plane.z - plane.d;
    if (over > 0) {
      px -= plane.x * over;
      py -= plane.y * over;
      pz -= plane.z * over;
    }
  }

  // Flat bottom: the rock sits in the ground without a round belly.
  if (py < -0.5) py = -0.5 + (py + 0.5) * 0.2;

  return [px, py, pz];
}

/** Moves every vertex of a sphere geometry onto the rock shape and returns its positions. */
function deformRockGeometry(geometry: THREE.BufferGeometry, shape: RockShape): Float32Array {
  const position = geometry.attributes.position;
  const points = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = shapeRockPoint(position.getX(i), position.getY(i), position.getZ(i), shape);
    position.setXYZ(i, x, y, z);
    points[i * 3] = x;
    points[i * 3 + 1] = y;
    points[i * 3 + 2] = z;
  }
  return points;
}

function createRockVariant(shape: RockShape): RockVariant {
  const geometry = new THREE.IcosahedronGeometry(1, 3);
  deformRockGeometry(geometry, shape);
  // Smooth normals on rounded faces, sharp edges where the cutting planes meet.
  toCreasedNormals(geometry, 0.6);

  // Coarse copy for the convex collider: same shape, far fewer points.
  const colliderGeometry = new THREE.IcosahedronGeometry(1, 1);
  const points = deformRockGeometry(colliderGeometry, shape);
  colliderGeometry.dispose();
  return { geometry, points };
}

/** Small stone shape: a lightly deformed icosphere with soft edges. */
function createPebbleGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const factor = 0.82 + 0.3 * valueNoise2D(x * 2.1 + 4.4, z * 2.1 + y * 1.3);
    position.setXYZ(i, x * factor, y * factor * 0.8, z * factor);
  }
  toCreasedNormals(geometry, 0.9);
  return geometry;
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
    const variant = rng.int(0, ROCK_SHAPES.length - 1);
    const scaleX = scale * rng.range(0.85, 1.25);
    const scaleY = scale * rng.range(0.6, 0.9);
    const scaleZ = scale * rng.range(0.85, 1.25);
    const yaw = rng.range(0, Math.PI * 2);
    const palette = ROCK_TINTS[rng.int(0, ROCK_TINTS.length - 1)];
    // Brightness follows the yaw so the random sequence, and so the layout, stays unchanged.
    const brightness = 0.9 + (yaw / (Math.PI * 2)) * 0.18;
    specs.push({
      x,
      z,
      variant,
      scaleX,
      scaleY,
      scaleZ,
      yaw,
      collider,
      tint: new THREE.Color(palette[0] * brightness, palette[1] * brightness, palette[2] * brightness),
    });
  };

  const isRockSite = (
    x: number,
    z: number,
    margin: number,
    trailGap: number,
    viewGap: number,
  ): boolean =>
    isInsideBounds(x, z, margin) &&
    distanceToTemple(x, z) >= 18 &&
    distanceToTrail(x, z) >= trailGap &&
    distanceToViewpoint(x, z) >= viewGap;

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

  // Rocky outcrops on the hillside knolls.
  for (const outcrop of OUTCROPS) {
    if (!isRockSite(outcrop.x, outcrop.z, 3, 3, 5)) continue;
    if (heightRange(outcrop.x, outcrop.z, 1.6 * outcrop.scale) > 1.8 * outcrop.scale) continue;

    add(outcrop.x, outcrop.z, outcrop.scale, true);
    const memberCount = rng.int(3, 4);
    for (let i = 1; i < memberCount; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const distance = rng.range(1.1, 1.9) * outcrop.scale;
      const x = outcrop.x + Math.cos(angle) * distance;
      const z = outcrop.z + Math.sin(angle) * distance;
      if (!isRockSite(x, z, 2, 2.5, 4.5)) continue;
      const scale = rng.range(0.45, 0.9) * outcrop.scale;
      if (heightRange(x, z, 1.2 * scale) > 2.0 * scale) continue;
      add(x, z, scale, scale >= 0.85);
    }
  }

  // Larger boulders scattered on the hillsides.
  let attempts = 0;
  while (specs.length < count && attempts < 600) {
    attempts++;
    const z = rng.range(-60, maxZ - 8);
    const side = rng.next() < 0.5 ? -1 : 1;
    const x = pathCenterX(z) + side * rng.range(12, 25);
    if (!isRockSite(x, z, 3, 2.5, 4.5)) continue;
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

  const variants = ROCK_SHAPES.map(createRockVariant);
  // Plain material shown until the rock textures finish loading (see rockMaterial.ts).
  const fallbackMaterial = new THREE.MeshStandardMaterial({ color: 0x8a877d, roughness: 0.95 });
  const rockTint = { value: new THREE.Color(1, 1, 1) };
  const specs = buildSpecs();
  const rockMeshes: THREE.Mesh[] = [];

  // Small stones scattered around rock bases.
  const pebbleGeometry = createPebbleGeometry();
  const pebbleMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
  });
  const maxPebbles = specs.length * 5;
  const pebbles = new THREE.InstancedMesh(pebbleGeometry, pebbleMaterial, maxPebbles);
  pebbles.name = 'RockPebbles';
  pebbles.receiveShadow = true;

  const pebbleRng = createRandom(3391);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let pebbleIndex = 0;
  const addPebble = (x: number, z: number, size: number): void => {
    if (pebbleIndex >= maxPebbles || !isInsideBounds(x, z, 1)) return;
    const scaleX = size * pebbleRng.range(0.8, 1.25);
    const scaleY = size * pebbleRng.range(0.55, 0.85);
    const scaleZ = size * pebbleRng.range(0.8, 1.25);
    dummy.position.set(x, terrainHeight(x, z) + scaleY * 0.3, z);
    dummy.rotation.set(
      pebbleRng.range(-0.2, 0.2),
      pebbleRng.range(0, Math.PI * 2),
      pebbleRng.range(-0.2, 0.2),
    );
    dummy.scale.set(scaleX, scaleY, scaleZ);
    dummy.updateMatrix();
    pebbles.setMatrixAt(pebbleIndex, dummy.matrix);
    color.setHSL(pebbleRng.range(0.08, 0.14), pebbleRng.range(0.04, 0.1), pebbleRng.range(0.34, 0.52));
    pebbles.setColorAt(pebbleIndex, color);
    pebbleIndex++;
  };

  for (const spec of specs) {
    const variant = variants[spec.variant];
    const mesh = new THREE.Mesh(variant.geometry, fallbackMaterial);
    const range = heightRange(spec.x, spec.z, spec.scaleX * 0.8);
    const sink = Math.min(spec.scaleY * 0.2, range * 0.35);
    const y = terrainHeight(spec.x, spec.z) + spec.scaleY * 0.2 - sink;
    mesh.position.set(spec.x, y, spec.z);
    mesh.rotation.y = spec.yaw;
    mesh.scale.set(spec.scaleX, spec.scaleY, spec.scaleZ);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'Rock';
    // The material is shared: each rock sets its own tint just before it is drawn.
    mesh.onBeforeRender = () => {
      rockTint.value.copy(spec.tint);
    };
    addTerrainContact(spec.x, spec.z, Math.max(spec.scaleX, spec.scaleZ) * 1.25 + 0.3);
    group.add(mesh);
    rockMeshes.push(mesh);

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

    // A few small stones around the rock base.
    const pebbleCount = pebbleRng.int(3, 5);
    for (let i = 0; i < pebbleCount; i++) {
      const angle = pebbleRng.range(0, Math.PI * 2);
      const distance = spec.scaleX * pebbleRng.range(0.75, 1.45);
      addPebble(
        spec.x + Math.cos(angle) * distance,
        spec.z + Math.sin(angle) * distance,
        pebbleRng.range(0.12, 0.3),
      );
    }
  }

  pebbles.count = pebbleIndex;
  refreshInstances(pebbles);
  group.add(pebbles);

  attachRockMaterial(rockMeshes, fallbackMaterial, rockTint);
  return group;
}
