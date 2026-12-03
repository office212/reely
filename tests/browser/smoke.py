"""The harness itself, on the smoke fixture: frames are frame-exact and repeatable, the layout QA answers, the audio bounces."""


def run(h):
    p = h.open("tests/smoke.scene.js")
    h.check(p.duration > 3 and len(p.starts) >= 2, f"the smoke fixture should have scenes and a duration, got {p.duration} s, starts {p.starts}")
    t = p.starts[0] + 2.0
    first = p.hash(t)
    p.hash(min(p.duration - 0.1, t + 1.5))  # seek away, then come back: time is the only input
    h.equal(p.hash(t), first, "the frame at the same time, drawn again after seeking away")
    px = p.pixels(t)
    h.equal(tuple(px.shape), (1920, 1080, 4), "the stage canvas in capture mode")
    h.check(int(px[..., :3].max()) - int(px[..., :3].min()) > 30, "the frame is one flat colour")
    items = p.layout(t)["items"]
    h.check(any(i.get("kind") == "title" for i in items), f"the layout QA reported no title at {t:.2f} s: {[i.get('kind') for i in items]}")
    sr, x = p.audio()
    h.equal(sr, 48000, "bounce sample rate")
    h.near(len(x) / sr, p.duration, 0.05, "bounce length vs video duration (s)")
    h.check(float(abs(x).max()) > 0.01, "the bounce is silent")
