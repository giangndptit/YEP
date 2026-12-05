import { useState } from 'react';
import { api, ApiError } from '../api.js';
import { usePolling } from '../hooks/usePolling.js';
import CodeList from '../components/CodeList.jsx';
import WinnerList from '../components/WinnerList.jsx';

const KEY = 'yep.myCode';
const CODE_RE = /^[a-z0-9.]{1,50}$/;
const MESSAGES = {
  INVALID_CODE: 'Mã nhân viên chỉ gồm chữ a–z, số 0–9 và dấu chấm, tối đa 50 ký tự',
  NOT_IN_WHITELIST: 'Mã nhân viên không có trong danh sách khách mời',
  ALREADY_CHECKED_IN: 'Mã này đã được điểm danh',
};
const GENERIC = 'Có lỗi xảy ra, vui lòng thử lại';

export default function CheckinPage() {
  const [myCode, setMyCode] = useState(() => localStorage.getItem(KEY));
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const { data } = usePolling(() => api.state(myCode || undefined), 4000);

  // Server says this stored code is not checked in (e.g. after a reset): drop it.
  const stale = myCode && data && data.me && !data.me.checkedIn;
  if (stale) {
    localStorage.removeItem(KEY);
    setMyCode(null);
  }

  async function submit(e) {
    e.preventDefault();
    const code = input.trim().toLowerCase();
    if (!CODE_RE.test(code)) {
      setError(MESSAGES.INVALID_CODE);
      return;
    }
    setError('');
    setBusy(true);
    try {
      const r = await api.checkin(code);
      const saved = r?.code ?? code;
      localStorage.setItem(KEY, saved);
      setMyCode(saved);
    } catch (err) {
      const key = err instanceof ApiError ? err.body?.error : null;
      setError(MESSAGES[key] ?? GENERIC);
    } finally {
      setBusy(false);
    }
  }

  const checkins = data?.checkins ?? [];
  const winners = data?.winners ?? [];

  return (
    <main className="page">
      <header className="hero">
        <p className="eyebrow">YEAR END PARTY 2026</p>
        <h1 className="title">Solution Dev Group</h1>
      </header>

      {!myCode ? (
        <form className="card checkin-form" onSubmit={submit}>
          <label htmlFor="code">Mã nhân viên</label>
          <input
            id="code"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="vd: nd.giang1"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck="false"
          />
          {error && <p className="error" role="alert">{error}</p>}
          <button type="submit" disabled={busy}>Điểm danh</button>
        </form>
      ) : (
        <p className="card success">
          Đã điểm danh thành công: <strong>{myCode}</strong>
        </p>
      )}

      {winners.length > 0 && (
        <section className="card">
          <h2>Người trúng thưởng</h2>
          <WinnerList winners={winners} />
        </section>
      )}

      <section className="card">
        <h2>Danh sách tham dự</h2>
        <p className="muted">{checkins.length} người đã điểm danh</p>
        <CodeList codes={checkins} highlight={myCode} />
      </section>
    </main>
  );
}
