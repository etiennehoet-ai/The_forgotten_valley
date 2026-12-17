import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Physics } from '../physics/Physics';
import { smoothstep, valueNoise2D } from '../utils/math';
import { attachTerrainMaterial } from './terrainMaterial';
import {
  buildHeightfieldData,
  distanceToPath,
  distanceToTemple,
  distanceToTrail,
  TEMPLE_Z,
  terrainHeight,
} from './terrainData';

const world = CONFIG.world;

const GRASS_LOW = new THREE.Color(0x4f6f3c);
const GRASS_MID = new THREE.Color(0x6a884c);
const GRASS_DRY = new THREE.Color(0x8c9660);
const GRASS_WARM = new THREE.Color(0x9a9a5e);
const MOSS = new THREE.Color(0x5a7a3f);
const FOREST = new THREE.Color(0x3d5836);
const ROCK = new THREE.Color(0x8b8d80);
const ROCK_DARK = new THREE.Color(0x70736a);
const DIRT = new THREE.Color(0x8a7c63);
const GRAVEL = new THREE.Color(0x9c9587);
const COURTYARD = new THREE.Color(0x8f8570);

/**
 * Builds the terrain relief: visual mesh with vertex colors and matching Rapier collider.
 * Physics uses the playable heightfield; the visual mesh extends farther to meet the mountains.
 */
export function createTerrain(physics: Physics): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Terrain';

  const { size, segments, visualSize, visualSegments } = world.terrain;
  const heights = buildHeightfieldData();
  physics.addHeightfield(segments, heights, size);
  addBoundaryWalls(physics);

  group.add(createTerrainMesh(visualSize, visualSegments));
  return group;
}

function addBoundaryWalls(physics: Physics): void {
  const { halfX, minZ, maxZ } = world.bounds;
  const centerZ = (minZ + maxZ) / 2;
  const halfZ = (maxZ - minZ) / 2;
  const halfHeight = 20;

  physics.addCuboid(-halfX, halfHeight, centerZ, 0.5, halfHeight, halfZ);
  physics.addCuboid(halfX, halfHeight, centerZ, 0.5, halfHeight, halfZ);
  physics.addCuboid(0, halfHeight, minZ, halfX, halfHeight, 0.5);
  physics.addCuboid(0, halfHeight, maxZ, halfX, halfHeight, 0.5);
}

function createTerrainMesh(size: number, segments: number): THREE.Mesh {
  const line = segments + 1;
  const vertexCount = line * line;
  const cell = size / segments;
  const heights = new Float32Array(vertexCount);
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const indices = new Uint32Array(segments * segments * 6);

  for (let ix = 0; ix < line; ix++) {
    const x = (ix / segments - 0.5) * size;
    for (let iz = 0; iz < line; iz++) {
      const z = (iz / segments - 0.5) * size;
      const index = ix * line + iz;
      heights[index] = terrainHeight(x, z);
      positions[index * 3] = x;
      positions[index * 3 + 1] = heights[index];
      positions[index * 3 + 2] = z;
    }
  }

  const color = new THREE.Color();

  for (let ix = 0; ix < line; ix++) {
    const x = (ix / segments - 0.5) * size;
    const ixMinus = Math.max(ix - 1, 0);
    const ixPlus = Math.min(ix + 1, segments);
    for (let iz = 0; iz < line; iz++) {
      const z = (iz / segments - 0.5) * size;
      const index = ix * line + iz;
      const izMinus = Math.max(iz - 1, 0);
      const izPlus = Math.min(iz + 1, segments);

      // Slope from the height grid, used to blend grass into rock.
      const slopeX =
        (heights[ixPlus * line + iz] - heights[ixMinus * line + iz]) /
        ((ixPlus - ixMinus) * cell);
      const slopeZ =
        (heights[ix * line + izPlus] - heights[ix * line + izMinus]) /
        ((izPlus - izMinus) * cell);
      paintTerrainVertex(color, x, z, heights[index], Math.hypot(slopeX, slopeZ));

      colors[index * 3] = color.r;
      colors[index * 3 + 1] = color.g;
      colors[index * 3 + 2] = color.b;
    }
  }

  let pointer = 0;
  for (let ix = 0; ix < segments; ix++) {
    for (let iz = 0; iz < segments; iz++) {
      const v00 = ix * line + iz;
      const v10 = (ix + 1) * line + iz;
      const v01 = ix * line + iz + 1;
      const v11 = (ix + 1) * line + iz + 1;
      indices[pointer++] = v00;
      indices[pointer++] = v01;
      indices[pointer++] = v10;
      indices[pointer++] = v10;
      indices[pointer++] = v01;
      indices[pointer++] = v11;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'TerrainSurface';
  mesh.receiveShadow = true;
  attachTerrainMaterial(mesh, material);
  return mesh;
}

/** Vertex color from height, slope and location: meadow, forest floor, rock, paths and courtyard. */
function paintTerrainVertex(
  color: THREE.Color,
  x: number,
  z: number,
  y: number,
  slope: number,
): void {
  const { halfWidth, startZ } = world.path;
  const { halfWidth: trailHalfWidth } = world.trail;
  const { plateauRadius } = world.temple;

  // Layered meadow greens with dry patches and darker forest floor.
  const patch = valueNoise2D(x * 0.07 + 3.2, z * 0.07 - 1.4);
  const dryNoise = valueNoise2D(x * 0.2 - 6.1, z * 0.2 + 2.4);
  color
    .copy(GRASS_LOW)
    .lerp(GRASS_MID, patch)
    .lerp(GRASS_DRY, smoothstep(0.55, 0.85, dryNoise) * 0.5);
  const forest =
    smoothstep(0.5, 0.8, valueNoise2D(x * 0.045 + 11.3, z * 0.045 + 4.7)) *
    (1 - smoothstep(4, 9, y));
  color.lerp(FOREST, forest * 0.45);

  // Mossy hollows, warm dry patches and fine mottling break up the meadow.
  const moss = smoothstep(0.55, 0.85, valueNoise2D(x * 0.13 + 21.4, z * 0.13 - 9.8));
  color.lerp(MOSS, moss * 0.35 * (1 - smoothstep(4, 9, y)));
  const warm = smoothstep(0.6, 0.9, valueNoise2D(x * 0.09 - 14.2, z * 0.09 + 8.6));
  color.lerp(GRASS_WARM, warm * 0.3);
  const mottle = 0.93 + 0.14 * valueNoise2D(x * 0.35 + 5.1, z * 0.35 - 3.7);
  color.multiplyScalar(mottle);

  // Exposed rock on steep slopes and high ridges, with gravel at the foot of slopes.
  const slopeBlend = smoothstep(0.45, 1.05, slope);
  const highBlend = smoothstep(24, 46, y) * (0.3 + 0.35 * dryNoise);
  color.lerp(ROCK, Math.max(slopeBlend, highBlend));
  color.lerp(ROCK_DARK, smoothstep(1.1, 1.9, slope) * 0.6);
  const scree =
    smoothstep(0.3, 0.48, slope) *
    (1 - smoothstep(0.55, 0.82, slope)) *
    valueNoise2D(x * 0.3 + 1.7, z * 0.3 - 5.2);
  color.lerp(GRAVEL, scree * 0.5);

  // Dirt only along the real path, with irregular worn edges, not on the cliff behind the temple.
  const pathMask =
    smoothstep(TEMPLE_Z - 7.5, TEMPLE_Z - 4.5, z) * (1 - smoothstep(startZ + 2, startZ + 8, z));
  const pathEdge = halfWidth + (valueNoise2D(x * 0.38 + 4.1, z * 0.38 - 2.3) - 0.5) * 1.2;
  const dirtBlend =
    (1 - smoothstep(pathEdge * 0.72, pathEdge + 1.25, distanceToPath(x, z))) * pathMask;
  color.lerp(DIRT, dirtBlend * 0.85);

  // Worn dirt along the secondary trail to the viewpoint.
  const trailEdge = trailHalfWidth + (valueNoise2D(x * 0.45 - 3.3, z * 0.45 + 1.6) - 0.5) * 0.8;
  const trailDirt =
    (1 - smoothstep(trailEdge * 0.55, trailEdge + 0.8, distanceToTrail(x, z))) * pathMask;
  color.lerp(DIRT, trailDirt * 0.8);

  const courtyardBlend =
    1 - smoothstep(plateauRadius - 0.5, plateauRadius + 2.5, distanceToTemple(x, z));
  color.lerp(COURTYARD, courtyardBlend * 0.5);
}
