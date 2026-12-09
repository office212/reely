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
  colour    the mean luma and chroma (YCbCr) of the last frame against frame 0, against what the video's own adjacent
            steps (and other cuts) change them by: a wrap that brightens or tints the picture more than anything else does
            fails (a flash, a grade that does not close)
  level     the sound's short-term loudness (3 s, K-weighted) at the wrap against the level around it, read round the
            loop: a dip of more than 1.5 LU fails (a fade, a gap, a section that empties at the seam); the momentary
            loudness (0.4 s) is reported beside it. loopqa.seam-audio.png plots both across the wrap.
  spectrum  the low / mid / high band levels 0.3 s before the wrap against 0.3 s after it: no larger a change than the
            music makes elsewhere (its 90th percentile + 3 dB, never under 6 dB)
  beat      the video's length in beats of the score's grid: a loop that is not a whole number of beats puts the wrap
            off the beat (an error); not a whole number of bars, a warning (//@music fit=on bends the tempo to fit)
  voice     a narrated loop leaves its last phrase room before the wrap (≥ 0.15 s after the last word) and does not sit
            in silence across it (≤ 1.2 s without a word: the audit). A loop whose narration runs across the wrap
            (`loop: { narration: 'across' }`, tools/across.py) instead: the speech crosses the wrap in the bounce, and
            scene 1's first word follows ≥ 0.15 s after the wrapped tail ends
  layers    Reel.loop.audit(): every layer that does not close its cycle (the frame count, the video's camera, the
            tracks, the beat grid, the narration's dead air across the wrap, a moving texture) — warnings, by name.
            When the seam or the step fails, the frame is measured again with the texture held still and the tracks
            hidden, and the layer whose removal closes the seam is named.

A video whose seam is designed (`loop: { seam }` next to `scenes`) is held to a normal frame step at the wrap: the steps
at its other cuts no longer raise the limit.

    reely loopqa videos/x.scene.js --fix        apply the safe repairs, then measure again: //@music fit=on (the score
                                                bends its tempo to whole bars), `loop: { seam: 'auto' }` (when the step
                                                or the colour fails and the video names no seam), //@texture static (when
                                                the moving texture opens the seam), and the narration again with room at
                                                the seam (--lead 0.45 --tail 0.4) — each change printed as a diff

Exit codes: 0 the seam passes (warnings may remain) · 1 a measurement failed · 2 cannot run (not a loop, build errors).
"""
import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "a //@loop on video's seam: frame(D) vs frame(0), the step over the wrap, the sound across it, every layer that does not close"

FPS = 24
STEP_RATIO = 1.5  # the wrap's step may be at most this × the median adjacent step
STEP_FLOOR = 0.25  # …or this mean difference (0…255) in a nearly still video: a resampled picture, a drifting dot
SEAM_MEAN = 0.01  # frame(D) vs frame(0): a mean difference above this is not "identical" (deterministic frames differ by 0)
AUDIO_WINDOW = 0.05  # seconds either side of the wrap the audio step is compared with
LEVEL_DB = 6.0  # the level either side of the wrap: more apart than this is a warning
SEAM_DIP_LU = 1.5  # the short-term loudness at the wrap may sit at most this far under the level around it
COLOUR_FLOOR = 2.0  # a luma / chroma change at the wrap under this (0…255: under 1 % of the frame's mean in one frame, no flicker the eye sees) is never a finding — the largest wrap of a closed loop among the fixtures is 1.36 (tests/droste)
VOICE_ROOM = 0.15  # seconds the last word must end before the wrap


# ── pure measurements (tests/unit/loopqa_test.py) ─────────────────────────

def _plain(o):
    """json.dumps' default: a numpy scalar (a bool_, a float64) as its Python value."""
    if hasattr(o, "item"):
        return o.item()
    raise TypeError(f"{type(o).__name__} is not JSON serializable")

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


def judge_step(wrap, median, cut_steps, hard, beat_steps=(), strict=False):
    """
    strict (a designed seam: `loop: { seam }`): the wrap is a normal frame step — the other cuts do not raise the limit.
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
    if median > 0 and limit < STEP_FLOOR:
        limit, rule = STEP_FLOOR, f"a nearly still video: {STEP_FLOOR} (0…255), under what the eye sees"
    if cut_steps and not strict and max(cut_steps) > limit:
        limit, rule = max(cut_steps), "the largest step at another cut (the wrap is a cut from the last scene)"
    if beat_steps and max(beat_steps) > limit:
        limit, rule = max(beat_steps), "the largest step on another beat (what moves on the beat moves at the wrap too)"
    return wrap <= limit + 1e-9, limit, rule


def ycc(frame):
    """The mean luma and chroma of an RGBA frame → (Y, Cb, Cr), 0…255 (BT.601)."""
    import numpy as np
    f = frame[..., :3].astype(np.float64)
    r, g, b = f[..., 0].mean(), f[..., 1].mean(), f[..., 2].mean()
    return (0.299 * r + 0.587 * g + 0.114 * b, 128 - 0.168736 * r - 0.331264 * g + 0.5 * b, 128 + 0.5 * r - 0.418688 * g - 0.081312 * b)


def colour_step(a, b):
    """(luma change, chroma change) between two ycc() triples."""
    return abs(a[0] - b[0]), ((a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2) ** 0.5


def judge_colour(wrap, steps, cut_steps=(), strict=False):
    """
    The wrap's (luma, chroma) change against the video's own: at most the largest of 3 × the median adjacent change, the
    largest at another cut (not when the seam is designed: strict) and COLOUR_FLOOR → (ok, limits, rule).
    """
    out, rule = [], []
    for i, name in enumerate(("luma", "chroma")):
        med = median_step([s[i] for s in steps])
        lim = max(3 * med, COLOUR_FLOOR)
        why = f"3 × the median {name} step"
        if cut_steps and not strict and max(c[i] for c in cut_steps) > lim:
            lim, why = max(c[i] for c in cut_steps), f"the largest {name} change at another cut"
        out.append(lim)
        rule.append(why)
    return wrap[0] <= out[0] + 1e-9 and wrap[1] <= out[1] + 1e-9, out, rule


def beat_check(D, beat, bar, fps=FPS):
    """
    A loop of D seconds on a grid of `beat` / `bar` seconds → { beats, bars, beat_ok, bar_ok, off }: the wrap is on the beat
    when D is a whole number of beats to within half a frame (off: seconds from the nearest beat line).
    """
    nb = D / beat
    off = abs(nb - round(nb)) * beat
    nbar = D / bar
    return {"beats": round(nb, 3), "bars": round(nbar, 3), "beat_ok": off <= 0.5 / fps, "bar_ok": abs(nbar - round(nbar)) * bar <= 0.5 / fps, "off": round(off, 4)}


def voice_room(regions, D):
    """Speech regions [{t0, t1}] (global s, a loop's shifted copies allowed) → (tail: s after the last word before D, head: s before the first)."""
    ends = [r["t1"] for r in regions if r["t1"] <= D + 1e-6 and r["t0"] < D]
    starts = [r["t0"] for r in regions if r["t0"] >= -1e-6 and r["t0"] < D]
    if not ends or not starts:
        return None, None
    return round(D - max(ends), 3), round(min(starts), 3)


def voice_across(regions, D):
    """
    loop: { narration: 'across' }: speech regions [{t0, t1}] (global s, a loop's shifted copies allowed) → (over: s the
    speech that crosses the wrap runs past it — None when no region crosses —, gap: s from its end, heard in the head, to
    the next speech's start).
    """
    cross = [r for r in regions if r["t0"] < D - 1e-6 and r["t1"] > D + 1e-6]
    if not cross:
        return None, None
    end = max(r["t1"] for r in cross) - D
    nxt = [r["t0"] for r in regions if end - 1e-6 <= r["t0"] < D]
    return round(end, 3), (round(min(nxt) - end, 3) if nxt else None)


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
    strict = bool(p.eval("() => !!(Reel._video && Reel._video.loop)"))  # a designed seam: `loop: { seam }`
    f0, fD, fL = p.pixels(0.0), p.pixels(D), p.pixels((n - 1) / FPS)
    seam, seam_max = mad(fD, f0), int(np.max(np.abs(fD[..., :3].astype(np.int16) - f0[..., :3].astype(np.int16))))
    wrap = mad(fL, f0)
    wrap_c = colour_step(ycc(fL), ycc(f0))
    steps, csteps = [], []
    for k in pair_frames(n, a.pairs):
        fa, fb = p.pixels(k / FPS), p.pixels((k + 1) / FPS)
        steps.append(mad(fa, fb))
        csteps.append(colour_step(ycc(fa), ycc(fb)))
    med = median_step(steps)
    cut_steps, cut_c = [], []
    for s in p.starts[1:]:
        k = int(np.ceil(s * FPS - 1e-6))
        if 0 < k < n:
            fa, fb = p.pixels((k - 1) / FPS), p.pixels(k / FPS)
            cut_steps.append(mad(fa, fb))
            cut_c.append(colour_step(ycc(fa), ycc(fb)))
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
    ok_step, limit, rule = judge_step(wrap, med, cut_steps, hard, beat_steps, strict)
    ok_col, climits, crule = (True, [None, None], ["a hard cut", "a hard cut"]) if hard else judge_colour(wrap_c, csteps, cut_c, strict)
    seamd = p.eval("() => Reel.loop && Reel.loop.seam ? Reel.loop.seam() : null")
    report.update({"duration": D, "frames": n, "hardCut": hard, "cut": info, "designed": strict, "seamCut": (seamd or {}).get("why") if seamd else None,
                   "seam": {"mean": round(seam, 4), "max": seam_max, "ok": hard or seam <= SEAM_MEAN, "skipped": hard},
                   "step": {"wrap": round(wrap, 4), "median": round(med, 4), "limit": round(limit, 4), "rule": rule, "ok": ok_step,
                            "cuts": [round(c, 4) for c in cut_steps], "beats": [round(c, 4) for c in beat_steps], "pairs": len(steps)},
                   "colour": {"luma": round(wrap_c[0], 3), "chroma": round(wrap_c[1], 3), "limits": [None if v is None else round(v, 3) for v in climits], "rule": crule, "ok": ok_col}})
    if not report["seam"]["ok"]:
        report["errors"].append(f"seam: frame(D = {D:.3f} s) differs from frame(0) — mean {seam:.3f}, max {seam_max} (0…255): the frame after the last is the first, so they must be identical")
    if not ok_step:
        report["errors"].append(f"step: the wrap (frame {n - 1} → frame 0) changes the picture by {wrap:.3f}, more than {limit:.3f} ({rule}) — the loop jumps there"
                                + ("" if strict or hard else " · `loop: { seam: 'auto' }` designs the wrap (reely loopqa --fix writes it)"))
    if not ok_col:
        report["errors"].append(f"colour: the wrap changes the brightness by {wrap_c[0]:.2f} and the colour by {wrap_c[1]:.2f} (0…255), more than {climits[0]:.2f} / {climits[1]:.2f} ({crule[0]}; {crule[1]}) — a flash or a grade that does not close at the seam")
    # the beat: a loop is a whole number of beats (the wrap on the beat) — of bars, for the music to turn over on a bar line
    g = p.eval("() => { const B = Reel.beats; if (!B || !B.has || !B.has()) return null; const g = B.grid; return { beat: g.beat, bar: g.bar, tempo: g.tempo, offset: g.offset || 0, source: g.source || null }; }")
    if g:
        bc = beat_check(D, g["beat"], g["bar"])
        report["beat"] = dict(bc, tempo=round(g["tempo"], 3), source=g["source"])
        if not bc["beat_ok"]:
            report["errors"].append(f"beat: the loop is {bc['beats']} beats long at {g['tempo']:.2f} BPM — the wrap lands {bc['off']:.3f} s off the beat (the music and S.pulse stumble there): //@music fit=on bends the tempo to whole bars (reely loopqa --fix)")
        elif not bc["bar_ok"]:
            report["warnings"].append(f"beat: the loop is {bc['bars']} bars long — the wrap is on a beat, not on a bar line: //@music fit=on (or arrange=on) turns the music over on the bar")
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
        from tools import mixqa
        nsamp = int(round(D * sr))
        xs = x[:nsamp]
        lvl = mixqa.seam_level(xs, sr)
        beat_lines = None
        if g:
            o, nb = g.get("offset") or 0.0, int(D / g["beat"] + 1e-6)
            beat_lines = [o + k * g["beat"] for k in range(1, nb + 1) if 1e-6 < o + k * g["beat"] < D - 1e-6]
        spec = mixqa.spectrum_seam(xs, sr, at=beat_lines)
        report["level"] = {k: v for k, v in lvl.items() if k != "curve"}
        report["level"]["ok"] = lvl["st_dip"] >= -SEAM_DIP_LU
        report["spectrum"] = spec
        if not report["level"]["ok"]:
            (report["errors"] if strict else report["warnings"]).append(f"level: the short-term loudness dips {lvl['st_dip']:+.1f} LU at the wrap ({lvl['st_wrap']:.1f} against {lvl['st_around']:.1f} LUFS around it; more than {SEAM_DIP_LU} LU) — the sound thins out at the seam: keep the last section as full as the first (arrange=on turns it round), no fade, no gap")
        if not spec["ok"]:
            (report["errors"] if strict else report["warnings"]).append(f"spectrum: a band jumps {spec['wrap']:.1f} dB across the wrap, more than the music changes elsewhere ({spec['limit']:.1f} dB: its 90th percentile + 3 on the beat lines and across the loop) — the sound changes colour at the seam")
        if out is not None:
            from tools import mixqa as _m
            _m.plot_seam(Path(out) / "loopqa.seam-audio.png", lvl["curve"], D, Path(report.get("scene", "")).name,
                         f"at the wrap: short-term {lvl['st_dip']:+.2f} LU · momentary {lvl['mom_dip']:+.2f} LU against the level around it · spectrum jump {spec['wrap']:.1f} dB (limit {spec['limit']:.1f})")
        # the narration: room for the seam
        regs = p.eval("() => Reel.audio.session.narration ? Reel.audio.session.regions.map(r => ({ t0: r.t0, t1: r.t1 })) : null")
        over_m = p.eval("() => { const N = window.__VIDEO_META__ && window.__VIDEO_META__.narration; return N && N.across > 0 ? +N.across : 0; }") if regs else 0
        if regs and over_m:  # loop: { narration: 'across' } — the sentence runs on across the wrap: it must cross, and leave room in the head
            over, gap = voice_across(regs, D)
            ok = over is not None and gap is not None and gap >= VOICE_ROOM
            report["voice"] = {"across": True, "manifest": over_m, "over": over, "gap": gap, "ok": ok}
            if over is None:
                report["errors"].append(f"voice: the narration was laid out across the wrap ({over_m:.2f} s past it), and no speech crosses the wrap in the bounce — narrate again (reely narrate)")
            elif not ok:
                report["errors"].append(f"voice: the sentence that runs across the wrap ends {over:.2f} s into the head and scene 1's first word follows "
                                        + (f"{gap:.2f} s later" if gap is not None else "without a pause") + f" — less than {VOICE_ROOM} s: the two sentences run together (narrate again: reely narrate)")
        elif regs:
            tail, head = voice_room(regs, D)
            if tail is not None:
                report["voice"] = {"tail": tail, "head": head, "ok": tail >= VOICE_ROOM}
                if tail < VOICE_ROOM:
                    report["errors"].append(f"voice: the last word ends {tail:.2f} s before the wrap — the narration runs into the seam (and the first word follows {head:.2f} s after it): narrate with --tail 0.4 (reely loopqa --fix)")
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


# ── the safe repairs (--fix; pure: text in → text out, or None and the reason) ──
def fix_fit(src):
    """//@music … fit=on: the generative score bends its tempo to a whole number of bars over the loop."""
    lines = src.split("\n")
    for k, ln in enumerate(lines):
        if not ln.startswith("//"):
            break
        m = re.match(r"^//@music\s+(.*)$", ln)
        if not m:
            continue
        if re.search(r"\bfile=", ln):
            return None, "the music is a file (//@music file=): its length is the file's — make the scenes add up to whole bars (`reely beats … --snap bar`)"
        if re.search(r"\bfit=on\b", ln):
            return None, "//@music already says fit=on"
        lines[k] = re.sub(r"\bfit=\w+", "fit=on", ln) if re.search(r"\bfit=", ln) else ln.rstrip() + " fit=on"
        return "\n".join(lines), None
    return None, "the file has no //@music line"


def fix_seam(src):
    """`loop: { seam: 'auto' },` next to `scenes` (the video names no seam yet)."""
    from tools import perfect as pf
    code, strings = pf.scan(src)
    m = next((m for m in re.finditer(r"\bscenes\s*:", src) if code[m.start()]), None)
    video = pf.enclosing(src, code, m.start()) if m else None
    if not video:
        return None, "the video's object (the one with `scenes:`) cannot be found in the file"
    keys = pf.keys_of(src, code, strings, video)
    if "loop" in keys:
        return None, "the video names its seam already (`loop:`)"
    k = m.start()
    line = src.rfind("\n", 0, k) + 1
    indent = src[line:k] if not src[line:k].strip() else " "
    return src[:k] + "loop: { seam: 'auto' },\n" + indent + src[k:], None


def fixes_for(report):
    """What --fix would do for this report → [kind] in order ('fit', 'seam', 'texture', 'narrate')."""
    errs, warns = " ".join(report.get("errors", [])), " ".join(report.get("warnings", []))
    out = []
    if (report.get("beat") or {}).get("beat_ok") is False or (report.get("beat") or {}).get("bar_ok") is False:
        out.append("fit")
    if not report.get("designed") and not report.get("hardCut") and ((report.get("step") or {}).get("ok") is False or (report.get("colour") or {}).get("ok") is False):
        out.append("seam")
    if "seam opened by the texture" in warns:
        out.append("texture")
    if ((report.get("voice") or {}).get("ok") is False and not (report.get("voice") or {}).get("across")) or "the joint has dead air" in warns:
        out.append("narrate")
    return out


def apply_fixes(scene, report, say=print):
    """Apply the safe repairs to the scene file (and its narration) → the kinds applied."""
    import subprocess
    from tools import perfect as pf
    done = []
    path = Path(scene)
    for kind in fixes_for(report):
        src = path.read_text(encoding="utf-8")
        if kind == "narrate":
            man, _ = pf.manifest_of(path)
            if not man or not man.is_file():
                say("  ! narrate: no narration manifest beside the file")
                continue
            args, why = pf.narrate_args(json.loads(man.read_text(encoding="utf-8")))
            if args is None:
                say(f"  ! narrate: {why}")
                continue
            args = [a for i, a in enumerate(args) if a not in ("--lead", "--tail") and (i == 0 or args[i - 1] not in ("--lead", "--tail"))]
            cmd = [sys.executable, str(ROOT / "reely.py"), "narrate", str(path), *args, "--lead", "0.45", "--tail", "0.4"]
            say(f"  ↻ narrate again with room at the seam: reely narrate {path.name} {' '.join(args)} --lead 0.45 --tail 0.4")
            if subprocess.call(cmd, stdout=subprocess.DEVNULL) == 0:
                done.append(kind)
            continue
        new, why = (fix_fit if kind == "fit" else fix_seam if kind == "seam" else pf.fix_texture)(src)
        if new is None:
            say(f"  ! {kind}: {why}")
            continue
        path.write_text(new, encoding="utf-8")
        say(pf.diff(src, new, path.name).rstrip())
        done.append(kind)
    return done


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
    (out / "loopqa.latest.json").write_text(json.dumps(report, indent=1, default=_plain), encoding="utf-8")
    say(report, out)
    if getattr(a, "fix", False):
        todo = fixes_for(report)
        if not todo:
            print("  ✓ --fix: nothing to repair")
        else:
            print(f"\n── --fix: {', '.join(todo)} ──")
            if apply_fixes(scene, report):
                print("\n── measured again ──")
                a.fix = False
                return run(a)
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
    if "colour" in r:
        c = r["colour"]
        print(f"  {tick(c['ok'])} colour last frame → frame 0: luma {c['luma']}, chroma {c['chroma']}" + ("" if c["limits"][0] is None else f" (limits {c['limits'][0]} / {c['limits'][1]})"))
    if "beat" in r:
        b = r["beat"]
        print(f"  {tick(b['beat_ok'])} beat   {b['bars']} bars = {b['beats']} beats at {b['tempo']} BPM" + ("" if b["bar_ok"] else " (not whole bars)"))
    if "level" in r:
        lv, sp = r["level"], r["spectrum"]
        print(f"  {tick(lv['ok'])} level  short-term {lv['st_dip']:+.2f} LU at the wrap ({lv['st_wrap']} vs {lv['st_around']} LUFS) · momentary {lv['mom_dip']:+.2f} LU")
        print(f"  {tick(sp['ok'])} bands  {sp['wrap']} dB across the wrap (limit {sp['limit']}; the music elsewhere: median {sp['median']}, p90 {sp['p90']})")
    if "voice" in r:
        v = r["voice"]
        if v.get("across"):
            print(f"  {tick(v['ok'])} voice  across the wrap: the sentence runs {'—' if v['over'] is None else format(v['over'], '.2f')} s past it, scene 1's first word "
                  + ("—" if v["gap"] is None else f"{v['gap']:.2f} s") + " after it ends")
        else:
            print(f"  {tick(v['ok'])} voice  {v['tail']:.2f} s after the last word, {v['head']:.2f} s before the first")
    if "audio" in r:
        au = r["audio"]
        level = f"level jump {au['level_jump']:+.1f} dB, dip {au['dip']:+.1f} dB" if "level_jump" in au else f"level {au.get('level_end')} → {au.get('level_start')} dBFS"
        line = au.get("error") or f"step {au['step']:.4f} vs {au['near']:.4f} within {AUDIO_WINDOW * 1000:.0f} ms · {level} ({au['source']})"
        print(f"  {tick(au.get('ok', True) and not au.get('error'))} audio  {line}")
    for e in r["errors"]:
        print(f"  ✗ {e}")
    for w in r["warnings"]:
        print(f"  ! {w}")
    print(f"  → {out / 'loopqa.latest.json'} · {out / 'loopqa.seam.png'}" + (f" · {out / 'loopqa.seam-audio.png'}" if "level" in r else ""))


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely loopqa", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("scene", help="a //@loop on scene file")
    ap.add_argument("--out", help="where loopqa.latest.json and loopqa.seam.png go (default: out/<name>/)")
    ap.add_argument("--pairs", type=int, default=48, help="adjacent frame pairs sampled for the median step (default 48)")
    ap.add_argument("--no-audio", action="store_true", help="the picture only: no bounce")
    ap.add_argument("--chrome", help="the Chromium to use (default: $REELY_CHROME, then record.py's search)")
    ap.add_argument("--fix", action="store_true", help="apply the safe repairs (fit=on, loop: { seam: 'auto' }, //@texture static, room in the narration), then measure again")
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
