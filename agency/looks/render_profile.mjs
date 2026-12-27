/* render_m3.mjs - runs profile_pic.html headlessly (HyperFrames headless Chrome, SwiftShader; puppeteer-core from the npx cache, as render_pixel3d.mjs does) and
   writes raw frames. three.js comes from the jsDelivr CDN at run time. Nothing is installed.
     node render_m3.mjs --cfg <cfg.json> --out <dir> [--frames 0-299]
   Writes <out>/M3_frames.bin (W*H*3 bytes per frame, 270x480), <out>/M3_info.json (per-frame info and timings). */
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { createRequire } from "node:module"; import { fileURLToPath, pathToFileURL } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2); const one = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const CFG = JSON.parse(fs.readFileSync(path.resolve(one("--cfg")), "utf8")); const OUT = path.resolve(one("--out", ".")); fs.mkdirSync(OUT, { recursive: true });
const W = 270, H = 270;
function findPuppeteer() {
  const npx = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData/Local"), "npm-cache/_npx");
  for (const d of fs.readdirSync(npx)) { const hf = path.join(npx, d, "node_modules/hyperframes/package.json");
    if (fs.existsSync(hf) && JSON.parse(fs.readFileSync(hf, "utf8")).version === "0.9.39" && fs.existsSync(path.join(npx, d, "node_modules/puppeteer-core"))) return createRequire(hf).resolve("puppeteer-core"); }
  throw new Error("no hyperframes@0.9.39 with puppeteer-core in the npx cache");
}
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
  page.on("pageerror", (e) => console.log("pageerror", e.message)); page.on("console", (m) => { if (["error", "warning"].includes(m.type())) console.log("console." + m.type(), m.text().slice(0, 600)); });
  await page.goto(`http://127.0.0.1:${port}/profile_pic.html`, { waitUntil: "load" }); await page.waitForFunction("window.__ready === true", { timeout: 90000 });
  const initRes = await page.evaluate(async (cfg) => await window.__init(cfg), CFG); console.log("init", JSON.stringify(initRes));
  const res = [];
  for (const o of CFG.shots) { const r = await page.evaluate((k) => window.__shot(k), o); fs.writeFileSync(path.join(OUT, `${o.name}.rgb`), Buffer.from(r.b64, "base64")); fs.writeFileSync(path.join(OUT, `${o.name}.bg`), Buffer.from(r.bg, "base64")); res.push({ name: o.name, info: r.info }); }
  fs.writeFileSync(path.join(OUT, "shots.json"), JSON.stringify(res)); console.log("done", res.length);
} finally { await browser.close(); server.close(); }
