// The kitchen set: counter, cabinet, tiled wall, window + night sky, shelf, utensils, clock, mug, props.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { hex, rng, fbm, vnoise } from './materials.js';
import { mesh, rbox, lathe, taperTube, shadowed, radialAlpha } from './char.js';
import { T, ring } from './anim.js';
import { chippedPaint, withHalf, reliefTile, nosing, makeTumbler, moonBeam, contactShade } from './extras.js';

const WALL = -2.2;
export const SLEEP_X = -1.64, SLEEP_K = 0.84;
const CROCK = { x: 2.14, z: -0.9 }, POT = { x: -1.13, z: 4.11 }, SUGAR = [[0.90, 2.30, 0.3], [1.13, 2.52, -0.5], [1.01, 2.41, 0.9]];
export const WIN = { x0: -2.66, x1: -0.50, y0: 1.62, y1: 4.55 };
export const CLOCK = new THREE.Vector3(1.80, 2.90, WALL + 0.2);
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

// direct light wraps past the terminator: a small round fruit otherwise shows a straight hard edge under the bright moon
function softLit(m) {
  const re = /float dotNL = saturate\( dot\( geometryNormal, directLight\.direction \) \);\s*vec3 irradiance = dotNL \* directLight\.color;/;
  const chunk = THREE.ShaderChunk.lights_physical_pars_fragment; if (!re.test(chunk)) throw new Error('softLit: three.js chunk changed');
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', chunk.replace(re,
    'float dotNL = pow( saturate( ( dot( geometryNormal, directLight.direction ) + 0.6 ) / 1.6 ), 2.0 ); vec3 irradiance = dotNL * directLight.color;')); };
  m.customProgramCacheKey = () => 'softLit';
  return m;
}

// sugar: white, with a fine grain fixed to the cube (so it does not crawl) and a few crystals that catch the light
function sugarMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: hex('#eee9de'), roughness: 0.82, emissive: hex('#242220') });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vG; float gh(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x+p.y)*p.z); }
      float gn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(mix(gh(i), gh(i+vec3(1,0,0)), f.x), mix(gh(i+vec3(0,1,0)), gh(i+vec3(1,1,0)), f.x), f.y),
                   mix(mix(gh(i+vec3(0,0,1)), gh(i+vec3(1,0,1)), f.x), mix(gh(i+vec3(0,1,1)), gh(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb *= 0.68 + 0.56*gn(vG*62.0 + 40.0);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(0.62,0.68,0.76)*smoothstep(0.72, 0.92, gn(vG*72.0 + 90.0))*(0.22 + 0.78*smoothstep(0.35, 0.90, normal.y));`);
  };
  m.customProgramCacheKey = () => 'sugar';
  return m;
}
// rough the faces and edges; the push depends on position only, so shared corners stay together
function crumbly(g, seed) {
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = (vnoise(x * 46 + z * 19 + seed, y * 46 - z * 27) - 0.55) * 0.019;
    p.setXYZ(i, x + n.getX(i) * k, y + n.getY(i) * k, z + n.getZ(i) * k); }
  return g;   // the rounded box's own normals are kept: per-facet ones caught the rim light as little bright tiles
}

// thin glass: a slight tint, a rim where the wall turns away and one crisp upright highlight (no milky diffuse)
function jarGlass() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `varying vec3 vN, vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalMatrix*normal; vV = -mv.xyz; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vN, vV; float g(float x, float s){ return exp(-x*x/(s*s)); }
      void main(){ vec3 n = normalize(vN), v = normalize(vV); float e = 1.0 - clamp(abs(dot(n, v)), 0.0, 1.0);
        float upright = 1.0 - smoothstep(0.25, 0.75, abs(n.y));
        float shine = 0.28*pow(e, 4.0) + upright*(0.32*g(n.x + 0.60, 0.085) + 0.07*g(n.x - 0.72, 0.09));
        gl_FragColor = vec4(vec3(0.62,0.76,1.0)*shine + vec3(0.002,0.004,0.008), 0.05 + 0.22*e*e); }` });
}

// still coffee at a grazing angle mirrors the window faintly: two soft panes on the far side and a bright meniscus, both
// pushed about by the surface normal so they ride the ripples
function reflective(m) {
  m.envMap = m.envMap ?? null;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vT, vTn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT = position.xz; vTn = normal.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vT, vTn;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec2 q = vT - vTn*0.22; float r = length(vT);
        vec2 w = q - vec2(-0.12, -0.13); w = vec2(w.x*0.94 + w.y*0.34, w.y*0.94 - w.x*0.34);
        float pane = (1.0 - smoothstep(0.015, 0.125, abs(w.x))) * (1.0 - smoothstep(0.010, 0.140, abs(w.y))) * (0.45 + 0.55*smoothstep(0.0, 0.030, abs(w.x)));
        float lip = smoothstep(0.305, 0.338, r) * (0.35 + 0.65*smoothstep(-0.2, 1.0, dot(vT/max(r, 1e-4), vec2(-0.5, -0.87))));
        totalEmissiveRadiance += vec3(0.10, 0.17, 0.34)*pane*0.50 + vec3(0.14, 0.17, 0.24)*lip*0.55; }`);
  };
  m.customProgramCacheKey = () => 'coffee';
  return m;
}

export function makeSet(M, off, keyDir) {
  const g = new THREE.Group(), R = rng(11);
  const add = (o) => { g.add(o); return o; };
  // soft dark patch where something rests: the shadow maps' bias leaves a lit sliver right at the contact
  const contact = (x, y, z, w, d, opacity) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { k: { value: opacity } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `varying vec2 vUv; uniform float k; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, k*(1.0 - smoothstep(0.50, 1.0, length(vUv*2.0 - 1.0)))); }` }));
    m.position.set(x, y, z); m.userData.noShadow = true; return add(m); };
  // where things stand on the counter: the key is too high and the maps too biased to seat them by themselves
  const seat = (x, z, a, b, rc, k, fall, yaw = 0, y = 0.0015, clip = 0) => { const m = add(contactShade(a, b, rc, off.has('contact') ? 0 : k, fall, clip, 4.49)); m.position.set(x, y, z); m.rotation.y = yaw; return m; };
  seat(0.12, 0.0, 0.975, 0.975, 0.975, 0.86, 30);                 // the lead's plinth
  seat(SLEEP_X, -0.95, 0.83 * SLEEP_K, 0.51 * SLEEP_K, 0.34, 0.78, 22, 0.20);         // the sleeper
  seat(1.57, 1.75, 0.52, 0.52, 0.52, 0.80, 20);                   // coaster
  seat(1.57, 1.75, 0.345, 0.345, 0.345, 0.80, 17, 0, 0.0665, 0.52);   // mug, on the coaster
  seat(CROCK.x, CROCK.z, 0.37, 0.37, 0.37, 0.75, 18);
  seat(POT.x, POT.z, 0.155, 0.155, 0.155, 0.82, 17);
  seat(-1.95, 1.35, 0.675, 0.475, 0.05, 0.85, 20, 0.28);          // board
  seat(0.13, 2.47, 0.62, 0.035, 0.035, 0.68, 10, -0.45);           // spoon
  for (const [x, z, a] of SUGAR) if (a !== 0.9) seat(x, z, 0.10, 0.10, 0.035, 0.92, 12, a);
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
    add(mesh(taperTube(curve([[-0.36, 0, 0], [-0.33, 0, 0.13], [0, 0, 0.15], [0.33, 0, 0.13], [0.36, 0, 0]]), () => 0.045, M.brass, 40, 20).geometry, M.brass, x, -0.98, 4.45));
    add(rbox(2.75, 2.6, 0.14, 0.06, M.paint, x, -3.08, 4.36));
  }
  // tea towel folded over the right-hand pull; its stripes are woven in (vertex colours), so they follow the folds
  { const geo = new THREE.PlaneGeometry(0.62, 1.12, 48, 112), p = geo.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = p.getY(i); const down = 0.56 - v;
      p.setXYZ(i, u * (1 - 0.10 * down) , v, 0.045 * Math.sin(u * 21 + 0.6) * Math.min(1, down * 1.3) + 0.015 * Math.sin(u * 37 + v * 3) - 0.11 * Math.exp(-down * 11));
      const stripe = (down > 0.78 && down < 0.85) || (down > 0.90 && down < 0.94);
      col.set(stripe ? [1.45, 5.6, 6.0] : [1, 1, 1], i * 3); }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const m = M.cloth.clone(); m.side = THREE.DoubleSide; m.vertexColors = true; add(mesh(geo, m, 1.30, -1.485, 4.665)); }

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
      const m = mesh(geos.get(k), M.tile.clone(), x, y, WALL - 0.02 + R() * 0.006); m.material.roughness = 0.52; m.material.color.copy(base).multiplyScalar(0.86 + R() * 0.24);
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
  plant(-1.62, WIN.y0 - 0.045, WALL + 0.26, 0.75, 13, 3);

  // ---- shelf with jars
  add(rbox(3.0, 0.13, 0.62, 0.045, M.woodDark, 1.35, 3.90, WALL + 0.28));
  for (const x of [0.15, 2.45]) add(mesh(taperTube(curve([[0, 0, 0], [0, -0.36, 0.02], [0, -0.04, 0.42]]), () => 0.038, M.black, 24, 12).geometry, M.black, x, 3.82, WALL + 0.07));
  // jars with something in them: macaroni, coffee beans, spaghetti
  const clear = jarGlass();
  const heap = (geo, color, rough, n, place) => { const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: hex(color), roughness: rough }), n), o = new THREE.Object3D(), c = new THREE.Color();
    for (let i = 0; i < n; i++) { place(o, i); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.setScalar(0.65 + R() * 0.55)); }
    im.userData.noShadow = true; return add(im); };
  const inside = (o, x, r, i, n, top) => { const a = R() * 6.283, d = r * (0.45 + 0.45 * Math.sqrt(R())); o.position.set(x + Math.cos(a) * d, 3.995 + top * (i + R()) / n, WALL + 0.30 + Math.sin(a) * d); o.rotation.set(R() * 6.3, R() * 6.3, R() * 6.3); };
  const jar = (x, r, h, lid) => { const y = 3.965, z = WALL + 0.30;
    const gl = add(lathe([[r * 1.03, 0.01], [r * 1.09, 0.06], [r * 1.09, h * 0.82], [r * 0.82, h * 0.93], [r * 0.82, h]], clear, 40, 64)); gl.position.set(x, y, z); gl.userData.noShadow = true;
    add(lathe([[0, h], [r * 0.88, h], [r * 0.9, h + 0.02], [r * 0.9, h + 0.09], [r * 0.82, h + 0.11], [0, h + 0.115]], lid, 40, 64)).position.set(x, y, z);
    for (const [hh, rr, dy, mat] of [[0.15, 1.105, 0.34, M.clothLight], [0.028, 1.112, 0.34, M.cloth]]) { const l = add(mesh(new THREE.CylinderGeometry(r * rr, r * rr, hh, 32, 1, true, -0.62, 1.24), mat, x, y + h * dy, z)); l.userData.noShadow = true; } };
  heap(new THREE.TorusGeometry(0.030, 0.017, 8, 12, Math.PI * 1.15), '#e0a94e', 0.55, 190, (o, i) => inside(o, 0.22, 0.23, i, 190, 0.43));
  heap(new THREE.SphereGeometry(1, 10, 8).scale(0.031, 0.022, 0.022), '#4a2414', 0.38, 240, (o, i) => inside(o, 0.78, 0.19, i, 240, 0.30));
  heap(new THREE.CylinderGeometry(0.0085, 0.0085, 0.60, 6), '#e6bd62', 0.5, 150, (o) => { const a = R() * 6.283, d = 0.18 * Math.sqrt(R()); o.position.set(1.30 + Math.cos(a) * d, 3.995 + 0.30 + R() * 0.035, WALL + 0.30 + Math.sin(a) * d); o.rotation.set((R() - 0.5) * 0.08, 0, (R() - 0.5) * 0.08); });
  jar(0.22, 0.23, 0.62, M.woodDark); jar(0.78, 0.19, 0.46, M.steel); jar(1.30, 0.22, 0.78, M.woodDark);
  // stacked bowls, sized to stand clear of the wall tiles
  { const bowls = new THREE.Group(); bowls.position.set(2.05, 3.965, WALL + 0.36); bowls.scale.setScalar(0.82); add(bowls);
    for (let i = 0; i < 3; i++) { const bm = i === 1 ? M.cream : M.mug, y = i * 0.105;
      const b = lathe([[0, 0.02], [0.16, 0], [0.30, 0.08], [0.37, 0.19], [0.355, 0.195], [0.28, 0.11], [0, 0.06]], bm, 48, 96); b.position.y = y; bowls.add(b);
      bowls.add(mesh(new THREE.TorusGeometry(0.364, 0.012, 10, 96).rotateX(Math.PI / 2), bm, 0, y + 0.193, 0)); } }

  // ---- utensil rail
  add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.55, 24).rotateZ(Math.PI / 2), M.steel, 0.62, 3.47, WALL + 0.22));
  for (const x of [-0.15, 1.39]) add(mesh(new THREE.SphereGeometry(0.06, 24, 16), M.brass, x, 3.47, WALL + 0.22));
  const hang = (x, fn, tilt) => { const h = new THREE.Group(); h.position.set(x, 3.47, WALL + 0.26); h.rotation.z = tilt;
    h.add(mesh(new THREE.TorusGeometry(0.052, 0.019, 12, 40, Math.PI * 1.5), M.steel, 0, -0.02, 0)); fn(h); add(h); };
  const stem = (h, len, mat) => h.add(rbox(0.07, len, 0.04, 0.018, mat, 0, -0.07 - len / 2, 0));
  hang(0.10, (h) => { stem(h, 0.655, M.steel); const ladle = new THREE.Group(); ladle.position.set(0.155, -0.715, 0); ladle.rotation.x = -0.22; h.add(ladle);   // rim's left edge on the handle
    const inside = M.steel.clone(); inside.side = THREE.DoubleSide;
    ladle.add(mesh(new THREE.SphereGeometry(0.16, 48, 24, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), inside));
    ladle.add(mesh(new THREE.TorusGeometry(0.16, 0.017, 10, 64).rotateX(Math.PI / 2), M.steel)); }, 0.02);
  hang(0.56, (h) => { stem(h, 0.36, M.woodDark); h.add(rbox(0.23, 0.33, 0.035, 0.017, M.woodDark, 0, -0.57, 0)); }, -0.025);
  hang(1.02, (h) => { stem(h, 0.24, M.woodDark); for (let i = 0; i < 5; i++) { const a = i * Math.PI / 5; const loop = mesh(new THREE.TorusGeometry(0.115, 0.012, 10, 48), M.steel, 0, -0.55, 0); loop.scale.y = 1.75; loop.rotation.y = a; h.add(loop); } }, 0.02);
  // hanging pan and garlic string, top of frame
  { const pan = new THREE.Group(); pan.position.set(0.35, 5.35, WALL + 0.25);
    const inner = M.brass.clone(); inner.color = hex('#8d5434'); inner.roughness = 0.5; inner.side = THREE.DoubleSide;
    const bowl = lathe([[0, -0.06], [0.30, -0.055], [0.37, -0.03], [0.425, 0.06], [0.455, 0.12]], inner, 60, 112); bowl.rotation.x = Math.PI / 2; pan.add(bowl);
    pan.add(mesh(new THREE.TorusGeometry(0.46, 0.028, 16, 128), M.brass, 0, 0, 0.12));
    pan.add(rbox(0.11, 0.56, 0.05, 0.022, M.black, 0, 0.74, 0.11)); pan.add(rbox(0.13, 0.12, 0.035, 0.016, M.black, 0, 0.50, 0.12));
    for (const dx of [-0.04, 0.04]) pan.add(mesh(new THREE.SphereGeometry(0.022, 16, 10), M.brass, dx, 0.50, 0.14));
    add(pan); }
  { const skin = M.cream.clone(); skin.color = hex('#ffffff'); skin.vertexColors = true; skin.roughness = 0.62; skin.clearcoat = 0.1;
    const paper = hex('#d9ccb0'), blush = hex('#a98a93'), dry = hex('#8a6a45');
    for (let i = 0; i < 6; i++) { const b = add(lathe([[0, -0.115], [0.07, -0.11], [0.135, -0.065], [0.15, 0.0], [0.115, 0.07], [0.05, 0.12], [0.022, 0.16], [0.016, 0.205], [0, 0.207]], skin, 48, 72));
      const p = b.geometry.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
      for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k), th = Math.atan2(z, x), lobe = Math.pow(Math.abs(Math.sin(th * 3 + i)), 0.45);
        const s = y < 0.11 ? 0.86 + 0.16 * lobe : 1; p.setX(k, x * s); p.setZ(k, z * s);
        c.copy(paper).lerp(blush, Math.max(0, vnoise(th * 4 + i * 7, y * 9) - 0.45) * 1.3).multiplyScalar(0.80 + 0.20 * lobe).lerp(dry, Math.min(1, Math.max(0, (y - 0.12) / 0.06) + Math.max(0, (-y - 0.095) / 0.02)));
        col.set([c.r, c.g, c.b], k * 3); }
      b.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3)); b.geometry.computeVertexNormals();
      b.position.set(2.05 + (i % 2) * 0.17 - 0.08, 5.55 - i * 0.17, WALL + 0.22 + (i % 2) * 0.03); b.rotation.z = (i % 2 ? -0.45 : 0.45); } }
  add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.4, 8), M.jarA, 2.05, 5.85, WALL + 0.18));

  // ---- stove clock
  add(rbox(1.04, 0.52, 0.28, 0.13, M.black, CLOCK.x, CLOCK.y, WALL + 0.14, 8));
  add(mesh(new THREE.TorusGeometry(0.05, 0.016, 8, 24), M.brass, CLOCK.x, CLOCK.y + 0.29, WALL + 0.14));
  const cm = new THREE.MeshStandardMaterial({ color: hex('#0b0806'), roughness: 1.0, emissive: hex('#ffa13a'), emissiveMap: clockTexture(), emissiveIntensity: 2.4 });
  add(mesh(new THREE.PlaneGeometry(0.86, 0.34), cm, CLOCK.x, CLOCK.y, WALL + 0.285));

  // ---- mug
  const mug = new THREE.Group(); mug.position.set(1.57, 0, 1.75);
  const corkMat = M.jarA.clone(); corkMat.color = hex('#b08a55');
  add(mesh(new THREE.CylinderGeometry(0.52, 0.525, 0.065, 112), corkMat, 1.57, 0.0325, 1.75));
  mug.add(lathe([[0, 0.0], [0.30, 0.0], [0.345, 0.012], [0.362, 0.05], [0.385, 0.30], [0.40, 0.68], [0.405, 0.745], [0.388, 0.775], [0.36, 0.76]], M.mug, 110, 112));
  mug.add(lathe([[0.36, 0.76], [0.350, 0.70], [0.340, 0.25], [0.30, 0.12], [0, 0.11]], M.mugIn, 60, 112));
  const teaGeo = new THREE.RingGeometry(0.001, 0.345, 64, 24).rotateX(-Math.PI / 2);
  teaGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(teaGeo.attributes.position.count * 3).fill(1), 3));
  const teaMat = reflective(M.tea.clone()); teaMat.vertexColors = true; mug.add(mesh(teaGeo, teaMat, 0, 0.665, 0));
  mug.add(taperTube(curve([[0.36, 0.63, 0], [0.57, 0.66, 0], [0.66, 0.48, 0], [0.60, 0.27, 0], [0.355, 0.20, 0]]), (t) => 0.052 + 0.018 * (Math.exp(-t * t * 90) + Math.exp(-(1 - t) * (1 - t) * 90)), M.mug, 60, 24));
  mug.position.y = 0.065; mug.rotation.y = -0.35; add(mug);

  // ---- small props on the counter
  let lemon;
  let spoon; { const s = spoon = new THREE.Group(); s.position.set(-0.22, 0.045, 2.30); s.rotation.y = -0.45;
    s.add(mesh(new THREE.SphereGeometry(1, 40, 24), M.steel)); s.children[0].scale.set(0.23, 0.05, 0.15);
    s.add(taperTube(curve([[0.18, 0.0, 0], [0.45, 0.03, 0], [0.80, 0.005, 0], [1.0, 0.0, 0]]), (t) => 0.024 + 0.026 * t * t, M.steel, 40, 16)); s.children[1].scale.y = 1; s.add(mesh(new THREE.SphereGeometry(0.05, 20, 12), M.steel, 1.0, 0, 0)); add(s); }
  const sugar = sugarMaterial();
  for (const [x, z, a] of SUGAR) { const c = add(mesh(crumbly(new RoundedBoxGeometry(0.2, 0.17, 0.2, 7, 0.028), x * 7), sugar, x, a === 0.9 ? 0.255 : 0.085, z)); c.rotation.y = a; }
  for (let i = 0; i < 22; i++) { const a = R() * 6.3, r = 0.12 + R() * R() * 0.55; const c = add(mesh(new THREE.IcosahedronGeometry(0.006 + R() * 0.009, 0), M.clothLight, 0.98 + Math.cos(a) * r * 1.3, 0.006, 2.55 + Math.sin(a) * r)); c.rotation.set(R() * 3, R() * 3, 0); c.scale.y = 0.6; }
  // cutting board at left
  { const b = add(rbox(1.35, 0.11, 0.95, 0.045, M.woodDark, -1.95, 0.055, 1.35)); b.rotation.y = 0.28;
    lemon = add(mesh(new THREE.SphereGeometry(0.22, 96, 64), softLit(new THREE.MeshPhysicalMaterial({ color: hex('#d3b232'), roughness: 0.48, normalMap: M.cloth.normalMap, normalScale: new THREE.Vector2(0.35, 0.35) })), -1.75, 0.283, 1.3)); contact(-1.66, 0.1125, 1.35, 0.82, 0.72, 0.86); lemon.scale.set(1.22, 0.95, 0.95); lemon.rotation.y = 0.5; }
  // tall crock behind the mug
  { const { x, z } = CROCK, pale = M.woodDark.clone(); pale.color = hex('#f2cfa6');
    const glaze = M.mug.clone(); glaze.color = hex('#9c4a34'); glaze.envMap = M.mug.envMap; 
    add(lathe([[0, 0], [0.34, 0], [0.38, 0.05], [0.42, 0.40], [0.37, 0.80], [0.40, 0.86], [0.37, 0.895], [0.345, 0.875]], glaze, 80, 112)).position.set(x, 0, z);
    const hollow = new THREE.MeshStandardMaterial({ color: hex('#3a1c12'), roughness: 0.75 });
    add(lathe([[0.345, 0.875], [0.335, 0.80], [0.345, 0.50], [0.31, 0.16], [0.20, 0.10], [0, 0.10]], hollow, 60, 112)).position.set(x, 0, z);
    add(lathe([[0.405, 0.30], [0.432, 0.40], [0.424, 0.52], [0.400, 0.62]], M.jarA, 40, 96)).position.set(x, 0, z);
    for (const [dx, a, len] of [[-0.12, 0.22, 1.0], [0.02, -0.02, 1.2], [0.14, -0.28, 0.9]]) { const u = new THREE.Group(); u.position.set(x + dx, 0.75, z); u.rotation.z = a; u.add(rbox(0.07, len + 0.45, 0.055, 0.026, pale, 0, len / 2 - 0.325, 0)); const h = mesh(new THREE.SphereGeometry(0.13, 48, 32), pale, 0, len - 0.05, 0); h.scale.set(1, 1.35, 0.3); u.add(h); add(u); } }
  if (!off.has('glass')) add(makeTumbler(M, -0.92, 3.05, keyDir, !off.has('caustics')));
  // foreground leaves (soft, at the frame edge)
  plant(POT.x, 0, POT.z, 0.85, 17, 8);
  const beam = off.has('haze') ? null : add(moonBeam(WIN));

  // what the landing does to the things around the lead: the mug rocks, the tea rings, the spoon rattles
  const react = (t) => {
    beam?.update(t);
    mug.rotation.z = 0.040 * ring(t, 0.035, 6.0, 7.0); mug.position.y = 0.065 + 0.030 * Math.max(0, ring(t, 0.035, 4.0, 9.0));
    spoon.position.y = 0.045 + 0.075 * Math.abs(ring(t, 0.06, 3.6, 8.0)); spoon.rotation.y = -0.45 + 0.10 * ring(t, 0.06, 2.4, 5.0); spoon.rotation.z = 0.09 * ring(t, 0.06, 5.0, 8.0);
    const p = teaGeo.attributes.position, c = teaGeo.attributes.color, u = t - T.land - 0.07, amp = u > 0 ? Math.exp(-u * 2.6) * Math.min(1, u * 12) : 0;
    for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)), w = Math.sin(r * 52 - u * 26) * amp * (1 - (r / 0.345) ** 4);
      p.setY(i, 0.024 * w); const k = 1 + 1.6 * Math.max(0, w); c.setXYZ(i, k, k, k); }
    p.needsUpdate = c.needsUpdate = true; teaGeo.computeVertexNormals();
  };
  shadowed(g);
  if (beam) beam.traverse((m) => { m.castShadow = m.receiveShadow = false; });
  lemon.receiveShadow = false;   // a wrapped terminator, below; a shadow-map test would cut it straight again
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
