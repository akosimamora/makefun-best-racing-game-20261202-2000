// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens: title,
// how to play, play, paused and results. The player drives with WASD or the
// arrow keys; the rivals drive themselves.
//
// ?seed=N fixes the race (same seed, same rivals). ?shot=start|drift|sunset|
// finish (with &seed=N) stages that scene instead of running the loop, paints
// it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, CAR, STEP } from './config.js';
import { createRandom } from './random.js';
import { buildTrack } from './track.js';
import { separateCars, stepCar } from './car.js';
import { driveAi } from './ai.js';
import { createAudio } from './audio.js';
import { createInput, ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART } from './input.js';
import { createParticles } from './particles.js';
import {
  PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING,
  countdownLights, createRace, positionOf, raceOver,
  resetRace, stepRaceClock, updateLap,
} from './race.js';
import {
  createRenderer, SCREEN_HOWTO, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE,
} from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const track = buildTrack();
const race = createRace(track, createRandom(seed));
const renderer = createRenderer(canvas);
const particles = createParticles();
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, race, particles);
  let painted = 0;
  function paint() {
    renderer.draw({
      race,
      particles,
      screen: scene.screen,
      palette: scene.palette,
      position: positionOf(race, race.player),
      bestLapMs: scene.best,
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastLights = 0;
  let muted = false;

  // Screen readers (and anyone watching the page's text) hear screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    resetRace(race);
    accumulator = 0;
    lastLights = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce('Race started. Three laps of the Coastal Circuit.');
  }

  function toTitle() {
    resetRace(race);
    screen = SCREEN_TITLE;
    announce('Coastal Circuit Racer. Press Enter or click Start Race.');
  }

  /** One fixed step of the world while the race is running. */
  function stepWorld(dt) {
    const go = stepRaceClock(race, dt);
    if (go) audio.countdownBeep(3);
    const lights = countdownLights(race);
    if (race.phase === PHASE_COUNTDOWN && lights !== lastLights) {
      audio.countdownBeep(lights);
      lastLights = lights;
    }
    const racing = race.phase === PHASE_RACING;
    for (const car of race.cars) {
      const prevIndex = car.trackIndex;
      let drive;
      if (car === race.player) {
        drive = racing
          ? { throttle: input.throttle(), steer: input.steer() }
          : { throttle: 0, steer: 0 };
      } else {
        drive = racing ? driveAi(car, track, race.clockMs) : { throttle: 0, steer: 0 };
      }
      stepCar(car, drive, dt, track);
      if (racing) {
        const lapped = updateLap(car, prevIndex, track, race.clockMs);
        if (lapped && car === race.player && car.lap <= 3) {
          announce(`Lap ${Math.min(car.lap, 3)} of 3.`);
        }
      }
      // Tyre smoke from a drifting car's rear wheels.
      if (car.drift > 0.3 && Math.abs(car.speed) > 120) {
        const bx = -Math.cos(car.angle);
        const by = -Math.sin(car.angle);
        const nx = -Math.sin(car.angle);
        const ny = Math.cos(car.angle);
        particles.puff(car.x + bx * 16 + nx * 10, car.y + by * 16 + ny * 10, 0, 0, 9);
        particles.puff(car.x + bx * 16 - nx * 10, car.y + by * 16 - ny * 10, 0, 0, 9);
      }
    }
    for (let i = 0; i < race.cars.length; i += 1) {
      for (let j = i + 1; j < race.cars.length; j += 1) separateCars(race.cars[i], race.cars[j]);
    }
    particles.step(dt);
    if (raceOver(race) && screen === SCREEN_PLAY) {
      race.phase = PHASE_FINISHED;
      screen = SCREEN_OVER;
      audio.finishChime();
      const lapMs = race.player.bestLapMs;
      if (lapMs > 0 && (best === 0 || lapMs < best)) {
        best = lapMs;
        saveBest(best);
      }
      announce(`Race over. You finished ${positionOf(race, race.player)} of 4.`);
    }
    audio.update(
      Math.abs(race.player.speed) / (CAR.topSpeed),
      race.player.drift,
      racing,
    );
  }

  function handleClicks() {
    for (const name of input.takeClicks()) {
      if (screen === SCREEN_TITLE && name === 'start') startRace();
      else if (screen === SCREEN_TITLE && name === 'howto') screen = SCREEN_HOWTO;
      else if (screen === SCREEN_HOWTO && name === 'back') screen = SCREEN_TITLE;
      else if (screen === SCREEN_PAUSED && name === 'resume') screen = SCREEN_PLAY;
      else if (screen === SCREEN_OVER && name === 'again') startRace();
      else if (screen === SCREEN_OVER && name === 'menu') toTitle();
    }
  }

  canvas.addEventListener('pointerdown', (event) => {
    audio.unlock();
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * (canvas.width / rect.width);
    const y = (event.clientY - rect.top) * (canvas.height / rect.height);
    const name = renderer.hitButton(x, y);
    if (name) input.click(name);
  });

  function frame(now) {
    const elapsed = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) muted = audio.toggleMute();
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_OVER)) {
      startRace();
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) screen = SCREEN_PAUSED;
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    }
    if (actions & ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE) startRace();
      else if (screen === SCREEN_HOWTO) screen = SCREEN_TITLE;
      else if (screen === SCREEN_OVER) startRace();
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    }
    handleClicks();

    if (screen === SCREEN_PLAY) {
      accumulator += elapsed;
      while (accumulator >= STEP) {
        stepWorld(STEP);
        accumulator -= STEP;
      }
    }
    renderer.draw({
      race,
      particles,
      screen,
      palette: 'day',
      position: positionOf(race, race.player),
      bestLapMs: best,
    });
    void muted;
    requestAnimationFrame(frame);
  }

  announce('Coastal Circuit Racer. Press Enter or click Start Race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
