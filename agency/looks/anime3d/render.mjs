/* Offline renderer (same headless-Chrome pattern as ../ep3d; installs nothing). Shares one graphics chip through
   agency/workspace/gpu.lock, closes the browser before giving it back and never holds it much over 3 minutes.
     node render.mjs --out <dir> (--times 1,2.6 | --range 0:8) [--fps 30] [--scale 0.3333] [--samples 3] [--force] */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { createRequire } from 'node:module'; import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.dirname(HERE), LOCK = path.resolve(HERE, '../../workspace/gpu.lock');
const argv = process.argv.slice(2), opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const OUT = path.resolve(opt('--out', 'out')); fs.mkdirSync(OUT, { recursive: true });
const cfg = { scale: +opt('--scale', 0.3333), samples: +opt('--samples', 3), fps: +opt('--fps', 30), clip: opt('--clip', ''), big: argv.includes('--big') ? 1 : 0 };
let jobs;
if (argv.includes('--times')) jobs = opt('--times').split(',').map((x) => ({ t: +x, name: `t_${(+x).toFixed(3)}.png` }));
else { const [a, b] = opt('--range', cfg.clip === 'stop' ? '0:4' : cfg.clip === 'shot5' ? '0:5' : '0:8').split(':').map(Number); jobs = []; for (let i = Math.round(a * cfg.fps); i < Math.round(b * cfg.fps); i++) jobs.push({ t: i / cfg.fps, name: `f_${String(i).padStart(4, '0')}.png` }); }
if (!argv.includes('--force')) jobs = jobs.filter((j) => !fs.existsSync(path.join(OUT, j.name)));
function findPuppeteer() { const npx = path.join(process.env.LOCALAPPDATA, 'npm-cache/_npx');
  for (const d of fs.readdirSync(npx)) { const hf = path.join(npx, d, 'node_modules/hyperframes/package.json');
    if (fs.existsSync(hf) && fs.existsSync(path.join(npx, d, 'node_modules/puppeteer-core'))) return createRequire(hf).resolve('puppeteer-core'); }
  throw new Error('no puppeteer-core'); }
function findChrome() { const base = path.join(os.homedir(), '.cache/hyperframes/chrome/chrome-headless-shell');
  for (const v of fs.readdirSync(base).sort().reverse()) { const exe = path.join(base, v, 'chrome-headless-shell-win64/chrome-headless-shell.exe'); if (fs.existsSync(exe)) return exe; } throw new Error('no headless Chrome'); }
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'text/javascript' }); fs.createReadStream(f).pipe(r); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const puppeteer = (await import(pathToFileURL(findPuppeteer()).href)).default;
let held = false; const unlock = () => { if (held) { try { fs.rmdirSync(LOCK); } catch {} held = false; } };
process.on('exit', unlock); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'uncaughtException', 'unhandledRejection']) process.on(s, (e) => { unlock(); console.error(e); process.exit(1); });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const statsFile = path.join(OUT, `stats_${cfg.fps}.json`), stats = fs.existsSync(statsFile) ? JSON.parse(fs.readFileSync(statsFile, 'utf8')) : {};
let i = 0;
while (i < jobs.length) {
  for (;;) { try { fs.mkdirSync(LOCK); held = true; break; } catch { await sleep(3000); } }
  const t0 = Date.now(); let browser;
  try {
    browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, protocolTimeout: 150000,
      args: ['--disable-dev-shm-usage', '--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
    const page = await browser.newPage(); let failed = '';
    page.on('pageerror', (e) => { failed = e.message; console.log('pageerror', e.message); });
    page.on('console', (m) => { const x = m.text(); if ((m.type() === 'error' || /warn/.test(m.type())) && !/X4122|X4008|X3577|X3571/.test(x)) console.log('console', x.slice(0, 1500)); });
    await page.goto(`http://127.0.0.1:${server.address().port}/anime3d/${cfg.clip === 'shot5' ? 'shot5' : 'index'}.html`, { waitUntil: 'load' });
    await page.waitForFunction('window.__ready === true', { timeout: 60000 });
    const gpu = await page.evaluate((c) => window.__init(c), cfg);
    if (/swiftshader|software|basic render/i.test(gpu)) throw new Error('software renderer: ' + gpu);
    console.log('open', gpu, ((Date.now() - t0) / 1000).toFixed(1) + 's');
    while (i < jobs.length && Date.now() - t0 < 160000) {
      const j = jobs[i], a = Date.now(), r = await page.evaluate((t) => window.__frame(t), j.t), ms = Date.now() - a;
      if (failed) throw new Error(failed);
      fs.writeFileSync(path.join(OUT, j.name), Buffer.from(r.url, 'base64'));
      stats[j.name] = { t: j.t, ms, clip: +r.clip.toFixed(3), lum: +r.lum.toFixed(4) };
      if (jobs.length < 40 || i % 30 === 0) console.log(j.name, ms, 'ms clip', r.clip.toFixed(2), 'lum', r.lum.toFixed(3));
      i++;
    }
  } finally { if (browser) await browser.close(); unlock(); fs.writeFileSync(statsFile, JSON.stringify(stats)); }
  if (i < jobs.length) await sleep(4000);
}
server.close();
console.log('done', jobs.length);
