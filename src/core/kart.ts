import type { CharacterId } from './characters';
import { BOOST, DRIFT, ITEMS, KART } from './constants';
import type { BoostSource, EmitEvent } from './events';
import type { DriverInput } from './input';
import type { ItemType } from './items';
import { type Vec2, approach, clamp, fromAngle, lerp, lerpAngle, wrapAngle } from './math';
import type { Surface, Track } from './track';

export type HitResult = 'spun' | 'blocked' | 'ignored';

/** One racer: a duck in a kart. Holds the full physical and race state. */
export class Kart {
  readonly id: number;
  readonly character: CharacterId;
  readonly isPlayer: boolean;

  pos: Vec2;
  prevPos: Vec2;
  heading: number;
  prevHeading: number;
  /** Signed speed along the heading. */
  speed = 0;
  /** Top speed multiplier, set by the AI difficulty and the catch up logic. */
  speedFactor = 1;

  drifting = false;
  driftDir = 0;
  driftCharge = 0;
  driftTier = 0;
  private driftHeld = false;
  /** Counts down during the little hop at the start of a drift, for the renderer. */
  hopTimer = 0;

  /** Every boost runs out on its own, a weak boost never stretches a strong one. */
  private boosts: { factor: number; remaining: number }[] = [];
  spinTimer = 0;
  shieldTimer = 0;
  tailwindTimer = 0;
  padCooldown = 0;
  wallCooldown = 0;
  bumpCooldown = 0;

  /** Items ready to use, the first one fires next. */
  items: ItemType[] = [];
  /** Items still spinning in the roulette, one after the other. */
  pendingItems: ItemType[] = [];
  rouletteTimer = 0;
  /** Items fired with the button so far. The AI watches it, the queue can refill in the same step. */
  itemsFired = 0;
  /** Counts down from a hit: the spin out and in the ultra mode a short time after it. No new hit lands meanwhile. */
  recoverTimer = 0;
  /** The use button state of the previous step, items fire on the rising edge. */
  useHeld = false;

  s: number;
  lateral = 0;
  surface: Surface = 'road';
  /** Completed start line crossings. 0 while on the grid, 1 during the first lap. */
  lap = 0;
  maxLap = 0;
  finished = false;
  finishTime: number | null = null;
  place = 0;
  lapTimes: number[] = [];
  lapStartTime = 0;

  /** Accumulated wheel rotation in radians, for the renderer. */
  wheelSpin = 0;
  /** Body yaw relative to the heading, for the renderer (drift slip and spin outs). */
  visualYaw = 0;

  constructor(id: number, character: CharacterId, isPlayer: boolean, pos: Vec2, heading: number, s: number) {
    this.id = id;
    this.character = character;
    this.isPlayer = isPlayer;
    this.pos = { ...pos };
    this.prevPos = { ...pos };
    this.heading = heading;
    this.prevHeading = heading;
    this.s = s;
  }

  get spinning(): boolean {
    return this.spinTimer > 0;
  }

  /** The item that fires next, or null. */
  get item(): ItemType | null {
    return this.items[0] ?? null;
  }

  /** Back on the road after a spin out but still protected from the next hit. */
  get recovering(): boolean {
    return this.recoverTimer > 0 && !this.spinning;
  }

  get boosting(): boolean {
    return this.boosts.length > 0;
  }

  /** Seconds until the last active boost runs out. */
  get boostTimer(): number {
    return this.boosts.reduce((max, b) => Math.max(max, b.remaining), 0);
  }

  /** Top speed multiplier of the strongest active boost, 1 without a boost. */
  get boostFactor(): number {
    return this.boosts.reduce((max, b) => Math.max(max, b.factor), 1);
  }

  /** The highest speed the kart may currently reach. */
  topSpeed(): number {
    let top = KART.maxSpeed * this.speedFactor;
    if (this.boosting) {
      top *= this.boostFactor;
    }
    if (this.surface === 'grass') {
      top *= this.boosting ? 0.8 : KART.offroadMaxSpeedFactor;
    }
    return top;
  }

  applyBoost(duration: number, factor: number, source: BoostSource, emit: EmitEvent): void {
    this.boosts.push({ factor, remaining: duration });
    const cap = KART.maxSpeed * this.speedFactor * this.boostFactor;
    // The cap limits the kick only: a weaker boost never brakes a kart that is still fast from a stronger one.
    const speed = Math.max(this.speed, 0);
    this.speed = Math.max(speed, Math.min(speed + BOOST.kick, cap));
    emit({ type: 'boost', kartId: this.id, source });
  }

  /**
   * Something hit the kart. A shield absorbs one hit, the tailwind absorbs all of them.
   * After a spin out the kart ignores further hits for `recoverSeconds`.
   */
  hit(spinSeconds: number = ITEMS.spinSeconds, recoverSeconds = 0): HitResult {
    if (this.finished || this.spinning || this.recoverTimer > 0) {
      return 'ignored';
    }
    if (this.tailwindTimer > 0) {
      return 'blocked';
    }
    if (this.shieldTimer > 0) {
      this.shieldTimer = 0;
      return 'blocked';
    }
    this.spinTimer = spinSeconds;
    this.recoverTimer = spinSeconds + recoverSeconds;
    this.speed *= ITEMS.hitSpeedFactor;
    this.cancelDrift();
    this.boosts = [];
    return 'spun';
  }

  private cancelDrift(): void {
    this.drifting = false;
    this.driftDir = 0;
    this.driftCharge = 0;
    this.driftTier = 0;
  }

  private updateTimers(dt: number): void {
    this.hopTimer = Math.max(0, this.hopTimer - dt);
    for (const boost of this.boosts) {
      boost.remaining -= dt;
    }
    this.boosts = this.boosts.filter((b) => b.remaining > 1e-9);
    this.spinTimer = Math.max(0, this.spinTimer - dt);
    this.recoverTimer = Math.max(0, this.recoverTimer - dt);
    this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    this.tailwindTimer = Math.max(0, this.tailwindTimer - dt);
    this.padCooldown = Math.max(0, this.padCooldown - dt);
    this.wallCooldown = Math.max(0, this.wallCooldown - dt);
    this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);
  }

  private updateSpeed(dt: number, throttle: number): void {
    const top = this.topSpeed();
    if (this.spinning) {
      this.speed = approach(this.speed, 0, 30 * dt);
    } else if (throttle < 0 && this.speed > 0) {
      // Braking always works, also when a boost just ran out and the kart is over its top speed.
      const rate = Math.max(KART.brakeDeceleration * -throttle, this.speed > top ? KART.overSpeedDeceleration : 0);
      this.speed = Math.max(0, this.speed - rate * dt);
    } else if (this.speed > top) {
      const rate = this.surface === 'grass' ? KART.offroadDeceleration : KART.overSpeedDeceleration;
      this.speed = approach(this.speed, top, rate * dt);
    } else if (throttle > 0) {
      if (this.speed < 0) {
        this.speed = Math.min(0, this.speed + KART.brakeDeceleration * throttle * dt);
      } else {
        const boostMultiplier = this.boosting ? 2.5 : 1;
        const gain = KART.acceleration * throttle * (1 - (0.55 * this.speed) / top) * boostMultiplier;
        this.speed = Math.min(top, this.speed + gain * dt);
      }
    } else if (throttle < 0) {
      this.speed = Math.max(-KART.reverseMaxSpeed, this.speed + 14 * throttle * dt);
    } else {
      this.speed = approach(this.speed, 0, KART.coastDeceleration * dt);
    }
  }

  private updateDrift(dt: number, input: DriverInput, emit: EmitEvent): void {
    const pressed = input.drift && !this.driftHeld;
    this.driftHeld = input.drift;
    if (this.spinning) {
      this.cancelDrift();
      return;
    }
    if (pressed && this.hopTimer === 0) {
      this.hopTimer = 0.28;
      emit({ type: 'hop', kartId: this.id });
    }
    if (!this.drifting) {
      if (input.drift && this.speed > DRIFT.minSpeed && Math.abs(input.steer) > 0.3) {
        this.drifting = true;
        this.driftDir = Math.sign(input.steer);
        this.driftCharge = 0;
        this.driftTier = 0;
        emit({ type: 'driftStart', kartId: this.id });
      }
      return;
    }
    if (!input.drift || this.speed < DRIFT.minSpeed * 0.7) {
      const tier = this.driftTier;
      this.cancelDrift();
      if (tier > 0) {
        this.applyBoost(DRIFT.boostDuration[tier - 1]!, DRIFT.boostFactor, 'drift', emit);
      }
      return;
    }
    const push = clamp(input.steer * this.driftDir, -1, 1);
    // Grass drains the charge instead of building it.
    const rate = this.surface === 'grass' ? -0.5 : 0.75 + 0.5 * Math.max(0, push);
    this.driftCharge = Math.max(0, this.driftCharge + rate * dt);
    let tier = 0;
    while (tier < DRIFT.tierCharge.length && this.driftCharge >= DRIFT.tierCharge[tier]!) {
      tier++;
    }
    if (tier > this.driftTier) {
      emit({ type: 'driftTier', kartId: this.id, tier });
    }
    this.driftTier = tier;
  }

  /** Turn rate at full lock for the current speed, before drift and direction are applied. */
  baseTurnRate(): number {
    const absSpeed = Math.abs(this.speed);
    const speedRatio = clamp(absSpeed / KART.maxSpeed, 0, 1);
    const grip = clamp(absSpeed / 5, 0, 1);
    return KART.turnRate * lerp(1, KART.highSpeedTurnFactor, speedRatio) * grip;
  }

  private turnRate(steer: number): number {
    if (this.spinning) {
      return 0;
    }
    const rate = this.baseTurnRate();
    if (this.drifting) {
      const push = clamp(steer * this.driftDir, -1, 1);
      return this.driftDir * lerp(DRIFT.turnMin, DRIFT.turnMax, (push + 1) / 2) * rate;
    }
    return clamp(steer, -1, 1) * rate * Math.sign(this.speed);
  }

  /** Advances the kart by one step: speed, drift, steering, movement and the barriers. */
  step(dt: number, input: DriverInput, track: Track, emit: EmitEvent): void {
    this.prevPos = { ...this.pos };
    this.prevHeading = this.heading;
    this.updateTimers(dt);

    const throttle = this.spinning ? 0 : clamp(input.throttle, -1, 1);
    this.updateSpeed(dt, throttle);
    this.updateDrift(dt, input, emit);
    this.heading = wrapAngle(this.heading + this.turnRate(input.steer) * dt);

    const moveHeading = this.drifting ? this.heading - this.driftDir * DRIFT.slideAngle : this.heading;
    const dir = fromAngle(moveHeading);
    this.pos = { x: this.pos.x + dir.x * this.speed * dt, y: this.pos.y + dir.y * this.speed * dt };

    this.collideWithBarrier(track, emit, dt);
    this.wheelSpin += (this.speed * dt) / 0.45;

    const targetYaw = this.drifting ? this.driftDir * DRIFT.slipAngle : 0;
    if (this.spinning) {
      this.visualYaw += 13 * dt;
    } else {
      this.visualYaw = lerpAngle(wrapAngle(this.visualYaw), targetYaw, Math.min(1, 10 * dt));
    }
  }

  /** Keeps the kart inside the barriers and updates its track coordinates. */
  collideWithBarrier(track: Track, emit: EmitEvent, dt: number): void {
    let projection = track.project(this.pos);
    const limit = track.wallDistance - KART.radius;
    if (Math.abs(projection.lateral) > limit) {
      const side = Math.sign(projection.lateral);
      const normal = track.normalAt(projection.s);
      const excess = Math.abs(projection.lateral) - limit;
      this.pos = { x: this.pos.x - normal.x * excess * side, y: this.pos.y - normal.y * excess * side };

      // How head on the kart drives into the barrier: 0 when parallel, 1 when straight in.
      const tangentHeading = track.headingAt(projection.s);
      const impact = Math.abs(Math.sin(this.heading - tangentHeading));
      if (this.wallCooldown === 0 && Math.abs(this.speed) > 6 && impact > 0.2) {
        this.speed *= lerp(1, KART.wallSpeedFactor, impact);
        this.wallCooldown = 0.4;
        emit({ type: 'wallHit', kartId: this.id, pos: { ...this.pos }, strength: impact });
      } else {
        this.speed *= 1 - 1.2 * dt;
      }
      // Turn the kart along the barrier, the way it was going.
      const forward = Math.cos(this.heading - tangentHeading) >= 0;
      const along = forward ? tangentHeading : tangentHeading + Math.PI;
      this.heading = wrapAngle(lerpAngle(this.heading, along, 0.12));
      projection = track.project(this.pos);
    }
    this.s = projection.s;
    this.lateral = projection.lateral;
    this.surface = track.surfaceAt(this.pos, projection.lateral);
  }
}
