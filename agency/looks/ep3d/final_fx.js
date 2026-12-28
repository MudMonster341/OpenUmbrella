// Final-render replacements for the rough particles and candle: chips, splinters, tiles, coins, sparks, soft dust and
// steam, and a soft candle flame. Reads the same effect list the animatic plays; pure in the state it is given.
import { clamp, hash, lerp } from './motion.js';

export function buildFx(T) {
  const group = new T.Group(); group.userData.ours = true;
  const own = (o) => { o.userData.dressed = true; o.frustumCulled = false; if (o.material) o.material.userData.dressed = true; group.add(o); return o; };

  // ---------------------------------------------------------------- solid bits
  const shard = (pts, depth) => { const s = new T.Shape(pts.map(([x, y]) => new T.Vector2(x, y))); const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.04, bevelSegments: 1 }); g.center(); return g; };
  const std = (color, rough, x = {}) => new T.MeshStandardMaterial({ color, roughness: rough, ...x });
  const solids = {};
  const solid = (name, geo, mat, max = 160, shadow = true) => { const m = new T.InstancedMesh(geo, mat, max); own(m); m.castShadow = shadow; m.receiveShadow = true; solids[name] = { m, n: 0, max }; };
  solid('chip', shard([[-0.9, -0.3], [-0.2, -0.8], [0.8, -0.35], [0.55, 0.45], [-0.35, 0.75]], 0.42), std('#b8402a', 0.16, { metalness: 0.3, emissive: '#360903' }));
  solid('chip2', shard([[-0.7, -0.5], [0.7, -0.2], [-0.1, 0.85]], 0.4), std('#d9c7ae', 0.45));
  solid('splinter', shard([[-1.5, -0.13], [-0.4, -0.22], [1.6, -0.02], [0.3, 0.17], [-1.3, 0.14]], 0.16), std('#8a5a34', 0.75, { emissive: '#1a0c04' }));
  solid('tile', shard([[-0.75, -0.55], [0.75, -0.55], [0.75, 0.25], [0.35, 0.6], [-0.35, 0.6], [-0.75, 0.25]], 0.2), std('#96483a', 0.5, { emissive: '#1c0805' }));
  solid('coin', new T.CylinderGeometry(0.9, 0.9, 0.18, 20), std('#cdd3da', 0.28, { metalness: 0.8, emissive: '#22262c' }));
  solid('paper', new T.PlaneGeometry(1.5, 1.0), std('#e6dcc4', 0.9, { side: T.DoubleSide, emissive: '#1d1a14' }), 160, false);
  solid('blob', new T.IcosahedronGeometry(0.8, 2), std('#f1ede4', 0.25, { emissive: '#22201c' }));
  solid('crumb', new T.IcosahedronGeometry(0.75, 0), std('#c99a72', 0.85, { flatShading: true }));

  // ---------------------------------------------------------------- sparks: thin glowing streaks along their motion
  const sparkM = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `varying vec2 v; varying vec3 c; void main(){ v = position.xy*2.0; c = instanceColor;
      vec4 a = modelViewMatrix*instanceMatrix*vec4(0.0, 0.0, 0.0, 1.0); vec4 d = modelViewMatrix*instanceMatrix*vec4(0.0, 1.0, 0.0, 0.0); vec3 s = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), 0.0);
      vec2 dir = length(d.xy) > 1e-5 ? normalize(d.xy) : vec2(0.0, 1.0); a.xy += dir*position.y*s.y + vec2(dir.y, -dir.x)*position.x*s.x; gl_Position = projectionMatrix*a; }`,
    fragmentShader: `varying vec2 v; varying vec3 c; void main(){ float a = exp(-v.x*v.x*5.0)*(1.0 - smoothstep(0.35, 1.0, abs(v.y))); float core = exp(-v.x*v.x*22.0)*exp(-v.y*v.y*3.0);
      gl_FragColor = vec4(c*a*1.5 + vec3(1.6, 1.35, 0.95)*core, 1.0); }` });
  // ---------------------------------------------------------------- soft things: dust, snow, steam, motes
  const softV = `attribute float aA, aS; varying vec2 v; varying vec3 c; varying float al, sd;
    void main(){ v = position.xy*2.0; c = instanceColor; al = aA; sd = aS;
      vec4 a = modelViewMatrix*instanceMatrix*vec4(0.0, 0.0, 0.0, 1.0); a.xy += position.xy*length(instanceMatrix[0].xyz)*2.0; gl_Position = projectionMatrix*a; }`;
  const noise = `float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }`;
  const warm = { value: new T.Vector2(-0.3, -0.9) };
  const vaporM = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { warm }, vertexShader: softV,
    fragmentShader: `uniform vec2 warm; varying vec2 v; varying vec3 c; varying float al, sd; ${noise}
      void main(){ vec2 q = v + (vec2(n(v*2.3 + sd), n(v*2.3 + sd + 9.0)) - 0.5)*0.55; float r = length(q);
        float a = exp(-r*r*2.6)*(1.0 - smoothstep(0.62, 1.0, length(v)))*(0.55 + 0.9*n(q*3.4 + sd*3.0));
        float lit = smoothstep(-0.8, 0.9, dot(q, normalize(warm)));
        vec3 col = c*mix(vec3(0.20, 0.24, 0.40), vec3(1.05, 0.72, 0.46), lit);
        gl_FragColor = vec4(col, clamp(a*al, 0.0, 1.0)); }` });
  const moteM = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexShader: softV,
    fragmentShader: `varying vec2 v; varying vec3 c; varying float al, sd; void main(){ float r = length(v); float a = max(exp(-r*r*5.0) - exp(-5.0), 0.0); gl_FragColor = vec4(c*a*al*1.3, 1.0); }` });
  const softs = {};
  const soft = (name, mat, max, order) => { const g = new T.PlaneGeometry(1, 1); g.setAttribute('aA', new T.InstancedBufferAttribute(new Float32Array(max), 1)); g.setAttribute('aS', new T.InstancedBufferAttribute(new Float32Array(max), 1));
    const m = own(new T.InstancedMesh(g, mat, max)); m.renderOrder = order; softs[name] = { m, n: 0, max }; for (let i = 0; i < max; i++) m.setColorAt(i, new T.Color()); };
  soft('vapor', vaporM, 600, 5); soft('mote', moteM, 700, 6);
  { const m = own(new T.InstancedMesh(new T.PlaneGeometry(1, 1), sparkM, 300)); m.renderOrder = 7; softs.spark = { m, n: 0, max: 300 }; for (let i = 0; i < 300; i++) m.setColorAt(i, new T.Color()); }

  const D = new T.Object3D(), C = new T.Color(), up = new T.Vector3(0, 1, 0), V = new T.Vector3();
  const put = (name, x, y, z, s, spin, seed) => { const P = solids[name]; if (P.n >= P.max || s <= 0.0005) return; D.position.set(x, y, z); D.scale.setScalar(s); D.quaternion.identity(); D.rotation.set(spin * (0.6 + hash(seed)), spin * (1.3 - hash(seed + 1)) + seed, spin * 0.5 * hash(seed + 2) + seed * 2.1); D.updateMatrix(); P.m.setMatrixAt(P.n++, D.matrix); };
  const puffAt = (name, x, y, z, r, col, alpha, seed) => { const P = softs[name]; if (P.n >= P.max || r <= 0.001 || alpha <= 0.003) return; D.position.set(x, y, z); D.quaternion.identity(); D.scale.set(r, r, r); D.updateMatrix(); P.m.setMatrixAt(P.n, D.matrix); P.m.setColorAt(P.n, C.set(col)); P.m.geometry.attributes.aA.array[P.n] = alpha; P.m.geometry.attributes.aS.array[P.n] = seed % 37; P.n++; };
  const spark = (x, y, z, vx, vy, vz, w, len, col) => { const P = softs.spark; if (P.n >= P.max || w <= 0.0005) return; D.position.set(x, y, z); V.set(vx, vy, vz); if (V.lengthSq() < 1e-6) V.set(0, 1, 0); D.quaternion.setFromUnitVectors(up, V.normalize()); D.scale.set(w, len, w); D.updateMatrix(); P.m.setMatrixAt(P.n, D.matrix); P.m.setColorAt(P.n++, C.set(col)); };

  function effect(f) {
    if (f.ball) return;                                                    // those live in the sphere pool, drawn from there
    const n = f.n ?? 40, size = f.size ?? 0.04, seed = f.seed ?? 1, col = (f.color ?? '#ffffff').toLowerCase();
    const h = (i, k) => hash(i * 13.7 + k * 3.1 + seed * 71.3);
    const vary = (i) => 0.45 + 1.25 * h(i, 9) ** 2;
    if (f.kind === 'burst') {
      const a = f.age, life = f.life ?? 1.2; if (a < 0 || a > life) return;
      const fade = 1 - (a / life) ** 2, grav = f.grav ?? 5, d = f.dir ?? [0, 0, 0];
      const fly = (i, k = 1) => { const v = (f.speed ?? 2) * (0.4 + h(i, 1)) * k, th = h(i, 2) * 6.283, u = h(i, 3) * 2 - 0.6;
        const vel = [Math.cos(th) * v + d[0], u * v + d[1], Math.sin(th) * v * 0.6 + d[2]];
        return { p: [f.pos[0] + vel[0] * a, f.pos[1] + vel[1] * a - 0.5 * grav * a * a, f.pos[2] + vel[2] * a], v: [vel[0], vel[1] - grav * a, vel[2]] }; };
      if (col === '#fff0f2') {                                             // the knock on the head: enamel chips and sparks
        for (let i = 0; i < n + 14; i++) { const q = fly(i, 1.25); q.p[1] += 0.22; q.p[2] += 0.2; put(i % 3 === 2 ? 'chip2' : 'chip', ...q.p, size * 0.72 * vary(i) * fade, a * (14 + 16 * h(i, 5)), i + 3); }
        if (a < 0.22) for (let i = 0; i < 26; i++) { const q = fly(i + 40, 1.9); q.p[1] += 0.22; q.p[2] += 0.2; spark(...q.p, ...q.v, 0.016 * (1 - a / 0.22), 0.04 + 0.13 * h(i, 6), '#ffb45a'); }
      } else if (col === '#ffd28a') {                                      // the roof gives: splinters, tiles, snowy dust
        for (let i = 0; i < n + 8; i++) { const q = fly(i, 0.9), s = size * vary(i) * fade, k = i % 4;
          if (k < 2) put('splinter', ...q.p, s * 1.15, a * (8 + 12 * h(i, 5)), i + 1); else if (k === 2) put('tile', ...q.p, s * 1.1, a * (5 + 8 * h(i, 5)), i + 2);
          else put('chip2', ...q.p, s * 0.6, a * 12, i); }
        for (let i = 0; i < 34; i++) { const q = fly(i + 60, 0.45); puffAt('vapor', ...q.p, 0.035 + 0.11 * h(i, 7) * (0.4 + a * 2), '#cdb9a4', 0.36 * fade, i); if (i % 2) puffAt('mote', q.p[0] * 1.02, q.p[1], q.p[2], 0.007 + 0.009 * h(i, 8), '#8f97b8', 0.7 * fade, i); }
      } else if (col === '#dfe4ea') { for (let i = 0; i < n; i++) { const q = fly(i); put('coin', ...q.p, size * 0.75 * (0.8 + 0.4 * h(i, 9)) * fade, a * (7 + 9 * h(i, 5)), i); } }
      else if (col === '#cfc6b4') { for (let i = 0; i < n; i++) { const q = fly(i);
          if (size >= 0.08 && i % 2 === 0) put(i % 6 ? 'splinter' : 'tile', ...q.p, size * 0.5 * vary(i) * fade, a * 10 * h(i, 5), i);
          else { puffAt('vapor', ...q.p, size * (0.7 + 1.8 * h(i, 7)) * (0.6 + a), '#cbc6bd', 0.45 * fade, i + seed); if (i % 3 === 0) put('crumb', ...q.p, size * 0.22 * vary(i) * fade, a * 9, i); } } }
      else if (col === '#efe6d2') { for (let i = 0; i < n; i++) { const q = fly(i); put('paper', ...q.p, size * 0.8 * vary(i) * fade, a * 7 * (0.3 + h(i, 5)), i); } }
      else if (col === '#fff6ee') { for (let i = 0; i < n; i++) { const q = fly(i); put('blob', ...q.p, size * 0.6 * vary(i) * fade, a * 4, i); } }
      else for (let i = 0; i < n; i++) { const q = fly(i); spark(...q.p, ...q.v, size * 0.2 * fade * (0.6 + h(i, 4)), size * (1 + 2.2 * h(i, 6)) * fade, col); }
    } else if (f.kind === 'stream') {
      const dir = [f.to[0] - f.from[0], f.to[1] - f.from[1], f.to[2] - f.from[2]];
      for (let i = 0; i < n; i++) {
        const u = ((f.t * (f.rate ?? 1) * (0.7 + 0.6 * h(i, 1)) + h(i, 2)) % 1 + 1) % 1, w = (f.spread ?? 0.4) * (f.pinch ? 1 - u : 1);
        const p = [0, 1, 2].map((k) => lerp(f.from[k], f.to[k], u) + (h(i, 3 + k) - 0.5) * w), s = size * (f.amount ?? 1) * Math.sin(Math.PI * clamp(u * 0.9 + 0.05)) * (0.5 + h(i, 9));
        if (col === '#cfc6b4') { puffAt('vapor', ...p, s * 1.5, '#cbc6bd', 0.45, i); if (i % 4 === 0) put('crumb', ...p, s * 0.35, f.t * 8, i); }
        else if (col === '#ffffff') puffAt('mote', ...p, s * 0.5, '#8d93a8', 0.7, i);
        else spark(...p, ...dir, s * 0.22, s * (2.5 + 3 * h(i, 6)), col);
      }
    } else if (f.kind === 'field') {
      for (let i = 0; i < n; i++) {
        const p = [0, 1, 2].map((k) => { const s = f.box[k], x = h(i, k + 1) * s + (f.vel?.[k] ?? 0) * f.t * (0.6 + h(i, 7)); return f.pos[k] - s / 2 + ((x % s) + s) % s; });
        const s = size * (0.5 + h(i, 8)) * (f.amount ?? 1);
        if (col === '#fff1e4') put('crumb', ...p, s * 0.7, f.t * (f.spin ?? 0.5) * 3, i); else puffAt('mote', ...p, s * 1.3, col, 0.9, i);
      }
    }
  }

  const M = new T.Matrix4(), P = new T.Vector3(), Qt = new T.Quaternion(), Sc = new T.Vector3();
  function particles(S, balls) {
    for (const k in solids) solids[k].n = 0; for (const k in softs) softs[k].n = 0;
    for (const f of S.fx ?? []) effect(f);
    // breath and other soft balls: each becomes a few wisps
    if (balls) for (let i = 0; i < balls.count; i++) {
      balls.getMatrixAt(i, M); M.decompose(P, Qt, Sc); const r = Sc.x; if (r <= 0.001) continue;
      for (let k = 0; k < 3; k++) { const a = hash(i * 3 + k) * 6.283, o = r * 0.9 * (k ? 1 : 0);
        puffAt('vapor', P.x + Math.cos(a) * o, P.y + Math.sin(a) * o * 0.8 + k * r * 0.35, P.z, r * (2.1 - k * 0.35), '#e6e8f0', clamp(r / 0.045) * 0.42, i * 5 + k); }
    }
    for (const k in solids) { const q = solids[k]; q.m.count = q.n; q.m.instanceMatrix.needsUpdate = true; }
    for (const k in softs) { const q = softs[k]; q.m.count = q.n; q.m.instanceMatrix.needsUpdate = true; if (q.m.instanceColor) q.m.instanceColor.needsUpdate = true; const g = q.m.geometry.attributes; if (g.aA) g.aA.needsUpdate = g.aS.needsUpdate = true; }
  }

  // ---------------------------------------------------------------- candle flame: soft, hot core, blue foot, edgeless glow
  const fu = { t: { value: 0 }, bend: { value: 0 } };
  const billboard = `uniform float t, bend; uniform vec2 size; uniform float lift, near_; varying vec2 v;
    void main(){ v = position.xy*2.0; vec4 a = modelViewMatrix*vec4(0.0, 0.0, 0.0, 1.0); float k = length(modelMatrix[1].xyz); a.xy += (position.xy*size + vec2(0.0, lift))*k; a.z += near_*k; gl_Position = projectionMatrix*a; }`;
  const flameM = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...fu, size: { value: new T.Vector2(0.18, 0.29) }, lift: { value: 0.09 }, near_: { value: 0.03 } }, vertexShader: billboard,
    fragmentShader: `uniform float t, bend; varying vec2 v; ${noise}
      void main(){
        float y = (v.y + 0.70)/1.45;                                       // 0 at the wick, 1 at the tip
        float sway = (n(vec2(t*7.0, y*2.0)) - 0.5)*0.22*y*y + bend*y*y*0.7;
        float x = v.x - sway;
        float w = 0.46*pow(clamp(y, 0.0, 1.0), 0.45)*pow(clamp(1.0 - y, 0.0, 1.0), 0.85)*1.55 + 0.02;
        float d = abs(x)/w;
        float tip = 1.0 - smoothstep(0.75 + 0.12*n(vec2(t*11.0, 3.0)), 1.05, y);
        float body = (1.0 - smoothstep(0.35, 1.25, d))*smoothstep(-0.10, 0.10, y)*tip;
        float core = exp(-pow(x/(w*0.52), 2.0))*exp(-pow((y - 0.34)/0.24, 2.0));
        float foot = exp(-pow(x/(w*1.1), 2.0))*exp(-pow((y - 0.03)/0.09, 2.0));
        vec3 c = mix(vec3(1.5, 0.36, 0.02), vec3(1.6, 0.85, 0.16), 1.0 - smoothstep(0.2, 0.9, y));
        c = mix(c, vec3(3.6, 3.1, 2.2), clamp(core*1.3, 0.0, 1.0));
        c = mix(c, vec3(0.07, 0.20, 0.85), clamp(foot*1.2, 0.0, 1.0));
        gl_FragColor = vec4(c, clamp(max(body*(1.0 - 0.35*smoothstep(0.55, 1.0, y)), foot*0.8), 0.0, 1.0)); }` });
  const glowM = new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: T.AdditiveBlending, uniforms: { ...fu, size: { value: new T.Vector2(1.1, 1.1) }, lift: { value: 0.05 }, near_: { value: 0.05 }, k: { value: 1 } }, vertexShader: billboard,
    fragmentShader: `uniform float k; varying vec2 v; void main(){ float r2 = dot(v, v); float wide = max(exp(-r2*5.0) - exp(-5.0), 0.0), tight = exp(-r2*55.0);
      gl_FragColor = vec4((vec3(1.0, 0.38, 0.07)*wide*0.2 + vec3(1.0, 0.55, 0.16)*tight*0.3)*k, 1.0); }` });
  const flames = [flameM, glowM].map((m, i) => { const o = own(new T.Mesh(new T.PlaneGeometry(1, 1), m)); o.renderOrder = 8 + i; o.visible = false; return o; });

  // at: world position of the wick tip; s: flame scale (0 = out)
  function candle(at, s, bend, t) {
    const fl = 1 + 0.05 * Math.sin(t * 20.7) + 0.035 * Math.sin(t * 31.3 + 1.7) + 0.02 * Math.sin(t * 7.1);
    for (const o of flames) { o.visible = s > 0.02; if (at) o.position.copy(at); o.scale.set(s, s * fl, s); o.updateMatrixWorld(); }
    fu.t.value = t; fu.bend.value = bend; glowM.uniforms.k.value = fl * Math.min(1.3, s);
    return fl;
  }
  return { group, particles, candle, warm };
}
