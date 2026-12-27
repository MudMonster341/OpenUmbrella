"""Tests for the usage gate (agency/core/usage.py: gate, window, learned_level) on a throwaway database.

    python agency/tests/test_gate.py
"""
import os
import sys
import tempfile
import time

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "core"))
import db  # noqa: E402
import usage  # noqa: E402

NOW = 1795280000.0                      # a fixed "now"; windows are floored to the hour
HOUR = 3600


def fresh():
    path = os.path.join(tempfile.mkdtemp(), "gate.db")
    con = db.connect(path)
    usage.ensure(con)
    return con


def turn(con, ts, model="claude-opus-5-5", out=0, cr=0, cw=0, key=None):
    usage._upsert_turn(con, {"k": key or "m%f" % ts, "ts": ts, "sid": "s", "proj": "p", "model": model, "i": 0, "o": out,
                             "cr": cr, "cc": cw, "tot": out + cr + cw, "side": 0, "aid": None})
    con.commit()


def hit(con, ts, reset_at, kind="5-hour"):
    con.execute("INSERT INTO limit_hits (ts, text, kind, reset_at, source) VALUES (?,?,?,?,?)",
                (ts, "You've hit your %s limit" % kind, kind, reset_at, "test"))
    con.commit()


def history(con):
    """Three past windows that hit a 5-hour limit at 10, 20 and 30 units (opus: 5 x output x 5 = 25 units per 1M out)."""
    for i, u in enumerate((10, 20, 30)):
        start = NOW - (3 + i) * 86400
        turn(con, start, out=int(u / 25 * 1e6))
        hit(con, start + HOUR, start + 5 * HOUR)


def case(name, fn, want):
    con = fresh()
    g = fn(con)
    ok = g["state"] == want[0] and (want[1] is None or (g["until"] is not None and abs(g["until"] - want[1]) < 1))
    print("%s  %-62s -> %s %s" % ("ok  " if ok else "FAIL", name, g["state"], g["reason"][:60]))
    return ok


def main():
    w_start = NOW - NOW % HOUR - HOUR             # this window started an hour ago, on the hour
    results = [
        case("no data at all", lambda c: usage.gate(c, NOW), ("ok", None)),
        case("learned level = median of past hits (10, 20, 30 -> 20)",
             lambda c: (history(c), dict(usage.gate(c, NOW), state="ok" if usage.learned_level(c, NOW)[0] == 20 else "bad"))[1], ("ok", None)),
        case("quiet window under the level", lambda c: (history(c), turn(c, w_start + 60, out=int(5 / 25 * 1e6)), usage.gate(c, NOW))[2], ("ok", None)),
        case("window at 70% -> warn", lambda c: (history(c), turn(c, w_start + 60, out=int(14 / 25 * 1e6)), usage.gate(c, NOW))[2], ("warn", None)),
        case("window at 85% -> hold until the predicted reset", lambda c: (history(c), turn(c, w_start + 60, out=int(17 / 25 * 1e6)), usage.gate(c, NOW))[2],
             ("hold", w_start + 5 * HOUR)),
        case("cache reads count a tenth (85% of output-equivalent as cache -> ok)",
             lambda c: (history(c), turn(c, w_start + 60, cr=int(17 / 5 * 1e6) * 1), usage.gate(c, NOW))[2], ("ok", None)),
        case("an interactive session hit a limit, reset ahead -> hold until it",
             lambda c: (hit(c, NOW - 600, NOW + 2 * HOUR), usage.gate(c, NOW))[1], ("hold", NOW + 2 * HOUR)),
        case("that reset has passed -> ok", lambda c: (hit(c, NOW - 4 * HOUR, NOW - 60), usage.gate(c, NOW))[1], ("ok", None)),
        case("a paused task -> hold until its resume_at",
             lambda c: (db.add_task(c, "scout", "x"), c.execute("UPDATE tasks SET state='paused-usage', resume_at=?", (NOW + 900,)),
                        c.commit(), usage.gate(c, NOW))[3], ("hold", NOW + 900)),
        case("AGENCY_USAGE_LEVEL overrides the learned level",
             lambda c: (os.environ.__setitem__("AGENCY_USAGE_LEVEL", "1"), turn(c, w_start + 60, out=int(1 / 25 * 1e6)),
                        usage.gate(c, NOW), os.environ.pop("AGENCY_USAGE_LEVEL"))[2], ("hold", w_start + 5 * HOUR)),
    ]
    print("%d of %d cases right" % (sum(results), len(results)))
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
