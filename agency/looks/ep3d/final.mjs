/* Final-quality renderer (final.html) in headless Chrome on the GPU; same pattern as animatic.mjs; installs nothing.
   node final.mjs --shots <shots.js> --out <dir> [--stills 9.6,10.2] [--clip 9.0-10.5] [--samples 16] [--holes 2] [--budget 200] [--cap] [--tag x]
   --stills writes still_<t>.png. --clip renders 60 fps frames to <dir>/frames_<a>/ (existing ones are skipped) and, when all
   are there, encodes clip_<a>_<b>.mp4. Stops cleanly after --budget seconds of GPU time (exit code 3: run again).
   Takes agency/workspace/gpu.lock before opening Chrome, closes Chrome, then releases it. */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { createRequire } from 'node:module'; import { fileURLToPath, pathToFileURL } from 'node:url'; import { execFileSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..'), FPS = 60;
const argv = process.argv.slice(2), opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d), has = (k) => argv.includes(k);
const SHOTS = path.resolve(opt('--shots')), OUT = path.resolve(opt('--out', 'final_out')); fs.mkdirSync(OUT, { recursive: true });
const BUDGET = +opt('--budget', 200) * 1000, cfg = { samples: +opt('--samples', 16), holes: +opt('--holes', 2), cap: has('--cap') };
const rel = (p) => '/' + path.relative(ROOT, p).split(path.sep).join('/');
const tag = opt('--tag', '');

const jobs = [];
for (const t of (opt('--stills', '') || '').split(',').filter(Boolean)) jobs.push({ t: +t, file: path.join(OUT, `still_${t}${tag}.png`), type: 'image/png' });
let clip = null;
if (has('--clip')) {
  const [a, b] = opt('--clip').split('-').map(Number), dir = path.join(OUT, `frames_${a}`); fs.mkdirSync(dir, { recursive: true });
  clip = { a, b, dir, n: Math.round((b - a) * FPS) };
  for (let i = 0; i < clip.n; i++) jobs.push({ t: a + i / FPS, file: path.join(dir, `f_${String(i).padStart(4, '0')}.jpg`), type: 'image/jpeg' });
}
const todo = jobs.filter((j) => (clip && !has('--force') ? !fs.existsSync(j.file) : true));

function findPuppeteer() { const npx = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData/Local'), 'npm-cache/_npx');
  for (const d of fs.readdirSync(npx)) { const hf = path.join(npx, d, 'node_modules/hyperframes/package.json');
    if (fs.existsSync(hf) && JSON.parse(fs.readFileSync(hf, 'utf8')).version === '0.9.39' && fs.existsSync(path.join(npx, d, 'node_modules/puppeteer-core'))) return createRequire(hf).resolve('puppeteer-core'); }
  throw new Error('no hyperframes@0.9.39 with puppeteer-core in the npx cache'); }
function findChrome() { const base = path.join(os.homedir(), '.cache/hyperframes/chrome/chrome-headless-shell');
  for (const v of fs.readdirSync(base).sort().reverse()) { const exe = path.join(base, v, 'chrome-headless-shell-win64/chrome-headless-shell.exe'); if (fs.existsSync(exe)) return exe; } throw new Error('no headless Chrome'); }

let left = todo.length;
if (todo.length) {
  const LOCK = path.join(ROOT, 'workspace/gpu.lock'); let held = false;
  const release = () => { if (held) { held = false; try { fs.rmdirSync(LOCK); } catch {} } };
  process.on('exit', release); for (const s of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(s, () => process.exit(1));
  for (let waited = 0; ; waited += 3) { try { fs.mkdirSync(LOCK); held = true; break; } catch (e) { if (e.code !== 'EEXIST') throw e; if (waited > 540) throw new Error('gpu.lock busy for 9 minutes'); await new Promise((r) => setTimeout(r, 3000)); } }
  const t0 = Date.now();
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
  const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const puppeteer = (await import(pathToFileURL(findPuppeteer()).href)).default;
  const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, protocolTimeout: 200000,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
  try {
    const page = await browser.newPage(); let failed = '';
    page.on('pageerror', (e) => { failed = e.message; console.log('pageerror', e.message); });
    page.on('console', (m) => { if (m.type() === 'error') { const x = m.text().split('\n').filter((l) => !/warning X\d{4}/.test(l)).join('\n'); console.log('console.error', x.slice(0, 900)); } });
    await page.goto(`http://127.0.0.1:${server.address().port}${rel(path.join(HERE, 'final.html'))}?shots=${encodeURIComponent(rel(SHOTS))}`, { waitUntil: 'load' });
    await page.waitForFunction('window.__ready === true', { timeout: 90000 });
    const err = await page.evaluate(() => window.__errors); if (err) console.log('parts failed:', err);
    console.log('init', ((Date.now() - t0) / 1000).toFixed(1), 's');
    let longest = 0;
    for (const j of todo) {
      if (Date.now() - t0 + longest > BUDGET) break;
      const a = Date.now();
      const { b64, ms } = await page.evaluate((t, c) => window.__frame(t, c), j.t, { ...cfg, type: j.type });
      if (failed) throw new Error(failed);
      fs.writeFileSync(j.file + '.tmp', Buffer.from(b64, 'base64')); fs.renameSync(j.file + '.tmp', j.file);
      const took = Date.now() - a; if (todo.length - left > 0) longest = Math.max(longest, took); left--;
      if (j.type === 'image/png' || left % 15 === 0) console.log('t', j.t.toFixed(3), (took / 1000).toFixed(2), 's', JSON.stringify(Object.fromEntries(Object.entries(ms).map(([k, v]) => [k, Math.round(v)]))));
    }
  } finally { await browser.close(); server.close(); release(); }
  console.log('rendered', todo.length - left, 'left', left, 'lock held', ((Date.now() - t0) / 1000).toFixed(0), 's');
}
if (left) process.exitCode = 3;
else if (clip) {
  const file = path.join(OUT, `clip_${clip.a}_${clip.b}.mp4`);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-framerate', String(FPS), '-i', path.join(clip.dir, 'f_%04d.jpg'), '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file], { stdio: 'inherit' });
  console.log('encoded', file);
}
