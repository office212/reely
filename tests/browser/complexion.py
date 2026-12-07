"""
Stage 2 of PROGRAM.md on tests/complexion.scene.js, read through Reel.real.probe() and the pixels: every person carries
their own complexion — the nose, the cheeks and the ears flushed, darker under the eyes, a man's beard shadow, a few
moles, a face a little asymmetric — drawn from their seed (two seeds: two people; the same seed: the same person),
`complexion: false` keeps the asset's face, an override is obeyed, and the stylized cast stays stylized (no complexion).
"""

TAGS = ("cast",)  # a heavy realistic-character check: CI runs it when the cast's files change, and every night


def run(h):
    p = h.open("tests/complexion.scene.js", stage3d="preview")
    S = list(p.starts)

    def probe(scene, at=1.5):
        p.pixels(S[scene] + at)
        return p.eval("Reel.real.probe()")

    def face(scene):
        """The probe and the pixels of the face (the box around both eyes, grown to the chin)."""
        pr = probe(scene)
        px = p.pixels(S[scene] + 1.5)
        eyes = pr["subjects"][0]["eyes"]
        cx = sum(e["x"] for e in eyes) / len(eyes)
        cy = sum(e["y"] for e in eyes) / len(eyes)
        io = abs(eyes[0]["x"] - eyes[1]["x"]) if len(eyes) == 2 else 6 * eyes[0]["r"]
        x0, x1, y0, y1 = int(cx - io), int(cx + io), int(cy - 0.4 * io), int(cy + 1.8 * io)
        return pr, px[max(0, y0):y1, max(0, x0):x1, :3].astype("float32")

    a, fa = face(0)
    b, fb = face(1)
    c, fc = face(2)
    ca, cb, cc = (x["subjects"][0]["complexion"] for x in (a, b, c))

    # 1 · a man with seed 1 is one person: blood, under-eyes, a beard shadow, moles 0–3, an asymmetric face
    h.check(ca and ca["on"], f"a Vitruvian man carries a complexion: {ca}")
    h.check(0.2 <= ca["nose"] <= 0.8 and 0.2 <= ca["cheeks"] <= 0.8 and 0.2 <= ca["ears"] <= 0.85, f"his nose, cheeks and ears run red: {ca}")
    h.check(0.2 <= ca["undereye"] <= 0.85 and ca["beard"] > 0.25, f"darker under the eyes, a beard shadow: undereye {ca['undereye']}, beard {ca['beard']}")
    asym = ca["asym"]
    h.check(0.6 <= abs(asym["nose"]) <= 1.6 and 0.4 <= abs(asym["mouth"]) <= 1.2 and 0.5 <= abs(asym["jaw"]) <= 1.6 and abs(asym["ear"]) >= 0.9,
            f"the face is a little asymmetric (mm): {asym}")

    # 2 · seed 2 is another person; seed 1 again is the same one
    h.check(cb and cb["on"] and cb["asym"] != asym and (cb["nose"], cb["cheeks"], cb["undereye"]) != (ca["nose"], ca["cheeks"], ca["undereye"]),
            f"seed 2 is another person: {cb}")
    diff = float(abs(fa.mean(axis=(0, 1)) - fb.mean(axis=(0, 1))).max()) if fa.shape == fb.shape else None
    h.check(diff is None or diff > 0.2, f"…and looks it: the faces' mean colours differ by {diff}")
    again = p.eval("Reel.real.cast.complexionOf(Reel.real.cast.humanSpec('man', {}), {}, 7932)")
    h.check(again == p.eval("Reel.real.cast.complexionOf(Reel.real.cast.humanSpec('man', {}), {}, 7932)"), "the complexion is a pure function of the seed")

    # 3 · complexion: false — the asset's face, and the same man with one is redder at the nose and darker on the jaw
    h.check(cc and cc["on"] is False and cc["asym"] is None, f"complexion: false keeps the asset's face: {cc}")
    if fa.shape == fc.shape:
        H, W = fa.shape[:2]
        red = lambda f: float((f[..., 0] - f[..., 1]).mean())  # noqa: E731
        jaw = lambda f: float(f[int(H * 0.78):, int(W * 0.2):int(W * 0.8)].mean())  # noqa: E731
        h.check(red(fa) > red(fc), f"the complexion adds blood: red − green {red(fc):.2f} → {red(fa):.2f}")
        h.check(jaw(fa) < jaw(fc), f"…and a beard shadow on the jaw: {jaw(fc):.1f} → {jaw(fa):.1f}")

    # 4 · an override: the woman's three moles, a stronger asymmetry; no beard shadow on a woman
    w = probe(3)["subjects"][0]["complexion"]
    h.check(w and w["moles"] == 3 and w["beard"] == 0 and w["scale"] == 2, f"an override is obeyed (3 moles, asymmetry 0.9 → ×2), no beard on a woman: {w}")

    # 5 · the stylized cast stays stylized
    st = probe(4)["subjects"][0]
    h.check(st["stylized"] and not st.get("complexion"), f"the stylized man has no complexion: {st.get('complexion')}")

    # the field: the nose's tip is redder than the forehead, the jaw darker than the cheekbone (a man), nothing off the head
    f = p.eval("""(() => { const C = Reel.real.cast.complexionOf(Reel.real.cast.humanSpec('man', {}), {}, 99);
        const at = (x, y, z) => Reel.real.cast.complexionAt(C, x, y, z, 0).tint;
        return { tip: at(0, -0.6, 0.35), brow: at(0, 0.5, 0.2), jaw: at(0.5, -1.7, -0.1), bone: at(0.9, -0.1, -0.2), back: at(0, 0, -1.6) }; })()""")
    h.check(f["tip"][1] < f["brow"][1] - 0.05 and f["tip"][0] > 0.995, f"the nose's tip runs red (green and blue fall, red keeps): {f['tip']} vs the brow {f['brow']}")
    h.check(sum(f["jaw"]) < sum(f["bone"]), f"a man's jaw is darker than his cheekbone: {f['jaw']} vs {f['bone']}")
    h.check(f["back"] == [1, 1, 1], f"the back of the head is untouched: {f['back']}")
