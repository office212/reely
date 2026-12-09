"""The kinetic fitter keeps every word inside its block's box (modules/kinetic.js): tests/kinetic_fit.scene.js — one
sentence with an emphasised word in the middle of a line, under a title, in each of the six kinetic styles — through
sheet.py's own layout checks at instants across every scene (the emphasised word's jolt, the wave's bob at several
phases, the last word), in every 2D style's fonts at 9:16 and, for the styles that draw them, at 16:9 and 1:1."""
import sheet

STYLES = ["isometric", "flat", "papercut", "swiss", "glass", "halftone", "neon", "noir", "pixel", "thermal", "watercolor",
          "blueprint", "chalkboard", "dotmatrix", "glossy", "origami", "retro", "stainedglass", "woodcut"]
WIDE = STYLES[:11]  # the styles that draw 16:9 and 1:1


def run(h):
    pages = 0
    for style in STYLES:
        for a in ("9:16", "16:9", "1:1") if style in WIDE else ("9:16",):
            p = h.open("tests/kinetic_fit.scene.js", style=style, aspect_override=None if a == "9:16" else a)
            errors, seen = [], 0
            for i in range(len(p.starts) - 1):
                web = p.eval("i => Reel.internals.scene(i).start + Reel.timeOf(i, '@web')", i)
                end = p.starts[i + 1]
                for t in (web + 0.24, web + 0.6, p.starts[i] + 4.1, end - 0.75):
                    L = p.eval(sheet.LAYOUT_JS, t)
                    seen += sum(1 for it in L["items"] if it.get("block") == "kinetic")
                    # the fitter's own findings: a word that leaves its box, the frame or its line (the colour of an accent
                    # on a style's vivid ground is the palette's matter, judged by `reely check` on a video)
                    errors += [f"scene {i + 1} t={t:.2f}: {m}" for key, level, m, _ in sheet.layout_findings(L, t) if level == "error" and key[0] in ("box", "fit", "frame", "safe", "labels")]
            h.check(seen > 60, f"{style} {a}: the QA saw the kinetic words ({seen})")
            h.check(not errors, f"{style} {a}: layout errors:\n    " + "\n    ".join(errors[:6]))
            if style == "isometric":
                p.strip([p.starts[i] + 4.1 for i in range(6)], h.out(f"kinetic_fit-{a.replace(':', 'x')}.png"))
            p.close()
            pages += 1
    h.check(pages == len(STYLES) + 2 * len(WIDE), "every style and aspect was swept")
