/* The hole (a matt black ball in a burning wreath of loved objects) and the close bed of the same objects.
   Both are pure: the same pose gives the same picture. Output is linear HDR; the caller supplies tone map and bloom.

   buildHole(THREE, { radius = 1, seed = 11, count = 8200 }) -> { group, set(pose) }
     The ball has `radius`; the wreath lies in the group's XZ plane (face +Y), radii 1.25..2.0 x radius.
     Azimuths are measured from +Z towards +X. Angles in radians.
     t        object clock, seconds (jostle, embers)
     spin     turn of the wreath; omitted: 4 degrees a second from t
     tilt     default 12 degrees          cock {dir, amount}  face leans towards azimuth dir
     dip      near edge: + down, - up (the flick)             dipDir  azimuth of that edge, default 0
     droop    outer edge sags             lift   outer edge rises            crown 0..1 -> folds up to 80 degrees
     hop      0..1, one lap of objects hopping in turn        glow   brightness, default 1 (ramp over >= 0.5 s)
     gap      {angle, open 0..1, view: Vector3 to the camera in group space, up: Vector3 screen-up in group space,
              radius 2.65, size 2.15}. The near side swells into an apron (out to about 4.3 x radius) round a giant
              outline of the suit; ramp `open` over 1.2 s and hold. From the shot 7 test camera (50 degree vertical fov,
              56 degrees above the plane, 10 away, aimed at (0, 0, 0.55)) it spans over a third of the frame width.
     still    0..1, holds its breath. Give stillAt = the clock time of the freeze to stop dead where it is.

   buildBed(THREE, { radius = 4, seed = 5, count = 1100 }) -> { group, set(pose) }
     A floor of things in the XZ plane, top of the pile near y = 0, objects about 0.5 across (suit head = 0.5).
     glow, part 0..1 (clears a round space at the origin), hop 0..1, lean 0..1 (neighbours lean in to see), t, still, stillAt */
import { buildProps } from './props.js';

const TAU = Math.PI * 2;
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// smooth noise round a circle: n knots
const ringNoise = (R, n) => { const k = Array.from({ length: n }, () => R()); return (th) => { const u = ((th / TAU) % 1 + 1) % 1 * n, i = Math.floor(u), f = u - i, s = f * f * (3 - 2 * f); return k[i % n] + (k[(i + 1) % n] - k[i % n]) * s; }; };

const COMMON = `
  uniform float coreOn, fade, dither;
  void fadeOut(float a){ if (a < 0.999 && fract(sin(dot(gl_FragCoord.xy + dither*61.7, vec2(12.9898,78.233)))*43758.5453) > a) discard; }
  vec3 fire(float h){ if (coreOn > 0.5) return h < 0.55 ? mix(vec3(0.20,0.022,0.006), vec3(1.0,0.34,0.035), h/0.55) : mix(vec3(1.0,0.34,0.035), vec3(1.0,0.86,0.60), clamp((h-0.55)/0.45, 0.0, 1.0));
    vec3 rose = vec3(1.0, 0.085, 0.19), deep = vec3(0.30, 0.012, 0.11), white = vec3(1.0, 0.80, 0.82);
    return h < 0.55 ? mix(deep, rose, h/0.55) : mix(rose, white, pow(clamp((h-0.55)/0.45, 0.0, 1.0), 1.4)); }`;

function materials(THREE, uni) {
  const body = new THREE.ShaderMaterial({
    uniforms: uni,
    vertexShader: `uniform vec3 coreDir; attribute float lit; attribute vec2 heat; varying vec3 vN, vP, vC; varying float vLit; varying vec2 vHeat;
      void main(){ vec4 mv = modelViewMatrix * instanceMatrix * vec4(position,1.0); vP = mv.xyz;
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); vC = normalize(mat3(modelViewMatrix) * coreDir); vLit = lit; vHeat = heat; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float glow; varying vec3 vN, vP, vC; varying float vLit; varying vec2 vHeat; ${COMMON}
      void main(){ vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; vec3 v = normalize(-vP);
        float h = vHeat.x, top = vHeat.y;                       // top: 0 buried .. 1 front layer
        float rim = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 2.2);
        fadeOut(coreOn > 0.5 ? fade * (1.0 - smoothstep(0.75, 0.75 + 2.6*fade, -vP.z)) : fade);
        if (coreOn > 0.5) {                                        // the core is the lamp: white-hot edges towards it, near-black away
          float face = max(dot(n, vC), 0.0), deep = 0.25 + 0.75*top;
          vec3 k = vec3(0.006,0.0018,0.0012)*(0.5+top) + fire(min(1.0, 0.35 + 0.65*face)) * (face*face*face*1.1 + rim*face*7.0 + rim*0.10 + face*0.05) * deep * (0.55 + 1.1*h) * glow;
          k += fire(0.45) * vLit * 0.09 * deep;
          gl_FragColor = vec4(mix(k*1.7, fire(0.4)*0.16, smoothstep(0.7, 2.6, -vP.z)), 1.0); return; }
        vec3 c = mix(vec3(0.007,0.0015,0.014), vec3(0.036,0.0075,0.058), top);
        c *= (0.25 + 0.2*step(0.2, top) + 0.75*top*0.0) + 0.75*max(dot(n, normalize(vec3(-0.35,0.6,0.7))), 0.0);
        c += (fire(h) * rim * (0.07 + 1.15*h*h) + vec3(0.30, 0.012, 0.09) * h*h*h * 0.55) * glow;
        c += fire(min(1.0, 0.35 + 0.6*h)) * vLit * (0.06 + 0.48*h) * (0.35 + 0.65*top) * glow;
        gl_FragColor = vec4(c, 1.0); }`,
    side: THREE.DoubleSide,
  });
  const rim = new THREE.ShaderMaterial({
    uniforms: uni,
    vertexShader: `attribute vec3 hull; attribute vec2 heat; uniform float pxAng, width; varying vec2 vHeat;
      void main(){ mat4 m = modelViewMatrix * instanceMatrix; vec4 mv = m * vec4(position,1.0);
        float s = length(m[0].xyz); vec3 n = normalize(mat3(m) * hull);
        float w = clamp(width * s, 0.55 * pxAng * -mv.z, 3.2 * pxAng * -mv.z);
        mv.xyz += vec3(n.xy, n.z*0.3) * w; vHeat = heat; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float glow; varying vec2 vHeat; ${COMMON}
      void main(){ if (coreOn > 0.5) discard; float h = vHeat.x, top = vHeat.y;
        gl_FragColor = vec4(fire(h) * (0.03 + 1.75*h*h*h) * (0.45 + 0.55*top) * glow, 1.0); }`,
    side: THREE.BackSide,
  });
  const soft = (vs, fs) => new THREE.ShaderMaterial({ uniforms: uni, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const haze = soft(
    `attribute vec3 at; attribute vec3 kind; varying vec2 vUv; varying vec3 vK;
     void main(){ vec4 mv = modelViewMatrix * vec4(at,1.0); float s = length(modelViewMatrix[0].xyz);
       mv.xy += position.xy * kind.x * s; vUv = position.xy; vK = kind; gl_Position = projectionMatrix * mv; }`,
    `uniform float glow; varying vec2 vUv; varying vec3 vK; ${COMMON}
     float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5453); }
     float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
     void main(){ float r = length(vUv); float a = max(0.0, 1.0 - r); a *= a * (0.35 + 1.3*vn(vUv*2.7 + vK.z*31.0));
       gl_FragColor = vec4(fire(vK.y) * a * (0.16 + 0.8*vK.y*vK.y) * glow, 1.0); }`);
  const ember = soft(
    `attribute float size; attribute float heatP; uniform float pxAng; varying float vH, vA;
     void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); float s = length(modelViewMatrix[0].xyz);
       float px = size * s / (pxAng * -mv.z);  vA = min(1.0, px*px); gl_PointSize = clamp(px, 1.0, 14.0); vH = heatP; gl_Position = projectionMatrix * mv; }`,
    `uniform float glow; varying float vH, vA; ${COMMON}
     void main(){ float a = max(0.0, 1.0 - length(gl_PointCoord - 0.5)*2.0); gl_FragColor = vec4(fire(vH) * a * vA * 2.2 * glow, 1.0); }`);
  // flames lying in the ring, licking outward under the objects, so that the things stand dark against fire
  const flame = new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 fl; varying vec4 vF; void main(){ vF = fl; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float glow, time; varying vec4 vF; ${COMMON}
      float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ return 0.55*vn(p) + 0.3*vn(p*2.1 + 7.3) + 0.15*vn(p*4.3 + 1.7); }
      void main(){ float x = vF.x, u = vF.y, seed = vF.z, k = vF.w;
        vec2 q = vec2(x*1.6 + seed*31.0, u*2.6 - time*0.6);
        q.x += (fbm(q*1.3 + 11.0) - 0.5) * 1.8 * u;                       // the tongue curls as it rises
        float n = fbm(q*vec2(1.5, 1.0));
        float body = (1.0 - x*x) * smoothstep(0.0, 0.2, u) * (1.0 - u);
        float a = smoothstep(0.10 + 0.34*u, 0.34 + 0.42*u, n * body * 1.55) + 0.25 * body * n;
        a *= smoothstep(0.02, 0.35, k);
        float h = clamp(0.20 + 0.72*k*(1.0 - u*1.3) + 0.45*(n - 0.5), 0.0, 1.0);
        gl_FragColor = vec4(fire(h) * a * (0.5 + 1.6*k) * glow, 1.0); }` });
  return { body, rim, haze, ember };
}

/* the wreath: shaded forms lit from the inner fire, dark outside, hazed with depth; outlines only on things seen large */
const FOG = `uniform float fogD, fogR; float fogAt(float z){ return 0.75 * smoothstep(fogD - 0.3*fogR, fogD + 2.4*fogR, z); }`;
function ringMaterials(THREE, uni) {
  const body = new THREE.ShaderMaterial({
    uniforms: uni, side: THREE.DoubleSide,
    vertexShader: `attribute float lit; attribute vec2 heat; varying vec3 vN, vP, vL; varying float vLit; varying vec2 vHeat;
      void main(){ vec4 mv = modelViewMatrix * instanceMatrix * vec4(position,1.0); vP = mv.xyz;
        vec3 at = instanceMatrix[3].xyz; vec3 core = vec3(normalize(at.xz + 1e-5) * 1.05, -0.22).xzy;
        vL = (modelViewMatrix * vec4(core,1.0)).xyz - mv.xyz;
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); vLit = lit; vHeat = heat; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float glow; varying vec3 vN, vP, vL; varying float vLit; varying vec2 vHeat; ${COMMON} ${FOG}
      void main(){ vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; vec3 v = normalize(-vP), L = normalize(vL);
        float h = vHeat.x, top = min(vHeat.y, 1.0), edge = max(vHeat.y - 1.0, 0.0);
        float rim = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 2.4), face = max(dot(n, L), 0.0);
        vec3 c = mix(vec3(0.0025,0.0006,0.0055), vec3(0.017,0.0038,0.030), top) * (0.3 + 1.9*max(dot(n, normalize(vec3(-0.5,0.75,0.35))), 0.0));
        c += fire(h) * h * h * (0.05 + 0.95*face + 0.55*rim + vLit*0.3) * glow;                 // lit from the fire inside
        c += vec3(0.62, 0.028, 0.14) * rim * (0.24 + 0.45*face + 0.12*h) * glow;               // the burning rim
        c += fire(0.85) * edge * (0.10 + 0.9*rim);
        c = mix(c, vec3(0.020,0.006,0.034), fogAt(-vP.z));
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const rim = new THREE.ShaderMaterial({
    uniforms: uni, side: THREE.BackSide,
    vertexShader: `attribute vec3 hull; attribute vec2 heat; uniform float pxAng, width; varying vec2 vHeat; varying float vBig, vZ;
      void main(){ mat4 m = modelViewMatrix * instanceMatrix; vec4 mv = m * vec4(position,1.0);
        vec4 o = m * vec4(0.0,0.0,0.0,1.0); float s = length(m[0].xyz); vec3 n = normalize(mat3(m) * hull);
        float big = smoothstep(22.0, 70.0, s / (pxAng * -o.z)); vBig = max(big, clamp(heat.y - 1.0, 0.0, 1.0)); vZ = -mv.z;
        float w = clamp(width * s * 0.7, 0.5 * pxAng * -mv.z, 2.6 * pxAng * -mv.z) * step(0.001, vBig);
        mv.xyz += vec3(n.xy, n.z*0.3) * w; vHeat = heat; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float glow; varying vec2 vHeat; varying float vBig, vZ; ${COMMON} ${FOG}
      void main(){ if (vBig < 0.02) discard; float h = vHeat.x, edge = clamp(vHeat.y - 1.0, 0.0, 1.0);
        vec3 c = fire(max(h, 0.3 + 0.55*edge)) * (0.06 + 0.9*h*h*h + 1.2*edge) * vBig * glow;
        gl_FragColor = vec4(mix(c, vec3(0.020,0.006,0.034), fogAt(vZ)), 1.0); }`,
  });
  const add = (vs, fs, extra = {}) => new THREE.ShaderMaterial({ uniforms: uni, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...extra });
  // the narrow white-hot throat: a ragged band of fire under the things, at the inner edge
  const throat = add(
    `attribute vec3 fl; varying vec3 vF; varying float vZ; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vZ = -mv.z; vF = fl; gl_Position = projectionMatrix * mv; }`,
    `uniform float glow, time; varying vec3 vF; varying float vZ; ${COMMON} ${FOG}
     float h31(vec3 p){ return fract(sin(dot(p, vec3(41.3,289.1,97.7)))*43758.5453); }
     float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x), mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x), f.y), mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x), mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x), f.y), f.z); }
     void main(){ float th = vF.x, r = vF.y;
       vec3 q = vec3(cos(th)*14.0, sin(th)*14.0, r*9.0 + time*0.5);
       float n = 0.65*vn(q) + 0.35*vn(q*2.3 + 5.0);
       float x = r - 1.265 - (n - 0.5)*0.11;
       float a = x < 0.0 ? smoothstep(-0.085, 0.0, x) : exp(-x/0.085);
       float deep = exp(-max(x,0.0)/0.34) * smoothstep(-0.05, 0.05, x) * smoothstep(1.95, 1.6, r);
       float torn = smoothstep(0.30, 0.68, vn(q*1.7 + 9.0));
       vec3 c = fire(clamp(0.82 - x*2.4, 0.0, 1.0)) * a * (0.08 + 1.3*torn*n*1.4) + fire(0.40) * deep * (0.10 + 0.55*n*n);
       gl_FragColor = vec4(c * glow * vF.z * (1.0 - fogAt(vZ)), 1.0); }`, { side: THREE.DoubleSide });
  // thin sparks: line segments, bright at the head
  const spark = add(
    `attribute vec2 sp; varying vec2 vS; varying float vZ; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vZ = -mv.z; vS = sp; gl_Position = projectionMatrix * mv; }`,
    `uniform float glow; varying vec2 vS; varying float vZ; ${COMMON} ${FOG}
     void main(){ gl_FragColor = vec4(fire(vS.y) * vS.x * 2.6 * glow * (1.0 - fogAt(vZ)), 1.0); }`);
  const base = materials(THREE, uni);
  return { body, rim, throat, spark, haze: base.haze, ember: base.ember };
}

function makeUniforms(THREE) { return { coreOn: { value: 0 }, coreDir: { value: new THREE.Vector3(0, 0, -1) }, fade: { value: 1 }, dither: { value: 0 }, fogD: { value: 1e6 }, fogR: { value: 1 }, time: { value: 0 }, glow: { value: 1 }, pxAng: { value: 0.001 }, width: { value: 0.035 } }; }
function watchCamera(THREE, mesh, uni) {
  const size = new THREE.Vector2(), c = new THREE.Vector3();
  mesh.onBeforeRender = (renderer, scene, camera) => {
    const rt = renderer.getRenderTarget(); if (rt) size.set(rt.width, rt.height); else renderer.getDrawingBufferSize(size);
    uni.pxAng.value = 2 / (camera.projectionMatrix.elements[5] * size.y); uni.pxAng.needsUpdate = true;
    if (uni.centre) { c.setFromMatrixPosition(uni.centre.matrixWorld); uni.fogR.value = uni.centre.matrixWorld.getMaxScaleOnAxis(); uni.fogD.value = c.distanceTo(camera.position); }
  };
}

/* one pair of instanced meshes (body + burning outline) per prop */
function instanceSet(THREE, props, items, mat, uni, parent) {
  const byType = props.map(() => []);
  items.forEach((it) => byType[it.type].push(it));
  return byType.map((list, k) => {
    const geo = props[k].geo.clone();
    const heat = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, list.length) * 2), 2); heat.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('heat', heat);
    const body = new THREE.InstancedMesh(geo, mat.body, Math.max(1, list.length)); body.count = list.length;
    const rim = new THREE.InstancedMesh(geo, mat.rim, Math.max(1, list.length)); rim.count = list.length; rim.instanceMatrix = body.instanceMatrix;
    body.frustumCulled = rim.frustumCulled = false; watchCamera(THREE, body, uni); watchCamera(THREE, rim, uni);
    parent.add(body, rim);
    return { list, body, heat };
  });
}

// smooth 3D value noise, for the field of fire
const hsh = (x, y, z) => { let n = (x * 374761393 + y * 668265263 + z * 1274126177) | 0; n = Math.imul(n ^ (n >>> 13), 1103515245); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let u = x - i, v = y - j, w = z - k; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(hsh(i, j, k), hsh(i + 1, j, k), u), l(hsh(i, j + 1, k), hsh(i + 1, j + 1, k), u), v), l(l(hsh(i, j, k + 1), hsh(i + 1, j, k + 1), u), l(hsh(i, j + 1, k + 1), hsh(i + 1, j + 1, k + 1), u), v), w);
}
/* one gradient of heat: white at the inner rim, rose, then near-black plum; a slight ripple drifts inwards */
function heatOf(r, th, t) {
  const g = r < 1.33 ? 1 : r < 1.6 ? 1 - 0.48 * smooth(1.33, 1.6, r) : 0.52 - 0.45 * smooth(1.6, 1.93, r);
  return g + (noise3(Math.cos(th) * 9 + 20, Math.sin(th) * 9 + 20, r * 3.5 + t * 0.3) - 0.5) * 0.2 * (0.3 + g);
}

/* ------------------------------------------------------------------ the gap: a small round-headed suit in a pointed hat.
   Signed distance in a frame where the figure is 1 tall (hat tip +0.5, soles -0.5). */
export function suitShape(x, y) {
  const ell = (cx, cy, rx, ry) => (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);
  const cap = (ax, ay, bx, by, r) => { const px = x - ax, py = y - ay, dx = bx - ax, dy = by - ay, h = clamp((px * dx + py * dy) / (dx * dx + dy * dy)); return Math.hypot(px - dx * h, py - dy * h) - r; };
  const tri = (p) => { let d = 1e9, s = 1; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const ex = p[j][0] - p[i][0], ey = p[j][1] - p[i][1], wx = x - p[i][0], wy = y - p[i][1], h = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey)); d = Math.min(d, (wx - ex * h) ** 2 + (wy - ey * h) ** 2); const c1 = y >= p[i][1], c2 = y < p[j][1], c3 = ex * wy > ey * wx; if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s; } return s * Math.sqrt(d); };
  return Math.min(
    ell(0, 0.06, 0.29, 0.185),                                                  // head, wide and round
    tri([[-0.11, 0.21], [0.14, 0.19], [0.085, 0.58]]) - 0.004,                  // party hat, tipped
    cap(0.085, 0.575, 0.085, 0.58, 0.042),                                      // its bobble
    tri([[-0.075, -0.09], [0.075, -0.09], [0.135, -0.34], [-0.135, -0.34]]) - 0.015, // barrel body under a narrow neck
    cap(-0.10, -0.17, -0.345, -0.235, 0.048), cap(0.10, -0.17, 0.345, -0.235, 0.048), // arms out
    cap(-0.085, -0.36, -0.13, -0.49, 0.055), cap(0.085, -0.36, 0.13, -0.49, 0.055)  // stub feet
  );
}

/* its edge, as points with outward normals */
const EDGE = (() => {
  const out = [], step = 0.011, e = 0.003;
  for (let y = -0.62; y <= 0.66; y += step) for (let x = -0.46; x <= 0.46; x += step) {
    const d = suitShape(x, y); if (Math.abs(d) > step) continue;
    let gx = suitShape(x + e, y) - suitShape(x - e, y), gy = suitShape(x, y + e) - suitShape(x, y - e); const L = Math.hypot(gx, gy) || 1; gx /= L; gy /= L;
    const px = x - gx * d, py = y - gy * d;
    if (!out.some((q) => (q[0] - px) ** 2 + (q[1] - py) ** 2 < 0.008 ** 2)) out.push([px, py, gx, gy]);
  }
  return out;
})();

export function buildHole(THREE, opts = {}) {
  const radius = opts.radius ?? 1, seed = opts.seed ?? 11, total = opts.count ?? 8200;
  const R = rng(seed), props = buildProps(THREE, 0), heroProps = buildProps(THREE, 1);
  const group = new THREE.Group(), inner = new THREE.Group(), ring = new THREE.Group();
  inner.scale.setScalar(radius); group.add(inner); inner.add(ring);
  inner.add(new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.0015, 0.0006, 0.0025), fog: false })));

  const uni = makeUniforms(THREE), mat = ringMaterials(THREE, uni);
  uni.centre = inner;
  const lump = ringNoise(R, 23), lump2 = ringNoise(R, 61), flame = ringNoise(R, 37), flame2 = ringNoise(R, 89);
  const outerAt = (th) => 2.0 + (lump(th) - 0.5) * 0.30 + (lump2(th) - 0.5) * 0.16;
  // heat: clumps and tongues, the same statistics all the way round (no brighter side)
  const heatAt = (r, th) => clamp(0.04 + 0.36 * smooth(0.42, 0.85, flame(th + (r - 1.6) * 0.8)) + 0.22 * smooth(0.45, 0.9, flame2(th - (r - 1.6) * 1.1)) + 0.20 * smooth(1.55, 2.08, r) + (R() - 0.5) * 0.36);
  const spikes = [2, 3, 4, 5, 6, 10, 10, 2, 4];
  const items = [];
  const make = (o) => {
    items.push(Object.assign({ thrown: R() < 0.022 ? 0.3 + R() * R() * 1.7 : 0, roll: 0, jit: (R() - 0.5) * 0.13, px: (R() - 0.5) * 0.9, py: (R() - 0.5) * 0.9, phase: R() * TAU, rate: 0.9 + R() * 1.7, wob: 0.05 + R() * 0.09, tumble: 0, axis: new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), edge: 0 }, o));
  };
  const nEdge = 260, nHero = 520, nTongue = 13, nBulk = total - nEdge - nHero - nTongue * 34;
  // bulk: small things, piled, thicker and larger towards the outline
  for (let i = 0; i < nBulk; i++) {
    const th = R() * TAU, u = Math.pow(R(), 0.72), out = outerAt(th), r = 1.25 + u * (out - 1.25);
    const y = (R() - 0.62) * 0.2;
    make({ type: Math.floor(R() * 12), r, th, y, s: (0.034 + 0.042 * u) * (0.7 + R() * 0.7), roll: (R() - 0.5) * 2.4, heat: heatAt(r, th), top: clamp((y + 0.12) / 0.2) * 0.62 });
  }
  // front layer: evenly spread, readable, standing with their heads outward
  for (let i = 0; i < nHero; i++) {
    const th = ((i * 0.618034) % 1) * TAU + (R() - 0.5) * 0.05, u = ((i + R() * 0.8) / nHero), out = outerAt(th), r = 1.31 + Math.sqrt(u) * (out - 1.38);
    make({ type: (i * 5 + Math.floor(i / 12)) % 12, r, th, y: 0.055 + R() * 0.085, s: (0.07 + 0.07 * Math.sqrt(u)) * (0.75 + R() * 0.55), roll: (R() - 0.5) * 0.9, heat: heatAt(r, th), top: 1, hero: true, tumble: R() < 0.06 ? (R() < 0.5 ? -1 : 1) : 0 });
  }
  // the outline: big things that break the edge
  for (let i = 0; i < nEdge; i++) {
    const th = (i / nEdge) * TAU + (R() - 0.5) * 0.07, big = Math.pow(R(), 2.6), r = outerAt(th) - 0.07 + R() * 0.09 + big * 0.05;
    const type = R() < 0.82 ? spikes[Math.floor(R() * spikes.length)] : Math.floor(R() * 12);
    make({ type, r, th, y: (R() - 0.4) * 0.12, s: 0.09 + 0.17 * big + 0.04 * R(), roll: (R() - 0.5) * 0.7, heat: clamp(heatAt(r, th) + 0.04), top: 0.6 + R() * 0.4, hero: true, edge: 1 });
  }
  // the points of the crown: thirteen heaps of things licking outwards, a mast or ladder or chair leg at each tip
  const points = Array.from({ length: nTongue }, (_, k) => ({ th: (k / nTongue) * TAU + (R() - 0.5) * 0.13, len: (k % 2 ? 0.45 : 0.68) + R() * 0.1 }));
  for (const q of points) {
    for (let i = 0; i < 34; i++) {
      const tip = i === 33, u = tip ? 1 : Math.pow(i / 33, 1.3), r = outerAt(q.th) - 0.12 + u * q.len, spread = 0.17 * Math.pow(1 - u, 1.6);
      const th = q.th + u * u * q.len * 0.22 + (R() - 0.5) * 2 * spread;
      make({ type: tip ? [10, 2, 4][Math.floor(R() * 3)] : Math.floor(R() * 12), r, th, y: (R() - 0.5) * 0.1 * (1 - u), s: tip ? 0.19 : (0.13 - 0.07 * u) * (0.8 + R() * 0.4), roll: (R() - 0.5) * (tip ? 0.2 : 1.4), jit: 0.05 + 0.1 * u, top: 0.85, edge: 1 });
    }
  }
  // giants that break the edge: a ship's hull, clock faces, ladders
  for (const [type, az, r, s, roll] of [[2, 1.15, 2.08, 0.92, -0.35], [1, -1.35, 1.98, 0.62, 0.25], [10, -2.55, 2.3, 1.05, 0.3], [10, 0.62, 2.22, 0.8, -0.5], [4, 2.5, 2.12, 0.6, 0.4], [2, -0.75, 2.05, 0.55, 0.5], [1, 3.05, 1.95, 0.45, -0.3], [2, 0.36, 2.16, 0.62, 0.3], [1, -0.4, 2.08, 0.46, -0.2], [0, -0.14, 2.12, 0.34, 0.2]])
    make({ type, r, th: az, y: 0.02, s, roll, px: 0.2, py: 0.35, jit: 0.1, top: 1, hero: true, edge: 1, wob: 0.015 });
  // held back under the pile: things that pour out to fill the apron when it makes room
  for (let i = 0; i < 1500; i++) {
    const d = clamp(Math.sqrt(-2 * Math.log(1 - R() * 0.98)) * 0.34 * (R() < 0.5 ? -1 : 1), -0.95, 0.95), r = 1.28 + R() * 0.72;
    make({ type: (i * 5 + Math.floor(i / 12)) % 12, r, th: d, y: -0.1 + R() * 0.14, s: 0.15 + R() * 0.09, roll: (R() - 0.5) * 1.6, top: 0.35 + R() * 0.55, hero: i % 4 === 0, swell: true });
  }
  // hero and edge objects use the finer geometry
  const lo = instanceSet(THREE, props, items.filter((it) => !it.hero), mat, uni, ring);
  const hi = instanceSet(THREE, heroProps, items.filter((it) => it.hero), mat, uni, ring);
  const sets = [...lo, ...hi];

  // haze: soft clumps inside the pile
  const NH = 520, quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  const hz = Array.from({ length: NH }, () => { const th = R() * TAU, r = 1.44 + R() * (outerAt(th) - 1.52); return { th, r, y: -0.13 + R() * 0.05, s: 0.08 + R() * 0.14, heat: clamp(0.20 + 0.6 * smooth(0.4, 0.85, flame(th + (r - 1.6) * 0.8))), k: R() }; });
  const hzAt = new THREE.InstancedBufferAttribute(new Float32Array(NH * 3), 3), hzKind = new THREE.InstancedBufferAttribute(new Float32Array(NH * 3), 3);
  quad.setAttribute('at', hzAt); quad.setAttribute('kind', hzKind); quad.instanceCount = NH;
  const hazeMesh = new THREE.Mesh(quad, mat.haze); hazeMesh.frustumCulled = false; hazeMesh.renderOrder = 2; ring.add(hazeMesh);
  const NA = 240, NS = 7, fGeo = new THREE.BufferGeometry(), fPos = new THREE.BufferAttribute(new Float32Array((NA + 1) * (NS + 1) * 3), 3), fDat = new THREE.BufferAttribute(new Float32Array((NA + 1) * (NS + 1) * 3), 3), fIdx = [];
  const radii = [1.14, 1.2, 1.27, 1.34, 1.44, 1.58, 1.75, 1.95];
  for (let i = 0; i < NA; i++) for (let j = 0; j < NS; j++) { const a = i * (NS + 1) + j, b = a + NS + 1; fIdx.push(a, b, a + 1, a + 1, b, b + 1); }
  fGeo.setIndex(fIdx); fGeo.setAttribute('position', fPos); fGeo.setAttribute('fl', fDat);
  const throat = new THREE.Mesh(fGeo, mat.throat); throat.frustumCulled = false; throat.renderOrder = 1; ring.add(throat);
  const NK = 750, sg = new THREE.BufferGeometry(), sPos = new THREE.BufferAttribute(new Float32Array(NK * 6), 3), sDat = new THREE.BufferAttribute(new Float32Array(NK * 4), 2);
  sg.setAttribute('position', sPos); sg.setAttribute('sp', sDat);
  const sk = Array.from({ length: NK }, () => ({ th: R() * TAU, r: 1.3 + Math.pow(R(), 0.7) * 0.9, life: 1.8 + R() * 3, ph: R(), up: 0.15 + Math.pow(R(), 2) * 0.8, sw: R() * TAU, h: 0.4 + R() * 0.6, k: 0.08 + Math.pow(R(), 4) * 0.7 }));
  const sparks = new THREE.LineSegments(sg, mat.spark); sparks.frustumCulled = false; sparks.renderOrder = 3; ring.add(sparks);
  // embers drifting out of the pile
  const NE = 420, eg = new THREE.BufferGeometry(), ePos = new THREE.BufferAttribute(new Float32Array(NE * 3), 3), eSize = new THREE.BufferAttribute(new Float32Array(NE), 1), eHeat = new THREE.BufferAttribute(new Float32Array(NE), 1);
  const em = Array.from({ length: NE }, () => { const th = R() * TAU; return { th, r: 1.28 + Math.pow(R(), 0.6) * (outerAt(th) - 1.1), y: -0.08 + R() * 0.2, life: 3 + R() * 4, ph: R(), sw: R() * TAU, s: 0.008 + Math.pow(R(), 3) * 0.02, h: 0.35 + R() * 0.65 }; });
  eg.setAttribute('position', ePos); eg.setAttribute('size', eSize); eg.setAttribute('heatP', eHeat);
  const embers = new THREE.Points(eg, mat.ember); embers.frustumCulled = false; embers.renderOrder = 3; watchCamera(THREE, embers, uni); ring.add(embers);

  // a fine line of sparks that traces the gap
  const NG = EDGE.length, gg = new THREE.BufferGeometry(), gPos = new THREE.BufferAttribute(new Float32Array(NG * 3), 3), gSize = new THREE.BufferAttribute(new Float32Array(NG), 1), gHeat = new THREE.BufferAttribute(new Float32Array(NG).fill(0.86), 1);
  gg.setAttribute('position', gPos); gg.setAttribute('size', gSize); gg.setAttribute('heatP', gHeat);
  const trace = new THREE.Points(gg, mat.ember); trace.frustumCulled = false; trace.renderOrder = 4; watchCamera(THREE, trace, uni); ring.add(trace);

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Qb = new THREE.Quaternion(), Qc = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), E = new THREE.Euler();
  const X = new THREE.Vector3(1, 0, 0), Yv = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), axis = new THREE.Vector3();
  const faceUp = new THREE.Quaternion().setFromAxisAngle(X, -Math.PI / 2);   // prop front -> +Y, prop up -> -Z

  function set(pose = {}) {
    const still = clamp(pose.still ?? 0), frozen = pose.stillAt !== undefined;
    const t = frozen ? (pose.t ?? 0) + ((pose.stillAt) - (pose.t ?? 0)) * still : (pose.t ?? 0);
    const live = frozen ? 1 : 1 - still;
    const spin = pose.spin ?? t * 4 * Math.PI / 180;
    const tilt = pose.tilt ?? 12 * Math.PI / 180, crown = clamp(pose.crown ?? 0), hop = pose.hop ?? 0;
    const dip = pose.dip ?? 0, dipDir = pose.dipDir ?? 0, droop = pose.droop ?? 0, lift = pose.lift ?? 0;
    uni.glow.value = pose.glow ?? 1;
    ring.quaternion.setFromAxisAngle(X, tilt);
    // it leans its whole wreath towards what it has noticed
    const lean = Math.sin(pose.cock?.amount ?? 0) * 0.5, leanDir = pose.cock?.dir ?? 0;
    ring.position.set(Math.sin(leanDir) * lean, 0, Math.cos(leanDir) * lean);
    if (pose.cock && pose.cock.amount) { const d = pose.cock.dir ?? 0; axis.set(Math.cos(d), 0, -Math.sin(d)); Qc.setFromAxisAngle(axis, pose.cock.amount); ring.quaternion.premultiply(Qc); }

    // gap frame, in ring space: two screen axes and the 2x2 that turns a screen push into a push along the plane
    let gap = null;
    const open = smooth(0, 1, pose.gap?.open ?? 0);
    if (open > 0.001) {
      const g = pose.gap, ga = g.angle ?? 0, inv = ring.quaternion.clone().invert();
      const view = g.view ? g.view.clone().applyQuaternion(inv).normalize() : new THREE.Vector3(0, 1, 0);
      const up = g.up ? g.up.clone().applyQuaternion(inv) : new THREE.Vector3(0, 0, -1);
      up.addScaledVector(view, -up.dot(view)).normalize(); const right = up.clone().cross(view).normalize();
      const rc = g.radius ?? 2.65, c = new THREE.Vector3(Math.sin(ga) * rc, 0.06, Math.cos(ga) * rc);
      const det = right.x * up.z - right.z * up.x;
      gap = { ga, right, up, c, det: Math.abs(det) < 0.2 ? 0.2 * Math.sign(det || 1) : det, size: g.size ?? 2.15, open };
    }

    // where the pose sends a point of the flat wreath
    const place = (r, th, y, out) => {
      if (crown > 0 && r > 1.45) { let pk = 0; for (const q of points) pk = Math.max(pk, Math.exp(-((wrap(th - spin - q.th) / 0.1) ** 2)) * (q.len > 0.56 ? 1 : 0.7)); r = 1.45 + (r - 1.45) * (1 + crown * (1.5 * pk - 0.1)); }
      let gw = 0;
      if (gap) { const d = wrap(th - gap.ga); gw = Math.exp(-((d / 0.62) ** 2)) * gap.open; r += Math.max(0, Math.min(r - 1.25, 0.72)) * 3.2 * gw; y += 0.1 * gw * Math.max(0, r - 1.25); }
      const d = Math.max(0, r - 1.25), e = clamp(d / 0.75);
      const near = smooth(0.15, 1, Math.cos(wrap(th - dipDir)));
      const phi = crown * 80 * Math.PI / 180 * smooth(0, 0.35, e + 0.12) + lift * e - droop * e * 1.0 - dip * near * smooth(0, 1, e);
      const rr = d > 0 ? 1.25 + d * Math.cos(phi) - y * Math.sin(phi) : r;
      const yy = d > 0 ? d * Math.sin(phi) + y * Math.cos(phi) : y;
      out.set(Math.sin(th) * rr, yy, Math.cos(th) * rr);
      return phi;
    };
    // push a point out of the silhouette; returns closeness to its edge (1 on the edge)
    const carve = (p, pad) => {
      if (!gap) return 0;
      const { right, up, c, det, size } = gap, k = size * (0.25 + 0.75 * gap.open);
      const dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z;
      let u = (dx * right.x + dy * right.y + dz * right.z) / k, v = (dx * up.x + dy * up.y + dz * up.z) / k;
      if (Math.abs(u) > 0.9 || Math.abs(v) > 1.05) return 0;
      const need = pad / k, u0 = u, v0 = v;
      let d = suitShape(u, v);
      if (d < need) {
        let best = null, bd = 1e9;
        for (const q of EDGE) { const dd = (q[0] - u) ** 2 + (q[1] - v) ** 2; if (dd < bd) { bd = dd; best = q; } }
        const depth = clamp(-d / 0.12);              // those from deep inside pile up a little further out
        const out = need + depth * 0.05 * ((Math.abs(p.x * 91.7 + p.z * 47.3) % 1) + 0.2);
        u = best[0] + best[2] * out; v = best[1] + best[3] * out; d = suitShape(u, v);
        if (d < need * 0.8) { const L = Math.hypot(u0, v0) || 1; u = (u0 / L) * 0.75; v = (v0 / L) * 0.75; d = suitShape(u, v); }
      }
      const du = (u - u0) * k * gap.open, dv = (v - v0) * k * gap.open;
      p.x += (du * up.z - dv * right.z) / det; p.z += (dv * right.x - du * up.x) / det;
      return gap.open * (1 - smooth(0.0, 0.075, d - need));
    };

    for (const s of sets) {
      const h = s.heat.array;
      s.list.forEach((it, i) => {
        const th = it.swell ? (gap ? gap.ga : 0) + it.th : it.th + spin;
        const phi = place(it.r, th, it.y, P);
        // jostle: each pushes its neighbours a little
        const w = t * it.rate + it.phase, amp = 0.012 * live * (0.5 + it.wob * 6);
        P.x += Math.sin(w) * amp; P.z += Math.cos(w * 1.31 + it.th * 40) * amp; P.y += Math.sin(w * 0.77 + 2) * amp * 0.7;
        let hp = 0;
        if (hop > 0 && hop < 1) { const lap = hop * 1.3 - (((it.th + spin) / TAU) % 1 + 1) % 1; if (lap > 0 && lap < 0.3) hp = Math.sin(Math.PI * lap / 0.3); P.y += hp * (0.11 + 0.07 * it.wob * 6); }
        const rimK = carve(P, it.s * 0.47);
        if (crown > 0 && it.thrown) P.y += crown * crown * it.thrown;
        // stand with the head outward, face to +Y, then follow the fold of the edge
        Q.setFromAxisAngle(Yv, th + Math.PI);
        if (phi) { Qb.setFromAxisAngle(X, phi); Q.multiply(Qb); }
        Q.multiply(faceUp);
        E.set(it.px + Math.sin(w * 0.9) * it.wob * live, it.py + Math.cos(w * 0.7) * it.wob * live, it.roll + Math.sin(w * 1.2) * it.wob * 1.5 * live + hp * 0.45 * Math.sin(it.phase));
        Qb.setFromEuler(E); Q.multiply(Qb);
        if (it.tumble) { Qb.setFromAxisAngle(it.axis, it.tumble * (t * 0.7 * live + it.phase)); Q.multiply(Qb); }
        const near = gap ? Math.exp(-((wrap(th - gap.ga) / 0.62) ** 2)) * gap.open : 0;
        const sc = it.s * (1 + crown * (it.edge ? 0.6 : it.thrown ? 0.7 : 0.25)) * (it.swell ? (gap ? smooth(0, 0.7, gap.open) : 0) : 1 + 0.35 * near) * (1 - 0.55 * rimK) * (1 + hp * 0.18);
        M.compose(P, Q, S.set(sc, sc, sc)); s.body.setMatrixAt(i, M);
        h[i * 2] = clamp(Math.max(heatOf(it.r, it.swell ? th - spin : it.th, t) + it.jit * 0.5 + hp * 0.4 + crown * (0.26 - 0.16 * smooth(1.6, 2.05, it.r)), rimK * 0.75)); h[i * 2 + 1] = rimK > 0.02 ? 1 + rimK : it.top;
      });
      s.body.instanceMatrix.needsUpdate = true; s.heat.needsUpdate = true;
    }
    trace.visible = !!gap;
    if (gap) {
      const { right, up, c, det, size } = gap, k = size * (0.25 + 0.75 * gap.open);
      EDGE.forEach((q, i) => {
        const du = (q[0] + q[2] * 0.008) * k, dv = (q[1] + q[3] * 0.008) * k;
        gPos.array.set([c.x + (du * up.z - dv * right.z) / det, c.y + 0.04, c.z + (dv * right.x - du * up.x) / det], i * 3);
        gSize.array[i] = 0.042 * gap.open;
      });
      gPos.needsUpdate = gSize.needsUpdate = true;
    }
    uni.time.value = t;
    { let v = 0;
      for (let i = 0; i <= NA; i++) for (let j = 0; j <= NS; j++) {
        const th = (i / NA) * TAU;
        place(radii[j], th, -0.11, P);
        const clear = gap ? 1 - gap.open * (1 - smooth(0.25, 0.6, Math.abs(wrap(th - gap.ga)))) : 1;
        fPos.array.set([P.x, P.y, P.z], v * 3); fDat.array.set([th - spin, radii[j], clear], v * 3); v++;
      }
      fPos.needsUpdate = fDat.needsUpdate = true; }
    // sparks stream inwards and up; in the crown they are thrown high
    sk.forEach((q, i) => {
      const a = ((t / q.life + q.ph) % 1 + 1) % 1, fade = Math.sin(Math.PI * a);
      for (let e = 0; e < 2; e++) {
        const b = Math.max(0, a - e * 0.045), rr = q.r - (0.55 * b * b + 0.1 * b) * (1 - crown);
        place(Math.max(1.08, rr), q.th + spin + b * 0.35 + 0.03 * Math.sin(q.sw + b * 11), b * q.up * (1 + 2.6 * crown) + 0.02, P);
        const k = carve(P, 0.03);
        sPos.array.set([P.x, P.y, P.z], i * 6 + e * 3); sDat.array.set([e ? 0 : fade * q.k * (1 - smooth(0, 0.4, k)), q.h], i * 4 + e * 2);
      }
    });
    sPos.needsUpdate = sDat.needsUpdate = true;
    hz.forEach((q, i) => {
      place(q.r, q.th + spin, q.y, P);
      const k = carve(P, q.s * 0.75);
      hzAt.array.set([P.x, P.y, P.z], i * 3); hzKind.array.set([q.s * (1 - (gap ? smooth(0, 0.6, k) : 0)), 0.5 * clamp(heatOf(q.r, q.th, t)), q.k], i * 3);
    });
    hzAt.needsUpdate = hzKind.needsUpdate = true;
    em.forEach((q, i) => {
      const a = ((t / q.life + q.ph) % 1 + 1) % 1, fade = Math.sin(Math.PI * a);
      place(Math.max(1.1, q.r - a * 0.28), q.th + spin + a * 0.2 + 0.05 * Math.sin(q.sw + a * 5), q.y + a * 0.5, P);
      const k = carve(P, 0.02);
      ePos.array.set([P.x, P.y, P.z], i * 3); eSize.array[i] = q.s * fade * (1 - k * 0.5); eHeat.array[i] = q.h;
    });
    ePos.needsUpdate = eSize.needsUpdate = eHeat.needsUpdate = true;
  }
  set({});
  return { group, set };
}

/* ------------------------------------------------------------------ the close bed */
export function buildBed(THREE, opts = {}) {
  const radius = opts.radius ?? 4, seed = opts.seed ?? 5, count = opts.count ?? 1100;
  const R = rng(seed), props = buildProps(THREE, 1);
  const group = new THREE.Group(), uni = makeUniforms(THREE), mat = materials(THREE, uni);
  uni.width.value = 0.022;
  const items = [];
  // three layers: spread readable things on top, darker ones packed beneath
  const layers = [[Math.round(count * 0.17), 0.0, 0.5, 1], [Math.round(count * 0.33), -0.55, 0.45, 0.3], [Math.round(count * 0.50), -1.15, 0.52, 0.0]];
  layers.forEach(([n, y, size, top], L) => {
    for (let i = 0; i < n; i++) {
      const r = radius * Math.sqrt((i + 0.5) / n) + (R() - 0.5) * 0.15, th = i * 2.399963 + L * 1.3 + (R() - 0.5) * 0.3;
      items.push({ type: (i * 5 + L * 3 + Math.floor(i / 12)) % 12, x: Math.sin(th) * r, z: Math.cos(th) * r, y: y + (R() - 0.5) * (L ? 0.3 : 0.34), s: size * (0.8 + R() * 0.45),
        roll: (R() - 0.5) * 2.2, px: (R() - 0.5) * 0.7, py: (R() - 0.5) * 0.9, phase: R() * TAU, rate: 0.7 + R() * 1.3, heat: clamp((0.14 + Math.pow(R(), 2.2) * 0.8) * (L === 0 ? 1 : L === 1 ? 0.62 : 0.4)), top, L });
    }
  });
  const sets = instanceSet(THREE, props, items, mat, uni, group);
  const NH = 90, quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  const at = new THREE.InstancedBufferAttribute(new Float32Array(NH * 3), 3), kind = new THREE.InstancedBufferAttribute(new Float32Array(NH * 3), 3);
  for (let i = 0; i < NH; i++) { const r = radius * Math.sqrt(R()), th = R() * TAU; at.array.set([Math.sin(th) * r, -1.25 + R() * 0.5, Math.cos(th) * r], i * 3); kind.array.set([0.3 + R() * 0.5, 0.06 + R() * 0.26, R()], i * 3); }
  quad.setAttribute('at', at); quad.setAttribute('kind', kind); quad.instanceCount = NH;
  const hz = new THREE.Mesh(quad, mat.haze); hz.frustumCulled = false; hz.renderOrder = 2; group.add(hz);
  const NE = 260, eg = new THREE.BufferGeometry(), ePos = new THREE.BufferAttribute(new Float32Array(NE * 3), 3), eSize = new THREE.BufferAttribute(new Float32Array(NE), 1), eHeat = new THREE.BufferAttribute(new Float32Array(NE), 1);
  const em = Array.from({ length: NE }, () => { const r = radius * Math.sqrt(R()), th = R() * TAU; return { x: Math.sin(th) * r, z: Math.cos(th) * r, life: 3 + R() * 4, ph: R(), s: 0.012 + Math.pow(R(), 3) * 0.03, h: 0.35 + R() * 0.6 }; });
  eg.setAttribute('position', ePos); eg.setAttribute('size', eSize); eg.setAttribute('heatP', eHeat);
  const embers = new THREE.Points(eg, mat.ember); embers.frustumCulled = false; embers.renderOrder = 3; watchCamera(THREE, embers, uni); group.add(embers);

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Qb = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), E = new THREE.Euler();
  const faceUp = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), axis = new THREE.Vector3();

  function set(pose = {}) {
    const still = clamp(pose.still ?? 0), frozen = pose.stillAt !== undefined;
    const t = frozen ? (pose.t ?? 0) + (pose.stillAt - (pose.t ?? 0)) * still : (pose.t ?? 0), live = frozen ? 1 : 1 - still;
    const part = smooth(0, 1, pose.part ?? 0), hop = pose.hop ?? 0, lean = pose.lean ?? 0;
    uni.glow.value = pose.glow ?? 1;
    uni.coreOn.value = pose.core ? 1 : 0; if (pose.core) uni.coreDir.value.copy(pose.core);
    uni.fade.value = pose.fade ?? 1; uni.dither.value = pose.seed ?? 0;
    hz.visible = !pose.core; embers.visible = !pose.core || (pose.fade ?? 1) > 0.95;
    for (const s of sets) {
      const h = s.heat.array;
      s.list.forEach((it, i) => {
        let x = it.x, z = it.z, y = it.y;
        const w = t * it.rate + it.phase, amp = 0.025 * live;
        const r = Math.hypot(x, z) || 1e-3, th = Math.atan2(x, z);
        // shuffle aside: everything on the two upper layers leaves the middle, neighbours make way
        const room = 1.35; let edge = 0, nr = r;
        if (part > 0 && it.L < 2) { const to = room + r * Math.max(0, 1 - room / radius); const k = smooth(0, 1, part * 1.5 - (r / radius) * 0.5); nr = r + (to - r) * k; edge = k * (1 - smooth(room, room + 0.8, nr)); }
        x = Math.sin(th) * nr + Math.sin(w) * amp; z = Math.cos(th) * nr + Math.cos(w * 1.3) * amp; y += Math.sin(w * 0.8) * amp + edge * 0.12;
        let hp = 0;
        if (hop > 0 && hop < 1) { const lap = hop * 1.3 - ((th / TAU) % 1 + 1) % 1; if (lap > 0 && lap < 0.3) hp = Math.sin(Math.PI * lap / 0.3); y += hp * 0.4 * it.top; }
        Q.setFromAxisAngle(P.set(0, 1, 0), th + Math.PI).multiply(faceUp);
        E.set(it.px + Math.sin(w * 0.9) * 0.05 * live, it.py, it.roll + Math.sin(w * 1.2 + (part * 9)) * (0.06 * live + (part > 0 && part < 1 ? 0.14 : 0)) + hp * 0.4 * Math.sin(it.phase));
        Qb.setFromEuler(E); Q.multiply(Qb);
        if (lean > 0 && it.L === 0) { axis.set(Math.cos(th), 0, -Math.sin(th)); Qb.setFromAxisAngle(axis, lean * 0.55 * (1 - smooth(1.0, 3.0, nr))); Q.premultiply(Qb); }
        M.compose(P.set(x, y, z), Q, S.setScalar(it.s * (1 + hp * 0.12))); s.body.setMatrixAt(i, M);
        h[i * 2] = clamp(it.heat + edge * 0.28 + hp * 0.3); h[i * 2 + 1] = it.top;
      });
      s.body.instanceMatrix.needsUpdate = true; s.heat.needsUpdate = true;
    }
    em.forEach((q, i) => { const a = ((t / q.life + q.ph) % 1 + 1) % 1; ePos.array.set([q.x + 0.1 * Math.sin(a * 6 + q.ph * 9), -0.9 + a * 1.9, q.z], i * 3); eSize.array[i] = q.s * Math.sin(Math.PI * a); eHeat.array[i] = q.h; });
    ePos.needsUpdate = eSize.needsUpdate = eHeat.needsUpdate = true;
  }
  set({});
  return { group, set };
}
