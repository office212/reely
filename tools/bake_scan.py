#!/usr/bin/env python3
"""tools/bake_scan.py — real skin detail from a head scan, baked into MakeHuman's UV space.

    python3 tools/bake_scan.py --scan <LeePerrySmith dir> --base <makehuman base.obj> --out assets/makehuman/ [--size 1024]

The source is "Infinite, 3D Head Scan by Lee Perry-Smith" (CC BY 3.0, www.triplegangers.com): LeePerrySmith.glb, its
4K displacement map, its tangent normal map, its albedo and its specular map. The target is the MakeHuman base mesh
(CC0, hm08) with its default UVs. The result is identity-free skin detail that every MakeHuman-UV'd human can wear:

    skin_detail_normal.jpg   the scan's high-frequency normal detail (pores, fine lines) in MakeHuman tangent space
                             (OpenGL convention: x along +u, y along +v); the low frequencies are removed, so the shape
                             comes from the mesh, never from the scan. Neutral (128,128,255) off the head.
    skin_cavity.jpg          pores and creases: 255 = open skin, darker = a pit (the displacement's high band)
    skin_albedo_var.jpg      the albedo de-lit and divided by its own blur: blotches, redness, capillaries around a mid
                             grey (128 = ×1). Not his skin tone: tone and age stay the skin model's parameters.
    skin_spec.jpg            R: the specular strength around grey (the oily T-zone), G: the roughness variation around
                             grey (from the cavity: pits are rougher), B: the head weight (255 on the scanned head, 0 on
                             the body, a smooth ramp at the neck) — the shader fades its procedural detail in by 1 − B.

How: (1) the scan head is brought onto the MakeHuman head by landmarks found from the geometry (the crown, the nose
tip, the two ear extremes and the head's centroid) and a similarity ICP, then a few iterations of non-rigid closest-point
fitting (displacements smoothed over the mesh) move the MakeHuman head onto the scan; (2) every MakeHuman head vertex
gets the scan's UV at its closest scan point, and every texel of the MakeHuman UV atlas interpolates that inside its
triangle (a texel whose triangle straddles a scan UV seam is looked up on its own); (3) the scan's maps — first split
into low and high frequency bands in the scan's own UV space — are sampled there. Deterministic: numpy + Pillow only,
no random numbers; the same sources give the same bytes (JPEG quality 92, no EXIF).
"""
from __future__ import annotations

import argparse
import json
import struct
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image

NEUTRAL = {"normal": (128, 128, 255), "cavity": (255, 255, 255), "albedo": (128, 128, 128), "spec": (128, 128, 0)}
ATTRIBUTION = "Infinite, 3D Head Scan by Lee Perry-Smith, CC BY 3.0, based on a work at www.triplegangers.com"


# ── loaders ─────────────────────────────────────────────────────────────────
def load_glb(path):
    """The first mesh primitive of a .glb → { pos (n,3), nrm (n,3), uv (n,2), tri (m,3) } (float64 / int64). glTF's uv
    has v down (origin top-left); it is returned as is."""
    raw = Path(path).read_bytes()
    if raw[:4] != b"glTF":
        raise ValueError(f"{path}: not a binary glTF")
    jl = struct.unpack("<I", raw[12:16])[0]
    doc = json.loads(raw[20:20 + jl])
    bin_at = 20 + jl
    bl = struct.unpack("<I", raw[bin_at:bin_at + 4])[0]
    blob = raw[bin_at + 8:bin_at + 8 + bl]
    comp = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}

    def acc(i):
        a = doc["accessors"][i]
        bv = doc["bufferViews"][a["bufferView"]]
        dt = np.dtype(comp[a["componentType"]])
        n, w = a["count"], width[a["type"]]
        off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = bv.get("byteStride") or dt.itemsize * w
        rows = np.ndarray((n, w), dtype=dt, buffer=blob, offset=off, strides=(stride, dt.itemsize))
        return rows.astype(np.float64 if dt == np.float32 else np.int64)

    prim = doc["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    return {"pos": acc(at["POSITION"]), "nrm": acc(at["NORMAL"]), "uv": acc(at["TEXCOORD_0"]), "tri": acc(prim["indices"]).reshape(-1, 3)}


def load_obj(path, group="body"):
    """A Wavefront .obj → { pos (n,3), uv (k,2) (v up), tri_v (m,3), tri_t (m,3) } with the faces of `group` only
    (MakeHuman's base.obj: 'body'; its helpers and joints are other groups). Quads are split along 0-2."""
    pos, uv, fv, ft = [], [], [], []
    cur = None
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            if line.startswith("v "):
                pos.append([float(x) for x in line.split()[1:4]])
            elif line.startswith("vt "):
                uv.append([float(x) for x in line.split()[1:3]])
            elif line.startswith("g "):
                cur = line.split(None, 1)[1].strip()
            elif line.startswith("f ") and (group is None or cur == group):
                c = [p.split("/") for p in line.split()[1:]]
                vi = [int(p[0]) - 1 for p in c]
                ti = [int(p[1]) - 1 if len(p) > 1 and p[1] else int(p[0]) - 1 for p in c]
                for k in range(1, len(c) - 1):
                    fv.append([vi[0], vi[k], vi[k + 1]])
                    ft.append([ti[0], ti[k], ti[k + 1]])
    return {"pos": np.array(pos), "uv": np.array(uv), "tri_v": np.array(fv, dtype=np.int64), "tri_t": np.array(ft, dtype=np.int64)}


def load_gray(path, size=None):
    im = Image.open(path)
    im = im.convert("I;16") if im.mode in ("I;16", "I") else im.convert("L")
    if size and im.size != (size, size):
        im = im.resize((size, size), Image.BOX if im.size[0] > size else Image.BILINEAR)
    a = np.asarray(im, dtype=np.float64)
    return a / (65535.0 if a.max() > 255 else 255.0)


def load_rgb(path, size=None):
    im = Image.open(path).convert("RGB")
    if size and im.size != (size, size):
        im = im.resize((size, size), Image.BOX if im.size[0] > size else Image.BILINEAR)
    return np.asarray(im, dtype=np.float64) / 255.0


# ── the UV rasteriser (pure) ────────────────────────────────────────────────
def raster_uv(tri_uv, size, v_up=True):
    """Rasterise triangles given in UV (m,3,2) into a size×size atlas. Texel (row y, column x) samples the point
    u = (x + 0.5) / size, v = 1 − (y + 0.5) / size (v_up, OBJ / OpenGL) or (y + 0.5) / size (glTF). → (tri (size,size)
    int32, −1 where no triangle covers the texel centre; bary (size,size,3) float32). Where triangles overlap, the
    later one wins (the atlas is assumed not to overlap). Deterministic."""
    tri = np.full((size, size), -1, dtype=np.int32)
    bary = np.zeros((size, size, 3), dtype=np.float32)
    px = np.asarray(tri_uv, dtype=np.float64) * size  # in texel units
    if v_up:
        px[..., 1] = size - px[..., 1]
    x0 = np.clip(np.floor(px[..., 0].min(1) - 0.5), 0, size - 1).astype(int)
    x1 = np.clip(np.ceil(px[..., 0].max(1) - 0.5), 0, size - 1).astype(int)
    y0 = np.clip(np.floor(px[..., 1].min(1) - 0.5), 0, size - 1).astype(int)
    y1 = np.clip(np.ceil(px[..., 1].max(1) - 0.5), 0, size - 1).astype(int)
    for i in range(len(px)):
        (ax, ay), (bx, by), (cx, cy) = px[i]
        den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-12:
            continue
        xs = np.arange(x0[i], x1[i] + 1) + 0.5
        ys = np.arange(y0[i], y1[i] + 1) + 0.5
        X, Y = np.meshgrid(xs, ys)
        l0 = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / den
        l1 = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / den
        l2 = 1.0 - l0 - l1
        eps = -1e-9
        inside = (l0 >= eps) & (l1 >= eps) & (l2 >= eps)
        if not inside.any():
            continue
        yy, xx = np.nonzero(inside)
        yy = yy + y0[i]
        xx = xx + x0[i]
        tri[yy, xx] = i
        bary[yy, xx] = np.stack([l0[inside], l1[inside], l2[inside]], -1)
    return tri, bary


def interp(tri, bary, values, faces):
    """Per-texel interpolation of per-corner values: values (n,k) indexed by faces (m,3) → (H,W,k), 0 off the atlas."""
    H, W = tri.shape
    out = np.zeros((H, W, values.shape[1]))
    ok = tri >= 0
    f = faces[tri[ok]]
    b = bary[ok].astype(np.float64)
    out[ok] = values[f[:, 0]] * b[:, :1] + values[f[:, 1]] * b[:, 1:2] + values[f[:, 2]] * b[:, 2:3]
    return out


# ── blurs and the frequency split (pure) ────────────────────────────────────
def _box1(a, r, axis):
    """A box filter of radius r along an axis, edges clamped (cumulative sums)."""
    if r < 1:
        return a
    n = a.shape[axis]
    pad = [(0, 0)] * a.ndim
    pad[axis] = (r + 1, r)
    c = np.cumsum(np.pad(a, pad, mode="edge"), axis=axis)
    hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
    lo = np.take(c, np.arange(0, n), axis=axis)
    return (hi - lo) / (2 * r + 1)


def blur(a, sigma):
    """≈ a Gaussian of `sigma` texels: three box passes per axis whose widths (two sizes, as in Kovesi's "fast almost-
    Gaussian filtering") give exactly the Gaussian's variance; edges clamped."""
    a = np.asarray(a, dtype=np.float64)
    if sigma <= 0:
        return a
    n = 3
    wl = int(np.floor(np.sqrt(12.0 * sigma * sigma / n + 1.0)))
    wl -= 1 - wl % 2  # odd
    wl = max(wl, 1)
    m = int(round((12.0 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4.0 * wl - 4.0)))
    radii = [(wl - 1) // 2 if i < m else (wl + 1) // 2 for i in range(n)]
    for axis in (0, 1):
        for r in radii:
            a = _box1(a, r, axis)
    return a


def masked_blur(a, mask, sigma):
    """Normalised convolution: the blur of `a` over the texels where mask > 0 only (a UV island does not bleed its
    neighbour's values, nor the empty atlas around it). Outside the mask the nearest values spread in."""
    a = np.asarray(a, dtype=np.float64)
    m = np.asarray(mask, dtype=np.float64)
    mm = m if a.ndim == 2 else m[..., None]
    num = blur(a * mm, sigma)
    den = blur(m, sigma)
    den = den if a.ndim == 2 else den[..., None]
    return num / np.maximum(den, 1e-6)


def split(a, mask, sigma):
    """The frequency split: (low, high) with low = the masked blur of `a` at `sigma` texels and high = a − low inside the
    mask (0 outside). low + high == a on the mask."""
    low = masked_blur(a, mask, sigma)
    m = np.asarray(mask) > 0
    high = np.where(m if np.ndim(a) == 2 else m[..., None], np.asarray(a, dtype=np.float64) - low, 0.0)
    return low, high


def _shift(a, dy, dx):
    """a moved by (dy, dx) texels, the uncovered edge filled with zeros (no wrap-around)."""
    out = np.zeros_like(a)
    H, W = a.shape[:2]
    out[max(dy, 0):H + min(dy, 0), max(dx, 0):W + min(dx, 0)] = a[max(-dy, 0):H + min(-dy, 0), max(-dx, 0):W + min(-dx, 0)]
    return out


def dilate(a, valid, steps):
    """Spread valid texels outward by up to `steps` texels (mean of the valid 4-neighbours), so bilinear filtering and
    mip-maps at an island's edge never read the empty atlas. → (a, valid)."""
    a = np.array(a, dtype=np.float64)
    v = np.array(valid, dtype=bool)
    for _ in range(steps):
        vv = v if a.ndim == 2 else v[..., None]
        acc = np.zeros_like(a)
        cnt = np.zeros(v.shape)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            acc += _shift(a * vv, dy, dx)
            cnt += _shift(v.astype(np.float64), dy, dx)
        grow = (~v) & (cnt > 0)
        if not grow.any():
            break
        a[grow] = (acc / np.maximum(cnt if a.ndim == 2 else cnt[..., None], 1))[grow]
        v = v | grow
    return a, v


# ── geometry ────────────────────────────────────────────────────────────────
def nn(q, ref, chunk=2048):
    """Nearest neighbour by brute force (matrix products, chunked): → (index into ref, squared distance) per query."""
    q = np.asarray(q, dtype=np.float64)
    ref = np.asarray(ref, dtype=np.float64)
    rr = (ref * ref).sum(1)
    idx = np.empty(len(q), dtype=np.int64)
    d2 = np.empty(len(q))
    for s in range(0, len(q), chunk):
        qq = q[s:s + chunk]
        d = rr[None, :] - 2.0 * qq @ ref.T
        i = d.argmin(1)
        idx[s:s + chunk] = i
        d2[s:s + chunk] = np.maximum(d[np.arange(len(qq)), i] + (qq * qq).sum(1), 0.0)
    return idx, d2


def nn_grid(q, ref, cell, reach=3):
    """Approximate nearest neighbour for queries close to a dense point set: the set is hashed into cubes of `cell`
    (one representative point per cube, the first), and every query looks at the (2·reach+1)³ cubes around its own. A
    query with nothing in reach falls back to brute force. → (index into ref, squared distance)."""
    q = np.asarray(q, dtype=np.float64)
    ref = np.asarray(ref, dtype=np.float64)
    lo = np.minimum(ref.min(0), q.min(0)) - (reach + 1) * cell
    span = np.ceil((np.maximum(ref.max(0), q.max(0)) - lo) / cell).astype(np.int64) + reach + 2
    key = lambda c: (c[:, 0] * span[1] + c[:, 1]) * span[2] + c[:, 2]  # noqa: E731
    rc = np.floor((ref - lo) / cell).astype(np.int64)
    keys, first = np.unique(key(rc), return_index=True)
    qc = np.floor((q - lo) / cell).astype(np.int64)
    best = np.full(len(q), np.inf)
    idx = np.zeros(len(q), dtype=np.int64)
    r = range(-reach, reach + 1)
    for dx in r:
        for dy in r:
            for dz in r:
                k = key(qc + np.array([dx, dy, dz]))
                pos = np.clip(np.searchsorted(keys, k), 0, len(keys) - 1)
                hit = keys[pos] == k
                j = first[pos]
                d = ((ref[j] - q) ** 2).sum(1)
                better = hit & (d < best)
                best[better] = d[better]
                idx[better] = j[better]
    miss = ~np.isfinite(best)
    if miss.any():
        idx[miss], best[miss] = nn(q[miss], ref, chunk=max(16, int(2e7 / len(ref))))
    return idx, best


def similarity(src, dst, w=None):
    """Umeyama: the scale s, rotation R and translation t that minimise Σ w |s R src + t − dst|²."""
    src = np.asarray(src, dtype=np.float64)
    dst = np.asarray(dst, dtype=np.float64)
    w = np.ones(len(src)) if w is None else np.asarray(w, dtype=np.float64)
    w = w / w.sum()
    ms, md = w @ src, w @ dst
    a, b = src - ms, dst - md
    cov = (b * w[:, None]).T @ a
    U, S, Vt = np.linalg.svd(cov)
    D = np.eye(3)
    if np.linalg.det(U) * np.linalg.det(Vt) < 0:
        D[2, 2] = -1
    R = U @ D @ Vt
    var = (w * (a * a).sum(1)).sum()
    s = np.trace(np.diag(S) @ D) / var
    return s, R, md - s * R @ ms


def vertex_normals(pos, tri):
    n = np.zeros_like(pos)
    fn = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    for k in range(3):
        np.add.at(n, tri[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def tri_frames(pos, uv, tri_v, tri_t):
    """Per triangle: T = ∂P/∂u, B = ∂P/∂v (v up) — the frame three.js's derivative normal mapping uses — and N."""
    p0, p1, p2 = pos[tri_v[:, 0]], pos[tri_v[:, 1]], pos[tri_v[:, 2]]
    t0, t1, t2 = uv[tri_t[:, 0]], uv[tri_t[:, 1]], uv[tri_t[:, 2]]
    e1, e2 = p1 - p0, p2 - p0
    d1, d2 = t1 - t0, t2 - t0
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    det = np.where(np.abs(det) < 1e-14, 1e-14, det)
    T = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det[:, None]
    B = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det[:, None]
    N = np.cross(e1, e2)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
    return T, B, N


def neighbours(n, tri):
    """Vertex adjacency as (rows, cols) of an edge list (both directions), for Laplacian smoothing."""
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    e = np.concatenate([e, e[:, ::-1]])
    e = np.unique(e, axis=0)
    return e[:, 0], e[:, 1]


def smooth(values, edges, n, iters, lam=0.6):
    """Laplacian smoothing of per-vertex values over the mesh."""
    r, c = edges
    deg = np.bincount(r, minlength=n).astype(np.float64)
    v = values.copy()
    for _ in range(iters):
        acc = np.zeros_like(v)
        np.add.at(acc, r, v[c])
        mean = acc / np.maximum(deg, 1)[:, None]
        v = v + lam * (mean - v) * (deg > 0)[:, None]
    return v


# ── the bake ────────────────────────────────────────────────────────────────
SCAN_FILES = {"mesh": "LeePerrySmith.glb", "albedo": "Map-COL.jpg", "spec": "Map-SPEC.jpg",
              "normal": "Infinite-Level_02_Tangent_SmoothUV.jpg", "disp": "Infinite-Level_02_Disp_NoSmoothUV-4096.jpg"}
# MakeHuman hm08 (decimetres, y up): the neck's narrowest part is at y ≈ 5.95–6.2; the head weight ramps 0 → 1 over this
NECK = (5.7, 6.2)
SLOPE_RMS = 0.07  # the typical tilt (radians, ≈ robust RMS per axis) of the detail normal; the shader scales it again
SLOPE_CLIP = 0.33  # slopes are soft-clipped (tanh) here: a crease or a seam never outshouts the pores
FILE_NAMES = {"normal": "skin_detail_normal.jpg", "cavity": "skin_cavity.jpg", "albedo": "skin_albedo_var.jpg", "spec": "skin_spec.jpg"}


def log(*a):
    print("bake_scan:", *a, file=sys.stderr, flush=True)


def landmarks(p):
    """Five landmarks from a head's points (y up, +z forward): the crown (highest point), the nose tip (most forward
    point below the top quarter), the two ear extremes (min / max x in a band a quarter of the way from the nose up to
    the crown) and the back of the head (min z in that band)."""
    crown = p[p[:, 1].argmax()]
    face = p[p[:, 1] < crown[1] - 0.25 * (crown[1] - p[:, 1].min())]
    nose = face[face[:, 2].argmax()]
    h = crown[1] - nose[1]
    band = p[np.abs(p[:, 1] - (nose[1] + 0.25 * h)) < 0.2 * h]
    return np.array([crown, nose, band[band[:, 0].argmin()], band[band[:, 0].argmax()], band[band[:, 2].argmin()]])


def head_of(p, below=0.8):
    """The points of a head from the crown down to `below` × (crown − nose) under the nose tip (about the chin): the
    scan's shoulders and MakeHuman's neck are cut away by the head's own proportions."""
    top = p[p[:, 1].argmax()]
    f = p[p[:, 1] < top[1] - 0.25 * (top[1] - p[:, 1].min())]
    nose = f[f[:, 2].argmax()]
    return p[:, 1] > nose[1] - below * (top[1] - nose[1])


def align(scan_pos, mh_head_pos):
    """scan → MakeHuman: a similarity from the landmarks, refined by a similarity ICP on the heads (outliers past 2.5 ×
    the median distance ignored). → (s, R, t, info), applied as s R p + t."""
    src = scan_pos[head_of(scan_pos)]
    dst = mh_head_pos[head_of(mh_head_pos)]
    L_s, L_m = landmarks(src), landmarks(dst)
    s, R, t = similarity(L_s, L_m)
    for _ in range(12):
        i, d2 = nn(s * src @ R.T + t, dst)
        keep = d2 < (2.5 ** 2) * np.median(d2)
        s, R, t = similarity(src[keep], dst[i[keep]])
    med = float(np.sqrt(np.median(nn(s * src @ R.T + t, dst)[1])))
    return s, R, t, {"landmarks_scan": L_s.round(4).tolist(), "landmarks_mh": L_m.round(4).tolist(), "icp_median_mm": round(med * 100, 2)}


def fit_nonrigid(mh_pos, mh_tri, head_idx, target, iters=6):
    """Move the MakeHuman head's vertices onto the target points: each iteration pulls every vertex toward its closest
    target point, the pull smoothed over the mesh (stiff first, looser later), outliers ignored. → (points, median mm)."""
    sub = np.full(len(mh_pos), -1, dtype=np.int64)
    sub[head_idx] = np.arange(len(head_idx))
    tri = sub[mh_tri]
    tri = tri[(tri >= 0).all(1)]
    edges = neighbours(len(head_idx), tri)
    p = mh_pos[head_idx].copy()
    for it in range(iters):
        i, d2 = nn(p, target)
        w = (d2 < 9.0 * np.median(d2)).astype(np.float64)[:, None]
        n = int(40 / (1 + it))
        d = smooth((target[i] - p) * w, edges, len(p), n) / np.maximum(smooth(w, edges, len(p), n), 1e-3)
        p = p + 0.7 * d
    return p, float(np.sqrt(np.median(nn(p, target)[1])))


def bilinear(img, u, v):
    """Sample img (H,W,k) at u, v (0…1, v down = row) bilinearly, edges clamped."""
    H, W = img.shape[:2]
    x = np.clip(u * W - 0.5, 0, W - 1.001)
    y = np.clip(v * H - 0.5, 0, H - 1.001)
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    return (img[y0, x0] * (1 - fx) + img[y0, x0 + 1] * fx) * (1 - fy) + (img[y0 + 1, x0] * (1 - fx) + img[y0 + 1, x0 + 1] * fx) * fy


def scan_maps(S, spos, scan_dir, work):
    """The scan's UV raster at work²: per texel its point (MakeHuman space), its unit frame (T, B), and the maps' bands —
    the slope of the displacement's high band (x along T, y along B, calibrated against the scan's tangent normal map),
    the cavity band, the de-lit albedo ratio and the specular ratio. → (maps (work,work,13) float32, mask, points, info)."""
    stri, sbary = raster_uv(S["uv"][S["tri"]], work, v_up=False)
    smask = stri >= 0
    sP = interp(stri, sbary, spos, S["tri"])
    uvup = S["uv"].copy()
    uvup[:, 1] = 1.0 - uvup[:, 1]
    sT, sB, _ = tri_frames(spos, uvup, S["tri"], S["tri"])
    idx = np.maximum(stri, 0)
    tlen = np.linalg.norm(sT, axis=1)[idx]  # decimetres per unit of u
    blen = np.linalg.norm(sB, axis=1)[idx]
    disp = load_gray(scan_dir / SCAN_FILES["disp"], work)
    band = work / 512.0 * 2.0  # σ ≈ 1.5 mm on the face: pores and fine lines stay, everything coarser is the mesh's business
    _, h_hi = split(disp, smask, sigma=band)
    _, h_cav = split(disp, smask, sigma=band * 0.5)
    gy, gx = np.gradient(h_hi)  # per texel; rows run down the image = −v
    sx = -gx / np.maximum(tlen / work, 1e-9)
    sy = gy / np.maximum(blen / work, 1e-9)  # −∂h/∂v_up = +∂h/∂row
    nm = load_rgb(scan_dir / SCAN_FILES["normal"], work)[..., :2] * 2.0 - 1.0
    _, n_hi = split(nm, smask, sigma=band)
    inner = smask & (blur(smask.astype(np.float64), work / 512.0 * 2.0) > 0.999)  # away from the islands' edges (the map outside is not skin)
    a = np.concatenate([sx[inner], sy[inner]])
    b = np.concatenate([n_hi[..., 0][inner], n_hi[..., 1][inner]])
    k_fit = float((a @ b) / max(a @ a, 1e-12))
    corr = float(np.corrcoef(a, b)[0, 1])
    # the tangent map (1024², and laid out on a smoothed copy of the UVs) is too soft to set the pores' strength: the
    # regression gives the sign only; the strength is a fixed typical tilt (SLOPE_RMS), robust to the creases and the
    # islands' edges (median absolute slope), and soft-clipped at 3× so a crease never dominates
    k = (1.0 if k_fit >= 0 else -1.0) * SLOPE_RMS / max(1.4826 * float(np.median(np.abs(a))), 1e-12)
    # the 4K displacement was baked on another unwrap than the mesh's ("NoSmoothUV"): it matches over the face and the
    # sides but not on the capped crown. Where its slopes do not correlate with the tangent map's locally, the tangent
    # map's own band (the mesh's unwrap, softer) stands in, and the cavity fades out.
    sig = work / 512.0 * 10.0
    tx, ty = n_hi[..., 0], n_hi[..., 1]
    loc = masked_blur(sx * tx + sy * ty, smask, sig) / np.sqrt(np.maximum(masked_blur(sx * sx + sy * sy, smask, sig) * masked_blur(tx * tx + ty * ty, smask, sig), 1e-18))
    q = np.clip((loc * (1.0 if k_fit >= 0 else -1.0) - 0.12) / 0.18, 0.0, 1.0)
    kt = SLOPE_RMS / max(1.4826 * float(np.median(np.abs(b))), 1e-12)
    sx = q * sx * k + (1 - q) * tx * kt
    sy = q * sy * k + (1 - q) * ty * kt
    sx, sy = SLOPE_CLIP * np.tanh(sx / SLOPE_CLIP), SLOPE_CLIP * np.tanh(sy / SLOPE_CLIP)
    agree_share = float(q[inner].mean())
    cav = h_cav * (1.0 if k_fit >= 0 else -1.0) * q  # up is out
    cav = cav / max(3.0 * 1.4826 * float(np.median(np.abs(cav[inner]))), 1e-9)
    cav = np.tanh(cav)
    edge = np.clip((blur(smask.astype(np.float64), work / 512.0 * 2.0) - 0.98) / 0.019, 0.0, 1.0)  # flat at the islands' rims
    sx, sy, cav = sx * edge, sy * edge, cav * edge
    del disp, nm, n_hi, gx, gy, h_hi, h_cav
    col = load_rgb(scan_dir / SCAN_FILES["albedo"], work)
    alb = col / np.maximum(masked_blur(col, smask, sigma=work / 1024.0 * 24.0), 1e-3)  # de-lit: each channel over its blur
    spec = load_rgb(scan_dir / SCAN_FILES["spec"], work).mean(-1)
    front = smask & (sP[..., 2] > np.percentile(sP[smask][:, 2], 50))
    spec = masked_blur(spec, smask, sigma=work / 1024.0 * 3.0) / max(float(spec[front].mean()), 1e-3)
    del col
    unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-12)  # noqa: E731
    corner = np.arange(len(S["tri"]) * 3).reshape(-1, 3)
    sTu = interp(stri, sbary, np.repeat(unit(sT), 3, 0), corner)
    sBu = interp(stri, sbary, np.repeat(unit(sB), 3, 0), corner)
    maps = np.concatenate([sx[..., None], sy[..., None], cav[..., None], alb, spec[..., None], sTu, sBu], -1).astype(np.float32)
    maps, _ = dilate(maps, smask, 6)
    return maps, smask, sP, {"slope_fit": round(k_fit, 6), "slope_corr": round(corr, 3), "slope_strength": round(k, 6), "disp_agrees": round(agree_share, 3)}


def bake(scan_dir, base_obj, out_dir, size=2048, size_low=1024, work=2048):
    """The whole bake → the record written to skin_bake.json beside the maps."""
    t0 = time.time()
    scan_dir, out_dir = Path(scan_dir), Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    S = load_glb(scan_dir / SCAN_FILES["mesh"])
    M = load_obj(base_obj)
    used = np.unique(M["tri_v"])
    head_idx = used[M["pos"][used, 1] > NECK[0] - 0.3]
    is_head = np.zeros(len(M["pos"]), bool)
    is_head[head_idx] = True

    # 1 · the scan in MakeHuman's space
    s, R, t, info = align(S["pos"], M["pos"][head_idx])
    spos = s * S["pos"] @ R.T + t
    log(f"aligned: scale {s:.4f}, ICP median {info['icp_median_mm']} mm ({time.time() - t0:.1f} s)")

    # 2 · the scan's maps in its own UV space
    maps, smask, sP, cal = scan_maps(S, spos, scan_dir, work)
    log(f"scan maps at {work}²: slope corr {cal['slope_corr']} ({time.time() - t0:.1f} s)")

    # 3 · the MakeHuman head onto the scan, and its vertices' scan UVs
    step = max(1, work // 1024)  # a point every ≈ 0.4 mm
    cm = smask[::step, ::step]
    cloud = sP[::step, ::step][cm]
    cy, cx = np.nonzero(cm)
    cloud_uv = np.stack([(cx * step + 0.5) / work, (cy * step + 0.5) / work], -1)  # u, v down
    cell = 0.006  # decimetres: the cloud spacing and a little more
    fitted, fit = fit_nonrigid(M["pos"], M["tri_v"], head_idx, spos[np.unique(S["tri"])])
    i, d2 = nn_grid(fitted, cloud, cell)
    v_uv = np.zeros((len(M["pos"]), 2))
    v_uv[head_idx] = cloud_uv[i]
    v_ok = np.zeros(len(M["pos"]), bool)
    v_ok[head_idx] = d2 < 16.0 * np.median(d2)  # inside the mouth, the eye sockets: no scan surface near
    pos_fit = M["pos"].copy()
    pos_fit[head_idx] = fitted
    w_v = np.clip((M["pos"][:, 1] - NECK[0]) / (NECK[1] - NECK[0]), 0, 1)
    w_v = w_v * w_v * (3 - 2 * w_v) * v_ok
    # where the two heads disagree in shape (MakeHuman's ears against his, the scalp beside his ears, his capped crown) a
    # closest point is not a correspondence: the surfaces must face the same way, else the procedural skin stays
    sn = vertex_normals(spos, S["tri"])
    j, _ = nn(fitted, spos)
    agree = (vertex_normals(pos_fit, M["tri_v"])[head_idx] * sn[j]).sum(1)
    full = np.ones((len(M["pos"]), 1))
    full[head_idx, 0] = np.clip((agree - 0.55) / 0.3, 0, 1)
    full = np.clip(smooth(full, neighbours(len(M["pos"]), M["tri_v"]), len(M["pos"]), 4)[:, 0], 0, 1)  # no hard rims
    w_v *= full * full * (3 - 2 * full)
    log(f"shape agreement: {int((full[head_idx] < 0.5).sum())} head vertices left to the procedural skin")
    log(f"non-rigid fit: median {fit * 100:.2f} mm, {int(v_ok.sum())} of {len(head_idx)} head vertices on the scan ({time.time() - t0:.1f} s)")

    # 4 · every texel of the MakeHuman atlas
    mT, mB, mN = tri_frames(M["pos"], M["uv"], M["tri_v"], M["tri_t"])
    fv = M["tri_v"]
    cuv = v_uv[fv]
    spread = np.max(np.linalg.norm(cuv - cuv.mean(1, keepdims=True), axis=2), 1)
    edge3d = np.max(np.linalg.norm(pos_fit[fv] - pos_fit[fv].mean(1, keepdims=True), axis=2), 1)
    ratio = spread / np.maximum(edge3d, 1e-9)
    headish = w_v[fv].max(1) > 0
    bad_tri = headish & (ratio > 6.0 * np.median(ratio[headish]))  # the mouth and the eye sockets are w = 0 already
    outs = {}
    for N in sorted({size, size_low}, reverse=True):
        mtri, mbary = raster_uv(M["uv"][M["tri_t"]], N, v_up=True)
        on = mtri >= 0
        ti = np.maximum(mtri, 0)
        w = interp(mtri, mbary, w_v[:, None], fv)[..., 0]
        live = on & (w > 1e-4)
        uvt = interp(mtri, mbary, v_uv, fv)
        bad = live & bad_tri[ti]  # a triangle that straddles a scan UV seam (or a fold): looked up texel by texel
        if bad.any():
            j, _ = nn_grid(interp(mtri, mbary, pos_fit, fv)[bad], cloud, cell)
            uvt[bad] = cloud_uv[j]
        smp = np.zeros((N, N, maps.shape[-1]), np.float32)
        smp[live] = bilinear(maps, uvt[live][:, 0], uvt[live][:, 1])
        # the slope from the scan's frame into MakeHuman's (each frame projected onto MakeHuman's tangent plane)
        Nm = mN[ti]
        Tm = mT[ti] - Nm * (mT[ti] * Nm).sum(-1, keepdims=True)
        Tm /= np.maximum(np.linalg.norm(Tm, axis=-1, keepdims=True), 1e-12)
        Bm = mB[ti] - Nm * (mB[ti] * Nm).sum(-1, keepdims=True)
        Bm = Bm - Tm * (Bm * Tm).sum(-1, keepdims=True)
        Bm /= np.maximum(np.linalg.norm(Bm, axis=-1, keepdims=True), 1e-12)
        g = smp[..., 0:1] * smp[..., 7:10] + smp[..., 1:2] * smp[..., 10:13]  # the slope as a vector in object space
        nxy = np.stack([(g * Tm).sum(-1) * w, (g * Bm).sum(-1) * w], -1)
        _, nxy = split(nxy, live, sigma=N / 512.0 * 3.0)  # whatever the transfer made coarse goes too
        nz = np.sqrt(np.clip(1 - (nxy ** 2).sum(-1), 0.05, 1))
        nrm = np.concatenate([nxy, nz[..., None]], -1)
        nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
        cav = 1.0 - np.clip(-smp[..., 2], 0, 1) * 0.85 * w
        r = smp[..., 3:6].astype(np.float64)
        r = r / np.maximum(np.array([r[..., c][live].mean() if live.any() else 1.0 for c in range(3)]), 1e-3)
        # eyebrows, stubble, moles, lips: compressed, never a feature (darker spots harder than the redder blotches)
        # (luminance held to ±6 %: stubble and brows are dark, not red; the chroma — redness, blotches — kept to ±15 %)
        lum = r.mean(-1, keepdims=True)
        chroma = r / np.maximum(lum, 1e-3)
        chroma = 1.0 + 0.15 * np.tanh((chroma - 1.0) / 0.15)
        r = chroma * (1.0 + 0.06 * np.tanh((lum - 1.0) / 0.06))
        alb = 0.5 + (r - 1.0) * 2.0 * w[..., None]
        spec = np.stack([0.5 + np.clip(smp[..., 6] - 1.0, -1, 1) * 0.5 * w, 0.5 + np.clip(-smp[..., 2], -1, 1) * 0.35 * w, w], -1)
        res = {"normal": nrm * 0.5 + 0.5, "cavity": np.repeat(cav[..., None], 3, -1), "albedo": alb, "spec": spec}
        for k_, v_ in res.items():
            neutral = np.array(NEUTRAL[k_], dtype=np.float64) / 255.0
            v_ = np.where(live[..., None], v_, neutral)
            v_, _ = dilate(v_, on, 4)  # the atlas's islands spread a little into the empty space
            outs.setdefault(N, {})[k_] = np.clip(v_, 0, 1)
        log(f"atlas {N}²: {int(live.sum())} head texels, {int(bad.sum())} looked up one by one ({time.time() - t0:.1f} s)")

    plan = {"normal": size, "cavity": size, "albedo": size_low, "spec": size_low}
    record = {"format": "reely-skinbake/1", "source": ATTRIBUTION, "base": "MakeHuman hm08 base.obj (CC0), group 'body'",
              "neck": list(NECK), "scale": round(float(s), 6), "fit_median_mm": round(fit * 100, 2), **cal, **info, "files": {}}
    for k_, N in plan.items():
        img = Image.fromarray((outs[N][k_] * 255.0 + 0.5).astype(np.uint8), "RGB")
        if k_ == "cavity":
            img = img.convert("L")
        f = out_dir / FILE_NAMES[k_]
        img.save(f, quality=92, optimize=True)
        record["files"][FILE_NAMES[k_]] = {"size": N, "bytes": f.stat().st_size}
    (out_dir / "skin_bake.json").write_text(json.dumps(record, indent=1) + "\n")
    sizes = ", ".join("%s %d² %d KB" % (n, v["size"], v["bytes"] // 1024) for n, v in record["files"].items())
    log(f"wrote {sizes} ({time.time() - t0:.1f} s)")
    return record


def write_glb(path, pos, nrm, uv, tri, material="skin"):
    """A minimal binary glTF: one mesh (POSITION, NORMAL, TEXCOORD_0 with glTF's v down, uint32 indices), one material
    named `material`. Deterministic bytes."""
    pos, nrm = np.asarray(pos, np.float32), np.asarray(nrm, np.float32)
    uv = np.asarray(uv, np.float32).copy()
    uv[:, 1] = 1.0 - uv[:, 1]
    idx = np.asarray(tri, np.uint32).reshape(-1)
    parts = [pos.tobytes(), nrm.tobytes(), uv.tobytes(), idx.tobytes()]
    views, off = [], 0
    for b in parts:
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(b)})
        off += (len(b) + 3) // 4 * 4
    blob = b"".join(b + b"\0" * ((4 - len(b) % 4) % 4) for b in parts)
    doc = {
        "asset": {"version": "2.0", "generator": "reely tools/bake_scan.py"},
        "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0, "name": "body"}],
        "materials": [{"name": material, "pbrMetallicRoughness": {"baseColorFactor": [0.8, 0.62, 0.52, 1], "metallicFactor": 0, "roughnessFactor": 0.6}}],
        "meshes": [{"name": "body", "primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2}, "indices": 3, "material": 0}]}],
        "buffers": [{"byteLength": len(blob)}],
        "bufferViews": views,
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": len(pos), "type": "VEC3", "min": pos.min(0).tolist(), "max": pos.max(0).tolist()},
            {"bufferView": 1, "componentType": 5126, "count": len(nrm), "type": "VEC3"},
            {"bufferView": 2, "componentType": 5126, "count": len(uv), "type": "VEC2"},
            {"bufferView": 3, "componentType": 5125, "count": len(idx), "type": "SCALAR"},
        ],
    }
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    out = b"glTF" + struct.pack("<II", 2, 12 + 8 + len(js) + 8 + len(blob)) + struct.pack("<I", len(js)) + b"JSON" + js + struct.pack("<I", len(blob)) + b"BIN\0" + blob
    Path(path).write_bytes(out)
    return len(out)


def export_head(base_obj, path, below=5.6):
    """MakeHuman's head and neck (the body group above y = `below` dm) with its default UVs as a .glb in metres — a test
    subject for the maps (tests/skinscan.scene.js)."""
    M = load_obj(base_obj)
    pv = M["pos"][M["tri_v"]]
    keep = pv[:, :, 1].min(1) > below
    tv, tt = M["tri_v"][keep], M["tri_t"][keep]
    vn = vertex_normals(M["pos"], M["tri_v"])
    pairs, inv = np.unique(np.stack([tv.reshape(-1), tt.reshape(-1)], 1), axis=0, return_inverse=True)
    return write_glb(path, M["pos"][pairs[:, 0]] * 0.1, vn[pairs[:, 0]], M["uv"][pairs[:, 1]], inv.reshape(-1, 3))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0], formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--scan", help="the Lee Perry-Smith directory (LeePerrySmith.glb and its maps)")
    ap.add_argument("--base", required=True, help="MakeHuman's base.obj (hm08)")
    ap.add_argument("--out", default="assets/makehuman/", help="where the skin_*.jpg go (default assets/makehuman/)")
    ap.add_argument("--size", type=int, default=2048, help="the detail normal and the cavity map's size (default 2048)")
    ap.add_argument("--size-low", type=int, default=1024, help="the albedo variation and the specular map's size (default 1024)")
    ap.add_argument("--glb", metavar="FILE", help="instead: write MakeHuman's head and neck with its UVs as a .glb (a test subject)")
    a = ap.parse_args(argv)
    if a.glb:
        log(f"{a.glb}: {export_head(a.base, a.glb) // 1024} KB")
        return 0
    if not a.scan:
        ap.error("--scan is required")
    bake(a.scan, a.base, a.out, size=a.size, size_low=a.size_low, work=max(2048, a.size))
    return 0


if __name__ == "__main__":
    sys.exit(main())
