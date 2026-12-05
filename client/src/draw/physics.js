const GRAVITY = -4;
const RESTITUTION = 0.8;
const WALL_FOLLOW = 3; // tangential coupling to wall surface velocity (1/s)
const MAX_SUBSTEP = 1 / 120;
const EPS = 1e-9;

export function createSim(balls, { radius = 1, ballRadius = 0.09 } = {}, rng = Math.random) {
  const lim = Math.max(0, radius - ballRadius);
  const minD = ballRadius * 2;
  const placed = [];
  const sim = { balls: [], radius, ballRadius };
  for (const b of balls) {
    let pos = null;
    for (let attempt = 0; attempt < 30; attempt++) {
      const p = [0, 0, 0];
      // rejection-sample a point in the ball of radius lim * 0.95
      do {
        p[0] = (rng() * 2 - 1) * lim * 0.95;
        p[1] = (rng() * 2 - 1) * lim * 0.95;
        p[2] = (rng() * 2 - 1) * lim * 0.95;
      } while (p[0] * p[0] + p[1] * p[1] + p[2] * p[2] > lim * lim * 0.9025);
      pos = p;
      if (placed.every((q) => (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2 >= minD * minD)) break;
    }
    placed.push(pos);
    sim.balls.push({
      id: b.id,
      pos,
      vel: [(rng() - 0.5) * 0.5, (rng() - 0.5) * 0.5, (rng() - 0.5) * 0.5],
    });
  }
  return sim;
}

function substep(sim, dt, spin) {
  const { balls, radius, ballRadius } = sim;
  const lim = radius - ballRadius;
  const follow = Math.min(1, WALL_FOLLOW * dt);

  for (const b of balls) {
    const p = b.pos;
    const v = b.vel;
    v[1] += GRAVITY * dt;
    p[0] += v[0] * dt;
    p[1] += v[1] * dt;
    p[2] += v[2] * dt;

    const d = Math.hypot(p[0], p[1], p[2]);
    if (d > lim) {
      const nx = p[0] / d, ny = p[1] / d, nz = p[2] / d;
      p[0] = nx * lim; p[1] = ny * lim; p[2] = nz * lim;
      const vn = v[0] * nx + v[1] * ny + v[2] * nz;
      if (vn > 0) {
        const k = (1 + RESTITUTION) * vn;
        v[0] -= k * nx; v[1] -= k * ny; v[2] -= k * nz;
      }
      // wall surface velocity = omega(z) x r = spin * (-y, x, 0); nudge tangential part toward it
      const wx = -spin * p[1], wy = spin * p[0];
      const rx = wx - v[0], ry = wy - v[1], rz = -v[2];
      const rn = rx * nx + ry * ny + rz * nz;
      v[0] += (rx - rn * nx) * follow;
      v[1] += (ry - rn * ny) * follow;
      v[2] += (rz - rn * nz) * follow;
    }
  }

  const minD = ballRadius * 2;
  const n = balls.length;
  for (let i = 0; i < n; i++) {
    const a = balls[i];
    for (let j = i + 1; j < n; j++) {
      const c = balls[j];
      let dx = c.pos[0] - a.pos[0];
      let dy = c.pos[1] - a.pos[1];
      let dz = c.pos[2] - a.pos[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= minD * minD) continue;
      let d = Math.sqrt(d2);
      if (d < EPS) { dx = 1; dy = 0; dz = 0; d = 1; } // coincident: arbitrary axis
      const nx = dx / d, ny = dy / d, nz = dz / d;
      const dist = d2 < EPS * EPS ? 0 : d;
      const push = (minD - dist) / 2;
      a.pos[0] -= nx * push; a.pos[1] -= ny * push; a.pos[2] -= nz * push;
      c.pos[0] += nx * push; c.pos[1] += ny * push; c.pos[2] += nz * push;
      const rvn = (c.vel[0] - a.vel[0]) * nx + (c.vel[1] - a.vel[1]) * ny + (c.vel[2] - a.vel[2]) * nz;
      if (rvn < 0) {
        const imp = (-(1 + RESTITUTION) * rvn) / 2;
        a.vel[0] -= imp * nx; a.vel[1] -= imp * ny; a.vel[2] -= imp * nz;
        c.vel[0] += imp * nx; c.vel[1] += imp * ny; c.vel[2] += imp * nz;
      }
    }
  }

  // separation may push balls past the wall: clamp again
  for (const b of balls) {
    const p = b.pos;
    const d = Math.hypot(p[0], p[1], p[2]);
    if (d > lim) {
      const s = lim / d;
      p[0] *= s; p[1] *= s; p[2] *= s;
    }
  }
}

export function stepSim(sim, dtSec, spinRadPerSec) {
  if (!(dtSec > 0)) return;
  const steps = Math.ceil(dtSec / MAX_SUBSTEP);
  const dt = dtSec / steps;
  for (let s = 0; s < steps; s++) substep(sim, dt, spinRadPerSec);
}

export function removeBall(sim, id) {
  const i = sim.balls.findIndex((b) => b.id === id);
  if (i >= 0) sim.balls.splice(i, 1);
}
