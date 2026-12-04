#!/usr/bin/env python3
"""tools/bake_scan.py — the pure parts: the UV rasteriser, the frequency split, the similarity fit, the grid
nearest-neighbour search, the triangle frames and the .glb writer / reader round trip."""
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import bake_scan as B  # noqa: E402

bad = 0
n = 0


def check(ok, what):
    global bad, n
    n += 1
    if not ok:
        bad += 1
        print(f"✗ {what}")


# ── the rasteriser ──────────────────────────────────────────────────────────
# two triangles that tile the unit square cover every texel exactly once, and the barycentrics rebuild each texel's uv
quad = np.array([[[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 1], [0, 1]]], dtype=float)
tri, bary = B.raster_uv(quad, 16)
check((tri >= 0).all(), "the square's two triangles cover every texel")
uv = np.einsum("hwk,hwkc->hwc", bary.astype(float), quad[np.maximum(tri, 0)])
ys, xs = np.mgrid[0:16, 0:16]
check(np.allclose(uv[..., 0], (xs + 0.5) / 16, atol=1e-6), "u of a texel is its column's centre")
check(np.allclose(uv[..., 1], 1 - (ys + 0.5) / 16, atol=1e-6), "v of a texel is its row's centre, v up (OBJ)")
tri_d, bary_d = B.raster_uv(quad, 16, v_up=False)
uv_d = np.einsum("hwk,hwkc->hwc", bary_d.astype(float), quad[np.maximum(tri_d, 0)])
check(np.allclose(uv_d[..., 1], (ys + 0.5) / 16, atol=1e-6), "v down (glTF): v of a texel is its row's centre")
check(np.allclose(bary.sum(-1), 1, atol=1e-6) and (bary >= -1e-6).all(), "barycentrics are convex weights")
# a small triangle covers only the texels whose centres it contains
small = np.array([[[0.1, 0.1], [0.4, 0.1], [0.1, 0.4]]])
t, _ = B.raster_uv(small, 20, v_up=False)
cov = t >= 0
cx, cy = (np.arange(20) + 0.5) / 20, (np.arange(20) + 0.5) / 20
X, Y = np.meshgrid(cx, cy)
want = (X >= 0.1) & (Y >= 0.1) & (X + Y <= 0.5 + 1e-9)
check((cov == want).all(), f"a small triangle covers exactly its texels ({int(cov.sum())} vs {int(want.sum())})")
check((B.raster_uv(np.array([[[0.2, 0.2], [0.5, 0.5], [0.8, 0.8]]]), 8)[0] < 0).all(), "a degenerate triangle covers nothing")
# interp: per-corner values follow the barycentrics
vals = np.array([[0.0], [1.0], [2.0], [3.0]])
faces = np.array([[0, 1, 2], [0, 2, 3]])
out = B.interp(tri, bary, vals, faces)
check(out.min() >= 0 and out.max() <= 3 and abs(out[0, 0, 0] - (0 * bary[0, 0, 0] + 2 * bary[0, 0, 1] + 3 * bary[0, 0, 2])) < 1e-6, "interp follows the barycentrics")

# ── blur and the frequency split ────────────────────────────────────────────
rng = np.random.default_rng(7)
img = rng.normal(size=(64, 64))
low, high = B.split(img, np.ones_like(img), 3.0)
check(np.allclose(low + high, img), "low + high == the image")
check(abs(high.mean()) < 0.05 and high.std() < img.std(), "the high band has zero mean and less energy")
ramp = np.add.outer(np.linspace(0, 1, 64), np.linspace(0, 2, 64))
_, hr = B.split(ramp, np.ones_like(ramp), 3.0)
check(np.abs(hr[14:-14, 14:-14]).max() < 1e-6, "a linear ramp (a shape, no detail) has no high band")
const = np.full((32, 32), 0.4)
check(np.allclose(B.blur(const, 5), 0.4), "a blur keeps a constant")
s = 4.0
imp = np.zeros((65, 65))
imp[32, 32] = 1
bl = B.blur(imp, s)
var = (bl * (np.arange(65) - 32)[:, None] ** 2).sum()
check(abs(bl.sum() - 1) < 1e-9 and abs(var - s * s) / (s * s) < 0.1, f"the blur is ≈ a Gaussian of σ {s} (variance {var:.1f})")
# the masked split: values outside the mask never leak in
m = np.zeros((40, 40))
m[:, :20] = 1
two = np.where(m > 0, 1.0, 50.0)
lo2, hi2 = B.split(two, m, 4.0)
check(np.allclose(lo2[:, :20], 1.0) and np.allclose(hi2[:, :20], 0) and np.allclose(hi2[:, 20:], 0), "the masked split ignores what is outside the mask")
d, v = B.dilate(np.where(m > 0, 2.0, 0.0), m > 0, 3)
check(np.allclose(d[:, 20:23], 2.0) and v[:, :23].all() and not v[:, 24:].any(), "dilate spreads valid texels by its steps")

# ── geometry ────────────────────────────────────────────────────────────────
pts = rng.normal(size=(200, 3))
a = np.radians(30)
R = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
dst = 1.7 * pts @ R.T + np.array([0.3, -2.0, 5.0])
sc, Rf, tf = B.similarity(pts, dst)
check(abs(sc - 1.7) < 1e-9 and np.allclose(Rf, R) and np.allclose(tf, [0.3, -2.0, 5.0]), "similarity recovers scale, rotation and translation")
ref = rng.uniform(0, 1, size=(3000, 3))
q = ref[rng.integers(0, 3000, 50)] + rng.normal(scale=0.002, size=(50, 3))
i1, d1 = B.nn(q, ref, chunk=7)
i2, d2 = B.nn_grid(q, ref, cell=0.02)
brute = ((q[:, None] - ref[None]) ** 2).sum(-1)
check((i1 == brute.argmin(1)).all() and np.allclose(d1, brute.min(1)), "nn is the exact nearest neighbour")
check(np.allclose(d2, brute.min(1)), "nn_grid finds the nearest neighbour of a query near the set")
far = np.array([[5.0, 5.0, 5.0]])
check(B.nn_grid(far, ref, cell=0.02)[0][0] == ((far - ref) ** 2).sum(1).argmin(), "nn_grid falls back to brute force far away")
pos = np.array([[0, 0, 0], [2, 0, 0], [0, 3, 0]], float)
uvs = np.array([[0, 0], [1, 0], [0, 1]], float)
T, Bt, N = B.tri_frames(pos, uvs, np.array([[0, 1, 2]]), np.array([[0, 1, 2]]))
check(np.allclose(T[0], [2, 0, 0]) and np.allclose(Bt[0], [0, 3, 0]) and np.allclose(N[0], [0, 0, 1]), "tri_frames: T = ∂P/∂u, B = ∂P/∂v, N")

# ── the .glb round trip ─────────────────────────────────────────────────────
with tempfile.TemporaryDirectory() as td:
    f = Path(td) / "t.glb"
    P = np.array([[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]], np.float32)
    NN = np.tile([0, 0, 1], (4, 1)).astype(np.float32)
    UV = np.array([[0, 0], [1, 0], [0, 1], [1, 1]], np.float32)
    TR = np.array([[0, 1, 2], [1, 3, 2]])
    B.write_glb(f, P, NN, UV, TR)
    g = B.load_glb(f)
    check(np.allclose(g["pos"], P) and np.allclose(g["nrm"], NN) and (g["tri"] == TR).all(), "write_glb → load_glb keeps the mesh")
    check(np.allclose(g["uv"][:, 1], 1 - UV[:, 1]), "write_glb stores glTF's v down")
    check(f.read_bytes() == (B.write_glb(Path(td) / "u.glb", P, NN, UV, TR) and (Path(td) / "u.glb").read_bytes()), "write_glb is deterministic")

print(f"{n - bad} of {n} checks pass")
sys.exit(1 if bad else 0)
