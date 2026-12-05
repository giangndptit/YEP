import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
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
