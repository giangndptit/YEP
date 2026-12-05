import { describe, it, expect } from 'vitest';
import { buildBallSet } from './balls.js';
import { createSim, stepSim, removeBall } from './physics.js';

describe('physics', () => {
  it('keeps balls inside the cage with no NaN', () => {
    const sim = createSim(buildBallSet('nguyen.anhtuan'), { radius: 1, ballRadius: 0.09 });
    expect(sim.balls).toHaveLength(42);
    for (let i = 0; i < 600; i++) stepSim(sim, 1 / 60, 6);
    for (const b of sim.balls) {
      for (const v of [...b.pos, ...b.vel]) expect(Number.isNaN(v)).toBe(false);
      expect(Math.hypot(...b.pos)).toBeLessThanOrEqual(1 - 0.09 + 1e-6);
    }
  });
  it('survives a large dt and coincident balls', () => {
    const sim = createSim(buildBallSet('ab'), {});
    sim.balls[1].pos = [...sim.balls[0].pos];
    stepSim(sim, 0.5, 6);
    for (const b of sim.balls) for (const v of b.pos) expect(Number.isFinite(v)).toBe(true);
  });
  it('removeBall removes in place', () => {
    const sim = createSim(buildBallSet('ab'), {});
    const n = sim.balls.length;
    removeBall(sim, sim.balls[0].id);
    expect(sim.balls).toHaveLength(n - 1);
  });
});
