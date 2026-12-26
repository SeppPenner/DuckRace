/** Whole hundredths of a second, cut off and not rounded. */
function toCentis(seconds: number): number {
  return Math.floor(seconds * 100 + 1e-6);
}

/** Race time as m:ss.cc, or a placeholder when there is no time. */
export function formatTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '-:--.--';
  }
  const totalCentis = toCentis(seconds);
  const minutes = Math.floor(totalCentis / 6000);
  const secs = Math.floor((totalCentis % 6000) / 100);
  const centis = totalCentis % 100;
  return `${minutes}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

/** Gap to the winner, for example "+1.24". It is the difference of the two times as `formatTime` shows them. */
export function formatGap(seconds: number | null, winner: number | null): string {
  if (seconds === null || winner === null) {
    return '';
  }
  const gap = toCentis(seconds) - toCentis(winner);
  return gap <= 0 ? '' : `+${(gap / 100).toFixed(2)}`;
}

/** Simulation speed (units per second, one unit is a metre) in km/h. */
export function speedKmh(speed: number): number {
  return Math.round(Math.abs(speed) * 3.6);
}

/** CSS class for a podium place. */
export function placeClass(place: number): string {
  return place === 1 ? 'gold' : place === 2 ? 'silver' : place === 3 ? 'bronze' : 'plain';
}

/** Hex colour for CSS from 0xRRGGBB. */
export function cssColor(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}
