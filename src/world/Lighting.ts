import * as THREE from 'three';
import { CONFIG } from '../config';
import { lerp } from '../utils/math';

export interface Lighting {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  /** Moves the sun and its shadow area with the player. */
  update(focus: THREE.Vector3): void;
  /** Applies the cloud-passage visibility: 0 = cloud in front of the sun, 1 = full sun. */
  setSunVisibility(visibility: number): void;
}

/**
 * Provisional lighting: a sky/ground fill light and one directional sun with shadows.
 */
export function createLighting(): Lighting {
  const group = new THREE.Group();
  group.name = 'Lighting';

  const { hemisphere, sun: sunConfig } = CONFIG.lighting;

  const skyLight = new THREE.HemisphereLight(
    hemisphere.skyColor,
    hemisphere.groundColor,
    hemisphere.intensity,
  );
  group.add(skyLight);

  const sun = new THREE.DirectionalLight(sunConfig.color, sunConfig.intensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(sunConfig.shadowMapSize, sunConfig.shadowMapSize);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = sunConfig.shadowFar;
  sun.shadow.camera.left = -sunConfig.shadowArea;
  sun.shadow.camera.right = sunConfig.shadowArea;
  sun.shadow.camera.top = sunConfig.shadowArea;
  sun.shadow.camera.bottom = -sunConfig.shadowArea;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  group.add(sun, sun.target);

  const offset = new THREE.Vector3(...sunConfig.offset);
  const passages = CONFIG.world.sky.passages;

  return {
    group,
    sun,
    update(focus: THREE.Vector3): void {
      sun.target.position.copy(focus);
      sun.position.copy(focus).add(offset);
      sun.target.updateMatrixWorld();
    },
    setSunVisibility(visibility: number): void {
      sun.intensity = sunConfig.intensity * lerp(passages.sunMin, 1, visibility);
      skyLight.intensity = hemisphere.intensity * lerp(passages.hemisphereMin, 1, visibility);
    },
  };
}
