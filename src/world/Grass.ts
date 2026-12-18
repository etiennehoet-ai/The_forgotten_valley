import * as THREE from 'three';
import { CONFIG } from '../config';
import { smoothstep, valueNoise2D } from '../utils/math';
import { createRandom, type SeededRandom } from '../utils/random';
import { bambooCoreFactor } from './Bamboo';
import { mergeParts, paintGeometryColor, refreshInstances } from './meshUtils';
import { createWindClock, createWindUniforms, injectWind } from './wind';
import {
  distanceToPath,
  distanceToTrail,
  distanceToViewpoint,
  pathCenterX,
  TEMPLE_X,
  TEMPLE_Z,
  terrainHeight,
} from './terrainData';

interface BladeRing {
  count: number;
  angleOffset: number;
  /** Minimum and maximum of each value, in metres. */
  root: readonly [number, number];
  height: readonly [number, number];
  lean: readonly [number, number];
  halfWidth: readonly [number, number];
}

/** Outer ring: tall blades leaning out. Inner ring: short upright blades filling the core. */
const TUFT_RINGS: readonly BladeRing[] = [
  {
    count: 20,
    angleOffset: 0,
    root: [0.03, 0.1],
    height: [0.36, 0.66],
    lean: [0.09, 0.3],
    halfWidth: [0.012, 0.02],
  },
  {
    count: 14,
    angleOffset: 0.4,
    root: [0.005, 0.05],
    height: [0.2, 0.42],
    lean: [0.015, 0.08],
    halfWidth: [0.01, 0.016],
  },
];

const BLADE_LEVELS = 3;
/** Blade normal tilt away from vertical, toward the outside of the tuft. */
const BLADE_NORMAL_TILT = 0.35;
/** Raw linear vertex colours, multiplied by the instance tint set in writeTuft. */
const TUFT_BASE_COLOR: readonly [number, number, number] = [0.44, 0.49, 0.4];
const TUFT_TIP_COLOR: readonly [number, number, number] = [0.8, 0.82, 0.72];
/** Blade roots start this far below the tuft origin, so the base stays buried on slopes. */
const TUFT_BASE_SINK = 0.05;
/** Half-distance between the terrain samples that give each tuft its slope. */
const TUFT_SLOPE_SAMPLE = 0.45;
const UP = new THREE.Vector3(0, 1, 0);

// Wind sway: done in the vertex shader, so the GPU bends grass and flowers with no CPU work.
// The wave is shared with bamboo leaves (see wind.ts), so every plant moves in one gust.
const TUFT_WIND_BEGIN_GLSL = /* glsl */ `
#ifdef USE_INSTANCING
  // The bend grows with height above the buried root, so the base stays in the ground.
  float windBend = clamp((transformed.y + ${TUFT_BASE_SINK}) * 1.6, 0.0, 1.0);
  transformed.xz += windOffset(windBend, instanceMatrix[3].xyz, instanceMatrix[0].xyz, instanceMatrix[2].xyz);
#endif
`;
/** Flower stems top out near 0.55 m: this factor reaches a full bend at the blossom. */
const FLOWER_BEND_SCALE = 2.0;
const FLOWER_WIND_BEGIN_GLSL = /* glsl */ `
#ifdef USE_INSTANCING
  // The bend grows from the stem root to the blossom, so the base stays in the ground.
  float windBend = clamp(transformed.y * ${FLOWER_BEND_SCALE.toFixed(1)}, 0.0, 1.0);
  transformed.xz += windOffset(windBend, instanceMatrix[3].xyz, instanceMatrix[0].xyz, instanceMatrix[2].xyz);
#endif
`;

/**
 * Tuft of real 3D blades: each blade is a tapered strip bent outward, arranged in two
 * rings around the base, so the tuft keeps its volume from any view.
 */
function createTuftGeometry(): THREE.BufferGeometry {
  const rng = createRandom(2211);
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const [baseR, baseG, baseB] = TUFT_BASE_COLOR;
  const [tipR, tipG, tipB] = TUFT_TIP_COLOR;

  for (const ring of TUFT_RINGS) {
    for (let i = 0; i < ring.count; i++) {
      const angle = (i / ring.count) * Math.PI * 2 + ring.angleOffset + rng.range(-0.28, 0.28);
      const outwardX = Math.cos(angle);
      const outwardZ = Math.sin(angle);
      const root = rng.range(ring.root[0], ring.root[1]);
      const height = rng.range(ring.height[0], ring.height[1]);
      const lean = rng.range(ring.lean[0], ring.lean[1]);
      const halfWidth = rng.range(ring.halfWidth[0], ring.halfWidth[1]);
      const twist = rng.range(-0.45, 0.45);
      const base = positions.length / 3;
      const normalLength = Math.hypot(
        outwardX * BLADE_NORMAL_TILT,
        1,
        outwardZ * BLADE_NORMAL_TILT,
      );
      const normalX = (outwardX * BLADE_NORMAL_TILT) / normalLength;
      const normalY = 1 / normalLength;
      const normalZ = (outwardZ * BLADE_NORMAL_TILT) / normalLength;

      for (let l = 0; l < BLADE_LEVELS; l++) {
        const t = l / (BLADE_LEVELS - 1);
        const curve = t * t;
        const radial = root + lean * curve;
        const centerX = outwardX * radial;
        const centerZ = outwardZ * radial;
        // The blade drops slightly toward the tip while it widens the bend.
        const y = height * (t - 0.14 * curve * t) - TUFT_BASE_SINK;
        const width = halfWidth * (1 - 0.92 * t);
        // Blade width turns around the vertical axis along its height.
        const acrossAngle = angle + twist * t;
        const acrossX = -Math.sin(acrossAngle);
        const acrossZ = Math.cos(acrossAngle);

        positions.push(
          centerX - acrossX * width,
          y,
          centerZ - acrossZ * width,
          centerX + acrossX * width,
          y,
          centerZ + acrossZ * width,
        );
        normals.push(normalX, normalY, normalZ, normalX, normalY, normalZ);
        const r = baseR + (tipR - baseR) * t;
        const g = baseG + (tipG - baseG) * t;
        const b = baseB + (tipB - baseB) * t;
        colors.push(r, g, b, r, g, b);
      }

      for (let l = 0; l < BLADE_LEVELS - 1; l++) {
        const a = base + l * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}

/** Small wildflower: three thin stems topped with tiny blossom heads. */
function createFlowerGeometry(): THREE.BufferGeometry {
  const rng = createRandom(4477);
  const parts: THREE.BufferGeometry[] = [];
  const stemColor = new THREE.Color(0.3, 0.38, 0.22);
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

    const head = new THREE.OctahedronGeometry(0.045, 0);
    head.scale(1.15, 0.7, 1.15);
    head.translate(dx * 2.2, height, dz * 2.2);
    parts.push(paintGeometryColor(head, headColor));
  }

  return mergeParts(parts, 'Unable to build wildflower geometry');
}

/** Red poppy: three thin stems topped with flat, wide blossoms. */
function createPoppyGeometry(): THREE.BufferGeometry {
  const rng = createRandom(4478);
  const parts: THREE.BufferGeometry[] = [];
  const stemColor = new THREE.Color(0.28, 0.36, 0.2);
  const headColor = new THREE.Color(1, 1, 1);

  for (let i = 0; i < 3; i++) {
    const height = rng.range(0.3, 0.5);
    const angle = (i / 3) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const lean = rng.range(0.04, 0.12);
    const dx = Math.cos(angle) * lean;
    const dz = Math.sin(angle) * lean;

    const stem = new THREE.ConeGeometry(0.012, height, 3).toNonIndexed();
    stem.translate(0, height / 2, 0);
    stem.rotateZ(-dx * 1.6);
    stem.rotateX(dz * 1.6);
    parts.push(paintGeometryColor(stem, stemColor));

    const head = new THREE.OctahedronGeometry(0.05, 0);
    head.scale(1.35, 0.42, 1.35);
    head.translate(dx * 2.2, height, dz * 2.2);
    parts.push(paintGeometryColor(head, headColor));
  }

  return mergeParts(parts, 'Unable to build poppy geometry');
}

/** Shared muted flower tints (linear RGB): cream and soft yellow. */
const FLOWER_CREAM: readonly [number, number, number] = [0.82, 0.8, 0.72];
const FLOWER_YELLOW: readonly [number, number, number] = [0.82, 0.74, 0.44];

/** Low-frequency meadow patches: values near 0 are thin ground, near 1 are dense meadows. */
function meadowPatchNoise(x: number, z: number): number {
  return valueNoise2D(x * 0.085 + 7.7, z * 0.085 - 3.4);
}

/** Darker forest-floor patches where grass stays thinner and shorter. */
function forestFloorFactor(x: number, z: number): number {
  return smoothstep(0.5, 0.8, valueNoise2D(x * 0.045 + 11.3, z * 0.045 + 4.7));
}

interface MeadowZone {
  x: number;
  z: number;
  radius: number;
}

/**
 * Dense meadow patches: open spots near the path and the trail, away from grove cores and
 * tree trunks. Extra tufts and poppies pack these discs on top of the scattered grass.
 */
const MEADOW_ZONES: readonly MeadowZone[] = [
  { x: 4, z: 12, radius: 4.5 },
  { x: -1, z: -8, radius: 4.5 },
  { x: 5, z: -28, radius: 4.5 },
  { x: -16, z: 9, radius: 4 },
];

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

  const { tufts, entranceTufts, flowers, meadowTufts, meadowFlowers } = CONFIG.world.grass;
  const { halfWidth } = CONFIG.world.path;
  const { halfWidth: trailHalfWidth } = CONFIG.world.trail;
  const { radius: viewpointRadius } = CONFIG.world.viewpoint;
  const { halfX, minZ, maxZ } = CONFIG.world.bounds;

  /** True when a point is clear of the path, trail, viewpoint, temple and high slopes. */
  const isClearGround = (x: number, z: number, pathGap: number, trailGap: number): boolean => {
    if (distanceToPath(x, z) < halfWidth + pathGap) return false;
    if (distanceToTrail(x, z) < trailHalfWidth + trailGap) return false;
    if (distanceToViewpoint(x, z) < viewpointRadius + 0.6) return false;
    // Keep the temple platform and stairs clear.
    if (Math.abs(x - TEMPLE_X) < 9.5 && Math.abs(z - TEMPLE_Z) < 7.5) return false;
    return terrainHeight(x, z) <= 11.5;
  };

  /** Picks a free spot on the valley floor, or null when the spot is on the path, trail, terrace or temple. */
  const sampleSpot = (rng: SeededRandom, pathGap: number, trailGap: number): MeadowSpot | null => {
    // Keep grass away from the steep outer slopes.
    const x = rng.range(-(halfX - 12), halfX - 12);
    const z = rng.range(minZ + 4, maxZ - 4);
    if (!isClearGround(x, z, pathGap, trailGap)) return null;
    return { x, y: terrainHeight(x, z), z, pathDistance: distanceToPath(x, z) };
  };

  /** Picks a point in a random dense meadow zone, thinned out toward the zone edge; null when rejected. */
  const sampleMeadowPoint = (
    rng: SeededRandom,
    edgeStart: number,
    edgeEnd: number,
  ): { x: number; z: number } | null => {
    const zone = MEADOW_ZONES[rng.int(0, MEADOW_ZONES.length - 1)];
    const angle = rng.range(0, Math.PI * 2);
    const radius = zone.radius * Math.sqrt(rng.next());
    if (rng.next() < smoothstep(edgeStart, edgeEnd, radius / zone.radius)) return null;
    return { x: zone.x + Math.cos(angle) * radius, z: zone.z + Math.sin(angle) * radius };
  };

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const surfaceNormal = new THREE.Vector3();

  // Grass tufts: real 3D blades, vertex-colour gradient tinted per instance.
  // Lambert (diffuse only) is enough for blades and much cheaper per pixel.
  const tuftRng = createRandom(6421);
  const tuftMaterial = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  const wind = createWindUniforms();
  // Keep the blade normal pointing up on both faces: remove the line where Three's
  // Lambert shader flips normals on back faces (`normal_fragment_begin` chunk).
  // The include is not resolved yet here, so replace it with the patched chunk source.
  // Wind uniforms are injected in the vertex stage (see wind.ts).
  // Re-check these patches if Three is upgraded.
  tuftMaterial.onBeforeCompile = (shader) => {
    injectWind(shader, wind, TUFT_WIND_BEGIN_GLSL);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''),
    );
  };
  tuftMaterial.customProgramCacheKey = () => 'grass-tuft-blades';
  const tuftMesh = new THREE.InstancedMesh(
    createTuftGeometry(),
    tuftMaterial,
    tufts + entranceTufts + meadowTufts,
  );
  tuftMesh.name = 'GrassTufts';
  // One uniform write per frame; the vertex shader does the rest.
  const syncWindTime = createWindClock(wind);
  tuftMesh.onBeforeRender = syncWindTime;

  /**
   * Writes one tuft: tilted with the ground slope, random size, yaw and tint from the meadow
   * patch. Dense-meadow tufts are taller and fresher green, with no dry yellow tint.
   */
  const writeTuft = (
    index: number,
    x: number,
    y: number,
    z: number,
    patch: number,
    rng: SeededRandom,
    denseMeadow = false,
  ): void => {
    const slopeX =
      (terrainHeight(x + TUFT_SLOPE_SAMPLE, z) - terrainHeight(x - TUFT_SLOPE_SAMPLE, z)) /
      (2 * TUFT_SLOPE_SAMPLE);
    const slopeZ =
      (terrainHeight(x, z + TUFT_SLOPE_SAMPLE) - terrainHeight(x, z - TUFT_SLOPE_SAMPLE)) /
      (2 * TUFT_SLOPE_SAMPLE);
    surfaceNormal.set(-slopeX, 1, -slopeZ).normalize();

    const tall = smoothstep(0.5, 0.8, patch);
    const scale = denseMeadow
      ? rng.range(0.95, 1.35)
      : rng.range(0.75, 1.25) * (0.85 + 0.55 * tall);
    dummy.position.set(x, y, z);
    dummy.quaternion.setFromUnitVectors(UP, surfaceNormal);
    dummy.rotateY(rng.range(0, Math.PI * 2));
    dummy.scale.set(scale, scale * rng.range(0.85, 1.25), scale);
    dummy.updateMatrix();
    tuftMesh.setMatrixAt(index, dummy.matrix);

    // Linear-space HSL (Three's working colour space), tuned with the vertex gradient above.
    // Muted, varied greens (olive to straw) so the tufts match the natural terrain palette.
    const dry = valueNoise2D(x * 0.2 - 6.1, z * 0.2 + 2.4);
    if (denseMeadow) {
      color.setHSL(rng.range(0.2, 0.29), rng.range(0.3, 0.42), rng.range(0.26, 0.37));
    } else if (dry > 0.58) {
      color.setHSL(rng.range(0.11, 0.18), rng.range(0.26, 0.38), rng.range(0.26, 0.37));
    } else if (patch < 0.45) {
      color.setHSL(rng.range(0.17, 0.26), rng.range(0.26, 0.38), rng.range(0.17, 0.25));
    } else {
      color.setHSL(rng.range(0.14, 0.25), rng.range(0.26, 0.4), rng.range(0.2, 0.32));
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

  // Extra tufts on both sides of the path near the gate and the spawn. A separate
  // generator keeps the main layout unchanged. The band is open ground: the trail
  // starts at z = 14, the temple is far south and bamboo stays 5.2 m clear of the path.
  const entranceRng = createRandom(6422);
  for (let i = 0; i < entranceTufts; i++) {
    const z = entranceRng.range(CONFIG.world.gate.z - 1, CONFIG.world.path.startZ);
    const side = entranceRng.next() < 0.5 ? -1 : 1;
    const offset = halfWidth + entranceRng.range(ENTRANCE_EDGE_MIN, ENTRANCE_EDGE_MAX);
    const x = pathCenterX(z) + side * offset;
    writeTuft(placed, x, terrainHeight(x, z), z, meadowPatchNoise(x, z), entranceRng);
    placed++;
  }

  // Dense meadow patches: extra tufts packed into the open discs, on top of the scattered ones.
  const meadowRng = createRandom(6423);
  let meadowPlaced = 0;
  let meadowAttempts = 0;
  while (meadowPlaced < meadowTufts && meadowAttempts < meadowTufts * 12) {
    meadowAttempts++;
    const point = sampleMeadowPoint(meadowRng, 0.65, 1.0);
    if (!point) continue;
    const { x, z } = point;
    if (!isClearGround(x, z, 0.4, 0.5)) continue;
    if (bambooCoreFactor(x, z) > 0.5) continue;
    if (forestFloorFactor(x, z) > 0.6) continue;
    writeTuft(placed, x, terrainHeight(x, z), z, 1, meadowRng, true);
    placed++;
    meadowPlaced++;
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
  // Same wind as the grass, with the same uniform objects, so both move in one wave.
  flowerMaterial.onBeforeCompile = (shader) => {
    injectWind(shader, wind, FLOWER_WIND_BEGIN_GLSL);
  };
  flowerMaterial.customProgramCacheKey = () => 'wildflower-wind';
  const flowerMesh = new THREE.InstancedMesh(createFlowerGeometry(), flowerMaterial, flowers);
  flowerMesh.name = 'GrassFlowers';
  flowerMesh.onBeforeRender = syncWindTime;
  // Muted wildflower tints (linear RGB), close to the terrain palette.
  const palette: readonly (readonly [number, number, number])[] = [
    FLOWER_CREAM,
    FLOWER_YELLOW,
    [0.82, 0.62, 0.63],
    [0.66, 0.6, 0.74],
    [0.8, 0.62, 0.42],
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
    const shade = flowerRng.range(0.82, 1.04);
    color.setRGB(tint[0] * shade, tint[1] * shade, tint[2] * shade);
    flowerMesh.setColorAt(flowerPlaced, color);
    flowerPlaced++;
  }
  flowerMesh.count = flowerPlaced;
  refreshInstances(flowerMesh);
  group.add(flowerMesh);

  // Poppies in the dense meadows: mostly red, with a few white and yellow ones.
  const poppyRng = createRandom(9134);
  const poppyMesh = new THREE.InstancedMesh(createPoppyGeometry(), flowerMaterial, meadowFlowers);
  poppyMesh.name = 'MeadowPoppies';
  poppyMesh.onBeforeRender = syncWindTime;
  const poppyRed: readonly [number, number, number] = [0.58, 0.14, 0.1];
  const poppyPalette: readonly (readonly [number, number, number])[] = [
    poppyRed,
    poppyRed,
    poppyRed,
    FLOWER_CREAM,
    FLOWER_YELLOW,
  ];
  let poppyPlaced = 0;
  let poppyAttempts = 0;
  while (poppyPlaced < meadowFlowers && poppyAttempts < meadowFlowers * 20) {
    poppyAttempts++;
    const point = sampleMeadowPoint(poppyRng, 0.6, 0.95);
    if (!point) continue;
    const { x, z } = point;
    if (!isClearGround(x, z, 0.7, 0.7)) continue;
    if (bambooCoreFactor(x, z) > 0.5) continue;
    if (forestFloorFactor(x, z) > 0.6) continue;
    const y = terrainHeight(x, z);
    const scale = poppyRng.range(0.85, 1.2);
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, poppyRng.range(0, Math.PI * 2), 0);
    dummy.scale.set(scale, scale * poppyRng.range(0.9, 1.25), scale);
    dummy.updateMatrix();
    poppyMesh.setMatrixAt(poppyPlaced, dummy.matrix);
    const tint = poppyPalette[poppyRng.int(0, poppyPalette.length - 1)];
    const shade = poppyRng.range(0.82, 1.04);
    color.setRGB(tint[0] * shade, tint[1] * shade, tint[2] * shade);
    poppyMesh.setColorAt(poppyPlaced, color);
    poppyPlaced++;
  }
  poppyMesh.count = poppyPlaced;
  refreshInstances(poppyMesh);
  group.add(poppyMesh);

  return group;
}
