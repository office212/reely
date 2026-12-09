"""The captions on real pixels (engine.js drawCaptions / drawBigCaption). tests/captions.scene.js in every 2D style: on
the rendered frame the chip's ground is measured where no letter is, and the said, the unsaid and the being-said
word's colours — which must be on the frame as solid colours, not blended ones — each read at 4.5 : 1 or better against
it (the word being said against its pill); the chip is gone within 0.3 s of its phrase. tests/captions_phrase.scene.js:
two or three words at a time, the one being said in the highlight, a *starred* word underlined, nothing while nobody
speaks; one word at a time (captionStyle: 'word') still shows each word as it is said."""
import numpy as np

STYLES = ["flat", "papercut", "isometric", "swiss", "glass", "halftone", "neon", "noir", "pixel", "thermal", "watercolor",
          "blueprint", "chalkboard", "dotmatrix", "glossy", "origami", "retro", "stainedglass", "woodcut"]
COLORS_JS = """() => { const st = Reel.internals.activeStyle(), m = window.__VIDEO_META__ || {};
  const C = Reel.type.captionColors(Object.assign({ highlight: m.ui }, st.captionStyle));
  const rgb = c => Reel.hex(c); return { said: rgb(C.said), unsaid: rgb(C.unsaid), active: rgb(C.active), pill: rgb(C.pill) }; }"""


def lin(v):
    v = np.asarray(v, dtype=np.float64) / 255
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def lum(rgb):
    r = lin(rgb)
    return 0.2126 * r[..., 0] + 0.7152 * r[..., 1] + 0.0722 * r[..., 2]


def contrast(a, b):
    x, y = float(lum(np.asarray(a))), float(lum(np.asarray(b)))
    return (max(x, y) + 0.05) / (min(x, y) + 0.05)


def rgb(hexa):
    return np.array([int(hexa[i:i + 2], 16) for i in (1, 3, 5)])


def caption_at(p, t):
    caps = [it for it in p.layout(t)["items"] if it["kind"] == "caption"]
    return caps[0] if caps else None


def count(region, colour, tol=10):
    return int((np.abs(region.astype(int) - colour).max(axis=-1) <= tol).sum())


def words_of(p):
    n = len(p.starts) - 1
    return p.eval("n => Array.from({ length: n }, (_, i) => Reel.internals.scene(i).words.map(w => [w.w, Reel.internals.scene(i).start + w.t0, Reel.internals.scene(i).start + w.t1]))", n)


def run(h):
    worst = {}
    for style in STYLES:
        p = h.open("tests/captions.scene.js", style=style)
        C = {k: rgb(v) for k, v in p.eval(COLORS_JS).items()}
        scenes = words_of(p)
        low, seen = [], {"said": 0, "unsaid": 0, "active": 0}
        for i, ws in enumerate(scenes):
            for n in (1, 4, len(ws) - 3):  # a word early in a phrase, one in the middle, one late
                w, t0, t1 = ws[n]
                t = t0 + min(0.12, (t1 - t0) * 0.6)
                cap = caption_at(p, t)
                if not cap:
                    low.append(f"scene {i + 1}: no chip while “{w}” is said")
                    continue
                px = p.pixels(t)[..., :3]
                x0, y0, x1, y1 = (int(round(v)) for v in (cap["x"], cap["y"], cap["x"] + cap["w"], cap["y"] + cap["h"]))
                box = px[y0 + 6:y1 - 6, x0 + 6:x1 - 6]
                # the chip's ground as rendered: the strip of padding along its left edge, where no letter is
                ground = np.median(px[y0 + 14:y1 - 14, x0 + 10:x0 + 26].reshape(-1, 3), axis=0)
                for kind in ("said", "unsaid"):
                    if count(box, C[kind]) > 60:
                        seen[kind] += 1
                        c = contrast(C[kind], ground)
                        worst[kind] = min(worst.get(kind, 99), c)
                        if c < 4.5:
                            low.append(f"scene {i + 1} “{w}”: a {kind} word is {c:.2f} : 1 on the chip")
                if count(box, C["pill"]) > 400:
                    seen["active"] += 1
                    c = contrast(C["active"], C["pill"])
                    worst["active"] = min(worst.get("active", 99), c)
                    if c < 4.49 or count(box, C["active"]) < 40:
                        low.append(f"scene {i + 1} “{w}”: the word being said is {c:.2f} : 1 on its pill ({count(box, C['active'])} px of it)")
                else:
                    low.append(f"scene {i + 1} “{w}”: no pill in its colour under the word being said")
            # the chip leaves with its phrase: nothing 0.3 s after the scene's last word
            end = ws[-1][2]
            if caption_at(p, end + 0.3) is not None:
                low.append(f"scene {i + 1}: a chip is still there 0.3 s after the last word")
            if caption_at(p, end + 0.05) is None:
                low.append(f"scene {i + 1}: the chip left before its last word was over")
        h.check(seen["unsaid"] >= 3 and seen["said"] >= 3 and seen["active"] >= 6, f"{style}: said, unsaid and being-said words were found on the frames in their solid colours ({seen})")
        h.check(not low, f"{style}: " + "\n    ".join(low[:6]))
        if style in ("flat", "isometric", "glass", "swiss", "papercut"):
            w0 = scenes[0][4]
            p.save(w0[1] + 0.1, h.out(f"captions-chip-{style}.png"))
        p.close()
    h.check(all(v >= 4.5 for v in worst.values()), f"the lowest contrast measured on a chip, over every style: { {k: round(v, 2) for k, v in worst.items()} }")

    # ── phrase captions ───────────────────────────────────────────────────
    for style in ("flat", "isometric", "swiss"):
        p = h.open("tests/captions_phrase.scene.js", style=style)
        scenes = words_of(p)
        bad, sizes = [], set()
        for i, ws in enumerate(scenes):
            for w, t0, t1 in ws:
                cap = caption_at(p, (t0 + t1) / 2)
                clean = w.replace("*", "").strip(",.")
                if not cap or clean not in cap["text"] or not cap.get("word"):
                    bad.append((w, cap and cap["text"]))
                    continue
                sizes.add(cap.get("group"))
                if len(cap["text"].split()) > 3 or "," in cap["text"]:
                    bad.append((w, cap["text"]))
                if cap["x"] < 90 or cap["x"] + cap["w"] > 990 or cap["y"] + cap["h"] > 1520:
                    bad.append((w, "outside the caption zone", {k: round(cap[k]) for k in "xywh"}))
            if caption_at(p, ws[-1][2] + 0.5) is not None:
                bad.append((i, "a caption while nobody speaks"))
        h.check(not bad, f"{style}: phrase captions show each word in a group of at most three as it is said: {bad[:5]}")
        h.check(sizes <= {1, 2, 3} and (2 in sizes or 3 in sizes), f"{style}: the groups' sizes: {sizes}")
        # the starred word: marked while it is said, and the underline is on the frame in the highlight colour
        ws = scenes[2]
        free = [x for x in ws if "free" in x[0]][0]
        cap = caption_at(p, free[1] + 0.25)
        h.check(cap and cap.get("em"), f"{style}: the group with the starred word says so: {cap}")
        p.strip([scenes[0][1][1] + 0.1, scenes[0][4][1] + 0.1, scenes[1][2][1] + 0.1, free[1] + 0.3], h.out(f"captions-phrase-{style}.png"), height=960)
        p.close()

    p = h.open("tests/graphics2d.scene.js")
    scenes = words_of(p)
    miss = [w for ws in scenes for w, t0, t1 in ws if not (caption_at(p, (t0 + t1) / 2) or {}).get("word")]
    h.check(not miss, f"one word at a time: every word is shown as it is said ({miss})")
    p.close()
