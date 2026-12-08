#!/usr/bin/env python3
"""
storyboard.py — `reely storyboard x.scene.js`: the director's board, before anything is recorded. Every scene as a row:
its number, length and start, its title, its say, its shot (a realistic video) and its edit (modules/edit.js), and
cheap frames of it — one per shot of the scene's edit (an angle, a punch-in, a cutaway), or a few along it.

    reely storyboard videos/ice.scene.js                 → out/<name>/storyboard.latest.png + storyboard.latest.json
    reely storyboard videos/ice.scene.js --frames 3      three frames along every scene that has no edit (default 1)
    reely storyboard videos/ice.scene.js --max 6         at most six frames in a row (default 4)
    reely storyboard videos/ice.scene.js --quality draft  a realistic video's tier (default preview: seconds per scene)

The frames are drawn at half size (540×960, as `reely render --proxy` draws them) and a realistic video at its
`preview` tier, so a board of a realistic video costs seconds a scene where a record costs minutes. Where the frames
fall: a scene with an edit gets one frame in each piece of it (the middle of the piece, the longest pieces when there
are more than --max); a scene without one gets --frames frames at the middle of equal slices (one: at 65 %, past the
cut into it). A frame never sits in the cut into the scene (the first 0.9 s, or the first third of a short scene).

The data (storyboard.latest.json, `reely-storyboard/1`): per scene the start, the length, the title, the say, the shot as
a sentence, the edit's description and plan, and per frame its time (global and in the scene) and what it shows.

Exit codes: 0 drawn · 2 cannot run (no such file, the video does not build, the page fails).
"""
import argparse
import base64
import io
import json
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "the director's board before any render: every scene's title, say, shot, edit and cheap frames (one per shot of its edit) → out/<name>/storyboard.latest.png (+ .json)"

THUMB = (216, 384)  # px of a frame on the board (a fifth of 1080×1920)
TEXT_W = 560  # px of the text column
PAD = 18
LEAD = 0.9  # the cut into a scene: a frame lands after it
QUALITIES = ("preview", "draft", "full")


# ── pure functions (tests/unit/storyboard_test.py) ─────────────────────────
def pieces(dur, cuts):
    """The pieces of a scene between its edit's cuts (scene-local seconds) → [(from, to), …]; one piece without cuts."""
    bounds = [0.0] + sorted(c for c in cuts if 1e-6 < c < dur - 1e-6) + [float(dur)]
    return [(a, b) for a, b in zip(bounds, bounds[1:]) if b - a > 1e-6]


def settle(dur):
    """The first instant a frame may show: past the cut into the scene (0.9 s, or a third of a short scene)."""
    return min(LEAD, dur / 3)


def frame_times(dur, cuts=(), frames=1, most=4):
    """
    Scene-local times of the frames of one scene. With cuts (its edit): the middle of each piece, past the cut into the
    scene, the `most` longest pieces when there are more, in time order. Without: `frames` frames at the middles of equal
    slices (one frame: at 65 %). Rounded to a 24 fps frame.
    """
    r = lambda t: round(round(t * 24) / 24, 4)  # noqa: E731
    lo = settle(dur)
    ps = pieces(dur, cuts)
    if len(ps) > 1:
        if len(ps) > most:
            ps = sorted(sorted(ps, key=lambda p: -(p[1] - p[0]))[:most])
        out = []
        for a, b in ps:
            t = (a + b) / 2
            if a < lo:  # the first piece: past the cut into the scene, inside the piece
                t = max(t, min(lo + (b - lo) / 2, b - 1 / 24)) if b > lo else (a + b) / 2
            out.append(r(t))
        return out
    n = max(1, min(int(frames), most))
    if n == 1:
        return [r(max(lo, dur * 0.65))]
    return [r(lo + (dur - lo) * (k + 0.5) / n) for k in range(n)]


def what_at(plan, local):
    """What the edit shows at scene-local `local`: 'insert snowflake' · 'medium' · 'punch 1.20×' · 'wide · punch 1.20×' · ''."""
    if not plan:
        return ""
    for x in plan.get("inserts") or []:
        if x["from"] - 1e-9 <= local < x["to"] - 1e-9:
            return f"insert {x['label']}"
    parts = []
    shots = plan.get("shots") or []
    for s in shots:
        if s["from"] - 1e-9 <= local < s["to"] - 1e-9:
            parts.append(str(s["label"]))
    for q in plan.get("punches") or []:
        if q["t"] - 1e-9 <= local < q["end"] - 1e-9:
            parts.append(f"punch {q['zoom']:.2f}×")
    return " · ".join(parts)


def shot_text(shot):
    """A shot as one line: the sentence as written, or the object's subject, set, light, move and size."""
    if shot is None:
        return ""
    if isinstance(shot, str):
        return shot
    if not isinstance(shot, dict):
        return str(shot)
    subs = shot.get("subject")
    subs = subs if isinstance(subs, list) else [subs] if subs is not None else []
    names = []
    for s in subs:
        if isinstance(s, str):
            names.append(s)
        elif isinstance(s, dict):
            names.append(str(s.get("object") or s.get("model") or "?"))
    cam = shot.get("camera")
    move = cam if isinstance(cam, str) else (cam or {}).get("move") if isinstance(cam, dict) else None
    size = (cam or {}).get("size") if isinstance(cam, dict) else None
    out = " + ".join(names) or "no subject"
    if shot.get("set"):
        out += f" on {shot['set']}"
    for v in (shot.get("light"), move, size if isinstance(size, str) else None):
        if v:
            out += f", {v}"
    return out


def wrap(text, width, measure):
    """Greedy word wrap: lines no wider than `width` by `measure(str)` (a word wider than it stands alone)."""
    lines, cur = [], ""
    for w in str(text).split():
        nxt = (cur + " " + w).strip()
        if cur and measure(nxt) > width:
            lines.append(cur)
            cur = w
        else:
            cur = nxt
    if cur:
        lines.append(cur)
    return lines


def clean_title(t):
    """The title as read: the *emphasis* stars dropped."""
    return re.sub(r"\*", "", str(t or "")).strip()


# ── the board ──────────────────────────────────────────────────────────────
def font(size, bold=False):
    from PIL import ImageFont
    for name in (("DejaVuSans-Bold.ttf", "LiberationSans-Bold.ttf") if bold else ()) + ("DejaVuSans.ttf", "LiberationSans-Regular.ttf", "Arial.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def paint(path, rows, head):
    """The board: a header, then a row per scene (text column, then its frames) → the path."""
    from PIL import Image, ImageDraw
    tw, th = THUMB
    cols = max([len(r["frames"]) for r in rows] + [1])
    W = PAD + TEXT_W + cols * (tw + PAD)
    row_h = th + 2 * PAD + 26
    H = 70 + len(rows) * row_h
    im = Image.new("RGB", (W, H), "#121318")
    d = ImageDraw.Draw(im)
    big, mid, small, tiny = font(26, True), font(20, True), font(17), font(15)
    d.text((PAD, 20), head, fill="#f2f2f2", font=big)
    for k, r in enumerate(rows):
        y = 70 + k * row_h
        d.rectangle([0, y, W, y + row_h - 4], fill="#1a1c23" if k % 2 == 0 else "#16171d")
        x = PAD
        d.text((x, y + PAD), f"{r['n']}", fill="#ffd84d", font=big)
        d.text((x + 52, y + PAD + 4), f"{r['dur']:.1f} s · at {r['start']:.1f} s", fill="#9aa0b4", font=small)
        yy = y + PAD + 42
        if r["title"]:
            for line in wrap(r["title"], TEXT_W - 20, lambda s: d.textlength(s, font=mid))[:2]:
                d.text((x, yy), line, fill="#ffffff", font=mid)
                yy += 26
            yy += 6
        for line in wrap(f"“{r['say']}”" if r["say"] else "(no narration)", TEXT_W - 20, lambda s: d.textlength(s, font=small))[:7]:
            d.text((x, yy), line, fill="#d6d8e0", font=small)
            yy += 22
        for label, value, colour in (("shot", r["shot"], "#9ad0ff"), ("edit", r["edit"], "#ffb38a")):
            if not value:
                continue
            yy += 6
            for n, line in enumerate(wrap(f"{label}: {value}", TEXT_W - 20, lambda s: d.textlength(s, font=tiny))[:4]):
                if yy > y + row_h - 30:
                    break
                d.text((x, yy), line, fill=colour, font=tiny)
                yy += 19
        for j, f in enumerate(r["frames"]):
            fx = PAD + TEXT_W + j * (tw + PAD)
            im.paste(f["image"].resize(THUMB), (fx, y + PAD))
            cap = f"{f['local']:.1f} s" + (f" · {f['what']}" if f["what"] else "")
            while d.textlength(cap, font=tiny) > tw and len(cap) > 4:
                cap = cap[:-2] + "…" if not cap.endswith("…") else cap[:-3] + "…"
            d.text((fx, y + PAD + th + 4), cap, fill="#c8ccd8", font=tiny)
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path)
    return path


INFO_JS = """() => { const v = Reel._video || {}, sc = Array.isArray(v.scenes) ? v.scenes : [], E = Reel.edit;
  const strip = P => P && { shots: P.shots, punches: P.punches, cuts: P.cuts.map(c => c.t),
    inserts: P.inserts.map(x => ({ from: x.from, to: x.to, kind: x.kind, label: x.label })) };
  return { style: (window.__VIDEO_META__ || {}).style || null, title: (window.__VIDEO_META__ || {}).title || '',
    scenes: Array.from({ length: Reel.SCENES }, (_, i) => { const s = sc[i] && typeof sc[i] === 'object' ? sc[i] : {}, t = s.title != null ? s.title : (v.titles || [])[i];
      const shot = s.shot == null ? null : JSON.parse(JSON.stringify(s.shot));
      return { start: player.sceneStarts[i], dur: player.sceneStarts[i + 1] - player.sceneStarts[i],
        title: typeof t === 'string' ? t : t && t.text != null ? String(t.text) : '', say: typeof s.say === 'string' ? s.say : '',
        shot, edit: E ? E.describe(i) : '', plan: E ? strip(E.plan(i)) : null }; }) }; }"""
GRAB_JS = """async ([t, w, h]) => { await window.seek(t); const c = document.getElementById('rl-stage');
  const s = document.createElement('canvas'); s.width = w; s.height = h; s.getContext('2d').drawImage(c, 0, 0, w, h);
  return s.toDataURL('image/jpeg', 0.85); }"""


def run(a, say=print):
    import build as builder
    import record
    from PIL import Image
    from playwright.sync_api import sync_playwright
    scene = Path(a.scene)
    if not scene.is_file():
        print(f"reely storyboard: no such file {a.scene}", file=sys.stderr)
        return 2
    try:
        html = builder.build(scene, quiet=True)
    except builder.BuildError as e:
        probs = e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]
        print("reely storyboard: the video does not build:\n  " + "\n  ".join(probs), file=sys.stderr)
        return 2
    out = Path(a.out) if a.out else Path(html).parent
    out.mkdir(parents=True, exist_ok=True)
    began = time.time()
    rows = []
    with sync_playwright() as pw:
        br = record.launch(pw, a.chrome)
        try:
            page, errs = record.open_player(br, html, a.quality, size=(540, 960))
            info = page.evaluate(INFO_JS)
            for i, s in enumerate(info["scenes"]):
                plan = s["plan"]
                times = frame_times(s["dur"], plan["cuts"] if plan else (), a.frames, a.max)
                frames = []
                for t in times:
                    url = page.evaluate(GRAB_JS, [s["start"] + t, THUMB[0], THUMB[1]])
                    img = Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))).convert("RGB")
                    frames.append({"t": round(s["start"] + t, 4), "local": t, "what": what_at(plan, t), "image": img})
                rows.append({"n": i + 1, "start": s["start"], "dur": s["dur"], "title": clean_title(s["title"]), "say": s["say"].replace("*", ""),
                             "shot": shot_text(s["shot"]), "edit": s["edit"], "plan": plan, "frames": frames})
            if errs:
                raise RuntimeError(errs[0][:300])
        except RuntimeError as e:
            print(f"reely storyboard: {e}", file=sys.stderr)
            return 2
        finally:
            br.close()
    name = re.sub(r"\.scene$", "", scene.stem)
    D = rows[-1]["start"] + rows[-1]["dur"] if rows else 0.0
    nframes = sum(len(r["frames"]) for r in rows)
    real = info["style"] == "realistic"
    head = f"{name} · {info['title']} · {len(rows)} scenes, {D:.1f} s · style {info['style']}" + (f" ({a.quality})" if real else "") + f" · {nframes} frames"
    png = paint(out / "storyboard.latest.png", rows, head)
    report = {"format": "reely-storyboard/1", "scene": str(scene), "style": info["style"], "quality": a.quality if real else None, "duration": round(D, 4),
              "png": str(png), "seconds": round(time.time() - began, 2),
              "scenes": [{k: r[k] for k in ("n", "start", "dur", "title", "say", "shot", "edit", "plan")} | {"frames": [{k: f[k] for k in ("t", "local", "what")} for f in r["frames"]]} for r in rows]}
    (out / "storyboard.latest.json").write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding="utf-8")
    say(f"storyboard · {scene} · {len(rows)} scenes · {nframes} frames · {report['seconds']:.1f} s")
    for r in rows:
        say(f"  {r['n']:>2}. {r['dur']:5.1f} s  {r['title'] or '(no title)'}" + (f"  · {r['edit']}" if r["edit"] else ""))
    say(f"  → {png} · {out / 'storyboard.latest.json'}")
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely storyboard", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("scene", help="a scene file")
    ap.add_argument("--frames", type=int, default=1, help="frames along a scene without an edit (default 1, 1…8)")
    ap.add_argument("--max", type=int, default=4, help="at most this many frames in a row (default 4, 1…8)")
    ap.add_argument("--quality", choices=QUALITIES, default="preview", help="a realistic video's tier (default preview); 2D styles draw as they do")
    ap.add_argument("--out", help="where storyboard.latest.png and .json go (default: out/<name>/)")
    ap.add_argument("--chrome", help="the Chromium to use (default: $REELY_CHROME, then record.py's search)")
    a = ap.parse_args(argv)
    if not (1 <= a.frames <= 8 and 1 <= a.max <= 8):
        print("reely storyboard: --frames and --max are 1…8", file=sys.stderr)
        return 2
    try:
        import build as builder
        builder.console()
    except Exception:  # noqa: BLE001
        pass
    return run(a)


if __name__ == "__main__":
    sys.exit(main())
