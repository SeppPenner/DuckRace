import { describe, expect, it } from 'vitest';
import { cssColor, formatGap, formatTime, placeClass, speedKmh } from '../../src/ui/format';

describe('formatTime', () => {
  it('formats minutes, seconds and hundredths', () => {
    expect(formatTime(0)).toBe('0:00.00');
    expect(formatTime(83.456)).toBe('1:23.45');
    expect(formatTime(59.999)).toBe('0:59.99');
    expect(formatTime(600)).toBe('10:00.00');
  });

  it('shows a placeholder without a valid time', () => {
    expect(formatTime(null)).toBe('-:--.--');
    expect(formatTime(undefined)).toBe('-:--.--');
    expect(formatTime(-1)).toBe('-:--.--');
    expect(formatTime(Number.NaN)).toBe('-:--.--');
  });
});

describe('formatGap', () => {
  it('shows the gap to the winner', () => {
    expect(formatGap(101.5, 100)).toBe('+1.50');
    expect(formatGap(100, 100)).toBe('');
    // Matches the difference of the times on display, 1:41.45 and 1:40.45.
    expect(formatGap(101.459, 100.451)).toBe('+1.00');
    expect(formatGap(101.451, 100.459)).toBe('+1.00');
    expect(formatGap(100.0045, 100)).toBe('');
    expect(formatGap(null, 100)).toBe('');
    expect(formatGap(100, null)).toBe('');
  });
});

describe('small helpers', () => {
  it('labels places', () => {
    expect(placeClass(1)).toBe('gold');
    expect(placeClass(2)).toBe('silver');
    expect(placeClass(3)).toBe('bronze');
    expect(placeClass(4)).toBe('plain');
  });

  it('converts speed and colours', () => {
    expect(speedKmh(10)).toBe(36);
    expect(speedKmh(-10)).toBe(36);
    expect(cssColor(0x00ff00)).toBe('#00ff00');
    expect(cssColor(0xffd23f)).toBe('#ffd23f');
  });
});
