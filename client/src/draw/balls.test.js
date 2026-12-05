import { describe, it, expect } from 'vitest';
import { BALL_CHARS, buildBallSet, assignDrops } from './balls.js';

describe('balls', () => {
  const code = 'nguyen.anhtuan';
  it('buildBallSet has 42 balls, all chars, unique ids', () => {
    const set = buildBallSet(code);
    expect(set).toHaveLength(42);
    expect(new Set(set.map((b) => b.id)).size).toBe(42);
    for (const c of BALL_CHARS) expect(set.some((b) => b.char === c)).toBe(true);
  });
  it('assignDrops returns distinct ids matching code chars', () => {
    const set = buildBallSet(code);
    const ids = assignDrops(set, code);
    expect(ids).toHaveLength(14);
    expect(new Set(ids).size).toBe(14);
    ids.forEach((id, i) => expect(set.find((b) => b.id === id).char).toBe(code[i]));
  });
});
