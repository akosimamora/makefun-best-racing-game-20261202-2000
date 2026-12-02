// Race state: the grid, the countdown, laps, positions and times. Laps are
// counted from distance travelled along the track (accumulated from the sample
// index each step), so the grid sitting just behind the start line, a spin, or
// a brief reverse never confuses the lap counter. Positions come from total
// distance travelled, so a car a lap down still ranks behind one ahead.
import { COUNTDOWN, RACERS, TOTAL_LAPS } from './config.js';
import { createCar } from './car.js';
import { START_INDEX } from './track.js';

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

/** Place the four cars on the grid: two rows of two, just behind the line. */
export function createRace(track, random) {
  const cars = [];
  const start = track.samples[START_INDEX];
  const nx = -Math.sin(start.angle);
  const ny = Math.cos(start.angle);
  const bx = -Math.cos(start.angle);
  const by = -Math.sin(start.angle);
  RACERS.forEach((def, i) => {
    const row = Math.floor(i / 2); // 0 = front row
    const col = i % 2; // 0 = left, 1 = right
    const back = 55 + row * 62;
    const side = (col === 0 ? -1 : 1) * 30;
    const x = start.x + bx * back + nx * side;
    const y = start.y + by * back + ny * side;
    const car = createCar(def, x, y, start.angle);
    car.trackIndex = START_INDEX;
    // Distance from this grid slot to the start line, along the track.
    car.lineDist = 55 + row * 62;
    car.travelled = 0;
    car.nextLapAt = car.lineDist + track.length;
    car.lapStartMs = 0;
    cars.push(car);
  });
  return {
    track,
    cars,
    player: cars[0],
    phase: PHASE_COUNTDOWN,
    countdownMs: 0,
    clockMs: 0,
    random,
  };
}

/** Reset a race to the grid with a fresh countdown. */
export function resetRace(race) {
  const fresh = createRace(race.track, race.random);
  Object.assign(race, fresh);
}

/** How many red lights are lit (0..3); 3 also means GO. */
export function countdownLights(race) {
  if (race.phase !== PHASE_COUNTDOWN) return 3;
  const t = race.countdownMs / 1000;
  if (t < COUNTDOWN.lightSeconds) return 1;
  if (t < COUNTDOWN.lightSeconds * 2) return 2;
  return 3;
}

/** True briefly after the lights go out, for the big GO flash. */
export function countdownGo(race) {
  return race.phase === PHASE_RACING && race.clockMs < COUNTDOWN.goSeconds * 1000;
}

/**
 * Advance the race clock and the countdown; call once per fixed step before
 * the cars move. Returns true on the step the lights go out.
 */
export function stepRaceClock(race, dt) {
  race.clockMs += dt * 1000;
  if (race.phase === PHASE_COUNTDOWN) {
    race.countdownMs += dt * 1000;
    if (race.countdownMs >= COUNTDOWN.lightSeconds * 3) {
      race.phase = PHASE_RACING;
      for (const car of race.cars) car.lapStartMs = race.clockMs;
      return true;
    }
  }
  return false;
}

/**
 * Lap bookkeeping for one car after it moved. `prevIndex` is the sample index
 * before the move; the wrapped index change is the distance covered this step.
 * Returns true when the car completes a lap.
 */
export function updateLap(car, prevIndex, track, clockMs) {
  const n = track.count;
  let dIndex = car.trackIndex - prevIndex;
  if (dIndex > n / 2) dIndex -= n;
  if (dIndex < -n / 2) dIndex += n;
  car.travelled += dIndex * (track.length / n);
  if (car.travelled < car.nextLapAt) return false;
  const lapMs = clockMs - car.lapStartMs;
  car.lastLapMs = lapMs;
  if (car.bestLapMs === 0 || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
  car.lapStartMs = clockMs;
  car.lap += 1;
  car.nextLapAt += track.length;
  if (car.lap > TOTAL_LAPS) {
    car.finished = true;
    car.finishMs = clockMs;
    car.lap = TOTAL_LAPS;
  }
  return true;
}

/** Total progress of a car, in track lengths from its grid slot. */
export function progressOf(car, track) {
  return car.travelled / track.length;
}

/** Cars ordered by progress, best first (a finisher ranks by finish time). */
export function standings(race) {
  return [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishMs - b.finishMs;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return progressOf(b, race.track) - progressOf(a, race.track);
  });
}

/** 1-based position of a car. */
export function positionOf(race, car) {
  return standings(race).indexOf(car) + 1;
}

/** True once the player has finished the race. */
export function raceOver(race) {
  return race.player.finished;
}

/** Format milliseconds as M:SS.mmm for lap times. */
export function formatLapTime(ms) {
  if (!ms || ms <= 0) return '--:--.---';
  const totalSeconds = ms / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const millis = Math.floor(ms % 1000);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** 1st / 2nd / 3rd / 4th. */
export function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}
