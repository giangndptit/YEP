import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { api } from '../api.js';
import { usePolling } from '../hooks/usePolling.js';
import CodeList from '../components/CodeList.jsx';
import WinnerList from '../components/WinnerList.jsx';
import { useDrawSequence } from '../draw/useDrawSequence.js';
import { buildBallSet } from '../draw/balls.js';
import { createDrawMusic } from '../draw/sound.js';

const LotteryScene = lazy(() => import('../draw/LotteryScene.jsx'));

const STAGE_W = 1920;
const STAGE_H = 1080;
const LIST_W = 400; // usable width of the attendee list
const LIST_H = 830;

// Probe an optional image; resolves to true only if it really is an image.
function useOptionalImage(url) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const img = new Image();
    img.onload = () => setOk(img.naturalWidth > 0);
    img.onerror = () => setOk(false);
    img.src = url;
  }, [url]);
  return ok;
}

// Scale the fixed 1920×1080 stage to fit the viewport.
function useStageScale() {
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return scale;
}

// Largest font size (px) that fits all codes in the attendee panel as a multi-column grid.
export function fitCodeGrid(codes, width = LIST_W, height = LIST_H) {
  const n = codes.length;
  if (n === 0) return { fontSize: 18, cols: 1 };
  const longest = Math.min(22, Math.max(...codes.map((c) => c.length)));
  for (let f = 20; f >= 10; f--) {
    const colW = longest * f * 0.6 + 22;
    const cols = Math.max(1, Math.min(4, Math.floor(width / colW)));
    const rows = Math.ceil(n / cols);
    if (rows * (f * 1.32 + 8) <= height) return { fontSize: f, cols };
  }
  return { fontSize: 10, cols: Math.max(1, Math.min(4, Math.floor(width / (longest * 6 + 22)))) };
}

function fireConfetti() {
  const colors = ['#F5C451', '#ffffff', '#1428A0', '#ffe29a', '#6f86ff'];
  const end = Date.now() + 2600;
  confetti({ particleCount: 160, spread: 100, startVelocity: 55, origin: { x: 0.5, y: 0.72 }, colors });
  (function frame() {
    confetti({ particleCount: 5, angle: 60, spread: 60, startVelocity: 60, origin: { x: 0, y: 0.8 }, colors });
    confetti({ particleCount: 5, angle: 120, spread: 60, startVelocity: 60, origin: { x: 1, y: 0.8 }, colors });
    if (Date.now() < end) requestAnimationFrame(frame);
  })();
}

const STATUS = {
  idle: '',
  spinning: 'Đang quay…',
  dropping: 'Ai sẽ là người may mắn?',
  arranging: 'Ai sẽ là người may mắn?',
};

export default function DrawPage() {
  const scale = useStageScale();
  const hasBg = useOptionalImage('/assets/bg-draw.jpg');
  const hasTitle = useOptionalImage('/assets/title.png');
  const { data, refresh } = usePolling(api.adminState, 5000);
  const seq = useDrawSequence({ draw: api.draw, confirm: api.confirm });
  const { phase, code, timeline, droppedCount, error, requesting } = seq;

  const music = useMemo(() => createDrawMusic(), []);
  useEffect(() => () => music.stop(), [music]);

  // Resume an unconfirmed result once, on the first admin state we receive.
  const resumed = useRef(false);
  useEffect(() => {
    if (!data || resumed.current) return;
    resumed.current = true;
    if (data.pending?.code && phase === 'idle') seq.resumePending(data.pending.code);
  }, [data, phase, seq]);

  // Phase-driven side effects: music + confetti.
  const prevPhase = useRef(phase);
  useEffect(() => {
    const prev = prevPhase.current;
    prevPhase.current = phase;
    if (phase === prev) return;
    if (phase === 'celebrating') {
      music.stop();
      music.fanfare();
      fireConfetti();
    } else if (phase === 'idle' || phase === 'awaitingConfirm') {
      music.stop();
    }
  }, [phase, music]);

  // Keep the last ball set after confirmation so the cage does not reshuffle.
  const [ballCode, setBallCode] = useState('');
  useEffect(() => {
    if (code) setBallCode(code);
  }, [code]);
  const balls = useMemo(() => buildBallSet(code ?? ballCode), [code, ballCode]);
  const droppedOrder = useMemo(
    () => (timeline ? timeline.drops.slice(0, droppedCount).map((d) => d.index) : []),
    [timeline, droppedCount],
  );

  const candidates = data?.candidates ?? [];
  const winners = useMemo(() => (data?.winners ?? []).map((w) => w.code), [data]);
  const grid = useMemo(() => fitCodeGrid(candidates), [candidates]);
  const noneLeft = data !== null && candidates.length === 0 && phase === 'idle';

  const onDraw = useCallback(async () => {
    if (phase !== 'idle' || requesting || candidates.length === 0) return;
    music.start(); // inside the click handler: allowed by autoplay policy
    // A failed draw leaves the phase at 'idle', so the phase effect never fires: stop here.
    // Only an explicit false (failure) stops it; undefined means "ignored, a draw is running".
    const started = await seq.start();
    if (started === false) music.stop();
  }, [phase, requesting, candidates.length, music, seq]);

  const onConfirm = useCallback(async () => {
    await seq.confirmResult();
    refresh();
  }, [seq, refresh]);

  const winnerListRef = useRef(null);
  useEffect(() => {
    const el = winnerListRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [winners.length]);

  const showResult = phase === 'celebrating' || phase === 'awaitingConfirm';
  // ~0.62em per glyph at weight 800; the centre column is ~960px wide.
  const resultSize = code ? Math.max(22, Math.min(96, Math.floor(920 / (code.length * 0.62)))) : 96;

  return (
    <div className={`draw-root${hasBg ? ' has-bg' : ''}`}>
      <div className="draw-bg" aria-hidden="true">
        <div className="beam beam-1" />
        <div className="beam beam-2" />
        <div className="beam beam-3" />
        {Array.from({ length: 16 }, (_, i) => <span key={i} className={`bokeh bokeh-${i}`} />)}
      </div>
      <div
        className="draw-stage"
        style={{ width: STAGE_W, height: STAGE_H, transform: `translate(-50%, -50%) scale(${scale})` }}
      >
        <aside className="draw-panel draw-left">
          <h2>Người tham dự <span className="count">({candidates.length})</span></h2>
          <div
            className="draw-candidates"
            style={{ '--code-fs': `${grid.fontSize}px`, '--code-cols': grid.cols }}
          >
            <CodeList codes={candidates} highlight={showResult ? code : null} />
          </div>
        </aside>

        <main className="draw-center">
          <header className="draw-title">
            {hasTitle ? (
              <img src="/assets/title.png" alt="Year End Party 2026 — Solution Dev Group Lucky Draw" />
            ) : (
              <>
                <p className="draw-eyebrow">SAMSUNG SDS · SOLUTION DEV GROUP</p>
                <h1>YEAR END PARTY 2026</h1>
                <p className="draw-sub">Lucky Draw</p>
              </>
            )}
          </header>

          <div className="draw-scene">
            <Suspense fallback={null}>
              <LotteryScene
                balls={balls}
                phase={phase}
                code={code}
                timeline={timeline}
                droppedOrder={droppedOrder}
              />
            </Suspense>
          </div>

          <div className="draw-result" aria-live="polite">
            {showResult ? (
              <span key={code} className="result-code" style={{ fontSize: resultSize }}>{code}</span>
            ) : (
              <span className="result-status">{STATUS[phase]}</span>
            )}
          </div>

          <div className="draw-actions">
            {phase === 'awaitingConfirm' ? (
              <button className="draw-btn confirm" onClick={onConfirm}>XÁC NHẬN KẾT QUẢ</button>
            ) : (
              <button
                className="draw-btn"
                onClick={onDraw}
                disabled={phase !== 'idle' || requesting || candidates.length === 0}
              >
                QUAY SỐ
              </button>
            )}
            {(error || noneLeft) && (
              <p className="draw-error" role="alert">{error ?? 'Không còn người nào để quay'}</p>
            )}
          </div>
        </main>

        <aside className="draw-panel draw-right">
          <h2>Người trúng thưởng <span className="count">({winners.length})</span></h2>
          <div className="draw-winners" ref={winnerListRef}>
            {winners.length === 0 ? <p className="draw-empty">Chưa có</p> : <WinnerList winners={winners} />}
          </div>
        </aside>
      </div>
    </div>
  );
}
