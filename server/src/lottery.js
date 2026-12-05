import crypto from 'node:crypto';
import { normalizeCode, isValidCode, parseWhitelist } from './codes.js';

export async function createLottery(
  store,
  { randomInt = crypto.randomInt, now = () => new Date().toISOString() } = {},
) {
  let whitelist = await store.read('whitelist', []);
  let checkins = await store.read('checkins', []);
  let winners = await store.read('winners', []);
  let pending = await store.read('pending', null);

  const snap = (v) => structuredClone(v);
  const save = (names) =>
    Promise.all(
      names.map((n) => {
        const v = { whitelist, checkins, winners, pending }[n];
        return store.write(n, snap(v));
      }),
    );

  // Writes of different files are not atomic together: a crash between
  // confirm()'s winners/pending writes or reset()'s checkins/pending writes can
  // leave a pending that is already a winner or no longer checked in. Such a
  // pending must never be confirmed (double winner / non-attendee winner).
  async function sanitizePending() {
    if (!pending) return;
    const isWinner = winners.some((w) => w.code === pending.code);
    const isCheckedIn = checkins.some((c) => c.code === pending.code);
    if (isWinner || !isCheckedIn) {
      pending = null;
      await save(['pending']);
    }
  }

  await sanitizePending();

  function candidates() {
    const won = new Set(winners.map((w) => w.code));
    return checkins.filter((c) => !won.has(c.code)).map((c) => c.code);
  }

  return {
    async setWhitelist(text) {
      const { codes, errors } = parseWhitelist(String(text).replace(/^﻿/, ''));
      if (errors.length) return { ok: false, errors };
      whitelist = codes;
      const set = new Set(codes);
      checkins = checkins.filter((c) => set.has(c.code));
      const names = ['whitelist', 'checkins'];
      if (pending && !checkins.some((c) => c.code === pending.code)) {
        pending = null;
        names.push('pending');
      }
      await save(names);
      return { ok: true, count: codes.length };
    },

    async checkin(raw) {
      const code = normalizeCode(raw);
      if (!isValidCode(code)) return { ok: false, error: 'INVALID_CODE' };
      if (!whitelist.includes(code)) return { ok: false, error: 'NOT_IN_WHITELIST' };
      if (checkins.some((c) => c.code === code)) return { ok: false, error: 'ALREADY_CHECKED_IN' };
      checkins = [...checkins, { code, checkedInAt: now() }];
      await save(['checkins']);
      return { ok: true, code };
    },

    publicState(raw) {
      let me = null;
      if (raw !== undefined && raw !== null) {
        const code = normalizeCode(raw);
        me = { code, checkedIn: checkins.some((c) => c.code === code) };
      }
      return {
        checkins: checkins.map((c) => c.code),
        winners: winners.map((w) => w.code),
        me,
      };
    },

    adminState() {
      return {
        whitelist: [...whitelist],
        checkins: snap(checkins),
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
      return { ok: true, pending: snap(pending) };
    },

    async confirm() {
      await sanitizePending();
      if (!pending) return { ok: false, error: 'NO_PENDING' };
      const winner = { code: pending.code, confirmedAt: now() };
      winners = [...winners, winner];
      pending = null;
      await save(['winners', 'pending']);
      return { ok: true, winner: snap(winner) };
    },

    async reset({ checkins: rc = false, winners: rw = false } = {}) {
      const names = [];
      if (rc) {
        checkins = [];
        pending = null;
        names.push('checkins', 'pending');
      }
      if (rw) {
        winners = [];
        pending = null;
        names.push('winners', 'pending');
      }
      await save([...new Set(names)]);
    },
  };
}
