"""The time warp on real audio (audio.js renderWarped, Reel.timewarp.warp): tests/timewarp.scene.js with a pure 440 Hz bed
added, so the bed stem is one tone read through the warp. Measured: steady 440 Hz before the freeze; the tape-stop's
pitch falls into it and the stopped tape is silent; 0.4× of the pitch in the ramp; the reverse at twice the speed is
twice the pitch; no sample step anywhere larger than the tone's own steepest step at that speed (no click at the freeze,
the stutter's repeats or the rewind's return); the voice stem is the same with and without the warp (the voice is never
warped); the stems still sum to the mix; and the mix passes the loudness pass (−16 LUFS, under −1 dBTP)."""

import shutil

SLOW = False


def variant(h, src, name):
    for ext in ("narration.json", "narration.mp3"):
        shutil.copy(h.root / f"tests/timewarp.{ext}", h.tmp / f"timewarp.{ext}")
    return h.scene(src, name)


def pitch(x, sr, a, b):
    """Zero-crossing frequency of x over [a, b) seconds (rising crossings / span) → Hz."""
    import numpy as np
    s = x[int(a * sr):int(b * sr)]
    return float(np.sum((s[:-1] < 0) & (s[1:] >= 0))) / (b - a)


def run(h):
    import numpy as np

    src = (h.root / "tests/timewarp.scene.js").read_text(encoding="utf-8")
    bed = "    sound: { beds: [{ id: 'tone', synth: { type: 'additive', f: 440, partials: [1], dur: 2 }, gain: 0.5 }] },\n    tracks: ["
    p = h.open(variant(h, src.replace("    tracks: [", bed, 1), "timewarp_tone"))
    starts = p.starts
    stop = starts[0] + 1.241
    sr, mix = p.audio()
    st = p.audio_stats
    h.check(abs(st["lufs"] + 16) <= 0.2 and st["truePeakDb"] <= -1.0, f"the warped mix passes the loudness pass: {st['lufs']} LUFS, {st['truePeakDb']} dBTP")
    stems = {b: p.audio({"stem": b})[1] for b in ("music", "fx", "voice", "bed")}
    tone = stems["bed"][:, 0]
    amp = float(np.abs(tone[int(0.4 * sr):int(1.0 * sr)]).max())
    h.check(amp > 0.01, f"the bed tone is heard ({amp:.4f})")
    f0 = pitch(tone, sr, 0.4, 1.0)
    h.near(f0, 440, 6, "the tone before the freeze")
    falls = [pitch(tone, sr, stop - 0.12 + k * 0.04, stop - 0.08 + k * 0.04) for k in range(4)]
    h.check(falls[0] > falls[1] > falls[2] >= falls[3] and falls[1] < 400, f"the tape-stop: the pitch falls into the freeze {[round(f) for f in falls]}")
    held = float(np.abs(tone[int((stop + 0.2) * sr):int((stop + 0.45) * sr)]).max())
    h.check(held < 1e-3, f"the stopped tape is silent ({held:.5f})")
    h.near(pitch(tone, sr, starts[1] + 0.5, starts[1] + 1.4), 176, 8, "0.4× of 440 Hz in the ramp")
    h.near(pitch(tone, sr, starts[2] + 2.12, starts[2] + 2.18), 880, 40, "the reverse at twice the speed: twice the pitch")
    # no click: every step within the tone's steepest at its local level (the duck moves it) and speed (a stutter's cut and the rewind's return included)
    sp = np.gradient(np.array(p.eval("""(sr) => { const n = Math.ceil(Reel.DURATION * sr), m = Reel.timewarp.positions(sr, n);
                                         return Array.from(m.pos.filter((_, k) => k % 48 === 0)); }""", sr))) * (sr / 48)
    worst, at = 0.0, 0.0
    for k in range(1, len(tone) - 1, 480):
        seg = tone[k:k + 480]
        own = 2 * np.pi * 440 * max(0.05 * amp, float(np.abs(tone[max(0, k - 480):k + 960]).max())) * max(0.2, float(np.abs(sp[min(len(sp) - 1, k // 48):min(len(sp), k // 48 + 11)]).max())) / sr
        r = float(np.abs(np.diff(seg)).max()) / own if len(seg) > 1 else 0
        if r > worst:
            worst, at = r, k / sr
    h.check(worst <= 1.6, f"no sample jump beyond the tone's own step at its speed (worst ratio {worst:.2f} at {at:.3f} s)")
    # the voice is never warped: the voice stem matches the same video's without a warp
    a, b = src.index("    time: ["), src.index("    tracks: [")
    plain = (src[:a] + src[b:]).replace(", rewind: { at: '@again', back: 1, dur: 0.5 }", "").replace("    tracks: [", bed, 1)
    q = h.open(variant(h, plain, "timewarp_plain"))
    _, qv = q.audio({"stem": "voice", "gainDb": p.audio_stats.get("gainDb", 0)})
    pv = stems["voice"]
    n = min(len(pv), len(qv))
    err = float(np.sqrt(np.mean((pv[:n] - qv[:n]) ** 2)) / max(1e-9, np.sqrt(np.mean(qv[:n] ** 2))))
    h.check(err < 0.05, f"the voice stem is the unwarped voice (relative difference {err:.4f})")
    # the stems sum to the mix (before its limiter: ≈)
    total = sum(stems.values())
    n = min(len(total), len(mix))
    res = float(np.sqrt(np.mean((total[:n] - mix[:n]) ** 2)) / np.sqrt(np.mean(mix[:n] ** 2)))
    h.check(res < 0.25, f"the stems sum to the mix (residual {20 * np.log10(max(res, 1e-9)):.1f} dB)")

    # ── a loop: a closed map keeps the seam, in the picture and in the sound; an open one fails the build ──
    loop = (h.root / "tests/loop_seam.scene.js").read_text(encoding="utf-8")
    closed = loop.replace("    camera: 'handheld',", "    time: [[2, 2], [2.5, 2], [4, 4, 'outQuad']],\n    camera: 'handheld',", 1)
    r = h.open(h.scene(closed, "timewarp_loop"))
    h.equal(r.hash(r.duration), r.hash(0.0), "a warped loop: frame(D) is frame(0)")
    h.check(r.eval("Reel.internals.worldTime(2.3)") == 2, "the loop's freeze holds")
    r.audio()
    seam = r.audio_stats.get("loop", {}).get("seam") or {}
    h.check(seam.get("ok") is True, f"the warped loop's sound closes at the wrap: {seam}")
    probs = "\n".join(h.problems(h.scene(loop.replace("    camera: 'handheld',", "    time: [[2, 2], [2.5, 2]],\n    camera: 'handheld',", 1), "timewarp_loop_open")))
    h.check("must close over the loop" in probs, f"an open map in a loop fails the build: {probs[:300]}")
