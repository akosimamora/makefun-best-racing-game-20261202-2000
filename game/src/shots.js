// Screenshot scenes behind ?shot=start|drift|sunset|finish. Each one plays the
// real rules forward from a fresh race for a fixed number of steps, steered by
// the same AI that drives the rivals (the player is autopiloted too), so the
// frame is what a short race really looks like and the same seed always gives
// the same frame. The countdown scene stops mid-countdown with the red lights
// on; the drift scene stops on the hairpin with the player sliding; the sunset
// scene stops on the lagoon bridge in the evening palette; the finish scene
// plays until the player crosses the line for the third time.
import { STEP } from './config.js';
import { driveAi } from './ai.js';
import { stepCar, separateCars } from './car.js';
import {
  PHASE_FINISHED, PHASE_RACING, resetRace, stepRaceClock, updateLap,
} from './race.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_COUNTDOWN_MS = 1200;
const DRIFT_SECONDS = 34;
const SUNSET_LIMIT_SECONDS = 120;
const FINISH_LIMIT_SECONDS = 600;

/** One fixed step of the race with the player autopiloted like a rival. */
function autoStep(race, dt) {
  stepRaceClock(race, dt);
  const racing = race.phase === PHASE_RACING;
  for (const car of race.cars) {
    const prevIndex = car.trackIndex;
    const drive = racing ? driveAi(car, race.track, race.clockMs) : { throttle: 0, steer: 0 };
    stepCar(car, drive, dt, race.track);
    if (racing) updateLap(car, prevIndex, race.track, race.clockMs);
  }
  for (let i = 0; i < race.cars.length; i += 1) {
    for (let j = i + 1; j < race.cars.length; j += 1) separateCars(race.cars[i], race.cars[j]);
  }
}

/**
 * Set `race` to the named scene and return the screen to draw over it, the
 * palette to use, and the best lap to show.
 */
export function stageShot(name, race, particles) {
  resetRace(race);
  if (name !== 'drift' && name !== 'sunset' && name !== 'finish') {
    // Start: grid, lights on, mid-countdown (two red lights lit), HUD showing.
    race.countdownMs = START_COUNTDOWN_MS;
    return { screen: SCREEN_PLAY, palette: 'day', best: 0 };
  }
  const seconds = name === 'drift' ? DRIFT_SECONDS : name === 'sunset' ? SUNSET_LIMIT_SECONDS : FINISH_LIMIT_SECONDS;
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    autoStep(race, STEP);
    // Smoke while the player drifts, so the drift scene has tyre smoke in it.
    const player = race.player;
    if (player.drift > 0.3) {
      const bx = -Math.cos(player.angle);
      const by = -Math.sin(player.angle);
      particles.puff(player.x + bx * 18, player.y + by * 10, -player.speed * 0.1, 0, 10);
      particles.puff(player.x + bx * 18, player.y - by * 10, -player.speed * 0.1, 0, 10);
    }
    particles.step(STEP);
    if (race.player.finished) break;
    if (name === 'sunset' && race.track.samples[race.player.trackIndex].bridge) {
      // Hold the frame on the lagoon bridge, in the evening light.
      break;
    }
    if (name === 'drift' && race.player.trackIndex > 60 && race.player.trackIndex < 90) {
      // Hold the frame on the hairpin: a few more hard-steering steps build smoke.
      for (let k = 0; k < 14; k += 1) {
        const prevIndex = race.player.trackIndex;
        stepCar(race.player, { throttle: 0.4, steer: -1 }, STEP, race.track);
        updateLap(race.player, prevIndex, race.track, race.clockMs);
        const bx = -Math.cos(race.player.angle);
        const by = -Math.sin(race.player.angle);
        particles.puff(race.player.x + bx * 18, race.player.y + by * 10, 0, 0, 12);
        particles.step(STEP);
      }
      break;
    }
  }
  if (race.player.finished) {
    race.phase = PHASE_FINISHED;
    return { screen: SCREEN_OVER, palette: 'day', best: race.player.bestLapMs };
  }
  return { screen: SCREEN_PLAY, palette: name === 'sunset' ? 'sunset' : 'day', best: race.player.bestLapMs };
}
