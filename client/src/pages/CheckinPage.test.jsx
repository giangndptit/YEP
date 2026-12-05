import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../api.js', async () => {
  const actual = await vi.importActual('../api.js');
  return { ...actual, api: { checkin: vi.fn(), state: vi.fn() } };
});
import { api, ApiError } from '../api.js';
import CheckinPage from './CheckinPage.jsx';
import { routerFuture } from '../App.jsx';

function renderPage() {
  return render(
    <MemoryRouter future={routerFuture}>
      <CheckinPage />
    </MemoryRouter>,
  );
}
const emptyState = { checkins: [], winners: [], me: null };

beforeEach(() => {
  vi.clearAllMocks();
  api.state.mockResolvedValue(emptyState);
});

describe('CheckinPage', () => {
  it('shows the form when no code is stored', async () => {
    renderPage();
    expect(await screen.findByRole('button', { name: 'Điểm danh' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Mã nhân viên/)).toBeInTheDocument();
  });

  it('checks in, stores normalized code and hides the form', async () => {
    api.checkin.mockResolvedValue({ code: 'nd.giang1' });
    renderPage();
    await userEvent.type(await screen.findByLabelText(/Mã nhân viên/), ' ND.Giang1 ');
    await userEvent.click(screen.getByRole('button', { name: 'Điểm danh' }));
    expect(await screen.findByRole('heading', { name: 'Danh sách tham dự' })).toBeInTheDocument();
    expect(api.checkin).toHaveBeenCalledWith('nd.giang1');
    expect(localStorage.getItem('yep.myCode')).toBe('nd.giang1');
    expect(screen.queryByRole('button', { name: 'Điểm danh' })).not.toBeInTheDocument();
  });

  it('shows server error and keeps storage empty', async () => {
    api.checkin.mockRejectedValue(new ApiError(400, { error: 'ALREADY_CHECKED_IN' }));
    renderPage();
    await userEvent.type(await screen.findByLabelText(/Mã nhân viên/), 'nd.giang1');
    await userEvent.click(screen.getByRole('button', { name: 'Điểm danh' }));
    expect(await screen.findByText('Mã này đã được điểm danh')).toBeInTheDocument();
    expect(localStorage.getItem('yep.myCode')).toBeNull();
  });

  it('rejects invalid code client-side without calling the API', async () => {
    renderPage();
    await userEvent.type(await screen.findByLabelText(/Mã nhân viên/), 'nd giang');
    await userEvent.click(screen.getByRole('button', { name: 'Điểm danh' }));
    expect(await screen.findByText(/chỉ gồm chữ a–z/)).toBeInTheDocument();
    expect(api.checkin).not.toHaveBeenCalled();
  });

  it('clears a stale stored code when server says not checked in', async () => {
    localStorage.setItem('yep.myCode', 'nd.giang1');
    api.state.mockResolvedValue({ checkins: [], winners: [], me: { code: 'nd.giang1', checkedIn: false } });
    renderPage();
    expect(await screen.findByRole('button', { name: 'Điểm danh' })).toBeInTheDocument();
    expect(localStorage.getItem('yep.myCode')).toBeNull();
  });

  it('highlights my code and lists winners', async () => {
    localStorage.setItem('yep.myCode', 'nd.giang1');
    api.state.mockResolvedValue({
      checkins: ['hm.trang', 'nd.giang1'],
      winners: ['hm.trang'],
      me: { code: 'nd.giang1', checkedIn: true },
    });
    renderPage();
    const me = await screen.findByText('nd.giang1', { selector: 'li' });
    expect(me).toHaveClass('is-me');
    const section = screen.getByRole('heading', { name: 'Người trúng thưởng' }).closest('section');
    await waitFor(() => expect(section).toHaveTextContent('hm.trang'));
  });

  it('old poll data for code A must not wipe a fresh check-in of B', async () => {
    localStorage.setItem('yep.myCode', 'a.old');
    const oldA = { checkins: [], winners: [], me: { code: 'a.old', checkedIn: false } };
    // Data about A keeps arriving (slow/in-flight polls); B's own state never arrives.
    api.state.mockImplementation((code) => (code === 'b.new' ? new Promise(() => {}) : Promise.resolve(oldA)));
    api.checkin.mockResolvedValue({ code: 'b.new' });
    renderPage();
    await userEvent.type(await screen.findByLabelText(/Mã nhân viên/), 'b.new');
    await userEvent.click(screen.getByRole('button', { name: 'Điểm danh' }));
    expect(await screen.findByText('b.new', { selector: 'strong' })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 50));
    expect(localStorage.getItem('yep.myCode')).toBe('b.new');
    expect(screen.queryByRole('button', { name: 'Điểm danh' })).not.toBeInTheDocument();
  });

  it('refreshes right after a successful check-in so my highlight shows immediately', async () => {
    api.state.mockImplementation((code) => Promise.resolve(
      code === 'nd.giang1'
        ? { checkins: ['hm.trang', 'nd.giang1'], winners: [], me: { code: 'nd.giang1', checkedIn: true } }
        : { checkins: ['hm.trang'], winners: [], me: null },
    ));
    api.checkin.mockResolvedValue({ code: 'nd.giang1' });
    renderPage();
    await userEvent.type(await screen.findByLabelText(/Mã nhân viên/), 'nd.giang1');
    await userEvent.click(screen.getByRole('button', { name: 'Điểm danh' }));
    const me = await screen.findByText('nd.giang1', { selector: 'li' }, { timeout: 1500 });
    expect(me).toHaveClass('is-me');
    expect(api.state).toHaveBeenCalledWith('nd.giang1');
  });

  it('shows the logo only when /assets/logo.png exists', async () => {
    renderPage();
    await screen.findByRole('button', { name: 'Điểm danh' });
    expect(screen.queryByAltText('Samsung SDS')).toBeNull(); // jsdom never loads images
  });

  it('renders /assets/logo.png in the header when it loads', async () => {
    vi.stubGlobal('Image', class {
      set src(v) { this.naturalWidth = 100; setTimeout(() => this.onload()); }
    });
    try {
      renderPage();
      const logo = await screen.findByAltText('Samsung SDS');
      expect(logo).toHaveAttribute('src', '/assets/logo.png');
      expect(logo.closest('header')).not.toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
