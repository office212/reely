"""Title typography and small labels on real pages. tests/titles.scene.js in every 2D style's fonts: a title of four
words or more never leaves one word alone on a line, the lines are balanced (the widest is not twice the narrowest), an
*emphasis* chip's slot holds the chip with air on both sides (styles that paint one: `titleStyle.emPad`), the layout
QA finds nothing in any scene, no title starts above the safe zone (y 200) in any style — at 9:16 and, for five styles, at 16:9 and 1:1 — and the small labels of the last scene
(a timeline across, a bar chart) hold the floor: 40 px for a label, 34 px for a note. The isometric title is one
extrusion: no third copy of the word offset below it. Full-size frames of flat, papercut, isometric, swiss and glass
are saved for the eye."""
import numpy as np
import sheet

STYLES = ["flat", "papercut", "isometric", "swiss", "glass", "halftone", "neon", "noir", "pixel", "thermal", "watercolor",
          "blueprint", "chalkboard", "dotmatrix", "glossy", "origami", "retro", "stainedglass", "woodcut"]
FIVE = STYLES[:5]
LINES_JS = """i => { const o = Reel.titleOf(i), c = document.createElement('canvas').getContext('2d'), L = Reel.type.layout(c, o.text, o);
  return { size: L.size, space: L.space, pad: (o.emPad || 0) * L.size, lines: L.lines.map(l => ({ w: l.w, words: l.words.map(w => ({ text: w.text, em: w.em, w: w.w, tw: w.tw || w.w })) })) }; }"""


def run(h):
    floor = {}
    for style in STYLES:
        for a in ("9:16", "16:9", "1:1") if style in FIVE else ("9:16",):
            p = h.open("tests/titles.scene.js", style=style, aspect_override=None if a == "9:16" else a)
            bad, errors = [], []
            for i in range(5):
                L = p.eval(LINES_JS, i)
                counts = [len(ln["words"]) for ln in L["lines"]]
                n = sum(counts)
                if n >= 4 and len(counts) > 1 and min(counts) == 1 and max(counts) >= 3:
                    bad.append(f"title {i + 1}: a word alone on a line {[' '.join(w['text'] for w in ln['words']) for ln in L['lines']]}")
                ws = [ln["w"] for ln in L["lines"]]
                if len(ws) == 2 and max(ws) > 2.1 * min(ws) and n >= 4:
                    bad.append(f"title {i + 1}: unbalanced lines {[round(w) for w in ws]}")
                for ln in L["lines"]:
                    for w in ln["words"]:
                        if w["em"] and L["pad"] and (w["w"] - w["tw"]) / 2 < L["pad"] - 0.5:
                            bad.append(f"title {i + 1}: the chip of “{w['text']}” has no room in its slot")
            for i in range(6) if style in FIVE else ():  # the layout QA: the five styles this fixture is the proof of
                t = p.starts[i] + 2.0
                Lq = p.eval(sheet.LAYOUT_JS, t)
                errors += [f"scene {i + 1}: {m}" for _, level, m, _ in sheet.layout_findings(Lq, t) if level == "error"]
                if i == 5 and a == "9:16":  # (the floor is read on the five)
                    for it in Lq["items"]:
                        if it["kind"] == "text" and it.get("block") in ("timeline", "graph"):
                            floor.setdefault(style, []).append((it["size"], it["text"]))
            if a == "9:16":  # a title placed by the style (no y of its own) never starts above the safe zone: a long one moves down
                for i in range(5):
                    tops = [it["y"] for it in p.eval(sheet.LAYOUT_JS, p.starts[i] + 2.0)["items"] if it["kind"] == "title"]
                    if tops and min(tops) < 199.5:
                        bad.append(f"title {i + 1}: its top at y {min(tops):.0f}, above the safe zone (200)")
            h.check(not bad, f"{style} {a}: " + "; ".join(bad[:4]))
            h.check(not errors, f"{style} {a}: layout errors:\n    " + "\n    ".join(errors[:6]))
            if style in FIVE and a == "9:16":
                for i in (0, 3, 4, 5):
                    p.save(p.starts[i] + 2.0, h.out(f"titles-{style}-{i + 1}.png"))
            if style == "isometric" and a == "9:16":
                # one extrusion: under the face there is the side colour and then the ground — the word is not printed a
                # third time below and right of it (the old soft shadow at +0.1, +0.07 of the size, beyond the extrusion)
                t = p.starts[0] + 2.0
                title = [it for it in p.eval(sheet.LAYOUT_JS, t)["items"] if it["kind"] == "title"][0]
                px = p.pixels(t)[..., :3].astype(int)
                x0, y0, x1, y1 = (int(v) for v in (title["x"] - 30, title["y"] - 30, title["x"] + title["w"] + 40, title["y"] + title["h"] + 40))
                tones = np.unique((px[y0:y1, x0:x1] // 24).reshape(-1, 3), axis=0, return_counts=True)
                strong = int((tones[1] > 400).sum())
                h.check(strong <= 9, f"isometric: the title is a face and one solid side on its ground ({strong} strong tones in its band)")
            p.close()
    low = {s: min(v) for s, v in floor.items() if v}
    h.check(all(v[0] >= 34 for v in low.values()), f"the smallest label of the timeline and the chart, per style (the floor: 34 px): {low}")
    labels = {s: min((x for x in v if x[1] in ("week 1", "week 2", "week 3", "today")), default=(99, "")) for s, v in floor.items()}
    h.check(all(v[0] >= 40 for v in labels.values()), f"the timeline's dates hold 40 px: {labels}")
