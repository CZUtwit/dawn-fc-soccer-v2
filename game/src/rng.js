// Small deterministic RNG (mulberry32) so demo scenes and replays are stable.

export function makeRng(seed = 7) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
export const len = (x, y) => Math.hypot(x, y);

export function norm(x, y) {
  const l = Math.hypot(x, y);
  return l < 1e-6 ? { x: 0, y: 0 } : { x: x / l, y: y / l };
}

// Move point (x,y) toward (tx,ty) by at most maxStep; returns the new point.
export function moveToward(x, y, tx, ty, maxStep) {
  const dx = tx - x, dy = ty - y;
  const d = Math.hypot(dx, dy);
  if (d <= maxStep || d < 1e-6) return { x: tx, y: ty };
  return { x: x + (dx / d) * maxStep, y: y + (dy / d) * maxStep };
}
