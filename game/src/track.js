// Coastal Circuit: the track itself. A closed Catmull-Rom loop through control
// points gives a coastal circuit you can recognise at a glance: a long beach
// straight on the east side, a tight hairpin at the north end, S-curves across
// the middle, and a wooden bridge over the lagoon in the west. The loop is
// sampled into evenly spaced points; every other system (cars, AI, laps, the
// minimap) reads the track through those samples, never through the raw points.
import { TRACK_HALF_WIDTH, WORLD } from './config.js';

/**
 * Control points of the loop, in order of travel. The first point is the
 * start/finish line, on the beach straight, heading north.
 */
const CONTROL = [
  [2880, 1750], // start / finish, beach straight heading north
  [2920, 1300],
  [2900, 800],
  [2750, 480], // hairpin approach
  [2400, 300], // hairpin top
  [2050, 380], // hairpin exit
  [1750, 650],
  [1500, 520], // S-curve, left
  [1200, 750],
  [1050, 1150], // S-curve, right
  [850, 1450], // bridge approach
  [780, 1800], // bridge over the lagoon
  [1050, 2050],
  [1500, 2120], // southern sweep
  [2050, 2000],
  [2500, 1900],
  [2750, 1850],
];

/** Samples per control segment; 17 segments give 408 samples around the loop. */
const SUBDIVISIONS = 24;

/** The lagoon the bridge crosses, as an ellipse in world coordinates. */
export const LAGOON = { x: 860, y: 1640, rx: 280, ry: 320 };

/** The sea along the east edge: the coast line wobbles around this x. */
export const COAST_X = 3180;

/** One Catmull-Rom point between p1 and p2, with p0 and p3 as neighbours. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t
    + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
    + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t
    + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
    + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return [x, y];
}

function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Build the sampled track once; every lookup below reads this object. */
export function buildTrack() {
  const n = CONTROL.length;
  const raw = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let k = 0; k < SUBDIVISIONS; k += 1) raw.push(catmullRom(p0, p1, p2, p3, k / SUBDIVISIONS));
  }
  const count = raw.length;
  const samples = raw.map(([x, y], i) => {
    const next = raw[(i + 1) % count];
    const prev = raw[(i - 1 + count) % count];
    const angle = Math.atan2(next[1] - prev[1], next[0] - prev[0]);
    const inLagoon = ((x - LAGOON.x) / LAGOON.rx) ** 2 + ((y - LAGOON.y) / LAGOON.ry) ** 2 < 1;
    return { x, y, angle, dist: 0, curve: 0, bridge: inLagoon };
  });
  // Cumulative distance along the loop and smoothed curvature (turn rate).
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    const next = samples[(i + 1) % count];
    const s = samples[i];
    s.dist = total;
    total += Math.hypot(next.x - s.x, next.y - s.y);
  }
  for (let i = 0; i < count; i += 1) {
    const a0 = samples[(i - 4 + count) % count].angle;
    const a1 = samples[(i + 4) % count].angle;
    const seg = samples[(i + 4) % count].dist - samples[(i - 4 + count) % count].dist;
    samples[i].curve = angleDiff(a0, a1) / Math.max(1, Math.abs(seg) === 0 ? 1 : (seg < 0 ? seg + total : seg));
  }
  return { samples, count, length: total, halfWidth: TRACK_HALF_WIDTH, world: WORLD };
}

/** The sample at a distance `s` along the loop (wraps around the lap). */
export function sampleAt(track, s) {
  const d = ((s % track.length) + track.length) % track.length;
  let lo = 0;
  let hi = track.count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (track.samples[mid].dist <= d) lo = mid;
    else hi = mid - 1;
  }
  const a = track.samples[lo];
  const b = track.samples[(lo + 1) % track.count];
  const span = (b.dist - a.dist + track.length) % track.length || 1;
  const t = Math.min(1, Math.max(0, (d - a.dist + track.length) % track.length / span));
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle + angleDiff(a.angle, b.angle) * t,
    curve: a.curve,
    bridge: a.bridge,
    index: lo,
  };
}

/**
 * Nearest sample index to (x, y). `hint` is the last known index: the search
 * starts there and spirals out, which is fast for a car moving along the track
 * and still correct when the hint is stale (it falls back to a full scan).
 */
export function nearestSample(track, x, y, hint) {
  const { samples, count } = track;
  const dist2 = (i) => {
    const s = samples[i];
    const dx = s.x - x;
    const dy = s.y - y;
    return dx * dx + dy * dy;
  };
  if (Number.isInteger(hint)) {
    let best = hint;
    let bestD = dist2(hint);
    for (let r = 1; r <= 48; r += 1) {
      let improved = false;
      for (const i of [(hint + r) % count, (hint - r + count * 2) % count]) {
        const d = dist2(i);
        if (d < bestD) { bestD = d; best = i; improved = true; }
      }
      if (!improved && r > 8) break;
    }
    // If the closest point found is far away, the hint was wrong: scan all.
    if (bestD < (track.halfWidth + 240) ** 2) return { index: best, dist: Math.sqrt(bestD) };
  }
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < count; i += 1) {
    const d = dist2(i);
    if (d < bestD) { bestD = d; best = i; }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

/** Signed distance from the centreline: negative is left of travel, positive right. */
export function lateralOffset(track, sampleIndex, x, y) {
  const s = track.samples[sampleIndex];
  const dx = x - s.x;
  const dy = y - s.y;
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  return dx * nx + dy * ny;
}

/** True when (x, y) is on the asphalt (within the half-width of the centreline). */
export function isOnTrack(track, x, y, hint) {
  return nearestSample(track, x, y, hint).dist <= track.halfWidth;
}

/** The sample index of the start/finish line: sample 0, by construction. */
export const START_INDEX = 0;
