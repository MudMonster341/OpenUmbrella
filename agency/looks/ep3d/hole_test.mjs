/* Stills of the hole with our installed headless Chrome (installs nothing).
     node hole_test.mjs '<json list of {name, ...shot options, scale, crop, samples, measure}>' [--out dir]
   Takes agency/workspace/gpu.lock, closes the browser before giving it back, and never holds it over about 3 minutes. */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { createRequire } from 'node:module'; import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), AGENCY = path.resolve(HERE, '../..'), LOCK = path.join(AGENCY, 'workspace/gpu.lock');
const argv = process.argv.slice(2), OUT = path.resolve(argv.includes('--out') ? argv[argv.indexOf('--out') + 1] : path.join(AGENCY, 'workspace/space_series/ep1/wreath'));
fs.mkdirSync(OUT, { recursive: true });
const jobs = JSON.parse(argv[0].endsWith('.json') ? fs.readFileSync(argv[0], 'utf8') : argv[0]);
function findPuppeteer() { const npx = path.join(process.env.LOCALAPPDATA, 'npm-cache/_npx');
  for (const d of fs.readdirSync(npx)) { const hf = path.join(npx, d, 'node_modules/hyperframes/package.json');
    if (fs.existsSync(hf) && fs.existsSync(path.join(npx, d, 'node_modules/puppeteer-core'))) return createRequire(hf).resolve('puppeteer-core'); }
  throw new Error('no puppeteer-core'); }
function findChrome() { const base = path.join(os.homedir(), '.cache/hyperframes/chrome/chrome-headless-shell');
  for (const v of fs.readdirSync(base).sort().reverse()) { const exe = path.join(base, v, 'chrome-headless-shell-win64/chrome-headless-shell.exe'); if (fs.existsSync(exe)) return exe; } throw new Error('no headless Chrome'); }
const server = http.createServer((q, r) => { const f = path.join(HERE, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(HERE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'text/javascript' }); fs.createReadStream(f).pipe(r); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const puppeteer = (await import(pathToFileURL(findPuppeteer()).href)).default;
let held = false; const unlock = () => { if (held) { try { fs.rmdirSync(LOCK); } catch {} held = false; } };
process.on('exit', unlock); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { unlock(); process.exit(1); });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
let i = 0, longest = 0;
while (i < jobs.length) {
  for (;;) { try { fs.mkdirSync(LOCK); held = true; break; } catch { await sleep(3000); } }
  const t0 = Date.now(); let browser;
  try {
    browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, protocolTimeout: 200000,
      args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
    // one page per canvas size; jobs of the same size share it
    const key = (j) => `${j.scale ?? 0.5}|${j.crop ?? ''}`, k0 = key(jobs[i]);
    const page = await browser.newPage(); let failed = '';
    page.on('pageerror', (e) => { failed = e.message; console.log('pageerror', e.message); });
    page.on('console', (m) => { const x = m.text(); if (m.type() === 'error' || (/warn/.test(m.type()) && !/X4122|X4008|X3577/.test(x))) console.log('console', x.slice(0, 1500)); });
    await page.goto(`http://127.0.0.1:${server.address().port}/hole_test.html`, { waitUntil: 'load' });
    await page.waitForFunction('window.__ready === true', { timeout: 60000 });
    const gpu = await page.evaluate((c) => window.__init(c), { scale: jobs[i].scale ?? 0.5, crop: jobs[i].crop });
    if (/swiftshader|software|basic render/i.test(gpu)) throw new Error('software renderer: ' + gpu);
    do {
      const j = jobs[i], o = await page.evaluate((x) => ({ ...window.FAR, ...x }), j), a = Date.now();
      if (j.measure) console.log(j.name, JSON.stringify(await page.evaluate((x) => window.__measure(x), o)));
      else { const r = await page.evaluate((x) => window.__shot(x), { samples: 8, ...o });
        fs.writeFileSync(path.join(OUT, `${j.name}.png`), Buffer.from(r.url, 'base64')); console.log(j.name, Math.round(r.ms), 'ms, clipped %', r.clippedPct); }
      if (failed) throw new Error(failed);
      longest = Math.max(longest, Date.now() - a); i++;
    } while (i < jobs.length && key(jobs[i]) === k0 && Date.now() - t0 + longest < 170000);
  } finally { if (browser) await browser.close(); unlock(); }
  if (i < jobs.length) await sleep(4000);
}
server.close();
