import type * as THREE from 'three';
import { CONFIG } from '../config';

const windDirection = CONFIG.world.wind.direction;

/**
 * Shared wind for grass tufts, wildflowers and bamboo leaves.
 * The wave is a pure function of time and world position, so every plant moves in one gust.
 * Bend runs from 0 at the root to 1 at the tip; the offset stays horizontal.
 */
export const WIND_GLSL = /* glsl */ `
uniform float windTime;
uniform float windStrength;
// Wind offset along the instance's own axes; bend is 0 at the root and 1 at the tip.
vec2 windOffset(float bend, vec3 worldPos, vec3 axisX, vec3 axisZ) {
  float phase = dot(worldPos.xz, vec2(0.42, 0.26));
  float wave = sin(windTime * 1.6 + phase) * (0.7 + 0.3 * sin(windTime * 0.5 + phase * 0.4));
  vec3 windWorld = vec3(${windDirection[0]}, 0.0, ${windDirection[1]});
  vec2 local = vec2(dot(normalize(axisX.xz), windWorld.xz), dot(normalize(axisZ.xz), windWorld.xz));
  return local * (bend * bend * wave * windStrength);
}
`;

export interface WindUniforms {
  time: { value: number };
  strength: { value: number };
}

export interface WindShader {
  uniforms: { [name: string]: THREE.IUniform };
  vertexShader: string;
  fragmentShader: string;
}

/** One wind clock and strength, shared by every wind-driven material. */
export function createWindUniforms(): WindUniforms {
  return {
    time: { value: 0 },
    strength: { value: CONFIG.world.grass.windStrength },
  };
}

/**
 * Adds the shared wind code to a material's vertex shader, plus one snippet that bends the
 * vertices. `extraParsGlsl` declares any extra uniform the snippet uses. Re-check this
 * patch (`#include <common>` and `#include <begin_vertex>`) if Three is upgraded.
 */
export function injectWind(
  shader: WindShader,
  wind: WindUniforms,
  beginGlsl: string,
  extraParsGlsl = '',
): void {
  shader.uniforms.windTime = wind.time;
  shader.uniforms.windStrength = wind.strength;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${WIND_GLSL}${extraParsGlsl ? `\n${extraParsGlsl}` : ''}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${beginGlsl}`);
}

/** Returns the per-frame callback that feeds the wind clock to the shaders. */
export function createWindClock(wind: WindUniforms): () => void {
  return () => {
    wind.time.value = performance.now() * 0.001;
  };
}
