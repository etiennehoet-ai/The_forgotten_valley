import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import type { Physics } from '../physics/Physics';
import { clamp } from '../utils/math';
import { createRandom } from '../utils/random';
import { pathCenterX, terrainHeight } from './terrainData';

interface TreeVariant {
  trunk: THREE.BufferGeometry;
  canopy: THREE.BufferGeometry;
}

interface TreeSpot {
  z: number;
  side: 1 | -1;
  offset: number;
  variant: number;
  scale: number;
}

const TREE_SPOTS: readonly TreeSpot[] = [
  { z: 30, side: -1, offset: 8.5, variant: 1, scale: 1.0 },
  { z: 15, side: 1, offset: 7.0, variant: 0, scale: 1.0 },
  { z: 4, side: -1, offset: 6.8, variant: 1, scale: 0.92 },
  { z: -8, side: 1, offset: 6.6, variant: 2, scale: 1.05 },
  { z: -22, side: -1, offset: 6.8, variant: 0, scale: 0.96 },
  { z: -34, side: 1, offset: 7.2, variant: 1, scale: 1.08 },
  { z: -24, side: 1, offset: 13.5, variant: 0, scale: 1.15 },
  { z: -4, side: -1, offset: 14.5, variant: 2, scale: 1.1 },
  { z: -42, side: -1, offset: 9.5, variant: 1, scale: 1.0 },
];

function createTreeVariant(seed: number): TreeVariant {
  const rng = createRandom(seed);

  // Trunk with two short branches, merged into one geometry.
  const trunkParts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.2, 0.36, 3.8, 7, 1);
  trunk.translate(0, 1.9, 0);
  trunkParts.push(trunk);

  for (let i = 0; i < 2; i++) {
    const branch = new THREE.CylinderGeometry(0.08, 0.15, 1.7, 5, 1);
    branch.translate(0, 0.85, 0);
    branch.rotateZ(rng.range(0.5, 0.9) * (i === 0 ? 1 : -1));
    branch.rotateY(rng.range(0, Math.PI * 2));
    branch.translate(0, rng.range(2.4, 3.1), 0);
    trunkParts.push(branch);
  }

  const trunkGeometry = mergeGeometries(trunkParts, false);
  for (const part of trunkParts) {
    part.dispose();
  }
  if (!trunkGeometry) {
    throw new Error('Unable to build tree trunk geometry');
  }

  // Canopy made of overlapping flattened icosahedron blobs.
  const canopyParts: THREE.BufferGeometry[] = [];
  const blobCount = 6;
  for (let i = 0; i < blobCount; i++) {
    const blob = new THREE.IcosahedronGeometry(1, 1);
    const angle = (i / blobCount) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const ring = i === 0 ? 0 : rng.range(0.9, 1.6);
    const radius = i === 0 ? rng.range(1.9, 2.2) : rng.range(1.2, 1.65);
    const centerY = i === 0 ? rng.range(4.9, 5.3) : rng.range(3.8, 5.2);
    blob.scale(radius, radius * 0.72, radius);
    blob.rotateY(rng.range(0, Math.PI * 2));
    blob.translate(Math.cos(angle) * ring, centerY, Math.sin(angle) * ring);
    canopyParts.push(blob);
  }

  const canopyGeometry = mergeGeometries(canopyParts, false);
  for (const part of canopyParts) {
    part.dispose();
  }
  if (!canopyGeometry) {
    throw new Error('Unable to build tree canopy geometry');
  }

  // Vertical color gradient: darker under the canopy, lighter on top.
  const position = canopyGeometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const dark = new THREE.Color(0x3f5a32);
  const light = new THREE.Color(0x6f8f4d);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const t = clamp((position.getY(i) - 3.0) / 3.4, 0, 1);
    color.copy(dark).lerp(light, t);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  canopyGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  canopyGeometry.computeVertexNormals();
  canopyGeometry.computeBoundingSphere();

  return { trunk: trunkGeometry, canopy: canopyGeometry };
}

/**
 * A few trees on the valley floor and near the temple. Trunks have cylinder colliders.
 */
export function createTrees(physics: Physics): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Trees';

  const variants = [createTreeVariant(1801), createTreeVariant(2707), createTreeVariant(3613)];
  const trunkMaterial = new THREE.MeshStandardMaterial({
    color: 0x5c4632,
    roughness: 0.95,
    flatShading: true,
  });
  const canopyMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    flatShading: true,
  });

  const rng = createRandom(4471);
  const spots = TREE_SPOTS.slice(0, CONFIG.world.trees.count);

  for (const spot of spots) {
    const variant = variants[spot.variant % variants.length];
    const x = pathCenterX(spot.z) + spot.side * spot.offset;
    const y = terrainHeight(x, spot.z) - 0.1;
    const yaw = rng.range(0, Math.PI * 2);

    const trunk = new THREE.Mesh(variant.trunk, trunkMaterial);
    trunk.position.set(x, y, spot.z);
    trunk.rotation.y = yaw;
    trunk.scale.setScalar(spot.scale);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    trunk.name = 'TreeTrunk';

    const canopy = new THREE.Mesh(variant.canopy, canopyMaterial);
    canopy.position.copy(trunk.position);
    canopy.rotation.y = yaw;
    canopy.scale.setScalar(spot.scale);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    canopy.name = 'TreeCanopy';

    group.add(trunk, canopy);
    physics.addCylinder(x, y + 1.7 * spot.scale, spot.z, 0.36 * spot.scale, 1.7 * spot.scale);
  }

  return group;
}
