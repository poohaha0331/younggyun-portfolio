"""Bicycle + rider vehicle model (replaces Bruno's car visual, keeps his car physics).

Usage: python3 build_bike.py <out.glb>

Chassis local frame: +x forward, +y up, +z right. The physics wheels sit at x = +-0.9.
Everything that moves together is under `bikeBody`, modelled with the ground at y = 0
(VisualVehicle.js puts bikeBody's origin on the ground under the physical wheels).
"""
import json, math, struct, sys
import numpy as np
import props
from props import Mesh

R = 0.55                                   # visual wheel radius
REAR, FRONT = np.array([-0.9, R, 0.0]), np.array([0.9, R, 0.0])
BB = np.array([-0.05, 0.6, 0.0])           # bottom bracket (crank centre)
SEAT = np.array([-0.3, 1.3, 0.0])          # top of the seat tube
HEAD_TOP, HEAD_BOT = np.array([0.6, 1.34, 0.0]), np.array([0.68, 1.02, 0.0])
STEER_X = 0.66                             # steering axis (front assembly pivot)
CRANK = 0.24
HIP = np.array([-0.38, 1.62])              # hip joint (x, y), legs at z = +-0.16
THIGH, SHIN = 0.62, 0.64
SHOULDER = np.array([-0.24, 2.18])
GRIP = np.array([0.4, 1.6, 0.34])          # grips of the swept-back city handlebar (z = +-)


def bezier(p0, p1, p2, p3, n):
    p0, p1, p2, p3 = map(lambda v: np.asarray(v, float), (p0, p1, p2, p3))
    return [(1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3 * p3 for t in np.linspace(0, 1, n + 1)]


def tube(m, pts, r, col, seg=8):
    for a, b in zip(pts[:-1], pts[1:]):
        d = (b - a) / max(np.linalg.norm(b - a), 1e-6) * r * 0.35       # small overlap so the bends close
        m.cyl(a - d, b + d, r, col, seg=seg)


def sphere(m, c, r, col, seg=8):
    c = np.asarray(c, float)
    rings = [(-1.0, 0.0), (-0.7, 0.71), (0.0, 1.0), (0.7, 0.71), (1.0, 0.0)]
    for (y0, r0), (y1, r1) in zip(rings[:-1], rings[1:]):
        m.cyl(c + [0, y0 * r, 0], c + [0, y1 * r, 0], max(r0 * r, 1e-3), col, r1=max(r1 * r, 1e-3), seg=seg, caps=False)


def fender(m, hub, a0, a1, col, n=10, rr=R + 0.09, width=0.16):
    for k in range(n):
        a, b = math.radians(a0 + (a1 - a0) * k / n), math.radians(a0 + (a1 - a0) * (k + 1) / n)
        mid = (a + b) / 2; L = rr * abs(b - a) * 1.08
        c = hub + [math.cos(mid) * rr, math.sin(mid) * rr, 0]
        m.box(c, (L, 0.035, width), col, rz=mid - math.pi / 2)
        for s in (-1, 1):                                                  # rolled edges
            m.box(hub + [math.cos(mid) * (rr - 0.025), math.sin(mid) * (rr - 0.025), s * width / 2], (L, 0.06, 0.02), col, rz=mid - math.pi / 2)


# ------------------------------------------------------------------ painted parts (gradient paint, uv.y 0 = top)
class PaintMesh(Mesh):
    def arrays2(self):
        P = np.array(self.P, np.float32); N = np.array(self.N, np.float32); I = np.array(self.I, np.uint32)
        uv0 = np.stack([np.full(len(P), 0.5), np.clip((1.45 - P[:, 1]) / 1.1, 0, 1)], 1).astype(np.float32)
        uv1 = np.stack([np.clip((P[:, 0] + 1.0) / 2.0, 0, 1), np.clip((P[:, 1] - 0.4) / 1.1, 0, 1)], 1).astype(np.float32)
        return P, N, uv0, uv1, I


def frame():
    """Step-through (Dutch / mixte) frame, rear fender, rear rack and chain guard."""
    m = PaintMesh(); t = 0.055
    tube(m, [BB, SEAT], t, 'red')                                                       # seat tube
    tube(m, [HEAD_BOT + [0, -0.06, 0], HEAD_TOP + [0, 0.05, 0]], t * 1.35, 'red')        # head tube
    tube(m, bezier(HEAD_BOT + [0, 0.04, 0], (0.42, 0.58, 0), (0.12, 0.52, 0), BB + [0.02, 0.02, 0], 12), t * 1.1, 'red')   # low curved tube
    tube(m, bezier(HEAD_TOP + [0, -0.1, 0], (0.36, 1.0, 0), (0.02, 0.86, 0), (-0.17, 0.92, 0), 12), t * 0.95, 'red')       # upper curved tube
    for s in (-1, 1):
        dz = np.array([0, 0, s * 0.085])
        tube(m, [BB + dz * 0.5, REAR + dz], 0.034, 'red', seg=6)                         # chain stays
        tube(m, [SEAT + [0, -0.04, 0] + dz * 0.3, REAR + dz], 0.03, 'red', seg=6)        # seat stays
    fender(m, REAR, 25, 200, 'red')                                                     # rear fender
    # rear rack
    ry_ = REAR[1] + 0.74
    for s in (-1, 1):
        tube(m, [np.array([-1.42, ry_, s * 0.14]), np.array([-0.42, ry_, s * 0.14])], 0.022, 'red', seg=5)
        tube(m, [np.array([-0.45, ry_, s * 0.14]), SEAT + [-0.02, -0.06, s * 0.04]], 0.018, 'red', seg=5)
        for x in (-1.32, -1.05, -0.8):
            tube(m, [np.array([x, ry_, s * 0.14]), REAR + [0, 0, s * 0.11]], 0.016, 'red', seg=5)
    for x in np.linspace(-1.38, -0.5, 5):
        tube(m, [np.array([x, ry_, -0.14]), np.array([x, ry_, 0.14])], 0.016, 'red', seg=5)
    # chain guard (right side)
    z = 0.15
    m.cyl(BB + [0, 0, z - 0.02], BB + [0, 0, z + 0.02], 0.22, 'red', seg=16)
    L = np.linalg.norm(REAR - BB); ang = math.atan2(REAR[1] - BB[1], REAR[0] - BB[0])
    mid = (REAR + BB) / 2 + [0, 0.03, 0]
    m.box(mid + [0, 0, z], (L, 0.26, 0.035), 'red', rz=ang)
    m.box(mid + [0, 0.13, z - 0.03], (L, 0.03, 0.09), 'red', rz=ang)
    return m


def front_painted():
    """Fork and front fender: part of the steering assembly (pivot at STEER_X)."""
    m = PaintMesh(); o = np.array([STEER_X, 0, 0]); hub = FRONT - o
    crown = HEAD_BOT - o + [0, -0.07, 0]
    for s in (-1, 1):
        dz = np.array([0, 0, s * 0.08])
        tube(m, bezier(crown + dz * 0.6, crown + [0.03, -0.2, 0] + dz, hub + [-0.06, 0.18, 0] + dz, hub + dz, 8), 0.034, 'red', seg=6)
    m.box(crown, (0.12, 0.08, 0.22), 'red')
    fender(m, hub, -25, 160, 'red', n=11)
    return m


# ------------------------------------------------------------------ palette parts
def common():
    m = Mesh()
    # seat post, sprung leather saddle
    sp = SEAT + [-0.04, 0.17, 0]
    m.cyl(SEAT, sp, 0.03, 'white', seg=6)
    m.box(sp + [0, 0.01, 0], (0.24, 0.03, 0.22), 'grey')
    for s in (-1, 1):
        for k in range(4):                                                  # coil springs
            m.torus(sp + [-0.1, 0.03 + k * 0.025, s * 0.08], 0.035, 0.008, 'white', normal_axis=1, seg=8, tube=3)
    top = sp + [0, 0.12, 0]
    m.box(top + [-0.06, 0, 0], (0.24, 0.08, 0.3), 'wood')                   # wide back
    m.box(top + [0.1, -0.005, 0], (0.16, 0.07, 0.17), 'wood')
    m.box(top + [0.21, -0.01, 0], (0.1, 0.06, 0.09), 'wood')                # nose
    m.box(top + [-0.06, -0.045, 0], (0.25, 0.02, 0.31), 'darkbrown')
    # chain (mostly behind the guard) and kickstand folded along the chain stay
    for y in (0.13, -0.13):
        m.cyl(BB + [0, y, 0.12], REAR + [0, y * 0.45, 0.12], 0.016, 'dark', seg=4, caps=False)
    m.cyl(BB + [-0.12, -0.05, -0.12], BB + [-0.6, -0.12, -0.13], 0.025, 'white', seg=5)
    m.box(BB + [-0.62, -0.12, -0.13], (0.08, 0.03, 0.06), 'white')
    # rear reflector under the rack
    m.box(REAR + [-0.6, 0.6, 0], (0.03, 0.08, 0.14), 'crimson')
    m.box(REAR + [-0.53, 0.72, 0], (0.05, 0.1, 0.16), 'dark')
    return m


def ellipsoid(m, c, r, col, seg=10, rings=6, rz=0.0):
    """Lat-long ellipsoid, radii r = (rx, ry, rz), optionally rolled around z."""
    c = np.asarray(c, float); r = np.asarray(r, float); Rm = props.rot_matrix(0, 0, rz)
    def pt(i, k):
        th = math.pi * i / rings; ph = 2 * math.pi * k / seg
        return c + Rm @ (np.array([math.sin(th) * math.cos(ph), math.cos(th), math.sin(th) * math.sin(ph)]) * r)
    for i in range(rings):
        for k in range(seg):
            a, b, cc, d = pt(i, k), pt(i, k + 1), pt(i + 1, k + 1), pt(i + 1, k)
            if i == 0: m.tri(a, cc, d, col)
            elif i == rings - 1: m.tri(a, b, cc, col)
            else: m.quad(a, b, cc, d, col)


def on_face(F, R_, dy, dz, out=0.0):
    """Point on the front (+x) of an ellipsoid centred F with radii R_."""
    v = 1 - (dy / R_[1]) ** 2 - (dz / R_[2]) ** 2
    return np.array([F[0] + R_[0] * math.sqrt(max(v, 0.0)) + out, F[1] + dy, F[2] + dz])


def rider():
    """Rider: brown messy hair, navy hoodie open over a pale pink tee, jeans, dark sneakers."""
    import people
    m = people.CMesh()
    hoodie, tee, jeans = '#3e4c6b', '#f4d9d9', '#40598a'
    hip = np.array([HIP[0], HIP[1], 0.0]); sh = np.array([SHOULDER[0], SHOULDER[1], 0.0])
    people.torso(m, hip, sh, hoodie, jeans, open_jacket=tee, hood=hoodie)
    people.head(m, sh + [0.08, 0.37, 0], '#5b3a26', 'messy')
    for s in (-1, 1):
        grip = np.array([GRIP[0], GRIP[1], s * GRIP[2]])
        people.arm(m, sh + [0.02, -0.05, s * 0.26], grip + [0, 0.03, 0], hoodie, bend=(-0.03, -0.05, s * 0.06))
    return m


def leg_part(length, top_r, bot_r, col, foot=False):
    """Hangs from the origin along -y (rotated in JS to follow the pedal)."""
    import people
    m = people.CMesh()
    import people
    people.limb(m, (0, 0, 0), (0, -length, 0), top_r, bot_r, col)
    if foot:
        people.shoe(m, (-0.02, -length - 0.07, 0), '#2b2f3d')
    else:
        m.cyl((0, 0.02, 0), (0, -0.04, 0), top_r * 1.05, col, seg=7)
    return m


def crank():
    m = Mesh()
    m.cyl((0, 0, 0.1), (0, 0, 0.125), 0.17, 'dark', seg=14)                 # chain ring (behind the guard)
    for s, a in ((1, 0.0), (-1, math.pi)):
        z = s * 0.2
        e = np.array([CRANK * math.cos(a), CRANK * math.sin(a), z])
        m.cyl((0, 0, z * 0.6), e, 0.028, 'white', seg=5)
        m.box(e + [0, 0, s * 0.07], (0.17, 0.045, 0.13), 'dark')            # block pedal
        m.box(e + [0, 0, s * 0.07], (0.19, 0.02, 0.15), 'white')
    return m


def front_assembly():
    """Pivot on the steering axis (x = STEER_X, ground level): bars, wicker basket of flowers, lamp, bell."""
    m = Mesh(); o = np.array([STEER_X, 0, 0])
    top = HEAD_TOP - o
    quill = top + [-0.03, 0.2, 0]
    m.cyl(top, quill, 0.03, 'white', seg=6)
    m.cyl(quill, quill + [0.08, 0.02, 0], 0.03, 'white', seg=6)
    c = quill + [0.08, 0.02, 0]
    g = np.array([GRIP[0], GRIP[1], GRIP[2]]) - o
    for s in (-1, 1):                                                        # swept-back city bar
        gs = g * [1, 1, s]
        tube(m, bezier(c, c + [0.08, 0.0, s * 0.2], gs + [0.16, 0.0, s * 0.04], gs + [0.08, 0, 0], 8), 0.022, 'white', seg=6)
        m.cyl(gs + [0.09, 0, 0], gs + [-0.08, 0, 0], 0.042, 'wood', seg=7)  # leather grips
        m.cyl(gs + [0.12, -0.01, 0], gs + [0.2, -0.06, s * 0.02], 0.012, 'white', seg=4)   # brake lever
    bell = g * [1, 1, -1] + [0.2, 0.03, 0.06]
    m.cyl(bell, bell + [0, 0.05, 0], 0.05, 'white', r1=0.025, seg=10)
    m.cyl(bell + [0, 0.05, 0], bell + [0, 0.07, 0], 0.012, 'white', seg=5)
    # wicker basket on the head tube, over the front wheel
    bc = np.array([0.3, 1.36, 0])                                            # bottom centre (local)
    H_, D0, W0 = 0.36, 0.42, 0.52
    for k in range(6):                                                       # woven bands, flaring out to the top
        y = bc[1] + 0.02 + k * H_ / 6 + H_ / 12; f = 1 + 0.12 * k / 5
        col = 'wood' if k % 2 == 0 else 'peach'
        for s in (-1, 1):
            m.box((bc[0], y, s * W0 * f / 2), (D0 * f, H_ / 6, 0.035), col)
            m.box((bc[0] + s * D0 * f / 2, y, 0), (0.035, H_ / 6, W0 * f), col)
    for x in np.linspace(-D0 / 2, D0 / 2, 5):                                # upright ribs
        for s in (-1, 1):
            m.box((bc[0] + x * 1.06, bc[1] + H_ / 2 + 0.02, s * (W0 * 1.06 / 2 + 0.02)), (0.025, H_, 0.012), 'peach')
    for z in np.linspace(-W0 / 2, W0 / 2, 6):
        for s in (-1, 1):
            m.box((bc[0] + s * (D0 * 1.06 / 2 + 0.02), bc[1] + H_ / 2 + 0.02, z * 1.06), (0.012, H_, 0.025), 'peach')
    m.box((bc[0], bc[1] + 0.01, 0), (D0, 0.03, W0), 'wood')
    top_y = bc[1] + H_ + 0.03
    for s in (-1, 1):                                                        # thick rolled rim
        m.box((bc[0], top_y, s * W0 * 1.12 / 2), (D0 * 1.14, 0.06, 0.06), 'wood')
        m.box((bc[0] + s * D0 * 1.12 / 2, top_y, 0), (0.06, 0.06, W0 * 1.14), 'wood')
    m.box((bc[0] - D0 / 2 - 0.02, bc[1] + 0.2, 0), (0.04, 0.12, 0.12), 'white')        # bracket on the head tube
    hub = FRONT - o
    for s in (-1, 1):                                                        # basket struts to the hub
        m.cyl(hub + [0, 0, s * 0.1], (bc[0] + 0.12, bc[1] + 0.02, s * 0.16), 0.014, 'white', seg=4)
    # bouquet
    rng = np.random.default_rng(7)
    for _ in range(9):
        p = np.array([bc[0] + rng.uniform(-0.15, 0.15), top_y + rng.uniform(-0.02, 0.06), rng.uniform(-0.2, 0.2)])
        m.box(p, (0.18, 0.05, 0.08), 'green', ry=rng.uniform(0, math.pi), rz=rng.uniform(-0.5, 0.5))
    flowers = [('pink', 0.075), ('white', 0.065), ('peach', 0.07), ('pink', 0.08), ('crimson', 0.06), ('white', 0.07), ('pink', 0.065), ('peach', 0.06)]
    for k, (colr, r) in enumerate(flowers):
        a = k / len(flowers) * 2 * math.pi
        p = np.array([bc[0] + math.cos(a) * 0.12, top_y + 0.07 + rng.uniform(0, 0.07), math.sin(a) * 0.17])
        sphere(m, p, r * 1.3, colr)
        sphere(m, p + [0, r * 0.95, 0], r * 0.4, 'yellow', seg=6)
    # lamp on the fork crown
    lp = HEAD_BOT - o + [0.13, -0.02, 0]
    m.cyl(lp + [-0.1, 0, 0], lp, 0.07, 'white', r1=0.085, seg=10)
    m.cyl(HEAD_BOT - o + [0.02, -0.06, 0], lp + [-0.08, -0.05, 0], 0.015, 'white', seg=4)
    return m


def lamp():
    m = Mesh(); lp = HEAD_BOT - np.array([STEER_X, 0, 0]) + [0.13, -0.02, 0]
    m.cyl(lp, lp + [0.012, 0, 0], 0.07, 'white', seg=10)
    return m


def stop_light():
    m = Mesh()
    m.box(REAR + [-0.555, 0.72, 0], (0.02, 0.07, 0.12), 'white')
    return m


def wheel():
    """Centred on the hub, axle along z: cream gum-wall tyre, silver rim, 18 spokes."""
    m = Mesh()
    m.torus((0, 0, 0), R - 0.01, 0.07, 'tan', normal_axis=2, seg=26, tube=6)
    for s in (-1, 1):
        m.torus((0, 0, s * 0.035), R - 0.065, 0.022, 'cream', normal_axis=2, seg=26, tube=4)
    m.torus((0, 0, 0), R - 0.095, 0.022, 'white', normal_axis=2, seg=26, tube=4)
    m.cyl((0, 0, -0.08), (0, 0, 0.08), 0.045, 'white', seg=8)
    for k in range(18):
        a = k * 2 * math.pi / 18; s = 1 if k % 2 else -1
        d = np.array([math.cos(a), math.sin(a), 0])
        m.cyl(d * 0.03 + [0, 0, s * 0.06], d * (R - 0.11), 0.007, 'white', seg=3, caps=False)
    return m


# ------------------------------------------------------------------ glTF writing
class GLB:
    def __init__(self):
        self.j = {'asset': {'version': '2.0', 'generator': 'young-gyun build_bike.py'}, 'scene': 0, 'scenes': [{'nodes': []}],
                  'nodes': [], 'meshes': [], 'materials': [], 'accessors': [], 'bufferViews': [], 'buffers': [{'byteLength': 0}]}
        self.bin = bytearray(); self.mat = {}

    def material(self, name):
        if name not in self.mat:
            self.j['materials'].append({'name': name, 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': 1}})
            self.mat[name] = len(self.j['materials']) - 1
        return self.mat[name]

    def acc(self, arr, kind, target):
        arr = np.ascontiguousarray(arr)
        while len(self.bin) % 4: self.bin.append(0)
        o = len(self.bin); self.bin += arr.tobytes()
        self.j['bufferViews'].append({'buffer': 0, 'byteOffset': o, 'byteLength': arr.nbytes, 'target': target})
        a = {'bufferView': len(self.j['bufferViews']) - 1, 'componentType': 5126 if arr.dtype == np.float32 else 5125, 'count': int(arr.shape[0]), 'type': kind}
        if kind == 'VEC3': a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        self.j['accessors'].append(a); return len(self.j['accessors']) - 1

    def mesh(self, name, m, material):
        if hasattr(m, 'arrays_c'):                                  # per-vertex colours (people.CMesh)
            P, N, Cl, I = m.arrays_c()
            attrs = {'POSITION': self.acc(P, 'VEC3', 34962), 'NORMAL': self.acc(N, 'VEC3', 34962), 'COLOR_0': self.acc(Cl, 'VEC3', 34962)}
            material = 'vertexColors'
        elif isinstance(m, PaintMesh):
            P, N, U0, U1, I = m.arrays2()
            attrs = {'POSITION': self.acc(P, 'VEC3', 34962), 'NORMAL': self.acc(N, 'VEC3', 34962),
                     'TEXCOORD_0': self.acc(U0, 'VEC2', 34962), 'TEXCOORD_1': self.acc(U1, 'VEC2', 34962)}
        else:
            P, N, U, I = m.arrays()
            if material.startswith('emissive'): U = np.full_like(U, 0.5)
            attrs = {'POSITION': self.acc(P, 'VEC3', 34962), 'NORMAL': self.acc(N, 'VEC3', 34962), 'TEXCOORD_0': self.acc(U, 'VEC2', 34962)}
        self.j['meshes'].append({'name': name, 'primitives': [{'attributes': attrs, 'indices': self.acc(I.reshape(-1, 1), 'SCALAR', 34963), 'material': self.material(material)}]})
        return len(self.j['meshes']) - 1

    def node(self, name, mesh=None, t=None, children=None, root=False):
        n = {'name': name}
        if mesh is not None: n['mesh'] = mesh
        if t is not None: n['translation'] = [float(v) for v in t]
        if children: n['children'] = children
        self.j['nodes'].append(n); i = len(self.j['nodes']) - 1
        if root: self.j['scenes'][0]['nodes'].append(i)
        return i

    def save(self, path):
        while len(self.bin) % 4: self.bin.append(0)
        self.j['buffers'][0]['byteLength'] = len(self.bin)
        js = json.dumps(self.j, separators=(',', ':')).encode()
        while len(js) % 4: js += b' '
        total = 12 + 8 + len(js) + 8 + len(self.bin)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, total))
            f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
            f.write(struct.pack('<II', len(self.bin), 0x004E4942)); f.write(bytes(self.bin))


def build(path):
    g = GLB()
    kids = []
    kids.append(g.node('bodyPainted', g.mesh('bikeFrame', frame(), 'redGradient')))
    kids.append(g.node('common', g.mesh('bikeCommon', common(), 'palette')))
    kids.append(g.node('rider', g.mesh('rider', rider(), 'vertexColors')))
    kids.append(g.node('stopLights', g.mesh('bikeStopLight', stop_light(), 'emissiveOrangeRadialGradient')))
    kids.append(g.node('bikeCrank', g.mesh('bikeCrank', crank(), 'palette'), t=BB))
    front = [g.node('bikeFrontParts', g.mesh('bikeFront', front_assembly(), 'palette')),
             g.node('paintedFront', g.mesh('bikeFork', front_painted(), 'redGradient')),
             g.node('headlights', g.mesh('bikeLamp', lamp(), 'emissiveWhiteRadialGradient'))]
    kids.append(g.node('bikeFrontAssembly', t=(STEER_X, 0, 0), children=front))
    for side in ('L', 'R'):
        kids.append(g.node(f'bikeThigh{side}', g.mesh(f'bikeThigh{side}', leg_part(THIGH, 0.1, 0.085, '#40598a'), 'palette')))
        kids.append(g.node(f'bikeShin{side}', g.mesh(f'bikeShin{side}', leg_part(SHIN, 0.085, 0.07, '#40598a', foot=True), 'palette')))
    body = g.node('bikeBody', children=kids)
    chassis = g.node('chassis', t=(0, 0.9, 0), children=[body], root=True)
    w = g.node('wheel', g.mesh('bikeWheel', wheel(), 'palette'))
    cyl = g.node('wheelCylinder', children=[w])
    g.node('wheelContainer', children=[cyl], root=True)
    g.save(path)


if __name__ == '__main__':
    build(sys.argv[1])
    print('ok')
