// Procedural noise, baked textures and PBR materials. Nothing is loaded from disk.
import * as THREE from 'three';

export const hex = (h) => new THREE.Color(h); // sRGB hex -> linear working colour

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const h2 = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// periodic value noise (period px,py) so textures tile
export function vnoise(x, y, px = 4096, py = 4096) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
  return (h2(x0, y0) * (1 - u) + h2(x1, y0) * u) * (1 - v) + (h2(x0, y1) * (1 - u) + h2(x1, y1) * u) * v;
}
export function fbm(x, y, px, py, oct = 4) { let s = 0, a = 0.5, n = 0;
  for (let o = 0; o < oct; o++) { const f = 1 << o; s += a * vnoise(x * f, y * f, px * f, py * f); n += a; a *= 0.5; } return s / n; }

const clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
function tex(w, h, fn, srgb) {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = fn(x / w, y / h), i = (y * w + x) * 4;
    d[i] = clamp01(c[0]) * 255; d[i + 1] = clamp01(c[1]) * 255; d[i + 2] = clamp01(c[2]) * 255; d[i + 3] = 255; }
  const t = new THREE.DataTexture(d, w, h); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 2;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
function normalFromHeight(w, h, height, strength) {
  const H = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = height(x / w, y / h);
  return tex(w, h, (u, v) => { const x = Math.round(u * w), y = Math.round(v * h);
    const g = (i, j) => H[((j + h) % h) * w + ((i + w) % w)];
    const dx = (g(x + 1, y) - g(x - 1, y)) * strength, dy = (g(x, y + 1) - g(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1);
    return [0.5 - 0.5 * dx / l, 0.5 - 0.5 * dy / l, 0.5 + 0.5 / l]; });
}

// ---- wood counter: 6 planks running along x
function woodMaps() {
  const PL = 7;
  const info = (u, v) => {
    const p = Math.floor(v * PL), fv = v * PL - p, off = h2(p, 7);
    const uu = (u + off) % 1;
    // knot warp
    const kx = h2(p, 11), ky = 0.3 + 0.4 * h2(p, 13);
    let dx = uu - kx; dx -= Math.round(dx); const dk = Math.hypot(dx * 14, (fv - ky) * 2.6);
    const warp = fbm(uu * 5, fv * 2 + p * 9, 5, 4096, 4) * 2.2 + Math.exp(-dk * dk * 0.9) * 1.6;
    const g = fv * 7 + warp * 2.2;
    const ring = Math.pow(0.5 + 0.5 * Math.cos(g * Math.PI * 2), 3);
    const fine = fbm(uu * 40, fv * 90 + p * 31, 40, 4096, 3);
    const knot = Math.exp(-dk * dk * 5);
    const seam = Math.min(fv, 1 - fv) * (1 / PL);
    const endj = Math.abs(uu - 0.5 * h2(p, 3) - 0.1);
    const gap = Math.max(clamp01(1 - seam / 0.0022), clamp01(1 - endj / 0.0009));
    return { p, ring, fine, knot, gap, tone: h2(p, 5), broad: fbm(uu * 3, v * 9, 3, 9, 4) };
  };
  const map = tex(1024, 1024, (u, v) => { const i = info(u, v);
    let k = 0.80 + i.tone * 0.32 + (i.broad - 0.5) * 0.45 - i.ring * 0.22 + (i.fine - 0.5) * 0.25 - i.knot * 0.45;
    k *= 1 - i.gap * 0.7;
    return [0.43 * k, 0.325 * k + (i.tone - 0.5) * 0.015, 0.265 * k]; }, true);
  const rough = tex(512, 512, (u, v) => { const i = info(u, v);
    const wear = fbm(u * 6, v * 6, 6, 6, 5);
    const r = 0.34 + (wear - 0.5) * 0.5 + i.ring * 0.1 + i.gap * 0.4 + (i.fine - 0.5) * 0.15; return [r, r, r]; });
  const normal = normalFromHeight(1024, 1024, (u, v) => { const i = info(u, v); return -i.gap * 1.0 - i.ring * 0.1 + i.fine * 0.12; }, 2.2);
  return { map, rough, normal };
}

export function buildMaterials(noiseOn) {
  const N = noiseOn;
  const wood = N ? woodMaps() : null;
  const smudge = N ? tex(512, 512, (u, v) => { const a = fbm(u * 7, v * 7, 7, 7, 5), b = vnoise(u * 180, v * 180, 180, 180);
    const r = 0.85 + (a - 0.5) * 0.7 + (b - 0.5) * 0.18; return [r, r, r]; }) : null;          // fingerprints / wear
  const brushed = N ? tex(512, 512, (u, v) => { const r = 0.8 + (fbm(u * 4, v * 160, 4, 160, 3) - 0.5) * 0.75 + (fbm(u * 6, v * 6, 6, 6, 4) - 0.5) * 0.3; return [r, r, r]; }) : null;
  const brushedN = N ? normalFromHeight(512, 512, (u, v) => fbm(u * 4, v * 160, 4, 160, 2), 0.6) : null;
  const glazeN = N ? normalFromHeight(256, 256, (u, v) => fbm(u * 5, v * 5, 5, 5, 4), 2.6) : null;
  const grain = N ? normalFromHeight(512, 512, (u, v) => fbm(u * 60, v * 60, 60, 60, 2), 0.7) : null;
  const mottled = N ? tex(512, 512, (u, v) => { const r = 0.9 + (fbm(u * 5, v * 5, 5, 5, 6) - 0.5) * 0.42; return [r, r, r]; }, true) : null;

  const P = (o) => new THREE.MeshPhysicalMaterial(o);
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const plastic = (col, rough, extra = {}) => P({ color: hex(col), roughness: rough, roughnessMap: smudge, metalness: 0,
    clearcoat: 0.35, clearcoatRoughness: 0.22, normalMap: grain, normalScale: new THREE.Vector2(0.10, 0.10), ...extra });
  return {
    orange: plastic('#e2640e', 0.44),
    orangeDeep: plastic('#c64c0c', 0.44),
    black: plastic('#232630', 0.50, { clearcoat: 0.2 }),
    butter: plastic('#e9bd55', 0.46),
    cream: plastic('#e8dcc2', 0.45),
    steel: S({ color: hex('#aeb6c4'), metalness: 0.92, roughness: 0.36, roughnessMap: brushed, normalMap: brushedN, normalScale: new THREE.Vector2(0.25, 0.25) }),
    brass: S({ color: hex('#b98f4a'), metalness: 0.9, roughness: 0.34, roughnessMap: smudge }),
    mug: P({ color: hex('#3f9c98'), map: mottled, roughness: 0.16, roughnessMap: smudge, clearcoat: 0.8, clearcoatRoughness: 0.08, normalMap: glazeN, normalScale: new THREE.Vector2(0.06, 0.06) }),
    mugIn: P({ color: hex('#e9e1cf'), roughness: 0.18, clearcoat: 0.6 }),
    tea: S({ color: hex('#5a2a0c'), roughness: 0.08 }),
    tile: S({ color: hex('#ffffff'), map: mottled, roughness: 0.42, roughnessMap: smudge, normalMap: glazeN, normalScale: new THREE.Vector2(0.12, 0.12) }),
    grout: S({ color: hex('#515a74'), roughness: 0.95, map: mottled }),
    counter: S({ color: hex(N ? '#ffffff' : '#7a4b2b'), map: wood?.map ?? null, roughness: N ? 1.0 : 0.4, roughnessMap: wood?.rough ?? null, normalMap: wood?.normal ?? null, normalScale: new THREE.Vector2(0.7, 0.7) }),
    woodDark: S({ color: hex(N ? '#b79a8a' : '#5e3a24'), map: wood?.map ?? null, roughness: N ? 1.2 : 0.5, roughnessMap: wood?.rough ?? null }),
    paint: S({ color: hex('#2f6170'), map: mottled, roughness: 0.55, roughnessMap: smudge, normalMap: grain, normalScale: new THREE.Vector2(0.2, 0.2) }),
    frame: S({ color: hex('#8a8fa6'), map: mottled, roughness: 0.55, roughnessMap: smudge }),
    cloth: S({ color: hex('#b7544a'), map: mottled, roughness: 0.95, normalMap: grain, normalScale: new THREE.Vector2(0.8, 0.8) }),
    clothLight: S({ color: hex('#d9cdb6'), map: mottled, roughness: 0.95 }),
    leaf: S({ color: hex('#2f7a48'), map: mottled, roughness: 0.55 }),
    pot: S({ color: hex('#b4603a'), map: mottled, roughness: 0.85, normalMap: grain }),
    glass: P({ color: hex('#9fb8c8'), roughness: 0.06, metalness: 0, transparent: true, opacity: 0.34, depthWrite: false }),
    jarA: S({ color: hex('#caa46a'), map: mottled, roughness: 0.8 }),
    jarB: S({ color: hex('#7c3f2c'), map: mottled, roughness: 0.8 }),
    jarC: S({ color: hex('#d8cfb4'), map: mottled, roughness: 0.8 }),
    ink: S({ color: hex('#140a0c'), roughness: 0.55, envMapIntensity: 0.2 }),
    mouthIn: S({ color: hex('#5a1a14'), roughness: 0.5 }),
  };
}
