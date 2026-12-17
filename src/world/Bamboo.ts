import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Physics } from '../physics/Physics';
import { smoothstep } from '../utils/math';
import { createRandom } from '../utils/random';
import { mergeParts, refreshInstances } from './meshUtils';
import { createWindClock, createWindUniforms, injectWind, type WindUniforms } from './wind';
import {
  distanceToPath,
  distanceToTemple,
  distanceToTrail,
  distanceToViewpoint,
  isInViewpointSightline,
  isInsideBounds,
  pathCenterX,
  terrainHeight,
  trailPoint,
} from './terrainData';

interface Grove {
  x: number;
  z: number;
  radius: number;
  weight: number;
  height: readonly [number, number];
}

/** Bamboo groves: dense cores with sparse fringes, separated by open meadows. */
const GROVES: readonly Grove[] = [
  // West side of the path.
  { x: -13, z: 31, radius: 7.5, weight: 1.0, height: [6, 10.5] },
  { x: -21, z: 23, radius: 5.5, weight: 0.6, height: [5, 8.5] },
  { x: -22, z: 38, radius: 5.5, weight: 0.5, height: [5.5, 9] },
  { x: -30, z: 30, radius: 6, weight: 0.6, height: [5.5, 9.5] },
  { x: -12, z: 3, radius: 6.5, weight: 0.9, height: [6, 11] },
  { x: -21, z: -7, radius: 7, weight: 1.0, height: [7, 11.5] },
  { x: -11, z: -19, radius: 5.5, weight: 0.7, height: [5.5, 9.5] },
  { x: -7, z: -35, radius: 5, weight: 0.6, height: [5, 8.5] },
  { x: -34, z: -40, radius: 6, weight: 0.6, height: [6, 10] },
  // East side of the path.
  { x: 16, z: 36, radius: 5.5, weight: 0.5, height: [5, 9] },
  { x: 13, z: 23, radius: 6.5, weight: 0.9, height: [6, 10] },
  { x: 19, z: 9, radius: 7, weight: 1.0, height: [6.5, 11] },
  { x: 12, z: -5, radius: 5.5, weight: 0.7, height: [5.5, 9] },
  { x: 21, z: -19, radius: 6.5, weight: 0.9, height: [6.5, 11] },
  { x: 23, z: -37, radius: 5.5, weight: 0.6, height: [5.5, 9] },
  { x: 33, z: 2, radius: 6.5, weight: 0.7, height: [6, 10.5] },
  { x: 36, z: -14, radius: 6, weight: 0.6, height: [5.5, 9.5] },
];

/**
 * Strength of the bamboo grove core at a point: 1 in the dense center, 0 outside.
 * Groves keep most stalks within about 65% of their radius; the factor fades from
 * 1 at 35% to 0 at 75% of the radius. Grass and wildflowers thin out in the core.
 */
export function bambooCoreFactor(x: number, z: number): number {
  let core = 0;
  for (const grove of GROVES) {
    const distance = Math.hypot(x - grove.x, z - grove.z) / grove.radius;
    core = Math.max(core, 1 - smoothstep(0.35, 0.75, distance));
  }
  return core;
}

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
  saturation: number;
  lightness: number;
  leafCount: number;
  leafScale: number;
}

/** Stalks at or above this radius get a physics collider; thin and young stalks stay walk-through. */
const THICK_STALK_RADIUS = 0.065;

/** Collider radius as a share of the visual stalk radius, a little thinner to leave room between close stalks. */
const COLLIDER_RADIUS_FACTOR = 0.75;

/** A small sprig of drooping bamboo blades, instanced as leaf clusters. */
function createLeafSprigGeometry(): THREE.BufferGeometry {
  const rng = createRandom(3301);
  const blades: THREE.BufferGeometry[] = [];
  const bladeCount = 5;
  const bladeLength = 0.55;
  const bladeWidth = 0.11;

  for (let i = 0; i < bladeCount; i++) {
    const blade = new THREE.PlaneGeometry(bladeLength, bladeWidth, 1, 1);
    blade.translate(bladeLength / 2, 0, 0);
    blade.rotateZ(-rng.range(0.25, 0.55));
    blade.rotateY((i / bladeCount) * Math.PI * 2 + rng.range(-0.25, 0.25));
    blades.push(blade);
  }

  return mergeParts(blades, 'Unable to build bamboo leaf geometry');
}

/** Leaf clusters shrink away between these camera distances so dense groves stay readable. */
const LEAF_NEAR_FADE_START = 1.5;
const LEAF_NEAR_FADE_END = 4.0;

/** Longest leaf blade in metres: the wind bend reaches full strength at the blade tips. */
const LEAF_BLADE_LENGTH = 0.55;
const LEAF_FADE_GLSL = /* glsl */ `
uniform float leafNearFadeStart;
uniform float leafNearFadeEnd;
`;
/**
 * Leaf clusters share the grass wind (see wind.ts). The bend grows with distance from the
 * cluster attachment, so blade roots stay still and tips sway. The near-camera fade comes
 * after the wind, so a cluster that fades out gets small as a whole instead of swaying.
 */
const LEAF_WIND_BEGIN_GLSL = /* glsl */ `
#ifdef USE_INSTANCING
  float windBend = clamp(length(transformed) / ${LEAF_BLADE_LENGTH.toFixed(2)}, 0.0, 1.0);
  transformed.xz += windOffset(windBend, instanceMatrix[3].xyz, instanceMatrix[0].xyz, instanceMatrix[2].xyz);
#endif
vec3 leafCenterView = (modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
transformed *= smoothstep(leafNearFadeStart, leafNearFadeEnd, length(leafCenterView));
`;

/** Wind, then near-camera fade: used by the leaf material and by its shadow depth material. */
function injectLeafShader(
  shader: Parameters<NonNullable<THREE.Material['onBeforeCompile']>>[0],
  wind: WindUniforms,
  leafFade: { start: { value: number }; end: { value: number } },
): void {
  injectWind(shader, wind, LEAF_WIND_BEGIN_GLSL, LEAF_FADE_GLSL);
  shader.uniforms.leafNearFadeStart = leafFade.start;
  shader.uniforms.leafNearFadeEnd = leafFade.end;
}

/**
 * Bamboo groves on both sides of the path. Stalks and leaf clusters are instanced.
 * Groves have dense cores and sparse fringes; young, mature, tall and old stalks mix.
 * Thick stalks get a thin cylinder collider; thin and young stalks have none.
 */
export function createBamboo(physics: Physics): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Bamboo';

  const rng = createRandom(5271);
  const { stalks: stalkCount } = CONFIG.world.bamboo;
  const gateX = pathCenterX(CONFIG.world.gate.z);
  const junction = trailPoint(0);
  const spawnZ = CONFIG.world.path.spawnZ;
  const totalWeight = GROVES.reduce((sum, grove) => sum + grove.weight, 0);

  const pickGrove = (): Grove => {
    let roll = rng.next() * totalWeight;
    for (const grove of GROVES) {
      roll -= grove.weight;
      if (roll <= 0) return grove;
    }
    return GROVES[GROVES.length - 1];
  };

  const isOpenGround = (x: number, z: number): boolean => {
    if (!isInsideBounds(x, z, 3)) return false;
    if (distanceToTemple(x, z) < 19) return false;
    if (distanceToPath(x, z) < 5.2) return false;
    if (distanceToTrail(x, z) < 2.4) return false;
    if (distanceToViewpoint(x, z) < 5.5) return false;
    if (isInViewpointSightline(x, z, 0.62, 42)) return false;
    if (Math.hypot(x - gateX, z - CONFIG.world.gate.z) < 6.5) return false;
    if (Math.hypot(x - junction.x, z - junction.z) < 5) return false;
    if (Math.hypot(x, z - spawnZ) < 7) return false;
    return terrainHeight(x, z) <= 11.5;
  };

  const stalks: Stalk[] = [];
  let attempts = 0;
  while (stalks.length < stalkCount && attempts < stalkCount * 40) {
    attempts++;
    const grove = pickGrove();
    const core = rng.next() < 0.7;
    const radial = core
      ? Math.sqrt(rng.next()) * 0.65
      : 0.65 + 0.35 * Math.sqrt(rng.next());
    const angle = rng.range(0, Math.PI * 2);
    const x = grove.x + Math.cos(angle) * grove.radius * radial;
    const z = grove.z + Math.sin(angle) * grove.radius * radial;
    if (!isOpenGround(x, z)) continue;

    const baseHeight = rng.range(grove.height[0], grove.height[1]);
    const typeRoll = rng.next();
    let height: number;
    let radius: number;
    let leafCount: number;
    let hue: number;
    let saturation: number;
    let lightness: number;
    let leafScale: number;

    if (typeRoll < 0.18) {
      // Young, short and light stalks.
      height = baseHeight * rng.range(0.38, 0.55);
      radius = rng.range(0.03, 0.05);
      leafCount = rng.int(2, 3);
      hue = rng.range(0.19, 0.25);
      saturation = rng.range(0.4, 0.52);
      lightness = rng.range(0.42, 0.52);
      leafScale = rng.range(0.6, 0.9);
    } else if (typeRoll < 0.6) {
      // Mature stalks.
      height = baseHeight;
      radius = rng.range(0.055, 0.08);
      leafCount = rng.int(4, 5);
      hue = rng.range(0.16, 0.22);
      saturation = rng.range(0.38, 0.48);
      lightness = rng.range(0.34, 0.42);
      leafScale = rng.range(0.8, 1.15);
    } else if (typeRoll < 0.85) {
      // Tall, thick and darker stalks.
      height = baseHeight * rng.range(1.05, 1.22);
      radius = rng.range(0.075, 0.1);
      leafCount = rng.int(5, 6);
      hue = rng.range(0.15, 0.2);
      saturation = rng.range(0.35, 0.45);
      lightness = rng.range(0.3, 0.38);
      leafScale = rng.range(0.95, 1.3);
    } else {
      // Old, slender yellow-green culms.
      height = baseHeight * rng.range(0.78, 0.95);
      radius = rng.range(0.04, 0.06);
      leafCount = rng.int(3, 4);
      hue = rng.range(0.12, 0.17);
      saturation = rng.range(0.36, 0.48);
      lightness = rng.range(0.4, 0.5);
      leafScale = rng.range(0.7, 1.0);
    }

    stalks.push({
      x,
      y: terrainHeight(x, z) - 0.05,
      z,
      height,
      radius,
      tiltX: rng.range(-0.07, 0.07),
      tiltZ: rng.range(-0.07, 0.07),
      yaw: rng.range(0, Math.PI * 2),
      hue,
      saturation,
      lightness,
      leafCount,
      leafScale,
    });
  }

  for (const stalk of stalks) {
    if (stalk.radius < THICK_STALK_RADIUS) continue;
    physics.addCylinder(
      stalk.x,
      stalk.y + stalk.height / 2,
      stalk.z,
      stalk.radius * COLLIDER_RADIUS_FACTOR,
      stalk.height / 2,
    );
  }

  const stalkGeometry = new THREE.CylinderGeometry(0.85, 1, 1, 6, 1);
  stalkGeometry.translate(0, 0.5, 0);
  const stalkMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
  const stalkMesh = new THREE.InstancedMesh(stalkGeometry, stalkMaterial, stalks.length);
  stalkMesh.name = 'BambooStalks';
  stalkMesh.castShadow = true;
  stalkMesh.receiveShadow = true;

  const totalLeaves = stalks.reduce((sum, stalk) => sum + stalk.leafCount, 0);
  const leafGeometry = createLeafSprigGeometry();
  const leafMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const wind = createWindUniforms();
  const leafFade = {
    start: { value: LEAF_NEAR_FADE_START },
    end: { value: LEAF_NEAR_FADE_END },
  };
  leafMaterial.onBeforeCompile = (shader) => injectLeafShader(shader, wind, leafFade);
  leafMaterial.customProgramCacheKey = () => 'bamboo-leaves-wind';
  // Shadows follow the swaying leaves: the depth pass runs the same wind vertex code.
  const leafDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  leafDepthMaterial.onBeforeCompile = (shader) => injectLeafShader(shader, wind, leafFade);
  leafDepthMaterial.customProgramCacheKey = () => 'bamboo-leaves-depth-wind';
  const leafMesh = new THREE.InstancedMesh(leafGeometry, leafMaterial, totalLeaves);
  leafMesh.name = 'BambooLeaves';
  leafMesh.castShadow = true;
  leafMesh.customDepthMaterial = leafDepthMaterial;
  const syncWindTime = createWindClock(wind);
  leafMesh.onBeforeRender = syncWindTime;
  // The shadow pass runs before the color pass: refresh the clock there too, so both agree.
  leafMesh.onBeforeShadow = syncWindTime;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let leafIndex = 0;

  stalks.forEach((stalk, index) => {
    dummy.position.set(stalk.x, stalk.y, stalk.z);
    dummy.rotation.set(stalk.tiltX, stalk.yaw, stalk.tiltZ);
    dummy.scale.set(stalk.radius, stalk.height, stalk.radius);
    dummy.updateMatrix();
    stalkMesh.setMatrixAt(index, dummy.matrix);
    color.setHSL(stalk.hue, stalk.saturation, stalk.lightness);
    stalkMesh.setColorAt(index, color);

    for (let cluster = 0; cluster < stalk.leafCount; cluster++) {
      const heightRatio = rng.range(0.45, 0.99);
      const angle = rng.range(0, Math.PI * 2);
      const spread = rng.range(0.2, 1.15);
      dummy.position.set(
        stalk.x + Math.cos(angle) * spread,
        stalk.y + stalk.height * heightRatio,
        stalk.z + Math.sin(angle) * spread,
      );
      dummy.rotation.set(
        rng.range(-0.55, 0.55),
        rng.range(0, Math.PI * 2),
        rng.range(-0.55, 0.55),
      );
      const scale = stalk.leafScale * rng.range(0.7, 1.25);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      leafMesh.setMatrixAt(leafIndex, dummy.matrix);
      color.setHSL(rng.range(0.18, 0.31), rng.range(0.36, 0.58), rng.range(0.18, 0.38));
      leafMesh.setColorAt(leafIndex, color);
      leafIndex++;
    }
  });

  refreshInstances(stalkMesh, leafMesh);
  group.add(stalkMesh, leafMesh);
  return group;
}
