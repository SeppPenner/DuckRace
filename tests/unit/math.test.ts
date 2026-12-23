import { describe, expect, it } from 'vitest';
import {
  TAU,
  add,
  angleDiff,
  angleOf,
  approach,
  clamp,
  cross,
  damp,
  distance,
  distanceSq,
  dot,
  fromAngle,
  length,
  lerp,
  lerpAngle,
  lerpVec,
  mod,
  normalize,
  perp,
  scale,
  smoothstep,
  sub,
  vec,
  wrapAngle,
} from '../../src/core/math';

describe('vector helpers', () => {
  it('adds, subtracts and scales', () => {
    expect(add(vec(1, 2), vec(3, 4))).toEqual({ x: 4, y: 6 });
    expect(sub(vec(1, 2), vec(3, 5))).toEqual({ x: -2, y: -3 });
    expect(scale(vec(1, -2), 3)).toEqual({ x: 3, y: -6 });
    expect(vec()).toEqual({ x: 0, y: 0 });
  });

  it('computes dot, cross, length and distances', () => {
    expect(dot(vec(1, 2), vec(3, 4))).toBe(11);
    expect(cross(vec(1, 0), vec(0, 1))).toBe(1);
    expect(length(vec(3, 4))).toBe(5);
    expect(distance(vec(1, 1), vec(4, 5))).toBe(5);
    expect(distanceSq(vec(1, 1), vec(4, 5))).toBe(25);
  });

  it('normalizes and keeps the zero vector at zero', () => {
    const n = normalize(vec(10, 0));
    expect(n).toEqual({ x: 1, y: 0 });
    expect(normalize(vec(0, 0))).toEqual({ x: 0, y: 0 });
  });

  it('converts between angles and directions', () => {
    const d = fromAngle(Math.PI / 2);
    expect(d.x).toBeCloseTo(0);
    expect(d.y).toBeCloseTo(1);
    expect(angleOf(vec(0, 1))).toBeCloseTo(Math.PI / 2);
  });

  it('rotates the perpendicular to the right hand side of the heading', () => {
    // Heading 0 drives along +x, the right hand side is +y (world +z).
    expect(perp(vec(1, 0))).toEqual({ x: -0, y: 1 });
  });

  it('interpolates numbers and vectors', () => {
    expect(lerp(2, 4, 0.5)).toBe(3);
    expect(lerpVec(vec(0, 0), vec(10, 20), 0.25)).toEqual({ x: 2.5, y: 5 });
  });
});

describe('scalar helpers', () => {
  it('clamps', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
  });

  it('wraps angles into (-PI, PI]', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(-3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(TAU + 0.5)).toBeCloseTo(0.5);
    expect(wrapAngle(-0.5)).toBeCloseTo(-0.5);
  });

  it('finds the shortest angle difference across the wrap', () => {
    expect(angleDiff(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2);
    expect(angleDiff(0.1, -0.1)).toBeCloseTo(-0.2);
    expect(lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5)).toBeCloseTo(Math.PI);
  });

  it('approaches a target without overshooting', () => {
    expect(approach(0, 10, 3)).toBe(3);
    expect(approach(9, 10, 3)).toBe(10);
    expect(approach(10, 0, 4)).toBe(6);
    expect(approach(1, 0, 4)).toBe(0);
  });

  it('damps independent of the frame rate', () => {
    const once = damp(5, 0.2);
    const twice = 1 - (1 - damp(5, 0.1)) ** 2;
    expect(once).toBeCloseTo(twice);
  });

  it('computes a positive modulo', () => {
    expect(mod(-1, 10)).toBe(9);
    expect(mod(11, 10)).toBe(1);
  });

  it('smoothsteps between the edges', () => {
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 2)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
  });
});
