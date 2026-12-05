import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// jsdom has no WebGL: replace the 3D scene, confetti and audio with inert mocks.
vi.mock('../draw/LotteryScene.jsx', () => ({ default: () => null }));
vi.mock('canvas-confetti', () => ({ default: vi.fn() }));
const music = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn(), fanfare: vi.fn(), ready: Promise.resolve() }));
vi.mock('../draw/sound.js', () => ({ createDrawMusic: () => music }));
vi.mock('../api.js', async () => {
  const actual = await vi.importActual('../api.js');
  return { ...actual, api: { adminState: vi.fn(), draw: vi.fn(), confirm: vi.fn() } };
});
import { api, ApiError } from '../api.js';
import DrawPage from './DrawPage.jsx';

const state = { whitelist: ['a1', 'b2'], checkins: [], winners: [], pending: null, candidates: ['a1', 'b2'] };

describe('DrawPage music', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.adminState.mockResolvedValue(state);
  });

  async function clickDraw() {
    const user = userEvent.setup();
    render(<DrawPage />);
    const btn = await screen.findByRole('button', { name: 'QUAY SỐ' });
    await waitFor(() => expect(btn).toBeEnabled());
    await user.click(btn);
  }

  it('stops the music when the draw request fails', async () => {
    api.draw.mockRejectedValue(new ApiError(500, { error: 'INTERNAL' }));
    await clickDraw();
    expect(music.start).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(music.stop).toHaveBeenCalled());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('stops the music when nobody is left to draw', async () => {
    api.draw.mockRejectedValue(new ApiError(409, { error: 'NO_CANDIDATES' }));
    await clickDraw();
    await waitFor(() => expect(music.stop).toHaveBeenCalled());
    expect(screen.getByRole('alert')).toHaveTextContent('Không còn người nào để quay');
  });

  it('keeps the music playing while a successful draw runs', async () => {
    api.draw.mockResolvedValue({ pending: { code: 'a1', drawnAt: 1 } });
    await clickDraw();
    await screen.findByText('Đang quay…');
    expect(music.start).toHaveBeenCalledTimes(1);
    expect(music.stop).not.toHaveBeenCalled();
  });

  it('replays the full effect with music when QUAY SỐ finds an existing pending', async () => {
    api.draw.mockRejectedValue(new ApiError(409, { error: 'PENDING_EXISTS', pending: { code: 'a1', drawnAt: 1 } }));
    await clickDraw();
    await screen.findByText('Đang quay…');
    expect(screen.queryByRole('button', { name: 'XÁC NHẬN KẾT QUẢ' })).toBeNull();
    expect(music.start).toHaveBeenCalledTimes(1);
    expect(music.stop).not.toHaveBeenCalled();
  });

  it('a timed-out draw re-enables QUAY SỐ, stops the music and shows an error', async () => {
    api.draw.mockRejectedValue(new ApiError(0, { error: 'TIMEOUT' }));
    await clickDraw();
    await waitFor(() => expect(music.stop).toHaveBeenCalled());
    expect(await screen.findByRole('alert')).toHaveTextContent('Không thể quay số');
    expect(screen.getByRole('button', { name: 'QUAY SỐ' })).toBeEnabled();
  });

  it('ignores repeat clicks while the draw request is in flight', async () => {
    let resolveDraw;
    api.draw.mockReturnValue(new Promise((r) => { resolveDraw = r; }));
    const user = userEvent.setup();
    render(<DrawPage />);
    const btn = await screen.findByRole('button', { name: 'QUAY SỐ' });
    await waitFor(() => expect(btn).toBeEnabled());
    await user.click(btn);
    expect(btn).toBeDisabled();
    await user.click(btn);
    resolveDraw({ pending: { code: 'a1', drawnAt: 1 } });
    await screen.findByText('Đang quay…');
    expect(api.draw).toHaveBeenCalledTimes(1);
    expect(music.start).toHaveBeenCalledTimes(1);
    expect(music.stop).not.toHaveBeenCalled();
  });
});

describe('DrawPage lite mode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.adminState.mockResolvedValue(state);
  });

  it('?lite switches the page to the static low-quality background', async () => {
    window.history.pushState({}, '', '/draw?lite');
    const { container } = render(<DrawPage />);
    await screen.findByRole('button', { name: 'QUAY SỐ' });
    expect(container.querySelector('.draw-root')).toHaveClass('is-lite');
    window.history.pushState({}, '', '/');
  });

  it('full quality by default', async () => {
    const { container } = render(<DrawPage />);
    await screen.findByRole('button', { name: 'QUAY SỐ' });
    expect(container.querySelector('.draw-root')).not.toHaveClass('is-lite');
  });
});

describe('DrawPage logo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.adminState.mockResolvedValue(state);
  });

  it('renders /assets/logo.png in the header when it loads', async () => {
    vi.stubGlobal('Image', class {
      set src(v) { this.naturalWidth = v.includes('logo') ? 100 : 0; setTimeout(() => (this.naturalWidth ? this.onload() : this.onerror())); }
    });
    try {
      render(<DrawPage />);
      const logo = await screen.findByAltText('Samsung SDS');
      expect(logo).toHaveAttribute('src', '/assets/logo.png');
      expect(logo.closest('header')).toHaveClass('draw-title');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
