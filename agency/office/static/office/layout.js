// agency office layout: generated from the roster, in the copied engine's OfficeLayout shape. Ours.
//
//   row 0        outer wall
//   rows 1-4     four cabins (desk against the back wall, chair facing it, PC on the desk)
//   row 5        cabin fronts, a door each
//   rows 6-11    the hall: your desk, the meeting table, the whiteboard, the coffee corner
//   row 12       cabin fronts, a door each
//   rows 13-16   four more cabins
//   row 17       outer wall
// Each cabin is 6 tiles wide inside; walls are shared. Cabin order follows the roster.

const WALL = 0, WOOD = 1, TILE = 2, CARPET = 3;
export const COLS = 29, ROWS = 18;

const WOOD_COLOR = { h: 28, s: 38, b: 4, c: 0, colorize: true };
const HALL_COLOR = { h: 222, s: 14, b: -6, c: 0, colorize: true };
const COFFEE_COLOR = { h: 18, s: 30, b: -14, c: 0, colorize: true };
const KITCHEN_COLOR = { h: 42, s: 16, b: 10, c: 0, colorize: true };

export function buildLayout(agents) {
  const tiles = Array(COLS * ROWS).fill(TILE);
  const colors = Array(COLS * ROWS).fill(null);
  const at = (c, r) => r * COLS + c;
  const set = (c, r, t, color) => { tiles[at(c, r)] = t; colors[at(c, r)] = t === WALL ? null : color; };

  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) set(c, r, TILE, HALL_COLOR);
  for (let c = 0; c < COLS; c++) { set(c, 0, WALL); set(c, 5, WALL); set(c, 12, WALL); set(c, ROWS - 1, WALL); }
  for (let r = 0; r < ROWS; r++) { set(0, r, WALL); set(COLS - 1, r, WALL); }
  for (let r = 0; r < ROWS; r++) if (r <= 5 || r >= 12) for (const c of [7, 14, 21]) set(c, r, WALL);

  const furniture = [];
  const put = (type, col, row, uid) => furniture.push({ uid: uid || `${type}@${col},${row}`, type, col, row });
  const cabins = [];

  agents.slice(0, 8).forEach((a, i) => {
    const top = i < 4;
    const x0 = 1 + (i % 4) * 7;            // first inner column
    const r0 = top ? 1 : 13;               // first inner row
    for (let r = r0; r < r0 + 4; r++) for (let c = x0; c < x0 + 6; c++) set(c, r, WOOD, WOOD_COLOR);
    const doorRow = top ? 5 : 12;
    const doorCol = top ? x0 + 2 : x0 + 4;
    set(doorCol, doorRow, WOOD, WOOD_COLOR); set(doorCol + 1, doorRow, WOOD, WOOD_COLOR);

    put('DESK', x0 + 2, r0);                         // 2x2, against the back of the cabin
    put('PC_' + a.id, x0 + 2, r0, 'pc-' + a.id);     // on the desk's back row
    put('CHAIR_' + a.id, x0 + 2, r0 + 2, 'seat-' + a.id);
    if (top) { put('SHELF', x0, r0); put('PLANT', x0 + 5, r0); }
    else { put('PLANT', x0, r0 + 2); put('SHELF', x0 + 5, r0 + 2); }
    cabins.push({ id: a.id, name: a.name, color: a.color, col: x0, row: r0, top, door: { col: doorCol, row: doorRow } });
  });

  // The hall: a kitchen on the left, a lounge on the right, the middle left open (the user, 2026-11-20: no desks in
  // the middle). Nothing stands on the tile in front of a door: top doors are columns 3-4, 10-11, 17-18 and 24-25
  // (row 6 must stay free); bottom doors are 5-6, 12-13, 19-20 and 26-27 (row 11 must stay free). See ERR-0028.
  for (let r = 6; r <= 9; r++) for (let c = 1; c <= 9; c++) set(c, r, TILE, KITCHEN_COLOR);
  for (let r = 6; r <= 9; r++) for (let c = 18; c <= 27; c++) set(c, r, CARPET, COFFEE_COLOR);
  put('FRIDGE', 1, 6, 'fridge');
  put('COFFEE_BAR', 5, 6, 'coffee');
  put('WATER', 8, 6, 'water');
  put('WHITEBOARD', 12, 5, 'whiteboard'); // on solid wall beside the Scout's door
  put('SOFA', 19, 6, 'sofa');
  put('PLANT', 22, 6); put('SHELF', 26, 6); put('PLANT', 27, 6);
  put('PLANT', 1, 10); put('PLANT', 15, 10);

  return {
    layout: { version: 1, cols: COLS, rows: ROWS, tiles, furniture, tileColors: colors, pets: [] },
    cabins,
    // where idle agents go on a break (standing tiles, in front of the thing)
    spots: {
      kitchen: [{ col: 2, row: 8 }, { col: 4, row: 8 }, { col: 5, row: 8 }, { col: 6, row: 8 }, { col: 7, row: 8 }],
      water: [{ col: 8, row: 8 }, { col: 9, row: 8 }],
      lounge: [{ col: 19, row: 8 }, { col: 20, row: 8 }, { col: 21, row: 8 }],
      whiteboard: [{ col: 12, row: 6 }, { col: 13, row: 6 }],
    },
  };
}
