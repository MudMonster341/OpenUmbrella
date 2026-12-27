/* render_looks.mjs - renders the look candidates (still PNG + clip) headlessly with the HyperFrames headless Chrome (SwiftShader,
   CPU WebGL, the same path the lab uses) and puppeteer-core from the hyperframes@0.9.39 npx cache. Nothing is installed.
   three.js is loaded from the jsDelivr CDN at run time, as the lab's render does (no local copy of three/examples exists).
     node render_looks.mjs --cand A6=a.html?px=6 --cand B=b.html --still 1.2 --clip 3.5 --fps 30 --out <dir>
   Per candidate it writes <name>_still.png, <name>.mp4 (if --clip) and appends timings to <out>/timings.json. */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const all = (k) => argv.reduce((a, v, i) => (v === k ? [...a, argv[i + 1]] : a), []);
const one = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const CANDS = all("--cand").map((s) => ({ name: s.split("=")[0], url: s.split("=").slice(1).join("=") }));
const STILL = +one("--still", "1.2"), CLIP = +one("--clip", "0"), FPS = +one("--fps", "30"), OUT = path.resolve(one("--out", "."));
fs.mkdirSync(OUT, { recursive: true });

function findPuppeteer() {
  const npx = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData/Local"), "npm-cache/_npx");
  for (const d of fs.readdirSync(npx)) {
    const hf = path.join(npx, d, "node_modules/hyperframes/package.json");
    if (fs.existsSync(hf) && JSON.parse(fs.readFileSync(hf, "utf8")).version === "0.9.39" && fs.existsSync(path.join(npx, d, "node_modules/puppeteer-core")))
      return createRequire(hf).resolve("puppeteer-core");
  }
  throw new Error("no hyperframes@0.9.39 with puppeteer-core in the npx cache");
}
function findChrome() {
  const base = path.join(os.homedir(), ".cache/hyperframes/chrome/chrome-headless-shell");
  for (const v of fs.readdirSync(base).sort().reverse()) { const exe = path.join(base, v, "chrome-headless-shell-win64/chrome-headless-shell.exe"); if (fs.existsSync(exe)) return exe; }
  throw new Error("no headless Chrome");
}
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript" };
const server = http.createServer((q, r) => {
  const f = path.join(HERE, decodeURIComponent(new URL(q.url, "http://x").pathname));
  if (!f.startsWith(HERE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const port = server.address().port;
const puppeteer = (await import(pathToFileURL(findPuppeteer()).href)).default;
const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true,
  args: ["--disable-dev-shm-usage", "--enable-webgl", "--ignore-gpu-blocklist", "--use-gl=angle", "--use-angle=swiftshader", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--window-size=1080,1920"] });

const timingsFile = path.join(OUT, "timings.json");
const timings = fs.existsSync(timingsFile) ? JSON.parse(fs.readFileSync(timingsFile, "utf8")) : {};
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

async function grab(page) {
  const d = await page.evaluate(() => window.__look.canvas.toDataURL("image/png"));
  return Buffer.from(d.split(",")[1], "base64");
}
try {
  for (const c of CANDS) {
    const page = await browser.newPage();
    page.on("pageerror", (e) => console.log(c.name, "pageerror", e.message));
    page.on("console", (m) => { if (m.type() === "error") console.log(c.name, "console.error", m.text()); });
    await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
    await page.goto(`http://127.0.0.1:${port}/${c.url}`, { waitUntil: "load" });
    await page.waitForFunction("window.__ready === true", { timeout: 90000 });
    const rec = { url: c.url };
    /* still: warm-up, then 5 timed renders of the same frame */
    await page.evaluate((t) => window.__look.renderAt(t), STILL);
    const ms = []; for (let i = 0; i < 5; i++) ms.push(await page.evaluate((t) => window.__look.renderAt(t), STILL));
    rec.still_render_ms_median = +med(ms).toFixed(1);
    fs.writeFileSync(path.join(OUT, `${c.name}_still.png`), await grab(page));
    if (CLIP > 0) {
      const dir = path.join(OUT, `frames_${c.name}`); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
      const n = Math.round(CLIP * FPS), rms = [], wall = [], t00 = Date.now();
      for (let i = 0; i < n; i++) {
        const w0 = Date.now();
        rms.push(await page.evaluate((t) => window.__look.renderAt(t), i / FPS));
        fs.writeFileSync(path.join(dir, `f${String(i).padStart(4, "0")}.png`), await grab(page));
        wall.push(Date.now() - w0);
      }
      rec.clip_frames = n; rec.clip_render_ms_median = +med(rms).toFixed(1); rec.clip_wall_ms_per_frame_mean = +(wall.reduce((a, b) => a + b, 0) / n).toFixed(1);
      rec.clip_total_s = +((Date.now() - t00) / 1000).toFixed(1);
      const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(dir, "f%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", path.join(OUT, `${c.name}.mp4`)]);
      rec.ffmpeg_status = r.status; if (r.status !== 0) console.log(String(r.stderr));
      fs.rmSync(dir, { recursive: true, force: true });
    }
    timings[c.name] = rec; console.log(c.name, JSON.stringify(rec));
    await page.close();
  }
} finally { await browser.close(); server.close(); fs.writeFileSync(timingsFile, JSON.stringify(timings, null, 2)); }
