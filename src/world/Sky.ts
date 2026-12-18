import * as THREE from 'three';
import { CONFIG } from '../config';
import { smoothstep, valueNoise2D } from '../utils/math';
import { GLSL_VALUE_NOISE } from './shaderNoise';

export interface Sky {
  mesh: THREE.Mesh;
  /**
   * Advances the clouds and the slow cloud passages.
   * Returns the sun visibility: 0 under a cloud, 1 in full sun.
   */
  update(time: number): number;
}

const skyConfig = CONFIG.world.sky;
const cloudsConfig = skyConfig.clouds;
const passagesConfig = skyConfig.passages;

const SKY_VERTEX = /* glsl */ `
varying vec3 vSkyDirection;

void main() {
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  // Direction from the camera, so the sun and clouds stay fixed in the world.
  vSkyDirection = worldPosition.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const SKY_FRAGMENT = /* glsl */ `
varying vec3 vSkyDirection;

uniform vec3 uTopColor;
uniform vec3 uMidColor;
uniform vec3 uHorizonColor;
uniform vec3 uBottomColor;
uniform vec2 uGradToMid;
uniform vec2 uGradToTop;
uniform float uGradBottomEnd;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform vec3 uCloudShade;
uniform vec3 uCloudLight;
uniform vec2 uCloudDrift;
uniform float uTime;
uniform float uSkyVis;
uniform float uSkyDim;
uniform float uCoverage;
uniform float uCloudScale;
uniform float uCloudDetail;
uniform float uCloudStretch;
uniform float uCloudOpacity;
uniform float uCloudSpeed;
uniform float uCloudEdge;
uniform float uCloudErosion;
uniform vec2 uDetailWeights;
uniform float uCloudDetailSpeed;
uniform float uCloudPlaneOffset;
uniform float uCloudPlaneMin;
uniform float uHorizonFadeStart;
uniform float uHorizonFadeEnd;
uniform float uCloudLitBase;
uniform float uCloudLitSunGain;
uniform float uCloudLitSunPower;
uniform float uCloudLitThickness;
uniform float uCirrusCoverage;
uniform float uCirrusEdge;
uniform float uCirrusStretch;
uniform float uCirrusScale;
uniform float uCirrusOpacity;
uniform float uCirrusSpeed;
uniform float uSunDiscSize;
uniform float uSunDiscEdge;
uniform float uSunDiscStrength;
uniform float uSunHaloStrength;
uniform vec3 uHaloPowers;
uniform vec3 uHaloWeights;
uniform float uGlowPower;
uniform float uGlowHeight;
uniform float uHaloCloudFade;
uniform float uGlowCloudFade;
uniform float uDiscCloudFade;
uniform float uSunPowerMin;

${GLSL_VALUE_NOISE}

// Three octaves of value noise, normalised to 0..1.
float skyFbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 3; i++) {
    sum += worldNoise(p) * amp;
    p = p * 2.03 + vec2(7.1, 3.7);
    amp *= 0.5;
  }
  return sum / 0.875;
}

// Projection of a sky direction on a flat cloud layer: clouds stretch toward the horizon.
vec2 skyCloudUv(vec3 d) {
  return d.xz / max(d.y + uCloudPlaneOffset, uCloudPlaneMin);
}

// Puffs: 3 fbm octaves plus 2 detail octaves (5 noise samples), 0..1.
float skyPuffs(vec2 plane, vec2 wind) {
  vec2 uv = plane * uCloudScale * vec2(1.0, uCloudStretch) + wind;
  float base = skyFbm(uv);
  float detail = worldNoise(uv * uCloudDetail + wind * uCloudDetailSpeed) * uDetailWeights.x
    + worldNoise(uv * uCloudDetail * 2.1 + vec2(4.7, 9.3)) * uDetailWeights.y;
  return smoothstep(uCoverage, uCoverage + uCloudEdge, base - detail * uCloudErosion);
}

// Thin cirrus veil (1 noise sample), 0..1.
float skyCirrus(vec2 plane, vec2 wind) {
  vec2 cirrusUv = plane * uCirrusScale * vec2(1.0, uCirrusStretch)
    + wind * uCirrusSpeed + vec2(5.7, 1.3);
  return smoothstep(uCirrusCoverage, uCirrusCoverage + uCirrusEdge, worldNoise(cirrusUv))
    * uCirrusOpacity;
}

// Total cloud cover at a point of the cloud plane. Also used for the mask in front of the
// sun, so the mask and the drawn clouds always match.
float skyCloudCover(vec2 plane, vec2 wind) {
  return max(skyPuffs(plane, wind), skyCirrus(plane, wind));
}

void main() {
  vec3 d = normalize(vSkyDirection);

  // Gradient from zenith to horizon, then below the horizon.
  vec3 col = mix(uHorizonColor, uMidColor, smoothstep(uGradToMid.x, uGradToMid.y, d.y));
  col = mix(col, uTopColor, smoothstep(uGradToTop.x, uGradToTop.y, d.y));
  col = mix(col, uBottomColor, 1.0 - smoothstep(uGradBottomEnd, 0.0, d.y));

  float sunDot = max(dot(d, uSunDir), 0.0);
  float halo = pow(sunDot, uHaloPowers.x) * uHaloWeights.x
    + pow(sunDot, uHaloPowers.y) * uHaloWeights.y
    + pow(sunDot, uHaloPowers.z) * uHaloWeights.z;
  // Warm glow along the horizon on the sun side.
  float glow = pow(sunDot, uGlowPower) * (1.0 - smoothstep(0.0, uGlowHeight, d.y));

  // Clouds above the horizon only. The clouds in view cost 6 noise samples per pixel.
  // The cloud mask in front of the sun costs 6 more, but only for pixels within about
  // 87 degrees of the sun (further away, halo, glow and disc have no visible effect).
  float puffs = 0.0;
  float density = 0.0;
  float sunCloud = 0.0;
  if (d.y > 0.0) {
    vec2 plane = skyCloudUv(d);
    vec2 wind = uCloudDrift * uTime * uCloudSpeed;
    puffs = skyPuffs(plane, wind);
    density = max(puffs, skyCirrus(plane, wind));
    // Fade clouds into the horizon haze.
    density *= smoothstep(uHorizonFadeStart, uHorizonFadeEnd, d.y);

    // Same cloud mask in front of the sun hides the disc and the halo.
    if (sunDot > 0.05 && uSunDir.y > uHorizonFadeEnd) {
      sunCloud = skyCloudCover(skyCloudUv(uSunDir), wind)
        * smoothstep(uHorizonFadeStart, uHorizonFadeEnd, uSunDir.y);
    }
  }

  float sunPower = mix(uSunPowerMin, 1.0, uSkyVis);
  col += uSunColor * halo * uSunHaloStrength * sunPower * (1.0 - uHaloCloudFade * sunCloud);
  col += uSunColor * glow * uSunHaloStrength * sunPower * (1.0 - uGlowCloudFade * sunCloud);
  float disc = smoothstep(uSunDiscSize - uSunDiscEdge, uSunDiscSize + uSunDiscEdge, sunDot);
  col += uSunColor * disc * uSunDiscStrength * sunPower * (1.0 - uDiscCloudFade * sunCloud);

  // Cloud colour: bright edges toward the sun, cooler and darker in thick parts.
  float lit = clamp(
    uCloudLitBase + uCloudLitSunGain * pow(sunDot, uCloudLitSunPower) - uCloudLitThickness * puffs,
    0.0,
    1.0
  );
  vec3 cloudCol = mix(uCloudShade, uCloudLight, lit) * mix(uSkyDim, 1.0, uSkyVis);
  col = mix(col, cloudCol, density * uCloudOpacity);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Sky dome: gradient, sun disc with halo, and fine clouds drifting with the wind.
 * Cloud passages slowly dim the light through update() and the returned visibility.
 */
/** Reads a config number or throws a clear error that names the config path. */
function configNumber(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`CONFIG.${path} must be a finite number (got ${String(value)}).`);
  }
  return value;
}

/** Reads a hex colour number from the config, such as 0x3f76b5. */
function configColor(value: unknown, path: string): THREE.Color {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new Error(`CONFIG.${path} must be a hex colour number such as 0x3f76b5 (got ${String(value)}).`);
  }
  return new THREE.Color(value);
}

function configNumbers(value: unknown, length: number, path: string): number[] {
  if (!Array.isArray(value) || value.length !== length) {
    throw new Error(
      `CONFIG.${path} must be an array of ${length} numbers (got ${JSON.stringify(value)}).`,
    );
  }
  return value.map((item, index) => configNumber(item, `${path}[${index}]`));
}

function configPair(value: unknown, path: string): [number, number] {
  const items = configNumbers(value, 2, path);
  return [items[0], items[1]];
}

function configTriple(value: unknown, path: string): [number, number, number] {
  const items = configNumbers(value, 3, path);
  return [items[0], items[1], items[2]];
}

/** Fails early when a GLSL uniform and the uniforms object do not declare the same names. */
function assertUniforms(shader: string, uniforms: Record<string, THREE.IUniform>): void {
  const declared = new Set(
    Array.from(shader.matchAll(/uniform\s+\w+\s+(\w+)\s*;/g), (match) => match[1]),
  );
  const provided = new Set(Object.keys(uniforms));
  const missing = [...declared].filter((name) => !provided.has(name));
  const unused = [...provided].filter((name) => !declared.has(name));
  if (missing.length > 0 || unused.length > 0) {
    throw new Error(
      `[sky] uniform mismatch: no value for ${missing.join(', ') || 'none'}; ` +
        `no GLSL declaration for ${unused.join(', ') || 'none'}.`,
    );
  }
}

export function createSky(): Sky {
  const sunDirection = new THREE.Vector3(
    ...configTriple(CONFIG.lighting.sun.offset, 'lighting.sun.offset'),
  );
  if (sunDirection.lengthSq() === 0) {
    throw new Error('CONFIG.lighting.sun.offset must not be [0, 0, 0].');
  }
  sunDirection.normalize();
  const horizonFade = configPair(cloudsConfig.horizonFade, 'world.sky.clouds.horizonFade');
  const num = (value: unknown, path: string) => ({ value: configNumber(value, path) });
  const uniforms = {
    uTopColor: { value: configColor(skyConfig.topColor, 'world.sky.topColor') },
    uMidColor: { value: configColor(skyConfig.midColor, 'world.sky.midColor') },
    uHorizonColor: { value: configColor(skyConfig.horizonColor, 'world.sky.horizonColor') },
    uBottomColor: { value: configColor(skyConfig.bottomColor, 'world.sky.bottomColor') },
    uGradToMid: {
      value: new THREE.Vector2(...configPair(skyConfig.gradient.toMid, 'world.sky.gradient.toMid')),
    },
    uGradToTop: {
      value: new THREE.Vector2(...configPair(skyConfig.gradient.toTop, 'world.sky.gradient.toTop')),
    },
    uGradBottomEnd: num(skyConfig.gradient.bottomEnd, 'world.sky.gradient.bottomEnd'),
    uSunColor: { value: configColor(skyConfig.sun.color, 'world.sky.sun.color') },
    uSunDir: { value: sunDirection },
    uCloudShade: { value: configColor(cloudsConfig.shadeColor, 'world.sky.clouds.shadeColor') },
    uCloudLight: { value: configColor(cloudsConfig.lightColor, 'world.sky.clouds.lightColor') },
    uCloudDrift: {
      value: new THREE.Vector2(...configPair(CONFIG.world.wind.direction, 'world.wind.direction')),
    },
    uTime: { value: 0 },
    uSkyVis: { value: 1 },
    uSkyDim: num(passagesConfig.skyDim, 'world.sky.passages.skyDim'),
    uCoverage: num(cloudsConfig.coverage, 'world.sky.clouds.coverage'),
    uCloudScale: num(cloudsConfig.scale, 'world.sky.clouds.scale'),
    uCloudDetail: num(cloudsConfig.detailScale, 'world.sky.clouds.detailScale'),
    uCloudStretch: num(cloudsConfig.stretch, 'world.sky.clouds.stretch'),
    uCloudOpacity: num(cloudsConfig.opacity, 'world.sky.clouds.opacity'),
    uCloudSpeed: num(cloudsConfig.speed, 'world.sky.clouds.speed'),
    uCloudEdge: num(cloudsConfig.edge, 'world.sky.clouds.edge'),
    uCloudErosion: num(cloudsConfig.detailErosion, 'world.sky.clouds.detailErosion'),
    uDetailWeights: {
      value: new THREE.Vector2(
        ...configPair(cloudsConfig.detailWeights, 'world.sky.clouds.detailWeights'),
      ),
    },
    uCloudDetailSpeed: num(cloudsConfig.detailSpeed, 'world.sky.clouds.detailSpeed'),
    uCloudPlaneOffset: num(cloudsConfig.plane.offset, 'world.sky.clouds.plane.offset'),
    uCloudPlaneMin: num(cloudsConfig.plane.min, 'world.sky.clouds.plane.min'),
    uHorizonFadeStart: { value: horizonFade[0] },
    uHorizonFadeEnd: { value: horizonFade[1] },
    uCloudLitBase: num(cloudsConfig.lighting.base, 'world.sky.clouds.lighting.base'),
    uCloudLitSunGain: num(cloudsConfig.lighting.sunGain, 'world.sky.clouds.lighting.sunGain'),
    uCloudLitSunPower: num(cloudsConfig.lighting.sunPower, 'world.sky.clouds.lighting.sunPower'),
    uCloudLitThickness: num(
      cloudsConfig.lighting.thicknessDarken,
      'world.sky.clouds.lighting.thicknessDarken',
    ),
    uCirrusCoverage: num(cloudsConfig.cirrus.coverage, 'world.sky.clouds.cirrus.coverage'),
    uCirrusEdge: num(cloudsConfig.cirrus.edge, 'world.sky.clouds.cirrus.edge'),
    uCirrusStretch: num(cloudsConfig.cirrus.stretch, 'world.sky.clouds.cirrus.stretch'),
    uCirrusScale: num(cloudsConfig.cirrus.scale, 'world.sky.clouds.cirrus.scale'),
    uCirrusOpacity: num(cloudsConfig.cirrus.opacity, 'world.sky.clouds.cirrus.opacity'),
    uCirrusSpeed: num(cloudsConfig.cirrus.speed, 'world.sky.clouds.cirrus.speed'),
    uSunDiscSize: num(skyConfig.sun.discSize, 'world.sky.sun.discSize'),
    uSunDiscEdge: num(skyConfig.sun.discEdge, 'world.sky.sun.discEdge'),
    uSunDiscStrength: num(skyConfig.sun.discStrength, 'world.sky.sun.discStrength'),
    uSunHaloStrength: num(skyConfig.sun.haloStrength, 'world.sky.sun.haloStrength'),
    uHaloPowers: {
      value: new THREE.Vector3(
        ...configTriple(skyConfig.sun.halo.powers, 'world.sky.sun.halo.powers'),
      ),
    },
    uHaloWeights: {
      value: new THREE.Vector3(
        ...configTriple(skyConfig.sun.halo.weights, 'world.sky.sun.halo.weights'),
      ),
    },
    uGlowPower: num(skyConfig.sun.glow.power, 'world.sky.sun.glow.power'),
    uGlowHeight: num(skyConfig.sun.glow.height, 'world.sky.sun.glow.height'),
    uHaloCloudFade: num(skyConfig.sun.cloudFade.halo, 'world.sky.sun.cloudFade.halo'),
    uGlowCloudFade: num(skyConfig.sun.cloudFade.glow, 'world.sky.sun.cloudFade.glow'),
    uDiscCloudFade: num(skyConfig.sun.cloudFade.disc, 'world.sky.sun.cloudFade.disc'),
    uSunPowerMin: num(passagesConfig.sunPowerMin, 'world.sky.passages.sunPowerMin'),
  };
  assertUniforms(SKY_FRAGMENT, uniforms);
  const material = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(skyConfig.radius, 32, 16), material);
  mesh.name = 'Sky';
  mesh.frustumCulled = false;
  // Drawn after the other opaque objects, so pixels hidden by the scene skip the cloud shader.
  mesh.renderOrder = 1;

  return {
    mesh,
    update(time: number): number {
      uniforms.uTime.value = time;
      // Slow noise in time: mostly sunny, with occasional passages under a cloud.
      const noise = valueNoise2D(time * passagesConfig.speed + 4.3, 9.1);
      const visibility = 1 - smoothstep(passagesConfig.start, passagesConfig.end, noise);
      uniforms.uSkyVis.value = visibility;
      return visibility;
    },
  };
}
