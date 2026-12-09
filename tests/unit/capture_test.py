#!/usr/bin/env python3
"""
capture_test.py — record.py's capture path without a browser (part three: fast 2D records).

  CAPTURE_JS  run by node against a made-up stage canvas (frames whose changed rows are known) and the real FrameSink:
              whole frames and deltas (only the rows that changed), batches of 1, CAPTURE_BATCH and 3 — the frames the
              sink hands the encoder are the canvas's frames, byte for byte and in order; a delta sends the changed rows
              (merged over gaps of CAPTURE_MERGE rows) and no more
  FrameSink   a delta with no whole frame before it, rows out of the frame, a frame of another height and a body longer
              than the frames it announces are refused with nothing written
Plain script: exit code 0 = pass, one ✗ line per failure.
"""
import hashlib
import json
import struct
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))
import record  # noqa: E402

FAILED = []
W, H, COUNT, FIRST = 16, 40, 11, 3


def check(ok, what):
    if not ok:
        FAILED.append(what)
        print(f"✗ {what}")


def frame(k):
    """Frame k of the made-up video: a grey ground, rows 5–7 change every frame, rows 30–31 every third frame, the whole
    frame on frame 6 (a cut), and frame 10 is frame 9 again (a held picture: no row changes). The same function as
    FRAME_JS below."""
    k = 9 if k == 10 else k
    px = bytearray(W * H * 4)
    for y in range(H):
        for x in range(W):
            i = (y * W + x) * 4
            v = 40 + y
            if 5 <= y <= 7:
                v = (v + 7 * k + x) % 256
            if 30 <= y <= 31 and k % 3 == 0:
                v = (v + k) % 256
            if k >= 6:
                v = (v + 90) % 256
            px[i:i + 4] = bytes((v, (v * 3) % 256, 255 - v, 255))
    return bytes(px)


FRAME_JS = """function frame(k) {
  if (k === 10) k = 9;
  const px = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4; let v = 40 + y;
    if (y >= 5 && y <= 7) v = (v + 7 * k + x) % 256;
    if (y >= 30 && y <= 31 && k % 3 === 0) v = (v + k) % 256;
    if (k >= 6) v = (v + 90) % 256;
    px[i] = v; px[i + 1] = (v * 3) % 256; px[i + 2] = 255 - v; px[i + 3] = 255;
  }
  return px;
}"""


class Pipe:
    def __init__(self):
        self.data = bytearray()

    def write(self, b):
        self.data += b


def run_js(url, batch, delta):
    js = f"""const W = {W}, H = {H}, FPS = 10; let now = 0;
{FRAME_JS}
globalThis.window = {{ seek: t => {{ now = Math.round(t * FPS); }} }};
globalThis.document = {{ getElementById: () => ({{ width: W, height: H, getContext: () => ({{ getImageData: () => ({{ data: frame(now) }}) }}) }}) }};
const capture = {record.CAPTURE_JS};
capture([{FIRST}, {COUNT}, FPS, {json.dumps(url)}, W, H, false, {batch}, {json.dumps(delta)}])
  .then(seen => console.log(JSON.stringify(seen.length)), e => {{ console.log(JSON.stringify(String(e))); process.exitCode = 1; }});
"""
    r = subprocess.run(["node", "-e", js], capture_output=True, text=True, timeout=60)
    return r.returncode, (r.stdout.strip() or r.stderr.strip()[-300:])


def main():
    want = [frame(FIRST + k) for k in range(COUNT)]
    sink = record.FrameSink(lambda n: None, (W, H))
    full = COUNT * (16 + W * H * 4)
    for batch, delta in ((1, False), (record.CAPTURE_BATCH, False), (1, True), (record.CAPTURE_BATCH, True), (3, True)):
        pipe = Pipe()
        sink.begin(pipe, hashes=True)
        code, said = run_js(sink.url, batch, delta)
        tag = f"batch {batch}, {'delta' if delta else 'whole'}"
        check(code == 0 and said == str(COUNT), f"{tag}: the capture runs and the guard measures every frame ({code}: {said})")
        check(sink.error is None and sink.next == COUNT, f"{tag}: {sink.next} frames received ({sink.error})")
        check(bytes(pipe.data) == b"".join(want), f"{tag}: the bytes in the encoder's pipe are the canvas's frames, in order")
        check(sink.hashes == [hashlib.sha1(f).hexdigest() for f in want], f"{tag}: the hashes of the frames handed on")
        if not delta:
            check(sink.bytes == full, f"{tag}: whole frames send every byte ({sink.bytes} of {full})")
        else:
            # frame 3 (the first) and 6 (the cut) whole; rows 5–7 on every other frame; rows 30–31 too where this frame or the
            # one before is a multiple of 3 (4, 7, 9, 11, 12, 13) — 22 rows from the first run, more than CAPTURE_MERGE: two runs;
            # frame 10 holds frame 9: a header of no runs
            rows = 40 + 5 + 3 + 40 + 5 + 3 + 5 + 5 + 0 + 5 + 5
            heads = 8 * COUNT + 8 * (1 + 2 + 1 + 1 + 2 + 1 + 2 + 2 + 0 + 2 + 2)
            check(sink.bytes == heads + rows * W * 4, f"{tag}: only the changed rows travel ({sink.bytes} bytes, want {heads + rows * W * 4})")

    def post(body, n=1):
        try:
            with urllib.request.urlopen(urllib.request.Request(f"{sink.url}/0?n={n}", data=body, method="POST")) as r:
                return r.status
        except urllib.error.HTTPError as e:
            return e.code

    row = W * 4
    whole = struct.pack("<4i", H, 1, 0, H) + frame(0)
    for what, body, n in (("a delta with no whole frame before it", struct.pack("<4i", H, 1, 3, 5) + bytes(2 * row), 1),
                          ("a held frame with no whole frame before it", struct.pack("<2i", H, 0), 1),
                          ("rows out of the frame", whole + struct.pack("<4i", H, 1, 0, H + 2) + bytes((H + 2) * row), 2),
                          ("a frame of another height", struct.pack("<4i", H - 1, 1, 0, H - 1) + bytes((H - 1) * row), 1),
                          ("runs that are not in order", whole + struct.pack("<6i", H, 2, 9, 12, 3, 5) + bytes(5 * row), 2),
                          ("a body longer than its frames", whole + b"tail", 1)):
        pipe = Pipe()
        sink.begin(pipe)
        code = post(body, n)
        check(code == 500 and sink.error, f"{what}: refused ({code}, {sink.error})")
        check(len(pipe.data) <= W * H * 4 and sink.next <= 1, f"{what}: nothing past the whole frame written ({len(pipe.data)} bytes)")
    print("✗ capture" if FAILED else "✓ capture: CAPTURE_JS + FrameSink, whole and delta frames, byte for byte; bad bodies refused")
    sys.exit(1 if FAILED else 0)


if __name__ == "__main__":
    main()
