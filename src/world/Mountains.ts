import * as THREE from 'three';
import { CONFIG } from '../config';
import { valueNoise2D } from '../utils/math';
import { createRandom } from '../utils/random';
import { mergeParts } from './meshUtils';

interface MountainBand {
  count: number;
  seed: number;
  distance: readonly [number, number];
  radius: readonly [number, number];
  height: readonly [number, number];
  baseY: number;
  /** Extra height toward the back of the valley (-z). */
  backBoost: number;
  material: THREE.Material;
  extraPeaks?: readonly Peak[];
}

interface Peak {
  angle: number;
  distance: number;
  radius: number;
  height: number;
  seed: number;
}

/** Tall hero peaks behind the temple that frame the valley. */
const HERO_PEAKS: readonly Peak[] = [
  { angle: -Math.PI / 2 - 0.26, distance: 156, radius: 78, height: 94, seed: 611 },
  { angle: -Math.PI / 2 + 0.19, distance: 162, radius: 72, height: 86, seed: 733 },
];

/**
 * Jagged low-poly mountain: rings of vertices from the base up to a single peak.
 */
function createMountainGeometry(radius: number, height: number, seed: number): THREE.BufferGeometry {
  const sectors = 10;
  const levels = [0, 0.2, 0.42, 0.64, 0.84, 1];
  const peakX = (valueNoise2D(seed, 3.1) - 0.5) * radius * 0.3;
  const peakZ = (valueNoise2D(seed, 7.7) - 0.5) * radius * 0.3;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < levels.length; r++) {
    const t = levels[r];
    for (let s = 0; s < sectors; s++) {
      const angle = (s / sectors) * Math.PI * 2;
      const ridge =
        0.72 +
        0.5 * valueNoise2D(Math.cos(angle) * 1.6 + seed, Math.sin(angle) * 1.6 + seed * 1.7);
      const ringRadius = t === 1 ? 0 : radius * Math.pow(1 - t, 1.1) * ridge;
      const wobble =
        t === 1
          ? 0
          : (valueNoise2D(seed + r * 2.3, angle * 1.9 + seed) - 0.5) *
            height *
            0.12 *
            (1 - Math.pow(t, 4));
      positions.push(
        Math.cos(angle) * ringRadius + peakX * t,
        height * t + wobble,
        Math.sin(angle) * ringRadius + peakZ * t,
      );
    }
  }

  for (let r = 0; r < levels.length - 1; r++) {
    for (let s = 0; s < sectors; s++) {
      const a = r * sectors + s;
      const b = r * sectors + ((s + 1) % sectors);
      const c = (r + 1) * sectors + s;
      const d = (r + 1) * sectors + ((s + 1) % sectors);
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Three continuous rings of low-poly mountains around the valley: green foothills
 * just past the terrain, a taller near range, and a far blue range fading into fog.
 * Peaks in each band are merged into one mesh to keep draw calls low.
 */
export function createMountains(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Mountains';

  const { foothillCount, nearCount, farCount, centerZ } = CONFIG.world.mountains;
  const foothillMaterial = new THREE.MeshStandardMaterial({
    color: 0x527262,
    roughness: 1,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  const nearMaterial = new THREE.MeshStandardMaterial({
    color: 0x5f8176,
    roughness: 1,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  const farMaterial = new THREE.MeshStandardMaterial({
    color: 0x93aebd,
    roughness: 1,
    flatShading: true,
    side: THREE.DoubleSide,
  });

  const bands: readonly MountainBand[] = [
    {
      count: foothillCount,
      seed: 2711,
      distance: [94, 118],
      radius: [26, 40],
      height: [14, 24],
      baseY: -5,
      backBoost: 0.25,
      material: foothillMaterial,
    },
    {
      count: nearCount,
      seed: 4107,
      distance: [134, 158],
      radius: [52, 74],
      height: [46, 66],
      baseY: -8,
      backBoost: 0.3,
      material: nearMaterial,
      extraPeaks: HERO_PEAKS,
    },
    {
      count: farCount,
      seed: 9203,
      distance: [184, 214],
      radius: [76, 100],
      height: [74, 100],
      baseY: -10,
      backBoost: 0.3,
      material: farMaterial,
    },
  ];

  for (const band of bands) {
    const rng = createRandom(band.seed);
    const parts: THREE.BufferGeometry[] = [];
    const peaks: Peak[] = [];

    for (let i = 0; i < band.count; i++) {
      const angle = (i / band.count) * Math.PI * 2 + rng.range(-0.1, 0.1);
      const back = Math.max(0, -Math.sin(angle));
      const front = Math.max(0, Math.sin(angle) - 0.3);
      peaks.push({
        angle,
        distance: rng.range(band.distance[0], band.distance[1]),
        radius: rng.range(band.radius[0], band.radius[1]),
        height:
          rng.range(band.height[0], band.height[1]) *
          (1 + band.backBoost * back) *
          (1 - 0.14 * front),
        seed: band.seed + i * 17.3,
      });
    }
    if (band.extraPeaks) {
      peaks.push(...band.extraPeaks);
    }

    for (const peak of peaks) {
      const geometry = createMountainGeometry(peak.radius, peak.height, peak.seed);
      geometry.rotateY(rng.range(0, Math.PI * 2));
      geometry.translate(
        Math.cos(peak.angle) * peak.distance,
        band.baseY,
        centerZ + Math.sin(peak.angle) * peak.distance,
      );
      parts.push(geometry);
    }

    const merged = mergeParts(parts, 'Unable to build mountain range geometry');
    const mesh = new THREE.Mesh(merged, band.material);
    mesh.name = 'MountainRange';
    group.add(mesh);
  }

  return group;
}
