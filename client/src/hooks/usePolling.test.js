import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePolling } from './usePolling.js';

describe('usePolling', () => {
  it('ignores a slow response that resolves after a newer one', async () => {
    const resolvers = [];
    const fn = vi.fn(() => new Promise((r) => resolvers.push(r)));
    const { result } = renderHook(() => usePolling(fn, 60000));
    let second;
    act(() => { second = result.current.refresh(); });
    await act(async () => { resolvers[1]('new'); await second; });
    expect(result.current.data).toBe('new');
    await act(async () => { resolvers[0]('old'); await Promise.resolve(); });
    expect(result.current.data).toBe('new');
  });
});
