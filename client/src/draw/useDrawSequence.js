import { useCallback, useEffect, useRef, useState } from 'react';
import { computeTimeline } from './timeline.js';

const NO_CANDIDATES_MSG = 'Không còn người nào để quay';
const DRAW_FAILED_MSG = 'Không thể quay số, vui lòng thử lại';
const CONFIRM_FAILED_MSG = 'Không thể xác nhận, vui lòng thử lại';

const IDLE = { phase: 'idle', code: null, timeline: null, droppedCount: 0, startedAt: null };

/**
 * Drives the draw effect as a pure state machine on timers (no three.js here).
 * phase: idle → spinning → dropping → arranging → celebrating → awaitingConfirm → (confirm) → idle
 */
export function useDrawSequence({ draw, confirm, now = () => performance.now() }) {
  const [state, setState] = useState(IDLE);
  const [error, setError] = useState(null);
  const [requesting, setRequesting] = useState(false); // draw() request in flight
  const timers = useRef([]);
  const busy = useRef(false);
  const phaseRef = useRef('idle');
  phaseRef.current = state.phase;
  const deps = useRef({ draw, confirm, now });
  deps.current = { draw, confirm, now };

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const resumePending = useCallback((code) => {
    clearTimers();
    busy.current = false;
    setError(null);
    setState({
      phase: 'awaitingConfirm',
      code,
      timeline: computeTimeline(code),
      droppedCount: code.length,
      startedAt: null,
    });
  }, [clearTimers]);

  const run = useCallback((code) => {
    clearTimers();
    const timeline = computeTimeline(code);
    setState({ phase: 'spinning', code, timeline, droppedCount: 0, startedAt: deps.current.now() });
    const at = (ms, fn) => timers.current.push(setTimeout(fn, ms));
    timeline.drops.forEach((d, k) => {
      at(d.atMs, () => setState((s) => ({ ...s, phase: 'dropping', droppedCount: k + 1 })));
    });
    at(timeline.arrangeAtMs, () => setState((s) => ({ ...s, phase: 'arranging', droppedCount: code.length })));
    at(timeline.celebrateAtMs, () => setState((s) => ({ ...s, phase: 'celebrating' })));
    at(timeline.totalMs, () => {
      busy.current = false;
      setState((s) => ({ ...s, phase: 'awaitingConfirm' }));
    });
  }, [clearTimers]);

  // Resolves true when the draw left 'idle' (effect started or pending result resumed),
  // false when the request failed (callers undo side effects such as music), and
  // undefined when the call was ignored because a draw is already in progress.
  const start = useCallback(async () => {
    if (busy.current || phaseRef.current !== 'idle') return undefined;
    busy.current = true;
    setError(null);
    setRequesting(true);
    try {
      const res = await deps.current.draw();
      setRequesting(false);
      run(res.pending.code);
      return true;
    } catch (err) {
      setRequesting(false);
      const body = err?.body;
      if (body?.error === 'PENDING_EXISTS' && body.pending?.code) {
        // The admin clicked QUAY SỐ but the server already holds a pending result —
        // typically from this tab's own draw whose response was lost/timed out.
        // Replay the full effect for that same code (spec §6.1 forbids drawing a
        // new person, not replaying the show). Instant resume is first-load only.
        run(body.pending.code);
        return true;
      }
      busy.current = false;
      if (body?.error === 'NO_CANDIDATES') {
        setState(IDLE);
        setError(NO_CANDIDATES_MSG);
      } else {
        setState(IDLE);
        setError(DRAW_FAILED_MSG);
      }
      return false;
    }
  }, [run]);

  const confirmResult = useCallback(async () => {
    if (busy.current || phaseRef.current !== 'awaitingConfirm') return;
    busy.current = true;
    setError(null);
    try {
      await deps.current.confirm();
      clearTimers();
      setState(IDLE);
    } catch (err) {
      if (err?.status === 409) {
        // Already confirmed elsewhere (or nothing pending any more): nothing left to confirm.
        clearTimers();
        setState(IDLE);
      } else {
        setError(CONFIRM_FAILED_MSG);
      }
    } finally {
      busy.current = false;
    }
  }, [clearTimers]);

  // Viewer mode (projector): play a draw that happened elsewhere, with no request.
  const play = useCallback((code) => {
    busy.current = true;
    setError(null);
    run(code);
  }, [run]);

  // Viewer mode: the result was confirmed (or reset) elsewhere.
  const clear = useCallback(() => {
    clearTimers();
    busy.current = false;
    setError(null);
    setState(IDLE);
  }, [clearTimers]);

  return { ...state, error, requesting, start, confirmResult, resumePending, play, clear };
}
