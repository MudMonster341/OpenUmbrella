// Art-directed physics for ep3d. Pure closed forms, or seeded simulations precomputed at a fixed step and read back with
// sim.at(t) in any order. No clocks, no Math.random, no imports. Same input, same output.
// Units: lead head width = 1.0, Y up, seconds, radians. Vectors are [x, y, z] arrays (anything with .x .y .z is accepted).
// G = 30 is real gravity if one head is 33 cm (toy scale). Lower it for float, raise it for snap.
// Simulations clamp: before their start they return the first state, after `duration` the last one.
// Construction does the work; build each sim once, not once per frame.

export const G = 30;
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const lerp = (a, b, u) => a + (b - a) * u;
const sstep = (a, b, x) => { const u = clamp((x - a) / (b - a || 1e-9)); return u * u * (3 - 2 * u); };
const arr = (v, d = [0, 0, 0]) => v == null ? d.slice() : Array.isArray(v) || ArrayBuffer.isView(v) ? [v[0], v[1], v[2]] : [v.x, v.y, v.z];
const fnOf = (v) => typeof v === 'function' ? (t) => arr(v(t)) : ((c) => () => c)(arr(v));
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a, d = [0, 1, 0]) => { const l = len(a); return l > 1e-12 ? mul(a, 1 / l) : d.slice(); };

export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Sample a fixed-step track: returns [index, fraction].
const cursor = (t, t0, dt, n) => { const u = clamp((t - t0) / dt, 0, n - 1), i = Math.min(n - 2, Math.floor(u)); return [i, u - i]; };

// A clock that eases to a dead stop at `stop` (over `ramp` seconds) and restarts at `resume`. Feed it to any at(t).
export function freezeTime(t, stop, ramp = 0.3, resume = Infinity) {
  if (t > resume) return freezeTime(resume, stop, ramp) + (t - resume);
  const a = stop - ramp;
  if (t <= a || ramp <= 0) return Math.min(t, stop);
  const u = clamp((t - a) / (2 * ramp));                       // speed falls linearly from 1 to 0 over 2*ramp
  return a + 2 * ramp * (u - u * u / 2);                       // ends exactly at `stop`
}

/* ---------------------------------------------------------------- 1. damped springs, exact solution */

// Displacement and velocity of a unit-mass spring about 0: frequency f (Hz), damping ratio z, after tau seconds.
function springFree(x0, v0, f, z, tau) {
  const w = TAU * f;
  if (Math.abs(z - 1) < 1e-4) { const e = Math.exp(-w * tau), c = v0 + w * x0; return [(x0 + c * tau) * e, (v0 - w * c * tau) * e]; }
  if (z < 1) {
    const wd = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * tau), c = Math.cos(wd * tau), s = Math.sin(wd * tau), b = (v0 + z * w * x0) / wd;
    return [e * (x0 * c + b * s), e * ((b * wd - z * w * x0) * c - (x0 * wd + z * w * b) * s)];
  }
  const q = w * Math.sqrt(z * z - 1), r1 = -z * w + q, r2 = -z * w - q, A = (v0 - r2 * x0) / (r1 - r2), B = x0 - A;
  const e1 = Math.exp(r1 * tau), e2 = Math.exp(r2 * tau);
  return [A * e1 + B * e2, A * r1 * e1 + B * r2 * e2];
}

// spring(t, {from, to, v0, t0, f, z, weight}) -> {x, v}. from/to/v0 are numbers or arrays. weight > 1 = heavier = slower.
export function spring(t, { from = 0, to = 1, v0 = 0, t0 = 0, f = 2, z = 0.35, weight = 1 } = {}) {
  const fw = f / Math.sqrt(weight), tau = Math.max(0, t - t0);
  const one = (a, b, v) => { const [x, dx] = springFree(a - b, v, fw, z, tau); return { x: b + x, v: t < t0 ? 0 : dx }; };
  if (typeof from === 'number' && typeof to === 'number') return one(from, to, typeof v0 === 'number' ? v0 : 0);
  const n = (typeof from === 'number' ? to : from).length ?? 3;
  const pick = (q, i) => typeof q === 'number' ? q : arr(q)[i];
  const r = Array.from({ length: n }, (_, i) => one(pick(from, i), pick(to, i), pick(v0, i)));
  return { x: r.map((o) => o.x), v: r.map((o) => o.v) };
}

// Target that changes over time, followed by a spring: keys [[time, value], ...] (first is the rest value). Exact, any order.
export function springKeys(t, keys, { f = 2, z = 0.35, weight = 1 } = {}) {
  const vec = typeof keys[0][1] !== 'number';
  let x = vec ? arr(keys[0][1]) : keys[0][1], v = vec ? [0, 0, 0] : 0;
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) break;
    const d = vec ? sub(arr(keys[i][1]), arr(keys[i - 1][1])) : keys[i][1] - keys[i - 1][1];
    const s = spring(t, { from: 0, to: 1, t0: keys[i][0], f, z, weight });
    if (vec) { x = add(x, mul(d, s.x)); v = add(v, mul(d, s.v)); } else { x += d * s.x; v += d * s.v; }
  }
  return { x, v };
}

// Artist's solve: the spring that peaks `overshoot` (fraction of the move, 0..0.9) past the target, `rise` seconds after it starts.
export function springFor({ overshoot = 0.15, rise = 0.3 } = {}) {
  const o = clamp(overshoot, 1e-4, 0.9), L = Math.log(o), z = -L / Math.hypot(Math.PI, L);
  return { f: 1 / (2 * rise * Math.sqrt(1 - z * z)), z };
}

// When to start a spring so that it first reaches the target (mark 'cross') or its overshoot peak (mark 'peak') at `at`.
export function springStart(at, { f = 2, z = 0.35, weight = 1, mark = 'cross' } = {}) {
  const fw = f / Math.sqrt(weight), zz = Math.min(z, 0.999), wd = TAU * fw * Math.sqrt(1 - zz * zz);
  return at - (mark === 'peak' ? Math.PI : Math.PI - Math.acos(zz)) / wd;
}

/* ---------------------------------------------------------------- 2. ballistic flight and tumbling */

// Flight that leaves `from` at t0 and passes through `to` at time `at`. drag (1/s) is linear; exaggeration bends the arc
// more (>1) or less (<1) by scaling gravity, and still hits both marks. Alternatively give v0 instead of to/at.
export function ballistic({ from, to, t0 = 0, at = 1, v0, gravity = G, drag = 0, exaggeration = 1 } = {}) {
  const p0 = arr(from), g = [0, -gravity * exaggeration, 0], k = drag, T = Math.max(1e-4, at - t0);
  const E = (tau) => k > 1e-6 ? (1 - Math.exp(-k * tau)) / k : tau;                 // integral of e^-kt
  const Gk = (tau) => k > 1e-3 ? (tau - E(tau)) / k : tau * tau / 2 - k * tau ** 3 / 6; // its integral
  const u = v0 ? arr(v0) : mul(sub(sub(arr(to), p0), mul(g, Gk(T))), 1 / E(T));
  const sample = (t) => {
    const tau = Math.max(0, t - t0), e = Math.exp(-k * tau);
    return { pos: [0, 1, 2].map((i) => p0[i] + u[i] * E(tau) + g[i] * Gk(tau)), vel: [0, 1, 2].map((i) => u[i] * e + g[i] * E(tau)) };
  };
  return { at: sample, v0: u, t0 };
}

// Speed up and flight time for a toss from y0 to y1 that tops out at height `apex` (no drag).
export function apexToss({ y0 = 0, y1 = 0, apex = 1, gravity = G } = {}) {
  const top = Math.max(apex, y0, y1), vy = Math.sqrt(2 * gravity * (top - y0));
  return { vy, duration: (vy + Math.sqrt(2 * gravity * (top - y1))) / gravity };
}

const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qnorm = (q) => { const l = Math.hypot(...q) || 1; return q.map((v) => v / l); };
const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
export const qrot = (q, v) => { const u = [q[0], q[1], q[2]], c = cross(u, v); return add(v, add(mul(c, 2 * q[3]), mul(cross(u, c), 2))); };
const qlerp = (a, b, f) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1; return qnorm(a.map((v, i) => v + (b[i] * s - v) * f)); };
export function qAxis(axis, angle) { const n = norm(arr(axis)), s = Math.sin(angle / 2); return [n[0] * s, n[1] * s, n[2] * s, Math.cos(angle / 2)]; }
export const boxInertia = (w, h, d, m = 1) => [m / 12 * (h * h + d * d), m / 12 * (w * w + d * d), m / 12 * (w * w + h * h)];

// Torque-free spin (conserves angular momentum, wobbles about unequal axes). inertia: principal moments; spin: rad/s in
// body axes. pose {t, quat} is hit exactly: the whole motion is rotated to pass through it. quat is [x,y,z,w].
export function tumble({ inertia = [1, 2, 3], spin = [0.5, 4, 0.2], quat = [0, 0, 0, 1], t0 = 0, duration = 4, pose, dt = 1 / 480 } = {}) {
  const I = arr(inertia), n = Math.ceil(duration / dt) + 2, Q = [], W = [];
  let q = qnorm(quat), w = arr(spin);
  const dw = (x) => [(I[1] - I[2]) * x[1] * x[2] / I[0], (I[2] - I[0]) * x[2] * x[0] / I[1], (I[0] - I[1]) * x[0] * x[1] / I[2]];
  const dq = (a, x) => qmul(a, [x[0], x[1], x[2], 0]).map((v) => v / 2);
  for (let i = 0; i < n; i++) {
    Q.push(q); W.push(w);
    const k1 = dw(w), w2 = add(w, mul(k1, dt / 2)), k2 = dw(w2), w3 = add(w, mul(k2, dt / 2)), k3 = dw(w3), w4 = add(w, mul(k3, dt)), k4 = dw(w4);
    const a1 = dq(q, w), a2 = dq(q.map((v, j) => v + a1[j] * dt / 2), w2), a3 = dq(q.map((v, j) => v + a2[j] * dt / 2), w3), a4 = dq(q.map((v, j) => v + a3[j] * dt), w4);
    q = qnorm(q.map((v, j) => v + dt / 6 * (a1[j] + 2 * a2[j] + 2 * a3[j] + a4[j])));
    w = w.map((v, j) => v + dt / 6 * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]));
  }
  let R = [0, 0, 0, 1];
  const raw = (t) => { const [i, f] = cursor(t, t0, dt, n); return { quat: qlerp(Q[i], Q[i + 1], f), omega: W[i].map((v, j) => lerp(v, W[i + 1][j], f)) }; };
  if (pose) R = qmul(qnorm(pose.quat), qinv(raw(pose.t).quat));
  return { at: (t) => { const s = raw(t); return { quat: qmul(R, s.quat), omega: s.omega }; }, inertia: I };
}

// A thrown object: ballistic path plus tumble. -> at(t) = {pos, vel, quat, omega}
export function flight(opts = {}) {
  const b = ballistic(opts), r = tumble({ duration: (opts.at ?? 1) - (opts.t0 ?? 0) + 2, ...opts, ...(opts.tumble ?? {}) });
  return { at: (t) => ({ ...b.at(t), ...r.at(t) }), v0: b.v0 };
}

/* ---------------------------------------------------------------- 3. chain, cable, line */

/* chain({from, to, nodes, length, ...}) : node 0 is end A, the last node is end B.
   from / to: a point or fn(t) = pinned there. Or {pos, mass, vel, accel, gravity, pin} for a body on the end
   (pin false = free). accel is extra acceleration (an engine); gravity scales that end's gravity.
   length: rest length of the whole line (default: straight distance). mass: of the line itself. taper: far-end node
   mass as a fraction of the near-end one (<1 makes a whip crack). damping: 1/s. settle: hang it first.
   events: {t, snap: segmentIndex, recoil: speed, whip: [vx,vy,vz], reach: nodes} | {t, release: 'from'|'to'}
   at(t) -> {points: Float32Array(3*nodes), vel: Float32Array, broken: segment|-1, span: |A-B|, tension} */
export function chain({ from, to, nodes = 40, length, mass = 1, taper = 1, gravity = G, damping = 0.15, t0 = 0, duration = 3, dt = 1 / 240, settle = true, events = [] } = {}) {
  const N = Math.max(2, Math.round(nodes));
  const end = (e) => {
    const body = e && typeof e === 'object' && !Array.isArray(e) && e.pos !== undefined;
    const pinned = body ? e.pin === true : true;
    return { pos: fnOf(body ? e.pos : e), pinned, mass: body ? e.mass ?? 1 : 0, vel: arr(body ? e.vel : null), accel: arr(body ? e.accel : null), g: body ? e.gravity ?? 1 : 1 };
  };
  const A = end(from), B = end(to), pa = A.pos(t0), pb = B.pos(t0);
  const L = length ?? len(sub(pb, pa)), seg = L / (N - 1);
  const m = Array.from({ length: N }, (_, i) => mass / N * lerp(1, Math.max(0.02, taper), i / (N - 1)));
  m[0] += A.mass; m[N - 1] += B.mass;
  const w = m.map((v) => 1 / Math.max(1e-6, v));
  if (A.pinned) w[0] = 0; if (B.pinned) w[N - 1] = 0;
  const X = new Float64Array(3 * N), V = new Float64Array(3 * N), P = new Float64Array(3 * N), dX = new Float64Array(3 * N), on = new Uint8Array(N - 1).fill(1);
  // initial shape: a line from A to B, bowed (by gravity's direction, or sideways) to hold the spare length
  const span = len(sub(pb, pa)), bow = Math.sqrt(Math.max(0, L * L - span * span)) * 0.45;
  const axis = norm(sub(pb, pa), [0, -1, 0]); let side = sub([0, -1, 0], mul(axis, -axis[1])); if (len(side) < 0.2) side = [1, 0, 0]; side = norm(side);
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    for (let k = 0; k < 3; k++) X[3 * i + k] = lerp(pa[k], pb[k], u) + side[k] * bow * Math.sin(Math.PI * u) + 1e-5 * Math.sin(i * 2.1 + k) * (i > 0 && i < N - 1);
  }
  const nx = new Float64Array(3 * (N - 1)), diag = new Float64Array(N - 1), up = new Float64Array(N - 1), lo = new Float64Array(N - 1), rhs = new Float64Array(N - 1), lam = new Float64Array(N - 1);
  let tension = 0;
  // Newton on the length constraints; a chain gives a tridiagonal system, so each iteration is solved directly.
  function project() {
    let first = 0;
    for (let it = 0; it < 24; it++) {
      let worst = 0;
      for (let i = 0; i < N - 1; i++) {
        const a = 3 * i, dx = X[a + 3] - X[a], dy = X[a + 4] - X[a + 1], dz = X[a + 5] - X[a + 2], d = Math.hypot(dx, dy, dz) || 1e-9;
        nx[a] = dx / d; nx[a + 1] = dy / d; nx[a + 2] = dz / d;
        const live = on[i] && w[i] + w[i + 1] > 0;
        rhs[i] = live ? -(d - seg) : 0; diag[i] = live ? (w[i] + w[i + 1]) * (1 + 1e-7) : 1;
        if (live) worst = Math.max(worst, Math.abs(d - seg) / seg);
      }
      if (worst < 1e-5) break;
      const nn = (i, j) => nx[3 * i] * nx[3 * j] + nx[3 * i + 1] * nx[3 * j + 1] + nx[3 * i + 2] * nx[3 * j + 2];
      for (let i = 0; i < N - 1; i++) {
        const live = on[i] && w[i] + w[i + 1] > 0;
        up[i] = live && i < N - 2 && on[i + 1] ? -w[i + 1] * nn(i, i + 1) : 0;
        lo[i] = live && i > 0 && on[i - 1] ? -w[i] * nn(i - 1, i) : 0;
      }
      // Thomas algorithm
      let c = up[0] / diag[0], d = rhs[0] / diag[0]; up[0] = c; rhs[0] = d;
      for (let i = 1; i < N - 1; i++) { let den = diag[i] - lo[i] * up[i - 1]; if (!(Math.abs(den) > 1e-9)) den = 1e-9; up[i] /= den; rhs[i] = (rhs[i] - lo[i] * rhs[i - 1]) / den; }
      lam[N - 2] = rhs[N - 2];
      for (let i = N - 3; i >= 0; i--) lam[i] = rhs[i] - up[i] * lam[i + 1];
      // move the nodes; limit the largest actual move (a kinked or over-stretched chain can ask for a wild step)
      let big = 0; dX.fill(0);
      for (let i = 0; i < N - 1; i++) for (let k = 0; k < 3; k++) { dX[3 * i + k] -= w[i] * nx[3 * i + k] * lam[i]; dX[3 * i + 3 + k] += w[i + 1] * nx[3 * i + k] * lam[i]; }
      for (let i = 0; i < N; i++) big = Math.max(big, Math.hypot(dX[3 * i], dX[3 * i + 1], dX[3 * i + 2]));
      const s = big > seg * 0.6 ? seg * 0.6 / big : 1;
      for (let i = 0; i < 3 * N; i++) X[i] += dX[i] * s;
      if (it === 0) { first = 0; for (let i = 0; i < N - 1; i++) first = Math.max(first, -lam[i]); }
    }
    return first;
  }
  function step(t, h, damp) {
    P.set(X);
    const keep = Math.exp(-damp * h);
    for (let i = 0; i < N; i++) {
      if (w[i] === 0) continue;
      const e = i === 0 ? A : i === N - 1 ? B : null;
      for (let k = 0; k < 3; k++) {
        const a = (k === 1 ? -gravity * (e ? e.g : 1) : 0) + (e ? e.accel[k] : 0);
        V[3 * i + k] = V[3 * i + k] * keep + a * h; X[3 * i + k] += V[3 * i + k] * h;
      }
    }
    if (w[0] === 0) X.set(A.pos(t), 0);
    if (w[N - 1] === 0) X.set(B.pos(t), 3 * (N - 1));
    // Two free bodies on a line: a long-range tie at 98% of the length hands the jerk straight to them, so it lands
    // nearly dead (no rubbery rebound). The last 2% of straightening is given up for that.
    const l = 3 * (N - 1), most = L * 0.98;
    if (broken < 0 && w[0] > 0 && w[N - 1] > 0) {
      const dx = X[l] - X[0], dy = X[l + 1] - X[1], dz = X[l + 2] - X[2], d = Math.hypot(dx, dy, dz);
      if (d > most) { const q = (d - most) / d / (w[0] + w[N - 1]); X[0] += dx * q * w[0]; X[1] += dy * q * w[0]; X[2] += dz * q * w[0]; X[l] -= dx * q * w[N - 1]; X[l + 1] -= dy * q * w[N - 1]; X[l + 2] -= dz * q * w[N - 1]; }
    }
    tension = project() / (h * h);
    for (let i = 0; i < 3 * N; i++) V[i] = (X[i] - P[i]) / h;
  }
  let broken = -1;
  if (settle) { for (let i = 0; i < 720; i++) step(t0, 1 / 120, 4); V.fill(0); }
  for (let k = 0; k < 3; k++) { if (!A.pinned) V[k] = A.vel[k]; if (!B.pinned) V[3 * (N - 1) + k] = B.vel[k]; }
  if (!settle) project();

  const steps = Math.ceil(duration / dt) + 2, FX = new Float32Array(steps * 3 * N), FV = new Float32Array(steps * 3 * N), FB = new Int16Array(steps), FT = new Float32Array(steps);
  const queue = [...events].sort((a, b) => a.t - b.t); let q = 0;
  for (let s = 0; s < steps; s++) {
    FX.set(X, s * 3 * N); FV.set(V, s * 3 * N); FB[s] = broken; FT[s] = tension;
    const t = t0 + s * dt;
    while (q < queue.length && queue[q].t < t + dt - 1e-9) {
      const e = queue[q++];
      if (e.release) { const i = e.release === 'from' ? 0 : N - 1, b = i ? B : A; w[i] = 1 / Math.max(1e-6, m[i] + (b.pinned && !b.mass ? mass / N : 0)); }
      if (e.snap !== undefined) {
        const c = broken = clamp(Math.round(e.snap), 0, N - 2); on[c] = 0;
        const reach = e.reach ?? N / 4, speed = e.recoil ?? 0, whip = arr(e.whip);
        const d = norm([X[3 * c + 3] - X[3 * c], X[3 * c + 4] - X[3 * c + 1], X[3 * c + 5] - X[3 * c + 2]]);
        for (let i = 0; i < N; i++) {
          if (w[i] === 0) continue;
          const dist = i <= c ? c - i : i - c - 1, f = Math.exp(-dist / Math.max(0.5, reach)) * Math.min(1, m[c] / m[i]), sg = i <= c ? -1 : 1;
          for (let k = 0; k < 3; k++) V[3 * i + k] += (sg * d[k] * speed + whip[k]) * f;
        }
      }
    }
    step(t + dt, dt, damping);
  }
  const at = (t) => {
    const [i, f] = cursor(t, t0, dt, steps), a = i * 3 * N, b = a + 3 * N;
    const points = new Float32Array(3 * N), vel = new Float32Array(3 * N);
    for (let j = 0; j < 3 * N; j++) { points[j] = FX[a + j] + (FX[b + j] - FX[a + j]) * f; vel[j] = FV[a + j] + (FV[b + j] - FV[a + j]) * f; }
    const l = 3 * (N - 1);
    return { points, vel, broken: FB[f > 0.999 ? i + 1 : i], span: Math.hypot(points[l] - points[0], points[l + 1] - points[1], points[l + 2] - points[2]), tension: lerp(FT[i], FT[i + 1], f) };
  };
  return { at, nodes: N, seg, length: L, masses: m };
}

// Time at which two free bodies {pos, vel, accel} are first `length` apart (to place a twang, a jerk, a sound). null if never.
export function tautTime(a, b, length, maxT = 20) {
  const p = sub(arr(b.pos), arr(a.pos)), v = sub(arr(b.vel), arr(a.vel)), c = sub(arr(b.accel), arr(a.accel));
  const d = (t) => len(add(p, add(mul(v, t), mul(c, t * t / 2)))) - length;
  if (d(0) >= 0) return 0;
  for (let t = 0.02; t <= maxT; t += 0.02) if (d(t) >= 0) { let lo = t - 0.02, hi = t; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (d(m) >= 0) hi = m; else lo = m; } return hi; }
  return null;
}

// Inelastic/elastic jerk along a line: shared by mass. va, vb velocities, dir from a to b. -> {va, vb, impulse}
export function jerk({ va, vb, ma = 1, mb = 1, dir, restitution = 0 } = {}) {
  const n = norm(arr(dir)), u = arr(va), v = arr(vb), rel = dot(sub(v, u), n);
  const J = rel > 0 ? (1 + restitution) * rel / (1 / ma + 1 / mb) : 0;
  return { va: add(u, mul(n, J / ma)), vb: sub(v, mul(n, J / mb)), impulse: J };
}

// Visible vibration of a line that has just gone taut: sideways offset at fraction u along it (first three harmonics).
export function twang(u, t, { t0 = 0, amp = 0.2, f = 9, decay = 4, pluck = 0.3 } = {}) {
  const tau = t - t0; if (tau <= 0) return 0;
  let s = 0; const p = clamp(pluck, 0.05, 0.95);
  for (let n = 1; n <= 3; n++) s += Math.sin(n * Math.PI * p) / (n * n) * Math.sin(n * Math.PI * u) * Math.sin(TAU * f * n * tau) * Math.exp(-decay * n * tau);
  return amp * s / Math.sin(Math.PI * p);
}

// Fully directed travelling whip: a pulse that starts at u = 0 at t0 and reaches u = 1 `travel` seconds later,
// growing by `grow` on the way. Sideways offset at fraction u. Add to chain points when the sim's whip is not enough.
export function whipWave(u, t, { t0 = 0, travel = 0.35, amp = 0.5, width = 0.18, grow = 1.6 } = {}) {
  const head = (t - t0) / travel; if (head <= -width || t <= t0) return 0;
  const x = (u - head) / width;
  return amp * (1 + (grow - 1) * clamp(head)) * x * Math.exp(0.5 - x * x / 2) * sstep(0, width, u) * (1 - sstep(1, 1.6, head));
}

/* ---------------------------------------------------------------- 4. pendulums */

// Exact period of a pendulum released at angle `amp`: arithmetic-geometric mean form.
export function pendulumPeriod(length, amp = 0, gravity = G) {
  let a = 1, b = Math.cos(amp / 2);
  for (let i = 0; i < 8; i++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
  return TAU * Math.sqrt(length / gravity) / a;
}

/* town({pivots, lengths, pulse, pulses, gravity, damping, duration})
   pulse: {t, origin, speed, amp (peak angle at the origin), falloff (distance over which amp drops to 1/e), dir}
   Each house is struck when the front reaches its pivot, so the swing spreads in sequence.
   at(t) -> {angle: Float32Array, vel: Float32Array}; angle is positive towards pulse.dir (horizontal).
   bob(i, t) -> {pos, angle, dir}. arrive[i] = time house i is struck. */
export function town({ pivots, lengths, pulse, pulses, gravity = G, damping = 0.12, t0 = 0, duration = 6, dt = 1 / 240 } = {}) {
  const P = pivots.map((p) => arr(p)), n = P.length, Ls = P.map((_, i) => Array.isArray(lengths) ? lengths[i] : lengths ?? 5);
  const list = pulses ?? [pulse ?? {}];
  const hits = P.map((p) => list.map(({ t = 0, origin, speed = 20, amp = 0.15, falloff = 60 }) => {
    const d = len(sub(p, arr(origin))); return { t: t + d / Math.max(1e-3, speed), amp: amp * Math.exp(-d / Math.max(1e-3, falloff)) };
  }).sort((a, b) => a.t - b.t));
  const dir = norm(arr(list[0].dir, [1, 0, 0]));
  const steps = Math.ceil(duration / dt) + 2, A = new Float32Array(steps * n), W = new Float32Array(steps * n);
  for (let i = 0; i < n; i++) {
    const k = gravity / Ls[i];
    let th = 0, om = 0, t = t0, q = 0;
    const adv = (h) => {
      if (h <= 0) return;
      const f = (x, v) => -k * Math.sin(x) - damping * v;
      const v1 = om, a1 = f(th, om), v2 = om + a1 * h / 2, a2 = f(th + v1 * h / 2, v2), v3 = om + a2 * h / 2, a3 = f(th + v2 * h / 2, v3), v4 = om + a3 * h, a4 = f(th + v3 * h, v4);
      th += h / 6 * (v1 + 2 * v2 + 2 * v3 + v4); om += h / 6 * (a1 + 2 * a2 + 2 * a3 + a4);
    };
    for (let s = 0; s < steps; s++) {
      A[s * n + i] = th; W[s * n + i] = om;
      const next = t0 + (s + 1) * dt;
      while (q < hits[i].length && hits[i][q].t < next) {
        const h = hits[i][q++]; adv(h.t - t); t = Math.max(t, h.t);
        om += Math.sqrt(2 * k * (1 - Math.cos(h.amp)));       // the speed that carries it from rest to angle amp
      }
      adv(next - t); t = next;
    }
  }
  const at = (t) => {
    const [s, f] = cursor(t, t0, dt, steps), angle = new Float32Array(n), vel = new Float32Array(n);
    for (let i = 0; i < n; i++) if (t > hits[i][0].t) { angle[i] = lerp(A[s * n + i], A[(s + 1) * n + i], f); vel[i] = lerp(W[s * n + i], W[(s + 1) * n + i], f); }
    return { angle, vel };
  };
  const bob = (i, t) => { const a = at(t).angle[i], s = Math.sin(a), c = Math.cos(a); return { pos: [P[i][0] + dir[0] * s * Ls[i], P[i][1] - c * Ls[i], P[i][2] + dir[2] * s * Ls[i]], angle: a, dir }; };
  return { at, bob, arrive: hits.map((h) => h[0].t), lengths: Ls, dir };
}

// Pulse start time that makes the pendulum at `pivot` reach its first peak at `peakAt`.
export function pulseFor({ peakAt, pivot, origin, speed = 20, length = 5, amp = 0.15, gravity = G } = {}) {
  return peakAt - pendulumPeriod(length, amp, gravity) / 4 - len(sub(arr(pivot), arr(origin))) / speed;
}

/* ---------------------------------------------------------------- 5. impacts */

/* impact({a, b, normal, restitution, friction}) : a and b are {vel, mass, omega, inertia, arm}. normal points from b
   into a. arm = contact point minus centre. inertia is a scalar. mass Infinity (or b omitted) = a wall.
   -> {a:{vel, omega}, b:{vel, omega}, impulse, speed (closing speed)} */
export function impact({ a, b = { mass: Infinity }, normal, restitution = 0.4, friction = 0.2 } = {}) {
  const n = norm(arr(normal));
  const body = (o) => ({ v: arr(o.vel), w: arr(o.omega), r: arr(o.arm), im: Number.isFinite(o.mass ?? 1) ? 1 / (o.mass ?? 1) : 0, ii: o.inertia && Number.isFinite(o.mass ?? 1) ? 1 / o.inertia : 0 });
  const A = body(a), B = body(b);
  const rel = () => sub(add(A.v, cross(A.w, A.r)), add(B.v, cross(B.w, B.r)));
  const eff = (d) => A.im + B.im + A.ii * dot(cross(A.r, d), cross(A.r, d)) + B.ii * dot(cross(B.r, d), cross(B.r, d));
  const push = (d, J) => { A.v = add(A.v, mul(d, J * A.im)); A.w = add(A.w, mul(cross(A.r, d), J * A.ii)); B.v = sub(B.v, mul(d, J * B.im)); B.w = sub(B.w, mul(cross(B.r, d), J * B.ii)); };
  const vn = dot(rel(), n), speed = Math.max(0, -vn);
  let J = 0;
  if (vn < 0 && eff(n) > 0) {
    J = -(1 + restitution) * vn / eff(n); push(n, J);
    const u = rel(), tv = sub(u, mul(n, dot(u, n))), s = len(tv);
    if (s > 1e-9) { const d = mul(tv, 1 / s); push(d, -Math.min(friction * J, s / eff(d))); }
  }
  return { a: { vel: A.v, omega: A.w }, b: { vel: B.v, omega: B.w }, impulse: J, speed };
}

// How deep a hit dents: the kinetic energy goes into a spring of `stiffness`. Returns depth in head widths, soft-capped at max.
export function dentDepth({ speed, mass = 1, stiffness = 2000, max = 0.18 } = {}) {
  return max * Math.tanh(Math.abs(speed) * Math.sqrt(mass / stiffness) / max);
}

// Shape of a dent over time: in within `attack`, springs part of the way back, keeps `keep` of the depth for good.
export function dentAt(t, { t0 = 0, depth = 0.1, attack = 0.05, keep = 0.7, f = 11, decay = 14 } = {}) {
  const tau = t - t0; if (tau <= 0) return 0;
  if (tau < attack) return depth * Math.sin(Math.PI / 2 * tau / attack);
  const s = tau - attack;
  return depth * (keep + (1 - keep) * Math.exp(-decay * s) * Math.cos(TAU * f * s));
}

// Squash and stretch after a hit: scale along the hit axis (y) and the two others, volume preserved.
export function squash(t, { t0 = 0, amount = 0.25, f = 6, z = 0.25, weight = 1 } = {}) {
  const tau = t - t0; if (tau <= 0) return { y: 1, xz: 1 };
  const s = spring(tau, { from: 1, to: 0, f, z, weight }).x * sstep(0, 0.035, tau), y = 1 - clamp(amount, 0, 0.8) * s;
  return { y, xz: 1 / Math.sqrt(y) };
}

const hash = (x, y = 0, z = 0, s = 0) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177) ^ Math.imul(s | 0, 1103515245); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise1(x, seed) { const i = Math.floor(x), f = x - i, u = f * f * f * (f * (f * 6 - 15) + 10); return lerp(hash(i, 0, 0, seed), hash(i + 1, 0, 0, seed), u) * 2 - 1; }

// Camera kick as decaying noise. strength is world units; dir biases the first jolt. -> {pos:[x,y,z], roll}
export function cameraKick(t, { t0 = 0, strength = 0.08, f = 13, decay = 7, roll = 0.02, dir = [0, -1, 0], seed = 3 } = {}) {
  const tau = t - t0; if (tau <= 0) return { pos: [0, 0, 0], roll: 0 };
  const env = Math.exp(-decay * tau) * sstep(0, 0.025, tau), d = arr(dir), first = Math.cos(TAU * f * 0.35 * tau);
  const n = (k) => noise1(tau * f * 2, seed * 17 + k);
  return { pos: [0, 1, 2].map((k) => strength * env * (d[k] * first + 0.5 * n(k) * (k === 2 ? 0.3 : 1))), roll: roll * env * n(3) };
}

/* ---------------------------------------------------------------- 6. particles */

// value noise with analytic gradient
function grad(x, y, z, seed, out) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), fx = x - i, fy = y - j, fz = z - k;
  const q = (f) => f * f * f * (f * (f * 6 - 15) + 10), dq = (f) => 30 * f * f * (f * (f - 2) + 1);
  const u = q(fx), v = q(fy), w = q(fz);
  const a = hash(i, j, k, seed), b = hash(i + 1, j, k, seed), c = hash(i, j + 1, k, seed), d = hash(i + 1, j + 1, k, seed);
  const e = hash(i, j, k + 1, seed), f = hash(i + 1, j, k + 1, seed), g = hash(i, j + 1, k + 1, seed), h = hash(i + 1, j + 1, k + 1, seed);
  const k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f, k7 = -a + b + c - d + e - f - g + h;
  out[0] = 2 * dq(fx) * (k1 + k4 * v + k6 * w + k7 * v * w);
  out[1] = 2 * dq(fy) * (k2 + k5 * w + k4 * u + k7 * w * u);
  out[2] = 2 * dq(fz) * (k3 + k6 * u + k5 * v + k7 * u * v);
}
// Divergence-free swirl: curl of three noise potentials, drifting upward in `t`.
const g0 = [0, 0, 0], g1 = [0, 0, 0], g2 = [0, 0, 0];
export function curlNoise(p, t = 0, { scale = 1, seed = 1, drift = 0.35 } = {}) {
  const x = p[0] / scale, y = p[1] / scale - t * drift, z = p[2] / scale;
  grad(x, y, z, seed, g0); grad(x + 31.4, y + 7.1, z + 3.3, seed + 1, g1); grad(x + 5.7, y + 47.2, z + 19.9, seed + 2, g2);
  return [(g2[1] - g1[2]) * 0.4, (g0[2] - g2[0]) * 0.4, (g1[0] - g0[1]) * 0.4];
}

const lin = (hex) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
// Colours over life (linear RGB out). No amber: the script keeps it for one character.
export const PARTICLE_KINDS = {
  embers: { life: [1.4, 3.2], size: [0.014, 0.05], speed: [0.2, 1.1], gravity: 1.2, drag: 2.2, curl: 1.3, swirl: 0.7, spread: 1.4, colors: ['#FFF0F2', '#FF5C7A', '#5A1830'], glow: 3, grow: -0.7, fade: [0.08, 0.5], tumble: 2 },
  sparks: { life: [0.25, 0.85], size: [0.008, 0.028], speed: [2.5, 7], gravity: -16, drag: 1.4, curl: 0.5, swirl: 0.4, spread: 0.5, colors: ['#FFFFFF', '#FFD0DA', '#FF5C7A'], glow: 5, grow: -0.6, fade: [0, 0.35], tumble: 0 },
  dust:   { life: [1.2, 2.8], size: [0.03, 0.11], speed: [0.3, 1.6], gravity: -0.5, drag: 3.2, curl: 0.6, swirl: 1.1, spread: 1.2, colors: ['#B9AEB8', '#8E8494', '#5F586A'], glow: 1, grow: 1.2, fade: [0.1, 0.6], tumble: 0.6 },
  crumbs: { life: [2, 4], size: [0.01, 0.034], speed: [0.15, 0.7], gravity: -0.9, drag: 1.1, curl: 0.2, swirl: 0.6, spread: 1.5, colors: ['#FFF6EE', '#F3D9C8', '#F3D9C8'], glow: 1, grow: 0, fade: [0, 0.2], tumble: 5 },
  coins:  { life: [2.2, 3], size: [0.045, 0.065], speed: [3, 7], gravity: -G, drag: 0.15, curl: 0, swirl: 1, spread: 0.6, colors: ['#D5DBE2', '#D5DBE2', '#D5DBE2'], glow: 1, grow: 0, fade: [0, 0.1], tumble: 18, restitution: 0.45 },
  breath: { life: [0.65, 0.95], size: [0.04, 0.075], speed: [0.8, 1.4], gravity: 0.6, drag: 3.8, curl: 0.35, swirl: 0.35, spread: 0.25, colors: ['#F4F7FA', '#EEF2F6', '#DDE4EC'], glow: 1, grow: 1.6, fade: [0.08, 0.45], tumble: 0 },
  grit:   { life: [0.5, 1.1], size: [0.006, 0.022], speed: [0.6, 2.2], gravity: -G, drag: 0.8, curl: 0, swirl: 1, spread: 1.2, colors: ['#8A7A6C', '#6E6058', '#5A4E49'], glow: 1, grow: 0, fade: [0, 0.2], tumble: 9, restitution: 0.2 },
};

/* particles({kind, count, seed, t0, duration (emission window, 0 = burst), pos (point or fn(t)), radius, dir, spread
   (cone half-angle), radial [minElev, maxElev] (ring all round, instead of dir/spread), speed [min,max],
   inherit (share of the emitter's velocity), wind, floor (y), sizeScale, any field of the kind})
   at(t) -> {count, position, velocity, size, color (linear rgb, hot values > 1), alpha, quat, age, id} typed arrays of the
   living particles, packed. Draw with scale = size; stretch along velocity for blur. */
export function particles(opts = {}) {
  const K = { ...(PARTICLE_KINDS[opts.kind] ?? PARTICLE_KINDS.embers), ...opts };
  const count = Math.max(0, Math.round(K.count ?? 100)), seed = K.seed ?? 1, t0 = K.t0 ?? 0, dur = K.duration ?? 0, R = rng(seed * 7919 + 13);
  const pos = fnOf(K.pos), dir = norm(arr(K.dir, [0, 1, 0])), wind = arr(K.wind), floor = K.floor, dt = floor !== undefined ? 1 / 240 : 1 / 60;
  const e1 = norm(cross(dir, Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), e2 = cross(dir, e1);
  const cols = K.colors.map(lin), parts = [];
  const range = (r, u) => lerp(r[0], r[1], u);
  for (let i = 0; i < count; i++) {
    const birth = t0 + dur * (i + R()) / Math.max(1, count), life = range(K.life, R());
    const size = K.size[0] * Math.pow(K.size[1] / K.size[0], R() ** 1.7) * (K.sizeScale ?? 1);       // many small, few big
    const cos = lerp(1, Math.cos(Math.min(Math.PI, K.spread)), R()), sin = Math.sqrt(Math.max(0, 1 - cos * cos)), ph = R() * TAU;
    const speed = range(K.speed, R());
    const jit = [R() - 0.5, R() - 0.5, R() - 0.5].map((q) => q * (K.wander ?? 1.6) * (K.swirl ?? 1));   // each feels its own patch of air
    let v = [0, 1, 2].map((k) => (dir[k] * cos + (e1[k] * Math.cos(ph) + e2[k] * Math.sin(ph)) * sin) * speed);
    if (K.radial) { const el = range(K.radial, R()), az = (i + R()) / count * TAU; v = [Math.cos(el) * Math.cos(az) * speed, Math.sin(el) * speed, Math.cos(el) * Math.sin(az) * speed]; }
    const ru = R() * 2 - 1, rp = R() * TAU, rr = (K.radius ?? 0.05) * Math.cbrt(R()), rs = Math.sqrt(1 - ru * ru);
    let p = add(pos(birth), [rr * rs * Math.cos(rp), rr * ru, rr * rs * Math.sin(rp)]);
    if (floor !== undefined) p[1] = Math.max(p[1], floor + size / 2);
    if (K.inherit) v = add(v, mul(sub(pos(birth + 1e-3), pos(birth - 1e-3)), K.inherit / 2e-3));
    const axis = norm([R() - 0.5, R() - 0.5, R() - 0.5]), w = (K.tumble ?? 0) * (0.4 + R()), ang = R() * TAU, k = K.drag * lerp(0.75, 1.3, R());
    const n = Math.ceil(life / dt) + 2, P = new Float32Array(3 * n), V = new Float32Array(3 * n), keep = Math.exp(-k * dt);
    let rest = false;
    for (let s = 0; s < n; s++) {
      P.set(p, 3 * s); V.set(v, 3 * s);
      if (rest) continue;
      const c = K.curl ? curlNoise(add(p, jit), birth + s * dt, { scale: K.swirl, seed: seed + 5 }) : [0, 0, 0];
      const nv = [0, 1, 2].map((a) => {
        const g = a === 1 ? K.gravity : 0;
        if (k < 0.02) return v[a] + g * dt;                                          // no air: a clean arc
        const term = wind[a] + c[a] * K.curl + g / k; return term + (v[a] - term) * keep;
      });
      p = [p[0] + (v[0] + nv[0]) / 2 * dt, p[1] + (v[1] + nv[1]) / 2 * dt, p[2] + (v[2] + nv[2]) / 2 * dt]; v = nv;
      if (floor !== undefined && p[1] <= floor + size / 2 && v[1] < 0) {
        p[1] = floor + size / 2; const e = K.restitution ?? 0.1; v = [v[0] * 0.7, -v[1] * e, v[2] * 0.7];
        if (v[1] < 0.3) { v = [v[0] * 0.8, 0, v[2] * 0.8]; if (Math.hypot(v[0], v[2]) < 0.05) { v = [0, 0, 0]; rest = true; } }
      }
    }
    parts.push({ birth, life, size, P, V, axis, w, ang });
  }
  const at = (t, o = {}) => {
    const out = { count: 0, position: o.position ?? new Float32Array(3 * count), velocity: o.velocity ?? new Float32Array(3 * count), size: o.size ?? new Float32Array(count),
      color: o.color ?? new Float32Array(3 * count), alpha: o.alpha ?? new Float32Array(count), quat: o.quat ?? new Float32Array(4 * count), age: o.age ?? new Float32Array(count), id: o.id ?? new Int32Array(count) };
    let m = 0;
    for (let i = 0; i < count; i++) {
      const q = parts[i], a = t - q.birth; if (a < 0 || a >= q.life) continue;
      const u = a / q.life, [s, f] = cursor(a, 0, dt, q.P.length / 3), j = 3 * s;
      for (let c = 0; c < 3; c++) {
        const p0 = q.P[j + c], p1 = q.P[j + 3 + c], v0 = q.V[j + c], v1 = q.V[j + 3 + c], f2 = f * f, f3 = f2 * f;
        out.position[3 * m + c] = floor !== undefined ? lerp(p0, p1, f) : (2 * f3 - 3 * f2 + 1) * p0 + (f3 - 2 * f2 + f) * dt * v0 + (3 * f2 - 2 * f3) * p1 + (f3 - f2) * dt * v1;
        out.velocity[3 * m + c] = lerp(v0, v1, f);
      }
      const half = u < 0.5 ? 0 : 1, cu = u * 2 - half, heat = 1 + (K.glow - 1) * (1 - u) ** 2;
      for (let c = 0; c < 3; c++) out.color[3 * m + c] = lerp(cols[half][c], cols[half + 1][c], cu) * heat;
      out.size[m] = q.size * Math.max(0, 1 + K.grow * u);
      out.alpha[m] = (K.fade[0] > 0 ? sstep(0, K.fade[0], u) : 1) * (1 - sstep(1 - K.fade[1], 1, u)) * (K.opacity ?? 1);
      out.quat.set(qAxis(q.axis, q.ang + q.w * a), 4 * m);
      out.age[m] = u; out.id[m] = i; m++;
    }
    out.count = m; return out;
  };
  return { at, max: count, end: parts.reduce((e, q) => Math.max(e, q.birth + q.life), t0) };
}

// Several particle sets read as one (same packed layout).
export function mergeParticles(list) {
  const max = list.reduce((a, p) => a + p.max, 0), wide = { position: 3, velocity: 3, size: 1, color: 3, alpha: 1, quat: 4, age: 1, id: 1 };
  const at = (t) => {
    const out = { count: 0 };
    for (const [k, w] of Object.entries(wide)) out[k] = new (k === 'id' ? Int32Array : Float32Array)(w * max);
    let offset = 0;
    for (const p of list) {
      const s = p.at(t);
      for (const [k, w] of Object.entries(wide)) out[k].set(s[k].subarray(0, w * s.count), w * out.count);
      for (let i = 0; i < s.count; i++) out.id[out.count + i] += offset;
      out.count += s.count; offset += p.max;
    }
    return out;
  };
  return { at, max, end: list.reduce((e, p) => Math.max(e, p.end), 0) };
}

/* ---------------------------------------------------------------- 7. jostling neighbours on a ring */

// Closest feasible layout: keep the order, no two neighbours nearer than half their widths, weighted by mass.
function unjam(th, width, mass) {
  const n = th.length, total = width.reduce((a, b) => a + b, 0), scale = total > TAU * 0.999 ? TAU * 0.999 / total : 1;
  const c = new Float64Array(n); for (let i = 1; i < n; i++) c[i] = c[i - 1] + (width[i - 1] + width[i]) / 2 * scale;
  const blocks = [];
  for (let i = 0; i < n; i++) {
    let b = { v: th[i] - c[i], m: mass[i], k: 1 };
    while (blocks.length && blocks[blocks.length - 1].v > b.v) { const a = blocks.pop(); b = { v: (a.v * a.m + b.v * b.m) / (a.m + b.m), m: a.m + b.m, k: a.k + b.k }; }
    blocks.push(b);
  }
  const y = []; for (const b of blocks) for (let j = 0; j < b.k; j++) y.push(b.v);
  const slack = TAU - total * scale;
  if (y[n - 1] - y[0] > slack) {                        // the last and first also touch: squeeze into a window
    let lo = y[0], hi = y[n - 1] - slack;
    for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2; let g = 0; for (let i = 0; i < n; i++) g += mass[i] * (y[i] < m ? m - y[i] : y[i] > m + slack ? m + slack - y[i] : 0); if (g > 0) hi = m; else lo = m; }
    for (let i = 0; i < n; i++) y[i] = clamp(y[i], lo, lo + slack);
  }
  for (let i = 0; i < n; i++) th[i] = y[i] + c[i];
}

/* ringCrowd({items: [{angle, width (rad), mass}], events, f, z, duration})
   events: {t, arrive: {angle, width, mass}, grow} | {t, gap: {angle, width}, grow, until} | {t, leave: index, grow}
   at(t) -> {angle, width, vel, press} per item (items, then one per arrive/gap event). press = push from home (rad),
   use it for a radial or vertical bob. Never overlapping, also between steps. If the widths add up to more than the circle they are all shrunk to fit. */
export function ringCrowd({ items, events = [], f = 1.6, z = 0.45, t0 = 0, duration = 4, dt = 1 / 120 } = {}) {
  const wrap = (a) => ((a % TAU) + TAU) % TAU;
  const all = items.map((o) => ({ home: wrap(o.angle), w: o.width, m: o.mass ?? 1, inA: -Infinity, outA: Infinity, grow: 0.01 }));
  const nItems = all.length;
  for (const e of events) {
    if (e.arrive) all.push({ home: wrap(e.arrive.angle), w: e.arrive.width, m: e.arrive.mass ?? 1, inA: e.t, outA: Infinity, grow: e.grow ?? 0.4 });
    if (e.gap) all.push({ home: wrap(e.gap.angle), w: e.gap.width, m: 1e4, inA: e.t, outA: e.until ?? Infinity, grow: e.grow ?? 1.2 });
    if (e.leave !== undefined) { all[e.leave].outA = e.t; all[e.leave].grow = e.grow ?? 0.3; }
  }
  const n = all.length, order = all.map((_, i) => i).sort((a, b) => all[a].home - all[b].home || a - b);
  const steps = Math.ceil(duration / dt) + 2, TH = new Float32Array(steps * n), WD = new Float32Array(steps * n);
  const th = new Float64Array(n), vel = new Float64Array(n), wd = new Float64Array(n), ms = new Float64Array(n);
  order.forEach((o, i) => { th[i] = all[o].home; });
  const widths = (t) => order.forEach((o, i) => {
    const q = all[o], k = (q.inA === -Infinity ? 1 : sstep(q.inA, q.inA + q.grow, t)) * (q.outA === Infinity ? 1 : 1 - sstep(q.outA, q.outA + q.grow, t));
    wd[i] = q.w * k; ms[i] = k > 0 ? q.m : 1e-4;
  });
  widths(t0); unjam(th, wd, ms);
  for (let s = 0; s < steps; s++) {
    order.forEach((o, i) => { TH[s * n + o] = th[i]; WD[s * n + o] = wd[i]; });
    widths(t0 + (s + 1) * dt);
    const prev = th.slice();
    order.forEach((o, i) => { const [x, v] = springFree(th[i] - all[o].home, vel[i], f, z, dt); th[i] = all[o].home + x; vel[i] = v; });
    const free = th.slice(); unjam(th, wd, ms);
    for (let i = 0; i < n; i++) if (Math.abs(th[i] - free[i]) > 1e-12) vel[i] = (th[i] - prev[i]) / dt;
  }
  const at = (t) => {
    const [s, u] = cursor(t, t0, dt, steps), angle = new Float32Array(n), width = new Float32Array(n), v = new Float32Array(n), press = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = TH[s * n + i], b = TH[(s + 1) * n + i];
      angle[i] = lerp(a, b, u); width[i] = lerp(WD[s * n + i], WD[(s + 1) * n + i], u); v[i] = (b - a) / dt;
      press[i] = width[i] > 0 ? angle[i] - all[i].home : 0;
    }
    return { angle, width, vel: v, press };
  };
  return { at, count: n, items: nItems };
}

/* ---------------------------------------------------------------- 8. lens, screen and blur helpers */
// Lens convention of film.js: focal length mm on a gate 36 mm tall, frame heightPx tall.
export const screenPx = (size, distance, mm = 35, heightPx = 1920) => size * mm / 36 * heightPx / Math.max(1e-6, distance);
export const distanceFor = (size, px, mm = 35, heightPx = 1920) => size * mm / 36 * heightPx / Math.max(1e-6, px);
// Pixel shift of a point at `distance` when the camera slides sideways by `move` (no rotation).
export const parallax = (move, distance, mm = 35, heightPx = 1920) => -screenPx(move, distance, mm, heightPx);
// Pixel position of a world point; cam = {pos, look, mm, roll}. z is depth along the lens axis (<= 0 is behind).
export function project2D(p, cam, widthPx = 1080, heightPx = 1920) {
  const f = norm(sub(arr(cam.look), arr(cam.pos)), [0, 0, -1]), r0 = norm(cross(f, [0, 1, 0]), [1, 0, 0]), u0 = cross(r0, f);
  const c = Math.cos(cam.roll ?? 0), s = Math.sin(cam.roll ?? 0), r = add(mul(r0, c), mul(u0, s)), u = sub(mul(u0, c), mul(r0, s));
  const d = sub(arr(p), arr(cam.pos)), z = dot(d, f), k = (cam.mm ?? 35) / 36 * heightPx / Math.max(1e-3, z);
  return { x: widthPx / 2 + dot(d, r) * k, y: heightPx / 2 - dot(d, u) * k, z };
}
// Sub-frames needed so that a moving thing steps no more than maxStepPx between samples while the shutter is open
// (1 px per report 15; raise it for slow renders; spinning things want twice as many).
// speedPx is on-screen speed in pixels per second.
export function blurSamples(speedPx, { fps = 30, shutter = 0.5, maxStepPx = 1, min = 1, max = 64 } = {}) {
  return clamp(Math.ceil(Math.abs(speedPx) / fps * shutter / maxStepPx), min, max) || min;
}
// On-screen speed (px/s) of a moving point under a moving camera: pointAt(t) -> [x,y,z], camAt(t) -> cam.
export function screenSpeed(pointAt, camAt, t, h = 1 / 240) {
  const a = project2D(pointAt(t - h), camAt(t - h)), b = project2D(pointAt(t + h), camAt(t + h));
  return a.z > 0 && b.z > 0 ? Math.hypot(b.x - a.x, b.y - a.y) / (2 * h) : 0;
}
// Sample times for one frame, centred on t.
export const shutterTimes = (t, n, { fps = 30, shutter = 0.5 } = {}) => Array.from({ length: n }, (_, i) => t + ((i + 0.5) / n - 0.5) * shutter / fps);

/* ---------------------------------------------------------------- 9. contact with the surroundings
   Subtle by default. `amount` scales the whole effect: 0 = none, 1 = believable, 2 = pushed for comedy. */

// dust and grit: particle counts for a normal step; dip: how far the surface gives; keep: share of the print that stays.
export const SURFACES = {
  dirt:   { dust: 9,  grit: 5,  dip: 0.02,  keep: 0.85, settle: 0.06, colors: ['#9A8678', '#7C6B62', '#5E514C'] },
  sand:   { dust: 3,  grit: 12, dip: 0.045, keep: 0.8,  settle: 0.05, colors: ['#CDB99A', '#B39F84', '#8F7E6A'] },
  snow:   { dust: 7,  grit: 2,  dip: 0.07,  keep: 0.95, settle: 0.2,  colors: ['#FFFFFF', '#E6EEF6', '#C9D6E4'] },
  mud:    { dust: 0,  grit: 6,  dip: 0.05,  keep: 0.9,  settle: 0.15, colors: ['#5A463A', '#46362E', '#332823'] },
  grass:  { dust: 3,  grit: 0,  dip: 0.02,  keep: 0.2,  settle: 0.08, colors: ['#B7B07E', '#8E9160', '#6B7048'] },
  gravel: { dust: 3,  grit: 10, dip: 0.015, keep: 0.6,  settle: 0.05, colors: ['#8E8A88', '#73706E', '#595755'] },
  stone:  { dust: 3,  grit: 2,  dip: 0,     keep: 0,    settle: 0.05, colors: ['#A8A2A6', '#86818A', '#66626C'] },
  wood:   { dust: 2,  grit: 0,  dip: 0.004, keep: 0,    settle: 0.05, colors: ['#B9A99A', '#948678', '#6F655C'] },
  metal:  { dust: 0,  grit: 0,  dip: 0,     keep: 0,    settle: 0.05, colors: ['#AEB4BC', '#8C9299', '#6A7078'] },
};

/* footfall({t, pos (foot on the ground), surface, weight (1 = lead), speed (1 = walk, 3 = landing), gravity, air,
   dir (travel), amount, seed})
   -> {particles: {at(t)...}, dip(t, r) depth at radius r from the foot, shake(t) camera kick, strength}
   With air: a low ring that rolls out, slows, hangs and settles. Without air: clean arcs, nothing billows. */
export function footfall({ t = 0, pos = [0, 0, 0], surface = 'dirt', weight = 1, speed = 1, gravity = G, air = true, dir, amount = 1, seed = 1 } = {}) {
  const S = SURFACES[surface] ?? SURFACES.dirt, p = arr(pos), push = Math.sqrt(Math.max(0, weight)) * Math.max(0, speed);
  const n = (c) => Math.round(c * amount * clamp(0.4 + 0.6 * push, 0, 3)), v = 0.45 + 0.55 * Math.sqrt(push);
  const wind = dir ? mul(norm(arr(dir)), 0.25 * speed) : [0, 0, 0];
  const base = { t0: t, pos: [p[0], p[1] + 0.02, p[2]], radius: 0.12, floor: p[1], colors: S.colors, restitution: 0.1 };
  const dust = particles({ ...base, kind: 'dust', seed: seed * 3 + 1, count: n(S.dust), radial: [0.03, 0.4], speed: [0.9 * v, 2.4 * v],
    size: [0.03, 0.085], life: [0.7, 1.5], opacity: 0.55,
    ...(air ? { gravity: -0.035 * gravity, drag: 3, curl: 0.25, swirl: 0.6, grow: 1.4, wind: add(wind, [0, 0, 0]) }
      : { gravity: -gravity, drag: 0, curl: 0, grow: 0, size: [0.008, 0.024], speed: [0.4 * v, 1.2 * v], life: [0.6, 1.2], radial: [0.2, 0.8], fade: [0, 0.15] }) });
  const grit = particles({ ...base, kind: 'grit', seed: seed * 3 + 2, count: n(S.grit), radial: [0.25, 0.9], speed: [0.6 * v, 1.9 * v], gravity: -gravity, ...(air ? {} : { drag: 0 }) });
  const depth = S.dip * clamp(weight, 0, 4) ** 0.7 * (0.7 + 0.3 * speed) * amount;
  const dip = (now, r = 0, radius = 0.22) => dentAt(now, { t0: t, depth, keep: S.keep, attack: S.settle, f: 7 }) * Math.exp(-((r / radius) ** 2));
  const jolt = 0.012 * Math.max(0, push - 1.5) * amount;                  // ordinary steps do not shake the camera
  return { particles: mergeParticles([dust, grit]), dip, shake: (now) => cameraKick(now, { t0: t, strength: jolt, roll: jolt * 0.2, decay: 12, seed }), strength: push };
}

/* A seat, floor or branch giving under load: events [{t, load (weight resting on it from t, 0 = gets up), speed (landing)}]
   -> {y (negative = pressed down), v, squash (scale of the cushion)} . Exact and order independent. */
export function give(t, { events = [], sag = 0.035, f = 4.5, z = 0.45, amount = 1, thickness = 0.2 } = {}) {
  let y = 0, v = 0, load = 0;
  for (const e of events) {
    if (t <= e.t) break;
    const next = e.load ?? load, s = spring(t, { from: 0, to: 1, t0: e.t, f, z }), d = -sag * (next - load) * amount;
    y += d * s.x; v += d * s.v; load = next;
    if (e.speed) { const [x, dx] = springFree(0, -e.speed * sag * 8 * Math.sqrt(Math.max(0.1, next || 1)) * amount, f, z, t - e.t); y += x; v += dx; }
  }
  const press = thickness * Math.tanh(y / thickness);
  return { y: press, v, squash: 1 + press / thickness * 0.5 };
}

/* A hanging thing (lamp, charm, strap, banner) disturbed by its surroundings.
   sway({length, pivot: fn(t) -> point (it swings when its hook is jerked), passes: [{t, dir, speed, strength, width}],
         gravity, damping, amount}) -> at(t, tilt = [roll, pitch] of the cab) -> {x, z (world lean, rad), rx, rz (in the cab)}
   x is lean towards +X, z towards +Z. A pass is a body going by: it drags the air with it. */
export function sway({ length = 1, pivot, passes = [], gravity = G, damping = 0.9, amount = 1, t0 = 0, duration = 6, dt = 1 / 240 } = {}) {
  const hook = pivot ? fnOf(pivot) : null, steps = Math.ceil(duration / dt) + 2, X = new Float32Array(steps), Z = new Float32Array(steps);
  let x = 0, z = 0, vx = 0, vz = 0;
  const acc = (t, k) => { if (!hook) return 0; const h = 1 / 120; return (hook(t + h)[k] - 2 * hook(t)[k] + hook(t - h)[k]) / (h * h); };
  for (let s = 0; s < steps; s++) {
    X[s] = x; Z[s] = z;
    const t = t0 + s * dt;
    let fx = 0, fz = 0;
    for (const q of passes) {
      const w = q.width ?? 0.12, u = (t - q.t) / w; if (Math.abs(u) > 4) continue;
      const d = norm(arr(q.dir, [1, 0, 0])), a = (q.speed ?? 3) * (q.strength ?? 0.3) * Math.exp(-u * u / 2) / (w * 2.5066);   // integrates to speed*strength
      fx += d[0] * a; fz += d[2] * a;
    }
    const ay = gravity + acc(t, 1);
    vx += (-(ay * Math.sin(x)) + (fx * amount - acc(t, 0) * amount) * Math.cos(x)) / length * dt - damping * vx * dt;
    vz += (-(ay * Math.sin(z)) + (fz * amount - acc(t, 2) * amount) * Math.cos(z)) / length * dt - damping * vz * dt;
    x += vx * dt; z += vz * dt;
  }
  const at = (t, tilt = [0, 0]) => {
    const [s, f] = cursor(t, t0, dt, steps), ax = lerp(X[s], X[s + 1], f), az = lerp(Z[s], Z[s + 1], f);
    return { x: ax, z: az, rz: ax - tilt[0], rx: az - tilt[1] };      // rz is a rotation about +Z, rx about -X
  };
  return { at };
}

/* Breath fogging a glass. breaths: [{t, strength, length}] -> {amount 0..1 (opacity), radius (patch size, head widths),
   patches: per breath}. Blooms fast, clears from the edge inwards. Closed form. */
export function glassFog(t, { breaths = [], radius = 0.16, halfLife = 0.9, amount = 1 } = {}) {
  let clear = 1, r = 0;
  const patches = breaths.map(({ t: t0, strength = 1, length = 0.35 }) => {
    const tau = t - t0; if (tau <= 0) return { alpha: 0, radius: 0 };
    const grow = sstep(0, length, tau), fade = 2 ** (-Math.max(0, tau - length) / halfLife), gone = sstep(0.01, 0.08, fade);
    const p = { alpha: clamp(0.45 * strength * amount) * grow * fade * gone, radius: radius * Math.sqrt(strength) * Math.sqrt(grow) * (0.4 + 0.6 * fade) * gone };
    clear *= 1 - p.alpha; r = Math.max(r, p.radius);
    return p;
  });
  return { amount: 1 - clear, radius: r, patches };
}

/* Loose things on a floor that tips (crumbs, cups, coins).
   slide({items: [{x, z, r, mass, mu}], tilt: fn(t) -> [roll, pitch], bounds: {x: [min, max], z: [min, max]}})
   roll > 0 raises +X (as three.js rotation.z), so things go towards -X. pitch > 0 raises -Z (rotation.x), so things go
   towards +Z. Coordinates are in the floor's own frame. mu: friction; nothing moves until tan(tilt) > 1.15 mu.
   at(t) -> {x, z, vx, vz, roll (distance rolled, rad)} Float32Arrays. */
export function slide({ items, tilt, bounds, gravity = G, amount = 1, restitution = 0.2, t0 = 0, duration = 4, dt = 1 / 240 } = {}) {
  const n = items.length, I = items.map((o) => ({ x: o.x ?? 0, z: o.z ?? 0, r: o.r ?? 0.02, m: o.mass ?? (o.r ?? 0.02) ** 3, mu: o.mu ?? 0.18, vx: 0, vz: 0, d: 0 }));
  const steps = Math.ceil(duration / dt) + 2, F = new Float32Array(steps * n * 5);
  const bx = bounds?.x ?? [-Infinity, Infinity], bz = bounds?.z ?? [-Infinity, Infinity];
  for (let s = 0; s < steps; s++) {
    I.forEach((o, i) => F.set([o.x, o.z, o.vx, o.vz, o.d], (s * n + i) * 5));
    const [roll, pitch] = tilt(t0 + s * dt);
    const gx = -gravity * Math.sin(roll) * amount, gz = gravity * Math.sin(pitch) * amount, N = gravity * Math.cos(roll) * Math.cos(pitch);
    for (const o of I) {
      const speed = Math.hypot(o.vx, o.vz), pull = Math.hypot(gx, gz);
      if (speed < 1e-3 && pull <= o.mu * 1.15 * N) { o.vx = o.vz = 0; continue; }
      o.vx += gx * dt; o.vz += gz * dt;
      const v = Math.hypot(o.vx, o.vz), k = v > 0 ? Math.max(0, v - o.mu * N * dt) / v : 0;
      o.vx *= k; o.vz *= k; o.x += o.vx * dt; o.z += o.vz * dt;
    }
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const a = I[i], b = I[j], dx = b.x - a.x, dz = b.z - a.z, min = a.r + b.r, d2 = dx * dx + dz * dz;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2), nx = d > 1e-9 ? dx / d : 1, nz = d > 1e-9 ? dz / d : 0, wa = b.m / (a.m + b.m), wb = 1 - wa, over = min - d;
        a.x -= nx * over * wa; a.z -= nz * over * wa; b.x += nx * over * wb; b.z += nz * over * wb;
        const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (rel < 0) { const J = -(1 + restitution) * rel; a.vx -= nx * J * wa; a.vz -= nz * J * wa; b.vx += nx * J * wb; b.vz += nz * J * wb; }
      }
      for (const o of I) {
        if (o.x < bx[0] + o.r) { o.x = bx[0] + o.r; if (o.vx < 0) o.vx *= -restitution; }
        if (o.x > bx[1] - o.r) { o.x = bx[1] - o.r; if (o.vx > 0) o.vx *= -restitution; }
        if (o.z < bz[0] + o.r) { o.z = bz[0] + o.r; if (o.vz < 0) o.vz *= -restitution; }
        if (o.z > bz[1] - o.r) { o.z = bz[1] - o.r; if (o.vz > 0) o.vz *= -restitution; }
      }
    }
    for (const o of I) o.d += Math.hypot(o.vx, o.vz) * dt / o.r;
  }
  const at = (t) => {
    const [s, f] = cursor(t, t0, dt, steps), out = { x: new Float32Array(n), z: new Float32Array(n), vx: new Float32Array(n), vz: new Float32Array(n), roll: new Float32Array(n) };
    const keys = ['x', 'z', 'vx', 'vz', 'roll'];
    for (let i = 0; i < n; i++) keys.forEach((k, c) => { out[k][i] = lerp(F[(s * n + i) * 5 + c], F[((s + 1) * n + i) * 5 + c], f); });
    return out;
  };
  return { at, count: n };
}
