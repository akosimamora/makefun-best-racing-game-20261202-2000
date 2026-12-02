// AI rivals: each one chases a point ahead on the racing line, braking for
// corners by the curvature it can see coming. Rivals differ in pace and in
// how far they cut to the inside of a corner, so the field stays close but
// never drives in a single file. A tiny per-lap wobble keeps them human.
import { CAR, TRACK_HALF_WIDTH } from './config.js';
import { lateralOffset, sampleAt } from './track.js';

/**
 * Drive one AI car for a step. Returns { throttle, steer } in the same shape
 * stepCar takes. `clockMs` is the race clock, used to vary the line per lap.
 */
export function driveAi(car, track, clockMs) {
  const speed = Math.abs(car.speed);
  const lookAhead = 130 + speed * 0.55;
  const ahead = sampleAt(track, track.samples[car.trackIndex].dist + lookAhead);

  // Racing line: cut toward the inside of the corner ahead. The sharper the
  // corner, the further inside; on a straight the line is the centreline.
  const curveAhead = ahead.curve;
  const lineOffset = Math.max(-TRACK_HALF_WIDTH * 0.62,
    Math.min(TRACK_HALF_WIDTH * 0.62, -curveAhead * 26000));
  // A slow sinusoidal wobble, different per rival, so lines are not identical.
  const wobble = Math.sin(clockMs / 1700 + car.def.name.charCodeAt(0)) * 12;

  const nx = -Math.sin(ahead.angle);
  const ny = Math.cos(ahead.angle);
  const px = ahead.x + nx * (lineOffset + wobble);
  const py = ahead.y + ny * (lineOffset + wobble);

  const dx = px - car.x;
  const dy = py - car.y;
  const wantAngle = Math.atan2(dy, dx);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Target speed: full pace on straights, slower where the track bends ahead.
  // Look at the worst curvature in the next ~1.2 seconds of travel.
  let worstCurve = Math.abs(curveAhead);
  for (let d = 60; d <= 420; d += 60) {
    worstCurve = Math.max(worstCurve, Math.abs(sampleAt(track, track.samples[car.trackIndex].dist + d).curve));
  }
  const cornerSpeed = 620 / (1 + worstCurve * 5200);
  const target = Math.min(CAR.topSpeed * car.def.topSpeed, Math.max(190, cornerSpeed));

  let throttle = 1;
  if (speed > target) throttle = speed > target + 60 ? -1 : 0;
  // If the car is badly off line (spun out or pushed wide), reverse briefly.
  const off = lateralOffset(track, car.trackIndex, car.x, car.y);
  if (Math.abs(off) > TRACK_HALF_WIDTH + 90 && speed < 60) throttle = -1;

  return { throttle, steer };
}
