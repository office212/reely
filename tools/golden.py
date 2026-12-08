#!/usr/bin/env python3
"""
golden.py — `reely golden`: the renderer's regression baseline. Same code in → the same pixels and the same sound out.

    reely golden save                          render every target, write the baseline
    reely golden save --frames                 …and keep a 270×480 JPEG of every sample beside it (for --diff-dir later)
    reely golden check                         render again and compare: a line per difference, a table per target, exit 1 on any
    reely golden check --quick                 2D targets only, audio of ice and sky only — well under a minute
    reely golden check --allow 'sky@retro' 'tests/*'     differences in these targets are expected: printed, never failed
    reely golden check --diff-dir out/golden/diff        baseline | now | where it changed — one PNG per changed frame
    reely golden check ice 'sky@*'             only these targets (names or globs; put them before --allow)
    reely golden against main                  what did my working tree change since <git-ref>? (temporary git worktree)
    reely golden save --update 'sky@retro'     accept an intended change: re-render these targets into the existing baseline
    reely golden save --lock --out ref.json    a reference baseline: later saves refuse to overwrite it (--unlock does)
    reely golden list                          the targets and the frames each one samples

The baseline is out/golden/baseline.json, or the file $REELY_GOLDEN names (`save --out`, `check --baseline` override both).

TARGETS
  ice, sky, salt, …        every videos/*.scene.js as authored
  sky@neon, sky@retro, …   videos/sky.scene.js rebuilt in every other style (build.py's --style; `sky` itself is its own style)
  tests/smoke, …           every tests/*.scene.js fixture
Each is built into a private temporary folder, so out/<name>/ of a normal run is never touched. A target that does not
build is recorded as such (a fixture may be meant to fail); it is a difference only when that changes.

SAMPLES  A 2D style gets, per scene: its very first frame (scene-local t = 0), 0.45 s (inside the transition), 45 % of
the scene and its end − 0.05 s; plus `video:first` — the frame the page boots on, before any seek — and `video:last`,
the last frame of the video (duration − 1/24 s). A 3D / WebGL style (its module says `gpu: true` or requires three:
realistic, three3d, space) costs up to two seconds per frame: it gets the boot frame, the opening transition (scene 1
+ 0.45 s) and one frame per scene (45 %), and --quick skips it entirely. A sample is the SHA-256 of the 1080×1920 RGBA
pixels of the stage canvas, read the way record.py reads them (its ?capture=1 page, window.seek(t), getImageData;
realistic at the `full` tier record.py records with). Beside the hash goes a signature — the sum of R+G+B in every
20×20 px cell, 54×96 cells — so a changed frame can be described: the mean absolute difference (0…255; measured on the
cell sums, so a lower bound) and the box that changed, in frame coordinates.

AUDIO  For the authored videos and the fixtures (--quick: ice and sky) the offline bounce is taken exactly as record.py
takes it (Reel.audio.bounce, then wavChunk). Its bytes are NOT bit-stable: Chromium sums the inputs of an audio node in
an order that changes from render to render, float addition is not associative, and about one sample in a thousand of
the 16-bit file lands one step away — never more than one. So the SHA-256 is stored (equal hashes prove sameness) and
the comparison is a signature that this noise cannot move but a real change does: for every 10 ms window and channel,
the sum of |sample| (the level) and the sum of the samples under a fixed pattern of signs (the waveform: a shift, a
flipped phase, another filter), both as exact integers in 16-bit steps. The noise moves a sample by one step before the
compressor and the limiter, whose gain then follows it (measured: up to 0.007 dB on a single window), so a window sum
may be off by its number of samples plus 0.4 % of its level (0.035 dB); anything further is a difference. Duration,
event count and tempo must be equal; integrated loudness and true peak may wander by 0.03. (A baseline saved before this signature existed has only a 100 ms / 0.1 dB loudness envelope: it is
compared by that, and `check` says so.)

BROWSER  --chrome, else $REELY_CHROME when it names a file, else whatever record.py's launch finds (Playwright's own
Chromium, then the system ones). $REELY_CHROME goes first here because a failed attempt to launch Playwright's own
build leaves two empty folders in the temporary directory, every time.

STABILITY  `save` renders everything twice — each pass in a fresh page, the second in reverse order — and marks a
sample whose two hashes disagree as unstable (from then on it is compared by signature, with a tolerance), and says so.

NaN  A GPU style's sample also counts the pixels of the NaN mark — exact magenta, which the realistic style's final pass
paints where the light is not a number (record.py's frame guard, stage 11) — and a sample with any fails its target. The
fixture tests/bases.scene.js puts one face of every character base (Vitruvian, MakeHuman, sculpted, stylized) in every run.

MACHINES  A baseline belongs to one browser build on one machine: it records the Chromium version, the GL renderer
string and the platform, and `check` refuses to compare against a baseline made with another (--force compares anyway).

Exit codes: 0 nothing unexpected · 1 differences, or a target that failed to render · 2 cannot run (no baseline,
another machine, bad arguments). Targets and samples the baseline does not know are reported, not failed
(--strict-new fails them). `check` also writes out/golden/check.latest.json with every difference as data.
"""
import argparse
import base64
import fnmatch
import hashlib
import io
import json
import multiprocessing as mp
import os
import platform
import re
import shutil
import signal
import struct
import subprocess
import sys
import tempfile
import threading
import time
import zlib
from pathlib import Path

HELP = "regression baseline of every frame and audio bounce: save | check | against <git-ref> | list"

HERE = Path(__file__).resolve().parent.parent  # the repo this tool lives in
ROOT = HERE  # the tree whose renderer is measured; --root points it at another checkout (`golden against`)
FORMAT = "reely-golden/1"
W, H = 1080, 1920
CELL = 20  # the signature's cell edge in px: 54 × 96 cells
FRAME_W, FRAME_H = 270, 480  # the JPEG kept per sample with --frames
MATRIX = "sky.scene.js"  # the style-agnostic video that is rebuilt in every style
QUICK_AUDIO = ("ice", "sky")
MAX_WORKERS = 3  # browsers at most: the machines this runs on have four cores
STALL_AFTER = 900  # seconds without a finished target before the run gives up (a 3D target on a slow CPU takes a minute or two)
ENV_STEP_DB, LOUD_TOL = 0.1, 0.03  # audio: the envelope's rounding step; what loudness and true peak may wander by between two bounces
FINE_REL = 0.004  # audio: what a 10 ms window's sums may differ by relative to its level (0.035 dB): the bounce's noise passes through the compressor and limiter, whose gain follows it — measured up to 0.007 dB on single windows
FINE_PER_SECOND = 100  # audio: windows per second of the fine signature (10 ms each)
LABEL = {"first": "first frame of the scene", "trans": "0.45 s in: mid-transition", "mid": "45 % of the scene", "end": "end of the scene − 0.05 s"}

# One sample, read the way record.py's CAPTURE_JS reads a frame: seek, then the stage canvas's own pixels. t = null keeps
# the frame the page booted on. Returns the SHA-256 of the RGBA bytes and the cell sums (R+G+B per cell, uint32 LE).
# A GPU style's sample also counts its NaN marks (record.GUARD_FN, filled in below): a pixel whose light was not a
# number fails the target, in `save` and in `check` alike.
SAMPLE_JS = """async ([t, cell, gpu]) => {
  const c = document.getElementById('rl-stage'), ctx = c.getContext('2d');
  if (c.width !== player.width || c.height !== player.height) throw new Error(`stage canvas is ${c.width}×${c.height}, expected ${player.width}×${player.height}`);
  if (t !== null) window.seek(t);                       // frame-exact: time is the only input
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', px)), x => x.toString(16).padStart(2, '0')).join('');
  const sw = Math.floor(c.width / cell), sig = new Uint32Array(sw * Math.floor(c.height / cell));
  for (let y = 0, i = 0; y < c.height; y++) {
    const row = Math.floor(y / cell) * sw;
    for (let x = 0; x < c.width; x++, i += 4) sig[row + Math.floor(x / cell)] += px[i] + px[i + 1] + px[i + 2];
  }
  const u = new Uint8Array(sig.buffer);
  let s = '';
  for (let k = 0; k < u.length; k += 0x8000) s += String.fromCharCode.apply(null, u.subarray(k, k + 0x8000));
  return { hash, sig: btoa(s), w: c.width, h: c.height, nan: gpu ? (GUARD)(px, c.width, c.height, true)[3] : 0 };
}"""
# The frame on the stage right now as a small JPEG (base64) — for people, never for comparing.
FRAME_JS = """([w, h]) => { const s = document.createElement('canvas'); s.width = w; s.height = h; const x = s.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.drawImage(document.getElementById('rl-stage'), 0, 0, w, h); return s.toDataURL('image/jpeg', 0.86).split(',')[1]; }"""


def say(msg=""):
    print(msg, flush=True)


def tint(code, text):
    ok = sys.stdout.isatty() and not os.environ.get("NO_COLOR") and (os.name != "nt" or os.environ.get("WT_SESSION") or os.environ.get("TERM"))
    return f"\033[{code}m{text}\033[0m" if ok else text


class Stop(Exception):
    """Cannot run: reported in one line, exit code 2."""


def tree(root=None):
    """(build, record) of the tree being measured — imported late, so --root can point at another checkout first."""
    root = Path(root or ROOT).resolve()
    if sys.path[:1] != [str(root)]:
        sys.path.insert(0, str(root))
    import build
    import record
    if Path(build.__file__).resolve().parent != root:
        raise Stop(f"build.py is already loaded from {Path(build.__file__).parent}, not {root} — run tools/golden.py directly to use --root")
    return build, record


def stem(path):
    return re.sub(r"\.scene$", "", Path(path).stem)


def safe(name):
    return re.sub(r"[^\w.-]+", "_", name)


# ══════════════════════════ what is covered ═════════════════════════════════
def find_targets(root, builder, quick=False, only=()):
    """Everything the baseline covers, in a fixed order: [{name, scene, style, heavy, audio}]."""
    def heavy_style(style):  # a 3D / WebGL style: seconds per frame on a CPU
        try:
            info = builder.regex_probe((root / "styles" / f"{style}.js").read_text(encoding="utf-8"))
        except (OSError, builder.BuildError):
            return False
        return bool(info.get("gpu")) or "three" in info.get("requires", [])

    styles = {s: heavy_style(s) for s in builder.style_names()}
    style_of = lambda f: builder.parse_meta(f.read_text(encoding="utf-8")).get("style", "")  # noqa: E731
    out = []

    def add(name, scene, style, used, audio):
        heavy = styles.get(used, False)
        out.append({"name": name, "scene": scene, "style": style, "heavy": heavy, "audio": audio and (not quick or name in QUICK_AUDIO)})

    for f in sorted((root / "videos").glob("*.scene.js")):
        add(stem(f), f"videos/{f.name}", None, style_of(f), True)
    sky = root / "videos" / MATRIX
    if sky.is_file():
        for s in styles:
            if s != style_of(sky):  # `sky` as authored already is sky in its own style
                add(f"{stem(sky)}@{s}", f"videos/{MATRIX}", s, s, False)
    for f in sorted((root / "tests").glob("*.scene.js")):
        add(f"tests/{stem(f)}", f"tests/{f.name}", None, style_of(f), True)
    if quick:
        out = [t for t in out if not t["heavy"]]
    return [t for t in out if matches(t["name"], only)] if only else out


def matches(name, globs):
    return any(fnmatch.fnmatchcase(name, g) for g in globs)


def plan(starts, duration, heavy):
    """The frames of one target: [(key, scene (1-based), t or None for the boot frame)], in the order they are rendered."""
    n = len(starts) - 1
    span = lambda s: starts[s + 1] - starts[s]  # noqa: E731
    at = {"first": lambda s: starts[s], "trans": lambda s: starts[s] + 0.45, "mid": lambda s: starts[s] + 0.45 * span(s), "end": lambda s: starts[s + 1] - 0.05}
    out = [("video:first", 1, None)]
    if heavy:  # the opening transition, then every scene once, where its blocks and its shot are both on screen
        return out + [("s01:trans", 1, at["trans"](0))] + [(f"s{s + 1:02d}:mid", s + 1, at["mid"](s)) for s in range(n)]
    for s in range(n):
        out += [(f"s{s + 1:02d}:{what}", s + 1, at[what](s)) for what in ("first", "trans", "mid", "end")]
    return out + [("video:last", n, duration - 1 / 24)]


def label(key):
    return {"video:first": "the boot frame", "video:last": "last frame of the video", "audio": "audio"}.get(key) or LABEL[key.split(":")[1]]


# ══════════════════════════ signatures ══════════════════════════════════════
def pack(raw, width=4):
    """Bytes of a little-endian integer array → a short string: byte planes together (they compress far better), zlib, base64."""
    return base64.b64encode(zlib.compress(b"".join(raw[k::width] for k in range(width)), 9)).decode("ascii")


def unpack(text, dtype, width):
    import numpy as np
    raw = zlib.decompress(base64.b64decode(text))
    n = len(raw) // width
    return np.frombuffer(b"".join(raw[k * n:(k + 1) * n] for k in range(width)), dtype=np.uint8).reshape(width, n).T.copy().view(dtype).reshape(-1)


def frame_size(s):
    """A sample's frame (w, h): a //@aspect 16:9 or 1:1 target carries its own; every other one is 1080×1920."""
    return tuple(s.get("frame") or (W, H)) if isinstance(s, dict) else (W, H)


def frame_diff(a, b, size=(W, H)):
    """How different two frames are, from their cell sums: (mean absolute difference 0…255, changed box (x, y, w, h) or None)."""
    import numpy as np
    fw, fh = size
    x, y = unpack(a, "<u4", 4).astype(np.int64), unpack(b, "<u4", 4).astype(np.int64)
    if x.shape != y.shape:
        return 255.0, (0, 0, fw, fh)
    d = np.abs(x - y).reshape(fh // CELL, fw // CELL)
    if not d.any():
        return 0.0, None  # the hashes differ, the cell sums do not: the change cancels out inside every cell
    ys, xs = np.nonzero(d)
    return float(d.sum()) / (3 * fw * fh), (int(xs.min()) * CELL, int(ys.min()) * CELL, int(xs.max() - xs.min() + 1) * CELL, int(ys.max() - ys.min() + 1) * CELL)


def envelope(wav):
    """A 16-bit WAV → (RMS of every 100 ms window per channel in tenths of a dB, int16 [windows × channels], channels). Silence is −120.0 dB."""
    import numpy as np
    ch, sr = struct.unpack_from("<HI", wav, 22)
    x = np.frombuffer(wav, dtype="<i2", offset=44, count=(len(wav) - 44) // 2 // ch * ch).astype(np.float64).reshape(-1, ch) / 32768.0
    win = max(1, sr // 10)
    pad = (-len(x)) % win
    e = np.concatenate([x * x, np.full((pad, ch), np.nan)]).reshape(-1, win, ch)
    db = 10 * np.log10(np.maximum(np.nanmean(e, axis=1), 1e-12))  # the last window may be short: it is averaged over what it has
    return np.round(db * 10).astype("<i2"), ch


def signs(n):
    """A fixed pattern of n signs (+1 / −1) from a small generator of its own, so it is the same on every machine and library version."""
    import numpy as np
    out, x = [], 0x2545F491
    for _ in range(n):
        x = (1103515245 * x + 12345) & 0x7FFFFFFF
        out.append(1 if (x >> 16) & 1 else -1)
    return np.array(out, dtype=np.int64)


def fine(wav):
    """
    A 16-bit WAV → (signature, samples per window). The signature is int32 [2, windows, channels]: for every 10 ms window
    and channel, the sum of |sample| (how loud) and the sum of the samples under a fixed sign pattern (which waveform) —
    exact integers in 16-bit steps, so two bounces of the same sound differ by at most one per sample of the window.
    """
    import numpy as np
    ch, sr = struct.unpack_from("<HI", wav, 22)
    x = np.frombuffer(wav, dtype="<i2", offset=44, count=(len(wav) - 44) // 2 // ch * ch).astype(np.int64).reshape(-1, ch)
    win = max(1, sr // FINE_PER_SECOND)
    x = np.concatenate([x, np.zeros(((-len(x)) % win, ch), dtype=np.int64)]).reshape(-1, win, ch)  # the last window is filled with silence
    return np.stack([np.abs(x).sum(axis=1), (x * signs(win)[None, :, None]).sum(axis=1)]).astype("<i4"), win


def audio_mode(a, b):
    """How two bounces can be compared: by the fine signature when both carry it, else by the older loudness envelope."""
    return "fine" if a.get("fine") and b.get("fine") else "envelope"


def audio_diff(a, b, tol_steps=1):
    """What differs between two bounces, as text — or None when they are the same sound (see AUDIO in the module docstring)."""
    import numpy as np
    if a["sha256"] == b["sha256"]:
        return None
    out = []
    if a["bytes"] != b["bytes"] or abs(a["duration"] - b["duration"]) > 1e-6:
        out.append(f"length {a['duration']:.3f} → {b['duration']:.3f} s")
    for k, unit in (("events", " events"), ("tempo", " bpm")):
        if a.get(k) != b.get(k):
            out.append(f"{a.get(k)} → {b.get(k)}{unit}")
    for k, unit in (("lufs", "LUFS"), ("truePeakDb", "dBTP")):
        x, y = a.get(k), b.get(k)
        if (x is None) != (y is None) or (x is not None and abs(x - y) > LOUD_TOL):
            out.append(f"{x} → {y} {unit}")
    if audio_mode(a, b) == "fine":
        x, y = unpack(a["fine"], "<i4", 4).astype(np.int64), unpack(b["fine"], "<i4", 4).astype(np.int64)
        ch, win, sr = a.get("channels") or 2, a.get("fineWindow") or 480, a.get("sampleRate") or 48000
        if x.shape != y.shape or a.get("channels") != b.get("channels") or a.get("fineWindow") != b.get("fineWindow"):
            out.append(f"{len(x) // (2 * ch)} → {len(y) // (2 * max(1, b.get('channels') or 2))} windows of {1000 // FINE_PER_SECOND} ms")
            return " · ".join(out)
        x, y = x.reshape(2, -1, ch), y.reshape(2, -1, ch)
        tol = tol_steps * (win + FINE_REL * np.maximum(x[0], y[0]))  # per window and channel: one step per sample, plus a share of the level (see AUDIO)
        bad = np.nonzero((np.abs(x - y) > tol[None]).any(axis=(0, 2)))[0]
        if len(bad):
            db = 20 * np.log10((y[0, bad].sum(axis=1) + 1.0) / (x[0, bad].sum(axis=1) + 1.0))  # the level change of each differing window
            k = int(np.argmax(np.abs(db)))
            num = lambda v: f"{v:+.2f}" if abs(v) >= 0.095 else f"{v:+.4f}"  # noqa: E731
            at = lambda i: f"{i * win / sr:.2f}"  # noqa: E731
            level = f"worst at t={at(bad[k])}s: level {num(db[k])} dB" if abs(db[k]) >= 0.00005 else "the level is the same, the waveform is not"
            out.append(f"the sound differs in {len(bad)} of {x.shape[1]} windows of {1000 // FINE_PER_SECOND} ms · t={at(bad[0])}…{at(bad[-1] + 1)}s · {level}")
        return " · ".join(out) or None
    x, y = unpack(a["env"], "<i2", 2).astype(np.int32), unpack(b["env"], "<i2", 2).astype(np.int32)
    if x.shape != y.shape or a.get("channels") != b.get("channels"):
        out.append(f"{len(x) // max(1, a.get('channels') or 2)} → {len(y) // max(1, b.get('channels') or 2)} envelope windows")
    else:
        d = np.abs(x - y).reshape(-1, a.get("channels") or 2).max(axis=1)
        bad = np.nonzero(d > tol_steps)[0]
        if len(bad):
            worst = int(bad[np.argmax(d[bad])])
            out.append(f"the level differs in {len(bad)} of {len(d)} windows of 100 ms · first at t={bad[0] / 10:.1f}s · worst {d[worst] / 10:.1f} dB at t={worst / 10:.1f}s")
    return " · ".join(out) or None


# ══════════════════════════ rendering ═══════════════════════════════════════
def bounce(page):
    """The soundtrack exactly as record.py's worker takes it: the page's own offline bounce, pulled out as WAV in chunks."""
    stats = page.evaluate("Reel.audio.bounce({ sampleRate: 48000 })")
    size, data = 1 << 20, bytearray()
    for i in range((stats["bytes"] + size - 1) // size):
        data += base64.b64decode(page.evaluate("([i, s]) => Reel.audio.wavChunk(i, s)", [i, size]))
    env, ch = envelope(bytes(data))
    sig, win = fine(bytes(data))
    num = lambda v: round(v, 2) if isinstance(v, (int, float)) and abs(v) != float("inf") and v == v else None  # noqa: E731  (a silent video measures −∞)
    return {"sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data), "duration": round(stats["duration"], 6), "sampleRate": stats["sampleRate"], "channels": ch,
            "lufs": num(stats.get("lufs")), "truePeakDb": num(stats.get("truePeakDb")), "events": stats.get("events"), "tempo": num(stats.get("tempo")),
            "windows": len(env), "env": pack(env.tobytes(), 2), "fineWindow": win, "fine": pack(sig.tobytes(), 4)}


def shoot(builder, record, browser, root, out_dir, job):
    """Build one target and take its samples (and its audio bounce). Never raises: a failure is part of the result."""
    t0 = time.time()
    res = {"scene": job["scene"], "style": job["style"], "heavy": job["heavy"], "samples": {}}
    page = None
    out_dir = out_dir / f"pass{job['pass'] + 1}"  # a folder per pass: two browsers may be on the same target at once (one pass each), and a build is not written atomically
    try:
        try:
            html = builder.build(root / job["scene"], job["style"], name=safe(job["name"]), out_dir=out_dir, quiet=True)
        except builder.BuildError as e:
            raise RuntimeError("build: " + "; ".join(e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])])) from None
        meta = record.read_meta(html)
        style = meta.get("style")
        fw, fh = {"16:9": (1920, 1080), "1:1": (1080, 1080)}.get(meta.get("aspect"), (W, H))  # //@aspect
        stage3d = "full" if style == "realistic" else "auto"  # what record.py records a realistic video with
        guard = getattr(record, "GUARD_FN", None)  # `against <ref>` runs this file over an older record.py: no guard there
        js = SAMPLE_JS.replace("(GUARD)", "(" + guard + ")" if guard else "(() => [0, 0, 0, 0])")
        page, errors = record.open_player(browser, html, stage3d)
        info = page.evaluate("({ starts: Array.from(player.sceneStarts), duration: player.duration })")
        res.update(scenes=len(info["starts"]) - 1, duration=round(info["duration"], 6))
        frames = plan(info["starts"], info["duration"], job["heavy"])
        for key, scene, t in frames[:1] + (frames[:0:-1] if job.get("reverse") else frames[1:]):  # the boot frame exists only before the first seek
            r = page.evaluate(js, [t, CELL, style in getattr(record, "GPU_STYLES", ())])
            if (r["w"], r["h"]) != (fw, fh):
                raise RuntimeError(f"the stage is {r['w']}×{r['h']}, not {fw}×{fh}")
            if r["nan"]:
                raise RuntimeError(f"{key} (t={t:.2f}s): {r['nan']} pixel(s) whose light is not a number (the NaN mark, record.py's frame guard)")
            s = res["samples"][key] = {"scene": scene, "t": round(t or 0.0, 6), "hash": r["hash"], "sig": pack(base64.b64decode(r["sig"]))}
            if (fw, fh) != (W, H):
                s["frame"] = [fw, fh]  # only a non-vertical target says so: a 9:16 baseline is byte for byte what it was
            if job["frames"] == "all" or (job["frames"] == "changed" and job["known"].get(key) not in (None, r["hash"])):
                s["jpeg"] = page.evaluate(FRAME_JS, [FRAME_W, FRAME_H] if (fw, fh) == (W, H) else [FRAME_H * fw // max(fw, fh), FRAME_H * fh // max(fw, fh)])
        if errors:
            raise RuntimeError("page error while rendering: " + errors[0])
        if job["audio"]:
            t1 = time.time()
            res["audio"] = bounce(page)
            res["audioSeconds"] = round(time.time() - t1, 2)
            if errors:
                raise RuntimeError("page error while bouncing the audio: " + errors[0])
    except Exception as e:  # noqa: BLE001 - one broken target must not hide the others
        res["error"] = (str(e) if isinstance(e, RuntimeError) else f"{type(e).__name__}: {e}").splitlines()[0].replace(str(out_dir), "<out>").replace(str(root), "<root>")
    finally:
        if page:
            try:
                page.close()
            except Exception:  # noqa: BLE001
                pass
    res["seconds"] = round(time.time() - t0, 2)
    return res


def worker(args):
    """One process = one browser, as in record.py. Takes targets off the shared list until it is empty."""
    root, out_dir, jobs, results, chrome = args
    parent = mp.parent_process()

    def orphaned():  # the parent was killed: nobody will read a result or clean up, and a put on the full pipe would hang for ever
        while parent.is_alive():
            time.sleep(1.0)
        shutil.rmtree(out_dir, ignore_errors=True)
        os._exit(3)  # the Playwright driver sees its pipe close and takes the browser down with it

    if parent is not None:
        threading.Thread(target=orphaned, daemon=True).start()
    try:
        from playwright.sync_api import sync_playwright
        builder, record = tree(root)
        with sync_playwright() as p:
            browser = record.launch(p, chrome)
            while True:
                job = jobs.get()
                if job is None:  # one of these per worker ends the list
                    break
                results.put(("target", job["name"], job["pass"], shoot(builder, record, browser, Path(root), Path(out_dir), job)))
            browser.close()
        results.put(("done", None, None, None))
    except BaseException as e:  # noqa: BLE001 - reported to the parent, which stops the run
        results.put(("error", f"{type(e).__name__}: {e}", None, None))


def capture(targets, workers, chrome=None, frames="none", known=None, passes=1, progress=True):
    """Render every target `passes` times with a small pool of browsers → [{name: result} per pass]."""
    ctx = mp.get_context("spawn")
    jobs, results = ctx.Queue(), ctx.Queue()
    order = sorted(targets, key=lambda t: (not t["heavy"], not t["audio"]))  # the slow ones first, so the browsers finish together
    for k in range(passes):
        for t in order:  # a later pass renders in reverse order, in a fresh page: it must agree with the first
            jobs.put(dict(t, **{"pass": k, "reverse": k % 2 == 1, "frames": frames if k == 0 else "none", "known": (known or {}).get(t["name"], {})}))
    n = max(1, min(workers, MAX_WORKERS, len(order) * passes))
    for _ in range(n):
        jobs.put(None)
    out, left, alive, last = [{} for _ in range(passes)], len(order) * passes, n, time.time()
    with tempfile.TemporaryDirectory(prefix="reely-golden-", ignore_cleanup_errors=True) as tmp:
        procs = [ctx.Process(target=worker, args=((str(ROOT), tmp, jobs, results, chrome),)) for _ in range(n)]
        for p in procs:
            p.start()
        try:
            while alive:
                try:
                    kind, name, k, res = results.get(timeout=1.0)
                except Exception:  # noqa: BLE001 - queue.Empty: are the workers still alive?
                    if any(p.exitcode not in (None, 0) for p in procs):
                        raise Stop("a browser process died unexpectedly") from None
                    if time.time() - last > STALL_AFTER:
                        raise Stop(f"no target finished for {STALL_AFTER // 60} minutes — a page is stuck") from None
                    continue
                last = time.time()
                if kind == "error":
                    raise Stop(f"a browser process failed: {name}")
                if kind == "done":
                    alive -= 1
                    continue
                out[k][name] = res
                left -= 1
                if progress:
                    mark = tint(31, "✗") if res.get("error") else tint(32, "✓")
                    say(f"  {mark} {name:<18} {len(res['samples']):3d} frames" + (f" + audio ({res['audioSeconds']:.1f}s)" if res.get("audio") else "")
                        + f"  {res['seconds']:5.1f}s" + (f"  pass {k + 1}" if passes > 1 else "") + (f"   {res['error']}" if res.get("error") else ""))
        except BaseException:  # a Stop, Ctrl-C, a signal: no browser may outlive the run, and nothing may wait for one
            for p in procs:
                p.terminate()  # its Playwright driver sees the pipe close and shuts the browser down
            for p in procs:
                p.join(5)
            for p in procs:
                if p.is_alive():
                    p.kill()
            for q in (jobs, results):
                q.cancel_join_thread()  # jobs nobody will take must not keep this process from exiting
            raise
        for p in procs:
            p.join()
    if left:
        raise Stop(f"{left} target(s) were never rendered")
    return out


def environment(chrome=None):
    """What the pixels depend on besides the code: the browser build, its rasteriser, the platform."""
    from playwright.sync_api import sync_playwright
    _, record = tree()
    with sync_playwright() as p:
        try:
            browser = record.launch(p, chrome)
        except (Exception, SystemExit) as e:  # noqa: BLE001 - no browser is "cannot run" (exit 2), never a traceback that reads like a difference
            raise Stop("no browser to render with — " + "\n  ".join((str(e).strip() or type(e).__name__).splitlines()[:6])) from None
        page = browser.new_page()
        env = {"chromium": browser.version, "renderer": page.evaluate(record.RENDERER_JS), "platform": f"{platform.system()} {platform.machine()}"}
        browser.close()
    return env


def sources(builder):
    """A short hash of every file the renderer is made of — so a check can say which of them changed since the baseline."""
    files = [ROOT / f for f in builder.CORE] + sorted((ROOT / "styles").glob("*.js")) + sorted((ROOT / "modules").glob("*.js")) + sorted((ROOT / "vendor").glob("*.js"))
    files += [ROOT / f for f in ("palettes.json", "fonts/fonts.json", "styles/styles.json", "build.py", "record.py")]
    return {str(f.relative_to(ROOT)): hashlib.sha1(f.read_bytes()).hexdigest()[:12] for f in files if f.is_file()}


def git_state():
    def git(*a):
        r = subprocess.run(["git", "-C", str(ROOT), *a], capture_output=True, text=True, encoding="utf-8", errors="replace")
        return r.stdout.rstrip("\n") if r.returncode == 0 else ""
    dirty = [ln[3:] for ln in git("status", "--porcelain").splitlines()]  # "XY path": two status letters and a space
    return {"commit": git("rev-parse", "--short", "HEAD"), "branch": git("rev-parse", "--abbrev-ref", "HEAD"), "dirty": dirty[:40]}


# ══════════════════════════ baseline files ══════════════════════════════════
def default_baseline():
    return Path(os.environ.get("REELY_GOLDEN") or HERE / "out" / "golden" / "baseline.json")


def frames_dir(baseline):
    return baseline.with_name(baseline.stem + ".frames")


def frame_file(folder, target, key):
    return folder / target / (key.replace(":", "-") + ".jpg")


def load(path):
    if not path.is_file():
        raise Stop(f"no baseline at {path} — make one with `reely golden save`" + ("" if os.environ.get("REELY_GOLDEN") else "  (or point $REELY_GOLDEN at one)"))
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except ValueError as e:
        raise Stop(f"{path} is not readable JSON: {e}") from None
    if data.get("format") != FORMAT:
        raise Stop(f"{path} is not a golden baseline (format {data.get('format')!r}, expected {FORMAT!r})")
    return data


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def counts(data):
    ts = data["targets"].values()
    return len(data["targets"]), sum(len(t["samples"]) for t in ts), sum(1 for t in ts if t.get("audio"))


def same_machine(a, b):
    return all(a.get(k) == b.get(k) for k in ("chromium", "renderer", "platform"))


def note(path, data):
    """The human-readable card that sits next to a baseline."""
    n_t, n_f, n_a = counts(data)
    env, git, st = data["env"], data.get("git") or {}, data.get("stability") or {}
    unstable = st.get("unstableFrames") or []
    if (st.get("passes") or 1) < 2:
        frames = "rendered once (no stability pass)"
    else:
        frames = f"every frame was rendered {st['passes']} times, each pass in a fresh page (the second in reverse order): "
        frames += f"{len(unstable)} NOT stable — " + ", ".join(unstable[:8]) if unstable else "all identical"
    pictures = "none kept (save --frames keeps a JPEG per sample for `check --diff-dir`)"
    if data.get("frames"):
        pictures = f"{frames_dir(path).name}/<target>/<sample>.jpg ({FRAME_W}×{FRAME_H}) — what `check --diff-dir` shows as the old side"
    dirty = f", {len(git['dirty'])} uncommitted path(s): {', '.join(git['dirty'][:6])}" if git.get("dirty") else ", clean"
    lines = [
        f"Reely golden baseline — {path.name}",
        "",
        f"saved     {data['created']} by `{data['command']}` in {data['seconds']:.0f} s",
        f"tree      {data['root']} @ {git.get('commit') or '?'} ({git.get('branch') or '?'}){dirty}",
        f"browser   Chromium {env['chromium']} · {env['renderer']} · {env['platform']}",
        f"covers    {n_t} targets · {n_f} frames · {n_a} audio bounces" + (" · --quick (no 3D styles, audio of ice and sky only)" if data.get("quick") else ""),
        f"frames    {frames}",
        f"audio     {st.get('audioNote') or 'compared by its 10 ms signature (level and waveform), not by its bytes'}",
        f"pictures  {pictures}",
        *[f"updated   {u['when']} at {u.get('git') or '?'}: {', '.join(u['targets'][:8])}{'…' if len(u['targets']) > 8 else ''}" for u in data.get("updates") or []],
        *(["locked    a reference baseline: `reely golden save` refuses to overwrite it (--unlock replaces it for good)"] if data.get("locked") else []),
        "",
        f"check     REELY_GOLDEN={path} ./reely golden check          (add --quick for the 2D targets only)",
        "It only means something on this machine with this browser: `check` refuses another Chromium build or GL renderer.",
        "A frame is identified by the SHA-256 of its 1080×1920 RGBA pixels on the capture path (the page record.py opens).",
    ]
    return "\n".join(lines) + "\n"


# ══════════════════════════ save ════════════════════════════════════════════
def merge_passes(passes):
    """One result per target from several passes; a sample whose hashes disagree between passes is marked unstable."""
    first, unstable, audio = passes[0], [], {"bounces": 0, "bitStable": 0, "signatureStable": 0}
    for name, res in first.items():
        for other in passes[1:]:
            o = other.get(name) or {}
            if (o.get("error") or None) != (res.get("error") or None):
                res["error"] = res.get("error") or f"not stable: a second pass failed ({o.get('error')})"
            for key, s in res["samples"].items():
                t = (o.get("samples") or {}).get(key)
                if t and t["hash"] != s["hash"]:
                    s["unstable"] = True
                    s["noise"] = round(max(s.get("noise", 0.0), frame_diff(s["sig"], t["sig"], frame_size(s))[0]), 5)
                    unstable.append(f"{name} {key}")
            a, b = res.get("audio"), o.get("audio")
            if a and b:
                audio["bounces"] += 1
                a["bitStable"] = a["sha256"] == b["sha256"]
                audio["bitStable"] += a["bitStable"]
                diff = audio_diff(a, b)
                audio["signatureStable"] += diff is None
                if diff:
                    a["unstable"] = diff
    return first, sorted(set(unstable)), audio


def cmd_save(a):
    t0 = time.time()
    builder, _ = tree()
    path = Path(a.out) if a.out else default_baseline()
    try:
        old = load(path) if path.is_file() or a.update else None
    except Stop:
        if a.update:
            raise
        old = None  # something else is in the way: a plain save replaces it
    if old and old.get("locked") and not a.unlock:
        raise Stop(f"{path} is locked: it is a reference baseline (saved {old['created']} at {(old.get('git') or {}).get('commit') or '?'}).\n"
                   "  Compare against it with `reely golden check`, save your own with --out FILE — or pass --unlock to replace it for good.")
    targets = find_targets(ROOT, builder, a.quick, a.targets)
    if not targets:
        raise Stop("no target matches " + " ".join(a.targets) + " — `reely golden list` shows the names")
    if old and not a.update:  # a plain save replaces the file: fine for a whole new baseline, a mistake when it was asked for a part of one
        lost = [n for n in old["targets"] if n not in {t["name"] for t in targets}]
        part = "only the targets named" if a.targets else "--quick" if a.quick and not old.get("quick") else ""
        if lost and part:
            raise Stop(f"{path} holds {len(old['targets'])} targets; this save ({part}) would replace it with {len(targets)} and drop {len(lost)} of them ({', '.join(lost[:4])}{'…' if len(lost) > 4 else ''}).\n"
                       "  Re-render a part of a baseline with `save --update <targets>`, write another baseline with --out FILE, or delete the file to start over.")
        old = None
    env = environment(a.chrome)
    if old and not same_machine(old["env"], env):
        raise Stop("--update: the baseline was made with another browser or renderer — save a whole new one")
    keep = bool(a.frames or (old and old.get("frames")))
    say(f"golden save · {len(targets)} target(s) · {a.workers} browser(s) · {a.passes} pass(es) · Chromium {env['chromium']} · {env['renderer']}")
    merged, unstable, audio = merge_passes(capture(targets, a.workers, a.chrome, "all" if keep else "none", passes=a.passes))
    folder = frames_dir(path)
    if not old:
        shutil.rmtree(folder, ignore_errors=True)  # pictures of an older baseline would show the wrong old side
    for name, res in merged.items():
        shutil.rmtree(folder / name, ignore_errors=True)
        for key, s in res["samples"].items():
            jpeg = s.pop("jpeg", None)
            if jpeg:
                f = frame_file(folder, name, key)
                f.parent.mkdir(parents=True, exist_ok=True)
                f.write_bytes(base64.b64decode(jpeg))
    audio_note = None
    if audio["bounces"]:
        audio_note = (f"{audio['bitStable']} of {audio['bounces']} bounces came out byte-identical twice; the 10 ms signature (level and waveform, within one 16-bit step per sample) "
                      f"was the same for {audio['signatureStable']} of {audio['bounces']} — the signature is what `check` compares")
    now, command = time.strftime("%Y-%m-%d %H:%M:%S UTC", time.gmtime()), "reely golden " + " ".join(a.argv)
    if old:  # --update: only the targets rendered now change
        data = old
        data["targets"].update(merged)
        st = data.setdefault("stability", {})
        st["unstableFrames"] = sorted(set(unstable) | {u for u in st.get("unstableFrames") or [] if u.split(" ")[0] not in merged})
        data.setdefault("updates", []).append({"when": now, "command": command, "git": git_state()["commit"], "targets": sorted(merged), "passes": a.passes})
        data["sources"], data["frames"] = sources(builder), keep
    else:
        data = {"format": FORMAT, "created": now, "command": command, "seconds": round(time.time() - t0, 1), "root": str(ROOT), "git": git_state(), "env": env,
                "quick": bool(a.quick), "frames": keep, "locked": False,
                "sampling": {"cell": CELL, "2d": "video:first (the boot frame), per scene first / +0.45 s / 45 % / end − 0.05 s, video:last (duration − 1/24 s)",
                             "3d": "video:first (the boot frame), scene 1 +0.45 s, every scene at 45 %",
                             "audio": f"per {1000 // FINE_PER_SECOND} ms window and channel: sum of |sample| and sum of samples under a fixed sign pattern (16-bit steps); tolerance one step per sample"},
                "stability": {"passes": a.passes, "unstableFrames": unstable, "audio": audio, "audioNote": audio_note},
                "sources": sources(builder), "targets": merged}
    data["locked"] = bool(a.lock or (old and old.get("locked")))
    order = [t["name"] for t in find_targets(ROOT, builder)]
    data["targets"] = {n: data["targets"][n] for n in sorted(data["targets"], key=lambda n: (order.index(n) if n in order else len(order), n))}
    write_json(path, data)
    card = path.with_name(path.stem + ".note.txt")
    card.write_text(note(path, data), encoding="utf-8")
    n_t, n_f, n_a = counts(data)
    failed = [(n, r["error"]) for n, r in merged.items() if r.get("error")]
    say(f"\n{tint(32, '✓')} {path}  ({path.stat().st_size / 1e6:.1f} MB) · {n_t} targets · {n_f} frames · {n_a} audio bounces · {time.time() - t0:.1f}s" + (" · locked" if data["locked"] else ""))
    if keep:
        say(f"  pictures  {folder}/  ({sum(1 for _ in folder.rglob('*.jpg'))} JPEGs, {FRAME_W}×{FRAME_H})")
    if a.passes > 1:
        say(f"  frames    rendered {a.passes} times in fresh pages: " + (tint(31, f"{len(unstable)} NOT stable") + " (compared by signature from now on): " + ", ".join(unstable[:12]) if unstable else "every hash identical"))
    if audio_note:
        say(f"  audio     {audio_note}")
    for n, r in merged.items():
        if (r.get("audio") or {}).get("unstable"):
            say(f"  ! {n}: the audio signature itself differed between two bounces (compared with twice the tolerance from now on) — {r['audio']['unstable']}")
    for n, err in failed:
        say(f"  ! {n}: recorded as failing — {err}")
    say(f"  note      {card}")
    return 1 if any(not e.startswith("build:") for _, e in failed) else 0  # a target that does not build may be a fixture that must not; anything else is wrong


# ══════════════════════════ check ═══════════════════════════════════════════
EXPECT_BUILD = re.compile(r"^//\s*expect:\s*build-error\b\s*(.*?)\s*$", re.I)


def expected_failure(target, error):
    """True when `error` is a build failure its fixture asks for (`// expect: build-error <text>` in the leading comment)."""
    if not error or not error.startswith("build:"):
        return False
    try:
        lines = (ROOT / target["scene"]).read_text(encoding="utf-8").splitlines()
    except OSError:
        return False
    wants = []
    for raw in lines:
        s = raw.strip()
        if s and not s.startswith("//"):
            break
        m = EXPECT_BUILD.match(s)
        if m:
            wants.append(m.group(1).lower())
    return bool(wants) and all(w in error.lower() for w in wants)


def compare(base, now, targets, in_scope):
    """→ (rows {target: [same, changed, new, missing]}, differences [{target, key, kind, scene, t, text, …}])."""
    rows, diffs = {}, []

    def add(name, key, kind, text, s=None, **more):
        rows[name][{"changed": 1, "new": 2, "missing": 3}[kind]] += more.pop("count", 1)
        diffs.append({"target": name, "key": key, "kind": kind, "scene": (s or {}).get("scene"), "t": (s or {}).get("t"), "text": text, **more})

    for t in targets:
        name = t["name"]
        n, b = now[name], base["targets"].get(name)
        rows[name] = [0, 0, 0, 0]
        if b is None:  # a target the baseline does not know is new — never changed; one that fails unexpectedly still fails
            err, ok = n.get("error"), expected_failure(t, n.get("error"))
            what = f"{len(n['samples'])} frames" + (" + audio" if n.get("audio") else "") if not err else \
                ("fails its build as its fixture expects" if ok else f"does not render: {err}")
            add(name, "target", "new", f"a target the baseline does not know ({what})", count=max(1, len(n["samples"]) + bool(n.get("audio"))), fail=bool(err) and not ok)
            continue
        if (b.get("error") or None) != (n.get("error") or None) and not (expected_failure(t, b.get("error")) and expected_failure(t, n.get("error"))):
            add(name, "target", "changed", f"does not render now: {n['error']}" if n.get("error") else f"renders now; in the baseline it failed ({b['error']})", was=b.get("error"), now=n.get("error"))
        elif n.get("error"):
            rows[name][0] += 1  # it fails exactly as it did in the baseline (a fixture that must not build)
        for key in list(n["samples"]) + [k for k in b["samples"] if k not in n["samples"]]:
            s, o = n["samples"].get(key), b["samples"].get(key)
            if o is None:
                add(name, key, "new", "not in the baseline", s)
            elif s is None:
                if not n.get("error"):  # a target that failed is one difference, not one per frame
                    add(name, key, "missing", "in the baseline, not rendered now", o)
            elif s["hash"] == o["hash"]:
                rows[name][0] += 1
            else:
                mad, box = frame_diff(o["sig"], s["sig"], frame_size(s)) if frame_size(o) == frame_size(s) else (255.0, (0, 0) + frame_size(s))
                if o.get("unstable") and mad <= max(0.05, 4 * o.get("noise", 0)):  # a frame that was not bit-stable when the baseline was saved
                    rows[name][0] += 1
                    continue
                size = "<0.0001" if box is None else f"{mad:.2f}" if mad >= 0.1 else f"{mad:.4f}"
                where = "changed box unknown (the change cancels out inside every 20 px cell)" if box is None else "changed box " + ",".join(map(str, box))
                moved = "" if abs(o["t"] - s["t"]) < 1e-6 else f" · the sample moved: it was at t={o['t']:.2f}s"
                add(name, key, "changed", f"mean abs diff {size} · {where}{moved}", s, mad=round(mad, 5), box=box, hash=s["hash"], was=o["hash"])
        if t["audio"]:
            s, o = n.get("audio"), b.get("audio")
            if s and not o:
                add(name, "audio", "new", "the baseline has no audio for this target")
            elif o and not s:
                if not n.get("error"):
                    add(name, "audio", "missing", "in the baseline, not bounced now")
            elif s and o:
                diff = audio_diff(o, s, 2 if o.get("unstable") else 1)
                if diff:
                    add(name, "audio", "changed", diff, hash=s["sha256"], was=o["sha256"])
                else:
                    rows[name][0] += 1
    have = {t["name"] for t in targets}
    for name, b in base["targets"].items():
        if name not in have and in_scope(name, b):
            rows[name] = [0, 0, 0, 0]
            add(name, "target", "missing", f"in the baseline ({len(b['samples'])} frames), gone now — the video or style was removed or renamed", count=len(b["samples"]) + bool(b.get("audio")))
    return rows, diffs


def line(d):
    """One difference, one line."""
    where = d["target"]
    if d["key"] == "audio":
        where += " · audio"
    elif d["key"] != "target":
        where += f" · scene {d['scene']} · t={d['t']:.2f}s ({label(d['key'])})"
    return f"{where} · {d['text']}"


def thumb(sig, size=(W, H)):
    """A grey 54×96 picture from a signature — the old side of a diff when no JPEG was kept."""
    import numpy as np
    from PIL import Image
    g = (unpack(sig, "<u4", 4).astype(np.float64) / (3 * CELL * CELL)).clip(0, 255).astype(np.uint8).reshape(size[1] // CELL, size[0] // CELL)
    return Image.fromarray(g).convert("RGB").resize((FRAME_W, FRAME_H), Image.BILINEAR)


def write_diff(path, title, old_jpeg, old_sig, new_jpeg, new_sig, box, size=(W, H)):
    """baseline | now | where it changed — one PNG."""
    import numpy as np
    from PIL import Image, ImageDraw, ImageFont
    try:
        import sheet
        f_head, f_lab = sheet.font(17), sheet.font(15)
    except BaseException:  # noqa: BLE001 - sheet.py exits when its own imports are missing; the labels then use Pillow's built-in face
        f_head = f_lab = ImageFont.load_default()
    old = Image.open(old_jpeg).convert("RGB").resize((FRAME_W, FRAME_H)) if old_jpeg and Path(old_jpeg).is_file() else thumb(old_sig, size)
    new = Image.open(io.BytesIO(new_jpeg)).convert("RGB").resize((FRAME_W, FRAME_H)) if new_jpeg else thumb(new_sig, size)
    a, b = unpack(old_sig, "<u4", 4).astype(np.float64), unpack(new_sig, "<u4", 4).astype(np.float64)
    heat = Image.blend(new, Image.new("RGB", new.size, (0, 0, 0)), 0.72)
    if a.shape == b.shape:  # how much each 20 px cell changed, strongest change = full red (square root, so faint changes still show)
        d = np.abs(a - b).reshape(size[1] // CELL, size[0] // CELL)
        k = np.sqrt(d / d.max()) if d.max() > 0 else d
        red = Image.fromarray((k * 255).astype(np.uint8)).resize((FRAME_W, FRAME_H), Image.NEAREST)
        heat = Image.composite(Image.new("RGB", new.size, (255, 48, 48)), heat, red)
    pad, head, lab = 12, 50, 26
    out = Image.new("RGB", (pad + 3 * (FRAME_W + pad), head + lab + FRAME_H + pad), (24, 25, 32))
    dr = ImageDraw.Draw(out)
    dr.text((pad, 8), title[0], font=f_head, fill=(245, 245, 250))
    dr.text((pad, 29), title[1], font=f_lab, fill=(170, 175, 190))
    kept = old_jpeg and Path(old_jpeg).is_file()
    for i, (im, name) in enumerate(((old, "baseline" if kept else "baseline (signature only: 54×96 grey)"), (new, "now"), (heat, "where it changed"))):
        x, y = pad + i * (FRAME_W + pad), head + lab
        out.paste(im, (x, y))
        dr.text((x, head + 4), name, font=f_lab, fill=(200, 205, 215))
        if box:
            k = FRAME_W / size[0]
            dr.rectangle([x + box[0] * k - 1, y + box[1] * k - 1, x + (box[0] + box[2]) * k, y + (box[1] + box[3]) * k], outline=(255, 70, 70), width=2)
    path.parent.mkdir(parents=True, exist_ok=True)
    out.save(path)


def cmd_check(a, base=None, base_path=None, title="golden check"):
    t0 = time.time()
    builder, _ = tree()
    path = base_path or (Path(a.baseline) if a.baseline else default_baseline())
    base = base or load(path)
    env = environment(a.chrome)
    n_t, n_f, n_a = counts(base)
    say(f"{title} · baseline {path}  ({base['created']} · {(base.get('git') or {}).get('commit') or '?'} · {n_t} targets · {n_f} frames · {n_a} audio)")
    if not same_machine(base["env"], env):
        msg = ("this baseline was made with another browser or renderer, so its pixels cannot be compared with this machine's:\n"
               + "".join(f"    {k:<9} baseline: {base['env'].get(k)}\n    {'':<9} here:     {env.get(k)}\n" for k in ("chromium", "renderer", "platform") if base["env"].get(k) != env.get(k))
               + "  Save a baseline here first (`reely golden save` on the commit you trust, or `reely golden against <git-ref>`); --force compares anyway.")
        if not a.force:
            raise Stop(msg)
        say(f"  ! {msg}")
    quick = a.quick
    targets = find_targets(ROOT, builder, quick, a.targets)
    if a.targets and not targets and not any(matches(n, a.targets) for n in base["targets"]):
        raise Stop("no target matches " + " ".join(a.targets) + " — `reely golden list` shows the names")
    if base.get("quick") and not quick:
        say("  ! the baseline was saved with --quick: 3D targets and most audio are not in it, and will show as new")
    in_scope = lambda name, b: (not a.targets or matches(name, a.targets)) and not (quick and b.get("heavy"))  # noqa: E731
    known = {n: {k: s["hash"] for k, s in b["samples"].items()} for n, b in base["targets"].items()} if a.diff_dir else None
    say(f"  rendering {len(targets)} target(s) with {min(a.workers, MAX_WORKERS, max(1, len(targets)))} browser(s) · Chromium {env['chromium']}" + (" · --quick" if quick else ""))
    now = capture(targets, a.workers, a.chrome, "changed" if a.diff_dir else "none", known, progress=a.verbose)[0] if targets else {}
    rows, diffs = compare(base, now, targets, in_scope)

    for d in diffs:
        d["expected"] = matches(d["target"], a.allow)
    bad = [d for d in diffs if not d["expected"] and (d["kind"] != "new" or a.strict_new or d.get("fail"))]
    src_now, src_old = sources(builder), base.get("sources") or {}
    touched = sorted(f for f in set(src_now) | set(src_old) if src_now.get(f) != src_old.get(f))
    say("  sources   " + ("the renderer's files are the baseline's" if not touched else "changed since the baseline: " + ", ".join(touched)))
    for name in dict.fromkeys(d["target"] for d in diffs):  # one line per difference, target by target
        mine = [d for d in diffs if d["target"] == name]
        for d in mine[:3] if a.brief else mine:
            if d["expected"]:
                say(f"  {tint(33, '~')} expected: {line(d)}")
            elif d["kind"] == "new" and not a.strict_new and not d.get("fail"):
                say(f"  {tint(36, '+')} new: {line(d)}")
            else:
                say(f"  {tint(31, '✗')} golden: {line(d)}")
        if a.brief and len(mine) > 3:
            say(f"      … and {len(mine) - 3} more in {name} (without --brief: every one)")
    if a.diff_dir:
        out, folder, n = Path(a.diff_dir), frames_dir(path), 0
        for d in diffs:
            if d["kind"] != "changed" or d["key"] in ("audio", "target"):
                continue
            s, o = now[d["target"]]["samples"][d["key"]], base["targets"][d["target"]]["samples"][d["key"]]
            write_diff(out / d["target"] / (d["key"].replace(":", "-") + ".png"), (f"{d['target']} · scene {d['scene']} · t={d['t']:.2f}s ({label(d['key'])})", d["text"]),
                       frame_file(folder, d["target"], d["key"]), o["sig"], base64.b64decode(s["jpeg"]) if s.get("jpeg") else None, s["sig"], d.get("box"), frame_size(s))
            n += 1
        say(f"  pictures  {n} side-by-side PNG(s) in {out}/" + ("" if folder.is_dir() or not n else "   (the baseline kept no JPEGs — `save --frames` — so the old side is its 54×96 signature)"))

    # ── the table ──────────────────────────────────────────────────────────
    wide = max([len(n) for n in rows] + [6])
    say(f"\n  {'target':<{wide}}   same  changed   new  missing   seconds")
    for name, r in rows.items():
        mine = [d for d in diffs if d["target"] == name]
        mark = "" if not mine else "~ expected" if all(d["expected"] for d in mine) else "+ new" if all(d["kind"] == "new" and not d.get("fail") for d in mine) and not a.strict_new else "✗"
        if a.brief and not mine:
            continue
        say(f"  {name:<{wide}}  {r[0]:5d}  {r[1]:7d}  {r[2]:4d}  {r[3]:7d}  " + (f"{now[name]['seconds']:8.1f}" if name in now else f"{'—':>8}") + (f"   {mark}" if mark else ""))
    total = [sum(r[i] for r in rows.values()) for i in range(4)]
    say(f"  {'total':<{wide}}  {total[0]:5d}  {total[1]:7d}  {total[2]:4d}  {total[3]:7d}  {time.time() - t0:8.1f}")
    bounced = [n for n in now if now[n].get("audio") and base["targets"].get(n, {}).get("audio")]
    if bounced:
        exact = sum(1 for n in bounced if now[n]["audio"]["sha256"] == base["targets"][n]["audio"]["sha256"])
        coarse = [n for n in bounced if audio_mode(base["targets"][n]["audio"], now[n]["audio"]) != "fine"]
        say(f"  audio     {len(bounced)} bounce(s) compared window by window ({1000 // FINE_PER_SECOND} ms: level and waveform, within one 16-bit step per sample); {exact} of them byte-identical to the baseline's — the bytes are not bit-stable in Chromium")
        if coarse:
            say(f"  ! {len(coarse)} of them ({', '.join(coarse[:4])}{'…' if len(coarse) > 4 else ''}) only by the 100 ms / 0.1 dB loudness envelope: the baseline predates the fine signature — a change under 0.2 dB goes unseen until it is saved again")
    unused = [g for g in a.allow if not any(matches(d["target"], [g]) for d in diffs)]
    if unused:
        say(f"  ! --allow {' '.join(unused)} matched no difference: nothing changed there")
    skipped = sum(1 for n, b in base["targets"].items() if n not in rows)
    n_exp, n_new = sum(1 for d in diffs if d["expected"]), sum(1 for d in diffs if d["kind"] == "new" and not d["expected"] and not d.get("fail"))
    code = 1 if bad else 0
    report = {"baseline": str(path), "exit": code, "seconds": round(time.time() - t0, 1), "quick": bool(quick), "sourcesChanged": touched,
              "table": {n: dict(zip(("same", "changed", "new", "missing"), r)) for n, r in rows.items()}, "differences": [{k: v for k, v in d.items()} for d in diffs]}
    write_json(HERE / "out" / "golden" / "check.latest.json", report)
    tail = (f" · {n_exp} expected" if n_exp else "") + (f" · {n_new} new (not failed)" if n_new and not a.strict_new else "") + (f" · {skipped} baseline target(s) not in this run" if skipped else "") + f" · {time.time() - t0:.1f}s"
    if bad:
        say(f"\n{tint(31, '✗')} golden: {len(bad)} difference(s) in {len({d['target'] for d in bad})} target(s){tail}")
    else:
        say(f"\n{tint(32, '✓')} golden: {total[0]} sample(s) identical to the baseline, 0 unexpected differences{tail}")
    return code


# ══════════════════════════ against <git-ref> ═══════════════════════════════
def cmd_against(a):
    """The working tree against a commit: build that commit in a temporary git worktree, take its hashes, compare, clean up."""
    def git(*args):
        return subprocess.run(["git", "-C", str(HERE), *args], capture_output=True, text=True, encoding="utf-8", errors="replace")

    sha = git("rev-parse", "--verify", "--quiet", a.ref + "^{commit}").stdout.strip()
    if not sha:
        raise Stop(f"{a.ref!r} is not a commit in this repository")
    tmp = Path(tempfile.mkdtemp(prefix="reely-golden-ref-"))
    wt, ref_json = tmp / "tree", tmp / "ref.json"
    try:
        r = git("worktree", "add", "--detach", str(wt), sha)
        if r.returncode != 0:
            raise Stop("git worktree add failed: " + (r.stderr.strip().splitlines() or ["?"])[-1])
        say(f"golden against {a.ref} ({sha[:9]}) · rendering that commit in a temporary worktree")
        cmd = [sys.executable, str(Path(__file__).resolve()), "save", "--root", str(wt), "--out", str(ref_json), "--passes", "1", "--workers", str(a.workers)]
        cmd += (["--quick"] if a.quick else []) + (["--frames"] if a.diff_dir else []) + (["--chrome", a.chrome] if a.chrome else []) + list(a.targets)
        code = subprocess.call(cmd)
        if not ref_json.is_file():
            raise Stop(f"the baseline of {a.ref} could not be rendered (exit {code})")
        say("")
        return cmd_check(a, load(ref_json), ref_json, title=f"golden against {a.ref} · the working tree")
    finally:
        git("worktree", "remove", "--force", str(wt))
        shutil.rmtree(tmp, ignore_errors=True)
        git("worktree", "prune")


def cmd_list(a):
    builder, _ = tree()
    targets = find_targets(ROOT, builder, a.quick, a.targets)
    for t in targets:
        say(f"  {t['name']:<18} {t['scene']:<26} {'style ' + t['style'] if t['style'] else 'as authored':<20} "
            + ("3D: boot frame, opening transition, 1 frame per scene" if t["heavy"] else "2D: boot frame, 4 frames per scene, last frame") + (" · audio" if t["audio"] else ""))
    say(f"{len(targets)} target(s)" + (" (--quick)" if a.quick else "") + f" · baseline: {default_baseline()}")
    return 0


def main(argv=None):
    global ROOT
    argv = list(sys.argv[1:] if argv is None else argv)
    for stream in (sys.stdout, sys.stderr):  # UTF-8 output everywhere: a Windows pipe defaults to a legacy code page
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)
    ap = argparse.ArgumentParser(prog="reely golden", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True, metavar="{save,check,against,list}")
    workers = min(MAX_WORKERS, max(1, (os.cpu_count() or 2) - 1))

    def common(p, compare_opts=False):
        p.add_argument("targets", nargs="*", help="only these targets: names or globs such as ice, 'sky@*', 'tests/*' (default: all)")
        p.add_argument("--quick", action="store_true", help="skip the 3D styles; bounce the audio of ice and sky only")
        p.add_argument("--workers", type=int, default=workers, help=f"browsers (default {workers}, at most {MAX_WORKERS})")
        p.add_argument("--chrome", help="path to a Chrome/Chromium binary (default: what record.py finds — Playwright's, else $REELY_CHROME)")
        p.add_argument("--root", help=argparse.SUPPRESS)  # measure another checkout (used by `against`)
        if compare_opts:
            p.add_argument("--allow", nargs="+", action="extend", default=[], metavar="GLOB", help="differences in targets matching these globs are expected: printed, not failed")
            p.add_argument("--diff-dir", metavar="DIR", help="write baseline | now | changed-cells PNGs of every changed frame here")
            p.add_argument("--brief", action="store_true", help="at most three lines per target, and only the changed rows of the table")
            p.add_argument("--strict-new", action="store_true", help="targets and samples missing from the baseline fail the check too")
            p.add_argument("--force", action="store_true", help="compare even though the baseline was made by another browser or renderer")
            p.add_argument("--verbose", "-v", action="store_true", help="a line per target as it finishes")

    p = sub.add_parser("save", help="render every target and write the baseline")
    common(p)
    p.add_argument("--out", metavar="FILE", help="baseline file (default: $REELY_GOLDEN, else out/golden/baseline.json)")
    p.add_argument("--frames", action="store_true", help=f"also keep a {FRAME_W}×{FRAME_H} JPEG of every sample in <baseline>.frames/ (the old side of check --diff-dir)")
    p.add_argument("--passes", type=int, default=2, choices=(1, 2, 3), help="render everything this many times and require the same pixels (default 2)")
    p.add_argument("--update", action="store_true", help="re-render only the given targets into the existing baseline")
    p.add_argument("--lock", action="store_true", help="mark the baseline as a reference: a later `save` refuses to overwrite it")
    p.add_argument("--unlock", action="store_true", help="replace (or update) a locked baseline all the same")
    p = sub.add_parser("check", help="render again and compare with the baseline (exit 1 on a difference)")
    common(p, True)
    p.add_argument("--baseline", metavar="FILE", help="baseline file (default: $REELY_GOLDEN, else out/golden/baseline.json)")
    p = sub.add_parser("against", help="compare the working tree with a commit (rendered in a temporary git worktree)")
    p.add_argument("ref", help="a git ref: main, HEAD~3, a commit")
    common(p, True)
    p = sub.add_parser("list", help="the targets and what is sampled of each")
    common(p)
    a = ap.parse_args(argv)
    a.argv, a.workers = argv, max(1, min(a.workers, MAX_WORKERS))
    if a.root:
        ROOT = Path(a.root).resolve()
        if "build" in sys.modules and Path(sys.modules["build"].__file__).resolve().parent != ROOT:  # reely.py loaded this tree's build.py already
            return subprocess.call([sys.executable, str(Path(__file__).resolve()), *argv])
    try:
        return {"save": cmd_save, "check": cmd_check, "against": cmd_against, "list": cmd_list}[a.cmd](a)
    except Stop as e:
        print(f"\n{tint(31, 'GOLDEN')}  {e}", file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    sys.exit(main())
