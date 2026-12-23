import type { ItemType } from './items';
import type { Vec2 } from './math';

export type BoostSource = 'drift' | 'item' | 'pad' | 'start' | 'tailwind';
export type HitCause = 'balloon' | 'pike' | 'duckweed' | 'quack' | 'tailwind';

/**
 * Everything noteworthy that happens in the simulation. The renderer, the HUD
 * and the audio react to these, the simulation itself never reads them.
 */
export type RaceEvent =
  | { type: 'countdown'; value: number }
  | { type: 'hop'; kartId: number }
  | { type: 'driftStart'; kartId: number }
  | { type: 'driftTier'; kartId: number; tier: number }
  | { type: 'boost'; kartId: number; source: BoostSource }
  | { type: 'wallHit'; kartId: number; pos: Vec2; strength: number }
  | { type: 'bump'; a: number; b: number; pos: Vec2 }
  | { type: 'eggBreak'; eggIndex: number; kartId: number; pos: Vec2 }
  | { type: 'itemReady'; kartId: number; item: ItemType }
  | { type: 'itemUse'; kartId: number; item: ItemType; pos: Vec2 }
  | { type: 'hit'; kartId: number; byKartId: number | null; cause: HitCause; pos: Vec2 }
  | { type: 'blocked'; kartId: number; pos: Vec2 }
  | { type: 'projectileGone'; projectileId: number; kind: 'balloon' | 'pike'; pos: Vec2; splashed: boolean }
  | { type: 'hazardGone'; hazardId: number; pos: Vec2 }
  | { type: 'lap'; kartId: number; lap: number; lapTime: number }
  | { type: 'finish'; kartId: number; place: number; time: number }
  | { type: 'raceOver' };

export type EmitEvent = (event: RaceEvent) => void;
