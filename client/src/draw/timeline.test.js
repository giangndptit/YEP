import { describe, it, expect } from 'vitest';
import { computeTimeline } from './timeline.js';

describe('computeTimeline', () => {
  it('computes timings for hm.trang', () => {
    const t = computeTimeline('hm.trang', () => 0.5);
    expect(t.spinMs).toBe(2500);
    expect(t.dropIntervalMs).toBe(750);
    expect(t.drops.map((d) => d.index).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    t.drops.forEach((d, k) => expect(d.atMs).toBe(2500 + k * 750));
    expect(t.arrangeAtMs).toBe(9100);
    expect(t.celebrateAtMs).toBe(10600);
    expect(t.totalMs).toBe(12600);
  });
  it('clamps interval', () => {
    expect(computeTimeline('a'.repeat(50)).dropIntervalMs).toBe(250);
    expect(computeTimeline('ab').dropIntervalMs).toBe(1200);
  });
});
