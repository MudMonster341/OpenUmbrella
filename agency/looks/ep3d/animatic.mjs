/* Renders the animatic with headless Chrome on the GPU (same pattern as ../look3d/render_look3d.mjs; installs nothing).
   node animatic.mjs --shots <shots.js> --out <dir> [--frames a-b] [--encode name.mp4] [--sheet] [--stills] [--at 1.2,3.4] [--tmp dir] [--width 360] [--cast real|standin]
   Takes agency/workspace/gpu.lock before opening Chrome, closes Chrome, then releases it (on any exit). */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { createRequire } from 'node:module'; import { fileURLToPath, pathToFileURL } from 'node:url'; import { execFileSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..');
const argv = process.argv.slice(2), opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d), has = (k) => argv.includes(k);
const SHOTS = path.resolve(opt('--shots')), OUT = path.resolve(opt('--out', path.dirname(SHOTS))), FPS = 30;
const TMP = path.resolve(opt('--tmp', path.join(os.tmpdir(), 'ep3d_animatic'))); fs.mkdirSync(TMP, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
const rel = (p) => '/' + path.relative(ROOT, p).split(path.sep).join('/');

function findPuppeteer() { const npx = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData/Local'), 'npm-cache/_npx');
  for (const d of fs.readdirSync(npx)) { const hf = path.join(npx, d, 'node_modules/hyperframes/package.json');
    if (fs.existsSync(hf) && JSON.parse(fs.readFileSync(hf, 'utf8')).version === '0.9.39' && fs.existsSync(path.join(npx, d, 'node_modules/puppeteer-core'))) return createRequire(hf).resolve('puppeteer-core'); }
  throw new Error('no hyperframes@0.9.39 with puppeteer-core in the npx cache'); }
function findChrome() { const base = path.join(os.homedir(), '.cache/hyperframes/chrome/chrome-headless-shell');
  for (const v of fs.readdirSync(base).sort().reverse()) { const exe = path.join(base, v, 'chrome-headless-shell-win64/chrome-headless-shell.exe'); if (fs.existsSync(exe)) return exe; } throw new Error('no headless Chrome'); }

if (has('--encode')) {
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-framerate', String(FPS), '-i', path.join(TMP, 'frames', 'f_%04d.jpg'), '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(OUT, opt('--encode'))], { stdio: 'inherit' });
  process.exit(0);
}

const LOCK = path.join(ROOT, 'workspace/gpu.lock'); let held = false;
const release = () => { if (held) { held = false; try { fs.rmdirSync(LOCK); } catch {} } };
process.on('exit', release); for (const s of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(s, () => process.exit(1));
// GPU_LOCK_HELD=1: the calling shell made the lock and releases it from its own EXIT trap
for (let waited = 0; !process.env.GPU_LOCK_HELD; waited += 3) { try { fs.mkdirSync(LOCK); held = true; break; } catch (e) { if (e.code !== 'EEXIST') throw e; if (waited > 540) throw new Error('gpu.lock busy for 9 minutes'); await new Promise((r) => setTimeout(r, 3000)); } }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const puppeteer = (await import(pathToFileURL(findPuppeteer()).href)).default;
const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, protocolTimeout: 600000,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
const t0 = Date.now();
try {
  const page = await browser.newPage(); let failed = '';
  page.on('pageerror', (e) => { failed = e.message; console.log('pageerror', e.message); });
  page.on('console', (m) => { if (m.type() === 'error') console.log('console.error', m.text().slice(0, 600)); });
  await page.goto(`http://127.0.0.1:${server.address().port}${rel(path.join(HERE, 'animatic.html'))}?shots=${encodeURIComponent(rel(SHOTS))}&cast=${opt('--cast', 'real')}&w=${opt('--width', '360')}`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 60000 });
  const { dur, beats, stills } = await page.evaluate(() => ({ dur: window.__duration, beats: window.__beats, stills: window.__stills }));
  const shoot = async (t, file, label) => { const b = await page.evaluate((a, l) => window.__frame(a, l), t, label || ''); fs.writeFileSync(file, Buffer.from(b, 'base64')); if (failed) throw new Error(failed); };
  const ff = (args) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...args], { stdio: 'inherit' });
  const tile = async (list, file, cols) => {   // list: [[t, label]]
    const d = path.join(TMP, 'tile'); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d);
    for (let i = 0; i < list.length; i++) await shoot(list[i][0], path.join(d, `t_${String(i).padStart(3, '0')}.jpg`), list[i][1]);
    ff(['-framerate', '1', '-i', path.join(d, 't_%03d.jpg'), '-vf', `scale=270:480:flags=lanczos,tile=${cols}x${Math.ceil(list.length / cols)}:padding=4:color=white`, '-frames:v', '1', '-q:v', '3', file]);
  };
  if (has('--at')) await tile(opt('--at').split(',').map((s) => [+s, (+s).toFixed(2)]), path.join(TMP, opt('--name', 'at.jpg')), +opt('--cols', 6));
  if (has('--sheet')) {
    const per = 30;
    for (let k = 0; k * per < beats.length; k++) await tile(beats.slice(k * per, (k + 1) * per).map((b) => [b[1], `${b[0].toFixed(1)} ${b[2]}`]), path.join(OUT, `contact_sheet_${k + 1}.jpg`), 6);
  }
  if (has('--stills')) { const d = path.join(OUT, 'stills'); fs.mkdirSync(d, { recursive: true }); for (let i = 0; i < stills.length; i++) await shoot(stills[i], path.join(d, `still_${String(i + 1).padStart(2, '0')}.jpg`)); }
  if (has('--frames')) {   // one chunk of the film: frames stay in TMP for --encode
    const d = path.join(TMP, 'frames'); fs.mkdirSync(d, { recursive: true });
    const [a, b] = opt('--frames').split('-').map(Number), n = Math.round(dur * FPS);
    for (let i = a; i <= Math.min(b, n - 1); i++) await shoot(i / FPS, path.join(d, `f_${String(i).padStart(4, '0')}.jpg`));
  }
  console.log('cast', await page.evaluate(() => window.__cast || 'standins' + (window.__castError ? ' (' + window.__castError + ')' : '')), '- done in', ((Date.now() - t0) / 1000).toFixed(1), 's; tmp', TMP);
} finally { await browser.close(); server.close(); release(); }
