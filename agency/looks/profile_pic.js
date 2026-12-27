/* pixel3d_m3.js - M3 of look test 3: low-res 3D rendered as pixel art (three.js, MIT, loaded from jsDelivr at run time; nothing installed).
   What is new against look test 2's L3 (pixel3d.js, left untouched):
   - the sand is a WORLD texture baked by Python (1 texel = 1 art pixel at the hero's depth, palette indices, nearest, no mipmaps) mapped on the ground
     plane, so it moves with the camera; wet sand and the sea are world-space functions with hard bands (no screen-space dither);
   - one key light (a low warm sun from the right), a real hard-edged SHADOW MAP (ortho, nearest, 1 px ~ 1 texel) whose shadows are the palette's shadow twins
     of the surface colour; the kettle's shadow is cast by a proxy that shrinks and lifts as the kettle rises; AO ellipse under the grounded kettle;
   - stepped tone ramps of 8 palette colours per material (deep cool, cool fill, shade, mid, light, hi, warm rim, specular), no dither anywhere;
   - an outline only on outer silhouettes of hard objects (kettle, rock, pebbles) in the darker twin colour, coloured on grass, none on shells/starfish;
     one dark line where a kettle part overlaps another; no crease lines;
   - the camera moves on the animation's pose beat (held 5 frames) and the orbit is smaller;
   - a redrawn kettle: shouldered body, lid collar, dome, knob, goose-neck spout with a dark opening, loop handle;
   - the face: Python-made pixel sprites (mirror-identical eyes), placed on the body anchor every frame and nudged to stay on the silhouette.
   Characters are named by role (hero). */
import * as THREE from "three";

const W = 270, H = 270;
let R, scene, camera, rtC, rtD, rtS, lightCam, cfg, pal, palMap, sky, hero, uni, TLn, PHI = {};
const bufC = new Uint8Array(W * H * 4), bufD = new Float32Array(W * H * 4);
const meshes = { casters: [], ground: null, proxy: null };
const T = 1 / 32;                                           // world size of one art pixel at the hero's depth (= one ground-texture texel)
const TEX = { x0: -9, z0: -10, w: 1080, h: 1200 };
const S_DIR = new THREE.Vector3(0.86, 0.28, 0.42).normalize();     // a low warm sun from the right (golden hour)     // towards the sun
const rgb3 = (c) => new THREE.Vector3(c[0] / 255, c[1] / 255, c[2] / 255);
const CLASS = { 1: "k", 7: "k", 8: "k", 9: "k", 10: "k", 2: "r", 11: "r", 6: "g" };

/* ------------------------------------------------------------------ shaders */
const COMMON = `
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
uniform sampler2D uShadowTex; uniform mat4 uLightVP; uniform sampler2D uPalTex; uniform float uHeroLight; uniform vec4 uAO;
// 0 = lit, 1 = shadow, 2 = hero shadow that has lifted off the ground (lighter)
float shadowKind(vec3 wp){
  vec4 lp = uLightVP * vec4(wp, 1.0); vec3 p = lp.xyz / lp.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return 0.0;
  vec4 s = texture2D(uShadowTex, p.xy);
  if (p.z - 0.0006 > s.r) return (s.g > 0.5 && uHeroLight > 0.5) ? 2.0 : 1.0;
  return 0.0;
}
vec3 pc(float idx, float row){ return texture2D(uPalTex, vec2((idx + 0.5) / 256.0, (row + 0.5) / 4.0)).rgb; }
float aoAt(vec3 wp){ if (uAO.w < 0.5 || abs(wp.y - uAO.y) > 0.3) return 0.0; vec2 q = (wp.xz - uAO.xz) / vec2(1.08, 0.62); return dot(q, q) < 1.0 ? 1.0 : 0.0; }
`;
const VERT = `
uniform float uTime;
attribute float aPhase; attribute float aH;
varying vec3 vN; varying vec3 vW; varying vec3 vLP; varying vec2 vUv;
void main(){
  vec3 p = position;
  p.x += sin(uTime * 1.7 + aPhase) * 0.10 * aH * aH; p.z += cos(uTime * 1.3 + aPhase) * 0.05 * aH * aH;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vW = wp.xyz; vLP = position; vUv = uv;
  vN = normalize(transpose(inverse(mat3(modelMatrix))) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FRAG_RAMP = COMMON + `
uniform int uMode; uniform vec3 uRamp[8]; uniform vec3 uRampS[8]; uniform vec3 uRampD[8]; uniform vec3 uLight; uniform float uId, uBias, uBreath, uNoise, uNoiseScale, uRecv, uMoss, uRibs, uToon; uniform vec3 uShadeLight;
uniform vec3 uMossA, uMossB; uniform float uBall; uniform vec3 uBallC; uniform float uSpec;
varying vec3 vN; varying vec3 vW; varying vec3 vLP; varying vec2 vUv;
int tone(float d, float nzv, vec2 vn, float ny, float b){
  int idx = 3;
  if (d > 0.70 + b) idx = 4; if (d > 0.92 + b) idx = 5;
  if (d < 0.32 + b) idx = 2; if (d < 0.14 + b) idx = 1; if (d < -0.45 + b) idx = 0;
  if (ny < -0.55 && idx <= 1) idx = 2;
  if (nzv < 0.38 && vn.x < -0.45 && idx <= 2) idx = 1;
  if (nzv < 0.40 && (vn.x * 0.80 + vn.y * 0.60) > 0.55 && d > -0.05) idx = 6;
  if (d > 0.985) idx = 7;
  return idx;
}
void main(){
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  vec3 vn3 = normalize((viewMatrix * vec4(N, 0.0)).xyz);
  if (uMode == 1) { gl_FragColor = vec4(length(cameraPosition - vW), vn3.x, vn3.y, uId); return; }
  float d = dot(N, uLight) + uBias;
  if (uNoise > 0.0) d += (vnoise(vW * uNoiseScale) * 0.62 + vnoise(vW * uNoiseScale * 2.4) * 0.38 - 0.5) * uNoise;
  int idx = tone(d, dot(N, V), vn3.xy, N.y, 0.025 * uBreath);
  if (uToon > 0.5) {                                   // round toy shading: smooth normals, three tones (shade / mid / light) with soft-stepped terminators that follow the form,
    float nzv = dot(N, V); float dl = dot(N, uShadeLight); vec2 vnt = vn3.xy;      // fix4: the BODY is shaded as a ball (normal = direction from the body centre), so no tone edge can follow the lathe's flatter parts
    if (uBall > 0.5) { vec3 bd = vW - uBallC; bd.x *= 0.78; bd.y *= 0.85; vec3 Ns = normalize(bd); nzv = dot(Ns, V); dl = dot(Ns, uShadeLight); vnt = normalize((viewMatrix * vec4(Ns, 0.0)).xyz).xy; }
    idx = 3; if (dl > 0.22) idx = 4; if (dl < -0.05) idx = 2;       // fix4: the shade light sits close to the view axis (24 deg), so every tone edge is a ring around the form (a lit blob, a shade crescent on the far limb), never a ruler line
    // (no latitude-ring bounce rule: a horizontal ring seen from above is a flat line)
    if (uToon < 1.5 && nzv < 0.20 && (-vnt.x * 0.80 + vnt.y * 0.60) > 0.60 && dl > 0.0) idx = 6;
  }   // fix5: see pixel3d_m3.js
  vec3 col = uRamp[idx];
  if (uRibs > 0.5) { float a = atan(vLP.z, vLP.x); float s = (uRibs < 1.5) ? sin(a * 9.0) : sin(a + vLP.y * 22.0); if (s > 0.55) col = uRamp[max(idx - 2, 0)]; }
  if (uMoss > 0.5 && N.y > 0.72 && vW.x < uMoss && vnoise(vW * 1.3) > 0.52) col = (vnoise(vW * 3.1) > 0.62 && d > 0.3) ? uMossB : uMossA;
  if (uRecv > 0.5) {
    float k = shadowKind(vW);
    if (k > 0.5) col = (k > 1.5) ? mix(uRamp[idx], uRampS[idx], 0.5) : uRampS[idx];
    if (k < 0.5 && aoAt(vW) > 0.5) col = uRampD[idx];
    if (k > 0.5 && aoAt(vW) > 0.5) col = uRampD[idx];
  }
  gl_FragColor = vec4(col, 1.0);
}`;
const FRAG_GROUND = COMMON + `
uniform int uMode; uniform float uTQ; uniform sampler2D uSandTex; uniform float uSea[7]; uniform float uWet[4]; uniform float uMisc[4];
varying vec3 vN; varying vec3 vW; varying vec3 vLP; varying vec2 vUv;
float shoreZ(float x){ return -13.0 + 0.9 * sin(x * 0.30 + 0.8 + uTQ * 0.5) + 0.5 * sin(x * 0.85 + 2.0) + 1.2 * sin(6.2832 * uTQ / 4.2); }
void main(){
  float zS = shoreZ(vW.x); float dz = zS - vW.z; bool sea = dz > 0.0;
  if (uMode == 1) { gl_FragColor = vec4(length(cameraPosition - vW), 0.0, 1.0, sea ? 4.0 : 3.0); return; }
  vec3 col;
  if (sea) {
    float v = pow(clamp(dz / 80.0, 0.0, 1.0), 0.55);
    float bi = clamp(floor(v * 7.0 + 0.22 * sin(vW.x * 0.35 + uTQ * 0.3) + 0.12 * sin(vW.x * 1.1)), 0.0, 6.0);
    float pi = uSea[int(bi)];
    col = pc(pi, 0.0);
    for (int k = 0; k < 2; k++) {
      float ph = fract(uTQ * 0.11 + 0.5 * float(k)); float zc = zS - 3.0 - ph * 26.0;
      if (abs(vW.z - zc) < 0.28 + 0.18 * ph && hash(vec2(floor(vW.x * 0.45 + float(k) * 13.0), float(k))) < 0.55) col = pc(uMisc[0], 0.0);
    }
    // world-locked sea texture: wave streaks (light and dark), a slow drift in steps, and sun glints that twinkle at 2 per second; bands wobble so the edges are not ruler-straight
    { vec2 cw = vec2(vW.x * 0.55 + floor(uTQ * 3.0) * 0.17, vW.z * 1.6);
      vec2 ci = floor(cw); float hh = hash(ci);
      float inLine = step(fract(cw.y), 0.30);
      if (hh < 0.20 && fract(cw.x) < 0.6 && inLine > 0.5) col = pc(dz < 30.0 ? uMisc[2] : uMisc[0], 0.0);
      else if (hh > 0.80 && fract(cw.x) < 0.5 && inLine > 0.5 && dz < 60.0) col = pc(uSea[min(int(bi) + 1, 6)], 0.0);
      vec2 gc = floor(vec2(vW.x * 1.7, vW.z * 2.6)); if (hash(gc + floor(uTQ * 2.0)) < 0.045 && vW.x > -2.0 && fract(vW.z * 2.6) < 0.35) col = pc(uMisc[1], 0.0); }
    if (dz < 0.5) col = pc(uMisc[1], 0.0);
    else if (dz < 1.5 && hash(floor(vec2(vW.x * 2.6, dz * 3.0))) < 0.55) col = pc(uMisc[1], 0.0);
    else if (dz > 1.5 && dz < 3.5 && hash(floor(vec2(vW.x * 1.6, dz * 2.0))) < 0.18) col = pc(uMisc[0], 0.0);
  } else {
    vec2 tuv = (vW.xz - vec2(-9.0, -10.0)) / vec2(18.0, 20.0);
    float pi = floor(texture2D(uSandTex, tuv).r * 255.0 + 0.5);
    float wd = -dz + 0.5 * sin(vW.x * 0.7 + 1.0) + 0.25 * sin(vW.x * 1.9);
    float row = 0.0; float k = shadowKind(vW);
    if (k > 0.5) row = (k > 1.5) ? 2.0 : 1.0;
    if (wd < 5.6) {
      float wi = wd < 0.45 ? uWet[0] : (wd < 2.4 ? uWet[1] : uWet[2]);
      if (wd > 1.6 && hash(floor(vec2(vW.x * 0.9, wd * 1.6))) > 0.93 && hash(vec2(floor(vW.x * 0.35), 4.0)) < 0.6) wi = uWet[3];
      if (wd > 5.0) wi = pi;
      pi = wi;
    }
    col = pc(pi, row);
    if (aoAt(vW) > 0.5) col = pc(pi, 3.0);
  }
  gl_FragColor = vec4(col, 1.0);
}`;
const FRAG_FLAT = `
uniform int uMode; uniform vec3 uCol; uniform float uId;
varying vec3 vN; varying vec3 vW; varying vec3 vLP; varying vec2 vUv;
void main(){ if (uMode == 1) { gl_FragColor = vec4(length(cameraPosition - vW), 0.0, 1.0, uId); return; } gl_FragColor = vec4(uCol, 1.0); }`;
const FRAG_DEPTH = `uniform float uFlag; void main(){ gl_FragColor = vec4(gl_FragCoord.z, uFlag, 0.0, 1.0); }`;

/* ------------------------------------------------------------------ helpers */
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
function taperTube(pts, radii, segs = 18, rad = 14) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const pos = [], nor = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, c = curve.getPoint(t), Tg = curve.getTangent(t).normalize();
    const n1 = new THREE.Vector3(0, 0, 1), n2 = new THREE.Vector3().crossVectors(Tg, n1).normalize();
    const ri = radii[0] + (radii[1] - radii[0]) * t;
    for (let a = 0; a < rad; a++) { const an = (a / rad) * Math.PI * 2, d = n1.clone().multiplyScalar(Math.cos(an)).add(n2.clone().multiplyScalar(Math.sin(an))); pos.push(c.x + d.x * ri, c.y + d.y * ri, c.z + d.z * ri); nor.push(d.x, d.y, d.z); }
  }
  for (let i = 0; i < segs; i++) for (let a = 0; a < rad; a++) { const a2 = (a + 1) % rad, v0 = i * rad + a, v1 = i * rad + a2, v2 = (i + 1) * rad + a, v3 = (i + 1) * rad + a2; idx.push(v0, v2, v1, v1, v2, v3); }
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
      pos.push(cx - dx * w, y, cz - dz * w, cx + dx * w, y, cz + dz * w);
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

/* ------------------------------------------------------------------ materials */
function ramp8(names, shadow) {
  return names.map((n) => { const k = shadow && cfg.shadow[n] ? cfg.shadow[n] : n; return rgb3(pal[PHI[k]]); });
}
function mk(names, o = {}) {
  const deep = names.map((n) => (cfg.deep[n] ? cfg.deep[n] : (cfg.shadow[n] || n)));
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG_RAMP, side: o.double ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: Object.assign({
      uRamp: { value: ramp8(names, false) }, uRampS: { value: ramp8(names, true) }, uRampD: { value: deep.map((n) => rgb3(pal[PHI[n]])) },
      uId: { value: o.id || 5 }, uBias: { value: o.bias || 0 }, uNoise: { value: o.noise || 0 }, uNoiseScale: { value: o.nscale || 1.1 }, uRecv: { value: o.recv ? 1 : 0 },
      uMoss: { value: o.moss || 0 }, uToon: { value: o.toon ? o.toon : 0 }, uBall: { value: o.ball ? 1 : 0 }, uSpec: { value: o.nospec ? 0 : 1 }, uRibs: { value: o.ribs || 0 }, uMossA: { value: rgb3(pal[PHI.green1]) }, uMossB: { value: rgb3(pal[PHI.green2]) },
    }, uni.shared),
  });
}
function mkFlat(name, id) { return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG_FLAT, side: THREE.DoubleSide, uniforms: { uMode: uni.shared.uMode, uTime: uni.shared.uTime, uCol: { value: rgb3(pal[PHI[name]]) }, uId: { value: id } } }); }
const COP = ["k0", "kfill", "k1", "k2", "k3", "k4", "krim", "kspec"];
const ROCK = ["r0", "rfill", "r1", "r2", "r3", "r3", "r4", "rrim"];

/* ------------------------------------------------------------------ build */
export async function init(c) {
  cfg = c; TLn = c.timeline; pal = c.palette.rgb; PHI = {}; c.palette.names.forEach((n, i) => { PHI[n] = i; });
  palMap = new Map();
  sky = { w: c.sky.w, h: c.sky.h, M: c.sky.M, data: Uint8Array.from(atob(c.sky.b64), (ch) => ch.charCodeAt(0)) };
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.setClearColor(0x000000, 0); R = renderer;
  const nearest = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, generateMipmaps: false };
  rtC = new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedByteType, ...nearest });
  rtD = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, ...nearest });
  rtS = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.FloatType, ...nearest });
  // textures
  const palData = Uint8Array.from(atob(c.palTex), (ch) => ch.charCodeAt(0));
  const palTex = new THREE.DataTexture(palData, 256, 4, THREE.RGBAFormat, THREE.UnsignedByteType); palTex.minFilter = palTex.magFilter = THREE.NearestFilter; palTex.colorSpace = THREE.NoColorSpace; palTex.generateMipmaps = false; palTex.needsUpdate = true;
  const sandData = Uint8Array.from(atob(c.sandTex), (ch) => ch.charCodeAt(0));
  const sandTex = new THREE.DataTexture(sandData, TEX.w, TEX.h, THREE.RGBAFormat, THREE.UnsignedByteType); sandTex.minFilter = sandTex.magFilter = THREE.NearestFilter; sandTex.colorSpace = THREE.NoColorSpace; sandTex.generateMipmaps = false; sandTex.wrapS = sandTex.wrapT = THREE.ClampToEdgeWrapping; sandTex.needsUpdate = true;
  lightCam = new THREE.OrthographicCamera(-7, 7, 7, -7, 1, 120); lightCam.position.copy(S_DIR.clone().multiplyScalar(60)); lightCam.lookAt(0, 0, 0); lightCam.updateMatrixWorld(); lightCam.updateProjectionMatrix();
  const lightVP = new THREE.Matrix4().multiplyMatrices(lightCam.projectionMatrix, lightCam.matrixWorldInverse);
  uni = { shared: {
    uMode: { value: 0 }, uTime: { value: 0 }, uBreath: { value: 0 }, uTQ: { value: 0 }, uLight: { value: S_DIR.clone() }, uShadeLight: { value: new THREE.Vector3(-0.34, 0.34, 0.88).normalize() }, uShadowTex: { value: rtS.texture }, uLightVP: { value: lightVP },
    uPalTex: { value: palTex }, uHeroLight: { value: 0 }, uBallC: { value: new THREE.Vector3() }, uAO: { value: new THREE.Vector4(0, 0, 0, 0) } } };
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(46, W / H, 0.5, 900);
  camera.setViewOffset(W, H, 0, -105, W, H);

  // ground (sand from the baked world texture, wet sand, sea, foam)
  const idxOf = (n) => PHI[n];
  const gm = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG_GROUND, uniforms: Object.assign({
    uSandTex: { value: sandTex }, uSea: { value: ["ds0", "ds1", "ds2", "ds3", "ds4", "ds5", "ds6"].map(idxOf) }, uWet: { value: [idxOf("wet0"), idxOf("wet1"), idxOf("wet2"), idxOf("wetref")] },
    uMisc: { value: [idxOf("dcrest"), idxOf("foam"), idxOf("dstr"), 0] } }, uni.shared) });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), gm); ground.rotation.x = -Math.PI / 2; ground.position.set(0, 0, -300); scene.add(ground); meshes.ground = ground;
  const cast = (m) => { meshes.casters.push(m); scene.add(m); return m; };
  const L = cfg.layout;

  // rocks (low-poly, noise-banded in WORLD space, moss on the landing rock's top)
  const rockMat = mk(ROCK, { noise: 0.9, nscale: 1.0, id: 2, recv: true, moss: -0.2, bias: -0.12 });
  const rockPlain = mk(ROCK, { noise: 0.9, nscale: 1.0, id: 2, recv: true, bias: -0.12 });
  const landing = new THREE.Mesh(jitter(new THREE.CylinderGeometry(1.25, 1.55, 0.8, 9, 2), 0.14, 3, true), rockMat); landing.position.set(0.6, 0.4, -0.4); cast(landing);
  for (const [x, z, s, seed] of [[-2.4, -2.2, 0.55, 5], [2.4, 1.9, 0.4, 6]]) { const r = new THREE.Mesh(jitter(new THREE.IcosahedronGeometry(1, 1), 0.35, seed, false), rockPlain); r.scale.set(s * 1.3, s * 0.7, s * 1.0); r.position.set(x, s * 0.25, z); cast(r); }
  // far dune with sage tufts
  const dune = meshes.dune = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), mk(["fs2", "fs2", "fs1", "fs1", "fs0", "fs0", "fs0", "fs0"], { id: 3 })); dune.scale.set(3.0, 0.5, 1.8); dune.position.set(-3.8, -0.1, -4.2); scene.add(dune);
  { const rg = rng(71), bl = []; for (let i = 0; i < 12; i++) { const a = rg() * 6.28, rr = rg() * 0.7; bl.push({ x: -3.4 + Math.cos(a) * rr * 2.4, z: -4.4 + Math.sin(a) * rr * 1.4, h: 0.35 + rg() * 0.25, w: 0.07, lean: (rg() - 0.5) * 0.5, bend: 0, rot: rg() * 6, ph: rg() * 6, tilt: 0 }); }
    const m = new THREE.Mesh(bladeGeo(bl), mk(["sg0", "sg0", "sg0", "sg1", "sg1", "sg2", "sg2", "sg2"], { double: true, id: 6, bias: 0.3 })); m.position.y = 0.8; scene.add(m); meshes.farGrass = m; }

  // shells, pebbles, starfish, driftwood (meshes with shaded ramps: organic ones get no outline)
  const scallopMat = mk(["coral0", "coral0", "coral1", "coral1", "pink", "pink", "cream", "white"], { ribs: 1, id: 5 }), spiralMat = mk(["sand1", "sand1", "sand2", "cream", "cream", "white", "white", "white"], { ribs: 2, id: 5 });
  for (const [x, z, s, rot] of L.shells) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), scallopMat); m.scale.set(s, s * 0.45, s * 0.82); m.rotation.y = rot; m.position.set(x, 0, z); cast(m); }
  for (const [x, z, s] of L.spirals) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 9), spiralMat); m.scale.set(s, s * 0.7, s); m.position.set(x, s * 0.5, z); cast(m); }
  const pebMat = mk(["r0", "r1", "r1", "r2", "r3", "r4", "r4", "r4"], { id: 11, recv: true });
  for (const [x, z, s] of L.pebbles) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), pebMat); m.scale.set(s * 1.2, s * 0.75, s); m.position.set(x, s * 0.3, z); cast(m); }
  { const sh = new THREE.Shape(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 === 0 ? 0.42 : 0.18; if (k === 0) sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: false }), mk(["coral0", "coral1", "orange", "orange", "yellow", "yellow", "yellow", "white"], { id: 12 })); m.scale.set(1.4, 1.4, 1.0); m.rotation.x = -Math.PI / 2; m.rotation.z = 0.5; m.position.set(L.starfish[0], 0.01, L.starfish[1]); cast(m); }
  { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.8, 7), mk(["earth0", "earth1", "earth2", "earth3", "earth4", "earth4", "earth4", "earth4"], { id: 12 })); m.rotation.z = Math.PI / 2; m.rotation.y = 0.15; m.position.set(L.driftwood[0], 0.1, L.driftwood[1]); cast(m); }

  // near grass: dark framing layer with a warm rim, coloured outline
  { const rg = rng(61), bl = [];
    for (const [gx, gz, n, sg] of [[-1.5, 3.3, 10, 1], [0.8, 3.4, 10, -1], [-0.9, 3.9, 4, 1], [0.2, 3.9, 4, -1]]) for (let i = 0; i < n; i++)
      bl.push({ x: gx + (rg() - 0.5) * 0.9, z: gz + (rg() - 0.5) * 0.5, h: 0.3 + rg() * 0.6, w: 0.06 + rg() * 0.04, lean: sg * 0.1 + (rg() - 0.5) * 0.3, bend: sg * 0.3, rot: (rg() - 0.5) * 1.0, ph: rg() * 6, tilt: (rg() - 0.5) * 1.6 });
    { const ng = new THREE.Mesh(bladeGeo(bl), mk(["gr0", "gr0", "gr1", "gr1", "gr2", "gr3", "grrim", "grrim"], { double: true, id: 6, bias: -0.12 })); scene.add(ng); meshes.nearGrass = ng; } }

  // dark foreground rocks (silhouettes with a warm rim): part of the framing layer, cut by the frame edges
  { const fm = mk(["fgr0", "fgr0", "fgr1", "fgr1", "fgr2", "fgr3", "fgrim", "fgrim"], { id: 2, bias: -0.1, noise: 0.5, nscale: 2.0 });
    for (const [x, y, z, sx_, sy_, sz_, sd] of [[-1.75, 0.12, 3.0, 0.75, 0.42, 0.55, 8], [0.95, 0.10, 3.1, 0.6, 0.34, 0.5, 9]]) { const r = new THREE.Mesh(jitter(new THREE.IcosahedronGeometry(1, 1), 0.3, sd, false), fm); r.scale.set(sx_, sy_, sz_); r.position.set(x, y, z); cast(r); } }

  // the kettle (hero): shouldered lathe body, lid collar + dome, knob, goose-neck spout with a dark opening, loop handle
  const mkRole = (id, dbl, thin, ball, nospec) => mk(COP, { id, bias: 0.0, toon: thin ? 2 : 1, double: !!dbl, ball, nospec });
  const prof = [new THREE.Vector2(0, 0), new THREE.Vector2(0.70, 0), new THREE.Vector2(0.76, 0.03), new THREE.Vector2(0.82, 0.10)];     // a flat base with a short foot ring
  for (let i = 0; i <= 24; i++) { const y = 0.18 + (i / 24) * 1.32, ny = (y - 0.80) / 0.80, e = ny < 0 ? 2 + 1.2 * ny * ny : 2; prof.push(new THREE.Vector2(Math.max(0.02, Math.pow(Math.max(0, 1 - Math.pow(Math.abs(ny), e)), 1 / e)), y)); }   // fix4: a true ball (exponent 2) except the bottom, which flattens toward the foot, so no silhouette or tone edge has a long straight run
  const yaw = new THREE.Group();
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), mkRole(1, false, false, true)); yaw.add(body);
  const collar = new THREE.Mesh(new THREE.LatheGeometry([[0.58, 1.46], [0.70, 1.47], [0.73, 1.51], [0.70, 1.56], [0.56, 1.58]].map((p) => new THREE.Vector2(p[0], p[1])), 36), mkRole(7, false, false, false, true)); yaw.add(collar);
  const dp = []; for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; dp.push(new THREE.Vector2(Math.cos(a) * 0.54, 1.58 + Math.sin(a) * 0.30)); }
  const dome = new THREE.Mesh(new THREE.LatheGeometry(dp, 32), mkRole(7)); dome.material.uniforms.uBias = { value: 0.04 }; yaw.add(dome);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 9), mkRole(10)); knob.position.y = 1.97; yaw.add(knob);
  const tubePts = [[-0.50, 0.40, 0], [-0.88, 0.50, 0.12], [-1.18, 0.78, 0.32], [-1.30, 1.16, 0.52]];      // 75% of the fix2 reach, bent toward the camera so the opening shows
  const spout = new THREE.Mesh(taperTube(tubePts, [0.36, 0.115], 24, 20), mkRole(8, true, true)); yaw.add(spout);
  { const a = new THREE.Vector3(...tubePts[3]), b = new THREE.Vector3(...tubePts[2]), dir = a.clone().sub(b).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.105, 18), mkFlat("k0", 8)); disc.position.copy(a).add(dir.clone().multiplyScalar(0.012)); disc.quaternion.copy(q); yaw.add(disc);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.03, 8, 20), mkRole(8, true, true)); lip.position.copy(a); lip.quaternion.copy(q); yaw.add(lip); }
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.80, 0.075, 8, 32, Math.PI), mkRole(9, false, true)); handle.scale.set(1, 1.25, 1); handle.position.set(0, 1.24, 0); yaw.add(handle);   // a bail over the lid: a kettle, not a teapot
  const scaleG = new THREE.Group(); scaleG.add(yaw); const tilt = new THREE.Group(); tilt.add(scaleG); scene.add(tilt);
  const proxy = tilt.clone(true); scene.add(proxy);                                  // the shadow caster: same shape, shrunk and lowered by the code below
  hero = { tilt, scaleG, yaw, body, proxy, pScale: proxy.children[0], pYaw: proxy.children[0].children[0] };
  return { ok: true, extFloat: !!R.extensions.has("EXT_color_buffer_float") };
}

/* ------------------------------------------------------------------ per frame */
const PIVOT = new THREE.Vector3(-0.3, 0.7, 0.3), S0 = new THREE.Vector3(0.05, 0, 1.3), E0 = new THREE.Vector3(0.6, 0.82, -0.4), Dcam = 10, EL = 17 * Math.PI / 180;
const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
function nearestPal(r, g, b) {
  const k = (r << 16) | (g << 8) | b; let v = palMap.get(k); if (v !== undefined) return v;
  let best = 0, bd = 1e9; for (let i = 0; i < pal.length; i++) { const p = pal[i], d = (p[0] - r) ** 2 * 0.3 + (p[1] - g) ** 2 * 0.59 + (p[2] - b) ** 2 * 0.11; if (d < bd) { bd = d; best = i; } }
  palMap.set(k, best); return best;
}
const PR = (n) => pal[PHI[n]];
const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];

export function frame(i) {
  const st = TLn[i], t = st.t, tq = Math.floor(t * 12 + 1e-6) / 12;                 // everything that moves in steps moves on the 12/s pose beat
  uni.shared.uTime.value = t; uni.shared.uBreath.value = st.breath; uni.shared.uTQ.value = tq;
  const orbit = ease(tq / 3.4);
  const phi = cfg.orbit[0] + (cfg.orbit[1] - cfg.orbit[0]) * orbit, ph = phi * Math.PI / 180;
  camera.position.set(PIVOT.x + Dcam * Math.sin(ph) * Math.cos(EL), PIVOT.y + Dcam * Math.sin(EL), PIVOT.z + Dcam * Math.cos(ph) * Math.cos(EL)); camera.lookAt(PIVOT); camera.updateMatrixWorld();
  // hero pose
  const p = st.p, pos = new THREE.Vector3().lerpVectors(S0, E0, p); pos.y += st.arc;
  const sx = st.smear ? 0.80 : st.sx, sy = st.smear ? 1.38 : st.sy;
  hero.tilt.position.copy(pos); hero.tilt.rotation.z = -st.tilt * Math.PI / 180; hero.scaleG.scale.set(sx, sy, sx); hero.yaw.rotation.y = st.turn * 55 * Math.PI / 180;
  const onRock = p >= 0.55, hg = onRock ? E0.y : 0, e = Math.max(0, pos.y - hg), sc = 1 / (1 + 0.22 * st.arc);
  const pr = hero.proxy; pr.position.set(pos.x, hg + 0.2 * e - 0.02 + (st.sy < 1 ? 0 : 0), pos.z); pr.rotation.z = -st.tilt * Math.PI / 180; pr.scale.set(sc, sc, sc);
  hero.pScale.scale.set(sx, sy, sx); hero.pYaw.rotation.y = hero.yaw.rotation.y;
  uni.shared.uHeroLight.value = e > 0.45 ? 1 : 0;
  const grounded = e < 0.06 && !st.air;
  uni.shared.uAO.value.set(pos.x - 0.05, hg, pos.z + 0.05, grounded ? 1 : 0);
  scene.updateMatrixWorld(true);

  // 1 shadow map: casters only (the ground is not drawn; the hero is replaced by its proxy, drawn second with flag 1 so a hero shadow can be told apart)
  hero.tilt.visible = false; meshes.ground.visible = false; hero.proxy.visible = false; meshes.dune.visible = false; meshes.farGrass.visible = false; meshes.nearGrass.visible = false;
  const dm0 = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG_DEPTH, side: THREE.DoubleSide, uniforms: { uFlag: { value: 0 }, uTime: uni.shared.uTime } });
  const dm1 = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG_DEPTH, side: THREE.DoubleSide, uniforms: { uFlag: { value: 1 }, uTime: uni.shared.uTime } });
  R.autoClear = false; R.setRenderTarget(rtS); R.setClearColor(0xffffff, 1); R.clear(true, true, true);
  scene.overrideMaterial = dm0; R.render(scene, lightCam);
  hero.proxy.visible = true; for (const m of meshes.casters) m.visible = false;
  scene.overrideMaterial = dm1; R.render(scene, lightCam);
  scene.overrideMaterial = null; for (const m of meshes.casters) m.visible = true;
  R.setClearColor(0x000000, 0); hero.proxy.visible = false; hero.tilt.visible = true; meshes.ground.visible = true; meshes.dune.visible = true; meshes.farGrass.visible = true; meshes.nearGrass.visible = true; R.autoClear = true;
  dm0.dispose(); dm1.dispose();

  uni.shared.uMode.value = 0; R.setRenderTarget(rtC); R.clear(); R.render(scene, camera); R.readRenderTargetPixels(rtC, 0, 0, W, H, bufC);
  uni.shared.uMode.value = 1; R.setRenderTarget(rtD); R.clear(); R.render(scene, camera); R.readRenderTargetPixels(rtD, 0, 0, W, H, bufD);
  R.setRenderTarget(null);

  const out = new Uint8Array(W * H * 3), ids = new Uint8Array(W * H), dep = new Float32Array(W * H);
  const shiftSky = 0;                                           // the dithered sky is not shifted: a 1 px shift flips its Bayer pattern
  let seaTop = 1e9, seaBot = -1;
  for (let y = 0; y < H; y++) {
    const row = H - 1 - y;
    for (let x = 0; x < W; x++) {
      const s = (row * W + x) * 4, o = y * W + x; const id = Math.round(bufD[s + 3]); ids[o] = id; dep[o] = id === 0 ? 1e5 : bufD[s];
      if (id === 0) { const sxp = Math.min(sky.w - 1, Math.max(0, x + sky.M - shiftSky)), si = (y * sky.w + sxp) * 3; out[o * 3] = sky.data[si]; out[o * 3 + 1] = sky.data[si + 1]; out[o * 3 + 2] = sky.data[si + 2]; }
      else { out[o * 3] = bufC[s]; out[o * 3 + 1] = bufC[s + 1]; out[o * 3 + 2] = bufC[s + 2]; if (id === 4) { if (y < seaTop) seaTop = y; if (y > seaBot) seaBot = y; } }
    }
  }
  // sea glints (screen space, two alternating sets at 2/s; the sea is the one part that is not world-locked)
  { const set = Math.floor(t * 2) % 2, rg = rng(100 + set); let y = seaTop + 3; const sunX = Math.round(0.84 * W);
    while (y < seaBot - 2) { const depth = (y - seaTop) / Math.max(1, seaBot - seaTop), n = 1 + Math.floor(depth * 3);
      for (let k = 0; k < n; k++) { const ln = Math.max(2, Math.round((2 + depth * 7) * 1.25)), x = Math.floor(rg() * W), sun = Math.abs(x - sunX) < 34 + depth * 30, keep = rg() < 0.55;
        if (sun || keep) { const c = sun ? PR("dgl1") : PR("dgl0"); for (let q = 0; q < ln && x + q < W; q++) { const o = y * W + x + q; if (ids[o] === 4) { out[o * 3] = c[0]; out[o * 3 + 1] = c[1]; out[o * 3 + 2] = c[2]; } } } }
      y += Math.max(2, Math.round((3 + depth * 6) * 1.25)); } }
  // the dark foreground frame: value falls toward the viewer. Ground pixels in the bottom band take the shadow twin of their colour, the lowest strip the deep twin.
  for (let y = Math.floor(H * 0.86); y < H; y++) for (let x = 0; x < W; x++) { const o = y * W + x; if (ids[o] !== 3) continue;
    const wv = Math.sin(x * 2 * Math.PI / (0.37 * W) + 1.0), deep = y > H * (0.955 + 0.008 * wv); if (y < H * (0.875 + 0.012 * wv)) continue;
    const k = nearestPal(out[o * 3], out[o * 3 + 1], out[o * 3 + 2]), t = deep ? cfg.fg2Idx[k] : cfg.fg1Idx[k], c = pal[t]; out[o * 3] = c[0]; out[o * 3 + 1] = c[1]; out[o * 3 + 2] = c[2]; }
  // outline: outer silhouettes of hard objects only (kettle, rock, pebbles; coloured on grass), one dark line where kettle parts overlap, no crease lines
  const mark = new Int32Array(W * H).fill(-1);                          // value = pixel index of the nearer neighbour whose colour decides the line colour
  const test = (a, b) => {
    const ia = ids[a], ib = ids[b]; if (ia === 0 && ib === 0) return;
    const dd = Math.abs(dep[a] - dep[b]), mx = Math.max(dep[a], dep[b]);
    if (ia === ib && dd <= 0.035 * mx) return;
    const far = dep[a] > dep[b] ? a : b, near = far === a ? b : a, inear = ids[near], ifar = ids[far];
    if (ia === ib) { if (CLASS[inear] === "k" && inear !== 7) mark[far] = -2; return; }
    const cn = CLASS[inear]; if (!cn) return;
    if (cn === "k" && CLASS[ifar] === "k") { mark[far] = -2; return; }
    if (cn === "g" && ifar === 6) return;
    mark[far] = near;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = y * W + x; if (x + 1 < W) test(o, o + 1); if (y + 1 < H) test(o, o + W); }
  const kout = PR("kout"), kout2 = PR("kout2"), k0 = PR("k0"), r0 = PR("r0"), gr0 = PR("gr0"), kl = lum(PR("k2"));
  for (let o = 0; o < W * H; o++) {
    const m = mark[o]; if (m === -1) continue; let c;
    if (m === -2) c = k0;
    else { const cls = CLASS[ids[m]], lm = lum([out[m * 3], out[m * 3 + 1], out[m * 3 + 2]]); c = cls === "k" ? (lm >= kl ? kout2 : kout) : cls === "r" ? r0 : gr0; }
    out[o * 3] = c[0]; out[o * 3 + 1] = c[1]; out[o * 3 + 2] = c[2];
  }
  // face: a pixel sprite on the centre of the kettle's camera-facing side. The anchor is the body AXIS (so it cannot slide when the body yaws: the spout and the handle swing instead),
  // pushed out to the surface toward the camera. The measured gap between the outer eye pixels and the body silhouette is returned every frame.
  const ax = hero.scaleG.localToWorld(new THREE.Vector3(0, 0.92, 0));
  const toCam = camera.position.clone().sub(ax); toCam.y = 0; toCam.normalize();
  const fw = ax.clone().add(toCam.multiplyScalar(0.97 * sx));
  const proj = (v) => { const q = v.clone().project(camera); return [(q.x * 0.5 + 0.5) * W, (1 - (q.y * 0.5 + 0.5)) * H]; };
  const fp = proj(fw), facing = 1;
  let cx = Math.round(fp[0]), cy = Math.round(fp[1]);
  const shrink = Math.abs(st.turn) >= 0.5 ? 1 : 0;
  const key = `${st.expr}|${st.closed ? 1 : 0}|0|${st.expr === "impact" ? 0 : st.gx}|${shrink}`;
  const spr = cfg.faces[key]; let nudge = 0, gap = 99;
  if (spr) {
    const bodyAt = (x, y) => x >= 0 && x < W && y >= 0 && y < H && ids[y * W + x] === 1;
    for (const q of spr.eyes) { const x = cx + q[0], y = cy + q[1]; let l = 0, r = 0; while (bodyAt(x - l - 1, y)) l++; while (bodyAt(x + r + 1, y)) r++; gap = Math.min(gap, l, r); }
    for (const q of spr.px) { const x = cx + q[0], y = cy + q[1]; if (x >= 0 && x < W && y >= 0 && y < H) { const c = pal[q[2]], o = (y * W + x) * 3; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; } }
  }
  // joint check: the kettle's pieces must be ONE connected shape (spout and bail sunk into the body), with a real contact between spout and body
  let jc = 0, comps = 0;
  { const isK = (o) => { const q = ids[o]; return q === 1 || q === 7 || q === 8 || q === 9 || q === 10; }, seen = new Uint8Array(W * H);
    for (let o = 0; o < W * H; o++) { if (!isK(o)) continue; const x = o % W, y = (o / W) | 0;
      if (ids[o] === 8) { for (const n of [x > 0 ? o - 1 : -1, x < W - 1 ? o + 1 : -1, y > 0 ? o - W : -1, y < H - 1 ? o + W : -1]) if (n >= 0 && ids[n] === 1) { jc++; break; } }
      if (seen[o]) continue; let n = 0; const st = [o]; seen[o] = 1;
      while (st.length) { const c = st.pop(); n++; const cx_ = c % W, cy_ = (c / W) | 0; for (const q of [cx_ > 0 ? c - 1 : -1, cx_ < W - 1 ? c + 1 : -1, cy_ > 0 ? c - W : -1, cy_ < H - 1 ? c + W : -1]) if (q >= 0 && !seen[q] && isK(q)) { seen[q] = 1; st.push(q); } }
      if (n >= 6) comps++; } }
  // quantise to the palette (every pixel is a palette colour already; this only repairs rounding)
  for (let o = 0; o < W * H; o++) { const k = nearestPal(out[o * 3], out[o * 3 + 1], out[o * 3 + 2]), c = pal[k]; out[o * 3] = c[0]; out[o * 3 + 1] = c[1]; out[o * 3 + 2] = c[2]; }
  // shore row per column (for the spray) and the dust anchors
  const shore = new Int16Array(W); for (let x = 0; x < W; x++) { let ys = -1; for (let y = H - 1; y >= 0; y--) if (ids[y * W + x] === 4) { ys = y; break; } shore[x] = ys; }
  const anchor = (v) => { const a = proj(v), b = proj(v.clone().add(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0))); return [a[0], a[1], Math.hypot(b[0] - a[0], b[1] - a[1])]; };
  let s = ""; const CH = 0x8000; for (let q = 0; q < out.length; q += CH) s += String.fromCharCode.apply(null, out.subarray(q, q + CH));
  return { b64: btoa(s), info: { jc, comps, gap, face: [cx, cy], key, facing, nudge, shore: Array.from(shore), takeoff: anchor(S0), contact: anchor(E0), phi, hero: anchor(pos), ground: [hg, e] } };
}

/* ------------------------------------------------------------------ profile pictures: the same kettle, rendered alone on a 270x270 art grid, background composed in Python */
let hiddenAll = false;
export function shot(o) {
  if (!hiddenAll) { scene.children.forEach((c) => { if (c !== hero.tilt) c.visible = false; }); hiddenAll = true; }
  hero.tilt.visible = true;
  camera.clearViewOffset(); camera.fov = o.fov || 46; camera.aspect = 1; camera.updateProjectionMatrix();
  camera.position.set(o.pos[0], o.pos[1], o.pos[2]); camera.lookAt(new THREE.Vector3(o.target[0], o.target[1], o.target[2])); camera.updateMatrixWorld();
  hero.tilt.position.set(0, 0, 0); hero.tilt.rotation.z = -o.tilt * Math.PI / 180; hero.scaleG.scale.set(o.sx, o.sy, o.sx); hero.yaw.rotation.y = o.yaw * Math.PI / 180;
  uni.shared.uBreath.value = 0; uni.shared.uAO.value.set(0, 0, 0, 0); uni.shared.uLight.value.set(...(o.light || [0.86, 0.28, 0.42])).normalize();
  scene.updateMatrixWorld(true); uni.shared.uBallC.value.copy(hero.scaleG.localToWorld(new THREE.Vector3(0, 0.80, 0)));
  uni.shared.uMode.value = 0; R.setRenderTarget(rtC); R.clear(); R.render(scene, camera); R.readRenderTargetPixels(rtC, 0, 0, W, H, bufC);
  uni.shared.uMode.value = 1; R.setRenderTarget(rtD); R.clear(); R.render(scene, camera); R.readRenderTargetPixels(rtD, 0, 0, W, H, bufD);
  R.setRenderTarget(null);
  const out = new Uint8Array(W * H * 3), ids = new Uint8Array(W * H), dep = new Float32Array(W * H);
  for (let y = 0; y < H; y++) { const row = H - 1 - y; for (let x = 0; x < W; x++) { const s = (row * W + x) * 4, p = y * W + x; const id = Math.round(bufD[s + 3]); ids[p] = id; dep[p] = id === 0 ? 1e5 : bufD[s];
    if (id !== 0) { out[p * 3] = bufC[s]; out[p * 3 + 1] = bufC[s + 1]; out[p * 3 + 2] = bufC[s + 2]; } } }
  const mark = new Int32Array(W * H).fill(-1);
  const test = (a, b) => {
    const ia = ids[a], ib = ids[b]; if (ia === 0 && ib === 0) return;
    const dd = Math.abs(dep[a] - dep[b]), mx = Math.max(dep[a], dep[b]);
    if (ia === ib && dd <= 0.035 * mx) return;
    const far = dep[a] > dep[b] ? a : b, near = far === a ? b : a, inear = ids[near], ifar = ids[far];
    if (ia === ib) { if (CLASS[inear] === "k" && inear !== 7) mark[far] = -2; return; }
    const cn = CLASS[inear]; if (!cn) return;
    if (cn === "k" && CLASS[ifar] === "k") { mark[far] = -2; return; }
    mark[far] = near;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; if (x + 1 < W) test(p, p + 1); if (y + 1 < H) test(p, p + W); }
  const kout = PR("kout"), kout2 = PR("kout2"), k0 = PR("k0"), kl = lum(PR("k2"));
  const bg = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) {
    const m = mark[p];
    if (m === -1) { if (ids[p] === 0) bg[p] = 1; continue; }
    const lm = m >= 0 ? lum([out[m * 3], out[m * 3 + 1], out[m * 3 + 2]]) : 0; const c = m === -2 ? k0 : (lm >= kl ? kout2 : kout);
    out[p * 3] = c[0]; out[p * 3 + 1] = c[1]; out[p * 3 + 2] = c[2];
  }
  const ax = hero.scaleG.localToWorld(new THREE.Vector3(0, 0.92, 0));
  const toCam = camera.position.clone().sub(ax); toCam.y = 0; toCam.normalize();
  const fw = ax.clone().add(toCam.multiplyScalar(0.97 * o.sx));
  const proj = (v) => { const q = v.clone().project(camera); return [(q.x * 0.5 + 0.5) * W, (1 - (q.y * 0.5 + 0.5)) * H]; };
  const fp = proj(fw); const cx = Math.round(fp[0]) + (o.faceDx || 0), cy = Math.round(fp[1]) + (o.faceDy || 0);
  const spr = cfg.faces[o.faceKey];
  for (const q of spr.px) { const x = cx + q[0], y = cy + q[1]; if (x >= 0 && x < W && y >= 0 && y < H) { const c = pal[q[2]], p = (y * W + x) * 3; out[p] = c[0]; out[p + 1] = c[1]; out[p + 2] = c[2]; bg[y * W + x] = 0; } }
  // fix5: the ONE body highlight: a round dot (5x5 minus corners) on the upper right of the body with the largest clearance from the grown face box (same rule as pixel3d_m3.js)
  { let bx0 = W, bx1 = -1, by0 = H, by1 = -1;
    for (let o2 = 0; o2 < W * H; o2++) if (ids[o2] === 1) { const x = o2 % W, y = (o2 / W) | 0; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
    if (bx1 > bx0 && spr.box) { const ks = PR("kspec"), fb = [cx + spr.box[0] - 2, cx + spr.box[1] + 2, cy + spr.box[2] - 2, cy + spr.box[3] + 2];
      const isB = (x, y) => x >= 0 && x < W && y >= 0 && y < H && ids[y * W + x] === 1;
      const fits2 = (x0, y0) => { for (let j = -2; j < 7; j++) for (let i = -2; i < 7; i++) { if (!isB(x0 + i, y0 + j)) return false; } return true; };
      let best = null, bs = -1e9;                                   // fix6: the upper LEFT, 2 px inside the silhouette, clear of the grown face box (same rule as pixel3d_m3.js)
      for (let y0 = by0; y0 < cy; y0++) for (let x0 = bx0; x0 < cx; x0++) { if (!fits2(x0, y0)) continue;
        const gx_ = Math.max(fb[0] - (x0 + 4), x0 - fb[1], 0), gy_ = Math.max(fb[2] - (y0 + 4), y0 - fb[3], 0), gap_ = Math.max(gx_, gy_), sc = Math.min(gap_, 6) * 10 + (cx - x0) * 0.1 - (y0 - by0) * 0.35;
        if (sc > bs) { bs = sc; best = [x0, y0]; } }
      if (best) for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) { if ((i === 0 || i === 4) && (j === 0 || j === 4)) continue; const o3 = ((best[1] + j) * W + best[0] + i) * 3; out[o3] = ks[0]; out[o3 + 1] = ks[1]; out[o3 + 2] = ks[2]; } } }
  for (let p = 0; p < W * H; p++) { if (bg[p]) continue; const k = nearestPal(out[p * 3], out[p * 3 + 1], out[p * 3 + 2]), c = pal[k]; out[p * 3] = c[0]; out[p * 3 + 1] = c[1]; out[p * 3 + 2] = c[2]; }
  const tip = proj(hero.yaw.localToWorld(new THREE.Vector3(-1.30, 1.16, 0.52)));
  const b64 = (u8) => { let s = ""; const CH = 0x8000; for (let q = 0; q < u8.length; q += CH) s += String.fromCharCode.apply(null, u8.subarray(q, q + CH)); return btoa(s); };
  const rt = proj(ax.clone().add(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)));
  return { b64: b64(out), bg: b64(bg), info: { face: [cx, cy], tip, ppu: Math.hypot(rt[0] - proj(ax)[0], rt[1] - proj(ax)[1]) } };
}
