"""Stylised people and plush-style animals, coloured per vertex (free colours, not limited to the palette).

All builders face +x, +y up. Used by build_bike.py (rider) and build_animals.py (park animals and people).
Meshes from here are CMesh: exported with COLOR_0 and the 'vertexColors' material (Materials.js).
"""
import math
import numpy as np
from props import Mesh, rot_matrix

# palette names still work (approximate sRGB of static/palette.png)
PALETTE = {
    'white': '#fff2e8', 'grey': '#c8c2c1', 'dark': '#575a5e', 'darkbrown': '#574e37', 'brown': '#4a413c', 'wood': '#b36d45',
    'cream': '#ebd1a3', 'sky': '#3dbbe7', 'green': '#91ad78', 'olive': '#abae2b', 'orange': '#e46202', 'red': '#ed3f1c',
    'crimson': '#c30e3a', 'pink': '#ed72a0', 'peach': '#f8a658', 'purple': '#c365ef', 'black': '#1e0603', 'tan': '#a49876',
    'yellow': '#ffd61e', 'mustard': '#e4a90c',
}


def rgb(col):
    h = PALETTE.get(col, col).lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


class CMesh(Mesh):
    def tri(self, a, b, c, col, n=None):
        a, b, c = map(np.asarray, (a, b, c))
        if n is None:
            n = np.cross(b - a, c - a); L = np.linalg.norm(n)
            if L < 1e-12: return
            n = n / L
        base = len(self.P)
        self.P += [a, b, c]; self.N += [n, n, n]; self.U += [rgb(col)] * 3; self.I += [base, base + 1, base + 2]

    def arrays_c(self):
        P = np.array(self.P, np.float32); N = np.array(self.N, np.float32); I = np.array(self.I, np.uint32)
        S = np.array(self.U, np.float32)
        Cl = np.where(S <= 0.04045, S / 12.92, ((S + 0.055) / 1.055) ** 2.4).astype(np.float32)   # sRGB -> linear
        key = np.round(np.hstack([P, N * 0.5, S]) * 2000).astype(np.int64)
        _, first, inverse = np.unique(key, axis=0, return_index=True, return_inverse=True)
        return P[first], N[first], Cl[first], inverse.ravel().astype(np.uint32)[I]


def ellipsoid(m, c, r, col, seg=12, rings=7, rz=0.0, ry=0.0, rx=0.0):
    c = np.asarray(c, float); r = np.asarray(r, float); Rm = rot_matrix(rx, ry, rz)
    def pt(i, k):
        th = math.pi * i / rings; ph = 2 * math.pi * k / seg
        return c + Rm @ (np.array([math.sin(th) * math.cos(ph), math.cos(th), math.sin(th) * math.sin(ph)]) * r)
    for i in range(rings):
        for k in range(seg):
            a, b, cc, d = pt(i, k), pt(i, k + 1), pt(i + 1, k + 1), pt(i + 1, k)
            if i == 0: m.tri(a, cc, d, col)
            elif i == rings - 1: m.tri(a, b, cc, col)
            else: m.quad(a, b, cc, d, col)


def surface(c, r, dy, dz, out=0.0):
    """Point on the +x side of an ellipsoid (centre c, radii r) at height dy and side dz."""
    v = 1 - (dy / r[1]) ** 2 - (dz / r[2]) ** 2
    return np.array([c[0] + r[0] * math.sqrt(max(v, 0.0)) + out, c[1] + dy, c[2] + dz])


def limb(m, a, b, r0, r1, col, seg=8):
    a = np.asarray(a, float); b = np.asarray(b, float)
    m.cyl(a, b, r0, col, r1=r1, seg=seg, caps=False)
    ellipsoid(m, a, (r0, r0, r0), col, seg=seg, rings=4)
    ellipsoid(m, b, (r1, r1, r1), col, seg=seg, rings=4)


def glossy_eye(m, c, r, col='#2a1a14', shine=True):
    ellipsoid(m, c, (r * 0.6, r * 1.1, r), col, seg=10, rings=6)
    if shine:
        ellipsoid(m, np.asarray(c) + [r * 0.5, r * 0.45, r * 0.3], (r * 0.2, r * 0.3, r * 0.3), '#ffffff', seg=6, rings=3)


# ------------------------------------------------------------------ people
SKIN = '#f6d3b6'
HEAD_R = 0.25


def head(m, c, hair='#5b3a26', style='short', skin=SKIN, glasses=None, headband=None, cap=None, smile=True):
    c = np.asarray(c, float); R = HEAD_R; FR = (R * 0.95, R, R * 0.95)
    ellipsoid(m, c, FR, skin, seg=16, rings=9)
    for s in (-1, 1):
        ellipsoid(m, c + [R * 0.0, -R * 0.05, s * R * 0.95], (R * 0.12, R * 0.2, R * 0.1), skin, seg=6, rings=4)
        ellipsoid(m, surface(c, FR, -R * 0.02, s * R * 0.36, -R * 0.04), (R * 0.06, R * 0.13, R * 0.085), '#2a1d18', seg=7, rings=4)   # eyes
        m.box(surface(c, FR, R * 0.22, s * R * 0.38, -R * 0.01), (R * 0.04, R * 0.05, R * 0.26), hair, rz=0.0)                  # brows
        ellipsoid(m, surface(c, FR, -R * 0.3, s * R * 0.58, -R * 0.05), (R * 0.05, R * 0.09, R * 0.15), '#f3a5a0', seg=6, rings=3)
    if smile:
        for s in (-1, 1):
            m.box(surface(c, FR, -R * 0.42, s * R * 0.07, -0.004), (R * 0.04, R * 0.04, R * 0.16), '#a8443c', ry=s * 0.5)
    ellipsoid(m, surface(c, FR, -R * 0.14, 0, -R * 0.04), (R * 0.07, R * 0.08, R * 0.07), skin, seg=6, rings=3)
    # hair
    if style != 'bald':
        ellipsoid(m, c + [-R * 0.1, R * 0.16, 0], (R * 1.0, R * 0.92, R * 1.03), hair, seg=16, rings=8)
    if style in ('short', 'messy'):
        for dz, dy, rr in ((-0.55, 0.55, 0.3), (-0.18, 0.62, 0.32), (0.2, 0.6, 0.32), (0.55, 0.52, 0.28)):
            ellipsoid(m, c + [R * 0.62, R * dy, R * dz], (R * 0.3, R * 0.26, R * rr), hair, seg=8, rings=5, rz=-0.5)
        if style == 'messy':
            for dx, dz in ((0.1, -0.3), (-0.2, 0.25), (-0.45, -0.1)):
                ellipsoid(m, c + [R * dx, R * 0.95, R * dz], (R * 0.25, R * 0.2, R * 0.22), hair, seg=7, rings=4, rz=0.4)
    if style == 'ponytail':
        ellipsoid(m, c + [R * 0.55, R * 0.55, 0], (R * 0.4, R * 0.25, R * 0.9), hair, seg=10, rings=5, rz=-0.4)
        ellipsoid(m, c + [-R * 0.95, R * 0.35, 0], (R * 0.18, R * 0.18, R * 0.18), hair, seg=8, rings=4)
        pts = [c + [-R * 1.05, R * 0.3, 0], c + [-R * 1.35, R * 0.0, 0], c + [-R * 1.4, -R * 0.5, 0], c + [-R * 1.25, -R * 0.9, 0]]
        for k, (a, b) in enumerate(zip(pts[:-1], pts[1:])):
            limb(m, a, b, R * (0.28 - k * 0.06), R * (0.22 - k * 0.06), hair)
    if style == 'bob':
        ellipsoid(m, c + [-R * 0.32, -R * 0.12, 0], (R * 0.85, R * 0.95, R * 1.1), hair, seg=16, rings=8)
        ellipsoid(m, c + [R * 0.62, R * 0.5, 0], (R * 0.38, R * 0.3, R * 0.92), hair, seg=10, rings=5)              # straight fringe
    if style == 'wavy':
        ellipsoid(m, c + [R * 0.55, R * 0.5, 0], (R * 0.42, R * 0.3, R * 0.95), hair, seg=10, rings=5, rz=-0.3)
        for k in range(7):
            a = -1.3 + k * 0.43
            for s in (-1, 1):
                p = c + [-R * 0.25 + math.cos(a) * 0.0, -R * (0.15 + 0.12 * (k % 2)) - R * 0.1 * k, s * R * (0.92 - 0.02 * k)]
                ellipsoid(m, p + [-R * 0.1 * k, 0, 0], (R * 0.32, R * 0.3, R * 0.22), hair, seg=8, rings=5)
        ellipsoid(m, c + [-R * 0.6, -R * 0.4, 0], (R * 0.6, R * 0.8, R * 0.9), hair, seg=12, rings=6)
    if style == 'grey':
        for dz in (-0.5, 0, 0.5):
            ellipsoid(m, c + [R * 0.55, R * 0.55, R * dz], (R * 0.3, R * 0.25, R * 0.35), hair, seg=8, rings=4, rz=-0.5)
    if headband:                                                                              # band over the head, ear to ear
        for k in range(10):
            t0, t1 = -math.pi / 2 + k * math.pi / 10, -math.pi / 2 + (k + 1) * math.pi / 10
            p0 = c + [R * 0.25, R * 1.03 * math.cos(t0), R * 1.07 * math.sin(t0)]
            p1 = c + [R * 0.25, R * 1.03 * math.cos(t1), R * 1.07 * math.sin(t1)]
            m.cyl(p0, p1, R * 0.07, headband, seg=6)
    if glasses:
        for s in (-1, 1):
            p = surface(c, FR, -R * 0.02, s * R * 0.36, R * 0.04)
            m.torus(p, R * 0.17, R * 0.025, glasses, normal_axis=0, seg=14, tube=4)
            m.cyl(p + [0, 0, s * R * 0.17], c + [R * 0.2, -R * 0.02, s * R * 0.97], R * 0.02, glasses, seg=4)
        m.cyl(surface(c, FR, 0, -R * 0.19, R * 0.04), surface(c, FR, 0, R * 0.19, R * 0.04), R * 0.02, glasses, seg=4)
    if cap:
        ellipsoid(m, c + [-R * 0.05, R * 0.4, 0], (R * 1.03, R * 0.66, R * 1.05), cap, seg=16, rings=7)
        m.box(c + [R * 0.95, R * 0.5, 0], (R * 0.9, R * 0.08, R * 1.25), cap, rz=-0.12)


def torso(m, hip, sh, top, pants, open_jacket=None, stripes=None, hood=None):
    hip = np.asarray(hip, float); sh = np.asarray(sh, float)
    d = sh - hip; L = np.linalg.norm(d); ang = math.atan2(d[1], d[0]) - math.pi / 2
    ellipsoid(m, hip, (0.2, 0.15, 0.24), pants, seg=12, rings=6)
    mid = (hip + sh) / 2 + d * 0.06
    ellipsoid(m, mid, (0.21, L * 0.62, 0.27), top, seg=14, rings=8, rz=ang)
    if open_jacket:                                                                    # t-shirt showing between the open zip
        ellipsoid(m, mid + [0.02, 0.02, 0], (0.205, L * 0.56, 0.1), open_jacket, seg=10, rings=6, rz=ang)
    if stripes:
        for k in range(4):
            p = hip + d * (0.3 + k * 0.16)
            m.torus(p + [0, 0, 0], 0.235 - 0.005 * k, 0.018, stripes, normal_axis=1, seg=16, tube=3)
    if hood:                                                                           # hood folded behind the neck
        ellipsoid(m, sh + [-0.15, 0.02, 0], (0.12, 0.12, 0.2), hood, seg=10, rings=5)
        for s in (-1, 1):
            m.cyl(sh + [0.15, 0.0, s * 0.06], sh + [0.2, -0.18, s * 0.06], 0.012, '#f2efe8', seg=4)
    m.cyl(sh, sh + [0.02, 0.12, 0], 0.075, SKIN, seg=8)


def arm(m, sh, hand, sleeve_col, skin=SKIN, short=False, bend=(0, 0, 0)):
    sh = np.asarray(sh, float); hand = np.asarray(hand, float)
    elbow = (sh + hand) / 2 + np.asarray(bend, float)
    limb(m, sh, elbow, 0.078, 0.068, sleeve_col)
    if short:
        limb(m, elbow, hand, 0.058, 0.05, skin)
    else:
        cuff = elbow + (hand - elbow) * 0.78
        limb(m, elbow, cuff, 0.068, 0.062, sleeve_col)
        limb(m, cuff, hand, 0.05, 0.048, skin)
    ellipsoid(m, hand, (0.065, 0.07, 0.06), skin, seg=8, rings=4)


def shoe(m, at, col='#2b2f3d', sole='#efeae0', boot=False):
    at = np.asarray(at, float)
    if boot:
        m.cyl(at + [0, 0.02, 0], at + [0, 0.26, 0], 0.085, col, r1=0.08, seg=8)
    ellipsoid(m, at + [0.07, 0.045, 0], (0.15, 0.065, 0.08), col, seg=10, rings=5)
    m.box(at + [0.07, 0.008, 0], (0.29, 0.022, 0.15), sole)


# ------------------------------------------------------------------ walking person (separate limbs)
WALK = {'hip': 1.18, 'shoulder': 1.78, 'leg': 1.12, 'arm': 0.62}


def walker_body(top, pants, hair, style, cap=None, bag=None):
    m = CMesh()
    hip = np.array([0, WALK['hip'], 0]); sh = np.array([0.02, WALK['shoulder'], 0])
    torso(m, hip, sh, top, pants)
    head(m, sh + [0.05, 0.38, 0], hair, style, cap=cap)
    if bag:
        ellipsoid(m, hip + [0.0, 0.05, -0.27], (0.14, 0.12, 0.06), bag, seg=10, rings=5)
        a, b = sh + [0.05, 0.03, 0.2], hip + [0.02, 0.15, -0.26]
        for t in np.linspace(0, 1, 7)[:-1]:
            p0 = a + (b - a) * t; p1 = a + (b - a) * (t + 1 / 6)
            m.cyl(p0 + [0.2 * math.sin(math.pi * t), 0, 0], p1 + [0.2 * math.sin(math.pi * (t + 1 / 6)), 0, 0], 0.016, bag, seg=4)
    return m


def walker_leg(pants, shoe_col, boot=False):
    m = CMesh(); L = WALK['leg']
    limb(m, (0, 0, 0), (0, -L * 0.5, 0), 0.1, 0.085, pants)
    limb(m, (0, -L * 0.5, 0), (0, -L + 0.07, 0), 0.085, 0.07, pants)
    shoe(m, (0, -L, 0), shoe_col, '#5a3a24' if boot else '#efeae0', boot=boot)
    return m


def walker_arm(top):
    m = CMesh(); L = WALK['arm']
    arm(m, (0, 0, 0), (0.02, -L, 0), top, bend=(0.03, 0, 0))
    return m


# ------------------------------------------------------------------ sitting person (origin = seat point under the hips)
def sitter(top, pants, hair, style, shoes, sole='#efeae0', holding=None, glasses=None, headband=None, stripes=None):
    m = CMesh()
    hip = np.array([-0.05, 0.12, 0]); sh = np.array([-0.12, 0.72, 0])
    torso(m, hip, sh, top, pants, stripes=stripes)
    head(m, sh + [0.07, 0.37, 0], hair, style, glasses=glasses, headband=headband)
    for s in (-1, 1):
        h = hip + [0, -0.02, s * 0.12]
        knee = np.array([0.45, 0.06, s * 0.14]); foot = np.array([0.52, -0.6, s * 0.15])
        limb(m, h, knee, 0.105, 0.09, pants)
        limb(m, knee, foot + [0, 0.07, 0], 0.085, 0.07, pants)
        shoe(m, foot, shoes, sole)
    if holding == 'book':
        bk = np.array([0.36, 0.38, 0])
        m.box(bk, (0.04, 0.3, 0.42), '#b53a32', rz=0.6)
        m.box(bk + [0.025, 0.01, 0], (0.03, 0.27, 0.38), '#fbf5e6', rz=0.6)
        for s in (-1, 1):
            arm(m, sh + [0.0, -0.05, s * 0.25], bk + [-0.06, -0.08, s * 0.18], top, bend=(-0.05, -0.06, s * 0.08))
    elif holding == 'phone':
        ph = np.array([0.4, 0.32, 0.02])
        m.box(ph, (0.03, 0.18, 0.1), '#2d2d33', rz=0.7)
        for s in (-1, 1):
            arm(m, sh + [0.0, -0.05, s * 0.25], ph + [-0.04, -0.05, s * 0.07], top, bend=(-0.04, -0.08, s * 0.1))
    return m
