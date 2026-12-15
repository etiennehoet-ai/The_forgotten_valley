import * as THREE from 'three';
import { CONFIG } from '../config';

/**
 * Builds the provisional lighting for Iteration 01:
 * a sky/ground fill light and one directional sun with shadows.
 */
export function createLighting(): THREE.Group {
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
  sun.position.set(...sunConfig.position);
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
  group.add(sun);

  return group;
}
