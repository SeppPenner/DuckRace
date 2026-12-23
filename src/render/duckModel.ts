import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Character } from '../core/characters';
import { enableShadows, standard } from './util';

/** A duck in its kart. The model faces +x, the kart floor is at y = 0. */
export interface DuckKartModel {
  root: THREE.Group;
  /** Hops, tilts and spins happen on this group. */
  body: THREE.Group;
  duck: THREE.Group;
  head: THREE.Object3D;
  wheels: THREE.Object3D[];
  frontWheels: THREE.Object3D[];
  rearWheels: THREE.Object3D[];
  exhausts: THREE.Object3D[];
  scarfTail: THREE.Object3D;
  shield: THREE.Mesh;
  kartMaterial: THREE.MeshStandardMaterial;
}

let shieldMaterial: THREE.ShaderMaterial | null = null;

/** The bubble shader is shared by every kart, its time uniform is updated once per frame. */
export function getShieldMaterial(): THREE.ShaderMaterial {
  shieldMaterial ??= new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0x9fe3ff) } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec3 vPos;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vView = normalize(cameraPosition - world.xyz);
        vPos = position;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec3 vPos;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.2);
        float bands = 0.5 + 0.5 * sin(vPos.y * 9.0 - uTime * 4.0 + sin(vPos.x * 5.0 + uTime) * 1.5);
        float alpha = rim * 0.9 + bands * 0.12;
        gl_FragColor = vec4(uColor * (0.6 + rim * 1.4), alpha);
      }
    `,
  });
  return shieldMaterial;
}

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  return m;
}

export function createDuckKart(character: Character): DuckKartModel {
  const c = character.colors;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Kart.
  const kartMaterial = standard(c.kart, { roughness: 0.32, metalness: 0.25 });
  const darkKart = standard(new THREE.Color(c.kart).multiplyScalar(0.6).getHex(), { roughness: 0.4, metalness: 0.2 });
  const accent = standard(c.accent, { roughness: 0.35, metalness: 0.1 });
  const rubber = standard(0x1d1d22, { roughness: 0.85 });
  const metal = standard(0xb8bcc6, { roughness: 0.25, metalness: 0.9 });

  body.add(mesh(new RoundedBoxGeometry(2.7, 0.55, 1.55, 4, 0.22), kartMaterial, 0, 0.6, 0));
  const nose = mesh(new RoundedBoxGeometry(0.9, 0.34, 1.25, 3, 0.14), accent, 1.35, 0.52, 0);
  body.add(nose);
  for (const z of [-0.86, 0.86]) {
    const pod = mesh(new THREE.CapsuleGeometry(0.24, 1.5, 4, 10), darkKart, -0.05, 0.48, z);
    pod.rotation.z = Math.PI / 2;
    body.add(pod);
  }
  const seat = mesh(new RoundedBoxGeometry(0.3, 0.8, 1.0, 2, 0.1), standard(0x26262e), -0.75, 1.1, 0);
  body.add(seat);
  const spoiler = mesh(new RoundedBoxGeometry(0.42, 0.1, 1.9, 2, 0.04), kartMaterial, -1.38, 1.35, 0);
  body.add(spoiler);
  for (const z of [-0.6, 0.6]) {
    body.add(mesh(new THREE.BoxGeometry(0.08, 0.55, 0.08), darkKart, -1.35, 1.05, z));
  }
  const wheel = mesh(new THREE.TorusGeometry(0.2, 0.035, 8, 20), standard(0x222222), 0.42, 1.08, 0);
  wheel.rotation.y = Math.PI / 2;
  wheel.rotation.x = 0.5;
  body.add(wheel);
  for (const z of [-0.4, 0.4]) {
    const light = mesh(new THREE.SphereGeometry(0.09, 10, 8), standard(0xffffff, { emissive: 0xfff4c2, emissiveIntensity: 2 }), 1.8, 0.58, z);
    body.add(light);
  }

  const exhausts: THREE.Object3D[] = [];
  for (const z of [-0.34, 0.34]) {
    const pipe = mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.55, 10), metal, -1.45, 0.72, z);
    pipe.rotation.z = Math.PI / 2;
    body.add(pipe);
    const tip = new THREE.Object3D();
    tip.position.set(-1.78, 0.72, z);
    body.add(tip);
    exhausts.push(tip);
  }

  const wheels: THREE.Object3D[] = [];
  const frontWheels: THREE.Object3D[] = [];
  const rearWheels: THREE.Object3D[] = [];
  const hub = standard(c.accent, { roughness: 0.3, metalness: 0.6 });
  for (const [x, radius] of [
    [0.98, 0.4],
    [-0.98, 0.46],
  ] as const) {
    for (const z of [-0.95, 0.95]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, radius, z);
      const spinner = new THREE.Group();
      const tyre = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.4, 20), rubber);
      tyre.rotation.x = Math.PI / 2;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.5, radius * 0.5, 0.42, 6), hub);
      cap.rotation.x = Math.PI / 2;
      spinner.add(tyre, cap);
      pivot.add(spinner);
      body.add(pivot);
      wheels.push(spinner);
      if (x > 0) {
        frontWheels.push(pivot);
      } else {
        rearWheels.push(pivot);
      }
    }
  }

  // Duck.
  const duck = new THREE.Group();
  body.add(duck);
  const shiny = c.body === c.head;
  // A little self illumination keeps the feathers bright on the shadow side, a cartoon look.
  const glow = (hex: number): THREE.Color => new THREE.Color(hex).multiplyScalar(0.14);
  const bodyMaterial = standard(c.body, { roughness: shiny ? 0.28 : 0.6, emissive: glow(c.body) });
  const headMaterial = standard(c.head, { roughness: shiny ? 0.28 : 0.5, emissive: glow(c.head) });
  const wingMaterial = standard(c.wing, { roughness: 0.55, emissive: glow(c.wing) });
  const beakMaterial = standard(c.beak, { roughness: 0.4 });

  const torso = mesh(new THREE.SphereGeometry(0.62, 24, 18), bodyMaterial, -0.25, 1.25, 0);
  torso.scale.set(1.25, 0.95, 1);
  duck.add(torso);
  const tail = mesh(new THREE.ConeGeometry(0.28, 0.6, 12), bodyMaterial, -0.95, 1.45, 0);
  tail.rotation.z = 0.93;
  duck.add(tail);
  for (const z of [-0.62, 0.62]) {
    const wing = mesh(new THREE.SphereGeometry(0.4, 16, 12), wingMaterial, -0.3, 1.3, z);
    wing.scale.set(1.35, 0.6, 0.35);
    wing.rotation.z = -0.25;
    duck.add(wing);
  }

  const head = new THREE.Group();
  head.position.set(0.22, 2.02, 0);
  duck.add(head);
  head.add(mesh(new THREE.SphereGeometry(0.46, 24, 18), headMaterial, 0, 0, 0));
  const upperBeak = mesh(new THREE.SphereGeometry(0.25, 16, 10), beakMaterial, 0.48, -0.06, 0);
  upperBeak.scale.set(1.6, 0.42, 1.1);
  const lowerBeak = mesh(new THREE.SphereGeometry(0.2, 14, 10), beakMaterial, 0.42, -0.15, 0);
  lowerBeak.scale.set(1.5, 0.35, 0.95);
  head.add(upperBeak, lowerBeak);
  const white = standard(0xffffff, { roughness: 0.2 });
  const black = standard(0x111111, { roughness: 0.2 });
  for (const z of [-0.22, 0.22]) {
    head.add(mesh(new THREE.SphereGeometry(0.12, 14, 10), white, 0.32, 0.14, z));
    head.add(mesh(new THREE.SphereGeometry(0.066, 10, 8), black, 0.42, 0.15, z * 1.12));
    head.add(mesh(new THREE.SphereGeometry(0.022, 6, 6), standard(0xffffff, { emissive: 0xffffff }), 0.47, 0.19, z * 1.08));
  }
  // Racing goggles pushed up on the forehead.
  const strap = mesh(new THREE.TorusGeometry(0.44, 0.05, 8, 28), standard(0x2b2b2b), 0, 0.18, 0);
  strap.rotation.x = Math.PI / 2;
  strap.rotation.z = 0.25;
  head.add(strap);
  const lens = standard(0x7fd4ff, { roughness: 0.05, metalness: 0.6, emissive: 0x0d3550 });
  for (const z of [-0.17, 0.17]) {
    const goggle = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 16), lens, 0.32, 0.36, z);
    goggle.rotation.z = Math.PI / 2 - 0.6;
    head.add(goggle);
  }

  // Scarf with a tail that flaps in the wind.
  const scarfMaterial = standard(c.accent === 0xffffff ? c.kart : c.accent, { roughness: 0.7, side: THREE.DoubleSide });
  const scarf = mesh(new THREE.TorusGeometry(0.34, 0.11, 8, 20), scarfMaterial, 0.12, 1.68, 0);
  scarf.rotation.x = Math.PI / 2;
  duck.add(scarf);
  const scarfTail = new THREE.Group();
  scarfTail.position.set(-0.15, 1.7, 0.2);
  const cloth = mesh(new THREE.PlaneGeometry(0.9, 0.22), scarfMaterial, -0.45, 0, 0);
  scarfTail.add(cloth);
  duck.add(scarfTail);

  enableShadows(body, true, true);

  const shield = new THREE.Mesh(new THREE.SphereGeometry(2.1, 32, 20), getShieldMaterial());
  shield.position.y = 1.15;
  shield.scale.set(1.25, 1, 1);
  shield.visible = false;
  shield.castShadow = false;
  root.add(shield);

  return { root, body, duck, head, wheels, frontWheels, rearWheels, exhausts, scarfTail, shield, kartMaterial };
}
