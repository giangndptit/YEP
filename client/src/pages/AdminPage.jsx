import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { api, ApiError } from '../api.js';
import { usePolling } from '../hooks/usePolling.js';

export default function AdminPage() {
  // Stats/list stay live (draws happen on /draw); the textarea does not.
  const { data: state, refresh } = usePolling(api.adminState, 5000);
  const [text, setText] = useState('');
  const filled = useRef(false); // textarea filled from the server (first load / after save)
  const edited = useRef(false);
  const [publicUrl, setPublicUrl] = useState(window.location.origin);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const [lineErrors, setLineErrors] = useState([]);
  const [error, setError] = useState('');

  // Fill the textarea once, from the first state — never from later polls, so the
  // admin's unsaved edits are not overwritten.
  useEffect(() => {
    if (!state || filled.current) return;
    filled.current = true;
    if (!edited.current) setText(state.whitelist.join('\n'));
  }, [state]);

  useEffect(() => {
    api.config().then((c) => c?.publicUrl && setPublicUrl(c.publicUrl)).catch(() => {});
  }, []);

  async function save() {
    setSaving(true);
    setSaved(null);
    setLineErrors([]);
    setError('');
    try {
      const r = await api.setWhitelist(text);
      setSaved(r.count);
      const s = await refresh();
      if (s) {
        setText(s.whitelist.join('\n'));
        edited.current = false;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 400 && err.body?.errors) setLineErrors(err.body.errors);
      else setError('Không thể lưu danh sách');
    } finally {
      setSaving(false);
    }
  }

  async function resetWinners() {
    if (!window.confirm('Xóa toàn bộ kết quả quay? Mọi người sẽ quay lại danh sách quay.')) return;
    setError('');
    try {
      await api.resetWinners();
      await refresh();
    } catch {
      setError('Không thể reset');
    }
  }

  const won = new Set((state?.winners ?? []).map((w) => w.code));

  return (
    <main className="admin">
      <header className="hero">
        <p className="eyebrow">YEP LUCKY DRAW</p>
        <h1 className="title">Quản trị</h1>
      </header>

      <div className="admin-grid">
        <section className="card">
          <h2>Danh sách quay thưởng</h2>
          <label htmlFor="whitelist" className="muted">Danh sách mã (mỗi dòng một mã)</label>
          <textarea id="whitelist" rows={12} value={text} onChange={(e) => { edited.current = true; setText(e.target.value); }} />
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
            <div><dt>Trong danh sách</dt><dd>{state?.whitelist.length ?? 0}</dd></div>
            <div><dt>Đã trúng</dt><dd>{state?.winners.length ?? 0}</dd></div>
            <div><dt>Còn lại</dt><dd>{state?.candidates.length ?? 0}</dd></div>
          </dl>
          <ul className="code-list">
            {(state?.whitelist ?? []).map((c) => (
              <li key={c} className={won.has(c) ? 'code is-in' : 'code'}>
                {c}{won.has(c) && <span aria-label="đã trúng"> ★</span>}
              </li>
            ))}
          </ul>
        </section>

        <section className="card qr-card" id="qr-card">
          <h2>Mã QR xem kết quả</h2>
          <div className="qr-box"><QRCodeSVG value={publicUrl} size={320} marginSize={2} /></div>
          <p className="qr-url">{publicUrl}</p>
          <button className="no-print" onClick={() => window.print()}>In mã QR</button>
        </section>

        <section className="card no-print">
          <h2>Thao tác</h2>
          <div className="actions">
            <button onClick={resetWinners}>Reset kết quả quay</button>
            <Link className="link-btn" to="/draw">Đến trang quay thưởng</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
