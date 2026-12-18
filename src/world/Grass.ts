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

interface StemSpec {
  x: number;
  z: number;
  height: number;
  /** Direction of the lean, around the vertical axis. */
  angle: number;
  lean: number;
  radius: number;
}

interface FlowerHeadSpec {
  petals: number;
  length: number;
  width: number;
  /** Height of the petal tip above its base: cups the flower. */
  lift: number;
  /** Blunt, rounded petal tip (poppy) instead of a pointed one (daisy). */
  round: boolean;
  centerRadius: number;
  centerColor: THREE.Color;
  angleOffset: number;
}

const PLANT_COLOR = new THREE.Color(0.3, 0.4, 0.22);
const PETAL_COLOR = new THREE.Color(1, 1, 1);
const WILDFLOWER_CENTER_COLOR = new THREE.Color(0.95, 0.74, 0.26);
const POPPY_CENTER_COLOR = new THREE.Color(0.12, 0.08, 0.05);
const POPPY_BUD_COLOR = new THREE.Color(0.55, 0.6, 0.32);
/** Stems start this far below the plant origin, so the base stays buried on slopes. */
const FLOWER_BASE_SINK = 0.02;

/**
 * Paints a plant part and marks its share of the instance tint:
 * 1 = petal or bud (takes the flower colour), 0 = stem, leaf or center (keeps its colour).
 */
function paintFlowerPart(
  geometry: THREE.BufferGeometry,
  color: THREE.Color,
  tint: number,
): THREE.BufferGeometry {
  const count = geometry.attributes.position.count;
  geometry.setAttribute('aFlowerTint', new THREE.BufferAttribute(new Float32Array(count).fill(tint), 1));
  return paintGeometryColor(geometry, color);
}

/** Merges the plant parts and sinks the base so it stays buried on slopes. */
function mergePlant(parts: THREE.BufferGeometry[], errorMessage: string): THREE.BufferGeometry {
  const geometry = mergeParts(parts, errorMessage);
  geometry.translate(0, -FLOWER_BASE_SINK, 0);
  return geometry;
}

const STEM_TILT = 1.6;

/** Tilt of the stem axis around X and Z, from its lean direction. */
function stemTilt(stem: StemSpec): { x: number; z: number } {
  return {
    x: Math.cos(stem.angle) * stem.lean * STEM_TILT,
    z: Math.sin(stem.angle) * stem.lean * STEM_TILT,
  };
}

/** Point on a leaning stem at fraction f of its height (0 = base, 1 = tip). */
function stemPoint(stem: StemSpec, f: number): THREE.Vector3 {
  const tilt = stemTilt(stem);
  const h = stem.height * f;
  return new THREE.Vector3(
    stem.x + h * Math.sin(tilt.x),
    h * Math.cos(tilt.x) * Math.cos(tilt.z),
    stem.z + h * Math.cos(tilt.x) * Math.sin(tilt.z),
  );
}

/** Adds a thin leaning stem and returns its tip. */
function addStem(parts: THREE.BufferGeometry[], stem: StemSpec): THREE.Vector3 {
  const tilt = stemTilt(stem);
  const geometry = new THREE.ConeGeometry(stem.radius, stem.height, 4).toNonIndexed();
  geometry.translate(0, stem.height / 2, 0);
  geometry.rotateZ(-tilt.x);
  geometry.rotateX(tilt.z);
  geometry.translate(stem.x, 0, stem.z);
  parts.push(paintFlowerPart(geometry, PLANT_COLOR, 0));
  return stemPoint(stem, 1);
}

type Point3 = [number, number, number];

/** Petal row: [position along the length (0..1), half width (share of width), height (share of lift)]. */
const PETAL_ROWS: readonly (readonly [number, number, number])[] = [
  [0, 0.22, 0],
  [0.45, 0.5, 0.4],
  [0.8, 0.42, 0.85],
];

/**
 * Petal or leaf in the XZ plane, pointing along +Z and cupped upward.
 * round = false: pointed tip; round = true: blunt, rounded tip (poppy).
 */
function createPetalGeometry(
  length: number,
  width: number,
  lift: number,
  round: boolean,
): THREE.BufferGeometry {
  const rows: Point3[][] = PETAL_ROWS.map(([along, halfWidth, height]) => [
    [-width * halfWidth, lift * height, length * along],
    [width * halfWidth, lift * height, length * along],
  ]);
  const tip: Point3[] = round
    ? [
        [-width * 0.18, lift, length],
        [width * 0.18, lift, length],
      ]
    : [[0, lift, length]];
  const positions: number[] = [];
  const pushTriangle = (a: Point3, b: Point3, c: Point3): void => {
    positions.push(...a, ...b, ...c);
  };
  for (let i = 0; i < rows.length - 1; i++) {
    const [left0, right0] = rows[i];
    const [left1, right1] = rows[i + 1];
    pushTriangle(left0, right0, right1);
    pushTriangle(left0, right1, left1);
  }
  const [lastLeft, lastRight] = rows[rows.length - 1];
  if (round) {
    pushTriangle(lastLeft, lastRight, tip[1]);
    pushTriangle(lastLeft, tip[1], tip[0]);
  } else {
    pushTriangle(lastLeft, lastRight, tip[0]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  // Zero UVs: keeps the same attribute set as the cone and sphere parts for merging.
  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2),
  );
  geometry.computeVertexNormals();
  return geometry;
}

/** Adds small curved leaves spread around the plant base. */
function addBasalLeaves(
  parts: THREE.BufferGeometry[],
  rng: SeededRandom,
  count: number,
  length: number,
  width: number,
): void {
  const start = rng.range(0, Math.PI * 2);
  for (let i = 0; i < count; i++) {
    const leaf = createPetalGeometry(length * rng.range(0.8, 1.15), width, length * 0.2, false);
    leaf.rotateX(-rng.range(0.35, 0.8));
    leaf.rotateY(start + (i / count) * Math.PI * 2 + rng.range(-0.3, 0.3));
    leaf.translate(rng.range(-0.012, 0.012), 0.015, rng.range(-0.012, 0.012));
    parts.push(paintFlowerPart(leaf, PLANT_COLOR, 0));
  }
}

/** Adds one small leaf along a stem, pointing outward. */
function addStemLeaf(
  parts: THREE.BufferGeometry[],
  stem: StemSpec,
  f: number,
  length: number,
  rng: SeededRandom,
): void {
  const point = stemPoint(stem, f);
  const leaf = createPetalGeometry(length, length * 0.3, length * 0.15, false);
  leaf.rotateX(-rng.range(0.3, 0.7));
  const side = rng.next() < 0.5 ? 1 : -1;
  leaf.rotateY(stem.angle + side * rng.range(0.6, 2.2));
  leaf.translate(point.x, point.y, point.z);
  parts.push(paintFlowerPart(leaf, PLANT_COLOR, 0));
}

/** Adds a ring of petals around a small center at the given point. */
function addFlowerHead(
  parts: THREE.BufferGeometry[],
  at: THREE.Vector3,
  spec: FlowerHeadSpec,
  rng: SeededRandom,
): void {
  for (let i = 0; i < spec.petals; i++) {
    const petal = createPetalGeometry(
      spec.length * rng.range(0.85, 1.12),
      spec.width,
      spec.lift,
      spec.round,
    );
    petal.rotateY(spec.angleOffset + (i / spec.petals) * Math.PI * 2 + rng.range(-0.16, 0.16));
    petal.translate(at.x, at.y, at.z);
    parts.push(paintFlowerPart(petal, PETAL_COLOR, 1));
  }
  const center = new THREE.IcosahedronGeometry(spec.centerRadius, 0);
  center.scale(1, 0.65, 1);
  center.translate(at.x, at.y + spec.centerRadius * 0.2, at.z);
  parts.push(paintFlowerPart(center, spec.centerColor, 0));
}

/** Adds a closed bud at the given point. */
function addBud(
  parts: THREE.BufferGeometry[],
  at: THREE.Vector3,
  radius: number,
  color: THREE.Color,
  tint: number,
): void {
  const bud = new THREE.IcosahedronGeometry(radius, 0);
  bud.scale(0.85, 1.35, 0.85);
  bud.translate(at.x, at.y + radius * 0.6, at.z);
  parts.push(paintFlowerPart(bud, color, tint));
}

/** Wildflower 1: daisy-like, two stems with narrow pointed petals around a yellow center. */
function createDaisyGeometry(): THREE.BufferGeometry {
  const rng = createRandom(4477);
  const parts: THREE.BufferGeometry[] = [];
  const stems: StemSpec[] = [
    { x: 0, z: 0, height: rng.range(0.32, 0.42), angle: rng.range(0, Math.PI * 2), lean: rng.range(0.05, 0.12), radius: 0.008 },
    { x: rng.range(-0.05, 0.05), z: rng.range(-0.05, 0.05), height: rng.range(0.22, 0.3), angle: rng.range(0, Math.PI * 2), lean: rng.range(0.06, 0.14), radius: 0.007 },
  ];
  for (const stem of stems) {
    addFlowerHead(
      parts,
      addStem(parts, stem),
      {
        petals: 6,
        length: 0.04,
        width: 0.018,
        lift: 0.012,
        round: false,
        centerRadius: 0.011,
        centerColor: WILDFLOWER_CENTER_COLOR,
        angleOffset: rng.range(0, Math.PI * 2),
      },
      rng,
    );
  }
  addBasalLeaves(parts, rng, 4, 0.1, 0.026);
  return mergePlant(parts, 'Unable to build daisy geometry');
}

/** Wildflower 2: three short stems with cup-shaped blossoms and rounded petals. */
function createCupFlowerGeometry(): THREE.BufferGeometry {
  const rng = createRandom(4479);
  const parts: THREE.BufferGeometry[] = [];
  const count = 3;
  for (let i = 0; i < count; i++) {
    const stem: StemSpec = {
      x: rng.range(-0.05, 0.05),
      z: rng.range(-0.05, 0.05),
      height: rng.range(0.2, 0.34),
      angle: (i / count) * Math.PI * 2 + rng.range(-0.4, 0.4),
      lean: rng.range(0.06, 0.14),
      radius: 0.007,
    };
    addFlowerHead(
      parts,
      addStem(parts, stem),
      {
        petals: 5,
        length: 0.034,
        width: 0.03,
        lift: 0.024,
        round: true,
        centerRadius: 0.01,
        centerColor: WILDFLOWER_CENTER_COLOR,
        angleOffset: rng.range(0, Math.PI * 2),
      },
      rng,
    );
  }
  addBasalLeaves(parts, rng, 4, 0.09, 0.028);
  return mergePlant(parts, 'Unable to build cup flower geometry');
}

/** Wildflower 3: two stems carrying small buds along the top and a few leaves. */
function createBudSpikeGeometry(): THREE.BufferGeometry {
  const rng = createRandom(4480);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 2; i++) {
    const stem: StemSpec = {
      x: rng.range(-0.04, 0.04),
      z: rng.range(-0.04, 0.04),
      height: rng.range(0.26, 0.4),
      angle: (i / 2) * Math.PI * 2 + rng.range(-0.5, 0.5),
      lean: rng.range(0.04, 0.1),
      radius: 0.007,
    };
    addStem(parts, stem);
    for (let b = 0; b < 4; b++) {
      const at = stemPoint(stem, 0.55 + b * 0.14);
      const side = b % 2 === 0 ? 1 : -1;
      const sideAngle = stem.angle + Math.PI / 2;
      const offset = new THREE.Vector3(
        at.x + Math.cos(sideAngle) * 0.012 * side,
        at.y,
        at.z + Math.sin(sideAngle) * 0.012 * side,
      );
      addBud(parts, offset, 0.011, PETAL_COLOR, 1);
    }
    addStemLeaf(parts, stem, 0.3, 0.08, rng);
  }
  addBasalLeaves(parts, rng, 3, 0.09, 0.024);
  return mergePlant(parts, 'Unable to build bud spike geometry');
}

/** Poppy 1: one open four-petal flower, one closed bud on a shorter stem, basal leaves. */
function createPoppySingleGeometry(): THREE.BufferGeometry {
  const rng = createRandom(4481);
  const parts: THREE.BufferGeometry[] = [];
  const open: StemSpec = {
    x: 0,
    z: 0,
    height: rng.range(0.34, 0.44),
    angle: rng.range(0, Math.PI * 2),
    lean: rng.range(0.05, 0.11),
    radius: 0.008,
  };
  addFlowerHead(
    parts,
    addStem(parts, open),
    {
      petals: 4,
      length: 0.06,
      width: 0.056,
      lift: 0.022,
      round: true,
      centerRadius: 0.014,
      centerColor: POPPY_CENTER_COLOR,
      angleOffset: rng.range(0, Math.PI * 2),
    },
    rng,
  );
  const budStem: StemSpec = {
    x: rng.range(-0.05, 0.05),
    z: rng.range(-0.05, 0.05),
    height: rng.range(0.2, 0.28),
    angle: rng.range(0, Math.PI * 2),
    lean: rng.range(0.06, 0.14),
    radius: 0.007,
  };
  addBud(parts, addStem(parts, budStem), 0.016, POPPY_BUD_COLOR, 0);
  addStemLeaf(parts, open, 0.35, 0.11, rng);
  addBasalLeaves(parts, rng, 4, 0.13, 0.034);
  return mergePlant(parts, 'Unable to build poppy geometry');
}

/** Poppy 2: two open flowers on stems of different heights, basal leaves. */
function createPoppyPairGeometry(): THREE.BufferGeometry {
  const rng = createRandom(4482);
  const parts: THREE.BufferGeometry[] = [];
  const heights = [rng.range(0.36, 0.46), rng.range(0.24, 0.32)];
  for (let i = 0; i < 2; i++) {
    const stem: StemSpec = {
      x: rng.range(-0.05, 0.05),
      z: rng.range(-0.05, 0.05),
      height: heights[i],
      angle: (i / 2) * Math.PI * 2 + rng.range(-0.5, 0.5),
      lean: rng.range(0.05, 0.12),
      radius: 0.008,
    };
    addFlowerHead(
      parts,
      addStem(parts, stem),
      {
        petals: 4,
        length: 0.054,
        width: 0.05,
        lift: 0.02,
        round: true,
        centerRadius: 0.012,
        centerColor: POPPY_CENTER_COLOR,
        angleOffset: rng.range(0, Math.PI * 2),
      },
      rng,
    );
    if (i === 0) addStemLeaf(parts, stem, 0.35, 0.1, rng);
  }
  addBasalLeaves(parts, rng, 3, 0.12, 0.032);
  return mergePlant(parts, 'Unable to build poppy pair geometry');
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
    side: THREE.DoubleSide,
  });
  // Same wind as the grass, with the same uniform objects, so both move in one wave.
  // The color_vertex patch needs vertexColors and instance colors (setColorAt on every mesh):
  // it fails at compile time if either is missing, instead of silently turning flowers white.
  // Re-check it together with the wind patch on Three upgrades.
  flowerMaterial.onBeforeCompile = (shader) => {
    injectWind(shader, wind, FLOWER_WIND_BEGIN_GLSL);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFlowerTint;')
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
  // Stems, leaves and centers keep their own colour; only petals and buds take the flower tint.
  vColor.rgb = mix( color, color * instanceColor.rgb, aFlowerTint );`,
      );
  };
  flowerMaterial.customProgramCacheKey = () => 'wildflower-wind-v2';
  const flowerVariants = [createDaisyGeometry, createCupFlowerGeometry, createBudSpikeGeometry].map(
    (build, index) => {
      const mesh = new THREE.InstancedMesh(build(), flowerMaterial, flowers);
      mesh.name = `GrassFlowers-${index}`;
      mesh.onBeforeRender = syncWindTime;
      return mesh;
    },
  );
  const flowerCounts = flowerVariants.map(() => 0);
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
    const variant = flowerRng.int(0, flowerVariants.length - 1);
    const mesh = flowerVariants[variant];
    const index = flowerCounts[variant]++;
    mesh.setMatrixAt(index, dummy.matrix);
    const tint = palette[flowerRng.int(0, palette.length - 1)];
    const shade = flowerRng.range(0.82, 1.04);
    color.setRGB(tint[0] * shade, tint[1] * shade, tint[2] * shade);
    mesh.setColorAt(index, color);
    flowerPlaced++;
  }
  flowerVariants.forEach((mesh, index) => {
    mesh.count = flowerCounts[index];
    refreshInstances(mesh);
    group.add(mesh);
  });

  // Poppies in the dense meadows: mostly red, with a few white and yellow ones.
  const poppyRng = createRandom(9134);
  const poppyVariants = [createPoppySingleGeometry, createPoppyPairGeometry].map((build, index) => {
    const mesh = new THREE.InstancedMesh(build(), flowerMaterial, meadowFlowers);
    mesh.name = `MeadowPoppies-${index}`;
    mesh.onBeforeRender = syncWindTime;
    return mesh;
  });
  const poppyCounts = poppyVariants.map(() => 0);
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
    const variant = poppyRng.int(0, poppyVariants.length - 1);
    const mesh = poppyVariants[variant];
    const index = poppyCounts[variant]++;
    mesh.setMatrixAt(index, dummy.matrix);
    const tint = poppyPalette[poppyRng.int(0, poppyPalette.length - 1)];
    const shade = poppyRng.range(0.82, 1.04);
    color.setRGB(tint[0] * shade, tint[1] * shade, tint[2] * shade);
    mesh.setColorAt(index, color);
    poppyPlaced++;
  }
  poppyVariants.forEach((mesh, index) => {
    mesh.count = poppyCounts[index];
    refreshInstances(mesh);
    group.add(mesh);
  });

  return group;
}
