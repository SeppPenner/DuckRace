import * as THREE from 'three';
import { clamp, damp, lerp, lerpAngle, smoothstep } from '../core/math';
import type { KartPose } from './entities';

export const BASE_FOV = 68;
/** Camera offset in metres at full shake. */
const SHAKE_DISTANCE = 0.6;

/**
 * Chase camera with a soft lag, a speed dependent field of view, shake, a
 * sweeping intro during the countdown and a cinematic orbit for the menus.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private heading = 0;
  private initialised = false;
  private shakeTime = 0;
  /** Smoothed chase position without the shake, otherwise the shake would add up with every frame. */
  private readonly follow = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  reset(): void {
    this.initialised = false;
  }

  /**
   * Follows a kart. `intro` runs from 0 at the start of the countdown to 1 at
   * "Los" and blends from a sweeping front view into the chase position.
   */
  chase(pose: KartPose, speedRatio: number, boosting: boolean, shake: number, dt: number, intro = 1): void {
    if (!this.initialised) {
      this.heading = pose.heading;
    }
    this.heading = lerpAngle(this.heading, pose.heading, damp(4.5, dt));
    const t = smoothstep(0, 1, intro);
    const orbit = lerp(Math.PI * 0.85, 0, t);
    const angle = this.heading + orbit;
    const distance = lerp(13, 7.4 + speedRatio * 1.3, t);
    const height = lerp(5.5, 3.2 + speedRatio * 0.25, t);
    this.desired.set(pose.position.x - Math.cos(angle) * distance, pose.position.y + height, pose.position.z - Math.sin(angle) * distance);

    if (!this.initialised) {
      this.follow.copy(this.desired);
      this.initialised = true;
    } else {
      this.follow.lerp(this.desired, intro < 1 ? damp(6, dt) : damp(10, dt));
    }
    this.camera.position.copy(this.follow);

    const ahead = lerp(0, 5.5, t);
    this.look.set(
      pose.position.x + Math.cos(this.heading) * ahead,
      pose.position.y + 1.3,
      pose.position.z + Math.sin(this.heading) * ahead,
    );
    this.applyShake(shake, dt);
    this.camera.lookAt(this.look);

    const fov = BASE_FOV + clamp(speedRatio - 0.8, 0, 0.7) * 14 + (boosting ? 6 : 0);
    this.camera.fov = lerp(this.camera.fov, fov, damp(4, dt));
    this.camera.updateProjectionMatrix();
  }

  /** Slow cinematic circle around a kart, used behind the menus. */
  orbit(pose: KartPose, time: number, dt: number): void {
    const angle = time * 0.18;
    const radius = 11 + Math.sin(time * 0.3) * 2;
    this.desired.set(pose.position.x + Math.cos(angle) * radius, pose.position.y + 3.6 + Math.sin(time * 0.25), pose.position.z + Math.sin(angle) * radius);
    // The circle is smooth by itself. A lag behind the moving kart would pull the camera into it.
    this.camera.position.copy(this.desired);
    this.look.set(pose.position.x, pose.position.y + 1.2, pose.position.z);
    this.camera.lookAt(this.look);
    this.camera.fov = lerp(this.camera.fov, 55, damp(2, dt));
    this.camera.updateProjectionMatrix();
  }

  private applyShake(amount: number, dt: number): void {
    if (amount <= 0) {
      return;
    }
    this.shakeTime += dt * 40;
    const s = amount * SHAKE_DISTANCE;
    this.camera.position.x += Math.sin(this.shakeTime * 1.3) * s;
    this.camera.position.y += Math.sin(this.shakeTime * 1.7 + 1) * s * 0.6;
    this.camera.position.z += Math.cos(this.shakeTime * 1.1) * s;
  }
}
