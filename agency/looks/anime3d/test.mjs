/* Node test of the kit's pure parts, and measurements of the clip against the target.
     node test.mjs [clip.mp4 ...]   (with a clip: flash count, red flashes, luminance; with stats_*.json beside frames: clipping) */
import assert from 'node:assert/strict'; import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
import * as K from './fx.js';
import * as S from './stop.js';
const { T, F, v } = K; let n = 0; const ok = (name, f) => { f(); n++; console.log('ok', name); };

ok('the same time gives the same result, in any order', () => {
  const times = [0.3, 2.6, 4.1, 7.9, 1.7], run = (t) => JSON.stringify([K.worldTime(t), K.cameraAt(t), K.pieceState(7, t), K.rockState(300, t), K.kickAt(t, 3.6), K.piecePoint(3, [0, 1, 0], 0.9, t)]);
  const a = times.map(run), b = [...times].reverse().map(run).reverse(); assert.deepEqual(a, b);
});
ok('two impact frames, then a hit stop of 10 frames with the world frozen', () => {
  let impact = 0, stop = 0; for (let i = 0; i < 480; i++) { if (K.impactAt(i * F)) impact++; if (K.hitStopAt(i * F)) stop++; }
  assert.equal(impact, 2); assert.equal(stop, 10); assert.equal(K.worldTime(T.contact), K.worldTime(T.stopTo - 1e-4));
  for (let i = 0; i < 10; i++) { const [x, y] = K.trembleAt(T.stopFrom + i * F); assert.ok(Math.hypot(x, y) * 1920 > 0.9 && Math.hypot(x, y) * 1920 < 2.1); }
});
ok('the contact point keeps its place on screen until the close shot', () => {
  for (let t = 0; t < T.close; t += 0.05) { const p = K.project([0, 0, 0], K.cameraAt(t)); assert.ok(Math.abs(p.x - K.CONTACT_SCREEN[0]) < 0.02 && Math.abs(p.y - K.CONTACT_SCREEN[1]) < 0.02, `t=${t.toFixed(2)} ${p.x.toFixed(3)} ${p.y.toFixed(3)}`); }
});
ok('the stop: momentum gone in 2 frames, dust carries on, then all still', () => {
  assert.equal(K.stopClock(0.5, 1), 0.5); assert.ok(Math.abs(K.stopClock(1 + 2 * F, 1) - K.stopClock(3, 1)) < 1e-12);
  assert.ok(K.dustClock(1.3, 1) - K.dustClock(1.2, 1) > 0.02); assert.ok(K.dustClock(5, 1) - K.dustClock(4, 1) < 0.005);
});
ok('nothing thrown comes back past the contact point', () => {
  for (let i = 0; i < K.NSEEDS; i++) assert.ok(v.dot(K.pieceState(i, 6).off, K.AXIS) >= 0);
});

ok('the stop shot: one impact frame, a dead stop, a late arm, an elbow that gives 10-12 px and is back', () => {
  let n1 = 0; for (let i = 0; i < 240; i++) if (S.impactAt(i * F)) n1++; assert.equal(n1, 1);
  for (let i = 73; i < 240; i++) assert.equal(S.gapAt(i * F), 0);
  assert.ok(S.gapAt(S.HIT - F) > 0.1);
  assert.equal(S.armUpAt(S.HIT - 6 * F), 0); assert.equal(S.armUpAt(S.HIT - F), 1);
  const peak = S.givePx(S.HIT + 3 * F); assert.ok(peak >= 10 && peak <= 12, String(peak)); assert.equal(S.givePx(S.HIT + 11 * F), 0);
});

// ---- screen speeds, % of frame height a second, measured between cuts
const screen = (p, t) => { const s = K.project(p, K.cameraAt(t)); return { x: s.x * 9 / 16 / 2, y: s.y / 2, z: s.z }; };
const onScreen = (s) => s.z > 0 && Math.abs(s.x) < 0.28 && Math.abs(s.y) < 0.5;
function speeds(a, b, what, kind) {
  const big = [], small = [];
  for (let t = a; t < b - 0.051; t += 0.1) {
    for (let i = 0; i < K.NSEEDS; i++) { if (t < K.pieceState(i, t).start + 0.15 || (kind && K.pieceKind(i).kind !== kind)) continue;
      const m = v.norm([K.SEEDS[i][0], K.SEEDS[i][1], K.SEEDS[i][2]]), p = screen(K.piecePoint(i, m, 0.85, t), t), q = screen(K.piecePoint(i, m, 0.85, t + 0.05), t + 0.05);
      if (onScreen(p)) big.push(Math.hypot(q.x - p.x, q.y - p.y) / 0.05 * 100); }
    for (let i = 110; i < K.NROCKS; i++) { const r = K.rockState(i, t); if (r.size <= 0 || t > T.release + 1.2) continue; const p = screen(r.pos, t), q = screen(K.rockState(i, t + 0.05).pos, t + 0.05);
      if (onScreen(p) && q.z > 1) small.push(Math.hypot(q.x - p.x, q.y - p.y) / 0.05 * 100); }
  }
  const pc = (arr, f) => arr.length ? [...arr].sort((x, y) => x - y)[Math.floor(f * (arr.length - 1))] : NaN;
  console.log(`speed ${what}: slabs median ${pc(big, 0.5).toFixed(1)}, 95th ${pc(big, 0.95).toFixed(1)}, max ${pc(big, 1).toFixed(1)} %/s; pebbles median ${pc(small, 0.5).toFixed(1)} %/s`
    + (small.length ? `; pebble/slab ${(pc(small, 0.5) / pc(big, 0.5)).toFixed(1)}x` : ''));
}
for (const k of ['near', 'far', 'plug']) speeds(T.release, T.wide, `release, ${k} slabs`, k); speeds(T.wide, T.close, 'wide');

// ---- flashes, from the encoded clip
for (const clip of process.argv.slice(2)) {
  const W = 36, H = 64, fps = eval(spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', clip]).stdout.toString().trim().replace(/,$/, ''));
  const raw = spawnSync('ffmpeg', ['-v', 'error', '-i', clip, '-vf', `scale=${W}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 }).stdout, N = raw.length / (W * H * 3);
  const lin = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  const L = [], mean = []; let red = 0;
  for (let f = 0; f < N; f++) { const l = new Float32Array(W * H); let m = 0, r = 0;
    for (let i = 0; i < W * H; i++) { const o = (f * W * H + i) * 3, R_ = lin(raw[o]), G = lin(raw[o + 1]), B = lin(raw[o + 2]); l[i] = 0.2126 * R_ + 0.7152 * G + 0.0722 * B; m += l[i]; if (R_ > 0.2 && R_ / (R_ + G + B + 1e-6) >= 0.8) r++; }
    L.push(l); mean.push(m / (W * H)); if (r > 0.25 * W * H) red++; }
  // a transition: over a quarter of the frame moves by 0.1 or more the same way (darker side below 0.8), against the last extreme.
  // two opposite transitions make one flash.
  const trans = []; const ref = Float32Array.from(L[0]); let dir = 0;
  for (let f = 1; f < N; f++) { let up = 0, down = 0; for (let i = 0; i < W * H; i++) { const d = L[f][i] - ref[i]; if (d >= 0.1 && ref[i] < 0.8) up++; else if (d <= -0.1 && L[f][i] < 0.8) down++; }
    const s = up > W * H / 4 ? 1 : down > W * H / 4 ? -1 : 0;
    if (s && s !== dir) { trans.push({ f, s }); dir = s; ref.set(L[f]); }
    else for (let i = 0; i < W * H; i++) if (dir === 0 ? false : (L[f][i] - ref[i]) * dir > 0) ref[i] = L[f][i]; }
  let worst = 0; const win = Math.round(fps);
  for (let a = 0; a < N; a++) worst = Math.max(worst, trans.filter((x) => x.f >= a && x.f < a + win).length / 2);
  console.log(`${clip}: ${N} frames at ${fps} fps; luminance transitions at ${trans.map((x) => (x.f / fps).toFixed(3) + (x.s > 0 ? '+' : '-')).join(' ')}; most flashes in any second ${worst}; red-flash frames ${red}; mean luminance ${(mean.reduce((a, b) => a + b) / N).toFixed(3)}, peak ${Math.max(...mean).toFixed(3)}`);
}
console.log(n, 'checks passed');
