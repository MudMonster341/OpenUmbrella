// Sets and props: the open cab, the tug (same vehicle seen outside), the hung house, the hung town and hand props.
// Every part is buildX(THREE, opts) -> { group, set(pose), anchors }. set() is pure. Seeded randomness only; nothing is loaded.
// Units: lead head width = 1.0. Y up, characters face +Z. opts.env = environment map for reflections (optional).
//
// buildCab / buildTug   origin = bench top, centre. The lead rests at (-0.55, 0, 0) (frame left), the suit on its booster
//   at (0.91, 0.46, 0) (frame right). Both sides are open low sills; the back is open above y 0.66 (0.42 between the seats).
//   set({ belt: 0 closed..1 open, lever: -0.35 rest..0.55 thrown, harpoon: true (spear loaded), lamps: 0..1, beacon: 0..1 })
//   beacon = a warm point that never shrinks below a few pixels, for long views down on the cab.
//   anchors: seatLead, seatSuit, dash, cakeSpot (cake origin when on the dash), lever, leverKnob (moves), sideOpening (-X),
//            suitExit (+X), rearOpening, safe (home, behind), safeAtSide, harpoon (muzzle), bannerHook (banner origin),
//            buckle, window (porthole), suitLamp (put a soft light here: it shines through the suit's glass)
// buildHouse({ variant: 0..5, chain, loved })  (loved: painted heart and sewn patch, default true for variant 0 only)  origin = centre of the body; the chain eye is at y 1.8. set({ light: 0..1, glass: bool })
//   anchors: window (base point for a small figure inside, at scale about 2.6), glass, chainTop
// buildTown({ count, seed, clear })  set({ t, swing: amplitude | Float32Array of angles | (i, info) => angle, moon: bool })
//   houses[i] = { pos, variant, scale, length }; anchors: moon
// buildProps({ banner: [line1, line2] })  -> { group, safe, cake, banner, buckle, harpoon, line } each { group, set }
//   safe  (origin centre, 0.48 cube)  set({ door: 0..1, coins: 0..1, roll: distance of one rolling coin, dent: 0..1 })
//   cake  (origin centre of sponge, plate underside at y -0.1)  set({ flame: 0..1.5, bend, t, smoke: 0..1 })
//   banner (origin centre, 1.86 x 0.6)  set({ rip: 0..1, sway })
//   buckle set({ open: 0..1 })   harpoon (tip at origin, points +Z)   line set({ from, to, prog, sag, loop, width })

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ------------------------------------------------------------------ materials
const NOISE = `
float sH(vec3 p){ p = fract(p*0.3183099 + vec3(0.11,0.27,0.43)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float sN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(sH(i),sH(i+vec3(1,0,0)),f.x), mix(sH(i+vec3(0,1,0)),sH(i+vec3(1,1,0)),f.x), f.y),
             mix(mix(sH(i+vec3(0,0,1)),sH(i+vec3(1,0,1)),f.x), mix(sH(i+vec3(0,1,1)),sH(i+vec3(1,1,1)),f.x), f.y), f.z); }`;

function makeKit(THREE, opts) {
  const env = opts.env ?? null, col = (h) => new THREE.Color(h), cache = new Map();
  // Painted enamel: mottled glaze, chips where the geometry says "edge" (attribute aEdge), fine scratches, grime in blotches.
  function enamel(h, o = {}) {
    const { rough = 0.38, chips = 1, grime = 1, scale = 1, coat = 0.45, scratch = 1, under = '#3a3034' } = o;
    const key = [h, rough, chips, grime, scale, coat, scratch, under].join();
    if (cache.has(key)) return cache.get(key);
    const m = new THREE.MeshPhysicalMaterial({ color: col(h), roughness: rough, clearcoat: coat, clearcoatRoughness: 0.24, envMap: env, envMapIntensity: 0.42 });
    const u = { uChips: { value: chips }, uGrime: { value: grime }, uScale: { value: scale }, uScr: { value: scratch }, uUnder: { value: col(under) } };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aEdge; varying vec3 vO; varying float vE;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vE = aEdge;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vO; varying float vE; uniform float uChips, uGrime, uScale, uScr; uniform vec3 uUnder; float sChip, sGr, sScr;${NOISE}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 p = vO*uScale; float big = sN(p*3.1 + 4.0), mid = sN(p*9.0), fine = sN(p*47.0);
          diffuseColor.rgb *= 0.88 + 0.20*sN(p*2.0) + 0.07*(sN(p*21.0)-0.5) + 0.05*(fine-0.5);
          float n = sN(p*13.0)*0.6 + sN(p*31.0)*0.3 + sN(p*83.0)*0.1;
          float thr = 0.93 - uChips*(vE*0.36*smoothstep(0.35,0.75,big) + 0.10*smoothstep(0.72,0.9,big));
          sChip = uChips > 0.0 ? smoothstep(thr, thr+0.015, n) : 0.0;
          float rim = uChips > 0.0 ? smoothstep(thr-0.035, thr, n)*(1.0-sChip) : 0.0;
          sGr = uGrime*smoothstep(0.52, 0.85, big*0.65 + mid*0.35);
          diffuseColor.rgb *= 1.0 - 0.34*sGr;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62,0.58,0.52), rim*0.45);
          diffuseColor.rgb = mix(diffuseColor.rgb, uUnder*(0.7+0.6*fine), sChip);
          vec3 q = p; q.xy = mat2(0.8,0.6,-0.6,0.8)*q.xy;
          if (sN(p*2.3 + 9.0) > 0.5) q.xy = mat2(0.2,-0.98,0.98,0.2)*q.xy;
          sScr = uScr*smoothstep(0.82, 0.88, sN(vec3(q.x*7.0, q.y*80.0, q.z*7.0)))*smoothstep(0.66,0.82,mid);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*1.5 + 0.03, sScr*0.4); }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (sN(vO*uScale*6.0)-0.5)*0.28 + sGr*0.3 + sChip*0.3 + sScr*0.2, 0.06, 1.0);`)
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n material.clearcoat *= (1.0 - sChip)*(1.0 - 0.6*sGr);\n#endif');
    };
    m.customProgramCacheKey = () => 'setEnamel';
    cache.set(key, m); return m;
  }
  const M = {
    bone: enamel('#D9D4C7', { rough: 0.45 }), boneDk: enamel('#B4AE9E', { rough: 0.45 }), inner: enamel('#4F7A7C', { rough: 0.46 }),
    innerDk: enamel('#2C4A52', { rough: 0.5 }), pad: enamel('#7A3E48', { rough: 0.58, coat: 0.2, chips: 0.35, under: '#b9a58f' }),
    pad2: enamel('#8C5058', { rough: 0.6, coat: 0.2, chips: 0.35, under: '#b9a58f' }), brick: enamel('#9A4136', { rough: 0.4 }),
    wood: enamel('#7D5F55', { rough: 0.68, coat: 0.05, chips: 0.6, under: '#c2a892' }), woodDk: enamel('#59434A', { rough: 0.7, coat: 0.05, chips: 0.4, under: '#a48a7c' }),
    pewter: new THREE.MeshPhysicalMaterial({ color: col('#8C9299'), metalness: 0.85, roughness: 0.38, envMap: env, envMapIntensity: 0.8 }),
    nickel: new THREE.MeshPhysicalMaterial({ color: col('#C8CDD6'), metalness: 0.95, roughness: 0.24, envMap: env, envMapIntensity: 1.0 }),
    iron: enamel('#3A3A45', { rough: 0.5, chips: 0.7, under: '#8a8f98' }),
    rubber: new THREE.MeshPhysicalMaterial({ color: col('#26242C'), roughness: 0.62, envMap: env, envMapIntensity: 0.25 }),
    strap: enamel('#2E3448', { rough: 0.62, coat: 0.05, chips: 0.3, under: '#8d8a86', scale: 3 }),
    rope: enamel('#B9B2A6', { rough: 0.85, coat: 0, chips: 0, scale: 6 }),
    china: enamel('#E9E4DA', { rough: 0.18, coat: 0.8, chips: 0.5, grime: 0.4 }),
    teal: enamel('#2E8C94', { rough: 0.3 }), sage: enamel('#7E9478', { rough: 0.45 }), plum: enamel('#6C4A68', { rough: 0.45 }),
    blue: enamel('#6E8FB0', { rough: 0.35 }), clean: enamel('#6E8FB0', { rough: 0.34, chips: 0, grime: 0.12, scratch: 0 }), ink: new THREE.MeshStandardMaterial({ color: col('#1b1620'), roughness: 0.6 }),
    paper: new THREE.MeshStandardMaterial({ color: col('#d8d0c2'), roughness: 0.9 }),
    glass: new THREE.MeshPhysicalMaterial({ color: col('#9fb8d0'), roughness: 0.04, transparent: true, opacity: 0.16, depthWrite: false, envMap: env, envMapIntensity: 1.6 }),
  };
  const glow = (h, k = 1) => new THREE.MeshBasicMaterial({ color: col(h).multiplyScalar(k) });

  // ---------------------------------------------------------------- geometry
  const withEdge = (g, fn) => { const n = g.attributes.normal, p = g.attributes.position, a = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) a[i] = typeof fn === 'number' ? fn : fn(n.getX(i), n.getY(i), n.getZ(i), i);
    g.setAttribute('aEdge', new THREE.BufferAttribute(a, 1)); return g; };
  // rounded box with real bevels; aEdge is 1 in the middle of a bevel, 0 on the flats. warp > 0 makes it a little hand-made.
  function rboxG(w, h, d, r = 0.04, warp = 0, seed = 1) {
    r = Math.min(r, Math.min(w, h, d) * 0.49); const half = [w / 2, h / 2, d / 2], K = 4;
    const line = (hf) => { const o = [], inner = hf - r, mid = Math.max(1, Math.min(14, Math.ceil(inner / 0.12)));
      for (let i = 0; i < K; i++) o.push(-hf + r * i / K); for (let i = 0; i <= mid; i++) o.push(-inner + 2 * inner * i / mid); for (let i = 1; i <= K; i++) o.push(inner + r * i / K); return o; };
    const P = [], N = [], E = [], I = [];
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
      const b = (a + 1) % 3, c = (a + 2) % 3, U = line(half[b]), V = line(half[c]), base = P.length / 3;
      for (const v of V) for (const u of U) {
        const p = [0, 0, 0]; p[a] = s * half[a]; p[b] = u; p[c] = v;
        const q = p.map((x, i) => clamp(x, -(half[i] - r), half[i] - r)), dv = p.map((x, i) => x - q[i]), l = Math.hypot(...dv) || 1, nn = dv.map((x) => x / l);
        const o = q.map((x, i) => x + nn[i] * r);
        if (warp) { o[0] += warp * Math.sin(o[1] * 5.3 + seed) * Math.sin(o[2] * 4.1 + seed * 2); o[1] += warp * Math.sin(o[0] * 4.7 + seed * 3); o[2] += warp * Math.sin(o[0] * 3.9 + o[1] * 2.9 + seed); }
        P.push(...o); N.push(...nn); E.push(clamp((1 - Math.max(...nn.map(Math.abs))) / 0.29));
      }
      const nu = U.length;
      for (let j = 0; j < V.length - 1; j++) for (let i = 0; i < nu - 1; i++) { const k = base + j * nu + i;
        if (s > 0) I.push(k, k + 1, k + nu + 1, k, k + nu + 1, k + nu); else I.push(k, k + nu + 1, k + 1, k, k + nu, k + nu + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('aEdge', new THREE.Float32BufferAttribute(E, 1)); g.setIndex(I); return g;
  }
  const mesh = (geo, mat, x = 0, y = 0, z = 0, parent) => { if (!geo.attributes.aEdge) withEdge(geo, 0.35); const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent?.add(o); return o; };
  const rbox = (parent, w, h, d, mat, x, y, z, r, warp, seed) => mesh(rboxG(w, h, d, r, warp, seed), mat, x, y, z, parent);
  const cyl = (parent, r0, r1, h, mat, x, y, z, n = 24) => {   // bevelled cylinder
    const b = Math.min(0.02, h * 0.3, r0 * 0.4, r1 * 0.4) || 0.002;
    const pts = [[0.0001, -h / 2], [r1 - b, -h / 2], [r1 - b * 0.3, -h / 2 + b * 0.3], [r1, -h / 2 + b], [r0, h / 2 - b], [r0 - b * 0.3, h / 2 - b * 0.3], [r0 - b, h / 2], [0.0001, h / 2]].map((q) => new THREE.Vector2(...q));
    const g = new THREE.LatheGeometry(pts, n); withEdge(g, (nx, ny) => (Math.abs(ny) > 0.25 && Math.abs(ny) < 0.92 ? 0.9 : 0.05)); return mesh(g, mat, x, y, z, parent); };
  const lathe = (parent, pts, mat, x, y, z, n = 40, edge = 0.25) => mesh(withEdge(new THREE.LatheGeometry(pts.map((q) => new THREE.Vector2(...q)), n), edge), mat, x, y, z, parent);
  const tube = (parent, pts, r, mat, { n = 40, seg = 10, edge = 0.55, closed = false, caps = true } = {}) => {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed, 'centripetal');
    const o = mesh(withEdge(new THREE.TubeGeometry(c, n, r, seg, closed), edge), mat, 0, 0, 0, parent);
    if (caps && !closed) for (const p of [pts[0], pts[pts.length - 1]]) mesh(new THREE.SphereGeometry(r, seg, 6), mat, p[0], p[1], p[2], parent);
    return o; };
  const ball = (parent, r, mat, x, y, z, sx = 1, sy = 1, sz = 1, n = 20) => { const o = mesh(new THREE.SphereGeometry(r, n, Math.ceil(n * 0.7)), mat, x, y, z, parent); o.scale.set(sx, sy, sz); return o; };
  const torus = (parent, R, r, mat, x, y, z, rx = 0, ry = 0, rz = 0, n = 32) => { const o = mesh(new THREE.TorusGeometry(R, r, 10, n), mat, x, y, z, parent); o.rotation.set(rx, ry, rz); return o; };
  const anchor = (parent, name, x, y, z) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); parent.add(o); return o; };
  const blobMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { k: { value: 0.72 } },
    vertexShader: 'varying vec2 v; void main(){ v = uv*2.0-1.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'varying vec2 v; uniform float k; void main(){ float a = pow(max(0.0, 1.0-length(v)), 1.35); gl_FragColor = vec4(0.014,0.006,0.018, a*k); }' });
  // soft contact shadow lying on a surface (or standing against a wall with wall = true)
  const contact = (parent, w, d, x, y, z, wall = false) => { const g = new THREE.PlaneGeometry(w, d); if (!wall) g.rotateX(-Math.PI / 2);
    const o = new THREE.Mesh(g, blobMat); o.position.set(x, y + (wall ? 0 : 0.004), z + (wall ? 0.004 : 0)); o.renderOrder = 1; parent.add(o); return o; };
  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  // a chain of oval links between two points
  const linkGeo = (k = 1) => { const g = new THREE.TorusGeometry(0.07 * k, 0.022 * k, 8, 16); g.scale(1.55, 1, 1); g.rotateZ(Math.PI / 2); return withEdge(g, 0.7); };
  const chain = (parent, a, b, k, mat) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), n = Math.max(2, Math.round(A.distanceTo(B) / (0.155 * k))), g = linkGeo(k), up = new THREE.Vector3(0, 1, 0);
    const dir = B.clone().sub(A).normalize();
    for (let i = 0; i < n; i++) { const o = mesh(g, mat, 0, 0, 0, parent); o.position.lerpVectors(A, B, (i + 0.5) / n); o.quaternion.setFromUnitVectors(up, dir); o.rotateY(i % 2 ? Math.PI / 2 : 0.12); } };
  return { THREE, env, col, enamel, M, glow, withEdge, rboxG, rbox, mesh, cyl, lathe, tube, ball, torus, anchor, contact, canvasTex, chain };
}

// ------------------------------------------------------------------ small household things
function rivets(K, parent, pts, r = 0.014, mat = K.M.pewter) { const g = K.withEdge(new K.THREE.SphereGeometry(r, 10, 6, 0, TAU, 0, Math.PI / 2), 0.2);
  for (const [x, y, z, rx = Math.PI / 2, rz = 0] of pts) { const o = K.mesh(g, mat, x, y, z, parent); o.rotation.set(rx, 0, rz); } }
function mug(K, parent, x, y, z, mat, ry = 0, s = 1) { const g = new K.THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; g.scale.setScalar(s); parent.add(g);
  K.lathe(g, [[0.001, 0], [0.058, 0], [0.066, 0.012], [0.068, 0.13], [0.062, 0.137], [0.055, 0.13], [0.052, 0.02], [0.001, 0.018]], mat, 0, 0, 0, 32, 0.45);
  K.torus(g, 0.038, 0.011, mat, 0.074, 0.07, 0); return g; }
function coil(K, parent, x, y, z, R, turns, mat) { const g = new K.THREE.Group(); g.position.set(x, y, z); parent.add(g); const r = rng(7);
  for (let i = 0; i < turns; i++) { const t = K.torus(g, R * (0.88 + r() * 0.22), 0.016, mat, (r() - 0.5) * 0.03, (r() - 0.5) * 0.04, i * 0.013); t.rotation.set((r() - 0.5) * 0.18, (r() - 0.5) * 0.2, r()); t.scale.y = 1.12; }
  K.tube(g, [[R * 0.7, -R * 0.6, 0.05], [R * 0.75, -R * 1.5, 0.07], [R * 0.5, -R * 2.1, 0.05]], 0.016, mat); return g; }
// a little picture: painted on a canvas (no amber here)
function drawing(K, parent, w, h, x, y, z, seed, kind) {
  const t = K.canvasTex(256, 256, (g) => { const R = rng(seed);
    g.fillStyle = kind === 'photo' ? '#39435c' : '#ded6c6'; g.fillRect(0, 0, 256, 256);
    const blob = (cx, cy, rx, ry, c) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i <= 24; i++) { const a = i / 24 * TAU, k = 1 + (R() - 0.5) * 0.09; g.lineTo(cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k); } g.fill(); };
    if (kind === 'photo') { blob(92, 150, 62, 44, '#8f4a40'); blob(92, 150, 62, 17, '#1f4b45'); blob(180, 178, 34, 26, '#8fb4d2'); blob(180, 178, 34, 10, '#12202a'); g.fillStyle = '#e9e5da'; for (const [a, b, r] of [[72, 148, 9], [112, 148, 9]]) { g.beginPath(); g.arc(a, b, r, 0, Math.PI); g.fill(); } }
    else { g.lineCap = 'round'; const line = (pts, c, lw) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); pts.forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](a + (R() - 0.5) * 6, b + (R() - 0.5) * 6)); g.stroke(); };
      line([[40, 170], [216, 168], [185, 210], [70, 212], [40, 170]], '#5b6f92', 9); line([[128, 168], [128, 60]], '#5b6f92', 7); line([[128, 62], [186, 92], [130, 112]], '#9a4136', 8);
      blob(84, 140, 24, 20, '#9a4136'); blob(176, 148, 16, 14, '#6e9fc4'); for (let i = 0; i < 7; i++) line([[20 + R() * 210, 20 + R() * 40], [24 + R() * 210, 24 + R() * 40]], '#5b6f92', 6); } });
  const g = new K.THREE.Group(); g.position.set(x, y, z); g.rotation.z = (rng(seed + 1)() - 0.5) * 0.3; parent.add(g);
  K.rbox(g, w * 1.14, h * 1.16, 0.02, kind === 'photo' ? K.M.woodDk : K.M.paper, 0, 0, 0, 0.008);
  K.mesh(new K.THREE.PlaneGeometry(w, h), new K.THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), 0, 0, 0.012, g);
  if (kind !== 'photo') K.ball(g, 0.016, K.M.brick, 0, h * 0.52, 0.02);
  return g;
}

// ------------------------------------------------------------------ the vehicle (inside and out are one model)
function vehicle(K, opts = {}) {
  const { THREE, M, rbox, cyl, tube, ball, torus, anchor, contact, mesh, withEdge } = K, R = rng(31);
  const group = new THREE.Group(), anchors = {}, A = (n, x, y, z, p = group) => (anchors[n] = anchor(p, n, x, y, z));
  const palette = opts.palette, dashDrop = opts.dashDrop ?? 0.24;
  const FLOOR = -0.35, BACK = -0.86, FRONT = 0.98, XL = -1.45, XR = 1.45;

  // ---- floor: separate boards, uneven
  for (let z = BACK + 0.12, i = 0; z < FRONT - 0.1; i++) { const w = 0.17 + R() * 0.09; rbox(group, 2.82, 0.07, w - 0.012, i % 3 === 1 ? M.wood : M.woodDk, (R() - 0.5) * 0.03, FLOOR - 0.035 - R() * 0.008, z + w / 2, 0.014, 0.003, i); z += w; }

  // ---- bench: a box seat with quilted cushions of unequal width; top at y = 0
  rbox(group, 2.66, 0.22, 0.88, M.inner, 0.04, -0.22, -0.2, 0.035);
  for (const [x, w] of [[-1.05, 0.46], [-0.43, 0.76], [0.36, 0.78], [1.06, 0.58]]) {
    rbox(group, w - 0.014, 0.11, 0.94, x === 0.36 ? M.pad2 : M.pad, x, -0.055, -0.19, 0.05, 0.004, x * 9);
    tube(group, [[x - w / 2 + 0.05, -0.012, 0.264], [x, -0.008, 0.276], [x + w / 2 - 0.05, -0.012, 0.264]], 0.012, M.strap);
    for (const u of [-0.22, 0.2]) ball(group, 0.018, M.strap, x + u * w, -0.002, -0.2 + u * 0.3, 1, 0.45, 1);
  }
  // long use: the left-hand edge of the bench is rubbed down to the primer
  { const t = K.canvasTex(512, 128, (g) => { const Q = rng(55); for (let i = 0; i < 520; i++) { const u = 256 + (Q() - 0.5) * (Q() + 0.2) * 420, w = 64 + (Q() - 0.5) * Q() * 100; g.fillStyle = Q() < 0.7 ? `rgba(196,172,160,${0.12 + Q() * 0.45})` : `rgba(40,22,30,${0.2 + Q() * 0.4})`; g.beginPath(); g.ellipse(u, w, 2 + Q() * 16, 1 + Q() * 5, (Q() - 0.5) * 0.5, 0, 7); g.fill(); } });
    const d = mesh(new THREE.PlaneGeometry(0.66, 0.16), new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.85 }), -0.55, 0.0035, 0.19, group); d.rotation.x = -Math.PI / 2; d.castShadow = false; }
  // a stitched patch on the lead's place, and lids with rings under the bench
  { const g = new THREE.Group(); g.position.set(-0.92, 0.004, 0.02); g.rotation.y = 0.3; group.add(g); rbox(g, 0.2, 0.012, 0.16, M.sage, 0, -0.002, 0, 0.005);
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; const s = rbox(g, 0.028, 0.006, 0.006, M.rope, Math.cos(a) * 0.102, 0.004, Math.sin(a) * 0.082, 0.002); s.rotation.y = -a; } }
  for (const x of [-0.7, 0.5]) { rbox(group, 0.82, 0.17, 0.03, M.innerDk, x, -0.225, 0.252, 0.012); torus(group, 0.035, 0.009, M.pewter, x + (x < 0 ? 0.25 : -0.3), -0.22, 0.275); }

  // ---- the booster: a crate made into a child's seat, top cushion at 0.46
  { const g = new THREE.Group(); g.position.set(0.91, 0, -0.06); group.add(g);
    for (const y of [0.06, 0.18, 0.30]) { rbox(g, 0.60, 0.108, 0.05, y === 0.18 ? M.wood : M.woodDk, 0, y, 0.215, 0.014, 0.003, y * 30); rbox(g, 0.60, 0.108, 0.05, M.woodDk, 0, y, -0.215, 0.014); for (const s of [-1, 1]) rbox(g, 0.05, 0.108, 0.40, M.wood, s * 0.275, y, 0, 0.014); }
    for (const s of [-1, 1]) { rbox(g, 0.06, 0.37, 0.06, M.woodDk, s * 0.285, 0.185, 0.228, 0.012); rivets(K, g, [0.06, 0.18, 0.30].map((y) => [s * 0.285, y, 0.262])); }
    rbox(g, 0.64, 0.10, 0.52, M.clean, 0, 0.41, 0, 0.048, 0.004, 4);
    tube(g, [[-0.29, 0.447, 0.242], [0, 0.45, 0.256], [0.29, 0.447, 0.242]], 0.011, M.china);
    contact(group, 0.95, 0.75, 0.91, 0.0, -0.06);
    // a low back rail, so that the glass of whoever sits here has only the night and a lamp behind it
    const br = new THREE.Group(); br.position.set(0, 0.46, -0.27); br.rotation.set(-0.08, 0, 0.02); g.add(br);
    rbox(br, 0.52, 0.22, 0.07, M.clean, 0, 0.13, 0, 0.033);
    const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + Math.PI / 2, r = i % 2 ? 0.028 : 0.062; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    mesh(new THREE.ShapeGeometry(star), M.china, 0.19, 0.13, 0.037, br).rotation.z = 0.2;
  }
  // belts: two straps from the back corners round to a buckle in front of the suit
  const straps = [-1, 1].map((s) => { const p = new THREE.Group(); p.position.set(0.91 + s * 0.29, 0.605, -0.20); group.add(p);
    const pts = [[0, 0, 0], [0, 0, 0.17], [-s * 0.07, -0.004, 0.34], [-s * 0.19, -0.008, 0.435], [-s * 0.255, -0.01, 0.45]];
    const c = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)));
    const g = withEdge(new THREE.TubeGeometry(c, 40, 0.028, 8, false), 0.5);
    { const pos = g.attributes.position; for (let i = 0; i < pos.count; i++) { const at = c.getPointAt(Math.floor(i / 9) / 40); pos.setXYZ(i, at.x + (pos.getX(i) - at.x) * 0.35, at.y + (pos.getY(i) - at.y) * 1.3, at.z + (pos.getZ(i) - at.z) * 0.35); } g.computeVertexNormals(); }
    mesh(g, M.strap, 0, 0, 0, p); ball(p, 0.036, M.pewter, 0, 0, 0); return { s, p, end: pts[4] }; });
  const clasp = [-1, 1].map((s) => { const g = new THREE.Group(); group.add(g); rbox(g, 0.075, 0.095, 0.036, M.nickel, s * 0.012, 0, 0, 0.012);
    rivets(K, g, [[s * 0.024, 0.022, 0.02], [s * 0.024, -0.022, 0.02]], 0.01);
    if (s < 0) rbox(g, 0.05, 0.024, 0.018, M.nickel, 0.052, 0, 0, 0.008); else rbox(g, 0.03, 0.05, 0.03, M.iron, -0.02, 0, 0.012, 0.008); return g; });
  A('buckle', 0.91, 0.595, 0.255); A('seatSuit', 0.91, 0.46, 0); A('seatLead', -0.55, 0, 0);
  for (let i = 0; i < 26; i++) ball(group, 0.006 + R() * 0.007, M.paper, -0.2 + R() * 0.45, 0.004, -0.05 + R() * 0.3, 1.4, 0.5, 1);

  // ---- back wall: low, panelled, dipping lower between the two seats; everything above is open sky
  for (const [x0, x1, top, m] of [[-1.38, -0.99, 0.62, M.inner], [-0.99, -0.47, 0.625, M.inner], [-0.47, -0.22, 0.53, M.sage], [-0.22, 0.16, 0.35, M.inner], [0.16, 0.56, 0.35, M.inner], [0.56, 0.75, 0.53, M.boneDk], [0.75, 1.12, 0.615, M.inner], [1.12, 1.38, 0.62, M.inner]]) {
    const w = x1 - x0, h = top + FLOOR * -1;
    rbox(group, w - 0.012, h, 0.09, m, x0 + w / 2, FLOOR + h / 2, BACK, 0.022, 0.002, x0 * 7);
    rivets(K, group, [[x0 + 0.05, top - 0.08, BACK + 0.047], [x1 - 0.06, top - 0.08, BACK + 0.047], [x0 + 0.05, -0.02, BACK + 0.047], [x1 - 0.06, -0.02, BACK + 0.047]]); }
  tube(group, [[-1.38, 0.615, BACK + 0.02], [-0.75, 0.62, BACK + 0.028], [-0.45, 0.57, BACK + 0.028], [-0.18, 0.37, BACK + 0.028], [0.17, 0.365, BACK + 0.028], [0.52, 0.37, BACK + 0.028], [0.80, 0.56, BACK + 0.028], [1.05, 0.618, BACK + 0.028], [1.38, 0.615, BACK + 0.02]], 0.045, M.boneDk, { n: 90 });
  // two portholes in the back wall, lit cream
  for (const x of [-0.84, 1.02]) { torus(group, 0.13, 0.032, M.pewter, x, 0.29, BACK - 0.05); torus(group, 0.13, 0.028, M.pewter, x, 0.29, BACK + 0.05);
    for (const s of [-1, 1]) { const d = mesh(new THREE.CircleGeometry(0.125, 32), K.glow('#FFE9DC', s < 0 ? 1.15 : 0.2), x, 0.29, BACK + s * 0.052, group); if (s < 0) d.rotation.y = Math.PI; d.castShadow = false; }
    rbox(group, 0.26, 0.018, 0.012, M.iron, x, 0.29, BACK - 0.065, 0.004); rbox(group, 0.018, 0.26, 0.012, M.iron, x, 0.29, BACK - 0.065, 0.004);
    rivets(K, group, [0, 1, 2, 3, 4, 5].map((i) => [x + Math.cos(i * 1.05) * 0.17, 0.29 + Math.sin(i * 1.05) * 0.17, BACK + 0.05])); }
  A('window', -0.84, 0.29, BACK - 0.06);
  A('rearOpening', 0.1, 1.5, BACK);
  // small shelf in the dip between the seats, with the things kept close (all below the sill line)
  rbox(group, 0.52, 0.032, 0.15, M.wood, 0.14, 0.10, BACK + 0.12, 0.012);
  for (const x of [-0.07, 0.35]) tube(group, [[x, 0.085, BACK + 0.17], [x, 0.0, BACK + 0.07], [x, -0.02, BACK + 0.05]], 0.012, M.iron);
  drawing(K, group, 0.14, 0.12, 0.27, 0.19, BACK + 0.11, 4, 'photo').rotation.x = -0.1;
  { const g = new THREE.Group(); g.position.set(0.01, 0.115, BACK + 0.13); group.add(g); cyl(g, 0.048, 0.044, 0.09, M.boneDk, 0, 0.045, 0); torus(g, 0.048, 0.006, M.pewter, 0, 0.085, 0, Math.PI / 2);
    for (let i = 0; i < 7; i++) { const a = i * 2.4, h = 0.10 + R() * 0.06; tube(g, [[0, 0.07, 0], [Math.cos(a) * 0.028, h - 0.02, Math.sin(a) * 0.02], [Math.cos(a) * 0.065, h + R() * 0.025, Math.sin(a) * 0.04]], 0.006, M.sage); ball(g, 0.02, M.sage, Math.cos(a) * 0.07, h + 0.012, Math.sin(a) * 0.04, 1.3, 0.35, 0.8, 10); } }
  rbox(group, 0.54, 0.42, 0.46, M.woodDk, -1.19, 0.21, -0.24, 0.025); for (const u of [-0.22, 0.22]) rivets(K, group, [[-1.19 + u, 0.34, -0.004], [-1.19 + u, 0.08, -0.004]], 0.022); rbox(group, 0.56, 0.05, 0.48, M.pewter, -1.19, 0.43, -0.24, 0.015);
  A('safe', -1.19, 0.695, -0.22); A('safeAtSide', -1.24, 0.695, 0.1); contact(group, 0.62, 0.55, -1.19, 0.455, -0.22);

  // ---- corner posts and the big handle arching over the cab (what the banner hangs from)
  for (const x of [-1.42, 1.42]) { rbox(group, 0.13, 2.92, 0.13, M.bone, x, 1.11, BACK, 0.045, 0.004, x);
    for (const y of [0.72, 2.28]) rbox(group, 0.155, 0.07, 0.155, M.pewter, x, y, BACK, 0.018);
    rivets(K, group, [0.9, 1.5, 2.1, 2.44].map((y) => [x + 0.035, y, BACK + 0.068])); }
  tube(group, [[-1.42, 2.45, BACK], [-1.31, 2.86, BACK + 0.04], [-0.68, 3.09, BACK + 0.12], [0.02, 3.15, BACK + 0.15], [0.80, 3.07, BACK + 0.12], [1.31, 2.86, BACK + 0.04], [1.42, 2.45, BACK]], 0.066, M.bone, { n: 80, seg: 14 });
  tube(group, [[-1.41, 2.30, BACK + 0.02], [0, 2.62, BACK + 0.09], [1.41, 2.34, BACK + 0.02]], 0.016, M.iron);
  A('bannerHook', 0, 2.14, -0.55);
  const lamps = [];
  { const run = [[-1.42, 2.58], [-0.96, 2.40], [-0.42, 2.66], [0.24, 2.50], [0.78, 2.72], [1.42, 2.46]].map(([x, y]) => [x, y, BACK + 0.14]);
    tube(group, run, 0.006, M.rubber, { n: 60, seg: 5 });
    const c = new THREE.CatmullRomCurve3(run.map((q) => new THREE.Vector3(...q)), false, 'centripetal'), lm = K.glow('#FFE9DC', 1.7);
    for (const u of [0.07, 0.19, 0.28, 0.43, 0.55, 0.69, 0.76, 0.91]) { const p = c.getPointAt(u); cyl(group, 0.016, 0.018, 0.035, M.iron, p.x, p.y - 0.02, p.z, 10); const b = ball(group, 0.027, lm, p.x, p.y - 0.058, p.z, 1, 1.25, 1, 12); b.castShadow = false; lamps.push(b); } }
  // the lantern on a bracket from the right post: it hangs behind the right-hand seat
  { const x = 1.17, y = 1.86, z = -0.66, dy = y - 1.13;
    tube(group, [[1.38, 2.22, BACK + 0.05], [1.26, 2.27, BACK + 0.14], [x, 2.19, z], [x, 2.06, z]], 0.016, M.iron, { seg: 8 });
    const lg = new THREE.Group(); lg.position.y = dy; group.add(lg);
    torus(lg, 0.03, 0.008, M.iron, x, 1.30, z);
    cyl(lg, 0.035, 0.085, 0.07, M.teal, x, 1.245, z); cyl(lg, 0.09, 0.07, 0.045, M.teal, x, 1.02, z);
    const core = mesh(new THREE.SphereGeometry(0.07, 20, 14), K.glow('#FFE9DC', 2.3), x, 1.13, z, lg); core.scale.y = 1.25; core.castShadow = false; lamps.push(core);
    for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.6; tube(lg, [[x + Math.cos(a) * 0.055, 1.215, z + Math.sin(a) * 0.055], [x + Math.cos(a) * 0.095, 1.13, z + Math.sin(a) * 0.095], [x + Math.cos(a) * 0.065, 1.035, z + Math.sin(a) * 0.065]], 0.007, M.iron, { n: 14, seg: 6 }); }
    A('suitLamp', 0.95, 1.2, -0.62);
    // its soft pool behind the right-hand seat
    const hm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 v; void main(){ v = uv*2.0-1.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec2 v; void main(){ float a = pow(max(0.0, 1.0-length(v)), 2.0); gl_FragColor = vec4(vec3(0.62, 0.46, 0.36)*a*0.85, 1.0); }' });
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), hm); halo.position.set(0.95, 1.02, BACK - 0.02); group.add(halo); lamps.push(halo); }

  // ---- left post: the working things. rope, a wrench
  const hook = (x, y, z) => { tube(group, [[x, y + 0.05, z - 0.03], [x, y + 0.045, z + 0.06], [x, y - 0.02, z + 0.09], [x, y + 0.02, z + 0.13]], 0.011, M.iron, { seg: 8 }); rbox(group, 0.06, 0.09, 0.02, M.iron, x, y + 0.04, z - 0.02, 0.006); };
  hook(-1.39, 1.72, BACK + 0.08); contact(group, 0.4, 0.55, -1.36, 1.45, BACK + 0.066, true);
  coil(K, group, -1.33, 1.50, BACK + 0.13, 0.15, 6, M.rope);
  hook(-1.42, 1.02, BACK + 0.08);
  { const g = new THREE.Group(); g.position.set(-1.38, 0.82, BACK + 0.19); g.rotation.z = 0.1; group.add(g);
    rbox(g, 0.045, 0.34, 0.022, M.pewter, 0, 0.0, 0, 0.01); torus(g, 0.045, 0.017, M.pewter, 0, 0.19, 0); torus(g, 0.033, 0.014, M.pewter, 0, -0.18, 0); }
  // ---- right post: home. a spare hat, a mug, height pencil marks that stop
  hook(-1.40, 2.30, BACK + 0.08);
  { const g = new THREE.Group(); g.position.set(-1.34, 2.12, BACK + 0.17); g.rotation.z = 0.42; group.add(g);
    for (let i = 0; i < 5; i++) cyl(g, 0.098 - (i + 1) * 0.0185, 0.098 - i * 0.0185, 0.052, i % 2 ? M.teal : M.china, 0, i * 0.052 - 0.09, 0, 24); ball(g, 0.026, M.brick, 0, 0.175, 0); }
  hook(1.42, 0.86, BACK + 0.08); mug(K, group, 1.37, 0.68, BACK + 0.19, M.china, Math.PI, 1.0).rotation.z = 0.35;
  // small scratched height marks on the door frame
  { const hs = [0, 0.07, 0.15, 0.2, 0.27, 0.31];
    hs.forEach((h, i) => { const s = rbox(group, i % 2 ? 0.055 : 0.08, 0.009, 0.004, M.ink, 1.262 + (i % 3) * 0.004, 1.12 + h, BACK + 0.0665, 0.0015); s.position.x += 0.14; s.rotation.z = [0.09, -0.12, 0.05, 0.13, -0.07, 0.02][i]; });
    [[1.232, 1.19, 0.5], [1.296, 1.33, -0.8]].forEach(([x, y, a]) => { rbox(group, 0.022, 0.005, 0.003, M.ink, x + 0.14, y, BACK + 0.0662, 0.0012).rotation.z = a; }); }
  drawing(K, group, 0.15, 0.15, 0.45, 0.22, BACK + 0.075, 12, 'crayon');
  // stovepipe, outside the left post
  tube(group, [[-1.49, 0.1, BACK - 0.1], [-1.56, 0.9, BACK - 0.1], [-1.56, 1.9, BACK - 0.1], [-1.66, 2.1, BACK - 0.1]], 0.07, M.iron, { seg: 14 });
  cyl(group, 0.11, 0.085, 0.09, M.pewter, -1.68, 2.15, BACK - 0.1).rotation.z = 0.5;

  // ---- both sides are open: low worn sills where things go overboard, chains unhooked
  for (const [x, s] of [[XL + 0.02, -1], [XR - 0.02, 1]]) {
    rbox(group, 0.13, 0.36, 1.45, M.boneDk, x, -0.21, -0.12, 0.05, 0.008, 9 + s);
    for (let i = 0; i < 9; i++) { const q = rbox(group, 0.135, 0.007, 0.012 + R() * 0.02, M.pewter, x, -0.032, -0.55 + R() * 0.85, 0.002); q.rotation.y = (R() - 0.5) * 0.5; }
    K.chain(group, [x, 0.02, 0.55], [x + s * 0.05, -0.55 + s * 0.08, 0.62], 0.55, M.iron); ball(group, 0.04, M.iron, x, 0.04, 0.55); }
  A('sideOpening', XL, 0.3, 0.0); A('suitExit', XR, 0.3, 0.0);
  // a blanket roll at the back of the right sill
  { const g = new THREE.Group(); g.position.set(1.23, 0.13, -0.52); g.rotation.x = Math.PI / 2; group.add(g); cyl(g, 0.125, 0.125, 0.40, M.plum, 0, 0, 0); for (const s of [-0.12, 0.11]) torus(g, 0.128, 0.014, M.strap, 0, s, 0, Math.PI / 2); torus(g, 0.068, 0.012, M.boneDk, 0, 0.205, 0, Math.PI / 2); contact(group, 0.4, 0.62, 1.23, 0, -0.52); }

  const dashG = new THREE.Group(); dashG.name = 'dashFront'; dashG.position.y = -dashDrop; group.add(dashG); anchors.dashFront = dashG;
  // ---- dash: a counter across the front, drawers and dials, a ring where cakes and mugs have stood
  rbox(dashG, 2.80, 0.62, 0.30, M.inner, 0, -0.05, 0.775, 0.05, 0.003, 2);
  rbox(dashG, 2.86, 0.06, 0.36, M.bone, 0, 0.278, 0.775, 0.028);          // top: y = 0.308
  tube(dashG, [[-1.42, 0.335, 0.945], [-0.5, 0.332, 0.952], [0.6, 0.336, 0.95], [1.42, 0.333, 0.945]], 0.016, M.pewter);
  rbox(dashG, 0.46, 0.25, 0.04, M.boneDk, 0.44, 0.07, 0.933, 0.018); torus(dashG, 0.055, 0.012, M.nickel, 0.44, 0.1, 0.955); rivets(K, dashG, [[0.25, 0.165, 0.955], [0.63, 0.165, 0.955]]);
  rbox(dashG, 0.13, 0.05, 0.012, M.paper, 0.44, 0.015, 0.955, 0.004);
  const dial = (x, y, r, a) => { torus(dashG, r, r * 0.17, M.nickel, x, y, 0.937); const t = K.canvasTex(128, 128, (g) => { g.fillStyle = '#e6e2d8'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#3a3440'; g.lineWidth = 5; for (let i = 0; i < 9; i++) { const q = Math.PI * (0.75 + i * 0.1875); g.beginPath(); g.moveTo(64 + Math.cos(q) * 40, 64 + Math.sin(q) * 40); g.lineTo(64 + Math.cos(q) * 54, 64 + Math.sin(q) * 54); g.stroke(); } g.strokeStyle = '#9a4136'; g.lineWidth = 9; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); g.stroke(); g.fillStyle = '#3a3440'; g.beginPath(); g.arc(64, 64, 8, 0, 7); g.fill(); });
    mesh(new THREE.CircleGeometry(r * 0.95, 32), new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.25, clearcoat: 0.8 }), x, y, 0.936, dashG); };
  dial(-0.1, 0.11, 0.095, 4.2); dial(-0.34, 0.06, 0.062, 5.4);
  for (const [x, y, m] of [[0.83, 0.15, M.brick], [0.96, 0.135, M.china], [1.09, 0.155, M.teal]]) { cyl(dashG, 0.032, 0.038, 0.05, m, x, y, 0.945, 16).rotation.x = Math.PI / 2; rbox(dashG, 0.01, 0.04, 0.01, M.ink, x, y + 0.012, 0.973, 0.002); }
  for (let i = 0; i < 5; i++) rbox(dashG, 0.2 - i % 2 * 0.02, 0.018, 0.015, M.iron, -0.64, 0.15 - i * 0.038, 0.928, 0.006);
  { const s = rbox(dashG, 0.2, 0.09, 0.008, M.sage, 0.98, -0.01, 0.93, 0.003); s.rotation.z = -0.18; rivets(K, dashG, [[0.9, 0.008, 0.936], [1.06, -0.028, 0.936]], 0.009); }
  // years of use on the face of the dash: runs, scuffs, a taped picture, a pipe with a valve
  { const t = K.canvasTex(2048, 448, (g, w, h) => { const R2 = rng(77);
      for (let i = 0; i < 70; i++) { const x = R2() * w, l = 30 + R2() * R2() * 260, gr = g.createLinearGradient(0, 0, 0, l); gr.addColorStop(0, `rgba(30,18,30,${0.10 + R2() * 0.30})`); gr.addColorStop(1, 'rgba(30,18,30,0)'); g.fillStyle = gr; g.fillRect(x, 0, 3 + R2() * R2() * 22, l); }
      for (let i = 0; i < 260; i++) { g.strokeStyle = R2() < 0.6 ? `rgba(225,232,228,${0.08 + R2() * 0.28})` : `rgba(25,15,25,${0.15 + R2() * 0.3})`; g.lineWidth = 1 + R2() * 2.5; const x = R2() < 0.4 ? 120 + R2() * 500 : R2() * w, y = 60 + R2() * 380; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R2() - 0.3) * 80, y + (R2() - 0.5) * 22); g.stroke(); }
      const gr = g.createLinearGradient(0, h - 190, 0, h); gr.addColorStop(0, 'rgba(24,12,24,0)'); gr.addColorStop(1, 'rgba(24,12,24,0.6)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
    const d = mesh(new THREE.PlaneGeometry(2.76, 0.56), new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.8 }), 0, -0.04, 0.9285, dashG); d.castShadow = false; }
  tube(dashG, [[-1.4, -0.135, 0.955], [-0.62, -0.14, 0.965], [-0.5, -0.11, 0.965], [-0.2, -0.105, 0.965], [0.1, -0.135, 0.965], [0.9, -0.14, 0.965], [1.4, -0.13, 0.955]], 0.026, M.pewter, { n: 80 });
  for (const x of [-0.98, -0.02, 0.74]) torus(dashG, 0.033, 0.012, M.iron, x, x > -0.5 && x < 0 ? -0.108 : -0.14, 0.965, 0, Math.PI / 2);
  { const x = 0.30, y = -0.137; torus(dashG, 0.062, 0.012, M.brick, x, y, 1.02); for (let i = 0; i < 3; i++) { const q = rbox(dashG, 0.12, 0.012, 0.012, M.brick, x, y, 1.02, 0.005); q.rotation.z = i * 1.05 + 0.2; } ball(dashG, 0.018, M.nickel, x, y, 1.03); }
  { const dr = drawing(K, dashG, 0.15, 0.13, 0.11, 0.085, 0.938, 21, 'crayon'); dr.rotation.z = 0.09; }
  for (const [x, y, m, r] of [[-0.49, 0.175, M.china, 0.033], [-0.43, 0.135, M.brick, 0.022], [0.76, 0.02, M.sage, 0.042]]) { cyl(dashG, r, r, 0.012, m, x, y, 0.932, 20).rotation.x = Math.PI / 2; torus(dashG, r * 0.62, r * 0.09, M.paper, x, y, 0.94); }
  // cake place: a small raised tray with a lip
  torus(dashG, 0.27, 0.012, M.pewter, -0.08, 0.312, 0.77, Math.PI / 2).scale.y = 0.66;
  A('dash', 0, 0.31, 0.77, dashG); A('cakeSpot', -0.08, 0.41, 0.77, dashG);
  torus(dashG, 0.085, 0.004, M.woodDk, 0.47, 0.309, 0.72, Math.PI / 2); torus(dashG, 0.078, 0.003, M.woodDk, 0.52, 0.309, 0.76, Math.PI / 2);
  { const g = new THREE.Group(); g.position.set(0.56, 0.31, 0.72); g.rotation.y = 0.5; dashG.add(g); rbox(g, 0.13, 0.038, 0.08, M.brick, 0, 0.019, 0, 0.007); rbox(g, 0.133, 0.02, 0.05, M.paper, 0.012, 0.019, 0, 0.004);
    for (const [x, z, a] of [[0.13, 0.05, 0.3], [0.16, -0.01, -0.9]]) { const s = new THREE.Group(); s.position.set(x, 0.008, z); s.rotation.y = a; g.add(s); rbox(s, 0.09, 0.009, 0.009, M.boneDk, 0, 0, 0, 0.003); ball(s, 0.008, M.ink, 0.047, 0, 0); } contact(dashG, 0.24, 0.17, 0.56, 0.308, 0.72); }
  mug(K, dashG, 0.90, 0.308, 0.79, M.blue, -0.6, 0.95); contact(dashG, 0.24, 0.24, 0.90, 0.308, 0.79);
  { const g = new THREE.Group(); g.position.set(-0.55, 0.318, 0.86); g.rotation.y = -0.25; dashG.add(g); tube(g, [[-0.1, 0, 0], [0, 0.004, 0], [0.08, 0, 0]], 0.008, M.nickel); ball(g, 0.028, M.nickel, 0.105, 0, 0, 1.3, 0.35, 1); }
  for (let i = 0; i < 14; i++) ball(dashG, 0.005 + R() * 0.006, M.paper, -0.45 + R() * 0.6, 0.313, 0.64 + R() * 0.28, 1.3, 0.6, 1, 8);

  // ---- the big lever, through a slot in the dash at the lead's left hand
  rbox(dashG, 0.13, 0.03, 0.34, M.iron, -0.74, 0.318, 0.76, 0.012);
  const lever = new THREE.Group(); lever.position.set(-0.74, 0.03, 0.66); dashG.add(lever);
  cyl(lever, 0.026, 0.038, 0.45, M.nickel, 0, 0.225, 0); torus(lever, 0.033, 0.012, M.iron, 0, 0.36, 0, Math.PI / 2);
  ball(lever, 0.078, M.brick, 0, 0.47, 0); torus(lever, 0.04, 0.012, M.pewter, 0, 0.405, 0, Math.PI / 2);
  anchors.lever = lever; lever.name = 'lever'; A('leverKnob', 0, 0.47, 0, lever);
  contact(group, 0.95, 0.75, -0.55, 0.0, -0.05);

  // ---- harpoon on the rear right post: swivel, barrel, loaded spear, winch
  const gun = new THREE.Group(); gun.position.set(1.50, 1.02, BACK - 0.14); group.add(gun);
  tube(group, [[1.42, 0.75, BACK], [1.50, 0.82, BACK - 0.14], [1.50, 0.96, BACK - 0.14]], 0.05, M.iron, { seg: 12 });
  ball(gun, 0.09, M.pewter, 0, 0, 0);
  const barrel = new THREE.Group(); barrel.rotation.set(-0.62, 0, -0.55, 'ZXY'); gun.add(barrel);
  cyl(barrel, 0.075, 0.11, 0.6, M.iron, 0, 0.24, 0); for (const y of [0.02, 0.3, 0.54]) torus(barrel, y > 0.5 ? 0.082 : 0.105 - y * 0.05, 0.02, M.pewter, 0, y, 0, Math.PI / 2);
  const spear = new THREE.Group(); barrel.add(spear); cyl(spear, 0.028, 0.028, 0.45, M.nickel, 0, 0.72, 0, 12);
  cyl(spear, 0.001, 0.10, 0.27, M.nickel, 0, 1.06, 0, 4);
  for (const s of [-1, 1]) { const b = cyl(spear, 0.001, 0.035, 0.2, M.nickel, s * 0.085, 0.9, 0, 4); b.rotation.z = s * 2.6; }
  A('harpoon', 0, 0.6, 0, barrel);
  { const g = new THREE.Group(); g.position.set(1.55, 0.42, BACK - 0.16); g.rotation.z = Math.PI / 2; group.add(g); cyl(g, 0.1, 0.1, 0.22, M.rope, 0, 0, 0); for (const s of [-1, 1]) cyl(g, 0.155, 0.155, 0.035, M.iron, 0, s * 0.125, 0, 28);
    for (let i = -4; i <= 4; i++) torus(g, 0.104, 0.01, M.rope, 0, i * 0.022, 0, Math.PI / 2 + 0.05 * i); tube(group, [[1.55, 0.52, BACK - 0.16], [1.66, 0.75, BACK - 0.2], [1.55, 0.98, BACK - 0.16]], 0.012, M.rope); }

  hull(K, group, paletteOf(palette));

  // ---- the warm point seen from far above: screen-sized, so that it never vanishes
  const bm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 }, px: { value: 24 } },
    vertexShader: 'uniform float px; void main(){ gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_PointSize = px; }',
    fragmentShader: `uniform float k; void main(){ float r = length(gl_PointCoord*2.0-1.0); float a = pow(max(0.0,1.0-r),2.0)*0.8 + smoothstep(0.22,0.10,r)*2.0;
      gl_FragColor = vec4(vec3(1.0,0.72,0.55)*a*k, 1.0); }` });
  const beacon = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0.7, 0.2], 3)), bm); beacon.frustumCulled = false; group.add(beacon);
  const size = new THREE.Vector2(); beacon.onBeforeRender = (r) => { const t = r.getRenderTarget(); if (t) size.set(t.width, t.height); else r.getDrawingBufferSize(size); bm.uniforms.px.value = Math.max(8, size.y * 0.030); };

  const set = (pose = {}) => {
    const open = clamp(pose.belt ?? 0);
    const swing = (pose.sway ?? 0) * 0.2; straps.forEach(({ s, p }) => { p.rotation.set(open * (1.05 + swing * s), s * open * 0.8, s * open * 0.35, 'YXZ'); p.position.y = 0.605 - open * 0.05; });
    clasp.forEach((c, i) => { const st = straps[i]; c.position.set(...st.end).applyEuler(st.p.rotation).add(st.p.position); c.rotation.set(open * 0.9, st.s * open * 0.8, st.s * open * 0.6); });
    lever.rotation.x = pose.lever ?? -0.35;
    dashG.position.y = -dashDrop - (pose.dash ?? 0);
    spear.visible = pose.harpoon ?? true;
    lamps.forEach((b) => { b.visible = (pose.lamps ?? 1) > 0.5; });
    bm.uniforms.k.value = pose.beacon ?? 0; beacon.visible = (pose.beacon ?? 0) > 0.001;
  };
  set({});
  return { group, set, anchors };
}

// ------------------------------------------------------------------ the hull: a blunt open coal-scoop of bone enamel
function hull(K, group, P) {
  const { THREE, M, mesh, tube, ball, torus, rbox, withEdge } = K;
  // profile in (z, y): tall rounded stern, deep belly, long low lip at the front
  const prof = new THREE.SplineCurve([[-0.93, 0.66], [-1.12, 0.3], [-1.13, -0.3], [-0.92, -0.78], [-0.4, -1.04], [0.25, -1.06], [0.82, -0.88], [1.18, -0.58], [1.38, -0.34]].map((p) => new THREE.Vector2(...p)));
  const NU = 90, NV = 70;
  const surf = (lift, width) => {
    const P = [], E = [], I = [];
    for (let i = 0; i <= NU; i++) { const u = i / NU, p = prof.getPoint(u), tg = prof.getTangent(u), nz = tg.y, ny = -tg.x;
      const out = nz * p.x + ny * (p.y + 0.3) > 0 ? 1 : -1;
      for (let j = 0; j <= NV; j++) { const v = j / NV * 2 - 1, x = Math.sign(v) * Math.pow(Math.abs(v), 0.85) * width(u);
        P.push(x, p.y + ny * lift * out + Math.pow(Math.abs(v), 6) * 0.10 * clamp(0.2 - p.y), p.x + nz * lift * out);
        E.push(0.12 + 0.42 * clamp((Math.abs(v) - 0.9) / 0.1 + (u > 0.95 ? 1 : 0))); } }
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + NV + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aEdge', new THREE.Float32BufferAttribute(E, 1)); g.setIndex(I); g.computeVertexNormals(); return g;
  };
  const W = (u) => 1.52 + 0.12 * Math.sin(Math.PI * clamp(u * 1.1));
  const two = (m) => { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c.side = THREE.DoubleSide; return c; };
  mesh(surf(0, W), two(M.bone), 0, 0, 0, group);
  // the painted belt round the belly: a second skin over part of the profile
  const band = (u0, u1, mat) => { const g = surf(0.012, (u) => W(u) + 0.006), idx = g.index.array, keep = [];
    for (let i = Math.round(u0 * NU); i < Math.round(u1 * NU); i++) for (let k = 0; k < NV * 6; k++) keep.push(idx[i * NV * 6 + k]);
    g.setIndex(keep); mesh(g, mat, 0, 0, 0, group); };
  band(0.20, 0.34, two(M.brick)); band(0.365, 0.385, two(M.teal));
  // rolled rims: stern and front lip
  const at = (u, x) => { const p = prof.getPoint(u); return [x, p.y, p.x]; };
  for (const u of [0, 1]) { const w = W(u); tube(group, [-1, -0.6, -0.2, 0.3, 0.7, 1].map((v) => { const q = at(u, v * w); q[1] += 0.1 * clamp(0.2 - q[1]) * Math.pow(Math.abs(v), 6); return q; }), u ? 0.085 : 0.06, M.bone, { n: 60, seg: 16 }); }
  // side cheeks: plates cut to the profile, low on both sides so that things can go over
  for (const s of [-1, 1]) {
    const top = s < 0 ? [[1.38, -0.34], [0.9, -0.33], [0.5, -0.36], [-0.3, -0.36], [-0.8, -0.3], [-0.93, 0.66]] : [[1.38, -0.34], [0.95, -0.28], [0.55, -0.25], [-0.25, -0.29], [-0.78, -0.2], [-0.93, 0.66]];
    const sh = new THREE.Shape(); const P = prof.getPoints(60); sh.moveTo(P[0].x, P[0].y); for (const p of P) sh.lineTo(p.x, p.y); for (const [z, y] of top) sh.lineTo(z, y);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.028, bevelSegments: 3 });
    g.rotateY(-Math.PI / 2); g.translate(s * 1.5 + 0.025, 0, 0); g.computeVertexNormals(); withEdge(g, (nx) => clamp((1 - Math.abs(nx)) * 0.55));
    mesh(g, M.bone, 0, 0, 0, group);
    tube(group, top.map(([z, y]) => [s * 1.5, y, z]), 0.055, M.bone, { n: 60, seg: 12 });
    tube(group, [[s * 1.567, -0.50, 1.02], [s * 1.567, -0.47, 0.4], [s * 1.567, -0.45, -0.3], [s * 1.567, -0.36, -0.92]], 0.062, M.brick, { n: 40, seg: 10 });
    // a painted roundel on one side and a patch on the other: asymmetrical on purpose
    if (s > 0) { torus(group, 0.16, 0.025, M.teal, 1.575, -0.72, 0.14, 0, Math.PI / 2, 0); ball(group, 0.075, M.brick, 1.56, -0.72, 0.14, 0.3, 1, 1); }
    else { const q = rbox(group, 0.03, 0.34, 0.46, M.boneDk, -1.575, -0.66, -0.36, 0.012); q.rotation.x = 0.14; rivets(K, group, [[-1.6, -0.52, -0.55, 0, Math.PI / 2], [-1.6, -0.54, -0.18, 0, Math.PI / 2], [-1.6, -0.8, -0.52, 0, Math.PI / 2], [-1.6, -0.8, -0.2, 0, Math.PI / 2]], 0.022); }
    for (let i = 0; i < 13; i++) { const u = 0.05 + i * 0.074 + (i % 3) * 0.008, p = prof.getPoint(u); ball(group, 0.024, M.pewter, s * 1.572, p.y * 0.88 - 0.02, p.x * 0.88, 0.5, 1, 1, 8); }
  }
  // blunt bumper teeth under the lip
  for (const [x, w] of [[-1.0, 0.34], [0.02, 0.42], [1.08, 0.3]]) rbox(group, w, 0.11, 0.2, M.iron, x, -0.44, 1.33, 0.045);
  // two pot-bellied burners under the belly, lit ember
  for (const [x, k] of [[-0.95, 1.0], [0.98, 0.86]]) { const g = new THREE.Group(); g.position.set(x, -1.14, -0.15); g.scale.setScalar(k); group.add(g);
    K.lathe(g, [[0.001, 0.2], [0.2, 0.17], [0.29, 0.02], [0.27, -0.12], [0.17, -0.22], [0.15, -0.27], [0.19, -0.33], [0.16, -0.34], [0.12, -0.26]], two(M.boneDk), 0, 0, 0, 40, 0.35);
    torus(g, 0.285, 0.028, M.pewter, 0, -0.04, 0, Math.PI / 2); const f = mesh(new THREE.CircleGeometry(0.15, 24), K.glow(P.mid, 2.6), 0, -0.29, 0, g); f.rotation.x = Math.PI / 2; f.castShadow = false;
    for (const s of [-1, 1]) tube(g, [[s * 0.2, 0.1, 0], [s * 0.34, 0.24, -0.05]], 0.035, M.iron); }
  // the stern: the cab's two windows again, seen from outside, rows of rivets, a riveted repair and years of runs
  { const stern = (y) => { let best = prof.getPoint(0); for (let i = 1; i <= 120; i++) { const p = prof.getPoint(i / 240); if (Math.abs(p.y - y) < Math.abs(best.y - y)) best = p; } return best.x; };
    for (const x of [-0.84, 1.02]) { const z = stern(0.27) - 0.02; torus(group, 0.17, 0.045, M.pewter, x, 0.27, z, 0.06);
      const d = mesh(new THREE.CircleGeometry(0.155, 32), K.glow('#FFE9DC', 1.1), x, 0.27, z - 0.012, group); d.rotation.y = Math.PI; d.castShadow = false;
      rbox(group, 0.32, 0.022, 0.016, M.iron, x, 0.27, z - 0.028, 0.006); rbox(group, 0.022, 0.32, 0.016, M.iron, x, 0.27, z - 0.028, 0.006);
      rivets(K, group, [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [x + Math.cos(i * 0.785) * 0.235, 0.27 + Math.sin(i * 0.785) * 0.235, stern(0.27 + Math.sin(i * 0.785) * 0.235) - 0.015, -Math.PI / 2]), 0.02); }
    for (const [y, n, o] of [[0.54, 19, 0], [-0.62, 16, 0.06]]) rivets(K, group, Array.from({ length: n }, (_, i) => [-1.4 + o + i * (2.75 / (n - 1)) + 0.02 * Math.sin(i * 3.1), y + 0.008 * Math.sin(i * 1.7), stern(y) - 0.012, -Math.PI / 2]), 0.022);
    const q = rbox(group, 0.56, 0.34, 0.03, M.boneDk, 0.22, -0.02, stern(-0.02) - 0.012, 0.012); q.rotation.z = 0.08;
    rivets(K, group, [[-0.02, 0.1], [0.46, 0.14], [-0.02, -0.18], [0.45, -0.14]].map(([x, y]) => [x, y, stern(y) - 0.035, -Math.PI / 2]), 0.02);
    torus(group, 0.11, 0.03, M.iron, -0.36, 0.02, stern(0.02) - 0.05); }
  tube(group, [[1.5, -0.5, 0.45], [1.7, -0.62, 0.45], [1.7, -0.62, 0.8], [1.5, -0.52, 0.8]], 0.028, M.iron);
}

export function buildCab(THREE, opts = {}) { return vehicle(makeKit(THREE, opts), opts); }
export function buildTug(THREE, opts = {}) { return vehicle(makeKit(THREE, opts), opts); }

// ------------------------------------------------------------------ the hung house
// Colour tokens. 'a' is white, gold and ember (the default); 'b' is the rose variant. Nothing here uses saturated amber.
export const PALETTES = {
  a: { moon: '#C9D6F2', night: '#3B4670', haze: '#2B2752', cream: '#FFE9DC', hot: '#FFF6E8', gold: '#FFE2B0', on: '#FFD9C2', mid: '#E0653F', edge: '#7A1A12' },
  b: { moon: '#C9D6F2', night: '#3B4670', haze: '#2B2752', cream: '#FFE9DC', hot: '#FFF0F2', gold: '#FFDCE0', on: '#FFD3DA', mid: '#FF5C7A', edge: '#4A1236' },
};
const paletteOf = (p) => (typeof p === 'object' && p ? { ...PALETTES.a, ...p } : PALETTES[p] ?? PALETTES.a);

export const HOUSES = [
  { wall: '#8E9C86', roof: '#8A4038', trim: '#D9D4C7', door: '#3F5A78', shape: 'gable' },
  { wall: '#7F93AE', roof: '#3E4668', trim: '#E4DED0', door: '#8A4038', shape: 'gambrel' },
  { wall: '#A07C92', roof: '#2F5E5C', trim: '#D9D4C7', door: '#D9D4C7', shape: 'dome' },
  { wall: '#C9BEAA', roof: '#59405C', trim: '#4F7A7C', door: '#4F7A7C', shape: 'turret' },
  { wall: '#557F80', roof: '#6E3A44', trim: '#E4DED0', door: '#C9BEAA', shape: 'shed' },
  { wall: '#B5756A', roof: '#3A5266', trim: '#E4DED0', door: '#2F5E5C', shape: 'mansard' },
];
const ROOF = {   // half outline in (x, y) above the eaves, from the right eave to the ridge
  gable: [[1.27, 0.80], [0, 1.72]], gambrel: [[1.25, 0.80], [0.92, 1.36], [0.42, 1.66], [0, 1.72]], dome: [[1.22, 0.80], [1.12, 1.2], [0.82, 1.52], [0.42, 1.68], [0, 1.73]],
  turret: [[1.24, 0.80], [0.82, 0.98], [0.42, 1.34], [0, 1.80]], shed: [[1.27, 0.80], [1.25, 1.0], [0.0, 1.55]], mansard: [[1.22, 0.80], [0.94, 1.50], [0.62, 1.68], [0, 1.70]],
};
// the whole outline, left to right
const roofLine = (name) => { const h = ROOF[name]; const left = name === 'shed' ? [[-1.27, 0.80], [-1.27, 1.0]] : h.slice(0, -1).map(([x, y]) => [-x, y]); return [...left, ...h.slice().reverse()]; };
const roofShape = (THREE, name) => { const sh = new THREE.Shape(); roofLine(name).forEach(([x, y], i) => sh[i ? 'lineTo' : 'moveTo'](x, y)); return sh; };

export function buildHouse(THREE, opts = {}) {
  const K = makeKit(THREE, opts), { M, mesh, rbox, tube, ball, cyl, torus, anchor, withEdge, enamel } = K;
  const v = (opts.variant ?? 0) % 6, V = HOUSES[v], R = rng(101 + v), root = new THREE.Group(), group = new THREE.Group(), anchors = {}; root.add(group);
  const wall = enamel(V.wall, { rough: 0.45, scale: 0.8 }), roof = enamel(V.roof, { rough: 0.36 }), trim = enamel(V.trim, { rough: 0.34 }), door = enamel(V.door, { rough: 0.36 });
  const ox = 0.62, oy0 = -0.48, oy1 = 0.54;           // window opening
  // shell: the front is built round the opening so that there is a real room behind it
  const slab = (w, h, d, x, y, z, m = wall, r = 0.05) => rbox(group, w, h, d, m, x, y, z, r, 0.006, v + x * 3 + y);
  slab(1.05 - ox, 1.70, 0.2, -(1.05 + ox) / 2, 0, 0.66); slab(1.05 - ox, 1.70, 0.2, (1.05 + ox) / 2, 0, 0.66);
  slab(2 * ox + 0.08, 0.85 + oy0, 0.19, 0, (-0.85 + oy0) / 2, 0.655); slab(2 * ox + 0.08, 0.85 - oy1, 0.19, 0, (0.85 + oy1) / 2, 0.655);
  slab(2.1, 1.70, 0.2, 0, 0, -0.66); for (const s of [-1, 1]) slab(0.2, 1.70, 1.2, s * 0.95, 0, 0);
  slab(1.9, 0.16, 1.3, 0, -0.78, 0); slab(1.9, 0.12, 1.3, 0, 0.80, 0);
  // clapboards on the face: overlapping lips, not one flat wall
  for (let y = -0.76; y < 0.8; y += 0.155) { const hit = y > oy0 - 0.1 && y < oy1 + 0.08;
    for (const [a, b] of hit ? [[-1.04, -ox - 0.14], [ox + 0.14, 1.04]] : [[-1.04, 1.04]]) { const s = rbox(group, b - a, 0.14, 0.035, wall, (a + b) / 2, y + (R() - 0.5) * 0.006, 0.765, 0.014); s.rotation.z = (R() - 0.5) * 0.008; } }
  for (const s of [-1, 1]) for (const z of [0.74, -0.74]) rbox(group, 0.13, 1.76, 0.13, trim, s * 1.02, 0, z, 0.03);
  rbox(group, 2.3, 0.14, 1.66, enamel('#59434A', { rough: 0.7, coat: 0.05 }), 0, -0.90, 0, 0.04);
  // room: warm cream light on a painted wall with a shelf and a picture
  const roomTex = K.canvasTex(512, 448, (g) => {
    const wash = [['#fff8ee', '#f7e3d6', '#a98788'], ['#f4fbf2', '#dce9de', '#7d8f8c'], ['#fff6f4', '#f1dbe4', '#94789a'], ['#fffaf0', '#f2e6d4', '#8d8290'], ['#f6f8ff', '#dfe4f2', '#7e86a6'], ['#fff5ee', '#f6dcd2', '#a2706e']][v];
    const gr = g.createRadialGradient(360, 130, 20, 280, 220, 420); gr.addColorStop(0, wash[0]); gr.addColorStop(0.35, wash[1]); gr.addColorStop(1, wash[2]); g.fillStyle = gr; g.fillRect(0, 0, 512, 448);
    const Q = rng(300 + v), box = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, disc = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    const line = (pts, c, w) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.stroke(); };
    if (v === 0) { g.globalAlpha = 0.16; for (let x = 8; x < 512; x += 46) box(x, 0, 13, 448, '#8a5a68'); g.globalAlpha = 1;
      box(40, 118, 170, 12, '#8c6a72'); box(58, 74, 30, 44, '#7d8d8a'); disc(130, 98, 20, '#9a6a66'); box(166, 62, 16, 56, '#6e7a98'); g.strokeStyle = '#8c6a72'; g.lineWidth = 9; g.strokeRect(392, 210, 80, 66); box(398, 216, 68, 54, '#c9d4d4'); }
    else if (v === 1) { for (let row = 0; row < 4; row++) { const y = 80 + row * 92; box(20, y + 62, 250, 10, '#6f5a55'); for (let x = 28; x < 260;) { const w = 9 + Q() * 16, h = 34 + Q() * 28; box(x, y + 62 - h, w, h, ['#8a4038', '#3f5a78', '#5f7d68', '#c9b79a', '#7a5a78'][Math.floor(Q() * 5)]); x += w + 2; } } disc(400, 150, 44, '#f8fff2'); box(394, 190, 12, 90, '#5f7d68'); }
    else if (v === 2) { disc(130, 130, 52, '#efe9e0'); g.strokeStyle = '#6a4f78'; g.lineWidth = 9; g.beginPath(); g.arc(130, 130, 52, 0, 7); g.stroke(); line([[130, 130], [130, 96]], '#4a3a58', 7); line([[130, 130], [156, 140]], '#4a3a58', 7);
      for (const x of [300, 390, 460]) { line([[x, 0], [x, 90 + Q() * 60]], '#7a6080', 3); const y = 110 + Q() * 60; box(x - 20, y, 40, 28, '#8a5a56'); for (let i = 0; i < 18; i++) disc(x - 30 + Q() * 60, y - 8 + Q() * 16 + (Q() < 0.3 ? 46 : 0), 9, '#5f7d68'); } box(30, 320, 200, 14, '#7a6080'); for (let x = 46; x < 220; x += 40) disc(x, 300, 17, '#86a0b8'); }
    else if (v === 3) { for (let i = 0; i < 7; i++) box(270 + i * 36, 390 - i * 46, 240 - i * 36, 46, i % 2 ? '#a89a8c' : '#bcae9e'); line([[262, 320], [500, 16]], '#6f5a55', 9); for (let i = 0; i < 7; i++) line([[284 + i * 34, 292 - i * 43], [284 + i * 34, 370 - i * 45]], '#6f5a55', 5);
      box(70, 120, 92, 160, '#4f7a7c'); disc(116, 118, 34, '#4f7a7c'); line([[60, 110], [180, 110]], '#6f5a55', 8); box(40, 330, 150, 12, '#6f5a55'); }
    else if (v === 4) { line([[0, 70], [256, 108], [512, 66]], '#6a6e88', 4); for (const [x, y, c] of [[50, 82, '#8a4038'], [130, 95, '#e8e2d6'], [215, 104, '#557f80'], [330, 94, '#a07c92'], [430, 80, '#3f5a78']]) { box(x, y, 46, 56 + Q() * 30, c); disc(x + 5, y, 6, '#c9b79a'); disc(x + 41, y, 6, '#c9b79a'); }
      box(330, 320, 130, 128, '#5a5a6e'); box(352, 270, 86, 52, '#8a4038'); line([[375, 250], [368, 215], [386, 190]], 'rgba(255,255,255,0.7)', 8); box(20, 300, 180, 14, '#6f6a80'); }
    else { for (let x = 0; x < 512; x += 64) for (let y = 0; y < 448; y += 64) disc(x + (y / 64 % 2) * 32, y, 9, 'rgba(150,70,70,0.28)'); for (const [x, y, w, h] of [[60, 80, 90, 110], [180, 60, 62, 62], [180, 150, 62, 84], [390, 96, 80, 62]]) { box(x, y, w, h, '#6f4a50'); box(x + 8, y + 8, w - 16, h - 16, '#e8ded0'); disc(x + w / 2, y + h / 2 + 6, w / 6, '#8a6a70'); } box(280, 300, 190, 130, '#7a4a58'); disc(300, 300, 34, '#7a4a58'); disc(450, 300, 34, '#7a4a58'); } });
  const light = new THREE.MeshBasicMaterial({ map: roomTex });
  const back = mesh(new THREE.PlaneGeometry(1.7, 1.55), light, 0, 0.02, -0.1, group); back.castShadow = false;
  const sideLight = K.glow('#d9b4a6', 0.55);
  for (const s of [-1, 1]) { const p = mesh(new THREE.PlaneGeometry(0.66, 1.4), sideLight, s * 0.80, 0.02, 0.24, group); p.rotation.y = -s * Math.PI / 2; p.castShadow = false; }
  { const p = mesh(new THREE.PlaneGeometry(1.6, 0.66), sideLight, 0, -0.64, 0.24, group); p.rotation.x = -Math.PI / 2; const q = mesh(new THREE.PlaneGeometry(1.6, 0.66), sideLight, 0, 0.70, 0.24, group); q.rotation.x = Math.PI / 2; p.castShadow = q.castShadow = false; }
  { const curtain = (color, side, width, tie) => { const g = new THREE.PlaneGeometry(width, oy1 - oy0 + 0.06, 24, 16), a = g.attributes.position;
      for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), u = y / (oy1 - oy0) + 0.5, pinch = 1 - tie * Math.exp(-(((u - 0.3) / 0.2) ** 2)); a.setXYZ(i, ((x + side * width / 2) * pinch) - side * width / 2, y, 0.035 * Math.sin(x * 46 + y * 3)); }
      g.computeVertexNormals(); const m = mesh(g, new THREE.MeshStandardMaterial({ color: K.col(color), roughness: 0.85, emissive: K.col(color), emissiveIntensity: 0.3, side: THREE.DoubleSide }), side * (ox - width / 2), (oy0 + oy1) / 2, 0.6, group); m.castShadow = false; };
    const dark = (c) => new THREE.MeshStandardMaterial({ color: K.col(c), roughness: 0.8, emissive: K.col(c), emissiveIntensity: 0.16 });
    if (v === 0) { curtain('#8fa8c8', -1, 0.22, 0.55); curtain('#8fa8c8', 1, 0.22, 0.55); }
    if (v === 1) { curtain('#7E9478', -1, 0.3, 0.3); const m = dark('#4a4458'); ball(group, 0.11, m, 0.24, -0.1, 0.42); ball(group, 0.17, m, 0.24, -0.38, 0.42, 1, 1.2, 0.7); rbox(group, 0.5, 0.05, 0.3, dark('#6a4a4a'), -0.12, -0.36, 0.45, 0.015); ball(group, 0.07, M.china, -0.14, -0.27, 0.45); tube(group, [[-0.08, -0.28, 0.45], [-0.01, -0.24, 0.45]], 0.014, M.china); }
    if (v === 2) { for (const [x, l] of [[-0.42, 0.2], [0.02, 0.1], [0.44, 0.26]]) { tube(group, [[x, oy1, 0.5], [x, oy1 - l, 0.5]], 0.005, M.iron); cyl(group, 0.055, 0.04, 0.07, dark('#8a5a56'), x, oy1 - l - 0.03, 0.5); for (let i = 0; i < 9; i++) ball(group, 0.035, dark('#4f7458'), x + 0.08 * Math.sin(i * 2.4), oy1 - l + 0.02 * Math.cos(i * 3.1) - (i % 3) * 0.045, 0.5 + 0.04 * Math.cos(i * 1.7), 1, 0.8, 1, 8); } curtain('#c48f9c', 1, 0.2, 0.2); }
    if (v === 3) { const m = dark('#4f5a70'); tube(group, [[-0.34, -0.5, 0.45], [-0.34, 0.16, 0.45]], 0.016, m); cyl(group, 0.06, 0.15, 0.17, K.glow('#FFF1DC', 1.3), -0.34, 0.22, 0.45).castShadow = false; curtain('#a07c92', -1, 0.16, 0.0); curtain('#a07c92', 1, 0.16, 0.0); }
    if (v === 4) { tube(group, [[-ox, 0.34, 0.55], [0, 0.27, 0.55], [ox, 0.34, 0.55]], 0.005, M.rope); for (const [x, c, h] of [[-0.36, '#8A4038', 0.2], [-0.1, '#E4DED0', 0.15], [0.3, '#3F5A78', 0.23]]) rbox(group, 0.15, h, 0.012, dark(c), x, 0.28 - h / 2, 0.55, 0.004).rotation.z = 0.08 * Math.sin(x * 9); }
    if (v === 5) { curtain('#8a4a55', -1, 0.34, 0.6); curtain('#8a4a55', 1, 0.34, 0.6); const m = dark('#2f3a48'), cx = 0.22; ball(group, 0.1, m, cx, -0.39, 0.62, 1, 1.15, 0.8); ball(group, 0.065, m, cx - 0.02, -0.24, 0.63); for (const s of [-1, 1]) cyl(group, 0.001, 0.028, 0.06, m, cx - 0.02 + s * 0.042, -0.175, 0.63, 8); tube(group, [[cx + 0.08, -0.46, 0.64], [cx + 0.19, -0.45, 0.66], [cx + 0.21, -0.33, 0.66]], 0.018, m); } }
  tube(group, [[0.34, 0.72, 0.14], [0.34, 0.45, 0.14]], 0.008, M.iron); K.lathe(group, [[0.012, 0.09], [0.06, 0.07], [0.13, 0], [0.12, -0.008], [0.05, 0.05], [0.012, 0.07]], M.teal, 0.34, 0.36, 0.14); ball(group, 0.045, K.glow('#FFF6EC', 2.2), 0.34, 0.355, 0.14).castShadow = false;
  // window frame, transom, rounded sill, flower box, open shutters
  for (const x of [-ox - 0.035, ox + 0.035]) rbox(group, 0.11, oy1 - oy0 + 0.14, 0.15, trim, x, (oy0 + oy1) / 2, 0.775, 0.035);
  rbox(group, 2 * ox + 0.2, 0.11, 0.17, trim, 0, oy1 + 0.04, 0.79, 0.035); rbox(group, 2 * ox + 0.28, 0.09, 0.27, trim, 0, oy0 - 0.02, 0.81, 0.035);
  rbox(group, 2 * ox, 0.03, 0.04, trim, 0, oy1 - 0.2, 0.74, 0.012); for (const x of [-0.21, 0.22]) rbox(group, 0.026, 0.2, 0.035, trim, x, oy1 - 0.10, 0.74, 0.01);
  const glass = mesh(new THREE.PlaneGeometry(2 * ox, oy1 - oy0), M.glass, 0, (oy0 + oy1) / 2, 0.72, group); glass.castShadow = false;
  for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.set(s * (ox + 0.09), (oy0 + oy1) / 2, 0.83); g.rotation.y = s * (-0.16 - R() * 0.25); g.rotation.z = s < 0 && v % 2 ? 0.07 : 0; group.add(g);
    rbox(g, 0.27, oy1 - oy0, 0.045, door, s * 0.14, 0, 0, 0.018); for (let i = 0; i < 6; i++) rbox(g, 0.2, 0.05, 0.025, door, s * 0.14, -0.38 + i * 0.152, 0.03, 0.01); }
  { const g = new THREE.Group(); g.position.set(v % 2 ? 0.1 : -0.12, oy0 - 0.17, 0.90); g.rotation.z = (R() - 0.5) * 0.08; group.add(g); rbox(g, 0.86, 0.14, 0.17, door, 0, 0, 0, 0.035);
    const leaf = [enamel('#5E7A5C'), enamel('#7E9478')], bloom = [enamel('#D98B98'), enamel('#E9E4DA'), enamel('#8FA8D8')];
    for (let i = 0; i < 46; i++) ball(g, 0.028 + R() * 0.03, leaf[i % 2], -0.4 + R() * 0.8, 0.06 + R() * 0.05, (R() - 0.4) * 0.1, 1.2, 0.75, 1, 8);
    for (let i = 0; i < 11; i++) ball(g, 0.02 + R() * 0.016, bloom[(i + v) % 3], -0.38 + R() * 0.76, 0.11 + R() * 0.05, 0.02 + R() * 0.07, 1, 0.8, 1, 8); }
  // roof: a solid prism in the variant's shape, covered in courses of rounded tiles
  { const g = new THREE.ExtrudeGeometry(roofShape(THREE, V.shape), { depth: 1.62, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.045, bevelSegments: 3, curveSegments: 4 });
    g.translate(0, 0.07, -0.81); withEdge(g, (nx, ny, nz) => (Math.abs(nz) > 0.97 ? 0.05 : 0.45)); mesh(g, wall, 0, 0, 0, group);
    { const h = [[1.2, 0.80], ...ROOF[V.shape].slice(1)];
      const halfAt = (y) => { for (let i = 0; i < h.length - 1; i++) if (y >= h[i][1] && y <= h[i + 1][1]) return lerp(h[i][0], h[i + 1][0], (y - h[i][1]) / Math.max(1e-3, h[i + 1][1] - h[i][1])); return 0; };
      for (let y = 0.93; y < 1.66; y += 0.14) { const w = halfAt(y + 0.12) - 0.05; if (w > 0.12) rbox(group, 2 * w, 0.125, 0.03, wall, (R() - 0.5) * 0.02, y + 0.07, 0.855, 0.012); } }
    let top = roofLine(V.shape); if (V.shape === 'shed') top = top.slice(1);
    const odd = enamel('#8a7480', { rough: 0.5 });
    for (let i = 0; i < top.length - 1; i++) { const [x0, y0] = top[i], [x1, y1] = top[i + 1], len = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0);
      const cs = Math.max(1, Math.round(len / 0.21));
      for (let c = 0; c < cs; c++) { const t = (c + 0.5) / cs, x = lerp(x0, x1, t), y = lerp(y0, y1, t) + 0.14;
        for (let z = -0.90; z < 0.9;) { const w = 0.2 + R() * 0.09, s = rbox(group, len / cs + 0.05, 0.05, Math.max(0.05, Math.min(w, 0.92 - z) - 0.012), R() < 0.12 ? odd : roof, x, y + (R() - 0.5) * 0.012, z + w / 2, 0.02); s.rotation.z = a + 0.035 * (x > 0 ? 1 : -1); z += w; } } } }
  // chimney, attic window, door ledge, side window, pipe
  { const x = v % 2 ? -0.6 : 0.62, y = 1.45; rbox(group, 0.24, 0.55, 0.24, enamel('#7C4A4E', { rough: 0.6 }), x, y, -0.3, 0.03); rbox(group, 0.31, 0.08, 0.31, trim, x, y + 0.31, -0.3, 0.025); cyl(group, 0.06, 0.075, 0.17, M.iron, x, y + 0.42, -0.3, 16); }
  // somebody loves this house: a heart painted by hand across the gable, and a mended patch sewn on with big stitches
  const loved = opts.loved ?? v === 0;
  if (loved) {
    const ht = K.canvasTex(512, 512, (g) => { const Q = rng(61);
      const path = (k, j) => { const P = new Path2D(); for (let i = 0; i <= 90; i++) { const a = i / 90 * TAU, x = 16 * Math.sin(a) ** 3, y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
        P.lineTo(256 + x * 13.4 * k + Math.sin(a * 7) * j + (Q() - 0.5) * j, 232 - y * 13.4 * k + Math.cos(a * 5) * j + (Q() - 0.5) * j); } return P; };
      g.fillStyle = '#b3414a'; const inner = path(0.93, 7); g.fill(inner); g.save(); g.clip(inner);
      for (let i = 0; i < 90; i++) { g.strokeStyle = Q() < 0.5 ? `rgba(233,130,130,${0.15 + Q() * 0.3})` : `rgba(100,24,48,${0.12 + Q() * 0.25})`; g.lineWidth = 7 + Q() * 20; g.lineCap = 'round'; const x = Q() * 512, y = Q() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 60 + Q() * 90, y - 40 - Q() * 60); g.stroke(); }
      g.restore(); g.strokeStyle = '#eee6de'; g.lineCap = 'round'; for (let k = 0; k < 2; k++) { g.lineWidth = 17 - k * 8; g.setLineDash([300 + Q() * 200, 14]); g.stroke(path(1.0 + k * 0.03, 9)); } g.setLineDash([]);
      g.fillStyle = '#b3414a'; for (const [x, l] of [[214, 84], [286, 50]]) { g.fillRect(x, 340, 9, l); g.beginPath(); g.arc(x + 4.5, 340 + l, 9, 0, 7); g.fill(); } });
    const m = mesh(new THREE.PlaneGeometry(0.64, 0.64), new THREE.MeshStandardMaterial({ map: ht, transparent: true, alphaTest: 0.05, roughness: 0.45 }), 0.03, 1.12, 0.90, group); m.rotation.z = -0.09; m.castShadow = false;
    const g = new THREE.Group(); g.position.set(0.82, -0.62, 0.79); g.rotation.z = 0.14; group.add(g);
    rbox(g, 0.34, 0.28, 0.02, enamel('#D98B98', { rough: 0.5 }), 0, 0, 0, 0.008);
    for (let i = 0; i < 5; i++) { const u = -0.13 + i * 0.065; for (const y of [-0.14, 0.14]) rbox(g, 0.016, 0.062, 0.012, M.china, u, y, 0.012, 0.005).rotation.z = 0.2; if (i < 4) for (const x of [-0.17, 0.17]) rbox(g, 0.062, 0.016, 0.012, M.china, x, -0.095 + i * 0.063, 0.012, 0.005).rotation.z = 0.2; }
  }
  if (!loved) { const y = 1.13, ax = V.shape === 'shed' ? -0.35 : 0, lm = K.glow('#FFE9DC', 0.95);
    const pane = (x, yy, w, h, rz = 0) => { const g = new THREE.Group(); g.position.set(x, yy, 0.875); g.rotation.z = rz; group.add(g); mesh(new THREE.PlaneGeometry(w, h), lm, 0, 0, 0.004, g).castShadow = false;
      for (const u of [-1, 1]) { rbox(g, w + 0.07, 0.05, 0.05, trim, 0, u * (h / 2 + 0.01), 0.01, 0.018); rbox(g, 0.05, h + 0.07, 0.05, trim, u * (w / 2 + 0.01), 0, 0.01, 0.018); }
      rbox(g, w, 0.022, 0.02, trim, 0, 0, 0.015, 0.007); rbox(g, 0.022, h, 0.02, trim, 0, 0, 0.015, 0.007); };
    const half = () => { mesh(withEdge(new THREE.TorusGeometry(0.2, 0.045, 10, 28, Math.PI), 0.4), trim, ax, y - 0.08, 0.885, group); mesh(new THREE.CircleGeometry(0.2, 24, 0, Math.PI), lm, ax, y - 0.08, 0.878, group).castShadow = false; rbox(group, 0.5, 0.06, 0.08, trim, ax, y - 0.1, 0.885, 0.022); rbox(group, 0.022, 0.2, 0.02, trim, ax, y + 0.01, 0.89, 0.007); };
    if (v === 1) pane(ax, y, 0.34, 0.27);
    else if (v === 2) half();
    else if (v === 3) pane(ax, y - 0.02, 0.22, 0.22, Math.PI / 4);
    else if (v === 4) { pane(ax - 0.15, y - 0.04, 0.17, 0.24); pane(ax + 0.17, y + 0.02, 0.17, 0.24, -0.05); }
    else { torus(group, 0.17, 0.045, trim, ax, y, 0.875); mesh(new THREE.CircleGeometry(0.165, 24), lm, ax, y, 0.868, group).castShadow = false; rbox(group, 0.34, 0.025, 0.025, trim, ax, y, 0.885, 0.008); rbox(group, 0.025, 0.34, 0.025, trim, ax, y, 0.885, 0.008); } }
  { const s = v % 2 ? -1 : 1; rbox(group, 0.07, 0.86, 0.46, door, s * 1.075, -0.38, 0.2, 0.025); ball(group, 0.033, M.pewter, s * 1.13, -0.38, 0.36); rbox(group, 0.34, 0.07, 0.62, enamel('#59434A', { rough: 0.7 }), s * 1.24, -0.84, 0.2, 0.02);
    tube(group, [[s * 1.38, -0.82, 0.48], [s * 1.38, -0.5, 0.48], [s * 1.38, -0.47, -0.06]], 0.018, M.iron);
    rbox(group, 0.05, 0.4, 0.34, trim, -s * 1.065, 0.14, -0.1, 0.02); const w = mesh(new THREE.PlaneGeometry(0.26, 0.32), K.glow('#FFE9DC', 0.9), -s * 1.094, 0.14, -0.1, group); w.rotation.y = -s * Math.PI / 2; rbox(group, 0.02, 0.32, 0.025, trim, -s * 1.098, 0.14, -0.1, 0.006);
    tube(group, [[-s * 1.11, 0.82, 0.55], [-s * 1.14, -0.5, 0.55], [-s * 1.2, -0.78, 0.6]], 0.035, M.iron); }
  // the chain: an iron strap over the ridge, an eye and the first links
  for (const z of [-0.5, 0.5]) tube(group, [[-0.6, 1.3, z], [-0.25, 1.70, z * 0.5], [0, 1.80, 0], [0.25, 1.70, z * 0.5], [0.6, 1.3, z]], 0.028, M.iron, { seg: 8 });
  torus(group, 0.12, 0.04, M.iron, 0, 1.90, 0);
  // boards torn off underneath, a broken pipe, weather down the face
  for (const [x, len, a, z] of [[-0.78, 0.24, 0.34, 0.45], [-0.52, 0.14, -0.2, 0.62], [0.18, 0.1, 0.55, 0.3], [0.72, 0.19, -0.42, 0.55]]) { const q = new THREE.Group(); q.position.set(x, -0.95, z); q.rotation.set(R() * 0.3 - 0.15, 0, a); group.add(q);
    rbox(q, 0.15, len, 0.045, enamel('#7D5F55', { rough: 0.68, coat: 0.05, under: '#c2a892' }), 0, -len / 2, 0, 0.012); for (const u of [-0.045, 0.02, 0.055]) rbox(q, 0.022, 0.07 + R() * 0.07, 0.04, enamel('#c2a892', { rough: 0.8, coat: 0, chips: 0 }), u, -len - 0.025, 0, 0.004).rotation.z = R() * 0.3 - 0.15; }
  tube(group, [[0.46, -0.9, 0.1], [0.46, -1.06, 0.2], [0.55, -1.16, 0.36], [0.72, -1.17, 0.42]], 0.05, M.iron, { seg: 12 }); torus(group, 0.057, 0.017, M.pewter, 0.72, -1.17, 0.42, 0, Math.PI / 2 + 0.3, 0);
  { const t = K.canvasTex(1024, 832, (g, w, h) => { const Q = rng(91 + v); for (let i = 0; i < 70; i++) { const x = Q() * w, y = Q() < 0.5 ? 0 : h * (0.55 + Q() * 0.3), l = 40 + Q() * Q() * 300, gr = g.createLinearGradient(0, y, 0, y + l); gr.addColorStop(0, `rgba(34,22,34,${0.15 + Q() * 0.35})`); gr.addColorStop(1, 'rgba(34,22,34,0)'); g.fillStyle = gr; g.fillRect(x, y, 3 + Q() * Q() * 24, l); }
      const gr = g.createLinearGradient(0, h * 0.7, 0, h); gr.addColorStop(0, 'rgba(24,14,26,0)'); gr.addColorStop(1, 'rgba(24,14,26,0.55)'); g.fillStyle = gr; g.fillRect(0, h * 0.7, w, h * 0.3); });
    const dm = new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.8 });
    for (const x of [-(1.05 + ox) / 2 - 0.035, (1.05 + ox) / 2 + 0.035]) { const d = mesh(new THREE.PlaneGeometry(0.3, 1.7), dm, x, 0, 0.787, group); d.castShadow = false; }
    const d = mesh(new THREE.PlaneGeometry(1.4, 0.3), dm, 0, -0.72, 0.787, group); d.castShadow = false; }
  { const lm = K.glow('#FFE9DC', 1.0), iron = M.iron;
    const pane = (x, y, z, w, h) => { mesh(new THREE.PlaneGeometry(w, h), lm, x, y, z, group).castShadow = false; for (const u of [-1, 1]) { rbox(group, w + 0.07, 0.045, 0.045, trim, x, y + u * h / 2, z + 0.008, 0.015); rbox(group, 0.045, h + 0.07, 0.045, trim, x + u * w / 2, y, z + 0.008, 0.015); } rbox(group, 0.022, h, 0.02, trim, x, y, z + 0.012, 0.006); };
    const slopedRoof = (w, x, y, z, d, a) => { const q = rbox(group, w, 0.09, d, roof, x, y, z, 0.03); q.rotation.z = a; return q; };
    const tiles = (x, y, z, w, a) => { for (let i = 0; i < 6; i++) rbox(group, w / 6 - 0.01, 0.03, 0.09, i % 4 === 3 ? trim : roof, x - w / 2 + (i + 0.5) * w / 6, y + Math.sin(a) * ((i + 0.5) * w / 6 - w / 2), z, 0.012).rotation.z = a; };
    if (v === 1) { rbox(group, 0.7, 0.98, 1.1, wall, 1.4, -0.46, 0.05, 0.05, 0.006, 4); slopedRoof(0.86, 1.45, 0.14, 0.05, 1.24, -0.3); tiles(1.45, 0.13, 0.66, 0.84, -0.3); pane(1.4, -0.38, 0.62, 0.32, 0.34); for (let y = -0.82; y < -0.02; y += 0.155) if (y < -0.62 || y > -0.16) rbox(group, 0.66, 0.13, 0.03, wall, 1.41, y, 0.6, 0.012); }
    if (v === 2) { rbox(group, 2.95, 0.1, 0.72, door, 0, -0.93, 1.02, 0.03); for (let i = 0; i <= 12; i++) { const x = -1.42 + i * 0.237; cyl(group, 0.022, 0.026, 0.3, trim, x, -0.74, 1.33, 10); } rbox(group, 2.92, 0.05, 0.06, trim, 0, -0.58, 1.33, 0.018); for (const x of [-1.42, 1.42]) { rbox(group, 0.05, 0.05, 0.68, trim, x, -0.58, 1.02, 0.018); tube(group, [[x * 0.96, -0.96, 1.3], [x * 0.75, -1.12, 0.7]], 0.03, iron); }
      tube(group, [[-0.34, 1.7, -0.2], [-0.34, 2.42, -0.2]], 0.018, iron); tube(group, [[-0.62, 2.3, -0.2], [-0.02, 2.3, -0.2]], 0.014, iron); const f = new THREE.Shape(); f.moveTo(0, 0.09); f.lineTo(0.26, 0); f.lineTo(0, -0.09); mesh(new THREE.ShapeGeometry(f), M.brick, -0.34, 2.42, -0.2, group); }
    if (v === 3) { cyl(group, 0.4, 0.4, 2.25, wall, 1.24, 0.05, 0.3, 36); for (const y of [-1.06, 1.18]) torus(group, 0.41, 0.045, trim, 1.24, y, 0.3, Math.PI / 2); cyl(group, 0.01, 0.56, 0.86, roof, 1.24, 1.64, 0.3, 36); for (const [r, y] of [[0.45, 1.34], [0.31, 1.55], [0.17, 1.77]]) torus(group, r, 0.03, roof, 1.24, y, 0.3, Math.PI / 2); ball(group, 0.06, M.pewter, 1.24, 2.1, 0.3); pane(1.24, 0.56, 0.71, 0.17, 0.38); pane(1.24, -0.22, 0.71, 0.17, 0.38); }
    if (v === 4) { rbox(group, 0.6, 0.46, 0.55, wall, 0.45, 1.38, 0.62, 0.035); slopedRoof(0.76, 0.45, 1.67, 0.66, 0.68, 0.14); pane(0.45, 1.36, 0.9, 0.32, 0.26);
      cyl(group, 0.25, 0.22, 0.62, enamel('#8a6a55', { rough: 0.6, coat: 0.1 }), -1.34, -0.5, 0.38, 24); for (const y of [-0.72, -0.28]) torus(group, 0.245, 0.022, iron, -1.34, y, 0.38, Math.PI / 2); tube(group, [[-1.1, -0.24, 0.38], [-1.04, -0.2, 0.3]], 0.03, iron);
      tube(group, [[-0.72, 1.2, -0.2], [-0.72, 2.0, -0.2], [-0.9, 2.18, -0.2], [-0.9, 2.42, -0.2]], 0.085, iron, { seg: 14 }); cyl(group, 0.14, 0.1, 0.1, M.pewter, -0.9, 2.46, -0.2); }
    if (v === 5) { for (const x of [-0.72, 0.72]) { rbox(group, 0.46, 0.46, 0.5, wall, x, 1.24, 0.72, 0.035); pane(x, 1.22, 0.985, 0.25, 0.27); slopedRoof(0.34, x - 0.13, 1.55, 0.74, 0.6, 0.55); slopedRoof(0.34, x + 0.13, 1.55, 0.74, 0.6, -0.55); }
      rbox(group, 0.42, 0.66, 0.72, wall, 1.24, 0.06, 0.34, 0.05); pane(1.25, 0.08, 0.71, 0.24, 0.36); slopedRoof(0.56, 1.3, 0.46, 0.34, 0.82, -0.28); tube(group, [[1.1, -0.55, 0.5], [1.36, -0.24, 0.5]], 0.03, iron); } }
  // bring it to size: 2.75 high from the lowest debris to the roof; some narrow and tall, some broad and low
  const [sx, sy] = [[1, 1], [0.9, 1.04], [1.04, 0.92], [0.84, 1.1], [1.08, 0.94], [0.96, 1.0]][v];
  group.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(group), unit = 2.75 / ((bb.max.y - bb.min.y) * sy);
  K.chain(group, [0, 1.99, 0], [0, 2.0 + (opts.chain ?? 1.4), 0], 1.45, M.iron);
  group.scale.set(sx * unit, sy * unit, unit);
  anchors.chainTop = anchor(group, 'chainTop', 0, 1.8, 0);
  anchors.window = anchor(group, 'window', 0, -0.62, 0.32);
  anchors.glass = anchor(group, 'glass', 0, 0.03, 0.72);
  const set = (pose = {}) => { const l = pose.light ?? 1; light.color.setScalar(l * 1.12); sideLight.color.set('#d9b4a6').multiplyScalar(0.55 * l); glass.visible = pose.glass ?? true; };
  set({});
  return { group: root, set, anchors, unit };
}

// ------------------------------------------------------------------ the town: instanced, hazed, swinging
export function buildTown(THREE, opts = {}) {
  const K = makeKit(THREE, opts), { anchor } = K, PAL = paletteOf(opts.palette), count = opts.count ?? 420, R = rng(opts.seed ?? 9), group = new THREE.Group();
  const haze = { uHaze: { value: new THREE.Color(opts.haze ?? PAL.haze) }, uEdge: { value: new THREE.Color(PAL.edge) }, uMid: { value: new THREE.Color(PAL.mid) }, uNear: { value: opts.hazeNear ?? 10 }, uDen: { value: opts.hazeDensity ?? 0.022 } };
  // distance haze that turns from night violet to deep ember with depth, and the glow from below on undersides
  const hazed = (m, keep = 0) => { m.onBeforeCompile = (s) => { Object.assign(s.uniforms, haze, { uKeep: { value: keep } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vDist; varying float vWy; varying float vDown;').replace('#include <project_vertex>', '#include <project_vertex>\nvDist = length(mvPosition.xyz);\n{ vec4 w = vec4(transformed,1.0); vec3 wn = normal;\n#ifdef USE_INSTANCING\n w = instanceMatrix*w; wn = mat3(instanceMatrix)*wn;\n#endif\n vWy = (modelMatrix*w).y; vDown = max(0.0, -normalize(mat3(modelMatrix)*wn).y); }');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uHaze, uEdge, uMid; uniform float uNear, uDen, uKeep; varying float vDist; varying float vWy; varying float vDown;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
      { float deep = smoothstep(0.0, -30.0, vWy);
        gl_FragColor.rgb *= 1.0 - 0.45*deep*(1.0 - uKeep);
        gl_FragColor.rgb += uMid*(0.05 + 0.8*diffuseColor.rgb)*vDown*(0.20 + 0.30*deep)*(1.0 - uKeep);
        float f = 1.0 - exp(-max(vDist - uNear, 0.0)*uDen); f += (1.0 - f)*0.4*smoothstep(-8.0, -45.0, vWy)*smoothstep(10.0, 34.0, vDist);
        vec3 hz = mix(uHaze, uEdge*0.75, smoothstep(3.0, -16.0, vWy)); hz = mix(hz, uMid*0.42, smoothstep(-18.0, -48.0, vWy));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, hz, f*(1.0 - uKeep)); }`); };
    m.customProgramCacheKey = () => 'town' + keep; return m; };
  const solidM = hazed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, envMap: K.env, envMapIntensity: 0.3 }));
  const litM = hazed(new THREE.MeshBasicMaterial({ vertexColors: true }), 0.42);
  const linkM = hazed(new THREE.MeshStandardMaterial({ color: K.col('#4C5270'), metalness: 0.6, roughness: 0.45, envMap: K.env }));

  // one low-cost house per variation, merged with vertex colours
  const merge = (parts) => { let n = 0; const gs = parts.map(([g, c]) => { const q = g.index ? g.toNonIndexed() : g; n += q.attributes.position.count; return [q, c]; });
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let o = 0;
    for (const [g, c] of gs) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); for (let i = 0; i < g.attributes.position.count; i++) C.set([c.r, c.g, c.b], (o + i) * 3); o += g.attributes.position.count; }
    const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('color', new THREE.BufferAttribute(C, 3)); out.computeBoundingSphere(); return out; };
  const C = (h, k = 1) => new THREE.Color(h).multiplyScalar(k);
  const geos = HOUSES.map((V, v) => {
    const r = rng(200 + v), solid = [], lit = [];
    const box = (list, w, h, d, c, x, y, z, bev = 0.03, rz = 0) => { const g = bev ? K.rboxG(w, h, d, bev) : new THREE.BoxGeometry(w, h, d); if (rz) g.rotateZ(rz); g.translate(x, y, z); list.push([g, c]); };
    box(solid, 2.1, 1.7, 1.5, C(V.wall), 0, 0, 0, 0.06);
    for (const s of [-1, 1]) box(solid, 0.13, 1.72, 0.13, C(V.trim), s * 1.02, 0, 0.73);
    for (let y = -0.62; y < 0.7; y += 0.31) box(solid, 2.08, 0.035, 0.02, C(V.wall, 0.66), 0, y, 0.753, 0);
    box(solid, 2.3, 0.13, 1.66, C('#59434A'), 0, -0.89, 0);
    // joists, braces and torn boards underneath: what is seen from below is not a flat slab
    for (const x of [-0.86, -0.3, 0.3, 0.86]) box(solid, 0.11, 0.1, 1.72, C('#35262f'), x + (r() - 0.5) * 0.08, -1.0, 0, 0);
    for (const [x, l, a] of [[-0.6, 0.3, 0.4], [0.45, 0.2, -0.5]]) box(solid, 0.12, l, 0.05, C('#6d5550'), x, -1.08 - l / 3, 0.45, 0, a);
    box(solid, 0.1, 0.1, 1.2, C('#2f2a36'), 0.6, -1.1, 0.1, 0);
    const g = new THREE.ExtrudeGeometry(roofShape(THREE, V.shape), { depth: 1.5, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1, curveSegments: 3 }); g.translate(0, 0.07, -0.75); solid.push([g, C(V.wall, 0.82)]);
    let pts = roofLine(V.shape); if (V.shape === 'shed') pts = pts.slice(1);
    for (let i = 0; i < pts.length - 1; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], len = Math.hypot(x1 - x0, y1 - y0); box(solid, len + 0.09, 0.11, 1.76, C(V.roof), (x0 + x1) / 2, (y0 + y1) / 2 + 0.12, 0, 0.03, Math.atan((y1 - y0) / (x1 - x0))); }
    box(solid, 0.24, 0.55, 0.24, C('#7C4A4E'), v % 2 ? -0.6 : 0.62, 1.45, -0.3);
    box(solid, 0.07, 0.86, 0.46, C(V.door), (v % 2 ? -1 : 1) * 1.07, -0.38, 0.2);
    box(solid, 0.09, 0.34, 0.09, C('#3A3A45'), 0, 1.85, 0);
    // windows: cream, never amber; a different arrangement per variation
    const win = [[[0, 0.02, 1.15, 0.95]], [[-0.48, 0.05, 0.56, 0.7], [0.48, 0.05, 0.56, 0.7]], [[0, 0.1, 0.9, 0.9]], [[-0.5, 0.3, 0.45, 0.45], [0.5, 0.3, 0.45, 0.45], [0.05, -0.35, 0.5, 0.4]], [[0.3, 0, 0.9, 0.7]], [[-0.45, -0.05, 0.6, 0.8], [0.52, 0.18, 0.42, 0.42]]][v];
    for (const [x, y, w, hh] of win) { box(solid, w + 0.16, hh + 0.16, 0.06, C(V.trim), x, y, 0.77); box(lit, w, hh, 0.02, C('#FFE9DC', 1.25), x, y, 0.805, 0);
      box(solid, 0.045, hh, 0.02, C('#6a4f58'), x + w * (r() - 0.5) * 0.3, y, 0.825, 0); box(solid, w, 0.045, 0.02, C('#6a4f58'), x, y + hh * 0.16, 0.825, 0);
      box(solid, w + 0.26, 0.08, 0.2, C(V.door), x, y - hh / 2 - 0.09, 0.82); }
    const d = new THREE.CircleGeometry(0.14, 10); d.translate(V.shape === 'shed' ? -0.35 : 0, 1.12, 0.81); lit.push([d, C('#FFE9DC', 0.95)]);
    box(lit, 0.02, 0.32, 0.26, C('#FFE9DC', 0.8), (v % 2 ? 1 : -1) * 1.075, 0.14, -0.1, 0);
    // the same outlines as the hero house, so that no two neighbours read alike
    const roofC = C(V.roof), wallC = C(V.wall), trimC = C(V.trim);
    const cone = (rt, rb, hh, c, x, y, z) => { const q = new THREE.CylinderGeometry(rt, rb, hh, 14); q.translate(x, y, z); solid.push([q, c]); };
    if (v === 1) { box(solid, 0.7, 0.98, 1.1, wallC, 1.4, -0.46, 0.05); box(solid, 0.86, 0.09, 1.24, roofC, 1.45, 0.14, 0.05, 0.02, -0.3); box(lit, 0.32, 0.34, 0.02, C('#FFE9DC', 1.1), 1.4, -0.38, 0.62, 0); }
    if (v === 2) { box(solid, 2.95, 0.1, 0.72, C(V.door), 0, -0.93, 1.02); for (let i = 0; i <= 8; i++) box(solid, 0.05, 0.32, 0.05, trimC, -1.42 + i * 0.355, -0.73, 1.33, 0); box(solid, 2.92, 0.05, 0.06, trimC, 0, -0.57, 1.33, 0); box(solid, 0.04, 0.72, 0.04, C('#3A3A45'), -0.34, 2.06, -0.2, 0); box(solid, 0.6, 0.03, 0.03, C('#3A3A45'), -0.32, 2.3, -0.2, 0); }
    if (v === 3) { cone(0.4, 0.4, 2.25, wallC, 1.24, 0.05, 0.3); cone(0.01, 0.56, 0.86, roofC, 1.24, 1.62, 0.3); for (const y of [0.56, -0.22]) box(lit, 0.17, 0.38, 0.02, C('#FFE9DC', 1.15), 1.24, y, 0.71, 0); }
    if (v === 4) { box(solid, 0.6, 0.46, 0.55, wallC, 0.45, 1.38, 0.62); box(solid, 0.76, 0.09, 0.68, roofC, 0.45, 1.67, 0.66, 0.02, 0.14); box(lit, 0.32, 0.26, 0.02, C('#FFE9DC', 1.1), 0.45, 1.36, 0.905, 0); cone(0.25, 0.22, 0.62, C('#8a6a55'), -1.34, -0.5, 0.38); box(solid, 0.17, 1.2, 0.17, C('#3A3A45'), -0.75, 1.8, -0.2); }
    if (v === 5) { for (const x of [-0.72, 0.72]) { box(solid, 0.46, 0.46, 0.5, wallC, x, 1.24, 0.72); for (const u of [-1, 1]) box(solid, 0.34, 0.07, 0.6, roofC, x + u * 0.13, 1.55, 0.74, 0, -u * 0.55); box(lit, 0.25, 0.27, 0.02, C('#FFE9DC', 1.1), x, 1.22, 0.98, 0); } box(solid, 0.42, 0.66, 0.72, wallC, 1.24, 0.06, 0.34); box(lit, 0.24, 0.36, 0.02, C('#FFE9DC', 1.1), 1.25, 0.08, 0.71, 0); }
    // lit rooms are never a blank pane: curtains, a lamp, somebody or something inside
    const curtain = [C('#C98F86', 0.95), C('#8FA88C', 0.95), C('#C48F9C', 0.95), C('#9A86B0', 0.95), C('#86A0C0', 0.95), C('#A8505A', 0.95)][v], shade = C('#6e4c5c');
    const disc = (r, c, x, y, z = 0.822, sx = 1, sy = 1) => { const q = new THREE.CircleGeometry(r, 12); q.scale(sx, sy, 1); q.translate(x, y, z); lit.push([q, c]); };
    win.forEach(([x, y, w, hh], k) => { const z = 0.822;
      for (const u of [-1, 1]) if (!(v === 4 && u < 0)) { const q = new THREE.Shape(); q.moveTo(0, hh / 2); q.lineTo(-u * w * 0.36, hh / 2); q.quadraticCurveTo(-u * w * 0.08, hh * 0.05, -u * w * 0.16, -hh / 2); q.lineTo(0, -hh / 2); const g2 = new THREE.ShapeGeometry(q, 6); g2.translate(x + u * w / 2, y, z); lit.push([g2, curtain]); }
      if (k === 0) { if (v === 1) { disc(0.1, shade, x + 0.12, y - 0.04, z + 0.004); disc(0.16, shade, x + 0.12, y - hh / 2 + 0.06, z + 0.003, 1, 0.9); }
        if (v === 2) { disc(0.1, C('#5f7d68'), x + 0.05, y - hh * 0.22, z + 0.004, 1.2, 0.9); box(lit, 0.12, 0.1, 0.004, C('#8a5a56'), x + 0.05, y - hh * 0.4, z + 0.004, 0); }
        if (v === 3 || v === 0) { box(lit, 0.035, hh * 0.5, 0.004, shade, x - w * 0.16, y - hh * 0.25, z + 0.004, 0); disc(0.11, C('#FFF6E8', 1.5), x - w * 0.16, y + hh * 0.03, z + 0.006, 1, 0.75); }
        if (v === 4) for (const [dx, c] of [[-0.18, '#8A4038'], [0.02, '#E4DED0'], [0.2, '#3F5A78']]) box(lit, 0.13, 0.17, 0.004, C(c, 0.8), x + dx, y + hh * 0.18, z + 0.004, 0);
        if (v === 5) { disc(0.09, shade, x, y - hh / 2 + 0.09, z + 0.004, 1, 1.15); disc(0.055, shade, x - 0.02, y - hh / 2 + 0.22, z + 0.005); } } });
    return [merge(solid), merge(lit)];
  });

  // layout: loose clusters on ragged rings around a clear middle, several depths, never a grid
  const houses = [], clear = opts.clear ?? 10;
  for (let guard = 0; houses.length < count && guard < count * 60; guard++) {
    const a = R() * TAU, u = R(), r = clear + Math.pow(u, 1.5) * 105, y = -30 + Math.pow(R(), 0.95) * 52 + 4 * Math.sin(a * 3 + r * 0.2);
    const pos = [Math.sin(a) * r, y, Math.cos(a) * r - 4], scale = 0.62 + R() * R() * 0.75;
    if (houses.some((h) => Math.hypot(h.pos[0] - pos[0], (h.pos[1] - pos[1]) * 0.8, h.pos[2] - pos[2]) < 2.7 * (h.scale + scale))) continue;
    const near = houses.map((h) => [Math.hypot(h.pos[0] - pos[0], h.pos[1] - pos[1], h.pos[2] - pos[2]), h.variant]).sort((p, q) => p[0] - q[0]).slice(0, 4).map((q) => q[1]);
    const free = [0, 1, 2, 3, 4, 5].filter((k) => !near.includes(k));
    const chance = R() < (opts.lit ?? 0.42), close = (opts.cameras ?? [[0, 1, 5]]).some((c) => Math.hypot(pos[0] - c[0], pos[1] - c[1], pos[2] - c[2]) < (opts.litNear ?? 30));
    houses.push({ pos, scale, variant: free[Math.floor(R() * free.length)], lit: close || chance, yaw: (R() - 0.5) * 0.9 + (R() < 0.7 ? -Math.sin(a) * 0.7 : 0), length: 3 + Math.pow(R(), 1.6) * 22, w: 0.97 + R() * 0.06, ph: R() * TAU, lean: (R() - 0.5) * 0.09 });
  }
  const n = houses.length, per = Array(6).fill(0); houses.forEach((h) => { h.slot = per[h.variant]++; });
  const meshes = geos.map(([s, l], v) => [new THREE.InstancedMesh(s, solidM, Math.max(1, per[v])), new THREE.InstancedMesh(l, litM, Math.max(1, per[v]))]);
  meshes.forEach(([a, b], v) => { for (const m of [a, b]) { m.count = per[v]; m.frustumCulled = false; group.add(m); } });
  meshes.forEach(([, l], v) => { if (!per[v]) return; houses.filter((h) => h.variant === v).forEach((h) => l.setColorAt(h.slot, h.lit ? new THREE.Color(1, 1, 1) : new THREE.Color(0.17, 0.15, 0.2))); });
  // washing lines strung between near neighbours, with little enamel things pegged on them: they give the town its scale
  const pairs = []; { const used = new Set(); for (let i = 0; i < n && pairs.length < 46; i++) { if (used.has(i)) continue; let best = -1, bd = 9;
      for (let j = 0; j < n; j++) { const p = houses[i].pos, q = houses[j].pos, d = Math.hypot(p[0] - q[0], p[2] - q[2]); if (j !== i && !used.has(j) && Math.abs(p[1] - q[1]) < 3 && d < bd) { bd = d; best = j; } }
      if (best >= 0) { pairs.push([i, best]); used.add(i); used.add(best); } } }
  const NS = 10, wire = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 5), linkM, Math.max(1, pairs.length * NS)), pegM = hazed(new THREE.MeshStandardMaterial({ roughness: 0.4, envMap: K.env, envMapIntensity: 0.3 }));
  const pegs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.3, 0.03), pegM, Math.max(1, pairs.length * 5));
  for (let i = 0; i < pairs.length * 5; i++) pegs.setColorAt(i, K.col(['#D9D4C7', '#7F93AE', '#8A4038', '#557F80', '#A07C92'][Math.floor(R() * 5)]));
  wire.count = pairs.length * NS; pegs.count = pairs.length * 5; wire.frustumCulled = pegs.frustumCulled = false; group.add(wire, pegs);
  const where = houses.map(() => new THREE.Vector3()), P0 = new THREE.Vector3(), P1 = new THREE.Vector3();
  // the nearest houses to the point of interest are built in full: real rooms, curtains, shutters, tiles
  const heroes = new Map();
  { const f = opts.focus ?? opts.cameras?.[0] ?? [0, 1, 5];
    houses.map((h, i) => [Math.hypot(h.pos[0] - f[0], h.pos[1] - f[1], h.pos[2] - f[2]), i]).sort((a, b) => a[0] - b[0]).slice(0, opts.heroes ?? 3).forEach(([, i]) => {
      const part = buildHouse(THREE, { env: K.env, variant: houses[i].variant, chain: 0.3, loved: false }); part.set({ light: 0.9 }); group.add(part.group); heroes.set(i, part); }); }
  if (opts.sky ?? true) { const Q = rng(5), P = []; for (let i = 0; i < 700; i++) { const a = Q() * TAU, y = -0.05 + Q() * 1.0, r = Math.sqrt(Math.max(0, 1 - y * y)); P.push(Math.sin(a) * r * 260, y * 260, Math.cos(a) * r * 260); }
    const st = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(P, 3)), new THREE.PointsMaterial({ color: K.col('#8f96c0'), size: 1.6, sizeAttenuation: false, depthWrite: false })); st.frustumCulled = false; group.add(st); }
  const cloudM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { seed: { value: 1 } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec2 v; ${NOISE} void main(){ vec3 p = vec3(v*vec2(3.0,9.0), 0.3); float n = sN(p)*0.55 + sN(p*2.3)*0.3 + sN(p*5.1)*0.15; float a = smoothstep(0.45,0.8,n)*(1.0-smoothstep(0.2,0.5,abs(v.x-0.5)))*(1.0-smoothstep(0.15,0.5,abs(v.y-0.5)));
      gl_FragColor = vec4(vec3(0.16,0.17,0.32), a*0.55); }` });

  // chains: real links near, longer and fewer links far away
  let total = 0; houses.forEach((h) => { const d = Math.hypot(h.pos[0], h.pos[2]); h.pitch = (d < 20 ? 0.24 : d < 38 ? 0.45 : 0.9) * h.scale; h.links = Math.ceil((h.length + 7) / h.pitch); h.first = total; total += h.links; });
  const lg = new THREE.TorusGeometry(0.1, 0.028, 4, 8); lg.scale(1, 1.55, 1);
  const links = new THREE.InstancedMesh(lg, linkM, total); links.frustumCulled = false; group.add(links);

  // the broken moon
  const moon = new THREE.Group(); moon.position.set(...(opts.moonPos ?? [-17, 40, -96])); group.add(moon);
  { const MR = opts.moonR ?? 8.5;
    const nz = (x, y, z) => Math.sin(x * 1.7 + 2 * Math.sin(y * 2.3)) * Math.sin(y * 1.9 + z) * Math.sin(z * 2.1 + x * 0.7);
    const craters = Array.from({ length: 70 }, () => ({ c: new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), r: 0.035 + R() * R() * R() * 0.3 }));
    const shade = (d) => { let k = 0.80 + 0.13 * nz(d.x * 3, d.y * 3, d.z * 3) + 0.08 * nz(d.x * 9, d.y * 9, d.z * 9), h = 0;
      for (const c of craters) { const q = d.distanceTo(c.c) / c.r; if (q < 1) { k -= 0.27 * (1 - q * q); h -= 0.03 * c.r * (1 - q * q); } else if (q < 1.25) { k += 0.12 * (1 - (q - 1) * 4); h += 0.008 * c.r; } } return [k, h]; };
    const L = new THREE.Vector3(-0.55, 0.45, 0.7).normalize();
    const moonMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexColors: true, uniforms: { L: { value: L } },
      vertexShader: 'varying vec3 c; varying vec3 n; void main(){ c = color; n = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec3 c; varying vec3 n; uniform vec3 L; void main(){ vec3 m = normalize(n)*(gl_FrontFacing ? 1.0 : -1.0); float d = max(dot(m, L), 0.0); gl_FragColor = vec4(c*(0.085 + 0.75*pow(d,0.8)), 1.0); }` });
    // one great break along a jagged circle; both sides share the same rim, and each is closed by its rock face
    const axis = new THREE.Vector3(0.74, 0.46, 0.49).normalize(), e1 = new THREE.Vector3(0, 1, 0).cross(axis).normalize(), e2 = axis.clone().cross(e1);
    const rimAng = (t) => 1.02 + 0.055 * Math.sin(3 * t + 1) + 0.04 * Math.sin(7 * t) + 0.022 * Math.sin(17 * t + 2) + 0.012 * Math.sin(41 * t);
    const dirAt = (phi, t) => axis.clone().multiplyScalar(Math.cos(phi)).addScaledVector(e1, Math.sin(phi) * Math.cos(t)).addScaledVector(e2, Math.sin(phi) * Math.sin(t));
    const sheetGeo = (nu, nv, at) => { const P = [], C_ = [], I = [];
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const [p, c] = at(i / nu, j / nv * TAU); P.push(p.x, p.y, p.z); C_.push(...c); }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C_, 3)); g.setIndex(I); g.computeVertexNormals(); return g; };
    const skin = (from, to) => (u, t) => { const d = dirAt(lerp(from(t), to(t), u), t), [k, h] = shade(d); return [d.multiplyScalar(MR * (1 + h)), [k * 0.80, k * 0.84, k * 0.98]]; };
    const face = (sign) => (u, t) => { const rim = dirAt(rimAng(t), t), [, h] = shade(rim); rim.multiplyScalar(MR * (1 + h)); const mid = axis.clone().multiplyScalar(MR * Math.cos(1.02));
      const p = mid.lerp(rim, u), rough = (nz(p.x * 0.9, p.y * 0.9, p.z * 0.9) + 0.5 * nz(p.x * 2.6, p.y * 2.6, p.z * 2.6)) * (1 - Math.pow(u, 6));
      p.addScaledVector(axis, MR * 0.07 * rough);
      const strata = 0.34 + 0.07 * Math.sin(u * 23 + 2 * nz(p.x, p.y, p.z)) + 0.16 * rough + (u > 0.955 ? 0.22 : 0); return [p, [strata * 0.92, strata * 0.82, strata * 0.98]]; };
    const body = new THREE.Group(), piece = new THREE.Group(); moon.add(body, piece);
    const orient = (g) => { const m = new THREE.Mesh(g, moonMat); return m; };
    body.add(orient(sheetGeo(110, 200, skin(rimAng, () => Math.PI))), orient(sheetGeo(34, 200, face(1))));
    piece.add(orient(sheetGeo(70, 200, skin(() => 0, rimAng))), orient(sheetGeo(34, 200, face(-1))));
    piece.position.copy(axis).multiplyScalar(MR * 0.27).addScaledVector(e2, -MR * 0.05); piece.quaternion.setFromAxisAngle(e1, 0.07);
    // a few pieces of it, still drifting in the gap
    for (let i = 0; i < 22; i++) { const t = R() * TAU, far = R(), d = dirAt(0.9 + R() * 0.25, t), s = MR * (0.018 + R() * R() * R() * 0.085), g = new THREE.IcosahedronGeometry(s, 1), a = g.attributes.position, cc = new Float32Array(a.count * 3);
      for (let k = 0; k < a.count; k++) { const q = 1 + 0.45 * nz(a.getX(k) * 7 / s, a.getY(k) * 7 / s + i, a.getZ(k) * 7 / s); a.setXYZ(k, a.getX(k) * q, a.getY(k) * q * 0.75, a.getZ(k) * q); cc.set([0.55, 0.55, 0.68], k * 3); }
      g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); const m = new THREE.Mesh(g, moonMat); m.position.copy(d).multiplyScalar(MR * (1.0 + far * 0.16)).addScaledVector(axis, MR * 0.13 * R()); m.rotation.set(R() * 6, R() * 6, 0); moon.add(m); }
    const haloM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 v; void main(){ v = uv*2.0-1.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec2 v; void main(){ float a = pow(max(0.0,1.0-length(v)), 2.2); gl_FragColor = vec4(vec3(0.16,0.22,0.46)*a, 1.0); }' });
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(MR * 5.4, MR * 5.4), haloM); halo.position.z = -MR * 1.1; moon.add(halo); }
  for (const [x, y, w, h] of [[-6, -3, 46, 12], [9, 5, 34, 7]]) { const c = new THREE.Mesh(new THREE.PlaneGeometry(w, h), cloudM); c.position.set(x, y, 6); moon.add(c); }
  const anchors = { moon: anchor(moon, 'moon', 0, 0, 0) };

  // below: a glow that runs white, gold, coral, ember; banks of lit haze at three depths; rising embers
  const furnace = new THREE.Group(), tU = { value: 0 }; group.add(furnace);
  { const at = opts.furnaceAt ?? [0, -78, -55], col = (h) => ({ value: new THREE.Color(h) });
    const U = { t: tU, hot: col(PAL.hot), gold: col(PAL.gold), on: col(PAL.on), mid: col(PAL.mid), edge: col(PAL.edge) };
    const vert = 'varying vec2 p; void main(){ p = uv*2.0-1.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }';
    const flat = (R_, y, frag, extra = {}, x = at[0], z = at[2]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * R_, 2 * R_).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, ...extra }, vertexShader: vert, fragmentShader: `varying vec2 p; uniform float t; uniform vec3 hot, gold, on, mid, edge; ${NOISE} ${frag}` })); m.position.set(x, y, z); furnace.add(m); return m; };
    flat(150, at[1], `void main(){ float r = length(p)*150.0, a = atan(p.y, p.x); float sw = a + 34.0/(r + 10.0) - t*0.02;
      vec3 q = vec3(cos(sw)*r*0.075, sin(sw)*r*0.075, r*0.02); float n = sN(q)*0.55 + sN(q*2.4)*0.3 + sN(q*5.3)*0.15; float streak = sN(vec3(r*0.33, cos(sw)*2.0, sin(sw)*2.0));
      float lane = smoothstep(0.30, 0.66, sN(vec3(cos(sw*2.0 + r*0.05)*2.2, sin(sw*2.0 + r*0.05)*2.2, r*0.11)));
      vec3 c = edge*(0.06 + 0.5*n*n);
      c = mix(c, edge*(0.5 + 1.1*n), smoothstep(100.0, 62.0, r + (n - 0.5)*50.0));
      c = mix(c, mid*(0.25 + 0.95*n), smoothstep(62.0, 30.0, r + (n - 0.5)*36.0));
      c *= 0.45 + 0.75*lane;                                            // dark lanes wind inward
      c = mix(c, on*(0.45 + 0.75*streak), smoothstep(34.0, 19.0, r + (n - 0.5)*18.0)*(0.35 + 0.65*streak));
      c = mix(c, gold, smoothstep(21.0, 14.0, r + (streak - 0.5)*10.0));
      c += hot*1.6*exp(-pow((r - 11.0)/1.3, 2.0)) + gold*0.5*exp(-pow((r - 14.0)/4.0, 2.0));
      c *= smoothstep(8.6, 10.2, r);                                   // the shadow: the only true black
      gl_FragColor = vec4(c*0.85, 1.0 - smoothstep(105.0, 148.0, r)); }`);
    for (const [y, R_, k, seed, dk] of [[-58, 120, 0.85, 3.1, 0.5], [-42, 105, 0.8, 9.7, 0.3], [-27, 95, 0.55, 17.3, 0.16]]) flat(R_, y, `uniform float k, seed, dk; void main(){ float r = length(p); vec3 q = vec3(p*vec2(3.2, 5.0) + seed, seed) + vec3(t*0.015, 0.0, 0.0);
      float n = sN(q)*0.55 + sN(q*2.2)*0.3 + sN(q*4.9)*0.15; float a = smoothstep(0.46, 0.78, n)*(1.0 - smoothstep(0.55, 1.0, r))*smoothstep(0.05, 0.25, r);
      float top = sN(q*2.2 + vec3(0.0, 0.35, 0.0))*0.6 + sN(q*4.9 + vec3(0.0, 0.7, 0.0))*0.4;                // banks: dark bodies with a lit lip
      vec3 c = mix(edge*dk, mid*0.55, smoothstep(0.56, 0.80, n)*smoothstep(0.62, 0.35, top));
      gl_FragColor = vec4(c, a*k); }`, { k: { value: k }, seed: { value: seed }, dk: { value: dk } });
    const Q = rng(33), N = opts.embers ?? 1500, P = new Float32Array(N * 3), D = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const a = Q() * TAU, r = 3 + Math.pow(Q(), 0.7) * 70; P.set([Math.sin(a) * r, Q(), Math.cos(a) * r - 14], i * 3); D.set([Q(), Q(), Q()], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('seed', new THREE.BufferAttribute(D, 3));
    const em = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, h: { value: 960 } },
      vertexShader: `attribute vec3 seed; uniform float t, h; varying float k, warm; void main(){ float u = fract(position.y + t*(0.008 + 0.016*seed.x)); vec3 q = vec3(position.x, -56.0 + u*62.0, position.z);
        q.x += sin(t*(0.5 + seed.y) + seed.z*30.0 + u*19.0)*(0.5 + seed.y); q.z += cos(t*(0.4 + seed.z) + seed.x*30.0 + u*23.0)*(0.4 + seed.z);
        vec4 m = modelViewMatrix*vec4(q,1.0); gl_Position = projectionMatrix*m; float big = seed.z*seed.z*seed.z; gl_PointSize = clamp((0.05 + 0.2*big)*h*0.9/max(-m.z, 1.0), 1.2, h*0.012);
        k = (1.0 - u*u)*smoothstep(0.0, 0.08, u)*(0.35 + 0.65*seed.y); warm = seed.x; }`,
      fragmentShader: `uniform vec3 mid, on; varying float k, warm; void main(){ float r = length(gl_PointCoord*2.0 - 1.0); gl_FragColor = vec4(mix(mid*1.4, on, warm*warm)*k*smoothstep(1.0, 0.15, r), 1.0); }` });
    const pts = new THREE.Points(g, em); pts.frustumCulled = false; const size = new THREE.Vector2(); pts.onBeforeRender = (r) => { const rt = r.getRenderTarget(); if (rt) size.set(rt.width, rt.height); else r.getDrawingBufferSize(size); em.uniforms.h.value = size.y; }; furnace.add(pts); }

  const O = new THREE.Object3D(), D = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
  const set = (pose = {}) => {
    const t = pose.t ?? 0, sw = pose.swing ?? 0.035;
    for (let i = 0; i < n; i++) {
      const h = houses[i];
      const a = h.lean + (typeof sw === 'number' ? sw * Math.sin(t * h.w * 5.46 / Math.sqrt(h.length) + h.ph) : typeof sw === 'function' ? sw(i, h) : (sw[i] ?? 0));
      const top = 1.85 * h.scale, L = h.length + top, ax = h.pos[0], ay = h.pos[1] + L, az = h.pos[2], s = Math.sin(a), c = Math.cos(a);
      O.position.set(ax + s * L, ay - c * L, az); O.rotation.set(0, h.yaw, a, 'ZYX'); O.scale.setScalar(h.scale); O.updateMatrix();
      where[i].set(O.position.x, O.position.y - 0.9 * h.scale, O.position.z);
      const hero = heroes.get(i);
      if (hero) { hero.group.position.copy(O.position); hero.group.rotation.copy(O.rotation); hero.group.scale.setScalar(h.scale / hero.unit * 0.97); O.scale.setScalar(0); O.updateMatrix(); }
      const [ms, ml] = meshes[h.variant]; ms.setMatrixAt(h.slot, O.matrix); ml.setMatrixAt(h.slot, O.matrix);
      // links from the roof eye up to the anchor, and on up into the dark
      dir.set(-s, c, 0);
      for (let k = 0; k < h.links; k++) { const d = k * h.pitch + h.pitch * 0.5;
        D.position.set(ax + s * (L - top - d), ay - c * (L - top - d), az); D.quaternion.setFromUnitVectors(up, dir); D.rotateY(k % 2 ? 1.45 : 0.15);
        const z = h.pitch / 0.25; D.scale.set(Math.min(z, 1.25 * h.scale), z, Math.min(z, 1.25 * h.scale)); D.updateMatrix(); links.setMatrixAt(h.first + k, D.matrix); }
    }
    pairs.forEach(([i, j], k) => { const at = (u, out) => out.lerpVectors(where[i], where[j], u).setY(lerp(where[i].y, where[j].y, u) - 0.8 * Math.sin(Math.PI * u));
      for (let q = 0; q < NS; q++) { at(q / NS, P0); at((q + 1) / NS, P1); D.position.lerpVectors(P0, P1, 0.5); dir.subVectors(P1, P0); const L = dir.length(); D.quaternion.setFromUnitVectors(up, dir.normalize()); D.scale.set(1, L, 1); D.updateMatrix(); wire.setMatrixAt(k * NS + q, D.matrix); }
      for (let q = 0; q < 5; q++) { at(0.17 + q * 0.155 + 0.03 * Math.sin(k * 3 + q * 5), P0); D.position.copy(P0); D.position.y -= 0.17; D.rotation.set(0, 0, 0.14 * Math.sin(t * 1.7 + k + q * 2)); D.scale.set(0.8 + 0.4 * ((q * 7 + k) % 3) / 2, 0.7 + 0.5 * ((q + k) % 2), 1); D.updateMatrix(); pegs.setMatrixAt(k * 5 + q, D.matrix); } });
    wire.instanceMatrix.needsUpdate = pegs.instanceMatrix.needsUpdate = true;
    meshes.forEach(([a, b]) => { a.instanceMatrix.needsUpdate = b.instanceMatrix.needsUpdate = true; });
    links.instanceMatrix.needsUpdate = true; moon.visible = pose.moon ?? true; furnace.visible = pose.furnace ?? true; tU.value = t;
  };
  set({});
  return { group, set, anchors, houses };
}

// ------------------------------------------------------------------ hand props
export function buildProps(THREE, opts = {}) {
  const K = makeKit(THREE, opts), { M, mesh, rbox, tube, ball, cyl, torus, lathe, withEdge, enamel } = K;
  const group = new THREE.Group(), part = () => { const g = new THREE.Group(); group.add(g); return g; };

  // ---- safe
  const safe = (() => { const g = part(), body = enamel('#46505E', { rough: 0.35, under: '#9aa0a8' }), face = enamel('#7A8CA4', { rough: 0.3 }), silver = new THREE.MeshPhysicalMaterial({ color: K.col('#D5DBE2'), metalness: 0.95, roughness: 0.27, envMap: K.env }), R = rng(3);
    rbox(g, 0.48, 0.48, 0.06, body, 0, 0, -0.19, 0.025); for (const s of [-1, 1]) { rbox(g, 0.06, 0.48, 0.38, body, s * 0.21, 0, 0.02, 0.025); rbox(g, 0.48, 0.06, 0.38, body, 0, s * 0.21, 0.02, 0.025); }
    for (const s of [-1, 1]) for (const u of [-1, 1]) { rbox(g, 0.09, 0.05, 0.09, M.iron, s * 0.17, u * 0.262, 0.12 * s, 0.018); rivets(K, g, [[s * 0.2, u * 0.2, 0.212]], 0.016); }
    const hinge = new THREE.Group(); hinge.position.set(-0.19, 0, 0.215); g.add(hinge);
    rbox(hinge, 0.38, 0.38, 0.05, face, 0.19, 0, 0.012, 0.022);
    for (const u of [-0.15, 0.15]) rbox(hinge, 0.34, 0.022, 0.008, M.china, 0.19, u, 0.04, 0.003);   // painted lines that catch the lamp
    torus(hinge, 0.103, 0.011, M.china, 0.135, 0.02, 0.042);
    for (const x of [-0.235, 0.235]) for (const y of [-0.235, 0.235]) ball(g, 0.036, M.nickel, x, y, 0.19, 1, 1, 0.8, 12);
    // coins that never went back in, stacked on the lid
    { const top = withEdge(new THREE.CylinderGeometry(0.038, 0.038, 0.011, 20), 0.3); for (const [x, n, z] of [[-0.1, 6, 0.05], [-0.01, 3, 0.1], [0.11, 9, -0.02]]) for (let i = 0; i < n; i++) mesh(top, silver, x + 0.006 * Math.sin(i * 2.7), 0.246 + i * 0.0115, z, g); }
    for (const y of [-0.12, 0.12]) cyl(hinge, 0.022, 0.022, 0.085, M.pewter, -0.008, y, 0.03, 12);
    cyl(hinge, 0.078, 0.086, 0.035, M.nickel, 0.135, 0.02, 0.052).rotation.x = Math.PI / 2; cyl(hinge, 0.038, 0.045, 0.045, M.iron, 0.135, 0.02, 0.075).rotation.x = Math.PI / 2; rbox(hinge, 0.012, 0.035, 0.012, M.china, 0.135, 0.075, 0.073, 0.004);
    for (let i = 0; i < 12; i++) rbox(hinge, 0.006, 0.02, 0.006, M.ink, 0.135 + Math.sin(i / 12 * TAU) * 0.062, 0.02 + Math.cos(i / 12 * TAU) * 0.062, 0.071, 0.002).rotation.z = -i / 12 * TAU;
    for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.5; tube(hinge, [[0.30, 0.02, 0.06], [0.30 + Math.cos(a) * 0.06, 0.02 + Math.sin(a) * 0.06, 0.08]], 0.01, M.nickel, { n: 6 }); ball(hinge, 0.017, M.nickel, 0.30 + Math.cos(a) * 0.065, 0.02 + Math.sin(a) * 0.065, 0.082); }
    ball(hinge, 0.024, M.nickel, 0.30, 0.02, 0.06);
    const sticker = rbox(hinge, 0.09, 0.055, 0.004, M.paper, 0.11, -0.12, 0.04, 0.002); sticker.rotation.z = 0.12;
    const coins = new THREE.Group(); g.add(coins); const cg = withEdge(new THREE.CylinderGeometry(0.025, 0.025, 0.007, 20), 0.3);
    const spill = []; for (let i = 0; i < 30; i++) { const o = mesh(cg, silver, 0, 0, 0, coins);
      if (i < 18) { const st = i % 5, k = Math.floor(i / 5); o.position.set(-0.11 + st * 0.052 + (R() - 0.5) * 0.012, -0.175 + k * 0.0073, 0.02 + (st % 2) * 0.07); }
      else { o.position.set((R() - 0.4) * 0.4, -0.236 + R() * 0.008, 0.26 + R() * R() * 0.3); o.rotation.set((R() - 0.5) * 0.35, R(), (R() - 0.5) * 0.35); spill.push(o); } }
    const roller = mesh(cg, silver, 0.1, -0.215, 0.36, coins);
    // the corner that lands first gets pushed in
    const shell = g.children.filter((o) => o.isMesh).map((o) => { o.geometry = o.geometry.clone(); return [o, Float32Array.from(o.geometry.attributes.position.array)]; });
    const set = (p = {}) => { hinge.rotation.y = -(p.door ?? 0) * 2.0; spill.forEach((o, i) => { o.visible = i < Math.round((p.coins ?? 0) * spill.length); });
      roller.visible = p.roll !== undefined; const r = p.roll ?? 0; roller.position.x = 0.1 + r; roller.rotation.set(Math.PI / 2, 0, 0); roller.rotateX(0); roller.rotateY(-r / 0.025);
      const d = p.dent ?? 0; for (const [o, base] of shell) { const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i++) { const x = base[i * 3] + o.position.x, y = base[i * 3 + 1] + o.position.y, z = base[i * 3 + 2] + o.position.z, k = d * Math.max(0, 1 - Math.hypot(x - 0.24, y - 0.24, z - 0.21) / 0.2) * 0.07;
        a.setXYZ(i, base[i * 3] - k, base[i * 3 + 1] - k, base[i * 3 + 2] - k * 0.6); } a.needsUpdate = true; } };
    set({}); return { group: g, set }; })();

  // ---- cake: hand made, one candle
  const cake = (() => { const g = part(), R = rng(8), body = new THREE.Group(); g.add(body);
    const sponge = enamel('#C9948C', { rough: 0.75, coat: 0, chips: 0, scale: 4, grime: 0.5 }), ice = enamel('#F1E9E4', { rough: 0.3, coat: 0.5, chips: 0, grime: 0.15, scratch: 0 }), jam = enamel('#8E3A48', { rough: 0.2, coat: 0.8, chips: 0, scale: 5 });
    lathe(body, [[0.001, -0.1], [0.2, -0.1], [0.245, -0.092], [0.262, -0.075], [0.245, -0.072], [0.2, -0.082], [0.001, -0.082]], M.china, 0, 0, 0, 56, 0.55);
    cyl(body, 0.183, 0.19, 0.062, sponge, 0, -0.051, 0, 48); cyl(body, 0.192, 0.192, 0.016, jam, 0.004, -0.014, 0, 48); cyl(body, 0.181, 0.186, 0.064, sponge, 0.006, 0.024, 0.004, 48);
    // icing: a lathe whose skirt drips unevenly down the side
    { const geo = new THREE.LatheGeometry([[0.001, 0.092], [0.09, 0.094], [0.165, 0.09], [0.19, 0.079], [0.197, 0.06], [0.196, 0.04], [0.188, 0.034]].map((q) => new THREE.Vector2(...q)), 120), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = p.getY(i), a = Math.atan2(x, z); if (y < 0.065) { const d = Math.pow(Math.max(0, Math.sin(a * 7 + Math.sin(a * 3) * 2)), 6) * 0.06 + Math.pow(Math.max(0, Math.sin(a * 4 + 1)), 8) * 0.04; p.setY(i, y - d * clamp((0.065 - y) / 0.03)); } }
      geo.computeVertexNormals(); withEdge(geo, 0); const m = ice.clone(); m.onBeforeCompile = ice.onBeforeCompile; m.customProgramCacheKey = ice.customProgramCacheKey; m.side = THREE.DoubleSide; mesh(geo, m, 0.005, 0, 0.003, body); }
    for (let a = 0.2; a < TAU;) { const r = 0.017 + R() * 0.008; ball(body, r, ice, Math.sin(a) * 0.162, 0.094 + R() * 0.004, Math.cos(a) * 0.162, 1, 0.85 + R() * 0.3, 1, 14); ball(body, r * 0.45, ice, Math.sin(a) * 0.162, 0.094 + r * 0.95, Math.cos(a) * 0.162, 1, 1.3, 1, 8); a += 0.36 + R() * 0.09; }
    const sp = ['#2E8C94', '#8E3A48', '#6E8FB0', '#7E9478'].map((c) => enamel(c, { chips: 0, grime: 0 }));
    for (let i = 0; i < 44; i++) { const a = R() * TAU, r = Math.sqrt(R()) * 0.13; const o = rbox(body, 0.017, 0.006, 0.006, sp[i % 4], Math.sin(a) * r, 0.096, Math.cos(a) * r, 0.0028); o.rotation.y = R() * 3; }
    // candle: a twisted two-colour stick, leaning a little, with run wax
    const candle = new THREE.Group(); candle.position.set(0.012, 0.09, 0); candle.rotation.z = -0.07; body.add(candle);
    cyl(candle, 0.019, 0.022, 0.14, ice, 0, 0.07, 0, 20);
    for (let k = 0; k < 2; k++) { const pts = []; for (let i = 0; i <= 24; i++) { const a = i / 24 * TAU * 1.6 + k * Math.PI; pts.push([Math.cos(a) * 0.019, 0.008 + i / 24 * 0.122, Math.sin(a) * 0.019]); } tube(candle, pts, 0.0058, M.teal, { n: 60, seg: 6 }); }
    ball(candle, 0.011, ice, 0.019, 0.125, 0.006, 0.8, 1.9, 0.8, 8); tube(candle, [[0, 0.14, 0], [0.002, 0.155, 0], [0.008, 0.164, 0]], 0.0035, M.ink, { n: 8, seg: 5 });
    const flame = new THREE.Group(); flame.position.set(0.004, 0.158, 0); candle.add(flame);
    const fm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { bend: { value: 0 }, t: { value: 0 } },
      vertexShader: `uniform float bend, t; varying float h; varying vec3 n, v; void main(){ vec3 p = position; h = clamp(p.y/0.07, 0.0, 1.0); p.x += bend*h*h*0.062 + 0.004*sin(t*17.0 + p.y*60.0)*h; p.y -= abs(bend)*h*h*0.022;
        vec4 m = modelViewMatrix*vec4(p,1.0); n = normalize(normalMatrix*normal); v = -m.xyz; gl_Position = projectionMatrix*m; }`,
      fragmentShader: `varying float h; varying vec3 n, v; void main(){ float f = abs(dot(normalize(n), normalize(v)));
        vec3 amber = vec3(1.0, 0.37, 0.012); vec3 c = mix(amber*1.3, vec3(2.2,1.75,1.15), smoothstep(0.6,1.0,f)*(1.0-h*0.8));
        c = mix(vec3(0.16,0.24,0.46), c, smoothstep(0.02,0.2,h)); float a = smoothstep(0.02,0.55,f)*(1.0 - 0.45*h*h); gl_FragColor = vec4(c, a); }` });
    { const pts = []; for (let i = 0; i <= 24; i++) { const u = i / 24; pts.push(new THREE.Vector2(0.0185 * Math.sin(Math.PI * Math.pow(u, 0.62)) * (1 - 0.3 * u) + 0.0002, u * 0.07)); } flame.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 24), fm)); }
    const hm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 1 } }, vertexShader: 'varying vec2 v; void main(){ v = uv*2.0-1.0; vec4 m = modelViewMatrix*vec4(0.0,0.0,0.0,1.0); vec2 s = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz)); m.xy += position.xy*s; m.z += 0.05; gl_Position = projectionMatrix*m; }',
      fragmentShader: 'varying vec2 v; uniform float k; void main(){ float a = pow(max(0.0, 1.0-length(v)), 2.4); gl_FragColor = vec4(vec3(1.0,0.36,0.03)*a*0.55*k, 1.0); }' });
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), hm); halo.position.y = 0.032; flame.add(halo);
    const smoke = new THREE.Group(); smoke.position.set(0.004, 0.165, 0); candle.add(smoke);
    tube(smoke, [[0, 0, 0], [0.004, 0.16, 0], [0.008, 0.30, 0], [-0.045, 0.43, 0.02], [0.06, 0.55, -0.02], [-0.02, 0.66, 0], [0.11, 0.73, 0.02], [0.09, 0.84, 0]], 0.0065, new THREE.MeshBasicMaterial({ color: '#c9c6d8', transparent: true, opacity: 0.42, depthWrite: false }), { n: 40, seg: 6 });
    // the small face piped on the front in icing, and crumbs on the plate
    { const blue = enamel('#8FC7E8', { rough: 0.5, chips: 0, grime: 0, scratch: 0 }), dark = enamel('#14222b', { rough: 0.35, chips: 0, grime: 0, scratch: 0 }), eye = new THREE.MeshStandardMaterial({ color: K.col('#FFA51F'), roughness: 0.4, emissive: K.col('#FFA51F'), emissiveIntensity: 0.25 });
      ball(body, 0.058, blue, -0.01, -0.03, 0.182, 1.05, 0.74, 0.26); ball(body, 0.052, dark, -0.01, -0.027, 0.190, 1.02, 0.38, 0.24);
      for (const u of [-1, 1]) cyl(body, 0.0135, 0.0135, 0.007, eye, -0.01 + u * 0.028, -0.026, 0.203, 20).rotation.x = Math.PI / 2;
      tube(body, [[-0.06, -0.044, 0.188], [-0.083, -0.036, 0.205], [-0.092, -0.018, 0.212]], 0.0075, blue, { n: 12 });
      for (let i = 0; i < 17; i++) { const a = R() * TAU, r = 0.2 + R() * 0.035, q = 0.004 + R() * R() * 0.012; const o = rbox(body, q * 1.6, q, q * 1.2, i % 3 ? sponge : ice, Math.sin(a) * r, -0.078 + q / 2, Math.cos(a) * r, q * 0.3); o.rotation.set(R(), R() * 3, R()); } }
    { const tier = new THREE.Group(); [...body.children].slice(1).forEach((c) => tier.add(c)); tier.rotation.z = 0.052; body.add(tier); }
    body.scale.set(0.92, 1, 0.92);
    const light = K.anchor(flame, 'flameLight', 0, 0.035, 0);
    const set = (p = {}) => { const f = p.flame ?? 1; flame.visible = f > 0.02; flame.scale.setScalar(Math.max(f, 0.001)); fm.uniforms.bend.value = p.bend ?? 0; fm.uniforms.t.value = p.t ?? 0; const fl = p.t === undefined ? 0 : 0.055 * Math.sin(p.t * TAU * 3.3) + 0.025 * Math.sin(p.t * TAU * 4.9 + 1.7); flame.scale.y *= 1 + fl; hm.uniforms.k.value = Math.min(1.4, f) * (1 + fl);
      const s = p.smoke ?? 0; smoke.visible = s > 0.01; smoke.scale.set(0.5 + s, s, 0.5 + s); };
    set({}); return { group: g, set, anchors: { flame: light } }; })();

  // ---- banner: hand painted; the words are a parameter
  const banner = (() => { const g = part(), words = opts.banner ?? ['HOORAY', 'FOR US'], W = 1.86, H = 0.6;
    const tex = K.canvasTex(1488, 480, (x) => { const R = rng(17), w = 1488, h = 480;
      const ragged = (m, j) => { x.beginPath(); const e = [[m, m], [w - m, m], [w - m, h - m], [m, h - m]];
        for (let s = 0; s < 4; s++) { const [a, b] = e[s], [c, d] = e[(s + 1) % 4]; for (let i = 0; i < 26; i++) x.lineTo(lerp(a, c, i / 26) + (R() - 0.5) * j, lerp(b, d, i / 26) + (R() - 0.5) * j); } x.closePath(); };
      x.fillStyle = '#e4dccb'; ragged(12, 13); x.fill(); x.save(); x.clip();
      for (let i = 0; i < 380; i++) { x.fillStyle = `rgba(${R() < 0.5 ? '120,96,108' : '255,252,244'},${0.02 + R() * 0.05})`; x.beginPath(); x.ellipse(R() * w, R() * h, 8 + R() * 70, 4 + R() * 24, R() * 3, 0, 7); x.fill(); }
      x.strokeStyle = '#9a4136'; x.lineCap = 'round'; for (let k = 0; k < 3; k++) { x.lineWidth = 8 + R() * 5; x.globalAlpha = 0.75; ragged(34 + k * 3, 7); x.stroke(); } x.globalAlpha = 1;
      // letters, one by one, never quite level
      words.forEach((s, li) => { let px = 184; const font = () => { x.font = `900 ${px}px "Segoe Print", "Comic Sans MS", cursive`; }; font(); const sq = Math.max(0.66, Math.min(1, 1090 / x.measureText(s).width)); while (x.measureText(s).width * sq > 1090 && px > 60) { px -= 4; font(); }
        x.save(); x.translate(w / 2, 0); x.scale(sq, 1); let cx = -x.measureText(s).width / 2; const cy = 150 + li * 190; x.textBaseline = 'middle'; x.textAlign = 'center';
        for (const ch of s) { const cw = x.measureText(ch).width; x.save(); x.translate(cx + cw / 2, cy + (R() - 0.5) * 16); x.rotate((R() - 0.5) * 0.13);
          x.fillStyle = 'rgba(40,30,50,0.22)'; x.fillText(ch, 6, 7); x.fillStyle = li ? '#2f4f78' : '#8e3a34'; x.fillText(ch, 0, 0); x.restore(); if (R() < 0.12 && ch !== ' ') { x.fillStyle = li ? '#2f4f78' : '#8e3a34'; const l = 24 + R() * 40; x.fillRect(cx + cw / 2 - 4, cy + px * 0.3, 7, l); x.beginPath(); x.arc(cx + cw / 2 - 0.5, cy + px * 0.3 + l, 7, 0, 7); x.fill(); } cx += cw; } x.restore(); });
      const blob = (cx, cy, rx, ry, c) => { x.fillStyle = c; x.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * TAU, ex = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.5), ey = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.5); x.lineTo(cx + ex * rx * (1 + (R() - 0.5) * 0.07), cy + ey * ry * (1 + (R() - 0.5) * 0.09)); } x.fill(); };
      const small = (cx, cy, fn) => { x.save(); x.translate(cx, cy); x.scale(0.68, 0.68); x.translate(-cx, -cy); fn(); x.restore(); };
      // two painted faces: the big one with white half-moons, the small one with round amber eyes
      small(112, 262, () => { x.translate(-38, 0);
      blob(150, 262, 108, 78, '#a8483a'); blob(150, 258, 108, 34, '#1a4a44'); x.fillStyle = '#f3f0e6'; for (const dx of [-44, 46]) { x.beginPath(); x.arc(150 + dx, 254, 24, 0, Math.PI); x.fill(); } });
      small(1382, 290, () => { x.translate(34, 0);
      blob(1348, 292, 76, 58, '#86b8da'); blob(1348, 288, 77, 26, '#101b22'); x.fillStyle = '#FFA51F'; for (const dx of [-30, 32]) { x.beginPath(); x.arc(1348 + dx, 288, 18, 0, 7); x.fill(); } });
      const hat = (cx, cy, s, tip) => { x.save(); x.translate(cx, cy); x.rotate(tip); x.fillStyle = '#efe9dc'; x.beginPath(); x.moveTo(-40 * s, 0); x.lineTo(0, -86 * s); x.lineTo(40 * s, 0); x.fill(); x.strokeStyle = '#2E8C94'; x.lineWidth = 12 * s; for (const u of [0.22, 0.55]) { x.beginPath(); x.moveTo(-40 * s * (1 - u), -86 * s * u); x.lineTo(40 * s * (1 - u), -86 * s * u - 10 * s); x.stroke(); } x.restore(); };
      hat(92, 212, 0.68, -0.18); hat(1394, 254, 0.65, 0.28);
      x.restore(); });
    const geo = new THREE.PlaneGeometry(W, H, 60, 12), base = Float32Array.from(geo.attributes.position.array);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, side: THREE.DoubleSide, alphaTest: 0.4, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.10 });
    mat.side = THREE.FrontSide; const sheet = new THREE.Mesh(geo, mat); sheet.castShadow = true; const hang = new THREE.Group(); hang.position.set(0.89, 0.27, 0); g.add(hang); sheet.position.set(-0.89, -0.27, 0); hang.add(sheet);
    // the back of the sheet: bare cloth with the heavier paint soaked through, faint and patchy
    { const bm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82, side: THREE.BackSide, alphaTest: 0.4 });
      bm.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        { float blot = 0.5 + 0.5*sin(vMapUv.x*37.0 + 3.0*sin(vMapUv.y*23.0))*sin(vMapUv.y*41.0 + 2.0*sin(vMapUv.x*17.0));
          diffuseColor.rgb = mix(vec3(0.48,0.43,0.37), diffuseColor.rgb, 0.16 + 0.34*blot*blot); }`); };
      bm.customProgramCacheKey = () => 'bannerBack'; const back = new THREE.Mesh(geo, bm); back.position.copy(sheet.position); hang.add(back); }
    const cords = [-1, 1].map((s) => { const c = new THREE.Group(); g.add(c); tube(c, [[s * 0.89, 0.27, 0], [s * 0.93, 0.6, -0.02], [s * 0.98, 0.82, -0.2]], 0.007, M.rope, { seg: 6 }); ball(c, 0.022, M.pewter, s * 0.885, 0.265, 0.004); return c; });
    const set = (p = {}) => { const rip = p.rip ?? 0, sway = p.sway ?? 0, a = geo.attributes.position;
      for (let i = 0; i < a.count; i++) { const x = base[i * 3], y = base[i * 3 + 1], u = x / (W / 2);
        a.setXYZ(i, x, y - 0.05 * (1 - u * u) + 0.008 * Math.sin(x * 9 + y * 5), 0.045 * Math.sin(x * 3.6 + 0.6) * (0.6 - y) + 0.012 * Math.sin(x * 11 + y * 7) + sway * 0.03 * Math.sin(x * 5) + rip * 0.3 * Math.sin(x * 7 + rip * 8) * (1 - u) / 2); }
      geo.computeVertexNormals(); hang.rotation.z = rip * 1.15; cords[0].visible = rip < 0.02; cords[1].visible = rip < 0.9; };
    set({}); return { group: g, set }; })();

  // ---- buckle (close-up)
  const buckle = (() => { const g = part(), halves = [-1, 1].map((s) => { const h = new THREE.Group(); g.add(h);
      rbox(h, 0.09, 0.115, 0.035, M.nickel, s * 0.052, 0, 0, 0.014); rbox(h, 0.05, 0.065, 0.01, M.iron, s * 0.062, 0, 0.019, 0.004);
      rbox(h, 0.17, 0.085, 0.018, M.strap, s * 0.17, 0, -0.004, 0.006); for (const y of [-0.028, 0.028]) for (let i = 0; i < 6; i++) rbox(h, 0.016, 0.004, 0.003, M.rope, s * (0.105 + i * 0.025), y, 0.006, 0.0014);
      rivets(K, h, [[s * 0.082, 0.036, 0.019], [s * 0.082, -0.036, 0.019]], 0.009);
      if (s < 0) rbox(h, 0.055, 0.04, 0.016, M.nickel, 0.012, 0, 0, 0.006); else torus(h, 0.022, 0.008, M.brick, 0.03, 0, 0.022); return h; });
    const set = (p = {}) => { const o = p.open ?? 0; halves.forEach((h, i) => { const s = i ? 1 : -1; h.position.set(s * o * 0.14, -o * 0.02, 0); h.rotation.z = -s * o * 0.3; }); };
    set({}); return { group: g, set }; })();

  // ---- harpoon head and line
  const harpoon = (() => { const g = part(), a = new THREE.Group(); a.rotation.x = Math.PI / 2; g.add(a);
    cyl(a, 0.001, 0.085, 0.24, M.nickel, 0, -0.12, 0, 4); cyl(a, 0.03, 0.03, 0.32, M.iron, 0, -0.39, 0, 12);
    for (const s of [-1, 1]) { const b = cyl(a, 0.001, 0.032, 0.19, M.nickel, s * 0.078, -0.24, 0, 4); b.rotation.z = s * 2.6; }
    torus(a, 0.045, 0.013, M.nickel, 0, -0.58, 0); torus(a, 0.034, 0.012, M.brick, 0, -0.25, 0, Math.PI / 2);
    return { group: g, set: () => {} }; })();
  const line = (() => { const g = part(), m = enamel('#A99C8B', { rough: 0.85, coat: 0, chips: 0, scale: 9 }); let o = null;
    const set = (p = {}) => { const A = new THREE.Vector3(...(p.from ?? [0, 0, 0])), B = new THREE.Vector3(...(p.to ?? [0, -0.6, 1])), prog = p.prog ?? 1, sag = p.sag ?? 0.3, loop = p.loop ?? 0, pts = [];
      for (let i = 0; i <= 60; i++) { const u = i / 60 * prog, q = new THREE.Vector3().lerpVectors(A, B, u); q.y -= sag * Math.sin(Math.PI * u); if (loop) { const k = clamp((u - 0.3) / 0.4); if (k > 0 && k < 1) { q.x += loop * Math.sin(k * TAU) * 0.9; q.y += loop * (1 - Math.cos(k * TAU)) * 0.6; } } pts.push(q); }
      if (o) { o.geometry.dispose(); g.remove(o); }
      // three twisted strands: the radius is pushed in and out along a helix
      const c = new THREE.CatmullRomCurve3(pts), r = p.width ?? 0.0275, len = c.getLength(), NS = Math.min(1600, Math.ceil(len / (r * 0.5))), NR = 12;
      const geo = new THREE.TubeGeometry(c, NS, r, NR, false), a = geo.attributes.position, nr = geo.attributes.normal;
      for (let i = 0; i < a.count; i++) { const along = Math.floor(i / (NR + 1)) / NS * len, ang = (i % (NR + 1)) / NR * TAU, k = r * 0.34 * (Math.abs(Math.sin(1.5 * ang + along / r * 1.35)) - 0.65);
        a.setXYZ(i, a.getX(i) + nr.getX(i) * k, a.getY(i) + nr.getY(i) * k, a.getZ(i) + nr.getZ(i) * k); }
      geo.computeVertexNormals(); o = mesh(withEdge(geo, 0), m, 0, 0, 0, g); };
    set({}); return { group: g, set }; })();

  const parts = { safe, cake, banner, buckle, harpoon, line };
  const set = (pose = {}) => { for (const [k, p] of Object.entries(parts)) if (pose[k]) p.set(pose[k]); };
  return { group, set, ...parts };
}
