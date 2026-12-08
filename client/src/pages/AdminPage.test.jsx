import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

vi.mock('../api.js', async () => {
  const actual = await vi.importActual('../api.js');
  return {
    ...actual,
    api: { adminState: vi.fn(), setWhitelist: vi.fn(), resetWinners: vi.fn(), config: vi.fn(), login: vi.fn() },
  };
});
import { api, ApiError } from '../api.js';
import AdminPage from './AdminPage.jsx';
import LoginPage from './LoginPage.jsx';
import RequireAdmin from '../components/RequireAdmin.jsx';
import { routerFuture } from '../App.jsx';

const state = {
  whitelist: ['a1', 'b2', 'c3'],
  winners: [{ code: 'b2', confirmedAt: 1 }],
  pending: null,
  candidates: ['a1', 'c3'],
};

function renderAdmin() {
  return render(
    <MemoryRouter future={routerFuture}>
      <AdminPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  api.adminState.mockResolvedValue(state);
  api.config.mockResolvedValue({ publicUrl: null });
});

describe('AdminPage', () => {
  it('prefills whitelist and shows stats, marks winners, no check-in UI', async () => {
    renderAdmin();
    const ta = await screen.findByLabelText(/Danh sách mã/);
    await waitFor(() => expect(ta).toHaveValue('a1\nb2\nc3'));
    const stat = (label) => screen.getByText(label).closest('div').querySelector('dd');
    expect(stat('Trong danh sách')).toHaveTextContent('3');
    expect(stat('Đã trúng')).toHaveTextContent('1');
    expect(stat('Còn lại')).toHaveTextContent('2');
    expect(screen.getByText('b2', { selector: 'li' })).toHaveClass('is-in');
    expect(screen.getByText('a1', { selector: 'li' })).not.toHaveClass('is-in');
    expect(screen.queryByText(/điểm danh/i)).toBeNull();
    expect(screen.getAllByRole('button', { name: /Reset/ }).map((b) => b.textContent)).toEqual(['Reset kết quả quay']);
  });

  it('lists invalid lines on 400', async () => {
    api.setWhitelist.mockRejectedValue(new ApiError(400, { errors: [{ line: 2, value: 'bad code' }] }));
    renderAdmin();
    await screen.findByLabelText(/Danh sách mã/);
    await userEvent.click(screen.getByRole('button', { name: 'Lưu danh sách' }));
    expect(await screen.findByText('Dòng 2: bad code')).toBeInTheDocument();
  });

  it('shows saved count and refreshes state', async () => {
    api.setWhitelist.mockResolvedValue({ count: 3 });
    renderAdmin();
    await screen.findByLabelText(/Danh sách mã/);
    await userEvent.click(screen.getByRole('button', { name: 'Lưu danh sách' }));
    expect(await screen.findByText('Đã lưu 3 mã')).toBeInTheDocument();
    expect(api.adminState).toHaveBeenCalledTimes(2);
  });

  it('resets winners only after confirm', async () => {
    api.resetWinners.mockResolvedValue({ ok: true });
    renderAdmin();
    await screen.findByLabelText(/Danh sách mã/);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await userEvent.click(screen.getByRole('button', { name: 'Reset kết quả quay' }));
    await waitFor(() => expect(api.resetWinners).toHaveBeenCalledTimes(1));
    confirm.mockReturnValue(false);
    api.resetWinners.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Reset kết quả quay' }));
    expect(api.resetWinners).not.toHaveBeenCalled();
    confirm.mockRestore();
  });
});

describe('AdminPage polling', () => {
  afterEach(() => vi.useRealTimers());

  it('polls admin state every 5 s for stats without overwriting the textarea being edited', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    renderAdmin();
    const ta = await screen.findByLabelText(/Danh sách mã/);
    await waitFor(() => expect(ta).toHaveValue('a1\nb2\nc3'));
    await userEvent.type(ta, '\nd4');
    api.adminState.mockResolvedValue({
      ...state,
      whitelist: ['a1', 'b2', 'c3', 'zz'],
      winners: [{ code: 'b2', confirmedAt: 1 }, { code: 'a1', confirmedAt: 2 }],
      candidates: ['c3', 'zz'],
    });
    await act(async () => { vi.advanceTimersByTime(5000); });
    const stat = (label) => screen.getByText(label).closest('div').querySelector('dd');
    await waitFor(() => expect(stat('Đã trúng')).toHaveTextContent('2'));
    expect(stat('Trong danh sách')).toHaveTextContent('4');
    expect(ta).toHaveValue('a1\nb2\nc3\nd4');
  });
});

describe('AdminPage whitelist save', () => {
  afterEach(() => vi.restoreAllMocks());

  async function editTo(value) {
    renderAdmin();
    const ta = await screen.findByLabelText(/Danh sách mã/);
    await waitFor(() => expect(ta).toHaveValue('a1\nb2\nc3'));
    await userEvent.clear(ta);
    if (value) await userEvent.type(ta, value);
  }

  it('saves without a confirm prompt and refills the textarea from the server', async () => {
    api.setWhitelist.mockResolvedValue({ count: 2 });
    const confirm = vi.spyOn(window, 'confirm');
    await editTo('C3\nnew9');
    api.adminState.mockResolvedValue({ ...state, whitelist: ['c3', 'new9'], candidates: ['c3', 'new9'] });
    await userEvent.click(screen.getByRole('button', { name: 'Lưu danh sách' }));
    await waitFor(() => expect(screen.getByLabelText(/Danh sách mã/)).toHaveValue('c3\nnew9'));
    expect(api.setWhitelist).toHaveBeenCalledWith('C3\nnew9');
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe('RequireAdmin + LoginPage', () => {
  function renderApp(path) {
    return render(
      <MemoryRouter initialEntries={[path]} future={routerFuture}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/admin" element={<RequireAdmin><div>ADMIN-OK</div></RequireAdmin>} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('redirects to login without token, then back after login', async () => {
    api.login.mockResolvedValue({ token: 't' });
    renderApp('/admin');
    await userEvent.type(await screen.findByLabelText('Tên đăng nhập'), 'u');
    await userEvent.type(screen.getByLabelText('Mật khẩu'), 'p');
    await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByText('ADMIN-OK')).toBeInTheDocument();
    expect(localStorage.getItem('yep.adminToken')).toBe('t');
  });

  it('shows error on wrong credentials', async () => {
    api.login.mockRejectedValue(new ApiError(401, { error: 'UNAUTHORIZED' }));
    renderApp('/login');
    await userEvent.type(await screen.findByLabelText('Tên đăng nhập'), 'u');
    await userEvent.type(screen.getByLabelText('Mật khẩu'), 'p');
    await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByText('Sai tên đăng nhập hoặc mật khẩu')).toBeInTheDocument();
  });

  it('ignores unsafe next values', async () => {
    api.login.mockResolvedValue({ token: 't' });
    renderApp('/login?next=//evil.com');
    await userEvent.type(await screen.findByLabelText('Tên đăng nhập'), 'u');
    await userEvent.type(screen.getByLabelText('Mật khẩu'), 'p');
    await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByText('ADMIN-OK')).toBeInTheDocument();
  });
});
