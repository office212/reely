#!/usr/bin/env python3
"""
reverse.py — `reely reverse`: an mp4 back into a scene file.

    reely reverse out/ice/ice.mp4                         a Reely file: restore videos/ice.scene.js (and its narration manifest)
                                                          where it was recorded from (inside this repository; else videos/)
    reely reverse out/ice/ice.mp4 --out /tmp/ice.scene.js …somewhere else (the manifest goes beside it)
    reely reverse clip.mp4                                any other mp4: measure it → videos/clip.scene.js, a scaffold that builds
    reely reverse clip.mp4 --out videos/x.scene.js --force   overwrite a file that is there already
    reely reverse out/ice/ice.mp4 --foreign               measure a Reely file as if it were any other mp4
    reely reverse out/ice/ice.mp4 --show                  print what the file carries; write nothing

THE SCRIPT IN THE FILE (record.py, full records and proxies). After the mux, record.py remuxes the finished mp4 once more
with `-c copy` and one metadata tag, `reely_script`, written by ffmpeg's mov muxer as an MP4 `mdta` key in moov/meta
(`-movflags +use_metadata_tags`; the value goes in through an `-f ffmetadata` file, as a command-line argument is capped at
128 KB). It is read back with ffprobe (`format_tags`). The value is `reely-script/1:` + base64(zlib(JSON)):

  { format, scene: { file, sha256, text }, narration: { file, sha256, text } | null,
    refs: [{ role: narration-audio | music | beats | analysis, file, sha256 | null }],
    meta (the page meta build.py wrote), build: { page (sha1 of the page), source: file | page, path (in the repository, or null),
           style, palette },
    record: { fps, proxy, size, crf, preset }, digest }

`digest` is the sha256 of the canonical JSON of everything else (sorted keys, no spaces). Text files go in whole, as their
exact bytes (UTF-8; CRLF survives); audio and the beats / analysis manifests are referenced by name and sha256 only.
The remux copies every packet: record.py compares ffmpeg's `streamhash` of each stream before and after and keeps the file
without the script (and says so) if they ever differed. A further `ffmpeg -c copy` without `-movflags use_metadata_tags`
drops the tag, and so do the apps' own re-encodes: the script lives in the file Reely wrote.

ANY OTHER MP4 (and --foreign). Decoded small (64 px wide) and measured, deterministically:
  cuts      the mean absolute RGB difference of each frame to the one before; a cut is a frame whose difference stands
            above its neighbours (4 × the local median + 3, at least 8 of 255) and is the largest within ±2 frames;
            `hard` when it changes one or two frames, `soft` (a wipe, a dissolve: its `span` given) when more
  scenes    the stretches between cuts; under 1.5 s merged into the scene before, over 60 s split evenly (a scene's range)
  palette   a median cut (six boxes) of up to six frames per scene: colours with their share of the pixels
  motion    the mean frame difference per 0.5 s window (cut frames left out)
  loudness  momentary LUFS per 0.5 s window (ffmpeg ebur128)
  tempo     tools/beats.py's analysis of the soundtrack (tempo, confidence, steady)
and written as a scaffold: //@durations from the cuts, //@bg and //@palette (key=value pairs, mood backgrounds from the
scenes' own colours) from the colours, //@music with the measured tempo (lock=off), a `tension` curve from motion and
loudness, one scene per cut with a TODO title and a TODO `say` in a comment (a `say` needs a narration manifest).
The scaffold builds as it is.

Both write out/<name>/reverse.latest.json (what was restored and checked, or every measurement).
Exit codes: 0 done · 1 the script in the file is damaged, or a file is there and differs (--force) · 2 cannot run.
"""
import argparse
import base64
import hashlib
import json
import math
import re
import shutil
import subprocess
import sys
import tempfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "an mp4 back into a scene file: a Reely file's embedded script restored byte for byte, any other mp4 measured (cuts, palette, motion, loudness, tempo) into a scaffold"

FORMAT = "reely-script/1"
TAG = "reely_script"
PREFIX = FORMAT + ":"
SCENE_MIN, SCENE_MAX = 1.5, 60.0  # build.SCENE_SECONDS_RANGE
DECODE_W = 64  # frames are measured this wide
CUT_MIN, CUT_FACTOR, CUT_ADD, CUT_WIN = 8.0, 4.0, 3.0, 12  # a cut: d > max(CUT_MIN, CUT_FACTOR · median(±CUT_WIN) + CUT_ADD)
WINDOW = 0.5  # seconds per point of the motion and loudness curves
PALETTE_K, PALETTE_FRAMES = 6, 6
MOODS = ("day", "warm", "cool", "night", "soft", "vivid")


class ReverseError(Exception):
    """Cannot run: a missing tool, a file that does not decode, a bad argument."""


def say(msg=""):
    print(msg, flush=True)


def tint(code, text):
    import build as builder
    return builder.tint(code, text)


def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


def sha256_file(path):
    return sha256_bytes(Path(path).read_bytes())


def need(tool):
    exe = shutil.which(tool)
    if not exe:
        raise ReverseError(f"{tool} is needed — install ffmpeg (https://ffmpeg.org) and run this again")
    return exe


# ══════════════════════════ the script: pack, embed, read ═══════════════════
def canonical(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def digest_of(payload):
    """The sha256 of everything in the payload but its digest."""
    return sha256_bytes(canonical({k: v for k, v in payload.items() if k != "digest"}).encode("utf-8"))


def pack(payload):
    """The payload (digest added) → the tag's text: `reely-script/1:` + base64(zlib(JSON))."""
    payload = dict(payload, format=FORMAT)
    payload["digest"] = digest_of(payload)
    return PREFIX + base64.b64encode(zlib.compress(canonical(payload).encode("utf-8"), 9)).decode("ascii")


def unpack(text):
    """The tag's text → (payload, problem or None). A payload whose digest or file hashes do not match comes with the problem."""
    if not text.startswith(PREFIX):
        head = text.split(":", 1)[0][:40]
        return None, f"the tag {TAG} holds {head!r}, not {FORMAT} — a newer Reely wrote it, or something else did"
    try:
        payload = json.loads(zlib.decompress(base64.b64decode(text[len(PREFIX):], validate=True)).decode("utf-8"))
    except (ValueError, zlib.error) as e:
        return None, f"the embedded script cannot be read ({type(e).__name__}: {e})"
    if not isinstance(payload, dict) or not isinstance(payload.get("scene"), dict):
        return None, "the embedded script has no scene file in it"
    if payload.get("digest") != digest_of(payload):
        return payload, f"the embedded script's digest is {digest_of(payload)[:12]}…, it says {str(payload.get('digest'))[:12]}… — it was changed after record.py wrote it"
    for key in ("scene", "narration"):
        f = payload.get(key)
        if f and f.get("text") is not None and sha256_bytes(f["text"].encode("utf-8")) != f.get("sha256"):
            return payload, f"the embedded {key} file {f.get('file')} does not match its own sha256"
    # the names decide where files are written: a file from elsewhere must not reach outside the folder it is restored into
    names = [("the scene file", payload["scene"].get("file"), True), ("the narration manifest", (payload.get("narration") or {}).get("file", "x"), False),
             ("the recorded path", (payload.get("build") or {}).get("path") or "x.scene.js", False)]
    names += [(f"the {r.get('role')} reference", r.get("file"), False) for r in payload.get("refs") or [] if isinstance(r, dict)]
    for what, name, plain in names:
        if not safe_name(name, plain):
            return payload, f"{what} is named {str(name)[:80]!r} — a path that would leave the folder it is restored into; refused"
    if not str(payload["scene"]["file"]).endswith(".scene.js") or not str((payload.get("build") or {}).get("path") or ".scene.js").endswith(".scene.js"):
        return payload, f"the scene file is named {payload['scene']['file']!r}, not <name>.scene.js; refused"
    return payload, None


def safe_name(name, plain=False):
    """A relative path that stays inside its folder (no `..`, not absolute, no drive); `plain`: a bare file name."""
    if not isinstance(name, str) or not name or "\0" in name or "\\" in name:
        return False
    p = Path(name)
    if p.is_absolute() or name.startswith("/") or ":" in name or any(part in ("..", "") for part in name.split("/")):
        return False
    return len(p.parts) == 1 if plain else True


def ffmetadata_escape(s):
    """A value for an ;FFMETADATA1 file: `=`, `;`, `#`, `\\` and newlines escaped with a backslash."""
    return re.sub(r"([=;#\\\n])", r"\\\1", s)


def stream_hashes(mp4):
    """[(index, type, sha256)] of every stream's packets (ffmpeg -c copy -f streamhash): equal hashes, equal streams."""
    r = subprocess.run([need("ffmpeg"), "-hide_banner", "-loglevel", "error", "-nostdin", "-i", str(mp4), "-map", "0", "-c", "copy", "-f", "streamhash", "-hash", "sha256", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        raise ReverseError(f"{Path(mp4).name}: ffmpeg cannot read its streams — {(r.stderr.strip().splitlines() or ['unknown error'])[-1]}")
    out = []
    for line in r.stdout.splitlines():
        m = re.match(r"^(\d+),(\w+),SHA256=([0-9a-f]+)$", line.strip())
        if m:
            out.append((int(m.group(1)), m.group(2), m.group(3)))
    return out


def read_tag(mp4):
    """The `reely_script` tag of an mp4 (None when it has none)."""
    r = subprocess.run([need("ffprobe"), "-v", "error", "-show_entries", "format_tags", "-of", "json", str(mp4)],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        raise ReverseError(f"{Path(mp4).name}: ffprobe cannot read it — {(r.stderr.strip().splitlines() or ['not a media file'])[-1]}")
    try:
        tags = (json.loads(r.stdout or "{}").get("format") or {}).get("tags") or {}
    except ValueError:
        return None
    return tags.get(TAG)


def embed(src, dst, text):
    """
    Remux `src` → `dst` with every packet copied and the tag set to `text`, then prove it: the streams' hashes before and
    after are equal and the tag reads back exactly. → {"bytes", "streams"}; raises ReverseError otherwise (dst removed).
    """
    src, dst = Path(src), Path(dst)
    with tempfile.TemporaryDirectory(prefix="reely-script-") as tmp:
        meta = Path(tmp) / "script.ffmeta"
        meta.write_text(";FFMETADATA1\n" + TAG + "=" + ffmetadata_escape(text) + "\n", encoding="utf-8")
        r = subprocess.run([need("ffmpeg"), "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", str(src), "-f", "ffmetadata", "-i", str(meta),
                            "-map", "0", "-map_metadata", "1", "-c", "copy", "-movflags", "+faststart+use_metadata_tags", str(dst)],
                           capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        dst.unlink(missing_ok=True)
        raise ReverseError(f"ffmpeg could not write the script into {dst.name}: {(r.stderr.strip().splitlines() or ['unknown error'])[-1]}")
    before, after = stream_hashes(src), stream_hashes(dst)
    if before != after or not before:
        dst.unlink(missing_ok=True)
        raise ReverseError(f"writing the script changed the streams ({before} → {after}) — the file is kept without it")
    if read_tag(dst) != text:
        dst.unlink(missing_ok=True)
        raise ReverseError("the script did not read back exactly from the remuxed file — the file is kept without it")
    return {"bytes": len(text), "streams": [f"{i},{kind},{h[:16]}" for i, kind, h in after]}


# ══════════════════════════ the script: what goes in ════════════════════════
def page_meta(html):
    """window.__VIDEO_META__ of a built page ({} without one)."""
    text = Path(html).read_text(encoding="utf-8", errors="replace")
    at = text.find("window.__VIDEO_META__=")
    if at < 0:
        return {}
    try:
        return json.JSONDecoder().raw_decode(text, at + len("window.__VIDEO_META__="))[0]
    except ValueError:
        return {}


def page_scene(html):
    """(file name, inlined text) of the scene file build.py put last into the page; (None, None) when it has none."""
    text = Path(html).read_text(encoding="utf-8", errors="replace")
    found = re.findall(r"<script>/\* (.*?) \*/\n(.*?)\n</script>", text, flags=re.S)
    return found[-1] if found else (None, None)


def find_source(html):
    """
    The scene file a page was built from: (path or None, text). build.py inlines the scene file last (js_safe'd), so a
    candidate in videos/, tests/ or the working folder is the source when its js_safe text is that script; without one the
    inlined text itself (unescaped) stands in, and nothing beside it (the narration manifest) can be found.
    """
    import build as builder
    name, inlined = page_scene(html)
    if not name or not name.endswith(".scene.js"):
        return None, None
    for d in (ROOT / "videos", ROOT / "tests", Path.cwd(), Path.cwd() / "videos"):
        f = d / name
        try:
            text = f.read_bytes().decode("utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        if builder.js_safe(text.replace("\r\n", "\n")) == inlined or builder.js_safe(text) == inlined:
            return f.resolve(), text
    return None, inlined.replace("<\\/script", "</script").replace("<\\!--", "<!--")


def ref(role, base, file, sha=None):
    """A file the video needs that is too big (or derived) to embed: its name and sha256 (None when it is not there)."""
    path = (Path(base) / file) if base else None
    have = sha256_file(path) if path and path.is_file() else None
    return {"role": role, "file": file, "sha256": have or sha}


def payload_for(html, scene=None, record=None, style=None, palette=None):
    """
    What record.py embeds for a built page: the scene file (`scene`, or found from the page), its narration manifest, the
    names and hashes of the audio, beats and analysis it names, the page meta, the record settings. → payload dict.
    """
    import build as builder
    html = Path(html)
    if scene:
        scene = Path(scene).resolve()
        text, source = scene.read_bytes().decode("utf-8"), "file"
    else:
        scene, text = find_source(html)
        if text is None:
            raise ReverseError(f"{html} carries no scene file (not a page build.py wrote?)")
        source = "file" if scene else "page"
    name = scene.name if scene else page_scene(html)[0]
    base = scene.parent if scene else None
    meta = builder.parse_meta(text)
    out = {"scene": {"file": name, "sha256": sha256_bytes(text.encode("utf-8")), "text": text}, "narration": None, "refs": []}
    nar = meta.get("narration")
    if nar:
        path = base / nar if base else None
        if nar.endswith(".json"):
            if path and path.is_file():
                body = path.read_bytes().decode("utf-8")
                out["narration"] = {"file": nar, "sha256": sha256_bytes(body.encode("utf-8")), "text": body}
                try:
                    m = json.loads(body)
                except ValueError:
                    m = {}
                if m.get("audio"):
                    out["refs"].append(ref("narration-audio", path.parent, m["audio"], m.get("audioSha256")))
            else:
                out["refs"].append(ref("narration", None, nar))
        else:  # //@narration voice.mp3: the audio itself
            out["refs"].append(ref("narration-audio", base, nar))
    music = builder.parse_kv(meta.get("music", ""))
    if music.get("file"):
        out["refs"].append(ref("music", base, music["file"]))
    if meta.get("beats") and "=" not in meta["beats"]:
        out["refs"].append(ref("beats", base, meta["beats"]))
    if meta.get("analysis"):
        out["refs"].append(ref("analysis", base, meta["analysis"]))
    out["meta"] = page_meta(html)
    where = None
    if scene:
        try:
            where = scene.relative_to(ROOT).as_posix()  # inside the repository: where `reely reverse` puts it back by default
        except ValueError:
            pass
    out["build"] = {"page": hashlib.sha1(html.read_bytes()).hexdigest(), "source": source, "path": where,
                    **({"style": style} if style else {}), **({"palette": palette} if palette else {})}
    out["record"] = dict(record or {})
    return out


# ══════════════════════════ restore ═════════════════════════════════════════
def write_exact(path, text, force):
    """Write `text` as UTF-8 bytes → 'written' | 'unchanged'; a different file there without `force` → 'differs'."""
    data = text.encode("utf-8")
    if path.exists():
        if path.read_bytes() == data:
            return "unchanged"
        if not force:
            return "differs"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return "written"


def restore(payload, out, force=False):
    """The payload's files written out (scene file at `out`, the manifest beside it) and checked → report dict."""
    out = Path(out)
    rep = {"kind": "reely", "digest": payload["digest"], "files": [], "refs": [], "meta": payload.get("meta"), "build": payload.get("build"), "record": payload.get("record")}
    todo = [("scene", out, payload["scene"])]
    if payload.get("narration"):
        todo.append(("narration", out.parent / payload["narration"]["file"], payload["narration"]))
    for role, path, f in todo:
        state = write_exact(path, f["text"], force)
        ok = state != "differs" and sha256_file(path) == f["sha256"]
        rep["files"].append({"role": role, "file": str(path), "sha256": f["sha256"], "state": state, "ok": ok})
    for r in payload.get("refs") or []:
        path = out.parent / r["file"]
        have = sha256_file(path) if path.is_file() else None
        rep["refs"].append(dict(r, path=str(path), found=have is not None, match=bool(have and r.get("sha256") and have == r["sha256"])))
    return rep


REF_ADVICE = {
    "narration-audio": "copy the recording there, or record it again with  reely narrate {scene}  (a new take: new timings, a new revision)",
    "narration": "the manifest was not beside the scene file when it was recorded:  reely narrate {scene}",
    "music": "copy the music file there (the build embeds it)",
    "beats": "copy it there, or measure the track again:  reely beats {scene}",
    "analysis": "copy it there, or measure the soundtrack again:  reely analyze {scene}",
}


def say_restore(rep, scene):
    over = {k: v for k, v in (rep.get("build") or {}).items() if k in ("style", "palette") and v}
    if over:  # record.py --style / --palette: the file says otherwise
        say("  ! it was recorded with " + " ".join(f"--{k} {v}" for k, v in over.items()) + " — record it the same way to get the same picture")
    for f in rep["files"]:
        mark = tint(32, "✓") if f["ok"] else tint(31, "✗")
        what = {"written": "restored", "unchanged": "already there, byte for byte", "differs": "is there and differs — not overwritten (--force)"}[f["state"]]
        say(f"  {mark} {f['role']:9s} {f['file']}  {what}" + (f" · sha256 {f['sha256'][:12]}…" if f["ok"] else ""))
    for r in rep["refs"]:
        if r["match"]:
            say(f"  {tint(32, '✓')} {r['role']:9s} {r['path']}  found, sha256 matches")
        elif r["found"]:
            say(f"  ! {r['role']:9s} {r['path']}  is there but is not the file this video was recorded with (sha256 {str(r.get('sha256'))[:12]}…)")
        else:
            say(f"  ! {r['role']:9s} {r['path']}  not here ({'sha256 ' + r['sha256'][:12] + '…' if r.get('sha256') else 'its hash was not recorded'}) — " + REF_ADVICE[r["role"]].format(scene=scene))


# ══════════════════════════ any other mp4: measure ══════════════════════════
def probe_video(mp4):
    """(fps, duration, width, height, has_audio) of the first video stream."""
    r = subprocess.run([need("ffprobe"), "-v", "error", "-show_entries", "stream=codec_type,width,height,avg_frame_rate,r_frame_rate:format=duration", "-of", "json", str(mp4)],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        raise ReverseError(f"{Path(mp4).name}: ffprobe cannot read it — {(r.stderr.strip().splitlines() or ['not a media file'])[-1]}")
    info = json.loads(r.stdout or "{}")
    streams = info.get("streams") or []
    v = next((s for s in streams if s.get("codec_type") == "video"), None)
    if not v:
        raise ReverseError(f"{Path(mp4).name} has no video stream — reverse reads a picture")

    def rate(x):
        try:
            a, b = (x or "0/1").split("/")
            return float(a) / float(b) if float(b) else 0.0
        except ValueError:
            return 0.0
    fps = rate(v.get("avg_frame_rate")) or rate(v.get("r_frame_rate")) or 24.0
    return fps, float((info.get("format") or {}).get("duration") or 0), int(v["width"]), int(v["height"]), any(s.get("codec_type") == "audio" for s in streams)


def decode_frames(mp4, fps, width, height):
    """Every frame at DECODE_W px wide, RGB → uint8 array [n, h, w, 3] (frame k is the picture at k / fps)."""
    import numpy as np
    w = DECODE_W
    h = max(2, int(round(w * height / max(1, width) / 2)) * 2)
    r = subprocess.run([need("ffmpeg"), "-hide_banner", "-loglevel", "error", "-nostdin", "-i", str(mp4), "-an", "-vf", f"scale={w}:{h}:flags=area,format=rgb24",
                        "-fps_mode", "cfr", "-r", f"{fps:.6f}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True)
    if r.returncode != 0:
        raise ReverseError(f"{Path(mp4).name}: ffmpeg cannot decode its picture — {(r.stderr.decode('utf-8', 'replace').strip().splitlines() or ['unknown error'])[-1]}")
    n = len(r.stdout) // (w * h * 3)
    if n < 2:
        raise ReverseError(f"{Path(mp4).name}: fewer than two frames could be decoded")
    return np.frombuffer(r.stdout[:n * w * h * 3], dtype=np.uint8).reshape(n, h, w, 3)


def frame_diffs(frames):
    """d[k] = mean |frame k − frame k−1| over RGB, 0…255 (d[0] = 0)."""
    import numpy as np
    d = np.zeros(len(frames))
    for k in range(1, len(frames)):
        d[k] = float(np.abs(frames[k].astype(np.int16) - frames[k - 1].astype(np.int16)).mean())
    return d


def find_cuts(d, fps):
    """Frames where a new shot starts: a difference that stands out of its neighbourhood and is the largest within ±2 frames."""
    import numpy as np
    cuts = []
    n = len(d)
    for k in range(1, n):
        near = np.concatenate([d[max(1, k - CUT_WIN):k], d[k + 1:k + 1 + CUT_WIN]])
        base = float(np.median(near)) if len(near) else 0.0
        if d[k] < max(CUT_MIN, CUT_FACTOR * base + CUT_ADD):
            continue
        if d[k] < d[max(1, k - 2):k + 3].max():
            continue
        if cuts and k - cuts[-1] < max(2, round(0.25 * fps)):  # a flash: two jumps a moment apart are one cut
            if d[k] > d[cuts[-1]]:
                cuts[-1] = k
            continue
        cuts.append(k)
    return cuts


def cut_info(d, k, fps):
    """
    A cut as data: its frame and time (the largest jump), and the frames around it that still change by a tenth of that
    (at most a second either way): `span`, the first and last frame that changed. One or two frames: `hard`; more: `soft`
    — a wipe or a dissolve (its `t` is still the largest jump).
    """
    floor, reach = max(1.0, 0.1 * float(d[k])), max(1, round(fps))
    a = k
    while a - 1 >= max(1, k - reach) and d[a - 1] > floor:
        a -= 1
    b = k
    while b + 1 < min(len(d), k + reach + 1) and d[b + 1] > floor:
        b += 1
    hard = b - a + 1 <= 2
    return {"frame": k, "t": round(k / fps, 3), "diff": round(float(d[k]), 2), "kind": "hard" if hard else "soft",
            "span": [round(a / fps, 3), round(b / fps, 3)]}


def scene_spans(cuts, n, fps):
    """The shots as (first frame, end frame) pairs."""
    edges = [0] + list(cuts) + [n]
    return [(edges[i], edges[i + 1]) for i in range(len(edges) - 1)]


def plan_durations(spans, fps):
    """
    The scaffold's scenes from the shots: [(seconds, [shot indices])]. A shot under 1.5 s joins the scene before it (the
    first one the scene after it), one over 60 s is split evenly; the total stays the video's length.
    """
    groups = []
    for i, (a, b) in enumerate(spans):
        d = (b - a) / fps
        if groups and (d < SCENE_MIN or groups[-1][0] < SCENE_MIN):
            groups[-1] = (groups[-1][0] + d, groups[-1][1] + [i])
        else:
            groups.append((d, [i]))
    if len(groups) > 1 and groups[-1][0] < SCENE_MIN:
        last = groups.pop()
        groups[-1] = (groups[-1][0] + last[0], groups[-1][1] + last[1])
    out = []
    for d, shots in groups:
        parts = max(1, math.ceil(d / SCENE_MAX - 1e-9))
        out.extend([(d / parts, shots)] * parts)
    if len(out) == 1 and out[0][0] < SCENE_MIN:  # the whole file is shorter than a scene
        out = [(SCENE_MIN, out[0][1])]
    return out


def median_cut(px, k=PALETTE_K):
    """
    A median cut of pixels [n, 3] → [(rgb tuple, share 0…1)], largest share first. Deterministic: the box with the widest
    channel range (ties: the most pixels, then the lowest index) is split at its median along that channel.
    """
    import numpy as np
    px = np.asarray(px, dtype=np.int32).reshape(-1, 3)
    if not len(px):
        return []
    boxes = [px]
    while len(boxes) < k:
        best, key = None, None
        for i, b in enumerate(boxes):
            if len(b) < 2:
                continue
            rng = b.max(axis=0) - b.min(axis=0)
            c = int(rng.argmax())
            if rng[c] == 0:
                continue
            cand = (int(rng[c]), len(b), -i)
            if key is None or cand > key:
                best, key = (i, c), cand
        if best is None:
            break
        i, c = best
        b = boxes.pop(i)
        b = b[np.argsort(b[:, c], kind="stable")]
        cut = len(b) // 2
        boxes[i:i] = [b[:cut], b[cut:]]
    total = len(px)
    cols = [(tuple(int(round(x)) for x in b.mean(axis=0)), len(b) / total) for b in boxes if len(b)]
    merged = []  # boxes that came out the same colour are one colour
    for c, s in cols:
        for j, (m, t) in enumerate(merged):
            if sum(abs(x - y) for x, y in zip(c, m)) <= 24:
                w = t + s
                merged[j] = (tuple(int(round((x * t + y * s) / w)) for x, y in zip(m, c)), w)
                break
        else:
            merged.append((c, s))
    merged.sort(key=lambda cs: (-cs[1], cs[0]))
    return [(c, round(s, 4)) for c, s in merged]


def hexc(rgb):
    return "#" + "".join(f"{max(0, min(255, int(round(x)))):02x}" for x in rgb)


def luma(rgb):
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]


def mix(a, b, k):
    return tuple(x + (y - x) * k for x, y in zip(a, b))


def hue_sat(rgb):
    import colorsys
    h, l, s = colorsys.rgb_to_hls(*(x / 255 for x in rgb))
    return h * 360, s, l


def mood_of(rgb):
    """The scene `bg` mood closest to a colour: dark → night, saturated → vivid, warm hues → warm, blue-green → cool, pale → soft, else day."""
    h, s, l = hue_sat(rgb)
    if l < 0.22:
        return "night"
    if s > 0.75 and 0.3 < l < 0.75:
        return "vivid"
    if s < 0.18:
        return "soft" if l > 0.6 else "day"
    if h < 70 or h >= 330:
        return "warm"
    if 160 <= h < 260:
        return "cool"
    return "day"


def sample_frames(a, b, count=PALETTE_FRAMES):
    """Up to `count` frame indices spread over [a, b), away from its first and last tenth."""
    lo, hi = a + (b - a) // 10, max(a + (b - a) // 10 + 1, b - (b - a) // 10)
    if hi - lo <= count:
        return list(range(lo, hi))
    if count == 1:
        return [(lo + hi) // 2]
    return [lo + (hi - lo - 1) * i // (count - 1) for i in range(count)]


def windows_of(values, fps, duration, window=WINDOW, skip=()):
    """Means of per-frame `values` over consecutive windows of `window` s (frames in `skip` left out) → (times, means)."""
    import numpy as np
    n = max(1, int(math.ceil(duration / window - 1e-9)))
    times, out, skip = [], [], set(skip)
    for i in range(n):
        a, b = int(round(i * window * fps)), int(round((i + 1) * window * fps))
        vals = [values[k] for k in range(a, min(b, len(values))) if k not in skip and k > 0]
        times.append(round(min(duration, (i + 0.5) * window), 3))
        out.append(round(float(np.mean(vals)), 3) if vals else (out[-1] if out else 0.0))
    return times, out


def loudness_windows(mp4, duration, window=WINDOW):
    """Momentary LUFS per window (ffmpeg ebur128 every 0.1 s, the mean of the points inside), −70 for silence; None without audio."""
    import qa
    c = qa.loudness_curve(mp4)
    if not c["t"]:
        return None
    n = max(1, int(math.ceil(duration / window - 1e-9)))
    out = []
    for i in range(n):
        pts = [max(-70.0, m) for t, m in zip(c["t"], c["M"]) if i * window <= t - 0.05 < (i + 1) * window]
        out.append(round(sum(pts) / len(pts), 2) if pts else (out[-1] if out else -70.0))
    return {"values": out, "integrated": c.get("I"), "truePeak": c.get("TP")}


def tempo_of(mp4):
    """tools/beats.py on the soundtrack → {tempo, confidence, steady, why} (tempo None when it hears no pulse)."""
    from tools import beats as B
    try:
        x = B.decode(mp4)
    except B.BeatsError as e:
        return {"tempo": None, "confidence": 0.0, "steady": False, "why": str(e)}
    res = B.analyse(x)
    return {"tempo": None if res["tempo"] is None else round(float(res["tempo"]), 2), "confidence": float(res["tempoConfidence"]), "steady": bool(res["steady"]),
            "candidates": [[round(float(b), 2), round(float(c), 2)] for b, c in res["analysis"]["candidates"]], "why": res["analysis"].get("why")}


def normalise(values):
    """Values → 0…1 between their 5th and 95th percentile; a flat curve is 0.5 throughout."""
    import numpy as np
    v = np.asarray(values, dtype=float)
    lo, hi = np.percentile(v, 5), np.percentile(v, 95)
    if hi - lo < 1e-9:
        return [0.5] * len(v)
    return [float(x) for x in np.clip((v - lo) / (hi - lo), 0, 1)]


def tension_curve(times, motion, loud, duration, max_points=30):
    """The measured tension: motion and loudness normalised, averaged, smoothed over 3 s → points [[t, value]] for `tension:`."""
    import numpy as np
    m = normalise(motion)
    v = np.asarray(m if loud is None else [(a + b) / 2 for a, b in zip(m, normalise(loud))], dtype=float)
    k = max(1, int(round(3.0 / WINDOW)))
    pad = np.pad(v, (k // 2, k - 1 - k // 2), mode="edge")
    smooth = np.convolve(pad, np.ones(k) / k, mode="valid")
    step = max(2.0, duration / max_points)
    pts, t = [], 0.0
    while t < duration - 1e-6:
        pts.append(t)
        t += step
    pts.append(duration)
    tt = np.asarray(times, dtype=float)
    out = []
    for t in pts:
        val = float(np.interp(t, tt, smooth)) if len(tt) else 0.5
        out.append([round(t, 2), round(0.1 + 0.8 * val, 2)])
    return out


def measure(mp4, say=say):
    """Every measurement of a foreign mp4 → dict (what reverse.latest.json holds)."""
    import numpy as np
    fps, duration, width, height, has_audio = probe_video(mp4)
    frames = decode_frames(mp4, fps, width, height)
    n = len(frames)
    duration = n / fps  # the frames are the truth: the container's duration can include an audio tail
    d = frame_diffs(frames)
    cuts = find_cuts(d, fps)
    spans = scene_spans(cuts, n, fps)
    shots = []
    for i, (a, b) in enumerate(spans):
        idx = sample_frames(a, b)
        px = frames[idx].reshape(-1, 3)
        pal = median_cut(px)
        hh = frames.shape[1]
        top = tuple(float(x) for x in frames[idx, : hh // 2].reshape(-1, 3).mean(axis=0))
        bottom = tuple(float(x) for x in frames[idx, hh // 2:].reshape(-1, 3).mean(axis=0))
        moving = float(np.mean(d[a + 1:b])) if b - a > 1 else 0.0
        shots.append({"shot": i + 1, "start": round(a / fps, 3), "end": round(b / fps, 3), "frames": [a, b], "duration": round((b - a) / fps, 3),
                      "palette": [{"color": hexc(c), "share": s} for c, s in pal], "top": hexc(top), "bottom": hexc(bottom),
                      "mood": mood_of(pal[0][0]) if pal else "day", "motion": round(moving, 3)})
    times, motion = windows_of(d, fps, duration, skip=cuts)
    loud = loudness_windows(mp4, duration) if has_audio else None
    tempo = tempo_of(mp4) if has_audio else {"tempo": None, "confidence": 0.0, "steady": False, "why": "the file has no audio stream"}
    per = lambda a, b: max(1, min(2 * PALETTE_FRAMES, round(PALETTE_FRAMES * len(spans) * (b - a) / n)))  # noqa: E731 - frames ∝ the shot's length
    every = np.concatenate([frames[sample_frames(a, b, per(a, b))].reshape(-1, 3) for a, b in spans])
    overall = median_cut(every)
    return {"kind": "foreign", "file": str(mp4), "fps": round(fps, 4), "frames": n, "duration": round(duration, 3), "size": [width, height],
            "cuts": [cut_info(d, k, fps) for k in cuts], "shots": shots,
            "palette": [{"color": hexc(c), "share": s} for c, s in overall],
            "motion": {"window": WINDOW, "t": times, "values": motion},
            "loudness": None if loud is None else {"window": WINDOW, "t": times, **loud},
            "tempo": tempo}


# ══════════════════════════ any other mp4: the scaffold ═════════════════════
def rgb_of(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def palette_line(meas, moods):
    """`//@palette` key=value pairs from the measured colours: paper (light), ink (dark), accent, colors, mood backgrounds."""
    cols = [rgb_of(c["color"]) for c in meas["palette"]] or [(128, 128, 128)]
    light, dark = max(cols, key=luma), min(cols, key=luma)
    paper = light if luma(light) >= 150 else mix(light, (255, 255, 255), 0.75)
    ink = dark if luma(dark) <= 70 else mix(dark, (0, 0, 0), 0.75)
    pool = [c for c in cols if c not in (light, dark)] or cols  # the accent is a third colour where there is one
    accent = max(pool, key=lambda c: (hue_sat(c)[1] * (1 - abs(hue_sat(c)[2] - 0.5) * 2), -pool.index(c)))
    colors = list(cols[:6])
    while len(colors) < 3:  # a video of one or two colours: lighter and darker shades of them
        base = colors[len(colors) % len(cols) - 1] if colors else (128, 128, 128)
        colors.append(mix(base, (255, 255, 255) if len(colors) % 2 else (0, 0, 0), 0.35))
    parts = [f"paper={hexc(paper)}", f"ink={hexc(ink)}", f"accent={hexc(accent)}", "colors=" + ",".join(hexc(c) for c in colors)]
    for mood in MOODS:
        if mood in moods:
            s = moods[mood]
            parts.append(f"{mood}={s['top']},{s['bottom']}")
    return " ".join(parts)


def music_line(meas, tension_mean):
    t = meas["tempo"]
    tempo = t.get("tempo")
    if tempo:
        while tempo > 200:
            tempo /= 2
        while tempo < 40:
            tempo *= 2
    mood = "playful" if tempo and tempo >= 120 and tension_mean < 0.6 else "tense" if tension_mean >= 0.6 else "calm" if tension_mean < 0.35 else "wonder"
    return f"mood={mood} key=C tempo={round(tempo) if tempo else 100} lock=off arp=on sub=on", tempo


def js_str(s):
    return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"


def scaffold(meas, title):
    """The scene file text for a measured mp4: it builds as it is; every TODO is the author's."""
    plan = plan_durations([tuple(s["frames"]) for s in meas["shots"]], meas["fps"])
    durs = [round(d, 3) for d, _ in plan]
    durs[-1] = round(durs[-1] + (sum(d for d, _ in plan) - sum(durs)), 3)  # the rounding stays inside the last scene
    total = round(sum(durs), 3)
    moods, scenes = {}, []
    for i, (d, shots) in enumerate(plan):
        first = meas["shots"][shots[0]]
        mood = first["mood"]
        moods.setdefault(mood, first)
        cols = ", ".join(c["color"] for c in first["palette"][:4])
        start = sum(durs[:i])
        scenes.append(f"      // {i + 1}. {start:.2f}–{start + durs[i]:.2f} s · shot{'s' if len(shots) > 1 else ''} {', '.join(str(s + 1) for s in shots)}"
                      f" · colours {cols} · motion {first['motion']:.1f}\n"
                      f"      {{\n        bg: '{mood}',\n        title: {js_str(f'TODO scene {i + 1} *title*')},\n"
                      f"        // say: {js_str(f'TODO: what the narrator says in scene {i + 1}.')},   (with //@narration and reely narrate)\n      }},")
    loud = meas["loudness"]["values"] if meas.get("loudness") else None
    curve = tension_curve(meas["motion"]["t"], meas["motion"]["values"], loud, total)
    curve[-1][0] = total
    mean = sum(v for _, v in curve) / len(curve)
    music, tempo = music_line(meas, mean)
    t = meas["tempo"]
    heard = (f"{t['tempo']:.1f} BPM measured (confidence {t['confidence']:.2f}{', steady' if t.get('steady') else ''})" if t.get("tempo")
             else f"no tempo measured ({t.get('why') or 'no pulse'}): 100 BPM is a placeholder")
    bg = meas["palette"][0]["color"] if meas["palette"] else "#10131f"
    ui = "#ffffff" if luma(rgb_of(bg)) < 140 else "#111111"
    pts = ", ".join(f"[{t_}, {v}]" for t_, v in curve)
    src = Path(meas["file"]).name
    return f"""//@title {title}
//@bg {bg}
//@ui {ui}
//@style flat
//@palette {palette_line(meas, moods)}
//@fonts default
//@music {music}
//@durations {', '.join(f'{d:g}' for d in durs)}
//
// Scaffolded by `reely reverse` from {src}: {len(meas['shots'])} shot(s) in {meas['duration']:.2f} s at {meas['fps']:g} fps,
// cut into {len(plan)} scene(s) (a shot under {SCENE_MIN:g} s joins the scene before it). {heard}.
// //@bg is the video's main colour, //@palette its colours (paper, ink and the mood backgrounds are the scenes' own);
// the tension curve below follows the measured motion and loudness. Every measurement: out/<name>/reverse.latest.json.
// Next: write each scene's title and block (CLAUDE.md, the block catalog). For a narrated video uncomment every `say`,
// replace //@durations with //@narration <name>.narration.json and run  reely narrate  (a `say` needs the manifest:
// the narration then sets the scene lengths).
(function () {{
  'use strict';
  Reel.video({{
    tension: [{pts}],
    scenes: [
{chr(10).join(scenes)}
    ],
  }});
}})();
"""


# ══════════════════════════ the command ═════════════════════════════════════
def stem_of(path):
    return re.sub(r"\.scene$", "", Path(path).stem)


def target(out, default_name):
    if not out:
        return ROOT / "videos" / default_name
    p = Path(out)
    if p.is_dir() or str(out).endswith(("/", "\\")):
        return p / default_name
    if not p.name.endswith(".scene.js"):
        raise ReverseError(f"--out {out}: a scene file is named <name>.scene.js — e.g. --out {p.with_name(stem_of(p) + '.scene.js')}")
    return p


def report_path(name):
    d = ROOT / "out" / name
    d.mkdir(parents=True, exist_ok=True)
    return d / "reverse.latest.json"


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely reverse", description="An mp4 back into a scene file", formatter_class=argparse.RawDescriptionHelpFormatter, epilog=__doc__)
    ap.add_argument("mp4")
    ap.add_argument("--out", help="the scene file to write (default: where the recorded scene file was in this repository, else videos/<its name>; "
                                  "for any other mp4 videos/<mp4 name>.scene.js); a folder puts it inside")
    ap.add_argument("--force", action="store_true", help="overwrite files that are there and differ")
    ap.add_argument("--foreign", action="store_true", help="measure the file and scaffold a scene file, even when it carries a Reely script")
    ap.add_argument("--show", action="store_true", help="print what the file's embedded script holds; write nothing")
    ap.add_argument("--title", help="//@title of a scaffold (default: from the file name)")
    a = ap.parse_args(argv)
    mp4 = Path(a.mp4)
    if not mp4.is_file():
        say(f"{tint(31, '✗')} not found: {mp4}")
        return 2
    try:
        tag = None if a.foreign else read_tag(mp4)
        if tag is not None:
            payload, problem = unpack(tag)
            if problem:
                say(f"{tint(31, '✗')} {mp4.name}: {problem}\n  nothing written — `reely reverse {a.mp4} --foreign` measures the picture and sound instead")
                return 1
            sc = payload["scene"]
            if a.show:
                say(f"{mp4.name}: {FORMAT} · digest {payload['digest'][:16]}… ✓")
                say(f"  scene      {sc['file']}  ({len(sc['text'].encode('utf-8')):,} bytes, sha256 {sc['sha256'][:12]}…, from the {payload.get('build', {}).get('source', 'file')})")
                if payload.get("narration"):
                    say(f"  narration  {payload['narration']['file']}  ({len(payload['narration']['text'].encode('utf-8')):,} bytes)")
                for r in payload.get("refs") or []:
                    say(f"  {r['role']:10s} {r['file']}  sha256 {str(r.get('sha256'))[:12]}…")
                say(f"  recorded   {json.dumps(payload.get('record'), sort_keys=True)}")
                return 0
            home = (payload.get("build") or {}).get("path")
            out = target(a.out, sc["file"]) if a.out or not home or ".." in Path(home).parts else ROOT / home
            rep = restore(payload, out, a.force)
            rep["file"] = str(mp4)
            path = report_path(stem_of(out))
            path.write_text(json.dumps(rep, indent=1) + "\n", encoding="utf-8")
            say(f"{mp4.name}: a Reely file · {FORMAT} · digest {payload['digest'][:16]}… ✓" + (" · the scene text came from the page (its file was not found when it was recorded)" if payload.get("build", {}).get("source") == "page" else ""))
            say_restore(rep, out)
            say(f"  report     {path}")
            return 0 if all(f["ok"] for f in rep["files"]) else 1
        if a.show:
            say(f"{mp4.name} carries no Reely script" + (" (--foreign)" if a.foreign else "") + f" — `reely reverse {a.mp4}` measures it into a scaffold")
            return 0
        out = target(a.out, re.sub(r"[^\w-]+", "-", mp4.stem.lower()).strip("-") + ".scene.js")
        say(f"{mp4.name}: no Reely script — measuring the picture and the sound …")
        meas = measure(mp4)
        title = a.title or (re.sub(r"[-_.]+", " ", mp4.stem).strip().capitalize() or "Reversed")
        text = scaffold(meas, title)
        state = write_exact(out, text, a.force)
        meas["scaffold"] = {"file": str(out), "state": state}
        path = report_path(stem_of(out))
        path.write_text(json.dumps(meas, indent=1) + "\n", encoding="utf-8")
        t = meas["tempo"]
        say(f"  {meas['duration']:.2f} s at {meas['fps']:g} fps · {len(meas['cuts'])} cut(s)" + (": " + ", ".join(f"{c['t']:.2f} s" for c in meas["cuts"][:12]) + (" …" if len(meas["cuts"]) > 12 else "") if meas["cuts"] else ""))
        say(f"  palette {' '.join(c['color'] for c in meas['palette'])} · tempo " + (f"{t['tempo']:.1f} BPM (confidence {t['confidence']:.2f})" if t.get("tempo") else f"none ({t.get('why') or 'no pulse'})"))
        if state == "differs":
            say(f"{tint(31, '✗')} {out} is there and differs — not overwritten (--force); the measurements are in {path}")
            return 1
        say(f"{tint(32, '✓')} {out}  ({'written' if state == 'written' else 'unchanged'}) · report {path}")
        say(f"  next: write each scene's title and block, then   reely build {out}   (a narrated video: see the file's comment)")
        return 0
    except ReverseError as e:
        say(f"{tint(31, '✗')} {e}")
        return 2


if __name__ == "__main__":
    sys.exit(main())
