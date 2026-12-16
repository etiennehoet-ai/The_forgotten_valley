import * as THREE from 'three';
import { CONFIG } from '../config';
import { smoothstep, valueNoise2D } from '../utils/math';
import { createRandom, type SeededRandom } from '../utils/random';
import { bambooCoreFactor } from './Bamboo';
import { mergeParts, paintGeometryColor, refreshInstances } from './meshUtils';
import {
  distanceToPath,
  distanceToTrail,
  distanceToViewpoint,
  pathCenterX,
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
    parts.push(paintGeometryColor(stem, stemColor));

    const head = new THREE.OctahedronGeometry(0.06, 0);
    head.scale(1.15, 0.7, 1.15);
    head.translate(dx * 2.2, height, dz * 2.2);
    parts.push(paintGeometryColor(head, headColor));
  }

  return mergeParts(parts, 'Unable to build wildflower geometry');
}

/** Low-frequency meadow patches: values near 0 are thin ground, near 1 are dense meadows. */
function meadowPatchNoise(x: number, z: number): number {
  return valueNoise2D(x * 0.085 + 7.7, z * 0.085 - 3.4);
}

/** Darker forest-floor patches where grass stays thinner and shorter. */
function forestFloorFactor(x: number, z: number): number {
  return smoothstep(0.5, 0.8, valueNoise2D(x * 0.045 + 11.3, z * 0.045 + 4.7));
}

interface MeadowSpot {
  x: number;
  y: number;
  z: number;
  pathDistance: number;
}

/** Extra tufts sit this far from the path edge, on both sides, near the gate and the spawn. */
const ENTRANCE_EDGE_MIN = 2;
const ENTRANCE_EDGE_MAX = 3;

/**
 * Grass tufts in patches: dense meadows, thin areas, a fuller fringe along the path,
 * thinner growth inside bamboo grove cores and on the darker forest floor. Wildflowers
 * grow in the densest meadows, away from grove cores. Instanced, no shadows, no collider.
 */
export function createGrass(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Grass';

  const { tufts, entranceTufts, flowers } = CONFIG.world.grass;
  const { halfWidth } = CONFIG.world.path;
  const { halfWidth: trailHalfWidth } = CONFIG.world.trail;
  const { radius: viewpointRadius } = CONFIG.world.viewpoint;
  const { halfX, minZ, maxZ } = CONFIG.world.bounds;

  /** Ground height when the spot is clear of the trail, terrace, temple and steep slopes; null otherwise. */
  const clearGroundHeight = (x: number, z: number, trailGap: number): number | null => {
    if (distanceToTrail(x, z) < trailHalfWidth + trailGap) return null;
    if (distanceToViewpoint(x, z) < viewpointRadius + 0.6) return null;
    // Keep the temple platform and stairs clear.
    if (Math.abs(x - TEMPLE_X) < 9.5 && Math.abs(z - TEMPLE_Z) < 7.5) return null;
    const y = terrainHeight(x, z);
    return y <= 11.5 ? y : null;
  };

  /** Picks a free spot on the valley floor, or null when the spot is on the path, trail, terrace or temple. */
  const sampleSpot = (rng: SeededRandom, pathGap: number, trailGap: number): MeadowSpot | null => {
    // Keep grass away from the steep outer slopes.
    const x = rng.range(-(halfX - 12), halfX - 12);
    const z = rng.range(minZ + 4, maxZ - 4);
    const pathDistance = distanceToPath(x, z);
    if (pathDistance < halfWidth + pathGap) return null;
    const y = clearGroundHeight(x, z, trailGap);
    if (y === null) return null;
    return { x, y, z, pathDistance };
  };

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // Grass tufts.
  const tuftRng = createRandom(6421);
  const tuftMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  const tuftMesh = new THREE.InstancedMesh(createTuftGeometry(), tuftMaterial, tufts + entranceTufts);
  tuftMesh.name = 'GrassTufts';

  /** Writes one tuft: random size, yaw and dry or green tint from the meadow patch. */
  const writeTuft = (index: number, x: number, y: number, z: number, patch: number, rng: SeededRandom): void => {
    const tall = smoothstep(0.5, 0.8, patch);
    const scale = rng.range(0.75, 1.25) * (0.85 + 0.55 * tall);
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
    dummy.scale.set(scale, scale * rng.range(0.85, 1.25), scale);
    dummy.updateMatrix();
    tuftMesh.setMatrixAt(index, dummy.matrix);

    const dry = valueNoise2D(x * 0.2 - 6.1, z * 0.2 + 2.4);
    if (dry > 0.58) {
      color.setHSL(rng.range(0.13, 0.2), rng.range(0.32, 0.46), rng.range(0.36, 0.5));
    } else if (patch < 0.45) {
      color.setHSL(rng.range(0.22, 0.3), rng.range(0.36, 0.5), rng.range(0.24, 0.34));
    } else {
      color.setHSL(rng.range(0.19, 0.28), rng.range(0.36, 0.52), rng.range(0.28, 0.44));
    }
    tuftMesh.setColorAt(index, color);
  };

  let placed = 0;
  let attempts = 0;
  while (placed < tufts && attempts < tufts * 14) {
    attempts++;
    const spot = sampleSpot(tuftRng, 0.4, 0.5);
    if (!spot) continue;
    const { x, y, z, pathDistance } = spot;

    const patch = meadowPatchNoise(x, z);
    const nearPath = 1 - smoothstep(halfWidth + 0.5, halfWidth + 6.5, pathDistance);
    const forest = forestFloorFactor(x, z);
    const groveCore = bambooCoreFactor(x, z);
    const accept =
      Math.max(smoothstep(0.34, 0.64, patch), nearPath * 0.8) *
      (1 - forest * 0.45) *
      (1 - groveCore * 0.75);
    if (tuftRng.next() > accept) continue;

    writeTuft(placed, x, y, z, patch, tuftRng);
    placed++;
  }

  // Extra tufts on both sides of the path near the gate and the spawn.
  const entranceRng = createRandom(6422);
  let entrancePlaced = 0;
  let entranceAttempts = 0;
  while (entrancePlaced < entranceTufts && entranceAttempts < entranceTufts * 30) {
    entranceAttempts++;
    const z = entranceRng.range(CONFIG.world.gate.z - 1, CONFIG.world.path.startZ);
    const side = entranceRng.next() < 0.5 ? -1 : 1;
    const offset = halfWidth + entranceRng.range(ENTRANCE_EDGE_MIN, ENTRANCE_EDGE_MAX);
    const x = pathCenterX(z) + side * offset;
    const pathDistance = distanceToPath(x, z);
    if (pathDistance < halfWidth + ENTRANCE_EDGE_MIN) continue;
    if (pathDistance > halfWidth + ENTRANCE_EDGE_MAX + 0.4) continue;
    const y = clearGroundHeight(x, z, 0.5);
    if (y === null) continue;
    if (entranceRng.next() < bambooCoreFactor(x, z) * 0.75) continue;

    writeTuft(placed, x, y, z, meadowPatchNoise(x, z), entranceRng);
    placed++;
    entrancePlaced++;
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
  const flowerMesh = new THREE.InstancedMesh(createFlowerGeometry(), flowerMaterial, flowers);
  flowerMesh.name = 'GrassFlowers';
  const palette: readonly (readonly [number, number, number])[] = [
    [0.96, 0.95, 0.9],
    [1.0, 0.9, 0.45],
    [1.0, 0.72, 0.8],
    [0.82, 0.72, 0.95],
    [1.0, 0.72, 0.4],
  ];
  let flowerPlaced = 0;
  let flowerAttempts = 0;
  while (flowerPlaced < flowers && flowerAttempts < flowers * 20) {
    flowerAttempts++;
    const spot = sampleSpot(flowerRng, 0.7, 0.7);
    if (!spot) continue;
    const { x, y, z } = spot;

    const groveCore = bambooCoreFactor(x, z);
    if (groveCore > 0.5) continue;
    const accept =
      smoothstep(0.56, 0.82, meadowPatchNoise(x, z)) *
      (1 - forestFloorFactor(x, z) * 0.7) *
      (1 - groveCore * 0.8);
    if (flowerRng.next() > accept) continue;

    const scale = flowerRng.range(0.8, 1.3);
    dummy.position.set(x, y, z);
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
