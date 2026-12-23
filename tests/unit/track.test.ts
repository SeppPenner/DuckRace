import { describe, expect, it } from 'vitest';
import { ITEMS, KART } from '../../src/core/constants';
import { distance, dot, length } from '../../src/core/math';
import { Rng } from '../../src/core/rng';
import { Track, insidePond } from '../../src/core/track';
import { POND_PARK, TRACKS } from '../../src/core/trackData';
import { OVAL } from './helpers';

describe('Track geometry', () => {
  const track = new Track(OVAL);

  it('resamples the spline at an even spacing', () => {
    expect(track.length).toBeGreaterThan(700);
    expect(track.spacing).toBeGreaterThan(1.5);
    expect(track.spacing).toBeLessThan(2.5);
    for (let i = 1; i < track.samples.length; i++) {
      const a = track.samples[i - 1]!;
      const b = track.samples[i]!;
      expect(b.s - a.s).toBeCloseTo(track.spacing);
      expect(distance(a.pos, b.pos)).toBeLessThan(track.spacing * 1.05);
    }
  });

  it('passes through the first control point at the start line', () => {
    expect(track.pointAt(0).x).toBeCloseTo(0);
    expect(track.pointAt(0).y).toBeCloseTo(0);
    expect(track.headingAt(0)).toBeCloseTo(0, 1);
  });

  it('keeps tangents unit length and normals on the right hand side', () => {
    for (const sample of track.samples) {
      expect(length(sample.tangent)).toBeCloseTo(1);
      expect(dot(sample.tangent, sample.normal)).toBeCloseTo(0);
      // The right hand side is the tangent turned by +90 degrees.
      expect(sample.normal.x).toBeCloseTo(-sample.tangent.y);
      expect(sample.normal.y).toBeCloseTo(sample.tangent.x);
    }
    // The oval runs clockwise on screen, so its corners turn right.
    expect(track.curvatureAt(track.length * 0.25)).toBeGreaterThan(0);
  });

  it('round trips between track and world coordinates', () => {
    const rng = new Rng(3);
    for (let i = 0; i < 200; i++) {
      const s = rng.range(0, track.length);
      const lateral = rng.range(-track.wallDistance, track.wallDistance);
      const projection = track.project(track.toWorld(s, lateral));
      expect(Math.abs(track.deltaS(s, projection.s))).toBeLessThan(0.6);
      expect(projection.lateral).toBeCloseTo(lateral, 0);
    }
  });

  it('wraps arc lengths and computes the shortest signed distance', () => {
    expect(track.wrap(-1)).toBeCloseTo(track.length - 1);
    expect(track.wrap(track.length + 2)).toBeCloseTo(2);
    expect(track.deltaS(track.length - 5, 5)).toBeCloseTo(10);
    expect(track.deltaS(5, track.length - 5)).toBeCloseTo(-10);
    expect(track.deltaS(10, 30)).toBeCloseTo(20);
  });

  it('places the grid behind the start line, on the road, without overlaps', () => {
    const slots = Array.from({ length: 8 }, (_, i) => track.gridSlot(i));
    for (const slot of slots) {
      expect(track.deltaS(0, slot.s)).toBeLessThan(0);
      expect(Math.abs(track.project(slot.pos).lateral)).toBeLessThan(track.halfWidth);
    }
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        expect(distance(slots[i]!.pos, slots[j]!.pos)).toBeGreaterThan(KART.radius * 2);
      }
    }
  });

  it('tells road, grass and bridge apart', () => {
    const onStraight = track.toWorld(50, 0);
    expect(track.surfaceAt(onStraight, 0)).toBe('road');
    expect(track.surfaceAt(track.toWorld(50, track.halfWidth + 2), track.halfWidth + 2)).toBe('grass');
    expect(track.isWater({ x: 50, y: 80 })).toBe(true);
    expect(track.surfaceAt({ x: 50, y: 80 }, track.halfWidth + 2)).toBe('bridge');
  });

  it('needs at least four control points', () => {
    expect(() => new Track({ ...OVAL, points: [[0, 0], [1, 0], [1, 1]] })).toThrow();
  });
});

describe('insidePond', () => {
  const pond = { center: [10, 20] as [number, number], radiusX: 10, radiusZ: 5 };

  it('checks the ellipse with an optional margin', () => {
    expect(insidePond(pond, { x: 10, y: 20 })).toBe(true);
    expect(insidePond(pond, { x: 19, y: 20 })).toBe(true);
    expect(insidePond(pond, { x: 10, y: 26 })).toBe(false);
    expect(insidePond(pond, { x: 10, y: 26 }, 2)).toBe(true);
  });
});

describe.each(TRACKS.map((def) => [def.id, def] as const))('Track %s', (_name, def) => {
  const track = new Track(def);

  it('has no corner tighter than the barrier distance', () => {
    for (const sample of track.samples) {
      const radius = 1 / Math.max(1e-6, Math.abs(sample.curvature));
      expect(radius).toBeGreaterThan(track.wallDistance * 1.4);
    }
  });

  it('keeps distant parts of the track apart so they never share a barrier', () => {
    // Points far apart along the track must also be far apart in the world,
    // otherwise the closest centre line point could jump to another section.
    const step = 3;
    for (let i = 0; i < track.samples.length; i += step) {
      for (let j = i + step; j < track.samples.length; j += step) {
        const a = track.samples[i]!;
        const b = track.samples[j]!;
        if (Math.abs(track.deltaS(a.s, b.s)) < track.wallDistance * 4) {
          continue;
        }
        expect(distance(a.pos, b.pos)).toBeGreaterThan(track.wallDistance * 2 + 4);
      }
    }
  });

  it('puts the start, the eggs and the boost pads on dry road', () => {
    expect(track.isWater(track.pointAt(0))).toBe(false);
    for (const row of [...def.itemRows, ...(def.ultraItemRows ?? [])]) {
      expect(row).toBeGreaterThan(0);
      expect(row).toBeLessThan(1);
      for (const lateral of ITEMS.eggLaterals) {
        const egg = track.toWorld(row * track.length, lateral);
        expect(track.isWater(egg)).toBe(false);
        expect(Math.abs(lateral)).toBeLessThan(track.halfWidth);
      }
    }
    for (const pad of def.boostPads) {
      expect(Math.abs(pad.lateral)).toBeLessThan(track.halfWidth - 3);
      for (const ds of [-4, 0, 4]) {
        expect(track.isWater(track.toWorld(pad.at * track.length + ds, pad.lateral))).toBe(false);
      }
    }
  });

  it('spreads the ultra egg rows between the others, away from the pads and the grid', () => {
    const rows = def.ultraItemRows ?? [];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const s = row * track.length;
      for (const other of def.itemRows) {
        expect(Math.abs(track.deltaS(s, other * track.length))).toBeGreaterThan(60);
      }
      for (const pad of def.boostPads) {
        expect(Math.abs(track.deltaS(s, pad.at * track.length))).toBeGreaterThan(20);
      }
      // The grid stands up to about 30 m before the line.
      expect(Math.abs(track.deltaS(s, 0))).toBeGreaterThan(40);
    }
  });
});

describe('Ententeich-Park', () => {
  it('crosses the big pond on a bridge', () => {
    const track = new Track(POND_PARK);
    const bridge = track.samples.filter((s) => track.isWater(s.pos));
    expect(bridge.length).toBeGreaterThan(20);
    expect(track.length).toBeGreaterThan(1200);
    expect(track.length).toBeLessThan(1600);
  });
});
