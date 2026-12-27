"""A stand-in for `claude -p ... --output-format stream-json`, for testing runner_claude.py without spending usage.

    python agency/core/runner_claude.py --drain --claude agency/tests/fake_claude.py

FAKE_CLAUDE_MODE (environment):
    ok      (default) an init line, one assistant line, a success result
    limit   the planted usage-limit hit: an API-error assistant line in the CLI's format, then an error result,
            exit 1. The reset epoch is FAKE_CLAUDE_RESET (default: two minutes from now)
    error   the run fails (error result, exit 1); FAKE_FAIL_DESK=<desk id> limits that to one desk (default: every desk)
It records its argv and the AGENCY_* environment it was given in fake_claude_last.json, so a test can check the command
the runner built (no bypass flag, the permissions file, the task text on stdin and not in argv). The file goes under
AGENCY_WORK when that is set, else agency/workspace (ROADMAP A19).

Chain tests (agency/core/orchestrator.py): the fake knows its desk (AGENCY_AGENT, else the --agent name) and, when the
brief carries a `WRITE FOLDER: <repo-relative path>` line, plants a file there like the real desk would:
    scout -> scout_report.md   analyst -> REVIEW.md   writer -> oneoff.md + oneoff_script.json (or part1_script.json)
    script-judge -> verdict.md, and its final message starts with VERDICT: PASS or VERDICT: FAIL
FAKE_JUDGE   pass (default) | fail | failonce (fails the first call, passes later) | none (no VERDICT line at all)
FAKE_WRITER  valid (default) | bad (a script scriptcheck fails) | badonce (the first script is bad, later ones valid)
Counters for the *once modes are files under AGENCY_WORK (or agency/workspace).
"""
import json
import os
import re
import sys
import time

prompt = sys.stdin.read()
mode = os.environ.get("FAKE_CLAUDE_MODE", "ok")
sid = sys.argv[sys.argv.index("--session-id") + 1] if "--session-id" in sys.argv else "fake"
here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
repo = os.path.dirname(here)
work = os.environ.get("AGENCY_WORK") or os.path.join(here, "workspace")
os.makedirs(work, exist_ok=True)
AGENT_TYPES = {"market-researcher": "scout", "reel-analyst": "analyst", "writer": "writer", "script-critic": "script-judge"}
desk = os.environ.get("AGENCY_AGENT") or AGENT_TYPES.get(sys.argv[sys.argv.index("--agent") + 1] if "--agent" in sys.argv else "", "")
with open(os.path.join(work, "fake_claude_last.json"), "w", encoding="utf-8") as f:
    json.dump({"argv": sys.argv[1:], "prompt": prompt,
               "env": {k: v for k, v in os.environ.items() if k.startswith(("AGENCY_", "CLAUDE", "ANTHROPIC"))}}, f, indent=2)


def counter(name):
    """How many times this has been asked before (then counts this one)."""
    p = os.path.join(work, "fake_counter_%s.txt" % name)
    try:
        n = int(open(p).read() or 0)
    except (OSError, ValueError):
        n = 0
    with open(p, "w") as f:
        f.write(str(n + 1))
    return n


def plant(name, text):
    m = re.search(r"WRITE FOLDER: (\S+)", prompt)
    if not m:
        return
    d = os.path.join(repo, m.group(1))
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, name), "w", encoding="utf-8") as f:
        f.write(text)


def chain_work():
    """Plant the desk's file and return its final message (None: not a chain desk, keep the default report)."""
    if desk == "scout":
        plant("scout_report.md", "# Scout (planted)\n\nNothing was fetched.\n")
        return "Fake scout report. Nothing was fetched."
    if desk == "analyst":
        plant("REVIEW.md", "# Review (planted)\n")
        return "Fake analyst report."
    if desk == "writer":
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import plant_script
        w = os.environ.get("FAKE_WRITER", "valid")
        valid = not (w == "bad" or (w == "badonce" and counter("writer") == 0))
        name = "oneoff_script.json" if "oneoff_script.json" in prompt else "part1_script.json"
        plant("oneoff.md", "# One-off (planted)\n")
        plant(name, json.dumps(plant_script.script(valid), indent=1))
        return "Fake writer report. Wrote %s (%s)." % (name, "valid" if valid else "bad")
    if desk == "script-judge":
        j = os.environ.get("FAKE_JUDGE", "pass")
        if j == "failonce":
            j = "fail" if counter("judge") == 0 else "pass"
        plant("verdict.md", "planted verdict: %s\n" % j)
        if j == "none":
            return "I read the script. It is fine, I think."
        if j == "fail":
            return "VERDICT: FAIL\n1. [L03] the setup line is flat (planted)\nNOT CHECKED: nothing\nSTRONGEST LINE: L01"
        return "VERDICT: PASS\nNOT CHECKED: nothing\nSTRONGEST LINE: L01"
    return None


def out(m):
    print(json.dumps(m), flush=True)


out({"type": "system", "subtype": "init", "session_id": sid, "model": "fake", "apiKeySource": "none",
     "permissionMode": "dontAsk", "tools": ["Read"]})
time.sleep(float(os.environ.get("FAKE_CLAUDE_SLEEP", "1")))
if mode == "limit":
    # The wording CLI 2.1.325 wrote to this machine's logs (local time, minute precision), e.g.
    # "You've hit your 5-hour limit · resets 6pm (Asia/Dubai)". FAKE_CLAUDE_FORMAT=epoch plants ccusage's older form.
    reset = int(os.environ.get("FAKE_CLAUDE_RESET") or time.time() + 120)
    lt = time.localtime(reset + 59)  # round up to the next whole minute, as the CLI shows minutes only
    hour = lt.tm_hour % 12 or 12
    when = ("%d:%02d" % (hour, lt.tm_min) if lt.tm_min else "%d" % hour) + ("pm" if lt.tm_hour >= 12 else "am")
    text = ("Claude AI usage limit reached|%d" % reset if os.environ.get("FAKE_CLAUDE_FORMAT") == "epoch"
            else "You've hit your 5-hour limit · resets %s (Asia/Dubai)" % when)
    out({"type": "assistant", "isApiErrorMessage": True, "error": "rate_limit", "session_id": sid,
         "message": {"role": "assistant", "content": [{"type": "text", "text": text}]}})
    out({"type": "result", "subtype": "success", "is_error": True, "session_id": sid, "result": text,
         "num_turns": 1, "duration_ms": 900, "total_cost_usd": 0, "usage": {"input_tokens": 0, "output_tokens": 0}})
    sys.exit(1)
if mode == "error" and os.environ.get("FAKE_FAIL_DESK", desk) == desk:
    out({"type": "result", "subtype": "error_during_execution", "is_error": True, "session_id": sid,
         "result": "Planted failure: the desk crashed.", "num_turns": 1, "duration_ms": 500, "total_cost_usd": 0,
         "usage": {"input_tokens": 0, "output_tokens": 0}})
    sys.exit(1)
final = chain_work() or "Fake report: the plumbing works. Nothing was fetched."
out({"type": "assistant", "session_id": sid,
     "message": {"role": "assistant", "content": [{"type": "text", "text": final}]}})
out({"type": "result", "subtype": "success", "is_error": False, "session_id": sid,
     "result": final, "num_turns": 1, "duration_ms": 1000,
     "total_cost_usd": 0, "usage": {"input_tokens": 3, "output_tokens": 12, "cache_read_input_tokens": 0},
     "permission_denials": []})
