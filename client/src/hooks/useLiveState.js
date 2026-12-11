import { useEffect, useState } from 'react';

/**
 * Subscribes to the server's live stream (GET /api/events, Server-Sent Events).
 * Returns { state, event, connected }:
 * - state: { candidates, winners: string[], pending: { code, drawnAt } | null } | null
 * - event: { id, type, state } — the latest message; id increases with every message so
 *   effects can react exactly once. type: 'state' (snapshot on (re)connect) | 'draw' |
 *   'confirm' | 'reset' | 'whitelist'.
 * EventSource reconnects on its own; every reconnect starts with a fresh 'state' snapshot.
 */
export function useLiveState(url = '/api/events') {
  const [live, setLive] = useState({ state: null, event: null, connected: false });

  useEffect(() => {
    if (typeof EventSource === 'undefined') return undefined;
    let id = 0;
    const es = new EventSource(url);
    es.onopen = () => setLive((l) => ({ ...l, connected: true }));
    es.onerror = () => setLive((l) => ({ ...l, connected: false }));
    es.onmessage = (e) => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (!msg?.state) return;
      id += 1;
      setLive({ state: msg.state, event: { id, type: msg.type, state: msg.state }, connected: true });
    };
    return () => es.close();
  }, [url]);

  return live;
}
