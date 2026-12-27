"""Tests for the headless desks analyst, writer and script-judge (agency step a).

    python agency/tests/test_desks.py

Part 1: guard cases (planted payloads, the way Claude Code runs the hook) per desk: a write in scope is allowed, writes
outside it are blocked, Bash is blocked. Part 2: for each desk a `source='test'` task is drained with the fake claude on a
throwaway database and work dir (AGENCY_DB, AGENCY_WORK), and the argv the runner built (recorded by fake_claude.py) is
checked: the model, the --settings file, the --agent, the --tools, no bypass flag. No model is called; the production
queue is never touched.
"""
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
CORE = os.path.join(REPO, "agency", "core")
sys.path.insert(0, CORE)
import db  # noqa: E402

GUARD = os.path.join(CORE, "guard.py")
RUNNER = os.path.join(CORE, "runner_claude.py")
FAKE = os.path.join(HERE, "fake_claude.py")
LAST = None      # set per desk below: fake_claude.py writes it under that run's AGENCY_WORK
TMP = tempfile.mkdtemp()
results = []

# desk id -> (agent_type, in-scope path, model, settings file)
DESKS = {
    "analyst": ("reel-analyst", "research/reels/some-reel/REVIEW.md", "haiku", "agency/permissions/analyst.json"),
    "writer": ("writer", "agency/workspace/agents/writer/script.md", "sonnet", "agency/permissions/writer.json"),
    "script-judge": ("script-critic", "agency/workspace/agents/script-judge/verdict.md", "opus", "agency/permissions/script-judge.json"),
}
OUTSIDE = ["agency/core/x.py", ".env", "films/x/STORY.md", ".claude/settings.json"]


def check(name, ok, detail=""):
    results.append(ok)
    print("%s  %-72s %s" % ("PASS" if ok else "FAIL", name, detail))


def guard(desk, tool, **inp):
    atype = DESKS[desk][0]
    env = {k: v for k, v in os.environ.items() if not k.startswith("AGENCY_")}
    env.update(AGENCY_HEADLESS="1", AGENCY_AGENT=desk, AGENCY_AGENT_TYPE=atype, AGENCY_RUN_ID="desks-selftest",
               AGENCY_DB=os.path.join(TMP, "guard.db"))
    data = json.dumps({"hook_event_name": "PreToolUse", "session_id": "t", "cwd": REPO, "tool_name": tool, "tool_input": inp})
    return subprocess.run([sys.executable, GUARD], input=data.encode("utf-8"), capture_output=True, env=env, timeout=20).returncode


for desk, (atype, inside, model, settings) in DESKS.items():
    check("%s: write inside its scope is allowed" % desk, guard(desk, "Write", file_path=inside, content="x") == 0)
    for bad in OUTSIDE:
        check("%s: planted write to %s is blocked" % (desk, bad), guard(desk, "Write", file_path=bad, content="x") == 2)
    check("%s: Bash is blocked" % desk, guard(desk, "Bash", command="echo x > agency/planted.txt") == 2)
    check("%s: PowerShell is blocked" % desk, guard(desk, "PowerShell", command="Set-Content a x") == 2)
    check("%s: reading .env is blocked" % desk, guard(desk, "Read", file_path=".env") == 2)
    check("%s: reading a repo file is allowed" % desk, guard(desk, "Read", file_path="CLAUDE.md") == 0)
    check("%s: Edit is not on its card" % desk, guard(desk, "Edit", file_path=inside, old_string="a", new_string="b") == 2)

# the writer may not browse; the others' web tools follow their cards
check("writer: WebSearch is blocked", guard("writer", "WebSearch", query="x") == 2)
check("writer: WebFetch is blocked", guard("writer", "WebFetch", url="https://example.com", prompt="x") == 2)
check("analyst: WebSearch is blocked", guard("analyst", "WebSearch", query="x") == 2)
check("script-judge: write into the analyst's folder is blocked",
      guard("script-judge", "Write", file_path="agency/workspace/agents/analyst/a.md", content="x") == 2)

# runner with the fake claude
for desk, (atype, inside, model, settings) in DESKS.items():
    d = tempfile.mkdtemp()
    path = os.path.join(d, "desk.db")
    con = db.connect(path)
    tid = db.add_task(con, desk, "desk plumbing test", "no real work", source="test")
    con.close()
    LAST = os.path.join(d, "work", "fake_claude_last.json")
    env = dict(os.environ, AGENCY_DB=path, AGENCY_WORK=os.path.join(d, "work"))
    p = subprocess.run([sys.executable, RUNNER, "--drain", "--claude", FAKE], env=env, capture_output=True, text=True, timeout=120)
    con = db.connect(path)
    t = db.task(con, tid)
    run = con.execute("SELECT agent, model, state FROM runs").fetchall()
    con.close()
    check("%s: task drained, run recorded done" % desk,
          p.returncode == 0 and t["state"] == "done" and len(run) == 1 and run[0][2] == "done",
          "task %s, runs %s" % (t["state"], [tuple(r) for r in run]))
    check("%s: run row names the desk and model %s" % (desk, model), len(run) == 1 and run[0][0] == desk and run[0][1] == model)
    try:
        rec = json.load(open(LAST, encoding="utf-8"))
        argv = rec["argv"]
    except (OSError, ValueError):
        rec, argv = {"prompt": "", "env": {}}, []

    def after(flag):
        return argv[argv.index(flag) + 1] if flag in argv else None
    check("%s: --model %s" % (desk, model), after("--model") == model, "got %s" % after("--model"))
    check("%s: --settings %s" % (desk, settings), after("--settings") == settings, "got %s" % after("--settings"))
    check("%s: --agent %s" % (desk, atype), after("--agent") == atype, "got %s" % after("--agent"))
    with open(os.path.join(REPO, "agency", "roster", "roster.json"), encoding="utf-8") as f:
        tools = next(a for a in json.load(f)["agents"] if a["id"] == desk)["tools"]
    check("%s: --tools is the card's list" % desk, after("--tools") == ",".join(tools), "got %s" % after("--tools"))
    check("%s: no bypass flag, task text on stdin not argv" % desk,
          not any("bypass" in a or "skip-permissions" in a for a in argv) and "desk plumbing test" in rec["prompt"]
          and "desk plumbing test" not in " ".join(argv))
    check("%s: environment marks it headless for this desk" % desk,
          rec["env"].get("AGENCY_HEADLESS") == "1" and rec["env"].get("AGENCY_AGENT") == desk
          and rec["env"].get("AGENCY_AGENT_TYPE") == atype)

bad = results.count(False)
print("\n%d/%d passed" % (len(results) - bad, len(results)))
sys.exit(1 if bad else 0)
