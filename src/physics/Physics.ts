import RAPIER from '@dimforge/rapier3d-compat';

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export interface CharacterBody {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  controller: RAPIER.KinematicCharacterController;
}

/**
 * Thin wrapper around the Rapier physics world.
 * The character is kinematic and moves through a Rapier character controller.
 */
export class Physics {
  readonly world: RAPIER.World;

  private constructor() {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  }

  static async create(): Promise<Physics> {
    await RAPIER.init();
    return new Physics();
  }

  addHeightfield(segments: number, heights: Float32Array, size: number): void {
    const desc = RAPIER.ColliderDesc.heightfield(segments, segments, heights, {
      x: size,
      y: 1,
      z: size,
    });
    this.world.createCollider(desc);
  }

  addCuboid(
    x: number,
    y: number,
    z: number,
    hx: number,
    hy: number,
    hz: number,
    yaw = 0,
  ): void {
    const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z);
    if (yaw !== 0) {
      desc.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
    }
    this.world.createCollider(desc);
  }

  addCylinder(x: number, y: number, z: number, radius: number, halfHeight: number): void {
    const desc = RAPIER.ColliderDesc.cylinder(halfHeight, radius).setTranslation(x, y, z);
    this.world.createCollider(desc);
  }

  addConvexHull(points: Float32Array, x: number, y: number, z: number, fallbackRadius: number): void {
    const desc = RAPIER.ColliderDesc.convexHull(points);
    if (desc) {
      desc.setTranslation(x, y, z);
      this.world.createCollider(desc);
      return;
    }
    const fallback = RAPIER.ColliderDesc.ball(fallbackRadius).setTranslation(x, y, z);
    this.world.createCollider(fallback);
  }

  createCharacter(radius: number, halfHeight: number, feetPosition: Point3): CharacterBody {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        feetPosition.x,
        feetPosition.y + halfHeight + radius,
        feetPosition.z,
      ),
    );
    const collider = this.world.createCollider(RAPIER.ColliderDesc.capsule(halfHeight, radius), body);

    const controller = this.world.createCharacterController(0.02);
    controller.enableAutostep(0.4, 0.2, false);
    controller.enableSnapToGround(0.45);
    controller.setMaxSlopeClimbAngle((52 * Math.PI) / 180);
    controller.setMinSlopeSlideAngle((38 * Math.PI) / 180);
    controller.setApplyImpulsesToDynamicBodies(false);

    return { body, collider, controller };
  }

  castRay(
    origin: Point3,
    direction: Point3,
    maxDistance: number,
    excludeBody?: RAPIER.RigidBody,
  ): number | null {
    const ray = new RAPIER.Ray(origin, direction);
    const hit = this.world.castRay(
      ray,
      maxDistance,
      true,
      undefined,
      undefined,
      undefined,
      excludeBody,
    );
    return hit ? hit.timeOfImpact : null;
  }

  step(): void {
    this.world.step();
  }

  dispose(): void {
    this.world.free();
  }
}
