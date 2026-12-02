// Particles: tyre smoke from drifting and speed lines at high speed. Both are
// purely visual — they never change the race — and both are pooled so the
// game allocates nothing while racing.
const MAX_SMOKE = 240;

export function createParticles() {
  const smoke = [];
  for (let i = 0; i < MAX_SMOKE; i += 1) {
    smoke.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 8, active: false });
  }
  let cursor = 0;
  return {
    smoke,
    /** Spawn a puff at a rear wheel. */
    puff(x, y, vx, vy, size) {
      const p = smoke[cursor];
      cursor = (cursor + 1) % MAX_SMOKE;
      p.x = x; p.y = y;
      p.vx = vx + (Math.random() - 0.5) * 24;
      p.vy = vy + (Math.random() - 0.5) * 24;
      p.life = 0.55 + Math.random() * 0.35;
      p.max = p.life;
      p.size = size;
      p.active = true;
    },
    /** Advance all live puffs one step. */
    step(dt) {
      for (const p of smoke) {
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) { p.active = false; continue; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.size += 26 * dt;
      }
    },
  };
}
