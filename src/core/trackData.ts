import type { TrackDefinition } from './track';

/** Laps per race. */
export const RACE_LAPS = 3;

export const POND_PARK: TrackDefinition = {
  id: 'pond-park',
  name: 'Ententeich-Park',
  points: [
    [-54, 135],
    [36, 137],
    [108, 130],
    [162, 99],
    [184, 45],
    [171, -4],
    [135, -40],
    [135, -90],
    [166, -135],
    [158, -184],
    [108, -202],
    [68, -171],
    [32, -112],
    [-18, -68],
    [-68, -76],
    [-99, -126],
    [-148, -148],
    [-194, -112],
    [-198, -54],
    [-169, -9],
    [-180, 45],
    [-171, 104],
    [-126, 133],
  ],
  roadWidth: 18,
  shoulder: 7,
  itemRows: [0.17, 0.46, 0.74],
  boostPads: [
    { at: 0.07, lateral: 0 },
    { at: 0.36, lateral: -3 },
    { at: 0.62, lateral: 3 },
    { at: 0.9, lateral: 0 },
  ],
  ponds: [
    { center: [30, -100], radiusX: 72, radiusZ: 58 },
    { center: [-10, 55], radiusX: 52, radiusZ: 30 },
  ],
};

export const TRACKS: TrackDefinition[] = [POND_PARK];
