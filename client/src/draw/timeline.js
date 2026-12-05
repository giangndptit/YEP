export function computeTimeline(code, rng = Math.random) {
  const n = code.length;
  const spinMs = 2500;
  const dropIntervalMs = Math.min(1200, Math.max(250, Math.round(6000 / n)));
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const drops = order.map((index, k) => ({ index, atMs: spinMs + k * dropIntervalMs }));
  const arrangeAtMs = spinMs + n * dropIntervalMs + 600;
  const celebrateAtMs = arrangeAtMs + 1500;
  const totalMs = celebrateAtMs + 2000;
  return { spinMs, dropIntervalMs, drops, arrangeAtMs, celebrateAtMs, totalMs };
}
