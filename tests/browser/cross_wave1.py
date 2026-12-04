"""Wave 1 together (tests/cross_wave1.scene.js): a //@loop on video in pixel with //@motion style, a Shepard bed made by
Reel.synth, a music lane and a mute on the beat grid, the pulse key on a block and a track, a handheld camera. `reely
loopqa`'s own measurement (tools/loopqa.py measure()) passes on the picture and the sound; the mute is silence in the
music stem; the bed is heard in its own; a pulsing block is larger on the beat than just before it."""
import numpy as np

SLOW = True


def db(x):
    v = float(np.sqrt(np.mean(np.square(x, dtype=np.float64)))) if len(x) else 0.0
    return 20 * np.log10(v) if v > 0 else -200.0


def run(h):
    from tools import loopqa
    p = h.open("tests/cross_wave1.scene.js")
    r = loopqa.measure(p, {"scene": "tests/cross_wave1.scene.js"}, pairs=32, out=h.out(""))
    h.check(r["ok"], f"loopqa passes on the picture and the sound: {r['errors']}")
    h.check(r["seam"]["ok"] and r["step"]["ok"] and r["audio"]["ok"], f"seam, step and audio: {r['seam']} {r['step']} {r['audio']}")
    h.equal(r["audio"]["source"], "Reel.audio.seam", "the audio verdict is the sound engine's own seam of its folded bounce")
    h.equal(r["warnings"], [], "every layer closes (Reel.loop.audit)")
    sr, music = p.audio({"stem": "music"})
    # the mute: 2:@beat#5 → 2:@beat#6 = 4.0 → 4.5 s
    h.check(db(music[int(4.02 * sr):int(4.48 * sr)]) < -60, f"the music mute is silence (what is left is the reverb of the notes before it): {db(music[int(4.02 * sr):int(4.48 * sr)]):.1f} dBFS")
    h.check(db(music[int(3.4 * sr):int(3.95 * sr)]) > -50, "and the music plays right before it")
    _, bed = p.audio({"stem": "bed"})
    h.check(db(bed) > -40, f"the Shepard bed is heard on its bus ({db(bed):.1f} dBFS)")
    # the figure of scene 1 swells on the beat at 1.0 s: more of the moon just after than just before
    box = next(i for i in p.layout(0.9)["items"] if i.get("kind") == "figure")
    x0, y0, x1, y1 = int(box["x"]) - 40, int(box["y"]) - 40, int(box["x"] + box["w"]) + 40, int(box["y"] + box["h"]) + 40
    before = float(np.abs(p.pixels(0.95)[y0:y1, x0:x1, :3].astype(int) - p.pixels(0.9)[y0:y1, x0:x1, :3].astype(int)).mean())
    onbeat = float(np.abs(p.pixels(1.0)[y0:y1, x0:x1, :3].astype(int) - p.pixels(0.95)[y0:y1, x0:x1, :3].astype(int)).mean())
    h.check(onbeat > before * 2, f"the pulse is a jump on the beat: {onbeat:.2f} against {before:.2f} the frame before")
