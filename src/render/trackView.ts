import * as THREE from 'three';
import type { BoostPad } from '../core/race';
import type { Track } from '../core/track';
import { WATER_LEVEL } from './environment';
import { t } from '../i18n/i18n';
import { asphaltTexture, bannerTexture, checkerTexture, chevronTexture, planksTexture } from './textures';
import { standard } from './util';

export const ROAD_Y = 0.06;

interface StripOptions {
  from: number;
  to: number;
  y: number;
  vScale: number;
  color?: (s: number) => THREE.Color;
}

/**
 * Builds a flat ribbon between two lateral offsets over the track samples for
 * which `include` holds. u runs across from `from` to `to`, v along the track.
 */
function strip(track: Track, include: (i: number) => boolean, options: StripOptions): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const n = track.samples.length;
  for (let i = 0; i < n; i++) {
    if (!include(i)) {
      continue;
    }
    const a = track.samples[i]!;
    const b = track.samples[(i + 1) % n]!;
    const base = positions.length / 3;
    for (const [sample, s] of [
      [a, a.s],
      [b, a.s + track.spacing],
    ] as const) {
      for (const [lateral, u] of [
        [options.from, 0],
        [options.to, 1],
      ] as const) {
        positions.push(sample.pos.x + sample.normal.x * lateral, options.y, sample.pos.y + sample.normal.y * lateral);
        uvs.push(u, s / options.vScale);
        if (options.color) {
          const c = options.color(s);
          colors.push(c.r, c.g, c.b);
        }
      }
    }
    // Quad a0 a1 b0 b1, wound counter clockwise seen from above so that the face points up.
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (options.color) {
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Track samples that cross water anywhere across the full width, plus a little margin. */
export function bridgeSamples(track: Track): boolean[] {
  const raw = track.samples.map(
    (s) =>
      track.isWater(s.pos) ||
      track.isWater(track.toWorld(s.s, -track.wallDistance)) ||
      track.isWater(track.toWorld(s.s, track.wallDistance)),
  );
  const n = raw.length;
  return raw.map((_, i) => {
    for (let k = -4; k <= 4; k++) {
      if (raw[(i + k + n) % n]) {
        return true;
      }
    }
    return false;
  });
}

function orientedInstances(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  placements: { x: number; y: number; z: number; yaw: number; sx?: number; sy?: number; sz?: number; color?: THREE.Color }[],
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, placements.length));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  placements.forEach((p, i) => {
    q.setFromAxisAngle(up, p.yaw);
    m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1));
    mesh.setMatrixAt(i, m);
    if (p.color) {
      mesh.setColorAt(i, p.color);
    }
  });
  mesh.count = placements.length;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export interface TrackView {
  group: THREE.Group;
  update(dt: number): void;
  /** Redraws the texts in the world, after the language changed. */
  relabel(): void;
}

export function createTrackView(track: Track, boostPads: BoostPad[]): TrackView {
  const group = new THREE.Group();
  const bridge = bridgeSamples(track);
  const n = track.samples.length;

  const asphalt = asphaltTexture();
  const road = new THREE.Mesh(
    strip(track, (i) => !bridge[i], { from: -track.halfWidth, to: track.halfWidth, y: ROAD_Y, vScale: 24 }),
    new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.82, metalness: 0.05 }),
  );
  road.receiveShadow = true;
  group.add(road);

  const deckWidth = track.wallDistance + 0.4;
  const deck = new THREE.Mesh(
    strip(track, (i) => bridge[i]!, { from: -deckWidth, to: deckWidth, y: ROAD_Y, vScale: 8 }),
    new THREE.MeshStandardMaterial({ map: planksTexture(), roughness: 0.75 }),
  );
  deck.receiveShadow = true;
  group.add(deck);

  // Side boards of the deck so that it looks thick from the water.
  const boardMaterial = standard(0x6b4428, { side: THREE.DoubleSide });
  for (const side of [-1, 1]) {
    const positions: number[] = [];
    for (let i = 0; i < n; i++) {
      if (!bridge[i]) {
        continue;
      }
      const a = track.toWorld(track.samples[i]!.s, side * deckWidth);
      const b = track.toWorld(track.samples[i]!.s + track.spacing, side * deckWidth);
      positions.push(a.x, ROAD_Y, a.y, b.x, ROAD_Y, b.y, a.x, -0.7, a.y);
      positions.push(b.x, ROAD_Y, b.y, b.x, -0.7, b.y, a.x, -0.7, a.y);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    group.add(new THREE.Mesh(geometry, boardMaterial));
  }

  const red = new THREE.Color(0xe63946);
  const white = new THREE.Color(0xf7f7f2);
  const curbColor = (s: number): THREE.Color => (Math.floor(s / 3) % 2 === 0 ? red : white);
  for (const [from, to] of [
    [track.halfWidth, track.halfWidth + 1.3],
    [-track.halfWidth - 1.3, -track.halfWidth],
  ] as const) {
    const curb = new THREE.Mesh(
      strip(track, (i) => !bridge[i], { from, to, y: ROAD_Y + 0.02, vScale: 3, color: curbColor }),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
    );
    curb.receiveShadow = true;
    group.add(curb);
  }

  const startLine = new THREE.Mesh(
    strip(track, (i) => i === 0 || i === n - 1, {
      from: -track.halfWidth,
      to: track.halfWidth,
      y: ROAD_Y + 0.015,
      vScale: track.spacing * 2,
    }),
    new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.7 }),
  );
  startLine.receiveShadow = true;
  group.add(startLine);

  group.add(createHedges(track, bridge));
  group.add(createRailings(track, bridge));
  const gate = createStartGate(track);
  group.add(gate.group);

  const chevrons = chevronTexture();
  const padMaterial = new THREE.MeshBasicMaterial({ map: chevrons, color: new THREE.Color(1.6, 1.6, 1.6) });
  for (const pad of boostPads) {
    const index = Math.round(pad.s / track.spacing);
    const geometry = strip(track, (i) => Math.abs(((i - index + n + n / 2) % n) - n / 2) < 2, {
      from: pad.lateral - 2.8,
      to: pad.lateral + 2.8,
      y: ROAD_Y + 0.03,
      vScale: 8,
    });
    group.add(new THREE.Mesh(geometry, padMaterial));
  }

  return {
    group,
    update(dt: number) {
      chevrons.offset.y -= dt * 1.6;
    },
    relabel: gate.relabel,
  };
}

function createHedges(track: Track, bridge: boolean[]): THREE.Object3D {
  const placements: Parameters<typeof orientedInstances>[2] = [];
  const base = new THREE.Color(0x2f7d32);
  const step = 2.3;
  for (let s = 0; s < track.length; s += step) {
    const index = Math.floor(s / track.spacing) % track.samples.length;
    if (bridge[index]) {
      continue;
    }
    for (const side of [-1, 1]) {
      const p = track.toWorld(s, side * (track.wallDistance + 1.1));
      const tint = 0.85 + 0.3 * Math.abs(Math.sin(s * 12.9898 + side * 78.233));
      placements.push({
        x: p.x,
        y: 0.8,
        z: p.y,
        yaw: -track.headingAt(s),
        sx: 1.5,
        sy: 1.2 + 0.25 * tint,
        sz: 1.1,
        color: base.clone().multiplyScalar(tint),
      });
    }
  }
  const geometry = new THREE.IcosahedronGeometry(1.2, 1);
  return orientedInstances(geometry, standard(0xffffff, { roughness: 0.9, flatShading: true }), placements);
}

function createRailings(track: Track, bridge: boolean[]): THREE.Object3D {
  const group = new THREE.Group();
  const posts: Parameters<typeof orientedInstances>[2] = [];
  const rails: Parameters<typeof orientedInstances>[2] = [];
  const pillars: Parameters<typeof orientedInstances>[2] = [];
  const step = 3;
  const lateral = track.wallDistance + 0.25;
  for (let s = 0; s < track.length; s += step) {
    const index = Math.floor(s / track.spacing) % track.samples.length;
    if (!bridge[index]) {
      continue;
    }
    const yaw = -track.headingAt(s + step / 2);
    for (const side of [-1, 1]) {
      const p = track.toWorld(s, side * lateral);
      const q = track.toWorld(s + step, side * lateral);
      posts.push({ x: p.x, y: 0.7, z: p.y, yaw });
      const length = Math.hypot(q.x - p.x, q.y - p.y);
      for (const y of [0.65, 1.25]) {
        rails.push({ x: (p.x + q.x) / 2, y, z: (p.y + q.y) / 2, yaw, sx: length });
      }
      if (Math.round(s / step) % 3 === 0) {
        const pillar = track.toWorld(s, side * (track.wallDistance - 1.5));
        pillars.push({ x: pillar.x, y: WATER_LEVEL - 1.2, z: pillar.y, yaw });
      }
    }
  }
  const wood = standard(0x8a5a35, { roughness: 0.8 });
  group.add(orientedInstances(new THREE.BoxGeometry(0.3, 1.5, 0.3), wood, posts));
  group.add(orientedInstances(new THREE.BoxGeometry(1, 0.16, 0.16), standard(0xf4efe6, { roughness: 0.6 }), rails));
  group.add(orientedInstances(new THREE.CylinderGeometry(0.45, 0.55, 3.2, 8), standard(0x5a3a22), pillars));
  return group;
}

function createStartGate(track: Track): { group: THREE.Group; relabel(): void } {
  const group = new THREE.Group();
  const span = track.wallDistance + 1.5;
  const height = 9;
  const pillarMaterial = standard(0x1b1b2f, { roughness: 0.4, metalness: 0.3 });
  for (const side of [-1, 1]) {
    const p = track.toWorld(0, side * span);
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.2, height, 1.2), pillarMaterial);
    pillar.position.set(p.x, height / 2, p.y);
    pillar.castShadow = true;
    group.add(pillar);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 12), standard(0xffcc00, { emissive: 0xff9900, emissiveIntensity: 0.6 }));
    cap.position.set(p.x, height + 0.7, p.y);
    group.add(cap);
  }
  const centre = track.pointAt(0);
  const front = new THREE.MeshStandardMaterial({ map: bannerTexture(t('gate.front')), roughness: 0.5 });
  const back = new THREE.MeshStandardMaterial({ map: bannerTexture(t('gate.back')), roughness: 0.5 });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 1.2, 3.4, 0.5), [
    standard(0x1b1b2f),
    standard(0x1b1b2f),
    standard(0x1b1b2f),
    standard(0x1b1b2f),
    front,
    back,
  ]);
  banner.position.set(centre.x, height - 1.2, centre.y);
  // Turn the box so that its +z face (the DUCKRACE side) looks at the oncoming karts.
  banner.rotation.y = -track.headingAt(0) - Math.PI / 2;
  banner.castShadow = true;
  group.add(banner);
  const relabel = (): void => {
    for (const [material, key] of [
      [front, 'gate.front'],
      [back, 'gate.back'],
    ] as const) {
      material.map?.dispose();
      material.map = bannerTexture(t(key));
    }
  };
  return { group, relabel };
}
