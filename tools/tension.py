#!/usr/bin/env python3
"""
tension.py — `reely tension`: the tension the video was designed to have against the tension it shows.

    reely tension videos/x.scene.js            → out/<name>/tension.latest.png + tension.latest.json, and where the two part
    reely tension videos/x.scene.js --step 0.25   sample the picture every 0.25 s (default 0.5)
    reely tension videos/x.scene.js --no-audio    the picture only

The DESIGNED curve is the video's `tension` (modules/tension.js: Reel.tension.at). The MEASURED one is what a viewer gets:
  motion     how much the picture changes from one frame to the next (the mean absolute luma difference of adjacent
             frames, measured by the encoding-cost sampler, tools/_cost.py), every --step seconds
  loudness   the short-term level of what the curve shapes: the bounced mix without the narrator (the mix less its voice
             stem — the score, the effects and the beds; RMS over 0.4 s, dBFS). The voice is left out because nothing
             in the curve drives it: a narrator who talks evenly would flatten every arc. --with-voice measures the mix
each spread onto 0…1 between its own quiet (10th percentile) and loud (95th) end, smoothed over a second; the measured
tension is their mean. Where the two curves are more than 0.35 apart for a second or more the tool says so, scene and
time, and what the scene would need: a designed peak that is still and quiet, or a designed calm that is busy and loud.
A video without a curve gets the measured one alone (a picture of its shape, no findings).

Exit codes: 0 measured (disagreements are findings, not failures) · 2 cannot run (no such file, the video does not build).
"""
import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "the designed tension curve against the measured one (motion + loudness) → out/<name>/tension.latest.png, and where they part"

FPS = 24
APART = 0.35  # designed and measured further apart than this …
LASTING = 1.0  # … for this long is a finding (seconds)
WINDOW = 0.4  # seconds of mix per loudness reading


# ── pure functions (tests/unit/tension_test.py) ────────────────────────────
def spread(values, lo_pct=10, hi_pct=95):
    """Values → 0…1 between their lo_pct and hi_pct percentiles (all 0 when they do not vary)."""
    import numpy as np
    v = np.asarray(values, dtype=np.float64)
    if not len(v):
        return v
    lo, hi = np.percentile(v, lo_pct), np.percentile(v, hi_pct)
    return np.clip((v - lo) / (hi - lo), 0, 1) if hi - lo > 1e-9 else np.zeros_like(v)


def smooth(values, step, seconds=1.0):
    """A centred moving mean over `seconds` of samples taken every `step` seconds."""
    import numpy as np
    v = np.asarray(values, dtype=np.float64)
    k = max(1, int(round(seconds / step)))
    if k <= 1 or len(v) < 2:
        return v
    pad = np.pad(v, (k // 2, k - 1 - k // 2), mode="edge")
    return np.convolve(pad, np.ones(k) / k, mode="valid")


def loudness(x, sr, times, window=WINDOW):
    """Short-term RMS (dBFS) of samples x [n, ch] around each time."""
    import numpy as np
    mono = x.mean(axis=1) if x.ndim == 2 else x
    out = []
    for t in times:
        a, b = max(0, int((t - window / 2) * sr)), min(len(mono), int((t + window / 2) * sr))
        v = float(np.sqrt(np.mean(np.square(mono[a:b], dtype=np.float64)))) if b > a else 0.0
        out.append(20 * np.log10(v) if v > 1e-7 else -140.0)
    return out


def score_db(p, times):
    """The short-term level (dBFS) of what the tension curve shapes, at each time: the mix less its voice stem."""
    sr, mix = p.audio()
    _, voice = p.audio({"stem": "voice"})
    n = min(len(mix), len(voice))
    return loudness(mix[:n] - voice[:n], sr, times)


def disagreements(times, designed, measured, starts, apart=APART, lasting=LASTING):
    """
    Spans where |designed − measured| > apart for at least `lasting` seconds → [{ from, to, scene, designed, measured,
    side: 'under' (the video shows less than designed) | 'over' }]. `starts`: the scenes' start times (and the end).
    """
    out, k, n = [], 0, len(times)
    step = times[1] - times[0] if n > 1 else 1.0
    while k < n:
        d = measured[k] - designed[k]
        if abs(d) <= apart:
            k += 1
            continue
        side, e = ("over" if d > 0 else "under"), k
        while e < n and abs(measured[e] - designed[e]) > apart and (measured[e] > designed[e]) == (side == "over"):
            e += 1
        a, b = times[k], times[e - 1] + step
        if b - a >= lasting - 1e-9:
            mid = (a + b) / 2
            scene = max(i for i, s in enumerate(starts[:-1]) if s <= mid + 1e-9) + 1
            out.append({"from": round(a, 3), "to": round(min(b, starts[-1]), 3), "scene": scene, "side": side,
                        "designed": round(sum(designed[k:e]) / (e - k), 2), "measured": round(sum(measured[k:e]) / (e - k), 2)})
        k = e
    return out


def advice(d):
    """One line per disagreement, with what the scene needs."""
    where = f"{d['from']:.1f}–{d['to']:.1f} s (scene {d['scene']})"
    if d["side"] == "under":
        return (f"{where}: designed {d['designed']}, shows {d['measured']} — the picture and the sound are calmer than the curve asks: "
                f"give scene {d['scene']} motion (a camera move, a block that enters on a word, a pulse) or let the music lift there")
    return (f"{where}: designed {d['designed']}, shows {d['measured']} — busier and louder than the curve asks: hold scene {d['scene']} "
            f"still (camera: 'static', blocks present with at: 0), or lower the music there (mix.lanes)")


# ── the run ────────────────────────────────────────────────────────────────
def plot(path, times, designed, measured, motion, loud, starts, found, title):
    """The curves over the video, scenes marked, disagreements shaded."""
    from PIL import Image, ImageDraw, ImageFont
    W, Hh, L, R, T, B = 1400, 560, 70, 30, 60, 70
    im = Image.new("RGB", (W, Hh), "#14161f")
    d = ImageDraw.Draw(im)
    try:
        font = ImageFont.load_default(size=18)
    except TypeError:  # Pillow < 10.1
        font = ImageFont.load_default()
    D = starts[-1] or 1.0
    X = lambda t: L + (W - L - R) * t / D  # noqa: E731
    Y = lambda v: T + (Hh - T - B) * (1 - v)  # noqa: E731
    for f in found:
        d.rectangle([X(f["from"]), T, X(f["to"]), Hh - B], fill="#3a1f26")
    for v in (0, 0.25, 0.5, 0.75, 1):
        d.line([L, Y(v), W - R, Y(v)], fill="#2a2d3a")
        d.text((L - 44, Y(v) - 9), f"{v:.2f}", fill="#8a8fa3", font=font)
    for i, s in enumerate(starts[:-1]):
        d.line([X(s), T, X(s), Hh - B], fill="#3b3f52")
        d.text((X(s) + 4, Hh - B + 8), f"S{i + 1}", fill="#8a8fa3", font=font)
    d.text((L, Hh - 30), f"0 … {D:.1f} s", fill="#8a8fa3", font=font)

    def line(vals, colour, width):
        if vals is not None and len(vals) > 1:
            d.line([(X(t), Y(v)) for t, v in zip(times, vals)], fill=colour, width=width)
    line(motion, "#4aa3ff", 2)
    line(loud, "#ff6fa8", 2)
    line(measured, "#f4f4f4", 4)
    line(designed, "#ffd84d", 5)
    d.text((L, 16), title, fill="#f4f4f4", font=font)
    x = W - R - 640
    for name, colour in (("designed", "#ffd84d"), ("measured", "#f4f4f4"), ("motion", "#4aa3ff"), ("loudness", "#ff6fa8")):
        d.rectangle([x, 22, x + 22, 30], fill=colour)
        d.text((x + 28, 16), name, fill="#c9ccd8", font=font)
        x += 160
    im.save(path)


def run(a):
    import numpy as np
    import build as builder
    import record
    from playwright.sync_api import sync_playwright
    from tools import _cost
    from tools._harness import Player, read_wav
    scene = Path(a.scene)
    if not scene.is_file():
        print(f"reely tension: no such file {a.scene}", file=sys.stderr)
        return 2
    try:
        html = builder.build(scene, quiet=True)
    except builder.BuildError as e:
        probs = e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]
        print("reely tension: the video does not build:\n  " + "\n  ".join(probs), file=sys.stderr)
        return 2
    out = Path(a.out) if a.out else Path(html).parent
    out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        br = record.launch(pw, a.chrome)
        try:
            page, errs = record.open_player(br, html, "auto")
            p = Player(page, errs, html)
            D, starts = p.duration, list(p.starts)
            times = [round(k * a.step, 6) for k in range(int((D - 1 / FPS) / a.step) + 1)]
            info = p.eval("ts => ({ active: !!(Reel.tension && Reel.tension.active()), curve: ts.map(t => Reel.tension ? Reel.tension.at(t) : 0.5),"
                          " spec: Reel._video.tension == null ? null : Reel._video.tension })", times)
            rows = _cost.measure(page, [[t, t + 1 / FPS] for t in times])
            mads = [r["mad"] for r in rows if "mad" in r]
            db = None
            if not a.no_audio:
                if a.with_voice:
                    _, data = p.audio_bytes()
                    sr, x = read_wav(data)
                    db = loudness(x, sr, times)
                else:
                    db = score_db(p, times)
            if p.errors:
                raise RuntimeError(p.errors[0][:300])
        finally:
            br.close()
    motion = smooth(spread(mads), a.step)
    loud = smooth(spread(db), a.step) if db is not None else None
    measured = (motion + loud) / 2 if loud is not None else motion
    designed = np.array(info["curve"]) if info["active"] else None
    found = disagreements(times, list(designed), list(measured), starts + [D]) if designed is not None else []
    name = re.sub(r"\.scene$", "", scene.stem)
    spec = info["spec"]
    label = (f"'{spec}'" if isinstance(spec, str) else "points" if spec is not None else "per-scene levels") if info["active"] else "no curve"
    title = f"{name} · designed: {label} · measured: motion{'' if a.no_audio else ' + loudness' + ('' if a.with_voice else ' (no voice)')} · every {a.step:g} s"
    png = out / "tension.latest.png"
    plot(png, times, designed, measured, motion, loud, starts + [D], found, title)
    rnd = lambda v: None if v is None else [round(float(x), 3) for x in v]  # noqa: E731
    report = {"scene": str(scene), "duration": D, "step": a.step, "designed": rnd(designed), "measured": rnd(measured), "motion": rnd(motion),
              "loudness": rnd(loud), "mad": [round(m, 3) for m in mads], "db": None if db is None else [round(v, 2) for v in db],
              "times": times, "disagreements": found, "active": info["active"]}
    (out / "tension.latest.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    print(f"tension · {scene} · {title.split(' · ', 1)[1]}")
    if designed is None:
        print("  ! no tension curve: the measured one alone — add `tension: 'rise-break-release'` (or points) next to `scenes` to design one")
    elif not found:
        r = float(np.corrcoef(designed, measured)[0, 1]) if np.std(designed) > 1e-9 and np.std(measured) > 1e-9 else 0.0
        print(f"  ✓ the video follows its curve (never more than {APART} apart for {LASTING:g} s; correlation {r:.2f})")
    for f in found:
        print(f"  ✗ {advice(f)}")
    print(f"  → {png} · {out / 'tension.latest.json'}")
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely tension", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("scene", help="a scene file")
    ap.add_argument("--step", type=float, default=0.5, help="seconds between the motion samples (default 0.5)")
    ap.add_argument("--no-audio", action="store_true", help="the picture only: no bounce")
    ap.add_argument("--with-voice", action="store_true", help="measure the loudness of the whole mix, narrator included (default: the mix less its voice stem)")
    ap.add_argument("--out", help="where tension.latest.png and tension.latest.json go (default: out/<name>/)")
    ap.add_argument("--chrome", help="the Chromium to use (default: $REELY_CHROME, then record.py's search)")
    a = ap.parse_args(argv)
    if not 0.05 <= a.step <= 5:
        print("reely tension: --step is seconds, 0.05…5", file=sys.stderr)
        return 2
    try:
        import build as builder
        builder.console()
    except Exception:  # noqa: BLE001
        pass
    return run(a)


if __name__ == "__main__":
    sys.exit(main())
