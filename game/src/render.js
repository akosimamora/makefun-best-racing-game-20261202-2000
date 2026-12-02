// Renderer: everything the eye sees, drawn on one canvas. World space is the
// coastal map (sea on the east, lagoon in the west); the camera follows the
// player. Screen space holds the HUD: lap, position, speed, minimap and lap
// times, kept off the road so they never hide a corner. Title, pause and
// results screens are drawn here too, with clickable buttons.
import { CAR, FONT, PALETTES, TOTAL_LAPS, VIEW } from './config.js';
import { countdownGo, countdownLights, formatLapTime, ordinal, standings } from './race.js';
import { COAST_X, LAGOON } from './track.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_HOWTO = 'howto';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const CAMERA_SCALE = 0.72;
const MINIMAP = { x: 1064, y: 14, w: 202, h: 132 };

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  let camX = 0;
  let camY = 0;
  let camInit = false;
  /** Buttons drawn on the current screen: { name, x, y, w, h } in canvas px. */
  let buttons = [];
  /** Grass mottling spots, computed once per track and kept off the asphalt. */
  let spots = null;

  function grassSpots(track) {
    if (spots) return spots;
    spots = [];
    const keep = (x, y, r, color) => {
      for (const s of track.samples) {
        const dx = s.x - x;
        const dy = s.y - y;
        if (dx * dx + dy * dy < (track.halfWidth + 26) ** 2) return;
      }
      spots.push({ x, y, r, color });
    };
    for (let i = 0; i < track.count; i += 7) {
      const s = track.samples[i];
      keep(s.x + 130, s.y - 90, 6 + ((i * 37) % 13), 'light');
    }
    for (let i = 3; i < track.count; i += 11) {
      const s = track.samples[i];
      keep(s.x - 150, s.y + 110, 8 + ((i * 23) % 9), 'dark');
    }
    return spots;
  }

  function paletteOf(view) {
    return PALETTES[view.palette] || PALETTES.day;
  }

  // ---- world painting -------------------------------------------------

  function drawGround(view, pal) {
    const { track } = view.race;
    // Grass base.
    ctx.fillStyle = pal.grass;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    // Grass mottling: deterministic patches, never on the asphalt.
    for (const spot of grassSpots(track)) {
      ctx.fillStyle = spot.color === 'light' ? pal.grassLight : pal.grassDark;
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, spot.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Lagoon in the west.
    ctx.fillStyle = pal.lagoon;
    ctx.beginPath();
    ctx.ellipse(LAGOON.x, LAGOON.y, LAGOON.rx, LAGOON.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.ellipse(LAGOON.x - 40, LAGOON.y - 60, LAGOON.rx * 0.6, LAGOON.ry * 0.35, -0.3, 0, Math.PI * 2);
    ctx.fill();
    // Beach sand along the east coast, then the sea.
    ctx.fillStyle = pal.sand;
    ctx.beginPath();
    ctx.moveTo(COAST_X - 40, -100);
    for (let y = -100; y <= 2600; y += 120) {
      ctx.lineTo(COAST_X - 40 + Math.sin(y / 260) * 46, y);
    }
    ctx.lineTo(COAST_X + 900, 2600);
    ctx.lineTo(COAST_X + 900, -100);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = pal.sea;
    ctx.beginPath();
    ctx.moveTo(COAST_X + 46, -100);
    for (let y = -100; y <= 2600; y += 120) {
      ctx.lineTo(COAST_X + 46 + Math.sin(y / 260) * 46, y);
    }
    ctx.lineTo(COAST_X + 900, 2600);
    ctx.lineTo(COAST_X + 900, -100);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = pal.seaDeep;
    for (let y = 100; y < 2400; y += 260) {
      ctx.beginPath();
      ctx.ellipse(COAST_X + 260 + Math.sin(y / 90) * 40, y, 90, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Palm trees dotted along the beach (trunk + fronds, drawn tiny).
    ctx.fillStyle = '#5a4026';
    for (let y = 200; y < 2300; y += 320) {
      const x = COAST_X - 110 + Math.sin(y / 140) * 26;
      ctx.fillRect(x - 2, y, 4, 18);
      ctx.fillStyle = '#2f7a33';
      ctx.beginPath();
      ctx.arc(x, y - 4, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5a4026';
    }
  }

  function tracePath(track, offset) {
    ctx.beginPath();
    track.samples.forEach((s, i) => {
      const nx = -Math.sin(s.angle);
      const ny = Math.cos(s.angle);
      const x = s.x + nx * offset;
      const y = s.y + ny * offset;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }

  function drawTrack(view, pal) {
    const { track } = view.race;
    // Asphalt.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    tracePath(track, 0);
    ctx.strokeStyle = pal.asphalt;
    ctx.lineWidth = track.halfWidth * 2;
    ctx.stroke();
    // Bridge deck over the lagoon: a wooden band only where the track crosses
    // the water, with plank lines across it and posts at its edges.
    ctx.save();
    ctx.strokeStyle = pal.bridge;
    ctx.lineWidth = track.halfWidth * 2 - 6;
    let run = null;
    const strokeRun = (a, b) => {
      ctx.beginPath();
      for (let i = a; i <= b; i += 1) {
        const s = track.samples[i % track.count];
        if (i === a) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      }
      ctx.stroke();
    };
    for (let i = 0; i <= track.count; i += 1) {
      const onBridge = i < track.count && track.samples[i].bridge;
      if (onBridge && run === null) run = i;
      if (!onBridge && run !== null) { strokeRun(run, i - 1); run = null; }
    }
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = pal.bridgeEdge;
    ctx.lineWidth = 3;
    for (let i = 0; i < track.count; i += 1) {
      const s = track.samples[i];
      if (!s.bridge) continue;
      const nx = -Math.sin(s.angle);
      const ny = Math.cos(s.angle);
      ctx.beginPath();
      ctx.moveTo(s.x - nx * (track.halfWidth - 4), s.y - ny * (track.halfWidth - 4));
      ctx.lineTo(s.x + nx * (track.halfWidth - 4), s.y + ny * (track.halfWidth - 4));
      ctx.stroke();
    }
    ctx.restore();
    // Edge lines.
    tracePath(track, track.halfWidth - 3);
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 4;
    ctx.stroke();
    tracePath(track, -(track.halfWidth - 3));
    ctx.stroke();
    // Centre dashes.
    tracePath(track, 0);
    ctx.strokeStyle = 'rgba(245,242,232,0.55)';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 34]);
    ctx.stroke();
    ctx.setLineDash([]);
    // Red/white kerbs where the track bends hardest (hairpin and S-curves).
    for (let i = 0; i < track.count; i += 2) {
      const s = track.samples[i];
      if (Math.abs(s.curve) < 0.002) continue;
      const nx = -Math.sin(s.angle);
      const ny = Math.cos(s.angle);
      const red = Math.floor(i / 2) % 2 === 0;
      ctx.fillStyle = red ? pal.kerbRed : pal.kerbWhite;
      for (const side of [-1, 1]) {
        ctx.fillRect(
          s.x + nx * side * (track.halfWidth - 2) - 5,
          s.y + ny * side * (track.halfWidth - 2) - 5,
          10, 10,
        );
      }
    }
    // Start / finish chequered line across the track at sample 0.
    const s0 = track.samples[0];
    ctx.save();
    ctx.translate(s0.x, s0.y);
    ctx.rotate(s0.angle + Math.PI / 2);
    const cols = 8;
    const rows = 2;
    const cw = (track.halfWidth * 2) / cols;
    const ch = 9;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f2e8';
        ctx.fillRect(-track.halfWidth + c * cw, -ch + r * ch, cw, ch);
      }
    }
    ctx.restore();
  }

  // ---- cars -----------------------------------------------------------

  function drawCar(car, pal, isPlayer) {
    const def = car.def;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    const L = CAR.length;
    const W = CAR.width;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(2, 3, L / 2 + 2, W / 2 + 3, 0, 0, Math.PI * 2);
    ctx.fill();
    // Wheels.
    ctx.fillStyle = '#151515';
    const wheelPos = [[L * 0.32, -W / 2], [L * 0.32, W / 2], [-L * 0.32, -W / 2], [-L * 0.32, W / 2]];
    for (const [wx, wy] of wheelPos) ctx.fillRect(wx - 7, wy - 3.5, 14, 7);
    // Body, shaped per racer so each silhouette reads at a glance.
    ctx.fillStyle = def.color;
    ctx.strokeStyle = def.dark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (def.shape === 'sport') {
      ctx.moveTo(L / 2, 0);
      ctx.lineTo(L * 0.28, -W / 2);
      ctx.lineTo(-L * 0.32, -W / 2);
      ctx.lineTo(-L / 2, -W * 0.28);
      ctx.lineTo(-L / 2, W * 0.28);
      ctx.lineTo(-L * 0.32, W / 2);
      ctx.lineTo(L * 0.28, W / 2);
    } else if (def.shape === 'hatch') {
      ctx.moveTo(L / 2 - 4, -W * 0.32);
      ctx.quadraticCurveTo(L / 2, 0, L / 2 - 4, W * 0.32);
      ctx.lineTo(-L * 0.38, W / 2);
      ctx.quadraticCurveTo(-L / 2, W / 2, -L / 2, W * 0.3);
      ctx.lineTo(-L / 2, -W * 0.3);
      ctx.quadraticCurveTo(-L / 2, -W / 2, -L * 0.38, -W / 2);
    } else if (def.shape === 'coupe') {
      ctx.moveTo(L / 2, 0);
      ctx.lineTo(L * 0.18, -W / 2);
      ctx.lineTo(-L * 0.22, -W / 2);
      ctx.lineTo(-L / 2, -W * 0.3);
      ctx.lineTo(-L / 2, W * 0.3);
      ctx.lineTo(-L * 0.22, W / 2);
      ctx.lineTo(L * 0.18, W / 2);
    } else { // wagon: long and boxy
      ctx.moveTo(L / 2 - 6, -W / 2);
      ctx.lineTo(L / 2, -W * 0.3);
      ctx.lineTo(L / 2, W * 0.3);
      ctx.lineTo(L / 2 - 6, W / 2);
      ctx.lineTo(-L / 2, W / 2);
      ctx.lineTo(-L / 2, -W / 2);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Roof + stripe + windshield, so the car's nose reads from above.
    ctx.fillStyle = def.roof;
    if (def.shape === 'sport') ctx.fillRect(-L * 0.08, -W * 0.3, L * 0.34, W * 0.6);
    else if (def.shape === 'hatch') ctx.fillRect(-L * 0.18, -W * 0.34, L * 0.34, W * 0.68);
    else if (def.shape === 'coupe') ctx.fillRect(-L * 0.05, -W * 0.32, L * 0.3, W * 0.64);
    else ctx.fillRect(-L * 0.3, -W * 0.36, L * 0.62, W * 0.72);
    ctx.fillStyle = def.stripe;
    ctx.fillRect(-L * 0.02, -W * 0.08, L * 0.32, W * 0.16);
    ctx.fillStyle = '#20262e';
    ctx.fillRect(L * 0.28, -W * 0.34, 5, W * 0.68);
    // Headlights.
    ctx.fillStyle = '#fff6c8';
    ctx.fillRect(L / 2 - 3, -W / 2 + 4, 3, 5);
    ctx.fillRect(L / 2 - 3, W / 2 - 9, 3, 5);
    // Player marker: a white ring so the eye finds its own car instantly.
    if (isPlayer) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, L * 0.62, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSmoke(view, pal) {
    for (const p of view.particles.smoke) {
      if (!p.active) continue;
      const alpha = Math.max(0, (p.life / p.max) * 0.5);
      ctx.fillStyle = `rgba(235,235,235,${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawSpeedLines(view) {
    const player = view.race.player;
    const speed = Math.abs(player.speed);
    if (speed < 470) return;
    const strength = Math.min(1, (speed - 470) / 150);
    ctx.save();
    ctx.strokeStyle = `rgba(255,255,255,${(0.35 * strength).toFixed(3)})`;
    ctx.lineWidth = 2;
    const fx = Math.cos(player.angle);
    const fy = Math.sin(player.angle);
    for (let i = 0; i < 10; i += 1) {
      const seed = (i * 97 + Math.floor(view.race.clockMs / 90)) % 360;
      const a = (seed / 360) * Math.PI * 2;
      const r = 260 + ((seed * 13) % 220);
      const x = player.x + Math.cos(a) * r;
      const y = player.y + Math.sin(a) * r;
      const len = 26 + strength * 40;
      ctx.beginPath();
      ctx.moveTo(x - fx * len, y - fy * len);
      ctx.lineTo(x + fx * len, y + fy * len);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---- HUD ------------------------------------------------------------

  function panel(x, y, w, h, pal) {
    ctx.fillStyle = pal.hudPanel;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
  }

  function drawMinimap(view, pal) {
    const { track } = view.race;
    const { x, y, w, h } = MINIMAP;
    panel(x, y, w, h, pal);
    let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
    for (const s of track.samples) {
      minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
      minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
    }
    const scale = Math.min((w - 24) / (maxX - minX), (h - 38) / (maxY - minY));
    const ox = x + 12 + ((w - 24) - (maxX - minX) * scale) / 2;
    const oy = y + 12 + ((h - 38) - (maxY - minY) * scale) / 2;
    const px = (wx) => ox + (wx - minX) * scale;
    const py = (wy) => oy + (wy - minY) * scale;
    ctx.strokeStyle = '#e8e8e8';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    track.samples.forEach((s, i) => {
      if (i === 0) ctx.moveTo(px(s.x), py(s.y));
      else ctx.lineTo(px(s.x), py(s.y));
    });
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = pal.hudAccent;
    ctx.lineWidth = 2;
    ctx.stroke();
    for (const car of view.race.cars) {
      ctx.fillStyle = car.def.color;
      ctx.beginPath();
      ctx.arc(px(car.x), py(car.y), car === view.race.player ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      if (car === view.race.player) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    ctx.fillStyle = pal.hudMuted;
    ctx.font = `600 11px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('COASTAL CIRCUIT', x + 10, y + h - 8);
  }

  function drawHud(view, pal) {
    const { race } = view;
    const player = race.player;
    const pos = view.position;
    const speedKmh = Math.round(Math.abs(player.speed) * CAR.kmhPerPxPerSec);
    ctx.textBaseline = 'alphabetic';

    // Top-left: lap and position.
    panel(14, 14, 208, 96, pal);
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.hudMuted;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText('LAP', 30, 40);
    ctx.fillStyle = pal.hudText;
    ctx.font = `800 34px ${FONT}`;
    ctx.fillText(`${Math.min(player.lap, TOTAL_LAPS)} / ${TOTAL_LAPS}`, 78, 42);
    ctx.fillStyle = pal.hudAccent;
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(ordinal(pos), 30, 92);
    ctx.fillStyle = pal.hudMuted;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText('POSITION', 108, 90);

    // Top-right: minimap + lap times.
    drawMinimap(view, pal);
    panel(MINIMAP.x, MINIMAP.y + MINIMAP.h + 8, MINIMAP.w, 62, pal);
    ctx.fillStyle = pal.hudMuted;
    ctx.font = `600 12px ${FONT}`;
    ctx.fillText('BEST LAP', MINIMAP.x + 12, MINIMAP.y + MINIMAP.h + 30);
    ctx.fillText('LAST LAP', MINIMAP.x + 12, MINIMAP.y + MINIMAP.h + 54);
    ctx.fillStyle = pal.hudText;
    ctx.font = `700 15px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(formatLapTime(player.bestLapMs), MINIMAP.x + MINIMAP.w - 12, MINIMAP.y + MINIMAP.h + 31);
    ctx.fillText(formatLapTime(player.lastLapMs), MINIMAP.x + MINIMAP.w - 12, MINIMAP.y + MINIMAP.h + 55);
    ctx.textAlign = 'left';

    // Bottom-left: big speed readout.
    panel(14, VIEW.height - 96, 208, 82, pal);
    ctx.fillStyle = pal.hudText;
    ctx.font = `800 52px ${FONT}`;
    ctx.fillText(String(speedKmh), 30, VIEW.height - 32);
    ctx.fillStyle = pal.hudMuted;
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText('km/h', 138, VIEW.height - 34);
    if (player.offTrack && race.phase === 'racing') {
      ctx.fillStyle = '#ff5a3c';
      ctx.font = `800 16px ${FONT}`;
      ctx.fillText('OFF TRACK — SLOW!', 30, VIEW.height - 108);
    }

    // Bottom-right: controls hint on its own dark pill, so it reads over sand or sea.
    ctx.font = `600 12px ${FONT}`;
    const hint = 'WASD / Arrows — drive    R — restart    P — pause    M — mute';
    const hintW = ctx.measureText(hint).width;
    ctx.fillStyle = 'rgba(12, 18, 26, 0.6)';
    ctx.beginPath();
    ctx.roundRect(VIEW.width - 16 - hintW - 16, VIEW.height - 34, hintW + 16, 24, 8);
    ctx.fill();
    ctx.fillStyle = '#e8eef4';
    ctx.textAlign = 'right';
    ctx.fillText(hint, VIEW.width - 24, VIEW.height - 17);
    ctx.textAlign = 'left';

    // Countdown lights, top centre, and the GO flash.
    if (race.phase === 'countdown') {
      const lights = countdownLights(race);
      const cx = VIEW.width / 2;
      const cy = 30;
      panel(cx - 118, 14, 236, 64, pal);
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.arc(cx - 66 + i * 66, cy + 16, 20, 0, Math.PI * 2);
        ctx.fillStyle = i < lights ? '#ff2e1f' : '#3a2020';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.fillStyle = pal.hudText;
      ctx.font = `800 15px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('GET READY', cx, 72);
      ctx.textAlign = 'left';
    } else if (countdownGo(race)) {
      ctx.fillStyle = '#37e05a';
      ctx.font = `900 64px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('GO!', VIEW.width / 2, 130);
      ctx.textAlign = 'left';
    }
  }

  // ---- screens ----------------------------------------------------------

  function drawButton(name, x, y, w, h, label, primary, pal) {
    buttons.push({ name, x, y, w, h });
    ctx.fillStyle = primary ? pal.hudAccent : 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = primary ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = primary ? '#1a1a1a' : pal.hudText;
    ctx.font = `800 20px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(label, x + w / 2, y + h / 2 + 7);
    ctx.textAlign = 'left';
  }

  function dimScreen(alpha) {
    ctx.fillStyle = `rgba(8, 12, 18, ${alpha})`;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }

  function drawTitle(view, pal) {
    dimScreen(0.55);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 64px ${FONT}`;
    ctx.fillText('COASTAL CIRCUIT', VIEW.width / 2, 190);
    ctx.fillStyle = pal.hudAccent;
    ctx.font = `900 64px ${FONT}`;
    ctx.fillText('RACER', VIEW.width / 2, 258);
    ctx.fillStyle = '#e8eef4';
    ctx.font = `600 21px ${FONT}`;
    ctx.fillText('3 laps around the bay — hairpin, S-curves and the lagoon bridge.', VIEW.width / 2, 308);
    ctx.fillText('Beat Marina, Sunny and Violet to the chequered flag.', VIEW.width / 2, 338);
    if (view.bestLapMs) {
      ctx.fillStyle = pal.hudAccent;
      ctx.font = `700 17px ${FONT}`;
      ctx.fillText(`Your best lap: ${formatLapTime(view.bestLapMs)}`, VIEW.width / 2, 372);
    }
    drawButton('start', VIEW.width / 2 - 150, 420, 300, 58, 'START RACE', true, pal);
    drawButton('howto', VIEW.width / 2 - 150, 492, 300, 58, 'HOW TO PLAY', false, pal);
    ctx.fillStyle = '#c8d2dc';
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText('Keyboard: WASD or arrows to drive · R restart · P pause · M mute', VIEW.width / 2, 600);
    ctx.fillText('Mouse: click the buttons above.', VIEW.width / 2, 626);
    ctx.textAlign = 'left';
  }

  function drawHowTo(view, pal) {
    dimScreen(0.62);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 44px ${FONT}`;
    ctx.fillText('HOW TO PLAY', VIEW.width / 2, 120);
    ctx.font = `600 20px ${FONT}`;
    ctx.fillStyle = '#e8eef4';
    const lines = [
      'Drive: W / ↑ accelerate — S / ↓ brake & reverse — A D / ← → steer.',
      'Brake early for the hairpin: the red-and-white kerbs mark the tight corners.',
      'Grass and sand slow you down — stay on the asphalt.',
      'Steer hard at speed to drift: smoke means you are sliding, and it scrubs speed.',
      'Cross the chequered line 3 times to finish. First across the line wins.',
      'The minimap (top right) shows all four cars; your car has the white ring.',
    ];
    lines.forEach((line, i) => ctx.fillText(line, VIEW.width / 2, 190 + i * 42));
    drawButton('back', VIEW.width / 2 - 150, 480, 300, 58, 'BACK', true, pal);
    ctx.textAlign = 'left';
  }

  function drawPaused(view, pal) {
    dimScreen(0.55);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 56px ${FONT}`;
    ctx.fillText('PAUSED', VIEW.width / 2, 320);
    ctx.font = `600 20px ${FONT}`;
    ctx.fillStyle = '#e8eef4';
    ctx.fillText('Press P or click Resume to keep racing.', VIEW.width / 2, 366);
    drawButton('resume', VIEW.width / 2 - 150, 410, 300, 58, 'RESUME', true, pal);
    ctx.textAlign = 'left';
  }

  function drawResults(view, pal) {
    const { race } = view;
    const order = standings(race);
    dimScreen(0.6);
    ctx.textAlign = 'center';
    const pos = view.position;
    ctx.fillStyle = pos === 1 ? pal.hudAccent : '#ffffff';
    ctx.font = `900 52px ${FONT}`;
    ctx.fillText(pos === 1 ? 'YOU WIN!' : `FINISHED ${ordinal(pos).toUpperCase()}`, VIEW.width / 2, 130);
    ctx.fillStyle = '#e8eef4';
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText(`Total time ${formatLapTime(race.player.finishMs)}   ·   Best lap ${formatLapTime(race.player.bestLapMs)}`, VIEW.width / 2, 168);
    // Results table.
    const tx = VIEW.width / 2 - 260;
    const ty = 210;
    panel(tx, ty, 520, 44 + order.length * 44, pal);
    ctx.font = `700 19px ${FONT}`;
    order.forEach((car, i) => {
      const y = ty + 44 + i * 44;
      ctx.fillStyle = car.def.color;
      ctx.beginPath();
      ctx.arc(tx + 34, y - 6, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.hudText;
      ctx.textAlign = 'left';
      const label = car === race.player ? 'YOU' : car.def.name;
      ctx.fillText(`${ordinal(i + 1)}  ${label}`, tx + 54, y);
      ctx.textAlign = 'right';
      const time = car.finished ? formatLapTime(car.finishMs)
        : `LAP ${Math.min(car.lap, TOTAL_LAPS)} / ${TOTAL_LAPS}`;
      ctx.fillText(time, tx + 500, y);
      ctx.textAlign = 'center';
    });
    drawButton('again', VIEW.width / 2 - 160, 500, 320, 58, 'RACE AGAIN', true, pal);
    drawButton('menu', VIEW.width / 2 - 160, 572, 320, 58, 'MAIN MENU', false, pal);
    ctx.textAlign = 'left';
  }

  // ---- main draw ------------------------------------------------------

  function draw(view) {
    const pal = paletteOf(view);
    const { race } = view;
    buttons = [];
    // Camera: smooth-follow the player, clamped to the map.
    const player = race.player;
    const targetX = player.x - VIEW.width / 2 / CAMERA_SCALE;
    const targetY = player.y - VIEW.height / 2 / CAMERA_SCALE;
    if (!camInit) {
      camX = targetX; camY = targetY; camInit = true;
    } else {
      camX += (targetX - camX) * 0.12;
      camY += (targetY - camY) * 0.12;
    }
    const maxX = race.track.world.width - VIEW.width / CAMERA_SCALE;
    const maxY = race.track.world.height - VIEW.height / CAMERA_SCALE;
    camX = Math.max(-80, Math.min(maxX + 80, camX));
    camY = Math.max(-80, Math.min(maxY + 80, camY));

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = pal.grass;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.setTransform(CAMERA_SCALE, 0, 0, CAMERA_SCALE, -camX * CAMERA_SCALE, -camY * CAMERA_SCALE);
    drawGround(view, pal);
    drawTrack(view, pal);
    for (const car of race.cars) drawCar(car, pal, car === player);
    drawSmoke(view, pal);
    drawSpeedLines(view);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    if (view.screen === SCREEN_TITLE) {
      drawHud(view, pal);
      drawTitle(view, pal);
    } else if (view.screen === SCREEN_HOWTO) {
      drawHud(view, pal);
      drawHowTo(view, pal);
    } else if (view.screen === SCREEN_PAUSED) {
      drawHud(view, pal);
      drawPaused(view, pal);
    } else if (view.screen === SCREEN_OVER) {
      drawHud(view, pal);
      drawResults(view, pal);
    } else {
      drawHud(view, pal);
    }
  }

  return {
    draw,
    /** Button under canvas point (x, y), or null. */
    hitButton(x, y) {
      for (const b of buttons) {
        if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.name;
      }
      return null;
    },
  };
}
