"""Tests for the reel-job queue (orchestrator.enqueue_chain / pick_next / unqueue / reorder, db.claim_task's scheduled_at,
the runner's pick-up, and the CLI) with the fake claude, on throwaway databases.

    python agency/tests/test_queue.py

Every case has its own database and work dir (AGENCY_DB, AGENCY_WORK) and CLAUDE_CONFIG_DIR points at an empty folder, so
no real transcript or usage hold can touch a test. Chains are source='test'; the in-process checks pass include_tests=True
and the runner subprocess gets --claude agency/tests/fake_claude.py (which is what makes it consider test chains). The usage
gate is the real usage.gate(): the "holding" case plants a limit_hits row. No model is called; the production queue is never touched.
The desks' folders under agency/workspace/agents/<desk>/<chain_id> are removed at the end.
"""
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
CORE = os.path.join(REPO, "agency", "core")
sys.path.insert(0, CORE)
import db  # noqa: E402
import orchestrator as orch  # noqa: E402
import usage  # noqa: E402

RUNNER = os.path.join(CORE, "runner_claude.py")
ORCH = os.path.join(CORE, "orchestrator.py")
FAKE = os.path.join(HERE, "fake_claude.py")
results, chain_ids = [], []


def check(name, ok, detail=""):
    results.append(bool(ok))
    print("%s  %-78s %s" % ("PASS" if ok else "FAIL", name, detail))


class Case:
    def __init__(self):
        self.dir = tempfile.mkdtemp()
        self.dbfile = os.path.join(self.dir, "queue.db")
        self.work = os.path.join(self.dir, "work")
        self.env = dict(os.environ, AGENCY_DB=self.dbfile, AGENCY_WORK=self.work, FAKE_CLAUDE_SLEEP="0",
                        CLAUDE_CONFIG_DIR=tempfile.mkdtemp())
        for k in ("AGENCY_USAGE_LEVEL", "FAKE_JUDGE", "FAKE_WRITER", "FAKE_CLAUDE_MODE", "FAKE_FAIL_DESK", "AGENCY_MAX_WAITING"):
            self.env.pop(k, None)
        self.con = db.connect(self.dbfile)
        for k in ("AGENCY_WORK", "CLAUDE_CONFIG_DIR"):
            os.environ[k] = self.env[k]
        os.environ.pop("AGENCY_USAGE_LEVEL", None)
        os.environ.pop("AGENCY_MAX_WAITING", None)

    def q(self, brief="b", at=None, priority=0, mode="oneoff"):
        cid = orch.enqueue_chain(self.con, mode, brief, None, at, priority, "test")
        chain_ids.append(cid)
        time.sleep(0.01)     # created is a float, but keep the order unambiguous on a coarse clock
        return cid

    def chain(self, cid):
        return orch.chain(self.con, cid)

    def state(self, cid):
        return self.chain(cid)["state"]

    def free_line(self, cid):
        """Mark a chain done without running it (so the next pick is not blocked by it)."""
        self.con.execute("UPDATE chains SET state = 'done' WHERE chain_id = ?", (cid,))
        self.con.commit()

    def pick(self, **kw):
        ch = orch.pick_next(self.con, include_tests=True, **kw)
        return ch["chain_id"] if ch else None

    def runner(self, *args):
        p = subprocess.run([sys.executable, RUNNER, "--claude", FAKE] + list(args), env=self.env, capture_output=True, text=True, timeout=300)
        return p.returncode, (p.stdout or "") + (p.stderr or "")

    def states(self, *cids):
        return [self.state(c) for c in cids]


def iso(offset_s):
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + offset_s))


# ── 1. enqueue: a queued chain does nothing by itself ─────────────────────────
c = Case()
a = c.q("first", priority=0)
ch = c.chain(a)
check("enqueue: state queued, no stage, no task, priority 0, no time",
      ch["state"] == "queued" and ch["stage"] is None and ch["priority"] == 0 and ch["scheduled_at"] is None
      and c.con.execute("SELECT COUNT(*) FROM tasks").fetchone()[0] == 0)
check("enqueue: a chainQueued event, no chainStart", [r[0] for r in c.con.execute("SELECT kind FROM events WHERE session_id = ?", ("chain-" + a,))] == ["chainQueued"])
bad = []
for label, kw in (("bad date", {"at": "tomorrow"}), ("impossible date", {"at": "2026-13-45T25:00"}), ("two years ahead", {"at": iso(2 * 366 * 86400)}),
                  ("bool priority", {"priority": True}), ("text priority", {"priority": "high"}), ("huge priority", {"priority": 5000}),
                  ("float priority", {"priority": 1.5}), ("bad mode", {"mode": "movie"})):
    try:
        c.q(**kw)
        bad.append(label)
    except ValueError:
        pass
check("enqueue refuses bad dates, priorities and modes (ValueError)", not bad, str(bad))
check("  ... and those refusals queued nothing more", c.con.execute("SELECT COUNT(*) FROM chains").fetchone()[0] == 1)
check("iso_utc: accepts a naive time as UTC, Z, an offset, and a space", db.iso_utc("2026-11-25T09:00") == "2026-11-25T09:00:00Z"
      and db.iso_utc("2026-11-25T09:00:00Z") == "2026-11-25T09:00:00Z" and db.iso_utc("2026-11-25T13:00:00+04:00") == "2026-11-25T09:00:00Z"
      and db.iso_utc("2026-11-25 09:00") == "2026-11-25T09:00:00Z" and db.iso_utc("") is None and db.iso_utc(None) is None)

# ── 2. order: priority first (higher), then age ───────────────────────────────
c = Case()
a, b, cc, d = c.q("A p0"), c.q("B p5", priority=5), c.q("C p0"), c.q("D p5", priority=5)
check("queued() lists B, D, A, C (priority desc, then oldest)", [x["chain_id"] for x in orch.queued(c.con)] == [b, d, a, cc])
order = []
for _ in range(4):
    got = c.pick()
    order.append(got)
    if got:
        c.free_line(got)
check("pick_next starts them in that order, one per call", order == [b, d, a, cc], str([chain_ids.index(x) if x in chain_ids else x for x in order]))
check("  ... and a fifth call starts nothing", c.pick() is None)
t = c.con.execute("SELECT COUNT(*) FROM tasks WHERE stage = 'scout'").fetchone()[0]
check("  ... each pick queued its scout task (4 tasks)", t == 4, str(t))

# ── 3. scheduled_at is respected ──────────────────────────────────────────────
c = Case()
soon = c.q("later today", at=iso(3600), priority=9)
now_one = c.q("no time", priority=0)
check("a future chain with a high priority does not jump the queue: the due one starts", c.pick() == now_one)
c.free_line(now_one)
check("  ... the future one is not started before its time", c.pick() is None and c.state(soon) == "queued")
check("  ... pick_blocker says nothing queued is due", "not due" in (orch.pick_blocker(c.con, True) or "") or "due yet" in (orch.pick_blocker(c.con, True) or ""))
check("  ... a pick 'at' two hours later starts it", c.pick(now=time.time() + 7200) == soon)
past = Case()
p1 = past.q("in the past", at="2020-01-01T00:00")
check("a time in the past counts as due", past.pick() == p1)

# ── 4. one active chain at a time ─────────────────────────────────────────────
c = Case()
a, b = c.q("one"), c.q("two")
check("first pick starts A", c.pick() == a and c.state(a) == "running")
check("a second pick while A runs starts nothing; B stays queued", c.pick() is None and c.state(b) == "queued")
check("  ... pick_blocker names the active chain", "active" in orch.pick_blocker(c.con, True))
c.con.execute("UPDATE chains SET state = 'failed' WHERE chain_id = ?", (a,))
c.con.commit()
check("when A fails the line is free: B starts", c.pick() == b)
c.con.execute("UPDATE chains SET state = 'stopped' WHERE chain_id = ?", (b,))
c.con.commit()
x = c.q("three")
check("when B stops the line is free again", c.pick() == x)

# ── 5. approvals do not block, the cap does ───────────────────────────────────
c = Case()
ids = [c.q("r%d" % i) for i in range(5)]
got = []
for i in range(5):
    g = c.pick()
    got.append(g)
    if g:
        c.con.execute("UPDATE chains SET state = 'awaiting-approval' WHERE chain_id = ?", (g,))   # as if it reached the user's approval
        c.con.commit()
check("waiting chains do not block: 3 start in a row (cap 3)", got[:3] == ids[:3], str([x is not None for x in got]))
check("the 4th and 5th wait: the cap of 3 is reached", got[3] is None and got[4] is None and c.states(ids[3], ids[4]) == ["queued", "queued"])
check("  ... pick_blocker says the cap", "waiting for your approval" in orch.pick_blocker(c.con, True))
c.con.execute("UPDATE chains SET state = 'done' WHERE chain_id = ?", (ids[0],))
c.con.commit()
check("when the user decides one the next starts", c.pick() == ids[3])
c.con.execute("UPDATE chains SET state = 'awaiting-approval' WHERE chain_id = ?", (ids[3],))
c.con.commit()
check("  ... and the cap holds again at 3", c.pick() is None)
check("a cap of 1 (waiting_cap=1) holds after one waiting chain", Case().pick(waiting_cap=1) is None)
c2 = Case()
w1, w2 = c2.q("w1"), c2.q("w2")
check("  ... (setup) first starts", c2.pick(waiting_cap=1) == w1)
c2.con.execute("UPDATE chains SET state = 'awaiting-approval' WHERE chain_id = ?", (w1,))
c2.con.commit()
check("  ... with cap 1 one waiting chain stops the next", c2.pick(waiting_cap=1) is None and c2.pick(waiting_cap=2) == w2)
os.environ["AGENCY_MAX_WAITING"] = "1"
check("AGENCY_MAX_WAITING configures the cap", orch.max_waiting() == 1)
os.environ["AGENCY_MAX_WAITING"] = "junk"
check("  ... a junk value falls back to 3", orch.max_waiting() == 3)
os.environ.pop("AGENCY_MAX_WAITING")

# ── 6. the usage gate holding stops pick-up ───────────────────────────────────
c = Case()
a = c.q("held")
usage.ensure(c.con)
c.con.execute("INSERT INTO limit_hits (ts, text, kind, reset_at, source) VALUES (?,?,?,?,?)",
              (time.time() - 60, "You've hit your 5-hour limit (planted by the test)", "5-hour", time.time() + 3600, "test"))
c.con.commit()
check("gate hold: nothing starts and the chain stays queued", c.pick() is None and c.state(a) == "queued")
check("  ... the blocker names the gate", "usage gate" in orch.pick_blocker(c.con, True))
c.con.execute("DELETE FROM limit_hits")
c.con.commit()
check("gate released: the chain starts", c.pick() == a)
# the runner obeys it too
c = Case()
a = c.q("held in the runner")
usage.ensure(c.con)
c.con.execute("INSERT INTO limit_hits (ts, text, kind, reset_at, source) VALUES (?,?,?,?,?)",
              (time.time() - 60, "You've hit your 5-hour limit (planted by the test)", "5-hour", time.time() + 3600, "test"))
c.con.commit()
code, out = c.runner("--scheduled")
check("runner --scheduled under a gate hold exits 0 and starts nothing", code == 0 and c.state(a) == "queued", out.strip()[-120:])

# ── 7. cancel and reorder ─────────────────────────────────────────────────────
c = Case()
a, b, cc = c.q("A"), c.q("B"), c.q("C")
orch.reorder(c.con, cc, 3)
check("reorder: C (priority 3) now goes first", [x["chain_id"] for x in orch.queued(c.con)] == [cc, a, b])
orch.reorder(c.con, cc, -1)
check("reorder to negative: C goes last", [x["chain_id"] for x in orch.queued(c.con)] == [a, b, cc])
e = []
for label, fn in (("priority True", lambda: orch.reorder(c.con, a, True)), ("priority text", lambda: orch.reorder(c.con, a, "9")),
                  ("priority 5000", lambda: orch.reorder(c.con, a, 5000)), ("unknown id", lambda: orch.reorder(c.con, "c-x", 1)),
                  ("unknown cancel", lambda: orch.unqueue(c.con, "c-x"))):
    try:
        fn()
        e.append(label)
    except ValueError:
        pass
check("reorder / unqueue refuse bad input", not e, str(e))
r = orch.unqueue(c.con, b)
check("unqueue: B is stopped with a reason and leaves the queue", r["state"] == "stopped" and "removed" in r["note"]
      and [x["chain_id"] for x in orch.queued(c.con)] == [a, cc])
ok = True
try:
    orch.unqueue(c.con, b)
    ok = False
except ValueError:
    pass
check("unqueue twice refused", ok)
check("a cancelled chain is never picked", c.pick() == a and (c.free_line(a) or True) and c.pick() == cc and c.state(b) == "stopped")
run = Case()
r1 = run.q("will run")
run.pick()
ok = True
for fn in (lambda: orch.unqueue(run.con, r1), lambda: orch.reorder(run.con, r1, 2)):
    try:
        fn()
        ok = False
    except ValueError:
        pass
check("a running chain can be neither cancelled nor reordered", ok and run.state(r1) == "running")

# ── 8. the runner picks one at a time, end to end (fake claude) ───────────────
c = Case()
ids = [c.q("run %d" % i, priority=p) for i, p in enumerate((0, 2, 0, 1, 0))]
code, out = c.runner("--drain")
want_started = [ids[1], ids[3], ids[0]]            # priority 2, 1, then the oldest of the zeros
st = c.states(*ids)
check("drain: three chains ran to the user's approval, the cap stopped the other two",
      code == 0 and [st[1], st[3], st[0]] == ["awaiting-approval"] * 3 and st[2] == "queued" and st[4] == "queued", str(st))
order = [r[0] for r in c.con.execute("SELECT chain_id FROM tasks WHERE stage = 'scout' ORDER BY created, rowid")]
check("  ... in priority order", order == want_started, str([ids.index(x) for x in order]))
check("  ... never two chains with a task active at once (each scout started after the previous chain reached approval)",
      [r[0] for r in c.con.execute("SELECT DISTINCT chain_id FROM tasks ORDER BY created, rowid")] == want_started)
ap = orch.approvals(c.con, open_only=True)
check("  ... three open approvals in the inbox", len(ap) == 3)
orch.decide(c.con, ap[0]["approval_id"], "reject", "no")
code, out = c.runner("--drain")
st = c.states(*ids)
check("after one decision the next drain starts exactly one more (the cap again)", code == 0 and st[2] == "awaiting-approval" and st[4] == "queued", str(st))
c.con.execute("UPDATE chains SET state = 'stopped' WHERE state = 'awaiting-approval'")
c.con.commit()
code, out = c.runner("--drain")
check("after the rest are decided the last one runs", code == 0 and c.state(ids[4]) == "awaiting-approval")

# --scheduled starts one too, and a not-yet-due chain is left alone
c = Case()
due, later = c.q("due now"), c.q("not yet", at=iso(7200), priority=9)
code, out = c.runner("--scheduled")
check("runner --scheduled starts the due chain and leaves the future one",
      code == 0 and c.state(due) == "awaiting-approval" and c.state(later) == "queued", "%s %s" % (c.states(due, later), out.strip()[-100:]))
check("  ... and logs the pick-up", "queue: started chain %s" % due in open(os.path.join(c.work, "runner.log"), encoding="utf-8").read())

# the real-claude runner (no --claude) never picks a test chain
c = Case()
t1 = c.q("test chain")
p = subprocess.run([sys.executable, RUNNER, "--scheduled"], env=dict(c.env, PATH=tempfile.mkdtemp()), capture_output=True, text=True, timeout=120)
check("a runner without --claude ignores test chains", p.returncode == 0 and c.state(t1) == "queued")

# ── 9. plain tasks honour scheduled_at ────────────────────────────────────────
c = Case()
fut = db.add_task(c.con, "scout", "later", scheduled_at=iso(3600), source="test", priority=1)
cur = db.add_task(c.con, "scout", "now", source="test", priority=5)
check("a task with a future scheduled_at is skipped for a later-priority one", db.claim_task(c.con, include_tests=True)["task_id"] == cur)
check("  ... and not claimed while it is the only one", db.claim_task(c.con, include_tests=True) is None and db.task(c.con, fut)["state"] == "queued")
c.con.execute("UPDATE tasks SET scheduled_at = ? WHERE task_id = ?", (iso(-5), fut))
c.con.commit()
check("  ... claimed once its time has passed", db.claim_task(c.con, include_tests=True)["task_id"] == fut)
try:
    db.add_task(c.con, "scout", "bad", scheduled_at="soon")
    ok = False
except ValueError:
    ok = True
check("add_task refuses a bad scheduled_at", ok)

# ── 10. migration: an older database gains the columns ────────────────────────
old = os.path.join(tempfile.mkdtemp(), "old.db")
o = sqlite3.connect(old)
o.executescript("CREATE TABLE chains (chain_id TEXT PRIMARY KEY, created REAL NOT NULL, updated REAL, mode TEXT NOT NULL, brief TEXT, links TEXT,"
                " state TEXT NOT NULL DEFAULT 'running', stage TEXT, round INTEGER NOT NULL DEFAULT 1, folder TEXT, note TEXT, source TEXT);"
                "INSERT INTO chains (chain_id, created, mode, brief, links) VALUES ('c-old', 1, 'oneoff', 'old', '[]');"
                "CREATE TABLE tasks (task_id TEXT PRIMARY KEY, created REAL NOT NULL, agent TEXT NOT NULL, title TEXT NOT NULL,"
                " state TEXT NOT NULL DEFAULT 'queued', priority INTEGER NOT NULL DEFAULT 5, resume_at REAL, payload TEXT);")
o.commit()
o.close()
mc = db.connect(old)
cols = {r[1] for r in mc.execute("PRAGMA table_info(chains)")}
tcols = {r[1] for r in mc.execute("PRAGMA table_info(tasks)")}
check("an old database gains chains.scheduled_at / priority and tasks.scheduled_at", {"scheduled_at", "priority"} <= cols and "scheduled_at" in tcols)
check("  ... the old chain reads as priority 0, no time, and is not queued", mc.execute("SELECT priority, scheduled_at, state FROM chains").fetchone()[:] == (0, None, "running"))

# ── 11. the CLI ───────────────────────────────────────────────────────────────
c = Case()


def cli(*args):
    p = subprocess.run([sys.executable, ORCH] + list(args), env=c.env, capture_output=True, text=True, timeout=60)
    return p.returncode, ((p.stdout or "") + (p.stderr or "")).strip()


code, cid1 = cli("queue", "--mode", "oneoff", "--brief", "cli one", "--test")
chain_ids.append(cid1)
code2, cid2 = cli("queue", "--mode", "story", "--brief", "cli two", "--at", iso(3600)[:16], "--priority", "4", "--test")
chain_ids.append(cid2)
check("CLI queue prints the chain id (exit 0) twice", code == 0 and code2 == 0 and cid1.startswith("c-") and cid2.startswith("c-"), "%s %s" % (cid1, cid2))
code, out = cli("queue-list")
check("CLI queue-list: the priority-4 chain first, with its time, then the other", code == 0 and out.index(cid2) < out.index(cid1)
      and "not before" in out and "any time" in out and "2 queued" in out, out.splitlines()[0][:100])
code, out = cli("reorder", cid1, "9")
code_l, out_l = cli("queue-list")
check("CLI reorder: the other goes first now", code == 0 and out_l.index(cid1) < out_l.index(cid2), out)
code, out = cli("unqueue", cid2)
check("CLI unqueue removes it", code == 0 and cid2 in out and c.state(cid2) == "stopped")
check("CLI refusals exit 2: bad --at, bad priority id, unqueue twice, unknown id",
      cli("queue", "--mode", "oneoff", "--brief", "x", "--at", "tomorrow")[0] == 2 and cli("reorder", "c-nope", "1")[0] == 2
      and cli("unqueue", cid2)[0] == 2 and cli("unqueue", "c-nope")[0] == 2)
code, out = cli("pick", "--test")
check("CLI pick starts the next due chain", code == 0 and out == "started %s" % cid1 and c.state(cid1) == "running", out)

bad = results.count(False)
print("\n%d/%d passed" % (len(results) - bad, len(results)))
for cid_ in filter(None, chain_ids):
    for desk in ("scout", "analyst", "writer", "script-judge"):
        shutil.rmtree(os.path.join(REPO, "agency", "workspace", "agents", desk, cid_), ignore_errors=True)
sys.exit(1 if bad else 0)
