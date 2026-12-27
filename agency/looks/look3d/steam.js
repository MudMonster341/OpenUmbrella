// Steam: camera-facing soft cards with fBm-shaped alpha. Every puff is a pure function of time.
import * as THREE from 'three';
import { mesh } from './char.js';
import { rng } from './materials.js';
import { leadPose, T, smooth } from './anim.js';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const FS = `precision highp float; varying vec2 vUv; uniform float alpha, seed, age; uniform vec3 colA, colB;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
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

export function makeSteam(tipOf) {
  const g = new THREE.Group(); const R = rng(21);
  const births = [];
  for (let t = -2.0; t < 5.0; t += 0.105) births.push({ t: t + R() * 0.03, life: 1.25 + R() * 0.5, k: 1, r: [R(), R(), R(), R()] });
  for (let i = 0; i < 9; i++) births.push({ t: T.land + 0.01 + i * 0.022, life: 0.85 + R() * 0.45, k: 1.5, puff: true, r: [R(), R(), R(), R()] });
  const tips = births.map((b) => tipOf(b.t));
  const geo = new THREE.PlaneGeometry(1, 1);
  const cards = Array.from({ length: 34 }, () => { const m = mesh(geo, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
    uniforms: { alpha: { value: 0 }, seed: { value: 0 }, age: { value: 0 }, colA: { value: new THREE.Color(0.86, 0.95, 1.2) }, colB: { value: new THREE.Color(0.20, 0.27, 0.46) } } })); g.add(m); return m; });
  g.update = (t, camera) => {
    let n = 0;
    births.forEach((b, i) => {
      const age = t - b.t; if (age <= 0 || age >= b.life || n >= cards.length) return;
      const u = age / b.life, c = cards[n++], tip = tips[i], [a, bb, cc, d] = b.r;
      const rise = (b.puff ? 0.95 : 0.80) * age + 0.10 * age * age;
      const side = b.puff ? (a - 0.3) * 0.75 * (1 - Math.exp(-age * 4)) : 0;
      const curl = Math.sin(age * 3.4 + b.t * 3.1) * 0.17 * u + Math.sin(age * 6.3 + b.t * 7.0) * 0.05 * u;
      c.position.set(tip.x + 0.05 + 0.16 * u * u + curl + side + (cc - 0.5) * 0.08 * u, tip.y + 0.05 + rise, tip.z + (bb - 0.5) * 0.4 * u + 0.05);
      const size = (0.20 + 0.70 * Math.pow(u, 0.8)) * (b.puff ? 1.15 : 1);
      c.scale.set(size, size * 1.25, 1); c.quaternion.copy(camera.quaternion); c.rotateZ((d - 0.5) * 1.2 + (cc - 0.5) * age * 1.4);
      c.material.uniforms.alpha.value = smooth(0, 0.16, u) * (1 - smooth(0.35, 1, u)) * (b.puff ? 0.55 : 0.62);
      c.material.uniforms.seed.value = a * 40; c.material.uniforms.age.value = age;
      c.visible = true;
    });
    for (; n < cards.length; n++) cards[n].visible = false;
  };
  return g;
}
