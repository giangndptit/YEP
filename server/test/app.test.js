import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';

const WL = 'nd.giang1\nhm.trang';
let app, dir, token;

function admin(method, url) {
  return request(app)[method](url).set('Authorization', `Bearer ${token}`);
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yep-app-'));
  app = await createApp({ dataDir: dir, randomInt: () => 0 });
  const r = await request(app).post('/api/login').send({ username: 'poorcoder', password: 'poorcoder' });
  token = r.body.token;
});

describe('auth', () => {
  it('rejects wrong password, accepts right one', async () => {
    const bad = await request(app).post('/api/login').send({ username: 'poorcoder', password: 'nope' });
    expect(bad.status).toBe(401);
    expect(typeof token).toBe('string');
  });

  it('admin routes need a valid token', async () => {
    expect((await request(app).get('/api/admin/state')).status).toBe(401);
    const r = await request(app).get('/api/admin/state').set('Authorization', 'Bearer x.y');
    expect(r.status).toBe(401);
    expect(r.body).toEqual({ error: 'UNAUTHORIZED' });
    expect((await admin('get', '/api/admin/state')).status).toBe(200);
  });

  it('rejects expired token', async () => {
    const { signToken, requireAdmin } = await import('../src/auth.js');
    const old = signToken(Date.now() - 25 * 3600 * 1000);
    const r = await request(app).get('/api/admin/state').set('Authorization', `Bearer ${old}`);
    expect(r.status).toBe(401);
    expect(typeof requireAdmin).toBe('function');
  });
});

describe('api', () => {
  it('whitelist sets the draw pool; check-in endpoint is gone', async () => {
    const w = await (admin('put', '/api/admin/whitelist')).send({ text: WL });
    expect(w.status).toBe(200);
    expect(w.body).toEqual({ count: 2 });
    expect((await admin('get', '/api/admin/state')).body.candidates).toEqual(['nd.giang1', 'hm.trang']);
    const c = await request(app).post('/api/checkin').send({ code: 'hm.trang' });
    expect(c.status).toBe(404);
  });

  it('bad whitelist -> 400 errors', async () => {
    const w = await (admin('put', '/api/admin/whitelist')).send({ text: 'BAD CODE!!' });
    expect(w.status).toBe(400);
    expect(w.body.errors.length).toBeGreaterThan(0);
  });

  it('draw / confirm flow', async () => {
    await (admin('put', '/api/admin/whitelist')).send({ text: 'hm.trang' });
    const d = await admin('post', '/api/draw');
    expect(d.status).toBe(200);
    expect(d.body.pending.code).toBe('hm.trang');
    expect((await request(app).get('/api/state')).body.winners).toEqual([]);
    const d2 = await admin('post', '/api/draw');
    expect(d2.status).toBe(409);
    expect(d2.body.error).toBe('PENDING_EXISTS');
    expect(d2.body.pending.code).toBe('hm.trang');
    const c = await admin('post', '/api/draw/confirm');
    expect(c.status).toBe(200);
    expect(c.body.winner.code).toBe('hm.trang');
    expect((await request(app).get('/api/state')).body.winners).toEqual(['hm.trang']);
    const d3 = await admin('post', '/api/draw');
    expect(d3.status).toBe(409);
    expect(d3.body.error).toBe('NO_CANDIDATES');
    const c2 = await admin('post', '/api/draw/confirm');
    expect(c2.status).toBe(409);
    expect(c2.body).toEqual({ error: 'NO_PENDING' });
  });

  it('draw requires admin', async () => {
    expect((await request(app).post('/api/draw')).status).toBe(401);
    expect((await request(app).post('/api/draw/confirm')).status).toBe(401);
    expect((await request(app).post('/api/admin/reset').send({})).status).toBe(401);
  });

  it('reset clears winners', async () => {
    await (admin('put', '/api/admin/whitelist')).send({ text: WL });
    await admin('post', '/api/draw');
    await admin('post', '/api/draw/confirm');
    expect((await request(app).get('/api/state')).body.winners).toEqual(['nd.giang1']);
    const r = await (admin('post', '/api/admin/reset')).send({});
    expect(r.status).toBe(200);
    expect((await request(app).get('/api/state')).body).toEqual({ winners: [] });
  });

  it('state, config, unknown api 404', async () => {
    expect((await request(app).get('/api/state')).body).toEqual({ winners: [] });
    expect((await request(app).get('/api/config')).body).toEqual({ publicUrl: null });
    const n = await request(app).get('/api/nope');
    expect(n.status).toBe(404);
    expect(n.body).toEqual({ error: 'NOT_FOUND' });
  });

  it('config: an empty PUBLIC_URL (blank line in .env) counts as unset', async () => {
    const prev = process.env.PUBLIC_URL;
    try {
      process.env.PUBLIC_URL = '';
      expect((await request(app).get('/api/config')).body).toEqual({ publicUrl: null });
      process.env.PUBLIC_URL = 'https://yep.example.com';
      expect((await request(app).get('/api/config')).body).toEqual({ publicUrl: 'https://yep.example.com' });
    } finally {
      if (prev === undefined) delete process.env.PUBLIC_URL;
      else process.env.PUBLIC_URL = prev;
    }
  });

  it('serves SPA fallback from staticDir', async () => {
    const sd = await fs.mkdtemp(path.join(os.tmpdir(), 'yep-static-'));
    await fs.writeFile(path.join(sd, 'index.html'), '<h1>spa</h1>');
    const a = await createApp({ dataDir: dir, staticDir: sd });
    const r = await request(a).get('/some/route');
    expect(r.status).toBe(200);
    expect(r.text).toContain('spa');
    expect((await request(a).get('/api/nope')).status).toBe(404);
    const b = await request(app).get('/some/route');
    expect(b.status).toBe(404);
  });
});

describe('boss endpoints (no login)', () => {
  it('draw and confirm without a token', async () => {
    await (admin('put', '/api/admin/whitelist')).send({ text: 'hm.trang' });
    const d = await request(app).post('/api/boss/draw');
    expect(d.status).toBe(200);
    expect(d.body.pending.code).toBe('hm.trang');
    expect((await request(app).post('/api/boss/draw')).body.error).toBe('PENDING_EXISTS');
    const c = await request(app).post('/api/boss/confirm');
    expect(c.status).toBe(200);
    expect((await request(app).get('/api/state')).body.winners).toEqual(['hm.trang']);
    expect((await request(app).post('/api/boss/draw')).body.error).toBe('NO_CANDIDATES');
    expect((await request(app).post('/api/boss/confirm')).body.error).toBe('NO_PENDING');
  });

  it('admin-only routes stay protected', async () => {
    expect((await request(app).put('/api/admin/whitelist').send({ text: 'x' })).status).toBe(401);
    expect((await request(app).post('/api/admin/reset').send({})).status).toBe(401);
  });
});

describe('GET /api/events (SSE)', () => {
  async function openStream(a) {
    const server = a.listen(0);
    await new Promise((r) => server.once('listening', r));
    const ctrl = new AbortController();
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/events`, { signal: ctrl.signal });
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    const next = async () => {
      for (;;) {
        const i = buf.indexOf('\n\n');
        if (i >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const data = block.split('\n').find((l) => l.startsWith('data: '));
          if (data) return JSON.parse(data.slice(6));
          if (block.startsWith(':')) return { comment: block };
          continue;
        }
        const { value, done } = await reader.read();
        if (done) throw new Error('stream ended');
        buf += dec.decode(value, { stream: true });
      }
    };
    const close = () => { ctrl.abort(); server.close(); };
    return { res, next, close };
  }

  it('sends a snapshot, then every change with the live state', async () => {
    await (admin('put', '/api/admin/whitelist')).send({ text: WL });
    const s = await openStream(app);
    try {
      expect(s.res.headers.get('content-type')).toMatch(/text\/event-stream/);
      expect(s.res.headers.get('x-accel-buffering')).toBe('no');
      expect(await s.next()).toEqual({
        type: 'state',
        state: { candidates: ['nd.giang1', 'hm.trang'], winners: [], pending: null },
      });
      await request(app).post('/api/boss/draw');
      const d = await s.next();
      expect(d.type).toBe('draw');
      expect(d.state.pending.code).toBe('nd.giang1');
      await admin('post', '/api/draw/confirm');
      expect(await s.next()).toEqual({
        type: 'confirm',
        state: { candidates: ['hm.trang'], winners: ['nd.giang1'], pending: null },
      });
    } finally {
      s.close();
    }
  });

  it('sends heartbeat comments', async () => {
    const a = await createApp({ dataDir: dir, heartbeatMs: 20 });
    const s = await openStream(a);
    try {
      expect((await s.next()).type).toBe('state');
      expect(await s.next()).toEqual({ comment: ': ping' });
    } finally {
      s.close();
    }
  });
});
