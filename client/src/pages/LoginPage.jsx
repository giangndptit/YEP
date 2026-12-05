import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api.js';

function safeNext(next) {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/admin';
}

export default function LoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { token } = await api.login(username, password);
      localStorage.setItem('yep.adminToken', token);
      navigate(safeNext(params.get('next')), { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? 'Sai tên đăng nhập hoặc mật khẩu'
          : 'Không thể đăng nhập, vui lòng thử lại',
      );
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <header className="hero">
        <p className="eyebrow">YEP LUCKY DRAW</p>
        <h1 className="title">Quản trị</h1>
      </header>
      <form className="card checkin-form" onSubmit={onSubmit}>
        <label htmlFor="username">Tên đăng nhập</label>
        <input id="username" value={username} autoComplete="username" onChange={(e) => setUsername(e.target.value)} />
        <label htmlFor="password">Mật khẩu</label>
        <input id="password" type="password" value={password} autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} />
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={busy}>Đăng nhập</button>
      </form>
    </main>
  );
}
