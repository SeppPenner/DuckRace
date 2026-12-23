import { describe, expect, it } from 'vitest';
import { type GamepadSnapshot, deadzone, inputFrom } from '../../src/game/inputMapping';

function pad(overrides: { axes?: number[]; pressed?: Record<number, number> } = {}): GamepadSnapshot {
  const buttons = Array.from({ length: 17 }, (_, i) => {
    const value = overrides.pressed?.[i] ?? 0;
    return { pressed: value > 0.5, value };
  });
  return { axes: overrides.axes ?? [0, 0, 0, 0], buttons };
}

const keys = (...codes: string[]): Set<string> => new Set(codes);

describe('keyboard', () => {
  it('maps arrows and WASD', () => {
    expect(inputFrom(keys('ArrowUp'))).toEqual({ throttle: 1, steer: 0, drift: false, useItem: false });
    expect(inputFrom(keys('KeyS', 'KeyA'))).toEqual({ throttle: -1, steer: -1, drift: false, useItem: false });
    expect(inputFrom(keys('KeyD')).steer).toBe(1);
  });

  it('cancels opposite directions and clamps doubled keys', () => {
    expect(inputFrom(keys('ArrowLeft', 'ArrowRight')).steer).toBe(0);
    expect(inputFrom(keys('ArrowUp', 'ArrowDown')).throttle).toBe(0);
    expect(inputFrom(keys('ArrowUp', 'KeyW')).throttle).toBe(1);
  });

  it('maps drift and item buttons', () => {
    expect(inputFrom(keys('Space')).drift).toBe(true);
    expect(inputFrom(keys('ShiftLeft')).useItem).toBe(true);
    expect(inputFrom(keys('KeyE')).useItem).toBe(true);
    expect(inputFrom(keys()).useItem).toBe(false);
  });
});

describe('gamepad', () => {
  it('applies a dead zone to the stick', () => {
    expect(deadzone(0.1)).toBe(0);
    expect(deadzone(1)).toBe(1);
    expect(deadzone(-1)).toBe(-1);
    expect(deadzone(0.59)).toBeCloseTo(0.5);
    expect(inputFrom(keys(), [pad({ axes: [0.1, 0] })]).steer).toBe(0);
  });

  it('uses the triggers for throttle and brake', () => {
    expect(inputFrom(keys(), [pad({ pressed: { 7: 0.5 } })]).throttle).toBe(0.5);
    expect(inputFrom(keys(), [pad({ pressed: { 6: 1 } })]).throttle).toBe(-1);
    expect(inputFrom(keys(), [pad({ pressed: { 0: 1 } })]).throttle).toBe(1);
  });

  it('steers with the stick or the d-pad and maps the face buttons', () => {
    expect(inputFrom(keys(), [pad({ axes: [-1, 0] })]).steer).toBe(-1);
    expect(inputFrom(keys(), [pad({ pressed: { 15: 1 } })]).steer).toBe(1);
    const input = inputFrom(keys(), [pad({ pressed: { 5: 1, 1: 1 } })]);
    expect(input.drift).toBe(true);
    expect(input.useItem).toBe(true);
  });

  it('copes with pads that report fewer buttons', () => {
    const tiny: GamepadSnapshot = { axes: [], buttons: [{ pressed: true, value: 1 }] };
    expect(inputFrom(keys(), [tiny])).toEqual({ throttle: 1, steer: 0, drift: false, useItem: false });
  });

  it('combines keyboard and pad without exceeding the range', () => {
    const input = inputFrom(keys('ArrowRight', 'ArrowUp'), [pad({ axes: [1, 0], pressed: { 7: 1 } })]);
    expect(input.steer).toBe(1);
    expect(input.throttle).toBe(1);
  });
});

describe('touch', () => {
  it('accelerates automatically and brakes on request', () => {
    const base = { left: false, right: false, brake: false, drift: false, item: false };
    expect(inputFrom(keys(), [], base).throttle).toBe(1);
    expect(inputFrom(keys(), [], { ...base, brake: true }).throttle).toBe(-1);
    const input = inputFrom(keys(), [], { ...base, left: true, drift: true, item: true });
    expect(input).toEqual({ throttle: 1, steer: -1, drift: true, useItem: true });
    expect(inputFrom(keys(), [], { ...base, right: true }).steer).toBe(1);
  });
});
