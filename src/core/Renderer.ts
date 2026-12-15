import * as THREE from 'three';
import { CONFIG } from '../config';

/**
 * Wraps the Three.js WebGL renderer and owns the canvas element.
 */
export class Renderer {
  readonly webgl: THREE.WebGLRenderer;

  constructor(container: HTMLElement) {
    this.webgl = new THREE.WebGLRenderer({ antialias: true });
    this.webgl.shadowMap.enabled = true;
    this.webgl.shadowMap.type = THREE.PCFShadowMap;
    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.outputColorSpace = THREE.SRGBColorSpace;

    container.appendChild(this.webgl.domElement);
    this.resize(container.clientWidth, container.clientHeight);
  }

  resize(width: number, height: number): void {
    this.webgl.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.renderer.maxPixelRatio));
    this.webgl.setSize(Math.max(width, 1), Math.max(height, 1));
  }

  dispose(): void {
    this.webgl.dispose();
    this.webgl.domElement.remove();
  }
}
