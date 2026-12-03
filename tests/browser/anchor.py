"""
Bug 5 on real pixels: an anchor means the same time in either order of its parts, in data and in draw() code; a global
time spec opens the page on its frame; and an anchor that only a running frame can read is never a silent broken frame —
it is on the page, in player.errors and window.__error, and `reely check` stops on its line.
"""
import json
import re
import shutil
import subprocess
import sys

# The bad anchor reaches S.spring through a helper, so no build-time check can see it: only drawing scene 2 does.
RUNTIME = r"""//@title Runtime Anchor
//@bg #0d1b2a
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=D tempo=96 arp=on sub=on
//@narration anchor_orders.narration.json
(function () {
  'use strict';
  const lamp = (ctx, S, at) => S.paint.dot(ctx, 540, 900, 60 + 30 * S.spring(at), { color: S.pal.accent });
  Reel.video({
    scenes: [
      { bg: 'cool', title: 'Fine', say: 'Ice floats. Ice is lighter than water.', draw: (ctx, S) => lamp(ctx, S, '@ice#2.end') },
      { bg: 'day', title: 'Broken', say: 'Tiny gaps open, and tiny gaps stay.', draw: (ctx, S) => lamp(ctx, S, '@gaps+0.2#2') },
      { bg: 'night', title: 'Fine again', say: 'So the ice stays on top.', draw: (ctx, S) => lamp(ctx, S, '@top') },
    ],
  });
})();
"""
MESSAGE = "scene 2: cannot read the anchor \"@gaps+0.2#2\" — the offset +0.2 must come last — did you mean '@gaps#2+0.2'? (the form is @phrase[#n][.end][±seconds])"


def far(a, b):
    """How different two RGBA pixels are: the largest difference of a colour channel."""
    return max(abs(int(a[k]) - int(b[k])) for k in range(3))


def run(h):
    manifest = json.loads((h.root / "tests/anchor_orders.narration.json").read_text(encoding="utf-8"))
    p = h.open("tests/anchor_orders.scene.js")
    at = lambda spec: p.eval("s => Reel.timeAt(s)", spec)  # noqa: E731

    # ── either order is one time: the end of the second "ice", as the manifest has it ──
    ices = [w for w in manifest["scenes"][0]["words"] if re.sub(r"\W", "", w[0]).lower() == "ice"]
    want = round(ices[1][2], 3)
    for spec in ("1:@ice#2.end", "1:@ice.end#2", "1:@ice #2 .end", '1:@"ice"#2.end', "1:@ICE.end#2+0"):
        h.equal(at(spec), want, f"Reel.timeAt({spec!r})")
    h.near(at("@end-0.5"), p.duration - 0.5, 1e-9, "Reel.timeAt('@end-0.5')")
    h.near(at("3:1.5"), p.starts[2] + 1.5, 1e-9, "Reel.timeAt('3:1.5')")
    h.equal(p.eval("Reel.anchors.where(Reel.timeAt('3:1.5')).text"), "scene 3 · 1.50 s", "Reel.anchors.where, the inverse")

    # ── on screen: the three lamps of scene 1 are timed by '@ice#2.end', '@ice.end#2' and '@ice #2 .end' ──
    # (S.stage is x 120–960, y 540–1330 without an actor: the lamps sit at y 1180, x 260 / 540 / 820)
    lamps = [(260, 1180), (540, 1180), (820, 1180)]
    before, after = p.pixels(want - 0.05), p.pixels(want + 0.05)
    off, on = [before[y, x] for x, y in lamps], [after[y, x] for x, y in lamps]
    h.check(all(far(off[0], c) <= 12 for c in off), f"just before {want} s the three lamps differ: {[c.tolist() for c in off]}")
    h.check(all(far(on[0], c) <= 12 for c in on), f"just after {want} s the three lamps differ — the orders do not light on the same frame: {[c.tolist() for c in on]}")
    h.check(all(far(a, b) > 40 for a, b in zip(off, on)), f"a lamp did not light at {want} s: before {[c.tolist() for c in off]}, after {[c.tolist() for c in on]}")
    p.save(want + 0.05, h.out("lamps.png"))

    # ── S.keys with anchors as key times: the bar of scene 3 is half way at '@stays' and full at '@top.end' ──
    # (the bar runs from x 180 to x 900 at y 1310; before the fix the key times compared as NaN and it was full at once)
    def painted(px, x):
        return far(px[1310, x], px[1345, x]) > 40

    half, full = p.pixels(at("3:@stays")), p.pixels(at("3:@top.end"))
    h.check(painted(half, 400) and not painted(half, 700), "S.keys([['@start', 0], ['@stays', 0.5], …]): the bar is not half way at '@stays'")
    h.check(painted(full, 860), "S.keys: the bar is not full at '@top.end'")
    h.check(not painted(p.pixels(p.starts[2] + 1.25), 700), "S.keys: the bar is past half before '@stays'")

    # ── sfx: the scene-local form (scene from 0) and the global form (scene from 1) are both placed, once, at boot ──
    sfx = p.eval("Reel._video.sfx.map(e => e.t)")
    h.near(sfx[0], want, 1e-9, "sfx { scene: 0, at: '@ice#2.end' }")
    h.near(sfx[1], at("3:@top.end-0.1"), 1e-9, "sfx { at: '3:@top.end-0.1' }")

    # ── ?frame= takes the same specs (this is what `reely preview --at` opens) ──
    t = at("3:@top.end-0.1")
    there = p.hash(t)
    q = h.open(p.html, query="&frame=3%3A%40top.end-0.1")
    h.near(q.eval("player.time"), t, 1e-9, "?frame=3:@top.end-0.1 opens on")
    h.equal(q.hash(), there, "the frame ?frame=3:@top.end-0.1 opens on, against a seek to the same time")
    try:
        h.open(p.html, query="&frame=%40ice.ends")
        h.check(False, "?frame=@ice.ends booted — a time that cannot be read must stop the page")
    except RuntimeError as e:
        h.check("?frame=@ice.ends: cannot read the time" in str(e) and "did you mean '1:@ice.end' or '3:@ice.end'?" in str(e), f"?frame=@ice.ends failed without the parser's line: {str(e)[:300]}")

    # ── run time: an anchor the build cannot see ──
    shutil.copyfile(h.root / "tests/anchor_orders.narration.json", h.tmp / "anchor_orders.narration.json")
    src = h.scene(RUNTIME, "anchor_runtime")
    h.equal(h.problems(src), [], "an anchor handed through a helper is invisible to the build (if this changed, pick another way to hide it)")
    r = h.open(src)
    good = r.hash("1:2.0")
    for attempt in (1, 2):  # the second time it throws again (the frame was never drawn), but is recorded once
        try:
            r.hash("2:1.5")
            h.check(False, f"scene 2 was drawn although its anchor cannot be read (attempt {attempt})")
        except Exception as e:  # noqa: BLE001 - Playwright's error carries the page's
            h.check(MESSAGE in str(e), f"seeking into scene 2 failed without the anchor's line: {str(e)[:300]}")
    state = r.eval("({ errors: Array.from(player.errors), error: window.__error, overlay: Array.from(document.querySelectorAll('pre'), d => d.textContent).filter(s => s.startsWith('Reel: ')) })")
    h.equal(state["errors"], [MESSAGE], "player.errors after the frame threw")
    h.equal(state["error"], MESSAGE, "window.__error after the frame threw")
    h.equal(state["overlay"], ["Reel: " + MESSAGE], "the fail overlay on the page")
    try:
        r.layout("2:1.5")
        h.check(False, "player.layout drew scene 2 although its anchor cannot be read")
    except Exception as e:  # noqa: BLE001
        h.check(MESSAGE in str(e), f"player.layout failed without the anchor's line: {str(e)[:300]}")
    h.equal(r.eval("(() => { const s = Reel.timeAt('1:2.0'); window.seek(s); return true; })()"), True, "a frame that can be drawn still is, after the error")
    h.equal(r.hash("1:2.0"), good, "scene 1 after the error: the same frame as before it")

    # the live preview warms the next scene ahead of the playhead: that is where it meets the error first
    w = h.open(r.html)
    try:
        w.eval("Reel.warm(1)")
        h.check(False, "Reel.warm(1) drew scene 2 although its anchor cannot be read")
    except Exception as e:  # noqa: BLE001
        h.check(MESSAGE in str(e), f"warming scene 2 failed without the anchor's line: {str(e)[:300]}")
    h.equal(w.eval("[Array.from(player.errors), window.__error]"), [[MESSAGE], MESSAGE], "player.errors and window.__error after warming the broken scene")

    # playback runs into the broken scene: it stops there instead of playing on over a frame that was never drawn
    r.eval("(() => { window.seek(player.sceneStarts[1] - 0.25); player.play(); })()")
    try:
        r.page.wait_for_function("!player.playing", timeout=20_000)
    except Exception:  # noqa: BLE001
        h.check(False, "playback did not stop on the frame that threw")
    h.check(r.eval("player.time") < p.starts[2] and r.eval("player.errors.length") == 1, f"playback stopped at {r.eval('player.time')} s with {r.eval('player.errors.length')} errors — expected inside scene 2, one error")
    h.check(any(MESSAGE in e for e in r.errors), f"the frame loop's exception did not reach the page's error log: {r.errors[:2]}")
    r.errors.clear()  # they are what this test is about

    # `reely check` (sheet.py) ends on that line with exit code 1 — not on a broken frame, not on a traceback
    c = subprocess.run([sys.executable, str(h.root / "sheet.py"), str(r.html), "--no-live", "--bench", "0"], capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(h.root), timeout=600)
    h.equal(c.returncode, 1, "exit code of sheet.py on a video with a frame that throws")
    h.check("✗ error: a frame could not be drawn — " + MESSAGE in c.stdout, f"sheet.py did not print the anchor's line: {(c.stdout + c.stderr)[-400:]}")
    h.check("Traceback" not in c.stderr, f"sheet.py ended in a traceback: {c.stderr[-300:]}")

    # `reely render` (record.py) stops on the first frame of scene 2 with the same line — no mp4 with a broken scene in it
    c = subprocess.run([sys.executable, str(h.root / "record.py"), str(r.html), "--scenes", "2", "--workers", "1"], capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(h.root), timeout=600)
    said = c.stdout + c.stderr
    h.check(c.returncode not in (0, None) and "RECORD FAILED" in said and MESSAGE in said, f"record.py did not stop on the anchor's line (exit code {c.returncode}): {said[-400:]}")
    h.check(not list(r.html.parent.glob("*.mp4")), f"record.py left a video behind: {[f.name for f in r.html.parent.glob('*.mp4')]}")
