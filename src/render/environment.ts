import * as THREE from 'three';
import { smoothstep } from '../core/math';
import { Rng } from '../core/rng';
import { type PondDefinition, type Track } from '../core/track';
import { fbm, standard } from './util';

export const SUN_DIRECTION = new THREE.Vector3(-0.45, 0.85, 0.35).normalize();
export const WATER_LEVEL = -0.9;
const HORIZON = new THREE.Color(0xcfe8ff);

/** Normalised elliptic distance from a pond centre, 1 on the shore line. */
export function pondDistance(pond: PondDefinition, x: number, z: number): number {
  const dx = (x - pond.center[0]) / pond.radiusX;
  const dz = (z - pond.center[1]) / pond.radiusZ;
  return Math.sqrt(dx * dx + dz * dz);
}

/** Distance from a point to the closest track centre line sample. */
export function distanceToTrack(track: Track, x: number, z: number, stride = 2): number {
  let best = Infinity;
  for (let i = 0; i < track.samples.length; i += stride) {
    const p = track.samples[i]!.pos;
    const d = (p.x - x) * (p.x - x) + (p.y - z) * (p.y - z);
    if (d < best) {
      best = d;
    }
  }
  return Math.sqrt(best);
}

const GROUND_CENTER = { x: -10, z: -40 };
const GROUND_SIZE = 1100;

/** Terrain height: flat around the track, dips for the ponds, rolling hills further out. */
export function groundHeight(track: Track, x: number, z: number, trackDistance?: number): number {
  let h = 0;
  const d = trackDistance ?? distanceToTrack(track, x, z, 4);
  const away = d - track.wallDistance;
  if (away > 30) {
    // Hills fade out again towards the edge of the terrain mesh, where the flat outer plane takes over.
    const edge = Math.max(Math.abs(x - GROUND_CENTER.x), Math.abs(z - GROUND_CENTER.z));
    const fade = 1 - smoothstep(GROUND_SIZE / 2 - 130, GROUND_SIZE / 2 - 20, edge);
    h += smoothstep(30, 160, away) * (fbm(x * 0.006 + 3, z * 0.006 - 7) * 46 - 8) * fade;
  }
  for (const pond of track.definition.ponds) {
    const e = pondDistance(pond, x, z);
    if (e < 1.25) {
      h = Math.min(h, -3 * smoothstep(1.25, 0.8, e));
    }
  }
  return h;
}

export function createSky(): THREE.Mesh {
  const geometry = new THREE.SphereGeometry(1400, 32, 16);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x2f7fd6) },
      uHorizon: { value: HORIZON.clone() },
      uBottom: { value: new THREE.Color(0x9cc7a0) },
      uSunDir: { value: SUN_DIRECTION.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uBottom;
      uniform vec3 uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 dir = normalize(vDir);
        float h = dir.y;
        vec3 col = mix(uHorizon, uTop, pow(max(h, 0.0), 0.55));
        col = mix(col, uBottom, 1.0 - smoothstep(-0.25, 0.0, h));
        float sun = max(dot(dir, uSunDir), 0.0);
        col += vec3(1.0, 0.82, 0.55) * pow(sun, 24.0) * 0.35;
        col += vec3(1.0, 0.97, 0.88) * pow(sun, 900.0) * 6.0;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(geometry, material);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  return sky;
}

export interface Lights {
  sun: THREE.DirectionalLight;
  hemisphere: THREE.HemisphereLight;
  /** Moves the shadow frustum along with the camera focus. */
  follow(target: THREE.Vector3): void;
}

export function createLights(scene: THREE.Scene): Lights {
  const hemisphere = new THREE.HemisphereLight(0xcde8ff, 0x5b7a3a, 1.15);
  scene.add(hemisphere);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const cam = sun.shadow.camera;
  cam.left = -70;
  cam.right = 70;
  cam.top = 70;
  cam.bottom = -70;
  cam.near = 1;
  cam.far = 400;
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 3;
  sun.shadow.normalBias = 0.6;
  scene.add(sun);
  scene.add(sun.target);
  return {
    sun,
    hemisphere,
    follow(target: THREE.Vector3) {
      // Snap to texel sized steps so the shadow edges do not shimmer while driving.
      const step = 140 / 2048;
      const x = Math.round(target.x / step) * step;
      const z = Math.round(target.z / step) * step;
      sun.target.position.set(x, 0, z);
      sun.position.set(x + SUN_DIRECTION.x * 200, SUN_DIRECTION.y * 200, z + SUN_DIRECTION.z * 200);
    },
  };
}

export function createFog(): THREE.Fog {
  return new THREE.Fog(HORIZON.clone(), 300, 1700);
}

/** The terrain mesh with vertex colours: grass, worn grass near the road, sand at the shores, mud below water. */
export function createGround(track: Track): THREE.Group {
  const segments = 220;
  const geometry = new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(GROUND_CENTER.x, 0, GROUND_CENTER.z);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(position.count * 3);
  const grassA = new THREE.Color(0x5fae3e);
  const grassB = new THREE.Color(0x87c34a);
  const worn = new THREE.Color(0x6f9a3a);
  const sand = new THREE.Color(0xe3cf92);
  const mud = new THREE.Color(0x3d5a4a);
  const hill = new THREE.Color(0xa7c25a);
  const c = new THREE.Color();

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const d = distanceToTrack(track, x, z, 3);
    const h = groundHeight(track, x, z, d);
    position.setY(i, h);

    const n = fbm(x * 0.05, z * 0.05, 3);
    c.copy(grassA).lerp(grassB, smoothstep(0.3, 0.7, n));
    if (d < track.wallDistance + 4) {
      c.lerp(worn, 0.35);
    }
    if (h > 2) {
      c.lerp(hill, smoothstep(2, 20, h) * 0.6);
    }
    let shore = Infinity;
    for (const pond of track.definition.ponds) {
      shore = Math.min(shore, pondDistance(pond, x, z));
    }
    if (shore < 1.22) {
      c.lerp(sand, smoothstep(1.22, 1.05, shore));
    }
    if (h < WATER_LEVEL) {
      c.lerp(mud, 0.8);
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const ground = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  ground.receiveShadow = true;

  const outerGeometry = new THREE.RingGeometry(500, 3200, 64, 1);
  outerGeometry.rotateX(-Math.PI / 2);
  const outer = new THREE.Mesh(outerGeometry, new THREE.MeshStandardMaterial({ color: 0x79b84a, roughness: 1 }));
  outer.position.set(GROUND_CENTER.x, -0.4, GROUND_CENTER.z);

  const group = new THREE.Group();
  group.add(ground, outer);
  return group;
}

export interface Water {
  mesh: THREE.Group;
  update(time: number): void;
}

export function createWater(track: Track): Water {
  const group = new THREE.Group();
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: SUN_DIRECTION.clone() },
    uDeep: { value: new THREE.Color(0x0f5f85) },
    uShallow: { value: new THREE.Color(0x26a3c4) },
    uSky: { value: new THREE.Color(0x9fd6f2) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uSky;
      varying vec3 vWorld;
      float wave(vec2 p) {
        return sin(p.x * 0.42 + uTime * 1.4) * 0.5
          + sin(p.y * 0.33 - uTime * 1.1) * 0.5
          + sin((p.x + p.y) * 0.9 + uTime * 2.3) * 0.22
          + sin((p.x - p.y) * 1.7 - uTime * 2.9) * 0.08;
      }
      void main() {
        vec2 p = vWorld.xz;
        float e = 0.2;
        float dx = (wave(p + vec2(e, 0.0)) - wave(p - vec2(e, 0.0))) / (2.0 * e);
        float dz = (wave(p + vec2(0.0, e)) - wave(p - vec2(0.0, e))) / (2.0 * e);
        vec3 n = normalize(vec3(-dx * 0.16, 1.0, -dz * 0.16));
        vec3 v = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
        vec3 col = mix(uDeep, uShallow, 0.45 + 0.2 * wave(p * 0.35));
        col = mix(col, uSky, clamp(fres * 0.65, 0.0, 0.5));
        vec3 h = normalize(uSunDir + v);
        float spec = pow(max(dot(n, h), 0.0), 220.0);
        col += vec3(1.0, 0.96, 0.85) * spec * 3.0;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  for (const pond of track.definition.ponds) {
    const geometry = new THREE.CircleGeometry(1, 72);
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.scale.set(pond.radiusX * 1.2, 1, pond.radiusZ * 1.2);
    mesh.position.set(pond.center[0], WATER_LEVEL, pond.center[1]);
    group.add(mesh);
  }
  return {
    mesh: group,
    update(time: number) {
      uniforms.uTime.value = time;
    },
  };
}

export interface Clouds {
  group: THREE.Group;
  update(dt: number): void;
}

export function createClouds(): Clouds {
  const group = new THREE.Group();
  const rng = new Rng(77);
  const geometry = new THREE.IcosahedronGeometry(1, 2);
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    emissive: 0xdde8f5,
    emissiveIntensity: 0.35,
    fog: false,
  });
  for (let i = 0; i < 18; i++) {
    const cloud = new THREE.Group();
    const puffs = rng.int(5, 9);
    for (let j = 0; j < puffs; j++) {
      const puff = new THREE.Mesh(geometry, material);
      const r = rng.range(14, 30);
      puff.scale.set(r * 1.3, r * 0.8, r);
      puff.position.set(rng.range(-40, 40), rng.range(-6, 10), rng.range(-20, 20));
      cloud.add(puff);
    }
    const angle = (i / 18) * Math.PI * 2 + rng.range(-0.15, 0.15);
    const radius = rng.range(520, 900);
    cloud.position.set(Math.cos(angle) * radius, rng.range(170, 260), Math.sin(angle) * radius);
    cloud.rotation.y = rng.range(0, Math.PI);
    group.add(cloud);
  }
  return {
    group,
    update(dt: number) {
      group.rotation.y += dt * 0.004;
    },
  };
}

/** Low poly mountains on the horizon. */
export function createMountains(): THREE.Group {
  const group = new THREE.Group();
  const rng = new Rng(31);
  const colors = [0x6d9bc3, 0x7aa6c9, 0x86b2d0, 0x5f8fb8];
  for (let i = 0; i < 46; i++) {
    const angle = (i / 46) * Math.PI * 2 + rng.range(-0.05, 0.05);
    const radius = rng.range(950, 1150);
    const height = rng.range(90, 230);
    const geometry = new THREE.ConeGeometry(rng.range(110, 200), height, 6, 1);
    const mountain = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color: colors[i % colors.length], flatShading: true, roughness: 1 }),
    );
    mountain.position.set(Math.cos(angle) * radius, height / 2 - 20, Math.sin(angle) * radius);
    mountain.rotation.y = rng.range(0, Math.PI);
    group.add(mountain);
    if (height > 180) {
      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(geometry.parameters.radius * 0.28, height * 0.28, 6, 1),
        standard(0xf4f8ff, { flatShading: true, roughness: 1 }),
      );
      cap.position.set(mountain.position.x, height - 20 - height * 0.14 + 0.5, mountain.position.z);
      cap.rotation.y = mountain.rotation.y;
      group.add(cap);
    }
  }
  return group;
}
