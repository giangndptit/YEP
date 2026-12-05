import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { api, ApiError } from '../api.js';

export default function AdminPage() {
  const [state, setState] = useState(null);
  const [text, setText] = useState('');
  const [publicUrl, setPublicUrl] = useState(window.location.origin);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const [lineErrors, setLineErrors] = useState([]);
  const [error, setError] = useState('');

  const refresh = useCallback(async ({ fillText = false } = {}) => {
    try {
      const s = await api.adminState();
      setState(s);
      if (fillText) setText(s.whitelist.join('\n'));
    } catch {
      /* 401 is handled by api.js; other errors keep the previous state */
    }
  }, []);

  useEffect(() => {
    refresh({ fillText: true });
    api.config().then((c) => c?.publicUrl && setPublicUrl(c.publicUrl)).catch(() => {});
  }, [refresh]);

  async function save() {
    setSaving(true);
    setSaved(null);
    setLineErrors([]);
    setError('');
    try {
      const r = await api.setWhitelist(text);
      setSaved(r.count);
      await refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 400 && err.body?.errors) setLineErrors(err.body.errors);
      else setError('Không thể lưu danh sách');
    } finally {
      setSaving(false);
    }
  }

  async function reset(opts, message) {
    if (!window.confirm(message)) return;
    setError('');
    try {
      await api.reset(opts);
      await refresh();
    } catch {
      setError('Không thể reset');
    }
  }

  const checkedIn = new Set((state?.checkins ?? []).map((c) => c.code));

  return (
    <main className="admin">
      <header className="hero">
        <p className="eyebrow">YEP LUCKY DRAW</p>
        <h1 className="title">Quản trị</h1>
      </header>

      <div className="admin-grid">
        <section className="card">
          <h2>Danh sách mã nhân viên</h2>
          <label htmlFor="whitelist" className="muted">Danh sách mã (mỗi dòng một mã)</label>
          <textarea id="whitelist" rows={12} value={text} onChange={(e) => setText(e.target.value)} />
          <button onClick={save} disabled={saving}>Lưu danh sách</button>
          {saved !== null && <p className="success">Đã lưu {saved} mã</p>}
          {lineErrors.length > 0 && (
            <ul className="error-list">
              {lineErrors.map((e) => (
                <li key={`${e.line}:${e.value}`} className="error">Dòng {e.line}: {e.value}</li>
              ))}
            </ul>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </section>

        <section className="card">
          <h2>Thống kê</h2>
          <dl className="stats">
            <div><dt>Whitelist</dt><dd>{state?.whitelist.length ?? 0}</dd></div>
            <div><dt>Đã điểm danh</dt><dd>{state?.checkins.length ?? 0}</dd></div>
            <div><dt>Đã trúng</dt><dd>{state?.winners.length ?? 0}</dd></div>
          </dl>
          <ul className="code-list">
            {(state?.whitelist ?? []).map((c) => (
              <li key={c} className={checkedIn.has(c) ? 'code is-in' : 'code'}>
                {c}{checkedIn.has(c) && <span aria-label="đã điểm danh"> ✓</span>}
              </li>
            ))}
          </ul>
        </section>

        <section className="card qr-card" id="qr-card">
          <h2>Mã QR điểm danh</h2>
          <div className="qr-box"><QRCodeSVG value={publicUrl} size={320} marginSize={2} /></div>
          <p className="qr-url">{publicUrl}</p>
          <button className="no-print" onClick={() => window.print()}>In mã QR</button>
        </section>

        <section className="card no-print">
          <h2>Thao tác</h2>
          <div className="actions">
            <button onClick={() => reset({ checkins: true, winners: false }, 'Xóa toàn bộ điểm danh?')}>Reset điểm danh</button>
            <button onClick={() => reset({ checkins: false, winners: true }, 'Xóa toàn bộ kết quả quay?')}>Reset kết quả quay</button>
            <button onClick={() => reset({ checkins: true, winners: true }, 'Xóa toàn bộ điểm danh và kết quả quay?')}>Reset tất cả</button>
            <Link className="link-btn" to="/draw">Đến trang quay thưởng</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
