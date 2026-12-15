import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Physics } from '../physics/Physics';

/**
 * Provisional environment for Iteration 02.1:
 * a flat ground and one placeholder 3D form, both with physics colliders.
 */
export function createEnvironment(physics: Physics): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Environment';

  group.add(createGround(physics), createPlaceholderForm(physics));

  return group;
}

function createGround(physics: Physics): THREE.Mesh {
  const size = CONFIG.environment.groundSize;

  const geometry = new THREE.PlaneGeometry(size, size);
  const material = new THREE.MeshStandardMaterial({
    color: CONFIG.environment.groundColor,
    roughness: 1,
  });

  const ground = new THREE.Mesh(geometry, material);
  ground.name = 'Ground';
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;

  // Flat ground collider: the top surface is at y = 0, like the visual plane.
  const half = size / 2;
  physics.addCuboid(0, -0.25, 0, half, 0.25, half);

  // Invisible boundary walls so the player cannot leave the provisional ground.
  physics.addCuboid(0, 4, -half, half, 4, 0.5);
  physics.addCuboid(0, 4, half, half, 4, 0.5);
  physics.addCuboid(-half, 4, 0, 0.5, 4, half);
  physics.addCuboid(half, 4, 0, 0.5, 4, half);

  return ground;
}

function createPlaceholderForm(physics: Physics): THREE.Mesh {
  const radius = CONFIG.environment.placeholderRadius;

  const geometry = new THREE.IcosahedronGeometry(radius, CONFIG.environment.placeholderDetail);
  const material = new THREE.MeshStandardMaterial({
    color: CONFIG.environment.placeholderColor,
    roughness: 0.85,
    flatShading: true,
  });

  const form = new THREE.Mesh(geometry, material);
  form.name = 'PlaceholderForm';
  form.position.y = radius;
  form.castShadow = true;
  form.receiveShadow = true;

  // Convex collider built from the form vertices.
  const position = geometry.attributes.position;
  const points = new Float32Array(position.array);
  physics.addConvexHull(points, 0, radius, 0, radius);

  return form;
}
