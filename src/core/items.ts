import type { Vec2 } from './math';
import type { Rng } from './rng';

export type ItemType = 'boost' | 'balloon' | 'pike' | 'duckweed' | 'shield' | 'quack' | 'tailwind';

/** Normal hands out one item at a time, ultra floods the race with them. */
export type ItemMode = 'normal' | 'ultra';

export const ITEM_MODES: readonly ItemMode[] = ['normal', 'ultra'];

export const ITEM_TYPES: readonly ItemType[] = ['boost', 'balloon', 'pike', 'duckweed', 'shield', 'quack', 'tailwind'];

/** The icon of each item. Names and descriptions live with the other texts in `src/i18n/strings.ts`. */
export const ITEM_ICONS: Readonly<Record<ItemType, string>> = {
  boost: '🍞',
  balloon: '💧',
  pike: '🐟',
  duckweed: '🌿',
  shield: '🪶',
  quack: '📣',
  tailwind: '🌪️',
};

/**
 * Item odds by race position. Leaders get defensive items, the back of the
 * field gets the strong catch up items. `placeFraction` is 0 for the leader
 * and 1 for the last place. In the ultra mode everyone gets everything, with
 * a lot more to throw.
 */
export function itemWeights(placeFraction: number, mode: ItemMode = 'normal'): Partial<Record<ItemType, number>> {
  if (mode === 'ultra') {
    if (placeFraction < 0.2) {
      return { balloon: 30, duckweed: 20, pike: 15, shield: 15, boost: 10, quack: 10 };
    }
    if (placeFraction < 0.6) {
      return { balloon: 25, pike: 25, boost: 15, quack: 15, duckweed: 10, shield: 5, tailwind: 5 };
    }
    return { pike: 30, tailwind: 20, quack: 20, boost: 15, balloon: 15 };
  }
  if (placeFraction < 0.2) {
    return { duckweed: 40, balloon: 30, shield: 20, boost: 10 };
  }
  if (placeFraction < 0.6) {
    return { boost: 25, balloon: 25, pike: 20, duckweed: 15, shield: 15 };
  }
  return { boost: 30, pike: 25, tailwind: 20, quack: 15, balloon: 10 };
}

export function rollItem(rng: Rng, place: number, racerCount: number, mode: ItemMode = 'normal'): ItemType {
  const fraction = racerCount <= 1 ? 0 : (place - 1) / (racerCount - 1);
  return rng.weighted(itemWeights(fraction, mode));
}

export interface ItemEgg {
  index: number;
  pos: Vec2;
  s: number;
  /** Seconds until the egg is back, 0 while it can be picked up. */
  respawn: number;
}

export interface Projectile {
  id: number;
  kind: 'balloon' | 'pike';
  ownerId: number;
  pos: Vec2;
  prevPos: Vec2;
  heading: number;
  speed: number;
  age: number;
  life: number;
  bounces: number;
  targetId: number | null;
}

export interface Hazard {
  id: number;
  kind: 'duckweed';
  ownerId: number;
  pos: Vec2;
  age: number;
  life: number;
}
