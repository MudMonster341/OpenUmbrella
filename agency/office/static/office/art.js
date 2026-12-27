// agency office art: every sprite drawn in code. Ours, so there is no licence question (pixel-agents' own art
// has no stated licence; see agency/borrowed/pixel-agents/UNDERSTANDING.md). Written 2026-11-20.
//
// Sprites use the copied engine's format: SpriteData = rows of '#rrggbb' strings, '' = transparent.
// Characters are 16x32 frames in the engine's sheet layout: rows down / up / right, 8 columns
// (walk1-3, type1-2, read1-2, seated). Left is the right row mirrored by the engine.

export const T = 16;

// ── tiny pixel toolkit ────────────────────────────────────────────────────────
export function grid(w, h) {
  return Array.from({ length: h }, () => Array(w).fill(''));
}
function rect(g, x, y, w, h, c) {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (g[j] && i >= 0 && i < g[j].length) g[j][i] = c;
}
function px(g, x, y, c) {
  if (g[y] && x >= 0 && x < g[y].length) g[y][x] = c;
}
function hline(g, x, y, w, c) { rect(g, x, y, w, 1, c); }
function vline(g, x, y, h, c) { rect(g, x, y, 1, h, c); }

/** A 1px dark outline around every opaque shape (the classic pixel-art edge). */
function outline(g, c = '#1a1b26') {
  const h = g.length, w = g[0].length;
  const out = g.map(r => r.slice());
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (g[y][x] !== '') continue;
      const n = (yy, xx) => yy >= 0 && yy < h && xx >= 0 && xx < w && g[yy][xx] !== '';
      if (n(y - 1, x) || n(y + 1, x) || n(y, x - 1) || n(y, x + 1)) out[y][x] = c;
    }
  return out;
}

function hex(n) { return n.toString(16).padStart(2, '0'); }
/** Lighten (amt > 0) or darken (amt < 0) a '#rrggbb' colour by a fraction. */
export function shade(c, amt) {
  const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const f = v.map(x => Math.round(amt >= 0 ? x + (255 - x) * amt : x * (1 + amt)));
  return '#' + f.map(x => hex(Math.max(0, Math.min(255, x)))).join('');
}

// ── characters ────────────────────────────────────────────────────────────────
const SKINS = ['#f1c7a3', '#d9a27a', '#b77b55', '#8d5a3b', '#f5d6bd', '#c68e66'];
const HAIRS = ['#2b2118', '#5a3a22', '#c9a15a', '#1f1f2a', '#8a3b2a', '#d8d2c4', '#3b2a4a'];
const PANTS = ['#2d3350', '#3a3a40', '#2a3d35', '#4a3528'];
const STYLES = ['short', 'long', 'spiky', 'bun', 'short', 'cap'];

/** One look: shirt is the agent's colour; the rest is picked by index so neighbours differ. */
export function lookFor(i, color) {
  return {
    shirt: color,
    skin: SKINS[(i * 5 + 1) % SKINS.length],
    hair: HAIRS[(i * 3 + 2) % HAIRS.length],
    pants: PANTS[i % PANTS.length],
    style: STYLES[i % STYLES.length],
  };
}

const EYE = '#20202a';
const SHOE = '#24212b';

function head(g, L, dir, dy) {
  const { skin, hair, style } = L;
  const top = 7 + dy;
  if (dir === 'right') {
    rect(g, 5, top, 7, 9, skin);
    px(g, 12, top + 5, skin); // nose
    px(g, 10, top + 4, EYE);
    rect(g, 5, top - 1, 7, 3, hair);
    rect(g, 5, top, 3, 6, hair);
    if (style === 'long') rect(g, 5, top + 5, 3, 6, hair);
    if (style === 'spiky') { px(g, 6, top - 2, hair); px(g, 9, top - 2, hair); }
    if (style === 'bun') rect(g, 3, top + 1, 2, 3, hair);
    if (style === 'cap') { rect(g, 5, top - 1, 7, 2, shade(L.shirt, -0.3)); rect(g, 11, top + 1, 3, 1, shade(L.shirt, -0.3)); }
    return;
  }
  rect(g, 4, top, 8, 9, skin);
  px(g, 3, top + 4, skin); px(g, 12, top + 4, skin); // ears
  if (dir === 'down') {
    px(g, 6, top + 4, EYE); px(g, 9, top + 4, EYE);
    px(g, 7, top + 7, shade(skin, -0.18)); px(g, 8, top + 7, shade(skin, -0.18));
    rect(g, 4, top - 1, 8, 3, hair);
    vline(g, 4, top, 3, hair); vline(g, 11, top, 3, hair);
    if (style === 'long') { rect(g, 3, top + 1, 1, 9, hair); rect(g, 12, top + 1, 1, 9, hair); vline(g, 4, top, 8, hair); vline(g, 11, top, 8, hair); }
    if (style === 'spiky') { px(g, 5, top - 2, hair); px(g, 8, top - 2, hair); px(g, 10, top - 2, hair); }
    if (style === 'bun') rect(g, 6, top - 3, 4, 2, hair);
    if (style === 'cap') { rect(g, 4, top - 1, 8, 2, shade(L.shirt, -0.3)); hline(g, 4, top + 1, 8, shade(L.shirt, -0.45)); }
  } else {
    // up: the back of the head is all hair
    rect(g, 4, top - 1, 8, 8, hair);
    if (style === 'long') rect(g, 4, top + 6, 8, 5, hair);
    if (style === 'spiky') { px(g, 5, top - 2, hair); px(g, 8, top - 2, hair); px(g, 10, top - 2, hair); }
    if (style === 'bun') rect(g, 6, top - 3, 4, 3, shade(hair, 0.12));
    if (style === 'cap') rect(g, 4, top - 1, 8, 3, shade(L.shirt, -0.3));
  }
}

/**
 * Draw one frame. pose: 'walk' (step -1/0/1), 'type' (beat 0/1), 'read' (beat 0/1), 'sit'.
 * dy shifts the upper body (a 1px bob on walking steps).
 */
function frame(L, dir, pose, beat) {
  const g = grid(16, 32);
  const { shirt, skin, pants } = L;
  const dark = shade(shirt, -0.28), light = shade(shirt, 0.2);
  const step = pose === 'walk' ? beat : 0;
  const dy = step !== 0 ? 1 : 0;
  const sitting = pose === 'type' || pose === 'sit';

  // legs and shoes
  if (dir === 'right') {
    if (step === 0) { rect(g, 6, 25, 4, 4, pants); rect(g, 6, 29, 5, 2, SHOE); }
    else {
      const f = step > 0 ? 1 : -1;
      rect(g, 7 + 2 * f, 25, 3, 4, pants); rect(g, 7 + 2 * f, 29, 4, 2, SHOE);
      rect(g, 6 - f, 25, 3, 3, shade(pants, -0.2)); rect(g, 6 - f, 28, 3, 2, shade(SHOE, 0.1));
    }
  } else {
    const lUp = step === 1 ? 1 : 0, rUp = step === -1 ? 1 : 0;
    rect(g, 5, 25, 3, 4 - lUp, pants); rect(g, 5, 29 - lUp, 3, 2, SHOE);
    rect(g, 8, 25, 3, 4 - rUp, pants); rect(g, 8, 29 - rUp, 3, 2, SHOE);
    if (sitting) { rect(g, 5, 25, 6, 3, pants); }
  }

  // torso
  const ty = 16 + dy;
  if (dir === 'right') {
    rect(g, 6, ty, 5, 9, shirt);
    vline(g, 6, ty, 9, dark);
    hline(g, 6, ty + 8, 5, shade(pants, 0.1)); // belt line
  } else {
    rect(g, 4, ty, 8, 9, shirt);
    vline(g, 4, ty + 1, 8, dark); vline(g, 11, ty + 1, 8, dark);
    hline(g, 5, ty, 6, light);
    hline(g, 4, ty + 8, 8, shade(pants, 0.1));
    if (dir === 'down') { px(g, 7, ty, skin); px(g, 8, ty, skin); px(g, 7, ty + 1, light); px(g, 8, ty + 1, light); }
  }

  // arms
  if (dir === 'right') {
    if (pose === 'type') {
      rect(g, 8, ty + 3, 4, 2, dark);
      rect(g, 12, ty + 3 + beat, 2, 2, skin);
    } else if (pose === 'read') {
      rect(g, 10, ty + 1, 4, 6, '#eef0f4'); hline(g, 11, ty + 2, 2, '#9aa3b5'); hline(g, 11, ty + 4, 2, '#9aa3b5');
      rect(g, 9, ty + 3 + beat, 2, 2, skin);
    } else {
      const swing = step;
      rect(g, 8 + swing, ty + 1, 2, 6, dark);
      rect(g, 8 + swing, ty + 7, 2, 2, skin);
    }
  } else {
    const back = dir === 'up';
    if (pose === 'type') {
      // forearms forward: from the back, the elbows lift alternately
      const a = beat === 0 ? 1 : 0, b = beat === 0 ? 0 : 1;
      rect(g, 3, ty + 1, 1, 5 - a, dark); rect(g, 12, ty + 1, 1, 5 - b, dark);
      if (!back) { rect(g, 5, ty + 5 + a, 2, 2, skin); rect(g, 9, ty + 5 + b, 2, 2, skin); }
    } else if (pose === 'read') {
      rect(g, 3, ty + 1, 1, 4, dark); rect(g, 12, ty + 1, 1, 4, dark);
      if (!back) {
        rect(g, 5, ty + 2 + beat, 6, 5, '#eef0f4'); hline(g, 6, ty + 3 + beat, 4, '#9aa3b5'); hline(g, 6, ty + 5 + beat, 3, '#9aa3b5');
        px(g, 4, ty + 4, skin); px(g, 11, ty + 4, skin);
      }
    } else {
      const l = step === 1 ? 1 : 0, r = step === -1 ? 1 : 0;
      rect(g, 3, ty + 1, 1, 7, dark); rect(g, 12, ty + 1, 1, 7, dark);
      rect(g, 3, ty + 8 - r, 1, 2, skin); rect(g, 12, ty + 8 - l, 1, 2, skin);
    }
  }

  head(g, L, dir, dy);
  return outline(g);
}

/** A full sheet for one look, in the engine's LoadedCharacterData shape. */
export function characterSheet(L) {
  const row = dir => [
    frame(L, dir, 'walk', -1), frame(L, dir, 'walk', 0), frame(L, dir, 'walk', 1),
    frame(L, dir, 'type', 0), frame(L, dir, 'type', 1),
    frame(L, dir, 'read', 0), frame(L, dir, 'read', 1),
    frame(L, dir, 'sit', 0),
  ];
  return { down: row('down'), up: row('up'), right: row('right') };
}

// ── floors (grayscale; the engine colours them per tile) ─────────────────────
export function floorSprites() {
  const wood = grid(T, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) wood[y][x] = '#8c8c8c';
  for (let y = 3; y < T; y += 4) hline(wood, 0, y, T, '#6e6e6e');
  for (let y = 0; y < T; y += 4) { const off = (y / 4) % 2 ? 4 : 11; vline(wood, off, y, 3, '#747474'); }
  px(wood, 2, 1, '#9a9a9a'); px(wood, 13, 9, '#9a9a9a');

  const tile = grid(T, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) tile[y][x] = '#9a9a9a';
  hline(tile, 0, 15, T, '#7d7d7d'); vline(tile, 15, 0, T, '#7d7d7d');
  hline(tile, 0, 0, T, '#a8a8a8'); vline(tile, 0, 0, T, '#a8a8a8');

  const carpet = grid(T, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) carpet[y][x] = (x + y) % 4 === 0 ? '#7a7a7a' : '#848484';

  return [wood, tile, carpet]; // FLOOR_1 wood, FLOOR_2 tile, FLOOR_3 carpet
}

// ── walls: 16 sprites by neighbour mask (N=1 E=2 S=4 W=8), 16x32, anchored at the tile's bottom ──
export function wallSet(cap = '#565b78', face = '#363a52') {
  const set = [];
  for (let m = 0; m < 16; m++) {
    const g = grid(T, 32);
    const N = m & 1, E = m & 2, S = m & 4, W = m & 8;
    if (S) {
      rect(g, 0, 0, T, 32, cap);
    } else {
      rect(g, 0, 0, T, 14, cap);
      rect(g, 0, 14, T, 18, face);
      hline(g, 0, 14, T, shade(face, 0.25));
      for (let y = 18; y < 30; y += 6) hline(g, 0, y, T, shade(face, -0.12));
      rect(g, 0, 30, T, 2, shade(face, -0.35));
    }
    if (!N) hline(g, 0, 0, T, shade(cap, 0.3));
    if (!W) vline(g, 0, 0, S ? 32 : 14, shade(cap, -0.3));
    if (!E) vline(g, 15, 0, S ? 32 : 14, shade(cap, -0.3));
    set.push(g);
  }
  return set;
}

// ── furniture ─────────────────────────────────────────────────────────────────
const WOOD = '#a36b42', WOOD_D = '#7a4c2c', WOOD_L = '#c18a5c';

function desk(w) {
  const g = grid(w, 32);
  rect(g, 0, 2, w, 21, WOOD); hline(g, 0, 2, w, WOOD_L); hline(g, 0, 22, w, WOOD_D);
  for (let x = 6; x < w; x += 12) vline(g, x, 4, 17, shade(WOOD, -0.08));
  rect(g, 1, 23, w - 2, 7, WOOD_D);
  rect(g, 2, 24, 6, 2, shade(WOOD_D, 0.15)); // drawer
  rect(g, 1, 30, 2, 2, '#3a2a1e'); rect(g, w - 3, 30, 2, 2, '#3a2a1e');
  return outline(g);
}

function pc(on, glow) {
  const g = grid(T, T);
  rect(g, 1, 1, 14, 10, '#2a2d3a');
  rect(g, 2, 2, 12, 8, on ? shade(glow, -0.55) : '#151720');
  if (on) {
    hline(g, 3, 3, 6, glow); hline(g, 3, 5, 9, shade(glow, -0.15)); hline(g, 4, 7, 5, glow); hline(g, 3, 8, 3, shade(glow, -0.25));
  } else {
    px(g, 12, 3, '#2f3344');
  }
  rect(g, 7, 11, 2, 2, '#3a3d4a'); rect(g, 5, 13, 6, 1, '#3a3d4a');
  return outline(g);
}

function chairBack(color) {
  const g = grid(T, T);
  rect(g, 3, 1, 10, 9, color); hline(g, 3, 1, 10, shade(color, 0.25)); vline(g, 3, 2, 8, shade(color, -0.25));
  rect(g, 2, 9, 12, 3, shade(color, -0.2));
  rect(g, 7, 12, 2, 2, '#3a3d4a'); rect(g, 4, 14, 8, 1, '#3a3d4a');
  return outline(g);
}

function plant() {
  const g = grid(T, 32);
  const L1 = '#3f8f4f', L2 = '#2e6e3c', L3 = '#5bb36a';
  rect(g, 4, 6, 8, 14, L1); rect(g, 2, 10, 4, 8, L2); rect(g, 10, 9, 4, 9, L2); rect(g, 6, 3, 4, 5, L3);
  px(g, 5, 8, L3); px(g, 9, 12, L3); px(g, 11, 15, L3); px(g, 4, 16, L3);
  rect(g, 4, 20, 8, 9, '#b0603e'); hline(g, 3, 20, 10, '#c97a52'); rect(g, 5, 28, 6, 2, '#8a4a30');
  return outline(g);
}

function shelf() {
  const g = grid(T, 32);
  rect(g, 1, 2, 14, 28, WOOD_D); rect(g, 2, 3, 12, 26, '#5a3a22');
  const books = ['#c0504d', '#4f81bd', '#9bbb59', '#f2c14e', '#8064a2', '#4bacc6'];
  for (let s = 0; s < 3; s++) {
    const y = 4 + s * 9;
    hline(g, 2, y + 7, 12, WOOD);
    for (let i = 0; i < 5; i++) rect(g, 3 + i * 2, y + 1 + (i % 2), 2, 6 - (i % 2), books[(i + s * 2) % books.length]);
  }
  return outline(g);
}

function whiteboard() {
  const g = grid(32, T);
  rect(g, 1, 1, 30, 12, '#f4f5f7'); rect(g, 0, 0, 32, 1, '#8b93a7'); rect(g, 0, 13, 32, 2, '#8b93a7');
  vline(g, 0, 0, 15, '#8b93a7'); vline(g, 31, 0, 15, '#8b93a7');
  hline(g, 4, 4, 10, '#4f81bd'); hline(g, 4, 7, 14, '#9aa3b5'); hline(g, 4, 10, 8, '#c0504d');
  rect(g, 20, 4, 7, 6, '#ffe08a'); // sticky note
  return g;
}

function coffeeBar() {
  const g = grid(48, 32);
  rect(g, 0, 8, 48, 14, '#cfd3dc'); hline(g, 0, 8, 48, '#e6e9ef'); rect(g, 1, 22, 46, 9, '#6b7080');
  hline(g, 1, 26, 46, '#5a5f6e');
  rect(g, 5, 0, 12, 14, '#2f3240'); rect(g, 7, 2, 8, 4, '#c0504d'); rect(g, 9, 9, 4, 3, '#1a1b22'); // machine
  rect(g, 22, 10, 4, 4, '#f4f5f7'); rect(g, 28, 11, 4, 3, '#f2c14e'); rect(g, 34, 10, 4, 4, '#4bacc6'); // cups
  rect(g, 40, 6, 6, 8, '#3f8f4f'); rect(g, 41, 12, 4, 3, '#b0603e'); // little plant
  return outline(g);
}

function sofa(color) {
  const g = grid(48, 32);
  rect(g, 2, 4, 44, 12, shade(color, -0.1)); hline(g, 2, 4, 44, shade(color, 0.2));
  rect(g, 0, 10, 5, 16, shade(color, -0.25)); rect(g, 43, 10, 5, 16, shade(color, -0.25));
  rect(g, 5, 14, 38, 10, color); vline(g, 24, 14, 10, shade(color, -0.2));
  rect(g, 2, 26, 44, 3, shade(color, -0.4));
  return outline(g);
}

function meetingTable() {
  const g = grid(64, 32);
  rect(g, 2, 4, 60, 18, WOOD); hline(g, 2, 4, 60, WOOD_L); hline(g, 2, 21, 60, WOOD_D);
  rect(g, 3, 22, 58, 5, WOOD_D);
  rect(g, 4, 27, 3, 4, '#3a2a1e'); rect(g, 57, 27, 3, 4, '#3a2a1e');
  rect(g, 12, 8, 8, 6, '#eef0f4'); rect(g, 30, 10, 10, 7, '#eef0f4'); hline(g, 31, 12, 7, '#9aa3b5'); // papers
  rect(g, 48, 9, 4, 4, '#f4f5f7'); // mug
  return outline(g);
}

function yourDesk() {
  const g = desk(48);
  // inbox tray, lamp and a plant on top
  rect(g, 4, 6, 12, 8, '#4a4f63'); rect(g, 5, 7, 10, 3, '#eef0f4'); rect(g, 5, 10, 10, 1, '#c0504d');
  rect(g, 36, 4, 2, 10, '#3a3d4a'); rect(g, 33, 2, 8, 3, '#f2c14e');
  rect(g, 22, 8, 6, 5, '#eef0f4');
  return g;
}

function fridge() {
  const g = grid(T, 32);
  rect(g, 1, 0, 14, 31, '#dfe3ea'); vline(g, 1, 0, 31, '#c3c8d2'); hline(g, 1, 0, 14, '#f4f6f9');
  hline(g, 1, 11, 14, '#aeb4c0');
  rect(g, 12, 4, 1, 5, '#8b93a7'); rect(g, 12, 14, 1, 8, '#8b93a7');
  rect(g, 4, 3, 3, 3, '#f2c14e'); rect(g, 8, 5, 2, 2, '#c0504d'); // magnets
  return outline(g);
}

function waterCooler() {
  const g = grid(T, 32);
  rect(g, 4, 2, 8, 10, '#8fd3f4'); hline(g, 4, 2, 8, '#bfe8fb'); rect(g, 6, 1, 4, 1, '#5aa9d6');
  rect(g, 3, 12, 10, 18, '#e6e9ef'); vline(g, 3, 12, 18, '#c3c8d2');
  rect(g, 6, 16, 4, 2, '#4f81bd'); rect(g, 7, 20, 2, 2, '#c0504d');
  return outline(g);
}

/**
 * The furniture catalog in the engine's LoadedAssetData shape. `agents` gives each cabin its PC glow colour.
 * Footprints are in tiles; backgroundTiles rows block walking but let a sprite rise into the row above.
 */
export function furnitureAssets(agents) {
  const catalog = [], sprites = {};
  const add = (id, sprite, meta) => {
    sprites[id] = sprite;
    catalog.push({ id, label: id, category: 'decor', width: sprite[0].length, height: sprite.length,
      footprintW: Math.ceil(sprite[0].length / T), footprintH: Math.ceil(sprite.length / T), isDesk: false, ...meta });
  };
  add('DESK', desk(32), { category: 'desks', isDesk: true });
  add('YOUR_DESK', yourDesk(), { category: 'desks', isDesk: true });
  for (const a of agents) {
    add('PC_' + a.id, pc(false, a.color), { category: 'electronics', canPlaceOnSurfaces: true, orientation: 'front', groupId: 'pc_' + a.id, state: 'off' });
    add('PC_' + a.id + '_ON', pc(true, a.color), { category: 'electronics', canPlaceOnSurfaces: true, orientation: 'front', groupId: 'pc_' + a.id, state: 'on' });
    add('CHAIR_' + a.id, chairBack(shade(a.color, -0.35)), { category: 'chairs', orientation: 'back' });
  }
  add('PLANT', plant(), { backgroundTiles: 1 });
  add('SHELF', shelf(), { backgroundTiles: 1 });
  add('WHITEBOARD', whiteboard(), { category: 'wall', canPlaceOnWalls: true });
  add('COFFEE_BAR', coffeeBar(), { backgroundTiles: 1 });
  add('SOFA', sofa('#5a6aa8'), { backgroundTiles: 1 });
  add('FRIDGE', fridge(), { backgroundTiles: 1 });
  add('WATER', waterCooler(), { backgroundTiles: 1 });
  return { catalog, sprites };
}
