// Stills of the cast. Hold agency/workspace/gpu.lock while running it (see CONTRACT.md).
//   node cast_test.mjs [--sheets 1,2,3] [--samples 24] [--tile <sheet>:<label>]   -> agency/workspace/space_series/ep1/cast/
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { createRequire } from 'node:module'; import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2), opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const OUT = path.resolve(opt('--out', path.join(HERE, '../../workspace/space_series/ep1/cast'))); fs.mkdirSync(OUT, { recursive: true });
const want = opt('--sheets', '1,2,3,4').split(',').map(Number), samples = +opt('--samples', 16), only = opt('--tile', ''), K = +opt('--scale', 1), clip = opt('--clip', '');
setTimeout(() => { console.log('time limit'); process.exit(3); }, 230000).unref();

const half = { lid: 1 }, eye = (l, r) => [{ ...l }, { ...r }], both = (o) => [{ ...o }, { ...o }];
const hat = (tip) => ({ on: true, tip });

// ---------------------------------------------------------------- sheet 1: turnarounds
const views = [['front', 0], ['three-quarter', 0.70], ['side', Math.PI / 2], ['back', Math.PI]];
const turn = (name, label, extra = {}) => views.map(([v, az]) => ({ label: `${label} ${v}`, actors: { [name]: { at: [0, 0, 0], pose: extra } }, az, look: [0, 0.73, 0], span: 1.70, w: 620, h: 680 }));
const s1 = [...turn('lead', 'lead'), ...turn('suit', 'suit', { awake: 1 }), ...turn('kid', 'child')];

// ---------------------------------------------------------------- sheet 2: the lead's acting poses, taken from acting.js
const P = (label, beat, o = {}, pose = {}, extra = {}) => ({ label, keep: true, actors: { lead: { at: [0, 0, 0], act: { beat, ...extra }, pose } }, look: [0, 0.84, 0], span: 1.90, w: 700, h: 700, az: 0.16, ...o });
const s2 = [
  P('neutral', { pose: 'neutral' }),
  P('wink', { pose: 'wink' }),
  P('shock: stretch, mittens open', { pose: 'shock' }),
  P('eyes slid round the back (front camera)', { pose: 'neutral' }, {}, { eyes: eye({ az: -2.5, lid: 0.85 }, { az: 2.4, lid: 0.85 }), keep: 0.16 }),
  P('the same, from behind', { pose: 'neutral' }, { az: Math.PI + 0.22, keep: false }, { eyes: eye({ az: -2.45, lid: 0.85 }, { az: 2.45, lid: 0.85 }) }),
  P('one eye knocked round, dented', { pose: 'neutral' }, { az: -0.30, el: 0.2, keep: false }, { eyes: eye({ az: -1.25, lid: 0.15, el: -0.2 }, { az: 0.36, lid: 0.1, scale: 0.9, tilt: 0.35 }), dent: 1, headTilt: -0.14, lean: 0.07, hat: hat(0.5) }),
  P('smug: head back, chest out', { pose: 'smug' }, { az: 0.45 }),
  { label: 'arm across him, from the front', keep: true, w: 700, h: 700, look: [0.34, 0.72, 0], span: 2.10, az: 0.0, el: 0.10, actors: {
    lead: { at: [0, 0, 0], act: { beat: { pose: 'arm', world: 1, h1: [1.055, 0.21, 0.09], via: [null, [0.83, 0.245, 0.315]], mitt: ['rest', 'flat'], avoid: [{ x: 0.87, y: 0.18, z: -0.02, r: 0.19 }, { x: 0.87, y: 0.56, z: -0.02, r: 0.265 }] } } },
    suit: { at: [0.87, 0, -0.02], pose: { awake: 0, yaw: -0.1 } } } },
  P('eyes shut', { pose: 'shut' }),
  P('tender look down', { pose: 'tender' }),
  P('hug: cake, icing, hat', { pose: 'hug' }, { cake: [0, 0.43, 0.50] }, { icing: 1, hat: hat(0.22) }),
  P('grip and reach', { pose: 'reach' }),
];

// ---------------------------------------------------------------- sheet 3
const S = (label, pose, o = {}) => ({ label, actors: { suit: { at: [0, 0, 0], pose } }, look: [0, 0.48, 0], span: 1.18, w: 700, h: 700, az: 0.18, ...o });
const bench = { x: -0.55, sx: 0.80 };
const rel = [bench.sx - bench.x, 0, -0.02], far = Math.sign(rel[0]);
const across = { world: 1, h1: [rel[0] + 0.185 * far, 0.21, rel[2] + 0.11], via: [null, [rel[0] - 0.04, 0.245, rel[2] + 0.335]], mitt: ['rest', 'flat'],
  avoid: [{ x: rel[0], y: 0.18, z: rel[2], r: 0.19 }, { x: rel[0], y: 0.56, z: rel[2], r: 0.265 }, { x: rel[0], y: 0.88, z: rel[2], r: 0.12 }] };
const s3 = [
  S('suit: empty (awake 0)', { awake: 0, hat: hat() }),
  S('suit: awake', { awake: 1, hat: hat() }),
  S('suit: winking', { awake: 1, hat: hat(), eyes: eye({}, { shut: 1 }), headTilt: 0.12, hands: [null, [0.34, 0.30, 0.12]] }),
  { label: 'front-on: lead left, suit right', bench: true, keep: true, w: 2100, h: 900, look: [0.08, 0.64, 0], span: 2.12, az: 0.0, el: 0.12, actors: {
    lead: { at: [bench.x, 0, 0], act: { beat: { pose: 'arm', ...across }, hat: { on: true, tip: 0.22 } } },
    suit: { at: [bench.sx, 0, -0.02], pose: { awake: 0, hat: hat(), yaw: -0.1 } } } },
];
// ---------------------------------------------------------------- sheet 4: close work
const C = (label, name, pose, o = {}) => ({ label, actors: { [name]: { at: [0, 0, 0], pose } }, look: [0, 0.74, 0], span: 1.0, w: 700, h: 700, az: 0.0, ...o });
const s4 = [
  C('breath', 'lead', {}, { look: [0.62, 0.90, 0], span: 0.62, puffs: [{ age: 0.22, id: 1, life: 0.85 }] }),
  C('sigh', 'lead', {}, { look: [0.62, 0.90, 0], span: 0.62, puffs: [{ age: 0.75, id: 3, life: 0.9, kind: 'sigh' }] }),
  C('laugh', 'lead', {}, { look: [0.62, 0.90, 0], span: 0.62, puffs: [{ age: 0.32, id: 5, life: 0.9, kind: 'laugh' }] }),
  C('held breath', 'lead', {}, { look: [0.62, 0.90, 0], span: 0.62, puffs: [{ age: 0.30, id: 7, life: 0.9, kind: 'held' }] }),
  C('mittens: open and fist', 'lead', { hands: [[-0.30, 0.42, 0.70], [0.30, 0.42, 0.70]], mitt: ['open', 'fist'] }, { look: [0, 0.48, 0.75], span: 0.80, el: 0.3 }),
  C('mittens: cup and rest', 'lead', { hands: [[-0.30, 0.42, 0.70], [0.30, 0.42, 0.70]], mitt: ['cup', 'rest'] }, { look: [0, 0.48, 0.75], span: 0.80, el: 0.3 }),
  C('icing', 'lead', { icing: 1 }, { look: [0.05, 0.82, 0.2], span: 0.8, az: 0.25 }),
  C('hat on the cap', 'lead', { hat: hat(0.22), dent: 0 }, { look: [-0.1, 1.38, 0], span: 0.8, az: 0.3, el: 0.3 }),
  C('empty head, from the side', 'suit', { awake: 0 }, { az: -0.75, look: [0, 0.5, 0], span: 0.7 }),
  C('child', 'kid', {}, { az: 0.3, look: [0.05, 0.21, 0], span: 0.62 }),
];
const silCast = [['lead', {}], ['lead', { hat: hat(0.22) }], ['suit', { awake: 1, hat: hat() }], ['suit', { awake: 0 }], ['kid', {}]];

// ---------------------------------------------------------------- browser
function findPuppeteer() { const npx = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData/Local'), 'npm-cache/_npx');
  for (const d of fs.readdirSync(npx)) { const hf = path.join(npx, d, 'node_modules/hyperframes/package.json');
    if (fs.existsSync(hf) && JSON.parse(fs.readFileSync(hf, 'utf8')).version === '0.9.39' && fs.existsSync(path.join(npx, d, 'node_modules/puppeteer-core'))) return createRequire(hf).resolve('puppeteer-core'); }
  throw new Error('no hyperframes@0.9.39 with puppeteer-core in the npx cache'); }
function findChrome() { const base = path.join(os.homedir(), '.cache/hyperframes/chrome/chrome-headless-shell');
  for (const v of fs.readdirSync(base).sort().reverse()) { const exe = path.join(base, v, 'chrome-headless-shell-win64/chrome-headless-shell.exe'); if (fs.existsSync(exe)) return exe; } throw new Error('no headless Chrome'); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((q, r) => { const f = path.join(HERE, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(HERE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const puppeteer = (await import(pathToFileURL(findPuppeteer()).href)).default;
const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, protocolTimeout: 600000,
  args: ['--disable-dev-shm-usage', '--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=d3d11', '--window-size=1080,1920'] });
const times = [];
try {
  const page = await browser.newPage(); let failed = null;
  page.on('pageerror', (e) => { failed = e.message; console.log('pageerror', e.message); });
  page.on('console', (m) => { if (m.type() === 'error' || (/warn/.test(m.type()) && !/X4122|X4008|X3577|Program Info Log/.test(m.text()))) console.log('console.' + m.type(), m.text().slice(0, 1500)); });
  await page.goto(`http://127.0.0.1:${server.address().port}/cast_test.html`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 60000 });
  if (process.argv.includes('--measure')) { console.log('measure', JSON.stringify(await page.evaluate(() => window.__measure()))); await browser.close(); process.exit(0); }
  const info = await page.evaluate(() => window.__gl()); if (/swiftshader|software|basic render/i.test(info)) throw new Error('software renderer: ' + info);
  const still = async (job) => { const ms = await page.evaluate((j) => window.__still(j), { samples, ...job, w: Math.round(job.w * (job.flat ? 1 : K)), h: Math.round(job.h * (job.flat ? 1 : K)) }); times.push(ms); if (failed) throw new Error(failed); return ms; };
  const save = async (file, fn = () => window.__png()) => fs.writeFileSync(path.resolve(OUT, file), Buffer.from(await page.evaluate(fn), 'base64'));
  const grid = async (file, jobs, cols) => {
    const w = Math.round(jobs[0].w * K), h = Math.round(jobs[0].h * K); await page.evaluate((a, b) => window.__sheet(a, b), w * cols, h * Math.ceil(jobs.length / cols));
    for (let i = 0; i < jobs.length; i++) { await still(jobs[i]); await page.evaluate((x, y, l) => window.__paste(x, y, l), (i % cols) * w, Math.floor(i / cols) * h, jobs[i].label); }
    await save(file); };
  const shot8 = opt('--shot8', ''), at = opt('--at', '');
  const hold = opt('--hold', '');
  if (hold) { for (const t of hold.split(',')) { await page.evaluate((t, w, h, n) => window.__hold(t, w, h, n), +t, 540, 960, samples); if (failed) throw new Error(failed); await save(`hold_t${t}.png`, () => window.__tile()); } }
  else if (at) { for (const t of at.split(',')) { times.push(await page.evaluate((t, w, h, n) => window.__shot8(t, w, h, n), +t, 540, 960, samples)); if (failed) throw new Error(failed); await save(`shot8_t${t}.png`, () => window.__tile()); } }
  else if (shot8) { const [a, b] = shot8.split('-').map(Number), dir = path.join(OUT, 'shot8_frames'), t0 = Date.now(); fs.mkdirSync(dir, { recursive: true });
    for (let i = a; i <= b && Date.now() - t0 < 180000; i++) { const f = path.join(dir, `f_${String(i).padStart(4, '0')}.png`); if (fs.existsSync(f)) continue;
      times.push(await page.evaluate((t, w, h, n) => window.__shot8(t, w, h, n), 26.4 + i / 30, 540, 960, +opt('--clip-samples', 8))); if (failed) throw new Error(failed); await save(f, () => window.__tile()); } }
  else if (clip) {   // --clip a-b --frames-dir d : acting clip frames at 30 fps, 540 wide; existing frames are kept
    const [a, b] = clip.split('-').map(Number), dir = opt('--frames-dir', path.join(OUT, 'clip_frames')), t0 = Date.now(); fs.mkdirSync(dir, { recursive: true });
    for (let i = a; i <= b && Date.now() - t0 < 190000; i++) { const f = path.join(dir, `f_${String(i).padStart(4, '0')}.png`); if (fs.existsSync(f)) continue;
      times.push(await page.evaluate((t, w, h, n) => window.__clip(t, w, h, n), i / 30, 540, 540, +opt('--clip-samples', 8))); if (failed) throw new Error(failed);
      await save(f, () => window.__tile()); }
  } else if (only) {   // one still at full size: --tile <label substring>
    const job = [...s1, ...s2, ...s3, ...s4].find((j) => j.label.includes(only)); await still({ ...job, w: job.w * 2, h: job.h * 2 }); await save('tile.png', () => window.__tile());
  } else {
    if (want.includes(1)) await grid('sheet1_turnarounds.png', s1, 4);
    if (want.includes(2)) await grid('sheet2_acting.png', s2, 4);
    if (want.includes(4)) await grid('sheet4_close.png', s4, 4);
    if (want.includes(3)) {
      await page.evaluate((k) => window.__sheet(2100 * k, 2100 * k), K);
      for (let i = 0; i < 3; i++) { await still(s3[i]); await page.evaluate((x, l) => window.__paste(x, 0, l), i * 700 * K, s3[i].label); }
      await still(s3[3]); await page.evaluate((l, y) => window.__paste(0, y, l), s3[3].label, 700 * K);
      // silhouettes: one common scale, the lead with hat 80 px tall; shown true size and four times up
      await page.evaluate(() => { const c = document.querySelector('canvas'); });
      for (let i = 0; i < silCast.length; i++) {
        const [n, pose] = silCast[i], job = { flat: true, actors: { [n]: { at: [0, 0, 0], pose } }, az: 0, el: 0.05, look: [0, 0.82, 0], span: 1.68 * 100 / 80, w: 100, h: 100 };
        await still(job);
        await page.evaluate((x, k) => window.__paste(x, 1600 * k, '', 4 * k), i * 420 * K, K);
        await page.evaluate((x, y) => window.__paste(x, y, '', 1), (i * 420 + 150) * K, 2000 * K);
      }
      await save('sheet3_suit_pair_silhouettes.png');
    }
  }
} finally { await browser.close(); server.close(); }
console.log('stills', times.length, 'mean s', (times.reduce((a, b) => a + b, 0) / times.length / 1000).toFixed(2), 'max s', (Math.max(...times) / 1000).toFixed(2));
