#!/usr/bin/env python3
"""
framefill.py — `reely framefill`: does the picture fill the frame between the title and the captions?

    reely framefill videos/x.scene.js [more.scene.js …]   build, sample, measure → out/<name>/fill.latest.json (+ a table)
    reely framefill --showreel                            every showreel/*.scene.js

A vertical video has one place for its picture: the band between the title zone's foot and the caption chip's top
(y 500 … 1405 on the 9:16 frame; Reel.ZONES at another aspect), across the safe zone. A composition that leaves its
lower half empty, hugs one side or draws a small hero in a big box reads as unfinished on a phone. Every scene is
sampled at 55 % and 85 % of its length (its entrances done, before the cut out) and its fuller frame is measured:

  span      the share of the band's height that content lies on (figures, labels, the actor: what the layout QA is
            told, clipped to the band; the title, the captions, hud tracks and particles are left out)
  cover     the share of the band's area that content covers (its boxes, on a 10-px raster)
  centre    the content's vertical centre of mass in the band (0 its top, 1 its foot; 0.5 is centred)
  hcentre   the same across (0.5 is centred)
  ink       the share of the band's 24-px cells that carry picture (the rendered pixels: a cell whose luma varies or that
            stands off the band's median) — the style's world counts here, not only the blocks
  low       `ink` in the lower half of the band: a world that ends half way down reads empty there

  fill      the scene's grade 0…1: 0.3 × min(1, span / SPAN) + 0.2 × min(1, cover / COVER) + 0.15 × the vertical balance
            + 0.15 × the horizontal balance + 0.2 × min(1, low / LOW). A balance is 1 within ±BAL_OK of the middle and
            falls to 0 at BAL_ZERO from it.

The video's fill is the mean of its scenes'. `reely judge` grades it as the `fill` measure (not required). Deterministic:
the same build gives the same numbers. Exit codes: 0 measured · 2 cannot run.
"""
import argparse
import base64
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "frame fill: how much of the band between the title and the captions each scene's picture uses, and where its weight sits → out/<name>/fill.latest.json"

CELL = 10  # px of the content raster
INK_CELL = 24  # px of a pixel cell
SCALE = 4  # the pixels are read at 1/SCALE of the frame
INK_STD, INK_OFF = 6.0, 20.0  # a cell carries picture when its luma's spread or its distance from the band's median is over these (0…255)
SPAN, COVER, LOW = 0.8, 0.4, 0.45  # the full credit of each part
BAL_OK, BAL_ZERO = 0.08, 0.35
WEIGHTS = {"span": 0.3, "cover": 0.2, "vbal": 0.15, "hbal": 0.15, "low": 0.2}
FRACTIONS = (0.55, 0.85)
CONTENT = ("figure", "text", "actor")
CHIP = 105  # px of the caption chip above its foot (the band ends at its top)


def band_of(zones):
    """The band from Reel.ZONES → (x0, y0, x1, y1) in frame px."""
    t, c, s = zones["title"], zones["captions"], zones["safe"]
    return (s["x"], t["y"] + t["h"], s["x"] + s["w"], c["y"] + c["h"] - CHIP)


def _clip(cells_x, cells_y, it, band):
    x0, y0, x1, y1 = band
    a, b = max(x0, it["x"]), max(y0, it["y"])
    c, d = min(x1, it["x"] + it["w"]), min(y1, it["y"] + it["h"])
    if c <= a or d <= b:
        return None
    return (int((a - x0) // CELL), int((b - y0) // CELL), int(-(-(c - x0) // CELL)), int(-(-(d - y0) // CELL)))


def balance(v, ok=BAL_OK, zero=BAL_ZERO):
    off = abs(v - 0.5)
    return 1.0 if off <= ok else max(0.0, 1.0 - (off - ok) / (zero - ok))


def content_of(items):
    return [it for it in items if it.get("kind") in CONTENT and it.get("w", 0) > 0 and it.get("h", 0) > 0
            and not it.get("track") and it.get("layer") != "hud" and it.get("block") not in ("particles",)]


def frame_fill(items, band, luma=None, scale=SCALE):
    """
    One frame: its layout items (frame px) and its luma (a 2-D array at 1/scale of the frame, or None) →
    {span, cover, centre, hcentre, ink, low, fill}.
    """
    import numpy as np
    x0, y0, x1, y1 = band
    gw, gh = int(-(-(x1 - x0) // CELL)), int(-(-(y1 - y0) // CELL))
    m = np.zeros((gh, gw), dtype=bool)
    for it in content_of(items):
        r = _clip(gw, gh, it, band)
        if r:
            m[r[1]:r[3], r[0]:r[2]] = True
    rows = m.any(axis=1)
    out = {"span": round(float(rows.mean()), 3), "cover": round(float(m.mean()), 3)}
    if m.any():
        ys, xs = np.nonzero(m)
        out["centre"] = round(float((ys.mean() + 0.5) / gh), 3)
        out["hcentre"] = round(float((xs.mean() + 0.5) / gw), 3)
    else:
        out["centre"] = out["hcentre"] = None
    if luma is not None:
        scale = int(round(scale))
        k = max(1, INK_CELL // scale)
        a = luma[int(y0 // scale):int(y1 // scale), int(x0 // scale):int(x1 // scale)].astype(np.float64)
        h, w = (a.shape[0] // k) * k, (a.shape[1] // k) * k
        cells = a[:h, :w].reshape(h // k, k, w // k, k).transpose(0, 2, 1, 3).reshape(h // k, w // k, k * k)
        med = float(np.median(a))
        carry = (cells.std(axis=2) > INK_STD) | (np.abs(cells.mean(axis=2) - med) > INK_OFF)
        out["ink"] = round(float(carry.mean()), 3)
        out["low"] = round(float(carry[carry.shape[0] // 2:].mean()), 3)
    else:
        out["ink"] = out["low"] = None
    out["fill"] = grade(out)
    return out


def grade(f):
    """The parts of one frame → its fill 0…1 (a part without data — no content, no pixels — earns nothing / is left out)."""
    parts = parts_of(f)
    tot = sum(WEIGHTS[k] for k in parts)
    return round(sum(WEIGHTS[k] * v for k, v in parts.items()) / tot, 3)


ADVICE = {"span": "its content ends short of the band (a larger block: no slot, or a larger `size`)",
          "cover": "a small picture in a big box (the hero larger, or a second block in a slot)",
          "vbal": "its weight sits high or low in the band (the block centred, or a slot)",
          "hbal": "its weight hugs one side (the block centred)",
          "low": "the lower half of the band is empty picture (the style's world ends above the captions)"}


def parts_of(f):
    """One measured frame → its parts' credits 0…1 (as `grade` weighs them)."""
    out = {"span": min(1.0, f["span"] / SPAN), "cover": min(1.0, f["cover"] / COVER),
           "vbal": balance(f["centre"]) if f["centre"] is not None else 0.0,
           "hbal": balance(f["hcentre"]) if f["hcentre"] is not None else 0.0}
    if f.get("low") is not None:
        out["low"] = min(1.0, f["low"] / LOW)
    return out


def weakest(f):
    """The part that costs a frame the most of its fill → one line of advice."""
    ps = parts_of(f)
    k = max(ps, key=lambda k: WEIGHTS[k] * (1 - ps[k]))
    return ADVICE[k]


def summary(scenes):
    """Per-scene measures → the video's means."""
    got = [s for s in scenes if s]
    if not got:
        return {"fill": None}
    mean = lambda k: round(sum(s[k] for s in got if s.get(k) is not None) / max(1, sum(1 for s in got if s.get(k) is not None)), 3)  # noqa: E731
    return {k: mean(k) for k in ("fill", "span", "cover", "centre", "hcentre", "ink", "low")}


SAMPLE_JS = """([ts, k]) => {
  const c = document.getElementById('rl-stage');
  const s = window.__fill || (window.__fill = document.createElement('canvas'));
  s.width = Math.round(player.width / k); s.height = Math.round(player.height / k);
  const x = s.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  return ts.map(t => {
    const L = player.layout(t);
    x.clearRect(0, 0, s.width, s.height); x.drawImage(c, 0, 0, s.width, s.height);
    const d = x.getImageData(0, 0, s.width, s.height).data; let b = '';
    for (let q = 0; q < d.length; q += 0x8000) b += String.fromCharCode.apply(null, d.subarray(q, q + 0x8000));
    return { t, scene: L.scene, cut: L.cut == null ? null : L.cut, w: s.width, h: s.height,
      items: L.items.filter(i => i.w > 0 && i.h > 0).map(i => ({ kind: i.kind, x: i.x, y: i.y, w: i.w, h: i.h, block: i.block || null, track: i.track || null, layer: i.layer || null })), px: btoa(b) };
  });
}"""


def measure(p, fractions=FRACTIONS):
    """On an open Player (tools/_harness.Player) → {"scenes": [per scene: its fuller frame's measures + t], "video": means}."""
    import numpy as np
    starts = list(p.starts)
    if abs(starts[-1] - p.duration) > 1e-6:
        starts.append(p.duration)
    zones = p.eval("() => Reel.ZONES")
    band = band_of(zones)
    times = [(i, round(starts[i] + f * (starts[i + 1] - starts[i]), 3)) for i in range(len(starts) - 1) for f in fractions]
    best = {}
    for r in p.eval(SAMPLE_JS, [[t for _, t in times], SCALE]):
        px = np.frombuffer(base64.b64decode(r["px"]), dtype=np.uint8).reshape(r["h"], r["w"], 4).astype(np.float64)
        luma = 0.2126 * px[..., 0] + 0.7152 * px[..., 1] + 0.0722 * px[..., 2]
        if not content_of(r["items"]):  # nothing marked (a hand-drawn scene, a frame mid-cut): not judged here
            continue
        f = frame_fill(r["items"], band, luma, p.width / r["w"])
        f["t"] = r["t"]
        i = r["scene"]
        if i not in best or f["fill"] > best[i]["fill"]:
            best[i] = f
    scenes = [best.get(i) for i in range(len(starts) - 1)]
    return {"band": list(band), "scenes": scenes, "video": summary(scenes)}


def run_one(scene, chrome=None, say=print, frames=None):
    import build as builder
    import record
    from playwright.sync_api import sync_playwright
    from tools._harness import Player
    html = builder.build(Path(scene), quiet=True)
    with sync_playwright() as pw:
        br = record.launch(pw, chrome)
        try:
            page, errs = record.open_player(br, html, "auto")
            p = Player(page, errs, html)
            rep = measure(p)
            if frames:  # each scene's measured frame, at full size
                Path(frames).mkdir(parents=True, exist_ok=True)
                stem = Path(scene).name.replace(".scene.js", "")
                for i, sc in enumerate(rep["scenes"]):
                    if sc:
                        p.save(sc["t"], Path(frames) / f"{stem}-s{i + 1:02d}.png")
            if p.errors:
                raise RuntimeError(p.errors[0][:300])
        finally:
            br.close()
    rep = {"format": "reely-fill/1", "scene": str(scene), **rep}
    (Path(html).parent / "fill.latest.json").write_text(json.dumps(rep, indent=1), encoding="utf-8")
    return rep


def fmt(v):
    return "  –  " if v is None else f"{v:5.2f}"


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely framefill", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("scenes", nargs="*", help="scene files")
    ap.add_argument("--showreel", action="store_true", help="every showreel/*.scene.js")
    ap.add_argument("--per-scene", action="store_true", help="a line per scene")
    ap.add_argument("--json", help="write every report into this file too")
    ap.add_argument("--frames", help="save each scene's measured frame (full size) into this folder")
    ap.add_argument("--chrome")
    a = ap.parse_args(argv)
    files = [Path(s) for s in a.scenes] + (sorted((ROOT / "showreel").glob("*.scene.js")) if a.showreel else [])
    if not files:
        print("reely framefill: name a scene file (or --showreel)", file=sys.stderr)
        return 2
    import build as builder
    allr, code = [], 0
    print(f"{'video':34s}  fill  span cover centre hcent   ink   low")
    for f in files:
        try:
            rep = run_one(f, a.chrome, frames=a.frames)
        except (builder.BuildError, RuntimeError) as e:
            print(f"{f.name:34s}  cannot measure: {str(e)[:120]}")
            code = 2
            continue
        v = rep["video"]
        print(f"{f.name.replace('.scene.js', ''):34s} " + " ".join(fmt(v[k]) for k in ("fill", "span", "cover", "centre", "hcentre", "ink", "low")))
        if a.per_scene:
            for i, s in enumerate(rep["scenes"]):
                if s:
                    print(f"   scene {i + 1:2d} t={s['t']:6.2f}          " + " ".join(fmt(s[k]) for k in ("fill", "span", "cover", "centre", "hcentre", "ink", "low")))
        allr.append(rep)
    if allr:
        vs = [r["video"]["fill"] for r in allr if r["video"]["fill"] is not None]
        print(f"{'mean':34s} {fmt(sum(vs) / len(vs)) if vs else '  –  '}")
    if a.json:
        Path(a.json).write_text(json.dumps(allr, indent=1), encoding="utf-8")
    return code


if __name__ == "__main__":
    sys.exit(main())
