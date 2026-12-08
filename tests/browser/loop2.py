"""The designed seam (modules/loop.js `loop: { seam }`) and the arranged score (modules/arrange.js) on real pixels and a
real bounce: tests/loop2_bare.scene.js wraps on a match cut (bulb → counter → bulb), its tempo is bent to whole bars
(118 → 120 BPM, 5 bars over 10 s), the arrangement lands on the bar grid and resolves to the dominant at the seam, and
tools/loopqa.py's measure() — the strict wrap, the colour, the beat, the level and the spectrum at the seam — passes."""


def run(h):
    from tools import loopqa

    p = h.open("tests/loop2_bare.scene.js")
    D = p.duration
    h.check(abs(D - 10.0) < 1e-6, f"the fixture is 3.2 + 3.2 + 3.6 = 10 s, got {D}")
    seam = p.eval("Reel.loop.seam()")
    h.equal(seam["spec"]["type"], "match", f"seam 'auto' between two figures (bulb … counter … bulb, not two objects) is a match: {seam}")
    h.equal(p.eval("Reel.internals.transitionFor(0).type"), "match", "scene 1's cut is the seam's")
    g = p.eval("Reel.audio.grid()")
    h.check(abs(g["tempo"] - 120.0) < 1e-6, f"fit: 118 BPM bent to 120, 5 whole bars over 10 s — got {g['tempo']}")
    arr = p.eval("Reel.audio.describe().arrangement")
    h.check(arr and arr["feel"] == "drive", f"the tech mood plays the drive feel: {arr and arr['feel']}")
    bar = 240.0 / g["tempo"]
    for sec in arr["sections"]:
        h.check(abs(sec["t"] / bar - round(sec["t"] / bar)) < 1e-6, f"section {sec['name']} starts on a bar line: {sec['t']} s")
    h.check(arr["sections"][0]["name"] != "intro", f"a loop starts on its verse, not an intro: {arr['sections']}")
    h.check(p.eval("Reel.audio.describe().subtle"), "arrange=on makes the automatic effects subtle")

    r = loopqa.measure(p, {}, pairs=24, out=None)
    h.check(not r["errors"], "loopqa passes on the designed seam:\n" + "\n".join(r["errors"]))
    h.check(r["designed"], "the video writes `loop`: the wrap is judged strictly")
    h.check(r["beat"]["bar_ok"], f"the loop is whole bars: {r['beat']}")
    h.check(r["level"]["st_dip"] > -loopqa.SEAM_DIP_LU, f"no level dip at the seam: {r['level']}")
    p.strip([D - 2 / 24, D - 1 / 24, 0.0, 1 / 24], h.out("seam.png"))
