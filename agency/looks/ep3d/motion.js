// Easing, keyframe tracks and settle curves. Pure functions of time; used by the shot table and the scene.
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, u) => a + (b - a) * u;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const smoother = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
export const EASE = {
  io: (u) => u * u * u * (u * (u * 6 - 15) + 10),
  s: (u) => u * u * (3 - 2 * u),
  lin: (u) => u,
  in: (u) => u * u * u,
  in2: (u) => u * u,
  out: (u) => 1 - (1 - u) ** 3,
  out2: (u) => 1 - (1 - u) ** 2,
  back: (u) => { const s = 1.9, v = u - 1; return 1 + v * v * ((s + 1) * v + s); },   // overshoot then settle
  hold: (u) => (u < 1 ? 0 : 1),
};
const mix = (a, b, u) => Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * u) : a + (b - a) * u;
// keys: [[time, value, easeIntoThisKey?], ...]; value is a number or an array. Flat before the first and after the last.
export function key(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1, e] = keys[i];
    if (t <= t1) { const [t0, v0] = keys[i - 1]; return mix(v0, v1, EASE[e || 'io']((t - t0) / (t1 - t0))); }
  }
  return keys[keys.length - 1][1];
}
// damped wobble that starts at t0: 0 before, amp*sin after
export const ring = (t, t0, amp, freq = 4, decay = 6) => t > t0 ? amp * Math.exp(-(t - t0) * decay) * Math.sin(2 * Math.PI * freq * (t - t0)) : 0;
// 0 -> 1 -> 0 window
export const bell = (a, b, c, d, x) => smoother(a, b, x) * (1 - smoother(c, d, x));
// parabolic arc between two points, `h` extra height at the middle
export const arc = (p0, p1, h, u) => { const v = mix(p0, p1, u); v[1] += h * 4 * u * (1 - u); return v; };
export const add = (a, b) => a.map((x, i) => x + b[i]);
export const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
