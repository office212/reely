#!/usr/bin/env python3
"""
extend_build_test.py — the extension backbone through the real build: every modules/*.js is bundled (alphabetically,
after the core, before the style) into the page, the node probe and `reely narrate`'s script probe; Reel.validate's
problems — a module's and a scene file's own extension's — fail the build; //@beats names a file that must exist; and
`reely catalog` documents every module (and refuses one it cannot document). The modules folder is swapped for a
temporary one, so the real modules/ (if any) is never touched.
"""
import contextlib
import io
import json
import re
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))
import build as builder  # noqa: E402
import reely  # noqa: E402

failures = []
SCENE = """//@title Modules
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90
//@scenes 3
//@sceneDuration 3
%s
(function () {
  'use strict';
  %s
  Reel.video({ titles: ['One', 'Two', 'Three'], scenes: [{ bg: 'day', draw() {} }, { bg: 'warm', draw() {} }, { bg: 'cool', draw() {} }] });
})();
"""


def check(ok, message):
    if not ok:
        failures.append(message)
        print("✗ " + message)


@contextlib.contextmanager
def modules(files):
    """A temporary modules/ folder holding `files` ({name: source}) for the duration."""
    was = builder.MODULES
    with tempfile.TemporaryDirectory(prefix="reely-modules-") as tmp:
        for name, src in files.items():
            (Path(tmp) / name).write_text(src, encoding="utf-8")
        builder.MODULES = Path(tmp)
        try:
            yield Path(tmp)
        finally:
            builder.MODULES = was


def build(meta_lines="", body="", extra=None):
    """→ (html text, None) when it builds, (None, [problems]) when it does not. `extra`: more files beside the scene file."""
    with tempfile.TemporaryDirectory(prefix="reely-extend-") as tmp:
        src = Path(tmp) / "m.scene.js"
        src.write_text(SCENE % (meta_lines, body), encoding="utf-8")
        for name, text in (extra or {}).items():
            if isinstance(text, bytes):
                (Path(tmp) / name).write_bytes(text)
            else:
                (Path(tmp) / name).write_text(text, encoding="utf-8")
        try:
            return builder.build(src, out_dir=tmp, quiet=True).read_text(encoding="utf-8"), None
        except builder.BuildError as e:
            return None, list(e.args[0]) if isinstance(e.args[0], list) else [str(e.args[0])]


def beat_files():
    """A music file (a second of silence, WAV) and a valid reely-beats/1 manifest measured on it: what //@beats needs to build."""
    import hashlib
    import wave
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(8000)
        w.writeframes(b"\0\0" * 8000)
    wav = buf.getvalue()
    m = {"format": "reely-beats/1", "audio": "t.wav", "audioSha256": hashlib.sha256(wav).hexdigest(), "duration": 1.0, "tempo": 120.0, "tempoConfidence": 0.9,
         "steady": True, "offset": 0.0, "meter": 4, "beats": [0.0, 0.5], "downbeats": [0.0], "onsets": [[0.0, 1.0]], "sections": [], "analysis": {}}
    return {"t.wav": wav, "x.beats.json": json.dumps(m)}


MUSIC_FILE = "//@music mood=calm file=t.wav\n//@beats x.beats.json"  # the later //@music line wins over the template's


def page_meta(html):
    at = html.find("window.__VIDEO_META__=") + len("window.__VIDEO_META__=")
    return json.JSONDecoder().raw_decode(html, at)[0]


def order(html):
    return re.findall(r"<script>/\* (\S+) \*/", html)


# ── no modules folder at all: the build is what it always was ──
with modules({}) as tmp:
    tmp.rmdir()
    check(builder.module_files() == [], "without a modules/ folder there are no modules")
    html, probs = build()
    check(probs is None and "modules/" not in "".join(order(html or "")), f"a build without modules: {probs}")

# ── two modules: bundled alphabetically between the core and the style, validated in the probe ──
A = "Reel.extend({ id: 'alpha', order: 50, about: 'the first', keys: { scene: ['alpha'] }, validate: v => v.scenes.map((s, i) => s.alpha === 'bad' ? `scene ${i + 1}: alpha must not be 'bad' — write alpha: 'good'` : null) });\n"
B = "Reel.extend({ id: 'beta', order: 10, about: 'the second, earlier', anchors: { pip: (arg, ctx) => { const t = ((ctx.nth || 1) - 1) * 0.5; return t < (ctx.i == null ? ctx.DURATION : ctx.DURS[ctx.i]) ? t : undefined; } }, validate: (v, env) => env.meta.beats === 'x.beats.json' ? ['beta saw //@beats x.beats.json in env.meta'] : [] });\n"
with modules({"b_beta.js": B, "a_alpha.js": A}):
    check([p.name for p in builder.module_files()] == ["a_alpha.js", "b_beta.js"], f"module_files is alphabetical: {builder.module_files()}")
    html, probs = build()
    check(probs is None, f"a video with two modules builds: {probs}")
    if html:
        seq = order(html)
        want = ["engine.js", "audio.js", "director.js", "objects.js", "blocks.js", "modules/a_alpha.js", "modules/b_beta.js", "styles/flat.js", "m.scene.js"]
        check(seq == want, f"the page's scripts: {seq}")
    # a module's problem is a build problem, in the module's own words
    with tempfile.TemporaryDirectory(prefix="reely-extend-") as tmp:
        p = Path(tmp) / "bad.scene.js"
        p.write_text((SCENE % ("", "")).replace("{ bg: 'warm', draw() {} }", "{ bg: 'warm', alpha: 'bad', draw() {} }"), encoding="utf-8")
        try:
            builder.build(p, out_dir=tmp, quiet=True)
            probs = []
        except builder.BuildError as e:
            probs = list(e.args[0])
    check(probs == ["scene 2: alpha must not be 'bad' — write alpha: 'good'"], f"a module's validate fails the build with its own line: {probs}")
    # …and a scene may time things with the module's anchor head ('@pip#3' = 1 s)
    with tempfile.TemporaryDirectory(prefix="reely-extend-") as tmp:
        p = Path(tmp) / "pip.scene.js"
        p.write_text((SCENE % ("", "")).replace("{ bg: 'day', draw() {} }", "{ bg: 'day', block: { type: 'figure', object: 'sun', at: '@pip#3' } }"), encoding="utf-8")
        try:
            builder.build(p, out_dir=tmp, quiet=True)
            probs = None
        except builder.BuildError as e:
            probs = list(e.args[0])
        check(probs is None, f"a block at a module's anchor head ('@pip#3') builds: {probs}")
        p.write_text((SCENE % ("", "")).replace("{ bg: 'day', draw() {} }", "{ bg: 'day', block: { type: 'figure', object: 'sun', at: '@pip#30' } }"), encoding="utf-8")
        try:
            builder.build(p, out_dir=tmp, quiet=True)
            probs = None
        except builder.BuildError as e:
            probs = list(e.args[0])
        check(probs and any("@pip#30" in x for x in probs), f"…and one it does not have is a build problem: {probs}")
    html, probs = build(body="Reel.extend({ id: 'mine', validate: () => [], under() {} });")
    check(probs is None, f"the scene file's own extension builds next to the modules: {probs}")
    html, probs = build(body="Reel.extend({ id: 'beta' });")
    check(probs and "Reel.extend(\"beta\"): an extension with this id is already registered" in probs[0], f"a scene file that takes a module's id: {probs}")
    html, probs = build(body="Reel.extend({ id: 'own', anchors: { pip: () => 1 } });")
    check(probs and "the anchor head '@pip' is already provided by the extension 'beta'" in probs[0], f"a scene file that takes a module's anchor head: {probs}")
    # reely narrate reads the scenes through the script probe — with the modules loaded, as the page has them
    with tempfile.TemporaryDirectory(prefix="reely-extend-") as tmp:
        p = Path(tmp) / "s.scene.js"
        p.write_text(SCENE % ("", "Reel.extend({ id: 'needs-beta', boot() {} }); if (!Reel.ext('beta')) throw new Error('beta is not loaded');"), encoding="utf-8")
        try:
            script = builder.read_script(p)
            check(script["titles"] == ["One", "Two", "Three"], f"read_script with modules: {script}")
        except builder.BuildError as e:
            check(False, f"read_script should load the modules before the scene file: {e}")
    # the catalog documents both, in hook order
    md = reely.modules_md(reely.read_catalog()["modules"])
    rows = [x for x in md if x.startswith("| `")]
    check(rows == ["| `beta` | 10 | the second, earlier | — | anchors `@pip`, validate |", "| `alpha` | 50 | the first | scene `alpha` | validate |"], f"the catalog rows: {rows}")

# ── //@beats: the file must be there; the page and the probe are told its name ──
with modules({"b_beta.js": B}):
    _, probs = build("//@beats x.beats.json")
    check(probs and any("//@beats x.beats.json: no such file next to m.scene.js — `reely beats m.scene.js`" in x for x in probs), f"//@beats without its file: {probs}")
    html, probs = build(MUSIC_FILE, extra=beat_files())
    check(probs == ["beta saw //@beats x.beats.json in env.meta"], f"//@beats reaches Reel.validate's env.meta: {probs}")
with modules({}):
    html, probs = build(MUSIC_FILE, extra=beat_files())
    check(probs is None and page_meta(html).get("beats") == "x.beats.json", f"//@beats in __VIDEO_META__: {probs or page_meta(html)}")
    _, probs = build("//@beats")
    check(probs and "//@beats needs the name of a beat grid manifest next to the scene file, e.g. //@beats m.beats.json" in probs[0], f"an empty //@beats: {probs}")
    _, probs = build("//@beat x.beats.json")
    check(probs and probs[0].startswith("unknown meta key //@beat (known: ") and "beats" in probs[0], f"a misspelt key still names the known ones: {probs}")

# ── the catalog refuses a module it cannot document ──
for files, want in (({"q.js": "Reel.extend({ id: 'quiet' });"}, "modules/q.js: Reel.extend({ id: 'quiet' }) has no `about`"),
                    ({"n.js": "// a helper that registers nothing"}, "modules/n.js registers no extension")):
    with modules(files):
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            try:
                reely.modules_md(reely.read_catalog()["modules"])
                code = 0
            except SystemExit as e:
                code = e.code
        check(code not in (0, None) and want in err.getvalue(), f"the catalog should refuse {list(files)}: exit {code}, {err.getvalue().strip()[:200]}")
with modules({}):
    md = reely.modules_md(reely.read_catalog()["modules"])
    check("No engine module is registered in this build yet: `modules/` holds none." in md, f"the catalog without modules: {md[-2:]}")

# ── every generated table row has as many cells as its header: a `|` in the text is escaped (the egg and chick rows) ──
check(reely.md_cell("pip: true | time\nor @word") == "pip: true \\| time or @word" and reely.md_cell("a \\| b") == "a \\| b",
      f"md_cell escapes a bare pipe once and joins lines: {reely.md_cell('pip: true | time')!r}")
cells = lambda row: len(re.findall(r"(?<!\\)\|", row))  # noqa: E731
want, bad = None, []
for row in reely.catalog_md().split("\n"):
    if not row.startswith("|"):
        want = None
    elif want is None:
        want = cells(row)
    elif cells(row) != want:
        bad.append(row[:120])
check(not bad, f"generated table rows with a stray `|`: {bad}")
check(any(r.startswith("| `egg` |") and "pip: true \\| time \\| @word" in r for r in reely.catalog_md().split("\n")), "the egg row of the realistic catalog escapes its pipes")

sys.exit(1 if failures else 0)
