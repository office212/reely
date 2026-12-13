#!/usr/bin/env python3
"""
judge.py — `reely judge`: the video measured, and scored against the bar.

    reely judge videos/x.scene.js                 render the proxy when it is missing or stale, measure, score → out/<name>/judge.latest.json
    reely judge videos/x.scene.js --proxy f.mp4   judge this file (a proxy, or a full record) instead
    reely judge videos/x.scene.js --bar my.json   another bar (default: judge.bar.json beside reely.py)
    reely judge videos/x.scene.js --no-render     fail instead of rendering a missing proxy
    reely judge videos/x.scene.js --aspect 16:9   the same file in another frame (its own build: out/<name>-16x9/)
    reely judge videos/x.scene.js --no-analytics  the bar's weights as written, whatever videos/.analytics.json says

The bar (judge.bar.json, documented inside) holds one entry per measure: its thresholds, whether it is required, and
its weight in the score. Every measure has a value, a threshold, a verdict and where it happens (scene and time):

  hook      the first 1.5 s: frame 0 is a picture, the picture changes (no still run of frames), a title is on screen,
            the first word is said
  motion    motion per second: a dead stretch is a run of 1 s windows in which nothing directed moves (on the proxy's
            frames; where the texture moves, on the page with the texture held still, so a boil is not motion)
  deadAir   silence in the voice (the narration manifest's words) longer than the bar allows outside a cut
  cost      `reely check`'s encoding-cost estimate (tools/_cost.py) against //@deliver: no boil, no expensive stretch, fits
  loop      //@loop on: `reely loopqa`'s seam (tools/loopqa.py)
  loudness  the mix's loudness arc on the file (EBU R128): integrated at the target, a short-term range (no wall), no hole
  layout    `reely check`'s layout QA (sheet.py): its error count and broken frames
  tension   a video with a tension curve: the designed curve against the measured one (tools/tension.py's measures)
  sync      blocks whose `at` names a word and that arrive after it (`land:` lands them on it)
  eyetrace  where the eye is across every cut (tools/eyetrace.py's saliency model): a cut that makes the gaze jump more
            than `jump` of the frame diagonal (not a match / morph, no camera lead), a scene whose attention never settles
  rewind    the video's named rewind moment is marked (a peak in the picture, a swing in the sound, a declared stop)
  taste     graded: the cut rhythm (the scene lengths vary, not only growing or shrinking), the shot sizes of a realistic
            video (not one camera.size three times in a row), the rigs (a realistic shot's set · light · look, a 2D
            scene's camera move — not three times in a row)
  realism   a realistic video's people: a full-size frame of EVERY scene with a person, graded (tools/realism.py) and
            reported per scene

Every measure that fails carries a fix (tools/_fixes.py): one instruction line and, where the scene file can say it, the
edit as a unified diff (printed under the measure, and in judge.latest.json as `fix: {text, diff}`). Beside the score,
`retention` is a predicted-retention curve (tools/retention.py: a heuristic from the hook, the motion, the silences,
the cuts and the tension — not viewer data) → judge.latest.json and out/<name>/retention.latest.png.

It reuses what the other tools measure: the frames and the loudness of the file (qa.py), the layout QA and the cost
estimate (sheet.py → layout.latest.json — reused while the build is the same), the loop seam (loopqa.measure) and the
tension curve's spread / smooth / disagreements (tools/tension.py) and the gaze model (tools/eyetrace.measure). The proxy is record.py --proxy (540×960).

With videos/.analytics.json (`reely analytics import`) the bar's weights are moved by what kept viewers watching: each
measure's weight × clamp(1 + 0.5 · r · n / (n + 5), 0.5, 1.5), r its credit's correlation with the retention over the n ≥ 3
judged videos (tools/analytics.py) — only the weights; the report's `analytics` says what moved. A wide or square
proxy (//@aspect) is measured at half size; its eyetrace and realism measures, calibrated on the 9:16 frame, are left out.

Exit codes: 0 the video clears the bar · 1 it does not · 2 cannot run (no such file, the video does not build, no proxy).
"""
import argparse
import difflib
import hashlib
import json
import math
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "score a video against the bar (judge.bar.json): hook, motion, dead air, cost, loop seam, loudness arc, layout, tension, the voice at the peak, sync, eyetrace, taste, realism; a fix for every failure, a predicted-retention curve → out/<name>/judge.latest.json"

FPS = 24
BAR = ROOT / "judge.bar.json"
BAR_FORMAT = "reely-bar/1"
MEASURES = ("hook", "motion", "deadAir", "cost", "loop", "loudness", "layout", "tension", "voice", "sync", "eyetrace", "rewind", "taste", "fill", "realism")
LABEL = {"hook": "hook", "motion": "motion", "deadAir": "dead air", "cost": "cost", "loop": "loop seam", "loudness": "loudness",
         "layout": "layout", "tension": "tension", "voice": "voice at the peak", "sync": "sync", "eyetrace": "eyetrace", "rewind": "rewind",
         "taste": "taste", "fill": "frame fill", "realism": "realism"}
SAMPLE_STEP = 3  # where the texture moves, the page measures every third frame pair (odd: both phases of anything on twos)
EDGE = 0.6  # seconds at both ends where the loudness may be anything (the fade-in of the bounce, the closing fade)
BLACK, FLAT_SPREAD, FLAT_RANGE, BLOWN = 6, 3, 12, 245  # qa.py's frame thresholds (on 0…255 luma)


class JudgeError(Exception):
    """The video cannot be judged (exit code 2): the message says what to do."""


# ── the bar ────────────────────────────────────────────────────────────────
def load_bar(path=None):
    """The bar file → {"score", "measures": {id: {required, weight, …}}, "path"}. A malformed bar raises JudgeError, one line per problem."""
    path = Path(path) if path else BAR
    try:
        bar = json.loads(path.read_text(encoding="utf-8"))
    except OSError:
        raise JudgeError(f"--bar: no such file {path}")
    except ValueError as e:
        raise JudgeError(f"--bar: {path.name} is not JSON ({e})")
    problems = []
    if bar.get("format") != BAR_FORMAT:
        problems.append(f"{path.name}: format must be {BAR_FORMAT!r} (got {bar.get('format')!r})")
    score = bar.get("score")
    if isinstance(score, bool) or not isinstance(score, (int, float)) or not 0 <= score <= 100:
        problems.append(f"{path.name}: score must be a number 0…100 — the weighted share of passing measures a video needs (got {score!r})")
    ms = bar.get("measures")
    if not isinstance(ms, dict) or not ms:
        problems.append(f"{path.name}: measures must be an object of {', '.join(MEASURES)}")
        ms = {}
    for key, cfg in ms.items():
        if key not in MEASURES:
            near = difflib.get_close_matches(key, MEASURES, 1)
            problems.append(f"{path.name}: unknown measure {key!r}" + (f" — did you mean {near[0]!r}?" if near else f" (have: {', '.join(MEASURES)})"))
            continue
        if not isinstance(cfg, dict):
            problems.append(f"{path.name}: measures.{key} must be an object")
            continue
        for k, v in cfg.items():
            if k == "about":
                continue
            if k == "required" and not isinstance(v, bool):
                problems.append(f"{path.name}: measures.{key}.required must be true or false (got {v!r})")
            elif k != "required" and (isinstance(v, bool) or not isinstance(v, (int, float)) or v < 0 or not math.isfinite(v)):
                problems.append(f"{path.name}: measures.{key}.{k} must be a number, 0 or more (got {v!r})")
    if problems:
        raise JudgeError("\n".join(problems))
    out = {"score": float(score), "path": str(path), "measures": {}}
    for key in MEASURES:
        cfg = dict(DEFAULTS[key])
        cfg.update({k: v for k, v in (ms.get(key) or {}).items() if k != "about"})
        cfg["off"] = key not in ms  # a bar that leaves a measure out does not judge it
        out["measures"][key] = cfg
    return out


DEFAULTS = {
    "hook": {"required": True, "weight": 15, "seconds": 1.5, "meanDiff": 0.5, "stillDiff": 0.15, "stillFrames": 6, "firstWord": 1.5},
    "motion": {"required": True, "weight": 15, "window": 1.0, "floor": 0.15, "seconds": 2.0, "ignoreEnd": 1.0, "calm": 0.15},
    "deadAir": {"required": True, "weight": 15, "seconds": 1.0, "endHold": 1.5},
    "cost": {"required": True, "weight": 10},
    "loop": {"required": True, "weight": 10},
    "loudness": {"required": False, "weight": 10, "tolerance": 1.0, "rangeLU": 4.0, "settle": 3.0, "holeLU": 20.0, "holeSeconds": 1.5},
    "layout": {"required": True, "weight": 15, "errors": 0},
    "tension": {"required": False, "weight": 15, "r": 0.6, "step": 0.5, "zero": 0.0, "full": 0.8, "arc": 0},
    "voice": {"required": False, "weight": 5, "margin": 8.0, "peak": 0.75},
    "sync": {"required": True, "weight": 5, "late": 0.35},
    "eyetrace": {"required": False, "weight": 5, "jump": 0.45, "fps": 6, "flags": 0},
    "rewind": {"required": False, "weight": 5, "before": 0.3, "after": 0.8, "picture": 3.0, "sound": 8.0},
    "taste": {"required": False, "weight": 5, "pass": 0.75, "cvLow": 0.03, "cv": 0.15, "run": 3, "cost": 0.25, "monotone": 0.5},
    "fill": {"required": False, "weight": 5, "pass": 0.8, "zero": 0.5, "full": 0.9},
    "realism": {"required": True, "weight": 10, "grade": 95, "frames": 0, "closeEye": 18, "midEye": 4},
}


# ── small helpers (pure) ───────────────────────────────────────────────────
def scene_of(t, starts):
    """1-based scene of global time t; `starts` are the scenes' start times plus the end."""
    return max(1, max(k for k in range(len(starts) - 1) if t + 1e-9 >= starts[k]) + 1) if len(starts) > 1 else 1


def place(t, starts, to=None, what=None):
    """Where something happens: {scene, t (global), local, [to], [what]}."""
    s = scene_of(t, starts)
    out = {"scene": s, "t": round(t, 3), "local": round(t - starts[s - 1], 3)}
    if to is not None:
        out["to"] = round(to, 3)
    if what:
        out["what"] = what
    return out


def at_text(w):
    """'scene 2 · 3.80–7.00 s (0.80 s into the scene)' for a place."""
    span = f"{w['t']:.2f}–{w['to']:.2f} s" if "to" in w else f"t={w['t']:.2f} s"
    return f"scene {w['scene']} · {span} ({w['local']:.2f} s into the scene)"


def samples(n, values):
    """{frame k: diff to frame k − 1} → (val, has): float arrays of n frames, `has` 1 where a frame was measured."""
    import numpy as np
    val, has = np.zeros(n), np.zeros(n)
    for k, v in values.items():
        if 0 < k < n and v is not None:
            val[k], has[k] = float(v), 1.0
    return val, has


def window_means(val, has, w):
    """Mean of the measured diffs over the frames k … k + w − 1, for every k with a whole window (nan: nothing measured in it)."""
    import numpy as np
    n = len(val)
    if n < w or w < 1:
        return np.array([])
    cs, ch = np.concatenate([[0.0], np.cumsum(val * has)]), np.concatenate([[0.0], np.cumsum(has)])
    tot, cnt = cs[w:] - cs[:-w], ch[w:] - ch[:-w]
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(cnt > 0, tot / np.maximum(cnt, 1), np.nan)


def runs_of(flags):
    """[(a, b)] half-open index spans where flags is true."""
    out, a = [], None
    for k, f in enumerate(list(flags) + [False]):
        if f and a is None:
            a = k
        elif not f and a is not None:
            out.append((a, k))
            a = None
    return out


def result(key, cfg, value, threshold, ok, text, where=(), advice=None, findings=None, unit="", credit=None):
    """
    One measure's verdict, as judge.latest.json stores it. ok None: the measure does not apply to this video. `credit`
    (0…1) is the share of its weight it earns in the score: 1 when it passes and 0 when it fails, unless the measure is
    graded (tension: the credit rises with the correlation).
    """
    if credit is None and ok is not None:
        credit = 1.0 if ok else 0.0
    return {"id": key, "name": LABEL[key], "value": value, "unit": unit, "threshold": threshold, "pass": ok, "required": bool(cfg.get("required")),
            "weight": cfg.get("weight", 0), "credit": None if credit is None else round(float(credit), 4), "text": text, "where": list(where),
            "advice": advice, "findings": findings or []}


def skipped(key, cfg, why):
    return result(key, cfg, None, None, None, why)


# ── the measures (pure: tests/unit/judge_test.py) ──────────────────────────
def declared_seconds(a, b, holds):
    """How much of [a, b) (seconds) the declared holds cover: the `time` freezes (modules/timewarp.js, Reel.timewarp.holds())."""
    return sum(max(0.0, min(b, y) - max(a, x)) for x, y in holds or ())


def calm_spans(times, designed, calm):
    """The spans where the designed tension curve is at or under `calm` (a stillness the curve asks for) → [[from, to]] seconds."""
    if not designed or not calm or len(times) < 2:
        return []
    step = times[1] - times[0]
    return [[times[a], times[b - 1] + step] for a, b in runs_of([d <= calm + 1e-9 for d in designed]) if (b - a) * step >= 1.0 - 1e-9]


def m_motion(val, has, fps, starts, cfg, holds=(), calm=()):
    """
    Dead stretches: runs of `window`-second windows whose mean directed diff is under `floor`, lasting `seconds` or more.
    A frame inside a declared hold (`holds`: [[from, to]] seconds, a `time` freeze; `calm`: where the tension curve sits at
    or under the bar's `calm`) is still on purpose: it is never part of a dead stretch.
    """
    holds = list(holds or ()) + list(calm or ())
    import numpy as np
    n = len(val)
    w = max(1, round(cfg["window"] * fps))
    means = window_means(val, has, w)
    last = n - round(cfg["ignoreEnd"] * fps)  # a window must end before the held ending to be judged
    still = np.zeros(n, dtype=bool)
    for k, m in enumerate(means):
        if k + w <= last and m == m and m < cfg["floor"]:
            still[k:k + w] = True
    declared = 0
    for x, y in holds or ():
        a, b = max(0, int(np.floor(x * fps + 1e-6))), min(n, int(np.ceil(y * fps - 1e-6)) + 1)  # +1: a frame's diff is against the one before
        declared += int(np.sum(still[a:b]))
        still[a:b] = False
    spans = []
    for a, b in runs_of(still):  # a window that straddles the stretch's edge is still by its mean: trim the frames that move themselves
        while a < b and has[a] and val[a] >= cfg["floor"]:
            a += 1
        while b > a and has[b - 1] and val[b - 1] >= cfg["floor"]:
            b -= 1
        if b > a:
            spans.append((a / fps, b / fps))
    dead = [(a, b) for a, b in spans if b - a >= cfg["seconds"] - 1e-9]
    longest = max((b - a for a, b in spans), default=0.0)
    mean = float(np.sum(val * has) / max(1.0, float(np.sum(has))))
    where = [place(a, starts, b, f"nothing directed moves for {b - a:.1f} s") for a, b in dead]
    ok = not dead
    text = (f"longest still stretch {longest:.1f} s (a dead stretch lasts {cfg['seconds']:g} s or more with every {cfg['window']:g} s window under "
            f"{cfg['floor']:g}) · mean motion {mean:.2f} a frame" + (f" · {declared / fps:.1f} s held on purpose (a `time` freeze or a calm in the tension curve)" if declared else ""))
    advice = None if ok else ("give the still stretch a directed move: a camera move ('push-in', 'drift'), a block or an item that enters on a word, "
                              "a pulse on the beat, `life: 'auto'` (the settled scene re-frames on its phrases) — or cut the scene shorter")
    return result("motion", cfg, round(longest, 2), cfg["seconds"], ok, text, where, advice, unit="s")


def voice_gaps(scenes, cfg):
    """
    Silences in the voice longer than the bar allows, outside a cut. `scenes`: [{start, end, cut (seconds of the cut into
    the scene), words: [[w, t0, t1], …] global}] → [{kind: 'lead' | 'gap' | 'tail', scene (1-based), from, to, seconds}].
    """
    out, limit = [], cfg["seconds"]
    for i, sc in enumerate(scenes):
        ws = sc.get("words") or []
        if not ws:
            continue
        lead_from = sc["start"] + (sc.get("cut") or 0.0)
        if ws[0][1] - lead_from > limit + 1e-9:
            out.append({"kind": "lead", "scene": i + 1, "from": lead_from, "to": ws[0][1], "seconds": ws[0][1] - lead_from})
        for a, b in zip(ws, ws[1:]):
            if b[1] - a[2] > limit + 1e-9:
                out.append({"kind": "gap", "scene": i + 1, "from": a[2], "to": b[1], "seconds": b[1] - a[2], "after": a[0]})
        last = i == len(scenes) - 1
        allow = max(limit, cfg.get("endHold", limit)) if last else limit
        if sc["end"] - ws[-1][2] > allow + 1e-9:
            out.append({"kind": "tail", "scene": i + 1, "from": ws[-1][2], "to": sc["end"], "seconds": sc["end"] - ws[-1][2]})
    return [dict(g, **{k: round(g[k], 3) for k in ("from", "to", "seconds")}) for g in out]


def m_dead_air(scenes, starts, cfg, holds=()):
    """
    Dead air: the voice is silent longer than `seconds` outside a cut (see voice_gaps). The part of a silence that a declared
    hold covers (`holds`: a `time` freeze) is a pause on purpose: only the rest of it counts.
    """
    if not any(sc.get("words") for sc in scenes):
        return skipped("deadAir", cfg, "n/a — no narration: nothing is said, so nothing can fall silent")
    gaps = [g for g in voice_gaps(scenes, cfg) if g["seconds"] - declared_seconds(g["from"], g["to"], holds) > cfg["seconds"] + 1e-9]
    said = {"lead": "before the first word, after the cut", "gap": "between two words", "tail": "after the last word"}
    where, findings = [], []
    for g in gaps:
        where.append(place(g["from"], starts, g["to"], f"{g['seconds']:.1f} s of silence {said[g['kind']]}" + (f" (after “{g['after']}”)" if g.get("after") else "")))
        f = dict(g)
        if g["kind"] == "tail":
            f["fix"] = {"type": "pace", "scene": g["scene"]}
        findings.append(f)
    longest = max((g["seconds"] for g in gaps), default=0.0)
    ok = not gaps
    text = f"longest silence outside a cut {longest:.1f} s" if gaps else f"no silence in the voice over {cfg['seconds']:g} s outside a cut"
    advice = None if ok else ("a tail: `pace: 'tight'` on the scene (or `tail:` in seconds), then `reely narrate`; a lead: `lead:` in seconds; "
                              "a gap between words: re-record the sentence without the pause, or give the pause a picture (a block that enters there)")
    return result("deadAir", cfg, round(longest, 2), cfg["seconds"], ok, text, where, advice, findings, unit="s")


def frame_problem(f):
    """qa.py's frame check on one frame's stats: 'black' | 'a flat colour' | 'blown out' | None."""
    if not f:
        return "missing"
    if f["YAVG"] < BLACK:
        return "black"
    if f["YHIGH"] - f["YLOW"] < FLAT_SPREAD and f["YMAX"] - f["YMIN"] < FLAT_RANGE:
        return "a flat colour"
    if f["YLOW"] > BLOWN:
        return "blown out"
    return None


def m_hook(val, has, frame0, title, first_word, fps, cfg):
    """The first `seconds`: frame 0 a picture, change without a still run, a title on screen, the first word said."""
    import numpy as np
    end = min(len(val), round(cfg["seconds"] * fps))
    ks = [k for k in range(1, end) if has[k]]
    diffs = [float(val[k]) for k in ks]
    mean = float(np.mean(diffs)) if diffs else 0.0
    run = best = 0
    for k in range(1, end):
        if not has[k]:  # not measured (a key frame of the file): it neither breaks nor extends a still run
            continue
        run = run + 1 if val[k] < cfg["stillDiff"] else 0
        best = max(best, run)
    checks = []
    bad = frame_problem(frame0)
    checks.append(("frame 0", bad is None, "frame 0 is a picture" if bad is None else f"frame 0 is {bad}",
                   "frame 0 must be a picture: `transition: { intro: false }` on scene 1 starts on the composed scene — with the block present "
                   "(at: 0), the title (title: { text, at: 0 }) and the actor (actor: { enter: 0 })"))
    checks.append(("change", mean >= cfg["meanDiff"], f"mean change {mean:.2f} a frame (at least {cfg['meanDiff']:g})",
                   "the opening must move: a block that enters at once, a camera move from the first frame, a title that lands on frame 6–12"))
    checks.append(("still", best < cfg["stillFrames"], f"longest still run {best} frames (under {cfg['stillFrames']:g})",
                   f"nothing may hold still for {cfg['stillFrames']:g} frames in the opening: stagger the first entrances so one lands while the last settles"))
    checks.append(("title", bool(title), "a title is on screen" if title else f"no title on screen at {cfg['seconds']:g} s",
                   "scene 1 needs its headline up by 1.5 s: `title: { text: '…', at: 0 }` or a short `at`"))
    if first_word is not None:
        checks.append(("first word", first_word <= cfg["firstWord"] + 1e-9, f"first word at {first_word:.2f} s (by {cfg['firstWord']:g})",
                       "the voice must start within the hook: `lead:` on scene 1 (or `pace: 'tight'`), then `reely narrate`"))
    passed = sum(1 for c in checks if c[1])
    ok = passed == len(checks)
    where = [{"scene": 1, "t": 0.0, "local": 0.0, "what": c[2]} for c in checks if not c[1]]
    text = " · ".join(c[2] for c in checks)
    advice = None if ok else " · ".join(c[3] for c in checks if not c[1])
    return result("hook", cfg, f"{passed}/{len(checks)}", f"{len(checks)}/{len(checks)}", ok, text, where, advice,
                  [{"check": c[0], "pass": c[1], "text": c[2]} for c in checks])


def measured_cost(cost, file):
    """
    The estimate with the file's real numbers in its place (tools/_cost.measure_file of a full-size record or delivery):
    its size, bitrate, squeeze and per-scene kbit/s are measured, not projected. What only the page can say stays — a
    texture that boils (the frames cannot tell it from directed motion) — and the file's own findings join it; an
    expensive stretch of motion is no warning any more where the file shows what it really cost.
    """
    est = cost or {}
    kept = [f for f in est.get("findings") or [] if f.get("kind") == "texture"]
    out = {k: file.get(k) for k in ("sizeMB", "videoKbps", "totalKbps", "squeeze", "budget", "deliverable")}
    out["scenes"] = file.get("scenes") or []
    out["findings"] = kept + [dict(f, level="warning" if f.get("level") == "error" else f.get("level")) for f in file.get("findings") or []]
    out["blocking"] = [f for f in file.get("findings") or [] if f.get("level") == "error"]
    out["measured"] = True
    if est.get("worlds"):
        out["worlds"] = est["worlds"]
    if est.get("videoKbps"):
        out["estimateKbps"] = est["videoKbps"]
    return out


def m_cost(cost, starts, cfg, file=None):
    """`reely check`'s encoding-cost estimate (or, with `file`, the judged file's real cost): it fits the budget, and no warning (a boil, an expensive stretch, a cap)."""
    if file:
        cost = measured_cost(cost, file)
    if not cost:
        return skipped("cost", cfg, "n/a — no encoding-cost estimate (a 3D style drawn on the CPU is not sampled)")
    warn = [f for f in cost.get("findings") or [] if f.get("level") == "warning"]
    b = cost.get("budget") or {}
    # a platform target (//@deliver tiktok | reels | shorts) has no size limit a short video reaches: what it holds the
    # picture to is its bitrate cap (the 16 MB reference is only a note there, in `reely check` as here)
    cap = b.get("capKbps")
    kbps = {x.get("scene"): x.get("kbps") for x in cost.get("scenes") or []}
    fits = (cost.get("videoKbps") or 0) <= cap if cap else (cost.get("squeeze") or 0) <= 1
    where, findings = [], []
    for f in warn:
        sc = f.get("scene")
        w = {"scene": sc, "t": round(starts[sc - 1], 3) if sc else 0.0, "local": 0.0, "what": f"{f['kind']}: {f['message']}"}
        where.append(w)
        g = dict(f)
        if f.get("kind") == "texture" and "texture boils" in f.get("message", ""):
            g["fix"] = {"type": "texture", "scene": sc}
        findings.append(g)
    # under a platform's bitrate cap an expensive stretch of motion (the 16 MB budget's warning: above 6 levels a frame)
    # costs nothing the delivery cannot carry while its scene stays under the cap: it is listed, never a failure. A boil
    # (texture moving for no directed motion) and a scene over the cap still fail.
    blocking = [f for f in warn if not (f.get("kind") == "motion" and (kbps.get(f.get("scene")) or 0) <= cap)] if cap else warn
    if cost.get("measured"):  # the file says what it cost: a boil still blocks, and the file's own errors; a motion warning is a note
        blocking = [f for f in warn if f.get("kind") == "texture"] + cost.get("blocking", [])
    ok = fits and not blocking
    name = f"//@deliver {b['target']}" if b.get("declared") else "the 16 MB reference"
    src = "measured" if cost.get("measured") else "projected"
    text = (f"the picture averages {cost.get('videoKbps', 0):,.0f} kbit/s against the {cap:,.0f} kbit/s cap of //@deliver {b.get('target')} ({src} {cost.get('sizeMB', 0):.1f} MB)" if cap
            else f"{src} {cost.get('sizeMB', 0):.1f} MB against {b.get('budgetMB', 16):g} MB ({name})") + (f" · {len(warn)} warning(s)" if warn else "") + (f" ({len(warn) - len(blocking)} under the cap)" if len(warn) > len(blocking) else "")
    worlds = cost.get("worlds") or []  # living styles (modules/worlds.js): what each world costs, so the dear one is named
    if worlds:
        dear = max(worlds, key=lambda w: w.get("kbps") or 0)
        text += " · per world: " + ", ".join(f"{w['world']} {w.get('sizeMB', 0):.1f} MB" for w in worlds) + f" (dearest: {dear['world']}, ~{dear.get('kbps', 0):,.0f} kbit/s)"
    advice = None if ok else ("in this order: //@texture static (a boil), fewer moving pixels (hold the camera, calm the background, shorten the transitions), "
                              "then the encoder — see `reely check`'s cost lines" + (" (and its per-world lines: the dearest world first)" if worlds else ""))
    out = (result("cost", cfg, round(cost.get("videoKbps", 0.0), 1), cap, ok, text, where, advice, findings, unit="kbit/s") if cap
           else result("cost", cfg, round(cost.get("sizeMB", 0.0), 2), b.get("budgetMB"), ok, text, where, advice, findings, unit="MB"))
    if worlds:
        out["worlds"] = worlds
    return out


def m_layout(layout, starts, cfg):
    """`reely check`'s layout QA: its errors, the broken sampled frames, and anything else it failed on."""
    if layout is None:
        return skipped("layout", cfg, "n/a — the layout QA did not run")
    errs = [f for f in layout.get("findings") or [] if f.get("level") == "error"]
    broken = layout.get("brokenFrames") or []
    other = layout.get("failures") or []
    where = [{"scene": f["scene"], "t": f["t"], "local": f.get("local", 0.0), "what": f["message"]} for f in errs]
    where += [{"scene": f["scene"], "t": f["t"], "local": round(f["t"] - starts[f["scene"] - 1], 3), "what": f"frame: {f['message']}"} for f in broken]
    where += [{"scene": None, "t": 0.0, "local": 0.0, "what": x} for x in other]
    n = len(errs)
    ok = n <= cfg["errors"] and not broken and not other
    text = f"{n} layout error(s)" + (f", {len(broken)} broken frame(s)" if broken else "") + (f", {len(other)} other failure(s) of the check" if other else "")
    advice = None if ok else "run `reely check` and read its ✗ lines: each says what to write instead"
    return result("layout", cfg, n, cfg["errors"], ok, text, where, advice)


def m_loop(rep, cfg):
    """//@loop on: loopqa's verdict on the seam."""
    if rep is None:
        return skipped("loop", cfg, "n/a — not a //@loop on video")
    s, st = rep.get("seam") or {}, rep.get("step") or {}
    where = [{"scene": 1, "t": 0.0, "local": 0.0, "what": e} for e in rep.get("errors") or []]
    text = (f"seam {'skipped (a hard cut)' if s.get('skipped') else 'mean ' + str(s.get('mean'))} · step {st.get('wrap')} (limit {st.get('limit')})"
            + (f" · audio {'ok' if (rep.get('audio') or {}).get('ok', True) else 'clicks'}" if "audio" in rep else ""))
    ok = bool(rep.get("ok"))
    return result("loop", cfg, st.get("wrap"), st.get("limit"), ok, text, where, None if ok else "run `reely loopqa` for the frames around the wrap and the layer that opens it")


def m_loudness(curve, target, duration, starts, cfg, mutes=()):
    """The loudness arc: integrated at the target, a short-term range (no wall), no hole in the momentary loudness — but a
    silence the mix declares (`mutes`: mix.mute spans of 'all') is no hole."""
    import numpy as np
    if not curve or not curve.get("t"):
        return result("loudness", cfg, None, cfg["rangeLU"], False, "the file has no sound to measure", [], "render it with its soundtrack (drop --no-audio)")
    t, M, S, I = np.array(curve["t"]), np.array(curve["M"]), np.array(curve["S"]), curve.get("I")
    checks, where = [], []
    integ = I is not None and abs(I - target) <= cfg["tolerance"] + 1e-9
    checks.append(integ)
    settle = min(cfg["settle"], duration / 2)
    body = S[(t >= settle) & (t <= duration) & (S > -70)]
    rng = float(np.percentile(body, 95) - np.percentile(body, 10)) if len(body) > 1 else 0.0
    checks.append(rng >= cfg["rangeLU"] - 1e-9)
    if not checks[-1]:
        where.append(place(settle, starts, duration, f"a wall: the short-term loudness moves only {rng:.1f} LU"))
    holes = []
    if I is not None:
        low = (M < I - cfg["holeLU"]) & (t >= EDGE) & (t <= duration - EDGE)
        step = float(np.median(np.diff(t))) if len(t) > 1 else 0.1
        for a, b in runs_of(low):
            x, y = float(t[a]) - step, float(t[b - 1])
            if (b - a) * step - declared_seconds(x, y + step, [(m0 - 0.5, m1 + 0.5) for m0, m1 in mutes or ()]) >= cfg["holeSeconds"] - 1e-9:
                holes.append((x, y))
        for a, b in holes:
            where.append(place(max(0.0, a), starts, b, f"a hole: {b - a:.1f} s more than {cfg['holeLU']:g} LU under the integrated level"))
    checks.append(not holes)
    if not integ:
        where.insert(0, {"scene": None, "t": 0.0, "local": 0.0, "what": f"integrated {I if I is None else round(I, 1)} LUFS, the target {target:g} ± {cfg['tolerance']:g}"})
    ok = all(checks)
    text = (f"integrated {'—' if I is None else f'{I:.1f}'} LUFS (target {target:g}) · short-term range {rng:.1f} LU (at least {cfg['rangeLU']:g})"
            + (f" · {len(holes)} hole(s)" if holes else " · no hole"))
    advice = None if ok else ("a wall: automate the mix (mix.lanes: dip the music under a reveal, lift it into the peak) or let the score's intensity follow "
                              "a tension curve; a hole: a bed (sound.beds) or the music under the silence; the integrated level is record.py's to set (//@loudness)")
    return result("loudness", cfg, round(rng, 2), cfg["rangeLU"], ok, text, where, advice, unit="LU")


def tension_credit(r, cfg):
    """
    The share of the tension weight a correlation earns: nothing at r ≤ `zero`, all of it at r ≥ `full`, a straight line
    between (the bar's `r` is where the measure counts as passed). A bar whose `full` is not above `zero` grades it
    pass / fail at `r`.
    """
    zero, full = float(cfg.get("zero", 0.0)), float(cfg.get("full", cfg["r"]))
    if full <= zero + 1e-9:
        return 1.0 if r >= cfg["r"] - 1e-9 else 0.0
    return min(1.0, max(0.0, (r - zero) / (full - zero)))


def pearson(a, b):
    """Pearson r of two curves; 0 when either does not vary (or is too short to say)."""
    import numpy as np
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    return float(np.corrcoef(a, b)[0, 1]) if len(a) > 2 and np.std(a) > 1e-9 and np.std(b) > 1e-9 else 0.0


SOURCE = {"curve": "the tension curve", "arc": "the director's arc"}


def m_tension(times, designed, measured, starts, cfg, source="curve"):
    """
    The designed tension (the video's curve, or — without one, when the bar's `arc` is on — the director's arc of
    per-scene intensities, which the score already plays) against the measured one: Pearson r, graded into the score
    by tension_credit.
    """
    import numpy as np
    if designed is None:
        return skipped("tension", cfg, "n/a — the video has no tension curve" + (", and the director's arc is level" if cfg.get("arc") else
                                         " (add `tension: 'rise-break-release'` or points next to `scenes` and the fit counts in the score)"))
    from tools import tension as tn
    d, m = np.asarray(designed, dtype=float), np.asarray(measured, dtype=float)
    r = pearson(d, m)
    found = tn.disagreements(list(times), list(d), list(m), list(starts))
    where = [place(f["from"], starts, f["to"], tn.advice(f)) for f in found]
    ok = r >= cfg["r"] - 1e-9
    credit = tension_credit(r, cfg)
    w = cfg.get("weight", 0)
    findings = []
    if not ok:  # the mechanical fix `reely perfect` makes: the music's level follows the designed curve (mix.lanes.music)
        from tools import perfect
        keys = perfect.lane_keys(list(times), [float(x) for x in d], list(starts))
        if keys:
            findings.append({"kind": "lanes", "r": round(r, 3), "fix": {"type": "lanes", "bus": "music", "keys": keys}})
    text = (f"{SOURCE[source]} against the measured tension: r = {r:.2f} → {credit * 100:.0f} % of its {w:g} points"
            f" (all of them from r {cfg.get('full', cfg['r']):g}; passes from {cfg['r']:g})" + (f" · {len(found)} span(s) apart" if found else ""))
    out = result("tension", cfg, round(r, 3), cfg["r"], ok, text, where,
                 None if ok else "run `reely tension` and follow its lines: each names the scene and what it needs", findings, credit=credit)
    rnd = lambda v: [round(float(x), 3) for x in v]  # noqa: E731
    out["curves"] = {"source": source, "times": rnd(times), "designed": rnd(d), "measured": rnd(m)}
    return out


def m_sync(blocks, starts, cfg, items=None):
    """
    Blocks timed to a word with `at` (their entrance starts on it) that arrive more than `late` seconds after the word.
    `items` (tools/pacing.LATE_JS): when every item of a block lands — one that lands after 70 % of its scene is a warning
    under the measure (`warnings`), never a failure: the whole picture is on screen only briefly before the cut.
    """
    late = [b for b in blocks or [] if b["late"] > cfg["late"] + 1e-9]
    where, findings = [], []
    for b in late:
        t = starts[b["scene"] - 1] + b["wordT"]
        where.append(place(t, starts, None, f"block {b['block']} ({b['type']}) starts on {b['at']!r} and arrives {b['late']:.2f} s after “{b['word'].lstrip('@')}”"))
        findings.append(dict(b, fix={"type": "land", "scene": b["scene"], "block": b["block"], "at": b["at"], "blockType": b["type"]}))
    ok = not late
    worst = max((b["late"] for b in late), default=0.0)
    text = f"{len(late)} block(s) arrive after their word" + (f" (the latest {worst:.2f} s after it)" if late else "") if late else f"every block timed to a word is there by it (within {cfg['late']:g} s)"
    advice = None if ok else "land: '@word' instead of at: '@word' — the entrance then ENDS on the word"
    out = result("sync", cfg, len(late), 0, ok, text, where, advice, findings)
    from tools import pacing
    slow = pacing.findings(items)
    if slow:
        out["text"] += f" · ! {len(slow)} item(s) land after {pacing.LATE_AFTER * 100:.0f} % of their scene"
        out["warnings"] = [dict(place(starts[w["scene"] - 1] + w["lands"], starts, None, w["message"]), item=w["item"], block=w["block"], share=w["share"]) for w in slow]
    return out


def m_rewind(moment, val, has, curve, holds, mutes, starts, fps, cfg):
    """
    The video's rewind moment (`rewind: '7:@brain'` next to `scenes`): the beat built to be replayed must be marked — in
    [at − before, at + after] the picture peaks (`picture` × the video's median motion), or the sound swings (`sound` LU of
    momentary loudness), or a declared stop starts (a `time` freeze, a mix.mute of all).
    """
    import numpy as np
    if not moment:
        return skipped("rewind", cfg, "n/a — the video names no rewind moment (`rewind: '7:@word'` next to `scenes`)")
    at = float(moment["at"])
    a, b = at - cfg["before"], at + cfg["after"]
    ka, kb = max(1, int(a * fps)), min(len(val), int(np.ceil(b * fps)) + 1)
    moving = val[has.astype(bool)] if len(val) else val
    base = float(np.median(moving[moving > 0])) if np.any(moving > 0) else 0.0
    peak = float(np.max(val[ka:kb])) if kb > ka else 0.0
    pic = peak / base if base > 0 else 0.0
    swing = 0.0
    if curve and curve.get("t"):
        t, M = np.array(curve["t"]), np.array(curve["M"])
        w = M[(t >= a) & (t <= b) & (M > -70)]
        swing = float(np.max(w) - np.min(w)) if len(w) > 1 else 0.0
    stops = [x for x, _ in list(holds or ()) + list(mutes or ()) if a - 1e-6 <= x <= b]
    marks = []
    if pic >= cfg["picture"] - 1e-9:
        marks.append(f"the picture peaks {pic:.1f}× the median motion")
    if swing >= cfg["sound"] - 1e-9:
        marks.append(f"the sound swings {swing:.0f} LU")
    if stops:
        marks.append("a declared stop starts there (a freeze or a mute)")
    ok = bool(marks)
    name = f"{moment.get('spec')!r} ({at:.2f} s)" + (f" — {moment['what']}" if moment.get("what") else "")
    text = (f"the rewind moment {name}: " + ("; ".join(marks) if ok else
            f"unmarked — the picture peaks {pic:.1f}× (at least {cfg['picture']:g}×), the sound swings {swing:.0f} LU (at least {cfg['sound']:g}), no stop"))
    where = [] if ok else [place(at, starts, None, "nothing marks the moment built to be rewound")]
    advice = None if ok else ("build the moment where it is named: a freeze (`time`), a mute of all (`mix.mute`), a morph or match cut, a whip, "
                              "a stinger — or move `rewind` to the beat that already carries one")
    return result("rewind", cfg, round(max(pic, 0.0), 2), cfg["picture"], ok, text, where, advice, unit="×")


def m_voice(rep, cfg):
    """The voice's margin at the tension peak (tools/mixqa.peak_margin on the mix less its voice stem): in the voice's band,
    while a word is spoken where the designed curve stands at `peak` or higher, the voice over the music and the effects."""
    if rep is None:
        return skipped("voice", cfg, "n/a — a narrated video whose tension curve peaks only")
    v = rep.get("peak")
    if v is None:
        return skipped("voice", cfg, f"n/a — no word is spoken where the tension curve stands at {cfg['peak']:g} or higher")
    ok = v >= cfg["margin"]
    calm = rep.get("calm")
    text = (f"at the peak the voice stands {v:.1f} dB over the music and the effects while a word is spoken"
            + (f" ({calm:.1f} dB in the calm)" if calm is not None else "") + f"; want {cfg['margin']:g}")
    where = [{"scene": None, "t": None, "what": f"{rep['frames']['peak']} spoken frames at the peak, the quietest tenth {rep.get('peak_p10')} dB"}]
    advice = None if ok else "the music swells into the words at the peak: deepen the duck (mix.duckDb) or lower the music's lane at the peak"
    return result("voice", cfg, round(v, 2), cfg["margin"], ok, text, where, advice, unit=" dB")


def m_eyetrace(rep, cfg):
    """tools/eyetrace.py on the judge's page: the cuts that make the gaze jump and the scenes that never settle."""
    if rep is None:
        return skipped("eyetrace", cfg, "n/a — the gaze model did not run")
    if rep.get("skip"):
        return skipped("eyetrace", cfg, rep["skip"])
    fs = rep.get("findings") or []
    where = [{"scene": f["scene"], "t": f["t"], "local": 0.0 if f["kind"] == "cut" else round(f["t"] - rep["starts"][f["scene"] - 1], 3),
              **({"to": f["to"]} if "to" in f else {}), "what": f["text"].split(": ", 1)[-1]} for f in fs]
    n = len(fs)
    ok = n <= cfg["flags"]
    text = (f"{rep['cuts']} cut(s) make the eye jump over {cfg['jump'] * 100:.0f} % of the diagonal, {rep['unsettled']} stretch(es) never settle" if fs
            else f"every cut keeps the eye within {cfg['jump'] * 100:.0f} % of the diagonal (or moves it on purpose); every scene settles")
    advice = None if ok else "run `reely eyetrace` for the gaze path: move B's block toward the eye, a match cut from 'figure' to 'figure', or camera: 'continue'"
    return result("eyetrace", cfg, n, cfg["flags"], ok, text, where, advice, fs)


def m_fill(rep, cfg, starts):
    """tools/framefill.py on the judge's page: how much of the band between the title and the captions each scene's
    picture uses, and where its weight sits. Graded: no credit at a video fill of `zero`, all of it from `full`."""
    if rep is None:
        return skipped("fill", cfg, "n/a — the frame fill was not measured")
    if rep.get("skip"):
        return skipped("fill", cfg, rep["skip"])
    v = (rep.get("video") or {}).get("fill")
    if v is None:
        return skipped("fill", cfg, "n/a — no scene marks what it draws (no block, no label, no actor)")
    span = max(1e-9, cfg["full"] - cfg["zero"])
    credit = min(1.0, max(0.0, (v - cfg["zero"]) / span))
    ok = v >= cfg["pass"] - 1e-9
    from tools import framefill
    weak = []
    for i, sc in enumerate(rep.get("scenes") or []):
        if sc and sc["fill"] < cfg["pass"]:
            why = framefill.weakest(sc)
            weak.append({"scene": i + 1, "t": sc["t"], "local": round(sc["t"] - starts[i], 3), "what": f"fill {sc['fill']:.2f} — {why}", "fill": sc["fill"]})
    text = (f"the picture fills {v * 100:.0f} % of the frame between the title and the captions (span {rep['video']['span']:.2f}, "
            f"cover {rep['video']['cover']:.2f}, centre {rep['video']['centre']:.2f})" + (f"; {len(weak)} scene(s) under {cfg['pass']:.2f}" if weak else ""))
    advice = None if ok else "`reely framefill` names each weak scene's part: a larger block (no slot, or `size`), the block centred, the style's world down to the captions"
    m = result("fill", cfg, round(v, 3), cfg["pass"], ok, text, weak, advice, weak, credit=credit)
    return m


def m_realism(rep, cfg, starts=None):
    """
    The character realism grade (tools/realism.py) of a realistic video's people — a frame of every scene with a person
    in it, graded and reported per scene: graded, not pass / fail — the measure earns its weight × grade / 100 of the
    score, and passes at `grade`.
    """
    if rep is not None and rep.get("skip"):
        return skipped("realism", cfg, rep["skip"])
    if rep is None or rep.get("grade") is None:
        return skipped("realism", cfg, "n/a — no person of the realistic cast on screen" if rep is not None else "n/a — not a realistic video")
    g = rep["grade"]
    ok = g >= cfg["grade"] - 1e-9
    graded = [f for f in rep["frames"] if f.get("grade") is not None]
    weak = {}
    for f in graded:
        for k, v in f["parts"].items():
            weak[k] = weak.get(k, 0.0) + (1 - v["score"]) / len(graded)
    worst = [k for k, v in sorted(weak.items(), key=lambda kv: -kv[1]) if v > 0.15][:4]
    per = [{"scene": f.get("scene"), "t": f["t"], "grade": f.get("grade"), "size": f.get("size"), "subject": f.get("subject"),
            "weakest": [k for k, _ in sorted(f.get("parts", {}).items(), key=lambda kv: kv[1]["score"]) if f["parts"][k]["score"] < 0.85][:3]}
           for f in rep["frames"]]
    shown = " · ".join(f"{p['scene']} {p['grade']:.0f}" for p in per if p["scene"] and p["grade"] is not None)
    text = (f"character realism {g:.0f}/100 over {len(graded)} scene(s) with a person" + (f" (scene grade: {shown})" if shown else "")
            + (f" — weakest: {', '.join(worst)}" if worst else ""))

    def at(f):
        if starts and f.get("scene"):
            return place(f["t"], starts, None, f["text"])
        return {"t": f["t"], "what": f["text"]}
    where = [] if ok else [at(f) for f in graded if f["grade"] < cfg["grade"]]
    advice = None if ok else "`reely frames` shows the standard close-up, medium and wide frames with every part's line; the weakest parts say what to fix"
    m = result("realism", cfg, g, cfg["grade"], ok, text, where, advice, unit="/100")
    m["credit"] = round(g / 100.0, 4)
    m["scenes"] = per
    m["frames"] = [dict({k: f.get(k) for k in ("scene", "t", "grade", "size", "subject", "text")}, parts={k: {"score": v["score"]} for k, v in (f.get("parts") or {}).items()})
                   for f in rep["frames"]]
    return m


# ── taste: the cut rhythm, the shot sizes, the rigs (pure: tests/unit/judge_test.py) ──
SIZE_ALT = {"close": ("medium", "headshot", "wide"), "headshot": ("medium", "close", "wide"), "medium": ("close", "wide", "headshot"),
            "wide": ("medium", "close"), "full": ("close", "medium"), "portrait": ("close", "medium"), "macro": ("medium", "close")}
LIGHT_ALT = {"people": ("rembrandt", "window", "loop", "dramatic"), "things": ("golden", "overcast", "dramatic", "day")}
MOVE_ALT = ("drift", "push-in", "pull-out", "orbit", "static")


def runs_equal(values, run):
    """Runs of `run` or more equal, non-None values side by side → [(a, b, value)] (0-based, b past the last)."""
    out, a = [], 0
    for k in range(1, len(values) + 1):
        if k == len(values) or values[k] != values[a] or values[k] is None:
            if values[a] is not None and k - a >= run:
                out.append((a, k, values[a]))
            a = k
    return out


def to_change(a, b):
    """In a run [a, b): the scenes to change so no `run` stay alike — the second, then every third (0-based)."""
    return list(range(a + 1, b, 3))


TIGHT_SAVES = 1.1  # seconds `pace: 'tight'` takes off a scene: the default lead 0.9 + tail 0.45 → 0.15 + 0.1
TIGHT_FLOOR = 2.5  # a tightened scene stays at least this long (no short beat made by the fix)


def rhythm_score(durs, cfg):
    """(score 0…1, cv, monotone) of the scene lengths — rhythm_part's grade alone."""
    n = len(durs)
    mean = sum(durs) / n
    cv = (sum((d - mean) ** 2 for d in durs) / n) ** 0.5 / mean if mean > 0 else 0.0
    score = min(1.0, max(0.0, (cv - cfg["cvLow"]) / max(1e-9, cfg["cv"] - cfg["cvLow"])))
    steps = [b - a for a, b in zip(durs, durs[1:])]
    mono = n >= 4 and (all(x > 0.05 for x in steps) or all(x < -0.05 for x in steps))
    return (score * cfg["monotone"] if mono else score), cv, mono


def tighten_plan(durs, cfg, paced=None):
    """
    Even lengths, the mechanical fix: the scenes to give `pace: 'tight'` (each TIGHT_SAVES shorter) → ([0-based scene],
    the lengths after). Greedy, at most a third of the scenes, each the one that raises the rhythm's grade most (so a slope
    that only grows is broken too); never a scene that sets its own pace (`paced`) or one that would fall under TIGHT_FLOOR.
    """
    cur, chosen = list(durs), []
    for _ in range(max(1, len(durs) // 3)):
        now = rhythm_score(cur, cfg)[0]
        if now >= 1.0 - 1e-9:
            break
        best = None
        for i, d in enumerate(cur):
            if i in chosen or (paced and i < len(paced) and paced[i]) or d - TIGHT_SAVES < TIGHT_FLOOR:
                continue
            got = rhythm_score(cur[:i] + [d - TIGHT_SAVES] + cur[i + 1:], cfg)[0]
            if best is None or got > best[0] + 1e-9:
                best = (got, i)
        if best is None or best[0] <= now + 1e-9:
            break
        chosen.append(best[1])
        cur[best[1]] -= TIGHT_SAVES
    return chosen, cur


def rhythm_part(durs, cfg, paced=None, narrated=False):
    """
    The cut rhythm → (score 0…1 | None, text, findings): the scene lengths' variety (their coefficient of variation: none at
    `cvLow`, all of it at `cv`), × `monotone` when they only grow or only shrink across 4 scenes or more. None under 3 scenes.
    A narrated video (`narrated`) whose rhythm is short of full credit also gets one finding per scene to tighten
    (tighten_plan) carrying the fix `pace: 'tight'` — `reely perfect` writes it and narrates again.
    """
    n = len(durs)
    if n < 3:
        return None, "", []
    score, cv, mono = rhythm_score(durs, cfg)
    steps = [b - a for a, b in zip(durs, durs[1:])]
    found = []
    if cv < cfg["cv"] - 1e-9:
        found.append({"kind": "rhythm", "cv": round(cv, 3), "advice": "let the cuts breathe: a short beat (`pace: 'tight'`, or a shorter say) among the long scenes, a longer hold where the story lands"
                      + (" — the scenes are all one length (//@durations: write them apart)" if cv < cfg["cvLow"] else "")})
    if mono:
        found.append({"kind": "rhythm", "monotone": "up" if steps[0] > 0 else "down", "advice": "the scenes only " + ("grow" if steps[0] > 0 else "shrink")
                      + " — break the slope: one short scene in the middle"})
    if narrated and found:
        chosen, after = tighten_plan(durs, cfg, paced)
        got, cv2, _ = rhythm_score(after, cfg)
        for i in chosen:
            found.append({"kind": "rhythm", "scene": i + 1, "message": f"a short beat among the long scenes: pace: 'tight' on scene {i + 1} ({durs[i]:.1f} → ≈ {durs[i] - TIGHT_SAVES:.1f} s)",
                          "advice": f"scene {i + 1}: `pace: 'tight'` — a short beat ({durs[i]:.1f} → ≈ {durs[i] - TIGHT_SAVES:.1f} s; with "
                          + ", ".join(str(j + 1) for j in chosen) + f" tightened the variation goes {cv:.2f} → {cv2:.2f}, the rhythm {score * 100:.0f} → {got * 100:.0f} %)",
                          "fix": {"type": "pace", "scene": i + 1}})
    text = f"cut rhythm {score * 100:.0f} % (lengths {min(durs):.1f}–{max(durs):.1f} s, variation {cv:.2f}" + (", monotone" if mono else "") + ")"
    return score, text, found


def run_part(values, cfg, kind, what):
    """
    Repetition across consecutive scenes → (score | None, text, findings): every scene beyond the second of a run of
    `run` or more equal values costs `cost`; each finding names a scene to change (`change`, 1-based; `to` is the
    caller's). None when fewer than `run` scenes have a value.
    """
    if sum(1 for v in values if v is not None) < cfg["run"]:
        return None, "", []
    runs = runs_equal(values, cfg["run"])
    found, excess = [], 0
    for a, b, v in runs:
        excess += (b - a) - (cfg["run"] - 1)
        found += [{"kind": kind, "scenes": list(range(a + 1, b + 1)), "value": v, "change": i + 1, "to": None} for i in to_change(a, b)]
    score = max(0.0, 1.0 - cfg["cost"] * excess)
    text = f"{what}: " + ("varied" if not runs else "; ".join(f"{v} in scenes {a + 1}–{b}" for a, b, v in runs))
    return score, text, found


def other(alts, avoid):
    """The first of `alts` that is none of `avoid`."""
    return next((x for x in alts if x not in avoid), None)


def m_taste(starts, shots, style, cfg, narrated=False):
    """
    Taste, graded: the cut rhythm (the scene lengths vary and do not only grow or shrink), the shot sizes of a realistic
    video's subjects (not the same `camera.size` `run` times in a row), the rigs (a realistic shot's set + light + look,
    a 2D scene's named camera move — not the same `run` times in a row). The credit is the mean of the parts that apply;
    it passes at `pass`.
    """
    durs = [b - a for a, b in zip(starts, starts[1:])]
    shots = shots or [None] * len(durs)
    parts, texts, findings = {}, [], []
    sc, tx, fd = rhythm_part(durs, cfg, [bool(s and s.get("paced")) for s in shots], narrated)
    if sc is not None:
        parts["rhythm"], texts, findings = sc, texts + [tx], findings + fd
    if style == "realistic":
        sizes = [s.get("size") if s and s.get("shot") and s.get("subjects") else None for s in shots]
        sc, tx, fd = run_part(sizes, cfg, "size", "shot sizes")
        for f in fd:
            i = f["change"] - 1
            f["to"] = other(SIZE_ALT.get(f["value"], ("medium", "close")), {sizes[j] for j in (i - 1, i, i + 1) if 0 <= j < len(sizes)})
        if sc is not None:
            parts["sizes"], texts, findings = sc, texts + [tx], findings + fd
        rigs = [f"{s.get('set')} · {s.get('light')} · {s.get('look')}" if s and "light" in s else None for s in shots]
        sc, tx, fd = run_part(rigs, cfg, "rig", "rigs")
        for f in fd:
            i = f["change"] - 1
            group = "people" if (shots[i] or {}).get("people") else "things"
            f["to"] = other(LIGHT_ALT[group], {(shots[j] or {}).get("light") for j in (i - 1, i, i + 1) if 0 <= j < len(shots)})
        if sc is not None:
            parts["rigs"], texts, findings = sc, texts + [tx], findings + fd
    else:
        moves = [s.get("camera") if s and s.get("camera") not in (None, "keys", "continue") else None for s in shots]
        if sum(1 for v in moves if v) >= cfg["run"]:
            sc, tx, fd = run_part(moves, cfg, "move", "camera moves")
            for f in fd:
                i = f["change"] - 1
                f["to"] = other(MOVE_ALT, {moves[j] for j in (i - 1, i, i + 1) if 0 <= j < len(moves)})
            if sc is not None:
                parts["rigs"], texts, findings = sc, texts + [tx], findings + fd
    if not parts:
        return skipped("taste", cfg, "n/a — under three scenes: no rhythm, nothing in a row")
    credit = sum(parts.values()) / len(parts)
    ok = credit >= cfg["pass"] - 1e-9
    where = []
    for f in findings:
        if f["kind"] == "rhythm" and f.get("scene"):
            where.append(place(starts[f["scene"] - 1], starts, starts[f["scene"]], f["advice"]))
        elif f["kind"] == "rhythm":
            where.append({"scene": None, "t": 0.0, "local": 0.0, "what": f["advice"]})
        else:
            a = f["scenes"][0]
            where.append(place(starts[a - 1], starts, starts[f["scenes"][-1]], f"{f['value']} in scenes {f['scenes'][0]}–{f['scenes'][-1]}"))
    text = f"taste {credit * 100:.0f} % of its {cfg.get('weight', 0):g} points — " + " · ".join(texts)
    advice = None if ok else "vary what repeats: a scene length, a shot size, a light or a camera move (the fix says which scene)"
    m = result("taste", cfg, round(credit, 3), cfg["pass"], ok, text, where, advice, findings, credit=credit)
    m["parts"] = {k: round(v, 3) for k, v in parts.items()}
    return m


def credit_of(m):
    """A measure's earned share of its weight (reports written before graded credit: 1 if it passed, else 0)."""
    c = m.get("credit")
    return float(c) if c is not None else (1.0 if m["pass"] else 0.0)


def weighted(measures, leave_out=()):
    """The headline score: 100 × Σ weight · credit / Σ weight over the measures that apply (and are not left out)."""
    live = [m for m in measures if m["pass"] is not None and m["id"] not in leave_out]
    total = sum(m["weight"] for m in live)
    return 100.0 * sum(m["weight"] * credit_of(m) for m in live) / total if total > 0 else 100.0


def verdict(measures, bar):
    """→ (score 0…100, passes, [ids of failed required measures])."""
    score = weighted(measures)
    failed = [m["id"] for m in measures if m["pass"] is not None and m["required"] and not m["pass"]]
    return round(score, 1), (not failed and score >= bar["score"] - 1e-9), failed


def tension_part(measures):
    """
    The tension component of the headline score → {source, r, credit, weight, points, of, without, moved} (None when
    tension does not apply): `points` of the score it earns, `without` the score with tension left out, `moved` the
    difference — how the tension moved the headline.
    """
    m = next((x for x in measures if x["id"] == "tension"), None)
    if not m or m["pass"] is None:
        return None
    live = [x for x in measures if x["pass"] is not None]
    total = sum(x["weight"] for x in live) or 1
    score, without = weighted(measures), weighted(measures, ("tension",))
    return {"source": (m.get("curves") or {}).get("source", "curve"), "r": m["value"], "credit": credit_of(m), "weight": m["weight"],
            "points": round(100.0 * m["weight"] * credit_of(m) / total, 1), "of": round(100.0 * m["weight"] / total, 1),
            "without": round(without, 1), "moved": round(round(score, 1) - round(without, 1), 1)}  # the two add up to the headline as printed


def line(m):
    """One measure as `reely judge` prints it."""
    mark = "·" if m["pass"] is None else "✓" if m["pass"] else "✗" if m["required"] else "!"
    return f"  {mark} {m['name']:<10} {m['text']}"


# ── the inputs ─────────────────────────────────────────────────────────────
def sha1(path):
    return hashlib.sha1(Path(path).read_bytes()).hexdigest()


def proxy_status(html):
    """(path of the default proxy, True when it was rendered from exactly this build)."""
    html = Path(html)
    mp4 = html.parent / f"{html.parent.name}.proxy.mp4"
    try:
        rep = json.loads((html.parent / "proxy.latest.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return mp4, False
    return mp4, bool(mp4.is_file() and rep.get("proxy") and rep.get("page") == sha1(html) and Path(rep.get("file", "")).resolve() == mp4.resolve())


def record_status(html):
    """(path of the full record, True when it was recorded from exactly this build): `reely render`'s own report."""
    html = Path(html)
    mp4 = html.parent / f"{html.parent.name}.mp4"
    try:
        rep = json.loads((html.parent / "render.latest.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return mp4, False
    return mp4, bool(mp4.is_file() and not rep.get("proxy") and rep.get("page") == sha1(html) and Path(rep.get("file", "")).resolve() == mp4.resolve())


def file_sha1(path):
    """sha1 of a (large) file, in chunks."""
    h = hashlib.sha1()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def delivery_status(html, master):
    """
    (path of the delivery file, True when `reely encode` made it from `master` as it is now): encode.latest.json names the
    master and its sha1; a delivery of an older master — or of another file — is not this build's.
    """
    html = Path(html)
    try:
        rep = json.loads((html.parent / "encode.latest.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None, False
    dest = Path(rep.get("file") or "")
    if not rep.get("file") or not dest.is_file() or not master.is_file() or Path(rep.get("master", "")).resolve() != Path(master).resolve():
        return dest if rep.get("file") else None, False
    return dest, bool(rep.get("masterSha1")) and rep["masterSha1"] == file_sha1(master)


SOURCES = ("auto", "delivery", "record", "proxy")
KIND = {"delivery": "the delivery file", "record": "the full record", "proxy": "the proxy", "given": "the file given"}


def choose_file(html, source="auto"):
    """
    Which file of this build to judge → (path, kind, why) or (None, None, why) when the proxy must be rendered. `auto`: the
    delivery file (`reely encode` of the current full record), else the full record of exactly this build (`reely render`),
    else a proxy of exactly this build. `delivery` / `record` / `proxy`: only that one.
    """
    proxy, proxy_ok = proxy_status(html)
    full, full_ok = record_status(html)
    dest, dest_ok = delivery_status(html, full) if full_ok else (None, False)
    if source in ("auto", "delivery") and dest_ok:
        return dest, "delivery", f"`reely encode` made it from the full record of this build ({full.name})"
    if source == "delivery":
        raise JudgeError("--source delivery: no delivery file of this build — `reely render` it, then `reely encode`" + (
            f" ({dest.name} was encoded from another master)" if dest else ""))
    if source in ("auto", "record") and full_ok:
        return full, "record", "`reely render` recorded it from exactly this build"
    if source == "record":
        raise JudgeError(f"--source record: {full.name} is missing or was recorded from another build — `reely render` it")
    if proxy_ok:
        return proxy, "proxy", "rendered from exactly this build"
    return proxy, None, ("it is missing" if not proxy.is_file() else "the build changed since it was rendered")


def render_proxy(html, workers=2, chrome=None, say=print):
    """record.py --proxy on the built page (its own cache: only the scenes that changed are drawn again) → the mp4."""
    cmd = [sys.executable, str(ROOT / "record.py"), str(html), "--proxy", "--workers", str(max(1, workers))] + (["--chrome", chrome] if chrome else [])
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(ROOT))
    if r.returncode != 0:
        raise JudgeError("the proxy could not be rendered (record.py --proxy):\n  " + "\n  ".join((r.stderr or r.stdout).strip().splitlines()[-8:]))
    for ln in r.stdout.splitlines():
        if ln.startswith("recording ") or "reused:" in ln or ln.strip().startswith("size "):
            say("  " + ln.strip())
    return Path(html).parent / f"{Path(html).parent.name}.proxy.mp4"


PROXY_SIZE = (540, 960)


def file_motion(mp4):
    """
    The file's frames (qa.frame_stats at the proxy's size: a full record is measured as its proxy would be) → ({k: YDIF to
    frame k − 1}, stats of frame 0, frame count, (w, h) of the file).
    """
    import qa
    info = qa.probe(mp4)
    v = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), None)
    if not v:
        raise JudgeError(f"{mp4} has no video stream")
    w, h = v.get("width") or 0, v.get("height") or 0
    big = max(w, h) > PROXY_SIZE[1] + 40  # a full record (1920 px on its long side, 1080 for 1:1) is measured at the proxy's scale
    frames, _, _ = qa.frame_stats(mp4, scale=(f"{PROXY_SIZE[0]}:{PROXY_SIZE[1]}" if h > w else f"{round(w / 2)}:{round(h / 2)}") if big else None)
    if not frames:
        raise JudgeError(f"{mp4}: no frame could be decoded")
    # A key frame is coded afresh: against the frame before it, it differs by the codec's own noise even where nothing moves,
    # which would cut a dead stretch in two at every scene start and every 4 s. Those frames are left unmeasured.
    from tools import _cost
    keys = {round(pts * FPS) for pts, _, key in _cost.packets(mp4) if key}
    diffs = {k: f.get("YDIF", 0.0) for k, f in enumerate(frames) if k and k not in keys}
    return diffs, frames[0], len(frames), (v.get("width"), v.get("height")), float(info.get("format", {}).get("duration") or 0)


def layout_and_cost(html, chrome=None):
    """sheet.py on the built page (what `reely check` runs) → its layout.latest.json, plus the ✗ lines that are not layout findings."""
    cmd = [sys.executable, str(ROOT / "sheet.py"), str(html), "--no-live", "--bench", "1"] + (["--chrome", chrome] if chrome else [])
    path = Path(html).parent / "layout.latest.json"
    path.unlink(missing_ok=True)
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(ROOT))
    if not path.is_file():
        raise JudgeError("the layout QA (sheet.py) did not finish:\n  " + "\n  ".join((r.stderr or r.stdout).strip().splitlines()[-8:]))
    rep = json.loads(path.read_text(encoding="utf-8"))
    rep["failures"] = [ln.strip()[2:] for ln in r.stdout.splitlines() if ln.startswith("  ✗") and not ln.startswith("  ✗ layout:") and not ln.startswith("  ✗ frame:")]
    return rep


# What the page knows: the cuts, the words, every scene's pace and texture, the tension curve, the blocks timed to a
# word and when they arrive (blocks.js timing + entrance — the same arithmetic the frame uses), the title at the hook.
PAGE_JS = """([times, hook]) => {
  const n = Reel.SCENES, starts = Array.from(player.sceneStarts), meta = window.__VIDEO_META__ || {}, out = { starts, duration: player.duration };
  out.cuts = Array.from({ length: n }, (_, i) => { const tr = Reel.internals.transitionFor(i);
    return (i > 0 || (tr.intro !== false && (meta.loop !== 'on' || n > 1))) ? (tr.duration || 0) : 0; });
  out.words = Array.from({ length: n }, (_, i) => Reel.sceneWords(i).map(w => [w.w, +(w.t0 + starts[i]).toFixed(3), +(w.t1 + starts[i]).toFixed(3)]));
  const S = player.scenes;
  out.scenes = S.map(s => { const d = s.def || {}; return { say: d.say == null ? null : String(d.say), pace: d.pace == null ? null : d.pace,
    lead: d.lead == null ? null : d.lead, tail: d.tail == null ? null : d.tail, texture: d.texture == null ? null : (typeof d.texture === 'string' ? d.texture : 'window') }; });
  const T = Reel.texture, st = Reel.styles[meta.style] || {}, info = T.info();
  out.texture = Object.assign(info, { timed: info.split || info.driven || (st.texture ? st.texture.length > 1 : false) });
  out.holds = Reel.timewarp && Reel.timewarp.holds ? Reel.timewarp.holds() : [];   // declared holds: the `time` freezes
  out.moment = Reel.timewarp && Reel.timewarp.moment ? Reel.timewarp.moment() : null;   // the video's rewind moment
  out.mutes = ((Reel.audio && Reel.audio.session && Reel.audio.session.mutes) || []).filter(m => m.bus === 'master' || m.form || m.breath).map(m => [m.t0, m.t1]);   // declared silences: a mute of all, a form's silence before its drop, the breath before the peak
  out.tension = { active: !!(Reel.tension && Reel.tension.active && Reel.tension.active()), curve: times.map(t => (Reel.tension ? Reel.tension.at(t) : 0.5)) };
  const lvl = i => { const b = Reel.beats && Reel.beats[i]; return b && b.intensity != null ? +b.intensity : 0.5; };   // the director's arc: each scene's intensity, as the score plays it
  out.tension.arc = times.map(t => { let i = 0; while (i < n - 1 && t >= starts[i + 1]) i++; return lvl(i); });
  const L = player.layout(Math.min(hook, player.duration - 1e-3));
  out.title = (L.items || []).some(it => it.kind === 'title' && String(it.text || '').trim());
  const B = Reel.blocks, heads = /^@(start|end|beat|bar|half|onset|drop|section)\\b/;
  out.sync = [];
  S.forEach((sc, i) => (sc.blocks || []).forEach((spec, j) => {
    if (!spec || typeof spec.at !== 'string' || spec.land != null || spec.enter === 'none') return;
    const at = spec.at.trim();
    if (!at.startsWith('@') || heads.test(at)) return;
    const word = at.replace(/[+-]\\d+(\\.\\d+)?$/, '');      // the word itself, without the lead or lag the author gave it
    let w, T0, len;
    try { w = sc.at(word); T0 = B.timing(sc, spec).T; len = B.entrance(sc, Object.assign({}, spec, { stagger: 0 }), T0 + 1, false); } catch (e) { return; }
    if (!(T0 > -Infinity) || !isFinite(w)) return;
    out.sync.push({ scene: i + 1, block: j + 1, type: spec.type, at, word, wordT: +w.toFixed(3), arrives: +(T0 + len).toFixed(3), late: +(T0 + len - w).toFixed(3) });
  }));
  return out;
}"""


def directed(page, ks, fps=FPS):
    """The diff of frame k against frame k − 1 for every k in ks, drawn with the texture held still → {k: diff} (tools/_cost.measure)."""
    from tools import _cost
    ks = sorted(set(k for k in ks if k > 0))
    out = {}
    for c in range(0, len(ks), 240):  # a few hundred pairs per call: one evaluate stays short
        part = ks[c:c + 240]
        rows = _cost.measure(page, [[(k - 1) / fps, k / fps] for k in part], "static")
        for k, r in zip(part, [r for r in rows if "mad" in r]):
            out[k] = r["mad"]
    return out


def moving_scenes(texture):
    """Scenes whose texture pass moves (the frames then carry motion nobody directed): _cost.estimate's rule."""
    out = []
    for i, spec in enumerate(texture.get("scenes") or []):
        mode = spec.get("mode", texture.get("mode"))
        if (texture.get("timed") and mode in ("live", "accent")) or (texture.get("driven") and mode != "off"):
            out.append(i)
    return out


def collect(p, bar, n_frames, file_diffs=None, loop=False, out=None, say=print):
    """
    What only the page knows, from Player `p` (a page drawn at the proxy's scale) → (facts, {k: directed diff}, loop
    report | None). `file_diffs` (the file's own YDIF per frame) is kept where the texture holds still; where it moves —
    or for every frame when there is no file — the pairs are drawn again with the texture held still.
    """
    hook = bar["measures"]["hook"]["seconds"]
    D = p.duration
    step = bar["measures"]["tension"]["step"]
    times = [round(k * step, 6) for k in range(int((D - 1 / FPS) / step) + 1)]
    facts = p.eval(PAGE_JS, [times, hook])
    facts["times"] = times
    from tools import pacing
    facts["items"] = p.eval(pacing.LATE_JS)  # when every block item lands: the sync measure's warnings
    from tools import realism
    facts["shots"] = p.eval(realism.SHOTS_JS)  # every scene's shot (realistic) and 2D camera move: the taste measure
    diffs = dict(file_diffs or {})
    bounds = [round(s * FPS) for s in facts["starts"][:-1]] + [n_frames]  # player.sceneStarts ends with the video's end
    moving = moving_scenes(facts["texture"]) if file_diffs is not None else list(range(len(facts["starts"]) - 1))
    hook_end = round(hook * FPS)
    ks = []
    for i in moving:  # these scenes' frames are measured on the page alone: every pair (no file), else every third and the whole hook
        a, b = max(1, bounds[i]), min(bounds[i + 1], n_frames)
        ks += list(range(a, b)) if file_diffs is None else list(range(a, b, SAMPLE_STEP)) + list(range(a, min(b, hook_end)))
        for k in range(a, b):
            diffs.pop(k, None)
    if ks:
        say(f"  the page measures {len(set(ks))} frame pairs with the texture held still"
            + (f" (scene(s) {', '.join(str(i + 1) for i in moving)}: the texture moves there)" if file_diffs is not None else ""))
        diffs.update(directed(p.page, ks))
    looprep = None
    if loop:
        from tools import loopqa
        looprep = loopqa.measure(p, {"scene": str(p.html), "fps": FPS, "errors": [], "warnings": []}, out=out)
    if designed_curve(facts, bar["measures"]["tension"])[0] is not None and not bar["measures"]["tension"].get("off"):  # the level of what the curve shapes: the mix less its voice
        from tools import mixqa, tension as tn
        sr, mix = p.audio()
        _, voice = p.audio({"stem": "voice"})
        n = min(len(mix), len(voice))
        facts["scoreDb"] = tn.loudness(mix[:n] - voice[:n], sr, times)
        tz = facts.get("tension") or {}
        vc = bar["measures"].get("voice") or {}
        if tz.get("active") and p.eval("() => !!((window.__VIDEO_META__ || {}).narration)") and not vc.get("off") and max(tz["curve"]) >= vc.get("peak", 0.75):
            words = [(float(w[1]), float(w[2])) for ws in facts["words"] for w in ws]
            facts["voiceMargin"] = mixqa.peak_margin(voice[:n], mix[:n] - voice[:n], sr, (list(times), list(tz["curve"])), words=words or None, peak=vc.get("peak", 0.75))
    et = bar["measures"].get("eyetrace") or {}
    if et and not et.get("off") and record_frame(p.html) == (1080, 1920):  # the gaze model is calibrated on the 9:16 frame
        from tools import eyetrace
        facts["eyetrace"] = eyetrace.measure(p, et["fps"] or eyetrace.FPS, et["jump"])
    elif et and not et.get("off"):
        facts["eyetrace"] = {"skip": "n/a — the gaze model is calibrated on the 9:16 frame (//@aspect)"}
    fl = bar["measures"].get("fill") or {}
    if fl and not fl.get("off"):  # the frame fill (tools/framefill.py): a 2D video's composition; the realistic shot is its own picture
        if (p.eval("() => (window.__VIDEO_META__ || {}).style || ''") or "") == "realistic":
            facts["fill"] = {"skip": "n/a — a realistic shot fills the frame by itself"}
        else:
            from tools import framefill
            facts["fill"] = framefill.measure(p)
    if p.errors:
        raise JudgeError(f"page error while measuring: {p.errors[0][:300]}")
    return facts, diffs, looprep


def record_frame(html):
    import record
    return tuple(record.frame_of(html))


def page_inputs(html, bar, n_frames, file_diffs=None, chrome=None, loop=False, out=None, say=print):
    """Open the built page at the proxy's scale (record.py's open_player) and collect() from it."""
    import record
    from playwright.sync_api import sync_playwright
    from tools._harness import Player
    with sync_playwright() as pw:
        br = record.launch(pw, chrome)
        try:
            fw, fh = record.frame_of(html)  # the page's own frame (//@aspect)
            size = (round(fw * record.PROXY_SCALE), round(fh * record.PROXY_SCALE))
            page, errs = record.open_player(br, html, "draft", size)
            return collect(Player(page, errs, html), bar, n_frames, file_diffs, loop, out, say)
        finally:
            br.close()


def designed_curve(facts, cfg):
    """
    The tension the video was designed to have → (values at facts['times'] | None, source): the video's tension curve
    ('curve'), else — when the bar's `arc` is on and the director's per-scene intensities are not all one level — the
    director's arc ('arc'), else None (tension does not apply).
    """
    t = facts.get("tension") or {}
    if t.get("active"):
        return t["curve"], "curve"
    arc = t.get("arc")
    if cfg.get("arc") and arc and max(arc) - min(arc) > 1e-6:
        return arc, "arc"
    return None, None


def measured_curve(times, val, has, curve, fps=FPS, score_db=None, parts=False, mutes=()):
    """
    tools/tension.py's measured tension on judge's inputs: motion (window means at each time) and loudness, each spread and
    smoothed, averaged. The loudness is `score_db` (the mix less its voice stem, at each time) when the page measured it,
    else the file's momentary loudness — read through the declared silences (`mutes`: tension.bridge). `parts`: →
    (measured, motion, loudness | None).
    """
    import numpy as np
    from tools import tension as tn
    step = times[1] - times[0] if len(times) > 1 else 0.5
    w = max(1, round(step * fps))
    means = window_means(val, has, w)
    mot = [float(means[min(len(means) - 1, round(t * fps))]) if len(means) else 0.0 for t in times]
    mot = [0.0 if m != m else m for m in mot]
    motion = tn.smooth(tn.spread(mot), step)
    loud = None
    if score_db is not None and len(score_db) == len(times):
        loud = tn.smooth(tn.spread(list(tn.bridge(times, score_db, mutes))), step)
    elif curve and curve.get("t"):
        ct, M = np.array(curve["t"]), np.array(curve["M"])
        loud = tn.smooth(tn.spread(list(tn.bridge(times, [float(M[np.argmin(np.abs(ct - t))]) for t in times], mutes))), step)
    measured = (motion + loud) / 2 if loud is not None else motion
    return (measured, motion, loud) if parts else measured


def tension_measure(times, designed, source, val, has, curve, score_db, starts, cfg, mutes=()):
    """m_tension on the measured curve, with the curve's two halves (motion, loudness) kept for `reely tension`'s plot."""
    if designed is None:
        return m_tension(times, None, None, starts, cfg)
    measured, motion, loud = measured_curve(times, val, has, curve, score_db=score_db, parts=True, mutes=mutes)
    m = m_tension(times, designed, measured, starts, cfg, source)
    m["curves"]["motion"] = [round(float(x), 3) for x in motion]
    m["curves"]["loudness"] = None if loud is None else [round(float(x), 3) for x in loud]
    m["curves"]["voice"] = score_db is None  # True: the loudness half is the whole mix (the page could not take the voice out)
    return m


def wall_lanes(m, times, designed, starts):
    """A loudness wall in a video with a tension curve: the mechanical fix `reely perfect` makes is the whole mix moving a
    little with the curve (mix.lanes.master, perfect.MASTER_LOW … MASTER_HIGH dB) — the music's own lane alone moves a
    voiced mix by a LU or two, the voice holds the short-term level still."""
    if m.get("id") != "loudness" or m.get("pass") is not False or designed is None:
        return
    if not any("a wall" in (w.get("what") or "") for w in m.get("where") or []):
        return
    from tools import perfect
    keys = perfect.lane_keys(list(times), [float(x) for x in designed], list(starts), perfect.MASTER_LOW, perfect.MASTER_HIGH)
    if keys:
        m.setdefault("findings", []).append({"kind": "lanes", "message": f"a wall: the short-term loudness moves only {m.get('value') or 0:.1f} LU — the voice holds it",
                                             "fix": {"type": "lanes", "bus": "master", "keys": keys}})


def measure_all(facts, diffs, n, frame0, curve, layout, looprep, meta, bar):
    """Every measure of the bar on the collected inputs → [measure] in the bar's order."""
    import qa
    starts = list(facts["starts"])  # the scenes' starts and the end
    D = facts["duration"]
    val, has = samples(n, diffs)
    scenes = [{"start": starts[i], "end": starts[i + 1], "cut": facts["cuts"][i], "words": facts["words"][i]} for i in range(len(starts) - 1)]
    first = next((ws[0][1] for ws in facts["words"] if ws), None)
    target = float(meta.get("loudness") or qa.TARGET_LUFS)
    cfg = bar["measures"]
    designed, source = designed_curve(facts, cfg["tension"])
    times = facts["times"]
    measures = [
        m_hook(val, has, frame0, facts["title"], first, FPS, cfg["hook"]),
        m_motion(val, has, FPS, starts, cfg["motion"], facts.get("holds"), calm_spans(times, designed if source == "curve" else None, cfg["motion"].get("calm"))),
        m_dead_air(scenes, starts, cfg["deadAir"], list(facts.get("holds") or []) + list(facts.get("mutes") or [])),
        m_cost((layout or {}).get("cost"), starts, cfg["cost"], facts.get("fileCost")),
        m_loop(looprep, cfg["loop"]),
        m_loudness(curve, target, D, starts, cfg["loudness"], facts.get("mutes")),
        m_layout(layout, starts, cfg["layout"]),
        tension_measure(times, designed, source, val, has, curve, facts.get("scoreDb"), starts, cfg["tension"], facts.get("mutes") or ()),
        m_voice(facts.get("voiceMargin"), cfg["voice"]),
        m_sync(facts["sync"], starts, cfg["sync"], facts.get("items")),
        m_eyetrace(facts.get("eyetrace"), cfg["eyetrace"]),
        m_rewind(facts.get("moment"), val, has, curve, facts.get("holds"), facts.get("mutes"), starts, FPS, cfg["rewind"]),
        m_taste(starts, facts.get("shots"), meta.get("style"), cfg["taste"], narrated=bool(meta.get("narration"))),
        m_fill(facts.get("fill"), cfg["fill"], starts),
        m_realism(facts.get("realism"), cfg["realism"], starts),
    ]
    wall_lanes(next(m for m in measures if m["id"] == "loudness"), times, designed if source == "curve" else None, starts)
    return [m if not cfg[m["id"]]["off"] else skipped(m["id"], cfg[m["id"]], "not judged — the bar leaves it out") for m in measures]


def fix_all(measures, scene, facts, meta, bar):
    """A fix for every failed measure (tools/_fixes.py): its instruction line and, where the file can say it, a diff."""
    from tools import _fixes, perfect
    scene = Path(scene)
    try:
        src = scene.read_text(encoding="utf-8")
    except OSError:
        src = None
    designed, _ = designed_curve(facts, bar["measures"]["tension"])
    ctx = {"src": src, "name": scene.name, "scene": str(scene), "says": [s.get("say") for s in facts.get("scenes") or []], "scenes": facts.get("scenes"),
           "shots": facts.get("shots"), "style": meta.get("style"), "starts": facts["starts"],
           "lanes": perfect.lane_keys(facts["times"], designed, list(facts["starts"])) if designed is not None else None}
    return _fixes.attach(measures, ctx)


def predict_retention(facts, diffs, n, measures, bar):
    """tools/retention.py's heuristic curve from what was measured: the hook, the motion per second, the silences in the
    voice, the cuts and the designed tension."""
    from tools import retention as RT
    starts = list(facts["starts"])
    D = facts["duration"]
    val, has = samples(n, diffs)
    motion = RT.per_second([(k / FPS, float(val[k])) for k in range(1, n) if has[k]], D)
    hk = next((m for m in measures if m["id"] == "hook"), None)
    checks = (hk or {}).get("findings") or []
    end = min(n, round(1.5 * FPS))
    opening = [float(val[k]) for k in range(1, end) if has[k]]
    hook = RT.hook_strength(sum(1 for c in checks if c.get("pass")), len(checks), sum(opening) / len(opening) if opening else 0.0)
    scenes = [{"start": starts[i], "end": starts[i + 1], "cut": facts["cuts"][i], "words": facts["words"][i]} for i in range(len(starts) - 1)]
    gaps = [(g["from"], g["to"]) for g in voice_gaps(scenes, {"seconds": 0.6, "endHold": bar["measures"]["deadAir"].get("endHold", 1.5)})]
    designed, _ = designed_curve(facts, bar["measures"]["tension"])
    tension = RT.per_second(list(zip(facts["times"], designed)), D) if designed is not None else None
    return RT.model(D, starts, motion, hook, gaps, tension)


# ── the run ────────────────────────────────────────────────────────────────
def judge(scene, bar=None, proxy=None, render=True, out=None, chrome=None, workers=2, fresh=False, say=print, aspect=None, analytics=True, source="auto"):
    """
    Build, make sure there is a proxy of this build (or take `proxy`), measure, score → the report (also written to
    out/<name>/judge.latest.json). Raises JudgeError when the video cannot be judged. `aspect`: the scene file in another
    frame (`--aspect 16:9`: its own build folder). `analytics`: True reads videos/.analytics.json (a path: that file;
    False: none) and reweights the bar by what kept viewers watching (tools/analytics.py) — no file, the bar as written.
    """
    import build as builder
    import qa
    scene = Path(scene)
    if not scene.is_file():
        raise JudgeError(f"no such file {scene}")
    bar = bar if isinstance(bar, dict) else load_bar(bar)
    moved = None
    if analytics:
        from tools import analytics as _an
        try:
            bar, moved = _an.reweight(bar, _an.load(None if analytics is True else analytics))
        except _an.AnalyticsError as e:
            raise JudgeError(str(e))
    try:
        html = Path(builder.build(scene, quiet=True, aspect_override=aspect))
    except builder.BuildError as e:
        probs = e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]
        err = JudgeError("the video does not build:\n  " + "\n  ".join(probs))
        err.problems = probs
        raise err
    outdir = Path(out) if out else html.parent
    outdir.mkdir(parents=True, exist_ok=True)
    page_sha = sha1(html)
    meta = qa.read_meta(html)
    starts = qa.scene_starts(meta)
    D = starts[-1]
    # the file
    if source not in SOURCES:
        raise JudgeError(f"--source must be one of {', '.join(SOURCES)} (got {source!r})")
    if proxy:
        mp4, kind, why = Path(proxy), "given", "named on the command line"
        if not mp4.is_file():
            raise JudgeError(f"--proxy: no such file {mp4}")
    else:
        # the file the viewer gets, when there is one of exactly this build: nothing is drawn again for it
        mp4, kind, why = choose_file(html, source)
        if kind is None:
            if not render:
                raise JudgeError(f"{mp4} is missing or was rendered from another build — `reely render {scene} --proxy` (or drop --no-render)")
            say(f"  rendering the proxy ({why})")
            mp4, kind, why = render_proxy(html, workers, chrome, say), "proxy", "rendered now from this build"
    diffs, frame0, n, size, fdur = file_motion(mp4)
    full_size = max(size or (0, 0)) > max(PROXY_SIZE) + 40
    judged = {"file": str(mp4), "kind": kind, "why": why, "size": list(size), "measuredAt": list(PROXY_SIZE) if (size and size[1] > size[0]) else [round(size[0] / 2), round(size[1] / 2)] if full_size else list(size),
              "cost": "the file's packets" if full_size else "the estimate (reely check)"}
    if kind != "proxy":
        say(f"  judging {KIND[kind]} {mp4.name} ({size[0]}×{size[1]}; {why}): frames measured at {judged['measuredAt'][0]}×{judged['measuredAt'][1]}, "
            f"{'the cost from its packets' if full_size else 'the cost estimated'} — no proxy is rendered")
    if abs(fdur - D) > 0.1:
        raise JudgeError(f"{mp4} lasts {fdur:.2f} s but the build is {D:.2f} s long — it is not this build: `reely render {scene} --proxy`")
    curve = qa.loudness_curve(mp4)
    # the layout QA and the cost estimate: reused while the build is the same
    prev = outdir / "judge.latest.json"
    layout = None
    if not fresh and prev.is_file():
        try:
            old = json.loads(prev.read_text(encoding="utf-8"))
            if old.get("page") == page_sha and isinstance(old.get("inputs", {}).get("layout"), dict):
                layout = old["inputs"]["layout"]
                say("  layout QA and cost estimate: reused (the build has not changed since the last judge)")
        except ValueError:
            pass
    if layout is None:
        say("  layout QA and cost estimate (sheet.py) …")
        layout = layout_and_cost(html, chrome)
    facts, dd, looprep = page_inputs(html, bar, n, diffs, chrome, meta.get("loop") == "on", outdir, say)
    if full_size:  # a full-size file says what it really costs: its packets against //@deliver (tools/_cost.measure_file)
        from tools import _cost
        facts["fileCost"] = _cost.measure_file(mp4, starts, meta=meta)
    rc = bar["measures"]["realism"]
    if meta.get("style") == "realistic" and record_frame(html) != (1080, 1920):
        facts["realism"] = {"skip": "n/a — the realism grade is calibrated on the 9:16 frame (//@aspect)"}
    elif meta.get("style") == "realistic" and not rc.get("off"):  # the people of a realistic video, at full size and quality
        from tools import realism
        try:
            facts["realism"] = realism.measure(html, {"closeEye": rc["closeEye"], "midEye": rc["midEye"]}, chrome, say=say, most=int(rc["frames"]))
        except RuntimeError as e:
            raise JudgeError(str(e))
    measures = measure_all(facts, dd, n, frame0, curve, layout, looprep, meta, bar)
    score, passes, failed = verdict(measures, bar)
    fix_all(measures, scene, facts, meta, bar)
    retention = predict_retention(facts, dd, n, measures, bar)
    if retention:
        from tools import retention as RT
        retention["plot"] = str(RT.plot(outdir / "retention.latest.png", retention, facts["starts"], f"predicted retention · {scene.name}"))
    report = {"format": "reely-judge/1", "scene": str(scene), "page": page_sha, "proxy": str(mp4), "judged": judged, "size": list(size), "duration": D, "bar": bar["path"],
              "barScore": bar["score"], "score": score, "pass": passes, "failed": failed, "tension": tension_part(measures), "measures": measures,
              "retention": retention,
              "scenes": facts["scenes"], "starts": starts, **({"analytics": moved} if moved else {}),
              "inputs": {"layout": {k: layout.get(k) for k in ("errors", "findings", "brokenFrames", "cost", "failures")}, "frames": n,
                         "loudness": {"I": curve.get("I"), "TP": curve.get("TP")}}}
    (outdir / "judge.latest.json").write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding="utf-8")
    report["path"] = str(outdir / "judge.latest.json")
    return report


def say_report(rep, say=print):
    """The report as `reely judge` prints it: one line per measure, where the failing ones fail, the verdict."""
    jd = rep.get("judged") or {}
    say(f"judge · {rep['scene']} · {Path(rep['proxy']).name} ({rep['size'][0]}×{rep['size'][1]}, {rep['duration']:.2f} s"
        + (f", {KIND.get(jd.get('kind'), jd.get('kind'))}" if jd.get("kind") else "") + f") · bar {Path(rep['bar']).name}")
    for m in rep["measures"]:
        say(line(m))
        if m["pass"] is False:
            for w in m["where"][:5]:
                say(f"      {at_text(w) if w.get('scene') else 'the whole video'} — {w.get('what', '')}")
            if len(m["where"]) > 5:
                say(f"      … and {len(m['where']) - 5} more (judge.latest.json)")
            fx = m.get("fix")
            if fx:
                say(f"      → fix: {fx['text']}")
                for ln in (fx.get("diff") or "").rstrip("\n").splitlines():
                    say(f"        {ln}")
            elif m.get("advice"):
                say(f"      → {m['advice']}")
        for w in m.get("warnings") or []:
            say(f"      ! {w.get('what', '')}")
    tp = rep.get("tension")
    if tp:
        say(f"  tension component: {tp['points']:.1f} of {tp['of']:.1f} points ({SOURCE[tp['source']]}, r {tp['r']:.2f}) · "
            f"without it {tp['without']:.0f} → it moves the score {tp['moved']:+.1f}")
    an = rep.get("analytics")
    if an and an.get("moved"):
        say(f"  analytics ({an['videos']} videos): weights moved by retention — " + " · ".join(f"{k} {v['from']:g}→{v['to']:g} (r {v['r']:+.2f}, n {v['n']})" for k, v in an["moved"].items()))
    if rep.get("retention"):
        from tools import retention as RT
        say("  " + RT.summary(rep["retention"]) + (f" → {Path(rep['retention']['plot']).name}" if rep["retention"].get("plot") else ""))
    req = ", ".join(LABEL[f] for f in rep["failed"])
    say(f"score {rep['score']:.0f}/100 (the bar: {rep['barScore']:.0f}) · " + ("✓ clears the bar" if rep["pass"] else "✗ below the bar" + (f" — required: {req}" if req else "")))
    say(f"  → {rep['path']}")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely judge", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("scene", help="a scene file")
    ap.add_argument("--proxy", "--file", dest="proxy", help="judge this mp4 (a proxy, a full record or a delivery file) instead of the one --source picks")
    ap.add_argument("--source", default="auto", choices=SOURCES,
                    help="which file of this build: auto (default: the delivery file of the current record, else the full record, else the proxy) · delivery · record · proxy")
    ap.add_argument("--bar", help=f"the bar: a JSON file of thresholds (default {BAR.name})")
    ap.add_argument("--no-render", action="store_true", help="do not render a missing or stale proxy: fail instead")
    ap.add_argument("--fresh", action="store_true", help="run the layout QA again even when the build has not changed")
    ap.add_argument("--workers", type=int, default=2, help="browsers for the proxy render (default 2)")
    ap.add_argument("--out", help="where judge.latest.json goes (default: out/<name>/)")
    ap.add_argument("--json", action="store_true", help="print the report as JSON instead of the lines")
    ap.add_argument("--chrome", help="the Chromium to use (default: $REELY_CHROME, then record.py's search)")
    ap.add_argument("--aspect", help="judge the scene file in another frame: 9:16 · 16:9 · 1:1 (its own build: out/<name>-16x9/)")
    ap.add_argument("--analytics", help="reweight the bar by this analytics file (default: videos/.analytics.json when there is one)")
    ap.add_argument("--no-analytics", action="store_true", help="the bar as written, whatever the analytics say")
    a = ap.parse_args(argv)
    try:
        import build as builder
        builder.console()
    except Exception:  # noqa: BLE001
        pass
    quiet = (lambda s: None) if a.json else print
    try:
        rep = judge(a.scene, a.bar, a.proxy, not a.no_render, a.out, a.chrome, a.workers, a.fresh, quiet, a.aspect,
                    False if a.no_analytics else (a.analytics or True), a.source)
    except JudgeError as e:
        print(f"reely judge: {e}", file=sys.stderr)
        return 2
    if a.json:
        print(json.dumps(rep, indent=1, ensure_ascii=False))
    else:
        say_report(rep)
    return 0 if rep["pass"] else 1


if __name__ == "__main__":
    sys.exit(main())
