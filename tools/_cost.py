#!/usr/bin/env python3
"""
_cost.py — what a video costs to encode: the estimate `reely check` makes before a frame is recorded, the measurement
`reely qa` takes from the recorded file, and the delivery budget both are held against.

WHY  A video encoder pays for change. A picture that holds still costs next to nothing after its first frame; a paper
grain that re-seats itself twelve times a second changes every one of two million pixels, and x264 pays for all of them
each time — the same thirteen seconds came out at 76 MB with retro's weave and 15 MB on still paper, and a held card
costs seventeen times as much under the weave as on still paper. A WhatsApp deliverable has 16 MB. So what moves, and
whether somebody directed it to move, is a planning question, and this module answers it while the video is still a
scene file.

THE MEASUREMENT (in the browser, on the frames record.py would capture, at full size)
  mad    the mean absolute difference of the luma of two adjacent frames (t and t + 1/24 s), 0…255 — "how much moves".
         This is the number the tables print and the bands judge: under 2 is cheap, 2–6 is motion that earns its bits,
         above 6 for a second on end is a warning.
  diff   the size in bytes of the DIFFERENCE of the two frames (128 + now − before, per channel) as a JPEG.
  jpeg   the size in bytes of a frame as a JPEG.
  MAD alone does not predict bits: a counter that ticks and a grain that boils can have the same MAD, and the grain costs
  ten times as much, because noise cannot be predicted from its surroundings and a moved shape can (fitted on the
  calibration clips, a MAD-only model is within ± 30 % for one scene in four and off by up to 2.9×). A JPEG is a small
  transform codec of the same family as H.264: it charges for a difference picture roughly what an encoder charges for
  the residual — little for flat shapes and a faint glow, a great deal for grain. So the JPEG sizes carry the model, and
  the MAD stays the readable number beside it.

THE MODEL (MODEL below: the constants and how they were measured)
    a frame that is not a key frame   FRAME_A · diff^FRAME_P · ((jpeg + 10 kB) / 100 kB)^FRAME_J + FRAME_SKIP   bits
    a key frame                       (KEY_A · jpeg^KEY_P + KEY_FLAT) · (KEY_MID inside a scene)                bits
  The jpeg factor of the first line is the surface the change happens on: the same wipe costs more across paper grain
  than across a flat colour, because what it uncovers has to be coded.
  record.py encodes every scene as its own segment with a key frame every 4 s, so a scene of d seconds has ceil(d / 4)
  key frames. A scene's bitrate is the mean frame cost at the sampled pairs times the frame rate, plus its key frames.

SAMPLING  `reely check` cannot render every frame, so it looks at GROUPS runs of three consecutive frames per scene (two
adjacent pairs each — both phases of anything animated on twos): three in the scene's first second, where the
transition and the first entrances are, the rest spread over what follows; each run stands for its stretch of the
scene. Plus the scene's first frame (its key frame). An entrance that falls between two runs is missed and one that is
hit is over-weighted. It is an estimate for planning; `reely qa` measures the recorded file.

ATTRIBUTION  The same pairs are rendered once more with the texture pass held still (Reel.texture.force('static')).
What remains is the motion somebody directed; the difference is the texture's own. When the texture costs more than
everything else in a scene, `reely check` says so, in bits: "texture boils: 9× the bitrate for no directed motion".

    python3 tools/_cost.py calibrate clip.mp4=out/clip/index.html … --out cal.json    per-frame measurements + packets
    python3 tools/_cost.py fit cal.json …                                             → the constants of MODEL
    python3 tools/_cost.py records tests/unit/cost_calibration.json                  → RECORDS_FIT: MODEL against whole records
    python3 tools/_cost.py table videos/sky.scene.js [--at 6.3]                       every 2D style on one second of a
                                                                                      video, texture live against static

Nothing here is a subcommand of `reely` (the file name starts with `_`): sheet.py and qa.py import it.
"""
import json
import math
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

FPS = 24
GOP_SECONDS = 4.0  # record.py: -g fps*4, and every scene is its own segment (so it starts on a key frame)
SCENE_GOP_STYLES = frozenset({"woodcut"})  # record.py's: one key frame a scene (its first) — the GOP is the whole scene


def gop_seconds(meta=None):
    """The GOP record.py encodes this video with: the whole scene (inf) for a style in SCENE_GOP_STYLES, else 4 s."""
    return math.inf if (meta or {}).get("style") in SCENE_GOP_STYLES else GOP_SECONDS
AUDIO_KBPS = 192.0  # record.py muxes AAC at 192 kbit/s
REFERENCE_MB = 16.0  # without //@deliver: WhatsApp's limit, the tightest place a short video usually has to fit
PLATFORM_CAP_KBPS = 12000.0  # //@deliver tiktok | reels | shorts: no size limit a short video reaches, but the picture is capped here
GROUPS = 7  # runs of three consecutive frames sampled per scene: three in its head, the rest across its body
HEAD_SECONDS, HEAD_RUNS = 1.0, 3  # a scene's head — the transition into it and the first entrances — is where most of its change is
RUN = 3  # frames per run: two adjacent pairs, so both phases of anything animated on twos are seen
FRAME_QUALITY, DIFF_QUALITY = 0.98, 0.9  # canvas.toDataURL('image/jpeg', q) for a frame and for a difference picture: what the model was calibrated at
MAD_CHEAP, MAD_HIGH = 2.0, 6.0  # the bands: under 2 cheap, 2–6 motion that earns its bits, above 6 expensive
MAD_HIGH_SECONDS = 1.0  # … and "above 6" is a finding when it lasts this long
TEXTURE_SHARE = 0.5  # the texture "dominates" a scene when it is more than half of the scene's estimated bits …
TEXTURE_FLOOR_KBPS = 400.0  # … and those bits are worth talking about
HELD_STILL = 0.05  # the held note speaks only of a texture pass that holds still: its live-against-static share is at most this
HELD_SHARE = 0.4  # a texture that holds still and is still more than this share of the dearest scene's bits gets a note (held_share)
SURFACE_FLOOR, SURFACE_UNIT = 1e4, 1e5  # bytes: the frame's JPEG size enters the frame cost as ((jpeg + floor) / unit) ^ FRAME_J
MASTER_SQUEEZE = 4.0  # a master more than this many times its delivery budget cannot be encoded down to it and still look like itself

# ── the model ──────────────────────────────────────────────────────────────
# Measured, not derived (2026-12-03; ffmpeg 6.1.1 / libx264, Chromium 158 on the CPU rasteriser). Ten clips were recorded
# with record.py as it is (crf 18, preset medium, a key frame every 4 s and at every scene, two B-frames, video only):
#   tests/texture_cost.scene.js — 12.9 s of an ordinary block-built video — in flat, neon, papercut, watercolor,
#   chalkboard, noir, retro and retro with //@texture live;  tests/texture_modes.scene.js and
#   tests/texture_static.scene.js — held cards on retro's paper: under the weave, in an accent window, with no texture.
# `calibrate` measured every frame of every clip in the page (MEASURE_JS) and `fit` set the measurements against the
# packet sizes: key frames one by one, the other frames in windows of six (x264 moves bits between neighbouring P and B
# frames), both by least squares on the logarithm, then SCALE centres the whole on the median scene. What was recorded,
# and what the model makes of it when it measures every frame:
#   flat 1.9 MB (model 1.15×) · neon 4.5 (1.56×) · papercut 5.6 (0.91×) · watercolor 6.1 (0.92×) · chalkboard 8.8 (0.90×)
#   · noir 12.3 (1.24×) · retro 14.9 (1.01×) · retro with the weave 76.1 (1.17×) · the card fixtures 38.9 and 32.7 (0.92×, 0.90×)
#   per scene (31 of them, 220 kbit/s … 70 Mbit/s): within ± 30 % for 84 %, within ± 50 % for 87 %, within 2× for all.
# The model knows nothing about motion compensation, so a style of regular patterns and glows that an encoder predicts
# well (neon) comes out half as much again; and `reely check` samples a scene instead of measuring every frame, which
# adds its own error (on these clips: the sampled estimate is within ± 20 % of the every-frame one for nine scenes in
# ten; against the recordings it is 0.90–1.58× per clip, and per scene within ± 30 % for 84 %, within 1.7× for all).
# Good for a plan and for "which layer pays"; `reely qa` measures. When record.py's x264 settings change, record the
# clips again and run `calibrate` and `fit`.
MODEL = {
    "encoder": "libx264 crf 18 preset medium, 1080×1920, 24 fps (record.py's x264_args)",
    "SCALE": 1.1779,
    "FRAME_A": 1.8431, "FRAME_P": 0.95523, "FRAME_J": 0.53214, "FRAME_SKIP": 885.42,
    "KEY_A": 0.0036461, "KEY_P": 1.5006, "KEY_FLAT": 77865.0, "KEY_MID": 1.1388,
}
# Three of the calibration measurements, kept as the unit test's anchors (tests/unit/texture_cost_test.py):
ANCHORS = {
    "weave": {"frame": (1_067_232, 1_539_204), "bits": 4_421_213},  # a frame on which retro's grain re-seats over a held card: (diff, jpeg) → recorded bits
    "paper": {"jpeg": 1_526_160, "bits": 8_970_720},  # a key frame inside a scene of the retro clip (still paper)
    "flat": {"jpeg": 239_562, "bits": 826_376},  # the same frame of the flat clip
}


# ── the correction measured on records ─────────────────────────────────────
# MODEL is fitted frame by frame on the 2026-12-03 clips; held against whole records a week later it over-predicted: the
# neon test video (videos/neuron.scene.js) at 1.73× its real bitrate. So `reely check`'s scene estimates were set against
# the segments record.py wrote for eleven videos in nine styles (2026-12-10; seventeen in ten since 2026-12-13, the calibration data and its test:
# tests/unit/cost_calibration.json, tests/unit/cost_calibration_test.py) — the over-prediction grows with the motion:
# a moved shape is a large JPEG difference picture but a cheap motion vector, which the model cannot see, while a texture
# that boils is noise no vector predicts. So the estimate is divided by A · (mad + OFF)^B, where mad is the scene's mean
# MAD with the texture held still (the directed motion; the MAD itself when the texture does not move), held to the
# data's range (no extrapolation),
# fitted by least squares on the log ratio, and by a style's own residual where two or more records of it agree (neon:
# glows on black, which x264 predicts better than any JPEG measure says). Before → after, per video, predicted ÷ recorded:
# see RECORDS_FIT["about"]. `python3 tools/_cost.py records tests/unit/cost_calibration.json` fits it again.
# Refitted 2026-12-13 (seventeen records, ten styles): the halftone video videos/hiccup.scene.js projected 65 MB against
# 82 MB recorded (0.79×) and origami's volcano 0.82× — dense dots and folded paper cost x264 more than their MAD says.
# Restyled copies of volcano, neuron and honey (halftone, origami, noir) gave those styles the two records a residual needs.
RECORDS_FIT = {"A": 1.0259, "B": 0.2164, "OFF": 0.5, "MAD": (0.25, 6.781), "STYLE": {"halftone": 0.954, "neon": 1.358, "noir": 1.156, "origami": 0.844, "watercolor": 0.884}, "about": "seventeen records, predicted ÷ recorded per video with the fit of 2026-12-10 → this one: hiccup (halftone) 0.79 → 0.92, volcano (origami) 0.82 → 1.07, neuron in origami 0.72 → 0.97, volcano in halftone 0.87 → 1.01, honey in halftone 0.91 → 1.03, volcano in noir 1.08 → 0.99, 01-lighthouse (noir) 1.29 → 1.15, neuron (neon) 0.99 → 1.00, 02-hit (neon) 1.07 → 1.04, 07-pulse (papercut) 0.96 → 1.10, 05-camera (flat) 1.10 → 1.16, 10-director (pixel) 1.14 → 1.18, 04-stop (halftone) 1.02 → 1.11, retro's weave boiling 0.88 → 0.97, seed (watercolor) 1.13 → 1.12, 09-invented (thermal) 0.82 → 0.85, honey (watercolor) 0.90 → 0.90; per scene within ± 30 % 80 % → 90 %, within ± 50 % 95 % → 98 % (the raw model before any correction: neuron 1.73×, 49 % of scenes within ± 30 %)"}


def records_factor(mad, style=None, fit=None):
    """What a scene estimate is divided by to match records: A · (clamped mad + OFF)^B × the style's residual. `mad`: the
    scene's mean MAD with the texture held still (its stillMad)."""
    f = fit or RECORDS_FIT
    lo, hi = f["MAD"]
    return f["A"] * (min(max(float(mad), lo), hi) + f["OFF"]) ** f["B"] * f["STYLE"].get(str(style or ""), 1.0)


def fit_records(rows, styles_min=2, mad_range=None, off=0.5):
    """
    The records correction from calibration rows [{video, style, scene, seconds, raw (the model's kbit/s), stillMad (the
    scene's MAD with the texture held still), real (the recorded segment's kbit/s)}] → a fit dict like RECORDS_FIT (without
    "about"). Least squares on log(raw / real) = log A + B · log(stillMad + OFF); then, per style recorded in at least
    `styles_min` videos, the geometric mean of what is left.
    """
    import numpy as np
    lo, hi = mad_range or (min(r["stillMad"] for r in rows), max(r["stillMad"] for r in rows))
    lo = max(lo, 0.25)
    X = np.array([[1.0, math.log(min(max(r["stillMad"], lo), hi) + off)] for r in rows])
    y = np.array([math.log(r["raw"] / r["real"]) for r in rows])
    c = np.linalg.lstsq(X, y, rcond=None)[0]
    fit = {"A": round(float(math.exp(c[0])), 4), "B": round(float(c[1]), 4), "OFF": off, "MAD": (round(lo, 3), round(hi, 3)), "STYLE": {}}
    by = {}
    for r in rows:
        by.setdefault(r["style"], []).append(r)
    for st, rs in sorted(by.items()):
        if len({r["video"] for r in rs}) >= styles_min:
            fit["STYLE"][st] = round(float(math.exp(np.mean([math.log(r["raw"] / records_factor(r["stillMad"], None, fit) / r["real"]) for r in rs]))), 3)
    return fit


def frame_bits(diff_bytes, jpeg_bytes, model=MODEL):
    """
    Estimated size in bits of a frame that is not a key frame: from the JPEG size of its difference from the frame before
    it, and — the same change costs more on a detailed picture than on a flat one — the JPEG size of the frame itself.
    """
    surface = ((max(0.0, float(jpeg_bytes)) + SURFACE_FLOOR) / SURFACE_UNIT) ** model["FRAME_J"]
    return model["SCALE"] * (model["FRAME_A"] * max(0.0, float(diff_bytes)) ** model["FRAME_P"] * surface + model["FRAME_SKIP"])


def key_bits(jpeg_bytes, first=True, model=MODEL):
    """Estimated size in bits of a key frame, from the JPEG size of the frame. `first`: the one a scene starts on (the others cost KEY_MID times as much)."""
    return model["SCALE"] * (model["KEY_A"] * max(0.0, float(jpeg_bytes)) ** model["KEY_P"] + model["KEY_FLAT"]) * (1.0 if first else model["KEY_MID"])


def key_frames(seconds, gop=GOP_SECONDS):
    """Key frames in a scene of this length: one at its start (its own segment), then one per GOP."""
    return max(1, math.ceil(seconds / gop - 1e-9))


def scene_kbps(pairs, first_jpeg, typical_jpeg, seconds, weights=None, fps=FPS, model=MODEL, gop=GOP_SECONDS):
    """
    Estimated video bitrate of one scene in kbit/s. `pairs` are the sampled adjacent-frame differences as (JPEG size of
    the difference, JPEG size of the frame); pair k stands for `weights[k]` of the scene (default: equal shares).
    `first_jpeg` is the JPEG size of the scene's first frame and `typical_jpeg` that of a frame inside it (for the key
    frames every 4 s).
    """
    if seconds <= 0:
        return 0.0
    weights = list(weights) if weights is not None else [1.0] * len(pairs)
    per_frame = sum(w * frame_bits(d, j, model) for w, (d, j) in zip(weights, pairs)) / sum(weights) if pairs and sum(weights) > 0 else frame_bits(0, 0, model)
    keys = key_frames(seconds, gop)
    frames = max(keys, round(seconds * fps))
    bits = per_frame * (frames - keys) + key_bits(first_jpeg, True, model) + key_bits(typical_jpeg, False, model) * (keys - 1)
    return bits / seconds / 1000.0


def project(kbps, seconds, audio_kbps=AUDIO_KBPS):
    """Per-scene video bitrates + scene lengths → {"videoKbps", "totalKbps", "sizeMB", "seconds"} for the whole file (MB = 10⁶ bytes)."""
    total = sum(seconds)
    video = sum(k * d for k, d in zip(kbps, seconds)) / total if total > 0 else 0.0
    return {"videoKbps": round(video, 1), "totalKbps": round(video + audio_kbps, 1), "sizeMB": round((video + audio_kbps) * total / 8000.0, 2), "seconds": round(total, 3)}


def band(mad):
    """'cheap' | 'fine' | 'high' — where a mean absolute difference sits (under 2, 2–6, above 6)."""
    return "cheap" if mad < MAD_CHEAP else "fine" if mad <= MAD_HIGH else "high"


def high_spans(run_mads, slices, limit=MAD_HIGH, least=MAD_HIGH_SECONDS):
    """
    Where the picture changes by more than `limit` levels a frame for `least` seconds on end, judged on the sampled runs:
    run j stands for the stretch slices[j] = (from, to) of the scene, in seconds. → [(from, to, mean MAD over the stretch)].
    """
    out, a = [], None
    n = min(len(run_mads), len(slices))
    for j in range(n + 1):
        hot = j < n and run_mads[j] > limit
        if hot and a is None:
            a = j
        if not hot and a is not None:
            t0, t1 = slices[a][0], slices[j - 1][1]
            if t1 - t0 >= least - 1e-9:
                out.append((round(t0, 3), round(t1, 3), round(sum(m * (b - c) for m, (c, b) in zip(run_mads[a:j], slices[a:j])) / (t1 - t0), 3)))
            a = None
    return out


# ── the budget ─────────────────────────────────────────────────────────────
def budget_of(meta):
    """
    The budget a build is held against: {"target", "budgetMB", "declared", "capKbps"}. `declared` is True when the scene
    file says //@deliver with a size limit (whatsapp, <N>MB); otherwise the reference budget (16 MB) is used and findings
    are notes, not warnings. `capKbps` is the picture's bitrate cap of a platform target (tiktok, reels, shorts), else None.
    """
    import build as builder
    raw = (meta or {}).get("deliver")
    if raw:
        try:
            d = builder.parse_deliver(raw)
        except ValueError:  # build.py refuses such a value, so this is a page built by something else: the reference budget
            d = None
        if d and d["budgetMB"]:
            return {"target": d["target"], "budgetMB": float(d["budgetMB"]), "declared": True, "capKbps": None}
        if d:
            return {"target": d["target"], "budgetMB": REFERENCE_MB, "declared": False, "capKbps": PLATFORM_CAP_KBPS}
    return {"target": None, "budgetMB": REFERENCE_MB, "declared": False, "capKbps": None}


def budget_kbps(budget_mb, seconds, audio_kbps=AUDIO_KBPS):
    """The average VIDEO bitrate a file of this length may have to fit the budget, in kbit/s (never below 0)."""
    return max(0.0, budget_mb * 8000.0 / seconds - audio_kbps) if seconds > 0 else 0.0


def squeeze(size_mb, budget_mb):
    """How many times too big the file is for the budget (1.0 = it just fits)."""
    return size_mb / budget_mb if budget_mb > 0 else float("inf")


def budget_name(b):
    """'//@deliver whatsapp (16 MB)' or 'the 16 MB a WhatsApp video may have' — how the budget is called in a line."""
    if b["declared"]:
        return f"//@deliver {b['target']}" + ("" if b["target"].upper().endswith("MB") else f" ({b['budgetMB']:g} MB)")
    if b.get("target"):  # a platform (tiktok reels shorts youtube): no size limit, only the reference to compare with
        return f"the {b['budgetMB']:g} MB reference (//@deliver {b['target']} sets no size limit)"
    return f"the {b['budgetMB']:g} MB a WhatsApp video may have"


# ── measuring frames in the page ───────────────────────────────────────────
# Render runs of frames (each a list of times) and measure them: the first frame of a run as a JPEG (`every`: all of
# them), every later one against the frame before it (MAD of the luma; the difference picture as a JPEG). `forced` holds
# the texture pass in one mode for the duration of the call (Reel.texture.force) — 'static' is how the texture's own share
# is found. JPEG sizes are net of an empty picture's.
MEASURE_JS = """([runs, forced, qFrame, qDiff, every]) => {
  const c = document.getElementById('rl-stage'), ctx = c.getContext('2d'), w = c.width, h = c.height;
  const o = document.createElement('canvas');   // the difference picture: one canvas for the whole call
  o.width = w; o.height = h;
  const octx = o.getContext('2d'), img = octx.createImageData(w, h), out = img.data;
  const bytes = (cv, q) => Math.round((cv.toDataURL('image/jpeg', q).length - 23) * 3 / 4);
  octx.fillStyle = '#808080'; octx.fillRect(0, 0, w, h);
  const blankFrame = bytes(o, qFrame), blankDiff = bytes(o, qDiff);
  const rows = [], before = Reel.texture.forced;
  if (forced) Reel.texture.force(forced);
  try {
    runs.forEach((times, run) => {
      let prev = null;
      for (const t of times) {
        player.render(t);
        const d = ctx.getImageData(0, 0, w, h).data, it = { t, run };
        if (!prev || every) it.jpeg = Math.max(0, bytes(c, qFrame) - blankFrame);
        if (prev) {
          let a = 0;
          for (let p = 0; p < d.length; p += 4) {
            const dr = d[p] - prev[p], dg = d[p + 1] - prev[p + 1], db = d[p + 2] - prev[p + 2], y = 0.2126 * dr + 0.7152 * dg + 0.0722 * db;
            out[p] = 128 + dr; out[p + 1] = 128 + dg; out[p + 2] = 128 + db; out[p + 3] = 255;   // the array clamps to 0…255
            a += y < 0 ? -y : y;
          }
          octx.putImageData(img, 0, 0);
          it.mad = a / (w * h); it.diff = Math.max(0, bytes(o, qDiff) - blankDiff);
        }
        rows.push(it); prev = d;
      }
    });
  } finally { if (forced) Reel.texture.force(before); }
  return rows;
}"""
# Does the texture pass of this video move at all? `timed`: the style splits identity from accent, something drives the
# amount, or its classic texture(ctx, t) takes the time.
TEXTURE_JS = """() => { const T = Reel.texture, st = Reel.styles[(window.__VIDEO_META__ || {}).style] || {}, info = T.info();
  return Object.assign(info, { timed: info.split || info.driven || (st.texture ? st.texture.length > 1 : false) }); }"""


def sample_groups(starts, fps=FPS, groups=GROUPS, run=RUN):
    """
    Where a video is looked at: per scene, up to `groups` runs of `run` consecutive frames on the frame grid —
    [[{"times": [t, t + 1/fps, …], "from": a, "to": b}, …], …]. A run stands for the stretch from…to of its scene
    (scene-local seconds) and sits in its middle. The head of a scene (its first second, at most a third of it) gets
    HEAD_RUNS of the runs, because that is where the transition and the first entrances are; the rest are spread evenly
    over what follows. A scene too short for that many separate runs gets fewer (never less than one).
    The frames are record.py's: scene k is frames round(start · fps) … round(next start · fps) − 1, and frame f is the
    picture at exactly f / fps — not rounded, because a style that steps on twos (floor(t · 12)) steps on these very times.
    """
    out = []
    bounds = [round(t * fps) for t in starts]
    for first, end in zip(bounds, bounds[1:]):
        n = max(1, end - first)
        head = min(round(HEAD_SECONDS * fps), n // 3) if groups > 1 else 0
        head_runs = min(HEAD_RUNS, groups // 2, head // run)
        if head_runs < 1:
            head, head_runs = 0, 0
        parts = [(0, head, head_runs), (head, n, max(1, min(groups - head_runs, (n - head) // run)))]
        runs = []
        for lo, hi, k in parts:
            for j in range(k):
                f = lo + min(max(0, hi - lo - run), max(0, int((j + 0.5) * (hi - lo) / k) - run // 2))
                runs.append({"times": [(first + f + d) / fps for d in range(min(run, n))],
                             "from": round((lo + j * (hi - lo) / k) / fps, 6), "to": round((lo + (j + 1) * (hi - lo) / k) / fps, 6)})
        out.append(runs)
    return out


def measure(page, runs, forced=None, every=False):
    """
    [{t, run, jpeg} | {t, run, mad, diff}] for the frames of `runs` ([[t, …], …]): the first frame of a run as a JPEG
    (`every`: each frame), every later one against the frame before it.
    """
    return page.evaluate(MEASURE_JS, [[list(r) for r in runs], forced, FRAME_QUALITY, DIFF_QUALITY, bool(every)])


def scene_estimate(rows, seconds, slices, fps=FPS, gop=GOP_SECONDS):
    """
    One scene's measured rows (run 0 = the scene's first frame alone, run j ≥ 1 = the sampled run that stands for
    slices[j − 1] = (from, to) seconds of the scene) → {"kbps", "mad", "runMads", "pairs"}; the means are weighted by
    the length each run stands for.
    """
    pairs = [r for r in rows if "diff" in r]
    of_run = {}  # the JPEG size of each run's first frame: the surface its pairs change on
    for r in rows:
        if "jpeg" in r:
            of_run.setdefault(r["run"], r["jpeg"])
    firsts = [of_run[k] for k in sorted(of_run)]
    first, typical = (firsts[0] if firsts else 0.0), (sum(firsts[1:]) / len(firsts[1:]) if len(firsts) > 1 else firsts[0] if firsts else 0.0)
    count = {}
    for r in pairs:
        count[r["run"]] = count.get(r["run"], 0) + 1
    weight = lambda r: (slices[r["run"] - 1][1] - slices[r["run"] - 1][0]) / count[r["run"]]  # noqa: E731
    weights = [weight(r) for r in pairs]
    run_mads = []
    for j in range(1, len(slices) + 1):
        ms = [r["mad"] for r in pairs if r["run"] == j]
        run_mads.append(sum(ms) / len(ms) if ms else 0.0)
    total = sum(weights)
    return {"kbps": scene_kbps([(r["diff"], of_run.get(r["run"], typical)) for r in pairs], first, typical, seconds, weights, fps, gop=gop), "pairs": len(pairs),
            "mad": sum(w * r["mad"] for w, r in zip(weights, pairs)) / total if total > 0 else 0.0, "runMads": run_mads}


def estimate(page, starts, meta=None, fps=FPS, groups=GROUPS, attribute=True):
    """
    The encoding-cost estimate of a built video that is open in `page` (capture mode, full resolution).
    → {"scenes": [{scene, seconds, mad, band, kbps, texture: {mode, own, stillKbps, kbps, share, stillMad, motionShare}}], "videoKbps", "sizeMB",
       "budget": {…}, "squeeze", "findings": [{level, kind, scene, message}], "model", "sampled"}
    """
    tex = page.evaluate(TEXTURE_JS)
    plan = sample_groups(starts, fps, groups)
    gop = gop_seconds(meta)
    scenes = []
    for i, sampled in enumerate(plan):
        seconds = starts[i + 1] - starts[i]
        slices = [(r["from"], r["to"]) for r in sampled]
        runs = [[round(starts[i] * fps) / fps]] + [r["times"] for r in sampled]  # run 0: the frame the scene's segment starts on (its key frame)
        got = scene_estimate(measure(page, runs), seconds, slices, fps, gop)
        spec = (tex.get("scenes") or [{}] * len(plan))[i] or {}
        mode = spec.get("mode", tex.get("mode"))
        sc = {"scene": i + 1, "seconds": round(seconds, 3), "pairs": got["pairs"], "mad": round(got["mad"], 3), "band": band(got["mad"]),
              "kbps": round(got["kbps"], 1), "texture": {"mode": mode, "own": bool(spec.get("own"))}}
        spans = high_spans(got["runMads"], slices)
        moving = (tex.get("timed") and mode in ("live", "accent")) or (tex.get("driven") and mode != "off")
        if attribute and moving and got["pairs"]:  # the same frames with the texture held still: what is left is directed motion
            still = scene_estimate(measure(page, runs, "static"), seconds, slices, fps, gop)
            fix = records_factor(still["mad"], (meta or {}).get("style"))  # MODEL against records (RECORDS_FIT): the directed motion's MAD
            got["kbps"] /= fix
            still["kbps"] /= fix  # one factor for both: the texture's share of the bits stays what the model measured
            sc["texture"].update(stillKbps=round(still["kbps"], 1), kbps=round(max(0.0, got["kbps"] - still["kbps"]), 1),
                                 share=round(max(0.0, 1 - still["kbps"] / got["kbps"]), 3) if got["kbps"] > 0 else 0.0, stillMad=round(still["mad"], 3),
                                 motionShare=round(max(0.0, 1 - still["mad"] / got["mad"]), 3) if got["mad"] > 0 else 0.0)
            spans = [s for s in spans if high_spans(still["runMads"], slices)]  # a boil is the texture finding's to report, not this one's
        else:
            got["kbps"] /= records_factor(got["mad"], (meta or {}).get("style"))  # MODEL against records (RECORDS_FIT)
            sc["texture"].update(stillKbps=round(got["kbps"], 1), kbps=0.0, share=0.0, stillMad=round(got["mad"], 3), motionShare=0.0)
        sc["kbps"] = round(got["kbps"], 1)  # corrected against records in either branch above
        sc["high"] = [{"from": a, "to": b, "mad": round(m, 2)} for a, b, m in spans]
        still_runs = still["runMads"] if attribute and moving and got["pairs"] else got["runMads"]  # directed motion per sampled run (tools/density.py)
        sc["runs"] = [{"from": round(a, 3), "to": round(b, 3), "mad": round(m, 3)} for (a, b), m in zip(slices, still_runs)]
        scenes.append(sc)
    texture = {"mode": tex.get("mode"), "from": tex.get("from"), "split": tex.get("split"), "timed": tex.get("timed")}
    if attribute and scenes and tex.get("mode") != "off":
        texture["held"] = held_share(page, plan, starts, scenes, meta, fps)
    return summarise(scenes, meta, texture, groups)


def held_share(page, plan, starts, scenes, meta=None, fps=FPS):
    """
    What the texture pass costs even when it holds still: the dearest scene's sampled runs drawn again with no texture
    pass (Reel.texture.force('off')) → {scene, kbps, offKbps, share}. A static grain is no boil, and still the encoder pays
    for it — at every key frame, and wherever the picture moves under it (nothing predicts the world moving under a
    still grain): woodcut's paper grain is three fifths of its bits. One scene is drawn, so the check stays cheap.
    """
    k = max(range(len(scenes)), key=lambda i: scenes[i]["kbps"] * scenes[i]["seconds"])
    seconds = starts[k + 1] - starts[k]
    slices = [(r["from"], r["to"]) for r in plan[k]]
    runs = [[round(starts[k] * fps) / fps]] + [r["times"] for r in plan[k]]
    gop = gop_seconds(meta)
    still = scene_estimate(measure(page, runs, "static"), seconds, slices, fps, gop)
    off = scene_estimate(measure(page, runs, "off"), seconds, slices, fps, gop)
    fix = records_factor(still["mad"], (meta or {}).get("style"))  # one factor for both: the share is what the model measured
    a, b = still["kbps"] / fix, off["kbps"] / fix
    return {"scene": k + 1, "kbps": round(a, 1), "offKbps": round(b, 1), "share": round(max(0.0, 1 - b / a), 3) if a > 0 else 0.0}


def summarise(scenes, meta=None, texture=None, groups=GROUPS):
    """Per-scene estimates → the report `reely check` prints and writes: totals, the budget, the findings."""
    lengths = [s["seconds"] for s in scenes]
    total = project([s["kbps"] for s in scenes], lengths)
    still = project([s["texture"].get("stillKbps", s["kbps"]) for s in scenes], lengths)
    b = budget_of(meta)
    q = squeeze(total["sizeMB"], b["budgetMB"])
    allowed = budget_kbps(b["budgetMB"], total["seconds"])
    findings = []
    for s in scenes:
        t = s["texture"]
        if t.get("share", 0) > TEXTURE_SHARE and t.get("kbps", 0) > TEXTURE_FLOOR_KBPS:  # the texture pass costs more than everything else in the scene
            times = s["kbps"] / max(t["stillKbps"], 1.0)
            cost = f"{s['kbps']:,.0f} kbit/s, {t['stillKbps']:,.0f} with the texture held still"
            if t.get("mode") == "live" and not t.get("own"):  # nobody asked for it in this scene: it is the video's (or the style's) mode
                findings.append({"level": "warning", "kind": "texture", "scene": s["scene"],
                                 "message": f"texture boils: {times:.0f}× the bitrate for no directed motion ({cost} — the texture layer accounts for "
                                            f"{t.get('motionShare', t['share']):.0%} of the motion in scene {s['scene']} and {t['share']:.0%} of its bits) — use //@texture static"})
            else:  # directed: the scene file asks for it here (texture: 'live', an accent window), or a driver raises it. A note on what it costs
                how = ("shorten the accent window or lower `accent`" if t.get("mode") == "accent" else "`texture: 'static'` on the scene holds it still" if t.get("own")
                       else "lower what drives the accent (Reel.texture.drive), or give the scene `texture: 'static'`")
                who = "this scene asks for" if t.get("own") else "a driver gives this scene"
                findings.append({"level": "note", "kind": "texture", "scene": s["scene"],
                                 "message": f"the moving texture {who} is {t['share']:.0%} of its bits ({cost}: {times:.0f}×) — the price of the accent; "
                                            f"if the file has to shrink: {how}"})
        for h in s.get("high") or []:
            findings.append({"level": "warning", "kind": "motion", "scene": s["scene"],
                             "message": f"the picture changes by {h['mad']:.1f} levels a frame for about {h['to'] - h['from']:.1f} s ({h['from']:.1f}–{h['to']:.1f} s into the scene; above {MAD_HIGH:g} is expensive, "
                                        f"{s['kbps']:,.0f} kbit/s here) — hold what does not need to move: the background, the camera, a long transition"})
    held = (texture or {}).get("held")
    sc = held and held["scene"]
    still_there = held and next((s for s in scenes if s["scene"] == sc), {}).get("texture", {}).get("share", 0) <= HELD_STILL  # measured: live = static there
    if held:
        held["still"] = bool(still_there)  # report_lines speaks of a held texture only then
    told = held and any(f["kind"] == "texture" and f["scene"] == sc for f in findings)  # a boil (or an accent's price) is that scene's finding
    if held and still_there and not told and held.get("share", 0) > HELD_SHARE and held["kbps"] - held["offKbps"] > TEXTURE_FLOOR_KBPS:  # a still texture that is most of the bits
        findings.append({"level": "note", "kind": "texture", "scene": sc,
                         "message": f"the texture pass holds still and is still {held['share']:.0%} of the bits ({held['kbps']:,.0f} kbit/s, {held['offKbps']:,.0f} without it): "
                                    f"a still grain is paid at every key frame and wherever the picture moves under it — it is the look; where the file must shrink, "
                                    f"hold the camera (or only the background: `camera: {{ move, bgParallax: 0 }}`) where the scene does not need the move, "
                                    f"or //@texture off"})
    if b["capKbps"] and total["videoKbps"] > b["capKbps"]:
        findings.append({"level": "warning", "kind": "budget", "scene": None,
                         "message": f"the picture averages {total['videoKbps']:,.0f} kbit/s — //@deliver {b['target']} caps it at {b['capKbps']:,.0f}, so the platform's own encode will take "
                                    f"{1 - b['capKbps'] / total['videoKbps']:.0%} of the bits away"})
    if q > 1 and not b["capKbps"]:  # a platform target has no size limit: its cap (above) is what the picture is held to
        over = sorted((s for s in scenes if s["kbps"] > allowed), key=lambda s: -s["kbps"] * s["seconds"])
        worst = ", ".join(f"scene {s['scene']} ({s['kbps'] * s['seconds'] / 8000.0:.1f} MB)" for s in over[:3])
        msg = (f"projected {total['sizeMB']:.1f} MB at the master's quality — {q:.1f}× {budget_name(b)}. A delivery encode would have to drop "
               f"{1 - 1 / q:.0%} of the bits" + (f"; the most expensive: {worst}" if worst else ""))
        if still["sizeMB"] < total["sizeMB"] * 0.8:
            msg += f". With the texture held still: {still['sizeMB']:.1f} MB"
        findings.append({"level": "warning" if b["declared"] else "note", "kind": "budget", "scene": None, "message": msg})
    return {"scenes": scenes, "videoKbps": total["videoKbps"], "totalKbps": total["totalKbps"], "sizeMB": total["sizeMB"], "seconds": total["seconds"],
            "stillSizeMB": still["sizeMB"], "budget": dict(b, videoKbps=round(allowed, 1)), "squeeze": round(q, 3), "texture": texture or {},
            "findings": findings, "sampled": {"runs": groups, "framesPerRun": RUN, "fps": FPS}, "model": MODEL["encoder"]}


def report_lines(rep):
    """The estimate as the lines `reely check` prints: a table per scene, the projection, the findings."""
    out = [f"encoding cost  estimated from {rep['sampled']['runs']} × {rep['sampled']['framesPerRun']} frames per scene ({rep['model']})"]
    tex = rep.get("texture") or {}
    held = tex.get("held") or {}
    out.append(f"               texture {tex.get('mode', '?')}" + {"meta": " (//@texture)", "style": " (the style's default)", "default": ""}.get(tex.get("from"), "")
               + (" — this style's texture pass does not move" if tex.get("timed") is False and tex.get("mode") == "live" else "")
               + (f" · held still, {held['share']:.0%} of scene {held['scene']}'s bits" if held.get("still", True) and held.get("share", 0) >= 0.005 else ""))
    out.append("               scene   length   diff (MAD)          est. kbit/s   texture")
    for s in rep["scenes"]:
        t = s["texture"]
        tex_col = f"{t.get('mode', '')}" + (f" · {t['share']:.0%} of the bits" if t.get("share", 0) >= 0.005 else "")
        out.append(f"               {s['scene']:>5}   {s['seconds']:5.2f} s   {s['mad']:6.2f}  {s['band']:<6}   {s['kbps']:13,.0f}   {tex_col}")
    b = rep["budget"]
    fits = rep["squeeze"] <= 1
    out.append(f"               projected {rep['sizeMB']:.1f} MB · {rep['videoKbps']:,.0f} kbit/s video + {AUDIO_KBPS:.0f} audio over {rep['seconds']:.1f} s"
               + (f" — fits {budget_name(b)}" if fits else ""))
    for f in rep["findings"]:
        at = f"scene {f['scene']} · " if f["scene"] else ""
        out.append(f"  {'!' if f['level'] == 'warning' else '·'} cost: {at}{f['message']}")
    if not rep["findings"]:
        out.append(f"  ✓ cost: no texture boils, and the projected file fits {budget_name(b)}")
    return out


# ── the recorded file ──────────────────────────────────────────────────────
def packets(mp4):
    """Every video packet of a file: [(pts seconds, bytes, is key frame)], in presentation order."""
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "packet=pts_time,size,flags", "-of", "csv=p=0", str(mp4)],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    out = []
    for line in r.stdout.splitlines():
        m = re.match(r"\s*(-?[\d.]+),(\d+),(\w*)", line)
        if m:
            out.append((float(m.group(1)), int(m.group(2)), "K" in m.group(3)))
    return sorted(out)


def segment_kbps(pk, first, end, fps=FPS):
    """
    Video bitrate of frames first … end − 1 in kbit/s. Scenes are counted in frames, as record.py cuts them (scene k is
    frames round(start · fps) … round(next start · fps) − 1), so that a scene's key frame is its own: by the clock it can
    be shown up to half a frame before the scene's start, and would be charged to the scene before.
    """
    return sum(size for t, size, _ in pk if first <= round(t * fps) < end) * 8 / 1000.0 / ((end - first) / fps) if end > first else 0.0


def is_deliverable(mp4, b):
    """True when the file is named as the delivery encode of the build's target: <name>.<target>.mp4 (x.whatsapp.mp4, x.25MB.mp4)."""
    return bool(b.get("target")) and Path(mp4).name.lower().endswith(f".{b['target'].lower()}.mp4")


def file_report(pk, size_bytes, starts=None, meta=None, deliverable=False, fps=FPS):
    """
    The cost of a recorded file from its packets ([(seconds, bytes, key)]) and its size → {"sizeMB", "videoKbps",
    "totalKbps", "scenes": [{scene, t, seconds, kbps}], "budget", "squeeze", "findings": [{level, kind, scene, t, message}]}.
    `starts` are the build's scene boundaries (None: no per-scene numbers). With a //@deliver size budget a file over it
    gets one line per scene that spends more than the budget leaves for the picture, and one for the file: an error when
    the file is the deliverable itself or more than MASTER_SQUEEZE times the budget, else a warning (a master may be
    bigger than its delivery encode — within reason).
    """
    seconds = starts[-1] if starts else pk[-1][0] + 1.0 / fps
    video = sum(s for _, s, _ in pk) * 8 / 1000.0 / seconds
    total = size_bytes * 8 / 1000.0 / seconds
    scenes = [{"scene": i + 1, "t": round(a, 3), "seconds": round(b - a, 3), "kbps": round(segment_kbps(pk, round(a * fps), round(b * fps), fps), 1)}
              for i, (a, b) in enumerate(zip(starts, starts[1:]))] if starts else []
    b = budget_of(meta)
    size_mb = size_bytes / 1e6
    q = squeeze(size_mb, b["budgetMB"])
    allowed = max(0.0, b["budgetMB"] * 8000.0 / seconds - max(0.0, total - video))  # what the budget leaves for the picture, at this file's audio
    findings = []
    if q > 1 and b["declared"]:
        hard = deliverable or q > MASTER_SQUEEZE
        for s in sorted((s for s in scenes if s["kbps"] > allowed), key=lambda s: -s["kbps"] * s["seconds"]):
            findings.append({"level": "warning", "kind": "bitrate", "scene": s["scene"], "t": s["t"],
                             "message": f"{s['kbps']:,.0f} kbit/s — {s['kbps'] / max(allowed, 1.0):.1f}× the {allowed:,.0f} kbit/s that {budget_name(b)} leaves for the picture"})
        if deliverable:
            why = f"the deliverable is {size_mb:.1f} MB — over {budget_name(b)}: encode it again with a lower video bitrate ({allowed:,.0f} kbit/s fits)"
        elif hard:
            why = (f"the file is {size_mb:.1f} MB — {q:.1f}× {budget_name(b)}. No delivery encode drops {1 - 1 / q:.0%} of the bits and keeps the picture: "
                   f"reduce what moves first (`reely check` names the layer that pays; //@texture static)")
        else:
            why = f"the file is {size_mb:.1f} MB — {q:.1f}× {budget_name(b)}; the delivery encode has to drop {1 - 1 / q:.0%} of the bits"
        findings.append({"level": "error" if hard else "warning", "kind": "size", "scene": None, "t": None, "message": why})
    if b["capKbps"] and video > b["capKbps"]:
        findings.append({"level": "warning", "kind": "bitrate", "scene": None, "t": None,
                         "message": f"the picture averages {video:,.0f} kbit/s — //@deliver {b['target']} caps it at {b['capKbps']:,.0f}, so the platform's own encode will take {1 - b['capKbps'] / video:.0%} of the bits away"})
    return {"sizeMB": round(size_mb, 3), "seconds": round(seconds, 3), "videoKbps": round(video, 1), "totalKbps": round(total, 1), "scenes": scenes,
            "budget": dict(b, videoKbps=round(allowed, 1)), "squeeze": round(q, 3), "deliverable": bool(deliverable), "findings": findings}


def measure_file(mp4, starts=None, size_bytes=None, meta=None, fps=FPS):
    """The real cost of a recorded file (see file_report), or None when its packets cannot be read."""
    pk = packets(mp4)
    if not pk:
        return None
    return file_report(pk, size_bytes if size_bytes else Path(mp4).stat().st_size, starts, meta, is_deliverable(mp4, budget_of(meta)), fps or FPS)


def file_line(rep):
    """One line for `reely qa`: (mark, text) — the size, the bitrates, and how they sit against the budget."""
    b = rep["budget"]
    head = f"{rep['sizeMB']:.1f} MB · {rep['totalKbps']:,.0f} kbit/s (picture {rep['videoKbps']:,.0f})"
    if rep["scenes"]:
        top = max(rep["scenes"], key=lambda s: s["kbps"])
        head += f" · per scene {min(s['kbps'] for s in rep['scenes']):,.0f}–{top['kbps']:,.0f} kbit/s (scene {top['scene']} the most)"
    if b.get("capKbps"):  # a platform: no size limit, the picture's cap is the bound
        ok = rep["videoKbps"] <= b["capKbps"]
        return ("✓" if ok else "·"), f"{head} — {'under' if ok else 'over'} the {b['capKbps']:,.0f} kbit/s picture cap of //@deliver {b['target']} (no size limit)"
    if rep["squeeze"] <= 1:
        return "✓", f"{head} — fits {budget_name(b)}"
    if b["declared"]:
        return ("✗" if any(f["level"] == "error" for f in rep["findings"]) else "!"), f"{head} — {rep['squeeze']:.1f}× {budget_name(b)}"
    return "·", f"{head} — {rep['squeeze']:.1f}× {budget_name(b)} (no //@deliver budget is set, so this is a note)"


# ── calibration and the style table (developer commands) ───────────────────
def collect(mp4, html):
    """Every frame of a built video measured, beside the packets of its recording: the raw material of a fit."""
    import record
    from playwright.sync_api import sync_playwright
    _, starts = record.read_format(html)
    n = round(starts[-1] * FPS)
    with sync_playwright() as pw:
        browser = record.launch(pw, None)
        page, _ = record.open_player(browser, html)
        rows = []
        for a in range(0, n, 48):  # one run of consecutive frames at a time; runs overlap by a frame so that every frame has a predecessor
            run = [k / FPS for k in range(max(0, a - 1), min(n, a + 48))]
            got = measure(page, [run], every=True)
            rows += got[1:] if a else got
        browser.close()
    return {"mp4": str(mp4), "html": str(html), "starts": starts, "frames": rows, "packets": packets(mp4)}


def nelder_mead(f, x0, steps=3000, scale=0.5):
    """A plain downhill simplex (numpy only): the minimum of f near x0."""
    import numpy as np
    n = len(x0)
    sim = [np.array(x0, float)] + [np.array(x0, float) + scale * np.eye(n)[i] for i in range(n)]
    val = [f(x) for x in sim]
    for _ in range(steps):
        order = np.argsort(val)
        sim, val = [sim[i] for i in order], [val[i] for i in order]
        c = np.mean(sim[:-1], axis=0)
        xr = c + (c - sim[-1])
        fr = f(xr)
        if fr < val[0]:
            xe = c + 2 * (c - sim[-1])
            fe = f(xe)
            sim[-1], val[-1] = (xe, fe) if fe < fr else (xr, fr)
        elif fr < val[-2]:
            sim[-1], val[-1] = xr, fr
        else:
            xc = c + 0.5 * (sim[-1] - c)
            fc = f(xc)
            if fc < val[-1]:
                sim[-1], val[-1] = xc, fc
            else:
                sim = [sim[0]] + [sim[0] + 0.5 * (s - sim[0]) for s in sim[1:]]
                val = [val[0]] + [f(s) for s in sim[1:]]
    k = int(np.argmin(val))
    return sim[k], val[k]


def fit(clips, window=6, say=print):
    """
    Fit MODEL's constants to calibration data (`collect` per clip) → the new constants. Key frames are the packets flagged
    as such; the other frames are fitted in windows of `window` (x264 moves bits between neighbouring P and B frames).
    Both fits minimise the squared log error, with a floor so that frames that cost nothing do not steer it. Prints the
    model against every scene of every clip.
    """
    import numpy as np
    data = []
    for clip in clips:
        size = {round(t * FPS): (s, k) for t, s, k in clip["packets"]}
        n = len(clip["frames"])
        bounds = [round(t * FPS) for t in clip["starts"]]
        sched, first = np.zeros(n, bool), np.zeros(n, bool)
        for a, b in zip(bounds, bounds[1:]):
            first[a] = True
            sched[a:b:round(GOP_SECONDS * FPS)] = True
        data.append({"name": clip.get("name") or Path(clip["mp4"]).stem, "bounds": bounds, "sched": sched, "first": first,
                     "bits": np.array([size.get(k, (0, 0))[0] * 8 for k in range(n)], float), "key": np.array([bool(size.get(k, (0, 0))[1]) for k in range(n)]),
                     "jpeg": np.array([f["jpeg"] for f in clip["frames"]], float), "diff": np.array([f.get("diff", 0) for f in clip["frames"]], float),
                     "mad": np.array([f.get("mad", 0) for f in clip["frames"]], float)})
    kj, kb, kf = (np.concatenate([c[k][c["key"]] for c in data]) for k in ("jpeg", "bits", "first"))
    key = lambda x, j, f: (np.exp(x[0]) * j ** np.exp(x[1]) + np.exp(x[2])) * np.where(f, 1.0, np.exp(x[3]))  # noqa: E731
    xk, _ = nelder_mead(lambda x: float(np.mean(np.log((key(x, kj, kf) + 40000.0) / (kb + 40000.0)) ** 2)), [np.log(8.0), 0.0, np.log(20000.0), 0.2])
    wins = [(c, ks[j:j + window]) for c in data for a, b in zip(c["bounds"], c["bounds"][1:])
            for ks in [[k for k in range(max(a, 1), b) if not c["key"][k]]] for j in range(0, len(ks) - window + 1, window)]
    wb, wd, wj = np.array([c["bits"][w].sum() for c, w in wins]), np.array([c["diff"][w] for c, w in wins]), np.array([c["jpeg"][w] for c, w in wins])
    frame = lambda x, d, j: np.exp(x[0]) * d ** np.exp(x[1]) * ((j + SURFACE_FLOOR) / SURFACE_UNIT) ** x[3] + np.exp(x[2])  # noqa: E731
    xf, _ = nelder_mead(lambda x: float(np.mean(np.log((frame(x, wd, wj).sum(1) + 3000.0) / (wb + 3000.0)) ** 2)), [np.log(8.0), 0.0, np.log(1000.0), 0.3])
    model = dict(MODEL, SCALE=1.0, FRAME_A=float(np.exp(xf[0])), FRAME_P=float(np.exp(xf[1])), FRAME_J=float(xf[3]), FRAME_SKIP=float(np.exp(xf[2])),
                 KEY_A=float(np.exp(xk[0])), KEY_P=float(np.exp(xk[1])), KEY_FLAT=float(np.exp(xk[2])), KEY_MID=float(np.exp(xk[3])))
    # The two fits weigh every window alike, and a file's size is in its few expensive ones: per scene the sum comes out
    # low. SCALE takes that out — the model is centred on the median scene of the clips.
    predict = lambda c: np.where(c["sched"], key(xk, c["jpeg"], c["first"]), frame(xf, c["diff"], c["jpeg"]))  # noqa: E731
    model["SCALE"] = float(1.0 / np.median([predict(c)[a:b].sum() / c["bits"][a:b].sum() for c in data for a, b in zip(c["bounds"], c["bounds"][1:])]))
    ratios = []
    for c in data:
        pred = model["SCALE"] * predict(c)
        for i, (a, b) in enumerate(zip(c["bounds"], c["bounds"][1:])):
            p, act, d = pred[a:b].sum(), c["bits"][a:b].sum(), (b - a) / FPS
            ratios.append(p / act)
            say(f"  {c['name']:<14} scene {i + 1}: MAD {c['mad'][a + 1:b].mean():6.2f}   recorded {act / 1000 / d:8,.0f} kbit/s   model {p / 1000 / d:8,.0f}   ({p / act:4.2f}×)")
        say(f"  {c['name']:<14} file: recorded {c['bits'].sum() / 8e6:6.2f} MB   model {pred.sum() / 8e6:6.2f} MB   ({pred.sum() / c['bits'].sum():4.2f}×)")
    r = np.abs(np.log2(np.array(ratios)))
    say(f"model / recorded per scene: within ± 30 % for {np.mean(r < np.log2(1.3)):.0%}, within ± 50 % for {np.mean(r < np.log2(1.5)):.0%}, within 2× for {np.mean(r < 1):.0%} of {len(ratios)} scenes")
    say("MODEL = " + json.dumps({k: (float(f"{v:.5g}") if isinstance(v, float) else v) for k, v in model.items()}, ensure_ascii=False))
    return model


def style_table(scene, at=None, styles=None):
    """One moment of a video in every 2D style: what moves, how much of it is the texture pass, what it would cost."""
    import tempfile
    import build as builder
    import record
    from playwright.sync_api import sync_playwright

    def flat2d(s):
        probe = builder.regex_probe((ROOT / "styles" / f"{s}.js").read_text(encoding="utf-8"))
        return not probe.get("gpu") and "three" not in probe["requires"]
    names = styles or [s for s in builder.style_names() if flat2d(s)]
    # Each style twice on the same 25 frames (a second: 24 adjacent pairs): with its texture pass forced live, and forced
    # static. `peak` is the largest single pair — a shape that re-rolls a few times a second (a boil) shows there, not in the mean.
    # And a third time with no texture pass at all: what the texture costs even while it holds still (held share).
    print(f"{'':<14}{'':<9}{'texture live':>24}{'texture static':>26}{'no texture':>12}")
    print(f"{'style':<14}{'default':<9}{'MAD':>8}{'peak':>7}{'kbit/s':>9}{'MAD':>10}{'peak':>7}{'kbit/s':>9}{'kbit/s':>12}{'boil share':>12}{'held share':>12}")
    with tempfile.TemporaryDirectory(prefix="reely-cost-") as tmp, sync_playwright() as pw:
        browser = record.launch(pw, None)
        for s in names:
            html = builder.build(scene, s, name=s, out_dir=tmp, quiet=True)
            page, _ = record.open_player(browser, html)
            _, starts = record.read_format(html)
            t0 = at if at is not None else starts[0] + 0.7 * (starts[1] - starts[0])
            f = round(t0 * FPS)
            runs = [[f / FPS], [(f + k) / FPS for k in range(FPS + 1)]]
            tex = page.evaluate(TEXTURE_JS)
            got = []
            for mode in ("live", "static", "off"):
                rows = measure(page, runs, mode)
                got.append((scene_estimate(rows, 8.0, [(0.0, 8.0)]), max((r["mad"] for r in rows if "mad" in r), default=0.0)))
            (live, live_peak), (still, still_peak), (bare, _) = got
            fix = records_factor(still["mad"], s)  # the records' correction, one factor for the three
            lk, sk, bk = live["kbps"] / fix, still["kbps"] / fix, bare["kbps"] / fix
            print(f"{s:<14}{tex['mode']:<9}{live['mad']:8.3f}{live_peak:7.2f}{lk:9,.0f}{still['mad']:10.3f}{still_peak:7.2f}{sk:9,.0f}{bk:12,.0f}"
                  f"{max(0.0, 1 - sk / lk) if lk > 0 else 0.0:12.0%}{max(0.0, 1 - bk / sk) if sk > 0 else 0.0:12.0%}", flush=True)
            page.close()
        browser.close()
    return 0


def main(argv=None):
    import argparse
    ap = argparse.ArgumentParser(prog="python3 tools/_cost.py", description="encoding-cost model: calibration, the fit, and the per-style table")
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("calibrate", help="measure every frame of recorded clips against their packets → JSON for `fit`")
    c.add_argument("clips", nargs="+", help="clip.mp4=out/clip/index.html (the build the clip was recorded from)")
    c.add_argument("--out", required=True, help="where the per-frame data goes (JSON)")
    f = sub.add_parser("fit", help="fit the model's constants to calibration data and print them against every scene")
    f.add_argument("data", nargs="+", help="JSON files written by `calibrate`")
    r = sub.add_parser("records", help="fit RECORDS_FIT (the correction against whole records) to calibration rows and print it")
    r.add_argument("data", help="a reely-cost-calibration/1 JSON (tests/unit/cost_calibration.json)")
    t = sub.add_parser("table", help="every 2D style on one moment of a video: motion, texture share, estimated bitrate")
    t.add_argument("scene", help="a *.scene.js file")
    t.add_argument("--at", type=float, help="the moment, in seconds (default: 70 %% into the first scene)")
    t.add_argument("--styles", help="comma-separated styles (default: every 2D style)")
    a = ap.parse_args(argv)
    if a.cmd == "calibrate":
        data = []
        for item in a.clips:
            mp4, _, html = item.partition("=")
            data.append(collect(mp4, html))
            print(f"  {Path(mp4).name}: {len(data[-1]['frames'])} frames, {len(data[-1]['packets'])} packets", flush=True)
        Path(a.out).write_text(json.dumps(data), encoding="utf-8")
        print(f"wrote {a.out}")
        return 0
    if a.cmd == "records":
        rows = json.loads(Path(a.data).read_text(encoding="utf-8"))["rows"]
        print(json.dumps(fit_records(rows)))
        return 0
    if a.cmd == "fit":
        fit([clip for p in a.data for clip in json.loads(Path(p).read_text(encoding="utf-8"))])
        return 0
    return style_table(a.scene, a.at, a.styles.split(",") if a.styles else None)


if __name__ == "__main__":
    sys.exit(main())
