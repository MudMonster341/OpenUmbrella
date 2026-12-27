// Extra surface techniques, each switchable: chipped paint, faked caustic, sticker decal, displaced relief.
import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { hex, rng, fbm, vnoise } from './materials.js';
import { mesh, lathe } from './char.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// ---- paint: noise-masked chips, more of them at box edges, wood underneath, raised paint rim
export function chippedPaint(base) {
  const m = base.clone(); m.roughnessMap = null;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 halfSize; varying vec3 vLp, vHalf, vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLp = position; vHalf = halfSize; vW = (modelMatrix*vec4(position,1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vLp, vHalf, vW; float chipMask;
      float ph(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x+p.y)*p.z); }
      float pn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(mix(ph(i),ph(i+vec3(1,0,0)),f.x), mix(ph(i+vec3(0,1,0)),ph(i+vec3(1,1,0)),f.x), f.y),
                   mix(mix(ph(i+vec3(0,0,1)),ph(i+vec3(1,0,1)),f.x), mix(ph(i+vec3(0,1,1)),ph(i+vec3(1,1,1)),f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 d = max(vHalf - abs(vLp), 0.0);
        float edge = d.x + d.y + d.z - min(d.x,min(d.y,d.z)) - max(d.x,max(d.y,d.z));     // middle value = distance to an edge
        float n = pn(vW*3.2)*0.70 + pn(vW*9.0)*0.23 + pn(vW*25.0)*0.07;
        float cx = min(abs(vW.x + 2.66), abs(vW.x + 0.50)), cy = min(abs(vW.y - 1.62), abs(vW.y - 4.55));
        float corner = 1.0 - smoothstep(0.15, 0.80, length(vec2(cx, cy))), sill = 1.0 - smoothstep(1.55, 1.70, vW.y);
        float wear = max(corner, sill*0.45);
        float v = n + wear*(0.30 + 0.12*(1.0 - smoothstep(0.0, 0.07, edge))) - 0.095;
        float aw = max(fwidth(v), 0.006);
        chipMask = smoothstep(0.700 - aw, 0.700 + aw, v);
        float grain = pn(vW * (vHalf.x > vHalf.y ? vec3(5.0, 55.0, 55.0) : vec3(55.0, 5.0, 55.0)));   // runs along the piece
        vec3 wood = mix(vec3(0.14,0.070,0.032), vec3(0.33,0.19,0.085), grain) * (0.55 + 0.45*smoothstep(0.700, 0.735, v));
        float lip = smoothstep(0.645, 0.690, v)*(1.0-chipMask);   // pale raised paint edge round each chip
        diffuseColor.rgb = mix(diffuseColor.rgb*(1.0 + 0.55*lip), wood, chipMask); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.8, chipMask);`);
  };
  m.customProgramCacheKey = () => 'paint';
  return m;
}
export function withHalf(geo, w, h, d) { const n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([w / 2, h / 2, d / 2], i * 3); geo.setAttribute('halfSize', new THREE.BufferAttribute(a, 3)); return geo; }

// ---- a tumbler of water and the light it focuses on the counter (FAKED: a painted pattern, not traced light)
export function makeTumbler(M, x, z, keyDir, caustics) {
  const g = new THREE.Group();
  const add = (o, shadow = false) => { o.userData.noShadow = !shadow; o.position.x += x; o.position.z += z; g.add(o); return o; };
  const glass = M.glass.clone(); glass.opacity = 0.16; glass.envMapIntensity = 0.7; glass.color = hex('#4a6478'); glass.envMap = M.glass.envMap;
  add(lathe([[0, 0], [0.19, 0], [0.215, 0.02], [0.262, 0.66], [0.255, 0.672], [0.247, 0.66], [0.205, 0.07], [0, 0.065]], glass, 80, 64));
  const water = new THREE.MeshPhysicalMaterial({ color: hex('#2f5570'), roughness: 0.04, transparent: true, opacity: 0.24, depthWrite: false, envMap: glass.envMap, envMapIntensity: 0.5 });
  add(lathe([[0, 0.07], [0.20, 0.07], [0.235, 0.40], [0, 0.40]], water, 40, 64));
  const rimM = M.steel.clone(); rimM.roughness = 0.12; rimM.color = hex('#dfefff');
  add(mesh(new THREE.TorusGeometry(0.255, 0.009, 8, 72).rotateX(Math.PI / 2), rimM, 0, 0.668, 0));
  add(mesh(new THREE.TorusGeometry(0.235, 0.006, 8, 72).rotateX(Math.PI / 2), rimM, 0, 0.40, 0));
  const glint = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.72, 1.0), transparent: true, opacity: 0.55, depthWrite: false });
  for (const [a, w] of [[-0.75, 0.14], [0.95, 0.06]])     // two thin vertical reflections on the wall of the glass
    add(mesh(new THREE.CylinderGeometry(0.259, 0.219, 0.54, 8, 1, true, a, w), glint, 0, 0.34, 0));
  if (!caustics) return g;
  // pattern runs away from the key light
  const away = new THREE.Vector2(-keyDir.x, -keyDir.z).normalize();
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2,
    vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec2 vP;
      void main(){                                 // x: along the light (0..1), y: across
        vec2 p = vec2((vP.x - 0.40)/0.40, vP.y/0.62);
        float outer = 1.0 - smoothstep(0.90, 1.04, length(p));
        float crescent = outer * smoothstep(0.55, 1.10, length((p - vec2(-0.55, 0.0))/vec2(1.0, 1.06)));   // the focused arc
        float pool = 1.0 - smoothstep(0.35, 1.10, length(p));
        float a = crescent*0.85 + pool*0.20;
        gl_FragColor = vec4(vec3(0.34,0.56,0.82)*a, 1.0); }` });
  const pl = mesh(new THREE.PlaneGeometry(1.0, 1.30, 1, 1).translate(0.5, 0, 0), mat, x + away.x * 0.10, 0.006, z + away.y * 0.10);
  pl.rotation.set(-Math.PI / 2, 0, Math.atan2(-away.y, away.x)); pl.userData.noShadow = true; g.add(pl);
  return g;
}

// ---- a wordless sticker, projected onto the sleeper's rounded corner so it wraps the curve
function stickerTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  const disc = (cx, cy, r, col) => { x.fillStyle = col; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); };
  const petals = (r, col) => { for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4 - Math.PI / 2; disc(128 + Math.cos(a) * 62, 128 + Math.sin(a) * 62, r, col); } disc(128, 128, r + 12, col); };
  petals(52, '#f3ead8'); petals(40, '#3f9c98'); disc(128, 128, 30, '#e8722a'); disc(118, 118, 9, '#ffd08a');
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2; return t;
}
export function addSticker(root, body, pos, normal, size) {
  root.updateMatrixWorld(true);
  const helper = new THREE.Object3D(); helper.position.copy(pos); helper.lookAt(pos.clone().add(normal)); helper.rotateZ(0.25);
  const geo = new DecalGeometry(body, pos, helper.rotation, new THREE.Vector3(size, size, size * 1.6));
  const m = new THREE.MeshStandardMaterial({ map: stickerTexture(), transparent: true, alphaTest: 0.4, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false });
  const d = new THREE.Mesh(geo, m); d.userData.noShadow = true; d.receiveShadow = true; root.add(d); return d;
}

// ---- displacement: relief you can see in silhouette and shadow
export function reliefTile(w, h, seed) {
  const nx = 22, ny = 14, g = new THREE.PlaneGeometry(w, h, nx, ny), p = g.attributes.position, uv = g.attributes.uv, R = rng(seed);
  const cx = (R() < 0.5 ? -1 : 1) * w / 2, cy = (R() < 0.5 ? -1 : 1) * h / 2, chip = 0.04 + R() * 0.06;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i);
    const e = Math.min(w / 2 - Math.abs(x), h / 2 - Math.abs(y));           // distance inside the tile
    const bevel = Math.sqrt(clamp01(e / 0.05));
    let z = -0.008 + 0.046 * bevel + (fbm(x * 3.5 + seed * 3.7, y * 3.5 + seed, 4096, 4096, 3) - 0.5) * 0.010 * bevel;
    z -= 0.022 * clamp01(1 - Math.hypot(x - cx, y - cy) / chip);              // knocked-off corner
    p.setZ(i, z); uv.setXY(i, x * 0.9, y * 0.9); }
  g.computeVertexNormals(); return g;
}

// counter front edge: a swept rounded nosing, optionally chipped and uneven
export function nosing(material, chipped, z0, r, x0 = -5, x1 = 5) {
  const nx = 700, na = 20, pos = [], uv = [], idx = [], col = [];
  for (let i = 0; i <= nx; i++) { const x = x0 + (x1 - x0) * i / nx;
    for (let j = 0; j <= na; j++) { const a = j / na * Math.PI; let cy = -r + r * Math.cos(a), cz = z0 + r * 0.62 * Math.pow(Math.sin(a), 0.7);
      if (chipped) { const w = Math.sin(a);
        const wav = (fbm(x * 2.6, j * 0.12, 4096, 4096, 3) - 0.5) * 0.045;
        const bite = Math.max(0, vnoise(x * 3.1 + 40, j * 0.16) - 0.70) * 0.18 * Math.exp(-Math.pow((a - 0.75) / 0.55, 2));
        cz += (wav - bite) * w; cy -= bite * 0.75; }
      pos.push(x, cy, cz); uv.push(x / 6.4, (z0 + a * r) / 4.6);
      const worn = 1 + Math.pow(Math.sin(a), 2) * (0.10 + 0.55 * Math.max(0, fbm(x * 1.7 + 9, j * 0.05, 4096, 4096, 3) - 0.45)); col.push(worn, worn * 0.97, worn * 0.93); } }
  for (let i = 0; i < nx; i++) for (let j = 0; j < na; j++) { const a = i * (na + 1) + j, b = a + na + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

// ---- moonlight in the air: soft additive sheets between the window and the lead, depth-tested so things stand in front of
// the beam, with dust adrift in it. Pure function of t.
export function moonBeam(win) {
  const g = new THREE.Group(), C = new THREE.Vector2(win.x0 + 1.05, win.y1 - 0.95), D = new THREE.Vector2(0.88, -0.475);
  const col = new THREE.Color(0.30, 0.50, 1.0), Z = [-1.95, -1.78, -1.60];
  const sheetMat = (k, seed) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { C: { value: C }, D: { value: D }, col: { value: col }, k: { value: k }, t: { value: 0 }, seed: { value: seed } },
    vertexShader: `varying vec2 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xy; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec2 vW; uniform vec2 C, D; uniform vec3 col; uniform float k, t, seed;
      float g(float x, float s){ return exp(-x*x/(s*s)); }
      void main(){ vec2 q = vW - C; float along = dot(q, D), w = 0.40 + 0.12*max(along, 0.0), a = dot(q, vec2(-D.y, D.x))/w;
        float rays = g(a - 0.52, 0.27) + 0.85*g(a + 0.42, 0.30) + 0.16*g(a, 1.1);
        rays *= 1.0 + 0.10*sin(a*7.0 + seed + t*0.55)*sin(a*3.1 - seed*2.0 - t*0.31);
        float f = smoothstep(-0.35, 0.75, along)*(1.0 - smoothstep(1.9, 4.3, along))*smoothstep(0.15, 1.1, vW.y);
        gl_FragColor = vec4(col*rays*f*k, 1.0); }` });
  const sheets = Z.map((z, i) => { const m = mesh(new THREE.PlaneGeometry(6.5, 5.0), sheetMat(0.062, i * 2.1), 0.0, 2.2, z); m.userData.noShadow = true; g.add(m); return m; });
  const R = rng(77), dot = new THREE.PlaneGeometry(1, 1);
  const moteMat = (a) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: a } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec2 vUv; uniform float k; void main(){ gl_FragColor = vec4(vec3(0.55,0.72,1.0)*k*(1.0 - smoothstep(0.10, 1.0, length(vUv*2.0 - 1.0))), 1.0); }` });
  const motes = Array.from({ length: 45 }, () => { let s, a; do { s = 1.3 + R() * 2.0; a = (R() * 2 - 1) * 0.8 * (0.40 + 0.12 * s); } while (C.x + D.x * s - D.y * a < win.x1 + 0.45);   // none over the window: there they read as stars
   
    const m = mesh(dot, moteMat(0.07 + 0.40 * R() * R() * R()), C.x + D.x * s - D.y * a, C.y + D.y * s + D.x * a, -1.9 + R() * 0.75);
    m.scale.setScalar(0.018 + 0.030 * R()); m.userData.noShadow = true; g.add(m);
    return { m, x: m.position.x, y: m.position.y, p: R() * 6.3, q: R() * 6.3, v: 0.015 + 0.04 * R() }; });
  g.update = (t) => {
    for (const s of sheets) s.material.uniforms.t.value = t;
    for (const o of motes) o.m.position.set(o.x + 0.045 * Math.sin(t * 0.7 + o.p) + 0.02 * t * (o.p - 3) / 3, o.y - o.v * t + 0.03 * Math.sin(t * 0.9 + o.q), o.m.position.z);
  };
  return g;
}

// ---- contact occlusion on a surface: a rounded-rectangle footprint (half sizes a, b, corner radius rc) that darkens what lies
// round it. The falloff is measured in screen pixels (the counter is seen at a grazing angle: about 200 px per unit across
// and 55 px per unit in depth), so it is as wide in front of an object as beside it.
export function contactShade(a, b, rc, k, fall, clip = 0, zEnd = 1e3) {
  const mx = 3 * fall / 200, mz = 3 * fall / 55;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * (a + mx), 2 * (b + mz)).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2,
    uniforms: { ext: { value: new THREE.Vector2(a, b) }, rc: { value: rc }, k: { value: k }, fall: { value: fall }, clip: { value: clip }, zEnd: { value: zEnd } },
    vertexShader: `varying vec2 vP; varying vec4 vAxes; varying float vZ; void main(){ vZ = (modelMatrix*vec4(position,1.0)).z; vP = position.xz; vAxes = vec4(modelMatrix[0].x, modelMatrix[0].z, modelMatrix[2].x, modelMatrix[2].z); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec2 vP; varying vec4 vAxes; uniform vec2 ext; uniform float rc, k, fall, clip, zEnd; varying float vZ;
      void main(){ if (vZ > zEnd || (clip > 0.0 && length(vP) > clip)) discard;
        vec2 core = ext - rc, q = vP - clamp(vP, -core, core); float d = length(q);
        vec2 out_ = d > rc ? q*(1.0 - rc/d) : vec2(0.0);
        vec2 w = out_.x*vAxes.xy + out_.y*vAxes.zw;
        float s = length(w*vec2(200.0, 55.0))/fall;
        gl_FragColor = vec4(0.0, 0.0, 0.0, k*exp(-s*s)); }` }));
  m.userData.noShadow = true; m.renderOrder = -1;
  return m;
}
