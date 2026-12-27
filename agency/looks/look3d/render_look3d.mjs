/* Offline renderer for the look test (same headless-Chrome pattern as ../kitchen/render_kitchen.mjs; installs nothing).
     node render_look3d.mjs --out <dir> --frames 0-149|0,45,72 --samples N --scale 1|0.5 [--fps 30] [--cpu] --off key_shadow,ao,bloom,haze,mblur,dof,noise,env,steam,paint,decal,displacement,contact [--on caustics] [--shard i/n] [--force]
   Writes f_0000.png ..., times_*.json (renderer, ms per frame) and telemetry.json (5 s at --fps). Existing frames are skipped.
   Renders on the GPU (ANGLE D3D11) and refuses a software fallback; --cpu selects SwiftShader. --gpu is still accepted. */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { createRequire } from 'node:module'; import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2); const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const OUT = path.resolve(opt('--out', 'out')); fs.mkdirSync(OUT, { recursive: true });
const cfg = { samples: +opt('--samples', 4), scale: +opt('--scale', 0.5), fps: +opt('--fps', 30), off: (opt('--off', '') || '').split(',').filter(Boolean), on: (opt('--on', '') || '').split(',').filter(Boolean) };
const CPU = argv.includes('--cpu');
const crop = opt('--crop', ''); if (crop) cfg.crop = crop.split(',').map(Number);   // dev: x,y,w,h in 1080x1920 pixels
const frames = opt('--frames', '0').split(',').flatMap((s) => { const [a, b] = s.split('-').map(Number); return b === undefined ? [a] : Array.from({ length: b - a + 1 }, (_, i) => a + i); });
const [si, sn] = (opt('--shard', '0/1')).split('/').map(Number);
const name = (i) => path.join(OUT, `f_${String(i).padStart(4, '0')}.png`);
const todo = frames.filter((_, k) => k % sn === si).filter((i) => argv.includes('--force') || !fs.existsSync(name(i)));

function findPuppeteer() { const npx = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData/Local'), 'npm-cache/_npx');
  for (const d of fs.readdirSync(npx)) { const hf = path.join(npx, d, 'node_modules/hyperframes/package.json');
    if (fs.existsSync(hf) && JSON.parse(fs.readFileSync(hf, 'utf8')).version === '0.9.39' && fs.existsSync(path.join(npx, d, 'node_modules/puppeteer-core'))) return createRequire(hf).resolve('puppeteer-core'); }
  throw new Error('no hyperframes@0.9.39 with puppeteer-core in the npx cache'); }
function findChrome() { const base = path.join(os.homedir(), '.cache/hyperframes/chrome/chrome-headless-shell');
  for (const v of fs.readdirSync(base).sort().reverse()) { const exe = path.join(base, v, 'chrome-headless-shell-win64/chrome-headless-shell.exe'); if (fs.existsSync(exe)) return exe; } throw new Error('no headless Chrome'); }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
const server = http.createServer((q, r) => { const f = path.join(HERE, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(HERE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const puppeteer = (await import(pathToFileURL(findPuppeteer()).href)).default;
const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, protocolTimeout: 1800000,
  args: ['--disable-dev-shm-usage', '--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', ...(CPU ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11']), '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--window-size=1080,1920'] });
try {
  const page = await browser.newPage(); let failed = false;
  page.on('pageerror', (e) => { failed = true; console.log('pageerror', e.message); });
  page.on('console', (m) => {
    if (!['error', 'warning', 'warn'].includes(m.type())) return;
    // the HLSL compiler's harmless precision notes are dropped line by line; anything else in the same log is kept
    let text = m.text().replace(/\0/g, '');
    if (/Program Info Log/.test(text) || /warning X\d{4}/.test(text)) {
      const kept = text.split('\n').filter((l) => !/warning X(4122|4008|3577)\b/.test(l) && l.trim());
      if (!kept.some((l) => !/^THREE\.WebGLProgram: Program Info Log:\s*$/.test(l))) return;
      text = kept.join('\n'); }
    console.log('console.' + m.type(), text.slice(0, 1200));
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 120000 });
  let a = Date.now(); const info = await page.evaluate((c) => window.__init(c), cfg); console.log('init', JSON.stringify(info), ((Date.now() - a) / 1000).toFixed(1) + 's');
  if (!CPU && /swiftshader|software|basic render|llvmpipe/i.test(info.renderer)) throw new Error('GPU asked for, software renderer obtained: ' + info.renderer);
  if (si === 0 && !cfg.crop) fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(await page.evaluate((n) => window.__telemetry(n), Math.round(5 * cfg.fps))));
  const times = {};
  for (const i of todo) {
    a = Date.now(); const b64 = await page.evaluate((k) => window.__frame(k), i); times[i] = Date.now() - a;
    fs.writeFileSync(name(i) + '.tmp', Buffer.from(b64, 'base64')); fs.renameSync(name(i) + '.tmp', name(i));
    console.log('frame', i, times[i], 'ms');
    fs.writeFileSync(path.join(OUT, `times_${si}of${sn}_${process.pid}.json`), JSON.stringify({ cfg, renderer: info.renderer, ms: times }));
    if (failed) break;
  }
} finally { await browser.close(); server.close(); }
