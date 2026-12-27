"""Folder-scope guard for agency agents: a PreToolUse hook (.claude/settings.json).

Two modes:
- **Headless runs** (AGENCY_HEADLESS=1, set by runner_claude.py): a real gate that FAILS CLOSED. Exit 2 blocks the tool
  call, and Claude Code shows the agent the reason on stderr. Any error inside the guard (bad payload, a roster it
  cannot read, an unknown agent) blocks too. It records a `guardBlock` event.
- **Interactive sessions** (no AGENCY_HEADLESS): exit 0 at once. emit.py still calls check() and logs a
  `guardWouldBlock` event for a subagent that would be outside its scope (M1 behaviour; nothing is blocked).

What a headless agent may do (its roster card, agency/roster/roster.json):
- only the tools on its card (`tools`); MCP tools and anything else are blocked;
- Write / Edit / NotebookEdit only inside its `write` globs (repo-relative);
- Read / Grep / Glob only inside the repo, and never a .env file;
- Bash and PowerShell never (no card allows them yet: permission rules cannot path-scope a shell, which is why this
  second layer exists). The first layer is the card's permissions file, passed with --settings.
"""
import fnmatch
import json
import os
import sys
import time

AGENCY_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(AGENCY_DIR)
ROSTER = os.path.join(AGENCY_DIR, "roster", "roster.json")
WRITE_TOOLS = {"Write", "Edit", "NotebookEdit", "MultiEdit"}
READ_TOOLS = {"Read", "Grep", "Glob"}
SHELL_TOOLS = {"Bash", "PowerShell"}


def _cards():
    with open(ROSTER, encoding="utf-8") as f:
        return json.load(f)["agents"]


def _scopes():
    try:
        return {a["agent_type"]: a for a in _cards() if a.get("agent_type")}
    except Exception:
        return {}


def _abs(path, cwd):
    p = path if os.path.isabs(path) else os.path.join(cwd or REPO, path)
    return os.path.realpath(os.path.normpath(p))


def _rel(path, cwd):
    p = _abs(path, cwd)
    try:
        return os.path.relpath(p, REPO).replace("\\", "/")
    except ValueError:  # another drive on Windows
        return p.replace("\\", "/")


def _inside_repo(path, cwd):
    p, root = os.path.normcase(_abs(path, cwd)), os.path.normcase(os.path.realpath(REPO))
    return p == root or p.startswith(root + os.sep)


def check(raw):
    """Interactive (log-only) check, used by emit.py: a reason string when a subagent's write is outside its scope."""
    agent = raw.get("agent_type")
    tool = raw.get("tool_name")
    if not agent or tool not in WRITE_TOOLS:
        return None
    card = _scopes().get(agent)
    if not card or "write" not in card:
        return None
    path = (raw.get("tool_input") or {}).get("file_path") or (raw.get("tool_input") or {}).get("notebook_path")
    if not isinstance(path, str):
        return None
    rel = _rel(path, raw.get("cwd"))
    if any(fnmatch.fnmatch(rel, g) for g in card["write"]):
        return None
    return "would block: %s may not write %s" % (agent, rel)


def decide(raw, agent_id):
    """Headless gate. Returns None to allow, or the reason to block. Raises on anything unexpected (caller blocks)."""
    card = next((a for a in _cards() if a["id"] == agent_id), None)
    if not card:
        return "unknown agent %r" % agent_id
    tool = raw.get("tool_name")
    inp = raw.get("tool_input")
    if not isinstance(tool, str) or not isinstance(inp, dict):
        return "malformed hook payload"
    if tool not in (card.get("tools") or []):
        return "%s may not use %s (not on its card)" % (card["name"], tool)
    cwd = raw.get("cwd") or REPO
    if tool in SHELL_TOOLS:
        return "%s may not run a shell" % card["name"]
    if tool in WRITE_TOOLS:
        path = inp.get("file_path") or inp.get("notebook_path")
        if not isinstance(path, str) or not path:
            return "write with no path"
        rel = _rel(path, cwd)
        if not _inside_repo(path, cwd) or not any(fnmatch.fnmatch(rel, g) for g in card.get("write") or []):
            return "%s may not write %s (allowed: %s)" % (card["name"], rel, ", ".join(card.get("write") or ["nowhere"]))
    if tool in READ_TOOLS:
        path = inp.get("file_path") or inp.get("path") or cwd
        if not isinstance(path, str):
            return "read with a bad path"
        if not _inside_repo(path, cwd):
            return "%s may not read outside the repo (%s)" % (card["name"], _rel(path, cwd))
        if os.path.basename(path).startswith(".env"):
            return "%s may not read %s" % (card["name"], os.path.basename(path))
        if tool == "Glob" and ".." in str(inp.get("pattern") or ""):
            return "glob pattern leaves the folder"
    return None


def _record(raw, reason, agent_id):
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import db
        con = db.connect(timeout=1.0)
        db.insert_event(con, {"ts": time.time(), "session_id": raw.get("session_id") or os.environ.get("AGENCY_RUN_ID") or "?",
                              "agent_id": os.environ.get("AGENCY_RUN_ID"), "agent_type": os.environ.get("AGENCY_AGENT_TYPE") or None,
                              "hook_event": "PreToolUse", "kind": "guardBlock", "tool_name": raw.get("tool_name"),
                              "tool_use_id": raw.get("tool_use_id"), "status": "BLOCKED: " + reason, "cwd": raw.get("cwd"),
                              "detail": {"agent": agent_id, "input": json.dumps(raw.get("tool_input"), default=str)[:1500]}})
        con.close()
    except Exception:
        pass  # the block stands even if the audit row cannot be written


def main():
    if os.environ.get("AGENCY_HEADLESS") != "1":
        return 0
    agent_id = os.environ.get("AGENCY_AGENT") or ""
    raw = {}
    try:
        raw = json.loads(sys.stdin.buffer.read().decode("utf-8") or "null")
        if not isinstance(raw, dict):
            raise ValueError("payload is not an object")
        if raw.get("hook_event_name") not in (None, "PreToolUse"):
            return 0
        reason = decide(raw, agent_id)
    except Exception as exc:  # fail closed
        reason = "guard error, blocked to be safe: %r" % (exc,)
    if reason:
        sys.stderr.write("agency guard: " + reason + "\n")
        _record(raw if isinstance(raw, dict) else {}, reason, agent_id)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
