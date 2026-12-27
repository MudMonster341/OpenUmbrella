// The 8 s shot, deterministic in t. Black hole camera (units rs) and the foreground camera (camera-space metres).
import * as THREE from 'three';

export const DURATION = 8;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const smooth = (x) => { x = clamp01(x); return x * x * x * (x * (x * 6 - 15) + 10); };
// ease that starts and ends with a little velocity left, so the camera never stops dead
export const drift = (x) => 0.25 * x + 0.75 * smooth(x);
const mix = (a, b, k) => a + (b - a) * k;

export const VFOV = 44;

export function holeCamera(t) {
  const u = clamp01(t / DURATION), k = drift(u);
  const dist = mix(43, 28.5, k);
  const az = mix(-0.20, 0.16, k);
  const el = mix(3.2, 7.4, drift(clamp01(t / 7.4))) * Math.PI / 180;
  const roll = mix(-21, -13, k) * Math.PI / 180;
  const cx = mix(0.30, 0.10, smooth(t / 6.5)), cy = mix(0.14, 0.19, k);      // where the hole sits, in NDC
  const pos = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist);
  const f = pos.clone().negate().normalize();
  const r0 = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize(), u0 = new THREE.Vector3().crossVectors(r0, f);
  const right = r0.clone().multiplyScalar(Math.cos(roll)).addScaledVector(u0, Math.sin(roll));
  const up = u0.clone().multiplyScalar(Math.cos(roll)).addScaledVector(r0, -Math.sin(roll));
  const tv = Math.tan(VFOV * Math.PI / 360);
  return { pos, right, up, f, dist, centre: [cx, cy], tanHalf: [tv * 9 / 16, tv] };
}

// foreground camera translation, in metres of camera space
export function fgCamera(t) {
  const k = drift(clamp01(t / 5.2));
  const u = clamp01(t / DURATION);
  return new THREE.Vector3(mix(0.0, -3.3, k) - 0.35 * u, mix(0.0, 0.42, k) + 0.08 * u, mix(0.0, -0.55, drift(u)));
}
