import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Physics } from '../physics/Physics';
import { smoothstep, valueNoise2D } from '../utils/math';
import {
  buildHeightfieldData,
  distanceToPath,
  distanceToTemple,
  distanceToTrail,
  TEMPLE_Z,
  terrainHeight,
} from './terrainData';

const GRASS_LOW = new THREE.Color(0x55743d);
const GRASS_HIGH = new THREE.Color(0x6f8a4a);
const ROCK = new THREE.Color(0x878a7d);
const DIRT = new THREE.Color(0x8a7c63);
const COURTYARD = new THREE.Color(0x8f8570);

/**
 * Builds the terrain relief: visual mesh with vertex colors and matching Rapier collider.
 */
export function createTerrain(physics: Physics): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Terrain';

  const { size, segments } = CONFIG.world.terrain;
  const heights = buildHeightfieldData();
  physics.addHeightfield(segments, heights, size);
  addBoundaryWalls(physics);

  group.add(createTerrainMesh(size, segments, heights));
  return group;
}

function addBoundaryWalls(physics: Physics): void {
  const { halfX, minZ, maxZ } = CONFIG.world.bounds;
  const centerZ = (minZ + maxZ) / 2;
  const halfZ = (maxZ - minZ) / 2;
  const halfHeight = 20;

  physics.addCuboid(-halfX, halfHeight, centerZ, 0.5, halfHeight, halfZ);
  physics.addCuboid(halfX, halfHeight, centerZ, 0.5, halfHeight, halfZ);
  physics.addCuboid(0, halfHeight, minZ, halfX, halfHeight, 0.5);
  physics.addCuboid(0, halfHeight, maxZ, halfX, halfHeight, 0.5);
}

function createTerrainMesh(size: number, segments: number, heights: Float32Array): THREE.Mesh {
  const line = segments + 1;
  const vertexCount = line * line;
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const indices = new Uint32Array(segments * segments * 6);

  const { halfWidth, startZ } = CONFIG.world.path;
  const { halfWidth: trailHalfWidth } = CONFIG.world.trail;
  const { plateauRadius } = CONFIG.world.temple;
  const color = new THREE.Color();

  for (let ix = 0; ix < line; ix++) {
    const x = (ix / segments - 0.5) * size;
    for (let iz = 0; iz < line; iz++) {
      const z = (iz / segments - 0.5) * size;
      const index = ix * line + iz;
      const y = heights[index];
      positions[index * 3] = x;
      positions[index * 3 + 1] = y;
      positions[index * 3 + 2] = z;

      // Slope from finite differences, used to blend grass into rock.
      const step = 0.6;
      const slope =
        Math.hypot(
          terrainHeight(x + step, z) - terrainHeight(x - step, z),
          terrainHeight(x, z + step) - terrainHeight(x, z - step),
        ) /
        (2 * step);

      const noise = valueNoise2D(x * 0.11 + 3.2, z * 0.11 - 1.4);
      color.copy(GRASS_LOW).lerp(GRASS_HIGH, noise);

      const slopeBlend = smoothstep(0.5, 1.15, slope);
      const highBlend = smoothstep(15, 24, y);
      color.lerp(ROCK, Math.max(slopeBlend, highBlend * 0.8));

      // Dirt only along the real path, not on the cliff behind the temple.
      const pathMask =
        smoothstep(TEMPLE_Z - 7.5, TEMPLE_Z - 4.5, z) * (1 - smoothstep(startZ + 2, startZ + 8, z));
      const dirtBlend =
        (1 - smoothstep(halfWidth * 0.9, halfWidth + 1.3, distanceToPath(x, z))) * pathMask;
      color.lerp(DIRT, dirtBlend * 0.85);

      // Worn dirt along the secondary trail to the viewpoint.
      const trailDirt =
        (1 - smoothstep(trailHalfWidth * 0.4, trailHalfWidth + 0.9, distanceToTrail(x, z))) *
        pathMask;
      color.lerp(DIRT, trailDirt * 0.8);

      const courtyardBlend =
        1 - smoothstep(plateauRadius - 0.5, plateauRadius + 2.5, distanceToTemple(x, z));
      color.lerp(COURTYARD, courtyardBlend * 0.5);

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
  return mesh;
}
