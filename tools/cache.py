#!/usr/bin/env python3
"""
cache.py — `reely cache`: the scene cache of a record (out/<name>/.record/, `--proxy`: .proxy/) as a file that travels.

    reely cache ls videos/ice.scene.js                         the cached segments: scene, fingerprint, size
    reely cache export videos/ice.scene.js --out ice-2.tar     every cached segment with its fingerprint, as one tar
    reely cache export videos/ice.scene.js --out x.tar --scenes 3,7-8   …only these scenes
    reely cache import videos/ice.scene.js ice-1.tar ice-3.tar  into this machine's cache (the next record reuses what matches)

A bundle is an uncompressed tar (the segments are H.264 already): reely-cache.json (format reely-cache/1, the record's
settings, and per segment its scene, fingerprint and sha256) and the segments. An import checks every sha256; the record
afterwards checks every fingerprint against the build and renders what does not match — `reely render … --merge` does
the same strictly (it renders nothing, and fails on a scene no shard brought). The scene file is used for its name only
(out/<name>/); a folder (out/<name>/ or a cache folder) works too, and so does `--cache-dir` as in record.py.
See tools/shard.py for the plan.
"""
import argparse
import sys
from pathlib import Path

HELP = "the scene cache as a file: `export x.scene.js --out f.tar`, `import x.scene.js f.tar …`, `ls` (shards of `reely render --shard K/N`)"

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tools import shard  # noqa: E402


def cache_dir(target, proxy, cache_dir=None, name=None):
    """The cache folder for a scene file / out folder / explicit --cache-dir."""
    if cache_dir:
        return Path(cache_dir)
    p = Path(target)
    if p.is_dir():
        return shard.work_dir_of(p, proxy) or p / (".proxy" if proxy else ".record")
    if p.suffix == ".html":
        return p.parent / (".proxy" if proxy else ".record")
    stem = name or (p.name[:-len(".scene.js")] if p.name.endswith(".scene.js") else p.stem)
    return ROOT / "out" / stem / (".proxy" if proxy else ".record")


def scenes_arg(spec):
    import record
    return set(record.parse_scenes(spec, 10 ** 6)) if spec else None


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely cache", description="The scene cache of a record as a file (see tools/cache.py).")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for cmd, text in (("ls", "list the cached segments"), ("export", "write the cached segments into one tar"), ("import", "take segments from tars or folders into this cache")):
        p = sub.add_parser(cmd, help=text)
        p.add_argument("target", help="a *.scene.js file, out/<name>/ or a cache folder")
        p.add_argument("--proxy", action="store_true", help="the proxy's cache (.proxy/) instead of the full record's (.record/)")
        p.add_argument("--cache-dir", help="the cache folder (as record.py --cache-dir)")
        p.add_argument("--name", help="the output folder name, when the record used --name")
        if cmd == "export":
            p.add_argument("--out", required=True, help="the tar to write")
            p.add_argument("--scenes", help="only these scenes, e.g. 3,7-8")
        if cmd == "import":
            p.add_argument("sources", nargs="+", help="tars of `reely cache export`, or other machines' out/<name>/ or cache folders")
    a = ap.parse_args(argv)
    work = cache_dir(a.target, a.proxy, a.cache_dir, a.name)
    if a.cmd == "ls":
        rows = shard.cached(work)
        print(f"{work}: {len(rows)} cached segment(s)")
        for e in rows:
            print(f"  scene {e['index'] + 1:3d}  {e['key'][:16]}…  {e['path'].stat().st_size / 1e6:7.2f} MB")
        return 0
    if a.cmd == "export":
        if not (work / "manifest.json").is_file():
            print(f"✗ no scene cache at {work} — record first (reely render …, or a shard: --shard K/N)", file=sys.stderr)
            return 1
        index = shard.export(work, a.out, video=work.parent.name, proxy=a.proxy, scenes=scenes_arg(a.scenes))
        size = sum(e["bytes"] for e in index["entries"])
        print(f"✓ {a.out}: {len(index['entries'])} segment(s) — scenes {', '.join(str(e['index'] + 1) for e in index['entries']) or 'none'} · {size / 1e6:.1f} MB" + (" + the bounced soundtrack" if index.get("audio") else ""))
        return 0 if index["entries"] else 1
    try:
        taken = shard.merge(work, a.sources, None, a.proxy)
    except ValueError as e:
        print(f"✗ {e}", file=sys.stderr)
        return 1
    segs = sorted(k for k in taken if k != "audio")
    print(f"✓ {len(segs)} segment(s) into {work}: scenes {', '.join(str(k + 1) for k in segs) or 'none'}" + (" · and a bounced soundtrack" if "audio" in taken else ""))
    print("  the next `reely render` reuses each one whose fingerprint matches the build (`--merge` instead: strictly, nothing rendered)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
