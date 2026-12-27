"""Tests for the inbox / "Make one" API (agency/server/app.py, step c) with the fake claude, on a throwaway database.

    python agency/tests/test_inbox_api.py

Starts the real server as a subprocess on a free port with AGENCY_DB / AGENCY_WORK in a temp folder, `--test` (chains are
source='test') and `--no-runner` (the server never starts a runner). Each chain is drained by hand with
    python agency/core/runner_claude.py --drain --claude agency/tests/fake_claude.py
CLAUDE_CONFIG_DIR is an empty folder, so no real transcript or usage hold can touch a test. No model is called.
The production database agency/workspace/agency.db is opened read-only before and after to show its row counts did not change.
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
        # not `events`: the user's own Claude Code sessions write hook events there at any moment
        return tuple(con.execute("SELECT COUNT(*) FROM %s" % t).fetchone()[0] for t in ("tasks", "chains", "approvals"))
    except sqlite3.Error:
        return None
    finally:
        con.close()


before = prod_counts()
tmp = tempfile.mkdtemp()
dbfile, work = os.path.join(tmp, "inbox.db"), os.path.join(tmp, "work")
env = dict(os.environ, AGENCY_DB=dbfile, AGENCY_WORK=work, FAKE_CLAUDE_SLEEP="0", CLAUDE_CONFIG_DIR=tempfile.mkdtemp())
for k in ("AGENCY_USAGE_LEVEL", "FAKE_JUDGE", "FAKE_WRITER", "FAKE_CLAUDE_MODE", "FAKE_FAIL_DESK", "AGENCY_PORT"):
    env.pop(k, None)
with socket.socket() as s:
    s.bind(("127.0.0.1", 0))
    PORT = s.getsockname()[1]
srv = subprocess.Popen([sys.executable, APP, "--port", str(PORT), "--no-runner", "--test"], env=env, cwd=REPO,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def req(method, path, body=None, headers=None, raw=None):
    """One request. Defaults are a legitimate page's headers; `headers` overrides (a value of None removes the header)."""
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
    p = subprocess.run([sys.executable, RUNNER, "--drain", "--claude", FAKE], env=env, capture_output=True, text=True, timeout=300)
    return p.returncode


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
    check("server up: /inbox.html is served with the CSRF token", bool(CSRF) and b'id="makeform"' in out)
    check("home links to the inbox", b"/inbox.html" in req("GET", "/")[1] and b"/inbox.html" in req("GET", "/static/common.js")[1])

    # ── refusals (the same protections as POST /api/tasks) ───────────────────────
    good = {"mode": "oneoff", "brief": BRIEF}
    check("POST /api/chains with no CSRF token: 403", req("POST", "/api/chains", good, {"X-Agency-CSRF": None})[0] == 403)
    check("POST /api/chains with a wrong CSRF token: 403", req("POST", "/api/chains", good, {"X-Agency-CSRF": "nope"})[0] == 403)
    check("POST /api/chains from a foreign Origin: 403", req("POST", "/api/chains", good, {"Origin": "http://evil.example"})[0] == 403)
    check("POST /api/chains with no Origin: 403", req("POST", "/api/chains", good, {"Origin": None})[0] == 403)
    check("POST /api/chains with a foreign Host: 403", req("POST", "/api/chains", good, {"Host": "evil.example"})[0] == 403)
    check("POST /api/chains not as json: 403", req("POST", "/api/chains", good, {"Content-Type": "text/plain"})[0] == 403)
    check("POST /api/chains with a body over 8 KB: 403", req("POST", "/api/chains", {"mode": "oneoff", "brief": "x" * 9000})[0] == 403)
    check("POST /api/chains with broken json: 403", req("POST", "/api/chains", raw="{nope")[0] == 403)
    check("POST /api/approvals/1 with no CSRF token: 403", req("POST", "/api/approvals/1", {"decision": "approve"}, {"X-Agency-CSRF": None})[0] == 403)
    check("POST /api/approvals/1 from a foreign Origin: 403", req("POST", "/api/approvals/1", {"decision": "approve"}, {"Origin": "http://evil.example"})[0] == 403)

    # ── validation ──────────────────────────────────────────────────────────────
    check("bad mode: 400", jreq("POST", "/api/chains", {"mode": "movie", "brief": BRIEF})[0] == 400)
    check("missing mode: 400", jreq("POST", "/api/chains", {"brief": BRIEF})[0] == 400)
    check("empty brief: 400", jreq("POST", "/api/chains", {"mode": "oneoff", "brief": ""})[0] == 400)
    check("blank brief: 400", jreq("POST", "/api/chains", {"mode": "oneoff", "brief": "   \n "})[0] == 400)
    check("brief of 2001 characters: 400", jreq("POST", "/api/chains", {"mode": "oneoff", "brief": "x" * 2001})[0] == 400)
    check("six links: 400", jreq("POST", "/api/chains", {"mode": "oneoff", "brief": BRIEF, "links": ["https://e.com/%d" % i for i in range(6)]})[0] == 400)
    check("a javascript: link: 400", jreq("POST", "/api/chains", {"mode": "oneoff", "brief": BRIEF, "links": ["javascript:alert(1)"]})[0] == 400)
    check("a file: link: 400", jreq("POST", "/api/chains", {"mode": "oneoff", "brief": BRIEF, "links": ["file:///c:/x"]})[0] == 400)
    check("a link that is not a string: 400", jreq("POST", "/api/chains", {"mode": "oneoff", "brief": BRIEF, "links": [5]})[0] == 400)
    check("links that is not a list: 400", jreq("POST", "/api/chains", {"mode": "oneoff", "brief": BRIEF, "links": "https://e.com"})[0] == 400)
    check("refusals queued nothing", db.connect(dbfile).execute("SELECT COUNT(*) FROM chains").fetchone()[0] == 0)

    # ── start, wait, read ───────────────────────────────────────────────────────
    st, j, _r = jreq("POST", "/api/chains", {"mode": "oneoff", "brief": BRIEF, "links": ["https://example.com/ref"]})
    cid = (j or {}).get("chain", {}).get("chain_id", "")
    chain_ids.append(cid)
    check("POST /api/chains: 201 with a running chain at the scout, runner off", st == 201 and j["chain"]["state"] == "running"
          and j["chain"]["stage"] == "scout" and j["runner"].startswith("off"), "%s %s" % (st, (j or {}).get("runner")))
    con = db.connect(dbfile)
    check("the chain and its task are source='test' (the real runner would skip them)",
          con.execute("SELECT source FROM chains WHERE chain_id = ?", (cid,)).fetchone()[0] == "test"
          and all(r[0] == "test" for r in con.execute("SELECT source FROM tasks WHERE chain_id = ?", (cid,))))
    check("the links are kept", j["chain"]["links"] == ["https://example.com/ref"])
    check("drain with the fake claude exits 0", drain() == 0)

    st, ch, _r = jreq("GET", "/api/chains/" + cid)
    ap = (ch or {}).get("open_approval") or {}
    check("GET /api/chains/<id>: waiting at approve-script, round 1, one open approval",
          st == 200 and ch["state"] == "awaiting-approval" and ch["stage"] == "approve-script" and ap.get("stage") == "approve-script"
          and ap.get("decision") is None, "%s/%s" % (ch and ch["state"], ch and ch["stage"]))
    check("detail has the tasks (scout, writer, script-judge), all done",
          [t["stage"] for t in ch["tasks"]] == ["scout", "writer", "script-judge"] and all(t["state"] == "done" for t in ch["tasks"]))
    check("detail has the script, the judge's verdict PASS and scriptcheck text",
          ch["files"]["script"] and ch["verdict"] == "PASS" and "VERDICT: PASS" in ch["texts"]["verdict"]
          and "exit code 0" in ch["texts"]["scriptcheck"] and ch["texts"]["script"].lstrip().startswith("{"), str(ch["files"]))
    check("detail lists the artefact paths; no mp4 or contact sheet yet",
          any(a["path"].endswith("oneoff_script.json") for a in ch["artefacts"]) and ch["files"]["mp4"] is None and ch["files"]["contact"] is None)
    check("GET /api/chains/<unknown id>: 404", jreq("GET", "/api/chains/c-20200101-000000-abcdef")[0] == 404)
    check("GET /api/chains/<malformed id>: 404", jreq("GET", "/api/chains/..%2f..%2fagency")[0] == 404)

    # ── list: newest first, with and without detail ────────────────────────────
    time.sleep(1.1)   # chain ids and created times have one-second resolution; keep the order unambiguous
    st, j2, _r = jreq("POST", "/api/chains", {"mode": "story", "brief": "a story part about a lighthouse"})
    cid2 = j2["chain"]["chain_id"]
    chain_ids.append(cid2)
    drain()
    st, lst, _r = jreq("GET", "/api/chains")
    check("GET /api/chains: both chains, newest first, plain rows", st == 200 and [c["chain_id"] for c in lst] == [cid2, cid]
          and "texts" not in lst[0], str([c["chain_id"][-6:] for c in lst]))
    st, lst, _r = jreq("GET", "/api/chains?detail=1")
    check("GET /api/chains?detail=1: detail rows with approvals and files", st == 200 and all("open_approval" in c and "files" in c for c in lst)
          and lst[0]["mode"] == "story" and lst[0]["files"]["script"] and lst[0]["state"] == "awaiting-approval")

    # ── artefact route: read-only and confined ──────────────────────────────────
    rel = ch["files"]["script"]
    st, body, r = req("GET", "/chain-files/%s/%s" % (cid, rel))
    check("serves the script file (same json as the detail's text)", st == 200 and json.loads(body.decode("utf-8")) == json.loads(ch["texts"]["script"]),
          r.getheader("Content-Type"))
    check("serves the judge's report.md as text", req("GET", "/chain-files/%s/05-script-judge/report.md" % cid)[0] == 200)
    folder = os.path.join(work, "chains", cid)
    mp4rel = "reel.mp4"
    with open(os.path.join(folder, mp4rel), "wb") as f:
        f.write(bytes(range(256)) * 4)
    with open(os.path.join(folder, "contact_sheet.png"), "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + b"x" * 40)
    st, body, r = req("GET", "/chain-files/%s/%s" % (cid, mp4rel))
    check("serves an .mp4 as video/mp4 with Accept-Ranges", st == 200 and len(body) == 1024 and r.getheader("Content-Type") == "video/mp4"
          and r.getheader("Accept-Ranges") == "bytes")
    st, body, r = req("GET", "/chain-files/%s/%s" % (cid, mp4rel), headers={"Range": "bytes=10-19"})
    check("a Range request gets 206 with exactly those bytes", st == 206 and body == bytes(range(10, 20)) and r.getheader("Content-Range") == "bytes 10-19/1024")
    check("serves a .png", req("GET", "/chain-files/%s/contact_sheet.png" % cid)[2].getheader("Content-Type") == "image/png")
    st, ch_after, _r = jreq("GET", "/api/chains/" + cid)
    check("detail now names the mp4 and contact sheet", ch_after["files"]["mp4"] == mp4rel and ch_after["files"]["contact"] == "contact_sheet.png", str(ch_after["files"]))
    trav = ["../../chain.db", "..%2f..%2fchain.db", "%2e%2e/%2e%2e/chain.db", "..\\..\\chain.db", "../%s/01-scout/scout_report.md" % cid2,
            "../../work/chains/%s/01-scout/scout_report.md" % cid2, "..%2F..%2Fapp.py", "%00.json", "01-scout/..%2f..%2f..%2fchain.db"]
    check("path traversal attempts are all refused (404, never 200)",
          all(req("GET", "/chain-files/%s/%s" % (cid, t))[0] in (404, 400) for t in trav),
          str([(t, req("GET", "/chain-files/%s/%s" % (cid, t))[0]) for t in trav if req("GET", "/chain-files/%s/%s" % (cid, t))[0] not in (404, 400)]))
    check("an absolute path is refused", req("GET", "/chain-files/%s//etc/passwd" % cid)[0] == 404 and req("GET", "/chain-files/%s/C:/Windows/win.ini" % cid)[0] == 404)
    check("a file type outside the list is refused (.db, .py, .html, no extension)",
          all(req("GET", "/chain-files/%s/%s" % (cid, n))[0] == 404 for n in ("../chain.db", "x.py", "x.html", "01-scout")))
    check("a folder is refused", req("GET", "/chain-files/%s/01-scout" % cid)[0] == 404)
    check("an unknown or malformed chain id is refused", req("GET", "/chain-files/c-20200101-000000-abcdef/x.md")[0] == 404 and req("GET", "/chain-files/..%2f/x.md")[0] == 404
          and req("GET", "/chain-files/x/x.md")[0] == 404)
    check("the artefact route is read-only: POST there is 404", req("POST", "/chain-files/%s/%s" % (cid, rel), {})[0] == 404)
    check("a foreign Host cannot read an artefact", req("GET", "/chain-files/%s/%s" % (cid, rel), headers={"Host": "evil.example"})[0] == 403)

    # ── decisions ───────────────────────────────────────────────────────────────
    aid = ap["approval_id"]
    check("bad decision: 400", jreq("POST", "/api/approvals/%d" % aid, {"decision": "maybe"})[0] == 400)
    check("missing decision: 400", jreq("POST", "/api/approvals/%d" % aid, {})[0] == 400)
    check("a note over 1000 characters: 400", jreq("POST", "/api/approvals/%d" % aid, {"decision": "send-back", "note": "n" * 1001})[0] == 400)
    check("an unknown approval: 400", jreq("POST", "/api/approvals/99999", {"decision": "approve"})[0] == 400)
    check("a malformed approval id: 404", jreq("POST", "/api/approvals/abc", {"decision": "approve"})[0] == 404)
    check("refused decisions changed nothing", jreq("GET", "/api/chains/" + cid)[1]["state"] == "awaiting-approval")

    st, j, _r = jreq("POST", "/api/approvals/%d" % aid, {"decision": "send-back", "note": "make the ending quieter"})
    check("send-back: chain runs again at the writer, the note is on the chain, runner off",
          st == 200 and j["chain"]["state"] == "running" and j["chain"]["stage"] == "writer" and "quieter" in j["chain"]["note"]
          and j["chain"]["approvals"][0]["decision"] == "send-back" and j["chain"]["approvals"][0]["note"] == "make the ending quieter", str(j and j["chain"]["stage"]))
    check("deciding the same approval twice: 400", jreq("POST", "/api/approvals/%d" % aid, {"decision": "approve"})[0] == 400)
    drain()
    st, ch, _r = jreq("GET", "/api/chains/" + cid)
    ap2 = ch["open_approval"]
    check("after the drain it waits again with a NEW approval; the writer ran twice",
          ch["state"] == "awaiting-approval" and ap2 and ap2["approval_id"] != aid and [t["stage"] for t in ch["tasks"]].count("writer") == 2)

    st, j, _r = jreq("POST", "/api/approvals/%d" % ap2["approval_id"], {"decision": "approve"})
    check("approve: the chain moves on and stops at 'voice not built yet'",
          st == 200 and j["chain"]["state"] == "stopped" and j["chain"]["stage"] == "voice" and "not built" in j["chain"]["note"]
          and j["chain"]["open_approval"] is None, "%s/%s %s" % (j["chain"]["state"], j["chain"]["stage"], j["chain"]["note"]))
    check("the decision is in the database", db.connect(dbfile).execute("SELECT decision FROM approvals WHERE approval_id = ?", (ap2["approval_id"],)).fetchone()[0] == "approve")

    ap3 = jreq("GET", "/api/chains/" + cid2)[1]["open_approval"]
    st, j, _r = jreq("POST", "/api/approvals/%d" % ap3["approval_id"], {"decision": "reject", "note": "not this one"})
    check("reject: the chain stops and says why", st == 200 and j["chain"]["state"] == "stopped" and "rejected" in j["chain"]["note"] and "not this one" in j["chain"]["note"])
    st, lst, _r = jreq("GET", "/api/chains?detail=1")
    check("the list shows both as stopped with a reason", all(c["state"] == "stopped" and c["note"] for c in lst))

    # ── isolation ───────────────────────────────────────────────────────────────
    check("the production database's row counts are unchanged", prod_counts() == before, "%s -> %s" % (before, prod_counts()))
    check("no task of this run is left queued", db.connect(dbfile).execute("SELECT COUNT(*) FROM tasks WHERE state IN ('queued','running')").fetchone()[0] == 0)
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
