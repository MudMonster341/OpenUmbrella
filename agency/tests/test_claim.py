"""Tests that test tasks (source='test') are never claimed by the real-claude runner (agency/core/db.py claim_task,
agency/core/runner_claude.py --scheduled) on throwaway databases.

    python agency/tests/test_claim.py

The subprocess cases use their own database and work dir (AGENCY_DB, AGENCY_WORK) so the production lock, log and
queue are never touched. The no---claude case also runs with an empty PATH: if the filter ever broke, the runner would
fail to find `claude` (the task goes to 'failed') instead of spending real usage.
"""
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
CORE = os.path.join(os.path.dirname(HERE), "core")
sys.path.insert(0, CORE)
import db  # noqa: E402

RUNNER = os.path.join(CORE, "runner_claude.py")
FAKE = os.path.join(HERE, "fake_claude.py")
results = []


def check(name, ok, detail=""):
    results.append(ok)
    print("%s  %-66s %s" % ("PASS" if ok else "FAIL", name, detail))


def fresh():
    return db.connect(os.path.join(tempfile.mkdtemp(), "claim.db"))


def state(con, tid):
    return db.task(con, tid)["state"]


def runner(dbfile, *args, empty_path=False):
    work = os.path.join(os.path.dirname(dbfile), "work")
    env = dict(os.environ, AGENCY_DB=dbfile, AGENCY_WORK=work)
    if empty_path:
        env["PATH"] = tempfile.mkdtemp()
    p = subprocess.run([sys.executable, RUNNER] + list(args), env=env, capture_output=True, text=True, timeout=120)
    return p.returncode, (p.stdout or "") + (p.stderr or "")


# 1. only a test task queued
con = fresh()
t = db.add_task(con, "scout", "only test", source="test")
check("default claim skips a lone test task", db.claim_task(con) is None)
check("  ... and the test task stays queued", state(con, t) == "queued")

# 2. include_tests claims it
c = db.claim_task(con, include_tests=True)
check("include_tests=True claims the test task", c is not None and c["task_id"] == t)
check("  ... and it is now running", state(con, t) == "running")

# 3. mixed queue, test task has the better priority
con = fresh()
tt = db.add_task(con, "scout", "test first", priority=1, source="test")
td = db.add_task(con, "scout", "dashboard", priority=9, source="dashboard")
c = db.claim_task(con)
check("mixed queue: default claim returns the dashboard task", c is not None and c["task_id"] == td)
check("  ... the better-priority test task is untouched", state(con, tt) == "queued")
check("  ... a second default claim finds nothing", db.claim_task(con) is None)
c = db.claim_task(con, include_tests=True)
check("  ... include_tests then takes the test task", c is not None and c["task_id"] == tt)

# 4. agent filter with the flag
con = fresh()
a_test = db.add_task(con, "scout", "scout test", source="test")
b_dash = db.add_task(con, "analyst", "analyst dash", source="dashboard")
check("agent filter: scout has only a test task -> None", db.claim_task(con, agent="scout") is None)
c = db.claim_task(con, agent="scout", include_tests=True)
check("agent filter + include_tests claims the scout test task", c is not None and c["task_id"] == a_test)
c = db.claim_task(con, agent="analyst")
check("agent filter: analyst dashboard task still claimed", c is not None and c["task_id"] == b_dash)

# 5. NULL source still counts as a real task
con = fresh()
t = db.add_task(con, "scout", "null source", source=None)
c = db.claim_task(con)
check("a task with NULL source is claimable by default", c is not None and c["task_id"] == t)

# 6. the runner as a subprocess, no --claude: a test task must stay queued, no run starts
d = tempfile.mkdtemp()
path = os.path.join(d, "e2e.db")
con = db.connect(path)
t = db.add_task(con, "scout", "e2e test task", source="test")
con.close()
code, out = runner(path, "--scheduled", empty_path=True)
con = db.connect(path)
check("runner --scheduled (no --claude): exit 0", code == 0, "exit %s" % code)
check("  ... logs 0 queued and the skipped test task", "0 queued" in out and "1 test task" in out, out.strip().splitlines()[-1] if out.strip() else "")
check("  ... the test task is still queued", state(con, t) == "queued")
check("  ... no run was started", con.execute("SELECT COUNT(*) FROM runs").fetchone()[0] == 0)
con.close()

# 7. a test task still drains with the fake claude (--claude given)
d = tempfile.mkdtemp()
path = os.path.join(d, "drain.db")
con = db.connect(path)
t = db.add_task(con, "scout", "drain me", source="test")
con.close()
code, out = runner(path, "--drain", "--claude", FAKE)
con = db.connect(path)
st = state(con, t)
check("runner --drain --claude fake: test task is claimed and finished", code == 0 and st in ("done", "failed") and
      con.execute("SELECT COUNT(*) FROM runs").fetchone()[0] == 1, "exit %s, task %s" % (code, st))
check("  ... it ended 'done'", st == "done", out.strip().splitlines()[-1] if out.strip() else "")
con.close()

bad = results.count(False)
print("\n%d/%d passed" % (len(results) - bad, len(results)))
sys.exit(1 if bad else 0)
