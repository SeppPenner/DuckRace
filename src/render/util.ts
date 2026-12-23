import * as THREE from 'three';
import type { Vec2 } from '../core/math';

/** Ground plane vector to a world position. */
export function toVector3(v: Vec2, y = 0, target = new THREE.Vector3()): THREE.Vector3 {
  return target.set(v.x, y, v.y);
}

/** Three.js yaw for a simulation heading, for models that face +x. */
export function yawFor(heading: number): number {
  return -heading;
}

function hash(x: number, y: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

/** Smooth value noise in [0, 1], used for terrain and colour variation. */
export function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy);
  const b = hash(ix + 1, iy);
  const c = hash(ix, iy + 1);
  const d = hash(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm(x: number, y: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq);
    freq *= 2;
    amp *= 0.5;
  }
  return sum;
}

export function color(hex: number): THREE.Color {
  return new THREE.Color(hex);
}

/** Standard material with sensible toon-ish defaults. */
export function standard(hex: number, options: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: hex, roughness: 0.6, metalness: 0, ...options });
}

export function enableShadows<T extends THREE.Object3D>(object: T, cast = true, receive = true): T {
  object.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
  return object;
}

/** Disposes geometries and materials of a subtree. */
export function disposeTree(object: THREE.Object3D): void {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh || (child as THREE.Points).isPoints || (child as THREE.Sprite).isSprite) {
      mesh.geometry?.dispose();
      const material = mesh.material;
      const materials = Array.isArray(material) ? material : [material];
      for (const m of materials) {
        if (!m) {
          continue;
        }
        for (const value of Object.values(m)) {
          if (value instanceof THREE.Texture) {
            value.dispose();
          }
        }
        m.dispose();
      }
      if ((child as THREE.InstancedMesh).isInstancedMesh) {
        (child as THREE.InstancedMesh).dispose();
      }
    }
  });
}
