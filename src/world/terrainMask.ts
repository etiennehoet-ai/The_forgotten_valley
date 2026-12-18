import * as THREE from 'three';
import { CONFIG } from '../config';
import { lerp, smoothstep, valueNoise2D } from '../utils/math';
import {
  distanceToPath,
  distanceToTemple,
  distanceToTrail,
  TEMPLE_Z,
  terrainHeight,
  trailPoint,
} from './terrainData';

const world = CONFIG.world;

/** 512 px over the 240 m visual terrain: about 0.47 m per texel. */
const MASK_RESOLUTION = 512;

interface TerrainContact {
  x: number;
  z: number;
  radius: number;
}

/** Soft darkening around object bases (rocks, trunks, flagstones), painted in the mask B channel. */
const contacts: TerrainContact[] = [];

/** Mask value at the center of a contact disc (0..1, read as darkness by the shader). */
const CONTACT_STRENGTH = 0.9;

/** Inner fraction of the contact radius where darkening is at full strength. */
const CONTACT_CORE = 0.45;

export function addTerrainContact(x: number, z: number, radius: number): void {
  contacts.push({ x, z, radius });
}

/**
 * Ridge rock only needs a smooth height value, so terrain is sampled on a coarser
 * grid (about 1.9 m per node) and interpolated between nodes. Interpolation error
 * stays under 2 m, so the exact height is only evaluated near the ridge height band.
 */
const HEIGHT_GRID = 128;
const RIDGE_START = 24;
const RIDGE_END = 46;
const RIDGE_MARGIN = 4;

/** Trail dirt reach: half-width + edge noise (0.4 m) + edge fade (0.8 m) + safety margin. */
const TRAIL_MARGIN = world.trail.halfWidth + 2;

const TRAIL_BOUNDS = (() => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i <= 32; i++) {
    const point = trailPoint(i / 32);
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minZ = Math.min(minZ, point.z);
    maxZ = Math.max(maxZ, point.z);
  }
  return {
    minX: minX - TRAIL_MARGIN,
    maxX: maxX + TRAIL_MARGIN,
    minZ: minZ - TRAIL_MARGIN,
    maxZ: maxZ + TRAIL_MARGIN,
  };
})();

function buildCoarseHeights(extent: number): Float32Array {
  const line = HEIGHT_GRID + 1;
  const heights = new Float32Array(line * line);
  for (let ix = 0; ix <= HEIGHT_GRID; ix++) {
    const x = (ix / HEIGHT_GRID - 0.5) * extent;
    for (let iz = 0; iz <= HEIGHT_GRID; iz++) {
      const z = (iz / HEIGHT_GRID - 0.5) * extent;
      heights[ix * line + iz] = terrainHeight(x, z);
    }
  }
  return heights;
}

/** Bilinear height lookup from the coarse grid at mask texel (ix, iz). */
function sampleCoarseHeight(heights: Float32Array, ix: number, iz: number): number {
  const line = HEIGHT_GRID + 1;
  // Texel centers never reach the last grid node, so clamping the low side is enough.
  const gx = Math.max(((ix + 0.5) / MASK_RESOLUTION) * HEIGHT_GRID - 0.5, 0);
  const gz = Math.max(((iz + 0.5) / MASK_RESOLUTION) * HEIGHT_GRID - 0.5, 0);
  const x0 = Math.floor(gx);
  const z0 = Math.floor(gz);
  const tx = gx - x0;
  const tz = gz - z0;
  const h00 = heights[x0 * line + z0];
  const h10 = heights[(x0 + 1) * line + z0];
  const h01 = heights[x0 * line + z0 + 1];
  const h11 = heights[(x0 + 1) * line + z0 + 1];
  return lerp(lerp(h00, h10, tx), lerp(h01, h11, tx), tz);
}

/**
 * Builds the terrain material distribution mask as an RGBA data texture.
 * R = dirt (main path, secondary trail, temple courtyard), G = high-ground rock hint,
 * B = contact darkening around object bases. A is unused.
 * Values follow the same rules as the vertex paint, so both renders stay aligned.
 */
export function createTerrainMask(): THREE.DataTexture {
  const extent = world.terrain.visualSize;
  const data = new Uint8Array(MASK_RESOLUTION * MASK_RESOLUTION * 4);
  const coarseHeights = buildCoarseHeights(extent);
  const { halfWidth, startZ } = world.path;
  const { halfWidth: trailHalfWidth } = world.trail;
  const { plateauRadius } = world.temple;

  let offset = 0;
  for (let iz = 0; iz < MASK_RESOLUTION; iz++) {
    const z = ((iz + 0.5) / MASK_RESOLUTION - 0.5) * extent;
    const pathMask =
      smoothstep(TEMPLE_Z - 7.5, TEMPLE_Z - 4.5, z) * (1 - smoothstep(startZ + 2, startZ + 8, z));

    for (let ix = 0; ix < MASK_RESOLUTION; ix++) {
      const x = ((ix + 0.5) / MASK_RESOLUTION - 0.5) * extent;
      const approxY = sampleCoarseHeight(coarseHeights, ix, iz);
      // Outside the ridge band the smoothstep factor is exactly 0 or 1, so only the band needs exact heights.
      const y =
        approxY > RIDGE_START - RIDGE_MARGIN && approxY < RIDGE_END + RIDGE_MARGIN
          ? terrainHeight(x, z)
          : approxY;
      const dryNoise = valueNoise2D(x * 0.2 - 6.1, z * 0.2 + 2.4);

      // Dirt: worn path, trail and courtyard, with the same irregular edges as the vertex paint.
      const pathEdge = halfWidth + (valueNoise2D(x * 0.38 + 4.1, z * 0.38 - 2.3) - 0.5) * 1.2;
      const pathDirt =
        (1 - smoothstep(pathEdge * 0.72, pathEdge + 1.25, distanceToPath(x, z))) * pathMask;

      // The trail only reaches a few meters around its curve; elsewhere the dirt value is zero.
      let trailDirt = 0;
      if (
        x > TRAIL_BOUNDS.minX &&
        x < TRAIL_BOUNDS.maxX &&
        z > TRAIL_BOUNDS.minZ &&
        z < TRAIL_BOUNDS.maxZ
      ) {
        const trailEdge =
          trailHalfWidth + (valueNoise2D(x * 0.45 - 3.3, z * 0.45 + 1.6) - 0.5) * 0.8;
        trailDirt =
          (1 - smoothstep(trailEdge * 0.55, trailEdge + 0.8, distanceToTrail(x, z))) * pathMask;
      }

      const courtyard =
        1 - smoothstep(plateauRadius - 0.5, plateauRadius + 2.5, distanceToTemple(x, z));
      const dirt = Math.max(pathDirt, trailDirt, courtyard * 0.7);

      // Exposed rock on high ridges (slope rock is computed per pixel from the world normal).
      const ridgeRock = smoothstep(RIDGE_START, RIDGE_END, y) * (0.3 + 0.35 * dryNoise);

      data[offset++] = Math.round(dirt * 255);
      data[offset++] = Math.round(ridgeRock * 255);
      data[offset++] = 0;
      data[offset++] = 255;
    }
  }

  // Contact shading in B: rasterize a soft disc per object base, keeping the strongest value.
  const texel = extent / MASK_RESOLUTION;
  for (const contact of contacts) {
    const center = (extent / 2) / texel - 0.5;
    const minX = Math.max(0, Math.floor(center + (contact.x - contact.radius) / texel));
    const maxX = Math.min(MASK_RESOLUTION - 1, Math.ceil(center + (contact.x + contact.radius) / texel));
    const minZ = Math.max(0, Math.floor(center + (contact.z - contact.radius) / texel));
    const maxZ = Math.min(MASK_RESOLUTION - 1, Math.ceil(center + (contact.z + contact.radius) / texel));
    for (let iz = minZ; iz <= maxZ; iz++) {
      const z = ((iz + 0.5) / MASK_RESOLUTION - 0.5) * extent;
      for (let ix = minX; ix <= maxX; ix++) {
        const x = ((ix + 0.5) / MASK_RESOLUTION - 0.5) * extent;
        const distance = Math.hypot(x - contact.x, z - contact.z);
        if (distance >= contact.radius) continue;
        const shade = CONTACT_STRENGTH * smoothstep(contact.radius, contact.radius * CONTACT_CORE, distance);
        const index = (iz * MASK_RESOLUTION + ix) * 4 + 2;
        data[index] = Math.max(data[index], Math.round(shade * 255));
      }
    }
  }

  const texture = new THREE.DataTexture(data, MASK_RESOLUTION, MASK_RESOLUTION, THREE.RGBAFormat);
  texture.name = 'TerrainSplatMask';
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}
