// agency: render the office art to a magnified PNG, to judge it by eye (no browser, no dependencies).
//
//   node agency/office/art_preview.mjs [out.png] [scale]
//
// Rows: one character sheet per roster agent (down / up / right x 8 frames each), then the furniture,
// floors and the 16 wall pieces. Written 2026-11-20.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const art = await import('./static/office/art.js');
const roster = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'roster', 'roster.json'), 'utf8')).agents;
const out = process.argv[2] || 'art_preview.png';
const S = Number(process.argv[3] || 4);

const items = []; // { sprite, x, y }
let y = 2;
roster.forEach((a, i) => {
  const sheet = art.characterSheet(art.lookFor(i, a.color));
  let x = 2;
  for (const dir of ['down', 'up', 'right']) {
    for (const f of sheet[dir]) { items.push({ sprite: f, x, y }); x += 17; }
    x += 6;
  }
  y += 34;
});
let x = 2;
const fa = art.furnitureAssets(roster.slice(0, 2));
for (const id of Object.keys(fa.sprites)) {
  const s = fa.sprites[id];
  if (x + s[0].length > 440) { x = 2; y += 36; }
  items.push({ sprite: s, x, y }); x += s[0].length + 4;
}
y += 36; x = 2;
for (const s of art.floorSprites()) { items.push({ sprite: s, x, y }); x += 20; }
for (const s of art.wallSet()) { items.push({ sprite: s, x, y }); x += 18; }
y += 34;

const W = 450, H = y;
const buf = Buffer.alloc(W * H * 4);
for (let i = 0; i < W * H; i++) buf.writeUInt32BE(0x2b2d3aff, i * 4);
for (const { sprite, x: ox, y: oy } of items)
  sprite.forEach((row, j) => row.forEach((c, i) => {
    if (!c) return;
    const p = ((oy + j) * W + ox + i) * 4;
    if (p < 0 || p >= buf.length) return;
    buf[p] = parseInt(c.slice(1, 3), 16); buf[p + 1] = parseInt(c.slice(3, 5), 16); buf[p + 2] = parseInt(c.slice(5, 7), 16); buf[p + 3] = 255;
  }));

// scale up and write a PNG by hand
const w = W * S, h = H * S, raw = Buffer.alloc((w * 4 + 1) * h);
for (let j = 0; j < h; j++) {
  raw[j * (w * 4 + 1)] = 0;
  for (let i = 0; i < w; i++) buf.copy(raw, j * (w * 4 + 1) + 1 + i * 4, ((Math.floor(j / S) * W) + Math.floor(i / S)) * 4, ((Math.floor(j / S) * W) + Math.floor(i / S)) * 4 + 4);
}
const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = b => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(`wrote ${out} (${w}x${h})`);
