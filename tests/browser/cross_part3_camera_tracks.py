"""
The camera, tracks and an extension of the scene file's own together, as a producer uses them on day one
(tests/cross_part3_camera_tracks.scene.js, halftone): a moon track that crosses every cut at depth 0.4 under four
different cameras (a push-in continued over a cut, keyframes that frame a figure, a shake, a whip), a star that follows
it, a hud label with a sound, and the scene file's own `tideline` extension that reads the moon track in an under hook.
"""
MOON = """t => { window.seek(t); const i = Reel.internals.sceneAt(t), s = Reel.tracks.state('moon', t), M = Reel.camera.matrix(Reel.internals.scene(i), 0.4);
  return { i, x: M[0] * s.x + M[2] * s.y + M[4], y: M[1] * s.x + M[3] * s.y + M[5], wx: s.x, wy: s.y }; }"""


def run(h):
    p = h.open("tests/cross_part3_camera_tracks.scene.js")
    starts = p.starts[:4]
    if not h.equal(p.eval("Reel.SCENES"), 4, "four scenes from the committed manifest"):
        return
    p.strip([1.0, starts[1] + 0.3, "2:3.0", "3:2.0", "3:4.4", starts[3] + 0.25, "4:2.5"], h.out("strip.png"), height=420)  # for the eye

    # ── the moon: one path in the world through every cut, where the camera's depth-0.4 layer puts it ──
    prev = None
    for k in range(1, 4):
        for t in (starts[k] - 1 / 24, starts[k], starts[k] + 1 / 24, starts[k] + 0.3):
            w = p.eval(MOON, t)
            its = [it for it in p.layout(t)["items"] if it.get("track") == "moon" and it.get("scene") == w["i"]]
            if h.check(its, f"t={t:.3f}: the moon reports its figure in the scene that owns the frame"):
                cx, cy = its[-1]["x"] + its[-1]["w"] / 2, its[-1]["y"] + its[-1]["h"] / 2
                h.check(abs(cx - w["x"]) < 0.6 and abs(cy - w["y"]) < 0.6, f"t={t:.3f}: the moon is marked at ({cx:.1f}, {cy:.1f}); depth 0.4 of scene {w['i'] + 1}'s camera puts it at ({w['x']:.1f}, {w['y']:.1f})")
            if prev is not None and t - prev[0] < 0.05:  # one frame apart: the path in the world never jumps at a cut
                h.check(abs(w["wx"] - prev[1]) < 6 and abs(w["wy"] - prev[2]) < 6, f"t={t:.3f}: the moon's path jumps from {prev[1:]} to ({w['wx']:.1f}, {w['wy']:.1f})")
            prev = (t, w["wx"], w["wy"])
    lead, star = p.eval("t => [Reel.tracks.state('moon', t - 0.25), Reel.tracks.state('glow', t)]", 6.0)
    h.check(abs(star["x"] - (lead["x"] + 90)) < 30 and abs(star["y"] - (lead["y"] - 70)) < 30, f"the star trails the moon by a quarter of a second: {star['x']:.0f},{star['y']:.0f} vs {lead['x']:.0f},{lead['y']:.0f}")

    # ── the cameras: the push-in runs on over the cut into scene 2; scene 3 shakes on '@falls'; scene 4 whips ──
    z = [p.eval("t => Reel.camera.at(t).zoom", starts[1] + d) for d in (-1 / 24, 0, 1 / 24)]
    h.check(z[0] < z[1] < z[2] and z[2] < 1.1 and abs((z[2] - z[1]) - (z[1] - z[0])) < 2e-3, f"scene 2 continues scene 1's push-in at the same speed: zoom {z}")
    falls = p.eval("() => Reel.SCENE_STARTS[2] + Reel.timeOf(2, '@falls')")
    h.check(p.eval("t => Reel.camera.at(t).shake", falls + 0.05) > 0.3, "scene 3 shakes on '@falls'")
    h.check(p.eval("([t, i]) => Reel.camera.core.smearAt(t, i)", [starts[3] + 0.08, 3]) > 20, "scene 4's whip smears its first frames")

    # ── the hud label: fixed on the frame while the camera moves, its pop joins the automatic score ──
    rises = p.eval("() => Reel.SCENE_STARTS[1] + Reel.timeOf(1, '@rises')")
    tags = [[it for it in p.layout(t)["items"] if it.get("track") == "tag" and it.get("kind") == "text"] for t in (rises + 0.6, falls - 0.3)]
    if h.check(all(tags), f"the hud label is reported from '2:@rises' to '3:@falls': {[len(x) for x in tags]}"):
        h.check(abs(tags[0][0]["x"] - tags[1][0]["x"]) < 0.5 and abs(tags[0][0]["y"] - tags[1][0]["y"]) < 0.5, "the hud label stays put while the cameras move")
    pops = p.eval("t => Reel.audio.session.events.filter(e => e.type === 'fx' && e.fx === 'pop' && Math.abs(e.t - t) < 1e-6).length", rises)
    h.equal(pops, 1, "the label's pop is in the score at '2:@rises' (no sfx list: the director's score keeps going)")

    # ── the scene file's own extension: registered from the scene file, and its build check ──
    h.check(p.eval("Reel.ext.source('tideline')") == "cross_part3_camera_tracks.scene.js", "the tideline extension is the scene file's own")
    src = (h.root / "tests/cross_part3_camera_tracks.scene.js").read_text(encoding="utf-8")
    (h.tmp / "cross_part3_camera_tracks.narration.json").write_bytes((h.root / "tests/cross_part3_camera_tracks.narration.json").read_bytes())
    bad = h.problems(h.scene(src.replace("id: 'moon',", "id: 'luna',").replace("track: 'moon'", "track: 'luna'").replace("state('moon'", "state('luna'"), "no_moon"))
    h.check(any("tideline: the tide follows a track called 'moon'" in b for b in bad), f"the extension's validate fails the build without a moon track: {bad[:3]}")

    # ── record.py's cache: every scene depends on the tracks and every camera ──
    fp = p.eval(h.record.FINGERPRINT_JS)
    h.check(all('"tracks"' in s and '"camera"' in s for s in fp["scenes"]), "every scene's cache fingerprint carries the tracks and the cameras")
    h.check(all(fp["code"]), "…and the scene file's own extension makes every scene depend on the whole file")
