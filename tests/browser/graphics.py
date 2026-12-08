"""
Stage 18 of PROGRAM.md: graphics in the world.

tests/graphics2d.scene.js (flat): the one-word captions show the word being said at its time (a *starred* one marked as
emphasis), and nothing between the phrases; `reely check` passes on it.
tests/graphics.scene.js (realistic): scene 1 pushes in on the man while a pin holds on to his head — the ring is drawn on
the point Reel.real.project gives for every frame, that point is where the rendered eyes are (the probe), and it travels
with the camera; scene 2's waveform moves with the voice (its height follows the measured level, it glows in the frame);
the cut into scene 3 flies the camera at the head; `reely check` passes on it.
"""
import subprocess
import sys

import numpy as np

TAGS = ("cast",)  # a heavy realistic-character check: CI runs it when the cast's files change, and every night


def reely(h, *args, timeout=1500):
    r = subprocess.run([sys.executable, str(h.root / "reely.py"), *map(str, args)], capture_output=True, text=True, encoding="utf-8", errors="replace",
                       cwd=str(h.root), timeout=timeout)
    return r.returncode, r.stdout + r.stderr


def caption_at(p, t):
    items = p.layout(t)["items"]
    caps = [it for it in items if it["kind"] == "caption"]
    return caps[0] if caps else None


def run(h):
    # ── 1 · one-word captions (2D) ──────────────────────────────────────────
    p = h.open("tests/graphics2d.scene.js")
    S = list(p.starts)
    words = p.eval("() => [0, 1].flatMap(i => Reel.internals.scene(i).words.map(w => [w.w, Reel.internals.scene(i).start + w.t0, Reel.internals.scene(i).start + w.t1]))")
    strip = lambda w: w.replace("*", "").strip(".,;:\"'")  # noqa: E731
    shown = []
    for w, t0, t1 in words:
        cap = caption_at(p, (t0 + t1) / 2)
        shown.append((strip(w), cap["text"] if cap else None, bool(cap and cap.get("em"))))
    h.check(all(want.upper() == (got or "").upper() for want, got, _ in shown), f"each word is shown as it is said: {[(a, b) for a, b, _ in shown if a.upper() != (b or '').upper()] or 'all ' + str(len(shown))}")
    h.check(all(c.get("word") for c in [caption_at(p, (words[0][1] + words[0][2]) / 2)] if c), "one word at a time (the word mode)")
    burning = [em for w, _, em in shown if w.lower() == "burning"]
    h.check(burning == [True] and not any(em for w, _, em in shown if w.lower() != "burning"), f"the starred word is the emphasis: {[(w, em) for w, _, em in shown if em]}")
    gap = S[1] + 0.3  # the next scene's lead: nobody speaks
    h.check(caption_at(p, gap) is None, "no caption while nobody speaks")
    cap = caption_at(p, (words[1][1] + words[1][2]) / 2)
    h.check(cap and cap["w"] <= 840 + 1 and cap["y"] + cap["h"] <= 1520, f"the word sits on the caption line: {cap and {k: round(cap[k]) for k in ('x', 'y', 'w', 'h')}}")
    # the pin in a 2D style: the ring is on its point, carried by the push-in
    px = p.pixels(S[0] + 2.6)
    h.check(px.shape[0] == 1920, "a frame")
    p.close()
    code, out = reely(h, "check", "tests/graphics2d.scene.js", "--no-cost")
    h.check(code == 0, "reely check passes on the 2D fixture" + ("" if code == 0 else ": " + out[-600:]))

    # ── 2 · the pin follows the projected head across the push-in (realistic) ──
    p = h.open("tests/graphics.scene.js", stage3d="preview")
    S = list(p.starts)
    pin_at = p.eval("() => Reel.internals.scene(0).at('@voice') - 0.2")
    dur0 = S[1] - S[0]
    ring = np.array([0xFF, 0xC4, 0x6B], dtype=float)  # the realistic accent (the ring's fill)
    pts = []
    for local in (pin_at + 1.0, (pin_at + 1.0 + dur0 - 0.35) / 2, dur0 - 0.35):
        px = p.pixels(S[0] + local)
        pr = p.eval("t => ({ head: Reel.real.project('head', 0, t), eyes: Reel.real.project('eyes', 0, t), probe: Reel.real.probe() })", local)
        eyes = pr["probe"]["subjects"][0]["eyes"]
        ex, ey = sum(e["x"] for e in eyes) / len(eyes), sum(e["y"] for e in eyes) / len(eyes)
        h.check(abs(ex - pr["eyes"]["x"]) < 3 and abs(ey - pr["eyes"]["y"]) < 3,
                f"t {local:.2f}: the projected eyes ({pr['eyes']['x']:.1f}, {pr['eyes']['y']:.1f}) are where the shot drew them ({ex:.1f}, {ey:.1f})")
        hx, hy = pr["head"]["x"], pr["head"]["y"]
        k = px.shape[1] / 1080
        # the ring's fill: the accent-coloured pixels near the projected head, and where their middle is
        x0, y0, r = int(round(hx * k)), int(round(hy * k)), int(round(40 * k))
        win = px[max(0, y0 - r):y0 + r + 1, max(0, x0 - r):x0 + r + 1, :3].astype(float)
        # the accent's hue at any exposure (the style's lens grade lies over the overlay too)
        top = np.maximum(win.max(axis=2, keepdims=True), 1)
        hit = (np.abs(win / top - ring / ring.max()).sum(axis=2) < 0.1) & (top[..., 0] > 150)
        if hit.sum() >= 4:
            ys, xs = np.nonzero(hit)
            cx, cy = (xs.mean() + max(0, x0 - r)) / k, (ys.mean() + max(0, y0 - r)) / k
        else:
            cx = cy = float("nan")
        ok = hit.sum() >= 4 and abs(cx - hx) < 5 and abs(cy - hy) < 5
        h.check(ok, f"t {local:.2f}: the pin's ring is drawn on the projected head ({hx:.1f}, {hy:.1f}): its fill's middle ({cx:.1f}, {cy:.1f}), {int(hit.sum())} px")
        if not ok:
            p.save(S[0] + local, h.out(f"pin_{local:.2f}.png"))
        pts.append((hx, hy, pr["head"]["depth"]))
    moved = max(abs(a[0] - b[0]) + abs(a[1] - b[1]) for a in pts for b in pts)
    h.check(moved > 12, f"the push-in moves the head in the frame ({moved:.0f} px) and the pin moves with it")
    h.check(pts[-1][2] < pts[0][2] - 0.05, f"the camera closes in: {pts[0][2]:.2f} m → {pts[-1][2]:.2f} m")
    items = p.layout(S[0] + pin_at + 1.6)["items"]
    h.check(any(it["kind"] == "text" and it.get("text") == "your skull" and it.get("plate") for it in items),
            f"the label reports to the layout QA (plated): {[(it['kind'], it.get('text'), it.get('plate')) for it in items if it['kind'] == 'text']}")

    # ── 3 · the waveform moves with the voice ───────────────────────────────
    d2 = S[2] - S[1]
    p.pixels(S[1] + d2 * 0.5)
    ts = [round(0.6 + k * 0.08, 2) for k in range(int((d2 - 1.2) / 0.08))]
    ser = p.eval("ts => Reel.real.probeSeries(ts).map(q => q.graphics[0])", ts)
    lv = np.array([g["level"] for g in ser])
    amp = np.array([g["amp"] for g in ser])
    live = np.array([g["alpha"] for g in ser]) > 0.99
    r = float(np.corrcoef(lv[live], amp[live])[0, 1]) if live.sum() > 5 else 0.0
    h.check(r > 0.5, f"its height follows the voice's level: r {r:.2f} over {int(live.sum())} instants")
    loud = amp[live & (lv > 0.5)]
    quiet = amp[live & (lv < 0.08)]
    h.check(loud.size and quiet.size and loud.mean() > 2 * quiet.mean(), f"loud {loud.mean() if loud.size else 0:.3f} against quiet {quiet.mean() if quiet.size else 0:.3f} of its full height")
    g = ser[len(ser) // 2]
    t_loud = ts[int(np.argmax(np.where(live, lv, -1)))]
    px = p.pixels(S[1] + t_loud)
    k = px.shape[1] / 1080
    gq = p.eval("() => Reel.real.probe().graphics[0]")
    sl = (slice(int((gq["y"] - 80) * k), int((gq["y"] + 80) * k)), slice(int((gq["x"] - 220) * k), int((gq["x"] + 220) * k)))
    band = px[sl][..., :3].astype(float)
    empty = p.pixels(S[1] + 0.75)[sl][..., :3].astype(float)  # before it appears (from: '@speak-0.3')
    lit = ((band.sum(axis=2) - empty.sum(axis=2) > 60) & (band[..., 2] - band[..., 0] > empty[..., 2] - empty[..., 0] + 8)).mean()
    h.check(lit > 0.01, f"it glows in the frame where it hangs: {lit * 100:.2f} % of its band is brighter and bluer than before it came")
    if lit <= 0.01:
        p.save(S[1] + t_loud, h.out("waveform.png"))
    h.check(g["x"] > 200 and g["x"] < 880, f"it hangs in the frame (x {g['x']:.0f})")

    # ── 4 · into the head ───────────────────────────────────────────────────
    dur1 = S[2] - S[1]
    depth = [p.eval("t => Reel.real.project('head', 1, t).depth", dur1 + x) for x in (0.0, 0.6, 1.2)]
    h.check(depth[2] < depth[0] * 0.6, f"the cut flies the camera at the head: {depth[0]:.2f} → {depth[1]:.2f} → {depth[2]:.2f} m")
    mid = p.layout(S[2] + 0.6)
    h.check(any(it.get("carried") for it in mid["items"]), "the incoming diagram's labels travel with the cut (carried)")
    p.close()
    code, out = reely(h, "check", "tests/graphics.scene.js", "--no-cost")
    h.check(code == 0, "reely check passes on the realistic fixture" + ("" if code == 0 else ": " + out[-800:]))
