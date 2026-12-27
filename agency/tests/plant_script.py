"""A planted one-off script in tools/scriptcheck's JSON format, for the fake claude and the orchestrator tests.

    script(valid=True)   passes `python tools/scriptcheck/scriptcheck.py <file>` (checked 2026-11-22)
    script(valid=False)  the same with the claim word missing from line 1, so scriptcheck fails it (V5)

It is a made-up toaster film, not a story of ours: nothing here belongs in tools/publish/story_markers.txt.
"""
import copy
import json
import sys


def _line(i, say, job, picture, scene, caption, screen):
    return {"id": "L%02d" % i, "say": say, "job": job, "picture": picture, "reuse": "new insert", "scene": scene,
            "caption": caption, "screen": screen, "meter": None}


def script(valid=True):
    d = {
        "title": "planted one-off (test only)", "schema": 2,
        "style_doc": "market_research_and_intelligence/styles/blocks.md",
        "pace_wps": 3.0, "pace_source": "planted: 40 words in 13 s", "target_s": [8, 60],
        "limits": {"spoken_words_per_line": 14, "screen_words": 7, "max_pause_s": 0.5, "first_word_s": 0.5, "claim_s": [1.2, 1.6]},
        "names": [],
        "hook": {"first_word_s": 0.1, "claim_word": "burns", "frame0": "a toaster on a counter, already smoking",
                 "frame0_moving": True, "recognisable": "a kitchen toaster", "biggest_share": 0.5,
                 "event": "the toaster burns the bread and smoke fills the frame", "event_s": 1.5,
                 "mute": "the word BURNS over the smoking toaster", "about_viewer": "yes",
                 "device": "object misbehaves",
                 "elements": {"who": "the old toaster", "act": "burns", "end": "everything", "contrast": "cold bread / black coal"}},
        "jobs_order": ["hook", "setup", "E1", "dilemma", "end card"],
        "no_repeat": [], "events": [],
        "pace_budget": {"hook": 20},
        "characters": {"narrator": {"role": "narrator", "introduced": "L01"}},
        "cast": {"narrator": {"height_vs_lead": 1.0, "age": "adult", "look": "plain apron"}},
        "goal": {"line": "L02", "what": "save breakfast"},
        "loops": [{"q": "why does it burn?", "open": "L01", "close": "L04"},
                  {"q": "fix it or keep it?", "open": "L02", "close": None}],
        "ending": {"answers": [{"word": "FIX", "line": "L05", "says": "fix it", "cost": "a week without toast"},
                               {"word": "KEEP", "line": "L06", "says": "keep it", "cost": "smoke every morning"}],
                   "shape": "fix or keep"},
        "delivery": None,
        "lines": [
            _line(1, "The old toaster burns everything.", "hook", "A toaster smokes on a bare counter.", "close", ["BURNS"], ["BURNS"]),
            _line(2, "Cold bread goes in. Black coal comes out.", "hook", "Two slices drop, two black squares pop up.", "insert", ["COAL"], ["COAL"]),
            _line(3, "I tried the dial. Then a spoon.", "setup", "A hand turns the dial, then pokes inside.", "insert", ["DIAL"], ["DIAL"]),
            _line(4, "The heating wire glows far too hot, and it never switches off.", "E1", "The wire glows orange in the dark slot.", "close", ["HOT"], ["HOT"]),
            _line(5, "I could fix it myself, and live on cereal for a week.", "dilemma", "A screwdriver beside an open cereal box.", "insert", ["FIX"], ["FIX"]),
            _line(6, "Or keep it, and open the window every single morning.", "dilemma", "A window open over smoke.", "insert", ["KEEP"], ["KEEP"]),
            _line(7, "Fix or keep?", "end card", "The two words over a split frame.", "close", ["FIX", "KEEP"], ["FIX", "or", "KEEP"]),
        ],
    }
    if not valid:
        d["lines"][0]["say"] = "The old toaster cooks everything."
    return copy.deepcopy(d)


if __name__ == "__main__":
    json.dump(script("--bad" not in sys.argv), sys.stdout, indent=1)
