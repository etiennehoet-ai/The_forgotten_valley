import * as THREE from 'three';
import { CONFIG } from '../config';
import { damp } from '../utils/math';

export interface PlayerAnimationState {
  horizontalSpeed: number;
  grounded: boolean;
  verticalVelocity: number;
}

function createPart(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  return mesh;
}

/**
 * Provisional traveler model built from simple shapes.
 * It is only a visual placeholder: the controller drives it through `object` and `update`,
 * so the model can be replaced later without touching the controller.
 */
export class Player {
  readonly object = new THREE.Group();

  private readonly body = new THREE.Group();
  private readonly legLeft = new THREE.Group();
  private readonly legRight = new THREE.Group();
  private readonly armLeft = new THREE.Group();
  private readonly armRight = new THREE.Group();
  private phase = 0;
  private time = 0;

  constructor() {
    this.object.name = 'Player';
    this.body.name = 'TravelerBody';
    this.object.add(this.body);

    const robe = new THREE.MeshStandardMaterial({ color: 0x2f4f80, roughness: 0.85 });
    const robeDark = new THREE.MeshStandardMaterial({ color: 0x243b5e, roughness: 0.9 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xd9a57c, roughness: 0.8 });
    const hair = new THREE.MeshStandardMaterial({ color: 0x1c1a19, roughness: 0.9 });
    const straw = new THREE.MeshStandardMaterial({
      color: 0xc9a35c,
      roughness: 0.95,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    const strawDark = new THREE.MeshStandardMaterial({ color: 0xa9853f, roughness: 0.95, flatShading: true });
    const leather = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.9 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x2b303c, roughness: 0.9 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xc99a3e, roughness: 0.5, metalness: 0.4 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x2c3138, roughness: 0.6, metalness: 0.3 });
    const sash = new THREE.MeshStandardMaterial({ color: 0xc08a3e, roughness: 0.85 });

    // Legs and feet (pivots at the hips for the walk swing).
    const legPivots: ReadonlyArray<readonly [number, THREE.Group]> = [
      [-1, this.legLeft],
      [1, this.legRight],
    ];
    for (const [side, pivot] of legPivots) {
      pivot.position.set(side * 0.125, 0.82, 0);
      const leg = createPart(new THREE.CylinderGeometry(0.075, 0.085, 0.74, 7), pants);
      leg.position.y = -0.37;
      const foot = createPart(new THREE.BoxGeometry(0.17, 0.1, 0.3), leather);
      foot.position.set(0, -0.76, 0.05);
      pivot.add(leg, foot);
      this.body.add(pivot);
    }

    // Blue robe, ochre sash and straw cape.
    const robeMesh = createPart(new THREE.CylinderGeometry(0.27, 0.44, 0.9, 12), robe);
    robeMesh.position.y = 1.03;
    robeMesh.scale.z = 0.84;

    const sashMesh = createPart(new THREE.TorusGeometry(0.325, 0.038, 6, 14), sash);
    sashMesh.position.y = 1.04;
    sashMesh.rotation.x = Math.PI / 2;
    sashMesh.scale.set(1, 0.84, 1);

    const cape = createPart(new THREE.CylinderGeometry(0.17, 0.52, 0.42, 10, 1, true), straw);
    cape.position.y = 1.32;
    cape.scale.z = 0.88;

    this.body.add(robeMesh, sashMesh, cape);

    // Arms (pivots at the shoulders).
    const armPivots: ReadonlyArray<readonly [number, THREE.Group]> = [
      [-1, this.armLeft],
      [1, this.armRight],
    ];
    for (const [side, pivot] of armPivots) {
      pivot.position.set(side * 0.31, 1.41, 0);
      pivot.rotation.z = side * 0.18;
      const arm = createPart(new THREE.CylinderGeometry(0.075, 0.09, 0.62, 7), robe);
      arm.position.y = -0.31;
      const cuff = createPart(new THREE.CylinderGeometry(0.095, 0.1, 0.12, 7), robeDark);
      cuff.position.y = -0.56;
      const hand = createPart(new THREE.SphereGeometry(0.075, 8, 6), skin);
      hand.position.y = -0.68;
      pivot.add(arm, cuff, hand);
      this.body.add(pivot);
    }

    // Head, hair bun and conical straw hat.
    const head = new THREE.Group();
    head.position.set(0, 1.63, 0);
    const neck = createPart(new THREE.CylinderGeometry(0.07, 0.085, 0.12, 8), skin);
    neck.position.y = -0.07;
    const skull = createPart(new THREE.SphereGeometry(0.155, 12, 10), skin);
    skull.position.set(0, 0.02, 0.01);
    const hairCap = createPart(new THREE.SphereGeometry(0.16, 12, 10), hair);
    hairCap.position.set(0, 0.045, -0.03);
    const hairBun = createPart(new THREE.SphereGeometry(0.06, 8, 6), hair);
    hairBun.position.set(0, 0.13, -0.14);
    const hat = createPart(new THREE.ConeGeometry(0.48, 0.24, 12), straw);
    hat.position.y = 0.27;
    const hatKnob = createPart(new THREE.SphereGeometry(0.04, 6, 5), strawDark);
    hatKnob.position.y = 0.39;
    head.add(neck, skull, hairCap, hairBun, hat, hatKnob);
    this.body.add(head);

    // Sheathed sword on the left hip.
    const sword = new THREE.Group();
    sword.position.set(-0.4, 1.0, -0.02);
    sword.rotation.set(0.5, 0, -0.25);
    const scabbard = createPart(new THREE.BoxGeometry(0.055, 0.85, 0.085), steel);
    scabbard.position.y = -0.32;
    const guard = createPart(new THREE.BoxGeometry(0.16, 0.045, 0.11), gold);
    guard.position.y = 0.11;
    const grip = createPart(new THREE.CylinderGeometry(0.028, 0.028, 0.22, 6), leather);
    grip.position.y = 0.24;
    const pommel = createPart(new THREE.SphereGeometry(0.04, 6, 5), gold);
    pommel.position.y = 0.36;
    sword.add(scabbard, guard, grip, pommel);
    this.body.add(sword);
  }

  /**
   * Light procedural animation (idle breathing, walk/run swing, air pose).
   * Replace this method with an AnimationMixer later if a rigged model is used.
   */
  update(dt: number, state: PlayerAnimationState): void {
    this.time += dt;
    const moving = state.horizontalSpeed > 0.25;
    const intensity = Math.min(state.horizontalSpeed / CONFIG.player.walkSpeed, 1.35);

    if (state.grounded && moving) {
      this.phase += dt * (4.5 + state.horizontalSpeed * 1.25);
    }

    const legSwing = Math.sin(this.phase) * 0.55 * intensity;
    const armSwing = Math.sin(this.phase) * 0.45 * intensity;

    const rising = state.verticalVelocity > 1;
    const targetLegLeft = state.grounded ? legSwing : rising ? 0.35 : 0.1;
    const targetLegRight = state.grounded ? -legSwing : rising ? -0.25 : 0.05;
    const targetArmLeft = state.grounded ? -armSwing : -0.35;
    const targetArmRight = state.grounded ? armSwing : -0.35;

    this.legLeft.rotation.x = damp(this.legLeft.rotation.x, targetLegLeft, 14, dt);
    this.legRight.rotation.x = damp(this.legRight.rotation.x, targetLegRight, 14, dt);
    this.armLeft.rotation.x = damp(this.armLeft.rotation.x, targetArmLeft, 12, dt);
    this.armRight.rotation.x = damp(this.armRight.rotation.x, targetArmRight, 12, dt);

    const bob = state.grounded ? Math.abs(Math.sin(this.phase)) * 0.05 * intensity : 0;
    const breathing = Math.sin(this.time * 1.6) * 0.008;
    this.body.position.y = damp(this.body.position.y, bob + breathing, 12, dt);

    const lean = state.grounded && moving ? 0.08 * Math.min(intensity, 1) : 0;
    this.body.rotation.x = damp(this.body.rotation.x, lean, 8, dt);
  }
}
