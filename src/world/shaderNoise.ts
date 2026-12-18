/** Hash and smooth 2D value noise (0..1), shared by the terrain and mountain shaders. */
export const GLSL_VALUE_NOISE = /* glsl */ `
float worldHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float worldNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = worldHash(i);
  float b = worldHash(i + vec2(1.0, 0.0));
  float c = worldHash(i + vec2(0.0, 1.0));
  float d = worldHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
`;
