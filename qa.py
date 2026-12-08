#!/usr/bin/env python3
"""
qa.py — the automatic QA of a video, in one command.

    python qa.py videos/ice.scene.js            # sheet + layout checks, then the recorded mp4: frames and loudness
    python qa.py videos/ice.scene.js --render   # record it first when out/<name>/<name>.mp4 is missing or older than the build
    python qa.py out/ice/ice.mp4                # only the recorded file

What it checks
  page     (scene file given) sheet.py: the contact sheet, console errors, determinism, the layout and overflow
           checks, and a look at every sampled frame — out/<name>/sheet.latest.png, layout.latest.json
  file     1080×1920, the frame rate, the frame count against the build's length, an audio stream
  frames   every frame of the mp4 is measured (ffmpeg signalstats on a small copy):
             black       the frame is (almost) black outside the first and last half second
             flat        one flat colour: nothing was drawn
             blown out   most of the frame is clipped white
             jump        the brightness jumps from one frame to the next in the middle of a scene
             frozen      the picture does not change for 2 s or more (warning: a held frame can be meant)
  loudness integrated loudness at the target ± 1 LUFS (EBU R128, measured on the file) — the build's //@loudness, else
           −16; --lufs overrides it; true peak of the mix ≤ −1 dBTP and the
           encoded audio below full scale (AAC overshoots the mix by a few tenths of a dB); no flat top in the decoded
           samples (3+ in a row at full scale: clipping); no long silence
  mix      (tools/mixqa.py, on the page's own bounce of the mix and its voice stem; --no-mix skips it) no dip of the
           short-term loudness deeper than 6 LU under the level around it outside a declared silence (a mute, a form's
           silence before its drop, a freeze); the voice at least 6 dB over the music and the effects in its band
           (300 Hz – 4 kHz) on three quarters of its spoken frames (masking); the duck not pumping (the music swelling
           and ducking again in the voice's short pauses more than 10 times a minute: a warning); a loop's level at
           its wrap (a dip of more than 1.5 LU)
  size     the file's size and bitrate, and the picture's bitrate scene by scene (from the packet sizes). With a
           //@deliver budget (whatsapp = 16 MB, or <N>MB) a file over it gets one line per scene that spends more than
           the budget leaves for the picture; without one the size is set against WhatsApp's 16 MB as a note
Every finding is one line with the scene and the time. The broken frames are put on one strip
(out/<name>/qa.broken.png) and everything is written to out/<name>/qa.latest.json.
Exit code 1 when anything is an error.
"""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
W, H = 1080, 1920
TARGET_LUFS, LUFS_TOL, MAX_TP = -16.0, 1.0, -1.0  # the default target; a build's //@loudness (or --lufs) replaces it
EDGE = 0.6  # seconds at both ends of the video where black is expected (intro, fade-out)



def _plain(o):
    """json.dumps' default: a numpy scalar (a bool_, a float64) as its Python value."""
    if hasattr(o, "item"):
        return o.item()
    raise TypeError(f"{type(o).__name__} is not JSON serializable")

def tint(code, text):
    return f"\033[{code}m{text}\033[0m" if sys.stdout.isatty() else text


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")


def probe(mp4):
    r = run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames,sample_rate,channels:format=duration,size", "-of", "json", str(mp4)])
    return json.loads(r.stdout or "{}")


FRAME_KEYS = ("YAVG", "YMIN", "YMAX", "YLOW", "YHIGH")


def frame_stats(mp4, scale="270:480"):
    """
    Per frame: (average, lowest, highest luma 0…255) on a quarter-size copy, plus ffmpeg's own black and freeze detection.
    Every frame also carries YDIF, the mean absolute luma difference to the frame before it (0 on the first) — the motion
    tools/judge.py reads. `scale`: the size the frames are measured at (None: as they are in the file).
    """
    vf = (f"scale={scale}:flags=area," if scale else "") + "format=gray,signalstats,metadata=print:file=-,freezedetect=n=0.0015:d=2"
    r = run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(mp4), "-an", "-vf", vf, "-f", "null", "-"])
    frames, cur = [], None
    for line in r.stdout.splitlines():
        if line.startswith("frame:"):  # metadata=print starts every frame with this line
            cur = {}
            frames.append(cur)
            continue
        m = re.match(r"lavfi\.signalstats\.(YAVG|YMIN|YMAX|YLOW|YHIGH|YDIF)=([-+\d.eE]+)", line)
        if m and cur is not None:
            cur[m.group(1)] = float(m.group(2))
    frames = [f for f in frames if all(k in f for k in FRAME_KEYS)]
    freezes = [(float(a), float(b)) for a, b in zip(re.findall(r"freeze_start: ([\d.]+)", r.stderr), re.findall(r"freeze_end: ([\d.]+)", r.stderr))]
    tail = re.findall(r"freeze_start: ([\d.]+)", r.stderr)[len(freezes):]
    return frames, freezes, [float(x) for x in tail]


def loudness(mp4):
    """(integrated LUFS, true peak dBTP, [silences ≥ 2 s]) measured on the file's audio."""
    r = run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(mp4), "-vn", "-af", "ebur128=peak=true,silencedetect=n=-55dB:d=2", "-f", "null", "-"])
    summary = r.stderr[r.stderr.rfind("Summary:"):]
    i = re.search(r"I:\s+(-?[\d.]+) LUFS", summary)
    tp = re.search(r"Peak:\s+(-?[\d.]+) dBFS", summary)
    sil = [(float(a), float(b)) for a, b in re.findall(r"silence_end: ([\d.]+) \| silence_duration: ([\d.]+)", r.stderr)]
    return (float(i.group(1)) if i else None), (float(tp.group(1)) if tp else None), [(end - d, end) for end, d in sil]


CLIP_LEVEL = 0.999  # a sample at or over this (of full scale) is at the rail
CLIP_RUN = 3  # this many in a row on one channel is a flat top: the waveform was cut off, not a peak that touched


def clipping(channels, sr, level=CLIP_LEVEL, run=CLIP_RUN):
    """Flat tops in decoded audio: [(t seconds, run length in samples, channel)], the first of each run of ≥ `run` samples
    at or over `level` of full scale, in time order. A lone full-scale sample is a peak that touched; a run is a waveform
    cut off by the converter or a gain stage — audible as a crackle. `channels` is a list of 1-D arrays of floats."""
    out = []
    for c, x in enumerate(channels):
        x = np.abs(np.asarray(x, dtype=np.float64)) >= level
        if not x.any():
            continue
        d = np.diff(np.concatenate(([0], x.astype(np.int8), [0])))
        a, b = np.flatnonzero(d == 1), np.flatnonzero(d == -1)
        out += [(float(i / sr), int(j - i), c) for i, j in zip(a, b) if j - i >= run]
    return sorted(out)


def decoded_audio(mp4, sr=48000):
    """The file's audio decoded to float samples: ([left, right], sr), or (None, sr) when there is none."""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-v", "error", "-i", str(mp4), "-vn", "-ac", "2", "-ar", str(sr), "-f", "f32le", "-"], capture_output=True)
    if r.returncode != 0 or not r.stdout:
        return None, sr
    x = np.frombuffer(r.stdout, dtype="<f4").reshape(-1, 2)
    return [x[:, 0], x[:, 1]], sr


def loudness_curve(mp4):
    """
    The loudness of the file's audio over time (EBU R128, ffmpeg's ebur128 on the file, every 0.1 s) →
    {"t": [s], "M": [momentary LUFS, 0.4 s], "S": [short-term LUFS, 3 s], "I": integrated LUFS | None, "TP": true peak dBTP | None}.
    The same measurement as loudness(), with its course (what tools/judge.py reads for the loudness arc).
    """
    r = run(["ffmpeg", "-hide_banner", "-nostats", "-loglevel", "verbose", "-i", str(mp4), "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"])
    out = {"t": [], "M": [], "S": []}
    for m in re.finditer(r"\bt:\s*(-?[\d.]+)\s+TARGET:.*?M:\s*(-?[\d.]+|-?inf|nan)\s+S:\s*(-?[\d.]+|-?inf|nan)", r.stderr):
        t, mo, st = (float(x) for x in m.groups())
        out["t"].append(t)
        out["M"].append(max(mo, -120.0) if mo == mo else -120.0)
        out["S"].append(max(st, -120.0) if st == st else -120.0)
    summary = r.stderr[r.stderr.rfind("Summary:"):]
    i = re.search(r"I:\s+(-?[\d.]+) LUFS", summary)
    tp = re.search(r"Peak:\s+(-?[\d.]+) dBFS", summary)
    out["I"] = float(i.group(1)) if i and "Summary:" in r.stderr else None
    out["TP"] = float(tp.group(1)) if tp and "Summary:" in r.stderr else None
    return out


def read_meta(html):
    text = Path(html).read_text(encoding="utf-8", errors="replace")
    at = text.find("window.__VIDEO_META__=")
    if at < 0:
        return {}
    try:
        return json.JSONDecoder().raw_decode(text, at + len("window.__VIDEO_META__="))[0]
    except ValueError:
        return {}


def scene_starts(meta):
    n, dur = int(meta.get("scenes") or 10), float(meta.get("sceneDuration") or 8)
    durs = meta.get("sceneDurations")
    if isinstance(durs, list) and len(durs) == n:
        out = [0.0]
        for d in durs:
            out.append(round(out[-1] + float(d), 6))
        return out
    return [k * dur for k in range(n + 1)]


def check_video(mp4, html=None, target=None, mix_check=True):
    """All findings about the recorded file: [{level, kind, scene, t, message}], plus the measurements."""
    findings, facts = [], {}
    if target is None:
        target = float(read_meta(html).get("loudness") or TARGET_LUFS) if html and Path(html).is_file() else TARGET_LUFS
    facts["target_lufs"] = target
    add = lambda level, kind, msg, t=None, scene=None: findings.append({"level": level, "kind": kind, "scene": scene, "t": t, "message": msg})  # noqa: E731
    info = probe(mp4)
    v = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), None)
    au = next((s for s in info.get("streams", []) if s.get("codec_type") == "audio"), None)
    if not v:
        add("error", "file", "no video stream")
        return findings, facts
    num, den = (v.get("r_frame_rate") or "24/1").split("/")
    fps = float(num) / float(den or 1)
    dur = float(info.get("format", {}).get("duration") or 0)
    facts.update(width=v.get("width"), height=v.get("height"), fps=fps, duration=dur, frames=int(v.get("nb_frames") or 0))
    fw, fh = (W, H)
    if html and Path(html).is_file():
        from tools import aspect as _aspect  # //@aspect 16:9 or 1:1: the page draws another frame
        fw, fh = _aspect.SIZES[_aspect.of_meta(read_meta(html))]
    if (v.get("width"), v.get("height")) != (fw, fh):
        add("error", "file", f"the picture is {v.get('width')}×{v.get('height')}, expected {fw}×{fh}")
    starts = scene_starts(read_meta(html)) if html and Path(html).is_file() else None
    if starts and abs(dur - starts[-1]) > 0.1:
        add("error", "file", f"the file lasts {dur:.2f} s but the build is {starts[-1]:.2f} s long — record it again")
        starts = None  # the file is not this build: scene numbers would mislead
    where = lambda t: (max(k for k in range(len(starts) - 1) if t + 1e-6 >= starts[k]) + 1) if starts else None  # noqa: E731
    near_cut = lambda t: starts is not None and min(abs(t - s) for s in starts) < 1.0  # noqa: E731

    # ── frames ─────────────────────────────────────────────────────────────
    frames, freezes, open_freeze = frame_stats(mp4)
    facts["measured_frames"] = len(frames)
    if facts["frames"] and len(frames) != facts["frames"]:
        add("error", "file", f"{len(frames)} frames could be decoded of {facts['frames']}")
    broken, runs = [], {}
    for k, f in enumerate(frames):
        t = k / fps
        edge = t < EDGE or t > dur - EDGE
        kind = None
        if f["YAVG"] < 6 and not edge:
            kind = "black"
        elif f["YHIGH"] - f["YLOW"] < 3 and f["YMAX"] - f["YMIN"] < 12 and not edge:
            kind = "flat"
        elif f["YLOW"] > 245:
            kind = "blown out"
        elif k and abs(f["YAVG"] - frames[k - 1]["YAVG"]) > 45 and not near_cut(t) and not edge:
            kind = "jump"
        if kind:
            broken.append((k, kind))
            last = runs.get(kind)
            if last and last[-1][1] == k - 1:
                last[-1][1] = k
            else:
                runs.setdefault(kind, []).append([k, k])
    said = {"black": "the frame is black", "flat": "the frame is one flat colour (nothing was drawn)", "blown out": "the frame is blown out to white",
            "jump": "the brightness jumps from one frame to the next in the middle of a scene"}
    for kind, spans in runs.items():
        for a, b in spans:
            t = a / fps
            add("error", kind, said[kind] + (f" — {b - a + 1} frames, {t:.2f}–{(b + 1) / fps:.2f} s" if b > a else f" — frame {a}"), round(t, 3), where(t))
    for a, b in freezes + [(x, dur) for x in open_freeze]:
        if b - a >= 2 and a < dur - EDGE:
            add("warning", "frozen", f"the picture does not change for {b - a:.1f} s ({a:.2f}–{b:.2f} s)", round(a, 3), where(a))
    facts["broken_frames"] = [{"frame": k, "t": round(k / fps, 3), "kind": kind} for k, kind in broken]

    # ── loudness ───────────────────────────────────────────────────────────
    if not au:
        add("error", "audio", "the file has no audio stream")
    else:
        lufs, tp, silences = loudness(mp4)
        facts.update(lufs=lufs, true_peak=tp)
        if lufs is None:
            add("error", "loudness", "the loudness could not be measured")
        else:
            if abs(lufs - target) > LUFS_TOL:
                add("error", "loudness", f"integrated loudness is {lufs:.1f} LUFS — the target is {target:g} ± {LUFS_TOL:.0f} (//@loudness in the scene file, or --lufs; Shorts, Reels and TikTok turn other levels up or down)")
            # The mix is limited to −1 dBTP before it is encoded; AAC then overshoots by a few tenths of a dB — that is
            # what the headroom is for. So the encoded file must not reach full scale, and the mix itself is held to −1.
            if tp is not None and tp > -0.1:
                add("error", "loudness", f"true peak of the encoded audio is {tp:.1f} dBTP — it clips; the mix must leave headroom ({MAX_TP:.0f} dBTP)")
            elif tp is not None and tp > MAX_TP + 0.6:
                add("warning", "loudness", f"true peak of the encoded audio is {tp:.1f} dBTP — more than the usual codec overshoot above {MAX_TP:.0f} dBTP")
        mix = Path(mp4).parent / ".record" / "audio.json"  # what record.py measured on the mix before encoding
        if mix.is_file():
            try:
                m = json.loads(mix.read_text(encoding="utf-8"))
                facts.update(mix_lufs=m.get("lufs"), mix_true_peak=m.get("truePeakDb"))
                if m.get("truePeakDb") is not None and m["truePeakDb"] > MAX_TP + 0.05:
                    add("error", "loudness", f"true peak of the mix is {m['truePeakDb']:.1f} dBTP — it must stay at or under {MAX_TP:.0f} dBTP")
            except ValueError:
                pass
        # a flat top in the decoded samples: the waveform cut off somewhere (the codec, a gain stage) — heard as a crackle
        chs, sr = decoded_audio(mp4)
        if chs is not None:
            clips = clipping(chs, sr)
            facts["clipped"] = len(clips)
            if clips:
                t0 = clips[0][0]
                add("error", "clipping", f"{len(clips)} flat top(s) in the decoded audio — {CLIP_RUN}+ samples in a row at full scale, the first at {t0:.3f} s (the longest {max(c[1] for c in clips)} samples); the mix must stay under −1 dBTP before it is encoded", round(t0, 3), where(t0))
        for a, b in silences:
            if a > 0.5:
                add("warning", "audio", f"{b - a:.1f} s of silence ({a:.2f}–{b:.2f} s)", round(a, 3), where(a))
        # the mix itself (tools/mixqa.py, on the page's own bounce): dips, the duck pumping, the voice masked, a loop's seam
        if mix_check and html and Path(html).is_file():
            try:
                from tools import mixqa
                found, facts["mix"] = mixqa.analyse(mixqa.page_mix(html))
                for f in found:
                    add(f["level"], f["kind"], f["message"], None if f["t"] is None else round(f["t"], 3), where(f["t"]) if f["t"] is not None else None)
            except Exception as e:  # noqa: BLE001 — the page could not be bounced: say so, the file's checks stand
                add("warning", "mix", f"the mix could not be analysed on the page ({str(e).splitlines()[0][:160]})")

    # ── size and bitrate ───────────────────────────────────────────────────
    cost = bitrate(mp4, info, starts, html, fps)
    if cost:
        facts["bitrate"] = cost
        for f in cost["findings"]:
            add(f["level"], f["kind"], f["message"], f.get("t"), f.get("scene"))
    return findings, facts


def bitrate(mp4, info, starts, html, fps):
    """
    What the recorded file costs (tools/_cost.py): its size, its bitrates, the picture's bitrate per scene from the
    packet sizes, and all of it against the delivery budget (//@deliver, else WhatsApp's 16 MB as a reference).
    """
    from tools import _cost
    meta = read_meta(html) if html and Path(html).is_file() else None
    return _cost.measure_file(mp4, starts, int(info.get("format", {}).get("size") or 0) or None, meta, fps)


def broken_strip(mp4, broken, out, fps):
    """The broken frames (at most 12, one per run) side by side, for a human to look at."""
    picks, last = [], -99
    for f in broken:
        if f["frame"] - last > 1:
            picks.append(f)
        last = f["frame"]
    picks = picks[:12]
    if not picks:
        return None
    sel = "+".join(f"eq(n\\,{f['frame']})" for f in picks)
    r = run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(mp4), "-vf", f"select='{sel}',scale=270:-2,tile={len(picks)}x1", "-frames:v", "1", str(out)])
    return out if r.returncode == 0 else None


def main():
    ap = argparse.ArgumentParser(description="Automatic QA: contact sheet, layout and overflow checks, broken frames, loudness")
    ap.add_argument("input", help="a *.scene.js file, a built index.html, or a recorded .mp4")
    ap.add_argument("--render", action="store_true", help="(scene file) record the mp4 first when it is missing or older than the scene file")
    ap.add_argument("--no-sheet", action="store_true", help="skip the page checks (contact sheet, layout) and look at the recorded file only")
    ap.add_argument("--mp4", help="the recorded file (default: out/<name>/<name>.mp4)")
    ap.add_argument("--aspect", help="(scene file) the frame: 9:16, 16:9 or 1:1 — overrides //@aspect (out/<name>-16x9/)")
    ap.add_argument("--no-mix", action="store_true", help="skip the mix analysis on the page (dips, the duck pumping, the voice masked, a loop's seam)")
    ap.add_argument("--lufs", type=float, help="the loudness the file must have (default: the build's //@loudness, else -16) — e.g. --lufs -14 for a file normalised for delivery")
    a, rest = ap.parse_known_args()  # anything else goes to sheet.py (and record.py with --render)
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)
    src = Path(a.input)
    if not src.is_file():
        sys.exit(f"not found: {src}")
    report = {"input": str(src), "page": None, "video": None}
    failed = False
    if src.suffix == ".mp4":
        mp4, html = src, src.parent / "index.html"
    else:
        from tools import aspect as _aspect
        name = _aspect.folder(src, a.aspect) if src.suffix == ".js" else src.parent.name
        html = ROOT / "out" / name / "index.html" if src.suffix == ".js" else src.resolve()
        mp4 = Path(a.mp4) if a.mp4 else html.parent / f"{name}.mp4"
        if not a.no_sheet:
            print(tint(1, "── page: contact sheet, layout, sampled frames ──"))
            code = subprocess.call([sys.executable, str(ROOT / "sheet.py"), str(src), "--layout-strict", *rest, *(["--aspect", a.aspect] if a.aspect else [])])
            report["page"] = {"ok": code == 0, "sheet": str(html.parent / "sheet.latest.png"), "layout": str(html.parent / "layout.latest.json")}
            failed |= code != 0
        if a.render and src.suffix == ".js" and (not mp4.is_file() or mp4.stat().st_mtime < src.stat().st_mtime):
            print(tint(1, "\n── recording ──"))
            if subprocess.call([sys.executable, str(ROOT / "record.py"), str(src), "--out", str(mp4), *(["--aspect", a.aspect] if a.aspect else [])]) != 0:
                sys.exit(1)
    print(tint(1, "\n── recorded file: frames, loudness, size ──"))
    if not mp4.is_file():
        print(f"  ! {mp4} does not exist yet — record it (`reely render {src}`), or add --render, to check the frames and the loudness")
        report["video"] = {"ok": None, "missing": str(mp4)}
    else:
        findings, facts = check_video(mp4, html, a.lufs, not a.no_mix)
        errors = [f for f in findings if f["level"] == "error"]
        for f in findings:
            at = (f"scene {f['scene']} · " if f["scene"] else "") + (f"t={f['t']:.2f}s · " if f["t"] is not None else "")
            print(f"  {'✗' if f['level'] == 'error' else '!'} {f['kind']}: {at}{f['message']}")
        strip = broken_strip(mp4, facts.get("broken_frames") or [], mp4.parent / "qa.broken.png", facts.get("fps") or 24)
        print(f"  file      {mp4}  ·  {facts.get('width')}×{facts.get('height')} · {facts.get('fps', 0):g} fps · {facts.get('duration', 0):.2f} s · {facts.get('measured_frames', 0)} frames measured")
        if not any(f["kind"] in ("black", "flat", "blown out", "jump") for f in findings):
            print("  ✓ frames    none is black, flat, blown out or out of step with its neighbours")
        elif strip:
            print(f"  broken frames  {strip}")
        if facts.get("lufs") is not None:
            ok = not any(f["kind"] == "loudness" for f in findings)
            ok = not any(f["kind"] == "loudness" and f["level"] == "error" for f in findings)
            mixed = f" · mix before encoding {facts['mix_true_peak']:.1f} dBTP" if facts.get("mix_true_peak") is not None else ""
            print(f"  {'✓' if ok else '✗'} loudness  {facts['lufs']:.1f} LUFS integrated · true peak {facts['true_peak']:.1f} dBTP{mixed}   (target {facts['target_lufs']:g} ± {LUFS_TOL:.0f} LUFS; mix ≤ {MAX_TP:.0f} dBTP)")
        if facts.get("bitrate"):
            from tools import _cost
            mark, line = _cost.file_line(facts["bitrate"])
            print(f"  {mark} size      {line}")
        report["video"] = {"ok": not errors, "file": str(mp4), **facts, "findings": findings}
        failed |= bool(errors)
    out = (html.parent if html.parent.is_dir() else mp4.parent) / "qa.latest.json"
    out.write_text(json.dumps(report, indent=1, ensure_ascii=False, default=_plain), encoding="utf-8")
    print(f"\nqa report  {out}")
    print(tint(31, "QA FAILED") if failed else tint(32, "QA passed") + ("" if report["video"] and report["video"].get("ok") is not None else " (page only — the recorded file was not checked)"))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
