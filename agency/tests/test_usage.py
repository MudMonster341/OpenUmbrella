"""Tests for agency/core/usage.py limit detection: the wordings this CLI really wrote, the older ccusage form, and
texts that must NOT pause a run (a report that merely talks about limits).

    python agency/tests/test_usage.py
"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "core"))
import usage  # noqa: E402

# 2026-11-21 00:30 local time (the machine runs at +04:00, Asia/Dubai)
NOW = time.mktime((2026, 11, 21, 0, 30, 0, 0, 0, -1))
L = lambda d, h, m, s=0: time.mktime((2026, 11, d, h, m, s, 0, 0, -1))  # noqa: E731  local day, hour, minute


def api_error(text):
    return json.dumps({"type": "assistant", "isApiErrorMessage": True, "error": "rate_limit",
                       "message": {"content": [{"type": "text", "text": text}]}})


CASES = [
    # (name, lines, expected resume_at or None for "no limit", expected kind)
    ("5-hour, hour only", [api_error("You've hit your 5-hour limit · resets 6pm (Asia/Dubai)")], L(21, 18, 0, 0), "5-hour"),
    ("session, hour:minute", [api_error("You've hit your session limit · resets 1:50pm (Asia/Dubai)")], L(21, 13, 50, 0), "session"),
    ("time already passed today -> tomorrow", [api_error("You've hit your 5-hour limit · resets 12:10am (Asia/Dubai)")], L(22, 0, 10, 0), "5-hour"),
    ("weekly with a date", [api_error("You've hit your weekly limit · resets Nov 21, 1pm (Asia/Dubai)")], L(21, 13, 0, 0), "weekly"),
    ("monthly spend + session reset", [api_error("You've hit your monthly spend limit · raise it at claude.ai/settings/usage · your session limit resets 9:10am (Asia/Dubai)")], L(21, 9, 10, 0), "monthly spend"),
    ("ccusage epoch form", [api_error("Claude AI usage limit reached|1795210000")], 1795210000.0, "usage"),
    ("error result only", [json.dumps({"type": "result", "is_error": True, "result": "You've hit your 5-hour limit · resets 6pm (Asia/Dubai)"})], L(21, 18, 0, 0), "5-hour"),
    ("stderr text", ["", "Error: You've hit your 5-hour limit · resets 6pm (Asia/Dubai)"], L(21, 18, 0, 0), "5-hour"),
    ("a REPORT about limits is not a limit hit", [json.dumps({"type": "assistant", "message": {"content": [{"type": "text", "text": "ccusage detects 'You've hit your 5-hour limit · resets 6pm'."}]}}),
                                                  json.dumps({"type": "result", "is_error": False, "result": "You've hit your 5-hour limit · resets 6pm is the wording."})], None, None),
    ("a plain 500 error is not a limit", [json.dumps({"type": "result", "is_error": True, "result": "API Error: 500 Internal server error"})], None, None),
]


def main():
    bad = 0
    for name, lines, want, kind in CASES:
        got = usage.detect_limit_hit(lines, now=NOW)
        if want is None:
            ok = got is None
        else:
            ok = got is not None and got["resume_at"] is not None and abs(got["resume_at"] - want) < 1 and got["kind"] == kind
        bad += not ok
        print("%s  %s  -> %s" % ("ok  " if ok else "FAIL", name,
                                 got and (got["kind"], got["resume_at"] and time.strftime("%d %H:%M", time.localtime(got["resume_at"])))))
    print("%d of %d cases right" % (len(CASES) - bad, len(CASES)))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
