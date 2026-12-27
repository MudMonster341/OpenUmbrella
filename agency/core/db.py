"""agency event store: one SQLite file, stdlib only.

The hook (core/hooks/emit.py) writes here directly, so events are kept even when the
server is not running. The server (server/app.py) reads and streams them.
The file lives in agency/workspace/, which is private (tools/publish/private_paths.txt).
"""
import json
import os
import sqlite3
import time

AGENCY_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.environ.get("AGENCY_DB") or os.path.join(AGENCY_DIR, "workspace", "agency.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS events (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    ts          REAL    NOT NULL,          -- unix seconds
    session_id  TEXT    NOT NULL,
    agent_id    TEXT,                      -- set when the event comes from inside a subagent
    agent_type  TEXT,                      -- e.g. market-researcher; NULL = the main session
    hook_event  TEXT    NOT NULL,          -- the Claude Code hook name
    kind        TEXT    NOT NULL,          -- normalised: toolStart, toolEnd, subagentStart, ...
    tool_name   TEXT,
    tool_use_id TEXT,
    status      TEXT,                      -- one human line, e.g. "Reading CONTEXT.md"
    cwd         TEXT,
    detail      TEXT                       -- JSON: truncated input / output / extras, for the audit page
);
CREATE INDEX IF NOT EXISTS events_session ON events(session_id, id);
CREATE INDEX IF NOT EXISTS events_agent   ON events(agent_type, id);

CREATE TABLE IF NOT EXISTS runs (            -- one row per headless run (runner_claude.py, from M3 on)
    run_id      TEXT PRIMARY KEY,
    session_id  TEXT NOT NULL,
    agent_type  TEXT,
    model       TEXT,
    started     REAL,
    ended       REAL,
    state       TEXT,
    note        TEXT
);

CREATE TABLE IF NOT EXISTS tasks (           -- the orchestrator's queue (used from M3 on)
    task_id     TEXT PRIMARY KEY,
    created     REAL NOT NULL,
    agent       TEXT NOT NULL,
    title       TEXT NOT NULL,
    state       TEXT NOT NULL DEFAULT 'queued',  -- queued running needs-you paused-usage done failed
    priority    INTEGER NOT NULL DEFAULT 5,
    resume_at   REAL,
    payload     TEXT
);

CREATE TABLE IF NOT EXISTS chains (          -- orchestrator.py: one row per brief taken through the stages
    chain_id    TEXT PRIMARY KEY,
    created     REAL NOT NULL,
    updated     REAL,
    mode        TEXT NOT NULL,               -- story | oneoff
    brief       TEXT,
    links       TEXT,                        -- JSON list, may be empty
    state       TEXT NOT NULL DEFAULT 'running',   -- running awaiting-approval done failed stopped
    stage       TEXT,
    round       INTEGER NOT NULL DEFAULT 1,
    folder      TEXT,                        -- repo-relative: agency/workspace/chains/<chain_id>
    note        TEXT,
    source      TEXT
);

CREATE TABLE IF NOT EXISTS approvals (       -- orchestrator.py: a stage that waits for the user
    approval_id INTEGER PRIMARY KEY AUTOINCREMENT,
    chain_id    TEXT NOT NULL,
    stage       TEXT NOT NULL,
    created     REAL NOT NULL,
    decided     REAL,
    decision    TEXT,                        -- approve | send-back | reject | NULL while waiting
    note        TEXT
);
"""


# Columns added after M1, by milestone. connect() adds any that an older agency.db lacks.
ADDED_COLUMNS = {
    "runs": [("task_id", "TEXT"), ("agent", "TEXT"), ("pid", "INTEGER"), ("exit_code", "INTEGER"),
             ("result", "TEXT"), ("usage", "TEXT"), ("report_path", "TEXT")],
    "tasks": [("brief", "TEXT"), ("model", "TEXT"), ("updated", "REAL"), ("run_id", "TEXT"), ("note", "TEXT"),
              ("source", "TEXT"), ("chain_id", "TEXT"), ("stage", "TEXT"),
              ("scheduled_at", "TEXT")],     # UTC ISO 'YYYY-MM-DDTHH:MM:SSZ', "not before"; NULL = any time (claim_task honours it)
    "chains": [("scheduled_at", "TEXT"),     # the same format; the reel-job queue's "not before" (state 'queued')
               ("priority", "INTEGER DEFAULT 0")],   # chains: HIGHER first (tasks.priority is the opposite: LOWER first)
}
TASK_STATES = ("queued", "running", "needs-you", "paused-usage", "done", "failed")


def _migrate(con):
    for table, cols in ADDED_COLUMNS.items():
        have = {r[1] for r in con.execute("PRAGMA table_info(%s)" % table)}
        for name, typ in cols:
            if name not in have:
                con.execute("ALTER TABLE %s ADD COLUMN %s %s" % (table, name, typ))
    con.commit()


def connect(path=None, timeout=2.0):
    path = path or DB_PATH
    os.makedirs(os.path.dirname(path), exist_ok=True)
    con = sqlite3.connect(path, timeout=timeout)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL")      # readers never block the hook's writes
    con.execute("PRAGMA busy_timeout=2000")
    con.executescript(SCHEMA)
    _migrate(con)
    return con


# ── tasks (the queue) ──────────────────────────────────────────────────────────

def iso_utc(value, now=None, max_days=366):
    """Normalise a "not before" time to 'YYYY-MM-DDTHH:MM:SSZ' (UTC). Accepts '2026-11-25T09:00', '2026-11-25 09:00',
    a trailing Z or a +04:00 offset; a time with no zone is UTC. None / '' -> None. ValueError when it is not a date
    or lies more than max_days ahead (a typo guard). A time in the past is fine: it simply means "now"."""
    import datetime as dt
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if not isinstance(value, str) or len(value) > 40:
        raise ValueError("a time must be an ISO text like 2026-11-25T09:00 (UTC)")
    v = value.strip().replace(" ", "T", 1)
    if v.endswith(("Z", "z")):
        v = v[:-1] + "+00:00"
    try:
        d = dt.datetime.fromisoformat(v)
    except ValueError:
        raise ValueError("not a date and time: %r (use 2026-11-25T09:00, UTC)" % value[:40])
    d = d.replace(tzinfo=dt.timezone.utc) if d.tzinfo is None else d.astimezone(dt.timezone.utc)
    if d.timestamp() > (now or time.time()) + max_days * 86400:
        raise ValueError("that time is more than %d days ahead" % max_days)
    return d.strftime("%Y-%m-%dT%H:%M:%SZ")


def now_iso(now=None):
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now or time.time()))


def add_task(con, agent, title, brief="", model=None, priority=5, source="dashboard", chain_id=None, stage=None, payload=None,
             scheduled_at=None):
    import secrets
    tid = "t-%s-%s" % (time.strftime("%Y%m%d-%H%M%S"), secrets.token_hex(3))
    now = time.time()
    con.execute("INSERT INTO tasks (task_id, created, updated, agent, title, brief, model, state, priority, source, chain_id, stage, payload,"
                " scheduled_at) VALUES (?,?,?,?,?,?,?,'queued',?,?,?,?,?,?)",
                (tid, now, now, agent, title, brief, model, int(priority), source, chain_id, stage, payload, iso_utc(scheduled_at)))
    con.commit()
    return tid


def task(con, task_id):
    r = con.execute("SELECT * FROM tasks WHERE task_id = ?", (task_id,)).fetchone()
    return dict(r) if r else None


def tasks(con, limit=50, agent=None):
    q, args = "SELECT * FROM tasks", []
    if agent:
        q += " WHERE agent = ?"
        args.append(agent)
    q += " ORDER BY created DESC LIMIT ?"
    args.append(int(limit))
    return [dict(r) for r in con.execute(q, args)]


def set_task(con, task_id, state, **fields):
    assert state in TASK_STATES, state
    fields.update(state=state, updated=time.time())
    con.execute("UPDATE tasks SET %s WHERE task_id = ?" % ",".join("%s = ?" % k for k in fields),
                list(fields.values()) + [task_id])
    con.commit()


def claim_task(con, agent=None, include_tests=False):
    """Atomically move the next queued task to running and return it (None when nothing is eligible).
    Test tasks (source='test') are skipped unless include_tests: the real claude must never run one.
    A task with scheduled_at in the future is not eligible yet."""
    con.execute("BEGIN IMMEDIATE")
    try:
        q, args = "SELECT task_id FROM tasks WHERE state = 'queued' AND (scheduled_at IS NULL OR scheduled_at <= ?)", [now_iso()]
        if not include_tests:
            q += " AND COALESCE(source, '') != 'test'"
        if agent:
            q += " AND agent = ?"
            args.append(agent)
        row = con.execute(q + " ORDER BY priority, created LIMIT 1", args).fetchone()
        if not row:
            con.execute("COMMIT")
            return None
        con.execute("UPDATE tasks SET state = 'running', updated = ? WHERE task_id = ? AND state = 'queued'",
                    (time.time(), row[0]))
        con.execute("COMMIT")
    except Exception:
        con.execute("ROLLBACK")
        raise
    return task(con, row[0])


def requeue_due(con, now=None, include_tests=False):
    """paused-usage tasks whose resume_at has passed go back to queued. Returns their ids. Test tasks only when asked."""
    now = now or time.time()
    q = "SELECT task_id FROM tasks WHERE state = 'paused-usage' AND resume_at IS NOT NULL AND resume_at <= ?"
    if not include_tests:
        q += " AND COALESCE(source, '') != 'test'"
    ids = [r[0] for r in con.execute(q, (now,))]
    for tid in ids:
        set_task(con, tid, "queued", note="resumed after the usage reset")
    return ids


# ── runs (one row per headless run) ───────────────────────────────────────────

def add_run(con, run_id, session_id, agent, agent_type, model, task_id, pid=None):
    con.execute("INSERT INTO runs (run_id, session_id, agent, agent_type, model, task_id, pid, started, state)"
                " VALUES (?,?,?,?,?,?,?,?, 'running')", (run_id, session_id, agent, agent_type, model, task_id, pid, time.time()))
    con.commit()


def end_run(con, run_id, state, **fields):
    fields.update(state=state, ended=time.time())
    for k in ("usage",):
        if isinstance(fields.get(k), (dict, list)):
            fields[k] = json.dumps(fields[k])
    con.execute("UPDATE runs SET %s WHERE run_id = ?" % ",".join("%s = ?" % k for k in fields),
                list(fields.values()) + [run_id])
    con.commit()


def runs(con, limit=50, active=False, agent=None):
    q, args, where = "SELECT * FROM runs", [], []
    if active:
        where.append("state = 'running'")
    if agent:
        where.append("agent = ?")
        args.append(agent)
    if where:
        q += " WHERE " + " AND ".join(where)
    q += " ORDER BY started DESC LIMIT ?"
    args.append(int(limit))
    return [dict(r) for r in con.execute(q, args)]


def insert_event(con, ev):
    cols = ("ts", "session_id", "agent_id", "agent_type", "hook_event", "kind",
            "tool_name", "tool_use_id", "status", "cwd", "detail")
    row = [ev.get(c) for c in cols]
    if row[0] is None:
        row[0] = time.time()
    if isinstance(row[-1], (dict, list)):
        row[-1] = json.dumps(row[-1], ensure_ascii=False)
    cur = con.execute(
        "INSERT INTO events (%s) VALUES (%s)" % (",".join(cols), ",".join("?" * len(cols))), row)
    con.commit()
    return cur.lastrowid


def events(con, after=0, session=None, agent=None, limit=200):
    q, args = "SELECT * FROM events WHERE id > ?", [after]
    if session:
        q += " AND session_id = ?"
        args.append(session)
    if agent == "main":
        q += " AND agent_type IS NULL"
    elif agent:
        q += " AND agent_type = ?"
        args.append(agent)
    q += " ORDER BY id DESC LIMIT ?"
    args.append(int(limit))
    rows = [dict(r) for r in con.execute(q, args)]
    rows.reverse()
    return rows


def sessions(con, limit=50):
    q = """SELECT session_id, MIN(ts) AS started, MAX(ts) AS last, COUNT(*) AS n,
                  SUM(kind = 'toolStart') AS tools,
                  GROUP_CONCAT(DISTINCT agent_type) AS agents,
                  MAX(cwd) AS cwd
           FROM events GROUP BY session_id ORDER BY last DESC LIMIT ?"""
    return [dict(r) for r in con.execute(q, (limit,))]


def agent_activity(con):
    q = """SELECT COALESCE(agent_type, 'main') AS agent, MAX(id) AS last_id, MAX(ts) AS last,
                  COUNT(*) AS n, SUM(kind = 'toolStart') AS tools
           FROM events GROUP BY COALESCE(agent_type, 'main')"""
    return {r["agent"]: dict(r) for r in con.execute(q)}
