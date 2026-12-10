#!/usr/bin/env python3
"""
texture_cost_test.py — the encoding-cost model and the budget maths of tools/_cost.py, without a browser: frame and key
frame cost, a scene's bitrate, the projection, //@deliver budgets, where a video is sampled, the "texture boils" and
budget findings of `reely check`, and what `reely qa` makes of a recorded file's packets.
"""
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))
from tools import _cost as C  # noqa: E402

failures = []


def check(ok, message):
    if not ok:
        failures.append(message)
        print("✗ " + message)


def near(got, want, tol, what):
    check(abs(got - want) <= tol, f"{what}: {got} — expected {want} ± {tol}")


M = C.MODEL

# ── the model: bits per frame ──
SKIP = M["SCALE"] * M["FRAME_SKIP"]
near(C.frame_bits(0, 0), SKIP, 1e-9, "a frame that equals the one before it costs SCALE · FRAME_SKIP bits")
near(C.frame_bits(0, 900_000), SKIP, 1e-9, "…however detailed the picture is")
check(C.frame_bits(20_000, 100_000) < C.frame_bits(200_000, 100_000) < C.frame_bits(2_000_000, 100_000), "frame_bits should grow with the difference picture")
check(C.frame_bits(50_000, 20_000) < C.frame_bits(50_000, 800_000), "the same change should cost more on a detailed picture than on a flat one")
near(C.key_bits(0), M["SCALE"] * M["KEY_FLAT"], 1e-6, "an empty key frame costs SCALE · KEY_FLAT bits")
check(C.key_bits(100_000) < C.key_bits(1_000_000), "key_bits should grow with the picture's JPEG size")
near(C.key_bits(500_000, first=False) / C.key_bits(500_000, first=True), M["KEY_MID"], 1e-9, "a key frame inside a scene costs KEY_MID times one at its start")
# what the calibration clips recorded (tools/_cost.py MODEL): a re-seated grain costs about as much as a key frame, a held frame nothing
boil = C.frame_bits(*C.ANCHORS["weave"]["frame"])
near(boil / C.ANCHORS["weave"]["bits"], 1.0, 0.5, "a frame of retro's weave over a held card (model / recorded bits)")
check(boil > 0.3 * C.key_bits(C.ANCHORS["weave"]["frame"][1]), f"a re-seated grain should cost a good part of a key frame ({boil:.0f} bits against {C.key_bits(C.ANCHORS['weave']['frame'][1]):.0f})")
near(C.key_bits(C.ANCHORS["paper"]["jpeg"], first=False) / C.ANCHORS["paper"]["bits"], 1.0, 0.5, "a key frame of retro's paper inside a scene (model / recorded bits)")
near(C.key_bits(C.ANCHORS["flat"]["jpeg"], first=False) / C.ANCHORS["flat"]["bits"], 1.0, 0.5, "a key frame of the flat style inside a scene (model / recorded bits)")

# ── key frames per scene, and a scene's bitrate ──
for seconds, n in ((0.5, 1), (4.0, 1), (4.01, 2), (8.0, 2), (12.5, 4)):
    check(C.key_frames(seconds) == n, f"key_frames({seconds}) → {C.key_frames(seconds)}, expected {n} (one per started 4 s)")
held = C.scene_kbps([(0, 300_000)] * 10, 300_000, 300_000, 6.0)
near(held, (SKIP * (144 - 2) + C.key_bits(300_000) + C.key_bits(300_000, first=False)) / 6.0 / 1000, 1e-6, "a held scene of 6 s: 142 skipped frames + two key frames")
near(C.scene_kbps([(0, 0), (900_000, 300_000)], 0, 0, 4.0, weights=[3.0, 1.0]), ((0.75 * SKIP + 0.25 * C.frame_bits(900_000, 300_000)) * 95 + C.key_bits(0)) / 4.0 / 1000, 1e-6,
     "scene_kbps: a pair counts for the stretch of the scene it stands for")
weave = C.scene_kbps([C.ANCHORS["weave"]["frame"], (0, C.ANCHORS["weave"]["frame"][1])] * 5, 300_000, 300_000, 6.0)  # on twos: every second frame is a repeat
check(weave > 5 * held, f"the weave over a held scene should cost many times the held scene ({weave:.0f} against {held:.0f} kbit/s)")
near(C.scene_kbps([], 0, 0, 0), 0.0, 0, "a scene of no length")
check(C.scene_kbps([], 100_000, 100_000, 0.04) > 0, "a one-frame scene is its key frame")

# ── the projection ──
p = C.project([1000.0, 3000.0], [10.0, 30.0])
near(p["videoKbps"], 2500.0, 0.05, "project: scene bitrates weighted by scene length")
near(p["sizeMB"], (2500.0 + 192.0) * 40.0 / 8000.0, 0.01, "project: (video + 192 kbit/s audio) × seconds / 8000 = MB")
near(C.project([], [])["sizeMB"], 0.0, 0, "project: no scenes")

# ── budgets ──
check(C.budget_of({"deliver": "whatsapp"}) == {"target": "whatsapp", "budgetMB": 16.0, "declared": True, "capKbps": None}, f"//@deliver whatsapp → {C.budget_of({'deliver': 'whatsapp'})}")
check(C.budget_of({"deliver": "25MB"}) == {"target": "25MB", "budgetMB": 25.0, "declared": True, "capKbps": None}, f"//@deliver 25MB → {C.budget_of({'deliver': '25MB'})}")
check(C.budget_of({"deliver": "tiktok"}) == {"target": "tiktok", "budgetMB": 16.0, "declared": False, "capKbps": 12000.0}, f"//@deliver tiktok → {C.budget_of({'deliver': 'tiktok'})}")
for meta in (None, {}, {"deliver": "carrier pigeon"}):
    check(C.budget_of(meta) == {"target": None, "budgetMB": 16.0, "declared": False, "capKbps": None}, f"no (or no valid) //@deliver → the 16 MB reference, not declared: {C.budget_of(meta)}")
near(C.budget_kbps(16.0, 75.0), 16 * 8000 / 75 - 192, 1e-9, "16 MB over 75 s leaves this much for the picture")
near(C.budget_kbps(1.0, 600.0), 0.0, 0, "a budget smaller than the audio leaves nothing (never negative)")
near(C.squeeze(40.0, 16.0), 2.5, 1e-12, "squeeze: 40 MB against 16 MB")
check(C.budget_name(C.budget_of({"deliver": "whatsapp"})) == "//@deliver whatsapp (16 MB)" and C.budget_name(C.budget_of({"deliver": "25MB"})) == "//@deliver 25MB"
      and "16 MB" in C.budget_name(C.budget_of(None)), "budget_name: how each budget is called in a line")
check("WhatsApp" not in C.budget_name(C.budget_of({"deliver": "shorts"})) and "no size limit" in C.budget_name(C.budget_of({"deliver": "shorts"})),
      f"budget_name: a platform target is not called a WhatsApp budget: {C.budget_name(C.budget_of({'deliver': 'shorts'}))}")

# ── bands and long stretches of heavy motion ──
check([C.band(m) for m in (0.0, 1.99, 2.0, 6.0, 6.01)] == ["cheap", "cheap", "fine", "fine", "high"], "band: under 2 cheap, 2–6 fine, above 6 high")
fifths = lambda d: [(k * d / 5, (k + 1) * d / 5) for k in range(5)]  # noqa: E731
check(C.high_spans([7, 7, 1, 1, 1], fifths(5.0)) == [(0.0, 2.0, 7.0)], f"two hot runs of five over 5 s are 2 s on end: {C.high_spans([7, 7, 1, 1, 1], fifths(5.0))}")
check(C.high_spans([7, 1, 7, 1, 7], fifths(4.0)) == [], f"single hot runs of 0.8 s are not 'a second on end': {C.high_spans([7, 1, 7, 1, 7], fifths(4.0))}")
check(C.high_spans([1, 9, 8, 7, 9], fifths(4.0)) == [(0.8, 4.0, 8.25)], f"a hot stretch that runs to the end of the scene: {C.high_spans([1, 9, 8, 7, 9], fifths(4.0))}")
check(C.high_spans([9, 9, 9, 1], [(0, 0.3), (0.3, 0.6), (0.6, 0.9), (0.9, 4.0)]) == [], "a hot transition of 0.9 s is not a second on end")
check(C.high_spans([8, 8, 8, 10, 1], [(0, 0.3), (0.3, 0.6), (0.6, 0.9), (0.9, 2.9), (2.9, 5.0)]) == [(0.0, 2.9, round((8 * 0.9 + 10 * 2.0) / 2.9, 3))], "the mean of a hot stretch weighs each run by what it stands for")
check(C.high_spans([], []) == [] and C.high_spans([6.0] * 5, fifths(10.0)) == [], "nothing sampled, or exactly 6: no finding")

# ── where a video is sampled ──
runs = C.sample_groups([0.0, 4.55, 9.1])
check(len(runs) == 2 and all(len(scene) == 7 and all(len(r["times"]) == 3 for r in scene) for scene in runs), f"7 runs of 3 frames per scene: {runs}")
for i, scene in enumerate(runs):
    flat = [t for r in scene for t in r["times"]]
    check(flat == sorted(set(flat)), f"scene {i + 1}: the sampled frames should be distinct and in order: {flat}")
    check(all(t == round(t * 24) / 24 for t in flat), f"scene {i + 1}: every sample should be exactly a frame time k / 24, as record.py seeks to it: {flat}")
    check(all(len({math.floor(t * 12) for t in r["times"]}) == 2 for r in scene),
          f"scene {i + 1}: a run of three frames should see a style on twos (floor(t · 12)) step exactly once: {[[math.floor(t * 12) for t in r['times']] for r in scene]}")
    check(flat[0] >= [0.0, 4.55][i] - 1e-6 and flat[-1] < [4.55, 9.1][i], f"scene {i + 1}: every sample should be inside the scene: {flat[0]} … {flat[-1]}")
    check(all(abs(r["times"][1] - r["times"][0] - 1 / 24) < 1e-5 and abs(r["times"][2] - r["times"][1] - 1 / 24) < 1e-5 for r in scene), f"scene {i + 1}: the frames of a run should be adjacent")
    check(sum(1 for r in scene if r["to"] <= 1.0 + 1e-6) == 3, f"scene {i + 1}: three runs should stand for the scene's first second: {[(r['from'], r['to']) for r in scene]}")
    check(scene[0]["from"] == 0 and all(abs(a["to"] - b["from"]) < 1e-5 for a, b in zip(scene, scene[1:])) and abs(scene[-1]["to"] - 109 / 24) < 0.05,
          f"scene {i + 1}: the stretches the runs stand for should tile the scene: {[(r['from'], r['to']) for r in scene]}")
    check(all(r["from"] - 1e-6 <= r["times"][1] - [0.0, 4.55][i] <= r["to"] + 1 / 24 for r in scene), f"scene {i + 1}: every run should sit inside the stretch it stands for")
check([len(sc) for sc in C.sample_groups([0.0, 6.0], groups=2)] == [2] and [len(sc) for sc in C.sample_groups([0.0, 6.0], groups=1)] == [1], "--cost 2 and --cost 1: that many runs")
short = C.sample_groups([0.0, 0.25, 0.29])  # six frames, then one
check(len(short[0]) == 2 and all(len(r["times"]) == 3 for r in short[0]), f"a six-frame scene gets two runs: {short[0]}")
check([r["times"] for r in short[1]] == [[0.25]], f"a one-frame scene gets its one frame (no pair to measure): {short[1]}")
seg = C.sample_groups([0.0, 13.56, 13.56 + 3 / 24])  # record.py cuts the segments at round(start · fps): 13.56 s is frame 325, not 326
check([r["times"] for r in seg[1]] == [[325 / 24, 326 / 24, 327 / 24]] and max(t for r in seg[0] for t in r["times"]) <= 324 / 24,
      f"the scenes' frames should be record.py's segments: {seg[0][-1]['times']} | {seg[1]}")
packed = C.sample_groups([0.0, 13.56, 20.0], groups=40)
check(all(len({math.floor(t * 12) for t in r["times"]}) == 2 for sc in packed for r in sc), "runs packed back to back still see a style on twos step once each")
rows = [{"run": 0, "jpeg": 100_000}, {"run": 1, "jpeg": 200_000}, {"run": 1, "mad": 8.0, "diff": 50_000}, {"run": 1, "mad": 4.0, "diff": 30_000},
        {"run": 2, "jpeg": 400_000}, {"run": 2, "mad": 1.0, "diff": 0}, {"run": 2, "mad": 0.0, "diff": 0}]
est = C.scene_estimate(rows, 4.0, [(0.0, 1.0), (1.0, 4.0)])
near(est["mad"], (6.0 * 1.0 + 0.5 * 3.0) / 4.0, 1e-9, "scene_estimate: the scene's MAD weighs each run by the stretch it stands for")
check(est["runMads"] == [6.0, 0.5] and est["pairs"] == 4, f"scene_estimate: per-run MAD and the number of pairs: {est['runMads']}, {est['pairs']}")
near(est["kbps"], C.scene_kbps([(50_000, 200_000), (30_000, 200_000), (0, 400_000), (0, 400_000)], 100_000, 300_000, 4.0, [0.5, 0.5, 1.5, 1.5]), 1e-9,
     "scene_estimate: each pair on the surface of its run's first frame, the first frame as the key frame, the runs' mean for later key frames")


# ── the report of `reely check`: findings ──
def scene(n, kbps, still=None, mode="static", seconds=6.0, mad=1.0, high=None, own=False):
    still = kbps if still is None else still
    return {"scene": n, "seconds": seconds, "pairs": 10, "mad": mad, "band": C.band(mad), "kbps": kbps, "high": high or [],
            "texture": {"mode": mode, "own": own, "stillKbps": still, "kbps": kbps - still, "share": round(1 - still / kbps, 3), "stillMad": mad * still / kbps,
                        "motionShare": round(1 - still / kbps, 3) * 0.8}}


rep = C.summarise([scene(1, 40000.0, 2000.0, "live", 2.0), scene(2, 1500.0, seconds=2.0), scene(3, 9000.0, 3000.0, "accent", 2.0, own=True), scene(4, 9000.0, 3000.0, "live", 2.0, own=True)],
                  {"deliver": "whatsapp"}, {"mode": "live", "from": "meta"})
tex = [f for f in rep["findings"] if f["kind"] == "texture"]
check([(f["scene"], f["level"]) for f in tex] == [(1, "warning"), (3, "note"), (4, "note")],
      f"the video's own weave is a warning, what a scene asks for itself is a note, a still scene is nothing: {[(f['scene'], f['level']) for f in tex]}")
check("texture boils: 20× the bitrate for no directed motion" in tex[0]["message"] and "accounts for 76% of the motion in scene 1 and 95% of its bits" in tex[0]["message"]
      and tex[0]["message"].endswith("use //@texture static"), f"the boil line names the factor, the share and the fix: {tex[0]['message']}")
check("the moving texture this scene asks for is 67% of its bits (9,000 kbit/s, 3,000 with the texture held still: 3×)" in tex[1]["message"]
      and tex[1]["message"].endswith("shorten the accent window or lower `accent`"), f"an accent window is priced, not scolded: {tex[1]['message']}")
check(tex[2]["message"].endswith("`texture: 'static'` on the scene holds it still"), f"a scene's own 'live' is told how to take it back: {tex[2]['message']}")
check(not any(f["kind"] == "budget" for f in rep["findings"]) and rep["squeeze"] < 1, f"8 s of it still fits 16 MB: {rep['sizeMB']} MB")
lines = C.report_lines(rep)
check(any(ln.startswith("  ! cost: scene 1 · texture boils") for ln in lines) and any(ln.startswith("  · cost: scene 3 · the moving texture") for ln in lines),
      "report_lines: a warning is `  ! cost: scene N · …`, a note `  · cost: scene N · …`")
check(any("live · 95% of the bits" in ln for ln in lines) and any("fits //@deliver whatsapp (16 MB)" in ln for ln in lines), "report_lines: the table names the texture's share, the projection names the budget")
check(not C.summarise([scene(1, 600.0, 250.0, "live")], None, {})["findings"], "a texture that is most of very little is not worth a warning (under 400 kbit/s)")
driven = C.summarise([scene(1, 9000.0, 3000.0, "static", 2.0)], None, {"mode": "static", "from": "style"})["findings"]  # still by the video's mode, moving all the same: a driver
check([f["level"] for f in driven] == ["note"] and "the moving texture a driver gives this scene is 67% of its bits" in driven[0]["message"] and "Reel.texture.drive" in driven[0]["message"],
      f"a driven accent is directed too — a note that names the driver: {driven}")

long = [scene(k + 1, 6000.0, seconds=7.5) for k in range(10)]  # 75 s at 6 Mbit/s: 58 MB
declared, plain = C.summarise(long, {"deliver": "whatsapp"}), C.summarise(long, None)
check([f["level"] for f in declared["findings"] if f["kind"] == "budget"] == ["warning"], "over a declared budget: a warning")
check([f["level"] for f in plain["findings"] if f["kind"] == "budget"] == ["note"], "over the 16 MB reference without //@deliver: a note")
msg = declared["findings"][-1]["message"]
check("projected 58.0 MB" in msg and "3.6× //@deliver whatsapp (16 MB)" in msg and "drop 72% of the bits" in msg and "scene 1 (5.6 MB)" in msg, f"the budget line: {msg}")
uneven = C.summarise([scene(1, 9000.0, seconds=4.0), scene(2, 8000.0, seconds=9.0), scene(3, 900.0, seconds=60.0)], {"deliver": "12MB"})["findings"][-1]["message"]  # 12 MB over 73 s leaves 1,123 kbit/s for the picture
check("the most expensive: scene 2 (9.0 MB), scene 1 (4.5 MB)" in uneven and "scene 3" not in uneven, f"the scenes that blow the budget, by what they add to the file: {uneven}")
check("the 16 MB a WhatsApp video may have" in plain["findings"][-1]["message"], f"the note names the reference for what it is: {plain['findings'][-1]['message']}")
check(any(ln.startswith("  · cost: projected") for ln in C.report_lines(plain)), "report_lines: a note is `  · cost: …`")
near(declared["budget"]["videoKbps"], 16 * 8000 / 75 - 192, 0.06, "the report carries what the budget leaves for the picture")
weave = C.summarise([scene(k + 1, 45000.0, 5000.0, "live", seconds=7.5) for k in range(10)], {"deliver": "whatsapp"}, {"mode": "live"})
check("With the texture held still: 48.7 MB" in weave["findings"][-1]["message"], f"when the texture is what blows the budget the line says what is left without it: {weave['findings'][-1]['message']}")
tiktok = C.summarise([scene(1, 45000.0, seconds=30.0)], {"deliver": "tiktok"})
check(any("//@deliver tiktok caps it at 12,000" in f["message"] and f["level"] == "warning" for f in tiktok["findings"]), f"a platform target warns above its cap: {[f['message'] for f in tiktok['findings']]}")
hot = C.summarise([scene(1, 9000.0, mad=8.0, high=[{"from": 0.0, "to": 2.4, "mad": 8.2}])], None)
check(any(f["kind"] == "motion" and "changes by 8.2 levels a frame for about 2.4 s" in f["message"] for f in hot["findings"]), f"a long stretch above 6: {[f['message'] for f in hot['findings']]}")
quiet = C.summarise([scene(1, 900.0), scene(2, 1100.0)], {"deliver": "whatsapp"})
check(quiet["findings"] == [] and C.report_lines(quiet)[-1].startswith("  ✓ cost: no texture boils"), "nothing to say: one ✓ line")

# ── the recorded file: `reely qa` ──
pk = [(k / 24, 30_000 if k < 72 else 3_000, k % 96 == 0) for k in range(144)]  # 3 s at 5.76 Mbit/s, then 3 s at 576 kbit/s
size = sum(s for _, s, _ in pk) + 150_000  # + audio and container
rep = C.file_report(pk, size, [0.0, 3.0, 6.0], None)
near(rep["scenes"][0]["kbps"], 30_000 * 8 * 24 / 1000, 0.1, "scene 1's bitrate from its packets")
near(rep["scenes"][1]["kbps"], 3_000 * 8 * 24 / 1000, 0.1, "scene 2's bitrate from its packets")
near(rep["videoKbps"], (5760 + 576) / 2, 0.1, "the picture's average bitrate")
# a scene that starts at 4.55 s is recorded from frame 109 (4.5417 s): its key frame is shown before the scene's clock time and is still its own
cut = [(k / 24, 400_000 if k in (0, 109) else 1_000, k in (0, 109)) for k in range(218)]
per = [s["kbps"] for s in C.file_report(cut, sum(s for _, s, _ in cut), [0.0, 4.55, 9.1], None)["scenes"]]
near(per[0], (400_000 + 108 * 1_000) * 8 / 1000 / (109 / 24), 0.1, "scene 1 pays for its own key frame only")
near(per[1], (400_000 + 108 * 1_000) * 8 / 1000 / (109 / 24), 0.1, "scene 2's key frame (frame 109, shown 8 ms before 4.55 s) is charged to scene 2")
near(C.segment_kbps([(k / 30, 1000, False) for k in range(60)], 30, 60, 30), 240.0, 1e-9, "segment_kbps at another frame rate")
near(rep["totalKbps"], size * 8 / 1000 / 6, 0.1, "the file's average bitrate")
check(rep["findings"] == [] and C.file_line(rep)[0] == "✓", f"2.5 MB fits the reference: {C.file_line(rep)}")
big = [(t, s * 10, k) for t, s, k in pk]  # 23.9 MB
size10 = sum(s for _, s, _ in big) + 150_000
note = C.file_report(big, size10, [0.0, 3.0, 6.0], None)
check(note["findings"] == [] and C.file_line(note)[0] == "·" and "no //@deliver budget is set" in C.file_line(note)[1], f"over the reference without //@deliver: a note, no finding: {C.file_line(note)}")
plat = C.file_report(big, size10, [0.0, 3.0, 6.0], {"deliver": "shorts"})
check("WhatsApp" not in C.file_line(plat)[1] and "picture cap of //@deliver shorts" in C.file_line(plat)[1], f"a platform target: the size line names its picture cap, not a WhatsApp budget: {C.file_line(plat)}")
warn = C.file_report(big, size10, [0.0, 3.0, 6.0], {"deliver": "whatsapp"})
check([(f["kind"], f["level"], f["scene"]) for f in warn["findings"]] == [("bitrate", "warning", 1), ("size", "warning", None)], f"a master 1.5× its budget: the scene that blows it, then the file — warnings: {warn['findings']}")
check("57,600 kbit/s — 2.7× the" in warn["findings"][0]["message"] and "//@deliver whatsapp (16 MB) leaves for the picture" in warn["findings"][0]["message"], f"the scene line: {warn['findings'][0]['message']}")
check(C.file_line(warn)[0] == "!", "the size line of a master over its budget is a warning")
deliv = C.file_report(big, size10, [0.0, 3.0, 6.0], {"deliver": "whatsapp"}, deliverable=True)
check(deliv["findings"][-1]["level"] == "error" and "the deliverable is 23.9 MB — over //@deliver whatsapp (16 MB)" in deliv["findings"][-1]["message"] and C.file_line(deliv)[0] == "✗",
      f"the deliverable itself over the budget is an error: {deliv['findings'][-1]}")
huge = [(t, s * 40, k) for t, s, k in pk]
far = C.file_report(huge, sum(s for _, s, _ in huge), [0.0, 3.0, 6.0], {"deliver": "whatsapp"})
check(far["findings"][-1]["level"] == "error" and "No delivery encode drops" in far["findings"][-1]["message"] and "//@texture static" in far["findings"][-1]["message"],
      f"a master more than 4× its budget is an error that says what to do first: {far['findings'][-1]}")
own = C.file_report(big, size10, None, {"deliver": "40MB"})
check(own["scenes"] == [] and own["findings"] == [] and "fits //@deliver 40MB" in C.file_line(own)[1], f"without scene boundaries there are no per-scene numbers; 24 MB fits 40MB: {C.file_line(own)}")
check(C.is_deliverable("out/x/x.whatsapp.mp4", C.budget_of({"deliver": "whatsapp"})) and C.is_deliverable("out/x/x.25MB.mp4", C.budget_of({"deliver": "25mb"}))
      and not C.is_deliverable("out/x/x.mp4", C.budget_of({"deliver": "whatsapp"})) and not C.is_deliverable("out/x/x.whatsapp.mp4", C.budget_of(None)), "is_deliverable: <name>.<target>.mp4 of the build's own target")

print(f"{'FAILED' if failures else 'ok'}: the encoding-cost model, budgets, sampling and findings of tools/_cost.py ({len(failures)} failure(s))")
sys.exit(1 if failures else 0)
