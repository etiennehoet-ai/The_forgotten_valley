import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Input } from '../core/Input';
import type { CharacterBody, Physics } from '../physics/Physics';
import { clamp, damp } from '../utils/math';

/**
 * Orbiting third-person camera.
 * Independent from the player model: it only follows a target position.
 * Mouse controls yaw and pitch, the wheel adjusts the distance,
 * and a physics ray cast keeps the camera out of obstacles.
 */
export class ThirdPersonCamera {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly input: Input;
  private readonly physics: Physics;
  private readonly excludeBody: CharacterBody['body'];

  private yaw = 0;
  private pitch: number = CONFIG.camera.initialPitch;
  private distance: number = CONFIG.camera.distance;
  private readonly focus = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private effectiveDistance: number = CONFIG.camera.distance;

  constructor(
    camera: THREE.PerspectiveCamera,
    input: Input,
    physics: Physics,
    excludeBody: CharacterBody['body'],
    initialTarget: THREE.Vector3,
  ) {
    this.camera = camera;
    this.input = input;
    this.physics = physics;
    this.excludeBody = excludeBody;

    this.focus.set(
      initialTarget.x,
      initialTarget.y + CONFIG.camera.heightOffset,
      initialTarget.z,
    );
    this.applyPosition();
  }

  get yawAngle(): number {
    return this.yaw;
  }

  /** Current distance between the camera and its focus point, after obstacle avoidance. */
  get distanceToFocus(): number {
    return this.effectiveDistance;
  }

  update(dt: number, target: THREE.Vector3): void {
    const {
      sensitivity,
      minPitch,
      maxPitch,
      minDistance,
      maxDistance,
      zoomSpeed,
      followSmoothing,
      heightOffset,
    } = CONFIG.camera;

    const mouse = this.input.consumeMouseDelta();
    this.yaw -= mouse.x * sensitivity;
    this.pitch = clamp(this.pitch + mouse.y * sensitivity, minPitch, maxPitch);
    this.distance = clamp(
      this.distance + this.input.consumeWheel() * zoomSpeed,
      minDistance,
      maxDistance,
    );

    this.focus.x = damp(this.focus.x, target.x, followSmoothing, dt);
    this.focus.y = damp(this.focus.y, target.y + heightOffset, followSmoothing, dt);
    this.focus.z = damp(this.focus.z, target.z, followSmoothing, dt);

    this.applyPosition();
  }

  private applyPosition(): void {
    const cosPitch = Math.cos(this.pitch);
    this.direction.set(
      Math.sin(this.yaw) * cosPitch,
      Math.sin(this.pitch),
      Math.cos(this.yaw) * cosPitch,
    );

    let distance = this.distance;
    const hit = this.physics.castRay(this.focus, this.direction, distance, this.excludeBody);
    if (hit !== null) {
      distance = Math.max(CONFIG.camera.minCollisionDistance, Math.min(distance, hit - 0.25));
    }
    this.effectiveDistance = distance;

    this.camera.position.set(
      this.focus.x + this.direction.x * distance,
      this.focus.y + this.direction.y * distance,
      this.focus.z + this.direction.z * distance,
    );
    this.camera.lookAt(this.focus);
  }
}
