"""
Stage 11 of PROGRAM.md on tests/bases.scene.js: one face per character base (Vitruvian, MakeHuman, sculpted, stylized).

  face       each base's headshot is a lit face in the frame: the frame guard (record.GUARD_JS) finds it neither black nor
             flat and not one pixel carries the NaN mark; the eyes are in the picture and the face around them is lit
  bases      the probe names the body each scene asked for; the stylized woman stays stylized (no complexion, no face rig,
             not a `person` for the realism grade)
  nan        a NaN put into the scene's materials comes out as the NaN mark (exact magenta) and the guard calls it broken
  order      the four frames hash the same rendered forwards, backwards and in a page built again from the same file
  isolation  hash stability for untouched scenes: a variant of the file that changes scene 2 only (the MakeHuman man's
             tone) changes scene 2's frame and nothing else — scenes 1, 3 and 4 are bit-identical — and record.py's scene
             fingerprints move for scene 2 and the scene after it (whose cut shows scene 2) only, so a record re-renders
             those two and reuses the rest
The numbers are kept in out/selftest/bases/report.json.
"""
import json

AT = 1.5  # seconds into each scene: past the cut, the face settled
NAN_JS = """() => { let n = 0; Reel.real.gl().scene.traverse(o => { for (const m of o.isMesh ? [].concat(o.material) : []) if (m && m.color) { m.color.r = NaN; n++; } }); return n; }"""
WANT = [("woman", False), ("man", False), ("man", False), ("woman", True)]  # (object, stylized)


def frames(p, order):
    return {i: p.hash(p.starts[i] + AT) for i in order}


def run(h):
    record = h.record
    src = (h.root / "tests/bases.scene.js").read_text(encoding="utf-8")
    p = h.open("tests/bases.scene.js", stage3d="draft")
    n = len(p.starts) - 1
    h.check(n == 4, f"four scenes, one per base ({n})")
    report = {"scenes": []}

    # 1 · a lit face in the frame, per base
    for i in range(n):
        px = p.pixels(p.starts[i] + AT)
        guard = p.eval(record.GUARD_JS, True)
        probe = p.eval("Reel.real.probe()")
        sub = probe["subjects"][0]
        bad = record.frame_problems([guard], 100, 24, 100, True)
        h.check(not bad, f"scene {i + 1}: the frame guard passes the face ({guard}: {bad})")
        h.check(guard[3] == 0, f"scene {i + 1}: not one pixel carries the NaN mark ({guard[3]})")
        h.check(bool(sub.get("person")) != WANT[i][1] and sub.get("object") == WANT[i][0], f"scene {i + 1}: a {WANT[i][0]} ({sub.get('object')}, person {sub.get('person')})")
        h.check(bool(sub.get("stylized")) == WANT[i][1], f"scene {i + 1}: stylized is {WANT[i][1]} ({sub.get('stylized')})")
        eyes = [e for e in (sub.get("eyes") or []) if e.get("front", True)]
        if eyes:
            cx = sum(e["x"] for e in eyes) / len(eyes)
            cy = sum(e["y"] for e in eyes) / len(eyes)
            io = abs(eyes[0]["x"] - eyes[1]["x"]) if len(eyes) == 2 else 6 * eyes[0]["r"]
        else:  # the stylized body has no eye rig: a headshot frames its face in the middle of the frame
            cx, cy, io = 540.0, 820.0, 160.0
        h.check(eyes or WANT[i][1], f"scene {i + 1}: the probe finds the eyes ({len(eyes)})")
        h.check(120 < cx < 960 and 200 < cy < 1500, f"scene {i + 1}: the face is in the frame ({cx:.0f}, {cy:.0f})")
        x0, x1, y0, y1 = int(cx - io), int(cx + io), int(cy - 0.4 * io), int(cy + 1.8 * io)
        face = px[max(0, y0):y1, max(0, x0):x1, :3].astype("float32")
        lum = float((0.2126 * face[..., 0] + 0.7152 * face[..., 1] + 0.0722 * face[..., 2]).mean()) if face.size else 0.0
        h.check(lum > 50, f"scene {i + 1}: the face is lit (mean luma {lum:.0f})")
        if WANT[i][1]:
            h.check(not sub.get("complexion"), f"scene {i + 1}: the stylized face has no complexion ({sub.get('complexion')})")
        report["scenes"].append({"guard": guard, "eyes": len(eyes), "faceLuma": round(lum, 1), "stylized": bool(sub.get("stylized"))})
        p.image(p.starts[i] + AT).resize((540, 960)).save(h.out(f"scene{i + 1}.png"))

    # 2 · the same frames in any order and in a page built again
    fwd = frames(p, range(n))
    back = frames(p, reversed(range(n)))
    h.check(fwd == back, f"forwards and backwards the same frames: {[i + 1 for i in range(n) if fwd[i] != back[i]]} differ")
    q = h.open("tests/bases.scene.js", stage3d="draft")
    again = frames(q, range(n))
    h.check(again == fwd, f"a page built again draws the same frames: {[i + 1 for i in range(n) if again[i] != fwd[i]]} differ")
    report["hashes"] = fwd

    # 3 · isolation: change scene 2 only
    old = "head('man', { base: 'makehuman' }),"
    h.check(src.count(old) == 1, "the fixture has its MakeHuman man to change")
    v = h.open(h.scene(src.replace(old, "head('man', { base: 'makehuman', tone: 'brown' }),"), "bases_variant"), stage3d="draft")
    var = frames(v, range(n))
    same = [i + 1 for i in range(n) if var[i] == fwd[i]]
    h.check(same == [1, 3, 4], f"changing scene 2 changes scene 2's frame only: scenes {same} unchanged")
    fp_a = p.eval(record.FINGERPRINT_JS)["scenes"]
    fp_b = v.eval(record.FINGERPRINT_JS)["scenes"]
    moved = [i + 1 for i in range(n) if fp_a[i] != fp_b[i]]
    h.check(moved == [2, 3], f"the record re-renders scene 2 and the scene its cut leads into, nothing else: fingerprints of {moved} moved")
    report["isolation"] = {"unchanged": same, "fingerprintsMoved": moved}

    # 4 · a NaN in the light is marked and caught (a page of its own: the materials are changed for good)
    m = h.open("tests/bases.scene.js", stage3d="draft")
    m.pixels(m.starts[0] + AT)
    hit = m.eval(NAN_JS)
    m.pixels(m.starts[0] + AT + 0.1)
    g = m.eval(record.GUARD_JS, True)
    bad = record.frame_problems([g], 100, 24, 100, True)
    h.check(hit > 0 and g[3] > 10000, f"a NaN in {hit} materials comes out as the NaN mark on {g[3]} pixels")
    h.check([b[1] for b in bad] == ["nan"], f"the guard calls the frame broken by a NaN: {bad}")
    report["nan"] = {"materials": hit, "marked": g[3]}
    h.out("report.json").write_text(json.dumps(report, indent=1))
