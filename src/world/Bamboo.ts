import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { createRandom } from '../utils/random';
import { pathCenterX, TEMPLE_X, TEMPLE_Z, terrainHeight } from './terrainData';

interface Grove {
  zMin: number;
  zMax: number;
  side: 1 | -1;
  near: number;
  far: number;
}

const GROVES: readonly Grove[] = [
  { zMin: 6, zMax: 38, side: -1, near: 8.5, far: 24 },
  { zMin: -30, zMax: -2, side: -1, near: 8.5, far: 22 },
  { zMin: -12, zMax: 22, side: 1, near: 9, far: 24 },
];

interface Stalk {
  x: number;
  y: number;
  z: number;
  height: number;
  radius: number;
  tiltX: number;
  tiltZ: number;
  yaw: number;
  hue: number;
}

/** A small sprig of drooping bamboo blades, instanced as leaf clusters. */
function createLeafSprigGeometry(): THREE.BufferGeometry {
  const rng = createRandom(3301);
  const blades: THREE.BufferGeometry[] = [];
  const bladeCount = 5;

  for (let i = 0; i < bladeCount; i++) {
    const blade = new THREE.PlaneGeometry(0.95, 0.2, 1, 1);
    blade.translate(0.475, 0, 0);
    blade.rotateZ(-rng.range(0.25, 0.55));
    blade.rotateY((i / bladeCount) * Math.PI * 2 + rng.range(-0.25, 0.25));
    blades.push(blade);
  }

  const merged = mergeGeometries(blades, false);
  for (const blade of blades) {
    blade.dispose();
  }
  if (!merged) {
    throw new Error('Unable to build bamboo leaf geometry');
  }
  return merged;
}

/**
 * Bamboo groves on both sides of the path. Stalks and leaf clusters are instanced.
 * Bamboo is light decoration: it has no physics collider.
 */
export function createBamboo(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Bamboo';

  const rng = createRandom(5271);
  const { stalks: stalkCount, clustersPerStalk } = CONFIG.world.bamboo;
  const { minZ, maxZ, halfX } = CONFIG.world.bounds;
  const stalks: Stalk[] = [];

  let attempts = 0;
  while (stalks.length < stalkCount && attempts < stalkCount * 30) {
    attempts++;
    const grove = GROVES[rng.int(0, GROVES.length - 1)];
    const z = rng.range(grove.zMin, grove.zMax);
    if (z < minZ + 2 || z > maxZ - 2) continue;
    const x = pathCenterX(z) + grove.side * rng.range(grove.near, grove.far);
    if (Math.abs(x) > halfX - 3) continue;
    if (Math.hypot(x - TEMPLE_X, z - TEMPLE_Z) < 18) continue;
    const groundY = terrainHeight(x, z);
    if (groundY > 11.5) continue;

    stalks.push({
      x,
      y: groundY - 0.05,
      z,
      height: rng.range(6, 11),
      radius: rng.range(0.05, 0.085),
      tiltX: rng.range(-0.05, 0.05),
      tiltZ: rng.range(-0.05, 0.05),
      yaw: rng.range(0, Math.PI * 2),
      hue: rng.range(0.16, 0.23),
    });
  }

  const stalkGeometry = new THREE.CylinderGeometry(0.85, 1, 1, 6, 1);
  stalkGeometry.translate(0, 0.5, 0);
  const stalkMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
  const stalkMesh = new THREE.InstancedMesh(stalkGeometry, stalkMaterial, stalks.length);
  stalkMesh.name = 'BambooStalks';
  stalkMesh.castShadow = true;
  stalkMesh.receiveShadow = true;

  const leafGeometry = createLeafSprigGeometry();
  const leafMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const leafMesh = new THREE.InstancedMesh(
    leafGeometry,
    leafMaterial,
    stalks.length * clustersPerStalk,
  );
  leafMesh.name = 'BambooLeaves';
  leafMesh.castShadow = true;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let leafIndex = 0;

  stalks.forEach((stalk, index) => {
    dummy.position.set(stalk.x, stalk.y, stalk.z);
    dummy.rotation.set(stalk.tiltX, stalk.yaw, stalk.tiltZ);
    dummy.scale.set(stalk.radius, stalk.height, stalk.radius);
    dummy.updateMatrix();
    stalkMesh.setMatrixAt(index, dummy.matrix);
    color.setHSL(stalk.hue, 0.42, 0.36 + (stalk.height - 6) * 0.016);
    stalkMesh.setColorAt(index, color);

    for (let cluster = 0; cluster < clustersPerStalk; cluster++) {
      const heightRatio = rng.range(0.55, 0.99);
      const angle = rng.range(0, Math.PI * 2);
      const spread = rng.range(0.25, 1.0);
      dummy.position.set(
        stalk.x + Math.cos(angle) * spread,
        stalk.y + stalk.height * heightRatio,
        stalk.z + Math.sin(angle) * spread,
      );
      dummy.rotation.set(
        rng.range(-0.5, 0.5),
        rng.range(0, Math.PI * 2),
        rng.range(-0.5, 0.5),
      );
      const scale = rng.range(0.7, 1.25);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      leafMesh.setMatrixAt(leafIndex, dummy.matrix);
      color.setHSL(rng.range(0.22, 0.29), rng.range(0.4, 0.55), rng.range(0.22, 0.33));
      leafMesh.setColorAt(leafIndex, color);
      leafIndex++;
    }
  });

  stalkMesh.instanceMatrix.needsUpdate = true;
  leafMesh.instanceMatrix.needsUpdate = true;
  if (stalkMesh.instanceColor) {
    stalkMesh.instanceColor.needsUpdate = true;
  }
  if (leafMesh.instanceColor) {
    leafMesh.instanceColor.needsUpdate = true;
  }

  group.add(stalkMesh, leafMesh);
  return group;
}
