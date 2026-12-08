"""
Stage 24 of PROGRAM.md on tests/likeness.scene.js, read through Reel.real.probe() and the pixels: a likeness (measured by
`reely likeness` from a SYNTHETIC face — brown skin, a blonde bob, green eyes, a wide face, a square jaw, a long nose and
chin) dresses the woman who wears it — her tone, her hair's colour and style, her eyes and her face's shape are the
likeness's — while the same woman without it keeps the cast's defaults; written options win over it (a bun keeps the
measured colour, a narrower face keeps the other shape keys); the page carries the derived parameters, never a photo.
"""
import json

TAGS = ("cast",)  # a heavy realistic-character check: CI runs it when the cast's files change, and every night


def run(h):
    from pathlib import Path
    root = Path(__file__).resolve().parents[2]
    doc = json.loads((root / "tests" / "likeness.likeness.json").read_text(encoding="utf-8"))
    p = h.open("tests/likeness.scene.js", stage3d="preview")
    S = list(p.starts)
    C = p.eval("({ tones: Reel.real.cast.TONES, hair: Reel.real.cast.HAIR, eyes: Reel.real.cast.EYES })")

    def probe(scene, at=1.5):
        p.pixels(S[scene] + at)
        return p.eval("Reel.real.probe()")["subjects"][0]

    def face(scene):
        """The probe and the pixels of the face (the box around both eyes, grown to the chin) and of the hair above it."""
        pr = probe(scene)
        px = p.pixels(S[scene] + 1.5)
        eyes = pr["eyes"]
        cx = sum(e["x"] for e in eyes) / len(eyes)
        cy = sum(e["y"] for e in eyes) / len(eyes)
        io = abs(eyes[0]["x"] - eyes[1]["x"]) if len(eyes) == 2 else 6 * eyes[0]["r"]
        skin = px[int(cy + 0.5 * io):int(cy + 1.0 * io), int(cx - 0.6 * io):int(cx + 0.6 * io), :3].astype("float32")
        hair = px[max(0, int(cy - 1.9 * io)):int(cy - 1.4 * io), int(cx - 0.5 * io):int(cx + 0.5 * io), :3].astype("float32")
        return pr, skin, hair, io

    a, skin_a, hair_a, io_a = face(0)
    b, skin_b, hair_b, io_b = face(1)
    c = probe(2)

    # 1 · the likeness dresses the woman who wears it
    la = a["look"]
    o = doc["options"]
    h.check(la and la["tone"] == C["tones"][o["tone"]] and la["eyes"] == C["eyes"][o["eyes"]], f"her tone and eyes are the likeness's ({o['tone']}, {o['eyes']}): {la}")
    h.check(la["hair"] == o["hair"]["style"] and la["hairColor"] == C["hair"][o["hair"]["color"]], f"her hair is the likeness's ({o['hair']}): {la}")
    h.check(la["shape"] == o["shape"] and (a["complexion"] or {}).get("shape") == o["shape"], f"her face takes the likeness's shape {o['shape']}: look {la['shape']}, complexion {(a['complexion'] or {}).get('shape')}")
    h.check(la["likeness"] == doc["digest"], f"the probe names the likeness by its digest: {la['likeness']}")

    # 2 · the same woman without it keeps the cast's defaults
    lb = b["look"]
    h.check(lb and lb["tone"] == C["tones"]["light"] and lb["hair"] == "long" and lb["eyes"] == C["eyes"]["hazel"] and lb["shape"] is None and lb["likeness"] is None,
            f"without the likeness: the woman as the cast has her: {lb}")
    h.check((b["complexion"] or {}).get("shape") is None, f"…and no shape: {(b['complexion'] or {}).get('shape')}")
    lum = lambda x: float((0.299 * x[..., 0] + 0.587 * x[..., 1] + 0.114 * x[..., 2]).mean())  # noqa: E731
    h.check(skin_a.size and skin_b.size and lum(skin_a) < lum(skin_b) - 8, f"…and looks it: the likeness's brown skin is darker than her light skin ({lum(skin_a):.1f} vs {lum(skin_b):.1f})")
    if hair_a.size and hair_b.size:
        h.check(lum(hair_a) > lum(hair_b), f"the blonde hair above her brow is lighter than the chestnut ({lum(hair_a):.1f} vs {lum(hair_b):.1f})")

    # 3 · written options win: a bun keeps the measured colour, a narrower face keeps the other keys
    lc = c["look"]
    want = dict(o["shape"], width=-0.5)
    h.check(lc["hair"] == "bun" and lc["hairColor"] == C["hair"][o["hair"]["color"]], f"a written bun keeps the likeness's hair colour: {lc}")
    h.check(lc["shape"] == want and lc["tone"] == C["tones"][o["tone"]], f"a written width wins, the other shape keys stay: {lc['shape']} (want {want})")

    # 4 · the page carries the derived parameters only — no photo, no name
    L = p.eval("window.__LIKENESS__")
    h.check(L and set(L) == {"file", "digest", "options"} and L["options"] == o, f"window.__LIKENESS__ is the file, the digest and the options: {sorted(L or {})}")
    html = Path(p.html).read_text(encoding="utf-8")
    h.check((doc["photo"]["sha256"] not in html and '"measured"' not in html), "the page holds neither the photo's hash nor the measurements")
