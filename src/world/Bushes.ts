import * as THREE from 'three';
import { CONFIG } from '../config';
import { createRandom } from '../utils/random';
import { mergeParts, refreshInstances } from './meshUtils';
import { OUTCROPS } from './Rocks';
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

/** Low wide shrub made of three merged flattened blobs. */
function createShrubGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const blobs = [
    { x: 0, y: 0.42, z: 0, sx: 0.85, sy: 0.55, sz: 0.85 },
    { x: 0.55, y: 0.3, z: 0.15, sx: 0.55, sy: 0.4, sz: 0.55 },
    { x: -0.5, y: 0.28, z: -0.2, sx: 0.5, sy: 0.38, sz: 0.5 },
  ];
  for (const blob of blobs) {
    const geometry = new THREE.IcosahedronGeometry(1, 1);
    geometry.scale(blob.sx, blob.sy, blob.sz);
    geometry.translate(blob.x, blob.y, blob.z);
    parts.push(geometry);
  }
  return mergeParts(parts, 'Unable to build shrub geometry');
}

/** Tall upright shrub made of four stacked elongated blobs. */
function createTallShrubGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const blobs = [
    { x: 0, y: 0.75, z: 0, sx: 0.5, sy: 0.85, sz: 0.5 },
    { x: 0.35, y: 0.55, z: 0.15, sx: 0.38, sy: 0.65, sz: 0.38 },
    { x: -0.32, y: 0.5, z: -0.18, sx: 0.36, sy: 0.6, sz: 0.36 },
    { x: 0.05, y: 0.45, z: 0.32, sx: 0.34, sy: 0.55, sz: 0.34 },
  ];
  for (const blob of blobs) {
    const geometry = new THREE.IcosahedronGeometry(1, 1);
    geometry.scale(blob.sx, blob.sy, blob.sz);
    geometry.translate(blob.x, blob.y, blob.z);
    parts.push(geometry);
  }
  return mergeParts(parts, 'Unable to build tall shrub geometry');
}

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

/**
 * Low bush clumps in small groups: under trees, at rock bases, along path edges
 * and around the temple plateau. Three shapes (round clump, wide shrub, tall shrub),
 * varied greens with a few flowering or reddish shrubs. Instanced, no physics collider.
 */
export function createBushes(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Bushes';

  const { count } = CONFIG.world.bushes;
  const { halfWidth, startZ } = CONFIG.world.path;
  const rng = createRandom(8123);
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    flatShading: true,
  });
  const wind = createWindUniforms();
  const fadeCamera = { value: new THREE.Vector3() };
  const injectBushWind = (shader: WindShader): void => {
    injectWind(shader, wind, BUSH_WIND_BEGIN_GLSL, BUSH_FADE_GLSL);
    shader.uniforms.bushFadeCamera = fadeCamera;
  };
  material.onBeforeCompile = injectBushWind;
  material.customProgramCacheKey = () => 'bush-wind';
  // Bush shadows follow the sway and the fade: the depth pass runs the same vertex code.
  const depthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depthMaterial.onBeforeCompile = injectBushWind;
  depthMaterial.customProgramCacheKey = () => 'bush-depth-wind';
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

  const roundMesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    material,
    count,
  );
  roundMesh.name = 'BushClumps';
  const shrubMesh = new THREE.InstancedMesh(createShrubGeometry(), material, count);
  shrubMesh.name = 'BushShrubs';
  const tallMesh = new THREE.InstancedMesh(createTallShrubGeometry(), material, count);
  tallMesh.name = 'BushTall';
  for (const mesh of [roundMesh, shrubMesh, tallMesh]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.customDepthMaterial = depthMaterial;
    mesh.onBeforeRender = syncWindAndFade;
    // The shadow pass runs before the color pass: refresh the clock and camera there too.
    mesh.onBeforeShadow = syncWindAndFade;
  }

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let roundPlaced = 0;
  let shrubPlaced = 0;
  let tallPlaced = 0;
  const total = (): number => roundPlaced + shrubPlaced + tallPlaced;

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
    const y = terrainHeight(x, z);
    const yaw = rng.range(0, Math.PI * 2);
    if (shape === 1) {
      dummy.position.set(x, y + 0.05, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(
        scale * rng.range(0.95, 1.25),
        scale * rng.range(0.75, 1.0),
        scale * rng.range(0.95, 1.25),
      );
      dummy.updateMatrix();
      shrubMesh.setMatrixAt(shrubPlaced, dummy.matrix);
      if (rng.next() < 0.08) {
        // Reddish autumn shrub.
        color.setHSL(rng.range(0.04, 0.1), rng.range(0.34, 0.46), rng.range(0.28, 0.36));
      } else {
        color.setHSL(rng.range(0.17, 0.28), rng.range(0.34, 0.5), rng.range(0.22, 0.34));
      }
      shrubMesh.setColorAt(shrubPlaced, color);
      shrubPlaced++;
    } else if (shape === 2) {
      dummy.position.set(x, y + 0.02, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(
        scale * rng.range(0.8, 1.1),
        scale * rng.range(0.85, 1.2),
        scale * rng.range(0.8, 1.1),
      );
      dummy.updateMatrix();
      tallMesh.setMatrixAt(tallPlaced, dummy.matrix);
      if (rng.next() < 0.07) {
        color.setHSL(rng.range(0.93, 0.98), rng.range(0.2, 0.32), rng.range(0.64, 0.72));
      } else {
        color.setHSL(rng.range(0.2, 0.3), rng.range(0.36, 0.52), rng.range(0.22, 0.34));
      }
      tallMesh.setColorAt(tallPlaced, color);
      tallPlaced++;
    } else {
      dummy.position.set(x, y + scale * 0.32, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(
        scale * rng.range(0.85, 1.15),
        scale * rng.range(0.65, 0.85),
        scale * rng.range(0.85, 1.15),
      );
      dummy.updateMatrix();
      roundMesh.setMatrixAt(roundPlaced, dummy.matrix);
      if (rng.next() < 0.07) {
        // Flowering shrub.
        color.setHSL(rng.range(0.93, 0.98), rng.range(0.2, 0.32), rng.range(0.64, 0.72));
      } else {
        color.setHSL(rng.range(0.22, 0.32), rng.range(0.36, 0.54), rng.range(0.2, 0.32));
      }
      roundMesh.setColorAt(roundPlaced, color);
      roundPlaced++;
    }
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

  roundMesh.count = roundPlaced;
  shrubMesh.count = shrubPlaced;
  tallMesh.count = tallPlaced;
  refreshInstances(roundMesh, shrubMesh, tallMesh);
  group.add(roundMesh, shrubMesh, tallMesh);
  return group;
}
