// All motion as deterministic functions of time (seconds). 30 fps, 5 s.
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const smoother = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
const bell = (a, b, c, d, x) => smoother(a, b, x) * (1 - smoother(c, d, x));

// cubic Hermite through [time, value, velocity]
function track(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) { const [t0, p0, v0] = keys[i], [t1, p1, v1] = keys[i + 1];
    if (t <= t1) { const h = t1 - t0, s = (t - t0) / h, s2 = s * s, s3 = s2 * s;
      return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * h * v0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * h * v1; } }
  return keys[keys.length - 1][1];
}

export const T = { crouch: 1.6, low: 1.945, off: 2.08, land: 2.42, squash: 2.515 };
export const HOP = 0.52;
// a damped swing that starts `delay` seconds after the landing
export function ring(t, delay, freq, decay) { const u = t - T.land - delay; return u > 0 ? Math.exp(-u * decay) * Math.sin(2 * Math.PI * freq * u) : 0; }

// vertical scale of the lead body (volume preserving: width = 1/sqrt(s))
function stretch(t) {
  let s;
  if (t < T.squash) s = track([
    [T.crouch - 0.2, 1, 0], [T.crouch, 1.012, -0.05], [1.865, 0.864, -0.10], [T.low, 0.855, 0.15],
    [T.off + 0.015, 1.142, 0.8], [2.16, 1.105, -0.8], [2.25, 1.0, -0.4], [2.34, 1.040, 0.5], [T.land, 1.062, -0.8], [T.squash, 0.815, 0]], t);
  else { const u = t - T.squash, k = 5.6, w = Math.PI * 2 * 2.3; s = 1 - 0.185 * Math.exp(-k * u) * (Math.cos(w * u) + (k / w) * Math.sin(w * u)); }
  // breathing, faded out around the hop
  const breath = 1 - bell(1.45, 1.7, 2.9, 3.4, t);
  return s + 0.015 * breath * Math.sin(2 * Math.PI * (t - 0.15) / 1.55);
}
// foot height above the base: parabola, lightly smoothed so take-off/contact are not velocity steps
function rawY(t) { const u = (t - T.off) / (T.land - T.off); return u <= 0 || u >= 1 ? 0 : 4 * HOP * u * (1 - u); }
function footY(t) { let s = 0, n = 0; for (let k = -4; k <= 4; k++) { const w = 5 - Math.abs(k); s += w * rawY(t + k * 0.004); n += w; } return s / n; }

// damped spring simulations (secondary motion), driven by acceleration of the lid seat
const DT = 1 / 600, T0 = -1.0, NS = Math.ceil(7 / DT);
function seatY(t) { return footY(t) + 1.52 * stretch(t); }
function spring(freq, damp, gain, floor) {
  const out = new Float32Array(NS); let x = 0, v = 0; const w = 2 * Math.PI * freq;
  for (let i = 0; i < NS; i++) { const t = T0 + i * DT, e = 0.012;
    const acc = (seatY(t + e) - 2 * seatY(t) + seatY(t - e)) / (e * e);
    v += (-w * w * x - 2 * damp * w * v - gain * acc) * DT; x += v * DT;
    if (floor !== undefined && x < floor) { x = floor; v = v < 0 ? -v * 0.45 : v; }
    out[i] = x; }
  return out;
}
let SP = null;
function sample(a, t) { const f = clamp((t - T0) / DT, 0, NS - 2), i = f | 0; return a[i] + (a[i + 1] - a[i]) * (f - i); }
function springs() {
  if (!SP) SP = { lid: spring(4.6, 0.16, 0.20, 0), handle: spring(3.1, 0.14, 0.34), spout: spring(3.8, 0.17, 0.12) };
  return SP;
}

// linear travel, softened at both ends by m
const ramp = (a, b, x, m) => { const u = clamp((x - a) / (b - a), 0, 1); return u + m * (u * u * (3 - 2 * u) - u); };
// the happy eyes: shut over 7 frames of 60, held 0.5 s, reopened over 10
const joy = (t) => ramp(190.5 / 60, 197.5 / 60, t, 0.5) * (1 - ramp(227 / 60, 237.4 / 60, t, 0.25));

function blink(t, at, close = 0.085, hold = 0.035, open = 0.13) { return smooth(at, at + close, t) * (1 - smooth(at + close + hold, at + close + hold + open, t)); }

export function leadPose(t) {
  const S = springs();
  const s = stretch(t), y = footY(t);
  const glanceEye = bell(1.00, 1.18, 1.64, 1.80, t), lastLook = bell(4.30, 4.45, 4.85, 5.2, t), glanceBody = bell(1.08, 1.34, 1.62, 1.86, t);
  const lookUp = bell(1.70, 1.92, 2.18, 2.45, t);
  const pleased = smoother(2.88, 3.40, t), cheer = joy(t + 2.5 / 60);   // brows and cheeks lead the lids
  const since = t - T.land;
  const jolt = since > 0 ? Math.exp(-since * 7) * Math.sin(since * 42) : 0;
  return {
    s, y,
    lean: 0.085 * glanceBody - 0.014 * pleased * Math.sin((t - 3) * 2.1) - 0.004 * Math.sin(t * 2.3),
    nod: 0.035 * bell(1.65, 1.95, 2.0, 2.12, t) - 0.025 * bell(2.0, 2.12, 2.2, 2.4, t),
    blink: Math.max(blink(t, 0.45), blink(t, 2.432, 0.066, 0.052, 0.16)),
    happy: joy(t),
    cheer,
    gazeX: 1.0 * glanceEye - 0.10 * lastLook,
    gazeY: -0.80 * glanceEye + 0.55 * lookUp + 0.10 * pleased,
    wide: bell(1.95, 2.08, 2.3, 2.45, t),
    squint: bell(1.68, 1.9, 1.96, 2.08, t) * 0.55,
    pleased,
    brow: 0.04 * bell(1.55, 1.68, 1.76, 1.9, t) - 0.035 * bell(1.76, 1.94, 1.98, 2.08, t) + 0.075 * bell(2.02, 2.14, 2.35, 2.5, t) - 0.03 * bell(2.4, 2.5, 2.6, 2.85, t) + 0.042 * pleased + 0.028 * cheer + 0.045 * glanceEye,
    smile: 0.55 + 0.50 * pleased - 0.35 * bell(1.7, 1.95, 2.0, 2.1, t),
    mouthOpen: bell(2.04, 2.18, 2.34, 2.46, t) + 0.55 * smoother(3.05, 3.40, t) * (1 - 0.12 * smoother(3.9, 4.6, t)),
    lidUp: sample(S.lid, t - 0.07) + 0.085 * Math.max(0, ring(t, 0.085, 3.4, 5.5)),
    lidTilt: ring(t, 0.07, 4.6, 4.2) * 0.14 + sample(S.lid, t - 0.09) * 0.5,
    handle: clamp(sample(S.handle, t - 0.085), -0.30, 0.30) + 0.20 * ring(t, 0.085, 2.8, 4.0),
    spout: clamp(sample(S.spout, t - 0.02), -0.12, 0.12),
    led: 1 - (since > 0 && since < 0.45 ? 0.75 * Math.max(0, Math.sin(since * 38)) * (1 - since / 0.45) : 0),
    jolt,
    contact: y < 0.004,
  };
}

export function sleeperPose(t) {
  const stir = bell(2.50, 2.80, 3.05, 3.60, t);
  const b = Math.sin(2 * Math.PI * t / 2.7 - 0.9);
  return { s: 1 + 0.018 * b - 0.028 * stir, lean: -0.055 * stir + 0.006 * Math.sin(2 * Math.PI * t / 2.7 - 2.0),
    mouth: 0.5 + 0.5 * b + 0.6 * stir, stir, brow: 0.03 * stir + 0.006 * b };
}

export function cameraPose(t) {
  const u = clamp(t / 5, 0, 1);
  const e = 0.22 * u + 0.78 * u * u * (3 - 2 * u);             // eased, never fully stopped
  return { dist: 19.1 * (1 - 0.08 * e), yaw: (-3.4 + 6.2 * e) * Math.PI / 180, el: (14.2 - 1.2 * e) * Math.PI / 180,
    target: [0.07 - 0.05 * e, 1.62 + 0.10 * e, 0] };
}
