"""
cross_wave5 — wave 5's two halves on one seamless loop (tests/cross_wave5.scene.js): a droste zoom (modules/droste.js)
with its Shepard bed, under a time map on the beat grid (modules/timewarp.js). The freeze holds every droste level at once
(they share world time) and the sound tape-stops with it; the stutter repeats the zoom; the map keeps the clock at both
ends, so frame(D) is frame(0) and tools/loopqa.py passes on picture and sound.
"""

FPS = 24


def run(h):
    import numpy as np
    from tools import loopqa

    p = h.open("tests/cross_wave5.scene.js")
    D = p.duration
    world = lambda c: p.eval("t => Reel.internals.worldTime(t)", c)
    h.equal(int(round(D * FPS)), 192, "the loop is 8 s = 4 bars at 120 BPM")
    h.equal(p.hash(D), p.hash(0.0), "frame(D) is frame(0): the time map keeps the clock at both ends of the droste loop")
    rep = loopqa.measure(p, {}, pairs=16, out=h.out(""))
    h.check(rep["ok"], f"loopqa passes: {rep['errors']}")
    h.check(rep.get("audio", {}).get("ok") is True, f"the sound's seam is clean: {rep.get('audio')}")

    # the freeze on the second bar line: the world holds at 2 s, and with it every droste level (one world time)
    h.near(world(2.3), 2.0, 1e-9, "the world holds on the second bar line")
    h.equal(p.hash(2.1), p.hash(2.45), "the whole recursion freezes: every level is the same picture through the hold")
    h.check(p.hash(1.8) != p.hash(1.9), "…and it zoomed before it")
    holds = p.eval("Reel.timewarp.holds()")
    h.check(len(holds) == 1 and abs(holds[0][0] - 2.0) < 1e-6 and abs(holds[0][1] - 2.5) < 1e-6, f"the freeze is the one declared hold: {holds}")
    # the stutter from the fourth bar line: a half-beat grain (0.25 s) four times
    h.near(world(6.3), world(6.05), 1e-9, "the stutter repeats its half-beat")
    h.equal(p.hash(6.05), p.hash(6.3), "…and so does the zoom")
    h.near(world(7.2), 7.2, 1e-9, "after the stutter the world runs on the clock")

    # the sound: the bed and the score tape-stop into the freeze and fall silent while it holds
    sr, a = p.audio()
    rms = lambda t0, t1: float(np.sqrt(np.mean(a[int(t0 * sr):int(t1 * sr)] ** 2)))
    before, held = rms(1.5, 1.9), rms(2.15, 2.35)  # the tape stops over ±0.125 s about 2 s and restarts about 2.5 s
    h.check(held < before * 0.1, f"the mix tape-stops into the freeze: rms {held:.4f} while held against {before:.4f} before")
    beds = p.eval("() => Reel.audio.session.events.filter(e => e.type === 'buffer' && e.bus === 'bed').length")
    h.equal(beds, 1, "the droste's Shepard bed is in the mix")
    p.strip([1.9, 2.2, 3.0, 6.05, 6.3, 7.9], h.out("cross_wave5.png"))
