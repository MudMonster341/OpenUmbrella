// The two characters: kettle (lead) and toaster (sleeper), with faces built on their surfaces.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { hex } from './materials.js';
import { addSticker } from './extras.js';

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
export const planeSurface = (z) => (u, v, d, out) => out.set(u, v, z + d);

function mapGeometry(g, surf, fn) { const p = g.attributes.position, v = new THREE.Vector3(), q = new THREE.Vector3();
  if (!g.userData.base) g.userData.base = Float32Array.from(p.array);
  const b = g.userData.base;
  for (let i = 0; i < p.count; i++) { v.set(b[i * 3], b[i * 3 + 1], b[i * 3 + 2]); const [u, vv, d] = fn(v); surf(u, vv, d, q); p.setXYZ(i, q.x, q.y, q.z); }
  p.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); return g; }

// lids shade like the skin under them (body normals), so a closed eye is not a glued-on egg
function skinNormals(g, surf, fn) { const b = g.userData.base, n = g.attributes.normal, v = new THREE.Vector3(), a = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) { v.set(b[i * 3], b[i * 3 + 1], b[i * 3 + 2]); const [u, vv] = fn(v); surf(u, vv, 0, a); surf(u, vv, 0.05, c); c.sub(a).normalize(); n.setXYZ(i, c.x, c.y, c.z); }
  n.needsUpdate = true; return g; }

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
// eyelid: a slightly larger shell, only visible above the upper lid line / below the lower one
function lidMaterial(base, uni) {
  const m = base.clone(); m.roughnessMap = null; m.normalMap = null; m.roughness = base.roughness * 0.85; m.side = THREE.FrontSide;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 eyeP; varying vec3 vEye;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEye = eyeP;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vEye; uniform float lidUp, lidUpC, lidLo, lidLoC;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float x2 = vEye.x*vEye.x;
        float up = vEye.y - (lidUp + lidUpC*x2), lo = (lidLo + lidLoC*x2) - vEye.y;
        if (up < 0.0 && lo < 0.0) discard;
        float lash = max((1.0-smoothstep(0.07,0.11,up))*step(0.0,up), (1.0-smoothstep(0.02,0.05,lo))*step(0.0,lo)*0.35);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045,0.012,0.008), lash); }`);
  };
  m.customProgramCacheKey = () => 'lid';
  return m;
}

export function makeFace(cfg, M) {
  const { surf, eyeX, eyeY, rx, ry, mouthY, mouthW, browY, skin, sleeper } = cfg;
  const g = new THREE.Group(); const eyes = [];
  for (const side of [-1, 1]) {
    const uni = { gaze: { value: new THREE.Vector2() }, irisR: { value: 0.86 }, aspect: { value: ry / rx },
      lidUp: { value: 1.2 }, lidUpC: { value: -0.16 }, lidLo: { value: -1.3 }, lidLoC: { value: 0 } };
    const at = (s, depth, sink) => (p) => [side * eyeX + p.x * rx * s, eyeY + p.y * ry * s, p.z * depth - sink];
    if (!sleeper) {
      const ball = mesh(mapGeometry(unitSphere(), surf, at(1, 0.072, 0.022)), eyeMaterial(uni)); ball.userData.noShadow = true; ball.receiveShadow = true; g.add(ball);
      const rim = mesh(mapGeometry(unitSphere(), surf, at(1.045, 0.040, 0.026)), M.ink); rim.userData.noShadow = true; rim.receiveShadow = true; g.add(rim);
    }
    const lidAt = at(sleeper ? 1.0 : 1.13, sleeper ? 0.045 : 0.085, 0.02);
    const lid = mesh(skinNormals(mapGeometry(unitSphere(), surf, lidAt), surf, lidAt), lidMaterial(skin, uni));
    lid.userData.noShadow = true; lid.receiveShadow = true; g.add(lid);
    eyes.push({ uni, side });
  }
  // brows and mouth: tubes rebuilt on the surface when their parameters change
  const stroke = (mat) => { const o = new THREE.Mesh(new THREE.BufferGeometry(), mat); o.userData.noShadow = true; o.receiveShadow = true; o.key = ''; g.add(o); return o; };
  const setStroke = (o, key, pts, r0, taper) => {
    if (o.key === key) return; o.key = key; o.geometry.dispose();
    const q = new THREE.Vector3(); const c = new THREE.CatmullRomCurve3(pts.map(([u, v, d]) => surf(u, v, d, q).clone()));
    const parts = taperTube(c, (t) => r0 * (taper + (1 - taper) * Math.sin(Math.PI * (0.06 + 0.88 * t))), mat0, 32, 12).geometry;
    // round end caps
    const caps = [0, 1].map((t) => { const s = new THREE.SphereGeometry(r0 * (taper + (1 - taper) * Math.sin(Math.PI * 0.06)), 12, 10); const p = c.getPointAt(t); s.translate(p.x, p.y, p.z); return s; });
    o.geometry = merge([parts, ...caps]);
  };
  const mat0 = M.ink;
  const browL = stroke(M.ink), browR = stroke(M.ink), mouth = stroke(M.ink);
  const tongue = mesh(unitSphere(), M.mouthIn); tongue.userData.noShadow = true; tongue.receiveShadow = true; g.add(tongue);
  // blush
  const bm = new THREE.MeshBasicMaterial({ color: hex('#ff4f66'), transparent: true, depthWrite: false, opacity: 0.34, alphaMap: radialAlpha() });
  for (const side of [-1, 1]) { const c = new THREE.PlaneGeometry(2, 2, 16, 12);
    const o = mesh(mapGeometry(c, surf, (p) => [side * (eyeX + rx * 1.05) + p.x * rx * 0.95, eyeY - ry * 1.12 + p.y * ry * 0.48, 0.006]), bm); o.userData.noShadow = true; g.add(o); }

  g.pose = (P) => {
    const happy = P.happy ?? 0, closed = sleeper ? 1 : Math.max(P.blink, happy), hp = happy / Math.max(closed, 1e-3), shut = Math.min(1, closed / 0.93);   // nearly shut counts as shut: a hair-thin gap flickers white ticks
    for (const { uni, side } of eyes) {
      uni.gaze.value.set(P.gazeX ?? 0, P.gazeY ?? 0);
      if (sleeper) { uni.lidUp.value = -0.34; uni.lidUpC.value = 0.45; uni.lidLo.value = -0.34 + 0.001; uni.lidLoC.value = 0.45; continue; }
      const open = 0.68 - 0.20 * (P.squint ?? 0) + 0.40 * (P.wide ?? 0) + 0.05 * (P.pleased ?? 0);
      const meet = -0.18 + 0.30 * hp, arc = 0.30 - 0.78 * hp;          // happy eyes close as an upward arc
      uni.lidUp.value = open + (meet - open) * shut; uni.lidUpC.value = -0.14 + (0.14 + arc) * shut;
      const lo = -1.12 + 0.28 * (P.pleased ?? 0) + 0.22 * (P.squint ?? 0);
      uni.lidLo.value = lo + (meet + 0.002 - lo) * shut; uni.lidLoC.value = -0.20 * (P.pleased ?? 0) * (1 - shut) + arc * shut;
    }
    const b = P.brow ?? 0, k = b.toFixed(4);
    for (const [o, side] of [[browL, -1], [browR, 1]]) {
      const x = side * eyeX, y = browY + b;
      setStroke(o, k, [[x - 0.12 * side, y - 0.012 - b * 0.15, 0.02], [x, y + 0.035 + b * 0.25, 0.026], [x + 0.12 * side, y - 0.005, 0.02]], sleeper ? 0.022 : 0.030, 0.45);
    }
    const sm = P.smile ?? 0.5, op = P.mouthOpen ?? 0;
    if (sleeper) {
      const rr = 0.028 + 0.022 * P.mouth;
      tongue.visible = true; mouth.visible = false;
      mapGeometry(tongue.geometry, surf, (p) => [p.x * rr * 1.1, mouthY + p.y * rr * 1.25, p.z * 0.02]);
      return;
    }
    const w = mouthW * (1 - 0.25 * op), dip = 0.035 + 0.075 * sm;
    setStroke(mouth, `${sm.toFixed(3)}_${op.toFixed(3)}`, [-1, -0.6, -0.2, 0.2, 0.6, 1].map((a) => [a * w, mouthY + dip * (a * a - 0.55) - op * 0.012 * (1 - a * a), 0.014]), 0.026, 0.6);
    tongue.visible = op > 0.03;
    if (tongue.visible) mapGeometry(tongue.geometry, surf, (p) => { const uu = p.x * w * 0.72; const a = uu / w;
      const lip = mouthY + dip * (a * a - 0.55); const h = op * 0.17 * Math.sqrt(Math.max(0, 1 - p.x * p.x));
      return [uu, lip - h * 0.5 + p.y * h * 0.5, p.z * 0.02 - 0.004]; });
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

export function makeLead(M) {
  const root = new THREE.Group(); root.matrixAutoUpdate = false;
  root.add(lathe(PROFILE, M.orange, 220, 160));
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
  handle.add(taperTube(grip, (t) => 0.082 + 0.040 * Math.min(1, Math.sin(Math.PI * t) * 3), M.black, 60, 32));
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
  spout.add(taperTube(sc, rad, M.orange, 100, 56));
  const tip = sc.getPointAt(1), dir = sc.getTangentAt(1);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  const lip = mesh(new THREE.TorusGeometry(0.118, 0.032, 20, 64), M.orange); lip.position.copy(tip); lip.quaternion.copy(q); spout.add(lip);
  const hole = mesh(new THREE.CircleGeometry(0.112, 48), M.ink); hole.position.copy(tip).addScaledVector(dir, 0.004); hole.quaternion.copy(q); spout.add(hole);
  const tipMark = new THREE.Object3D(); tipMark.position.copy(tip); spout.add(tipMark);

  const face = makeFace({ surf: latheSurface(PROFILE), eyeX: 0.335, eyeY: 0.91, rx: 0.182, ry: 0.228, mouthY: 0.535, mouthW: 0.19, browY: 1.225, skin: M.orange }, M);
  root.add(face);
  const marks = { bodyTop: new THREE.Object3D(), handleTop: new THREE.Object3D(), foot: new THREE.Object3D(), eyeL: new THREE.Object3D(), eyeR: new THREE.Object3D() };
  marks.bodyTop.position.set(0, 1.55, 0); root.add(marks.bodyTop, marks.foot); marks.handleTop.position.set(0, 1.07, 0); handle.add(marks.handleTop);
  const s = latheSurface(PROFILE); s(-0.335, 0.91, 0.06, marks.eyeL.position); s(0.335, 0.91, 0.06, marks.eyeR.position); root.add(marks.eyeL, marks.eyeR);
  shadowed(root);

  root.pose = (P) => {
    footMatrix(root, 0.12, BASE_TOP + P.y, 0.0, -0.09, P.s, P.lean, P.nod);
    lid.position.y = 1.545 + Math.max(0, P.lidUp); lid.rotation.z = P.lidTilt; lid.rotation.x = P.lidTilt * 0.5;
    handle.rotation.x = P.handle; handle.rotation.z = -P.handle * 0.05;
    spout.rotation.z = P.spout;
    face.pose(P);
  };
  return { root, lid, marks: { ...marks, lid, spoutTip: tipMark } };
}

// ---------------------------------------------------------------- base
export function makeBase(M) {
  const g = new THREE.Group();
  g.add(lathe([[0.0, 0.0], [0.90, 0.0], [0.97, 0.015], [0.985, 0.08], [0.955, 0.17], [0.90, 0.215], [0.855, 0.228], [0.845, 0.245], [0.0, 0.245]], M.black));
  g.add(mesh(new THREE.TorusGeometry(0.975, 0.016, 12, 160).rotateX(Math.PI / 2), M.steel, 0, 0.07, 0));
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: hex('#ff8a2a'), emissiveIntensity: 5 });
  const a = 0.36; const led = mesh(new THREE.SphereGeometry(0.043, 24, 16), ledMat, Math.sin(a) * 0.975, 0.128, Math.cos(a) * 0.975); g.add(led);
  const bez = mesh(new THREE.TorusGeometry(0.058, 0.014, 10, 40), M.steel, led.position.x, led.position.y, led.position.z); bez.rotation.y = a; g.add(bez);
  shadowed(g); led.castShadow = false;
  return { root: g, led, ledMat };
}

// ---------------------------------------------------------------- the sleeping toaster
export function makeSleeper(M, sticker) {
  const root = new THREE.Group(); root.matrixAutoUpdate = false;
  const W = 1.95, H = 1.55, D = 1.15;
  root.add(rbox(W * 0.94, 0.16, D * 0.94, 0.07, M.black, 0, 0.09, 0));
  const body = rbox(W, H - 0.16, D, 0.42, M.butter, 0, 0.16 + (H - 0.16) / 2, 0, 12); root.add(body);
  if (sticker) { root.matrix.identity(); const n = new THREE.Vector3(-0.45, 0.45, 0.77).normalize();   // upper left front corner
    addSticker(root, body, new THREE.Vector3(-W / 2 + 0.30, H - 0.29, D / 2 - 0.13), n, 0.36); }
  for (const s of [-1, 1]) { root.add(rbox(1.25, 0.05, 0.19, 0.024, M.steel, 0, H - 0.0, s * 0.22)); root.add(rbox(1.12, 0.04, 0.10, 0.018, M.ink, 0, H + 0.018, s * 0.22)); }
  root.add(rbox(0.07, 0.45, 0.16, 0.03, M.black, -W / 2 - 0.005, 0.80, 0));
  root.add(rbox(0.2, 0.11, 0.24, 0.045, M.steel, -W / 2 - 0.09, 0.98, 0));
  const knob = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.09, 40).rotateX(Math.PI / 2), M.steel, 0.55, 0.40, D / 2 + 0.02); root.add(knob);
  const face = makeFace({ surf: planeSurface(D / 2 - 0.004), eyeX: 0.36, eyeY: 0.93, rx: 0.17, ry: 0.19, mouthY: 0.58, mouthW: 0.14, browY: 1.20, skin: M.butter, sleeper: true }, M);
  root.add(face);   // centred: an eye over the rounded corner got a dark flat-lid bite out of the lit side
  shadowed(root);
  // the front is nearly edge-on to the moon: the shadow-map test there is all-or-nothing and drew a hard rectangle across one
  // lid. Unshadowed, the face falls off smoothly round the corner by its own shading, lids and body alike.
  root.traverse((m) => { if (m.isMesh) m.receiveShadow = false; });
  root.pose = (P) => { footMatrix(root, -1.72, 0, -0.95, 0.20, P.s, P.lean, 0); face.pose(P); };
  return { root };
}
