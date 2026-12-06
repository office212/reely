#!/usr/bin/env python3
"""
encode.py — the delivery encode: a recorded master → out/<name>/<name>.<target>.mp4 that fits its size budget

    reely encode videos/ice.scene.js                 # //@deliver's target (default whatsapp: 16 MB) from out/ice/ice.mp4
    reely encode videos/ice.scene.js --to 25MB       # another budget
    reely encode out/ice/ice.mp4 --to whatsapp       # any recorded file
    reely encode videos/ice.scene.js --to tiktok     # a platform target: crf 20, the picture capped at 12 Mbit/s

How it fits (MB = 10⁶ bytes, as everywhere in Reely; 16 MB also stays under WhatsApp's 16 MiB):
  1. a master that already fits (and is H.264 / AAC) is remuxed, not re-encoded — no generation loss;
  2. else the bits are shared out: the budget less a 3 % container margin, the audio first (128 kbit/s, 96 when the
     picture would get under 2.5 Mbit/s — an 80 s WhatsApp video —, 64 under 1), the rest to the picture — a two-pass libx264 encode at that
     average (High profile, yuv420p, BT.709, the frame rate and size of the master, +faststart);
  3. the file is measured; over the budget, the picture's bitrate is lowered by the overshoot and it is encoded again
     (at most 3 tries). A picture under 1 Mbit/s at 1080×1920 looks soft: the run says so and how to make it cheaper.
The director's script (`reely reverse`) is carried over; --poster [PNG] sets the cover art instead (ffmpeg's mp4 muxer
writes one or the other, never both; WhatsApp shows the first frame anyway). The result is
written to out/<name>/encode.latest.json; `reely qa <the file>` checks it as the deliverable. Exit 0 / 1 (it does not
fit) / 2 (cannot run). Deterministic for the same master, options and ffmpeg.
"""
import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "the delivery encode: the recorded mp4 → out/<name>/<name>.whatsapp.mp4 (or --to <N>MB | tiktok | reels | shorts) that fits its size budget"
MARGIN = 0.97            # share of the budget the streams may use (the rest: container, index, cover art)
AUDIO_STEPS = ((2500, 128), (1000, 96), (0, 64))  # picture kbit/s at least … → audio kbit/s
SOFT_KBPS = 1000         # under this a 1080×1920 picture looks soft (flat animation holds up well at 1.4 Mbit/s: 16 MB over 80 s)
MAX_KBPS = 12000         # no point spending more on a short vertical video (and the platforms' own cap)
PLATFORM_CRF = 20
TRIES = 3


class Cannot(Exception):
    pass


def ffprobe(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        raise Cannot(f"ffprobe cannot read {path}: {r.stderr.strip()[-300:]}")
    return json.loads(r.stdout)


def ffmpeg(args, what):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        raise Cannot(f"ffmpeg failed while {what}: {r.stderr.strip()[-800:]}")


def facts(info):
    """ffprobe's JSON → {seconds, size, video (the picture's stream), audio, cover (index of an attached picture or None), fps}."""
    streams = info.get("streams", [])
    pics = [s for s in streams if s.get("codec_type") == "video" and not (s.get("disposition") or {}).get("attached_pic")]
    covers = [s for s in streams if s.get("codec_type") == "video" and (s.get("disposition") or {}).get("attached_pic")]
    auds = [s for s in streams if s.get("codec_type") == "audio"]
    if not pics:
        raise Cannot("the file has no video stream")
    v = pics[0]
    num, _, den = str(v.get("avg_frame_rate") or v.get("r_frame_rate") or "30/1").partition("/")
    fps = float(num) / float(den or 1) if float(den or 1) else 30.0
    seconds = float(info.get("format", {}).get("duration") or v.get("duration") or 0)
    if seconds <= 0:
        raise Cannot("the file has no duration")
    return {"seconds": seconds, "size": int(info.get("format", {}).get("size") or 0), "video": v, "audio": auds[0] if auds else None,
            "cover": covers[0]["index"] if covers else None, "fps": fps,
            "tags": (info.get("format", {}).get("tags") or {})}


def target_of(raw):
    """'whatsapp' | '25MB' | 'tiktok' … → {"target", "budgetMB"} (build.parse_deliver's rules)."""
    import build as builder
    try:
        return builder.parse_deliver(raw)
    except ValueError as e:
        raise Cannot(str(e).replace("//@deliver must", "--to must"))


def plan(budget_mb, seconds, margin=MARGIN):
    """The shares of a size budget → {"videoKbps", "audioKbps", "totalKbps"}. Pure."""
    total = budget_mb * 1e6 * 8 / 1000.0 * margin / seconds
    for floor, audio in AUDIO_STEPS:
        if total - audio >= floor:
            break
    video = min(MAX_KBPS, total - audio)
    return {"videoKbps": round(max(video, 100.0), 1), "audioKbps": audio, "totalKbps": round(total, 1)}


def retarget(video_kbps, size_bytes, budget_mb, margin=MARGIN):
    """The picture's next bitrate after a file came out at size_bytes: lowered by the overshoot (and 2 % more). Pure."""
    over = size_bytes / (budget_mb * 1e6 * margin)
    return round(video_kbps / over * 0.98, 1)


def inputs(src, poster):
    return ["-i", str(src)] + (["-i", str(poster)] if poster else [])


def stream_maps(f, poster=None):
    """The -map / codec options that carry the picture, the sound and the cover art over: --poster's image (as JPEG), else
    the master's own cover (copied)."""
    maps = ["-map", f"0:{f['video']['index']}"]
    if f["audio"] is not None:
        maps += ["-map", f"0:{f['audio']['index']}"]
    if poster:
        maps += ["-map", "1:0", "-c:v:1", "mjpeg", "-q:v:1", "2", "-disposition:v:1", "attached_pic"]
    elif f["cover"] is not None:
        maps += ["-map", f"0:{f['cover']}", "-c:v:1", "copy", "-disposition:v:1", "attached_pic"]
    return maps


def x264(f, extra):
    return ["-c:v:0", "libx264", "-profile:v:0", "high", "-pix_fmt:v:0", "yuv420p", "-r:v:0", f"{f['fps']:g}",
            "-color_primaries:v:0", "bt709", "-color_trc:v:0", "bt709", "-colorspace:v:0", "bt709", "-threads", "4", *extra]


def tail_opts(cover):
    """The metadata carried over. ffmpeg's mp4 muxer writes cover art only as iTunes metadata and the director's script only
    as an mdta key (use_metadata_tags): with a cover the script is left out (the apps' re-encodes drop it anyway)."""
    return ["-map_metadata", "0", "-movflags", "+faststart" if cover else "+faststart+use_metadata_tags"]


def encode_budget(src, out, f, video_kbps, audio_kbps, preset, work, poster=None):
    log = str(Path(work) / "pass")
    rate = [f"-b:v:0", f"{video_kbps:.0f}k", "-maxrate:v:0", f"{video_kbps * 2:.0f}k", "-bufsize:v:0", f"{video_kbps * 4:.0f}k", "-preset", preset]
    ffmpeg(["-i", str(src), "-map", f"0:{f['video']['index']}", *x264(f, rate), "-pass", "1", "-passlogfile", log, "-an", "-f", "null", "-"], "encoding (pass 1)")
    audio = ["-c:a", "aac", "-b:a", f"{audio_kbps}k"] if f["audio"] is not None else []
    cover = bool(poster) or f["cover"] is not None
    ffmpeg([*inputs(src, poster), *stream_maps(f, poster), *x264(f, rate), "-pass:v:0", "2", "-passlogfile:v:0", log, *audio, *tail_opts(cover), str(out)], "encoding (pass 2)")


def encode_platform(src, out, f, preset, poster=None):
    cap = ["-crf", str(PLATFORM_CRF), "-maxrate:v:0", f"{MAX_KBPS}k", "-bufsize:v:0", f"{MAX_KBPS}k", "-preset", preset]
    audio = ["-c:a", "aac", "-b:a", "192k"] if f["audio"] is not None else []
    cover = bool(poster) or f["cover"] is not None
    ffmpeg([*inputs(src, poster), *stream_maps(f, poster), *x264(f, cap), *audio, *tail_opts(cover), str(out)], "encoding")


def remux(src, out, f, poster=None):
    cover = bool(poster) or f["cover"] is not None
    ffmpeg([*inputs(src, poster), *stream_maps(f, poster), "-c:v:0", "copy", "-c:a", "copy", *tail_opts(cover), str(out)], "remuxing")


def resolve(inp, mp4=None):
    """A scene file or an mp4 → (master mp4, out dir, name, //@deliver of the scene file or None)."""
    p = Path(inp)
    if p.suffix == ".mp4":
        if not p.is_file():
            raise Cannot(f"no such file {p}")
        name = re.sub(r"\.(proxy|whatsapp|tiktok|reels|shorts|\d+(\.\d+)?MB)$", "", p.stem, flags=re.I)
        return p, p.parent, name, None
    if not p.is_file():
        raise Cannot(f"no such file {p}")
    name = p.name.split(".")[0]
    m = re.search(r"^//@deliver[ \t]+(.+?)\s*$", p.read_text(encoding="utf-8"), re.M)
    out_dir = ROOT / "out" / name
    master = Path(mp4) if mp4 else out_dir / f"{name}.mp4"
    if not master.is_file():
        raise Cannot(f"no recorded master at {master} — `reely render {inp}` first")
    if master.stat().st_mtime < p.stat().st_mtime:
        print(f"  ! {master.name} is older than {p.name}: the delivery is encoded from the last record")
    return master, out_dir, name, m.group(1) if m else None


def run(inp, to=None, mp4=None, out=None, preset="medium", poster=None, say=print):
    """→ (exit code, report). The report is also written beside the output as encode.latest.json."""
    master, out_dir, name, declared = resolve(inp, mp4)
    tgt = target_of(to or declared or "whatsapp")
    if poster == "auto":
        poster = out_dir / "poster.png"
    if poster and not Path(poster).is_file():
        raise Cannot(f"--poster: no image at {poster} — `reely poster` writes out/<name>/poster.png")
    f = facts(ffprobe(master))
    dest = Path(out) if out else out_dir / f"{name}.{tgt['target']}.mp4"
    dest.parent.mkdir(parents=True, exist_ok=True)
    rep = {"format": "reely-encode/1", "master": str(master), "file": str(dest), "target": tgt["target"], "budgetMB": tgt["budgetMB"],
           "seconds": round(f["seconds"], 3), "masterMB": round(f["size"] / 1e6, 2), "tries": [], "notes": []}
    tmp = dest.with_name(dest.stem + ".part.mp4")
    with tempfile.TemporaryDirectory(prefix="reely-encode-") as work:
        if tgt["budgetMB"] is None:
            encode_platform(master, tmp, f, preset, poster)
            rep["mode"] = f"crf {PLATFORM_CRF}, capped at {MAX_KBPS / 1000:g} Mbit/s"
        elif f["size"] <= tgt["budgetMB"] * 1e6 * MARGIN and f["video"].get("codec_name") == "h264" and (f["audio"] is None or f["audio"].get("codec_name") == "aac"):
            remux(master, tmp, f, poster)
            rep["mode"] = "remux (the master fits)"
        else:
            p = plan(tgt["budgetMB"], f["seconds"])
            rep["mode"] = "two-pass"
            rep["audioKbps"] = p["audioKbps"]
            kbps = p["videoKbps"]
            for i in range(TRIES):
                encode_budget(master, tmp, f, kbps, p["audioKbps"], preset, work, poster)
                size = tmp.stat().st_size
                rep["tries"].append({"videoKbps": kbps, "MB": round(size / 1e6, 3)})
                say(f"  try {i + 1}: picture {kbps:,.0f} kbit/s + sound {p['audioKbps']} → {size / 1e6:.2f} MB")
                if size <= tgt["budgetMB"] * 1e6:
                    break
                kbps = retarget(kbps, size, tgt["budgetMB"])
            rep["videoKbps"] = kbps
            if kbps < SOFT_KBPS:
                rep["notes"].append(f"the picture gets {kbps:,.0f} kbit/s — under {SOFT_KBPS:,} a 1080×1920 picture looks soft: shorten the video, "
                                    f"or make it cheaper (//@texture static; `reely check` names the scenes that cost the most)")
    size = tmp.stat().st_size
    tmp.replace(dest)
    rep["MB"] = round(size / 1e6, 3)
    rep["fits"] = tgt["budgetMB"] is None or size <= tgt["budgetMB"] * 1e6
    got = facts(ffprobe(dest))
    rep["kbps"] = round(size * 8 / 1000.0 / got["seconds"], 1)
    rep["script"] = any(k.lower().startswith("reely") for k in got["tags"])
    rep["cover"] = got["cover"] is not None
    if rep["cover"] and f["tags"].get("reely_script") and not rep["script"]:
        rep["notes"].append("the cover art takes the place of the director's script (an mp4 cannot hold both): `reely reverse` reads the master")
    (dest.parent / "encode.latest.json").write_text(json.dumps(rep, indent=1) + "\n", encoding="utf-8")
    budget = f" of {tgt['budgetMB']:g} MB" if tgt["budgetMB"] else ""
    say(f"{'✓' if rep['fits'] else '✗'} {dest} — {size / 1e6:.2f} MB{budget} · {rep['kbps']:,.0f} kbit/s · {rep['mode']}"
        + (" · cover art" if rep["cover"] else "") + (" · the script (reely reverse)" if rep["script"] else ""))
    for n in rep["notes"]:
        say(f"  ! {n}")
    if rep["fits"]:
        say(f"  check it: reely qa {dest}")
    return (0 if rep["fits"] else 1), rep


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely encode", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input", help="a *.scene.js (its out/<name>/<name>.mp4) or a recorded .mp4")
    ap.add_argument("--to", help="whatsapp (16 MB) · <N>MB · tiktok · reels · shorts (default: the scene file's //@deliver, else whatsapp)")
    ap.add_argument("--mp4", help="the master to encode (default out/<name>/<name>.mp4)")
    ap.add_argument("--out", help="the output file (default out/<name>/<name>.<target>.mp4)")
    ap.add_argument("--poster", nargs="?", const="auto", metavar="PNG", help="cover art: out/<name>/poster.png (`reely poster`) or this image — the delivery then carries no script")
    ap.add_argument("--preset", default="medium", help="x264 preset (default medium; slow spends more time for a little more quality)")
    a = ap.parse_args(argv)
    for tool in ("ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            print(f"✗ encode: {tool} is not installed")
            return 2
    try:
        code, _ = run(a.input, a.to, a.mp4, a.out, a.preset, a.poster)
        return code
    except Cannot as e:
        print(f"✗ encode: {e}")
        return 2


if __name__ == "__main__":
    sys.exit(main())
