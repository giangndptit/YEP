export const BALL_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789.';

export function buildBallSet(code) {
  const need = {};
  for (const c of code) need[c] = (need[c] || 0) + 1;
  const balls = [];
  let id = 0;
  for (const char of BALL_CHARS) {
    const count = Math.max(1, need[char] || 0);
    for (let k = 0; k < count; k++) balls.push({ id: id++, char });
  }
  return balls;
}

export function assignDrops(balls, code, rng = Math.random) {
  const pool = {};
  for (const b of balls) (pool[b.char] ||= []).push(b.id);
  return [...code].map((c) => {
    const list = pool[c];
    if (!list || list.length === 0) throw new Error(`No ball available for "${c}"`);
    const k = Math.min(list.length - 1, Math.floor(rng() * list.length));
    return list.splice(k, 1)[0];
  });
}
