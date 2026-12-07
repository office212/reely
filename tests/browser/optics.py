"""
Stage 3 of PROGRAM.md on tests/optics.scene.js: the head's hair grows unevenly — patchy roots, flyaways standing off
the silhouette, strands a shade apart, a highlight band broken strand by strand — and the four can be turned off (a
helmet); thin flesh (the ears, a nostril's wings, the lips' red) is thinner than the rest of the head and glows when
backlit, `translucent: false` keeps one even back-scatter; a dog's coat is no head of hair (none of it).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent / "tools"))
import realism  # noqa: E402

TAGS = ("cast",)  # a heavy realistic-character check: CI runs it when the cast's files change, and every night


def run(h):
    p = h.open("tests/optics.scene.js", stage3d="full")
    S = list(p.starts)

    # 1 · the groom spec: the head's hair carries the four, a coat, brows and lashes none
    sp = p.eval("""(() => { const H = Reel.real.hair; const k = s => { const x = H.spec(s); return [x.flyaway, x.patchy, x.strandVar, x.shiftVar]; };
        return { long: k('long'), short: k('short'), fur: k('fur-short'), brow: k('brow'), lash: k('lash'), off: k({ style: 'long', flyaway: 0, patchy: 0, strandVar: 0, shiftVar: 0 }) }; })()""")
    h.check(all(v > 0 for v in sp["long"]) and all(v > 0 for v in sp["short"]), f"a head of hair grows unevenly by default: {sp['long']}, {sp['short']}")
    h.check(sp["fur"] == [0, 0, 0, 0] and sp["brow"] == [0, 0, 0, 0] and sp["lash"] == [0, 0, 0, 0], f"a coat, brows and lashes do not: {sp}")
    h.check(sp["off"] == [0, 0, 0, 0], "each can be turned off")

    # 2 · growth: patchy roots thin the guides, flyaways leave their clump (pure, the same groom twice)
    g = p.eval("""(() => { const H = Reel.real.hair, roots = [];
        for (let i = 0; i < 400; i++) { const a = (i * 2.399) % 6.283, b = Math.acos(1 - (i + 0.5) / 400); roots.push({ p: [Math.sin(b) * Math.cos(a) * 0.3, Math.cos(b) * 0.3, Math.sin(b) * Math.sin(a) * 0.3], n: [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)] }); }
        const grow = o => H.grow(null, Object.assign({ style: 'short', roots, seed: 4 }, o));
        const a = grow({}), b = grow({}), off = grow({ flyaway: 0, patchy: 0, strandVar: 0 });
        const spread = r => { let m = 0; for (let s = 0; s < r.count; s++) { const o = (s * (r.seg + 1) + r.seg) * 3, q = s * 3; const d = Math.hypot(r.points[o], r.points[o + 1], r.points[o + 2]); m = Math.max(m, d); } return m; };
        const shades = r => new Set(Array.from(r.colors).map(v => v.toFixed(3))).size;
        return { same: a.points.every((v, i) => v === b.points[i]), guides: [a.guides, off.guides], reach: [spread(a), spread(off)], shades: [shades(a), shades(off)] }; })()""")
    h.check(g["same"], "the groom is a pure function of its spec")
    h.check(g["guides"][0] < g["guides"][1] * 0.97 and g["guides"][0] > g["guides"][1] * 0.6, f"patchy roots thin some guides, not most: {g['guides']}")
    h.check(g["reach"][0] > g["reach"][1] + 0.01, f"flyaways reach further from the head than the clumped strands: {g['reach']}")
    h.check(g["shades"][0] > 20 and g["shades"][1] == 1, f"strands a shade apart: {g['shades']} distinct shades")

    # 3 · the frames: the woman's hair with them stands off her silhouette; the helmet does not
    def grade(scene):
        px = p.pixels(S[scene] + 1.5)
        return realism.grade_frame(px, p.eval("Reel.real.probe()")), px
    ga, pa = grade(0)
    gb, pb = grade(1)
    fa, fb = ga["parts"].get("flyaway") or {}, gb["parts"].get("flyaway") or {}
    h.check((fa.get("value") or 0) > (fb.get("value") or 0) * 1.4, f"flyaways stand off the silhouette: {fa.get('value')} vs the helmet's {fb.get('value')} px per column")

    # 4 · thin flesh: ears, nose wings and lips are thin, the probe says so, and backlit the ear runs redder
    tr = p.eval("""(() => { const C = Reel.real.cast; return { ear: C.thicknessAt(-1.3, -0.3, -1.4, C.earAt(-1.3, -0.3, -1.4)), wing: C.thicknessAt(0.22, -0.68, 0.1, 0), lip: C.thicknessAt(0, -1.12, 0.1, 0), cheek: C.thicknessAt(0.7, -0.4, -0.3, 0), skull: C.thicknessAt(0, 1.2, -1, C.earAt(0, 1.2, -1)), earAt: C.earAt(1.3, -0.3, -1.4), noEar: C.earAt(1.0, -0.3, -1.4) }; })()""")
    h.check(tr["ear"] > 0.8 and tr["wing"] > 0.5 and tr["lip"] > 0.3 and tr["cheek"] < 0.05 and tr["skull"] < 0.05, f"the ears, the nose's wings and the lips are thin, the cheek and the skull thick: {tr}")
    h.check(tr["earAt"] > 0.8 and tr["noEar"] < 0.05, f"the ear is what stands out of the skull's side: {tr['earAt']} vs {tr['noEar']}")
    p.pixels(S[2] + 1.5)
    t2 = p.eval("Reel.real.probe()")["subjects"][0]
    p.pixels(S[3] + 1.5)
    t3 = p.eval("Reel.real.probe()")["subjects"][0]
    h.check(t2.get("translucency") and t2["translucency"]["ears"] > 100 and 0.05 < t2["translucency"]["thin"] < 0.4, f"the probe reports the thin flesh: {t2.get('translucency')}")
    h.check(t3.get("translucency") is None, f"translucent: false has none: {t3.get('translucency')}")

    # 5 · a dog's coat is untouched by the stage
    d = p.eval("Reel.real.hair.spec('fur-long')")
    h.check(d["flyaway"] == 0 and d["patchy"] == 0, "a coat grows as before")
