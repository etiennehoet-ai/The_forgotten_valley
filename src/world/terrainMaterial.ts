import * as THREE from 'three';
import { CONFIG } from '../config';
import { GLSL_VALUE_NOISE } from './shaderNoise';
import { createTerrainMask } from './terrainMask';

export type TerrainRenderMode = 'old' | 'zone' | 'new';

const MODES: readonly TerrainRenderMode[] = ['old', 'zone', 'new'];
const materialConfig = CONFIG.world.terrainMaterial;
const zoneConfig = materialConfig.zones;

/**
 * Extra ground zone settings passed to the shader, keyed by uniform name.
 * The same table builds the uniforms and their GLSL declarations, so names cannot drift apart.
 */
const zoneValues = {
  uBareScale: zoneConfig.bareEarth.scale,
  uBareEdge: zoneConfig.bareEarth.edge,
  uBareLow: zoneConfig.bareEarth.threshold.low,
  uBareHigh: zoneConfig.bareEarth.threshold.high,
  uBareWeight: zoneConfig.bareEarth.weight,
  uShortScale: zoneConfig.shortGrass.scale,
  uShortLow: zoneConfig.shortGrass.threshold.low,
  uShortHigh: zoneConfig.shortGrass.threshold.high,
  uShortBandLow: zoneConfig.shortGrass.edgeBand.low,
  uShortBandHigh: zoneConfig.shortGrass.edgeBand.high,
  uShortBandWeight: zoneConfig.shortGrass.edgeBand.weight,
  uShortUvScale: zoneConfig.shortGrass.uvScale,
  uShortTint: new THREE.Vector3(...zoneConfig.shortGrass.tint),
  uShortWeight: zoneConfig.shortGrass.weight,
  uShortNormal: zoneConfig.shortGrass.normalScale,
  uLeafScale: zoneConfig.leaves.scale,
  uLeafEdge: zoneConfig.leaves.edge,
  uLeafLow: zoneConfig.leaves.threshold.low,
  uLeafHigh: zoneConfig.leaves.threshold.high,
  uLeafBandLow: zoneConfig.leaves.edgeBand.low,
  uLeafBandHigh: zoneConfig.leaves.edgeBand.high,
  uLeafBandWeight: zoneConfig.leaves.edgeBand.weight,
  uLeafSpeckLarge: zoneConfig.leaves.speckScale.large,
  uLeafSpeckSmall: zoneConfig.leaves.speckScale.small,
  uLeafDotsLow: zoneConfig.leaves.dots.low,
  uLeafDotsHigh: zoneConfig.leaves.dots.high,
  uLeafDirtFade: zoneConfig.leaves.dirtFade,
  uLeafColorDark: new THREE.Color(zoneConfig.leaves.colors.dark),
  uLeafColorMid: new THREE.Color(zoneConfig.leaves.colors.mid),
  uLeafColorHighlight: new THREE.Color(zoneConfig.leaves.colors.highlight),
  uLeafHighlightLow: zoneConfig.leaves.highlightThreshold.low,
  uLeafHighlightHigh: zoneConfig.leaves.highlightThreshold.high,
  uLeafWeight: zoneConfig.leaves.weight,
  uLeafRoughness: zoneConfig.leaves.roughness,
  uLeafRoughnessWeight: zoneConfig.leaves.roughnessWeight,
  uPebbleScale: zoneConfig.pebbles.scale,
  uPebblePatchScale: zoneConfig.pebbles.patchScale,
  uPebblePatchLow: zoneConfig.pebbles.patchThreshold.low,
  uPebblePatchHigh: zoneConfig.pebbles.patchThreshold.high,
  uPebbleGroundDirt: zoneConfig.pebbles.ground.dirt,
  uPebbleGroundBare: zoneConfig.pebbles.ground.bareEarth,
  uPebbleGroundShort: zoneConfig.pebbles.ground.shortGrass,
  uPebbleCoreLow: zoneConfig.pebbles.core.low,
  uPebbleCoreHigh: zoneConfig.pebbles.core.high,
  uPebbleRimLow: zoneConfig.pebbles.rim.low,
  uPebbleRimHigh: zoneConfig.pebbles.rim.high,
  uPebbleRimDark: zoneConfig.pebbles.rimDark,
  uPebbleUvScale: zoneConfig.pebbles.uvScale,
  uPebbleTint: new THREE.Vector3(...zoneConfig.pebbles.tint),
  uPebbleWeight: zoneConfig.pebbles.weight,
  uPebbleRoughness: zoneConfig.pebbles.roughness,
  uPebbleNormal: zoneConfig.pebbles.normalScale,
};

/** GLSL declarations for the zone uniforms: numbers become float, vectors and colors become vec3. */
const ZONE_UNIFORM_DECLARATIONS = Object.entries(zoneValues)
  .map(([name, value]) => `uniform ${typeof value === 'number' ? 'float' : 'vec3'} ${name};`)
  .join('\n');

const zoneUniforms = Object.fromEntries(
  Object.entries(zoneValues).map(([name, value]) => [name, { value }]),
);

interface TerrainTextureSet {
  color: THREE.Texture;
  normal: THREE.Texture;
  /** Packed data map: R = ambient occlusion, G = roughness. */
  orm: THREE.Texture;
}

type TerrainTextureKey = keyof typeof materialConfig.textures;

interface TerrainMaterialController {
  mesh: THREE.Mesh;
  oldMaterial: THREE.MeshStandardMaterial;
  newMaterial: THREE.MeshStandardMaterial;
  mask: THREE.DataTexture;
  textures: THREE.Texture[];
  uZoneMode: { value: number };
  mode: TerrainRenderMode;
}

const DEFAULT_MODE: TerrainRenderMode = 'new';

let controller: TerrainMaterialController | null = null;
let disposed = false;
/** Mode requested by the URL or the T key, applied as soon as the material is ready. */
let desiredMode: TerrainRenderMode = DEFAULT_MODE;

function readInitialMode(): TerrainRenderMode {
  const requested = new URLSearchParams(window.location.search).get('terrain');
  return requested === 'old' || requested === 'zone' || requested === 'new' ? requested : DEFAULT_MODE;
}

function writeModeToUrl(mode: TerrainRenderMode): void {
  const url = new URL(window.location.href);
  url.searchParams.set('terrain', mode);
  window.history.replaceState(null, '', url);
}

/**
 * Loads the PBR textures, then swaps the terrain mesh to the layered material.
 * The original vertex-color material is kept so both renders can be compared at runtime.
 */
export function attachTerrainMaterial(
  mesh: THREE.Mesh,
  oldMaterial: THREE.MeshStandardMaterial,
): void {
  disposed = false;
  desiredMode = readInitialMode();
  void loadTerrainTextureSets()
    .then((sets) => {
      const textures = Object.values(sets).flatMap((set) => [set.color, set.normal, set.orm]);
      if (disposed) {
        for (const texture of textures) texture.dispose();
        return;
      }
      const { material, mask, uZoneMode } = createTerrainPbrMaterial(sets);
      controller = { mesh, oldMaterial, newMaterial: material, mask, textures, uZoneMode, mode: desiredMode };
      setTerrainMode(desiredMode);
    })
    .catch((error: unknown) => {
      console.warn('[terrain] Unable to load terrain PBR textures, keeping vertex colors.', error);
    });
}

/** Cycles old vertex colors -> new material in the test zone -> new material everywhere. */
export function cycleTerrainMode(): void {
  desiredMode = MODES[(MODES.indexOf(desiredMode) + 1) % MODES.length];
  writeModeToUrl(desiredMode);
  // Before the textures finish loading, the choice is kept and applied once ready.
  if (controller) setTerrainMode(desiredMode);
}

/** Releases the PBR material, its mask and its textures. */
export function disposeTerrainMaterial(): void {
  disposed = true;
  if (!controller) return;
  controller.newMaterial.dispose();
  controller.mask.dispose();
  for (const texture of controller.textures) texture.dispose();
  controller = null;
}

function setTerrainMode(mode: TerrainRenderMode): void {
  if (!controller) return;
  controller.mode = mode;
  controller.uZoneMode.value = mode === 'zone' ? 1 : 0;
  controller.mesh.material =
    mode === 'old' ? controller.oldMaterial : controller.newMaterial;
  console.info(`[terrain] material mode: ${mode}`);
}

async function loadTerrainTextureSets(): Promise<Record<TerrainTextureKey, TerrainTextureSet>> {
  const loader = new THREE.TextureLoader();
  const base = import.meta.env.BASE_URL;
  const keys: TerrainTextureKey[] = ['grass', 'dirt', 'rock'];
  const loaded: THREE.Texture[] = [];

  try {
    const entries = await Promise.all(
      keys.map(async (key) => {
        const files = materialConfig.textures[key];
        const load = async (path: string): Promise<THREE.Texture> => {
          const texture = await loader.loadAsync(`${base}${path}`);
          loaded.push(texture);
          return texture;
        };
        const [color, normal, orm] = await Promise.all([
          load(files.color),
          load(files.normal),
          load(files.orm),
        ]);

        // Base color only is sRGB. Normal and packed AO/roughness stay in NoColorSpace (linear data).
        color.colorSpace = THREE.SRGBColorSpace;
        normal.colorSpace = THREE.NoColorSpace;
        orm.colorSpace = THREE.NoColorSpace;

        for (const [kind, map] of Object.entries({ color, normal, orm })) {
          map.wrapS = THREE.RepeatWrapping;
          map.wrapT = THREE.RepeatWrapping;
          map.anisotropy = materialConfig.anisotropy;
          map.name = `terrain_${key}_${kind}`;
        }
        return [key, { color, normal, orm }] as const;
      }),
    );

    return Object.fromEntries(entries) as Record<TerrainTextureKey, TerrainTextureSet>;
  } catch (error) {
    for (const texture of loaded) texture.dispose();
    throw error;
  }
}

function createTerrainPbrMaterial(sets: Record<TerrainTextureKey, TerrainTextureSet>): {
  material: THREE.MeshStandardMaterial;
  mask: THREE.DataTexture;
  uZoneMode: { value: number };
} {
  const { tileMeters, rockFar, tint, normalStrength, roughness, testZone } = materialConfig;
  const mask = createTerrainMask();

  const uniforms = {
    tGrassColor: { value: sets.grass.color },
    tGrassNormal: { value: sets.grass.normal },
    tGrassOrm: { value: sets.grass.orm },
    tDirtColor: { value: sets.dirt.color },
    tDirtNormal: { value: sets.dirt.normal },
    tDirtOrm: { value: sets.dirt.orm },
    tRockColor: { value: sets.rock.color },
    tRockNormal: { value: sets.rock.normal },
    tRockOrm: { value: sets.rock.orm },
    tTerrainMask: { value: mask },
    uMaskExtent: { value: CONFIG.world.terrain.visualSize },
    uTileScale: {
      value: new THREE.Vector3(
        1 / tileMeters.grass,
        1 / tileMeters.dirt,
        1 / tileMeters.rock,
      ),
    },
    uRockFarScale: { value: 1 / rockFar.tileMeters },
    uRockFarFade: { value: new THREE.Vector2(rockFar.fadeStart, rockFar.fadeEnd) },
    uRockFarNormal: { value: rockFar.normalStrength },
    uGrassTint: { value: new THREE.Color(tint.grass) },
    uDirtTint: { value: new THREE.Color(tint.dirt) },
    uRockTint: { value: new THREE.Color(tint.rock) },
    uNormalStrength: {
      value: new THREE.Vector3(normalStrength.grass, normalStrength.dirt, normalStrength.rock),
    },
    uRoughnessBase: { value: new THREE.Vector3(roughness.grass, roughness.dirt, roughness.rock) },
    uAoStrength: { value: materialConfig.aoStrength },
    uContactStrength: { value: materialConfig.contactStrength },
    uMacroStrength: { value: materialConfig.macroStrength },
    uZoneCenter: { value: new THREE.Vector2(testZone.centerX, testZone.centerZ) },
    uZoneInner: { value: testZone.innerRadius },
    uZoneOuter: { value: testZone.outerRadius },
    uZoneWarp: { value: testZone.warp },
    uZoneMode: { value: 1 },
    ...zoneUniforms,
  };

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
  });
  material.name = 'TerrainPBR';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vTerrainWorldPos;
varying vec3 vTerrainWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${TERRAIN_FRAGMENT_PARS}`)
      .replace('#include <color_fragment>', TERRAIN_COLOR_BLOCK)
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor = mix(1.0, terrainRoughness, terrainBlendAmount);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `normal = normalize(mat3(viewMatrix) * normalize(mix(terrainGeoNormal, terrainWorldNormal, terrainBlendAmount)));`,
      );
  };
  material.customProgramCacheKey = () => 'terrain-pbr-v6';

  return { material, mask, uZoneMode: uniforms.uZoneMode };
}

const TERRAIN_FRAGMENT_PARS = /* glsl */ `
varying vec3 vTerrainWorldPos;
varying vec3 vTerrainWorldNormal;

uniform sampler2D tGrassColor;
uniform sampler2D tGrassNormal;
uniform sampler2D tGrassOrm;
uniform sampler2D tDirtColor;
uniform sampler2D tDirtNormal;
uniform sampler2D tDirtOrm;
uniform sampler2D tRockColor;
uniform sampler2D tRockNormal;
uniform sampler2D tRockOrm;
uniform sampler2D tTerrainMask;

uniform float uMaskExtent;
uniform vec3 uTileScale;
uniform float uRockFarScale;
uniform vec2 uRockFarFade;
uniform float uRockFarNormal;
uniform vec3 uGrassTint;
uniform vec3 uDirtTint;
uniform vec3 uRockTint;
uniform vec3 uNormalStrength;
uniform vec3 uRoughnessBase;
uniform float uAoStrength;
uniform float uContactStrength;
uniform float uMacroStrength;
uniform vec2 uZoneCenter;
uniform float uZoneInner;
uniform float uZoneOuter;
uniform float uZoneWarp;
uniform float uZoneMode;

// Extra ground zones (CONFIG.world.terrainMaterial.zones).
${ZONE_UNIFORM_DECLARATIONS}

vec3 terrainGeoNormal;
vec3 terrainWorldNormal;
float terrainRoughness;
float terrainBlendAmount;

${GLSL_VALUE_NOISE}

// Two octaves: enough for material edges and large-scale variation.
float terrainFbm(vec2 p) {
  return worldNoise(p) * 0.65 + worldNoise(p * 2.03 + vec2(7.7, 1.3)) * 0.35;
}

// Tangent direction of a world axis projected on the surface plane.
vec3 terrainProject(vec3 axis, vec3 n) {
  vec3 t = axis - n * dot(axis, n);
  float l = length(t);
  return l > 1e-4 ? t / l : vec3(0.0);
}

// Turns a tangent-space normal map sample into a world-space normal.
vec3 terrainPerturb(vec3 mapN, vec3 n, vec3 tu, vec3 tv) {
  vec3 p = tu * mapN.x + tv * mapN.y + n * mapN.z;
  return normalize(p + n * 1e-3);
}

// 1 inside the test zone, 0 outside, with a wide noise-warped transition.
float terrainZoneBlend(vec2 p) {
  if (uZoneMode < 0.5) return 1.0;
  vec2 d = p - uZoneCenter;
  float warp = (terrainFbm(p * 0.05 + vec2(9.1, 2.4)) - 0.5) * 2.0 * uZoneWarp
    + (worldNoise(p * 0.17 + vec2(-2.2, 6.8)) - 0.5) * 1.4;
  return 1.0 - smoothstep(uZoneInner, uZoneOuter, length(d) + warp);
}
`;

const TERRAIN_COLOR_BLOCK = /* glsl */ `
vec3 terrainN = normalize(vTerrainWorldNormal);
vec2 terrainP = vTerrainWorldPos.xz;
float terrainBlend = terrainZoneBlend(terrainP);
terrainGeoNormal = terrainN;
terrainBlendAmount = terrainBlend;

// Distribution mask: R dirt, G high-ground rock hint, B contact darkening around object bases.
vec3 terrainSplat = texture2D(tTerrainMask, terrainP / uMaskExtent + 0.5).rgb;

// Material weights: slope rock, path dirt, then grass as the remaining surface.
float terrainEdge = terrainFbm(terrainP * 0.11 + vec2(3.1, 7.4)) - 0.5;
float terrainBand = 4.0 * terrainSplat.x * (1.0 - terrainSplat.x);
// Soft, noise-warped dirt edge: the mask fades over about two metres and the shader widens it.
float terrainDirtNoise = terrainFbm(terrainP * 0.55 + vec2(1.2, 8.8)) - 0.5;
float terrainDirtWarp = terrainFbm(terrainP * 0.19 + vec2(7.3, 2.6)) - 0.5;
float terrainDirt = smoothstep(
  0.0,
  1.0,
  terrainSplat.x + (terrainDirtNoise * 0.55 + terrainDirtWarp * 0.35) * terrainBand
);
// Bare earth patches in the meadow.
float terrainBare = smoothstep(
  uBareLow,
  uBareHigh,
  terrainFbm(terrainP * uBareScale + vec2(4.6, 9.1)) + terrainEdge * uBareEdge
);
terrainDirt = max(terrainDirt, terrainBare * uBareWeight);
// Short, trampled grass: patches in the meadow and a band along the dirt edges.
float terrainShortGrass = smoothstep(uShortLow, uShortHigh, terrainFbm(terrainP * uShortScale + vec2(8.4, 3.2)));
terrainShortGrass = max(
  terrainShortGrass,
  smoothstep(uShortBandLow, uShortBandHigh, terrainBand) * uShortBandWeight
);
float terrainSlope = length(terrainN.xz) / max(abs(terrainN.y), 0.15);
float terrainSlopeRock = smoothstep(0.42, 0.95, terrainSlope + terrainEdge * 0.30);
float terrainHighRock = smoothstep(0.12, 0.70, terrainSplat.y + terrainEdge * 0.25);
float terrainRock = clamp(max(terrainSlopeRock, terrainHighRock), 0.0, 1.0);
vec3 terrainW = vec3(
  (1.0 - terrainRock) * (1.0 - terrainDirt),
  terrainDirt * (1.0 - 0.75 * terrainRock),
  terrainRock
);
terrainW /= (terrainW.x + terrainW.y + terrainW.z + 1e-5);

// Dead leaves: warm speckles on the forest floor and along the dirt edges.
float terrainLeafPatch = smoothstep(
  uLeafLow,
  uLeafHigh,
  terrainFbm(terrainP * uLeafScale + vec2(5.3, 1.9)) + terrainEdge * uLeafEdge
);
terrainLeafPatch = max(
  terrainLeafPatch,
  smoothstep(uLeafBandLow, uLeafBandHigh, terrainBand) * uLeafBandWeight
);
float terrainLeafSpeck = worldNoise(terrainP * uLeafSpeckLarge + vec2(1.1, 7.3));
float terrainLeafSpeck2 = worldNoise(terrainP * uLeafSpeckSmall + vec2(4.7, 2.2));
float terrainLeafDots = smoothstep(uLeafDotsLow, uLeafDotsHigh, terrainLeafSpeck * 0.6 + terrainLeafSpeck2 * 0.4);
float terrainLeaves = terrainLeafPatch * terrainLeafDots * (1.0 - terrainRock) * (1.0 - uLeafDirtFade * terrainDirt);

// Small pebbles: grey dots on dirt, bare earth and short grass, with a dark rim.
float terrainPebbleNoise = worldNoise(terrainP * uPebbleScale + vec2(3.3, 8.1));
float terrainPebblePatch = smoothstep(
  uPebblePatchLow,
  uPebblePatchHigh,
  terrainFbm(terrainP * uPebblePatchScale + vec2(6.1, 2.4))
);
float terrainPebbleGround = clamp(
  terrainDirt * uPebbleGroundDirt + terrainBare * uPebbleGroundBare + terrainShortGrass * uPebbleGroundShort,
  0.0,
  1.0
) * (1.0 - terrainRock);
float terrainPebbleCore = smoothstep(uPebbleCoreLow, uPebbleCoreHigh, terrainPebbleNoise);
float terrainPebble = terrainPebbleCore * terrainPebblePatch * terrainPebbleGround;
float terrainPebbleRim = smoothstep(uPebbleRimLow, uPebbleRimHigh, terrainPebbleNoise) * (1.0 - terrainPebbleCore) * terrainPebblePatch * terrainPebbleGround;

// World-space UVs with a slow domain warp to break texture repetition.
vec2 terrainWarp = vec2(
  worldNoise(terrainP * 0.055 + vec2(0.0, 3.7)),
  worldNoise(terrainP * 0.055 + vec2(5.2, 1.3))
) - 0.5;
vec2 terrainQ = terrainP + terrainWarp * 3.0;
vec3 terrainRP = vec3(terrainQ.x, vTerrainWorldPos.y, terrainQ.y);
vec2 terrainUvGrass = terrainQ * uTileScale.x;
vec2 terrainUvDirt = terrainQ * uTileScale.y + vec2(0.41, 0.17);
vec2 terrainUvRockTop = terrainRP.xz * uTileScale.z + vec2(0.23, 0.61);

// Rock: top projection on gentle ground, one side projection on steep faces.
float terrainTopW = pow(abs(terrainN.y), 4.0);
float terrainSideW = pow(max(abs(terrainN.x), abs(terrainN.z)), 4.0);
float terrainRockNorm = 1.0 / (terrainTopW + terrainSideW + 1e-5);
float terrainXSide = step(abs(terrainN.z), abs(terrainN.x));
vec2 terrainUvRockSide = mix(terrainRP.xy, terrainRP.zy, terrainXSide) * uTileScale.z + vec2(0.23, 0.61);
// Far rock: larger repeat with rotated UVs breaks the tiling on distant cliffs.
vec2 terrainUvRockFarTop = terrainUvRockTop.yx * uRockFarScale + vec2(0.37, 0.19);
vec2 terrainUvRockFarSide = terrainUvRockSide.yx * uRockFarScale + vec2(0.37, 0.19);
vec3 terrainRockSideU = mix(vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0), terrainXSide);

// Base colors.
vec3 terrainGrassCol = texture2D(tGrassColor, terrainUvGrass).rgb;
// Short grass: finer, lighter and drier than the meadow grass.
vec3 terrainGrassShortCol = texture2D(tGrassColor, terrainUvGrass * uShortUvScale + vec2(0.37, 0.61)).rgb;
terrainGrassCol = mix(terrainGrassCol, terrainGrassShortCol * uShortTint, terrainShortGrass * uShortWeight);
vec3 terrainDirtCol = texture2D(tDirtColor, terrainUvDirt).rgb;
vec3 terrainRockCol = (
  texture2D(tRockColor, terrainUvRockTop).rgb * terrainTopW
  + texture2D(tRockColor, terrainUvRockSide).rgb * terrainSideW
) * terrainRockNorm;
vec3 terrainRockFarCol = (
  texture2D(tRockColor, terrainUvRockFarTop).rgb * terrainTopW
  + texture2D(tRockColor, terrainUvRockFarSide).rgb * terrainSideW
) * terrainRockNorm;
float terrainRockPatch = terrainFbm(terrainP * 0.05 + vec2(3.7, 1.9));
float terrainCameraDistance = distance(vTerrainWorldPos, cameraPosition);
float terrainRockFar = smoothstep(uRockFarFade.x, uRockFarFade.y, terrainCameraDistance);
// Distance blend, eased by a slow noise so near detail stays in irregular patches.
terrainRockCol = mix(terrainRockCol, terrainRockFarCol, terrainRockFar * (0.6 + 0.4 * terrainRockPatch));
// Strata: slow horizontal layers and weather stains break the uniform rock look.
float terrainRockStrat = terrainFbm(vec2((terrainP.x * 0.6 + terrainP.y * 0.8) * 0.045, vTerrainWorldPos.y * 0.22) + vec2(2.3, 6.1));
terrainRockCol *= mix(0.8, 1.14, terrainRockStrat) * mix(vec3(1.0), vec3(1.1, 1.05, 0.95), terrainRockPatch);

// Slow brightness variation hides large-scale repetition.
float terrainMacroA = terrainFbm(terrainP * 0.035 + vec2(1.7, 4.9));
float terrainMacroB = worldNoise(terrainP * 0.115 + vec2(-3.1, 8.2));
float terrainBright =
  1.0 + (terrainMacroA - 0.5) * 2.0 * uMacroStrength + (terrainMacroB - 0.5) * uMacroStrength;

// Large-scale meadow variation: dry patches and darker forest floor.
float terrainDry = smoothstep(0.52, 0.82, terrainMacroA);
float terrainForest = smoothstep(0.5, 0.8, worldNoise(terrainP * 0.045 + vec2(11.3, 4.7)));
vec3 terrainGrassTint = uGrassTint
  * mix(vec3(1.0), vec3(1.22, 1.06, 0.72), terrainDry)
  * mix(vec3(1.0), vec3(0.74, 0.84, 0.74), terrainForest);

// Packed data maps: R = ambient occlusion, G = roughness (linear data).
vec2 terrainGrassOrm = texture2D(tGrassOrm, terrainUvGrass).rg;
vec2 terrainDirtOrm = texture2D(tDirtOrm, terrainUvDirt).rg;
// Rock blends top and side projections with the same weights as its color and normal.
vec2 terrainRockOrm = (
  texture2D(tRockOrm, terrainUvRockTop).rg * terrainTopW
  + texture2D(tRockOrm, terrainUvRockSide).rg * terrainSideW
) * terrainRockNorm;

terrainRoughness = clamp(
  terrainW.x * terrainGrassOrm.g * uRoughnessBase.x
  + terrainW.y * terrainDirtOrm.g * uRoughnessBase.y
  + terrainW.z * terrainRockOrm.g * uRoughnessBase.z,
  0.45,
  0.98
);
terrainRoughness = mix(terrainRoughness, uLeafRoughness, terrainLeaves * uLeafRoughnessWeight);
terrainRoughness = mix(terrainRoughness, uPebbleRoughness, terrainPebble);

// Ambient occlusion used only as a mild crevice darkening.
float terrainAo =
  terrainW.x * terrainGrassOrm.r + terrainW.y * terrainDirtOrm.r + terrainW.z * terrainRockOrm.r;

vec3 terrainNewColor =
  terrainGrassCol * terrainGrassTint * terrainW.x
  + terrainDirtCol * uDirtTint * terrainW.y
  + terrainRockCol * uRockTint * terrainW.z;
terrainNewColor *= terrainBright * mix(1.0, clamp(terrainAo, 0.0, 1.0), uAoStrength);
// Soft darkening where objects meet the ground.
terrainNewColor *= 1.0 - terrainSplat.z * uContactStrength;

// Dead leaves over the ground, then small pebbles with a dark rim.
vec3 terrainLeafCol = mix(uLeafColorDark, uLeafColorMid, terrainLeafSpeck2);
terrainLeafCol = mix(
  terrainLeafCol,
  uLeafColorHighlight,
  smoothstep(uLeafHighlightLow, uLeafHighlightHigh, terrainLeafSpeck)
);
terrainNewColor = mix(terrainNewColor, terrainLeafCol, terrainLeaves * uLeafWeight);
vec3 terrainPebbleCol = texture2D(tRockColor, terrainP * uPebbleUvScale + vec2(0.17, 0.43)).rgb * uPebbleTint;
terrainNewColor *= 1.0 - terrainPebbleRim * uPebbleRimDark;
terrainNewColor = mix(terrainNewColor, terrainPebbleCol, terrainPebble * uPebbleWeight);

// World-space normals. Grass and dirt use the top projection (U = +X, V = +Z).
vec3 terrainGrassMap = texture2D(tGrassNormal, terrainUvGrass).xyz * 2.0 - 1.0;
terrainGrassMap.xy *= uNormalStrength.x * (1.0 - uShortNormal * terrainShortGrass);
vec3 terrainGrassN = terrainPerturb(
  terrainGrassMap,
  terrainN,
  terrainProject(vec3(1.0, 0.0, 0.0), terrainN),
  terrainProject(vec3(0.0, 0.0, 1.0), terrainN)
);

vec3 terrainDirtMap = texture2D(tDirtNormal, terrainUvDirt).xyz * 2.0 - 1.0;
terrainDirtMap.xy *= uNormalStrength.y;
vec3 terrainDirtN = terrainPerturb(
  terrainDirtMap,
  terrainN,
  terrainProject(vec3(1.0, 0.0, 0.0), terrainN),
  terrainProject(vec3(0.0, 0.0, 1.0), terrainN)
);

float terrainRockRelief = uNormalStrength.z * mix(1.0, uRockFarNormal, terrainRockFar);
vec3 terrainRockTopMap = texture2D(tRockNormal, terrainUvRockTop).xyz * 2.0 - 1.0;
terrainRockTopMap.xy *= terrainRockRelief;
vec3 terrainRockTopN = terrainPerturb(
  terrainRockTopMap,
  terrainN,
  terrainProject(vec3(1.0, 0.0, 0.0), terrainN),
  terrainProject(vec3(0.0, 0.0, 1.0), terrainN)
);

vec3 terrainRockSideMap = texture2D(tRockNormal, terrainUvRockSide).xyz * 2.0 - 1.0;
terrainRockSideMap.xy *= terrainRockRelief;
vec3 terrainRockSideN = terrainPerturb(
  terrainRockSideMap,
  terrainN,
  terrainProject(terrainRockSideU, terrainN),
  terrainProject(vec3(0.0, 1.0, 0.0), terrainN)
);

vec3 terrainRockN = normalize(terrainRockTopN * terrainTopW + terrainRockSideN * terrainSideW);

terrainWorldNormal = normalize(
  terrainGrassN * terrainW.x + terrainDirtN * terrainW.y + terrainRockN * terrainW.z
);
// Pebbles are smooth: their surface follows the ground normal.
terrainWorldNormal = normalize(mix(terrainWorldNormal, terrainN, terrainPebble * uPebbleNormal));

// Blend old vertex color and new PBR surface with the test-zone factor.
diffuseColor.rgb = mix(vColor.rgb, terrainNewColor, terrainBlend);
`;
