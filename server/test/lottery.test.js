import { describe, it, expect, beforeEach } from 'vitest';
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
  it('checkin normalizes, rejects duplicates / unknown / invalid', async () => {
    const lot = await make();
    expect(await lot.checkin(' ND.Giang1 ')).toEqual({ ok: true, code: 'nd.giang1' });
    expect(await lot.checkin('nd.giang1')).toEqual({ ok: false, error: 'ALREADY_CHECKED_IN' });
    expect(await lot.checkin('abc')).toEqual({ ok: false, error: 'NOT_IN_WHITELIST' });
    expect(await lot.checkin('nd giang')).toEqual({ ok: false, error: 'INVALID_CODE' });
  });

  it('setWhitelist with errors saves nothing', async () => {
    const lot = await make();
    expect(await lot.setWhitelist('ok\nbad code')).toEqual({
      ok: false,
      errors: [{ line: 2, value: 'bad code' }],
    });
    expect(lot.adminState().whitelist).toEqual(WL.split('\n'));
  });

  it('setWhitelist strips BOM, prunes checkins not in new whitelist', async () => {
    const lot = await make();
    await lot.checkin('nd.giang1');
    await lot.checkin('hm.trang');
    expect(await lot.setWhitelist('﻿hm.trang\nnew1')).toEqual({ ok: true, count: 2 });
    expect(lot.adminState().whitelist).toEqual(['hm.trang', 'new1']);
    expect(lot.publicState().checkins).toEqual(['hm.trang']);
  });

  it('draw with no checkins -> NO_CANDIDATES', async () => {
    const lot = await make();
    expect(await lot.draw()).toEqual({ ok: false, error: 'NO_CANDIDATES' });
  });

  it('draw / confirm flow', async () => {
    const lot = await make({ randomInt: () => 1 });
    await lot.checkin('nd.giang1');
    await lot.checkin('hm.trang');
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
    expect(lot.adminState().candidates).toEqual(['nd.giang1']);
    expect(lot.adminState().pending).toBeNull();
  });

  it('persists 150 concurrent checkins', async () => {
    const codes = Array.from({ length: 150 }, (_, i) => `u${i}`);
    const lot = await make({ skipWl: true });
    await lot.setWhitelist(codes.join('\n'));
    await Promise.all(codes.map((c) => lot.checkin(c)));
    const lot2 = await createLottery(createStore(dir));
    expect(lot2.publicState().checkins).toHaveLength(150);
  });

  it('persists pending across restart', async () => {
    const lot = await make();
    await lot.checkin('nd.giang1');
    await lot.draw();
    const lot2 = await createLottery(createStore(dir));
    expect(lot2.adminState().pending.code).toBe('nd.giang1');
    expect(lot2.adminState().checkins.map((c) => c.code)).toEqual(['nd.giang1']);
  });

  it('reset winners clears winners+pending, keeps checkins', async () => {
    const lot = await make({ randomInt: () => 0 });
    await lot.checkin('nd.giang1');
    await lot.checkin('hm.trang');
    await lot.draw();
    await lot.confirm();
    await lot.draw();
    await lot.reset({ winners: true, checkins: false });
    const a = lot.adminState();
    expect(a.winners).toEqual([]);
    expect(a.pending).toBeNull();
    expect(a.checkins).toHaveLength(2);
    await lot.reset({ checkins: true });
    expect(lot.adminState().checkins).toEqual([]);
  });

  it('reset checkins also clears pending', async () => {
    const lot = await make({ randomInt: () => 0 });
    await lot.checkin('nd.giang1');
    await lot.draw();
    expect(lot.adminState().pending).not.toBeNull();
    await lot.reset({ checkins: true });
    expect(lot.adminState().pending).toBeNull();
    expect(await lot.confirm()).toEqual({ ok: false, error: 'NO_PENDING' });
  });

  it('publicState me', async () => {
    const lot = await make();
    await lot.checkin('nd.giang1');
    expect(lot.publicState('Nd.Giang1').me).toEqual({ code: 'nd.giang1', checkedIn: true });
    expect(lot.publicState('hm.trang').me).toEqual({ code: 'hm.trang', checkedIn: false });
    expect(lot.publicState().me).toBeNull();
  });
});
