import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig } from '../../src/render/camera';

function pose(x = 0): { position: THREE.Vector3; heading: number; turnRate: number } {
  return { position: new THREE.Vector3(x, 0, 0), heading: 0, turnRate: 0 };
}

/** The furthest the camera gets away from its resting place while a hit shakes it. */
function peakShake(fps: number): number {
  const rig = new CameraRig(new THREE.PerspectiveCamera());
  rig.chase(pose(), 0, false, 0, 1 / fps);
  const rest = rig.camera.position.clone();
  let peak = 0;
  for (let shake = 0.9; shake > 0; shake -= 2.2 / fps) {
    rig.chase(pose(), 0, false, shake, 1 / fps);
    peak = Math.max(peak, rig.camera.position.distanceTo(rest));
  }
  return peak;
}

describe('CameraRig', () => {
  it('shakes about equally at every frame rate', () => {
    const reference = peakShake(60);
    expect(reference).toBeGreaterThan(0.3);
    expect(reference).toBeLessThan(0.8);
    for (const fps of [30, 144, 240]) {
      expect(peakShake(fps) / reference).toBeGreaterThan(0.7);
      expect(peakShake(fps) / reference).toBeLessThan(1.3);
    }
  });

  it('keeps its distance while it circles a fast kart', () => {
    const rig = new CameraRig(new THREE.PerspectiveCamera());
    for (let time = 0; time < 60; time += 1 / 60) {
      const kart = pose(time * 34);
      rig.orbit(kart, time, 1 / 60);
      expect(Math.hypot(rig.camera.position.x - kart.position.x, rig.camera.position.z)).toBeGreaterThan(8);
    }
  });
});
