// Everything near the lens, in camera space (metres): the survey tug, the dark debris and the dust. Original designs.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './noise.js';
import { fgCamera, holeCamera, DURATION } from './timeline.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- textures ----------
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
const panelTex = (seed) => canvasTex(512, 512, (g) => {
  const R = rng(seed); g.fillStyle = '#8d8a84'; g.fillRect(0, 0, 512, 512);
  const cut = (x, y, w, h, d) => {
    if (d > 0 && (w > 70 || h > 70) && R() < 0.85) { const k = 0.3 + 0.4 * R(); if (w > h) { cut(x, y, w * k, h, d - 1); cut(x + w * k, y, w * (1 - k), h, d - 1); } else { cut(x, y, w, h * k, d - 1); cut(x, y + h * k, w, h * (1 - k), d - 1); } return; }
    const v = R(), base = v < 0.08 ? 62 : v < 0.14 ? 190 : 112 + R() * 50;
    g.fillStyle = v > 0.955 ? '#9a6a34' : `rgb(${base + 3},${base},${base - 5})`; g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(20,18,18,0.85)'; g.lineWidth = 2.5; g.strokeRect(x, y, w, h);
    g.fillStyle = 'rgba(30,28,28,0.7)'; for (let i = 6; i < w - 4; i += 11) { g.fillRect(x + i, y + 4, 2, 2); g.fillRect(x + i, y + h - 6, 2, 2); }
    if (R() < 0.22) { g.fillStyle = 'rgba(30,30,34,0.8)'; for (let i = 0; i < 5; i++) g.fillRect(x + w * 0.2, y + h * 0.25 + i * 7, w * 0.5, 3); }
  };
  cut(0, 0, 512, 512, 7);
});
// rescue livery: worn orange-red with pale chevrons, chipped and scorched
const liveryTex = () => canvasTex(512, 256, (g) => {
  const R = rng(52); g.fillStyle = '#a8431c'; g.fillRect(0, 0, 512, 256);
  g.fillStyle = '#d8d2c4'; for (let x = -256; x < 640; x += 128) { g.beginPath(); g.moveTo(x, 86); g.lineTo(x + 56, 86); g.lineTo(x + 140, 170); g.lineTo(x + 84, 170); g.fill(); }
  g.fillStyle = '#2a2624'; g.fillRect(0, 74, 512, 10); g.fillRect(0, 172, 512, 10);
  for (let i = 0; i < 700; i++) { const v = R(); g.fillStyle = v < 0.45 ? 'rgba(30,22,18,0.75)' : v < 0.75 ? 'rgba(150,140,128,0.8)' : 'rgba(70,32,18,0.7)'; const w = 1 + 14 * Math.pow(R(), 3); g.fillRect(R() * 512, R() * 256, w, 1 + w * R() * 0.6); }
  for (let i = 0; i < 26; i++) { const x = R() * 512, y = R() * 256, r = 10 + 34 * R(), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(14,10,9,0.85)'); gr.addColorStop(1, 'rgba(14,10,9,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  g.strokeStyle = 'rgba(24,18,16,0.8)'; g.lineWidth = 2; for (let x = 0; x < 512; x += 64) g.strokeRect(x, 0, 64, 256);
});
const finTex = canvasTex.bind(null, 256, 512, (g) => {
  g.fillStyle = '#54545c'; g.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 512; y += 16) { g.fillStyle = '#8b8a8e'; g.fillRect(0, y, 256, 3); g.fillStyle = '#2b2b33'; g.fillRect(0, y + 3, 256, 4); }
  g.fillStyle = '#a89f90'; for (const x of [0, 84, 170, 248]) g.fillRect(x, 0, 8, 512);
});
const glowTex = () => canvasTex(128, 128, (g) => {
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.12, 'rgba(255,255,255,0.55)'); r.addColorStop(0.4, 'rgba(255,255,255,0.12)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
});

// ---------- the ship: nose along +x, about 1.25 long ----------
function makeShip(env) {
  const ship = new THREE.Group(), R = rng(41);
  const std = (o) => new THREE.MeshStandardMaterial({ envMap: env, envMapIntensity: 1.0, ...o });
  const hullT = panelTex(3), hull2T = panelTex(19);
  const hull = std({ map: hullT, bumpMap: hullT, bumpScale: 0.6, metalness: 0.55, roughness: 0.42 });
  const hull2 = std({ map: hull2T, color: 0xb9b2a6, metalness: 0.5, roughness: 0.5 });
  const frame = std({ color: 0x8e8982, metalness: 0.8, roughness: 0.34 });
  const dark = std({ color: 0x2b2a2c, metalness: 0.6, roughness: 0.5 });
  const foil = std({ color: 0xb98a3e, metalness: 0.95, roughness: 0.3 });
  const livery = std({ map: liveryTex(), metalness: 0.3, roughness: 0.5, emissive: 0x4a1806 });
  const fin = std({ map: finTex(), metalness: 0.4, roughness: 0.38, side: THREE.DoubleSide });
  const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.76, 0.42).multiplyScalar(1.7) });
  const litC = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.8, 1.0).multiplyScalar(1.3) });
  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = !m.isMeshBasicMaterial; ship.add(o); return o; };
  const rod = (a, b, r, m = frame) => { const d = b.clone().sub(a), o = add(new THREE.CylinderGeometry(r, r, d.length(), 6), m); o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); return o; };
  const drum = (r0, r1, len, seg, m, x) => add(new THREE.CylinderGeometry(r1, r0, len, seg), m, x, 0, 0, 0, 0, -Math.PI / 2);
  const ring = (r, tube, x, m = frame) => add(new THREE.TorusGeometry(r, tube, 8, 32), m, x, 0, 0, 0, Math.PI / 2, 0);

  // command capsule
  drum(0.105, 0.105, 0.13, 8, livery, 0.455);
  drum(0.105, 0.052, 0.11, 8, hull, 0.575);
  drum(0.052, 0.038, 0.035, 16, dark, 0.647);
  ring(0.040, 0.009, 0.668); ring(0.108, 0.007, 0.39); ring(0.107, 0.006, 0.52);
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2; // forward windows on the sloped faces
    if (R() < 0.75) { const w = add(new THREE.BoxGeometry(0.030, 0.012, 0.020), lit, 0.552, Math.cos(a) * 0.083, Math.sin(a) * 0.083); w.rotation.set(a, 0, -0.44, 'XZY'); } }
  // habitat drum with two window rows
  drum(0.086, 0.086, 0.15, 24, livery, 0.305);
  for (const x of [0.272, 0.335]) for (let i = 0; i < 30; i++) if (R() < 0.45) { const a = i / 30 * Math.PI * 2; add(new THREE.BoxGeometry(0.011, 0.008, 0.008), R() < 0.8 ? lit : litC, x, Math.cos(a) * 0.087, Math.sin(a) * 0.087, a); }
  for (const x of [0.232, 0.378]) ring(0.089, 0.006, x, dark);
  // open truss spine
  const h = 0.046, x0 = -0.50, x1 = 0.23, nBay = 9, corner = [[h, h], [h, -h], [-h, -h], [-h, h]];
  for (const [y, z] of corner) rod(V(x0, y, z), V(x1, y, z), 0.0065);
  for (let i = 0; i <= nBay; i++) { const x = x0 + (x1 - x0) * i / nBay, xn = x0 + (x1 - x0) * (i + 1) / nBay;
    for (let k = 0; k < 4; k++) { const [a, b] = corner[k], [c, d] = corner[(k + 1) % 4]; rod(V(x, a, b), V(x, c, d), 0.0040);
      if (i < nBay) rod((i + k) % 2 ? V(x, a, b) : V(x, c, d), (i + k) % 2 ? V(xn, c, d) : V(xn, a, b), 0.0035); } }
  rod(V(x0, 0, 0), V(x1, 0, 0), 0.015, dark);
  // tank cluster: two foil spheres above and below, two long tanks on the flanks
  for (const s of [-1, 1]) { add(new THREE.SphereGeometry(0.072, 32, 24), foil, 0.135, s * 0.112, 0).scale.set(1, s > 0 ? 1 : 0.86, 1); ring(0.072, 0.0045, 0.135).position.y = s * 0.112; rod(V(0.135, s * 0.04, 0), V(0.135, s * 0.06, 0), 0.014, dark);
    add(new THREE.CapsuleGeometry(0.052, 0.17, 8, 24), s > 0 ? livery : hull, -0.085, 0, s * 0.108, 0, 0, Math.PI / 2);
    for (const x of [-0.15, -0.02]) { add(new THREE.TorusGeometry(0.054, 0.005, 6, 24), dark, x, 0, s * 0.108, 0, Math.PI / 2, 0); rod(V(x, 0, 0), V(x, 0, s * 0.07), 0.007); } }
  // radiators: a tall swept sail above, a shorter one below
  const sail = (pts) => { const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1]))); const g = new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: false });
    const uv = g.attributes.uv, pos = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) * 4.0, pos.getY(i) * 3.2); add(g, fin, 0, 0, -0.003);
    for (let i = 0; i < pts.length; i++) rod(V(pts[i][0], pts[i][1], 0), V(pts[(i + 1) % pts.length][0], pts[(i + 1) % pts.length][1], 0), 0.0055); };
  sail([[-0.19, 0.075], [-0.40, 0.075], [-0.50, 0.37], [-0.36, 0.37]]);
  sail([[-0.22, -0.075], [-0.40, -0.075], [-0.43, -0.17], [-0.395, -0.15], [-0.40, -0.215], [-0.355, -0.165], [-0.33, -0.235], [-0.29, -0.16]]);
  rod(V(-0.43, -0.17, 0), V(-0.475, -0.262, 0.04), 0.004); rod(V(-0.33, -0.235, 0), V(-0.30, -0.30, -0.03), 0.0035);   // bent struts
  rod(V(-0.19, 0.046, 0), V(-0.19, 0.08, 0), 0.008); rod(V(-0.40, 0.046, 0), V(-0.40, 0.08, 0), 0.008);
  // dish on a boom
  const dishG = new THREE.SphereGeometry(0.13, 36, 12, 0, Math.PI * 2, 0, 0.72);
  const dish = add(dishG, std({ color: 0xcfc8bb, metalness: 0.35, roughness: 0.45, side: THREE.DoubleSide }), 0.02, 0.305, 0.04);
  dish.rotation.set(0.5, 0, Math.PI - 0.55);
  rod(V(0.03, 0.046, 0), V(0.0, 0.165, 0.035), 0.007); rod(V(0.02, 0.18, 0.04), V(0.07, 0.262, 0.08), 0.0035); add(new THREE.SphereGeometry(0.011, 8, 6), dark, 0.07, 0.262, 0.08);
  // whip antennae
  rod(V(0.46, 0.10, 0.02), V(0.55, 0.23, 0.05), 0.0026); rod(V(0.44, -0.10, -0.02), V(0.47, -0.19, -0.04), 0.0026); rod(V(-0.50, 0.046, 0.046), V(-0.64, 0.15, 0.09), 0.0026);
  // engine section
  drum(0.082, 0.082, 0.085, 12, hull2, -0.542); ring(0.086, 0.008, -0.50, dark);
  const nozzles = [[0.048, 0], [-0.024, 0.043], [-0.024, -0.043]];
  const core = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.62, 1.0).multiplyScalar(2.6), side: THREE.DoubleSide });
  const nozM = std({ color: 0x4b4440, metalness: 0.85, roughness: 0.35, side: THREE.DoubleSide });
  const gt = glowTex();
  const sprite = (color, size, x, y, z) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s.position.set(x, y, z); s.scale.setScalar(size); ship.add(s); return s; };
  const plumes = [];
  for (const [y, z] of nozzles) {
    add(new THREE.CylinderGeometry(0.022, 0.040, 0.075, 20, 1, true), nozM, -0.618, y, z, 0, 0, -Math.PI / 2);
    add(new THREE.CircleGeometry(0.021, 20), core, -0.592, y, z, 0, -Math.PI / 2, 0);
    plumes.push(sprite(new THREE.Color(0.20, 0.42, 1.0).multiplyScalar(0.9), 0.14, -0.665, y, z));
    for (let i = 1; i <= 4; i++) plumes.push(sprite(new THREE.Color(0.16, 0.34, 1.0).multiplyScalar(0.22 / i), 0.10, -0.665 - i * 0.045, y, z));
  }
  // grapple arms: two jointed booms with open claws reaching ahead of the nose
  for (const s of [-1, 1]) {
    const a = V(0.50, s * 0.098, 0.02), b = V(0.68, s * 0.165, 0.05), c = V(0.80, s * 0.085, 0.04);
    rod(a, b, 0.012, livery); rod(b, c, 0.009); add(new THREE.SphereGeometry(0.019, 12, 8), dark, b.x, b.y, b.z);
    rod(c, V(0.865, s * 0.11, 0.05), 0.006, dark); rod(c, V(0.87, s * 0.048, 0.035), 0.006, dark);
  }
  // searchlights sweeping ahead: lamp plus a soft cone of lit dust
  const beamM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `varying float vA; varying vec3 n, e; void main(){ vA = uv.y; vec4 mv = modelViewMatrix*vec4(position,1.0); n = normalize(normalMatrix*normal); e = -mv.xyz; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; varying vec3 n, e; void main(){ float f = pow(abs(dot(normalize(n), normalize(e))), 2.0); gl_FragColor = vec4(vec3(0.55,0.78,1.0)*0.16*f*pow(vA, 2.2), 1.0); }` });
  const beams = [];
  for (const [y, z, tilt] of [[0.118, 0.05, 0.12], [-0.105, 0.07, -0.20]]) {
    add(new THREE.CylinderGeometry(0.017, 0.022, 0.035, 14), dark, 0.53, y, z, 0, 0, -Math.PI / 2);
    add(new THREE.CircleGeometry(0.016, 14), litC, 0.55, y, z, 0, Math.PI / 2, 0);
    const g = new THREE.ConeGeometry(0.17, 1.0, 40, 1, true); g.translate(0, -0.5, 0); g.rotateZ(Math.PI / 2);
    const piv = new THREE.Group(); piv.position.set(0.55, y, z); piv.rotation.z = tilt; piv.add(new THREE.Mesh(g, beamM)); ship.add(piv); beams.push({ piv, tilt });
    sprite(new THREE.Color(0.45, 0.68, 1.0), 0.085, 0.557, y, z);
  }
  // greebles
  for (let i = 0; i < 70; i++) { const x = R() < 0.6 ? 0.39 + R() * 0.13 : -0.57 + R() * 0.07, a = R() * Math.PI * 2, rad = x > 0 ? 0.104 : 0.083;
    add(new THREE.BoxGeometry(0.008 + R() * 0.03, 0.006 + R() * 0.01, 0.006 + R() * 0.018), R() < 0.5 ? dark : frame, x, Math.cos(a) * rad, Math.sin(a) * rad, a); }
  // navigation beacon on the sail tip and two tiny running lights
  const beacon = add(new THREE.SphereGeometry(0.011, 10, 8), new THREE.MeshBasicMaterial({ color: 0x330806 }), -0.50, 0.385, 0);
  const flare = sprite(new THREE.Color(1.0, 0.16, 0.08), 0.2, -0.50, 0.385, 0.01);
  add(new THREE.SphereGeometry(0.006, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 1.0, 0.5).multiplyScalar(1.6) }), -0.39, -0.245, 0);
  return { ship, update(t) {
    beams.forEach((b, i) => { b.piv.rotation.z = b.tilt + 0.09 * Math.sin(t * 0.9 + i * 2.4); b.piv.rotation.y = 0.06 * Math.sin(t * 0.7 + i); });
    const ph = ((t + 0.95) % 1.6) / 1.6, on = Math.exp(-Math.pow((ph - 0.5) * 11, 2));
    beacon.material.color.setRGB(0.12 + 3.2 * on, 0.03 + 0.35 * on, 0.02 + 0.2 * on); flare.material.opacity = on; flare.visible = on > 0.02;
    plumes.forEach((p, i) => { p.material.opacity = 0.85 + 0.15 * Math.sin(t * 23 + i * 1.7); });
  } };
}

// ---------- rock ----------
function sampler(vol) {
  const { data, N } = vol, at = (x, y, z, c) => data[(((z & 127) * N + (y & 127)) * N + (x & 127)) * 4 + c] / 255;
  return (x, y, z, c = 0) => { x *= N; y *= N; z *= N; const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k, l = (a, b, t) => a + (b - a) * t;
    return l(l(l(at(i, j, k, c), at(i + 1, j, k, c), u), l(at(i, j + 1, k, c), at(i + 1, j + 1, k, c), u), v), l(l(at(i, j, k + 1, c), at(i + 1, j, k + 1, c), u), l(at(i, j + 1, k + 1, c), at(i + 1, j + 1, k + 1, c), u), v), w); };
}
function rockGeo(noise, seed, detail) {
  const R = rng(seed), o = [R(), R(), R()];
  let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g);
  const p = g.attributes.position, col = new Float32Array(p.count * 3), d = V(0, 0, 0);
  const cuts = Array.from({ length: 11 }, () => ({ n: V(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1).normalize(), h: 0.66 + 0.3 * R() }));
  const craters = Array.from({ length: 26 }, () => ({ n: V(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1).normalize(), r: 0.07 + 0.3 * Math.pow(R(), 2.5) }));
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    let r = 1 + (noise(d.x * 0.27 + o[0], d.y * 0.27 + o[1], d.z * 0.27 + o[2], 0) - 0.5) * 0.75;
    for (const c of cuts) { const k = d.dot(c.n); if (k > 0.3) r = Math.min(r, c.h / k + 0.02); }          // broken flat faces
    for (const c of craters) { const q = d.distanceTo(c.n) / c.r; if (q < 1.4) r += c.r * (q < 1 ? -0.20 * (1 - q * q) + 0.045 * Math.pow(q, 6) : 0.045 * Math.pow((1.4 - q) / 0.4, 2)); }
    const fine = noise(d.x * 0.9 + o[1], d.y * 0.9 + o[2], d.z * 0.9 + o[0], 1), ridge = 1 - Math.abs(noise(d.x * 0.5 + o[2], d.y * 0.5 + o[0], d.z * 0.5 + o[1], 2) * 2 - 1);
    r += (fine - 0.5) * 0.11 + ridge * ridge * 0.06;
    p.setXYZ(i, d.x * r, d.y * r, d.z * r);
    const m = 0.55 + noise(d.x * 0.7, d.y * 0.7, d.z * 0.7, 3) * 0.9, warm = noise(d.x * 0.4, d.y * 0.4, d.z * 0.4, 1);
    col.set([0.050 * m * (0.9 + 0.3 * warm), 0.046 * m, 0.046 * m * (1.15 - 0.3 * warm)], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
function rockMat(tex, rimK, key, dir = V(0.30, 0.60, -0.74)) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.18 });
  m.onBeforeCompile = (s) => {
    s.uniforms.rockNoise = { value: tex }; s.uniforms.rimDir = { value: dir.clone().normalize() }; s.uniforms.rimK = { value: rimK };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vObj; uniform mediump sampler3D rockNoise; uniform mat3 normalMatrix; uniform vec3 rimDir; uniform float rimK;
      float rockH(vec3 p){ return textureLod(rockNoise, p*0.62, 0.0).r*0.065 + textureLod(rockNoise, p*2.1+0.37, 0.0).g*0.022; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float e = 0.012, h0 = rockH(vObj);
        vec3 gr = vec3(rockH(vObj+vec3(e,0,0))-h0, rockH(vObj+vec3(0,e,0))-h0, rockH(vObj+vec3(0,0,e))-h0)/e;
        vec3 gv = normalMatrix*gr; gv -= normal*dot(gv, normal); normal = normalize(normal - gv*0.9); }`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
      { vec3 rd = normalize((viewMatrix*vec4(rimDir,0.0)).xyz), ev = normalize(vViewPosition);
        vec3 rn = normalize(mix(normal, nonPerturbedNormal, 0.8));
        float edge = pow(1.0 - clamp(dot(rn, ev), 0.0, 1.0), 3.0), facing = smoothstep(0.05, 0.8, dot(rn, rd));
        gl_FragColor.rgb += vec3(1.0, 0.45, 0.14)*rimK*edge*facing*clamp(diffuseColor.r*22.0, 0.25, 1.6); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= 0.55 + 0.9*smoothstep(0.3, 0.75, textureLod(rockNoise, vObj*1.3+0.11, 0.0).b);`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

// ---------- dust motes ----------
function makeDust() {
  const R = rng(9), n = 650, pos = new Float32Array(n * 3), info = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const d = 0.7 + 9 * Math.pow(R(), 1.3); pos.set([(R() - 0.5) * (d * 0.9 + 3) - 1.5 * R(), (R() - 0.5) * (d * 0.95 + 1), -d], i * 3); info.set([R(), R(), R()], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('info', new THREE.BufferAttribute(info, 3));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time: { value: 0 }, height: { value: 1920 } },
    vertexShader: `attribute vec3 info; uniform float time, height; varying float vA; varying float vSoft;
      void main(){ vec3 p = position + vec3(0.045, 0.016, 0.0)*time*(0.4+info.x) + vec3(sin(time*0.5+info.y*20.0), cos(time*0.4+info.z*20.0), 0.0)*0.02;
        vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv; float d = -mv.z;
        float coc = abs(1.0 - d/6.0)*height*0.0032/max(d*0.35,0.5);
        float base = height*0.0011*(0.5+1.6*info.x*info.x*info.x);
        float size = base + coc; gl_PointSize = clamp(size, 1.0, height*0.03);
        vSoft = clamp(coc/size, 0.0, 1.0);
        vA = (0.07 + 0.42*info.y*info.y) * pow(base/size, 1.15) * smoothstep(0.45, 1.0, d); }`,
    fragmentShader: `varying float vA; varying float vSoft; void main(){ float r = length(gl_PointCoord-0.5)*2.0; float a = 1.0 - smoothstep(mix(0.2,0.7,vSoft), 1.0, r); if (a <= 0.0) discard; gl_FragColor = vec4(vec3(1.0,0.72,0.45)*a*vA, 1.0); }` });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; return { pts, m };
}

// ---------- assembly ----------
export function makeForeground(renderer, vol, off) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(44, 9 / 16, 0.1, 200), noise = sampler(vol);
  // reflections: black sky with the warm band of the disk behind the subject and a faint cool bounce in front
  const env = (() => { const s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.006, 0.009, 0.018), side: THREE.BackSide })));
    const card = (w, h, col, k, p, roll = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...col).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(0, 0, 0); m.rotateZ(roll); s.add(m); };
    card(16, 1.6, [1.0, 0.48, 0.16], 3.4, [6, 3, -12], 0.3); card(5, 2.0, [1.0, 0.75, 0.45], 5.0, [7, 4, -11], 0.3); card(12, 7, [0.16, 0.24, 0.42], 0.55, [-10, 2, 9]); card(10, 3, [0.5, 0.2, 0.08], 0.5, [0, -9, -4]);
    const pm = new THREE.PMREMGenerator(renderer); const t = pm.fromScene(s, 0.02).texture; pm.dispose(); return t; })();

  const light = (color, k, dir) => { const l = new THREE.DirectionalLight(color, k); l.position.copy(dir).normalize().multiplyScalar(10); scene.add(l, l.target); return { l, dir: l.position.clone() }; };
  const key = light(0xffae66, 5.2, V(0.72, 0.50, -0.34));       // the disk, high and behind: the hard rim
  light(0xff8a3c, 1.1, V(0.25, -0.75, -0.45));                  // the near side of the disk, from below
  light(0xffd7a8, 1.7, V(0.62, 0.25, 0.55));                    // warm side light so the hull reads
  light(0x4fb6d8, 1.0, V(-0.85, 0.15, 0.55));                    // teal fill against the fire                  // soft cool fill
  scene.add(new THREE.HemisphereLight(0x2a3858, 0x140c0a, 0.55));
  renderer.shadowMap.enabled = !off.has('shadows'); renderer.shadowMap.type = THREE.PCFShadowMap;
  key.l.castShadow = !off.has('shadows'); key.l.shadow.mapSize.set(1024, 1024); { const c = key.l.shadow.camera; c.left = c.bottom = -0.9; c.right = c.top = 0.9; c.near = 5; c.far = 15; } key.l.shadow.bias = -0.0004; key.l.shadow.normalBias = 0.006;

  // where a point must be to appear at screen position (nx, ny) at distance d at time t
  const place = (t, nx, ny, d) => { const h = holeCamera(t), c = fgCamera(t); return V(c.x + (nx - h.centre[0]) * d * h.tanHalf[0], c.y + (ny - h.centre[1]) * d * h.tanHalf[1], c.z - d); };

  // ship
  const S = makeShip(env); const shipRig = new THREE.Group(); shipRig.add(S.ship); if (!off.has('ship')) scene.add(shipRig);
  const keys = [[0, -0.70, 0.010, 12.4], [2.6, -0.52, -0.105, 11.8], [5.4, -0.39, -0.212, 11.2], [8, -0.24, -0.262, 10.8]].map(([t, x, y, d]) => ({ t, p: place(t, x, y, d) }));
  const path = (t) => { let i = 0; while (i < keys.length - 2 && t > keys[i + 1].t) i++;
    const a = keys[i], b = keys[i + 1], h = b.t - a.t, u = (t - a.t) / h;
    const vel = (j) => { const l = keys[Math.max(0, j - 1)], r = keys[Math.min(keys.length - 1, j + 1)]; return r.p.clone().sub(l.p).divideScalar(r.t - l.t); };
    const u2 = u * u, u3 = u2 * u;
    return a.p.clone().multiplyScalar(2 * u3 - 3 * u2 + 1).addScaledVector(vel(i), h * (u3 - 2 * u2 + u)).addScaledVector(b.p, -2 * u3 + 3 * u2).addScaledVector(vel(i + 1), h * (u3 - u2)); };

  // debris
  const debris = new THREE.Group(); if (!off.has('debris')) scene.add(debris);
  const rm = rockMat(vol.tex, 2.1, 'hero', V(-0.62, 0.42, -0.66)), rmS = rockMat(vol.tex, 1.5, 'small', V(0.20, 0.85, -0.50));
  rmS.color.setScalar(0.28);
  const hero = new THREE.Mesh(rockGeo(noise, 5, 90), rm); debris.add(hero);
  const heroBase = place(0, 0.66, -0.20, 5.2); hero.scale.set(1.02, 1.30, 0.85);
  const slab = new THREE.Mesh(rockGeo(noise, 23, 40), rmS); debris.add(slab);                 // a second, lower mass that leaves the frame early
  const slabBase = place(0, -0.55, -1.08, 4.3); slab.scale.set(0.95, 0.46, 0.6);
  const shards = [], protos = [rockGeo(noise, 61, 10), rockGeo(noise, 67, 10), rockGeo(noise, 71, 12)], R = rng(77);
  // a loose stream of shards falling toward the hole, placed by where they sit on the final composition
  const spots = [[-0.98, -0.66, 5.5, 0.15], [-0.62, -0.82, 9, 0.16], [0.86, -0.56, 9, 0.07], [0.66, -0.50, 15, 0.11], [-0.20, -0.74, 17, 0.09], [0.78, -0.80, 4.6, 0.09], [-0.42, -0.57, 24, 0.10]];
  for (let i = 0; i < 90; i++) { const k = R(), x = -0.9 + 2.1 * k + (R() - 0.5) * 0.35; spots.push([x, -0.82 + 0.36 * k + (R() - 0.5) * (R() < 0.2 ? 0.55 : 0.16), 14 + 24 * R(), 0.008 + 0.055 * Math.pow(R(), 3)]); }
  for (const [x, y, d, s] of spots) { const m = new THREE.Mesh(protos[(R() * 3) | 0], rmS); m.position.copy(place(DURATION, x, y, d)); m.scale.set(s, s * (0.5 + 0.5 * R()), s * (0.6 + 0.4 * R()));
    m.userData = { p: m.position.clone(), r: V(R() * 6, R() * 6, R() * 6), w: V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.35), v: V(0.03 + 0.05 * R(), 0.01 * R(), -0.04 * R()) }; debris.add(m); shards.push(m); }

  const dust = makeDust(); const dustScene = new THREE.Scene(); if (!off.has('dust')) dustScene.add(dust.pts);   // drawn without the lens offset: its blur is built in

  return {
    scene, camera, dustScene,
    update(t, height) {
      S.update(t); dust.m.uniforms.time.value = t; dust.m.uniforms.height.value = height;
      shipRig.position.copy(path(t));
      shipRig.rotation.set(0.10 + 0.035 * t * 0.3, 0.50 - 0.028 * t, 0.16 - 0.012 * t, 'YXZ'); shipRig.scale.setScalar(1.14);
      key.l.target.position.copy(shipRig.position); key.l.position.copy(shipRig.position).addScaledVector(key.dir, 1); key.l.target.updateMatrixWorld();
      hero.position.copy(heroBase).add(V(0.10 * t, -0.015 * t, 0)); hero.rotation.set(0.45 + 0.030 * t, 0.9 + 0.045 * t, -0.35);
      slab.position.copy(slabBase).add(V(0.05 * t, -0.03 * t, 0)); slab.rotation.set(0.2, 0.4 + 0.03 * t, 0.25);
      for (const m of shards) { const u = m.userData; m.position.copy(u.p).addScaledVector(u.v, t - DURATION); m.rotation.set(u.r.x + u.w.x * t, u.r.y + u.w.y * t, u.r.z + u.w.z * t); }
    },
  };
}
