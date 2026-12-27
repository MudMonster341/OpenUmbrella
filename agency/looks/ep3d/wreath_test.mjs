/* Renders the wreath test with our installed headless Chrome (same method as ../look3d, installs nothing).
     node wreath_test.mjs stills [name,name] | clip [from-to]   [--samples 16] [--w 540] [--frames <dir for clip frames>]
   Outputs in ../../workspace/space_series/ep1/wreath/. Takes the shared GPU lock and gives it back about every minute. */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module'; import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AGENCY = path.resolve(HERE, '../..'), OUT = path.join(AGENCY, 'workspace/space_series/ep1/wreath'), LOCK = path.join(AGENCY, 'workspace/gpu.lock');
fs.mkdirSync(OUT, { recursive: true });
const argv = process.argv.slice(2), mode = argv[0] || 'stills', which = argv[1] && !argv[1].startsWith('--') ? argv[1] : '';
const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const samples = +opt('--samples', 16);

const open = { gap: { open: 1 } };
const STILLS = {
  far: { cam: 'far' }, deep: { cam: 'deep' }, mid: { cam: 'mid' }, close: { cam: 'close' },
  notice: { cam: 'far', pose: { cock: { dir: -2.2, amount: 25 * Math.PI / 180 }, spin: 0.1 } },
  flick: { cam: 'far', pose: { dip: -30 * Math.PI / 180 } },
  sulk: { cam: 'far', pose: { droop: 24 * Math.PI / 180, glow: 0.6 } },
  delight: { cam: 'far', pose: { hop: 0.45, lift: 20 * Math.PI / 180, glow: 1.6 } },
  room: { cam: 'shot7', pose: open },
  breath: { cam: 'far', pose: { still: 1, stillAt: 2 } },
  crown: { cam: 'low', pose: { crown: 1, glow: 1.3 } },
  shot7: { cam: 'shot7', pose: open },
  bed: { cam: 'bed12', pose: { glow: 0.75 } }, bed_part: { cam: 'bed12', pose: { part: 1, lean: 1 } }, bed_hop: { cam: 'bed6b', pose: { hop: 0.5, glow: 1.3 } },
};

function findPuppeteer() { const npx = path.join(process.env.LOCALAPPDATA, 'npm-cache/_npx');
  for (const d of fs.readdirSync(npx)) { const hf = path.join(npx, d, 'node_modules/hyperframes/package.json');
    if (fs.existsSync(hf) && fs.existsSync(path.join(npx, d, 'node_modules/puppeteer-core'))) return createRequire(hf).resolve('puppeteer-core'); }
  throw new Error('no puppeteer-core in the npx cache'); }
function findChrome() { const base = path.join(os.homedir(), '.cache/hyperframes/chrome/chrome-headless-shell');
  for (const v of fs.readdirSync(base).sort().reverse()) { const exe = path.join(base, v, 'chrome-headless-shell-win64/chrome-headless-shell.exe'); if (fs.existsSync(exe)) return exe; } throw new Error('no headless Chrome'); }

const server = http.createServer((q, r) => { const f = path.join(HERE, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(HERE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'text/javascript' }); fs.createReadStream(f).pipe(r); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const puppeteer = (await import(pathToFileURL(findPuppeteer()).href)).default;

let held = false;
const unlock = () => { if (held) { try { fs.rmdirSync(LOCK); } catch {} held = false; } };
process.on('exit', unlock); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { unlock(); process.exit(1); });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

let jobs, W, H, framesDir;
if (mode === 'clip') {
  W = 360; H = 640; framesDir = path.resolve(opt('--frames', path.join(os.tmpdir(), 'wreath_clip'))); fs.mkdirSync(framesDir, { recursive: true });
  const [a, b] = (which || '0-179').split('-').map(Number);
  jobs = Array.from({ length: b - a + 1 }, (_, i) => ({ cam: 'clip', clip: true, t: (a + i) / 30, file: path.join(framesDir, `f_${String(a + i).padStart(4, '0')}.png`) }));
} else {
  W = +opt('--w', 540); H = Math.round(W * 16 / 9);
  jobs = (which ? which.split(',') : Object.keys(STILLS)).map((n) => ({ ...STILLS[n], file: path.join(OUT, `${n}.png`) }));
}

const ms = [];
let next = 0;
while (next < jobs.length) {
  for (;;) { try { fs.mkdirSync(LOCK); held = true; break; } catch { await sleep(3000); } }
  const t0 = Date.now();
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, protocolTimeout: 600000,
      args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
    const page = await browser.newPage(); let failed = '';
    page.on('pageerror', (e) => { failed = e.message; console.log('pageerror', e.message); });
    page.on('console', (m) => { const x = m.text(); if (m.type() === 'error' || (/warn/.test(m.type()) && !/X4122|X4008|X3577/.test(x))) console.log('console', x.slice(0, 900)); });
    await page.goto(`http://127.0.0.1:${server.address().port}/wreath_test.html`, { waitUntil: 'load' });
    await page.waitForFunction('window.__ready === true', { timeout: 60000 });
    const gpu = await page.evaluate((c) => window.__init(c), { w: W, h: H });
    if (/swiftshader|software|basic render/i.test(gpu)) throw new Error('software renderer: ' + gpu);
    if (!next) console.log(gpu);
    while (next < jobs.length && Date.now() - t0 < 55000) {
      const j = jobs[next], r = await page.evaluate((o) => window.__shot(o), { cam: j.cam, pose: j.pose, clip: j.clip, t: j.t, samples });
      if (failed) throw new Error(failed);
      fs.writeFileSync(j.file, Buffer.from(r.url, 'base64')); ms.push(r.ms); next++;
      if (mode !== 'clip') console.log(path.basename(j.file), Math.round(r.ms), 'ms');
    }
  } finally { if (browser) await browser.close(); unlock(); }
  if (next < jobs.length) await sleep(6000);
}
server.close();
const sorted = [...ms].sort((a, b) => a - b);
console.log(`${ms.length} frames ${W}x${H} x${samples}: median ${(sorted[ms.length >> 1] / 1000).toFixed(2)} s, max ${(sorted[ms.length - 1] / 1000).toFixed(2)} s`);
if (mode === 'clip' && !which) {
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-framerate', '30', '-i', path.join(framesDir, 'f_%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', path.join(OUT, 'wreath_poses.mp4')]);
  console.log('mp4', r.status === 0 ? path.join(OUT, 'wreath_poses.mp4') : String(r.stderr));
}
