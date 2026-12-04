"""Motion signatures on real pixels: tests/motion_style.scene.js rebuilt in four styles and under //@motion classic. The
figure's entrance is measured frame by frame (its width and its ink against the same video whose figure never enters,
so the style's own weather cancels): flat swells past its rest size and settles, classic is the historic outBack, noir
and watercolor never pass rest (no more than a fade's anti-aliasing) and take longer, pixel holds every frame for three. Then the hostile cases: a misspelt //@motion, a bad field, a
signature that would be classic, and S.move with an unknown option."""

FPS = 24
T0, T1 = 0.3, 2.0  # the figure enters at 0.4 s (scene 1)

# The stage band of the frame at t (y 540…1100: the sun, not its label) as RGB bytes.
BAND_JS = """t => { const c = document.getElementById('rl-stage'); window.seek(t);
  const px = c.getContext('2d').getImageData(0, 540, c.width, 560).data; let s = '';
  for (let k = 0; k < px.length; k += 0x8000) s += String.fromCharCode.apply(null, px.subarray(k, k + 0x8000));
  return { w: c.width, data: btoa(s) }; }"""


def run(h):
    import base64
    import numpy as np

    def band(p, t):
        r = p.eval(BAND_JS, t)
        return np.frombuffer(base64.b64decode(r["data"]), dtype=np.uint8).reshape(-1, r["w"], 4)[..., :3].astype(np.int16)

    def entrance(style=None, motion="style"):
        """The figure's width and ink, frame by frame, against the same video whose figure never enters: the style's
        decoration (rain, confetti) is the same in both, so only the entrance differs."""
        src = (h.root / "tests/motion_style.scene.js").read_text(encoding="utf-8").replace("//@motion style", f"//@motion {motion}")
        p = h.open(h.scene(src, f"motion_{style or 'flat'}_{motion}"), style)
        e = h.open(h.scene(src.replace("label: 'how it moves', at: 0.4", "label: 'how it moves', at: 59"), f"motion_{style or 'flat'}_{motion}_empty"), style)
        rows = []
        for f in range(1, int((T1 - T0) * FPS) + 1):
            t = T0 + f / FPS
            m = np.abs(band(p, t) - band(e, t)).sum(axis=2) > 60
            xs = np.nonzero(m.any(axis=0))[0]
            rows.append({"w": int(xs[-1] - xs[0] + 1) if len(xs) else 0, "ink": int(m.sum())})
        e.close()
        return p, rows

    def dip(rows):
        """How far the figure's ink falls back after a peak, as a share of its ink at rest: the disc swelled past its
        size and settled (the rays only ever grow outwards, so the width cannot show it)."""
        ink = [r["ink"] for r in rows]
        return max((max(ink[:i]) - ink[i]) for i in range(1, len(ink))) / max(1, ink[-1])

    def settle_frame(rows, key, frac=0.9):
        rest = rows[-1][key]
        return next((i for i, r in enumerate(rows) if r[key] >= frac * rest), len(rows))

    p, flat = entrance("flat")
    _, classic = entrance("flat", "classic")
    rest = flat[-1]["w"]
    h.check(rest > 200, f"flat: the figure should be on the stage at the end of the entrance (width {rest})")
    h.check(0.05 < dip(flat) < 0.4, f"flat swells past its rest size and settles back (its ink falls back by {dip(flat):.0%} after the peak)")
    h.check([r["w"] for r in flat] != [r["w"] for r in classic], "//@motion style on flat should move differently from //@motion classic")
    h.check(dip(classic) > 0.05, f"classic still pops past rest, outBack (its ink falls back by {dip(classic):.0%})")
    p.strip([T0 + f / FPS for f in (2, 4, 6, 8, 12, 20)], h.out("flat.png"))

    for style in ("noir", "watercolor"):
        q, rows = entrance(style)
        last = rows[-1]
        h.check(last["ink"] > 1000, f"{style}: the figure is in at the end ({last['ink']} pixels changed)")
        h.check(dip(rows) < 0.04 and dip(rows) < dip(flat) / 3, f"{style} never passes its rest size (its ink falls back by {dip(rows):.0%} after a peak)")
        h.check(settle_frame(rows, "ink") > settle_frame(flat, "ink"), f"{style} arrives later than flat (90 % of its ink at frame {settle_frame(rows, 'ink')} against flat's {settle_frame(flat, 'ink')})")
        q.strip([T0 + f / FPS for f in (2, 6, 10, 14, 20, 30)], h.out(f"{style}.png"))

    q, px = entrance("pixel")
    moving = [i for i in range(1, len(px)) if px[i] != px[-1]]
    held = sum(1 for i in moving if px[i] == px[i - 1])
    h.check(len(moving) >= 6 and held >= len(moving) // 2, f"pixel steps on threes: of {len(moving)} frames under way, {held} repeat the frame before")
    q.strip([T0 + f / FPS for f in range(2, 12)], h.out("pixel.png"))

    # ── hostile ──
    base = (h.root / "tests/motion_style.scene.js").read_text(encoding="utf-8")
    probs = "\n".join(h.problems(h.scene(base.replace("//@motion style", "//@motion nior"), "nior")))
    h.check("//@motion nior: not a motion signature — did you mean 'noir'?" in probs, f"a misspelt //@motion names the near miss: {probs[:300]}")
    probs = "\n".join(h.problems(h.scene(base.replace("scenes: [", "motion: { overshoot: 0.9 },\n    scenes: [", 1), "over")))
    h.check("motion.overshoot" in probs and "0.6" in probs, f"a video `motion` with overshoot 0.9 fails and says the range: {probs[:300]}")
    probs = "\n".join(h.problems(h.scene(base.replace("//@motion style", "//@motion classic").replace("scenes: [", "motion: { settle: 0.2 },\n    scenes: [", 1), "cls")))
    h.check("//@motion classic has none" in probs, f"a video `motion` under //@motion classic fails: {probs[:300]}")
    try:
        h.problems(h.scene(base.replace("from: { x: -260 }", "form: { x: -260 }"), "form"))
        r = h.open(h.scene(base.replace("from: { x: -260 }", "form: { x: -260 }"), "form2"))
        err = r.eval("() => { try { player.render(player.sceneStarts[2] + 1); return ''; } catch (e) { return String(e.message); } }")
        r.errors.clear()
    except Exception as e:  # noqa: BLE001 — the build may already refuse it (the frame check in node draws scene 3)
        err = str(e)
    h.check("unknown option 'form' — did you mean 'from'?" in err, f"S.move with a misspelt option says what to write: {err[:300]}")
