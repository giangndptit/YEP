import crypto from 'node:crypto';
import { parseWhitelist } from './codes.js';

export async function createLottery(
  store,
  { randomInt = crypto.randomInt, now = () => new Date().toISOString() } = {},
) {
  let whitelist = await store.read('whitelist', []);
  let winners = await store.read('winners', []);
  let pending = await store.read('pending', null);

  const snap = (v) => structuredClone(v);
  const save = (names) =>
    Promise.all(
      names.map((n) => {
        const v = { whitelist, winners, pending }[n];
        return store.write(n, snap(v));
      }),
    );

  // Writes of different files are not atomic together: a crash between
  // confirm()'s winners/pending writes or setWhitelist()'s whitelist/pending
  // writes can leave a pending that is already a winner or no longer on the
  // list. Such a pending must never be confirmed (double winner / removed code).
  async function sanitizePending() {
    if (!pending) return;
    const isWinner = winners.some((w) => w.code === pending.code);
    const isListed = whitelist.includes(pending.code);
    if (isWinner || !isListed) {
      pending = null;
      await save(['pending']);
    }
  }

  await sanitizePending();

  const listeners = new Set();
  // type: 'draw' | 'confirm' | 'reset' | 'whitelist'. Called after the change is saved.
  const emit = (type) => {
    for (const fn of listeners) {
      try { fn(type); } catch (err) { console.error(err); }
    }
  };

  function candidates() {
    const won = new Set(winners.map((w) => w.code));
    return whitelist.filter((code) => !won.has(code));
  }

  return {
    async setWhitelist(text) {
      const { codes, errors } = parseWhitelist(String(text).replace(/^﻿/, ''));
      if (errors.length) return { ok: false, errors };
      whitelist = codes;
      const names = ['whitelist'];
      // Winners already announced stay in the results even if removed from the list.
      if (pending && !codes.includes(pending.code)) {
        pending = null;
        names.push('pending');
      }
      await save(names);
      emit('whitelist');
      return { ok: true, count: codes.length };
    },

    publicState() {
      return { winners: winners.map((w) => w.code) };
    },

    // Public live view for the projector and /boss. Unlike publicState() it includes
    // the unconfirmed result: the projector plays the draw as it happens.
    liveState() {
      return {
        candidates: candidates(),
        winners: winners.map((w) => w.code),
        pending: pending ? { code: pending.code, drawnAt: pending.drawnAt } : null,
      };
    },

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    adminState() {
      return {
        whitelist: [...whitelist],
        winners: snap(winners),
        pending: snap(pending),
        candidates: candidates(),
      };
    },

    async draw() {
      await sanitizePending();
      if (pending) return { ok: false, error: 'PENDING_EXISTS', pending: snap(pending) };
      const cands = candidates();
      if (cands.length === 0) return { ok: false, error: 'NO_CANDIDATES' };
      pending = { code: cands[randomInt(cands.length)], drawnAt: now() };
      await save(['pending']);
      emit('draw');
      return { ok: true, pending: snap(pending) };
    },

    async confirm() {
      await sanitizePending();
      if (!pending) return { ok: false, error: 'NO_PENDING' };
      const winner = { code: pending.code, confirmedAt: now() };
      winners = [...winners, winner];
      pending = null;
      await save(['winners', 'pending']);
      emit('confirm');
      return { ok: true, winner: snap(winner) };
    },

    async resetWinners() {
      winners = [];
      pending = null;
      await save(['winners', 'pending']);
      emit('reset');
    },
  };
}
