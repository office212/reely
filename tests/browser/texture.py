"""The texture pass on real pixels: retro's grain holds still by default, //@texture live is the weave it always was, a scene can override both."""

STEP = 1 / 12  # retro re-seats its grain (in live mode) and steps its own motion twelve times a second

# The frame at t without any texture pass, then the style's classic texture(ctx, at) painted over it by hand → its hash.
# This is the proof that a mode is nothing but "the content + the grain of a given moment".
CLASSIC_JS = """async ([t, at]) => { Reel.texture.force('off'); player.render(t); Reel.texture.force(null);
  const c = document.getElementById('rl-stage'), ctx = c.getContext('2d');
  ctx.save(); ctx.setTransform(c.width / player.width, 0, 0, c.height / player.height, 0, 0);
  Reel.styles.retro.texture(ctx, at); ctx.restore();
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', px)), x => x.toString(16).padStart(2, '0')).join(''); }"""


def run(h):
    import numpy as np

    def moved(p, t):  # mean absolute change of the frame over one grain step, in levels
        return float(np.abs(p.pixels(t)[..., :3].astype(np.int16) - p.pixels(t + STEP)[..., :3].astype(np.int16)).mean())

    # ── retro without //@texture: the style's own default is static grain ──
    p = h.open("tests/texture_static.scene.js")
    info = p.eval("Reel.texture.info()")
    h.equal((info["mode"], info["from"], info["split"]), ("static", "style", True), "retro without //@texture (mode, where it comes from, identity/accent split)")
    held = p.at("1:1.5")  # scene 1 is a held card: nothing but the texture pass could move
    h.equal(p.hash(held + STEP), p.hash(held), "static texture: the frame 1/12 s later on a held card")
    h.equal(p.hash(held + 7 * STEP), p.hash(held), "static texture: the frame 7/12 s later on a held card")
    h.equal(p.hash(held), p.eval(CLASSIC_JS, [held, 0]), "the still frame is the content under the grain of t = 0 (same grain, same density)")
    h.check(p.hash(held) != p.eval(CLASSIC_JS, [held, held]), "the still grain should sit where the weave has it at t = 0, not where it has it now")
    cut = p.at("2:0.3")  # inside the transition into scene 2: two scenes on the frame, one texture pass over both
    h.equal(p.hash(cut), p.eval(CLASSIC_JS, [cut, 0]), "static texture during a transition: the composite under the grain of t = 0")
    # scene 2: an accent window from 1.2 s to 2.0 s — still before it, weaving inside, still after
    h.equal(p.hash(p.at("2:1.0") + STEP), p.hash(p.at("2:1.0")), "before the accent window the grain holds still")
    h.check(moved(p, p.at("2:1.5")) > 5, f"inside the accent window the grain should re-seat (mean change {moved(p, p.at('2:1.5')):.2f} levels)")
    h.equal(p.hash(p.at("2:2.1") + STEP), p.hash(p.at("2:2.1")), "after the accent window the grain holds still again")
    h.equal(p.eval("[1.0, 1.5, 2.1].map(t => Reel.texture.amount(1, t))"), [0, 1, 0], "Reel.texture.amount across the window")
    # scene 3: texture 'off' — no pass at all; scene 4: 'live' — the full weave
    off = p.at("3:1.5")
    h.equal(p.hash(off + STEP), p.hash(off), "texture 'off': a held card holds")
    p.eval("Reel.texture.force('static')")
    with_grain = p.hash(off)
    p.eval("Reel.texture.force(null)")
    h.check(with_grain != p.hash(off), "texture 'off' should draw no grain at all (it equals the frame with static grain)")
    live = p.at("4:1.5")
    h.check(moved(p, live) > 5, f"texture 'live' on a scene: the grain should re-seat every 1/12 s (mean change {moved(p, live):.2f} levels)")
    p.save(held, h.out("static.png"))
    # a driver (the tension curve's hook) moves the scenes that leave the texture to the video; a scene's own key is final
    still = p.hash(held)
    p.eval("() => { window.__undrive = Reel.texture.drive((i, local, amount) => Math.max(amount, 0.5)); }")  # (a bare expression that is a function would be called by Playwright)
    h.equal(p.eval("[Reel.texture.amount(0, 1.5), Reel.texture.amount(1, 1.0), Reel.texture.amount(2, 1.5), Reel.texture.amount(3, 1.5)]"), [0.5, 0, 0, 1],
            "driven: scene 1 follows the driver; scene 2's own window, scene 3's own 'off' and scene 4's own 'live' keep what they asked for")
    h.check(p.hash(held) != still and moved(p, held) > 2, f"a driven accent re-seats the grain of the held card (mean change {moved(p, held):.2f} levels)")
    h.equal(p.eval("Reel.texture.info().driven"), True, "info().driven while a driver is installed")
    p.eval("() => { window.__undrive(); }")
    h.equal((p.hash(held), p.eval("Reel.texture.drivers.length")), (still, 0), "the driver removed: the still frame is back")

    # ── //@texture live: the weave exactly as it was before the grain became static ──
    q = h.open("tests/texture_modes.scene.js")
    h.equal(q.eval("Reel.texture.info().mode + ' ' + Reel.texture.info().from"), "live meta", "//@texture live")
    t = q.at("1:1.5")
    full = moved(q, t)
    h.check(full > 5, f"live texture: two frames 1/12 s apart on a held card should differ (mean change {full:.2f} levels)")
    h.equal(q.hash(t), q.eval(CLASSIC_JS, [t, t]), "the live frame is the content under the style's classic texture(ctx, t)")
    h.equal(q.hash(t + STEP), q.eval(CLASSIC_JS, [t + STEP, t + STEP]), "…and so is the next step of the weave")
    h.equal(q.hash(q.at("2:1.5") + STEP), q.hash(q.at("2:1.5")), "a scene's texture: 'static' overrides //@texture live")
    half = moved(q, q.at("3:1.5"))  # accent 0.5 between 1 s and 2.5 s, faded over 0.25 s
    h.check(0.35 * full < half < 0.65 * full, f"accent 0.5 should move about half as much as the full weave ({half:.2f} against {full:.2f} levels)")
    h.near(q.eval("Reel.texture.amount(2, 1.125)"), 0.25, 1e-9, "half way up the fade of the accent window")
    # the mean brightness of the card does not depend on the mode: the same grain at the same density, seated elsewhere
    weave = float(q.luma(t).mean())
    q.eval("Reel.texture.force('static')")
    still = float(q.luma(t).mean())
    q.eval("Reel.texture.force(null)")
    h.near(weave, still, 0.1, "mean luma of a held card under the weave against the same card on still paper")

    # ── the encoding-cost estimate (tools/_cost.py, what `reely check` prints): the layer that pays is named ──
    from tools import _cost

    def estimate(player):
        return _cost.estimate(player.page, player.starts, player.eval("window.__VIDEO_META__ || {}"))

    rep = estimate(q)  # //@texture live: scene 1 a held card under the weave, scene 2 held still, scene 3 an accent window
    tex = {f["scene"]: f for f in rep["findings"] if f["kind"] == "texture"}
    one, two, _three = rep["scenes"]
    h.check(1 in tex and tex[1]["level"] == "warning" and "texture boils" in tex[1]["message"] and tex[1]["message"].endswith("use //@texture static"),
            f"a held card under //@texture live should get the 'texture boils … use //@texture static' warning: {tex.get(1)}")
    h.check("the texture layer accounts for" in tex.get(1, {}).get("message", "") and "in scene 1" in tex.get(1, {}).get("message", ""), f"the warning names the layer and the scene: {tex.get(1)}")
    h.check(one["texture"]["share"] > 0.85 and one["kbps"] > 8 * one["texture"]["stillKbps"], f"the weave should be nearly all of scene 1's bits: {one}")
    h.check(2 not in tex and two["texture"]["share"] == 0 and two["mad"] < 0.5, f"scene 2 holds its texture still — nothing to attribute, nothing moves: {two}")
    h.check(3 in tex and tex[3]["level"] == "note" and "accent" in tex[3]["message"], f"an accent window the scene asks for is a note with its price, not a warning: {tex.get(3)}")
    h.check(any(ln.startswith("  ! cost: scene 1 · texture boils") for ln in _cost.report_lines(rep)), "the warning as `reely check` prints it")
    h.equal(q.eval("Reel.texture.forced"), None, "the estimate leaves the texture pass as it found it")
    # what record.py made of this fixture (crf 18): scene 1 69.8 Mbit/s, scene 2 3.5, scene 3 30.4 — the estimate should be in that neighbourhood
    for sc, recorded in zip(rep["scenes"], (69833, 3548, 30435)):
        h.check(0.6 < sc["kbps"] / recorded < 1.6, f"texture_modes scene {sc['scene']}: estimated {sc['kbps']:.0f} kbit/s, recorded {recorded}")

    rep = estimate(p)  # retro's default: static. Scene 1 held, scene 2 an accent window, scene 3 off, scene 4 'live'
    tex = {f["scene"]: f for f in rep["findings"] if f["kind"] == "texture"}
    h.check(1 not in tex and rep["scenes"][0]["texture"]["share"] == 0 and rep["scenes"][0]["mad"] < 0.5, f"static grain on a held card costs nothing between key frames: {rep['scenes'][0]}")
    h.check(not any(f["level"] == "warning" and f["kind"] == "texture" for f in rep["findings"]), f"nothing boils unasked in a video on still paper: {[f['message'] for f in rep['findings']]}")
    h.check(4 in tex and tex[4]["level"] == "note" and "`texture: 'static'` on the scene holds it still" in tex[4]["message"], f"a scene's own texture: 'live' is priced as a note: {tex.get(4)}")
    h.check(rep["scenes"][3]["kbps"] > 8 * rep["scenes"][0]["kbps"], f"the weave of scene 4 against the still paper of scene 1: {rep['scenes'][3]['kbps']} vs {rep['scenes'][0]['kbps']} kbit/s")

    # ── the calibration, end to end: an ordinary block-built video in flat and on retro's still paper, against its recordings ──
    c = h.open("tests/texture_cost.scene.js")
    rep = estimate(c)
    h.check(rep["findings"] == [] and rep["squeeze"] < 1 and rep["budget"]["declared"], f"13 s of flat video fits //@deliver whatsapp without a finding: {rep['findings']}, {rep['sizeMB']} MB")
    h.check(0.6 < rep["videoKbps"] / 1193 < 1.6, f"flat: estimated {rep['videoKbps']:.0f} kbit/s of picture, recorded 1,193")
    rep = estimate(h.open("tests/texture_cost.scene.js", style="retro"))
    h.check(0.6 < rep["videoKbps"] / 9264 < 1.6, f"retro (still paper): estimated {rep['videoKbps']:.0f} kbit/s of picture, recorded 9,264")
    h.check(all(s["texture"]["share"] == 0 for s in rep["scenes"]), "still paper: no share of the bits is the texture's")
