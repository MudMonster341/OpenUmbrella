/* kitchen.js - the kitchen-at-night SET as one reusable module (style: market_research_and_intelligence/styles/kitchen_night_3dpixel.md; ADR 0019).
   three.js geometry rendered at the 270x480 art grid, one hard key light (moon, from the window on the left), a hard shadow map, 3-tone toon ramps taken from the palette
   list Python hands in (no colour is ever mixed, so palette misses are zero by construction), outlines from an id+depth pass, a 1 px rim on the lit (left) edge.
   Roles only: lead (kettle), hothead (toaster), elder (fridge), diva (microwave). No story names, no caption text.
   The lead's geometry is a COPY of the kettle in pixel3d_m3.js (lathe body, collar, dome, knob, goose-neck spout, bail), re-shaded here; the original file is untouched.
   World units: camera A is set so that 1 unit = 1 art px at depth z = 0 (camera at z = D = 800, fov 33.4). g(z) = world units per art px at depth z.
   Every placement below is written in ART PIXELS of camera A (the numbers table of the series bible) and converted with wx/wy/boxAt. three.js loads from jsDelivr at run time. */
import * as THREE from "three";

export const W = 270, H = 480, D = 800;
const ZW = -370;                       // the north wall plane
const YC = -87.75;                     // counter top height: puts the lead's base plate at art rows 306-318 in camera A
const YF = -378;                       // floor
const g = (z) => (D - z) / D;
const wx = (px, z) => (px - 135) * g(z);
const wy = (py, z) => (240 - py) * g(z);
const KEY = new THREE.Vector3(-0.45, 0.80, 0.40).normalize();      // towards the moon: from the window on the left, high, a little in front
const SHADE = new THREE.Vector3(-0.28, 0.26, 0.93).normalize();    // ep01 r2 (ported from the lead look test fix6): the lead's toon key is a FRONT THREE-QUARTER light from the upper left (the moon side)

let R, scene, camera, rtC, rtD, rtS, lightCam, cfg, pal, PHI, uni, palMap = new Map();
const bufC = new Uint8Array(W * H * 4), bufD = new Float32Array(W * H * 4);
const casters = [], OBJ = [null];
const S = {};                                                       // handles to animated things
const MUGX = 168;                                                   // ep01 r2: the mug stands 18 art px right of the spout tip so the spit and the mug fit one close frame

/* ------------------------------------------------------------------ shaders */
const VERT = `
varying vec3 vN; varying vec3 vW; varying vec2 vUv;
void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vUv = uv; vN = normalize(transpose(inverse(mat3(modelMatrix))) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }`;
const FRAG = `
uniform int uMode; uniform float uId; uniform vec3 uC[6];
uniform float uBias, uBall, uToon, uTile, uPatchOn, uRecv, uOx, uPK;
uniform vec3 uKey, uShade, uBallC; uniform sampler2D uShadowTex; uniform mat4 uLightVP;
uniform vec4 uGP[6]; uniform vec4 uGR[6]; uniform vec3 uGC1[6]; uniform vec3 uGC2[6];
varying vec3 vN; varying vec3 vW; varying vec2 vUv;
float shadowAt(vec3 wp){ vec4 lp = uLightVP * vec4(wp, 1.0); vec3 p = lp.xyz / lp.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return 0.0; float s = texture2D(uShadowTex, p.xy).r; return (p.z - 0.0016 > s) ? 1.0 : 0.0; }
float patchAt(vec3 P){ float u = P.x - (P.z + 370.0) * 0.30 - uOx, v = P.y + (P.z + 370.0) * 0.40;
  bool inside = u > -197.0 && u < -89.0 && v > -32.0 && v < 146.0; bool mull = abs(u + 143.0) < 2.2 || abs(v - 57.0) < 2.2; return (inside && !mull) ? 1.0 : 0.0; }
void main(){
  if (uMode == 1) { gl_FragColor = vec4(length(cameraPosition - vW), 0.0, 0.0, uId); return; }
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  int idx = 1; float d;
  if (uToon > 0.5) { vec3 bd = vW - uBallC; bd.x *= 0.90; bd.y *= 0.92; vec3 Ns = (uBall > 0.5) ? normalize(bd) : N; d = dot(Ns, uShade); idx = 1; if (d > 0.45) idx = 2; if (d < 0.12) idx = 0; }   // fix6 thresholds: the lit tone covers the face, one shade crescent on the far (right) limb
  else { d = dot(N, uKey) + uBias; float pt = (uPatchOn > 0.5) ? patchAt(vW) : 0.0; int i0 = (d > 0.70) ? 2 : ((d > 0.22) ? 1 : 0); d += pt * uPK; idx = (d > 0.70) ? 2 : ((d > 0.22) ? 1 : 0);
    if (uTile > 0.5) { float tv; float gr = 0.0;
      if (uTile < 1.5) { float th = 17.5, tw = 41.0; float row = floor(vW.y / th); float xo = vW.x + mod(row, 2.0) * tw * 0.5; gr = (fract(vW.y / th) < 1.5 / th || fract(xo / tw) < 1.5 / tw) ? 1.0 : 0.0; }
      else { gr = (fract(vW.x / 64.0) < 1.6 / 64.0 || fract(vW.z / 64.0) < 1.6 / 64.0) ? 1.0 : 0.0; }
      if (gr > 0.5) { idx = max(idx - 1, 0); i0 = max(i0 - 1, 0); } }
    if (uRecv > 0.5 && shadowAt(vW) > 0.5) idx = 3 + i0; }
  vec3 col = uC[idx];
  if (uRecv > 0.5) for (int k = 0; k < 6; k++) { if (uGR[k].z < 0.5) continue; vec3 dv = vW - uGP[k].xyz; if (uGP[k].w > 0.5) dv.y = 0.0; float dd = length(dv) / uGR[k].z;
    if (dd < uGR[k].x) col = uGC2[k]; else if (dd < uGR[k].y) col = uGC1[k]; }
  gl_FragColor = vec4(col, 1.0);
}`;
const FRAG_FLAT = `uniform int uMode; uniform float uId; uniform vec3 uCol; varying vec3 vN; varying vec3 vW; varying vec2 vUv;
void main(){ if (uMode == 1) { gl_FragColor = vec4(length(cameraPosition - vW), 0.0, 0.0, uId); return; } gl_FragColor = vec4(uCol, 1.0); }`;
const FRAG_TEX = `uniform int uMode; uniform float uId; uniform sampler2D uMap; varying vec3 vN; varying vec3 vW; varying vec2 vUv;
void main(){ if (uMode == 1) { gl_FragColor = vec4(length(cameraPosition - vW), 0.0, 0.0, uId); return; } gl_FragColor = vec4(texture2D(uMap, vUv).rgb, 1.0); }`;
const FRAG_DEPTH = `void main(){ gl_FragColor = vec4(gl_FragCoord.z, 0.0, 0.0, 1.0); }`;

/* ------------------------------------------------------------------ helpers */
const rgb3 = (c) => new THREE.Vector3(c[0] / 255, c[1] / 255, c[2] / 255);
const PR = (n) => pal[PHI[n]];
const V3 = (n) => rgb3(PR(n));
function reg(name, o) { OBJ.push(Object.assign({ name, outl: true, prio: 5, rim: true, self: false, out: null, rimc: null }, o)); return OBJ.length - 1; }
/* a lit material: ramp name, options: bias, toon, ball, tile, outl, prio, rim, self, patch (default on), recv (default on) */
function M(ramp, o = {}) {
  const id = reg(o.name || ramp, { outl: o.outl !== false, prio: o.prio === undefined ? 5 : o.prio, rim: o.rim !== false && !o.toon ? true : !!o.rim, self: !!o.self, out: PR(ramp + "_o"), rimc: PR(ramp + "_r") });
  const C = ["d", "m", "l", "sd", "sm", "sl"].map((s) => V3(ramp + "_" + s));
  const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: o.double ? THREE.DoubleSide : THREE.FrontSide, uniforms: Object.assign({
    uC: { value: C }, uId: { value: id }, uBias: { value: o.bias || 0 }, uBall: { value: o.ball ? 1 : 0 }, uToon: { value: o.toon ? 1 : 0 }, uTile: { value: o.tile || 0 },
    uPatchOn: { value: o.patch === false ? 0 : 1 }, uRecv: { value: o.recv === false ? 0 : 1 } }, uni.shared) });
  m.userData.id = id; return m;
}
function F(colName, name, o = {}) {      // flat (emissive) colour
  const id = reg(name || colName, { outl: !!o.outl, prio: o.prio === undefined ? 4 : o.prio, rim: false, out: o.out ? PR(o.out) : null });
  return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG_FLAT, side: THREE.DoubleSide, uniforms: { uMode: uni.shared.uMode, uId: { value: id }, uCol: { value: V3(colName) } } });
}
function T(canvas, name, o = {}) {       // unlit texture decal, one texel = one art px
  const id = reg(name, { outl: !!o.outl, prio: o.prio === undefined ? 4 : o.prio, rim: false, out: o.out ? PR(o.out) : null });
  const tex = new THREE.CanvasTexture(canvas); tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
  const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG_TEX, uniforms: { uMode: uni.shared.uMode, uId: { value: id }, uMap: { value: tex } } }); m.userData.tex = tex; return m;
}
function canvas(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.imageSmoothingEnabled = false;
  const px = (n) => { const q = PR(n); return `rgb(${q[0]},${q[1]},${q[2]})`; };
  const rect = (n, a, b, cw, ch) => { x.fillStyle = px(n); x.fillRect(a, b, cw, ch); };
  draw(rect, x, w, h); return c;
}
const add = (m, cast = true) => { scene.add(m); if (cast) casters.push(m); return m; };
function box(mat, w, h, d, x, y, z, cast = true) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return add(m, cast); }
function boxX(mat, x0, x1, y0, y1, z0, z1, cast = true) { return box(mat, x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, cast); }
/* a screen rectangle of camera A, at depth zF (the front face), extruded back by dep world units */
function boxAt(mat, pxL, pxR, pyT, pyB, zF, dep, cast = true) { const s = g(zF); return box(mat, (pxR - pxL) * s, (pyB - pyT) * s, dep, wx((pxL + pxR) / 2, zF), wy((pyT + pyB) / 2, zF), zF - dep / 2, cast); }
/* a thing standing on the counter whose front-bottom edge is at art row pyB: its depth follows from the row */
function zForRow(pyB) { return D - (-YC) * D / (pyB - 240); }
function rrBox(mat, w, h, d, r, x, y, z) {                   // rounded-rectangle prism, centred
  const sh = new THREE.Shape(), a = -w / 2, b = -h / 2;
  sh.moveTo(a + r, b); sh.lineTo(-a - r, b); sh.quadraticCurveTo(-a, b, -a, b + r); sh.lineTo(-a, -b - r); sh.quadraticCurveTo(-a, -b, -a - r, -b); sh.lineTo(a + r, -b); sh.quadraticCurveTo(a, -b, a, -b - r); sh.lineTo(a, b + r); sh.quadraticCurveTo(a, b, a + r, b);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 8 }); geo.translate(0, 0, -d / 2);
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return add(m);
}
function cyl(mat, r0, r1, h, x, y, z, seg = 20) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, h, seg), mat); m.position.set(x, y + h / 2, z); return add(m); }
function taperTube(pts, radii, segs = 18, rad = 14) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))); const pos = [], nor = [], idx = [];
  for (let i = 0; i <= segs; i++) { const t = i / segs, c = curve.getPoint(t), Tg = curve.getTangent(t).normalize();
    const n1 = new THREE.Vector3(0, 0, 1), n2 = new THREE.Vector3().crossVectors(Tg, n1).normalize(); const ri = radii[0] + (radii[1] - radii[0]) * t;
    for (let a = 0; a < rad; a++) { const an = (a / rad) * Math.PI * 2, d = n1.clone().multiplyScalar(Math.cos(an)).add(n2.clone().multiplyScalar(Math.sin(an))); pos.push(c.x + d.x * ri, c.y + d.y * ri, c.z + d.z * ri); nor.push(d.x, d.y, d.z); } }
  for (let i = 0; i < segs; i++) for (let a = 0; a < rad; a++) { const a2 = (a + 1) % rad, v0 = i * rad + a, v1 = i * rad + a2, v2 = (i + 1) * rad + a, v3 = (i + 1) * rad + a2; idx.push(v0, v2, v1, v1, v2, v3); }
  const gg = new THREE.BufferGeometry(); gg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); gg.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); gg.setIndex(idx); return gg;
}
function nearestPal(r, g_, b) { const k = (r << 16) | (g_ << 8) | b; let v = palMap.get(k); if (v !== undefined) return v; let best = 0, bd = 1e9;
  for (let i = 0; i < pal.length; i++) { const p = pal[i], d = (p[0] - r) ** 2 * 0.3 + (p[1] - g_) ** 2 * 0.59 + (p[2] - b) ** 2 * 0.11; if (d < bd) { bd = d; best = i; } } palMap.set(k, best); return best; }

/* ------------------------------------------------------------------ the set */
export async function init(c) {
  cfg = c; pal = c.palette.rgb; PHI = {}; c.palette.names.forEach((n, i) => { PHI[n] = i; });
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.setClearColor(0x000000, 0); R = renderer;
  const nearest = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, generateMipmaps: false };
  rtC = new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedByteType, ...nearest }); rtD = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, ...nearest });
  rtS = new THREE.WebGLRenderTarget(2048, 2048, { type: THREE.FloatType, ...nearest });
  lightCam = new THREE.OrthographicCamera(-640, 640, 640, -640, 1, 2400); lightCam.position.copy(KEY.clone().multiplyScalar(1000).add(new THREE.Vector3(0, -120, -120))); lightCam.lookAt(0, -120, -120); lightCam.updateMatrixWorld(); lightCam.updateProjectionMatrix();
  const lightVP = new THREE.Matrix4().multiplyMatrices(lightCam.projectionMatrix, lightCam.matrixWorldInverse);
  const gp = [], gr = [], gc1 = [], gc2 = [];
  for (let k = 0; k < 6; k++) { gp.push(new THREE.Vector4(0, 0, 0, 0)); gr.push(new THREE.Vector4(0, 0, 0, 0)); gc1.push(new THREE.Vector3()); gc2.push(new THREE.Vector3()); }
  uni = { shared: { uMode: { value: 0 }, uKey: { value: KEY.clone() }, uShade: { value: SHADE.clone() }, uBallC: { value: new THREE.Vector3() }, uOx: { value: 0 }, uPK: { value: 0.32 }, uShadowTex: { value: rtS.texture }, uLightVP: { value: lightVP },
    uGP: { value: gp }, uGR: { value: gr }, uGC1: { value: gc1 }, uGC2: { value: gc2 } } };
  scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(2 * Math.atan(240 / D) * 180 / Math.PI, W / H, 5, 3500);

  /* ---- palette-bound materials */
  const mWall = M("wall", { name: "wall", prio: 0, outl: false, rim: false }), mTile = M("wall", { name: "tile", prio: 1, outl: false, tile: 1, bias: 0.08, rim: false });
  const mCounter = M("counter", { name: "counter", prio: 3, bias: -0.16, rim: false }), mCab = M("cab", { name: "cabinet", prio: 2, rim: false }), mFloor = M("floor", { name: "floor", prio: 1, tile: 2, bias: -0.1, outl: false, rim: false });
  const mWood = M("wood", { name: "frame", prio: 4, bias: -0.05 }), mSteel = M("steel", { name: "steel", prio: 5, bias: -0.22 }), mSteelB = M("steel", { name: "basin", prio: 3, bias: -0.5, outl: false, rim: false });
  const mDoor = M("wall", { name: "door", prio: 2, bias: 0.0, rim: false });
  const mButter = M("butter", { name: "hothead", bias: -0.28 }), mOrchid = M("orchid", { name: "diva", bias: -0.45 }), mMint = M("mint", { name: "elder", bias: -0.42 });
  const mClay = M("clay", { name: "mug", bias: -0.05 }), mPlant = M("plant", { name: "plant", bias: -0.05 }), mPot = M("pot", { name: "pot" }), mPaper = M("paper", { name: "paper", bias: -0.25 }), mPaperB = M("paper", { name: "paperB", bias: -0.62, outl: false, rim: false });
  const mTab = M("redtab", { name: "tab", bias: 0.1, patch: false }), mLeadBody = M("lead", { name: "lead_body", toon: true, ball: true, self: true, rim: true, patch: false, recv: false });
  const mLead = (nm) => M("lead", { name: nm, toon: true, self: true, rim: false, patch: false, recv: false, double: true });
  const mLeadLid = mLead("lead_lid"), mLeadSpout = mLead("lead_spout"), mLeadHandle = mLead("lead_handle"), mLeadKnob = mLead("lead_knob"), mLeadCollar = mLead("lead_collar");
  const mPlate = M("steel", { name: "base", bias: -0.4 });
  const mInk = F("ink", "ink", { prio: 6 }), mLED = F("sglow2", "led", { prio: 6 }), mFG = F("fglow2", "fglow", { prio: 6 }), mSky = null;
  S.mLED = mLED; S.mFG = mFG;

  /* ---- shells: walls, counter, cabinets, floor */
  { const m = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1200), mWall); m.position.set(0, 100, ZW); scene.add(m); }                                                  // north wall
  { const m = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1200), mWall); m.position.set(-440, 100, -100); m.rotation.y = Math.PI / 2; scene.add(m); }               // west wall (the door's)
  { const m = new THREE.Mesh(new THREE.PlaneGeometry(1400, 800), mFloor); m.rotation.x = -Math.PI / 2; m.position.set(0, YF, 100); scene.add(m); }                    // floor
  // backsplash tile run: from the counter up to art row 215 (the wall's own tone is the plain wall above it)
  { const y1 = wy(215, ZW), y0 = YC; const m = new THREE.Mesh(new THREE.PlaneGeometry(900, y1 - y0), mTile); m.position.set(0, (y0 + y1) / 2, ZW + 0.4); scene.add(m); }
  // counter top (a hole for the sink), front lip, cabinets with door panels
  const TH = 14, cy = YC - TH / 2, SX0 = -369, SX1 = -150, SZ0 = -330, SZ1 = -120;
  boxX(mCounter, -440, SX0, YC - TH, YC, ZW, 20); boxX(mCounter, SX0, SX1, YC - TH, YC, SZ1, 20); boxX(mCounter, SX0, SX1, YC - TH, YC, ZW, SZ0); boxX(mCounter, SX1, 700, YC - TH, YC, ZW, 20);
  boxX(mCab, -440, 700, YF, YC - TH, ZW, 14);
  for (let i = 0; i < 6; i++) { const x0 = -430 + i * 170; boxX(mCab, x0 + 3, x0 + 167, YF + 6, YC - TH - 4, 14, 18); boxX(mSteel, x0 + 150, x0 + 154, YC - TH - 70, YC - TH - 22, 18, 22); }
  // sink: basin box (inside faces), steel rim, tap
  const BY = YC - 78;
  boxX(mSteelB, SX0, SX1, BY, BY + 2, SZ0, SZ1, false); boxX(mSteelB, SX0, SX0 + 2, BY, YC, SZ0, SZ1, false); boxX(mSteelB, SX1 - 2, SX1, BY, YC, SZ0, SZ1, false); boxX(mSteelB, SX0, SX1, BY, YC, SZ0, SZ0 + 2, false); boxX(mSteelB, SX0, SX1, BY, YC, SZ1 - 2, SZ1, false);
  boxX(mSteel, SX0 - 5, SX1 + 5, YC, YC + 2.4, SZ1 - 1, SZ1 + 6); boxX(mSteel, SX0 - 5, SX1 + 5, YC, YC + 2.4, SZ0 - 6, SZ0 + 1); boxX(mSteel, SX0 - 5, SX0 + 1, YC, YC + 2.4, SZ0, SZ1); boxX(mSteel, SX1 - 1, SX1 + 5, YC, YC + 2.4, SZ0, SZ1);
  boxX(mInk, -300, -292, BY + 2, BY + 2.6, -230, -222, false);                                                                                                        // the drain
  { const tx = -176, tz = -318; cyl(mSteel, 9, 8, 8, tx, YC + 2.4, tz);
    const tube = new THREE.Mesh(taperTube([[tx, YC + 8, tz], [tx, YC + 52, tz], [tx, YC + 70, tz + 14], [tx + 0, YC + 62, tz + 52], [tx, YC + 30, tz + 66]], [5.5, 4.6], 28, 14), mSteel); add(tube);
    boxX(mSteel, tx + 7, tx + 25, YC + 14, YC + 19, tz - 2, tz + 3); }
  // window (wall opening drawn as a sky panel with a frame), sill, plant
  { const s = g(ZW + 1); const sky = canvas(74, 122, (rect) => { rect("sky0", 0, 0, 74, 122); rect("sky1", 0, 60, 74, 40); rect("sky2", 0, 100, 74, 22); rect("sky3", 0, 112, 74, 10); rect("moon_r", 42, 20, 12, 12); rect("moon", 43, 21, 10, 10); rect("sky0", 48, 21, 5, 4);
      for (const [a, b] of [[8, 14], [20, 40], [60, 62], [12, 78], [30, 24], [66, 90], [52, 48]]) rect("star", a, b, 1, 1); });
    const sm = T(sky, "sky", { prio: 1 }); const m = new THREE.Mesh(new THREE.PlaneGeometry(74 * s, 122 * s), sm); m.position.set(wx(37, ZW), wy(201, ZW), ZW + 1); scene.add(m);
    const fz0 = ZW + 1, fz1 = ZW + 7; const bx = (a, b, c_, d_) => boxX(mWood, wx(a, fz1), wx(b, fz1), wy(d_, fz1), wy(c_, fz1), fz0, fz1);
    bx(-6, 80, 135, 141); bx(-6, 0, 135, 268); bx(72, 80, 135, 268); bx(35, 39, 135, 268); bx(0, 74, 199, 203);
    boxX(mWood, wx(-6, ZW + 24), wx(86, ZW + 24), wy(270, ZW + 24), wy(262, ZW + 24), ZW, ZW + 24);
    const sy = wy(262, ZW + 12);
    cyl(mPot, 10, 8, 14, wx(66, ZW + 12), sy, ZW + 12); for (let i = 0; i < 5; i++) { const a = -0.7 + i * 0.35; const cn = new THREE.Mesh(new THREE.ConeGeometry(4, 26 - Math.abs(i - 2) * 4, 5), mPlant); cn.position.set(wx(66, ZW + 12) + Math.sin(a) * 9, sy + 24 + Math.cos(a) * 3, ZW + 12); cn.rotation.z = -a * 0.8; add(cn); } }
  // shelf with two jars
  { const z1 = ZW + 24; boxX(mWood, wx(168, z1), wx(232, z1), wy(154, z1), wy(150, z1), ZW, z1); const sy = wy(150, z1);
    cyl(mSteel, 9, 9, 22, wx(180, ZW + 12), sy, ZW + 12); cyl(mPaper, 8, 8, 16, wx(200, ZW + 12), sy, ZW + 12); cyl(mClay, 7, 7, 12, wx(218, ZW + 12), sy, ZW + 12); }
  // stove clock on the wall under the shelf (digits are a decal; glow level changes per frame)
  { const z1 = ZW + 5, s = g(z1); const cv = canvas(30, 14, () => {}); S.clockCv = cv; const cm = T(cv, "clock", { outl: true, out: "ink", prio: 6 }); S.clockM = cm;
    boxAt(mInk, 174, 208, 222, 238, z1, 5); const m = new THREE.Mesh(new THREE.PlaneGeometry(30 * s, 14 * s), cm); m.position.set(wx(191, z1), wy(230, z1), z1 + 0.3); scene.add(m); S.clockPos = new THREE.Vector3(wx(191, z1), wy(230, z1), z1 + 2); }

  /* ---- the pad in its tray, hanging directly above the lead's base */
  { const zt = ZW + 8, zp = ZW + 11, s = g(zp), st = g(zt);
    boxAt(mWood, 95, 156, 136, 197, zt, 8); boxAt(mWood, 93, 158, 136, 142, zt + 3, 6);                                           // tray plate and its top rim
    boxAt(mPaperB, 145, 153, 142, 178, zt + 0.5, 5, false);                                                                       // the side window: the stack's edge seen from the side
    S.slabs = []; for (let i = 0; i < 9; i++) S.slabs.push(boxAt(i % 2 ? mPaper : mPaperB, 145, 153, 142 + i * 4, 144 + i * 4, zt + 0.7, 5, false));
    for (let i = 4; i >= 1; i--) boxAt(i % 2 ? mPaperB : mPaper, 99, 143, 140 + i, 190 + i, zp - i * 1.2, 1.2, false);           // page edges: each page below shows 1 px at the bottom
    const drawPage = (rect, wet, dg) => { const r0 = [99, 40, 35, 31][wet];                                                           // ep01 r2: ONE day per page: a red header, one big date, the lower third wets in two tones
      rect("paper_l", 0, 0, 44, 50); rect("tabred", 0, 0, 44, 7); rect("redtab_d", 0, 6, 44, 1); rect("ink", 8, 2, 3, 3); rect("ink", 33, 2, 3, 3);
      rect("paper_m", 6, 41, 32, 1); rect("paper_m", 6, 45, 20, 1);
      if (wet > 0) { const w1 = [0, 1, 1, 0, -1, 0, 1, 1, 0, -1, -1, 0, 1], w2 = [1, 0, 0, -1, 0, 1, 1, 0, 0, -1];
        for (let x = 0; x < 44; x++) { const e1 = r0 + w1[(x + wet) % 13]; rect("paper_sm", x, e1, 1, 50 - e1); const e2 = Math.round(r0 + (50 - r0) * 0.55) + w2[(x * 3 + wet) % 10]; rect("paper_sd", x, e2, 1, 50 - e2); }
        for (const x of [5, 13, 22, 31, 39]) rect("paper_d", x, 44 - wet * 2 + (x % 5), 1, 4 + (x % 3)); }
      dg.split("").forEach((ch, i) => { const gl = FONT3[ch]; for (let q = 0; q < 9; q++) if (gl[q] === "1") rect("ink", 34 + i * 4 + (q % 3), 9 + Math.floor(q / 3), 1, 1); });       // r3: the date is a 3x3 corner glyph (3 art px tall in A), the chip is the number to read
      rect("paper_o", 0, 49, 44, 1); };
    const pg = canvas(44, 50, (rect) => drawPage(rect, 0, "17")); S.pgCv = pg; S.pgWet = 0; S.drawPage = drawPage;
    const pm = T(pg, "pagefaces", { outl: true, out: "paper_o", prio: 5 }); const pgeo = new THREE.PlaneGeometry(44 * s, 50 * s, 1, 4); const m = new THREE.Mesh(pgeo, pm); m.position.set(wx(121, zp), wy(165, zp), zp + 0.2); scene.add(m);
    S.page = m; S.pageGeo0 = Float32Array.from(pgeo.attributes.position.array); S.pageS = s; S.pageM = pm;
    { const tg = new THREE.BoxGeometry(16 * s, 16 * s, 1.2); tg.translate(0, -8 * s, 0); const tm = new THREE.Mesh(tg, mPaper); tm.position.set(wx(117, zp + 0.1), wy(190, zp + 0.1), zp + 0.1 - 0.6); scene.add(tm); S.tongue = tm; S.tongue0 = tm.position.clone(); }
    S.tabPx = { x0: 153, x1: 161, base: 140, zt: zt + 3 }; S.tab = boxAt(mTab, 153, 161, 170, 175, zt + 3, 5, true); S.tab0 = S.tab.position.clone(); S.padZ = [zp, zt]; }

  /* ---- the lead's heater base (with its LED), the lead, the mug, the sleepers */
  const zfP = -100, plateTop = YC + 9, zc = -131.5;
  { const s = g(zfP); const base = new THREE.Mesh(new THREE.BoxGeometry(64 * s, 9, 56 * s), mPlate); base.position.set(wx(116, zfP), YC + 4.5, zc); add(base);
    box(mInk, 40 * s, 1.2, 1, wx(116, zfP), YC + 3, zfP + 0.2, false); box(mLED, 3 * s, 2.6, 1.2, wx(138, zfP), YC + 4.2, zfP + 0.3, false); S.ledPos = new THREE.Vector3(wx(138, zfP), YC + 4.2, zfP + 2); }
  { const sc = 33.2, prof = [new THREE.Vector2(0, 0), new THREE.Vector2(0.70, 0), new THREE.Vector2(0.76, 0.03), new THREE.Vector2(0.82, 0.10)];
    for (let i = 0; i <= 24; i++) { const y = 0.18 + (i / 24) * 1.32, ny = (y - 0.80) / 0.80, e = ny < 0 ? 2 + 1.2 * ny * ny : 2; prof.push(new THREE.Vector2(Math.max(0.02, Math.pow(Math.max(0, 1 - Math.pow(Math.abs(ny), e)), 1 / e)), y)); }
    const yaw = new THREE.Group(); yaw.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 40), mLeadBody));
    yaw.add(new THREE.Mesh(new THREE.LatheGeometry([[0.58, 1.46], [0.70, 1.47], [0.73, 1.51], [0.70, 1.56], [0.56, 1.58]].map((p) => new THREE.Vector2(p[0], p[1])), 36), mLeadCollar));
    const dp = []; for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; dp.push(new THREE.Vector2(Math.cos(a) * 0.54, 1.58 + Math.sin(a) * 0.30)); }
    const lidG = new THREE.Group(); lidG.add(new THREE.Mesh(new THREE.LatheGeometry(dp, 32), mLeadLid)); const knob = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 9), mLeadKnob); knob.position.y = 1.97; lidG.add(knob);
    const mWhistle = mLeadKnob; const wcap = new THREE.Group(); { const cp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.13, 14), mWhistle); cp.position.set(0.30, 1.86, 0.0); wcap.add(cp); const cp2 = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 14), mWhistle); cp2.position.set(0.30, 1.935, 0.0); wcap.add(cp2); } lidG.add(wcap);
    yaw.add(lidG); S.lidG = lidG; S.wcap = wcap;
    const tp = [[-0.50, 0.40, 0], [-0.88, 0.50, 0.12], [-1.18, 0.78, 0.32], [-1.30, 1.16, 0.52]]; yaw.add(new THREE.Mesh(taperTube(tp, [0.36, 0.115], 24, 20), mLeadSpout));
    { const a = new THREE.Vector3(...tp[3]), b = new THREE.Vector3(...tp[2]), dir = a.clone().sub(b).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.105, 18), F("lead_o", "spout_hole", { prio: 6 })); disc.position.copy(a).add(dir.clone().multiplyScalar(0.012)); disc.quaternion.copy(q); yaw.add(disc);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.03, 8, 20), mLeadSpout); lip.position.copy(a); lip.quaternion.copy(q); yaw.add(lip); S.spoutLocal = a.clone(); }
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.80, 0.075, 8, 32, Math.PI), mLeadHandle); handle.scale.set(1, 1.25, 1); handle.position.set(0, 1.38, 0); yaw.add(handle);
    yaw.scale.x = -1;                                                                  // the spout goes to the right (the series bible): a mirrored copy of the kettle
    const grp = new THREE.Group(); grp.add(yaw); grp.scale.set(sc, sc * 0.93, sc); grp.position.set(wx(121.5, zc), plateTop, zc); grp.rotation.y = -0.30; scene.add(grp);
    grp.traverse((o) => { if (o.isMesh) casters.push(o); });
    S.lead = grp; S.leadYaw = yaw; S.leadScale = sc; S.lead0 = { p: grp.position.clone(), sc }; S.zc = zc; }
  { const zf = zForRow(322), s = g(zf), r = 9.5 * s; S.mugM = [cyl(mClay, r, r, 22 * s, wx(MUGX, zf), YC, zf - r)];                                                                // the mug on the right of the base
    const hd = new THREE.Mesh(new THREE.TorusGeometry(r * 0.48, r * 0.12, 8, 18), mClay); hd.position.set(wx(MUGX, zf) + r + 1, YC + 11 * s, zf - r); add(hd); S.mugM.push(hd);
    S.teaMat = F("ink", "tea", { prio: 6 }); const tea = new THREE.Mesh(new THREE.CircleGeometry(r * 0.86, 20), S.teaMat); S.mugM.push(tea); S.mugPos0 = S.mugM.map((o) => o.position.clone()); S.mugTop = new THREE.Vector3(wx(MUGX, zf), YC + 22 * s + 0.05, zf - r); S.mugR = r; S.mugZ = zf; tea.rotation.x = -Math.PI / 2; tea.position.set(wx(MUGX, zf), YC + 22 * s + 0.05, zf - r); scene.add(tea); }
  { const zf = zForRow(312), s = g(zf);                                                                                                                                  // the sleeping toaster on the drainer
    boxAt(mSteel, 10, 84, 308, 312, zf + 8, 70 * s, true); box(mSteel, 74 * s, 3, 3, wx(47, zf + 8), YC + 5, zf + 10, false);
    rrBox(mButter, 60 * s, 46 * s, 44 * s, 9, wx(48, zf), YC + 4 + 23 * s, zf - 22 * s);
    for (const dx of [-12, 12]) box(mInk, 6 * s, 0.8, 30 * s, wx(48 + dx, zf), YC + 4 + 46 * s + 0.2, zf - 22 * s, false);
    box(mSteel, 5 * s, 18 * s, 4, wx(78, zf) + 1, YC + 4 + 28 * s, zf + 1, true); }
  { const zf = zForRow(306), s = g(zf), x0 = wx(180, zf), x1 = wx(246, zf), w_ = x1 - x0, h_ = 50 * s;                                                              // the sleeping microwave, back right
    rrBox(mOrchid, w_, h_, 56 * s, 7, (x0 + x1) / 2, YC + h_ / 2, zf - 28 * s);
    box(mInk, w_ * 0.64, h_ * 0.66, 1.4, x0 + w_ * 0.36, YC + h_ * 0.5, zf + 0.5, false); box(mInk, w_ * 0.16, h_ * 0.30, 1.4, x0 + w_ * 0.88, YC + h_ * 0.72, zf + 0.5, false);
    for (let i = 0; i < 3; i++) box(mOrchid, w_ * 0.14, 3.2, 1.0, x0 + w_ * 0.88, YC + h_ * (0.44 - i * 0.12), zf + 0.7, false); }

  /* ---- the fridge (right, asleep, faceless) with its door-edge glow line */
  { const fx0 = 175, fx1 = 399, fz0 = -146, fz1 = ZW + 2, ytop = YF + 580;
    boxX(mMint, fx0, fx1, YF, ytop, fz1, fz0); boxX(mMint, fx0 + 1, fx1 - 1, YF + 6, ytop - 6, fz0 - 0.5, fz0 + 4.0);
    boxX(mInk, fx0 + 2, fx1 - 2, 8, 12, fz0 + 3.9, fz0 + 4.6, false);                                                          // the freezer seam
    boxX(mSteel, fx1 - 30, fx1 - 24, 24, 118, fz0 + 4, fz0 + 11); boxX(mSteel, fx1 - 30, fx1 - 24, -230, -66, fz0 + 4, fz0 + 11);                // handle strips
    S.fglowBox = box(mFG, 2.6, 330, 1.2, fx0 + 1.7, -20, fz0 + 4.2, false);                                                      // the door's glow line (light leaking at the edge)
    S.fglowPos = new THREE.Vector3(fx0 + 1.7, -20, fz0 + 6);
    const nt = canvas(60, 74, (rect) => { rect("paper_m", 0, 0, 60, 74); rect("paper_d", 0, 0, 60, 2); rect("paper_d", 0, 72, 60, 2); rect("paper_d", 0, 0, 2, 74); rect("paper_d", 58, 0, 2, 74);
      for (let y = -17; y <= 17; y++) for (let x = -17; x <= 17; x++) { const d = Math.sqrt(x * x + y * y); if (d <= 17.5 && d > 14.5) rect("devshade", 30 + x, 26 + y, 1, 1); else if (d <= 14.5) rect("devwhite", 30 + x, 26 + y, 1, 1); if (d > 9 && d < 12 && x > -8 && x < 8 && y > 0) rect("cyan", 30 + x, 26 + y, 1, 1); }
      
      for (let y = 50; y < 68; y++) for (let x = 6; x < 54; x++) { const d = Math.hypot((x - 30) / 24, (y - 59) / 9); if (d <= 1 && d > 0.84) rect("tabred", x, y, 1, 1); }
      for (let r = 0; r < 2; r++) for (let c = 0; c < 6; c++) rect("paper_sd", 11 + c * 6, 54 + r * 6, 3, 3); });
    const nm = T(nt, "note", { outl: true, out: "paper_o", prio: 5 }); const m = new THREE.Mesh(new THREE.PlaneGeometry(60, 74), nm); m.position.set(280, 100, fz0 + 4.6); scene.add(m);
    box(F("magnet", "magnet", { prio: 6, outl: true, out: "ink" }), 8, 8, 2, 280, 140, fz0 + 5.4, false); S.noteCv = nt; }

  /* ---- the door (cutaway D): a leaf with a gap at the foot, a warm strip, a shadow of two feet */
  { const dx = -440, dz0 = -120, dz1 = 150, gap = 13, ytop = YF + 620; const lm = M("wood", { name: "doorleaf", prio: 2, bias: -0.1, rim: false });
    boxX(lm, dx, dx + 4, YF + gap, ytop, dz0, dz1); boxX(mWood, dx, dx + 7, YF, ytop + 10, dz0 - 12, dz0); boxX(mWood, dx, dx + 7, YF, ytop + 10, dz1, dz1 + 12); boxX(mWood, dx, dx + 7, ytop, ytop + 10, dz0, dz1);
    boxX(mWood, dx, dx + 8, YF, YF + 8, dz0 - 12, dz1 + 12);                                                          // the skirting under the frame
    box(mSteel, 3, 5, 14, dx + 7, YF + 300, dz1 - 20, false);                                                          // handle knob
    const sg = (nm) => F(nm, "strip", { prio: 3 });                                                                    // the light in the gap and its spill on the floor, 3 hard steps
    boxX(sg("strip2"), dx - 0.1, dx + 0.5, YF + 1, YF + gap, dz0 + 2, dz1 - 2, false);
    const spill = (nm, len, wid, y) => { const sh = new THREE.Shape(); sh.moveTo(0, -wid * 0.5); sh.lineTo(len, -wid * 0.5 - len * 0.5); sh.lineTo(len, wid * 0.5 + len * 0.5); sh.lineTo(0, wid * 0.5); sh.closePath();
      const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), sg(nm)); m.rotation.x = -Math.PI / 2; m.rotation.z = 0; m.position.set(dx + 4, YF + y, (dz0 + dz1) / 2); m.scale.set(1, 1, 1); scene.add(m); return m; };
    const wlen = 270 - 40;
    for (const [nm, len, y] of [["strip0", 118, 0.4], ["strip1", 70, 0.7], ["strip2", 30, 1.0]]) { const sh = new THREE.Shape(); const w2 = wlen / 2 + len * 0.35; sh.moveTo(0, -wlen / 2); sh.lineTo(len, -w2); sh.lineTo(len, w2); sh.lineTo(0, wlen / 2); sh.closePath();
      const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), sg(nm)); m.rotation.x = -Math.PI / 2; m.position.set(dx + 4, YF + y, (dz0 + dz1) / 2); scene.add(m); }
    const shadowM = M("floor", { name: "feetshadow", prio: 3, outl: false, rim: false, bias: -2, patch: false, recv: false });
    for (const fz of [38, 100]) { const fx = (nm, w, l, y, x0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(l, w), nm); m.rotation.x = -Math.PI / 2; m.position.set(dx + 4 + x0, YF + y, fz); scene.add(m); };
      fx(mInk, 24, 20, 1.2, 10); fx(mInk, 18, 52, 1.2, 36); box(mInk, 1, gap - 1, 22, dx + 0.7, YF + gap / 2 + 0.5, fz, false); }
    for (const [cxx, czz] of [[-380, 12], [-340, 90], [-300, 52], [-360, 130], [-250, 20]]) box(F("butter_h", "crumb", { prio: 6, outl: true, out: "butter_o" }), 4, 1.6, 3, cxx, YF + 1, czz, false); }

  scene.updateMatrixWorld(true);
  S.ballC = S.lead.localToWorld(new THREE.Vector3(0, 0.80, 0)); uni.shared.uBallC.value.copy(S.ballC); S.ballC0 = S.ballC.clone();
  S.faceAx = S.lead.localToWorld(new THREE.Vector3(0, 0.92, 0)); S.knob = S.lead.localToWorld(new THREE.Vector3(0, 2.12 , 0)); S.winPt = new THREE.Vector3(wx(37, ZW + 7), wy(215, ZW + 7), ZW + 7); S.mugBot = S.mugTop.clone(); S.mugBot.y = YC;
  return { ok: true, objects: OBJ.length - 1, casters: casters.length };
}

/* ------------------------------------------------------------------ cameras: every one is a position and a look-at point; B and the others also take an anchor (a world point pinned to an art pixel) */
const ZL = -131.5;
const CAMS = {
  A: { pos: [0, 0, D], tgt: [0, 0, 0], fov: 2 * Math.atan(240 / D) * 180 / Math.PI },
  B: { pos: [0, 0, ZL + (D - ZL) / 1.875], tgt: [0, 0, 0], fov: 33.4, anchor: { w: "knob", col: 112, row: 292 } },          // r2: kettle and mug two-shot, the lead's body ~105 px (39% of the width, 45% with spout and handle)
  K: { pos: [0, 0, ZL + (D - ZL) / 1.875], tgt: [0, 0, 0], fov: 33.4, anchor: { w: "knob", col: 134, row: 292 } },         // the same size, the lead centred (the mug out of the frame)
  W: { pos: [0, 0, ZW + (D - ZW) / 2.6], tgt: [0, 0, 0], fov: 33.4, anchor: { w: "win", col: 118, row: 215 } },            // the window close-up (the first gold light)
  C: { pos: [-40, -20, 60], tgt: [-262, -150, -215], fov: 60 },
  D: { pos: [-120, -352, 40], tgt: [-440, -352, 40], fov: 40 },
  E: { pos: [287, -40, 830], tgt: [287, -40, -146], fov: 33.4 },
};
function setCam(name, ox) {
  const c = CAMS[name]; camera.fov = c.fov; camera.position.set(...c.pos); camera.lookAt(new THREE.Vector3(...c.tgt)); camera.clearViewOffset();
  camera.position.x += ox || 0; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  if (c.anchor) { const w = c.anchor.w === "knob" ? S.knob : (c.anchor.w === "win" ? S.winPt : S.ballC); const q = w.clone().project(camera); const col = (q.x * 0.5 + 0.5) * W, row = (1 - (q.y * 0.5 + 0.5)) * H;
    camera.setViewOffset(W, H, col - c.anchor.col - (S.anchCol || 0), row - (S.anchRow || c.anchor.row), W, H); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); }
}
const proj = (v) => { const q = v.clone().project(camera); return [(q.x * 0.5 + 0.5) * W, (1 - (q.y * 0.5 + 0.5)) * H]; };

const FONT3 = { "0": "111101111", "1": "010010010", "2": "110010011", "7": "111001001", "8": "111101111", "9": "111111001" };
const FONT = { "0": "111101101101111", "1": "010110010010111", "2": "111001111100111", "3": "111001111001111", "4": "101101111001001", "5": "111100111001111", "6": "111100111101111", "7": "111001010010010", "8": "111101111101111", "9": "111101111001111" };
function setGlow(k, pos, vert, r1, r2, lvl, c1, c2) { uni.shared.uGP.value[k].set(pos.x, pos.y, pos.z, vert ? 1 : 0); uni.shared.uGR.value[k].set(r1, r2, lvl, 0); uni.shared.uGC1.value[k].copy(V3(c1)); uni.shared.uGC2.value[k].copy(V3(c2)); }

/* job = { cam, t, ox (moon patch offset, world units), glow: {f, l, c} levels 0-2 (or null: from t), steam: bool, ids: bool, camx } */
export function frame(job) {
  const M_dx_ = (job.mug && job.mug.dx) || 0; const t = job.t || 0, tq = Math.floor(t * 12 + 1e-6) / 12;                          // ambient things step on the 12/s pose beat
  uni.shared.uOx.value = job.ox === undefined ? 130 : job.ox;
  const lv = job.glow || { f: (Math.floor(t * 2.5) % 7 === 5) ? 1 : 2, l: (Math.floor(t * 1.0) % 3 === 2) ? 1 : 2, c: 2 };
  // glows: 0 fridge door line (vertical, art-px radii in world units), 1 LED, 2 stove clock
  for (let k = 0; k < 6; k++) uni.shared.uGR.value[k].z = 0;
  setGlow(0, S.fglowPos, true, 1.0, 1.7, lv.f === 0 ? 0 : (lv.f === 1 ? 0.55 : 1) * 14, "fglow1", "fglow2"); uni.shared.uGR.value[0].set(0.16, 1.0, lv.f === 0 ? 0 : (lv.f === 1 ? 0.45 : 1) * 17, 0);
  setGlow(1, S.ledPos, false, 0, 0, 0, "sglow1", "sglow2"); uni.shared.uGR.value[1].set(0.22, 1.0, lv.l === 0 ? 0 : (lv.l === 1 ? 0.7 : 1) * 3.4, 0);
  setGlow(2, S.clockPos, false, 0, 0, 0, "sglow1", "sglow2"); uni.shared.uGR.value[2].set(0.0, 1.0, lv.c === 0 ? 0 : (lv.c === 1 ? 0.6 : 1) * 12, 0);
  S.mFG.uniforms.uCol.value.copy(V3(lv.f === 2 ? "fglow2" : "fglow1")); S.mLED.uniforms.uCol.value.copy(V3(lv.l === 2 ? "sglow2" : "sglow1"));
  // clock decal: four digits and a blinking colon, red in 2 steps
  { const cv = S.clockCv, x = cv.getContext("2d"); const px = (n) => { const q = PR(n); return `rgb(${q[0]},${q[1]},${q[2]})`; };
    x.fillStyle = px("ink"); x.fillRect(0, 0, 30, 14); const on = lv.c === 2 ? "sglow3" : "sglow2", dim = "sglow0";
    const digits = "0241", sx = [2, 8, 17, 23]; digits.split("").forEach((dch, i) => { const gl = FONT[dch]; for (let q = 0; q < 15; q++) { x.fillStyle = px(gl[q] === "1" ? on : dim); if (gl[q] === "1" || false) x.fillRect(sx[i] + (q % 3) * 1, 4 + Math.floor(q / 3) * 1 + 0, 1, 1); } });
    if (Math.floor(tq) % 2 === 0) { x.fillStyle = px(on); x.fillRect(14, 5, 1, 1); x.fillRect(14, 8, 1, 1); }
    S.clockM.userData.tex.needsUpdate = true; }
  S.anchRow = job.arow || 0; S.anchCol = job.acol || 0; setCam(job.cam, job.camx);
  { // ---- episode poses: the lead (art-px offsets, squash, tilt, lid), the pad, the mug (all optional)
    const L = job.lead || {}, gz = g(S.zc), sc = S.lead0.sc;
    S.lead.position.set(S.lead0.p.x + (L.dx || 0) * gz, S.lead0.p.y + (L.dy || 0) * gz, S.lead0.p.z); S.lead.scale.set(sc * (L.sx || 1), sc * 0.93 * (L.sy || 1), sc * (L.sx || 1)); S.lead.rotation.z = (L.rz || 0) * Math.PI / 180;
    S.lidG.position.set((L.lx || 0) * 0.03, (L.lid || 0) * 0.032, 0); S.lidG.rotation.z = (L.lrz || 0) * Math.PI / 180; S.wcap.position.y = -(L.cap || 0) * 0.03;
    const P = job.pad || {}, sp = S.pageS;
    if (((P.wet || 0) + 10 * (P.rise || 0)) !== S.pgKey) { S.pgKey = (P.wet || 0) + 10 * (P.rise || 0); S.pgWet = P.wet || 0; const cv = S.pgCv, x = cv.getContext("2d"); const px = (n) => { const q = PR(n); return `rgb(${q[0]},${q[1]},${q[2]})`; };
      S.drawPage((n, a, b, w, h) => { x.fillStyle = px(n); x.fillRect(a, b, w, h); }, S.pgWet, ["17", "18", "19", "20"][Math.min(3, P.rise || 0)]); S.pageM.userData.tex.needsUpdate = true; }
    const pa = S.page.geometry.attributes.position, o = S.pageGeo0, WT = [0, 0, 0.2, 0.55, 1.0];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 2; c++) { const i = (r * 2 + c) * 3; pa.array[i] = o[i] * (1 - (P.pinch || 0) * WT[r]); pa.array[i + 1] = o[i + 1] - (P.sag || 0) * WT[r] * sp; pa.array[i + 2] = o[i + 2] + (P.lift || 0) * WT[r] * 0.6; }
    pa.needsUpdate = true; S.page.visible = P.show !== false;
    S.tongue.position.set(S.tongue0.x, S.tongue0.y - (P.tdy || 0) * sp, S.tongue0.z); S.tongue.rotation.z = (P.trz || 0) * Math.PI / 180; S.tongue.scale.set(1, P.tsy === undefined ? 1 : P.tsy, 1); S.tongue.visible = P.show !== false;
    S.tab.position.set(S.tab0.x, S.tab0.y + (P.rise || 0) * 0.53 * g(S.padZ[1]), S.tab0.z); S.slabs.forEach((m, i) => { m.visible = i >= Math.min(8, 2 * (P.rise || 0)); });
    const M_ = job.mug || {}, gm = g(S.mugPos0 ? D + 0 : 0) * 0 + 1; S.mugM.forEach((m, i) => { m.position.set(S.mugPos0[i].x + (M_.dx || 0) * 0.78, S.mugPos0[i].y, S.mugPos0[i].z); m.visible = false; });     // r2: the mug is drawn in 2D (a glass with a rising tea line); the 3D one only casts the shadow
    S.teaMat.uniforms.uCol.value.copy(V3(["ink", "face_earth0", "face_earth2", "face_earth2"][M_.level || 0]));
  }
  uni.shared.uPK.value = job.pk === undefined ? 0.32 : job.pk;
  scene.updateMatrixWorld(true);
  S.ballC = S.lead.localToWorld(new THREE.Vector3(0, 0.80, 0)); uni.shared.uBallC.value.copy(S.ballC); S.faceAx = S.lead.localToWorld(new THREE.Vector3(0, 0.92, 0)); S.knobNow = S.lead.localToWorld(new THREE.Vector3(0, 2.12, 0));

  // shadow map (casters only)
  const dm = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG_DEPTH, side: THREE.DoubleSide });
  R.autoClear = false; R.setRenderTarget(rtS); R.setClearColor(0xffffff, 1); R.clear(true, true, true);
  const vis = []; scene.traverse((o) => { if (o.isMesh) vis.push([o, o.visible]); }); const cs = new Set(casters); scene.traverse((o) => { if (o.isMesh) { let isC = false; let q = o; while (q) { if (cs.has(q)) { isC = true; break; } q = q.parent; } o.visible = isC; } });
  scene.overrideMaterial = dm; R.render(scene, lightCam); scene.overrideMaterial = null; for (const [o, v] of vis) o.visible = v;
  R.setClearColor(0x000000, 0); R.autoClear = true; dm.dispose();
  uni.shared.uMode.value = 0; R.setRenderTarget(rtC); R.clear(); R.render(scene, camera); R.readRenderTargetPixels(rtC, 0, 0, W, H, bufC);
  uni.shared.uMode.value = 1; R.setRenderTarget(rtD); R.clear(); R.render(scene, camera); R.readRenderTargetPixels(rtD, 0, 0, W, H, bufD); R.setRenderTarget(null);

  const out = new Uint8Array(W * H * 3), ids = new Uint8Array(W * H), dep = new Float32Array(W * H), ink = PR("ink");
  for (let y = 0; y < H; y++) { const row = H - 1 - y; for (let x = 0; x < W; x++) { const s = (row * W + x) * 4, o = y * W + x; const id = Math.round(bufD[s + 3]); ids[o] = id; dep[o] = id === 0 ? 1e5 : bufD[s];
    if (id === 0) { out[o * 3] = ink[0]; out[o * 3 + 1] = ink[1]; out[o * 3 + 2] = ink[2]; } else { out[o * 3] = bufC[s]; out[o * 3 + 1] = bufC[s + 1]; out[o * 3 + 2] = bufC[s + 2]; } } }
  // outlines (outer silhouettes of hard objects only; the colour is the near object's dark twin; on the far / lower-priority pixel)
  const mark = new Int32Array(W * H).fill(-1);
  const test = (a, b) => { const ia = ids[a], ib = ids[b]; if (ia === 0 || ib === 0) return;
    if (ia === ib) { const ob = OBJ[ia]; if (ob.self && Math.abs(dep[a] - dep[b]) > 0.035 * Math.max(dep[a], dep[b])) mark[dep[a] > dep[b] ? a : b] = ia; return; }
    const pa = OBJ[ia].prio, pb = OBJ[ib].prio; let tg, src; if (pa === pb) { tg = dep[a] > dep[b] ? a : b; src = ids[tg === a ? b : a]; } else { tg = pa < pb ? a : b; src = ids[tg === a ? b : a]; }
    if (OBJ[src].outl && OBJ[src].out) mark[tg] = src; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = y * W + x; if (x + 1 < W) test(o, o + 1); if (y + 1 < H) test(o, o + W); }
  // rim: the lit (left) edge pixel of the hard bodies, 1 art px, where an outline sits just left of it
  const rimSet = [];
  for (let y = 0; y < H; y++) for (let x = 1; x < W; x++) { const o = y * W + x, id = ids[o]; if (id && OBJ[id].rim && OBJ[id].rimc && mark[o - 1] >= 0 && mark[o] < 0 && ids[o - 1] !== id) rimSet.push(o); }
  for (let o = 0; o < W * H; o++) { const m = mark[o]; if (m < 0) continue; const c = OBJ[m].out; out[o * 3] = c[0]; out[o * 3 + 1] = c[1]; out[o * 3 + 2] = c[2]; }
  for (const o of rimSet) { const c = OBJ[ids[o]].rimc; out[o * 3] = c[0]; out[o * 3 + 1] = c[1]; out[o * 3 + 2] = c[2]; }

  // lead: face anchor (on the body axis, pushed out toward the camera), the spout tip, the body bbox
  const ax = S.faceAx.clone(), toCam = camera.position.clone().sub(ax); toCam.y = 0; toCam.normalize();
  const fw = ax.add(toCam.multiplyScalar(0.97 * S.leadScale)); const fp = proj(fw); const cx = Math.round(fp[0]), cy = Math.round(fp[1]);
  const tipW = S.leadYaw.localToWorld(S.spoutLocal.clone()); const tipS = proj(tipW);
  let bx0 = W, bx1 = -1, by0 = H, by1 = -1, kx0 = W, kx1 = -1, ky0 = H, ky1 = -1;
  for (let o = 0; o < W * H; o++) { const id = ids[o]; if (!id) continue; const nm = OBJ[id].name; const x = o % W, y = (o / W) | 0;
    if (nm === "lead_body") { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; } if (nm.startsWith("lead_")) { if (x < kx0) kx0 = x; if (x > kx1) kx1 = x; if (y < ky0) ky0 = y; if (y > ky1) ky1 = y; } }
  // ep01 r2: true ball shading (a front three-quarter key from the upper left; tones come from the light, NO pixel is repainted inside the face area).
  // One painted highlight (5x5 minus corners) on the upper LEFT of the body, 2 px inside the silhouette, clear of the face box.
  const bodyId = OBJ.findIndex((o) => o && o.name === "lead_body");
  if (job.fbox && bx1 > bx0) { const fb = [cx + job.fbox[0], cx + job.fbox[1], cy + job.fbox[2], cy + job.fbox[3]];
    const hs = PR("lead_h"), isB = (x, y) => x >= 0 && x < W && y >= 0 && y < H && ids[y * W + x] === bodyId;
    const fits2 = (x0, y0) => { for (let j = -2; j < 7; j++) for (let i = -2; i < 7; i++) if (!isB(x0 + i, y0 + j)) return false; return true; };
    let best = null, bs = -1e9;
    for (let y0 = by0; y0 < cy; y0++) for (let x0 = bx0; x0 < cx; x0++) { if (!fits2(x0, y0)) continue;
      const gx_ = Math.max(fb[0] - (x0 + 4), x0 - fb[1], 0), gy_ = Math.max(fb[2] - (y0 + 4), y0 - fb[3], 0), gap_ = Math.max(gx_, gy_), sc_ = Math.min(gap_, 6) * 10 + (cx - x0) * 0.1 - (y0 - by0) * 0.35;
      if (sc_ > bs) { bs = sc_; best = [x0, y0]; } }
    if (best) for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) { if ((i === 0 || i === 4) && (j === 0 || j === 4)) continue; const o = ((best[1] + j) * W + best[0] + i) * 3; out[o] = hs[0]; out[o + 1] = hs[1]; out[o + 2] = hs[2]; } }
  // steam from the spout: stepped puffs rising, 2 palette tones, drawn over the picture (never over the lead)
  if (job.steam !== false && job.cam !== "D" && job.cam !== "E" && job.cam !== "C") { const sc = job.cam === "B" ? 1.45 : 1.0, c1 = PR("steam1"), c0 = PR("steam0");
    for (let k = 0; k < 4; k++) { const ph = (t / 1.8 + k / 4) % 1, st = Math.floor(ph * 8) / 8; const px = tipS[0] + 3 * sc + Math.sin(k * 2.3 + st * 5) * 3 * sc, py = tipS[1] - 3 * sc - st * 34 * sc, r = (1.6 + st * 3.2) * sc;
      for (let yy = -6; yy <= 6; yy++) for (let xx = -6; xx <= 6; xx++) { const dd = Math.hypot(xx, yy); if (dd > r) continue; const X = Math.round(px) + xx, Y = Math.round(py) + yy; if (X < 0 || X >= W || Y < 0 || Y >= H) continue; const o = Y * W + X; if (OBJ[ids[o]] && OBJ[ids[o]].name.startsWith("lead_")) continue;
        const c = (xx + yy > r * 0.6 && r > 2.2) ? c0 : c1; out[o * 3] = c[0]; out[o * 3 + 1] = c[1]; out[o * 3 + 2] = c[2]; } } }
  // repair rounding (every pixel already is a palette colour)
  for (let o = 0; o < W * H; o++) { const k = nearestPal(out[o * 3], out[o * 3 + 1], out[o * 3 + 2]), c = pal[k]; out[o * 3] = c[0]; out[o * 3 + 1] = c[1]; out[o * 3 + 2] = c[2]; }
  let s = ""; const CH = 0x8000; for (let q = 0; q < out.length; q += CH) s += String.fromCharCode.apply(null, out.subarray(q, q + CH));
  const A_ = {}; { const pz = S.padZ[0], psz = g(pz), sx_ = wx;
    A_.seam = proj(S.lead.localToWorld(new THREE.Vector3(0, 1.55, 0.05))); A_.lidtop = proj(S.lead.localToWorld(new THREE.Vector3(0, 2.0, 0))); A_.lidL = proj(S.lead.localToWorld(new THREE.Vector3(-0.62, 1.6, 0.0))); A_.lidR = proj(S.lead.localToWorld(new THREE.Vector3(0.62, 1.6, 0.0)));
    A_.cap = proj(S.lead.localToWorld(new THREE.Vector3(-0.30, 1.93, 0.0)));
    A_.padTL = proj(new THREE.Vector3(wx(99, pz), wy(140, pz), pz)); A_.padBR = proj(new THREE.Vector3(wx(143, pz), wy(190, pz), pz)); A_.tab = proj(S.tab.position.clone().add(new THREE.Vector3(0, 0, 3)));
    A_.mugTop = proj(S.mugTop.clone().add(new THREE.Vector3((M_dx_ || 0) * 0.78, 0, 0))); A_.tongue = proj(S.tongue.position.clone());
    A_.bodyL = proj(S.lead.localToWorld(new THREE.Vector3(-0.80, 0.8, 0))); A_.knob = proj(S.knobNow);
    const mt = S.mugTop.clone().add(new THREE.Vector3((M_dx_ || 0) * 0.78, 0, 0)), mb = S.mugBot.clone().add(new THREE.Vector3((M_dx_ || 0) * 0.78, 0, 0));
    A_.mugBot = proj(mb); A_.mugRimR = proj(mt.clone().add(new THREE.Vector3(S.mugR, 0, 0))); A_.mugRimL = proj(mt.clone().add(new THREE.Vector3(-S.mugR, 0, 0)));
    A_.pud = proj(new THREE.Vector3(wx(153, S.mugZ), YC, S.mugZ - 4)); A_.edge = proj(new THREE.Vector3(wx(153, S.mugZ), YC, 20));
    { const zs = zForRow(327); A_.spot1 = proj(new THREE.Vector3(wx(100, zs), YC + 0.5, zs)); A_.spot2 = proj(new THREE.Vector3(wx(132, zs), YC + 0.5, zs)); }
    A_.winTL = proj(new THREE.Vector3(wx(0, ZW + 7), wy(141, ZW + 7), ZW + 7)); A_.winBR = proj(new THREE.Vector3(wx(72, ZW + 7), wy(262, ZW + 7), ZW + 7));
    A_.tongueTop = proj(new THREE.Vector3(wx(117, S.padZ[0]), wy(190, S.padZ[0]), S.padZ[0])); A_.padW = proj(new THREE.Vector3(wx(99, S.padZ[0]), wy(165, S.padZ[0]), S.padZ[0])); }
  const gp0 = S.lead.position.clone(), p0_ = proj(gp0), p1_ = proj(gp0.clone().add(new THREE.Vector3(1, 0, 0)));
  const info = { sc: Math.abs(p1_[0] - p0_[0]) * g(S.zc), anchors: A_, face: [cx, cy], tip: tipS, body: [bx0, bx1, by0, by1], lead: [kx0, kx1, ky0, ky1], cam: job.cam, t, names: OBJ.map((o) => (o ? o.name : "")), tab: null };
  let idsb = null; if (job.ids) { let q2 = ""; for (let q = 0; q < ids.length; q += CH) q2 += String.fromCharCode.apply(null, ids.subarray(q, q + CH)); idsb = btoa(q2); }
  return { b64: btoa(s), ids: idsb, info };
}
