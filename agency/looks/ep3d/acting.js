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
const BASE = { step: 0, az: 0, el: 0, lid: 1, scale: 1, shutL: 0, shutR: 0, tilt: 0, squeeze: 0, squash: 1, lean: 0, pitch: 0, yaw: 0, nod: 0, headTilt: 0, chest: 0,
  world: 0, h0: [-0.475, 0.285, 0.07], h1: [0.475, 0.285, 0.07] };
const REST_MITT = ['rest', 'rest'];

export const POSES = {
  neutral: {},
  notice: { az: 0.30, el: 0.15, lid: 0.55, nod: -0.05, headTilt: -0.07, yaw: 0.08, pitch: 0.04, squash: 1.025 },
  antic: { az: 0.10, lid: 0.95, nod: 0.09, squash: 0.91, headTilt: -0.02, h0: [-0.40, 0.30, 0.10], h1: [0.40, 0.30, 0.10] },   // the dip before the start
  shock: { az: 0.14, lid: 0, scale: 1.16, squash: 1.10, nod: -0.10, headTilt: 0.03, yaw: 0.03, h0: [-0.70, 0.62, 0.22], h1: [0.70, 0.62, 0.22], mitt: ['open', 'open'] },
  arm: { step: 1, az: 0.32, el: -0.3, lid: 0.72, lean: 0.21, yaw: 0.04, headTilt: 0.07, squash: 0.97, nod: 0.05, world: 1, h0: [-0.60, 0.42, 0.05] },
  tender: { az: 0.26, el: -0.35, lid: 0.68, tilt: 0.17, nod: 0.12, headTilt: -0.06, yaw: 0.08, lean: 0.07, squash: 0.985, world: 1 },
  wink: { az: 0.18, el: -0.1, lid: 0.85, shutL: 1, headTilt: 0.17, nod: -0.02, yaw: 0.09, lean: 0.05, world: 1 },
  wait: { az: 0.24, el: -0.15, lid: 0.76, headTilt: 0.08, yaw: 0.08, lean: 0.06, nod: 0.02, world: 1 },
  sink: { az: 0.20, el: -0.5, lid: 1.4, nod: 0.19, headTilt: 0.02, yaw: 0.06, squash: 0.95, lean: 0.02, pitch: 0.03, world: 1 },
  smug: { lid: 1.4, nod: -0.26, pitch: -0.07, chest: 1, squash: 1.02, h0: [0.17, 0.31, 0.41], h1: [-0.17, 0.51, 0.47], via: [[-0.31, 0.31, 0.42], [0.31, 0.52, 0.47]], mitt: ['rest', 'rest'] },
  hug: { lid: 1.15, el: -0.2, headTilt: 0.21, nod: 0.12, squash: 0.92, h0: [-0.27, 0.47, 0.50], h1: [0.27, 0.47, 0.50], mitt: ['cup', 'cup'] },
  shut: { squeeze: 1, lid: 1.4, nod: 0.14, squash: 0.97, h0: [-0.10, 0.36, 0.42], h1: [0.10, 0.36, 0.42] },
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
const CH = { az: 'eyes', el: 'eyes', lid: 'lids', scale: 'lids', shutL: 'lids', shutR: 'lids', squeeze: 'lids', tilt: 'lids', nod: 'head', headTilt: 'head',
  step: 'body', squash: 'body', lean: 'body', pitch: 'body', yaw: 'body', chest: 'body', world: 'body', h0: 'arms', h1: 'arms' };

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
export function puffAges(t, offset = 0) {
  const out = [];
  for (let k = Math.floor((t - offset) / BREATH) + 1; k >= 0 && t - (k * BREATH + offset) < 1.6; k--) {
    const age = t - (k * BREATH + offset + 0.7 * (hash(k * 3 + 1) - 0.5)), life = 0.65 + 0.30 * hash(k * 5 + 2);   // every 2.5 to 3.9 s, never quite regular
    if (age >= 0 && age < life) out.push({ age, id: k, life }); }
  return out;
}

// stage space -> the character's own space, undoing its lean, pitch, yaw and squash
function toLocal(THREE, p, pose) {
  const v = new THREE.Vector3(...p).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(pose.pitch, pose.yaw, -pose.lean, 'YXZ')).invert());
  const w = 1 / Math.sqrt(pose.squash); return v.set(v.x / w, v.y / pose.squash, v.z / w);
}

// The lead (or suit) at time t. opts: { seed, idle: 0..1, hat: {on, tip}, extra: {...passed through to set()} }
export function act(THREE, t, beats, opts = {}) {
  // a shock is always wound up first: 6 frames of dip, then the spring overshoots
  beats = beats.flatMap((b) => (b.pose === 'shock' && !b.noAntic ? [{ t: b.t - 0.20, pose: 'antic' }, b] : [b]));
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
  pose.eyes = [-1, 1].map((side, i) => ({ az: side * 0.36 + s.az, el: s.el, lid: clamp(s.lid, 0, 1.4) + (1.92 - clamp(s.lid, 0, 1.4)) * blink, scale: s.scale,   // a blink is the lid coming down, not the smiling arc of a wink
    shut: clamp(i ? s.shutR : s.shutL, 0, 1), squeeze: clamp(s.squeeze, 0, 1), tilt: -side * s.tilt }));
  // arms: they lag the body a little, and hang on to their own speed
  const dx = -0.5 * (s.lean - at('lean', t - 0.10)), dy = -0.45 * (s.squash - at('squash', t - 0.09)) + 0.008 * breath * idle;
  pose.hands = ['h0', 'h1'].map((k) => {
    const h = s[k], stage = [h[0] + dx, h[1] + dy, h[2]], own = new THREE.Vector3(...stage), w = clamp(s.world, 0, 1);
    return w > 0.001 ? own.lerp(toLocal(THREE, stage, pose), w) : own;
  });
  pose.mitt = now.mitt ?? REST_MITT;
  if (beats.some((b) => target(b).step)) pose.step = s.step;
  if (opts.speak) { const v = opts.speak.reduce((a, line) => { const q = speak(line, t); for (const k in q) a[k] = (a[k] ?? 0) + q[k]; return a; }, {});
    pose.nod += v.nod; pose.headTilt += v.headTilt; pose.squash *= 1 + v.squash; const shut = clamp(v.blink, 0, 1);
    pose.eyes.forEach((e) => (e.lid = e.lid + (1.92 - e.lid) * shut)); }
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

// Holding someone out to one side by both flanks, then letting go. The lead turns towards them, so one mitten is on the
// near flank and one on the far flank and the arms never cross. At `open` both mittens spread in 8 frames and the arms
// stay exactly where they were (move nothing else for at least 0.3 s). Positions are stage space, relative to the tug:
// pass the lead's position; put the suit at `suitAt` until the release, and give the lead `pose`.
export function holdOut(t, { lead = [0, 0, 0], yaw = 0.8, dist = 0.95, y = 0.62, half = 0.34, open = Infinity } = {}) {
  const k = smooth(open, open + 8 / 30, t), c = Math.cos(yaw), sn = Math.sin(yaw);
  const own = (x, z) => [x * c - z * sn, x * sn + z * c];                 // stage direction -> the lead's own space
  const at = [sn * dist, c * dist];                                       // where he is, from her
  const dir = (x, yy, z) => { const [u, w] = own(x, z); return [u, yy, w]; };
  const hands = [-1, 1].map((side) => { const [x, z] = own(at[0] + side * (half + 0.07 * k), at[1] - side * 0.04); return [x, y, z]; });
  return {
    // hold: flat against his two flanks as the camera sees them, fingers up. open: spread, palms to the camera
    pose: { yaw, hands, mitt: k > 0.25 ? ['splay', 'splay'] : ['open', 'open'],
      mittAim: [-1, 1].map((side) => ({ y: dir(side * 0.6 * k, 0.8, 0.25), z: dir(-side * (1 - 0.6 * k), 0, -0.35 + 1.35 * k) })) },
    suitAt: [lead[0] + at[0], lead[1] + y - 0.31, lead[2] + at[1]],
    open: k,
  };
}

// Shutting the empty helmet while he is held (suit pose.helmet = 'visor'). Her screen-right mitten leaves his flank,
// finds the visor's corner, draws it down (slower at the end) and goes back before the release.
// lead: her stage position; suit: his, this frame; pose: her fields so far (yaw, hands, mitt, mittAim), e.g. holdOut's.
// Returns visor (1 raised, 0 shut: give it to the suit at every t) and the fields to merge over her pose.
export const VISOR = { leave: 33.45, find: 33.62, shut: 34.10, back: 34.38 };   // the seating click belongs at `shut`
export function closeVisor(t, { lead = [0, 0, 0], suit = [0, 0, 0], pose = {}, T = VISOR } = {}) {
  const start = T.shut - 0.45, u = clamp((t - start) / 0.45, 0, 1), drawn = u * u * u * u - 4 * u * u * u + 4 * u * u;   // eases in, long soft end
  const visor = 1 - (u >= 1 ? 1 : drawn);
  const k = smooth(T.leave, T.find, t) * (1 - smooth(T.shut + 0.04, T.back, t));
  if (k <= 0 || !pose.hands) return { visor, pose: {} };
  const yaw = pose.yaw ?? 0, c = Math.cos(yaw), n = Math.sin(yaw), own = (v) => [v[0] * c - v[2] * n, v[1], v[0] * n + v[2] * c];
  const at = suit.map((v, i) => v - lead[i]), edge = own([at[0] + 0.34, at[1] + 0.62 - 0.20 * (1 - visor), at[2] + 0.22]);
  const hands = pose.hands.map((h) => [...(h.isVector3 ? h.toArray() : h)]);
  hands[1] = hands[1].map((v, i) => lerp(v, edge[i], k));
  const mitt = [...(pose.mitt ?? ['rest', 'rest'])], aim = [...(pose.mittAim ?? [null, null])];
  if (k > 0.5) { mitt[1] = 'splay'; aim[1] = { y: own([-0.93, 0.25, 0.12]), z: own([0, -0.2, -1]) }; }
  return { visor, pose: { hands, mitt, mittAim: aim } };
}

// ---- speech without lips. Times are seconds in the film; [time, stress] per syllable (1 = stressed). Timings only, no words:
// they are estimated inside each line's window in the voice score and must be replaced by the recorded take's onsets.
export const LINES = {
  11: { t0: 29.45, t1: 30.00, syl: [[29.47, 0], [29.74, 1]] },
  12: { t0: 30.30, t1: 31.00, syl: [[30.32, 0], [30.50, 1], [30.86, 1]] },
};
// Head accents that start 0.10 s before the syllable and peak on it, a breath in before the line, a blink at the phrase end.
export function speak(line, t) {
  const L = typeof line === 'object' ? line : LINES[line], out = { nod: 0, headTilt: 0, squash: 0, blink: 0 };
  if (!L) return out;
  L.syl.forEach(([at, stress], i) => {
    const k = t < at - 0.10 ? 0 : t < at ? smooth(at - 0.10, at, t) : Math.exp(-(t - at) / 0.13) * (1 + 0.2 * Math.sin((t - at) * 22));
    out.nod += k * (stress ? 0.060 : 0.022); out.headTilt += k * (stress ? 0.020 : 0.006) * (i % 2 ? -1 : 1); out.squash -= k * (stress ? 0.012 : 0.004); });
  out.squash += 0.022 * smooth(L.t0 - 0.45, L.t0 - 0.08, t) * (1 - smooth(L.t0, L.t1, t));   // the breath, let out over the line
  out.blink = smooth(L.t1 + 0.04, L.t1 + 0.10, t) * (1 - smooth(L.t1 + 0.13, L.t1 + 0.26, t));
  return out;
}

// ---- the breath: soft, lit, swirling vapour from the spout
// kinds: 'breath' (idle), 'sigh' (long, slow, sinks then lifts), 'laugh' (three quick coughs), 'held' (one small shaky wisp)
const KIND = {
  breath: { n: 4, gap: 0.045, reach: 0.20, drag: 5.0, size: [0.022, 0.085], rise: 0.10, alpha: 0.62 },
  sigh: { n: 8, gap: 0.070, reach: 0.30, drag: 2.6, size: [0.026, 0.085], rise: 0.06, alpha: 0.55 },
  laugh: { n: 6, gap: 0.0, reach: 0.17, drag: 8.0, size: [0.022, 0.060], rise: 0.14, alpha: 0.66 },
  held: { n: 2, gap: 0.12, reach: 0.07, drag: 3.0, size: [0.016, 0.040], rise: 0.04, alpha: 0.45 },
};
export function makePuffs(THREE, n = 4) {
  const group = new THREE.Group(), geo = new THREE.PlaneGeometry(2, 2);
  const make = () => {
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
      uniforms: { uSize: { value: 0.05 }, uSeed: { value: 0 }, uAge: { value: 0 }, uAlpha: { value: 0 }, uWarm: { value: new THREE.Vector2(0.9, -0.45) } },
      vertexShader: 'uniform float uSize; varying vec2 p; void main(){ p = position.xy; vec4 mv = modelViewMatrix*vec4(0.0,0.0,0.0,1.0); mv.xy += position.xy*uSize; gl_Position = projectionMatrix*mv; }',
      fragmentShader: `uniform float uSeed, uAge, uAlpha; uniform vec2 uWarm; varying vec2 p;
        float h(vec2 q){ return fract(sin(dot(q, vec2(127.1,311.7)))*43758.5453); }
        float nz(vec2 q){ vec2 i = floor(q), f = fract(q); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        float fbm(vec2 q){ return 0.68*nz(q) + 0.32*nz(q*2.0+7.3); }
        float dens(vec2 v){ float r = length(v), tw = uSeed + uAge*2.2 + 1.5*(1.0-r);       // it curls: the twist is stronger inside
          vec2 q = mat2(cos(tw), sin(tw), -sin(tw), cos(tw))*v;
          vec2 w = vec2(fbm(q*1.2 + uSeed), fbm(q*1.2 + uSeed + 19.0)) - 0.5;
          float body = 1.0 - smoothstep(0.05, 1.0, length(v + w*0.65));
          return body*(0.35 + 0.65*smoothstep(0.15, 0.85, fbm(q*1.9 + w*1.5 + uAge*0.8))); }
        void main(){ float d = dens(p); if (d < 0.004) discard;
          float warm = clamp((d - dens(p + uWarm*0.22))*2.2 + 0.25*dot(p, uWarm) + 0.15, 0.0, 1.0);
          float top = clamp((d - dens(p + vec2(-0.1, 0.2)))*2.0 + 0.3, 0.0, 1.0);
          vec3 c = vec3(0.24, 0.28, 0.44) + vec3(0.34, 0.38, 0.50)*top + vec3(0.55, 0.30, 0.15)*warm;
          gl_FragColor = vec4(c, clamp(d*1.25, 0.0, 1.0)*uAlpha); }` }));
    m.frustumCulled = false; m.visible = false; group.add(m); return m; };
  const puffs = Array.from({ length: n }, () => Array.from({ length: 8 }, make));
  // tip, dir: where the spout ends and points, in the space of `group`; ages: from puffAges(), each may carry `kind`
  const set = (tip, dir, ages, size = 1) => {
    const side = new THREE.Vector3(-dir.y, dir.x, 0).normalize();
    puffs.forEach((cluster, i) => cluster.forEach((m, j) => {
      const a = ages[i], K = KIND[a?.kind ?? 'breath'], laugh = a?.kind === 'laugh';
      const id = a?.id ?? 0, r = (k) => hash(id * 17 + j * 5 + k) - 0.5, delay = !a ? 0 : laugh ? Math.floor(j / 2) * 0.13 : j * K.gap, age = a ? a.age - delay : -1;
      const life = (a?.life ?? 0.8) * (a?.kind === 'sigh' ? 1.5 : laugh ? 0.55 : 1);
      m.visible = !!a && j < K.n && age > 0 && age < life; if (!m.visible) return;
      const u = age / life, go = 1 - Math.exp(-age * K.drag), curl = Math.sin(age * 6.0 + j * 1.7 + id) * 0.035 * go;
      m.position.copy(tip).addScaledVector(dir, (0.012 + K.reach * go * (1 - 0.06 * j)) * size).addScaledVector(side, (curl + r(1) * 0.05 * go) * size);
      m.position.y += (K.rise * age * age + r(2) * 0.05 * go - (a.kind === 'sigh' ? 0.05 * Math.sin(Math.PI * Math.min(u * 1.6, 1)) : 0) + (a.kind === 'held' ? 0.008 * Math.sin(age * 38) : 0)) * size;
      m.position.z += r(3) * 0.07 * go * size;
      const U = m.material.uniforms; U.uSize.value = (K.size[0] + (K.size[1] - K.size[0]) * go + 0.035 * age) * (1 + 0.3 * r(4)) * size;
      U.uSeed.value = (id * 7 + j) % 31 * 0.83; U.uAge.value = age * (r(0) < 0 ? -1 : 1); U.uAlpha.value = K.alpha * smooth(0, 0.05, age) * Math.pow(1 - smooth(0.25, 1.0, u), 1.3);
    }));
  };
  return { group, set };
}

// ---- a careful touch: the hand comes off the other's chest, cups the hat from the near side, turns it upright, rests, then
// slides down to the cheek and stays. me/you: stage positions; hat: the hat's base in stage space; T: key times in seconds.
export const TOUCH = { off: 29.4, front: 29.75, rise: 30.0, cup: 30.25, turn: 30.38, turned: 30.82, leave: 31.0, down: 31.5 };
const ease = (a, b, t) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
function path(keys, t) {   // smooth through keyframes [time, [x,y,z]]
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) { const [a, p] = keys[i], [b, q] = keys[i + 1];
    if (t <= b) { const k = ease(a, b, t) * 0.65 + 0.35 * clamp((t - a) / (b - a), 0, 1); return p.map((v, j) => v + (q[j] - v) * k); } }
  return keys[keys.length - 1][1];
}
export function hatTouch(THREE, t, pose, { me, you, hat, shoulder = [0.305, 0.569], T = TOUCH }) {
  const at = (o, x, y, z) => [o[0] + x, o[1] + y, o[2] + z], across = at(you, 0.185, 0.21, 0.11);
  const wrist = path([[T.off, across], [T.front, at(you, -0.47, 0.22, 0.40)], [T.rise, at(you, -0.52, 0.66, 0.22)], [T.cup, at(hat, -0.235, -0.050, 0.04)], [T.turn, at(hat, -0.235, -0.050, 0.04)],
    [T.turned, at(hat, -0.210, -0.030, 0.06)], [T.leave, at(hat, -0.210, -0.030, 0.06)], [T.leave + 0.22, at(you, -0.50, 0.52, 0.22)], [T.down, at(you, -0.305, 0.235, 0.15)]], t);
  const Y = path([[T.off, [0.9, 0.0, -0.45]], [T.front, [0.15, 0.98, -0.1]], [T.rise, [0.25, 0.96, -0.1]], [T.cup, [0.72, 0.69, -0.10]], [T.turn, [0.72, 0.69, -0.10]], [T.turned, [0.46, 0.89, -0.05]], [T.leave, [0.46, 0.89, -0.05]], [T.down, [0.50, 0.86, -0.05]]], t);
  const Z = path([[T.off, [0, -1, 0]], [T.front, [0.5, -0.4, -0.7]], [T.rise, [0.9, -0.4, -0.2]], [T.cup, [0.85, -0.5, -0.15]], [T.turned, [0.95, -0.2, 0.25]], [T.leave, [0.95, -0.2, 0.25]], [T.down, [0.9, -0.3, -0.3]]], t);
  // the hose: one soft downward curve from her shoulder to the wrist
  const sh = new THREE.Vector3(shoulder[0], shoulder[1], 0).multiply(new THREE.Vector3(1 / Math.sqrt(pose.squash), pose.squash, 1 / Math.sqrt(pose.squash)))
    .applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(pose.pitch, pose.yaw, -pose.lean, 'YXZ'))).add(new THREE.Vector3(...me));
  const sag = [(sh.x + wrist[0]) / 2 - 0.05, Math.min(sh.y, wrist[1]) - 0.11, Math.max(sh.z, wrist[2]) + 0.17];
  const k = ease(T.off, T.front + 0.15, t), via = [across[0] - 0.225, across[1] + 0.035, across[2] + 0.225].map((v, j) => v + (sag[j] - v) * k);
  const local = (p) => toLocal(THREE, [p[0] - me[0], p[1] - me[1], p[2] - me[2]], pose);
  pose.hands = [pose.hands[0], local(wrist)]; pose.via = [null, local(via)];
  pose.mitt = ['rest', t < T.off + 0.15 ? 'flat' : t < T.rise ? 'rest' : 'cup']; pose.mittAim = [null, { y: Y, z: Z }];
  pose.avoid = k < 0.6 ? [{ x: you[0] - me[0], y: you[1] + 0.18, z: you[2], r: 0.19 }, { x: you[0] - me[0], y: you[1] + 0.56, z: you[2], r: 0.265 }].map((o) => { const v = local([o.x + me[0], o.y + me[1], o.z + me[2]]); return { x: v.x, y: v.y, z: v.z, r: o.r }; }) : [];
  return pose;
}
