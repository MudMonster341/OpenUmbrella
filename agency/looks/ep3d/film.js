// Scene assembly. buildStage(THREE, parts, data) -> { scene, camera, apply(state) }.
// `parts` supplies the builders of CONTRACT.md (stand-ins now, the real models later). `state` comes from the private shot table.
// Camera: { pos, look, mm (lens on a 36 mm tall gate), roll }. A thing is shown only when the state names it.
import { clamp, hash, lerp } from './motion.js';

export function buildStage(T, parts, data = {}) {
  const scene = new T.Scene(); scene.background = new T.Color('#10132a');
  const camera = new T.PerspectiveCamera(40, 9 / 16, 0.05, 600);
  const flat = (c, x = {}) => new T.MeshStandardMaterial({ color: c, roughness: 0.8, flatShading: true, ...x });
  const basic = (c, x = {}) => new T.MeshBasicMaterial({ color: c, ...x });
  const mesh = (g, m, p, parent = scene) => { const o = new T.Mesh(g, m); if (p) o.position.set(...p); parent.add(o); return o; };
  const box = (w, h, d, m, p, parent) => mesh(new T.BoxGeometry(w, h, d), m, p, parent);
  const cyl = (a, b, h, m, p, parent, n = 12) => mesh(new T.CylinderGeometry(a, b, h, n), m, p, parent);
  const group = (parent = scene, p) => { const g = new T.Group(); if (p) g.position.set(...p); parent.add(g); return g; };

  const hemi = new T.HemisphereLight('#7f97d8', '#241a30', 1.0); scene.add(hemi);
  const key = new T.DirectionalLight('#ffd9ae', 2.0); key.position.set(-2.5, 3, 4); scene.add(key);
  const rose = new T.DirectionalLight('#ff5c7a', 0.5); rose.position.set(0.5, -5, 1.5); scene.add(rose);

  // --- tug: an open bone scoop, harpoon at the back, a seat with a belt ---------------------------------------
  const tug = group(); const bone = flat('#D9D4C7', { side: T.DoubleSide }), boneD = flat('#a9a496'), dark = flat('#34343C'), pew = flat('#8C9299');
  box(2.7, 0.1, 1.55, boneD, [0, -0.06, 0], tug);
  { const h = new T.CylinderGeometry(0.775, 0.775, 2.7, 18, 1, false, 0, Math.PI); h.rotateZ(-Math.PI / 2); h.scale(1, 0.85, 1); var hull = mesh(h, bone, [0, -0.1, 0], tug); }
  box(2.7, 0.3, 0.12, bone, [0, 0.12, 0.76], tug); box(2.76, 0.05, 0.18, pew, [0, 0.29, 0.76], tug);
  box(2.7, 0.62, 0.12, bone, [0, 0.27, -0.76], tug);
  for (const s of [-1, 1]) { box(0.12, 0.3, 1.55, bone, [s * 1.38, 0.12, 0], tug); box(0.18, 0.05, 1.6, pew, [s * 1.38, 0.29, 0], tug); }
  const post = group(tug, [1.05, 0.55, -0.7]); cyl(0.07, 0.09, 0.55, dark, [0, 0, 0], post); const gun = cyl(0.09, 0.12, 0.45, pew, [0, 0.32, 0], post); gun.rotation.x = 1.1;
  const lever = group(tug, [-1.0, 0.0, 0.5]); cyl(0.028, 0.028, 0.45, pew, [0, 0.23, 0], lever); mesh(new T.SphereGeometry(0.07, 8, 6), flat('#B8402F'), [0, 0.47, 0], lever);
  const seat = group(tug, [0.56, 0, 0]); box(0.56, 0.46, 0.46, dark, [0, 0.23, -0.06], seat); box(0.56, 0.62, 0.09, dark, [0, 0.7, -0.33], seat);
  box(0.62, 0.04, 0.5, flat('#50404a'), [0, 0.46, -0.06], seat);
  const strapM = flat('#7a5a3c');
  const straps = [-1, 1].map((s) => { const p = group(seat, [s * 0.36, 0.64, -0.1]); box(0.05, 0.07, 0.42, strapM, [0, 0, 0.16], p); const f = box(0.36, 0.07, 0.035, strapM, [-s * 0.18, 0, 0.37], p); return { s, p, f }; });
  const buckle = group(seat, [0, 0.64, 0.29]); const bk = flat('#e8c567', { roughness: 0.35, emissive: '#5a4314' });
  const clasp = [-1, 1].map((s) => box(0.1, 0.13, 0.05, bk, [s * 0.05, 0, 0], buckle));

  // --- house and town ------------------------------------------------------------------------------------------
  const HOUSE_COL = [['#c9b79a', '#8e4a3c'], ['#9aa9b8', '#40506e'], ['#b8a0b0', '#5d3a56'], ['#a7b59a', '#46593f'], ['#d0c2a8', '#6b4a35'], ['#93a6a4', '#2f5654']];
  const lamp = basic('#FFE9DC');
  function makeHouse(k, big) {
    const g = new T.Group(), wall = flat(HOUSE_COL[k][0]), roof = flat(HOUSE_COL[k][1]);
    box(2.1, 1.7, 1.5, wall, [0, 0, 0], g);
    const r = mesh(new T.ConeGeometry(1.7, 0.95, 4), roof, [0, 1.32, 0], g); r.rotation.y = Math.PI / 4; r.scale.z = 0.75;
    box(0.25, 0.55, 0.25, roof, [0.55, 1.4, 0], g);
    if (big) {
      mesh(new T.PlaneGeometry(1.2, 1.0), lamp, [0, 0, 0.756], g);
      const fr = flat('#4a3428');
      for (const y of [-0.55, 0.55]) box(1.42, 0.11, 0.14, fr, [0, y, 0.8], g);
      for (const x of [-0.65, 0.65]) box(0.11, 1.2, 0.14, fr, [x, 0, 0.8], g);
    } else for (const x of [-0.48, 0.48]) mesh(new T.PlaneGeometry(0.42, 0.5), lamp, [x, 0.05, 0.756], g);
    return g;
  }
  const house = group(); house.add(makeHouse(0, true));
  const linkG = new T.TorusGeometry(0.13, 0.038, 5, 10), linkM = flat('#8a8f98');
  const links = new T.InstancedMesh(linkG, linkM, 900); links.frustumCulled = false; scene.add(links);
  const towns = Array.from({ length: 18 }, (_, i) => { const g = group(); g.add(makeHouse(1 + (i % 5), false)); return g; });
  // x, y, z, scale
  const LAYOUT = [[-5.5, 1.6, -7, 0.9], [4.6, -0.6, -8, 1], [-2.6, 4.6, -11, 1], [7.5, 5, -14, 1.1], [-8, -5, -12, 1], [3, 7.5, -18, 1.2],
    [-11, 6, -20, 1.2], [10, -7, -17, 1.1], [-4, -12, -22, 1.2], [1.5, 2.2, -26, 1.3], [13, 1, -24, 1.2], [-14, -1, -26, 1.3],
    [6.5, -14, -26, 1.2], [-6.5, 11, -28, 1.3], [-6, -3, -5.5, 0.6], [6.2, 3.2, -5, 0.6], [-7, -16, -9, 0.9], [8, 14, -10, 1]];

  // the real town (sets.js): one instance; its own sky is off because the ray pass paints the sky
  const town = parts.sets?.buildTown ? parts.sets.buildTown(T, { count: 300, clear: 18, sky: false, cameras: [[0, 2, 7]], focus: [0, -4, -34] }) : null;
  if (town) scene.add(town.group);

  // --- cake, safe, banner, line -----------------------------------------------------------------------------------
  const cake = group(); const cakeIn = group(cake);
  cyl(0.24, 0.24, 0.025, pew, [0, -0.085, 0], cakeIn, 18); cyl(0.19, 0.19, 0.13, flat('#f3d9c8'), [0, -0.005, 0], cakeIn, 16);
  cyl(0.195, 0.195, 0.035, flat('#fff6ee'), [0, 0.07, 0], cakeIn, 16);
  for (let i = 0; i < 9; i++) mesh(new T.SphereGeometry(0.028, 6, 5), flat('#fff6ee'), [0.19 * Math.cos(i * 0.7), 0.055, 0.19 * Math.sin(i * 0.7)], cakeIn);
  cyl(0.022, 0.022, 0.13, flat('#FFA51F'), [0, 0.15, 0], cakeIn, 8);
  const flame = group(cakeIn, [0, 0.245, 0]); { const f = mesh(new T.SphereGeometry(0.035, 8, 8), basic('#FFA51F'), [0, 0.02, 0], flame); f.scale.set(1, 1.8, 1); mesh(new T.SphereGeometry(0.018, 6, 6), basic('#fff3c4'), [0, 0.01, 0.028], flame);
    mesh(new T.SphereGeometry(0.11, 10, 8), basic('#FFA51F', { transparent: true, opacity: 0.16, depthWrite: false }), [0, 0.02, 0], flame); }
  const candleLight = new T.PointLight('#ffb050', 0, 3, 1.6); scene.add(candleLight);
  const lamp2 = new T.PointLight('#ffb266', 0, 4, 1.6); scene.add(lamp2);      // a warm key a shot can place
  let bulbs = null, ice = null;                                                // the cab's string bulbs, the lead's icing mesh
  const safe = group(); box(0.48, 0.48, 0.44, flat('#6d8794'), [0, 0, 0], safe); box(0.38, 0.38, 0.03, flat('#a9c0ca'), [0, 0, 0.23], safe);
  { const brass = flat('#d0a84a', { roughness: 0.4 }); const d = cyl(0.085, 0.085, 0.05, brass, [-0.06, 0.02, 0.26], safe); d.rotation.x = Math.PI / 2; box(0.03, 0.17, 0.04, brass, [0.11, 0, 0.26], safe); }

  const banner = group(); let bannerMesh = null;
  if (data.banner) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 330; const g = c.getContext('2d');
    g.fillStyle = '#efe6d2'; g.fillRect(0, 0, 1024, 330); g.strokeStyle = '#B8402F'; g.lineWidth = 16; g.strokeRect(12, 12, 1000, 306);
    g.fillStyle = '#1d1a24'; g.textAlign = 'center'; g.textBaseline = 'middle';
    data.banner.forEach((s, i) => { let px = 106; do { g.font = `bold ${px}px Arial`; px -= 2; } while (g.measureText(s).width > 660); g.fillText(s, 512, 100 + i * 135); });
    const face = (x, body, glass, eye, half) => { g.fillStyle = body; g.beginPath(); g.roundRect(x - 66, 100, 132, 108, 40); g.fill(); g.fillStyle = glass; g.fillRect(x - 66, 128, 132, 54);
      g.fillStyle = eye; for (const dx of [-28, 28]) { g.beginPath(); g.arc(x + dx, 154, 17, 0, half ? Math.PI : Math.PI * 2); g.fill(); } };
    face(94, '#B8402F', '#12463F', '#F3F0E6', true); face(930, '#8FC7E8', '#0C1A20', '#FFA51F', false);
    const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4;
    bannerMesh = mesh(new T.PlaneGeometry(1.86, 0.6), basic('#ffffff', { map: tx, side: T.DoubleSide }), [0, 0, 0], banner);
    for (const s of [-1, 1]) cyl(0.008, 0.008, 1.4, dark, [s * 0.88, 0.95, -0.01], banner, 5);
  }

  // the one link that gives way: large, at the roof, drawn out until it parts
  const bigM = flat('#aab0ba', { emissive: '#000000' }), biglink = group();
  const halves = [1, -1].map((s) => { const h = mesh(new T.TorusGeometry(0.24, 0.075, 8, 16, Math.PI), bigM, [0, 0, 0], biglink); if (s < 0) h.rotation.z = Math.PI; const bars = [-1, 1].map((x) => mesh(new T.CylinderGeometry(0.075, 0.075, 1, 8), bigM, [x * 0.24, 0, 0], biglink)); return { h, bars, s }; });
  const lineM = flat('#e7e2d4', { emissive: '#554f40' }); const line = mesh(new T.BufferGeometry(), lineM); line.frustumCulled = false;
  const hook = group(); { const h = mesh(new T.ConeGeometry(0.13, 0.36, 8), pew, [0, 0, 0], hook); h.geometry.rotateX(Math.PI / 2); for (const s of [-1, 1]) { const b = box(0.04, 0.04, 0.2, pew, [s * 0.11, 0, -0.04], hook); b.rotation.y = s * 0.6; } }

  // --- the real sets, when given: they take the stand-ins' places inside the same groups ------------------------
  const R = parts.sets;
  let cab = null, realHouse = null, props = null;
  if (R) {
    cab = R.buildCab(T); for (const c of tug.children) c.visible = false; tug.add(cab.group);
    realHouse = R.buildHouse(T, { variant: 0, chain: false }); house.clear(); house.add(realHouse.group);
    props = R.buildProps(T, { banner: data.banner });
    for (const [holderG, p] of [[safe, props.safe], [cakeIn, props.cake], [banner, props.banner]]) { for (const c of holderG.children) c.visible = false; holderG.add(p.group); p.group.position.set(0, 0, 0); }
  }

  // --- large lost things for close views of the bed (bear, clock, boat ... from props.js) ------------------------
  const thingM = flat('#f0b9a6', { flatShading: false, roughness: 0.5, emissive: '#6a2a2a', side: T.DoubleSide });
  const things = parts.things ? Array.from({ length: 6 }, () => mesh(new T.BufferGeometry(), thingM)) : [];

  // --- actors -------------------------------------------------------------------------------------------------
  const lead = parts.buildLead(T), suit = parts.buildSuit(T), kid = parts.buildKid(T), bed = parts.buildBed(T);
  // The black hole is made here and nowhere else: swap the builder (hole.js) through parts.buildHole.
  // It must give { group, set(pose) } with a ball of radius 1 at the origin; the shot table scales and places it.
  const hole = parts.buildHole(T);
  const holder = (p) => { const g = group(); g.add(p.group); return g; };
  const H = { lead: holder(lead), suit: holder(suit), kid: holder(kid), hole: holder(hole), bed: holder(bed) };

  // --- particles ------------------------------------------------------------------------------------------------
  const pool = (geo, n) => { const m = new T.InstancedMesh(geo, basic('#ffffff'), n); m.frustumCulled = false; for (let i = 0; i < n; i++) m.setColorAt(i, new T.Color()); scene.add(m); return { m, n: 0, max: n }; };
  const bits = pool(new T.TetrahedronGeometry(1), 700), balls = pool(new T.SphereGeometry(1, 7, 5), 200);
  const D = new T.Object3D(), C = new T.Color();
  const put = (P, x, y, z, s, col, rot = 0) => { if (P.n >= P.max || s <= 0.0005) return; D.position.set(x, y, z); D.scale.setScalar(s); D.rotation.set(rot, rot * 1.7, rot * 0.6); D.updateMatrix(); P.m.setMatrixAt(P.n, D.matrix); P.m.setColorAt(P.n, C.set(col)); P.n++; };
  const glows = Array.from({ length: 4 }, () => mesh(new T.SphereGeometry(1, 20, 14), basic('#ffffff', { transparent: true, depthWrite: false, fog: false })));
  const tipV = new T.Vector3();
  function effect(f) {
    const P = f.ball ? balls : bits, n = f.n ?? 40, size = f.size ?? 0.04, col = f.color ?? '#ffffff', seed = f.seed ?? 1;
    const h = (i, k) => hash(i * 13.7 + k * 3.1 + seed * 71.3);
    if (f.kind === 'burst') {          // one shot: from pos, flies out and falls
      const a = f.age; if (a < 0 || a > (f.life ?? 1.2)) return;
      for (let i = 0; i < n; i++) { const v = (f.speed ?? 2) * (0.4 + h(i, 1)), th = h(i, 2) * 6.283, u = h(i, 3) * 2 - 0.6, d = f.dir ?? [0, 0, 0];
        put(P, f.pos[0] + (Math.cos(th) * v + d[0]) * a, f.pos[1] + (u * v + d[1]) * a - 0.5 * (f.grav ?? 5) * a * a, f.pos[2] + (Math.sin(th) * v * 0.6 + d[2]) * a, size * (1 - a / (f.life ?? 1.2)) * (0.6 + h(i, 4)), col, a * 9 * h(i, 5) + i); }
    } else if (f.kind === 'stream') {  // continuous from a to b
      for (let i = 0; i < n; i++) { const u = ((f.t * (f.rate ?? 1) * (0.7 + 0.6 * h(i, 1)) + h(i, 2)) % 1 + 1) % 1, w = (f.spread ?? 0.4) * (f.pinch ? 1 - u : 1);
        put(P, lerp(f.from[0], f.to[0], u) + (h(i, 3) - 0.5) * w, lerp(f.from[1], f.to[1], u) + (h(i, 4) - 0.5) * w, lerp(f.from[2], f.to[2], u) + (h(i, 5) - 0.5) * w, size * (f.amount ?? 1) * Math.sin(Math.PI * clamp(u * 0.9 + 0.05)), col, i + f.t * 3); }
    } else if (f.kind === 'field') {   // motes filling a box, drifting at `vel`; give the same t to hang them still
      for (let i = 0; i < n; i++) { const at = [0, 1, 2].map((k) => { const s = f.box[k], x = h(i, k + 1) * s + (f.vel?.[k] ?? 0) * f.t * (0.6 + h(i, 7)); return f.pos[k] - s / 2 + ((x % s) + s) % s; });
        put(P, at[0], at[1], at[2], size * (0.5 + h(i, 8)) * (f.amount ?? 1), col, i + f.t * (f.spin ?? 0.5)); }
    }
  }
  function puffs(list) {
    for (const f of list ?? []) {
      const who = f.who === 'suit' ? suit : lead, a = f.age; if (a < 0 || a > 0.9) continue;
      const tip = who.marks?.spoutTip ?? who.group.getObjectByName('spoutTip'); if (!tip) continue;
      tip.getWorldPosition(tipV); const dir = f.dir ?? [1, 0.6, 0.2];
      const own = f.who !== 'suit', d = own ? [-0.18, 0.78, 0.45] : dir;
      for (let i = 0; i < 4; i++) { const u = a - i * 0.07; if (u < 0) continue; const k = 1 - Math.exp(-u * 3.5);
        put(balls, tipV.x + d[0] * 0.42 * k, tipV.y + d[1] * 0.42 * k + u * 0.12, tipV.z + d[2] * 0.42 * k, (0.03 + 0.04 * k) * (1 - clamp((u - 0.45) / 0.4)) * (f.size ?? 1), '#eef2f6'); }
    }
  }

  const V = (a) => new T.Vector3(...a);
  // "nobody inside": the suit's glass turns clear enough to show a bare, lit back wall
  let shell = null;
  function hollow(k) {
    // cast.js shows the inside itself (pose.inner); this is only for builders that do not
    let own = false; suit.group.traverse((o) => { if (o.material?.userData?.uni?.uHollow) own = true; }); if (own) return;
    if (!shell) {
      const head = suit.marks?.head; if (!head) return;
      const glass = []; suit.group.traverse((o) => { if (o.material?.userData?.uni?.uEye) glass.push(o.material); });
      const wall = new T.Mesh(new T.CylinderGeometry(0.19, 0.19, 0.19, 32, 1, true, Math.PI * 0.45, Math.PI * 1.1), new T.MeshBasicMaterial({ color: '#c9a98a', side: T.BackSide }));
      wall.position.y = 0.188; wall.scale.z = 0.82; head.add(wall);
      const rib = new T.MeshBasicMaterial({ color: '#6d5548' });
      for (const x of [-0.075, 0, 0.075]) { const r = new T.Mesh(new T.BoxGeometry(0.012, 0.19, 0.006), rib); r.position.set(x, 0.188, -0.15 + Math.abs(x) * 0.12); head.add(r); wall.userData.ribs = [...(wall.userData.ribs ?? []), r]; }
      shell = { wall, glass };
    }
    for (const o of [shell.wall, ...shell.wall.userData.ribs]) o.visible = k > 0.01;
    for (const m of shell.glass) { const t = k > 0.01; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; } m.opacity = 1 - 0.62 * k; m.depthWrite = !t; }
  }
  function place(o, s, parent) {
    o.visible = !!s; if (!s) return false;
    const want = parent ?? scene; if (o.parent !== want) want.add(o);
    o.position.set(...(s.pos ?? [0, 0, 0])); o.rotation.set(...(s.rot ?? [0, 0, 0])); o.scale.setScalar(s.scale ?? 1); return true;
  }
  // the hat is always on unless the shot says otherwise
  const vecs = (p) => ({ ...p, hands: p?.hands?.map((h) => h && V(h)), hat: { on: true, ...p?.hat } });

  function apply(S) {
    scene.background.set(S.bg ?? '#10132a');
    const L = S.light ?? {};
    hemi.color.set(L.sky ?? '#7f97d8'); hemi.intensity = L.fill ?? 1.0; key.color.set(L.key ?? '#ffd9ae'); key.intensity = L.keyI ?? 2.0; key.position.set(...(L.keyPos ?? [-2.5, 3, 4]));
    lamp2.intensity = S.lamp?.i ?? 0; if (S.lamp) { lamp2.position.set(...S.lamp.pos); lamp2.color.set(S.lamp.color ?? '#ffb266'); }
    if (!bulbs && cab) { bulbs = []; cab.group.traverse((o) => { if (o.isMesh && o.geometry.parameters?.radius === 0.027) bulbs.push(o); }); if (S.bulb && !bulbs.length) console.error('no string bulbs found'); }
    rose.color.set(L.roseCol ?? '#ff5c7a'); rose.intensity = L.rose ?? 0.5;

    if (place(tug, S.tug)) {
      lever.rotation.x = S.tug.lever ?? -0.35; post.visible = true; hull.scale.y = S.tug.hull ?? 1;
      const open = S.tug.belt ?? 0; straps.forEach(({ s, p }) => { p.rotation.y = s * open * 1.9; p.rotation.z = -s * open * 0.7; p.position.y = 0.64 - open * 0.12; });
      buckle.position.y = 0.64 - open * 0.22; clasp.forEach((c, i) => { c.position.x = (i ? 1 : -1) * (0.05 + open * 0.16); });
      cab?.set({ belt: open, lever: S.tug.lever ?? -0.35, dash: S.tug.dash ?? 0, harpoon: !S.line, beacon: S.tug.beacon ?? 0 });
    }
    const parentOf = (s) => (s?.on === 'tug' ? tug : s?.on === 'house' ? house : undefined);
    place(house, S.house); realHouse?.set({ light: 1, glass: false });
    for (const [name, part] of [['lead', lead], ['suit', suit], ['kid', kid]]) if (place(H[name], S[name], parentOf(S[name]))) { const p = vecs(S[name].pose);
      // cast.js: eyes stop at the edge of the glass as this camera sees them; light shows through the empty suit
      if (name === 'lead') p.keep = Math.atan2(S.cam.pos[0] - S.lead.pos[0] - (S.tug?.pos?.[0] ?? 0), S.cam.pos[2] - S.lead.pos[2] - (S.tug?.pos?.[2] ?? 0)) - (p.yaw ?? 0);
      if (name === 'suit' && p.hollow !== undefined) p.inner = p.hollow ? { k: p.hollow, sway: -0.15 + 0.45 * Math.sin((S.t ?? 0) * 1.7) } : 0;   // cast.js owns the dim interior
      // acting.js idle layer: she breathes, and blinks when the shot is not already doing something with her eyes
      if (name === 'lead' && parts.acting) { const tt = S.t ?? 0, breath = Math.sin(2 * Math.PI * tt / parts.acting.BREATH + 0.9);
        p.squash = (p.squash ?? 1) * (1 + 0.010 * breath); p.lean = (p.lean ?? 0) + 0.006 * Math.sin(2 * Math.PI * tt / 6.3);
        const b = parts.acting.blinkAt(tt, 7); if (b > 0 && p.eyes) p.eyes = p.eyes.map((e) => (e.shut ? e : { ...e, lid: (e.lid ?? 1) + (1.92 - (e.lid ?? 1)) * b })); }
      part.set(p); if (name === 'suit') hollow(p.hollow ?? 0); }
    if (place(H.hole, S.hole)) hole.set(S.hole.pose);
    if (place(H.bed, S.bed)) bed.set(S.bed.pose);
    if (place(cake, S.cake, parentOf(S.cake))) { const sq = S.cake.squash ?? 1; cakeIn.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq)); const f = S.cake.flame ?? 1; flame.visible = f > 0.02; flame.scale.setScalar(Math.max(f, 0.001)); flame.rotation.z = S.cake.bend ?? 0; props?.cake.set({ flame: f, bend: S.cake.bend ?? 0 }); }
    bulbs?.forEach((b, i) => { b.visible = !(S.bulb && S.bulb.i === i && !S.bulb.on); });
    if (!ice) lead.group.traverse((o) => { if (o.isMesh && o.material?.customProgramCacheKey?.() === 'castIcing') ice = o; });
    if (ice) ice.position.y = S.lead?.iceUp ?? 0;
    scene.updateMatrixWorld(true);
    candleLight.intensity = cake.visible && flame.visible ? 1.3 * flame.scale.x : 0;
    if (cake.visible) flame.getWorldPosition(candleLight.position);
    place(safe, S.safe, parentOf(S.safe));
    if (place(banner, S.banner)) { const r = S.banner.rip ?? 0; props?.banner.set({ rip: r * 0.6 }); banner.position.x -= r * r * 2.6; banner.position.y += r * 1.3; banner.rotation.z += r * 1.5; banner.rotation.y += r * 1.2; }

    let nl = 0; const M = new T.Object3D(), up = new T.Vector3(1, 0, 0), dirV = new T.Vector3();
    const chain = (a, b, sag = 0, size = 1) => {
      const A = V(a), B = V(b), len = A.distanceTo(B), n = Math.min(120, Math.max(2, Math.round(len / (0.22 * size))));
      const at = (u) => new T.Vector3().lerpVectors(A, B, u).add(new T.Vector3(sag * Math.sin(Math.PI * u), 0, 0));
      for (let i = 0; i < n && nl < 900; i++) { const p = at((i + 0.5) / n); dirV.subVectors(at((i + 1) / n), at(i / n)).normalize();
        M.position.copy(p); M.quaternion.setFromUnitVectors(up, dirV); M.rotateX(i % 2 ? Math.PI / 2 : 0); M.scale.set(size * Math.max(1, len / n / (0.22 * size)), size, size); M.updateMatrix(); links.setMatrixAt(nl++, M.matrix); }
    };
    for (const c of S.chains ?? []) chain(c.from, c.to, c.sag, c.size);
    if (town) { town.group.visible = !!S.town;
      if (S.town) { town.group.position.set(...(S.town.pos ?? [0, 0, 0])); town.group.position.y += S.town.rise ?? 0;
        town.set({ t: S.town.t ?? S.t ?? 0, swing: Math.max(0.035, S.town.swing ?? 0), moon: S.town.moon ?? true, furnace: false }); } }
    towns.forEach((g, i) => {
      g.visible = !!S.town && !town; if (!g.visible) return;
      const [x, y, z, s] = (S.town.layout ?? LAYOUT)[i] ?? [0, -999, 0, 0.01], o = S.town.pos ?? [0, 0, 0], sw = (S.town.swing ?? 0) * Math.sin((S.town.t ?? 0) * 8 + i);
      const top = 9 * s, px = x + o[0] + Math.sin(sw) * top, py = y + o[1] + top * (1 - Math.cos(sw)), pz = z + o[2];
      g.position.set(px, py, pz); g.scale.setScalar(s); g.rotation.set(0, (hash(i) - 0.5) * 0.7, sw);
      chain([px - Math.sin(sw) * 1.75 * s, py + Math.cos(sw) * 1.75 * s, pz], [x + o[0], y + o[1] + top + 2, pz], 0, s * 0.9);
    });
    links.count = nl; links.instanceMatrix.needsUpdate = true;

    line.visible = hook.visible = !!S.line;
    if (S.line) {
      const { from, to, prog = 1, sag = 0, loop = 0 } = S.line, A = V(from), B = V(to), pts = [];
      for (let i = 0; i <= 60; i++) { const u = i / 60 * prog, p = new T.Vector3().lerpVectors(A, B, u);
        p.x += sag * Math.sin(Math.PI * i / 60); if (loop) { const k = clamp((i / 60 - 0.3) / 0.4); if (k > 0 && k < 1) { p.x += loop * Math.sin(k * 6.283) * 0.9; p.y += loop * (1 - Math.cos(k * 6.283)) * 0.6; } } pts.push(p); }
      line.geometry.dispose(); line.geometry = new T.TubeGeometry(new T.CatmullRomCurve3(pts), 90, S.line.width ?? 0.035, 5);
      hook.position.copy(pts[60]); hook.lookAt(B.clone().add(B).sub(A)); hook.scale.setScalar(S.line.hook ?? 1);
    }

    biglink.visible = !!S.biglink;
    if (S.biglink) { const b = S.biglink, L = 0.16 * b.stretch; biglink.position.set(...b.pos); bigM.emissive.set('#ff7040').multiplyScalar(b.hot ?? 0);
      for (const h of halves) { const gap = h.s * (b.open ?? 0) * 0.35; h.h.position.set(h.s * (b.open ?? 0) * 0.2, h.s * L + gap, 0); h.bars.forEach((m) => { m.position.set(m.position.x, h.s * L / 2 + gap, 0); m.scale.y = L; }); } }

    const cam = S.cam; camera.fov = 2 * Math.atan(18 / cam.mm) * 180 / Math.PI;
    camera.position.set(...cam.pos); camera.up.set(0, 1, 0); camera.lookAt(...cam.look); camera.rotateZ(cam.roll ?? 0);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    if (H.hole.visible) hole.view?.(camera.position);

    things.forEach((m, i) => { const q = S.things?.[i]; m.visible = !!q; if (!q) return; m.geometry = parts.things[q.type].geo; m.position.set(...q.pos); m.rotation.set(...(q.rot ?? [0, 0, 0])); m.scale.setScalar(q.scale ?? 1); });
    state = S;
    for (const g of glows) g.visible = false;
    (S.glows ?? []).forEach((f, i) => { const g = glows[i]; g.visible = true; g.position.set(...f.pos); g.scale.setScalar(f.size); g.material.color.set(f.color); g.material.opacity = f.opacity ?? 0.4; });
    bits.n = 0; balls.n = 0;
    for (const f of S.fx ?? []) effect(f);
    puffs(S.puffs);
    for (const P of [bits, balls]) { P.m.count = P.n; P.m.instanceMatrix.needsUpdate = true; P.m.instanceColor.needsUpdate = true; }
  }
  // --- drawing: the light-bent hole (hole.js) first, tone mapped, then the sets and actors over it -----------------
  let state = null, ray = null;
  if (data.ray) {
    const { renderer, hole: rh } = data.ray, size = renderer.getSize(new T.Vector2());
    const rt = new T.WebGLRenderTarget(size.x, size.y, { type: T.HalfFloatType, depthBuffer: true });
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tex: { value: rt.texture }, wash: { value: new T.Vector4() }, dof: { value: new T.Vector4() }, texel: { value: new T.Vector2(1 / size.x, 1 / size.y) } },
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D tex; uniform vec4 wash, dof; uniform vec2 texel; varying vec2 v;
        float soft(float x){ return x < 0.5 ? x : 0.5 + 0.5*(1.0-exp(-(x-0.5)/0.5)); }
        void main(){ vec3 c = texture2D(tex, v).rgb;
          // depth of field on the background layer: from dof.x to dof.y up the frame it blurs (dof.z px) and dims (dof.w)
          if (dof.z > 0.0) { float k = smoothstep(dof.x, dof.y, v.y);
            if (k > 0.001) { c = vec3(0.0); for (int i = 0; i < 40; i++) { float a = float(i)*2.39996, r = sqrt((float(i) + 0.5)/40.0)*dof.z*k; c += texture2D(tex, v + vec2(cos(a), sin(a))*r*texel).rgb; } c /= 40.0; }
            c *= mix(1.0, dof.w, k); }
          c *= 1.06; float pk = max(c.r, max(c.g, c.b));
          c = mix(c*(soft(pk)/max(pk,1e-5)), vec3(soft(c.r), soft(c.g), soft(c.b)), 0.55); c = clamp(c, 0.0, 1.0);
          vec3 s = mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4))-0.055, step(0.0031308, c)); s = mix(s, s*s*(3.0-2.0*s), 0.2);
          s = vec3(0.006,0.007,0.01) + s*vec3(0.93,0.922,0.905);
          gl_FragColor = vec4(mix(s, wash.rgb, wash.a*(1.0 - 0.35*v.y)), 1.0); }` }));
    const qs = new T.Scene(); qs.add(quad); const flatCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const W = new T.Vector3(0, 1, 0), F = new T.Vector3(), R = new T.Vector3(), r0 = new T.Vector3(), u0 = new T.Vector3();
    ray = (rdr, S) => {
      camera.getWorldDirection(F);
      // no hole in the shot: the same pass gives the real sky, seen from far off and facing away from the hole
      const unit = S.hole ? S.hole.scale / 2.6 : 1;
      const P = S.hole ? camera.position.clone().sub(new T.Vector3(...S.hole.pos)).divideScalar(unit) : F.clone().multiplyScalar(60);
      quad.material.uniforms.wash.value.set(...(S.wash ?? [0, 0, 0, 0])); quad.material.uniforms.dof.value.set(...(S.dof ?? [0, 0, 0, 1])); R.setFromMatrixColumn(camera.matrixWorld, 0);
      r0.crossVectors(F, W).normalize(); u0.crossVectors(r0, F);
      const pose = S.hole ? { fast: true, ...S.hole.pose } : { t: 0, disk: 0, sky: 1, toys: 0, fast: true, pal: S.pal ?? 0 };
      if (!pose.gap?.centre) delete pose.gap;
      rh.set(pose);
      rh.render(rt, { pos: P.toArray(), target: P.clone().addScaledVector(F, 10).toArray(), roll: Math.atan2(R.dot(u0), R.dot(r0)), vfov: camera.fov * Math.PI / 180, centre: [0, 0] });
      rdr.setRenderTarget(null); rdr.render(qs, flatCam);
    };
  }
  function render(renderer) {
    if (!ray) { renderer.autoClear = true; renderer.render(scene, camera); return; }
    ray(renderer, state);
    const bg = scene.background; scene.background = null; H.hole.visible = false;
    renderer.autoClear = false; renderer.clearDepth(); renderer.render(scene, camera); renderer.autoClear = true;
    scene.background = bg;
  }
  return { scene, camera, apply, render };
}
