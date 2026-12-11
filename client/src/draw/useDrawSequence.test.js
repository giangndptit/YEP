import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDrawSequence } from './useDrawSequence.js';
import { ApiError } from '../api.js';

function setup(opts) {
  const phases = [];
  const hook = renderHook(() => {
    const s = useDrawSequence(opts);
    phases.push(s.phase);
    return s;
  });
  return { ...hook, phases };
}

describe('useDrawSequence', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('starts idle with no code', () => {
    const { result } = setup({ draw: vi.fn(), confirm: vi.fn() });
    expect(result.current.phase).toBe('idle');
    expect(result.current.code).toBeNull();
    expect(result.current.droppedCount).toBe(0);
    expect(result.current.error).toBeNull();
  });

  it('runs the full sequence after a successful draw and ends awaiting confirmation', async () => {
    const draw = vi.fn().mockResolvedValue({ pending: { code: 'hm.trang', drawnAt: 1 } });
    const { result, phases } = setup({ draw, confirm: vi.fn() });

    await act(() => result.current.start());
    expect(draw).toHaveBeenCalledTimes(1);
    expect(result.current.phase).toBe('spinning');
    expect(result.current.code).toBe('hm.trang');
    const { timeline } = result.current;
    expect(timeline.drops).toHaveLength(8);

    await act(async () => { vi.advanceTimersByTime(timeline.drops[0].atMs); });
    expect(result.current.phase).toBe('dropping');
    expect(result.current.droppedCount).toBe(1);

    await act(async () => { vi.advanceTimersByTime(timeline.arrangeAtMs - timeline.drops[0].atMs); });
    expect(result.current.phase).toBe('arranging');
    expect(result.current.droppedCount).toBe(8);

    await act(async () => { vi.advanceTimersByTime(timeline.celebrateAtMs - timeline.arrangeAtMs); });
    expect(result.current.phase).toBe('celebrating');

    await act(async () => { vi.advanceTimersByTime(timeline.totalMs - timeline.celebrateAtMs); });
    expect(result.current.phase).toBe('awaitingConfirm');
    expect(result.current.code).toBe('hm.trang');
    expect(result.current.droppedCount).toBe(8);
    expect(phases).toEqual(expect.arrayContaining(['spinning', 'dropping', 'arranging', 'celebrating']));
  });

  it('plays the FULL effect when QUAY SỐ finds a pending (e.g. our own lost draw response)', async () => {
    const draw = vi.fn().mockRejectedValue(
      new ApiError(409, { error: 'PENDING_EXISTS', pending: { code: 'cj.hong', drawnAt: 1 } }),
    );
    const { result, phases } = setup({ draw, confirm: vi.fn() });

    let r;
    await act(async () => { r = await result.current.start(); });
    expect(r).toBe(true);
    expect(result.current.phase).toBe('spinning');
    expect(result.current.code).toBe('cj.hong');
    expect(result.current.droppedCount).toBe(0);
    expect(result.current.error).toBeNull();

    // Still busy: a second click must not re-request.
    await act(async () => { await result.current.start(); });
    expect(draw).toHaveBeenCalledTimes(1);

    const { timeline } = result.current;
    await act(async () => { vi.advanceTimersByTime(timeline.drops[0].atMs); });
    expect(result.current.phase).toBe('dropping');
    await act(async () => { vi.advanceTimersByTime(timeline.arrangeAtMs - timeline.drops[0].atMs); });
    expect(result.current.phase).toBe('arranging');
    await act(async () => { vi.advanceTimersByTime(timeline.celebrateAtMs - timeline.arrangeAtMs); });
    expect(result.current.phase).toBe('celebrating');
    await act(async () => { vi.advanceTimersByTime(timeline.totalMs - timeline.celebrateAtMs); });
    expect(result.current.phase).toBe('awaitingConfirm');
    expect(result.current.code).toBe('cj.hong');
    expect(result.current.droppedCount).toBe(7);
    expect(phases).toEqual(expect.arrayContaining(['spinning', 'dropping', 'arranging', 'celebrating']));
  });

  it('a timed-out draw request is a normal failure: back to idle with an error, retry allowed', async () => {
    const draw = vi.fn()
      .mockRejectedValueOnce(new ApiError(0, { error: 'TIMEOUT' }))
      .mockRejectedValueOnce(new ApiError(409, { error: 'PENDING_EXISTS', pending: { code: 'hm.trang', drawnAt: 1 } }));
    const { result } = setup({ draw, confirm: vi.fn() });
    let r;
    await act(async () => { r = await result.current.start(); });
    expect(r).toBe(false);
    expect(result.current.requesting).toBe(false);
    expect(result.current.phase).toBe('idle');
    expect(result.current.error).toBe('Không thể quay số, vui lòng thử lại');
    // Retry: the server already holds the pending from the lost response -> full replay.
    await act(async () => { r = await result.current.start(); });
    expect(r).toBe(true);
    expect(result.current.phase).toBe('spinning');
    expect(result.current.code).toBe('hm.trang');
  });

  it('reports when nobody is left to draw', async () => {
    const draw = vi.fn().mockRejectedValue(new ApiError(409, { error: 'NO_CANDIDATES' }));
    const { result } = setup({ draw, confirm: vi.fn() });

    await act(() => result.current.start());
    expect(result.current.phase).toBe('idle');
    expect(result.current.code).toBeNull();
    expect(result.current.error).toBe('Không còn người nào để quay');
  });

  it('resumePending jumps straight to the arranged result', () => {
    const { result, phases } = setup({ draw: vi.fn(), confirm: vi.fn() });
    act(() => result.current.resumePending('nguyen.anhtuan'));
    expect(result.current.phase).toBe('awaitingConfirm');
    expect(result.current.code).toBe('nguyen.anhtuan');
    expect(result.current.droppedCount).toBe(14);
    expect(phases).not.toContain('spinning');
  });

  it('confirmResult calls confirm once and returns to idle', async () => {
    const draw = vi.fn().mockResolvedValue({ pending: { code: 'hm.trang', drawnAt: 1 } });
    const confirm = vi.fn().mockResolvedValue({ winner: { code: 'hm.trang' } });
    const { result } = setup({ draw, confirm });

    await act(() => result.current.start());
    await act(async () => { vi.advanceTimersByTime(result.current.timeline.totalMs); });
    expect(result.current.phase).toBe('awaitingConfirm');

    await act(() => result.current.confirmResult());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(result.current.phase).toBe('idle');
    expect(result.current.code).toBeNull();
    expect(result.current.droppedCount).toBe(0);
  });

  it('a failed confirm keeps the result awaiting confirmation with an error, and can be retried', async () => {
    const confirm = vi.fn()
      .mockRejectedValueOnce(new ApiError(0, { error: 'TIMEOUT' }))
      .mockResolvedValueOnce({ winner: { code: 'hm.trang' } });
    const { result } = setup({ draw: vi.fn(), confirm });
    act(() => result.current.resumePending('hm.trang'));

    await act(() => result.current.confirmResult());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(result.current.phase).toBe('awaitingConfirm');
    expect(result.current.code).toBe('hm.trang');
    expect(result.current.error).toBe('Không thể xác nhận, vui lòng thử lại');

    await act(() => result.current.confirmResult());
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(result.current.phase).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('confirm answered 409 (already confirmed by a lost response) returns to idle', async () => {
    const confirm = vi.fn().mockRejectedValue(new ApiError(409, { error: 'NO_PENDING' }));
    const { result } = setup({ draw: vi.fn(), confirm });
    act(() => result.current.resumePending('hm.trang'));
    await act(() => result.current.confirmResult());
    expect(result.current.phase).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('start() resolves whether the draw left idle', async () => {
    const draw = vi.fn()
      .mockRejectedValueOnce(new ApiError(500, { error: 'INTERNAL' }))
      .mockRejectedValueOnce(new ApiError(409, { error: 'NO_CANDIDATES' }))
      .mockResolvedValueOnce({ pending: { code: 'hm.trang', drawnAt: 1 } });
    const { result } = setup({ draw, confirm: vi.fn() });
    let r;
    await act(async () => { r = await result.current.start(); });
    expect(r).toBe(false);
    expect(result.current.phase).toBe('idle');
    expect(result.current.error).toBe('Không thể quay số, vui lòng thử lại');
    await act(async () => { r = await result.current.start(); });
    expect(r).toBe(false);
    await act(async () => { r = await result.current.start(); });
    expect(r).toBe(true);
    expect(result.current.phase).toBe('spinning');
  });

  it('exposes requesting while draw() is in flight and ignores repeat starts', async () => {
    let resolveDraw;
    const draw = vi.fn(() => new Promise((r) => { resolveDraw = r; }));
    const { result } = setup({ draw, confirm: vi.fn() });
    let first;
    act(() => { first = result.current.start(); });
    expect(result.current.requesting).toBe(true);
    let second;
    await act(async () => { second = await result.current.start(); });
    expect(second).toBeUndefined();
    await act(async () => { resolveDraw({ pending: { code: 'hm.trang', drawnAt: 1 } }); await first; });
    expect(await first).toBe(true);
    expect(result.current.requesting).toBe(false);
    expect(result.current.phase).toBe('spinning');
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it('ignores start() while a draw is in progress', async () => {
    const draw = vi.fn().mockResolvedValue({ pending: { code: 'hm.trang', drawnAt: 1 } });
    const { result } = setup({ draw, confirm: vi.fn() });
    await act(() => result.current.start());
    await act(() => result.current.start());
    expect(draw).toHaveBeenCalledTimes(1);
  });
});

describe('useDrawSequence viewer mode', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('play() runs the full effect without any request; clear() returns to idle', () => {
    const draw = vi.fn();
    const { result } = renderHook(() => useDrawSequence({ draw, confirm: vi.fn() }));
    act(() => result.current.play('ab'));
    expect(result.current.phase).toBe('spinning');
    expect(result.current.code).toBe('ab');
    act(() => { vi.advanceTimersByTime(result.current.timeline.totalMs); });
    expect(result.current.phase).toBe('awaitingConfirm');
    expect(draw).not.toHaveBeenCalled();
    act(() => result.current.clear());
    expect(result.current.phase).toBe('idle');
    expect(result.current.code).toBeNull();
  });

  it('clear() mid-animation cancels the remaining timers', () => {
    const { result } = renderHook(() => useDrawSequence({ draw: vi.fn(), confirm: vi.fn() }));
    act(() => result.current.play('abc'));
    act(() => result.current.clear());
    act(() => { vi.advanceTimersByTime(60000); });
    expect(result.current.phase).toBe('idle');
  });
});
