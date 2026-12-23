import type { DriverInput } from '../core/input';

export const KEY_BINDINGS = {
  throttle: ['ArrowUp', 'KeyW'],
  brake: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  drift: ['Space', 'KeyK'],
  item: ['KeyE', 'ShiftLeft', 'ShiftRight', 'KeyL'],
} as const;

/** The part of a browser Gamepad the game reads, so that it can be tested without a browser. */
export interface GamepadSnapshot {
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}

export interface TouchState {
  left: boolean;
  right: boolean;
  brake: boolean;
  drift: boolean;
  item: boolean;
}

export const STICK_DEADZONE = 0.18;

function anyKey(keys: ReadonlySet<string>, codes: readonly string[]): boolean {
  return codes.some((code) => keys.has(code));
}

function button(pad: GamepadSnapshot, index: number): number {
  const b = pad.buttons[index];
  if (!b) {
    return 0;
  }
  return Math.max(b.value, b.pressed ? 1 : 0);
}

/** Applies a dead zone and rescales the rest of the stick range to 0..1. */
export function deadzone(value: number, zone = STICK_DEADZONE): number {
  const magnitude = Math.abs(value);
  if (magnitude < zone) {
    return 0;
  }
  return (Math.sign(value) * (magnitude - zone)) / (1 - zone);
}

/**
 * Merges keyboard, gamepads and touch buttons into one driver input. Gamepads
 * use the standard mapping: right trigger or A accelerates, left trigger or X
 * brakes, the left stick or the d-pad steers, the shoulder buttons drift and
 * B or Y fires the item.
 */
export function inputFrom(keys: ReadonlySet<string>, pads: readonly GamepadSnapshot[] = [], touch?: TouchState): DriverInput {
  let throttle = 0;
  let steer = 0;
  let drift = false;
  let useItem = false;

  if (anyKey(keys, KEY_BINDINGS.throttle)) {
    throttle += 1;
  }
  if (anyKey(keys, KEY_BINDINGS.brake)) {
    throttle -= 1;
  }
  if (anyKey(keys, KEY_BINDINGS.left)) {
    steer -= 1;
  }
  if (anyKey(keys, KEY_BINDINGS.right)) {
    steer += 1;
  }
  drift ||= anyKey(keys, KEY_BINDINGS.drift);
  useItem ||= anyKey(keys, KEY_BINDINGS.item);

  for (const pad of pads) {
    const gas = Math.max(button(pad, 7), button(pad, 0));
    const brake = Math.max(button(pad, 6), button(pad, 2));
    throttle += gas - brake;
    const stick = deadzone(pad.axes[0] ?? 0);
    const dpad = button(pad, 15) - button(pad, 14);
    steer += Math.abs(stick) > Math.abs(dpad) ? stick : dpad;
    drift ||= button(pad, 4) > 0.5 || button(pad, 5) > 0.5;
    useItem ||= button(pad, 1) > 0.5 || button(pad, 3) > 0.5;
  }

  if (touch) {
    // Touch play accelerates on its own, the brake button reverses.
    throttle += touch.brake ? -1 : 1;
    if (touch.left) {
      steer -= 1;
    }
    if (touch.right) {
      steer += 1;
    }
    drift ||= touch.drift;
    useItem ||= touch.item;
  }

  return {
    throttle: Math.max(-1, Math.min(1, throttle)),
    steer: Math.max(-1, Math.min(1, steer)),
    drift,
    useItem,
  };
}
