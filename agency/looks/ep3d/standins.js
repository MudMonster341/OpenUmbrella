// Flat-shaded stand-ins with the interface of CONTRACT.md: buildX(THREE, opts) -> { group, set(pose) }. set() is pure.
import { clamp, lerp, hash } from './motion.js';

const flat = (T, c, extra = {}) => new T.MeshStandardMaterial({ color: c, roughness: 0.75, metalness: 0, flatShading: true, ...extra });
const basic = (T, c, extra = {}) => new T.MeshBasicMaterial({ color: c, ...extra });
const mesh = (T, g, m, p, parent) => { const o = new T.Mesh(g, m); if (p) o.position.set(...p); if (parent) parent.add(o); return o; };

// superellipse cross-section: distance from the axis at azimuth az (0 = front, +Z)
const seR = (az, a, b, n = 3.2) => 1 / Math.pow(Math.abs(Math.sin(az) / a) ** n + Math.abs(Math.cos(az) / b) ** n, 1 / n);
// taper of the loaf over its height v in 0..1
const profile = (v) => { const e = v < 0.5 ? (0.5 - v) / 0.5 : (v - 0.5) / 0.5; const p = v < 0.5 ? 3.2 : 2.6; return Math.pow(Math.max(0, 1 - Math.pow(e, p) * 0.93), 1 / p); };

function slab(T, a, b, H, v0, v1, dent) {
  const NA = 40, NV = 7, pos = [], idx = [];
  for (let j = 0; j <= NV; j++) {
    const v = v0 + (v1 - v0) * j / NV, k = profile(v);
    for (let i = 0; i <= NA; i++) {
      const az = i / NA * Math.PI * 2, r = seR(az, a, b) * k;
      let x = r * Math.sin(az), y = v * H, z = r * Math.cos(az);
      if (dent) { const d = Math.hypot(x + 0.17, z - 0.17); y -= 0.17 * dent * Math.exp(-((d / 0.17) ** 2)) * smoothstep(0.75, 0.9, v); }
      pos.push(x, y, z);
    }
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NA; i++) { const p = j * (NA + 1) + i, q = p + NA + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
  // lids for the open ends
  for (const [j, flip] of [[0, true], [NV, false]]) {
    const c = pos.length / 3, v = v0 + (v1 - v0) * j / NV; let cy = v * H; pos.push(0, cy, 0);
    for (let i = 0; i < NA; i++) { const p = j * (NA + 1) + i; flip ? idx.push(c, p + 1, p) : idx.push(c, p, p + 1); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }

// an eye drawn on the glass: a disc with a flat lid, wrapped round the superellipse
const NE = 20;
function eyeGeo(T) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array((NE + 1) * 2 * 3), 3)); const idx = [];
  for (let i = 0; i < NE; i++) { const p = i * 2; idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); } g.setIndex(idx); return g; }
function poseEye(g, e, dims, side, R) {
  const { a, b, H } = dims;
  const az = e.az ?? side * 0.36, el = e.el ?? 0, lid = e.lid ?? 1, shut = e.shut ?? 0, r = R * (e.scale ?? 1);
  const yc = H * 0.5 + Math.sin(el) * 0.17 - (lid > 0.5 ? -0.02 : 0), P = g.attributes.position;
  for (let i = 0; i <= NE; i++) {
    const u = -Math.cos(i / NE * Math.PI) * r, c = Math.sqrt(Math.max(0, r * r - u * u));
    let hi = Math.min(c, r * (1 - lid)), lo = -c; if (lid > 1) hi = Math.min(c, -r * (lid - 1) * 0.9);
    hi = Math.max(hi, lo);
    const mid = -0.42 * r, w = 0.14 * r * (Math.abs(u) < 0.96 * r ? 1 : 0.3);
    hi = lerp(hi, mid + w, shut); lo = lerp(lo, mid - w, shut);
    for (const [k, v] of [[0, hi], [1, lo]]) {
      const y = yc + v, A = az + u / seR(az, a, b), rr = seR(A, a, b) * profile(clamp(y / H, 0.02, 0.98)) + 0.012;
      P.setXYZ(i * 2 + k, rr * Math.sin(A), y, rr * Math.cos(A));
    }
  }
  P.needsUpdate = true; g.computeBoundingSphere();
}

function character(T, o) {
  const group = new T.Group(), root = new T.Group(), inner = new T.Group(); group.add(root); root.add(inner); root.scale.setScalar(o.size);
  const { a, b, H } = o.dims, FOOT = 0.1, BODY = 0.6;
  const shell = flat(T, o.shell), arm = flat(T, '#34343C'), pewter = flat(T, '#8C9299'), glass = flat(T, o.glass, { roughness: 0.35, flatShading: false });
  for (const s of [-1, 1]) mesh(T, new T.CylinderGeometry(0.13, 0.16, FOOT + 0.04, 8), arm, [s * 0.2, (FOOT) / 2, 0.02], inner);
  mesh(T, new T.CylinderGeometry(0.275, 0.36, BODY, 14), shell, [0, FOOT + BODY / 2, 0], inner);
  mesh(T, new T.TorusGeometry(0.345, 0.025, 4, 20), pewter, [0, FOOT + 0.07, 0], inner).rotation.x = Math.PI / 2;
  const neck = new T.Group(); neck.position.y = FOOT + BODY; inner.add(neck);
  const head = new T.Group(); neck.add(head);
  mesh(T, slab(T, a, b, H, 0, 0.2), shell, null, head);
  const gl = mesh(T, slab(T, a * 0.985, b * 0.985, H, 0.2, 0.77), glass, null, head);
  const capM = mesh(T, slab(T, a, b, H, 0.77, 1), shell, null, head);
  const dentMark = mesh(T, new T.CircleGeometry(0.11, 10), flat(T, '#6a2a20'), [-0.17, H - 0.1, 0.19], head); dentMark.rotation.x = -Math.PI / 2 + 0.45; dentMark.visible = false;
  let lastDent = 0;
  // chipped edges
  for (let i = 0; i < 4; i++) { const az = -1.1 + i * 0.73 + 0.2, rr = seR(az, a, b) * profile(0.79); mesh(T, new T.TetrahedronGeometry(0.028), pewter, [rr * Math.sin(az), H * 0.79, rr * Math.cos(az)], head); }
  // spout on one cheek, angled up
  const s = o.spoutSide, spout = new T.Group(); spout.position.set(s * a * 0.93, H * 0.16, 0.1); spout.rotation.z = -s * (Math.PI / 2 - 0.7); head.add(spout);
  mesh(T, new T.CylinderGeometry(0.035, 0.075, 0.2, 8), pewter, [0, 0.1, 0], spout);
  const tip = new T.Object3D(); tip.name = 'spoutTip'; tip.position.y = 0.22; spout.add(tip);
  const eyeMat = basic(T, o.eye, { side: T.DoubleSide });
  const eyes = [0, 1].map(() => { const m = mesh(T, eyeGeo(T), eyeMat, null, head); m.frustumCulled = false; return m; });
  const icing = new T.Group(); head.add(icing);
  for (let i = 0; i < 5; i++) { const az = -0.75 + (hash(i + 3) - 0.5) * 0.6, y = H * (0.14 + 0.14 * hash(i + 11)), rr = seR(az, a, b) * profile(y / H) + 0.015;
    const m = mesh(T, new T.SphereGeometry(0.03 + 0.03 * hash(i + 7), 7, 5), flat(T, '#fff6ee'), [rr * Math.sin(az), y, rr * Math.cos(az)], icing); m.scale.set(1, 0.8, 0.35); m.rotation.y = az; }
  // party hat
  const hat = new T.Group(); hat.position.y = H - 0.015; head.add(hat);
  const hs = o.hatScale;
  for (let i = 0; i < 5; i++) { const r0 = 0.17 * hs * (1 - i / 5), r1 = 0.17 * hs * (1 - (i + 1) / 5) + 0.004; mesh(T, new T.CylinderGeometry(r1, r0, 0.07 * hs, 12), flat(T, i % 2 ? '#2E8C94' : '#F6F2E8'), [0, 0.035 * hs + i * 0.07 * hs, 0], hat); }
  mesh(T, new T.SphereGeometry(0.035 * hs, 6, 5), flat(T, '#2E8C94'), [0, 0.37 * hs, 0], hat);
  // arms: a chain of beads (the ribs) from shoulder to mitten
  const NB = 11;
  const arms = [-1, 1].map((sd) => {
    const beads = Array.from({ length: NB }, (_, i) => mesh(T, new T.SphereGeometry(i % 2 ? 0.066 : 0.085, 8, 5), arm, null, inner));
    const mitt = new T.Group(); inner.add(mitt); const palm = mesh(T, new T.SphereGeometry(0.135, 10, 8), pewter, null, mitt); palm.scale.set(1, 1.1, 0.85);
    mesh(T, new T.SphereGeometry(0.06, 7, 5), pewter, [-sd * 0.11, 0.04, 0.02], mitt);
    return { sd, beads, mitt };
  });
  const v = () => new T.Vector3();
  function poseArm(A, hand) {
    const S = v().set(A.sd * 0.29, FOOT + BODY - 0.1, 0), Hd = hand.clone(), d = Hd.clone().sub(S), len = d.length(), L = 0.95;
    const mid = S.clone().addScaledVector(d, 0.5), bend = Math.sqrt(Math.max(0, (L / 2) ** 2 - (len / 2) ** 2));
    const out = v().set(A.sd * 1.0, -0.5, -0.15), dn = d.clone().normalize(); out.addScaledVector(dn, -out.dot(dn)).normalize();
    const E = mid.addScaledVector(out, bend);
    const ctrl = E.clone().multiplyScalar(2).addScaledVector(S, -0.5).addScaledVector(Hd, -0.5);
    A.beads.forEach((m, i) => { const u = (i + 0.3) / NB, w = 1 - u; m.position.set(0, 0, 0).addScaledVector(S, w * w).addScaledVector(ctrl, 2 * w * u).addScaledVector(Hd, u * u); });
    A.mitt.position.copy(Hd); A.mitt.rotation.z = Math.atan2(d.x, -d.y) * 0.8;
  }
  function set(p = {}) {
    const sq = p.squash ?? 1; inner.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    root.rotation.set(0, p.yaw ?? 0, 0); inner.rotation.z = -(p.lean ?? 0);
    neck.rotation.set(p.nod ?? 0, 0, p.headTilt ?? 0);
    const dent = p.dent ?? 0;
    if (dent !== lastDent) { capM.geometry.dispose(); capM.geometry = slab(T, a, b, H, 0.77, 1, dent); lastDent = dent; }
    dentMark.visible = dent > 0.3; dentMark.scale.setScalar(Math.max(0.01, dent));
    const ic = p.icing ?? 0; icing.visible = ic > 0.01; icing.children.forEach((c, i) => c.scale.set(ic, 0.8 * ic, 0.35 * ic));
    const h = p.hat ?? { on: true, tip: o.tip }; hat.visible = h.on !== false; hat.rotation.z = h.tip ?? o.tip;
    const awake = o.suit ? (p.awake ?? 0) : 1;
    eyes.forEach((m, i) => { const e = p.eyes?.[i] ?? {}; m.visible = awake > 0.02; poseEye(m.geometry, o.suit ? { lid: 0, ...e, shut: Math.max(e.shut ?? 0, 1 - awake) } : e, o.dims, i ? 1 : -1, o.eyeR); });
    arms.forEach((A, i) => { const given = p.hands?.[i]; const hand = given ? v().copy(given).divideScalar(o.size) : v().set(A.sd * 0.52, 0.27, 0.05); poseArm(A, hand); });
  }
  set({});
  return { group, set };
}

export function buildLead(T) {
  return character(T, { size: 1, dims: { a: 0.5, b: 0.35, H: 0.62 }, shell: '#B8402F', glass: '#12463F', eye: '#F3F0E6', eyeR: 0.11, spoutSide: 1, hatScale: 1, tip: 0 });
}
export function buildSuit(T) {
  return character(T, { size: 0.5, dims: { a: 0.5, b: 0.4, H: 0.8 }, shell: '#8FC7E8', glass: '#0C1A20', eye: '#FFA51F', eyeR: 0.135, spoutSide: -1, hatScale: 1.4, tip: -0.26, suit: true });
}

export function buildKid(T) {
  const group = new T.Group(), inner = new T.Group(); group.add(inner);
  const egg = mesh(T, new T.SphereGeometry(0.14, 14, 10), flat(T, '#4A3A5E'), [0, 0.16, 0], inner); egg.scale.set(1, 1.2, 0.95);
  const pot = new T.Group(); pot.position.y = 0.27; inner.add(pot);
  const pm = flat(T, '#aab0b8', { roughness: 0.4 });
  mesh(T, new T.CylinderGeometry(0.135, 0.15, 0.11, 14), pm, [0, 0.05, 0], pot);
  mesh(T, new T.TorusGeometry(0.15, 0.012, 4, 16), pm, [0, 0, 0], pot).rotation.x = Math.PI / 2;
  mesh(T, new T.BoxGeometry(0.2, 0.035, 0.04), flat(T, '#2a2a30'), [0.24, 0.04, 0], pot);
  const em = basic(T, '#9FF0C8');
  const eyes = [0, 1].map(() => mesh(T, new T.PlaneGeometry(0.06, 0.06), em, null, inner));
  function set(p = {}) {
    const sq = p.squash ?? 1; inner.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq)); inner.rotation.y = p.yaw ?? 0; inner.rotation.z = -(p.lean ?? 0);
    pot.rotation.z = p.pot?.tip ?? 0;
    eyes.forEach((m, i) => { const e = p.eyes?.[i] ?? {}, az = e.az ?? (i ? 0.33 : -0.33), sc = e.scale ?? 1;
      m.position.set(Math.sin(az) * 0.142, 0.19 + Math.sin(e.el ?? 0) * 0.06, Math.cos(az) * 0.137); m.rotation.y = az; m.scale.set(sc, sc * (1 - 0.85 * (e.shut ?? 0)), 1); });
  }
  set({}); return { group, set };
}

// --- the thing below ---------------------------------------------------------------------------------------------
const PLUM = ['#3a1f46', '#4a2450', '#33203f', '#552a52'];
// outline of a small suit in a hat, v up (towards the middle of the ring), units of ball radius
const SHAPE = [[-0.22, -0.75], [-0.05, -0.75], [-0.04, -0.66], [0.04, -0.66], [0.05, -0.75], [0.22, -0.75], [0.27, -0.64], [0.25, -0.5],
  [0.44, -0.56], [0.52, -0.45], [0.46, -0.36], [0.22, -0.18], [0.37, -0.14], [0.49, -0.02], [0.53, 0.14], [0.5, 0.31], [0.39, 0.43], [0.2, 0.5],
  [0.16, 0.56], [0.06, 0.98], [-0.04, 0.98], [-0.2, 0.55], [-0.2, 0.5], [-0.39, 0.43], [-0.5, 0.31], [-0.53, 0.14], [-0.49, -0.02], [-0.37, -0.14],
  [-0.22, -0.18], [-0.46, -0.36], [-0.52, -0.45], [-0.44, -0.56], [-0.25, -0.5], [-0.27, -0.64]];
// inner lines that make it read as the suit: the glass band of the head, the hat's brim and stripes
const DETAIL = [[[-0.43, 0.02], [0.43, 0.02]], [[0.43, 0.02], [0.43, 0.27]], [[0.43, 0.27], [-0.43, 0.27]], [[-0.43, 0.27], [-0.43, 0.02]],
  [[-0.2, 0.53], [0.17, 0.57]], [[-0.12, 0.68], [0.12, 0.72]], [[-0.07, 0.82], [0.08, 0.84]], [[-0.23, -0.18], [0.23, -0.18]]];
function inShape(u, v, poly, pad) {
  let inside = false, best = 1e9;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > v) !== (yj > v) && u < (xj - xi) * (v - yi) / (yj - yi) + xi) inside = !inside;
    const dx = xj - xi, dy = yj - yi, k = clamp(((u - xi) * dx + (v - yi) * dy) / (dx * dx + dy * dy || 1));
    const ex = xi + k * dx - u, ey = yi + k * dy - v, d = Math.hypot(ex, ey); if (d < best) best = d;
  }
  return inside ? { d: -best } : best < pad ? { d: best } : null;
}

export function buildHole(T, o = {}) {
  const group = new T.Group(), body = new T.Group(); group.add(body);
  mesh(T, new T.SphereGeometry(1, 48, 32), basic(T, '#050308', { fog: false }), null, body);
  const ringG = new T.Group(); body.add(ringG);
  const geos = [new T.BoxGeometry(0.15, 0.13, 0.15), new T.SphereGeometry(0.095, 7, 5), new T.ConeGeometry(0.08, 0.24, 6), new T.TorusGeometry(0.08, 0.032, 5, 10),
    new T.BoxGeometry(0.04, 0.34, 0.04), new T.CylinderGeometry(0.07, 0.07, 0.14, 8)];
  const N = 720, per = Math.ceil(N / geos.length);
  const fill = flat(T, '#ffffff', { emissive: '#241030' }), rimM = basic(T, '#FF5C7A', { side: T.BackSide });
  const sets = geos.map((g, k) => {
    const a = new T.InstancedMesh(g, fill, per), r = new T.InstancedMesh(g, rimM, per);
    for (let i = 0; i < per; i++) a.setColorAt(i, new T.Color(PLUM[(i + k) % 4]));
    a.frustumCulled = r.frustumCulled = false; ringG.add(a, r); return { a, r };
  });
  const items = Array.from({ length: geos.length * per }, (_, n) => {
    const k = n % geos.length, i = Math.floor(n / geos.length), h = (m) => hash(n * 7.13 + m);
    return { k, i, th: (n / (geos.length * per)) * Math.PI * 2 + (h(1) - 0.5) * 0.12, r: 1.27 + 0.7 * h(2), y: (h(3) - 0.5) * 0.2,
      rot: [h(4) * 6, h(5) * 6, h(6) * 6], s: 0.75 + 0.7 * h(7), ph: h(8) * 6.28 };
  });
  // the burning outline of the gap
  const outline = new T.Group(); ringG.add(outline);
  const edgeM = basic(T, '#FFF0F2', { fog: false, depthTest: false, transparent: true });
  const segs = SHAPE.map(() => mesh(T, new T.BoxGeometry(1, 1, 1), edgeM, null, outline));
  const voidM = basic(T, '#3a0f2b', { side: T.DoubleSide, fog: false, depthTest: false, transparent: true });
  voidM.opacity = 1; const shp = new T.Shape(SHAPE.map(([u, v]) => new T.Vector2(u, v)));
  const voidMesh = mesh(T, new T.ShapeGeometry(shp), voidM, null, outline); voidMesh.renderOrder = 5; segs.forEach((m) => { m.renderOrder = 6; });
  const M = new T.Object3D(), M2 = new T.Matrix4(), q = new T.Quaternion(), axis = new T.Vector3();
  function set(p = {}) {
    const t = p.t ?? 0, still = p.still ?? 0, spin = p.spin ?? 0, glow = p.glow ?? 1;
    rimM.color.set('#FF5C7A').lerp(new T.Color('#FFF0F2'), clamp((glow - 1) * 1.4)).multiplyScalar(clamp(glow, 0.15, 1));
    fill.emissive.set('#241030').multiplyScalar(glow);
    // whole body: the resting tilt, a cock towards something (dir = azimuth, 0 = +Z), and a near-edge dip
    body.quaternion.identity();
    const tilt = p.tilt ?? 0.21; body.rotateX(tilt + (p.dip ?? 0));
    if (p.cock?.amount) { const d = p.cock.dir ?? 0; axis.set(Math.cos(d), 0, -Math.sin(d)); q.setFromAxisAngle(axis, p.cock.amount); body.quaternion.premultiply(q); }
    const gap = p.gap ?? { angle: 0, open: 0 }, op = gap.open ?? 0, ga = gap.angle ?? 0, gs = gap.size ?? o.gapSize ?? 1.0, RC = 1.72;
    const ex = [Math.sin(ga), Math.cos(ga)], up = gap.upright;   // where on the ring
    const su = up ? [1, 0] : [Math.cos(ga), -Math.sin(ga)], sv = up ? [0, -1] : [-ex[0], -ex[1]];   // silhouette axes in xz
    const C0 = [ex[0] * RC, ex[1] * RC];
    const crown = p.crown ?? 0, droop = p.droop ?? 0, lift = p.lift ?? 0, hop = p.hop ?? 0;
    for (const it of items) {
      const th = it.th + spin, jig = (1 - still) * 0.028;
      let r = it.r + jig * Math.sin(t * 3.1 + it.ph), y = it.y + jig * Math.sin(t * 4.3 + it.ph * 2);
      const fold = crown * 1.4 - droop + lift, dr = r - 1.25;   // the band hinges at its inner edge
      const spike = crown * Math.pow(Math.abs(Math.cos(it.th * 5)), 5) * clamp(dr / 0.6);   // ten points
      y += Math.sin(fold) * dr * (crown ? 1.5 : 1) + spike * 0.7; r = 1.25 + Math.cos(fold) * dr + spike * 0.75;
      let x = r * Math.sin(th), z = r * Math.cos(th);
      if (hop > 0 && hop < 1) { const d = ((th / (Math.PI * 2) - hop) % 1 + 1.5) % 1 - 0.5; y += 0.55 * Math.exp(-(d * d) / 0.006); }
      let sc = it.s;
      if (op > 0) {
        const u = ((x - C0[0]) * su[0] + (z - C0[1]) * su[1]) / gs, vv = ((x - C0[0]) * sv[0] + (z - C0[1]) * sv[1]) / gs;
        const hit = (x * ex[0] + z * ex[1]) > 0 ? inShape(u, vv, SHAPE, 0.12) : null;
        if (hit) { const cu = u, cv = vv - 0.05, l = Math.hypot(cu, cv) || 1, push = (0.14 - hit.d) * op * gs;
          const du = cu / l * push, dv = cv / l * push; x += su[0] * du + sv[0] * dv; z += su[1] * du + sv[1] * dv; y -= 0.05 * op; if (hit.d < 0) sc *= 1 - 0.75 * op; }
      }
      M.position.set(x, y, z); M.rotation.set(it.rot[0] + (1 - still) * 0.12 * Math.sin(t * 2 + it.ph), it.rot[1] + spin, it.rot[2]); M.scale.setScalar(sc); M.updateMatrix();
      sets[it.k].a.setMatrixAt(it.i, M.matrix); M.scale.setScalar(sc * 1.2); M.updateMatrix(); sets[it.k].r.setMatrixAt(it.i, M.matrix);
    }
    for (const s of sets) { s.a.instanceMatrix.needsUpdate = true; s.r.instanceMatrix.needsUpdate = true; }
    outline.visible = op > 0.02;
    if (outline.visible) {
      const P = ([u, v]) => { const k = gs * (0.35 + 0.65 * op); return [C0[0] + su[0] * u * k + sv[0] * v * k, 0.2, C0[1] + su[1] * u * k + sv[1] * v * k]; };
      SHAPE.forEach((pt, i) => { const a = P(pt), b = P(SHAPE[(i + 1) % SHAPE.length]), m = segs[i], dx = b[0] - a[0], dz = b[2] - a[2];
        m.position.set((a[0] + b[0]) / 2, 0.2, (a[2] + b[2]) / 2); m.rotation.y = -Math.atan2(dz, dx); m.scale.set(Math.hypot(dx, dz) + 0.05, 0.05, 0.065 * gs); });
      // flat void under the outline, mapped into the ring plane
      const k = gs * (0.35 + 0.65 * op);
      voidMesh.matrixAutoUpdate = false;
      voidMesh.matrix.set(su[0] * k, sv[0] * k, 0, C0[0],  0, 0, 1, 0.16,  su[1] * k, sv[1] * k, 0, C0[1],  0, 0, 0, 1);
      voidMesh.matrixWorldNeedsUpdate = true;
    }
  }
  set({}); return { group, set };
}

// close bed of loved things
export function buildBed(T) {
  const group = new T.Group();
  const fill = flat(T, '#43244f', { emissive: '#1c0b26' }), rimM = basic(T, '#FF5C7A', { side: T.BackSide });
  const B = (w, h, d) => new T.BoxGeometry(w, h, d), S = (r) => new T.SphereGeometry(r, 9, 7), C = (a, b, h, n = 10) => new T.CylinderGeometry(a, b, h, n);
  const part = (g, geo, p, r) => { for (const [m, k] of [[fill, 1], [rimM, 1.12]]) { const o = mesh(T, geo, m, p, g); if (r) o.rotation.set(...r); o.scale.setScalar(k); } };
  const kinds = [
    (g) => { part(g, S(0.2), [0, 0.2, 0]); part(g, S(0.14), [0, 0.48, 0]); part(g, S(0.06), [-0.12, 0.6, 0]); part(g, S(0.06), [0.12, 0.6, 0]); },               // bear
    (g) => { part(g, C(0.24, 0.24, 0.1, 16), [0, 0.25, 0], [1.2, 0, 0]); part(g, B(0.03, 0.02, 0.16), [0, 0.32, 0.06]); },                                      // clock
    (g) => { part(g, C(0.24, 0.12, 0.18, 4), [0, 0.1, 0], [0, 0.78, 0]); part(g, C(0.015, 0.015, 0.55), [0, 0.4, 0]); part(g, new T.ConeGeometry(0.16, 0.32, 3), [0.08, 0.45, 0]); }, // boat
    (g) => { part(g, C(0.03, 0.05, 0.4), [0, 0.2, 0]); part(g, C(0.1, 0.2, 0.2), [0, 0.48, 0]); },                                                              // lamp
    (g) => { part(g, B(0.34, 0.05, 0.32), [0, 0.25, 0]); part(g, B(0.34, 0.34, 0.05), [0, 0.45, -0.14]); for (const x of [-0.14, 0.14]) for (const z of [-0.12, 0.12]) part(g, B(0.04, 0.25, 0.04), [x, 0.12, z]); }, // chair
    (g) => { part(g, C(0.14, 0.09, 0.18), [0, 0.12, 0]); part(g, new T.TorusGeometry(0.07, 0.022, 6, 12), [0.17, 0.12, 0]); },                                   // cup
    (g) => { for (const x of [-0.12, 0.12]) part(g, B(0.035, 0.75, 0.035), [x, 0.3, 0], [0.5, 0, 0]); for (let i = 0; i < 4; i++) part(g, B(0.24, 0.03, 0.03), [0, 0.1 + i * 0.14, -0.1 + i * 0.075]); }, // ladder
    (g) => { part(g, B(0.17, 0.32, 0.18), [0, 0.22, 0]); part(g, B(0.19, 0.13, 0.34), [0, 0.07, 0.08]); },                                                       // boot
  ];
  const items = [];
  for (let iz = 0; iz < 17; iz++) for (let ix = 0; ix < 13; ix++) {
    const n = iz * 13 + ix, x = (ix - 6) * 0.47 + (hash(n) - 0.5) * 0.25, z = (iz - 8) * 0.47 + (hash(n + 50) - 0.5) * 0.25;
    const g = new T.Group(); kinds[Math.floor(hash(n + 9) * kinds.length)](g); group.add(g);
    items.push({ g, x, z, y: -0.25 + 0.16 * hash(n + 2), ry: (hash(n + 4) - 0.5) * 2.2, rz: (hash(n + 5) - 0.5) * 0.5, s: 0.85 + 0.5 * hash(n + 6), ph: hash(n + 7) * 6.28 });
  }
  function set(p = {}) {
    const t = p.t ?? 0, glow = p.glow ?? 1, open = p.part ?? 0, hop = p.hop ?? 0, c = p.clear ?? [0, 0], R = p.radius ?? 0.85, lean = p.leanIn ?? 0;
    rimM.color.set('#FF5C7A').lerp(new T.Color('#FFF0F2'), clamp((glow - 1) * 1.2)).multiplyScalar(clamp(glow, 0.15, 1));
    for (const it of items) {
      let x = it.x, z = it.z; const dx = x - c[0], dz = z - c[1], d = Math.hypot(dx, dz) || 0.01;
      if (d < R && open > 0) { const push = (R - d) * open; x += dx / d * push; z += dz / d * push; }
      const a = Math.atan2(x, z) / 6.283 + 0.5, dd = ((a - hop) % 1 + 1.5) % 1 - 0.5;
      const jump = hop > 0 && hop < 1 ? 0.3 * Math.exp(-(dd * dd) / 0.006) : 0;
      it.g.position.set(x, it.y + jump + 0.012 * Math.sin(t * 2.6 + it.ph), z);
      it.g.rotation.set(0, it.ry, it.rz);
      if (lean && d < 2.2) { it.g.rotation.set(0, Math.atan2(-dx, -dz), 0); it.g.rotateX(0.55 * lean); }
      it.g.scale.setScalar(it.s);
    }
  }
  set({}); return { group, set };
}

// The hole, stand-in for the light-bent one (hole.js): true-black shadow (radius 1), a wide thin disk to 3.6, the far side
// lifted into an arch over it and a thinner one under, a thin ring hugging it. Same pose fields as the ring stand-in.
export function buildGoldHole(T) {
  const group = new T.Group(), body = new T.Group(); group.add(body);
  const basicV = (x = {}) => new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, fog: false, ...x });
  mesh(T, new T.SphereGeometry(1, 48, 32), basic(T, '#000000', { fog: false }), null, group);
  const STOPS = [[0, [1.0, 0.95, 0.82], 1], [0.14, [1.0, 0.78, 0.3], 1], [0.4, [0.85, 0.42, 0.06], 0.95], [0.7, [0.45, 0.12, 0.02], 0.75], [1, [0.2, 0.03, 0.02], 0]];
  const ramp = (u) => { let i = 1; while (i < STOPS.length - 1 && STOPS[i][0] < u) i++; const [a, ca, aa] = STOPS[i - 1], [b, cb, ab] = STOPS[i], k = clamp((u - a) / (b - a)); return [ca[0] + (cb[0] - ca[0]) * k, ca[1] + (cb[1] - ca[1]) * k, ca[2] + (cb[2] - ca[2]) * k, aa + (ab - aa) * k]; };
  function band(NR, NA, a0, a1, parent) {
    const g = new T.BufferGeometry(), pos = new Float32Array((NR + 1) * (NA + 1) * 3), col = new Float32Array((NR + 1) * (NA + 1) * 4), idx = [];
    for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const p = j * (NA + 1) + i, q = p + NA + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(col, 4)); g.setIndex(idx);
    const m = mesh(T, g, basicV(), null, parent); m.frustumCulled = false;
    return (fn) => { for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) { const n = j * (NA + 1) + i; const [p, c] = fn(j / NR, a0 + (a1 - a0) * i / NA, j, i % NA); pos.set(p, n * 3); col.set(c, n * 4); } g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; };
  }
  const disk = band(34, 144, 0, Math.PI * 2, body);
  const face = new T.Group(); group.add(face);
  const over = band(14, 72, 0, Math.PI, face), under = band(8, 72, Math.PI, Math.PI * 2, face), photon = band(1, 96, 0, Math.PI * 2, face);
  const outline = new T.Group(); body.add(outline);
  const edgeM = basic(T, '#fff6dc', { fog: false, depthTest: false, transparent: true }), inkM = basic(T, '#140a02', { side: T.DoubleSide, fog: false, depthTest: false, transparent: true });
  const segs = SHAPE.map(() => mesh(T, new T.BoxGeometry(1, 1, 1), edgeM, null, outline)), lines = DETAIL.map(() => mesh(T, new T.BoxGeometry(1, 1, 1), edgeM, null, outline));
  const fillM = mesh(T, new T.ShapeGeometry(new T.Shape(SHAPE.map(([u, v]) => new T.Vector2(u, v)))), inkM, null, outline); fillM.renderOrder = 5; fillM.matrixAutoUpdate = false;
  [...segs, ...lines].forEach((m) => { m.renderOrder = 6; });
  let glowNow = 1;
  const axis = new T.Vector3(), q = new T.Quaternion();
  function set(p = {}) {
    const t = p.t ?? 0, glow = p.glow ?? 1, spin = (p.spin ?? 0) + (1 - (p.still ?? 0)) * 0; glowNow = glow;
    body.quaternion.identity(); body.rotateX((p.tilt ?? 0.21) + (p.dip ?? 0));
    if (p.cock?.amount) { const d = p.cock.dir ?? 0; axis.set(Math.cos(d), 0, -Math.sin(d)); q.setFromAxisAngle(axis, p.cock.amount); body.quaternion.premultiply(q); }
    const crown = p.crown ?? 0, droop = p.droop ?? 0, lift = p.lift ?? 0, hop = p.hop ?? 0, hot = clamp(glow - 1);
    disk((u, a, j) => {
      const r = 1.42 + 2.2 * u + (crown * 0.8 * Math.pow(Math.abs(Math.cos(a * 5)), 6) * u);
      const y = Math.sin(crown * 1.4 - droop + lift) * (r - 1.42) * (crown ? 1.2 : 1);
      const c = ramp(u);
      const th = a - spin * (3.2 / Math.pow(r, 1.5));
      const fil = 0.72 + 0.42 * Math.sin(j * 2.4 + 2.2 * Math.sin(th * 3 + j * 0.7)) * Math.sin(th * 2 + j * 1.3) + 0.14 * Math.sin(th * 7 - j);
      let k = glow * fil * (1 + 0.45 * Math.sin(a));                    // the approaching side is brighter
      if (hop > 0 && hop < 1) { const d = ((a / (Math.PI * 2) - hop) % 1 + 1.5) % 1 - 0.5; k *= 1 + 1.5 * Math.exp(-(d * d) / 0.004); }
      return [[r * Math.sin(a), y, r * Math.cos(a)], [clamp(c[0] * k + hot * 0.25), clamp(c[1] * k + hot * 0.22), clamp(c[2] * k + hot * 0.18), c[3]]];
    });
    const arc = (r0, r1, k0) => (u, a, j) => { const r = r0 + (r1 - r0) * u, c = ramp(0.06 + 0.86 * u), side = Math.pow(Math.abs(Math.cos(a)), 2), rr = r + (r - r0) * side * 0.5;
      const fil = 0.75 + 0.35 * Math.sin(j * 2.7 + 1.7 * Math.sin((a - spin) * 3 + j));
      return [[rr * Math.cos(a), rr * Math.sin(a), 0], [clamp(c[0] * fil * glow * k0), clamp(c[1] * fil * glow * k0), clamp(c[2] * fil * glow * k0), c[3]]]; };
    over(arc(1.09, 1.95 + 0.35 * hot, 1)); under(arc(1.07, 1.42, 0.8));
    photon((u, a) => [[(1.015 + 0.028 * u) * Math.cos(a), (1.015 + 0.028 * u) * Math.sin(a), 0], [clamp(glow), clamp(0.85 * glow), clamp(0.5 * glow), 1]]);
    // the gap in the near sheet, in the shape of the small suit
    const gap = p.gap ?? {}, op = gap.open ?? 0; outline.visible = op > 0.02;
    if (outline.visible) {
      const ga = gap.angle ?? 0, gs = (gap.size ?? 1.5) * (0.4 + 0.6 * op), RC = 2.5, C0 = [Math.sin(ga) * RC, Math.cos(ga) * RC];
      const su = gap.upright ? [1, 0] : [Math.cos(ga), -Math.sin(ga)], sv = gap.upright ? [0, -1] : [-Math.sin(ga), -Math.cos(ga)];
      const P = ([u, v]) => [C0[0] + (su[0] * u + sv[0] * v) * gs, C0[1] + (su[1] * u + sv[1] * v) * gs];
      const bar = (m, a, b, w) => { const A = P(a), B = P(b), dx = B[0] - A[0], dz = B[1] - A[1]; m.position.set((A[0] + B[0]) / 2, 0.06, (A[1] + B[1]) / 2); m.rotation.y = -Math.atan2(dz, dx); m.scale.set(Math.hypot(dx, dz) + w * 0.7, 0.03, w); };
      SHAPE.forEach((pt, i) => bar(segs[i], pt, SHAPE[(i + 1) % SHAPE.length], 0.05 * gs));
      DETAIL.forEach(([a, b], i) => bar(lines[i], a, b, 0.028 * gs));
      fillM.matrix.set(su[0] * gs, sv[0] * gs, 0, C0[0], 0, 0, 1, 0.04, su[1] * gs, sv[1] * gs, 0, C0[1], 0, 0, 0, 1); fillM.matrixWorldNeedsUpdate = true;
    }
  }
  const wp = new T.Vector3(), up = new T.Vector3();
  // face the arch to the camera; seen from above there is no arch, only the disk
  function view(cam) {
    group.getWorldPosition(wp); face.lookAt(cam); up.set(0, 1, 0).applyQuaternion(body.quaternion);
    const el = Math.abs(Math.asin(clamp(up.dot(wp.sub(cam).normalize().negate()), -1, 1)));
    const k = 1 - clamp((el - 0.55) / 0.6); face.children.slice(0, 2).forEach((m) => { m.visible = k > 0.02; m.material.opacity = k; });
  }
  set({});
  return { group, set, view };
}
