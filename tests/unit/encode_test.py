#!/usr/bin/env python3
"""tools/encode.py — the delivery encode: the shares of a budget, the retarget after an overshoot, the targets, and one
small master (2 s of noise at 1080×1920, a script tag) encoded to 1 MB: it fits, keeps its script, and a cover replaces it;
and a master mixed as record.py mixes it (−16 LUFS, limited to −1 dBTP) whose AAC re-encode would clip: encoded to 1 MB and
to 16 MB with a hot sound, `reely qa` passes both."""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import encode as E  # noqa: E402

bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print(f"✗ {what}")


# the shares of a budget
p = E.plan(16, 80)
check(p["audioKbps"] == 96 and abs(p["totalKbps"] - 16e6 * 8 / 1000 * E.MARGIN / 80) < 0.2 and p["videoKbps"] == round(p["totalKbps"] - 96, 1)
      and p["videoKbps"] > E.SOFT_KBPS, f"WhatsApp, 80 s: 96 kbit/s of sound, the rest (≈ 1.45 Mbit/s, not soft) to the picture: {p}")
check(E.plan(16, 30)["audioKbps"] == 128, f"a 30 s video gets 128 kbit/s of sound: {E.plan(16, 30)}")
check(E.plan(16, 300)["audioKbps"] == 64, f"a 5 min one 64: {E.plan(16, 300)}")
check(E.plan(500, 10)["videoKbps"] == E.MAX_KBPS, f"a generous budget is capped at {E.MAX_KBPS}: {E.plan(500, 10)}")
check(E.retarget(2000, 17e6, 16) < 2000 * 16 * E.MARGIN / 17, "an overshoot lowers the picture's bitrate by more than the overshoot")
check(E.target_of("WhatsApp") == {"target": "whatsapp", "budgetMB": 16.0} and E.target_of("25 mb")["target"] == "25MB"
      and E.target_of("tiktok")["budgetMB"] is None, "targets: whatsapp, <N>MB, platforms")
try:
    E.target_of("email")
    check(False, "--to email is refused")
except E.Cannot as e:
    check("--to must be" in str(e) and "'email'" in str(e), f"--to email names what to write: {e}")

if not (shutil.which("ffmpeg") and shutil.which("ffprobe")):
    print("✓ encode: pure parts only (no ffmpeg)")
    sys.exit(1 if bad else 0)

with tempfile.TemporaryDirectory() as d:
    d = Path(d)
    meta = d / "meta.txt"
    meta.write_text(";FFMETADATA1\nreely_script=reely-script/1:test\n", encoding="utf-8")
    master = d / "clip.mp4"
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=1080x1920:r=30:d=2,noise=alls=50:allf=t",
                    "-f", "lavfi", "-i", "sine=f=440:d=2", "-i", str(meta), "-map", "0:v", "-map", "1:a", "-map_metadata", "2", "-c:v", "libx264",
                    "-crf", "16", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart+use_metadata_tags", str(master)], check=True)
    check(master.stat().st_size > 1e6, f"the master is over the 1 MB budget ({master.stat().st_size / 1e6:.1f} MB)")
    code, rep = E.run(str(master), "1MB", preset="veryfast", say=lambda s: None)
    out = Path(rep["file"])
    check(code == 0 and rep["fits"] and out.name == "clip.1MB.mp4" and out.stat().st_size <= 1e6, f"two-pass fits 1 MB: {rep}")
    check(rep["mode"] == "two-pass" and rep["script"] and not rep["cover"], f"the script is carried over: {rep}")
    info = json.loads(subprocess.run(["ffprobe", "-v", "error", "-of", "json", "-show_streams", str(out)], capture_output=True, text=True).stdout)
    v = info["streams"][0]
    check((v["codec_name"], v["width"], v["height"], v["pix_fmt"], v.get("profile")) == ("h264", 1080, 1920, "yuv420p", "High"), f"H.264 High 1080×1920 yuv420p: {v}")
    check((d / "encode.latest.json").is_file(), "encode.latest.json beside it")
    code, rep2 = E.run(str(out), "5MB", out=str(d / "again.mp4"), say=lambda s: None)
    check(code == 0 and rep2["mode"].startswith("remux"), f"a file that fits is remuxed, not encoded again: {rep2['mode']}")
    png = d / "cover.png"
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=540x960", "-frames:v", "1", str(png)], check=True)
    code, rep3 = E.run(str(master), "1MB", out=str(d / "cover.mp4"), preset="veryfast", poster=str(png), say=lambda s: None)
    check(code == 0 and rep3["cover"] and not rep3["script"] and any("cannot hold both" in n for n in rep3["notes"]), f"--poster: a cover instead of the script, said so: {rep3}")
    try:
        E.run(str(master), "1MB", out=str(d / "x.mp4"), poster=str(d / "none.png"), say=lambda s: None)
        check(False, "a missing poster is refused")
    except E.Cannot as e:
        check("no image at" in str(e), f"a missing poster is named: {e}")

# The true peak. A mix at −16 LUFS whose transients sit on the −1 dBTP ceiling (a square-wave hit and a 3.1 kHz ping every
# 0.375 s over a quiet pad, limited at 4× the rate as audio.js / record.py do): AAC at a low bitrate overshoots it to 0 dBTP.
MIX = ("aevalsrc='0.06*sin(2*PI*110*t)+0.04*sin(2*PI*165*t)+0.06*sin(2*PI*247*t+sin(2*PI*0.5*t))"
       "+1.0*sgn(sin(2*PI*330*t))*exp(-60*mod(t,0.375))+0.8*sin(2*PI*3100*t)*exp(-90*mod(t+0.19,0.375))':d=8:s=48000:c=stereo")
with tempfile.TemporaryDirectory() as d:
    d = Path(d)
    master = d / "mix.mp4"
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=1080x1920:r=30:d=8", "-f", "lavfi", "-i", MIX,
                    "-af", "volume=-4.2dB,aresample=192000,alimiter=limit=0.891:level=0:attack=1:release=60,aresample=48000",
                    "-c:v", "libx264", "-preset", "ultrafast", "-crf", "30", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest", str(master)], check=True)
    lufs, tp = E.true_peak(master)
    check(abs(lufs + 16) <= 0.5 and -1.6 <= tp <= -1.0, f"the master is mixed as record.py mixes it: {lufs} LUFS, {tp} dBTP")
    naive = d / "naive.m4a"   # what encode did before: the master's sound straight into AAC at the budget's bitrate
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(master), "-vn", "-c:a", "aac", "-b:a", "64k", str(naive)], check=True)
    check(E.true_peak(naive)[1] > E.TP_LIMIT, f"the fixture shows the bug: AAC at 64 kbit/s overshoots to {E.true_peak(naive)[1]} dBTP")

    def qa(mp4):
        r = subprocess.run([sys.executable, str(ROOT / "qa.py"), str(mp4)], capture_output=True, text=True, encoding="utf-8", errors="replace")
        rep = json.loads((Path(mp4).parent / "qa.latest.json").read_text(encoding="utf-8")).get("video") or {}
        return r.returncode, rep, r.stdout

    for to, src, mode in (("1MB", master, "two-pass"), ("tiktok", master, "crf")):
        code, rep = E.run(str(src), to, out=str(d / f"out.{to}.mp4"), preset="ultrafast", say=lambda s: None)
        s = rep.get("sound") or {}
        check(code == 0 and rep["mode"].startswith(mode) and s.get("truePeak", 0) <= E.TP_LIMIT and s.get("ceiling", 0) <= E.TP_CEILING,
              f"--to {to}: the sound is true-peak limited (≤ {E.TP_CEILING} dBTP before AAC, ≤ {E.TP_LIMIT} after): {rep.get('sound')}")
        qcode, q, said = qa(d / f"out.{to}.mp4")
        loud = [x for x in q.get("findings", []) if "loudness" in json.dumps(x)]
        check(qcode == 0 and q.get("ok") and not loud and q.get("true_peak", 0) <= E.TP_LIMIT,
              f"reely qa passes the --to {to} file (true peak {q.get('true_peak')}): {loud or said[-600:]}")
    hot = d / "hot.mp4"       # a master from elsewhere that fits but peaks over the limit: the picture copied, the sound limited
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(master), "-af", "volume=1.5dB", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", str(hot)], check=True)
    code, rep = E.run(str(hot), "16MB", out=str(d / "hot.16MB.mp4"), say=lambda s: None)
    check(code == 0 and rep["mode"] == "remux (the master fits), the sound limited" and E.true_peak(d / "hot.16MB.mp4")[1] <= E.TP_LIMIT,
          f"a hot master that fits: remuxed, its sound limited: {rep['mode']} {rep.get('sound')}")
    code, rep = E.run(str(master), "16MB", out=str(d / "cool.16MB.mp4"), say=lambda s: None)
    check(code == 0 and rep["mode"] == "remux (the master fits)" and rep["sound"].get("copied"), f"a master under the limit keeps its sound: {rep.get('sound')}")


def atoms(mp4):
    """The top-level boxes of an mp4, in order (faststart: moov before mdat)."""
    out, data = [], Path(mp4).read_bytes()
    i = 0
    while i + 8 <= len(data):
        n = int.from_bytes(data[i:i + 4], "big")
        out.append(data[i + 4:i + 8].decode("latin-1"))
        if n == 1:
            n = int.from_bytes(data[i + 8:i + 16], "big")
        if n < 8:
            break
        i += n
    return out


# YouTube (shorts | youtube): the upload file. A master under UPLOAD_MAX_KBPS keeps its picture bit for bit; the sound is
# AAC-LC 384 kbit/s, 48 kHz stereo — from the record's lossless bounce when it is the master's own — and the index is at the head.
with tempfile.TemporaryDirectory() as d:
    d = Path(d)
    rec = d / ".record"
    rec.mkdir()
    wav = rec / "audio.wav"
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", MIX, "-af", "volume=-4.2dB,aresample=192000,alimiter=limit=0.891:level=0:attack=1:release=60,aresample=48000",
                    "-t", "7.8", "-c:a", "pcm_s16le", str(wav)], check=True)
    import hashlib
    (rec / "manifest.json").write_text(json.dumps({"audio": {"sha256": hashlib.sha256(wav.read_bytes()).hexdigest()}}), encoding="utf-8")
    master = d / "up.mp4"
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=1080x1920:r=24:d=8", "-i", str(wav),
                    "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "30", "-pix_fmt", "yuv420p", "-af", "apad",
                    "-c:a", "aac", "-b:a", "192k", "-shortest", str(master)], check=True)
    f0 = E.facts(E.ffprobe(master))
    check(E.lossless_sound(master, d) == wav, "the bounce beside the master (its sha256 in the manifest) is found")
    for to in ("shorts", "youtube"):
        code, rep = E.run(str(master), to, out=str(d / f"up.{to}.mp4"), say=lambda s: None)
        out = d / f"up.{to}.mp4"
        info = json.loads(subprocess.run(["ffprobe", "-v", "error", "-of", "json", "-show_streams", "-show_format", str(out)], capture_output=True, text=True).stdout)
        v = [x for x in info["streams"] if x["codec_type"] == "video" and not x.get("disposition", {}).get("attached_pic")][0]
        a = [x for x in info["streams"] if x["codec_type"] == "audio"][0]
        same = subprocess.run(["ffmpeg", "-v", "error", "-i", str(master), "-map", "0:v:0", "-c", "copy", "-f", "md5", "-"], capture_output=True, text=True).stdout == \
            subprocess.run(["ffmpeg", "-v", "error", "-i", str(out), "-map", "0:v:0", "-c", "copy", "-f", "md5", "-"], capture_output=True, text=True).stdout
        check(code == 0 and rep["mode"].startswith("YouTube upload: the master's picture") and same, f"--to {to}: the master's picture, bit for bit: {rep['mode']}")
        check((a["codec_name"], a.get("profile"), int(a["sample_rate"]), a["channels"]) == ("aac", "LC", 48000, 2) and rep["sound"]["kbps"] == E.UPLOAD_AUDIO
              and int(a.get("bit_rate", 0)) > 200000,  # asked 384 kbit/s; ffmpeg's AAC spends less on a few sines, always more than the master's 192
              f"--to {to}: AAC-LC 48 kHz stereo at 384 kbit/s: {a.get('profile')} {a['sample_rate']} {a.get('bit_rate')}")
        check("lossless" in rep["sound"].get("from", "") and rep["sound"]["truePeak"] <= E.TP_LIMIT, f"--to {to}: the sound from the lossless bounce, limited: {rep['sound']}")
        check(abs(float(a.get("duration", 0)) - float(f0["video"]["duration"])) < 0.05, f"--to {to}: the sound as long as the picture: {a.get('duration')} {f0['video']['duration']}")
        top = atoms(out)
        check("moov" in top and "mdat" in top and top.index("moov") < top.index("mdat"), f"--to {to}: faststart (moov before mdat): {top}")
    (rec / "manifest.json").write_text(json.dumps({"audio": {"sha256": "0" * 64}}), encoding="utf-8")
    code, rep = E.run(str(master), "shorts", out=str(d / "up2.mp4"), say=lambda s: None)
    check(code == 0 and rep["sound"].get("from") == "the master's AAC", f"a bounce that is not the master's own is not used: {rep['sound']}")
    noisy = d / "noisy.mp4"  # past UPLOAD_MAX_KBPS: encoded again, capped, a closed GOP of half a second
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=1080x1920:r=24:d=3,noise=alls=60:allf=t",
                    "-c:v", "libx264", "-crf", "8", "-preset", "ultrafast", "-pix_fmt", "yuv420p", str(noisy)], check=True)
    kv = E.video_kbps(E.facts(E.ffprobe(noisy)))
    code, rep = E.run(str(noisy), "shorts", out=str(d / "noisy.shorts.mp4"), say=lambda s: None)
    got = E.video_kbps(E.facts(E.ffprobe(d / "noisy.shorts.mp4")))
    check(kv > E.UPLOAD_MAX_KBPS and code == 0 and rep["mode"].startswith("YouTube upload: crf") and got < kv, f"a master past {E.UPLOAD_MAX_KBPS} kbit/s ({kv:.0f}) is encoded again ({got:.0f}): {rep['mode']}")

print(f"{'✓' if not bad else '✗'} encode: {bad} failures")
sys.exit(1 if bad else 0)
