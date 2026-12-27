// agency: turn the copied TypeScript engine into browser ES modules. No dependencies.
//
//   node agency/office/build.mjs          (app.py runs this at start when the output is stale)
//
// Uses Node's own stripTypeScriptTypes (Node >= 22.13; experimental: it prints a warning and could change).
// Chosen instead of esbuild so nothing new is installed (2026-11-20). Strip mode only erases types, so the
// output keeps every line where it was: a browser stack trace's line numbers match the .ts file.
// JSON imports get `with { type: 'json' }`, which browsers need.
import fs from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, 'vendor');
const OUT = path.join(HERE, 'static', 'vendor');

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}

fs.rmSync(OUT, { recursive: true, force: true });
let n = 0;
for (const file of walk(SRC)) {
  const rel = path.relative(SRC, file);
  let out = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  if (file.endsWith('.ts')) {
    let js = stripTypeScriptTypes(fs.readFileSync(file, 'utf8'), { mode: 'strip' });
    js = js.replace(/(from\s+'[^']+\.json')\s*;/g, "$1 with { type: 'json' };");
    out = out.replace(/\.ts$/, '.js');
    fs.writeFileSync(out, js);
  } else {
    fs.copyFileSync(file, out);
  }
  n++;
}
console.log(`built ${n} files into ${path.relative(path.resolve(HERE, '..', '..'), OUT)}`);
