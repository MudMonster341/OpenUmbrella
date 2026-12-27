/* render_pixel3d.mjs - renders L3 (pixel3d.html) headlessly (HyperFrames headless Chrome, SwiftShader; puppeteer-core from the npx cache,
   as render_looks.mjs does). three.js comes from the jsDelivr CDN at run time. Nothing is installed.
     node render_pixel3d.mjs --cfg <cfg.json> --out <dir> [--frames 0-299] [--stills 147,258]
   cfg.json = { timeline, palette, sky:{w,h,M,b64}, sunX }. Writes <out>/L3.mp4 (216x384 raw -> 1080x1920 nearest) and still frames as raw .rgb. */
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { spawn } from "node:child_process"; import { createRequire } from "node:module"; import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2); const one = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const CFG = JSON.parse(fs.readFileSync(path.resolve(one("--cfg")), "utf8")); const OUT = path.resolve(one("--out", ".")); fs.mkdirSync(OUT, { recursive: true });
const [F0, F1] = one("--frames", "0-299").split("-").map(Number); const STILLS = one("--stills", "").split(",").filter(Boolean).map(Number); const NAME = one("--name", "L3");
const W = 216, H = 384;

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
  page.on("pageerror", (e) => console.log("pageerror", e.message)); page.on("console", (m) => { if (["error", "warning"].includes(m.type())) console.log("console." + m.type(), m.text().slice(0, 400)); });
  await page.goto(`http://127.0.0.1:${port}/pixel3d.html`, { waitUntil: "load" }); await page.waitForFunction("window.__ready === true", { timeout: 90000 });
  const initRes = await page.evaluate(async (cfg) => await window.__init(cfg), CFG); console.log("init", JSON.stringify(initRes));
  const ff = spawn("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${H}`, "-r", "60", "-i", "-", "-vf", "scale=1080:1920:flags=neighbor",
    "-c:v", "libx264", "-preset", "medium", "-crf", "14", "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart", path.join(OUT, `${NAME}.mp4`)], { stdio: ["pipe", "inherit", "inherit"] });
  const t0 = Date.now(), meta = {}, ms = [];
  for (let i = F0; i <= F1; i++) {
    const a = Date.now(); const r = await page.evaluate((k) => window.__frame(k), i); ms.push(Date.now() - a);
    const buf = Buffer.from(r.b64, "base64"); if (buf.length !== W * H * 3) throw new Error("bad frame size " + buf.length);
    if (!ff.stdin.write(buf)) await new Promise((ok) => ff.stdin.once("drain", ok));
    if (STILLS.includes(i)) { fs.writeFileSync(path.join(OUT, `${NAME}_f${i}.rgb`), buf); meta[i] = r.info; }
  }
  ff.stdin.end(); await new Promise((ok) => ff.on("close", ok));
  const total = (Date.now() - t0) / 1000; ms.sort((x, y) => x - y);
  fs.writeFileSync(path.join(OUT, `${NAME}_meta.json`), JSON.stringify({ stills: meta, frames: F1 - F0 + 1, total_s: total, ms_per_frame_median: ms[Math.floor(ms.length / 2)], ms_per_frame_mean: total * 1000 / (F1 - F0 + 1) }, null, 1));
  console.log("done", total.toFixed(1), "s", (total * 1000 / (F1 - F0 + 1)).toFixed(0), "ms/frame");
} finally { await browser.close(); server.close(); }
