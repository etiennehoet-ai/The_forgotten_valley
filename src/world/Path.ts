import * as THREE from 'three';
import { CONFIG } from '../config';
import { createRandom, type SeededRandom } from '../utils/random';
import { refreshInstances } from './meshUtils';
import {
  distanceToViewpoint,
  pathCenterX,
  terrainHeight,
  trailPoint,
  type TrailPoint,
} from './terrainData';

/**
 * Stone flagstones along the main path and the secondary trail to the viewpoint.
 * Each path uses one instanced mesh sharing the same geometry and material.
 */
export function createPath(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Path';

  const geometry = new THREE.CylinderGeometry(0.5, 0.5, 0.12, 7);
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    flatShading: true,
  });
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const placeStone = (
    mesh: THREE.InstancedMesh,
    index: number,
    x: number,
    z: number,
    scaleX: number,
    scaleY: number,
    scaleZ: number,
    rng: SeededRandom,
  ): void => {
    dummy.position.set(x, terrainHeight(x, z) + 0.02, z);
    dummy.rotation.set(
      rng.range(-0.03, 0.03),
      rng.range(0, Math.PI * 2),
      rng.range(-0.03, 0.03),
    );
    dummy.scale.set(scaleX, scaleY, scaleZ);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    color.setHSL(rng.range(0.09, 0.13), rng.range(0.1, 0.17), rng.range(0.42, 0.55));
    mesh.setColorAt(index, color);
  };

  // Main path: two staggered columns of flagstones to the temple stairs.
  const { flagstoneSpacing, startZ } = CONFIG.world.path;
  const endZ = CONFIG.world.temple.z + 6.7;
  const rows = Math.floor((startZ - endZ) / flagstoneSpacing) + 1;
  const columnSides = [-1, 1] as const;
  const mesh = new THREE.InstancedMesh(geometry, material, rows * columnSides.length);
  mesh.name = 'Flagstones';
  mesh.receiveShadow = true;

  const rng = createRandom(7319);
  let index = 0;
  for (let row = 0; row < rows; row++) {
    const z = startZ - row * flagstoneSpacing;
    const centerX = pathCenterX(z);
    for (const side of columnSides) {
      const x = centerX + side * 0.66 + rng.range(-0.14, 0.14);
      const stoneZ = z + rng.range(-0.12, 0.12) + (side > 0 ? flagstoneSpacing * 0.35 : 0);
      placeStone(
        mesh,
        index++,
        x,
        stoneZ,
        rng.range(0.95, 1.2),
        rng.range(0.8, 1.05),
        rng.range(0.75, 0.95),
        rng,
      );
    }
  }
  refreshInstances(mesh);

  // Secondary trail: single irregular stepping stones from the junction to the viewpoint.
  const trailPositions = sampleTrail();
  const trailMesh = new THREE.InstancedMesh(geometry, material, trailPositions.length);
  trailMesh.name = 'TrailStones';
  trailMesh.receiveShadow = true;

  const trailRng = createRandom(8807);
  trailPositions.forEach((point, stoneIndex) => {
    const x = point.x + trailRng.range(-0.12, 0.12);
    const z = point.z + trailRng.range(-0.16, 0.16);
    placeStone(
      trailMesh,
      stoneIndex,
      x,
      z,
      trailRng.range(0.62, 0.86),
      trailRng.range(0.7, 0.95),
      trailRng.range(0.58, 0.78),
      trailRng,
    );
  });
  refreshInstances(trailMesh);

  group.add(mesh, trailMesh);
  return group;
}

/** Stones evenly spaced along the secondary trail, clear of the main path and terrace. */
function sampleTrail(): TrailPoint[] {
  const { flagstoneSpacing } = CONFIG.world.trail;
  const { radius } = CONFIG.world.viewpoint;
  const steps = 160;
  const positions: TrailPoint[] = [];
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
      if (distanceToViewpoint(x, z) >= radius + 0.35) {
        positions.push({ x, z });
      }
      nextStone += flagstoneSpacing;
    }
    traveled += length;
    previous = point;
  }
  return positions;
}
