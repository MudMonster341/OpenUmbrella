// Steam: camera-facing soft cards with fBm-shaped alpha. Every puff is a pure function of time.
import * as THREE from 'three';
import { mesh } from './char.js';
import { rng } from './materials.js';
import { leadPose, T, smooth } from './anim.js';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const FS = `precision highp float; varying vec2 vUv; uniform float alpha, seed, age; uniform vec3 colA, colB;
float h(vec2 p){ vec3 q = fract(vec3(p.xyx)*0.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fb(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ s+=a*n(p); p=p*2.03+17.0; a*=0.5; } return s; }
void main(){ vec2 p = vUv*2.0-1.0;
  vec2 w = vec2(fb(p*1.7+seed+age*0.6), fb(p*1.7+seed+31.0-age*0.5)) - 0.47;
  vec2 q = p + w*0.9;
  float body = 1.0 - smoothstep(0.05, 0.95, length(q));
  float wisp = smoothstep(0.22, 0.75, fb(q*2.6 + seed*3.0 + vec2(0.0,-age*1.1)));
  float edge = 1.0 - smoothstep(0.65, 1.0, length(p));
  float a = body*wisp*edge*alpha;
  vec3 c = mix(colB, colA, clamp(0.5 - 0.5*q.x + 0.55*q.y, 0.0, 1.0));
  gl_FragColor = vec4(c, a); }`;

// The stem: one ribbon that starts in the spout's mouth, so there is never a gap between the kettle and its steam.
const STEM_FS = FS.slice(0, FS.indexOf('void main')) + `void main(){ float x = vUv.x*2.0-1.0, v = vUv.y;
  float sway = (fb(vec2(v*4.0 - age*2.4, 3.0)) - 0.47)*1.3*smoothstep(0.02, 0.5, v);
  // the plume wanders inside its ribbon and always dies out before the ribbon's edge, with a noisy rim: no straight side
  float c = clamp(sway*0.6, -0.34, 0.34), rim = (fb(vec2(x*2.6 + c*3.0, v*11.0 - age*4.6)) - 0.47)*0.55;
  float across = 1.0 - smoothstep(0.0, 1.0, abs(x - c)/(1.0 - abs(c)) + rim*smoothstep(0.03, 0.25, v));
  float wisp = smoothstep(0.24, 0.70, fb(vec2(x*2.2 + sway, v*6.0 - age*3.4)));
  float dens = mix(0.80 + 0.20*wisp, wisp*1.25, smoothstep(0.04, 0.45, v));   // solid at the mouth, breaking up higher
  float side = 1.0 - smoothstep(0.42, 0.98, abs(x) + (fb(vec2(x*3.1 + 7.0, v*9.0 - age*3.9)) - 0.47)*0.75*smoothstep(0.03, 0.2, v));
  dens = mix(1.15, dens, smoothstep(0.03, 0.30, v));   // a full link to the spout
  float a = min(1.0, across*across*dens)*side*smoothstep(0.0, 0.025, v)*(1.0 - smoothstep(0.40, 1.0, v))*alpha;
  gl_FragColor = vec4(mix(colB, colA, clamp(0.75 - 0.35*x, 0.0, 1.0)), a); }`;
const uniforms = () => ({ alpha: { value: 0 }, seed: { value: 0 }, age: { value: 0 }, colA: { value: new THREE.Color(0.86, 0.95, 1.2) }, colB: { value: new THREE.Color(0.40, 0.50, 0.76) } });

export function makeSteam(tipOf) {
  const g = new THREE.Group(); const R = rng(21);
  const births = [];
  for (let t = -2.0; t < 5.0; t += 0.105) births.push({ t: t + R() * 0.03, life: 1.25 + R() * 0.5, k: 1, r: [R(), R(), R(), R()] });
  for (let i = 0; i < 9; i++) births.push({ t: T.land + 0.01 + i * 0.022, life: 0.85 + R() * 0.45, k: 1.5, puff: true, r: [R(), R(), R(), R()] });
  const tips = births.map((b) => tipOf(b.t));
  // where the mouth has been, sampled once here (posing the kettle during a render would disturb the held eyelids)
  const H0 = -1.2, HZ = 120, hist = Array.from({ length: Math.ceil(6.6 * HZ) }, (_, i) => tipOf(H0 + i / HZ));
  const past = (t, out) => { const f = Math.min(hist.length - 2, Math.max(0, (t - H0) * HZ)), i = f | 0; return out.lerpVectors(hist[i], hist[i + 1], f - i); };
  const NS = 40, stemGeo = new THREE.PlaneGeometry(1, 1, 1, NS);
  const stem = mesh(stemGeo, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: STEM_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: uniforms() }));
  stem.frustumCulled = false; g.add(stem);
  const old = new THREE.Vector3(), tmp = new THREE.Vector3(), right = new THREE.Vector3(), pts = Array.from({ length: NS + 1 }, () => new THREE.Vector3());
  const layStem = (t, camera, now) => {
    for (let i = 0; i <= NS; i++) { const v = i / NS, p = pts[i];
      old.set(0, 0, 0); for (let k = -3; k <= 3; k++) old.addScaledVector(past(t - 0.55 * v + k * 0.06, tmp), (4 - Math.abs(k)) / 16);   // the hop, smoothed
      p.copy(now).lerp(old, 0.65 * smooth(0, 0.7, v));      // the top trails where the mouth was
      p.x += 0.07 * (1 - Math.exp(-v * 7)) + 0.12 * v * v + 0.045 * v * Math.sin(v * 5.0 - t * 4.2);
      p.y += -0.015 + 0.95 * v; p.z += 0.04;
      p.x = Math.max(p.x, now.x + 0.05 * v + 0.06 * v * v); }   // the spout blows to the right: a trail leaning back split the plume in two
    // the ribbon's rows are screen-horizontal, so it cannot fold as long as it always climbs and leans less than 45 degrees
    const step = 0.95 / NS;
    for (let i = 1; i <= NS; i++) { const p = pts[i], q = pts[i - 1]; p.y = Math.max(p.y, q.y + 0.7 * step); p.x = Math.min(q.x + (p.y - q.y), Math.max(q.x - (p.y - q.y), p.x)); }
    const pos = stemGeo.attributes.position; right.setFromMatrixColumn(camera.matrixWorld, 0);
    for (let i = 0; i <= NS; i++) { const v = i / NS, p = pts[i], w = 0.135 + 0.27 * Math.pow(v, 0.8);
      const row = NS - i;   // PlaneGeometry counts rows from the top (uv.y = 1)
      pos.setXYZ(row * 2, p.x - right.x * w, p.y - right.y * w, p.z - right.z * w); pos.setXYZ(row * 2 + 1, p.x + right.x * w, p.y + right.y * w, p.z + right.z * w); }
    pos.needsUpdate = true; stem.material.uniforms.alpha.value = 0.84; stem.material.uniforms.age.value = t;
  };
  const geo = new THREE.PlaneGeometry(1, 1);
  const cards = Array.from({ length: 48 }, () => { const m = mesh(geo, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
    uniforms: uniforms() })); g.add(m); return m; });
  g.update = (t, camera, now) => {   // now: the spout tip as posed for this sub-sample (re-posing here would undo the held eyelids)
    let n = 0;
    births.forEach((b, i) => {
      const age = t - b.t; if (age <= 0 || age >= b.life || n >= cards.length) return;
      const u = age / b.life, c = cards[n++], tip = tips[i], [a, bb, cc, d] = b.r;
      const rise = (b.puff ? 0.95 : 0.80) * age + 0.10 * age * age;
      const side = b.puff ? (a - 0.45) * 0.22 * (1 - Math.exp(-age * 4)) : 0;
      const curl = Math.sin(age * 3.4 + b.t * 3.1) * (b.puff ? 0.24 : 0.17) * u + Math.sin(age * 6.3 + b.t * 7.0) * 0.05 * u;
      const free = smooth(0, 0.42, age), ox = now.x + (tip.x - now.x) * free, oy = now.y + (tip.y - now.y) * free, oz = now.z + (tip.z - now.z) * free;   // young puffs ride the spout
      c.position.set(ox + 0.05 + 0.16 * u * u + curl + side + (cc - 0.5) * 0.08 * u, oy + 0.05 + rise, oz + (bb - 0.5) * 0.4 * u + 0.05);
      const size = (0.20 + 0.70 * Math.pow(u, 0.8)) * (b.puff ? 1.15 : 1);
      c.scale.set(size, size * 1.25, 1); c.quaternion.copy(camera.quaternion); c.rotateZ((d - 0.5) * 1.2 + (cc - 0.5) * age * (b.puff ? 3.5 : 1.4));
      c.material.uniforms.alpha.value = smooth(0, 0.16, u) * (1 - smooth(b.puff ? 0.20 : 0.35, b.puff ? 0.92 : 1, u)) * (b.puff ? 0.45 : 0.55)
        * smooth(-0.12, 0.22, c.position.y - now.y);   // steam left below a kettle in mid-hop reads as a detached puff
      c.material.uniforms.seed.value = a * 40; c.material.uniforms.age.value = age;
      c.visible = true;
    });
    layStem(t, camera, now);
    for (; n < cards.length; n++) cards[n].visible = false;
  };
  return g;
}
