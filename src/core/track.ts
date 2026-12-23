import { type Vec2, add, angleOf, clamp, dot, lerp, mod, normalize, perp, scale, sub, wrapAngle } from './math';

export interface BoostPadDefinition {
  /** Position along the track as a fraction of the lap length, 0 is the start line. */
  at: number;
  /** Signed offset from the centre line, positive is to the right of the driving direction. */
  lateral: number;
}

export interface PondDefinition {
  center: [number, number];
  radiusX: number;
  radiusZ: number;
}

/** A track. Its display name lives with the other texts in `src/i18n/strings.ts`. */
export interface TrackDefinition {
  id: string;
  /** Closed loop of control points in driving order. The first point is the start line. */
  points: [number, number][];
  /** Width of the asphalt. */
  roadWidth: number;
  /** Grass strip between the road edge and the barrier on each side. */
  shoulder: number;
  /** Rows of item eggs, as fractions of the lap length. */
  itemRows: number[];
  /** Additional rows of eggs in the ultra item mode. */
  ultraItemRows?: number[];
  boostPads: BoostPadDefinition[];
  ponds: PondDefinition[];
}

export interface TrackSample {
  /** Arc length from the start line. */
  s: number;
  pos: Vec2;
  /** Unit vector in driving direction. */
  tangent: Vec2;
  /** Unit vector pointing to the right of the driving direction (see math.ts for the axes). */
  normal: Vec2;
  heading: number;
  /** Signed curvature in 1/units, positive when the track turns right. */
  curvature: number;
}

export interface TrackProjection {
  /** Arc length of the closest centre line point, in [0, length). */
  s: number;
  /** Signed distance from the centre line, positive to the right. */
  lateral: number;
  /** Index of the closest sample. */
  index: number;
}

export type Surface = 'road' | 'grass' | 'bridge';

/** True when `p` lies inside the pond ellipse grown by `margin`. */
export function insidePond(pond: PondDefinition, p: Vec2, margin = 0): boolean {
  const dx = (p.x - pond.center[0]) / (pond.radiusX + margin);
  const dy = (p.y - pond.center[1]) / (pond.radiusZ + margin);
  return dx * dx + dy * dy <= 1;
}

const SUBDIVISIONS = 24;
const SAMPLE_SPACING = 2;

function catmullRom(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number): number =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) };
}

/**
 * The race track: a closed Catmull-Rom spline through the control points,
 * resampled at an even spacing so that arc length lookups are cheap.
 */
export class Track {
  readonly definition: TrackDefinition;
  readonly samples: TrackSample[];
  readonly length: number;
  readonly spacing: number;
  readonly halfWidth: number;
  /** Distance from the centre line to the barrier. */
  readonly wallDistance: number;

  constructor(definition: TrackDefinition) {
    if (definition.points.length < 4) {
      throw new Error('A track needs at least four control points');
    }
    this.definition = definition;
    this.halfWidth = definition.roadWidth / 2;
    this.wallDistance = this.halfWidth + definition.shoulder;

    const control = definition.points.map(([x, y]) => ({ x, y }));
    const dense: Vec2[] = [];
    const n = control.length;
    for (let i = 0; i < n; i++) {
      const p0 = control[mod(i - 1, n)]!;
      const p1 = control[i]!;
      const p2 = control[(i + 1) % n]!;
      const p3 = control[(i + 2) % n]!;
      for (let j = 0; j < SUBDIVISIONS; j++) {
        dense.push(catmullRom(p0, p1, p2, p3, j / SUBDIVISIONS));
      }
    }

    // Cumulative arc length of the dense polyline, closed back to the first point.
    const cumulative: number[] = [0];
    let total = 0;
    for (let i = 0; i < dense.length; i++) {
      const a = dense[i]!;
      const b = dense[(i + 1) % dense.length]!;
      total += Math.hypot(b.x - a.x, b.y - a.y);
      cumulative.push(total);
    }

    const count = Math.max(16, Math.round(total / SAMPLE_SPACING));
    this.spacing = total / count;
    this.length = total;

    const positions: Vec2[] = [];
    let seg = 0;
    for (let k = 0; k < count; k++) {
      const target = k * this.spacing;
      while (cumulative[seg + 1]! < target) {
        seg++;
      }
      const segStart = cumulative[seg]!;
      const segLength = cumulative[seg + 1]! - segStart;
      const t = segLength > 0 ? (target - segStart) / segLength : 0;
      const a = dense[seg]!;
      const b = dense[(seg + 1) % dense.length]!;
      positions.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
    }

    const tangents = positions.map((_, k) => {
      const prev = positions[mod(k - 1, count)]!;
      const next = positions[(k + 1) % count]!;
      return normalize(sub(next, prev));
    });
    const headings = tangents.map((t) => angleOf(t));

    this.samples = positions.map((pos, k) => {
      const prevHeading = headings[mod(k - 2, count)]!;
      const nextHeading = headings[(k + 2) % count]!;
      const curvature = wrapAngle(nextHeading - prevHeading) / (4 * this.spacing);
      const tangent = tangents[k]!;
      return {
        s: k * this.spacing,
        pos,
        tangent,
        normal: perp(tangent),
        heading: headings[k]!,
        curvature,
      };
    });
  }

  /** Wraps any arc length into [0, length). */
  wrap(s: number): number {
    return mod(s, this.length);
  }

  /** Signed shortest distance along the track from `from` to `to`, in (-length/2, length/2]. */
  deltaS(from: number, to: number): number {
    let d = mod(to - from, this.length);
    if (d > this.length / 2) {
      d -= this.length;
    }
    return d;
  }

  private sampleBlend(s: number): { a: TrackSample; b: TrackSample; t: number } {
    const u = this.wrap(s) / this.spacing;
    const i = Math.floor(u);
    const count = this.samples.length;
    return { a: this.samples[i % count]!, b: this.samples[(i + 1) % count]!, t: u - i };
  }

  pointAt(s: number): Vec2 {
    const { a, b, t } = this.sampleBlend(s);
    return { x: lerp(a.pos.x, b.pos.x, t), y: lerp(a.pos.y, b.pos.y, t) };
  }

  tangentAt(s: number): Vec2 {
    const { a, b, t } = this.sampleBlend(s);
    return normalize({ x: lerp(a.tangent.x, b.tangent.x, t), y: lerp(a.tangent.y, b.tangent.y, t) });
  }

  normalAt(s: number): Vec2 {
    return perp(this.tangentAt(s));
  }

  headingAt(s: number): number {
    return angleOf(this.tangentAt(s));
  }

  curvatureAt(s: number): number {
    const { a, b, t } = this.sampleBlend(s);
    return lerp(a.curvature, b.curvature, t);
  }

  /** World position for a point given in track coordinates. */
  toWorld(s: number, lateral: number): Vec2 {
    return add(this.pointAt(s), scale(this.normalAt(s), lateral));
  }

  /** True when `p` is above water, which on the track means on the bridge. */
  isWater(p: Vec2): boolean {
    return this.definition.ponds.some((pond) => insidePond(pond, p));
  }

  /** What a kart at `p` drives on, given its distance from the centre line. */
  surfaceAt(p: Vec2, lateral: number): Surface {
    if (Math.abs(lateral) <= this.halfWidth) {
      return 'road';
    }
    return this.isWater(p) ? 'bridge' : 'grass';
  }

  /** Finds the closest centre line point to `p`. */
  project(p: Vec2): TrackProjection {
    const count = this.samples.length;
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < count; i++) {
      const q = this.samples[i]!.pos;
      const dx = p.x - q.x;
      const dy = p.y - q.y;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }

    // Refine on the neighbouring segment the point lies on.
    const sample = this.samples[best]!;
    const along = dot(sub(p, sample.pos), sample.tangent);
    const offset = clamp(along, -this.spacing, this.spacing);
    const s = this.wrap(sample.s + offset);
    const centre = this.pointAt(s);
    const lateral = dot(sub(p, centre), this.normalAt(s));
    return { s, lateral, index: best };
  }

  /** Grid slot positions behind the start line, front row first. */
  gridSlot(slot: number): { pos: Vec2; heading: number; s: number } {
    const row = Math.floor(slot / 2);
    const column = slot % 2;
    const s = this.wrap(-8 - row * 7 - column * 3.5);
    const lateral = (column === 0 ? 1 : -1) * this.halfWidth * 0.45;
    return { pos: this.toWorld(s, lateral), heading: this.headingAt(s), s };
  }
}
