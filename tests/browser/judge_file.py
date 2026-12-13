"""
judge_file — what a still texture costs, on real pixels (tools/_cost.held_share; the file the judge picks:
tests/unit/judge_file_test.py; the judge on a real record against its proxy: tests/browser/judge_full.py, slow).

tests/judge_file.scene.js is woodcut under three moving cameras. Its paper grain holds still — it never boils, so the
live-against-static attribution of `reely check` gives it no share at all — and still it is most of the bits: drawn
without the texture pass the dearest scene costs a fraction. The estimate must say so (a note, never a failure), keep
the texture pass as it found it, and the woodcut texture must be the same picture at any two times (it holds still).
The same fixture in noir: its film runs by default, and //@texture static holds it still.
"""


def run(h):
    import qa
    from tools import _cost

    p = h.open("tests/judge_file.scene.js")
    meta = qa.read_meta(p.html)
    rep = _cost.estimate(p.page, p.starts, meta)
    h.equal(p.eval("Reel.texture.forced"), None, "the estimate leaves the texture pass as it found it")
    held = (rep.get("texture") or {}).get("held") or {}
    h.check(held.get("share", 0) > 0.4 and held.get("offKbps", 0) < held.get("kbps", 0),
            f"woodcut's still grain is most of the dearest scene's bits: {held}")
    h.check(all(s["texture"].get("share", 0) == 0 for s in rep["scenes"]), "…and none of it is a boil (live = static)")
    notes = [f for f in rep["findings"] if f["kind"] == "texture"]
    h.check(len(notes) == 1 and notes[0]["level"] == "note" and "holds still" in notes[0]["message"] and "bgParallax: 0" in notes[0]["message"],
            f"one note names the price and the knobs, never a warning: {notes}")
    h.check(any("held still" in ln for ln in _cost.report_lines(rep)), "reely check's texture line says what the still grain costs")
    # the grain holds still: two times, the texture pass alone (over a blank page), the same pixels
    js = """t => { const c = document.createElement('canvas'); c.width = Reel.W; c.height = Reel.H; const g = c.getContext('2d');
      Reel.styles.woodcut.texture(g, t); const d = g.getImageData(0, 0, 400, 400).data; let s = 0; for (let k = 0; k < d.length; k += 7) s = (s * 31 + d[k]) >>> 0; return s; }"""
    h.equal(p.eval(js, 0.5), p.eval(js, 7.25), "woodcut's texture pass is the same picture at any time")
    # noir's film under //@texture static: the classic pass held at t = 0 — the same frame at two times over a held picture
    # region of the texture pass, and //@texture live still runs the projector
    q = h.open("tests/judge_file.scene.js", style="noir")
    h.equal(q.eval("Reel.texture.base()"), "live", "noir: its film runs by default (its look)")
    js = """t => { const c = document.createElement('canvas'); c.width = Reel.W; c.height = Reel.H; const g = c.getContext('2d');
      Reel.texture.draw(g, t, 0, t); const d = g.getImageData(0, 0, 400, 1920).data; let s = 0; for (let k = 0; k < d.length; k += 7) s = (s * 31 + d[k]) >>> 0; return s; }"""
    live = (q.eval(js, 0.5), q.eval(js, 1.25))
    q.eval("Reel.texture.force('static')")
    still = (q.eval(js, 0.5), q.eval(js, 1.25))
    q.eval("Reel.texture.force(null)")
    h.check(live[0] != live[1], "noir live: the projector moves between two times")
    h.equal(still[0], still[1], "noir under //@texture static: the film holds still")
