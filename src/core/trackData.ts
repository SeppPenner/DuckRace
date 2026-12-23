import type { TrackDefinition } from './track';

/** Laps per race. */
export const RACE_LAPS = 3;

export const POND_PARK: TrackDefinition = {
  id: 'pond-park',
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
  ultraItemRows: [0.29, 0.59, 0.86],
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

export const MILL_SUNSET: TrackDefinition = {
  id: 'mill-sunset',
  points: [
    [-150, 70],
    [-50, 78],
    [40, 70],
    [110, 40],
    [150, -15],
    [150, -80],
    [110, -125],
    [50, -120],
    [15, -80],
    [-25, -45],
    [-75, -60],
    [-110, -110],
    [-170, -125],
    [-215, -80],
    [-220, -10],
    [-200, 45],
  ],
  roadWidth: 18,
  shoulder: 7,
  itemRows: [0.2, 0.5, 0.78],
  ultraItemRows: [0.33, 0.64, 0.93],
  boostPads: [
    { at: 0.08, lateral: 0 },
    { at: 0.42, lateral: 0 },
    { at: 0.86, lateral: -3 },
  ],
  ponds: [{ center: [-60, 12], radiusX: 58, radiusZ: 28 }],
};

export const TRACKS: TrackDefinition[] = [POND_PARK, MILL_SUNSET];
