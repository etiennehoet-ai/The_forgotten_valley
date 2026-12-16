import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Physics } from '../physics/Physics';
import { templeMaterials } from './templeKit';
import { trailPoint, VIEWPOINT_X, VIEWPOINT_Y, VIEWPOINT_Z } from './terrainData';

const PARAPET_GAP_HALF_ANGLE = 0.95;
const PARAPET_SEGMENTS = 8;

/**
 * Lookout terrace at the end of the secondary trail: a round stone platform with
 * a low stone parapet. The opening faces the arrival of the trail.
 */
export function createViewpoint(physics: Physics): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Viewpoint';

  const { radius, parapetHeight } = CONFIG.world.viewpoint;
  const cx = VIEWPOINT_X;
  const cz = VIEWPOINT_Z;
  const topY = VIEWPOINT_Y + 0.24;

  const addMesh = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // Stone base and paving slab.
  addMesh(
    new THREE.CylinderGeometry(radius + 0.25, radius + 0.35, 0.2, 28),
    templeMaterials.stoneDark,
    cx,
    VIEWPOINT_Y - 0.02,
    cz,
  );
  addMesh(
    new THREE.CylinderGeometry(radius, radius + 0.08, 0.16, 28),
    templeMaterials.stone,
    cx,
    VIEWPOINT_Y + 0.16,
    cz,
  );
  physics.addCylinder(cx, VIEWPOINT_Y + 0.12, cz, radius + 0.12, 0.12);

  // Parapet arc, open toward the trail.
  const approach = trailPoint(0.85);
  const openingAngle = Math.atan2(approach.z - cz, approach.x - cx);
  const arc = Math.PI * 2 - PARAPET_GAP_HALF_ANGLE * 2;
  const segmentAngle = arc / PARAPET_SEGMENTS;
  const parapetRadius = radius - 0.25;
  const thickness = 0.26;
  const segmentWidth = 2 * parapetRadius * Math.sin(segmentAngle / 2) + 0.04;
  const parapetGeometry = new THREE.BoxGeometry(segmentWidth, parapetHeight, thickness);
  const parapetY = topY + parapetHeight / 2;

  for (let i = 0; i < PARAPET_SEGMENTS; i++) {
    const angle = openingAngle + PARAPET_GAP_HALF_ANGLE + (i + 0.5) * segmentAngle;
    const x = cx + Math.cos(angle) * parapetRadius;
    const z = cz + Math.sin(angle) * parapetRadius;
    const yaw = Math.PI / 2 - angle;
    const mesh = addMesh(parapetGeometry, templeMaterials.stoneDark, x, parapetY, z);
    mesh.rotation.y = yaw;
    physics.addCuboid(x, parapetY, z, segmentWidth / 2, parapetHeight / 2, thickness / 2, yaw);
  }

  // End posts mark the entrance to the terrace.
  const postHeight = parapetHeight + 0.25;
  const postGeometry = new THREE.BoxGeometry(0.4, postHeight, 0.4);
  const postY = topY + postHeight / 2;
  for (const side of [-1, 1]) {
    const angle = openingAngle + PARAPET_GAP_HALF_ANGLE * (side < 0 ? 1 : -1);
    const x = cx + Math.cos(angle) * parapetRadius;
    const z = cz + Math.sin(angle) * parapetRadius;
    const yaw = Math.PI / 2 - angle;
    const mesh = addMesh(postGeometry, templeMaterials.stone, x, postY, z);
    mesh.rotation.y = yaw;
    physics.addCuboid(x, postY, z, 0.2, postHeight / 2, 0.2, yaw);
  }

  return group;
}
