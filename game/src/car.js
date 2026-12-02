// Car physics: one arcade car. The car has a heading and a forward speed plus
// a small lateral (slide) velocity, so hard steering at speed makes it drift
// instead of gripping like it is on rails. Off the asphalt the top speed drops
// and the grip drops too, so leaving the track costs real time.
import { CAR, TRACK_HALF_WIDTH } from './config.js';
import { nearestSample } from './track.js';

export function createCar(def, x, y, angle) {
  return {
    def,
    x, y,
    angle,
    /** Forward speed along the heading, px/s. Negative means reversing. */
    speed: 0,
    /** Sideways slide velocity, px/s. */
    slide: 0,
    /** Nearest track sample index (updated every step; drives laps and position). */
    trackIndex: 0,
    /** Distance from the centreline, px. */
    trackDist: 0,
    offTrack: false,
    /** How hard the car is drifting right now, 0..1 (drives smoke and sound). */
    drift: 0,
    /** Lap bookkeeping, owned by race.js through these fields. */
    lap: 1,
    progress: 0,
    finished: false,
    finishMs: 0,
    lapStartMs: 0,
    lastLapMs: 0,
    bestLapMs: 0,
    totalMs: 0,
    /** Race clock snapshot used for final positions. */
    raceTimeMs: 0,
  };
}

/**
 * Advance one car one fixed step. `drive` is { throttle: -1..1, steer: -1..1 }
 * (steer: -1 left, 1 right). `dt` is the fixed step in seconds.
 */
export function stepCar(car, drive, dt, track) {
  const def = car.def;
  const top = CAR.topSpeed * def.topSpeed;
  const offTop = CAR.offTrackTopSpeed;
  const grip = car.offTrack ? CAR.grip * 0.45 : CAR.grip;

  // Steering: full lock only at low speed, less as the car goes faster.
  const steerAuthority = 1 / (1 + Math.abs(car.speed) / 380);
  const steer = drive.steer * CAR.steerRate * steerAuthority;
  car.angle += steer * dt * (car.speed >= 0 ? 1 : -1);

  // Throttle / brake / reverse.
  if (drive.throttle > 0) {
    car.speed += CAR.accel * def.accel * drive.throttle * dt;
  } else if (drive.throttle < 0) {
    if (car.speed > 30) car.speed -= CAR.brake * dt;
    else car.speed += CAR.accel * 0.5 * drive.throttle * dt; // reverse
  } else {
    car.speed -= Math.sign(car.speed) * 140 * dt; // coast drag
    if (Math.abs(car.speed) < 5) car.speed = 0;
  }
  const cap = car.offTrack ? offTop : top;
  if (car.speed > cap) car.speed = Math.max(cap, car.speed - 900 * dt);
  if (car.speed < -CAR.reverseTopSpeed) car.speed = -CAR.reverseTopSpeed;

  // Drift: steering hard at speed builds slide; grip bleeds it away.
  const targetSlide = steer * Math.abs(car.speed) * 0.55;
  car.slide += (targetSlide - car.slide) * Math.min(1, grip * dt);
  car.drift = Math.min(1, Math.abs(car.slide) / 170);

  // Move: forward along the heading plus the slide, sideways to it.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const nx = -fy;
  const ny = fx;
  car.x += (fx * car.speed + nx * car.slide) * dt;
  car.y += (fy * car.speed + ny * car.slide) * dt;

  // Keep the car inside the world; the map edge is a soft wall.
  car.x = Math.max(40, Math.min(track.world.width - 40, car.x));
  car.y = Math.max(40, Math.min(track.world.height - 40, car.y));

  // Where is the car relative to the track?
  const near = nearestSample(track, car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  car.trackDist = near.dist;
  car.offTrack = near.dist > TRACK_HALF_WIDTH;
}

/**
 * Push two overlapping cars apart (a nudge, not a crash): each takes half the
 * overlap along the line between their centres, and they trade a little speed.
 */
export function separateCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = CAR.length * 0.82;
  if (d >= min || d === 0) return;
  const push = (min - d) / 2;
  const ux = dx / d;
  const uy = dy / d;
  a.x -= ux * push;
  a.y -= uy * push;
  b.x += ux * push;
  b.y += uy * push;
  const avg = (a.speed + b.speed) / 2;
  a.speed = a.speed * 0.92 + avg * 0.08;
  b.speed = b.speed * 0.92 + avg * 0.08;
}
