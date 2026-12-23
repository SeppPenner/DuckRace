/** What a driver, human or AI, wants to do during one simulation step. */
export interface DriverInput {
  /** 1 accelerates, -1 brakes and then reverses, 0 coasts. */
  throttle: number;
  /** 1 steers right, -1 steers left. Positive steering increases the heading. */
  steer: number;
  /** Held to drift. */
  drift: boolean;
  /** Held to use the item, it fires on the step the button goes down. */
  useItem: boolean;
}

export const NO_INPUT: Readonly<DriverInput> = Object.freeze({ throttle: 0, steer: 0, drift: false, useItem: false });

export function input(partial: Partial<DriverInput> = {}): DriverInput {
  return { ...NO_INPUT, ...partial };
}
