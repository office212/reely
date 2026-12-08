#!/usr/bin/env python3
"""
tools/likeness.py (stage 24) on synthetic photos drawn here — never a real person's photo: a face of a known skin tone,
hair colour and style, iris colour and shape ratios, lit unevenly, with sensor noise, through a JPEG; the measurement
must find what was drawn. Then the consent and the refusals: no consent, the wrong statement, a press photo, a photo
whose metadata names someone else; a likeness file edited by hand, one that names a person, one not written by the tool.
"""
import contextlib
import io
import json
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import likeness as LK  # noqa: E402

bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print(f"✗ {what}")


TONES, HAIR, EYES = LK.cast_table("TONES"), LK.cast_table("HAIR"), LK.cast_table("EYES")


def face_photo(tone="light", hair="brown", style="short", eyes="blue", width=2.03, jaw=0.76, nose=0.79, length=1.825,
               size=(600, 800), ipd=78, bg="#d9dee4", shirt="#2d4a6b", seed=1, light=0.08, noise=3.0, jpeg=88):
    """A frontal head-and-shoulders picture, drawn: returns a PIL image. Shape ratios in eye distances as tools/likeness.py reads them."""
    W, H = size
    cx, ey = W / 2, H * 0.41
    U = float(ipd)
    skin = tuple(LK.rgb_of(TONES[tone]))
    hc = tuple(LK.rgb_of(HAIR[hair])) if style != "bald" else None
    shade = tuple(int(v * 0.74) for v in skin)
    im = Image.new("RGB", size, bg)
    g = ImageDraw.Draw(im)
    half_w, half_j = width * U / 2, jaw * width * U / 2
    chin = ey + length * U
    # the shoulders and the shirt, the neck in the jaw's shadow
    g.rounded_rectangle([cx - 3.2 * U, chin + 0.75 * U, cx + 3.2 * U, H + 40], radius=int(1.2 * U), fill=shirt)
    g.rectangle([cx - 0.72 * half_w, chin - 0.4 * U, cx + 0.72 * half_w, chin + 0.95 * U], fill=shade)
    # the hair behind the head: a cap, and down the sides as far as the style goes
    if hc:
        top = ey - (1.92 if style == "buzz" else 2.3) * U
        g.ellipse([cx - half_w - (0.12 if style == "buzz" else 0.45) * U, top, cx + half_w + (0.12 if style == "buzz" else 0.45) * U, ey + 0.4 * U], fill=hc)
        down = {"buzz": -0.6, "short": 0.15, "bob": 1.75, "long": 3.6}[style]
        if style in ("bob", "long"):
            g.rectangle([cx - 1.75 * U, ey - 0.9 * U, cx + 1.75 * U, ey + down * U], fill=hc)
    # the face: a smooth outline through the forehead, the cheekbones (held over the rows the tool reads), the jaw, the chin
    crown = ey - (1.85 if not hc else 1.12) * U  # a bald head shows the skull; hair starts at the hairline
    ctrl = [(crown, 0.45 * half_w if not hc else 0.9 * half_w), (ey - 0.9 * U, 0.93 * half_w), (ey - 0.05 * U, half_w), (ey + 0.65 * U, half_w),
            (ey + 0.88 * U, half_j), (ey + 1.17 * U, half_j), (chin - 0.18 * U, 0.42 * U), (chin, 0.22 * U)]
    ysamp = np.linspace(crown, chin, 160)
    hw = np.interp(ysamp, [c[0] for c in ctrl], [c[1] for c in ctrl])
    if not hc:  # a round skull on top
        k = np.clip((ysamp - crown) / (0.9 * U), 0, 1)
        hw = np.where(ysamp < ey - 0.9 * U, 0.93 * half_w * np.sqrt(1 - (1 - k) ** 2), hw)
    poly = [(cx - w, y) for y, w in zip(ysamp, hw)] + [(cx + w, y) for y, w in zip(ysamp[::-1], hw[::-1])]
    g.polygon(poly, fill=skin)
    # brows, eyes (the white, the iris, the pupil, a highlight), nostrils, the mouth
    brow = hc or (60, 40, 30)
    ic = tuple(LK.rgb_of(EYES[eyes]))
    for s in (-1, 1):
        ex = cx + s * U / 2
        g.rectangle([ex - 0.22 * U, ey - 0.38 * U, ex + 0.22 * U, ey - 0.31 * U], fill=brow)
        g.ellipse([ex - 0.25 * U, ey - 0.12 * U, ex + 0.25 * U, ey + 0.12 * U], fill=(240, 238, 234))
        g.ellipse([ex - 0.115 * U, ey - 0.115 * U, ex + 0.115 * U, ey + 0.115 * U], fill=ic)
        g.ellipse([ex - 0.045 * U, ey - 0.045 * U, ex + 0.045 * U, ey + 0.045 * U], fill=(8, 8, 8))
        g.ellipse([ex + 0.03 * U, ey - 0.07 * U, ex + 0.055 * U, ey - 0.045 * U], fill=(250, 250, 250))
        g.ellipse([cx + s * 0.13 * U - 0.06 * U, ey + nose * U - 0.075 * U, cx + s * 0.13 * U + 0.06 * U, ey + nose * U], fill=(26, 15, 11))
    lips = tuple(int(0.55 * a + 0.45 * b) for a, b in zip(skin, (150, 40, 50)))
    g.ellipse([cx - 0.42 * U, ey + 1.05 * U, cx + 0.42 * U, ey + 1.2 * U], fill=lips)
    if hc and style == "long":  # long hair falls in front of the shoulders
        for s in (-1, 1):
            x0, x1 = sorted((cx + s * 1.05 * U, cx + s * 1.75 * U))
            g.rectangle([x0, chin - 0.2 * U, x1, ey + 3.6 * U], fill=hc)
    # light from the upper left, sensor noise, a JPEG
    a = np.asarray(im, dtype=np.float64)
    yy, xx = np.mgrid[0:H, 0:W]
    a *= (1 + light * (0.5 - xx / W) + light * (0.5 - yy / H))[..., None]
    a += np.random.default_rng(seed).normal(0, noise, a.shape)
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=jpeg)
    buf.seek(0)
    return Image.open(buf)


def quiet(argv):
    """LK.main(argv) with its output kept out of the test's own."""
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        return LK.main(argv)


def measure(**kw):
    m, notes = LK.measure(face_photo(**kw))
    return m, LK.options_of(m), notes


# ── 1 · the colours: tone, hair, eyes as drawn ─────────────────────────────
CASES = [("porcelain", "blonde", "long", "blue"), ("light", "brown", "short", "green"), ("medium", "black", "bob", "brown"),
         ("tan", "auburn", "short", "hazel"), ("brown", "black", "long", "brown"), ("deep", "black", "short", "brown"),
         ("fair", "red", "bob", "grey"), ("olive", "chestnut", "long", "green"), ("dark", "black", "bald", "brown")]
for i, (tone, hair, style, eyes) in enumerate(CASES):
    m, o, notes = measure(tone=tone, hair=hair, style=style, eyes=eyes, seed=i + 3)
    what = f"{tone} / {hair} {style} / {eyes}"
    check(o.get("tone") == tone, f"{what}: the tone reads {o.get('tone')} ({m['skin']})")
    if style == "bald":
        check((o.get("hair") or {}).get("style") == "bald", f"{what}: bald reads {o.get('hair')}")
    else:
        check((o.get("hair") or {}).get("color") == hair, f"{what}: the hair colour reads {(o.get('hair') or {}).get('color')} ({m['hair']})")
        check((o.get("hair") or {}).get("style") == style, f"{what}: the hair style reads {(o.get('hair') or {}).get('style')} (length {m['hairLength']}, top {m['hairTop']})")
    check(o.get("eyes") == eyes, f"{what}: the eyes read {o.get('eyes')} ({m['iris']})")

m, o, _ = measure(style="buzz", hair="black")
check(o["hair"]["style"] == "buzz", f"a thin cap of hair reads buzz: {o['hair']} (top {m['hairTop']})")

# ── 2 · the shape: the ratios as drawn, the shape keys' signs ──────────────
m, o, notes = measure()
r = m["ratios"]
check(abs(r["width"] - 2.03) < 0.1 and abs(r["jaw"] - 0.76) < 0.06 and abs(r["nose"] - 0.79) < 0.08 and abs(r["length"] - 1.825) < 0.1,
      f"the mean face measures as drawn: {r}")
check(all(abs(v) <= 0.5 for v in o["shape"].values()), f"…and gives a shape near 0: {o['shape']}")
m2, o2, _ = measure(width=2.3, jaw=0.86, nose=0.92, length=2.05)
check(all(o2["shape"][k] > 0.5 for k in ("width", "jaw", "nose", "length")), f"a wide face, square jaw, long nose and chin: {o2['shape']} ({m2['ratios']})")
m3, o3, _ = measure(width=1.85, jaw=0.68, nose=0.68, length=1.65)
check(all(o3["shape"][k] < -0.4 for k in ("width", "jaw", "nose", "length")), f"a narrow face, tapered jaw, short nose and chin: {o3['shape']} ({m3['ratios']})")
check(all(-1 <= v <= 1 for v in o2["shape"].values()), "a shape key stays in −1…1")
m4, o4, _ = measure(size=(1200, 1600), ipd=156, seed=9)
check(o4["tone"] == "light" and abs(m4["ratios"]["width"] - 2.03) < 0.12, f"a larger photo of the same face reads the same: {o4} {m4['ratios']}")

# ── 3 · no face, deterministic, no pixels kept ─────────────────────────────
try:
    LK.measure(Image.new("RGB", (400, 600), "#3060a0"))
    check(False, "a picture with no face is refused")
except LK.LikenessError as e:
    check("no face" in str(e), f"no face: {e}")
with tempfile.TemporaryDirectory() as td:
    p = Path(td) / "me.jpg"
    face_photo(seed=5).save(p, "JPEG", quality=92)
    a = LK.likeness(p, LK.CONSENT)
    b = LK.likeness(p, "  i am the person in this photo, or have their permission. ")
    check(json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True), "the same photo gives the same likeness, byte for byte (the statement's case and punctuation do not matter)")
    check(LK.check_doc(a) == [], f"a fresh likeness passes its own check: {LK.check_doc(a)}")
    check(len(json.dumps(a)) < 3000 and "pixels" not in json.dumps(a), "the file is small: derived numbers, no pixels")
    check(set(a["options"]) <= {"tone", "hair", "eyes", "shape"}, f"options: {a['options']}")
    import hashlib
    check(a["photo"]["sha256"] == hashlib.sha256(p.read_bytes()).hexdigest(), "the photo's sha256 is recorded")

    # ── 4 · consent ────────────────────────────────────────────────────────
    for c in (None, "", "yes", "I agree"):
        try:
            LK.likeness(p, c)
            check(False, f"consent {c!r} is refused")
        except LK.LikenessError as e:
            check("--consent" in str(e) and LK.CONSENT in str(e), f"no consent ({c!r}) says what to write: {e}")
    check(quiet([str(p), "--out", str(Path(td) / "x.likeness.json")]) == 2 and not (Path(td) / "x.likeness.json").exists(), "the command without --consent writes nothing (exit 2)")
    out = Path(td) / "me.likeness.json"
    check(quiet([str(p), "--out", str(out), "--consent", LK.CONSENT]) == 0 and out.is_file(), "the command with --consent writes the file")
    check(quiet(["--check", str(out)]) == 0, "--check passes the file it wrote")

    # ── 5 · metadata: press / editorial, someone else named ────────────────
    def with_exif(tags, name):
        img = face_photo(seed=5)
        ex = Image.Exif()
        for k, v in tags.items():
            ex[k] = v
        q = Path(td) / name
        img.save(q, "JPEG", quality=92, exif=ex)
        return q
    press = with_exif({0x010E: "Actor arrives at the premiere — Editorial use only"}, "press.jpg")
    try:
        LK.likeness(press, LK.CONSENT)
        check(False, "an editorial photo is refused")
    except LK.LikenessError as e:
        check("press" in str(e) and "editorial" in str(e).lower(), f"an editorial photo is refused: {e}")
    agency = with_exif({0x8298: "(c) Getty Images"}, "agency.jpg")
    try:
        LK.likeness(agency, LK.CONSENT)
        check(False, "an agency photo is refused")
    except LK.LikenessError as e:
        check("Getty" in str(e), f"an agency photo is refused: {e}")
    mine = with_exif({0x013B: "My Phone", 0x010E: "holiday selfie"}, "mine.jpg")
    check(LK.likeness(mine, LK.CONSENT)["format"] == LK.FORMAT, "a private photo's ordinary metadata is fine")
    img = face_photo(seed=5)
    xmp = ('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
           '<rdf:Description xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"><Iptc4xmpExt:PersonInImage><rdf:Bag>'
           '<rdf:li>Jane Example</rdf:li></rdf:Bag></Iptc4xmpExt:PersonInImage></rdf:Description></rdf:RDF></x:xmpmeta>')
    named = Path(td) / "named.png"
    from PIL import PngImagePlugin
    info = PngImagePlugin.PngInfo()
    info.add_itxt("XML:com.adobe.xmp", xmp)
    img.convert("RGB").save(named, "PNG", pnginfo=info)
    for who, ok in ((None, False), ("Someone Else", False), ("jane  example", True)):
        try:
            LK.likeness(named, LK.CONSENT, who)
            check(ok, f"PersonInImage 'Jane Example' with --name {who!r} is refused")
        except LK.LikenessError as e:
            check(not ok and "Jane Example" in str(e), f"PersonInImage with --name {who!r}: {e}")

    # ── 6 · the file: forged, edited, named, malformed ─────────────────────
    edited = dict(a, options=dict(a["options"], tone="deep" if a["options"]["tone"] != "deep" else "porcelain"))
    check(any("changed after" in x for x in LK.check_doc(edited)), f"an edited file is refused: {LK.check_doc(edited)}")
    forged = {"format": LK.FORMAT, "options": {"tone": "light"}}
    check(LK.check_doc(forged), f"a hand-written file is refused: {LK.check_doc(forged)}")
    named_doc = dict(a, name="A Famous Person")
    named_doc["digest"] = LK.digest_of(named_doc)
    check(any("never names" in x for x in LK.check_doc(named_doc)), f"a file that names someone is refused: {LK.check_doc(named_doc)}")
    nocons = dict(a, consent={"given": False})
    nocons["digest"] = LK.digest_of(nocons)
    check(any("no consent" in x for x in LK.check_doc(nocons)), f"a file without consent is refused: {LK.check_doc(nocons)}")
    check(LK.check_doc({"format": "reely-narration/1"}) and LK.check_doc([1, 2]), "another format or not an object is refused")
    junk = Path(td) / "junk.likeness.json"
    junk.write_text("{not json", encoding="utf-8")
    try:
        LK.load(junk)
        check(False, "a broken file is refused")
    except LK.LikenessError as e:
        check("not JSON" in str(e), f"a broken file: {e}")

# the tool's palette is the cast's (styles/_cast.js)
check(set(TONES) >= {"porcelain", "deep"} and set(EYES) >= {"blue", "brown"} and "blonde" in HAIR, "the cast's TONES / HAIR / EYES are read from styles/_cast.js")
# the fixture's likeness file is one the tool wrote, unchanged
fx = ROOT / "tests" / "likeness.likeness.json"
check(fx.is_file() and LK.check_doc(json.loads(fx.read_text(encoding="utf-8"))) == [], "tests/likeness.likeness.json passes the check")

# the build embeds the derived parameters only, and the scene cache's key follows the likeness (record.py)
import shutil  # noqa: E402
if shutil.which("node"):
    import build as builder  # noqa: E402
    import record  # noqa: E402
    with tempfile.TemporaryDirectory() as td:
        with contextlib.redirect_stdout(io.StringIO()):
            html = builder.build(ROOT / "tests" / "likeness.scene.js", out_dir=td, quiet=True)
        text = Path(html).read_text(encoding="utf-8")
        doc = json.loads(fx.read_text(encoding="utf-8"))
        check("window.__LIKENESS__=" in text and doc["photo"]["sha256"] not in text and '"measured"' not in text and '"skinLab"' not in text,
              "the page carries the likeness's options, not its measurements or the photo's hash")
        check(record.read_meta(html).get("likeness") == doc["digest"], "the page's meta names the likeness by its digest")
        check(f"|likeness={doc['digest']}" in record.page_scripts(html)[0], "the scene cache's shared key holds the likeness's digest")

if bad:
    sys.exit(1)
print(f"likeness: {len(CASES)} faces measured, consent and refusals ok")
