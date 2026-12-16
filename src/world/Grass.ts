import * as THREE from 'three';
import { CONFIG } from '../config';
import { smoothstep, valueNoise2D } from '../utils/math';
import { createRandom } from '../utils/random';
import { bambooCoreFactor } from './Bamboo';
import { mergeParts, refreshInstances } from './meshUtils';
import {
  distanceToPath,
  distanceToTrail,
  distanceToViewpoint,
  TEMPLE_X,
  TEMPLE_Z,
  terrainHeight,
} from './terrainData';

/** Small tuft made of a few bent triangle blades. */
function createTuftGeometry(): THREE.BufferGeometry {
  const rng = createRandom(2211);
  const blades: THREE.BufferGeometry[] = [];

  for (let i = 0; i < 6; i++) {
    const height = rng.range(0.28, 0.5);
    const width = rng.range(0.05, 0.08);
    const angle = rng.range(0, Math.PI * 2);
    const bend = rng.range(0.08, 0.22);
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const px = -dz;
    const pz = dx;

    const blade = new THREE.BufferGeometry();
    blade.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          -px * width, 0, -pz * width,
          px * width, 0, pz * width,
          dx * bend, height, dz * bend,
        ],
        3,
      ),
    );
    blade.computeVertexNormals();
    blades.push(blade);
  }

  return mergeParts(blades, 'Unable to build grass tuft geometry');
}

/** Paint a single color on every vertex of a geometry. */
function paintSolid(geometry: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const colors = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < geometry.attributes.position.count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Small wildflower: three thin stems topped with tiny blossom heads. */
function createFlowerGeometry(): THREE.BufferGeometry {
  const rng = createRandom(4477);
  const parts: THREE.BufferGeometry[] = [];
  const stemColor = new THREE.Color(0.33, 0.48, 0.24);
  const headColor = new THREE.Color(1, 1, 1);

  for (let i = 0; i < 3; i++) {
    const height = rng.range(0.32, 0.52);
    const angle = (i / 3) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const lean = rng.range(0.04, 0.14);
    const dx = Math.cos(angle) * lean;
    const dz = Math.sin(angle) * lean;

    const stem = new THREE.ConeGeometry(0.018, height, 3).toNonIndexed();
    stem.translate(0, height / 2, 0);
    stem.rotateZ(-dx * 1.6);
    stem.rotateX(dz * 1.6);
    paintSolid(stem, stemColor);
    parts.push(stem);

    const head = new THREE.OctahedronGeometry(0.06, 0);
    head.scale(1.15, 0.7, 1.15);
    head.translate(dx * 2.2, height, dz * 2.2);
    paintSolid(head, headColor);
    parts.push(head);
  }

  return mergeParts(parts, 'Unable to build wildflower geometry');
}

/**
 * Grass tufts in patches: dense meadows, thin areas, a fringe along the path
 * and shorter growth on the darker forest floor. Wildflowers grow in the densest
 * meadows. Instanced, no shadows and no collider.
 */
export function createGrass(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Grass';

  const { tufts, flowers } = CONFIG.world.grass;
  const { halfWidth } = CONFIG.world.path;
  const { halfWidth: trailHalfWidth } = CONFIG.world.trail;
  const { radius: viewpointRadius } = CONFIG.world.viewpoint;
  const { halfX, minZ, maxZ } = CONFIG.world.bounds;

  const isClear = (x: number, z: number, pathGap: number, trailGap: number): boolean => {
    if (distanceToPath(x, z) < halfWidth + pathGap) return false;
    if (distanceToTrail(x, z) < trailHalfWidth + trailGap) return false;
    if (distanceToViewpoint(x, z) < viewpointRadius + 0.6) return false;
    // Keep the temple platform and stairs clear.
    if (Math.abs(x - TEMPLE_X) < 9.5 && Math.abs(z - TEMPLE_Z) < 7.5) return false;
    return terrainHeight(x, z) <= 11.5;
  };

  // Grass tufts.
  const tuftRng = createRandom(6421);
  const tuftMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  const tuftMesh = new THREE.InstancedMesh(createTuftGeometry(), tuftMaterial, tufts);
  tuftMesh.name = 'GrassTufts';

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let placed = 0;
  let attempts = 0;

  while (placed < tufts && attempts < tufts * 14) {
    attempts++;
    // Keep grass away from the steep outer slopes.
    const x = tuftRng.range(-(halfX - 12), halfX - 12);
    const z = tuftRng.range(minZ + 4, maxZ - 4);
    const pathDistance = distanceToPath(x, z);
    if (!isClear(x, z, 0.4, 0.5)) continue;
    const y = terrainHeight(x, z);

    // Patchy meadows: dense patches, thin areas, a fuller fringe along the path,
    // and thinner growth inside bamboo grove cores.
    const patch = valueNoise2D(x * 0.085 + 7.7, z * 0.085 - 3.4);
    const nearPath = 1 - smoothstep(halfWidth + 0.5, halfWidth + 6.5, pathDistance);
    const forest = smoothstep(0.5, 0.8, valueNoise2D(x * 0.045 + 11.3, z * 0.045 + 4.7));
    const groveCore = bambooCoreFactor(x, z);
    const accept =
      Math.max(smoothstep(0.34, 0.64, patch), nearPath * 0.8) *
      (1 - forest * 0.45) *
      (1 - groveCore * 0.75);
    if (tuftRng.next() > accept) continue;

    const tall = smoothstep(0.5, 0.8, patch);
    const scale = tuftRng.range(0.75, 1.25) * (0.85 + 0.55 * tall);
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, tuftRng.range(0, Math.PI * 2), 0);
    dummy.scale.set(scale, scale * tuftRng.range(0.85, 1.25), scale);
    dummy.updateMatrix();
    tuftMesh.setMatrixAt(placed, dummy.matrix);

    const dry = valueNoise2D(x * 0.2 - 6.1, z * 0.2 + 2.4);
    if (dry > 0.58) {
      color.setHSL(tuftRng.range(0.13, 0.2), tuftRng.range(0.32, 0.46), tuftRng.range(0.36, 0.5));
    } else if (patch < 0.45) {
      color.setHSL(tuftRng.range(0.22, 0.3), tuftRng.range(0.36, 0.5), tuftRng.range(0.24, 0.34));
    } else {
      color.setHSL(tuftRng.range(0.19, 0.28), tuftRng.range(0.36, 0.52), tuftRng.range(0.28, 0.44));
    }
    tuftMesh.setColorAt(placed, color);
    placed++;
  }

  tuftMesh.count = placed;
  refreshInstances(tuftMesh);
  group.add(tuftMesh);

  // Wildflowers in the densest meadow patches.
  const flowerRng = createRandom(9133);
  const flowerMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.9,
  });
  const flowerMesh = new THREE.InstancedMesh(
    createFlowerGeometry(),
    flowerMaterial,
    flowers,
  );
  flowerMesh.name = 'GrassFlowers';
  const palette = [
    [0.96, 0.95, 0.9],
    [1.0, 0.9, 0.45],
    [1.0, 0.72, 0.8],
    [0.82, 0.72, 0.95],
    [1.0, 0.72, 0.4],
  ];
  let flowerPlaced = 0;
  attempts = 0;
  while (flowerPlaced < flowers && attempts < flowers * 20) {
    attempts++;
    const x = flowerRng.range(-(halfX - 12), halfX - 12);
    const z = flowerRng.range(minZ + 4, maxZ - 4);
    if (!isClear(x, z, 0.7, 0.7)) continue;
    const patch = valueNoise2D(x * 0.085 + 7.7, z * 0.085 - 3.4);
    const forest = smoothstep(0.5, 0.8, valueNoise2D(x * 0.045 + 11.3, z * 0.045 + 4.7));
    const groveCore = bambooCoreFactor(x, z);
    if (groveCore > 0.5) continue;
    const accept = smoothstep(0.56, 0.82, patch) * (1 - forest * 0.7) * (1 - groveCore * 0.8);
    if (flowerRng.next() > accept) continue;

    const scale = flowerRng.range(0.8, 1.3);
    dummy.position.set(x, terrainHeight(x, z), z);
    dummy.rotation.set(0, flowerRng.range(0, Math.PI * 2), 0);
    dummy.scale.set(scale, scale * flowerRng.range(0.85, 1.2), scale);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(flowerPlaced, dummy.matrix);
    const tint = palette[flowerRng.int(0, palette.length - 1)];
    color.setRGB(tint[0], tint[1], tint[2]);
    flowerMesh.setColorAt(flowerPlaced, color);
    flowerPlaced++;
  }
  flowerMesh.count = flowerPlaced;
  refreshInstances(flowerMesh);
  group.add(flowerMesh);

  return group;
}
