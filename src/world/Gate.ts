import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Physics } from '../physics/Physics';
import { createHipRoofGeometry, templeMaterials } from './templeKit';
import { pathCenterX, terrainHeight } from './terrainData';

/**
 * Traditional Chinese entrance gate (paifang) over the main path, near the start
 * of the valley. The two pillars are solid; the opening lets the player walk through.
 */
export function createGate(physics: Physics): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Gate';

  const { z, pillarOffset } = CONFIG.world.gate;
  const centerX = pathCenterX(z);
  // Align the gate across the path: local +z follows the path tangent.
  const yaw = Math.atan(pathCenterX(z + 0.5) - pathCenterX(z - 0.5));
  group.position.set(centerX, 0, z);
  group.rotation.y = yaw;

  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const toWorld = (lx: number, lz: number): { x: number; z: number } => ({
    x: centerX + lx * cos + lz * sin,
    z: z - lx * sin + lz * cos,
  });
  const groundAt = (lx: number, lz: number): number => {
    const point = toWorld(lx, lz);
    return terrainHeight(point.x, point.z);
  };

  const materials = templeMaterials;
  const addMesh = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    zLocal: number,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, zLocal);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const addBox = (
    material: THREE.Material,
    width: number,
    height: number,
    depth: number,
    x: number,
    y: number,
    zLocal: number,
  ): THREE.Mesh =>
    addMesh(new THREE.BoxGeometry(width, height, depth), material, x, y, zLocal);

  // Pillars stand on their own ground height; the beams and roof stay level.
  const leftGround = groundAt(-pillarOffset, 0);
  const rightGround = groundAt(pillarOffset, 0);
  const topGround = Math.max(leftGround, rightGround);
  const beamLowY = topGround + 4.05;
  const beamHighY = topGround + 4.95;
  const columnTop = topGround + 4.9;
  const plinthGeometry = new THREE.CylinderGeometry(0.5, 0.62, 0.55, 10);

  for (const side of [-1, 1]) {
    const lx = side * pillarOffset;
    const ground = side < 0 ? leftGround : rightGround;
    const columnHeight = columnTop - (ground - 0.25);
    const columnGeometry = new THREE.CylinderGeometry(0.27, 0.34, columnHeight, 10);
    addMesh(columnGeometry, materials.woodRed, lx, ground - 0.25 + columnHeight / 2, 0);
    addMesh(plinthGeometry, materials.stoneDark, lx, ground + 0.25, 0);

    const world = toWorld(lx, 0);
    const colliderBottom = ground - 0.5;
    physics.addCylinder(
      world.x,
      (colliderBottom + columnTop) / 2,
      world.z,
      0.5,
      (columnTop - colliderBottom) / 2,
    );
  }

  // Beams and gold plaques on both faces.
  addBox(materials.woodRed, 7.5, 0.42, 0.36, 0, beamLowY, 0);
  addBox(materials.woodDark, 8.0, 0.46, 0.42, 0, beamHighY, 0);
  for (const faceZ of [-0.24, 0.24]) {
    addBox(materials.gold, 1.7, 0.55, 0.08, 0, (beamLowY + beamHighY) / 2, faceZ);
  }

  // Simplified bracket row under the upper beam.
  const bracketGeometry = new THREE.BoxGeometry(0.36, 0.34, 0.9);
  for (let i = -5; i <= 5; i++) {
    addMesh(bracketGeometry, materials.woodWarm, i * 0.72, beamHighY - 0.4, 0);
  }

  // Curved tiled roof with roofDark ridge, gold finials and central ornament.
  addBox(materials.woodDark, 7.9, 0.24, 2.3, 0, topGround + 5.08, 0);
  const eaveY = topGround + 5.15;
  addMesh(
    createHipRoofGeometry({
      halfWidth: 4.4,
      halfDepth: 1.6,
      topHalfWidth: 3.0,
      topHalfDepth: 0,
      height: 1.0,
      cornerLift: 0.85,
      curve: 1.5,
      segmentsX: 24,
      segmentsZ: 10,
    }),
    materials.roof,
    0,
    eaveY,
    0,
  );

  const ridgeY = eaveY + 1.0;
  const ridge = addMesh(
    new THREE.CylinderGeometry(0.11, 0.11, 6.3, 8),
    materials.roofDark,
    0,
    ridgeY + 0.05,
    0,
  );
  ridge.rotation.z = Math.PI / 2;
  const finialGeometry = new THREE.ConeGeometry(0.16, 0.65, 6);
  finialGeometry.translate(0, 0.325, 0);
  for (const side of [-1, 1]) {
    const finial = addMesh(finialGeometry, materials.gold, side * 3.1, ridgeY + 0.08, 0);
    finial.rotation.z = -side * 0.5;
  }
  addMesh(new THREE.SphereGeometry(0.18, 10, 8), materials.gold, 0, ridgeY + 0.28, 0);

  // Red lanterns hanging under the lower beam.
  const lanternBodyGeometry = new THREE.SphereGeometry(0.26, 12, 10);
  lanternBodyGeometry.scale(1, 0.85, 1);
  const cordGeometry = new THREE.CylinderGeometry(0.018, 0.018, 0.42, 6);
  const capGeometry = new THREE.CylinderGeometry(0.14, 0.14, 0.055, 10);
  const lanternY = topGround + 3.52;
  for (const side of [-1, 1]) {
    const lx = side * 1.75;
    addMesh(cordGeometry, materials.woodDark, lx, lanternY + 0.36, 0);
    addMesh(lanternBodyGeometry, materials.lantern, lx, lanternY, 0);
    addMesh(capGeometry, materials.gold, lx, lanternY + 0.23, 0);
    addMesh(capGeometry, materials.gold, lx, lanternY - 0.23, 0);
  }

  return group;
}
