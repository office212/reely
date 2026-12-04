"""
The beat grid with the camera and tracks, as a producer uses them on day one (tests/cross_part3_beats.scene.js,
watercolor, the generative score at 120 BPM): blocks on '@beat#n' / '@bar#2', a camera shake on '@bar#2', a whip cut
in on '@bar', an over track that bobs once per beat across both cuts (cycle { beats: 1 }) and a metronome drawn with
S.pulse in every scene — measured on the frames.
"""
BEAT = 0.5  # 120 BPM


def run(h):
    p = h.open("tests/cross_part3_beats.scene.js")
    g = p.eval("({ source: Reel.beats.grid.source, tempo: Reel.beats.grid.tempo, off: Reel.beats.report('bar').offGrid })")
    if not h.check(g["source"] == "score" and abs(g["tempo"] - 120) < 1e-9, f"the score's own grid at 120 BPM: {g}"):
        return
    h.equal(g["off"], [], "every cut is on a bar line (no off-grid warning)")
    p.strip([0.3, 1.0, 2.1, 4.02, 4.3, 6.0, 8.1, 10.25], h.out("strip.png"), height=420)  # for the eye

    # ── the anchors: scene-local beats and bars ──
    got = p.eval("() => [Reel.timeOf(0, '@beat#2'), Reel.timeOf(0, '@bar#2'), Reel.timeOf(1, '@bar'), Reel.timeOf(1, '@beat#6'), Reel.timeOf(2, '@bar#2')]")
    h.check(all(abs(a - b) < 1e-6 for a, b in zip(got, [0.5, 2.0, 0.0, 2.5, 2.0])), f"'@beat#2' '@bar#2' '@bar' '@beat#6' '@bar#2' resolve to 0.5 2 0 2.5 2: {got}")
    shake = [p.eval("t => Reel.camera.at(t).shake", t) for t in (1.9, 2.05)]
    h.check(shake[0] < 0.05 < 0.2 < shake[1], f"scene 1's camera shakes on '@bar#2' (2.0 s), not before: {shake}")
    h.check(p.eval("([t, i]) => Reel.camera.core.smearAt(t, i)", [4.04, 1]) > 4, "scene 2's whip, on its first bar line, smears its first frames")

    # ── the track: one bob per beat, locked to the grid, in the scene that owns each frame — across both cuts ──
    for T in (1.0, 3.5, 4.0, 6.0, 8.0, 10.0):
        hi, lo = (p.eval("t => Reel.tracks.state('bounce', t).y", t) for t in (T, T + BEAT / 2))
        h.check(abs(hi - 636) < 0.01 and abs(lo - 584) < 0.01, f"T={T}: the track is at the top of its bob on the beat and at the bottom half a beat later: y {hi:.2f}, {lo:.2f}")
        marks = [[it for it in p.layout(t)["items"] if it.get("track") == "bounce" and it.get("kind") == "figure"] for t in (T + 1 / 24, T + BEAT / 2)]
        if h.check(all(marks), f"T={T}: the track reports its figure"):
            dy = (marks[0][-1]["y"] + marks[0][-1]["h"] / 2) - (marks[1][-1]["y"] + marks[1][-1]["h"] / 2)
            h.check(40 < dy < 62, f"T={T}: on the frames the star moves {dy:.1f} px between the beat and half a beat later (52 × the camera's zoom)")

    # ── the metronome: the dot of this beat swells on the beat (S.pulse) and shrinks before the next ──
    def lit(t):
        px = p.pixels(t)[1340:1500, 300:780, :3].astype(int)
        return int(((px[..., 0] > 150) & (px[..., 0] - px[..., 2] > 50)).sum())
    on, late = [lit(t + 0.02) for t in (1.0, 6.0, 10.0)], [lit(t + 0.45) for t in (1.0, 6.0, 10.0)]
    h.check(all(a > 1.5 * b > 0 for a, b in zip(on, late)), f"the metronome's dot swells on the beat: {on} px on it, {late} px just before the next")
    h.equal(p.hash(6.02), p.hash(6.02), "the same frame twice")

    # ── record.py's cache: a video that reads the grid carries it in every scene's fingerprint ──
    fp = p.eval(h.record.FINGERPRINT_JS)
    h.check(all('["beats","score",120,' in s for s in fp["scenes"]), "every scene's cache fingerprint carries the beat grid")
