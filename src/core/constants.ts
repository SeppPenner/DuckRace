/** Fixed simulation step. The game loop always advances the race in steps of this size. */
export const PHYSICS_DT = 1 / 60;

/** Seconds from "3" to "Los". */
export const COUNTDOWN_SECONDS = 3;

export const KART = {
  radius: 1.3,
  maxSpeed: 34,
  reverseMaxSpeed: 10,
  acceleration: 24,
  brakeDeceleration: 48,
  coastDeceleration: 7,
  /** Deceleration towards the allowed top speed when a kart is faster than allowed. */
  overSpeedDeceleration: 22,
  turnRate: 2.3,
  /** Turn rate multiplier at top speed, karts steer a bit slower when fast. */
  highSpeedTurnFactor: 0.7,
  offroadMaxSpeedFactor: 0.5,
  offroadDeceleration: 40,
  wallSpeedFactor: 0.55,
  bumpSpeedFactor: 0.94,
} as const;

export const DRIFT = {
  minSpeed: 14,
  /** Seconds of charge needed for the blue, orange and purple mini turbo. */
  tierCharge: [0.8, 1.7, 2.8],
  boostDuration: [0.55, 0.95, 1.4],
  boostFactor: 1.32,
  turnMin: 0.25,
  turnMax: 1.4,
  /** How far the body rotates into the corner, visual and for the slide. */
  slipAngle: 0.4,
  /** How far the velocity lags behind the heading while drifting. */
  slideAngle: 0.18,
} as const;

export const BOOST = {
  itemDuration: 1.5,
  itemFactor: 1.45,
  padDuration: 1.0,
  padFactor: 1.4,
  padCooldown: 0.6,
  startDuration: 1.3,
  startFactor: 1.4,
  /** Speed added immediately when a boost starts. */
  kick: 6,
  /** Pressing the throttle inside this window before "Los" gives a start boost. */
  startWindow: [1.1, 0.35],
} as const;

export const ITEMS = {
  /** Items a duck can hold at once: the one it fires next and one in reserve. */
  itemSlots: 2,
  rouletteSeconds: 1.1,
  eggRespawnSeconds: 2.5,
  eggPickupRadius: 2.4,
  eggLaterals: [-6, -2, 2, 6],
  spinSeconds: 1.25,
  lightSpinSeconds: 0.9,
  hitSpeedFactor: 0.3,
  shieldSeconds: 8,
  tailwindSeconds: 3.2,
  tailwindFactor: 1.5,
  balloonSpeed: 44,
  balloonLife: 4,
  balloonRadius: 1.1,
  balloonBounces: 2,
  pikeSpeed: 46,
  pikeLife: 9,
  pikeRadius: 1.2,
  pikeTurnRate: 4.5,
  duckweedLife: 30,
  duckweedRadius: 2.2,
  quackRadius: 16,
  /** A thrower cannot hit itself with its own projectile for this long. */
  ownerGrace: 0.35,
  /** At most this many projectiles and duckweed patches at once, the oldest one goes first. */
  maxProjectiles: 40,
  maxHazards: 30,
} as const;

/** The ultra item mode: items rain down, every duck holds several of them and fires away. */
export const ULTRA = {
  itemSlots: 3,
  /** Each egg fills this many slots. */
  itemsPerEgg: 2,
  rouletteSeconds: 0.4,
  eggRespawnSeconds: 0.6,
  /** Every duck gets a free item this often. */
  giftSeconds: 2.5,
  /** Spin outs are shorter, there are so many more of them. */
  spinFactor: 0.7,
  /** After a spin out a duck cannot be hit again for this long, so it is not hit in a chain. */
  recoverSeconds: 1.2,
  duckweedLife: 12,
  /** The AI fires its items after this many seconds, and waits only this share of its normal patience. */
  aiItemDelay: [0.1, 0.45],
  aiPatience: 0.35,
} as const;

/** After the player finished, the race ends when everyone is through or after this many seconds. */
export const FINISH_GRACE_SECONDS = 20;
