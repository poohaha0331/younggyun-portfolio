"""Low-poly toy props for the lake park, built in code with palette colours.

Every builder returns a Mesh (positions / normals / palette-u per vertex / indices) in local
coordinates: +y up, +z = front of the building. Colliders are returned as (centre, size) boxes.
"""
import math
import numpy as np
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from scipy.spatial import Delaunay

# palette u coordinates (static/palette.png cells)
C = {
    'white': 0.734375, 'grey': 0.140625, 'dark': 0.203125, 'darkbrown': 0.078125, 'brown': 0.171875,
    'wood': 0.453125, 'cream': 0.046875, 'sky': 0.109375, 'green': 0.296875, 'olive': 0.390625,
    'orange': 0.484375, 'red': 0.515625, 'crimson': 0.609375, 'pink': 0.671875, 'peach': 0.578125,
    'purple': 0.640625, 'black': 0.703125, 'tan': 0.421875, 'yellow': 98 / 128, 'mustard': 0.265625,
}


def rot_matrix(rx=0.0, ry=0.0, rz=0.0):
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Ry @ Rx @ Rz


class Mesh:
    def __init__(self):
        self.P, self.N, self.U, self.I = [], [], [], []

    def tri(self, a, b, c, col, n=None):
        a, b, c = map(np.asarray, (a, b, c))
        if n is None:
            n = np.cross(b - a, c - a); L = np.linalg.norm(n)
            if L < 1e-12: return
            n = n / L
        base = len(self.P)
        self.P += [a, b, c]; self.N += [n, n, n]; self.U += [C[col]] * 3; self.I += [base, base + 1, base + 2]

    def quad(self, a, b, c, d, col):
        self.tri(a, b, c, col); self.tri(a, c, d, col)

    def box(self, centre, size, col, rx=0.0, ry=0.0, rz=0.0):
        c = np.asarray(centre, float); h = np.asarray(size, float) / 2; R = rot_matrix(rx, ry, rz)
        v = lambda x, y, z: c + R @ (np.array([x, y, z]) * h)
        f = [((-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)),      # +z
             ((1, -1, -1), (-1, -1, -1), (-1, 1, -1), (1, 1, -1)),  # -z
             ((1, -1, 1), (1, -1, -1), (1, 1, -1), (1, 1, 1)),      # +x
             ((-1, -1, -1), (-1, -1, 1), (-1, 1, 1), (-1, 1, -1)),  # -x
             ((-1, 1, 1), (1, 1, 1), (1, 1, -1), (-1, 1, -1)),      # +y
             ((-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1))]  # -y
        for q in f:
            self.quad(*[v(*p) for p in q], col)

    def cyl(self, p0, p1, r0, col, r1=None, seg=10, caps=True):
        r1 = r0 if r1 is None else r1
        p0 = np.asarray(p0, float); p1 = np.asarray(p1, float); ax = p1 - p0; L = np.linalg.norm(ax); ax /= L
        t = np.array([1.0, 0, 0]) if abs(ax[0]) < 0.9 else np.array([0, 0, 1.0])
        u = np.cross(ax, t); u /= np.linalg.norm(u); w = np.cross(ax, u)
        ring = lambda p, r: [p + r * (math.cos(2 * math.pi * k / seg) * u + math.sin(2 * math.pi * k / seg) * w) for k in range(seg)]
        A, B = ring(p0, r0), ring(p1, r1)
        for k in range(seg):
            k2 = (k + 1) % seg
            self.quad(A[k], A[k2], B[k2], B[k], col)
        if caps:
            for k in range(seg):
                k2 = (k + 1) % seg
                if r0 > 1e-4: self.tri(p0, A[k2], A[k], col)
                if r1 > 1e-4: self.tri(p1, B[k], B[k2], col)

    def torus(self, centre, R, r, col, normal_axis=2, seg=16, tube=6):
        c = np.asarray(centre, float)
        def pt(i, j):
            a = 2 * math.pi * i / seg; b = 2 * math.pi * j / tube
            x = (R + r * math.cos(b)) * math.cos(a); y = (R + r * math.cos(b)) * math.sin(a); z = r * math.sin(b)
            p = np.array([x, y, z])
            if normal_axis == 0: p = np.array([z, y, x])
            elif normal_axis == 1: p = np.array([x, z, y])
            return c + p
        for i in range(seg):
            for j in range(tube):
                self.quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), col)

    def add(self, other, offset=(0, 0, 0), ry=0.0):
        R = rot_matrix(0, ry, 0); o = np.asarray(offset, float); base = len(self.P)
        self.P += [o + R @ p for p in other.P]; self.N += [R @ n for n in other.N]; self.U += list(other.U)
        self.I += [base + i for i in other.I]

    def text(self, s, centre, height, depth, col, ry=0.0, font='archivo', align='center'):
        for P, N, I, x0 in text_glyphs(s, height, depth, font, align):
            R = rot_matrix(0, ry, 0); base = len(self.P)
            for p, n in zip(P, N):
                self.P.append(np.asarray(centre) + R @ (p + np.array([x0, 0, 0]))); self.N.append(R @ n); self.U.append(C[col])
            self.I += [base + i for i in I]

    def arrays(self):
        P = np.array(self.P, np.float32); N = np.array(self.N, np.float32)
        U = np.stack([np.array(self.U, np.float32), np.full(len(self.U), 0.5, np.float32)], 1)
        I = np.array(self.I, np.uint32)
        # merge identical vertices (same position, normal and colour) to keep the files small
        key = np.round(np.hstack([P, N * 0.5, U[:, :1]]) * 2000).astype(np.int64)
        _, first, inverse = np.unique(key, axis=0, return_index=True, return_inverse=True)
        return P[first], N[first], U[first], inverse.ravel().astype(np.uint32)[I]


# ------------------------------------------------------------------ extruded text
FONT_FILES = {
    'archivo': ('/usr/share/fonts/truetype/google-fonts/ofl/archivoblack/ArchivoBlack-Regular.ttf', None),
    'kr': ('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', 1),        # Noto Sans CJK KR Bold (OFL)
    'kr-regular': ('/usr/share/fonts/opentype/noto/NotoSansCJK-Medium.ttc', 1),
}
_fonts = {}
def _get_font(name):
    if name not in _fonts:
        path, num = FONT_FILES[name]
        f = TTFont(path, fontNumber=num) if num is not None else TTFont(path)
        _fonts[name] = (f, f.getGlyphSet(), f.getBestCmap(), f['OS/2'].sCapHeight or 700)
    return _fonts[name]


def _contours(ch, steps=4, font='archivo'):
    _font, _gs, _cmap, _cap = _get_font(font)
    pen = DecomposingRecordingPen(_gs); _gs[_cmap[ord(ch)]].draw(pen)
    out, cur = [], []
    def quad(p0, p1, p2):
        t = np.linspace(0, 1, steps + 1)[1:, None]; return list((1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t ** 2 * p2)
    for op, args in pen.value:
        if op == 'moveTo': cur = [np.array(args[0], float)]
        elif op == 'lineTo': cur.append(np.array(args[0], float))
        elif op == 'qCurveTo':
            pts = [np.array(p, float) for p in args if p is not None]; on = pts[-1]; offs = pts[:-1]; p0 = cur[-1]
            for k, c in enumerate(offs):
                nxt = (c + offs[k + 1]) / 2 if k + 1 < len(offs) else on
                cur += quad(p0, c, nxt); p0 = nxt
        elif op == 'curveTo':
            p0 = cur[-1]; c1, c2, p3 = [np.array(p, float) for p in args]
            t = np.linspace(0, 1, steps + 1)[1:, None]
            cur += list((1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t ** 2 * c2 + t ** 3 * p3)
        elif op in ('closePath', 'endPath'):
            if len(cur) > 2:
                if np.allclose(cur[0], cur[-1]): cur = cur[:-1]
                out.append(np.array(cur))
            cur = []
    return out


def _inside(points, contours):
    res = np.zeros(len(points), bool); x, y = points[:, 0], points[:, 1]
    for c in contours:
        for (x1, y1), (x2, y2) in zip(c, np.roll(c, -1, axis=0)):
            res ^= ((y1 > y) != (y2 > y)) & (x < (x2 - x1) * (y - y1) / (y2 - y1 + 1e-12) + x1)
    return res


def _subdiv(c, m):
    out = []
    for i in range(len(c)):
        a, b = c[i], c[(i + 1) % len(c)]; n = max(1, int(np.ceil(np.linalg.norm(b - a) / m)))
        out += [a + (b - a) * k / n for k in range(n)]
    return np.array(out)


def text_width(s, height, font='archivo'):
    _font, _gs, _cmap, _cap = _get_font(font)
    return sum(_font['hmtx'][_cmap[ord(ch)]][0] for ch in s) * height / _cap


def text_glyphs(s, height, depth, font='archivo', align='center'):
    """Yields (P, N, I, x_offset) per glyph, the whole string centred on x, baseline-centred on y."""
    _font, _gs, _cmap, _cap = _get_font(font)
    sc = height / _cap; hz = depth / 2; res = []; x = 0.0
    for ch in s:
        adv = _font['hmtx'][_cmap[ord(ch)]][0] * sc
        if ch == ' ':
            x += adv; continue
        cons = [c * sc for c in _contours(ch, font=font)]
        pts = np.vstack([_subdiv(c, height * (0.05 if font == 'archivo' else 0.1)) for c in cons])
        tri = Delaunay(pts); faces = tri.simplices[_inside(pts[tri.simplices].mean(1), cons)]
        P, N, I = [], [], []
        def add(a, b, c, n):
            b0 = len(P); P.extend([a, b, c]); N.extend([n, n, n]); I.extend([b0, b0 + 1, b0 + 2])
        for f in faces:
            a, b, c = pts[f]
            if (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0: b, c = c, b
            add(np.array([*a, hz]), np.array([*b, hz]), np.array([*c, hz]), np.array([0, 0, 1.0]))
            add(np.array([*a, -hz]), np.array([*c, -hz]), np.array([*b, -hz]), np.array([0, 0, -1.0]))
        for c in cons:
            for i in range(len(c)):
                a, b = c[i], c[(i + 1) % len(c)]; e = b - a; L = np.linalg.norm(e)
                if L < 1e-9: continue
                n = np.array([e[1] / L, -e[0] / L, 0])
                if _inside(((a + b) / 2 + n[:2] * 1e-3)[None], cons)[0]: n = -n; a, b = b, a
                p1, p2, p3, p4 = [np.array(v) for v in ([*a, hz], [*b, hz], [*b, -hz], [*a, -hz])]
                add(p1, p4, p3, n); add(p1, p3, p2, n)
        res.append([np.array(P), np.array(N), I, x]); x += adv
    total = x
    for r in res:
        if align == 'center':
            r[3] -= total / 2
        r[0][:, 1] -= height / 2
    return [tuple(r) for r in res]


# ------------------------------------------------------------------ buildings
def store():
    """Convenience store with see-through windows: open window frames, lit interior with shelves of products."""
    m = Mesh(); W, D, H = 11.0, 7.0, 4.2; t = 0.2
    zf = D / 2 - t / 2
    # walls (front wall built around the openings)
    m.box((0, H / 2, -D / 2 + t / 2), (W, H, t), 'white')
    for sx in (-1, 1):
        m.box((sx * (W / 2 - t / 2), H / 2, 0), (t, H, D), 'white')
    m.box((0, 0.25, zf), (W, 0.5, t), 'white')                       # below the windows
    m.box((0, 2.4 + (H - 2.4) / 2, zf), (W, H - 2.4, t), 'white')      # above the windows
    for x0, x1 in ((-W / 2, -5.2), (-1.4, -0.95), (0.95, 1.4), (5.2, W / 2)):
        m.box(((x0 + x1) / 2, 1.45, zf), (x1 - x0, 1.9, t), 'white')
    m.box((0, 0.02, 0), (W - 0.1, 0.04, D - 0.1), 'grey')              # floor
    m.box((0, H - 0.05, 0), (W - 0.1, 0.1, D - 0.1), 'white')          # ceiling
    m.box((0, 0.2, 0), (W + 0.12, 0.4, D + 0.12), 'grey') if False else None
    m.box((0, H + 0.2, 0), (W + 0.6, 0.4, D + 0.6), 'dark')
    m.box((0, 3.5, D / 2 + 0.1), (W + 0.2, 1.1, 0.2), 'green')
    m.box((0, 2.88, D / 2 + 0.12), (W + 0.2, 0.16, 0.22), 'orange')
    m.box((0, 2.7, D / 2 + 0.12), (W + 0.2, 0.12, 0.22), 'purple')
    m.text('STORE 24', (0, 3.5, D / 2 + 0.26), 0.72, 0.12, 'white')
    # window frames (no pane = transparent) with a couple of thin glints
    for sx in (-1, 1):
        cx = sx * 3.3
        for x in (cx - 1.9, cx - 0.63, cx + 0.63, cx + 1.9):
            m.box((x, 1.45, D / 2 + 0.02), (0.07, 1.9, 0.07), 'grey')
        m.box((cx, 0.5, D / 2 + 0.02), (3.85, 0.07, 0.09), 'grey')
        m.box((cx, 2.4, D / 2 + 0.02), (3.85, 0.07, 0.09), 'grey')
        m.box((cx - 0.9, 1.7, D / 2 + 0.01), (0.05, 0.9, 0.02), 'white', rz=0.6)
        m.box((sx * (W / 2 + 0.03), 1.6, sx * 1.6), (0.08, 1.6, 2.0), 'sky')
    for x in (-0.95, 0.95):
        m.box((x, 1.3, D / 2 + 0.02), (0.08, 2.6, 0.09), 'dark')
    m.box((0, 2.6, D / 2 + 0.02), (1.98, 0.08, 0.09), 'dark')
    m.box((0, 1.2, D / 2 + 0.02), (1.8, 0.06, 0.06), 'grey')
    # interior: shelves full of products, counter with register
    prod = ['red', 'yellow', 'sky', 'green', 'orange', 'pink', 'purple', 'white', 'crimson']
    k = 0
    for x in (-3.9, -1.9, 2.3):
        m.box((x, 0.75, -0.6), (0.9, 1.5, 3.6), 'tan')
        for level in (0.45, 0.85, 1.25):
            for side in (-1, 1):
                for zz in np.linspace(-2.1, 0.9, 7):
                    c = prod[k % len(prod)]; k += 1
                    m.box((x + side * 0.38, level + 0.13, zz), (0.16, 0.26, 0.32), c)
    for zz in np.linspace(-2.5, 2.5, 3):
        pass
    for x in np.linspace(-4.8, 4.8, 12):                                  # back wall fridges
        m.box((x, 1.1, -D / 2 + 0.45), (0.78, 2.0, 0.5), 'sky' if int(round(x * 10)) % 2 else 'white')
        for level in (0.6, 1.1, 1.6):
            m.box((x, level, -D / 2 + 0.72), (0.6, 0.3, 0.05), prod[(k := k + 1) % len(prod)])
    m.box((4.2, 0.55, 1.6), (1.6, 1.1, 0.8), 'wood')
    m.box((4.2, 1.18, 1.6), (0.5, 0.25, 0.4), 'dark')
    m.box((2.6, H + 0.8, -1.6), (1.6, 0.8, 1.3), 'grey')
    m.box((-3.0, H + 0.6, -1.8), (1.0, 0.4, 1.0), 'grey')
    # outside: see-through drink cooler and a small parasol table
    vx, vz = -W / 2 + 0.9, D / 2 + 0.7
    m.box((vx, 0.85, vz - 0.3), (1.0, 1.7, 0.1), 'dark')                  # back
    for sx in (-1, 1):
        m.box((vx + sx * 0.46, 0.85, vz), (0.08, 1.7, 0.7), 'red')
    m.box((vx, 1.66, vz), (1.0, 0.08, 0.7), 'red')
    m.box((vx, 0.06, vz), (1.0, 0.12, 0.7), 'red')
    m.box((vx, 1.5, vz + 0.34), (0.84, 0.18, 0.04), 'white')
    for i, level in enumerate((0.3, 0.68, 1.06)):
        m.box((vx, level - 0.04, vz), (0.84, 0.03, 0.6), 'grey')
        for j_, xx in enumerate(np.linspace(-0.3, 0.3, 4)):
            c = prod[(i * 4 + j_) % len(prod)]
            m.cyl((vx + xx, level - 0.02, vz + 0.05), (vx + xx, level + 0.22, vz + 0.05), 0.06, c, seg=6)
            m.cyl((vx + xx, level + 0.22, vz + 0.05), (vx + xx, level + 0.3, vz + 0.05), 0.03, 'white', seg=5)
    for sx in (-1, 1):
        m.box((vx + sx * 0.42, 0.85, vz + 0.34), (0.06, 1.62, 0.04), 'grey')
    table(m, (W / 2 - 1.2, 0, D / 2 + 2.2), 'orange')
    cols = [((0, H / 2 + 0.2, 0), (W + 0.6, H + 0.4, D + 0.6)), ((vx, 0.85, vz), (1.0, 1.7, 0.7)),
            ((W / 2 - 1.2, 0.6, D / 2 + 2.2), (1.2, 1.2, 1.2))]
    return m, cols


def table(m, at, umbrella_col, chairs=True):
    x, y, z = at
    m.cyl((x, y, z), (x, y + 0.72, z), 0.06, 'grey')
    m.cyl((x, y + 0.72, z), (x, y + 0.78, z), 0.6, 'white', seg=14)
    m.cyl((x, y + 0.78, z), (x, y + 2.35, z), 0.04, 'grey', caps=False)
    m.cyl((x, y + 2.05, z), (x, y + 2.55, z), 1.35, umbrella_col, r1=0.06, seg=12)
    if chairs:
        for a in (0.3, 0.3 + math.pi):
            cx, cz = x + 0.95 * math.cos(a), z + 0.95 * math.sin(a)
            m.box((cx, 0.45, cz), (0.45, 0.08, 0.45), 'wood')
            for dx in (-0.18, 0.18):
                for dz in (-0.18, 0.18):
                    m.box((cx + dx, 0.22, cz + dz), (0.05, 0.44, 0.05), 'wood')


def cafe():
    """Cafe with see-through front windows and door: counter, espresso machine, cake case and tables inside."""
    m = Mesh(); W, D, H = 9.0, 7.0, 4.0; t = 0.2
    zf = D / 2 - t / 2
    m.box((0, H / 2, -D / 2 + t / 2), (W, H, t), 'cream')
    for sx in (-1, 1):
        m.box((sx * (W / 2 - t / 2), H / 2, 0), (t, H, D), 'cream')
    m.box((0, 0.3, zf), (W, 0.6, t), 'cream')
    m.box((0, 2.9 + (H - 2.9) / 2, zf), (W, H - 2.9, t), 'cream')
    for x0, x1 in ((-W / 2, -3.9), (-0.9, -0.7), (0.7, 0.9), (3.9, W / 2)):
        m.box(((x0 + x1) / 2, 1.75, zf), (x1 - x0, 2.3, t), 'cream')
    m.box((0, 0.02, 0), (W - 0.1, 0.04, D - 0.1), 'wood')                 # wooden floor
    m.box((0, H - 0.05, 0), (W - 0.1, 0.1, D - 0.1), 'cream')
    m.box((0, 0.25, 0), (W + 0.12, 0.5, D + 0.12), 'wood') if False else None
    m.box((0, 0.3, D / 2 + 0.02), (W + 0.1, 0.6, 0.06), 'wood')           # wooden skirt outside
    m.box((0, H + 0.15, 0), (W + 0.6, 0.3, D + 0.6), 'brown')
    for sx in (-1, 1):
        m.box((sx * (W / 2 + 0.02), H / 2, D / 2 - 0.02), (0.25, H, 0.25), 'wood')
        cx = sx * 2.4
        for x in (cx - 1.5, cx, cx + 1.5):                                 # open frames = clear glass
            m.box((x, 1.75, D / 2 + 0.02), (0.1, 2.3, 0.1), 'wood')
        m.box((cx, 0.6, D / 2 + 0.03), (3.1, 0.1, 0.14), 'wood')
        m.box((cx, 2.9, D / 2 + 0.03), (3.1, 0.1, 0.14), 'wood')
        m.box((cx - 0.75, 2.1, D / 2 + 0.01), (0.05, 0.8, 0.02), 'white', rz=0.6)
        m.box((sx * (W / 2 + 0.03), 1.9, 0.5), (0.08, 1.6, 2.6), 'sky')
    for x in (-0.7, 0.7):
        m.box((x, 1.3, D / 2 + 0.02), (0.1, 2.6, 0.1), 'wood')
    m.box((0, 2.6, D / 2 + 0.02), (1.5, 0.1, 0.1), 'wood')
    m.box((0, 1.25, D / 2 + 0.02), (1.3, 0.06, 0.06), 'mustard')
    # inside: counter along the back with espresso machine, cake case, menu boards, pendant lamps, tables
    m.box((0, 0.55, -D / 2 + 1.3), (6.0, 1.1, 0.8), 'darkbrown')
    m.box((0, 1.13, -D / 2 + 1.3), (6.2, 0.06, 0.95), 'wood')
    m.box((-1.8, 1.45, -D / 2 + 1.3), (0.9, 0.6, 0.55), 'grey')
    m.box((-1.8, 1.82, -D / 2 + 1.3), (0.9, 0.12, 0.55), 'dark')
    for x in (-2.05, -1.55):
        m.cyl((x, 1.3, -D / 2 + 1.6), (x, 1.42, -D / 2 + 1.6), 0.06, 'white', seg=6)
    m.box((1.4, 1.42, -D / 2 + 1.3), (1.8, 0.55, 0.7), 'white')
    for k, x in enumerate(np.linspace(0.8, 2.0, 4)):
        m.cyl((x, 1.18, -D / 2 + 1.3), (x, 1.36, -D / 2 + 1.3), 0.13, ['pink', 'darkbrown', 'peach', 'cream'][k], seg=8)
    m.box((0, 2.6, -D / 2 + 0.22), (4.6, 1.1, 0.06), 'dark')
    for k in range(4):
        m.box((-1.5 + k * 1.0, 2.6, -D / 2 + 0.26), (0.7, 0.05, 0.02), 'cream')
        m.box((-1.5 + k * 1.0, 2.4, -D / 2 + 0.26), (0.5, 0.05, 0.02), 'cream')
    for x in (-2.5, 0, 2.5):
        m.cyl((x, H - 0.1, 0.2), (x, H - 0.9, 0.2), 0.015, 'black', seg=4, caps=False)
        m.cyl((x, H - 0.9, 0.2), (x, H - 1.15, 0.2), 0.08, 'mustard', r1=0.28, seg=8)
    for x, z in ((-2.6, 1.6), (2.6, 1.6), (0, 2.2)):
        m.cyl((x, 0.04, z), (x, 0.74, z), 0.05, 'dark', seg=6)
        m.cyl((x, 0.74, z), (x, 0.8, z), 0.45, 'wood', seg=10)
        m.cyl((x, 0.8, z), (x, 0.95, z), 0.05, 'white', r1=0.07, seg=6)
        for sx in (-1, 1):
            m.box((x + sx * 0.7, 0.45, z), (0.4, 0.08, 0.4), 'darkbrown')
            m.box((x + sx * 0.88, 0.75, z), (0.06, 0.6, 0.4), 'darkbrown')
            for dz in (-0.15, 0.15):
                m.box((x + sx * 0.7, 0.22, z + dz), (0.05, 0.44, 0.05), 'darkbrown')
    # striped awning
    n = 9; sw = (W + 0.4) / n
    for k in range(n):
        x = -W / 2 - 0.2 + sw * (k + 0.5)
        m.box((x, 3.25, D / 2 + 0.75), (sw, 0.08, 1.6), 'red' if k % 2 == 0 else 'white', rx=0.38)
    m.box((0, H + 0.95, D / 2 - 0.4), (4.4, 1.3, 0.25), 'darkbrown')
    m.text('CAFE', (0, H + 0.95, D / 2 - 0.22), 0.85, 0.12, 'cream')
    m.cyl((W / 2 - 0.9, H + 0.3, -D / 2 + 0.9), (W / 2 - 0.9, H + 1.3, -D / 2 + 0.9), 0.45, 'white', r1=0.55, seg=14)
    m.cyl((W / 2 - 0.9, H + 1.3, -D / 2 + 0.9), (W / 2 - 0.9, H + 1.36, -D / 2 + 0.9), 0.5, 'darkbrown', seg=14)
    m.torus((W / 2 - 0.37, H + 0.85, -D / 2 + 0.9), 0.22, 0.06, 'white', normal_axis=2, seg=10, tube=5)
    table(m, (-2.6, 0, D / 2 + 2.6), 'pink')
    table(m, (2.6, 0, D / 2 + 2.6), 'green')
    for sx in (-1, 1):
        m.box((sx * (W / 2 - 0.4), 0.45, D / 2 + 1.2), (0.6, 0.9, 0.6), 'wood')
        m.cyl((sx * (W / 2 - 0.4), 0.9, D / 2 + 1.2), (sx * (W / 2 - 0.4), 1.3, D / 2 + 1.2), 0.28, 'green', r1=0.4, seg=8)
    cols = [((0, H / 2 + 0.2, 0), (W + 0.6, H + 0.4, D + 0.6)),
            ((-2.6, 0.6, D / 2 + 2.6), (1.2, 1.2, 1.2)), ((2.6, 0.6, D / 2 + 2.6), (1.2, 1.2, 1.2))]
    return m, cols


def kiosk():
    """Bike rental kiosk with open (see-through) windows: helmets, keys, register and a poster inside."""
    m = Mesh(); W, D, H = 4.6, 2.6, 2.8; t = 0.15
    zf = D / 2 - t / 2
    m.box((0, H / 2, -D / 2 + t / 2), (W, H, t), 'dark')
    for sx in (-1, 1):
        m.box((sx * (W / 2 - t / 2), H / 2, 0), (t, H, D), 'dark')
    m.box((0, 0.54, zf), (W, 1.08, t), 'dark')                          # below the windows
    m.box((0, 2.04 + (H - 2.04) / 2, zf), (W, H - 2.04, t), 'dark')      # above
    for x0, x1 in ((-W / 2, -1.75), (-0.75, -0.62), (0.62, 0.75), (1.75, W / 2)):
        m.box(((x0 + x1) / 2, 1.56, zf), (x1 - x0, 0.96, t), 'dark')
    m.box((0, 0.02, 0), (W - 0.1, 0.04, D - 0.1), 'grey')
    m.box((0, H - 0.05, 0), (W - 0.1, 0.1, D - 0.1), 'white')
    m.box((0, 0.15, 0), (W + 0.1, 0.3, D + 0.1), 'grey') if False else None
    m.box((0, 0.15, D / 2 + 0.02), (W + 0.1, 0.3, 0.06), 'grey')
    m.box((0, H + 0.1, 0), (W + 0.3, 0.2, D + 0.3), 'grey')
    m.box((0, H + 0.65, D / 2 - 0.1), (W + 0.2, 0.9, 0.22), 'dark')
    m.text('BIKE RENTAL', (0, H + 0.65, D / 2 + 0.04), 0.42, 0.08, 'white')
    m.box((0, 2.35, D / 2 + 0.55), (3.8, 0.1, 1.1), 'grey', rx=0.2)
    for x in (-1.25, 0, 1.25):                                            # open window frames
        for dx in (-0.5, 0.5):
            m.box((x + dx, 1.56, D / 2 + 0.02), (0.06, 0.96, 0.06), 'grey')
        m.box((x, 2.06, D / 2 + 0.02), (1.06, 0.06, 0.06), 'grey')
        m.box((x - 0.2, 1.7, D / 2 + 0.01), (0.04, 0.5, 0.02), 'white', rz=0.6)
        m.box((x, 2.2, D / 2 + 0.05), (0.3, 0.2, 0.04), 'white')
    m.box((0, 1.1, D / 2 + 0.2), (3.8, 0.08, 0.4), 'wood')                # counter
    m.box((0, 0.62, D / 2 + 0.03), (3.8, 0.75, 0.06), 'white')
    # inside
    m.box((0, 0.5, 0.25), (3.6, 1.0, 0.5), 'wood')                        # inner desk
    m.box((-1.1, 1.15, 0.25), (0.45, 0.3, 0.35), 'dark')                  # register
    m.box((-1.1, 1.35, 0.15), (0.4, 0.2, 0.05), 'sky', rx=-0.4)
    m.box((0.9, 1.04, 0.3), (0.5, 0.06, 0.35), 'white')                   # rental sheets
    m.cyl((0.0, 0.0, -0.35), (0.0, 0.55, -0.35), 0.05, 'grey', seg=6)     # stool
    m.cyl((0.0, 0.55, -0.35), (0.0, 0.62, -0.35), 0.22, 'red', seg=10)
    for k, x in enumerate(np.linspace(-1.6, 1.6, 5)):                      # helmet shelf on the back wall
        m.box((x, 1.45, -D / 2 + 0.3), (0.6, 0.05, 0.3), 'wood') if k % 2 == 0 else None
        col = ['red', 'sky', 'yellow', 'white', 'green'][k]
        m.cyl((x, 1.47, -D / 2 + 0.3), (x, 1.62, -D / 2 + 0.3), 0.17, col, r1=0.12, seg=10)
    m.box((0, 1.45, -D / 2 + 0.3), (3.8, 0.05, 0.32), 'wood')
    m.box((-0.9, 2.1, -D / 2 + 0.16), (1.0, 0.7, 0.03), 'sky')            # poster
    m.box((-0.9, 2.1, -D / 2 + 0.18), (0.7, 0.1, 0.02), 'white')
    for k in range(6):                                                    # key board
        m.box((0.6 + (k % 3) * 0.22, 2.2 - (k // 3) * 0.25, -D / 2 + 0.17), (0.08, 0.14, 0.03), 'mustard')
    m.box((W / 2 + 0.06, 1.45, 0.2), (0.08, 1.9, 1.3), 'sky')
    m.box((-W / 2 - 0.06, 1.6, 0.0), (0.08, 1.4, 1.6), 'white')
    m.cyl((-W / 2 - 0.55, 0, D / 2 + 0.2), (-W / 2 - 0.55, 2.4, D / 2 + 0.2), 0.05, 'grey', caps=False)
    m.box((-W / 2 - 0.55, 2.0, D / 2 + 0.2), (0.7, 0.9, 0.06), 'sky')
    cols = [((0, H / 2 + 0.3, 0), (W + 0.3, H + 0.6, D + 0.3))]
    return m, cols


def bike_rack(length):
    m = Mesh()
    m.cyl((-length / 2, 0.55, 0), (length / 2, 0.55, 0), 0.04, 'grey')
    for x in np.linspace(-length / 2, length / 2, 5):
        m.cyl((x, 0, 0), (x, 0.55, 0), 0.04, 'grey', caps=False)
    return m, [((0, 0.3, 0), (length, 0.6, 0.12))]


def bicycle(frame_col):
    """Along local x (front wheel at +x), wheels touching y = 0."""
    m = Mesh(); R = 0.34
    rear, front = np.array([-0.55, R, 0]), np.array([0.58, R, 0])
    bb = np.array([-0.02, 0.36, 0]); seat = np.array([-0.2, 0.86, 0]); head = np.array([0.42, 0.86, 0])
    for c in (rear, front):
        m.torus(c, R, 0.045, 'black', normal_axis=2, seg=14, tube=5)
        m.cyl(c + [0, 0, -0.05], c + [0, 0, 0.05], 0.05, 'grey', seg=6)
        for k in range(4):
            a = k * math.pi / 4
            m.cyl(c - [R * 0.95 * math.cos(a), R * 0.95 * math.sin(a), 0], c + [R * 0.95 * math.cos(a), R * 0.95 * math.sin(a), 0], 0.008, 'grey', seg=4, caps=False)
    t = 0.035
    for a, b in ((rear, seat), (seat, bb), (bb, rear), (bb, head), (seat, head), (head, front)):
        for dz in ((0,) if not (a is rear or b is rear or b is front) else (-0.05, 0.05)):
            m.cyl(a + [0, 0, dz], b + [0, 0, dz], t, frame_col, seg=6)
    m.cyl(seat, seat + [-0.04, 0.12, 0], 0.025, 'grey', seg=6)
    m.box(seat + [-0.06, 0.16, 0], (0.28, 0.07, 0.15), 'black')
    m.cyl(head, head + [-0.05, 0.22, 0], 0.03, 'grey', seg=6)
    hb = head + [-0.05, 0.22, 0]
    m.cyl(hb + [0, 0, -0.28], hb + [0, 0, 0.28], 0.025, 'grey', seg=6)
    for s in (-1, 1):
        m.cyl(hb + [0, 0, s * 0.2], hb + [0, 0, s * 0.3], 0.035, 'black', seg=6)
    m.box(front + [0.06, 0.62, 0], (0.36, 0.26, 0.42), 'white' if frame_col != 'white' else 'pink')
    m.box(rear + [0, 0.42, 0], (0.42, 0.04, 0.2), 'grey')
    for c in (rear, front):
        m.cyl(c + [-0.25, 0.08, 0], c + [0.25, 0.08, 0], 0.07, frame_col, seg=6, caps=False) if False else None
    return m, [((0, 0.55, 0), (1.75, 1.1, 0.5))]


# ------------------------------------------------------------------ park props
def map_board():
    m = Mesh()
    for sx in (-1, 1):
        m.box((sx * 1.3, 1.1, 0), (0.18, 2.2, 0.18), 'wood')
    m.box((0, 1.55, 0), (2.8, 1.5, 0.12), 'wood')
    m.box((0, 1.5, 0.07), (2.5, 1.2, 0.04), 'green')
    m.cyl((0.1, 1.5, 0.09), (0.1, 1.5, 0.11), 0.35, 'sky', seg=12)              # the lake
    m.cyl((0.1, 1.5, 0.09), (0.1, 1.5, 0.105), 0.5, 'peach', seg=14)
    m.box((0.1, 1.06, 0.1), (0.1, 0.4, 0.02), 'peach')
    m.box((0.1, 0.9, 0.1), (0.25, 0.12, 0.02), 'peach')
    for (x, y) in ((-0.6, 1.95), (0.8, 1.95), (-0.55, 1.05)):
        m.box((x, y, 0.11), (0.22, 0.14, 0.02), 'white')
    m.box((1.0, 1.4, 0.11), (0.12, 0.45, 0.02), 'dark')
    m.box((0, 2.42, 0), (3.0, 0.3, 0.3), 'darkbrown')
    m.text('PARK MAP', (0, 2.42, 0.17), 0.2, 0.04, 'cream')
    return m, [((0, 1.2, 0), (2.9, 2.4, 0.3))]


def signpost(arrows):
    """arrows: list of (label, yaw) - each board points along its local +x after turning by yaw."""
    m = Mesh()
    m.cyl((0, 0, 0), (0, 3.0, 0), 0.1, 'wood', seg=8)
    m.cyl((0, 3.0, 0), (0, 3.15, 0), 0.14, 'darkbrown', seg=8)
    for k, (label, yaw) in enumerate(arrows):
        y = 2.65 - k * 0.45
        b = Mesh()
        L = 0.28 * len(label) * 0.62 + 0.5
        b.box((L / 2 + 0.05, 0, 0), (L, 0.34, 0.06), 'cream')
        b.box((L + 0.12, 0, 0), (0.22, 0.24, 0.06), 'cream', rz=0.785)
        b.text(label, (L / 2 + 0.05, 0, 0.04), 0.2, 0.03, 'darkbrown')
        b.text(label, (L / 2 + 0.05, 0, -0.04), 0.2, 0.03, 'darkbrown', ry=math.pi)
        m.add(b, (0, y, 0), ry=yaw)
    return m, [((0, 1.5, 0), (0.3, 3.0, 0.3))]


def planter(flower_cols=('pink', 'red', 'yellow', 'purple')):
    m = Mesh()
    m.box((0, 0.3, 0), (2.0, 0.6, 1.0), 'wood')
    m.box((0, 0.62, 0), (2.1, 0.06, 1.1), 'darkbrown')
    m.box((0, 0.6, 0), (1.8, 0.04, 0.8), 'brown')
    k = 0
    for x in np.linspace(-0.7, 0.7, 5):
        for z in (-0.2, 0.2):
            h = 0.85 + 0.15 * ((k * 7) % 3) / 2
            m.cyl((x, 0.6, z), (x, h, z), 0.02, 'green', seg=4, caps=False)
            m.box((x, h + 0.06, z), (0.16, 0.12, 0.16), flower_cols[k % len(flower_cols)], ry=k * 0.5)
            m.box((x + 0.07, 0.72, z), (0.12, 0.05, 0.06), 'green', ry=k)
            k += 1
    return m, [((0, 0.35, 0), (2.1, 0.7, 1.1))]


def ice_cream_cart():
    m = Mesh()
    m.box((0, 0.9, 0), (1.8, 0.9, 0.9), 'white')
    m.box((0, 0.9, 0.46), (1.8, 0.35, 0.02), 'pink')
    m.box((0, 1.38, 0), (1.9, 0.08, 1.0), 'sky')
    for sx in (-1, 1):
        m.torus((sx * 0.6, 0.32, 0.47), 0.3, 0.06, 'dark', normal_axis=2, seg=12, tube=5)
        m.torus((sx * 0.6, 0.32, -0.47), 0.3, 0.06, 'dark', normal_axis=2, seg=12, tube=5)
    m.cyl((-0.6, 0.32, -0.5), (-0.6, 0.32, 0.5), 0.04, 'grey', seg=5)
    m.cyl((0.6, 0.32, -0.5), (0.6, 0.32, 0.5), 0.04, 'grey', seg=5)
    m.cyl((1.0, 1.0, -0.3), (1.35, 1.1, -0.3), 0.03, 'grey', seg=5)
    m.cyl((1.0, 1.0, 0.3), (1.35, 1.1, 0.3), 0.03, 'grey', seg=5)
    m.cyl((1.35, 1.1, -0.35), (1.35, 1.1, 0.35), 0.04, 'black', seg=5)
    m.cyl((0, 1.42, 0), (0, 2.6, 0), 0.03, 'grey', caps=False)
    m.cyl((0, 2.35, 0), (0, 2.85, 0), 1.25, 'pink', r1=0.05, seg=12)
    for k, (x, c) in enumerate(((-0.55, 'pink'), (0, 'cream'), (0.55, 'peach'))):
        m.cyl((x, 1.42, 0.1), (x, 1.7, 0.1), 0.09, 'mustard', r1=0.12, seg=6)
        m.box((x, 1.8, 0.1), (0.2, 0.18, 0.2), c)
    m.text('ICE CREAM', (0, 0.9, 0.48), 0.2, 0.03, 'white')
    return m, [((0, 0.9, 0), (2.0, 1.8, 1.1))]


def fire_ring():
    m = Mesh()
    for k in range(10):
        a = k / 10 * 2 * math.pi
        m.box((1.05 * math.cos(a), 0.18, 1.05 * math.sin(a)), (0.42, 0.36, 0.34), 'grey' if k % 2 else 'dark', ry=-a)
    return m, [((0, 0.2, 0), (2.5, 0.4, 2.5))]


def shed():
    m = Mesh(); W, D, H = 3.2, 2.2, 2.4
    m.box((0, H / 2, 0), (W, H, D), 'green')
    for x in np.linspace(-W / 2 + 0.2, W / 2 - 0.2, 8):
        m.box((x, H / 2, D / 2 + 0.02), (0.06, H - 0.1, 0.04), 'olive')
    m.box((0, H + 0.08, 0), (W + 0.3, 0.16, D + 0.3), 'dark')
    m.box((0, 1.0, D / 2 + 0.05), (1.4, 2.0, 0.05), 'olive')
    m.box((0.5, 1.0, D / 2 + 0.09), (0.1, 0.1, 0.05), 'mustard')
    return m, [((0, H / 2 + 0.1, 0), (W + 0.3, H + 0.2, D + 0.3))]


def tire_stack(n=4):
    m = Mesh()
    for k in range(n):
        m.torus((0, 0.12 + k * 0.22, 0), 0.32, 0.11, 'black', normal_axis=1, seg=14, tube=5)
    return m, [((0, n * 0.11 + 0.05, 0), (0.86, n * 0.22 + 0.1, 0.86))]


def repair_stand():
    m = Mesh()
    m.box((0, 0.04, 0), (0.9, 0.08, 0.6), 'dark')
    m.cyl((0, 0.08, 0), (0, 1.3, 0), 0.05, 'red', seg=6)
    m.cyl((0, 1.3, 0), (0.35, 1.45, 0), 0.04, 'red', seg=6)
    m.box((0.4, 1.45, 0), (0.18, 0.14, 0.14), 'dark')
    m.box((0.8, 0.3, 0.2), (0.5, 0.3, 0.3), 'red')
    m.box((0.8, 0.47, 0.2), (0.4, 0.04, 0.2), 'grey')
    return m, [((0.2, 0.7, 0.1), (1.3, 1.4, 0.8))]


def _flat_poly(m, pts, z, col):
    """Filled convex/star-shaped polygon on the board plane (facing +z)."""
    pts = [np.array([p[0], p[1], z]) for p in pts]; c = sum(pts) / len(pts)
    for i in range(len(pts)):
        _ftri(m, c, pts[i], pts[(i + 1) % len(pts)], col)


def _ftri(m, a, b, c, col):
    """Triangle facing +z (counter-clockwise seen from the front)."""
    if (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0: b, c = c, b
    m.tri(a, b, c, col, n=np.array([0, 0, 1.0]))


def _flat_quad(m, a, b, c, d, z, col):
    P = [np.array([q[0], q[1], z]) for q in (a, b, c, d)]
    _ftri(m, P[0], P[1], P[2], col); _ftri(m, P[0], P[2], P[3], col)


def _flat_line(m, pts, width, z, col, closed=False):
    pts = [np.asarray(p, float) for p in pts]; n = len(pts)
    for i in range(n if closed else n - 1):
        a, b = pts[i], pts[(i + 1) % n]; d = b - a; L = np.linalg.norm(d)
        if L < 1e-9: continue
        nrm = np.array([-d[1], d[0]]) / L * width / 2
        _flat_quad(m, a - nrm, b - nrm, b + nrm, a + nrm, z, col)
    for p in pts:                                                     # round joints
        _flat_poly(m, [p + width / 2 * np.array([math.cos(t), math.sin(t)]) for t in np.linspace(0, 2 * math.pi, 10, endpoint=False)], z, col)


def _disk(c, r, n=24, ry=None):
    ry = r if ry is None else ry
    return [np.array([c[0] + r * math.cos(t), c[1] + ry * math.sin(t)]) for t in np.linspace(0, 2 * math.pi, n, endpoint=False)]


def park_board(md):
    """Small 'PARK MAP' notice board: illustrated map on the left (buildings, icons, you-are-here), career timeline on the right."""
    m = Mesh(); W, H0, H1 = 4.2, 0.75, 2.85
    for sx in (-1, 1):
        m.box((sx * (W / 2 + 0.04), (H1 + 0.45) / 2, 0), (0.18, H1 + 0.45, 0.18), 'wood')
    m.box((0, (H0 + H1) / 2, -0.03), (W, H1 - H0, 0.12), 'darkbrown')
    m.box((0, (H0 + H1) / 2, 0.03), (W - 0.2, H1 - H0 - 0.2, 0.02), 'cream')
    m.box((0, H1 + 0.22, 0), (W + 0.3, 0.42, 0.16), 'darkbrown')                      # header
    m.text('PARK MAP', (0, H1 + 0.22, 0.09), 0.24, 0.04, 'cream')
    z0 = 0.045
    # ---- map (left)
    mx0, mx1, my0, my1 = -W / 2 + 0.2, -0.05, H0 + 0.15, H1 - 0.15
    m.box(((mx0 + mx1) / 2, (my0 + my1) / 2, z0), (mx1 - mx0, my1 - my0, 0.01), 'olive')
    wx0, wx1, wz0, wz1 = md['extent']
    s_ = min((mx1 - mx0 - 0.1) / (wx1 - wx0), (my1 - my0 - 0.1) / (wz1 - wz0))
    cxm, cym = (mx0 + mx1) / 2, (my0 + my1) / 2
    wcx, wcz = (wx0 + wx1) / 2, (wz0 + wz1) / 2
    T = lambda x, zz: np.array([cxm + (x - wcx) * s_, cym - (zz - wcz) * s_])
    zr = z0 + 0.008
    (lx, lz), lr = md['lake'], md['lake_r']
    _flat_line(m, [T(lx + md['ring_r'] * math.cos(t), lz + md['ring_r'] * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 40, endpoint=False)], md['ring_w'] * s_ * 1.6, zr, 'cream', closed=True)
    for a_, b_ in md['roads']:
        _flat_line(m, [T(*a_), T(*b_)], 4.5 * s_ * 1.4, zr, 'cream')
    _flat_poly(m, [T(*p) for p in _disk(md['start'], md['start_r'], 20)], zr, 'cream')
    for name, (cx, cz) in md['plazas'].items():
        _flat_poly(m, [T(*p) for p in _disk((cx, cz), 9.0, 16)], zr, 'cream')
    if md.get('track'):
        _flat_line(m, [T(*p) for p in md['track'][::4]], 10 * s_, zr, 'dark', closed=True)
    if md.get('way'):                                                                  # flower road, with dots of flowers on both sides
        _flat_line(m, [T(*p) for p in md['way']], 6.5 * s_ * 1.4, zr, 'cream')
        for k, (x, z) in enumerate(md['dots']):
            _flat_poly(m, [T(*p) for p in _disk((x, z), 1.7, 8)], zr, ('pink', 'yellow', 'purple', 'white')[k % 4])
    _flat_poly(m, [T(*p) for p in _disk((lx, lz), lr, 28)], zr + 0.004, 'sky')
    # icons
    zi = zr + 0.012
    def badge(p, col):
        m.box((p[0], p[1], zi), (0.17, 0.17, 0.03), col)
    labels = []
    for name, (cx, cz) in md['buildings'].items():
        p = T(cx, cz)
        if name == 'store':
            badge(p, 'green'); m.box((p[0], p[1] - 0.015, zi + 0.02), (0.08, 0.07, 0.02), 'white')
            m.torus((p[0], p[1] + 0.03, zi + 0.02), 0.025, 0.007, 'white', normal_axis=2, seg=8, tube=4)
            labels.append(('편의점', p))
        elif name == 'cafe':
            badge(p, 'darkbrown'); m.box((p[0] - 0.01, p[1] - 0.01, zi + 0.02), (0.07, 0.07, 0.02), 'cream')
            m.torus((p[0] + 0.035, p[1] - 0.005, zi + 0.02), 0.02, 0.007, 'cream', normal_axis=2, seg=8, tube=4)
            labels.append(('카페', p))
        elif name == 'rental':
            badge(p, 'sky')
            for dx in (-0.035, 0.035):
                m.torus((p[0] + dx, p[1] - 0.01, zi + 0.02), 0.026, 0.007, 'white', normal_axis=2, seg=10, tube=4)
            m.box((p[0], p[1] + 0.015, zi + 0.02), (0.06, 0.012, 0.01), 'white')
            labels.append(('자전거 대여소', p))
        elif name == 'race':
            badge(p, 'white')
            for i in range(2):
                for j in range(2):
                    if (i + j) % 2 == 0: m.box((p[0] - 0.03 + i * 0.06, p[1] - 0.03 + j * 0.06, zi + 0.02), (0.06, 0.06, 0.01), 'black')
            labels.append(('레이싱', p))
        elif name == 'flower':
            badge(p, 'pink')
            for k in range(5):
                a = k * 2 * math.pi / 5 + math.pi / 2
                m.cyl((p[0] + 0.032 * math.cos(a), p[1] + 0.032 * math.sin(a), zi), (p[0] + 0.032 * math.cos(a), p[1] + 0.032 * math.sin(a), zi + 0.025), 0.025, 'white', seg=8)
            m.cyl((p[0], p[1], zi), (p[0], p[1], zi + 0.032), 0.02, 'yellow', seg=8)
            labels.append(('꽃밭길', p))
    for text, p in labels:
        m.text(text, (p[0], p[1] - 0.15, zi), 0.06, 0.015, 'darkbrown', font='kr')
    m.text('호수', (T(lx, lz)[0], T(lx, lz)[1], zr + 0.01), 0.07, 0.015, 'white', font='kr')
    you = T(*md['board'])
    m.cyl((you[0], you[1] - 0.06, zi), (you[0], you[1] + 0.02, zi + 0.0), 0.0, 'red', r1=0.05, seg=10) if False else None
    m.box((you[0], you[1] - 0.02, zi + 0.01), (0.05, 0.08, 0.03), 'red', rz=0.785)
    m.cyl((you[0], you[1] + 0.035, zi - 0.01), (you[0], you[1] + 0.035, zi + 0.04), 0.045, 'red', seg=12)
    m.cyl((you[0], you[1] + 0.035, zi + 0.04), (you[0], you[1] + 0.035, zi + 0.045), 0.02, 'white', seg=10)
    m.text('현재 위치', (you[0], you[1] - 0.14, zi), 0.06, 0.015, 'red', font='kr')
    # ---- text (right)
    tx0 = 0.12; z = z0 + 0.01
    m.text('최영균 · 경력과 학습', (tx0, H1 - 0.3, z), 0.12, 0.025, 'darkbrown', font='kr', align='left')
    m.box((tx0 + 0.9, H1 - 0.45, z - 0.01), (1.8, 0.015, 0.01), 'tan')
    rows = md['rows']; h = 0.085; room = W / 2 - 0.3 - tx0
    while True:
        col = max(text_width(d, h, 'kr') for d, _ in rows) + 0.12
        widest = col + max(text_width(t, h, 'kr') for _, t in rows)
        if widest <= room: break
        h *= 0.97
    y = H1 - 0.68
    for date, desc in rows:
        m.text(date, (tx0, y, z), h, 0.02, 'red', font='kr', align='left')
        m.text(desc, (tx0 + col, y, z), h, 0.02, 'darkbrown', font='kr', align='left')
        y -= 0.27
    m.text('다가가면 자세한 내용을 볼 수 있어요', (tx0, y - 0.05, z), 0.065, 0.015, 'green', font='kr', align='left')
    m.box((0, H0 + 0.27, z - 0.01), (W - 0.6, 0.012, 0.01), 'tan') if False else None
    credit = 'Based on folio-2025 by Bruno Simon (MIT License) · Music by Kounine (CC0)'
    ch = min(0.042, (W / 2 - 0.2 - tx0) / text_width(credit, 1.0, 'kr-regular'))
    m.text(credit, (tx0, H0 + 0.2, z), ch, 0.01, 'brown', font='kr-regular', align='left')
    cols = [((0, (H1 + 0.45) / 2, 0), (W + 0.3, H1 + 0.45, 0.3))]
    return m, cols


def info_booth():
    """Small park information booth ('i'): the Controls point stands at its counter."""
    m = Mesh(); W, D, H = 2.4, 1.7, 2.3
    m.box((0, H / 2, -D / 2 + 0.06), (W, H, 0.12), 'white')
    for sx in (-1, 1):
        m.box((sx * (W / 2 - 0.06), H / 2, 0), (0.12, H, D), 'white')
    m.box((0, 0.5, D / 2 - 0.06), (W, 1.0, 0.12), 'sky')                    # counter front
    m.box((0, 1.04, D / 2 + 0.05), (W + 0.1, 0.08, 0.35), 'wood')          # counter top
    m.box((0, H - 0.15, D / 2 - 0.06), (W, 0.3, 0.12), 'white')
    m.box((0, H + 0.06, 0), (W + 0.3, 0.12, D + 0.3), 'dark')
    n = 6; sw = (W + 0.3) / n                                              # striped awning
    for k in range(n):
        m.box((-W / 2 - 0.15 + sw * (k + 0.5), H - 0.32, D / 2 + 0.38), (sw, 0.06, 0.8), 'sky' if k % 2 == 0 else 'white', rx=0.35)
    # round "i" sign on the roof
    m.cyl((0, H + 0.12, 0.2), (0, H + 0.5, 0.2), 0.04, 'grey', caps=False)
    m.cyl((0, H + 0.85, 0.12), (0, H + 0.85, 0.28), 0.42, 'sky', seg=20)
    m.cyl((0, H + 0.85, 0.28), (0, H + 0.85, 0.3), 0.36, 'white', seg=20)
    m.box((0, H + 0.76, 0.31), (0.1, 0.32, 0.03), 'sky')
    m.cyl((0, H + 1.02, 0.3), (0, H + 1.02, 0.33), 0.06, 'sky', seg=10)
    m.text('안내소', (0, 0.62, D / 2 + 0.01), 0.2, 0.03, 'white', font='kr')
    # inside: brochure rack and a little screen with arrow keys (= controls)
    m.box((0.55, 1.35, -D / 2 + 0.2), (0.7, 0.5, 0.06), 'dark')
    for dx, dy in ((0, 0.08), (-0.11, -0.04), (0, -0.04), (0.11, -0.04)):
        m.box((0.55 + dx, 1.35 + dy, -D / 2 + 0.24), (0.09, 0.09, 0.02), 'white')
    for k, col in enumerate(('red', 'yellow', 'green', 'pink')):
        m.box((-0.75 + k * 0.17, 1.12, D / 2 - 0.05), (0.13, 0.03, 0.18), col, rx=-0.25)
    # outside: a small "조작법" board on a stand next to the counter
    m.cyl((W / 2 + 0.35, 0, D / 2 + 0.2), (W / 2 + 0.35, 1.1, D / 2 + 0.2), 0.03, 'grey', caps=False)
    m.box((W / 2 + 0.35, 1.25, D / 2 + 0.2), (0.62, 0.42, 0.05), 'wood')
    m.text('조작법', (W / 2 + 0.35, 1.34, D / 2 + 0.24), 0.09, 0.02, 'cream', font='kr')
    for dx, dy in ((0, -0.07), (-0.08, -0.15), (0, -0.15), (0.08, -0.15)):
        m.box((W / 2 + 0.35 + dx, 1.25 + dy + 0.06, D / 2 + 0.235), (0.06, 0.06, 0.015), 'cream')
    cols = [((0, (H + 1.3) / 2, 0), (W + 0.3, H + 1.3, D + 0.3)), ((W / 2 + 0.35, 0.7, D / 2 + 0.2), (0.7, 1.4, 0.2))]
    return m, cols


# ------------------------------------------------------------------ night lights (emissive, shown only at night)
def store_lights():
    m = Mesh(); W, D, H = 11.0, 7.0, 4.2
    for z in (-1.6, 0.9):                                                  # ceiling light strips
        m.box((0, H - 0.13, z), (W - 1.4, 0.05, 0.28), 'white')
    for x in np.linspace(-4.8, 4.8, 12):                                  # glowing fridge fronts (behind the products)
        m.box((x, 1.1, -D / 2 + 0.69), (0.66, 1.8, 0.02), 'white')
    m.text('STORE 24', (0, 3.5, D / 2 + 0.3), 0.72, 0.08, 'white')        # lit sign letters
    m.box((0, 2.88, D / 2 + 0.24), (W + 0.22, 0.17, 0.02), 'white')       # lit stripe under the sign
    vx, vz = -W / 2 + 0.9, D / 2 + 0.7
    m.box((vx, 0.85, vz - 0.24), (0.84, 1.5, 0.02), 'white')              # drink cooler glow
    return m


def cafe_lights():
    m = Mesh(); W, D, H = 9.0, 7.0, 4.0
    for x in (-2.5, 0, 2.5):                                               # pendant lamp bulbs
        m.cyl((x, H - 1.17, 0.2), (x, H - 1.12, 0.2), 0.24, 'white', seg=10)
    m.box((1.4, 1.42, -D / 2 + 1.3 + 0.36), (1.7, 0.45, 0.02), 'white')   # cake case glow
    m.text('CAFE', (0, H + 0.95, D / 2 - 0.18), 0.85, 0.08, 'white')        # lit sign letters
    n = 9; sw = (W + 0.4) / n
    for k in range(n + 1):                                                 # string bulbs along the awning edge
        x = -W / 2 - 0.2 + sw * k
        m.box((x, 2.82, D / 2 + 1.5), (0.13, 0.13, 0.13), 'white')
    return m


def kiosk_lights():
    m = Mesh(); W, D, H = 4.6, 2.6, 2.8
    m.box((0, H - 0.13, 0), (W - 0.7, 0.05, 0.6), 'white')               # ceiling panel
    m.box((0, 2.27, D / 2 + 0.6), (3.4, 0.04, 0.12), 'white', rx=0.2)    # strip under the counter canopy
    m.text('BIKE RENTAL', (0, H + 0.65, D / 2 + 0.06), 0.42, 0.06, 'white')
    m.box((-0.9, 2.1, -D / 2 + 0.2), (0.9, 0.6, 0.01), 'white')           # lit poster
    return m
