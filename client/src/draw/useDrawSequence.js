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
  // false when it was ignored or failed, so callers can undo side effects such as music.
  const start = useCallback(async () => {
    if (busy.current || phaseRef.current !== 'idle') return false;
    busy.current = true;
    setError(null);
    try {
      const res = await deps.current.draw();
      run(res.pending.code);
      return true;
    } catch (err) {
      busy.current = false;
      const body = err?.body;
      if (body?.error === 'PENDING_EXISTS' && body.pending?.code) {
        resumePending(body.pending.code);
        return true;
      } else if (body?.error === 'NO_CANDIDATES') {
        setState(IDLE);
        setError(NO_CANDIDATES_MSG);
      } else {
        setState(IDLE);
        setError(DRAW_FAILED_MSG);
      }
      return false;
    }
  }, [run, resumePending]);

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

  return { ...state, error, start, confirmResult, resumePending };
}
