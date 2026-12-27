"""Claude Code hook -> one row in agency/workspace/agency.db (the live mirror).

Wired in the project's .claude/settings.json for SessionStart, SessionEnd, PreToolUse,
PostToolUse, PostToolUseFailure, SubagentStart, SubagentStop, Stop and Notification.

It FAILS OPEN on purpose: whatever goes wrong, it exits 0 and prints nothing, so it can never
block or slow a Claude Code session. Observability is not a gate. (The scope guard, once it
blocks in M3, is the opposite and must fail closed. In M1 it only logs; see core/guard.py.)

normalize() and tool_status() are ported from pixel-agents
(https://github.com/pixel-agents-hq/pixel-agents, MIT, Copyright 2026 Pablo De Lucca,
commit 4dd14d61: server/src/providers/hook/claude/claude.ts, formatToolStatus lines 31-77 and
normalizeHookEvent lines 153-279). Changes: Python; we keep agent_id/agent_type, which the
original does not read; we keep a truncated input/output for the audit page.
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))          # agency/core

BASH_MAX = 60
DESC_MAX = 50
DETAIL_MAX = 1500      # characters of tool input / output kept per event


def _base(p):
    return os.path.basename(p) if isinstance(p, str) else ""


def _cut(s, n):
    return s if len(s) <= n else s[:n] + "…"


def tool_status(tool, inp):
    """One human line per tool call (ported from formatToolStatus)."""
    inp = inp if isinstance(inp, dict) else {}
    if tool == "Read":
        return "Reading " + _base(inp.get("file_path"))
    if tool == "Edit":
        return "Editing " + _base(inp.get("file_path"))
    if tool == "Write":
        return "Writing " + _base(inp.get("file_path"))
    if tool in ("Bash", "PowerShell"):
        return "Running: " + _cut(str(inp.get("command") or ""), BASH_MAX)
    if tool == "Glob":
        return "Searching files"
    if tool == "Grep":
        return "Searching code"
    if tool == "WebFetch":
        return "Fetching web content"
    if tool == "WebSearch":
        return "Searching the web"
    if tool in ("Task", "Agent"):
        d = inp.get("description")
        return "Subtask: " + _cut(d, DESC_MAX) if isinstance(d, str) and d else "Running subtask"
    if tool == "AskUserQuestion":
        return "Waiting for your answer"
    if tool == "EnterPlanMode":
        return "Planning"
    if tool == "NotebookEdit":
        return "Editing notebook"
    if tool == "SendMessage":
        r = inp.get("to") or inp.get("recipient")
        return "-> " + r if isinstance(r, str) and r else "Sending message"
    if tool.startswith("mcp__"):
        return "Using " + tool.split("__")[-1]
    return "Using " + tool


def _trim(v):
    if v is None:
        return None
    s = v if isinstance(v, str) else json.dumps(v, ensure_ascii=False, default=str)
    return _cut(s, DETAIL_MAX)


def normalize(raw):
    """Hook payload -> event dict, or None to drop (ported from normalizeHookEvent)."""
    name, sid = raw.get("hook_event_name"), raw.get("session_id")
    if not isinstance(name, str) or not isinstance(sid, str):
        return None
    ev = {
        "ts": time.time(), "session_id": sid, "hook_event": name,
        "agent_id": raw.get("agent_id") if isinstance(raw.get("agent_id"), str) else None,
        "agent_type": raw.get("agent_type") if isinstance(raw.get("agent_type"), str) else None,
        "cwd": raw.get("cwd") if isinstance(raw.get("cwd"), str) else None,
    }
    tool = raw.get("tool_name") if isinstance(raw.get("tool_name"), str) else ""
    inp = raw.get("tool_input") if isinstance(raw.get("tool_input"), dict) else {}
    detail = {}

    if name == "PreToolUse":
        ev.update(kind="toolStart", tool_name=tool, tool_use_id=raw.get("tool_use_id"),
                  status=tool_status(tool, inp))
        detail["input"] = _trim(inp)
        if inp.get("run_in_background") is True:
            detail["background"] = True
        if tool in ("Task", "Agent") and isinstance(inp.get("subagent_type"), str):
            detail["subagent_type"] = inp["subagent_type"]
    elif name in ("PostToolUse", "PostToolUseFailure"):
        ev.update(kind="toolEnd" if name == "PostToolUse" else "toolFail", tool_name=tool,
                  tool_use_id=raw.get("tool_use_id"),
                  status=("Done: " if name == "PostToolUse" else "Failed: ") + tool_status(tool, inp))
        detail["output"] = _trim(raw.get("tool_response") or raw.get("error"))
    elif name == "Stop":
        ev.update(kind="turnEnd", status="Turn finished")
    elif name == "SubagentStart":
        # In the SubagentStart payload, agent_type names the subagent being started.
        ev.update(kind="subagentStart", status="Started " + (ev["agent_type"] or "a subagent"))
    elif name == "SubagentStop":
        ev.update(kind="subagentEnd", status="Finished " + (ev["agent_type"] or "a subagent"))
        detail["last_message"] = _trim(raw.get("last_assistant_message"))
        detail["transcript"] = raw.get("agent_transcript_path")
    elif name == "Notification":
        nt = raw.get("notification_type") or ""
        if nt == "permission_prompt":
            ev.update(kind="permissionRequest", status="Needs your permission")
        elif nt == "idle_prompt":
            ev.update(kind="turnEnd", status="Waiting for your input")
            detail["awaiting_input"] = True
        else:
            return None
        detail["message"] = _trim(raw.get("message"))
    elif name == "SessionStart":
        ev.update(kind="sessionStart", status="Session started (%s)" % (raw.get("source") or "start"))
        detail.update(source=raw.get("source"), model=raw.get("model"),
                      transcript=raw.get("transcript_path"))
    elif name == "SessionEnd":
        ev.update(kind="sessionEnd", status="Session ended")
        detail["reason"] = raw.get("reason")
    else:
        return None
    # A headless run started by agency/core/runner_claude.py (M3): its main thread IS the roster agent, so the event
    # is tagged with that agent and the run id. A subagent inside it keeps its own payload ids.
    if os.environ.get("AGENCY_HEADLESS") == "1" and not raw.get("agent_id"):
        ev["agent_type"] = os.environ.get("AGENCY_AGENT_TYPE") or ev["agent_type"]
        ev["agent_id"] = os.environ.get("AGENCY_RUN_ID") or ev["agent_id"]
        detail["headless"] = {"agent": os.environ.get("AGENCY_AGENT"), "task_id": os.environ.get("AGENCY_TASK_ID"),
                              "payload_agent_type": raw.get("agent_type")}
    # Which payload fields this Claude Code version actually sends (verification aid, M1).
    detail["fields"] = sorted(raw.keys())
    ev["detail"] = detail
    return ev


def main():
    try:
        raw = json.loads(sys.stdin.buffer.read().decode("utf-8", "replace") or "{}")
        if not isinstance(raw, dict):
            return
        ev = normalize(raw)
        if ev is None:
            return
        import db
        con = db.connect(timeout=1.0)
        db.insert_event(con, ev)
        if ev["kind"] == "toolStart" and os.environ.get("AGENCY_HEADLESS") != "1":  # headless: guard.py blocks and logs
            import guard
            would = guard.check(raw)
            if would:
                db.insert_event(con, dict(ev, kind="guardWouldBlock", status=would,
                                          detail={"note": "log only in M1"}))
        con.close()
    except Exception as exc:  # fail open: record the error where we can, never raise
        try:
            log = os.path.join(os.path.dirname(os.path.dirname(HERE)), "workspace", "emit_errors.log")
            with open(log, "a", encoding="utf-8") as f:
                f.write("%s %r\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), exc))
        except Exception:
            pass


if __name__ == "__main__":
    main()
    sys.exit(0)
