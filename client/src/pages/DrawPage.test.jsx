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
