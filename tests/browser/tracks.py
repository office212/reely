"""
Tracks (modules/tracks.js) on real pixels — tests/tracks_across.scene.js: a sun on one path through four scenes, a star
that follows it, a counter block from scene 2 to the end, and a hud label. Every track is measured on the frame against
the same frame with that track left out (Reel.tracks.hide, the test switch), so what is checked is what was painted:

  continuity   at every cut (a wipe, a dissolve, a push that moves the pictures) the sun's centre on the pixels is where
               Reel.tracks.state says, one frame before, on and after the cut, mid-cut and as it ends — and it moves no
               further between two frames than its path does; its size does not jump
  hold         while the push runs, the over tracks stay where the path puts them: they do not ride with either picture
  dissolve     the sun's pixels are the same whichever scene paints them: the old picture at its end and the new one at
               its start, rendered aside, agree inside the sun, and so does the composite
  hud          the label stays put through every cut; the ink a hud track paints with goes from the old scene's to the new
               one's through each cut, without a jump at the cut or anywhere in it
  block        the counter's number counts on through the cuts by the track's own clock
  QA           every track reports to the layout QA, once per frame, named, where it is painted
  determinism  the same t gives the same frame: again, after another frame, after hiding and showing, in a new page
  cache        a track is part of every scene's fingerprint (record.py reuses the scenes whose fingerprint is unchanged)
"""
import base64
import json
import re

import numpy as np

FPS = 30
DT = 1 / FPS
THR = 24  # a pixel belongs to a track when one channel differs by more than this with the track left out
REACH = 220  # the track is looked for this far around where its state says it is (a window, not the whole frame: speed)
REGION_JS = """([t, x, y, w, h]) => { window.seek(t); const d = document.getElementById('rl-stage').getContext('2d').getImageData(x, y, w, h).data;
  let s = ''; for (let k = 0; k < d.length; k += 0x8000) s += String.fromCharCode.apply(null, d.subarray(k, k + 0x8000)); return btoa(s); }"""


def run(h):
    p = h.open("tests/tracks_across.scene.js")
    D = p.duration
    starts = p.starts[:-1]  # (the last entry is the end of the video)
    h.equal((len(starts), p.eval("Reel.SCENES")), (4, 4), "the fixture has four scenes")
    h.equal(p.eval("Reel.tracks.list.map(t => t.id + ':' + t.kind + ':' + t.layer)"), ["trail:object:over", "dot:object:over", "count:block:over", "tag:text:hud", "ink:draw:hud"], "Reel.tracks.list")
    cuts = [(i, starts[i], p.eval("i => { const c = Reel.internals.transitionFor(i); return [c.type, c.duration]; }", i)) for i in (1, 2, 3)]
    h.equal([c[2][0] for c in cuts], ["wipe", "dissolve", "push"], "the three cuts")

    def state(tid, t):
        return p.eval("([id, t]) => Reel.tracks.state(id, t)", [tid, t])

    def region(t, x0, y0, w, h_):
        raw = p.eval(REGION_JS, [t, x0, y0, w, h_])
        return np.frombuffer(base64.b64decode(raw), dtype=np.uint8).reshape(h_, w, 4)[..., :3].astype(np.int16)

    def frames(t, tid, others=()):
        """(the frame with the track, without it) at t, with `others` left out of both → int16 RGB of the window around
        where the track's state puts it, and the window's corner."""
        s = state(tid, t)
        w, h_ = 2 * REACH, 2 * REACH
        x0, y0 = int(min(max(0, s["x"] - REACH), p.width - w)), int(min(max(0, s["y"] - REACH), p.height - h_))
        p.eval("ids => { Reel.tracks.hide(null); for (const x of ids) Reel.tracks.hide(x); }", list(others))
        a = region(t, x0, y0, w, h_)
        p.eval("id => Reel.tracks.hide(id)", tid)
        b = region(t, x0, y0, w, h_)
        p.eval("Reel.tracks.hide(null)")
        return a, b, x0, y0

    def measure(t, tid, others=(), color=None):
        """The track's pixels at t: { x, y (centroid), n (pixels), box, rgb (mean colour), mask }. With `color`, only
        the pixels of that colour count (a shadow under the object shows on some grounds and not on others)."""
        a, b, x0, y0 = frames(t, tid, others)
        m = np.abs(a - b).max(axis=2) > THR
        if color is not None:
            m &= np.abs(a - color).max(axis=2) < 48
        ys, xs = np.nonzero(m)
        if not len(xs):
            return None
        return {"x": float(xs.mean()) + x0, "y": float(ys.mean()) + y0, "n": int(len(xs)), "box": (int(xs.min()) + x0, int(ys.min()) + y0, int(xs.max()) + x0, int(ys.max()) + y0), "rgb": a[m].mean(axis=0), "mask": m, "a": a}

    # ── the sun at every cut: on the pixels where the timeline says, no jump between frames ──
    quiet = measure(p.at("1:1.5"), "dot", ["trail"])
    if not h.check(quiet is not None, "the sun is on the frame mid-scene 1"):
        return
    px = quiet["a"][quiet["mask"]]
    vals, counts = np.unique(px // 8, axis=0, return_counts=True)
    SUN = vals[counts.argmax()] * 8 + 4  # the sun's own colour: the commonest among its pixels
    h.check(SUN[0] > 180 and SUN[2] < 140, f"the sun's colour on the pixels {SUN} should be a yellow")
    quiet = measure(p.at("1:1.5"), "dot", ["trail"], SUN)
    s = state("dot", p.at("1:1.5"))
    h.check(abs(quiet["x"] - s["x"]) < 3 and abs(quiet["y"] - s["y"]) < 3, f"mid-scene 1: the sun's centre on the pixels ({quiet['x']:.1f}, {quiet['y']:.1f}) is where Reel.tracks.state puts it ({s['x']:.1f}, {s['y']:.1f})")
    n0 = quiet["n"]
    report, strips = [], []
    for i, c, (kind, dur) in cuts:
        times = [c - DT, c, c + DT, c + dur / 2, c + dur - DT, c + dur + DT]
        got = []
        for t in times:
            m = measure(t, "dot", ["trail"], SUN)
            s = state("dot", t)
            got.append((t, m, s))
            if kind == "wipe" and abs(t - (c + dur / 2)) < 1e-9:
                report.append(f"{kind:8s} t={t:7.3f}  (the wipe's colour bands sweep over the picture, the sun included: not measured)")
                continue
            if not h.check(m is not None, f"cut {i} → {i + 1} ({kind}) at t={t:.3f}: the sun is not on the frame"):
                continue
            err = float(np.hypot(m["x"] - s["x"], m["y"] - s["y"]))
            report.append(f"{kind:8s} t={t:7.3f}  pixels ({m['x']:6.1f}, {m['y']:6.1f})  state ({s['x']:6.1f}, {s['y']:6.1f})  off {err:4.1f} px  size {m['n'] / n0:4.2f}")
            h.check(err < 3, f"cut into scene {i + 1} ({kind}) at t={t:.3f}: the sun's centre on the pixels ({m['x']:.1f}, {m['y']:.1f}) is {err:.1f} px from its path ({s['x']:.1f}, {s['y']:.1f})")
            h.check(abs(m["n"] / n0 - 1) < 0.15, f"cut into scene {i + 1} ({kind}) at t={t:.3f}: the sun covers {m['n']} px, {m['n'] / n0:.2f}× what it covers mid-scene 1 — it should not change size at a cut")
        # between consecutive frames it moves no further than its path does (+ a pixel of measuring)
        for (t0, m0, s0), (t1, m1, s1) in zip(got, got[1:]):
            if m0 and m1 and t1 - t0 < 2.5 * DT:
                step, path = np.hypot(m1["x"] - m0["x"], m1["y"] - m0["y"]), np.hypot(s1["x"] - s0["x"], s1["y"] - s0["y"])
                h.check(step <= path + 2, f"cut into scene {i + 1} ({kind}): from t={t0:.3f} to t={t1:.3f} the sun moved {step:.1f} px on the pixels, its path only {path:.1f} px — a jump")
                h.check(abs(m1["n"] / m0["n"] - 1) < 0.08, f"cut into scene {i + 1} ({kind}): from t={t0:.3f} to t={t1:.3f} the sun's size on the pixels changes {m1['n'] / m0['n']:.2f} times in one frame — a pop")
        strips.append(p.strip(times, h.out(f"cut{i}_{kind}.png")))
    h.out("continuity.txt").write_text("\n".join(report) + "\n")

    # ── the push moves both pictures; the over tracks hold still, at their path ──
    i, c, (kind, dur) = cuts[2]
    t = c + dur * 0.5
    for tid, others in (("dot", ["trail"]), ("trail", ["dot"])):
        m, s = measure(t, tid, others, SUN), state(tid, t)
        h.check(m is not None and np.hypot(m["x"] - s["x"], m["y"] - s["y"]) < 3, f"mid-push: the {tid} track rides with a picture — on the pixels at {m and (round(m['x'], 1), round(m['y'], 1))}, its path at ({s['x']:.1f}, {s['y']:.1f})")
    # …while the pictures did move (by H·k: a sun drawn in them would have ridden away from its path)
    k = p.eval("([t, c]) => { const tr = Reel.internals.transitionFor(3); return Reel.ease[tr.ease] ? Reel.ease[tr.ease]((t - c) / tr.duration) : null; }", [t, c])
    h.check(k is None or k > 0.2, f"mid-push the pictures have moved (k = {k})")

    # ── mid-dissolve: the same sun in the old picture and in the new one ──
    i, c, (kind, dur) = cuts[1]
    local = dur / 2
    T = c + local
    r = p.eval("""([T, local]) => {
      window.seek(T);
      const st = Array.from(player.sceneStarts), DURS = st.slice(0, -1).map((s, n) => st[n + 1] - s);
      const shot = (i, at, hide) => { Reel.tracks.hide(null); Reel.tracks.hide('trail'); if (hide) Reel.tracks.hide('dot');
        const b = Reel.internals.buffer('tracks-test', true);
        Reel.qa.mute = true; Reel.internals.renderScene(b, i, at); Reel.qa.mute = false;
        const d = b.getImageData(0, 0, b.canvas.width, b.canvas.height).data; let s = '';
        for (let k = 0; k < d.length; k += 0x8000) s += String.fromCharCode.apply(null, d.subarray(k, k + 0x8000));
        return btoa(s); };
      const out = { old: shot(1, DURS[1] + local, false), oldBare: shot(1, DURS[1] + local, true), new: shot(2, local, false), newBare: shot(2, local, true) };
      Reel.tracks.hide(null);
      return out; }""", [T, local])
    W_, H_ = p.width, p.height
    img = {k: np.frombuffer(base64.b64decode(v), dtype=np.uint8).reshape(H_, W_, 4)[..., :3].astype(np.int16) for k, v in r.items()}
    m_old = (np.abs(img["old"] - img["oldBare"]).max(axis=2) > THR) & (np.abs(img["old"] - SUN).max(axis=2) < 48)
    m_new = (np.abs(img["new"] - img["newBare"]).max(axis=2) > THR) & (np.abs(img["new"] - SUN).max(axis=2) < 48)
    h.check(m_old.sum() > 0.9 * n0 and m_new.sum() > 0.9 * n0, f"mid-dissolve: the sun is in both pictures ({m_old.sum()} and {m_new.sum()} px; {n0} mid-scene 1)")
    both = m_old & m_new
    h.check(both.sum() > 0.95 * max(m_old.sum(), m_new.sum()), f"mid-dissolve: the sun covers the same pixels in the old picture and the new one ({both.sum()} shared of {m_old.sum()} / {m_new.sum()})")
    # inside the sun (two pixels in from its edge, where nothing behind it shows through) the pixels are equal
    core = both.copy()
    for dy, dx in ((-2, 0), (2, 0), (0, -2), (0, 2), (-2, -2), (2, 2), (-2, 2), (2, -2)):
        core &= np.roll(np.roll(both, dy, axis=0), dx, axis=1)
    same = (img["old"][core] == img["new"][core]).all(axis=1).mean() if core.any() else 0
    h.check(core.sum() > 0.4 * n0 and same == 1.0, f"mid-dissolve: inside the sun the old picture and the new one differ — {same:.4f} of {core.sum()} pixels equal")
    p.eval("Reel.texture.force('off')")  # the asides have no texture pass: compare the composite without it
    comp = p.pixels(T)[..., :3].astype(np.int16)
    p.eval("Reel.texture.force(null)")
    m = measure(T, "dot", ["trail"], SUN)
    # (the star under the sun is covered there; a dissolve mixes two equal pixels to the same value, give or take rounding)
    gap = np.abs(comp[core] - img["new"][core]).max(axis=1) if core.any() else np.array([255])
    same_c = float((gap <= 2).mean())
    h.check(same_c > 0.99, f"mid-dissolve: the composite shows the sun as either picture paints it — {same_c:.4f} of its inside within 2 of it, the largest gap {int(gap.max())} (a ghost of a second sun would lower this)")
    h.check(m is not None and abs(m["n"] / n0 - 1) < 0.08, f"mid-dissolve: one sun on the frame, its size {m and m['n'] / n0:.2f}× mid-scene 1's (two half-transparent suns would not be one size)")

    # ── the hud label: put, and its colour follows the cuts without a jump ──
    tag0 = measure(p.at("2:1.5"), "tag")
    h.check(tag0 is not None, "the hud label is on the frame mid-scene 2")
    for i, c, (kind, dur) in cuts:
        seq = [(t, measure(t, "tag")) for t in (c - DT, c + DT, c + dur / 2, c + dur + DT)]
        for t, m in seq:
            if h.check(m is not None, f"the hud label is missing at t={t:.3f}"):
                h.check(abs(m["x"] - tag0["x"]) < 2 and abs(m["y"] - tag0["y"]) < 2, f"cut into scene {i + 1} ({kind}) at t={t:.3f}: the hud label moved to ({m['x']:.1f}, {m['y']:.1f}) from ({tag0['x']:.1f}, {tag0['y']:.1f})")

    # ── the hud ink: the owner's, mixed through the cut — the swatch's colour, frame by frame ──
    def swatch(t):  # the mean colour of the swatch's middle
        return np.array(p.eval("""t => { window.seek(t); const d = document.getElementById('rl-stage').getContext('2d').getImageData(150, 1290, 21, 21).data;
          const m = [0, 0, 0]; for (let k = 0; k < d.length; k += 4) { m[0] += d[k]; m[1] += d[k + 1]; m[2] += d[k + 2]; } return m.map(v => v / (d.length / 4)); }""", t))

    inks, changed = [], 0
    for i, c, (kind, dur) in cuts:
        a, b = swatch(c - 4 * DT), swatch(c + dur + 2 * DT)  # the old scene's ink, the new one's
        whole = float(np.abs(b - a).max())
        n = int(round(dur / DT)) + 2
        seq = [swatch(c + (k - 1) * DT) for k in range(n + 1)]  # from one frame before the cut to one after it
        pos = [float(np.dot(v - a, b - a) / max(1e-9, np.dot(b - a, b - a))) for v in seq]
        steps = [abs(y - x) for x, y in zip(pos, pos[1:])]
        inks.append(f"cut into scene {i + 1} ({kind}): {a.round()} -> {b.round()}  " + " ".join(f"{x:.2f}" for x in pos))
        if whole < 1:  # the same ink on both sides of this cut: it stays
            h.check(max(float(np.abs(v - a).max()) for v in seq) < 1, f"cut into scene {i + 1} ({kind}): both scenes have the ink {a.round()}, and the hud ink changes in the cut")
            continue
        changed += 1
        h.check(abs(pos[0]) < 0.02 and abs(pos[1]) < 0.02, f"cut into scene {i + 1} ({kind}): the hud ink should still be the old scene's one frame before the cut and on it ({pos[0]:.2f}, {pos[1]:.2f} of the way)")
        h.check(abs(pos[-1] - 1) < 0.02, f"cut into scene {i + 1} ({kind}): the hud ink should be the new scene's once the cut is over ({pos[-1]:.2f} of the way)")
        h.check(all(y >= x - 0.01 for x, y in zip(pos, pos[1:])) and max(steps) < 0.25, f"cut into scene {i + 1} ({kind}): the hud ink should go from the old ink to the new one smoothly, frame by frame: {' '.join(f'{x:.2f}' for x in pos)}")
    h.check(changed >= 2, f"the fixture should change the ink at two cuts at least (it does at {changed})")
    h.out("hud_ink.txt").write_text("\n".join(inks) + "\n")

    # ── the counter counts on through the cuts by its own clock ──
    def count(t):
        L = p.layout(t)["items"]
        nums = [it for it in L if it.get("track") == "count" and re.fullmatch(r"[0-9.,]+", str(it.get("text") or "").strip())]
        return int(nums[0]["text"].replace(",", "")) if nums else None

    i, c, (kind, dur) = cuts[1]
    seq = [count(t) for t in (c - 2 * DT, c - DT, c, c + DT, c + 2 * DT)]
    h.check(all(v is not None for v in seq), f"the counter's number is reported around the dissolve: {seq}")
    if all(v is not None for v in seq):
        h.check(all(0 <= b - a <= 2 for a, b in zip(seq, seq[1:])), f"the counter counts on through the dissolve without a jump: {seq}")
    t0 = state("count", starts[1] + 0.3)["t"]
    h.near(t0, 0.3, 1e-6, "the counter's clock: 0.3 s into scene 2 is 0.3 s into the track")
    h.equal(count(D - 0.2), 120, "the counter reaches its value by the end")

    # ── the layout QA: every track reports, once, named, where it is ──
    for t in (p.at("1:1.5"), cuts[0][1] + DT, cuts[1][1] + cuts[1][2][1] / 2, cuts[2][1] + cuts[2][2][1] / 2, p.at("4:2.5")):
        L = p.layout(t)["items"]
        for tid, kind in (("dot", "figure"), ("trail", "figure")):
            its = [it for it in L if it.get("track") == tid and it["kind"] == kind]
            if h.check(len(its) == 1, f"t={t:.3f}: the {tid} track reports {len(its)} {kind} marks — expected one (the outgoing picture of a cut is muted)"):
                s = state(tid, t)
                it = its[0]
                h.check(abs(it["x"] + it["w"] / 2 - s["x"]) < 1 and abs(it["y"] + it["h"] / 2 - s["y"]) < 1, f"t={t:.3f}: the {tid} mark {it} is not centred on its path ({s['x']:.1f}, {s['y']:.1f})")
                h.equal(it.get("block"), f"track '{tid}'", f"t={t:.3f}: the {tid} mark is named for the QA's messages")
        tags = [it for it in L if it.get("track") == "tag"]
        h.check(len(tags) == 1 and "path" in (tags[0].get("text") or ""), f"t={t:.3f}: the hud label reports itself once: {tags}")
        if t > starts[1] + 0.5:
            h.check(any(it["kind"] == "block" and it.get("track") == "count" for it in L), f"t={t:.3f}: the counter track reports its block box")

    # ── determinism ──
    probe = [cuts[0][1] + cuts[0][2][1] / 2, cuts[1][1] + cuts[1][2][1] / 2, cuts[2][1] + cuts[2][2][1] / 2, cuts[2][1] - DT, D - DT]
    first = [p.hash(t) for t in probe]
    h.equal([p.hash(t) for t in reversed(probe)][::-1], first, "the same frames again, sought in the other order")
    p.eval("Reel.tracks.hide('dot')")
    p.hash(probe[0])
    p.eval("Reel.tracks.hide(null)")
    h.equal([p.hash(t) for t in probe], first, "the same frames after hiding a track and showing it again")
    q = h.open(p.html)
    h.equal([q.hash(t) for t in probe], first, "the same frames in a new page")
    p.save(cuts[1][1] + cuts[1][2][1] / 2, h.out("mid_dissolve.png"))
    p.save(cuts[2][1] + cuts[2][2][1] / 2, h.out("mid_push.png"))

    # ── record.py reuses a scene whose fingerprint has not changed: a track is in every scene's ──
    fp = p.eval(h.record.FINGERPRINT_JS)
    src = (h.root / "tests/tracks_across.scene.js").read_text(encoding="utf-8")
    moved = src.replace("[880, 1300]],", "[880, 1280]],")
    h.check(moved != src, "the fixture's path ends at [880, 1300]")
    fp2 = h.open(h.scene(moved, "tracks_moved")).eval(h.record.FINGERPRINT_JS)
    h.check(all(a != b for a, b in zip(fp["scenes"], fp2["scenes"])), "moving a track's last point changes the fingerprint of every scene (record.py would reuse stale ones)")
    h.equal(fp["code"], [True] * 4, "a track with a draw() makes every scene depend on the whole scene file")
    plain = h.open("tests/smoke.scene.js").eval(h.record.FINGERPRINT_JS)
    h.check(all(isinstance(json.loads(x), list) for x in plain["scenes"]), "a video without tracks: its fingerprints are what they were (nothing appended)")
