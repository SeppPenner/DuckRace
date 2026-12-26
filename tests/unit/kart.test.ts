import { beforeEach, describe, expect, it } from 'vitest';
import { BOOST, DRIFT, ITEMS, KART, PHYSICS_DT } from '../../src/core/constants';
import type { RaceEvent } from '../../src/core/events';
import { type DriverInput, input } from '../../src/core/input';
import { Kart } from '../../src/core/kart';
import { Track } from '../../src/core/track';
import { OVAL, collect } from './helpers';

const track = new Track(OVAL);
/** Same oval with a very wide road, room for drifting in circles. */
const wide = new Track({ ...OVAL, roadWidth: 120, ponds: [] });

function kartAt(s: number, lateral = 0, speed = 0, on: Track = track): Kart {
  const kart = new Kart(0, 'quietschi', true, on.toWorld(s, lateral), on.headingAt(s), s);
  kart.speed = speed;
  kart.collideWithBarrier(on, () => undefined, PHYSICS_DT);
  return kart;
}

function drive(
  kart: Kart,
  seconds: number,
  driverInput: DriverInput,
  emit: (e: RaceEvent) => void = () => undefined,
  on: Track = track,
): void {
  const steps = Math.max(1, Math.round(seconds / PHYSICS_DT));
  for (let i = 0; i < steps; i++) {
    kart.step(PHYSICS_DT, driverInput, on, emit);
  }
}

describe('Kart driving', () => {
  let kart: Kart;
  beforeEach(() => {
    kart = kartAt(20);
  });

  it('accelerates to its top speed and not beyond', () => {
    let top = 0;
    const steps = Math.round(6 / PHYSICS_DT);
    for (let i = 0; i < steps; i++) {
      kart.step(PHYSICS_DT, input({ throttle: 1 }), track, () => undefined);
      top = Math.max(top, kart.speed);
    }
    expect(kart.speed).toBeGreaterThan(KART.maxSpeed * 0.97);
    expect(top).toBeLessThanOrEqual(KART.maxSpeed + 1e-9);
    expect(kart.s).toBeGreaterThan(100);
  });

  it('brakes to a stop and then reverses slowly', () => {
    kart.speed = 20;
    drive(kart, 0.4, input({ throttle: -1 }));
    expect(kart.speed).toBeCloseTo(20 - KART.brakeDeceleration * 0.4);
    drive(kart, 0.1, input({ throttle: -1 }));
    expect(kart.speed).toBeLessThan(0);
    expect(kart.speed).toBeGreaterThan(-2);
    drive(kart, 3, input({ throttle: -1 }));
    expect(kart.speed).toBeCloseTo(-KART.reverseMaxSpeed);
  });

  it('rolls out when nothing is pressed', () => {
    kart.speed = 10;
    drive(kart, 1, input());
    expect(kart.speed).toBeCloseTo(10 - KART.coastDeceleration);
  });

  it('steers right with positive steering and not at all when standing', () => {
    const start = kart.heading;
    drive(kart, 0.5, input({ steer: 1 }));
    expect(kart.heading).toBe(start);
    kart.speed = 20;
    drive(kart, 0.5, input({ throttle: 1, steer: 1 }));
    expect(kart.heading).toBeGreaterThan(start);
  });

  it('is slow on the grass', () => {
    kart = kartAt(20, track.halfWidth + 3, KART.maxSpeed);
    drive(kart, 3, input({ throttle: 1 }));
    expect(kart.surface).toBe('grass');
    expect(kart.speed).toBeLessThanOrEqual(KART.maxSpeed * KART.offroadMaxSpeedFactor + 0.01);
  });

  it('stays inside the barrier and loses speed when it hits it', () => {
    kart = kartAt(20, 0, 25);
    kart.heading += Math.PI / 2; // straight towards the right hand barrier
    const { events, emit } = collect();
    drive(kart, 1.5, input({ throttle: 1 }), emit);
    expect(Math.abs(kart.lateral)).toBeLessThanOrEqual(track.wallDistance - KART.radius + 1e-6);
    const wallHits = events.filter((e) => e.type === 'wallHit');
    expect(wallHits.length).toBeGreaterThan(0);
    expect(kart.speed).toBeLessThan(25);
  });
});

describe('Kart drifting', () => {
  it('needs speed and a steering direction to start', () => {
    const kart = kartAt(20, 0, DRIFT.minSpeed - 2);
    drive(kart, 0.2, input({ drift: true, steer: 1 }));
    expect(kart.drifting).toBe(false);
    kart.speed = 25;
    drive(kart, 0.2, input({ drift: true }));
    expect(kart.drifting).toBe(false);
    drive(kart, 0.1, input({ throttle: 1, drift: true, steer: 1 }));
    expect(kart.drifting).toBe(true);
    expect(kart.driftDir).toBe(1);
  });

  it('hops when the drift button goes down', () => {
    const kart = kartAt(20, 0, 25);
    const { events, emit } = collect();
    drive(kart, 0.1, input({ throttle: 1, drift: true }), emit);
    expect(events.filter((e) => e.type === 'hop')).toHaveLength(1);
    expect(kart.hopTimer).toBeGreaterThan(0);
  });

  it('charges through the tiers and releases a mini turbo', () => {
    const kart = kartAt(20, 0, 30, wide);
    const { events, emit } = collect();
    drive(kart, 0.1, input({ throttle: 1, drift: true, steer: 1 }), emit, wide);
    drive(kart, 1.5, input({ throttle: 1, drift: true, steer: 1 }), emit, wide);
    expect(kart.surface).toBe('road');
    expect(kart.driftTier).toBe(2);
    expect(events.filter((e) => e.type === 'driftTier').map((e) => (e.type === 'driftTier' ? e.tier : 0))).toEqual([1, 2]);
    drive(kart, PHYSICS_DT, input({ throttle: 1 }), emit, wide);
    expect(kart.drifting).toBe(false);
    expect(kart.boosting).toBe(true);
    expect(events.some((e) => e.type === 'boost' && e.source === 'drift')).toBe(true);
    expect(kart.boostTimer).toBeCloseTo(DRIFT.boostDuration[1], 1);
  });

  it('loses its charge on the grass', () => {
    const kart = kartAt(20, track.halfWidth + 2, 30);
    drive(kart, 0.05, input({ throttle: 1, drift: true, steer: -1 }));
    kart.driftCharge = 0.5;
    drive(kart, 0.2, input({ throttle: 1, drift: true, steer: -1 }));
    expect(kart.surface).toBe('grass');
    expect(kart.driftCharge).toBeLessThan(0.5);
  });

  it('gives nothing for a drift that was too short', () => {
    const kart = kartAt(20, 0, 30);
    const { events, emit } = collect();
    drive(kart, 0.2, input({ throttle: 1, drift: true, steer: 1 }), emit);
    drive(kart, PHYSICS_DT, input({ throttle: 1 }), emit);
    expect(kart.drifting).toBe(false);
    expect(kart.boosting).toBe(false);
    expect(events.some((e) => e.type === 'boost')).toBe(false);
  });

  it('turns tighter with the drift than the counter steer', () => {
    const tight = kartAt(20, 0, 30);
    const wide = kartAt(20, 0, 30);
    drive(tight, 0.05, input({ throttle: 1, drift: true, steer: 1 }));
    drive(wide, 0.05, input({ throttle: 1, drift: true, steer: 1 }));
    const h0 = tight.heading;
    drive(tight, 0.3, input({ throttle: 1, drift: true, steer: 1 }));
    drive(wide, 0.3, input({ throttle: 1, drift: true, steer: -1 }));
    expect(tight.heading - h0).toBeGreaterThan(wide.heading - h0);
    expect(wide.heading - h0).toBeGreaterThan(0);
  });
});

describe('Kart boosts and hits', () => {
  it('goes faster than the normal top speed while boosting', () => {
    const kart = kartAt(20, 0, KART.maxSpeed);
    kart.applyBoost(2, BOOST.itemFactor, 'item', () => undefined);
    drive(kart, 1.5, input({ throttle: 1 }));
    expect(kart.speed).toBeGreaterThan(KART.maxSpeed * 1.2);
    drive(kart, 2.5, input({ throttle: 1 }));
    expect(kart.boosting).toBe(false);
    expect(kart.boostFactor).toBe(1);
    expect(kart.speed).toBeLessThanOrEqual(KART.maxSpeed + 1e-6);
  });

  it('brakes hard also above the top speed right after a boost', () => {
    const kart = kartAt(20, 0, 49);
    drive(kart, PHYSICS_DT, input({ throttle: -1 }));
    expect(kart.speed).toBeCloseTo(49 - KART.brakeDeceleration * PHYSICS_DT);
  });

  it('does not let a weak boost stretch a strong one', () => {
    const kart = kartAt(20, 0, 10);
    kart.applyBoost(0.1, 1.5, 'tailwind', () => undefined);
    kart.applyBoost(1, 1.2, 'pad', () => undefined);
    expect(kart.boostFactor).toBe(1.5);
    drive(kart, 0.2, input({ throttle: 1 }));
    expect(kart.boosting).toBe(true);
    expect(kart.boostFactor).toBe(1.2);
    drive(kart, 1, input({ throttle: 1 }));
    expect(kart.boosting).toBe(false);
    expect(kart.boostFactor).toBe(1);
  });

  it('is never slowed down by a boost that is weaker than the one before', () => {
    const fast = KART.maxSpeed * 1.45;
    const kart = kartAt(20, 0, fast);
    kart.applyBoost(0.55, DRIFT.boostFactor, 'drift', () => undefined);
    expect(kart.speed).toBe(fast);
  });

  it('keeps the stronger factor when boosts overlap', () => {
    const kart = kartAt(20, 0, 10);
    const { events, emit } = collect();
    kart.applyBoost(1, 1.5, 'item', emit);
    kart.applyBoost(0.5, 1.2, 'pad', emit);
    expect(kart.boostFactor).toBe(1.5);
    expect(kart.boostTimer).toBe(1);
    expect(events).toHaveLength(2);
  });

  it('spins out on a hit and ignores the controls meanwhile', () => {
    const kart = kartAt(20, 0, 30);
    expect(kart.hit()).toBe('spun');
    expect(kart.spinning).toBe(true);
    expect(kart.speed).toBeCloseTo(30 * ITEMS.hitSpeedFactor);
    const heading = kart.heading;
    drive(kart, 0.5, input({ throttle: 1, steer: 1 }));
    expect(kart.heading).toBe(heading);
    expect(kart.speed).toBeLessThan(30 * ITEMS.hitSpeedFactor);
    expect(kart.hit()).toBe('ignored');
    drive(kart, ITEMS.spinSeconds, input());
    expect(kart.spinning).toBe(false);
  });

  it('loses its drift and boost when hit', () => {
    const kart = kartAt(20, 0, 30);
    drive(kart, 0.5, input({ throttle: 1, drift: true, steer: 1 }));
    kart.applyBoost(1, 1.4, 'item', () => undefined);
    kart.hit();
    expect(kart.drifting).toBe(false);
    expect(kart.driftCharge).toBe(0);
    expect(kart.boosting).toBe(false);
  });

  it('lets the shield absorb exactly one hit', () => {
    const kart = kartAt(20);
    kart.shieldTimer = 5;
    expect(kart.hit()).toBe('blocked');
    expect(kart.shieldTimer).toBe(0);
    expect(kart.hit()).toBe('spun');
  });

  it('cannot be hit with the tailwind or after the finish', () => {
    const kart = kartAt(20);
    kart.tailwindTimer = 2;
    expect(kart.hit()).toBe('blocked');
    expect(kart.hit()).toBe('blocked');
    kart.tailwindTimer = 0;
    kart.finished = true;
    expect(kart.hit()).toBe('ignored');
  });
});
