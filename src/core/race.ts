import { AiDriver, DIFFICULTY_SPEED, type Difficulty, type RaceView } from './ai';
import type { CharacterId } from './characters';
import { BOOST, COUNTDOWN_SECONDS, FINISH_GRACE_SECONDS, ITEMS, KART, ULTRA } from './constants';
import type { EmitEvent, HitCause, RaceEvent } from './events';
import { type DriverInput, NO_INPUT } from './input';
import { type Hazard, type ItemEgg, type ItemMode, type ItemType, type Projectile, rollItem } from './items';
import { Kart } from './kart';
import { type Vec2, angleDiff, angleOf, clamp, distanceSq, dot, fromAngle, lerp, sub, wrapAngle } from './math';
import { Rng } from './rng';
import { Track, type TrackDefinition } from './track';
import { RACE_LAPS } from './trackData';

export interface RacerSetup {
  character: CharacterId;
  isPlayer: boolean;
}

export interface RaceOptions {
  track: TrackDefinition;
  racers: RacerSetup[];
  laps?: number;
  seed?: number;
  difficulty?: Difficulty;
  countdown?: number;
  itemMode?: ItemMode;
}

export type RacePhase = 'countdown' | 'racing' | 'finished';

export interface BoostPad {
  s: number;
  lateral: number;
  pos: Vec2;
  heading: number;
}

/**
 * The whole race simulation: karts, AI, items, laps and the finish. It is
 * deterministic for a given seed and input sequence and knows nothing about
 * rendering, which is why every rule of the game can be tested headless.
 */
export class Race implements RaceView {
  readonly track: Track;
  readonly laps: number;
  readonly difficulty: Difficulty;
  readonly itemMode: ItemMode;
  /** How many items a kart can hold at once, ready ones and those in the roulette together. */
  readonly itemSlots: number;
  readonly karts: Kart[];
  readonly eggs: ItemEgg[];
  readonly boostPads: BoostPad[];
  projectiles: Projectile[] = [];
  hazards: Hazard[] = [];
  phase: RacePhase = 'countdown';
  /** Race clock in seconds. Negative during the countdown, 0 at "Los". */
  time: number;

  private readonly rng: Rng;
  private readonly drivers = new Map<number, AiDriver>();
  private readonly baseSpeed = new Map<number, number>();
  private readonly autopilot = new Set<number>();
  private events: RaceEvent[] = [];
  private nextEntityId = 1;
  private finishCount = 0;
  private playerFinishTime: number | null = null;
  private lastCountdownValue: number;
  private throttlePressedAt: number | null = null;
  /** Pairs of karts that are touching while one of them has the tailwind, a ram counts once per contact. */
  private readonly ramContacts = new Set<string>();
  /** Karts that crossed the finish line during the current step, with the exact crossing time. */
  private finishers: { kart: Kart; time: number }[] = [];
  /** Seconds until every duck gets a free item, only in the ultra mode. */
  private giftTimer: number = ULTRA.giftSeconds;
  private readonly emit: EmitEvent = (event) => {
    this.events.push(event);
  };

  constructor(options: RaceOptions) {
    if (options.racers.length === 0) {
      throw new Error('A race needs at least one racer');
    }
    if (options.racers.filter((r) => r.isPlayer).length > 1) {
      throw new Error('Only one racer can be the player');
    }
    this.track = new Track(options.track);
    this.laps = options.laps ?? RACE_LAPS;
    this.difficulty = options.difficulty ?? 'normal';
    this.itemMode = options.itemMode ?? 'normal';
    this.itemSlots = this.ultra ? ULTRA.itemSlots : ITEMS.itemSlots;
    this.rng = new Rng(options.seed ?? 1);
    this.time = -(options.countdown ?? COUNTDOWN_SECONDS);
    this.lastCountdownValue = Math.ceil(-this.time) + 1;

    const [slow, fast] = DIFFICULTY_SPEED[this.difficulty];
    const aiCount = options.racers.filter((r) => !r.isPlayer).length;
    let aiIndex = 0;
    this.karts = options.racers.map((setup, id) => {
      const slot = this.track.gridSlot(id);
      const kart = new Kart(id, setup.character, setup.isPlayer, slot.pos, slot.heading, slot.s);
      const driverRng = new Rng((options.seed ?? 1) * 7919 + id * 104729);
      if (setup.isPlayer) {
        this.drivers.set(id, new AiDriver(driverRng, 0.9));
        this.baseSpeed.set(id, 1);
      } else {
        // Karts further back on the grid are the stronger ones, they have to catch up.
        const t = aiCount <= 1 ? 1 : aiIndex / (aiCount - 1);
        aiIndex++;
        this.drivers.set(id, new AiDriver(driverRng, 0.55 + 0.4 * t));
        this.baseSpeed.set(id, lerp(slow, fast, t));
      }
      kart.speedFactor = this.baseSpeed.get(id)!;
      return kart;
    });

    this.eggs = [];
    const rows = this.ultra ? [...options.track.itemRows, ...(options.track.ultraItemRows ?? [])] : options.track.itemRows;
    for (const row of rows) {
      const s = this.track.wrap(row * this.track.length);
      for (const lateral of ITEMS.eggLaterals) {
        this.eggs.push({ index: this.eggs.length, s, pos: this.track.toWorld(s, lateral), respawn: 0 });
      }
    }
    this.boostPads = options.track.boostPads.map((pad) => {
      const s = this.track.wrap(pad.at * this.track.length);
      return { s, lateral: pad.lateral, pos: this.track.toWorld(s, pad.lateral), heading: this.track.headingAt(s) };
    });
    this.updatePlaces();
  }

  get racing(): boolean {
    return this.phase === 'racing';
  }

  get ultra(): boolean {
    return this.itemMode === 'ultra';
  }

  get player(): Kart | undefined {
    return this.karts.find((k) => k.isPlayer);
  }

  /** Lets the AI drive the given kart, used for demos, tests and after the finish. */
  setAutopilot(kartId: number, enabled: boolean): void {
    if (enabled) {
      this.autopilot.add(kartId);
    } else {
      this.autopilot.delete(kartId);
    }
  }

  /** True when the kart drives against the direction of the track. */
  isWrongWay(kart: Kart): boolean {
    if (!this.racing || kart.finished || kart.spinning || kart.speed < 2) {
      return false;
    }
    return Math.abs(angleDiff(kart.heading, this.track.headingAt(kart.s))) > 2;
  }

  /** Distance driven since the start, used for the ranking. */
  progressOf(kart: Kart): number {
    return (kart.lap - 1) * this.track.length + kart.s;
  }

  /** All karts, leader first. */
  standings(): Kart[] {
    return [...this.karts].sort((a, b) => {
      if (a.finished !== b.finished) {
        return a.finished ? -1 : 1;
      }
      if (a.finished && b.finished) {
        return a.place - b.place;
      }
      return this.progressOf(b) - this.progressOf(a);
    });
  }

  /** Returns and clears the events since the last call. */
  drainEvents(): RaceEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  step(dt: number, playerInput: DriverInput = NO_INPUT): void {
    if (this.phase === 'countdown') {
      this.stepCountdown(dt, playerInput);
      return;
    }
    this.time += dt;
    this.updateSpeedFactors();

    const inputs = this.karts.map((kart) => this.inputFor(kart, playerInput, dt));
    this.karts.forEach((kart, i) => this.updateItems(kart, inputs[i]!, dt));

    const previousS = this.karts.map((k) => k.s);
    this.karts.forEach((kart, i) => kart.step(dt, inputs[i]!, this.track, this.emit));
    this.collideKarts(dt);
    this.karts.forEach((kart, i) => this.updateLap(kart, previousS[i]!, dt));
    this.awardFinishes();
    // Places first, the eggs roll their items with the odds of the current place.
    this.updatePlaces();

    this.updateEggs(dt);
    this.updateGifts(dt);
    this.updateBoostPads();
    this.updateProjectiles(dt);
    this.updateHazards(dt);
    this.updatePlaces();
    this.checkRaceOver();
  }

  private stepCountdown(dt: number, playerInput: DriverInput): void {
    this.time += dt;
    for (const kart of this.karts) {
      kart.prevPos = { ...kart.pos };
      kart.prevHeading = kart.heading;
    }
    // Summing 1/60 steps leaves tiny rounding errors, snap them away so that "Los" comes on time.
    if (Math.abs(this.time) < 1e-6) {
      this.time = 0;
    }
    if (playerInput.throttle > 0) {
      this.throttlePressedAt ??= this.time;
    } else {
      this.throttlePressedAt = null;
    }
    const value = Math.max(0, Math.ceil(-this.time - 1e-6));
    if (value < this.lastCountdownValue && value > 0) {
      this.emit({ type: 'countdown', value });
    }
    this.lastCountdownValue = value;
    if (this.time < 0) {
      return;
    }
    this.phase = 'racing';
    this.time = 0;
    this.emit({ type: 'countdown', value: 0 });
    for (const kart of this.karts) {
      let startBoost: boolean;
      if (kart.isPlayer && !this.autopilot.has(kart.id)) {
        const pressed = this.throttlePressedAt;
        startBoost = pressed !== null && pressed >= -BOOST.startWindow[0] - 1e-6 && pressed <= -BOOST.startWindow[1] + 1e-6;
      } else {
        startBoost = this.rng.next() < this.drivers.get(kart.id)!.skill * 0.7;
      }
      if (startBoost) {
        kart.applyBoost(BOOST.startDuration, BOOST.startFactor, 'start', this.emit);
      }
    }
  }

  private inputFor(kart: Kart, playerInput: DriverInput, dt: number): DriverInput {
    const human = kart.isPlayer && !kart.finished && !this.autopilot.has(kart.id);
    return human ? playerInput : this.drivers.get(kart.id)!.decide(kart, this, dt);
  }

  /** AI karts close to the player get a little help or a little brake, so the field stays together. */
  private updateSpeedFactors(): void {
    const player = this.player;
    for (const kart of this.karts) {
      const base = this.baseSpeed.get(kart.id)!;
      if (kart.isPlayer || !player || player.finished) {
        kart.speedFactor = base;
        continue;
      }
      const gap = this.progressOf(kart) - this.progressOf(player);
      let factor = 1;
      if (gap > 60) {
        factor = Math.max(0.9, 1 - (gap - 60) / 1500);
      } else if (gap < -60) {
        factor = Math.min(1.08, 1 + (-gap - 60) / 1200);
      }
      kart.speedFactor = base * factor;
    }
  }

  private updateItems(kart: Kart, input: DriverInput, dt: number): void {
    if (kart.rouletteTimer > 0) {
      kart.rouletteTimer = Math.max(0, kart.rouletteTimer - dt);
      const item = kart.rouletteTimer === 0 ? kart.pendingItems.shift() : undefined;
      if (item) {
        kart.items.push(item);
        this.emit({ type: 'itemReady', kartId: kart.id, item });
        if (kart.pendingItems.length > 0) {
          kart.rouletteTimer = this.rouletteSeconds;
        }
      }
    }
    const pressed = input.useItem && !kart.useHeld;
    kart.useHeld = input.useItem;
    const item = kart.item;
    if (pressed && item !== null && !kart.spinning && !kart.finished) {
      kart.items.shift();
      kart.itemsFired++;
      this.useItem(kart, item);
    }
  }

  private get rouletteSeconds(): number {
    return this.ultra ? ULTRA.rouletteSeconds : ITEMS.rouletteSeconds;
  }

  /** Free item slots of a kart. */
  freeSlots(kart: Kart): number {
    return Math.max(0, this.itemSlots - kart.items.length - kart.pendingItems.length);
  }

  /** Rolls up to `count` items for the free slots of `kart`, they arrive through the roulette. */
  private grantItems(kart: Kart, count: number): void {
    const granted = Math.min(count, this.freeSlots(kart));
    for (let i = 0; i < granted; i++) {
      kart.pendingItems.push(rollItem(this.rng, kart.place, this.karts.length, this.itemMode));
    }
    if (granted > 0 && kart.rouletteTimer === 0) {
      kart.rouletteTimer = this.rouletteSeconds;
    }
  }

  /** In the ultra mode every duck still racing gets a free item now and then. */
  private updateGifts(dt: number): void {
    if (!this.ultra) {
      return;
    }
    this.giftTimer -= dt;
    if (this.giftTimer > 0) {
      return;
    }
    this.giftTimer += ULTRA.giftSeconds;
    for (const kart of this.karts) {
      if (!kart.finished) {
        this.grantItems(kart, 1);
      }
    }
  }

  /** Fires an item for `kart`. Public so that tests can trigger every item directly. */
  useItem(kart: Kart, item: ItemType): void {
    this.emit({ type: 'itemUse', kartId: kart.id, item, pos: { ...kart.pos } });
    const forward = fromAngle(kart.heading);
    switch (item) {
      case 'boost':
        kart.applyBoost(BOOST.itemDuration, BOOST.itemFactor, 'item', this.emit);
        break;
      case 'tailwind':
        kart.tailwindTimer = ITEMS.tailwindSeconds;
        kart.applyBoost(ITEMS.tailwindSeconds, ITEMS.tailwindFactor, 'tailwind', this.emit);
        break;
      case 'shield':
        kart.shieldTimer = ITEMS.shieldSeconds;
        break;
      case 'balloon':
      case 'pike': {
        const pos = {
          x: kart.pos.x + forward.x * (KART.radius + 1.6),
          y: kart.pos.y + forward.y * (KART.radius + 1.6),
        };
        const balloon = item === 'balloon';
        if (this.projectiles.length >= ITEMS.maxProjectiles) {
          const oldest = this.projectiles.shift()!;
          this.emit({ type: 'projectileGone', projectileId: oldest.id, kind: oldest.kind, pos: { ...oldest.pos }, splashed: false });
        }
        this.projectiles.push({
          id: this.nextEntityId++,
          kind: item,
          ownerId: kart.id,
          pos,
          prevPos: { ...pos },
          heading: kart.heading,
          speed: Math.max(balloon ? ITEMS.balloonSpeed : ITEMS.pikeSpeed, kart.speed + 12),
          age: 0,
          life: balloon ? ITEMS.balloonLife : ITEMS.pikeLife,
          bounces: 0,
          targetId: balloon ? null : this.kartAhead(kart)?.id ?? null,
        });
        break;
      }
      case 'duckweed':
        if (this.hazards.length >= ITEMS.maxHazards) {
          const oldest = this.hazards.shift()!;
          this.emit({ type: 'hazardGone', hazardId: oldest.id, pos: { ...oldest.pos } });
        }
        this.hazards.push({
          id: this.nextEntityId++,
          kind: 'duckweed',
          ownerId: kart.id,
          pos: {
            x: kart.pos.x - forward.x * (KART.radius + ITEMS.duckweedRadius + 0.6),
            y: kart.pos.y - forward.y * (KART.radius + ITEMS.duckweedRadius + 0.6),
          },
          age: 0,
          life: this.ultra ? ULTRA.duckweedLife : ITEMS.duckweedLife,
        });
        break;
      case 'quack': {
        const radiusSq = ITEMS.quackRadius * ITEMS.quackRadius;
        for (const other of this.karts) {
          if (other.id !== kart.id && distanceSq(other.pos, kart.pos) <= radiusSq) {
            this.hitKart(other, 'quack', kart.id, ITEMS.spinSeconds);
          }
        }
        break;
      }
    }
  }

  /** The kart one place ahead, or null for the leader. */
  kartAhead(kart: Kart): Kart | null {
    const order = this.standings().filter((k) => !k.finished || k.id === kart.id);
    const index = order.findIndex((k) => k.id === kart.id);
    return index > 0 ? order[index - 1]! : null;
  }

  private hitKart(target: Kart, cause: HitCause, byKartId: number | null, spinSeconds: number): void {
    const result = this.ultra ? target.hit(spinSeconds * ULTRA.spinFactor, ULTRA.recoverSeconds) : target.hit(spinSeconds);
    if (result === 'spun') {
      this.emit({ type: 'hit', kartId: target.id, byKartId, cause, pos: { ...target.pos } });
    } else if (result === 'blocked') {
      this.emit({ type: 'blocked', kartId: target.id, pos: { ...target.pos } });
    }
  }

  private collideKarts(dt: number): void {
    const minDist = KART.radius * 2;
    for (let i = 0; i < this.karts.length; i++) {
      for (let j = i + 1; j < this.karts.length; j++) {
        const a = this.karts[i]!;
        const b = this.karts[j]!;
        const dSq = distanceSq(a.pos, b.pos);
        const pair = `${a.id}:${b.id}`;
        if (dSq >= minDist * minDist || dSq < 1e-9) {
          if (dSq > (minDist + 0.5) * (minDist + 0.5)) {
            this.ramContacts.delete(pair);
          }
          continue;
        }
        const d = Math.sqrt(dSq);
        const n = { x: (b.pos.x - a.pos.x) / d, y: (b.pos.y - a.pos.y) / d };
        const push = (minDist - d) / 2;
        a.pos = { x: a.pos.x - n.x * push, y: a.pos.y - n.y * push };
        b.pos = { x: b.pos.x + n.x * push, y: b.pos.y + n.y * push };

        const va = fromAngle(a.heading);
        const vb = fromAngle(b.heading);
        const closing = dot(va, n) * a.speed - dot(vb, n) * b.speed;
        const rammer = a.tailwindTimer > 0 && b.tailwindTimer === 0 ? a : b.tailwindTimer > 0 && a.tailwindTimer === 0 ? b : null;
        if (rammer) {
          if (!this.ramContacts.has(pair)) {
            this.ramContacts.add(pair);
            this.hitKart(rammer === a ? b : a, 'tailwind', rammer.id, ITEMS.lightSpinSeconds);
          }
        } else if (closing > 3 && a.bumpCooldown === 0 && b.bumpCooldown === 0) {
          a.speed *= KART.bumpSpeedFactor;
          b.speed *= KART.bumpSpeedFactor;
          a.bumpCooldown = 0.35;
          b.bumpCooldown = 0.35;
          this.emit({ type: 'bump', a: a.id, b: b.id, pos: { x: (a.pos.x + b.pos.x) / 2, y: (a.pos.y + b.pos.y) / 2 } });
        }
        a.collideWithBarrier(this.track, this.emit, dt);
        b.collideWithBarrier(this.track, this.emit, dt);
      }
    }
  }

  private updateLap(kart: Kart, previousS: number, dt: number): void {
    const half = this.track.length / 2;
    const ds = kart.s - previousS;
    if (ds < -half) {
      kart.lap++;
      if (kart.lap > kart.maxLap) {
        kart.maxLap = kart.lap;
        // When during this step the line was crossed: the share of the distance driven before the line.
        const before = this.track.length - previousS;
        const travelled = before + kart.s;
        const crossTime = this.time - dt * (travelled > 0 ? 1 - before / travelled : 0);
        if (kart.lap > 1 && !kart.finished) {
          const lapTime = crossTime - kart.lapStartTime;
          kart.lapTimes.push(lapTime);
          kart.lapStartTime = crossTime;
          if (kart.lap <= this.laps) {
            this.emit({ type: 'lap', kartId: kart.id, lap: kart.lap, lapTime });
          }
        }
        if (kart.lap > this.laps && !kart.finished && this.phase === 'racing') {
          this.finishers.push({ kart, time: crossTime });
        }
      }
    } else if (ds > half) {
      kart.lap--;
    }
  }

  /** Hands out the places of everyone who crossed the line in this step, in the order they crossed it. */
  private awardFinishes(): void {
    this.finishers.sort((a, b) => a.time - b.time);
    for (const { kart, time } of this.finishers) {
      this.finish(kart, time);
    }
    this.finishers = [];
  }

  private finish(kart: Kart, time: number): void {
    this.finishCount++;
    kart.finished = true;
    kart.place = this.finishCount;
    kart.finishTime = time;
    kart.items = [];
    kart.pendingItems = [];
    kart.rouletteTimer = 0;
    this.emit({ type: 'finish', kartId: kart.id, place: kart.place, time });
    if (kart.isPlayer) {
      this.playerFinishTime = time;
    }
  }

  private updatePlaces(): void {
    this.standings().forEach((kart, index) => {
      if (!kart.finished) {
        kart.place = index + 1;
      }
    });
  }

  private checkRaceOver(): void {
    if (this.phase !== 'racing') {
      return;
    }
    const everyone = this.karts.every((k) => k.finished);
    const graceOver = this.playerFinishTime !== null && this.time - this.playerFinishTime > FINISH_GRACE_SECONDS;
    if (!everyone && !graceOver) {
      return;
    }
    // Whoever is still out there is ranked by distance, without a finish time.
    for (const kart of this.standings()) {
      if (!kart.finished) {
        this.finishCount++;
        kart.finished = true;
        kart.place = this.finishCount;
        kart.finishTime = null;
      }
    }
    this.phase = 'finished';
    this.emit({ type: 'raceOver' });
  }

  private updateEggs(dt: number): void {
    const radiusSq = ITEMS.eggPickupRadius * ITEMS.eggPickupRadius;
    for (const egg of this.eggs) {
      if (egg.respawn > 0) {
        egg.respawn = Math.max(0, egg.respawn - dt);
        continue;
      }
      for (const kart of this.karts) {
        if (kart.finished || distanceSq(kart.pos, egg.pos) > radiusSq) {
          continue;
        }
        egg.respawn = this.ultra ? ULTRA.eggRespawnSeconds : ITEMS.eggRespawnSeconds;
        this.emit({ type: 'eggBreak', eggIndex: egg.index, kartId: kart.id, pos: { ...egg.pos } });
        // A kart with full slots still breaks the egg, it just gets nothing out of it.
        this.grantItems(kart, this.ultra ? ULTRA.itemsPerEgg : 1);
        break;
      }
    }
  }

  private updateBoostPads(): void {
    for (const kart of this.karts) {
      if (kart.padCooldown > 0 || kart.spinning) {
        continue;
      }
      for (const pad of this.boostPads) {
        if (Math.abs(this.track.deltaS(pad.s, kart.s)) < 4 && Math.abs(kart.lateral - pad.lateral) < 3.5) {
          kart.padCooldown = BOOST.padCooldown;
          kart.applyBoost(BOOST.padDuration, BOOST.padFactor, 'pad', this.emit);
          break;
        }
      }
    }
  }

  private updateProjectiles(dt: number): void {
    const survivors: Projectile[] = [];
    for (const p of this.projectiles) {
      p.prevPos = { ...p.pos };
      p.age += dt;
      if (p.kind === 'pike') {
        this.steerPike(p, dt);
      }
      const dir = fromAngle(p.heading);
      p.pos = { x: p.pos.x + dir.x * p.speed * dt, y: p.pos.y + dir.y * p.speed * dt };

      const radius = p.kind === 'balloon' ? ITEMS.balloonRadius : ITEMS.pikeRadius;
      let alive = this.bounceProjectile(p, radius);
      let splashed = !alive;
      if (alive) {
        const hitDist = KART.radius + radius;
        for (const kart of this.karts) {
          if (kart.finished || (kart.id === p.ownerId && p.age < ITEMS.ownerGrace)) {
            continue;
          }
          if (distanceSq(kart.pos, p.pos) <= hitDist * hitDist) {
            this.hitKart(kart, p.kind, p.ownerId, ITEMS.spinSeconds);
            alive = false;
            splashed = true;
            break;
          }
        }
      }
      if (alive && p.age >= p.life) {
        alive = false;
      }
      if (alive) {
        survivors.push(p);
      } else {
        this.emit({ type: 'projectileGone', projectileId: p.id, kind: p.kind, pos: { ...p.pos }, splashed });
      }
    }
    this.projectiles = survivors;
  }

  /** Keeps a projectile inside the barriers. Returns false when it is used up. */
  private bounceProjectile(p: Projectile, radius: number): boolean {
    const projection = this.track.project(p.pos);
    const limit = this.track.wallDistance - radius;
    if (Math.abs(projection.lateral) <= limit) {
      return true;
    }
    const side = Math.sign(projection.lateral);
    const normal = this.track.normalAt(projection.s);
    const excess = Math.abs(projection.lateral) - limit;
    p.pos = { x: p.pos.x - normal.x * excess * side, y: p.pos.y - normal.y * excess * side };
    if (p.kind === 'pike') {
      // The pike follows the track, it slides along the barrier.
      p.heading = this.track.headingAt(projection.s);
      return true;
    }
    if (p.bounces >= ITEMS.balloonBounces) {
      return false;
    }
    p.bounces++;
    const tangentHeading = this.track.headingAt(projection.s);
    p.heading = wrapAngle(2 * tangentHeading - p.heading);
    return true;
  }

  private steerPike(p: Projectile, dt: number): void {
    const target = this.karts.find((k) => k.id === p.targetId && !k.finished);
    const projection = this.track.project(p.pos);
    let aim: Vec2;
    if (target && distanceSq(target.pos, p.pos) < 45 * 45) {
      aim = target.pos;
    } else {
      const lateral = target ? clamp(target.lateral, -6, 6) : projection.lateral * 0.5;
      aim = this.track.toWorld(projection.s + 14, lateral);
    }
    const desired = angleOf(sub(aim, p.pos));
    const turn = clamp(angleDiff(p.heading, desired), -ITEMS.pikeTurnRate * dt, ITEMS.pikeTurnRate * dt);
    p.heading = wrapAngle(p.heading + turn);
  }

  private updateHazards(dt: number): void {
    const hitDist = KART.radius + ITEMS.duckweedRadius;
    const survivors: Hazard[] = [];
    for (const hazard of this.hazards) {
      hazard.age += dt;
      let alive = hazard.age < hazard.life;
      if (alive) {
        for (const kart of this.karts) {
          if (kart.id === hazard.ownerId && hazard.age < ITEMS.ownerGrace * 2) {
            continue;
          }
          // A spinning or recovering duck cannot be hit, it drives through and leaves the patch for the next one.
          if (kart.recoverTimer > 0 || kart.spinning || kart.finished) {
            continue;
          }
          if (distanceSq(kart.pos, hazard.pos) <= hitDist * hitDist) {
            this.hitKart(kart, 'duckweed', hazard.ownerId, ITEMS.lightSpinSeconds);
            alive = false;
            break;
          }
        }
      }
      if (alive) {
        survivors.push(hazard);
      } else {
        this.emit({ type: 'hazardGone', hazardId: hazard.id, pos: { ...hazard.pos } });
      }
    }
    this.hazards = survivors;
  }
}
