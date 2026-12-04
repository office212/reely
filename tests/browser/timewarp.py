"""The time warp on real pixels (modules/timewarp.js, engine.js worldTime): tests/timewarp.scene.js against the same video
without `time` and `rewind`. Everything drawn follows the world: above the captions, the warped frame at clock c IS the
plain frame at world(c) — in the freeze, the 0.4× ramp, the reverse, the stutter and the replay after the rewind. The
captions keep the clock. The rewind's own frames carry the VHS streak; the cut after it is back on the clock. A map that
keeps the clock renders byte for byte what no map renders. The freeze is the one declared hold."""

import shutil

FPS = 24
TOP = 1340  # the picture above the caption chip (the chip follows the clock, the picture the world)


def variant(h, src, name):
    for ext in ("narration.json", "narration.mp3"):
        shutil.copy(h.root / f"tests/timewarp.{ext}", h.tmp / f"timewarp.{ext}")
    return h.scene(src, name)


def run(h):
    import numpy as np

    src = (h.root / "tests/timewarp.scene.js").read_text(encoding="utf-8")
    p = h.open("tests/timewarp.scene.js")
    a, b = src.index("    time: ["), src.index("    tracks: [")
    plain_src = (src[:a] + src[b:]).replace(", rewind: { at: '@again', back: 1, dur: 0.5 }", "")
    q = h.open(variant(h, plain_src, "timewarp"))
    world = lambda c: p.eval("t => Reel.internals.worldTime(t)", c)
    top = lambda pl, t: pl.pixels(t)[:TOP]

    starts = p.starts
    stop = starts[0] + 1.241  # 'stop,' in the manifest
    h.near(world(stop + 0.3), stop, 1e-9, "the world holds on 'stop' through the freeze")
    holds = p.eval("Reel.timewarp.holds()")
    h.check(len(holds) == 1 and abs(holds[0][0] - stop) < 1e-6 and abs(holds[0][1] - stop - 0.6) < 1e-6, f"the freeze is the one declared hold: {holds}")
    rew = starts[3] + 1.534  # 'again.'
    probes = {
        "before": 0.8, "freeze": stop + 0.3, "catch-up": stop + 1.2, "ramp": starts[1] + 1.0, "stutter": 6.6,
        "reverse": starts[2] + 2.2, "replay": rew + 0.6, "after the cut": starts[1] + 0.05,
    }
    for what, c in probes.items():
        w = world(c)
        d = float(np.abs(top(p, c).astype(int) - top(q, w).astype(int)).max())
        h.check(d == 0, f"{what}: the warped frame at clock {c:.3f} s is the plain frame at world {w:.3f} s above the captions (max difference {d})")
    # the world's clock read off the frames: frozen, slow, backwards, repeating
    h.check((top(p, stop + 0.1) == top(p, stop + 0.5)).all(), "the freeze holds the picture still")
    h.check(not (top(p, stop - 0.3) == top(p, stop - 0.1)).all(), "…which moved before it")
    h.near(world(starts[1] + 1.2) - world(starts[1] + 0.7), 0.2, 1e-9, "0.4×: half a second of clock is 0.2 s of world")
    h.check(world(starts[2] + 2.2) < world(starts[2] + 2.1), "the reverse runs back")
    h.near(world(6.6), world(6.1), 1e-9, "the stutter repeats its beat")
    h.check((top(p, 6.6) == top(p, 6.1)).all(), "…and so does its picture")
    # captions keep the clock: the chip at clock c says what the plain video says at c
    for c in (stop + 0.4, starts[1] + 1.2, starts[2] + 2.2):
        cp = [it for it in p.layout(c)["items"] if it["kind"] == "caption"]
        cq = [it for it in q.layout(c)["items"] if it["kind"] == "caption"]
        h.check(len(cp) == 1 and len(cq) == 1 and all(abs(cp[0][k] - cq[0][k]) < 0.5 for k in "xywh"), f"captions at clock {c:.2f} s follow the clock: {cp} vs {cq}")
    # the rewind: a streak over its frames, the world running back; then back on the clock at the end
    mid = rew + 0.25
    h.check(world(mid) < rew - 0.3, f"the rewind runs the world back: world({mid:.2f}) = {world(mid):.3f}")
    d = float(np.abs(top(p, mid).astype(int) - top(q, world(mid)).astype(int)).mean())
    h.check(d > 4, f"the rewind's frames carry the VHS streak (mean difference {d:.1f} against the clean frame)")
    h.near(world(p.duration - 1e-3), p.duration - 1e-3 - 1.5, 1e-6, "the replay after the rewind runs 1.5 s late until the video's end (the next cut)")
    p.strip([stop - 0.2, stop + 0.3, starts[1] + 1.0, 6.1, 6.6, starts[2] + 2.2, rew + 0.1, mid, rew + 0.6], h.out("timewarp.png"))
    p.save(mid, h.out("rewind.png"))

    # a map that keeps the clock is no warp at all: byte for byte the plain video
    ident = plain_src.replace("    tracks: [", "    time: [[0, 0], ['2:0', '2:0'], ['@end', '@end']],\n    tracks: [", 1)
    r = h.open(variant(h, ident, "timewarp_identity"))
    h.equal(r.eval("Reel.timewarp.active()"), False, "an identity map is not active (the bounce takes the classic path)")
    for k in range(0, int(p.duration * FPS), 7):
        if r.hash(k / FPS) != q.hash(k / FPS):
            h.check(False, f"the identity map changes frame {k}")
            break

    # the build's refusals reach the author as one line
    probs = "\n".join(h.problems(variant(h, src.replace("['4:0', '4:0', 'outQuad'],", ""), "timewarp_late")))
    h.check("runs 0.900 s behind the clock to the end" in probs and "'4:0'" in probs, f"a narrated video left late fails the build with the key to write: {probs[:300]}")

    # record.py's scene cache: a clock span that shows another scene's world depends on that scene's definition
    h.check(all(p.eval(f"Reel.timewarp.fingerprint({i})") == "" for i in range(4)), "the fixture's warps stay inside their scenes: no extra fingerprint")
    ahead = plain_src.replace("    tracks: [", "    time: [['1:0.5', '1:0.5'], ['1:1.0', '2:0.5'], ['2:0.5', '2:0.5']],\n    tracks: [", 1)
    f = h.open(variant(h, ahead, "timewarp_ahead"))
    fp = f.eval("Reel.timewarp.fingerprint(0)")
    h.check(fp.startswith("|timewarp:1=") and "Slow *motion*" in fp, f"scene 1's clock shows scene 2's world: its fingerprint names scene 2 ({fp[:80]})")
