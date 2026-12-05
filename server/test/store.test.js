import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../src/store.js';

let dir;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yep-store-'));
});

describe('store', () => {
  it('returns fallback when file missing', async () => {
    const store = createStore(dir);
    expect(await store.read('x', [])).toEqual([]);
  });

  it('writes then reads', async () => {
    const store = createStore(dir);
    await store.write('x', [1, 2]);
    expect(await store.read('x', [])).toEqual([1, 2]);
  });

  it('creates the data dir automatically', async () => {
    const store = createStore(path.join(dir, 'nested', 'deep'));
    await store.write('x', { a: 1 });
    expect(await store.read('x', null)).toEqual({ a: 1 });
  });

  it('serializes 100 unawaited writes; last wins, no .tmp left', async () => {
    const store = createStore(dir);
    await Promise.all(Array.from({ length: 100 }, (_, i) => store.write('x', [i])));
    expect(await store.read('x', [])).toEqual([99]);
    const files = await fs.readdir(dir);
    expect(files.filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('a failed write rejects but does not poison later writes', async () => {
    const store = createStore(dir);
    const circular = {};
    circular.self = circular;
    const bad = store.write('x', circular);
    const good = store.write('x', [7]);
    await expect(bad).rejects.toThrow();
    await good;
    expect(await store.read('x', [])).toEqual([7]);
  });
});
