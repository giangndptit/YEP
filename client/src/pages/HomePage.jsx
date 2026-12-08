import { api } from '../api.js';
import { usePolling } from '../hooks/usePolling.js';
import { useOptionalImage } from '../hooks/useOptionalImage.js';
import WinnerList from '../components/WinnerList.jsx';

export default function HomePage() {
  const hasLogo = useOptionalImage('/assets/logo.png');
  const { data } = usePolling(() => api.state(), 4000);
  const winners = data?.winners ?? [];

  return (
    <main className="page">
      <header className="hero">
        {hasLogo && <img className="hero-logo" src="/assets/logo.png" alt="Samsung SDS" />}
        <p className="eyebrow">YEAR END PARTY 2026</p>
        <h1 className="title">Solution Dev Group</h1>
      </header>

      <section className="card">
        <h2>Người trúng thưởng</h2>
        {data === null ? (
          <p className="muted">Đang tải…</p>
        ) : winners.length === 0 ? (
          <p className="muted">Chưa có người trúng thưởng. Kết quả sẽ hiện ở đây ngay khi được công bố.</p>
        ) : (
          <WinnerList winners={winners} />
        )}
      </section>
    </main>
  );
}
