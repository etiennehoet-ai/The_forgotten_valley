import { CONFIG } from '../config';
import { clamp, lerp, smoothstep, valueNoise2D } from '../utils/math';

const world = CONFIG.world;

export interface TrailPoint {
  x: number;
  z: number;
}

interface Knoll {
  x: number;
  z: number;
  height: number;
  radius: number;
}

/** Localized rises that break the valley floor into small hills and hollows. */
const KNOLLS: readonly Knoll[] = [
  { x: -20, z: -32, height: 3.2, radius: 10 },
  { x: 22, z: -8, height: 2.4, radius: 9 },
  { x: 26, z: 26, height: 2.6, radius: 10 },
  { x: -38, z: -22, height: 4.5, radius: 13 },
  { x: 34, z: -34, height: 3.8, radius: 12 },
  { x: -15, z: 28, height: 1.8, radius: 8 },
];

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

const VIEW_DIR_X = TEMPLE_X - VIEWPOINT_X;
const VIEW_DIR_Z = TEMPLE_Z - VIEWPOINT_Z;
const VIEW_DIR_LENGTH = Math.hypot(VIEW_DIR_X, VIEW_DIR_Z);

/** True when a point lies in the open view cone from the viewpoint toward the temple. */
export function isInViewpointSightline(
  x: number,
  z: number,
  halfAngle: number,
  maxDistance: number,
): boolean {
  const dx = x - VIEWPOINT_X;
  const dz = z - VIEWPOINT_Z;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.001 || distance > maxDistance) return false;
  const alignment = (dx * VIEW_DIR_X + dz * VIEW_DIR_Z) / (distance * VIEW_DIR_LENGTH);
  return alignment > Math.cos(halfAngle);
}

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

/** Dirt reach of the trail: half-width + edge noise (0.5 m) + edge fade (1.3 m) + safety margin. */
const TRAIL_DIRT_REACH = world.trail.halfWidth + 2;

const TRAIL_BOUNDS = (() => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i <= TRAIL_SEGMENTS; i++) {
    const point = trailPoint(i / TRAIL_SEGMENTS);
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minZ = Math.min(minZ, point.z);
    maxZ = Math.max(maxZ, point.z);
  }
  return {
    minX: minX - TRAIL_DIRT_REACH,
    maxX: maxX + TRAIL_DIRT_REACH,
    minZ: minZ - TRAIL_DIRT_REACH,
    maxZ: maxZ + TRAIL_DIRT_REACH,
  };
})();

/** Dirt only exists along the path and trail, not on the cliff behind the temple or past the spawn. */
function pathMaskAt(z: number): number {
  const { startZ } = world.path;
  return smoothstep(TEMPLE_Z - 7.5, TEMPLE_Z - 4.5, z) * (1 - smoothstep(startZ + 2, startZ + 8, z));
}

/** Dirt blend (0..1) of the main path, with soft irregular edges. Shared by the mask and the vertex paint. */
export function pathDirtMask(x: number, z: number): number {
  const { halfWidth } = world.path;
  const pathEdge = halfWidth + (valueNoise2D(x * 0.38 + 4.1, z * 0.38 - 2.3) - 0.5) * 1.6;
  return (1 - smoothstep(pathEdge * 0.65, pathEdge + 1.6, distanceToPath(x, z))) * pathMaskAt(z);
}

/** Dirt blend (0..1) of the secondary trail, with soft irregular edges. Shared by the mask and the vertex paint. */
export function trailDirtMask(x: number, z: number): number {
  if (
    x < TRAIL_BOUNDS.minX ||
    x > TRAIL_BOUNDS.maxX ||
    z < TRAIL_BOUNDS.minZ ||
    z > TRAIL_BOUNDS.maxZ
  ) {
    return 0;
  }
  const { halfWidth } = world.trail;
  const trailEdge = halfWidth + (valueNoise2D(x * 0.45 - 3.3, z * 0.45 + 1.6) - 0.5) * 1.0;
  return (1 - smoothstep(trailEdge * 0.5, trailEdge + 1.3, distanceToTrail(x, z))) * pathMaskAt(z);
}

/** Dirt blend (0..1) of the temple courtyard, with a soft edge. Shared by the mask and the vertex paint. */
export function courtyardDirtMask(x: number, z: number): number {
  const { plateauRadius } = world.temple;
  return 1 - smoothstep(plateauRadius - 1.0, plateauRadius + 4.0, distanceToTemple(x, z));
}

/**
 * Terrain height before the flat viewpoint terrace is blended in.
 * Layers: rolling valley floor, asymmetric valley sides, local knolls,
 * natural slopes around the playable bounds, outer foothills and the temple cliff.
 */
function baseTerrainHeight(x: number, z: number): number {
  const centerX = pathCenterX(z);
  const pathDistance = Math.abs(x - centerX);
  const side = x - centerX;
  const pathY = pathHeight(z);

  // Broad undulation of the valley floor.
  const rolling =
    (valueNoise2D(x * 0.045 + 13.7, z * 0.045 - 7.1) - 0.5) * 3.4 +
    (valueNoise2D(x * 0.11 - 3.1, z * 0.11 + 5.3) - 0.5) * 1.15 +
    (valueNoise2D(x * 0.23 + 8.4, z * 0.23 - 2.7) - 0.5) * 0.32;

  // Gentle rolling ground near the path, calmer on the path itself.
  const awayFromPath = smoothstep(
    world.path.halfWidth * 0.7,
    world.path.halfWidth * 2.8,
    pathDistance,
  );
  let height = pathY + rolling * (0.1 + 0.9 * awayFromPath);

  // West flank: steeper, with rocky upper slopes. East flank: gentler meadows.
  const westNear = smoothstep(6, 32, -side);
  const westFar = smoothstep(24, 62, -side);
  const eastNear = smoothstep(9, 40, side);
  const eastFar = smoothstep(30, 70, side);
  height +=
    westNear * (4.2 + 4.8 * valueNoise2D(x * 0.05 + 1.3, z * 0.06 + 2.7)) +
    westFar * (9 + 7 * valueNoise2D(x * 0.035 + 4.4, z * 0.045 - 1.9)) +
    eastNear * (3.2 + 3.8 * valueNoise2D(x * 0.05 + 7.1, z * 0.06 + 3.9)) +
    eastFar * (6 + 5 * valueNoise2D(x * 0.035 + 2.8, z * 0.045 + 6.2));

  // Local knolls break the valley floor into small hills.
  let knolls = 0;
  for (const knoll of KNOLLS) {
    const distance = Math.hypot(x - knoll.x, z - knoll.z);
    knolls += knoll.height * smoothstep(knoll.radius, 0, distance);
  }
  height += knolls * awayFromPath;

  // Natural slopes near the playable limits, with an open pass behind the spawn on the path axis.
  const { halfX, minZ, maxZ } = world.bounds;
  const inside = Math.min(halfX - Math.abs(x), z - minZ, maxZ - z);
  const pass = Math.exp(-((side / 13) ** 2)) * smoothstep(28, 46, z);
  const ridgeNoise = valueNoise2D(x * 0.06 + 2.2, z * 0.06 - 6.3);
  height += smoothstep(18, -4, inside) * (6 + 5 * ridgeNoise) * (1 - 0.88 * pass);

  // Low outer hills that join the valley to the mountain ranges.
  const rimDistance = Math.hypot(x, z + 4);
  const backBoost = smoothstep(15, -65, z);
  const hillNoise = valueNoise2D(x * 0.075 + 6.4, z * 0.075 - 1.2);
  height +=
    smoothstep(64, 140, rimDistance) *
    (8 + 6 * valueNoise2D(x * 0.032 + 7.3, z * 0.032 + 3.1) + 8 * Math.pow(hillNoise, 1.5)) *
    (1 + 0.3 * backBoost);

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
