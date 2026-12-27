// Assembly and the accumulation renderer: every sub-sample has its own pixel jitter, shutter time and lens position.
import * as THREE from 'three';
import { noiseVolume } from './noise.js';
import { makeBlackHole } from './blackhole.js';
import { makePost } from './post.js';
import { makeForeground } from './foreground.js';
import { holeCamera, fgCamera } from './timeline.js';

let renderer, post, hole, fg, cfg, W, H, fullW, fullH, FPS = 60, off;
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const tent = (u) => 0.75 * (u < 0.5 ? Math.sqrt(2 * u) - 1 : 1 - Math.sqrt(2 - 2 * u));
function sampleSet(n) {
  return [...Array(n).keys()].map((i) => ({ aa: n === 1 ? [0, 0] : [tent(halton(i + 1, 2)), tent(halton(i + 1, 3))],
    time: n === 1 ? 0 : (((i * 7 + 3) % n) + 0.5) / n - 0.5, lens: n === 1 ? [0, 0] : [Math.sqrt((i + 0.5) / n) * Math.cos(i * 2.399963), Math.sqrt((i + 0.5) / n) * Math.sin(i * 2.399963)] }));
}

window.__init = async (c) => {
  cfg = c; FPS = c.fps; off = new Set(c.off || []);
  fullW = Math.round(1080 * c.scale); fullH = Math.round(1920 * c.scale); W = fullW; H = fullH; if (c.crop) { W = c.crop[2]; H = c.crop[3]; }
  renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(W, H); document.body.appendChild(renderer.domElement);
  const vol = noiseVolume(); renderer.initTexture(vol.tex);
  hole = makeBlackHole(vol.tex); post = makePost(renderer, W, H); fg = makeForeground(renderer, vol, off);
  const u = hole.u;
  u.fullRes.value.set(fullW, fullH); if (c.crop) u.cropOff.value.set(c.crop[0], fullH - c.crop[1] - c.crop[3]);
  u.uDisk.value = off.has('disk') ? 0 : 1; u.uSky.value = off.has('sky') ? 0 : 1; u.uStars.value = off.has('stars') ? 0 : 1; u.uNebula.value = off.has('nebula') ? 0 : 1; u.uDoppler.value = off.has('doppler') ? 0 : 1; u.uJet.value = off.has('jet') ? 0 : 1;
  post.final.uniforms.full.value.set(fullW, fullH); if (c.crop) post.final.uniforms.off.value.copy(u.cropOff.value);
  const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
  return { w: W, h: H, renderer: gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) };
};

function setHole(t) {
  const c = holeCamera(t), u = hole.u;
  u.camPos.value.copy(c.pos); u.camR.value.copy(c.right); u.camU.value.copy(c.up); u.camF.value.copy(c.f);
  u.centre.value.set(c.centre[0], c.centre[1]); u.tanHalf.value.set(c.tanHalf[0], c.tanHalf[1]);
  u.pixAng.value = 2 * c.tanHalf[1] / fullH; u.tau.value = 40 + t * 4.2;
  return c;
}

window.__frame = (i) => {
  const S = sampleSet(cfg.samples), t0 = i / FPS;
  post.clear();
  S.forEach((s, k) => {
    const t = Math.max(0, t0 + (off.has('mblur') ? 0 : s.time * 0.5 / FPS));
    const c = setHole(t); hole.u.jitter.value.set(s.aa[0], s.aa[1]); hole.u.seed.value = k * 1.618 + 0.5;
    hole.draw(renderer, post.sample);
    fg.update(t, fullH);
    const cam = fg.camera, p = fgCamera(t), F = 11.5, a = off.has('dof') ? 0 : 0.015;
    const dx = s.lens[0] * a, dy = s.lens[1] * a;
    cam.position.set(p.x + dx, p.y + dy, p.z); cam.fov = 44; cam.aspect = 9 / 16;
    if (cfg.crop) cam.setViewOffset(fullW, fullH, cfg.crop[0], cfg.crop[1], W, H); else cam.clearViewOffset();
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const e = cam.projectionMatrix.elements, sx = fullW / W, sy = fullH / H;
    // same off-axis centre as the black hole camera, lens shear that pins the focal plane, and the sub-pixel jitter
    e[8] += -sx * c.centre[0] - e[0] * dx / F + 2 * s.aa[0] / W;
    e[9] += -sy * c.centre[1] - e[5] * dy / F + 2 * s.aa[1] / H;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    renderer.autoClear = false; renderer.setRenderTarget(post.sample); renderer.clearDepth(); renderer.render(fg.scene, cam);
    // dust: same view, lens centred (a few sharp copies of a near mote would show as a grid of dots); still hidden by solids
    e[8] += e[0] * dx / F; e[9] += e[5] * dy / F; cam.position.set(p.x, p.y, p.z); cam.updateMatrixWorld(); renderer.render(fg.dustScene, cam); renderer.autoClear = true;
    post.add(1 / S.length);
    renderer.readRenderTargetPixels(post.sample, 0, 0, 1, 1, new Uint16Array(4));
  });
  post.finish({ bloom: !off.has('bloom'), streak: !off.has('streak'), frame: i, exposure: 1.06 });
  return renderer.domElement.toDataURL('image/png').slice(22);
};

// shadow check: white sky, no disk, no foreground; returns the dark area in pixels around the centre
window.__shadow = (dist) => {
  const u = hole.u, tv = Math.tan(22 * Math.PI / 180), keepOff = u.cropOff.value.clone(), keepFull = u.fullRes.value.clone();
  u.cropOff.value.set(0, 0); u.fullRes.value.set(W, H);
  u.camPos.value.set(0, 0, dist); u.camF.value.set(0, 0, -1); u.camR.value.set(1, 0, 0); u.camU.value.set(0, 1, 0);
  u.centre.value.set(0, 0); u.tanHalf.value.set(tv * W / H, tv); u.jitter.value.set(0, 0); u.uDisk.value = 0; u.uProbe.value = 1;
  hole.draw(renderer, post.sample);
  const buf = new Uint16Array(W * H * 4); renderer.readRenderTargetPixels(post.sample, 0, 0, W, H, buf);
  let dark = 0; for (let k = 0; k < W * H; k++) if (buf[k * 4] < 0x3800) dark++;      // half float 0.5
  const radiusPx = Math.sqrt(dark / Math.PI), tanA = radiusPx / (H / 2) * tv, sinA = tanA / Math.sqrt(1 + tanA * tanA);
  u.cropOff.value.copy(keepOff); u.fullRes.value.copy(keepFull);
  u.uProbe.value = 0; u.uDisk.value = off.has('disk') ? 0 : 1;
  return { dist, radiusPx, apparentRadius_rs: dist * sinA, theory_rs: 1 / Math.sqrt(1 / 6.75 + 1 / dist ** 3) };
};
window.__ready = true;
