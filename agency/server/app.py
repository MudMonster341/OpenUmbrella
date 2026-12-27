"""agency dashboard server: stdlib http.server, localhost only.

    python agency/server/app.py [--port 8765]

Routes
    GET /                      Home (live feed)          -> office/index.html
    GET /agent.html, /run.html Agent page, Run audit     -> office/*.html
    GET /office.html           the pixel office (copied pixel-agents engine, our art) -> office/office.html
    GET /static/<file>         css / js                  -> office/static/
    GET /api/roster            agency/roster/roster.json plus last activity per agent
    GET /api/events            ?after=ID&session=SID&agent=TYPE|main&limit=N
    GET /api/sessions          recent sessions with counts
    GET /api/file              ?agent=ID&path=REL  one skill/permissions file from that agent's card (read-only)
    GET /stream                Server-Sent Events: every new event row, as JSON

    GET /api/tasks, /api/runs  the queue and the headless runs (?active=1&agent=ID)
    GET /api/usage             the usage ledger summary (core/usage.py; an estimate, see its note)
    POST /api/tasks            queue a task {agent, title, brief, model?}  (M3, the first POST route)
    POST /api/tasks/resume     {task_id}: "Resume now" for a paused-usage task (the user knows usage is back)

    GET /inbox.html            the review inbox and the "Make one" form (step c)
    POST /api/chains           {mode: oneoff|story, brief, links?: [url]}: start a chain (orchestrator.start_chain)
    GET /api/chains            ?detail=1&limit=N  chains, newest first (detail adds approvals, tasks, artefacts, texts)
    GET /api/chains/<id>       one chain with approvals, tasks, artefact paths and the script / verdict text
    GET /api/queue             the reel-job queue in pick-up order, plus why nothing is starting (blocker), counts and the cap
    POST /api/chains           ... with queue: true (and optional at: UTC ISO "not before", priority: int) parks it instead of starting it
    POST /api/queue/<id>/cancel     take a queued chain out of the queue
    POST /api/queue/<id>/priority   {priority: int}  higher goes first, then the oldest
    POST /api/tasks            ... also takes an optional scheduled_at (UTC ISO, "not before")
    POST /api/approvals/<id>   {decision: approve|send-back|reject, note?}  (orchestrator.decide)
    GET /chain-files/<id>/<rel>  one artefact of a chain, read-only (.mp4 .png .md .json .txt, inside that chain's folder)

Security: binds 127.0.0.1 only; rejects any Host header that is not localhost / 127.0.0.1
(DNS-rebinding defence, the idea taken from pixel-agents' wsAuth.ts). Every POST also needs:
a loopback client address, an Origin header naming this server, a JSON body under 8 KB, and the
X-Agency-CSRF header carrying the token the server writes into each page it serves (a fresh one
per server start). A cross-site page can send a POST but cannot read our pages, so it cannot know
the token. No CDN: every script and style is served from this folder.
"""
import argparse
import hmac
import json
import secrets
import mimetypes
import os
import re
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

AGENCY_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(AGENCY_DIR)
sys.path.insert(0, os.path.join(AGENCY_DIR, "core"))
import db  # noqa: E402
import orchestrator  # noqa: E402

OFFICE = os.path.join(AGENCY_DIR, "office")
ROSTER = os.path.join(AGENCY_DIR, "roster", "roster.json")
PAGES = {"/": "index.html", "/index.html": "index.html", "/agent.html": "agent.html", "/run.html": "run.html",
         "/office.html": "office.html", "/inbox.html": "inbox.html"}
# Explicit types: Windows can map .js to text/plain from the registry, and browsers refuse such modules.
TYPES = {".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".css": "text/css",
         ".html": "text/html"}
ALLOWED_HOSTS = ("127.0.0.1", "localhost")
CSRF = secrets.token_urlsafe(32)   # one per server start, written into every page we serve
MAX_BODY = 8192
PORT = 8765                        # set in main()
MAX_BRIEF, MAX_LINKS, MAX_NOTE = 2000, 5, 1000
CHAIN_ID = re.compile(r"^c-\d{8}-\d{6}-[0-9a-f]{6}$")
ARTEFACT_TYPES = {".mp4": "video/mp4", ".png": "image/png", ".md": "text/markdown; charset=utf-8",
                  ".json": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8"}
TEST_MODE = False                  # --test: chains started here are source='test' (only a fake claude runs them)


class Handler(BaseHTTPRequestHandler):
    server_version = "agency/0.1"

    def log_message(self, fmt, *args):  # quiet: one line per request is noise
        pass

    def _host_ok(self):
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0].strip("[]")
        return host in ALLOWED_HOSTS

    def _send(self, code, body, ctype="application/json; charset=utf-8"):
        data = body if isinstance(body, bytes) else body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def _json(self, obj, code=200):
        self._send(code, json.dumps(obj, ensure_ascii=False, default=str))

    def _file(self, path):
        real = os.path.realpath(path)
        if not real.startswith(os.path.realpath(OFFICE)) or not os.path.isfile(real):
            return self._send(404, "not found", "text/plain")
        ctype = TYPES.get(os.path.splitext(real)[1].lower()) or mimetypes.guess_type(real)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype.endswith("javascript") or ctype.endswith("json"):
            ctype += "; charset=utf-8"
        with open(real, "rb") as f:
            self._send(200, f.read(), ctype)

    def _page(self, path):
        with open(path, encoding="utf-8") as f:
            html = f.read()
        meta = '<meta name="agency-csrf" content="%s">' % CSRF
        self._send(200, html.replace("<head>", "<head>" + meta, 1), "text/html; charset=utf-8")

    def _post_ok(self):
        """The checks every POST must pass. Returns (body dict, None) or (None, error string)."""
        if self.client_address[0] not in ("127.0.0.1", "::1"):
            return None, "not loopback"
        if not self._host_ok():
            return None, "forbidden host"
        origin = self.headers.get("Origin") or ""
        if origin not in ("http://127.0.0.1:%d" % PORT, "http://localhost:%d" % PORT):
            return None, "bad origin"
        if not hmac.compare_digest(self.headers.get("X-Agency-CSRF") or "", CSRF):
            return None, "bad csrf token (reload the page)"
        if not (self.headers.get("Content-Type") or "").startswith("application/json"):
            return None, "json only"
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > MAX_BODY:
            return None, "body size"
        try:
            body = json.loads(self.rfile.read(n).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return None, "bad json"
        return (body, None) if isinstance(body, dict) else (None, "bad json")

    def do_POST(self):
        body, err = self._post_ok()
        if err:
            return self._json({"error": err}, 403)
        p = urlparse(self.path).path
        if p == "/api/tasks":
            return self._new_task(body)
        if p == "/api/chains":
            return self._new_chain(body)
        m = re.match(r"^/api/approvals/(\d{1,9})$", p)
        if m:
            return self._decide(int(m.group(1)), body)
        m = re.match(r"^/api/queue/([^/]+)/(cancel|priority)$", p)
        if m:
            return self._queue_edit(m.group(1), m.group(2), body)
        if p == "/api/tasks/resume":
            con = db.connect()
            t = db.task(con, str(body.get("task_id") or ""))
            if not t or t["state"] != "paused-usage":
                con.close()
                return self._json({"error": "no paused task with that id"}, 400)
            db.set_task(con, t["task_id"], "queued", resume_at=None, note="resumed by you (Resume now)")
            con.close()
            return self._json({"task_id": t["task_id"], "runner": start_runner()})
        return self._json({"error": "no such route"}, 404)

    def _new_task(self, body):
        with open(ROSTER, encoding="utf-8") as f:
            card = next((a for a in json.load(f)["agents"] if a["id"] == body.get("agent")), None)
        if not card:
            return self._json({"error": "unknown agent"}, 400)
        if not card.get("headless"):
            return self._json({"error": "%s cannot run headless yet" % card["name"]}, 400)
        title = str(body.get("title") or "").strip()
        brief = str(body.get("brief") or "").strip()
        if not 3 <= len(title) <= 200 or len(brief) > 4000:
            return self._json({"error": "title 3-200 characters, brief up to 4000"}, 400)
        ladder = [m for m in card.get("models") or [] if m != "freellm"]
        model = body.get("model") or (ladder[0] if ladder else None)
        if model not in ladder:
            return self._json({"error": "model must be on the card's ladder: " + ", ".join(ladder)}, 400)
        try:
            when = db.iso_utc(body.get("scheduled_at"))
        except ValueError as exc:
            return self._json({"error": "scheduled_at: %s" % exc}, 400)
        con = db.connect()
        tid = db.add_task(con, card["id"], title, brief, model=model, scheduled_at=when)
        t = db.task(con, tid)
        con.close()
        started = start_runner()
        return self._json({"task": t, "runner": started}, 201)

    # ── chains (step c) ────────────────────────────────────────────────────────
    def _new_chain(self, body):
        mode = body.get("mode")
        brief = str(body.get("brief") or "").strip()
        links = body.get("links") or []
        if mode not in ("oneoff", "story"):
            return self._json({"error": "mode must be oneoff or story"}, 400)
        if not brief or len(brief) > MAX_BRIEF:
            return self._json({"error": "brief is required, up to %d characters" % MAX_BRIEF}, 400)
        if not isinstance(links, list) or len(links) > MAX_LINKS:
            return self._json({"error": "links: a list of at most %d urls" % MAX_LINKS}, 400)
        clean = []
        for u in links:
            u = u.strip() if isinstance(u, str) else ""
            pu = urlparse(u)
            if not u or len(u) > 500 or pu.scheme not in ("http", "https") or not pu.netloc or re.search(r"\s", u):
                return self._json({"error": "each link must be an http(s) url"}, 400)
            clean.append(u)
        queue = body.get("queue", False)
        if not isinstance(queue, bool):
            return self._json({"error": "queue must be true or false"}, 400)
        if not queue and (body.get("at") not in (None, "") or body.get("priority") not in (None, 0)):
            return self._json({"error": "at and priority only apply with queue: true"}, 400)
        source = "test" if TEST_MODE else "dashboard"
        con = db.connect()
        try:
            if queue:
                try:
                    when = db.iso_utc(body.get("at"))
                    cid = orchestrator.enqueue_chain(con, mode, brief, clean, when, body.get("priority", 0), source)
                except ValueError as exc:
                    return self._json({"error": str(exc)}, 400)
            else:
                cid = orchestrator.start_chain(con, mode, brief, clean, source)
            out = self._chain_detail(con, cid)
        finally:
            con.close()
        # a queued chain is started by the runner's pick_next (at once if the line is free and it is due, else on a later pass)
        return self._json({"chain": out, "runner": start_runner()}, 201)

    def _queue_state(self, con):
        inc = TEST_MODE        # a --test server shows (and a fake-claude drain starts) test chains; the real one never does
        rows = orchestrator.queued(con, include_tests=inc)
        for i, c in enumerate(rows, 1):
            c["position"] = i
        return {"queue": rows, "blocker": orchestrator.pick_blocker(con, include_tests=inc),
                "active": orchestrator._count(con, "running", inc), "waiting": orchestrator._count(con, "awaiting-approval", inc),
                "max_waiting": orchestrator.max_waiting(), "now": db.now_iso()}

    def _queue_edit(self, cid, action, body):
        if not CHAIN_ID.match(cid):
            return self._json({"error": "no such chain"}, 404)
        con = db.connect()
        try:
            try:
                if action == "cancel":
                    orchestrator.unqueue(con, cid)
                else:
                    orchestrator.reorder(con, cid, body.get("priority"))
            except ValueError as exc:
                return self._json({"error": str(exc)}, 400)
            out = self._queue_state(con)
        finally:
            con.close()
        return self._json(out)

    def _decide(self, approval_id, body):
        decision = body.get("decision")
        note = str(body.get("note") or "").strip()
        if decision not in ("approve", "send-back", "reject"):
            return self._json({"error": "decision must be approve, send-back or reject"}, 400)
        if len(note) > MAX_NOTE:
            return self._json({"error": "note up to %d characters" % MAX_NOTE}, 400)
        con = db.connect()
        try:
            try:
                ch = orchestrator.decide(con, approval_id, decision, note)
            except ValueError as exc:
                return self._json({"error": str(exc)}, 400)
            out = self._chain_detail(con, ch["chain_id"])
        finally:
            con.close()
        return self._json({"chain": out, "runner": start_runner()})

    @staticmethod
    def _chain_dir(cid):
        return os.path.join(orchestrator._work(), "chains", cid)

    def _artefacts(self, cid):
        base = self._chain_dir(cid)
        out = []
        for d, _, fs in os.walk(base):
            for f in sorted(fs):
                if os.path.splitext(f)[1].lower() in ARTEFACT_TYPES and len(out) < 300:
                    full = os.path.join(d, f)
                    out.append({"path": os.path.relpath(full, base).replace("\\", "/"), "bytes": os.path.getsize(full)})
        out.sort(key=lambda a: a["path"])
        return out

    @staticmethod
    def _read(path, limit=24000):
        try:
            with open(path, encoding="utf-8", errors="replace") as f:
                return f.read(limit)
        except OSError:
            return None

    def _chain_detail(self, con, cid):
        ch = orchestrator.chain(con, cid)
        if not ch:
            return None
        ch["approvals"] = orchestrator.approvals(con, cid)
        ch["open_approval"] = next((a for a in ch["approvals"] if a["decision"] is None), None)
        ch["tasks"] = [dict(r) for r in con.execute(
            "SELECT task_id, agent, stage, state, model, note FROM tasks WHERE chain_id = ? ORDER BY created", (cid,))]
        arts = ch["artefacts"] = self._artefacts(cid)
        paths = [a["path"] for a in arts]
        base = self._chain_dir(cid)

        def latest(stage, name):
            d = orchestrator._stage_dir(ch, stage, new=False)
            rel = os.path.relpath(os.path.join(d, name), base).replace("\\", "/")
            return rel if rel in paths else None
        script = latest("writer", "oneoff_script.json")
        if not script:
            wd = os.path.relpath(orchestrator._stage_dir(ch, "writer", new=False), base).replace("\\", "/")
            script = next((p for p in paths if p.startswith(wd + "/") and p.endswith("_script.json")), None)
        ch["files"] = {"script": script, "script_md": latest("writer", "oneoff.md"),
                       "verdict": latest("script-judge", "report.md"), "scriptcheck": latest("scriptcheck", "scriptcheck.txt"),
                       "mp4": next((p for p in reversed(paths) if p.endswith(".mp4")), None),
                       "contact": next((p for p in reversed(paths) if p.endswith(".png") and "contact" in p), None)
                                  or next((p for p in reversed(paths) if p.endswith(".png")), None)}
        ch["texts"] = {k: self._read(os.path.join(base, v)) for k, v in ch["files"].items()
                       if v and k in ("script", "script_md", "verdict", "scriptcheck")}
        v = ch["texts"].get("verdict")
        ch["verdict"] = orchestrator.parse_verdict(v) if v else None
        return ch

    def _chain_file(self, cid, rel):
        if not CHAIN_ID.match(cid):
            return self._json({"error": "no such chain"}, 404)
        ext = os.path.splitext(rel)[1].lower()
        base = os.path.realpath(self._chain_dir(cid))
        real = os.path.realpath(os.path.join(base, rel))
        if ext not in ARTEFACT_TYPES or "\x00" in rel or not real.startswith(base + os.sep) or not os.path.isfile(real):
            return self._json({"error": "not found"}, 404)
        size, start, end, code = os.path.getsize(real), 0, None, 200
        rng = re.match(r"^bytes=(\d*)-(\d*)$", self.headers.get("Range") or "")
        if rng and (rng.group(1) or rng.group(2)):
            if rng.group(1):
                start = int(rng.group(1))
                end = int(rng.group(2)) if rng.group(2) else size - 1
            else:
                start, end = max(0, size - int(rng.group(2))), size - 1
            end = min(end, size - 1)
            if start > end:
                return self._send(416, "bad range", "text/plain")
            code = 206
        with open(real, "rb") as f:
            f.seek(start)
            data = f.read((end - start + 1) if end is not None else -1)
        self.send_response(code)
        self.send_header("Content-Type", ARTEFACT_TYPES[ext])
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Accept-Ranges", "bytes")
        if code == 206:
            self.send_header("Content-Range", "bytes %d-%d/%d" % (start, end, size))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if not self._host_ok():
            return self._send(403, "forbidden host", "text/plain")
        url = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        p = url.path
        if p in PAGES:
            return self._page(os.path.join(OFFICE, PAGES[p]))
        if p.startswith("/static/"):
            return self._file(os.path.join(OFFICE, "static", p[len("/static/"):]))
        if p == "/api/roster":
            with open(ROSTER, encoding="utf-8") as f:
                roster = json.load(f)
            con = db.connect()
            roster["activity"] = db.agent_activity(con)
            con.close()
            return self._json(roster)
        if p == "/api/events":
            con = db.connect()
            rows = db.events(con, after=int(q.get("after", 0) or 0), session=q.get("session"),
                             agent=q.get("agent"), limit=min(int(q.get("limit", 200) or 200), 2000))
            con.close()
            return self._json(rows)
        if p == "/api/sessions":
            con = db.connect()
            rows = db.sessions(con)
            con.close()
            return self._json(rows)
        if p == "/api/tasks":
            con = db.connect()
            rows = db.tasks(con, agent=q.get("agent"), limit=min(int(q.get("limit", 50) or 50), 500))
            con.close()
            return self._json(rows)
        if p == "/api/runs":
            con = db.connect()
            rows = db.runs(con, active=q.get("active") == "1", agent=q.get("agent"),
                           limit=min(int(q.get("limit", 50) or 50), 500))
            con.close()
            return self._json(rows)
        if p == "/api/usage":
            import usage
            con = db.connect()
            usage.scan(con, max_seconds=3)
            out = usage.summary(con)
            con.close()
            return self._json(out)
        if p == "/api/queue":
            con = db.connect()
            try:
                out = self._queue_state(con)
            finally:
                con.close()
            return self._json(out)
        if p == "/api/chains":
            con = db.connect()
            try:
                rows = orchestrator.chains(con, limit=min(int(q.get("limit", 30) or 30), 100), exclude_queued=True)
                out = [self._chain_detail(con, r["chain_id"]) if q.get("detail") == "1" else r for r in rows]
            finally:
                con.close()
            return self._json(out)
        m = re.match(r"^/api/chains/([^/]+)$", p)
        if m:
            con = db.connect()
            try:
                out = self._chain_detail(con, m.group(1)) if CHAIN_ID.match(m.group(1)) else None
            finally:
                con.close()
            return self._json(out) if out else self._json({"error": "no such chain"}, 404)
        m = re.match(r"^/chain-files/([^/]+)/(.+)$", unquote(p))
        if m:
            return self._chain_file(m.group(1), m.group(2))
        if p == "/api/file":
            return self._card_file(q.get("agent", ""), q.get("path", ""))
        if p == "/stream":
            return self._stream(int(q.get("after", 0) or 0))
        return self._send(404, "not found", "text/plain")

    def _card_file(self, agent_id, rel):
        """One skill / agent / permissions file, read-only. Only paths listed on that agent's roster card are served."""
        with open(ROSTER, encoding="utf-8") as f:
            card = next((a for a in json.load(f)["agents"] if a["id"] == agent_id), None)
        allowed = set((card or {}).get("skills") or []) | ({card["permissions"]} if card and card.get("permissions") else set())
        if rel not in allowed:
            return self._json({"error": "not on this agent's card"}, 404)
        real = os.path.realpath(os.path.join(REPO, rel))
        if not real.startswith(os.path.realpath(REPO) + os.sep) or not os.path.isfile(real):
            return self._json({"error": "missing: " + rel}, 404)
        with open(real, encoding="utf-8", errors="replace") as f:
            text = f.read(200_000)
        return self._json({"path": rel, "bytes": os.path.getsize(real), "text": text})

    def _stream(self, after):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "keep-alive")
        self.end_headers()
        con = db.connect()
        last_beat = time.time()
        try:
            while True:
                rows = db.events(con, after=after, limit=500)
                for r in rows:
                    after = r["id"]
                    self.wfile.write(("id: %d\ndata: %s\n\n" % (r["id"], json.dumps(r, ensure_ascii=False, default=str))).encode("utf-8"))
                if rows:
                    self.wfile.flush()
                if time.time() - last_beat > 15:
                    self.wfile.write(b": keep-alive\n\n")
                    self.wfile.flush()
                    last_beat = time.time()
                time.sleep(0.5)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass
        finally:
            con.close()


RUNNER = None   # the runner process this server started last (None = never)


def start_runner():
    """Start `runner_claude.py --drain` in the background after a task is queued. The runner holds an OS file lock,
    so a second start while one is draining exits at once (code 3) and the first one picks the task up."""
    global RUNNER
    if NO_RUNNER:
        return "off (--no-runner): run python agency/core/runner_claude.py --drain"
    if RUNNER is not None and RUNNER.poll() is None:
        return "already running (pid %d)" % RUNNER.pid
    import subprocess
    log = open(os.path.join(AGENCY_DIR, "workspace", "runner.out"), "ab")
    RUNNER = subprocess.Popen([sys.executable, os.path.join(AGENCY_DIR, "core", "runner_claude.py"), "--drain"],
                              cwd=REPO, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
                              creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    return "started (pid %d)" % RUNNER.pid


NO_RUNNER = False


# The one-minute resume watch that lived here was replaced on 2026-11-21 (the user: "make the checks every 30 mins
# instead and only if its not active already") by the Windows scheduled task in agency/scheduler/install_task.ps1,
# which runs `runner_claude.py --scheduled` every 30 minutes whether or not this server is up.


def build_office():
    """Strip the copied TypeScript engine into browser modules (agency/office/build.mjs) when it is stale."""
    import subprocess
    src, out = os.path.join(OFFICE, "vendor"), os.path.join(OFFICE, "static", "vendor")
    newest = max((os.path.getmtime(os.path.join(d, f)) for d, _, fs in os.walk(src) for f in fs), default=0)
    built = os.path.getmtime(out) if os.path.isdir(out) else 0
    if built >= newest:
        return
    try:
        r = subprocess.run(["node", os.path.join(OFFICE, "build.mjs")], capture_output=True, text=True, timeout=60)
        print((r.stdout or r.stderr).strip().splitlines()[0] if (r.stdout or r.stderr) else "office build: no output", flush=True)
        if r.returncode:
            print("office build FAILED (exit %d): %s" % (r.returncode, r.stderr.strip()[-400:]), flush=True)
    except (OSError, subprocess.TimeoutExpired) as e:
        print("office build FAILED: %s (the office page will not load; run node agency/office/build.mjs)" % e, flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=int(os.environ.get("AGENCY_PORT", 8765)))
    ap.add_argument("--test", action="store_true", help="chains started from the page are source='test' (only a fake claude runs them)")
    ap.add_argument("--no-runner", action="store_true", help="queue tasks but do not start the headless runner")
    args = ap.parse_args()
    global PORT, NO_RUNNER, TEST_MODE
    PORT, NO_RUNNER, TEST_MODE = args.port, args.no_runner, args.test
    db.connect().close()  # create the file and schema
    build_office()
    srv = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    srv.daemon_threads = True
    print("agency dashboard: http://127.0.0.1:%d  (db: %s)" % (args.port, db.DB_PATH), flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
