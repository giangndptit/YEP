import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

vi.mock('../api.js', async () => {
  const actual = await vi.importActual('../api.js');
  return {
    ...actual,
    api: { adminState: vi.fn(), setWhitelist: vi.fn(), reset: vi.fn(), config: vi.fn(), login: vi.fn() },
  };
});
import { api, ApiError } from '../api.js';
import AdminPage from './AdminPage.jsx';
import LoginPage from './LoginPage.jsx';
import RequireAdmin from '../components/RequireAdmin.jsx';
import { routerFuture } from '../App.jsx';

const state = {
  whitelist: ['a1', 'b2', 'c3'],
  checkins: [{ code: 'a1', checkedInAt: 1 }],
  winners: [],
  pending: null,
  candidates: ['a1'],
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
  it('prefills whitelist and shows stats', async () => {
    renderAdmin();
    const ta = await screen.findByLabelText(/Danh sách mã/);
    await waitFor(() => expect(ta).toHaveValue('a1\nb2\nc3'));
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
    api.reset.mockResolvedValue({ ok: true });
    renderAdmin();
    await screen.findByLabelText(/Danh sách mã/);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await userEvent.click(screen.getByRole('button', { name: 'Reset kết quả quay' }));
    await waitFor(() => expect(api.reset).toHaveBeenCalledWith({ checkins: false, winners: true }));
    confirm.mockReturnValue(false);
    api.reset.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Reset kết quả quay' }));
    expect(api.reset).not.toHaveBeenCalled();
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
      checkins: [{ code: 'a1', checkedInAt: 1 }, { code: 'b2', checkedInAt: 2 }],
    });
    await act(async () => { vi.advanceTimersByTime(5000); });
    const stat = (label) => screen.getByText(label).closest('div').querySelector('dd');
    await waitFor(() => expect(stat('Đã điểm danh')).toHaveTextContent('2'));
    expect(stat('Whitelist')).toHaveTextContent('4');
    expect(ta).toHaveValue('a1\nb2\nc3\nd4');
  });
});

describe('AdminPage whitelist save guard', () => {
  afterEach(() => vi.restoreAllMocks());

  const twoIn = { ...state, checkins: [{ code: 'a1', checkedInAt: 1 }, { code: 'b2', checkedInAt: 2 }] };

  async function editTo(value) {
    renderAdmin();
    const ta = await screen.findByLabelText(/Danh sách mã/);
    await waitFor(() => expect(ta).toHaveValue('a1\nb2\nc3'));
    await userEvent.clear(ta);
    if (value) await userEvent.type(ta, value);
  }

  it('asks before deleting check-ins of removed codes; cancel aborts the save', async () => {
    api.adminState.mockResolvedValue(twoIn);
    api.setWhitelist.mockResolvedValue({ count: 2 });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await editTo(' B2 \nc3');
    await userEvent.click(screen.getByRole('button', { name: 'Lưu danh sách' }));
    expect(confirm).toHaveBeenCalledWith(
      'Lưu danh sách mới sẽ xoá điểm danh của 1 người không còn trong danh sách. Tiếp tục?',
    );
    expect(api.setWhitelist).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    await userEvent.click(screen.getByRole('button', { name: 'Lưu danh sách' }));
    await waitFor(() => expect(api.setWhitelist).toHaveBeenCalledTimes(1));
  });

  it('counts every checked-in code that would be removed', async () => {
    api.adminState.mockResolvedValue(twoIn);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await editTo('c3');
    await userEvent.click(screen.getByRole('button', { name: 'Lưu danh sách' }));
    expect(confirm).toHaveBeenCalledWith(
      'Lưu danh sách mới sẽ xoá điểm danh của 2 người không còn trong danh sách. Tiếp tục?',
    );
  });

  it('does not ask when no checked-in code is removed', async () => {
    api.adminState.mockResolvedValue(twoIn);
    api.setWhitelist.mockResolvedValue({ count: 3 });
    const confirm = vi.spyOn(window, 'confirm');
    await editTo('A1\nb2\nnew9');
    await userEvent.click(screen.getByRole('button', { name: 'Lưu danh sách' }));
    await waitFor(() => expect(api.setWhitelist).toHaveBeenCalledTimes(1));
    expect(confirm).not.toHaveBeenCalled();
  });

  it('refills the textarea from the server after a successful save', async () => {
    api.setWhitelist.mockResolvedValue({ count: 2 });
    await editTo('C3\nnew9');
    api.adminState.mockResolvedValue({ ...state, whitelist: ['c3', 'new9'], checkins: [] });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await userEvent.click(screen.getByRole('button', { name: 'Lưu danh sách' }));
    await waitFor(() => expect(screen.getByLabelText(/Danh sách mã/)).toHaveValue('c3\nnew9'));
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
