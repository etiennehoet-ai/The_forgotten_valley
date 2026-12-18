import * as THREE from 'three';
import { CONFIG } from '../config';
import { createRandom } from '../utils/random';
import {
  BUSH_LEAF_TYPES,
  BUSH_SHAPE_NAMES,
  createBushGeometry,
  type BushLeafType,
} from './bushGeometry';
import { refreshInstances } from './meshUtils';
import { OUTCROPS } from './Rocks';
import { addTerrainContact } from './terrainMask';
import { createWindClock, createWindUniforms, injectWind, type WindShader } from './wind';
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

/**
 * Bushes share the grass wind (see wind.ts). The bend grows with local height, from the
 * buried base (0) to the top of the tallest tall shrub (1), so the base stays in the ground.
 * One range covers all three shapes, which keeps a single material for them.
 */
const BUSH_BEND_BASE = -0.15;
const BUSH_BEND_HEIGHT = 1.75;
/** Bushes shrink away between these camera distances, like bamboo leaves, so they stay readable up close. */
const BUSH_NEAR_FADE_START = 1.5;
const BUSH_NEAR_FADE_END = 4.0;
/**
 * Main camera position. The shadow pass draws from the sun's point of view, where the built-in
 * camera position is the sun's, so the fade needs the main camera to shrink the shadow too.
 */
const BUSH_FADE_GLSL = /* glsl */ `
uniform vec3 bushFadeCamera;
`;
/**
 * Wind first, then the near-camera fade: a bush that fades out shrinks as a whole toward its
 * base, sway included. Both run in the color pass and in the shadow depth pass.
 */
const BUSH_WIND_BEGIN_GLSL = /* glsl */ `
#ifdef USE_INSTANCING
  float windBend = clamp((transformed.y - (${BUSH_BEND_BASE.toFixed(2)})) / ${BUSH_BEND_HEIGHT.toFixed(2)}, 0.0, 1.0);
  transformed.xz += windOffset(windBend, instanceMatrix[3].xyz, instanceMatrix[0].xyz, instanceMatrix[2].xyz);
  float bushCameraDistance = distance(instanceMatrix[3].xyz, bushFadeCamera);
  transformed *= smoothstep(${BUSH_NEAR_FADE_START.toFixed(1)}, ${BUSH_NEAR_FADE_END.toFixed(1)}, bushCameraDistance);
#endif
`;

interface BushPlacement {
  shape: number;
  type: BushLeafType;
  matrix: THREE.Matrix4;
  color: THREE.Color;
}

interface BushRule {
  /** Horizontal and vertical scale ranges applied to the placement scale. */
  scaleXZ: readonly [number, number];
  scaleY: readonly [number, number];
  /** Contact darkening radius = scale * contact + 0.25. */
  contact: number;
  /** Rare color variant (red or flowering) and its share. */
  rareType: BushLeafType;
  rareChance: number;
  rareHue: readonly [number, number];
  rareSat: readonly [number, number];
  rareLight: readonly [number, number];
  commonHue: readonly [number, number];
}

/** Placement and color rules per silhouette (same order as BUSH_SHAPES). */
const BUSH_RULES: readonly BushRule[] = [
  {
    scaleXZ: [0.85, 1.15],
    scaleY: [0.65, 0.85],
    contact: 1.3,
    rareType: 'flower',
    rareChance: 0.07,
    rareHue: [0.93, 0.98],
    rareSat: [0.06, 0.15],
    rareLight: [0.82, 0.94],
    commonHue: [0.22, 0.32],
  },
  {
    scaleXZ: [0.95, 1.25],
    scaleY: [0.75, 1.0],
    contact: 1.35,
    rareType: 'red',
    rareChance: 0.08,
    rareHue: [0.04, 0.1],
    rareSat: [0.15, 0.3],
    rareLight: [0.72, 0.9],
    commonHue: [0.17, 0.28],
  },
  {
    scaleXZ: [0.8, 1.1],
    scaleY: [0.85, 1.2],
    contact: 1.1,
    rareType: 'flower',
    rareChance: 0.07,
    rareHue: [0.93, 0.98],
    rareSat: [0.06, 0.15],
    rareLight: [0.82, 0.94],
    commonHue: [0.2, 0.3],
  },
];

let bushMaterials: THREE.Material[] = [];
let atlasTexture: THREE.Texture | null = null;
let disposed = false;

/**
 * Loads the leaf atlas and swaps the bush meshes to the cutout leaf material. The plain
 * material stays in place if loading fails.
 */
function attachBushAtlas(
  meshes: THREE.InstancedMesh[],
  plainMaterial: THREE.MeshStandardMaterial,
  plainDepthMaterial: THREE.MeshDepthMaterial,
  inject: (shader: WindShader) => void,
  injectLeaf: (shader: WindShader) => void,
): void {
  disposed = false;
  const loader = new THREE.TextureLoader();
  const url = `${import.meta.env.BASE_URL}${CONFIG.world.bushes.leafAtlas}`;
  void loader
    .loadAsync(url)
    .then((atlas) => {
      if (disposed) {
        atlas.dispose();
        return;
      }
      atlas.colorSpace = THREE.SRGBColorSpace;
      atlas.anisotropy = 4;
      atlas.name = 'bush_leaf_atlas';
      atlasTexture = atlas;

      const leafMaterial = new THREE.MeshStandardMaterial({
        map: atlas,
        vertexColors: true,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        roughness: 0.85,
        metalness: 0,
      });
      leafMaterial.name = 'BushLeaves';
      leafMaterial.onBeforeCompile = injectLeaf;
      leafMaterial.customProgramCacheKey = () => 'bush-wind-leaf';
      // Leaf-shaped shadows: the depth pass uses the same atlas and cutout.
      const depthMaterial = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: atlas,
        alphaTest: 0.5,
      });
      depthMaterial.onBeforeCompile = inject;
      depthMaterial.customProgramCacheKey = () => 'bush-depth-wind-leaf';
      for (const mesh of meshes) {
        mesh.material = leafMaterial;
        mesh.customDepthMaterial = depthMaterial;
      }
      plainMaterial.dispose();
      plainDepthMaterial.dispose();
      bushMaterials = [leafMaterial, depthMaterial];
    })
    .catch((error: unknown) => {
      console.warn('[bushes] Unable to load leaf atlas, keeping plain leaf cards.', error);
    });
}

/** Releases the leaf atlas and its materials. */
export function disposeBushes(): void {
  disposed = true;
  atlasTexture?.dispose();
  atlasTexture = null;
  for (const material of bushMaterials) material.dispose();
  bushMaterials = [];
}

/**
 * Low bush clumps in small groups: under trees, at rock bases, along path edges
 * and around the temple plateau. Three shapes (round clump, wide shrub, tall shrub),
 * varied greens with a few reddish or flowering shrubs. Leaf cards use the bush
 * atlas; inner cores keep each bush solid. Instanced, no physics collider.
 */
export function createBushes(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Bushes';

  const { count } = CONFIG.world.bushes;
  const { halfWidth, startZ } = CONFIG.world.path;
  const rng = createRandom(8123);

  const wind = createWindUniforms();
  const fadeCamera = { value: new THREE.Vector3() };
  const injectBushWind = (shader: WindShader): void => {
    injectWind(shader, wind, BUSH_WIND_BEGIN_GLSL, BUSH_FADE_GLSL);
    shader.uniforms.bushFadeCamera = fadeCamera;
  };
  // Leaf cards keep their soft volume normal on both faces, like the grass blades.
  // The include is not resolved yet here, so replace it with the patched chunk source.
  const injectBushLeaf = (shader: WindShader): void => {
    injectBushWind(shader);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''),
    );
  };
  // Plain cards shown until the leaf atlas finishes loading (see attachBushAtlas).
  const plainMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.95,
  });
  plainMaterial.onBeforeCompile = injectBushLeaf;
  plainMaterial.customProgramCacheKey = () => 'bush-wind-plain';
  const plainDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  plainDepthMaterial.onBeforeCompile = injectBushWind;
  plainDepthMaterial.customProgramCacheKey = () => 'bush-depth-wind-plain';
  // Released by disposeBushes even when the atlas never loads.
  bushMaterials = [plainMaterial, plainDepthMaterial];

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

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const placements: BushPlacement[] = [];
  const total = (): number => placements.length;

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
    return terrainHeight(x, z) <= 11.5;
  };

  const place = (x: number, z: number, scale: number, shape: number): void => {
    const rule = BUSH_RULES[shape];
    const y = terrainHeight(x, z);
    const yaw = rng.range(0, Math.PI * 2);
    const scaleX = scale * rng.range(rule.scaleXZ[0], rule.scaleXZ[1]);
    const scaleY = scale * rng.range(rule.scaleY[0], rule.scaleY[1]);
    const scaleZ = scale * rng.range(rule.scaleXZ[0], rule.scaleXZ[1]);
    // Rare red or flowering shrubs; the other bushes get a varied green.
    const rare = rng.next() < rule.rareChance;
    const type: BushLeafType = rare ? rule.rareType : 'green';
    // Instance colors are multipliers over the leaf atlas: bright, gently tinted hues.
    if (rare) {
      color.setHSL(
        rng.range(rule.rareHue[0], rule.rareHue[1]),
        rng.range(rule.rareSat[0], rule.rareSat[1]),
        rng.range(rule.rareLight[0], rule.rareLight[1]),
      );
    } else {
      color.setHSL(
        rng.range(rule.commonHue[0], rule.commonHue[1]),
        rng.range(0.18, 0.38),
        rng.range(0.68, 0.88),
      );
    }
    dummy.position.set(x, y + 0.02, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(scaleX, scaleY, scaleZ);
    dummy.updateMatrix();
    placements.push({ shape, type, matrix: dummy.matrix.clone(), color: color.clone() });
    addTerrainContact(x, z, scale * rule.contact + 0.25);
  };

  const tryPlace = (x: number, z: number, minScale: number, maxScale: number): boolean => {
    if (total() >= count) return false;
    if (!isOpen(x, z)) return false;
    if (distanceToPath(x, z) < halfWidth + 1.2) return false;
    const shapeRoll = rng.next();
    const shape = shapeRoll < 0.5 ? 0 : shapeRoll < 0.82 ? 1 : 2;
    place(x, z, rng.range(minScale, maxScale), shape);
    return true;
  };

  // Small groups under the valley trees; background conifers outside the bounds are skipped.
  for (const tree of TREE_SPOTS) {
    if (!isInsideBounds(tree.x, tree.z, 3.5)) continue;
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
    const clusterSize = rng.int(1, 4);
    for (let i = 0; i < clusterSize && total() < count; i++) {
      const offset = halfWidth + rng.range(1.6, 4.6) + i * 0.5;
      tryPlace(pathCenterX(z) + side * offset, z + rng.range(-1.2, 1.2), 0.42, 0.82);
    }
    z -= rng.range(2.4, 4.8);
  }

  // A few clumps around the temple plateau, away from the stairs approach.
  for (let i = 0; i < 20 && total() < count; i++) {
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
  while (total() < count && attempts < 600) {
    attempts++;
    const sampleZ = rng.range(-44, 40);
    const side = rng.next() < 0.5 ? -1 : 1;
    const x = pathCenterX(sampleZ) + side * (halfWidth + rng.range(1.8, 8.5));
    tryPlace(x, sampleZ, 0.42, 0.85);
  }

  // One instanced mesh per silhouette and leaf family, sized to its placements.
  // Leaf cards cast shadows; inner cores do not, so light reaches the leaves.
  const meshes: THREE.InstancedMesh[] = [];
  for (let shape = 0; shape < BUSH_SHAPE_NAMES.length; shape++) {
    for (const type of BUSH_LEAF_TYPES) {
      const list = placements.filter((p) => p.shape === shape && p.type === type);
      if (list.length === 0) continue;
      const label = type.charAt(0).toUpperCase() + type.slice(1);
      const geometry = createBushGeometry(shape, type);
      const leafMesh = new THREE.InstancedMesh(geometry.cards, plainMaterial, list.length);
      const coreMesh = new THREE.InstancedMesh(geometry.core, plainMaterial, list.length);
      leafMesh.name = `${BUSH_SHAPE_NAMES[shape]}${label}Leaves`;
      coreMesh.name = `${BUSH_SHAPE_NAMES[shape]}${label}Core`;
      for (let i = 0; i < list.length; i++) {
        leafMesh.setMatrixAt(i, list[i].matrix);
        leafMesh.setColorAt(i, list[i].color);
        coreMesh.setMatrixAt(i, list[i].matrix);
        coreMesh.setColorAt(i, list[i].color);
      }
      leafMesh.castShadow = true;
      leafMesh.receiveShadow = true;
      leafMesh.customDepthMaterial = plainDepthMaterial;
      // The shadow pass runs before the color pass: refresh the clock and camera there too.
      leafMesh.onBeforeShadow = syncWindAndFade;
      coreMesh.castShadow = false;
      coreMesh.receiveShadow = true;
      for (const mesh of [leafMesh, coreMesh]) {
        mesh.onBeforeRender = syncWindAndFade;
        refreshInstances(mesh);
        meshes.push(mesh);
      }
    }
  }
  group.add(...meshes);

  attachBushAtlas(meshes, plainMaterial, plainDepthMaterial, injectBushWind, injectBushLeaf);
  return group;
}
