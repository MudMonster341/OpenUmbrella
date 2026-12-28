/* A falling moon seen from below, and the matter around it. Smooth displaced surface (no facets), craters of many sizes with
   real depth, sun shadows baked per vertex, a flat spot where it meets the hand, a few short cracks. Pure functions of time.
   Coordinates: the contact point is the origin of the moon's own space; the moon's centre is at (0, R, 0); it faces +Z. */
import * as K from './fx.js';
const { v, clamp, sstep, F } = K;

const hash = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), q = (a) => a * a * (3 - 2 * a), fx = q(x - ix), fy = q(y - iy), fz = q(z - iz), L = K.lerp;
  return L(L(L(h3(ix, iy, iz), h3(ix + 1, iy, iz), fx), L(h3(ix, iy + 1, iz), h3(ix + 1, iy + 1, iz), fx), fy),
    L(L(h3(ix, iy, iz + 1), h3(ix + 1, iy, iz + 1), fx), L(h3(ix, iy + 1, iz + 1), h3(ix + 1, iy + 1, iz + 1), fx), fy), fz);
}
const fbm = (d, f, o = 0) => 0.55 * noise(d[0] * f + o, d[1] * f, d[2] * f) + 0.3 * noise(d[0] * f * 2.17 + o, d[1] * f * 2.17, d[2] * f * 2.17) + 0.15 * noise(d[0] * f * 4.6 + o, d[1] * f * 4.6, d[2] * f * 4.6);

const TH = 2.0, PH = 1.9, NT = 560, NP = 680;
/* th: angle from the bottom pole, ph: round the pole, 0 = towards the camera */
export const dirOf = (th, ph) => [Math.sin(th) * Math.sin(ph), -Math.cos(th), Math.sin(th) * Math.cos(ph)];

/* heights (fraction of R), albedo and baked shade on the grid. No THREE. */
export function buildRelief(sun, seed = 5) {
  const N = (NT + 1) * (NP + 1), dirs = new Float32Array(N * 3), h = new Float32Array(N), alb = new Float32Array(N).fill(1), rnd = K.rng(seed);
  const th_ = (i) => (i / NT) * TH, ph_ = (j) => -PH + (j / NP) * 2 * PH;
  for (let i = 0; i <= NT; i++) for (let j = 0; j <= NP; j++) { const k = i * (NP + 1) + j, d = dirOf(th_(i), ph_(j));
    dirs.set(d, k * 3); const big = fbm(d, 2.6, 3), mid = fbm(d, 8, 11), fine = fbm(d, 34, 7);
    h[k] = (big - 0.5) * 0.022 + (mid - 0.5) * 0.010 + (fine - 0.5) * 0.0036 + (fbm(d, 110, 2) - 0.5) * 0.0013;
    alb[k] = (0.74 + 0.6 * sstep(0.35, 0.65, big)) * (0.85 + 0.3 * mid) * (0.92 + 0.16 * fine); }
  const craters = [];
  const add = (count, r0, r1) => { for (let c = 0; c < count; c++) { const th = Math.acos(1 - rnd() * (1 - Math.cos(1.85))), ph = (rnd() - 0.5) * 3.4;
    craters.push({ th, ph, r: r0 * Math.pow(r1 / r0, rnd() ** 1.8), deep: 0.7 + 0.6 * rnd(), young: rnd() < 0.22, o: rnd() * 40 }); } };
  add(16, 0.11, 0.27); add(90, 0.05, 0.11); add(520, 0.022, 0.05); add(2600, 0.008, 0.022);
  craters.sort((a, b) => b.r - a.r);
  for (const c of craters) {
    const reach = c.r * 1.9, i0 = Math.max(0, Math.floor((c.th - reach) / TH * NT)), i1 = Math.min(NT, Math.ceil((c.th + reach) / TH * NT)), cd = dirOf(c.th, c.ph);
    for (let i = i0; i <= i1; i++) {
      const s = Math.sin(Math.max(th_(i), 0.02)), dp = Math.min(3.2, reach / s);
      const j0 = Math.max(0, Math.floor((c.ph - dp + PH) / (2 * PH) * NP)), j1 = Math.min(NP, Math.ceil((c.ph + dp + PH) / (2 * PH) * NP));
      for (let j = j0; j <= j1; j++) {
        const k = i * (NP + 1) + j, d = [dirs[k * 3], dirs[k * 3 + 1], dirs[k * 3 + 2]];
        let x = Math.hypot(d[0] - cd[0], d[1] - cd[1], d[2] - cd[2]) / c.r; if (x > 1.9) continue;
        x *= 1 + 0.32 * (noise(d[0] * 2.4 / c.r + c.o, d[1] * 2.4 / c.r, d[2] * 2.4 / c.r) - 0.5);   // no perfect circles
        const depth = c.r * 0.20 * c.deep * (c.r > 0.1 ? 0.6 : 1), bowl = x < 1 ? Math.max(x * x - 1, -0.72) : 0, lip = Math.exp(-(((x - 1.02) / (x < 1.02 ? 0.16 : 0.34)) ** 2));
        h[k] += depth * (bowl + 0.34 * lip);
        if (x < 0.85) alb[k] *= 0.86 + 0.14 * sstep(0.3, 0.85, x);
        alb[k] *= 1 + (c.young ? 0.5 : 0.14) * lip + (c.young && x > 1 ? 0.22 * (1.9 - x) * sstep(0.5, 0.75, noise(d[0] * 5 / c.r, d[1] * 5 / c.r, c.o)) : 0);
      }
    }
  }
  // flat where the hand is, and nothing near it stands out below
  for (let i = 0; i <= NT; i++) { const w = sstep(0.05, 0.24, th_(i)); if (w >= 1) continue; for (let j = 0; j <= NP; j++) { const k = i * (NP + 1) + j; h[k] *= w; } }
  const sample = (th, ph) => { const fi = clamp(th / TH) * NT, fj = clamp((ph + PH) / (2 * PH)) * NP, i = Math.min(NT - 1, Math.floor(fi)), j = Math.min(NP - 1, Math.floor(fj)), a = fi - i, b = fj - j, at = (x, y) => h[x * (NP + 1) + y];
    return K.lerp(K.lerp(at(i, j), at(i, j + 1), b), K.lerp(at(i + 1, j), at(i + 1, j + 1), b), a); };
  const shade = new Float32Array(N).fill(1);
  for (let k = 0; k < N; k++) {
    const d = [dirs[k * 3], dirs[k * 3 + 1], dirs[k * 3 + 2]], el = v.dot(sun, d); if (el < -0.1) continue;
    const tan = v.norm(v.sub(sun, v.mul(d, el))), slope = Math.max(0.06, el / Math.sqrt(Math.max(0.05, 1 - el * el)));
    for (let s = 1; s <= 16; s++) { const a = 0.0042 * s * (1 + s * 0.09), q = v.norm(v.add(d, v.mul(tan, a))), th = Math.acos(clamp(-q[1], -1, 1)), ph = Math.atan2(q[0], q[2]);
      const over = sample(th, ph) - h[k] - a * slope; if (over > 0) { shade[k] = Math.min(shade[k], 1 - clamp(over / 0.0025)); if (shade[k] === 0) break; } }
  }
  return { dirs, h, alb, shade, sample };
}

/* Five short cracks round the flat spot, in pole coordinates (u = th sin ph, v = th cos ph). */
function crackSegments() {
  const seg = [], rnd = K.rng(17);
  for (const [ang, len] of [[-1.62, 0.26], [-0.72, 0.34], [0.10, 0.22], [0.86, 0.37], [1.68, 0.25]]) {
    let p = [Math.sin(ang) * 0.040, Math.cos(ang) * 0.040], a = ang, w = 0.0105;
    for (let i = 0; i < 5; i++) { a = ang + (rnd() - 0.5) * 1.3; const q = [p[0] + Math.sin(a) * len / 5, p[1] + Math.cos(a) * len / 5]; seg.push([p[0], p[1], q[0], q[1], w]); p = q; w *= 0.72; }
  }
  return seg;
}

/* opts: { R, sun: unit vector, dark: overall brightness, upper: [elevation0, elevation1, factor] seen from the camera, seed } */
export function makeMoon(THREE, { R, sun, dark = 1, upper = [0.2, 0.6, 0.58], seed = 5, shared, uniforms: more = {} }) {
  const rel = buildRelief(sun, seed), N = (NT + 1) * (NP + 1), pos = new Float32Array(N * 3), idx = new Uint32Array(NT * NP * 6), uv = new Float32Array(N * 2);
  for (let k = 0; k < N; k++) { const r = R * (1 + rel.h[k]); pos[k * 3] = rel.dirs[k * 3] * r; pos[k * 3 + 1] = rel.dirs[k * 3 + 1] * r + R; pos[k * 3 + 2] = rel.dirs[k * 3 + 2] * r; }
  for (let i = 0, n = 0; i < NT; i++) for (let j = 0; j < NP; j++) { const a = i * (NP + 1) + j, b = a + NP + 1; idx.set([a, a + 1, b, b, a + 1, b + 1], n); n += 6; }
  for (let i = 0; i <= NT; i++) for (let j = 0; j <= NP; j++) { const k = i * (NP + 1) + j, th = (i / NT) * TH, ph = -PH + (j / NP) * 2 * PH; uv[k * 2] = th * Math.sin(ph); uv[k * 2 + 1] = th * Math.cos(ph); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aAlb', new THREE.BufferAttribute(rel.alb, 1)); g.setAttribute('aShade', new THREE.BufferAttribute(rel.shade, 1));
  g.setAttribute('aPole', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
  { const n = g.attributes.normal; if (n.getY(0) > 0) for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); }
  const seg = crackSegments();
  const u = { uSun: { value: new THREE.Vector3(...sun) }, uImpact: shared.uImpact, uNoise: shared.uNoise, uPress: { value: 0 }, uEdge: { value: -40 }, uShade: { value: 1.1 }, uLamp: { value: new THREE.Vector4(0, 0, 0, 0) }, uHand: { value: new THREE.Vector4(0, 0, 0, 0) }, uR: { value: R }, uDark: { value: dark },
    uUpper: { value: new THREE.Vector3(...upper) }, uBase: { value: 0 }, uUnder: { value: new THREE.Vector3(0.20, 0.15, 0.12) }, uCr: { value: seg.map((s) => new THREE.Vector4(s[0], s[1], s[2], s[3])) }, uCw: { value: seg.map((s) => s[4]) }, ...more };
  const mat = new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide,
    vertexShader: `attribute float aAlb, aShade; attribute vec2 aPole; varying float vA, vS; varying vec2 vP; varying vec3 vN, vW, vO;
      void main(){ vA=aAlb; vS=aShade; vP=aPole; vO=position; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: K.GLSL_NOISE + `uniform vec3 uSun, uUpper, uUnder; uniform vec4 uLamp, uHand; uniform float uShade, uImpact, uPress, uEdge, uR, uDark, uBase; uniform vec4 uCr[${seg.length}]; uniform float uCw[${seg.length}];
      varying float vA, vS; varying vec2 vP; varying vec3 vN, vW, vO;
      void main(){
        vec3 N = normalize(vN); vec3 p = vO*(14.0/uR);
        // grain: a smooth bump, far smaller than a crater
        vec3 e = vec3(0.12,0.0,0.0); float n0 = fbm(p*2.6), n1 = fbm(p*8.0);
        vec3 gr = vec3(fbm(p*2.6+e.xyy)-n0, fbm(p*2.6+e.yxy)-n0, fbm(p*2.6+e.yyx)-n0)*2.2 + vec3(fbm(p*8.0+e.xyy)-n1, fbm(p*8.0+e.yxy)-n1, fbm(p*8.0+e.yyx)-n1)*0.9;
        N = normalize(N - (gr - N*dot(gr,N)));
        float nl = dot(N,uSun);
        if(uImpact>0.5){ gl_FragColor = vec4(nl*mix(0.4,1.0,vS)>0.12 ? vec3(0.72,0.68,0.56) : vec3(0.20,0.21,0.27), 1.0); return; }
        vec3 alb = mix(vec3(0.105,0.100,0.104), vec3(0.150,0.120,0.098), smoothstep(0.42,0.62,fbm(p*0.45+9.0))) * vA * (0.86+0.28*n1);
        float diff = max(nl,0.0)*mix(0.06,1.0,vS);
        vec3 col = alb*(diff*vec3(5.6,4.7,3.8) + vec3(0.11,0.15,0.27)*(0.8-0.5*N.y) + uUnder*pow(max(-N.y,0.0),2.0) + vec3(uBase));
        // darker above: something coming down, not a lit wall
        col *= mix(1.0, uUpper.z, smoothstep(uUpper.x, uUpper.y, normalize(vW - cameraPosition).y));
        col *= 1.0 - 0.62*smoothstep(1.8,-1.8, vW.x - uEdge + 1.2*(fbm(p*0.9)-0.5));   // the slow shadow edge
        // where the hand takes the weight: a soft contact shadow and short cracks, all at once
        if(uPress>0.001){
          float d = length(vP)*uR; col *= 1.0 - uPress*(0.86*exp(-d*d/uShade));
          float core = 0.0, lip = 0.0; float px = length(fwidth(vP))*0.7;
          for(int i=0;i<${seg.length};i++){ vec2 a = uCr[i].xy, ab = uCr[i].zw - a, ap = vP - a; float h = clamp(dot(ap,ab)/dot(ab,ab),0.0,1.0);
            vec2 off = ap-ab*h; float d2 = length(off + 0.006*(vec2(fbm(p*5.0), fbm(p*5.0+4.0))-0.5)); float w = uCw[i]*(1.0-0.45*h);
            core = max(core, 1.0-smoothstep(w, w+px, d2)); lip = max(lip, 1.0-smoothstep(w, w+px, length(off + vec2(0.0, w*1.6)))); }
          col = mix(col, col*1.7 + vec3(0.05,0.035,0.025), lip*(1.0-core)*uPress); col *= 1.0 - 0.94*core*uPress;
        }
        // a lamp below, faintly on the rock (uLamp: place, strength), and the dark right round a hand laid on it
        if(uLamp.w>0.0){ vec3 L = uLamp.xyz - vW; float ld = length(L); col += uLamp.w*vec3(1.0,0.56,0.28)*(0.04+alb)*max(dot(N,L/ld)+0.25,0.0)*exp(-pow((vW.x-uLamp.x)/2.1,2.0) - pow((vW.y-uLamp.y)/3.0,2.0)); }
        if(uHand.w>0.0){ vec2 q = (vW.xy - uHand.xy)/vec2(0.40,0.22); col *= 1.0 - uPress*uHand.w*exp(-dot(q,q)*dot(q,q)); }
        gl_FragColor = vec4(col*uDark,1.0); }` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false;
  /* a point of the surface in the moon's own space */
  const surface = (th, ph, lift = 0) => { const d = dirOf(th, ph), r = R * (1 + rel.sample(th, ph)) + lift; return [d[0] * r, d[1] * r + R, d[2] * r]; };
  return { mesh, u, R, surface };
}

/* Matter around a stopped moon. `clear(p)` says a point is far enough from hand and head on screen to be drawn.
   lines: additive streaks, rocks: K.makeRocks. at = world contact point; gap = how high the moon still is. */
export function holdMatter({ moon, at, hit, lines, rocks, clear, seed = 0, amount = 1, sheetsAt = [-0.62, -0.42, -0.24, 0.20, 0.36, 0.55, 0.74] }) {
  const R = moon.R, W = (p) => v.add(at, p);
  const mote = (p, tail, w, rgb, a) => { if (!clear(p, 0.02)) return; const t = v.len(v.sub(p, tail)) > 0.02 ? tail : v.add(p, [0.003, 0.012, 0]); lines.add(t, p, w * 0.5, w, rgb, a); };
  // where the dust leaves the moon: all over the lower face
  const N = Math.round(2200 * amount), burst = [];
  for (let i = 0; i < N; i++) { const th = 0.07 + 0.75 * Math.sqrt(hash(i + seed, 1)), ph = (hash(i + seed, 2) - 0.5) * 3.4; burst.push({ s: moon.surface(th, ph, 0.04), n: dirOfSafe(th, ph) }); }
  // dust sheets: seven thin curtains pouring off the lower rim
  const sheets = sheetsAt.map((u_, s) => ({ u: u_ + 0.03 * (hash(s, 7) - 0.5), rate: 1.5 + 0.5 * hash(s, 8), phase: hash(s, 9) }));
  return (t) => {
    const since = t - hit;
    if (since >= 0) for (let i = 0; i < burst.length; i++) {          // thrown off at once, then it only drifts down
      const b = burst[i], sp = 0.5 + 2.6 * hash(i, 4) ** 2, k = (x) => { const e = (1 - Math.exp(-x * 4.0)) / 4.0; return W([b.s[0] + b.n[0] * sp * e, b.s[1] + b.n[1] * sp * e - 0.28 * x - 0.22 * x * x * hash(i, 5), b.s[2] + b.n[2] * sp * e]); };
      mote(k(since), k(Math.max(0, since - 0.045)), 0.0012 + 0.0034 * hash(i, 6) ** 3, [0.88, 0.74, 0.55], (0.25 + 0.6 * hash(i, 7)) * (1 - 0.6 * sstep(0.6, 2.4, since)));
    }
    if (since >= 0.1) sheets.forEach((sh, s) => {
      const gust = 0.25 + 0.75 * Math.max(0, Math.sin(since * (1.3 + hash(s, 11)) + 6.28 * sh.phase)) ** 2;   // pours in gusts, each curtain its own
      const on = sstep(0.1 + 0.25 * hash(s, 12), 0.55 + 0.6 * hash(s, 12), since) * (0.35 + 0.65 * amount) * gust * (0.45 + 0.55 * hash(s, 13)), M = Math.round(420 * amount), wide = 0.6 + 1.9 * hash(s, 14), long_ = 0.55 + 0.9 * hash(s, 15);
      for (let i = 0; i < 46; i++) {                                 // the veil behind the grains
        const life = 1.5 * (0.8 + 0.4 * hash(i, 91 + s)), x = ((since / life + hash(i, 92 + s)) % 1), age = x * life;
        const th = Math.abs(sh.u) + 0.05 * (hash(i, 93 + s) - 0.5), o = moon.surface(Math.max(0.05, th), Math.sign(sh.u) * (1.45 + 0.2 * (hash(i, 94 + s) - 0.5)), 0.03);
        const p = W([o[0] + 0.3 * wide * (hash(i, 95 + s) - 0.5) + 0.10 * age * Math.sin(s * 3.1), o[1] - long_ * (0.45 * age + 0.95 * age * age), o[2] + 0.4]);
        if (clear(p, 0.5)) lines.add([p[0], Math.min(p[1] + 0.5 + 1.3 * age, W(o)[1]), p[2]], p, 0.003, (0.012 + 0.026 * x) * wide, [0.34, 0.28, 0.22], on * 0.055 * Math.sin(Math.PI * x));
      }
      for (let i = 0; i < M; i++) {
        const life = sh.rate * (0.8 + 0.4 * hash(i, 31 + s)), x = ((since / life + hash(i, 41 + s) + sh.phase) % 1), age = x * life;
        const th = Math.abs(sh.u) + (0.035 + 0.05 * ((s % 3) / 2)) * (hash(i, 51 + s) - 0.5) * (0.4 + x) * wide, ph = Math.sign(sh.u) * (1.45 + 0.30 * wide * (hash(i, 61 + s) - 0.5)), o = moon.surface(Math.max(0.05, th), ph, 0.03);
        const fall = (a) => W([o[0] + 0.10 * Math.sin(a * 2.1 + i) * a * wide + 0.10 * a * Math.sin(s * 3.1), o[1] - long_ * (0.45 * a + 0.95 * a * a) + 0.12 * Math.sin(i * 17.0) * a, o[2] + 0.4]);
        mote(fall(age), fall(Math.max(0, age - 0.09)), 0.0011 + 0.0024 * hash(i, 71 + s) ** 2, [0.50, 0.40, 0.29], on * 0.65 * (1 - x) * (0.5 + 0.5 * Math.sin(i * 0.7 + age * 9) ** 2));
      }
    });
    // pebbles that roll down the face, leave it and fall
    for (let i = 0; i < 13; i++) {
      const a = since - 0.1 - 0.2 * i + 0.1 * hash(i, 81); if (a < 0) continue;
      const side = i % 2 ? 1 : -1, ph = side * (0.35 + 0.75 * hash(i, 82)), th0 = 0.62 + 0.22 * hash(i, 83), th1 = 0.30 + 0.12 * hash(i, 84), roll = 0.9 + 0.5 * hash(i, 85), size = 0.12 + 0.13 * hash(i, 86) ** 2;
      let p; if (a < roll) { const u_ = (a / roll) ** 1.7, th = K.lerp(th0, th1, u_); p = W(moon.surface(th, ph + 0.05 * Math.sin(a * 9 + i), size * 0.7 + 0.05 * Math.abs(Math.sin(a * 11 + i)))); }
      else { const b = a - roll, o = moon.surface(th1, ph, size * 0.7); p = W([o[0] + side * 0.12 * b, o[1] - 0.6 * b - 1.8 * b * b, o[2] + 0.1 * b]); }
      if (clear(p, size)) rocks.add(p, size, [hash(i, 87), 1, hash(i, 88)], a * (5 + 3 * hash(i, 89)));
    }
  };
}
function dirOfSafe(th, ph) { const d = dirOf(th, ph); return v.norm([d[0], d[1] - 0.35, d[2]]); }
