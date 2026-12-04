#!/usr/bin/env python3
"""
eyetrace_test.py — tools/eyetrace.py's model on synthetic inputs (no browser).

  saccade limit   a 1000 px jump in 1/24 s without a reason is carried 600 × (1/24) / 0.15 px; with a reason it lands;
                  a jump the limit allows lands; inside 60 px the gaze drifts half-way
  jump threshold  a cut whose jump is just over 45 % of the diagonal is flagged, just under is not; --jump moves it;
                  the finding names both points and suggests a slot, a match cut and camera: 'continue'
  exemptions      a match or a morph cut, a whip or a 'continue' camera on scene B are never flagged; a push-in is
  unsettled       three peaks for 2 s is a run, for 1 s is not; two peaks never are
  trace           two synthetic scenes (a figure high left, then low right) flag the cut; the same as a match do not;
                  the gaze follows a new figure, the peaks of a map with three far blobs are three

Run: python3 tests/unit/eyetrace_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import eyetrace as E  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")


def near(a, b, tol, msg):
    check(abs(a - b) <= tol, f"{msg}: {a} vs {b}")


def figure(x, y, w=300, h=300, kind="figure", text=None):
    return {"kind": kind, "x": x - w / 2, "y": y - h / 2, "w": w, "h": h, "text": text}


def main():
    # ── the saccade limit
    dt = 1 / 24
    path = E.saccade_limit([0, dt], [(100, 100), (1100, 100)], [False, False])
    near(path[1][0] - 100, 600 * dt / 0.15, 1e-6, "an unreasoned 1000 px jump in 1/24 s is carried 166.7 px")
    path = E.saccade_limit([0, dt], [(100, 100), (1100, 100)], [False, True])
    check(path[1] == (1100, 100), f"something new where it lands: the eye jumps ({path[1]})")
    path = E.saccade_limit([0, 0.2], [(100, 100), (700, 100)], [False, False])
    check(path[1] == (700, 100), f"600 px in 0.2 s is within the limit ({path[1]})")
    path = E.saccade_limit([0, 0.1], [(100, 100), (140, 100)], [False, False])
    check(path[1] == (120, 100), f"inside 60 px the gaze drifts half-way ({path[1]})")
    path = E.saccade_limit([0, dt, 2 * dt, 3 * dt], [(0, 0)] + [(0, 1000)] * 3, [False] * 4)
    check(all(path[k + 1][1] > path[k][1] for k in range(3)) and path[3][1] <= 3 * 600 * dt / 0.15 + 1e-6,
          f"a held target is reached step by step, never faster than the limit ({[round(p[1]) for p in path]})")

    # ── the jump threshold
    lim = E.JUMP * E.DIAG
    a = (100.0, 100.0)
    over, under = (a[0], a[1] + lim + 2), (a[0], a[1] + lim - 2)
    f = E.cut_finding(1, 4.0, a, over)
    check(f is not None and f["scene"] == 2 and f["a"] == [100, 100] and f["b"] == [100, round(over[1])], f"a jump just over 45 % is flagged ({f})")
    check(E.cut_finding(1, 4.0, a, under) is None, "a jump just under 45 % is not")
    check(E.cut_finding(1, 4.0, a, under, jump=0.3) is not None, "--jump 0.3 flags it")
    check(f and any("slot: 'top'" in s for s in f["suggest"]) and any("type: 'match', from: 'figure', to: 'figure'" in s for s in f["suggest"])
          and any("camera: 'continue'" in s for s in f["suggest"]), f"the suggestions: {f and f['suggest']}")
    check(f and "t=4.00s" in f["text"] and "(100, 100)" in f["text"], f"the finding names the time and both points: {f and f['text']}")
    check(E.slot_toward(200, 900) == "left" and E.slot_toward(900, 900) == "right" and E.slot_toward(540, 400) == "top", "slot_toward")

    # ── exemptions: a match / morph cut, a camera that leads the eye
    for kind in ("match", "morph"):
        check(E.cut_finding(1, 4.0, a, over, kind=kind) is None, f"a {kind} cut is never flagged")
    for cam in ("continue", "whip", {"move": "whip", "dir": "left"}):
        check(E.cut_finding(1, 4.0, a, over, camera=cam) is None, f"camera {cam!r} on scene B leads the eye")
    check(E.cut_finding(1, 4.0, a, over, kind="wipe", camera="push-in") is not None, "a wipe with a push-in is still a jump")

    # ── unsettled
    ts = [k / 8 for k in range(40)]
    check(E.unsettled_runs(ts, [3] * 17 + [1] * 23) == [(0.0, 17 / 8)], f"three peaks for 2.1 s: {E.unsettled_runs(ts, [3] * 17 + [1] * 23)}")
    check(E.unsettled_runs(ts, [3] * 8 + [1] * 32) == [], "three peaks for 1 s is not a run")
    check(E.unsettled_runs(ts, [2] * 40) == [], "two peaks never are")

    # ── the map and the trace
    import numpy as np
    seen = {}
    marks = E.attend([figure(200, 400), figure(900, 1400), figure(200, 1400)], seen, 0.0, 0)
    pk = E.peaks(E.saliency(marks, None, None, image=False))
    check(len(pk) == 3, f"three far blobs are three peaks ({pk})")
    later = E.attend([figure(200, 400, text=None), figure(900, 1400), figure(200, 1400)], seen, 3.0, 0)
    check(all(k["novelty"] < m["novelty"] for k, m in zip(later, marks)), "novelty decays with age")
    gx, gy, _, _ = E.gaze_of(E.saliency(E.attend([figure(300, 600, 200, 200)], {}, 0, 0)))
    check(math.hypot(gx - 300, gy - 600) < 30, f"the gaze is on a lone figure ({gx:.0f}, {gy:.0f})")

    img = np.zeros((E.GH, E.GW))

    def frames(n_a=32, n_b=32):
        out = []
        for k in range(n_a):
            out.append({"t": k / 8, "scene": 0, "items": [figure(200, 380)], "img": img})
        for k in range(n_b):
            out.append({"t": 4 + k / 8, "scene": 1, "items": [figure(780, 1250), figure(780, 1450, 300, 70, "text", "then here")], "img": img})
        return out

    starts = [0.0, 4.0, 8.0]
    rows, found = E.trace(frames(), starts, [{"type": "wipe", "camera": None}] * 2)
    cuts = [f for f in found if f["kind"] == "cut"]
    check(len(cuts) == 1 and cuts[0]["scene"] == 2, f"the bad cut is flagged ({[f['text'] for f in found]})")
    check(math.hypot(rows[-1]["gaze"][0] - 780, rows[-1]["gaze"][1] - 1260) < 120, f"the gaze ends on scene 2's figure ({rows[-1]['gaze']})")
    _, found = E.trace(frames(), starts, [{"type": "wipe", "camera": None}, {"type": "match", "camera": None}])
    check(not found, f"the same cut as a match is not ({[f['text'] for f in found]})")
    check(E.sample_times([0.0, 4.0, 8.0], 8)[31:34] == [3.875, 3.9583, 4.0], f"sample times hold each scene's last frame ({E.sample_times([0.0, 4.0, 8.0], 8)[30:34]})")

    # ── the judge measure
    from tools import judge as J
    cfg = J.load_bar()["measures"]["eyetrace"]
    check(cfg["required"] is False and cfg["jump"] == 0.45 and not cfg["off"], f"judge.bar.json has eyetrace, not required ({cfg})")
    _, found = E.trace(frames(), starts, [{"type": "wipe", "camera": None}] * 2)
    m = J.m_eyetrace({"starts": starts, "findings": found, "cuts": 1, "unsettled": 0}, cfg)
    check(m["pass"] is False and m["value"] == 1 and m["where"][0]["scene"] == 2, f"judge: the bad cut fails the measure ({m['text']})")
    m = J.m_eyetrace({"starts": starts, "findings": [], "cuts": 0, "unsettled": 0}, cfg)
    check(m["pass"] is True, "judge: no findings pass")
    check(J.m_eyetrace(None, cfg)["pass"] is None, "judge: no report is n/a")

    if FAILS:
        print(f"eyetrace_test: {len(FAILS)} failure(s)")
        return 1
    print("eyetrace_test: ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
