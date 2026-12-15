import * as THREE from 'three';
import { CONFIG } from '../config';

/**
 * Gradient sky dome. Gives a soft, hazy horizon that matches the valley fog.
 */
export function createSky(): THREE.Mesh {
  const { radius, topColor, horizonColor, bottomColor } = CONFIG.world.sky;

  const geometry = new THREE.SphereGeometry(radius, 32, 16);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(topColor) },
      horizonColor: { value: new THREE.Color(horizonColor) },
      bottomColor: { value: new THREE.Color(bottomColor) },
    },
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      varying vec3 vDirection;
      void main() {
        float h = normalize(vDirection).y;
        vec3 color = mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.55));
        color = mix(color, bottomColor, clamp(-h * 3.0, 0.0, 1.0));
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const sky = new THREE.Mesh(geometry, material);
  sky.name = 'Sky';
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  return sky;
}
