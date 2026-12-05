import { describe, it, expect, vi, afterEach } from 'vitest';
import { hasAudio, createDrawMusic } from './sound.js';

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

// Fake <audio>: records play/pause and volume; play() can be made to reject (autoplay block).
class FakeAudio {
  static instances = [];
  static blockPlay = false;
  constructor(src) {
    this.src = src; this.paused = true; this.volume = 1; this.currentTime = 0; this.loop = false;
    this.duration = 2; this.muted = false;
    FakeAudio.instances.push(this);
  }
  play() {
    if (FakeAudio.blockPlay) return Promise.reject(new Error('NotAllowedError'));
    this.paused = false;
    return Promise.resolve();
  }
  pause() { this.paused = true; }
}

describe('createDrawMusic background mode', () => {
  const drawOf = () => FakeAudio.instances.find((a) => a.src.endsWith('draw.mp3'));

  function setup({ win = false } = {}) {
    FakeAudio.instances = [];
    FakeAudio.blockPlay = false;
    vi.stubGlobal('Audio', FakeAudio);
    vi.stubGlobal('fetch', vi.fn((url) => Promise.resolve({
      ok: true,
      headers: new Headers({ 'content-type': url.endsWith('draw.mp3') || win ? 'audio/mpeg' : 'text/html' }),
      body: null,
    })));
    vi.stubGlobal('AudioContext', undefined);
    return createDrawMusic();
  }

  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('loops draw.mp3 at background volume as soon as startBackground runs', async () => {
    const m = setup();
    expect(await m.startBackground()).toBe(true);
    const a = drawOf();
    expect(a.loop).toBe(true);
    expect(a.paused).toBe(false);
    expect(a.volume).toBeCloseTo(0.55);
  });

  it('reports a blocked autoplay as false and stays silent', async () => {
    const m = setup();
    await m.ready;
    FakeAudio.blockPlay = true;
    expect(await m.startBackground()).toBe(false);
    expect(drawOf().paused).toBe(true);
    expect(m.hasBackground()).toBe(true);
  });

  it('spin swells the running background without restarting it, stop returns to background level', async () => {
    const m = setup();
    await m.startBackground();
    const a = drawOf();
    a.currentTime = 42;
    vi.useFakeTimers();
    m.start();
    vi.advanceTimersByTime(600);
    expect(a.currentTime).toBe(42);
    expect(a.volume).toBeCloseTo(1);
    m.stop();
    vi.advanceTimersByTime(600);
    expect(a.paused).toBe(false);
    expect(a.volume).toBeCloseTo(0.55);
  });

  it('ducks the background under the win sound, then restores it', async () => {
    const m = setup({ win: true });
    await m.startBackground();
    const a = drawOf();
    vi.useFakeTimers();
    m.start();
    m.stop();
    m.fanfare();
    vi.advanceTimersByTime(400);
    expect(a.volume).toBeCloseTo(0.15);
    vi.advanceTimersByTime(2300 + 1300);
    expect(a.volume).toBeCloseTo(0.55);
    expect(a.paused).toBe(false);
  });

  it('dispose pauses everything and cancels a startBackground still in flight', async () => {
    const m = setup();
    await m.startBackground();
    m.dispose();
    expect(drawOf().paused).toBe(true);
    const pending = m.startBackground();
    m.dispose();
    expect(await pending).toBe(false);
    expect(drawOf().paused).toBe(true);
  });

  it('plays again after dispose (React StrictMode unmount/remount in dev)', async () => {
    const m = setup();
    await m.startBackground();
    m.dispose();
    expect(await m.startBackground()).toBe(true);
    expect(drawOf().paused).toBe(false);
  });
});
