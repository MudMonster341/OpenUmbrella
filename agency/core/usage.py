"""Usage ledger, 5-hour blocks and usage-limit detection for the agency (M3 step 5). Stdlib only.

    python agency/core/usage.py scan       incremental scan of Claude Code's local JSONL logs into agency.db
    python agency/core/usage.py summary    the active block, today per model, recent limit hits (JSON)

Ported, not copied (all three sources are MIT; see agency/borrowed/usage-tools/UNDERSTANDING.md, agency/THIRD_PARTY.md):
- data dirs:        ccusage 7e789e8b rust/adapters/claude/src/home.rs:104-137 (CLAUDE_CONFIG_DIR, ~/.config/claude, ~/.claude)
- parse + dedup:    ccusage daily.rs:415-488, 533-576 and lib.rs:392-415 (key message.id + requestId; a main-thread entry
                    beats a sidechain one, then the larger token total wins)
- attribution:      claude-usage 3eea1544 scanner.py:235-260 (isSidechain, agentId, a /subagents/ path)
- incremental scan: claude-usage scanner.py:50-131, changed to a BYTE offset per file that never consumes a half-written
                    last line (theirs counted lines and lost data)
- 5-hour blocks:    ccusage blocks.rs:53-168 (start = first entry floored to the UTC hour; a new block after 5 h from the
                    start or a 5 h gap); burn rate: blocks.rs:599-652 and Usage-Monitor c59a83bf core/calculations.py:94-188
- limit hits:       ccusage lib.rs:840-865 (`Claude AI usage limit reached|<epoch>`) and Usage-Monitor data/analyzer.py:254-420
                    (`wait N minutes`). Added: the wording CLI 2.1.266-2.1.325 actually wrote on this machine, read from
                    its own logs on 2026-11-21: "You've hit your 5-hour limit · resets 6pm (Asia/Dubai)", "... weekly limit
                    · resets Nov 21, 1pm (...)", "... session limit ...", "... monthly spend limit · ... resets 1am (...)".
- P90 ceiling:      Usage-Monitor core/p90_calculator.py:17-49, seeded only with OUR measured blocks that hit a limit.

What no tool knows: the real Pro limit. The block totals here are an estimate from the logs; the limit message is the
only real signal. Headless runs have no status line, so the official rate_limits percentage is not captured (not built).
"""
import calendar
import datetime as dt
import json
import os
import re
import statistics
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
BLOCK_S = 5 * 3600

SCHEMA = """
CREATE TABLE IF NOT EXISTS usage (            -- one row per headless run (from stream-json's result)
    run_id        TEXT PRIMARY KEY,
    ts            REAL NOT NULL,
    agent         TEXT,
    model         TEXT,
    input_tokens  INTEGER, output_tokens INTEGER, cache_read INTEGER, cache_create INTEGER,
    cost_usd      REAL,            -- the CLI's own figure; on a subscription it is notional, nothing is billed
    turns         INTEGER,
    duration_ms   INTEGER
);
CREATE TABLE IF NOT EXISTS turns (            -- the ledger: one row per assistant message in Claude Code's logs
    msg_key       TEXT PRIMARY KEY,           -- message.id + requestId
    ts            REAL NOT NULL,
    session_id    TEXT,
    project       TEXT,
    model         TEXT,
    input_tokens  INTEGER, output_tokens INTEGER, cache_read INTEGER, cache_create INTEGER,
    total         INTEGER,
    sidechain     INTEGER,                    -- 1 = inside a subagent
    agent_id      TEXT
);
CREATE INDEX IF NOT EXISTS turns_ts ON turns(ts);
CREATE TABLE IF NOT EXISTS scan_files (path TEXT PRIMARY KEY, offset INTEGER NOT NULL, size INTEGER, mtime REAL);
CREATE TABLE IF NOT EXISTS limit_hits (
    ts REAL NOT NULL, text TEXT NOT NULL, kind TEXT, reset_at REAL, source TEXT,
    PRIMARY KEY (ts, text)
);
"""


def ensure(con):
    con.executescript(SCHEMA)


# ── per headless run ───────────────────────────────────────────────────────────

def record_run(con, run_id, agent, model, result):
    """One row from stream-json's final `result` message. Returns the usage dict stored on the run."""
    ensure(con)
    u = (result or {}).get("usage") or {}
    row = {"input_tokens": u.get("input_tokens"), "output_tokens": u.get("output_tokens"),
           "cache_read": u.get("cache_read_input_tokens"), "cache_create": u.get("cache_creation_input_tokens"),
           "cost_usd": (result or {}).get("total_cost_usd"), "turns": (result or {}).get("num_turns"),
           "duration_ms": (result or {}).get("duration_ms")}
    con.execute("INSERT OR REPLACE INTO usage (run_id, ts, agent, model, input_tokens, output_tokens, cache_read,"
                " cache_create, cost_usd, turns, duration_ms) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                (run_id, time.time(), agent, model, row["input_tokens"], row["output_tokens"], row["cache_read"],
                 row["cache_create"], row["cost_usd"], row["turns"], row["duration_ms"]))
    con.commit()
    return row


# ── limit-hit detection ────────────────────────────────────────────────────────

MONTHS = {m.lower(): i for i, m in enumerate(calendar.month_abbr) if m}
RE_EPOCH = re.compile(r"Claude AI usage limit reached\|(\d{9,11})")
RE_HIT = re.compile(r"(?:You've hit your|You have hit your|reached your) ([\w\- ]+?) limit", re.I)
RE_RESET = re.compile(r"resets (?:(?P<mon>[A-Z][a-z]{2}) (?P<day>\d{1,2}), )?(?P<h>\d{1,2})(?::(?P<m>\d{2}))?\s*(?P<ap>am|pm)"
                      r"(?: \((?P<tz>[A-Za-z_]+/[A-Za-z_]+)\))?", re.I)
RE_WAIT = re.compile(r"(?:wait|try again in) (\d{1,4}) minutes?", re.I)


def _zone(name):
    try:
        from zoneinfo import ZoneInfo
        return ZoneInfo(name) if name else None
    except Exception:  # Windows without the tzdata package: fall back to this machine's local time
        return None


def parse_reset(text, now=None):
    """The reset time in a limit message as a unix time, or None when the message names none."""
    now = now or time.time()
    m = RE_EPOCH.search(text)
    if m:
        return float(m.group(1))
    m = RE_RESET.search(text)
    if m:
        h = int(m.group("h")) % 12 + (12 if m.group("ap").lower() == "pm" else 0)
        mi = int(m.group("m") or 0)
        tz = _zone(m.group("tz"))
        base = dt.datetime.fromtimestamp(now, tz) if tz else dt.datetime.fromtimestamp(now)
        if m.group("mon"):
            year = base.year + (1 if MONTHS[m.group("mon").lower()] < base.month else 0)
            t = base.replace(year=year, month=MONTHS[m.group("mon").lower()], day=int(m.group("day")), hour=h, minute=mi,
                             second=0, microsecond=0)
        else:
            t = base.replace(hour=h, minute=mi, second=0, microsecond=0)
            if t.timestamp() <= now:
                t += dt.timedelta(days=1)
        return t.timestamp()
    m = RE_WAIT.search(text)
    if m:
        return now + 60 * int(m.group(1))
    return None


def limit_text(text):
    """True when this text is a usage-limit message (not just any 429 or a report that mentions limits)."""
    return bool(RE_EPOCH.search(text) or RE_HIT.search(text) or ("usage limit" in text.lower() and "reset" in text.lower()))


def _texts_of(msg):
    """The error texts in one stream-json / JSONL message that may carry a limit: only API-error messages, error
    results and system errors. A normal assistant reply is never read, so a report ABOUT limits cannot pause a run."""
    out = []
    if msg.get("isApiErrorMessage") or msg.get("error") == "rate_limit":
        content = (msg.get("message") or {}).get("content")
        if isinstance(content, list):
            out += [c.get("text", "") for c in content if isinstance(c, dict)]
        elif isinstance(content, str):
            out.append(content)
    if msg.get("type") == "result" and msg.get("is_error"):
        out.append(str(msg.get("result") or ""))
        out += [str(e) for e in msg.get("errors") or []]
    if msg.get("type") == "system" and "error" in str(msg.get("subtype") or ""):
        out.append(json.dumps(msg)[:2000])
    return out


def detect_limit_hit(lines, now=None):
    """lines: raw stream-json lines and, last, the stderr text. Returns {text, kind, resume_at} or None."""
    for line in lines:
        texts = []
        try:
            msg = json.loads(line)
            if isinstance(msg, dict):
                texts = _texts_of(msg)
        except ValueError:
            texts = [line]  # stderr or a non-JSON line
        for t in texts:
            if t and limit_text(t):
                kind = RE_HIT.search(t)
                return {"text": t[:300], "kind": kind.group(1).strip() if kind else "usage",
                        "resume_at": parse_reset(t, now)}
    return None


def paused_until(con, now=None):
    """A usage limit is account-wide: while any task is paused-usage, no new run starts. Returns the latest resume_at
    (inf when a paused task has no known reset time: only "Resume now" clears it), or None when nothing is paused or
    the latest resume_at is not after `now` (default: the wall clock)."""
    now = time.time() if now is None else now
    rows = con.execute("SELECT resume_at FROM tasks WHERE state = 'paused-usage'").fetchall()
    if not rows:
        return None
    if any(r[0] is None for r in rows):
        return float("inf")
    latest = max(r[0] for r in rows)
    return latest if latest > now else None


# ── the ledger: scan Claude Code's own JSONL logs ─────────────────────────────

def data_dirs():
    env = os.environ.get("CLAUDE_CONFIG_DIR")
    cands = [p.strip() for p in env.split(",")] if env else [os.path.join(os.path.expanduser("~"), ".config", "claude"),
                                                           os.path.join(os.path.expanduser("~"), ".claude")]
    return [os.path.join(p, "projects") for p in cands if p and os.path.isdir(os.path.join(p, "projects"))]


def _ts(s):
    try:
        return dt.datetime.fromisoformat(str(s).replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def _upsert_turn(con, row):
    # a main-thread entry beats a sidechain one; otherwise the larger total wins (streamed messages grow)
    con.execute("""INSERT INTO turns (msg_key, ts, session_id, project, model, input_tokens, output_tokens, cache_read,
                   cache_create, total, sidechain, agent_id) VALUES (:k,:ts,:sid,:proj,:model,:i,:o,:cr,:cc,:tot,:side,:aid)
                   ON CONFLICT(msg_key) DO UPDATE SET ts=excluded.ts, model=excluded.model, input_tokens=excluded.input_tokens,
                   output_tokens=excluded.output_tokens, cache_read=excluded.cache_read, cache_create=excluded.cache_create,
                   total=excluded.total, sidechain=excluded.sidechain, agent_id=excluded.agent_id
                   WHERE (excluded.sidechain < turns.sidechain)
                      OR (excluded.sidechain = turns.sidechain AND excluded.total > turns.total)""", row)


def _line(con, raw, path, project):
    if b'"usage"' not in raw and b"isApiErrorMessage" not in raw:
        return 0
    try:
        d = json.loads(raw)
    except ValueError:
        return 0
    if not isinstance(d, dict):
        return 0
    for t in _texts_of(d):
        if limit_text(t):
            ts = _ts(d.get("timestamp")) or time.time()
            kind = RE_HIT.search(t)
            con.execute("INSERT OR IGNORE INTO limit_hits (ts, text, kind, reset_at, source) VALUES (?,?,?,?,?)",
                        (ts, t[:300], kind.group(1).strip() if kind else "usage", parse_reset(t, ts), os.path.basename(path)))
    m = d.get("message") if isinstance(d.get("message"), dict) else {}
    if isinstance(m.get("message"), dict):  # subagent progress lines nest the message one level deeper
        m = m["message"]
    u = m.get("usage")
    if d.get("type") != "assistant" or not isinstance(u, dict) or not m.get("id"):
        return 0
    ts = _ts(d.get("timestamp"))
    if ts is None:
        return 0
    i, o = int(u.get("input_tokens") or 0), int(u.get("output_tokens") or 0)
    cr, cc = int(u.get("cache_read_input_tokens") or 0), int(u.get("cache_creation_input_tokens") or 0)
    side = 1 if (d.get("isSidechain") or d.get("agentId") or "/subagents/" in path.replace("\\", "/")) else 0
    _upsert_turn(con, {"k": "%s:%s" % (m["id"], d.get("requestId") or ""), "ts": ts, "sid": d.get("sessionId"),
                       "proj": project, "model": m.get("model"), "i": i, "o": o, "cr": cr, "cc": cc,
                       "tot": i + o + cr + cc, "side": side, "aid": d.get("agentId")})
    return 1


def scan(con, max_seconds=None):
    """Incremental: each file is read from its stored byte offset; a last line without a newline is left for later."""
    ensure(con)
    started, files, turns = time.time(), 0, 0
    known = {r[0]: r[1] for r in con.execute("SELECT path, offset FROM scan_files")}
    for root in data_dirs():
        for dirpath, _, names in os.walk(root):
            for n in names:
                if not n.endswith(".jsonl"):
                    continue
                path = os.path.join(dirpath, n)
                try:
                    size = os.path.getsize(path)
                except OSError:
                    continue
                off = known.get(path, 0)
                if off > size:      # the file was rewritten: start again
                    off = 0
                if off == size:
                    continue
                project = os.path.relpath(path, root).replace("\\", "/").split("/")[0]
                with open(path, "rb") as f:
                    f.seek(off)
                    data = f.read(size - off)
                end = data.rfind(b"\n")
                if end < 0:
                    continue
                for raw in data[:end].split(b"\n"):
                    turns += _line(con, raw, path, project)
                con.execute("INSERT OR REPLACE INTO scan_files (path, offset, size, mtime) VALUES (?,?,?,?)",
                            (path, off + end + 1, size, os.path.getmtime(path)))
                con.commit()
                files += 1
                if max_seconds and time.time() - started > max_seconds:
                    return {"files": files, "turns": turns, "seconds": round(time.time() - started, 1), "partial": True}
    return {"files": files, "turns": turns, "seconds": round(time.time() - started, 1), "partial": False}


# ── 5-hour blocks, burn rate, ceiling ─────────────────────────────────────────

def blocks(con, since=None):
    rows = con.execute("SELECT ts, total, output_tokens, model FROM turns WHERE ts >= ? ORDER BY ts", (since or 0,)).fetchall()
    out, cur = [], None
    for ts, total, outp, model in rows:
        if cur is None or ts - cur["start"] > BLOCK_S or ts - cur["last"] > BLOCK_S:
            start = ts - ts % 3600  # floored to the UTC hour: ccusage's guess at Anthropic's window, not documented
            cur = {"start": start, "end": start + BLOCK_S, "first": ts, "last": ts, "tokens": 0, "output": 0, "n": 0, "models": {}}
            out.append(cur)
        cur["last"] = ts
        cur["tokens"] += total or 0
        cur["output"] += outp or 0
        cur["n"] += 1
        cur["models"][model or "?"] = cur["models"].get(model or "?", 0) + (total or 0)
    return out


# -- the gate: when may a background run start? (2026-11-21, the user: "get the specific time and start at that time")

# Relative weights, so tokens of different kinds and models add up to one measure ("units", millions). They follow
# Anthropic's API price ratios (cache read 0.1x input, cache write 1.25x, output 5x; opus/fable ~5x haiku, sonnet ~3x).
# Pro limits are not published; this is an assumption that made past limit hits line up better than raw tokens did
# (5-hour hits in Nov 2026: 17M-130M raw tokens, 6-63 units).
KIND_WEIGHT = {"input_tokens": 1.0, "output_tokens": 5.0, "cache_read": 0.1, "cache_create": 1.25}
WARN_AT, HOLD_AT = 0.6, 0.8          # of the learned level
LEVEL_DAYS = 30                       # learn only from recent hits: plans and models change


def _family(model):
    m = (model or "").lower()
    return 5.0 if ("opus" in m or "fable" in m) else 3.0 if "sonnet" in m else 1.0 if "haiku" in m else 0.0


def units(con, start, end):
    rows = con.execute("SELECT model, SUM(input_tokens), SUM(output_tokens), SUM(cache_read), SUM(cache_create) FROM turns"
                       " WHERE ts >= ? AND ts <= ? GROUP BY model", (start, end)).fetchall()
    return sum(_family(m) * (KIND_WEIGHT["input_tokens"] * (i or 0) + KIND_WEIGHT["output_tokens"] * (o or 0)
                              + KIND_WEIGHT["cache_read"] * (cr or 0) + KIND_WEIGHT["cache_create"] * (cc or 0))
               for m, i, o, cr, cc in rows) / 1e6


def learned_level(con, now=None):
    """The median units at which a 5-hour/session limit was first hit in a window, over the last LEVEL_DAYS.
    Hits in the first 10 minutes of a window are retries after an earlier limit and are skipped.
    AGENCY_USAGE_LEVEL overrides it (tests, or the user's own figure). Returns (level or None, number of windows)."""
    if os.environ.get("AGENCY_USAGE_LEVEL"):
        return float(os.environ["AGENCY_USAGE_LEVEL"]), 0
    now = now or time.time()
    bl = blocks(con, since=now - (LEVEL_DAYS + 1) * 86400)
    seen, vals = set(), []
    for (ts,) in con.execute("SELECT ts FROM limit_hits WHERE kind IN ('5-hour', 'session') AND ts > ? ORDER BY ts",
                             (now - LEVEL_DAYS * 86400,)):
        b = next((b for b in bl if b["start"] <= ts <= b["end"]), None)
        if not b or b["start"] in seen or ts - b["first"] < 600:
            continue
        seen.add(b["start"])
        u = units(con, b["start"], ts)
        if u >= 1:
            vals.append(u)
    return (statistics.median(vals) if vals else None), len(vals)


def window(con, now=None):
    """The current 5-hour window: its predicted end (the reset), the units used so far, and the pace over the last hour."""
    now = now or time.time()
    bl = blocks(con, since=now - 2 * BLOCK_S)
    b = bl[-1] if bl and now < bl[-1]["end"] and now - bl[-1]["last"] < BLOCK_S else None
    if not b:
        return {"start": None, "end": None, "used": 0.0, "per_hour": 0.0}
    return {"start": b["start"], "end": b["end"], "used": round(units(con, b["start"], now), 2),
            "per_hour": round(units(con, max(b["start"], now - 3600), now), 2)}


def gate(con, now=None):
    """Whether a background run may start now. Real signals first, the estimate last:
      1. a task paused on a limit hit (its resume_at came from Claude's own message);
      2. a limit message in ANY session's log whose reset time is still ahead (you hit it interactively);
      3. this window is already heavy (>= HOLD_AT of the learned level): wait for the predicted reset.
    Returns {state: ok|warn|hold, until, reason, window, level, level_from}."""
    now = now or time.time()
    w = window(con, now)
    level, n = learned_level(con, now)
    out = {"state": "ok", "until": None, "reason": "", "window": w, "level": level and round(level, 1), "level_from": n,
           "warn_at": WARN_AT, "hold_at": HOLD_AT}
    paused = paused_until(con, now) if con.execute("SELECT 1 FROM sqlite_master WHERE name='tasks'").fetchone() else None
    if paused:
        return dict(out, state="hold", until=paused, reason="a task is paused on a usage limit")
    hit = con.execute("SELECT reset_at, text FROM limit_hits WHERE reset_at > ? AND ts > ? ORDER BY reset_at DESC LIMIT 1",
                      (now, now - 8 * 86400)).fetchone()
    if hit:
        return dict(out, state="hold", until=hit[0], reason="Claude said: " + hit[1][:120])
    if level and w["end"]:
        frac = w["used"] / level
        out["fraction"] = round(frac, 2)
        if frac >= HOLD_AT:
            return dict(out, state="hold", until=w["end"],
                        reason="this window is at %d%% of the level where limits were hit before (estimate)" % (100 * frac))
        if frac >= WARN_AT:
            return dict(out, state="warn", reason="this window is at %d%% of that level (estimate)" % (100 * frac))
    return out


def _json_until(v):
    return "unknown" if v == float("inf") else v   # JSON has no Infinity


def summary(con, now=None):
    ensure(con)
    now = now or time.time()
    bl = blocks(con, since=now - 8 * 86400)
    active = bl[-1] if bl and now < bl[-1]["end"] and now - bl[-1]["last"] < BLOCK_S else None
    burn = None
    if active:
        hour = con.execute("SELECT COALESCE(SUM(total),0), MIN(ts) FROM turns WHERE ts >= ?", (max(active["start"], now - 3600),)).fetchone()
        mins = max(1.0, (now - (hour[1] or now)) / 60)
        burn = {"tokens_per_min": round(hour[0] / mins), "projected_block_total": round(active["tokens"] + hour[0] / mins * max(0, (active["end"] - now) / 60))}
    hits = [dict(zip(("ts", "text", "kind", "reset_at"), r)) for r in
            con.execute("SELECT ts, text, kind, reset_at FROM limit_hits ORDER BY ts DESC LIMIT 10")]
    # P90 of the block totals at which a 5-hour/session limit was hit (our own measurements; empty = unknown)
    at_limit = []
    for h in con.execute("SELECT ts FROM limit_hits WHERE kind IN ('5-hour', 'session')"):
        b = next((b for b in bl if b["start"] <= h[0] <= b["end"] + 60), None)
        if b:
            at_limit.append(b["tokens"])
    ceiling = (statistics.quantiles(at_limit, n=10)[-1] if len(at_limit) >= 2 else (at_limit[0] if at_limit else None))
    day0 = dt.datetime.combine(dt.date.today(), dt.time()).timestamp()
    today = {r[0] or "?": {"tokens": r[1], "output": r[2], "messages": r[3]} for r in
             con.execute("SELECT model, SUM(total), SUM(output_tokens), COUNT(*) FROM turns WHERE ts >= ? GROUP BY model", (day0,))}
    runs = {r[0]: {"runs": r[1], "output": r[2], "cache_read": r[3], "cache_create": r[4]} for r in
            con.execute("SELECT agent, COUNT(*), SUM(output_tokens), SUM(cache_read), SUM(cache_create) FROM usage WHERE ts >= ? GROUP BY agent", (day0,))}
    return {"active_block": active and {k: active[k] for k in ("start", "end", "tokens", "output", "n", "models")},
            "burn": burn, "ceiling_estimate": ceiling, "ceiling_from_blocks": len(at_limit),
            "today_by_model": today, "headless_today_by_agent": runs, "limit_hits": hits,
            "paused_until": _json_until(paused_until(con)) if con.execute("SELECT 1 FROM sqlite_master WHERE name='tasks'").fetchone() else None,
            "gate": (lambda g: dict(g, until=_json_until(g["until"])))(gate(con, now)),
            "note": "Estimate from Claude Code's local logs. The real Pro limit is not published; the limit message is the only real signal."}


def main():
    sys.path.insert(0, HERE)
    import db
    con = db.connect(timeout=10)
    cmd = sys.argv[1] if len(sys.argv) > 1 else "summary"
    if cmd == "scan":
        print(json.dumps(scan(con)))
    else:
        print(json.dumps(summary(con), indent=1, default=str))
    return 0


if __name__ == "__main__":
    sys.exit(main())
