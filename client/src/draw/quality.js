// Projector laptops are often weak integrated GPUs driving a large display.
// `/draw?lite` starts in low quality; otherwise the scene drops to low quality by
// itself when the frame rate stays low (see LotteryScene's PerformanceMonitor).

export function isLiteMode(search = typeof window === 'undefined' ? '' : window.location.search) {
  const params = new URLSearchParams(search);
  return params.has('lite') && params.get('lite') !== '0';
}

// Device pixel ratio for the WebGL canvas: never above 1.25 (a 2× retina laptop
// would otherwise render ~2.5× the pixels), and exactly 1 in low quality.
export function canvasDpr(low) {
  return low ? 1 : [1, 1.25];
}
