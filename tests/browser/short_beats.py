"""
Short beats on real pixels: a scene of 1.5–2.6 s is fully on screen for most of its life (its cut, its title and its
block arrive in proportion), a hard cut is instant, and a full-length scene still takes the time it always took.
tests/short_beats.scene.js is the narrated countdown; tests/durations.scene.js is the same idea without narration.
"""
import numpy as np

TITLE = (slice(215, 500), slice(90, 990))  # the title zone
GROUND = (slice(1600, 1900), slice(0, 1080))  # under the captions: only the scene's background lives here


def diff(a, b, zone):
    """Mean absolute difference of two frames inside a zone, 0…255."""
    return float(np.abs(a[zone][..., :3].astype(np.int16) - b[zone][..., :3].astype(np.int16)).mean())


def settled(h, p, scene, length, what):
    """At 40 % of a short scene the picture is the one it ends on: the cut is over and the title has landed."""
    early, late = p.pixels(f"{scene}:{length * 0.4:.3f}"), p.pixels(f"{scene}:{length * 0.9:.3f}")
    # measured on this fixture: under 1.5 once settled (the background drifts a little), 30–150 while something arrives
    h.check(diff(early, late, GROUND) < 1.0, f"{what}: the cut is still running at 40 % of its {length:g} s (background differs by {diff(early, late, GROUND):.1f})")
    h.check(diff(early, late, TITLE) < 3.0, f"{what}: the title is still arriving at 40 % of its {length:g} s (title zone differs by {diff(early, late, TITLE):.1f})")
    items = p.layout(f"{scene}:{length * 0.4:.3f}")["items"]
    h.check(any(i.get("kind") == "title" for i in items), f"{what}: the layout QA sees no title at 40 % of the scene")
    return late


def run(h):
    p = h.open("tests/short_beats.scene.js")
    durs = [round(b - a, 3) for a, b in zip(p.starts, p.starts[1:])]
    if not h.equal(durs, [1.5, 1.68, 2.08, 2.62, 4.81], "scene lengths from the committed manifest"):
        return
    scales = p.eval("Reel.SCENE_DURS.map((d, i) => Reel.timeScale(i))")
    h.equal([round(k, 3) for k in scales], [0.25, 0.333, 0.594, 0.25, 1.0], "Reel.timeScale per scene (tight, lead 0.3, a 2.08 s beat, tight, full length)")
    p.strip(["1:0.15", "1:0.75", "2:0.15", "2:0.75", "3:0.15", "3:0.75", "4:0", "4:0.3", "5:0.3", "5:2.5"], h.out("countdown.png"), height=420)  # for the eye

    late = {s: settled(h, p, s, durs[s - 1], f"scene {s}") for s in (1, 2, 3, 4)}

    # a hard cut (scene 4: transition { type: 'cut' }): its first frame is already all of scene 4, the frame before all of scene 3
    first4, before4 = p.pixels("4:0"), p.pixels(p.starts[3] - 1 / 24)
    h.check(diff(first4, late[4], GROUND) < 1.0, f"hard cut: the first frame of scene 4 is not scene 4 yet (background differs by {diff(first4, late[4], GROUND):.1f})")
    h.check(diff(before4, late[3], GROUND) < 1.0, f"hard cut: the last frame before it is not scene 3 any more (background differs by {diff(before4, late[3], GROUND):.1f})")

    # the default cut into scene 3 starts on the outgoing picture (a wipe, not a jump) and is over well inside 0.6 s
    first3 = p.pixels("3:0")
    h.check(diff(first3, late[2], GROUND) < 1.0, f"scene 3 should open on scene 2's picture (background differs by {diff(first3, late[2], GROUND):.1f})")

    # a full-length scene is not scaled: 0.3 s in, its 0.85 s wipe has not reached the lower part of the frame
    settled5, early5 = p.pixels("5:2.5"), p.pixels("5:0.3")
    h.check(diff(early5, settled5, GROUND) > 20, f"scene 5 (4.81 s) arrived too fast: at 0.3 s its background differs from the settled one by only {diff(early5, settled5, GROUND):.1f}")

    # ── //@durations: directed lengths without narration ──
    d = h.open("tests/durations.scene.js")
    h.equal([round(x, 3) for x in d.starts], [0, 2.75, 6.75, 8.25, 11.75], "scene starts from //@durations 2.75, 4, 1.5, 3.5")
    h.near(d.duration, 11.75, 1e-6, "duration from //@durations")
    settled(h, d, 3, 1.5, "//@durations scene 3 (1.5 s)")
    settled(h, d, 1, 2.75, "//@durations scene 1 (2.75 s)")
    sr, x = d.audio()
    h.near(len(x) / sr, 11.75, 0.05, "bounce length of the //@durations video (s)")
    h.check(float(abs(x).max()) > 0.01, "the //@durations video bounces to silence")
