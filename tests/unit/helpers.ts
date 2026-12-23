import { PHYSICS_DT } from '../../src/core/constants';
import type { RaceEvent } from '../../src/core/events';
import { type DriverInput, NO_INPUT } from '../../src/core/input';
import type { Kart } from '../../src/core/kart';
import type { Race } from '../../src/core/race';
import type { TrackDefinition } from '../../src/core/track';

/**
 * A plain oval with two long straights along z = 0 and z = 160. The start
 * straight runs along +x, so tests can reason about positions easily.
 */
export const OVAL: TrackDefinition = {
  id: 'oval',
  name: 'Testoval',
  points: [
    [0, 0],
    [100, 0],
    [200, 0],
    [270, 80],
    [200, 160],
    [100, 160],
    [0, 160],
    [-100, 160],
    [-170, 80],
    [-100, 0],
  ],
  roadWidth: 18,
  shoulder: 7,
  itemRows: [0.3],
  boostPads: [{ at: 0.6, lateral: 0 }],
  ponds: [{ center: [50, 80], radiusX: 40, radiusZ: 30 }],
};

/** Collects every event a callback produces. */
export function collect(): { events: RaceEvent[]; emit: (e: RaceEvent) => void } {
  const events: RaceEvent[] = [];
  return { events, emit: (e) => events.push(e) };
}

/** Steps the race for `seconds` and returns all events that happened. */
export function run(race: Race, seconds: number, playerInput: DriverInput = NO_INPUT): RaceEvent[] {
  const events: RaceEvent[] = [];
  const steps = Math.round(seconds / PHYSICS_DT);
  for (let i = 0; i < steps; i++) {
    race.step(PHYSICS_DT, playerInput);
    events.push(...race.drainEvents());
  }
  return events;
}

/** Skips the countdown without pressing anything. */
export function skipCountdown(race: Race): RaceEvent[] {
  const events: RaceEvent[] = [];
  while (race.phase === 'countdown') {
    race.step(PHYSICS_DT);
    events.push(...race.drainEvents());
  }
  return events;
}

/** Puts a kart at a track position, facing along the track, standing still. */
export function place(race: Race, kart: Kart, s: number, lateral = 0, speed = 0): void {
  const pos = race.track.toWorld(s, lateral);
  kart.pos = { ...pos };
  kart.prevPos = { ...pos };
  kart.heading = race.track.headingAt(s);
  kart.prevHeading = kart.heading;
  kart.speed = speed;
  kart.s = race.track.wrap(s);
  kart.lateral = lateral;
}
