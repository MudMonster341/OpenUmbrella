// The two characters: kettle (lead) and toaster (sleeper), with faces built on their surfaces.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { hex } from './materials.js';
import { addSticker } from './extras.js';
import { smooth } from './anim.js';

export function shadowed(o) { o.traverse((m) => { if (m.isMesh && !m.userData.noShadow) { m.castShadow = true; m.receiveShadow = true; } }); return o; }
export const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
export const rbox = (w, h, d, r, m, x = 0, y = 0, z = 0, seg = 5) => mesh(new RoundedBoxGeometry(w, h, d, seg, r), m, x, y, z);

export function spline(pts, n) { return new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(n); }
export function lathe(pts, m, n = 120, seg = 144) { const p = spline(pts, n); p.forEach((v) => { if (v.x < 0) v.x = 0; });
  const g = new THREE.LatheGeometry(p, seg); return mesh(g, m); }

// tube whose radius varies along the curve
export function taperTube(curve, radius, m, ns = 80, nr = 48) {
  const fr = curve.computeFrenetFrames(ns, false), pos = [], uv = [], idx = [];
  for (let i = 0; i <= ns; i++) { const t = i / ns, c = curve.getPointAt(t), r = radius(t);
    for (let j = 0; j <= nr; j++) { const a = j / nr * Math.PI * 2;
      const n = fr.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(fr.binormals[i], Math.sin(a));
      pos.push(c.x + n.x * r, c.y + n.y * r, c.z + n.z * r); uv.push(t * 2, j / nr * 2); } }
  for (let i = 0; i < ns; i++) for (let j = 0; j < nr; j++) { const a = i * (nr + 1) + j, b = a + nr + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // weld the normals on the seam
  const nm = g.attributes.normal; for (let i = 0; i <= ns; i++) { const a = i * (nr + 1), b = a + nr;
    const v = new THREE.Vector3(nm.getX(a) + nm.getX(b), nm.getY(a) + nm.getY(b), nm.getZ(a) + nm.getZ(b)).normalize(); nm.setXYZ(a, v.x, v.y, v.z); nm.setXYZ(b, v.x, v.y, v.z); }
  return mesh(g, m);
}

// ---------------------------------------------------------------- face
// A "surface" maps face coordinates (u: horizontal arc, v: height, d: out along normal) onto the body.
export function latheSurface(profile) {
  const p = spline(profile, 400);
  const rAt = (y) => { let best = 0; for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1];
    if ((a.y - y) * (b.y - y) <= 0 && a.y !== b.y) { best = Math.max(best, a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)); } } return best; };
  return (u, v, d, out) => { const r = rAt(v), dr = (rAt(v + 0.02) - rAt(v - 0.02)) / 0.04; const a = u / r;
    const ny = -dr, l = Math.hypot(1, ny);
    out.set(Math.sin(a) * (r + d / l), v + d * ny / l, Math.cos(a) * (r + d / l)); return out; };
}
// A pillow: superellipse of exponent 3 seen from the front, a true ellipse in depth, so the normals never stop turning
// (a boxy depth has near-constant normals and draws straight tone edges, ERR-0033).
const PW = 0.975, PH = 0.695, PC = 0.575, PY = 0.855;
function pillowNormal(x, y, z, out) { const X = x / PW, Y = (y - PY) / PH, Z = z / PC, r = Math.cbrt(Math.abs(X * X * X) + Math.abs(Y * Y * Y)) || 1;
  return out.set(X * Math.abs(X) / r / PW, Y * Math.abs(Y) / r / PH, Z / PC).normalize(); }
const pillowZ = (x, y) => { const r = Math.cbrt(Math.abs((x / PW) ** 3) + Math.abs(((y - PY) / PH) ** 3)); return PC * Math.sqrt(Math.max(0, 1 - r * r)); };
const pillowTop = (x, z) => { const r = Math.sqrt(1 - (z / PC) ** 2); return PY + PH * Math.cbrt(Math.max(0, r * r * r - Math.abs((x / PW) ** 3))); };
const _n = new THREE.Vector3();
export const pillowSurface = (u, v, d, out) => { const z = pillowZ(u, v); pillowNormal(u, v, z, _n); return out.set(u, v, z).addScaledVector(_n, d); };
function pillowGeometry() {
  const g = new THREE.SphereGeometry(1, 192, 128), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, q = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i);
    const F = Math.hypot(Math.cbrt(Math.abs(X * X * X) + Math.abs(Y * Y * Y)), Z);
    const x = PW * X / F, y = PY + PH * Y / F, z = PC * Z / F; p.setXYZ(i, x, y, z); pillowNormal(x, y, z, q); n.setXYZ(i, q.x, q.y, q.z); uv.setXY(i, x * 0.8, (y - 0.6 * z) * 0.8); }
  g.computeBoundingSphere(); return g;
}

function mapGeometry(g, surf, fn) { const p = g.attributes.position, v = new THREE.Vector3(), q = new THREE.Vector3();
  if (!g.userData.base) g.userData.base = Float32Array.from(p.array);
  const b = g.userData.base;
  for (let i = 0; i < p.count; i++) { v.set(b[i * 3], b[i * 3 + 1], b[i * 3 + 2]); const [u, vv, d] = fn(v); surf(u, vv, d, q); p.setXYZ(i, q.x, q.y, q.z); }
  p.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); return g; }

function unitSphere() { const g = new THREE.SphereGeometry(1, 72, 48); g.rotateX(Math.PI / 2);   // poles on the view axis
  g.setAttribute('eyeP', new THREE.Float32BufferAttribute(Float32Array.from(g.attributes.position.array), 3)); return g; }

// eyeball: sclera, iris, pupil and catchlights painted in the shader, so nothing z-fights
function eyeMaterial(uni) {
  // no environment map and no specular lobe: a mirror eye picked up the window on one side, a clock glint on the other, and one dot per shadow sample
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 1, specularIntensity: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 eyeP; varying vec3 vEye;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEye = eyeP;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vEye; uniform vec2 gaze; uniform float irisR, aspect;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 e = vec2(vEye.x, vEye.y*aspect);                      // aspect-correct eye space
        vec2 q = e - gaze*vec2(0.24,0.24);
        float d = length(q*vec2(1.0,0.90))/irisR, w = 0.035;
        vec3 sclera = vec3(0.90,0.88,0.86) * (1.0 - 0.07*smoothstep(0.75,1.0,length(vEye.xy)) - 0.10*smoothstep(0.2,0.8,vEye.y));
        vec3 iris = mix(vec3(0.23,0.085,0.022), vec3(0.030,0.012,0.008), smoothstep(-0.7,0.5,q.y/irisR));
        iris = mix(iris, vec3(0.012,0.006,0.005), smoothstep(0.82,0.98,d));
        iris = mix(iris, vec3(0.004), 1.0-smoothstep(0.62-w,0.62+w,d));
        diffuseColor.rgb = mix(iris, sclera, smoothstep(1.0-w,1.0+w,d)); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec2 e = vec2(vEye.x, vEye.y*aspect); vec2 q = e - gaze*vec2(0.15,0.15);
        float c1 = 1.0 - smoothstep(0.80,1.05, length((q - vec2(-0.22,0.33))/vec2(0.17,0.20)));
        float c2 = 1.0 - smoothstep(0.70,1.10, length((q - vec2(0.20,-0.20))/0.085));
        float open = step(0.0, vEye.z);
        totalEmissiveRadiance += open*smoothstep(0.9,1.1,length((vec2(vEye.x, vEye.y*aspect)-gaze*0.24)*vec2(1.0,0.9))/irisR)*vec3(0.075,0.080,0.095);
        totalEmissiveRadiance += open*(vec3(1.15,1.2,1.3)*c1 + vec3(0.45,0.5,0.6)*c2); }`);
  };
  m.customProgramCacheKey = () => 'eye';
  return m;
}
// an even line with tapered round ends, rebuilt on the surface when its key changes
function strokeGeometry(surf, pts, r0, end = 0.55) {
  const q = new THREE.Vector3(); const c = new THREE.CatmullRomCurve3(pts.map(([u, v, d]) => surf(u, v, d, q).clone()), false, 'centripetal');
  const rad = (t) => r0 * (end + (1 - end) * Math.sin(Math.min(1, Math.min(t, 1 - t) / 0.3) * Math.PI / 2));
  const tube = taperTube(c, rad, null, 64, 16).geometry;
  const caps = [0, 1].map((t) => { const s = new THREE.SphereGeometry(r0 * end, 16, 12); const p = c.getPointAt(t); s.translate(p.x, p.y, p.z); return s; });
  return merge([tube, ...caps]);
}
const span = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n * 2 - 1));
// filled patch between two curves v0(a) <= v1(a), a in [-1, 1]
function patch(o, surf, w, v0, v1, d) {
  if (!o.userData.flat) { o.geometry.dispose(); o.geometry = new THREE.PlaneGeometry(2, 2, 40, 6); o.userData.flat = true; }
  mapGeometry(o.geometry, surf, (p) => { const a = p.x, lo = v0(a), hi = v1(a); return [a * w, lo + (hi - lo) * (p.y * 0.5 + 0.5), d]; });
}

// The open eye is one patch whose outline IS the lid edge: two curves that always share their end points and leave them
// vertically, so it is a closed smooth oval at every lid position, and the lash is a stroke on that same curve.
const eyeDome = (x, y) => 0.04 * Math.sqrt(Math.max(0, 1 - x * x - y * y));
// One continuous lid path, u = 0 open ... 1 shut: both lids converge on a near-flat line (p), which then bends into its
// closed form (b), the happy arch (hp = 1) or the sleepy U. The lower lid rises curved, so no in-between is a flat half-lid.
function eyeShape({ u, hp, ht, lift }) {
  const L = (a, b) => a + (b - a) * hp;
  const v = Math.min(1, u / 0.95);
  const p = L(Math.min(1, u / 0.85), (v + smooth(0, 1, v)) / 2), b = L(smooth(0.6, 1, u), smooth(0.55, 1, u));
  const flat = L(-0.05, -0.15), mid = L(-0.2, 0.14), end = L(0.14, -0.40);
  const T = ht + (flat - ht) * p + (mid - flat) * b, B = -1 + (flat + 1) * p + (mid - flat) * b;
  const e = flat * p - L(0, 0.62) * Math.sin(Math.PI * p) * (1 - b) + (end - flat) * b, w = Math.max(p * p * p, b);
  const S = (x) => Math.sqrt(Math.max(0, 1 - x * x)) * (1 - w) + (1 - x * x) * w;
  const top = (x) => e + (T - e) * S(x), cheek = L(0, 0.52) * 4 * p * (1 - p);   // the cheek pushes the lower lid up in a curve
  const bot = (x) => Math.min(top(x), e + (B + cheek - e) * S(x) + (1 - p) * lift * (1 - x * x) ** 2);
  return { p, gap: top(0) - bot(0), top, bot };
}
function eyeBall(surf, mat, cx, cy, rx, ry) {
  const g = new THREE.PlaneGeometry(2, 2, 72, 32); g.setAttribute('eyeP', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
  const base = Float32Array.from(g.attributes.position.array), q = new THREE.Vector3(), n0 = new THREE.Vector3(), n1 = new THREE.Vector3();
  g.userData.shape = ({ top, bot, p: shut }) => { const dome = (x, y) => (1 - shut) * eyeDome(x, y);
    // (the dome flattens as the eye shuts, so it stays under the strokes)
    const p = g.attributes.position, e = g.attributes.eyeP, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { const x = Math.sin(base[i * 3] * Math.PI / 2), lo = bot(x), y = lo + (top(x) - lo) * (base[i * 3 + 1] * 0.5 + 0.5);
      const u = cx + x * rx, v = cy + y * ry; surf(u, v, 0.008 + dome(x, y), q); p.setXYZ(i, q.x, q.y, q.z); e.setXYZ(i, x, y, 0.1 + eyeDome(x, y));
      surf(u, v, 0, n0); surf(u, v, 0.05, n1); n1.sub(n0).normalize(); n1.x += 0.45 * x; n1.y += 0.45 * y; n1.normalize(); n.setXYZ(i, n1.x, n1.y, n1.z); }
    p.needsUpdate = e.needsUpdate = n.needsUpdate = true; };
  return new THREE.Mesh(g, mat);
}

export function makeFace(cfg, M) {
  const { surf, eyeX, eyeY, rx, ry, mouthY, mouthW, browY, sleeper } = cfg;
  const g = new THREE.Group(); const eyes = [];
  // matte face ink: a full specular lobe greyed the lines wherever they crossed a highlight
  const ink = new THREE.MeshPhysicalMaterial({ color: M.ink.color, roughness: 0.6, specularIntensity: 0.25 });
  const add = (o) => { o.userData.noShadow = true; o.receiveShadow = true; o.frustumCulled = false; o.key = ''; g.add(o); return o; };
  const part = (mat, geo = new THREE.BufferGeometry()) => add(new THREE.Mesh(geo, mat));
  const setStroke = (o, key, pts, r0, end) => { if (o.key === key) return; o.key = key; o.geometry.dispose(); o.geometry = strokeGeometry(surf, pts(), r0, end); };
  for (const side of [-1, 1]) {
    const uni = { gaze: { value: new THREE.Vector2() }, irisR: { value: 0.86 }, aspect: { value: ry / rx } };
    const eye = { uni, side, lash: part(ink) };
    if (!sleeper) { eye.ball = add(eyeBall(surf, eyeMaterial(uni), side * eyeX, eyeY, rx, ry)); eye.rim = part(ink); }
    eyes.push(eye);
  }
  const browL = part(ink), browR = part(ink), mouth = part(ink), lip = part(ink);
  // a little self-light so the red of an open mouth still reads on the shaded side of the body
  const red = (col, k) => new THREE.MeshStandardMaterial({ color: hex(col), roughness: 0.6, emissive: hex(col), emissiveIntensity: k });
  const inner = part(red('#6e1a18', 0.18)), tongue = part(red('#e4606c', 0.16));
  // blush: lit like the skin; the one on the shaded side gets more self-light so the two read as a pair
  const cheeks = [];
  for (const side of [-1, 1]) { const lit = side < 0;
    const bm = new THREE.MeshLambertMaterial({ color: hex(lit ? '#ff2f52' : '#ff4a62'), transparent: true, depthWrite: false, opacity: lit ? 0.46 : 0.54, emissive: hex(lit ? '#ff2f52' : '#ff4a62'), emissiveIntensity: (sleeper ? 0.2 : 0.05) + (lit ? 0 : 0.16), alphaMap: radialAlpha() });
    const o = part(bm, new THREE.BufferGeometry());
    o.place = (k) => { const key = k.toFixed(3); if (o.key === key) return; o.key = key; o.geometry.dispose();   // a raised cheek: up and a little fuller
      o.geometry = mapGeometry(new THREE.PlaneGeometry(2, 2, 32, 24), surf, (p) => [side * (eyeX + rx * 1.15) + p.x * rx * 1.1 * (1 + 0.08 * k), eyeY - ry * 1.42 + 0.028 * k + p.y * ry * 0.66, 0.006]); };
    o.place(0); cheeks.push(o); }

  g.pose = (P) => {
    for (const o of cheeks) o.place(P.cheer ?? 0);
    const happy = P.happy ?? 0, closed = sleeper ? 1 : Math.max(P.blink, happy), hp = happy / Math.max(closed, 1e-3);
    const b = P.brow ?? 0, pl = P.pleased ?? 0, sq = P.squint ?? 0;
    for (const { uni, side, lash, ball, rim } of eyes) {
      const cx = side * eyeX;
      if (sleeper) {   // two clean symmetrical arcs
        setStroke(lash, 'z', () => span(14, (a) => [cx + a * rx, eyeY - 0.012 - 0.062 * (1 - a * a), 0.015]), 0.020);
        continue;
      }
      uni.gaze.value.set(P.gazeX ?? 0, P.gazeY ?? 0);
      const ht = 0.92 - 0.24 * sq + 0.14 * (P.wide ?? 0), lift = 0.04 * pl + 0.20 * sq;
      const sh = eyeShape({ u: closed, hp, ht, lift }), key = `${closed.toFixed(4)}_${hp.toFixed(3)}_${ht.toFixed(3)}_${lift.toFixed(3)}`;
      ball.visible = sh.gap > 0.13; rim.visible = sh.p < 0.995;      // the two strokes cover a narrower slit, without specks
      if (ball.visible && ball.key !== key) { ball.key = key; ball.geometry.userData.shape(sh); }
      const edge = (f, extra) => () => span(32, (a) => { const x = Math.sin(a * Math.PI / 2), y = f(x); return [cx + x * rx, eyeY + y * ry, 0.014 + (1 - sh.p) * eyeDome(x, y) + extra]; });
      setStroke(lash, key, edge(sh.top, 0.002), 0.0165 + 0.0045 * sh.p, 0.55);
      if (rim.visible) setStroke(rim, key, edge(sh.bot, 0), 0.0075 + 0.0045 * sh.p * hp, 1);
    }
    // brows: clean parabolas; a = +1 is the outer end
    const h = (sleeper ? 0.032 : 0.048) + 0.2 * b, tilt = (sleeper ? 0.012 : 0.008) - 0.04 * sq;
    for (const [o, side] of [[browL, -1], [browR, 1]]) {
      setStroke(o, `${b.toFixed(4)}_${sq.toFixed(3)}`, () => span(10, (a) => [side * (eyeX + a * (sleeper ? 0.115 : 0.125)), browY + b + h * (0.6 - a * a) - tilt * a, 0.022]), sleeper ? 0.022 : 0.029);
    }
    const sm = P.smile ?? 0.5, op = P.mouthOpen ?? 0;
    if (sleeper) {
      // a small round sleeping mouth that breathes
      const rr = 0.032 + 0.020 * P.mouth, k = rr.toFixed(4), half = (a) => rr * 1.15 * Math.sqrt(Math.max(0, 1 - a * a));
      mouth.visible = false; tongue.visible = false;
      patch(inner, surf, rr, (a) => mouthY - half(a), (a) => mouthY + half(a), 0.008);
      setStroke(lip, k, () => span(24, (a) => { const q = a * Math.PI + Math.PI / 2; return [Math.cos(q) * rr, mouthY + Math.sin(q) * rr * 1.15, 0.010]; }), 0.013);
      return;
    }
    // open = a rounded D: gently curved top, round belly, thin lip line all round
    const o = smooth(0.05, 0.14, op), w = mouthW * (1 + 0.22 * pl * (1 - 0.5 * o) - o * (0.04 + 0.22 * op * (1 - pl)));
    const dip = (0.030 + 0.070 * sm) * (1 - 0.45 * o), deep = o * (0.075 + 0.11 * op);
    const top = (a) => mouthY + dip * (a * a - 0.55) + 0.02 * o;
    const bot = (a) => top(a) - deep * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(a), 2.2)), 0.6);
    const key = `${sm.toFixed(3)}_${op.toFixed(3)}_${pl.toFixed(3)}`, r = 0.023 - 0.010 * o;
    const along = (f) => () => span(32, (a) => { const x = Math.sin(a * Math.PI / 2); return [x * w, f(x), 0.017]; });
    setStroke(mouth, key, along(top), r, 0.55 + 0.45 * o);
    inner.visible = tongue.visible = lip.visible = o > 0;
    if (o > 0) {
      patch(inner, surf, w, bot, top, 0.009);
      const tb = (a) => bot(a * 0.72) + 0.006;
      patch(tongue, surf, w * 0.72, tb, (a) => tb(a) + Math.max(0, deep * 0.46 * Math.sqrt(Math.max(0, 1 - a * a)) - 0.004), 0.012);
      setStroke(lip, key, along(bot), r, 0.55 + 0.45 * o);
    }
  };
  return g;
}

function merge(list) {
  const pos = [], nor = [], idx = []; let off = 0;
  for (const g of list) { const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
    for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off); off += p.count; g.dispose(); }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setIndex(idx); return out;
}
let _ra = null;
export function radialAlpha() { if (_ra) return _ra; const n = 128, d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const r = Math.hypot(x / (n - 1) * 2 - 1, y / (n - 1) * 2 - 1); const a = Math.max(0, 1 - r * r); const v = 255 * a * a;
    d.set([v, v, v, 255], (y * n + x) * 4); }
  _ra = new THREE.DataTexture(d, n, n); _ra.magFilter = _ra.minFilter = THREE.LinearFilter; _ra.needsUpdate = true; return _ra; }

// squash/stretch + lean as one matrix about the foot: the foot itself never moves
export function footMatrix(group, x, y, z, yaw, s, lean, nod) {
  const w = 1 / Math.sqrt(s);
  const sh = new THREE.Matrix4().set(1, lean, 0, 0, 0, 1, 0, 0, 0, nod, 1, 0, 0, 0, 0, 1);
  group.matrix.makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationY(yaw)).multiply(sh).multiply(new THREE.Matrix4().makeScale(w, s, w));
  group.matrixWorldNeedsUpdate = true;
}

// ---------------------------------------------------------------- the lead kettle
const PROFILE = [[0.0, 0.0], [0.62, 0.0], [0.77, 0.008], [0.805, 0.06], [0.79, 0.115], [0.835, 0.135], [0.97, 0.24], [1.07, 0.46], [1.095, 0.70], [1.06, 0.95], [0.955, 1.19], [0.81, 1.37], [0.66, 1.475], [0.585, 1.505], [0.56, 1.545], [0.53, 1.55], [0.50, 1.52], [0.0, 1.50]];
export const BASE_TOP = 0.245;

// The blend between spout and body: for each angle round the spout a curve that leaves the tube along the tube and lands
// on the body along the body. Rebuilt as the spout wobbles.
function spoutFillet(curve, rad, pivot, mat, W = 0.13) {
  const body = latheSurface(PROFILE), NA = 128, NS = 20, Z = new THREE.Vector3(0, 0, 1);
  const g = new THREE.PlaneGeometry(1, 1, NA, NS), o = mesh(g, mat); o.key = null; o.frustumCulled = false;
  // texture coordinates at the body's own density (the plane's 0..1 would stretch the grain into streaks)
  for (let i = 0; i <= NS; i++) for (let j = 0; j <= NA; j++) g.attributes.uv.setXY(i * (NA + 1) + j, j / NA * 0.32, i / NS * 0.11);
  const radial = (p) => Math.hypot(p.x, p.z), t0 = new THREE.Vector3(), foot = new THREE.Vector3(), probe = new THREE.Vector3();
  const bodyR = (y) => radial(body(0, y, 0, probe));
  const onBody = (p, out) => { const a = Math.atan2(p.x, p.z); return body(a * bodyR(p.y), p.y, 0.0015, out); };
  const nrm = (p) => { const a = Math.atan2(p.x, p.z), u = a * bodyR(p.y);
    return body(u, p.y, 0.05, new THREE.Vector3()).sub(body(u, p.y, 0, new THREE.Vector3())).normalize(); };
  o.pose = (angle) => { const key = angle.toFixed(4); if (o.key === key) return; o.key = key;
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const tube = (t, a, out) => { const c = curve.getPointAt(t), d = curve.getTangentAt(t), r = rad(t) + 0.0012;
      const x = c.x - d.y * Math.cos(a) * r, y = c.y + d.x * Math.cos(a) * r;
      return out.set(pivot.x + x * ca - y * sa, pivot.y + x * sa + y * ca, Math.sin(a) * r); };
    const exit = (a) => { let lo = 0, hi = 0.9; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; tube(m, a, t0); if (radial(t0) < bodyR(t0.y)) lo = m; else hi = m; } return lo; };
    const cols = [], len = curve.getLength(), centre = new THREE.Vector3();
    for (let j = 0; j <= NA; j++) centre.add(tube(exit(j / NA * Math.PI * 2), j / NA * Math.PI * 2, new THREE.Vector3()));
    centre.divideScalar(NA + 1);
    const P = g.attributes.position, N = g.attributes.normal;
    for (let j = 0; j <= NA; j++) { const a = j / NA * Math.PI * 2, t = exit(a), Q = tube(t, a, new THREE.Vector3());
      const tA = Math.min(1, t + W / len), A = tube(tA, a, new THREE.Vector3()), back = tube(tA - 0.01, a, new THREE.Vector3()).sub(A).normalize();
      const n = nrm(Q), away = Q.clone().sub(centre); away.addScaledVector(n, -away.dot(n)).normalize();
      onBody(Q.clone().addScaledVector(away, W), foot); const F = foot.clone();
      const nF = nrm(F), flat = Q.clone().sub(F); flat.addScaledVector(nF, -flat.dot(nF)).normalize();   // along the body, not the chord into it
      const P1 = A.clone().addScaledVector(back, 0.6 * A.distanceTo(Q)), P2 = F.clone().addScaledVector(flat, 0.6 * F.distanceTo(Q));
      cols.push({ A, P1, P2, F, nA: tube(tA, a, new THREE.Vector3()).sub(tube(tA, a + Math.PI, t0).add(A).multiplyScalar(0.5)).normalize(), nF }); }
    for (let i = 0; i <= NS; i++) for (let j = 0; j <= NA; j++) { const s = i / NS, m = 1 - s, c = cols[j];
      const v = c.A.clone().multiplyScalar(m * m * m).addScaledVector(c.P1, 3 * m * m * s).addScaledVector(c.P2, 3 * m * s * s).addScaledVector(c.F, s * s * s);
      P.setXYZ(i * (NA + 1) + j, v.x, v.y, v.z); }
    g.computeVertexNormals();
    const v = new THREE.Vector3(), w = new THREE.Vector3();
    for (let i = 0; i <= NS; i++) for (let j = 0; j <= NA; j++) { const k = i * (NA + 1) + j, c = cols[j];
      v.fromBufferAttribute(N, k); if (v.dot(i < NS / 2 ? c.nA : c.nF) < 0) v.negate();
      if (i === 0) v.copy(c.nA); if (i === NS) v.copy(c.nF); if (j === 0 || j === NA) v.lerp(w.fromBufferAttribute(N, i * (NA + 1) + NA - j), 0.5).normalize();
      N.setXYZ(k, v.x, v.y, v.z); }
    P.needsUpdate = N.needsUpdate = true; g.computeBoundingSphere(); };
  o.pose(0);
  return o;
}

// a thin cool edge where the kettle's right side and the underside of its spout turn away, so it parts from what is behind;
// only the silhouette changes: anything facing the camera keeps its shade
function rimmed(base) {
  const m = base.clone();
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float away = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        float k = smoothstep(0.60, 0.90, away) * smoothstep(0.35, 0.75, max(normal.x, dot(normal.xy, vec2(0.82, -0.57)))) * smoothstep(0.15, 0.50, normal.x);
        totalEmissiveRadiance += vec3(0.070, 0.155, 0.37)*k; }`);
  };
  m.customProgramCacheKey = () => 'rim';
  return m;
}

export function makeLead(M) {
  const root = new THREE.Group(); root.matrixAutoUpdate = false;
  const skin = rimmed(M.orange);
  root.add(lathe(PROFILE, skin, 220, 160));
  root.add(mesh(new THREE.TorusGeometry(0.805, 0.028, 16, 160).rotateX(Math.PI / 2), M.orangeDeep, 0, 0.115, 0));
  // lid with a seam and a knob
  const lid = new THREE.Group(); lid.position.set(0, 1.545, 0); root.add(lid);
  lid.add(lathe([[0.0, -0.02], [0.50, -0.02], [0.545, 0.0], [0.548, 0.035], [0.52, 0.065], [0.43, 0.12], [0.27, 0.172], [0.12, 0.195], [0.0, 0.20]], M.orange));
  lid.add(mesh(new THREE.TorusGeometry(0.548, 0.014, 12, 128).rotateX(Math.PI / 2), M.ink, 0, -0.002, 0));
  lid.add(lathe([[0.0, 0.17], [0.085, 0.18], [0.075, 0.245], [0.135, 0.29], [0.15, 0.345], [0.11, 0.395], [0.0, 0.41]], M.black, 60, 64));
  // arched handle with mounts
  const handle = new THREE.Group(); handle.position.set(0, 1.30, -0.04); root.add(handle);
  const hc = new THREE.CatmullRomCurve3([[-0.84, -0.04, 0], [-0.93, 0.37, 0], [-0.70, 0.83, 0], [-0.30, 1.03, 0], [0, 1.07, 0], [0.30, 1.03, 0], [0.70, 0.83, 0], [0.93, 0.37, 0], [0.84, -0.04, 0]].map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  handle.add(taperTube(hc, (t) => 0.072 + 0.012 * Math.sin(Math.PI * t), M.orangeDeep, 140, 32));
  const grip = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => hc.getPointAt(0.34 + 0.32 * i / 8)));
  handle.add(taperTube(grip, (t) => 0.074 + 0.048 * Math.sqrt(1 - (1 - Math.min(1, Math.min(t, 1 - t) / 0.16)) ** 2), M.black, 200, 64));
  for (const s of [-1, 1]) {
    const mount = new THREE.Group(); mount.position.set(s * 0.84, 1.29, -0.04); mount.rotation.z = -s * 0.75; root.add(mount);
    mount.add(mesh(new THREE.CylinderGeometry(0.115, 0.15, 0.13, 48), M.orangeDeep, 0, 0, 0));
    mount.add(mesh(new THREE.TorusGeometry(0.105, 0.022, 12, 48).rotateX(Math.PI / 2), M.steel, 0, 0.07, 0));
    handle.add(mesh(new THREE.SphereGeometry(0.098, 32, 24), M.steel, s * 0.84, -0.03, 0));
  }
  // spout: wide flared root blending into the body, tapering to a rounded lip
  const spout = new THREE.Group(); spout.position.set(0.93, 0.62, 0); root.add(spout);
  const sc = new THREE.CatmullRomCurve3([[-0.22, -0.02, 0], [0.16, 0.05, 0], [0.42, 0.22, 0], [0.54, 0.48, 0], [0.63, 0.72, 0], [0.76, 0.85, 0]].map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const rad = (t) => 0.135 + 0.125 * Math.pow(1 - t, 1.7) + 0.13 * Math.exp(-Math.pow((t - 0.12) / 0.14, 2));
  spout.add(taperTube(sc, rad, skin, 100, 56));
  const tip = sc.getPointAt(1), dir = sc.getTangentAt(1);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  const lip = mesh(new THREE.TorusGeometry(0.118, 0.032, 20, 64), M.orange); lip.position.copy(tip); lip.quaternion.copy(q); spout.add(lip);
  const hole = mesh(new THREE.CircleGeometry(0.112, 48), M.ink); hole.position.copy(tip).addScaledVector(dir, 0.004); hole.quaternion.copy(q); spout.add(hole);
  const tipMark = new THREE.Object3D(); tipMark.position.copy(tip); spout.add(tipMark);
  const fillet = spoutFillet(sc, rad, spout.position, skin); root.add(fillet);

  const face = makeFace({ surf: latheSurface(PROFILE), eyeX: 0.335, eyeY: 0.91, rx: 0.182, ry: 0.228, mouthY: 0.535, mouthW: 0.19, browY: 1.225, skin: M.orange }, M);
  root.add(face);
  const marks = { bodyTop: new THREE.Object3D(), handleTop: new THREE.Object3D(), foot: new THREE.Object3D(), eyeL: new THREE.Object3D(), eyeR: new THREE.Object3D() };
  marks.bodyTop.position.set(0, 1.55, 0); root.add(marks.bodyTop, marks.foot); marks.handleTop.position.set(0, 1.07, 0); handle.add(marks.handleTop);
  const s = latheSurface(PROFILE); s(-0.335, 0.91, 0.06, marks.eyeL.position); s(0.335, 0.91, 0.06, marks.eyeR.position); root.add(marks.eyeL, marks.eyeR);
  shadowed(root);

  root.pose = (P) => {
    footMatrix(root, 0.12, BASE_TOP + P.y, 0.0, -0.09, P.s, P.lean, P.nod);
    lid.position.y = 1.545 + Math.max(0, P.lidUp, 0.548 * Math.sin(Math.hypot(P.lidTilt, P.lidTilt * 0.5)));   // rocks on its rim, never into the body
    lid.rotation.z = P.lidTilt; lid.rotation.x = P.lidTilt * 0.5;
    handle.rotation.x = P.handle; handle.rotation.z = -P.handle * 0.05;
    spout.rotation.z = P.spout; fillet.pose(P.spout);
    face.pose(P);
  };
  return { root, lid, marks: { ...marks, lid, spoutTip: tipMark } };
}

// ---------------------------------------------------------------- base
export function makeBase(M) {
  const g = new THREE.Group();
  g.add(lathe([[0.0, 0.0], [0.90, 0.0], [0.97, 0.015], [0.985, 0.08], [0.955, 0.17], [0.90, 0.215], [0.855, 0.228], [0.845, 0.245]], M.black));
  const disc = new THREE.CircleGeometry(0.846, 160).rotateX(-Math.PI / 2).translate(0, BASE_TOP, 0);
  { const p = disc.attributes.position, uv = disc.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 0.35, p.getZ(i) * 0.35); }
  const top = mesh(disc, M.black); g.add(top);
  // the kettle's shadow on the plate, by its height: tight and dark as it lands, wider-edged and paler at the top of the hop
  const drop = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { h: { value: 0 } },
    vertexShader: `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec2 vP; uniform float h;
      void main(){ float r = 0.74 - 0.16*h, soft = 0.08 + 0.17*h, d = length(vP*vec2(1.0, 1.06));
        gl_FragColor = vec4(0.0, 0.0, 0.0, (0.84 - 0.18*h)*(1.0 - smoothstep(r - soft, r + soft, d))*(1.0 - smoothstep(0.815, 0.84, length(vP)))); }` });
  const shade = mesh(new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2).translate(0, BASE_TOP + 0.001, 0), drop); shade.userData.noShadow = true; g.add(shade);
  g.add(mesh(new THREE.TorusGeometry(0.975, 0.016, 12, 160).rotateX(Math.PI / 2), M.steel, 0, 0.07, 0));
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: hex('#ff8a2a'), emissiveIntensity: 5 });
  const a = 0.36; const led = mesh(new THREE.SphereGeometry(0.043, 24, 16), ledMat, Math.sin(a) * 0.975, 0.128, Math.cos(a) * 0.975); g.add(led);
  const bez = mesh(new THREE.TorusGeometry(0.058, 0.014, 10, 40), M.steel, led.position.x, led.position.y, led.position.z); bez.rotation.y = a; g.add(bez);
  shadowed(g); led.castShadow = false; top.receiveShadow = false;   // the cast shadow left a wedge; `shade` stands for it
  return { root: g, led, ledMat, shadeH: drop.uniforms.h };
}

// ---------------------------------------------------------------- the sleeping toaster
export function makeSleeper(M, sticker) {
  const root = new THREE.Group(); root.matrixAutoUpdate = false;
  // one low rounded plinth; the body is set down into it
  const foot = lathe([[0.0, 0.0], [0.93, 0.0], [0.99, 0.04], [1.0, 0.16], [0.97, 0.26], [0.90, 0.305], [0.0, 0.31]], M.black, 48, 96);
  // squarish footprint like the body's own: under an oval one the belly bulged past the rim and left notches
  const squarish = (o) => { const g = o.geometry.rotateY(Math.PI), p = g.attributes.position;   // turns the seam to the back
    for (let j = 0; j < p.count; j++) { const x = p.getX(j), z = p.getZ(j), r = Math.hypot(x, z); if (r) { const k = r / Math.cbrt(Math.abs(x) ** 3 + Math.abs(z) ** 3); p.setXYZ(j, x * k * 0.85, p.getY(j), z * k * 0.53); } }
    g.computeVertexNormals(); root.add(o); };
  squarish(foot);
  squarish(mesh(new THREE.TorusGeometry(0.995, 0.017, 12, 160).rotateX(Math.PI / 2).translate(0, 0.085, 0), M.steel));
  const top = new THREE.Group(); top.position.y = -0.09; root.add(top);
  // warm amber bounce from below and in front, in the material: a lamp bright enough to do it printed a dot on the kettle
  const butter = M.butter.clone();
  butter.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
    reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.30, 0.13, 0.015) * pow(clamp(dot(geometryNormal, vec3(0.34, -0.42, 0.84)) * 0.6 + 0.4, 0.0, 1.0), 1.5);`); };
  butter.customProgramCacheKey = () => 'butter';
  const body = mesh(pillowGeometry(), butter); top.add(body);
  // smooth steel for the thin trim: the brushed maps broke its highlight into dots
  const trim = M.steel.clone(); trim.normalMap = null; trim.roughnessMap = null; trim.roughness = 0.34;
  if (sticker) { root.matrix.identity(); const pos = pillowSurface(-0.60, 1.21, 0, new THREE.Vector3());
    const n = pillowNormal(pos.x, pos.y, pos.z, new THREE.Vector3()); pos.y += top.position.y; addSticker(root, body, pos, n, 0.33); }
  const tube = (pts, r, m, n = 96) => top.add(taperTube(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal'), () => r, m, n, 16));
  // slots follow the curved top
  const L = 0.56, hw = 0.062, half = (x) => hw * Math.sqrt(Math.max(0, 1 - (Math.max(0, Math.abs(x) - (L - hw)) / hw) ** 2));
  for (const s of [-1, 1]) {
    const zc = s * 0.19;
    const g = new THREE.PlaneGeometry(2 * L, 2, 80, 4).rotateX(-Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = zc + p.getZ(i) * half(x); p.setXYZ(i, x, pillowTop(x, z) + 0.008, z); }
    g.computeVertexNormals(); top.add(mesh(g, M.ink));
    const rim = [];
    for (const q of [1, -1]) for (let i = 0; i <= 40; i++) { const x = q * L * Math.cos(Math.PI * i / 40), z = zc - q * half(x); rim.push([x, pillowTop(x, z) + 0.012, z]); }
    rim.splice(41, 1); rim.pop(); rim.push(rim[0]);
    tube(rim, 0.027, trim, 220);
  }
  // lever on the left side
  const sideX = (y) => -PW * Math.cbrt(1 - Math.abs((y - PY) / PH) ** 3);
  tube(Array.from({ length: 9 }, (_, i) => { const y = 0.66 + 0.40 * i / 8; return [sideX(y) - 0.018, y, 0.02]; }), 0.032, M.ink);
  top.add(rbox(0.12, 0.11, 0.22, 0.045, M.steel, sideX(0.98) - 0.03, 0.98, 0.02));
  const kp = pillowSurface(0.37, 0.57, 0.025, new THREE.Vector3()), knob = mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.08, 40).rotateX(Math.PI / 2), M.steel);
  knob.position.copy(kp); knob.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), pillowNormal(kp.x, kp.y, kp.z, new THREE.Vector3())); top.add(knob);
  const face = makeFace({ surf: pillowSurface, eyeX: 0.34, eyeY: 0.95, rx: 0.15, ry: 0.17, mouthY: 0.66, mouthW: 0.14, browY: 1.18, skin: M.butter, sleeper: true }, M);
  top.add(face);
  shadowed(root);
  root.pose = (P) => { footMatrix(root, -1.72, 0, -0.95, 0.20, P.s, P.lean, 0); face.pose(P); };
  return { root };
}
