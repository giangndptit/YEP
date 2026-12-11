import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../src/store.js';
import { createLottery } from '../src/lottery.js';

const WL = 'nd.giang1\nnguyen.anhtuan\nhm.trang\ncj.hong\ndung.pt1';
let dir;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yep-lottery-'));
});

async function make(opts) {
  const lot = await createLottery(createStore(dir), opts);
  if (!opts?.skipWl) await lot.setWhitelist(WL);
  return lot;
}

describe('lottery', () => {
  it('setWhitelist with errors saves nothing', async () => {
    const lot = await make();
    expect(await lot.setWhitelist('ok\nbad code')).toEqual({
      ok: false,
      errors: [{ line: 2, value: 'bad code' }],
    });
    expect(lot.adminState().whitelist).toEqual(WL.split('\n'));
  });

  it('setWhitelist strips BOM and replaces the list', async () => {
    const lot = await make();
    expect(await lot.setWhitelist('\uFEFFhm.trang\nnew1')).toEqual({ ok: true, count: 2 });
    expect(lot.adminState().whitelist).toEqual(['hm.trang', 'new1']);
    expect(lot.adminState().candidates).toEqual(['hm.trang', 'new1']);
  });

  it('every listed code is a candidate (no check-in needed)', async () => {
    const lot = await make();
    expect(lot.adminState().candidates).toEqual(WL.split('\n'));
    expect(lot.publicState()).toEqual({ winners: [] });
  });

  it('draw with empty list -> NO_CANDIDATES', async () => {
    const lot = await make({ skipWl: true });
    expect(await lot.draw()).toEqual({ ok: false, error: 'NO_CANDIDATES' });
  });

  it('draw / confirm flow', async () => {
    const lot = await make({ randomInt: () => 2 });
    const d = await lot.draw();
    expect(d.ok).toBe(true);
    expect(d.pending.code).toBe('hm.trang');
    expect(lot.publicState().winners).toEqual([]);
    expect(await lot.draw()).toEqual({ ok: false, error: 'PENDING_EXISTS', pending: d.pending });
    const c = await lot.confirm();
    expect(c.ok).toBe(true);
    expect(c.winner.code).toBe('hm.trang');
    expect(lot.publicState().winners).toEqual(['hm.trang']);
    expect(await lot.confirm()).toEqual({ ok: false, error: 'NO_PENDING' });
    expect(lot.adminState().candidates).toEqual(['nd.giang1', 'nguyen.anhtuan', 'cj.hong', 'dung.pt1']);
    expect(lot.adminState().pending).toBeNull();
  });

  it('draws everyone exactly once, then NO_CANDIDATES', async () => {
    const lot = await make({ randomInt: (n) => n - 1 });
    for (let i = 0; i < 5; i++) {
      expect((await lot.draw()).ok).toBe(true);
      await lot.confirm();
    }
    expect(new Set(lot.publicState().winners).size).toBe(5);
    expect(await lot.draw()).toEqual({ ok: false, error: 'NO_CANDIDATES' });
  });

  it('editing the list keeps announced winners, drops a pending that was removed', async () => {
    const lot = await make({ randomInt: () => 0 });
    await lot.draw();
    await lot.confirm(); // nd.giang1 wins
    await lot.draw(); // pending nguyen.anhtuan
    await lot.setWhitelist('hm.trang\ncj.hong');
    const a = lot.adminState();
    expect(a.winners.map((w) => w.code)).toEqual(['nd.giang1']);
    expect(a.pending).toBeNull();
    expect(a.candidates).toEqual(['hm.trang', 'cj.hong']);
  });

  it('editing the list keeps a pending that is still listed', async () => {
    const lot = await make({ randomInt: () => 0 });
    await lot.draw(); // pending nd.giang1
    await lot.setWhitelist('nd.giang1\nhm.trang');
    expect(lot.adminState().pending.code).toBe('nd.giang1');
  });

  it('persists list, winners and pending across restart', async () => {
    const lot = await make({ randomInt: () => 0 });
    await lot.draw();
    await lot.confirm();
    await lot.draw();
    const lot2 = await createLottery(createStore(dir));
    const a = lot2.adminState();
    expect(a.whitelist).toEqual(WL.split('\n'));
    expect(a.winners.map((w) => w.code)).toEqual(['nd.giang1']);
    expect(a.pending.code).toBe('nguyen.anhtuan');
  });

  it('resetWinners clears winners+pending, keeps the list', async () => {
    const lot = await make({ randomInt: () => 0 });
    await lot.draw();
    await lot.confirm();
    await lot.draw();
    await lot.resetWinners();
    const a = lot.adminState();
    expect(a.winners).toEqual([]);
    expect(a.pending).toBeNull();
    expect(a.whitelist).toHaveLength(5);
    expect(a.candidates).toHaveLength(5);
  });

  it('ignores a leftover checkins.json from the old version', async () => {
    await fs.writeFile(path.join(dir, 'checkins.json'), JSON.stringify([{ code: 'x', checkedInAt: 't' }]));
    const lot = await make();
    expect(lot.adminState()).not.toHaveProperty('checkins');
    expect(lot.adminState().candidates).toHaveLength(5);
  });
});

describe('lottery: crash-consistency of pending', () => {
  async function seed(files) {
    for (const [name, value] of Object.entries(files)) {
      await fs.writeFile(path.join(dir, `${name}.json`), JSON.stringify(value));
    }
  }
  const readJson = async (name) => JSON.parse(await fs.readFile(path.join(dir, `${name}.json`), 'utf8'));
  const at = '2026-12-05T00:00:00.000Z';

  it('on load drops a pending that is already a winner (crash after winners write) and persists', async () => {
    await seed({
      whitelist: ['nd.giang1', 'hm.trang'],
      winners: [{ code: 'nd.giang1', confirmedAt: at }],
      pending: { code: 'nd.giang1', drawnAt: at },
    });
    const lot = await createLottery(createStore(dir));
    expect(lot.adminState().pending).toBeNull();
    expect(await readJson('pending')).toBeNull();
    expect(await lot.confirm()).toEqual({ ok: false, error: 'NO_PENDING' });
    expect(lot.adminState().winners.map((w) => w.code)).toEqual(['nd.giang1']);
  });

  it('on load drops a pending whose code is no longer listed (crash after whitelist write) and persists', async () => {
    await seed({
      whitelist: ['hm.trang'],
      winners: [],
      pending: { code: 'nd.giang1', drawnAt: at },
    });
    const lot = await createLottery(createStore(dir));
    expect(lot.adminState().pending).toBeNull();
    expect(await readJson('pending')).toBeNull();
  });

  it('keeps a valid pending on load', async () => {
    await seed({
      whitelist: ['nd.giang1'],
      winners: [],
      pending: { code: 'nd.giang1', drawnAt: at },
    });
    const lot = await createLottery(createStore(dir));
    expect(lot.adminState().pending.code).toBe('nd.giang1');
  });

  it('draw() and confirm() never produce a double winner from a stale pending', async () => {
    await seed({ whitelist: ['nd.giang1', 'hm.trang'] });
    const lot = await createLottery(createStore(dir), { randomInt: () => 0 });
    await lot.draw();
    await lot.confirm();
    // simulate an in-memory inconsistency: winners already contains the pending code
    await seed({ pending: { code: 'nd.giang1', drawnAt: at } });
    const lot2 = await createLottery(createStore(dir), { randomInt: () => 0 });
    const d = await lot2.draw();
    expect(d.ok).toBe(true);
    expect(d.pending.code).toBe('hm.trang');
    await lot2.confirm();
    expect(lot2.adminState().winners.map((w) => w.code)).toEqual(['nd.giang1', 'hm.trang']);
  });
});

describe('lottery: live view and change events', () => {
  it('liveState shows candidates, winner codes and the unconfirmed pending', async () => {
    const lot = await make({ randomInt: () => 0 });
    expect(lot.liveState()).toEqual({ candidates: WL.split('\n'), winners: [], pending: null });
    await lot.draw();
    expect(lot.liveState().pending).toEqual({ code: 'nd.giang1', drawnAt: expect.any(String) });
    expect(lot.publicState()).toEqual({ winners: [] }); // phones still see confirmed only
    await lot.confirm();
    expect(lot.liveState()).toMatchObject({ winners: ['nd.giang1'], pending: null });
    expect(lot.liveState().candidates).not.toContain('nd.giang1');
  });

  it('emits draw / confirm / reset / whitelist after each saved change, not on failures', async () => {
    const lot = await make({ randomInt: () => 0 });
    const seen = [];
    const off = lot.subscribe((t) => seen.push([t, lot.liveState().pending?.code ?? null]));
    await lot.draw();
    await lot.draw(); // PENDING_EXISTS: no event
    await lot.confirm();
    await lot.confirm(); // NO_PENDING: no event
    await lot.setWhitelist('bad code'); // invalid: no event
    await lot.setWhitelist('hm.trang');
    await lot.resetWinners();
    expect(seen).toEqual([
      ['draw', 'nd.giang1'],
      ['confirm', null],
      ['whitelist', null],
      ['reset', null],
    ]);
    off();
    await lot.draw();
    expect(seen).toHaveLength(4);
  });

  it('a throwing listener does not break the change', async () => {
    const lot = await make({ randomInt: () => 0 });
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    lot.subscribe(() => { throw new Error('boom'); });
    expect((await lot.draw()).ok).toBe(true);
    err.mockRestore();
  });
});
