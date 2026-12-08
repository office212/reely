#!/usr/bin/env python3
"""
shard.py — `reely shard plan x.scene.js --n N`: which scenes each of N machines renders, and the scene cache that carries
their work back (`reely cache …`, `reely render … --shard K/N | --merge …`).

    reely shard plan videos/ice.scene.js --n 3               the assignment: scenes per shard, frames, estimated cost
    reely shard plan videos/ice.scene.js --n 3 --costs out/ice/render.latest.json   …balanced by measured seconds instead
    reely render videos/ice.scene.js --shard 2/3             machine 2 renders its scenes into the scene cache, assembles nothing
    reely cache export videos/ice.scene.js --out ice-2.tar   that machine's cached segments as one file
    reely render videos/ice.scene.js --merge ice-1.tar ice-2.tar ice-3.tar   the mp4 from the cached segments, no frame rendered

The plan is a pure function of the build (every scene's frame count) and the scene file (what each shot shows) — or of a
costs file every machine is handed — so each machine works out the same assignment for itself, with nothing to share
but the repository. Scenes are dealt longest-processing-time first: the most expensive scene onto the shard with the
least work so far (ties: the lower scene, the lower shard).

The cost of a scene is its frames × a weight per frame: a 2D style 40 (ms, roughly; only the ratios matter), the GPU
styles three3d / space 300, a realistic shot 600 plus each subject its sentence or object names (a person 1500–2600, an
animal 600–2400: CLAUDE.md's cost table; a subject written as an expression counts 1500). `--costs` takes the
render.latest.json (or shard.latest.json) of an earlier record instead: the seconds each scene took, scaled to its frames.

A segment of the scene cache (out/<name>/.record/seg_NN.mp4, its fingerprint in manifest.json — record.py) is the same
file whichever machine rendered it, given the same repository, the same ffmpeg and the same number of CPUs for x264 (its
threads shape the bitstream, never the decoded frames). A merge takes a segment only when its fingerprint is the one
this build gives the scene, so a shard rendered from another revision is refused, scene by scene.
"""
import argparse
import hashlib
import io
import json
import os
import re
import shutil
import sys
import tarfile
from pathlib import Path

HELP = "split a record across machines: `plan x.scene.js --n N` prints the scenes each shard renders (reely render --shard K/N, then --merge)"

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

BUNDLE = "reely-cache/1"
BUNDLE_INDEX = "reely-cache.json"
WEIGHT_2D, WEIGHT_GPU, WEIGHT_REAL = 40, 300, 600
GPU_ONLY = ("three3d", "space")
# ms a frame a subject adds to a realistic shot (CLAUDE.md "Cost", full quality, rounded): only the ratios matter
SUBJECT_COST = {"woman": 2600, "child": 2500, "horse": 2400, "man": 1600, "elder": 1500, "face": 1600, "chick": 1300, "bear": 1200,
                "cat": 1100, "dog": 1000, "penguin": 700, "hand": 600, "brain": 500, "bird": 500, "eye": 400, "fish": 300, "egg": 200,
                "star": 150, "orb": 100, "sphere": 80, "cube": 80, "boulder": 120, "iceberg": 150}
SUBJECT_EXPR = 1500  # a subject the text does not name (a variable, a generated crowd)


def parse_shard(spec):
    """'2/4' → (2, 4); ValueError with the form that works."""
    m = re.fullmatch(r"\s*(\d+)\s*/\s*(\d+)\s*", str(spec or ""))
    if not m or not 1 <= int(m.group(1)) <= int(m.group(2)):
        raise ValueError(f"--shard takes K/N with 1 ≤ K ≤ N, e.g. 2/4 (got {spec!r})")
    return int(m.group(1)), int(m.group(2))


# ══════════════════════════ costs ═══════════════════════════════════════════
def scene_weights(src, style, n_scenes):
    """The weight per frame of every scene from the scene file's text (see the module doc). [WEIGHT_2D] * n without a text."""
    if style in GPU_ONLY:
        return [WEIGHT_GPU] * n_scenes
    if style != "realistic":
        return [WEIGHT_2D] * n_scenes
    from tools import _scenesrc as ss
    out = [WEIGHT_REAL] * n_scenes
    try:
        arr, _ = ss.scenes_array(src or "")
    except ss.SourceError:
        arr = None
    if arr is None:
        return out
    items = [it for it in arr.items if it.kind != "spread"]
    if len(items) != len(arr.items):  # a spread: the text cannot say which element is which scene
        return out
    for i, it in enumerate(items[:n_scenes]):
        text, extra = src[it.start:it.end], 0
        if it.kind == "object":
            shot = ss._get(it, ["shot"])
            if shot is None:
                continue
            text = src[shot.start:shot.end]
            subj = ss._get(shot, ["subject"]) if shot.kind == "object" else None
            if subj is not None:
                text = src[subj.start:subj.end]  # an object shot: what stands in front of the lens, not its focus track
                if subj.kind == "expr":
                    extra += SUBJECT_EXPR
        text = re.sub(r"@[\w#.+-]+", " ", re.sub(r"//[^\n]*", "", text))  # comments and word anchors name no subject
        words = re.findall(r"[a-z]+", text.lower())
        out[i] = WEIGHT_REAL + extra + sum(SUBJECT_COST.get(w, 0) for w in words)
    return out


def measured_costs(reports, frames):
    """Per-scene cost from render.latest.json / shard.latest.json files: ms a frame measured (the median where a scene is not) × frames. None when nothing was measured."""
    per = {}
    for path in reports:
        rep = json.loads(Path(path).read_text(encoding="utf-8"))
        for row in rep.get("scenes") or []:
            if row.get("seconds") and row.get("frames"):
                per[int(row["scene"]) - 1] = row["seconds"] * 1000 / row["frames"]
    if not per:
        return None
    vals = sorted(per.values())
    median = vals[len(vals) // 2]
    return [round(per.get(i, median) * n, 3) for i, n in enumerate(frames)]


def estimated_costs(frames, weights):
    return [n * w for n, w in zip(frames, weights)]


def plan(costs, n):
    """Longest processing time first → n lists of 0-based scene indices (each sorted), deterministic."""
    if n < 1:
        raise ValueError("a plan needs at least one shard")
    loads, shards = [0.0] * n, [[] for _ in range(n)]
    for s in sorted(range(len(costs)), key=lambda s: (-costs[s], s)):
        k = min(range(n), key=lambda k: (loads[k], k))
        shards[k].append(s)
        loads[k] += costs[s]
    return [sorted(x) for x in shards]


def video_plan(html, src_text, fps, n, reports=None):
    """→ {frames, costs, weights, measured, shards} for a built page (record.read_format) and its scene file's text."""
    import record
    meta = record.read_meta(html)
    n_scenes, starts = record.read_format(html)
    bounds = [round(t * fps) for t in starts]
    frames = [bounds[k + 1] - bounds[k] for k in range(n_scenes)]
    weights = scene_weights(src_text, meta.get("style"), n_scenes)
    costs = measured_costs(reports, frames) if reports else None
    measured = costs is not None
    if costs is None:
        costs = estimated_costs(frames, weights)
    return {"frames": frames, "weights": weights, "costs": costs, "measured": measured, "shards": plan(costs, n), "style": meta.get("style")}


# ══════════════════════════ the scene cache ═════════════════════════════════
def read_manifest(work):
    try:
        return json.loads((Path(work) / "manifest.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def write_manifest(work, manifest):
    p = Path(work) / "manifest.json"
    tmp = p.with_name("manifest.tmp.json")
    tmp.write_text(json.dumps(manifest), encoding="utf-8")
    os.replace(tmp, p)


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def cached(work):
    """The segments of a scene cache that carry a fingerprint → [{index, key, path}]."""
    work = Path(work)
    keys = read_manifest(work).get("keys") or {}
    out = []
    for k, key in sorted(keys.items(), key=lambda kv: int(kv[0])):
        seg = work / f"seg_{int(k):02d}.mp4"
        if seg.is_file():
            out.append({"index": int(k), "key": key, "path": seg})
    return out


def work_dir_of(path, proxy=False):
    """A scene cache from what a person hands over: the cache folder itself, out/<name>/, or None."""
    p = Path(path)
    if (p / "manifest.json").is_file():
        return p
    sub = p / (".proxy" if proxy else ".record")
    if (sub / "manifest.json").is_file():
        return sub
    return None


def cached_audio(work):
    """The bounced soundtrack of a scene cache, when its hash still matches → {page, sha256, wav, json} or None."""
    work = Path(work)
    sound = read_manifest(work).get("audio") or {}
    wav, js = work / "audio.wav", work / "audio.json"
    if sound.get("page") and wav.is_file() and js.is_file() and sha256(wav) == sound.get("sha256"):
        return {"page": sound["page"], "sha256": sound["sha256"], "wav": wav, "json": js}
    return None


def export(work, out, video=None, proxy=False, scenes=None):
    """
    The cached segments of `work` (those with a fingerprint; `scenes`: only these 0-based indices) and its bounced
    soundtrack (with the page it belongs to) → a tar at `out`. → its index.
    """
    work, out = Path(work), Path(out)
    man = read_manifest(work)
    entries = [e for e in cached(work) if scenes is None or e["index"] in scenes]
    sound = cached_audio(work)
    index = {"format": BUNDLE, "video": video, "proxy": bool(proxy), "settings": man.get("settings"), "page": man.get("page"), "entries": [],
             "audio": {"page": sound["page"], "sha256": sound["sha256"], "file": "audio.wav", "stats": "audio.json"} if sound else None}
    for e in entries:
        index["entries"].append({"index": e["index"], "key": e["key"], "file": f"seg_{e['index']:02d}.{e['key'][:12]}.mp4",
                                 "bytes": e["path"].stat().st_size, "sha256": sha256(e["path"])})
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_name(out.name + ".tmp")
    with tarfile.open(tmp, "w") as tar:
        data = json.dumps(index, indent=1).encode("utf-8")
        info = tarfile.TarInfo(BUNDLE_INDEX)
        info.size, info.mtime = len(data), 0
        tar.addfile(info, io.BytesIO(data))
        files = [(row["file"], e["path"]) for e, row in zip(entries, index["entries"])]
        if sound:
            files += [("audio.wav", sound["wav"]), ("audio.json", sound["json"])]
        for arc, path in files:
            info = tarfile.TarInfo(arc)
            info.size, info.mtime = Path(path).stat().st_size, 0
            with open(path, "rb") as f:
                tar.addfile(info, f)
    os.replace(tmp, out)
    return index


class Source:
    """A shard's cached segments, from a cache folder, an out/<name>/ folder or an exported tar: offers[index] → [(key, reader)]."""

    def __init__(self, path, proxy=False):
        self.path, self.tar, self.offers, self.meta, self.audio = Path(path), None, {}, {}, None
        if self.path.is_file():
            try:
                self.tar = tarfile.open(self.path, "r")
                index = json.loads(self.tar.extractfile(BUNDLE_INDEX).read().decode("utf-8"))
            except (tarfile.TarError, KeyError, ValueError, OSError) as e:
                raise ValueError(f"{path}: not a scene-cache bundle of `reely cache export` ({e})") from None
            if index.get("format") != BUNDLE:
                raise ValueError(f"{path}: format {index.get('format')!r}, expected {BUNDLE}")
            if bool(index.get("proxy")) != bool(proxy):
                raise ValueError(f"{path}: holds {'proxy' if index.get('proxy') else 'full-size'} segments, this is a {'proxy' if proxy else 'full'} record")
            self.meta = index
            self.audio = index.get("audio") or None
            for row in index["entries"]:
                self.offers.setdefault(int(row["index"]), []).append((row["key"], row))
        else:
            work = work_dir_of(self.path, proxy)
            if work is None:
                raise ValueError(f"{path}: no scene cache there (a folder with manifest.json, out/<name>/ with {'.proxy' if proxy else '.record'}/, or a tar of `reely cache export`)")
            self.meta = read_manifest(work)
            self.audio = cached_audio(work)
            for e in cached(work):
                self.offers.setdefault(e["index"], []).append((e["key"], e))

    def copy(self, offer, dst):
        """Write one offered segment to dst (temp name, then rename); a bundle's is checked against its sha256."""
        tmp = Path(dst).with_name(Path(dst).stem + ".tmp.mp4")
        if self.tar is not None:
            src = self.tar.extractfile(offer["file"])
            with open(tmp, "wb") as f:
                shutil.copyfileobj(src, f)
            if sha256(tmp) != offer["sha256"]:
                tmp.unlink(missing_ok=True)
                raise ValueError(f"{self.path}: {offer['file']} does not match its sha256 — the bundle is damaged")
        else:
            shutil.copyfile(offer["path"], tmp)
        os.replace(tmp, dst)

    def copy_audio(self, work):
        """The offered soundtrack into the cache folder `work` (checked against its sha256) → the manifest's audio entry."""
        work = Path(work)
        wav, js = work / "audio.wav", work / "audio.json"
        if self.tar is not None:
            for arc, dst in ((self.audio["file"], wav), (self.audio["stats"], js)):
                tmp = dst.with_name(dst.stem + ".tmp" + dst.suffix)
                with open(tmp, "wb") as f:
                    shutil.copyfileobj(self.tar.extractfile(arc), f)
                os.replace(tmp, dst)
        else:
            shutil.copyfile(self.audio["wav"], wav)
            shutil.copyfile(self.audio["json"], js)
        if sha256(wav) != self.audio["sha256"]:
            wav.unlink(missing_ok=True)
            raise ValueError(f"{self.path}: its soundtrack does not match its sha256 — the bundle is damaged")
        return {"page": self.audio["page"], "sha256": self.audio["sha256"]}

    def close(self):
        if self.tar is not None:
            self.tar.close()


def merge(work, paths, keys=None, proxy=False, page=None):
    """
    Bring the segments of other shards into the scene cache `work`. With `keys` (this build's fingerprint per scene) a
    segment is taken only for the scene whose fingerprint it carries; without, every offered segment is taken (a later
    source wins a scene two of them offer with different fingerprints; the render checks them against the build).
    The soundtrack: with `page` (this build's page hash) the first bounce made from that page, unless the cache has one;
    without, the first one offered when the cache has none (the render checks its page).
    → {index: source path} of what was taken (and "audio": source path). ValueError on a source that cannot be read.
    """
    work = Path(work)
    work.mkdir(parents=True, exist_ok=True)
    man = read_manifest(work)
    have = man.setdefault("keys", {})
    taken = {}
    sources = [Source(p, proxy) for p in paths]
    try:
        for src in sources:
            for idx, offers in sorted(src.offers.items()):
                for key, offer in offers:
                    if keys is not None and (idx >= len(keys) or keys[idx] != key):
                        continue
                    dst = work / f"seg_{idx:02d}.mp4"
                    if have.get(str(idx)) == key and dst.is_file():
                        taken.setdefault(idx, str(src.path))
                        continue
                    src.copy(offer, dst)
                    have[str(idx)] = key
                    taken[idx] = str(src.path)
            for k in ("settings", "page"):
                if not man.get(k) and src.meta.get(k):
                    man[k] = src.meta[k]
        here = cached_audio(work)
        if not (here and (page is None or here["page"] == page)):
            for src in sources:
                if src.audio and (page is None or src.audio["page"] == page):
                    man["audio"] = src.copy_audio(work)
                    taken["audio"] = str(src.path)
                    break
    finally:
        for src in sources:
            src.close()
    write_manifest(work, man)
    return taken


# ══════════════════════════ reely shard plan ════════════════════════════════
def print_plan(name, p, n, fps, say=print):
    total = sum(p["costs"]) or 1
    unit = "seconds, measured" if p["measured"] else "≈ seconds of one CPU, estimated"
    say(f"{name}: {len(p['frames'])} scenes, {sum(p['frames'])} frames @ {fps} fps over {n} shard(s) — balanced by {'measured seconds' if p['measured'] else 'estimated cost (frames × weight a frame)'}")
    for k, scenes in enumerate(p["shards"]):
        load = sum(p["costs"][s] for s in scenes)
        frames = sum(p["frames"][s] for s in scenes)
        row = ", ".join(str(s + 1) for s in scenes) or "—"
        say(f"  shard {k + 1}/{n}  scenes {row:<28} {frames:5d} frames  {100 * load / total:5.1f} % of the work")
    say(f"  per scene ({unit}): " + "  ".join(f"{s + 1}:{p['costs'][s] / 1000:.1f}" for s in range(len(p["costs"]))))


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely shard", description="Split a record across machines (see the module doc: tools/shard.py).")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("plan", help="print which scenes each of N shards renders")
    p.add_argument("scene", help="a *.scene.js file (built first) or a built index.html")
    p.add_argument("--n", type=int, required=True, help="the number of shards (machines)")
    p.add_argument("--fps", type=int, default=24)
    p.add_argument("--costs", action="append", default=[], help="render.latest.json / shard.latest.json of an earlier record: balance by measured seconds (repeatable)")
    p.add_argument("--json", action="store_true")
    p.add_argument("--style")
    p.add_argument("--palette")
    a = ap.parse_args(argv)
    if a.n < 1:
        print("✗ --n must be at least 1", file=sys.stderr)
        return 2
    import build as builder
    src = Path(a.scene)
    if not src.is_file():
        print(f"✗ not found: {src}", file=sys.stderr)
        return 2
    text = None
    if src.suffix == ".js":
        try:
            html = builder.build(src, a.style, palette_override=a.palette, quiet=True)
        except builder.BuildError as e:
            builder.die(e.args[0])
        text = src.read_text(encoding="utf-8")
    else:
        html = src.resolve()
    p = video_plan(html, text, a.fps, a.n, a.costs or None)
    if a.json:
        print(json.dumps({"video": html.parent.name, "n": a.n, "fps": a.fps, **p}, indent=1))
        return 0
    print_plan(html.parent.name, p, a.n, a.fps)
    print(f"\n  on machine K:   ./reely render {a.scene} --shard K/{a.n}  &&  ./reely cache export {a.scene} --out {html.parent.name}-K.tar")
    print(f"  then, on one:   ./reely render {a.scene} --merge {' '.join(f'{html.parent.name}-{k + 1}.tar' for k in range(a.n))}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
