import * as THREE from 'three';
import { Rng } from '../core/rng';
import type { Track } from '../core/track';
import { WATER_LEVEL, distanceToTrack, groundHeight, pondDistance } from './environment';
import { glowTexture } from './textures';
import type { TrackTheme } from './themes';
import { bridgeSamples } from './trackView';
import { standard } from './util';

interface Spot {
  x: number;
  z: number;
  y: number;
  trackDistance: number;
}

/** Random spots that satisfy `accept`, in a box around the track. */
function scatter(track: Track, rng: Rng, count: number, accept: (spot: Spot) => boolean, bounds = 330): Spot[] {
  const spots: Spot[] = [];
  let attempts = 0;
  while (spots.length < count && attempts < count * 60) {
    attempts++;
    const x = rng.range(-bounds, bounds) - 10;
    const z = rng.range(-bounds, bounds) - 40;
    const trackDistance = distanceToTrack(track, x, z, 3);
    const spot = { x, z, y: groundHeight(track, x, z, trackDistance), trackDistance };
    if (accept(spot)) {
      spots.push(spot);
    }
  }
  return spots;
}

function minPondDistance(track: Track, x: number, z: number): number {
  let best = Infinity;
  for (const pond of track.definition.ponds) {
    best = Math.min(best, pondDistance(pond, x, z));
  }
  return best;
}

function instanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  items: { position: THREE.Vector3; scale: THREE.Vector3; yaw: number; color?: THREE.Color }[],
  shadows = true,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, items.length));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  items.forEach((item, i) => {
    q.setFromAxisAngle(up, item.yaw);
    m.compose(item.position, q, item.scale);
    mesh.setMatrixAt(i, m);
    if (item.color) {
      mesh.setColorAt(i, item.color);
    }
  });
  mesh.count = items.length;
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  return mesh;
}

export interface Decor {
  group: THREE.Group;
  update(time: number): void;
}

/** Trees, bushes, flowers, reeds, lily pads, a duck house, the grandstand, bunting and the theme extras. */
export function createDecor(track: Track, theme: TrackTheme): Decor {
  const group = new THREE.Group();
  const rng = new Rng(2024);
  const dry = (margin: number) => (spot: Spot) =>
    spot.trackDistance > track.wallDistance + margin && minPondDistance(track, spot.x, spot.z) > 1.3;

  // Trees: round crowns and pines.
  const trees = scatter(track, rng, 190, dry(8));
  const trunks: Parameters<typeof instanced>[2] = [];
  const crowns: Parameters<typeof instanced>[2] = [];
  const pines: Parameters<typeof instanced>[2] = [];
  const crownColors = [0x3f9b3a, 0x58b03d, 0x2e8b4a, 0x6cbf3f, 0x93c943];
  const pineColors = [0x1f6b3a, 0x2b7a45, 0x245e36];
  trees.forEach((tree, i) => {
    const size = rng.range(0.9, 1.7);
    const yaw = rng.range(0, Math.PI * 2);
    trunks.push({ position: new THREE.Vector3(tree.x, tree.y + 1.6 * size, tree.z), scale: new THREE.Vector3(size, size, size), yaw });
    if (i % 3 === 0) {
      pines.push({
        position: new THREE.Vector3(tree.x, tree.y + 5.2 * size, tree.z),
        scale: new THREE.Vector3(size, size * rng.range(1, 1.3), size),
        yaw,
        color: new THREE.Color(pineColors[i % pineColors.length]),
      });
    } else {
      crowns.push({
        position: new THREE.Vector3(tree.x, tree.y + 4.6 * size, tree.z),
        scale: new THREE.Vector3(size * rng.range(0.9, 1.15), size * rng.range(0.85, 1.1), size),
        yaw,
        color: new THREE.Color(crownColors[i % crownColors.length]),
      });
    }
  });
  group.add(instanced(new THREE.CylinderGeometry(0.32, 0.5, 3.2, 7), standard(0x7a4f2b, { roughness: 0.9 }), trunks));
  group.add(instanced(new THREE.IcosahedronGeometry(2.8, 1), standard(0xffffff, { flatShading: true, roughness: 0.85 }), crowns));
  const pineGeometry = new THREE.ConeGeometry(2.4, 6.5, 7);
  group.add(instanced(pineGeometry, standard(0xffffff, { flatShading: true, roughness: 0.85 }), pines));

  // Bushes close to the track and scattered further out.
  const bushes = scatter(track, rng, 160, dry(3));
  group.add(
    instanced(
      new THREE.IcosahedronGeometry(1.4, 1),
      standard(0xffffff, { flatShading: true, roughness: 0.9 }),
      bushes.map((b, i) => {
        const size = rng.range(0.7, 1.5);
        return {
          position: new THREE.Vector3(b.x, b.y + 0.6 * size, b.z),
          scale: new THREE.Vector3(size * 1.3, size * 0.85, size),
          yaw: rng.range(0, Math.PI),
          color: new THREE.Color([0x3e8e3a, 0x4fa83f, 0x2f7a3a][i % 3]),
        };
      }),
    ),
  );

  // Flower meadows along the track.
  const flowerColors = [0xffffff, 0xffe066, 0xff6fa8, 0xb084f5, 0xff5a5a, 0x7fd4ff];
  const flowerSpots = scatter(
    track,
    rng,
    70,
    (spot) => spot.trackDistance > track.wallDistance + 2.5 && spot.trackDistance < track.wallDistance + 26 && minPondDistance(track, spot.x, spot.z) > 1.25,
  );
  const flowers: Parameters<typeof instanced>[2] = [];
  for (const spot of flowerSpots) {
    const colour = new THREE.Color(flowerColors[rng.int(0, flowerColors.length - 1)]);
    for (let i = 0; i < 12; i++) {
      const x = spot.x + rng.range(-4, 4);
      const z = spot.z + rng.range(-4, 4);
      if (distanceToTrack(track, x, z, 4) < track.wallDistance + 2) {
        continue;
      }
      const size = rng.range(0.7, 1.2);
      flowers.push({ position: new THREE.Vector3(x, spot.y + 0.3, z), scale: new THREE.Vector3(size, size * 0.7, size), yaw: 0, color: colour });
    }
  }
  group.add(instanced(new THREE.IcosahedronGeometry(0.28, 0), standard(0xffffff, { roughness: 0.5 }), flowers, false));

  // Rocks.
  const rocks = scatter(track, rng, 45, dry(5));
  group.add(
    instanced(
      new THREE.DodecahedronGeometry(1, 0),
      standard(0x9a9a9a, { flatShading: true, roughness: 1 }),
      rocks.map((r) => {
        const size = rng.range(0.6, 2.2);
        return {
          position: new THREE.Vector3(r.x, r.y + 0.3 * size, r.z),
          scale: new THREE.Vector3(size * 1.2, size * 0.7, size),
          yaw: rng.range(0, Math.PI),
          color: new THREE.Color().setHSL(0.1, 0.05, rng.range(0.45, 0.65)),
        };
      }),
    ),
  );

  // Reeds on the pond shores, lily pads on the water.
  const reedStems: Parameters<typeof instanced>[2] = [];
  const reedHeads: Parameters<typeof instanced>[2] = [];
  const pads: Parameters<typeof instanced>[2] = [];
  const lotus: Parameters<typeof instanced>[2] = [];
  for (const pond of track.definition.ponds) {
    for (let i = 0; i < 160; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const e = rng.range(0.92, 1.06);
      const x = pond.center[0] + Math.cos(angle) * pond.radiusX * e;
      const z = pond.center[1] + Math.sin(angle) * pond.radiusZ * e;
      if (distanceToTrack(track, x, z, 3) < track.wallDistance + 2) {
        continue;
      }
      const h = rng.range(1.6, 2.8);
      const base = Math.max(groundHeight(track, x, z), WATER_LEVEL);
      const lean = rng.range(0, Math.PI * 2);
      reedStems.push({ position: new THREE.Vector3(x, base + h / 2, z), scale: new THREE.Vector3(1, h, 1), yaw: lean });
      if (rng.next() < 0.6) {
        reedHeads.push({ position: new THREE.Vector3(x, base + h + 0.1, z), scale: new THREE.Vector3(1, 1, 1), yaw: lean });
      }
    }
    for (let i = 0; i < 40; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const e = Math.sqrt(rng.next()) * 0.85;
      const x = pond.center[0] + Math.cos(angle) * pond.radiusX * e;
      const z = pond.center[1] + Math.sin(angle) * pond.radiusZ * e;
      if (distanceToTrack(track, x, z, 3) < track.wallDistance + 3) {
        continue;
      }
      const size = rng.range(0.8, 1.9);
      pads.push({
        position: new THREE.Vector3(x, WATER_LEVEL + 0.04, z),
        scale: new THREE.Vector3(size, 1, size),
        yaw: rng.range(0, Math.PI * 2),
        color: new THREE.Color([0x3f9b3a, 0x58b03d, 0x4a8f2f][i % 3]),
      });
      if (rng.next() < 0.25) {
        lotus.push({ position: new THREE.Vector3(x + 0.3, WATER_LEVEL + 0.3, z + 0.2), scale: new THREE.Vector3(1, 1, 1), yaw: rng.range(0, 3) });
      }
    }
  }
  group.add(instanced(new THREE.CylinderGeometry(0.05, 0.07, 1, 4), standard(0x5c8a3a), reedStems, false));
  group.add(instanced(new THREE.CapsuleGeometry(0.13, 0.5, 2, 6), standard(0x6b4226), reedHeads, false));
  const padGeometry = new THREE.CircleGeometry(1, 18, 0.35, Math.PI * 2 - 0.7);
  padGeometry.rotateX(-Math.PI / 2);
  group.add(instanced(padGeometry, standard(0xffffff, { roughness: 0.55, side: THREE.DoubleSide }), pads, false));
  group.add(instanced(new THREE.ConeGeometry(0.35, 0.45, 6, 1, true), standard(0xff8fc7, { side: THREE.DoubleSide, emissive: 0x552233 }), lotus, false));

  group.add(createDuckHouse(track, rng));
  const grandstand = createGrandstand(track, rng);
  group.add(grandstand.group);
  group.add(createBunting(track));

  const animations: ((time: number) => void)[] = [grandstand.update];
  if (theme.lanterns) {
    group.add(createLanterns(track));
  }
  if (theme.fireflies) {
    const fireflies = createFireflies(track, rng);
    group.add(fireflies.points);
    animations.push(fireflies.update);
  }
  if (theme.windmill) {
    const windmill = createWindmill(track, rng);
    group.add(windmill.group);
    animations.push(windmill.update);
  }

  return {
    group,
    update(time: number) {
      for (const animate of animations) {
        animate(time);
      }
    },
  };
}

/** Warm lanterns on both sides of the track. Their halos are additive sprites that the bloom picks up. */
function createLanterns(track: Track): THREE.Object3D {
  const group = new THREE.Group();
  const bridge = bridgeSamples(track);
  const posts: { position: THREE.Vector3; scale: THREE.Vector3; yaw: number }[] = [];
  const lamps: { position: THREE.Vector3; scale: THREE.Vector3; yaw: number }[] = [];
  const halos: number[] = [];
  let side = 1;
  for (let s = 10; s < track.length; s += 24) {
    const index = Math.floor(s / track.spacing) % track.samples.length;
    side = -side;
    const lateral = side * (track.wallDistance + (bridge[index] ? 0.25 : 3.4));
    const p = track.toWorld(s, lateral);
    const height = bridge[index] ? 3.2 : 4.6;
    posts.push({ position: new THREE.Vector3(p.x, height / 2, p.y), scale: new THREE.Vector3(1, height, 1), yaw: 0 });
    lamps.push({ position: new THREE.Vector3(p.x, height + 0.3, p.y), scale: new THREE.Vector3(1, 1, 1), yaw: 0 });
    halos.push(p.x, height + 0.3, p.y);
  }
  group.add(instanced(new THREE.CylinderGeometry(0.12, 0.16, 1, 6), standard(0x2b2420, { metalness: 0.4, roughness: 0.5 }), posts));
  group.add(
    instanced(
      new THREE.SphereGeometry(0.45, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xffe2a0, emissive: 0xffb050, emissiveIntensity: 3.2 }),
      lamps,
      false,
    ),
  );
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(halos, 3));
  const points = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      map: glowTexture(),
      color: 0xffb860,
      size: 5,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  group.add(points);
  return group;
}

/** Glowing fireflies that drift above the grass and the pond. */
function createFireflies(track: Track, rng: Rng): { points: THREE.Points; update(time: number): void } {
  const count = 260;
  const base: { x: number; y: number; z: number; phase: number; speed: number }[] = [];
  while (base.length < count) {
    const s = rng.range(0, track.length);
    const lateral = (rng.next() < 0.5 ? -1 : 1) * rng.range(track.wallDistance + 3, track.wallDistance + 45);
    const p = track.toWorld(s, lateral);
    base.push({ x: p.x, y: rng.range(0.6, 3.5), z: p.y, phase: rng.range(0, Math.PI * 2), speed: rng.range(0.3, 0.9) });
  }
  const positions = new Float32Array(count * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  const points = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      map: glowTexture(),
      color: 0xd8ff7a,
      size: 1.1,
      sizeAttenuation: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  points.frustumCulled = false;
  const update = (time: number): void => {
    base.forEach((f, i) => {
      const t = time * f.speed + f.phase;
      positions[i * 3] = f.x + Math.sin(t * 1.3) * 2.2;
      positions[i * 3 + 1] = f.y + Math.sin(t * 2.1) * 0.6;
      positions[i * 3 + 2] = f.z + Math.cos(t * 1.1) * 2.2;
    });
    geometry.attributes.position!.needsUpdate = true;
    (points.material as THREE.PointsMaterial).opacity = 0.65 + Math.sin(time * 3) * 0.2;
  };
  update(0);
  return { points, update };
}

/** A windmill in the infield with turning sails. */
function createWindmill(track: Track, rng: Rng): { group: THREE.Group; update(time: number): void } {
  const group = new THREE.Group();
  const start = track.pointAt(0);
  let spot = { x: 0, z: 0 };
  let best = -Infinity;
  for (let i = 0; i < 400; i++) {
    const x = rng.range(-200, 200);
    const z = rng.range(-150, 100);
    const d = distanceToTrack(track, x, z, 2);
    if (d < track.wallDistance + 16 || minPondDistance(track, x, z) < 1.4) {
      continue;
    }
    // Prefer a spot that is inside the loop and visible from the start straight.
    const score = -Math.abs(d - (track.wallDistance + 30)) - Math.hypot(x - start.x, z - start.y) * 0.05;
    if (score > best) {
      best = score;
      spot = { x, z };
    }
  }
  const wall = standard(0xf1e6d2, { roughness: 0.85 });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.8, 16, 10), wall);
  tower.position.y = 8;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(4.2, 4.5, 10), standard(0x8c2f2f, { roughness: 0.7 }));
  cap.position.y = 18.2;
  const door = new THREE.Mesh(new THREE.BoxGeometry(2, 3.2, 0.3), standard(0x5a3a22));
  door.position.set(0, 1.6, 4.55);
  const windowGlow = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, 0.3), new THREE.MeshStandardMaterial({ color: 0xffd28a, emissive: 0xffa040, emissiveIntensity: 2.5 }));
  windowGlow.position.set(0, 10, 3.6);
  const hub = new THREE.Group();
  hub.position.set(0, 15, 4.2);
  const wood = standard(0x6b4a30, { roughness: 0.8 });
  const sailCloth = standard(0xfaf3e6, { roughness: 0.9, side: THREE.DoubleSide });
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI) / 2;
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.4, 12, 0.3), wood);
    spar.position.y = 6;
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 9), sailCloth);
    sail.position.set(1.4, 7, 0.1);
    arm.add(spar, sail);
    hub.add(arm);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.4, 10), wood);
  axle.rotation.x = Math.PI / 2;
  hub.add(axle);
  group.add(tower, cap, door, windowGlow, hub);
  group.position.set(spot.x, groundHeight(track, spot.x, spot.z), spot.z);
  // Turn the sails towards the start straight.
  group.rotation.y = Math.atan2(start.x - spot.x, start.y - spot.z);
  group.traverse((child) => {
    child.castShadow = true;
    child.receiveShadow = true;
  });
  return {
    group,
    update(time: number) {
      hub.rotation.z = -time * 0.6;
    },
  };
}

function createDuckHouse(track: Track, rng: Rng): THREE.Object3D {
  const house = new THREE.Group();
  const pond = track.definition.ponds[0];
  if (!pond) {
    return house;
  }
  // Find a spot on the big pond well away from the bridge.
  let spot = { x: pond.center[0], z: pond.center[1] };
  for (let i = 0; i < 200; i++) {
    const angle = rng.range(0, Math.PI * 2);
    const e = rng.range(0.3, 0.7);
    const x = pond.center[0] + Math.cos(angle) * pond.radiusX * e;
    const z = pond.center[1] + Math.sin(angle) * pond.radiusZ * e;
    if (distanceToTrack(track, x, z, 2) > track.wallDistance + 10) {
      spot = { x, z };
      break;
    }
  }
  const raft = new THREE.Mesh(new THREE.BoxGeometry(6, 0.6, 6), standard(0x9b6a3c));
  raft.position.y = 0.1;
  const body = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.6, 3), standard(0xf4efe6));
  body.position.y = 1.7;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.2, 2, 4), standard(0xd62828, { flatShading: true }));
  roof.position.y = 4;
  roof.rotation.y = Math.PI / 4;
  const door = new THREE.Mesh(new THREE.CircleGeometry(0.7, 20), standard(0x2b1a10));
  door.position.set(0, 1.5, 1.51);
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.15, 3), standard(0x9b6a3c));
  ramp.position.set(0, -0.2, 4);
  ramp.rotation.x = 0.35;
  house.add(raft, body, roof, door, ramp);
  house.position.set(spot.x, WATER_LEVEL + 0.1, spot.z);
  house.rotation.y = rng.range(0, Math.PI * 2);
  house.traverse((child) => {
    child.castShadow = true;
    child.receiveShadow = true;
  });
  return house;
}

/** Tribune next to the start straight, full of cheering ducks. */
function createGrandstand(track: Track, rng: Rng): { group: THREE.Group; update(time: number): void } {
  const group = new THREE.Group();
  const s = 45;
  const side = 1;
  const p = track.toWorld(s, side * (track.wallDistance + 9));
  group.position.set(p.x, 0, p.y);
  group.rotation.y = -track.headingAt(s);

  const length = 56;
  const tiers = 5;
  const seatColors = [0xe63946, 0xffffff, 0x2a6fdb, 0xffd23f];
  for (let t = 0; t < tiers; t++) {
    const tier = new THREE.Mesh(new THREE.BoxGeometry(length, 1 + t * 1.1, 2.4), standard(0xd9d4c7, { roughness: 0.8 }));
    tier.position.set(0, (1 + t * 1.1) / 2, t * 2.4);
    group.add(tier);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(length, 0.25, 0.9), standard(seatColors[t % seatColors.length]!));
    seat.position.set(0, 1 + t * 1.1 + 0.12, t * 2.4 - 0.4);
    group.add(seat);
  }
  const roofMaterial = standard(0x2a6fdb, { roughness: 0.5 });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(length + 2, 0.4, 13), roofMaterial);
  roof.position.set(0, 10.5, 5);
  roof.rotation.x = -0.12;
  group.add(roof);
  for (const x of [-length / 2, 0, length / 2]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 10.5, 8), standard(0x444444, { metalness: 0.5, roughness: 0.4 }));
    pole.position.set(x, 5.25, 11);
    group.add(pole);
  }
  group.traverse((child) => {
    child.castShadow = true;
    child.receiveShadow = true;
  });

  // The crowd: ducks in many colours, they bob up and down.
  const crowdColors = [0xffd23f, 0xf7f4ee, 0x9c8a74, 0xff8fc7, 0xd9773b, 0x8d6748];
  const count = 110;
  const bodyGeometry = new THREE.SphereGeometry(0.55, 12, 10);
  const headGeometry = new THREE.SphereGeometry(0.36, 12, 10);
  const material = standard(0xffffff, { roughness: 0.5 });
  const bodies = new THREE.InstancedMesh(bodyGeometry, material, count);
  const heads = new THREE.InstancedMesh(headGeometry, material, count);
  const beaks = new THREE.InstancedMesh(new THREE.ConeGeometry(0.14, 0.4, 6), standard(0xff8c1a), count);
  const seats: { x: number; y: number; z: number; phase: number }[] = [];
  for (let i = 0; i < count; i++) {
    const t = i % tiers;
    seats.push({ x: rng.range(-length / 2 + 1, length / 2 - 1), y: 1 + t * 1.1 + 0.7, z: t * 2.4 - 0.2, phase: rng.range(0, 10) });
    const c = new THREE.Color(crowdColors[rng.int(0, crowdColors.length - 1)]);
    bodies.setColorAt(i, c);
    heads.setColorAt(i, c);
  }
  group.add(bodies, heads, beaks);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const beakTilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const one = new THREE.Vector3(1, 1, 1);
  const v = new THREE.Vector3();
  const update = (time: number): void => {
    seats.forEach((seat, i) => {
      const bob = Math.max(0, Math.sin(time * 6 + seat.phase)) * 0.35;
      v.set(seat.x, seat.y + bob, seat.z);
      m.compose(v, q.identity(), one);
      bodies.setMatrixAt(i, m);
      v.set(seat.x, seat.y + 0.65 + bob, seat.z - 0.15);
      m.compose(v, q.identity(), one);
      heads.setMatrixAt(i, m);
      // Beaks point at the track, which is towards -z in the grandstand frame.
      v.set(seat.x, seat.y + 0.6 + bob, seat.z - 0.55);
      m.compose(v, beakTilt, one);
      beaks.setMatrixAt(i, m);
    });
    bodies.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    beaks.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return { group, update };
}

/** Strings of colourful pennants along the start straight. */
function createBunting(track: Track): THREE.Object3D {
  const group = new THREE.Group();
  const colours = [0xe63946, 0xffd23f, 0x2a6fdb, 0x2bb673, 0xff7b00, 0x9b5de5].map((c) => new THREE.Color(c));
  const positions: number[] = [];
  const vertexColours: number[] = [];
  const poleMaterial = standard(0xf4efe6);
  const poleGeometry = new THREE.CylinderGeometry(0.12, 0.12, 6, 6);
  const lateral = track.wallDistance + 0.6;
  let flag = 0;
  for (let s = -70; s < 110; s += 14) {
    for (const side of [-1, 1]) {
      const a = track.toWorld(s, side * lateral);
      const b = track.toWorld(s + 14, side * lateral);
      const pole = new THREE.Mesh(poleGeometry, poleMaterial);
      pole.position.set(a.x, 3, a.y);
      pole.castShadow = true;
      group.add(pole);
      const pennants = 9;
      for (let k = 0; k < pennants; k++) {
        const t0 = k / pennants;
        const t1 = (k + 0.8) / pennants;
        const sag = (t: number): number => 5.6 - Math.sin(t * Math.PI) * 1.1;
        const x0 = a.x + (b.x - a.x) * t0;
        const z0 = a.y + (b.y - a.y) * t0;
        const x1 = a.x + (b.x - a.x) * t1;
        const z1 = a.y + (b.y - a.y) * t1;
        const tm = (t0 + t1) / 2;
        positions.push(x0, sag(t0), z0, x1, sag(t1), z1, (x0 + x1) / 2, sag(tm) - 1, (z0 + z1) / 2);
        const c = colours[flag++ % colours.length]!;
        for (let v = 0; v < 3; v++) {
          vertexColours.push(c.r, c.g, c.b);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(vertexColours, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 }));
  mesh.castShadow = true;
  group.add(mesh);
  return group;
}
