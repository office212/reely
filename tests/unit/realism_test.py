"""tools/realism.py: every part of the character realism grade on synthetic frames and probes; judge's graded measure; frames.py's sheet."""
import json
import math
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import numpy as np  # noqa: E402

from tools import frames as F  # noqa: E402
from tools import judge as J  # noqa: E402
from tools import realism as R  # noqa: E402

fails = []


def check(ok, msg):
    if not ok:
        fails.append(msg)
        print("✗", msg)


SKIN = (205, 150, 120)  # a light skin in sRGB: CIELab hue ≈ 55°, chroma ≈ 25


def face_frame(ratio=1.0, colour=SKIN, catch=None, bg=(20, 22, 28)):
    """A 1080×1920 frame with a face-coloured ellipse about (540, 900); the right half `ratio` times darker (linear light)."""
    img = np.zeros((1920, 1080, 3), np.uint8)
    img[:] = bg
    yy, xx = np.mgrid[0:1920, 0:1080]
    m = ((xx - 540) / 220.0) ** 2 + ((yy - 940) / 300.0) ** 2 <= 1
    img[m] = colour
    if ratio != 1:
        lin = ((np.array(colour) / 255.0 + 0.055) / 1.055) ** 2.4 / ratio
        dark = np.round(np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055) * 255).astype(np.uint8)
        img[m & (xx > 540)] = dark
    for e in (EYE_L, EYE_R):  # dark eyes (an iris) with an optional catchlight
        em = ((xx - e["x"]) ** 2 + (yy - e["y"]) ** 2) <= (0.5 * e["r"]) ** 2
        img[em] = (40, 30, 25)
        if catch == "rect":
            img[int(e["y"]) - 10:int(e["y"]) - 2, int(e["x"]) + 4:int(e["x"]) + 16] = 250
        elif catch == "rect+white":  # a softbox on the iris beside a white of the eye lit brighter still
            img[int(e["y"]) - 10:int(e["y"]) - 2, int(e["x"]) + 2:int(e["x"]) + 10] = 240
            sclera = (((xx - e["x"] - 22) ** 2 + (yy - e["y"]) ** 2) <= 70) & (((xx - e["x"]) ** 2 + (yy - e["y"]) ** 2) > (0.5 * e["r"]) ** 2)
            img[sclera] = 252
        elif catch == "dot":
            img[int(e["y"]) - 4:int(e["y"]) - 2, int(e["x"]) + 4:int(e["x"]) + 6] = 250
    return img


EYE_L = {"x": 460.0, "y": 820.0, "r": 30.0, "dist": 0.9, "front": True, "toLens": 1.0, "pupil": 0.18, "local": [-5.0, 0.0, 0.0], "dir": [0, 0, 1]}
EYE_R = {"x": 620.0, "y": 820.0, "r": 30.0, "dist": 0.91, "front": True, "toLens": 1.0, "pupil": 0.18, "local": [5.0, 0.0, 0.0], "dir": [0, 0, 1]}


def probe(lens=85, focus=0.9, eyes=None, person=True, obj="woman", box=None):
    return {"lens": lens, "fstop": 4, "focus": focus, "key": {"angle": 50, "elevation": 30, "side": "right"}, "subjects": [
        {"i": 0, "object": obj, "person": person, "box": box, "face": {"blink": 0}, "eyes": eyes if eyes is not None else [dict(EYE_L), dict(EYE_R)]}]}


# ── geometry, sizes, applicability ─────────────────────────────────────────
g = R.grade_frame(face_frame(3.0, catch="rect"), probe())
check(g["size"] == "close", f"an eye 60 px across is a close-up: {g['size']}")
check(set(g["parts"]) >= {"lens", "focus", "key", "modeling", "catchlight", "skin", "eyes", "asymmetry", "pupils", "clean", "exposure", "presence"}, f"a close-up grades every frame part: {sorted(g['parts'])}")
small = probe(eyes=[dict(EYE_L, r=5.0), dict(EYE_R, r=5.0)])
check(R.grade_frame(face_frame(), small)["size"] == "mid", "an eye 10 px across is mid")
check("lens" not in R.grade_frame(face_frame(), small)["parts"], "the lens is judged on a close-up only")
far = R.grade_frame(face_frame(), probe(eyes=[dict(EYE_L, r=1.0), dict(EYE_R, r=1.0)]))
check(far["size"] == "far" and set(far["parts"]) <= {"exposure", "presence", "gamut"}, f"a far figure is graded on exposure, presence and the gamut only: {sorted(far['parts'])}")
check(R.grade_frame(face_frame(), probe(person=False))["grade"] is None, "a frame with no person (a stylized cast member) is not graded")
check(R.overall([{"grade": 80, "size": "close"}, {"grade": 100, "size": "far"}]) == 80, "far frames do not count while nearer ones exist")
check(R.overall([{"grade": 70, "size": "far"}]) == 70 and R.overall([{"grade": None}]) is None, "only far frames: they count; none graded: None")

# ── the parts ──────────────────────────────────────────────────────────────
check(R.p_lens({"lens": 24})["score"] == 0 and R.p_lens({"lens": 85})["score"] == 1 and 0 < R.p_lens({"lens": 40})["score"] < 1, "lens: 24 mm 0, 85 mm 1, 40 mm between")
check(R.p_focus({"focus": 0.9}, [EYE_L, EYE_R])["score"] == 1, "focus on the near eye: 1")
check(R.p_focus({"focus": 1.2}, [EYE_L, EYE_R])["score"] == 0, "focus 33 % behind the near eye: 0")
flat = R.p_modeling(face_frame(1.0), 540, 820, 160)
lit = R.p_modeling(face_frame(3.0), 540, 820, 160)
check(flat["score"] < 0.1 and lit["score"] == 1, f"modeling: a flat face ~0 ({flat['text']}), a 3 : 1 key / fill 1 ({lit['text']})")
check(abs(lit["value"] - 3.0) < 0.3, f"modeling measures the ratio in linear light: {lit['value']}")
r_rect = R.catch_one(face_frame(catch="rect"), EYE_L)
r_dot = R.catch_one(face_frame(catch="dot"), EYE_L)
r_none = R.catch_one(face_frame(), EYE_L)
r_white = R.catch_one(face_frame(catch="rect+white"), EYE_L)
check(r_white[0] >= 0.95 and "shape" in r_white[1], f"a softbox on the iris beside a brighter white of the eye is still found: {r_white}")
k_good, k_flat, k_back = (R.p_key(dict(probe(), key={"angle": a, "elevation": el, "side": "right"})) for a, el in ((50, 30), (4, 2), (160, 20)))
check(k_good["score"] == 1 and k_flat["score"] < 0.4 and k_back["score"] < 0.7, f"the key at three quarters 1, on the lens axis {k_flat['score']}, behind {k_back['score']}")
check(r_rect[0] >= 0.95, f"a softbox-shaped catchlight scores fully: {r_rect}")
check(0.4 <= r_dot[0] <= 0.65, f"a dot catchlight is present but not shaped: {r_dot}")
check(r_none[0] == 0, f"no catchlight: 0 {r_none}")
green = R.p_skin(face_frame(colour=(120, 170, 110)), 540, 820, 160)
check(green["score"] < 0.2, f"a green face is not skin: {green['text']}")
check(R.p_skin(face_frame(), 540, 820, 160)["score"] >= 0.45, "a skin-coloured face keeps its hue marks")
flat = R.p_flush(face_frame(), 540, 820, 160)
check(flat["score"] < 0.1, f"a face of one even colour has no blood: {flat}")
alive = face_frame()
yy, xx = np.mgrid[0:1920, 0:1080]
for (px, py, r) in ((540, 887, 18), (447, 892, 26), (633, 892, 26)):  # the nose's tip and the cheeks' apples, redder
    alive[((xx - px) ** 2 + (yy - py) ** 2) <= r * r] = (212, 138, 112)
for sx in (-1, 1):  # a darker band under each eye
    band = (((xx - 540 - sx * 80) / 28.0) ** 2 + ((yy - 852) / 9.0) ** 2) <= 1
    alive[band] = (186, 132, 106)
red = R.p_flush(alive, 540, 820, 160)
check(red["score"] >= 0.9, f"a flushed nose and cheeks and darker under-eyes score: {red}")
hidden = face_frame()
hidden[700:1000, 380:700] = (24, 24, 26)  # black hair over the whole middle of the face
check(R.p_flush(hidden, 540, 820, 160)["score"] == 0.5, "a face hidden under hair is neither credited nor blamed")

# flyaway: a head of hair that ends in a clean shell scores 0; one with strands standing off its silhouette scores 1
import math  # noqa: E402
import numpy as _np  # noqa: E402
def hair_frame(strands):
    img = _np.full((700, 700, 3), (6, 8, 14), dtype=_np.uint8)
    yy, xx = _np.mgrid[0:700, 0:700]
    img[(xx - 350) ** 2 + (yy - 420) ** 2 <= 230 ** 2] = (120, 70, 40)
    for k in range(strands):
        a = math.pi * (0.1 + 0.8 * k / max(1, strands - 1))
        for s in range(0, 34):
            x, y = int(350 - math.cos(a) * (228 + s)), int(420 - math.sin(a) * (228 + s) + 6 * math.sin(s / 5))
            img[y, x] = (90, 55, 32)
    return img
helmet = R.p_flyaway(hair_frame(0), 350, 470, 100)
check(helmet["score"] == 0, f"a helmet of hair (no stray strand off its edge) scores 0: {helmet}")
fly = R.p_flyaway(hair_frame(120), 350, 470, 100)
check(fly["score"] >= 0.9, f"strands standing off the silhouette score: {fly}")
busy = hair_frame(0)
busy[:] = _np.random.default_rng(3).integers(0, 255, busy.shape, dtype=_np.uint8)
check(R.p_flyaway(busy, 350, 470, 100)["score"] == 0.5, "a busy background is neither credited nor blamed")
check(R.p_eyes({"object": "woman"}, [dict(EYE_L, r=30.4)], 160)["score"] == 1, "an eyeball 0.19 of the eyes' distance is a person's")
check(R.p_eyes({"object": "woman"}, [dict(EYE_L, r=45)], 160)["score"] < 0.3, "an eyeball 0.28 of the distance is enlarged")
check(R.p_eyes({"object": "child"}, [dict(EYE_L, r=35)], 160)["score"] == 1, "a child's eye is relatively larger")
check(R.p_asymmetry([EYE_L, EYE_R])["score"] == 0, "a perfect mirror scores 0")
check(R.p_asymmetry([EYE_L, dict(EYE_R, local=[5.1, 0.2, 0.0])])["score"] == 1, "2–3 % off a mirror scores 1")
check(R.p_pupils([EYE_L, EYE_R])["score"] == 0, "identical pupils score 0")
check(R.p_pupils([EYE_L, dict(EYE_R, pupil=0.19)])["score"] == 1, "pupils 5 % apart score 1")
rng = np.random.default_rng(1)
speck = face_frame()
mask = rng.random(speck.shape[:2]) < 0.03
speck[mask] = 255
check(R.p_clean(speck, 540, 820, 160)["score"] == 0, "a speckled head scores 0")
check(R.p_clean(face_frame(), 540, 820, 160)["score"] == 1, "a clean head scores 1")

# ── behaviour parts on a series ────────────────────────────────────────────
def series(head, blinks=(), dirs=None, n=200, fps=10):
    out = []
    for k in range(n):
        t = k / fps
        dx, dy = head(t)
        b = max([1.0 if abs(t - c) < 0.08 else 0.0 for c in blinks] or [0.0])
        d = dirs(t) if dirs else [0, 0, 1]
        out.append({"t": t, "subjects": [{"object": "man", "person": True, "face": {"blink": b},
                                          "eyes": [dict(EYE_L, x=EYE_L["x"] + dx, y=EYE_L["y"] + dy, dir=d), dict(EYE_R, x=EYE_R["x"] + dx, y=EYE_R["y"] + dy, dir=d)]}]})
    return out


still = R.track(series(lambda t: (0, 0)))
sine = R.track(series(lambda t: (3 * math.sin(2 * math.pi * t / 3.9), 0)))
noise_x = np.cumsum(np.random.default_rng(3).normal(0, 0.6, 200))
noise_y = np.cumsum(np.random.default_rng(4).normal(0, 0.6, 200))
wander = R.track(series(lambda t: (noise_x[int(round(t * 10))], noise_y[int(round(t * 10))])))
check(R.p_life(still)["score"] == 0 and R.p_life(sine)["score"] == 1, "life: a statue 0, a moving head 1")
check(R.p_drift(sine)["score"] < 0.2, f"drift: one sine is a loop the eye catches: {R.p_drift(sine)['text']}")
check(R.p_drift(wander)["score"] >= 0.8, f"drift: a random walk does not repeat: {R.p_drift(wander)['text']}")
regular = R.track(series(lambda t: (0, 0), blinks=[1, 5, 9, 13, 17]))
irregular = R.track(series(lambda t: (0, 0), blinks=[0.8, 3.5, 9.2, 12.0, 17.5]))
stare = R.track(series(lambda t: (0, 0), blinks=[]))
check(R.p_blinks(stare)["score"] == 0, "no blink in 20 s: a stare")
check(0.5 < R.p_blinks(regular)["score"] < 0.8, f"blinks every 4 s exactly: too regular ({R.p_blinks(regular)['text']})")
check(R.p_blinks(irregular)["score"] == 1, f"blinks at irregular intervals: 1 ({R.p_blinks(irregular)['text']})")
locked = R.track(series(lambda t: (0, 0)))
jumpy = R.track(series(lambda t: (0, 0), dirs=lambda t: [0.02 * (int(t) % 2), 0, 1]))
GAPS = [0.0, 0.7, 2.1, 2.5, 4.4, 5.0, 6.8, 7.3, 9.9, 10.4, 11.2, 13.6, 14.1, 16.0, 17.7, 18.2, 19.5]  # irregular fixations
fix = lambda t: sum(1 for g in GAPS if g <= t) % 2  # noqa: E731
irregular_eyes = R.track(series(lambda t: (0, 0), dirs=lambda t: [0.02 * fix(t), 0, 1]))
check(R.p_saccades(locked)["score"] == 0, f"saccades: a locked stare 0 ({R.p_saccades(locked)['text']})")
check(R.p_saccades(jumpy)["score"] <= 0.55, f"saccades on a clock (a jump every second) lose half: {R.p_saccades(jumpy)}")
check(R.p_saccades(irregular_eyes)["score"] == 1, f"saccades at irregular gaps: 1 ({R.p_saccades(irregular_eyes)['text']})")
gs = R.grade_frame(face_frame(3.0, catch="rect"), probe(), None, series(lambda t: (noise_x[int(round(t * 10))], noise_y[int(round(t * 10))]), blinks=[0.8, 3.5, 9.2, 12.0, 17.5], dirs=lambda t: [0.02 * (int(t) % 2), 0, 1]))
check({"life", "drift", "blinks", "saccades"} <= set(gs["parts"]), f"a series adds the behaviour parts: {sorted(gs['parts'])}")

# idle (stage 4): a body that breathes, shifts its weight off a loop and rests its fingers curled and alive scores 1;
# a statue with paddle hands 0
def body_series(breath=0.0, travel=0.0, curl=0.0, life=0.0, loop=False, n=200, fps=10):
    out, rng = [], np.random.default_rng(7)
    walk = np.cumsum(rng.normal(0, 1, n))
    walk = (walk - walk.min()) / max(1e-9, walk.max() - walk.min()) - 0.5
    for k in range(n):
        t = k / fps
        b = breath * math.sin(2 * math.pi * t / 4.0)
        x = travel * (math.sin(2 * math.pi * t / 6.0) * 0.5 if loop else walk[k])
        c = math.radians(curl)
        # wrist, knuckle, middle joint straight down the hand; the last joint turned `curl` toward the palm (+z)
        hand = [[x, 0.95, 0.0], [x, 0.87, 0.0], [x, 0.84, 0.0], [x + life * math.sin(t * 1.7 + k % 3), 0.84 - 0.025 * math.cos(c), 0.025 * math.sin(c)]]
        out.append({"t": t, "subjects": [{"object": "man", "person": True, "eyes": [EYE_L, EYE_R],
                                          "body": {"hips": [x, 1.0, 0.0], "chest": [x, 1.3, 0.0], "shoulders": [[x - 0.2, 1.45 + b, 0], [x + 0.2, 1.45 + b, 0]], "hands": [hand, hand]}}]})
    return out


statue = R.p_idle(R.body_track(body_series()))
alive = R.p_idle(R.body_track(body_series(breath=0.002, travel=0.025, curl=40, life=0.001)))
loop = R.p_idle(R.body_track(body_series(breath=0.002, travel=0.025, curl=40, life=0.001, loop=True)))
check(statue["score"] < 0.05, f"idle: a statue with paddle hands is 0 ({statue['text']})")
check(alive["score"] >= 0.99, f"idle: a body that breathes, moves its weight and curls its fingers is 1 ({alive['text']})")
check(alive["score"] - loop["score"] > 0.1, f"idle: a stance on one sine loses ({loop['text']})")
check(R.p_idle(R.body_track(series(lambda t: (0, 0)))) is None, "idle: no body in the probe, no part")

# micro (stage 5): a face whose smile, brows and squint drift scores 1; a mask 0; one sine on a loop loses
def face_series(fn, n=200, fps=10):
    out = []
    for k in range(n):
        t = k / fps
        sm, br, sq = fn(t)
        out.append({"t": t, "subjects": [{"object": "man", "person": True, "face": {"blink": 0, "smile": sm, "jaw": 0, "brow": br, "squint": sq},
                                          "eyes": [EYE_L, EYE_R]}]})
    return R.track(out)


mask = R.p_micro(face_series(lambda t: (0.0, 0.0, 0.0)))
walk = np.cumsum(np.random.default_rng(9).normal(0, 1, 200))
walk = (walk - walk.min()) / (walk.max() - walk.min())
alive_face = R.p_micro(face_series(lambda t: (0.06 * walk[int(round(t * 10))], 0.05 * walk[::-1][int(round(t * 10))], 0.02)))
looped = R.p_micro(face_series(lambda t: (0.05 + 0.05 * math.sin(t * 2 * math.pi / 3), 0.0, 0.0)))
check(mask["score"] == 0, f"micro: a mask is 0 ({mask['text']})")
check(alive_face["score"] >= 0.99, f"micro: a drifting face is 1 ({alive_face['text']})")
check(looped["score"] < 0.6, f"micro: one sine on a loop loses ({looped['text']})")
check(R.p_micro(R.track(series(lambda t: (0, 0)))) is None, "micro: a probe without the brows (an older one) gives no part")

# ── the judge's graded measure ─────────────────────────────────────────────
bar = J.load_bar()
cfg = bar["measures"]["realism"]
check(cfg["required"] is True and cfg["grade"] >= 90 and cfg["weight"] > 0, f"judge.bar.json has the realism measure: {cfg}")
m = J.m_realism({"grade": 82.0, "frames": [{"grade": 82.0, "t": 1.0, "text": "woman (close): 82/100", "parts": {"pupils": {"score": 0}}}]}, cfg)
check(m["pass"] is False and m["credit"] == 0.82 and "pupils" in m["text"], f"a grade under the bar fails, earns 82 % of its weight and names its weakest part: {m['text']}")
check(J.m_realism(None, cfg)["pass"] is None and J.m_realism({"grade": None, "frames": []}, cfg)["pass"] is None, "no realistic people: the measure does not apply")
hook = J.result("hook", bar["measures"]["hook"], 1, 1, True, "")
score, ok, failed = J.verdict([hook, m], bar)
w1, w2 = bar["measures"]["hook"]["weight"], cfg["weight"]
check(abs(score - round(100 * (w1 + 0.82 * w2) / (w1 + w2), 1)) < 0.05 and failed == ["realism"], f"a graded measure earns its credit in the score: {score}, {failed}")

# ── frames.py: the sheet, the table, publish ───────────────────────────────
with tempfile.TemporaryDirectory() as tmp:
    from PIL import Image
    tmp = Path(tmp)
    rows = {}
    for name, _, _, _ in F.FRAMES:
        p = tmp / f"{name}.png"
        Image.fromarray(face_frame(3.0)).save(p)
        rows[name] = {"png": str(p), "grade": 80.0, "size": "close", "parts": {"lens": {"score": 1.0, "text": "85 mm"}}}
    before = {k: dict(v, grade=None, parts={}) for k, v in rows.items()}
    for k in rows:
        rows[k]["same"] = F.digest(rows[k]["png"]) == F.digest(before[k]["png"])
    sheet = F.compare_sheet(before, rows, tmp / "compare.png", ("before (main)", "after"))
    check(sheet.is_file() and Image.open(sheet).size[0] > 1000, "compare.png is drawn")
    tab = F.parts_table(before, rows)
    check("| **closeup** | **grade** | — | 80 |" in tab and "85 mm" in tab, f"the parts table shows before → after: {tab[:200]}")
    out = F.publish(before, rows, tmp / "proof", "main", sheet)
    names = sorted(x.name for x in out.iterdir())
    check({"before-closeup.png", "after-wide.png", "compare.png", "frames.md"} <= set(names), f"publish writes the PR's proof: {names}")
    check(Image.open(out / "after-closeup.png").size == (540, 960), "the published frames are half size")
    md = (out / "frames.md").read_text(encoding="utf-8")
    check("pixel-identical" in md and "![before closeup](before-closeup.png)" in md, "frames.md shows the frames and says they are identical")
    check(json.dumps(F.FRAMES) and [f[0] for f in F.FRAMES] == ["closeup", "medium", "wide"], "the three standard frames")

# periodicity: a loop comes back twice — smooth random noise that returns once in a 20 s window is not a loop
import numpy as _np
_rng = _np.random.default_rng(7)
_hits = 0
for _k in range(200):
    _x = _np.convolve(_rng.standard_normal(400), _np.exp(-0.5 * (_np.arange(-60, 61) / 10.0) ** 2), "same")[100:301]
    _hits += (R.periodicity(_x, 0.1) or 0) >= 0.6
check(_hits <= 4, f"periodicity: smooth noise reads as a loop {_hits} times in 200 (one return is not a loop)")
_t = _np.arange(201) * 0.1
check(all(R.periodicity(_np.sin(2 * _np.pi * _t / P), 0.1) > 0.8 for P in (1.5, 3, 6)), "periodicity: a sine of 1.5 / 3 / 6 s is a loop")

# cloth (stage 6): clothes that fold at the joints, wear their sleeves and swing score 1; painted-on clothes lose
def cloth_series(creased=400, sleeves=2, want=2, skirt=True, sway=0.0012, n=200, fps=10):
    out = []
    for k in range(n):
        t = k / fps
        c = {"garments": [{"name": "sleeve.L", "creased": creased}], "sleeves": sleeves, "want": want,
             "crease": [0.35, 0.35, 0.2, 0.2, 0.55, 0.55] if creased else [0, 0, 0, 0, 0, 0],
             "skirt": {"x": sway * math.sin(t * 1.7) * math.sin(t * 0.31), "flare": 0.0, "twist": 0.0} if skirt else None}
        out.append({"t": t, "subjects": [{"object": "woman", "person": True, "cloth": c, "eyes": [EYE_L, EYE_R]}]})
    return R.cloth_track(out)


worn = R.p_cloth(cloth_series())
painted = R.p_cloth(cloth_series(creased=0, sleeves=0, sway=0.0))
check(worn["score"] == 1, f"cloth: folds, sleeves and a swinging hem score 1 ({worn['text']})")
check(painted["score"] < 0.1, f"cloth: painted-on clothes score 0 ({painted['text']})")
check(R.p_cloth(cloth_series(skirt=False, want=0))["score"] == 1, "cloth: a man in short sleeves whose clothes fold scores 1")
check(R.p_cloth([]) is None, "cloth: no series, no part")
dress = R.cloth_track([{"t": k / 10, "subjects": [{"object": "woman", "person": True, "eyes": [EYE_L, EYE_R], "cloth": {"garments": [], "sleeves": 0, "want": 0, "crease": None,
          "skirt": {"x": 0.0012 * math.sin(k / 10 * 1.7), "flare": 0.0, "twist": 0.0}}}]} for k in range(200)])
check(R.p_cloth(dress)["score"] == 1, "cloth: a short-sleeved dress over tights has no joint to crease: its swinging hem scores 1")

# ground (stage 7): the floor under a standing person's feet darker than beside them grounds them; a float loses
def ground_frame(under=0.55, floor=0.6):
    f = _np.full((1920, 1080, 3), int(255 * floor), _np.uint8)
    f[1400:1460, 470:610] = int(255 * under)  # the shadow under the soles (the box's bottom at y 1440, x 440…640)
    return f


GBOX = {"x": 440.0, "y": 800.0, "w": 200.0, "h": 640.0}
gnd = R.p_ground(ground_frame(), {"box": GBOX, "grounded": True})
flt = R.p_ground(ground_frame(under=0.6), {"box": GBOX, "grounded": True})
check(gnd["score"] == 1 and gnd["value"] < 0.9, f"ground: a shadow under the feet scores 1 ({gnd['text']})")
check(flt["score"] == 0, f"ground: a floor as bright under the feet as beside them scores 0 ({flt['text']})")
check(R.p_ground(ground_frame(), {"box": GBOX, "grounded": False}) is None, "ground: a floating subject is not judged")
check(R.p_ground(ground_frame(), {"box": dict(GBOX, h=1200.0), "grounded": True}) is None, "ground: feet out of the frame are not judged")
check(R.APPLIES["ground"] == ("mid",), "ground: judged on a medium frame, where the feet show large enough (a far figure is veiled by the haze in front of it)")

# operator (stage 8): a moving shot of a person rolls a little and never on a loop; a locked-off camera is not judged
def op_series(fn, held=0.25, n=200, fps=10):
    return [{"t": k / fps, "camera": {"handheld": held, "roll": fn(k / fps), "pan": 0.5 * fn(k / fps + 3.1)}} for k in range(n)]


alive = R.p_operator(op_series(lambda t: 0.05 * (math.sin(0.71 * t) + 0.6 * math.sin(1.93 * t + 1) + 0.3 * math.sin(4.37 * t + 2))))
loop = R.p_operator(op_series(lambda t: 0.05 * math.sin(2 * math.pi * 0.5 * t)))
still = R.p_operator(op_series(lambda t: 0.0005 * math.sin(t)))
boat = R.p_operator(op_series(lambda t: 3.5 * math.sin(0.71 * t) + 2 * math.sin(1.93 * t)))
check(alive["score"] == 1, f"operator: a small, aperiodic roll scores 1 ({alive['text']})")
check(loop["score"] < 0.5, f"operator: a roll on a sine loses ({loop['text']})")
check(still["score"] == 0, f"operator: a held camera that never moves scores 0 ({still['text']})")
check(boat["score"] == 0, f"operator: a roll past 3° is seasick ({boat['text']})")
check(R.p_operator(op_series(lambda t: 0.0, held=0)) is None, "operator: a locked-off camera is not judged")
check(R.p_operator([]) is None, "operator: no series, no part")

# gamut (stage 9): a subject whose colours fit the screen scores 1; one that clips a channel while still coloured loses
def gamut_frame(clipped=0):
    f = _np.full((400, 300, 3), 120, _np.uint8)
    f[..., 0] = 180  # a warm, in-gamut colour
    if clipped:
        f[:clipped, :, 0] = 255  # a red channel clipped while green and blue stay mid
    return f


fits = R.p_gamut(gamut_frame(), (0, 0, 300, 400))
clips = R.p_gamut(gamut_frame(clipped=20), (0, 0, 300, 400))
grey = _np.full((400, 300, 3), 255, _np.uint8)
check(fits["score"] == 1 and fits["value"] == 0, f"gamut: colours inside the screen score 1 ({fits['text']})")
check(clips["score"] == 0, f"gamut: 5 % of the subject clipping its red channel scores 0 ({clips['text']})")
check(R.p_gamut(grey, (0, 0, 300, 400))["score"] == 1, "gamut: a white that clips every channel is white, not a hue shift")
check(R.p_gamut(gamut_frame(), None) is None, "gamut: no subject box, no part")
check("far" in R.APPLIES["gamut"], "gamut: judged at every size")
# the 2D overlay (a caption's accent chip, a title's accent word: saturated, clipped on purpose) is not the shot
cap = _np.full((600, 1080, 3), 120, _np.uint8)
cap[..., 0] = 180
cap[100:160, 300:780] = (255, 196, 107)  # the caption's highlighted word, 4.4 % of the box
check(R.p_gamut(cap, (0, 0, 1080, 600))["score"] == 0, "gamut: a clipped accent chip counts when nothing says it is the overlay")
over = R.p_gamut(cap, (0, 0, 1080, 600), [[300, 100, 480, 60]])
check(over["score"] == 1 and over["value"] == 0, f"gamut: the layout QA's boxes (the overlay) are left out ({over['text']})")
half = _np.full((600, 540, 3), 120, _np.uint8)
half[50:80, 150:390] = (255, 196, 107)  # the same chip on a frame drawn at half size
check(R.p_gamut(half, (0, 0, 540, 600), [[300, 100, 480, 60]])["score"] == 1, "gamut: the boxes are frame px, scaled onto a smaller frame")

# feet (stage 16): a walk whose planted feet stay put, that steps and arrives scores 1; feet that skate lose
def walk_series(slide=0.0, arrive=True, n=60, fps=10):
    out, last = [], [None, None]
    for k in range(n):
        t = k / fps
        x = min(3.0, max(0.0, (t - 0.5) * 1.0)) - 3.0
        feet = []
        for f in (0, 1):
            if t >= 3.6:
                feet.append({"planted": True, "swing": -1, "ankle": last[f]})
                continue
            c = t * 1.8 + f * 0.5
            ph = c % 1.0
            planted = ph < 0.6
            ax = math.floor(c) / 1.8 - 3.0 + slide * ph + (0.0 if planted else ph - 0.6)
            last[f] = [ax, 0.08, 0.1 * (1 if f else -1)]
            feet.append({"planted": planted, "swing": -1 if planted else (ph - 0.6) / 0.4, "ankle": last[f]})
        pos = [x if arrive else x * 0.5 - 1.5, 0.0]
        out.append({"t": t, "subjects": [{"object": "woman", "person": True, "eyes": [{"x": 500, "y": 400, "r": 4}], "walk": {"D": 3.0, "to": [0.0, 0.0], "end": 3.6, "pos": pos, "feet": feet}}]})
    return out


good = R.p_feet(walk_series())
skate = R.p_feet(walk_series(slide=0.12))
lost = R.p_feet(walk_series(arrive=False))
check(good and good["score"] >= 0.95, f"feet: planted feet, steps and an arrival score 1 ({good and good['text']})")
check(skate and skate["score"] <= 0.45, f"feet: a planted foot that slides 6 cm loses ({skate and skate['text']})")
check(lost and lost["score"] < good["score"] - 0.15, f"feet: a walk that stops short loses ({lost and lost['text']})")
check(R.p_feet(series(lambda t: (0, 0))) is None, "feet: a person who does not walk is not judged")


# grip (stage 16): a thing that keeps to the palm with the fingers around it scores 1; one floating off the hand loses
def grip_series(drift=0.0, tips=0.03, radius=0.02, n=40):
    return [{"t": k / 10, "subjects": [{"object": "man", "person": True, "eyes": [{"x": 500, "y": 400, "r": 4}], "hold": {"object": "mic", "gap": 0.03 + drift * math.sin(k), "tips": [tips] * 4, "radius": radius}}]} for k in range(n)]


held = R.p_grip(grip_series())
floats = R.p_grip(grip_series(drift=0.01))
open_hand = R.p_grip(grip_series(tips=0.09))
check(held and held["score"] >= 0.95, f"grip: the mic in a closed hand scores 1 ({held and held['text']})")
check(floats and floats["score"] <= 0.55, f"grip: a thing that wanders off the palm loses ({floats and floats['text']})")
check(open_hand and open_hand["score"] <= 0.55, f"grip: an open hand beside it loses ({open_hand and open_hand['text']})")
check(R.p_grip(series(lambda t: (0, 0))) is None, "grip: nothing held, no part")
check("feet" in R.PARTS and "grip" in R.PARTS and R.DEFAULTS["weights"]["feet"] > 0, "feet and grip are parts of the grade")

# every scene with a person (stage 21): the scenes the judge grades, and when
shots = [{"people": [{"object": "woman"}]}, {"people": []}, None, {"people": [{"object": "man"}, {"object": "child"}]}, {"people": [{"model": "x.glb"}]}]
check(R.person_scenes(shots) == [0, 3, 4] and R.person_scenes(None) is None, f"person scenes: {R.person_scenes(shots)}")
st = [0.0, 4.0, 10.0, 12.0, 20.0, 26.0]
check(R.scene_times(st, [0, 3, 4]) == [(0, 2.0), (3, 16.0), (4, 23.0)], f"scene times: every scene with a person, halfway: {R.scene_times(st, [0, 3, 4])}")
check(R.scene_times(st, [0, 3, 4], 0.5, 2) == [(0, 2.0), (4, 23.0)], "scene times: `most` caps it, evenly")
check(R.scene_times(st, []) == [] and R.sample_times(st, 0.5, 8) == [2.0, 7.0, 11.0, 16.0, 23.0], "scene times: none · the old sample_times")
check(isinstance(R.SHOTS_JS, str) and "people" in R.SHOTS_JS and "useStylized" in R.SHOTS_JS, "the shots script reads the people and leaves the stylized cast out")

print(f"realism_test: {len(fails)} failure(s)" if fails else "realism_test: all passed")
sys.exit(1 if fails else 0)

