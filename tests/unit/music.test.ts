import { describe, expect, it } from 'vitest';
import { BASS, CHORDS, MELODY, midiToFrequency } from '../../src/audio/music';

describe('music', () => {
  it('converts MIDI notes to frequencies', () => {
    expect(midiToFrequency(69)).toBeCloseTo(440);
    expect(midiToFrequency(81)).toBeCloseTo(880);
    expect(midiToFrequency(60)).toBeCloseTo(261.63, 1);
  });

  it('has one eighth per step for every bar of the progression', () => {
    expect(MELODY).toHaveLength(CHORDS.length * 8);
    expect(BASS).toHaveLength(8);
    for (const note of MELODY) {
      expect(note === 0 || (note >= 60 && note <= 96)).toBe(true);
    }
  });
});
