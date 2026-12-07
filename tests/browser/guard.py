"""
Stage 11 of PROGRAM.md: record.py's frame guard, end to end, on a small 2D video whose second scene goes black for half a
second in its middle (a `draw` that paints the whole frame #000).

  fail      record.py measures every frame it captures and fails the run (exit 1) with one line naming the scene, the
            time and the frames; render.latest.json carries the same lines under `guard`
  cache     the broken scene's segment is kept out of the scene cache (its fingerprint is not saved), the whole ones are in
  again     a second record renders only the broken scene again and reuses the others
  off       --no-guard records the same video and exits 0, the measurements still in render.latest.json
  length    the recorded file is the build's length: frames, container, sound (record.duration_problems finds nothing)
"""
import json
import subprocess
import sys

SCENE = """//@title The frame guard
//@bg #0d1b2a
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=D tempo=96 arp=off sub=off
//@durations 3, 3, 3
(function () {
  'use strict';
  Reel.video({ captions: false, scenes: [
    { bg: 'day', title: 'One', block: { type: 'figure', object: 'sun', at: 0 } },
    { bg: 'day', title: '', block: { type: 'figure', object: 'moon', at: 0 },
      draw(ctx, S) { if (S.t >= 1.25 && S.t < 1.75) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S.W, S.H); ctx.restore(); } } },
    { bg: 'day', title: 'Three', block: { type: 'figure', object: 'star', at: 0 } },
  ] });
})();
"""


def run(h):
    html = h.build(h.scene(SCENE, "guarded"))
    work = html.parent / ".record"

    def rec(*extra):
        c = subprocess.run([sys.executable, str(h.root / "record.py"), str(html), "--workers", "1", "--no-script", *extra], capture_output=True, text=True,
                           encoding="utf-8", errors="replace", cwd=str(h.root), timeout=900)
        rep = json.loads((html.parent / "render.latest.json").read_text(encoding="utf-8")) if (html.parent / "render.latest.json").is_file() else {}
        return c.returncode, c.stdout + c.stderr, rep

    # 1 · the guard fails the run
    code, said, rep = rec()
    h.out("first.log").write_text(said, encoding="utf-8")
    lines = (rep.get("guard") or {}).get("frames") or []
    h.check(code == 1, f"a record with black frames exits 1 ({code}): {said[-400:]}")
    h.check("frame guard" in said and "scene 2" in said, f"it says which scene: {said[-600:]}")
    h.check(len(lines) == 1 and lines[0].startswith("scene 2 · t=4.25s · frames 102–113: the frame is black"), f"one line: scene 2, 4.25 s, frames 102–113 (12 frames, 0.5 s): {lines}")

    # 2 · the cache keeps the whole scenes only
    keys = json.loads((work / "manifest.json").read_text(encoding="utf-8")).get("keys") or {}
    h.check(sorted(keys) == ["0", "2"], f"the broken scene's segment is not kept for reuse (kept: {sorted(keys)})")

    # 3 · again: only scene 2 is rendered again
    code2, said2, rep2 = rec()
    h.check(code2 == 1 and "reused: 1, 3" in said2, f"a second record renders scene 2 again and reuses 1 and 3 ({code2}): {said2[:500]}")
    h.check([r["scene"] for r in rep2.get("scenes", []) if not r["cached"]] == [2], f"scene 2 alone was rendered: {rep2.get('scenes')}")

    # 4 · --no-guard
    code3, said3, rep3 = rec("--no-guard")
    h.check(code3 == 0, f"--no-guard records it ({code3}): {said3[-400:]}")
    h.check((rep3.get("guard") or {}).get("off") is True, f"render.latest.json says the guard was off: {rep3.get('guard')}")

    # 5 · the file is the build's length
    mp4 = html.parent / f"{html.parent.name}.mp4"
    info = h.record.probe(mp4)
    v = next(s for s in info["streams"] if s["codec_type"] == "video")
    a = next((s for s in info["streams"] if s["codec_type"] == "audio"), None)
    wrong = h.record.duration_problems(216, 24, int(v["nb_read_frames"]), float(info["format"]["duration"]), float(a["duration"]) if a else None, None)
    h.check(a is not None and not wrong, f"9 s at 24 fps, sound included: {wrong}")
