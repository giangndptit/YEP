import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { api } from '../api.js';
import { usePolling } from '../hooks/usePolling.js';
import { useLiveState } from '../hooks/useLiveState.js';
import CodeList from '../components/CodeList.jsx';
import WinnerList from '../components/WinnerList.jsx';
import { useDrawSequence } from '../draw/useDrawSequence.js';
import { buildBallSet } from '../draw/balls.js';
import { createDrawMusic } from '../draw/sound.js';
import { isLiteMode } from '../draw/quality.js';
import { useOptionalImage } from '../hooks/useOptionalImage.js';

const LotteryScene = lazy(() => import('../draw/LotteryScene.jsx'));

const STAGE_W = 1920;
const STAGE_H = 1080;
// Fallback size of the attendee grid (stage px) before it is measured; matches the
// .draw-left panel content box at 1920×1080 (see theme.css .draw-stage / .draw-panel).
export const LIST_W = 430;
export const LIST_H = 900;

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

// Box model of one attendee chip in the /draw grid. Single source of truth:
// DrawPage passes these to theme.css as CSS variables, so the maths below and
// the rendered grid cannot drift apart.
export const CODE_GRID = {
  lineHeight: 1.32, // line-height of .draw-candidates .code
  padY: 2,
  padX: 6,
  gapY: 4,
  gapX: 6,
  charW: 0.6, // average glyph width / font size (Be Vietnam Pro, lowercase + digits)
  maxCols: 6,
  maxFont: 20,
  minFont: 7,
};

const percentile = (sorted, p) => sorted[Math.floor(p * (sorted.length - 1))];

// Largest font size (px) that shows ALL codes in the attendee panel as a multi-column
// grid without scrolling. Columns are sized from the 90th-percentile code length, not
// the max: the few longer codes are cut with an ellipsis instead of shrinking everyone.
export function fitCodeGrid(codes, width = LIST_W, height = LIST_H) {
  const g = CODE_GRID;
  const n = codes.length;
  const rowHOf = (f) => f * g.lineHeight + 2 * g.padY + g.gapY;
  if (n === 0) return { fontSize: g.maxFont, cols: 1, rowH: rowHOf(g.maxFont) };
  const lens = codes.map((c) => c.length).sort((a, b) => a - b);
  const len = Math.max(1, percentile(lens, 0.9));
  let best = null;
  for (let f = g.maxFont; f >= g.minFont; f -= 0.5) {
    const cellW = len * f * g.charW + 2 * g.padX;
    const cols = Math.max(1, Math.min(g.maxCols, n, Math.floor((width + g.gapX) / (cellW + g.gapX))));
    const rows = Math.ceil(n / cols);
    // The last row has no gap below it.
    best = { fontSize: f, cols, rowH: rowHOf(f) };
    if (rows * best.rowH - g.gapY <= height) return best;
  }
  // Pathological input (hundreds of codes): smallest font, as many columns as allowed.
  return { ...best, cols: Math.min(g.maxCols, n) };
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

// Admin /draw: QUAY SỐ + XÁC NHẬN buttons, data from the admin API.
export default function DrawPage() {
  const { data, refresh } = usePolling(api.adminState, 5000);
  return <DrawScreen mode="admin" data={data} refresh={refresh} />;
}

// Projector (/ on a computer): no buttons, plays every draw pushed by the server
// (from /boss or /draw) as it happens.
export function ProjectorPage() {
  const live = useLiveState();
  return <DrawScreen mode="viewer" data={live.state} liveEvent={live.event} connected={live.connected} />;
}

function DrawScreen({ mode, data, refresh, liveEvent = null, connected = true }) {
  const viewer = mode === 'viewer';
  const scale = useStageScale();
  const lite = useMemo(() => isLiteMode(), []);
  const [degraded, setDegraded] = useState(false);
  const onDegrade = useCallback(() => setDegraded(true), []);
  const hasBg = useOptionalImage('/assets/bg-draw.jpg');
  const hasTitle = useOptionalImage('/assets/title.png');
  const hasLogo = useOptionalImage('/assets/logo.png');
  const seq = useDrawSequence({ draw: api.draw, confirm: api.confirm });
  const { phase, code, timeline, droppedCount, error, requesting } = seq;

  const music = useMemo(() => createDrawMusic(), []);
  useEffect(() => () => music.dispose(), [music]);

  // Background music starts as soon as /draw opens. Browsers block autoplay until the page has
  // had a user gesture (arriving from /login in the same tab counts; a fresh load does not), so
  // when blocked we start it on the first click/key anywhere and show a small hint meanwhile.
  const [needsTap, setNeedsTap] = useState(false);
  useEffect(() => {
    let alive = true;
    let armed = false;
    const arm = () => {
      if (armed) return;
      armed = true;
      window.addEventListener('pointerdown', retry);
      window.addEventListener('keydown', retry);
    };
    const disarm = () => {
      if (!armed) return;
      armed = false;
      window.removeEventListener('pointerdown', retry);
      window.removeEventListener('keydown', retry);
    };
    const settle = (ok) => {
      if (!alive) return;
      if (ok || !music.hasBackground()) { setNeedsTap(false); return; }
      setNeedsTap(true);
      arm();
    };
    function retry() {
      disarm();
      music.startBackground().then(settle);
    }
    music.startBackground().then(settle);
    return () => { alive = false; disarm(); };
  }, [music]);

  // Admin: resume an unconfirmed result once, on the first admin state we receive.
  const resumed = useRef(false);
  useEffect(() => {
    if (viewer || !data || resumed.current) return;
    resumed.current = true;
    if (data.pending?.code && phase === 'idle') seq.resumePending(data.pending.code);
  }, [viewer, data, phase, seq]);

  // Viewer: react exactly once to each live event.
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const codeRef = useRef(code);
  codeRef.current = code;
  const handledEvent = useRef(0);
  const clearWhenDone = useRef(false); // confirmed before the show ended: finish it first
  useEffect(() => {
    if (!viewer || !liveEvent || liveEvent.id === handledEvent.current) return;
    handledEvent.current = liveEvent.id;
    const pending = liveEvent.state.pending;
    clearWhenDone.current = false;
    if (pending) {
      if (liveEvent.type === 'draw') {
        music.start();
        seq.play(pending.code);
      } else if (codeRef.current !== pending.code) {
        seq.resumePending(pending.code); // opened (or reconnected) after the draw: show the result
      }
      return;
    }
    if (phaseRef.current === 'idle') return;
    if (phaseRef.current === 'awaitingConfirm') seq.clear();
    else clearWhenDone.current = true;
  }, [viewer, liveEvent, music, seq]);
  useEffect(() => {
    if (phase === 'awaitingConfirm' && clearWhenDone.current) {
      clearWhenDone.current = false;
      seq.clear();
    }
  }, [phase, seq]);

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
  // Keyed on the effective string so confirm (code → null, same ballCode) and the
  // setBallCode echo do not rebuild the ball set / physics needlessly.
  const ballSetCode = code ?? ballCode;
  const balls = useMemo(() => buildBallSet(ballSetCode), [ballSetCode]);
  const droppedOrder = useMemo(
    () => (timeline ? timeline.drops.slice(0, droppedCount).map((d) => d.index) : []),
    [timeline, droppedCount],
  );

  const candidates = data?.candidates ?? [];
  // Admin API sends { code, confirmedAt } objects; the live stream sends plain codes.
  const winners = useMemo(() => (data?.winners ?? []).map((w) => (typeof w === 'string' ? w : w.code)), [data]);
  // Measure the real grid box (layout px of the unscaled stage) and fit into it.
  const candRef = useRef(null);
  const [listSize, setListSize] = useState({ w: LIST_W, h: LIST_H });
  useLayoutEffect(() => {
    const el = candRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) setListSize({ w: el.clientWidth, h: el.clientHeight });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const grid = useMemo(() => fitCodeGrid(candidates, listSize.w, listSize.h), [candidates, listSize]);
  const noneLeft = !viewer && data != null && candidates.length === 0 && phase === 'idle';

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
    refresh?.();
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
    <div className={`draw-root${hasBg ? ' has-bg' : ''}${lite || degraded ? ' is-lite' : ''}`}>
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
            ref={candRef}
            style={{
              '--code-fs': `${grid.fontSize}px`,
              '--code-cols': grid.cols,
              '--code-lh': CODE_GRID.lineHeight,
              '--code-pad': `${CODE_GRID.padY}px ${CODE_GRID.padX}px`,
              '--code-gap': `${CODE_GRID.gapY}px ${CODE_GRID.gapX}px`,
            }}
          >
            <CodeList codes={candidates} highlight={showResult ? code : null} />
          </div>
        </aside>

        <main className="draw-center">
          <header className="draw-title">
            {hasLogo && <img className="draw-logo" src="/assets/logo.png" alt="Samsung SDS" />}
            {hasTitle ? (
              <img src="/assets/title.png" alt="Year End Party 2026 — Solution Dev Group Lucky Draw" />
            ) : (
              <>
                <p className="draw-eyebrow">{hasLogo ? 'SOLUTION DEV GROUP' : 'SAMSUNG SDS · SOLUTION DEV GROUP'}</p>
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
                lite={lite}
                onDegrade={onDegrade}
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
            {viewer ? null : phase === 'awaitingConfirm' ? (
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
            {viewer && data && !connected && (
              <p className="draw-sound-hint">Mất kết nối, đang kết nối lại…</p>
            )}
            {needsTap && (
              <p className="draw-sound-hint">Bấm vào màn hình để bật nhạc</p>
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
