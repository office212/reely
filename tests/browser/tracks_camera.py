"""
tracks_camera.py — tracks under the real camera (modules/camera.js), not a stand-in.

  depth     a track at depth d sits where the camera's own layer model puts it (Reel.camera.matrix(S, d)) — under a
            zoom, a roll (keyframes), a whip and a handheld sway, through a dissolve and a wipe: its QA mark and its
            pixels. A roll turns every depth alike, so a track at the background's depth stays on one point of the
            background's art while the camera zooms and rolls.
  hud       a hud track does not move while the camera does.
"""
import numpy as np

FIXTURE = """//@title Tracks Under The Camera
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 3, 3
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: 'Roll', camera: [['@start', { zoom: 1, rot: 0 }], ['@end', { zoom: 1.5, rot: 12 }, 'linear']],
        block: { type: 'figure', object: 'house', label: 'house', at: 0 } },
      { bg: 'day', title: 'Whip', camera: { move: 'whip', from: 0, shake: [[1.0, 1, 1]] }, transition: { type: 'dissolve', duration: 0.8 },
        block: { type: 'figure', object: 'tree', label: 'tree', at: 0 } },
      { bg: 'cool', title: 'Hand', camera: 'handheld', transition: { type: 'wipe', duration: 0.8 },
        block: { type: 'figure', object: 'fish', label: 'fish', at: 0 } },
    ],
    tracks: [
      { id: 'bg', object: 'moon', size: 120, layer: 'under', depth: 0.35, keys: { x: 820, y: 640 } },
      { id: 'mid', object: 'star', size: 90, depth: 0.4, colors: { a: 4 }, keys: { x: 300, y: 760 } },
      { id: 'one', object: 'star', size: 90, depth: 1, keys: { x: 540, y: 1150 } },
      { id: 'near', object: 'star', size: 90, depth: 2, keys: { x: 700, y: 900 } },
      { id: 'tag', text: 'hud tag', layer: 'hud', keys: { x: 540, y: 560 } },
    ],
  });
})();
"""
TRACKS = {"bg": (820, 640, 0.35), "mid": (300, 760, 0.4), "one": (540, 1150, 1.0), "near": (700, 900, 2.0)}
WHERE = """([T, i, d, x, y]) => { const S = Reel.internals.scene(i), M = Reel.camera.matrix(S, d);
  return [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]; }"""
ON_ART = """([T, i, x, y]) => { window.seek(T); const S = Reel.internals.scene(i), M = Reel.camera.matrix(S, 0.35), B = Reel.camera.core.background(T, i).matrix,
  qx = M[0] * x + M[2] * y + M[4], qy = M[1] * x + M[3] * y + M[5], det = B[0] * B[3] - B[1] * B[2], ux = qx - B[4], uy = qy - B[5];
  return [(B[3] * ux - B[2] * uy) / det, (B[0] * uy - B[1] * ux) / det]; }"""


def run(h):
    p = h.open(h.scene(FIXTURE, "tracks_camera"))
    for T in (1.5, 2.9, 3.2, 3.4, 4.05, 4.3, 6.4, 7.5):
        items = p.layout(T)["items"]  # draws the frame at T: the scenes' S.T is T now
        i = p.eval("t => Reel.internals.sceneAt(t)", T)
        for tid, (x, y, d) in TRACKS.items():
            its = [it for it in items if it.get("track") == tid and it["kind"] == "figure" and it.get("scene") == i]
            ex, ey = p.eval(WHERE, [T, i, d, x, y])
            if h.check(its, f"t={T}: the depth-{d} track '{tid}' reports its figure"):
                it = its[-1]
                cx, cy = it["x"] + it["w"] / 2, it["y"] + it["h"] / 2
                h.check(abs(cx - ex) < 0.6 and abs(cy - ey) < 0.6, f"t={T}: the depth-{d} track '{tid}' is marked at ({cx:.1f}, {cy:.1f}); the camera puts depth {d} at ({ex:.1f}, {ey:.1f})")
        tag = [it for it in items if it.get("track") == "tag"]
        h.check(tag and abs(tag[0]["x"] + tag[0]["w"] / 2 - 540) < 0.6, f"t={T}: the hud tag stays put under the camera ({tag and tag[0]['x']})")
    # the pixels: the depth-0.4 star (its own colour) is painted where the camera's depth-0.4 layer puts it, mid-roll
    for T in (1.5, 2.9):
        px = p.pixels(T).astype(np.int16)
        p.eval("() => Reel.tracks.hide('mid')")
        off = p.pixels(T).astype(np.int16)
        p.eval("() => Reel.tracks.hide(null)")
        diff = np.abs(px[..., :3] - off[..., :3]).sum(axis=2) > 60
        ys, xs = np.nonzero(diff)
        ex, ey = p.eval(WHERE, [T, 0, 0.4, 300, 760])
        if h.check(len(xs) > 500, f"t={T}: the depth-0.4 star is on the pixels ({len(xs)} px)"):
            h.check(abs(xs.mean() - ex) < 3 and abs(ys.mean() - ey) < 3, f"t={T}: the depth-0.4 star is painted at ({xs.mean():.1f}, {ys.mean():.1f}); the camera puts it at ({ex:.1f}, {ey:.1f})")
    # a roll and a zoom move the background's art and a track at its depth as one: the moon stays on one point of the art
    pts = [p.eval(ON_ART, [T, 0, 820, 640]) for T in (0.2, 1.5, 2.9)]
    h.check(max(abs(a[0] - pts[0][0]) + abs(a[1] - pts[0][1]) for a in pts) < 0.5, f"the depth-0.35 moon stays on one point of the background's art through the roll: {pts}")
    p.strip([1.5, 2.9, 3.4, 6.4], h.out("tracks_camera.png"))
