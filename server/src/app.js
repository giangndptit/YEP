import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createStore } from './store.js';
import { createLottery } from './lottery.js';
import { login, requireAdmin } from './auth.js';

export async function createApp({ dataDir, staticDir, randomInt } = {}) {
  const lottery = await createLottery(createStore(dataDir), randomInt ? { randomInt } : undefined);
  const app = express();
  app.use(express.json());

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

  app.post('/api/checkin', wrap(async (req, res) => {
    const r = await lottery.checkin(req.body?.code);
    if (!r.ok) return res.status(400).json({ error: r.error });
    res.json({ code: r.code });
  }));

  app.get('/api/state', (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : undefined;
    res.json(lottery.publicState(code));
  });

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

  app.post('/api/admin/reset', requireAdmin, wrap(async (req, res) => {
    await lottery.reset({ checkins: !!req.body?.checkins, winners: !!req.body?.winners });
    res.json({ ok: true });
  }));

  app.post('/api/draw', requireAdmin, wrap(async (_req, res) => {
    const r = await lottery.draw();
    if (!r.ok) return res.status(409).json({ error: r.error, ...(r.pending && { pending: r.pending }) });
    res.json({ pending: r.pending });
  }));

  app.post('/api/draw/confirm', requireAdmin, wrap(async (_req, res) => {
    const r = await lottery.confirm();
    if (!r.ok) return res.status(409).json({ error: r.error });
    res.json({ winner: r.winner });
  }));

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
