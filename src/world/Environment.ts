import * as THREE from 'three';
import { CONFIG } from '../config';

/**
 * Builds the provisional environment for Iteration 01:
 * a flat ground and one placeholder 3D form.
 */
export function createEnvironment(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Environment';

  group.add(createGround(), createPlaceholderForm());

  return group;
}

function createGround(): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(
    CONFIG.environment.groundSize,
    CONFIG.environment.groundSize,
  );
  const material = new THREE.MeshStandardMaterial({
    color: CONFIG.environment.groundColor,
    roughness: 1,
  });

  const ground = new THREE.Mesh(geometry, material);
  ground.name = 'Ground';
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;

  return ground;
}

function createPlaceholderForm(): THREE.Mesh {
  const geometry = new THREE.IcosahedronGeometry(
    CONFIG.environment.placeholderRadius,
    CONFIG.environment.placeholderDetail,
  );
  const material = new THREE.MeshStandardMaterial({
    color: CONFIG.environment.placeholderColor,
    roughness: 0.85,
    flatShading: true,
  });

  const form = new THREE.Mesh(geometry, material);
  form.name = 'PlaceholderForm';
  form.position.y = CONFIG.environment.placeholderRadius;
  form.castShadow = true;
  form.receiveShadow = true;

  return form;
}
