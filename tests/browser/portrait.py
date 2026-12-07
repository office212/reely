"""
Stage 1 of PROGRAM.md on tests/portrait.scene.js, read through Reel.real.probe(): the portrait rigs put the key at three
quarters with the catchlight in the light's own shape, the lens focuses on the near eye, a face is never shot wider than
50 mm, a medium shot of a person is waist up, the gaze follows its track (the lens, away, another subject's head), the
saccades never tick on a clock, the pupils differ a little, and a shot sentence reads the new words.
"""

TAGS = ("cast",)  # a heavy realistic-character check: CI runs it when the cast's files change, and every night


def run(h):
    p = h.open("tests/portrait.scene.js", stage3d="preview")
    S = list(p.starts)

    def probe(scene, at=1.5):
        p.pixels(S[scene] + at)
        return p.eval("Reel.real.probe()")

    # 1 · loop light at a three-quarter view
    pr = probe(0)
    sub = pr["subjects"][0]
    eyes = [e for e in sub["eyes"] if e["front"]]
    h.equal(pr["light"], "loop", "scene 1 is lit by the loop rig")
    h.check(25 <= pr["key"]["angle"] <= 85 and pr["key"]["elevation"] > 10, f"the key stands at three quarters, above the eyes: {pr['key']}")
    near = min(e["dist"] for e in sub["eyes"])
    h.check(abs(pr["focus"] - near) / near < 0.02, f"the lens focuses on the near eye: focus {pr['focus']:.3f} m, near eye {near:.3f} m")
    h.check(len(eyes) == 2 and all(e["catch"] == "box" for e in eyes), f"a person's catchlights are the softbox's shape: {[e['catch'] for e in eyes]}")
    pu = [e["pupil"] for e in sub["eyes"]]
    d = abs(pu[0] - pu[1]) / (sum(pu) / 2)
    h.check(0.01 <= d <= 0.1, f"the pupils differ a little (anisocoria): {d * 100:.1f} %")
    h.check(all(e["toLens"] > 0.99 for e in eyes), f"the eyes find the lens: {[round(e['toLens'], 4) for e in eyes]}")
    # the three-quarter view: the eyes are no longer level with the lens — one is nearer than the other
    h.check(abs(sub["eyes"][0]["dist"] - sub["eyes"][1]["dist"]) > 0.012, f"a three-quarter view puts one eye nearer: {[round(e['dist'], 3) for e in sub['eyes']]}")

    # 2 · a 24 mm lens asked of a face is shot at 50 mm
    pr = probe(1)
    h.equal(pr["lens"], 50, "a face is never shot wider than 50 mm (the scene asks for 24)")
    h.equal(pr["light"], "rembrandt", "scene 2 is lit by the Rembrandt rig")

    # 3 · window light, and a gaze track: the lens, down at 1.2 s, the lens again at 2.2 s
    pr = probe(2)  # past the cut: during it the scene before is drawn too
    h.check(all(e["catch"] == "window" for e in pr["subjects"][0]["eyes"]), f"window light mirrors as panes: {[e['catch'] for e in pr['subjects'][0]['eyes']]} ({pr['light']})")
    ser = p.eval("ts => Reel.real.probeSeries(ts)", [0.6, 1.7, 2.7])
    look = [min(e["toLens"] for e in s["subjects"][0]["eyes"]) for s in ser]
    h.check(look[0] > 0.99 and look[1] < 0.97 and look[2] > 0.99, f"the gaze follows its track (to the lens: {[round(x, 3) for x in look]})")

    # 4 · two people at a medium shot: she looks at his head
    pr = probe(3)
    her, him = pr["subjects"][0], pr["subjects"][1]
    hx = him["box"]["x"] + him["box"]["w"] / 2
    ex = sum(e["x"] for e in her["eyes"]) / 2
    h.check(all(e["toLens"] < 0.97 for e in her["eyes"]) and all((e["dir"][0] > 0) == (hx > ex) for e in her["eyes"]), f"gaze {{ subject: 1 }} turns her eyes toward him: {[[round(v, 2) for v in e['dir']] for e in her['eyes']]}")

    # 5 · a sentence: rembrandt light, medium shot, three-quarter view — a person at a medium shot is waist up
    pr = probe(4)
    b = pr["subjects"][0]["box"]
    h.check(pr["light"] == "rembrandt" and b["y"] + b["h"] > 1920 * 1.15, f"a medium shot of a person is waist up: the body runs {b['y'] + b['h']:.0f} px down a 1920 px frame")
    shot = p.eval("Reel.real.parse('woman in a studio, portrait light, headshot, 3/4 broad view, locked off')")
    h.check(not shot["unknown"] and shot["shot"]["light"] == "loop" and shot["shot"]["camera"]["angle"] == "3/4 broad" and shot["shot"]["camera"]["size"] == "headshot",
            f"a sentence reads 'portrait light' and '3/4 broad view': {shot}")

    # saccades: fixations of 0.25–3.5 s whose gaps vary (a metronome's do not)
    gaps = p.eval("""(() => { const f = Reel.real.cast.fixations(4242, 120).slice(1).map(x => x[0]); return f.slice(1).map((t, i) => t - f[i]); })()""")
    m = sum(gaps) / len(gaps)
    cv = (sum((g - m) ** 2 for g in gaps) / len(gaps)) ** 0.5 / m
    h.check(min(gaps) >= 0.25 and max(gaps) <= 4 and 0.5 <= m <= 1.6 and cv >= 0.35, f"saccade gaps vary: mean {m:.2f} s, cv {cv:.2f}, {min(gaps):.2f}–{max(gaps):.2f} s")
    a = p.eval("[Reel.real.cast.saccadeAt(3.3, 7), Reel.real.cast.saccadeAt(3.3, 7)]")
    h.equal(a[0], a[1], "saccadeAt is a pure function of time and seed")
