"""Headless runner: takes queued tasks and runs each one as a real `claude -p` from the repo root.

    python agency/core/runner_claude.py --drain        run queued tasks until the queue is empty (the server starts this)
    python agency/core/runner_claude.py --tick         one pass: re-queue paused tasks that are due, run at most one task
    python agency/core/runner_claude.py --claude PATH  use another binary (tests: a fake claude that prints a planted stream)

What one run is:
    claude -p --model <rung> --output-format stream-json --verbose
           --settings agency/permissions/<agent>.json --setting-sources project --permission-prompts none
           --agent <agent_type> --tools <card tools> --session-id <run_id>
    with the task text on stdin (never on the command line), from the repo root, so the project hooks in
    .claude/settings.json fire and mirror the run into the office. The environment marks the run as headless
    (AGENCY_HEADLESS, AGENCY_AGENT, AGENCY_AGENT_TYPE, AGENCY_RUN_ID, AGENCY_TASK_ID): emit.py tags its events with the
    agent, and guard.py blocks fail-closed for it.

Never: --dangerously-skip-permissions, --allow-dangerously-skip-permissions, or permission mode bypassPermissions.
_command() refuses to build a command that contains any of them.

Records: a `runs` row per run (state running -> done / failed / paused-usage), the raw stream in
agency/workspace/runs/<run_id>/stream.jsonl, the final report in .../report.md, a runStart and a runEnd event, and a
usage row (usage.py). On a usage-limit hit the task becomes paused-usage with resume_at; it is NOT retried.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import uuid

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import db  # noqa: E402
import usage  # noqa: E402

AGENCY_DIR = os.path.dirname(HERE)
REPO = os.path.dirname(AGENCY_DIR)
ROSTER = os.path.join(AGENCY_DIR, "roster", "roster.json")
WORK = os.environ.get("AGENCY_WORK") or os.path.join(AGENCY_DIR, "workspace")   # AGENCY_WORK: tests only (own lock, log, runs)
LOCK = os.path.join(WORK, "runner.lock")
LOG = os.path.join(WORK, "runner.log")
TIMEOUT_S = 600
FORBIDDEN = ("--dangerously-skip-permissions", "--allow-dangerously-skip-permissions", "bypassPermissions")
# The desktop app's own session plumbing must not leak into a headless run: it would point the CLI at the app's
# proxy and tokens. CLAUDE_CONFIG_DIR stays (it says where the CLI's own login lives).
KEEP = {"CLAUDE_CONFIG_DIR"}


def log(msg):
    line = "%s %s" % (time.strftime("%Y-%m-%d %H:%M:%S"), msg)
    print(line, flush=True)
    try:
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(line + "\n")
    except OSError:
        pass


def card_for(agent_id):
    with open(ROSTER, encoding="utf-8") as f:
        return next((a for a in json.load(f)["agents"] if a["id"] == agent_id), None)


def claude_binary(override=None):
    if override:
        return [sys.executable, override] if override.endswith(".py") else [override]
    found = shutil.which("claude")
    if not found:
        raise RuntimeError("claude CLI not found on PATH")
    # npm's claude.cmd is a cmd.exe shim around bin/claude.exe: call the exe, so cmd.exe never parses an argument.
    if found.lower().endswith(".cmd"):
        exe = os.path.join(os.path.dirname(found), "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe")
        if os.path.isfile(exe):
            return [exe]
    return [found]


def _command(binary, card, model, run_id):
    perms = card.get("permissions")
    if not perms or not os.path.isfile(os.path.join(REPO, perms)):
        raise RuntimeError("card %s has no permissions file" % card["id"])
    cmd = binary + ["-p", "--model", model, "--output-format", "stream-json", "--verbose",
                    "--settings", perms, "--setting-sources", "project", "--permission-prompts", "none",
                    "--session-id", run_id]
    if card.get("agent_type"):
        cmd += ["--agent", card["agent_type"]]
    if card.get("tools"):
        cmd += ["--tools", ",".join(card["tools"])]
    with open(os.path.join(REPO, perms), encoding="utf-8") as f:
        p = json.load(f).get("permissions") or {}
    if (any(x in a for a in cmd for x in FORBIDDEN) or p.get("defaultMode") in ("bypassPermissions", "acceptEdits")
            or p.get("disableBypassPermissionsMode") != "disable"):
        raise RuntimeError("refusing: the command or %s allows a permission bypass" % perms)
    return cmd


def _env(card, run_id, task_id):
    env = {k: v for k, v in os.environ.items()
           if k in KEEP or not (k.startswith("CLAUDE") or k.startswith("ANTHROPIC"))}
    env.update(AGENCY_HEADLESS="1", AGENCY_AGENT=card["id"], AGENCY_AGENT_TYPE=card.get("agent_type") or "",
               AGENCY_RUN_ID=run_id, AGENCY_TASK_ID=task_id, PYTHONIOENCODING="utf-8")
    return env


def _prompt(task, card):
    scope = ", ".join(w.rstrip("*") for w in card.get("write") or []) or "nowhere"
    parts = ["Task from the agency Director (task %s): %s" % (task["task_id"], task["title"])]
    if task.get("brief"):
        parts.append(task["brief"])
    parts.append("This run is headless: nobody can answer a question or approve a permission. Keep it small "
                 "(at most two page fetches). Do not write any file unless the task asks for one; if it does, write "
                 "only under %s. End with your report as your final message." % scope)
    return "\n\n".join(parts)


def _first_sentence(s):
    s = " ".join((s or "").replace("**", "").split())
    for i, ch in enumerate(s):
        if ch in ".!?" and i >= 8 and (i + 1 == len(s) or s[i + 1] == " "):
            return s[:i + 1]
    return s[:160]


def run_task(con, task, binary_override=None):
    card = card_for(task["agent"])
    run_id = str(uuid.uuid4())
    rdir = os.path.join(WORK, "runs", run_id)
    os.makedirs(rdir, exist_ok=True)
    for w in card.get("write") or []:
        os.makedirs(os.path.join(REPO, w.rstrip("*").rstrip("/")), exist_ok=True)
    model = task.get("model") or card["models"][0]
    cmd = _command(claude_binary(binary_override), card, model, run_id)
    db.add_run(con, run_id, run_id, card["id"], card.get("agent_type"), model, task["task_id"])
    db.set_task(con, task["task_id"], "running", run_id=run_id)
    ev = {"session_id": run_id, "agent_id": run_id, "agent_type": card.get("agent_type"), "cwd": REPO}
    db.insert_event(con, dict(ev, hook_event="runner", kind="runStart", status="Task: " + task["title"],
                              detail={"task_id": task["task_id"], "title": task["title"], "model": model,
                                      "command": [os.path.basename(cmd[0])] + cmd[1:]}))
    log("run %s: %s task %s on %s" % (run_id[:8], card["id"], task["task_id"], model))

    stream_path = os.path.join(rdir, "stream.jsonl")
    result, init, lines = None, None, []
    started = time.time()
    proc = subprocess.Popen(cmd, cwd=REPO, env=_env(card, run_id, task["task_id"]), stdin=subprocess.PIPE,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    con.execute("UPDATE runs SET pid = ? WHERE run_id = ?", (proc.pid, run_id))
    con.commit()
    err_chunks = []
    threading.Thread(target=lambda: err_chunks.append(proc.stderr.read()), daemon=True).start()
    proc.stdin.write(_prompt(task, card).encode("utf-8"))
    proc.stdin.close()

    def read():
        with open(stream_path, "wb") as out:
            for raw in proc.stdout:
                out.write(raw)
                out.flush()
                lines.append(raw)
    reader = threading.Thread(target=read, daemon=True)
    reader.start()
    reader.join(TIMEOUT_S)
    timed_out = reader.is_alive()
    if timed_out:
        proc.kill()
        reader.join(5)
    code = proc.wait(timeout=30)
    stderr = b"".join(c for c in err_chunks if c).decode("utf-8", "replace")

    for raw in lines:
        try:
            m = json.loads(raw.decode("utf-8", "replace"))
        except ValueError:
            continue
        if m.get("type") == "system" and m.get("subtype") == "init":
            init = m
        elif m.get("type") == "result":
            result = m
    text = (result or {}).get("result") or ""
    limit = usage.detect_limit_hit([raw.decode("utf-8", "replace") for raw in lines] + [stderr])
    denials = (result or {}).get("permission_denials") or []
    info = {"exit_code": code, "seconds": round(time.time() - started, 1),
            "api_key_source": (init or {}).get("apiKeySource"), "permission_mode": (init or {}).get("permissionMode"),
            "tools": (init or {}).get("tools"), "denials": denials, "stderr_tail": stderr[-600:]}
    with open(os.path.join(rdir, "run.json"), "w", encoding="utf-8") as f:
        json.dump(info, f, indent=2)
    report = None
    if text:
        report = os.path.join(rdir, "report.md")
        with open(report, "w", encoding="utf-8") as f:
            f.write("# %s\n\ntask %s · run %s · %s\n\n%s\n" % (task["title"], task["task_id"], run_id, model, text))
        report = os.path.relpath(report, REPO).replace("\\", "/")
    u = usage.record_run(con, run_id, card["id"], model, result)

    if limit:
        state, task_state = "paused-usage", "paused-usage"
        line = "Paused: usage limit hit" + (", resumes %s" % time.strftime("%H:%M", time.localtime(limit["resume_at"]))
                                            if limit.get("resume_at") else ", reset time unknown")
        db.set_task(con, task["task_id"], "paused-usage", resume_at=limit.get("resume_at"), note=line)
    elif timed_out:
        state, task_state, line = "failed", "failed", "Failed: timed out after %ds" % TIMEOUT_S
    elif code == 0 and result and not result.get("is_error"):
        state, task_state, line = "done", "done", "Done: " + _first_sentence(text)
    else:
        state, task_state = "failed", "failed"
        line = "Failed: " + _first_sentence(text or stderr.strip() or "exit %s, no result" % code)
    if task_state != "paused-usage":
        db.set_task(con, task["task_id"], task_state, note=line[:300])
    db.end_run(con, run_id, state, exit_code=code, result=text[:4000], usage=u, report_path=report)
    db.insert_event(con, dict(ev, hook_event="runner", kind="runEnd", status=line[:300],
                              detail=dict(info, task_id=task["task_id"], state=state, report=report, limit=limit)))
    log("run %s: %s (%s)" % (run_id[:8], state, line[:120]))
    return state


class Lock:
    """One runner at a time. An OS file lock: it is released when the process dies, so it never goes stale."""
    def __enter__(self):
        os.makedirs(WORK, exist_ok=True)
        self.f = open(LOCK, "a+")
        try:
            if os.name == "nt":
                import msvcrt
                self.f.seek(0)
                msvcrt.locking(self.f.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(self.f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            self.f.close()
            return None
        return self

    def __exit__(self, *exc):
        if getattr(self, "f", None) and not self.f.closed:
            self.f.close()


def _pick(con, include_tests):
    """orchestrator.pick_next: start ONE queued chain when no other is active, the approval cap and the usage gate allow.
    The usage figures are refreshed first. Never breaks the runner."""
    try:
        import orchestrator
        usage.scan(con, max_seconds=5)
        ch = orchestrator.pick_next(con, include_tests=include_tests)
        if ch:
            log("queue: started chain %s (%s)" % (ch["chain_id"], (ch["brief"] or "")[:60].split("\n")[0]))
        return ch
    except Exception as exc:
        log("queue error: %r" % exc)
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--drain", action="store_true")
    ap.add_argument("--tick", action="store_true")
    ap.add_argument("--claude", help="binary to run instead of claude (tests)")
    ap.add_argument("--scheduled", action="store_true",
                    help="the Windows scheduled check (every 30 min): skip if a runner is active, log one line, drain")
    args = ap.parse_args()
    with Lock() as held:
        if not held:
            if args.scheduled:
                log("scheduled check: a runner is already active, skipped")
                return 0
            print("another runner holds the lock", flush=True)
            return 3
        con = db.connect(timeout=10)
        due = db.requeue_due(con, include_tests=bool(args.claude))
        if due:
            log("re-queued after the usage reset: %s" % ", ".join(due))
        if args.scheduled or args.drain or args.tick:
            _pick(con, bool(args.claude))      # the reel-job queue: start the next due chain if the line is free
        if args.scheduled:
            skip = "" if args.claude else " AND COALESCE(source, '') != 'test'"   # test tasks never count on the real claude
            queued = con.execute("SELECT COUNT(*) FROM tasks WHERE state = 'queued'" + skip).fetchone()[0]
            skipped = con.execute("SELECT COUNT(*) FROM tasks WHERE state = 'queued'").fetchone()[0] - queued
            paused = con.execute("SELECT COUNT(*) FROM tasks WHERE state = 'paused-usage'").fetchone()[0]
            log("scheduled check: %d queued, %d paused%s" % (queued, paused, ", %d test task(s) skipped" % skipped if skipped else ""))
            if not queued:
                con.close()
                return 0
            args.drain = True
        n = 0
        while True:
            usage.scan(con, max_seconds=5)
            g = usage.gate(con)
            if g["state"] == "hold":
                until = g["until"]
                log("holding, tasks stay queued: %s; until %s (no retry; the 30-minute scheduled check or Resume now restarts it)"
                    % (g["reason"], "an unknown reset time" if until == float("inf") else time.ctime(until)))
                break
            task = db.claim_task(con, include_tests=bool(args.claude))
            if not task:
                break
            try:
                run_task(con, task, args.claude)
            except Exception as exc:  # a broken run must not leave the task 'running' forever
                log("run error on %s: %r" % (task["task_id"], exc))
                db.set_task(con, task["task_id"], "failed", note="runner error: %r" % exc)
            if task.get("chain_id"):     # a chain stage: let the orchestrator queue the next one (it never breaks the runner)
                try:
                    import orchestrator
                    orchestrator.on_task_done(con, db.task(con, task["task_id"]))
                except Exception as exc:
                    log("orchestrator error after %s: %r" % (task["task_id"], exc))
                _pick(con, bool(args.claude))  # a chain just finished, stopped or reached your approval: the line may be free
            n += 1
            if args.tick or not args.drain:
                break
        con.close()
        return 0


if __name__ == "__main__":
    sys.exit(main())
