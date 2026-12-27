/* render_kitchen.mjs - runs kitchen.html headlessly (HyperFrames headless Chrome + puppeteer-core from the npx cache, as render_m3.mjs does; nothing is installed).
     node render_kitchen.mjs --cfg <cfg.json> --jobs <jobs.json> --out <dir>
   jobs.json = [{cam, t, ox, glow, ids, camx, steam}, ...]; writes <out>/frames.bin (270*480*3 bytes per job), <out>/info.json, and <out>/ids_<n>.bin for jobs asking for ids. */
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { createRequire } from "node:module"; import { fileURLToPath, pathToFileURL } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2); const one = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const CFG = JSON.parse(fs.readFileSync(path.resolve(one("--cfg")), "utf8")); const JOBS = JSON.parse(fs.readFileSync(path.resolve(one("--jobs")), "utf8")); const OUT = path.resolve(one("--out", ".")); fs.mkdirSync(OUT, { recursive: true });
const W = 270, H = 480;
function findPuppeteer() { const npx = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData/Local"), "npm-cache/_npx");
  for (const d of fs.readdirSync(npx)) { const hf = path.join(npx, d, "node_modules/hyperframes/package.json");
    if (fs.existsSync(hf) && JSON.parse(fs.readFileSync(hf, "utf8")).version === "0.9.39" && fs.existsSync(path.join(npx, d, "node_modules/puppeteer-core"))) return createRequire(hf).resolve("puppeteer-core"); }
  throw new Error("no hyperframes@0.9.39 with puppeteer-core in the npx cache"); }
function findChrome() { const base = path.join(os.homedir(), ".cache/hyperframes/chrome/chrome-headless-shell");
  for (const v of fs.readdirSync(base).sort().reverse()) { const exe = path.join(base, v, "chrome-headless-shell-win64/chrome-headless-shell.exe"); if (fs.existsSync(exe)) return exe; } throw new Error("no headless Chrome"); }
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript" };
const server = http.createServer((q, r) => { const f = path.join(HERE, decodeURIComponent(new URL(q.url, "http://x").pathname));
  if (!f.startsWith(HERE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r); });
await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); const port = server.address().port;
const puppeteer = (await import(pathToFileURL(findPuppeteer()).href)).default;
const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true,
  args: ["--disable-dev-shm-usage", "--enable-webgl", "--ignore-gpu-blocklist", "--use-gl=angle", "--use-angle=swiftshader", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--window-size=432,768"] });
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("pageerror", e.message)); page.on("console", (m) => { if (["error", "warning"].includes(m.type())) console.log("console." + m.type(), m.text().slice(0, 800)); });
  await page.goto(`http://127.0.0.1:${port}/kitchen.html`, { waitUntil: "load" }); await page.waitForFunction("window.__ready === true", { timeout: 90000 });
  const t_init = Date.now(); const initRes = await page.evaluate(async (cfg) => await window.__init(cfg), CFG); console.log("init", JSON.stringify(initRes), ((Date.now() - t_init) / 1000).toFixed(1) + "s");
  const fd = fs.openSync(path.join(OUT, "frames.bin"), "w"); const infos = [], ms = []; const t0 = Date.now();
  for (let i = 0; i < JOBS.length; i++) {
    const a = Date.now(); const r = await page.evaluate((j) => window.__frame(j), JOBS[i]); ms.push(Date.now() - a);
    const buf = Buffer.from(r.b64, "base64"); if (buf.length !== W * H * 3) throw new Error("bad frame size " + buf.length);
    fs.writeSync(fd, buf); r.info.ms = ms[ms.length - 1]; infos.push(r.info); if (r.ids) fs.writeFileSync(path.join(OUT, `ids_${i}.bin`), Buffer.from(r.ids, "base64"));
  }
  fs.closeSync(fd); const total = (Date.now() - t0) / 1000; const s = [...ms].sort((x, y) => x - y);
  fs.writeFileSync(path.join(OUT, "info.json"), JSON.stringify({ infos, total_s: total, ms_median: s[Math.floor(s.length / 2)], ms_mean: total * 1000 / JOBS.length, init_s: (Date.now() - t_init) / 1000 }));
  console.log("done", JOBS.length, "frames", total.toFixed(1), "s", (total * 1000 / JOBS.length).toFixed(0), "ms/frame");
} finally { await browser.close(); server.close(); }
