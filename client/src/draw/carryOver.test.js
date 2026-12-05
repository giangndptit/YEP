import { describe, it, expect } from 'vitest';
import { carryOverStates } from './carryOver.js';
import { createSim } from './physics.js';
import { buildBallSet } from './balls.js';

const keysOf = (balls) => {
  const seen = {};
  return new Map(balls.map((b) => [b.id, `${b.char}#${(seen[b.char] = (seen[b.char] ?? -1) + 1)}`]));
};
const toWorld = (p) => ({ x: p[0], y: p[1], z: p[2] });

function rebuild(oldBalls, oldStates, newBalls) {
  const oldSim = createSim(oldBalls);
  const sim = createSim(newBalls);
  const states = carryOverStates({
    sim, keys: keysOf(newBalls), oldSim, oldKeys: keysOf(oldBalls), oldStates, makeCageState: (b) => ({ mode: 'cage', pos: toWorld(b.pos) }),
  });
  return { sim, states };
}

describe('carryOverStates (ball set rebuilt, e.g. on confirm)', () => {
  it('gives EVERY ball a state even when consecutive balls are out of the cage', () => {
    const balls = buildBallSet('dang.hung36');
    // balls 0,1,2 (a, a, b) and 6,7 consecutively in the tray, like after a draw
    const oldStates = new Map(balls.map((b) => [b.id, { mode: 'cage' }]));
    for (const id of [0, 1, 2, 6, 7]) oldStates.set(id, { mode: 'tray', slot: id });
    const { sim, states } = rebuild(balls, oldStates, buildBallSet('dang.hung36'));
    expect(states.size).toBe(balls.length);
    for (const b of balls) expect(states.get(b.id)).toBeDefined();
    for (const id of [0, 1, 2, 6, 7]) expect(states.get(id).mode).toBe('tray');
    // carried balls leave the physics sim; all others stay in it
    expect(sim.balls.map((b) => b.id).sort((a, b) => a - b)).toEqual(
      balls.map((b) => b.id).filter((id) => ![0, 1, 2, 6, 7].includes(id)),
    );
  });

  it('keeps cage positions of persisting balls and maps carried states by char key', () => {
    const oldBalls = buildBallSet('');
    const newBalls = buildBallSet('aa'); // extra "a" shifts every later id by one
    const oldStates = new Map(oldBalls.map((b) => [b.id, { mode: 'cage' }]));
    const bOld = oldBalls.find((b) => b.char === 'b').id;
    oldStates.set(bOld, { mode: 'return', tag: 'b-ball' });
    const { sim, states } = rebuild(oldBalls, oldStates, newBalls);
    const bNew = newBalls.find((b) => b.char === 'b').id;
    expect(bNew).toBe(bOld + 1);
    expect(states.get(bNew).tag).toBe('b-ball');
    expect(states.size).toBe(newBalls.length);
    expect(sim.balls.find((b) => b.id === bNew)).toBeUndefined();
  });
});
