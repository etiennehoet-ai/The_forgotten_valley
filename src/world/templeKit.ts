import * as THREE from 'three';
import { clamp } from '../utils/math';

/**
 * Materials shared by the temple and other traditional buildings of the valley.
 * One set of instances keeps the architecture visually and technically consistent.
 */
export const templeMaterials = {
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

export interface RoofOptions {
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
export function createHipRoofGeometry(options: RoofOptions): THREE.BufferGeometry {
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
