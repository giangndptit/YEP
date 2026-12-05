import { describe, it, expect, vi } from 'vitest';

vi.mock('../draw/LotteryScene.jsx', () => ({ default: () => null }));
vi.mock('canvas-confetti', () => ({ default: vi.fn() }));
vi.mock('../draw/sound.js', () => ({ createDrawMusic: () => ({}) }));
import { fitCodeGrid, CODE_GRID, LIST_W, LIST_H } from './DrawPage.jsx';

// Height the grid really occupies, from the same box model theme.css applies:
// line (fontSize*1.32) + vertical padding, plus the row gap between rows.
function usedHeight({ fontSize, cols }, n) {
  const rows = Math.ceil(n / cols);
  const cellH = fontSize * CODE_GRID.lineHeight + 2 * CODE_GRID.padY;
  return rows * cellH + (rows - 1) * CODE_GRID.gapY;
}

const names = ['nguyen.anhtuan', 'nd.giang1', 'hm.trang', 'cj.hong', 'dung.pt1', 'tran.thimai', 'le.vanhung'];
const typical = (n) => Array.from({ length: n }, (_, i) => `${names[i % names.length]}${i}`);

describe('fitCodeGrid', () => {
  it('row height matches the CSS box model (line + 2×padding + gap)', () => {
    expect(CODE_GRID.lineHeight).toBe(1.32);
    const g = fitCodeGrid(['a1', 'b2'], 400, 830);
    expect(g.rowH).toBeCloseTo(g.fontSize * 1.32 + 2 * CODE_GRID.padY + CODE_GRID.gapY);
  });

  it('150 codes of ~14 characters fit the panel without scrolling, legibly', () => {
    const codes = Array.from({ length: 150 }, (_, i) => `nguyen.anh${String(i).padStart(4, '0')}`);
    expect(codes[0]).toHaveLength(14);
    const g = fitCodeGrid(codes);
    expect(usedHeight(g, 150)).toBeLessThanOrEqual(LIST_H);
    expect(g.fontSize).toBeGreaterThanOrEqual(9);
    expect(g.cols).toBeGreaterThanOrEqual(4);
  });

  it('149 typical codes + one 50-character code still fit, and the long one does not collapse the columns', () => {
    const codes = [...typical(149), 'a'.repeat(50)];
    const g = fitCodeGrid(codes);
    expect(usedHeight(g, 150)).toBeLessThanOrEqual(LIST_H);
    const without = fitCodeGrid(typical(150));
    expect(g).toEqual(without);
    expect(g.cols).toBeGreaterThanOrEqual(4);
  });

  it('columns fit the panel width for the 90th-percentile code length', () => {
    const codes = typical(150);
    const g = fitCodeGrid(codes);
    const lens = codes.map((c) => c.length).sort((a, b) => a - b);
    const p90 = lens[Math.floor(0.9 * (lens.length - 1))];
    const cellW = p90 * g.fontSize * CODE_GRID.charW + 2 * CODE_GRID.padX;
    expect(g.cols * cellW + (g.cols - 1) * CODE_GRID.gapX).toBeLessThanOrEqual(LIST_W);
  });

  it('uses at most 6 columns and a big font for few short codes', () => {
    const g = fitCodeGrid(['a1', 'b2', 'c3']);
    expect(g.cols).toBeLessThanOrEqual(6);
    expect(g.fontSize).toBe(20);
    const many = fitCodeGrid(Array.from({ length: 150 }, (_, i) => `u${i}`));
    expect(many.cols).toBeLessThanOrEqual(6);
    expect(usedHeight(many, 150)).toBeLessThanOrEqual(LIST_H);
  });

  it('fits whatever size it is given (measured panel)', () => {
    const codes = typical(150);
    const g = fitCodeGrid(codes, 410, 900);
    expect(usedHeight(g, 150)).toBeLessThanOrEqual(900);
  });
});
