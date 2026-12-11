import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api.js', async () => {
  const actual = await vi.importActual('../api.js');
  return { ...actual, api: { bossDraw: vi.fn(), bossConfirm: vi.fn() } };
});
import { api, ApiError } from '../api.js';
import BossPage, { KO } from './BossPage.jsx';
import { computeTimeline } from '../draw/timeline.js';

class FakeES {
  static last = null;
  constructor(url) { this.url = url; FakeES.last = this; }
  close() {}
  push(type, s) { act(() => { this.onmessage?.({ data: JSON.stringify({ type, state: s }) }); }); }
}
const live = { candidates: ['a1', 'b2'], winners: [], pending: null };
const withPending = (code) => ({ ...live, pending: { code, drawnAt: 't' } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('EventSource', FakeES);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('BossPage', () => {
  it('is in Korean and shows remaining / winners counts', () => {
    render(<BossPage />);
    expect(screen.getByText(KO.connecting)).toBeInTheDocument();
    FakeES.last.push('state', { ...live, winners: ['c3'] });
    expect(screen.getByRole('button', { name: KO.draw })).toBeEnabled();
    const stats = document.querySelector('.boss-stats');
    expect(stats).toHaveTextContent('남은 인원 2명');
    expect(stats).toHaveTextContent('당첨자 1명');
    expect(screen.getByRole('main')).toHaveAttribute('lang', 'ko');
  });

  it('draw → hides the code while the projector plays → confirm', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const click = async (el) => { fireEvent.click(el); await act(async () => {}); };
    api.bossDraw.mockResolvedValue({ pending: { code: 'b2', drawnAt: 't' } });
    api.bossConfirm.mockResolvedValue({ winner: { code: 'b2' } });
    render(<BossPage />);
    FakeES.last.push('state', live);
    await click(screen.getByRole('button', { name: KO.draw }));
    expect(api.bossDraw).toHaveBeenCalledTimes(1);
    FakeES.last.push('draw', withPending('b2'));
    expect(screen.getByText(KO.drawing)).toBeInTheDocument();
    expect(screen.queryByText('b2')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();

    act(() => { vi.advanceTimersByTime(computeTimeline('b2').totalMs + 100); });
    expect(screen.getByText('b2', { selector: '.boss-code' })).toBeInTheDocument();
    await click(screen.getByRole('button', { name: KO.confirm }));
    expect(api.bossConfirm).toHaveBeenCalledTimes(1);
    FakeES.last.push('confirm', { candidates: ['a1'], winners: ['b2'], pending: null });
    expect(screen.getByRole('button', { name: KO.draw })).toBeInTheDocument();
    expect(screen.getByText(new RegExp(KO.confirmed))).toHaveTextContent('b2');
  });

  it('opened after a draw: shows the pending code and the confirm button at once', () => {
    render(<BossPage />);
    FakeES.last.push('state', withPending('a1'));
    expect(screen.getByText('a1', { selector: '.boss-code' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: KO.confirm })).toBeInTheDocument();
  });

  it('a draw started by the admin also waits for the show', () => {
    render(<BossPage />);
    FakeES.last.push('state', live);
    FakeES.last.push('draw', withPending('a1'));
    expect(screen.getByText(KO.drawing)).toBeInTheDocument();
  });

  it('nobody left: button disabled with a message', () => {
    render(<BossPage />);
    FakeES.last.push('state', { candidates: [], winners: ['a1'], pending: null });
    expect(screen.getByRole('button', { name: KO.draw })).toBeDisabled();
    expect(screen.getByText(KO.noneLeft)).toBeInTheDocument();
  });

  it('shows a Korean error when the draw fails, and allows retry', async () => {
    api.bossDraw.mockRejectedValue(new ApiError(0, { error: 'TIMEOUT' }));
    render(<BossPage />);
    FakeES.last.push('state', live);
    await userEvent.click(screen.getByRole('button', { name: KO.draw }));
    expect(await screen.findByRole('alert')).toHaveTextContent(KO.failed);
    expect(screen.getByRole('button', { name: KO.draw })).toBeEnabled();
  });

  it('PENDING_EXISTS is not an error (the live state already shows the pending)', async () => {
    api.bossDraw.mockRejectedValue(new ApiError(409, { error: 'PENDING_EXISTS', pending: { code: 'a1' } }));
    render(<BossPage />);
    FakeES.last.push('state', live);
    await userEvent.click(screen.getByRole('button', { name: KO.draw }));
    await waitFor(() => expect(api.bossDraw).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
