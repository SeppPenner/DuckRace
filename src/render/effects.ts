import * as THREE from 'three';
import { characterById } from '../core/characters';
import { ITEMS } from '../core/constants';
import type { RaceEvent } from '../core/events';
import type { Race } from '../core/race';
import { Rng } from '../core/rng';
import type { EntitiesView } from './entities';
import { ParticleSystem } from './particles';
import { ROAD_Y } from './trackView';

const TIER_COLORS = [new THREE.Color(0xdfe8ff), new THREE.Color(0x4fc3ff), new THREE.Color(0xff9f1c), new THREE.Color(0xd65cff)];
const FLAME = new THREE.Color(0xffd36b);
const FLAME_END = new THREE.Color(0xff3d00);
const WIND = new THREE.Color(0xbff6ff);
const DUST = new THREE.Color(0x9b7b4f);
const GRASS = new THREE.Color(0x6aa83c);
const WATER = new THREE.Color(0x8fd8ff);
const WHITE = new THREE.Color(0xffffff);
const SPARK = new THREE.Color(0xfff0a0);
const CONFETTI = [0xe63946, 0xffd23f, 0x2a6fdb, 0x2bb673, 0xff7b00, 0x9b5de5, 0xff8fc7].map((c) => new THREE.Color(c));

interface Ring {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  radius: number;
}

/** Turns race events and kart states into particles, skid marks and shock waves. */
export class EffectsView {
  readonly group = new THREE.Group();
  readonly glow = new ParticleSystem(5000, true);
  readonly solid = new ParticleSystem(5000, false);
  private readonly rng = new Rng(99);
  private readonly race: Race;
  private readonly entities: EntitiesView;
  private readonly rings: Ring[] = [];
  private readonly skids: THREE.InstancedMesh;
  private skidIndex = 0;
  /** Where the last skid mark of each drifting wheel was laid, marks follow the path by distance. */
  private readonly skidTrail = new Map<string, THREE.Vector3>();
  private readonly tmp = new THREE.Vector3();
  private readonly tmp2 = new THREE.Vector3();
  private readonly skidPosition = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private readonly matrix = new THREE.Matrix4();
  private readonly quaternion = new THREE.Quaternion();
  /** Shake requests for the camera, consumed by the renderer. */
  shake = 0;

  constructor(race: Race, entities: EntitiesView) {
    this.race = race;
    this.entities = entities;
    this.group.add(this.glow.points, this.solid.points);

    // Long enough to overlap at top speed, so that the marks form a continuous line.
    const skidGeometry = new THREE.PlaneGeometry(1.4, 0.3);
    skidGeometry.rotateX(-Math.PI / 2);
    this.skids = new THREE.InstancedMesh(
      skidGeometry,
      new THREE.MeshBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.35, depthWrite: false }),
      900,
    );
    this.skids.count = 0;
    this.skids.renderOrder = 1;
    // The bounding sphere is computed while the pool is empty, so culling would hide the marks.
    this.skids.frustumCulled = false;
    this.group.add(this.skids);

    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.82, 1, 64),
        new THREE.MeshBasicMaterial({ color: 0xfff6b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({ mesh, age: 0, life: 0, radius: 1 });
    }
  }

  setViewportHeight(height: number, fov: number): void {
    this.glow.setViewportHeight(height, fov);
    this.solid.setViewportHeight(height, fov);
  }

  private r(min: number, max: number): number {
    return this.rng.range(min, max);
  }

  /** World position of a point on a kart model. */
  private worldOf(object: THREE.Object3D, target: THREE.Vector3): THREE.Vector3 {
    return object.getWorldPosition(target);
  }

  handle(event: RaceEvent, focusId: number | null): void {
    switch (event.type) {
      case 'eggBreak':
        this.burst(event.pos.x, 1.6, event.pos.y, 34, 9, (i) => new THREE.Color().setHSL((i / 34 + this.r(0, 0.1)) % 1, 0.9, 0.6), true, 0.7);
        this.burst(event.pos.x, 1.6, event.pos.y, 14, 6, () => WHITE, false, 0.9, 0.35, 14);
        break;
      case 'hit': {
        const character = characterById(this.race.karts[event.kartId]!.character);
        const feather = new THREE.Color(character.colors.body);
        this.burst(event.pos.x, 1.6, event.pos.y, 26, 5, (i) => (i % 3 === 0 ? WHITE : feather), false, 1.8, 0.45, 1.2, 2.5);
        this.burst(event.pos.x, 2.2, event.pos.y, 16, 7, () => SPARK, true, 0.6, 0.5);
        if (event.cause === 'balloon') {
          this.splash(event.pos.x, event.pos.y, 60);
        }
        if (event.kartId === focusId) {
          this.shake = Math.max(this.shake, 0.9);
        }
        break;
      }
      case 'blocked':
        this.burst(event.pos.x, 1.4, event.pos.y, 36, 8, () => WIND, true, 0.6, 0.45);
        break;
      case 'wallHit':
        this.burst(event.pos.x, 0.6, event.pos.y, Math.round(8 + event.strength * 14), 6, () => SPARK, true, 0.4, 0.25, 10);
        if (event.kartId === focusId) {
          this.shake = Math.max(this.shake, 0.35 * event.strength + 0.1);
        }
        break;
      case 'bump':
        this.burst(event.pos.x, 0.8, event.pos.y, 8, 5, () => SPARK, true, 0.3, 0.25);
        if (event.a === focusId || event.b === focusId) {
          this.shake = Math.max(this.shake, 0.2);
        }
        break;
      case 'projectileGone':
        if (event.kind === 'balloon') {
          this.splash(event.pos.x, event.pos.y, event.splashed ? 70 : 30);
        } else {
          this.splash(event.pos.x, event.pos.y, 30);
          this.burst(event.pos.x, 1, event.pos.y, 14, 6, () => new THREE.Color(0xcfe7b0), true, 0.5, 0.3);
        }
        break;
      case 'hazardGone':
        this.burst(event.pos.x, 0.5, event.pos.y, 26, 5, () => GRASS, false, 1, 0.35, 9);
        break;
      case 'itemUse':
        if (event.item === 'quack') {
          this.ring(event.pos.x, event.pos.y, ITEMS.quackRadius);
          this.burst(event.pos.x, 2.5, event.pos.y, 40, 14, () => new THREE.Color(0xfff6b0), true, 0.6, 0.5);
          if (event.kartId === focusId) {
            this.shake = Math.max(this.shake, 0.4);
          }
        }
        break;
      case 'boost': {
        const model = this.entities.modelOf(event.kartId);
        if (model) {
          for (const tip of model.exhausts) {
            this.worldOf(tip, this.tmp);
            this.burst(this.tmp.x, this.tmp.y, this.tmp.z, 10, 4, () => FLAME, true, 0.35, 0.7);
          }
        }
        break;
      }
      case 'driftTier': {
        const model = this.entities.modelOf(event.kartId);
        if (model) {
          for (const wheel of model.rearWheels) {
            this.worldOf(wheel, this.tmp);
            this.burst(this.tmp.x, this.tmp.y, this.tmp.z, 14, 6, () => TIER_COLORS[event.tier]!, true, 0.35, 0.45);
          }
        }
        break;
      }
      case 'finish':
        if (event.kartId === focusId) {
          const pose = this.entities.poseOf(event.kartId);
          if (pose) {
            this.confetti(pose.position.x, pose.position.z, 220);
          }
        }
        break;
      case 'countdown':
        if (event.value === 0) {
          const gate = this.race.track.pointAt(0);
          const normal = this.race.track.normalAt(0);
          for (const side of [-1, 1]) {
            const span = this.race.track.wallDistance + 1.5;
            this.confetti(gate.x + normal.x * span * side, gate.y + normal.y * span * side, 90, 10);
          }
        }
        break;
      default:
        break;
    }
  }

  private burst(
    x: number,
    y: number,
    z: number,
    count: number,
    speed: number,
    colorOf: (i: number) => THREE.Color,
    additive: boolean,
    life: number,
    size = 0.4,
    gravity = 0,
    drag = 1.5,
  ): void {
    const system = additive ? this.glow : this.solid;
    for (let i = 0; i < count; i++) {
      const theta = this.r(0, Math.PI * 2);
      const phi = this.r(-0.2, 1.2);
      const v = this.r(0.4, 1) * speed;
      const c = colorOf(i);
      system.emit({
        x,
        y,
        z,
        vx: Math.cos(theta) * Math.cos(phi) * v,
        vy: Math.sin(phi) * v,
        vz: Math.sin(theta) * Math.cos(phi) * v,
        life: life * this.r(0.6, 1.2),
        size: size * this.r(0.7, 1.3),
        sizeEnd: size * 0.2,
        color: c,
        gravity,
        drag,
      });
    }
  }

  private splash(x: number, z: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const theta = this.r(0, Math.PI * 2);
      const v = this.r(2, 9);
      this.solid.emit({
        x: x + this.r(-0.5, 0.5),
        y: 1,
        z: z + this.r(-0.5, 0.5),
        vx: Math.cos(theta) * v,
        vy: this.r(4, 11),
        vz: Math.sin(theta) * v,
        life: this.r(0.6, 1.1),
        size: this.r(0.2, 0.45),
        sizeEnd: 0.1,
        color: i % 4 === 0 ? WHITE : WATER,
        alpha: 0.9,
        gravity: 22,
        drag: 0.6,
      });
    }
  }

  private confetti(x: number, z: number, count: number, height = 3): void {
    for (let i = 0; i < count; i++) {
      const theta = this.r(0, Math.PI * 2);
      const v = this.r(2, 10);
      this.solid.emit({
        x,
        y: height,
        z,
        vx: Math.cos(theta) * v,
        vy: this.r(6, 16),
        vz: Math.sin(theta) * v,
        life: this.r(2, 3.5),
        size: this.r(0.25, 0.4),
        color: CONFETTI[i % CONFETTI.length]!,
        gravity: 6,
        drag: 1.4,
      });
    }
  }

  private ring(x: number, z: number, radius: number): void {
    const ring = this.rings.find((r) => r.age >= r.life) ?? this.rings[0]!;
    ring.mesh.position.set(x, ROAD_Y + 0.4, z);
    ring.age = 0;
    ring.life = 0.55;
    ring.radius = radius;
    ring.mesh.visible = true;
  }

  /** Lays marks every metre between the last mark and `position`, independent of the frame rate. */
  private layTrail(key: string, position: THREE.Vector3, heading: number): void {
    const last = this.skidTrail.get(key);
    if (!last) {
      this.addSkid(position, heading);
      this.skidTrail.set(key, position.clone());
      return;
    }
    const distance = last.distanceTo(position);
    if (distance > 12) {
      // A jump, for example a new race: start a fresh trail.
      last.copy(position);
      return;
    }
    const steps = Math.min(12, Math.floor(distance));
    if (steps === 0) {
      return;
    }
    for (let i = 1; i <= steps; i++) {
      this.addSkid(this.tmp2.copy(last).lerp(position, i / steps), heading);
    }
    last.copy(position);
  }

  private addSkid(position: THREE.Vector3, heading: number): void {
    this.quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -heading);
    this.skidPosition.set(position.x, ROAD_Y + 0.025, position.z);
    this.matrix.compose(this.skidPosition, this.quaternion, this.one);
    this.skids.setMatrixAt(this.skidIndex, this.matrix);
    this.skidIndex = (this.skidIndex + 1) % 900;
    this.skids.count = Math.min(900, this.skids.count + 1);
    this.skids.instanceMatrix.needsUpdate = true;
  }

  /** Continuous effects that depend on the kart states, called once per frame. */
  update(dt: number, time: number): void {
    for (const kart of this.race.karts) {
      const model = this.entities.modelOf(kart.id);
      const pose = this.entities.poseOf(kart.id);
      if (!model || !pose) {
        continue;
      }
      if (kart.drifting) {
        const color = TIER_COLORS[kart.driftTier]!;
        model.rearWheels.forEach((wheel, wheelIndex) => {
          this.worldOf(wheel, this.tmp);
          if (kart.surface !== 'grass') {
            this.layTrail(`${kart.id}:${wheelIndex}`, this.tmp, pose.heading + kart.visualYaw);
          } else {
            this.skidTrail.delete(`${kart.id}:${wheelIndex}`);
          }
          // Before the first tier only a faint wisp of tyre smoke, the sparks are the show.
          const count = kart.driftTier > 0 ? 3 : this.rng.next() < 0.35 ? 1 : 0;
          for (let i = 0; i < count; i++) {
            (kart.driftTier > 0 ? this.glow : this.solid).emit({
              x: this.tmp.x,
              y: this.tmp.y - 0.25,
              z: this.tmp.z,
              vx: this.r(-3, 3),
              vy: this.r(1, 4),
              vz: this.r(-3, 3),
              life: kart.driftTier > 0 ? this.r(0.15, 0.35) : this.r(0.25, 0.4),
              size: kart.driftTier > 0 ? this.r(0.25, 0.45) : this.r(0.15, 0.25),
              sizeEnd: kart.driftTier > 0 ? 0.05 : 0.55,
              color,
              alpha: kart.driftTier > 0 ? 1 : 0.12,
              gravity: kart.driftTier > 0 ? 12 : -1,
              drag: 2,
            });
          }
        });
      } else {
        this.skidTrail.delete(`${kart.id}:0`);
        this.skidTrail.delete(`${kart.id}:1`);
      }
      if (kart.boosting) {
        const windy = kart.tailwindTimer > 0;
        for (const tip of model.exhausts) {
          this.worldOf(tip, this.tmp);
          for (let i = 0; i < 2; i++) {
            this.glow.emit({
              x: this.tmp.x,
              y: this.tmp.y,
              z: this.tmp.z,
              vx: -Math.cos(pose.heading) * this.r(4, 9) + this.r(-1, 1),
              vy: this.r(0, 1.5),
              vz: -Math.sin(pose.heading) * this.r(4, 9) + this.r(-1, 1),
              life: this.r(0.12, 0.28),
              size: this.r(0.45, 0.8),
              sizeEnd: 0.15,
              color: windy ? WIND : FLAME,
              colorEnd: windy ? WHITE : FLAME_END,
              drag: 3,
            });
          }
        }
      }
      if (kart.tailwindTimer > 0) {
        for (let i = 0; i < 3; i++) {
          const a = time * 9 + i * 2.1;
          this.glow.emit({
            x: pose.position.x + Math.cos(a) * 2.2,
            y: pose.position.y + 0.5 + i * 0.6,
            z: pose.position.z + Math.sin(a) * 2.2,
            vy: 2,
            life: 0.35,
            size: 0.35,
            sizeEnd: 0.05,
            color: WIND,
          });
        }
      }
      if (kart.surface === 'grass' && Math.abs(kart.speed) > 6 && this.rng.next() < 0.6) {
        for (const wheel of model.rearWheels) {
          this.worldOf(wheel, this.tmp);
          this.solid.emit({
            x: this.tmp.x,
            y: this.tmp.y - 0.2,
            z: this.tmp.z,
            vx: this.r(-1.5, 1.5),
            vy: this.r(1.5, 3.5),
            vz: this.r(-1.5, 1.5),
            life: this.r(0.3, 0.6),
            size: this.r(0.2, 0.4),
            sizeEnd: 0.7,
            color: this.rng.next() < 0.5 ? DUST : GRASS,
            alpha: 0.5,
            gravity: 3,
            drag: 2,
          });
        }
      }
      if (kart.spinning && this.rng.next() < 0.5) {
        this.glow.emit({
          x: pose.position.x + this.r(-0.8, 0.8),
          y: pose.position.y + 2.8,
          z: pose.position.z + this.r(-0.8, 0.8),
          vy: 0.5,
          life: 0.5,
          size: 0.35,
          color: SPARK,
        });
      }
    }
    for (const p of this.race.projectiles) {
      if (this.rng.next() < 0.7) {
        this.solid.emit({
          x: p.pos.x,
          y: 0.8,
          z: p.pos.y,
          vx: this.r(-1, 1),
          vy: this.r(1, 3),
          vz: this.r(-1, 1),
          life: 0.4,
          size: 0.25,
          sizeEnd: 0.05,
          color: WATER,
          alpha: 0.8,
          gravity: 10,
        });
      }
    }
    for (const ring of this.rings) {
      if (ring.age >= ring.life) {
        ring.mesh.visible = false;
        continue;
      }
      ring.age += dt;
      const t = Math.min(1, ring.age / ring.life);
      const radius = 1 + (ring.radius - 1) * (1 - (1 - t) * (1 - t));
      ring.mesh.scale.set(radius, radius, radius);
      (ring.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
    }
    this.glow.update(dt);
    this.solid.update(dt);
    this.shake = Math.max(0, this.shake - dt * 2.2);
  }

  dispose(): void {
    this.group.traverse((child) => {
      const mesh = child as THREE.Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material as THREE.Material | undefined;
      material?.dispose();
    });
    this.skids.dispose();
  }
}
