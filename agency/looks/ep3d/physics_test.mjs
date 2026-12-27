// node agency/looks/ep3d/physics_test.mjs [--dump file.json]
import * as ph from './physics.js';
import { writeFileSync } from 'node:fs';

const out = []; let fails = 0;
const check = (name, ok, info = '') => { if (!ok) fails++; out.push(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const finite = (v) => typeof v === 'number' ? Number.isFinite(v) : ArrayBuffer.isView(v) || Array.isArray(v) ? Array.from(v).every(finite) : v && typeof v === 'object' ? Object.values(v).every(finite) : true;
const e = (x) => x.toExponential(1);
const R = ph.rng(99), rand = (a, b) => a + (b - a) * R();
const shuffled = (n) => Array.from({ length: n }, (_, i) => i).sort(() => R() - 0.5);

/* ---- springs */
{
  let grow = 0, err = 0;
  for (const z of [0, 0.1, 0.5, 0.999, 1, 1.001, 2, 5]) for (const f of [0.3, 2, 12]) {
    let prev = Infinity; const w = 2 * Math.PI * f;
    for (let t = 0; t < 3; t += 0.01) { const s = ph.spring(t, { from: 0, to: 1, v0: 3, f, z }); const E = (s.v ** 2 + (w * (s.x - 1)) ** 2) / 2; if (prev < Infinity) grow = Math.max(grow, (E - prev) / (1 + prev)); prev = E; }
    for (const t of [0.07, 0.4]) { const h = 1e-6, o = { from: 0, to: 1, v0: 3, f, z }; err = Math.max(err, Math.abs((ph.spring(t + h, o).x - ph.spring(t - h, o).x) / (2 * h) - ph.spring(t, o).v) / w); }
  }
  check('spring energy never grows', grow < 1e-9, `max rise ${e(grow)}`);
  check('spring velocity = dx/dt', err < 1e-5, e(err));
  const s = ph.springFor({ overshoot: 4 / 25, rise: 0.6 }), t0 = ph.springStart(1.8, { ...s, mark: 'peak' }), peak = ph.spring(1.8, { ...s, t0, from: 0, to: 25 });
  check('spring peak mark: 25 deg + 4 deg overshoot at 0.6 s', Math.abs(peak.x - 29) < 0.01 && Math.abs(1.8 - t0 - 0.6) < 1e-6, `x=${peak.x.toFixed(3)} rise=${(1.8 - t0).toFixed(3)}`);
  const c0 = ph.springStart(2, { f: 3, z: 0.3, weight: 2 }), x = ph.spring(2, { f: 3, z: 0.3, weight: 2, t0: c0 }).x;
  check('spring crossing mark', Math.abs(x - 1) < 1e-9, x.toFixed(6));
  const k = ph.springKeys(9, [[0, [0, 0, 0]], [1, [1, 2, 3]], [2, [-1, 0, 1]]], { f: 3, z: 0.4 });
  check('springKeys settles on last key', dist(k.x, [-1, 0, 1]) < 1e-4);
}
/* ---- ballistic and tumble */
{
  let worst = 0, bad = 0;
  for (let i = 0; i < 2000; i++) {
    const from = [rand(-50, 50), rand(-50, 50), rand(-50, 50)], to = [rand(-50, 50), rand(-50, 50), rand(-50, 50)], t0 = rand(-5, 40), at = t0 + rand(0.02, 8);
    const b = ph.ballistic({ from, to, t0, at, drag: i % 4 === 0 ? 0 : rand(0, i % 4 === 1 ? 0.002 : 12), exaggeration: rand(0, 3) });
    const s = b.at(at); if (!finite(s)) bad++; worst = Math.max(worst, dist(s.pos, to));
  }
  check('ballistic hits mark (2000 random, drag 0..12)', worst < 1e-6 && !bad, `worst ${e(worst)}`);
  const q = [0.2, 0.4, -0.1, 0.88], n = Math.hypot(...q), target = q.map((v) => v / n);
  const tb = ph.tumble({ inertia: ph.boxInertia(1, 0.3, 0.6), spin: [0.3, 9, 0.4], duration: 5, pose: { t: 1.37, quat: target } });
  const d = Math.abs(tb.at(1.37).quat.reduce((a, v, i) => a + v * target[i], 0));
  check('tumble hits pose', 1 - d < 1e-6, `1-|dot| ${e(Math.abs(1 - d))}`);
  const I = tb.inertia, L = (t) => { const s = tb.at(t); return ph.qrot(s.quat, s.omega.map((w, i) => w * I[i])); };
  const E = (t) => tb.at(t).omega.reduce((a, w, i) => a + w * w * I[i] / 2, 0);
  let dl = 0, de = 0; const L0 = L(0), E0 = E(0);
  for (let t = 0; t < 5; t += 0.013) { dl = Math.max(dl, dist(L(t), L0) / Math.hypot(...L0)); de = Math.max(de, Math.abs(E(t) - E0) / E0); }
  check('tumble conserves angular momentum and spin energy', dl < 1e-3 && de < 1e-3, `L drift ${e(dl)}, E ${e(de)}`);
}
/* ---- chain */
const lengthError = (c, s) => { let w = 0; for (let i = 0; i < c.nodes - 1; i++) { if (i === s.broken) continue; const p = s.points; w = Math.max(w, Math.abs(Math.hypot(p[3 * i + 3] - p[3 * i], p[3 * i + 4] - p[3 * i + 1], p[3 * i + 5] - p[3 * i + 2]) - c.seg) / c.seg); } return w; };
const energy = (c, s, g, skip = []) => { let E = 0; for (let i = 0; i < c.nodes; i++) { if (skip.includes(i)) continue; const m = c.masses[i]; E += m * (s.vel[3 * i] ** 2 + s.vel[3 * i + 1] ** 2 + s.vel[3 * i + 2] ** 2) / 2 + m * g * s.points[3 * i + 1]; } return E; };
const house = { from: [0, 9, 0], to: { pos: [0.3, 0, 0], mass: 30 }, nodes: 40, length: 9.1, mass: 3, duration: 3, t0: 0, events: [{ t: 0.3, snap: 30, recoil: 14, whip: [9, 2, 0] }] };
{
  const c = ph.chain(house);
  let worst = 0, bad = 0; for (let t = 0; t <= 3; t += 0.00517) { const s = c.at(t); if (!finite(s)) bad++; worst = Math.max(worst, lengthError(c, s)); }
  check('chain snap (30:1 end mass): length error < 1%', worst < 0.01 && !bad, `worst ${(worst * 100).toFixed(3)}%`);
  let rise = 0, prev = energy(c, c.at(0.32), ph.G, [0]); const E0 = Math.abs(prev - energy(c, c.at(3), ph.G, [0])) || 1;
  for (let t = 0.33; t <= 3; t += 1 / 60) { const E = energy(c, c.at(t), ph.G, [0]); rise = Math.max(rise, E - prev); prev = E; }
  check('chain energy after snap never grows', rise / E0 < 0.005, `max step rise ${(rise / E0 * 100).toFixed(3)}% of total drop`);
  const still = ph.chain({ ...house, events: [] }), a = still.at(0), b = still.at(3);
  let drift = 0; for (let i = 0; i < a.points.length; i++) drift = Math.max(drift, Math.abs(a.points[i] - b.points[i]));
  check('settled chain stays still', drift < 0.02, `drift ${drift.toFixed(4)}`);
  const hang = ph.chain({ from: [-3, 0, 0], to: [3, 0, 0], length: 8, nodes: 41, duration: 0.5 }).at(0);
  let lo = 0.1, hi = 50; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (m * Math.sinh(3 / m) > 4) lo = m; else hi = m; }
  const theory = lo * (Math.cosh(3 / lo) - 1), sag = -hang.points[61];
  check('hanging chain matches catenary sag', Math.abs(sag - theory) / theory < 0.02, `sim ${sag.toFixed(3)} theory ${theory.toFixed(3)}`);
  const c2 = ph.chain(house), ts = Array.from({ length: 200 }, () => rand(-1, 4)), ref = ts.map((t) => c.at(t).points);
  let same = true; for (const i of shuffled(200)) { const p = c2.at(ts[i]).points; if (p.some((v, j) => v !== ref[i][j])) same = false; }
  check('chain: same result in random order and after rebuild', same);
}
{
  const flick = ph.chain({ from: (t) => [1.2 * Math.exp(-(((t - 0.15) / 0.05) ** 2)), 8, 0], to: { pos: [0, 0, 0], mass: 4 }, length: 8, nodes: 50, mass: 1, damping: 0.05 });
  const when = (node) => { let best = 0, bt = 0; for (let t = 0.05; t < 0.7; t += 0.002) { const x = Math.abs(flick.at(t).points[3 * node]); if (x > best) { best = x; bt = t; } } return [bt, best]; };
  const [a, b, c] = [10, 25, 40].map(when);
  check('a flicked anchor sends a wave down the chain', a[0] < b[0] && b[0] < c[0], `peak at node 10/25/40: ${a[0].toFixed(3)} / ${b[0].toFixed(3)} / ${c[0].toFixed(3)} s, size ${a[1].toFixed(2)} / ${b[1].toFixed(2)} / ${c[1].toFixed(2)}`);
}
/* ---- line between two free bodies */
{
  const make = (ma, mb) => ph.chain({ from: { pos: [0, 0, 0], mass: ma, vel: [0, 0, 0] }, to: { pos: [2, 0, 0], mass: mb, vel: [6, 0, 0] }, length: 5, nodes: 20, mass: 0.02, gravity: 0, damping: 0, settle: false, duration: 2 });
  for (const [ma, mb] of [[1, 1], [8, 2], [2, 8]]) {
    const c = make(ma, mb), s = c.at(2), M = c.masses, s0 = c.at(0);
    let px = 0, px0 = 0; for (let i = 0; i < 20; i++) { px += M[i] * s.vel[3 * i]; px0 += M[i] * s0.vel[3 * i]; }
    const va = s.vel[0], vb = s.vel[57], common = px0 / M.reduce((a, b) => a + b);
    let stretch = 0; for (let t = 0; t <= 2; t += 0.004) stretch = Math.max(stretch, c.at(t).span / 5 - 1);
    check(`taut line ${ma}:${mb}: does not stretch or bounce`, stretch < 0.01, `over-length ${(stretch * 100).toFixed(2)}%`);
    check(`taut line ${ma}:${mb}: momentum kept and shared by mass`, Math.abs(px - px0) / Math.abs(px0) < 1e-3 && Math.abs(va - common) / common < 0.15 && Math.abs(vb - common) / common < 0.15,
      `dp ${e(Math.abs(px - px0) / px0)} va ${va.toFixed(2)} vb ${vb.toFixed(2)} expect ${common.toFixed(2)}`);
  }
  const j = ph.jerk({ va: [0, 0, 0], vb: [6, 0, 0], ma: 8, mb: 2, dir: [1, 0, 0], restitution: 0 });
  check('jerk(): momentum shared', Math.abs(j.va[0] - 1.2) < 1e-9 && Math.abs(j.vb[0] - 1.2) < 1e-9);
  const tt = ph.tautTime({ pos: [0, 0, 0] }, { pos: [2, 0, 0], vel: [6, 0, 0] }, 5);
  check('tautTime mark', Math.abs(tt - 0.5) < 1 / 480, tt.toFixed(4));
  const c = make(8, 2); let tj = 0; for (let t = 0; t < 1; t += 1 / 960) if (c.at(t).vel[0] > 0.5) { tj = t; break; }
  check('sim jerks when tautTime says', Math.abs(tj - 0.5) < 1 / 30, `jerk at ${tj.toFixed(4)} s`);
}
/* ---- pendulums */
{
  const t = ph.town({ pivots: [[0, 0, 0]], lengths: 9, pulse: { t: 0.5, origin: [0, 0, 0], speed: 10, amp: 1.0, falloff: 1e9 }, damping: 0, duration: 20 });
  const xs = []; let prev = t.at(0.501).angle[0];
  for (let u = 0.502; u < 20; u += 0.001) { const a = t.at(u).angle[0]; if (prev < 0 && a >= 0) xs.push(u - 0.001 * a / (a - prev)); prev = a; }
  const T = (xs[xs.length - 1] - xs[0]) / (xs.length - 1), th = ph.pendulumPeriod(9, 1.0);
  check('pendulum period vs theory (L=9, 57 deg)', Math.abs(T - th) / th < 1e-3, `sim ${T.toFixed(4)} theory ${th.toFixed(4)} small-angle ${(2 * Math.PI * Math.sqrt(9 / ph.G)).toFixed(4)}`);
  let mx = 0; for (let u = 0; u < 20; u += 0.01) mx = Math.max(mx, Math.abs(t.at(u).angle[0]));
  check('undamped pendulum does not gain amplitude', mx < 1.0005, mx.toFixed(5));
  const t0 = ph.pulseFor({ peakAt: 3, pivot: [4, 0, 0], origin: [0, 0, 0], speed: 8, length: 5, amp: 0.3 });
  const t2 = ph.town({ pivots: [[4, 0, 0]], lengths: 5, pulse: { t: t0, origin: [0, 0, 0], speed: 8, amp: 0.3, falloff: 1e9 }, damping: 0 });
  let best = 0, tb = 0; for (let u = 0; u < 3.5; u += 0.001) { const a = t2.at(u).angle[0]; if (a > best) { best = a; tb = u; } }
  check('pendulum peak mark', Math.abs(tb - 3) < 1 / 240, `peak at ${tb.toFixed(4)}`);
}
/* ---- impacts */
{
  let worstP = 0, gain = 0, bad = 0;
  for (let i = 0; i < 3000; i++) {
    const v = () => [rand(-20, 20), rand(-20, 20), rand(-20, 20)];
    const body = () => ({ mass: rand(0.05, 50), inertia: rand(0.01, 20), vel: v(), omega: v(), arm: [rand(-1, 1), rand(-1, 1), rand(-1, 1)] });
    const a = body(), b = body(), r = ph.impact({ a, b, normal: v(), restitution: rand(0, 1), friction: rand(0, 1) }); if (!finite(r)) bad++;
    const P = (x, y) => [0, 1, 2].map((k) => a.mass * x[k] + b.mass * y[k]);
    worstP = Math.max(worstP, dist(P(a.vel, b.vel), P(r.a.vel, r.b.vel)) / (1 + Math.hypot(...P(a.vel, b.vel))));
    const E = (o, s) => o.mass * s.vel.reduce((q, x) => q + x * x, 0) / 2 + o.inertia * s.omega.reduce((q, x) => q + x * x, 0) / 2;
    const e0 = E(a, a) + E(b, b), e1 = E(a, r.a) + E(b, r.b); gain = Math.max(gain, (e1 - e0) / e0);
  }
  check('impact: momentum kept (3000 random)', worstP < 1e-9 && !bad, e(worstP));
  check('impact: energy does not grow', gain < 0.02, `worst gain ${(gain * 100).toFixed(3)}%`);
  check('dent is monotone and capped', ph.dentDepth({ speed: 2 }) < ph.dentDepth({ speed: 8 }) && ph.dentDepth({ speed: 1e9 }) <= 0.18);
  const k0 = ph.cameraKick(1, { t0: 1 }), k1 = ph.cameraKick(1.05, { t0: 1 }), k2 = ph.cameraKick(2.5, { t0: 1 });
  let peak = 0; for (let t = 1; t < 1.12; t += 1 / 120) peak = Math.max(peak, Math.hypot(...ph.cameraKick(t, { t0: 1 }).pos));
  check('camera kick starts at 0 and dies', Math.hypot(...k0.pos) === 0 && peak > 0.03 && Math.hypot(...k2.pos) < 1e-3);
}
/* ---- particles */
{
  let bad = 0, n = 0;
  for (const kind of Object.keys(ph.PARTICLE_KINDS)) {
    const fl = kind === 'coins' || kind === 'grit';
    const o = { kind, count: 150, seed: 4, t0: 1, duration: 0.5, pos: [0, 1, 0], floor: fl ? 0 : undefined };
    const a = ph.particles(o), b = ph.particles(o), ts = Array.from({ length: 40 }, () => rand(0, 6)), ref = ts.map((t) => a.at(t));
    for (const i of shuffled(40)) { const s = b.at(ts[i]); if (!finite(s)) bad++; if (s.count !== ref[i].count || s.position.some((v, j) => v !== ref[i].position[j])) bad++; n += s.count; }
    if (fl) for (const s of ref) for (let i = 0; i < s.count; i++) if (s.position[3 * i + 1] < -1e-3) bad++;
  }
  check('particles: finite, repeatable in any order, floor holds', !bad, `${n} samples`);
  const p = ph.particles({ kind: 'embers', count: 50, seed: 2 }); let jump = 0;
  for (let t = 0.05; t < 1.2; t += 0.004) { const a = p.at(t), b = p.at(t + 0.001); for (let i = 0; i < Math.min(a.count, b.count); i++) { if (a.id[i] !== b.id[i]) continue; const d = [0, 1, 2].map((k) => (b.position[3 * i + k] - a.position[3 * i + k]) / 0.001 - a.velocity[3 * i + k]); jump = Math.max(jump, Math.hypot(...d)); } }
  check('particle velocity matches motion (for blur)', jump < 0.3, `max mismatch ${jump.toFixed(3)} u/s`);
  let dv = 0; for (let i = 0; i < 500; i++) { const q = [rand(-5, 5), rand(-5, 5), rand(-5, 5)], h = 1e-4; let d = 0; for (let k = 0; k < 3; k++) { const a = q.slice(), b = q.slice(); a[k] += h; b[k] -= h; d += (ph.curlNoise(a)[k] - ph.curlNoise(b)[k]) / (2 * h); } dv = Math.max(dv, Math.abs(d)); }
  check('curl noise is divergence free', dv < 1e-3, e(dv));
}
/* ---- ring crowd */
const items = Array.from({ length: 24 }, (_, i) => ({ angle: i / 24 * Math.PI * 2 + (ph.rng(i + 1)() - 0.5) * 0.04, width: 0.165 + 0.04 * ph.rng(i + 50)(), mass: 1 }));
const crowdOpts = { items, duration: 5, events: [{ t: 0.5, arrive: { angle: 1.0, width: 0.45, mass: 3 } }, { t: 2, gap: { angle: 4.0, width: 0.9 }, grow: 1.2 }] };
const overlap = (s) => { const q = Array.from(s.angle, (a, i) => [a, s.width[i]]).filter((v) => v[1] > 1e-6).map(([a, w]) => [((a % 6.283185307) + 6.283185307) % 6.283185307, w]).sort((a, b) => a[0] - b[0]); let w = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length], d = (b[0] - a[0] + 6.283185307) % 6.283185307; w = Math.max(w, (a[1] + b[1]) / 2 - d); } return w; };
{
  const c = ph.ringCrowd(crowdOpts); let w = 0, bad = 0; for (let t = 0; t <= 5; t += 0.0071) { const s = c.at(t); if (!finite(s)) bad++; w = Math.max(w, overlap(s)); }
  check('ring crowd: no overlaps through arrival and gap', w < 1e-4 && !bad, `worst ${e(Math.max(0, w))} rad`);
  const over = ph.ringCrowd({ items: Array.from({ length: 30 }, (_, i) => ({ angle: i * 0.2, width: 0.5 })), duration: 1 }).at(1);
  check('ring crowd: over-full ring stays finite', finite(over));
}
/* ---- contact with the surroundings */
const step = (o = {}) => ph.footfall({ t: 0.1, surface: 'dirt', seed: 8, ...o });
{
  const reach = (f, t) => { const s = f.particles.at(t); let r = 0, h = 0; for (let i = 0; i < s.count; i++) { r = Math.max(r, Math.hypot(s.position[3 * i], s.position[3 * i + 2])); h = Math.max(h, s.position[3 * i + 1]); } return { r, h, n: s.count }; };
  const a = step(), air = [0.13, 0.4, 0.8].map((t) => reach(a, t));
  check('dirt step: low, short, gone', air[1].h < 0.5 && air[1].r < 1.2 && air[2].h < 0.5 && a.particles.at(2.5).count === 0, `at 0.3 s: reach ${air[1].r.toFixed(2)} height ${air[1].h.toFixed(2)}, ${a.particles.max} particles`);
  { const s = a.particles.at(0.6); let q = [0, 0, 0, 0]; for (let i = 0; i < s.count; i++) q[(s.position[3 * i] > 0 ? 1 : 0) + (s.position[3 * i + 2] > 0 ? 2 : 0)]++; check('dust ring goes all round', q.every((n) => n > 0), q.join('/')); }
  check('footfall amount 0 = nothing; weight scales it', step({ amount: 0 }).particles.max === 0 && step({ weight: 4 }).particles.max > a.particles.max && step({ amount: 0 }).dip(1) === 0);
  check('soft ground keeps a print, stone does not', a.dip(2) > 0.01 && step({ surface: 'stone' }).dip(2) === 0, `dirt ${a.dip(2).toFixed(3)}`);
  check('an ordinary step does not shake the camera, a landing does', Math.hypot(...a.shake(0.15).pos) === 0 && Math.hypot(...step({ weight: 3, speed: 3 }).shake(0.15).pos) > 0.005);
  // vacuum: every airborne particle has constant horizontal speed
  const v = step({ air: false, gravity: 5 }), s0 = v.particles.at(0.15), s1 = v.particles.at(0.2); let drift = 0;
  const m = new Map(); for (let i = 0; i < s0.count; i++) if (s0.position[3 * i + 1] > 0.05) m.set(s0.id[i], [s0.velocity[3 * i], s0.velocity[3 * i + 2]]);
  for (let i = 0; i < s1.count; i++) { const q = m.get(s1.id[i]); if (q && s1.position[3 * i + 1] > 0.05) drift = Math.max(drift, Math.hypot(s1.velocity[3 * i] - q[0], s1.velocity[3 * i + 2] - q[1])); }
  check('no air: clean ballistic arcs', drift < 1e-6 && m.size > 3, `horizontal speed change ${e(drift)}`);
  const g = (t) => ph.give(t, { events: [{ t: 1, load: 1, speed: 2 }, { t: 3, load: 0 }] });
  check('give: dips under load, springs back', g(0.5).y === 0 && g(1.1).y < -0.02 && Math.abs(g(2.9).y + 0.035) < 0.002 && Math.abs(g(6).y) < 1e-3, `peak ${g(1.08).y.toFixed(3)}, rest ${g(2.9).y.toFixed(3)}`);
  const sw = ph.sway({ length: 1, passes: [{ t: 1, dir: [1, 0, 0], speed: 4 }] });
  let mx = 0; for (let t = 1; t < 2; t += 0.01) mx = Math.max(mx, Math.abs(sw.at(t).x));
  let late = 0; for (let t = 5; t < 6; t += 0.01) late = Math.max(late, Math.abs(sw.at(t).x));
  check('sway: still, then swung by a passing body, then dies', sw.at(0.4).x === 0 && mx > 0.05 && mx < 0.6 && late < mx * 0.25, `peak ${(mx * 57.3).toFixed(1)} deg, after 4 s ${(late * 57.3).toFixed(1)}`);
  const jerked = ph.sway({ length: 1, pivot: (t) => [0.3 * Math.min(1, Math.max(0, (t - 0.5) * 5)), 0, 0] });
  check('sway: lags behind a jerked hook', jerked.at(0.6).x < -0.02, `${(jerked.at(0.6).x * 57.3).toFixed(1)} deg`);
  const f = (t) => ph.glassFog(t, { breaths: [{ t: 1 }] }).amount;
  check('fog blooms and clears', f(0.9) === 0 && f(1.35) > 0.3 && f(2.3) < f(1.35) && f(9) === 0, `${f(1.35).toFixed(2)} -> ${f(2.3).toFixed(2)}`);
  const crumbs = Array.from({ length: 40 }, (_, i) => ({ x: rand(-0.5, 0.9), z: rand(-0.5, 0.5), r: rand(0.015, 0.04) }));
  const tip = (t) => [0.4 * Math.min(1, Math.max(0, (t - 0.5) / 0.6)), 0];
  const sl = ph.slide({ items: crumbs, tilt: tip, bounds: { x: [-1.3, 1.3], z: [-0.7, 0.7] } });
  const a0 = sl.at(0.1), a1 = sl.at(0.5), a2 = sl.at(3.5); let still = 0, moved = 0, out2 = 0;
  for (let i = 0; i < 40; i++) { still = Math.max(still, Math.abs(a1.x[i] - a0.x[i])); moved += (a2.x[i] - a1.x[i]) / 40; if (a2.x[i] < -1.3 || a2.x[i] > 1.3 || Math.abs(a2.z[i]) > 0.7) out2++; }
  check('slide: still when level, downhill when tipped, walls hold', still < 0.02 && moved < -0.4 && !out2 && finite(a2), `mean move ${moved.toFixed(2)}`);
}
/* ---- helpers and hostile inputs */
{
  check('screen size: 1 unit at 35 mm, 10 away', Math.abs(ph.screenPx(1, 10, 35) - 186.667) < 0.01);
  const p = ph.project2D([1, 0, 0], { pos: [0, 0, 10], look: [0, 0, 0], mm: 35 });
  check('project2D agrees with screenPx', Math.abs(p.x - 540 - ph.screenPx(1, 10, 35)) < 1e-6);
  check('blur samples grow with speed', ph.blurSamples(0) === 1 && ph.blurSamples(3000) === 50 && ph.blurSamples(1e9) === 64);
  check('freezeTime stops dead on the mark', ph.freezeTime(5, 3, 0.4) === 3 && Math.abs(ph.freezeTime(3.4, 3, 0.4) - 3) < 1e-9 && ph.freezeTime(1, 3, 0.4) === 1);
  const bad = [];
  const tryIt = (name, f) => { try { if (!finite(f())) bad.push(name); } catch (err) { bad.push(name + ':' + err.message); } };
  tryIt('chain zero span', () => ph.chain({ from: [0, 0, 0], to: [0, 0, 0], length: 3, duration: 1 }).at(1));
  tryIt('chain over-stretched', () => ph.chain({ from: [0, 0, 0], to: [9, 0, 0], length: 3, duration: 1 }).at(1));
  tryIt('chain moving anchor', () => ph.chain({ from: (t) => [Math.sin(9 * t) * 2, 5, 0], to: { pos: [0, 0, 0], mass: 100 }, duration: 2 }).at(1.7));
  tryIt('chain violent snap', () => ph.chain({ ...house, events: [{ t: 0.1, snap: 0, recoil: 500, whip: [300, 300, 300] }] }).at(1));
  tryIt('chain release', () => ph.chain({ from: [0, 5, 0], to: [3, 5, 0], length: 4, events: [{ t: 0.2, release: 'to' }] }).at(2));
  tryIt('spring big', () => ph.spring(100, { f: 1000, z: 50 }));
  tryIt('ballistic zero time', () => ph.ballistic({ from: [0, 0, 0], to: [1, 1, 1], at: 0 }).at(1));
  tryIt('town short and wild', () => ph.town({ pivots: [[0, 0, 0]], lengths: 0.05, pulse: { origin: [0, 0, 0], amp: 3 } }).at(2));
  tryIt('impact wall', () => ph.impact({ a: { vel: [0, -9, 0] }, normal: [0, 1, 0] }));
  tryIt('particles empty', () => ph.particles({ count: 0 }).at(1));
  tryIt('footfall extreme', () => step({ weight: 100, speed: 20, gravity: 0 }).particles.at(1));
  tryIt('sway violent', () => ph.sway({ length: 0.05, passes: [{ t: 0.1, speed: 200 }], duration: 1 }).at(1));
  tryIt('slide stacked', () => ph.slide({ items: [{}, {}, {}], tilt: () => [1.5, 1.5], duration: 1 }).at(1));
  check('hostile inputs give no NaN', !bad.length, bad.join('; '));
}

console.log(out.join('\n'));
console.log(fails ? `${fails} FAILED of ${out.length}` : `all ${out.length} passed`);

/* ---- data for the diagnostic plots */
const di = process.argv.indexOf('--dump');
if (di > 0) {
  const D = {};
  const frames = (c, ts) => ts.map((t) => { const s = c.at(t); return { t, p: Array.from(s.points), broken: s.broken }; });
  D.snap = frames(ph.chain(house), [0.29, 0.32, 0.36, 0.40, 0.45, 0.52, 0.6, 0.75, 0.95, 1.3]);
  const whip = ph.chain({ from: [0, 8, 0], to: { pos: [0, 0, 0], mass: 0.05 }, length: 8, nodes: 50, mass: 2, taper: 0.2, damping: 0.05, events: [{ t: 0.05, snap: 48, whip: [14, 0, 0], reach: 4 }] });
  D.whip = frames(whip, [0.04, 0.1, 0.16, 0.22, 0.28, 0.34, 0.4, 0.46, 0.52, 0.58]);
  const line = ph.chain({ from: { pos: [0, 3, 0], mass: 6, vel: [-2, 0, 0] }, to: { pos: [2, 2, 0], mass: 2, vel: [5, -6, 0] }, length: 6, nodes: 24, mass: 0.2, gravity: 0, settle: false, duration: 2 });
  const crack = ph.chain({ from: (t) => [1.2 * Math.exp(-(((t - 0.15) / 0.05) ** 2)), 8, 0], to: { pos: [0, 0, 0], mass: 4 }, length: 8, nodes: 50, mass: 1, damping: 0.05 });
  D.crack = frames(crack, [0.1, 0.15, 0.19, 0.23, 0.27, 0.31, 0.35, 0.39, 0.45, 0.55]);
  D.wave = [0.05, 0.12, 0.19, 0.26, 0.33, 0.4].map((t) => ({ t, x: Array.from({ length: 60 }, (_, i) => ph.whipWave(i / 59, t, { amp: 0.8 })) }));
  D.line = frames(line, [0, 0.15, 0.3, 0.45, 0.55, 0.65, 0.8, 1.0]);
  const piv = Array.from({ length: 14 }, (_, i) => [i * 3, 0, 0]), lens = piv.map((_, i) => 4 + ((i * 7) % 5));
  const tw = ph.town({ pivots: piv, lengths: lens, pulse: { t: 0.2, origin: [-2, 0, 0], speed: 18, amp: 0.3, falloff: 60 }, duration: 5 });
  const ts = Array.from({ length: 300 }, (_, i) => i * 0.012);
  D.town = { a: ts.map((t) => Array.from(tw.at(t).angle)), lens, frames: [0.5, 0.8, 1.1, 1.4, 1.7, 2.1].map((t) => ({ t, a: Array.from(tw.at(t).angle) })) };
  const paths = (o, T) => { const p = ph.particles(o), tr = {}; for (let t = 0; t < T; t += 1 / 60) { const s = p.at(t); for (let i = 0; i < s.count; i++) (tr[s.id[i]] ??= []).push([s.position[3 * i], s.position[3 * i + 1]]); } return Object.values(tr); };
  D.parts = Object.fromEntries(Object.keys(ph.PARTICLE_KINDS).map((k) => [k, paths({ kind: k, count: 40, seed: 3, pos: [0, 0, 0], floor: k === 'coins' || k === 'grit' ? -0.1 : undefined, dir: k === 'breath' ? [1, 0.6, 0] : [0, 1, 0] }, 4)]));
  const cr = ph.ringCrowd(crowdOpts); D.crowd = [0.4, 0.65, 0.95, 1.6, 2.5, 3.6].map((t) => { const s = cr.at(t); return { t, a: Array.from(s.angle), w: Array.from(s.width) }; });
  const snapShot = (f, t) => { const s = f.particles.at(t); return Array.from({ length: s.count }, (_, i) => [s.position[3 * i], s.position[3 * i + 1], s.size[i], s.alpha[i]]); };
  D.foot = [true, false].map((air) => [0.12, 0.18, 0.3, 0.5, 0.8, 1.2].map((t) => ({ t, air, p: snapShot(step({ air, weight: 1.5, speed: 1.3, gravity: air ? ph.G : 5 }), t) })));
  writeFileSync(process.argv[di + 1], JSON.stringify(D));
}
process.exitCode = fails ? 1 : 0;
