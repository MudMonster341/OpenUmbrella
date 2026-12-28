/* The catch, with the cast: a moon stopped over a small tug by one long arm. 5 s, locked camera. Cast and sets are imported
   from ../ep3d (never edited). cfg.big = 1 frames the tug twice as large. Every picture is a pure function of t. */
import * as THREE from 'three';
import * as K from './fx.js';
import { makeMoon, dirOf } from './moon.js';
import { makePost } from './post.js';
import { buildLead, buildKid, makeCastEnv } from '../ep3d/cast.js';
import { buildTug, buildHouse, buildTown } from '../ep3d/sets.js';

const { v, F, clamp, sstep } = K;
const V = (a) => new THREE.Vector3(...a);
const HIT = 2.0, ENTER = 1.3, CUTS = [0, HIT, HIT + F, 9];
const impactAt = (t) => (t >= HIT - 1e-6 && t < HIT + F - 1e-6 ? 3 : 0);
const hash = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };

let renderer, W, H, cfg, scene, distort, camera, post, world;

function makeSky(shared) {
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, uniforms: { uNoise: shared.uNoise, uImpact: shared.uImpact, uFront: shared.uFront },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = (projectionMatrix*vec4(mat3(viewMatrix)*position,1.0)).xyww; }',
    fragmentShader: K.GLSL_NOISE + `uniform float uImpact, uFront; varying vec3 d; float h(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
      void main(){ if(uImpact>0.5){ gl_FragColor = vec4(0.008,0.016,0.11,1.0); return; }
        vec3 n = normalize(d); float neb = fbm(n*31.0);
        vec3 c = vec3(0.0030,0.0048,0.013) + vec3(0.008,0.017,0.045)*smoothstep(0.42,0.78,neb) + vec3(0.016,0.006,0.012)*smoothstep(0.55,0.82,fbm(n*57.0+3.0));
        for(int k=0;k<2;k++){ float s = k==0 ? 260.0 : 620.0; vec3 q = n*s, id = floor(q); float r = h(id);
          if(r>0.93){ vec3 o = vec3(h(id+1.0),h(id+2.0),h(id+3.0))*0.6+0.2; float dd = length(fract(q)-o);
            c += mix(vec3(0.6,0.75,1.0),vec3(1.0,0.85,0.65),h(id+4.0)) * exp(-dd*dd*(k==0?70.0:40.0)) * (k==0 ? 0.9 : 0.3) * (0.3+h(id+5.0)); } }
        c *= 1.0 - 0.93*smoothstep(uFront-0.02, uFront+0.035, n.y + 0.07*(fbm(n*23.0)-0.5));
        gl_FragColor = vec4(c,1.0); }` });
  const m = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat); m.frustumCulled = false; m.renderOrder = -10; return m;
}

/* A blue-white edge of light laid over one of the cast's own materials, so a dark hose reads against black. */
function rimmed(mat, rgb, power, key, fill = [0, 0, 0]) {
  const before = mat.onBeforeCompile, cache = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (s, r) => { before?.call(mat, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>',
    `#include <emissivemap_fragment>\n{ float rimE = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), ${power.toFixed(2)}); totalEmissiveRadiance += vec3(${rgb.map((x) => x.toFixed(3))})*rimE + vec3(${fill.map((x) => x.toFixed(3))}); }`); };
  mat.customProgramCacheKey = () => (cache?.() ?? '') + key; mat.needsUpdate = true;
  return mat;
}

/* The same ribbed hose the cast's arm is made of, run along any line. */
function makeHose(mat) {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); mesh.frustumCulled = false;
  return { mesh, set(curve) {
    const len = curve.getLength(), n = Math.max(60, Math.round(len * 300)), seg = 22, fr = curve.computeFrenetFrames(n, false), pos = [], nor = [], idx = [], ribs = len / 0.052;
    const rad = (u) => 1.65 * (0.86 + 0.24 * u) * (0.052 + 0.0075 * Math.pow(0.5 - 0.5 * Math.cos(u * ribs * 6.28318), 0.6));
    for (let i = 0; i <= n; i++) { const u = i / n, c = curve.getPointAt(u), r = rad(u), slope = (rad(u + 0.5 / n) - rad(u - 0.5 / n)) * n / len, t = curve.getTangentAt(u);
      for (let j = 0; j <= seg; j++) { const a = (j / seg) * 6.28318, d = fr.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(fr.binormals[i], Math.sin(a)), m = d.clone().addScaledVector(t, -slope).normalize();
        pos.push(c.x + d.x * r, c.y + d.y * r, c.z + d.z * r); nor.push(m.x, m.y, m.z); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const k = i * (seg + 1) + j; idx.push(k, k + 1, k + seg + 1, k + 1, k + seg + 2, k + seg + 1); }
    mesh.geometry.dispose(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); mesh.geometry = g;
  } };
}

/* An angular stone of the moon's own rock: a ball cut down by flat faces, the same colour, lit from the same side. */
function makeStone(seed, sun, shared) {
  const g = new THREE.IcosahedronGeometry(1, 14), p = g.attributes.position;
  const faces = Array.from({ length: 9 }, (_, i) => ({ n: new THREE.Vector3(hash(i, seed) - 0.5, hash(i, seed + 1) - 0.5, hash(i, seed + 2) - 0.5).normalize(), h: 0.52 + 0.44 * hash(i, seed + 3) }));
  const d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { d.fromBufferAttribute(p, i).normalize(); let r = 1.15;
    for (const f of faces) { const c = d.dot(f.n); if (c > 0.05) r = Math.min(r, f.h / c); }
    d.multiplyScalar(r); d.y *= 0.8; p.setXYZ(i, d.x, d.y, d.z); }
  g.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({ uniforms: { uSun: { value: V(sun) }, uImpact: shared.uImpact },
    vertexShader: 'varying vec3 vN, vO; void main(){ vO = position; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.0); }',
    fragmentShader: K.GLSL_NOISE + `uniform vec3 uSun; uniform float uImpact; varying vec3 vN, vO;
      void main(){ if(uImpact>0.5){ gl_FragColor = vec4(0.008,0.016,0.11,1.0); return; }
        vec3 p = vO*2.6, e = vec3(0.1,0.0,0.0); float n0 = fbm(p); vec3 gr = vec3(fbm(p+e.xyy)-n0, fbm(p+e.yxy)-n0, fbm(p+e.yyx)-n0)*4.0;
        vec3 N = normalize(vN); N = normalize(N - (gr - N*dot(gr,N)));
        float pit = smoothstep(0.56, 0.70, fbm(vO*2.1+7.0));
        vec3 alb = mix(vec3(0.105,0.100,0.104), vec3(0.150,0.120,0.098), smoothstep(0.42,0.62,fbm(vO*1.3+9.0))) * (1.0 - 0.6*pit) * (0.6+0.8*fbm(vO*4.0));
        gl_FragColor = vec4(alb*(max(dot(N,uSun),0.0)*vec3(3.2,2.7,2.2) + vec3(0.11,0.15,0.27)*(0.9-0.5*N.y)), 1.0); }` });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false;
  return m;
}

function build() {
  const big = !!cfg.big, env = makeCastEnv(THREE), noise = K.noiseTexture(THREE);
  const shared = { uSun: { value: V(v.norm([-0.8, 0.2, 0.55])) }, uFxPos: { value: V([-2, 0, 6]) }, uFxCol: { value: V([1.0, 0.82, 0.66]).multiplyScalar(1.2) }, uImpact: { value: 0 }, uNoise: { value: noise }, uFront: { value: 1 } };
  scene = new THREE.Scene(); distort = new THREE.Scene();
  // ---- framing: the tug is 260 px of 1080 wide (520 when big), its middle at 66% of the height; level camera just below it
  const ppu = (big ? 520 : 260) / 3.35, frameH = 1920 / ppu, tugMid = 0.9, top = tugMid + (big ? 0.69 : 0.66) * frameH;
  const fov = 20, D = frameH / 2 / Math.tan(fov * Math.PI / 360), camY = tugMid, shift = (top - frameH / 2 - camY) / frameH;
  camera = new THREE.PerspectiveCamera(fov, 9 / 16, 1, 600); camera.position.set(0.12, camY, D); camera.updateMatrixWorld();
  const sky = makeSky(shared); scene.add(sky);
  // ---- the moon, resting at M
  const M = [1.50, 3.66, 0.2], R = big ? 8.5 : 14;
  const e0 = (M[1] - camY) / D, e1 = (top - camY) / D;
  const moon = makeMoon(THREE, { R, sun: v.norm([-0.84, 0.26, 0.47]), shared, seed: 5, dark: 0.66, upper: [e0 + 0.02, e0 + (e1 - e0) * 0.8, 0.55] });
  moon.u.uUnder.value.set(0.025, 0.02, 0.022); moon.u.uShade.value = 3.4; moon.u.uLamp.value.set(0.5, 2.9, 1.7, 0.62); moon.u.uHand.value.set(M[0] - 0.01, M[1] + 0.04, 0, 0.88);
  for (const c of moon.u.uCr.value) c.multiplyScalar(1.12); moon.u.uCw.value = moon.u.uCw.value.map((w) => w * 1.8); scene.add(moon.mesh);
  // ---- the tug, the window, the people
  const tug = buildTug(THREE, { env }); tug.set({ lamps: 1, belt: 1, harpoon: false }); scene.add(tug.group);
  const house = buildHouse(THREE, { env, variant: 0 }); house.group.scale.setScalar(0.62); scene.add(house.group); house.group.updateMatrixWorld(true);
  const inner = house.group.children[0];
  { const at = house.anchors.window.getWorldPosition(new THREE.Vector3()); house.group.position.sub(at).add(V([1.12, 0.86, -1.55])); house.group.updateMatrixWorld(true); }
  const sill = inner.localToWorld(V([0, -0.455, 0.84])), housePos = house.group.position.clone();
  const lead = buildLead(THREE, { env }); lead.group.position.set(-0.55, 0, 0); scene.add(lead.group);
  const kid = buildKid(THREE, { env }); kid.group.scale.setScalar(2.25); scene.add(kid.group);
  kid.marks.potTop.parent.position.y += 0.035;                       // the pan sits back, so the eyes show
  let eyeU = null; kid.group.traverse((o) => { if (o.material?.userData?.uni) eyeU = o.material.userData.uni; });
    const armG = lead.marks.handR.parent, rubber = armG.children[0].material.clone(); armG.visible = false;
  const mitt = lead.marks.handR; scene.add(mitt);
  rimmed(rubber, [0.42, 0.66, 1.35], 2.8, 'hose5', [0.050, 0.027, 0.015]);
  mitt.children[0].material = rimmed(new THREE.MeshPhysicalMaterial({ color: '#AAB4C6', metalness: 1, roughness: 0.2, envMap: env, envMapIntensity: 1.05, clearcoat: 0.6, clearcoatRoughness: 0.12 }), [0.34, 0.52, 1.0], 2.4, 'mitt6', [0.012, 0.012, 0.018]);
  const steel = new THREE.MeshPhysicalMaterial({ color: '#C3C9D4', metalness: 1, roughness: 0.16, envMap: env, envMapIntensity: 1.3, clearcoat: 0.5 });
  mitt.children[1].material = rimmed(steel.clone(), [0.30, 0.45, 0.85], 2.2, 'cuff5');
  const hose = makeHose(rubber); scene.add(hose.mesh);
  const socket = armG.children[1].clone(); socket.scale.setScalar(1.45); scene.add(socket);
  // the cup, held out past the side of the tug against the dark
  const cup = new THREE.Group(); cup.scale.setScalar(1.35); scene.add(cup);
  { const enamel = new THREE.MeshPhysicalMaterial({ color: '#E9D9BE', roughness: 0.3, clearcoat: 0.6, envMap: env, envMapIntensity: 0.4, emissive: '#3a2c1e', side: THREE.DoubleSide });
    cup.add(new THREE.Mesh(new THREE.LatheGeometry([[0.001, 0], [0.11, 0], [0.135, 0.03], [0.14, 0.25], [0.125, 0.27], [0.115, 0.25], [0.108, 0.04], [0.001, 0.035]].map(([x, y]) => new THREE.Vector2(x, y)), 40), enamel));
    const tea = new THREE.Mesh(new THREE.CircleGeometry(0.117, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#7a3d12', roughness: 0.15, emissive: '#2a1305' })); tea.position.y = 0.235; cup.add(tea);
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.022, 10, 28), enamel); h.position.set(-0.155, 0.14, 0); cup.add(h); }
  // ---- light: cream lamps on faces and cup, a cold edge from behind, very little else
  const add = (l, p) => { l.position.set(...p); scene.add(l); return l; };
  add(new THREE.HemisphereLight('#39406a', '#2a1420', 0.55), [0, 1, 0]);
  add(new THREE.DirectionalLight('#FFE6C4', 0.55), [-3, 4, 5]);
  add(new THREE.DirectionalLight('#9FC0FF', 2.2), [3, 2.2, -4]);
  add(new THREE.PointLight('#FFE9DC', 6.5, 7, 1.6), [-1.15, 1.45, 1.35]);
  add(new THREE.PointLight('#FFE9DC', 4.5, 5, 1.6), [1.15, 1.75, -0.35]);
  add(new THREE.PointLight('#FFD0A0', 3.2, 6, 1.5), [1.5, 2.1, 1.5]);
  const town = buildTown(THREE, { env, count: 10, sky: false, heroes: 0, lit: 0, litNear: 0, embers: 1, hazeNear: 33, hazeDensity: 0.022 }); scene.add(town.group);
  { const AT = [[-2.8, 2.3, -11, .55], [-2.65, -0.7, -13, .62], [-1.9, -2.9, -20, .7], [3.1, 1.8, -12, .55], [2.85, -1.1, -10, .5], [2.95, -3.3, -21, .7], [-1.6, 3.0, -36, .7],
      [-2.6, -3.4, -34, .8], [3.0, 4.4, -18, .55], [-3.0, 4.9, -17, .55]];
town.houses.forEach((h, i) => { const [x, y, z, sc] = AT[i % AT.length], k = (D - z) / D; h.pos = [camera.position.x + (x - camera.position.x) * k, camY + (y - camY) * k, z]; h.scale = sc; h.lean = 0.008 * Math.sin(i * 2.7); h.yaw = 0.35 * Math.sin(i * 4.1); }); }
  town.group.traverse((o) => { if (o.material?.color && !o.isPoints) o.material.color.multiplyScalar(o.material.isMeshBasicMaterial ? 0.3 : o.geometry.type === 'TorusGeometry' || o.geometry.parameters?.tube ? 0.85 : 0.75); });   // nobody has a light on
  for (const o of town.group.children) if (o.isInstancedMesh && (o.geometry.type === 'CylinderGeometry' || o.geometry.type === 'BoxGeometry')) o.visible = false;   // no washing lines here
  add(new THREE.PointLight('#FFA040', 4.5, 1.25, 1.2), [M[0] - 0.25, M[1] - 0.55, 0.80]);   // the cab lamp, on the chrome
  add(new THREE.PointLight('#FFFFFF', 1.3, 2.2, 1.4), [M[0] - 0.05, M[1] - 0.40, 1.35]);
  // ---- particles
  const rocks = K.makeRocks(THREE, 300, noise, { ...shared, uSun: { value: V(v.norm([-0.84, -0.15, 0.3])) }, uFxCol: { value: V([0.22, 0.17, 0.13]) } }), lines = K.makeStreaks(THREE, 9000), streaks = K.makeStreaks(THREE, 600), steam = K.makeStreaks(THREE, 400);
  scene.add(rocks.mesh, lines.mesh, streaks.mesh, steam.mesh);
  // screen places nothing may cross: the mitten, both heads, the cup
  const still = camera.clone();   // never carries the view offset or jitter, so the answer does not depend on call order
  const toPx = (p) => { const q = V(p).project(still); return [(q.x + 1) * 540, (1 - q.y) * 960 + shift * 1920]; };
  const discs = [[[M[0], M[1] - 0.22, M[2]], 0.55], [[-0.55, 1.02, 0], 0.62], [[sill.x, sill.y + 0.45, sill.z], 0.36], [[-1.62, 0.88, 0.3], 0.3]].map(([p, r]) => ({ at: toPx(p), r: r * ppu + 40 }));
  const clear = (p, size) => { const q = toPx(p); return discs.every((d) => Math.hypot(q[0] - d.at[0], q[1] - d.at[1]) > d.r + size * ppu); };
  // ---- dust: fine soft grains, a few thin sheets sliding off the rim, one ring at the palm, a few real stones
  const W3 = (p) => v.add(M, p);
  const grain = (p, r, rgb, a) => { if (a <= 0.004 || !clear(p, 0.02)) return; const w = Math.exp(-((p[0] - 0.3) ** 2 + (p[1] - 1.8) ** 2) / 5.5);   // lamp light, near the cab only
    lines.add(p, [p[0] + 0.004, p[1] + 0.006, p[2]], r, r, [rgb[0] * (0.8 + 0.7 * w), rgb[1] * (0.8 + 0.35 * w), rgb[2] * (0.85 + 0.05 * w)], a * 0.8); };
  const clumps = Array.from({ length: 46 }, (_, c) => ({ th: 0.08 + 0.68 * Math.sqrt(hash(c, 61)), ph: (hash(c, 62) - 0.5) * 3.2, spread: 0.04 + 0.13 * hash(c, 63) ** 2, n: 8 + Math.round(60 * hash(c, 64) ** 2) }));
  const burst = []; clumps.forEach((c, k) => { for (let i = 0; i < c.n; i++) { const th = Math.max(0.03, c.th + c.spread * (hash(i, k + 1) - 0.5) * 2), ph = c.ph + c.spread * (hash(i, k + 101) - 0.5) * 5, d = dirOf(th, ph);
    burst.push({ o: moon.surface(th, ph, 0.04), n: v.norm([d[0], d[1] - 0.35, d[2]]), k, i }); } });
  const rimAt = big ? [[-4.1, 1.0], [-3.0, 0.75], [3.3, 0.9], [2.75, 0.55]] : [[-4.9, 1.0], [-3.1, 0.75], [3.6, 0.9], [5.2, 0.6]];
  const stones = [1, 2, 3, 4].map((i) => { const m = makeStone(i * 7, v.norm([-0.84, 0.1, 0.5]), shared); scene.add(m); return m; });
  const dust = (t) => {
    const s = t - HIT; if (s < 0) { for (const m of stones) m.visible = false; return; }
    for (const b of burst) { const sp = 0.3 + 1.9 * hash(b.i, b.k + 7) ** 2, e = (1 - Math.exp(-s * 3.5)) / 3.5 * sp, wind = 0.10 * Math.sin(b.k * 2.3);
      grain(W3([b.o[0] + b.n[0] * e + wind * s * s * 0.5 + 0.05 * Math.sin(s * 1.7 + b.i), b.o[1] + b.n[1] * e - (0.10 + 0.14 * hash(b.i, b.k + 9)) * s * s - 0.08 * s, b.o[2] + b.n[2] * e]),
        0.0010 + 0.0018 * hash(b.i, b.k + 11) ** 3, [0.30, 0.255, 0.22], (0.22 + 0.45 * hash(b.i, b.k + 15)) * (1 - sstep(0.7, 2.8, s))); }
    [[-3.05, 0.65, -1], [-1.95, 0.7, -1], [3.25, 0.9, 1]].forEach(([x, power, side], n) => {
      const u = Math.asin(clamp((x - M[0]) / R, -0.99, 0.99));
      for (let i = 0; i < 2400; i++) {
        const q = hash(i, 201 + n) - 0.5, born = 0.10 + 0.22 * n + 2.2 * hash(i, 221 + n) ** 1.3, age = s - born; if (age < 0) continue;
        const e = (1 - Math.exp(-age * 0.95)) / 0.95;                                   // slides fast off the rim, then slows
        const o = moon.surface(Math.abs(u) + 0.022 * q, Math.sign(u) * (1.47 + 0.04 * (hash(i, 231 + n) - 0.5)), 0.02), j = 0.012 + 0.07 * e;
        const p = W3([o[0] + side * (0.55 + 0.1 * n) * e + 0.07 * Math.sin(age * 1.6 + q * 7 + n) * age + j * (hash(i, 241 + n) - 0.5), o[1] - 1.7 * e - 0.07 * age * age + j * (hash(i, 261 + n) - 0.5) + 0.05 * q * e, o[2] + 0.4]);
        const band = 0.45 + 0.55 * Math.sin(born * 7.0 + q * 3 + n * 2) ** 2;
        grain(p, 0.0010 + 0.0013 * hash(i, 271 + n) ** 3 + 0.0007 * Math.min(age, 1.5), [0.33, 0.28, 0.235], power * band * 0.34 * sstep(0, 0.12, age) * (1 - sstep(1.2, 2.6, age)));
      } });
    // the ring thrown sideways from the palm
    const rr = 2.3 * (1 - Math.exp(-s * 3.4)) + 0.18;
    for (let i = 0; i < 900; i++) { const a = hash(i, 301) * 6.28318, r = rr * (0.86 + 0.22 * hash(i, 302));
      grain([M[0] + Math.cos(a) * r, M[1] - 0.10 + (hash(i, 303) - 0.5) * (0.20 + 0.40 * s) - 0.12 * s * s, M[2] + Math.sin(a) * r * 0.55], 0.0008 + 0.0018 * hash(i, 304) ** 3, [0.34, 0.29, 0.25], 0.4 * (1 - sstep(0.15, 1.1, s)) * (0.4 + 0.6 * hash(i, 305))); }
    for (const [x, y0, wait, size, i] of [[-2.55, 4.6, 0.15, 0.28, 1], [-1.45, 4.3, 0.55, 0.19, 2], [3.05, 4.3, 0.30, 0.24, 3], [-2.9, 5.2, 0.9, 0.20, 4]]) {
      const a = s - wait; stones[i - 1].visible = false; if (a < 0) continue; const p = [x + 0.06 * a * (i % 2 ? 1 : -1), y0 - 0.25 * a - 0.55 * a * a, 0.3];
      const st = stones[i - 1]; st.visible = clear(p, size); st.position.set(...p); st.scale.setScalar(size); st.rotation.set(a * (0.5 + hash(i, 87)), a * 0.7 + i, a * (0.4 + hash(i, 88))); }
  };
  // materials swapped to flat black for the impact frame
  const black = new THREE.MeshBasicMaterial({ color: 0x02030a, side: THREE.DoubleSide }), swap = [];
  for (const root of [tug.group, house.group, lead.group, kid.group, cup, mitt, hose.mesh, socket, town.group]) root.traverse((o) => { if (o.isMesh || o.isPoints) swap.push({ o, m: o.material }); });

  const SIT = [-0.55, 0, 0], S0 = v.add(SIT, [0.30, 0.56, 0.02]), rest = v.add(SIT, [0.56, 0.20, 0.34]), wind = v.add(SIT, [0.30, 0.30, 0.52]);
  const CUPHAND = [-1.06, 0.70, 0.30], barZ = sill.z + 0.50, WRIST = [M[0] + 0.34, M[1] - 0.19, M[2] + 0.06];
  function armLine(give) {
    return new THREE.CatmullRomCurve3([S0, [0.20, sill.y + 0.03 - give * 0.3, barZ - 0.06], [sill.x + 0.02, sill.y + 0.02 - give, barZ], [sill.x + 0.72, sill.y + 0.24 - give, barZ + 0.05],
      [2.26 + give * 0.9, 1.55 - give * 0.7, -0.15], [2.30 + give * 1.3, 2.45 - give * 0.4, 0.1], [WRIST[0] + 0.19, WRIST[1] - 0.16, WRIST[2]], WRIST].map(V), false, 'centripetal');
  }
  // palm up and flat on the rock, fingers along it, thumb out toward us
  const flat = (() => { const Y = V([-1, 0.06, 0]).normalize(), Z = V([0, 0.5, 0.87]); Z.addScaledVector(Y, -Z.dot(Y)).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(Y, Z), Y, Z)); })();

  world = { shared, moon, shift, M, fov, set(t) {
    const imp = impactAt(t); shared.uImpact.value = imp;
    for (const s of swap) s.o.material = imp ? black : s.m;
    // the moon: a fall that only gets faster, then nothing
    const gap = t >= HIT - 1e-6 ? 0 : 6.2 * (1 - Math.pow(clamp((t - (HIT - ENTER)) / ENTER), 2.2));
    shared.uFront.value = K.lerp(0.34, -0.03, sstep(0.25, HIT - 0.35, t));
    town.set({ t, moon: false, furnace: false, swing: (i, h) => (0.004 + 0.022 * (1 - sstep(HIT - 0.1, HIT + 1.3, t))) * Math.sin(t * (2.6 + 0.5 * h.w) + h.ph) * (t > HIT + 1.3 ? 0 : 1) });
    moon.mesh.position.set(M[0], M[1] + gap, M[2]); moon.u.uPress.value = t >= HIT + F - 1e-6 ? 1 : 0; moon.u.uEdge.value = -5.0 + 4.5 * sstep(HIT + 0.3, 5.4, t);
    // the house lurches and the child slides for the edge; the arm is across it in time
    const lurch = sstep(HIT - 0.75, HIT - 0.45, t) * (1 - sstep(HIT + 0.1, HIT + 0.7, t));
    house.group.rotation.z = -0.07 * lurch; house.group.position.set(housePos.x, housePos.y - 0.05 * lurch, housePos.z); house.set({ light: 1 });
    const fall = sstep(HIT - 0.65, HIT, t) ** 1.5, catchBack = sstep(HIT + 2 * F, HIT + 0.5, t), up = sstep(0.95, 1.45, t);
    const kx = sill.x - 0.22 - 0.16 * fall + 0.02 * catchBack, kz = barZ - 0.27 - 0.20 * (1 - fall);
    kid.group.position.set(kx, sill.y - 0.02 - 0.04 * lurch, kz);
    kid.set({ lean: -0.10 - 0.50 * fall + 0.24 * catchBack, pitch: 0.55 * fall - 0.68 * catchBack - 0.08 * up, pot: { tip: 0.05 + 0.30 * fall - 0.20 * catchBack + 0.18 * sstep(HIT + 1.2, HIT + 1.32, t) },
      eyes: [0, 1].map((i) => ({ el: 1.0 * up, az: (i ? 0.46 : -0.34) + 0.08 * up, lid: 0, scale: 1.30 + 0.12 * fall * (1 - catchBack) })) });
    if (eyeU) eyeU.uBright.value = 2.4;
    kid.marks.potTop.parent.rotation.x = 0.07 - 0.42 * up;
    // the lead: tea, and nothing but the tea. One blink in the stillness.
    const blink = sstep(3.6, 3.633, t) * (1 - sstep(3.65, 3.716, t)), lid = 0.86 + 1.06 * blink;
    lead.set({ yaw: -0.16, nod: 0.14, headTilt: -0.07, lean: -0.02, eyes: [{ az: -0.78, el: -0.55, lid }, { az: 0.20, el: -0.55, lid }],
      hands: [V(CUPHAND), V([0.47, 0.29, 0.07])], mitt: ['cup', 'rest'] });
    // the free arm: resting, drawn back for 8 frames, across in 5, there one frame before the moon
    const s = (t - HIT) / F, give = (s <= 0 || s >= 10 ? 0 : s < 3 ? Math.sin((s / 3) * Math.PI / 2) : 1 - sstep(0, 1, (s - 3) / 7)) * 0.16;
    const pull = sstep(-13, -6, s), go = clamp((s + 6) / 5), path = armLine(give);
    let curve, tip;
    if (go <= 0) { tip = v.lerp(rest, wind, pull); curve = new THREE.CatmullRomCurve3([S0, v.add(v.lerp(S0, tip, 0.5), [0.14, -0.06, 0.06]), tip].map(V), false, 'centripetal'); }
    else if (go < 1) { const u = 1 - (1 - go) ** 2, pts = Array.from({ length: 24 }, (_, i) => path.getPointAt((i / 23) * u)); const end = pts[23]; end.lerp(V(wind), 1 - Math.min(1, u * 3));
      for (let i = 1; i < 23; i++) pts[i].lerp(V(S0).lerp(end, i / 23), 1 - Math.min(1, u * 3)); curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); tip = end.toArray(); }
    else { curve = path; tip = curve.getPointAt(1).toArray(); }
    hose.set(curve); socket.position.set(...S0); socket.quaternion.setFromUnitVectors(V([0, 1, 0]), curve.getTangentAt(0.02));
    mitt.userData.shape(go > 0 ? 'open' : 'rest'); mitt.scale.setScalar(go > 0 ? 1.0 + 1.2 * go : 1.0); mitt.position.set(...tip);
    if (go >= 1) mitt.quaternion.copy(flat); else mitt.quaternion.setFromUnitVectors(V([0, 1, 0]), curve.getTangentAt(1).normalize()).slerp(flat, sstep(0.5, 1, go));
    cup.position.set(SIT[0] + CUPHAND[0] - 0.02, SIT[1] + CUPHAND[1] - 0.10, CUPHAND[2] + 0.06);
    // matter
    rocks.begin(); lines.begin(); streaks.begin(); steam.begin();
    const fade = 1 - sstep(HIT + 0.1, HIT + 0.9, t);
    for (let i = 0; i < 420; i++) { const c = i % 30, p = [-7 + 16 * hash(c, 1) + 0.9 * (hash(i, 8) - 0.5), ((((hash(c, 2) * 24 + 1.1 * (hash(i, 9) - 0.5) - (1.5 + 3 * hash(c, 4)) * Math.min(t, HIT + 0.3)) % 24) + 24) % 24) - 9, -5 + 9 * hash(c, 3) + 0.6 * hash(i, 10)];
      if (p[1] > M[1] + gap + 0.3 + ((p[0] - M[0]) ** 2) / (2 * R)) continue;
      grain(p, 0.0006 + 0.0011 * hash(i, 5) ** 2, [0.34, 0.29, 0.25], (0.2 + 0.4 * hash(i, 6)) * fade); }
    if (t < HIT) for (let i = 0; i < 70; i++) { const x = (hash(i, 21) < 0.5 ? -1 : 1) * (2.1 + 5 * hash(i, 22)) + 0.3, y = -8 + (((hash(i, 24) * 30 - t * 60) % 30) + 30) % 30, len = 1.2 + 6 * hash(i, 25) * clamp(t / HIT);
      streaks.add([x, y, -3 + 5 * hash(i, 23)], [x, y + len, -3 + 5 * hash(i, 23)], 0.0012, 0.0002, [0.55, 0.65, 0.95], sstep(HIT - 0.9, HIT - 0.3, t) * 0.28); }
    dust(t);
    // steam: three thin threads going straight up
    const cp = [cup.position.x, cup.position.y + 0.27, cup.position.z];
    for (let k = 0; k < 3; k++) for (let i = 0; i < 44; i++) {
      const at = (u) => [cp[0] + (k - 1) * 0.055 + 0.028 * Math.sin(u * 7 - t * 2.2 + k * 2.1) * u, cp[1] + u * (0.72 + 0.09 * k), cp[2]];
      const u = (i + ((t * 9) % 1)) / 44, a = 0.12 * Math.sin(Math.PI * Math.min(1, u * 1.15)) * (0.55 + 0.45 * Math.sin((u * 3 - t * 0.9 + k) * 6.28318) ** 2) * sstep(HIT + 0.1, HIT + 0.8, t) + 0.05 * (1 - u);
      steam.add(at(u), at(u + 1 / 36), (0.0022 + 0.0075 * u) * (big ? 1 : 0.55), (0.0022 + 0.0080 * u) * (big ? 1 : 0.55), [0.62, 0.55, 0.48], a);
    }
    rocks.end(); lines.end(); streaks.end(); steam.end();
    if (imp) streaks.mesh.visible = lines.mesh.visible = steam.mesh.visible = false;
  } };
  post = makePost({ renderer, W, H, distort, camera, shared });
}

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
function frame(t) {
  const N = impactAt(t) ? 4 : t > HIT - 14 * F && t < HIT + 12 * F ? cfg.samples * 8 : t > HIT - ENTER && t < HIT ? cfg.samples * 4 : cfg.samples, seg = t < HIT ? 0 : t < HIT + F ? 1 : 2, lo = CUTS[seg], hi = CUTS[seg + 1] - 1e-4;
  post.clear();
  for (let i = 0; i < N; i++) {
    world.set(impactAt(t) ? t : clamp(t + ((i + 0.5) / N - 0.5) * 0.5 / cfg.fps, lo, hi));
    camera.setViewOffset(W, H, halton(i + 1, 2) - 0.5, -world.shift * H + halton(i + 1, 3) - 0.5, W, H);
    renderer.setRenderTarget(post.sample); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(scene, camera);
    post.add(1 / N);
  }
  world.set(t); camera.setViewOffset(W, H, 0, -world.shift * H, W, H); post.bend();
  const c = V(world.M).project(camera), imp = impactAt(t);
  post.finish({ impact: imp, centre: [c.x * 0.5 + 0.5, c.y * 0.5 + 0.5], frame: Math.round(t * 60) % 97, exposure: 1, bloomK: 0.42, flash: 0 });
}
function stats() {
  const gl = renderer.getContext(), px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const LUT = Array.from({ length: 256 }, (_, i) => { const x = i / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
  let clip = 0, lum = 0; for (let i = 0; i < px.length; i += 4) { if (px[i] >= 254 || px[i + 1] >= 254 || px[i + 2] >= 254) clip++; lum += 0.2126 * LUT[px[i]] + 0.7152 * LUT[px[i + 1]] + 0.0722 * LUT[px[i + 2]]; }
  return { clip: (100 * clip) / (W * H), lum: lum / (W * H) };
}
window.__init = (c) => {
  cfg = c; W = Math.round(1080 * c.scale); H = Math.round(1920 * c.scale);
  renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(W, H); renderer.outputColorSpace = THREE.LinearSRGBColorSpace; document.body.appendChild(renderer.domElement);
  build();
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
};
window.__frame = (t) => { frame(t); const st = stats(); return { url: renderer.domElement.toDataURL('image/png').split(',')[1], ...st }; };
window.__ready = true;
