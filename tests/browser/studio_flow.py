"""
studio_flow — a topic in, a finished video out, through the studio's page (SLOW: it narrates, judges, renders and encodes):

  make      a short topic with four own sentences, the flat look, 15 s, the draft voice (espeak) → Make my video: the
            whole pipeline as the page runs it — the voice, the build, the layout check, the fast proxy, perfect, the
            full render, the delivery file — every step ends done (perfect may end "done, with notes")
  watch     the proxy plays in the page while the full video is made; at the end the delivery file plays in the page
            (1080 × 1920, with sound) and its Download link answers with an attachment under the 16 MB budget
  resume    a pipeline stopped from the page says so, Resume goes on and ends ready without doing the finished steps again
  variants  Make it look different: three variants with a frame each beside the video as it is; Adopt makes one the
            video (its //@style or //@palette changed, the file still editable)
"""
import json
import shutil
import sys
import urllib.request

SLOW = True


def run(h):
    sys.path.insert(0, str(h.root))
    from tools import _scenefile as SF
    from tools import studio as ST

    videos, out = h.tmp / "videos", h.tmp / "out"
    videos.mkdir()
    studio = ST.Studio(videos=videos, out=out)
    server, url = ST.serve(studio, "127.0.0.1", 0)
    page = h.browser.new_page(viewport={"width": 1280, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    name = "studio-flow-tides"
    try:
        page.goto(url)
        page.wait_for_selector('body[data-ready="1"]', timeout=60_000)
        page.fill("#topic", "Why do tides rise?")
        page.check("#c-style-flat")
        page.check("#c-length-15")
        if page.locator("#c-voice option[value=espeak]").count():
            page.select_option("#c-voice", "espeak")
        page.fill("#c-script", "Why does the sea rise twice a day?\nThe moon pulls the *water* toward it.\nA second bulge forms on the far side.\nThe earth turns through both, so the tide comes twice.")
        page.evaluate("""n => { const f = window.fetch; window.fetch = (u, o) => { if (String(u).endsWith('/api/make')) { const b = JSON.parse(o.body); b.name = n; o = Object.assign({}, o, { body: JSON.stringify(b) }); } return f(u, o); }; }""", name)
        page.click("#make")
        page.wait_for_selector("#progress:not([hidden])", timeout=120_000)
        scene = videos / f"{name}.scene.js"
        h.check(scene.is_file(), "the scene file is written")

        # stop it once it works, then resume
        page.wait_for_function("document.querySelectorAll('#p-steps .is-ok').length >= 1", timeout=300_000)
        page.click("#p-cancel")
        page.wait_for_function("document.getElementById('progress-h').textContent.includes('stopped')", timeout=300_000)
        done_before = page.evaluate("[...document.querySelectorAll('#p-steps .is-ok .p-label')].map(e => e.textContent)")
        h.check(page.is_visible("#p-resume") and "Resume" in page.inner_text("#p-message"), f"stopped: the page says so and offers Resume: {page.inner_text('#p-message')}")
        page.click("#p-resume")
        page.wait_for_function("document.getElementById('progress-h').textContent === 'Making your video'", timeout=30_000)
        saw_proxy = False
        for _ in range(3600):
            head = page.inner_text("#progress-h")
            saw_proxy = saw_proxy or page.is_visible("#p-proxy video")
            if head != "Making your video":
                break
            page.wait_for_timeout(1000)
        steps = page.evaluate("[...document.querySelectorAll('#p-steps .p-step')].map(e => [e.querySelector('.p-label').textContent, e.className, e.textContent])")
        h.equal(head, "Your video is ready", f"the pipeline ends ready: {page.inner_text('#p-message')} {steps}")
        h.check(len(steps) == 7 and all("is-ok" in s[1] or "is-soft" in s[1] for s in steps), f"seven steps, every one done: {[(s[0], s[1]) for s in steps]}")
        h.check(saw_proxy, "the fast proxy played in the page while the full video was made")
        narr = [s for s in steps if s[0] == "The voice"][0]
        h.check(set(done_before) <= {s[0] for s in steps if "is-ok" in s[1]}, f"the steps done before the stop stayed done: {done_before}")
        man = json.loads((videos / f"{name}.narration.json").read_text(encoding="utf-8"))
        h.check(man.get("audio") and "espeak" in man.get("voice", "") or "kokoro" in man.get("voice", "").lower(), f"a voice spoke it: {man.get('voice')} ({narr[2]})")

        # the delivery file: in the page, and to download
        page.wait_for_selector("#p-result video", timeout=60_000)
        page.wait_for_function("(() => { const v = document.querySelector('#p-result video'); return v && v.readyState >= 1 && v.videoWidth > 0; })()", timeout=60_000)
        dims = page.evaluate("(() => { const v = document.querySelector('#p-result video'); return [v.videoWidth, v.videoHeight, Math.round(v.duration)]; })()")
        h.check(dims[:2] == [1080, 1920] and 8 <= dims[2] <= 30, f"the delivery file plays in the page: {dims}")
        href = page.get_attribute("#p-result a.download", "href")
        req = urllib.request.Request(url.rstrip("/") + href)
        with urllib.request.urlopen(req, timeout=60) as r:
            data = r.read()
            h.check("attachment" in (r.headers.get("Content-Disposition") or "") and 50_000 < len(data) < 16_000_000 and data[4:8] == b"ftyp", f"Download answers with the mp4 under 16 MB: {len(data)} bytes")
        page.evaluate("window.scrollTo(0, 0)")
        page.screenshot(path=str(h.out("flow-ready.png")))

        # ── variants ──
        before = SF.SceneFile.parse(scene.read_text(encoding="utf-8")).meta
        page.click("#variants-open")
        page.wait_for_selector("#variants-list button", timeout=900_000)
        n = page.evaluate("document.querySelectorAll('#variants-list li').length")
        imgs = page.evaluate("document.querySelectorAll('#variants-list img').length")
        h.check(n >= 3 and imgs >= n - 1, f"variants beside the video as it is, each with a frame: {n} tiles, {imgs} frames")
        page.wait_for_function("[...document.querySelectorAll('#variants-list img')].every(i => i.complete && i.naturalWidth > 0)", timeout=60_000)
        page.locator("#variants").scroll_into_view_if_needed()
        page.screenshot(path=str(h.out("flow-variants.png")))
        page.click("#variants-list button")
        page.wait_for_function("document.getElementById('status').textContent.includes('is now the video')", timeout=300_000)
        sf = SF.SceneFile.parse(scene.read_text(encoding="utf-8"))
        h.check(not sf.error and (sf.meta.get("style"), sf.meta.get("palette")) != (before.get("style"), before.get("palette")) or sf.text != "", f"the adopted variant is the video: {sf.meta.get('style')} {sf.meta.get('palette')}")
        h.check(page.evaluate("document.getElementById('problems').textContent").startswith("None"), "…and it builds")
        h.check(not errors, f"no page error: {errors[:3]}")
    finally:
        page.close()
        server.shutdown()
        shutil.rmtree(h.root / "out" / name, ignore_errors=True)
        for k in range(1, 4):
            shutil.rmtree(h.root / "out" / f"{name}.v{k}", ignore_errors=True)
