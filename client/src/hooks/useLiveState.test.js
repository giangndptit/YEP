import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useLiveState } from './useLiveState.js';

class FakeEventSource {
  static last = null;
  constructor(url) { this.url = url; this.closed = false; FakeEventSource.last = this; }
  close() { this.closed = true; }
  emit(obj) { this.onmessage?.({ data: typeof obj === 'string' ? obj : JSON.stringify(obj) }); }
}

afterEach(() => vi.unstubAllGlobals());

describe('useLiveState', () => {
  it('connects to /api/events, exposes state and numbered events, closes on unmount', () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    const { result, unmount } = renderHook(() => useLiveState());
    const es = FakeEventSource.last;
    expect(es.url).toBe('/api/events');
    expect(result.current.state).toBeNull();
    const s1 = { candidates: ['a'], winners: [], pending: null };
    act(() => es.emit({ type: 'state', state: s1 }));
    expect(result.current.state).toEqual(s1);
    expect(result.current.event).toEqual({ id: 1, type: 'state', state: s1 });
    const s2 = { ...s1, pending: { code: 'a', drawnAt: 't' } };
    act(() => es.emit({ type: 'draw', state: s2 }));
    expect(result.current.event).toMatchObject({ id: 2, type: 'draw' });
    act(() => es.emit('not json'));
    act(() => es.emit({ type: 'x' }));
    expect(result.current.event.id).toBe(2);
    act(() => es.onerror?.());
    expect(result.current.connected).toBe(false);
    unmount();
    expect(es.closed).toBe(true);
  });

  it('does nothing without EventSource (old browsers / jsdom)', () => {
    vi.stubGlobal('EventSource', undefined);
    const { result } = renderHook(() => useLiveState());
    expect(result.current).toEqual({ state: null, event: null, connected: false });
  });
});
