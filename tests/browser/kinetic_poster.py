"""Kinetic type composed as a poster (modules/kinetic.js): tests/kinetic_poster.scene.js — honey scene 5's sentence,
the one that once left "begin" alone on an empty stage — in each of the six kinetic styles and four visual styles. On
every frame (12 a second) from a scene's first word: how many words are on the page and how much of the stage their
boxes cover (`measure`, also what docs/quality/batch4-kinetic reports before / after). After the first 0.6 s no frame
shows fewer than two words (none a word alone), the page never thins below its floor, the emphasised word reads on its accent bar
(contrast ≥ 4.5 : 1), and the layout QA finds nothing out of its box, frame or safe zones."""
import statistics

import sheet

STYLES = ["watercolor", "flat", "neon", "swiss"]
KINDS = ["slam", "pop", "type", "wave", "stack", "split"]  # the fixture's scenes, in order
FPS = 12
MIN_WORDS = 2  # after the first 0.6 s of a scene's type (before: 0 — a page fade emptied the stage)
MIN_COVER = 0.05  # the share of the stage the words' boxes cover, at the thinnest frame after the first 0.6 s (before: 0)


def measure(p, i, fps=FPS):
    """Words visible and their boxes' share of the stage on every frame of scene i (0-based) from its first word."""
    s0, dur = p.starts[i], p.eval("i => Reel.internals.scene(i).dur", i)
    box = p.eval("i => Reel.internals.scene(i).stage", i)
    first = p.eval("i => Reel.internals.scene(i).words[0].t0", i)
    rows, t = [], first + 0.05
    while t < dur - 0.05:
        seen = {}
        for x in p.layout(s0 + t)["items"]:
            if x.get("kind") == "text" and x.get("block") == "kinetic":
                seen[(x.get("text"), round(x["x"]), round(x["y"]))] = x
        rows.append((t, len(seen), sum(x["w"] * x["h"] for x in seen.values()) / (box["w"] * box["h"])))
        t += 1 / fps
    late = [r for r in rows if r[0] >= first + 0.6] or rows
    return {
        "frames": len(rows),
        "minWords": min(r[1] for r in late),
        "lone": round(sum(1 for r in late if r[1] <= 1) / len(late), 3),
        "minCover": round(min(r[2] for r in late), 3),
        "medCover": round(statistics.median(r[2] for r in rows), 3),
    }


def run(h):
    for style in STYLES:
        p = h.open("tests/kinetic_poster.scene.js", style=None if style == "watercolor" else style)
        errors = []
        for i in range(len(KINDS)):
            m = measure(p, i)
            kind = KINDS[i]
            h.check(m["lone"] == 0, f"{style} {kind}: a word alone on the stage on {m['lone']:.0%} of the frames — {m}")
            h.check(m["minWords"] >= MIN_WORDS, f"{style} {kind}: a frame shows only {m['minWords']} word(s) — {m}")
            h.check(m["minCover"] >= MIN_COVER, f"{style} {kind}: the page thins to {m['minCover']:.3f} of the stage — {m}")
            end = p.starts[i] + p.eval("i => Reel.internals.scene(i).dur", i)
            for t in (p.eval("i => Reel.internals.scene(i).start + Reel.timeOf(i, '@enzymes')", i) + 0.5, p.starts[i] + 3.2, end - 0.3):
                L = p.eval(sheet.LAYOUT_JS, t)
                for it in L["items"]:
                    if it.get("block") == "kinetic" and it.get("text") == "enzymes" and it.get("contrast") is not None:
                        h.check(it["contrast"] >= 4.5, f"{style} {kind} t={t:.2f}: 'enzymes' on its bar at {it['contrast']} : 1")
                errors += [f"{kind} t={t:.2f}: {m}" for key, level, m, _ in sheet.layout_findings(L, t) if level == "error" and key[0] in ("box", "fit", "frame", "safe", "labels", "contrast")]
        h.check(not errors, f"{style}: layout errors:\n    " + "\n    ".join(errors[:6]))
        p.strip([p.starts[i] + 4.6 for i in range(len(KINDS))], h.out(f"kinetic_poster-{style}.png"))
        p.close()
