"""
The isometric diorama and the accents on real pixels — tests/isoworld.scene.js, tests/accents.scene.js:

  picture    every scene's settled frame is a picture (not flat, not black) and draws without an error
  alone      a frame is the same bytes rendered twice, after the player has drawn other frames
  grounds    scenes of different moods stand on different platforms: their settled frames differ
  flash      (tests/cuts.scene.js) the light leak never holds a flat white frame for more than two frames
  accents    the spotlight dims the frame outside its light; the mosaic mid-reveal differs from the whole picture
  cost       ms per frame of each isometric scene (the median of 7; printed; at most 40 ms)
"""
import numpy as np

ISO = "tests/isoworld.scene.js"
ACC = "tests/accents.scene.js"
CUTS = "tests/cuts.scene.js"


def lum(a):
    return a[..., :3].astype(float).mean(2)


def mad(a, b):
    return float(np.mean(np.abs(a[..., :3].astype(np.int16) - b[..., :3].astype(np.int16))))


def ends(p):
    st = list(p.starts)
    if st[-1] < p.duration - 1e-6:
        st.append(p.duration)
    return st


def run(h):
    p = h.open(ISO)
    st = ends(p)
    N = len(st) - 1
    frames = []
    for i in range(N):
        T = st[i] + (st[i + 1] - st[i]) * 0.8
        a = p.pixels(T)
        l = lum(a)
        h.check(l.std() > 6 and l.mean() > 8, f"isometric scene {i + 1}: a picture (luma {l.mean():.0f} ± {l.std():.0f})")
        frames.append((T, a))
    for i in (0, 2, N - 1):
        T, a = frames[i]
        h.check(np.array_equal(a, p.pixels(T)), f"isometric scene {i + 1}: the same bytes rendered again")
    h.check(mad(frames[0][1], frames[2][1]) > 8, "a day scene and a night scene stand on different platforms")
    ms = p.eval(
        """() => { const st = Array.from(player.sceneStarts), out = []; if (st[st.length - 1] < player.duration - 1e-6) st.push(player.duration);
          for (let i = 0; i + 1 < st.length; i++) { const ts = []; for (let k = 0; k < 7; k++) { const t = st[i] + (st[i + 1] - st[i]) * (0.35 + 0.08 * k), t0 = performance.now(); window.seek(t); document.getElementById('rl-stage').getContext('2d').getImageData(0, 0, 1, 1); ts.push(performance.now() - t0); }
            ts.sort((a, b) => a - b); out.push(+ts[3].toFixed(1)); } return out; }"""
    )
    print(f"    isometric ms per frame, per scene: {ms}")
    h.check(max(ms) <= 40, f"every isometric scene draws in at most 40 ms a frame (slowest {max(ms)})")
    h.check(not p.errors, f"no error in the page: {p.errors[:2]}")

    q = h.open(ACC)
    s = ends(q)
    spot_on, spot_off = q.pixels(s[3] + (s[4] - s[3]) * 0.6), q.pixels(s[3] + 0.3)
    h.check(lum(spot_on).mean() < lum(spot_off).mean() - 3, f"the spotlight dims the frame ({lum(spot_off).mean():.0f} → {lum(spot_on).mean():.0f})")
    part, whole = q.pixels(q.at("2:1.6")), q.pixels(s[2] - 0.2)
    h.check(mad(part, whole) > 1, f"the mosaic mid-reveal is not the whole picture ({mad(part, whole):.1f})")
    h.check(not q.errors, f"no error in the page: {q.errors[:2]}")

    c = h.open(CUTS)
    i = next(k for k in range(1, len(ends(c)) - 1) if c.eval("i => Reel.internals.transitionFor(i).type", k) == "flash")
    run_, worst = 0, 0
    for k in range(30):
        a = c.pixels(c.starts[i] + k / 30)
        flat = float((a[..., :3].min(2) >= 250).mean())
        run_ = run_ + 1 if flat > 0.6 else 0
        worst = max(worst, run_)
    h.check(worst <= 2, f"the flash is flat white (over 60 % of the pixels) for at most 2 frames on end (got {worst})")
