"""
cross_wave6 — wave 6's two halves on one narrated video (tests/cross_wave6.scene.js): a multiplane forest (modules/multiplane.js)
under a colour script in 'auto' over 'rise-break-release' (modules/colorscript.js), with a world change to watercolor in scene 3.
  rack        the lens is on the leaves until the word "cabin" and on the cabin (1) after it
  grade       the planes, their haze and the blur are graded with the scene: the calm opening is cooler, greyer and lifted
              (far planes and haze included) against the same file without the colour script, the peak warmer — and with neither feature the forest is not the same picture
  check       `reely check`: 0 errors and 0 warnings (contrast measured on the blurred, graded pixels; no clamp needed)
  strip       `reely colorscript` paints the strip and its data, 12 moments, scene 4 in the watercolor world
  judge       `reely judge` clears the bar on its proxy
SLOW: one proxy render, a judge, a layout check, the strip (≈ 3 min).
"""
import json
import re
import shutil
import subprocess
import sys

import numpy as np

SLOW = True
SCENE = "tests/cross_wave6.scene.js"


def reely(h, *args, timeout=1200):
    r = subprocess.run([sys.executable, str(h.root / "reely.py"), *map(str, args)], capture_output=True, text=True, encoding="utf-8", errors="replace",
                       cwd=str(h.root), timeout=timeout)
    return r.returncode, r.stdout + r.stderr


def run(h):
    src = (h.root / SCENE).read_text(encoding="utf-8")
    p = h.open(SCENE)
    # ── the rack on a word ──
    cabin = p.eval("() => Reel.internals.scene(0).at('@cabin')")
    h.check(1.5 < cabin < 4.5, f"'@cabin' is a time in scene 1 ({cabin})")
    h.near(p.eval("t => Reel.multiplane.focus(0, t)", cabin - 0.8), 2.6, 1e-9, "the lens is on the leaves before 'cabin'")
    h.near(p.eval("t => Reel.multiplane.focus(0, t)", cabin + 0.5), 1.0, 1e-9, "…and on the cabin just after it")

    # ── the grade reaches the planes: the same file without the colour script, and without either ──
    for f in ("cross_wave6.narration.json", "cross_wave6.narration.mp3"):
        shutil.copy(h.root / "tests" / f, h.tmp / f)
    plain = re.sub(r"    colorscript: 'auto',\n", "", src)
    h.check(plain != src, "the fixture's colorscript line was found")
    n = h.open(h.scene(plain, "cross_wave6"))
    calm = 1.2
    a, b = p.pixels(calm)[..., :3].astype(np.float64), n.pixels(calm)[..., :3].astype(np.float64)
    hills = (slice(1060, 1400), slice(0, 1080))  # the far planes and their haze, under the cabin
    rb = lambda x: float((x[..., 0] - x[..., 2]).mean())  # noqa: E731
    sat = lambda x: float((x.max(-1) - x.min(-1)).mean())  # noqa: E731
    h.check(sat(a[hills]) < 0.9 * sat(b[hills]) and a[hills].mean() > b[hills].mean(),
            f"the calm look reaches the far planes and their haze: chroma {sat(a[hills]):.1f} against {sat(b[hills]):.1f}, luma {a[hills].mean():.1f} against {b[hills].mean():.1f} (desaturated, lifted)")
    h.check(rb(a) < rb(b) - 3, f"the calm opening is cooler: R−B {rb(a):.1f} against {rb(b):.1f}")
    peak = 0.64 * p.duration  # rise-break-release peaks at two thirds
    pa, pn = p.pixels(peak)[..., :3].astype(np.float64), n.pixels(peak)[..., :3].astype(np.float64)
    h.check(rb(pa) > rb(pn) + 3, f"the peak is warmer than drawn: R−B {rb(pa):.1f} against {rb(pn):.1f}")
    flat = h.open(h.scene(plain.replace("        block: { type: 'figure', object: 'house'", "        planes: false, lens: false,\n        block: { type: 'figure', object: 'house'", 1), "cross_wave6_flat"))
    h.check(flat.hash(calm) != n.hash(calm), "the forest's planes and lens draw a different picture from the scene alone")
    h.check(not p.errors, f"no console errors: {p.errors}")
    p.strip([0.5, cabin - 0.5, cabin + 0.8, 7.0, 11.4, 16.5], h.out("cross_wave6.png"))

    # ── reely check: clean ──
    code, log = reely(h, "check", SCENE, "--no-live", "--no-cost")
    h.check(code == 0 and "(0 errors, 0 warnings)" in log, "reely check: 0 errors, 0 warnings — " + (log.strip().splitlines() or [""])[-1])

    # ── the strip ──
    out = h.tmp / "strip"
    code, log = reely(h, "colorscript", SCENE, "--out", out)
    h.equal(code, 0, "reely colorscript runs")
    data = out / "colorscript.latest.json"
    h.check((out / "colorscript.latest.png").is_file() and data.is_file(), "the strip and its data are written")
    if data.is_file():
        d = json.loads(data.read_text(encoding="utf-8"))
        h.equal(len(d["frames"]), 12, "twelve moments")
        h.check(all(not f["clamps"] for f in d["frames"]), "no label needed the grade held back")

    # ── judge: clears the bar on its proxy ──
    code, log = reely(h, "judge", SCENE, "--workers", "2")
    h.equal(code, 0, "reely judge clears the bar — " + next((l for l in log.splitlines() if l.startswith("score")), log[-300:]))
