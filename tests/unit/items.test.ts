import { describe, expect, it } from 'vitest';
import { ITEM_ICONS, ITEM_TYPES, type ItemType, itemWeights, rollItem } from '../../src/core/items';
import { Rng } from '../../src/core/rng';

describe('item odds', () => {
  it('has an icon for every item type', () => {
    for (const type of ITEM_TYPES) {
      expect(ITEM_ICONS[type].length).toBeGreaterThan(0);
    }
  });

  it('never hands the strong catch up items to the leader', () => {
    const weights = itemWeights(0);
    expect(weights.tailwind ?? 0).toBe(0);
    expect(weights.quack ?? 0).toBe(0);
    expect(weights.pike ?? 0).toBe(0);
  });

  it('never hands defensive items to the last place', () => {
    const weights = itemWeights(1);
    expect(weights.shield ?? 0).toBe(0);
    expect(weights.duckweed ?? 0).toBe(0);
    expect(weights.tailwind ?? 0).toBeGreaterThan(0);
  });

  it('rolls only items that have a weight for the place', () => {
    const rng = new Rng(11);
    for (let i = 0; i < 500; i++) {
      const first = rollItem(rng, 1, 6);
      expect(itemWeights(0)[first]).toBeGreaterThan(0);
      const last = rollItem(rng, 6, 6);
      expect(itemWeights(1)[last]).toBeGreaterThan(0);
    }
  });

  it('matches the configured odds over many rolls', () => {
    const rng = new Rng(21);
    const counts = new Map<ItemType, number>();
    const rolls = 20000;
    for (let i = 0; i < rolls; i++) {
      const item = rollItem(rng, 6, 6);
      counts.set(item, (counts.get(item) ?? 0) + 1);
    }
    const weights = itemWeights(1);
    const total = Object.values(weights).reduce((a, b) => a + (b ?? 0), 0);
    for (const [item, weight] of Object.entries(weights) as [ItemType, number][]) {
      expect((counts.get(item) ?? 0) / rolls).toBeCloseTo(weight / total, 1);
    }
  });

  it('treats a single racer as the leader', () => {
    const rng = new Rng(2);
    for (let i = 0; i < 100; i++) {
      expect(itemWeights(0)[rollItem(rng, 1, 1)]).toBeGreaterThan(0);
    }
  });

  it('gives every place plenty to throw in the ultra mode', () => {
    for (const fraction of [0, 0.5, 1]) {
      const weights = itemWeights(fraction, 'ultra');
      const total = Object.values(weights).reduce((a, b) => a + (b ?? 0), 0);
      const attack = (weights.balloon ?? 0) + (weights.pike ?? 0) + (weights.quack ?? 0);
      expect(attack / total).toBeGreaterThanOrEqual(0.5);
    }
    const rng = new Rng(4);
    for (let i = 0; i < 200; i++) {
      expect(itemWeights(0, 'ultra')[rollItem(rng, 1, 6, 'ultra')]).toBeGreaterThan(0);
    }
    expect(itemWeights(0.5)).toEqual(itemWeights(0.5, 'normal'));
  });
});
