import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Physics } from '../physics/Physics';
import { clamp } from '../utils/math';
import { TEMPLE_X, TEMPLE_Z } from './terrainData';

interface RoofOptions {
  halfWidth: number;
  halfDepth: number;
  topHalfWidth: number;
  topHalfDepth: number;
  height: number;
  cornerLift: number;
  curve: number;
  segmentsX: number;
  segmentsZ: number;
}

/**
 * Curved Chinese hip roof: the surface rises from the eaves to a ridge or a top
 * rectangle, with a concave profile and upturned corners.
 */
function createHipRoofGeometry(options: RoofOptions): THREE.BufferGeometry {
  const {
    halfWidth,
    halfDepth,
    topHalfWidth,
    topHalfDepth,
    height,
    cornerLift,
    curve,
    segmentsX,
    segmentsZ,
  } = options;

  const positions: number[] = [];
  const indices: number[] = [];
  const lineZ = segmentsZ + 1;

  for (let ix = 0; ix <= segmentsX; ix++) {
    const x = ((ix / segmentsX) * 2 - 1) * halfWidth;
    for (let iz = 0; iz <= segmentsZ; iz++) {
      const z = ((iz / segmentsZ) * 2 - 1) * halfDepth;
      const ax = Math.abs(x);
      const az = Math.abs(z);
      const endDrop = ax > topHalfWidth ? (ax - topHalfWidth) / (halfWidth - topHalfWidth) : 0;
      const sideDrop = az > topHalfDepth ? (az - topHalfDepth) / (halfDepth - topHalfDepth) : 0;
      const t = clamp(1 - Math.max(endDrop, sideDrop), 0, 1);
      const y =
        height * Math.pow(t, curve) +
        cornerLift * Math.pow(ax / halfWidth, 3) * Math.pow(az / halfDepth, 3);
      positions.push(x, y, z);
    }
  }

  for (let ix = 0; ix < segmentsX; ix++) {
    for (let iz = 0; iz < segmentsZ; iz++) {
      const a = ix * lineZ + iz;
      const b = (ix + 1) * lineZ + iz;
      const c = ix * lineZ + iz + 1;
      const d = (ix + 1) * lineZ + iz + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * First Chinese building of the valley: a two-tier hall on a stone platform,
 * reached by a short stair from the path. Solid parts have physics colliders.
 */
export function createTemple(physics: Physics): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Temple';

  const { floorY } = CONFIG.world.temple;
  const cx = TEMPLE_X;
  const cz = TEMPLE_Z;

  const materials = {
    stone: new THREE.MeshStandardMaterial({ color: 0x9a9488, roughness: 0.95 }),
    stoneDark: new THREE.MeshStandardMaterial({ color: 0x7d786d, roughness: 0.95 }),
    woodRed: new THREE.MeshStandardMaterial({ color: 0x9a2f24, roughness: 0.6 }),
    woodDark: new THREE.MeshStandardMaterial({ color: 0x5e3a29, roughness: 0.85 }),
    woodWarm: new THREE.MeshStandardMaterial({ color: 0x7a4a2c, roughness: 0.8 }),
    roof: new THREE.MeshStandardMaterial({
      color: 0x2f6a5c,
      emissive: 0x16362f,
      emissiveIntensity: 0.55,
      roughness: 0.8,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
    roofDark: new THREE.MeshStandardMaterial({
      color: 0x234f46,
      emissive: 0x102a24,
      emissiveIntensity: 0.5,
      roughness: 0.8,
    }),
    gold: new THREE.MeshStandardMaterial({ color: 0xc9a04e, roughness: 0.4, metalness: 0.55 }),
    lantern: new THREE.MeshStandardMaterial({
      color: 0xb83a2c,
      emissive: 0x8c2a1a,
      emissiveIntensity: 0.6,
      roughness: 0.6,
    }),
  };

  const addBox = (
    material: THREE.Material,
    width: number,
    height: number,
    depth: number,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // --- Platform and front stairs ---
  const platformHalfW = 8;
  const platformHalfD = 5;
  const platformH = 0.9;
  const topY = floorY + platformH;

  addBox(
    materials.stoneDark,
    platformHalfW * 2 + 0.5,
    0.18,
    platformHalfD * 2 + 0.6,
    cx,
    floorY + 0.09,
    cz,
  );
  addBox(
    materials.stone,
    platformHalfW * 2,
    platformH - 0.18,
    platformHalfD * 2,
    cx,
    floorY + 0.18 + (platformH - 0.18) / 2,
    cz,
  );
  physics.addCuboid(cx, floorY + platformH / 2, cz, platformHalfW, platformH / 2, platformHalfD);

  const stepCount = 4;
  const stepWidth = 5;
  const stepDepth = 0.45;
  const stepHeight = platformH / stepCount;
  for (let k = 1; k <= stepCount; k++) {
    const stepTop = floorY + platformH - stepHeight * (k - 1);
    const stepHeightActual = stepTop - floorY;
    const z = cz + platformHalfD + stepDepth * (k - 0.5);
    addBox(materials.stone, stepWidth, stepHeightActual, stepDepth, cx, floorY + stepHeightActual / 2, z);
    physics.addCuboid(
      cx,
      floorY + stepHeightActual / 2,
      z,
      stepWidth / 2,
      stepHeightActual / 2,
      stepDepth / 2,
    );
  }

  // --- Hall frame ---
  const hallCenterZ = cz - 0.6;
  const columnHeight = 4.4;
  const columnXs = [-5.2, -1.9, 1.9, 5.2];
  const frontColumnZ = hallCenterZ + 3.3;
  const backColumnZ = hallCenterZ - 3.4;
  const frontWallZ = hallCenterZ + 3.15;

  const columnGeometry = new THREE.CylinderGeometry(0.24, 0.26, columnHeight, 10);
  columnGeometry.translate(0, columnHeight / 2, 0);
  const plinthGeometry = new THREE.CylinderGeometry(0.38, 0.42, 0.26, 10);
  plinthGeometry.translate(0, 0.13, 0);

  const addColumn = (x: number, z: number): void => {
    const column = new THREE.Mesh(columnGeometry, materials.woodRed);
    column.position.set(x, topY, z);
    column.castShadow = true;
    column.receiveShadow = true;

    const plinth = new THREE.Mesh(plinthGeometry, materials.stoneDark);
    plinth.position.set(x, topY, z);
    plinth.castShadow = true;
    plinth.receiveShadow = true;

    group.add(column, plinth);
    physics.addCylinder(x, topY + columnHeight / 2, z, 0.28, columnHeight / 2);
  };

  for (const offsetX of columnXs) {
    addColumn(cx + offsetX, frontColumnZ);
    addColumn(cx + offsetX, backColumnZ);
  }
  addColumn(cx - 5.2, hallCenterZ);
  addColumn(cx + 5.2, hallCenterZ);

  // Lintel beams around the top of the columns.
  const lintelY = topY + columnHeight - 0.08;
  for (const z of [frontColumnZ, backColumnZ]) {
    addBox(materials.woodRed, 11.0, 0.4, 0.34, cx, lintelY, z);
  }
  for (const x of [-5.2, 5.2]) {
    addBox(materials.woodDark, 0.34, 0.4, 7.1, cx + x, lintelY, hallCenterZ);
  }

  // Simplified bracket row under the lower eave.
  const bracketGeometry = new THREE.BoxGeometry(0.34, 0.36, 0.5);
  for (const z of [frontColumnZ, backColumnZ]) {
    for (let i = -5; i <= 5; i++) {
      const bracket = new THREE.Mesh(bracketGeometry, materials.woodWarm);
      bracket.position.set(cx + i * 1.04, topY + 4.72, z);
      bracket.castShadow = true;
      group.add(bracket);
    }
  }
  for (const x of [-5.2, 5.2]) {
    for (let i = -3; i <= 3; i++) {
      const bracket = new THREE.Mesh(bracketGeometry, materials.woodWarm);
      bracket.position.set(cx + x, topY + 4.72, hallCenterZ + i * 1.04);
      bracket.rotation.y = Math.PI / 2;
      bracket.castShadow = true;
      group.add(bracket);
    }
  }

  // --- Walls ---
  const wallHeight = 4.2;
  const wallCenterY = topY + wallHeight / 2;
  const addWall = (
    width: number,
    depth: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
    solid: boolean,
  ): void => {
    addBox(material, width, wallHeight, depth, x, y, z);
    if (solid) {
      physics.addCuboid(x, y, z, width / 2, wallHeight / 2, depth / 2);
    }
  };

  addWall(10.4, 0.3, cx, wallCenterY, backColumnZ, materials.woodDark, true);
  const sideWallCenterZ = (frontWallZ + backColumnZ) / 2;
  const sideWallDepth = frontWallZ - backColumnZ;
  addWall(0.3, sideWallDepth, cx - 5.2, wallCenterY, sideWallCenterZ, materials.woodDark, true);
  addWall(0.3, sideWallDepth, cx + 5.2, wallCenterY, sideWallCenterZ, materials.woodDark, true);
  addWall(3.6, 0.26, cx - 3.4, wallCenterY, frontWallZ, materials.woodDark, true);
  addWall(3.6, 0.26, cx + 3.4, wallCenterY, frontWallZ, materials.woodDark, true);
  // Door header above the opening (no collider needed: it is above the player).
  addBox(materials.woodRed, 3.2, 0.8, 0.26, cx, topY + 3.8, frontWallZ);

  // Gold plaque above the door.
  addBox(materials.gold, 1.7, 0.55, 0.08, cx, topY + 4.32, frontColumnZ + 0.22);

  // --- Roofs ---
  const lowerEaveY = topY + 4.55;
  const lowerRoof = new THREE.Mesh(
    createHipRoofGeometry({
      halfWidth: 7.9,
      halfDepth: 5.6,
      topHalfWidth: 5.2,
      topHalfDepth: 2.9,
      height: 1.6,
      cornerLift: 0.9,
      curve: 1.5,
      segmentsX: 32,
      segmentsZ: 24,
    }),
    materials.roof,
  );
  lowerRoof.position.set(cx, lowerEaveY, hallCenterZ);
  lowerRoof.castShadow = true;
  lowerRoof.receiveShadow = true;
  group.add(lowerRoof);

  // Upper storey band between the two roofs.
  addBox(materials.woodDark, 10.0, 1.35, 5.2, cx, topY + 6.675, hallCenterZ);
  addBox(materials.woodRed, 10.16, 0.18, 5.36, cx, topY + 6.8, hallCenterZ);

  const upperEaveY = topY + 7.35;
  const upperRoof = new THREE.Mesh(
    createHipRoofGeometry({
      halfWidth: 6.3,
      halfDepth: 4.0,
      topHalfWidth: 3.9,
      topHalfDepth: 0,
      height: 1.9,
      cornerLift: 0.75,
      curve: 1.55,
      segmentsX: 28,
      segmentsZ: 20,
    }),
    materials.roof,
  );
  upperRoof.position.set(cx, upperEaveY, hallCenterZ);
  upperRoof.castShadow = true;
  upperRoof.receiveShadow = true;
  group.add(upperRoof);

  // Ridge beam, finials and central ornament.
  const ridgeY = upperEaveY + 1.9;
  const ridgeBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 8.4, 8),
    materials.roofDark,
  );
  ridgeBeam.rotation.z = Math.PI / 2;
  ridgeBeam.position.set(cx, ridgeY + 0.06, hallCenterZ);
  ridgeBeam.castShadow = true;
  group.add(ridgeBeam);

  const finialGeometry = new THREE.ConeGeometry(0.2, 0.8, 6);
  finialGeometry.translate(0, 0.4, 0);
  for (const side of [-1, 1]) {
    const finial = new THREE.Mesh(finialGeometry, materials.gold);
    finial.position.set(cx + side * 4.2, ridgeY + 0.12, hallCenterZ);
    finial.rotation.z = -side * 0.5;
    finial.castShadow = true;
    group.add(finial);
  }
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), materials.gold);
  orb.position.set(cx, ridgeY + 0.32, hallCenterZ);
  group.add(orb);

  // --- Lanterns on the front porch ---
  const lanternBodyGeometry = new THREE.SphereGeometry(0.3, 12, 10);
  lanternBodyGeometry.scale(1, 0.85, 1);
  const cordGeometry = new THREE.CylinderGeometry(0.02, 0.02, 0.55, 6);
  const capGeometry = new THREE.CylinderGeometry(0.16, 0.16, 0.06, 10);

  for (const side of [-1, 1]) {
    const lx = cx + side * 2.7;
    const lz = frontColumnZ + 0.05;

    const cord = new THREE.Mesh(cordGeometry, materials.woodDark);
    cord.position.set(lx, topY + 3.85, lz);

    const body = new THREE.Mesh(lanternBodyGeometry, materials.lantern);
    body.position.set(lx, topY + 3.3, lz);

    const capTop = new THREE.Mesh(capGeometry, materials.gold);
    capTop.position.set(lx, topY + 3.56, lz);

    const capBottom = new THREE.Mesh(capGeometry, materials.gold);
    capBottom.position.set(lx, topY + 3.04, lz);

    group.add(cord, body, capTop, capBottom);
  }

  return group;
}
