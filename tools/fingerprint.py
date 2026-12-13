#!/usr/bin/env python3
"""
fingerprint.py — `reely fingerprint`: a video's layout, scene by scene, against the layouts already delivered.

    reely fingerprint videos/x.scene.js            measure, compare with videos/.ledger.json (exit 1 on an equal layout)
    reely fingerprint videos/x.scene.js --check    the same (the name scripts and the gates use)
    reely fingerprint videos/x.scene.js --add      measure, compare, and record the video as delivered
    reely fingerprint videos/*.scene.js --add --baseline    seed the ledger with videos delivered before it existed
    reely fingerprint videos/x.scene.js --json     the fingerprint and the findings as JSON
    reely fingerprint videos/x.scene.js --propose  …and for every scene ≥ 80 % like a delivered one, another composition,
                                                   measured, as a diff (tools/relayout.py: slots swapped, a block moved to a
                                                   side or lower, a counter's icon as a figure above it)
    reely fingerprint videos/x.scene.js --fix      …and write the proposals (only those under the bar with no layout error)

A scene's layout is
  blocks   its block types and slots ('figure:full', 'flow:bottom'; a block placed with `box:` is 'flow:box', one laid out
           by a composition its name: 'figure:hero-left')
  marks    the layout-QA marks of its blocks, tracks and draw() code (figures and labels; not the captions) quantised to
           90 px cells: the cells a mark covers, on the frames the layout QA samples once the scene has settled (60 % of
           the scene, 82.5 % and its last moment — sheet.py's layout looks); a mark that only grazes a cell (under 15 px)
           does not take it
  title    the cells of its title, and
  actor    the cells of its actor, on the same frames.
Two scenes share the cells of all three kinds (a mark cell only matches a mark cell); their likeness is the shared share
of the cells either one covers (|A ∩ B| / |A ∪ B|).

The check, for every scene of the video against every scene of every OTHER delivered video in the ledger:
  ✗  equal    the same blocks in the same slots on exactly the same cells — the layout was delivered already (exit 1)
  !  ≥ 80 %   most of its cells are a delivered scene's: template drift (a warning; the exit code stays 0)
A scene with no block and no mark (a title card, an empty frame) is not judged: there is no composition to repeat.

How the ledger compares (the seeded entries):
  - a video is never compared with its own entry (the same name: the scene file's stem);
  - the videos that were in videos/ before the ledger existed are recorded with --baseline. They resemble each other by
    history, and that cannot be undone: a check of a baseline video is advisory — its findings are printed as warnings
    and the exit code is 0 — so `reely fingerprint videos/sky.scene.js` in CI never fails on the past. A new video is
    checked strictly against all of them;
  - --add of a name that is in the ledger replaces its entry in place (a re-delivery), keeping its baseline flag;
  - --add refuses a video with an equal layout (exit 1, nothing written) unless --force.
The ledger is videos/.ledger.json (format reely-ledger/1): no clock times, entries in the order they were delivered.

Exit codes: 0 no equal layout (warnings may be printed) · 1 an equal layout · 2 cannot run.
"""
import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "a video's layout per scene (block types and slots, marks on 90 px cells, title, actor) against the delivered ones in videos/.ledger.json; --add records it"

FORMAT = "reely-ledger/1"
LEDGER = ROOT / "videos" / ".ledger.json"
W, H = 1080, 1920
CELL = 90
GRAZE = 15  # px: a mark that reaches less than this into a cell does not take it
WARN = 0.8  # the shared share of cells from which a scene is "the same composition"
LOOKS = (0.6, 0.825)  # where a settled scene is looked at (share of its length), plus its last moment (end − 0.25 s)
MARKS = ("figure", "text")  # layout-QA kinds that are a mark (title, actor, caption, block boxes are not)
ABOUT = ("Delivered layouts (`reely fingerprint --add`). A scene's layout: its blocks and slots, its layout-QA marks on 90 px cells, "
         "its title and actor cells. `reely fingerprint x.scene.js` fails on an equal layout and warns from 80 % shared cells; "
         "baseline entries were delivered before the ledger existed and are only compared advisorily with each other.")


class LedgerError(Exception):
    """The ledger cannot be read or the video cannot be fingerprinted (exit code 2): the message says what to do."""


# ── cells and likeness (pure: tests/unit/fingerprint_test.py) ──────────────
def span(a, b, size, n):
    """The cell indices [i0, i1] a segment a…b covers along one axis (clipped to 0…n-1), grazing ends dropped → range."""
    a, b = max(0.0, a), min(float(n * size), b)
    if b <= a:
        return range(0)
    i0, i1 = int(a // size), int((b - 1e-9) // size)
    if i1 > i0 and (i0 + 1) * size - a < GRAZE:  # the mark only grazes its first cell
        i0 += 1
    if i1 > i0 and b - i1 * size < GRAZE:  # … or its last
        i1 -= 1
    return range(i0, i1 + 1)


def cells_of(box, cell=CELL, w=W, h=H):
    """The cells a box {x, y, w, h} (frame px) covers → set of 'col,row' strings. Off the frame: none."""
    cols, rows = -(-w // cell), -(-h // cell)
    x, y, bw, bh = (float(box.get(k) or 0) for k in ("x", "y", "w", "h"))
    if not (bw > 0 and bh > 0):
        return set()
    return {f"{c},{r}" for c in span(x, x + bw, cell, cols) for r in span(y, y + bh, cell, rows)}


def scene_print(index, blocks, frames):
    """
    One scene's fingerprint from what the page reported: `blocks` [{type, slot}] and `frames` — the layout items of each
    sampled frame of this scene ([[{kind, x, y, w, h}, …], …]) → {scene, blocks, marks, title, actor} (sorted, JSON-ready).
    """
    marks, title, actor = set(), set(), set()
    for items in frames:
        for it in items:
            k = it.get("kind")
            if k in MARKS:
                marks |= cells_of(it)
            elif k == "title" and str(it.get("text") or "").strip():
                title |= cells_of(it)
            elif k == "actor":
                actor |= cells_of(it)
    key = lambda s: tuple(int(v) for v in s.split(","))  # noqa: E731
    return {"scene": index + 1, "blocks": sorted(f"{b.get('type')}:{b.get('slot') or 'full'}" for b in blocks),
            "marks": sorted(marks, key=key), "title": sorted(title, key=key), "actor": sorted(actor, key=key)}


def tagged(sp):
    """A scene print's cells, each tagged by its kind: {'m:3,7', 't:4,2', 'a:1,15'}."""
    return {f"m:{c}" for c in sp.get("marks", [])} | {f"t:{c}" for c in sp.get("title", [])} | {f"a:{c}" for c in sp.get("actor", [])}


def judged(sp):
    """False for a scene with nothing to compose: no block and no mark."""
    return bool(sp.get("blocks") or sp.get("marks"))


def likeness(a, b):
    """(shared share of the cells, equal) of two scene prints. Equal: the same blocks and exactly the same tagged cells."""
    A, B = tagged(a), tagged(b)
    union = A | B
    shared = len(A & B) / len(union) if union else 0.0
    return shared, bool(union) and A == B and a.get("blocks") == b.get("blocks")


def compare(fp, ledger, warn=WARN, baseline=False):
    """
    Every scene of the fingerprint `fp` against every scene of every other video in the ledger → findings
    [{level: 'error' | 'warning', scene, video, otherScene, shared, equal, blocks, message, advisory}], one per scene at most
    (its closest delivered scene). The video's own entry is skipped; a baseline video's errors (one in the ledger, or one
    being recorded with `baseline`) become advisory warnings.
    """
    own = next((v for v in ledger.get("videos", []) if v.get("name") == fp["name"]), None)
    advisory = bool(baseline or (own and own.get("baseline")))
    out = []
    for sp in fp["scenes"]:
        if not judged(sp):
            continue
        best = None
        for v in ledger.get("videos", []):
            if v.get("name") == fp["name"]:
                continue
            for other in v.get("scenes", []):
                if not judged(other):
                    continue
                shared, equal = likeness(sp, other)
                rank = (equal, shared)
                if best is None or rank > best[0]:
                    best = (rank, v, other)
        if best is None:
            continue
        (equal, shared), v, other = best
        if not equal and shared < warn:
            continue
        what = ", ".join(sp["blocks"]) or "no block"
        if equal:
            msg = (f"scene {sp['scene']}'s layout equals scene {other['scene']} of '{v['name']}' ({what} on the same {len(tagged(sp))} cells) — "
                   "a delivered layout: give the scene its own composition (another block or slot, a `box:`, the title or the actor elsewhere)")
        else:
            msg = (f"scene {sp['scene']} shares {shared:.0%} of its cells with scene {other['scene']} of '{v['name']}' ({what}) — "
                   "template drift: move what dominates the frame, or change the block, its slot or its size")
        level = "error" if equal and not advisory else "warning"
        if equal and advisory:
            msg += f" (advisory: '{fp['name']}' is a baseline video, delivered before the ledger existed)"
        out.append({"level": level, "scene": sp["scene"], "video": v["name"], "otherScene": other["scene"], "shared": round(shared, 3),
                    "equal": equal, "blocks": sp["blocks"], "message": msg, "advisory": advisory})
    return out


# ── the ledger ─────────────────────────────────────────────────────────────
def empty_ledger():
    return {"format": FORMAT, "cell": CELL, "about": ABOUT, "videos": []}


def load_ledger(path=None):
    """The ledger at `path` (default videos/.ledger.json); a missing file is an empty ledger. Malformed: LedgerError."""
    path = Path(path) if path else LEDGER
    if not path.is_file():
        return empty_ledger()
    try:
        led = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise LedgerError(f"{path}: not readable as JSON ({e}) — fix the file or delete it and seed it again with `reely fingerprint videos/*.scene.js --add --baseline`")
    if not isinstance(led, dict) or led.get("format") != FORMAT:
        raise LedgerError(f"{path}: format must be {FORMAT!r} (got {led.get('format') if isinstance(led, dict) else type(led).__name__!r})")
    if led.get("cell", CELL) != CELL:
        raise LedgerError(f"{path}: measured on {led.get('cell')} px cells, this tool uses {CELL} px — seed it again")
    if not isinstance(led.get("videos"), list):
        raise LedgerError(f"{path}: `videos` must be a list of entries")
    for k, v in enumerate(led["videos"]):
        if not isinstance(v, dict) or not isinstance(v.get("name"), str) or not isinstance(v.get("scenes"), list):
            raise LedgerError(f"{path}: entry {k + 1} needs a `name` and a list of `scenes`")
    return led


def save_ledger(led, path=None):
    """Write the ledger: stable key order, one scene per line block, a newline at the end (diffs stay readable)."""
    path = Path(path) if path else LEDGER
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(led, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def add_entry(led, fp, baseline=False):
    """Record `fp` in the ledger (in place) → 'added' or 'replaced'. A re-delivered name keeps its place and baseline flag."""
    def entry(base):
        return {"name": fp["name"], "baseline": bool(base), **{k: fp[k] for k in ("file", "style", "palette", "mood", "tension", "loop", "worlds", "duration", "scenes")}}
    for k, v in enumerate(led["videos"]):
        if v.get("name") == fp["name"]:
            led["videos"][k] = entry(v.get("baseline") or baseline)
            return "replaced"
    led["videos"].append(entry(baseline))
    return "added"


def name_of(scene):
    return re.sub(r"\.scene$", "", Path(scene).stem)


# ── measuring (the browser) ────────────────────────────────────────────────
# Every scene's blocks, the video-level choices concepts.py reads back (style, palette, mood, arc, loop, worlds), and
# the layout items of the sampled frames of every scene.
FP_JS = """(times) => {
  const meta = window.__VIDEO_META__ || {}, V = Reel._video || {}, n = Reel.SCENES;
  const blocks = player.scenes.map(sc => (sc.blocks || []).filter(b => b && b.type).map(b => ({ type: String(b.type), slot: b.box ? 'box' : b.compose ? String(b.compose) : String(b.slot || 'full') })));
  const frames = Array.from({ length: n }, () => []);
  for (const t of times) {
    const L = player.layout(t);
    frames[L.scene].push((L.items || []).filter(it => it.scene == null || it.scene === L.scene)
      .map(it => ({ kind: it.kind, text: it.text || null, x: it.x, y: it.y, w: it.w, h: it.h })));
  }
  const worlds = new Set();
  (Array.isArray(V.worlds) ? V.worlds : []).forEach(w => w && w.style && worlds.add(String(w.style)));
  (V.scenes || []).forEach(s => s && s.world && worlds.add(String(typeof s.world === 'string' ? s.world : s.world.style)));
  const tension = typeof V.tension === 'string' ? V.tension : V.tension ? 'points' : null;
  return { blocks, frames, style: meta.style || null, mood: (meta.music && meta.music.mood) || null, loop: meta.loop === 'on', tension, worlds: [...worlds].sort(), duration: player.duration };
}"""


def palette_of(scene):
    """The named palette //@palette starts with ('arctic' of 'arctic accent=#…'), 'custom' for key=value pairs only, else None."""
    import build as builder
    raw = str(builder.parse_meta(Path(scene).read_text(encoding="utf-8")).get("palette") or "").strip()
    if not raw or raw.lower() == "none":
        return None
    head = raw.split()[0]
    return "custom" if "=" in head else head


def look_times(starts):
    """The frames a settled scene is looked at: LOOKS of its length and its last moment (sheet.py's layout looks)."""
    out = []
    for s in range(len(starts) - 1):
        a, b = starts[s], starts[s + 1]
        ts = [round(a + (b - a) * k, 3) for k in LOOKS] + [round(max(a, b - 0.25), 3)]
        out += sorted(set(ts))
    return out


def measure(scenes, chrome=None, say=print):
    """Fingerprint scene files in one browser → [fingerprint]. A file that does not build raises LedgerError with its problems."""
    import tempfile
    import build as builder
    import sheet
    from playwright.sync_api import sync_playwright
    out = []
    with tempfile.TemporaryDirectory(prefix="reely-fp-") as tmp, sync_playwright() as pw:
        try:
            browser = sheet.launch(pw, chrome or None)
        except SystemExit as e:
            raise LedgerError(str(e.code))
        for scene in scenes:
            scene = Path(scene)
            if not scene.is_file():
                raise LedgerError(f"no such file {scene}")
            try:
                html = builder.build(scene, out_dir=tmp, name=name_of(scene), quiet=True)
            except builder.BuildError as e:
                probs = e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]
                raise LedgerError(f"{scene} does not build:\n  " + "\n  ".join(probs))
            _, starts = sheet.read_format(html)
            log = []
            try:  # sheet.py's player exits the process on a page that does not boot or a frame that throws: here that is one line
                page = sheet.open_player(browser, html, log)
                got = page.evaluate(FP_JS, look_times(starts))
                page.close()
            except SystemExit as e:
                raise LedgerError(f"{scene}: the page could not be measured — {e.code if isinstance(e.code, str) else 'a frame could not be drawn (see the line above)'}; `reely check {scene}` shows where")
            try:
                rel = scene.resolve().relative_to(ROOT).as_posix()
            except ValueError:
                rel = scene.as_posix()
            fp = {"name": name_of(scene), "file": rel, **{k: got[k] for k in ("style", "mood", "tension", "loop", "worlds")}, "palette": palette_of(scene),
                  "duration": round(float(got["duration"]), 3),
                  "scenes": [scene_print(i, got["blocks"][i], got["frames"][i]) for i in range(len(got["blocks"]))]}
            say(f"  measured {fp['name']}: {len(fp['scenes'])} scenes · style {fp['style']}" + (f" · palette {fp['palette']}" if fp["palette"] else ""))
            out.append(fp)
        browser.close()
    return out


# ── the command ────────────────────────────────────────────────────────────
def report(fp, findings, say=print):
    """The check's lines for one video."""
    errs = [f for f in findings if f["level"] == "error"]
    for f in findings:
        say(f"  {'✗' if f['level'] == 'error' else '!'} fingerprint: {f['message']}")
    if not findings:
        say(f"  ✓ fingerprint: {fp['name']} — no scene repeats or resembles a delivered layout ({sum(judged(s) for s in fp['scenes'])} scenes judged)")
    return errs


def propose_all(fp, findings, led, chrome=None, write=False, say=print):
    """
    tools/relayout.py on every scene the findings flag → [proposal]: each measured, its diff printed; with `write` the
    best of each is written into the scene file (one scene after another, each measured on the file as it then is).
    """
    import sheet
    from playwright.sync_api import sync_playwright
    from tools import relayout
    path = ROOT / fp["file"] if not Path(fp["file"]).is_absolute() else Path(fp["file"])
    out = []
    with sync_playwright() as pw:
        browser = sheet.launch(pw, chrome or None)
        for k in relayout.drift_scenes(findings):
            say(f"  re-layout of scene {k + 1}:")
            try:
                p = relayout.propose(path, k, led, browser, say)
            except relayout.RelayoutError as e:
                say(f"    ✗ {e}")
                out.append({"scene": k + 1, "refused": str(e)})
                continue
            b = p["before"]
            if p["best"]:
                say(f"    → {p['best']['label']}: {b['shared']:.0%} like {b['video']} s{b['scene']} → {p['best']['shared']:.0%} (closest now {p['best']['video']} s{p['best']['scene']}), no layout error")
                say("    " + p["diff"].replace("\n", "\n    ").rstrip())
                if write:
                    path.write_text(p["src"], encoding="utf-8")
                    say(f"    ✓ written into {path.name}")
            else:
                say(f"    ✗ no candidate goes under {WARN:.0%} without a layout error — give the scene its own composition by hand")
            out.append({k2: v for k2, v in p.items() if k2 != "src"})
        browser.close()
    return out


def run(scenes, ledger_path=None, add=False, baseline=False, force=False, chrome=None, say=print, propose=False, fix=False):
    """Measure, compare, and (with add) record → (exit code, [{fingerprint, findings, recorded}])."""
    led = load_ledger(ledger_path)
    results, code = [], 0
    for fp in measure(scenes, chrome, say):
        findings = compare(fp, led, baseline=add and baseline)
        errs = report(fp, findings, say)
        if (propose or fix) and findings:
            fp["proposals"] = propose_all(fp, findings, led, chrome, fix, say)
        recorded = None
        if errs:
            code = 1
        if add and errs and not force:
            say(f"  ✗ not recorded: {fp['name']} repeats a delivered layout (--force records it anyway)")
        elif add:
            recorded = add_entry(led, fp, baseline)
            say(f"  ✓ {recorded} {fp['name']} in {Path(ledger_path) if ledger_path else LEDGER.relative_to(ROOT)}" + (" (baseline)" if baseline else ""))
        results.append({"fingerprint": fp, "findings": findings, "recorded": recorded})
    if add and any(r["recorded"] for r in results):
        save_ledger(led, ledger_path)
    return code, results


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely fingerprint", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("scene", nargs="+", help="one or more scene files")
    ap.add_argument("--check", action="store_true", help="compare with the ledger and exit 1 on an equal layout (also the default)")
    ap.add_argument("--add", action="store_true", help="record the video(s) as delivered (refused on an equal layout unless --force)")
    ap.add_argument("--baseline", action="store_true", help="with --add: the video was delivered before the ledger existed (its own check is advisory)")
    ap.add_argument("--force", action="store_true", help="with --add: record it even when a layout is equal to a delivered one")
    ap.add_argument("--ledger", help=f"the ledger file (default {LEDGER.relative_to(ROOT)})")
    ap.add_argument("--json", action="store_true", help="print the fingerprints and findings as JSON")
    ap.add_argument("--propose", action="store_true", help="for every scene ≥ 80 %% like a delivered one: another composition, measured, as a diff")
    ap.add_argument("--fix", action="store_true", help="write the proposals that go under the bar with no layout error into the scene file")
    ap.add_argument("--chrome", help="the Chromium to use (default: $REELY_CHROME, then sheet.py's search)")
    a = ap.parse_args(argv)
    if a.fix and a.add:
        print("reely fingerprint: --fix and --add go one after the other (fix, look at the frames, then --add)", file=sys.stderr)
        return 2
    if (a.baseline or a.force) and not a.add:
        print("reely fingerprint: --baseline and --force go with --add", file=sys.stderr)
        return 2
    try:
        import build as builder
        builder.console()
    except Exception:  # noqa: BLE001 - a console without colours is still a console
        pass
    import os
    chrome = a.chrome or os.environ.get("REELY_CHROME")
    quiet = (lambda s: None) if a.json else print
    try:
        code, results = run(a.scene, a.ledger, a.add, a.baseline, a.force, chrome, quiet, a.propose, a.fix)
    except LedgerError as e:
        print(f"reely fingerprint: {e}", file=sys.stderr)
        return 2
    if a.json:
        print(json.dumps(results, indent=1, ensure_ascii=False))
    return code


if __name__ == "__main__":
    sys.exit(main())
