/* Twelve low-cost objects with strong front silhouettes. Each is one BufferGeometry:
   front = +Z, up = +Y, centred, longest side = 1. Attributes: position, normal, hull (smoothed normal, for the
   burning outline), lit (0..1, parts that shine by themselves: a clock face, a lamp shade).
   buildProps(THREE, lod) -> [{ name, geo, spike }]   lod 0 = far, 1 = close. spike = good for breaking an outline. */

export function buildProps(THREE, lod = 0) {
  const S = [7, 16, 28, 11][lod], H = [5, 10, 18, 7][lod], T = [4, 6, 9, 5][lod];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  let parts = [];
  const add = (g, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], lit = 0, m: mt } = {}) => {
    const m = new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), V(...s));
    const n = g.index ? g.toNonIndexed() : g.clone(); n.applyMatrix4(m); parts.push({ g: n, lit, mt });
  };
  const ball = (r, o) => add(new THREE.SphereGeometry(r, S, H), o);
  const box = (x, y, z, o) => add(new THREE.BoxGeometry(x, y, z), o);
  const cyl = (rt, rb, h, o, open = false) => add(new THREE.CylinderGeometry(rt, rb, h, S, 1, open), o);
  const tor = (R, r, arc, o) => add(new THREE.TorusGeometry(R, r, T, Math.max(5, Math.round(S * 1.5 * arc / 6.283) + 3), arc), o);
  const rod = (a, b, r, o = {}) => {                       // a stick from a to b
    const A = V(...a), B = V(...b), d = B.clone().sub(A), L = d.length();
    const g = new THREE.CylinderGeometry(r, r, L, T, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
    g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); add(g, o);
  };
  const prof = (pts, depth, o) => {                        // a flat profile with thickness
    const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); add(g, o);
  };

  const finish = (name, spike, base = 0) => {     // base: what it is made of (0 paint, 1 cloth, 2 metal, 3 paper, 4 button, 5 dial, 6 wood, 7 glaze)
    let n = 0; for (const q of parts) n += q.g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), lit = new Float32Array(n);
    let o = 0;
    for (const q of parts) { pos.set(q.g.attributes.position.array, o * 3); nor.set(q.g.attributes.normal.array, o * 3); lit.fill(q.lit, o, o + q.g.attributes.position.count); o += q.g.attributes.position.count; }
    const mat = new Float32Array(n), own = new Int32Array(n);
    { let at = 0; parts.forEach((q, k) => { const c = q.g.attributes.position.count; mat.fill(q.mt ?? base, at, at + c); own.fill(k, at, at + c); at += c; }); }
    const count = parts.length;
    parts = [];
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < n * 3; i++) { lo[i % 3] = Math.min(lo[i % 3], pos[i]); hi[i % 3] = Math.max(hi[i % 3], pos[i]); }
    const k = 1 / Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    for (let i = 0; i < n * 3; i++) pos[i] = (pos[i] - (lo[i % 3] + hi[i % 3]) / 2) * k;
    const key = (i) => `${Math.round(pos[i * 3] * 400)},${Math.round(pos[i * 3 + 1] * 400)},${Math.round(pos[i * 3 + 2] * 400)}`;
    const sum = new Map();
    for (let i = 0; i < n; i++) { const q = key(i); let s = sum.get(q); if (!s) sum.set(q, (s = V(0, 0, 0))); s.x += nor[i * 3]; s.y += nor[i * 3 + 1]; s.z += nor[i * 3 + 2]; }
    const hull = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const s = sum.get(key(i)); const L = s.length(); const v = L > 1e-4 ? [s.x / L, s.y / L, s.z / L] : [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]]; hull.set(v, i * 3); }
    // contact shading: how deep each point, pushed a little outwards, sits in another part's rounded bounds
    const box = Array.from({ length: count }, () => [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]), ao = new Float32Array(n).fill(1);
    for (let i = 0; i < n; i++) { const b = box[own[i]]; for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], pos[i * 3 + a]); b[a + 3] = Math.max(b[a + 3], pos[i * 3 + a]); } }
    if (lod === 1 || lod === 2) for (let i = 0; i < n; i++) {
      let deep = 0;
      for (let k = 0; k < count; k++) if (k !== own[i]) {
        let d = 0; for (let a = 0; a < 3; a++) { const c = (box[k][a] + box[k][a + 3]) / 2, h = (box[k][a + 3] - box[k][a]) / 2 + 0.035; d += ((pos[i * 3 + a] + nor[i * 3 + a] * 0.05 - c) / h) ** 2; }
        deep = Math.max(deep, Math.min(1, Math.max(0, (1.35 - Math.sqrt(d)) / 0.6)));
      }
      ao[i] = 1 - 0.75 * deep;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('mat', new THREE.BufferAttribute(mat, 1)); g.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('hull', new THREE.BufferAttribute(hull, 3)); g.setAttribute('lit', new THREE.BufferAttribute(lit, 1));
    g.computeBoundingSphere();
    return { name, geo: g, spike };
  };

  const out = [];

  // 1 bear: round ears, round head, arms and legs spread
  ball(0.23, { p: [0, 0.22, 0] });
  for (const s of [-1, 1]) {
    ball(0.11, { p: [s * 0.2, 0.43, 0], s: [1, 1, 0.55] });
    ball(0.055, { p: [s * 0.2, 0.43, 0.06], s: [1, 1, 0.4], lit: 0.5 });
    ball(0.1, { p: [s * 0.3, -0.08, 0], s: [1.6, 0.85, 0.85], r: [0, 0, s * -0.55] });
    ball(0.12, { p: [s * 0.2, -0.46, 0.04], s: [1.05, 1.15, 0.9] });
    if (!lod) ball(0.028, { p: [s * 0.085, 0.27, 0.21], lit: 1 });
    else {
      cyl(0.043, 0.043, 0.022, { p: [s * 0.09, 0.27, 0.222], r: [Math.PI / 2 - 0.1, 0, s * 0.28], m: 4 }); tor(0.036, 0.009, 6.283, { p: [s * 0.09, 0.27, 0.234], m: 4 });
      for (const h of [-1, 1]) ball(0.008, { p: [s * 0.09 + h * 0.012, 0.27 + h * 0.006, 0.236], m: 5 });
    }
  }
  ball(0.25, { p: [0, -0.2, 0], s: [1, 1.15, 0.8] });
  ball(0.095, { p: [0, 0.15, 0.19], s: [1.2, 0.9, 0.8], lit: 0.45 });
  if (lod) ball(0.028, { p: [0, 0.18, 0.268], s: [1.3, 0.9, 0.7], m: 4 });
  out.push(finish('bear', false, 1));

  // 2 alarm clock: lit face, two bells, a hammer, splayed feet
  cyl(0.36, 0.36, 0.18, { r: [Math.PI / 2, 0, 0] });
  cyl(0.29, 0.29, 0.02, { r: [Math.PI / 2, 0, 0], p: [0, 0, 0.1], lit: 0.75, m: 5 });
  if (lod) for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; box(0.012, i % 3 ? 0.03 : 0.06, 0.008, { p: [Math.sin(a) * 0.235, Math.cos(a) * 0.235, 0.113], r: [0, 0, -a], m: 4 }); }
  tor(0.35, 0.035, 6.283, { p: [0, 0, 0.09] });
  rod([0, 0, 0.13], [0, 0.22, 0.13], 0.02, { m: 4 }); rod([0, 0, 0.13], [0.16, -0.06, 0.13], 0.024, { m: 4 });
  for (const s of [-1, 1]) {
    add(new THREE.SphereGeometry(0.17, S, H, 0, 6.283, 0, Math.PI / 2), { p: [s * 0.27, 0.34, 0], r: [0, 0, s * -0.65] });
    rod([s * 0.2, -0.27, 0], [s * 0.34, -0.5, 0], 0.035);
  }
  rod([0, 0.33, 0], [0, 0.52, 0], 0.025); ball(0.055, { p: [0, 0.53, 0] });
  out.push(finish('clock', false, 2));

  // 3 rowing boat: deep curved hull, a mast with a pennant, two oars
  { const hull = (k, m) => { const g = new THREE.SphereGeometry(1, S * 2, H, 0, 6.283, Math.PI / 2, Math.PI / 2), a = g.attributes.position;
      for (let i = 0; i < a.count; i++) { const x = a.getX(i), e = x * x * x * x; a.setXYZ(i, x * 0.52 * k, a.getY(i) * 0.27 * k + 0.1 * e, a.getZ(i) * 0.22 * k * (1 - 0.75 * e)); }
      g.computeVertexNormals(); add(g, { p: [0, -0.1, 0], m }); };
    hull(1, undefined); hull(0.9, 6);
    const rim = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * 6.283, x = Math.cos(a), e = x * x * x * x; rim.push(V(x * 0.51, -0.1 + 0.1 * e, Math.sin(a) * 0.215 * (1 - 0.75 * e))); }
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim, true), S * 4, 0.028, T, true), { lit: 0.6, m: 6 });
    for (const x of [-0.18, 0.2]) box(0.09, 0.025, 0.34, { p: [x, -0.14, 0], lit: 0.45, m: 6 });
    rod([-0.5, -0.17, 0], [0, -0.385, 0], 0.016); rod([0, -0.385, 0], [0.5, -0.17, 0], 0.016); }
  rod([0.02, -0.14, 0], [0.02, 0.66, 0], 0.02);
  prof([[0.02, 0.66], [0.34, 0.56], [0.02, 0.45]], 0.02, { lit: 0.6 });
  for (const s of [-1, 1]) { rod([-s * 0.2, -0.12, 0.15], [s * 0.5, -0.46, 0.15], 0.018); ball(0.075, { p: [s * 0.52, -0.47, 0.15], s: [1.5, 0.55, 0.25], r: [0, 0, s * -0.45] }); }
  out.push(finish('boat', true));

  // 4 lamp: lit cone shade, stem, foot, pull cord
  cyl(0.16, 0.36, 0.36, { p: [0, 0.3, 0], lit: 0.62 });
  tor(0.355, 0.025, 6.283, { p: [0, 0.12, 0], r: [Math.PI / 2, 0, 0] });
  rod([0, -0.4, 0], [0, 0.14, 0], 0.035); ball(0.085, { p: [0, -0.22, 0], s: [1, 1.4, 1] });
  cyl(0.1, 0.24, 0.1, { p: [0, -0.45, 0] });
  rod([0.2, 0.12, 0], [0.22, -0.1, 0], 0.012); ball(0.035, { p: [0.22, -0.12, 0], lit: 1 });
  out.push(finish('lamp', true));

  // 5 chair, side on so it reads: tall back, seat, four legs
  { const y = 0.35;
    for (const [x, z] of [[-0.24, -0.2], [-0.24, 0.2]]) rod([x - 0.04, -0.5, z], [x + 0.02, 0.56, z], 0.036);
    for (const [x, z] of [[0.24, -0.2], [0.24, 0.2]]) rod([x + 0.05, -0.5, z], [x, -0.05, z], 0.036);
    box(0.58, 0.075, 0.48, { p: [0.01, -0.05, 0], r: [0.12, 0, 0] });
    for (const yy of [0.2, y, 0.5]) rod([-0.225, yy, -0.2], [-0.225, yy, 0.2], 0.035);
    rod([-0.25, -0.3, 0.2], [0.27, -0.3, 0.2], 0.022); }
  out.push(finish('chair', true, 6));

  // 6 trumpet: long pipe, flared bell, loop, three valves
  { const bell = [[0.02, 0], [0.03, 0.12], [0.06, 0.2], [0.12, 0.26], [0.22, 0.3]].map(([r, y]) => new THREE.Vector2(r, y));
    add(new THREE.LatheGeometry(bell, S), { p: [0.24, 0.06, 0], r: [0, 0, -Math.PI / 2] });
    tor(0.215, 0.022, 6.283, { p: [0.54, 0.06, 0], r: [0, Math.PI / 2, 0], lit: 0.6 });
    rod([-0.5, 0.06, 0], [0.25, 0.06, 0], 0.03); rod([-0.3, -0.14, 0], [0.18, -0.14, 0], 0.03);
    tor(0.1, 0.03, Math.PI, { p: [-0.3, -0.04, 0], r: [0, 0, Math.PI / 2] }); tor(0.1, 0.03, Math.PI, { p: [0.18, -0.04, 0], r: [0, 0, -Math.PI / 2] });
    for (const x of [-0.13, -0.02, 0.09]) { rod([x, -0.14, 0], [x, 0.2, 0], 0.035); ball(0.042, { p: [x, 0.23, 0], s: [1, 0.6, 1], lit: 0.8 }); }
    tor(0.055, 0.02, 6.283, { p: [-0.53, 0.06, 0], r: [0, Math.PI / 2, 0] }); }
  out.push(finish('trumpet', true, 2));

  // 7 kite: diamond, cross spars, a tail of bows
  prof([[0, 0.55], [0.3, 0.22], [0, -0.22], [-0.3, 0.22]], 0.04);
  prof([[0, 0.55], [0.3, 0.22], [0, 0.22]], 0.052, { lit: 0.45 }); prof([[0, -0.22], [-0.3, 0.22], [0, 0.22]], 0.052, { lit: 0.45 });
  rod([0, -0.22, 0], [0.1, -0.38, 0], 0.012); rod([0.1, -0.38, 0], [-0.04, -0.54, 0], 0.012); rod([-0.04, -0.54, 0], [0.08, -0.68, 0], 0.012);
  for (const [x, y, a] of [[0.1, -0.38, 0.5], [-0.04, -0.54, -0.5], [0.08, -0.68, 0.4]]) { prof([[0, 0], [-0.1, 0.055], [-0.1, -0.055]], 0.03, { p: [x, y, 0], r: [0, 0, a], lit: 0.7 }); prof([[0, 0], [0.1, -0.055], [0.1, 0.055]], 0.03, { p: [x, y, 0], r: [0, 0, a], lit: 0.7 }); }
  out.push(finish('kite', true, 3));

  // 8 teacup on a saucer, big open handle, a curl of steam
  { const cup = [[0.01, -0.24], [0.2, -0.23], [0.3, -0.1], [0.36, 0.2], [0.33, 0.2], [0.27, -0.07], [0.02, -0.17]].map(([r, y]) => new THREE.Vector2(r, y));
    add(new THREE.LatheGeometry(cup, S), {});
    tor(0.36, 0.02, 6.283, { p: [0, 0.2, 0], r: [Math.PI / 2 - 0.25, 0, 0], lit: 0.8 });
    tor(0.14, 0.038, 4.4, { p: [0.37, 0.03, 0], r: [0, 0, -2.2] });
    cyl(0.52, 0.34, 0.07, { p: [0, -0.28, 0] });
    tor(0.09, 0.016, 3.3, { p: [0.0, 0.34, 0], r: [0, 0, -1.5], lit: 0.5 }); tor(0.09, 0.016, 3.3, { p: [0.0, 0.5, 0], r: [0, 0, 1.6], lit: 0.5 }); }
  out.push(finish('teacup', false, 7));

  // 9 rocking horse: curved rocker, legs, body, proud neck and head, tail
  tor(0.62, 0.035, 1.9, { p: [0, 0.24, 0], r: [0, 0, -Math.PI / 2 - 0.95] });
  for (const [a, b] of [[[-0.17, 0.02], [-0.33, -0.34]], [[0.17, 0.02], [0.33, -0.34]], [[-0.08, 0.02], [-0.18, -0.37]], [[0.08, 0.02], [0.18, -0.37]]]) rod([...a, 0], [...b, 0], 0.038);
  ball(0.17, { p: [0, 0.05, 0], s: [1.75, 1, 0.75] });
  prof([[0.1, 0.06], [0.24, 0.44], [0.36, 0.48], [0.53, 0.3], [0.48, 0.23], [0.34, 0.31], [0.3, 0.05]], 0.14);
  prof([[0.22, 0.42], [0.25, 0.57], [0.33, 0.45]], 0.1);
  prof([[0.1, 0.1], [0.14, 0.3], [0.1, 0.32], [0.19, 0.45], [0.25, 0.44], [0.17, 0.12]], 0.07, { lit: 0.6 });
  tor(0.2, 0.04, 2.0, { p: [-0.27, -0.09, 0], r: [0, 0, 1.0], lit: 0.45 });
  out.push(finish('horse', false, 6));

  // 10 globe: ball with lit lands, a tilted half ring, a foot
  ball(0.3, { p: [0, 0.1, 0] });
  for (const [x, y, z, s] of [[-0.11, 0.2, 0.25, 0.12], [-0.05, 0.08, 0.28, 0.08], [0.11, 0.02, 0.26, 0.11], [0.15, -0.09, 0.22, 0.07], [0.2, 0.24, 0.13, 0.08]])
    ball(s, { p: [x, y, z], s: [1.15, 0.85, 0.35], lit: 0.6 });
  tor(0.37, 0.028, 3.9, { p: [0, 0.1, 0], r: [0, 0, -Math.PI / 2 - 0.45] });
  rod([-0.13, 0.46, 0], [0.13, -0.26, 0], 0.014); rod([0, -0.27, 0], [0, -0.45, 0], 0.035); cyl(0.09, 0.25, 0.09, { p: [0, -0.48, 0] });
  out.push(finish('globe', false, 3));

  // 11 ladder
  for (const s of [-1, 1]) rod([s * 0.2, -0.55, 0], [s * 0.14, 0.55, 0], 0.035);
  for (const y of [-0.42, -0.21, 0, 0.21, 0.42]) rod([-0.19 + 0.05 * (y + 0.42), y, 0], [0.19 - 0.05 * (y + 0.42), y, 0], 0.028);
  out.push(finish('ladder', true, 6));

  // 12 boot, side on: an open shaft, a round toe, a heel and a sole
  cyl(0.175, 0.155, 0.5, { p: [-0.13, 0.17, 0], s: [1, 1, 0.85] }, true);
  cyl(0.148, 0.135, 0.46, { p: [-0.13, 0.17, 0], s: [1, 1, 0.83], m: 4 }, true);                    // the dark inside
  tor(0.168, 0.036, 6.283, { p: [-0.13, 0.42, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.85, 1], lit: 0.45 });
  ball(0.17, { p: [-0.13, -0.17, 0], s: [1.08, 1.05, 0.88] });                                      // ankle and heel
  cyl(0.135, 0.155, 0.3, { p: [0.04, -0.21, 0], r: [0, 0, Math.PI / 2], s: [1, 1, 0.92] }, true);   // instep
  ball(0.16, { p: [0.21, -0.215, 0], s: [1.45, 0.92, 0.95] });                                      // toe
  tor(0.14, 0.012, Math.PI, { p: [0.2, -0.215, 0], r: [0, Math.PI / 2, 0], s: [1, 1.02, 1], lit: 0.7 });
  { const sole = (x, rx, y, h, o) => cyl(1, 1, h, { p: [x, y, 0], s: [rx, 1, 0.165], ...o });
    sole(0.05, 0.4, -0.355, 0.06, { lit: 0.35 }); sole(0.05, 0.385, -0.39, 0.02, { m: 4 }); sole(-0.18, 0.15, -0.425, 0.075, { m: 4 }); }
  for (const y of [0.3, 0.18, 0.06]) { rod([-0.2, y, 0.148], [-0.06, y - 0.025, 0.148], 0.014, { lit: 0.85 }); for (const x of [-0.2, -0.06]) ball(0.022, { p: [x, x < -0.1 ? y : y - 0.025, 0.145], s: [1, 1, 0.5], m: 2 }); }
  rod([-0.13, 0.04, 0.155], [-0.19, -0.09, 0.17], 0.011, { lit: 0.85 }); rod([-0.13, 0.04, 0.155], [-0.05, -0.06, 0.17], 0.011, { lit: 0.85 });   // the loose ends of the bow
  out.push(finish('boot', false, 8));

  return out;
}
