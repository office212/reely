#!/usr/bin/env python3
"""
frames.py — `reely frames`: the quality gate's standard frames. Every stage of PROGRAM.md shows its change on the same
three frames of the same frozen scene file (tests/quality.scene.js), before and after, each graded for character
realism (tools/realism.py).

    reely frames                       the working tree's three frames → out/frames/now/{closeup,medium,wide}.png + frames.json
    reely frames against main          a commit (rendered in a temporary git worktree) against the working tree →
                                       out/frames/{before,after}/*.png, compare.png (before over after, graded), frames.json
    reely frames against main --publish docs/quality/stage-00
                                       …and the PR's proof: half-size PNGs (before-closeup.png … after-wide.png, compare.png)
                                       and frames.md, the markdown that shows them, in that folder (commit it with the stage)
    reely frames --list                the frames: which scene, which second, what each one shows

THE FRAMES  closeup (scene 1: a headshot), medium (scene 2), wide (scene 3), each 1.5 s into its scene, drawn at
1080×1920 at the `full` tier record.py records with. Both sides render the working tree's tests/quality.scene.js (it is
copied into the worktree), so a commit from before the fixture existed is still compared on the same shots.

THE GRADE  each frame's character realism (tools/realism.py: its parts, each with a line of text) and the three's
mean over close and mid frames. A side whose renderer has no Reel.real.probe (a commit from before stage 0) is shown
without a grade. frames.json (`reely-frames/1`) has it all.

Exit codes: 0 done · 2 cannot run (no such commit, a build that fails, no browser).
"""
import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HELP = "the quality gate's standard frames: close-up, medium and wide of tests/quality.scene.js, graded for character realism (against <ref>: before / after)"

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

FIXTURE = "tests/quality.scene.js"
FRAMES = (("closeup", 1, 1.5, "a face close-up: the woman, a headshot in the studio"),
          ("medium", 2, 1.5, "a medium shot: the man, in the studio"),
          ("wide", 3, 1.5, "a wide shot: the elder and the child on sand at golden hour"))
FORMAT = "reely-frames/1"


class Stop(Exception):
    """Cannot run (exit code 2)."""


def say(msg=""):
    print(msg, flush=True)


def build_in(root, scene, out):
    """Build `scene` with the build.py of the tree at `root` into `out` → the index.html path."""
    r = subprocess.run([sys.executable, str(Path(root) / "build.py"), str(scene), "--out", str(out), "--name", "quality"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(root))
    html = Path(out) / "quality" / "index.html"
    if r.returncode != 0 or not html.is_file():
        tail = (r.stderr.strip() or r.stdout.strip()).splitlines()[-6:]
        raise Stop("the build failed in " + str(root) + ":\n  " + "\n  ".join(tail))
    return html


def render(html, dest, chrome=None, stage3d="full", grade=True):
    """Draw the three frames of a built quality page into `dest` → {name: {png, t, grade, size, parts, text}}."""
    import record
    from playwright.sync_api import sync_playwright
    from tools import realism
    from tools._harness import Player
    dest = Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    out = {}
    with sync_playwright() as pw:
        br = record.launch(pw, chrome)
        try:
            page, errs = record.open_player(br, html, stage3d)
            p = Player(page, errs, html)
            if len(p.starts) - 1 < len(FRAMES):
                raise Stop(f"{html} has {len(p.starts) - 1} scene(s); the quality fixture has {len(FRAMES)}")
            has_probe = p.eval("!!(window.Reel && Reel.real && Reel.real.probe)")
            for name, scene, local, _ in FRAMES:
                t = p.starts[scene - 1] + local
                t0 = time.time()
                if grade and has_probe:
                    rep = realism.grade_player(p, [t])
                    f = rep["frames"][0]
                    p.save(t, dest / f"{name}.png")
                    row = {k: f[k] for k in ("grade", "size", "subject", "parts", "text")}
                else:
                    p.save(t, dest / f"{name}.png")
                    row = {"grade": None, "size": None, "subject": None, "parts": {}, "text": "no probe in this renderer: not graded"}
                row.update({"png": str(dest / f"{name}.png"), "t": round(t, 3), "scene": scene, "seconds": round(time.time() - t0, 1)})
                out[name] = row
                say(f"  {name:<8} {row['text']}  ({row['seconds']:.0f} s)")
            if errs:
                raise Stop(f"page error: {errs[0][:300]}")
        finally:
            br.close()
    return out


def digest(png):
    """SHA-256 of a PNG's RGB pixels (not of the file: an encoder's bytes may differ for the same picture)."""
    import hashlib
    from PIL import Image
    return hashlib.sha256(Image.open(png).convert("RGB").tobytes()).hexdigest()


def mean_grade(rows):
    from tools import realism
    return realism.overall(list(rows.values()))


def font(size):
    from PIL import ImageFont
    try:
        return ImageFont.truetype("DejaVuSans-Bold.ttf", size)
    except OSError:
        return ImageFont.load_default()


def compare_sheet(before, after, path, labels=("before", "after"), width=360):
    """Before over after: three columns (close-up, medium, wide), each tile with its grade → the PNG path."""
    from PIL import Image, ImageDraw
    h = round(width * 1920 / 1080)
    head, gap, row_label = 64, 8, 150
    rows = [r for r in (before, after) if r]
    sheet = Image.new("RGB", (row_label + 3 * width + 4 * gap, head + len(rows) * (h + 56) + gap), "#101114")
    d = ImageDraw.Draw(sheet)
    f1, f2 = font(28), font(22)
    for c, (name, _, _, _) in enumerate(FRAMES):
        d.text((row_label + gap + c * (width + gap), 18), name, fill="#e8e8e8", font=f1)
    for r, (rows_, label) in enumerate(zip(rows, labels)):
        y = head + r * (h + 56)
        g = mean_grade(rows_)
        name0, _, sub = label.partition(" ")
        d.text((12, y + h // 2 - 46), name0, fill="#ffffff", font=f1)
        if sub:
            d.text((12, y + h // 2 - 12), sub.strip("()")[:12], fill="#9a9a9a", font=f2)
        d.text((12, y + h // 2 + 20), "—" if g is None else f"{g:.0f}/100", fill="#ffd27a", font=f1)
        for c, (name, _, _, _) in enumerate(FRAMES):
            row = rows_.get(name)
            x = row_label + gap + c * (width + gap)
            if not row:
                continue
            im = Image.open(row["png"]).convert("RGB").resize((width, h), Image.LANCZOS)
            sheet.paste(im, (x, y))
            gr = row.get("grade")
            text = "not graded" if gr is None else f"{gr:.0f}/100 · {row.get('size')}" + (" (not counted)" if row.get("size") == "far" else "")
            if row.get("same") is not None and r == len(rows) - 1:
                text += " · same pixels" if row["same"] else ""
            d.text((x, y + h + 8), text, fill="#cfcfcf", font=f2)
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(path, optimize=True)
    return path


def parts_table(before, after):
    """Markdown: every realism part of every frame, before → after."""
    lines = ["| frame | part | before | after |", "|---|---|---|---|"]
    for name, _, _, _ in FRAMES:
        b, a = (before or {}).get(name) or {}, (after or {}).get(name) or {}
        keys = list(dict.fromkeys(list((a.get("parts") or {}).keys()) + list((b.get("parts") or {}).keys())))
        gb, ga = b.get("grade"), a.get("grade")
        lines.append(f"| **{name}** | **grade** | {'—' if gb is None else f'{gb:.0f}'} | {'—' if ga is None else f'{ga:.0f}'} |")
        for k in keys:
            pb, pa = (b.get("parts") or {}).get(k), (a.get("parts") or {}).get(k)
            cell = lambda v: "—" if not v else f"{v['score']:.2f} — {v['text']}".replace("|", "/")  # noqa: E731
            lines.append(f"| | {k} | {cell(pb)} | {cell(pa)} |")
    return "\n".join(lines)


def publish(before, after, folder, ref, compare):
    """The PR's proof in `folder`: half-size PNGs of both sides, the compare sheet and frames.md → the folder."""
    from PIL import Image
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    for side, rows in (("before", before), ("after", after)):
        for name, row in (rows or {}).items():
            Image.open(row["png"]).convert("RGB").resize((540, 960), Image.LANCZOS).save(folder / f"{side}-{name}.png", optimize=True)
    shutil.copyfile(compare, folder / "compare.png")
    gb, ga = mean_grade(before or {}), mean_grade(after or {})
    same = [n for n, r in (after or {}).items() if r.get("same")]
    md = [f"### The standard frames (`reely frames against {ref}`)", "",
          f"Character realism: **{'—' if gb is None else f'{gb:.0f}'} → {'—' if ga is None else f'{ga:.0f}'}** / 100 (the mean of the close and mid frames).", ""]
    if same:
        md += [("Every frame is" if len(same) == len(after) else ", ".join(same) + (" is" if len(same) == 1 else " are")) + " pixel-identical before and after.", ""]
    md += ["| | close-up | medium | wide |", "|---|---|---|---|"]
    for side in ("before", "after"):
        md.append(f"| {side} | " + " | ".join(f"![{side} {n}]({side}-{n}.png)" for n, _, _, _ in FRAMES) + " |")
    md += ["", parts_table(before, after), ""]
    (folder / "frames.md").write_text("\n".join(md), encoding="utf-8")
    return folder


def git(*args):
    return subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True, text=True, encoding="utf-8", errors="replace")


def cmd_now(a):
    out = Path(a.out or ROOT / "out" / "frames" / "now")
    say(f"frames · the working tree · {FIXTURE}")
    with tempfile.TemporaryDirectory(prefix="reely-frames-") as tmp:
        html = build_in(ROOT, ROOT / FIXTURE, tmp)
        rows = render(html, out, a.chrome, a.quality)
    rep = {"format": FORMAT, "fixture": FIXTURE, "quality": a.quality, "after": rows, "grade": mean_grade(rows)}
    (out / "frames.json").write_text(json.dumps(rep, indent=1, ensure_ascii=False), encoding="utf-8")
    g = rep["grade"]
    say(f"character realism {'—' if g is None else f'{g:.0f}/100'} → {out}")
    return 0


def cmd_against(a):
    sha = git("rev-parse", "--verify", "--quiet", a.ref + "^{commit}").stdout.strip()
    if not sha:
        raise Stop(f"{a.ref!r} is not a commit in this repository")
    base = Path(a.out or ROOT / "out" / "frames")
    tmp = Path(tempfile.mkdtemp(prefix="reely-frames-ref-"))
    wt = tmp / "tree"
    try:
        r = git("worktree", "add", "--detach", str(wt), sha)
        if r.returncode != 0:
            raise Stop("git worktree add failed: " + (r.stderr.strip().splitlines() or ["?"])[-1])
        (wt / FIXTURE).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / FIXTURE, wt / FIXTURE)
        say(f"frames · before: {a.ref} ({sha[:9]}) in a temporary worktree")
        before = render(build_in(wt, wt / FIXTURE, tmp / "b"), base / "before", a.chrome, a.quality)
        say("frames · after: the working tree")
        after = render(build_in(ROOT, ROOT / FIXTURE, tmp / "a"), base / "after", a.chrome, a.quality)
    finally:
        git("worktree", "remove", "--force", str(wt))
        shutil.rmtree(tmp, ignore_errors=True)
        git("worktree", "prune")
    for name, row in after.items():  # is the picture the same? (a stage that only measures must not move a pixel)
        if name in before:
            row["same"] = digest(before[name]["png"]) == digest(row["png"])
    compare = compare_sheet(before, after, base / "compare.png", (f"before ({a.ref})", "after"))
    rep = {"format": FORMAT, "fixture": FIXTURE, "quality": a.quality, "ref": a.ref, "sha": sha, "before": before, "after": after,
           "grade": {"before": mean_grade(before), "after": mean_grade(after)}, "compare": str(compare)}
    (base / "frames.json").write_text(json.dumps(rep, indent=1, ensure_ascii=False), encoding="utf-8")
    gb, ga = rep["grade"]["before"], rep["grade"]["after"]
    say(f"character realism {'—' if gb is None else f'{gb:.0f}'} → {'—' if ga is None else f'{ga:.0f}'} / 100 · {compare}")
    if a.publish:
        folder = publish(before, after, ROOT / a.publish if not Path(a.publish).is_absolute() else a.publish, a.ref, compare)
        say(f"  the PR's proof → {folder}/ (frames.md shows it)")
    return 0


def cmd_list(a):
    for name, scene, local, what in FRAMES:
        say(f"  {name:<8} {FIXTURE} scene {scene} at {local:g} s — {what}")
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely frames", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("ref", nargs="*", help="`against <git-ref>`: before (the commit) and after (the working tree)")
    ap.add_argument("--out", help="where the frames go (default out/frames/)")
    ap.add_argument("--publish", help="with against: write the PR's proof (half-size PNGs, compare.png, frames.md) into this folder")
    ap.add_argument("--quality", default="full", choices=["full", "ultra", "draft", "preview"], help="the realistic tier (default full: what record.py records)")
    ap.add_argument("--list", action="store_true", help="list the frames")
    ap.add_argument("--chrome", help="the Chromium to use")
    a = ap.parse_args(argv)
    try:
        if a.list:
            return cmd_list(a)
        if a.ref:
            if a.ref[0] != "against" or len(a.ref) != 2:
                raise Stop("usage: reely frames [against <git-ref>] [--publish DIR]")
            a.ref = a.ref[1]
            return cmd_against(a)
        return cmd_now(a)
    except Stop as e:
        print(f"reely frames: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
