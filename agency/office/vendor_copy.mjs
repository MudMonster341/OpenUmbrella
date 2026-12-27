// agency: copy the pixel-agents office engine into agency/office/vendor/pixel-agents/.
//
//   node agency/office/vendor_copy.mjs
//
// Source: external_tools/agency/pixel-agents (MIT, (c) 2026 Pablo De Lucca), pinned commit below.
// The file list is the runtime import closure of officeState, renderer, gameLoop, layoutSerializer,
// floorTiles, wallTiles and spriteData (type-only imports excluded; they vanish when types are stripped).
// Every copied file gets a header naming its source. Our changes are PATCHES below, applied as code, so a
// re-copy after `git pull` in the clone is reproducible. No art (public/assets/**) is copied: its licence is
// unstated (agency/borrowed/pixel-agents/UNDERSTANDING.md, licence check 2026-11-20).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const SRC = path.join(REPO, 'external_tools', 'agency', 'pixel-agents');
const DST = path.join(HERE, 'vendor', 'pixel-agents');
const PINNED = '4dd14d61';

const FILES = [
  'core/src/assets/constants.ts',
  'core/src/assets/seatedFrame.ts',
  'core/src/characterProfiles.ts',
  'core/src/defaultCharacterProfiles.ts',
  'core/src/directoryCharacters.ts',
  'core/src/isRecord.ts',
  'core/src/localId.ts',
  'core/src/paletteUtils.ts',
  'webview-ui/src/components/ui/pixelGrid.ts',
  'webview-ui/src/components/ui/pixelIcons.ts',
  'webview-ui/src/components/ui/pixelSnap.ts',
  'webview-ui/src/components/ui/types.ts',
  'webview-ui/src/constants.ts',
  'webview-ui/src/office/colorize.ts',
  'webview-ui/src/office/contextGauge.ts',
  'webview-ui/src/office/engine/blink.ts',
  'webview-ui/src/office/engine/characters.ts',
  'webview-ui/src/office/engine/gameLoop.ts',
  'webview-ui/src/office/engine/matrixEffect.ts',
  'webview-ui/src/office/engine/matrixEffectState.ts',
  'webview-ui/src/office/engine/officeState.ts',
  'webview-ui/src/office/engine/petEntity.ts',
  'webview-ui/src/office/engine/renderer.ts',
  'webview-ui/src/office/engine/seatPlacement.ts',
  'webview-ui/src/office/engine/selectionButtons.ts',
  'webview-ui/src/office/floorTiles.ts',
  'webview-ui/src/office/layout/furnitureCatalog.ts',
  'webview-ui/src/office/layout/layoutSerializer.ts',
  'webview-ui/src/office/layout/tileMap.ts',
  'webview-ui/src/office/layout/workstations.ts',
  'webview-ui/src/office/projection.ts',
  'webview-ui/src/office/sprites/bubble-permission.json',
  'webview-ui/src/office/sprites/bubble-pet.json',
  'webview-ui/src/office/sprites/bubble-waiting.json',
  'webview-ui/src/office/sprites/carpetTiles.ts',
  'webview-ui/src/office/sprites/petSpriteData.ts',
  'webview-ui/src/office/sprites/spriteCache.ts',
  'webview-ui/src/office/sprites/spriteData.ts',
  'webview-ui/src/office/toolUtils.ts',
  'webview-ui/src/office/types.ts',
  'webview-ui/src/office/wallTiles.ts',
];

// Each patch: [file, exact text to find, replacement]. A patch whose text is missing fails the copy loudly.
const PATCHES = [
  [
    'webview-ui/src/office/contextGauge.ts',
    "import { useSyncExternalStore } from 'react';",
    "// agency: React removed (no React in our dashboard); useAgentContextUsed below is unused here.\n" +
      'const useSyncExternalStore = (_s: unknown, get: () => number | null): number | null => get();',
  ],
];

const head = execFileSync('git', ['-C', SRC, 'rev-parse', '--short=8', 'HEAD']).toString().trim();
if (head !== PINNED) {
  console.error(`pixel-agents clone is at ${head}, expected ${PINNED}. Review the diff, then update PINNED.`);
  process.exit(1);
}

let n = 0;
for (const rel of FILES) {
  let text = fs.readFileSync(path.join(SRC, rel), 'utf8');
  for (const [file, find, repl] of PATCHES) {
    if (file !== rel) continue;
    if (!text.includes(find)) {
      console.error(`patch target missing in ${rel}: ${find}`);
      process.exit(1);
    }
    text = text.replace(find, repl);
  }
  if (rel.endsWith('.ts')) {
    text =
      `// Copied from pixel-agents ${PINNED}: ${rel}\n` +
      '// MIT License, Copyright (c) 2026 Pablo De Lucca. See LICENSE in this folder.\n' +
      '// Unmodified except lines marked "agency:".\n' +
      text;
  }
  const out = path.join(DST, rel);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, text);
  n++;
}
fs.copyFileSync(path.join(SRC, 'LICENSE'), path.join(DST, 'LICENSE'));
console.log(`copied ${n} files + LICENSE into ${path.relative(REPO, DST)}`);
