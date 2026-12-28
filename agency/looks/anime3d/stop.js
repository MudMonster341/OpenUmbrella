/* The "stop" shot: a moon falls straight down and is stopped dead by one open palm. 4 s. Pure functions of t.
   From the first frame after the impact frame the moon neither travels nor bends; only the arm gives, the dust and
   pebbles move, and a slow shadow crosses. The timing part has no THREE, so node can test it. */
import * as K from './fx.js';
import { makeMoon, holdMatter } from './moon.js';
const { v, F, clamp, sstep } = K;

export const HIT = 1.2, END = 4, MOON_R = 8.4;
export const CUTS = [0, HIT, HIT + F, END + 1];
export const impactAt = (t) => (t >= HIT - 1e-6 && t < HIT + F - 1e-6 ? 3 : 0);
/* Height of the moon above the resting palm: a fall that only gets faster, then nothing at all. */
export const gapAt = (t) => (t >= HIT - 1e-6 ? 0 : 12.5 * (1 - Math.pow(t / HIT, 2.2)));
/* The reflex: the arm hangs until the last moment and is up in 5 frames, one frame before the moon. */
export const armUpAt = (t) => { const u = clamp((t - (HIT - 6 * F)) / (5 * F)); return 1 - (1 - u) ** 2.2; };
/* The elbow gives: 11 px out in 3 frames, back in 8. The palm and the moon do not move. */
export const givePx = (t) => { const s = (t - HIT) / F; if (s <= 0 || s >= 11) return 0; return s < 3 ? 11 * Math.sin((s / 3) * Math.PI / 2) : 11 * (1 - sstep(0, 1, (s - 3) / 8)); };
export const fallClock = (t) => (t <= HIT ? t : HIT + 0.42 * (1 - Math.exp(-(t - HIT) / 0.42)) + 0.035 * (t - HIT));
export const camera = () => {
  const pos = [1.9, -1.4, 11.4], fov = 62, screen = [0, -0.28], th = Math.tan(fov * Math.PI / 360), d = v.norm(v.mul(pos, -1));
  const yaw = Math.atan2(d[0], -d[2]) - Math.atan(screen[0] * th * 9 / 16), pitch = Math.asin(d[1]) - Math.atan(screen[1] * th);
  const f = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  return { pos, target: v.add(pos, f), fov };
};
/* Screen places (pixels of 1080x1920) that no rock or mote may come within 40 px of: the hand and the head. */
export function keepClear(cam, discs) {
  const th = Math.tan(cam.fov * Math.PI / 360), px = (p) => { const s = K.project(p, cam); return [s.x * 540, s.y * 960]; }, rad = (p, r) => r * 960 / (v.len(v.sub(p, cam.pos)) * th);
  const list = discs.map(([p, r]) => ({ at: px(p), r: rad(p, r) + 40 }));
  return (p, size) => { const q = px(p), s = rad(p, size); return list.every((d) => Math.hypot(q[0] - d.at[0], q[1] - d.at[1]) > d.r + s); };
}

const hash = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };

export function makeStop({ THREE, shared, fig, scene, rocks, lines, streaks }) {
  const moon = makeMoon(THREE, { R: MOON_R, sun: v.norm([-0.78, -0.10, 0.52]), shared, upper: [0.20, 0.58, 0.50], dark: 0.9 });
  scene.add(moon.mesh);
  const clear = keepClear(camera(), [[[-0.2, -0.12, 0], 0.42], [[1.34, -1.05, 0.72], 0.78]]);
  const hold = holdMatter({ moon, at: [0, 0, 0], hit: HIT, lines, rocks, clear });
  return function set(t) {
    shared.uFxPos.value.set(-7, -5, 9); shared.uFxCol.value.set(1.0, 0.72, 0.46).multiplyScalar(6.5);   // warm light from below
    const gap = gapAt(t);
    moon.mesh.position.set(0, gap, 0); moon.u.uPress.value = t >= HIT + F - 1e-6 ? 1 : 0;
    moon.u.uEdge.value = -5.6 + 3.6 * sstep(HIT + 0.2, END + 0.4, t);
    fig.stopPose(armUpAt(t), givePx(t));
    rocks.begin(); lines.begin(); streaks.begin();
    const tf = fallClock(t), tq = fallClock(t - 0.022), fade = 1 - sstep(HIT + 0.2, HIT + 1.6, t);
    for (let i = 0; i < 900; i++) {                      // air full of grit: rushes down ahead of the moon, carries on past the palm, thins out
      const base = [(hash(i, 1) - 0.5) * 17, -7 + 34 * hash(i, 2), (hash(i, 3) - 0.45) * 12], sp = 7 + 8 * hash(i, 4);
      const p = [base[0] + 0.05 * Math.sin(t + i), base[1] + 9 - sp * tf, base[2]], o = [p[0], base[1] + 9 - sp * tq, base[2]];
      if (p[1] > gap + 0.3 + (p[0] * p[0] + p[2] * p[2]) / (2 * MOON_R) || !clear(p, 0.02)) continue;
      const tail = v.len(v.sub(p, o)) > 0.02 ? o : v.add(p, [0.004, 0.014, 0]);
      lines.add(tail, p, 0.0005, 0.0009 + 0.0017 * hash(i, 5) ** 2, [0.95, 0.72, 0.48], (0.35 + 0.55 * hash(i, 6)) * (0.3 + 0.7 * fade));
    }
    for (let i = 0; i < 90; i++) {
      const base = [(hash(i, 11) - 0.5) * 15, -4 + 30 * hash(i, 12), (hash(i, 13) - 0.5) * 10], sp = 6 + 9 * hash(i, 14);
      const p = [base[0], base[1] + 8 - sp * tf, base[2]], size = 0.04 + 0.16 * hash(i, 15) ** 3;
      if (p[1] > gap - 0.2 + (p[0] * p[0] + p[2] * p[2]) / (2 * MOON_R) || !clear(p, size)) continue;
      rocks.add(p, size, [hash(i, 16), 1, hash(i, 17)], tf * (hash(i, 18) - 0.5) * 8 + i);
    }
    if (t < HIT) {                                       // air of the fall: long vertical lines beside the body
      const amt = sstep(0.1, 0.7, t);
      for (let i = 0; i < 90; i++) {
        const x = (hash(i, 21) < 0.5 ? -1 : 1) * (2.5 + 12 * hash(i, 22)), z = -4 + 9 * hash(i, 23), y = -8 + ((hash(i, 24) * 34 - t * 55) % 34 + 34) % 34, len = 1 + 5 * hash(i, 25) * clamp(t / HIT);
        streaks.add([x, y, z], [x, y + len, z], 0.0016, 0.0003, [0.55, 0.65, 0.95], amt * 0.45);
      }
    }
    hold(t);
    rocks.end(); lines.end(); streaks.end();
  };
}
