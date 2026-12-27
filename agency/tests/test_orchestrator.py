"""Tests for the chain orchestrator (agency/core/orchestrator.py) with the fake claude, on throwaway databases.

    python agency/tests/test_orchestrator.py

Every case starts a chain with source='test' and drains it with
    python agency/core/runner_claude.py --drain --claude agency/tests/fake_claude.py
in its own database and work dir (AGENCY_DB, AGENCY_WORK). CLAUDE_CONFIG_DIR points at an empty folder so usage.scan reads no
real transcripts (a real usage hold on this machine cannot fail a test). The usage-warn case plants a `turns` row and sets
AGENCY_USAGE_LEVEL, so the real usage.gate() answers 'warn'; nothing is monkeypatched. No model is called and the
production queue is never touched. The desks' folders under agency/workspace/agents/<desk>/<chain_id> are removed at the end.
"""
import json
import os
import shutil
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
FAKE = os.path.join(HERE, "fake_claude.py")
results = []
chain_ids = []
BRIEF = "a one-off film about a toaster that burns everything"


def check(name, ok, detail=""):
    results.append(ok)
    print("%s  %-74s %s" % ("PASS" if ok else "FAIL", name, detail))


class Case:
    """One throwaway database + work dir + environment, shared by the in-process calls and the runner subprocess."""
    def __init__(self, **extra):
        self.dir = tempfile.mkdtemp()
        self.dbfile = os.path.join(self.dir, "chain.db")
        self.work = os.path.join(self.dir, "work")
        self.env = dict(os.environ, AGENCY_DB=self.dbfile, AGENCY_WORK=self.work, FAKE_CLAUDE_SLEEP="0",
                        CLAUDE_CONFIG_DIR=tempfile.mkdtemp())
        for k in ("AGENCY_USAGE_LEVEL", "FAKE_JUDGE", "FAKE_WRITER", "FAKE_CLAUDE_MODE", "FAKE_FAIL_DESK"):
            self.env.pop(k, None)
        self.env.update(extra)
        self.con = db.connect(self.dbfile)

    def apply(self):
        """Make this process see the same environment the runner subprocess gets (orchestrator reads it at call time)."""
        for k in ("AGENCY_WORK", "AGENCY_USAGE_LEVEL", "CLAUDE_CONFIG_DIR"):
            if k in self.env:
                os.environ[k] = self.env[k]
            else:
                os.environ.pop(k, None)

    def start(self, mode="oneoff", brief=BRIEF, links=None):
        self.apply()
        cid = orch.start_chain(self.con, mode, brief, links, source="test")
        chain_ids.append(cid)
        return cid

    def drain(self, claude=True, env=None):
        args = [sys.executable, RUNNER, "--drain"] + (["--claude", FAKE] if claude else [])
        p = subprocess.run(args, env=env or self.env, capture_output=True, text=True, timeout=300)
        return p.returncode, (p.stdout or "") + (p.stderr or "")

    def chain(self, cid):
        return orch.chain(self.con, cid)

    def tasks(self, cid, stage=None):
        q = "SELECT * FROM tasks WHERE chain_id = ?" + (" AND stage = ?" if stage else "") + " ORDER BY created, rowid"
        return [dict(r) for r in self.con.execute(q, (cid, stage) if stage else (cid,))]

    def stages(self, cid):
        return [t["stage"] for t in self.tasks(cid)]

    def kinds(self, cid):
        return [r[0] for r in self.con.execute("SELECT kind FROM events WHERE session_id = ? ORDER BY id", ("chain-" + cid,))]

    def folder(self, cid, name):
        return os.path.join(self.work, "chains", cid, name)


def run_to_wait(case, **kw):
    cid = case.start(**kw)
    case.drain()
    return cid


# ── 1. happy path, one-off, no links ───────────────────────────────────────────
c1 = Case()
cid = run_to_wait(c1)
ch = c1.chain(cid)
check("happy: scout, writer, judge ran (analyst skipped); the chain waits for approval",
      c1.stages(cid) == ["scout", "writer", "script-judge"] and ch["state"] == "awaiting-approval" and ch["stage"] == "approve-script"
      and ch["round"] == 1, "stages %s, %s/%s round %s" % (c1.stages(cid), ch["state"], ch["stage"], ch["round"]))
ap = orch.approvals(c1.con, cid)
check("happy: one open approvals row for approve-script", len(ap) == 1 and ap[0]["stage"] == "approve-script" and ap[0]["decision"] is None)
check("happy: analyst recorded as skipped (no links)", os.path.isfile(os.path.join(c1.folder(cid, "02-analyst"), "SKIPPED.md")))
check("happy: every task is a test task, all done",
      all(t["source"] == "test" and t["state"] == "done" and t["chain_id"] == cid for t in c1.tasks(cid)))
check("happy: models are the first rung (haiku, sonnet, opus)",
      [t["model"] for t in c1.tasks(cid)] == ["haiku", "sonnet", "opus"], str([t["model"] for t in c1.tasks(cid)]))
k = c1.kinds(cid)
check("happy: events chainStart, stageStart, stageEnd, gatePass, approvalWaiting",
      all(x in k for x in ("chainStart", "stageStart", "stageEnd", "gatePass", "approvalWaiting")), str(sorted(set(k))))

# ── 2. stage folders hold the copied outputs and report.md ────────────────────
w, s, j = c1.folder(cid, "03-writer"), c1.folder(cid, "01-scout"), c1.folder(cid, "05-script-judge")
check("folders: scout has its file and report.md", os.path.isfile(os.path.join(s, "scout_report.md")) and os.path.isfile(os.path.join(s, "report.md")))
check("folders: writer has oneoff_script.json, oneoff.md and report.md",
      all(os.path.isfile(os.path.join(w, n)) for n in ("oneoff_script.json", "oneoff.md", "report.md")))
check("folders: judge has verdict.md and a report.md with the VERDICT line",
      os.path.isfile(os.path.join(j, "verdict.md")) and "VERDICT: PASS" in open(os.path.join(j, "report.md"), encoding="utf-8").read())
check("folders: scriptcheck output is kept", "exit code 0" in open(os.path.join(c1.folder(cid, "04-scriptcheck"), "scriptcheck.txt"), encoding="utf-8").read())
check("folders: the desk's own folder was moved, not left behind",
      not any(os.path.exists(os.path.join(REPO, "agency", "workspace", "agents", d, cid)) for d in ("scout", "writer", "script-judge")))
check("folders: the briefs name the earlier stage folders and the write folder",
      "WRITE FOLDER: agency/workspace/agents/writer/%s" % cid in c1.tasks(cid, "writer")[0]["brief"]
      and "01-scout" in c1.tasks(cid, "writer")[0]["brief"] and "oneoff_script.json" in c1.tasks(cid, "writer")[0]["brief"])

# ── 3. approve goes on to the first unbuilt stage ─────────────────────────────
ch = orch.decide(c1.con, ap[0]["approval_id"], "approve")
check("approve: the chain stops at 'voice' with the note 'stage voice not built yet'",
      ch["state"] == "stopped" and ch["stage"] == "voice" and ch["note"] == "stage voice not built yet", "%s/%s %r" % (ch["state"], ch["stage"], ch["note"]))
try:
    orch.decide(c1.con, ap[0]["approval_id"], "approve")
    again = False
except ValueError:
    again = True
check("approve: deciding the same approval twice is refused", again)

# ── 4. the judge fails once, then passes ──────────────────────────────────────
c2 = Case(FAKE_JUDGE="failonce")
cid = run_to_wait(c2)
ch = c2.chain(cid)
check("judge fails once: back to the writer, round 2, then PASS and the wait for approval",
      c2.stages(cid) == ["scout", "writer", "script-judge", "writer", "script-judge"] and ch["round"] == 2
      and ch["state"] == "awaiting-approval" and "no more" not in (ch["note"] or ""), "stages %s round %s %s" % (c2.stages(cid), ch["round"], ch["state"]))
check("judge fails once: the second writer brief carries the failure text and round 2 has its own folder",
      "the setup line is flat" in c2.tasks(cid, "writer")[1]["brief"] and os.path.isdir(c2.folder(cid, "03-writer-2"))
      and os.path.isdir(c2.folder(cid, "05-script-judge-2")))
check("judge fails once: a gateFail event and a gatePass event", "gateFail" in c2.kinds(cid) and "gatePass" in c2.kinds(cid))

# ── 5. the judge always fails ─────────────────────────────────────────────────
c3 = Case(FAKE_JUDGE="fail")
cid = run_to_wait(c3)
ch = c3.chain(cid)
check("judge always fails: after 2 rounds, awaiting-approval with a note",
      c3.stages(cid) == ["scout", "writer", "script-judge", "writer", "script-judge"] and ch["state"] == "awaiting-approval"
      and ch["round"] == 2 and "failed after 2 rounds" in (ch["note"] or "") and len(orch.approvals(c3.con, cid, open_only=True)) == 1,
      "%s round %s note %r" % (ch["state"], ch["round"], ch["note"]))

# ── 6. a missing verdict counts as FAIL ───────────────────────────────────────
c4 = Case(FAKE_JUDGE="none")
cid = run_to_wait(c4)
ch = c4.chain(cid)
check("no VERDICT line: counts as FAIL (two rounds, then the user)",
      c4.stages(cid).count("script-judge") == 2 and ch["state"] == "awaiting-approval" and "script-judge failed" in (ch["note"] or ""), str(ch["note"]))
check("parse_verdict: PASS, FAIL, bold, template text, nothing",
      [orch.parse_verdict(x) for x in ("VERDICT: PASS\n1.", "x\nVERDICT: FAIL", "**VERDICT:** PASS", "VERDICT: PASS | FAIL", "")]
      == ["PASS", "FAIL", "PASS", "FAIL", "FAIL"])

# ── 7. scriptcheck fails (a bad script), goes back to the writer ──────────────
c5 = Case(FAKE_WRITER="badonce")
cid = run_to_wait(c5)
ch = c5.chain(cid)
check("scriptcheck fail: back to the writer once, then the chain goes on to the judge",
      c5.stages(cid) == ["scout", "writer", "writer", "script-judge"] and ch["round"] == 2 and ch["state"] == "awaiting-approval",
      "stages %s round %s %s" % (c5.stages(cid), ch["round"], ch["state"]))
check("scriptcheck fail: the writer's second brief quotes scriptcheck's failure",
      "[scriptcheck]" in c5.tasks(cid, "writer")[1]["brief"] and "V5" in c5.tasks(cid, "writer")[1]["brief"]
      and "warn " not in c5.tasks(cid, "writer")[1]["brief"])
check("scriptcheck fail: both scriptcheck outputs kept (exit 1, then exit 0)",
      "exit code 1" in open(os.path.join(c5.folder(cid, "04-scriptcheck"), "scriptcheck.txt"), encoding="utf-8").read()
      and "exit code 0" in open(os.path.join(c5.folder(cid, "04-scriptcheck-2"), "scriptcheck.txt"), encoding="utf-8").read())
c5b = Case(FAKE_WRITER="bad")
cid = run_to_wait(c5b)
ch = c5b.chain(cid)
check("scriptcheck always fails: two rounds, never reaches the judge, then the user",
      c5b.stages(cid) == ["scout", "writer", "writer"] and ch["state"] == "awaiting-approval" and "scriptcheck failed after 2 rounds" in (ch["note"] or ""))

# ── 8. send-back returns to the writer with the note ──────────────────────────
c6 = Case()
cid = run_to_wait(c6)
aid = orch.approvals(c6.con, cid, open_only=True)[0]["approval_id"]
ch = orch.decide(c6.con, aid, "send-back", "make the ending meaner")
nt = c6.tasks(cid, "writer")
check("send-back: the chain is running at the writer, round unchanged, brief has the note",
      ch["state"] == "running" and ch["stage"] == "writer" and ch["round"] == 1 and len(nt) == 2 and nt[1]["state"] == "queued"
      and "make the ending meaner" in nt[1]["brief"], "%s/%s round %s" % (ch["state"], ch["stage"], ch["round"]))
c6.drain()
ch = c6.chain(cid)
check("send-back: after the drain it waits again with a second approval",
      ch["state"] == "awaiting-approval" and len(orch.approvals(c6.con, cid)) == 2 and orch.approvals(c6.con, cid)[0]["decision"] == "send-back")

# ── 9. reject stops the chain ─────────────────────────────────────────────────
c7 = Case()
cid = run_to_wait(c7)
ch = orch.decide(c7.con, orch.approvals(c7.con, cid, open_only=True)[0]["approval_id"], "reject", "not this one")
check("reject: the chain is stopped, with the note", ch["state"] == "stopped" and "rejected" in ch["note"] and "not this one" in ch["note"])
check("reject: chainEnd event", "chainEnd" in c7.kinds(cid))

# ── 10. a stage task that fails marks the chain failed ────────────────────────
c8 = Case(FAKE_CLAUDE_MODE="error", FAKE_FAIL_DESK="writer")
cid = run_to_wait(c8)
ch = c8.chain(cid)
check("failed task: the chain is failed, the note names the stage, nothing queued after it",
      ch["state"] == "failed" and "writer" in ch["note"] and c8.stages(cid) == ["scout", "writer"], "%s %r" % (ch["state"], ch["note"]))

# ── 11. usage warn picks the next rung (real usage.gate, planted turn + level) ─
c9 = Case(AGENCY_USAGE_LEVEL="10")
usage.ensure(c9.con)
now = time.time()
# opus is 5x, output weighs 5x: 280,000 output tokens = 5 * 5 * 0.28 = 7 units, 70% of level 10: between WARN_AT and HOLD_AT
usage._upsert_turn(c9.con, {"k": "warn1", "ts": now - 600, "sid": "s", "proj": "p", "model": "claude-opus-5-5", "i": 0, "o": 280000,
                            "cr": 0, "cc": 0, "tot": 280000, "side": 0, "aid": None})
c9.con.commit()
c9.apply()
g = usage.gate(c9.con)
cid = run_to_wait(c9)
models = {t["stage"]: t["model"] for t in c9.tasks(cid)}
check("usage warn: the gate really says warn", g["state"] == "warn", "gate %s, fraction %s" % (g["state"], g.get("fraction")))
check("usage warn: the judge steps to its sonnet floor, the writer stays on sonnet, the scout stays haiku (no floor on those cards)",
      models == {"scout": "haiku", "writer": "sonnet", "script-judge": "sonnet"}, str(models))
check("usage warn: the run row used that model",
      c9.con.execute("SELECT r.model FROM runs r JOIN tasks t ON t.run_id = r.run_id WHERE t.stage = 'script-judge' AND t.chain_id = ?", (cid,)).fetchone()[0] == "sonnet")

# ── 12. a test chain's tasks are never claimed without --claude (A14) ─────────
c10 = Case()
cid = c10.start()
env = dict(c10.env, PATH=tempfile.mkdtemp())     # no claude on PATH: if the filter broke, the task would fail, not stay queued
code, out = c10.drain(claude=False, env=env)
check("A14: without --claude the chain's task stays queued and no run starts",
      [t["state"] for t in c10.tasks(cid)] == ["queued"] and c10.con.execute("SELECT COUNT(*) FROM runs").fetchone()[0] == 0
      and c10.chain(cid)["state"] == "running" and c10.chain(cid)["stage"] == "scout", out.strip()[-120:])

# ── 13. links given: ingest is not built, analyst skipped with that reason ────
c11 = Case()
cid = run_to_wait(c11, links=["https://example.com/some-reel"])
check("links: the analyst is skipped and the reason says ingest is not built yet",
      "ingest" in open(os.path.join(c11.folder(cid, "02-analyst"), "SKIPPED.md"), encoding="utf-8").read()
      and c11.chain(cid)["links"] == ["https://example.com/some-reel"] and "analyst" not in c11.stages(cid))

# ── 14. the CLI ───────────────────────────────────────────────────────────────
c12 = Case()
cli = [sys.executable, os.path.join(CORE, "orchestrator.py")]
p = subprocess.run(cli + ["start", "--mode", "oneoff", "--brief", BRIEF, "--test", "--link", "https://example.com/a"],
                   env=c12.env, capture_output=True, text=True, timeout=60)
cid = p.stdout.strip().splitlines()[-1] if p.stdout.strip() else ""
chain_ids.append(cid)
c12.drain()
show = subprocess.run(cli + ["show", cid], env=c12.env, capture_output=True, text=True, timeout=60)
lst = subprocess.run(cli + ["list"], env=c12.env, capture_output=True, text=True, timeout=60)
aid = orch.approvals(c12.con, cid, open_only=True)[0]["approval_id"]
dec = subprocess.run(cli + ["decide", str(aid), "reject", "--note", "cli"], env=c12.env, capture_output=True, text=True, timeout=60)
check("CLI: start --test, show, list and decide work", p.returncode == 0 and cid.startswith("c-") and json.loads(show.stdout)["state"] == "awaiting-approval"
      and cid in lst.stdout and "stopped" in dec.stdout, "%s | %s" % (p.stderr.strip()[-80:], dec.stdout.strip()))

# cleanup: desk folders in the real workspace (only ever this run's own chain ids)
for cid in filter(None, chain_ids):
    for desk in ("scout", "analyst", "writer", "script-judge"):
        shutil.rmtree(os.path.join(REPO, "agency", "workspace", "agents", desk, cid), ignore_errors=True)

bad = results.count(False)
print("\n%d/%d passed" % (len(results) - bad, len(results)))
sys.exit(1 if bad else 0)
