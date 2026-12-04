#!/usr/bin/env python3
"""
loopqa.py — `reely loopqa`: the seam of a //@loop on video, measured on its pixels and its sound.

    reely loopqa videos/x.scene.js              build, open, measure → out/<name>/loopqa.latest.json + loopqa.seam.png
    reely loopqa videos/x.scene.js --no-audio   the picture only (no bounce)
    reely loopqa videos/x.scene.js --pairs 96   sample more adjacent frames for the median step (default 48)

A loop is judged where it wraps. D is the video's length, f the frame rate (24):

  seam      frame(D) against frame(0): the frame after the last one IS the first one, so they must be identical
            (a wrap that is a hard cut — scene 1 with transition { type: 'cut' } or { intro: false } — skips this: its
            frame 0 is a new picture by design)
  step      the change from the last frame, frame(D − 1/f), to frame(0) against what the video does elsewhere (mean absolute
            difference over RGB, 0…255): at most the largest of 1.5 × the median adjacent step, the step at another cut
            (with several scenes the wrap is a transition from the last scene into the first, like every other cut) and
            the step on another beat line of the first or the last scene (a pulse jumps on every beat, the wrap's too). A hard-cut wrap: at most the
            largest step at another cut of the video (with no other cut: the median rule)
  audio     the sample step across the wrap (the bounce's last sample of the video → its first) against the largest
            step within 50 ms on either side of it: no larger (a click otherwise). The level either side of the wrap
            (50 ms RMS) is compared too: more than 6 dB apart is a warning (a fade at the end of the sound). When the
            sound engine folds its loop bounce (audio.js, //@loop on), its own measurement of that bounce is the verdict
            (Reel.audio.seam(): the click, a level jump over 6 dB between the last and first 100 ms, a dip at the wrap).
  layers    Reel.loop.audit(): every layer that does not close its cycle (the frame count, the video's camera, the
            tracks, the beat grid, the narration's dead air across the wrap, a moving texture) — warnings, by name.
            When the seam or the step fails, the frame is measured again with the texture held still and the tracks
            hidden, and the layer whose removal closes the seam is named.

Exit codes: 0 the seam passes (warnings may remain) · 1 a measurement failed · 2 cannot run (not a loop, build errors).
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "a //@loop on video's seam: frame(D) vs frame(0), the step over the wrap, the sound across it, every layer that does not close"

FPS = 24
STEP_RATIO = 1.5  # the wrap's step may be at most this × the median adjacent step
SEAM_MEAN = 0.01  # frame(D) vs frame(0): a mean difference above this is not "identical" (deterministic frames differ by 0)
AUDIO_WINDOW = 0.05  # seconds either side of the wrap the audio step is compared with
LEVEL_DB = 6.0  # the level either side of the wrap: more apart than this is a warning


# ── pure measurements (tests/unit/loopqa_test.py) ─────────────────────────
def mad(a, b):
    """Mean absolute difference of two RGBA frames over RGB, 0…255."""
    import numpy as np
    return float(np.mean(np.abs(a[..., :3].astype(np.int16) - b[..., :3].astype(np.int16))))


def pair_frames(n_frames, pairs):
    """Frame indices k (k → k + 1) spread evenly over the video, at most `pairs` of them, never the wrap itself."""
    if n_frames < 2:
        return []
    m = min(pairs, n_frames - 1)
    return sorted({round(j * (n_frames - 2) / max(1, m - 1)) for j in range(m)}) if m > 1 else [0]


def median_step(steps):
    """The median of the non-zero steps (a still stretch is not motion); 0 when nothing moves."""
    nz = sorted(s for s in steps if s > 1e-9)
    if not nz:
        return 0.0
    n = len(nz)
    return nz[n // 2] if n % 2 else (nz[n // 2 - 1] + nz[n // 2]) / 2


def judge_step(wrap, median, cut_steps, hard, beat_steps=()):
    """
    → (ok, limit, rule): the wrap's step against what the video does elsewhere at the same kind of moment. A hard-cut
    wrap: the largest step at another cut. Otherwise the largest of 1.5 × the median adjacent step, the step at another
    cut (with several scenes the wrap is itself a transition from the last scene into the first: the same cut as the
    others) and the step on another beat (a pulse: what jumps on every beat jumps at the wrap too).
    """
    if hard and cut_steps:
        limit = max(cut_steps)
        return wrap <= limit + 1e-9, limit, "the largest step at another cut"
    limit = STEP_RATIO * median if median > 0 else 0.5
    rule = f"{STEP_RATIO} × the median adjacent step" if median > 0 else "a still video: no step at all"
    if cut_steps and max(cut_steps) > limit:
        limit, rule = max(cut_steps), "the largest step at another cut (the wrap is a cut from the last scene)"
    if beat_steps and max(beat_steps) > limit:
        limit, rule = max(beat_steps), "the largest step on another beat (what moves on the beat moves at the wrap too)"
    return wrap <= limit + 1e-9, limit, rule


def audio_seam(x, sr, duration, window=AUDIO_WINDOW):
    """
    x: float samples [n, channels] of a bounce that starts at 0 → { step, near, ok, level_end, level_start, level_gap }:
    the jump from the sample at D − 1/sr to the one at 0 against the largest jump within `window` s either side.
    """
    import numpy as np
    n = int(round(duration * sr))
    if x.ndim == 1:
        x = x[:, None]
    if n < 2 or len(x) < n:
        raise ValueError(f"the bounce is {len(x) / sr:.3f} s, shorter than the video ({duration:.3f} s)")
    w = max(2, int(round(window * sr)))
    head, tail = x[:w].astype(np.float64), x[n - w:n].astype(np.float64)
    step = float(np.max(np.abs(x[0].astype(np.float64) - x[n - 1].astype(np.float64))))
    near = float(max(np.max(np.abs(np.diff(head, axis=0))), np.max(np.abs(np.diff(tail, axis=0)))))

    def db(a):
        v = float(np.sqrt(np.mean(np.square(a))))
        return 20 * np.log10(v) if v > 1e-9 else -120.0
    le, ls = db(tail), db(head)
    return {"step": step, "near": near, "ok": step <= near + 1e-6, "level_end": round(le, 2), "level_start": round(ls, 2), "level_gap": round(abs(le - ls), 2)}


def measure(p, report, pairs=48, no_audio=False, out=None):
    """Measure the seam of the loop open in Player `p` into `report` (errors, warnings, seam, step, audio) → report.
    `out`: where loopqa.seam.png goes (None: no picture). tests/browser/ calls this on a page of its own."""
    import numpy as np
    from tools._harness import read_wav
    report.setdefault("errors", [])
    report.setdefault("warnings", [])
    a = argparse.Namespace(pairs=pairs, no_audio=no_audio)
    D = p.duration
    n = int(round(D * FPS))
    info = p.eval("""() => { const tr = Reel.internals.transitionFor(0);
      return { scenes: Reel.SCENES, type: tr.type, duration: tr.duration, intro: tr.intro !== false }; }""")
    hard = info["scenes"] > 1 and (info["type"] == "cut" or info["duration"] <= 0 or not info["intro"])
    f0, fD, fL = p.pixels(0.0), p.pixels(D), p.pixels((n - 1) / FPS)
    seam, seam_max = mad(fD, f0), int(np.max(np.abs(fD[..., :3].astype(np.int16) - f0[..., :3].astype(np.int16))))
    wrap = mad(fL, f0)
    steps = []
    for k in pair_frames(n, a.pairs):
        steps.append(mad(p.pixels(k / FPS), p.pixels((k + 1) / FPS)))
    med = median_step(steps)
    cut_steps = []
    for s in p.starts[1:]:
        k = int(np.ceil(s * FPS - 1e-6))
        if 0 < k < n:
            cut_steps.append(mad(p.pixels((k - 1) / FPS), p.pixels(k / FPS)))
    # the steps on the beat lines (k − 1 → k at a beat that is not a cut) of the first and the last scene: S.pulse and
    # the pulse key jump there, and at the wrap
    beat_steps, cut_frames = [], {int(np.ceil(s * FPS - 1e-6)) for s in p.starts[:info["scenes"]]}
    beats = p.eval("() => { const B = Reel.beats; if (!B || !B.has || !B.has()) return [];"
                   " return Array.from(B.grid.beats || []).filter(t => t > 1e-6 && t < Reel.DURATION); }")
    # only the scenes that meet at the wrap: what pulses there is what pulses in them
    # (a beat inside a transition is the transition's step, not the beat's)
    starts = p.starts[:info["scenes"]]
    trans = list(zip(starts, p.eval("n => Array.from({ length: n }, (_, i) => Reel.internals.transitionFor(i).duration || 0)", len(starts))))
    in_cut = lambda t: any(s - 1e-6 <= t < s + d + 1 / FPS for s, d in trans)  # noqa: E731
    near_wrap = [t for t in beats if (len(starts) < 2 or t < starts[1] or t >= starts[-1]) and not in_cut(t)]
    for t in near_wrap[:16]:
        k = int(np.ceil(t * FPS - 1e-6))
        if 0 < k < n and k not in cut_frames:
            beat_steps.append(mad(p.pixels((k - 1) / FPS), p.pixels(k / FPS)))
    ok_step, limit, rule = judge_step(wrap, med, cut_steps, hard, beat_steps)
    report.update({"duration": D, "frames": n, "hardCut": hard, "cut": info,
                   "seam": {"mean": round(seam, 4), "max": seam_max, "ok": hard or seam <= SEAM_MEAN, "skipped": hard},
                   "step": {"wrap": round(wrap, 4), "median": round(med, 4), "limit": round(limit, 4), "rule": rule, "ok": ok_step,
                            "cuts": [round(c, 4) for c in cut_steps], "beats": [round(c, 4) for c in beat_steps], "pairs": len(steps)}})
    if not report["seam"]["ok"]:
        report["errors"].append(f"seam: frame(D = {D:.3f} s) differs from frame(0) — mean {seam:.3f}, max {seam_max} (0…255): the frame after the last is the first, so they must be identical")
    if not ok_step:
        report["errors"].append(f"step: the wrap (frame {n - 1} → frame 0) changes the picture by {wrap:.3f}, more than {limit:.3f} ({rule}) — the loop jumps there")
    # which layer opens the seam: measure again with the texture still and the tracks hidden
    culprits = []
    if not report["seam"]["ok"] or not ok_step:
        def again():
            return mad(p.pixels(D), p.pixels(0.0)) if not hard else mad(p.pixels((n - 1) / FPS), p.pixels(0.0))
        base = seam if not hard else wrap
        p.eval("() => Reel.texture.force('static')")
        if again() < base * 0.5:
            culprits.append("the texture: held still, the seam closes — //@texture static")
        p.eval("() => Reel.texture.force(null)")
        ids = p.eval("() => Reel.tracks ? Reel.tracks.list.map(t => t.id) : []")
        for tid in ids:
            p.eval("id => Reel.tracks.hide(id)", tid)
            if again() < base * 0.5:
                culprits.append(f"the track '{tid}': hidden, the seam closes")
            p.eval("() => Reel.tracks.hide(null)")
    audit = p.eval("() => Reel.loop ? Reel.loop.audit() : []")
    for it in audit:
        report["warnings"].append(f"{it['layer']} does not close: {it['what']}")
    for c in culprits:
        report["warnings"].append(f"seam opened by {c}")
    # the sound across the wrap: the bounce (a //@loop on bounce renders past the end and folds its tail onto the head)
    if not a.no_audio:
        stats, data = p.audio_bytes()
        sr, x = read_wav(data)
        own = (stats.get("loop") or {}).get("seam")
        if own is not None:  # the sound engine's own measurement of its loop bounce (Reel.audio.seam)
            report["audio"] = {"ok": bool(own["ok"]), "source": "Reel.audio.seam", "step": own["step"], "near": own["localMaxStep"],
                               "level_jump": own["levelJumpDb"], "dip": own["dipDb"], "why": list(own["why"]), "sampleRate": sr}
        else:  # an engine without the fold: the same measurement on the file
            try:
                r = audio_seam(x, sr, D)
                report["audio"] = dict(r, source="bounce", sampleRate=sr)
            except ValueError as e:
                report["audio"] = {"ok": False, "source": "bounce", "error": str(e)}
        au = report["audio"]
        if au.get("error"):
            report["errors"].append(f"audio: {au['error']}")
        elif au.get("why"):
            report["errors"].extend(f"audio: {w}" for w in au["why"])
        elif not au.get("ok", True):
            report["errors"].append(f"audio: the wrap jumps by {au['step']:.4f} of full scale, more than any step within {AUDIO_WINDOW * 1000:.0f} ms of it ({au['near']:.4f}) — a click at every pass")
        if au.get("level_gap", 0) > LEVEL_DB:
            report["warnings"].append(f"audio: the level is {au['level_end']} dBFS before the wrap and {au['level_start']} dBFS after it — the sound fades out at the end (the loop's audio fold is the sound engine's)")
    if out is not None:
        strip(p, [(n - 2) / FPS, (n - 1) / FPS, D, 0.0, 1 / FPS], Path(out) / "loopqa.seam.png")
    if p.errors:
        report["errors"].append(f"page error: {p.errors[0][:300]}")
    report["ok"] = not report["errors"]
    return report


# ── the run ────────────────────────────────────────────────────────────────
def run(a):
    import build as builder
    import record
    from tools._harness import Player
    scene = Path(a.scene)
    if not scene.is_file():
        print(f"reely loopqa: no such file {a.scene}", file=sys.stderr)
        return 2
    meta = builder.parse_meta(scene.read_text(encoding="utf-8"))
    if meta.get("loop") != "on":
        print(f"reely loopqa: {scene.name} is not a loop — add //@loop on to its meta block (loopqa measures the seam where the last frame runs into the first)", file=sys.stderr)
        return 2
    try:
        html = builder.build(scene, quiet=True)
    except builder.BuildError as e:
        probs = e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]
        print("reely loopqa: the video does not build:\n  " + "\n  ".join(probs), file=sys.stderr)
        return 2
    out = Path(a.out) if a.out else Path(html).parent
    out.mkdir(parents=True, exist_ok=True)
    from playwright.sync_api import sync_playwright
    report = {"scene": str(scene), "fps": FPS, "errors": [], "warnings": []}
    with sync_playwright() as pw:
        br = record.launch(pw, a.chrome)
        page, errs = record.open_player(br, html, "auto")
        p = Player(page, errs, html)
        measure(p, report, a.pairs, a.no_audio, out)
        p.close()
        br.close()
    report["ok"] = not report["errors"]
    (out / "loopqa.latest.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    say(report, out)
    return 0 if report["ok"] else 1


def strip(p, times, path):
    """The frames around the wrap side by side (labelled), for a look."""
    from PIL import Image, ImageDraw
    w, h = 270, 480
    sheet = Image.new("RGB", (w * len(times), h + 24), "#111")
    d = ImageDraw.Draw(sheet)
    for k, t in enumerate(times):
        sheet.paste(p.image(t).resize((w, h), Image.LANCZOS), (k * w, 24))
        d.text((k * w + 6, 5), "D" if abs(t - p.duration) < 1e-9 else f"{t:.3f} s", fill="#fff")
    sheet.save(path)


def say(r, out):
    tick = lambda ok: "✓" if ok else "✗"  # noqa: E731
    s, st = r["seam"], r["step"]
    print(f"loopqa · {r['scene']} · {r['duration']:.3f} s = {r['frames']} frames · wrap: {'a hard cut' if r['hardCut'] else r['cut']['type'] + ' from the last scene' if r['cut']['scenes'] > 1 else 'one scene'}")
    print(f"  {tick(s['ok'])} seam   frame(D) vs frame(0): " + ("skipped (a hard cut)" if s["skipped"] else f"mean {s['mean']}, max {s['max']}"))
    print(f"  {tick(st['ok'])} step   last frame → frame 0: {st['wrap']} (limit {st['limit']}: {st['rule']}; median of {st['pairs']} steps {st['median']})")
    if "audio" in r:
        au = r["audio"]
        level = f"level jump {au['level_jump']:+.1f} dB, dip {au['dip']:+.1f} dB" if "level_jump" in au else f"level {au.get('level_end')} → {au.get('level_start')} dBFS"
        line = au.get("error") or f"step {au['step']:.4f} vs {au['near']:.4f} within {AUDIO_WINDOW * 1000:.0f} ms · {level} ({au['source']})"
        print(f"  {tick(au.get('ok', True) and not au.get('error'))} audio  {line}")
    for e in r["errors"]:
        print(f"  ✗ {e}")
    for w in r["warnings"]:
        print(f"  ! {w}")
    print(f"  → {out / 'loopqa.latest.json'} · {out / 'loopqa.seam.png'}")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely loopqa", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("scene", help="a //@loop on scene file")
    ap.add_argument("--out", help="where loopqa.latest.json and loopqa.seam.png go (default: out/<name>/)")
    ap.add_argument("--pairs", type=int, default=48, help="adjacent frame pairs sampled for the median step (default 48)")
    ap.add_argument("--no-audio", action="store_true", help="the picture only: no bounce")
    ap.add_argument("--chrome", help="the Chromium to use (default: $REELY_CHROME, then record.py's search)")
    a = ap.parse_args(argv)
    if a.pairs < 4:
        print("reely loopqa: --pairs must be 4 or more (the median of fewer steps says little)", file=sys.stderr)
        return 2
    try:
        import build as builder
        builder.console()
    except Exception:  # noqa: BLE001
        pass
    return run(a)


if __name__ == "__main__":
    sys.exit(main())
