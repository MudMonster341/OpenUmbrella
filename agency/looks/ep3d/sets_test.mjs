// Stills of the sets and props. It takes agency/workspace/gpu.lock itself, and gives up the browser before 4 minutes.
//   node sets_test.mjs [--only cab,tug34,...] [--scale 1] [--samples 12]   -> agency/workspace/space_series/ep1/sets/
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { createRequire } from 'node:module'; import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..');
const argv = process.argv.slice(2), opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const OUT = path.join(HERE, '../../workspace/space_series/ep1/sets'); fs.mkdirSync(OUT, { recursive: true });
const LOCK = path.join(HERE, '../../workspace/gpu.lock');
const scale = +opt('--scale', 1), samples = +opt('--samples', 12), only = opt('--only', '').split(',').filter(Boolean);

const J = (name, scene, pos, look, mm, w = 540, h = 960, x = {}) => ({ name, scene, pos, look, mm, w, h, ...x });
const jobs = [
  J('cab', 'cab', [0.05, 1.0, 4.9], [0.05, 1.0, 0], 35),
  J('cab_wide', 'cab', [1.6, 2.6, 6.2], [0, 0.6, 0], 40, 900, 900),
  J('tug_34', 'tug', [5.2, 2.2, 6.4], [0, 0.55, 0], 55, 900, 900),
  J('tug_side', 'tug', [-8.6, 0.6, 0.2], [0, 0.6, 0], 55, 900, 900),
  J('tug_back', 'tug', [-3.6, -1.2, -7.2], [0, 0.5, 0], 55, 900, 900),
  J('tug_above', 'tug', [1.5, 12, 9], [0, 0, 0], 50, 540, 960, { pose: { beacon: 0 } }),
  J('beacon', 'tug', [2, 34, 22], [0, 0, 0], 30, 540, 960, { pose: { beacon: 1 }, town: 200 }),
  J('house', 'house', [0.9, 0.35, 6.4], [0, 0.42, 0], 62, 760, 960),
  J('house_front', 'house', [0, 0, 5.2], [0, 0.0, 0], 70, 760, 760),
  J('town_down', 'town', [0, 16, 9], [0, -8, -12], 24, 540, 960, { town: 420, focus: [0, 4, -2], townOpts: { heroes: 4 } }),
  J('town_up', 'town', [0, -20, 14], [-4, 8, -30], 24, 540, 960, { town: 420, focus: [-1, -11, 0], townOpts: { heroes: 4 } }),
  J('cab_open', 'cab', [0.6, 1.5, 3.9], [0.4, 0.6, 0], 45, 700, 700, { pose: { belt: 1, lever: 0.55 }, town: 60 }),
  ...[1, 2, 3, 4, 5].map((v) => J('house_v' + v, 'house', [0.9, 0.35, 6.4], [0, 0.42, 0], 62, 380, 480, { variant: v })),
  J('props', 'props', [0.5, 1.7, 3.9], [0.05, 0.75, 0], 52, 960, 960),
  J('cab_b', 'cab', [0.05, 2.6, 5.2], [0.05, 1.11, 0], 35, 540, 960, { town: 200 }),
  J('suit_close', 'cab', [0.75, 1.35, 3.0], [0.91, 0.98, 0], 62, 640, 800, { town: 60 }),
  J('banner_back', 'props', [-0.3, 1.6, -2.6], [0, 1.45, 0], 45, 760, 420),
  J('house_v0', 'house', [0.9, 0.35, 6.4], [0, 0.42, 0], 62, 380, 480, { variant: 0 }),
].filter((j) => !only.length || only.includes(j.name));

function findPuppeteer() { const npx = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData/Local'), 'npm-cache/_npx');
  for (const d of fs.readdirSync(npx)) { const hf = path.join(npx, d, 'node_modules/hyperframes/package.json');
    if (fs.existsSync(hf) && JSON.parse(fs.readFileSync(hf, 'utf8')).version === '0.9.39' && fs.existsSync(path.join(npx, d, 'node_modules/puppeteer-core'))) return createRequire(hf).resolve('puppeteer-core'); }
  throw new Error('no hyperframes@0.9.39 with puppeteer-core in the npx cache'); }
function findChrome() { const base = path.join(os.homedir(), '.cache/hyperframes/chrome/chrome-headless-shell');
  for (const v of fs.readdirSync(base).sort().reverse()) { const exe = path.join(base, v, 'chrome-headless-shell-win64/chrome-headless-shell.exe'); if (fs.existsSync(exe)) return exe; } throw new Error('no headless Chrome'); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const puppeteer = (await import(pathToFileURL(findPuppeteer()).href)).default;

const waitFrom = Date.now();
for (;;) { try { fs.mkdirSync(LOCK); break; } catch { if (Date.now() - waitFrom > 450000) { console.log('gpu.lock still held, giving up'); process.exit(2); } await new Promise((ok) => setTimeout(ok, 3000)); } }
let browser;
try {
  const from = Date.now();
  browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, protocolTimeout: 180000,
    args: ['--disable-dev-shm-usage', '--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=d3d11', '--window-size=1080,1920'] });
  const page = await browser.newPage(); let failed = null;
  page.on('pageerror', (e) => { failed = e.message; console.log('pageerror', e.message); });
  page.on('console', (m) => { if (m.type() === 'error' || (/warn/.test(m.type()) && !/X4122|X4008|X3577|Program Info Log/.test(m.text()))) console.log('console.' + m.type(), m.text().slice(0, 900)); });
  await page.goto(`http://127.0.0.1:${server.address().port}/ep3d/sets_test.html`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 60000 });
  for (const j of jobs) {
    if (Date.now() - from > 190000) { console.log('time budget spent, not rendered from', j.name); break; }
    const info = await page.evaluate((job) => window.__still(job), { ...j, samples, w: Math.round(j.w * scale), h: Math.round(j.h * scale) });
    if (failed) throw new Error(failed);
    fs.writeFileSync(path.join(OUT, j.name + '.png'), Buffer.from(await page.evaluate(() => window.__png()), 'base64'));
    if (j.name === 'tug_34') fs.writeFileSync(path.join(OUT, 'tug_100px.png'), Buffer.from(await page.evaluate(() => window.__shrink(100, 100)), 'base64'));
    console.log(j.name, JSON.stringify(info));
  }
} finally { await browser?.close(); server.close(); fs.rmdirSync(LOCK); }
