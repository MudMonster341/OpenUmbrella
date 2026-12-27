/* Picture-test stills for episode 2. Installs nothing; uses the headless Chrome the other tests use.
     node ep2_test.mjs [scale] [outDir] [name ...]
   Takes agency/workspace/gpu.lock only if it can make it, closes its own browser, removes only its own lock. */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { createRequire } from 'node:module'; import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), AGENCY = path.resolve(HERE, '../..'), LOCK = path.join(AGENCY, 'workspace/gpu.lock');
const scale = +(process.argv[2] ?? 0.4), OUT = path.resolve(process.argv[3] ?? path.join(AGENCY, 'workspace/space_series/ep2/test'));
const names = process.argv.length > 4 ? process.argv.slice(4) : ['B_proof', 'match_1', 'match_2', 'match_2_nomoon', 'last'];
fs.mkdirSync(OUT, { recursive: true });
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
let held = false, browser; const unlock = () => { if (held) { try { fs.rmdirSync(LOCK); } catch {} held = false; } };
process.on('exit', unlock); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { unlock(); process.exit(1); });
for (let n = 0; !held; n++) { try { fs.mkdirSync(LOCK); held = true; } catch { if (n > 160) throw new Error('lock busy'); await new Promise((ok) => setTimeout(ok, 3000)); } }
const kill = setTimeout(() => { console.log('timeout'); browser?.process()?.kill(); unlock(); process.exit(1); }, 200000);
try {
  browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, protocolTimeout: 180000,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
  const page = await browser.newPage(); let failed = '';
  page.on('pageerror', (e) => { failed = e.message; console.log('pageerror', e.message); });
  page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 1000)); });
  await page.goto(`http://127.0.0.1:${server.address().port}/ep2_test.html`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 60000 });
  const gpu = await page.evaluate((s) => window.__init(s), scale);
  if (/swiftshader|software|basic render/i.test(gpu)) throw new Error('software renderer: ' + gpu);
  const urls = [];
  for (const n of names) { const t = Date.now(), r = await page.evaluate((x) => window.__shot(x), n); if (failed) throw new Error(failed);
    urls.push(r.url); fs.writeFileSync(path.join(OUT, `${n}.png`), Buffer.from(r.url, 'base64')); console.log(n, Date.now() - t, 'ms', JSON.stringify(r.info)); }
  if (names.length === 5) fs.writeFileSync(path.join(OUT, 'phone.png'), Buffer.from(await page.evaluate((l) => window.__phone(l), urls), 'base64'));
} finally { clearTimeout(kill); if (browser) await browser.close(); unlock(); server.close(); }
