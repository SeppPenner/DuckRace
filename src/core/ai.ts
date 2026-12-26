import { DRIFT, KART, ULTRA } from './constants';
import { type DriverInput, input } from './input';
import type { Hazard, ItemEgg, ItemMode } from './items';
import type { Kart } from './kart';
import { angleDiff, angleOf, approach, clamp, distance, sub } from './math';
import type { Rng } from './rng';
import type { Track } from './track';

export type Difficulty = 'easy' | 'normal' | 'hard';

/** Base top speed multipliers of the AI karts per difficulty, as [slowest, fastest]. */
export const DIFFICULTY_SPEED: Readonly<Record<Difficulty, readonly [number, number]>> = {
  easy: [0.82, 0.88],
  normal: [0.91, 0.96],
  hard: [0.97, 1.01],
};

/** What an AI driver may look at. The race implements it. */
export interface RaceView {
  readonly track: Track;
  readonly karts: readonly Kart[];
  readonly hazards: readonly Hazard[];
  readonly eggs: readonly ItemEgg[];
  readonly racing: boolean;
  readonly itemMode: ItemMode;
  /** Item slots of the kart that are neither filled nor in the roulette. */
  freeSlots(kart: Kart): number;
}

/** Average curvature over a stretch ahead of `s`. */
export function curvatureAhead(track: Track, s: number, from: number, to: number): number {
  const steps = 5;
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    sum += track.curvatureAt(s + from + ((to - from) * i) / (steps - 1));
  }
  return sum / steps;
}

/**
 * A computer driver. It aims at a point ahead on the track, cuts to the
 * inside of corners, drifts through the long ones, collects eggs, dodges
 * duckweed and uses its items when they are likely to pay off.
 */
export class AiDriver {
  private readonly rng: Rng;
  /** 0 is clumsy, 1 drives clean lines and drifts a lot. */
  readonly skill: number;
  private lane = 0;
  private laneTarget = 0;
  private laneTimer = 0;
  private itemHold = 0;
  private itemDelay = 0;
  /** The kart's fired items at the last decision, to notice that one was fired. */
  private itemsFiredSeen = 0;
  private stuckTimer = 0;
  private reverseTimer = 0;
  private reverseSteer = 0;

  constructor(rng: Rng, skill: number) {
    this.rng = rng;
    this.skill = clamp(skill, 0, 1);
  }

  decide(kart: Kart, view: RaceView, dt: number): DriverInput {
    const track = view.track;

    if (this.reverseTimer > 0) {
      this.reverseTimer -= dt;
      return input({ throttle: -1, steer: this.reverseSteer });
    }
    if (view.racing && Math.abs(kart.speed) < 2 && !kart.spinning) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 1.2) {
        this.stuckTimer = 0;
        this.reverseTimer = 0.9;
        // Reversing with the wheels turned the other way points the nose back along the track.
        this.reverseSteer = -Math.sign(angleDiff(kart.heading, track.headingAt(kart.s))) || 1;
      }
    } else {
      this.stuckTimer = 0;
    }

    this.laneTimer -= dt;
    if (this.laneTimer <= 0) {
      this.laneTarget = this.rng.range(-0.3, 0.3) * track.halfWidth;
      this.laneTimer = this.rng.range(2, 5);
    }
    this.lane = approach(this.lane, this.laneTarget, 3 * dt);

    const speed = Math.max(kart.speed, 8);
    const look = 9 + speed * 0.5;
    const curve = curvatureAhead(track, kart.s, 5, 45);

    let lateral = this.lane + clamp(curve * 200, -0.4, 0.4) * track.halfWidth * this.skill;
    lateral = this.aimForEgg(kart, view, lateral);
    lateral = this.avoidHazards(kart, view, lateral);
    lateral = this.avoidKarts(kart, view, lateral);
    lateral = clamp(lateral, -track.halfWidth * 0.65, track.halfWidth * 0.65);

    const target = track.toWorld(kart.s + look, lateral);
    // While drifting the nose points into the corner, the kart travels a bit wider than that.
    const travel = kart.drifting ? kart.heading - kart.driftDir * DRIFT.slideAngle : kart.heading;
    const diff = angleDiff(travel, angleOf(sub(target, kart.pos)));
    let steer = clamp(diff * 2.8, -1, 1);
    const throttle = Math.abs(diff) > 1.1 && kart.speed > 18 ? 0.2 : 1;

    let drift: boolean;
    if (kart.drifting) {
      // Pick the steering that makes the drift arc match the corner, the drift turns by itself.
      const wanted = curve * kart.speed + diff * 2;
      const amount = (wanted * kart.driftDir) / Math.max(0.1, kart.baseTurnRate());
      const push = clamp(((amount - DRIFT.turnMin) / (DRIFT.turnMax - DRIFT.turnMin)) * 2 - 1, -1, 1);
      steer = push * kart.driftDir;
      const stillCurving = Math.sign(curve) === kart.driftDir && Math.abs(curve) > 1 / 160;
      const overshooting = amount < DRIFT.turnMin * 0.7 && kart.driftDir * diff < -0.15;
      // Drifting too close to the inside edge ends on the grass, straighten up instead.
      const cuttingIn = kart.lateral * kart.driftDir > track.halfWidth * 0.7;
      drift = stillCurving && !overshooting && !cuttingIn;
    } else {
      const sharp = Math.abs(curve) > 1 / 85;
      drift = sharp && kart.speed > 22 && Math.sign(steer) === Math.sign(curve) && this.skill > 0.3;
    }

    return { throttle, steer, drift, useItem: this.decideItem(kart, view, curve, dt) };
  }

  private aimForEgg(kart: Kart, view: RaceView, lateral: number): number {
    if (view.freeSlots(kart) === 0) {
      return lateral;
    }
    let best: number | null = null;
    let bestAhead = Infinity;
    for (const egg of view.eggs) {
      if (egg.respawn > 0) {
        continue;
      }
      const ahead = view.track.deltaS(kart.s, egg.s);
      if (ahead <= 4 || ahead >= 40 || ahead > bestAhead) {
        continue;
      }
      const eggLateral = view.track.project(egg.pos).lateral;
      // The eggs of a row are equally far ahead, the one closest to the own line wins.
      if (best === null || ahead < bestAhead || Math.abs(eggLateral - kart.lateral) < Math.abs(best - kart.lateral)) {
        bestAhead = ahead;
        best = eggLateral;
      }
    }
    return best ?? lateral;
  }

  private avoidHazards(kart: Kart, view: RaceView, lateral: number): number {
    for (const hazard of view.hazards) {
      const ahead = view.track.deltaS(kart.s, view.track.project(hazard.pos).s);
      if (ahead <= 0 || ahead > 35) {
        continue;
      }
      const hazardLateral = view.track.project(hazard.pos).lateral;
      if (Math.abs(hazardLateral - lateral) < 4) {
        lateral = hazardLateral + (lateral >= hazardLateral ? 5 : -5);
      }
    }
    return lateral;
  }

  /** Overtakes slower karts instead of driving into their back. */
  private avoidKarts(kart: Kart, view: RaceView, lateral: number): number {
    for (const other of view.karts) {
      if (other.id === kart.id) {
        continue;
      }
      const ahead = view.track.deltaS(kart.s, other.s);
      if (ahead <= 0 || ahead > 14 || other.speed > kart.speed + 1) {
        continue;
      }
      if (Math.abs(other.lateral - lateral) < 3.2) {
        const side = other.lateral > 0 ? -1 : 1;
        lateral = other.lateral + side * 4;
      }
    }
    return lateral;
  }

  private decideItem(kart: Kart, view: RaceView, curve: number, dt: number): boolean {
    // After firing, the next item in the queue gets its own delay, which also releases the button.
    const fired = kart.itemsFired !== this.itemsFiredSeen;
    this.itemsFiredSeen = kart.itemsFired;
    if (kart.item === null || !view.racing || kart.spinning || fired) {
      this.itemHold = 0;
      return false;
    }
    const ultra = view.itemMode === 'ultra';
    if (this.itemHold === 0) {
      this.itemDelay = ultra ? this.rng.range(ULTRA.aiItemDelay[0], ULTRA.aiItemDelay[1]) : this.rng.range(0.3, 1.2);
    }
    this.itemHold += dt;
    if (this.itemHold < this.itemDelay) {
      return false;
    }
    const patience = ultra ? ULTRA.aiPatience : 1;
    const waited = (seconds: number): boolean => this.itemHold > seconds * patience;
    const others = view.karts.filter((k) => k.id !== kart.id && !k.finished);
    switch (kart.item) {
      case 'boost':
      case 'tailwind':
        return Math.abs(curve) < 1 / 110 || waited(4);
      case 'shield':
        return true;
      case 'pike':
        return kart.place > 1 || waited(6);
      case 'balloon':
        return (
          others.some((o) => {
            const d = distance(o.pos, kart.pos);
            const bearing = Math.abs(angleDiff(kart.heading, angleOf(sub(o.pos, kart.pos))));
            return d < 40 && bearing < 0.2;
          }) || waited(8)
        );
      case 'duckweed':
        return (
          others.some((o) => {
            const behind = view.track.deltaS(o.s, kart.s);
            return behind > 0 && behind < 25;
          }) || waited(7)
        );
      case 'quack':
        return others.some((o) => distance(o.pos, kart.pos) < 14 - KART.radius) || waited(6);
    }
  }
}
