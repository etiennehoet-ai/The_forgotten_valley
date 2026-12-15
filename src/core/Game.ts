import * as THREE from 'three';
import { CONFIG } from '../config';
import { Renderer } from './Renderer';
import { createEnvironment } from '../world/Environment';
import { createLighting } from '../world/Lighting';

/**
 * Owns the scene, the camera and the render loop.
 */
export class Game {
  private readonly container: HTMLElement;
  private readonly renderer: Renderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new Renderer(container);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(CONFIG.scene.backgroundColor);

    this.camera = new THREE.PerspectiveCamera(
      CONFIG.camera.fov,
      this.getAspect(),
      CONFIG.camera.near,
      CONFIG.camera.far,
    );
    this.camera.position.set(...CONFIG.camera.position);
    this.camera.lookAt(...CONFIG.camera.target);

    this.scene.add(createLighting(), createEnvironment());

    window.addEventListener('resize', this.handleResize);
  }

  start(): void {
    this.renderer.webgl.setAnimationLoop(this.render);
  }

  dispose(): void {
    this.renderer.webgl.setAnimationLoop(null);
    window.removeEventListener('resize', this.handleResize);

    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          material.dispose();
        }
      }
    });

    this.renderer.dispose();
  }

  private readonly render = (): void => {
    this.renderer.webgl.render(this.scene, this.camera);
  };

  private readonly handleResize = (): void => {
    this.camera.aspect = this.getAspect();
    this.camera.updateProjectionMatrix();
    this.renderer.resize(this.container.clientWidth, this.container.clientHeight);
  };

  private getAspect(): number {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    return width / height;
  }
}
