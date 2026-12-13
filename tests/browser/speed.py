"""
Stage 12 of PROGRAM.md (speed), on a small realistic video (a sphere, a block, foley, a tension curve, mix lanes).

  marks     Reel.marks() renders a scene only for what it reports: the 3D shot reports no box, so it is not lit
            (qa.marking) — the boxes are the ones the real frame reports, and a marks call costs a fraction of a frame
  foley     the soundtrack's bounce (foley samples Reel.marks every 1/48 s) takes seconds, not a 3D render per sample
  cache     a change to the mix, a sound cue or the foley alone keeps every scene's fingerprint (the picture is cached apart from the sound); a
            change to a scene's tension moves them (the curve shapes every frame); the function the tension module
            installs (captionStyle.pop) is engine code, not the scene file's
  grain     with the texture held still (Reel.texture.force('static'), what the judge measures motion on) the film grain
            holds still too: two frames of a locked-off shot differ less than with the grain running
"""
import time

SCENE = """//@title Speed
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=90 arp=off sub=off
//@durations 3, 3
(function () {
  'use strict';
  Reel.video({
    foley: 'auto',
    mix: { lanes: { music: [['1:0', -6], ['2:0', LEVEL, 'ioSine']] } },
    sound: { cues: [{ at: '1:1', fx: 'pop', gain: GAIN }] },
    scenes: [
      { bg: 'cool', title: { text: 'A *sphere*', at: 0 }, tension: TENSION, shot: { subject: 'sphere', set: 'studio', light: 'studio', camera: { move: 'static', size: 'medium' } } },
      { bg: 'cool', title: 'Two *steps*', tension: 0.8, shot: 'studio, studio light, static',
        block: { type: 'flow', direction: 'right', steps: [{ label: 'one', at: 0.5 }, { label: 'two', at: 1.2 }] } },
    ],
  });
})();
"""


def src(level=0, tension=0.3, gain=0.5, foley="'auto'"):
    return SCENE.replace("LEVEL", str(level)).replace("TENSION", str(tension)).replace("GAIN", str(gain)).replace("foley: 'auto'", f"foley: {foley}")


def boxes(items):
    return sorted((i.get("kind"), str(i.get("text") or ""), round(i["x"]), round(i["y"]), round(i["w"]), round(i["h"]))
                  for i in items if i.get("kind") in ("text", "figure"))


def run(h):
    import numpy as np
    html = h.build(h.scene(src(), "speed"))
    p = h.open(html, stage3d="draft")

    # 1 · marks: the boxes of the real frame, without lighting the shot
    for t in ("1:1.0", "2:0.4", "2:2.2"):
        T = p.at(t)
        real = boxes(p.layout(T)["items"])
        i, local = (0, T) if T < p.starts[1] else (1, T - p.starts[1])
        marked = boxes(p.eval("([i, t]) => Reel.marks(i, { at: t, raw: false })", [i, local]))
        h.equal(marked, real, f"Reel.marks at {t} reports the boxes the real frame reports")
    t0 = time.time()
    for k in range(4):
        p.pixels(p.at("1:0.5") + k / 24)
    frame_s = (time.time() - t0) / 4
    t0 = time.time()
    p.eval("() => { for (let k = 0; k < 24; k++) Reel.marks(0, { at: 0.1 + k / 48 }); }")
    mark_s = (time.time() - t0) / 24
    h.check(mark_s < frame_s / 3, f"a marks call lights no shot: {mark_s * 1000:.0f} ms against {frame_s * 1000:.0f} ms a frame")

    # 2 · foley: the bounce samples the marks every 1/48 s and still takes seconds
    t0 = time.time()
    sr, x = p.audio()
    took = time.time() - t0
    h.check(took < 60, f"the bounce of a 6 s realistic video with foley takes {took:.1f} s (a 3D render per sample would take minutes)")
    h.check(float(abs(x).max()) > 0.01, "the bounce is not silent")

    # 3 · cache: the mix alone keeps the picture's fingerprints; a tension moves them
    keys = lambda path: h.record.scene_keys(path, {"fps": 24}, [72, 72], None, False, "draft", browser=h.browser)  # noqa: E731
    base = keys(html)
    louder = keys(h.build(h.scene(src(level=-12), "speed_mix")))
    tense = keys(h.build(h.scene(src(tension=0.9), "speed_tension")))
    h.equal(louder, base, "a change to the mix lanes alone keeps every scene's fingerprint (no frame is drawn again)")
    cue = keys(h.build(h.scene(src(gain=0.9), "speed_cue")))
    h.equal(cue, base, "a change to a sound cue alone keeps every scene's fingerprint (`sound` is marked audio-only)")
    quiet = keys(h.build(h.scene(src(foley="{ density: 0.3 }"), "speed_foley")))
    h.equal(quiet, base, "a change to the foley alone keeps every scene's fingerprint (`foley` is marked audio-only)")
    h.check(all(a != b for a, b in zip(tense, base)), "a change to a scene's tension moves every scene's fingerprint (the curve shapes every frame)")
    fp = p.eval(h.record.FINGERPRINT_JS)
    h.equal(fp["code"], [False, False], "no scene ties to the whole scene file: the tension's caption pop is engine code")

    # 4 · grain: held still with the texture
    a, b = p.at("1:1.0"), p.at("1:1.0") + 1 / 24
    live = float(np.abs(p.luma(a) - p.luma(b)).mean())
    p.eval("Reel.texture.force('static')")
    still = float(np.abs(p.luma(a) - p.luma(b)).mean())
    p.eval("Reel.texture.force(null)")
    h.check(still < live * 0.5, f"with the texture held still the grain holds still: {still:.3f} against {live:.3f} a frame")
