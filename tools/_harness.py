#!/usr/bin/env python3
"""
_harness.py — what a browser test gets: build a scene file, open it the way the recorder does, and measure the result.

A browser test is tests/browser/<name>.py with one function:

    def run(h):
        p = h.open("tests/smoke.scene.js")            # build into a temp folder + open in capture mode (record.py's page)
        a, b = p.pixels(0.0), p.pixels(1.5)           # numpy uint8 [1920, 1080, 4], frame-exact (window.seek)
        h.check((a != b).any(), "nothing moved between 0 s and 1.5 s")
        items = p.layout(2.0)["items"]                # what the layout QA sees at t (player.layout)
        sr, x = p.audio()                             # the offline bounce: float32 [n, channels] in −1…1
        h.near(p.duration, 9.2, 0.05, "duration")
        p.save(1.5, h.out("frame.png"))               # artefacts land in out/selftest/<test>/ — kept when the test fails

`reely selftest` runs every tests/browser/*.py (a file that sets SLOW = True only with --slow; none with --quick). A test
fails when `run` raises, returns a non-empty list of lines, or any h.check / h.near / h.equal did not hold. Tests share
one browser; every `h.open` is a fresh page. Nothing here knows about any feature: tests use `p.eval(js, arg)` for the rest.
"""
import base64
import hashlib
import io
import shutil
import sys
import tempfile
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

PIXELS_JS = """t => { const c = document.getElementById('rl-stage'); if (t !== null) window.seek(t);
  const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = '';
  for (let k = 0; k < px.length; k += 0x8000) s += String.fromCharCode.apply(null, px.subarray(k, k + 0x8000));
  return { w: c.width, h: c.height, data: btoa(s) }; }"""
HASH_JS = """async t => { const c = document.getElementById('rl-stage'); if (t !== null) window.seek(t);
  const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', px)), x => x.toString(16).padStart(2, '0')).join(''); }"""


class Player:
    """One page showing one built video in capture mode. `page` is the Playwright page for anything not wrapped here."""

    def __init__(self, page, errors, html):
        self.page, self.errors, self.html = page, errors, Path(html)
        info = page.evaluate("({ starts: Array.from(player.sceneStarts), duration: player.duration, w: player.width, h: player.height })")
        self.starts, self.duration, self.width, self.height = info["starts"], info["duration"], info["w"], info["h"]

    def eval(self, js, arg=None):
        """Run JavaScript in the page (an expression or a function taking `arg`)."""
        return self.page.evaluate(js, arg) if arg is not None else self.page.evaluate(js)

    def at(self, spec):
        """Global seconds of a time: a number, or 'scene:local' with a 1-based scene ('3:1.5')."""
        if isinstance(spec, (int, float)):
            return float(spec)
        scene, _, local = str(spec).partition(":")
        return self.starts[int(scene) - 1] + float(local or 0)

    def pixels(self, t=None):
        """The stage canvas at t (None: as it is now) → numpy uint8 [height, width, 4] RGBA."""
        import numpy as np
        r = self.page.evaluate(PIXELS_JS, None if t is None else self.at(t))
        return np.frombuffer(base64.b64decode(r["data"]), dtype=np.uint8).reshape(r["h"], r["w"], 4)

    def luma(self, t=None):
        """Rec. 709 luma of the frame at t → float32 [height, width], 0…255."""
        import numpy as np
        px = self.pixels(t).astype(np.float32)
        return 0.2126 * px[..., 0] + 0.7152 * px[..., 1] + 0.0722 * px[..., 2]

    def hash(self, t=None):
        """SHA-256 of the frame's RGBA bytes at t — equal hashes are equal frames."""
        return self.page.evaluate(HASH_JS, None if t is None else self.at(t))

    def image(self, t=None):
        from PIL import Image
        return Image.fromarray(self.pixels(t), "RGBA").convert("RGB")

    def save(self, t, path):
        """Write the frame at t as a PNG (or JPEG, by extension) → the path."""
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        self.image(t).save(path)
        return path

    def strip(self, times, path, height=480):
        """Several frames side by side in one picture — the quickest way to look at motion. → the path."""
        from PIL import Image
        shots = [self.image(t) for t in times]
        w = round(height * self.width / self.height)
        sheet = Image.new("RGB", (w * len(shots), height), "#111")
        for i, im in enumerate(shots):
            sheet.paste(im.resize((w, height), Image.LANCZOS), (i * w, 0))
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(path)
        return path

    def layout(self, t):
        """What the layout QA is told at t: { scene, local, safe, zones, items: [{ kind, x, y, w, h, … }] }."""
        return self.page.evaluate("t => player.layout(t)", self.at(t))

    def audio_bytes(self, options=None):
        """The offline bounce as record.py takes it → (stats, WAV bytes). `options` are merged into Reel.audio.bounce's."""
        stats = self.page.evaluate("o => Reel.audio.bounce(Object.assign({ sampleRate: 48000 }, o || {}))", options or {})
        size, data = 1 << 20, bytearray()
        for i in range((stats["bytes"] + size - 1) // size):
            data += base64.b64decode(self.page.evaluate("([i, s]) => Reel.audio.wavChunk(i, s)", [i, size]))
        return stats, bytes(data)

    def audio(self, options=None):
        """The offline bounce → (sample rate, float32 [n, channels] in −1…1). The stats of the bounce are in `self.audio_stats`."""
        self.audio_stats, data = self.audio_bytes(options)
        return read_wav(data)

    def close(self):
        try:
            self.page.close()
        except Exception:  # noqa: BLE001
            pass


def read_wav(data):
    """16-bit PCM WAV bytes (or a path) → (sample rate, float32 [n, channels] in −1…1)."""
    import numpy as np
    with wave.open(io.BytesIO(data) if isinstance(data, (bytes, bytearray)) else str(data), "rb") as w:
        sr, ch, width, n = w.getframerate(), w.getnchannels(), w.getsampwidth(), w.getnframes()
        raw = w.readframes(n)
    if width != 2:
        raise ValueError(f"expected a 16-bit WAV, got {8 * width}-bit")
    return sr, (np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0).reshape(-1, ch)


def rms_db(x):
    """RMS level of samples in dBFS (−inf for silence)."""
    import numpy as np
    v = float(np.sqrt(np.mean(np.square(x, dtype=np.float64)))) if len(x) else 0.0
    return 20 * np.log10(v) if v > 0 else float("-inf")


class Harness:
    """Handed to a browser test as `h`. One per test; the browser is shared between tests."""

    def __init__(self, browser, name, keep_dir=None):
        import build as builder
        import record
        self.builder, self.record, self.browser, self.name = builder, record, browser, name
        self.failures, self.players = [], []
        self.tmp = Path(tempfile.mkdtemp(prefix=f"reely-test-{name}-"))
        self.keep = Path(keep_dir) if keep_dir else ROOT / "out" / "selftest" / name
        self.root = ROOT

    # ── building and opening ──
    def build(self, scene, style=None, name=None, **options):
        """Bundle a scene file into this test's temp folder → the html path. Raises build.BuildError with the problems."""
        scene = Path(scene) if Path(scene).is_absolute() else ROOT / scene
        name = name or (scene.name.replace(".scene.js", "") + (f"_{style}" if style else "") + f"_{len(list(self.tmp.iterdir()))}")
        return self.builder.build(scene, style, name=name, out_dir=self.tmp, quiet=True, **options)

    def problems(self, scene, **options):
        """The build problems of a scene file as a list of lines ([] when it builds)."""
        try:
            self.build(scene, **options)
            return []
        except self.builder.BuildError as e:
            return list(e.args[0]) if isinstance(e.args[0], list) else [str(e.args[0])]

    def scene(self, source, name="inline"):
        """Write scene source text into the temp folder (for a test that generates its fixture) → the path."""
        path = self.tmp / f"{name}.scene.js"
        path.write_text(source, encoding="utf-8")
        return path

    def open(self, scene_or_html, style=None, stage3d="auto", query="", **options):
        """Build (unless given an .html) and open in capture mode → Player. `query` is appended to the page URL ('&proxy=0.5')."""
        html = Path(scene_or_html)
        if html.suffix != ".html":
            html = self.build(scene_or_html, style, **options)
        if query:
            fw, fh = self.record.frame_of(html)
            page = self.browser.new_page(viewport={"width": fw, "height": fh}, device_scale_factor=1)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.goto(Path(html).resolve().as_uri() + "?capture=1" + ("" if stage3d == "auto" else f"&stage3d={stage3d}") + query)
            page.wait_for_function("window.__ready === true || !!window.__error", timeout=180_000)
            err = page.evaluate("window.__error || null")
            if err:
                raise RuntimeError(f"player failed to boot: {err}")
        else:
            page, errors = self.record.open_player(self.browser, html, stage3d)
        p = Player(page, errors, html)
        self.players.append(p)
        return p

    def fresh_browser(self):
        """A second browser process (close it yourself) — for proving that two processes agree."""
        return self.record.launch(self._pw) if getattr(self, "_pw", None) else None

    # ── judging ──
    def check(self, ok, message):
        """Record a failure line unless `ok`. → bool(ok), so a test can stop early on a broken precondition."""
        if not ok:
            self.failures.append(str(message))
        return bool(ok)

    def near(self, got, want, tol, what):
        return self.check(got is not None and abs(got - want) <= tol, f"{what}: {got if got is None else round(got, 6)} — expected {want} ± {tol}")

    def equal(self, got, want, what):
        return self.check(got == want, f"{what}: {str(got)[:200]!r} — expected {str(want)[:200]!r}")

    def out(self, filename):
        """A path under out/selftest/<test>/ for a picture or a report worth keeping."""
        self.keep.mkdir(parents=True, exist_ok=True)
        return self.keep / filename

    def digest(self, data):
        return hashlib.sha256(data).hexdigest()

    def done(self):
        for p in self.players:
            if p.errors:
                self.failures.append(f"page error in {p.html.name}: {p.errors[0][:300]}")
            p.close()
        shutil.rmtree(self.tmp, ignore_errors=True)
        return self.failures


def run_tests(files, chrome=None, say=lambda s: None):
    """Run browser test files in one browser → rows (group, name, passed, detail) for selftest's table."""
    import importlib.util
    import time
    import traceback
    rows = []
    if not files:
        return rows
    from playwright.sync_api import sync_playwright
    import record
    with sync_playwright() as pw:
        browser = record.launch(pw, chrome)
        for f in files:
            t0, h = time.time(), None
            try:
                spec = importlib.util.spec_from_file_location(f"reely_browser_test_{f.stem}", f)
                mod = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(mod)
                h = Harness(browser, f.stem)
                h._pw = pw
                more = mod.run(h) or []
                bad = h.done() + [str(x) for x in more]
            except Exception as e:  # noqa: BLE001 - a crashing test is a failing test, with where it crashed
                tb = traceback.extract_tb(e.__traceback__)
                where = next((f"{Path(x.filename).name}:{x.lineno}" for x in reversed(tb) if Path(x.filename).resolve() == f.resolve()), "")
                msg = e.args[0] if isinstance(e.args[0] if e.args else None, list) else [f"{type(e).__name__}: {str(e).splitlines()[0] if str(e) else ''}"]
                bad = (h.done() if h else []) + [f"{m}" + (f"  ({where})" if where else "") for m in msg[:6]]
            secs = time.time() - t0
            rows.append(("browser", f.name, not bad, f"{secs:.1f}s" if not bad else "\n".join(f"✗ {b}" for b in bad[:12]) + f"\nartefacts (if any): out/selftest/{f.stem}/", secs))
            say(rows[-1])
        browser.close()
    return rows
