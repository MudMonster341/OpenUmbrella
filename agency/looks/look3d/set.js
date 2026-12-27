// The kitchen set: counter, cabinet, tiled wall, window + night sky, shelf, utensils, clock, mug, props.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { hex, rng, fbm } from './materials.js';
import { mesh, rbox, lathe, taperTube, shadowed, radialAlpha } from './char.js';
import { T, ring } from './anim.js';
import { chippedPaint, withHalf, reliefTile, nosing, makeTumbler } from './extras.js';

const WALL = -2.2;
export const WIN = { x0: -2.78, x1: -0.62, y0: 1.62, y1: 4.55 };
export const CLOCK = new THREE.Vector3(1.93, 2.90, WALL + 0.2);
const V = (p) => new THREE.Vector3(...p);
const curve = (pts) => new THREE.CatmullRomCurve3(pts.map(V), false, 'centripetal');

function skyTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 704; const x = c.getContext('2d'), R = rng(5);
  const g = x.createLinearGradient(0, 0, 0, 704); g.addColorStop(0, '#0c1a44'); g.addColorStop(0.55, '#24508a'); g.addColorStop(1, '#4f7fae'); x.fillStyle = g; x.fillRect(0, 0, 512, 704);
  const glow = x.createRadialGradient(175, 185, 30, 175, 185, 230); glow.addColorStop(0, 'rgba(190,220,255,0.75)'); glow.addColorStop(0.3, 'rgba(120,170,240,0.25)'); glow.addColorStop(1, 'rgba(120,170,240,0)'); x.fillStyle = glow; x.fillRect(0, 0, 512, 704);
  for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(220,235,255,${0.25 + R() * 0.6})`; x.beginPath(); x.arc(R() * 512, R() * 420, 1.2 + R() * 1.6, 0, 7); x.fill(); }
  x.fillStyle = '#f4f8ff'; x.beginPath(); x.arc(175, 185, 52, 0, 7); x.fill();
  x.fillStyle = 'rgba(150,175,215,0.45)'; for (const [a, b, r] of [[155, 170, 13], [192, 205, 9], [185, 162, 6], [160, 208, 7]]) { x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); }
  // thin clouds
  for (let i = 0; i < 900; i++) { const u = R() * 512, v = 215 + (R() - 0.5) * 36 + Math.sin(u / 70) * 14; x.fillStyle = 'rgba(80,115,175,0.035)'; x.beginPath(); x.ellipse(u, v + 40, 26, 7, 0, 0, 7); x.fill(); }
  const layer = (col, base, amp, seed) => { x.fillStyle = col; x.beginPath(); x.moveTo(0, 704); for (let u = 0; u <= 512; u += 4) x.lineTo(u, base - fbm(u / 90, seed, 4096, 4096, 4) * amp); x.lineTo(512, 704); x.fill(); };
  layer('#1b3560', 600, 150, 3);
  x.fillStyle = '#0d1c38'; const house = (u, w, h) => { x.fillRect(u, 640 - h, w, h + 70); x.beginPath(); x.moveTo(u - 10, 640 - h); x.lineTo(u + w / 2, 640 - h - w * 0.45); x.lineTo(u + w + 10, 640 - h); x.fill(); };
  house(250, 92, 92); house(380, 76, 60); x.fillRect(398, 510, 18, 60);
  for (const [u, v, r] of [[70, 590, 46], [122, 615, 34], [470, 620, 40], [190, 640, 30]]) { x.beginPath(); x.ellipse(u, v, r * 0.72, r, 0, 0, 7); x.fill(); x.fillRect(u - 4, v, 8, 90); }
  layer('#081226', 690, 40, 9);
  x.fillStyle = '#ffc46a'; x.fillRect(280, 590, 14, 18); x.fillRect(312, 590, 14, 18); x.fillRect(405, 610, 11, 13);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function clockTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 512, 200);
  const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 4: 'fgbc' };
  const R = { a: [10, 0, 50, 14], b: [58, 10, 14, 54], c: [58, 76, 14, 54], d: [10, 126, 50, 14], e: [0, 76, 14, 54], f: [0, 10, 14, 54], g: [10, 63, 50, 14] };
  const digit = (d, ox) => { x.fillStyle = '#fff'; for (const s of SEG[d]) { const [a, b, w, h] = R[s]; x.beginPath(); x.roundRect(ox + a, 30 + b, w, h, 6); x.fill(); } };
  digit(0, 40); digit(2, 135); x.fillRect(236, 70, 16, 16); x.fillRect(236, 118, 16, 16); digit(4, 280); digit(1, 375);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function makeSet(M, off, keyDir) {
  const g = new THREE.Group(), R = rng(11);
  const add = (o) => { g.add(o); return o; };
  // soft dark patch where something rests: the shadow maps' bias leaves a lit sliver right at the contact
  const contact = (x, y, z, w, d, opacity) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { k: { value: opacity } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `varying vec2 vUv; uniform float k; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, k*(1.0 - smoothstep(0.50, 1.0, length(vUv*2.0 - 1.0)))); }` }));
    m.position.set(x, y, z); m.userData.noShadow = true; return add(m); };
  // ---- counter slab, edge and cabinet front
  const slab = (w, h, d, r, mat, x, y, z, uvx, uvz) => { const geo = new RoundedBoxGeometry(w, h, d, 6, r); const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) { const side = Math.abs(n.getY(i)) < 0.5; uv.setXY(i, (p.getX(i) + x) / uvx, side && Math.abs(n.getZ(i)) > 0.5 ? (p.getY(i) + y) / uvz : (p.getZ(i) + z) / uvz); }
    return add(mesh(geo, mat, x, y, z)); };
  slab(10, 0.34, 6.93, 0.04, M.counter, 0, -0.17, 1.035, 6.4, 4.6);
  const edge = M.counter.clone(); edge.normalScale.set(0.12, 0.12); edge.roughnessMap = null; edge.roughness = 0.72; edge.vertexColors = true;
  add(nosing(edge, !off.has('displacement'), 4.485, 0.17));
  add(mesh(new THREE.BoxGeometry(10, 8, 0.2), M.paint, 0, -4.34, 4.22));
  for (const x of [-1.72, 1.25]) {   // drawer fronts with bevels and brass pulls
    add(rbox(2.75, 1.25, 0.14, 0.06, M.paint, x, -1.00, 4.36));
    add(rbox(2.40, 0.92, 0.07, 0.03, M.paint, x, -1.00, 4.43));
    add(mesh(taperTube(curve([[-0.36, 0, 0], [-0.33, 0, 0.13], [0, 0, 0.15], [0.33, 0, 0.13], [0.36, 0, 0]]), () => 0.045, M.brass, 40, 20).geometry, M.brass, x, -0.81, 4.45));
    add(rbox(2.75, 2.6, 0.14, 0.06, M.paint, x, -3.08, 4.36));
  }
  // tea towel over one pull
  { const geo = new THREE.PlaneGeometry(0.85, 1.55, 48, 48), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = p.getY(i); const down = 0.775 - v;
      p.setXYZ(i, u * (1 - 0.10 * down) , v, 0.055 * Math.sin(u * 17 + 0.6) * Math.min(1, down * 1.3) + 0.02 * Math.sin(u * 31 + v * 3) - 0.10 * Math.exp(-down * 9)); }
    geo.computeVertexNormals(); const m = M.cloth.clone(); m.side = THREE.DoubleSide; add(mesh(geo, m, -0.82, -1.56, 4.66));
    for (const dy of [-0.35, -0.47]) add(mesh(new THREE.BoxGeometry(0.80, 0.05, 0.02), M.clothLight, -0.82, -1.56 + dy, 4.735)); }

  // ---- tiled wall
  { const TW = 0.74, TH = 0.40, list = [];
    for (let row = 0; row < 19; row++) for (let col = -5; col <= 5; col++) {
      const x = col * TW + (row % 2) * TW / 2, y = 0.20 + row * TH;
      const cuts = x + TW / 2 > WIN.x0 - 0.10 && x - TW / 2 < WIN.x1 + 0.10 && y + TH / 2 > WIN.y0 - 0.12 && y - TH / 2 < WIN.y1 + 0.10;
      if (!cuts) list.push([x, y, TW, TH]);
      else {   // trim the tile to the window frame
        if (x - TW / 2 < WIN.x0 - 0.2) { const w = WIN.x0 - 0.10 - (x - TW / 2); list.push([x - TW / 2 + w / 2, y, w, TH]); }
        if (x + TW / 2 > WIN.x1 + 0.2) { const w = x + TW / 2 - WIN.x1 - 0.10; list.push([x + TW / 2 - w / 2, y, w, TH]); }
        if (y < WIN.y0) list.push([x, y, TW, TH]);
      } }
    const geos = new Map(), base = hex('#40567c'), relief = !off.has('displacement');
    for (const [x, y, w, h] of list) { const v = Math.floor(R() * 5), k = w.toFixed(2) + (relief ? '_' + v : ''); if (relief && !geos.has(k)) geos.set(k, reliefTile(w - 0.022, h - 0.022, v + 1 + Math.round(w * 37))); if (!geos.has(k)) { const tg = new RoundedBoxGeometry(w - 0.022, h - 0.022, 0.09, 3, 0.032), p = tg.attributes.position, uv = tg.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 0.9, p.getY(i) * 0.9); geos.set(k, tg); }
      const m = mesh(geos.get(k), M.tile.clone(), x, y, WALL - 0.02 + R() * 0.006); m.material.color.copy(base).multiplyScalar(0.86 + R() * 0.24);
      m.material.color.offsetHSL((R() - 0.5) * 0.05, 0, 0); m.rotation.set((R() - 0.5) * 0.045, (R() - 0.5) * 0.045, 0); add(m); }
    const grout = (x0, x1, y0, y1) => add(mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.1), M.grout, (x0 + x1) / 2, (y0 + y1) / 2, WALL - 0.06));
    grout(-5, WIN.x0, -0.2, 8); grout(WIN.x1, 5, -0.2, 8); grout(WIN.x0, WIN.x1, -0.2, WIN.y0); grout(WIN.x0, WIN.x1, WIN.y1, 8); }

  // ---- window: night sky behind a deep painted frame
  const cx = (WIN.x0 + WIN.x1) / 2, cy = (WIN.y0 + WIN.y1) / 2, ww = WIN.x1 - WIN.x0, wh = WIN.y1 - WIN.y0;
  const sky = add(mesh(new THREE.PlaneGeometry(ww * 1.12, wh * 1.12), new THREE.MeshBasicMaterial({ map: skyTexture(), fog: false }), cx, cy, WALL - 0.30)); sky.userData.noShadow = true; sky.material.color.setScalar(0.92);
  const frameMat = off.has('paint') ? M.frame : chippedPaint(M.frame);
  const bar = (w, h, d, r, x, y, z) => { const o = rbox(w, h, d, r, frameMat, x, y, z); withHalf(o.geometry, w, h, d); return add(o); };
  for (const [w, h, x, y] of [[ww + 0.30, 0.17, cx, WIN.y1], [ww + 0.30, 0.17, cx, WIN.y0], [0.17, wh, WIN.x0, cy], [0.17, wh, WIN.x1, cy]]) bar(w, h, 0.34, 0.045, x, y, WALL + 0.02);
  bar(0.075, wh, 0.11, 0.022, cx, cy, WALL - 0.10); bar(ww, 0.075, 0.11, 0.022, cx, cy + 0.22, WALL - 0.10);
  bar(ww + 0.50, 0.13, 0.58, 0.05, cx, WIN.y0 - 0.11, WALL + 0.20);
  // plant on the sill
  const plant = (x, y, z, s, n, seed) => { const P = new THREE.Group(); P.position.set(x, y, z); P.scale.setScalar(s); const r = rng(seed);
    P.add(lathe([[0, 0], [0.17, 0], [0.19, 0.03], [0.235, 0.34], [0.265, 0.35], [0.265, 0.42], [0.22, 0.43], [0.20, 0.37], [0, 0.36]], M.pot, 60, 56));
    const leafGeo = new THREE.SphereGeometry(1, 24, 16); { const p = leafGeo.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getY(i), v = p.getX(i); p.setXYZ(i, v * 0.115 * (1 - 0.35 * u * u), u * 0.27, p.getZ(i) * 0.022 + v * v * 0.05 + u * u * 0.04); } leafGeo.computeVertexNormals(); }
    for (let i = 0; i < n; i++) { const a = i * 2.4 + r(), tilt = 0.25 + r() * 0.85, L = 0.8 + r() * 0.6; const stem = new THREE.Group(); stem.position.y = 0.36; stem.rotation.set(0, a, 0);
      const t = new THREE.Group(); t.rotation.x = tilt; stem.add(t); const leaf = mesh(leafGeo, M.leaf, 0, 0.30 * L, 0); leaf.scale.setScalar(L); leaf.rotation.y = r() - 0.5; t.add(leaf); P.add(stem); }
    return add(P); };
  plant(-1.02, WIN.y0 - 0.045, WALL + 0.26, 0.75, 13, 3);

  // ---- shelf with jars
  add(rbox(3.0, 0.13, 0.62, 0.045, M.woodDark, 1.35, 3.90, WALL + 0.28));
  for (const x of [0.15, 2.45]) add(mesh(taperTube(curve([[0, 0, 0], [0, -0.36, 0.02], [0, -0.04, 0.42]]), () => 0.038, M.black, 24, 12).geometry, M.black, x, 3.82, WALL + 0.07));
  const jar = (x, r, h, fill, lid) => { const y = 3.965, z = WALL + 0.30;
    add(lathe([[0, 0], [r * 0.9, 0], [r, 0.05], [r, h * 0.68], [r * 0.9, h * 0.72], [0, h * 0.72]], fill, 50, 48)).position.set(x, y + 0.02, z);
    const gl = add(lathe([[r * 1.03, 0.01], [r * 1.09, 0.06], [r * 1.09, h * 0.82], [r * 0.82, h * 0.93], [r * 0.82, h]], M.glass, 40, 48)); gl.position.set(x, y, z); gl.userData.noShadow = true;
    add(lathe([[0, h], [r * 0.88, h], [r * 0.9, h + 0.02], [r * 0.9, h + 0.09], [r * 0.82, h + 0.11], [0, h + 0.115]], lid, 40, 48)).position.set(x, y, z); };
  jar(0.22, 0.23, 0.62, M.jarA, M.woodDark); jar(0.78, 0.19, 0.46, M.jarB, M.steel); jar(1.30, 0.22, 0.78, M.jarC, M.woodDark);
  // stacked bowls
  for (let i = 0; i < 3; i++) add(lathe([[0, 0.02], [0.16, 0], [0.30, 0.08], [0.37, 0.19], [0.355, 0.195], [0.28, 0.11], [0, 0.06]], i === 1 ? M.cream : M.mug, 48, 64)).position.set(2.05, 3.965 + i * 0.085, WALL + 0.32);

  // ---- utensil rail
  add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.55, 24).rotateZ(Math.PI / 2), M.steel, 0.62, 3.47, WALL + 0.22));
  for (const x of [-0.15, 1.39]) add(mesh(new THREE.SphereGeometry(0.06, 24, 16), M.brass, x, 3.47, WALL + 0.22));
  const hang = (x, fn, tilt) => { const h = new THREE.Group(); h.position.set(x, 3.47, WALL + 0.26); h.rotation.z = tilt;
    h.add(mesh(new THREE.TorusGeometry(0.052, 0.019, 12, 40, Math.PI * 1.5), M.steel, 0, -0.02, 0)); fn(h); add(h); };
  const stem = (h, len, mat) => h.add(rbox(0.07, len, 0.04, 0.018, mat, 0, -0.07 - len / 2, 0));
  hang(0.10, (h) => { stem(h, 0.52, M.steel); const b = mesh(new THREE.SphereGeometry(0.17, 40, 24, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.steel, 0, -0.66, 0); b.material = M.steel.clone(); b.material.side = THREE.DoubleSide; b.rotation.x = -0.35; h.add(b); }, 0.03);
  hang(0.56, (h) => { stem(h, 0.36, M.woodDark); h.add(rbox(0.23, 0.33, 0.035, 0.017, M.woodDark, 0, -0.57, 0)); }, -0.025);
  hang(1.02, (h) => { stem(h, 0.24, M.woodDark); for (let i = 0; i < 5; i++) { const a = i * Math.PI / 5; const loop = mesh(new THREE.TorusGeometry(0.115, 0.012, 10, 48), M.steel, 0, -0.55, 0); loop.scale.y = 1.75; loop.rotation.y = a; h.add(loop); } }, 0.02);
  // hanging pan and garlic string, top of frame
  { const pan = new THREE.Group(); pan.position.set(0.35, 5.35, WALL + 0.25);
    pan.add(mesh(new THREE.CylinderGeometry(0.46, 0.40, 0.16, 64).rotateX(Math.PI / 2), M.brass)); pan.add(mesh(new THREE.TorusGeometry(0.44, 0.03, 12, 64), M.brass, 0, 0, 0.09));
    pan.add(rbox(0.09, 0.62, 0.05, 0.022, M.black, 0, 0.72, 0)); add(pan); }
  for (let i = 0; i < 6; i++) { const b = add(lathe([[0, -0.13], [0.11, -0.10], [0.145, -0.01], [0.10, 0.08], [0.03, 0.14], [0.012, 0.19], [0, 0.19]], M.cream, 30, 32)); b.position.set(2.05 + (i % 2) * 0.17 - 0.08, 5.55 - i * 0.17, WALL + 0.22 + (i % 2) * 0.03); b.rotation.z = (i % 2 ? -0.35 : 0.35); }
  add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.4, 8), M.jarA, 2.05, 5.85, WALL + 0.18));

  // ---- stove clock
  add(rbox(1.04, 0.52, 0.28, 0.13, M.black, CLOCK.x, CLOCK.y, WALL + 0.14, 8));
  add(mesh(new THREE.TorusGeometry(0.05, 0.016, 8, 24), M.brass, CLOCK.x, CLOCK.y + 0.29, WALL + 0.14));
  const cm = new THREE.MeshStandardMaterial({ color: hex('#0b0806'), roughness: 1.0, emissive: hex('#ffa13a'), emissiveMap: clockTexture(), emissiveIntensity: 2.4 });
  add(mesh(new THREE.PlaneGeometry(0.86, 0.34), cm, CLOCK.x, CLOCK.y, WALL + 0.285));

  // ---- mug
  const mug = new THREE.Group(); mug.position.set(1.57, 0, 1.75);
  const cork = lathe([[0, 0], [0.50, 0], [0.525, 0.02], [0.525, 0.05], [0.50, 0.065], [0, 0.065]], M.jarA, 40, 64); add(cork).position.set(1.57, 0, 1.75);
  mug.add(lathe([[0, 0.0], [0.30, 0.0], [0.345, 0.012], [0.362, 0.05], [0.385, 0.30], [0.40, 0.68], [0.405, 0.745], [0.388, 0.775], [0.36, 0.76]], M.mug, 110, 112));
  mug.add(lathe([[0.36, 0.76], [0.350, 0.70], [0.340, 0.25], [0.30, 0.12], [0, 0.11]], M.mugIn, 60, 112));
  const teaGeo = new THREE.RingGeometry(0.001, 0.345, 64, 24).rotateX(-Math.PI / 2);
  teaGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(teaGeo.attributes.position.count * 3).fill(1), 3));
  const teaMat = M.tea.clone(); teaMat.vertexColors = true; mug.add(mesh(teaGeo, teaMat, 0, 0.665, 0));
  mug.add(taperTube(curve([[0.36, 0.63, 0], [0.57, 0.66, 0], [0.66, 0.48, 0], [0.60, 0.27, 0], [0.355, 0.20, 0]]), (t) => 0.052 + 0.018 * (Math.exp(-t * t * 90) + Math.exp(-(1 - t) * (1 - t) * 90)), M.mug, 60, 24));
  mug.position.y = 0.065; mug.rotation.y = -0.35; add(mug);

  // ---- small props on the counter
  let spoon; { const s = spoon = new THREE.Group(); s.position.set(-0.22, 0.045, 2.30); s.rotation.y = -0.45;
    s.add(mesh(new THREE.SphereGeometry(1, 40, 24), M.steel)); s.children[0].scale.set(0.23, 0.05, 0.15);
    s.add(taperTube(curve([[0.18, 0.0, 0], [0.45, 0.03, 0], [0.80, 0.005, 0], [1.0, 0.0, 0]]), (t) => 0.024 + 0.026 * t * t, M.steel, 40, 16)); s.children[1].scale.y = 1; s.add(mesh(new THREE.SphereGeometry(0.05, 20, 12), M.steel, 1.0, 0, 0)); add(s); }
  for (const [x, z, a] of [[0.55, 2.55, 0.3], [0.83, 2.72, -0.5], [0.66, 2.65, 0.9]]) { const c = add(rbox(0.2, 0.17, 0.2, 0.035, M.clothLight, x, a === 0.9 ? 0.255 : 0.085, z, 3)); c.rotation.y = a; }
  for (let i = 0; i < 26; i++) { const c = add(mesh(new THREE.IcosahedronGeometry(0.012 + R() * 0.016, 1), M.jarA, -1.3 + R() * 2.9, 0.008, 1.5 + R() * 2.3)); c.scale.y = 0.6; }
  // cutting board at left
  { const b = add(rbox(1.35, 0.11, 0.95, 0.045, M.woodDark, -1.95, 0.055, 1.35)); b.rotation.y = 0.28;
    const lemon = add(mesh(new THREE.SphereGeometry(0.22, 48, 32), new THREE.MeshPhysicalMaterial({ color: hex('#e4c23a'), roughness: 0.45, normalMap: M.cloth.normalMap, normalScale: new THREE.Vector2(0.35, 0.35) }), -1.75, 0.283, 1.3)); contact(-1.66, 0.1125, 1.35, 0.82, 0.72, 0.86); lemon.scale.set(1.22, 0.95, 0.95); lemon.rotation.y = 0.5; }
  // tall crock behind the mug
  { const x = 2.35, z = -0.9; add(lathe([[0, 0], [0.34, 0], [0.38, 0.05], [0.42, 0.40], [0.37, 0.80], [0.40, 0.86], [0.37, 0.89], [0.33, 0.84], [0, 0.80]], M.jarB, 60, 64)).position.set(x, 0, z);
    for (const [dx, a, len] of [[-0.12, 0.22, 1.0], [0.02, -0.02, 1.2], [0.14, -0.28, 0.9]]) { const u = new THREE.Group(); u.position.set(x + dx, 0.75, z); u.rotation.z = a; u.add(rbox(0.07, len, 0.055, 0.026, M.woodDark, 0, len / 2 - 0.1, 0)); const h = mesh(new THREE.SphereGeometry(0.13, 32, 20), M.woodDark, 0, len - 0.05, 0); h.scale.set(1, 1.35, 0.3); u.add(h); add(u); } }
  if (!off.has('glass')) add(makeTumbler(M, -0.92, 3.05, keyDir, !off.has('caustics')));
  // foreground leaves (soft, at the frame edge)
  plant(-2.34, 0, 4.15, 1.45, 17, 8);

  // what the landing does to the things around the lead: the mug rocks, the tea rings, the spoon rattles
  const react = (t) => {
    mug.rotation.z = 0.040 * ring(t, 0.035, 6.0, 7.0); mug.position.y = 0.065 + 0.030 * Math.max(0, ring(t, 0.035, 4.0, 9.0));
    spoon.position.y = 0.045 + 0.075 * Math.abs(ring(t, 0.06, 3.6, 8.0)); spoon.rotation.y = -0.45 + 0.10 * ring(t, 0.06, 2.4, 5.0); spoon.rotation.z = 0.09 * ring(t, 0.06, 5.0, 8.0);
    const p = teaGeo.attributes.position, c = teaGeo.attributes.color, u = t - T.land - 0.07, amp = u > 0 ? Math.exp(-u * 2.6) * Math.min(1, u * 12) : 0;
    for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)), w = Math.sin(r * 52 - u * 26) * amp * (1 - (r / 0.345) ** 4);
      p.setY(i, 0.024 * w); const k = 1 + 1.6 * Math.max(0, w); c.setXYZ(i, k, k, k); }
    p.needsUpdate = c.needsUpdate = true; teaGeo.computeVertexNormals();
  };
  shadowed(g);
  return { root: g, mug, react };
}

// Invisible to the camera: a window-shaped occluder that only the moon (key) shadow sees, so the
// front of the counter gets a pale patch crossed by mullion shadows.
export function makeGobo(keyDir, keyLight) {
  const d = keyDir.clone().normalize(), L = 2.6, pos = [];
  const quad = (x0, x1, z0, z1) => {             // rectangle where its shadow lands on the counter, skewed like the window
    const p = (x, z) => V([x + 0.55 * (z - 3), 0, z]).addScaledVector(d, L).toArray();
    pos.push(...p(x0, z0), ...p(x1, z0), ...p(x1, z1), ...p(x0, z0), ...p(x1, z1), ...p(x0, z1));
  };
  quad(-9, 9, 4.25, 9);                           // below the window
  quad(-9, -1.05, 2.2, 4.25); quad(1.75, 9, 2.2, 4.25);
  quad(-1.05, 1.75, 3.08, 3.30);                  // transom
  quad(0.22, 0.46, 2.2, 3.08); quad(0.22, 0.46, 3.30, 4.25);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
  m.material.shadowSide = THREE.DoubleSide; m.castShadow = true; m.frustumCulled = false;
  m.onBeforeShadow = (r, o, cam, shadowCam) => { geo.drawRange.count = shadowCam === keyLight.shadow.camera ? Infinity : 0; };
  m.onAfterShadow = () => { geo.drawRange.count = Infinity; };
  return m;
}

export { radialAlpha };
