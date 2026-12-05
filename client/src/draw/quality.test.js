import { describe, it, expect } from 'vitest';
import { isLiteMode, canvasDpr } from './quality.js';

describe('draw quality', () => {
  it('?lite turns lite mode on, in any position / with any value', () => {
    expect(isLiteMode('?lite')).toBe(true);
    expect(isLiteMode('?lite=1')).toBe(true);
    expect(isLiteMode('?x=2&lite')).toBe(true);
    expect(isLiteMode('')).toBe(false);
    expect(isLiteMode('?light')).toBe(false);
    expect(isLiteMode('?lite=0')).toBe(false);
  });

  it('caps the canvas pixel ratio at 1.25, and 1 when degraded', () => {
    expect(canvasDpr(false)).toEqual([1, 1.25]);
    expect(canvasDpr(true)).toBe(1);
  });
});
