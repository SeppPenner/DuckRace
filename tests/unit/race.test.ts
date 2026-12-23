import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../../src/core/characters';
import { BOOST, FINISH_GRACE_SECONDS, ITEMS, KART, PHYSICS_DT, ULTRA } from '../../src/core/constants';
import type { RaceEvent } from '../../src/core/events';
import { input } from '../../src/core/input';
import { distance } from '../../src/core/math';
import { Race, type RaceOptions } from '../../src/core/race';
import { POND_PARK, TRACKS } from '../../src/core/trackData';
import { OVAL, place, run, skipCountdown } from './helpers';

const allAi = CHARACTERS.map((c) => ({ character: c.id, isPlayer: false }));

function duel(options: Partial<RaceOptions> = {}): Race {
  return new Race({
    track: OVAL,
    racers: [
      { character: 'quietschi', isPlayer: true },
      { character: 'edgar', isPlayer: false },
    ],
    seed: 5,
    ...options,
  });
}

function ofType<T extends RaceEvent['type']>(events: RaceEvent[], type: T): Extract<RaceEvent, { type: T }>[] {
  return events.filter((e): e is Extract<RaceEvent, { type: T }> => e.type === type);
}

describe('Race setup', () => {
  it('needs racers and at most one player', () => {
    expect(() => new Race({ track: OVAL, racers: [] })).toThrow();
    expect(
      () =>
        new Race({
          track: OVAL,
          racers: [
            { character: 'kiki', isPlayer: true },
            { character: 'bruno', isPlayer: true },
          ],
        }),
    ).toThrow();
  });

  it('builds the eggs and boost pads of the track', () => {
    const race = duel();
    expect(race.eggs).toHaveLength(OVAL.itemRows.length * ITEMS.eggLaterals.length);
    expect(race.boostPads).toHaveLength(OVAL.boostPads.length);
    expect(race.player?.character).toBe('quietschi');
    expect(race.laps).toBe(3);
  });
});

describe('Countdown', () => {
  it('counts 3, 2, 1, Los and keeps the karts still meanwhile', () => {
    const race = duel();
    const start = race.karts.map((k) => ({ ...k.pos }));
    const events = skipCountdown(race);
    expect(ofType(events, 'countdown').map((e) => e.value)).toEqual([3, 2, 1, 0]);
    expect(race.phase).toBe('racing');
    race.karts.forEach((k, i) => expect(k.pos).toEqual(start[i]));
  });

  it('starts with a boost when the throttle goes down at the right moment', () => {
    const race = duel();
    const pressAt = -(BOOST.startWindow[0] + BOOST.startWindow[1]) / 2;
    while (race.time < pressAt) {
      race.step(PHYSICS_DT);
    }
    const events: RaceEvent[] = [];
    while (race.phase === 'countdown') {
      race.step(PHYSICS_DT, input({ throttle: 1 }));
      events.push(...race.drainEvents());
    }
    expect(ofType(events, 'boost').some((e) => e.kartId === race.player!.id && e.source === 'start')).toBe(true);
    expect(race.player!.boosting).toBe(true);
  });

  it('says "Los" after exactly three seconds of fixed steps', () => {
    const race = duel();
    let steps = 0;
    while (race.phase === 'countdown') {
      race.step(PHYSICS_DT);
      steps++;
    }
    expect(steps).toBe(180);
    expect(race.time).toBe(0);
  });

  it('counts a throttle press right at the edge of the start window', () => {
    const race = duel();
    while (race.time < -BOOST.startWindow[0] - 1e-3) {
      race.step(PHYSICS_DT);
    }
    const events: RaceEvent[] = [];
    while (race.phase === 'countdown') {
      race.step(PHYSICS_DT, input({ throttle: 1 }));
      events.push(...race.drainEvents());
    }
    expect(ofType(events, 'boost').some((e) => e.kartId === race.player!.id && e.source === 'start')).toBe(true);
  });

  it('gives no start boost for pressing too early or not at all', () => {
    const early = duel();
    const events = run(early, 3.2, input({ throttle: 1 }));
    expect(ofType(events, 'boost').some((e) => e.kartId === early.player!.id)).toBe(false);

    const lazy = duel();
    expect(ofType(skipCountdown(lazy), 'boost').some((e) => e.kartId === lazy.player!.id)).toBe(false);
  });
});

describe('Full races', () => {
  it('lets six AI ducks finish all laps with a clean result', () => {
    const race = new Race({ track: POND_PARK, racers: allAi, seed: 42 });
    const events = run(race, 400);
    expect(race.phase).toBe('finished');
    expect(ofType(events, 'raceOver')).toHaveLength(1);
    const finishes = ofType(events, 'finish');
    expect(finishes.map((f) => f.place)).toEqual([1, 2, 3, 4, 5, 6]);
    const standings = race.standings();
    expect(standings.map((k) => k.place)).toEqual([1, 2, 3, 4, 5, 6]);
    for (let i = 1; i < standings.length; i++) {
      expect(standings[i]!.finishTime!).toBeGreaterThanOrEqual(standings[i - 1]!.finishTime!);
    }
    for (const kart of race.karts) {
      expect(kart.lapTimes).toHaveLength(race.laps);
      expect(kart.finishTime).toBeGreaterThan(90);
      expect(kart.finishTime).toBeLessThan(200);
    }
    // Two new laps per kart are announced, the first lap starts with "Los".
    expect(ofType(events, 'lap')).toHaveLength(race.karts.length * (race.laps - 1));
  });

  it.each(TRACKS.map((t) => [t.id, t] as const))('lets the AI field finish on %s', (_name, track) => {
    const race = new Race({ track, racers: allAi, seed: 77, difficulty: 'normal' });
    const events = run(race, 400);
    expect(race.phase).toBe('finished');
    expect(ofType(events, 'finish')).toHaveLength(6);
    expect(ofType(events, 'wallHit').length).toBeLessThan(20);
    for (const kart of race.karts) {
      expect(kart.finishTime).not.toBeNull();
    }
  });

  it('is deterministic for a seed', () => {
    const results = [42, 42, 7].map((seed) => {
      const race = new Race({ track: POND_PARK, racers: allAi, seed, difficulty: 'hard' });
      run(race, 60);
      return race.karts.map((k) => `${k.pos.x.toFixed(6)},${k.pos.y.toFixed(6)}`).join(';');
    });
    expect(results[0]).toBe(results[1]);
    expect(results[0]).not.toBe(results[2]);
  });

  it('runs a player race on autopilot', () => {
    const race = new Race({
      track: POND_PARK,
      racers: [...allAi.slice(0, 5), { character: 'kiki', isPlayer: true }],
      seed: 9,
      difficulty: 'easy',
    });
    race.setAutopilot(race.player!.id, true);
    run(race, 400);
    expect(race.phase).toBe('finished');
    expect(race.player!.finished).toBe(true);
    expect(race.player!.lapTimes).toHaveLength(3);
  });

  it('ranks two karts crossing the line in the same step by who crossed first', () => {
    const race = duel({ laps: 1 });
    skipCountdown(race);
    const [player, ai] = race.karts as [Race['karts'][0], Race['karts'][0]];
    for (const kart of race.karts) {
      kart.lap = 1;
      kart.maxLap = 1;
    }
    // The player is behind the AI on the grid order but crosses earlier in the step.
    place(race, player, race.track.length - 0.05, -5, 30);
    place(race, ai, race.track.length - 0.45, 5, 30);
    run(race, PHYSICS_DT, input({ throttle: 1 }));
    expect(player.place).toBe(1);
    expect(ai.place).toBe(2);
    expect(player.finishTime!).toBeLessThan(ai.finishTime!);
    expect(player.lapTimes[0]).toBeCloseTo(player.finishTime!);
  });

  it('ends the race a while after the player finished', () => {
    const race = duel({ laps: 1 });
    const ai = race.karts[1]!;
    skipCountdown(race);
    run(race, 0.5);
    // Teleport the player to just before the line in the last lap, the AI far behind.
    const player = race.player!;
    player.lap = 1;
    player.maxLap = 1;
    place(race, player, race.track.length - 3, 0, 30);
    place(race, ai, race.track.length * 0.1, 0, 0);
    ai.lap = 1;
    const events = run(race, 0.5, input({ throttle: 1 }));
    expect(player.finished).toBe(true);
    expect(player.place).toBe(1);
    expect(ofType(events, 'finish')).toHaveLength(1);
    // The player kart keeps driving on its own after the finish.
    run(race, FINISH_GRACE_SECONDS - 1);
    expect(race.phase).toBe('racing');
    const rest = run(race, 2);
    expect(race.phase).toBe('finished');
    expect(ofType(rest, 'raceOver')).toHaveLength(1);
    expect(ai.finished).toBe(true);
    expect(ai.place).toBe(2);
    expect(ai.finishTime).toBeNull();
  });
});

describe('Laps and places', () => {
  it('counts a lap forward over the line and takes it back when reversing', () => {
    const race = duel();
    skipCountdown(race);
    const player = race.player!;
    expect(player.lap).toBe(0);
    place(race, player, race.track.length - 1, 0, 20);
    run(race, 0.3, input({ throttle: 1 }));
    expect(player.lap).toBe(1);
    place(race, player, 1, 0, -8);
    run(race, 0.4, input({ throttle: -1 }));
    expect(player.lap).toBe(0);
    expect(player.maxLap).toBe(1);
  });

  it('ranks by distance driven', () => {
    const race = duel();
    skipCountdown(race);
    const [player, ai] = race.karts as [typeof race.karts[0], typeof race.karts[0]];
    player.lap = 1;
    ai.lap = 1;
    place(race, player, 200);
    place(race, ai, 100);
    run(race, PHYSICS_DT);
    expect(race.standings()[0]).toBe(player);
    expect(player.place).toBe(1);
    expect(ai.place).toBe(2);
    expect(race.kartAhead(ai)).toBe(player);
    expect(race.kartAhead(player)).toBeNull();
  });

  it('helps AI karts that fall behind the player and slows runaways', () => {
    const race = duel();
    skipCountdown(race);
    const [player, ai] = race.karts as [typeof race.karts[0], typeof race.karts[0]];
    player.lap = 1;
    ai.lap = 1;
    place(race, player, 400);
    place(race, ai, 100);
    run(race, PHYSICS_DT);
    const behind = ai.speedFactor;
    place(race, player, 100);
    place(race, ai, 400);
    run(race, PHYSICS_DT);
    const ahead = ai.speedFactor;
    expect(behind).toBeGreaterThan(ahead);
    expect(player.speedFactor).toBe(1);
  });
});

describe('Wrong way', () => {
  it('notices a kart driving against the track', () => {
    const race = duel();
    const player = race.player!;
    place(race, player, 50, 0, 10);
    expect(race.isWrongWay(player)).toBe(false);
    skipCountdown(race);
    place(race, player, 50, 0, 10);
    expect(race.isWrongWay(player)).toBe(false);
    player.heading += Math.PI;
    expect(race.isWrongWay(player)).toBe(true);
    player.speed = 0;
    expect(race.isWrongWay(player)).toBe(false);
  });
});

describe('Item eggs and boost pads', () => {
  it('breaks an egg, spins the roulette and hands out an item', () => {
    const race = duel();
    skipCountdown(race);
    const player = race.player!;
    const egg = race.eggs[0]!;
    player.lap = 1;
    place(race, player, egg.s - 3, race.track.project(egg.pos).lateral, 10);
    const events = run(race, 0.4, input({ throttle: 1 }));
    expect(ofType(events, 'eggBreak').some((e) => e.kartId === player.id)).toBe(true);
    expect(egg.respawn).toBeGreaterThan(0);
    expect(player.rouletteTimer).toBeGreaterThan(0);
    const later = run(race, ITEMS.rouletteSeconds);
    expect(player.item).not.toBeNull();
    expect(ofType(later, 'itemReady').some((e) => e.kartId === player.id)).toBe(true);
    run(race, ITEMS.eggRespawnSeconds);
    expect(egg.respawn).toBe(0);
  });

  it('keeps a second item in reserve and fires both one after the other', () => {
    const race = duel();
    skipCountdown(race);
    const player = race.player!;
    player.lap = 1;
    player.items = ['shield'];
    const egg = race.eggs[1]!;
    place(race, player, egg.s - 3, race.track.project(egg.pos).lateral, 10);
    run(race, 0.4, input({ throttle: 1 }));
    expect(player.rouletteTimer).toBeGreaterThan(0);
    run(race, ITEMS.rouletteSeconds, input({ throttle: 1 }));
    expect(player.items).toHaveLength(ITEMS.itemSlots);
    expect(player.item).toBe('shield');
    const reserve = player.items[1]!;
    const first = run(race, 0.1, input({ throttle: 1, useItem: true }));
    run(race, 0.1, input({ throttle: 1 }));
    const second = run(race, 0.1, input({ throttle: 1, useItem: true }));
    expect(ofType([...first, ...second], 'itemUse').map((e) => e.item)).toEqual(['shield', reserve]);
    expect(player.items).toHaveLength(0);
  });

  it('breaks an egg with both slots taken without handing out a third item', () => {
    const race = duel();
    skipCountdown(race);
    const player = race.player!;
    player.items = ['shield', 'boost'];
    const egg = race.eggs[1]!;
    place(race, player, egg.s - 3, race.track.project(egg.pos).lateral, 10);
    const events = run(race, 0.4, input({ throttle: 1 }));
    expect(ofType(events, 'eggBreak').some((e) => e.kartId === player.id)).toBe(true);
    expect(player.rouletteTimer).toBe(0);
    expect(player.items).toEqual(['shield', 'boost']);
  });

  it('boosts karts that drive over a pad', () => {
    const race = duel();
    skipCountdown(race);
    const player = race.player!;
    const pad = race.boostPads[0]!;
    place(race, player, pad.s - 6, pad.lateral, 20);
    const events = run(race, 0.5, input({ throttle: 1 }));
    expect(ofType(events, 'boost').some((e) => e.kartId === player.id && e.source === 'pad')).toBe(true);
  });
});

describe('Items in action', () => {
  function setup(): { race: Race; player: Race['karts'][0]; ai: Race['karts'][0] } {
    const race = duel();
    skipCountdown(race);
    const [player, ai] = race.karts as [Race['karts'][0], Race['karts'][0]];
    player.lap = 1;
    ai.lap = 1;
    return { race, player, ai };
  }

  it('fires an item once per button press', () => {
    const { race, player } = setup();
    place(race, player, 30, 0, 10);
    player.items = ['boost'];
    const first = run(race, 0.2, input({ throttle: 1, useItem: true }));
    expect(ofType(first, 'itemUse')).toHaveLength(1);
    player.items = ['boost'];
    const held = run(race, 0.2, input({ throttle: 1, useItem: true }));
    expect(ofType(held, 'itemUse')).toHaveLength(0);
    const again = run(race, 0.2, input({ throttle: 1, useItem: false }));
    expect(ofType(again, 'itemUse')).toHaveLength(0);
    const pressed = run(race, 0.1, input({ throttle: 1, useItem: true }));
    expect(ofType(pressed, 'itemUse')).toHaveLength(1);
  });

  it('boosts with the bread crumbs', () => {
    const { race, player } = setup();
    place(race, player, 30, 0, 20);
    race.useItem(player, 'boost');
    expect(player.boosting).toBe(true);
    expect(player.boostFactor).toBe(BOOST.itemFactor);
  });

  it('hits the kart ahead with a water balloon', () => {
    // The player gets no input and stands still, which makes it an easy target.
    const { race, player, ai } = setup();
    place(race, ai, 20, 0, 0);
    place(race, player, 60, 0, 0);
    race.useItem(ai, 'balloon');
    expect(race.projectiles).toHaveLength(1);
    const events = run(race, 1.5);
    const hits = ofType(events, 'hit');
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ kartId: player.id, byKartId: ai.id, cause: 'balloon' });
    expect(race.projectiles).toHaveLength(0);
    expect(ofType(events, 'projectileGone')[0]!.splashed).toBe(true);
  });

  it('bounces a balloon off the barrier twice and bursts on the third contact', () => {
    const { race, player, ai } = setup();
    place(race, player, 30, 0, 0);
    player.heading += Math.PI / 2 - 0.05;
    race.useItem(player, 'balloon');
    // Clear the way, the balloon flies back and forth across the track.
    place(race, player, 400, 0, 0);
    place(race, ai, 600, 0, 0);
    let maxBounces = 0;
    const events: RaceEvent[] = [];
    for (let i = 0; i < 180 && race.projectiles.length > 0; i++) {
      race.step(PHYSICS_DT);
      events.push(...race.drainEvents());
      maxBounces = Math.max(maxBounces, race.projectiles[0]?.bounces ?? maxBounces);
    }
    expect(maxBounces).toBe(ITEMS.balloonBounces);
    expect(race.projectiles).toHaveLength(0);
    expect(ofType(events, 'hit')).toHaveLength(0);
    const gone = ofType(events, 'projectileGone');
    expect(gone).toHaveLength(1);
    expect(gone[0]!.splashed).toBe(true);
  });

  it('lets projectiles pass karts that already finished', () => {
    const { race, player, ai } = setup();
    place(race, ai, 20, 0, 0);
    place(race, player, 50, 0, 0);
    player.finished = true;
    race.useItem(ai, 'balloon');
    const events = run(race, 1);
    expect(ofType(events, 'hit')).toHaveLength(0);
    expect(ofType(events, 'projectileGone')).toHaveLength(0);
  });

  it('does not let finished karts break eggs', () => {
    const { race, player } = setup();
    const egg = race.eggs[0]!;
    player.finished = true;
    place(race, player, egg.s - 3, race.track.project(egg.pos).lateral, 10);
    run(race, 0.4, input({ throttle: 1 }));
    expect(egg.respawn).toBe(0);
  });

  it('lets a balloon fly out after its lifetime', () => {
    const { race, player, ai } = setup();
    place(race, player, 30, 0, 0);
    place(race, ai, 300, 0, 0);
    race.useItem(player, 'balloon');
    const balloon = race.projectiles[0]!;
    balloon.life = 0.3;
    const events = run(race, 0.5);
    expect(ofType(events, 'projectileGone')[0]!.splashed).toBe(false);
  });

  it('sends the pike after the kart ahead, even off the straight line', () => {
    const { race, player, ai } = setup();
    place(race, player, 20, -6, 0);
    place(race, ai, 90, 6, 0);
    run(race, PHYSICS_DT);
    race.useItem(player, 'pike');
    expect(race.projectiles[0]!.targetId).toBe(ai.id);
    const events = run(race, 3);
    expect(ofType(events, 'hit')).toMatchObject([{ kartId: ai.id, cause: 'pike' }]);
  });

  it('blocks a hit with the feather shield', () => {
    const { race, player, ai } = setup();
    place(race, ai, 20, 0, 0);
    place(race, player, 50, 0, 0);
    race.useItem(player, 'shield');
    expect(player.shieldTimer).toBe(ITEMS.shieldSeconds);
    race.useItem(ai, 'balloon');
    const events = run(race, 1.5);
    expect(ofType(events, 'blocked')).toMatchObject([{ kartId: player.id }]);
    expect(ofType(events, 'hit')).toHaveLength(0);
    expect(player.shieldTimer).toBe(0);
    expect(player.spinning).toBe(false);
  });

  it('leaves duckweed behind that spins the next kart', () => {
    const { race, player, ai } = setup();
    place(race, player, 60, 0, 0);
    place(race, ai, 20, 0, 25);
    race.useItem(player, 'duckweed');
    expect(race.hazards).toHaveLength(1);
    const hazard = race.hazards[0]!;
    expect(race.track.deltaS(player.s, race.track.project(hazard.pos).s)).toBeLessThan(0);
    let events: RaceEvent[] = [];
    for (let i = 0; i < 120 && race.hazards.length > 0; i++) {
      // Drive the AI kart straight at the duckweed.
      ai.heading = Math.atan2(hazard.pos.y - ai.pos.y, hazard.pos.x - ai.pos.x);
      ai.speed = 20;
      race.step(PHYSICS_DT);
      events = events.concat(race.drainEvents());
    }
    expect(ofType(events, 'hit')).toMatchObject([{ kartId: ai.id, cause: 'duckweed' }]);
    expect(race.hazards).toHaveLength(0);
    expect(player.spinning).toBe(false);
  });

  it('removes duckweed after its lifetime', () => {
    const { race, player } = setup();
    place(race, player, 60, 0, 0);
    race.useItem(player, 'duckweed');
    race.hazards[0]!.life = 0.2;
    const events = run(race, 0.3);
    expect(ofType(events, 'hazardGone')).toHaveLength(1);
  });

  it('spins everyone close by with the mega quack', () => {
    const race = new Race({
      track: OVAL,
      racers: [
        { character: 'quietschi', isPlayer: true },
        { character: 'edgar', isPlayer: false },
        { character: 'kiki', isPlayer: false },
      ],
      seed: 3,
    });
    skipCountdown(race);
    const [player, near, far] = race.karts as [Race['karts'][0], Race['karts'][0], Race['karts'][0]];
    place(race, player, 50);
    place(race, near, 50 + ITEMS.quackRadius - 2);
    place(race, far, 50 + ITEMS.quackRadius + 6);
    race.useItem(player, 'quack');
    expect(near.spinning).toBe(true);
    expect(far.spinning).toBe(false);
    expect(player.spinning).toBe(false);
  });

  it('rams a shielded kart only once per contact', () => {
    const { race, player, ai } = setup();
    place(race, player, 50, 0, 0);
    place(race, ai, 50 + KART.radius, 0, 0);
    race.useItem(player, 'shield');
    race.useItem(ai, 'tailwind');
    const events: RaceEvent[] = [];
    for (let i = 0; i < 6; i++) {
      // Keep them pressed together for several steps.
      place(race, ai, race.track.deltaS(0, player.s) + KART.radius, 0, 0);
      ai.tailwindTimer = 1;
      race.step(PHYSICS_DT);
      events.push(...race.drainEvents());
    }
    expect(ofType(events, 'blocked')).toHaveLength(1);
    expect(ofType(events, 'hit')).toHaveLength(0);
    expect(player.spinning).toBe(false);
  });

  it('rams others aside with the tailwind', () => {
    const { race, player, ai } = setup();
    place(race, player, 50, 0, 0);
    place(race, ai, 50 + KART.radius, 0, 0);
    race.useItem(player, 'tailwind');
    expect(player.tailwindTimer).toBeGreaterThan(0);
    const events = run(race, 0.2);
    expect(ofType(events, 'hit')).toMatchObject([{ kartId: ai.id, cause: 'tailwind' }]);
    expect(player.spinning).toBe(false);
  });

  it('pushes overlapping karts apart', () => {
    const { race, player, ai } = setup();
    place(race, player, 50, 0, 0);
    place(race, ai, 50.5, 0, 0);
    run(race, PHYSICS_DT);
    expect(distance(player.pos, ai.pos)).toBeGreaterThanOrEqual(KART.radius * 2 - 1e-6);
  });

  it('reports bumps between karts that drive into each other', () => {
    const { race, player, ai } = setup();
    place(race, player, 50, 0, 25);
    place(race, ai, 53, 0, 0);
    const events = run(race, 0.2, input({ throttle: 1 }));
    expect(ofType(events, 'bump').length).toBeGreaterThan(0);
  });
});

describe('Item slots and limits', () => {
  it('breaks an egg with full slots without handing out more', () => {
    const race = duel({ itemMode: 'ultra' });
    skipCountdown(race);
    const player = race.player!;
    player.lap = 1;
    player.items = ['shield', 'shield', 'shield'];
    const egg = race.eggs[2]!;
    place(race, player, egg.s - 3, race.track.project(egg.pos).lateral, 10);
    const events = run(race, 0.4, input({ throttle: 1 }));
    expect(ofType(events, 'eggBreak').some((e) => e.kartId === player.id)).toBe(true);
    expect(race.freeSlots(player)).toBe(0);
    expect(player.rouletteTimer).toBe(0);
    expect(player.pendingItems).toHaveLength(0);
  });

  it('caps the duckweed on the track, the oldest patch goes first', () => {
    const race = duel();
    skipCountdown(race);
    const player = race.player!;
    place(race, player, 60, 0, 0);
    const ids: number[] = [];
    for (let i = 0; i < ITEMS.maxHazards + 2; i++) {
      race.useItem(player, 'duckweed');
      ids.push(race.hazards[race.hazards.length - 1]!.id);
    }
    expect(race.hazards).toHaveLength(ITEMS.maxHazards);
    const gone = ofType(race.drainEvents(), 'hazardGone');
    expect(gone.map((e) => e.hazardId)).toEqual(ids.slice(0, 2));
    expect(race.hazards.map((h) => h.id)).toEqual(ids.slice(2));
  });

  it('caps the projectiles in flight, the oldest one goes first', () => {
    const race = duel();
    skipCountdown(race);
    const player = race.player!;
    place(race, player, 60, 0, 0);
    const ids: number[] = [];
    for (let i = 0; i < ITEMS.maxProjectiles + 1; i++) {
      race.useItem(player, 'balloon');
      ids.push(race.projectiles[race.projectiles.length - 1]!.id);
    }
    expect(race.projectiles).toHaveLength(ITEMS.maxProjectiles);
    expect(ofType(race.drainEvents(), 'projectileGone')).toMatchObject([{ projectileId: ids[0], splashed: false }]);
    expect(race.projectiles.map((p) => p.id)).toEqual(ids.slice(1));
  });
});

describe('Ultra item mode', () => {
  function ultra(): { race: Race; player: Race['karts'][0]; ai: Race['karts'][0] } {
    const race = duel({ itemMode: 'ultra' });
    skipCountdown(race);
    const [player, ai] = race.karts as [Race['karts'][0], Race['karts'][0]];
    player.lap = 1;
    ai.lap = 1;
    return { race, player, ai };
  }

  it('adds the ultra egg rows and three item slots', () => {
    const normal = new Race({ track: POND_PARK, racers: allAi, seed: 1 });
    const wild = new Race({ track: POND_PARK, racers: allAi, seed: 1, itemMode: 'ultra' });
    const rows = POND_PARK.itemRows.length;
    const extra = POND_PARK.ultraItemRows!.length;
    expect(normal.eggs).toHaveLength(rows * ITEMS.eggLaterals.length);
    expect(wild.eggs).toHaveLength((rows + extra) * ITEMS.eggLaterals.length);
    expect(normal.itemSlots).toBe(ITEMS.itemSlots);
    expect(wild.itemSlots).toBe(ULTRA.itemSlots);
    expect(wild.ultra).toBe(true);
  });

  it('fills two slots from one egg and hands the items out one after the other', () => {
    const { race, player } = ultra();
    const egg = race.eggs[0]!;
    place(race, player, egg.s - 3, race.track.project(egg.pos).lateral, 10);
    const events = run(race, 0.3, input({ throttle: 1 }));
    expect(ofType(events, 'eggBreak').some((e) => e.kartId === player.id)).toBe(true);
    expect(player.items.length + player.pendingItems.length).toBe(ULTRA.itemsPerEgg);
    // One roulette after the other: the items arrive a roulette apart, not in the same step.
    const readyAt: number[] = [];
    for (let step = 0; step < Math.round((ULTRA.rouletteSeconds * ULTRA.itemsPerEgg + 0.1) / PHYSICS_DT); step++) {
      race.step(PHYSICS_DT, input({ throttle: 1 }));
      if (ofType(race.drainEvents(), 'itemReady').some((e) => e.kartId === player.id)) {
        readyAt.push(step);
      }
    }
    expect(player.items).toHaveLength(ULTRA.itemsPerEgg);
    expect(readyAt).toHaveLength(ULTRA.itemsPerEgg);
    expect((readyAt[1]! - readyAt[0]!) * PHYSICS_DT).toBeCloseTo(ULTRA.rouletteSeconds, 1);
    expect(egg.respawn).toBe(0);
  });

  it('fires held items in order, one per button press', () => {
    const { race, player } = ultra();
    place(race, player, 30, 0, 10);
    player.items = ['boost', 'shield', 'duckweed'];
    const used: string[] = [];
    for (let i = 0; i < 3; i++) {
      const pressed = run(race, 0.1, input({ throttle: 1, useItem: true }));
      run(race, 0.1, input({ throttle: 1 }));
      used.push(...ofType(pressed, 'itemUse').map((e) => e.item));
    }
    expect(used).toEqual(['boost', 'shield', 'duckweed']);
    expect(player.items).toHaveLength(0);
  });

  it('gives every duck a free item now and then', () => {
    const { race } = ultra();
    run(race, ULTRA.giftSeconds - 0.1);
    expect(race.karts.every((k) => k.items.length + k.pendingItems.length === 0)).toBe(true);
    run(race, 0.2);
    expect(race.karts.every((k) => k.items.length + k.pendingItems.length === 1)).toBe(true);
  });

  it('spins a hit duck shorter and protects it for a moment afterwards', () => {
    const { race, player, ai } = ultra();
    const quackNextToPlayer = (): RaceEvent[] => {
      place(race, player, 60, 0, 0);
      place(race, ai, 52, 3, 0);
      race.useItem(ai, 'quack');
      return race.drainEvents();
    };
    expect(ofType(quackNextToPlayer(), 'hit')).toMatchObject([{ kartId: player.id }]);
    const spin = ITEMS.spinSeconds * ULTRA.spinFactor;
    expect(player.spinTimer).toBeCloseTo(spin);
    run(race, spin + 0.05);
    expect(player.spinning).toBe(false);
    expect(player.recovering).toBe(true);
    expect(ofType(quackNextToPlayer(), 'hit')).toHaveLength(0);
    run(race, ULTRA.recoverSeconds);
    expect(player.recovering).toBe(false);
    expect(ofType(quackNextToPlayer(), 'hit')).toMatchObject([{ kartId: player.id }]);
  });

  it('lets a recovering duck pass duckweed without clearing it for the next one', () => {
    const { race, player, ai } = ultra();
    place(race, ai, 40, 0, 0);
    race.useItem(ai, 'duckweed');
    const hazard = race.hazards[0]!;
    player.recoverTimer = 2;
    place(race, player, race.track.project(hazard.pos).s - 4, race.track.project(hazard.pos).lateral, 12);
    const events = run(race, 0.8);
    expect(ofType(events, 'hit')).toHaveLength(0);
    expect(race.hazards).toHaveLength(1);
  });

  it('keeps duckweed only for a short while', () => {
    const { race, player } = ultra();
    place(race, player, 60, 0, 0);
    race.useItem(player, 'duckweed');
    expect(race.hazards[0]!.life).toBe(ULTRA.duckweedLife);
  });

  it.each(TRACKS.map((t) => [t.id, t] as const))('lets the AI field finish an ultra race on %s with far more items', (_name, track) => {
    const itemUses = (itemMode: 'normal' | 'ultra'): number => {
      const race = new Race({ track, racers: allAi, seed: 77, itemMode });
      const events = run(race, 400);
      expect(race.phase).toBe('finished');
      expect(ofType(events, 'finish')).toHaveLength(6);
      return ofType(events, 'itemUse').length;
    };
    const normal = itemUses('normal');
    const wild = itemUses('ultra');
    expect(wild).toBeGreaterThan(normal * 4);
  }, 30_000);
});
