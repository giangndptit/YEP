import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createStore } from './store.js';
import { createLottery } from './lottery.js';
import { login, requireAdmin } from './auth.js';

export async function createApp({ dataDir, staticDir, randomInt, heartbeatMs = 25000 } = {}) {
  const lottery = await createLottery(createStore(dataDir), randomInt ? { randomInt } : undefined);
  const app = express();
  app.use(express.json());

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

  app.get('/api/state', (_req, res) => res.json(lottery.publicState()));

  app.get('/api/config', (_req, res) => {
    res.json({ publicUrl: process.env.PUBLIC_URL || null }); // empty in .env = not set
  });

  app.post('/api/login', (req, res) => {
    const token = login(req.body?.username, req.body?.password);
    if (!token) return res.status(401).json({ error: 'UNAUTHORIZED' });
    res.json({ token });
  });

  app.get('/api/admin/state', requireAdmin, (_req, res) => res.json(lottery.adminState()));

  app.put('/api/admin/whitelist', requireAdmin, wrap(async (req, res) => {
    const r = await lottery.setWhitelist(req.body?.text ?? '');
    if (!r.ok) return res.status(400).json({ errors: r.errors });
    res.json({ count: r.count });
  }));

  app.post('/api/admin/reset', requireAdmin, wrap(async (_req, res) => {
    await lottery.resetWinners();
    res.json({ ok: true });
  }));

  const drawHandler = wrap(async (_req, res) => {
    const r = await lottery.draw();
    if (!r.ok) return res.status(409).json({ error: r.error, ...(r.pending && { pending: r.pending }) });
    res.json({ pending: r.pending });
  });
  const confirmHandler = wrap(async (_req, res) => {
    const r = await lottery.confirm();
    if (!r.ok) return res.status(409).json({ error: r.error });
    res.json({ winner: r.winner });
  });

  app.post('/api/draw', requireAdmin, drawHandler);
  app.post('/api/draw/confirm', requireAdmin, confirmHandler);
  // /boss: deliberately unauthenticated (the boss presses the button from a shared link).
  app.post('/api/boss/draw', drawHandler);
  app.post('/api/boss/confirm', confirmHandler);

  // Server-Sent Events: the projector (/ on a computer) and /boss get every change at once.
  // Each message: { type: 'state' | 'draw' | 'confirm' | 'reset' | 'whitelist', state }.
  const clients = new Set();
  const send = (res, type) => res.write(`data: ${JSON.stringify({ type, state: lottery.liveState() })}\n\n`);
  lottery.subscribe((type) => {
    for (const res of clients) send(res, type);
  });
  // Comment line every 25 s so nginx / Cloudflare do not close an idle stream.
  const heartbeat = setInterval(() => {
    for (const res of clients) res.write(': ping\n\n');
  }, heartbeatMs);
  heartbeat.unref?.();

  app.get('/api/events', (req, res) => {
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no', // nginx: do not buffer this response
    });
    res.flushHeaders();
    res.write('retry: 2000\n\n');
    send(res, 'state');
    clients.add(res);
    req.on('close', () => clients.delete(res));
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'NOT_FOUND' }));

  if (staticDir && fs.existsSync(staticDir)) {
    app.use(express.static(staticDir));
    app.get('*', (_req, res) => res.sendFile(path.resolve(staticDir, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'BAD_JSON' });
    console.error(err);
    res.status(500).json({ error: 'INTERNAL' });
  });

  return app;
}
