import type { Vec2 } from './math';
import type { Rng } from './rng';

export type ItemType = 'boost' | 'balloon' | 'pike' | 'duckweed' | 'shield' | 'quack' | 'tailwind';

export const ITEM_TYPES: readonly ItemType[] = ['boost', 'balloon', 'pike', 'duckweed', 'shield', 'quack', 'tailwind'];

export interface ItemInfo {
  name: string;
  icon: string;
  description: string;
}

export const ITEM_INFO: Readonly<Record<ItemType, ItemInfo>> = {
  boost: { name: 'Brotkrumen-Turbo', icon: '🍞', description: 'Kurzer, kräftiger Schub nach vorn.' },
  balloon: { name: 'Wasserbombe', icon: '💧', description: 'Fliegt geradeaus und prallt zweimal von der Bande ab.' },
  pike: { name: 'Hecht', icon: '🐟', description: 'Jagt die Ente direkt vor dir.' },
  duckweed: { name: 'Entengrütze', icon: '🌿', description: 'Bleibt hinter dir liegen und bringt Verfolger ins Schleudern.' },
  shield: { name: 'Federschild', icon: '🪶', description: 'Hält einen Treffer ab.' },
  quack: { name: 'Mega-Quak', icon: '📣', description: 'Eine Schallwelle wirft alle Enten in der Nähe aus der Bahn.' },
  tailwind: { name: 'Rückenwind', icon: '🌪️', description: 'Starker Schub, unverwundbar, rammt andere aus dem Weg.' },
};

/**
 * Item odds by race position. Leaders get defensive items, the back of the
 * field gets the strong catch up items. `placeFraction` is 0 for the leader
 * and 1 for the last place.
 */
export function itemWeights(placeFraction: number): Partial<Record<ItemType, number>> {
  if (placeFraction < 0.2) {
    return { duckweed: 40, balloon: 30, shield: 20, boost: 10 };
  }
  if (placeFraction < 0.6) {
    return { boost: 25, balloon: 25, pike: 20, duckweed: 15, shield: 15 };
  }
  return { boost: 30, pike: 25, tailwind: 20, quack: 15, balloon: 10 };
}

export function rollItem(rng: Rng, place: number, racerCount: number): ItemType {
  const fraction = racerCount <= 1 ? 0 : (place - 1) / (racerCount - 1);
  return rng.weighted(itemWeights(fraction));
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
