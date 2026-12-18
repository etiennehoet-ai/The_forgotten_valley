import * as THREE from 'three';
import { CONFIG } from '../config';
import { Player } from '../player/Player';
import { PlayerController } from '../player/PlayerController';
import { ThirdPersonCamera } from '../player/ThirdPersonCamera';
import type { Physics } from '../physics/Physics';
import { Ui } from '../ui/Ui';
import { createLighting, type Lighting } from '../world/Lighting';
import type { WorldModels } from '../world/modelAssets';
import { disposeBamboo } from '../world/Bamboo';
import { disposeBushes } from '../world/Bushes';
import { disposeMountains } from '../world/Mountains';
import { disposePathMaterial } from '../world/Path';
import { disposeRockMaterial } from '../world/rockMaterial';
import { getSpawnPoint } from '../world/terrainData';
import { cycleTerrainMode, disposeTerrainMaterial } from '../world/terrainMaterial';
import type { Sky } from '../world/Sky';
import { createWorld } from '../world/World';
import { Input, type LookMode } from './Input';
import { Renderer } from './Renderer';

const MAX_DELTA = 0.05;

/**
 * Owns the scene, the camera, the player and the render loop.
 */
export class Game {
  private readonly container: HTMLElement;
  private readonly renderer: Renderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly lighting: Lighting;
  private readonly sky: Sky;
  private readonly fog: THREE.Fog;
  private readonly fogColor: THREE.Color;
  private readonly fogColorDim: THREE.Color;
  private readonly physics: Physics;
  private readonly input: Input;
  private readonly player: Player;
  private readonly controller: PlayerController;
  private readonly thirdPerson: ThirdPersonCamera;
  private readonly ui: Ui;
  private started = false;
  private paused = true;
  private pointerLockUnavailable = false;
  private dragLookFallback = false;
  private lastTime = 0;

  constructor(container: HTMLElement, physics: Physics, models: WorldModels) {
    this.container = container;
    this.physics = physics;
    this.renderer = new Renderer(container);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(CONFIG.scene.backgroundColor);
    this.fog = new THREE.Fog(CONFIG.world.fog.color, CONFIG.world.fog.near, CONFIG.world.fog.far);
    this.scene.fog = this.fog;
    this.fogColor = new THREE.Color(CONFIG.world.fog.color);
    this.fogColorDim = new THREE.Color(CONFIG.world.sky.passages.fogTint);

    this.camera = new THREE.PerspectiveCamera(
      CONFIG.camera.fov,
      this.getAspect(),
      CONFIG.camera.near,
      CONFIG.camera.far,
    );

    this.lighting = createLighting();
    const world = createWorld(physics, models);
    this.sky = world.sky;
    this.scene.add(this.lighting.group, world.group);

    // Updates the physics query structures before the camera ray casts.
    physics.step();

    const spawnPoint = getSpawnPoint();
    const spawn = new THREE.Vector3(spawnPoint.x, spawnPoint.y, spawnPoint.z);
    this.player = new Player();
    this.scene.add(this.player.object);

    this.input = new Input(this.renderer.webgl.domElement);
    this.controller = new PlayerController(this.player, physics, spawn);
    this.thirdPerson = new ThirdPersonCamera(
      this.camera,
      this.input,
      physics,
      this.controller.character.body,
      spawn,
    );

    this.ui = new Ui({
      onStart: () => this.beginExploration(),
      onResume: () => this.beginExploration(),
    });
    this.ui.showStart();

    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('resize', this.handleResize);

    this.lighting.update(this.controller.position);
    this.applySkyLight(this.sky.update(0));
    this.render();
  }

  start(): void {
    this.renderer.webgl.setAnimationLoop(this.tick);
  }

  dispose(): void {
    this.renderer.webgl.setAnimationLoop(null);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('resize', this.handleResize);
    this.input.dispose();
    disposeTerrainMaterial();
    disposeRockMaterial();
    disposePathMaterial();
    disposeMountains();
    disposeBushes();
    disposeBamboo();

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
    this.physics.dispose();
  }

  private beginExploration(): void {
    const canvas = this.renderer.webgl.domElement;

    if (this.pointerLockUnavailable || typeof canvas.requestPointerLock !== 'function') {
      this.pointerLockUnavailable = true;
      this.activatePlaying('drag');
      return;
    }

    try {
      const result = canvas.requestPointerLock() as unknown;
      if (result instanceof Promise) {
        result.catch((error: unknown) => this.handlePointerLockFailure(error));
      } else {
        // Older API without promise: fall back if the lock did not happen shortly after the click.
        window.setTimeout(() => {
          if (!this.started && !this.input.pointerLocked) {
            this.pointerLockUnavailable = true;
            this.activatePlaying('drag');
          }
        }, 800);
      }
    } catch (error) {
      this.handlePointerLockFailure(error);
    }
  }

  private handlePointerLockFailure(error: unknown): void {
    // NotAllowedError is transient (re-locking too soon after Escape, missing user gesture):
    // the start/pause screen simply stays visible so the player can click again.
    // Any other refusal means this page context cannot use pointer lock (for example an
    // embedded browser reporting SecurityError or WrongDocumentError): switch to drag look.
    const transient = error instanceof DOMException && error.name === 'NotAllowedError';
    if (!transient) {
      this.pointerLockUnavailable = true;
      this.activatePlaying('drag');
    }
  }

  private activatePlaying(lookMode: LookMode): void {
    this.dragLookFallback = lookMode === 'drag';
    this.input.setDragLook(this.dragLookFallback);
    this.started = true;
    this.paused = false;
    this.input.clear();
    this.input.setCapture(true);
    this.lastTime = performance.now();
    this.ui.showPlaying(lookMode);
  }

  private pause(): void {
    this.paused = true;
    this.input.setCapture(false);
    if (this.started) {
      this.ui.showPause();
    }
  }

  private readonly handlePointerLockChange = (): void => {
    if (this.input.pointerLocked) {
      this.activatePlaying('pointer');
    } else if (!this.dragLookFallback) {
      this.pause();
    }
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    // Compare terrain materials: old vertex colors, test zone, new material everywhere.
    if (event.code === 'KeyT' && !event.repeat) {
      cycleTerrainMode();
    }
    // In drag-look mode, Escape is not handled by the browser, so the game handles it.
    if (event.code === 'Escape' && this.started && !this.paused && !this.input.pointerLocked) {
      this.pause();
    }
  };

  private readonly tick = (): void => {
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, MAX_DELTA);
    this.lastTime = now;

    // Clouds keep drifting and light passages continue while paused.
    this.applySkyLight(this.sky.update(now * 0.001));

    if (!this.paused) {
      this.controller.update(dt, this.input, this.thirdPerson.yawAngle);
      this.thirdPerson.update(dt, this.controller.position);
      // Hide the model when the camera is squeezed very close to the character.
      this.player.object.visible =
        this.thirdPerson.distanceToFocus > CONFIG.camera.hidePlayerDistance;
      this.lighting.update(this.controller.position);
    }

    this.render();
  };

  /** Cloud passages dim the lights, the fog and the sky a little, then brighten them again. */
  private applySkyLight(visibility: number): void {
    this.lighting.setSunVisibility(visibility);
    this.fog.color.copy(this.fogColorDim).lerp(this.fogColor, visibility);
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
