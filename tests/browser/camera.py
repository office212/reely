"""The camera (modules/camera.js) on real pixels: the HUD stays put, a zoom is a zoom, no edge ever shows, 'continue' is one
curve over a cut, the QA sees what the camera did, and every frame is a pure function of t.

The camera is switched off inside the same page (Reel.camera.core.session with the cameras taken out), so "with" and
"without" differ in nothing else: same build, same fonts, same caches."""
import numpy as np

OFF_JS = """() => { const v = Reel._video, strip = o => Object.assign({}, o, { camera: undefined });
  Reel.camera.core.session(Object.assign(strip(v), { scenes: v.scenes.map(strip) }), { meta: {} }); }"""
ON_JS = "() => Reel.camera.core.session(Reel._video, { meta: {} })"
# The offsets of the smear's copies in one frame: drawImage(full-frame canvas, x, y) at an alpha below 1 onto a full frame.
TAPS_JS = """t => { const at = [], kinds = [window.CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D].filter(Boolean), keep = kinds.map(K => K.prototype.drawImage);
  kinds.forEach((K, n) => { K.prototype.drawImage = function (img, x, y) {
    if (arguments.length === 3 && this.globalAlpha < 1 && img && img.width === this.canvas.width && img.height === this.canvas.height) at.push([x, y]);
    return keep[n].apply(this, arguments); }; });
  try { Reel.state.lastKey = null; player.render(t); player.flush(); } finally { kinds.forEach((K, n) => { K.prototype.drawImage = keep[n]; }); }
  return { at, len: Reel.camera.core.smearAt(t, Reel.sceneAt(t)) }; }"""
# the style's own world painted flat: whatever the camera does to it, it then looks the same (for the HUD comparison)
FLAT_WORLD_JS = """() => { const st = Reel.internals.styleOf(0);
  st.background = ctx => { ctx.fillStyle = '#34507a'; ctx.fillRect(-4000, -4000, 9000, 9000); };
  st.decorate = () => {}; }"""

ZOOM = r"""//@title Camera Zoom Probe
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 4, 3
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: '', block: { type: 'figure', object: 'sun', label: 'a zoom is a zoom', enter: 'none' },
        camera: { keys: [[0, { zoom: 1.5, x: 500, y: 900 }]], bgParallax: 1 } },
      { bg: 'day', title: 'Next' },
    ],
  });
})();
"""

EDGES = r"""//@title Camera Edge Probe
//@bg #00ff00
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 4.5, 3
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: '', block: { type: 'figure', object: 'star', label: 'no edges', enter: 'none' },
        camera: {
          keys: [
            [0, { zoom: 0.5, rot: -12, x: 200, y: 300 }],
            [1.4, { zoom: 2.6, rot: 9, x: 900, y: 1700 }, 'ioCubic'],
            [2.6, { zoom: 0.5, rot: 15, x: 1000, y: 100 }, 'ioCubic'],
            [3.9, { zoom: 4, rot: -20, x: 0, y: 1920 }],
          ],
          shake: [[0.6, 1, 3.5]],
        } },
      { bg: 'night', title: 'Next' },
    ],
  });
})();
"""
EDGE_TIMES = [1.0, 1.4, 1.75, 2.1, 2.6, 3.0, 3.45, 3.9]  # after the intro dissolve, before the cut out of scene 1

FRAMED = r"""//@title Camera Frame Probe
//@bg #10131f
//@ui #ffffff
//@style woodcut
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 4, 3
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'Framed', block: { type: 'figure', object: 'house', label: 'inside', size: 300, enter: 'none' },
        camera: { move: 'drift', amount: 0.15, shake: [[1.9, 0.8, 1.2]] } },
      { bg: 'day', title: 'Next' },
    ],
  });
})();
"""


def page_colour(px, rgb, tol=40):
    """How many pixels are (close to) the page colour — what shows where the world does not reach."""
    d = np.abs(px[..., :3].astype(np.int16) - np.array(rgb, dtype=np.int16)).max(axis=2)
    return int((d < tol).sum())


def box(it, pad=0):
    x0, y0 = max(0, int(np.floor(it["x"])) - pad), max(0, int(np.floor(it["y"])) - pad)
    return x0, y0, int(np.ceil(it["x"] + it["w"])) + pad, int(np.ceil(it["y"] + it["h"])) + pad


def run(h):
    from PIL import Image

    # 1 · the title and the captions are the HUD: the same pixels with and without the camera (the world painted flat)
    p = h.open("tests/camera_keys.scene.js")
    p.eval(FLAT_WORLD_JS)
    t = p.at("1:4.6")  # scene 1 framed on the cloud: zoom ≈ 1.6
    z = p.eval("t => Reel.camera.at(t).zoom", t)
    h.check(z > 1.4, f"the keys fixture is zoomed in at 1:4.6 (zoom {z:.2f})")
    hud = [it for it in p.layout(t)["items"] if it["kind"] in ("title", "caption")]
    h.equal(sorted({it["kind"] for it in hud}), ["caption", "title"], "a title and a caption chip on screen at 1:4.6")
    on = p.pixels(t)
    p.eval(OFF_JS)
    off = p.pixels(t)
    p.eval(ON_JS)
    for it in hud:
        x0, y0, x1, y1 = box(it, 2)
        diff = np.abs(on[y0:y1, x0:x1, :3].astype(np.int16) - off[y0:y1, x0:x1, :3]).max()
        h.check(diff <= 1, f"the {it['kind']} moved with the camera: up to {diff} levels apart in its box {x0},{y0}–{x1},{y1}")
    fig = next((it for it in p.layout(t)["items"] if it["kind"] == "figure"), None)
    if h.check(fig is not None, "the cloud reports its figure"):
        x0, y0, x1, y1 = box(fig)
        h.check(np.abs(on[y0:y1, x0:x1, :3].astype(np.int16) - off[y0:y1, x0:x1, :3]).max() > 40, "…while the cloud itself did move")

    # 2 · a zoom is a zoom: the world at 1.5× about (500, 900) is the uncamera'd frame scaled about that point
    #     (judged on the content — the figure and its label — since the style's grade and texture stay on the lens)
    p = h.open(h.scene(ZOOM, "zoom"))
    t = 2.0
    cam = Image.fromarray(p.pixels(t)[..., :3])
    marks = [it for it in p.layout(t)["items"] if it["kind"] in ("figure", "text")]
    p.eval(OFF_JS)
    flat = Image.fromarray(p.pixels(t)[..., :3])
    s, (lx, ly) = 1.5, (500, 900)
    crop = flat.crop((round(lx - 540 / s), round(ly - 960 / s), round(lx + 540 / s), round(ly + 960 / s)))
    a = np.asarray(cam.resize((270, 480), Image.BOX), dtype=np.float32)
    b = np.asarray(crop.resize((1080, 1920), Image.BICUBIC).resize((270, 480), Image.BOX), dtype=np.float32)
    mask = np.zeros((480, 270), bool)
    for it in marks:
        x0, y0, x1, y1 = box(it)
        mask[y0 // 4:(y1 + 3) // 4, x0 // 4:(x1 + 3) // 4] = True
    err = np.abs(a - b).max(axis=2)[mask]
    h.check(len(marks) >= 2 and mask.sum() > 5000, f"the zoom probe's figure and label are on screen ({len(marks)} marks)")
    h.check(err.mean() < 3 and np.percentile(err, 99) < 40,
            f"zoom 1.5 is not the frame scaled about (500, 900): mean {err.mean():.2f}, 99th percentile {np.percentile(err, 99):.1f} levels")
    Image.fromarray(np.concatenate([a, b], axis=1).astype(np.uint8)).save(h.out("zoom_cam_vs_scaled.png"))

    # 3 · the background never shows an edge — four styles (a light one, a dark one, pixel art, a world-decorated one),
    #     under zooms from 0.5 to 4, rolls of 20°, aims at the corners and a full-strength shake
    path = h.scene(EDGES, "edges")
    for style in ("flat", "noir", "pixel", "chalkboard"):
        p = h.open(path, style)
        frames = [p.pixels(t) for t in EDGE_TIMES]
        z = [p.eval("t => Reel.camera.at(t, 0).zoom", t) for t in EDGE_TIMES]
        h.check(min(z) < 0.7 and max(z) > 3, f"{style}: the probe really swings (zoom {min(z):.2f}…{max(z):.2f})")
        p.eval(OFF_JS)
        base = max(page_colour(p.pixels(t), (0, 255, 0)) for t in EDGE_TIMES)
        if not h.check(base == 0, f"{style}: the page colour shows even without a camera ({base} px) — the probe cannot judge this style"):
            continue
        for t, px in zip(EDGE_TIMES, frames):
            n = page_colour(px, (0, 255, 0))
            ring = np.concatenate([px[:3].reshape(-1, 4), px[-3:].reshape(-1, 4), px[:, :3].reshape(-1, 4), px[:, -3:].reshape(-1, 4)])
            if not h.check(n == 0 and page_colour(ring[None], (0, 255, 0)) == 0, f"{style}: the background's edge shows at t={t}s ({n} px of page colour)"):
                Image.fromarray(px[..., :3]).save(h.out(f"edge_{style}_{t}.png"))

    #   … and a sheet with a border of its own keeps it on the lens: woodcut's paper margin and ruled edge, halftone's
    #   panel rule — the same pixels with and without a drifting, shaking camera, while the picture inside moves
    path = h.scene(FRAMED, "framed")
    for style, m in (("woodcut", 48), ("halftone", 29)):
        p = h.open(path, style)
        t = 2.2
        on = p.pixels(t)[..., :3].astype(np.int16)
        h.check(p.eval("t => Reel.camera.at(t, 0).shake", t) > 0.2, f"{style}: the framed probe shakes at {t}s")
        p.eval(OFF_JS)
        off = p.pixels(t)[..., :3].astype(np.int16)
        bands = {"top": (slice(0, m - 4), slice(None)), "bottom": (slice(1920 - m + 4, 1920), slice(None)),
                 "left": (slice(900, 1800), slice(0, m - 4)), "right": (slice(900, 1800), slice(1080 - m + 4, 1080))}
        for side, (ys, xs) in bands.items():
            d = np.abs(on[ys, xs] - off[ys, xs]).max()
            h.check(d <= 2, f"{style}: the sheet's border moved with the camera on the {side} ({d} levels apart)")
        inner = np.abs(on[m + 40:1920 - m - 40, m + 40:1080 - m - 40] - off[m + 40:1920 - m - 40, m + 40:1080 - m - 40]).max()
        h.check(inner > 40, f"{style}: …while the picture inside the border moved ({inner} levels)")

    # 4 · 'continue': one curve over a hard cut — the camera state on both sides of the cut, and where the fish lands
    p = h.open("tests/camera_moves_c.scene.js")
    cut = p.starts[3]
    h.near(p.eval("() => Reel.internals.transitionFor(3).duration"), 0, 1e-9, "scene 4 is cut into (no transition)")
    eps = 1e-3
    a = p.eval("([t, e]) => [Reel.camera.at(t - e, 2), Reel.camera.at(t + e, 3), Reel.camera.at(t - e - 0.02, 2)]", [cut, eps])
    for k in ("x", "y", "zoom", "rot"):
        v = abs(a[0][k] - a[2][k]) / 0.02
        h.check(abs(a[1][k] - a[0][k]) <= v * 2 * eps * 1.5 + 1e-9,
                f"'continue' jumps in {k} at the cut: {a[0][k]:.4f} → {a[1][k]:.4f} (velocity {v:.3f}/s allows {v * 2 * eps:.5f})")
    h.check(abs(a[0]["x"] - a[2]["x"]) > 1e-3, "…and the camera is really moving at the cut")
    fish = [next(it for it in p.layout(t)["items"] if it["kind"] == "figure") for t in (cut - 1 / 48, cut + 1 / 48)]
    dx = fish[1]["x"] - fish[0]["x"]
    h.check(-6 < dx < 0, f"the fish lands where the moving camera puts it across the cut ({dx:+.2f} px in 1/24 s)")

    # 5 · motion blur: a whip smears, a landed whip is sharp, and blur: false turns it off
    t_whip, t_landed = 0.05, 1.0
    smeared, sharp = p.hash(t_whip), p.hash(t_landed)
    p.eval("() => { const v = Reel._video; Reel.camera.core.session(Object.assign({}, v, { scenes: v.scenes.map((s, i) => i ? s : Object.assign({}, s, { camera: { move: 'whip', blur: false } })) }), { meta: {} }); }")
    h.check(p.hash(t_whip) != smeared, "the whip's first frames are smeared by the shutter")
    h.equal(p.hash(t_landed), sharp, "a landed whip is sharp: blur or not, the same frame")
    p.eval(ON_JS)
    #   … and the smear's copies land on whole device pixels: a copy at a fractional offset is resampled, about six times
    #   the cost on the CPU rasteriser (a 76 px whip smear: ≈ 95 ms of drawImage before, ≈ 25 ms now)
    taps = p.eval(TAPS_JS, t_whip)
    h.check(taps["len"] > 40, f"the whip smears at {t_whip}s ({taps['len']:.1f} px in the shutter)")
    h.check(4 <= len(taps["at"]) <= 22, f"a {taps['len']:.0f} px smear is two passes of at most 12 copies: {len(taps['at'])} copies")
    odd = [xy for xy in taps["at"] if xy[0] != round(xy[0]) or xy[1] != round(xy[1])]
    h.check(not odd, f"every copy of the smear lands on a whole device pixel — these do not: {odd[:4]}")
    xs = sorted({xy[0] for xy in taps["at"]})
    h.check(xs and max(xs) >= taps["len"] * 0.85, f"the copies reach across the whole smear ({max(xs, default=0)} of {taps['len']:.0f} px)")

    # 6 · determinism: a frame is a function of t — whatever was drawn before, in this page or another
    times = [t_whip, p.at("2:0.4"), p.at("3:1.7"), cut + 0.01]
    first = [p.hash(t) for t in times]
    again = [p.hash(t) for t in reversed(times)][::-1]
    h.equal(again, first, "the same frames in reverse seek order")
    q = h.open(p.html)
    h.equal([q.hash(t) for t in times], first, "the same frames in a fresh page")
    k = h.open("tests/camera_keys.scene.js")
    boom = k.eval("() => Reel.SCENE_STARTS[2] + Reel.timeOf(2, '@boom') + 0.12")
    h.check(k.eval("t => Reel.camera.at(t).shake", boom) > 0.3, "the keys fixture shakes on 'boom'")
    hb = k.hash(boom)
    k.hash(1.0)
    h.equal(k.hash(boom), hb, "a shaken frame is the same after seeking away and back")

    # 7 · the layout QA judges the frame through the camera: the swing carries the label into the button column
    s = h.open("tests/camera_safe_bad.scene.js")
    label = lambda t: next(it for it in s.layout(t)["items"] if it["kind"] == "text" and "carries away" in (it.get("text") or ""))  # noqa: E731
    moved, rest = label(2.5), label(0.5)
    h.check(moved["x"] + moved["w"] > 1080, f"mid-swing the QA sees the label where the camera put it (right edge x {moved['x'] + moved['w']:.0f})")
    h.check(rest["x"] + rest["w"] < 960, f"before the swing it is in the middle of the stage (right edge x {rest['x'] + rest['w']:.0f})")
    s.eval(OFF_JS)
    h.near(label(2.5)["x"], rest["x"], 0.5, "without the camera the label stays put")

    # 8 · record.py's scene cache: a camera anywhere makes every scene depend on every camera and cut (a 'continue' two
    #     scenes on stretches the head's move); a video without one keeps the fingerprints it always had
    import record
    plain_js = record.FINGERPRINT_JS.replace(" + more(i));", ");")
    h.check(plain_js != record.FINGERPRINT_JS, "record.py appends the modules' fingerprints")
    smoke = h.open("tests/smoke.scene.js")
    h.equal(smoke.eval(record.FINGERPRINT_JS)["scenes"], smoke.eval(plain_js)["scenes"], "a video without a camera: the same fingerprints as before")
    c = h.open("tests/camera_moves_c.scene.js")
    before = c.eval(record.FINGERPRINT_JS)["scenes"]
    c.eval("() => { Reel._video.scenes[3].camera = undefined; }")
    after = c.eval(record.FINGERPRINT_JS)["scenes"]
    h.check(before[2] != after[2], "dropping scene 4's 'continue' changes scene 3's fingerprint (its drift no longer stretches over the cut)")
