import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { api, ApiError, REQUEST_TIMEOUT_MS } from './api.js';

// fetch that never answers but honours AbortSignal, like a lost response on venue Wi-Fi.
function hangingFetch() {
  return vi.fn((_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  }));
}

describe('api request timeout', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('uses a timeout of about 8 seconds', () => {
    expect(REQUEST_TIMEOUT_MS).toBe(8000);
  });

  it.each(['draw', 'confirm', 'adminState', 'state'])('%s() rejects with a TIMEOUT ApiError when the response never arrives', async (name) => {
    vi.stubGlobal('fetch', hangingFetch());
    const p = api[name]();
    const assertion = expect(p).rejects.toMatchObject({ name: 'ApiError', status: 0, body: { error: 'TIMEOUT' } });
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1);
    await assertion;
  });

  it('a fast response is returned normally and the timer is cleared', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: 1 }), { status: 200 })));
    await expect(api.state()).resolves.toEqual({ ok: 1 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps ApiError for HTTP errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'X' }), { status: 400 })));
    const err = await api.checkin('a').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(400);
  });
});
