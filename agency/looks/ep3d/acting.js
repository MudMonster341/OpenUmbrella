// Life between the poses. Everything here is a pure function of t: act(t, beats) gives a pose for buildLead / buildSuit.
// beats: [{ t, pose: 'name', ...channel overrides, mitt, via, avoid }] in time order. Eyes lead, then head, body, arms.
// Motion follows damped springs with a small wind-up first (craft report 16): light parts ring more than heavy ones.

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, u) => a + (b - a) * u;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// eyes: az/el shift both, lid 1 = half closed (1.4 = 70 %), shutL is the eye at -X. world: 1 = hands stay put in stage
// space while the body leans and turns (a reach to something), 0 = they belong to the body.
const BASE = { az: 0, el: 0, lid: 1, scale: 1, shutL: 0, shutR: 0, tilt: 0, squash: 1, lean: 0, pitch: 0, yaw: 0, nod: 0, headTilt: 0, chest: 0,
  world: 0, h0: [-0.475, 0.285, 0.07], h1: [0.475, 0.285, 0.07] };
const REST_MITT = ['rest', 'rest'];

export const POSES = {
  neutral: {},
  notice: { az: 0.30, el: 0.15, lid: 0.55, nod: -0.05, headTilt: -0.07, yaw: 0.08, pitch: 0.04, squash: 1.025 },
  shock: { az: 0.14, lid: 0, scale: 1.16, squash: 1.10, nod: -0.10, headTilt: 0.03, yaw: 0.03, h0: [-0.70, 0.62, 0.22], h1: [0.70, 0.62, 0.22], mitt: ['open', 'open'] },
  arm: { az: 0.32, el: -0.3, lid: 0.72, lean: 0.21, yaw: 0.04, headTilt: 0.07, squash: 0.97, nod: 0.05, world: 1, h0: [-0.60, 0.42, 0.05] },
  tender: { az: 0.26, el: -0.35, lid: 0.68, tilt: 0.17, nod: 0.12, headTilt: -0.06, yaw: 0.08, lean: 0.07, squash: 0.985, world: 1 },
  wink: { az: 0.18, el: -0.1, lid: 0.85, shutL: 1, headTilt: 0.17, nod: -0.02, yaw: 0.09, lean: 0.05, world: 1 },
  wait: { az: 0.24, el: -0.15, lid: 0.76, headTilt: 0.08, yaw: 0.08, lean: 0.06, nod: 0.02, world: 1 },
  sink: { az: 0.20, el: -0.5, lid: 1.4, nod: 0.19, headTilt: 0.02, yaw: 0.06, squash: 0.95, lean: 0.02, pitch: 0.03, world: 1 },
  smug: { lid: 1.4, nod: -0.26, pitch: -0.07, chest: 1, squash: 1.02, h0: [0.17, 0.31, 0.41], h1: [-0.17, 0.51, 0.47], via: [[-0.31, 0.31, 0.42], [0.31, 0.52, 0.47]], mitt: ['rest', 'rest'] },
  hug: { lid: 1.15, el: -0.2, headTilt: 0.21, nod: 0.12, squash: 0.92, h0: [-0.27, 0.47, 0.50], h1: [0.27, 0.47, 0.50], mitt: ['cup', 'cup'] },
  shut: { shutL: 1, shutR: 1, nod: 0.14, squash: 0.97, h0: [-0.10, 0.36, 0.42], h1: [0.10, 0.36, 0.42] },
  reach: { lid: 0.45, el: 0.2, az: -0.35, yaw: -0.25, pitch: 0.14, lean: -0.08, h0: [-0.66, 0.96, 0.42], h1: [0.66, 0.34, 0.20], mitt: ['fist', 'open'] },
};

// spring step response: starts with no speed, overshoots by its damping, settles
function spring(x, period, z) {
  if (x <= 0) return 0;
  const w = TAU / period, wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * x) * (Math.cos(wd * x) + (z * w / wd) * Math.sin(wd * x));
}
// a move from 0 to 1 starting at 0: a small wind-up the other way, then the spring
const step = (x, { delay, period, z, ant }) => { const u = x - delay; if (u <= 0) return 0;
  return -ant * (u < 0.16 ? Math.sin(Math.PI * u / 0.16) ** 2 : 0) + spring(u - (ant ? 0.09 : 0), period, z); };

const GROUP = {
  eyes: { delay: 0.00, period: 0.20, z: 0.86, ant: 0 }, lids: { delay: 0.02, period: 0.22, z: 0.90, ant: 0 },
  head: { delay: 0.08, period: 0.46, z: 0.62, ant: 0.08 }, body: { delay: 0.14, period: 0.56, z: 0.58, ant: 0.11 },
  arms: { delay: 0.17, period: 0.46, z: 0.55, ant: 0.12 },
};
const CH = { az: 'eyes', el: 'eyes', lid: 'lids', scale: 'lids', shutL: 'lids', shutR: 'lids', tilt: 'lids', nod: 'head', headTilt: 'head',
  squash: 'body', lean: 'body', pitch: 'body', yaw: 'body', chest: 'body', world: 'body', h0: 'arms', h1: 'arms' };

const target = (b) => ({ ...BASE, ...POSES[b.pose ?? 'neutral'], ...b });

function channel(t, beats, targets, name) {
  const g = GROUP[CH[name]], arr = name === 'h0' || name === 'h1';
  let v = arr ? [...targets[0][name]] : targets[0][name];
  for (let i = 1; i < beats.length; i++) {
    const a = targets[i - 1][name], b = targets[i][name];
    // a beat may make its arms move faster or slower (the shot across the seat)
    const spec = arr && beats[i].armSpeed ? { ...g, delay: g.delay * 0.4, period: g.period / beats[i].armSpeed } : g;
    const k = step(t - beats[i].t, spec); if (k === 0) continue;
    if (arr) v = v.map((x, j) => x + (b[j] - a[j]) * k); else v += (b - a) * k;
  }
  return v;
}

// blink times are laid out once from a seed: 2.2 to 4.6 s apart; shut in 2 frames, held 1, open in 4
export function blinkAt(t, seed = 7) {
  let s = 0.9;
  for (let i = 0; i < 200 && s <= t; i++) {
    const x = t - s; if (x < 0.23) return x < 0.065 ? smooth(0, 0.065, x) : 1 - smooth(0.095, 0.23, x);
    s += 2.2 + 2.4 * hash(seed + i);
  }
  return 0;
}

// breathing: one breath every BREATH seconds, the puff leaves as the body starts to fall
export const BREATH = 3.2;
export function puffAges(t, offset = 0, life = 1.3) {
  const out = [];
  for (let k = Math.floor((t - offset) / BREATH); k >= 0 && t - (k * BREATH + offset) < life; k--) { const age = t - (k * BREATH + offset); if (age >= 0) out.push({ age, id: k }); }
  return out;
}

// stage space -> the character's own space, undoing its lean, pitch, yaw and squash
function toLocal(THREE, p, pose) {
  const v = new THREE.Vector3(...p).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(pose.pitch, pose.yaw, -pose.lean, 'YXZ')).invert());
  const w = 1 / Math.sqrt(pose.squash); return v.set(v.x / w, v.y / pose.squash, v.z / w);
}

// The lead (or suit) at time t. opts: { seed, idle: 0..1, hat: {on, tip}, extra: {...passed through to set()} }
export function act(THREE, t, beats, opts = {}) {
  const targets = beats.map(target), idle = opts.idle ?? 1, seed = opts.seed ?? 7;
  const at = (name, time = t) => channel(time, beats, targets, name);
  const s = {}; for (const k of Object.keys(CH)) s[k] = at(k);
  // the last beat that has begun gives the discrete things
  let cur = beats[0]; for (const b of beats) if (b.t + 0.2 <= t) cur = b;
  const now = target(cur);

  const breath = Math.sin(TAU * (t / BREATH) + 0.9), sway = Math.sin(TAU * t / 6.3) * 0.7 + Math.sin(TAU * t / 2.9 + 1.0) * 0.3;
  const squash = s.squash * (1 + 0.010 * breath * idle), lean = s.lean + 0.016 * sway * idle;
  const pose = { squash, lean, pitch: s.pitch, yaw: s.yaw + 0.012 * Math.sin(TAU * t / 8.1) * idle, chest: clamp(s.chest, 0, 1),
    nod: s.nod + 0.012 * Math.sin(TAU * ((t - 0.25) / BREATH) + 0.9) * idle, headTilt: s.headTilt - 0.010 * Math.sin(TAU * (t - 0.3) / 6.3) * idle };
  const blink = blinkAt(t, seed) * idle;
  pose.eyes = [-1, 1].map((side, i) => ({ az: side * 0.36 + s.az, el: s.el, lid: clamp(s.lid, 0, 1.4), scale: s.scale,
    shut: clamp(Math.max(i ? s.shutR : s.shutL, blink), 0, 1), tilt: -side * s.tilt }));
  // arms: they lag the body a little, and hang on to their own speed
  const dx = -0.5 * (s.lean - at('lean', t - 0.10)), dy = -0.45 * (s.squash - at('squash', t - 0.09)) + 0.008 * breath * idle;
  pose.hands = ['h0', 'h1'].map((k) => {
    const h = s[k], stage = [h[0] + dx, h[1] + dy, h[2]], own = new THREE.Vector3(...stage), w = clamp(s.world, 0, 1);
    return w > 0.001 ? own.lerp(toLocal(THREE, stage, pose), w) : own;
  });
  pose.mitt = now.mitt ?? REST_MITT;
  if (now.via) pose.via = now.via.map((v) => v && toLocal(THREE, v, pose));
  if (now.avoid) pose.avoid = now.avoid.map((o) => { const v = toLocal(THREE, [o.x, o.y, o.z], pose); return { x: v.x, y: v.y, z: v.z, r: o.r }; });
  // the hat is loose: it trails what the head just did
  const hat = opts.hat;
  if (hat?.on) pose.hat = { on: true, tip: (hat.tip ?? 0.22) + 2.2 * (at('lean', t - 0.13) - s.lean) + 1.6 * (at('headTilt', t - 0.11) - s.headTilt) + 0.9 * (at('squash', t - 0.10) - s.squash) };
  return { ...pose, ...opts.extra };
}

// An arm laid across whoever sits at `at` (stage space of the reaching character): in front of the chest, mitten flat on
// the far side. Returns the fields to spread into a beat.
export function armAcross(at) {
  const [x, y, z] = at, far = Math.sign(x) || 1;
  return { h1: [x + 0.185 * far, y + 0.21, z + 0.11], via: [null, [x - 0.04 * far, y + 0.245, z + 0.335]], mitt: ['rest', 'flat'],
    avoid: [{ x, y: y + 0.18, z, r: 0.19 }, { x, y: y + 0.56, z, r: 0.265 }, { x, y: y + 0.88, z, r: 0.12 }] };
}
// the same mitten lifting off and patting down, `lift` 0..1
export function patAt(at, lift) { const a = armAcross(at); a.h1 = [a.h1[0] - 0.09, at[1] + 0.80 + 0.16 * lift, at[2] + 0.30]; a.via = [null, [at[0] - 0.28, at[1] + 0.82 + 0.1 * lift, at[2] + 0.34]]; return a; }

// ---- the breath: soft white puffs from the spout
export function makePuffs(THREE, n = 4) {
  const N = 64, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / (N - 1) * 2 - 1, v = y / (N - 1) * 2 - 1, a = 1 - smooth(0.45, 1.0, Math.hypot(u, v));
    d.set([255, 255, 255, Math.round(255 * a)], (y * N + x) * 4); }
  const tex = new THREE.DataTexture(d, N, N); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const group = new THREE.Group();
  const puffs = Array.from({ length: n }, () => Array.from({ length: 5 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(0.72, 0.74, 0.80), transparent: true, depthWrite: false, opacity: 0 })); s.visible = false; group.add(s); return s; }));
  // tip, dir: where the spout ends and points, in the space of `group`; ages: from puffAges()
  const set = (tip, dir, ages, size = 1) => {
    puffs.forEach((cluster, i) => cluster.forEach((s, j) => {
      const a = ages[i]; s.visible = !!a; if (!a) return;
      const u = a.age / 1.3, go = 1 - Math.exp(-a.age * 3.2), r = (k) => hash(a.id * 17 + j * 5 + k) - 0.5;
      s.position.copy(tip).addScaledVector(dir, 0.17 * go * size);
      s.position.x += (r(1) * 0.10 * go + 0.02 * a.age) * size; s.position.y += (r(2) * 0.08 * go + 0.11 * a.age) * size; s.position.z += r(3) * 0.08 * go * size;
      s.scale.setScalar((0.045 + 0.085 * go + 0.03 * r(4)) * size);
      s.material.opacity = 0.40 * smooth(0, 0.08, a.age) * (1 - smooth(0.35, 1.0, u));
    }));
  };
  return { group, set };
}
