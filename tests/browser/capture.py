"""
record.py's capture path (part three: fast 2D records) hands the encoder exactly the canvas's pixels.

  batch     CAPTURE_JS sends the frames in batches, one POST in flight while the next batch is drawn, whole or as the
            rows changed since the frame before (delta): the frames the recorder hands on are, byte for byte and in
            order, the stage canvas read frame by frame (Player.pixels) — for a batch of 1, of CAPTURE_BATCH and of 5
            (a short last batch), whole and as deltas, across a cut; the deltas send less than whole frames
  guard     the frame guard measures every frame once, whatever the batch
  refuse    a recorder that refuses a frame stops the capture with its own words, no unhandled promise left in the page
  segment   capture_raw's H.264 segment is the bytes x264 makes of the reference frames written to a file — the encoder
            sees the same input; the segment decodes to the frame count
  header    a body the recorder cannot read (rows out of the frame, a delta with no whole frame before it) is refused
"""
import hashlib
import subprocess

SCENE = """//@title Capture
//@bg #f3ecdd
//@ui #2b3050
//@style flat
//@texture static
//@fonts default
//@music mood=calm key=D tempo=96 arp=off sub=off
//@durations 2, 2
(function () {
  'use strict';
  Reel.video({ captions: false, scenes: [
    { bg: 'warm', title: { text: 'One *frame*', at: 0 }, block: { type: 'figure', object: 'sun', at: 0.2 } },
    { bg: 'cool', title: 'Two', block: { type: 'counter', to: 40, dur: 0.6, at: 0 } },
  ] });
})();
"""

FPS = 24


class Hashing:
    def __init__(self):
        self.data = bytearray()

    def write(self, b):
        self.data += b

    def close(self):
        pass


def run(h):
    rec = h.record
    p = h.open(h.scene(SCENE, "capture"))
    w, hgt = p.width, p.height
    first, count = 40, 15  # 1.67 s … 2.25 s: the cut at 2 s is inside
    ref = [hashlib.sha1(p.pixels((first + k) / FPS).tobytes()).hexdigest() for k in range(count)]
    h.check(len(set(ref)) > count // 2, f"the reference frames move ({len(set(ref))} different of {count})")

    sink = rec.FrameSink(lambda n: None, (w, hgt))
    for batch, delta in ((1, False), (rec.CAPTURE_BATCH, False), (1, True), (rec.CAPTURE_BATCH, True), (5, True)):
        pipe = Hashing()
        sink.begin(pipe, hashes=True)
        seen = p.eval(rec.CAPTURE_JS, [first, count, FPS, sink.url, w, hgt, False, batch, delta])
        h.equal(sink.next, count, f"batch {batch} delta {delta}: frames received")
        h.check(sink.error is None, f"batch {batch} delta {delta}: the recorder found no problem ({sink.error})")
        h.equal(sink.hashes, ref, f"batch {batch} delta {delta}: the frames handed to the encoder are the canvas's, in order")
        fb = w * hgt * 4
        h.equal([hashlib.sha1(bytes(pipe.data[i * fb:(i + 1) * fb])).hexdigest() for i in range(count)], ref, f"batch {batch} delta {delta}: the bytes in the pipe")
        h.equal(len(seen), count, f"batch {batch} delta {delta}: the guard measured every frame once")
        full = count * (8 + 8 + w * hgt * 4)
        h.check(sink.bytes == full if not delta else sink.bytes < full * 0.8, f"batch {batch} delta {delta}: {sink.bytes} bytes sent ({100 * sink.bytes / full:.0f} % of whole frames)")

    class Refusing(Hashing):
        def write(self, b):
            raise OSError("closed")

    sink.begin(Refusing())
    try:
        p.eval(rec.CAPTURE_JS, [first, 9, FPS, sink.url, w, hgt, False, 4, True])
        h.check(False, "a refused frame stops the capture")
    except Exception as e:  # noqa: BLE001
        h.check("the recorder refused frame" in str(e) and "encoder stopped taking frames" in str(e), f"it says why: {str(e)[:300]}")
    p.errors[:] = [e for e in p.errors if "status of 500" not in e]  # the refusal above, logged by the page as a failed load

    # The segment: capture_raw end to end against x264 on the reference frames from a file.
    raw = h.tmp / "ref.rgba"
    with open(raw, "wb") as f:
        for k in range(count):
            f.write(p.pixels((first + k) / FPS).tobytes())
    want = h.tmp / "want.mp4"
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{w}x{hgt}", "-framerate", str(FPS),
                    "-i", str(raw), *rec.x264_args(FPS, 18, "medium"), str(want)], check=True)
    seg = h.tmp / "seg_00.mp4"
    seen = rec.capture_raw(p.page, rec.FrameSink(lambda n: None, (w, hgt)), first, count, seg, FPS, 18, "medium", (w, hgt), False)
    h.equal(len(seen), count, "capture_raw: guard measurements")
    h.check(seg.is_file() and seg.read_bytes() == want.read_bytes(), "capture_raw's segment is x264's encode of the reference frames, byte for byte")
    n = subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", str(seg)],
                       capture_output=True, text=True).stdout.strip()
    h.equal(n, str(count), "the segment's frame count")

    # A body the recorder cannot read is refused, never written.
    import struct
    import urllib.error
    import urllib.request

    def post(body, at=0, n=1):
        try:
            with urllib.request.urlopen(urllib.request.Request(f"{sink.url}/{at}?n={n}", data=body, method="POST")) as r:
                return r.status, ""
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode("utf-8", "replace")

    row = w * 4
    for what, body in (("a delta with no whole frame before it", struct.pack("<4i", hgt, 1, 3, 5) + bytes(2 * row)),
                       ("rows out of the frame", struct.pack("<4i", hgt, 1, 0, hgt + 2) + bytes((hgt + 2) * row)),
                       ("a frame of another height", struct.pack("<4i", hgt - 1, 1, 0, hgt - 1) + bytes((hgt - 1) * row))):
        pipe = Hashing()
        sink.begin(pipe)
        code, said = post(body)
        h.check(code == 500 and not pipe.data and sink.next == 0, f"{what}: refused, nothing written ({code} {said[:120]})")
