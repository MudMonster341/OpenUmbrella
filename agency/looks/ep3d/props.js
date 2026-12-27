/* Twelve low-cost objects with strong front silhouettes. Each is one BufferGeometry:
   front = +Z, up = +Y, centred, longest side = 1. Attributes: position, normal, hull (smoothed normal, for the
   burning outline), lit (0..1, parts that shine by themselves: a clock face, a lamp shade).
   buildProps(THREE, lod) -> [{ name, geo, spike }]   lod 0 = far, 1 = close. spike = good for breaking an outline. */

export function buildProps(THREE, lod = 0) {
  const S = lod ? 16 : 7, H = lod ? 10 : 5, T = lod ? 6 : 4;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  let parts = [];
  const add = (g, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], lit = 0 } = {}) => {
    const m = new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), V(...s));
    const n = g.index ? g.toNonIndexed() : g.clone(); n.applyMatrix4(m); parts.push({ g: n, lit });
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

  const finish = (name, spike) => {
    let n = 0; for (const q of parts) n += q.g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), lit = new Float32Array(n);
    let o = 0;
    for (const q of parts) { pos.set(q.g.attributes.position.array, o * 3); nor.set(q.g.attributes.normal.array, o * 3); lit.fill(q.lit, o, o + q.g.attributes.position.count); o += q.g.attributes.position.count; }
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
    const g = new THREE.BufferGeometry();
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
    ball(0.028, { p: [s * 0.085, 0.27, 0.21], lit: 1 });
  }
  ball(0.25, { p: [0, -0.2, 0], s: [1, 1.15, 0.8] });
  ball(0.095, { p: [0, 0.15, 0.19], s: [1.2, 0.9, 0.8], lit: 0.45 });
  out.push(finish('bear', false));

  // 2 alarm clock: lit face, two bells, a hammer, splayed feet
  cyl(0.36, 0.36, 0.18, { r: [Math.PI / 2, 0, 0] });
  cyl(0.29, 0.29, 0.02, { r: [Math.PI / 2, 0, 0], p: [0, 0, 0.1], lit: 0.75 });
  tor(0.35, 0.035, 6.283, { p: [0, 0, 0.09] });
  rod([0, 0, 0.13], [0, 0.22, 0.13], 0.025); rod([0, 0, 0.13], [0.16, -0.06, 0.13], 0.03);
  for (const s of [-1, 1]) {
    add(new THREE.SphereGeometry(0.17, S, H, 0, 6.283, 0, Math.PI / 2), { p: [s * 0.27, 0.34, 0], r: [0, 0, s * -0.65] });
    rod([s * 0.2, -0.27, 0], [s * 0.34, -0.5, 0], 0.035);
  }
  rod([0, 0.33, 0], [0, 0.52, 0], 0.025); ball(0.055, { p: [0, 0.53, 0] });
  out.push(finish('clock', false));

  // 3 rowing boat: deep curved hull, a mast with a pennant, two oars
  prof([[-0.52, -0.08], [-0.4, -0.27], [-0.18, -0.36], [0.2, -0.36], [0.42, -0.24], [0.54, 0.0], [0.34, -0.09], [0, -0.12], [-0.3, -0.11]], 0.26);
  prof([[-0.46, -0.17], [0.47, -0.14], [0.45, -0.19], [-0.44, -0.22]], 0.28, { lit: 0.55 });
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
  out.push(finish('chair', true));

  // 6 trumpet: long pipe, flared bell, loop, three valves
  { const bell = [[0.02, 0], [0.03, 0.12], [0.06, 0.2], [0.12, 0.26], [0.22, 0.3]].map(([r, y]) => new THREE.Vector2(r, y));
    add(new THREE.LatheGeometry(bell, S), { p: [0.24, 0.06, 0], r: [0, 0, -Math.PI / 2] });
    tor(0.215, 0.022, 6.283, { p: [0.54, 0.06, 0], r: [0, Math.PI / 2, 0], lit: 0.6 });
    rod([-0.5, 0.06, 0], [0.25, 0.06, 0], 0.03); rod([-0.3, -0.14, 0], [0.18, -0.14, 0], 0.03);
    tor(0.1, 0.03, Math.PI, { p: [-0.3, -0.04, 0], r: [0, 0, Math.PI / 2] }); tor(0.1, 0.03, Math.PI, { p: [0.18, -0.04, 0], r: [0, 0, -Math.PI / 2] });
    for (const x of [-0.13, -0.02, 0.09]) { rod([x, -0.14, 0], [x, 0.2, 0], 0.035); ball(0.042, { p: [x, 0.23, 0], s: [1, 0.6, 1], lit: 0.8 }); }
    tor(0.055, 0.02, 6.283, { p: [-0.53, 0.06, 0], r: [0, Math.PI / 2, 0] }); }
  out.push(finish('trumpet', true));

  // 7 kite: diamond, cross spars, a tail of bows
  prof([[0, 0.55], [0.3, 0.22], [0, -0.22], [-0.3, 0.22]], 0.04);
  prof([[0, 0.55], [0.3, 0.22], [0, 0.22]], 0.052, { lit: 0.45 }); prof([[0, -0.22], [-0.3, 0.22], [0, 0.22]], 0.052, { lit: 0.45 });
  rod([0, -0.22, 0], [0.1, -0.38, 0], 0.012); rod([0.1, -0.38, 0], [-0.04, -0.54, 0], 0.012); rod([-0.04, -0.54, 0], [0.08, -0.68, 0], 0.012);
  for (const [x, y, a] of [[0.1, -0.38, 0.5], [-0.04, -0.54, -0.5], [0.08, -0.68, 0.4]]) { prof([[0, 0], [-0.1, 0.055], [-0.1, -0.055]], 0.03, { p: [x, y, 0], r: [0, 0, a], lit: 0.7 }); prof([[0, 0], [0.1, -0.055], [0.1, 0.055]], 0.03, { p: [x, y, 0], r: [0, 0, a], lit: 0.7 }); }
  out.push(finish('kite', true));

  // 8 teacup on a saucer, big open handle, a curl of steam
  { const cup = [[0.01, -0.24], [0.2, -0.23], [0.3, -0.1], [0.36, 0.2], [0.33, 0.2], [0.27, -0.07], [0.02, -0.17]].map(([r, y]) => new THREE.Vector2(r, y));
    add(new THREE.LatheGeometry(cup, S), {});
    tor(0.36, 0.02, 6.283, { p: [0, 0.2, 0], r: [Math.PI / 2 - 0.25, 0, 0], lit: 0.8 });
    tor(0.14, 0.038, 4.4, { p: [0.37, 0.03, 0], r: [0, 0, -2.2] });
    cyl(0.52, 0.34, 0.07, { p: [0, -0.28, 0] });
    tor(0.09, 0.016, 3.3, { p: [0.0, 0.34, 0], r: [0, 0, -1.5], lit: 0.5 }); tor(0.09, 0.016, 3.3, { p: [0.0, 0.5, 0], r: [0, 0, 1.6], lit: 0.5 }); }
  out.push(finish('teacup', false));

  // 9 rocking horse: curved rocker, legs, body, proud neck and head, tail
  tor(0.62, 0.035, 1.9, { p: [0, 0.24, 0], r: [0, 0, -Math.PI / 2 - 0.95] });
  for (const [a, b] of [[[-0.17, 0.02], [-0.33, -0.34]], [[0.17, 0.02], [0.33, -0.34]], [[-0.08, 0.02], [-0.18, -0.37]], [[0.08, 0.02], [0.18, -0.37]]]) rod([...a, 0], [...b, 0], 0.038);
  ball(0.17, { p: [0, 0.05, 0], s: [1.75, 1, 0.75] });
  prof([[0.1, 0.06], [0.24, 0.44], [0.36, 0.48], [0.53, 0.3], [0.48, 0.23], [0.34, 0.31], [0.3, 0.05]], 0.14);
  prof([[0.22, 0.42], [0.25, 0.57], [0.33, 0.45]], 0.1);
  prof([[0.1, 0.1], [0.14, 0.3], [0.1, 0.32], [0.19, 0.45], [0.25, 0.44], [0.17, 0.12]], 0.07, { lit: 0.6 });
  tor(0.2, 0.04, 2.0, { p: [-0.27, -0.09, 0], r: [0, 0, 1.0], lit: 0.45 });
  out.push(finish('horse', false));

  // 10 globe: ball with lit lands, a tilted half ring, a foot
  ball(0.3, { p: [0, 0.1, 0] });
  for (const [x, y, z, s] of [[-0.11, 0.2, 0.25, 0.12], [-0.05, 0.08, 0.28, 0.08], [0.11, 0.02, 0.26, 0.11], [0.15, -0.09, 0.22, 0.07], [0.2, 0.24, 0.13, 0.08]])
    ball(s, { p: [x, y, z], s: [1.15, 0.85, 0.35], lit: 0.6 });
  tor(0.37, 0.028, 3.9, { p: [0, 0.1, 0], r: [0, 0, -Math.PI / 2 - 0.45] });
  rod([-0.13, 0.46, 0], [0.13, -0.26, 0], 0.014); rod([0, -0.27, 0], [0, -0.45, 0], 0.035); cyl(0.09, 0.25, 0.09, { p: [0, -0.48, 0] });
  out.push(finish('globe', false));

  // 11 ladder
  for (const s of [-1, 1]) rod([s * 0.2, -0.55, 0], [s * 0.14, 0.55, 0], 0.035);
  for (const y of [-0.42, -0.21, 0, 0.21, 0.42]) rod([-0.19 + 0.05 * (y + 0.42), y, 0], [0.19 - 0.05 * (y + 0.42), y, 0], 0.028);
  out.push(finish('ladder', true));

  // 12 boot, side on: cuff, heel, round toe, laces
  prof([[-0.3, 0.42], [0.05, 0.42], [0.04, 0.0], [0.14, -0.1], [0.35, -0.14], [0.43, -0.24], [0.42, -0.36], [-0.32, -0.36]], 0.26);
  prof([[-0.33, -0.36], [0.44, -0.36], [0.44, -0.44], [0.0, -0.44], [-0.03, -0.39], [-0.14, -0.39], [-0.16, -0.47], [-0.33, -0.47]], 0.3, { lit: 0.4 });
  tor(0.175, 0.045, 6.283, { p: [-0.125, 0.43, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.75, 1], lit: 0.5 });
  for (const y of [0.3, 0.17, 0.04]) { rod([-0.09, y, 0.15], [0.05, y - 0.07, 0.15], 0.016, { lit: 0.8 }); rod([-0.09, y - 0.07, 0.15], [0.05, y, 0.15], 0.016, { lit: 0.8 }); }
  out.push(finish('boot', false));

  return out;
}
