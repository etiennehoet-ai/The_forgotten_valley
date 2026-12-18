import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Physics } from '../physics/Physics';
import { smoothstep } from '../utils/math';
import { createRandom } from '../utils/random';
import {
  BAMBOO_LEAF_CELLS,
  createLeafCardGeometry,
  createStalkGeometry,
} from './bambooGeometry';
import { refreshInstances } from './meshUtils';
import { addTerrainContact } from './terrainMask';
import { createWindClock, createWindUniforms, injectWind, type WindShader } from './wind';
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
  /** Lateral offset at the top, in the stalk's local frame (metres). */
  bendX: number;
  bendZ: number;
  hue: number;
  saturation: number;
  lightness: number;
  leafCount: number;
  leafScale: number;
}

interface StalkType {
  /** Cumulative share of stalks up to this type. */
  share: number;
  /** Height multiplier range, or null to keep the grove base height. */
  height: readonly [number, number] | null;
  radius: readonly [number, number];
  leaves: readonly [number, number];
  hue: readonly [number, number];
  saturation: readonly [number, number];
  lightness: readonly [number, number];
  leafScale: readonly [number, number];
}

/** Stalk kinds in roll order: young, mature, tall, old. */
const STALK_TYPES: readonly StalkType[] = [
  {
    share: 0.18,
    height: [0.38, 0.55],
    radius: [0.03, 0.05],
    leaves: [3, 4],
    hue: [0.19, 0.25],
    saturation: [0.4, 0.52],
    lightness: [0.42, 0.52],
    leafScale: [0.6, 0.9],
  },
  {
    share: 0.6,
    height: null,
    radius: [0.055, 0.08],
    leaves: [6, 7],
    hue: [0.16, 0.22],
    saturation: [0.38, 0.48],
    lightness: [0.34, 0.42],
    leafScale: [0.8, 1.15],
  },
  {
    share: 0.85,
    height: [1.05, 1.22],
    radius: [0.075, 0.1],
    leaves: [7, 8],
    hue: [0.15, 0.2],
    saturation: [0.35, 0.45],
    lightness: [0.3, 0.38],
    leafScale: [0.95, 1.3],
  },
  {
    share: 1,
    height: [0.78, 0.95],
    radius: [0.04, 0.06],
    leaves: [4, 5],
    hue: [0.12, 0.17],
    saturation: [0.36, 0.48],
    lightness: [0.4, 0.5],
    leafScale: [0.7, 1.0],
  },
];

/** Stalks at or above this radius get a physics collider; thin and young stalks stay walk-through. */
const THICK_STALK_RADIUS = 0.065;

/** Collider radius as a share of the visual stalk radius, a little thinner to leave room between close stalks. */
const COLLIDER_RADIUS_FACTOR = 0.75;

/** Stalk sway at the top, as a multiple of the shared wind strength (about 16 cm). */
const STALK_WIND_SCALE = 3.0;

/** Leaf clusters shrink away between these camera distances so dense groves stay readable. */
const LEAF_NEAR_FADE_START = 1.5;
const LEAF_NEAR_FADE_END = 4.0;

/** Main camera position, shared by the color pass and the shadow pass (see Bushes.ts). */
const LEAF_FADE_GLSL = /* glsl */ `
uniform float leafNearFadeStart;
uniform float leafNearFadeEnd;
uniform vec3 leafFadeCamera;
attribute vec3 leafStalkBase;
attribute float leafStalkT;
`;
/**
 * Leaf cards share the grass wind (see wind.ts). The bend grows from the twig base
 * (local y = -0.5) to the leaf tips (local y = +0.5), so the base stays on the branch.
 * Each card also follows the sway of its stalk at the attachment height, so the twig
 * base stays on the stalk. The near-camera fade comes after the wind, so a cluster
 * that fades out gets small as a whole.
 */
const LEAF_WIND_BEGIN_GLSL = /* glsl */ `
#ifdef USE_INSTANCING
  float windBend = clamp(transformed.y + 0.5, 0.0, 1.0);
  transformed.xz += windOffset(windBend, leafStalkBase, instanceMatrix[0].xyz, instanceMatrix[2].xyz);
  // Stalk sway at the attachment height, converted from world metres to card-local units.
  vec2 stalkSway = windOffset(leafStalkT, leafStalkBase, vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0)) * ${STALK_WIND_SCALE.toFixed(2)};
  vec3 swayWorld = vec3(stalkSway.x, 0.0, stalkSway.y);
  float leafScale = length(instanceMatrix[0].xyz);
  transformed += vec3(dot(instanceMatrix[0].xyz, swayWorld), dot(instanceMatrix[1].xyz, swayWorld), dot(instanceMatrix[2].xyz, swayWorld)) / (leafScale * leafScale);
  float leafCameraDistance = distance(instanceMatrix[3].xyz, leafFadeCamera);
  transformed *= smoothstep(leafNearFadeStart, leafNearFadeEnd, leafCameraDistance);
#endif
`;

/** Per-instance bend offset at the top, in local units (world bend divided by the stalk radius). */
const STALK_ATTRIBUTE_GLSL = /* glsl */ `
attribute vec2 instanceBend;
`;
/**
 * Stalk bend and sway. The bend grows with height squared, matching the CPU centerline
 * used to attach the leaf sprays. The sway is divided by the stalk radius because the
 * instance matrix scales local x/z by that radius.
 */
const STALK_BEND_GLSL = /* glsl */ `
float stalkT = transformed.y;
#ifdef USE_INSTANCING
  transformed.xz += instanceBend * stalkT * stalkT;
  transformed.xz += windOffset(stalkT, instanceMatrix[3].xyz, instanceMatrix[0].xyz, instanceMatrix[2].xyz) * ${STALK_WIND_SCALE.toFixed(2)} / length(instanceMatrix[0].xyz);
#endif
`;
/** Tilts the stalk normal to stay square to the bent centerline (color pass only). */
const STALK_NORMAL_GLSL = /* glsl */ `
#ifdef USE_INSTANCING
  float stalkNormalT = position.y;
  vec3 stalkTangent = vec3(2.0 * instanceBend.x * stalkNormalT, 1.0, 2.0 * instanceBend.y * stalkNormalT);
  objectNormal = normalize(objectNormal - stalkTangent * (dot(objectNormal, stalkTangent) / dot(stalkTangent, stalkTangent)));
#endif
`;
/**
 * Leaf cards shade mostly like the ground and the grass blades: the normal points
 * mostly up, with a little of the card normal, so both faces catch the sunlight.
 */
const LEAF_NORMAL_GLSL = /* glsl */ `
#ifdef USE_INSTANCING
  vec3 leafUp = vec3(0.0, 1.0, 0.0);
  vec3 leafUpLocal = vec3(dot(instanceMatrix[0].xyz, leafUp), dot(instanceMatrix[1].xyz, leafUp), dot(instanceMatrix[2].xyz, leafUp));
  objectNormal = normalize(normalize(leafUpLocal) * 0.75 + objectNormal * 0.25);
#endif
`;

interface BambooMaterials {
  stalk: THREE.MeshStandardMaterial;
  stalkDepth: THREE.MeshDepthMaterial;
  leaf: THREE.MeshStandardMaterial;
  leafDepth: THREE.MeshDepthMaterial;
}

interface BambooInjectors {
  stalk: (shader: WindShader) => void;
  stalkDepth: (shader: WindShader) => void;
  leaf: (shader: WindShader) => void;
  leafWind: (shader: WindShader) => void;
}

let bambooMaterials: THREE.Material[] = [];
let bambooTextures: THREE.Texture[] = [];
let disposed = false;

/**
 * Loads the culm textures and the leaf atlas, then swaps the bamboo meshes to the
 * textured materials. The plain materials stay in place if loading fails.
 */
function attachBambooTextures(
  stalkMesh: THREE.InstancedMesh,
  leafMeshes: THREE.InstancedMesh[],
  plain: BambooMaterials,
  inject: BambooInjectors,
): void {
  disposed = false;
  const loader = new THREE.TextureLoader();
  const base = import.meta.env.BASE_URL;
  const { culmTexture, culmNormal, leafAtlas } = CONFIG.world.bamboo;
  void Promise.all([
    loader.loadAsync(`${base}${culmTexture}`),
    loader.loadAsync(`${base}${culmNormal}`),
    loader.loadAsync(`${base}${leafAtlas}`),
  ])
    .then(([culm, culmNormalMap, atlas]) => {
      if (disposed) {
        culm.dispose();
        culmNormalMap.dispose();
        atlas.dispose();
        return;
      }
      culm.colorSpace = THREE.SRGBColorSpace;
      culm.wrapS = THREE.RepeatWrapping;
      culm.wrapT = THREE.RepeatWrapping;
      culm.anisotropy = 4;
      culm.name = 'bamboo_culm';
      culmNormalMap.wrapS = THREE.RepeatWrapping;
      culmNormalMap.wrapT = THREE.RepeatWrapping;
      culmNormalMap.anisotropy = 4;
      culmNormalMap.name = 'bamboo_culm_normal';
      atlas.colorSpace = THREE.SRGBColorSpace;
      atlas.anisotropy = 4;
      atlas.name = 'bamboo_leaf_atlas';
      bambooTextures = [culm, culmNormalMap, atlas];

      const stalk = new THREE.MeshStandardMaterial({
        map: culm,
        normalMap: culmNormalMap,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughness: 0.55,
        metalness: 0,
      });
      stalk.name = 'BambooStalks';
      stalk.onBeforeCompile = inject.stalk;
      stalk.customProgramCacheKey = () => 'bamboo-stalk-wind';
      const stalkDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      stalkDepth.onBeforeCompile = inject.stalkDepth;
      stalkDepth.customProgramCacheKey = () => 'bamboo-stalk-depth-wind';

      const leaf = new THREE.MeshStandardMaterial({
        map: atlas,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        roughness: 0.85,
        metalness: 0,
      });
      leaf.name = 'BambooLeaves';
      leaf.onBeforeCompile = inject.leaf;
      leaf.customProgramCacheKey = () => 'bamboo-leaf-wind';
      // Leaf-shaped shadows: the depth pass uses the same atlas and cutout.
      const leafDepth = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: atlas,
        alphaTest: 0.5,
      });
      leafDepth.onBeforeCompile = inject.leafWind;
      leafDepth.customProgramCacheKey = () => 'bamboo-leaf-depth-wind';

      stalkMesh.material = stalk;
      stalkMesh.customDepthMaterial = stalkDepth;
      for (const mesh of leafMeshes) {
        mesh.material = leaf;
        mesh.customDepthMaterial = leafDepth;
      }
      plain.stalk.dispose();
      plain.stalkDepth.dispose();
      plain.leaf.dispose();
      plain.leafDepth.dispose();
      bambooMaterials = [stalk, stalkDepth, leaf, leafDepth];
    })
    .catch((error: unknown) => {
      console.warn('[bamboo] Unable to load textures, keeping plain materials.', error);
    });
}

/** Releases the bamboo textures and materials. */
export function disposeBamboo(): void {
  disposed = true;
  for (const texture of bambooTextures) texture.dispose();
  bambooTextures = [];
  for (const material of bambooMaterials) material.dispose();
  bambooMaterials = [];
}

/**
 * Bamboo groves on both sides of the path. Stalks and leaf sprays are instanced.
 * Groves have dense cores and sparse fringes; young, mature, tall and old stalks mix.
 * Each stalk has its own height, lean and curve: straight and leaning, straight and
 * curved, or leaning and curved. Thick stalks get a thin cylinder collider.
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
    const type = STALK_TYPES.find((entry) => typeRoll < entry.share) ?? STALK_TYPES[STALK_TYPES.length - 1];
    const height = type.height ? baseHeight * rng.range(type.height[0], type.height[1]) : baseHeight;
    const radius = rng.range(type.radius[0], type.radius[1]);
    const leafCount = rng.int(type.leaves[0], type.leaves[1]);
    const hue = rng.range(type.hue[0], type.hue[1]);
    const saturation = rng.range(type.saturation[0], type.saturation[1]);
    const lightness = rng.range(type.lightness[0], type.lightness[1]);
    const leafScale = rng.range(type.leafScale[0], type.leafScale[1]);

    const finalHeight = height * rng.range(0.88, 1.12);
    const tiltX = rng.range(-0.07, 0.07);
    const tiltZ = rng.range(-0.07, 0.07);
    const yaw = rng.range(0, Math.PI * 2);
    // About 30% of stalks stay nearly straight; the others curve more or less toward the top.
    const bendAngle = rng.range(0, Math.PI * 2);
    const bendFraction = rng.range(0, 0.16) * (rng.next() < 0.3 ? 0.15 : 1);
    const bendLength = bendFraction * finalHeight;

    stalks.push({
      x,
      y: terrainHeight(x, z) - 0.08,
      z,
      height: finalHeight,
      radius,
      tiltX,
      tiltZ,
      yaw,
      bendX: Math.cos(bendAngle) * bendLength,
      bendZ: Math.sin(bendAngle) * bendLength,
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

  // Dense groves shade the soil: one soft contact disc per grove.
  for (const grove of GROVES) {
    addTerrainContact(grove.x, grove.z, grove.radius * 0.75);
  }

  const wind = createWindUniforms();
  const fadeCamera = { value: new THREE.Vector3() };
  const leafFade = {
    start: { value: LEAF_NEAR_FADE_START },
    end: { value: LEAF_NEAR_FADE_END },
  };
  // Normals are patched before Three's normal transform, which runs before begin_vertex.
  const injectStalk = (shader: WindShader): void => {
    injectWind(shader, wind, STALK_BEND_GLSL, STALK_ATTRIBUTE_GLSL);
    shader.vertexShader = shader.vertexShader.replace(
      '#include <beginnormal_vertex>',
      `#include <beginnormal_vertex>\n${STALK_NORMAL_GLSL}`,
    );
  };
  const injectStalkDepth = (shader: WindShader): void => {
    injectWind(shader, wind, STALK_BEND_GLSL, STALK_ATTRIBUTE_GLSL);
  };
  const injectLeafWind = (shader: WindShader): void => {
    injectWind(shader, wind, LEAF_WIND_BEGIN_GLSL, LEAF_FADE_GLSL);
    shader.uniforms.leafNearFadeStart = leafFade.start;
    shader.uniforms.leafNearFadeEnd = leafFade.end;
    shader.uniforms.leafFadeCamera = fadeCamera;
  };
  // Leaf cards keep their normal on both faces, like the grass blades and bush leaves.
  const injectLeaf = (shader: WindShader): void => {
    injectLeafWind(shader);
    shader.vertexShader = shader.vertexShader.replace(
      '#include <beginnormal_vertex>',
      `#include <beginnormal_vertex>\n${LEAF_NORMAL_GLSL}`,
    );
    // Keep the upward leaf normal on both faces: drop the back-face flip in the chunk.
    // The include is not resolved yet here, so replace it with the patched chunk source.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''),
    );
  };

  // Plain materials shown until the textures finish loading (see attachBambooTextures).
  const plainStalk = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
  plainStalk.onBeforeCompile = injectStalk;
  plainStalk.customProgramCacheKey = () => 'bamboo-stalk-wind-plain';
  const plainStalkDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  plainStalkDepth.onBeforeCompile = injectStalkDepth;
  plainStalkDepth.customProgramCacheKey = () => 'bamboo-stalk-depth-wind-plain';
  const plainLeaf = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  plainLeaf.onBeforeCompile = injectLeaf;
  plainLeaf.customProgramCacheKey = () => 'bamboo-leaf-wind-plain';
  const plainLeafDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  plainLeafDepth.onBeforeCompile = injectLeafWind;
  plainLeafDepth.customProgramCacheKey = () => 'bamboo-leaf-depth-wind-plain';
  // Released by disposeBamboo even when the textures never load.
  bambooMaterials = [plainStalk, plainStalkDepth, plainLeaf, plainLeafDepth];

  const syncWindTime = createWindClock(wind);
  // Both callbacks receive the main camera as third argument, even in the shadow pass.
  const syncWindAndFade = (
    _renderer: THREE.WebGLRenderer,
    _scene: THREE.Scene,
    camera: THREE.Camera,
  ): void => {
    syncWindTime();
    fadeCamera.value.setFromMatrixPosition(camera.matrixWorld);
  };

  const stalkGeometry = createStalkGeometry();
  const bendArray = new Float32Array(stalks.length * 2);
  stalks.forEach((stalk, index) => {
    bendArray[index * 2] = stalk.bendX / stalk.radius;
    bendArray[index * 2 + 1] = stalk.bendZ / stalk.radius;
  });
  stalkGeometry.setAttribute('instanceBend', new THREE.InstancedBufferAttribute(bendArray, 2));
  const stalkMesh = new THREE.InstancedMesh(stalkGeometry, plainStalk, stalks.length);
  stalkMesh.name = 'BambooStalks';
  stalkMesh.castShadow = true;
  stalkMesh.receiveShadow = true;
  stalkMesh.customDepthMaterial = plainStalkDepth;
  stalkMesh.onBeforeRender = syncWindTime;
  // The shadow pass runs before the color pass: refresh the clock there too, so both agree.
  stalkMesh.onBeforeShadow = syncWindTime;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const stalkMatrix = new THREE.Matrix4();
  const localPoint = new THREE.Vector3();
  const stalkPoint = new THREE.Vector3();
  const branchDir = new THREE.Vector3();
  const xAxis = new THREE.Vector3();
  const yAxis = new THREE.Vector3();
  const zAxis = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const rollQuat = new THREE.Quaternion();
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const X_AXIS = new THREE.Vector3(1, 0, 0);
  const cardsByCell: {
    matrix: THREE.Matrix4;
    color: THREE.Color;
    stalkIndex: number;
    stalkT: number;
  }[][] = Array.from({ length: BAMBOO_LEAF_CELLS }, () => []);

  stalks.forEach((stalk, index) => {
    dummy.position.set(stalk.x, stalk.y, stalk.z);
    dummy.rotation.set(stalk.tiltX, stalk.yaw, stalk.tiltZ);
    dummy.scale.set(stalk.radius, stalk.height, stalk.radius);
    dummy.updateMatrix();
    stalkMesh.setMatrixAt(index, dummy.matrix);
    stalkMatrix.copy(dummy.matrix);
    color.setHSL(stalk.hue, stalk.saturation, stalk.lightness);
    stalkMesh.setColorAt(index, color);

    for (let cluster = 0; cluster < stalk.leafCount; cluster++) {
      const heightRatio = rng.range(0.5, 0.99);
      const angle = rng.range(0, Math.PI * 2);
      const elevation = rng.range(0.05, 0.55);
      const size = stalk.leafScale * rng.range(0.9, 1.3);
      // Stalk centerline at this height: bend grows with height squared, like the shader.
      localPoint.set(
        (stalk.bendX / stalk.radius) * heightRatio * heightRatio,
        heightRatio,
        (stalk.bendZ / stalk.radius) * heightRatio * heightRatio,
      );
      stalkPoint.copy(localPoint).applyMatrix4(stalkMatrix);
      // Branch grows outward and slightly up; the leaf spray card hangs from its base.
      branchDir.set(
        Math.cos(angle) * Math.cos(elevation),
        Math.sin(elevation),
        Math.sin(angle) * Math.cos(elevation),
      );
      yAxis.copy(branchDir);
      xAxis.crossVectors(yAxis, Y_AXIS);
      if (xAxis.lengthSq() < 1e-4) xAxis.copy(X_AXIS);
      xAxis.normalize();
      zAxis.crossVectors(xAxis, yAxis).normalize();
      basis.makeBasis(xAxis, yAxis, zAxis);
      const baseRoll = rng.range(0, Math.PI * 2);
      // Two crossed cards per spray give the cluster volume from every side.
      for (let card = 0; card < 2; card++) {
        const roll = baseRoll + card * (Math.PI / 2) + rng.range(-0.25, 0.25);
        rollQuat.setFromAxisAngle(Y_AXIS, roll);
        dummy.position.copy(stalkPoint).addScaledVector(branchDir, size * 0.42);
        dummy.quaternion.setFromRotationMatrix(basis).multiply(rollQuat);
        const cardSize = size * (card === 0 ? 1 : rng.range(0.85, 1.05));
        dummy.scale.set(cardSize, cardSize, cardSize);
        dummy.updateMatrix();
        const cell = rng.int(0, BAMBOO_LEAF_CELLS - 1);
        // Instance colors are multipliers over the leaf atlas: bright, gently tinted greens.
        color.setHSL(rng.range(0.18, 0.3), rng.range(0.2, 0.4), rng.range(0.72, 0.95));
        cardsByCell[cell].push({
          matrix: dummy.matrix.clone(),
          color: color.clone(),
          stalkIndex: index,
          stalkT: heightRatio,
        });
      }
    }
  });
  refreshInstances(stalkMesh);

  // One instanced mesh per atlas cell, sized to its cards.
  const leafMeshes: THREE.InstancedMesh[] = [];
  for (let cell = 0; cell < BAMBOO_LEAF_CELLS; cell++) {
    const list = cardsByCell[cell];
    if (list.length === 0) continue;
    const geometry = createLeafCardGeometry(cell);
    const baseArray = new Float32Array(list.length * 3);
    const tArray = new Float32Array(list.length);
    list.forEach((card, i) => {
      const stalk = stalks[card.stalkIndex];
      baseArray[i * 3] = stalk.x;
      baseArray[i * 3 + 1] = stalk.y;
      baseArray[i * 3 + 2] = stalk.z;
      tArray[i] = card.stalkT;
    });
    geometry.setAttribute('leafStalkBase', new THREE.InstancedBufferAttribute(baseArray, 3));
    geometry.setAttribute('leafStalkT', new THREE.InstancedBufferAttribute(tArray, 1));
    const mesh = new THREE.InstancedMesh(geometry, plainLeaf, list.length);
    mesh.name = `BambooLeaves${cell}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.customDepthMaterial = plainLeafDepth;
    mesh.onBeforeRender = syncWindAndFade;
    mesh.onBeforeShadow = syncWindAndFade;
    list.forEach((card, i) => {
      mesh.setMatrixAt(i, card.matrix);
      mesh.setColorAt(i, card.color);
    });
    refreshInstances(mesh);
    leafMeshes.push(mesh);
  }
  group.add(stalkMesh, ...leafMeshes);

  attachBambooTextures(
    stalkMesh,
    leafMeshes,
    { stalk: plainStalk, stalkDepth: plainStalkDepth, leaf: plainLeaf, leafDepth: plainLeafDepth },
    { stalk: injectStalk, stalkDepth: injectStalkDepth, leaf: injectLeaf, leafWind: injectLeafWind },
  );
  return group;
}
