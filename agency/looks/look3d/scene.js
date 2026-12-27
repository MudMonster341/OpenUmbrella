// Scene assembly, lights, fixed sample set and the accumulation renderer.
import * as THREE from 'three';
import { buildMaterials, rng, hex } from './materials.js';
import { makeLead, makeBase, makeSleeper, BASE_TOP } from './char.js';
import { makeSet, makeGobo, WIN, CLOCK } from './set.js';
import { makeSteam } from './steam.js';
import { makePost } from './post.js';
import { leadPose, sleeperPose, cameraPose } from './anim.js';

const FPS = 30, tipNow = new THREE.Vector3();
const KEY_DIR = new THREE.Vector3(-0.82, 0.53, 0.22).normalize();
let renderer, scene, camera, post, lead, base, sleeper, set, steam, key, sky, ledLight, clockLight, fog, SAMPLES, cfg, W, H;

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
// one fixed set for every frame; each dimension is stratified and shuffled on its own so they do not correlate
function sampleSet(n) {
  const perm = (seed) => { const R = rng(seed), a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const disk = (k, rot) => { const r = Math.sqrt((k + 0.5) / n), a = k * 2.399963 + rot; return [r * Math.cos(a), r * Math.sin(a)]; };
  const pk = perm(101), ps = perm(202), pt = perm(303), pl = perm(404);
  // pixel filter: a tent about 1.6 px wide, sampled by warping the Halton points
  const tent = (u) => 0.8 * (u < 0.5 ? Math.sqrt(2 * u) - 1 : 1 - Math.sqrt(2 - 2 * u));
  return [...Array(n).keys()].map((i) => ({ aa: [tent(halton(i + 1, 2)), tent(halton(i + 1, 3))], key: disk(pk[i], 0.7), sky: ps[i], time: (pt[i] + 0.5) / n - 0.5, lens: disk(pl[i], 2.1) }));
}

// cosine-weighted directions around an axis tilted towards the camera
function skyDir(k, n) {
  const u = (k + 0.5) / n, a = k * 2.399963 + 1.1, r = Math.sqrt(u);
  const d = new THREE.Vector3(r * Math.cos(a), Math.sqrt(1 - u * 0.92), r * Math.sin(a));
  d.applyAxisAngle(new THREE.Vector3(1, 0, 0), 0.50); d.y = Math.max(d.y, 0.16); return d.normalize();
}

function makeEnv() {
  const s = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.SphereGeometry(20, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide,
    vertexShader: `varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec3 p; void main(){ float y = normalize(p).y; gl_FragColor = vec4(mix(vec3(0.030,0.024,0.028), vec3(0.060,0.095,0.20), smoothstep(-0.3,0.8,y)),1.0); }` }));
  s.add(room);
  const card = (w, h, col, k, pos) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...col).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m); };
  for (const dx of [-2.3, 2.3]) for (const dy of [-2.8, 2.8]) card(4, 5, [0.55, 0.72, 1.0], 4.5, [-11 + dx * 0.7, 9 + dy, 8 + dx]);   // window-shaped soft card
  card(3, 2.2, [1.0, 0.55, 0.20], 2.2, [13, 3, 6]);
  card(14, 1.2, [0.35, 0.5, 0.9], 1.2, [2, 13, -8]);
  const pm = new THREE.PMREMGenerator(renderer); const t = pm.fromScene(s, 0.03).texture; pm.dispose(); return t;
}

window.__init = async (c) => {
  cfg = c; const off = new Set(c.off || []); if (!(c.on || []).includes('caustics')) off.add('caustics'); if (!(c.on || []).includes('glass')) off.add('glass');   // faked caustic read as a pale disc: off unless asked for
  W = Math.round(1080 * c.scale); H = Math.round(1920 * c.scale);
  const fullW = W, fullH = H; if (c.crop) { W = c.crop[2]; H = c.crop[3]; }
  renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(W, H); document.body.appendChild(renderer.domElement);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.BasicShadowMap;
  scene = new THREE.Scene(); scene.background = new THREE.Color(0.006, 0.009, 0.022);
  if (!off.has('haze')) scene.fog = new THREE.Fog(new THREE.Color(0.030, 0.055, 0.125), 20.8, 36);
  const M = buildMaterials(!off.has('noise'));
  // environment reflections only on the glossy, small-area materials (they are a large per-pixel cost here)
  if (!off.has('env')) { const env = makeEnv(); for (const k of ['orange', 'orangeDeep', 'black', 'butter', 'cream', 'steel', 'brass', 'mug', 'mugIn', 'tea', 'glass', 'ink']) { M[k].envMap = env; M[k].envMapIntensity = k === 'ink' ? 0.1 : k.startsWith('orange') ? 0.35 : 0.5; } M.env = env; }
  lead = makeLead(M); base = makeBase(M); sleeper = makeSleeper(M, !off.has('decal')); set = makeSet(M, off, KEY_DIR);
  base.root.position.set(0.12, 0, 0);
  scene.add(set.root, base.root, lead.root, sleeper.root);

  const shadowLight = (color, intensity, size, map, on) => { const l = new THREE.DirectionalLight(color, intensity); l.castShadow = on;
    l.shadow.mapSize.set(map, map); const s = l.shadow.camera; s.left = -size; s.right = size; s.top = size; s.bottom = -size; s.near = 4; s.far = 45;
    l.shadow.bias = -0.0005; l.shadow.normalBias = 0.045; l.shadow.radius = 1.6; l.target.position.set(0, 1.6, 0.6); scene.add(l, l.target); return l; };
  key = shadowLight(new THREE.Color(0.62, 0.78, 1.0), 6.2, 7.0, 2048, !off.has('key_shadow'));
  sky = shadowLight(new THREE.Color(0.30, 0.45, 0.95), 1.15, 7.0, 1024, !off.has('ao'));
  sky.shadow.normalBias = 0.07; scene.add(makeGobo(KEY_DIR, key));
  scene.add(new THREE.HemisphereLight(new THREE.Color(0.11, 0.17, 0.36), new THREE.Color(0.11, 0.062, 0.055), 1.0));
  const rim = new THREE.DirectionalLight(new THREE.Color(0.36, 0.62, 1.0), 4.6); rim.position.set(6, 5, -7); scene.add(rim);
  clockLight = new THREE.PointLight(new THREE.Color(1.0, 0.45, 0.10), 1.4, 4.0, 2); clockLight.position.set(CLOCK.x, CLOCK.y - 0.45, CLOCK.z + 0.5); scene.add(clockLight);
  ledLight = new THREE.PointLight(new THREE.Color(1.0, 0.42, 0.08), 0.22, 2.2, 2); ledLight.position.set(0.50, 0.17, 1.14); scene.add(ledLight);
  // low warm bounce from the room side, keeps the orange rich
  const bounce = new THREE.DirectionalLight(new THREE.Color(0.85, 0.30, 0.22), 0.14); bounce.position.set(5, 1.5, 6); scene.add(bounce);

  // warm spill from below the counter so the cabinet front reads; its short range stops it below the counter
  const floorGlow = new THREE.PointLight(new THREE.Color(1.0, 0.50, 0.22), 10.0, 5.2, 2); floorGlow.position.set(0.4, -1.2, 7.3); scene.add(floorGlow);
  // weak cool bounce just in front of the sleeper, whose flat face is nearly edge-on to the moon
  const sleepFill = new THREE.PointLight(new THREE.Color(0.55, 0.66, 1.0), 1.1, 2.8, 2); sleepFill.position.set(-2.0, 1.5, 1.2); scene.add(sleepFill);
  camera = new THREE.PerspectiveCamera(28, fullW / fullH, 1, 80); if (c.crop) camera.setViewOffset(1080, 1920, ...c.crop);
  const tipAt = (t) => { lead.root.pose(leadPose(t)); lead.root.updateMatrixWorld(true); return lead.marks.spoutTip.getWorldPosition(new THREE.Vector3()); };
  steam = makeSteam(tipAt); if (!off.has('steam')) scene.add(steam);
  post = makePost(renderer, W, H); SAMPLES = sampleSet(c.samples);
  return { w: W, h: H, gl: renderer.getContext().getParameter(renderer.getContext().VERSION) };
};

// tl: time the eyelids are posed at. They are held for the whole shutter, or a closing lid averages into a see-through one.
function pose(t, tl = t) {
  const P = leadPose(t), S = sleeperPose(t);
  if (tl !== t) { const L = leadPose(tl); for (const k of ['blink', 'happy', 'squint', 'wide', 'pleased']) P[k] = L[k]; }
  lead.root.pose(P); sleeper.root.pose(S);
  base.root.position.y = -0.008 * Math.max(0, P.jolt);
  set.react(t);
  base.ledMat.emissiveIntensity = 5 * P.led; ledLight.intensity = 0.22 * P.led;
  const C = cameraPose(t), tg = new THREE.Vector3(...C.target);
  camera.position.set(Math.sin(C.yaw) * Math.cos(C.el), Math.sin(C.el), Math.cos(C.yaw) * Math.cos(C.el)).multiplyScalar(C.dist).add(tg);
  camera.lookAt(tg); camera.updateProjectionMatrix();
  return { P, C, tg };
}

window.__frame = (i) => {
  const off = new Set(cfg.off || []), t0 = i / FPS, n = SAMPLES.length;
  post.clear();
  for (const s of SAMPLES) {
    const t = t0 + (off.has('mblur') ? 0 : s.time * 0.5 / FPS);
    const { tg } = pose(t, t0);
    // depth of field: move the eye on a small lens, keep the focal plane pinned
    const F = camera.position.distanceTo(new THREE.Vector3(0.12, 1.1, 0.9)), a = off.has('dof') ? 0 : 0.125;
    const dx = s.lens[0] * a, dy = s.lens[1] * a;
    camera.position.add(new THREE.Vector3(dx, 0, 0).applyQuaternion(camera.quaternion)).add(new THREE.Vector3(0, dy, 0).applyQuaternion(camera.quaternion));
    camera.updateMatrixWorld();
    const e = camera.projectionMatrix.elements;
    e[8] += -e[0] * dx / F + 2 * s.aa[0] / W; e[9] += -e[5] * dy / F + 2 * s.aa[1] / H;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    // area key light: jitter its direction
    const u = new THREE.Vector3().crossVectors(KEY_DIR, new THREE.Vector3(0, 1, 0)).normalize(), v = new THREE.Vector3().crossVectors(u, KEY_DIR);
    const kd = KEY_DIR.clone().addScaledVector(u, s.key[0] * 0.042).addScaledVector(v, s.key[1] * 0.042).normalize();
    key.position.copy(key.target.position).addScaledVector(kd, 22);
    sky.position.copy(sky.target.position).addScaledVector(off.has('ao') ? new THREE.Vector3(0.1, 0.85, 0.5).normalize() : skyDir(s.sky, n), 20);
    lead.root.updateMatrixWorld(true); steam.update(t, camera, lead.marks.spoutTip.getWorldPosition(tipNow));
    renderer.setRenderTarget(post.sample); renderer.render(scene, camera);
    post.add(1 / n);
  }
  pose(t0); camera.updateMatrixWorld();
  const moon = new THREE.Vector3(WIN.x0 + 0.72, WIN.y1 - 0.78, -2.5).project(camera);
  post.finish({ bloom: !off.has('bloom'), haze: !off.has('haze'), moon: new THREE.Vector2(moon.x * 0.5 + 0.5, moon.y * 0.5 + 0.5) });
  return renderer.domElement.toDataURL('image/png').slice(22);
};

// telemetry read back from the posed scene graph
window.__telemetry = (n) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    const { P } = pose(i / FPS); camera.updateMatrixWorld(); scene.updateMatrixWorld(true);
    const wp = (o) => o.getWorldPosition(new THREE.Vector3()).toArray().map((x) => +x.toFixed(5));
    const m = lead.marks, scale = new THREE.Vector3().setFromMatrixColumn(lead.root.matrixWorld, 0).length(), sy = new THREE.Vector3().setFromMatrixColumn(lead.root.matrixWorld, 1).length(), sz = new THREE.Vector3().setFromMatrixColumn(lead.root.matrixWorld, 2).length();
    const pr = (o) => { const v = o.getWorldPosition(new THREE.Vector3()).project(camera); return [+((v.x * 0.5 + 0.5) * 1080).toFixed(2), +((0.5 - v.y * 0.5) * 1920).toFixed(2)]; };
    out.push({ frame: i, t: +(i / FPS).toFixed(4), cameraMatrixWorld: camera.matrixWorld.toArray(), projectionMatrix: camera.projectionMatrix.toArray(),
      footCentre: wp(m.foot), bodyTop: wp(m.bodyTop), lid: wp(m.lid), handleTop: wp(m.handleTop), spoutTip: wp(m.spoutTip), eyeL: wp(m.eyeL), eyeR: wp(m.eyeR),
      screen: { footCentre: pr(m.foot), bodyTop: pr(m.bodyTop), lid: pr(m.lid), handleTop: pr(m.handleTop), spoutTip: pr(m.spoutTip), eyeL: pr(m.eyeL), eyeR: pr(m.eyeR) },
      bodyScale: [scale, sy, sz].map((x) => +x.toFixed(5)), contact: P.contact, blink: +P.blink.toFixed(4), visible: lead.root.visible });
  }
  return out;
};
window.__ready = true;
