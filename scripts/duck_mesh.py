"""Smooth giant rubber duck built from signed distance fields + marching cubes.
Local axes: +z = beak direction, +y = up. Returns list of (positions, normals, indices, palette_u)."""
import numpy as np
from skimage.measure import marching_cubes


def sd_ellipsoid(p, c, r):
    q = (p - np.array(c)) / np.array(r)
    k0 = np.linalg.norm(q, axis=-1)
    k1 = np.linalg.norm(q / np.array(r), axis=-1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


HEAD_C = np.array([0.0, 3.65, 0.55]); HEAD_R = 1.8


def body_sdf(p):
    d = sd_ellipsoid(p, (0, 1.35, -0.25), (2.45, 1.65, 2.7))          # round wide body
    d = smin(d, sd_ellipsoid(p, HEAD_C, (HEAD_R, HEAD_R * 0.97, HEAD_R)), 0.7)   # big head
    d = smin(d, sd_ellipsoid(p, (0, 2.35, -2.55), (0.95, 0.85, 0.75)), 0.6)      # perky tail
    for s in (-1, 1):
        d = smin(d, sd_ellipsoid(p, (s * 2.3, 1.75, 0.15), (0.5, 0.95, 1.35)), 0.35)  # wings
    return d


def beak_sdf(p):
    up = sd_ellipsoid(p, (0, 3.33, 2.22), (0.98, 0.27, 0.82))
    lo = sd_ellipsoid(p, (0, 3.07, 2.08), (0.78, 0.2, 0.66))
    return smin(up, lo, 0.08)


def eye_specs():
    out = []
    for s in (-1, 1):
        a = np.radians(33) * s; e = np.radians(14)
        d = np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)])
        c = HEAD_C + d * (HEAD_R - 0.12)
        out.append(('eye', c, 0.3))
        hl = c + d * 0.24 + np.array([-s * 0.07, 0.11, 0.0])
        out.append(('glint', hl, 0.085))
    return out


def eyes_sdf(p, kind):
    d = np.full(p.shape[:-1], 1e9)
    for k, c, r in eye_specs():
        if k == kind:
            d = np.minimum(d, np.linalg.norm(p - c, axis=-1) - r)
    return d


def polygonize(f, lo, hi, step):
    xs = [np.arange(lo[i], hi[i] + step, step) for i in range(3)]
    g = np.stack(np.meshgrid(*xs, indexing='ij'), -1)
    vol = f(g)
    v, t, _, _ = marching_cubes(vol, 0.0, spacing=(step, step, step))
    v = v + np.array(lo)
    e = step * 0.5
    n = np.stack([f(v + np.eye(3)[i] * e) - f(v - np.eye(3)[i] * e) for i in range(3)], -1)
    n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9)
    return v.astype(np.float32), n.astype(np.float32), t.astype(np.uint32).ravel()


def build(pal):
    parts = []
    parts.append((*polygonize(body_sdf, (-3.1, -0.5, -3.7), (3.1, 5.7, 3.0), 0.09), pal['yellow']))
    parts.append((*polygonize(beak_sdf, (-1.2, 2.7, 1.2), (1.2, 3.75, 3.2), 0.045), pal['orange']))
    for kind, col in (('eye', 'black'), ('glint', 'white')):
        cs = [c for k, c, r in eye_specs() if k == kind]; r = max(rr for k, c, rr in eye_specs() if k == kind)
        lo = np.min(cs, 0) - r - 0.1; hi = np.max(cs, 0) + r + 0.1
        parts.append((*polygonize(lambda p: eyes_sdf(p, kind), lo, hi, 0.03 if kind == 'eye' else 0.015), pal[col]))
    return parts
