"""A producer's first wave-1 video (tests/cross_wave1_sound_motion.scene.js): watercolor with //@motion style, a noise bed,
cues on words, a music lane and a mute on words, a pulsing counter. The music is silent inside its mute, the bed swells
into the last scene, and the short third scene's flow (a slow signature in a short beat) has arrived before its cut."""
import numpy as np

SLOW = True


def db(x):
    v = float(np.sqrt(np.mean(np.square(x, dtype=np.float64)))) if len(x) else 0.0
    return 20 * np.log10(v) if v > 0 else -200.0


def run(h):
    p = h.open("tests/cross_wave1_sound_motion.scene.js")
    m = p.eval("() => { const S = Reel.audio.session; return S.mutes.map(x => [x.t0, x.t1]); }")
    h.equal(len(m), 1, "one mute")
    t0, t1 = m[0]
    sr, music = p.audio({"stem": "music"})
    lvl = db(music[int((t0 + 0.05) * sr):int((t1 - 0.02) * sr)])
    h.check(lvl < -55, f"the music is silent in its mute {t0:.2f}–{t1:.2f} s: {lvl:.1f} dBFS (before it {db(music[int((t0 - 0.6) * sr):int((t0 - 0.1) * sr)]):.1f})")
    _, bed = p.audio({"stem": "bed"})
    s4 = p.starts[3]
    rise = db(bed[int((s4 + 0.5) * sr):int((s4 + 2.5) * sr)]) - db(bed[int(1 * sr):int(3 * sr)])
    h.check(rise > 6, f"the bed swells into the last scene: +{rise:.1f} dB")
    # the short scene 3: its flow is complete a frame before the cut (two labels reported, nothing still entering)
    end3 = p.starts[3] - 1 / 24
    a, b = p.pixels(end3 - 1 / 24), p.pixels(end3)
    still = float(np.abs(a[540:1330, 120:960, :3].astype(int) - b[540:1330, 120:960, :3].astype(int)).mean())
    labels = [i for i in p.layout(end3)["items"] if i.get("kind") == "text" and i.get("block") == "flow"]
    h.check(len(labels) >= 2 and all(i.get("settled", True) for i in labels), f"the flow's labels have arrived before the cut: {[(i.get('text'), i.get('settled')) for i in labels]}")
    h.check(still < 1.5, f"the stage is at rest before the cut ({still:.2f})")
