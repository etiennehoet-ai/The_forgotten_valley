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
  distanceToPath,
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

/** Pushes a point back onto the cutting planes so the rock gets flat broken faces. */
function cutByPlanes(
  x: number,
  y: number,
  z: number,
  planes: readonly RockPlane[],
): [number, number, number] {
  for (const plane of planes) {
    const over = x * plane.x + y * plane.y + z * plane.z - plane.d;
    if (over > 0) {
      x -= plane.x * over;
      y -= plane.y * over;
      z -= plane.z * over;
    }
  }
  return [x, y, z];
}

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
  [px, py, pz] = cutByPlanes(px, py, pz, shape.planes);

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

interface PebbleShape {
  seed: number;
  /** Vertical squash of the stone. */
  flatten: number;
  planes: readonly RockPlane[];
}

/** Builds a pebble shape and normalizes its cutting planes, so the data stays simple to edit. */
function pebbleShape(seed: number, flatten: number, planes: readonly RockPlane[]): PebbleShape {
  return {
    seed,
    flatten,
    planes: planes.map((plane) => {
      const length = Math.hypot(plane.x, plane.y, plane.z);
      return { x: plane.x / length, y: plane.y / length, z: plane.z / length, d: plane.d };
    }),
  };
}

/** Three small stone silhouettes: rounded river stone, flat slab and angular chunk. */
const PEBBLE_SHAPES: readonly PebbleShape[] = [
  pebbleShape(4.4, 0.72, []),
  pebbleShape(11.2, 0.48, [
    { x: 0.12, y: 0.98, z: 0.15, d: 0.52 },
    { x: -0.2, y: -0.95, z: 0.24, d: 0.5 },
  ]),
  pebbleShape(23.7, 0.86, [
    { x: 0.66, y: 0.3, z: 0.69, d: 0.6 },
    { x: -0.58, y: 0.38, z: 0.72, d: 0.58 },
    { x: 0.18, y: -0.48, z: -0.86, d: 0.62 },
  ]),
];

/** Small stone shape: a lumpy base, optional flat cuts and soft edges. */
function createPebbleGeometry(shape: PebbleShape): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    let x = position.getX(i);
    let y = position.getY(i);
    let z = position.getZ(i);
    const factor =
      0.82 + 0.3 * valueNoise2D(x * 2.1 + shape.seed, z * 2.1 + y * 1.3 + shape.seed * 0.5);
    x *= factor;
    y *= factor * shape.flatten;
    z *= factor;
    [x, y, z] = cutByPlanes(x, y, z, shape.planes);
    position.setXYZ(i, x, y, z);
  }
  toCreasedNormals(geometry, 0.75);
  return geometry;
}

const TERRAIN_NORMAL_STEP = 0.25;
const UP = new THREE.Vector3(0, 1, 0);

/** Terrain normal from height samples, used to seat pebbles on slopes. */
function terrainNormal(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  const dx = terrainHeight(x + TERRAIN_NORMAL_STEP, z) - terrainHeight(x - TERRAIN_NORMAL_STEP, z);
  const dz = terrainHeight(x, z + TERRAIN_NORMAL_STEP) - terrainHeight(x, z - TERRAIN_NORMAL_STEP);
  return out.set(-dx, 2 * TERRAIN_NORMAL_STEP, -dz).normalize();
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

  // Small stones around rock bases: clusters of touching stones plus a few isolated ones.
  const pebblePlacements: { matrix: THREE.Matrix4; color: THREE.Color }[][] = PEBBLE_SHAPES.map(
    () => [],
  );
  const pebbleRng = createRandom(3391);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const normal = new THREE.Vector3();
  const yawQuat = new THREE.Quaternion();
  const tiltQuat = new THREE.Quaternion();
  const tiltEuler = new THREE.Euler();
  const { halfWidth } = CONFIG.world.path;
  const trailHalfWidth = CONFIG.world.trail.halfWidth;

  const addPebble = (x: number, z: number, size: number): void => {
    if (!isInsideBounds(x, z, 1)) return;
    // Keep stones off the flagstones and the trail.
    if (distanceToPath(x, z) < halfWidth + 0.15) return;
    if (distanceToTrail(x, z) < trailHalfWidth + 0.15) return;
    const shape = pebbleRng.int(0, PEBBLE_SHAPES.length - 1);
    const scaleX = size * pebbleRng.range(0.85, 1.3);
    const scaleY = size * pebbleRng.range(0.5, 0.8);
    const scaleZ = size * pebbleRng.range(0.85, 1.3);
    // Seat the stone on the slope: align its up axis with the terrain normal, then yaw and tilt a little.
    terrainNormal(x, z, normal);
    dummy.quaternion.setFromUnitVectors(UP, normal);
    yawQuat.setFromAxisAngle(UP, pebbleRng.range(0, Math.PI * 2));
    dummy.quaternion.multiply(yawQuat);
    tiltEuler.set(pebbleRng.range(-0.16, 0.16), 0, pebbleRng.range(-0.16, 0.16));
    tiltQuat.setFromEuler(tiltEuler);
    dummy.quaternion.multiply(tiltQuat);
    // Some stones sit half buried, others show more of their top.
    dummy.position.set(x, terrainHeight(x, z) + scaleY * pebbleRng.range(-0.05, 0.3), z);
    dummy.scale.set(scaleX, scaleY, scaleZ);
    dummy.updateMatrix();
    // Warm gray, brown and olive stones; about one in five is mossy.
    if (pebbleRng.next() < 0.2) {
      color.setHSL(pebbleRng.range(0.2, 0.28), pebbleRng.range(0.25, 0.4), pebbleRng.range(0.4, 0.58));
    } else {
      color.setHSL(pebbleRng.range(0.07, 0.14), pebbleRng.range(0.08, 0.22), pebbleRng.range(0.5, 0.82));
    }
    pebblePlacements[shape].push({ matrix: dummy.matrix.clone(), color: color.clone() });
    addTerrainContact(x, z, size * 1.4 + 0.14);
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

    // Small stones around the rock base: one or two clusters, plus a few isolated ones.
    const baseRadius = Math.max(spec.scaleX, spec.scaleZ);
    const clusterCount = pebbleRng.int(1, 2);
    for (let cluster = 0; cluster < clusterCount; cluster++) {
      const angle = pebbleRng.range(0, Math.PI * 2);
      const distance = baseRadius * pebbleRng.range(0.85, 1.35) + 0.1;
      const cx = spec.x + Math.cos(angle) * distance;
      const cz = spec.z + Math.sin(angle) * distance;
      const members = pebbleRng.int(2, 4);
      for (let i = 0; i < members; i++) {
        const spread = i === 0 ? 0 : pebbleRng.range(0.12, 0.42);
        const memberAngle = pebbleRng.range(0, Math.PI * 2);
        const size = i === 0 ? pebbleRng.range(0.16, 0.32) : pebbleRng.range(0.08, 0.22);
        addPebble(cx + Math.cos(memberAngle) * spread, cz + Math.sin(memberAngle) * spread, size);
      }
    }
    const isolated = pebbleRng.int(0, 2);
    for (let i = 0; i < isolated; i++) {
      const angle = pebbleRng.range(0, Math.PI * 2);
      const distance = baseRadius * pebbleRng.range(0.8, 1.5);
      addPebble(
        spec.x + Math.cos(angle) * distance,
        spec.z + Math.sin(angle) * distance,
        pebbleRng.range(0.1, 0.28),
      );
    }
  }

  // One instanced mesh per stone silhouette, sharing the textured rock material.
  const pebbleMeshes: THREE.InstancedMesh[] = [];
  PEBBLE_SHAPES.forEach((shape, shapeIndex) => {
    const list = pebblePlacements[shapeIndex];
    if (list.length === 0) return;
    const mesh = new THREE.InstancedMesh(createPebbleGeometry(shape), fallbackMaterial, list.length);
    mesh.name = `RockPebbles${shapeIndex}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // The rock material is shared: pebbles use a neutral tint and their own instance colors.
    mesh.onBeforeRender = () => {
      rockTint.value.setRGB(1, 1, 1);
    };
    list.forEach((pebble, i) => {
      mesh.setMatrixAt(i, pebble.matrix);
      mesh.setColorAt(i, pebble.color);
    });
    refreshInstances(mesh);
    pebbleMeshes.push(mesh);
  });
  group.add(...pebbleMeshes);

  attachRockMaterial([...rockMeshes, ...pebbleMeshes], fallbackMaterial, rockTint);
  return group;
}
