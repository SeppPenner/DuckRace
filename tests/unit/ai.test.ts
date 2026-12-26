import { describe, expect, it } from 'vitest';
import { AiDriver, curvatureAhead } from '../../src/core/ai';
import { angleDiff } from '../../src/core/math';
import { PHYSICS_DT } from '../../src/core/constants';
import type { RaceEvent } from '../../src/core/events';
import { Race } from '../../src/core/race';
import { Rng } from '../../src/core/rng';
import { POND_PARK } from '../../src/core/trackData';
import { OVAL, place, run, skipCountdown } from './helpers';

function soloRace(track = POND_PARK, itemMode: 'normal' | 'ultra' = 'normal'): Race {
  return new Race({ track, racers: [{ character: 'frieda', isPlayer: false }], seed: 12, difficulty: 'hard', itemMode });
}

describe('AI driver', () => {
  it('drives a clean lap on its own', () => {
    const race = soloRace();
    skipCountdown(race);
    const kart = race.karts[0]!;
    let grassSteps = 0;
    let steps = 0;
    const events: RaceEvent[] = [];
    while (kart.lap < 2 && steps < 60 * 70) {
      race.step(PHYSICS_DT);
      events.push(...race.drainEvents());
      steps++;
      if (kart.surface === 'grass') {
        grassSteps++;
      }
    }
    expect(kart.lap).toBe(2);
    expect(steps * PHYSICS_DT).toBeLessThan(50);
    expect(grassSteps / steps).toBeLessThan(0.03);
    expect(events.filter((e) => e.type === 'wallHit')).toHaveLength(0);
    // A good driver uses mini turbos.
    expect(events.some((e) => e.type === 'boost' && e.source === 'drift')).toBe(true);
  });

  it('frees itself when it stands against the barrier', () => {
    const race = soloRace(OVAL);
    skipCountdown(race);
    const kart = race.karts[0]!;
    kart.lap = 1;
    place(race, kart, 50, race.track.wallDistance - 1.4, 0);
    kart.heading += Math.PI / 2;
    const startProgress = race.progressOf(kart);
    run(race, 8);
    expect(race.progressOf(kart)).toBeGreaterThan(startProgress + 30);
  });

  it('steers around duckweed on its line', () => {
    const race = soloRace(OVAL);
    skipCountdown(race);
    const kart = race.karts[0]!;
    place(race, kart, 40, 0, 25);
    const driver = new AiDriver(new Rng(1), 1);
    const clear = driver.decide(kart, race, PHYSICS_DT);
    race.hazards.push({ id: 99, kind: 'duckweed', ownerId: 5, pos: race.track.toWorld(60, 0), age: 0, life: 10 });
    const blocked = new AiDriver(new Rng(1), 1).decide(kart, race, PHYSICS_DT);
    expect(Math.abs(blocked.steer - clear.steer)).toBeGreaterThan(0.1);
  });

  it('uses a shield right away', () => {
    const race = soloRace(OVAL);
    skipCountdown(race);
    const kart = race.karts[0]!;
    kart.items = ['shield'];
    const events = run(race, 2);
    expect(events.some((e) => e.type === 'itemUse' && e.item === 'shield')).toBe(true);
  });

  it('fires queued items one after the other', () => {
    const race = soloRace(OVAL, 'ultra');
    skipCountdown(race);
    const kart = race.karts[0]!;
    kart.items = ['shield', 'shield', 'shield'];
    const events = run(race, 2);
    expect(events.filter((e) => e.type === 'itemUse' && e.item === 'shield')).toHaveLength(3);
  });

  it('keeps firing when the roulette refills the queue in the same step', () => {
    const race = soloRace(OVAL, 'ultra');
    skipCountdown(race);
    const kart = race.karts[0]!;
    kart.items = ['shield', 'shield'];
    let refills = 0;
    let uses = 0;
    for (let i = 0; i < 60 * 3; i++) {
      race.step(PHYSICS_DT);
      for (const event of race.drainEvents()) {
        if (event.type === 'itemUse') {
          uses++;
          // Like a roulette that delivers in the step of the shot: the queue keeps its length.
          if (refills < 2) {
            kart.items.push('shield');
            refills++;
          }
        }
      }
    }
    expect(uses).toBe(4);
  });

  it('saves a boost for the straight after the corner', () => {
    const race = soloRace(OVAL);
    skipCountdown(race);
    const kart = race.karts[0]!;
    kart.lap = 1;
    // Around s = 250 to 320 the oval's first corner is at its tightest.
    place(race, kart, 250, 0, 20);
    kart.items = ['boost'];
    const inCorner = run(race, 1.5);
    expect(inCorner.some((e) => e.type === 'itemUse')).toBe(false);
    expect(Math.abs(curvatureAhead(race.track, kart.s, 5, 45))).toBeGreaterThan(1 / 110);
    const later = run(race, 6);
    expect(later.some((e) => e.type === 'itemUse' && e.item === 'boost')).toBe(true);
  });

  it('reverses with the steering turned so that it faces along the track again', () => {
    const race = soloRace(OVAL);
    skipCountdown(race);
    const kart = race.karts[0]!;
    place(race, kart, 50, 0, 0);
    kart.heading += Math.PI / 2;
    const driver = new AiDriver(new Rng(4), 0.8);
    // Standing still for longer than the stuck time makes the driver back out.
    let decision = driver.decide(kart, race, PHYSICS_DT);
    for (let i = 0; i < 80 && decision.throttle >= 0; i++) {
      decision = driver.decide(kart, race, PHYSICS_DT);
    }
    expect(decision.throttle).toBe(-1);
    const error = (): number => Math.abs(angleDiff(kart.heading, race.track.headingAt(kart.s)));
    const before = error();
    for (let i = 0; i < 50; i++) {
      kart.step(PHYSICS_DT, driver.decide(kart, race, PHYSICS_DT), race.track, () => undefined);
    }
    expect(kart.speed).toBeLessThan(0);
    expect(error()).toBeLessThan(before - 0.3);
  });
});

describe('AI egg choice', () => {
  it.each([-5.8, 5.8])('takes the egg in front of it instead of crossing the road (lateral %d)', (lateral) => {
    const race = soloRace(OVAL);
    skipCountdown(race);
    const kart = race.karts[0]!;
    // A row on a straight, so that only the egg can ask for steering.
    const s = race.track.length * 0.02 + 40;
    race.eggs.forEach((egg, i) => {
      egg.s = s;
      egg.pos = race.track.toWorld(s, [-6, -2, 2, 6][i]!);
    });
    place(race, kart, s - 35, lateral, 25);
    const { steer } = new AiDriver(new Rng(1), 0.9).decide(kart, race, PHYSICS_DT);
    expect(Math.abs(steer)).toBeLessThan(0.2);
  });
});

describe('curvatureAhead', () => {
  it('reports right hand corners as positive', () => {
    const race = soloRace(OVAL);
    const straightEnd = race.track.length * 0.2;
    expect(curvatureAhead(race.track, 0, 5, 45)).toBeCloseTo(0, 2);
    expect(curvatureAhead(race.track, straightEnd, 5, 45)).toBeGreaterThan(0);
  });
});
