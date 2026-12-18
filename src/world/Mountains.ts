import * as THREE from 'three';
import { CONFIG } from '../config';
import { valueNoise2D } from '../utils/math';
import { createRandom, type SeededRandom } from '../utils/random';
import { mergeParts, paintGeometryColor } from './meshUtils';
import { GLSL_VALUE_NOISE } from './shaderNoise';

interface MountainLook {
  rock: number;
  strata: number;
  foot: number;
}

/** Per-peak colour multiplier: each peak picks one of the hue ranges. */
interface MountainTint {
  hues: readonly (readonly [number, number])[];
  saturation: readonly [number, number];
  lightness: readonly [number, number];
}

/** Shape controls for the low-poly mountains. */
interface MountainShape {
  sectors: number;
  levels: readonly number[];
  /** Strength of the per-angle radius variation (ridges). */
  ridge: number;
  /** Strength of the per-ring radius variation (shoulders and ledges). */
  ringVar: number;
  /** Height wobble on the upper rings. */
  wobble: number;
}

/** Smaller companion peaks around a main peak, to break the plain cone silhouette. */
interface SatelliteRule {
  count: number;
  radius: readonly [number, number];
  height: readonly [number, number];
  /** Distance from the main summit, as a share of its radius. */
  spread: readonly [number, number];
}

interface MountainBand {
  count: number;
  seed: number;
  distance: readonly [number, number];
  radius: readonly [number, number];
  height: readonly [number, number];
  baseY: number;
  /** Extra height toward the back of the valley (-z). */
  backBoost: number;
  look: MountainLook;
  tint: MountainTint;
  shape?: MountainShape;
  satellites?: SatelliteRule;
  extraPeaks?: readonly Peak[];
}

interface MountainMaterialState {
  materials: THREE.MeshStandardMaterial[];
  texture: THREE.Texture;
}

const mountainMaterialConfig = CONFIG.world.mountains.material;

let state: MountainMaterialState | null = null;
let disposed = false;

interface Peak {
  angle: number;
  distance: number;
  radius: number;
  height: number;
  seed: number;
}

/** Tall hero peaks behind the temple that frame the valley. */
const HERO_PEAKS: readonly Peak[] = [
  { angle: -Math.PI / 2 - 0.26, distance: 156, radius: 78, height: 94, seed: 611 },
  { angle: -Math.PI / 2 + 0.19, distance: 162, radius: 72, height: 86, seed: 733 },
];

const DEFAULT_SHAPE: MountainShape = {
  sectors: 10,
  levels: [0, 0.2, 0.42, 0.64, 0.84, 1],
  ridge: 0.5,
  ringVar: 0,
  wobble: 0.12,
};

/** Far range: more sectors and rings, stronger ridges and shoulders, so peaks read as massifs. */
const FAR_SHAPE: MountainShape = {
  sectors: 15,
  levels: [0, 0.13, 0.28, 0.44, 0.6, 0.75, 0.88, 1],
  ridge: 0.62,
  ringVar: 0.24,
  wobble: 0.2,
};

const FAR_SATELLITES: SatelliteRule = {
  count: 2,
  radius: [0.5, 0.78],
  height: [0.45, 0.78],
  spread: [0.45, 0.9],
};

/** Green-grey peaks with some warm ones, on the foothills and the near range. */
const NEAR_TINT: MountainTint = {
  hues: [
    [0.2, 0.36],
    [0.08, 0.14],
  ],
  saturation: [0.05, 0.13],
  lightness: [0.82, 0.98],
};

/** Far range: cool blue, warm ochre and green-grey peaks, with wider tone variation. */
const FAR_TINT: MountainTint = {
  hues: [
    [0.54, 0.63],
    [0.07, 0.13],
    [0.26, 0.38],
  ],
  saturation: [0.12, 0.28],
  lightness: [0.74, 0.96],
};

/**
 * Jagged low-poly mountain: rings of vertices from the base up to a single peak.
 */
function createMountainGeometry(
  radius: number,
  height: number,
  seed: number,
  shape: MountainShape = DEFAULT_SHAPE,
): THREE.BufferGeometry {
  const { sectors, levels, ridge: ridgeAmount, ringVar, wobble: wobbleAmount } = shape;
  const peakX = (valueNoise2D(seed, 3.1) - 0.5) * radius * 0.3;
  const peakZ = (valueNoise2D(seed, 7.7) - 0.5) * radius * 0.3;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < levels.length; r++) {
    const t = levels[r];
    for (let s = 0; s < sectors; s++) {
      const angle = (s / sectors) * Math.PI * 2;
      const ridge =
        0.72 +
        ridgeAmount *
          valueNoise2D(Math.cos(angle) * 1.6 + seed, Math.sin(angle) * 1.6 + seed * 1.7);
      // Ring-level radius variation: bulges and ledges on the slopes (0 = plain cone).
      const shoulder =
        1 + ringVar * (valueNoise2D(seed + r * 2.9 + 11.7, s * 1.3 + seed * 0.7) - 0.5) * 2;
      const ringRadius = t === 1 ? 0 : radius * Math.pow(1 - t, 1.1) * ridge * shoulder;
      const wobble =
        t === 1
          ? 0
          : (valueNoise2D(seed + r * 2.3, angle * 1.9 + seed) - 0.5) *
            height *
            wobbleAmount *
            (1 - Math.pow(t, 4));
      positions.push(
        Math.cos(angle) * ringRadius + peakX * t,
        height * t + wobble,
        Math.sin(angle) * ringRadius + peakZ * t,
      );
    }
  }

  for (let r = 0; r < levels.length - 1; r++) {
    for (let s = 0; s < sectors; s++) {
      const a = r * sectors + s;
      const b = r * sectors + ((s + 1) % sectors);
      const c = (r + 1) * sectors + s;
      const d = (r + 1) * sectors + ((s + 1) % sectors);
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** One colour multiplier for a peak, picked from the band tint ranges. */
function peakTint(rng: SeededRandom, tint: MountainTint): THREE.Color {
  const range = tint.hues[rng.int(0, tint.hues.length - 1)];
  return new THREE.Color().setHSL(
    rng.range(range[0], range[1]),
    rng.range(tint.saturation[0], tint.saturation[1]),
    rng.range(tint.lightness[0], tint.lightness[1]),
  );
}

/**
 * Three continuous rings of low-poly mountains around the valley: green foothills
 * just past the terrain, a taller near range, and a far blue range fading into fog.
 * Peaks in each band are merged into one mesh to keep draw calls low.
 */
export function createMountains(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Mountains';

  const { foothillCount, nearCount, farCount, centerZ } = CONFIG.world.mountains;
  const { foothill, near, far } = mountainMaterialConfig;

  const bands: readonly MountainBand[] = [
    {
      count: foothillCount,
      seed: 2711,
      distance: [94, 118],
      radius: [26, 40],
      height: [14, 24],
      baseY: -5,
      backBoost: 0.25,
      look: foothill,
      tint: NEAR_TINT,
    },
    {
      count: nearCount,
      seed: 4107,
      distance: [134, 158],
      radius: [52, 74],
      height: [46, 66],
      baseY: -8,
      backBoost: 0.3,
      look: near,
      tint: NEAR_TINT,
      extraPeaks: HERO_PEAKS,
    },
    {
      count: farCount,
      seed: 9203,
      distance: [184, 214],
      radius: [76, 100],
      height: [74, 100],
      baseY: -10,
      backBoost: 0.3,
      look: far,
      tint: FAR_TINT,
      shape: FAR_SHAPE,
      satellites: FAR_SATELLITES,
    },
  ];

  const meshes: { mesh: THREE.Mesh; look: MountainLook }[] = [];
  for (const band of bands) {
    const rng = createRandom(band.seed);
    const parts: THREE.BufferGeometry[] = [];
    const peaks: Peak[] = [];

    for (let i = 0; i < band.count; i++) {
      const angle = (i / band.count) * Math.PI * 2 + rng.range(-0.1, 0.1);
      const back = Math.max(0, -Math.sin(angle));
      const front = Math.max(0, Math.sin(angle) - 0.3);
      peaks.push({
        angle,
        distance: rng.range(band.distance[0], band.distance[1]),
        radius: rng.range(band.radius[0], band.radius[1]),
        height:
          rng.range(band.height[0], band.height[1]) *
          (1 + band.backBoost * back) *
          (1 - 0.14 * front),
        seed: band.seed + i * 17.3,
      });
    }
    if (band.extraPeaks) {
      peaks.push(...band.extraPeaks);
    }

    for (const peak of peaks) {
      const px = Math.cos(peak.angle) * peak.distance;
      const pz = centerZ + Math.sin(peak.angle) * peak.distance;
      const tint = peakTint(rng, band.tint);
      const geometry = createMountainGeometry(peak.radius, peak.height, peak.seed, band.shape);
      geometry.rotateY(rng.range(0, Math.PI * 2));
      geometry.translate(px, band.baseY, pz);
      paintGeometryColor(geometry, tint);
      parts.push(geometry);

      // Companion peaks share the main tint and base, so the group reads as one massif.
      if (!band.satellites) continue;
      for (let k = 0; k < band.satellites.count; k++) {
        const bearing = rng.range(0, Math.PI * 2);
        const offset = peak.radius * rng.range(band.satellites.spread[0], band.satellites.spread[1]);
        const satRadius = peak.radius * rng.range(band.satellites.radius[0], band.satellites.radius[1]);
        const satHeight = peak.height * rng.range(band.satellites.height[0], band.satellites.height[1]);
        const satellite = createMountainGeometry(
          satRadius,
          satHeight,
          peak.seed + 101.3 + k * 37.9,
          band.shape,
        );
        satellite.rotateY(rng.range(0, Math.PI * 2));
        satellite.translate(px + Math.cos(bearing) * offset, band.baseY, pz + Math.sin(bearing) * offset);
        paintGeometryColor(satellite, tint);
        parts.push(satellite);
      }
    }

    const merged = mergeParts(parts, 'Unable to build mountain range geometry');
    // Plain tone used until the rock texture loads, and kept if it fails.
    const fallback = new THREE.MeshStandardMaterial({
      color: band.look.rock,
      roughness: 1,
      flatShading: true,
      side: THREE.DoubleSide,
      vertexColors: true,
    });
    const mesh = new THREE.Mesh(merged, fallback);
    mesh.name = 'MountainRange';
    group.add(mesh);
    meshes.push({ mesh, look: band.look });
  }

  attachMountainMaterial(meshes);
  return group;
}

/**
 * Loads the terrain rock color texture and swaps the mountain bands to the strata material.
 * The plain tone material stays in place if loading fails.
 */
function attachMountainMaterial(entries: readonly { mesh: THREE.Mesh; look: MountainLook }[]): void {
  disposed = false;
  const loader = new THREE.TextureLoader();
  const base = import.meta.env.BASE_URL;

  void loader
    .loadAsync(`${base}${CONFIG.world.terrainMaterial.textures.rock.color}`)
    .then((texture) => {
      if (disposed) {
        texture.dispose();
        return;
      }
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = CONFIG.world.terrainMaterial.anisotropy;
      texture.name = 'mountain_rock_color';
      const materials: THREE.MeshStandardMaterial[] = [];
      for (const { mesh, look } of entries) {
        const fallback = mesh.material as THREE.MeshStandardMaterial;
        const material = createMountainMaterial(look, texture);
        materials.push(material);
        mesh.material = material;
        fallback.dispose();
      }
      state = { materials, texture };
    })
    .catch((error: unknown) => {
      console.warn('[mountains] Unable to load rock texture, keeping plain tones.', error);
    });
}

/** Releases the textured mountain materials and their texture. */
export function disposeMountains(): void {
  disposed = true;
  if (!state) return;
  for (const material of state.materials) material.dispose();
  state.texture.dispose();
  state = null;
}

const MOUNTAIN_FRAGMENT_PARS = /* glsl */ `
varying vec3 vMountainPos;
varying vec3 vMountainNormal;

uniform sampler2D tMountainRock;
uniform float uRockScale;
uniform vec3 uRockColor;
uniform vec3 uStrataColor;
uniform vec3 uFootColor;
uniform float uStrataMeters;
uniform float uStrataStrength;
uniform float uFootHeight;
uniform float uHazeMax;

${GLSL_VALUE_NOISE}
`;

/** World-space rock detail, strata bands and lower-slope tint. The geometry has no UVs. */
const MOUNTAIN_COLOR_BLOCK = /* glsl */ `
vec3 mountainN = normalize(vMountainNormal);
vec3 mountainAxisW = pow(abs(mountainN), vec3(3.0)) + 0.0001;
vec3 mountainRock = (
  texture2D(tMountainRock, vMountainPos.zy * uRockScale).rgb * mountainAxisW.x
  + texture2D(tMountainRock, vMountainPos.xz * uRockScale + vec2(0.37, 0.11)).rgb * mountainAxisW.y
  + texture2D(tMountainRock, vMountainPos.xy * uRockScale + vec2(0.63, 0.29)).rgb * mountainAxisW.z
) / (mountainAxisW.x + mountainAxisW.y + mountainAxisW.z);
// Luminance around the texture mean (about 0.07 in linear space) gives a detail factor near 1.
float mountainDetail = clamp(dot(mountainRock, vec3(0.299, 0.587, 0.114)) / 0.07, 0.45, 1.75);
// Strata: warped horizontal layers, plus thin dark seams at a finer spacing.
float mountainWarp = (worldNoise(vMountainPos.xz * 0.035) - 0.5) * 1.6
  + (worldNoise(vMountainPos.xz * 0.11 + vec2(5.3, 2.1)) - 0.5) * 0.5;
float mountainLayer = vMountainPos.y / uStrataMeters
  + mountainWarp
  + (vMountainPos.x * 0.6 + vMountainPos.z * 0.8) * 0.02;
float mountainBand = smoothstep(0.2, 0.85, 0.5 + 0.5 * sin(mountainLayer * 6.2831853));
float mountainSeam = smoothstep(0.88, 1.0, 0.5 + 0.5 * sin((mountainLayer * 2.7 + 0.37) * 6.2831853));
vec3 mountainCol = mix(uRockColor, uStrataColor, mountainBand * uStrataStrength);
mountainCol *= 1.0 - mountainSeam * 0.32 * uStrataStrength;
// Lower slopes: mossy green on the foothills and near range, pale haze on the far range.
float mountainFoot = 1.0 - smoothstep(0.0, uFootHeight, vMountainPos.y);
mountainCol = mix(mountainCol, uFootColor, mountainFoot * 0.75);
// Slow patches break the uniformity.
mountainCol *= 0.9 + 0.2 * worldNoise(vMountainPos.xz * 0.02 + vec2(3.1, 7.7));
mountainCol *= mountainDetail;
// Per-peak tint from the vertex colour attribute.
diffuseColor.rgb = mountainCol * vColor.rgb;
`;

/** Haze capped below the full fog: distant peaks keep part of their own tone and strata. */
const MOUNTAIN_FOG_CHUNK = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float mountainHaze = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
  #else
    float mountainHaze = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, min(mountainHaze, uHazeMax));
#endif
`;

function createMountainMaterial(look: MountainLook, rockTexture: THREE.Texture): THREE.MeshStandardMaterial {
  const uniforms = {
    tMountainRock: { value: rockTexture },
    uRockScale: { value: 1 / mountainMaterialConfig.rockTileMeters },
    uRockColor: { value: new THREE.Color(look.rock) },
    uStrataColor: { value: new THREE.Color(look.strata) },
    uFootColor: { value: new THREE.Color(look.foot) },
    uStrataMeters: { value: mountainMaterialConfig.strataMeters },
    uStrataStrength: { value: mountainMaterialConfig.strataStrength },
    uFootHeight: { value: mountainMaterialConfig.footHeight },
    uHazeMax: { value: mountainMaterialConfig.hazeMax },
  };
  const material = new THREE.MeshStandardMaterial({
    roughness: 1,
    metalness: 0,
    flatShading: true,
    side: THREE.DoubleSide,
    vertexColors: true,
  });
  material.name = 'MountainRock';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vMountainPos;\nvarying vec3 vMountainNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvMountainPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vMountainNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${MOUNTAIN_FRAGMENT_PARS}`)
      .replace('#include <color_fragment>', MOUNTAIN_COLOR_BLOCK)
      .replace('#include <fog_fragment>', MOUNTAIN_FOG_CHUNK);
  };
  material.customProgramCacheKey = () => 'mountain-rock-v2';
  return material;
}
