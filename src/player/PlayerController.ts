import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Input } from '../core/Input';
import type { CharacterBody, Physics } from '../physics/Physics';
import { damp, shortestAngleDelta } from '../utils/math';
import type { Player } from './Player';

/**
 * Moves the player character through the physics world.
 * Camera-relative movement, walking, running, jumping, gravity, ground detection and collisions.
 * The controller only relies on the visual model's root object, so the model can be replaced.
 */
export class PlayerController {
  readonly character: CharacterBody;
  /** Feet position in world space. */
  readonly position = new THREE.Vector3();
  facingYaw: number;

  private readonly player: Player;
  private readonly physics: Physics;
  private readonly bodyCenterOffset: number;
  private readonly velocity = new THREE.Vector2();
  private verticalVelocity = 0;
  private grounded = false;

  constructor(player: Player, physics: Physics, spawn: THREE.Vector3) {
    this.player = player;
    this.physics = physics;
    const { radius, halfHeight, spawnYaw } = CONFIG.player;
    this.bodyCenterOffset = halfHeight + radius;
    this.facingYaw = spawnYaw;

    this.character = physics.createCharacter(radius, halfHeight, spawn);
    this.position.copy(spawn);

    this.player.object.position.copy(spawn);
    this.player.object.rotation.y = this.facingYaw;
  }

  update(dt: number, input: Input, cameraYaw: number): void {
    const { walkSpeed, runSpeed, jumpSpeed, gravity, acceleration, rotationSpeed } = CONFIG.player;

    // Movement is relative to the camera orientation.
    const forwardAxis = input.forwardAxis;
    const rightAxis = input.rightAxis;
    const dirX = -Math.sin(cameraYaw) * forwardAxis + Math.cos(cameraYaw) * rightAxis;
    const dirZ = -Math.cos(cameraYaw) * forwardAxis - Math.sin(cameraYaw) * rightAxis;
    const inputLength = Math.hypot(dirX, dirZ);
    const moving = inputLength > 0.001;

    const targetSpeed = input.running ? runSpeed : walkSpeed;
    const targetVx = moving ? (dirX / inputLength) * targetSpeed : 0;
    const targetVz = moving ? (dirZ / inputLength) * targetSpeed : 0;

    this.velocity.x = damp(this.velocity.x, targetVx, acceleration, dt);
    this.velocity.y = damp(this.velocity.y, targetVz, acceleration, dt);

    if (input.consumeJump() && this.grounded) {
      this.verticalVelocity = jumpSpeed;
      this.grounded = false;
    } else {
      this.verticalVelocity += gravity * dt;
      if (this.grounded && this.verticalVelocity < 0) {
        // Small downward push so the controller stays glued to slopes and steps.
        this.verticalVelocity = -2;
      }
    }

    const { collider, controller, body } = this.character;
    controller.computeColliderMovement(collider, {
      x: this.velocity.x * dt,
      y: this.verticalVelocity * dt,
      z: this.velocity.y * dt,
    });

    const movement = controller.computedMovement();
    const current = body.translation();
    body.setNextKinematicTranslation({
      x: current.x + movement.x,
      y: current.y + movement.y,
      z: current.z + movement.z,
    });

    this.physics.step();

    const after = body.translation();
    this.position.set(after.x, after.y - this.bodyCenterOffset, after.z);
    this.grounded = controller.computedGrounded();
    if (this.grounded && this.verticalVelocity < 0) {
      this.verticalVelocity = 0;
    }

    if (moving) {
      const targetYaw = Math.atan2(dirX, dirZ);
      const step = Math.min(1, rotationSpeed * dt);
      this.facingYaw += shortestAngleDelta(this.facingYaw, targetYaw) * step;
    }

    this.player.object.position.copy(this.position);
    this.player.object.rotation.y = this.facingYaw;

    const horizontalSpeed = Math.hypot(this.velocity.x, this.velocity.y);
    this.player.update(dt, {
      horizontalSpeed,
      grounded: this.grounded,
      verticalVelocity: this.verticalVelocity,
    });
  }

  get isGrounded(): boolean {
    return this.grounded;
  }
}
