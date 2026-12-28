/* Anime-grade effects kit for the offline three.js renderer. Everything is a pure function of time (any order).
   Part 1: maths, timeline (time remap, impact frames, hit stop, camera kick), trajectories. No THREE: node can import it.
   Part 2: builders that take THREE: streaks (speed lines, gathering, wind, lightning, smear), glow (aura and charge), puffs
   (smoke and fire), shock ring with refraction, beam, pre-cut planet break-up with emissive crack growth, rocks.
   Every effect takes an `amount` (0 hides it). */

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, u) => a + (b - a) * u;
export const sstep = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
export const window01 = (t, a, b, inD = 0.1, outD = 0.1) => sstep(a, a + inD, t) * (1 - sstep(b - outD, b, t));
export const v = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]), norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)],
  rot: (p, axis, ang) => { const k = axis, c = Math.cos(ang), s = Math.sin(ang), d = k[0] * p[0] + k[1] * p[1] + k[2] * p[2], x = v.cross(k, p); return [0, 1, 2].map((i) => p[i] * c + x[i] * s + k[i] * d * (1 - c)); },
};
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const onSphere = (r) => { const z = r() * 2 - 1, a = r() * 6.28318, s = Math.sqrt(1 - z * z); return [s * Math.cos(a), z, s * Math.sin(a)]; };

/* ------------------------------------------------------------------ timeline */
export const F = 1 / 60;
export const T = { end: 8, slow: 1.6, contact: 2.6, stopFrom: 2.6 + 2 * F, stopTo: 2.6 + 12 * F, release: 3.6, wide: 5.2, close: 6.6, pebble: 7.45 };
export const CUTS = [0, T.contact, T.contact + F, T.stopFrom, T.stopTo, T.release, T.wide, T.close, T.end + 1];
export const segmentOf = (t) => { let i = 0; while (t >= CUTS[i + 1] - 1e-6) i++; return i; };
/* 0 = normal picture, 1 = ink on light, 2 = light on ink. Two frames at 60 Hz. */
export const impactAt = (t) => (t >= T.contact - 1e-6 && t < T.contact + F - 1e-6 ? 1 : t >= T.contact + F - 1e-6 && t < T.stopFrom - 1e-6 ? 2 : 0);
export const hitStopAt = (t) => t >= T.stopFrom - 1e-6 && t < T.stopTo - 1e-6;
/* The world's clock for drifting things: slows towards a near stop in the held breath, stops through contact and hit stop. */
export function worldTime(t) {
  if (t < T.slow) return t;
  const slowEnd = T.slow + 0.7;                       // speed falls from 1 to 0.06 over 0.7 s
  const run = (x) => { const u = clamp((x - T.slow) / 0.7); return T.slow + 0.7 * (u - 0.94 * u * u / 2) + Math.max(0, x - slowEnd) * 0.06; };
  if (t < T.contact) return run(t);
  const c = run(T.contact);
  if (t < T.stopTo) return c;
  if (t < T.release) return c + (t - T.stopTo) * 0.08;
  const c2 = c + (T.release - T.stopTo) * 0.08, s = t - T.release;
  return c2 + s - 0.18 * (1 - Math.exp(-s / 0.18));    // eases back to full speed
}
/* Camera kick: decaying two-frequency shake. Returns a screen offset in fractions of frame height. */
export function kickAt(t, at, amp = 0.02, tau = 0.16) {
  const s = t - at; if (s < 0 || s > tau * 6) return [0, 0];
  const e = amp * Math.exp(-s / tau);
  return [e * Math.sin(s * 113 + 1.3) * Math.cos(s * 31), e * Math.sin(s * 97) ];
}
/* The release kick: one hard shove away from the contact point (screen up), then damped swings over 18 frames. 40 px of 1920. */
export const shoveAt = (t, at, px = 40) => { const s = t - at; if (s < 0 || s > 0.3) return 0; return (px / 1920) * Math.cos(s * 2 * Math.PI * 9) * Math.exp(-s / 0.1) * (1 - sstep(0.22, 0.3, s)); };
export const trembleAt = (t) => { if (!hitStopAt(t)) return [0, 0]; const k = Math.floor((t - T.stopFrom) * 60 + 0.01); return [(k % 2 ? 1 : -1) * 1.5 / 1920, (k % 3 - 1) * 1.0 / 1920]; };

/* ------------------------------------------------------------------ world: contact point at the origin, body to be broken along AXIS */
export const R = 22;
export const AXIS = v.norm([-0.12, 0.75, -0.66]);     // from the contact point to the big body's centre
export const gapAt = (t) => {                          // distance from the fingertip to the body's surface
  if (t >= T.contact) return 0.02;
  if (t < T.slow) return lerp(12, 4.5, t / T.slow);
  const u = (t - T.slow) / (T.contact - T.slow); return 4.5 * Math.pow(1 - u, 2.1) + 0.02;
};
export const centreAt = (t) => v.mul(AXIS, R + gapAt(t));
export const ROLL_AXIS = v.norm([1, 0.25, 0.35]);
export const rollAt = (t) => 0.16 * Math.min(worldTime(t), worldTime(T.contact)) - 0.3;

/* Pre-cut pieces of the big body: seed directions in the body's own frame, with a weight that varies their size. */
export const NSEEDS = 46;
export const SEEDS = (() => {
  const r = rng(11), out = [];
  for (let i = 0; i < NSEEDS; i++) {
    const y = 1 - 2 * (i + 0.5) / NSEEDS, s = Math.sqrt(1 - y * y), a = i * 2.39996;
    const p = v.norm([s * Math.cos(a) + (r() - 0.5) * 0.35, y + (r() - 0.5) * 0.3, s * Math.sin(a) + (r() - 0.5) * 0.35]);
    out.push([p[0], p[1], p[2], (r() - 0.5) * 0.2]);
  }
  return out;
})();
/* The same jagged warp in JS (cutting) and GLSL (glowing cracks). */
const tri = (x) => { const u = x / 6.2831853; return 1 - 4 * Math.abs(u - Math.floor(u) - 0.5); };
export const warp = (p) => [
  p[0] + 0.065 * tri(p[1] * 7.1 + p[2] * 4.3) + 0.030 * tri(p[2] * 19 + p[1] * 13) + 0.012 * tri(p[1] * 47 + p[2] * 31),
  p[1] + 0.065 * tri(p[2] * 8.3 + p[0] * 5.9) + 0.030 * tri(p[0] * 17 + p[2] * 15) + 0.012 * tri(p[2] * 43 + p[0] * 37),
  p[2] + 0.065 * tri(p[0] * 6.7 + p[1] * 8.9) + 0.030 * tri(p[1] * 18 + p[0] * 14) + 0.012 * tri(p[0] * 41 + p[1] * 33)];
export const seedDist = (q, i) => { const s = SEEDS[i]; return Math.hypot(q[0] - s[0], q[1] - s[1], q[2] - s[2]) - s[3]; };
export const cellOf = (p) => { const q = warp(p); let best = 0, bd = 1e9; for (let i = 0; i < NSEEDS; i++) { const s = SEEDS[i], d = Math.hypot(q[0] - s[0], q[1] - s[1], q[2] - s[2]) - s[3]; if (d < bd) { bd = d; best = i; } } return best; };

/* Where piece i is at time t: a world offset from its place on the intact body, and a tumble. Far side first, and every
   velocity has a part along AXIS, so nothing comes back towards the contact point. */
const FAR_POS = [37, -19, 89];                         // where the release camera ends up
export const TUNNEL = v.norm(v.sub(v.mul(AXIS, R), FAR_POS));
export const pieceKind = (() => { const out = []; return (i) => {
  if (out[i]) return out[i];
  const s0 = SEEDS[i], dir = v.rot(v.norm([s0[0], s0[1], s0[2]]), ROLL_AXIS, rollAt(T.contact)), along = v.dot(dir, TUNNEL), lat = v.sub(dir, v.mul(TUNNEL, along)), off = v.len(lat);
  const upT = v.norm(v.sub([0.35, 1, 0], v.mul(TUNNEL, v.dot([0.35, 1, 0], TUNNEL)))), rag = 0.47 + 0.16 * Math.sin(i * 2.7) + 0.07 * Math.sin(i * 7.3);   // a torn hole, not a round one
  return (out[i] = { dir, along, lat: off > 1e-4 ? v.norm(lat) : [1, 0, 0], off, kind: off < rag ? 'plug' : along > 0.05 || v.dot(dir, upT) > 0.62 ? 'far' : 'near' });
}; })();
export function pieceState(i, t) {
  const p = pieceKind(i), r = rng(500 + i), axis = onSphere(r), a = r(), b = r();
  const start = T.release + (p.kind === 'near' ? 0.17 + 0.08 * a : p.along > 0 ? 0.09 + 0.03 * a : 0.11 + 0.03 * a);
  const s = t - start, spin = (p.kind === 'near' ? 0.05 + 0.1 * b : 0.6 + 1.4 * b) * (a < 0.5 ? -1 : 1);
  if (s <= 0) return { off: [0, 0, 0], axis, angle: 0, dir: p.dir, start, scale: 1 };
  let off, scale = 1, angle;
  if (p.kind === 'near') {                              // heavy: gathers speed slowly, never crosses more than a few percent of the frame a second
    const se = s - 0.3 * (1 - Math.exp(-s / 0.3)), d = (5.5 + 3 * Math.max(0, 1 - p.off)) * 2.6 * (1 - Math.exp(-se / 2.6));
    let way = v.add(p.lat, v.mul(AXIS, 0.2)); const back = v.dot(way, AXIS); if (back < 0.05) way = v.add(way, v.mul(AXIS, 0.05 - back));
    off = v.mul(way, d); angle = spin * se;
  } else {                                              // blown through and out: very fast, then a long ease-out
    const way = p.kind === 'plug' ? v.norm(v.add(v.add(TUNNEL, v.mul(p.lat, 0.45 * p.off + 0.12)), [0, 0.34 + 0.2 * b, 0]))
      : v.norm(v.add(v.add(v.mul(p.lat, 0.65), [0, 0.8, 0]), v.mul(TUNNEL, 0.45)));
    const reach = 62 + 30 * a, d = reach * (1 - Math.exp(-4.2 * (s - 0.03 * (1 - Math.exp(-s / 0.03))))) + 3.5 * s;
    off = v.mul(way, d); angle = spin * (1 - Math.exp(-2 * s)) + 0.25 * spin * s; scale = 1 - 0.35 * sstep(0, 0.5, s);
  }
  return { off, axis, angle, dir: p.dir, start, scale };
}

/* World position of a point of piece i: body direction `dir` at radius `rad` (1 = surface), at time t. */
export function piecePoint(i, dir, rad, t) {
  const c0 = centreAt(t), roll = rollAt(t), s = pieceState(i, t), m = v.norm([SEEDS[i][0], SEEDS[i][1], SEEDS[i][2]]);
  const mid = v.add(c0, v.mul(v.rot(m, ROLL_AXIS, roll), 0.85 * R)), p = v.add(c0, v.mul(v.rot(dir, ROLL_AXIS, roll), R * rad));
  return v.add(v.add(mid, v.rot(v.mul(v.sub(p, mid), s.scale), v.norm(s.axis), s.angle)), s.off);
}

/* The "stop": a body moving at full speed loses all of it within two frames; its surface rings once; dust carries on and
   then settles into total stillness. */
export const stopClock = (t, at) => { if (t <= at) return t; const u = Math.min(1, (t - at) / (2 * F)); return at + 2 * F * (u - u * u / 2); };
export const dustClock = (t, at, tau = 0.45) => (t <= at ? t : at + tau * (1 - Math.exp(-(t - at) / tau)));

/* Blocks and pebbles thrown off the body at the release. Small ones are fast, big ones slow. */
export const NROCKS = 700;
const rockDef = (() => {
  const r = rng(77), out = [];
  for (let i = 0; i < NROCKS; i++) {
    const big = i < 110, dir = onSphere(r);
    out.push({ big, dir, depth: 0.55 + 0.5 * r(), size: big ? 0.35 + 0.9 * r() * r() : 0.07 + 0.16 * r(),
      speed: big ? 3 + 6 * r() : 34 + 26 * r(), delay: 0.45 * r(), spin: onSphere(r), w: (big ? 0.6 : 5) * (0.4 + r()) });
  }
  return out;
})();
export function rockState(i, t) {
  const d = rockDef[i], dir = v.rot(d.dir, ROLL_AXIS, rollAt(T.contact)), far = v.dot(dir, AXIS);
  const start = T.release + 0.04 + 0.30 * (1 - far) / 2 + d.delay * 0.4, s = t - start;
  const p0 = v.add(centreAt(T.contact), v.mul(dir, R * d.depth));
  if (s <= 0) return { pos: p0, size: 0, spin: d.spin, angle: 0, big: d.big };
  const lat = v.sub(dir, v.mul(AXIS, far)), vel = v.norm(v.add(lat, v.mul(AXIS, 0.4 + 0.6 * Math.max(0, far))));
  const k = d.big ? 0.5 : 0.35, dist = d.speed * (1 - Math.exp(-k * s)) / k;
  return { pos: v.add(p0, v.mul(vel, dist)), size: d.size * sstep(0, 0.08, s), spin: d.spin, angle: d.w * s, big: d.big };
}

/* ------------------------------------------------------------------ camera (pure; also used by the node test) */
export const CONTACT_SCREEN = [0, -0.36];              // the contact point's place on screen, in normalised device units
function aim(pos, point, screen, fov) {                // look so that `point` lands at `screen` (no roll)
  const th = Math.tan(fov * Math.PI / 360), d = v.norm(v.sub(point, pos));
  const yaw = Math.atan2(d[0], -d[2]) - Math.atan(screen[0] * th * 9 / 16), pitch = Math.asin(d[1]) - Math.atan(screen[1] * th);
  const f = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  return { pos, target: v.add(pos, f), fov };
}
export const HOLD = 16 * F, PULL = 40 * F;
const NEAR_POS = [2.0, -2.5, 9.6];
export function cameraAt(t) {
  if (t < T.release) {                                  // near: behind and below the figure
    const a = sstep(0, T.slow, t), b = sstep(T.slow, T.contact, t);
    const pos = v.lerp(v.lerp([4.2, -3.9, 15.5], [3.2, -3.6, 13.8], a), NEAR_POS, b);
    return aim(pos, [0, 0, 0], CONTACT_SCREEN, lerp(62, 57, b));
  }
  if (t < T.wide) {                                     // release: hold while the hole opens, then pull back to take in the blow-out
    const x = clamp((t - T.release - HOLD) / PULL), u = 1 - Math.pow(1 - x, 2.2) - 0.35 * (1 - x) * Math.pow(1 - x, 2) * x * 3;
    const k = clamp(u), dist = Math.exp(lerp(Math.log(v.len(NEAR_POS)), Math.log(v.len(FAR_POS)), k)) * (1 + 0.06 * sstep(T.release + HOLD + PULL, T.wide, t));
    return aim(v.mul(v.norm(v.lerp(v.norm(NEAR_POS), v.norm(FAR_POS), sstep(0, 1, k))), dist), [0, 0, 0], CONTACT_SCREEN, lerp(57, 66, k));
  }
  if (t < T.close) {                                    // wide: the figure in front, space beyond
    const u = (t - T.wide) / (T.close - T.wide);
    return aim(v.lerp([30, -20, 145], [32, -21, 158], u), [0, 0, 0], CONTACT_SCREEN, 60);
  }
  const u = sstep(T.close, T.end, t);                   // close: over the shoulder, drifting round
  return aim(v.lerp([4.9, -1.0, 10.6], [3.5, -0.7, 9.2], u), [0.7, -0.95, 0.7], [-0.04, -0.2], 33);
}
export function project(p, cam, aspect = 9 / 16) {
  const f = v.norm(v.sub(cam.target, cam.pos)), r = v.norm(v.cross(f, [0, 1, 0])), u = v.cross(r, f), d = v.sub(p, cam.pos), z = v.dot(d, f), th = Math.tan(cam.fov * Math.PI / 360);
  return { x: v.dot(d, r) / (z * th * aspect), y: v.dot(d, u) / (z * th), z };
}

/* ------------------------------------------------------------------ GLSL shared by the builders */
export const GLSL_NOISE = `precision highp sampler3D; uniform sampler3D uNoise;
float nz(vec3 p){ return texture(uNoise, p/32.0).r; }
float fbm(vec3 p){ return 0.55*nz(p) + 0.3*nz(p*2.13+7.0) + 0.15*nz(p*4.7+3.0); }`;
export const GLSL_CELLS = `uniform vec4 uSeeds[${NSEEDS}];
vec3 tri(vec3 x){ return 1.0-4.0*abs(fract(x/6.2831853)-0.5); }
vec3 warp(vec3 p){ return p + 0.065*tri(p.yzx*vec3(7.1,8.3,6.7)+p.zxy*vec3(4.3,5.9,8.9)) + 0.030*tri(p.zxy*vec3(19.,17.,18.)+p.yzx*vec3(13.,15.,14.)) + 0.012*tri(p.yzx*vec3(47.,43.,41.)+p.zxy*vec3(31.,37.,33.)); }
float cellEdge(vec3 p){ vec3 q = warp(p); float a=9.0, b=9.0; for(int i=0;i<${NSEEDS};i++){ float d = distance(q,uSeeds[i].xyz)-uSeeds[i].w; if(d<a){ b=a; a=d; } else if(d<b) b=d; } return b-a; }`;

export function noiseTexture(THREE, n = 32) {
  const r = rng(3), data = new Uint8Array(n * n * n); for (let i = 0; i < data.length; i++) data[i] = (r() * 256) | 0;
  const t = new THREE.Data3DTexture(data, n, n, n); t.format = THREE.RedFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

/* ------------------------------------------------------------------ streaks: screen-facing tapered segments in 3D */
export function makeStreaks(THREE, max, { additive = true, depthTest = true } = {}) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const attr = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
  const A = attr(3), B = attr(3), W = attr(2), C = attr(4);
  g.setAttribute('aA', A); g.setAttribute('aB', B); g.setAttribute('aW', W); g.setAttribute('aC', C);
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide,
    uniforms: { uAspect: { value: 9 / 16 } },
    vertexShader: `attribute vec3 aA,aB; attribute vec2 aW; attribute vec4 aC; uniform float uAspect; varying vec4 vC; varying vec2 vQ;
      void main(){ vec4 a = projectionMatrix*viewMatrix*vec4(aA,1.0), b = projectionMatrix*viewMatrix*vec4(aB,1.0); vC=aC; vQ=position.xy;
        if(a.w<0.3||b.w<0.3){ gl_Position=vec4(2.,2.,2.,1.); return; }
        vec2 d = (b.xy/b.w - a.xy/a.w)*vec2(uAspect,1.0); float l=length(d); d = l>1e-5 ? d/l : vec2(0.,1.);
        vec2 n = vec2(-d.y,d.x); float w = mix(aW.x,aW.y,position.x);
        vec4 p = mix(a,b,position.x); p.xy += (n*position.y + d*(position.x*2.0-1.0)*0.8)*w/vec2(uAspect,1.0)*p.w; gl_Position=p; }`,
    fragmentShader: `varying vec4 vC; varying vec2 vQ; void main(){ float k = 1.0 - abs(vQ.y); float ends = smoothstep(0.0,0.12,vQ.x)*smoothstep(1.0,0.8,vQ.x);
        float a = smoothstep(0.0,0.55,k)*ends*vC.a; gl_FragColor = vec4(vC.rgb*(1.0+2.0*smoothstep(0.6,1.0,k)*${additive ? '1.0' : '0.0'}), a); }` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 6; let n = 0;
  return { mesh, begin() { n = 0; },
    /* widths are half-widths in NDC height units (1/960 of frame height = 0.002) */
    add(a, b, w0, w1, rgb, alpha) { if (n >= max || alpha <= 0.002) return; A.setXYZ(n, ...a); B.setXYZ(n, ...b); W.setXY(n, w0, w1); C.setXYZW(n, rgb[0], rgb[1], rgb[2], alpha); n++; },
    end() { g.instanceCount = n; for (const a of [A, B, W, C]) a.needsUpdate = true; mesh.visible = n > 0; } };
}

/* Lightning: midpoint displacement, redrawn every two frames (seed from time), into a streak batch: wide dim glow + thin core. */
export function lightning(streaks, a, b, t, { seed = 1, width = 0.004, amount = 1, levels = 5, spread = 0.18, rgb = [1, 0.75, 0.35] } = {}) {
  if (amount <= 0) return;
  const r = rng(seed * 977 + Math.floor(t * 30 + 1e-3) * 131); let pts = [a, b], off = v.len(v.sub(b, a)) * spread;
  for (let l = 0; l < levels; l++) { const next = [pts[0]]; for (let i = 1; i < pts.length; i++) { const m = v.lerp(pts[i - 1], pts[i], 0.5); next.push(v.add(m, v.mul(onSphere(r), off * r())), pts[i]); } pts = next; off *= 0.52; }
  for (let i = 1; i < pts.length; i++) {
    streaks.add(pts[i - 1], pts[i], width * 4, width * 4, rgb, 0.10 * amount);
    streaks.add(pts[i - 1], pts[i], width, width, [2.6 * rgb[0], 2.6 * rgb[1], 2.6 * rgb[2]], 0.85 * amount);
  }
}

/* ------------------------------------------------------------------ aura and charge: a hot core, soft halo and four thin rays */
export function makeGlow(THREE, { rgb = [1, 0.72, 0.3], depthTest = false } = {}) {
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest, blending: THREE.AdditiveBlending,
    uniforms: { uPos: { value: new THREE.Vector3() }, uSize: { value: 1 }, uCol: { value: new THREE.Vector3(...rgb) }, uCore: { value: 1 }, uHalo: { value: 1 }, uRays: { value: 0 }, uAng: { value: 0 } },
    vertexShader: `uniform vec3 uPos; uniform float uSize; varying vec2 q; void main(){ q=position.xy; vec4 p = viewMatrix*vec4(uPos,1.0); p.xy += position.xy*uSize; gl_Position = projectionMatrix*p; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uCore,uHalo,uRays,uAng; varying vec2 q;
      void main(){ float r=length(q); if(r>1.0) discard; float c=cos(uAng), s=sin(uAng); vec2 p = mat2(c,-s,s,c)*q;
        float core = exp(-r*r*380.0)*uCore*5.0; float halo = (exp(-r*7.0)*0.55 + exp(-r*r*30.0)*0.5)*uHalo*(1.0-r);
        float ray = (exp(-abs(p.x)*90.0)*exp(-abs(p.y)*4.0) + exp(-abs(p.y)*90.0)*exp(-abs(p.x)*4.0))*uRays*(1.0-r);
        gl_FragColor = vec4(uCol*(halo+ray) + mix(uCol,vec3(1.0,0.97,0.9),0.7)*core, 1.0); }` });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); mesh.frustumCulled = false; mesh.renderOrder = 8;
  const u = mat.uniforms;
  return { mesh, set({ pos, size = 1, amount = 1, core = 1, halo = 1, rays = 0, angle = 0 }) { mesh.visible = amount > 0.003; if (pos) u.uPos.value.set(...pos); u.uSize.value = size; u.uCore.value = core * amount; u.uHalo.value = halo * amount; u.uRays.value = rays * amount; u.uAng.value = angle; } };
}

/* ------------------------------------------------------------------ smoke and fire: billows made of overlapping balls (crisp
   silhouette, layered), each ball lit and shadowed like a solid, with a burning core on the side facing the blast. */
export function makePuffs(THREE, max, noise) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const attr = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
  const P = attr(4), D = attr(4), E = attr(3); g.setAttribute('aP', P); g.setAttribute('aD', D); g.setAttribute('aE', E);
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uNoise: { value: noise }, uImpact: { value: 0 } },
    vertexShader: `attribute vec4 aP,aD; attribute vec3 aE; varying vec2 q; varying vec4 vD; varying vec3 vE; void main(){ q=position.xy; vD=aD; vE=aE; vec4 p=viewMatrix*vec4(aP.xyz,1.0); p.xy+=position.xy*aP.w; gl_Position=projectionMatrix*p; }`,
    fragmentShader: GLSL_NOISE + `uniform float uImpact; varying vec2 q; varying vec4 vD; varying vec3 vE;   // heat, alpha, seed, age | toward the blast (x,y), dust tint
      void main(){ if(uImpact>0.5) discard;
        vec3 o = vec3(q*2.2, vD.z*31.0 + vD.w*0.5); vec2 w = q + (vec2(fbm(o), fbm(o+11.0))-0.5)*0.62 + (vec2(fbm(o*2.7), fbm(o*2.7+5.0))-0.5)*0.22;
        float dens = 0.0; vec3 N = vec3(0.0);
        for(int k=0;k<5;k++){ float fk=float(k); float h1=fract(sin(vD.z*91.7+fk*12.9)*43758.5), h2=fract(sin(vD.z*47.3+fk*78.2)*24634.6);
          float an = fk*1.571 + h1*1.4; vec2 c = k==0 ? vec2(0.0) : vec2(cos(an),sin(an))*(0.24+0.22*h2); float r = k==0 ? 0.70 : 0.34+0.24*h1;
          vec2 d = w-c; float zz = 1.0-dot(d,d)/(r*r); if(zz>0.0){ float g = zz*zz; N += g*vec3(d/r, sqrt(zz)); dens += g; } }   // smoothly joined lobes
        if(dens<0.002) discard;
        N = normalize(N/dens + (vec3(fbm(o*2.6+vec3(0.7,0,0)), fbm(o*2.6+vec3(0,0.7,0)), 0.5) - vec3(fbm(o*2.6), fbm(o*2.6), 0.5))*1.1);
        float n = fbm(o*3.1+5.0);
        vec3 L = normalize(vec3(-0.80,0.42,0.42)); float lit = smoothstep(-0.35,0.85,dot(N,L));
        vec3 dark = mix(vec3(0.006,0.008,0.017), vec3(0.018,0.017,0.022), vE.z), hi = mix(vec3(0.21,0.145,0.105), vec3(0.34,0.27,0.20), vE.z);
        vec3 col = mix(dark, hi, lit*lit) * (0.88+0.24*n);
        col += vec3(0.035,0.08,0.22)*pow(1.0-clamp(N.z,0.0,1.0),2.0)*smoothstep(-0.2,0.6,N.x);
        vec2 tb = vE.xy; float facing = clamp(dot(N.xy,tb)*0.8+0.25, 0.0, 1.0);
        float core = smoothstep(0.85,0.05,length(w-tb*0.22))*smoothstep(0.1,1.0,dens) + (n-0.5)*0.5;
        col += vec3(0.9,0.22,0.02)*vD.x*facing*facing*0.6;
        col += (vec3(0.95,0.28,0.03)*smoothstep(0.3,0.95,core) + vec3(0.8,0.45,0.12)*smoothstep(0.75,1.15,core))*vD.x;
        float a = smoothstep(0.02,1.25,dens + (n-0.5)*0.9)*vD.y*(1.0-smoothstep(0.82,1.0,max(abs(q.x),abs(q.y))));
        gl_FragColor = vec4(col, a); }` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 4; let list = [];
  return { mesh, begin() { list = []; }, add(pos, size, heat, alpha, seed, age = 0, toward = [0, -1], tint = 0) { if (alpha > 0.004 && size > 0.001 && list.length < max) list.push([pos, size, heat, alpha, seed, age, toward, tint]); },
    end(camPos) { list.sort((a, b) => v.len(v.sub(b[0], camPos)) - v.len(v.sub(a[0], camPos)));
      list.forEach((e, i) => { P.setXYZW(i, ...e[0], e[1]); D.setXYZW(i, e[2], e[3], e[4], e[5]); E.setXYZ(i, e[6][0], e[6][1], e[7]); }); g.instanceCount = list.length; P.needsUpdate = D.needsUpdate = E.needsUpdate = true; mesh.visible = list.length > 0; } };
}

/* ------------------------------------------------------------------ shock ring: a crisp 3D annulus, and a second mesh that writes
   a screen-space offset (the refraction) for the post pass. */
export function makeShock(THREE) {
  const vs = `uniform float uR,uW; uniform mat4 uFrame; varying vec2 q; varying vec4 clip;
    void main(){ float ang = position.x*6.28318; float k = position.y; float r = max(0.0, uR + (k-1.0)*uW + k*0.0);
      vec3 p = (uFrame*vec4(cos(ang)*r, sin(ang)*r, 0.0, 1.0)).xyz; q = vec2(ang,k); clip = projectionMatrix*viewMatrix*vec4(p,1.0); gl_Position = clip; }`;
  const grid = new THREE.PlaneGeometry(1, 1, 256, 4); grid.translate(0.5, 0.5, 0);
  const u = { uR: { value: 1 }, uW: { value: 1 }, uFrame: { value: new THREE.Matrix4() }, uAmt: { value: 1 }, uCentre: { value: new THREE.Vector2() } };
  const glow = new THREE.Mesh(grid, new THREE.ShaderMaterial({ uniforms: u, vertexShader: vs, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    fragmentShader: `uniform float uAmt; varying vec2 q; void main(){ float k=q.y; float lip = smoothstep(0.80,0.90,k)*(1.0-smoothstep(0.975,1.0,k));
      float rag = 0.65 + 0.35*sin(q.x*37.0+sin(q.x*11.0)*3.0)*sin(q.x*91.0+1.7);
      vec3 c = vec3(1.0,0.83,0.52)*lip*1.7 + vec3(0.22,0.34,0.72)*pow(k,2.5)*0.8*rag*(1.0-smoothstep(0.93,1.0,k));
      gl_FragColor = vec4(c*uAmt, 1.0); }` }));
  const bend = new THREE.Mesh(grid, new THREE.ShaderMaterial({ uniforms: u, vertexShader: vs, side: THREE.DoubleSide, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, transparent: true,
    fragmentShader: `uniform float uAmt; uniform vec2 uCentre; varying vec2 q; varying vec4 clip; void main(){ vec2 d = normalize((clip.xy/clip.w - uCentre)*vec2(0.5625,1.0) + 1e-5);
      float k=clamp(q.y,0.0,1.0); float s = pow(sin(k*3.14159),2.0); gl_FragColor = vec4(d/vec2(0.5625,1.0)*s*uAmt*0.01, 0.0, 1.0); }` }));
  glow.frustumCulled = bend.frustumCulled = false; glow.renderOrder = 7;
  const m = new THREE.Matrix4(), z = new THREE.Vector3(), c = new THREE.Vector3();
  return { glow, bend, set({ centre, normal, radius, width, amount = 1, camera }) {
    glow.visible = bend.visible = amount > 0.003; if (!glow.visible) return;
    z.set(...normal).normalize(); const x = new THREE.Vector3(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x);
    m.makeBasis(x, y, z).setPosition(...centre); u.uFrame.value.copy(m); u.uR.value = radius; u.uW.value = width; u.uAmt.value = amount;
    c.set(...centre).project(camera); u.uCentre.value.set(c.x, c.y); } };
}

/* ------------------------------------------------------------------ beam: a lance with a white core and moving bands */
export function makeBeam(THREE, noise) {
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uNoise: { value: noise }, uT: { value: 0 }, uAmt: { value: 1 } },
    vertexShader: `varying vec2 q; varying vec3 nV, pV; void main(){ q=uv; nV=normalMatrix*normal; vec4 p=modelViewMatrix*vec4(position,1.0); pV=p.xyz; gl_Position=projectionMatrix*p; }`,
    fragmentShader: GLSL_NOISE + `uniform float uT,uAmt; varying vec2 q; varying vec3 nV,pV; void main(){ float f = abs(dot(normalize(nV), normalize(-pV)));
      float band = fbm(vec3(q.x*14.0, q.y*9.0 - uT*30.0, 0.0)); vec3 c = vec3(1.0,0.62,0.22)*pow(f,1.5)*smoothstep(0.35,0.75,band)*1.6 + vec3(1.0,0.95,0.82)*pow(f,9.0)*2.2;
      gl_FragColor = vec4(c*uAmt*smoothstep(1.0,0.7,q.y), 1.0); }` });
  const geo = new THREE.CylinderGeometry(1, 1, 1, 32, 1, true); geo.translate(0, 0.5, 0);
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 5;
  return { mesh, set({ from, dir, length, radius, amount = 1, t = 0 }) { mesh.visible = amount > 0.003 && length > 0.01; if (!mesh.visible) return; mesh.position.set(...from);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize()); mesh.scale.set(radius, length, radius); mat.uniforms.uAmt.value = amount; mat.uniforms.uT.value = t; } };
}

/* The first fracture: one angular chain through the contact point, a few short forks. [a.xyz, arc at a], [b.xyz, width] */
function fracture(c) {
  const r = rng(23), upW = [0.05, 1, 0.1], wc = v.mul(AXIS, -1), upT = v.rot(v.norm(v.sub(upW, v.mul(wc, v.dot(upW, wc)))), ROLL_AXIS, -rollAt(T.contact));
  const A = [], B = [];
  const chain = (p, heading, steps, s0, width, fork) => {
    let s = s0, h = heading;
    for (let i = 0; i < steps; i++) {
      const tan = v.norm(v.sub(h, v.mul(p, v.dot(h, p)))), side = v.cross(p, tan), turn = (r() < 0.7 ? (i % 2 ? 1 : -1) : (i % 2 ? -1 : 1)) * (0.15 + 0.9 * r() * r()), len = 0.012 + 0.07 * r() * r();
      const d = v.add(v.mul(tan, Math.cos(turn)), v.mul(side, Math.sin(turn))), q = v.norm(v.add(p, v.mul(d, len)));
      A.push([...p, s]); s += len; B.push([...q, width * (1 - 0.65 * i / steps) * (0.6 + 0.8 * r())]);
      if (fork && i % 7 === 3) chain(q, v.add(tan, v.mul(side, r() < 0.5 ? 1.3 : -1.3)), 4, s, width * 0.45, false);
      p = q;
    }
  };
  chain(c, upT, 30, 0, 0.0017, true); chain(c, v.mul(upT, -1), 16, 0, 0.0015, true);
  return { A, B };
}

/* ------------------------------------------------------------------ the big body, pre-cut, with emissive crack growth */
function craters() { const r = rng(5), out = []; for (let i = 0; i < 90; i++) out.push({ d: onSphere(r), r: 0.03 + 0.17 * r() ** 3 }); return out; }
const hash3 = (x, y, z, k) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + k * 53.3) * 43758.5453; return s - Math.floor(s); };
function cellCrater(p, freq, k) {                      // one crater per grid cell, bowl and raised lip
  const qx = p[0] * freq, qy = p[1] * freq, qz = p[2] * freq, ix = Math.floor(qx), iy = Math.floor(qy), iz = Math.floor(qz);
  if (hash3(ix, iy, iz, k + 9) < 0.2) return 0;
  const r = 0.2 + 0.24 * hash3(ix, iy, iz, k) ** 2, dx = qx - ix - 0.34 - 0.32 * hash3(ix, iy, iz, k + 1), dy = qy - iy - 0.34 - 0.32 * hash3(ix, iy, iz, k + 2), dz = qz - iz - 0.34 - 0.32 * hash3(ix, iy, iz, k + 3);
  const x = Math.hypot(dx, dy, dz) / r; if (x > 1.6) return 0;
  return (r / freq) * ((x < 1 ? -0.62 * (1 - x * x * x * x) : 0) + 0.24 * Math.exp(-(x - 1) * (x - 1) * 28));
}
const vnoise = (p, f) => { const x = p[0] * f, y = p[1] * f, z = p[2] * f, ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), u = sstep(0, 1, x - ix), w = sstep(0, 1, y - iy), q = sstep(0, 1, z - iz);
  const c = (a, b, d) => hash3(ix + a, iy + b, iz + d, 4);
  return lerp(lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), w), lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), w), q) - 0.5; };
const roughness = (p) => cellCrater(p, 6, 1) + cellCrater(p, 13, 2) + cellCrater(p, 29, 3) + 0.012 * Math.abs(vnoise(p, 17)) + 0.006 * vnoise(p, 41) + 0.0025 * vnoise(p, 90);
export function makeBreakBody(THREE, noise, shared) {
  const cr = craters();
  const height = (p) => { let h = 0; for (const c of cr) { const x = Math.hypot(p[0] - c.d[0], p[1] - c.d[1], p[2] - c.d[2]) / c.r; if (x < 1.6) h += c.r * (x < 1 ? -0.12 * (1 - x * x) : 0) + c.r * 0.055 * Math.exp(-((x - 1) * (x - 1)) / 0.03); }
    return h + 0.006 * Math.sin(p[0] * 23 + p[1] * 7) * Math.sin(p[1] * 19 + p[2] * 11) * Math.sin(p[2] * 29); };
  const base = new THREE.IcosahedronGeometry(1, 56).attributes.position, cache = new Map();
  const vert = (i) => { const p = v.norm([base.getX(i), base.getY(i), base.getZ(i)]), key = `${p[0].toFixed(5)},${p[1].toFixed(5)},${p[2].toFixed(5)}`; let o = cache.get(key);
    if (!o) { const t1 = v.norm(v.cross(p, Math.abs(p[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), t2 = v.cross(p, t1), e = 0.006;
      const at = (q) => { const n = v.norm(q); return v.mul(n, 1 + height(n)); };
      const P = at(p), n = v.norm(v.cross(v.sub(at(v.add(p, v.mul(t1, e))), at(v.sub(p, v.mul(t1, e)))), v.sub(at(v.add(p, v.mul(t2, e))), at(v.sub(p, v.mul(t2, e))))));
      o = { key, dir: p, P, n: v.dot(n, p) < 0 ? v.mul(n, -1) : n }; cache.set(key, o); }
    return o; };
  const cells = Array.from({ length: NSEEDS }, () => []), edges = new Map();
  for (let i = 0; i < base.count; i += 3) {
    const tri = [vert(i), vert(i + 1), vert(i + 2)], c = cellOf(v.norm(v.add(v.add(tri[0].dir, tri[1].dir), tri[2].dir)));
    cells[c].push(tri);
    for (let k = 0; k < 3; k++) { const a = tri[k], b = tri[(k + 1) % 3], key = a.key < b.key ? a.key + '|' + b.key : b.key + '|' + a.key; let e = edges.get(key); if (!e) edges.set(key, e = []); e.push({ c, a, b }); }
  }
  const walls = Array.from({ length: NSEEDS }, () => []);
  for (const e of edges.values()) if (e.length === 2 && e[0].c !== e[1].c) for (const s of e) walls[s.c].push(s);
  // move cut vertices exactly onto the plate boundary, so edges break cleanly instead of following the triangles
  const owners = new Map(); cells.forEach((tris, c) => { for (const t of tris) for (const o of t) { let s = owners.get(o); if (!s) owners.set(o, s = new Set()); s.add(c); } });
  for (const [o, set] of owners) {
    if (set.size < 2) continue; const [a, b] = [...set], f = (p) => { const q = warp(p); return seedDist(q, a) - seedDist(q, b); };
    let p = o.dir; const e = 0.0015;
    for (let it = 0; it < 3; it++) { const t1 = v.norm(v.cross(p, Math.abs(p[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), t2 = v.cross(p, t1), f0 = f(p), g1 = (f(v.norm(v.add(p, v.mul(t1, e)))) - f0) / e, g2 = (f(v.norm(v.add(p, v.mul(t2, e)))) - f0) / e, gg = g1 * g1 + g2 * g2;
      if (gg < 1e-6) break; let st = -f0 / gg; const l = Math.abs(st) * Math.sqrt(gg); if (l > 0.008) st *= 0.008 / l; p = v.norm(v.add(p, v.add(v.mul(t1, g1 * st), v.mul(t2, g2 * st)))); }
    if (v.len(v.sub(p, o.dir)) < 0.016) { o.dir = p; o.P = v.mul(p, 1 + height(p)); }
  }
  const contactDir = v.rot(v.mul(AXIS, -1), ROLL_AXIS, -rollAt(T.contact)), frac = fracture(contactDir);
  const patchFade = (p) => { const ang = Math.acos(clamp(v.dot(p, contactDir), -1, 1)); return sstep(0.02, 0.07, ang) * (1 - sstep(0.62, 0.8, ang)); };
  const sunObj = v.rot(v.norm([-0.83, 0.26, 0.49]), ROLL_AXIS, -rollAt(T.contact)), fineCache = new Map();
  const full = (p) => height(p) + roughness(p) * patchFade(p);
  const fineVert = (p) => { const key = `${p[0].toFixed(5)},${p[1].toFixed(5)},${p[2].toFixed(5)}`; let o = fineCache.get(key); if (o) return o;
    const t1 = v.norm(v.cross(p, Math.abs(p[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), t2 = v.cross(p, t1), e = 0.0028, at = (q) => { const n = v.norm(q); return v.mul(n, 1 + full(n)); };
    const h = full(p), n = v.norm(v.cross(v.sub(at(v.add(p, v.mul(t1, e))), at(v.sub(p, v.mul(t1, e)))), v.sub(at(v.add(p, v.mul(t2, e))), at(v.sub(p, v.mul(t2, e))))));
    // march towards the sun: is anything higher than the sun's line?
    const el = v.dot(sunObj, p), tan = v.norm(v.sub(sunObj, v.mul(p, el))), slope = Math.max(0.22, el); let shade = 1;
    for (let k = 1; k <= 7; k++) { const d = k * 0.0065, q = v.norm(v.add(p, v.mul(tan, d))), over = full(q) - h - d * slope; if (over > 0) shade = Math.min(shade, 1 - clamp(over / 0.004)); }
    o = { dir: p, P: v.mul(p, 1 + h), n: v.dot(n, p) < 0 ? v.mul(n, -1) : n, shade }; fineCache.set(key, o); return o; };
  const subdivide = (t) => { if (Math.acos(clamp(v.dot(t[0].dir, contactDir), -1, 1)) > 0.78) return [t];
    const N_ = 4, g = (i, j) => fineVert(v.norm(v.add(v.add(v.mul(t[0].dir, (N_ - i - j) / N_), v.mul(t[1].dir, i / N_)), v.mul(t[2].dir, j / N_)))), out = [];
    for (let i = 0; i < N_; i++) for (let j = 0; j < N_ - i; j++) { out.push([g(i, j), g(i + 1, j), g(i, j + 1)]); if (i + j < N_ - 1) out.push([g(i + 1, j), g(i + 1, j + 1), g(i, j + 1)]); }
    return out; };
  const uniforms = { uRippleAmp: { value: 0.045 }, uRipple: { value: -1 }, uHa: { value: frac.A.map((a) => new THREE.Vector4(...a)) }, uHb: { value: frac.B.map((a) => new THREE.Vector4(...a)) }, uNoise: { value: noise }, uSeeds: { value: SEEDS.map((s) => new THREE.Vector4(...s)) }, uContact: { value: new THREE.Vector3(...contactDir) },
    uHair: { value: 0 }, uGrow: { value: 0 }, uCrack: { value: 0 }, uHot: { value: 0 }, ...shared };
  const mat = new THREE.ShaderMaterial({ uniforms, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 aDir; attribute float aKind, aShade; varying float vShade; varying vec3 vDir, vN, vW; varying float vKind, vR; varying mat3 vM;
      uniform float uRipple, uRippleAmp; uniform vec3 uContact;
      void main(){ vShade=aShade; vM = mat3(normalize(modelMatrix[0].xyz), normalize(modelMatrix[1].xyz), normalize(modelMatrix[2].xyz)); vDir=aDir; vKind=aKind; vR=length(position);
        vec3 pos = position, nor = normal;
        if(uRipple>0.0 && uRipple<1.2){ float ang = acos(clamp(dot(aDir,uContact),-1.0,1.0)); float x = (ang - uRipple*2.6)/0.16;   // one ring running out from the contact, like a drum skin
          float env = exp(-x*x)*exp(-uRipple*1.6); pos += aDir*(uRippleAmp*sin(x*2.2)*env);
          vec3 tg = normalize(uContact - aDir*dot(uContact,aDir) + 1e-5); nor = normalize(nor + tg*(uRippleAmp*2.2/0.16*cos(x*2.2)*env)*0.9); }
        vN = normalize(mat3(modelMatrix)*nor); vec4 w = modelMatrix*vec4(pos,1.0); vW=w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: GLSL_NOISE + GLSL_CELLS + `
      varying float vShade;
      uniform vec3 uContact, uSun, uFxPos, uFxCol; uniform float uHair,uGrow,uCrack,uHot,uImpact,uRipple;
      uniform vec4 uHa[${frac.A.length}], uHb[${frac.A.length}];
      varying vec3 vDir, vN, vW; varying float vKind, vR; varying mat3 vM;
      vec3 h3(vec3 c){ return fract(sin(vec3(dot(c,vec3(127.1,311.7,74.7)),dot(c,vec3(269.5,183.3,246.1)),dot(c,vec3(113.5,271.9,124.6))))*43758.5453); }
      // one crater per grid cell: adds the slope of bowl and lip to g, returns the height (-1 floor, +0.5 lip)
      float crater(vec3 p, float freq, inout vec3 g, float k){
        vec3 q = p*freq, id = floor(q), h = h3(id); vec3 d = fract(q) - (0.34+0.32*h); float r = 0.13+0.21*h.x*h.x, l = length(d), x = l/r;
        if(x>1.6 || h.y<0.25) return 0.0; float lip = 0.55*exp(-(x-1.0)*(x-1.0)*30.0);
        float dh = (x<1.0 ? 2.0*x : 0.0) - 60.0*(x-1.0)*lip; g += d/max(l,1e-4)*dh*k; return (x<1.0 ? x*x-1.0 : 0.0) + lip; }
      // broken rock: flat facets, one tilt and tone per cell (nearest point among 8 neighbours)
      void facets(vec3 p, float freq, out vec3 tilt, out float tone, out float seam){
        vec3 q = p*freq, id = floor(q-0.5); float a=9.0, b=9.0; vec3 best = vec3(0.0);
        for(int i=0;i<8;i++){ vec3 c = id + vec3(float(i&1), float((i>>1)&1), float((i>>2)&1)); vec3 h = h3(c); float d = distance(q, c+0.15+0.7*h); if(d<a){ b=a; a=d; best=h; } else if(d<b) b=d; }
        tilt = fract(best*7.31)-0.5; tone = fract(best.x*13.7); seam = b-a; }
      void main(){
        vec3 p = normalize(vDir); vec3 V = normalize(cameraPosition - vW); vec3 N = normalize(vN); if(!gl_FrontFacing) N=-N;
        float big = fbm(p*7.0), fine = fbm(p*31.0), tiny = nz(p*140.0);
        vec3 col;
        float ang = acos(clamp(dot(p,uContact),-1.0,1.0));
        vec3 gold = vec3(1.0,0.66,0.24);
        if(vKind < 0.5){
          vec3 cg = vec3(0.0); float ch = crater(p,4.5,cg,0.40) + 0.8*crater(p.zxy+0.31,11.0,cg,0.45) + 0.55*crater(p.yzx+0.77,27.0,cg,0.45) + 0.3*crater(p+0.53,70.0,cg,0.3);
          vec3 t1,t2,t3; float o1,o2,o3,s1,s2,s3; vec3 pw = p + 0.012*(vec3(nz(p*40.0),nz(p*40.0+9.0),nz(p*40.0+17.0))-0.5);
          facets(pw,15.0,t1,o1,s1); facets(pw,46.0,t2,o2,s2); facets(pw,140.0,t3,o3,s3);
          vec3 bp = p*200.0; vec3 gr = vec3(nz(bp+vec3(0.5,0,0)),nz(bp+vec3(0,0.5,0)),nz(bp+vec3(0,0,0.5))) - nz(bp);
          float real = smoothstep(0.8,0.6,ang);   // the finely cut patch carries its own relief
          vec3 wg = vM*(t1*mix(0.38,0.10,real) + t2*mix(0.45,0.14,real) + t3*0.35 + gr*1.5 + cg*mix(1.0,0.3,real)); N = normalize(N - (wg - N*dot(wg,N)));
          vec3 alb = mix(vec3(0.090,0.088,0.096), vec3(0.135,0.118,0.108), smoothstep(0.42,0.58,big));
          alb *= (0.96+0.08*o1)*(0.94+0.12*o2)*(0.90+0.2*o3)*(0.75+0.5*tiny);
          alb = mix(alb, vec3(0.140,0.075,0.045), smoothstep(0.56,0.68,fbm(p*5.0+9.0))*0.65);
          alb *= clamp(1.0 + ch*0.28, 0.55, 1.5);
          float crev = max(1.0-smoothstep(0.015,0.07,s1), 0.7*(1.0-smoothstep(0.02,0.09,s2))); alb *= 1.0 - 0.45*crev*smoothstep(0.4,0.6,fine);
          // iron seams: thin bright veins of bare metal that catch the light
          float vein = (1.0-smoothstep(0.006,0.024,abs(fbm(p*4.2+vec3(2.0))-0.5))) * smoothstep(0.35,0.6,fbm(p*2.0+21.0));
          float nl = dot(N,uSun), geo = dot(normalize(vN),uSun);
          float diff = max(nl,0.0)*smoothstep(-0.12,0.16,geo)*mix(1.0, vShade, real);
          // bowl floors fall into shadow as the sun gets low
          diff *= 1.0 - 0.35*clamp(-ch,0.0,1.0)*(1.0-smoothstep(0.2,0.9,geo));
          vec3 H = normalize(uSun+V); float nh = max(dot(N,H),0.0);
          col = alb*(diff*vec3(5.4,4.4,3.4) + vec3(0.075,0.12,0.24)*(0.75+0.5*N.y)*mix(1.0,0.55+0.45*vShade,real)) + (pow(nh,34.0)*0.35*(0.3+o2) + vein*pow(nh,5.0)*3.0)*smoothstep(0.0,0.2,geo)*vec3(1.0,0.82,0.6);
          col = mix(col, col*vec3(0.5,0.45,0.45)+vec3(0.014,0.016,0.022), vein*0.7);
          col += alb*vec3(0.75,0.50,0.36)*pow(max(dot(N,normalize(vec3(0.85,-0.25,0.35))),0.0),1.6)*(0.22+2.0*uHot);   // bounce on the shadow side keeps its relief
          col += vec3(0.03,0.06,0.14)*pow(1.0-max(dot(normalize(vN),V),0.0),5.0)*0.5;
          vec3 L = uFxPos - vW; float d2 = dot(L,L); col += alb*uFxCol*max(dot(N,L/sqrt(d2)),0.0)*60.0/(8.0+d2);
          col = mix(col, vec3(0.010,0.018,0.042), smoothstep(40.0,120.0,length(cameraPosition-vW))*0.5);   // distance haze
          float edge = cellEdge(p);
          // one thin, sharp, angular fracture in the rock first
          if(uHair>0.0 && ang<uHair+0.1){ float core=0.0, lip=0.0, glow=9.0; float px = length(fwidth(p))*0.55;
            for(int i=0;i<${frac.A.length};i++){ vec3 a_ = uHa[i].xyz, b_ = uHb[i].xyz; vec3 ab = b_-a_, ap = p-a_; float h = clamp(dot(ap,ab)/dot(ab,ab),0.0,1.0);
              float s = uHa[i].w + h*length(ab); if(s>uHair) continue; float d = length(ap-ab*h); float w = max(uHb[i].w*(1.0-0.6*s/max(uHair,0.01)), px*0.8);
              core = max(core, 1.0-smoothstep(w*0.45, w*0.45+px, d)); lip = max(lip, 1.0-smoothstep(w*1.3, w*2.6, d)); glow = min(glow, d); }
            col *= 1.0 - 0.8*lip*(1.0-core)*(1.0-0.7*uCrack);
            col = mix(col, vec3(2.3,1.75,0.95), core*(1.0-0.75*uCrack)) + gold*exp(-glow*300.0)*0.16*(1.0-uCrack); }
          float on = smoothstep(uGrow, uGrow-0.22, ang)*step(0.001,uGrow);
          if(on>0.0){ float w = (0.0018 + 0.009*uCrack)*(0.25+1.9*smoothstep(0.3,0.7,nz(p*11.0+4.0)))*(0.55+0.9*exp(-ang*1.6));
            float core = (1.0-smoothstep(w*0.45, w, edge))*on, halo = exp(-edge/(w*1.5))*on;
            float front = smoothstep(uGrow-0.2, uGrow-0.02, ang)*on;
            col = mix(col, col*0.55, halo*0.5);
            float near = exp(-ang*1.9);   // very bright only near the contact point
            col *= 1.0 - 0.35*uCrack; col += mix(vec3(1.0,0.45,0.09), vec3(1.0,0.80,0.45), near)*core*(0.75+2.6*near+front*1.2) + vec3(1.0,0.26,0.04)*halo*(0.08*uCrack+0.04+0.3*near); }
        } else {
          vec3 Nf = normalize(cross(dFdx(vW), dFdy(vW))); if(dot(Nf,V)<0.0) Nf=-Nf; Nf = normalize(mix(N, Nf, 0.55));
          float depth = vKind<1.5 ? clamp((vKind-1.0)/0.4,0.0,1.0) : 1.0; float n = fbm(vDir*vR*31.0), n2 = fbm(vDir*vR*9.0+5.0);
          vec3 rock = mix(vec3(0.030,0.024,0.026), vec3(0.085,0.050,0.036), smoothstep(0.4,0.6,n2))*(0.4+1.2*n);
          col = rock*(max(dot(Nf,uSun),0.0)*vec3(4.0,3.3,2.6) + vec3(0.12,0.18,0.35));
          float d = depth + (n2-0.5)*0.16;
          // glowing inner layers: a thin seam under the crust, a second lower down, molten at the bottom
          float layers = vKind>1.5 ? 0.04 : (1.0-smoothstep(0.01,0.06,abs(d-0.45)))*0.18 + (1.0-smoothstep(0.02,0.09,abs(d-0.9)))*0.9;   // dark crust, a faint seam, one thin molten line
          float fv = abs(fbm(vDir*vR*(vKind>1.5 ? 9.0 : 14.0)+5.0)-0.5), wv = max(0.028, fwidth(fv)*1.5); float veins = (1.0-smoothstep(wv*0.3,wv,fv))*(0.028/wv);
          float amt = vKind<1.5 ? 1.0 : 0.45*smoothstep(0.45,0.7,n2);
          col += uHot*amt*(mix(vec3(0.9,0.16,0.015), vec3(2.2,1.0,0.22), smoothstep(0.45,1.0,d))*layers*(0.7+0.35*n) + vec3(1.4,0.55,0.08)*veins*(vKind>1.5 ? 0.75 : 0.05));
        }
        if(uImpact>0.5){ float nl = dot(normalize(vN),normalize(vec3(-0.82,0.12,0.56))) + (fine-0.5)*1.6 + (big-0.5)*1.2 + (uImpact<1.5 ? 1.2*smoothstep(0.55,0.2,ang) : 0.0);
          col = uImpact>2.5 ? (nl>-0.25 ? vec3(0.72,0.68,0.56) : vec3(0.30,0.30,0.34)) : uImpact<1.5 ? (nl>0.35 ? vec3(0.55,0.50,0.40) : nl>-0.05 ? vec3(0.17,0.15,0.13) : vec3(0.0))
                            : (pow(1.0-abs(dot(normalize(vN),V)),2.0)>0.55 ? vec3(0.8,0.55,0.2) : nl>0.75 ? vec3(0.03,0.02,0.012) : vec3(0.0)); }
        gl_FragColor = vec4(col,1.0);
      }` });
  const emitters = [], group = new THREE.Group(), pieces = [], RINGS = [1, 0.93, 0.85, 0.75, 0.66], IN = RINGS[RINGS.length - 1];
  const jit = (p, k) => { const x = Math.sin(p[0] * 911.7 + p[1] * 577.3 + p[2] * 733.1 + k * 17.17) * 43758.5453; return x - Math.floor(x) - 0.5; };
  for (let c = 0; c < NSEEDS; c++) {
    if (!cells[c].length) continue;
    const pos = [], nor = [], dir = [], kind = [], shade = [], edge = new Set(), towardC = v.norm([SEEDS[c][0], SEEDS[c][1], SEEDS[c][2]]);
    for (const w of walls[c]) { edge.add(w.a); edge.add(w.b); }
    const at = (o, k) => {                        // ring k below vertex o: rough, and drawn in towards the piece's middle
      if (k === 0) return o.P; let p = v.mul(o.P, RINGS[k]);
      if (edge.has(o)) { const t = v.sub(towardC, v.mul(o.dir, v.dot(towardC, o.dir))); p = v.add(p, v.mul(v.norm(t), 0.016 * k / 2 + 0.006 * jit(o.dir, k))); }
      return v.mul(p, 1 + 0.011 * jit(o.dir, k + 9));
    };
    const push = (p, o, n, k) => { pos.push(...p); nor.push(...n); dir.push(...o.dir); kind.push(k); shade.push(o.shade ?? 1); };
    const last = RINGS.length - 1;
    for (const t of cells[c]) { for (const sub of subdivide(t)) for (const o of sub) push(o.P, o, o.n, 0); for (const o of [t[0], t[2], t[1]]) push(at(o, last), o, v.mul(o.dir, -1), 2); }
    for (const { a, b } of walls[c]) { const n = v.mul(v.norm(v.cross(v.sub(b.P, a.P), a.P)), -1);
      for (let k = 0; k < last; k++) { const q = [[a, k], [b, k], [b, k + 1], [a, k], [b, k + 1], [a, k + 1]]; for (const [o, j] of q) push(at(o, j), o, n, 1 + j * 0.1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 3)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1)); g.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1));
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; group.add(mesh);
    const s = SEEDS[c], mean = v.norm([s[0], s[1], s[2]]);
    pieces.push({ i: c, mesh, mid: v.mul(mean, 0.85) });
    for (let k = 0; k < walls[c].length; k += 14) emitters.push({ i: c, dir: walls[c][k].a.dir });
  }
  const qr = new THREE.Quaternion(), qt = new THREE.Quaternion(), ax = new THREE.Vector3(), m = new THREE.Matrix4(), m2 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  return { group, uniforms, emitters, contactDir,
    set(t, { hair = 0, grow = 0, crack = 0, hot = 0, amount = 1, ripple = -1, rippleAmp = 0.045, centre: at = null, quat = null } = {}) {
      uniforms.uRippleAmp.value = rippleAmp;
      uniforms.uRipple.value = ripple;
      group.visible = amount > 0; uniforms.uHair.value = hair; uniforms.uGrow.value = grow; uniforms.uCrack.value = crack; uniforms.uHot.value = hot;
      const centre = at ?? centreAt(t); if (quat) qr.copy(quat); else qr.setFromAxisAngle(ax.set(...ROLL_AXIS), rollAt(t));
      for (const p of pieces) {
        const s = pieceState(p.i, t), mid = v.rot(p.mid, ROLL_AXIS, rollAt(t));
        qt.setFromAxisAngle(ax.set(...s.axis), s.angle);
        // translate(piece centre + offset) * tumble * translate(-piece centre) * body
        const c = v.add(centre, v.mul(mid, R));
        m.compose(new THREE.Vector3(...v.add(c, s.off)), qt, one.setScalar(s.scale));
        m2.makeTranslation(-c[0], -c[1], -c[2]); m.multiply(m2);
        m2.compose(new THREE.Vector3(...centre), qr, new THREE.Vector3(R, R, R)); m.multiply(m2);
        p.mesh.matrix.copy(m); p.mesh.matrixWorldNeedsUpdate = true;
      }
    } };
}

/* ------------------------------------------------------------------ rocks: instanced lumpy blocks (debris, pebbles, hanging dust) */
export function makeRocks(THREE, max, noise, shared) {
  const g = new THREE.IcosahedronGeometry(1, 1); const r = rng(9), p = g.attributes.position, jit = new Map();
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; if (!jit.has(k)) jit.set(k, 0.55 + 0.75 * r()); const s = jit.get(k); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * 0.8, p.getZ(i) * s); }
  g.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({ uniforms: { uNoise: { value: noise }, ...shared },
    vertexShader: `varying vec3 vW, vO; varying float vHot; void main(){ vec4 w = modelMatrix*instanceMatrix*vec4(position,1.0); vW=w.xyz; vO=position; vHot = instanceColor.r; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: GLSL_NOISE + `uniform vec3 uSun,uFxPos,uFxCol; uniform float uImpact; varying vec3 vW,vO; varying float vHot;
      void main(){ vec3 N = normalize(cross(dFdx(vW),dFdy(vW))); vec3 V = normalize(cameraPosition-vW); float n = fbm(vO*5.0);
        vec3 gr = vec3(fbm(vO*9.0+vec3(0.4,0,0)),fbm(vO*9.0+vec3(0,0.4,0)),fbm(vO*9.0+vec3(0,0,0.4))) - fbm(vO*9.0); N = normalize(N + gr*2.2); vec3 alb = vec3(0.055,0.047,0.047)*(0.5+n); vec3 col = alb*(smoothstep(-0.1,0.9,dot(N,uSun))*vec3(3.0,2.5,2.0) + vec3(0.05,0.09,0.2));
        col += vec3(0.06,0.12,0.28)*pow(1.0-max(dot(N,V),0.0),3.0);
        vec3 L=uFxPos-vW; float d2=dot(L,L); col += alb*uFxCol*max(dot(N,L/sqrt(d2)),0.0)*60.0/(8.0+d2);
        float fr_ = abs(fbm(vO*2.6+3.0)-0.5), wf = max(0.022, fwidth(fr_)*1.8); col += vHot*((1.0-smoothstep(wf*0.3,wf,fr_))*(0.022/wf)*vec3(2.6,1.05,0.2) + exp(-fr_*30.0)*vec3(0.35,0.07,0.0)*(0.022/wf));
        float d = length(cameraPosition-vW); col = mix(col, vec3(0.008,0.013,0.028), smoothstep(40.0,190.0,d)*0.75);
        if(uImpact>0.5) col = uImpact<1.5 ? vec3(0.0) : vec3(0.0);
        gl_FragColor = vec4(col,1.0); }` });
  const mesh = new THREE.InstancedMesh(g, mat, max); mesh.frustumCulled = false; mesh.setColorAt(0, new THREE.Color()); let n = 0;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), ax = new THREE.Vector3(), P = new THREE.Vector3(), S = new THREE.Vector3(), col = new THREE.Color();
  return { mesh, begin() { n = 0; }, add(pos, size, axis, angle, hot = 0, stretch = 1) { if (n >= max || size <= 0.001) return; q.setFromAxisAngle(ax.set(...axis).normalize(), angle); m.compose(P.set(...pos), q, S.set(size, size * stretch, size)); mesh.setMatrixAt(n, m); mesh.setColorAt(n, col.setRGB(hot, 0, 0)); n++; },
    end() { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; } };
}
