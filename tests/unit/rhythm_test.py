#!/usr/bin/env python3
"""
rhythm_test.py — varied scene lengths from the scaffolds, and the judge's fix for even ones.

  director    every beat of director.js carries a `hold`; on the uniform grid the word budgets follow it: for 3…14 scenes the
              lengths they make (words ÷ 2.5 + the 1.6 s lead and tail) vary (cv ≥ 0.15) and never only grow or shrink;
              the video says about as much as before (the mean budget is the old one); a narrated plan keeps its own lengths
  _rhythm     tools/_rhythm.py's roles and holds are director.js's (node), its durations and word budgets vary the same way
  scaffolds   `reely concepts --scaffold` writes //@durations that vary and a word budget per scene; `reely series episode`
              a word budget per scene
  judge       even narrated lengths: rhythm findings that carry `pace: 'tight'` on at most a third of the scenes, never one
              that sets its own pace, never one that would fall under 2.5 s; the fix raises the grade; volcano's lengths
              (cv 0.06) climb to a passing taste; //@durations (no narration) gets advice only; _fixes writes the diffs

Run: python3 tests/unit/rhythm_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import _fixes as F  # noqa: E402
from tools import _rhythm as R  # noqa: E402
from tools import judge as J  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")


def mono(xs):
    steps = [b - a for a, b in zip(xs, xs[1:])]
    return len(xs) >= 4 and (all(x > 0.05 for x in steps) or all(x < -0.05 for x in steps))


def plan(n):
    args = [shutil.which("node"), str(ROOT / "director.js"), "Why do volcanoes make islands?", "--scenes", str(n), "--json"]
    out = subprocess.run(args, capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def main():
    cfg = J.load_bar()["measures"]["taste"]
    src = (ROOT / "director.js").read_text(encoding="utf-8")
    # ── the director's holds are _rhythm's ──
    holds = dict(re.findall(r"id: '([\w-]+)',\n\s+hold: ([\d.]+),", src))
    check(holds and {k: float(v) for k, v in holds.items()} == R.HOLD, f"director.js holds = tools/_rhythm.HOLD: {holds}")
    if shutil.which("node"):
        for n in range(1, 15):
            beats = plan(n)
            ids = [b["id"] for b in beats]
            check(ids == R.roles(n), f"_rhythm.roles({n}) is director.js arc({n}): {ids} vs {R.roles(n)}")
            if n >= 3:
                lens = [b["words"] / 2.5 + 1.6 for b in beats]
                check(R.cv(lens) >= 0.15 and not mono(lens), f"{n} scenes: the director's budgets make varied lengths (cv {R.cv(lens):.3f}, {[b['words'] for b in beats]})")
        ten = plan(10)
        mean = sum(b["words"] for b in ten) / 10
        check(13 <= mean <= 17, f"ten scenes say about as much as before (mean budget {mean:.1f} words)")
    else:
        print("! node is not installed: the director's side is not checked")
    # ── _rhythm alone ──
    for n in range(3, 15):
        d, w = R.durations(n), R.words(n)
        check(R.cv(d) >= 0.15 and not mono(d) and min(d) >= 2.5 and abs(sum(d) / n - 4) < 0.35, f"_rhythm.durations({n}) vary: {d}")
        check(R.cv(w) >= 0.15 and not mono(w), f"_rhythm.words({n}) vary: {w}")
    # ── the scaffolds ──
    from tools import concepts as C
    from tools import series as S
    cat = C.catalog()
    for c in C.concepts("Why do volcanoes make islands?", 3, 0, None, None, cat):
        text = C.scaffold("Why do volcanoes make islands?", c)
        durs = [float(x) for x in re.search(r"//@durations (.*)", text).group(1).split(",")]
        check(len(durs) == c["scenes"] and R.cv(durs) >= 0.15 and not mono(durs), f"concepts --scaffold: //@durations vary ({c['angle']}): {durs}")
        budgets = [int(x) for x in re.findall(r"say ≈ (\d+) words", text)]
        check(len(budgets) == c["scenes"] and R.cv(budgets) >= 0.15, f"concepts --scaffold: a word budget per scene: {budgets}")
        # the budgets fill the concept's length in the neural voice (a scaffold said ~150 words: 65 s with Kokoro)
        talk = sum(budgets) / R.WPM["kokoro"] * 60 + c["scenes"] * R.LEAD_TAIL
        check(abs(talk - c["seconds"]) <= 0.08 * c["seconds"], f"concepts --scaffold: {sum(budgets)} words fill {talk:.1f} s of a {c['seconds']:g} s concept")
        loop = C.scaffold("Why do volcanoes make islands?", c, loop=True)
        check("//@durations" in loop, "a loop scaffold keeps //@durations")
    b = S.new_bible("demo", "Demo Show", "flat", "citrus", None, None, None, None, None, None, 8)
    ep = S.scaffold_episode(b, "Why does bread rise?", 1, "demo-01")
    budgets = [int(x) for x in re.findall(r"say ≈ (\d+) words", ep)]
    check(budgets and R.cv(budgets) >= 0.15, f"series episode: a word budget per scene that varies: {budgets}")
    check(sum(budgets) >= 150, f"series episode: the budgets fill a Short in the neural voice ({sum(budgets)} words)")
    # ── the judge: even lengths get a short beat ──
    volcano = [8.54, 8.59, 8.73, 7.93, 7.89, 8.89, 8.03, 7.34, 8.12, 8.69]
    before, cv0, _ = J.rhythm_score(volcano, cfg)
    s, _, found = J.rhythm_part(volcano, cfg, None, narrated=True)
    fixes = [f for f in found if (f.get("fix") or {}).get("type") == "pace"]
    check(s == before and 1 <= len(fixes) <= 3, f"volcano: one to three scenes to tighten: {fixes}")
    chosen = [f["scene"] - 1 for f in fixes]
    after = [d - J.TIGHT_SAVES if i in chosen else d for i, d in enumerate(volcano)]
    got = J.rhythm_score(after, cfg)[0]
    check(got > before + 0.3, f"volcano: the rhythm climbs with the short beats ({before:.2f} → {got:.2f}, cv {cv0:.2f} → {R.cv(after):.2f})")
    check((got + 1) / 2 >= cfg["pass"], f"volcano: taste (rhythm with varied moves) then passes: {(got + 1) / 2:.2f}")
    check(all("pace: 'tight'" in f["advice"] and f"scene {f['scene']}" in f["advice"] for f in fixes), f"the advice names the scene and the key: {fixes}")
    # a scene that sets its own pace is never picked; nothing under the floor
    paced = [i in chosen for i in range(10)]
    _, _, again = J.rhythm_part(volcano, cfg, paced, narrated=True)
    check(not any(f.get("scene", 0) - 1 in chosen for f in again if f.get("fix")), f"a scene with its own pace is left alone: {again}")
    short = [3.0, 3.1, 3.0, 3.2, 3.1]
    _, _, f2 = J.rhythm_part(short, cfg, None, narrated=True)
    check(not any(f.get("fix") for f in f2) and f2, f"no tightened scene under {J.TIGHT_FLOOR} s: {f2}")
    # no narration (//@durations): advice only; varied lengths: nothing
    _, _, f3 = J.rhythm_part(volcano, cfg, None, narrated=False)
    check(f3 and not any(f.get("fix") for f in f3), "//@durations: advice, no pace fix")
    check(J.rhythm_part([5.2, 7.6, 5.1, 7.3, 7.7, 8.1, 6.8, 6.7, 7.6, 5.7, 5.2], cfg, None, True)[2] == [], "varied lengths: no finding")
    # a slope that only grows: the fix breaks it
    grow = [5.0, 5.4, 5.8, 6.2, 6.6, 7.0]
    s, _, f4 = J.rhythm_part(grow, cfg, None, narrated=True)
    ch = [f["scene"] - 1 for f in f4 if f.get("fix")]
    after = [d - J.TIGHT_SAVES if i in ch else d for i, d in enumerate(grow)]
    check(ch and not mono(after) and J.rhythm_score(after, cfg)[0] > s, f"a growing slope is broken by a short beat: {ch} {after}")
    # ── m_taste carries it; _fixes writes it ──
    starts = [0.0]
    for d in volcano:
        starts.append(round(starts[-1] + d, 3))
    shots = [{"camera": m, "shot": False, "paced": False} for m in ("push-in", "drift", "orbit", "push-in", "rise", "drift", "whip", "settle", "orbit", "push-in")]
    m = J.m_taste(starts, shots, "origami", cfg, narrated=True)
    check(m["pass"] is False and any(w.get("scene") in [c + 1 for c in chosen] for w in m["where"]), f"taste fails on even lengths and places the scenes: {m['text']} {m['where']}")
    says = [f"Scene number {i + 1} says this." for i in range(10)]
    body = ",\n".join(f"      {{ bg: 'day', title: 'T{i + 1}', say: '{s}', block: {{ type: 'figure', object: 'sun' }} }}" for i, s in enumerate(says))
    text = f"//@title X\n//@bg #000000\n//@ui #ffffff\n//@style origami\n//@fonts default\n(function () {{\n  Reel.video({{\n    scenes: [\n{body},\n    ],\n  }});\n}})();\n"
    fx = F.suggest(m, {"src": text, "name": "x.scene.js", "says": says, "style": "origami", "starts": starts, "scene": "videos/x.scene.js"})
    for c in chosen:
        check(fx["diff"] and f"pace: 'tight', say: '{says[c]}'" in fx["diff"], f"_fixes: pace: 'tight' on scene {c + 1} in the diff: {fx}")
    from tools import perfect as P
    plan_ = P.plan({"measures": [m]})
    check([p["fix"] for p in plan_] == [{"type": "pace", "scene": c + 1} for c in chosen] and all(P.cause(p) for p in plan_), f"reely perfect applies them: {plan_}")
    print("rhythm_test: " + ("all passed" if not FAILS else f"{len(FAILS)} failure(s)"))
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
