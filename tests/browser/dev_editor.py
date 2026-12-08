"""
Stage 23 of PROGRAM.md: the live editor of `reely dev`, in a real browser.

  timeline   the shell lists every scene as a cell (its number, title and length); clicking one selects it, pauses the
             preview and seeks it into that scene (60 % in, as `reely preview --scene` does)
  panel      the selected scene's fields; a keyframed camera is shown read-only with the reason
  edit       a new background mood chosen in the panel lands in the scene file — that one value, the rest byte for byte —
             the server rebuilds, the preview reloads on its own and comes back paused on the same frame, and that frame
             is drawn differently (the new mood); a title typed into the panel is in the file and on the rebuilt frame
  refusal    an edit made against a file that changed on disk is refused and the panel reloads
The server is `reely dev` on a free port (never 4173, which a person may be using).
"""
import json
import re
import socket
import subprocess
import sys
import time

SCENE = """//@title Editor In The Browser
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=off sub=off
//@durations 2.5, 3, 2.5
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'One *star*', block: { type: 'figure', object: 'star', label: 'first', at: 0.3 } },
      { bg: 'day', title: 'One *drop*', block: { type: 'figure', object: 'drop', label: 'second', at: 0.3 } },
      { bg: 'cool', title: 'One *moon*', camera: [[0, { zoom: 1 }], [2, { zoom: 1.1 }]], block: { type: 'figure', object: 'moon', label: 'third', at: 0.3 } },
    ],
  });
})();
"""

FRAME = "document.getElementById('stage').contentWindow"
READY = "() => { try { const w = " + FRAME + "; return !!(w && w.__ready === true && w.player); } catch (e) { return false; } }"
MEAN = "() => { const w = " + FRAME + ", c = w.document.getElementById('rl-stage'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; " \
       "let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 64) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } const n = d.length / 64; return [r / n, g / n, b / n]; }"


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def run(h):
    scene = h.scene(SCENE, "dev_editor")
    port = free_port()
    proc = subprocess.Popen([sys.executable, str(h.root / "reely.py"), "dev", str(scene), "--port", str(port)], cwd=str(h.root),
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    page = None
    try:
        page = h.browser.new_page(viewport={"width": 1280, "height": 900}, device_scale_factor=1)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        base = f"http://127.0.0.1:{port}/"
        for _ in range(100):
            try:
                page.goto(base)
                break
            except Exception:  # noqa: BLE001 - the server is still building
                time.sleep(0.2)
        page.wait_for_function("() => document.querySelectorAll('#timeline .cell').length === 3", timeout=30_000)
        page.wait_for_function(READY, timeout=60_000)
        cells = page.eval_on_selector_all("#timeline .cell", "cs => cs.map(c => c.innerText.replace(/\\s+/g, ' ').trim())")
        h.check(cells[1].startswith("2 One drop") and "3.0 s" in cells[1], f"the timeline: number, title and length per scene ({cells})")

        # click scene 2: selected, paused, seeked into it
        page.click('#timeline .cell[data-scene="1"]')
        page.wait_for_function("() => window.reelyEditor.selected === 1")
        page.wait_for_timeout(300)
        t = page.evaluate("() => " + FRAME + ".player.time")
        playing = page.evaluate("() => " + FRAME + ".player.playing")
        h.check(2.5 <= t < 5.5 and not playing, f"clicking scene 2 pauses the preview inside it: t = {t:.2f} s, playing {playing}")
        h.near(t, 2.5 + 3 * 0.6, 0.05, "…60 % into the scene")
        h.check("Scene 2" in page.inner_text("#head"), "the panel shows scene 2")
        h.equal(page.input_value("#f-bg"), "day", "the bg mood control holds the file's value")
        before = page.evaluate(MEAN)

        # scene 3's keyframed camera is read-only
        page.click('#timeline .cell[data-scene="2"]')
        page.wait_for_function("() => window.reelyEditor.selected === 2")
        h.check(page.is_disabled("#f-camera-move") and "keyframes" in page.inner_text("#fields"), "a keyframed camera: read-only, with the reason")
        page.click('#timeline .cell[data-scene="1"]')
        page.wait_for_function("() => window.reelyEditor.selected === 1")
        page.wait_for_timeout(300)

        # change the mood in the panel
        version = json.loads(page.evaluate("() => fetch('/__reely').then(r => r.text())"))["version"]
        page.select_option("#f-bg", "night")
        t0 = time.time()
        while time.time() - t0 < 20 and "bg: 'night'" not in scene.read_text(encoding="utf-8"):
            time.sleep(0.1)
        text = scene.read_text(encoding="utf-8")
        h.check(text == SCENE.replace("{ bg: 'day', title: 'One *drop*'", "{ bg: 'night', title: 'One *drop*'"), "the file: scene 2's bg and nothing else")
        page.wait_for_function("v => fetch('/__reely').then(r => r.json()).then(s => s.version !== v)", arg=version, timeout=30_000)
        page.wait_for_function("() => /rebuilt/.test(document.getElementById('status').textContent)", timeout=30_000)
        page.wait_for_function(READY, timeout=60_000)
        page.wait_for_function("() => { const p = " + FRAME + ".player; return p && !p.playing && Math.abs(p.time - 4.3) < 0.08; }", timeout=20_000)
        page.wait_for_timeout(300)
        after = page.evaluate(MEAN)
        diff = sum(abs(a - b) for a, b in zip(before, after)) / 3
        h.check(diff > 8, f"the reloaded preview, paused on the same frame, draws the new mood (mean colour moved {diff:.1f}: {before} → {after})")

        # a title typed into the panel
        page.fill("#f-title", "Two *drops*")
        page.press("#f-title", "Enter")
        t0 = time.time()
        while time.time() - t0 < 20 and "Two *drops*" not in scene.read_text(encoding="utf-8"):
            time.sleep(0.1)
        h.check("title: 'Two *drops*'" in scene.read_text(encoding="utf-8"), "the title typed into the panel is in the file")
        page.wait_for_function("() => /Two drops/.test(document.querySelector('#timeline .cell[data-scene=\"1\"]').innerText)", timeout=30_000)
        shown = "() => { try { const w = " + FRAME + "; return w.__ready === true && w.player.layout(4.3).items.some(i => i.kind === 'title' && /Two drops/.test(i.text)); } catch (e) { return false; } }"
        try:  # the frame reloads itself after the rebuild (its own poll), a moment after the shell's data moved on
            page.wait_for_function(shown, timeout=30_000)
            ok = True
        except Exception:  # noqa: BLE001 - reported below
            ok = False
        titles = page.evaluate("() => { try { return " + FRAME + ".player.layout(4.3).items.filter(i => i.kind === 'title').map(i => i.text); } catch (e) { return String(e); } }")
        h.check(ok, f"the rebuilt frame shows the new title ({titles})")

        # an edit against a file that changed on disk
        scene.write_text(scene.read_text(encoding="utf-8").replace("label: 'third'", "label: 'third!'"), encoding="utf-8")
        page.select_option("#f-bg", "warm")
        page.wait_for_function("() => /changed on disk/.test(document.getElementById('status').textContent)", timeout=20_000)
        h.check("bg: 'warm'" not in scene.read_text(encoding="utf-8"), "a stale edit is refused, the file keeps the other change")
        h.check(not errors, f"no page error in the editor ({errors[:1]})")
        page.screenshot(path=str(h.out("dev_editor.png")))
    finally:
        if page is not None:
            page.close()
        proc.terminate()
        try:
            out = proc.communicate(timeout=10)[0]
        except subprocess.TimeoutExpired:
            proc.kill()
            out = ""
        h.out("server.log").write_text(out or "", encoding="utf-8")
        import shutil
        shutil.rmtree(h.root / "out" / "dev_editor", ignore_errors=True)
    return []
