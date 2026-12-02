// Coastal Circuit Racer — every tuning number and colour in one place.
// The world is a fixed-size coastal map; the renderer scales the camera view
// to the window, so no rule below depends on the screen size.

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Canvas the game draws into (CSS pixels; the renderer scales it to the window). */
export const VIEW = { width: 1280, height: 720 };

/** Laps in one race. */
export const TOTAL_LAPS = 3;

/** World size in pixels. The track loop lives inside this map. */
export const WORLD = { width: 3600, height: 2400 };

/** Track half-width in world pixels (asphalt from centreline to edge). */
export const TRACK_HALF_WIDTH = 62;

/** Car physics: speeds are world pixels per second. */
export const CAR = {
  length: 46,
  width: 24,
  /** Top speed on asphalt, px/s (shown as ~ 240 km/h at the HUD scale below). */
  topSpeed: 620,
  /** Top speed on grass / sand / off the asphalt. */
  offTrackTopSpeed: 260,
  accel: 420,
  brake: 700,
  reverseTopSpeed: 160,
  /** Steering rate at full lock, radians per second, scaled down at high speed. */
  steerRate: 2.6,
  /** Grip: 1 = full grip, lower = more slide (drift). */
  grip: 6.5,
  /** How many km/h the HUD shows per px/s of speed. */
  kmhPerPxPerSec: 0.39,
};

/** The four racers: the player plus three AI rivals, each with its own look and pace. */
export const RACERS = [
  {
    id: 'player', name: 'YOU', color: '#ff4d3d', dark: '#b3271c', stripe: '#ffffff',
    roof: '#ffd23e', shape: 'sport', topSpeed: 1.0, accel: 1.0, skill: 1.0, isPlayer: true,
  },
  {
    id: 'marina', name: 'MARINA', color: '#19b8a6', dark: '#0d6f64', stripe: '#e8fff9',
    roof: '#0f2e2a', shape: 'hatch', topSpeed: 0.985, accel: 0.97, skill: 0.97, isPlayer: false,
  },
  {
    id: 'sunny', name: 'SUNNY', color: '#ffb400', dark: '#a86f00', stripe: '#332200',
    roof: '#fff3c4', shape: 'coupe', topSpeed: 0.965, accel: 0.95, skill: 0.94, isPlayer: false,
  },
  {
    id: 'violet', name: 'VIOLET', color: '#8a5cf6', dark: '#4d2a9e', stripe: '#efe6ff',
    roof: '#241040', shape: 'wagon', topSpeed: 0.945, accel: 0.93, skill: 0.9, isPlayer: false,
  },
];

/** Countdown lights: how long each red light stays on before GO. */
export const COUNTDOWN = { lightSeconds: 0.75, goSeconds: 0.9 };

/** Day palette (default) and sunset palette (used by the sunset screenshot). */
export const PALETTES = {
  day: {
    sea: '#1f7fb8', seaDeep: '#14608f', sand: '#e8cf9a', sandDark: '#d9b878',
    grass: '#5da244', grassDark: '#4c8a38', grassLight: '#6fb457',
    asphalt: '#3c4148', asphaltEdge: '#2b2f36', line: '#f5f2e8', kerbRed: '#d8402f', kerbWhite: '#f5f2e8',
    bridge: '#8a6a42', bridgeEdge: '#6e5232', lagoon: '#2b8fb8',
    hudPanel: 'rgba(12, 18, 26, 0.78)', hudText: '#ffffff', hudMuted: '#b8c4cf', hudAccent: '#ffd23e',
    sky: '#9fd4ef',
  },
  sunset: {
    sea: '#c65a7a', seaDeep: '#8f3a5e', sand: '#e0a86e', sandDark: '#c98f57',
    grass: '#6e7a3a', grassDark: '#5a6530', grassLight: '#7d8a44',
    asphalt: '#33333e', asphaltEdge: '#26262e', line: '#f0e6c8', kerbRed: '#c23a2a', kerbWhite: '#f0e6c8',
    bridge: '#7a5a3a', bridgeEdge: '#5e452c', lagoon: '#a34a6e',
    hudPanel: 'rgba(26, 12, 22, 0.8)', hudText: '#fff4e0', hudMuted: '#d8b8a8', hudAccent: '#ff9a3d',
    sky: '#ff9a5c',
  },
};

/** Where the best lap is kept between visits (this browser only). */
export const BEST_KEY = 'coastal-circuit-racer.bestLapMs';

/** Font stack: system fonts only, so the game loads nothing from the network. */
export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
