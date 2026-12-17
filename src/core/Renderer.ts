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
    const safeWidth = Math.max(width, 1);
    const safeHeight = Math.max(height, 1);
    const deviceRatio = Math.min(window.devicePixelRatio, CONFIG.renderer.maxPixelRatio);
    // Keep the rendered pixel count under the budget; the browser upscales to the canvas size.
    const budgetRatio = Math.sqrt(CONFIG.renderer.maxPixels / (safeWidth * safeHeight));
    this.webgl.setPixelRatio(Math.min(deviceRatio, budgetRatio));
    this.webgl.setSize(safeWidth, safeHeight);
  }

  dispose(): void {
    this.webgl.dispose();
    this.webgl.domElement.remove();
  }
}
