/* pixel3d.js - L3: low-res 3D rendered as pixel art (three.js, MIT, loaded from jsDelivr at run time).
   Pipeline per frame: (1) colour pass into a W x H render target, nearest, no anti-aliasing, with a stepped-lighting shader that outputs
   ONLY palette colours (a 5-colour ramp per material, 3-4 light bands, a rim on the sun-facing edge); (2) a data pass (view depth, view
   normal, material id) into a float target; (3) CPU: sky/clouds from the shared 2D sky, sea glints, a 1-art-pixel ink outline from depth and
   normal edges, the face as a 2D sprite billboarded to the kettle, then every pixel snapped to the palette.
   The camera orbit angle is quantised (0.5 deg) so the picture does not shimmer. Characters are named by role (hero); no story names. */
import * as THREE from "three";

const W = 216, H = 384;
let R, scene, camera, rtC, rtD, cfg, pal, palMap, sky, hero, parts = {}, uni, shadow, TLn, sunX;
const bufC = new Uint8Array(W * H * 4), bufD = new Float32Array(W * H * 4);
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return new THREE.Vector3((n >> 16) & 255, (n >> 8) & 255, n & 255).multiplyScalar(1 / 255); };
let PH = {};   // palette by name -> hex string

/* ------------------------------------------------------------------ shaders */
const GLSL_COMMON = `
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float bayer4(vec2 p){ ivec2 q = ivec2(mod(p, 4.0)); int i = q.x + q.y * 4;
  float m[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.); return (m[i] + 0.5) / 16.0; }
`;
const VERT = `
uniform float uTime; uniform float uSway;
attribute float aPhase; attribute float aH;
varying vec3 vN; varying vec3 vW; varying vec3 vLP; varying vec2 vUv;
void main(){
  vec3 p = position;
  if (uSway > 0.5) { p.x += sin(uTime * 1.7 + aPhase) * 0.10 * aH * aH; p.z += cos(uTime * 1.3 + aPhase) * 0.05 * aH * aH; }
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vW = wp.xyz; vLP = position; vUv = uv;
  vN = normalize(transpose(inverse(mat3(modelMatrix))) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FRAG_RAMP = GLSL_COMMON + `
uniform int uMode; uniform vec3 uRamp[5]; uniform vec3 uLight; uniform float uNoise, uRim, uBreath, uId, uMoss, uRibs, uHasH, uHeightLift;
uniform vec3 uMossA, uMossB; uniform float uBias;
varying vec3 vN; varying vec3 vW; varying vec3 vLP; varying vec2 vUv;
void main(){
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  if (uMode == 1) { vec3 vn = normalize((viewMatrix * vec4(N, 0.0)).xyz); gl_FragColor = vec4(length(cameraPosition - vW), vn.x, vn.y, uId); return; }
  float d = dot(N, uLight) + uBias + uHeightLift * (vUv.y - 0.5) * 2.0;
  if (uNoise > 0.0) d += (hash(floor(vW.xz / 0.09) + floor(vW.y / 0.09) * 17.0) - 0.5) * uNoise;
  float b = 0.03 * uBreath;
  float chk = mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0);
  int idx = 1;
  if (d > 0.28 + b) idx = 2;
  if (d > 0.76 + b) { idx = 3; if (abs(d - (0.76 + b)) < 0.07 && chk > 0.5) idx = 2; }
  if (d < -0.30 - b) idx = 0;
  if (N.y < -0.62 && idx == 0) idx = 1;
  if (d > 0.965) idx = 4;
  float nzv = dot(N, V);
  if (uRim > 0.5 && nzv < 0.30 && (N.x * 0.75 + N.y * 0.66) > 0.50 && d > -0.1) idx = 4;
  vec3 col = uRamp[idx];
  if (uRibs > 0.5) {
    float a = atan(vLP.z, vLP.x); float s;
    if (uRibs < 1.5) s = sin(a * 9.0); else s = sin(a + vLP.y * 22.0);
    if (s > 0.55) col = uRamp[max(idx - 1, 0)];
  }
  if (uMoss > 0.5 && N.y > 0.72) {
    float m = hash(floor(vW.xz * 1.5)) * 0.5 + 0.5 * step(0.0, sin(vW.x * 0.9 + 1.0) * sin(vW.z * 0.8));
    if (vW.x < uMoss && m > 0.55) col = (m > 0.85 && d > 0.3) ? uMossB : uMossA;
  }
  gl_FragColor = vec4(col, 1.0);
}`;
const FRAG_GROUND = GLSL_COMMON + `
uniform int uMode; uniform float uTQ; uniform vec3 uSea[7]; uniform vec3 uSand[4]; uniform vec3 uC[10];
varying vec3 vN; varying vec3 vW; varying vec3 vLP; varying vec2 vUv;
float shoreZ(float x){ return -18.0 + 0.9 * sin(x * 0.30 + 0.8 + uTQ * 0.5) + 0.5 * sin(x * 0.85 + 2.0) + 1.2 * sin(6.2832 * uTQ / 4.2); }
void main(){
  float zS = shoreZ(vW.x); float dz = zS - vW.z; bool sea = dz > 0.0;
  if (uMode == 1) { gl_FragColor = vec4(length(cameraPosition - vW), 0.0, 1.0, sea ? 4.0 : 3.0); return; }
  vec2 fc = gl_FragCoord.xy; float bay = bayer4(fc); float rnd = hash(fc * 0.731 + 3.1); float rnd2 = hash(fc * 1.37 + 9.7);
  vec3 col;
  if (sea) {
    float v = pow(clamp(dz / 80.0, 0.0, 1.0), 0.55);
    int i = int(clamp(floor(v * 6.0 + bay - 0.3), 0.0, 6.0));
    col = uSea[i];
    // two slow wave crests creeping toward the shore, stepped
    for (int k = 0; k < 2; k++) {
      float ph = fract(uTQ * 0.11 + 0.5 * float(k)); float zc = zS - 3.0 - ph * 26.0;
      if (abs(vW.z - zc) < 0.35 + 0.2 * ph && hash(vec2(floor(vW.x * 0.45 + float(k) * 13.0), float(k))) < 0.55) col = uC[0];
    }
    if (dz < 0.45) col = uC[1];
    else if (dz < 1.5 && rnd < 0.72 - 0.15 * dz / 0.4) col = uC[1];
    else if (dz > 1.5 && dz < 4.0 && rnd2 < 0.2) col = uC[0];
  } else {
    float wd = -dz;                                   // distance inland from the waterline
    float t = clamp((vW.z + 8.0) / 16.0, 0.0, 1.2);
    float val = t * 1.1 + (rnd - 0.5) * 0.7;
    int si = val < 0.10 ? 0 : (val < 0.62 ? 1 : (val < 1.15 ? 2 : 3));
    col = uSand[si];
    if (wd < 8.0) {
      vec3 wetc = wd < 0.5 ? uC[2] : (wd < 2.3 ? uC[3] : uC[4]);
      if (wd > 1.4 && wd < 8.0 && hash(floor(vec2(vW.x * 1.5, wd * 2.4))) < 0.12 && hash(vec2(floor(vW.x * 0.6), 4.0)) < 0.6) wetc = uC[5];
      float fade = clamp((8.0 - wd) / 2.6, 0.0, 1.0);
      if (rnd2 < fade + 0.05) col = wetc;
      if (wd < 0.45 && rnd < 0.7) col = uC[2];
      if (wd > 1.0 && wd < 8.0 && hash(floor(vW.xz * 3.0)) < 0.012) col = uC[1];
    }
  }
  gl_FragColor = vec4(col, 1.0);
}`;
const FRAG_FLAT = GLSL_COMMON + `
uniform int uMode; uniform vec3 uCol; uniform vec3 uCol2; uniform float uId; uniform float uDisc;
varying vec3 vN; varying vec3 vW; varying vec3 vLP; varying vec2 vUv;
void main(){
  vec2 q = vUv * 2.0 - 1.0; float rr = dot(q, q);
  vec3 col = uCol;
  if (uDisc > 0.5) { if (rr > 1.0) discard; if (rr > 0.55) { if (mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) > 0.5) discard; col = uCol2; } }
  if (uMode == 1) { gl_FragColor = vec4(length(cameraPosition - vW), 0.0, 1.0, uId); return; }
  gl_FragColor = vec4(col, 1.0);
}`;

function shared() {
  return { uMode: { value: 0 }, uLight: { value: new THREE.Vector3(0.55, 0.62, 0.56).normalize() }, uBreath: { value: 0 }, uTime: { value: 0 }, uTQ: { value: 0 } };
}
function ramp(names) { return names.map((n) => rgb(PH[n])); }
function mk(names, o = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG_RAMP, side: o.double ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: Object.assign({
      uRamp: { value: ramp(names) }, uNoise: { value: o.noise || 0 }, uRim: { value: o.rim ? 1 : 0 }, uId: { value: o.id || 5 }, uMoss: { value: o.moss || 0 },
      uMossA: { value: rgb(PH.green1) }, uMossB: { value: rgb(PH.green2) }, uRibs: { value: o.ribs || 0 }, uSway: { value: o.sway ? 1 : 0 }, uHasH: { value: 0 }, uHeightLift: { value: o.lift || 0 }, uBias: { value: o.bias || 0 },
      uBreath: uni.uBreath, uMode: uni.uMode, uLight: uni.uLight, uTime: uni.uTime,
    }),
  });
}
function mkFlat(hex, hex2, id, disc) {
  return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG_FLAT, side: THREE.DoubleSide, uniforms: { uMode: uni.uMode, uTime: uni.uTime, uSway: { value: 0 }, uCol: { value: rgb(hex) }, uCol2: { value: rgb(hex2 || hex) }, uId: { value: id }, uDisc: { value: disc ? 1 : 0 } } });
}

/* ------------------------------------------------------------------ helpers: seeded random, geometry */
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function jitter(geo, amp, seed, flatTop) {
  const r = rng(seed); let g = geo.toNonIndexed(); const p = g.attributes.position; const map = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = p.getX(i).toFixed(3) + "," + p.getY(i).toFixed(3) + "," + p.getZ(i).toFixed(3);
    if (!map.has(k)) map.set(k, [(r() - 0.5) * amp, (r() - 0.5) * amp * (flatTop ? 0.15 : 1), (r() - 0.5) * amp]);
    const j = map.get(k); p.setXYZ(i, p.getX(i) + j[0], p.getY(i) + j[1], p.getZ(i) + j[2]);
  }
  g.computeVertexNormals(); return g;
}
function taperTube(pts, radii, segs = 14, rad = 12) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const pos = [], nor = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, c = curve.getPoint(t), T = curve.getTangent(t).normalize();
    const n1 = new THREE.Vector3(0, 0, 1), n2 = new THREE.Vector3().crossVectors(T, n1).normalize();
    const ri = radii[0] + (radii[1] - radii[0]) * t;
    for (let a = 0; a < rad; a++) {
      const an = (a / rad) * Math.PI * 2, d = n1.clone().multiplyScalar(Math.cos(an)).add(n2.clone().multiplyScalar(Math.sin(an)));
      pos.push(c.x + d.x * ri, c.y + d.y * ri, c.z + d.z * ri); nor.push(d.x, d.y, d.z);
    }
  }
  for (let i = 0; i < segs; i++) for (let a = 0; a < rad; a++) {
    const a2 = (a + 1) % rad, v0 = i * rad + a, v1 = i * rad + a2, v2 = (i + 1) * rad + a, v3 = (i + 1) * rad + a2;
    idx.push(v0, v2, v1, v1, v2, v3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
function bladeGeo(blades) {
  const pos = [], nor = [], ph = [], hh = [], idx = []; let base = 0;
  for (const b of blades) {
    const S = 7;
    for (let i = 0; i <= S; i++) {
      const f = i / S, w = b.w * Math.pow(1 - f, 0.8) + 0.012;
      const cx = b.x + b.lean * f * f * b.h, y = f * b.h, cz = b.z + f * f * b.bend;
      const dx = Math.cos(b.rot), dz = Math.sin(b.rot);
      pos.push(cx - dx * w, y, cz - dz * w, cx + dx * w, y, cz + dx * 0 + dz * w);
      const nx = -dz + b.tilt, nz = dx; const s = Math.hypot(nx, 0.25, nz);
      nor.push(nx / s, 0.25 / s, nz / s, nx / s, 0.25 / s, nz / s); ph.push(b.ph, b.ph); hh.push(f, f);
    }
    for (let i = 0; i < S; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    base += (S + 1) * 2;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("aPhase", new THREE.Float32BufferAttribute(ph, 1)); g.setAttribute("aH", new THREE.Float32BufferAttribute(hh, 1));
  const uv = []; for (let i = 0; i < hh.length; i++) uv.push(0, hh[i]); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); return g;
}

/* ------------------------------------------------------------------ build */
export async function init(c) {
  cfg = c; TLn = c.timeline; PH = {}; c.palette.names.forEach((n, i) => { const v = c.palette.rgb[i]; PH[n] = "#" + v.map((x) => x.toString(16).padStart(2, "0")).join(""); });
  pal = c.palette.rgb; palMap = new Map();
  sky = { w: c.sky.w, h: c.sky.h, M: c.sky.M, data: Uint8Array.from(atob(c.sky.b64), (ch) => ch.charCodeAt(0)) };
  sunX = c.sunX;
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.setClearColor(0x000000, 0); R = renderer;
  rtC = new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, generateMipmaps: false });
  rtD = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, generateMipmaps: false });
  uni = shared();
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(46, W / H, 2, 900);
  camera.setViewOffset(W, H, 0, -84, W, H);

  // ground (sand + sea + foam + wet sand, all in one shader)
  const gm = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG_GROUND, uniforms: {
    uMode: uni.uMode, uTime: uni.uTime, uSway: { value: 0 }, uTQ: uni.uTQ,
    uSea: { value: ramp(["seashal2", "seashal", "seam", "seam", "seaf2", "seaf1", "seaf0"]) }, uSand: { value: ramp(["cream", "sand3", "sand2", "sand1"]) },
    uC: { value: ramp(["sky4", "white", "wet0", "wet1", "wet2", "wetref", "white", "white", "white", "white"]) } } });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), gm); ground.rotation.x = -Math.PI / 2; ground.position.set(0, 0, -300); scene.add(ground);
  // sand strokes: tiny flat dashes lying on the sand (irregular s / c marks)
  const rs = rng(11), decalGeo = new THREE.PlaneGeometry(1, 1);
  for (const [name, n] of [["sand2", 150], ["cream", 110]]) {
    const im = new THREE.InstancedMesh(decalGeo, mkFlat(PH[name], PH[name], 3, false), n); const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    for (let i = 0; i < n; i++) { const L = 0.35 + rs() * 0.7; m.compose(new THREE.Vector3(-10 + rs() * 20, 0.012, -8 + rs() * 15), q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, (rs() - 0.5) * 0.5))), new THREE.Vector3(L, 0.075 + rs() * 0.04, 1)); im.setMatrixAt(i, m); }
    scene.add(im);
  }

  // rocks (low-poly, flat shaded, noise-dithered bands, moss on the top of the landing rock)
  const rockMat = mk(["st0", "st1", "st2", "st3", "st4"], { noise: 0.5, id: 2 });
  const rockPlain = mk(["st0", "st1", "st2", "st3", "st4"], { noise: 0.5, id: 2 });
  const landing = new THREE.Mesh(jitter(new THREE.CylinderGeometry(1.75, 2.15, 1.05, 9, 2), 0.28, 3, true), rockMat); landing.position.set(1.0, 0.525, -0.6); scene.add(landing);
  parts.rockTop = 1.05 + 0.02;
  for (const [x, z, s, seed] of [[-4.4, -3.4, 0.8, 5], [4.4, 3.0, 0.6, 6]]) {
    const r = new THREE.Mesh(jitter(new THREE.IcosahedronGeometry(1, 1), 0.35, seed, false), rockPlain); r.scale.set(s * 1.3, s * 0.7, s * 1.0); r.position.set(x, s * 0.25, z); scene.add(r);
  }
  // dune on the left with small far grass
  const dune = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), mk(["sand1", "sand2", "sand3", "cream", "cream"], { id: 3 })); dune.scale.set(4.2, 0.7, 2.6); dune.position.set(-8.6, -0.12, -4.0); scene.add(dune);
  { const rg = rng(71), bl = []; for (let i = 0; i < 12; i++) { const a = rg() * 6.28, rr = rg() * 0.7; bl.push({ x: -7.8 + Math.cos(a) * rr * 3.4, z: -4.4 + Math.sin(a) * rr * 2, h: 0.35 + rg() * 0.25, w: 0.07, lean: (rg() - 0.5) * 0.5, bend: 0, rot: rg() * 6, ph: rg() * 6, tilt: 0 }); }
    const g = bladeGeo(bl.map((b) => ({ ...b, x: b.x, z: b.z }))); const m = new THREE.Mesh(g, mk(["sg0", "sg0", "sg1", "sg2", "sg2"], { double: true, id: 6, sway: true, lift: 0.5 })); m.position.y = 0.95 * 0.0 + 0.8; scene.add(m); }

  // shells, pebbles, a starfish, driftwood
  const scallopMat = mk(["coral0", "coral1", "pink", "cream", "white"], { ribs: 1, id: 5 }), spiralMat = mk(["sand1", "sand2", "cream", "cream", "white"], { ribs: 2, id: 5 });
  const R_ = rng(21);
  const put = (mesh, x, z, y = 0) => { mesh.position.set(x, y, z); scene.add(mesh); return mesh; };
  for (const [x, z, s] of [[-3.5, 1.6, 0.42], [1.2, 4.2, 0.5], [5.2, -2.4, 0.34], [3.1, -1.9, 0.34]]) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), scallopMat); m.scale.set(s, s * 0.34, s * 0.82); m.rotation.y = R_() * 6; put(m, x, z);
  }
  for (const [x, z, s] of [[-1.4, 0.4, 0.26], [4.9, 2.5, 0.28], [-4.6, -1.0, 0.2]]) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 9), spiralMat); m.scale.set(s, s * 0.7, s); put(m, x, z, s * 0.5); }
  const pebMat = mk(["st0", "st1", "st2", "st3", "st4"], { id: 5 });
  for (const [cx, cz, n] of [[-0.3, -2.4, 5], [-4.0, 3.0, 6], [3.8, 0.9, 4], [0.7, 5.6, 4]]) for (let i = 0; i < n; i++) { const s = 0.13 + R_() * 0.16; const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), pebMat); m.scale.set(s * 1.2, s * 0.7, s); put(m, cx + (R_() - 0.5) * 1.8, cz + (R_() - 0.5) * 1.2, s * 0.3); }
  { // starfish
    const sh = new THREE.Shape(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 === 0 ? 0.42 : 0.18; if (k === 0) sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: false }), mk(["coral0", "coral1", "orange", "yellow", "yellow"], { id: 5 })); m.scale.set(1.4, 1.4, 1.0); m.rotation.x = -Math.PI / 2; m.rotation.z = 0.5; put(m, -2.2, -1.8, 0.01); }
  { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.0, 7), mk(["earth1", "earth2", "earth3", "earth4", "earth4"], { id: 5 })); m.rotation.z = Math.PI / 2; m.rotation.y = 0.15; put(m, -5.8, 0.6, 0.1); }

  // near grass tufts (thick blades, sway by vertex shader)
  { const rg = rng(61), bl = [];
    for (const [gx, gz, n, sg] of [[-4.2, 4.6, 12, 1], [4.2, 4.8, 12, -1], [-3.0, 5.8, 5, 1], [3.1, 5.9, 5, -1]]) for (let i = 0; i < n; i++)
      bl.push({ x: gx + (rg() - 0.5) * 1.5, z: gz + (rg() - 0.5) * 0.8, h: 0.9 + rg() * 1.4, w: 0.11 + rg() * 0.06, lean: sg * 0.1 + (rg() - 0.5) * 0.3, bend: sg * 0.3, rot: (rg() - 0.5) * 1.0, ph: rg() * 6, tilt: (rg() - 0.5) * 1.6 });
    const m = new THREE.Mesh(bladeGeo(bl), mk(["green0", "green0", "green1", "green2", "lime"], { double: true, id: 6, sway: true, lift: 0.5 })); scene.add(m); }

  // the kettle (hero): lathe body, tapered spout tube, torus handle, lid, knob
  const cop = ["copper0", "copper1", "copper2", "copper3", "copper4"];
  const prof = []; for (let i = 0; i <= 26; i++) { const y = (i / 26) * 1.9, ny = (y - 0.95) / 0.95; const r = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(ny), 2.4)), 1 / 2.4); prof.push(new THREE.Vector2(i === 0 ? 0.0 : Math.max(0.02, r), y)); }
  const bodyM = mk(cop, { rim: true, id: 1, bias: 0.1 }), lidM = mk(["copper1", "copper2", "copper3", "copper4", "copper4"], { rim: true, id: 1, bias: 0.1 });
  const knobM = mk(["orange", "orange", "yellow", "white", "white"], { rim: true, id: 1 }), handM = mk(["copper0", "copper0", "copper1", "copper2", "copper3"], { rim: true, id: 1, bias: 0.1 });
  const yaw = new THREE.Group(), body = new THREE.Mesh(new THREE.LatheGeometry(prof, 30), bodyM); yaw.add(body);
  const lidPts = [new THREE.Vector2(0.58, 1.74), new THREE.Vector2(0.58, 1.80)]; for (let i = 1; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; lidPts.push(new THREE.Vector2(Math.cos(a) * 0.58, 1.80 + Math.sin(a) * 0.38)); }
  yaw.add(new THREE.Mesh(new THREE.LatheGeometry(lidPts, 26), lidM));
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), knobM); knob.position.y = 2.2; yaw.add(knob);
  const spout = new THREE.Mesh(taperTube([[-0.62, 0.34, 0], [-1.05, 0.62, 0], [-1.4, 1.02, 0], [-1.62, 1.42, 0]], [0.36, 0.15]), bodyM); yaw.add(spout);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.13, 10, 26, Math.PI), handM); handle.rotation.z = -Math.PI / 2; handle.position.set(0.80, 0.95, 0); yaw.add(handle);
  const scaleG = new THREE.Group(); scaleG.add(yaw); const tilt = new THREE.Group(); tilt.add(scaleG); scene.add(tilt);
  hero = { tilt, scaleG, yaw, body };
  // contact shadow
  shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), mkFlat(PH.sand1, PH.sand2, 3, true)); shadow.rotation.x = -Math.PI / 2; scene.add(shadow);
  parts.shadowMat = shadow.material;
  return { ok: true, extFloat: !!R.extensions.has("EXT_color_buffer_float") };
}

/* ------------------------------------------------------------------ per frame */
const PIVOT = new THREE.Vector3(-0.4, 0.6, 0.3), S0 = new THREE.Vector3(-2.3, 0, 1.4), E0 = new THREE.Vector3(1.0, 1.07, -0.6), Dcam = 17.5, EL = 20 * Math.PI / 180;
const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

function nearestPal(r, g, b) {
  const k = (r << 16) | (g << 8) | b; let v = palMap.get(k); if (v !== undefined) return v;
  let best = 0, bd = 1e9; for (let i = 0; i < pal.length; i++) { const p = pal[i], d = (p[0] - r) ** 2 * 0.3 + (p[1] - g) ** 2 * 0.59 + (p[2] - b) ** 2 * 0.11; if (d < bd) { bd = d; best = i; } }
  palMap.set(k, best); return best;
}

export function frame(i) {
  const st = TLn[i], t = st.t;
  uni.uTime.value = t; uni.uBreath.value = st.breath; uni.uTQ.value = Math.floor(t * 12 + 1e-6) / 12;
  // camera: one slow orbit of 24 degrees, quantised to 0.5 degree steps
  let phi = -16 + 24 * st.orbit; phi = Math.round(phi / 0.5) * 0.5; const ph = phi * Math.PI / 180;
  camera.position.set(PIVOT.x + Dcam * Math.sin(ph) * Math.cos(EL), PIVOT.y + Dcam * Math.sin(EL), PIVOT.z + Dcam * Math.cos(ph) * Math.cos(EL)); camera.lookAt(PIVOT); camera.updateMatrixWorld();
  // hero pose
  const p = st.p, pos = new THREE.Vector3().lerpVectors(S0, E0, p); pos.y += st.arc;
  const sx = st.smear ? 0.80 : st.sx, sy = st.smear ? 1.38 : st.sy;
  hero.tilt.position.copy(pos); hero.tilt.rotation.z = -st.tilt * Math.PI / 180; hero.scaleG.scale.set(sx, sy, sx); hero.yaw.rotation.y = st.turn * 30 * Math.PI / 180;
  // shadow: on the sand until the hop reaches the rock, then on the rock top
  const onRock = p >= 0.55; const gp = new THREE.Vector3();
  if (p < 0.01) gp.copy(S0); else if (p > 0.99) gp.copy(E0); else if (!onRock) gp.set(S0.x + (E0.x - S0.x) * (p / 0.55) * 0.45, 0, S0.z + (E0.z - S0.z) * (p / 0.55) * 0.18); else gp.set(E0.x - (1 - (p - 0.55) / 0.45) * 1.2, E0.y, E0.z);
  const sc = 1 / (1 + 0.22 * st.arc); shadow.position.set(gp.x - 0.18, (onRock || p > 0.99 ? E0.y : 0) + 0.02, gp.z + 0.05); shadow.scale.set(0.9 * sc, 0.9 * sc * 0.62, 1);
  const sm = shadow.material.uniforms; const c1 = (onRock || p > 0.99) ? PH.st1 : PH.sand1, c2 = (onRock || p > 0.99) ? PH.st2 : PH.sand2; sm.uCol.value.copy(rgb(c1)); sm.uCol2.value.copy(rgb(c2)); sm.uId.value = (onRock || p > 0.99) ? 2 : 3;
  scene.updateMatrixWorld(true);

  uni.uMode.value = 0; R.setRenderTarget(rtC); R.clear(); R.render(scene, camera); R.readRenderTargetPixels(rtC, 0, 0, W, H, bufC);
  uni.uMode.value = 1; R.setRenderTarget(rtD); R.clear(); R.render(scene, camera); R.readRenderTargetPixels(rtD, 0, 0, W, H, bufD);
  R.setRenderTarget(null);

  const out = new Uint8Array(W * H * 3), ids = new Uint8Array(W * H), dep = new Float32Array(W * H), nx = new Float32Array(W * H), ny = new Float32Array(W * H);
  const shiftSky = Math.round(-Math.sin(ph) * 46 * 0.12);
  let seaTop = 1e9, seaBot = -1;
  for (let y = 0; y < H; y++) {
    const row = H - 1 - y;
    for (let x = 0; x < W; x++) {
      const s = (row * W + x) * 4, o = y * W + x; const id = Math.round(bufD[s + 3]); ids[o] = id; dep[o] = id === 0 ? 1e5 : bufD[s]; nx[o] = bufD[s + 1]; ny[o] = bufD[s + 2];
      if (id === 0) { const sxp = Math.min(sky.w - 1, Math.max(0, x + sky.M - shiftSky)), si = (y * sky.w + sxp) * 3; out[o * 3] = sky.data[si]; out[o * 3 + 1] = sky.data[si + 1]; out[o * 3 + 2] = sky.data[si + 2]; }
      else { out[o * 3] = bufC[s]; out[o * 3 + 1] = bufC[s + 1]; out[o * 3 + 2] = bufC[s + 2]; if (id === 4) { if (y < seaTop) seaTop = y; if (y > seaBot) seaBot = y; } }
    }
  }
  // sea glints: two alternating sets (2 fps), dashes in screen space, longer and sparser toward the viewer
  { const set = Math.floor(t * 2) % 2, rg = rng(100 + set); let y = seaTop + 3; const hex = (n) => pal[PHidx(n)];
    while (y < seaBot - 2) { const depth = (y - seaTop) / Math.max(1, seaBot - seaTop), n = 1 + Math.floor(depth * 3);
      for (let k = 0; k < n; k++) { const ln = Math.max(2, Math.round(2 + depth * 7)), x = Math.floor(rg() * W), sun = Math.abs(x - sunX) < 14, keep = rg() < 0.55;
        if (sun || keep) { const c = sun ? PHrgb("white") : (depth < 0.45 ? PHrgb("seaf0") : PHrgb("sky4")); for (let q = 0; q < ln && x + q < W; q++) { const o = y * W + x + q; if (ids[o] === 4) { out[o * 3] = c[0]; out[o * 3 + 1] = c[1]; out[o * 3 + 2] = c[2]; } } } }
      y += Math.max(2, Math.round(3 + depth * 6)); } }
  // outline: 1 art pixel, ink, from depth and normal edges
  const ink = PHrgb("ink"), mark = new Uint8Array(W * H);
  const test = (a, b) => {
    const ia = ids[a], ib = ids[b]; if (ia === 0 && ib === 0) return;
    const gA = ia === 3 || ia === 4, gB = ib === 3 || ib === 4;
    if (ia === 0 || ib === 0) { const obj = ia === 0 ? b : a, sk = ia === 0 ? a : b; if (!(ids[obj] === 3 || ids[obj] === 4)) mark[sk] = 1; return; }
    if (gA && gB) return;
    if (ia !== ib) { mark[dep[a] > dep[b] ? a : b] = 1; return; }
    const dd = Math.abs(dep[a] - dep[b]), mx = Math.max(dep[a], dep[b]);
    if (dd > 0.035 * mx) { mark[dep[a] > dep[b] ? a : b] = 1; return; }
    if (ia === 1 || ia === 2 || ia === 6) { const dot = nx[a] * nx[b] + ny[a] * ny[b] + Math.sqrt(Math.max(0, 1 - nx[a] ** 2 - ny[a] ** 2)) * Math.sqrt(Math.max(0, 1 - nx[b] ** 2 - ny[b] ** 2)); if (dot < (ia === 2 ? 0.62 : 0.5)) mark[a] = 1; }
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = y * W + x; if (x + 1 < W) test(o, o + 1); if (y + 1 < H) test(o, o + W); }
  for (let o = 0; o < W * H; o++) if (mark[o]) { out[o * 3] = ink[0]; out[o * 3 + 1] = ink[1]; out[o * 3 + 2] = ink[2]; }
  // face: a 2D sprite on the body, anchored to the 3D surface point, scaled by the projected size, hidden when the face turns away
  const fl = new THREE.Vector3(0, 0.98, 0.93), fw = hero.yaw.localToWorld(fl.clone());
  const proj = (v) => { const q = v.clone().project(camera); return [(q.x * 0.5 + 0.5) * W, (1 - (q.y * 0.5 + 0.5)) * H]; };
  const fp = proj(fw), up = proj(fw.clone().add(new THREE.Vector3(0, 1, 0))), rt = proj(fw.clone().add(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)));
  const pxPerR = Math.hypot(rt[0] - fp[0], rt[1] - fp[1]);
  const nW = new THREE.Vector3(0, 0, 1).transformDirection(hero.yaw.matrixWorld), toC = camera.position.clone().sub(fw).normalize(), camR = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const facing = nW.dot(toC), lateral = nW.dot(camR);
  const info = { face: [fp[0], fp[1]], pxPerR, facing };
  if (facing > 0.22) drawFace(out, fp[0], fp[1], pxPerR, Math.max(-1, Math.min(1, lateral / 0.5)), st.gx, st.gy, st.expr, st.closed, st.half);
  // quantise to the palette
  for (let o = 0; o < W * H; o++) { const k = nearestPal(out[o * 3], out[o * 3 + 1], out[o * 3 + 2]), c = pal[k]; out[o * 3] = c[0]; out[o * 3 + 1] = c[1]; out[o * 3 + 2] = c[2]; }
  let s = ""; const CH = 0x8000; for (let q = 0; q < out.length; q += CH) s += String.fromCharCode.apply(null, out.subarray(q, q + CH));
  return { b64: btoa(s), info };
}
function PHidx(n) { return cfg.palette.names.indexOf(n); }
function PHrgb(n) { return pal[PHidx(n)]; }

/* ------------------------------------------------------------------ the face sprite (port of the 2D face, whole art pixels) */
function drawFace(cv, cx, cy, a, turn, gx, gy, expr, closed, half) {
  const ew = Math.max(3, Math.round(a * 0.19)), eh = Math.max(4, Math.round(a * 0.27)), pw0 = Math.max(2, Math.round(ew * 0.62)), ph0 = Math.max(2, Math.round(eh * 0.5)), mw = Math.max(4, Math.round(a * 0.24));
  const sep = a * 0.40, INK = PHrgb("ink"), WH = PHrgb("white");
  const px = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && x < W && y >= 0 && y < H) { const o = (y * W + x) * 3; cv[o] = c[0]; cv[o + 1] = c[1]; cv[o + 2] = c[2]; } };
  const rect = (x0, y0, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(x0 + i, y0 + j, c); };
  const eyes = [];
  for (const side of [-1, 1]) { const far = (side === -1 && turn > 0) || (side === 1 && turn < 0); const w = far ? Math.max(2, Math.round(ew * (1 - 0.4 * Math.abs(turn)))) : ew; eyes.push([side, Math.round(cx + side * sep * (1 - 0.18 * Math.abs(turn))), w, far]); }
  const ey = Math.round(cy - a * 0.10), hh = eh + (expr === "shocked" ? 2 : 0);
  for (const [side, ex, w, far] of eyes) {
    const x0 = ex - (w >> 1), y0 = ey - (hh >> 1);
    if (expr === "impact") { for (let k = -2; k <= 2; k++) { const xx = side === -1 ? ex - 1 + (2 - Math.abs(k)) : ex + 1 - (2 - Math.abs(k)); px(xx, ey + k, INK); px(xx + (side === -1 ? -1 : 1), ey + k, INK); } continue; }
    if (closed) { for (let i = -1; i <= w; i++) px(x0 + i, ey, INK); px(x0 - 1, ey - 1, INK); px(x0 + w, ey - 1, INK); continue; }
    let h2 = hh, yy0 = y0; if (half) { h2 = Math.max(2, hh >> 1); yy0 = y0 + (hh - h2); }
    rect(x0 - 1, yy0 - 1, w + 2, h2 + 2, INK); rect(x0, yy0, w, h2, WH);
    let pw = Math.min(pw0, w), ph = Math.min(ph0 + (expr === "shocked" ? -1 : 0), h2);
    let pxl = x0 + Math.round((w - pw) * (0.5 + 0.5 * gx * (far ? 0.6 : 1))), pyl = yy0 + Math.round((h2 - ph) * (0.5 + 0.35 * gy));
    if (expr === "shocked") { pw = Math.max(2, pw - 1); ph = Math.max(2, ph - 1); pxl = x0 + ((w - pw) >> 1) + (gx > 0 && w - pw > 1 ? 1 : 0); pyl = yy0 + ((h2 - ph) >> 1); }
    rect(pxl, pyl, pw, ph, INK); if (pw >= 2 && ph >= 3) px(pxl, pyl, WH);
    if (expr === "determined") { const by = ey - (hh >> 1) - 3; for (let i = 0; i <= w; i++) px(ex - (w >> 1) - 1 + i, by + (side === -1 ? Math.floor((i * 2) / Math.max(1, w)) : Math.floor(((w - i) * 2) / Math.max(1, w))), INK); }
    if (expr === "shocked") { const by = ey - (hh >> 1) - 3; for (let i = 0; i <= w; i++) px(ex - (w >> 1) - 1 + i, by - 1, INK); }
  }
  const my = Math.round(cy + a * 0.38), mx = Math.round(cx);
  if (expr === "happy") {
    for (let i = -(mw >> 1); i <= (mw >> 1); i++) px(mx + i, my + (Math.abs(i) >= (mw >> 1) ? 0 : 1), INK); px(mx - (mw >> 1), my - 1, INK); px(mx + (mw >> 1), my - 1, INK);
    const cw = Math.max(2, Math.floor(a / 9)); for (const side of [-1, 1]) { const far = (side === -1 && turn > 0) || (side === 1 && turn < 0); if (far && Math.abs(turn) > 0.5) continue; rect(Math.round(cx + side * (sep + ew * 1.1)) - (cw >> 1), ey + (hh >> 1) + 2, cw, 2, PHrgb("pink")); }
  } else if (expr === "shocked" || expr === "impact") { const r = Math.max(2, Math.floor(mw / 3)); rect(mx - r, my - 1, 2 * r, 2 * r + 1, INK); rect(mx - r + 1, my, 2 * r - 2, 2 * r - 1, PHrgb("oct0")); }
  else { for (let i = -Math.floor(mw / 3); i <= Math.floor(mw / 3); i++) px(mx + i, my + 1, INK); }
}
