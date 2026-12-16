import * as THREE from 'three';
import { CONFIG } from '../config';
import { createRandom } from '../utils/random';
import { mergeParts, refreshInstances } from './meshUtils';
import { OUTCROPS } from './Rocks';
import { TREE_SPOTS } from './Trees';
import {
  distanceToPath,
  distanceToTrail,
  distanceToViewpoint,
  isInsideBounds,
  pathCenterX,
  TEMPLE_X,
  TEMPLE_Z,
  terrainHeight,
  trailPoint,
} from './terrainData';

/** Low wide shrub made of three merged flattened blobs. */
function createShrubGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const blobs = [
    { x: 0, y: 0.42, z: 0, sx: 0.85, sy: 0.55, sz: 0.85 },
    { x: 0.55, y: 0.3, z: 0.15, sx: 0.55, sy: 0.4, sz: 0.55 },
    { x: -0.5, y: 0.28, z: -0.2, sx: 0.5, sy: 0.38, sz: 0.5 },
  ];
  for (const blob of blobs) {
    const geometry = new THREE.IcosahedronGeometry(1, 1);
    geometry.scale(blob.sx, blob.sy, blob.sz);
    geometry.translate(blob.x, blob.y, blob.z);
    parts.push(geometry);
  }
  return mergeParts(parts, 'Unable to build shrub geometry');
}

/**
 * Low bush clumps in small groups: under trees, at rock bases, along path edges
 * and around the temple plateau. Two shapes, instanced, no physics collider.
 */
export function createBushes(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Bushes';

  const { count } = CONFIG.world.bushes;
  const { halfWidth, startZ } = CONFIG.world.path;
  const rng = createRandom(8123);
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    flatShading: true,
  });

  const roundMesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    material,
    count,
  );
  roundMesh.name = 'BushClumps';
  roundMesh.castShadow = true;
  roundMesh.receiveShadow = true;
  const shrubMesh = new THREE.InstancedMesh(createShrubGeometry(), material, count);
  shrubMesh.name = 'BushShrubs';
  shrubMesh.castShadow = true;
  shrubMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let roundPlaced = 0;
  let shrubPlaced = 0;
  const total = (): number => roundPlaced + shrubPlaced;

  const gateZ = CONFIG.world.gate.z;
  const gateX = pathCenterX(gateZ);
  const junction = trailPoint(0);
  const spawnZ = CONFIG.world.path.spawnZ;

  const isOpen = (x: number, z: number): boolean => {
    if (!isInsideBounds(x, z, 2)) return false;
    if (distanceToTrail(x, z) < 1.8) return false;
    if (distanceToViewpoint(x, z) < 4.5) return false;
    if (Math.hypot(x - gateX, z - gateZ) < 4.5) return false;
    if (Math.hypot(x - junction.x, z - junction.z) < 3.5) return false;
    if (Math.hypot(x, z - spawnZ) < 4) return false;
    return terrainHeight(x, z) <= 11;
  };

  const place = (x: number, z: number, scale: number, wide: boolean): void => {
    const y = terrainHeight(x, z);
    if (wide) {
      dummy.position.set(x, y + 0.05, z);
      dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
      dummy.scale.set(
        scale * rng.range(0.95, 1.25),
        scale * rng.range(0.75, 1.0),
        scale * rng.range(0.95, 1.25),
      );
      dummy.updateMatrix();
      shrubMesh.setMatrixAt(shrubPlaced, dummy.matrix);
      color.setHSL(rng.range(0.18, 0.27), rng.range(0.35, 0.5), rng.range(0.24, 0.34));
      shrubMesh.setColorAt(shrubPlaced, color);
      shrubPlaced++;
    } else {
      dummy.position.set(x, y + scale * 0.32, z);
      dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
      dummy.scale.set(
        scale * rng.range(0.85, 1.15),
        scale * rng.range(0.65, 0.85),
        scale * rng.range(0.85, 1.15),
      );
      dummy.updateMatrix();
      roundMesh.setMatrixAt(roundPlaced, dummy.matrix);
      color.setHSL(rng.range(0.23, 0.31), rng.range(0.38, 0.52), rng.range(0.22, 0.31));
      roundMesh.setColorAt(roundPlaced, color);
      roundPlaced++;
    }
  };

  const tryPlace = (x: number, z: number, minScale: number, maxScale: number): boolean => {
    if (total() >= count) return false;
    if (!isOpen(x, z)) return false;
    if (distanceToPath(x, z) < halfWidth + 1.2) return false;
    place(x, z, rng.range(minScale, maxScale), rng.next() < 0.4);
    return true;
  };

  // Small groups under trees.
  for (const tree of TREE_SPOTS) {
    const bushCount = rng.int(1, 2);
    for (let i = 0; i < bushCount; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const radius = rng.range(1.8, 3.2);
      tryPlace(tree.x + Math.cos(angle) * radius, tree.z + Math.sin(angle) * radius, 0.45, 0.8);
    }
  }

  // Small groups at rock outcrop bases.
  for (const outcrop of OUTCROPS) {
    const bushCount = rng.int(1, 2);
    for (let i = 0; i < bushCount; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const radius = rng.range(2.6, 4.0);
      tryPlace(
        outcrop.x + Math.cos(angle) * radius,
        outcrop.z + Math.sin(angle) * radius,
        0.5,
        0.85,
      );
    }
  }

  // Clusters along the path edges, with gaps between them.
  let z = startZ - 1;
  while (z > CONFIG.world.temple.z + 7.5 && total() < count) {
    const side = rng.next() < 0.5 ? -1 : 1;
    const clusterSize = rng.int(1, 3);
    for (let i = 0; i < clusterSize && total() < count; i++) {
      const offset = halfWidth + rng.range(1.6, 4.4) + i * 0.5;
      tryPlace(pathCenterX(z) + side * offset, z + rng.range(-1.2, 1.2), 0.42, 0.82);
    }
    z -= rng.range(3.2, 6.2);
  }

  // A few clumps around the temple plateau, away from the stairs approach.
  for (let i = 0; i < 12 && total() < count; i++) {
    const angle = rng.range(0, Math.PI * 2);
    if (Math.abs(angle - Math.PI / 2) < 0.5) continue;
    const radius = rng.range(16.5, 20);
    tryPlace(
      TEMPLE_X + Math.cos(angle) * radius,
      TEMPLE_Z + Math.sin(angle) * radius,
      0.42,
      0.78,
    );
  }

  // Fill any remaining spots along the path edges.
  let attempts = 0;
  while (total() < count && attempts < 400) {
    attempts++;
    const sampleZ = rng.range(-44, 40);
    const side = rng.next() < 0.5 ? -1 : 1;
    const x = pathCenterX(sampleZ) + side * (halfWidth + rng.range(1.8, 8.5));
    tryPlace(x, sampleZ, 0.42, 0.85);
  }

  roundMesh.count = roundPlaced;
  shrubMesh.count = shrubPlaced;
  refreshInstances(roundMesh, shrubMesh);
  group.add(roundMesh, shrubMesh);
  return group;
}
