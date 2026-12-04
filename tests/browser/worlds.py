"""
living styles (modules/worlds.js) on real pixels — tests/worlds.scene.js and tests/worlds_framed.scene.js:

  base        where the worlds leave the video to its own style, the frame is byte for byte the frame of the same
              video without worlds (scene 1 mid-scene): a world costs nothing where it is not
  bloom       mid-bloom (scene 3, k ≈ 0.5) the frame is made of the two worlds: most pixels are the pixel world's frame or
              the watercolor world's frame at that instant (each rendered alone, from a variant of the fixture), both in
              large shares — the same scene painted twice and composited through the mask, not a crossfade and not a cut
  pixelate    mid-cut into scene 2 the frame is neither the frame just before the cut nor the settled pixel frame
  qa          player.layout names the world a frame shows (L.world) — the dominant one mid-change — and none in the base
  palette     a world in its own palette is a second instance of the style: Reel.styles['blueprint@arctic'] wears arctic,
              Reel.styles.blueprint (when loaded) or the base does not
  framed      in the push into blueprint (a framed sheet) both pictures travel; woodcut's paper-tear and scan out differ
              from both of their neighbours
  determinism the same mid-change instant twice, and after visiting other times, is the same frame
  ends        every world mask is the old world's own picture at k = 0 (a //@loop on wrap: frame(D) is frame(0)) — the scan's
              beam and trail warm up and cool down, they were on the first and the last frame of the change
"""
import re

import numpy as np

SCENE = "tests/worlds.scene.js"
FRAMED = "tests/worlds_framed.scene.js"


def variant(h, worlds, name):
    """tests/worlds.scene.js with its `worlds:` list replaced (None: removed) → a scene file path."""
    src = (h.root / SCENE).read_text(encoding="utf-8")
    new, n = re.subn(r"    worlds: \[.*?\n    \],\n", "" if worlds is None else f"    worlds: {worlds},\n", src, flags=re.S)
    assert n == 1, "the fixture's worlds list was not found"
    return h.scene(new, name)


def run(h):
    p = h.open(SCENE)
    # ── base: scene 1 is flat with or without worlds ──
    plain = h.open(variant(h, None, "worlds_none"))
    h.equal(p.hash("1:1.5"), plain.hash("1:1.5"), "base: scene 1 (flat, no world in sight) is the frame of the same video without worlds")
    h.equal(plain.eval("() => !!(Reel.worlds && Reel.worlds.active())"), False, "base: a video without worlds has no world plan")
    # ── bloom: the two worlds, composited ──
    A = h.open(variant(h, "[{ from: '2:0', style: 'pixel' }]", "worlds_pixel"))
    B = h.open(variant(h, "[{ from: '2:0', style: 'pixel' }, { from: '3:0', style: 'watercolor', via: { type: 'bloom', duration: 0.5 } }]", "worlds_water"))
    t = "3:1.8"  # 0.8 s into the 1.6 s bloom
    mid, a, b = (x.pixels(t)[..., :3].astype(int) for x in (p, A, B))
    da, db = np.abs(mid - a).max(2), np.abs(mid - b).max(2)
    near_a, near_b = (da <= 6).mean(), (db <= 6).mean()
    either = ((da <= 6) | (db <= 6)).mean()
    h.check(np.abs(a - b).max(2).mean() > 10, "bloom: the pixel and the watercolor worlds paint scene 3 differently")
    h.check(near_a > 0.12 and near_b > 0.12, f"bloom: mid-change the frame shows both worlds (pixel {near_a:.0%}, watercolor {near_b:.0%} of the pixels)")
    h.check(either > 0.8, f"bloom: mid-change nearly every pixel is one world's or the other's ({either:.0%}): a mask, not a crossfade")
    h.check(da.mean() > 3 and db.mean() > 3, "bloom: mid-change is neither world alone")
    before, after = p.pixels("3:0.9")[..., :3].astype(int), p.pixels("3:2.7")[..., :3].astype(int)
    h.check(np.abs(before - A.pixels("3:0.9")[..., :3].astype(int)).max(2).mean() < 1.5, "bloom: before the change scene 3 is the pixel world's frame")
    h.check(np.abs(after - B.pixels("3:2.7")[..., :3].astype(int)).max(2).mean() < 1.5, "bloom: after the change scene 3 is the watercolor world's frame")
    # ── pixelate: the cut into scene 2 ──
    s2 = p.starts[1]
    pre, cut, settled = (p.pixels(x)[..., :3].astype(int) for x in (s2 - 0.05, s2 + 0.55, s2 + 1.6))
    h.check(np.abs(cut - pre).mean() > 4 and np.abs(cut - settled).mean() > 4, "pixelate: mid-cut is neither the flat frame before it nor the settled pixel frame")
    # ── qa: the world each frame is judged in ──
    h.equal(p.layout("1:1.5").get("world"), None, "qa: a frame in the video's own style names no world")
    h.equal(p.layout("2:2.0").get("world"), "pixel", "qa: scene 2 is judged in the pixel world")
    h.equal(p.layout("3:1.5").get("world"), "pixel", "qa: early in the bloom the pixel world dominates")
    h.equal(p.layout("3:2.4").get("world"), "watercolor", "qa: late in the bloom the watercolor world dominates")
    h.equal(p.eval("() => Reel.worlds.at(player.sceneStarts[2] + 3)"), "watercolor", "Reel.worlds.at names the world at a global time")
    # ── determinism ──
    h0 = p.hash("3:1.8")
    p.hash("1:0.5")
    p.hash("2:0.6")
    h.equal(p.hash("3:1.8"), h0, "determinism: the same mid-bloom instant is the same frame after visiting other times")
    h.equal(p.hash(s2 + 0.55), p.hash(s2 + 0.55), "determinism: the same mid-pixelate instant twice")
    p.strip([s2 - 0.05, s2 + 0.3, s2 + 0.55, s2 + 0.9, "3:1.3", "3:1.8", "3:2.3"], h.out("worlds_vias.png"))
    # ── framed worlds and a palette of its own ──
    f = h.open(FRAMED)
    pal = f.eval("() => ({ inst: !!Reel.styles['blueprint@arctic'], name: (Reel.styles['blueprint@arctic'] || {}).__palette && Reel.styles['blueprint@arctic'].__palette.name, base: Reel.palette && Reel.palette.name, key: Reel.styles['blueprint@arctic'] && Reel.styles['blueprint@arctic'].key })")
    h.check(pal["inst"], "palette: blueprint in arctic is its own instance in the registry")
    h.equal(pal["name"], "arctic", "palette: the instance wears the world's palette")
    h.equal(pal["key"], "blueprint@arctic", "palette: the instance knows its key")
    h.check(pal["base"] != "arctic", "palette: the video's own palette is put back after the instance is made")
    h.equal(f.layout("4:2.0").get("world"), "blueprint@arctic", "framed: scene 4 is judged in blueprint (arctic)")
    f2, f4 = f.starts[1], f.starts[3]
    for name, t0, t1, tm in (("paper-tear", f2 - 0.05, f2 + 1.2, f2 + 0.5), ("scan out", "3:1.1", "3:2.3", "3:1.7"), ("push", f4 - 0.05, f4 + 1.0, f4 + 0.4)):
        x0, x1, xm = (f.pixels(x)[..., :3].astype(int) for x in (t0, t1, tm))
        h.check(np.abs(xm - x0).mean() > 4 and np.abs(xm - x1).mean() > 4, f"framed: mid-{name} differs from the frames on both sides of it")
    f.strip([f2 + 0.3, f2 + 0.6, "3:1.5", "3:1.9", f4 + 0.2, f4 + 0.5], h.out("worlds_framed.png"))

    # ── ends: a change through each world mask starts on the old world's picture (a loop's wrap: frame D is frame 0) ──
    for via in ("scan", "bloom", "pixelate", "paper-tear"):
        src = (h.root / SCENE).read_text(encoding="utf-8").replace("//@durations 3, 3.5, 4.5", "//@durations 3, 3.5, 4.5\n//@loop on\n//@texture static")
        src = re.sub(r"    worlds: \[.*?\n    \],\n", f"    worlds: [{{ from: '2:0', style: 'pixel' }}, {{ from: '3:1.0', style: 'watercolor', via: '{via}' }}],\n", src, flags=re.S)
        L = h.open(h.scene(src, f"worlds_loop_{via.replace('-', '_')}"))
        d = np.abs(L.pixels(L.duration)[..., :3].astype(int) - L.pixels(0)[..., :3].astype(int)).max(2)
        h.check(d.max() == 0, f"ends: a loop whose wrap changes the world through {via}: frame(D) is frame(0) (max difference {d.max()} in {(d > 0).sum()} px)")
