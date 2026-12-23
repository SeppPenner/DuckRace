import * as THREE from 'three';

/** Colours and moods of a track. Only the renderer reads these. */
export interface TrackTheme {
  skyTop: number;
  skyHorizon: number;
  skyBottom: number;
  sunDirection: THREE.Vector3;
  sunColor: number;
  sunIntensity: number;
  /** Strength of the sun disc and its glow in the sky. */
  sunGlow: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  exposure: number;
  fogNear: number;
  fogFar: number;
  waterDeep: number;
  waterShallow: number;
  waterSky: number;
  grassA: number;
  grassB: number;
  hill: number;
  cloudColor: number;
  cloudEmissive: number;
  mountainColors: number[];
  bloomStrength: number;
  lanterns: boolean;
  fireflies: boolean;
  windmill: boolean;
}

export const DAY_THEME: TrackTheme = {
  skyTop: 0x2f7fd6,
  skyHorizon: 0xcfe8ff,
  skyBottom: 0x9cc7a0,
  sunDirection: new THREE.Vector3(-0.45, 0.85, 0.35).normalize(),
  sunColor: 0xfff1d6,
  sunIntensity: 2.7,
  sunGlow: 1,
  hemiSky: 0xcde8ff,
  hemiGround: 0x5b7a3a,
  hemiIntensity: 1.15,
  exposure: 1.05,
  fogNear: 300,
  fogFar: 1700,
  waterDeep: 0x0f5f85,
  waterShallow: 0x26a3c4,
  waterSky: 0x9fd6f2,
  grassA: 0x5fae3e,
  grassB: 0x87c34a,
  hill: 0xa7c25a,
  cloudColor: 0xffffff,
  cloudEmissive: 0xdde8f5,
  mountainColors: [0x6d9bc3, 0x7aa6c9, 0x86b2d0, 0x5f8fb8],
  bloomStrength: 0.45,
  lanterns: false,
  fireflies: false,
  windmill: false,
};

export const SUNSET_THEME: TrackTheme = {
  skyTop: 0x2b2a6b,
  skyHorizon: 0xff9a5c,
  skyBottom: 0x7a4a5a,
  sunDirection: new THREE.Vector3(0.75, 0.16, -0.64).normalize(),
  sunColor: 0xffa860,
  sunIntensity: 2.4,
  sunGlow: 1.6,
  hemiSky: 0xffb38a,
  hemiGround: 0x3a3050,
  hemiIntensity: 0.95,
  exposure: 1.0,
  fogNear: 220,
  fogFar: 1400,
  waterDeep: 0x2a2f6b,
  waterShallow: 0x7a5c9e,
  waterSky: 0xffb07a,
  grassA: 0x4f8f3a,
  grassB: 0x7aa646,
  hill: 0x9a9a4a,
  cloudColor: 0xffc4a8,
  cloudEmissive: 0xff8a6a,
  mountainColors: [0x5b4a7a, 0x6a5282, 0x7a5a88, 0x4d4270],
  bloomStrength: 0.7,
  lanterns: true,
  fireflies: true,
  windmill: true,
};

const THEMES: Record<string, TrackTheme> = {
  'pond-park': DAY_THEME,
  'mill-sunset': SUNSET_THEME,
};

export function themeFor(trackId: string): TrackTheme {
  return THEMES[trackId] ?? DAY_THEME;
}
