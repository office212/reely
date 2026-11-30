#!/usr/bin/env python3
"""
record.py — one command in, finished mp4 out.

    python record.py videos/seed.scene.js          # build, capture, encode, mux
    python record.py out/seed/index.html           # record an existing build
    python record.py videos/seed.scene.js --scenes 4,7   # re-render two scenes only

Pipeline
  1. (scene file given) build.py bundles it into out/<name>/index.html
  2. headless Chromium opens it in capture mode; for every frame k of
     80 s × 24 fps = 1920 it calls window.seek(k / fps) and screenshots the
     clean 1080×1920 frame as PNG. The player is a pure function of time, so
     scenes are captured in parallel by several browsers and still match
     a single-pass render bit for bit.
  3. each scene's 192 frames are encoded to their own H.264 segment
     (libx264, High profile, yuv420p, BT.709) — written to a temporary name and
     renamed only when ffmpeg exits 0, so a stopped run never leaves a bad file
  4. the soundtrack is rendered by the page itself through an
     OfflineAudioContext (same timeline as playback), normalised to −16 LUFS
     with a −1 dBTP true-peak limit, and pulled out as WAV
  5. segments are joined with the concat demuxer (-c copy) and the audio is
     muxed as AAC (-c:v copy). The result is verified with ffprobe.
Segments are kept, so --scenes re-renders only what changed.
"""
import argparse
import base64
import json
import multiprocessing as mp
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

W, H, SCENES, SCENE = 1080, 1920, 10, 8  # frame size, scene count, seconds per scene
# GPU off: Canvas 2D is rasterised by Skia on the CPU and WebGL by the SwiftShader that ships inside Chromium, with fixed
# colour and font settings. No GPU, driver or system GL is in the loop, so the same browser draws the same frame every run.
CHROME_ARGS = ["--disable-gpu", "--enable-unsafe-swiftshader", "--force-color-profile=srgb", "--font-render-hinting=none", "--disable-lcd-text",
               "--hide-scrollbars", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--disable-background-timer-throttling",
               "--disable-renderer-backgrounding", "--allow-file-access-from-files"]
GPU_ARGS = [a for a in CHROME_ARGS if a != "--disable-gpu"] + ["--ignore-gpu-blocklist", "--enable-gpu-rasterization"]  # --gpu: use the real one


def console():
    """UTF-8 output on every platform — a Windows pipe or log file defaults to a legacy code page."""
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")


def tint(code, text):
    """ANSI colour on terminals that understand it; plain text in logs, pipes and the legacy Windows console."""
    ok = sys.stdout.isatty() and not os.environ.get("NO_COLOR") and (os.name != "nt" or os.environ.get("WT_SESSION") or os.environ.get("TERM"))
    return f"\033[{code}m{text}\033[0m" if ok else text


RENDERER_JS = """() => { try { const gl = document.createElement('canvas').getContext('webgl'), e = gl.getExtension('WEBGL_debug_renderer_info');
  return String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch (err) { return 'unknown'; } }"""


def fail(msg):
    print(f"\n{tint(31, 'RECORD FAILED')}  {msg}", file=sys.stderr)
    sys.exit(2)


def launch(p, chrome=None, gpu=False):
    """Playwright's Chromium if installed, else a system Chrome/Chromium. gpu=True lets Chrome use the real GPU."""
    args = GPU_ARGS if gpu else CHROME_ARGS
    if chrome:
        return p.chromium.launch(executable_path=chrome, headless=True, args=args)
    tried = []
    for kw in ({}, {"channel": "chrome"}, *({"executable_path": x} for x in filter(None, map(shutil.which, ["google-chrome", "chromium", "chromium-browser", "chrome"])))):
        try:
            return p.chromium.launch(headless=True, args=args, **kw)
        except Exception as e:  # noqa: BLE001 - try the next candidate
            tried.append(str(e).splitlines()[0])
    raise RuntimeError("no usable Chromium — run `playwright install chromium` or pass --chrome /path/to/chrome\n  " + "\n  ".join(tried))


def open_player(browser, html):
    page = browser.new_page(viewport={"width": W, "height": H}, device_scale_factor=1)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(Path(html).resolve().as_uri() + "?capture=1")
    page.wait_for_function("window.__ready === true || !!window.__error", timeout=120_000)
    err = page.evaluate("window.__error || null")
    if err:
        raise RuntimeError(f"player failed to boot: {err}")
    return page, errors


def ffmpeg(args, what):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        raise RuntimeError(f"ffmpeg failed while {what}:\n{r.stderr.strip()[-1500:]}")


def encode_segment(frames_dir, ext, seg, fps, crf, preset):
    """PNG frames of one scene -> one H.264 segment. Temp name first, rename on success."""
    tmp = seg.with_name(seg.stem + ".tmp.mp4")
    ffmpeg(["-framerate", str(fps), "-start_number", "0", "-i", str(frames_dir / f"f_%05d.{ext}"),
            "-vf", "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p",
            "-c:v", "libx264", "-profile:v", "high", "-pix_fmt", "yuv420p", "-crf", str(crf), "-preset", preset,
            "-g", str(fps * 4), "-bf", "2", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
            "-video_track_timescale", "24000", "-an", str(tmp)], f"encoding {seg.name}")
    os.replace(tmp, seg)


def worker(job):
    """One process = one browser. Captures and encodes its share of scenes (and optionally bounces the audio)."""
    from playwright.sync_api import sync_playwright
    html, work, scenes, fps, ext, crf, preset, chrome, audio, keep, gpu, q = job
    work = Path(work)
    try:
        with sync_playwright() as p:
            browser = launch(p, chrome, gpu)
            page, errors = open_player(browser, html)
            if audio:  # the page renders its own soundtrack offline, exactly as scheduled for playback
                t0 = time.time()
                stats = page.evaluate("Reel.audio.bounce({ sampleRate: 48000 })")
                size, data = 1 << 20, bytearray()
                for i in range((stats["bytes"] + size - 1) // size):
                    data += base64.b64decode(page.evaluate("([i, s]) => Reel.audio.wavChunk(i, s)", [i, size]))
                tmp = work / "audio.tmp.wav"
                tmp.write_bytes(data)
                os.replace(tmp, work / "audio.wav")
                stats["seconds"] = round(time.time() - t0, 1)
                q.put(("audio", stats))
            n = fps * SCENE
            for s in scenes:
                t0 = time.time()
                fdir = work / f"frames_{s:02d}"
                shutil.rmtree(fdir, ignore_errors=True)
                fdir.mkdir(parents=True)
                for k in range(n):
                    page.evaluate("t => window.seek(t)", (s * n + k) / fps)       # frame-exact: time is the only input
                    page.screenshot(path=str(fdir / f"f_{k:05d}.{ext}"), type="png" if ext == "png" else "jpeg",
                                    clip={"x": 0, "y": 0, "width": W, "height": H}, **({} if ext == "png" else {"quality": 92}))
                    if k % 48 == 47:
                        q.put(("tick", s, k + 1))
                if errors:
                    raise RuntimeError(f"page error while rendering scene {s + 1}: {errors[0]}")
                encode_segment(fdir, ext, work / f"seg_{s:02d}.mp4", fps, crf, preset)
                if not keep:
                    shutil.rmtree(fdir, ignore_errors=True)
                q.put(("scene", s, round(time.time() - t0, 1)))
            if audio:  # asked after the last frame, so the probe cannot touch a captured one
                q.put(("renderer", page.evaluate(RENDERER_JS)))
            browser.close()
        q.put(("done", os.getpid()))
    except Exception as e:  # noqa: BLE001 - reported to the parent, which aborts the run
        q.put(("error", f"{type(e).__name__}: {e}"))


def probe(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-show_entries", "stream=codec_type,codec_name,profile,pix_fmt,width,height,r_frame_rate,nb_read_frames,sample_rate,channels:format=duration,size",
                        "-of", "json", str(path)], capture_output=True, text=True, encoding="utf-8", errors="replace")
    return json.loads(r.stdout or "{}")


def parse_scenes(s):
    out = set()
    for part in s.split(","):
        a, _, b = part.strip().partition("-")
        out.update(range(int(a), int(b or a) + 1))
    bad = [x for x in out if not 1 <= x <= SCENES]
    if bad:
        fail(f"--scenes: {bad} out of range 1–{SCENES}")
    return sorted(x - 1 for x in out)


def main():
    ap = argparse.ArgumentParser(description="Render a Reel video to mp4 (frame-exact, headless)")
    ap.add_argument("input", help="a *.scene.js file (built first) or a built out/<name>/index.html")
    ap.add_argument("--out", help="output mp4 (default: out/<name>/<name>.mp4)")
    ap.add_argument("--fps", type=int, default=24)
    ap.add_argument("--workers", type=int, default=max(1, min(4, (os.cpu_count() or 2))), help="parallel browsers (default: CPU count, max 4)")
    ap.add_argument("--scenes", help="only re-render these scenes, e.g. 3,7-8 (other segments are reused)")
    ap.add_argument("--crf", type=int, default=18)
    ap.add_argument("--preset", default="medium")
    ap.add_argument("--jpeg", action="store_true", help="capture JPEG q92 instead of PNG (faster, slightly lossy)")
    ap.add_argument("--keep-frames", action="store_true")
    ap.add_argument("--no-audio", action="store_true")
    ap.add_argument("--style", help="(scene file input) override //@style")
    ap.add_argument("--name", help="(scene file input) output folder name")
    ap.add_argument("--chrome", help="path to a Chrome/Chromium binary")
    ap.add_argument("--gpu", action="store_true", help="render on the real GPU (much faster for the 3D style; pixels may differ slightly between machines)")
    a = ap.parse_args()
    console()

    for tool in ("ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            fail(f"{tool} is not installed or not on PATH")
    try:
        import playwright  # noqa: F401
    except ImportError:
        fail("Playwright is missing:  pip install playwright && playwright install chromium")

    src = Path(a.input)
    if not src.is_file():
        fail(f"not found: {src}")
    if src.suffix == ".js":
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import build as builder
        try:
            html = builder.build(src, a.style, a.name)
        except builder.BuildError as e:
            builder.die(e.args[0])
    else:
        html = src.resolve()
    name = html.parent.name
    out = Path(a.out).resolve() if a.out else html.parent / f"{name}.mp4"
    work = html.parent / ".record"
    work.mkdir(exist_ok=True)
    ext = "jpg" if a.jpeg else "png"

    todo = parse_scenes(a.scenes) if a.scenes else list(range(SCENES))
    if a.scenes:
        missing = [s + 1 for s in range(SCENES) if s not in todo and not (work / f"seg_{s:02d}.mp4").is_file()]
        if missing:
            fail(f"--scenes needs existing segments for the other scenes; missing {missing}. Run once without --scenes.")
    else:
        for f in work.glob("seg_*.mp4"):
            f.unlink()

    n_workers = max(1, min(a.workers, len(todo)))
    total = len(todo) * a.fps * SCENE
    print(f"recording {name}: {len(todo)} scene(s) · {total} frames @ {a.fps} fps · {W}×{H} · {n_workers} browser(s) · {ext.upper()} → libx264 crf {a.crf}")
    t0 = time.time()
    ctx = mp.get_context("spawn")
    q = ctx.Queue()
    shares = [todo[i::n_workers] for i in range(n_workers)]
    procs = [ctx.Process(target=worker, args=((str(html), str(work), share, a.fps, ext, a.crf, a.preset, a.chrome, i == 0 and not a.no_audio, a.keep_frames, a.gpu, q),)) for i, share in enumerate(shares)]
    for p in procs:
        p.start()
    done, frames, finished, audio, renderer = 0, {}, 0, None, None
    try:
        while finished < len(procs):
            try:
                msg = q.get(timeout=1.0)
            except Exception:  # noqa: BLE001 - queue.Empty: check the workers are still alive
                if any(p.exitcode not in (None, 0) for p in procs):
                    raise RuntimeError("a capture process died unexpectedly")
                continue
            if msg[0] == "error":
                raise RuntimeError(msg[1])
            if msg[0] == "done":
                finished += 1
            elif msg[0] == "audio":
                audio = msg[1]
                print(f"  ♪ audio   {audio['lufs']:.1f} LUFS · true peak {audio['truePeakDb']:.1f} dBTP · {audio['events']} events · {audio['tempo']:.0f} bpm · {audio['seconds']}s")
            elif msg[0] == "renderer":
                renderer = msg[1]
            elif msg[0] == "tick":
                frames[msg[1]] = msg[2]
            elif msg[0] == "scene":
                done += 1
                frames[msg[1]] = a.fps * SCENE
                el = time.time() - t0
                print(f"  ✓ scene {msg[1] + 1:2d}  {msg[2]:5.1f}s   [{done}/{len(todo)}]  {sum(frames.values())}/{total} frames  {el:5.0f}s elapsed")
    except (RuntimeError, KeyboardInterrupt) as e:
        for p in procs:
            p.terminate()
        fail(str(e) or "interrupted")
    for p in procs:
        p.join()

    # ── join + mux ─────────────────────────────────────────────────────────
    segs = [work / f"seg_{s:02d}.mp4" for s in range(SCENES)]
    lost = [s.name for s in segs if not s.is_file()]
    if lost:
        fail(f"missing segments: {lost}")
    (work / "concat.txt").write_text("".join(f"file '{s.name}'\n" for s in segs), encoding="utf-8")
    video = work / "video.mp4"
    tmp = out.with_name(out.stem + ".tmp.mp4")
    try:
        ffmpeg(["-f", "concat", "-safe", "0", "-i", str(work / "concat.txt"), "-c", "copy", str(video)], "joining segments")
        wav = work / "audio.wav"
        if not a.no_audio and wav.is_file():
            ffmpeg(["-i", str(video), "-i", str(wav), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", str(tmp)], "muxing audio")
        else:
            ffmpeg(["-i", str(video), "-c", "copy", "-movflags", "+faststart", str(tmp)], "finalising")
        os.replace(tmp, out)
    except RuntimeError as e:
        fail(str(e))
    video.unlink(missing_ok=True)

    # ── verify ─────────────────────────────────────────────────────────────
    info = probe(out)
    v = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), {})
    au = next((s for s in info.get("streams", []) if s.get("codec_type") == "audio"), None)
    got = int(v.get("nb_read_frames", 0))
    dur = float(info.get("format", {}).get("duration", 0))
    mb = int(info.get("format", {}).get("size", 0)) / 1e6
    print(f"\n{tint(32, '✓')} {out}")
    print(f"  video  {v.get('codec_name')} {v.get('profile')} · {v.get('pix_fmt')} · {v.get('width')}×{v.get('height')} · {v.get('r_frame_rate')} fps · {got} frames · {dur:.2f}s")
    if au:
        print(f"  audio  {au.get('codec_name')} · {au.get('sample_rate')} Hz · {au.get('channels')} ch" + (f" · {audio['lufs']:.1f} LUFS / {audio['truePeakDb']:.1f} dBTP" if audio else ""))
    print(f"  size   {mb:.1f} MB · rendered in {time.time() - t0:.0f}s")
    if renderer:
        soft = "swiftshader" in renderer.lower() or "llvmpipe" in renderer.lower()
        print(f"  drawn  on {'the CPU' if soft else 'the GPU'} · {renderer}" + (" · --gpu found no usable GPU" if soft and a.gpu else ""))
    expect = SCENES * a.fps * SCENE
    if got != expect:
        fail(f"frame count is {got}, expected {expect}")
    if not a.no_audio and not au:
        fail("the output has no audio stream")


if __name__ == "__main__":
    main()
