"""Rebuild the world map: big central lake, ring path, start plaza at 6 o'clock.

Writes (inside the project folder):
  static/terrain/terrain.png        painted map  (R = slabs path, G = grass, B = water depth)
  static/terrain/terrain.glb        physics heights (y = -1.5 * B), normals
  static/areas/areas.glb            only the landing area, moved to the start plaza
  static/respawns/respawnsReferences.glb
  static/scenery/scenery.glb        race road / bridges removed
  vegetation & props glbs           items in water or on paths removed, new trees/bushes/flowers added
  static/ui/map/map-day.webp, map-night.webp   new map picture for the map screen
"""
import sys, os, math, copy, random
import numpy as np
from PIL import Image, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else '.')
from glbtool import load, save

ROOT = sys.argv[1] if len(sys.argv) > 1 else '.'
P = lambda p: f'{ROOT}/static/{p}'
rng = np.random.default_rng(7); random.seed(7)

WORLD = 240.0                           # world size in metres (was 192): room for the race circuit
HALF = WORLD / 2
SIZE = 640
LAKE_R = 23.0
RING_R, RING_W = 31.0, 2.3
START = np.array([0.0, 66.0])           # start plaza centre (6 o'clock = +z on the map)
LAKE_C = np.array([0.0, -15.0])        # lake centre, moved north for a longer avenue
FENCE_R = 25.6
DOCK_A = -0.35                          # dock angle around the lake (0 = east, negative = north)
DOCK_R = 27.0
# building plots, relative to the lake centre (from the user's sketch)
PLOT_OFFSETS = {'store': (-38.0, -19.0), 'cafe': (34.5, -20.4), 'rental': (-30.3, 24.9)}
PLAZA_R = 13.0
BUILDINGS = {'store': 225, 'cafe': 315, 'rental': 120}   # degrees, x = cos, z = sin
PLOT_R = 43.0
PLOT_PAVE = {'store': 6.8, 'cafe': 6.8, 'rental': 10.5}      # paved area radius (rental = open lot)
# bottom corners of the avenue / ring junction (outside the ring, either side of the avenue)
BOARD_POS = np.array([5.8, 23.0])                                   # bottom-right corner, close to the avenue
BOARD_YAW = math.atan2(-0.45, 0.89)                                 # faces the avenue and the camera
SIGN_POS = np.array([-4.6, 22.4])                                   # bottom-left corner, close to the avenue
SIGN_OUT = np.array([0.85, 0.53])                                   # towards the avenue
CART_POS, CART_YAW = np.array([9.2, 58.0]), -0.45                    # ice cream cart on the start plaza (holds the Reset point)
BOOTH_POS, BOOTH_YAW = np.array([-10.4, 70.0]), math.pi / 2         # information booth (holds the Controls point)
BUILD_NORTH = {'store': 9.0, 'cafe': 8.8, 'rental': 7.6}     # building centre north of the plot centre (front faces south = camera)

# ---------------------------------------------------------------- fields
c = (np.arange(SIZE) + 0.5) / SIZE * WORLD - HALF
X, Z = np.meshgrid(c, c)                 # rows = z, cols = x
R = np.hypot(X, Z); TH = np.arctan2(Z, X)
LR = np.hypot(X - LAKE_C[0], Z - LAKE_C[1]); LTH = np.arctan2(Z - LAKE_C[1], X - LAKE_C[0])

def smooth(e0, e1, v):
    t = np.clip((v - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)

def fbm(scale, octaves=4, seed=0):
    g = np.random.default_rng(seed); out = np.zeros((SIZE, SIZE))
    amp, total = 1.0, 0.0
    for o in range(octaves):
        n = 8 * 2 ** o
        small = g.random((n, n))
        big = np.array(Image.fromarray((small * 255).astype(np.uint8)).resize((SIZE, SIZE), Image.BICUBIC)) / 255.0
        out += big * amp; total += amp; amp *= 0.5
    return out / total

shore = 106 + 4 * np.sin(3 * TH + 1) + 3 * np.sin(5 * TH + 2) + 1.5 * np.sin(9 * TH)
ocean = smooth(shore - 3, shore + 7, R)
lake_edge = LAKE_R + 0.8 * np.sin(3 * LTH + .4) + 0.5 * np.sin(5 * LTH + 1.1)
lake = 1 - smooth(lake_edge - 7, lake_edge + 0.3, LR)
B = np.maximum(ocean, lake)

def seg_dist(px, pz, a, b):
    ax, az = a; bx, bz = b
    vx, vz = bx - ax, bz - az
    t = np.clip(((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz), 0, 1)
    return np.hypot(px - (ax + t * vx), pz - (az + t * vz))

# ---------------------------------------------------------------- race circuit (east, 3 o'clock)
TC = np.array([68.0, -10.0]); T_AX, T_AZ = 15.0, 33.0; TRACK_W = 10.0
def _track():
    t = np.linspace(0, 2 * np.pi, 2000, endpoint=False)
    cs, sn = np.cos(t), np.sin(t)
    x = TC[0] + T_AX * np.sign(cs) * np.abs(cs) ** 0.55
    z = TC[1] - T_AZ * np.sign(sn) * np.abs(sn) ** 0.55
    p = np.stack([x, z], 1)
    for _ in range(6):                                           # soften the corners
        p = (np.roll(p, 1, 0) + 2 * p + np.roll(p, -1, 0)) / 4
    seg = np.linalg.norm(np.roll(p, -1, 0) - p, axis=1); cum = np.concatenate([[0], np.cumsum(seg)])
    L = cum[-1]; n = int(L / 1.0); u = np.linspace(0, L, n, endpoint=False)
    pc = np.vstack([p, p[:1]])
    q = np.stack([np.interp(u, cum, pc[:, 0]), np.interp(u, cum, pc[:, 1])], 1)
    tg = np.roll(q, -1, 0) - np.roll(q, 1, 0); tg /= np.linalg.norm(tg, axis=1, keepdims=True)
    return q, tg, L
TRACK, TRACK_T, TRACK_LEN = _track()
TRACK_N = np.stack([-TRACK_T[:, 1], TRACK_T[:, 0]], 1)
def track_dist(px, pz):
    px = np.asarray(px, float); pz = np.asarray(pz, float); d = np.full(px.shape, 1e9)
    a = TRACK; b = np.roll(TRACK, -1, 0)
    for i in range(len(a)):
        d = np.minimum(d, seg_dist(px, pz, a[i], b[i]))
    return d
ACCESS_A = (LAKE_C[0] + RING_R + 1.0, LAKE_C[1]); ACCESS_B = (float(TRACK[:, 0].min()) - 1.0, LAKE_C[1])

path = 1 - smooth(RING_W - 0.6, RING_W + 0.8, np.abs(LR - RING_R))
path = np.maximum(path, 1 - smooth(2.4, 3.6, seg_dist(X, Z, (0, LAKE_C[1] + RING_R), (0, START[1] - PLAZA_R + 2))))
path = np.maximum(path, 1 - smooth(PLAZA_R - 1.5, PLAZA_R + 0.5, np.hypot(X - START[0], Z - START[1])))
plots = {}
BUILD = {}
APRON = {'store': (6.9, -4.4, 10.2), 'cafe': (5.9, -4.4, 9.8), 'rental': (8.4, -1.9, 13.8)}      # paved area around the building, local (half x, z from, z to)
def apron_sdf(name, x, z):
    (bx, bz), a = BUILD[name]; hx, z0, z1 = APRON[name]; r = 1.6
    dx, dz = np.asarray(x) - bx, np.asarray(z) - bz
    lx = dx * math.cos(a) - dz * math.sin(a); lz = dx * math.sin(a) + dz * math.cos(a)
    qx = np.abs(lx) - hx + r; qz = np.abs(lz - (z0 + z1) / 2) - (z1 - z0) / 2 + r
    return np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qx, qz), 0) - r
def local_to_world(name, lx, lz):
    (bx, bz), a = BUILD[name]
    return np.array([bx + lx * math.cos(a) + lz * math.sin(a), bz - lx * math.sin(a) + lz * math.cos(a)])
for name, off in PLOT_OFFSETS.items():
    off = np.array(off); d = off / np.linalg.norm(off)
    p = LAKE_C + off; plots[name] = p
    if name == 'rental':                                              # kiosk in the top-left of the open lot, facing bottom-right
        BUILD[name] = (p + np.array([-6.5, -6.5]), math.atan2(1.0, 1.0))
        front = local_to_world(name, 0, APRON[name][2] - 1.0)
        u = (front - LAKE_C) / np.linalg.norm(front - LAKE_C)
        path = np.maximum(path, 1 - smooth(1.6, 2.6, seg_dist(X, Z, LAKE_C + u * (RING_R + 1), front)))
        path = np.maximum(path, 1 - smooth(-1.0, 0.3, apron_sdf(name, X, Z)))      # lot ends right behind the kiosk
    else:                                                             # top of the plaza, turned diagonally to face the lake
        bc = p + np.array([0.0, -BUILD_NORTH[name]]); dv = LAKE_C - bc
        BUILD[name] = (bc, math.atan2(dv[0], dv[1]))
        front = local_to_world(name, 0, APRON[name][2] - 1.0)
        u = (front - LAKE_C) / np.linalg.norm(front - LAKE_C)
        path = np.maximum(path, 1 - smooth(1.6, 2.6, seg_dist(X, Z, LAKE_C + u * (RING_R + 1), front)))
        path = np.maximum(path, 1 - smooth(-1.0, 0.3, apron_sdf(name, X, Z)))
path = np.maximum(path, 1 - smooth(2.4, 3.6, seg_dist(X, Z, ACCESS_A, ACCESS_B)))     # 3 o'clock road to the circuit
TRACK_D = track_dist(X, Z)
path *= smooth(TRACK_W / 2 + 0.5, TRACK_W / 2 + 1.5, TRACK_D)
path *= 1 - smooth(0.05, 0.3, B)


noise = fbm(1, 4, 3)
grass = smooth(0.19, 0.25, noise)                       # lawn nearly everywhere, a few bare patches
grass *= 1 - smooth(0.02, 0.12, B)                       # no grass in water / beach
grass *= smooth(lake_edge + 1.0, lake_edge + 2.6, LR)     # sandy lake bank
grass *= 1 - path
DOCK_THETA = math.pi / 2 - DOCK_A
_dx, _dz = LAKE_C[0] + DOCK_R * math.cos(DOCK_A), LAKE_C[1] + DOCK_R * math.sin(DOCK_A)
_lx = (X - _dx) * math.cos(-DOCK_THETA) + (Z - _dz) * math.sin(-DOCK_THETA)
_lz = -(X - _dx) * math.sin(-DOCK_THETA) + (Z - _dz) * math.cos(-DOCK_THETA)
dock_mask = (1 - smooth(2.2, 3.0, np.abs(_lx))) * (1 - smooth(2.6, 3.6, _lz)) * smooth(-9.5, -8.5, _lz)
grass *= 1 - dock_mask
grass *= smooth(TRACK_W / 2 + 1.0, TRACK_W / 2 + 2.5, TRACK_D)      # no grass on / next to the race track

def to_img(a): return Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8))
Rc = np.array(to_img(path).filter(ImageFilter.GaussianBlur(0.8))) / 255
Gc = np.array(to_img(grass).filter(ImageFilter.GaussianBlur(1.2))) / 255
Bc = np.array(to_img(B).filter(ImageFilter.GaussianBlur(0.8))) / 255
rgba = np.dstack([Rc, Gc, Bc, np.ones_like(Rc)])
Image.fromarray((rgba * 255).round().astype(np.uint8), 'RGBA').save(P('terrain/terrain.png'))

def sample(field, x, z):
    u = np.clip((np.asarray(x) / WORLD + .5) * SIZE - .5, 0, SIZE - 1.001)
    v = np.clip((np.asarray(z) / WORLD + .5) * SIZE - .5, 0, SIZE - 1.001)
    u0 = np.floor(u).astype(int); v0 = np.floor(v).astype(int); fu = u - u0; fv = v - v0
    f = field
    return (f[v0, u0] * (1 - fu) * (1 - fv) + f[v0, u0 + 1] * fu * (1 - fv) +
            f[v0 + 1, u0] * (1 - fu) * fv + f[v0 + 1, u0 + 1] * fu * fv)

# ---------------------------------------------------------------- terrain physics heights (new 161x161 grid over WORLD)
j, binbuf = load(P('terrain/terrain.glb'))
G = 161
gx = np.linspace(-HALF, HALF, G)
GX, GZ = np.meshgrid(gx, gx)
pos = np.stack([GX.ravel(), np.zeros(G * G), GZ.ravel()], 1)
pos[:, 1] = -1.5 * sample(Bc, pos[:, 0], pos[:, 2])
step = WORLD / (G - 1)
hx = (sample(Bc, pos[:, 0] + step, pos[:, 2]) - sample(Bc, pos[:, 0] - step, pos[:, 2])) * -1.5 / (2 * step)
hz = (sample(Bc, pos[:, 0], pos[:, 2] + step) - sample(Bc, pos[:, 0], pos[:, 2] - step)) * -1.5 / (2 * step)
nrm = np.stack([-hx, np.ones_like(hx), -hz], 1); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
uvs = np.stack([(pos[:, 0] + HALF) / WORLD, (pos[:, 2] + HALF) / WORLD], 1)
idx = []
for r_ in range(G - 1):
    for c_ in range(G - 1):
        i0 = r_ * G + c_; i1 = i0 + 1; i2 = i0 + G; i3 = i2 + 1
        idx += [i0, i2, i1, i1, i2, i3]
idx = np.array(idx, np.uint16)
binbuf = bytearray()
j['bufferViews'] = []; j['accessors'] = []
def _acc(arr, kind, comp, target):
    global binbuf
    arr = np.ascontiguousarray(arr)
    while len(binbuf) % 4: binbuf.append(0)
    o = len(binbuf); binbuf += arr.tobytes()
    j['bufferViews'].append({'buffer': 0, 'byteOffset': o, 'byteLength': arr.nbytes, 'target': target})
    acc = {'bufferView': len(j['bufferViews']) - 1, 'componentType': comp, 'count': int(len(arr)), 'type': kind}
    if kind == 'VEC3': acc['min'] = arr.min(0).tolist(); acc['max'] = arr.max(0).tolist()
    j['accessors'].append(acc); return len(j['accessors']) - 1
prim = j['meshes'][0]['primitives'][0]
prim['attributes'] = {'POSITION': _acc(pos.astype(np.float32), 'VEC3', 5126, 34962), 'NORMAL': _acc(nrm.astype(np.float32), 'VEC3', 5126, 34962),
                      'TEXCOORD_0': _acc(uvs.astype(np.float32), 'VEC2', 5126, 34962)}
prim['indices'] = _acc(idx, 'SCALAR', 5123, 34963)
while len(binbuf) % 4: binbuf.append(0)
j['buffers'][0]['byteLength'] = len(binbuf)
save(P('terrain/terrain.glb'), j, binbuf)

# ---------------------------------------------------------------- areas: keep landing, move it
j, binbuf = load(P('areas/areas.glb')); N = j['nodes']
roots = j['scenes'][0]['nodes']
landing = [r for r in roots if N[r].get('name') == 'landing'][0]
old = np.array(N[landing]['translation'])
footprint_centre = np.array([-1.3, 0.0])                       # landing children centre, local x/z
YAW = math.pi                                                   # turn the plaza around
rot = lambda v: np.array([v[0] * math.cos(YAW) + v[1] * math.sin(YAW), -v[0] * math.sin(YAW) + v[1] * math.cos(YAW)])
new_root = START - rot(footprint_centre)
def qmul(a, b):
    x1, y1, z1, w1 = a; x2, y2, z2, w2 = b
    return [w1*x2 + x1*w2 + y1*z2 - z1*y2, w1*y2 - x1*z2 + y1*w2 + z1*x2, w1*z2 + x1*y2 - y1*x2 + z1*w2, w1*w2 - x1*x2 - y1*y2 - z1*z2]
qyaw = lambda a: [0.0, math.sin(a / 2), 0.0, math.cos(a / 2)]
keep = []
for r in roots:
    name = N[r].get('name', '')
    if r == landing:
        N[r]['translation'] = [float(new_root[0]), old[1], float(new_root[1])]
        N[r].pop('rotation', None); keep.append(r)
        for c in N[r]['children']:
            t = N[c].get('translation', [0, 0, 0]); o = rot([t[0], t[2]])
            N[c]['translation'] = [float(o[0]), t[1], float(o[1])]
            N[c]['rotation'] = qmul(qyaw(YAW), N[c].get('rotation', [0, 0, 0, 1]))
    elif name.startswith('cuboid') and np.hypot(N[r]['translation'][0] - old[0], N[r]['translation'][2] - old[2]) < 15:
        t = N[r]['translation']; o = rot([t[0] - old[0], t[2] - old[2]])
        N[r]['translation'] = [float(new_root[0] + o[0]), t[1], float(new_root[1] + o[1])]
        N[r]['rotation'] = qmul(qyaw(YAW), N[r].get('rotation', [0, 0, 0, 1])); keep.append(r)
circuit = [r for r in roots if N[r].get('name') == 'circuit'][0]
keep.append(circuit)
j['scenes'][0]['nodes'] = keep
# name letters: a line across the avenue, in front of the car, readable from the camera
letters = sorted([c for c in N[landing]['children'] if N[c].get('name', '').startswith('refLettersPhysicalDynamic')],
                 key=lambda c: N[c]['name'], reverse=True)
d_line = np.array([1.0, 0.0]); LETTER_YAW = 0.0          # camera now looks straight north
orig_d = np.array([0.9063, -0.4226])
loc = np.array([[N[c]['translation'][0], N[c]['translation'][2]] for c in letters])   # already turned 180
along = -(loc @ orig_d); along -= (along.min() + along.max()) / 2
middle = START + np.array([0.0, -6.0])
for c, a_ in zip(letters, along):
    w = middle + d_line * a_
    l = w - new_root
    N[c]['translation'] = [float(l[0]), N[c]['translation'][1], float(l[1])]
    N[c]['rotation'] = qyaw(LETTER_YAW)
# ---- race circuit: Bruno's start line / lights / timer / podium / leaderboard around a new compact track
CROOT_Y = N[circuit]['translation'][1]
N[circuit]['translation'] = [0.0, CROOT_Y, 0.0]           # children are written in world x/z
by_name = {N[c]['name']: c for c in N[circuit]['children']}
_west = np.where(TRACK[:, 0] < TRACK[:, 0].min() + 1.5)[0]
start_i = int(_west[np.argmin(np.abs(TRACK[_west, 1] - (LAKE_C[1] + 3.0)))])   # where the 3 o'clock road arrives
START_LINE = TRACK[start_i]; ST = TRACK_T[start_i]
PHI = math.atan2(-ST[0], -ST[1])                                 # original layout drives towards local -z
PIVOT = np.array([6.5, -7.5])                                    # original start line (checkpoint 000), local
def place(c, dx=0.0):
    t = N[c].get('translation', [0, 0, 0]); l = np.array([t[0] + dx, t[2]]) - PIVOT
    w = START_LINE + np.array([l[0] * math.cos(PHI) + l[1] * math.sin(PHI), -l[0] * math.sin(PHI) + l[1] * math.cos(PHI)])
    N[c]['translation'] = [float(w[0]), t[1], float(w[1])]
    N[c]['rotation'] = qmul(qyaw(PHI), N[c].get('rotation', [0, 0, 0, 1]))
kids = []
for nm in ['refStart', 'refStartingLights', 'refTimer', 'refInteractivePoint.003', 'refLeaderboard', 'refLeaderboardReset', 'Text.002',
           'refBanners', 'refBanners.001', 'refAirDancers.001', 'refCheckpoints.000']:
    place(by_name[nm]); kids.append(by_name[nm])
place(by_name['refAirDancers'], dx=-26.0); kids.append(by_name['refAirDancers'])
for nm in ['refPodiumPhysicalFixed.008', 'refPodiumConfettiA', 'refPodiumConfettiB']:      # podium moved into the infield
    place(by_name[nm], dx=-10.5); kids.append(by_name[nm])
for k in range(8, 14):
    nm = f'refObjectsPhysicalDynamic.{k:03d}'; place(by_name[nm], dx=-3.0); kids.append(by_name[nm])
# checkpoints around the loop (000 = start / finish line)
cp_base = by_name['refCheckpoints.001']
CP_COUNT = 6
for k in range(1, CP_COUNT):
    i = (start_i + int(k * len(TRACK) / CP_COUNT)) % len(TRACK)
    c = by_name[f'refCheckpoints.{k:03d}']
    N[c]['translation'] = [float(TRACK[i, 0]), N[c]['translation'][1], float(TRACK[i, 1])]
    N[c]['rotation'] = qyaw(math.atan2(-TRACK_T[i, 0], -TRACK_T[i, 1])); kids.append(c)
# rails (only solid during a race): low walls on both sides, with a trimesh collider
def ribbon_wall(off, h):
    V, I_ = [], []
    n = len(TRACK)
    for side in (-1, 1):
        base = len(V)
        for i in range(n + 1):
            q = TRACK[i % n] + TRACK_N[i % n] * side * off
            V += [[q[0], 0.0, q[1]], [q[0], h, q[1]]]
        for i in range(n):
            a_ = base + 2 * i; I_ += [a_, a_ + 2, a_ + 1, a_ + 1, a_ + 2, a_ + 3]
    return np.array(V, np.float32), np.array(I_, np.uint32)
RV, RI = ribbon_wall(TRACK_W / 2 + 0.9, 0.9)
RV[:, 1] -= CROOT_Y
RN = np.tile([[0, 1, 0]], (len(RV), 1)).astype(np.float32)
RU = np.tile([[0.140625, 0.5]], (len(RV), 1)).astype(np.float32)
def acc_add(arr, kind, comp, target):
    global binbuf
    arr = np.ascontiguousarray(arr)
    while len(binbuf) % 4: binbuf.append(0)
    o = len(binbuf); binbuf += arr.tobytes()
    j['bufferViews'].append({'buffer': 0, 'byteOffset': o, 'byteLength': arr.nbytes, 'target': target})
    a_ = {'bufferView': len(j['bufferViews']) - 1, 'componentType': comp, 'count': int(len(arr)), 'type': kind}
    if kind == 'VEC3': a_['min'] = arr.min(0).tolist(); a_['max'] = arr.max(0).tolist()
    j['accessors'].append(a_); return len(j['accessors']) - 1
pal_mat = [i for i, m in enumerate(j['materials']) if m.get('name') == 'palette'][0]
pa = acc_add(RV, 'VEC3', 5126, 34962); na = acc_add(RN, 'VEC3', 5126, 34962); ua = acc_add(RU, 'VEC2', 5126, 34962); ia = acc_add(RI, 'SCALAR', 5125, 34963)
j['meshes'].append({'name': 'railsNew', 'primitives': [{'attributes': {'POSITION': pa, 'NORMAL': na, 'TEXCOORD_0': ua}, 'indices': ia, 'material': pal_mat}]})
rails = by_name['refRailsPhysicalFixed']
tri = N[rails]['children'][0]
j['meshes'].append({'name': 'railsTrimesh', 'primitives': [{'attributes': {'POSITION': pa}, 'indices': ia}]})
N[tri] = {'name': 'trimesh', 'mesh': len(j['meshes']) - 1}
N[rails]['mesh'] = len(j['meshes']) - 2; N[rails]['translation'] = [0.0, 0.0, 0.0]; N[rails].pop('rotation', None); N[rails].pop('scale', None)
kids.append(rails)
# road physics (only enabled during a race): a small buried block, the track itself is flat ground
road = by_name['refRoadPhysicalFixed']
N[road]['children'] = N[road]['children'][:1]
N[road]['translation'] = [float(START_LINE[0]), -CROOT_Y - 3.0, float(START_LINE[1])]
N[N[road]['children'][0]].update({'translation': [0, 0, 0], 'scale': [1, 0.2, 1]}); N[N[road]['children'][0]].pop('rotation', None)
kids.append(road)
zb = by_name['refZoneBounding.009']; N[zb]['translation'] = [float(START_LINE[0] - 6), 0.0, float(START_LINE[1] + 6)]; N[zb]['scale'] = [22.0] * 3; kids.append(zb)
zf = by_name['refZoneFrustum.009']; N[zf]['translation'] = [float(TC[0]), 0.0, float(TC[1])]; N[zf]['scale'] = [62.0] * 3; kids.append(zf)
N[circuit]['children'] = kids
_sv = N[by_name['refStart']]['translation']
CIRCUIT_START = (_sv[0], _sv[2])
_l = np.array([-6.0, 10.0]) - PIVOT
CIRCUIT_INFIELD = START_LINE + np.array([_l[0] * math.cos(PHI) + _l[1] * math.sin(PHI), -_l[0] * math.sin(PHI) + _l[1] * math.cos(PHI)])
DROP = ('sword', 'gamepadPhysicalDynamic', 'gizmoPhysicalDynamic', 'phonePhysicalDynamic', 'Plane.002', 'Plane.004', 'physicalFixed.003', 'physicalFixed.009')
N[landing]['children'] = [c for c in N[landing]['children'] if not N[c].get('name', '').startswith(DROP)]
N[landing]['children'] = [c for c in N[landing]['children'] if not N[c].get('name', '').startswith(('base.015', 'refBonfireBurn', 'refBonfireHashes'))]
def _land_set(c, w):
    rt = N[landing]['translation']; N[c]['translation'] = [float(w[0] - rt[0]), N[c]['translation'][1], float(w[1] - rt[2])]
for c in N[landing]['children']:
    nm_ = N[c].get('name', '')
    if nm_.startswith('refBonfireInteractivePoint'):                 # Reset -> in front of the ice cream cart
        _land_set(c, CART_POS + 1.9 * np.array([math.sin(CART_YAW), math.cos(CART_YAW)]))
    if nm_.startswith('refControlsInteractivePoint'):                # Controls -> at the information booth counter
        _land_set(c, BOOTH_POS + 1.9 * np.array([math.sin(BOOTH_YAW), math.cos(BOOTH_YAW)]))
    if nm_.startswith('refLettersPhysicalDynamic'):                  # lighter, bouncier letters fly further
        N[c]['extras'] = {'mass': 0.07, 'restitution': 0.35, 'friction': 0.3}
for c in N[landing]['children']:                                    # "Map" point now stands in front of the signpost
    if N[c].get('name', '').startswith('refKioskInteractivePoint'):
        rt = N[landing]['translation']; w = SIGN_POS + SIGN_OUT * 1.8
        N[c]['translation'] = [float(w[0] - rt[0]), N[c]['translation'][1], float(w[1] - rt[2])]
save(P('areas/areas.glb'), j, binbuf)
LANDING_SHIFT = new_root - old[[0, 2]]

# ---------------------------------------------------------------- respawns
j, binbuf = load(P('respawns/respawnsReferences.glb')); N = j['nodes']
by = {n['name']: n for n in N}
for k in ('respawnControls', 'respawnBonfire'):
    t = by[k]['translation']; o = rot([t[0] - old[0], t[2] - old[2]])
    by[k]['translation'] = [float(new_root[0] + o[0]), t[1], float(new_root[1] + o[1])]
by['respawnLanding']['translation'] = [float(START[0]), 0.5, float(START[1] + 1.5)]
by['respawnLanding']['rotation'] = qyaw(math.pi / 2)          # vehicle forward (+x) turned to face the lake (-z)
land_t = by['respawnLanding']['translation']
for n in N:
    if n['name'] not in ('respawnLanding', 'respawnControls', 'respawnBonfire'):
        n['translation'] = list(land_t); n['rotation'] = by['respawnLanding'].get('rotation', [0, 0, 0, 1])
lake_node = {'name': 'respawnLake', 'translation': [0.0, 0.5, float(LAKE_C[1] + RING_R + 5)], 'rotation': qyaw(math.pi / 2)}
N.append(lake_node); j['scenes'][0]['nodes'].append(len(N) - 1)
if 'respawnCircuit' in by:                                       # Bruno's own circuit respawn, moved to the new start
    by['respawnCircuit']['translation'] = [float(CIRCUIT_START[0]), 0.5, float(CIRCUIT_START[1])]; by['respawnCircuit']['rotation'] = qyaw(PHI + math.pi / 2)
else:
    N.append({'name': 'respawnCircuit', 'translation': [float(CIRCUIT_START[0]), 0.5, float(CIRCUIT_START[1])], 'rotation': qyaw(PHI + math.pi / 2)})
    j['scenes'][0]['nodes'].append(len(N) - 1)
save(P('respawns/respawnsReferences.glb'), j, binbuf)

# ---------------------------------------------------------------- placement filter
def blocked(x, z, pad=0.0):
    if sample(Bc, x, z) > 0.02: return True
    if sample(Rc, x, z) > 0.08: return True
    if np.hypot(x - START[0], z - START[1]) < PLAZA_R + 2 + pad: return True
    for name, p in plots.items():
        if apron_sdf(name, x, z) < 3.0 + pad: return True
        bc = BUILD[name][0]
        if np.hypot(x - bc[0], z - bc[1]) < 10 + pad: return True
    if abs(np.hypot(x - LAKE_C[0], z - LAKE_C[1]) - RING_R) < RING_W + 1.5 + pad: return True
    if abs(x) < 4.5 + pad and LAKE_C[1] + RING_R < z < START[1]: return True
    dx, dz = LAKE_C[0] + DOCK_R * math.cos(DOCK_A), LAKE_C[1] + DOCK_R * math.sin(DOCK_A)
    if math.hypot(x - dx, z - dz) < 6 + pad: return True
    if sample(TRACK_D, x, z) < TRACK_W / 2 + 3.5 + pad: return True
    if abs(z - LAKE_C[1]) < 4.5 + pad and ACCESS_A[0] < x < ACCESS_B[0]: return True
    if math.hypot(x - CIRCUIT_INFIELD[0], z - CIRCUIT_INFIELD[1]) < 11 + pad: return True
    if math.hypot(x - BOARD_POS[0], z - BOARD_POS[1]) < 4.5 + pad: return True      # park map board
    if math.hypot(x - SIGN_POS[0], z - SIGN_POS[1]) < 3.5 + pad: return True        # signpost
    for deg in (45, 175, 245, 300):
        bx, bz = LAKE_C[0] + 27.3 * math.cos(math.radians(deg)), LAKE_C[1] + 27.3 * math.sin(math.radians(deg))
        if math.hypot(x - bx, z - bz) < 2.5 + pad: return True
    return False

def filter_file(rel, pad=0.0, keep_names=None):
    j, binbuf = load(P(rel)); N = j['nodes']
    roots = j['scenes'][0]['nodes']; out = []
    for r in roots:
        t = N[r].get('translation', [0, 0, 0])
        if keep_names and N[r].get('name', '').startswith(keep_names) and not blocked(t[0], t[2], pad):
            out.append(r)
        elif not keep_names and not blocked(t[0], t[2], pad):
            out.append(r)
    j['scenes'][0]['nodes'] = out
    return j, binbuf, roots, out

def clone(j, r, x, z, yaw=None, y=None):
    N = j['nodes']
    def deep(i):
        n = copy.deepcopy(N[i]); kids = n.pop('children', None)
        N.append(n); ni = len(N) - 1
        if kids: N[ni]['children'] = [deep(k) for k in kids]
        return ni
    ni = deep(r); n = N[ni]
    t = n.get('translation', [0, 0, 0]); n['translation'] = [float(x), float(t[1] if y is None else y), float(z)]
    if yaw is not None:
        n['rotation'] = [0.0, math.sin(yaw / 2), 0.0, math.cos(yaw / 2)]
    j['scenes'][0]['nodes'].append(ni)
    return ni

placed = []
def view_blocked(x, z):
    """keep the park map board and the signpost visible: no trees around them or between them and the camera (south)"""
    for (px, pz), r in ((BOARD_POS, 10.0), (SIGN_POS, 9.0)):
        if math.hypot(x - px, z - pz) < r: return True
        if abs(x - px) < 8.5 and pz - 4 < z < pz + 26: return True
    return False

def free_spot(min_gap, tries=4000, region=None):
    for _ in range(tries):
        if region == 'lakeside':
            a = rng.uniform(0, 2 * math.pi); r = rng.uniform(RING_R + 5, RING_R + 16)
        elif region == 'bank':
            a = rng.uniform(0, 2 * math.pi); r = rng.uniform(FENCE_R + 0.8, RING_R - RING_W - 0.8)
        else:
            a = rng.uniform(0, 2 * math.pi); r = rng.uniform(RING_R + 5, 100)
        x, z = r * math.cos(a), r * math.sin(a)
        if region in ('lakeside', 'bank'): x, z = x + LAKE_C[0], z + LAKE_C[1]
        if blocked(x, z, 0.5) or sample(Gc, x, z) < 0.25: continue
        if any(math.hypot(x - px, z - pz) < min_gap for px, pz in placed): continue
        placed.append((x, z)); return x, z
    return None

report = {}
for rel, extra, region, gap in [
    ('oakTrees/oakTreesReferences.glb', 30, None, 6.5),
    ('birchTrees/birchTreesReferences.glb', 30, None, 6.5),
    ('cherryTrees/cherryTreesReferences.glb', 22, 'lakeside', 6.0),
]:
    j, binbuf, before, kept = filter_file(rel, pad=1.0)
    for r in kept:
        t = j['nodes'][r]['translation']; placed.append((t[0], t[2]))
    for _ in range(extra):
        s = free_spot(gap, region=region)
        if s: clone(j, before[rng.integers(len(before))], s[0], s[1], yaw=rng.uniform(0, 2 * math.pi))
    j['scenes'][0]['nodes'] = [r for r in j['scenes'][0]['nodes']                # same layout, minus trees hiding the board / signpost
                               if not view_blocked(j['nodes'][r]['translation'][0], j['nodes'][r]['translation'][2])]
    save(P(rel), j, binbuf); report[rel] = (len(before), len(j['scenes'][0]['nodes']))

j, binbuf, before, kept = filter_file('bushes/bushesReferences.glb')
for _ in range(90):
    s = free_spot(2.2, region=('bank' if rng.random() < .25 else None))
    if s: clone(j, before[rng.integers(len(before))], s[0], s[1])
save(P('bushes/bushesReferences.glb'), j, binbuf); report['bushes'] = (len(before), len(j['scenes'][0]['nodes']))

j, binbuf, before, kept = filter_file('flowers/flowersReferences.glb')
for _ in range(70):
    s = free_spot(2.5)
    if s: clone(j, before[rng.integers(len(before))], s[0], s[1], yaw=rng.uniform(0, 2 * math.pi))
save(P('flowers/flowersReferences.glb'), j, binbuf); report['flowers'] = (len(before), len(j['scenes'][0]['nodes']))

j, binbuf, before, kept = filter_file('fences/fences.glb', pad=0.5)
j['scenes'][0]['nodes'] = []
SEG = 2.25; count = int(2 * math.pi * FENCE_R / SEG)
for k in range(count):
    a = k / count * 2 * math.pi
    if abs(math.atan2(math.sin(a - math.pi / 2), math.cos(a - math.pi / 2))) < 0.09: continue   # gap towards the avenue
    if abs(math.atan2(math.sin(a - DOCK_A), math.cos(a - DOCK_A))) < 0.11: continue           # gap for the dock
    x, z = LAKE_C[0] + FENCE_R * math.cos(a), LAKE_C[1] + FENCE_R * math.sin(a)
    clone(j, before[0], x, z, yaw=-(a + math.pi / 2))
save(P('fences/fences.glb'), j, binbuf); report['fences'] = (len(before), len(j['scenes'][0]['nodes']))

j, binbuf, before, kept = filter_file('benches/benches.glb')
j['scenes'][0]['nodes'] = []
BENCH_R = 27.3
for deg in (45, 175, 245, 300):
    a = math.radians(deg)
    x, z = LAKE_C[0] + BENCH_R * math.cos(a), LAKE_C[1] + BENCH_R * math.sin(a)
    clone(j, before[0], x, z, yaw=math.atan2(-math.cos(a), -math.sin(a)))
save(P('benches/benches.glb'), j, binbuf); report['benches'] = (len(before), len(j['scenes'][0]['nodes']))

for rel in ['bricks/bricks.glb', 'explosiveCrates/explosiveCrates.glb']:
    j, binbuf, before, kept = filter_file(rel, pad=0.5)
    save(P(rel), j, binbuf); report[rel] = (len(before), len(kept))

# lanterns: only two small ground lanterns at the front of the start plaza
j, binbuf, before, kept = filter_file('lanterns/lanterns.glb')
j['scenes'][0]['nodes'] = []
for sx in (-1, 1):
    clone(j, before[1], sx * 9.5, START[1] - 7, y=0.48)
save(P('lanterns/lanterns.glb'), j, binbuf); report['lanterns'] = (len(before), len(j['scenes'][0]['nodes']))

# street lamps (pole lights) around the lake and along the avenue
j, binbuf, before, kept = filter_file('poleLights/poleLights.glb')
j['scenes'][0]['nodes'] = []
for k in range(12):
    a = k / 12 * 2 * math.pi + math.pi / 12
    r = RING_R + RING_W + 1.1
    lx_, lz_ = LAKE_C[0] + r * math.cos(a), LAKE_C[1] + r * math.sin(a)
    if apron_sdf('rental', lx_, lz_) < 2.0: continue                   # keep the bike lot open
    if min(math.hypot(lx_ - BOARD_POS[0], lz_ - BOARD_POS[1]), math.hypot(lx_ - SIGN_POS[0], lz_ - SIGN_POS[1])) < 9.0: continue
    def clear(x, z): return sample(Rc, x, z) < 0.05 and min(apron_sdf(n_, x, z) for n_ in APRON) > 2.0
    if not clear(lx_, lz_):                                           # slide a little along the ring, off the side paths
        for da in (0.05, -0.05, 0.1, -0.1, 0.15, -0.15, 0.2, -0.2):
            x2, z2 = LAKE_C[0] + r * math.cos(a + da), LAKE_C[1] + r * math.sin(a + da)
            if clear(x2, z2): lx_, lz_ = x2, z2; break
    clone(j, before[0], lx_, lz_)
for zz in (34, 44):
    for sx in (-1, 1):
        clone(j, before[0], sx * 4.4, zz)
for xx in (40, 47):                                              # 3 o'clock road to the circuit
    for sz in (-1, 1):
        clone(j, before[0], xx, LAKE_C[1] + sz * 4.4)
save(P('poleLights/poleLights.glb'), j, binbuf); report['poleLights'] = (len(before), len(j['scenes'][0]['nodes']))

# scenery: drop the race road, bridges and track pieces
j, binbuf = load(P('scenery/scenery.glb')); N = j['nodes']
bridge = [r for r in j['scenes'][0]['nodes'] if N[r].get('name', '') == 'bridgePhysicalFixed'][0]
j['scenes'][0]['nodes'] = [r for r in j['scenes'][0]['nodes']
                            if N[r].get('name', '').startswith('basaltRocks') and not blocked(N[r]['translation'][0], N[r]['translation'][2])]
# small wooden dock: the old river bridge, one end on the ring path, the other over the lake
theta = math.pi / 2 - DOCK_A
N[bridge]['translation'] = [float(LAKE_C[0] + DOCK_R * math.cos(DOCK_A)), N[bridge]['translation'][1], float(LAKE_C[1] + DOCK_R * math.sin(DOCK_A))]
N[bridge]['rotation'] = [0.0, math.sin(theta / 2), 0.0, math.cos(theta / 2)]
j['scenes'][0]['nodes'].append(bridge)

# giant rubber duck floating in the middle of the lake (palette colours, heavy dynamic body: the car can slowly push it)
# extra bright colours written into unused (black) palette cells 96-103
pal_img = Image.open(P('palette.png')).convert('RGBA')
for x0, rgb in ((96, (255, 214, 30)), (100, (255, 122, 26))):
    for x in range(x0, x0 + 4):
        for y in range(pal_img.size[1]): pal_img.putpixel((x, y), rgb + (255,))
pal_img.save(P('palette.png'))
PAL = {'yellow': 98 / 128, 'orange': 102 / 128, 'black': 0.703125, 'white': 0.734375}
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import duck_mesh
Pa, Na, Ua, Ia = [], [], [], []; off_ = 0
for v_, n_, t_, u_ in duck_mesh.build(PAL):
    Pa.append(v_); Na.append(n_); Ua.append(np.tile([u_, 0.5], (len(v_), 1))); Ia.append(t_ + off_); off_ += len(v_)
Pa = np.vstack(Pa).astype(np.float32); Na = np.vstack(Na).astype(np.float32); Ua = np.vstack(Ua).astype(np.float32); Ia = np.concatenate(Ia).astype(np.uint32)
def add_acc(arr, kind, target):
    global binbuf
    arr = np.ascontiguousarray(arr)
    while len(binbuf) % 4: binbuf.append(0)
    o = len(binbuf); binbuf += arr.tobytes()
    j['bufferViews'].append({'buffer': 0, 'byteOffset': o, 'byteLength': arr.nbytes, 'target': target})
    acc = {'bufferView': len(j['bufferViews']) - 1, 'componentType': 5126 if arr.dtype == np.float32 else 5125, 'count': int(arr.shape[0]), 'type': kind}
    if kind == 'VEC3': acc['min'] = arr.min(0).tolist(); acc['max'] = arr.max(0).tolist()
    j['accessors'].append(acc); return len(j['accessors']) - 1
palette_index = [i for i, m in enumerate(j['materials']) if m.get('name') == 'palette'][0]
j['meshes'].append({'name': 'rubberDuck', 'primitives': [{'attributes': {'POSITION': add_acc(Pa, 'VEC3', 34962), 'NORMAL': add_acc(Na, 'VEC3', 34962), 'TEXCOORD_0': add_acc(Ua, 'VEC2', 34962)},
                                                          'indices': add_acc(Ia.reshape(-1, 1), 'SCALAR', 34963), 'material': palette_index}]})
N.append({'name': 'cuboid.duckBody', 'translation': [0, 1.35, -0.25], 'scale': [4.9, 3.3, 5.4]})
N.append({'name': 'cuboid.duckHead', 'translation': [0, 3.65, 0.6], 'scale': [3.4, 3.4, 3.6]})
duck_yaw = -0.35
N.append({'name': 'duckPhysicalDynamic', 'extras': {'mass': 6}, 'mesh': len(j['meshes']) - 1, 'children': [len(N) - 2, len(N) - 1],
          'translation': [float(LAKE_C[0]), -1.18, float(LAKE_C[1])], 'rotation': [0.0, math.sin(duck_yaw / 2), 0.0, math.cos(duck_yaw / 2)]})
j['scenes'][0]['nodes'].append(len(N) - 1)
# race track surface: Bruno's glitter road material is applied to the node named refRoad
n_ = len(TRACK)
RVv, RUu, RIi = [], [], []
for i in range(n_ + 1):
    q = TRACK[i % n_]; nn = TRACK_N[i % n_]
    for side, vv in ((1, 0.0), (-1, 1.0)):
        w = q + nn * side * TRACK_W / 2; RVv.append([w[0], 0.0, w[1]]); RUu.append([i / n_, vv])
for i in range(n_):
    a_ = 2 * i; RIi += [a_, a_ + 1, a_ + 2, a_ + 2, a_ + 1, a_ + 3]
RVv = np.array(RVv, np.float32); RIi = np.array(RIi, np.uint32)
tri_ = RVv[RIi.reshape(-1, 3)]; up = np.cross(tri_[:, 1] - tri_[:, 0], tri_[:, 2] - tri_[:, 0])[:, 1].mean()
if up < 0: RIi = RIi.reshape(-1, 3)[:, ::-1].ravel().copy()
black_index = [i for i, m in enumerate(j['materials']) if m.get('name') == 'black'][0]
j['meshes'].append({'name': 'raceRoad', 'primitives': [{'attributes': {'POSITION': add_acc(RVv, 'VEC3', 34962), 'NORMAL': add_acc(np.tile([[0, 1, 0]], (len(RVv), 1)).astype(np.float32), 'VEC3', 34962),
                    'TEXCOORD_0': add_acc(np.array(RUu, np.float32), 'VEC2', 34962)}, 'indices': add_acc(RIi.reshape(-1, 1), 'SCALAR', 34963), 'material': black_index}]})
N.append({'name': 'refRoad', 'mesh': len(j['meshes']) - 1, 'translation': [0.0, 0.03, 0.0]}); j['scenes'][0]['nodes'].append(len(N) - 1)
# red / white curbs on both edges
CV, CU, CI = [], [], []
for side in (-1, 1):
    for i in range(n_):
        col = 0.515625 if (i // 3) % 2 == 0 else 0.734375
        q0, q1 = TRACK[i], TRACK[(i + 1) % n_]; n0, n1 = TRACK_N[i], TRACK_N[(i + 1) % n_]
        b_ = len(CV)
        for q, nn in ((q0, n0), (q1, n1)):
            for o in (TRACK_W / 2 - 0.15, TRACK_W / 2 + 0.6):
                w = q + nn * side * o; CV.append([w[0], 0.0, w[1]]); CU.append([col, 0.5])
        CI += [b_, b_ + 1, b_ + 2, b_ + 2, b_ + 1, b_ + 3]
CV = np.array(CV, np.float32); CI = np.array(CI, np.uint32).reshape(-1, 3)
tri_ = CV[CI]; upv = np.cross(tri_[:, 1] - tri_[:, 0], tri_[:, 2] - tri_[:, 0])[:, 1]
CI[upv < 0] = CI[upv < 0][:, ::-1]
j['meshes'].append({'name': 'raceCurbs', 'primitives': [{'attributes': {'POSITION': add_acc(CV, 'VEC3', 34962), 'NORMAL': add_acc(np.tile([[0, 1, 0]], (len(CV), 1)).astype(np.float32), 'VEC3', 34962),
                    'TEXCOORD_0': add_acc(np.array(CU, np.float32), 'VEC2', 34962)}, 'indices': add_acc(CI.reshape(-1, 1), 'SCALAR', 34963), 'material': palette_index}]})
N.append({'name': 'raceCurbs', 'mesh': len(j['meshes']) - 1, 'translation': [0.0, 0.045, 0.0]}); j['scenes'][0]['nodes'].append(len(N) - 1)
# buildings: store, cafe, bike rental lot (small kiosk + parked bicycles)
import props
def add_mesh(m, name):
    P_, N_, U_, I_ = m.arrays()
    j['meshes'].append({'name': name, 'primitives': [{'attributes': {'POSITION': add_acc(P_, 'VEC3', 34962), 'NORMAL': add_acc(N_, 'VEC3', 34962),
                        'TEXCOORD_0': add_acc(U_, 'VEC2', 34962)}, 'indices': add_acc(I_.reshape(-1, 1), 'SCALAR', 34963), 'material': palette_index}]})
    return len(j['meshes']) - 1
def add_prop(mesh_index, cols, name, pos, yaw, extras=None, y=0.0):
    kids_ = []
    for k, (cc, sz) in enumerate(cols):
        N.append({'name': f'cuboid.{name}{k}', 'translation': [float(v) for v in cc], 'scale': [float(v) for v in sz]}); kids_.append(len(N) - 1)
    node = {'name': name, 'mesh': mesh_index, 'children': kids_, 'translation': [float(pos[0]), y, float(pos[1])], 'rotation': qyaw(yaw)}
    if extras: node['extras'] = extras
    N.append(node); j['scenes'][0]['nodes'].append(len(N) - 1)
def frame(name, lx, lz):
    (cx, cz), a = BUILD[name]
    return np.array([cx + lx * math.cos(a) + lz * math.sin(a), cz - lx * math.sin(a) + lz * math.cos(a)])
for name, builder, node_name in (('store', props.store, 'storePhysicalFixed'), ('cafe', props.cafe, 'cafePhysicalFixed'), ('rental', props.kiosk, 'bikeKioskPhysicalFixed')):
    m, cols = builder(); add_prop(add_mesh(m, node_name.replace('PhysicalFixed', '')), cols, node_name, BUILD[name][0], BUILD[name][1])
# night lights: emissive meshes (uv at the gradient centre), toggled by the day cycle in Scenery.js
j['materials'].append({'name': 'emissiveShopWarm'}); shop_light_mat = len(j['materials']) - 1
for k, (name, builder) in enumerate((('store', props.store_lights), ('cafe', props.cafe_lights), ('rental', props.kiosk_lights))):
    P_, N_, U_, I_ = builder().arrays()
    j['meshes'].append({'name': f'shopLights_{name}', 'primitives': [{'attributes': {'POSITION': add_acc(P_, 'VEC3', 34962), 'NORMAL': add_acc(N_, 'VEC3', 34962),
                        'TEXCOORD_0': add_acc(np.full((len(P_), 2), 0.5, np.float32), 'VEC2', 34962)}, 'indices': add_acc(I_.reshape(-1, 1), 'SCALAR', 34963), 'material': shop_light_mat}]})
    (cx, cz), a = BUILD[name]
    N.append({'name': f'refShopLights{k}', 'mesh': len(j['meshes']) - 1, 'translation': [float(cx), 0.0, float(cz)], 'rotation': qyaw(a)})
    j['scenes'][0]['nodes'].append(len(N) - 1)
bike_meshes = {}
for colname in ('red', 'white'):
    m, bike_cols = props.bicycle(colname); bike_meshes[colname] = add_mesh(m, f'bicycle_{colname}')
rack_m, rack_cols = props.bike_rack(6.0); rack_mesh = add_mesh(rack_m, 'bikeRack')
k_ = 0
for row, lz in enumerate((8.4, 11.1)):                            # two rows of bicycles, a wide gap in front of the kiosk
    for side in (-1, 1):
        add_prop(rack_mesh, rack_cols, f'bikeRackPhysicalFixed.{row}{side + 1}', frame('rental', side * 3.45, lz - 1.15), BUILD['rental'][1])
        for i in range(7):
            lx = side * (0.9 + i * 0.85)
            add_prop(bike_meshes['red' if (k_ + row) % 2 == 0 else 'white'], bike_cols, f'bicyclePhysicalDynamic.{k_:03d}', frame('rental', lx, lz),
                     BUILD['rental'][1] - math.pi / 2 + 0.55, extras={'mass': 0.6}, y=0.02)   # angled so their side shows
            k_ += 1
# PARK MAP board inside the ring, right of the avenue junction (map + career timeline)
BOARD = (BOARD_POS, BOARD_YAW)
md = {'extent': (-50.0, 92.0, -55.0, 82.0), 'lake': (float(LAKE_C[0]), float(LAKE_C[1])), 'lake_r': float(LAKE_R), 'ring_r': float(RING_R), 'ring_w': float(RING_W),
      'roads': [((0.0, float(LAKE_C[1] + RING_R)), (0.0, float(START[1]))), (ACCESS_A, ACCESS_B)]
               + [(tuple(LAKE_C + (local_to_world(n_, 0, APRON[n_][2] - 1) - LAKE_C) / np.linalg.norm(local_to_world(n_, 0, APRON[n_][2] - 1) - LAKE_C) * RING_R),
                   tuple(local_to_world(n_, 0, APRON[n_][2] - 1))) for n_ in APRON],
      'start': (float(START[0]), float(START[1])), 'start_r': float(PLAZA_R),
      'plazas': {n_: tuple(local_to_world(n_, 0, (APRON[n_][1] + APRON[n_][2]) / 2)) for n_ in APRON},
      'track': [tuple(p_) for p_ in TRACK],
      'buildings': {'store': tuple(BUILD['store'][0]), 'cafe': tuple(BUILD['cafe'][0]), 'rental': tuple(BUILD['rental'][0]), 'race': (float(TC[0]), float(TC[1]))},
      'board': tuple(BOARD_POS),
      'rows': [('2026.06–12', '헬스케어 AX 서비스 개발 과정 (960시간)'), ('2026.08–09', '오운홈 · 프론트엔드'),
               ('2026.10–12', 'HALO · 화면 설계'), ('2026.11', 'Azure AI Fundamentals (AI-901)')]}
m, cols = props.park_board(md); add_prop(add_mesh(m, 'parkBoard'), cols, 'parkBoardPhysicalFixed', BOARD[0], BOARD[1])
def board_world(lx, lz):
    (bx, bz), a = BOARD
    return np.array([bx + lx * math.cos(a) + lz * math.sin(a), bz - lx * math.sin(a) + lz * math.cos(a)])

# interaction points in front of each building (open the Projects / About / Contact menu pages)
pts = {'store': (local_to_world('store', 0, 5.0), 'projects', '프로젝트', 7.5), 'cafe': (local_to_world('cafe', 0, 4.9), 'about', '소개', 7.0),
       'rental': (local_to_world('rental', 0, 2.6), 'contact', '연락처', 5.5),
       'career': (board_world(0, 2.4), 'career', '경력', 5.0)}
with open(f'{ROOT}/sources/data/buildingPoints.js', 'w') as f_:
    f_.write('// Generated by scripts/build_map.py: interaction points in front of the park buildings\nexport default [\n')
    for k, (w, menu, label, rad) in pts.items():
        f_.write(f"    {{ name: '{k}', menu: '{menu}', label: '{label}', radius: {rad}, position: {{ x: {w[0]:.2f}, y: 1.4, z: {w[1]:.2f} }} }},\n")
    f_.write(']\n')
# bike yard: shed, tyre stacks, repair stand and planters around the kiosk
yaw_r = BUILD['rental'][1]
for builder, lx, lz, extra_yaw, nm in ((props.repair_stand, -4.3, 0.2, 0.5, 'bikeRepairPhysicalFixed'),       # left of the kiosk
                                       (props.tire_stack, -5.6, -0.6, 0.0, 'tyresPhysicalFixed.0'), (props.tire_stack, -6.4, 0.3, 0.0, 'tyresPhysicalFixed.1')):
    m, cols = builder(); add_prop(add_mesh(m, nm.split('Physical')[0]), cols, nm, frame('rental', lx, lz), yaw_r + extra_yaw)
# start plaza: park props instead of Bruno's gamepad / keyboard / phone / sword / kiosk frame
def toward(tx, tz, fx, fz): return math.atan2(-(tz - fz), tx - fx)
SP = (float(SIGN_POS[0]), float(SIGN_POS[1]))
arrows = [('LAKE', toward(0, LAKE_C[1], *SP)), ('CAFE', toward(*BUILD['cafe'][0], *SP)), ('STORE', toward(*BUILD['store'][0], *SP)),
          ('RACE', toward(TC[0], TC[1], *SP)), ('BIKES', toward(*plots['rental'], *SP))]
for builder, pos, yaw, nm in ((lambda: props.signpost(arrows), SP, 0.0, 'signpostPhysicalFixed'),
                              (props.ice_cream_cart, CART_POS, CART_YAW, 'iceCreamCartPhysicalFixed'),
                              (props.info_booth, BOOTH_POS, BOOTH_YAW, 'infoBoothPhysicalFixed'),
                              (props.planter, (-10.6, START[1] - 2.5), math.pi / 2, 'plazaPlanterPhysicalFixed.0'),
                              (props.planter, (10.6, START[1] - 1.0), math.pi / 2, 'plazaPlanterPhysicalFixed.1'),
                              (props.planter, (10.4, START[1] + 5.0), math.pi / 2, 'plazaPlanterPhysicalFixed.3')):
    m, cols = builder(); add_prop(add_mesh(m, nm.split('Physical')[0]), cols, nm, np.array(pos), yaw)
save(P('scenery/scenery.glb'), j, binbuf); report['scenery'] = len(j['scenes'][0]['nodes'])

# ---------------------------------------------------------------- map screen pictures
def map_picture(night=False):
    M = 1024
    big = lambda a: np.array(to_img(a).resize((M, M), Image.BICUBIC)) / 255
    b, g, r = big(Bc), big(Gc), big(Rc)
    water_deep = np.array([19, 55, 95]); water = np.array([91, 194, 185]); dirt = np.array([222, 200, 158])
    grass_c = np.array([133, 178, 82]); slab = np.array([240, 230, 210])
    col = dirt * (1 - smooth(0.02, 0.35, b))[..., None] + water * (smooth(0.02, 0.35, b) - smooth(0.35, 0.9, b))[..., None] + water_deep * smooth(0.35, 0.9, b)[..., None]
    col = col * (1 - g[..., None]) + grass_c * g[..., None]
    col = col * (1 - r[..., None]) + slab * r[..., None]
    img = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)).convert('RGBA')
    from PIL import ImageDraw
    d = ImageDraw.Draw(img)
    to_px = lambda x: (x / WORLD + .5) * M
    tree_cols = {'oak': (78, 138, 52), 'birch': (104, 160, 62), 'cherry': (240, 168, 188)}
    for rel, key in [('oakTrees/oakTreesReferences.glb', 'oak'), ('birchTrees/birchTreesReferences.glb', 'birch'), ('cherryTrees/cherryTreesReferences.glb', 'cherry')]:
        jj, _ = load(P(rel))
        for rr in jj['scenes'][0]['nodes']:
            t = jj['nodes'][rr]['translation']; px, pz = to_px(t[0]), to_px(t[2])
            d.ellipse([px - 9, pz - 9, px + 9, pz + 9], fill=tree_cols[key] + (255,), outline=(52, 84, 40, 255), width=2)
    for name, ((bx, bz), _a) in BUILD.items():
        px, pz = to_px(bx), to_px(bz); hw = 14 if name == 'rental' else 22
        d.rectangle([px - hw, pz - hw * 0.7, px + hw, pz + hw * 0.7], fill=(240, 236, 224, 255), outline=(80, 60, 50, 255), width=3)
    rr_ = TRACK_W / 2 / WORLD * M
    for x, z in TRACK:
        d.ellipse([to_px(x) - rr_, to_px(z) - rr_, to_px(x) + rr_, to_px(z) + rr_], fill=(60, 50, 60, 255))
    sx_, sz_ = to_px(START_LINE[0]), to_px(START_LINE[1]); d.rectangle([sx_ - 22, sz_ - 3, sx_ + 22, sz_ + 3], fill=(255, 255, 255, 255))
    dpx, dpz = to_px(LAKE_C[0]), to_px(LAKE_C[1]); d.ellipse([dpx - 14, dpz - 11, dpx + 14, dpz + 11], fill=(228, 169, 12, 255), outline=(90, 60, 10, 255), width=3)
    if night:
        dark = Image.new('RGBA', img.size, (30, 20, 70, 150)); img = Image.alpha_composite(img, dark)
    return img.filter(ImageFilter.GaussianBlur(0.6))
map_picture().save(P('ui/map/map-day.webp'), quality=88)
map_picture(True).save(P('ui/map/map-night.webp'), quality=88)
map_picture().save('/tmp/new_map_preview.png')

print('landing shift', LANDING_SHIFT)
for k, v in report.items(): print(k, v)
