"""Chain orchestrator (agency M4/M5, step b): one brief walked through the stages as a state machine. Stdlib only.

    python agency/core/orchestrator.py start --mode oneoff|story --brief "..." [--link URL ...] [--test]
    python agency/core/orchestrator.py decide <approval_id> approve|send-back|reject [--note "..."]
    python agency/core/orchestrator.py show <chain_id>
    python agency/core/orchestrator.py list
    python agency/core/orchestrator.py queue --mode oneoff|story --brief "..." [--at 2026-11-25T09:00] [--priority 1] [--link URL] [--test]
    python agency/core/orchestrator.py queue-list | unqueue <chain_id> | reorder <chain_id> <priority> | pick [--test]

Queue: `queue` parks a brief (state 'queued'; --at is UTC, "not before"; a higher --priority goes first, then the oldest).
`pick_next` (the runner calls it each pass and after each task) starts ONE queued chain at a time; see the block above it.

It NEVER calls claude. It queues tasks (db.add_task) that runner_claude.py runs, so every run still passes usage.gate().
The runner calls on_task_done(con, task) after every task that has a chain_id, whatever the outcome; that is how the
next stage gets queued, and the newly queued task is claimed by the same drain loop.

Stages, in order (kind): scout (agent), analyst (agent, only with links), writer (agent), scriptcheck (local),
script-judge (agent), approve-script (approval), voice / animator / autoreview / final-judge (NOT BUILT: the chain stops),
inbox (approval, after final-judge, unreachable for now).

Gates: a scriptcheck fail or a judge FAIL (a missing or unparseable verdict counts as FAIL) sends the work back to the
writer with the failure text, round 1 -> round 2; a failure in round 2 stops at awaiting-approval for the user.
An approval's send-back (the user's own note) goes to the writer too and does not touch the round counter.

Folders: <WORK>/chains/<chain_id>/<NN>-<stage>/ (WORK = AGENCY_WORK or agency/workspace). A desk can only write under
agency/workspace/agents/<desk>/, so each brief names agency/workspace/agents/<desk>/<chain_id>/; when the task ends the
orchestrator MOVES that folder and the run's report.md into the stage folder (moved, so a later round never sees stale files).
A repeated stage (round 2, send-back) gets a new folder: 03-writer, 03-writer-2, ...
"""
import argparse
import glob
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import db  # noqa: E402
import usage  # noqa: E402

AGENCY_DIR = os.path.dirname(HERE)
REPO = os.path.dirname(AGENCY_DIR)
ROSTER = os.path.join(AGENCY_DIR, "roster", "roster.json")
SCRIPTCHECK = os.path.join(REPO, "tools", "scriptcheck", "scriptcheck.py")
MAX_ROUNDS = 2
REAL_MODELS = ("opus", "sonnet", "haiku")

# (stage, kind, desk). kind: agent | local | approval | unbuilt
STAGES = [
    ("scout", "agent", "scout"),
    ("analyst", "agent", "analyst"),
    ("writer", "agent", "writer"),
    ("scriptcheck", "local", None),
    ("script-judge", "agent", "script-judge"),
    ("approve-script", "approval", None),
    ("voice", "unbuilt", None),
    ("animator", "unbuilt", None),
    ("autoreview", "unbuilt", None),
    ("final-judge", "unbuilt", None),
    ("inbox", "approval", None),
]
NAMES = [s[0] for s in STAGES]


def _work():
    # read at call time: AGENCY_WORK is set per process, tests change it
    return os.environ.get("AGENCY_WORK") or os.path.join(AGENCY_DIR, "workspace")


# ── small helpers ──────────────────────────────────────────────────────────────

def _event(con, ch, kind, status, **detail):
    """The same event shape runner_claude.py writes (runStart/runEnd), under the session 'chain-<id>'."""
    try:
        db.insert_event(con, {"session_id": "chain-" + ch["chain_id"], "agent_id": None, "agent_type": None, "cwd": REPO,
                              "hook_event": "orchestrator", "kind": kind, "status": status[:300],
                              "detail": dict(detail, chain_id=ch["chain_id"], stage=ch.get("stage"), round=ch.get("round"))})
    except Exception:
        pass    # an event is a convenience; it never breaks the chain


def _set(con, chain_id, **fields):
    fields["updated"] = time.time()
    con.execute("UPDATE chains SET %s WHERE chain_id = ?" % ",".join("%s = ?" % k for k in fields),
                list(fields.values()) + [chain_id])
    con.commit()
    return chain(con, chain_id)


def chain(con, chain_id):
    r = con.execute("SELECT * FROM chains WHERE chain_id = ?", (chain_id,)).fetchone()
    if not r:
        return None
    d = dict(r)
    d["links"] = json.loads(d["links"] or "[]")
    return d


def chains(con, state=None, limit=50, exclude_queued=False):
    q, args = "SELECT chain_id FROM chains", []
    if state:
        q += " WHERE state = ?"
        args.append(state)
    elif exclude_queued:
        q += " WHERE state != 'queued'"
    q += " ORDER BY created DESC LIMIT ?"
    args.append(int(limit))
    return [chain(con, r[0]) for r in con.execute(q, args)]


def approvals(con, chain_id=None, open_only=False):
    q, args, where = "SELECT * FROM approvals", [], []
    if chain_id:
        where.append("chain_id = ?")
        args.append(chain_id)
    if open_only:
        where.append("decision IS NULL")
    if where:
        q += " WHERE " + " AND ".join(where)
    return [dict(r) for r in con.execute(q + " ORDER BY approval_id", args)]


def _card(desk):
    with open(ROSTER, encoding="utf-8") as f:
        return next(a for a in json.load(f)["agents"] if a["id"] == desk)


def pick_model(con, desk):
    """models[0] normally. When the usage gate is in its warn state, step down to the card's "floor" key if it has one
    (today only the two judges: opus -> sonnet); a card without a floor never steps down (the Writer stays on sonnet).
    Fixes ROADMAP A18's rung half."""
    card = _card(desk)
    model = card["models"][0]
    try:
        warn = usage.gate(con)["state"] == "warn"
    except Exception:
        warn = False
    floor = card.get("floor")
    if warn and floor in REAL_MODELS:
        model = floor
    return model


def _stage_dir(ch, stage, new=True):
    """The folder of a stage. new=True makes the next free one (03-writer, 03-writer-2, ...); new=False returns the latest."""
    base = os.path.join(_work(), "chains", ch["chain_id"], "%02d-%s" % (NAMES.index(stage) + 1, stage))
    have = [base] if os.path.exists(base) else []
    while have and os.path.exists("%s-%d" % (base, len(have) + 1)):
        have.append("%s-%d" % (base, len(have) + 1))
    if new:
        cur = base if not have else "%s-%d" % (base, len(have) + 1)
        os.makedirs(cur, exist_ok=True)
        return cur
    return have[-1] if have else base


def _latest(ch, stage):
    d = _stage_dir(ch, stage, new=False)
    return d if os.path.isdir(d) else None


def _desk_folder(desk, chain_id):
    return "agency/workspace/agents/%s/%s" % (desk, chain_id)


def _brief(ch, desk, inputs, extra=""):
    wf = _desk_folder(desk, ch["chain_id"])
    lines = ["Chain %s, mode: %s, round %d." % (ch["chain_id"], ch["mode"], ch["round"]),
             "Brief from the user: %s" % ch["brief"]]
    if ch["links"]:
        lines.append("Links the user gave: " + ", ".join(ch["links"]))
    if inputs:
        lines.append("Inputs (read them in full; Read works everywhere):\n" + "\n".join("- %s" % p for p in inputs))
    if extra:
        lines.append(extra)
    lines.append("Write every file you produce in this folder and nowhere else (the guard refuses other paths).\n"
                 "WRITE FOLDER: %s" % wf)
    return "\n\n".join(lines)


def _rel(p):
    try:
        r = os.path.relpath(p, REPO)
        return p if r.startswith("..") else r.replace("\\", "/")
    except ValueError:
        return p


def _queue(con, ch, stage, desk, brief):
    folder = _stage_dir(ch, stage)
    model = pick_model(con, desk)
    tid = db.add_task(con, desk, "%s (%s)" % (stage, ch["chain_id"]), brief, model=model, source=ch["source"] or "dashboard",
                      chain_id=ch["chain_id"], stage=stage, payload=json.dumps({"stage_folder": folder}))
    ch = _set(con, ch["chain_id"], stage=stage, state="running")
    _event(con, ch, "stageStart", "%s: queued for %s on %s" % (stage, desk, model), task_id=tid, model=model, folder=_rel(folder))
    return tid


def _end(con, ch, state, note):
    ch = _set(con, ch["chain_id"], state=state, note=note[:500])
    _event(con, ch, "chainEnd", "Chain %s: %s" % (state, note), state=state)
    return ch


def _wait(con, ch, stage, note):
    cur = con.execute("INSERT INTO approvals (chain_id, stage, created) VALUES (?,?,?)", (ch["chain_id"], stage, time.time()))
    con.commit()
    ch = _set(con, ch["chain_id"], stage=stage, state="awaiting-approval", note=note[:500])
    _event(con, ch, "approvalWaiting", "Waiting for you: %s. %s" % (stage, note), approval_id=cur.lastrowid)
    return cur.lastrowid


# ── stages ─────────────────────────────────────────────────────────────────────

def _enter(con, ch, idx):
    """Run stages from index idx until one queues a task, waits for the user, or the chain ends."""
    while True:
        stage, kind, desk = STAGES[idx]
        ch = _set(con, ch["chain_id"], stage=stage)
        if kind == "unbuilt":
            return _end(con, ch, "stopped", "stage %s not built yet" % stage)
        if stage == "scout":
            _queue(con, ch, stage, desk, _brief(ch, desk, [], "Research what this film needs: references, facts, what has "
                                                  "been done before. Public pages only; end with a short sourced report."))
            return ch
        if stage == "analyst":
            if ch["links"]:
                why = "links were given, but ingesting them with reelkit is not built yet: analyst skipped"
            else:
                why = "no links given: analyst skipped"
            d = _stage_dir(ch, stage)
            with open(os.path.join(d, "SKIPPED.md"), "w", encoding="utf-8") as f:
                f.write("# analyst: skipped\n\n%s\n" % why)
            _event(con, ch, "stageEnd", "analyst: " + why, skipped=True)
            idx += 1
            continue
        if stage == "writer":
            inputs = [_rel(d) for d in (_latest(ch, "scout"),) if d]
            a = _latest(ch, "analyst")
            if a and not os.path.exists(os.path.join(a, "SKIPPED.md")):
                inputs.append(_rel(a))
            _queue(con, ch, stage, desk, _writer_brief(ch, desk, inputs))
            return ch
        if stage == "scriptcheck":
            res = _scriptcheck(con, ch)
            if res is not None:
                return res
            idx += 1
            continue
        if stage == "script-judge":
            inputs = [_rel(d) for d in (_latest(ch, "writer"), _latest(ch, "scriptcheck")) if d]
            _queue(con, ch, stage, desk, _brief(ch, desk, inputs,
                   "Judge the script as .claude/agents/script-critic.md says. Your final message must contain the line "
                   "'VERDICT: PASS' or 'VERDICT: FAIL', then the numbered failures. Do not edit the script."))
            return ch
        if stage in ("approve-script", "inbox"):
            what = ("the script passed scriptcheck and the judge; approve it, send it back with a note, or reject it"
                    if stage == "approve-script" else "the finished reel is waiting in the inbox")
            _wait(con, ch, stage, what)
            return chain(con, ch["chain_id"])
        raise RuntimeError("stage %s has no handler" % stage)


def _writer_brief(ch, desk, inputs, feedback=None, prev=None):
    extra = ("Write the script as %s in the format tools/scriptcheck/scriptcheck.py documents; also write oneoff.md "
             "(see .claude/agents/writer.md, one-off mode)." % ("oneoff_script.json" if ch["mode"] == "oneoff" else "<part>_script.json"))
    if ch["mode"] == "oneoff":
        extra = "Mode: one-off. " + extra
    else:
        extra = "Mode: story. " + extra
    if feedback:
        extra += "\n\nYour previous attempt is in %s. Fix it. What was wrong:\n%s" % (_rel(prev) if prev else "the previous writer folder", feedback)
    return _brief(ch, desk, inputs, extra)


def _script_file(ch, folder):
    if ch["mode"] == "oneoff":
        p = os.path.join(folder, "oneoff_script.json")
        return p if os.path.isfile(p) else None
    found = sorted(glob.glob(os.path.join(folder, "*_script.json")))
    return found[0] if found else None


def _scriptcheck(con, ch):
    """The local stage. Returns None when it passed (the caller moves on), else the chain row after the gate handled the fail."""
    d = _stage_dir(ch, "scriptcheck")
    w = _latest(ch, "writer")
    script = _script_file(ch, w) if w else None
    if not script:
        text = "the writer produced no %s" % ("oneoff_script.json" if ch["mode"] == "oneoff" else "*_script.json")
        code = 1
    else:
        try:
            p = subprocess.run([sys.executable, SCRIPTCHECK, script], cwd=REPO, capture_output=True, timeout=120,
                               env=dict(os.environ, PYTHONIOENCODING="utf-8"))
            text = (p.stdout or b"").decode("utf-8", "replace") + (p.stderr or b"").decode("utf-8", "replace")
            code = p.returncode
        except Exception as exc:
            text, code = "scriptcheck could not run: %r" % exc, 1
    with open(os.path.join(d, "scriptcheck.txt"), "w", encoding="utf-8") as f:
        f.write("exit code %s\n\n%s" % (code, text))
    if code == 0:
        _event(con, ch, "gatePass", "scriptcheck passed", gate="scriptcheck")
        return None
    # the FAIL lines (each starts with its check id, e.g. "FAIL V5 ...") and the final summary line; warnings are dropped
    ls = text.splitlines()
    keep = [l for l in ls if l.startswith("FAIL")] or ls[-5:]     # the summary line starts with FAIL too; nothing parsed: the tail
    if script:
        keep.insert(0, "scriptcheck on %s found these failures (checks are named in tools/scriptcheck/scriptcheck.py):" % _rel(script))
    return _gate_fail(con, ch, "scriptcheck", "\n".join(keep)[:3000])


def _gate_fail(con, ch, gate, text):
    """A failed gate: back to the writer with the failure text (round 1 -> 2); a failure in the last round waits for the user."""
    ls = [l.strip() for l in text.splitlines() if l.strip()]
    first = next((l for l in ls if re.match(r"\d+\.", l) or l.startswith("FAIL") or l.startswith("[")),
                 next((l for l in ls if not l.startswith("#") and not l.startswith("task ")), "no text"))[:200]
    if ch["round"] < MAX_ROUNDS:
        ch = _set(con, ch["chain_id"], round=ch["round"] + 1, note="%s failed; back to the writer" % gate)
        _event(con, ch, "gateFail", "%s failed (%s): back to the writer, round %d" % (gate, first, ch["round"]), gate=gate)
        inputs = [_rel(d) for d in (_latest(ch, "scout"),) if d]
        prev = _latest(ch, "writer")
        _queue(con, ch, "writer", "writer", _writer_brief(ch, "writer", inputs, "[%s] %s" % (gate, text), prev))
        return chain(con, ch["chain_id"])
    _event(con, ch, "gateFail", "%s failed in round %d (%s): over to you" % (gate, ch["round"], first), gate=gate)
    _wait(con, ch, "approve-script", "%s failed after %d rounds: %s" % (gate, MAX_ROUNDS, first))
    return chain(con, ch["chain_id"])


_VERDICT = re.compile(r"(?im)^[\s>*_`#-]*VERDICT:\s*[*_`]*\s*(PASS|FAIL)\b(?!\s*\|)")   # "PASS | FAIL" is the unfilled template, not a verdict


def parse_verdict(text):
    """'PASS' or 'FAIL'. No verdict line, or none that parses, is FAIL."""
    m = _VERDICT.search(text or "")
    return m.group(1).upper() if m else "FAIL"


# ── the runner's hook ──────────────────────────────────────────────────────────

def _collect(con, task, folder):
    """Move the desk's folder and copy the run's report.md into the stage folder. Returns the report text."""
    os.makedirs(folder, exist_ok=True)
    src = os.path.join(REPO, _desk_folder(task["agent"], task["chain_id"]))
    if os.path.isdir(src):
        shutil.copytree(src, folder, dirs_exist_ok=True)
        shutil.rmtree(src, ignore_errors=True)
    text = ""
    run = con.execute("SELECT report_path, result FROM runs WHERE run_id = ?", (task.get("run_id"),)).fetchone()
    if run:
        rp = run["report_path"] and os.path.normpath(os.path.join(REPO, run["report_path"]))
        if rp and os.path.isfile(rp):
            shutil.copyfile(rp, os.path.join(folder, "report.md"))
            with open(rp, encoding="utf-8", errors="replace") as f:
                text = f.read()
        else:
            text = run["result"] or ""
    return text


def on_task_done(con, task):
    """Called by the runner after run_task for any task with a chain_id, whatever the outcome."""
    if not task or not task.get("chain_id"):
        return None
    ch = chain(con, task["chain_id"])
    if not ch or ch["state"] != "running" or ch["stage"] != task["stage"]:
        return ch       # stopped, failed, awaiting the user, or a stale task from an earlier stage
    if task["state"] == "paused-usage":
        return _set(con, ch["chain_id"], note="waiting: %s paused on a usage limit" % task["stage"])
    if task["state"] == "failed":
        _event(con, ch, "stageEnd", "%s failed: %s" % (task["stage"], task.get("note") or ""), failed=True)
        return _end(con, ch, "failed", "stage %s failed: %s" % (task["stage"], task.get("note") or "no note"))
    if task["state"] != "done":
        return ch
    folder = (json.loads(task.get("payload") or "{}")).get("stage_folder") or _stage_dir(ch, task["stage"])
    report = _collect(con, task, folder)
    _event(con, ch, "stageEnd", "%s done" % task["stage"], task_id=task["task_id"], folder=_rel(folder))
    if task["stage"] == "script-judge":
        verdict = parse_verdict(report)
        if verdict == "PASS":
            _event(con, ch, "gatePass", "script judge: PASS", gate="script-judge")
        else:
            body = report if re.search(r"(?i)VERDICT:\s*FAIL", report) else "no 'VERDICT: PASS|FAIL' line in the judge's report (counts as FAIL)\n" + report
            return _gate_fail(con, ch, "script-judge", body[:3000])
    return _enter(con, ch, NAMES.index(task["stage"]) + 1)


# ── API ────────────────────────────────────────────────────────────────────────

def _insert_chain(con, mode, brief, links, source, state, at=None, priority=0):
    if mode not in ("story", "oneoff"):
        raise ValueError("mode must be story or oneoff")
    cid = "c-%s-%s" % (time.strftime("%Y%m%d-%H%M%S"), secrets.token_hex(3))
    now = time.time()
    folder = os.path.join(_work(), "chains", cid)
    os.makedirs(folder, exist_ok=True)
    con.execute("INSERT INTO chains (chain_id, created, updated, mode, brief, links, state, stage, round, folder, source,"
                " scheduled_at, priority) VALUES (?,?,?,?,?,?,?,NULL,1,?,?,?,?)",
                (cid, now, now, mode, brief, json.dumps(links or []), state, _rel(folder), source, at, priority))
    con.commit()
    return chain(con, cid)


def start_chain(con, mode, brief, links=None, source="dashboard"):
    """Start a chain NOW (it does not wait in the queue and does not check whether another chain is active)."""
    ch = _insert_chain(con, mode, brief, links, source, "running")
    _event(con, ch, "chainStart", "Chain started (%s): %s" % (mode, brief[:120]), mode=mode, links=links or [], source=source)
    _enter(con, ch, 0)
    return ch["chain_id"]


# ── the reel-job queue ─────────────────────────────────────────────────────────
# enqueue_chain parks a brief as state 'queued'. pick_next starts queued chains ONE AT A TIME: the runner calls it at the
# start of every pass (including the 30-minute scheduled check) and after each task, so a chain that finishes, stops or
# reaches the user's approval frees the line. Order: higher priority first, then the oldest. Chain priority is HIGHER first
# (tasks.priority is the opposite, LOWER first: both are old and tested, so they stay as they are).

MAX_WAITING = 3        # chains waiting for the user at once before the queue stops starting more (env AGENCY_MAX_WAITING)
PRIORITY_RANGE = 1000


def _check_priority(priority):
    if isinstance(priority, bool) or not isinstance(priority, int) or abs(priority) > PRIORITY_RANGE:
        raise ValueError("priority must be a whole number from -%d to %d" % (PRIORITY_RANGE, PRIORITY_RANGE))
    return priority


def max_waiting():
    try:
        return max(1, int(os.environ.get("AGENCY_MAX_WAITING") or MAX_WAITING))
    except ValueError:
        return MAX_WAITING


def enqueue_chain(con, mode, brief, links=None, at=None, priority=0, source="dashboard"):
    """Park a brief in the queue. at: optional "not before" time (UTC ISO, see db.iso_utc). Returns the chain id."""
    when = db.iso_utc(at)
    ch = _insert_chain(con, mode, brief, links, source, "queued", when, _check_priority(priority))
    _event(con, ch, "chainQueued", "Queued (%s, priority %d%s): %s" % (mode, priority, ", not before " + when if when else "", brief[:120]),
           mode=mode, links=links or [], source=source, scheduled_at=when, priority=priority)
    return ch["chain_id"]


def _lane(include_tests):
    """SQL for the chains that count against each other: real runs ignore test chains, a fake-claude run sees all."""
    return "" if include_tests else " AND COALESCE(source, '') != 'test'"


def queued(con, include_tests=True, now=None):
    """Queued chains in pick-up order, each with 'due' (its time has passed)."""
    out = [chain(con, r[0]) for r in con.execute(
        "SELECT chain_id FROM chains WHERE state = 'queued'" + _lane(include_tests) +
        " ORDER BY COALESCE(priority, 0) DESC, created, rowid")]
    nowiso = db.now_iso(now)
    for c in out:
        c["due"] = not c.get("scheduled_at") or c["scheduled_at"] <= nowiso
    return out


def _count(con, state, include_tests):
    return con.execute("SELECT COUNT(*) FROM chains WHERE state = ?" + _lane(include_tests), (state,)).fetchone()[0]


def pick_blocker(con, include_tests=False, now=None, waiting_cap=None):
    """Why pick_next would start nothing right now (a short text), or None when it would start the next due chain."""
    if _count(con, "running", include_tests):
        return "another chain is active (running or waiting on a stage that is not your approval)"
    cap = waiting_cap or max_waiting()
    if _count(con, "awaiting-approval", include_tests) >= cap:
        return "%d chains are already waiting for your approval (the cap): decide one first" % cap
    try:
        usage.ensure(con)
        g = usage.gate(con, now)
    except Exception as exc:
        return "the usage gate could not be read (%r), so nothing starts" % exc    # fail closed: a start spends usage
    if g["state"] == "hold":
        return "the usage gate is holding: %s" % g["reason"]
    if not any(c["due"] for c in queued(con, include_tests, now)):
        return "nothing queued is due yet"
    return None


def pick_next(con, include_tests=False, now=None, waiting_cap=None):
    """Start the highest-priority, oldest queued chain whose time has passed, but only when no other chain is active
    (state running), fewer than the waiting cap are waiting for the user, and the usage gate allows a run.
    Returns the started chain row, or None. Safe to call from several processes: the claim is one atomic update."""
    if pick_blocker(con, include_tests, now, waiting_cap):
        return None
    due = next((c for c in queued(con, include_tests, now) if c["due"]), None)
    if not due:
        return None
    con.execute("BEGIN IMMEDIATE")
    try:
        # re-check inside the write lock: another process may have started a chain since the first look
        busy = con.execute("SELECT COUNT(*) FROM chains WHERE state = 'running'" + _lane(include_tests)).fetchone()[0]
        cur = None if busy else con.execute(
            "UPDATE chains SET state = 'running', updated = ?, note = '' WHERE chain_id = ? AND state = 'queued'",
            (time.time(), due["chain_id"]))
        con.execute("COMMIT")
    except Exception:
        con.execute("ROLLBACK")
        raise
    if cur is None or cur.rowcount != 1:
        return None
    ch = chain(con, due["chain_id"])
    _event(con, ch, "chainStart", "Chain started from the queue (%s): %s" % (ch["mode"], (ch["brief"] or "")[:120]),
           mode=ch["mode"], links=ch["links"], source=ch["source"], from_queue=True)
    return _enter(con, ch, 0)


def unqueue(con, chain_id):
    """Take a queued chain out of the queue (it ends as stopped). ValueError if it is not queued."""
    ch = chain(con, chain_id)
    if not ch:
        raise ValueError("no chain %s" % chain_id)
    cur = con.execute("UPDATE chains SET state = 'stopped', note = ?, updated = ? WHERE chain_id = ? AND state = 'queued'",
                      ("removed from the queue by you", time.time(), chain_id))
    con.commit()
    if cur.rowcount != 1:
        raise ValueError("chain %s is %s, not queued" % (chain_id, ch["state"]))
    ch = chain(con, chain_id)
    _event(con, ch, "chainEnd", "Removed from the queue by you", state="stopped")
    return ch


def reorder(con, chain_id, priority):
    """Set a queued chain's priority (higher goes first). ValueError if it is not queued."""
    _check_priority(priority)
    ch = chain(con, chain_id)
    if not ch:
        raise ValueError("no chain %s" % chain_id)
    cur = con.execute("UPDATE chains SET priority = ?, updated = ? WHERE chain_id = ? AND state = 'queued'",
                      (priority, time.time(), chain_id))
    con.commit()
    if cur.rowcount != 1:
        raise ValueError("chain %s is %s, not queued" % (chain_id, ch["state"]))
    return chain(con, chain_id)


def decide(con, approval_id, decision, note=""):
    if decision not in ("approve", "send-back", "reject"):
        raise ValueError("decision must be approve, send-back or reject")
    a = con.execute("SELECT * FROM approvals WHERE approval_id = ?", (approval_id,)).fetchone()
    if not a:
        raise ValueError("no approval %s" % approval_id)
    if a["decision"] is not None:
        raise ValueError("approval %s is already decided: %s" % (approval_id, a["decision"]))
    ch = chain(con, a["chain_id"])
    con.execute("UPDATE approvals SET decided = ?, decision = ?, note = ? WHERE approval_id = ?",
                (time.time(), decision, note, approval_id))
    con.commit()
    _event(con, ch, "approvalDecided", "%s: %s%s" % (a["stage"], decision, (" - " + note) if note else ""), approval_id=approval_id)
    if decision == "reject":
        return _end(con, ch, "stopped", "rejected at %s%s" % (a["stage"], (": " + note) if note else ""))
    if decision == "send-back":
        ch = _set(con, ch["chain_id"], state="running", note="sent back by you: %s" % note)
        inputs = [_rel(d) for d in (_latest(ch, "scout"),) if d]
        _queue(con, ch, "writer", "writer", _writer_brief(ch, "writer", inputs, "The user sent it back: %s" % (note or "(no note)"),
                                                          _latest(ch, "writer")))
        return chain(con, ch["chain_id"])
    if a["stage"] == "inbox":
        return _end(con, ch, "done", "approved in the inbox")
    return _enter(con, _set(con, ch["chain_id"], state="running", note=""), NAMES.index(a["stage"]) + 1)


# ── CLI ────────────────────────────────────────────────────────────────────────

def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("start")
    s.add_argument("--mode", required=True, choices=("story", "oneoff"))
    s.add_argument("--brief", required=True)
    s.add_argument("--link", action="append", default=[])
    s.add_argument("--test", action="store_true", help="source='test': only a --claude fake runs its tasks")
    d = sub.add_parser("decide")
    d.add_argument("approval_id", type=int)
    d.add_argument("decision", choices=("approve", "send-back", "reject"))
    d.add_argument("--note", default="")
    qq = sub.add_parser("queue")
    qq.add_argument("--mode", required=True, choices=("story", "oneoff"))
    qq.add_argument("--brief", required=True)
    qq.add_argument("--link", action="append", default=[])
    qq.add_argument("--at", help="not before this UTC time, e.g. 2026-11-25T09:00")
    qq.add_argument("--priority", type=int, default=0, help="higher goes first (default 0)")
    qq.add_argument("--test", action="store_true")
    sub.add_parser("queue-list")
    uq = sub.add_parser("unqueue")
    uq.add_argument("chain_id")
    ro = sub.add_parser("reorder")
    ro.add_argument("chain_id")
    ro.add_argument("priority", type=int)
    pk = sub.add_parser("pick", help="start the next due queued chain now, if the rules allow (what the runner does)")
    pk.add_argument("--test", action="store_true", help="also consider test chains (only with a fake-claude drain)")
    sh = sub.add_parser("show")
    sh.add_argument("chain_id")
    sub.add_parser("list")
    args = ap.parse_args()
    con = db.connect(timeout=10)
    if args.cmd == "start":
        print(start_chain(con, args.mode, args.brief, args.link, "test" if args.test else "dashboard"))
    elif args.cmd in ("queue", "unqueue", "reorder", "pick"):
        try:
            if args.cmd == "queue":
                print(enqueue_chain(con, args.mode, args.brief, args.link, args.at, args.priority, "test" if args.test else "dashboard"))
            elif args.cmd == "unqueue":
                print("%s: %s" % (args.chain_id, unqueue(con, args.chain_id)["note"]))
            elif args.cmd == "reorder":
                print("%s: priority %d" % (args.chain_id, reorder(con, args.chain_id, args.priority)["priority"]))
            else:
                usage.ensure(con)
                usage.scan(con, max_seconds=5)      # fresh figures, as the runner does before it asks the gate
                ch = pick_next(con, include_tests=args.test)
                print("started %s" % ch["chain_id"] if ch else "nothing started: %s" % pick_blocker(con, include_tests=args.test))
        except ValueError as exc:
            print("error: %s" % exc)
            return 2
    elif args.cmd == "queue-list":
        rows = queued(con)
        for i, c in enumerate(rows, 1):
            print("%d. %s  priority %-4d %s  %s  %s" % (i, c["chain_id"], c["priority"] or 0, c["mode"],
                  ("not before " + c["scheduled_at"]) if c["scheduled_at"] else "any time",
                  (c["brief"] or "")[:70].split("\n")[0]))
        print("%d queued; next pick: %s" % (len(rows), pick_blocker(con, include_tests=True) or "would start the first due one"))
    elif args.cmd == "decide":
        try:
            ch = decide(con, args.approval_id, args.decision, args.note)
        except ValueError as exc:
            print("error: %s" % exc)
            return 2
        print("%s: %s, stage %s" % (ch["chain_id"], ch["state"], ch["stage"]))
    elif args.cmd == "show":
        ch = chain(con, args.chain_id)
        if not ch:
            print("no such chain")
            return 2
        ch["approvals"] = approvals(con, args.chain_id)
        ch["tasks"] = [dict(r) for r in con.execute(
            "SELECT task_id, agent, stage, state, model, note FROM tasks WHERE chain_id = ? ORDER BY created", (args.chain_id,))]
        print(json.dumps(ch, indent=1, default=str))
    else:
        for ch in chains(con):
            print("%s  %-17s %-16s round %d  %s" % (ch["chain_id"], ch["state"], ch["stage"], ch["round"], (ch["note"] or "")[:80]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
