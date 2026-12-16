import { CONFIG } from '../config';
import { clamp, lerp, smoothstep, valueNoise2D } from '../utils/math';

const world = CONFIG.world;

export interface TrailPoint {
  x: number;
  z: number;
}

/**
 * Horizontal center of the main path for a given z.
 * The path starts at x = 0 on the spawn line and bends gently toward the temple.
 */
export function pathCenterX(z: number): number {
  const spawnZ = world.path.spawnZ;
  const base = Math.sin(spawnZ * 0.13 + 0.8);
  return 6.5 * Math.sin((z - spawnZ) * 0.06) + 2.4 * (Math.sin(z * 0.13 + 0.8) - base);
}

/**
 * Height of the path itself. It climbs smoothly from the spawn meadow to the temple plateau.
 */
function pathHeight(z: number): number {
  return world.temple.floorY * smoothstep(26, -38, z);
}

export const TEMPLE_Z = world.temple.z;
export const TEMPLE_X = pathCenterX(TEMPLE_Z);
export const VIEWPOINT_X = world.trail.viewpointX;
export const VIEWPOINT_Z = world.trail.viewpointZ;

/** Horizontal distance from the path center line. */
export function distanceToPath(x: number, z: number): number {
  return Math.abs(x - pathCenterX(z));
}

/** Horizontal distance from the temple center. */
export function distanceToTemple(x: number, z: number): number {
  return Math.hypot(x - TEMPLE_X, z - TEMPLE_Z);
}

/** Horizontal distance from the viewpoint center. */
export function distanceToViewpoint(x: number, z: number): number {
  return Math.hypot(x - VIEWPOINT_X, z - VIEWPOINT_Z);
}

/** True when the point is inside the playable bounds, shrunk by margin on every side. */
export function isInsideBounds(x: number, z: number, margin: number): boolean {
  const { halfX, minZ, maxZ } = world.bounds;
  return Math.abs(x) <= halfX - margin && z >= minZ + margin && z <= maxZ - margin;
}

/**
 * Secondary trail curve: quadratic Bezier from the main path to the viewpoint.
 * u = 0 at the junction, u = 1 at the viewpoint center.
 */
export function trailPoint(u: number): TrailPoint {
  const t = clamp(u, 0, 1);
  const inv = 1 - t;
  const startX = pathCenterX(world.trail.junctionZ);
  const startZ = world.trail.junctionZ;
  return {
    x: inv * inv * startX + 2 * inv * t * world.trail.controlX + t * t * VIEWPOINT_X,
    z: inv * inv * startZ + 2 * inv * t * world.trail.controlZ + t * t * VIEWPOINT_Z,
  };
}

const TRAIL_SEGMENTS = 32;
const TRAIL_POLYLINE: readonly TrailPoint[] = Array.from(
  { length: TRAIL_SEGMENTS + 1 },
  (_, index) => trailPoint(index / TRAIL_SEGMENTS),
);

/** Horizontal distance from the secondary trail center line. */
export function distanceToTrail(x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < TRAIL_POLYLINE.length - 1; i++) {
    const a = TRAIL_POLYLINE[i];
    const b = TRAIL_POLYLINE[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSq = dx * dx + dz * dz;
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / lengthSq, 0, 1);
    best = Math.min(best, Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)));
  }
  return best;
}

/**
 * Terrain height before the flat viewpoint terrace is blended in.
 */
function baseTerrainHeight(x: number, z: number): number {
  const pathDistance = distanceToPath(x, z);
  const pathY = pathHeight(z);

  const rolling =
    (valueNoise2D(x * 0.06 + 13.7, z * 0.06 - 7.1) - 0.5) * 2.7 +
    (valueNoise2D(x * 0.17 - 3.1, z * 0.17 + 5.3) - 0.5) * 0.6;

  // Gentle rolling ground near the path, calmer on the path itself.
  const awayFromPath = smoothstep(
    world.path.halfWidth * 0.7,
    world.path.halfWidth * 2.6,
    pathDistance,
  );
  let height = pathY + rolling * (0.12 + 0.88 * awayFromPath);

  // Hills rising on both sides of the valley.
  const hills =
    smoothstep(8, 30, pathDistance) * (5 + 6 * valueNoise2D(x * 0.04 + 5.2, z * 0.04 + 9.4));
  height += hills;

  // Outer rim that closes the valley.
  const rimDistance = Math.hypot(x, z + 6);
  height +=
    smoothstep(42, 74, rimDistance) *
    (14 + 10 * valueNoise2D(x * 0.03 + 7.3, z * 0.03 + 3.1));

  // Steep rise behind the temple to frame it.
  height += smoothstep(-66, -80, z) * (12 + 6 * valueNoise2D(x * 0.05 - 2.2, z * 0.05 + 1.7));

  // Flat plateau for the temple.
  const temple = world.temple;
  const plateau =
    1 -
    smoothstep(
      temple.plateauRadius,
      temple.plateauRadius + temple.plateauBlend,
      distanceToTemple(x, z),
    );
  height = lerp(height, temple.floorY, plateau);

  return height;
}

/** Natural ground height at the viewpoint, used as the flat terrace level. */
export const VIEWPOINT_Y = baseTerrainHeight(VIEWPOINT_X, VIEWPOINT_Z);

/**
 * Terrain height at any world position. Shared by the visual mesh, the physics
 * heightfield, the object placement and the spawn point so everything stays aligned.
 */
export function terrainHeight(x: number, z: number): number {
  const height = baseTerrainHeight(x, z);

  // Flat terrace for the viewpoint, blended into the hillside.
  const viewpoint = world.viewpoint;
  const terrace =
    1 -
    smoothstep(
      viewpoint.flattenRadius,
      viewpoint.flattenRadius + viewpoint.flattenBlend,
      distanceToViewpoint(x, z),
    );
  return lerp(height, VIEWPOINT_Y, terrace);
}

export function getSpawnPoint(): { x: number; y: number; z: number } {
  const z = world.path.spawnZ;
  const x = pathCenterX(z);
  return { x, y: terrainHeight(x, z) + 0.15, z };
}

/**
 * Heightfield data for Rapier: heights[ix * (segments + 1) + iz],
 * ix along x and iz along z, covering [-size / 2, size / 2].
 */
export function buildHeightfieldData(): Float32Array {
  const { size, segments } = world.terrain;
  const line = segments + 1;
  const heights = new Float32Array(line * line);

  for (let ix = 0; ix < line; ix++) {
    const x = (ix / segments - 0.5) * size;
    for (let iz = 0; iz < line; iz++) {
      const z = (iz / segments - 0.5) * size;
      heights[ix * line + iz] = terrainHeight(x, z);
    }
  }

  return heights;
}
