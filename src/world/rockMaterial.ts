import * as THREE from 'three';
import { CONFIG } from '../config';

const rockConfig = CONFIG.world.rocks;
const terrainConfig = CONFIG.world.terrainMaterial;
// Direction from the rocks toward the sun (the sun light sits at focus + offset).
const sunOffset = CONFIG.lighting.sun.offset;
const sunDirection = new THREE.Vector3(sunOffset[0], sunOffset[1], sunOffset[2]).normalize();

interface RockTextureSet {
  color: THREE.Texture;
  normal: THREE.Texture;
  /** Packed data map: R = ambient occlusion, G = roughness. */
  orm: THREE.Texture;
}

interface RockMaterialState {
  material: THREE.MeshStandardMaterial;
  textures: THREE.Texture[];
}

let state: RockMaterialState | null = null;
let disposed = false;

/**
 * Loads the terrain rock textures and swaps the rock meshes (and the instanced pebbles)
 * to the textured material. The plain fallback material stays in place if loading fails.
 */
export function attachRockMaterial(
  meshes: THREE.Mesh[],
  fallback: THREE.MeshStandardMaterial,
  tint: { value: THREE.Color },
): void {
  disposed = false;
  const loader = new THREE.TextureLoader();
  const base = import.meta.env.BASE_URL;
  const files = terrainConfig.textures.rock;
  const load = (path: string): Promise<THREE.Texture> => loader.loadAsync(`${base}${path}`);

  void Promise.all([load(files.color), load(files.normal), load(files.orm)])
    .then(([color, normal, orm]) => {
      if (disposed) {
        for (const texture of [color, normal, orm]) texture.dispose();
        return;
      }
      // Base color only is sRGB. Normal and packed AO/roughness stay in NoColorSpace (linear data).
      color.colorSpace = THREE.SRGBColorSpace;
      normal.colorSpace = THREE.NoColorSpace;
      orm.colorSpace = THREE.NoColorSpace;
      for (const [kind, map] of Object.entries({ color, normal, orm })) {
        map.wrapS = THREE.RepeatWrapping;
        map.wrapT = THREE.RepeatWrapping;
        map.anisotropy = terrainConfig.anisotropy;
        map.name = `rock_${kind}`;
      }
      const material = createRockPbrMaterial({ color, normal, orm }, tint);
      state = { material, textures: [color, normal, orm] };
      for (const mesh of meshes) mesh.material = material;
      fallback.dispose();
    })
    .catch((error: unknown) => {
      console.warn('[rocks] Unable to load rock textures, keeping plain material.', error);
    });
}

/** Releases the textured rock material and its textures. */
export function disposeRockMaterial(): void {
  disposed = true;
  if (!state) return;
  state.material.dispose();
  for (const texture of state.textures) texture.dispose();
  state = null;
}

function createRockPbrMaterial(
  maps: RockTextureSet,
  tint: { value: THREE.Color },
): THREE.MeshStandardMaterial {
  const uniforms = {
    tRockColor: { value: maps.color },
    tRockNormal: { value: maps.normal },
    tRockOrm: { value: maps.orm },
    uRockTile: { value: 1 / rockConfig.textureMeters },
    uRockTint: tint,
    uRockNormalStrength: { value: rockConfig.normalStrength },
    uRockAoStrength: { value: rockConfig.aoStrength },
    uRockMoss: { value: rockConfig.mossStrength },
    uRockLichen: { value: rockConfig.lichenStrength },
    uRockSunDir: { value: sunDirection },
    uRockRoughness: { value: rockConfig.roughness },
  };

  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.name = 'RockPBR';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vRockWorldPos;\nvarying vec3 vRockWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#ifdef USE_INSTANCING
mat4 rockWorldMatrix = modelMatrix * instanceMatrix;
#else
mat4 rockWorldMatrix = modelMatrix;
#endif
vRockWorldPos = (rockWorldMatrix * vec4(transformed, 1.0)).xyz;
// World normal under non-uniform scale (rocks and pebbles are stretched on each axis).
mat3 rockModel = mat3(rockWorldMatrix);
vec3 rockAxis = vec3(dot(rockModel[0], rockModel[0]), dot(rockModel[1], rockModel[1]), dot(rockModel[2], rockModel[2]));
vRockWorldNormal = normalize(rockModel * (objectNormal / rockAxis));`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${ROCK_FRAGMENT_PARS}`)
      .replace('#include <color_fragment>', ROCK_COLOR_BLOCK)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rockRoughness, 0.5, 0.98);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix) * rockWorldNormal);');
  };
  material.customProgramCacheKey = () => 'rock-pbr-v3';
  return material;
}

const ROCK_FRAGMENT_PARS = /* glsl */ `
varying vec3 vRockWorldPos;
varying vec3 vRockWorldNormal;

uniform sampler2D tRockColor;
uniform sampler2D tRockNormal;
uniform sampler2D tRockOrm;
uniform float uRockTile;
uniform vec3 uRockTint;
uniform float uRockNormalStrength;
uniform float uRockAoStrength;
uniform float uRockMoss;
uniform float uRockLichen;
uniform vec3 uRockSunDir;
uniform float uRockRoughness;

vec3 rockWorldNormal;
float rockRoughness;

float rockHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float rockNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = rockHash(i);
  float b = rockHash(i + vec2(1.0, 0.0));
  float c = rockHash(i + vec2(0.0, 1.0));
  float d = rockHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float rockFbm(vec2 p) {
  return rockNoise(p) * 0.65 + rockNoise(p * 2.03 + vec2(7.7, 1.3)) * 0.35;
}
`;

const ROCK_COLOR_BLOCK = /* glsl */ `
vec3 rockN = normalize(vRockWorldNormal);
vec3 rockW = pow(abs(rockN), vec3(4.0));
rockW /= (rockW.x + rockW.y + rockW.z + 1e-5);

// Triplanar projection in world space: the texture keeps the same size on every rock.
vec3 rockP = vRockWorldPos * uRockTile;
vec2 rockUvX = rockP.zy;
vec2 rockUvY = rockP.xz;
vec2 rockUvZ = rockP.xy;

vec3 rockCol = (
  texture2D(tRockColor, rockUvX).rgb * rockW.x
  + texture2D(tRockColor, rockUvY).rgb * rockW.y
  + texture2D(tRockColor, rockUvZ).rgb * rockW.z
);
vec2 rockOrm = (
  texture2D(tRockOrm, rockUvX).rg * rockW.x
  + texture2D(tRockOrm, rockUvY).rg * rockW.y
  + texture2D(tRockOrm, rockUvZ).rg * rockW.z
);

// Per-rock tint, slow brightness variation and crevice darkening from the packed AO.
float rockMacro = rockFbm(vRockWorldPos.xz * 0.35 + vec2(vRockWorldPos.y * 0.25));
rockCol *= uRockTint * (0.88 + 0.24 * rockMacro);
// Per-instance color for the instanced pebbles (Three defines USE_COLOR for instance colors).
#ifdef USE_COLOR
rockCol *= vColor.rgb;
#endif
float rockAo = rockOrm.r;
rockCol *= mix(1.0, rockAo, uRockAoStrength);
rockRoughness = rockOrm.g * uRockRoughness;

// Slow colour variation: warm ochre stains and cooler grey patches.
float rockStain = rockFbm(vRockWorldPos.xz * 0.55 + vec2(vRockWorldPos.y * 0.4 + 11.3));
float rockCool = rockFbm(vRockWorldPos.zy * 0.5 + vec2(vRockWorldPos.x * 0.3 + 3.7));
rockCol *= mix(vec3(1.0), vec3(1.12, 1.02, 0.86), smoothstep(0.45, 0.8, rockStain) * 0.55);
rockCol *= mix(vec3(1.0), vec3(0.88, 0.94, 1.02), smoothstep(0.45, 0.8, rockCool) * 0.5);

// Moss: crevices (low AO), shaded faces (facing away from the sun) and upward faces.
float rockMossNoise = rockFbm(vRockWorldPos.xz * 0.9 + vec2(vRockWorldPos.y * 0.6));
// The packed AO map is mostly bright (median 0.94), so crevices start below about 0.9.
float rockCrevice = 1.0 - smoothstep(0.7, 0.98, rockAo);
float rockSun = dot(rockN, uRockSunDir);
float rockShade = 1.0 - smoothstep(-0.3, 0.7, rockSun);
float rockMossScore = rockCrevice * 0.95 + rockShade * 0.8 + rockN.y * 0.35 + rockMossNoise * 0.45 - 0.35;
float rockMoss = smoothstep(0.2, 0.7, rockMossScore) * uRockMoss;
vec3 rockMossCol = mix(vec3(0.13, 0.23, 0.07), vec3(0.28, 0.38, 0.12), rockMossNoise) * (0.8 + 0.4 * rockMacro);
rockCol = mix(rockCol, rockMossCol, rockMoss);
rockRoughness = mix(rockRoughness, 0.98, rockMoss);

// Lichens: small pale crusts on exposed faces, in grey-green, ochre and whitish tones.
float rockLichenMask = rockNoise(vRockWorldPos.zy * 1.7 + vec2(vRockWorldPos.x * 1.9 + 17.3));
float rockLichenNoise = rockNoise(vRockWorldPos.xz * 3.1 + vec2(vRockWorldPos.y * 2.7 + 5.1));
float rockLichen = smoothstep(0.62, 0.78, rockLichenMask) * smoothstep(0.35, 0.7, rockLichenNoise);
rockLichen *= (1.0 - rockMoss) * (1.0 - rockCrevice) * smoothstep(-0.1, 0.5, rockSun) * uRockLichen;
float rockLichenHue = rockNoise(vRockWorldPos.xz * 0.9 + vec2(vRockWorldPos.y * 0.8 + 31.7));
vec3 rockLichenCol = mix(vec3(0.32, 0.35, 0.26), vec3(0.4, 0.36, 0.2), smoothstep(0.35, 0.65, rockLichenHue));
rockLichenCol = mix(rockLichenCol, vec3(0.42, 0.43, 0.38), smoothstep(0.65, 0.9, rockLichenHue));
rockCol = mix(rockCol, rockLichenCol, rockLichen * 0.75);
rockRoughness = mix(rockRoughness, 0.95, rockLichen);

diffuseColor.rgb = rockCol;

// Triplanar normal map, blended with the same axis weights.
vec3 rockMapX = texture2D(tRockNormal, rockUvX).xyz * 2.0 - 1.0;
vec3 rockMapY = texture2D(tRockNormal, rockUvY).xyz * 2.0 - 1.0;
vec3 rockMapZ = texture2D(tRockNormal, rockUvZ).xyz * 2.0 - 1.0;
rockMapX.xy *= uRockNormalStrength;
rockMapY.xy *= uRockNormalStrength;
rockMapZ.xy *= uRockNormalStrength;
vec3 rockNx = vec3(rockMapX.z, rockMapX.y, rockMapX.x);
vec3 rockNy = vec3(rockMapY.x, rockMapY.z, rockMapY.y);
vec3 rockNz = vec3(rockMapZ.x, rockMapZ.y, rockMapZ.z);
rockWorldNormal = normalize(rockNx * rockW.x + rockNy * rockW.y + rockNz * rockW.z);
`;
