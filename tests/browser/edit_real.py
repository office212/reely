"""
Stage 20 of PROGRAM.md on tests/edit_real.scene.js: the edit inside a scene on the realistic camera (modules/edit.js,
styles/realistic.js). Coverage cuts between a wide and a close angle of the same world (the camera nearer, the subject
larger); a punch-in is a longer lens from where the camera stands (×1.2, the camera does not move); an insert renders
another shot's own world while the narration runs on, and the scene comes back after it. Drawn at the preview tier.
"""
import numpy as np


def run(h):
    p = h.open("tests/edit_real.scene.js", stage3d="preview")
    S = list(p.starts)
    plan = p.eval("() => [Reel.edit.plan(0), Reel.edit.plan(1)]")
    sh = plan[0]["shots"]
    h.check(len(sh) >= 2 and [s["angle"] for s in sh[:2]] == [0, 1], f"scene 1 alternates its angles: {sh}")
    if len(sh) < 2:
        return

    def probe(T):
        p.pixels(T)
        return p.eval("() => Reel.real.probe()")

    # 1 · the angles: the close angle stands nearer to the boulder than the wide one, with the same lens
    wide = probe(S[0] + (sh[0]["from"] + sh[0]["to"]) / 2)
    close = probe(S[0] + (sh[1]["from"] + sh[1]["to"]) / 2)
    h.check(wide["edit"] and wide["edit"]["angle"] == 0 and close["edit"]["angle"] == 1, f"the probe names the angle: {wide['edit']} {close['edit']}")
    dw = np.linalg.norm(np.array(wide["camera"]["pos"]))
    dc = np.linalg.norm(np.array(close["camera"]["pos"]))
    bw, bc = wide["subjects"][0]["box"], close["subjects"][0]["box"]
    h.check(bc["h"] > bw["h"] * 1.8, f"the close angle frames the boulder larger: {bw['h']:.0f} → {bc['h']:.0f} px")
    h.check(dc < dw, f"…from nearer: {dw:.2f} → {dc:.2f} m from the origin")

    # 2 · the punch: a longer lens, the camera where it was (a jump, not a dolly)
    q = plan[0]["punches"]
    h.check(len(q) >= 1 and q[0]["word"] == "ancient", f"scene 1 punches on its starred word: {q}")
    if q:
        T = S[0] + q[0]["t"]
        a, b = probe(T - 0.06), probe(T + 0.03)
        h.near(b["lens"] / a["lens"], q[0]["zoom"], 1e-3, "the punch is a longer lens by its zoom")
        moved = np.linalg.norm(np.array(a["camera"]["pos"]) - np.array(b["camera"]["pos"]))
        h.check(moved < 0.02 * np.linalg.norm(np.array(a["camera"]["pos"])), f"the camera stays where it is: {moved:.4f} m")
        h.check(b["edit"]["id"] != a["edit"]["id"], "a new piece of the edit")

    # 3 · the insert: the iceberg's own world, then the orb's scene again
    ins = plan[1]["inserts"]
    h.check(len(ins) == 1 and ins[0]["kind"] == "shot" and ins[0]["label"] == "iceberg", f"scene 2's insert: {ins}")
    if ins:
        mid = S[1] + (ins[0]["from"] + ins[0]["to"]) / 2
        x = probe(mid)
        h.check(x["insert"] == {"scene": 1}, f"the probe says the frame is scene 2's insert: {x.get('insert')}")
        h.check([s.get("name") or s.get("object") for s in x["subjects"]][:1] == ["iceberg"], f"…and shows the iceberg: {[s.get('name') or s.get('object') for s in x['subjects']]}")
        back = probe(S[1] + ins[0]["to"] + 0.4)
        h.check(back["insert"] is None and (back["subjects"][0].get("name") or back["subjects"][0].get("object")) == "orb", "after it, the orb's scene again")
        h.check(p.eval(f"() => player.layout({mid}).items.filter(x => x.kind === 'caption').length") >= 1, "the captions run on over the cutaway")
        h.equal(p.hash(mid), p.hash(mid), "a frame of the cutaway is deterministic")
