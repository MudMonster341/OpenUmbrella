"""Tests for the queue API (agency/server/app.py: POST /api/chains with queue, GET /api/queue, POST /api/queue/<id>/cancel
and /priority, POST /api/tasks with scheduled_at) on a throwaway database.

    python agency/tests/test_queue_api.py

Starts the real server as a subprocess on a free port with AGENCY_DB / AGENCY_WORK in a temp folder, `--test` (chains are
source='test') and `--no-runner` (the server never starts a runner). A chain is run by hand with
    python agency/core/runner_claude.py --drain --claude agency/tests/fake_claude.py
CLAUDE_CONFIG_DIR is an empty folder. No model is called. The production database is opened read-only before and after.
"""
import http.client
import json
import os
import re
import shutil
import socket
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

RUNNER = os.path.join(CORE, "runner_claude.py")
FAKE = os.path.join(HERE, "fake_claude.py")
APP = os.path.join(REPO, "agency", "server", "app.py")
PROD_DB = os.path.join(REPO, "agency", "workspace", "agency.db")
BRIEF = "a one-off film about a toaster that burns everything"
results, chain_ids = [], []


def check(name, ok, detail=""):
    results.append(bool(ok))
    print("%s  %-76s %s" % ("PASS" if ok else "FAIL", name, detail))


def prod_counts():
    if not os.path.isfile(PROD_DB):
        return None
    con = sqlite3.connect("file:%s?mode=ro" % PROD_DB.replace("\\", "/"), uri=True)
    try:
        return tuple(con.execute("SELECT COUNT(*) FROM %s" % t).fetchone()[0] for t in ("tasks", "chains", "approvals"))
    except sqlite3.Error:
        return None
    finally:
        con.close()


def iso(offset_s):
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + offset_s))


before = prod_counts()
tmp = tempfile.mkdtemp()
dbfile, work = os.path.join(tmp, "queueapi.db"), os.path.join(tmp, "work")
env = dict(os.environ, AGENCY_DB=dbfile, AGENCY_WORK=work, FAKE_CLAUDE_SLEEP="0", CLAUDE_CONFIG_DIR=tempfile.mkdtemp())
for k in ("AGENCY_USAGE_LEVEL", "FAKE_JUDGE", "FAKE_WRITER", "FAKE_CLAUDE_MODE", "FAKE_FAIL_DESK", "AGENCY_PORT", "AGENCY_MAX_WAITING"):
    env.pop(k, None)
with socket.socket() as s:
    s.bind(("127.0.0.1", 0))
    PORT = s.getsockname()[1]
srv = subprocess.Popen([sys.executable, APP, "--port", str(PORT), "--no-runner", "--test"], env=env, cwd=REPO,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def req(method, path, body=None, headers=None, raw=None):
    h = {"Host": "127.0.0.1:%d" % PORT}
    if method == "POST":
        h.update({"Origin": "http://127.0.0.1:%d" % PORT, "X-Agency-CSRF": CSRF, "Content-Type": "application/json"})
    h.update(headers or {})
    data = raw if raw is not None else (json.dumps(body) if body is not None else None)
    c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=30)
    c.putrequest(method, path, skip_host=True, skip_accept_encoding=True)
    for k, v in h.items():
        if v is not None:
            c.putheader(k, v)
    if data is not None:
        data = data.encode("utf-8") if isinstance(data, str) else data
        c.putheader("Content-Length", str(len(data)))
    c.endheaders(data)
    r = c.getresponse()
    out = r.read()
    c.close()
    return r.status, out, r


def jreq(*a, **k):
    st, out, r = req(*a, **k)
    try:
        return st, json.loads(out.decode("utf-8")), r
    except ValueError:
        return st, None, r


def drain():
    return subprocess.run([sys.executable, RUNNER, "--drain", "--claude", FAKE], env=env, capture_output=True, text=True, timeout=300).returncode


try:
    CSRF = ""
    for _ in range(100):
        try:
            st, out, _r = req("GET", "/inbox.html")
            if st == 200:
                CSRF = re.search(rb'name="agency-csrf" content="([^"]+)"', out).group(1).decode()
                break
        except OSError:
            time.sleep(0.3)
    check("server up; the inbox page has the queue section and the queue choice",
          bool(CSRF) and b'id="queuelist"' in out and b'value="queue"' in out and b'type="datetime-local"' in out)
    con = db.connect(dbfile)

    # ── refusals: the same protections as the other POSTs ───────────────────────
    good = {"mode": "oneoff", "brief": BRIEF, "queue": True}
    for label, hdr in (("no CSRF token", {"X-Agency-CSRF": None}), ("a wrong CSRF token", {"X-Agency-CSRF": "nope"}),
                       ("a foreign Origin", {"Origin": "http://evil.example"}), ("no Origin", {"Origin": None}),
                       ("a foreign Host", {"Host": "evil.example"}), ("not json", {"Content-Type": "text/plain"})):
        check("POST /api/chains queue:true with %s: 403" % label, req("POST", "/api/chains", good, hdr)[0] == 403)
    check("POST /api/chains queue:true with a body over 8 KB: 403", req("POST", "/api/chains", dict(good, brief="x" * 9000))[0] == 403)
    check("refused posts queued nothing", con.execute("SELECT COUNT(*) FROM chains").fetchone()[0] == 0)

    # ── validation ──────────────────────────────────────────────────────────────
    for label, extra in (("a text date", {"at": "tomorrow"}), ("an impossible date", {"at": "2026-02-31T10:00"}), ("a number date", {"at": 20261125}),
                         ("a date two years ahead", {"at": iso(2 * 366 * 86400)}), ("a text priority", {"priority": "high"}),
                         ("a boolean priority", {"priority": True}), ("priority 5000", {"priority": 5000}), ("a float priority", {"priority": 1.5}),
                         ("queue as text", {"queue": "yes"})):
        st, j, _r = jreq("POST", "/api/chains", dict(good, **extra))
        check("queue:true with %s: 400 with an error text" % label, st == 400 and j and j.get("error"), "%s %s" % (st, j and j.get("error")))
    check("at without queue: 400", jreq("POST", "/api/chains", {"mode": "oneoff", "brief": BRIEF, "at": iso(3600)})[0] == 400)
    check("priority without queue: 400", jreq("POST", "/api/chains", {"mode": "oneoff", "brief": BRIEF, "priority": 3})[0] == 400)
    check("the existing brief and mode checks still hold with queue:true",
          jreq("POST", "/api/chains", {"mode": "movie", "brief": BRIEF, "queue": True})[0] == 400
          and jreq("POST", "/api/chains", {"mode": "oneoff", "brief": " ", "queue": True})[0] == 400)
    check("all those refusals queued nothing", con.execute("SELECT COUNT(*) FROM chains").fetchone()[0] == 0)

    # ── queue three, read the order ─────────────────────────────────────────────
    ids = []
    for brief, extra in (("first, priority 0", {}), ("second, priority 5", {"priority": 5}), ("third, in 2 h", {"at": iso(7200), "priority": 9})):
        st, j, _r = jreq("POST", "/api/chains", {"mode": "oneoff", "brief": brief, "queue": True, **extra})
        ids.append(j["chain"]["chain_id"] if st == 201 else None)
        chain_ids.append(ids[-1])
        time.sleep(1.1)       # chain ids have one-second resolution
    soon = iso(86400)[:16]      # tomorrow, sent without seconds or Z
    st, j, _r = jreq("POST", "/api/chains", {"mode": "oneoff", "brief": "a queued reel", "queue": True, "at": soon, "priority": 2})
    check("queue:true: 201, state queued, no stage, no task, the runner is off, the time is normalised UTC",
          st == 201 and j["chain"]["state"] == "queued" and j["chain"]["stage"] is None and j["chain"]["scheduled_at"] == soon + ":00Z"
          and j["chain"]["priority"] == 2 and j["runner"].startswith("off") and con.execute("SELECT COUNT(*) FROM tasks").fetchone()[0] == 0,
          "%s %s" % (st, j and j["chain"]["state"]))
    chain_ids.append(j["chain"]["chain_id"])
    extra_id = j["chain"]["chain_id"]
    st, q, _r = jreq("GET", "/api/queue")
    order = [c["chain_id"] for c in q["queue"]]
    check("GET /api/queue: pick-up order is priority desc then age (third p9, second p5, extra p2, first p0)",
          st == 200 and order == [ids[2], ids[1], extra_id, ids[0]] and [c["position"] for c in q["queue"]] == [1, 2, 3, 4], str([ids.index(x) if x in ids else "x" for x in order]))
    check("  ... due flags: only those with no time or a past time", [c["due"] for c in q["queue"]] == [False, True, False, True])
    check("  ... counts and the cap", q["active"] == 0 and q["waiting"] == 0 and q["max_waiting"] == 3 and q["now"].endswith("Z"))
    check("  ... blocker is None while a due chain could start", q["blocker"] is None, str(q["blocker"]))
    st, lst, _r = jreq("GET", "/api/chains")
    check("GET /api/chains does not list queued chains (they live in /api/queue)", st == 200 and lst == [])
    check("GET /api/chains/<id> still reads a queued chain", jreq("GET", "/api/chains/" + ids[0])[1]["state"] == "queued")
    check("GET /api/queue with a foreign Host: 403", req("GET", "/api/queue", headers={"Host": "evil.example"})[0] == 403)

    # ── priority and cancel: protections, validation, effect ────────────────────
    base = "/api/queue/%s/priority" % ids[0]
    for label, hdr in (("no CSRF token", {"X-Agency-CSRF": None}), ("a foreign Origin", {"Origin": "http://evil.example"}),
                       ("no Origin", {"Origin": None}), ("a foreign Host", {"Host": "evil.example"}), ("not json", {"Content-Type": "text/plain"})):
        check("POST priority with %s: 403" % label, req("POST", base, {"priority": 20}, hdr)[0] == 403)
        check("POST cancel with %s: 403" % label, req("POST", "/api/queue/%s/cancel" % ids[0], {}, hdr)[0] == 403)
    check("refused edits changed nothing", [c["chain_id"] for c in jreq("GET", "/api/queue")[1]["queue"]] == order)
    for label, body in (("none", {}), ("text", {"priority": "9"}), ("boolean", {"priority": True}), ("huge", {"priority": 100000}), ("float", {"priority": 0.5})):
        check("priority %s: 400" % label, jreq("POST", base, body)[0] == 400)
    check("priority on an unknown chain: 400", jreq("POST", "/api/queue/c-20200101-000000-abcdef/priority", {"priority": 1})[0] == 400)
    check("priority on a malformed id: 404", jreq("POST", "/api/queue/..%2f..%2fx/priority", {"priority": 1})[0] == 404
          and jreq("POST", "/api/queue/abc/cancel", {})[0] == 404)
    check("an unknown action under /api/queue: 404", jreq("POST", "/api/queue/%s/delete" % ids[0], {})[0] == 404)
    st, q, _r = jreq("POST", base, {"priority": 20})
    check("priority 20 on the first chain moves it to the front", st == 200 and q["queue"][0]["chain_id"] == ids[0] and q["queue"][0]["priority"] == 20)
    st, q, _r = jreq("POST", "/api/queue/%s/cancel" % extra_id, {})
    check("cancel removes a chain from the queue and returns the new queue", st == 200 and extra_id not in [c["chain_id"] for c in q["queue"]] and len(q["queue"]) == 3)
    check("  ... the cancelled chain is stopped with a reason", jreq("GET", "/api/chains/" + extra_id)[1]["state"] == "stopped"
          and "removed" in jreq("GET", "/api/chains/" + extra_id)[1]["note"])
    check("cancelling it again: 400", jreq("POST", "/api/queue/%s/cancel" % extra_id, {})[0] == 400)
    check("  ... the stopped chain now shows in /api/chains", [c["chain_id"] for c in jreq("GET", "/api/chains")[1]] == [extra_id])

    # ── pick-up: one at a time through the runner, the API sees it ──────────────
    check("drain with the fake claude exits 0", drain() == 0)
    st, q, _r = jreq("GET", "/api/queue")
    check("after one drain: the priority-20 chain ran to approval, the p5 one too, the 2-hours one is still queued (one at a time, in order)",
          jreq("GET", "/api/chains/" + ids[0])[1]["state"] == "awaiting-approval" and jreq("GET", "/api/chains/" + ids[1])[1]["state"] == "awaiting-approval"
          and [c["chain_id"] for c in q["queue"]] == [ids[2]] and q["waiting"] == 2, str([c["state"] for c in jreq("GET", "/api/chains")[1]]))
    check("  ... the blocker explains the wait (not due yet)", q["blocker"] and "due" in q["blocker"], str(q["blocker"]))
    check("  ... a cancel of a chain that has run: 400", jreq("POST", "/api/queue/%s/cancel" % ids[0], {})[0] == 400
          and jreq("POST", "/api/queue/%s/priority" % ids[0], {"priority": 1})[0] == 400)
    done = jreq("GET", "/api/chains/" + ids[0])[1]
    check("  ... a queue-started chain has the same detail as any chain (script, verdict, an open approval)",
          done["open_approval"] and done["files"]["script"] and done["verdict"] == "PASS")

    # ── POST /api/tasks with scheduled_at ───────────────────────────────────────
    t = {"agent": "scout", "title": "scheduled lookup", "brief": "x"}
    check("task with a bad scheduled_at: 400", jreq("POST", "/api/tasks", dict(t, scheduled_at="soon"))[0] == 400)
    check("task with a scheduled_at two years ahead: 400", jreq("POST", "/api/tasks", dict(t, scheduled_at=iso(2 * 366 * 86400)))[0] == 400)
    check("task scheduled_at with no CSRF token: 403", req("POST", "/api/tasks", dict(t, scheduled_at=iso(3600)), {"X-Agency-CSRF": None})[0] == 403)
    st, j, _r = jreq("POST", "/api/tasks", dict(t, scheduled_at=iso(3600)))
    check("task with a future scheduled_at: 201 and stored", st == 201 and j["task"]["scheduled_at"] and j["task"]["scheduled_at"].endswith("Z"), "%s" % st)
    if st == 201:
        # a test task made via the API is source='dashboard', which the fake claude would run: mark it test, then claim to prove the wait
        con.execute("UPDATE tasks SET source = 'test' WHERE task_id = ?", (j["task"]["task_id"],))
        con.commit()
        check("  ... claim_task leaves it alone until the time", db.claim_task(con, include_tests=True) is None)

    # ── isolation ───────────────────────────────────────────────────────────────
    check("the production database's row counts are unchanged", prod_counts() == before, "%s -> %s" % (before, prod_counts()))
finally:
    srv.terminate()
    try:
        srv.wait(timeout=10)
    except subprocess.TimeoutExpired:
        srv.kill()
    for cid_ in filter(None, chain_ids):
        for desk in ("scout", "analyst", "writer", "script-judge"):
            shutil.rmtree(os.path.join(REPO, "agency", "workspace", "agents", desk, cid_), ignore_errors=True)
    shutil.rmtree(tmp, ignore_errors=True)

bad = results.count(False)
print("\n%d/%d passed" % (len(results) - bad, len(results)))
sys.exit(1 if bad else 0)
