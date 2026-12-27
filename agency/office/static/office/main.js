// agency office page: the copied pixel-agents engine, fed by our /stream events. Ours (the engine is not).
//
// Who is who: each roster agent lives in its own cabin. Events from the main session drive the Director; events from
// inside a subagent drive the roster agent with that agent_type (unknown types go to Helpers). When an agent is busy
// with one run and a second starts (two sessions, three Explore agents), the extra run is a helper character beside it.
// The event -> engine calls follow pixel-agents' useExtensionMessages.ts; see agency/THIRD_PARTY.md.
//
// Behaviour (the user, 2026-11-20: "if they are working, they sit in one place, and randomly they move to a kitchen";
// "they communicate with each other and when they do I can see them talk"):
//   working       sits at its desk and types; the tag names the tool; the PC is lit
//   delegation    the Director walks to the agent's desk and says the task; the agent answers   (real: Agent tool)
//   hand-back     the agent walks to the Director and says what it found; the Director answers   (real: SubagentHandback)
//   idle          stays seated; now and then takes a break at the kitchen, water, lounge or whiteboard, then returns
// The engine's own random wandering is switched off: our scheduler decides every idle move.
const V = '/static/vendor/pixel-agents/webview-ui/src/office/';
const { OfficeState } = await import(V + 'engine/officeState.js');
const { renderFrame } = await import(V + 'engine/renderer.js');
const { startGameLoop } = await import(V + 'engine/gameLoop.js');
const { setFloorSprites } = await import(V + 'floorTiles.js');
const { setWallSprites } = await import(V + 'wallTiles.js');
const { buildDynamicCatalog } = await import(V + 'layout/furnitureCatalog.js');
const { setCharacterTemplates } = await import(V + 'sprites/spriteData.js');
const art = await import('./art.js');
const { buildLayout, COLS, ROWS } = await import('./layout.js');

// `A` comes from /static/common.js (a top-level const: global, but not on window)
A.header('Office');
await A.loadRoster();
const agents = A.roster.agents;
const byType = {};
agents.forEach(a => { byType[a.agent_type ?? 'main'] = a; });
const director = agents.find(a => a.agent_type === null) || agents[0];
const helpers = agents.find(a => a.id === 'helpers') || agents[agents.length - 1];

// ── art, layout, engine ──────────────────────────────────────────────────────
setFloorSprites(art.floorSprites());
setWallSprites([art.wallSet()]);
buildDynamicCatalog(art.furnitureAssets(agents));
setCharacterTemplates(agents.map((a, i) => art.characterSheet(art.lookFor(i, a.color))));
const { layout, cabins, spots } = buildLayout(agents);
const office = new OfficeState(layout);
const now = () => Date.now() / 1000;
const rand = (a, b) => a + Math.random() * (b - a);

// roster id -> state. phase: 'desk' | 'break-go' | 'break' ; errand: a talk walk in progress (or null)
const R = {};
agents.forEach((a, i) => {
  const charId = i + 1;
  office.addAgent(charId, i, 0, 'seat-' + a.id, true);
  office.setAgentActive(charId, false); // the engine adds agents as active; ours start at rest
  R[a.id] = { a, charId, owner: null, clones: new Map(), status: 'idle', tool: null, last: 0, busy: false,
    phase: 'desk', nextBreak: now() + rand(15, 70), spot: null, breakUntil: 0, errand: null, task: '', report: '' };
});
const charToRoster = new Map(agents.map((a, i) => [i + 1, a.id]));
const seatOf = r => office.seats.get('seat-' + r.a.id);
const at = (ch, t) => ch && t && ch.tileCol === t.col && ch.tileRow === t.row;

// ── speech bubbles ─────────────────────────────────────────────────────────────
const labels = document.querySelector('#labels');
const said = new Map(); // charId -> { el, until }
function say(charId, text, secs = 4.5, kind = 'talk') {
  const old = said.get(charId);
  if (old) old.el.remove();
  const el = document.createElement('div');
  el.className = 'say ' + kind;
  el.textContent = text.length > 90 ? text.slice(0, 88) + '…' : text;
  labels.appendChild(el);
  said.set(charId, { el, until: performance.now() + secs * 1000 });
}

// ── talk walks (real communication) ─────────────────────────────────────────────
// The messenger walks to the tile beside the listener's chair, says its line, gets a reply, then goes back.
function errand(from, to, line, reply) {
  const ch = office.characters.get(from.charId);
  const seat = seatOf(to);
  if (!ch || !seat || from === to) return;
  const t = { col: seat.seatCol + 1, row: seat.seatRow };
  ch.isActive = false; // engine-side only, so it does not path back to its desk mid-errand; restored after
  if (!office.walkToTile(from.charId, t.col, t.row)) { say(from.charId, line); say(to.charId, reply, 3); restore(from); return; }
  from.errand = { to, line, reply, t, phase: 'go', until: performance.now() + 25000 };
  from.phase = 'desk';
}
function restore(r) {
  r.errand = null;
  if (r.busy) office.setAgentActive(r.charId, true);
  office.sendToSeat(r.charId);
}
function tickErrand(r) {
  const e = r.errand, ch = office.characters.get(r.charId);
  if (!e || !ch) return;
  const t = performance.now();
  if (e.phase === 'go') {
    if (ch.state === 'idle' && at(ch, e.t)) {
      ch.dir = 1; // face left, toward the listener's chair
      say(r.charId, e.line, 7);
      setTimeout(() => say(e.to.charId, e.reply, 4), 2000);
      e.phase = 'talk'; e.until = t + 7200;
    } else if (t > e.until || (ch.state === 'idle' && ch.path.length === 0)) restore(r); // lost its way: give up
  } else if (e.phase === 'talk' && t > e.until) restore(r);
}

// ── breaks (idle) ──────────────────────────────────────────────────────────────
const KINDS = [['kitchen', 0.45], ['water', 0.2], ['lounge', 0.25], ['whiteboard', 0.1]];
const CHAT = ['…', 'coffee?', 'busy day', '☕', 'nice run', 'mm'];
function pickSpot(r) {
  let x = Math.random(), kind = 'kitchen';
  for (const [k, w] of KINDS) { if ((x -= w) <= 0) { kind = k; break; } }
  const taken = new Set(Object.values(R).filter(o => o !== r && o.spot).map(o => o.spot.col + ',' + o.spot.row));
  const free = spots[kind].filter(s => !taken.has(s.col + ',' + s.row));
  return free.length ? { ...free[Math.floor(Math.random() * free.length)], kind } : null;
}
function tickBreak(r) {
  const ch = office.characters.get(r.charId);
  if (!ch || r.errand || r.busy) return;
  const t = now();
  if (r.phase === 'desk') {
    const seat = seatOf(r);
    if (ch.state === 'idle' && ch.path.length === 0 && seat && !at(ch, { col: seat.seatCol, row: seat.seatRow })) office.sendToSeat(r.charId);
    if (t > r.nextBreak && ch.state === 'type') {
      const s = pickSpot(r);
      if (s && office.walkToTile(r.charId, s.col, s.row)) { r.spot = s; r.phase = 'break-go'; r.breakUntil = t + 30; }
      else r.nextBreak = t + rand(20, 60);
    }
  } else if (r.phase === 'break-go') {
    if (ch.state === 'idle' && at(ch, r.spot)) {
      r.phase = 'break'; r.breakUntil = t + rand(10, 25);
      const mate = Object.values(R).find(o => o !== r && o.phase === 'break' && o.spot && o.spot.kind === r.spot.kind);
      if (mate) { say(r.charId, CHAT[Math.floor(Math.random() * CHAT.length)], 3, 'idle'); setTimeout(() => say(mate.charId, CHAT[Math.floor(Math.random() * CHAT.length)], 3, 'idle'), 1400); }
    } else if (t > r.breakUntil) { r.phase = 'desk'; r.spot = null; office.sendToSeat(r.charId); }
  } else if (r.phase === 'break' && t > r.breakUntil) {
    r.phase = 'desk'; r.spot = null; r.nextBreak = t + rand(45, 150); office.sendToSeat(r.charId);
  }
}
// Keep the engine from wandering on its own: an idle agent stays seated, or stands where we sent it.
function pin() {
  for (const ch of office.getCharacters()) {
    if (ch.isActive || ch.isSubagent) continue;
    if (ch.state === 'type') ch.seatTimer = Math.max(ch.seatTimer, 60);
    if (ch.state === 'idle') ch.wanderTimer = Math.max(ch.wanderTimer, 60);
  }
}

// ── events -> characters ─────────────────────────────────────────────────────
const IDLE_AFTER_S = 300; // a run that says nothing for 5 minutes is treated as finished
const runs = new Map();   // run key -> { rid, charId, last, session }
let pending = null;       // the Director's last delegation, waiting for its subagentStart

function rosterFor(ev) {
  if (!ev.agent_type) return R[director.id];
  const a = byType[ev.agent_type];
  return a ? R[a.id] : R[helpers.id];
}
function runKey(ev) {
  return ev.agent_type ? 'agent:' + (ev.agent_id || ev.agent_type) : 'session:' + ev.session_id;
}
function charFor(r, key) {
  const known = runs.get(key);
  if (known) return known.charId;
  let charId;
  if (!r.owner || r.owner === key) { r.owner = key; charId = r.charId; }
  else { charId = office.addSubagent(r.charId, key); r.clones.set(key, charId); charToRoster.set(charId, r.a.id); }
  runs.set(key, { rid: r.a.id, charId, last: 0 });
  return charId;
}
function endRun(key, live) {
  const run = runs.get(key);
  if (!run) return null;
  const r = R[run.rid];
  runs.delete(key);
  let wasOwner = false;
  if (r.owner === key) {
    wasOwner = true;
    r.owner = null;
    office.setAgentTool(run.charId, null);
    if (!r.errand) office.setAgentActive(run.charId, false);
  } else {
    r.clones.delete(key);
    const remove = () => office.removeSubagent(r.charId, key);
    live ? setTimeout(remove, 2500) : remove();
  }
  r.busy = !!r.owner || r.clones.size > 0;
  if (!r.busy) { r.status = 'idle'; r.tool = null; r.nextBreak = now() + rand(8, 20); }
  return wasOwner ? r : null;
}
// A field of a tool's input. detail is JSON whose `input` is itself a JSON string, cut at 1.5k characters, so the
// inner parse can fail; then read the field with a regex up to the cut.
function detailText(ev, field) {
  let input = '';
  try { input = JSON.parse(ev.detail || '{}').input || ''; } catch { return ''; }
  let v = '';
  try { v = JSON.parse(input)[field] || ''; } catch {
    const m = input.match(new RegExp('"' + field + '": "((?:[^"\\\\]|\\\\.)*)'));
    if (m) { try { v = JSON.parse('"' + m[1] + '"'); } catch { v = m[1]; } }
  }
  return String(v).replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
}
// the first sentence: a stop followed by a space or the end ("CC0 1.0" is not a sentence end)
const firstSentence = s => (s.match(/^.{8,}?[.!?](?=\s|$)/) || [s])[0];

const ENDS = new Set(['turnEnd', 'subagentEnd', 'sessionEnd']);
const evDetail = ev => { try { return JSON.parse(ev.detail || '{}'); } catch { return {}; } };
function apply(ev, live) {
  // Chain events (orchestrator.py: session 'chain-<id>', no agent_type) are not a character's work: without this they
  // would pass as a Director event and spawn a phantom Director clone. They show in the run/audit feeds only.
  if (ev.hook_event === 'orchestrator') return;
  const r = rosterFor(ev);
  const key = runKey(ev);
  // Headless runs (M3, runner_claude.py). runStart: the Director walks over with the task; the agent goes to its desk.
  // runEnd: the agent reports back to the Director with its result's first sentence.
  if (ev.kind === 'runStart') {
    const d = evDetail(ev);
    const charId = charFor(r, key);
    Object.assign(runs.get(key), { last: ev.ts, session: ev.session_id, headless: true });
    r.busy = true; r.last = ev.ts; r.status = ev.status || 'task'; r.task = d.title || '';
    r.sleeping = false;
    office.setAgentActive(charId, true);
    if (charId === r.charId) { r.phase = 'desk'; r.spot = null; office.sendToSeat(charId); }
    if (live && charId === r.charId) errand(R[director.id], r, r.a.name + ', ' + (d.title || 'one for you.'), 'On it.');
    return;
  }
  if (ev.kind === 'runEnd') {
    const d = evDetail(ev);
    r.status = ev.status || 'run ended'; r.last = ev.ts;
    doneRuns.add(key);
    if (runs.has(key)) endRun(key, live);
    if (d.state === 'paused-usage') { r.sleeping = true; return; }   // asleep at the desk (A5), no report
    if (live && r !== R[director.id]) {
      r.waitingToReport = true;
      handbacks.push({ from: r, line: ev.status || 'Done.', reply: d.state === 'done' ? 'Thanks, ' + r.a.name + '.' : 'Noted, ' + r.a.name + '.' });
    }
    return;
  }
  if (ENDS.has(ev.kind)) {
    // a main-session turn end also ends any subagent runs it left open
    if (ev.kind !== 'subagentEnd') for (const [k, run] of runs) if (k.startsWith('agent:') && run.session === ev.session_id) endRun(k, live);
    r.status = ev.status || ev.kind; r.last = ev.ts;
    const ended = endRun(key, live);
    // hand-back: the agent walks to the Director and reports
    if (live && ended && ev.kind === 'subagentEnd' && ended !== R[director.id]) {
      const line = ended.report ? 'Done: ' + firstSentence(ended.report) : 'Done' + (ended.task ? ': ' + ended.task : '.');
      // queued: it waits at its desk until the Director is back in its chair (a fast run must not cross the
      // Director's own delegation walk in the hall)
      ended.waitingToReport = true;
      handbacks.push({ from: ended, line, reply: 'Thanks, ' + ended.a.name + '.' });
      ended.report = '';
    }
    return;
  }
  if (ev.kind === 'guardWouldBlock') { r.status = 'guard: ' + (ev.status || 'would block'); r.last = ev.ts; return; }
  if (ev.kind === 'guardBlock') {   // a headless run's tool call that guard.py refused (M3)
    r.status = ev.status || 'BLOCKED'; r.last = ev.ts;
    const run = runs.get(key);
    if (live) say(run ? run.charId : r.charId, '✋ ' + (ev.status || 'blocked').replace(/ \(allowed:.*$/, ''), 6);
    return;
  }
  const charId = charFor(r, key);
  const run = runs.get(key);
  run.last = ev.ts; run.session = ev.session_id;
  r.last = ev.ts; r.busy = true;
  const ch = office.characters.get(charId);
  const isOwner = charId === r.charId;
  if (!(isOwner && r.errand)) {
    const wasIdle = ch && !ch.isActive;
    office.setAgentActive(charId, true);
    if (isOwner && wasIdle && ch.seatId) { r.phase = 'desk'; r.spot = null; office.sendToSeat(charId); }
  }
  if (ev.kind === 'toolStart') {
    office.setAgentTool(charId, ev.tool_name || null);
    office.clearPermissionBubble(charId);
    r.tool = ev.tool_name; r.status = ev.status || ev.tool_name;
    if (!ev.agent_type && (ev.tool_name === 'Agent' || ev.tool_name === 'Task'))
      pending = { task: (ev.status || '').replace(/^Subtask:\s*/, '') || detailText(ev, 'description'), ts: ev.ts, session: ev.session_id };
    if (ev.agent_type && ev.tool_name === 'SubagentHandback') r.report = detailText(ev, 'message');
  } else if (ev.kind === 'toolFail') {
    r.status = 'failed: ' + (ev.status || ev.tool_name || 'tool');
  } else if (ev.kind === 'permissionRequest') {
    if (live) office.showPermissionBubble(charId);
    r.status = 'needs you: ' + (ev.status || 'permission');
  } else if (ev.kind === 'subagentStart' || ev.kind === 'sessionStart') {
    r.status = ev.status || 'started';
    // delegation: the Director walks over and hands the task to the agent that just started
    if (ev.kind === 'subagentStart' && pending && ev.ts - pending.ts < 20 && pending.session === ev.session_id) {
      r.task = pending.task;
      if (live && isOwner) errand(R[director.id], r, r.a.name + ', ' + (pending.task || 'one for you.'), 'On it.');
      pending = null;
    }
  }
}

// A7: a headless run's state comes from the runs table, not from silence. Only runs we cannot look up (interactive
// sessions and their subagents) still time out after IDLE_AFTER_S of quiet.
let activeRuns = new Set();
const doneRuns = new Set(); // runEnd seen: a poll that started before it must not bring the run back
async function syncRuns(live) {
  let rows = [];
  try { rows = await A.get('/api/runs?active=1&limit=50'); } catch { return; }
  activeRuns = new Set(rows.map(x => 'agent:' + x.run_id));
  for (const x of rows) {
    const key = 'agent:' + x.run_id;
    if (runs.has(key) || doneRuns.has(key)) continue;
    const r = R[(agents.find(a => a.id === x.agent) || helpers).id];
    const charId = charFor(r, key);
    Object.assign(runs.get(key), { last: now(), session: x.session_id, headless: true });
    r.busy = true; r.status = 'running (from the runs table)'; r.sleeping = false;
    office.setAgentActive(charId, true);
    if (charId === r.charId) { r.phase = 'desk'; r.spot = null; office.sendToSeat(charId); }
  }
  for (const [key, run] of [...runs]) if (run.headless && !activeRuns.has(key) && now() - run.last > 30) endRun(key, live);
  let ts = [];
  try { ts = await A.get('/api/tasks?limit=50'); } catch { return; }
  for (const r of Object.values(R)) {
    const p = ts.find(t => t.state === 'paused-usage' && t.agent === r.a.id);
    r.sleeping = !!p && !r.busy;
    r.resumeAt = p ? p.resume_at : null;
  }
}
setInterval(() => {
  const t = now();
  for (const [key, run] of [...runs]) if (!run.headless && !activeRuns.has(key) && t - run.last > IDLE_AFTER_S) endRun(key, true);
  syncRuns(true);
}, 5000);
const handbacks = [];
setInterval(() => {
  const d = R[director.id], dch = office.characters.get(d.charId), seat = seatOf(d);
  const dirAtDesk = !d.errand && dch && seat && at(dch, { col: seat.seatCol, row: seat.seatRow }) && dch.state === 'type';
  if (handbacks.length && dirAtDesk) {
    const h = handbacks.shift();
    h.from.waitingToReport = false;
    if (!h.from.busy) errand(h.from, d, h.line, h.reply);
    else if ((h.tries = (h.tries || 0) + 1) < 60) { h.from.waitingToReport = true; handbacks.push(h); } // busy again: report later
  }
  for (const r of Object.values(R)) {
    if (r.sleeping) { tickSleep(r); continue; }
    if (!r.waitingToReport) tickBreak(r);
  }
}, 1000);
// paused-usage (A5): the agent sleeps at its desk with a zzz until the reset; it takes no breaks.
function tickSleep(r) {
  const ch = office.characters.get(r.charId), seat = seatOf(r);
  if (!ch || r.errand) return;
  if (r.phase !== 'desk' || (ch.state === 'idle' && ch.path.length === 0 && seat && !at(ch, { col: seat.seatCol, row: seat.seatRow }))) {
    r.phase = 'desk'; r.spot = null; office.sendToSeat(r.charId);
  }
  const b = said.get(r.charId);
  if (!b || performance.now() > b.until) say(r.charId, 'z z z', 2.6, 'idle sleep');
}

// replay the recent past silently (no talk, no breaks), then go live
const recent = await A.get('/api/events?limit=600');
const since = now() - IDLE_AFTER_S;
let lastId = 0;
for (const ev of recent) { lastId = ev.id; if (ev.ts >= since) apply(ev, false); }
await syncRuns(false);
for (const run of runs.values()) office.sendToSeat(run.charId);

const feed = [];
A.live(lastId, ev => {
  apply(ev, true);
  feed.unshift(ev); feed.length = Math.min(feed.length, 12);
  renderSide();
});

// ── canvas, labels, clicks ────────────────────────────────────────────────────
const canvas = document.querySelector('#office');
const wrap = document.querySelector('#office-wrap');
let zoom = 2, offset = { x: 0, y: 0 }, k = 1, wrapW = 0; // k: CSS pixels per canvas pixel

// The engine caches sprites per whole-number zoom. Draw at the largest whole zoom that fits, then let CSS
// scale the canvas the rest of the way (nearest-neighbour), so a small window still fills the panel.
function fit() {
  const dpr = window.devicePixelRatio || 1;
  const w = wrap.clientWidth, h = wrap.clientHeight;
  wrapW = w;
  const want = Math.min((w * dpr) / (COLS * 16), (h * dpr) / ((ROWS + 1.5) * 16));
  zoom = Math.max(1, Math.floor(want));
  const s = Math.max(1, want / zoom);
  canvas.width = Math.round((w * dpr) / s); canvas.height = Math.round((h * dpr) / s);
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  k = w / canvas.width;
}
const shortTool = t => (t || '').replace(/^mcp__[^_]+(?:_[^_]+)*?__/, '');

const plates = cabins.map(c => {
  const el = document.createElement('div');
  el.className = 'plate';
  el.style.setProperty('--c', c.color);
  el.textContent = c.name;
  labels.appendChild(el);
  return { el, c };
});
const tags = new Map();

// Labels are centred over their point but kept inside the office panel (a tag on the far-left desk was cut off).
// Widths are measured once per text (el._w), not every frame.
function place(el, wx, wy) {
  if (!el._w) el._w = el.offsetWidth;
  const hw = el._w / 2, x = (offset.x + wx * zoom) * k;
  const cx = wrapW > 2 * hw + 4 ? Math.min(Math.max(x, hw + 2), wrapW - hw - 2) : x;
  el.style.transform = `translate(${cx}px, ${(offset.y + wy * zoom) * k}px) translate(-50%, -100%)`;
}

function drawLabels() {
  for (const { el, c } of plates) place(el, (c.door.col + 1) * 16, c.door.row * 16 + 2);
  const seen = new Set(), t = performance.now();
  for (const ch of office.getCharacters()) {
    seen.add(ch.id);
    const sit = ch.state === 'type' ? 6 : 0;
    const bubble = said.get(ch.id);
    if (bubble) {
      if (t > bubble.until) { bubble.el.remove(); said.delete(ch.id); }
      else place(bubble.el, ch.x, ch.y + sit - 33);
    }
    let el = tags.get(ch.id);
    if (!el) { el = document.createElement('div'); el.className = 'tag'; labels.appendChild(el); tags.set(ch.id, el); }
    const r = R[charToRoster.get(ch.id)];
    const tool = ch.isActive && ch.currentTool ? shortTool(ch.currentTool) : '';
    const text = (ch.isSubagent ? '+ ' : '') + (r ? r.a.name : '?') + (tool ? ' · ' + tool : '');
    if (el.textContent !== text) { el.textContent = text; el._w = 0; }
    // Only working characters carry a tag (the door plates name the cabins); a speech bubble replaces it.
    el.classList.toggle('on', !!ch.isActive);
    el.hidden = (!ch.isActive && !ch.isSubagent) || !!said.get(ch.id);
    el.style.setProperty('--c', r ? r.a.color : '#94a3b8');
    place(el, ch.x, ch.y + sit - (ch.seatId && ch.state === 'type' ? 44 : 30));
  }
  for (const [id, el] of tags) if (!seen.has(id)) { el.remove(); tags.delete(id); }
}

let loopLast = 0;
// A background or unfocused tab gets very few animation frames (measured: 3 in 2 s in the app's pane), and
// the engine caps each frame's step, so the office fell behind real time. Step by the real elapsed time.
// A hidden tab gets NO animation frames at all (2026-11-21: a headless run's walks froze mid-hall while timers ran on,
// so the Director delivered the task after the run had ended). A timer steps the simulation whenever frames stall.
function simulate() {
  const t = performance.now();
  let left = Math.min(5, (t - (loopLast || t)) / 1000);
  loopLast = t;
  while (left > 0) { const step = Math.min(0.05, left); pin(); office.update(step); pin(); left -= step; }
  for (const r of Object.values(R)) tickErrand(r);
}
setInterval(() => { if (performance.now() - loopLast > 300) simulate(); }, 250);
const loop = startGameLoop(canvas, {
  update: simulate,
  render: ctx => {
    const res = renderFrame(ctx, canvas.width, canvas.height, office.tileMap, office.furniture, office.getCharacters(),
      zoom, 0, 0, undefined, undefined, layout.tileColors, layout.cols, layout.rows, undefined, undefined, undefined,
      false, null, office.pets);
    offset = { x: res.offsetX, y: res.offsetY };
    drawLabels();
  },
});
new ResizeObserver(() => { fit(); loop.redraw(); }).observe(wrap);
fit();

canvas.addEventListener('click', e => {
  const b = canvas.getBoundingClientRect();
  const wx = ((e.clientX - b.left) / k - offset.x) / zoom, wy = ((e.clientY - b.top) / k - offset.y) / zoom;
  const id = office.getCharacterAt(wx, wy);
  if (id != null && charToRoster.has(id)) location.href = '/agent.html?id=' + encodeURIComponent(charToRoster.get(id));
});

// ── side panel ────────────────────────────────────────────────────────────────
function renderSide() {
  A.setHTML(document.querySelector('#who'), agents.map(a => {
    const r = R[a.id], n = r.clones.size;
    const st = r.sleeping ? 'asleep: usage limit' + (r.resumeAt ? ', resumes ' + new Date(r.resumeAt * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ', reset unknown') : r.busy ? r.status : r.errand ? 'talking to ' + r.errand.to.a.name : r.phase !== 'desk' && r.spot ? 'on a break (' + r.spot.kind + ')' : 'idle';
    return `<a class="who ${r.busy ? 'busy' : ''}" style="--c:${a.color}" href="/agent.html?id=${encodeURIComponent(a.id)}">
      <b>${A.esc(a.name)}</b>${n ? ` <span class="n">+${n}</span>` : ''}
      <span class="st">${A.esc(st)}</span>
      <span class="ago">${r.last ? A.ago(r.last) : ''}</span></a>`;
  }).join(''));
  A.setHTML(document.querySelector('#ticker'), feed.map(ev =>
    `<div class="ev">${A.time(ev.ts)} ${A.chip(ev.agent_type)} ${A.esc(ev.status || ev.kind)}</div>`).join('') ||
    '<div class="muted">Waiting for the next event.</div>');
}
renderSide();
setInterval(renderSide, 3000);

// ── task queue (M3): queue a headless run from here; the last few tasks underneath ──
async function renderQueue() {
  const ts = await A.get('/api/tasks?limit=5');
  const q = document.querySelector('#queue');
  // Rebuild only when the list changed: replacing the buttons every 4 s could swallow a click on "Resume now".
  const html = ts.map(t => `<div class="ev">${A.stateChip(t.state)} ${A.esc(A.roster.agents.find(a => a.id === t.agent)?.name || t.agent)}: ${A.esc(t.title)}${t.state === 'paused-usage' ? ` <button class="btn" data-resume="${A.esc(t.task_id)}">Resume now</button><div class="muted">${A.esc(t.note || '')}</div>` : ''}</div>`).join('') || '<div class="muted">No tasks yet.</div>';
  if (!A.setHTML(q, html)) return;
  q.querySelectorAll('[data-resume]').forEach(b => b.onclick = async () => {
    b.disabled = true;
    try { await A.post('/api/tasks/resume', { task_id: b.dataset.resume }); } catch (e) { b.textContent = e.message; }
    renderQueue();
  });
}
async function renderUsage() {
  let u;
  try { u = await A.get('/api/usage'); } catch { return; }
  const k = n => n == null ? '?' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n);
  const b = u.active_block, hm = t => new Date(t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const h = u.headless_today_by_agent || {};
  const g = u.gate || {}, w = g.window || {};
  const chip = `<span class="state ${g.state === 'hold' ? 'paused-usage' : g.state === 'warn' ? 'queued' : 'running'}">${A.esc(g.state || '?')}</span>`;
  const gateLine = `<div class="ev">${chip} ` +
    (w.end ? `this window: <b>${w.used}</b>${g.level ? ` of ~${g.level} units (${Math.round(100 * w.used / g.level)}%)` : ' units'}, resets ~${hm(w.end)} (predicted)` : 'no window open: nothing used in the last 5 hours') +
    (g.state === 'hold' ? `<div style="color:var(--warn)">Background runs wait${g.until === 'unknown' ? ' for Resume now' : ' until ' + hm(g.until)}: ${A.esc(g.reason)}</div>` : g.reason ? `<div class="muted">${A.esc(g.reason)}</div>` : '') + '</div>';
  document.querySelector('#usage').innerHTML = gateLine +
    (b ? `<div class="ev muted">raw: ${k(b.tokens)} tokens this window (${k(b.output)} out), mostly cache reads</div>` : '') +
    `<div class="ev">Headless today: ${Object.entries(h).map(([a, v]) => `${A.esc(a)} ${v.runs} run(s), ${k(v.output)} out`).join(', ') || 'none'}</div>` +
    (u.paused_until ? `<div class="ev" style="color:var(--warn)">Paused for a usage limit${u.paused_until === 'unknown' ? ' (reset time unknown: press Resume now when usage is back)' : ' until ' + hm(u.paused_until)}: no new runs start.</div>` : '') +
    `<div class="muted" style="font-size:11px">${A.esc(u.note)}</div>`;
}
renderUsage();
setInterval(renderUsage, 30000);
A.taskForm(document.querySelector('#taskbox'), agents.filter(a => a.headless), null, renderQueue);
renderQueue();
setInterval(renderQueue, 4000);
window.__office = { office, R, runs, say, errand }; // for debugging in the console
