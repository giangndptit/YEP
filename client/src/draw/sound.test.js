import { describe, it, expect, vi, afterEach } from 'vitest';
import { hasAudio } from './sound.js';

function mockFetch(status, contentType) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': contentType }),
    body: null,
  });
}

describe('hasAudio', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses a ranged GET and accepts a 206 audio response', async () => {
    const f = mockFetch(206, 'audio/mpeg');
    vi.stubGlobal('fetch', f);
    expect(await hasAudio('/assets/music/draw.mp3')).toBe(true);
    const [, opts] = f.mock.calls[0];
    expect(opts.method ?? 'GET').toBe('GET');
    expect(opts.headers.Range).toBe('bytes=0-1');
  });

  it('rejects the SPA/html fallback for a missing file', async () => {
    vi.stubGlobal('fetch', mockFetch(200, 'text/html'));
    expect(await hasAudio('/assets/music/win.mp3')).toBe(false);
  });

  it('returns false when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await hasAudio('/x.mp3')).toBe(false);
  });
});
