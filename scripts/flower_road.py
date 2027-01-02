"""Racing track -> flower road (east side of the park, towards the growth path).

Run once after build_map.py:  python3 scripts/flower_road.py
Changes the files of static/ in place:
  terrain/terrain.png         the track becomes lawn, a winding road is painted
  areas, scenery              the circuit, its road and its curbs are taken out; new board and signpost
  trees, bushes, flowers, lamps, respawns, map pictures
The flowers, the fence, the windmill and the sign are built by sources/Game/World/FlowerRoad.js
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(ROOT, 'scripts'))
import props
from glbtool import load, save
P = lambda rel: f'{ROOT}/static/{rel}'
WORLD, SIZE = 240.0, 640
LAKE = (0.0, -15.0)
# The same points are in sources/data/flowerRoad.js
WAY = json.loads(open(f'{ROOT}/sources/data/flowerRoad.js').read().split('way:')[1].split('\n')[0].strip().rstrip(','))

def curve(points, n=160):                                        # centripetal Catmull-Rom, like THREE.CatmullRomCurve3
    p = np.array(points, float); p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1:i + 3]; k = lambda u, v: max(np.linalg.norm(v - u) ** 0.5, 1e-6)
        t0 = 0; t1 = t0 + k(a, b); t2 = t1 + k(b, c); t3 = t2 + k(c, d)
        for t in np.linspace(t1, t2, n // (len(points) - 1), endpoint=False):
            A1 = (t1 - t) / (t1 - t0) * a + (t - t0) / (t1 - t0) * b; A2 = (t2 - t) / (t2 - t1) * b + (t - t1) / (t2 - t1) * c; A3 = (t3 - t) / (t3 - t2) * c + (t - t2) / (t3 - t2) * d
            B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2; B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3
            out.append((t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2)
    return np.array(out + [p[-2]])
ROAD = curve(WAY)
def smooth(a, b, v): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def dist(x, z):
    d = np.full(np.shape(x), 1e9)
    for q in ROAD: d = np.minimum(d, np.hypot(np.asarray(x) - q[0], np.asarray(z) - q[1]))
    return d

# ---- ground
im = Image.open(P('terrain/terrain.png')); px = np.array(im).astype(float) / 255
c = (np.arange(SIZE) + 0.5) / SIZE * WORLD - WORLD / 2; X, Z = np.meshgrid(c, c)
e = dist(X, Z) - 2.8 - 1.6 * (1 - smooth(4, 14, np.abs(X - 47)))      # the road is wider where it leaves the lake
new_r = 1 - smooth(-0.35, 0.35, e); new_g = smooth(0.1, 1.1, e) * (1 - smooth(0.02, 0.12, px[..., 2]))
mix = smooth(35, 39, X) * (np.hypot(X - LAKE[0], Z - LAKE[1]) > 36)
mix = mix * np.where((X > 45) | (np.abs(Z + 15) < 8), 1, 0)
mix = mix * (np.abs(Z + 10) < 50)
px[..., 0] = px[..., 0] * (1 - mix) + new_r * mix; px[..., 1] = px[..., 1] * (1 - mix) + new_g * mix
Image.fromarray((px * 255).round().clip(0, 255).astype(np.uint8), im.mode).save(P('terrain/terrain.png'))

# ---- things standing in the field
inside = lambda x, z: (48 < x < 99 and -47 < z < 27) or float(dist(x, z)) < 6.5 and x > 36 or (37 < x < 52 and -12 < z < 1)
def drop(rel, more=()):
    j, b = load(P(rel)); N = j['nodes']; roots = j['scenes'][0]['nodes']; keep = [r for r in roots if not inside(N[r]['translation'][0], N[r]['translation'][2])]
    for x, z, k, yaw in more:
        n = json.loads(json.dumps(N[roots[0]])); n['translation'][0] = x; n['translation'][2] = z; s = k / 1.0
        n['scale'] = [s, s, s]; n['rotation'] = [0, math.sin(yaw / 2), 0, math.cos(yaw / 2)]; N.append(n); keep.append(len(N) - 1)
    j['scenes'][0]['nodes'] = keep; save(P(rel), j, b); print(rel, len(roots), '->', len(keep))
row = [(42 + i * 2.5, -49.5 - (i * 5 % 4) * 1.2, 0.85 + (i * 3 % 4) * 0.08, i * 2.1) for i in range(20)]      # row of trees behind the flowers
drop('oakTrees/oakTreesReferences.glb', row[1::2]); drop('birchTrees/birchTreesReferences.glb', row[0::2])
for rel in ('cherryTrees/cherryTreesReferences.glb', 'bushes/bushesReferences.glb', 'flowers/flowersReferences.glb'): drop(rel)
j, b = load(P('poleLights/poleLights.glb'))
for r in j['scenes'][0]['nodes']:
    t = j['nodes'][r]['translation']
    if abs(t[0] - 47) < 1 and abs(t[2] + 15) < 6: t[2] = -15 + math.copysign(7.6, t[2] + 15)
save(P('poleLights/poleLights.glb'), j, b)
j, b = load(P('areas/areas.glb')); S = j['scenes'][0]; S['nodes'] = [r for r in S['nodes'] if j['nodes'][r].get('name') != 'circuit']; save(P('areas/areas.glb'), j, b)
j, b = load(P('respawns/respawnsReferences.glb'))
for n in j['nodes']:
    if n['name'] == 'respawnCircuit': n.update(name='respawnFlowerRoad', translation=[44.0, 0.5, -15.0], rotation=[0, 0, 0, 1])
save(P('respawns/respawnsReferences.glb'), j, b)

# ---- scenery: no race road; board and signpost
j, b = load(P('scenery/scenery.glb')); N = j['nodes']; S = j['scenes'][0]
S['nodes'] = [r for r in S['nodes'] if N[r].get('name') not in ('refRoad', 'raceCurbs')]
def add(arr, kind, target):
    arr = np.ascontiguousarray(arr)
    while len(b) % 4: b.append(0)
    o = len(b); b.extend(arr.tobytes()); j['bufferViews'].append({'buffer': 0, 'byteOffset': o, 'byteLength': arr.nbytes, 'target': target})
    a = {'bufferView': len(j['bufferViews']) - 1, 'componentType': 5126 if arr.dtype == np.float32 else 5125, 'count': int(arr.shape[0]), 'type': kind}
    if kind == 'VEC3': a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
    j['accessors'].append(a); return len(j['accessors']) - 1
def swap(name, mesh):
    node = [N[r] for r in S['nodes'] if N[r].get('name') == name][0]; pos, nor, uv, idx = mesh.arrays(); old = j['meshes'][node['mesh']]['primitives'][0]
    j['meshes'].append({'name': name, 'primitives': [{'attributes': {'POSITION': add(pos, 'VEC3', 34962), 'NORMAL': add(nor, 'VEC3', 34962), 'TEXCOORD_0': add(uv, 'VEC2', 34962)}, 'indices': add(idx.reshape(-1, 1), 'SCALAR', 34963), 'material': old['material']}]})
    node['mesh'] = len(j['meshes']) - 1; return node
# (plots and buildings as in build_map.py)
LK = np.array(LAKE); START = (0.0, 66.0); RING = 31.0
BUILD = {'store': ((-38.0, -43.0), None), 'cafe': ((34.5, -44.2), None), 'rental': ((-36.8, 3.4), math.pi / 4)}
for k in ('store', 'cafe'): q = np.array(BUILD[k][0]); v = LK - q; BUILD[k] = (tuple(q), math.atan2(v[0], v[1]))
APRON = {'store': (6.9, -4.4, 10.2), 'cafe': (5.9, -4.4, 9.8), 'rental': (8.4, -1.9, 13.8)}
def front(n, lz): (x, z), a = BUILD[n]; return (x + lz * math.sin(a), z + lz * math.cos(a))
def spoke(n): f = np.array(front(n, APRON[n][2] - 1)); u = (f - LK) / np.linalg.norm(f - LK); return tuple(LK + u * RING), tuple(f)
g = np.random.default_rng(4); dots = []
while len(dots) < 46:
    x, z = g.uniform(50, 88), g.uniform(-42, 22)
    if dist(x, z) > 6.5 and math.hypot(x, z + 15) > 42 and all(math.hypot(x - u, z - v) > 4.4 for u, v in dots): dots.append((x, z))
md = {'extent': (-50.0, 92.0, -55.0, 82.0), 'lake': LAKE, 'lake_r': 23.0, 'ring_r': RING, 'ring_w': 2.3, 'roads': [((0.0, 16.0), START)] + [spoke(n) for n in APRON], 'start': START, 'start_r': 13.0,
      'plazas': {n: front(n, (APRON[n][1] + APRON[n][2]) / 2) for n in APRON}, 'way': [tuple(q) for q in ROAD[::6] if q[0] < 92], 'dots': dots,
      'buildings': {**{n: BUILD[n][0] for n in BUILD}, 'flower': (66.0, -20.0)}, 'board': (5.8, 23.0),
      'rows': [('2026.06–12', '헬스케어 AX 서비스 개발 과정 (960시간)'), ('2026.08–09', '오운홈 · 프론트엔드'), ('2026.10–12', 'HALO · 화면 설계'), ('2026.11', 'Azure AI Fundamentals (AI-901)')]}
swap('parkBoardPhysicalFixed', props.park_board(md)[0])
SP = (-4.6, 22.4); to = lambda x, z: math.atan2(-(z - SP[1]), x - SP[0])
swap('signpostPhysicalFixed', props.signpost([('LAKE', to(*LAKE)), ('CAFE', to(*BUILD['cafe'][0])), ('STORE', to(*BUILD['store'][0])), ('FLOWERS', to(60, -12)), ('BIKES', to(-30.3, 9.9))])[0])
save(P('scenery/scenery.glb'), j, b)

# ---- map pictures: only the right-hand side is painted again
for name, night in (('map-day', False), ('map-night', True)):
    old = Image.open(P(f'ui/map/{name}.webp')).convert('RGBA'); M = old.size[0]; f = lambda v: (v / WORLD + .5) * M
    t = np.array(Image.fromarray((px[..., :3] * 255).clip(0, 255).astype(np.uint8)).resize((M, M), Image.BICUBIC)) / 255; r, gg, bb = t[..., 0], t[..., 1], t[..., 2]
    wa = smooth(0.02, 0.35, bb)[..., None]; de = smooth(0.35, 0.9, bb)[..., None]
    col = np.array([222, 200, 158]) * (1 - wa) + np.array([91, 194, 185]) * (wa - de) + np.array([19, 55, 95]) * de
    col = col * (1 - gg[..., None]) + np.array([133, 178, 82]) * gg[..., None]; col = col * (1 - r[..., None]) + np.array([240, 230, 210]) * r[..., None]
    img = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)).convert('RGBA'); d = ImageDraw.Draw(img); rng = np.random.default_rng(9); k = 0; spots = []
    while k < 420:
        x, z = rng.uniform(48, 95), rng.uniform(-45, 26)
        if dist(x, z) < 5 or math.hypot(x, z + 15) < 41 or math.hypot(x - 68, z - 13) < 4: continue
        w = math.sin(x * 0.11 + z * 0.05) + math.sin(z * 0.17 - x * 0.06 + 2) * 0.9; col_ = [(255, 216, 115), (255, 157, 191), (255, 255, 255), (185, 173, 247), (255, 181, 154)][0 if w > 1 else 1 if w > .35 else 2 if w > -.25 else 3 if w > -.9 else 4]
        q = rng.uniform(4, 7); d.ellipse([f(x) - q, f(z) - q, f(x) + q, f(z) + q], fill=col_ + (255,)); k += 1
    cols = {'oak': (78, 138, 52), 'birch': (104, 160, 62), 'cherry': (240, 168, 188)}
    for key, cc in cols.items():
        jj, _ = load(P(f'{key}Trees/{key}TreesReferences.glb'))
        for rr in jj['scenes'][0]['nodes']: u = jj['nodes'][rr]['translation']; d.ellipse([f(u[0]) - 9, f(u[2]) - 9, f(u[0]) + 9, f(u[2]) + 9], fill=cc + (255,), outline=(52, 84, 40, 255), width=2)
    d.polygon([(f(68) + 10 * math.cos(a) * s, f(13) + 10 * math.sin(a) * s) for a, s in [(i * math.pi / 4 + .4, (1.5, .5)[i % 2]) for i in range(8)]], fill=(217, 89, 63, 255), outline=(80, 60, 50, 255))
    if night: img = Image.alpha_composite(img, Image.new('RGBA', img.size, (30, 20, 70, 150)))
    img = img.filter(ImageFilter.GaussianBlur(0.6)); cut = Image.new('L', old.size, 0); ImageDraw.Draw(cut).rectangle([f(43), f(-58), M, f(30)], fill=255)
    cut = cut.filter(ImageFilter.GaussianBlur(3)); old.paste(img, (0, 0), cut); old.convert('RGB').save(P(f'ui/map/{name}.webp'), quality=88)
