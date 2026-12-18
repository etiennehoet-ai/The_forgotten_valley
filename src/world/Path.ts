import * as THREE from 'three';
import { CONFIG } from '../config';
import { valueNoise2D } from '../utils/math';
import { createRandom, type SeededRandom } from '../utils/random';
import { refreshInstances } from './meshUtils';
import { addTerrainContact } from './terrainMask';
import { distanceToViewpoint, pathCenterX, terrainHeight, trailPoint } from './terrainData';

interface StoneSpec {
  x: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

interface StoneLook {
  saturation: readonly [number, number];
  lightness: readonly [number, number];
  /** Share of stones tinted with moss. */
  mossChance: number;
  lift: number;
}

interface PathMaterialState {
  material: THREE.MeshStandardMaterial;
  textures: THREE.Texture[];
}

const UP = new THREE.Vector3(0, 1, 0);
const SLOPE_SAMPLE = 0.7;
const MOSS_TINT = new THREE.Color(0x6b7a3f);
const STONE_HUE: readonly [number, number] = [0.07, 0.13];

let pathState: PathMaterialState | null = null;
let disposed = false;

/**
 * Stone paving along the main path and the secondary trail to the viewpoint.
 * Stones are irregular slabs seated into the soil and tilted with the ground slope.
 * Each layer (path, trail, pebbles) shares the same geometry and material.
 */
export function createPath(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Path';

  const geometry = createStoneGeometry(1 / CONFIG.world.path.stoneTextureMeters);
  // Warm grey tone used while the rock textures load, or if loading fails.
  const material = new THREE.MeshStandardMaterial({
    color: 0x8f897c,
    roughness: 1,
    flatShading: true,
  });

  const stoneLook: StoneLook = {
    saturation: [0.05, 0.14],
    lightness: [0.75, 1.0],
    mossChance: 0.18,
    lift: 0.012,
  };
  const pebbleLook: StoneLook = {
    saturation: [0.04, 0.11],
    lightness: [0.62, 0.9],
    mossChance: 0.1,
    lift: 0.006,
  };

  const mainRng = createRandom(7319);
  const mainSpecs = buildMainStones(mainRng);
  addStoneContacts(mainSpecs);
  const mainStones = buildStoneMesh('Flagstones', mainSpecs, mainRng, geometry, material, stoneLook);
  const trailRng = createRandom(8807);
  const trailSpecs = buildTrailStones(trailRng);
  addStoneContacts(trailSpecs);
  const trailStones = buildStoneMesh(
    'TrailStones',
    trailSpecs,
    trailRng,
    geometry,
    material,
    stoneLook,
  );
  const pebbleRng = createRandom(5501);
  const pebbles = buildStoneMesh(
    'Pebbles',
    buildPebbles(pebbleRng),
    pebbleRng,
    geometry,
    material,
    pebbleLook,
  );

  attachPathMaterial([mainStones, trailStones, pebbles], material);
  group.add(mainStones, trailStones, pebbles);
  return group;
}

/**
 * Slab geometry: a slightly tapered seven-sided cylinder with an irregular outline.
 * The outline jitter depends on the vertex angle, so cap and side vertices stay aligned.
 */
function createStoneGeometry(uvScale: number): THREE.CylinderGeometry {
  const geometry = new THREE.CylinderGeometry(0.47, 0.5, 0.12, 7);
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    if (Math.hypot(x, z) > 0.3) {
      const angle = Math.atan2(z, x);
      const scale = 1 + 0.07 * Math.sin(angle * 2 + 1.3) + 0.04 * Math.sin(angle * 5 - 0.4);
      position.setX(i, x * scale);
      position.setZ(i, z * scale);
      if (y > 0) position.setY(i, y + 0.01 * Math.sin(angle * 3 + 0.5));
    }
    uv.setXY(i, 0.5 + (uv.getX(i) - 0.5) * uvScale, 0.5 + (uv.getY(i) - 0.5) * uvScale);
  }
  // Normals stay from the base cylinder: the material uses flat shading.
  return geometry;
}

/**
 * Loads the terrain rock textures and swaps the stones to a textured material.
 * The plain material stays in place if loading fails.
 */
function attachPathMaterial(meshes: THREE.InstancedMesh[], fallback: THREE.MeshStandardMaterial): void {
  disposed = false;
  const loader = new THREE.TextureLoader();
  const base = import.meta.env.BASE_URL;
  const files = CONFIG.world.terrainMaterial.textures.rock;
  const load = (path: string): Promise<THREE.Texture> => loader.loadAsync(`${base}${path}`);

  void Promise.all([load(files.color), load(files.normal), load(files.orm)])
    .then(([color, normal, orm]) => {
      if (disposed) {
        for (const texture of [color, normal, orm]) texture.dispose();
        return;
      }
      // Base color only is sRGB. Normal and packed AO/roughness stay in NoColorSpace (linear data).
      color.colorSpace = THREE.SRGBColorSpace;
      normal.colorSpace = THREE.NoColorSpace;
      orm.colorSpace = THREE.NoColorSpace;
      for (const [kind, map] of Object.entries({ color, normal, orm })) {
        map.wrapS = THREE.RepeatWrapping;
        map.wrapT = THREE.RepeatWrapping;
        map.anisotropy = CONFIG.world.terrainMaterial.anisotropy;
        map.name = `path_stone_${kind}`;
      }
      const material = new THREE.MeshStandardMaterial({
        map: color,
        normalMap: normal,
        roughnessMap: orm,
        aoMap: orm,
        roughness: 1,
        metalness: 0,
        flatShading: true,
        normalScale: new THREE.Vector2(0.8, 0.8),
        aoMapIntensity: 0.6,
      });
      material.name = 'PathStone';
      pathState = { material, textures: [color, normal, orm] };
      for (const mesh of meshes) mesh.material = material;
      fallback.dispose();
    })
    .catch((error: unknown) => {
      console.warn('[path] Unable to load stone textures, keeping plain material.', error);
    });
}

/** Releases the textured stone material and its textures. */
export function disposePathMaterial(): void {
  disposed = true;
  if (!pathState) return;
  pathState.material.dispose();
  for (const texture of pathState.textures) texture.dispose();
  pathState = null;
}

/** Soft ground darkening around each stone base (dalles du chemin et du sentier). */
function addStoneContacts(specs: readonly StoneSpec[]): void {
  for (const spec of specs) {
    addTerrainContact(spec.x, spec.z, Math.max(spec.sx, spec.sz) * 0.5 + 0.22);
  }
}

function buildStoneMesh(
  name: string,
  specs: readonly StoneSpec[],
  rng: SeededRandom,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  look: StoneLook,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, specs.length);
  mesh.name = name;
  mesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const normal = new THREE.Vector3();
  const color = new THREE.Color();

  specs.forEach((spec, index) => {
    const height = terrainHeight(spec.x, spec.z);
    const dhdx =
      (terrainHeight(spec.x + SLOPE_SAMPLE, spec.z) -
        terrainHeight(spec.x - SLOPE_SAMPLE, spec.z)) /
      (2 * SLOPE_SAMPLE);
    const dhdz =
      (terrainHeight(spec.x, spec.z + SLOPE_SAMPLE) -
        terrainHeight(spec.x, spec.z - SLOPE_SAMPLE)) /
      (2 * SLOPE_SAMPLE);

    normal.set(-dhdx, 1, -dhdz).normalize();
    dummy.position.set(spec.x, height + look.lift, spec.z);
    dummy.quaternion.setFromUnitVectors(UP, normal);
    dummy.rotateY(rng.range(0, Math.PI * 2));
    dummy.scale.set(spec.sx, spec.sy, spec.sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);

    color.setHSL(
      rng.range(STONE_HUE[0], STONE_HUE[1]),
      rng.range(look.saturation[0], look.saturation[1]),
      rng.range(look.lightness[0], look.lightness[1]),
    );
    if (rng.next() < look.mossChance) {
      color.lerp(MOSS_TINT, rng.range(0.2, 0.55));
    }
    mesh.setColorAt(index, color);
  });

  refreshInstances(mesh);
  return mesh;
}

/** Irregular slab paving: one to three stones per row, varied width, occasional gaps. */
function buildMainStones(rng: SeededRandom): StoneSpec[] {
  const { flagstoneSpacing, startZ } = CONFIG.world.path;
  const endZ = CONFIG.world.temple.z + 6.7;
  const stones: StoneSpec[] = [];
  let z = startZ;

  while (z > endZ) {
    const centerX = pathCenterX(z);
    const halfSpan = 0.62 + 0.24 * valueNoise2D(z * 0.085 + 2.7, 1.3);
    const roll = rng.next();

    // A few gap rows where only packed dirt shows.
    if (roll < 0.92) {
      if (roll < 0.32) {
        // One broad slab across the path.
        const size = rng.range(0.88, 1.12);
        stones.push({
          x: centerX + rng.range(-0.2, 0.2),
          z: z + rng.range(-0.1, 0.1),
          sx: size,
          sy: rng.range(0.62, 0.85),
          sz: size * rng.range(0.78, 0.98),
        });
      } else {
        // Two stones, sometimes a third small filler between rows.
        const sideStones = [
          { offset: -halfSpan, size: rng.range(0.56, 0.84) },
          { offset: halfSpan, size: rng.range(0.58, 0.9) },
        ];
        for (const stone of sideStones) {
          if (rng.next() < 0.07) continue;
          stones.push({
            x: centerX + stone.offset + rng.range(-0.14, 0.14),
            z: z + rng.range(-0.18, 0.18) + (stone.offset > 0 ? flagstoneSpacing * 0.3 : 0),
            sx: stone.size * rng.range(1.02, 1.25),
            sy: rng.range(0.58, 0.85),
            sz: stone.size * rng.range(0.9, 1.12),
          });
        }
        if (rng.next() < 0.35) {
          const size = rng.range(0.36, 0.56);
          stones.push({
            x: centerX + rng.range(-0.35, 0.35),
            z: z - flagstoneSpacing * rng.range(0.35, 0.55),
            sx: size * 1.2,
            sy: rng.range(0.55, 0.8),
            sz: size,
          });
        }
      }
    }
    z -= flagstoneSpacing * rng.range(0.82, 1.18);
  }

  return stones;
}

/** Smaller irregular stepping stones along the secondary trail, with occasional gaps. */
function buildTrailStones(rng: SeededRandom): StoneSpec[] {
  const { flagstoneSpacing } = CONFIG.world.trail;
  const { radius } = CONFIG.world.viewpoint;
  const steps = 180;
  const stones: StoneSpec[] = [];
  let traveled = 0;
  let nextStone = 1.2;
  let previous = trailPoint(0);

  for (let i = 1; i <= steps; i++) {
    const point = trailPoint(i / steps);
    const dx = point.x - previous.x;
    const dz = point.z - previous.z;
    const length = Math.hypot(dx, dz);

    while (traveled + length >= nextStone) {
      const fraction = length > 0 ? (nextStone - traveled) / length : 0;
      const x = previous.x + dx * fraction;
      const z = previous.z + dz * fraction;
      nextStone += flagstoneSpacing * rng.range(0.78, 1.22);
      if (distanceToViewpoint(x, z) < radius + 0.35) continue;
      if (rng.next() < 0.1) continue;

      const lateral = rng.range(-0.2, 0.2);
      const normalX = length > 0 ? -dz / length : 0;
      const normalZ = length > 0 ? dx / length : 0;
      const size = rng.range(0.56, 0.84);
      stones.push({
        x: x + normalX * lateral,
        z: z + normalZ * lateral,
        sx: size * rng.range(1.0, 1.22),
        sy: rng.range(0.55, 0.8),
        sz: size * rng.range(0.82, 1.05),
      });
    }
    traveled += length;
    previous = point;
  }

  return stones;
}

/** Small pebbles scattered along both edges of the path and around the trail. */
function buildPebbles(rng: SeededRandom): StoneSpec[] {
  const { halfWidth, startZ } = CONFIG.world.path;
  const { halfWidth: trailHalfWidth } = CONFIG.world.trail;
  const endZ = CONFIG.world.temple.z + 7.0;
  const pebbles: StoneSpec[] = [];

  const add = (x: number, z: number): void => {
    const size = rng.range(0.16, 0.36);
    pebbles.push({
      x,
      z,
      sx: size * rng.range(0.85, 1.3),
      sy: rng.range(0.1, 0.2),
      sz: size * rng.range(0.8, 1.2),
    });
  };

  let z = startZ;
  while (z > endZ) {
    const centerX = pathCenterX(z);
    const side = rng.next() < 0.5 ? -1 : 1;
    const spread = halfWidth * rng.range(0.72, 1.15) + rng.range(-0.15, 0.5);
    add(centerX + side * spread, z + rng.range(-0.4, 0.4));
    z -= rng.range(0.6, 1.15);
  }

  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    if (rng.next() < 0.35) continue;
    const point = trailPoint(i / steps);
    const angle = rng.range(0, Math.PI * 2);
    const radius = trailHalfWidth * rng.range(0.5, 1.15);
    add(point.x + Math.cos(angle) * radius, point.z + Math.sin(angle) * radius);
  }

  return pebbles;
}
