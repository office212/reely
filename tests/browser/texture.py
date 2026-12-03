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
