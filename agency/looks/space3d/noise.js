// Seeded random numbers and one tiling 128^3 noise volume (four independent fbm channels) used by the disk, sky and rock.
import * as THREE from 'three';

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const N = 128;
export function noiseVolume(seed = 7) {
  const sum = new Float32Array(N * N * N * 4);
  for (let ch = 0; ch < 4; ch++) {
    const R = rng(seed + ch * 101);
    let amp = 0.5;
    for (const cells of [4, 8, 16, 32]) {
      const L = new Float32Array(cells ** 3); for (let i = 0; i < L.length; i++) L[i] = R();
      const step = N / cells, i0 = new Int32Array(N), i1 = new Int32Array(N), f = new Float32Array(N);
      for (let x = 0; x < N; x++) { const u = x / step, k = Math.floor(u), r = u - k; i0[x] = k % cells; i1[x] = (k + 1) % cells; f[x] = r * r * (3 - 2 * r); }
      let o = ch;
      for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) {
        const a = (i0[z] * cells + i0[y]) * cells, b = (i0[z] * cells + i1[y]) * cells, c = (i1[z] * cells + i0[y]) * cells, d = (i1[z] * cells + i1[y]) * cells, fy = f[y], fz = f[z];
        for (let x = 0; x < N; x++, o += 4) {
          const p = i0[x], q = i1[x], fx = f[x];
          const A = L[a + p] + (L[a + q] - L[a + p]) * fx, B = L[b + p] + (L[b + q] - L[b + p]) * fx, C = L[c + p] + (L[c + q] - L[c + p]) * fx, D = L[d + p] + (L[d + q] - L[d + p]) * fx;
          const E = A + (B - A) * fy, F = C + (D - C) * fy;
          sum[o] += amp * (E + (F - E) * fz);
        }
      }
      amp *= 0.55;
    }
  }
  // stretch each channel to mean 0.5, standard deviation 0.17
  const data = new Uint8Array(sum.length);
  for (let ch = 0; ch < 4; ch++) {
    let m = 0, m2 = 0; const n = N * N * N;
    for (let i = ch; i < sum.length; i += 4) { m += sum[i]; m2 += sum[i] * sum[i]; }
    m /= n; const sd = Math.sqrt(m2 / n - m * m);
    for (let i = ch; i < sum.length; i += 4) data[i] = Math.max(0, Math.min(255, Math.round((0.5 + (sum[i] - m) / sd * 0.17) * 255)));
  }
  const tex = new THREE.Data3DTexture(data, N, N, N);
  tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType; tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping; tex.unpackAlignment = 1; tex.needsUpdate = true;
  return { tex, data, N };
}
