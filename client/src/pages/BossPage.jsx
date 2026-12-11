import { useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLiveState } from '../hooks/useLiveState.js';
import { computeTimeline } from '../draw/timeline.js';
import WinnerList from '../components/WinnerList.jsx';

// /boss: unauthenticated remote control for the boss, in Korean. The draw itself is
// shown on the projector (/ on a computer); this page only starts and confirms it.
export const KO = {
  connecting: '연결 중…',
  reconnecting: '연결이 끊겼습니다. 다시 연결하는 중…',
  remaining: '남은 인원',
  winnersCount: '당첨자',
  people: '명',
  draw: '추첨 시작',
  drawing: '추첨 중…',
  watch: '화면을 확인해 주세요',
  winner: '당첨자',
  confirm: '당첨 확정',
  confirmed: '확정되었습니다',
  noneLeft: '추첨할 인원이 없습니다',
  failed: '오류가 발생했습니다. 다시 시도해 주세요',
  winnerList: '당첨자 목록',
  empty: '아직 당첨자가 없습니다',
};

// When the projector's show for `code` ends (ms since epoch).
const showEnd = (code, from = Date.now()) => from + computeTimeline(code).totalMs;

export default function BossPage() {
  const { state, event, connected } = useLiveState();
  const [reveal, setReveal] = useState(null); // { code, at }: hide the code until the show ends
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lastConfirmed, setLastConfirmed] = useState(null);

  const pending = state?.pending ?? null;

  // A draw started elsewhere (admin /draw) is just starting on the projector too.
  useEffect(() => {
    if (event?.type !== 'draw' || !event.state.pending) return;
    const code = event.state.pending.code;
    setReveal((r) => (r?.code === code ? r : { code, at: showEnd(code) }));
    setLastConfirmed(null);
  }, [event]);

  // Re-render when the show ends.
  useEffect(() => {
    if (!reveal) return undefined;
    const ms = reveal.at - Date.now();
    if (ms <= 0) return undefined;
    const t = setTimeout(() => setNow(Date.now()), ms + 50);
    return () => clearTimeout(t);
  }, [reveal]);

  async function onDraw() {
    setBusy(true);
    setError('');
    setLastConfirmed(null);
    const t0 = Date.now();
    try {
      const r = await api.bossDraw();
      const code = r.pending.code;
      setReveal((cur) => (cur?.code === code ? cur : { code, at: showEnd(code, t0) }));
      setNow(Date.now());
    } catch (err) {
      const code = err instanceof ApiError ? err.body?.error : null;
      if (code === 'NO_CANDIDATES') setError(KO.noneLeft);
      else if (code !== 'PENDING_EXISTS') setError(KO.failed); // pending: live state shows it
    } finally {
      setBusy(false);
    }
  }

  async function onConfirm() {
    const code = pending?.code;
    setBusy(true);
    setError('');
    try {
      await api.bossConfirm();
      setLastConfirmed(code);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 409)) setError(KO.failed); // 409: already confirmed
    } finally {
      setBusy(false);
    }
  }

  const candidates = state?.candidates ?? [];
  const winners = state?.winners ?? [];
  // A pending we did not see start (page opened later) is shown at once.
  const showing = pending && reveal?.code === pending.code && now < reveal.at;

  let panel;
  if (!state) {
    panel = <p className="boss-status">{KO.connecting}</p>;
  } else if (pending && showing) {
    panel = (
      <>
        <div className="boss-spinner" aria-hidden="true" />
        <p className="boss-status">{KO.drawing}</p>
        <p className="boss-label">{KO.watch}</p>
      </>
    );
  } else if (pending) {
    panel = (
      <>
        <p className="boss-label">{KO.winner}</p>
        <p className="boss-code">{pending.code}</p>
        <button className="boss-btn confirm" onClick={onConfirm} disabled={busy}>{KO.confirm}</button>
      </>
    );
  } else {
    panel = (
      <>
        {lastConfirmed && (
          <p className="boss-label">{KO.confirmed}: <strong>{lastConfirmed}</strong></p>
        )}
        <button className="boss-btn" onClick={onDraw} disabled={busy || candidates.length === 0}>{KO.draw}</button>
        {candidates.length === 0 && <p className="boss-label">{KO.noneLeft}</p>}
      </>
    );
  }

  return (
    <main className="page boss" lang="ko">
      <header className="hero">
        <p className="eyebrow">YEAR END PARTY 2026</p>
        <h1 className="title">행운 추첨</h1>
      </header>

      {state && (
        <p className="boss-stats">
          <span>{KO.remaining} <strong>{candidates.length}</strong>{KO.people}</span>
          <span>{KO.winnersCount} <strong>{winners.length}</strong>{KO.people}</span>
        </p>
      )}

      <section className="card boss-panel" aria-live="polite">
        {panel}
        {error && <p className="error" role="alert">{error}</p>}
        {state && !connected && <p className="muted">{KO.reconnecting}</p>}
      </section>

      <section className="card">
        <h2>{KO.winnerList}</h2>
        {winners.length === 0 ? <p className="muted">{KO.empty}</p> : <WinnerList winners={winners} />}
      </section>
    </main>
  );
}
