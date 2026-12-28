/* The test clip: a small neutral figure stops a huge falling body with one finger. window.__init(cfg), window.__frame(t). */
import * as THREE from 'three';
import * as K from './fx.js';
import * as S from './stop.js';
import { makePost } from './post.js';
const { v, T, F, clamp, lerp, sstep, window01, AXIS, R } = K;
const flicker = (t) => 0.6 * Math.sin(t * 23.0) * Math.sin(t * 9.1 + 1.0) + 0.4 * Math.sin(t * 41.0 + 2.0);

const V3 = (a) => new THREE.Vector3(...a);
let renderer, W, H, cfg, scene, distort, camera, post, noise, sky, fig, body, rocks, puffs, streaks, arcs, lines, glowTip, glowBig, shock, beam, planet, core, tap;
const shared = { uSun: { value: V3(v.norm([-0.83, 0.26, 0.49])) }, uFxPos: { value: new THREE.Vector3() }, uFxCol: { value: new THREE.Vector3() }, uImpact: { value: 0 } };

/* ------------------------------------------------------------------ sky */
function makeSky() {
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { uNoise: { value: noise }, uImpact: shared.uImpact },
    vertexShader: `varying vec3 d; void main(){ d=position; vec4 p = projectionMatrix*vec4(mat3(viewMatrix)*position,1.0); gl_Position=p.xyww; }`,
    fragmentShader: K.GLSL_NOISE + `uniform float uImpact; varying vec3 d;
      float h(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
      void main(){ vec3 n = normalize(d);
        if(uImpact>0.5){ gl_FragColor = vec4(uImpact<1.5 ? vec3(0.82,0.74,0.56) : uImpact<2.5 ? vec3(0.0) : vec3(0.008,0.016,0.11), 1.0); return; }
        float neb = fbm(n*9.0); float band = exp(-pow(dot(n,normalize(vec3(0.5,0.75,0.45)))*3.2,2.0));
        vec3 c = vec3(0.0035,0.0055,0.014) + vec3(0.012,0.024,0.060)*smoothstep(0.42,0.75,neb)*(0.35+band) + vec3(0.040,0.018,0.030)*smoothstep(0.55,0.8,fbm(n*17.0+3.0))*band;
        for(int k=0;k<2;k++){ float s = k==0 ? 90.0 : 190.0; vec3 q = n*s, id = floor(q); float r = h(id);
          if(r>0.93){ vec3 o = vec3(h(id+1.0),h(id+2.0),h(id+3.0))*0.6+0.2; float dd = length(fract(q)-o);
            c += mix(vec3(0.6,0.75,1.0),vec3(1.0,0.85,0.65),h(id+4.0)) * exp(-dd*dd*(k==0?120.0:60.0)) * (k==0 ? 1.1 : 0.35) * (0.3+h(id+5.0)); } }
        gl_FragColor = vec4(c,1.0); }` });
  const m = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat); m.frustumCulled = false; m.renderOrder = -10; return m;
}

/* ------------------------------------------------------------------ the stand-in figure */
function makeFigure() {
  const u = { ...shared, uReflect: { value: 0 }, uRim: { value: 1 }, uDim: { value: 1 }, uBack: { value: 0 }, uSeeds: { value: K.SEEDS.map((s) => new THREE.Vector4(...s)) }, uNoise: { value: noise } };
  const mat = (ghost) => new THREE.ShaderMaterial({ uniforms: ghost ? { ...u, uA: { value: 0 } } : u,
    ...(ghost ? { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } : {}),
    vertexShader: `varying vec3 vN, vW, vO; void main(){ vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vO=position; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: ghost ? `uniform float uA; varying vec3 vN,vW; void main(){ float f = pow(1.0-abs(dot(normalize(vN),normalize(cameraPosition-vW))),1.5); gl_FragColor=vec4(vec3(1.0,0.66,0.28)*(0.18+f)*uA,1.0); }`
      : K.GLSL_CELLS + `
      uniform vec3 uSun,uFxPos,uFxCol; uniform float uImpact,uReflect,uRim,uDim,uBack; varying vec3 vN,vW,vO;
      void main(){ vec3 N=normalize(vN), V=normalize(cameraPosition-vW); float fr = 1.0-max(dot(N,V),0.0); vec3 R_=reflect(-V,N);
        vec3 col = vec3(0.010,0.012,0.022);
        col += vec3(0.010,0.018,0.045)*(0.5+0.5*N.y) + vec3(0.05,0.045,0.04)*max(dot(N,uSun),0.0);
        col += vec3(1.0,0.82,0.58)*pow(max(dot(R_,uSun),0.0),60.0)*1.1;
        col += vec3(0.16,0.34,0.85)*pow(fr,2.6)*1.0*uRim*(0.55+0.45*N.x);
        col += vec3(0.8,0.85,1.0)*pow(max(dot(R_,normalize(vec3(-0.35,0.75,0.55))),0.0),90.0)*0.9;
        col += vec3(1.0,0.70,0.36)*pow(fr,3.0)*smoothstep(-0.2,0.8,dot(N,uSun))*1.7*uRim;
        vec3 L=uFxPos-vW; float d2=dot(L,L); vec3 l=L/sqrt(d2); float att = 7.0/(5.0+d2);
        col += uFxCol*att*(pow(max(dot(R_,l),0.0),30.0)*0.8 + pow(fr,2.0)*smoothstep(-0.3,0.7,dot(N,l))*0.9 + 0.012*max(dot(N,l),0.0));
        if(uReflect>0.0){ // the glowing cracks ahead, seen in the glossy head
          vec3 q = normalize(N*0.6 + R_); float e = cellEdge(q.zxy); float m = smoothstep(0.35,0.9,dot(N,normalize(vec3(-0.9,0.25,0.3))))*smoothstep(0.06,0.45,fr)*1.15;
          col += uReflect*m*(vec3(1.9,1.05,0.36)*(1.0-smoothstep(0.012,0.05,e)) + vec3(0.6,0.2,0.04)*exp(-e*22.0)*0.6); }
        col *= uDim;
        col += uBack*vec3(1.0,0.45,0.13)*pow(max(dot(N,normalize(vec3(0.75,0.05,0.65))),0.0),3.0)*0.10;   // firelight flickering on the back
        if(uImpact>0.5) col = (uImpact<1.5 || uImpact>2.5) ? vec3(0.0) : vec3(1.0,0.86,0.55)*(0.55+0.8*pow(fr,2.0));
        gl_FragColor=vec4(col,1.0); }` });
  const solid = mat(false), ghosts = [mat(true), mat(true), mat(true)];
  const group = new THREE.Group();
  const sphere = new THREE.SphereGeometry(1, 48, 32);
  const ball = (m = solid) => { const s = new THREE.Mesh(sphere, m); s.frustumCulled = false; group.add(s); return s; };
  const limb = (r0, r1, m = solid) => {                 // a tapered tube through points, with round ends
    const tube = new THREE.Mesh(new THREE.BufferGeometry(), m), a = ball(m), b = ball(m); tube.frustumCulled = false; group.add(tube);
    return (pts, show = true) => {
      tube.visible = a.visible = b.visible = show; if (!show) return;
      const curve = new THREE.CatmullRomCurve3(pts.map(V3), false, 'centripetal'), n = 20, seg = 14, fr = curve.computeFrenetFrames(n, false), pos = [], nor = [], idx = [];
      for (let i = 0; i <= n; i++) { const c = curve.getPointAt(i / n), rad = lerp(r0, r1, i / n);
        for (let j = 0; j <= seg; j++) { const an = j / seg * 6.28318, nx = fr.normals[i].clone().multiplyScalar(Math.cos(an)).addScaledVector(fr.binormals[i], Math.sin(an));
          pos.push(c.x + nx.x * rad, c.y + nx.y * rad, c.z + nx.z * rad); nor.push(nx.x, nx.y, nx.z); } }
      for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const k = i * (seg + 1) + j; idx.push(k, k + 1, k + seg + 1, k + 1, k + seg + 2, k + seg + 1); }
      tube.geometry.dispose(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); tube.geometry = g;
      a.position.set(...pts[0]); a.scale.setScalar(r0); b.position.set(...pts[pts.length - 1]); b.scale.setScalar(r1);
    };
  };
  const head = ball(), belly = ball(), hip = ball(), legL = limb(0.23, 0.19), legR = limb(0.23, 0.19), armL = limb(0.19, 0.15), armR = limb(0.19, 0.15), finger = limb(0.095, 0.07), handL = ball(), handR = ball(), footL = ball(), footR = ball();
  const gh = ghosts.map((m) => ({ m, arm: limb(0.19, 0.15, m), finger: limb(0.075, 0.055, m) }));
  const palm = ball(), digits = [limb(0.085, 0.07), limb(0.09, 0.075), limb(0.09, 0.075), limb(0.085, 0.065), limb(0.1, 0.08)];
  const hidePalm = () => { palm.visible = false; digits.forEach((d) => d([], false)); };
  // one clear pose per beat; arm = [shoulder, elbow, hand, fingertip]
  const restArm = [[0.80, -1.62, 0.64], [0.34, -1.80, 0.60], [0.16, -2.14, 0.54], [0.12, -2.40, 0.52]];
  const upArm = [[0.80, -1.58, 0.62], [0.24, -1.38, 0.44], [0.03, -0.56, 0.14], [0.0, -0.03, 0.0]];
  const blowArm = [[0.80, -1.62, 0.64], [0.14, -1.86, 0.40], [-0.02, -1.30, 0.24], [-0.04, -0.76, 0.20]];
  const liftK = (t) => { const s = t - 1.66; if (s <= 0) return -0.06 * Math.max(0, window01(t, 1.45, 1.7, 0.15, 0.05)); const w = 11, z = 0.62, wd = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * s) * (Math.cos(wd * s) + z * w / wd * Math.sin(wd * s)); };
  const armAt = (t) => {
    if (t >= T.close) return blowArm;
    const k = liftK(t), back = window01(t, 2.3, T.contact, 0.22, 0.04); return restArm.map((p, i) => { const q = v.lerp(p, upArm[i], k); if (i >= 2) { q[1] -= 0.2 * back; q[0] += 0.07 * back; } if (i > 0 && i < 3) q[0] -= Math.sin(clamp(k) * Math.PI) * 0.3 * i; return q; });
  };
  return { group, u, ghosts, tipAt: (t) => armAt(t)[3],
    /* bored: weight slumped, head tipped away, a hand on the hip, ankles loosely crossed. up: 0 the arm hangs, 1 one open
       palm straight up. give: pixels of 1920 the elbow gives; the palm does not move. */
    stopPose(up, give) {
      const P = (x, y, z) => [x, y, z], g = give / 139;
      gh.forEach((h) => { h.arm([], false); h.finger([], false); });
      head.position.set(...P(1.34, -1.05, 0.72)); head.scale.set(0.76, 0.72, 0.74);
      belly.position.set(...P(1.15, -1.90, 0.70)); belly.scale.set(0.45, 0.50, 0.42); hip.position.set(...P(1.20, -2.15, 0.71)); hip.scale.set(0.40, 0.32, 0.37);
      legL([P(1.02, -2.20, 0.70), P(1.05, -2.62, 0.45), P(1.36, -3.00, 0.55)]); footL.position.set(...P(1.36, -3.00, 0.55)); footL.scale.set(0.23, 0.2, 0.28);
      legR([P(1.38, -2.20, 0.70), P(1.46, -2.70, 0.80), P(1.08, -3.12, 0.95)]); footR.position.set(...P(1.08, -3.12, 0.95)); footR.scale.set(0.23, 0.2, 0.28);
      const la = [P(1.50, -1.72, 0.68), P(2.08, -2.02, 0.70), P(1.62, -2.18, 0.70)];
      armL(la); handL.position.set(...la[2]); handL.scale.setScalar(0.18);
      const bow = Math.sin(up * Math.PI) * 0.7;                                     // swings out wide on the way up
      const sh = [0.76, -1.68, 0.64], el = v.lerp([0.42, -2.04, 0.72], [0.20, -0.92, 0.42], up), wr = v.lerp([0.46, -2.46, 0.62], [0.10, -0.36, 0.06], up);
      el[0] -= bow + 0.9 * g; el[1] -= 0.45 * g; wr[0] -= bow * 1.1;
      armR([sh, el, wr]); handR.visible = false; finger([], false);
      const pm = v.add(wr, v.lerp([0.0, -0.14, 0.0], [-0.10, 0.20, -0.06], up));
      palm.visible = true; palm.position.set(...pm); palm.scale.set(0.42, 0.16, 0.36);
      const D = (hang, open) => v.add(pm, v.lerp(hang, open, up));
      for (let i = 0; i < 4; i++) { const z = -0.22 + i * 0.145;
        digits[i]([D([-0.10 + 0.03 * i, -0.06, z * 0.6], [-0.18, 0.01, z]), D([-0.12 + 0.03 * i, -0.24, z * 0.7], [-0.42, 0.03, z * 1.2]), D([-0.08 + 0.03 * i, -0.36, z * 0.7], [-0.60 + Math.abs(i - 1.5) * 0.05, 0.07, z * 1.4])]); }
      digits[4]([D([0.08, -0.04, 0.16], [0.06, -0.03, 0.24]), D([0.14, -0.16, 0.22], [0.16, 0.02, 0.46]), D([0.12, -0.26, 0.22], [0.10, 0.07, 0.60])]);
      u.uReflect.value = 0; u.uRim.value = 1.3; u.uDim.value = 1; u.uBack.value = 0;
    },
    set(t) {
      handR.visible = true; hidePalm();
      const close = t >= T.close, wt = K.worldTime(t), bob = close ? 0.045 * Math.sin((t - T.close) * 2.3) - 0.03 * (t - T.close) : 0.035 * Math.sin(wt * 2.1) * (1 - window01(t, 1.6, 8, 0.4, 0.1));
      const bump = t > T.pebble ? Math.exp(-(t - T.pebble) * 8) * Math.sin((t - T.pebble) * 24) : 0;
      const blow = window01(t, 6.9, 7.3, 0.2, 0.15), aim_ = close ? 0 : clamp(liftK(t)), sway = 0.06 * Math.sin(wt * 1.7);
      const P = (x, y, z) => [x, y + bob, z];
      const hp = P(1.18 - 0.10 * blow - 0.04 * aim_, -0.93 - 0.12 * bump - 0.03 * blow, 0.66 - 0.05 * blow);
      head.position.set(...hp); head.scale.set(0.76, 0.72 * (1 - 0.09 * Math.max(0, bump)), 0.74);
      belly.position.set(...P(1.21, -1.83, 0.70)); belly.scale.set(0.45, 0.50, 0.42);
      hip.position.set(...P(1.24, -2.08, 0.71)); hip.scale.set(0.40, 0.32, 0.37);
      // floating with knees tucked; legs straighten and trail as the finger goes up
      const lf = v.lerp(P(0.86, -2.55, 0.40 + sway), P(1.00, -2.72, 0.95 + sway), aim_), rf = v.lerp(P(1.66, -2.50, 0.50 - sway), P(1.60, -2.62, 1.15 - sway), aim_);
      legL([P(1.06, -2.12, 0.70), v.add(v.lerp(P(1.06, -2.12, 0.70), lf, 0.55), [-0.06, 0, -0.12]), lf]); footL.position.set(...lf); footL.scale.set(0.23, 0.2, 0.28);
      legR([P(1.42, -2.12, 0.70), v.add(v.lerp(P(1.42, -2.12, 0.70), rf, 0.55), [0.06, 0, -0.12]), rf]); footR.position.set(...rf); footR.scale.set(0.23, 0.2, 0.28);
      // the other arm: loose, then swept back against the push; in the close beat, hand on hip
      const la = close ? [P(1.58, -1.64, 0.68), P(2.12, -1.90, 0.70), P(1.66, -2.08, 0.70)] : [P(1.58, -1.62, 0.68), v.lerp(P(2.02, -1.85, 0.66), P(1.92, -2.02, 0.95), aim_), v.lerp(P(2.26, -2.08, 0.55), P(2.10, -2.40, 1.20), aim_)];
      armL(la); handL.position.set(...la[2]); handL.scale.setScalar(0.18);
      const a = armAt(t).map((p) => [p[0], p[1] + bob * (t < 2 ? 1 : 0), p[2]]);
      armR([a[0], a[1], a[2]]); finger([a[2], v.lerp(a[2], a[3], 0.52), a[3]]); handR.position.set(...a[2]); handR.scale.setScalar(0.20);
      gh.forEach((g, i) => { const ts = t - (i + 1) * 0.035, on = window01(t, 1.69, 2.05, 0.02, 0.1); g.m.uniforms.uA.value = 0.0 * on / (i + 1);
        const b = armAt(ts); g.arm([b[0], b[1], b[2]], false); g.finger([b[2], v.lerp(b[2], b[3], 0.5), b[3]], false); });
      u.uReflect.value = close ? sstep(T.close, T.close + 0.2, t) : 0;
    } };
}

/* ------------------------------------------------------------------ far planet whose clouds part */
function unproject(cam, x, y, dist) {
  const f = v.norm(v.sub(cam.target, cam.pos)), r = v.norm(v.cross(f, [0, 1, 0])), u = v.cross(r, f), th = Math.tan(cam.fov * Math.PI / 360);
  return v.add(cam.pos, v.mul(v.norm(v.add(f, v.add(v.mul(r, x * th * 9 / 16), v.mul(u, y * th)))), dist));
}
const PLANET = unproject(K.cameraAt(5.95), -0.36, 0.64, 560);
const RING_N = (() => { const d = v.norm(v.sub(PLANET, K.centreAt(T.contact))), a = [-0.2, 1, 0.75]; return v.norm(v.sub(a, v.mul(d, v.dot(a, d)))); })();
const PLANET_R = v.len(v.sub(PLANET, K.centreAt(T.contact)));
const ringFrame = (t) => (t < T.wide ? { centre: [0, 0, 0], normal: v.norm([0.34, 0.86, 0.38]) } : { centre: K.centreAt(T.contact), normal: RING_N });
const ringRadius = (t) => { if (t < T.wide) { const s = Math.max(0, t - T.release); return 1.5 + 75 * s + 70 * s * s; }
  const u = (t - T.wide) / 0.65; return PLANET_R * (u < 1 ? 0.16 + 0.84 * u * u * (1.6 - 0.6 * u) : 1 + (u - 1) * 0.9); };   // the cut picks the ring up near the body and lets it cross
function makePlanet() {
  const bandN = V3(RING_N);
  const u = { uNoise: { value: noise }, uSun: shared.uSun, uOpen: { value: 0 }, uBand: { value: bandN }, uT: { value: 0 }, uImpact: shared.uImpact };
  const ball = new THREE.Mesh(new THREE.SphereGeometry(58, 64, 48), new THREE.ShaderMaterial({ uniforms: u,
    vertexShader: `varying vec3 n, w; void main(){ n=normalize(normal); vec4 p=modelMatrix*vec4(position,1.0); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }`,
    fragmentShader: K.GLSL_NOISE + `uniform vec3 uSun,uBand; uniform float uOpen,uT; varying vec3 n,w;
      void main(){ vec3 N=normalize(n), V=normalize(cameraPosition-w); float land = smoothstep(0.50,0.56,fbm(N*8.0));
        vec3 alb = mix(vec3(0.012,0.07,0.17), vec3(0.16,0.12,0.07), land);
        float d = abs(dot(N,uBand));
        float cl = smoothstep(0.40,0.58,fbm(N*11.0+vec3(N.y*7.0,uT*0.2,0.0)))*0.92;
        float w_ = uOpen*0.27; cl *= smoothstep(w_-0.025, w_+0.025, d + (1.0-uOpen));          // one clean gap
        cl = max(cl, exp(-pow((d-w_-0.035)*24.0,2.0))*uOpen*0.95);                            // cloud banked along both sides
        vec3 c = mix(alb, vec3(0.42,0.43,0.48), cl);
        float nl = dot(N,uSun); c = c*(smoothstep(-0.15,0.9,nl)*vec3(2.2,1.95,1.7) + vec3(0.01,0.02,0.05));
        c += vec3(0.10,0.28,0.75)*pow(1.0-max(dot(N,V),0.0),2.5)*(0.3+smoothstep(-0.3,0.6,nl));
        gl_FragColor=vec4(c,1.0); }` }));
  ball.position.set(...PLANET); ball.frustumCulled = false;
  return { mesh: ball, set(t) { ball.visible = t >= T.wide && t < T.close; u.uOpen.value = sstep(5.86, 5.86 + 20 * F, t); u.uT.value = t; } };
}

/* ------------------------------------------------------------------ effects, each a pure function of t */
const hash = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
const WIND_V = 45;                                    // the energy wind's front, units per second
function windPush(p, t) {
  const d = v.len(p), s = t - (T.release + 0.05 + d / WIND_V); if (s <= 0) return p;
  return v.add(p, v.mul(v.norm(p), 5.5 * (1 - Math.exp(-s * 3)) + 1.2 * s));
}
function drift(i, t) {
  const p = [(hash(i, 1) - 0.5) * 34, (hash(i, 2) - 0.58) * 34, 8 - hash(i, 3) * 34], wt = K.worldTime(t);
  return [p[0] + (hash(i, 4) - 0.5) * 1.1 * wt, p[1] + (hash(i, 5) - 0.25) * 0.8 * wt, p[2] + (hash(i, 6) - 0.5) * 0.7 * wt];
}
function dust(t) {                                    // motes (streaks) and hanging pebbles (rocks): frozen in the held breath, then blown
  const amt = t >= T.close ? 0.35 : 1;
  for (let i = 0; i < 900; i++) {
    const p = windPush(drift(i, t), t), q = windPush(drift(i, t - 0.022), t - 0.022);
    const near = 1 / (1 + v.len(p) * 0.18), charged = window01(t, 1.8, 3.6, 0.5, 0.05) * near;
    const col = v.lerp([0.16, 0.20, 0.32], [1.3, 0.85, 0.4], clamp(charged * 1.8));
    const tail = v.len(v.sub(p, q)) > 0.015 ? q : v.add(p, [0.012, 0, 0]);
    lines.add(tail, p, 0.0006, 0.0011 + 0.0012 * hash(i, 7), col, amt * (0.35 + 0.5 * hash(i, 8)));
  }
  for (let i = 0; i < 90; i++) {
    let p = drift(2000 + i, t); p = [p[0] * 0.55 + 1, p[1] * 0.55 - 1, p[2] * 0.5 + 2];
    if (v.len(v.sub(p, [1.2, -1.5, 0.6])) < 2.6) continue;
    if (t >= T.close) continue;
    rocks.add(windPush(p, t), 0.03 + 0.11 * hash(i, 9) ** 2, [hash(i, 10), 1, hash(i, 11)], K.worldTime(t) * (hash(i, 12) - 0.5) * 3 + i);
  }
}
function stillDust(t) {                               // the world has stopped, the finest dust has not
  const amt = window01(t, T.stopTo, T.release, 0.15, 0.02) + 0.8 * sstep(T.close, T.close + 0.2, t); if (amt <= 0) return;
  const close = t >= T.close, cam = K.cameraAt(t), f = v.norm(v.sub(cam.target, cam.pos)), r = v.norm(v.cross(f, [0, 1, 0])), up = v.cross(r, f), th = Math.tan(cam.fov * Math.PI / 360);
  for (let i = 0; i < 130; i++) {
    const z = 3 + 8 * hash(i, 131), x = (hash(i, 132) - 0.5) * 2 * th * z * 0.62 + (t - 3) * 0.10 * (hash(i, 133) - 0.3) , y = (hash(i, 134) - 0.5) * 2 * th * z + (t - 3) * (0.05 + 0.16 * hash(i, 135));
    const p = v.add(cam.pos, v.add(v.mul(f, z), v.add(v.mul(r, x), v.mul(up, y))));
    lines.add(p, v.add(p, [0.006, 0.012, 0]), 0.0008, 0.0009 + 0.0018 * hash(i, 136) ** 2, close ? [1.3, 0.75, 0.3] : [1.1, 0.85, 0.55], amt * (0.35 + 0.55 * hash(i, 137)));
  }
}
function gathering(t) {                               // light drawn from the edges of the frame into the fingertip
  const amt = window01(t, 1.72, T.contact, 0.35, 0.02); if (amt <= 0) return;
  const cam = K.cameraAt(t), f = v.norm(v.sub(cam.target, cam.pos)), r = v.norm(v.cross(f, [0, 1, 0])), up = v.cross(r, f), s0 = t - 1.72;
  for (let i = 0; i < 64; i++) {
    const u = (hash(i, 21) + s0 * (0.65 + 0.45 * hash(i, 22)) + 0.22 * s0 * s0) % 1, swirl = 1.5 + 0.5 * hash(i, 27), an0 = (i + 0.6 * hash(i, 23)) * 2.39996;
    const at = (x) => { const k = 1 - x, an = an0 + swirl * x * x, rad = (6.0 + 3.5 * hash(i, 24)) * Math.pow(k, 1.15);
      return v.add(v.add(v.mul(r, Math.cos(an) * rad), v.mul(up, Math.sin(an) * rad * 1.35)), v.mul(f, (hash(i, 25) - 0.5) * 2.5 * k)); };
    const head = Math.min(1, u * 1.25), tail = Math.max(0, head - 0.38), n = 14, w = 0.0010 + 0.0016 * hash(i, 26) ** 2;
    for (let j = 0; j < n; j++) { const a0 = lerp(tail, head, j / n), a1 = lerp(tail, head, (j + 1) / n), k0 = (j + 0.5) / n;
      if (a1 - a0 < 1e-4) continue;
      streaks.add(at(a0), at(a1), w * (0.25 + 0.75 * j / n), w * (0.25 + 0.75 * (j + 1) / n), [1.5, 1.0, 0.42], amt * k0 * sstep(0, 0.12, u) * (1 - sstep(0.93, 1, u)) * 0.95); }
  }
  const tip = fig.tipAt(t);
  for (let k = 0; k < 3; k++) { const a = K.onSphere(K.rng(900 + k + Math.floor(t * 30) * 13)); K.lightning(streaks, tip, v.add(tip, v.mul(a, 0.2 + 0.35 * sstep(1.9, 2.6, t))), t, { seed: 40 + k, width: 0.0008, amount: amt * sstep(2.1, 2.5, t) * 0.8, levels: 4, spread: 0.3 }); }
}
function hitStar(t) {                                 // the frozen burst at the fingertip
  const amt = window01(t, T.stopFrom, 3.12, 0.001, 0.3); if (amt <= 0) return;
  const s = Math.max(0, t - T.stopTo), cam = K.cameraAt(t), f = v.norm(v.sub(cam.target, cam.pos)), r = v.norm(v.cross(f, [0, 1, 0])), up = v.cross(r, f);
  for (let i = 0; i < 34; i++) { const an = hash(i, 31) * 6.28318, d = v.add(v.mul(r, Math.cos(an)), v.mul(up, Math.sin(an))), a = 0.18 + 0.3 * hash(i, 32) + s * 6, len = (0.25 + 1.3 * hash(i, 33) ** 2) * (1 - sstep(0, 0.3, s));
    streaks.add(v.mul(d, a), v.mul(d, a + len + 0.02), 0.0032, 0.0002, [2.4, 1.7, 0.8], amt); }
}
function release(t) {
  const s = t - T.release; if (s < 0 || t >= T.close) return;
  const c = K.centreAt(T.contact);
  const H = K.TUNNEL, up = [0, 1, 0], side = v.norm(v.cross(H, up)), top = v.cross(side, H);
  const out = v.norm(v.add(H, v.mul(up, 0.75)));        // the way the far half leaves
  // speed lines thrown out of the far side
  const amt = window01(t, 3.68, 4.6, 0.02, 0.45);
  if (amt > 0) for (let i = 0; i < 170; i++) {
    const d = v.norm(v.add(out, v.mul(K.onSphere(K.rng(3000 + i)), 0.85)));
    const a = R * (0.7 + 0.7 * hash(i, 41)) + 75 * (1 - Math.exp(-s * 3)) * (0.4 + 0.9 * hash(i, 42));
    streaks.add(v.add(c, v.mul(d, a)), v.add(c, v.mul(d, a + 2 + 12 * hash(i, 43) * Math.exp(-s * 2))), 0.0003, 0.0022, [1.6, 1.1, 0.55], amt * 0.85);
  }
  // the lance through the hole: arcs over the surface in the first frames
  const arcsK = window01(t, 3.6, 3.95, 0.01, 0.15);
  if (arcsK > 0) for (let k = 0; k < 7; k++) {
    const d = K.onSphere(K.rng(60 + k)), toC = v.mul(AXIS, -1), sd = v.norm(v.sub(d, v.mul(toC, v.dot(d, toC))));
    const reach = clamp(s / 0.09) * 1.0, to = v.add(c, v.mul(v.norm(v.add(v.mul(toC, Math.cos(reach)), v.mul(sd, Math.sin(reach)))), R * 1.02));
    K.lightning(streaks, [0, 0, 0], to, t, { seed: 70 + k, width: 0.0016, amount: arcsK, levels: 6, spread: 0.11 });
  }
  // fire and smoke in three sizes: thrown out of the far side and curling off the rim, leaving the hole clear
  const cam = K.cameraAt(t), toward = (p) => { const a = K.project(p, cam), b = K.project(c, cam), dx = (b.x - a.x) * 9, dy = (b.y - a.y) * 16, l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };
  for (let i = 0; i < 58; i++) {
    const rr = K.rng(4000 + i), cls = i < 7 ? 0 : i < 24 ? 1 : 2, a = s - (0.09 + 0.22 * rr()); if (a <= 0) continue;
    const ang = rr() * 6.28318, spread = 0.35 + 0.75 * rr(), d = v.norm(v.add(out, v.add(v.mul(side, Math.cos(ang) * spread), v.mul(top, Math.sin(ang) * spread * 0.6 + 0.25))));
    const reach = [30, 48, 66][cls] * (0.7 + 0.5 * rr()), dist = R * 0.65 + reach * (1 - Math.exp(-a * 3.0)) + 2.5 * a;
    const size = [8.5, 4.6, 1.9][cls] * (0.8 + 0.4 * rr()) * (0.3 + 0.7 * (1 - Math.exp(-a * 6))) * (1 + 0.2 * a), p = v.add(c, v.mul(d, dist));
    puffs.add(p, size, clamp(1.2 - a * [0.55, 0.75, 0.95][cls]), sstep(0, 0.05, a) * (1 - 0.55 * sstep(1.0, 2.6, a)), rr(), a * 0.6, toward(p));
  }
  for (let i = 0; i < 26; i++) {                        // the rim of the hole boils
    const rr = K.rng(4500 + i), a = s - (0.12 + 0.3 * rr()); if (a <= 0) continue;
    const ang = i / 26 * 6.28318 + rr() * 0.3, radial = v.add(v.mul(side, Math.cos(ang)), v.mul(top, Math.sin(ang)));
    const p = v.add(c, v.add(v.mul(radial, R * 0.56 + 5 * (1 - Math.exp(-a * 1.5))), v.mul(H, -R * 0.5 + R * rr())));
    puffs.add(p, (1.2 + [0, 1.4, 3.0][i % 3]) * sstep(0, 0.2, a), clamp(0.8 - a * 0.6), 0.9 * (1 - sstep(0.9, 2.0, a)), rr(), a * 0.6, toward(p));
  }
  // a jet of hot shards along the way out
  for (let i = 0; i < 260; i++) {
    const rr = K.rng(5000 + i), a = s - (0.09 + 0.12 * rr()); if (a <= 0) continue;
    const d = v.norm(v.add(out, v.mul(K.onSphere(rr), 0.6))), dist = R * 0.5 + (40 + 50 * rr()) * (1 - Math.exp(-a * 3.4)) + 6 * a, p = v.add(c, v.mul(d, dist));
    rocks.add(p, 0.25 + 1.1 * rr() ** 3, K.onSphere(rr), a * (2 + 4 * rr()), 0.08 + 0.34 * rr() ** 2);
  }
  // blocks and pebbles
  for (let i = 0; i < K.NROCKS; i++) {
    const p = K.rockState(i, t); if (p.size <= 0) continue;
    rocks.add(p.pos, p.size * (p.big ? 1.5 : 1), p.spin, p.angle, p.big ? clamp(1 - s * 0.3) : 0.3);
    if (!p.big && s < 1.2) { const q = K.rockState(i, t - 0.028); if (q.size > 0) streaks.add(q.pos, p.pos, 0.0002, 0.0014, [1.5, 0.75, 0.25], 0.55 * (1 - sstep(0.6, 1.2, s))); }
  }
}
function closeShot(t) {
  if (t < T.close) return;
  const tip = fig.tipAt(t), s = t - T.close, blow = sstep(6.98, 7.2, t);
  for (let k = 0; k < 3; k++) {                        // the wisp over the fingertip, then blown aside
    let prev = v.add(tip, [0, 0.07, 0]);
    for (let i = 1; i <= 16; i++) { const y = i * 0.052, w = (i / 16);
      const p = [tip[0] + 0.07 * w * Math.sin(i * 0.55 - s * 7 + k * 2.1) - blow * (1 - 0.75 * sstep(7.35, 7.9, t)) * 1.1 * w * w * (1 + 0.2 * k), tip[1] + 0.07 + y * (1 - 0.45 * blow), tip[2] + 0.04 * Math.cos(i * 0.4 + k)];
      streaks.add(prev, p, 0.0022 * (1 - w) + 0.0008, 0.0022 * (1 - w) + 0.0008, [0.55, 0.6, 0.72], 0.55 * (1 - w)); prev = p; }
  }
  const puff = window01(t, 6.95, 7.35, 0.06, 0.15);
  if (puff > 0) for (let i = 0; i < 12; i++) { const u = (hash(i, 51) + (t - 6.95) * 3.2) % 1, from = [0.7, -1.02, 0.45], to = v.add(tip, [-0.5 - 0.3 * hash(i, 52), (hash(i, 53) - 0.5) * 0.5, -0.1]);
    streaks.add(v.lerp(from, to, Math.max(0, u - 0.14)), v.lerp(from, to, u), 0.0005, 0.0017, [0.55, 0.65, 0.9], puff * 0.5 * Math.sin(u * Math.PI)); }
  // a pebble drops on the head and bounces off, with a smear along its way
  const pebble = (x) => { const d = x - T.pebble, top = [1.12, -0.18, 0.82]; return d < 0 ? [top[0] - 0.1 * d, top[1] - 3.4 * d, top[2]] : [top[0] + 1.25 * d, top[1] + 2.1 * d - 4.2 * d * d, top[2] + 0.2 * d]; };
  if (t > T.pebble - 0.5) { const p = pebble(t); rocks.add(p, 0.105, [0.4, 0.3, 1], t * 7, 0.0, 1);
    streaks.add(pebble(t - 0.055), p, 0.001, 0.008, [0.5, 0.42, 0.34], 0.55);
    const d = t - T.pebble; if (d >= 0 && d < 0.14) for (let i = 0; i < 7; i++) { const an = 0.4 + i * 0.39, a = 0.1 + d * 2.2; streaks.add([1.12 + Math.cos(an) * a, -0.22 + Math.sin(an) * a, 0.9], [1.12 + Math.cos(an) * (a + 0.13), -0.22 + Math.sin(an) * (a + 0.13), 0.9], 0.003, 0.0004, [1.6, 1.2, 0.7], 1 - d / 0.14); } }
  // what is left of the body: embers hanging in front
  for (let i = 0; i < 70; i++) { const p = [-7 + 14 * hash(i, 61) + 0.25 * s * (hash(i, 64) - 0.5), -5 + 11 * hash(i, 62) + 0.2 * s, -4 - 14 * hash(i, 63)];
    streaks.add(p, v.add(p, [0.02, 0.05, 0]), 0.001, 0.0022 * hash(i, 65) + 0.0006, [1.4, 0.7, 0.2], 0.7); }
}

function ringLine(t) {                                // the ring's bright lip as a line that stays visible when seen edge on
  const amt = t >= T.release && t < T.close ? sstep(T.release, T.release + 0.02, t) * (1 - sstep(6.25, 6.6, t)) * (t < T.wide ? 1 - sstep(4.2, 4.7, t) : 1) : 0;
  if (amt > 0) {
    const rf = ringFrame(t), c2 = rf.centre, x = v.norm(v.cross([0, 1, 0], rf.normal)), y = v.cross(rf.normal, x), r = ringRadius(t), n = 260;
    const at = (i) => { const a = i / n * 6.28318; return v.add(c2, v.add(v.mul(x, Math.cos(a) * r), v.mul(y, Math.sin(a) * r))); };
    for (let i = 0; i < n; i++) { const p = at(i), q = at(i + 1), rag = 0.75 + 0.25 * Math.sin(i * 0.9) * Math.sin(i * 0.23);
      arcs.add(p, q, 0.022 * rag, 0.022 * rag, [0.16, 0.3, 0.8], 0.30 * amt); arcs.add(p, q, 0.0055, 0.0055, [1.5, 1.1, 0.6], 0.8 * amt * rag); }
  }
  arcs.end();
}
function setAll(t) {
  const imp = K.impactAt(t); shared.uImpact.value = imp;
  const cam = K.cameraAt(t);
  camera.position.set(...cam.pos); camera.fov = cam.fov; camera.up.set(0, 1, 0); camera.lookAt(...cam.target); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  fig.set(t);
  const big = t >= T.release && t < T.close ? clamp(v.len(cam.pos) / 20, 1, 6.6) : 1;
  fig.group.scale.setScalar(big); fig.u.uRim.value = big > 1.3 ? 1.6 : 1; fig.u.uDim.value = 1;
  // the light at the fingertip, which also lights the surfaces around it
  const tip = fig.tipAt(t);
  const charge = sstep(1.75, T.contact, t), hit = t >= T.contact ? 1 : 0;
  const ember = hit ? 0.35 + 0.65 * Math.exp(-Math.max(0, t - T.stopTo) * 4) : 0;
  const boom = t >= T.release ? Math.exp(-(t - T.release) * 2.2) : 0;
  const after = 1 - sstep(T.wide - 0.3, T.wide + 0.3, t);
  const lit = (hit ? 0.9 * ember + 3 * boom : 0.8 * charge * charge);
  shared.uFxPos.value.set(tip[0], tip[1] + 0.25, tip[2] + 0.25);
  shared.uFxCol.value.set(1.0, 0.66, 0.26).multiplyScalar(lit * after);
  if (t >= T.release && t < T.close) { shared.uFxPos.value.set(...K.centreAt(T.contact)); shared.uFxCol.value.set(1, 0.5, 0.16).multiplyScalar(14 * sstep(3.6, 3.65, t) * Math.exp(-(t - 3.65) * 0.7)); }
  if (t >= T.close) { shared.uFxPos.value.set(-5, 1.5, -6); shared.uFxCol.value.set(1, 0.55, 0.2).multiplyScalar(2.8 * (1 + 0.5 * flicker(t))); }
  fig.u.uBack.value = t >= T.close ? 0.55 + 0.45 * flicker(t) : 0;

  // the body and its cracks
  const s = t - T.release;
  body.set(t, {
    hair: t < 2.86 ? 0 : t < T.release ? 0.02 + 0.72 * (1 - Math.pow(1 - clamp((t - 2.86) / 0.6), 3)) : 0.74 + s * 4,
    grow: t < T.release ? 0 : clamp(s / 0.11) * 3.6,
    crack: t < T.release ? 0 : sstep(0, 0.08, s),
    hot: sstep(0.0, 0.12, s) * (1 - 0.5 * sstep(1.2, 3.2, s)) });

  rocks.begin(); puffs.begin(); streaks.begin(); lines.begin(); arcs.begin();
  dust(t); stillDust(t); gathering(t); hitStar(t); release(t); closeShot(t);
  if (t >= T.close) {                                  // the drifting remains in the close shot: big slabs far off, edges still hot
    for (let i = 0; i < 46; i++) { const p = [-16 + 30 * hash(i, 71), -8 + 22 * hash(i, 72), -13 - 30 * hash(i, 73)];
      rocks.add([p[0] + 1.1 * (hash(i, 74) - 0.5) * (t - T.close), p[1] + 0.8 * (t - T.close) * (hash(i, 75) - 0.3), p[2]], 0.35 + 1.9 * hash(i, 76) ** 2, [hash(i, 77), 1, hash(i, 78)], i + (t - T.close) * 0.2 * (hash(i, 79) - 0.5), 0.2 + 0.45 * hash(i, 80)); }
    body.group.visible = false;
    for (let i = 0; i < 30; i++) puffs.add([-9 + 18 * hash(i, 81) + 0.25 * (t - T.close) * (hash(i, 88) - 0.5), -6 + 16 * hash(i, 82) ** 1.4 + 0.3 * (t - T.close), -30 - 16 * hash(i, 83)], (i < 5 ? 7.0 : i < 14 ? 4.0 : 1.5) * (0.85 + 0.3 * hash(i, 84)) * (1 + 0.08 * (t - T.close)), 0.06 + 0.4 * hash(i, 85) ** 2, 0.62, hash(i, 86), (t - T.close) * 0.5, [0.5, 0.2 + 0.6 * hash(i, 87)]);
  }
  rocks.end(); puffs.end(cam.pos); streaks.end(); lines.end();

  // glows
  const pulse = 1 + 0.06 * Math.sin(K.hitStopAt(t) ? 0 : t * 47);
  if (t < T.release) glowTip.set({ pos: tip, size: (hit ? 2.6 : 0.5 + 1.7 * charge) * pulse, amount: (hit ? ember : sstep(1.8, 2.1, t) * (0.25 + 0.75 * charge)), core: hit ? 1 : 0.7, halo: hit ? 1 : 0.75, rays: hit ? 0.3 + 1.4 * Math.exp(-Math.max(0, t - T.stopTo) * 5) : 0.6 * charge, angle: 0.12 });
  else if (t < T.wide) glowTip.set({ pos: tip, size: 2.6 * big * (1 + 1.8 * Math.exp(-Math.max(0, s - 0.033) * 14)), amount: 0.45 * Math.exp(-s * 1.2) + 0.2 + 0.55 * Math.exp(-Math.max(0, s - 0.033) * 12), core: 0.9, rays: 0.5 + 0.8 * Math.exp(-s * 8) });
  else glowTip.set({ pos: tip, size: t < T.close ? 9 : 0.34, amount: t < T.close ? 0.28 : 0.55 * (1 - sstep(7.0, 7.6, t)), halo: 0.6 });
  // the light seen through the hole: it sits behind the body, so only the tunnel lets it through
  glowBig.set({ pos: t < T.close ? v.add(K.centreAt(T.contact), v.mul(K.TUNNEL, R * 1.5)) : [-8, 3, -30], size: t < T.close ? 34 : 24,
    amount: t < T.close ? (s < 0 ? 0 : sstep(0.1, 0.2, s) * (0.55 * Math.exp(-(s - 0.2) * 1.1) + 0.12)) : 0.2 + 0.05 * flicker(t), core: 0, halo: 1 });
  { const rf = ringFrame(t), r = ringRadius(t); shock.set({ centre: rf.centre, normal: rf.normal, radius: r, width: t < T.wide ? 1.2 + 0.2 * r : 14 + 0.22 * r, amount: t >= T.release && t < T.close ? (t < T.wide ? 1 - sstep(4.2, 4.7, t) : 1 - sstep(6.2, 6.6, t)) : 0, camera }); }
  beam.set({ from: K.centreAt(T.contact), dir: v.norm(v.add(K.TUNNEL, [0, 0.35, 0])), length: 150 * sstep(3.68, 3.82, t), radius: 3.2 * sstep(3.68, 3.73, t) * (1 - sstep(3.85, 4.35, t)) + 0.01, amount: t < T.wide ? window01(t, 3.68, 4.35, 0.02, 0.4) * 0.8 : 0, t });
  ringLine(t);
  planet.set(t);
  const tapAge = t < T.stopTo ? 0.02 : 0.02 + (t - T.stopTo), cf = K.cameraAt(t);
  tap.set({ centre: [0, 0, 0], normal: v.norm(v.sub(cf.pos, [0, 0, 0])), radius: 0.55 + 7 * (1 - Math.exp(-tapAge * 4)), width: 0.45 + tapAge * 2, amount: t >= T.stopFrom && t < 3.25 ? Math.exp(-(tapAge - 0.02) * 6) : 0, camera });
  if (imp) { glowTip.mesh.visible = glowBig.mesh.visible = false; streaks.mesh.visible = lines.mesh.visible = arcs.mesh.visible = false; }
}

/* ------------------------------------------------------------------ frame */
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
let setStop = null;
function setStopAll(t) {
  const cam = S.camera(), imp = S.impactAt(t); shared.uImpact.value = imp;
  camera.position.set(...cam.pos); camera.fov = cam.fov; camera.up.set(0, 1, 0); camera.lookAt(...cam.target); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  body.group.visible = false; setStop(t);
  puffs.begin(); puffs.end(cam.pos); arcs.begin(); arcs.end();
  for (const o of [glowTip.mesh, glowBig.mesh, shock.glow, shock.bend, tap.glow, tap.bend, beam.mesh, planet.mesh]) o.visible = false;
  if (imp) streaks.mesh.visible = lines.mesh.visible = false;
}
function frameStop(t) {
  const N = S.impactAt(t) ? 4 : t < S.HIT ? cfg.samples * 3 : cfg.samples, seg = t < S.HIT ? 0 : t < S.HIT + F ? 1 : 2, lo = S.CUTS[seg], hi = S.CUTS[seg + 1] - 1e-4;
  post.clear();
  for (let i = 0; i < N; i++) {
    setStopAll(S.impactAt(t) ? t : clamp(t + ((i + 0.5) / N - 0.5) * 0.5 / cfg.fps, lo, hi));
    camera.setViewOffset(W, H, halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5, W, H);
    renderer.setRenderTarget(post.sample); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(scene, camera);
    post.add(1 / N);
  }
  setStopAll(t); camera.clearViewOffset(); post.bend();
  const c = K.project([0, 0, 0], S.camera()), imp = S.impactAt(t);
  post.finish({ impact: imp, centre: [c.x * 0.5 + 0.5, c.y * 0.5 + 0.5], frame: Math.round(t * 60) % 97, exposure: imp ? 1 : 0.95, bloomK: 0.45, flash: 0 });
}
function frame(t) {
  if (cfg.clip === 'stop') return frameStop(t);
  const fast = t >= T.release && t < T.release + 1.1;   // the blow-out needs more sub-frames or fast pieces show as copies
  const N = K.impactAt(t) || K.hitStopAt(t) ? Math.max(4, cfg.samples) : fast ? cfg.samples * 5 : cfg.samples, seg = K.segmentOf(t), lo = K.CUTS[seg], hi = K.CUTS[seg + 1] - 1e-4;
  const shutter = 0.5 / cfg.fps;
  post.clear();
  for (let i = 0; i < N; i++) {
    let ts = clamp(t + ((i + 0.5) / N - 0.5) * shutter, lo, hi);
    if (K.hitStopAt(t) || K.impactAt(t)) ts = t;
    setAll(ts);
    const k1 = [0, K.shoveAt(t, T.release + F)], k2 = K.kickAt(t, T.stopTo, 0.006, 0.08), tr = K.trembleAt(t);
    const ox = (k1[0] + k2[0] + tr[0]) * H + halton(i + 1, 2) - 0.5, oy = (k1[1] + k2[1] + tr[1]) * H + halton(i + 1, 3) - 0.5;
    camera.setViewOffset(W, H, ox, oy, W, H);
    renderer.setRenderTarget(post.sample); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(scene, camera);
    post.add(1 / N);
  }
  setAll(t); camera.clearViewOffset(); post.bend();
  const c = K.project(t < T.close ? [0, 0, 0] : fig.tipAt(t), K.cameraAt(t)), imp = K.impactAt(t), s = t - T.release;
  const dim = 1 - 0.22 * window01(t, 1.7, T.contact + 0.2, 0.8, 0.2) - 0.10 * window01(t, T.stopTo, T.release, 0.3, 0.02);
  post.finish({ impact: imp, centre: [c.x * 0.5 + 0.5, c.y * 0.5 + 0.5], frame: Math.round(t * 60) % 97, exposure: imp ? 1 : dim,
    bloomK: 0.55, flash: s >= 0 && !imp ? 0.9 * sstep(0, 0.033, s) * Math.exp(-Math.max(0, s - 0.033) * 11) : 0 });
}

function stats() {
  const gl = renderer.getContext(), px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const lin = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
  const LUT = Array.from({ length: 256 }, (_, i) => lin(i));
  let clip = 0, lum = 0; for (let i = 0; i < px.length; i += 4) { if (px[i] >= 254 || px[i + 1] >= 254 || px[i + 2] >= 254) clip++; lum += 0.2126 * LUT[px[i]] + 0.7152 * LUT[px[i + 1]] + 0.0722 * LUT[px[i + 2]]; }
  return { clip: 100 * clip / (W * H), lum: lum / (W * H) };
}

window.__init = (c) => {
  cfg = c; W = Math.round(1080 * c.scale); H = Math.round(1920 * c.scale);
  renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(W, H); renderer.outputColorSpace = THREE.LinearSRGBColorSpace; document.body.appendChild(renderer.domElement);
  noise = K.noiseTexture(THREE);
  scene = new THREE.Scene(); distort = new THREE.Scene(); camera = new THREE.PerspectiveCamera(60, W / H, 0.2, 1500);
  sky = makeSky(); fig = makeFigure(); body = K.makeBreakBody(THREE, noise, shared); rocks = K.makeRocks(THREE, 1000, noise, shared);
  puffs = K.makePuffs(THREE, 600, noise); puffs.mesh.material.uniforms.uImpact = shared.uImpact;
  streaks = K.makeStreaks(THREE, 9000); arcs = K.makeStreaks(THREE, 600); lines = K.makeStreaks(THREE, 9000, { additive: true });
  glowTip = K.makeGlow(THREE); glowBig = K.makeGlow(THREE, { rgb: [1, 0.5, 0.16], depthTest: true }); shock = K.makeShock(THREE); tap = K.makeShock(THREE); beam = K.makeBeam(THREE, noise); planet = makePlanet();
  scene.add(sky, planet.mesh, body.group, fig.group, rocks.mesh, puffs.mesh, streaks.mesh, arcs.mesh, lines.mesh, glowTip.mesh, glowBig.mesh, shock.glow, tap.glow, beam.mesh);
  distort.add(shock.bend, tap.bend);
  post = makePost({ renderer, W, H, distort, camera, shared });
  if (cfg.clip === 'stop') setStop = S.makeStop({ THREE, shared: { ...shared, uNoise: { value: noise } }, fig, scene, rocks, lines, streaks });
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
};
window.__frame = (t) => { frame(t); const st = stats(); return { url: renderer.domElement.toDataURL('image/png').split(',')[1], ...st }; };
window.__ready = true;
