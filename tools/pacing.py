"""
pacing.py — blocks whose items land late in their scene. A block made of items (a flow's steps, a timeline's events, a
cutaway's layers, a graph's bars, a comparison's sides) is a picture the viewer reads whole only once its last item is
in: an item that lands after LATE_AFTER (70 %) of its scene leaves the full picture on screen for a moment before the
cut. blocks.js lands untimed items by 55 % on its own (`Reel.blocks.LAND_BY`); what is left late is an item the scene
file times itself (`at: '@word'` on a word said late). `reely check` (sheet.py) and `reely judge` print it as a warning
— never an error, never a point of the score.

    LATE_JS                        the page's items, read in the built page (Reel.blocks.itemLands)
    findings(rows, after=0.70)     → [{scene, block, type, item, label, lands, share, dur, message}]
"""

LATE_AFTER = 0.70

LATE_JS = """() => {
  const B = Reel.blocks, out = [];
  if (!B || typeof B.itemLands !== 'function') return out;
  (player.scenes || []).forEach((sc, i) => (sc.blocks || []).forEach((spec, j) => {
    let L = [], items = [];
    try { L = B.itemLands(sc, spec); items = (B.types[spec.type].items && B.types[spec.type].items(spec)) || []; } catch (e) { return; }
    L.forEach(x => { const it = items[x.item - 1] || {};
      out.push({ scene: i + 1, block: j + 1, type: spec.type, item: x.item, label: x.label, start: +x.start.toFixed(3), lands: +x.lands.toFixed(3), share: +x.share.toFixed(4),
                 dur: +sc.dur.toFixed(3), own: it.at != null || it.land != null }); });
  }));
  return out;
}"""

ORD = {1: "1st", 2: "2nd", 3: "3rd"}


def findings(rows, after=LATE_AFTER):
    """The items of `rows` (LATE_JS) that land after `after` of their scene, each with its warning line."""
    out = []
    for r in rows or []:
        if r.get("share") is None or r["share"] <= after + 1e-9:
            continue
        nth = ORD.get(r["item"], f"{r['item']}th")
        what = f"“{r['label']}”" if r.get("label") else f"its {nth} item"
        msg = (f"scene {r['scene']}: the {r['type']}'s {nth} item {what} lands at {r['share'] * 100:.0f} % of the scene ({r['lands']:.2f} of {r['dur']:.2f} s) — "
               f"the whole picture is on screen only {r['dur'] - r['lands']:.1f} s before the cut: "
               + ("time it on an earlier word (`land: '@word'` on a word said before 55 %), or drop its own `at` so it is paced by the block"
                  if r.get("own") else "give the scene more time after it (`tail`), or fewer items"))
        out.append(dict(r, nth=nth, message=msg))
    return out
