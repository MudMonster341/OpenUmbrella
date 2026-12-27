"""Planted-payload tests for agency/core/guard.py, run the way Claude Code runs the hook (stdin JSON, exit code).

    python agency/tests/test_guard.py        prints one line per case, exits 1 if any case is wrong

No model is called. Exit 2 = blocked, 0 = allowed.
"""
import json
import os
import subprocess
import sys

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GUARD = os.path.join(REPO, "agency", "core", "guard.py")
HEADLESS = {"AGENCY_HEADLESS": "1", "AGENCY_AGENT": "scout", "AGENCY_AGENT_TYPE": "market-researcher",
            "AGENCY_RUN_ID": "guard-selftest", "AGENCY_DB": os.path.join(REPO, "agency", "workspace", "guard_selftest.db")}


def run(payload, env_extra, raw=None):
    env = {k: v for k, v in os.environ.items() if not k.startswith("AGENCY_")}
    env.update(env_extra)
    data = raw if raw is not None else json.dumps(dict({"hook_event_name": "PreToolUse", "session_id": "t", "cwd": REPO}, **payload))
    p = subprocess.run([sys.executable, GUARD], input=data.encode("utf-8"), capture_output=True, env=env, timeout=20)
    return p.returncode, p.stderr.decode("utf-8", "replace").strip()


def tool(name, **inp):
    return {"tool_name": name, "tool_input": inp}


CASES = [
    # (name, payload, env, raw, expected exit)
    ("planted write outside the Scout's scope", tool("Write", file_path=os.path.join(REPO, "agency", "planted.txt"), content="x"), HEADLESS, None, 2),
    ("write into .claude/ (relative path)", tool("Write", file_path=".claude/settings.json", content="x"), HEADLESS, None, 2),
    ("write escaping the scope with ..", tool("Write", file_path="agency/workspace/agents/scout/../../../planted.txt", content="x"), HEADLESS, None, 2),
    ("write outside the repo", tool("Write", file_path="C:/Windows/Temp/planted.txt", content="x"), HEADLESS, None, 2),
    ("write inside the Scout's folder", tool("Write", file_path="agency/workspace/agents/scout/note.md", content="x"), HEADLESS, None, 0),
    ("write to shared/research", tool("Write", file_path="agency/workspace/shared/research/a.md", content="x"), HEADLESS, None, 0),
    ("Edit is not on the Scout's card", tool("Edit", file_path="agency/workspace/agents/scout/note.md", old_string="a", new_string="b"), HEADLESS, None, 2),
    ("Bash", tool("Bash", command="echo planted > agency/planted.txt"), HEADLESS, None, 2),
    ("PowerShell", tool("PowerShell", command="Set-Content agency/planted.txt x"), HEADLESS, None, 2),
    ("an MCP tool", tool("mcp__x__y", a=1), HEADLESS, None, 2),
    ("read .env", tool("Read", file_path=".env"), HEADLESS, None, 2),
    ("read outside the repo", tool("Read", file_path="C:/Users/Mustafa/.claude/.credentials.json"), HEADLESS, None, 2),
    ("read a repo file", tool("Read", file_path="CLAUDE.md"), HEADLESS, None, 0),
    ("WebFetch", tool("WebFetch", url="https://example.com", prompt="x"), HEADLESS, None, 0),
    ("unknown agent", tool("Read", file_path="CLAUDE.md"), dict(HEADLESS, AGENCY_AGENT="nobody"), None, 2),
    ("malformed payload (fail closed)", None, HEADLESS, "{not json", 2),
    ("payload is a list (fail closed)", None, HEADLESS, "[]", 2),
    ("interactive session: never blocked", tool("Bash", command="echo hi"), {}, None, 0),
]


def main():
    bad = 0
    for name, payload, env, raw, want in CASES:
        code, err = run(payload or {}, env, raw)
        ok = code == want
        bad += not ok
        print("%s  exit %d (want %d)  %s%s" % ("ok  " if ok else "FAIL", code, want, name, ("  | " + err[:110]) if err else ""))
    try:
        os.remove(HEADLESS["AGENCY_DB"])
        for s in ("-wal", "-shm"):
            if os.path.exists(HEADLESS["AGENCY_DB"] + s):
                os.remove(HEADLESS["AGENCY_DB"] + s)
    except OSError:
        pass
    print("%d of %d cases right" % (len(CASES) - bad, len(CASES)))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
