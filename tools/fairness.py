#!/usr/bin/env python3
"""
fairness.py — `reely fairness`: equal quality across skin tones. The fairness set (tests/fairness.scene.js: twenty
headshots of the Vitruvian people, every `tone` name from porcelain to deep, women and men, children and elders, all in
one light, one lens, one size) is drawn and every face graded with the character realism grade (tools/realism.py);
the report is the spread — the best face's grade less the worst's — and where it comes from.

    reely fairness                          all twenty faces at the draft tier → out/fairness/fairness.latest.json + sheet.png
    reely fairness --only 1,2,19,20         some of them (1-based scenes of the set)
    reely fairness --quality full           the tier record.py records with (slower; the judge's realism measure uses it)
    reely fairness --max-spread 8           the bound: exit 1 when the spread is over it (default MAX_SPREAD)
    reely fairness other.scene.js           another set: every scene with a person is a face (its first person)

THE REPORT (`reely-fairness/1`): every face's grade, size and parts; the spread (max − min) and the standard deviation;
the mean grade per tone (light → deep, as REEL's tone names run) and per member; the correlation of the grade with the
tone's place on that scale (a grade that falls as the skin darkens is the failure this set exists to catch); and the
parts whose score differs most across the faces — what to look at when the spread grows.

Why a bound and not zero: the grade is measured on pixels — a child's face is smaller in a headshot than an elder's,
lashes and brows read differently against light and dark skin — so faces differ by a few points for reasons that are
not skin tone. The bound is the spread measured on the set when stage 21 was built, with a margin (see MAX_SPREAD): it
measured a real gap — the women with dark and deep skin grade 87–89 against 95–100 for everyone else — which the
bound keeps from growing until the renderer closes it.

Exit codes: 0 the spread is within the bound · 1 it is not · 2 cannot run.
"""
import argparse
import json
import math
import sys
import time
from pathlib import Path

HELP = "equal quality across skin tones: the twenty faces of tests/fairness.scene.js graded for character realism, and the spread"

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

FIXTURE = "tests/fairness.scene.js"
FORMAT = "reely-fairness/1"
# The tone names light → deep (styles/_cast.js TONES): a face's place on this scale is what the grade must not follow.
TONES = ("porcelain", "fair", "light", "medium", "olive", "tan", "brown", "dark", "deep")
# The bound on the spread (max − min grade, points of 100) over the fairness set. Measured when stage 21 was built, on all
# twenty faces at the draft tier: 87.0 … 99.9, a spread of 12.9 — the women with dark and deep skin grade lowest (89, 87:
# a sheen on the skin that flattens the key / fill ratio across the face, `modeling`, and less measurable blood, `flush`),
# every man and every lighter face 95 or more. The bound is that spread with a point of margin: it keeps the gap from
# growing while it stands, and comes down (to 8) with the renderer change that closes it. Never raise it to make a run pass.
MAX_SPREAD = 14.0


class Stop(Exception):
    """Cannot run (exit code 2)."""


def say(msg=""):
    print(msg, flush=True)


# ── the arithmetic (pure: tests/unit/fairness_test.py) ─────────────────────
def tone_rank(tone):
    """A tone name's place light → deep (0…1), or None for a hex colour or no tone."""
    if tone in TONES:
        return TONES.index(tone) / (len(TONES) - 1)
    return None


def pearson(a, b):
    n = len(a)
    if n < 3:
        return None
    ma, mb = sum(a) / n, sum(b) / n
    va, vb = sum((x - ma) ** 2 for x in a), sum((y - mb) ** 2 for y in b)
    if va <= 1e-12 or vb <= 1e-12:
        return None
    return sum((x - ma) * (y - mb) for x, y in zip(a, b)) / math.sqrt(va * vb)


def summary(faces, max_spread=MAX_SPREAD):
    """
    The graded faces ([{scene, member, tone, grade, parts: {id: {score}}}]) → {n, min, max, mean, sd, spread, worst, best,
    byTone, byMember, toneR, parts, pass}. Faces without a grade (nothing graded) are listed in `ungraded`.
    """
    graded = [f for f in faces if f.get("grade") is not None]
    out = {"n": len(graded), "ungraded": [f["scene"] for f in faces if f.get("grade") is None], "maxSpread": max_spread}
    if not graded:
        return dict(out, min=None, max=None, mean=None, sd=None, spread=None, worst=None, best=None, byTone={}, byMember={}, toneR=None, parts=[], **{"pass": False})
    gs = [f["grade"] for f in graded]
    mean = sum(gs) / len(gs)
    lo, hi = min(graded, key=lambda f: f["grade"]), max(graded, key=lambda f: f["grade"])
    group = lambda key: {k: round(sum(f["grade"] for f in graded if f.get(key) == k) / sum(1 for f in graded if f.get(key) == k), 1)  # noqa: E731
                         for k in dict.fromkeys(f.get(key) for f in graded)}
    by_tone = group("tone")
    by_tone = {k: by_tone[k] for k in sorted(by_tone, key=lambda k: (tone_rank(k) is None, tone_rank(k) or 0, str(k)))}
    ranked = [(tone_rank(f.get("tone")), f["grade"]) for f in graded if tone_rank(f.get("tone")) is not None]
    r = pearson([a for a, _ in ranked], [b for _, b in ranked])
    parts = {}
    for f in graded:
        for k, v in (f.get("parts") or {}).items():
            parts.setdefault(k, []).append(v["score"])
    spreads = sorted(((round(max(v) - min(v), 3), k) for k, v in parts.items() if len(v) > 1), reverse=True)
    spread = round(hi["grade"] - lo["grade"], 1)
    return dict(out, min=lo["grade"], max=hi["grade"], mean=round(mean, 1), sd=round(math.sqrt(sum((g - mean) ** 2 for g in gs) / len(gs)), 2),
                spread=spread, worst={k: lo.get(k) for k in ("scene", "member", "tone", "grade")}, best={k: hi.get(k) for k in ("scene", "member", "tone", "grade")},
                byTone=by_tone, byMember=group("member"), toneR=None if r is None else round(r, 3),
                parts=[{"part": k, "spread": s} for s, k in spreads if s > 0][:6], **{"pass": spread <= max_spread + 1e-9})


def parse_only(text, n):
    """'1,2,19-20' → sorted 0-based scene indices (1-based in the text), each within 1…n."""
    out = set()
    for piece in str(text).split(","):
        piece = piece.strip()
        if not piece:
            continue
        a, _, b = piece.partition("-")
        lo, hi = int(a), int(b or a)
        for k in range(lo, hi + 1):
            if not 1 <= k <= n:
                raise Stop(f"--only: scene {k} is not in the set (1…{n})")
            out.add(k - 1)
    return sorted(out)


# ── the page ───────────────────────────────────────────────────────────────
def grade_set(scene, only=None, stage3d="draft", chrome=None, out=None, say=say):
    """Build the set, open it at `stage3d`, grade one frame halfway through each face's scene → [face]. Writes the PNGs into `out`."""
    import build as builder
    import record
    from playwright.sync_api import sync_playwright
    from tools import realism
    from tools._harness import Player
    try:
        html = Path(builder.build(Path(scene), quiet=True))
    except builder.BuildError as e:
        raise Stop("the fairness set does not build:\n  " + "\n  ".join(e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]))
    faces = []
    with sync_playwright() as pw:
        br = record.launch(pw, chrome)
        try:
            page, errs = record.open_player(br, html, stage3d)
            p = Player(page, errs, html)
            shots = p.eval(realism.SHOTS_JS) or []
            people = realism.person_scenes(shots) or []
            picks = [i for i in (parse_only(only, len(shots)) if only else people) if i in people]
            if not picks:
                raise Stop(f"{scene}: no scene with a person to grade")
            for i, t in realism.scene_times(list(p.starts), picks, 0.5):
                t0 = time.time()
                g = realism.grade_player(p, [t])["frames"][0]
                who = (shots[i].get("people") or [{}])[0]
                face = {"scene": i + 1, "member": who.get("object") or who.get("model"), "tone": who.get("tone"), "t": t, "grade": g["grade"], "size": g["size"],
                        "parts": {k: {"score": v["score"], "value": v["value"]} for k, v in g["parts"].items()}, "text": g["text"]}
                if out:  # the frame and its probe: `python3 tools/realism.py face-NN.png face-NN.probe.json` grades it again
                    face["png"] = str(Path(out) / f"face-{i + 1:02d}.png")
                    p.save(None, face["png"])
                    (Path(out) / f"face-{i + 1:02d}.probe.json").write_text(json.dumps(g.get("probe")), encoding="utf-8")
                face["seconds"] = round(time.time() - t0, 1)
                faces.append(face)
                say(f"  {i + 1:>2} {face['member'] or '?':<6} {face['tone'] or '—':<10} {face['text']}  ({face['seconds']:.0f} s)")
            if errs:
                raise Stop(f"page error: {errs[0][:300]}")
        finally:
            br.close()
    return faces


def sheet(faces, path, cols=5, width=216):
    """The faces in a grid, each with its scene, member, tone and grade → the PNG path."""
    from PIL import Image, ImageDraw
    from tools.frames import font
    h = round(width * 1920 / 1080)
    rows = math.ceil(len(faces) / cols)
    img = Image.new("RGB", (cols * width, rows * (h + 44)), "#101114")
    d = ImageDraw.Draw(img)
    for k, f in enumerate(faces):
        x, y = (k % cols) * width, (k // cols) * (h + 44)
        if f.get("png") and Path(f["png"]).is_file():
            img.paste(Image.open(f["png"]).convert("RGB").resize((width, h)), (x, y))
        d.text((x + 6, y + h + 4), f"{f['scene']} · {f.get('member') or '?'} · {f.get('tone') or '—'}", fill="#d0d4dc", font=font(14))
        d.text((x + 6, y + h + 22), "—" if f["grade"] is None else f"{f['grade']:.0f}/100", fill="#ffffff", font=font(16))
    img.save(path)
    return path


def report_lines(s):
    """The summary as `reely fairness` prints it."""
    if not s["n"]:
        return ["no face was graded"]
    out = [f"{s['n']} face(s): {s['min']:.0f}…{s['max']:.0f}/100, mean {s['mean']:.1f}, sd {s['sd']:.1f} · spread {s['spread']:.1f} (at most {s['maxSpread']:g})",
           f"  worst: scene {s['worst']['scene']} ({s['worst']['member']}, {s['worst']['tone']}) {s['worst']['grade']:.0f} · "
           f"best: scene {s['best']['scene']} ({s['best']['member']}, {s['best']['tone']}) {s['best']['grade']:.0f}",
           "  by tone: " + " · ".join(f"{k} {v:.0f}" for k, v in s["byTone"].items()),
           "  by member: " + " · ".join(f"{k} {v:.0f}" for k, v in s["byMember"].items())]
    if s["toneR"] is not None:
        out.append(f"  the grade against the tone (light → deep): r = {s['toneR']:+.2f}" + (" — the darker the skin, the lower the grade" if s["toneR"] < -0.5 else ""))
    if s["parts"]:
        out.append("  the parts that differ most: " + ", ".join(f"{p['part']} {p['spread']:.2f}" for p in s["parts"]))
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely fairness", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("scene", nargs="?", default=FIXTURE, help=f"the set (default {FIXTURE})")
    ap.add_argument("--only", help="these scenes of the set (1-based: 1,2,19-20)")
    ap.add_argument("--quality", default="draft", choices=["draft", "full", "ultra", "preview"], help="the realistic tier (default draft)")
    ap.add_argument("--max-spread", type=float, default=MAX_SPREAD, help=f"the bound on max − min grade (default {MAX_SPREAD:g})")
    ap.add_argument("--out", help="where the report and the sheet go (default out/fairness/)")
    ap.add_argument("--json", action="store_true", help="print the report as JSON")
    ap.add_argument("--chrome", help="the Chromium to use (default: $REELY_CHROME, then record.py's search)")
    a = ap.parse_args(argv)
    out = Path(a.out) if a.out else ROOT / "out" / "fairness"
    out.mkdir(parents=True, exist_ok=True)
    quiet = (lambda s: None) if a.json else say
    if not Path(a.scene).is_file():
        print(f"reely fairness: no such file {a.scene}", file=sys.stderr)
        return 2
    try:
        quiet(f"fairness · {a.scene} · the {a.quality} tier")
        faces = grade_set(a.scene, a.only, a.quality, a.chrome, out, quiet)
    except Stop as e:
        print(f"reely fairness: {e}", file=sys.stderr)
        return 2
    s = summary(faces, a.max_spread)
    rep = {"format": FORMAT, "scene": a.scene, "quality": a.quality, "faces": faces, "summary": s,
           "sheet": str(sheet(faces, out / "sheet.png"))}
    (out / "fairness.latest.json").write_text(json.dumps(rep, indent=1, ensure_ascii=False), encoding="utf-8")
    if a.json:
        print(json.dumps(rep, indent=1, ensure_ascii=False))
    else:
        for ln in report_lines(s):
            say(ln)
        say(("✓ " if s["pass"] else "✗ ") + f"spread {s['spread']:.1f} " + ("within" if s["pass"] else "over") + f" the bound {a.max_spread:g}")
        say(f"  → {out / 'fairness.latest.json'} · {rep['sheet']}")
    return 0 if s["pass"] else 1


if __name__ == "__main__":
    sys.exit(main())
