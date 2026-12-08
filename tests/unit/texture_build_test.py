#!/usr/bin/env python3
"""
texture_build_test.py — //@texture and //@deliver through the real build: what is accepted, what the page is told, and
the one line a wrong value fails with (the meta keys in build.py, a scene's `texture` key in the node probe).
"""
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))
import build as builder  # noqa: E402

failures = []
SCENE = """//@title Texture keys
//@bg #f2e6cf
//@ui #2d2a26
//@style retro
//@fonts default
//@music mood=calm key=C tempo=90
//@scenes 3
//@sceneDuration 3
%s
(function () {
  'use strict';
  Reel.video({ titles: ['One', 'Two', 'Three'], scenes: [%s] });
})();
"""
PLAIN = "{ bg: 'day', draw() {} }, { bg: 'warm', draw() {} }, { bg: 'cool', draw() {} }"


def check(ok, message):
    if not ok:
        failures.append(message)
        print("✗ " + message)


def build(meta_lines, scenes=PLAIN):
    """→ (page meta, None) when it builds, (None, [problems]) when it does not."""
    with tempfile.TemporaryDirectory(prefix="reely-texture-") as tmp:
        src = Path(tmp) / "t.scene.js"
        src.write_text(SCENE % (meta_lines, scenes), encoding="utf-8")
        try:
            html = builder.build(src, out_dir=tmp, quiet=True)
        except builder.BuildError as e:
            return None, list(e.args[0]) if isinstance(e.args[0], list) else [str(e.args[0])]
        text = html.read_text(encoding="utf-8")
        at = text.find("window.__VIDEO_META__=") + len("window.__VIDEO_META__=")
        return json.JSONDecoder().raw_decode(text, at)[0], None


def fails_with(meta_lines, text, scenes=PLAIN):
    meta, problems = build(meta_lines, scenes)
    check(problems is not None, f"{meta_lines or scenes!r} should not build")
    check(any(text in p for p in problems or []), f"{meta_lines or scenes!r}: expected a problem containing {text!r}, got {problems}")


# ── //@texture ──
meta, problems = build("")
check(problems is None and "texture" not in meta and "deliver" not in meta, f"without the keys the page meta has neither: {meta if meta else problems}")
for mode in ("static", "live", "off", "LIVE"):
    meta, problems = build(f"//@texture {mode}")
    check(problems is None and meta.get("texture") == mode.lower(), f"//@texture {mode} → page meta texture {mode.lower()!r}, got {meta.get('texture') if meta else problems}")
fails_with("//@texture boil", "//@texture must be static, live or off (got 'boil')")
fails_with("//@texture", "//@texture must be static, live or off (got '')")

# ── a scene's texture key (validated by Reel.texture.validate in the node probe) ──
meta, problems = build("", "{ bg: 'day', texture: 'live', draw() {} }, { bg: 'warm', texture: { accent: 0.4, from: 1, to: 2, fade: 0.2 }, draw() {} }, { bg: 'cool', texture: 'off', draw() {} }")
check(problems is None, f"valid scene texture keys should build: {problems}")
fails_with("", "scene 1: texture must be 'static', 'live', 'off' or { accent: 0…1, from, to } — got \"boil\"", "{ bg: 'day', texture: 'boil', draw() {} }, { bg: 'warm', draw() {} }, { bg: 'cool', draw() {} }")
fails_with("", "scene 2: texture.accent must be a number from 0 to 1 — got 3", "{ bg: 'day', draw() {} }, { bg: 'warm', texture: { accent: 3 }, draw() {} }, { bg: 'cool', draw() {} }")
fails_with("", "scene 3: texture.from (2 = 2 s) must come before texture.to (1 = 1 s)", "{ bg: 'day', draw() {} }, { bg: 'warm', draw() {} }, { bg: 'cool', texture: { from: 2, to: 1 }, draw() {} }")
fails_with("", "scene 1: the word anchor \"@grain\" needs a narration manifest", "{ bg: 'day', texture: { from: '@grain' }, draw() {} }, { bg: 'warm', draw() {} }, { bg: 'cool', draw() {} }")

# ── //@deliver ──
for raw, target, mb in (("whatsapp", "whatsapp", 16.0), ("WhatsApp", "whatsapp", 16.0), ("tiktok", "tiktok", None), ("reels", "reels", None), ("shorts", "shorts", None),
                        ("25MB", "25MB", 25.0), ("25 mb", "25MB", 25.0), ("7.5MB", "7.5MB", 7.5)):
    d = builder.parse_deliver(raw)
    check(d == {"target": target, "budgetMB": mb}, f"parse_deliver({raw!r}) → {d}, expected target {target!r} with {mb} MB")
for raw in ("", "email", "16", "0.5MB", "5000MB", "16 GB"):
    try:
        builder.parse_deliver(raw)
        check(False, f"parse_deliver({raw!r}) should be refused")
    except ValueError as e:
        check("//@deliver must be whatsapp, tiktok, reels, shorts, youtube or a size budget such as 16MB" in str(e) and repr(raw) in str(e), f"parse_deliver({raw!r}): the message should say what to write and what it got: {e}")
meta, problems = build("//@deliver 25 mb")
check(problems is None and meta.get("deliver") == "25MB", f"//@deliver 25 mb → page meta deliver '25MB', got {meta.get('deliver') if meta else problems}")
fails_with("//@deliver email", "//@deliver must be whatsapp, tiktok, reels, shorts, youtube or a size budget such as 16MB")

print(f"{'FAILED' if failures else 'ok'}: //@texture, //@deliver and scene texture keys through build.py ({len(failures)} failure(s))")
sys.exit(1 if failures else 0)
